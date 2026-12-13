/* 半糖日常 2.2 · 集成测试（QA-01）
 * 只用真实 Data + Core（Node 纯逻辑，无 DOM），覆盖：
 *  - 完整一天：备料 → 调价/团购 → 开门 → 手工出杯（正/错）→ 打烊 → 日结 → 次日
 *  - 一直开下去（不再有第 15 天强制结局）→ 准备阶段自愿结业 → 继续无尽经营
 *  - 员工自动制作 + 工资结算
 *  - 外卖打包 / 配送 / 平台评分
 *  - 错误出杯评价（可出杯、低评、不崩溃）
 *  - 共享库存 / 工位容量不重复扣
 *  - 备战品质窗口 / 保质期过期
 *  - 定价 / 团购极端值与需求公式有限性
 *  - 营业中存读恢复（队列不重复、不丢单）
 *  - 应急借款
 *  - 全局 NaN / Infinity 扫描
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Data = require('../js/data.js');
const Core = require('../js/core.js');

const B = Data.BALANCE || {};
const GMPS = B.gameMinutesPerSecond || 2;
const OPEN_MIN = B.openMinute || 600;
const CLOSE_MIN = B.closeMinute || 1200;

const STARTER = ['grape', 'strawberry', 'boba', 'boya'];
const NON_PANTRY = Data.INGREDIENTS.filter(i => i && !i.pantry && i.prepMin > 0);

// ---------------------------------------------------------------
// helpers
// ---------------------------------------------------------------
function newState(seed) {
  const s = Core.newGame(seed || 20240101);
  assert.equal(s.phase, 'prep');
  assert.equal(s.day, 1);
  assert.equal(s.clock.minute, 480);
  return s;
}

/** 用 Core.tick 推进准备阶段时钟（2 游戏分钟 / 真实秒）。 */
function prepTickTo(s, minute) {
  const delta = minute - s.clock.minute;
  if (delta > 0) Core.tick(s, delta / GMPS);
}

/** 开工 + 推进到 readyAt + 收取；返回 batch。 */
function prep(s, station, ingredientId, batches) {
  const started = Core.startPrepTask(s, { station, ingredientId, batches: batches || 1 });
  assert.equal(started.ok, true, `备料开工失败 ${ingredientId}: ${started.reason}`);
  prepTickTo(s, started.task.readyAt);
  const collected = Core.collectPrepTask(s, started.task.id);
  assert.equal(collected.ok, true, `备料收取失败 ${ingredientId}: ${collected.reason}`);
  return collected.batch;
}

/** 备一组能做出 4 款初始饮品的原料。 */
function prepStarterStock(s, batches) {
  const n = batches || 2;
  prep(s, 'tea', 'four', n);
  prep(s, 'tea', 'jasmine', n);
  prep(s, 'tea', 'dahongpao', n);
  prep(s, 'foam', 'cheese', n);
  prep(s, 'pearl', 'blackpearl', n);
  prep(s, 'fruit', 'grape', n);
  prep(s, 'fruit', 'strawberry', n);
}

/**
 * 保质期现在在营业中也会生效（tick 里就会清过期批次），所以测试不能再假设
 * 「备一次料够卖一整天」。缺料时补一锅，保证被测行为（出杯/扣库存）仍能观察到。
 */
function restock(s, station, ingredientId) {
  if (Core.availableServings(s, ingredientId) >= 1) return false;
  // 工位上如果有已经做好的任务先收掉，否则工位一直被占着补不了料。
  for (const t of s.prepTasks.slice()) {
    if (Core.prepTaskProgress(s, t) >= 1) Core.collectPrepTask(s, t.id);
  }
  const started = Core.startPrepTask(s, { station, ingredientId, batches: 1 });
  if (!started.ok) return false;
  prepTickTo(s, started.task.readyAt);
  return Core.collectPrepTask(s, started.task.id).ok;
}
function restockGrapeCup(s) {
  restock(s, 'tea', 'four');
  restock(s, 'foam', 'cheese');
  restock(s, 'fruit', 'grape');
}

function stockSnapshot(s) {
  const out = {};
  for (const i of NON_PANTRY) out[i.id] = Core.availableServings(s, i.id);
  return out;
}

/** 复制 targetCup 并故意做错一个核心项（茶底置空 = 确定 mismatch）。 */
function wrongCupFor(order) {
  const cup = Core.cupFromTarget(order.targetCup);
  cup.tea = null;
  return cup;
}

/** 服务阶段推进到打烊；每 tick 后回调 onTick(state)。 */
function runServiceToClosing(s, onTick, maxTicks) {
  const limit = maxTicks || 900;
  let ticks = 0;
  while (s.phase === 'service' && ticks < limit) {
    Core.tick(s, 1);
    ticks++;
    if (onTick) onTick(s);
  }
  assert.notEqual(s.phase, 'service', '营业阶段未在预期 tick 内进入打烊');
  assert.equal(s.phase, 'closing');
  return ticks;
}

function assertNoBadNumbers(value, label, seen) {
  seen = seen || new Set();
  if (value == null) return;
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), label + ' 出现非有限数字: ' + value);
    return;
  }
  if (typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach(function (v, i) { assertNoBadNumbers(v, label + '[' + i + ']', seen); });
    return;
  }
  for (const k of Object.keys(value)) {
    assertNoBadNumbers(value[k], label + '.' + k, seen);
  }
}

/** 全量扫描：序列化后不应出现 NaN/Infinity 字面量，且递归数字均有限。 */
function assertCleanState(s, label) {
  const text = Core.serialize(s);
  assert.ok(!/NaN|Infinity|undefined/.test(text), label + ' 序列化包含 NaN/Infinity/undefined');
  assertNoBadNumbers(s, label);
}

/** 找出“今日候选含制茶师”的种子（候选生成使用确定性 RNG）。 */
function seedWithMaker() {
  for (let seed = 1; seed <= 800; seed++) {
    const s = Core.newGame(seed);
    const candidates = Core.refreshCandidates(s);
    const index = candidates.findIndex(c => c.role === 'maker');
    if (index >= 0) return { seed: seed, index: index };
  }
  throw new Error('未找到含制茶师候选的种子');
}
const MAKER = seedWithMaker();

/** 新建一局并雇佣/排班一名制茶师；返回员工。 */
function stateWithMaker(seed) {
  const s = Core.newGame(seed);
  const buy = Core.buyResearch(s, 'permit_staff');
  assert.equal(buy.ok, true, '研发招聘许可失败: ' + buy.reason);
  const candidates = Core.refreshCandidates(s);
  const index = candidates.findIndex(c => c.role === 'maker');
  assert.ok(index >= 0, '当日候选里没有制茶师');
  const hired = Core.hireStaff(s, index);
  assert.equal(hired.ok, true, '招聘失败: ' + hired.reason);
  const maker = s.staff.roster[s.staff.roster.length - 1];
  const assigned = Core.assignStaff(s, maker.id, 'maker');
  assert.equal(assigned.ok, true, '排班失败: ' + assigned.reason);
  return { state: s, maker: maker };
}

// ---------------------------------------------------------------
// 1. 完整一天
// ---------------------------------------------------------------
test('完整一天：备料→调价/团购→开门→手工出杯（对/错）→打烊→日结→次日', function () {
  const s = newState(20240101);
  prepStarterStock(s, 2);

  // 调价
  const priced = Core.setPrice(s, 'grape', { price: 24 });
  assert.equal(priced.ok, true);
  assert.equal(Core.menuEntry(s, 'grape').price, 24);

  // 团购：签约（0 元模板）→ 预计订单增加 → 保留到开门
  const camp = Core.addCampaign(s, { templateId: 'second_half' });
  assert.equal(camp.ok, true);
  assert.equal(s.campaigns.length, 1);
  assert.equal(Core.removeCampaign(s, camp.campaign.id).ok, true, '团购应可提前结束');
  assert.equal(s.campaigns.length, 0);
  const camp2 = Core.addCampaign(s, { templateId: 'opening_event' });
  assert.equal(camp2.ok, true);

  const forecast = Core.forecast(s);
  assert.ok(forecast.expectedOrders > 0);
  assert.ok(Number.isFinite(forecast.expectedOrders));
  assert.ok(forecast.conversion > 0 && forecast.conversion <= 1.2);

  const opened = Core.openShop(s);
  assert.equal(opened.ok, true, '开门失败: ' + opened.reason);
  assert.equal(s.phase, 'service');
  assert.ok(s.service.plan.length > 0);
  assert.equal(s.stats.dayOrdersTarget, s.service.plan.length);

  let served = 0;
  let wrongServed = null;
  let correctServed = 0;
  const ticks = runServiceToClosing(s, function (state) {
    const queued = state.orders.filter(o => o.status === 'queued' && o.type === 'walkin');
    for (const order of queued) {
      const isWrong = !wrongServed;
      const cup = isWrong ? wrongCupFor(order) : Core.cupFromTarget(order.targetCup);
      const res = Core.serveManual(state, order.id, cup);
      if (!res.ok) continue;
      if (isWrong) wrongServed = { order: order, review: res.review };
      else correctServed++;
      served++;
    }
  });

  assert.ok(ticks >= 1);
  assert.ok(served >= 1, '一整天至少应出杯一次');
  assert.ok(wrongServed, '应至少做过一杯错误配方');
  assert.equal(wrongServed.review.coreWrong, true, '错误配方应被判定 coreWrong');
  assert.ok(wrongServed.review.rating <= 3.5, '核心配方错误时总评应被压到 3.5 星以内，实际 ' + wrongServed.review.rating);
  assert.ok(wrongServed.review.score < 100);
  assert.ok(wrongServed.review.text.length > 0);
  assert.equal(wrongServed.order.status, 'done');
  assert.ok(correctServed >= 1, '应至少完成一杯正确配方');
  assert.ok(s.stats.served >= served);
  assert.ok(s.stats.revenue > 0);
  assert.ok(s.stats.perfect + s.stats.good + s.stats.bad >= served);
  assert.ok(s.stats.reviews.length >= 1);

  // 进入打烊时所有订单必须是终态
  const live = s.orders.filter(o => !['done', 'lost'].includes(o.status));
  assert.equal(live.length, 0, '打烊后仍有未结束订单: ' + live.map(o => o.id + ':' + o.status).join(','));

  const waste = Core.wasteOptions(s);
  assert.ok(waste.servings >= 0);
  assert.equal(Core.chooseWaste(s, 'recycle').ok, true);
  assert.equal(s.closing.wasteChoice, 'recycle');

  const settled = Core.settleDay(s);
  assert.equal(settled.ok, true, '日结失败: ' + settled.reason);
  assert.equal(s.phase, 'settle');
  const sum = settled.summary;
  assert.ok(Number.isFinite(sum.revenue) && sum.revenue > 0);
  assert.ok(Number.isFinite(sum.profit));
  assert.ok(Number.isFinite(sum.wages) && sum.wages >= 0);
  assert.ok(Number.isFinite(sum.rent) && sum.rent > 0);
  assert.equal(sum.loans, 0, '开局 3000 现金不应需要借款');
  assert.equal(s.totals.days, 1);
  assertCleanState(s, 'day1-settle');

  const next = Core.nextDay(s);
  assert.equal(next.ok, true, '进入下一天失败: ' + next.reason);
  assert.equal(s.day, 2);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock.minute, 480);
  assert.equal(s.batches.length, 0, '打烊后剩余批次不应保留');
  assert.equal(s.prepTasks.length, 0);
  assert.equal(s.orders.length, 0);
  assert.equal(s.stats.served, 0);
  assert.equal(s.staff.candidates.length, 3, '次日应刷新 3 名候选');
  assert.equal(s.staff.lastRefreshDay, s.day);
  assertCleanState(s, 'day2-prep');
});

// ---------------------------------------------------------------
// 2. 共享库存 / 工位容量
// ---------------------------------------------------------------
test('共享库存按杯扣一次、工位容量拒绝并发、重复收取被拒绝', function () {
  const s = newState(777);
  const four = prep(s, 'tea', 'four', 1);
  const cheese = prep(s, 'foam', 'cheese', 1);
  const grape = prep(s, 'fruit', 'grape', 1);
  assert.equal(four.servings, 6);
  assert.equal(cheese.servings, 5);
  assert.equal(grape.servings, 5);

  // 工位容量：茶炉初始 1 个位
  const t1 = Core.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  assert.equal(t1.ok, true);
  const t2 = Core.startPrepTask(s, { station: 'tea', ingredientId: 'jasmine', batches: 1 });
  assert.equal(t2.ok, false, '茶炉只有一个位，第二个任务应被拒绝');
  assert.match(t2.reason, /忙/);
  prepTickTo(s, t1.task.readyAt);
  assert.equal(Core.collectPrepTask(s, t1.task.id).ok, true);
  assert.equal(Core.collectPrepTask(s, t1.task.id).ok, false, '同一任务不能重复收取');
  assert.equal(Core.startPrepTask(s, { station: 'tea', ingredientId: 'jasmine', batches: 1 }).ok, true, '工位空出后应能再开工');

  // 开门后手动做两杯同配方，库存每次只扣 1 份
  assert.equal(Core.setPrice(s, 'grape', { price: 22 }).ok, true);
  const opened = Core.openShop(s);
  assert.equal(opened.ok, true, '开门失败: ' + opened.reason);

  let made = 0;
  for (let i = 0; i < 400 && made < 2; i++) {
    Core.tick(s, 1);
    restockGrapeCup(s);
    const order = (s.orders || []).find(function (o) {
      return o.type === 'walkin' && o.status === 'queued' && o.drinkId === 'grape' && !o.targetCup.extraTopping;
    });
    if (!order) continue;
    const before = stockSnapshot(s);
    const res = Core.serveManual(s, order.id, Core.cupFromTarget(order.targetCup));
    if (!res.ok) continue;
    const after = stockSnapshot(s);
    assert.equal(after.four, before.four - 1, 'four 每杯只扣 1 份');
    assert.equal(after.cheese, before.cheese - 1, 'cheese 每杯只扣 1 份');
    assert.equal(after.grape, before.grape - 1, 'grape 每杯只扣 1 份');
    for (const id of Object.keys(before)) {
      if (['four', 'cheese', 'grape'].includes(id)) continue;
      assert.equal(after[id], before[id], id + ' 不应被这一杯扣减');
    }
    // 同一订单重复出杯必须被拒绝，且不再扣库存
    const beforeRepeat = stockSnapshot(s);
    const repeat = Core.serveManual(s, order.id, Core.cupFromTarget(order.targetCup));
    assert.equal(repeat.ok, false, '已完成的订单不能重复出杯');
    assert.deepEqual(stockSnapshot(s), beforeRepeat, '重复出杯不应再扣库存');
    made++;
  }
  assert.equal(made, 2, '应完成两杯共享库存的手工出杯');
  assertCleanState(s, 'shared-stock');
});

// ---------------------------------------------------------------
// 3. 错误出杯评价
// ---------------------------------------------------------------
test('错误出杯：仍可出杯、评价低、不崩溃、无 NaN', function () {
  const s = newState(4242);
  prepStarterStock(s, 1);
  assert.equal(Core.openShop(s).ok, true);

  let tested = 0;
  for (let i = 0; i < 300 && tested < 2; i++) {
    Core.tick(s, 1);
    restockGrapeCup(s);
    const order = (s.orders || []).find(function (o) {
      return o.type === 'walkin' && o.status === 'queued' && o.drinkId === 'grape';
    });
    if (!order) continue;
    const cup = Core.cupFromTarget(order.targetCup);
    cup.tea = null;              // 核心配方项缺失 → 仍允许出杯
    const res = Core.serveManual(s, order.id, cup);
    assert.equal(res.ok, true, '做错配方也必须能出杯: ' + res.reason);
    assert.equal(res.review.coreWrong, true);
    assert.ok(res.review.rating <= 3.5);
    assert.ok(res.review.rating >= 1);
    assert.ok(Number.isFinite(res.review.score));
    assert.equal(order.status, 'done');
    assert.equal(order.madeBy, 'player');
    assert.ok(s.stats.bad + s.stats.good + s.stats.perfect >= 1);

    // 直接调用 scoreCup：不同错误方向都应得到低分且有限
    const badCup = Core.cupFromTarget(order.targetCup);
    badCup.toppings = ['blackpearl'];
    badCup.syrup = ['caramel'];
    badCup.sugar = order.targetCup.sugar === 0 ? 10 : 0;
    const score = Core.scoreCup(s, order, badCup);
    assert.ok(Number.isFinite(score.score));
    assert.ok(score.coreWrong === true);
    tested++;
  }
  assert.equal(tested, 2, '应完成两次错误出杯');
  assertCleanState(s, 'wrong-cup');
});

// ---------------------------------------------------------------
// 4. 员工自动制作 + 工资日结
// ---------------------------------------------------------------
test('员工自动制作至少 1 单，工资在日结扣除，次日保留员工', function () {
  const setup = stateWithMaker(MAKER.seed);
  const s = setup.state;
  const maker = setup.maker;
  assert.ok(s.flags.staffHiring);
  assert.equal(maker.station, 'maker');

  // 店员可以身兼数职：同一人可以临时去打包岗，再回制作岗
  const multiRole = Core.assignStaff(s, maker.id, 'packer');
  assert.equal(multiRole.ok, true);
  assert.equal(s.staff.roster.find(x => x.id === maker.id).station, 'packer');
  assert.equal(Core.assignStaff(s, maker.id, 'maker').ok, true);

  prep(s, 'tea', 'four', 3);
  prep(s, 'tea', 'jasmine', 3);
  prep(s, 'tea', 'dahongpao', 3);
  prep(s, 'foam', 'cheese', 3);
  prep(s, 'pearl', 'blackpearl', 3);
  prep(s, 'fruit', 'grape', 3);
  prep(s, 'fruit', 'strawberry', 3);

  assert.equal(Core.openShop(s).ok, true);
  let staffOrder = null;
  for (let i = 0; i < 900 && s.phase === 'service' && !staffOrder; i++) {
    Core.tick(s, 1);
    staffOrder = (s.orders || []).find(o => o.madeBy === 'staff' && o.status === 'done') || null;
  }
  assert.ok(staffOrder, '制茶师应自动完成至少 1 单');
  assert.equal(staffOrder.madeBy, 'staff');
  assert.ok(staffOrder.review && Number.isFinite(staffOrder.review.rating));
  assert.ok(s.stats.served >= 1);
  assert.ok(maker.stamina <= 100 && maker.stamina < 100, '制作应消耗体力');

  // 工资在日结扣除
  if (s.phase === 'service') Core.closeDay(s);
  assert.equal(s.phase, 'closing');
  const wage = maker.wage;
  assert.equal(s.closing.wages, wage);
  const settled = Core.settleDay(s);
  assert.equal(settled.ok, true);
  assert.equal(settled.summary.wages, wage);
  assert.equal(Core.nextDay(s).ok, true);
  assert.equal(s.day, 2);
  assert.equal(s.staff.roster.length, 1, '次日应保留员工');
  assert.equal(s.staff.roster[0].id, maker.id);
  assertCleanState(s, 'staff-day');
});

// ---------------------------------------------------------------
// 5. 外卖打包 / 配送 / 平台评分
// ---------------------------------------------------------------
test('外卖：开启平台→生成配送单→手工出杯→打包→骑手→完成；超时配送扣平台评分', function () {
  const s = newState(9090);
  assert.equal(Core.buyResearch(s, 'platform_blue').ok, true);
  assert.equal(Core.setPlatform(s, 'blue', true).ok, true);
  assert.equal(s.platforms.blue.enabled, true);
  prepStarterStock(s, 3);
  assert.equal(Core.openShop(s).ok, true);

  const f = Core.forecast(s);
  assert.ok(f.platformOrders.blue > 0, '开启平台后应预测到外卖单');
  assert.ok(s.service.plan.some(p => p.type === 'delivery' && p.platform === 'blue'), '排单应包含外卖单');

  let delivered = 0;
  for (let i = 0; i < 1200 && s.phase === 'service' && delivered < 1; i++) {
    Core.tick(s, 1);
    // 手动给排队外卖单出杯（走 packing → delivering → done）
    for (const order of s.orders) {
      if (order.type !== 'delivery' || order.status !== 'queued') continue;
      const res = Core.serveManual(s, order.id, Core.cupFromTarget(order.targetCup));
      if (res.ok) {
        assert.equal(order.status, 'packing');
        assert.equal(res.pendingDelivery, true);
      }
    }
    for (const order of s.orders) {
      if (order.type === 'delivery' && order.status === 'done' && !order.__counted) {
        order.__counted = true;
        delivered++;
        assert.ok(order.review && Number.isFinite(order.review.rating));
        assert.equal(order.madeBy, 'player');
      }
    }
  }
  assert.ok(delivered >= 1, '应至少完成 1 单外卖配送');
  assert.ok(s.stats.deliveries >= 1);
  assert.ok(s.stats.platformFees > 0, '平台抽成/骑手费应记录');
  assert.ok(s.platforms.blue.rating <= 5 && s.platforms.blue.rating >= 1);
  assertCleanState(s, 'delivery-day');
});

test('外卖：配送中超过 deadline 的订单完成时标记 late 并扣平台评分', function () {
  const s = newState(9091);
  assert.equal(Core.buyResearch(s, 'platform_blue').ok, true);
  assert.equal(Core.setPlatform(s, 'blue', true).ok, true);
  prepStarterStock(s, 2);
  assert.equal(Core.openShop(s).ok, true);

  let done = false;
  for (let i = 0; i < 1200 && s.phase === 'service' && !done; i++) {
    Core.tick(s, 1);
    const queued = s.orders.find(function (o) {
      return o.type === 'delivery' && o.status === 'queued';
    });
    if (queued) {
      const res = Core.serveManual(s, queued.id, Core.cupFromTarget(queued.targetCup));
      if (res.ok) {
        const ratingBefore = s.platforms.blue.rating;
        queued.deadline = s.clock.minute - 1;   // 强制配送中超过 deadline
        for (let k = 0; k < 160 && s.phase === 'service' && queued.status !== 'done'; k++) Core.tick(s, 1);
        if (queued.status === 'done') {
          assert.equal(queued.late, true, '超过 deadline 的配送单应标记 late');
          assert.ok(s.platforms.blue.rating < ratingBefore, '超时配送应降低平台评分 (' + ratingBefore + ' → ' + s.platforms.blue.rating + ')');
          assert.ok(s.stats.lateDeliveries >= 1);
          done = true;
        }
      }
    }
  }
  assert.equal(done, true, '应完成一单超时配送');
  assertCleanState(s, 'late-delivery');
});

// ---------------------------------------------------------------
// 6. 营业中保存 / 读取恢复
// ---------------------------------------------------------------
test('营业中保存→读取：价格/研发/员工/日期/队列保持，继续 tick 不重复生成订单', function () {
  const s = stateWithMaker(MAKER.seed).state;
  Core.buyResearch(s, 'platform_blue');
  Core.setPlatform(s, 'blue', true);
  assert.equal(Core.setPrice(s, 'grape', { price: 23, deliveryPrice: 27 }).ok, true);
  prep(s, 'tea', 'four', 2);
  prep(s, 'tea', 'jasmine', 2);
  prep(s, 'foam', 'cheese', 2);
  prep(s, 'pearl', 'blackpearl', 2);
  prep(s, 'fruit', 'grape', 2);
  prep(s, 'fruit', 'strawberry', 2);
  assert.equal(Core.openShop(s).ok, true);
  for (let i = 0; i < 40; i++) Core.tick(s, 1);   // 生成一些订单
  assert.ok(s.orders.length >= 1);

  const before = {
    day: s.day, cash: s.cash, phase: s.phase, minute: s.clock.minute,
    menuGrape: JSON.parse(JSON.stringify(Core.menuEntry(s, 'grape'))),
    research: s.research.nodes.slice(),
    staff: s.staff.roster.map(x => ({ id: x.id, role: x.role, station: x.station, wage: x.wage })),
    platforms: JSON.parse(JSON.stringify(s.platforms)),
    orderIds: s.orders.map(o => o.id),
    planIndex: s.service.planIndex,
    planLen: s.service.plan.length,
    nextOrderId: s.nextOrderId,
    statsOrders: s.stats.orders
  };

  // 契约：serialize/sanitize 往返
  const raw = Core.serialize(s);
  const loaded = Core.sanitize(raw);
  assert.ok(loaded, 'sanitize 应能读回合法状态');
  assert.equal(loaded.day, before.day);
  assert.equal(loaded.cash, before.cash);
  assert.equal(loaded.phase, 'service');
  assert.equal(loaded.clock.paused, true, '营业中读档默认暂停');
  assert.deepEqual(Core.menuEntry(loaded, 'grape'), before.menuGrape);
  assert.deepEqual(loaded.research.nodes, before.research);
  assert.deepEqual(loaded.staff.roster.map(x => ({ id: x.id, role: x.role, station: x.station, wage: x.wage })), before.staff);
  assert.deepEqual(loaded.platforms, before.platforms);
  assert.deepEqual(loaded.orders.map(o => o.id), before.orderIds, '读档不应丢单/重复单');
  assert.equal(loaded.service.planIndex, before.planIndex);
  assert.equal(loaded.service.plan.length, before.planLen);
  assert.equal(loaded.nextOrderId, before.nextOrderId);
  assert.equal(loaded.stats.orders, before.statsOrders);
  assert.equal(loaded.clock.minute, before.minute);

  // simulate localStorage save()/load()
  const hadStorage = Object.prototype.hasOwnProperty.call(globalThis, 'localStorage');
  const oldStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); }
  };
  try {
    Core.save(s);
    const fromStorage = Core.load();
    assert.ok(fromStorage, 'Core.load() 应能读回存档');
    assert.equal(fromStorage.day, before.day);
    assert.equal(Core.menuEntry(fromStorage, 'grape').price, 23);
    assert.equal(fromStorage.staff.roster.length, 1);
  } finally {
    if (hadStorage) globalThis.localStorage = oldStorage;
    else delete globalThis.localStorage;
  }

  // 继续营业：不给暂停，tick 不应重复生成已生成订单
  loaded.clock.paused = false;
  const existing = new Set(loaded.orders.map(o => o.id));
  const existingCount = loaded.orders.length;
  for (let i = 0; i < 30; i++) Core.tick(loaded, 1);
  const ids = loaded.orders.map(o => o.id);
  assert.equal(new Set(ids).size, ids.length, '恢复后订单 ID 不应重复');
  for (const id of existing) assert.ok(ids.includes(id), '恢复后原有的单不应消失: ' + id);
  assert.ok(loaded.orders.length >= existingCount);
  assert.ok(loaded.service.planIndex >= before.planIndex);
  assert.ok(loaded.stats.orders >= before.statsOrders);
  assertCleanState(loaded, 'resume-service');
});

// ---------------------------------------------------------------
// 7. 15 天推进 + 自愿结业 + 无尽
// ---------------------------------------------------------------
test('15 天不再强制结局：一直开下去，玩家可主动结业并继续无尽经营', function () {
  const s = newState(31415);
  const daily = { served: 0, lost: 0, loans: 0 };
  let guard = 0;
  while (s.day <= 15 && guard++ < 40) {
    assert.equal(s.phase, 'prep', '第 ' + s.day + ' 天应从准备阶段开始');
    prep(s, 'tea', 'four', 3);
    prep(s, 'foam', 'cheese', 3);
    prep(s, 'fruit', 'grape', 3);
    const opened = Core.openShop(s);
    assert.equal(opened.ok, true, '第 ' + s.day + ' 天开门失败: ' + opened.reason);
    runServiceToClosing(s, null, 900);
    const settled = Core.settleDay(s);
    assert.equal(settled.ok, true, '第 ' + s.day + ' 天日结失败: ' + settled.reason);
    daily.served += settled.summary.served;
    daily.lost += settled.summary.lost;
    daily.loans += settled.summary.loans;
    assertCleanState(s, 'day' + s.day + '-settle');
    const wasDay = s.day;
    const next = Core.nextDay(s);
    assert.equal(next.ok, true);
    assert.ok(!next.ending, '第 ' + wasDay + ' 天日结后不应被强制结业');
    assert.notEqual(s.phase, 'ending', '第 ' + wasDay + ' 天不应强制进入结局');
  }
  // 第 15 天之后照常进入第 16 天的准备阶段。
  assert.equal(s.day, 16);
  assert.equal(s.phase, 'prep');
  assert.equal(s.totals.days, 15);
  assert.equal(s.flags.endingSeen, false, '没主动结业就不该标记看过结局');
  assert.ok(daily.lost > 0, '无人做茶时应有流失订单');
  assert.equal(s.dayHistory.length, 15, '每天日结都应写入 dayHistory');
  assertCleanState(s, 'day16-prep');

  // 玩家主动结业：只能在准备阶段。
  s.phase = 'service';
  assert.equal(Core.retire(s).ok, false, '营业中不能结业');
  s.phase = 'prep';
  const retired = Core.retire(s);
  assert.equal(retired.ok, true);
  assert.equal(retired.day, 16);
  assert.ok(['S', 'A', 'B', 'C'].includes(retired.grade), '评级应为 S/A/B/C，实际 ' + retired.grade);
  assert.equal(s.phase, 'ending');
  assert.equal(s.flags.endingSeen, true);
  assertCleanState(s, 'ending');

  // 读档后 phase='ending' 仍能被 sanitize 正确读回
  const loaded = Core.sanitize(Core.serialize(s));
  assert.ok(loaded);
  assert.equal(loaded.phase, 'ending');
  assert.equal(loaded.dayHistory.length, 15);

  // 无尽经营：结局后继续下一天
  const endless = Core.nextDay(s);
  assert.equal(endless.ok, true);
  assert.equal(s.day, 17);
  assert.equal(s.phase, 'prep');
});

// ---------------------------------------------------------------
// 8. 备战品质 / 保质期
// ---------------------------------------------------------------
test('备料品质窗口（早/完美/尚可/晚）与批次过期', function () {
  const s = newState(5150);
  const t = Core.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  assert.equal(t.ok, true);

  prepTickTo(s, t.task.readyAt - 10);
  const early = Core.collectPrepTask(s, t.task.id);
  assert.equal(early.ok, true);
  assert.equal(early.quality, 65, '提前太多起锅应为 65 品质');
  assert.equal(early.batch.servings, 6);
  assert.equal(Core.collectPrepTask(s, t.task.id).ok, false, '重复收取应失败');

  const t2 = Core.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  prepTickTo(s, t2.task.readyAt - 2);
  const perfect = Core.collectPrepTask(s, t2.task.id);
  assert.equal(perfect.quality, 100, '完美窗口内起锅品质 100');

  const t3 = Core.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  prepTickTo(s, t3.task.readyAt + 7);
  const good = Core.collectPrepTask(s, t3.task.id);
  assert.equal(good.quality, 82, '窗口外 10 分钟内品质 82');

  const t4 = Core.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  prepTickTo(s, t4.task.readyAt + 12);
  const late = Core.collectPrepTask(s, t4.task.id);
  assert.equal(late.quality, 60, '超窗太久品质 60');

  // 常备 / 锁定 / 工位不匹配
  assert.equal(Core.startPrepTask(s, { station: 'tea', ingredientId: 'fresh', batches: 1 }).ok, false, '常备原料不需要备料');
  assert.equal(Core.startPrepTask(s, { station: 'tea', ingredientId: 'mango', batches: 1 }).ok, false, '未解锁原料不能备料');
  assert.equal(Core.startPrepTask(s, { station: 'foam', ingredientId: 'four', batches: 1 }).ok, false, '工位不匹配应拒绝');

  // 过期：four 保质 240 分钟。现在 tick 里就会自动清理（不再只在打烊时清一次）。
  const maxExpiry = Math.max.apply(null, s.batches.map(b => b.expiresAt));
  prepTickTo(s, maxExpiry + 1);
  assert.equal(Core.availableServings(s, 'four'), 0, '过期批次应在 tick 中被清理');
  assert.ok(s.stats.expiredBatches > 0, '过期批次应被计数');
  assert.ok(s.stats.expiredServings > 0, '过期份数应被计数');
  assert.equal(Core.expireBatches(s), 0, '已被 tick 清理过，不应重复计数');
  assertCleanState(s, 'prep-quality');
});

// ---------------------------------------------------------------
// 9. 定价 / 团购极端值
// ---------------------------------------------------------------
test('定价与团购极端值不产生 NaN，需求/转化始终在合法区间', function () {
  const s = newState(6161);

  assert.equal(Core.setPrice(s, 'grape', { price: 0 }).ok, false, '价格必须 > 0');
  assert.equal(Core.setPrice(s, 'grape', { price: -5 }).ok, false);
  assert.equal(Core.setPrice(s, 'grape', { price: 40 }).ok, false, '价格不能超过建议价 1.5 倍');
  const nanPrice = Core.setPrice(s, 'grape', { price: NaN });
  assert.equal(nanPrice.ok, true);
  assert.ok(Number.isFinite(Core.menuEntry(s, 'grape').price));
  assert.equal(Core.setPrice(s, 'grape', { price: 1 }).ok, true, '最低 1 元允许');
  assert.equal(Core.menuEntry(s, 'grape').price, 1);
  assert.equal(Core.setPrice(s, 'grape', { deliveryPrice: 9999 }).ok, true);
  assert.equal(Core.menuEntry(s, 'grape').deliveryPrice, 9999);

  // 团购：最多 2 个；现金不足拒绝；极端规格不崩
  assert.equal(Core.addCampaign(s, { templateId: 'second_half' }).ok, true);
  assert.equal(Core.addCampaign(s, { templateId: 'student_combo' }).ok, true);
  assert.equal(Core.addCampaign(s, { templateId: 'groupbuy_deal' }).ok, false, '同渠道/总数最多 2 个活动');
  s.cash = 0;
  assert.equal(Core.addCampaign(s, { templateId: 'opening_event' }).ok, false, '现金不足不能签约');
  s.cash = 3000;
  const extreme = Core.addCampaign(s, {
    templateId: 'second_half', discount: 5, quota: -3, days: 0, orderBoost: 99,
    avgPriceMult: -2, fixedTraffic: 99999
  });
  assert.equal(extreme.ok, false, '已经有 2 个活动时不能再加');

  // 极端菜单 + 有活动时的预测/排单必须有限
  for (const m of s.menu) { m.price = 1; m.deliveryPrice = 9999; }
  const f = Core.forecast(s);
  for (const k of ['walkins', 'conversion', 'walkinOrders', 'deliveryOrders', 'groupBuyOrders', 'expectedOrders', 'priceIndex', 'stars']) {
    assert.ok(Number.isFinite(f[k]), 'forecast.' + k + ' 应为有限数字');
  }
  const pricing = (Data.BALANCE && Data.BALANCE.pricing) || {};
  assert.ok(f.conversion >= Number(pricing.conversionMin || 0.25) && f.conversion <= Number(pricing.conversionMax || 1.35));
  assert.ok(f.walkins >= 4);
  assert.ok(f.expectedOrders >= 0);
  assertCleanState(s, 'extreme-pricing');
});

// ---------------------------------------------------------------
// 10. 应急借款
// ---------------------------------------------------------------
test('日结现金不足时按缺口继续借款（5% 利息、计入债务）', function () {
  const s = newState(7272);
  prep(s, 'tea', 'four', 1);
  prep(s, 'foam', 'cheese', 1);
  prep(s, 'fruit', 'grape', 1);
  assert.equal(Core.openShop(s).ok, true);
  assert.equal(Core.closeDay(s).ok, true);
  s.cash = 0;
  const beforeDebt = s.debt;
  const settled = Core.settleDay(s);
  assert.equal(settled.ok, true);
  assert.equal(s.phase, 'settle');
  assert.ok(settled.summary.loans >= 1, '现金不足应自动借款');
  assert.ok(s.debt > beforeDebt);
  assert.ok(s.cash >= 0, '借款后现金不应为负（单笔借款足够房租时）');
  assert.equal(settled.summary.debt, s.debt);
  assertCleanState(s, 'loans');

  // 不设笔数上限：极端负现金也要借到转正，而不是停在 −98150。
  const s2 = newState(7273);
  prep(s2, 'tea', 'four', 1);
  prep(s2, 'foam', 'cheese', 1);
  prep(s2, 'fruit', 'grape', 1);
  assert.equal(Core.openShop(s2).ok, true);
  assert.equal(Core.closeDay(s2).ok, true);
  s2.cash = -100000;
  Core.settleDay(s2);
  assert.ok(s2.closing.loans > 4, '应继续借款直到现金转正，实际 ' + s2.closing.loans + ' 笔');
  assert.ok(s2.cash >= 0, '借款后现金不应为负，实际 ' + s2.cash);
  assert.ok(s2.debt > 100000, '债务应包含本金与利息');
  assertNoBadNumbers(s2, 'loans-max');
});

// ---------------------------------------------------------------
// 11. 暂停不推进
// ---------------------------------------------------------------
test('clock.paused 时 tick 不推进时间、不处理订单；准备阶段可暂停', function () {
  const s = newState(8181);
  s.clock.paused = true;
  const minute = s.clock.minute;
  const r = Core.tick(s, 10);
  assert.deepEqual(r.events, []);
  assert.equal(s.clock.minute, minute);

  s.clock.paused = false;
  Core.tick(s, 5);
  assert.equal(s.clock.minute, minute + 10);
});

// ---------------------------------------------------------------
// 12. 实际排单 / 加急的存读档
// ---------------------------------------------------------------
test('营业中存档保留实际排单、加急与换岗状态，读档后不会重新掷需求', function () {
  const s = newState(9191);
  prepStarterStock(s);
  const opened = Core.openShop(s);
  assert.equal(opened.ok, true, opened.reason);
  assert.equal(s.service.planStats.total, s.service.plan.length);

  let order = null;
  for (let i = 0; i < 400 && !order; i++) {
    Core.tick(s, .1);
    order = s.orders.find(o => o.status === 'queued') || null;
  }
  assert.ok(order, '应至少出现一张排队单');
  assert.equal(Core.setOrderPriority(s, order.id, true).ok, true);
  const planStats = JSON.parse(JSON.stringify(s.service.planStats));
  const planIndex = s.service.planIndex;

  const loaded = Core.sanitize(Core.serialize(s));
  assert.ok(loaded);
  assert.deepEqual(loaded.service.planStats, planStats, 'planStats 应原样保留');
  assert.equal(loaded.service.planIndex, planIndex);
  assert.equal(loaded.orders.find(o => o.id === order.id).priority, true, '加急需保留');

  loaded.clock.paused = false;
  Core.tick(loaded, 1);
  assert.equal(loaded.service.planStats.total, planStats.total, '读档后不应重新掷需求');
  assert.equal(loaded.service.planStats.walkinOrders, planStats.walkinOrders);
});
