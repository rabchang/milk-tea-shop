#!/usr/bin/env node
/* 半糖日常 · 数值回归模拟（balance-sim）
 * =============================================================================
 * 把「几种玩家策略 × 15 天」固化成可重复运行的回归工具，用来验证数值改动
 * （产能约束 / 口碑惯性 / 四细项接入需求 / 评级 / 保质期 / 定价弹性 / 无尽模式）。
 *
 * 用法
 * ----
 *   node game/tools/balance-sim.mjs                # 跑全部策略，打印对比表
 *   node game/tools/balance-sim.mjs --json         # 输出结构化 JSON（便于 diff/CI）
 *   node game/tools/balance-sim.mjs --days 20      # 改天数（默认 15）
 *   node game/tools/balance-sim.mjs --seed 7       # 改随机种子（默认 20240229）
 *   node game/tools/balance-sim.mjs --only baseline,slow
 *   node game/tools/balance-sim.mjs --verbose      # 打印每天明细
 *   node game/tools/balance-sim.mjs --no-gate      # 不因为 baseline=S 而 exit 1
 *
 * 退出码
 * ------
 *   0 = 正常跑完
 *   1 = baseline（零投资纯手工）评级为 S —— 这正是要消灭的默认结果；
 *       或第 15 天之后仍被强制结业；或运行过程中抛错
 *
 * 运行环境
 * --------
 *   纯 Node，无 DOM。core.js / data.js 都是 UMD，直接 require。
 *   固定 seed + core 内部确定性 RNG → 同一份代码每次跑出的数字逐位相同。
 *
 * 模拟口径（重要，改数值前先读）
 * ------------------------------
 *   · 时间：每步 tick(state, DT=0.1 真实秒)，core 内部按 gameMinutesPerSecond 推进游戏分钟。
 *   · 出杯：手工出杯用「做一杯要 clickSec 真实秒」的工作模型 —— 选中订单后订单仍留在
 *     队列里，clickSec 之后才调用 serveManual 完成。选单按紧急度（剩余耐心/剩余交付窗口）
 *     升序，只挑当前原料够做的单。
 *   · busy%：营业阶段中，「队列里至少有一张排队单」的时间占比（每步在 bot 动作之前采样）。
 *   · 积压%：bot 动作之后，除了手上这杯之外还有客人在等的时间占比 —— 严格对齐「队列非空」
 *     的原始诊断口径（零投资 + 订单来得慢时为 0%）。
 *   · 峰值队列：营业阶段采样到的最大排队单数。
 *   · 备料（智能策略）：目标份数 = 开门前拍下的 forecast(state).mix 预计杯数 × 配方原料需求
 *     × BUFFER(1.35)；预计杯数按「未来一个保质期窗口内还能卖多少」折算（保质期在营业中生效后，
 *     一次备满一整天会整批报废）；缺口最大的优先开锅；准备阶段和营业中都会备料；
 *     collectPrepTask 只在 perfect 窗口收。
 *   · 废料：日结走默认的 discard（不做额外选择），与原始诊断口径一致。
 *   · 平台：所有策略都不开通外卖平台（只看堂食主循环），避免骑手/配送把结论搅浑。
 *   · 投资：只在准备阶段花闲钱，保留 RESERVE=900 现金储备；研发与设备按「最便宜的先买」贪心。
 * ========================================================================== */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../js/core.js');
const Data = require('../js/data.js');

// ---------------------------------------------------------------------------
// 参数
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes('--' + name);
function optValue(name, fallback) {
  const i = argv.indexOf('--' + name);
  if (i < 0 || i + 1 >= argv.length) return fallback;
  return argv[i + 1];
}

const DAYS = Math.max(1, Math.round(Number(optValue('days', 15)) || 15));
const SEED = Math.max(1, Math.round(Number(optValue('seed', 20240229)) || 20240229));
const ONLY = String(optValue('only', '')).split(',').map(s => s.trim()).filter(Boolean);
const JSON_OUT = hasFlag('json');
const VERBOSE = hasFlag('verbose');
const GATE = !hasFlag('no-gate');
// --force-part taste=20（可重复）：每天开始时把某个口碑细项钉在指定值，
// 用来验证「改一个细项能不能改变客流/评分」。
const FORCE_PARTS = {};
argv.forEach((arg, i) => {
  if (arg !== '--force-part' || i + 1 >= argv.length) return;
  const [key, value] = String(argv[i + 1]).split('=');
  if (['taste', 'speed', 'service', 'value'].includes(key) && Number.isFinite(Number(value))) {
    FORCE_PARTS[key] = Math.max(0, Math.min(100, Number(value)));
  }
});

const DT = 0.1;            // 每步真实秒
const BUFFER = 1.35;       // 备料 buffer
const RESERVE = 900;       // 投资时保留的现金储备
const MAX_STEPS_PER_PHASE = 20000;

const B = Data.BALANCE || {};
const ING = Object.fromEntries((Data.INGREDIENTS || []).map(i => [i.id, i]));
const DRINK = Object.fromEntries((Data.DRINKS || []).map(d => [d.id, d]));
const OPEN_MIN = B.openMinute || 600;
const CLOSE_MIN = B.closeMinute || 1200;
const PRICE_CAP = Number.isFinite(Number(B.pricing && B.pricing.maxPriceMult))
  ? Number(B.pricing.maxPriceMult)
  : 1.5;

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const round2 = (n) => Math.round(num(n, 0) * 100) / 100;

// ---------------------------------------------------------------------------
// 配方原料（core.js 未导出 cupIngredientIds，这里按同一口径复刻一份）
// ---------------------------------------------------------------------------
function cupIngredientIds(cup) {
  const ids = [];
  if (cup.tea) ids.push(cup.tea);
  if (cup.milk) ids.push(cup.milk);
  if (cup.foam) ids.push(cup.foam);
  if (cup.fruit) ids.push(cup.fruit);
  for (const t of [].concat(cup.toppings || [])) if (t) ids.push(t);
  if (cup.extraTopping && ![].concat(cup.toppings || []).includes(cup.extraTopping)) ids.push(cup.extraTopping);
  for (const sy of [].concat(cup.syrup || [])) if (sy) ids.push(sy);
  return Array.from(new Set(ids));
}

// ---------------------------------------------------------------------------
// 策略定义
// ---------------------------------------------------------------------------
/**
 * invest: 'none' | 'research_equipment' | 'equipment' | 'staff'
 * pricing: 'default' | 'max' | 'min'
 * delistNew: 买研发后把新解锁的饮品手动下架
 */
const STRATEGIES = [
  { id: 'baseline', label: '零投资纯手工 1.2s/杯', clickSec: 1.2, invest: 'none', pricing: 'default' },
  { id: 'mid', label: '零投资中等手速 3s/杯', clickSec: 3, invest: 'none', pricing: 'default' },
  { id: 'slow', label: '零投资慢手 6s/杯', clickSec: 6, invest: 'none', pricing: 'default' },
  { id: 'invest', label: '贪心买研发+设备', clickSec: 1.2, invest: 'research_equipment', pricing: 'default' },
  { id: 'invest_no_new', label: '买研发但新品下架', clickSec: 1.2, invest: 'research_equipment', pricing: 'default', delistNew: true },
  { id: 'equip_only', label: '只买设备', clickSec: 1.2, invest: 'equipment', pricing: 'default' },
  { id: 'staff', label: '研发招聘许可+1 名制茶师', clickSec: 1.2, invest: 'staff', pricing: 'default' },
  // 真实玩家的核心决策：手速一般（3s/杯）时，请 1 个制茶师到底救不救得回来。
  { id: 'mid_staff', label: '中等手速 + 1 名制茶师', clickSec: 3, invest: 'staff', pricing: 'default' },
  // 「均衡强玩法」：雇 2 名制茶师 + 照买研发设备 + 按建议价卖。
  // 存在的意义是校准评级天花板——S 必须是「能做到」的，而不是装饰。
  { id: 'full', label: '均衡强玩法（2 制茶师+研发设备+建议价）', clickSec: 1.2, invest: 'full', pricing: 'default' },
  { id: 'price_max', label: '定价全部拉满上限', clickSec: 1.2, invest: 'none', pricing: 'max' },
  { id: 'price_min', label: '定价全部最低', clickSec: 1.2, invest: 'none', pricing: 'min' }
];

// ---------------------------------------------------------------------------
// 投资 / 定价
// ---------------------------------------------------------------------------
function affordableResearch(state, reserve) {
  const owned = state.research.nodes;
  return (Data.RESEARCH || [])
    .filter(n => !owned.includes(n.id))
    .filter(n => (n.prereq || []).every(p => owned.includes(p)))
    .filter(n => state.cash - num(n.cost, 0) >= reserve)
    .sort((a, b) => num(a.cost, 0) - num(b.cost, 0))[0] || null;
}
function affordableEquipment(state, reserve) {
  let best = null;
  for (const line of (Data.EQUIPMENT || [])) {
    const c = Core.canUpgradeEquipment(state, line.id);
    if (!c.ok) continue;
    if (state.cash - num(c.cost, 0) < reserve) continue;
    if (!best || num(c.cost, 0) < best.cost) best = { id: line.id, cost: num(c.cost, 0) };
  }
  return best;
}
function invest(state, mode, delistNew) {
  const spent = { research: 0, equipment: 0, staff: 0, delisted: [] };
  if (mode === 'none') return spent;
  let guard = 0;
  while (guard++ < 200) {
    const node = mode === 'equipment' ? null : affordableResearch(state, RESERVE);
    const eq = mode === 'staff' ? null : affordableEquipment(state, RESERVE);
    // 最便宜的先买；同价时优先研发。
    const pickNode = node && (!eq || num(node.cost, 0) <= eq.cost);
    if (pickNode) {
      const before = state.research.drinks.slice();
      const r = Core.buyResearch(state, node.id);
      if (!r.ok) break;
      spent.research += num(node.cost, 0);
      if (delistNew) {
        for (const id of state.research.drinks) {
          if (before.includes(id)) continue;
          if (Core.toggleMenuDrink(state, id, false).ok) spent.delisted.push(id);
        }
      }
      continue;
    }
    if (eq) {
      const r = Core.upgradeEquipment(state, eq.id);
      if (!r.ok) break;
      spent.equipment += eq.cost;
      continue;
    }
    break;
  }
  return spent;
}
function hireMaker(state, maxMakers = 1) {
  if (!state.flags.staffHiring) return null;
  if (state.staff.roster.length >= num(state.staff.max, 6)) return null;
  if (state.staff.roster.filter(s => (s.stations || []).includes('maker')).length >= maxMakers) return null;
  let candidates = Core.refreshCandidates(state);
  for (let attempt = 0; attempt < 3; attempt++) {
    let index = candidates.findIndex(c => c.role === 'maker');
    if (index < 0) {
      // 当天没有制茶师候选：付费刷新（最多 3 次）。
      const refreshed = Core.refreshCandidatesPaid(state);
      if (!refreshed.ok) break;
      candidates = refreshed.candidates;
      continue;
    }
    const hired = Core.hireStaff(state, index);
    if (!hired.ok) return null;
    const maker = state.staff.roster[state.staff.roster.length - 1];
    Core.assignStaff(state, maker.id, 'maker');
    return maker;
  }
  return null;
}
function applyPricing(state, mode) {
  if (mode === 'default') return;
  for (const entry of state.menu) {
    const d = DRINK[entry.drinkId];
    if (!d) continue;
    const suggested = num(d.price, entry.price);
    const price = mode === 'max'
      ? Math.max(1, Math.floor(suggested * PRICE_CAP * 10) / 10)
      : 1;
    Core.setPrice(state, entry.drinkId, { price, deliveryPrice: price + 2 });
  }
}

// ---------------------------------------------------------------------------
// 智能备料
// ---------------------------------------------------------------------------
const DEMAND_CURVE = Core._debug.DEMAND_CURVE || [];
const LAST_ORDER_MIN = Core._debug.LAST_ORDER_MIN || 1190;

/** 按日内曲线，把「今天还没卖的预计杯数」分摊到未来 windowMin 游戏分钟内。 */
function windowDemand(state, f, windowMin) {
  const expected = Math.max(0, num(f.expectedOrders, 0));
  const done = num(state.stats && state.stats.served, 0) + num(state.stats && state.stats.lost, 0);
  const remaining = Math.max(0, expected - done);
  const from = Math.max(num(state.clock && state.clock.minute, 0), OPEN_MIN);
  const to = LAST_ORDER_MIN;
  if (to <= from) return 0;
  const weight = (a, b) => DEMAND_CURVE.reduce((sum, seg) =>
    sum + num(seg.weight, 0) * Math.max(0, Math.min(b, num(seg.end, 0)) - Math.max(a, num(seg.start, 0))), 0);
  const total = weight(from, to);
  if (total <= 0) return remaining;
  return remaining * Math.min(1, weight(from, Math.min(to, from + windowMin)) / total);
}

/**
 * 每种原料的目标份数 = 预计杯数 × 配方需求 × BUFFER，返回缺口列表（缺口大的在前）。
 * f 是开门前拍下的当天预测（forecast 在营业中会随 lateMult 缩水，不能中途重算）。
 * 预计杯数取「未来一个保质期窗口内还能卖多少杯」：保质期在营业中生效后，
 * 一次备满一整天会在打烊前整批报废；按窗口备料才是正常玩家会做的事。
 */
function prepNeeds(state, f) {
  const eff = Core.equipmentEffects(state);
  const shareByIng = new Map();
  for (const item of (f.mix || [])) {
    const target = Core.targetForDrink(item.drinkId, null);
    if (!target) continue;
    for (const id of cupIngredientIds(target)) shareByIng.set(id, (shareByIng.get(id) || 0) + num(item.share, 0));
  }
  const rows = [];
  for (const [id, share] of shareByIng) {
    const item = ING[id];
    if (!item || item.pantry || !(num(item.prepMin, 0) > 0)) continue;
    const station = Core.prepStationFor(id);
    if (!station || !Core.unlockedIngredient(state, id)) continue;
    const shelf = Math.max(30, Math.round(num(item.shelfMin, 120) * num(eff.shelfMult, 1)));
    const cups = windowDemand(state, f, shelf) * share;
    const pending = state.prepTasks
      .filter(t => t.ingredientId === id)
      .reduce((s, t) => s + num(ING[t.ingredientId] && ING[t.ingredientId].yield, 1) * num(t.batches, 1), 0);
    const target = Math.ceil(cups * BUFFER);
    const deficit = target - Core.availableServings(state, id) - pending;
    if (deficit > 0) rows.push({ id, station, deficit, yield: Math.max(1, num(item.yield, 1)) });
  }
  rows.sort((a, b) => b.deficit - a.deficit || a.id.localeCompare(b.id));
  return rows;
}
function startPrepIfNeeded(state, f) {
  const busy = new Set(state.prepTasks.map(t => t.station));
  for (const row of prepNeeds(state, f)) {
    if (busy.has(row.station)) continue;
    const batches = clamp(Math.ceil(row.deficit / row.yield), 1, 3);
    const cost = Core.prepBatchCost(state, row.id, batches);
    if (state.cash < cost) continue;
    const r = Core.startPrepTask(state, { station: row.station, ingredientId: row.id, batches });
    if (r.ok) busy.add(row.station);
  }
}
/** 只在 perfect 窗口收锅（品质 100）。 */
function collectReady(state) {
  for (const task of state.prepTasks.slice()) {
    if (Core.prepTaskStatus(state, task) === 'perfect') Core.collectPrepTask(state, task.id);
  }
}

// ---------------------------------------------------------------------------
// 出杯
// ---------------------------------------------------------------------------
function pickOrder(state) {
  let best = null;
  let bestUrgency = Infinity;
  for (const o of state.orders) {
    if (o.status !== 'queued' || o.staffId) continue;
    if (!Core.canConsumeCup(state, o.targetCup).ok) continue;
    const urgency = o.type === 'delivery'
      ? num(o.deadline, 0) - state.clock.minute
      : num(o.patience, 0);
    if (urgency < bestUrgency) { bestUrgency = urgency; best = o; }
  }
  return best;
}
const queueLength = (state) => state.orders.filter(o => o.status === 'queued').length;

// ---------------------------------------------------------------------------
// 跑一天
// ---------------------------------------------------------------------------
function runDay(state, strat, acc) {
  const bot = { job: null, elapsed: 0 };
  let steps = 0;
  let opened = false;

  // ---- 准备阶段：投资、定价、备料 ----
  if (strat.invest === 'staff' || strat.invest === 'full') {
    if (!state.flags.staffHiring && state.cash - 500 >= RESERVE) Core.buyResearch(state, 'permit_staff');
    hireMaker(state, strat.invest === 'full' ? 2 : 1);
    if (strat.invest === 'full') hireMaker(state, 2); // 一天两次尝试，凑够 2 名制茶师
  }
  const spent = invest(state, strat.invest === 'full' ? 'research_equipment' : strat.invest, !!strat.delistNew);
  applyPricing(state, strat.pricing);
  for (const key of Object.keys(FORCE_PARTS)) state.repParts[key] = FORCE_PARTS[key];
  // 开门前拍下当天预测：营业中 forecast 会随 lateMult 缩水，不能中途重算。
  const dayForecast = Core.forecast(state);

  while (state.phase === 'prep' && steps++ < MAX_STEPS_PER_PHASE) {
    if (steps % 5 === 1) startPrepIfNeeded(state, dayForecast);
    collectReady(state);
    if (state.clock.minute >= OPEN_MIN) {
      const r = Core.openShop(state);
      opened = r.ok;
      if (r.ok) break;
      // 开不了门（比如全卖光了）：继续备料，稍后再试。
    }
    Core.tick(state, DT);
  }

  // ---- 营业阶段 ----
  let busySteps = 0;
  let backlogSteps = 0;
  let serviceSteps = 0;
  let peakQueue = 0;
  steps = 0;
  while (state.phase === 'service' && steps++ < MAX_STEPS_PER_PHASE) {
    Core.tick(state, DT);
    bot.elapsed += DT;
    serviceSteps++;
    const q = queueLength(state);
    if (q > 0) busySteps++;
    if (q > peakQueue) peakQueue = q;

    if (steps % 5 === 1 && state.clock.minute < CLOSE_MIN) startPrepIfNeeded(state, dayForecast);
    collectReady(state);

    // 1) 做完手里这杯
    if (bot.job && bot.elapsed >= bot.job.finishAt) {
      const order = state.orders.find(o => o.id === bot.job.id);
      if (order && order.status === 'queued' && !order.staffId) {
        Core.serveManual(state, order.id, Core.cupFromTarget(order.targetCup));
      }
      bot.job = null;
    }
    // 2) 手里没活就接下一杯（订单在队列里躺 clickSec 真实秒）
    if (!bot.job) {
      const order = pickOrder(state);
      if (order) bot.job = { id: order.id, finishAt: bot.elapsed + strat.clickSec };
    }
    // backlog：bot 动作之后，除了手上这杯之外还有客人在等 —— 真正的「产能跟不上」。
    if (queueLength(state) - (bot.job ? 1 : 0) > 0) backlogSteps++;
  }

  acc.serviceSteps += serviceSteps;
  acc.busySteps += busySteps;
  acc.backlogSteps += backlogSteps;
  acc.peakQueue = Math.max(acc.peakQueue, peakQueue);

  // ---- 打烊 + 日结 ----
  if (state.phase === 'service') Core.closeDay(state);
  const settled = Core.settleDay(state);
  if (!settled.ok) throw new Error('settleDay 失败: ' + settled.reason);
  const sum = settled.summary;

  acc.stockoutLost += num(sum.stockoutLost, 0);
  acc.expiredBatches += num(state.stats.expiredBatches, 0);
  acc.expiredServings += num(state.stats.expiredServings, 0);
  acc.days.push({
    day: sum.day,
    revenue: round2(sum.revenue),
    profit: round2(sum.profit),
    served: num(sum.served, 0),
    lost: num(sum.lost, 0),
    rep: round2(sum.rep),
    cash: round2(state.cash),
    busyPct: serviceSteps ? round2(busySteps / serviceSteps * 100) : 0,
    peakQueue
  });
  if (VERBOSE && !JSON_OUT) {
    const d = acc.days[acc.days.length - 1];
    console.log(`    d${String(d.day).padStart(2)} 收 ${String(d.revenue).padStart(6)} 利 ${String(d.profit).padStart(7)} ` +
      `出 ${String(d.served).padStart(3)} 失 ${String(d.lost).padStart(3)} 口碑 ${String(d.rep).padStart(5)} ` +
      `现金 ${String(d.cash).padStart(7)} busy ${String(d.busyPct).padStart(5)}% 峰值 ${d.peakQueue}` +
      (opened ? '' : '  (未开门)'));
  }
  return spent;
}

// ---------------------------------------------------------------------------
// 跑一种策略
// ---------------------------------------------------------------------------
function runStrategy(strat) {
  const state = Core.newGame(SEED);
  const acc = { stockoutLost: 0, expiredBatches: 0, expiredServings: 0, serviceSteps: 0, busySteps: 0, backlogSteps: 0, peakQueue: 0, days: [] };
  const startCash = state.cash;
  for (let d = 0; d < DAYS; d++) {
    runDay(state, strat, acc);
    if (state.phase !== 'settle') throw new Error('第 ' + state.day + ' 天日结后 phase=' + state.phase);
    if (d < DAYS - 1) {
      const next = Core.nextDay(state);
      if (!next.ok) throw new Error('nextDay 失败: ' + next.reason);
      if (next.ending) throw new Error('第 ' + state.day + ' 天被强制结业（应当已取消）');
    }
  }
  const netProfit = round2(state.totals.profit);
  const gs = Core.gradeScore ? Core.gradeScore(state) : null;
  const result = {
    id: strat.id,
    label: strat.label,
    days: DAYS,
    seed: SEED,
    netProfit,
    cash: round2(state.cash),
    debt: round2(num(state.debt, 0) + num(Core.bankOutstanding(state), 0)),
    served: num(state.totals.served, 0),
    lost: num(state.totals.losses, 0),
    stockoutLost: acc.stockoutLost,
    rep: round2(state.rep),
    stars: Core.starsForRep(state.rep),
    grade: Core.grade(state),
    score: gs ? gs.score : null,
    scoreParts: gs ? gs.parts : null,
    busyPct: acc.serviceSteps ? round2(acc.busySteps / acc.serviceSteps * 100) : 0,
    backlogPct: acc.serviceSteps ? round2(acc.backlogSteps / acc.serviceSteps * 100) : 0,
    peakQueue: acc.peakQueue,
    expiredBatches: acc.expiredBatches,
    expiredServings: acc.expiredServings,
    repParts: {
      taste: round2(state.repParts.taste), speed: round2(state.repParts.speed),
      service: round2(state.repParts.service), value: round2(state.repParts.value)
    },
    cashDelta: round2(state.cash - startCash),
    daily: acc.days
  };
  // 验收：第 15 天之后不再强制结局。
  const probe = Core.newGame(SEED);
  probe.day = DAYS;
  probe.phase = 'settle';
  const afterLast = Core.nextDay(probe);
  result.forcedEndingAfterLastDay = !!(afterLast && afterLast.ending) || probe.phase === 'ending';
  return result;
}

// ---------------------------------------------------------------------------
// 输出
// ---------------------------------------------------------------------------
function pad(v, n) {
  const s = String(v);
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}
function padLeft(v, n) {
  const s = String(v);
  return s.length >= n ? s : ' '.repeat(n - s.length) + s;
}
function printTable(results) {
  const head = ['策略', '净利', '期末现金', '债务', '售出', '流失', '缺料流失', '口碑', '评级', 'busy%', '积压%', '峰值队列', '过期批次'];
  const widths = [22, 8, 10, 8, 6, 6, 10, 7, 5, 7, 7, 9, 9];
  console.log(head.map((h, i) => (i === 0 ? pad(h, widths[i]) : padLeft(h, widths[i]))).join(' '));
  console.log(widths.map(w => '-'.repeat(w)).join(' '));
  for (const r of results) {
    const cells = [
      pad(`${r.id}`, widths[0]),
      padLeft(r.netProfit, widths[1]),
      padLeft(r.cash, widths[2]),
      padLeft(r.debt, widths[3]),
      padLeft(r.served, widths[4]),
      padLeft(r.lost, widths[5]),
      padLeft(r.stockoutLost, widths[6]),
      padLeft(r.rep, widths[7]),
      padLeft(r.grade, widths[8]),
      padLeft(r.busyPct + '%', widths[9]),
      padLeft(r.backlogPct + '%', widths[10]),
      padLeft(r.peakQueue, widths[11]),
      padLeft(r.expiredBatches, widths[12])
    ];
    console.log(cells.join(' '));
  }
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
let results = [];
let failure = null;
try {
  const list = ONLY.length ? STRATEGIES.filter(s => ONLY.includes(s.id)) : STRATEGIES;
  if (!list.length) throw new Error('没有匹配的策略：' + ONLY.join(','));
  for (const strat of list) {
    if (!JSON_OUT) process.stdout.write('· 模拟 ' + strat.id + ' …\r');
    results.push(runStrategy(strat));
  }
  if (!JSON_OUT) process.stdout.write(' '.repeat(40) + '\r');
} catch (err) {
  failure = err;
}

if (failure) {
  if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: String(failure && failure.stack || failure) }, null, 2));
  else console.error('balance-sim 运行失败：', failure);
  process.exit(1);
}

const baseline = results.find(r => r.id === 'baseline');
const baselineIsS = !!baseline && baseline.grade === 'S';
const forcedEnding = results.some(r => r.forcedEndingAfterLastDay);

if (JSON_OUT) {
  console.log(JSON.stringify({
    ok: !baselineIsS && !forcedEnding,
    days: DAYS,
    seed: SEED,
    gate: { baselineIsS, forcedEnding },
    results
  }, null, 2));
} else {
  console.log(`半糖日常 balance-sim · ${DAYS} 天 · seed ${SEED} · 出杯按 clickSec 工作模型 · 备料 buffer ${BUFFER}`);
  console.log('');
  printTable(results);
  console.log('');
  for (const r of results) {
    console.log(`  ${pad(r.id, 16)} ${r.label} · 细项 口味 ${r.repParts.taste} / 速度 ${r.repParts.speed} / 服务 ${r.repParts.service} / 性价比 ${r.repParts.value}`);
  }
  console.log('');
  if (forcedEnding) console.log('✗ 第 ' + DAYS + ' 天之后仍被强制结业（应当已取消）');
  else console.log('✓ 第 ' + DAYS + ' 天之后不再强制结业');
  if (baseline) {
    if (baselineIsS) console.log('✗ baseline 评级为 S —— 零投资纯手工不该拿 S');
    else console.log('✓ baseline 评级为 ' + baseline.grade + '（不再是 S）');
  }
}

process.exit(GATE && (baselineIsS || forcedEnding) ? 1 : 0);
