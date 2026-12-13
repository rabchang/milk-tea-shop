(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.MT = root.MT || {};
    root.MT.Core = factory(root.MT.Data);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Data) {
  'use strict';

  const D = Data || {};
  const INGREDIENTS = D.INGREDIENTS || [];
  const DRINKS = D.DRINKS || [];
  const RESEARCH = D.RESEARCH || [];
  const EQUIPMENT = D.EQUIPMENT || [];
  const ENVIRONMENT = D.ENVIRONMENT || [];
  const STAFF_ROLES = D.STAFF_ROLES || [];
  const CAMPAIGNS = D.CAMPAIGNS || [];
  const WEATHERS = D.WEATHERS || [];
  const EVENTS = D.EVENTS || [];
  const B = D.BALANCE || {};
  const LABELS = D.LABELS || {};
  const LOCATIONS = D.LOCATIONS || [];
  const ING = Object.fromEntries(INGREDIENTS.map(x => [x.id, x]));
  const DRINK = Object.fromEntries(DRINKS.map(x => [x.id, x]));
  const LOC = Object.fromEntries(LOCATIONS.map(x => [x.id, x]));
  const NODE = Object.fromEntries(RESEARCH.map(x => [x.id, x]));
  const ROLE = Object.fromEntries(STAFF_ROLES.map(x => [x.id, x]));
  const CAMP = Object.fromEntries(CAMPAIGNS.map(x => [x.id, x]));
  const SAVE_KEY = 'bansugar.save.v2';

  const START_CASH = num(B.cash, num(D.INITIAL && D.INITIAL.cash, 3000));
  const RENT = num(B.rent, 150);
  const GMPS = num(B.gameMinutesPerSecond, 2);
  const PREP_START = num(B.prepStart, 480);
  const OPEN_MIN = num(B.openMinute, 600);
  const CLOSE_MIN = num(B.closeMinute, 1200);
  // 打烊前停止接单；20:00 后进入收尾，把已接的单做完再打烊（最多 closeGraceMin 分钟）。
  const LAST_ORDER_MIN = CLOSE_MIN - Math.max(0, num(B.lastOrderBeforeClose, 10));
  const CLOSE_GRACE_MIN = Math.max(0, num(B.closeGraceMin, 60));
  // 顾客耐心：堂食按游戏分钟计，每位顾客在区间内随机；外卖按游戏分钟计的交付窗口。
  const PATIENCE_CFG = B.patience || {};
  const WALKIN_PATIENCE = patienceRange(PATIENCE_CFG.walkin, [160, 240]);
  const VIP_PATIENCE = patienceRange(PATIENCE_CFG.vip, [130, 200]);
  const DELIVERY_WINDOW = Math.max(10, num(PATIENCE_CFG.deliveryMinutes, 120));
  // 太晚开门就不营业了：至少留出 10 分钟营业时间。
  const MIN_OPEN_MINUTES = 10;
  const DEMAND = B.demand || {};
  const PRICING = B.pricing || {};
  const SERVICE_CFG = B.service || {};
  const REVIEW_CFG = B.review || {};
  const REPUTATION_CFG = B.reputation || {};
  const MAX_PRIORITY = Math.max(1, num(SERVICE_CFG.maxPriority, 2));
  // 无尽模式：天数不再有 15 天上限，存档里的天数相关字段统一按这个上限夹。
  const MAX_DAY = 99999;
  const MAX_PLAN = Math.max(1, Math.round(num(SERVICE_CFG.maxPlan, 200)));
  const HANDMADE_BONUS = Math.max(0, num(REVIEW_CFG.handmadeBonus, 2));
  const HANDMADE_TIP = Math.max(0, num(REVIEW_CFG.handmadeTip, 1));
  // 日内节奏的兜底：data.js 缺失时也按同样的双峰曲线排单。
  const DEFAULT_DEMAND_CURVE = [
    { start: 600, end: 690, label: '早市', weight: 0.6 },
    { start: 690, end: 810, label: '午市', weight: 2.4 },
    { start: 810, end: 930, label: '午后', weight: 0.7 },
    { start: 930, end: 1080, label: '下午茶', weight: 1.3 },
    { start: 1080, end: 1190, label: '晚市', weight: 0.6 }
  ];
  function normalizeDemandCurve(input) {
    const source = Array.isArray(input) && input.length ? input : DEFAULT_DEMAND_CURVE;
    const out = source
      .map(seg => ({
        start: num(seg && seg.start, 0),
        end: num(seg && seg.end, 0),
        weight: Math.max(0, num(seg && seg.weight, 0)),
        label: String((seg && seg.label) || '')
      }))
      .filter(seg => seg.end > seg.start && seg.weight > 0)
      .sort((a, b) => a.start - b.start);
    return out.length ? out : DEFAULT_DEMAND_CURVE.map(seg => ({ ...seg }));
  }
  const DEMAND_CURVE = normalizeDemandCurve(DEMAND.curve);
  const DEMAND_VARIANCE = clamp(num(DEMAND.variance, .16), 0, .4);
  const NOVELTY_DAYS = Math.max(0, num(DEMAND.noveltyDays, 3));
  const NOVELTY_WEIGHT = Math.max(1, num(DEMAND.noveltyWeightMult, 1.6));
  const ENV_MAX_LEVEL = 3;
  // 0 = 不设笔数上限；非 0 时保留旧的可配置上限。
  const MAX_LOANS = Math.max(0, Math.round(num(B.maxDebtLoans, 0)));
  const LOAN_AMOUNT = Math.max(1, num(B.loanAmount, 500));
  const LOAN_INTEREST = Math.max(0, num(B.loanInterest, 0.05));
  const BANK = B.bank || {};
  const BANK_OFFERS = Array.isArray(BANK.offers) ? BANK.offers : [];
  const STAFF_XP = B.staff && B.staff.xp ? B.staff.xp : { maker: 12, packer: 8, rider: 10, prep: 6, manager: 5 };
  const STAFF_XP_THRESHOLDS = B.staff && Array.isArray(B.staff.xpThresholds) ? B.staff.xpThresholds : [0, 40, 100, 180, 280];
  const TEMP_WAGE_MULT = Math.max(.1, num(B.staff && B.staff.tempWageMult, .72));
  const TEMP_SKILL_MIN = clamp(num(B.staff && B.staff.tempSkillMin, 2), 1, 5);
  const TEMP_SKILL_MAX = clamp(num(B.staff && B.staff.tempSkillMax, 4), TEMP_SKILL_MIN, 5);
  // 工资梯度：主岗每级加角色 wageStep，第二岗每级加这个固定值。
  const SECOND_SKILL_WAGE = Math.max(0, num(B.staff && B.staff.secondSkillWage, 8));
  const WAGE_JITTER = Math.max(0, num(B.staff && B.staff.wageJitter, 12));
  const AUTO_PREP_BELOW = Math.max(1, num(B.staff && B.staff.autoPrepBelow, 3));
  const AUTO_PREP_BATCHES = clamp(num(B.staff && B.staff.autoPrepBatches, 1), 1, 3);
  // 出杯速度：单杯秒数 = 工序量 × MAKE_WORKLOAD_SECONDS ÷ 熟练度 ÷ 设备 ÷ 环境 × 疲劳。
  const MAKE_WORKLOAD_SECONDS = Math.max(.05, num(B.staff && B.staff.makeWorkloadSeconds, .6));
  const MAKE_MIN_SECONDS = Math.max(.2, num(B.staff && B.staff.makeMinSeconds, 1.2));
  const STATIONS = ['tea', 'pearl', 'steam', 'fruit', 'foam'];
  const STATION_NAMES = { tea:'茶炉', pearl:'珍珠锅', steam:'蒸锅', fruit:'水果台', foam:'奶盖台' };
  const MILK_IDS = ['fresh', 'thick', 'coconut', 'oat'];
  const FOAM_IDS = ['cheese', 'milkfoam', 'cream'];
  const CUSTOMER_NAMES = ['小鹿','阿梨','夏夏','阿哲','Momo','小满','阿桃','柚子','七喜','阿布','小宇','多多','团子','阿柯','小野','橙子','阿森','露露','可可','一一','阿禾','小北','米粒','阿橘'];
  const TEMP_NAMES = ['小北','阿柚','小满','阿桃','小野','团子','露露','阿森','可可','米粒','阿禾','一一'];
  const SHIRT_COLORS = ['#5bc6b4','#f2b441','#ef7d9a','#8fa8e8','#b9a3df','#e89176','#8ec6a2'];
  const HAIR_COLORS = ['#4a3226','#2d2420','#7a4a2e','#3c2d34','#a96c43','#1f1a17'];
  const BG_COLORS = ['#dff3ee','#fde9c9','#f7e0e6','#e7e9fb','#e4f2df','#f9e7d4'];

  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function patienceRange(value, fallback) {
    const lo = Math.max(10, num(Array.isArray(value) ? value[0] : value, fallback[0]));
    const hi = Math.max(lo, num(Array.isArray(value) ? value[1] : fallback[1], fallback[1]));
    return [lo, hi];
  }
  function round(n) { return Math.round(n); }
  function round2(n) { return Math.round(num(n, 0) * 100) / 100; }
  function now(state) { return state.clock.minute; }
  function isPrepPhase(state) { return state.phase === 'prep'; }
  function isService(state) { return state.phase === 'service'; }
  function uniq(a) { return Array.from(new Set(a)); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function asArray(v) { return v == null ? [] : Array.isArray(v) ? v.slice() : [v]; }
  function ing(id) { return ING[id] || null; }
  function drinkDef(id) { return DRINK[id] || null; }
  function roleDef(id) { return ROLE[id] || null; }
  function nodeDef(id) { return NODE[id] || null; }
  function campaignDef(id) { return CAMP[id] || null; }
  function eqSet(a, b) {
    const x = uniq(asArray(a).filter(Boolean)).sort();
    const y = uniq(asArray(b).filter(Boolean)).sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
  }
  function starsForRep(rep) {
    const r = clamp(num(rep, 0), 0, 100);
    if (r >= 92) return 5;
    if (r >= 78) return 4;
    if (r >= 58) return 3;
    if (r >= 35) return 2;
    return 1;
  }
  function fmtMoney(n) { const s = n < 0 ? '−' : ''; return s + '¥' + Math.abs(round(n)).toLocaleString('zh-CN'); }

  // ---------------------------------------------------------------
  // 口碑四细项 → 经营反馈
  // 细项（taste/speed/service/value）不再只是「写给人看」：它们会真的改变
  // 转化率、客流、顾客耐心、小费与平台评分恢复。系数全在 BALANCE.reputation。
  // ---------------------------------------------------------------
  function repPart(state, key) {
    const parts = state && state.repParts;
    const raw = parts && Number.isFinite(Number(parts[key])) ? Number(parts[key]) : num(state && state.rep, 60);
    return clamp(raw, 0, 100);
  }
  // 细项相对中性值的偏移：高于 partBase 为正，低于为负，范围约 -0.6…+0.4。
  function repPartOffset(state, key) {
    return (repPart(state, key) - num(REPUTATION_CFG.partBase, 60)) / 100;
  }
  function repPartMult(state, key, weight, lo, hi) {
    return clamp(1 + num(weight, 0) * repPartOffset(state, key), lo == null ? 0 : lo, hi == null ? 2 : hi);
  }

  // ---------------------------------------------------------------
  // deterministic RNG
  // ---------------------------------------------------------------
  function rand(state) {
    state.rngCursor = (num(state.rngCursor, 0) + 1) >>> 0;
    let x = (num(state.seed, 1) + Math.imul(state.rngCursor, 0x9e3779b9)) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x21f0aaad); x ^= x >>> 15;
    x = Math.imul(x, 0x735a2d97); x ^= x >>> 15;
    return (x >>> 0) / 4294967295;
  }
  function randInt(state, min, max) { return min + Math.floor(rand(state) * (max - min + 1)); }
  function pick(state, arr) { return arr[Math.floor(rand(state) * arr.length)]; }
  function pickWeighted(state, entries) {
    const total = entries.reduce((s, e) => s + Math.max(0, e.weight), 0);
    if (total <= 0) return entries[0] ? entries[0].value : null;
    let r = rand(state) * total;
    for (const e of entries) {
      r -= Math.max(0, e.weight);
      if (r <= 0) return e.value;
    }
    return entries[entries.length - 1].value;
  }

  // ---------------------------------------------------------------
  // tick 事件流
  // tick 期间把「状态真的变了」的那一刻翻译成结构化事件，UI 只读事件、不扫状态。
  // 用模块级 sink 而不是改函数签名：expireBatches / reviewOrder / loseOrder 都是
  // 对外导出、被测试和 UI 直接调用的 API，返回值不能动。sink 为 null 时 emit 是
  // 空操作，所以 tick 之外（玩家手动出杯、主动退单、测试直接调 API）不会产生事件。
  // 事件只在状态真正变化的时刻发一次，不做每 tick 轮询重发。
  // ---------------------------------------------------------------
  let eventSink = null;
  function emit(ev) { if (eventSink && ev) eventSink.push(ev); }
  function emitPlatformRating(state, platformId, from, to, reason) {
    if (!platformId) return;
    const a = round2(num(from, 5));
    const b = round2(num(to, 5));
    if (a === b) return; // 评分没变就不发
    emit({ type: 'platform_rating', t: now(state), platform: platformId, from: a, to: b, delta: round2(b - a), reason });
  }
  function customerNameOf(order) { return (order && order.customer && order.customer.name) || ''; }
  function isVip(order) { return !!(order && order.customer && order.customer.vip); }
  // 「订单在等料」是持续状态，不是边沿：按 state 对象记住已经报过的订单，只在
  // 刚变成缺料时发一次；解除缺料后再次缺料会重新发。
  const stockoutWatch = new WeakMap();
  function missingIngredientIds(state, cup) {
    const out = [];
    for (const id of cupIngredientIds(cup)) {
      const i = ing(id);
      if (!i || (!i.pantry && availableServings(state, id) < 1)) out.push(id);
    }
    return out;
  }
  function scanStockouts(state) {
    let watch = stockoutWatch.get(state);
    if (!watch) { watch = new Set(); stockoutWatch.set(state, watch); }
    const blocked = new Set();
    for (const o of state.orders) {
      if (o.status !== 'queued' && o.status !== 'making') continue;
      if (!o.targetCup) continue;
      const missing = missingIngredientIds(state, o.targetCup);
      if (!missing.length) continue;
      blocked.add(o.id);
      if (watch.has(o.id)) continue;
      emit({
        type: 'stockout', t: now(state),
        orderId: o.id, drinkId: o.drinkId, orderType: o.type,
        missing: missing.slice(),
        missingNames: missing.map(id => (ing(id) && ing(id).name) || id)
      });
    }
    watch.clear();
    blocked.forEach(id => watch.add(id));
  }
  // 备料「刚出锅」：比较 tick 前后的就绪集合，只报新增的，避免每 tick 重复。
  function readyTaskIds(state) {
    const t = now(state);
    const ids = new Set();
    for (const task of (state.prepTasks || [])) {
      if (num(task.readyAt, Infinity) <= t) ids.add(task.id);
    }
    return ids;
  }
  function emitPrepReady(state, alreadyReady) {
    const t = now(state);
    for (const task of (state.prepTasks || [])) {
      if (alreadyReady.has(task.id)) continue;
      if (num(task.readyAt, Infinity) > t) continue;
      emit({
        type: 'prep_ready', t,
        taskId: task.id, ingredientId: task.ingredientId, station: task.station,
        batches: num(task.batches, 1)
      });
    }
  }

  // ---------------------------------------------------------------
  // state / setup
  // ---------------------------------------------------------------
  function starterIngredients() {
    if (D.INITIAL && Array.isArray(D.INITIAL.ingredients)) return D.INITIAL.ingredients.slice();
    return INGREDIENTS.filter(x => x.unlock === 'starter').map(x => x.id);
  }
  function starterDrinks() {
    if (D.INITIAL && Array.isArray(D.INITIAL.drinks)) return D.INITIAL.drinks.slice();
    return DRINKS.filter(x => x.unlock === 'starter').map(x => x.id);
  }
  function pickWeather(state) {
    const list = WEATHERS.length ? WEATHERS : [{ id: 'sunny', name: '晴', demandMult: 1 }];
    return pick(state, list);
  }
  function pickEvent(state) {
    if (!EVENTS.length) return null;
    if (rand(state) > 0.32) return null;
    return pick(state, EVENTS);
  }

  function newGame(seed) {
    const s = {
      v: 2,
      seed: (num(seed, Date.now()) % 2147483647) || 1,
      rngCursor: 0,
      day: 1,
      phase: 'prep',
      shopName: (D.INITIAL && D.INITIAL.shopName) || '半糖日常',
      locationId: (LOCATIONS[0] && LOCATIONS[0].id) || 'alley',
      chain: { branches: [], max: 2, nextId: 1 },
      cash: START_CASH,
      debt: 0,
      rep: 60,
      repParts: { taste: 60, speed: 60, service: 60, value: 60 },
      weatherId: (D.INITIAL && D.INITIAL.weatherId) || (WEATHERS[0] && WEATHERS[0].id) || 'sunny',
      eventId: null,
      clock: { minute: PREP_START, paused: false },
      research: {
        nodes: [],
        ingredients: starterIngredients(),
        drinks: starterDrinks(),
        newDrinkDay: {},
        env: { lighting: 0, seating: 0, plants: 0, music: 0 },
        equipment: { brew: 0, pearl: 0, foam: 0, sealer: 0, fridge: 0, station: 0, bag: 0 }
      },
      batches: [],
      prepTasks: [],
      menu: [],
      campaigns: [],
      staff: { roster: [], candidates: [], max: 6, lastRefreshDay: 0, paidRefreshes: 0 },
      platforms: {
        blue: { enabled: false, rating: 5.0, riderMode: 'platform' },
        yellow: { enabled: false, rating: 5.0, riderMode: 'platform' }
      },
      bank: { loans: [], nextId: 1 },
      orders: [],
      nextOrderId: 1,
      service: { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0, planStats: null },
      closing: { wasteChoice: null, wages: 0, wageGross: 0, wageDiscount: 0, rent: RENT, wasteCost: 0, leftovers: 0, loans: 0, bankRepaid: 0, bankInterest: 0, branchIncome: 0, branchCost: 0, branchProfit: 0, branchRows: [] },
      stats: {
        served: 0, lost: 0, cancelled: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
        reviews: [], totalWait: 0, byDrink: {}, byDrinkRevenue: {}, deliveries: 0, lateDeliveries: 0,
        wasteCups: 0, prepCost: 0, serveCost: 0, campaignCost: 0, bankInterest: 0, wages: 0, platformFees: 0,
        orders: 0, walkinOrders: 0, deliveryOrders: 0, campaignOrders: 0,
        stockoutLost: 0, stockoutRevenue: 0, stockoutByDrink: {},
        expiredBatches: 0, expiredServings: 0,
        history: []
      },
      totals: { served: 0, revenue: 0, profit: 0, losses: 0, days: 0 },
      dayHistory: [],
      flags: { tutorialDone: false, endingSeen: false, staffHiring: false, staffCap1: false, staffCap2: false, platformBlue: false, platformYellow: false },
      settings: { sound: true, motion: true, speed: 1 }
    };
    const starter = s.research.drinks.slice();
    s.menu = starter.map(id => {
      const d = drinkDef(id);
      return { drinkId: id, price: d ? d.price : 20, deliveryPrice: (d ? d.price : 20) + 2, active: true };
    });
    // Ensure starter ingredients/drinks cover menu even if INITIAL is incomplete.
    for (const id of starter) {
      const d = drinkDef(id);
      if (!d) continue;
      for (const cid of cupIngredientIds(drinkTarget(d, null))) {
        if (!s.research.ingredients.includes(cid)) s.research.ingredients.push(cid);
      }
    }
    return s;
  }

  function setShopName(state, name) {
    const clean = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (clean.length < 2) return { ok: false, reason: '店名至少 2 个字' };
    if (clean.length > 12) return { ok: false, reason: '店名最多 12 个字' };
    state.shopName = clean;
    return { ok: true, shopName: clean };
  }

  // ---------------------------------------------------------------
  // equipment / research
  // ---------------------------------------------------------------
  function equipLevel(state, line) {
    return num(state.research && state.research.equipment && state.research.equipment[line], 0);
  }
  function equipmentEffects(state) {
    const lv = {
      brew: equipLevel(state, 'brew'), pearl: equipLevel(state, 'pearl'),
      foam: equipLevel(state, 'foam'), sealer: equipLevel(state, 'sealer'),
      fridge: equipLevel(state, 'fridge'), station: equipLevel(state, 'station'), bag: equipLevel(state, 'bag')
    };
    return {
      teaSlots: 1 + lv.brew,
      brewSpeed: Math.max(.45, 1 - lv.brew * .1),
      pearlBonus: lv.pearl * 2,
      pearlSpeed: Math.max(.45, 1 - lv.pearl * .1),
      foamBonus: lv.foam * 2,
      foamSpeed: Math.max(.45, 1 - lv.foam * .1),
      sealSpeed: 1 + lv.sealer * .15,
      errorReduce: lv.sealer * .05,
      shelfMult: 1 + lv.fridge * .4,
      stations: 1 + lv.station,
      bagCapacity: 1 + lv.bag,
      deliverySpeed: 1 + lv.bag * .12
    };
  }
  function envLevel(state, id) {
    const lv = state.research && state.research.env ? state.research.env[id] : 0;
    return clamp(num(lv, 0), 0, ENV_MAX_LEVEL);
  }
  // 门店环境：灯光/座位/绿植/音乐。等级来自研发节点，直接影响客流、耐心、价格容忍、口碑与出杯效率。
  function envEffects(state) {
    const levels = {};
    for (const def of ENVIRONMENT) levels[def.id] = envLevel(state, def.id);
    const seating = levels.seating || 0;
    const plants = levels.plants || 0;
    const lighting = levels.lighting || 0;
    const music = levels.music || 0;
    const score = seating + plants + lighting + music;
    return {
      levels,
      score,
      demandMult: 1 + seating * .03,
      patienceMult: 1 + seating * .04,
      priceTolerance: plants * .03,
      repGain: lighting * .02,
      staffSpeed: 1 + music * .02
    };
  }
  // ---------------------------------------------------------------
  // locations / chain
  // ---------------------------------------------------------------
  function locationDef(id) { return LOC[id] || LOCATIONS[0] || null; }
  function locationOf(state) { return locationDef(state.locationId); }
  function locationRent(state) {
    const loc = locationOf(state);
    return Math.max(1, num(loc && loc.rent, RENT));
  }
  function canRelocate(state, locationId) {
    const loc = locationDef(locationId);
    if (!loc) return { ok: false, reason: '位置不存在' };
    if (state.phase !== 'prep') return { ok: false, reason: '只能开店准备时搬迁' };
    if (state.locationId === loc.id) return { ok: false, reason: '已经在这里' };
    if (state.day < num(loc.minDay, 1)) return { ok: false, reason: '第 ' + num(loc.minDay, 1) + ' 天才能搬到这里' };
    if (state.rep < num(loc.minRep, 0)) return { ok: false, reason: '口碑需要达到 ' + num(loc.minRep, 0) };
    if (state.cash < num(loc.relocateCost, 0)) return { ok: false, reason: '搬迁押金/改造费不足（' + fmtMoney(num(loc.relocateCost, 0)) + '）' };
    return { ok: true, cost: num(loc.relocateCost, 0) };
  }
  function relocationOptions(state) {
    return LOCATIONS.map(loc => {
      const check = canRelocate(state, loc.id);
      return {
        ...loc,
        current: state.locationId === loc.id,
        can: check.ok,
        reason: check.reason || ''
      };
    });
  }
  function relocateShop(state, locationId) {
    const check = canRelocate(state, locationId);
    if (!check.ok) return check;
    state.cash -= check.cost;
    state.locationId = locationId;
    return { ok: true, location: locationDef(locationId) };
  }

  function branchManagerCandidates(state) {
    return ((state.staff && state.staff.roster) || [])
      .filter(person => person && !person.temporary && staffSkill(person, 'manager') >= 3);
  }
  function branchForecast(state, branch) {
    if (!branch) return null;
    const loc = locationDef(branch.locationId);
    const menuCount = clamp(Math.round(num(branch.menuCount, 6)), 1, 30);
    const managerSkill = clamp(num(branch.manager && branch.manager.skill, 3), 1, 5);
    const menuFactor = 1 + Math.min(.25, Math.max(0, menuCount - 4) * .03);
    const managerFactor = .8 + managerSkill * .06;
    const repFactor = .8 + clamp(num(state.rep, 60) / 100, 0, 1) * .2;
    const cups = Math.max(1, round((45 + 30 * num(loc && loc.demandMult, 1)) * menuFactor * managerFactor * repFactor));
    const avgPrice = Math.max(1, num(branch.avgPrice, 20));
    const revenue = round(cups * avgPrice);
    const ingredientCost = round(revenue * .32);
    const staffCount = clamp(Math.round(num(branch.staffCount, loc && loc.branchStaff, 2)), 1, 6);
    const wages = Math.round(staffCount * num(branch.staffWage, 160) + num(branch.manager && branch.manager.wage, 300));
    const rent = num(loc && loc.rent, RENT);
    const cost = ingredientCost + wages + rent;
    const profit = revenue - cost;
    return { cups, revenue, ingredientCost, wages, rent, cost, profit };
  }
  function canOpenBranch(state, locationId, managerId) {
    if (state.phase !== 'prep') return { ok: false, reason: '只能开店准备时开分店' };
    const chain = state.chain || (state.chain = { branches: [], max: 2, nextId: 1 });
    if (chain.branches.length >= num(chain.max, 2)) return { ok: false, reason: '分店数量已达上限' };
    const loc = locationDef(locationId);
    if (!loc) return { ok: false, reason: '位置不存在' };
    if (loc.id === state.locationId) return { ok: false, reason: '总店已经在这个位置，换一个位置开分店' };
    if (state.day < num(loc.minDay, 1)) return { ok: false, reason: '第 ' + num(loc.minDay, 1) + ' 天才能在这里开分店' };
    if (state.rep < num(loc.minRep, 0)) return { ok: false, reason: '口碑需要达到 ' + num(loc.minRep, 0) };
    const manager = (state.staff.roster || []).find(person => person.id === managerId);
    if (!manager) return { ok: false, reason: '需要先选一名店长' };
    if (manager.temporary) return { ok: false, reason: '兼职不能担任分店店长' };
    if (staffSkill(manager, 'manager') < 3) return { ok: false, reason: '分店店长需要管理熟练度 3 以上' };
    if (state.cash < num(loc.branchCost, 0)) return { ok: false, reason: '开分店资金不足（' + fmtMoney(num(loc.branchCost, 0)) + '）' };
    return { ok: true, cost: num(loc.branchCost, 0) };
  }
  function openBranch(state, locationId, managerId) {
    const check = canOpenBranch(state, locationId, managerId);
    if (!check.ok) return check;
    const loc = locationDef(locationId);
    const manager = state.staff.roster.find(person => person.id === managerId);
    const menu = activeMenu(state);
    const menuCount = Math.max(1, Math.min(20, menu.length));
    const avgPrice = menu.length
      ? menu.reduce((sum, entry) => sum + num(entry.price, 20), 0) / menu.length
      : 20;
    const chain = state.chain || (state.chain = { branches: [], max: 2, nextId: 1 });
    const branch = {
      id: 'branch' + (chain.nextId++),
      name: loc.name + '分店',
      locationId: loc.id,
      manager: { id: manager.id, name: manager.name, skill: staffSkill(manager, 'manager'), wage: num(manager.wage, 300) },
      staffCount: loc.branchStaff,
      staffWage: 160,
      menuCount,
      avgPrice: round2(avgPrice),
      openedDay: state.day,
      lastProfit: 0
    };
    state.cash -= check.cost;
    state.staff.roster = state.staff.roster.filter(person => person.id !== managerId);
    chain.branches.push(branch);
    return { ok: true, branch, cost: check.cost };
  }
  function settleBranches(state) {
    const branches = state.chain && Array.isArray(state.chain.branches) ? state.chain.branches : [];
    let income = 0;
    let cost = 0;
    let profit = 0;
    const rows = [];
    for (const branch of branches) {
      const f = branchForecast(state, branch);
      if (!f) continue;
      income += f.revenue;
      cost += f.cost;
      profit += f.profit;
      branch.lastProfit = f.profit;
      rows.push({ id: branch.id, name: branch.name, profit: f.profit, ...f });
    }
    state.cash += profit;
    return { rows, income, cost, profit };
  }

  function unlockedIngredient(state, id) { return state.research.ingredients.includes(id); }
  function unlockedDrink(state, id) { return state.research.drinks.includes(id); }
  function canBuyResearch(state, nodeId) {
    const n = nodeDef(nodeId);
    if (!n) return { ok: false, reason: '节点不存在' };
    if (state.research.nodes.includes(nodeId)) return { ok: false, reason: '已研发' };
    const pre = n.prereq || [];
    const missing = pre.filter(p => !state.research.nodes.includes(p));
    if (missing.length) return { ok: false, reason: '需要先研发：' + missing.map(id => nodeDef(id)?.name || id).join('、') };
    if (state.cash < n.cost) return { ok: false, reason: '现金不足' };
    return { ok: true };
  }
  function buyResearch(state, nodeId) {
    const c = canBuyResearch(state, nodeId);
    if (!c.ok) return c;
    const n = NODE[nodeId];
    state.cash -= n.cost;
    state.research.nodes.push(nodeId);
    const u = n.unlocks || {};
    (u.ingredients || []).forEach(id => { if (!state.research.ingredients.includes(id)) state.research.ingredients.push(id); });
    (u.drinks || []).forEach(id => {
      if (!state.research.drinks.includes(id)) {
        state.research.drinks.push(id);
        // 新品上架：记录上架日，用于「新品」客流与点单加成。
        state.research.newDrinkDay = state.research.newDrinkDay || {};
        state.research.newDrinkDay[id] = state.day;
      }
      if (!state.menu.some(m => m.drinkId === id)) {
        const d = drinkDef(id);
        state.menu.push({ drinkId: id, price: d ? d.price : 20, deliveryPrice: (d ? d.price : 20) + 2, active: true });
      }
    });
    (u.flags || []).forEach(f => { state.flags[f] = true; });
    if (u.env) {
      state.research.env = state.research.env || {};
      for (const id of Object.keys(u.env)) {
        state.research.env[id] = clamp(num(state.research.env[id], 0) + num(u.env[id], 0), 0, ENV_MAX_LEVEL);
      }
    }
    if (num(u.staffSlots, 0)) state.staff.max += num(u.staffSlots, 0);
    if (nodeId === 'permit_staff') state.flags.staffHiring = true;
    if (nodeId === 'platform_blue') state.flags.platformBlue = true;
    if (nodeId === 'platform_yellow') state.flags.platformYellow = true;
    return { ok: true, node: n };
  }
  function equipmentLine(line) { return EQUIPMENT.find(x => x.id === line) || null; }
  function canUpgradeEquipment(state, line) {
    const def = equipmentLine(line);
    if (!def) return { ok: false, reason: '设备不存在' };
    const lv = equipLevel(state, line);
    if (lv >= 3) return { ok: false, reason: '已满级' };
    const lvl = (def.levels || [])[lv];
    if (!lvl) return { ok: false, reason: '无此等级' };
    if (state.cash < num(lvl.cost, 999999)) return { ok: false, reason: '现金不足' };
    return { ok: true, cost: lvl.cost };
  }
  function upgradeEquipment(state, line) {
    const c = canUpgradeEquipment(state, line);
    if (!c.ok) return c;
    state.cash -= c.cost;
    state.research.equipment[line] = equipLevel(state, line) + 1;
    return { ok: true };
  }

  // ---------------------------------------------------------------
  // recipes / cups
  // ---------------------------------------------------------------
  function normalSyrup(v) { return v == null ? null : Array.isArray(v) ? v.slice() : v; }
  function cupIngredientIds(cup) {
    cup = cup || {};
    const ids = [];
    if (cup.tea) ids.push(cup.tea);
    if (cup.milk) ids.push(cup.milk);
    if (cup.foam) ids.push(cup.foam);
    if (cup.fruit) ids.push(cup.fruit);
    for (const t of asArray(cup.toppings)) if (t) ids.push(t);
    if (cup.extraTopping && !asArray(cup.toppings).includes(cup.extraTopping)) ids.push(cup.extraTopping);
    for (const sy of asArray(cup.syrup)) if (sy) ids.push(sy);
    return uniq(ids);
  }
  function drinkTarget(def) {
    const r = def.recipe || {};
    return {
      size: '大杯',
      sugar: 7,
      ice: 'less',
      tea: r.tea || null,
      milk: r.milk || null,
      foam: r.foam || null,
      fruit: r.fruit || null,
      toppings: asArray(r.toppings).slice(),
      syrup: normalSyrup(r.syrup),
      extraTopping: null
    };
  }
  function targetForDrink(drinkId, custom) {
    const d = drinkDef(drinkId);
    if (!d) return null;
    const base = drinkTarget(d);
    const c = custom || {};
    const toppings = (c.toppings ? c.toppings.slice() : base.toppings.slice()).filter(Boolean);
    if (c.extraTopping && !toppings.includes(c.extraTopping) && toppings.length < 2) toppings.push(c.extraTopping);
    return {
      ...base,
      size: c.size || base.size,
      sugar: c.sugar == null ? base.sugar : c.sugar,
      ice: c.ice || base.ice,
      milk: c.milk === undefined ? base.milk : c.milk,
      foam: c.foam === undefined ? base.foam : c.foam,
      fruit: c.fruit === undefined ? base.fruit : c.fruit,
      toppings,
      syrup: c.syrup === undefined ? base.syrup : normalSyrup(c.syrup),
      extraTopping: c.extraTopping || null
    };
  }
  function cupFromTarget(target) {
    return {
      size: target.size, sugar: target.sugar, ice: target.ice,
      tea: target.tea, milk: target.milk, foam: target.foam, fruit: target.fruit,
      toppings: asArray(target.toppings).slice(), syrup: normalSyrup(target.syrup),
      extraTopping: target.extraTopping || null,
      sequence: recommendedSequence(target)
    };
  }
  function sequenceParts(target) {
    const parts = [];
    if (target && target.tea) parts.push('tea');
    if (target && target.milk) parts.push('milk');
    if (target && target.foam) parts.push('foam');
    if (target && target.fruit) parts.push('fruit');
    if (target && asArray(target.toppings).length) parts.push('toppings');
    if (target && asArray(target.syrup).length) parts.push('syrup');
    return parts;
  }
  function recommendedSequence(target) {
    return sequenceParts(target);
  }
  function sequenceMatches(target, sequence) {
    const rec = recommendedSequence(target);
    const actual = asArray(sequence).filter(part => rec.includes(part));
    if (!actual.length) return true; // staff / old saves follow the house order
    return actual.length === rec.length && actual.every((part, i) => part === rec[i]);
  }
  function extraToppingPrice(cup) { return cup && cup.extraTopping ? 3 : 0; }
  function swapPrice(target, cup) {
    if (!target || !cup) return 0;
    return target.milk && cup.milk && target.milk !== cup.milk ? 2 : 0;
  }

  // ---------------------------------------------------------------
  // drink availability / stock
  // ---------------------------------------------------------------
  function batchList(state, ingredientId) {
    // 过期批次直接看不见：营业中备多了是真的会报废，冷柜（shelfMult）才有意义。
    const t = now(state);
    return state.batches.filter(b => b.ingredientId === ingredientId && b.servings > 0 && num(b.expiresAt, Infinity) > t);
  }
  function availableServings(state, ingredientId) {
    const i = ing(ingredientId);
    if (!i) return 0;
    if (i.pantry) return 999;
    return batchList(state, ingredientId).reduce((s, b) => s + b.servings, 0);
  }
  function batchQualityAvg(state, ingredientId) {
    const bs = batchList(state, ingredientId);
    if (!bs.length) return 0;
    return bs.reduce((s, b) => s + b.quality * b.servings, 0) / bs.reduce((s, b) => s + b.servings, 0);
  }
  function canConsumeCup(state, cup) {
    for (const id of cupIngredientIds(cup)) {
      const i = ing(id);
      if (!i) return { ok: false, reason: '未知原料 ' + id };
      if (!i.pantry && availableServings(state, id) < 1) return { ok: false, reason: (i.name || id) + ' 缺货' };
    }
    return { ok: true };
  }
  function consumeCup(state, cup) {
    const c = canConsumeCup(state, cup);
    if (!c.ok) return c;
    let qSum = 0, qN = 0;
    for (const id of cupIngredientIds(cup)) {
      const i = ing(id);
      if (i.pantry) { qSum += 100; qN++; continue; }
      const batches = batchList(state, id).sort((a, b) => a.expiresAt - b.expiresAt);
      const b = batches[0];
      if (b) {
        b.servings--;
        qSum += b.quality; qN++;
        if (b.servings <= 0) state.batches = state.batches.filter(x => x.id !== b.id);
      }
    }
    return { ok: true, quality: qN ? qSum / qN : 100 };
  }
  function serveExtrasCost(state, cup, delivery) {
    let cost = num(B.cupCost, 0.6);
    if (delivery) cost += num(B.packagingCost, 0.8);
    for (const id of cupIngredientIds(cup)) {
      const i = ing(id);
      if (i && i.pantry) cost += num(i.cost, 0);
    }
    return cost;
  }
  function foodCost(drinkId) {
    const d = drinkDef(drinkId);
    if (!d) return 0;
    let c = num(B.cupCost, 0.6);
    for (const id of cupIngredientIds(drinkTarget(d))) c += num(ing(id)?.cost, 0);
    return c;
  }
  // 单杯总变动成本：配方成本 + 外卖包装。
  function drinkCost(drinkId, delivery) {
    return foodCost(drinkId) + (delivery ? num(B.packagingCost, .8) : 0);
  }
  function isDrinkMakeable(state, drinkId) {
    const d = drinkDef(drinkId);
    if (!d || !unlockedDrink(state, drinkId)) return false;
    return canConsumeCup(state, drinkTarget(d)).ok;
  }
  function menuEntry(state, drinkId) { return state.menu.find(m => m.drinkId === drinkId) || null; }
  function activeMenu(state) {
    return state.menu.filter(m => m.active && unlockedDrink(state, m.drinkId) && drinkDef(m.drinkId));
  }

  // ---------------------------------------------------------------
  // prep
  // ---------------------------------------------------------------
  function prepStationFor(ingredientId) {
    const i = ing(ingredientId);
    if (!i) return null;
    if (i.category === 'tea') return 'tea';
    if (i.category === 'foam') return 'foam';
    if (i.category === 'fruit') return 'fruit';
    if (i.category === 'topping') {
      if (['taro', 'mochi'].includes(i.id)) return 'steam';
      return 'pearl';
    }
    return null;
  }
  function prepSlots(state, station) {
    if (station === 'tea') return equipmentEffects(state).teaSlots;
    if (station === 'pearl') return 1 + (equipLevel(state, 'pearl') > 0 ? 1 : 0);
    if (station === 'foam') return 1 + (equipLevel(state, 'foam') > 0 ? 1 : 0);
    return 1;
  }
  function prepHelp(state) {
    return state.staff.roster
      .filter(s => staffOn(s, 'prep'))
      .reduce((best, s) => Math.max(best, staffSkill(s, 'prep')), 0);
  }
  function startPrepTask(state, spec) {
    const station = spec.station;
    const ingredientId = spec.ingredientId;
    const batches = clamp(num(spec.batches, 1), 1, 3);
    const i = ing(ingredientId);
    if (!i) return { ok: false, reason: '原料不存在' };
    if (i.pantry || i.prepMin <= 0) return { ok: false, reason: '这是常备原料，不需要备料' };
    if (!unlockedIngredient(state, ingredientId)) return { ok: false, reason: '原料尚未解锁' };
    if (prepStationFor(ingredientId) !== station || !STATIONS.includes(station)) return { ok: false, reason: '工位不匹配' };
    const active = state.prepTasks.filter(t => t.station === station).length;
    if (active >= prepSlots(state, station)) return { ok: false, reason: (STATION_NAMES[station] || '工位') + '正在忙' };
    const cost = prepBatchCost(state, ingredientId, batches);
    if (state.cash < cost) return { ok: false, reason: '现金不足，需要 ' + fmtMoney(cost) };
    const eff = equipmentEffects(state);
    let mult = station === 'tea' ? eff.brewSpeed : station === 'pearl' ? eff.pearlSpeed : station === 'foam' ? eff.foamSpeed : 1;
    if (prepHelp(state)) mult *= (1 - prepHelp(state) * .04);
    const task = {
      id: 'task' + (++taskSeq), station, ingredientId, batches,
      startedAt: now(state),
      readyAt: now(state) + Math.max(1, Math.round(num(i.prepMin, 10) * mult)),
      perfectAt: 0,
      autoQuality: 60,
      cost
    };
    task.perfectAt = task.readyAt;
    state.cash -= cost;
    state.stats.prepCost += cost;
    state.prepTasks.push(task);
    return { ok: true, task };
  }
  let taskSeq = 0;
  function prepTaskProgress(state, task) {
    if (!task) return 0;
    const total = Math.max(1, task.readyAt - task.startedAt);
    return clamp((now(state) - task.startedAt) / total, 0, 1.2);
  }
  function collectPrepTask(state, taskId) {
    const task = state.prepTasks.find(t => t.id === taskId);
    if (!task) return { ok: false, reason: '任务不存在' };
    const diff = now(state) - task.readyAt;
    let quality = 60;
    if (diff < -4) quality = 65;
    else if (Math.abs(diff) <= 4) quality = 100;
    else if (Math.abs(diff) <= 10) quality = 82;
    else quality = 60;
    if (prepHelp(state)) quality = clamp(quality + Math.round(prepHelp(state) * 1.2), 0, 100);
    const i = ing(task.ingredientId);
    let servings = num(i?.yield, 1) * task.batches;
    if (task.station === 'pearl') servings += equipmentEffects(state).pearlBonus * task.batches;
    if (task.station === 'foam') servings += equipmentEffects(state).foamBonus * task.batches;
    const shelf = Math.max(30, Math.round(num(i?.shelfMin, 120) * equipmentEffects(state).shelfMult));
    const batch = {
      id: 'b' + (++batchSeq),
      ingredientId: task.ingredientId,
      servings,
      quality,
      readyAt: now(state),
      expiresAt: now(state) + shelf,
      station: task.station
    };
    state.batches.push(batch);
    state.prepTasks = state.prepTasks.filter(t => t.id !== task.id);
    return { ok: true, batch, quality };
  }
  function menuPrepIngredientIds(state) {
    const ids = new Set();
    for (const entry of activeMenu(state)) {
      const d = drinkDef(entry.drinkId);
      if (!d) continue;
      for (const id of cupIngredientIds(drinkTarget(d))) ids.add(id);
    }
    return Array.from(ids);
  }
  function autoStartPrepFor(state) {
    const ids = menuPrepIngredientIds(state)
      .map(id => {
        const item = ing(id);
        return {
          id,
          stock: availableServings(state, id),
          station: prepStationFor(id),
          cost: prepBatchCost(state, id, AUTO_PREP_BATCHES)
        };
      })
      .filter(x => x.station && x.stock < AUTO_PREP_BELOW && unlockedIngredient(state, x.id) &&
        !state.prepTasks.some(t => t.ingredientId === x.id) &&
        state.prepTasks.filter(t => t.station === x.station).length < prepSlots(state, x.station) &&
        state.cash >= x.cost)
      .sort((a, b) => a.stock - b.stock);
    for (const item of ids) {
      const result = startPrepTask(state, {
        station: item.station,
        ingredientId: item.id,
        batches: AUTO_PREP_BATCHES
      });
      if (result.ok) return result;
    }
    return null;
  }
  function tickPrepStaff(state) {
    const cooks = state.staff.roster.filter(s => staffOn(s, 'prep') && s.status !== 'break');
    if (!cooks.length) return;
    for (const s of cooks) {
      const task = state.prepTasks.find(t => now(state) >= t.readyAt);
      if (task) {
        collectPrepTask(state, task.id);
        s.status = 'working';
        drainStamina(state, s, 1);
        addStaffXp(state, s, 'prep', num(STAFF_XP.prep, 6));
      } else if (s.status === 'working') {
        s.status = 'idle';
      }
    }
    // 余料低于阈值时自动补一锅；每名备料工每个 tick 最多发起一单。
    // 打烊收尾阶段不再开新锅，避免关门后还在花钱备料。
    if (!(state.phase === 'service' && now(state) >= CLOSE_MIN)) {
      for (let i = 0; i < cooks.length; i++) {
        const started = autoStartPrepFor(state);
        if (!started) break;
        cooks[i].status = 'working';
      }
    }
  }
  let batchSeq = 0;
  function expireBatches(state) {
    const t = now(state);
    let expired = 0;
    let servings = 0;
    const keep = [];
    for (const b of state.batches) {
      if (b.servings > 0 && num(b.expiresAt, Infinity) > t) { keep.push(b); continue; }
      // servings <= 0 的批次只是被用光了，不算过期、不发事件。
      if (b.servings > 0) {
        expired++;
        servings += b.servings;
        emit({
          type: 'batch_expired', t,
          ingredientId: b.ingredientId, servings: num(b.servings, 0),
          station: b.station || prepStationFor(b.ingredientId), batchId: b.id
        });
      }
    }
    state.batches = keep;
    if (expired) {
      const stats = state.stats || (state.stats = {});
      stats.expiredBatches = num(stats.expiredBatches, 0) + expired;
      stats.expiredServings = num(stats.expiredServings, 0) + servings;
    }
    return expired;
  }
  function prepTaskStatus(state, task) {
    const p = prepTaskProgress(state, task);
    if (p < 1) return 'brewing';
    if (now(state) <= task.readyAt + 4) return 'perfect';
    if (now(state) <= task.readyAt + 10) return 'good';
    return 'late';
  }

  // ---------------------------------------------------------------
  // demand shape: uncertainty, daily curve, weather/event taste
  // ---------------------------------------------------------------
  function eventModifier(state, key, fallback) {
    const ev = eventObj(state);
    const raw = ev && Number.isFinite(Number(ev[key])) ? Number(ev[key]) : num(fallback, 1);
    return clamp(raw, .5, 2);
  }
  function tagBiasMult(state, tag) {
    let mult = 1;
    const w = weather(state);
    for (const bias of (w.tagBias || [])) {
      if (bias && bias.tag === tag) mult *= num(bias.mult, 1);
    }
    const ev = eventObj(state);
    if (ev && Array.isArray(ev.tagBias)) {
      for (const bias of ev.tagBias) {
        if (bias && bias.tag === tag) mult *= num(bias.mult, 1);
      }
    }
    return mult;
  }
  // 天气/事件对某款饮品的偏好倍率：按饮品 tags 连乘，最终夹在 0.5–1.6。
  function drinkAffinity(state, drinkId) {
    const d = drinkDef(drinkId);
    if (!d) return 1;
    let mult = 1;
    for (const tag of (d.tags || [])) mult *= tagBiasMult(state, tag);
    return clamp(mult, .5, 1.6);
  }
  function demandVariance(state) {
    const stars = starsForRep(state.rep);
    const base = DEMAND_VARIANCE;
    return clamp(base * (1 - (stars - 3) * .05), base * .7, base * 1.2);
  }
  function demandRangeOf(value, variance) {
    const v = Math.max(0, num(value, 0));
    const x = clamp(num(variance, 0), 0, .6);
    return {
      low: Math.max(0, Math.floor(v * (1 - x))),
      high: Math.max(0, Math.ceil(v * (1 + x)))
    };
  }
  // 备料成本受「原料促销」等事件影响；UI 与 core 都用这个函数，避免两套口径。
  function prepBatchCost(state, ingredientId, batches) {
    const item = ing(ingredientId);
    if (!item) return 0;
    const n = clamp(num(batches, 1), 1, 3);
    return round2(num(item.cost, 0) * num(item.yield, 1) * n * eventModifier(state, 'costMult', 1));
  }
  // 天气影响冰量：热浪偏多冰，降温/小雨偏少冰/去冰。
  function weatherIceList(state) {
    if (state.weatherId === 'heat') return [['none', .05], ['less', .2], ['normal', .45], ['more', .3]];
    if (state.weatherId === 'cold' || state.weatherId === 'rain') return [['none', .35], ['less', .35], ['normal', .25], ['more', .05]];
    if (state.weatherId === 'sunny') return [['none', .1], ['less', .3], ['normal', .4], ['more', .2]];
    return [['none', .15], ['less', .35], ['normal', .35], ['more', .15]];
  }
  function currentDemandWindow(state) {
    const minute = now(state);
    for (const seg of DEMAND_CURVE) {
      if (minute >= seg.start && minute < seg.end) return { ...seg };
    }
    return null;
  }
  // 排单最初是按类型成组生成的（堂食→外卖→团购）。如果直接按时序分配，
  // 外卖会全部堆到下午。先按各类型内部的相对位置交错，再统一铺到时间轴上。
  function interleavePlan(plan) {
    const groups = {};
    for (const item of plan) {
      const key = item.type + '|' + (item.platform || '') + '|' + (item.groupbuy ? 'g' : '');
      (groups[key] = groups[key] || []).push(item);
    }
    for (const key of Object.keys(groups)) {
      const list = groups[key];
      list.forEach((item, index) => { item._order = (index + .5) / list.length; });
    }
    plan.sort((a, b) => a._order - b._order);
    for (const item of plan) delete item._order;
    return plan;
  }
  // 分层分位采样：第 i 单取 (i+.5)/n 的分位，经「段权重 × 时长」的 CDF 映射到时间。
  // 这样既保证订单数不变，也保证午市/下午茶自然变密，而不是随机聚成一团。
  function distributePlanTimes(plan, firstAt, lastAt, curve) {
    const n = plan ? plan.length : 0;
    if (!n) return plan;
    const start = num(firstAt, 600);
    const end = num(lastAt, 1190);
    if (n < 4 || end <= start) {
      for (let i = 0; i < n; i++) {
        plan[i].at = clamp(round(start + ((i + .5) / n) * (end - start)), start, end);
      }
      plan[0].at = start;
      plan.sort((a, b) => a.at - b.at);
      return plan;
    }
    const segments = [];
    for (const seg of (curve && curve.length ? curve : DEMAND_CURVE)) {
      const s = Math.max(start, num(seg.start, start));
      const e = Math.min(end, num(seg.end, end));
      const weight = num(seg.weight, 0);
      if (e > s && weight > 0) segments.push({ start: s, end: e, weight, label: seg.label || '' });
    }
    segments.sort((a, b) => a.start - b.start);
    const total = segments.reduce((sum, seg) => sum + seg.weight * (seg.end - seg.start), 0);
    if (!segments.length || total <= 0) {
      for (let i = 0; i < n; i++) {
        plan[i].at = clamp(round(start + ((i + .5) / n) * (end - start)), start, end);
      }
      plan[0].at = start;
      plan.sort((a, b) => a.at - b.at);
      return plan;
    }
    for (let i = 0; i < n; i++) {
      const u = (i + .5) / n;
      let cumulative = 0;
      let chosen = segments[segments.length - 1];
      let local = 0;
      for (const seg of segments) {
        const fraction = (seg.weight * (seg.end - seg.start)) / total;
        if (u <= cumulative + fraction || seg === segments[segments.length - 1]) {
          chosen = seg;
          local = u - cumulative;
          break;
        }
        cumulative += fraction;
      }
      const t = chosen.start + (local * total) / chosen.weight;
      plan[i].at = clamp(round(t), start, end);
    }
    // 开门后第一单尽量立刻到店，别让玩家在“营业中”干等半小时。
    plan[0].at = start;
    plan.sort((a, b) => a.at - b.at);
    return plan;
  }
  // 开门时唯一一次需求掷骰；forecast 本身保持纯函数，不消耗 RNG。
  function rollDayDemand(state, f) {
    const variance = demandVariance(state);
    const factor = 1 + (rand(state) * 2 - 1) * variance;
    const walkins = Math.max(1, round(num(f.walkins, 0) * factor));
    const walkinOrders = Math.max(0, round(num(f.walkinOrders, 0) * factor));
    const platformOrders = { blue: 0, yellow: 0 };
    for (const id of ['blue', 'yellow']) {
      const platformFactor = 1 + (rand(state) * 2 - 1) * variance * .5;
      platformOrders[id] = Math.max(0, round(num(f.platformOrders && f.platformOrders[id], 0) * platformFactor));
    }
    return {
      variance, factor, walkins, walkinOrders, platformOrders,
      deliveryOrders: platformOrders.blue + platformOrders.yellow,
      groupBuyOrders: 0, total: 0
    };
  }

  // ---------------------------------------------------------------
  // forecast / campaigns
  // ---------------------------------------------------------------
  function weather(state) {
    return WEATHERS.find(w => w.id === state.weatherId) || { id: 'sunny', name: '晴', demandMult: 1 };
  }
  function eventObj(state) {
    return EVENTS.find(e => e.id === state.eventId) || null;
  }
  function isWeekend(state) {
    const wd = ((state.day - 1) % 7);
    return wd === 5 || wd === 6;
  }
  function campaignTraffic(state) {
    // fixedTraffic 是「堂食客流」，只对 walkin 渠道生效；外卖/团购渠道的
    // 增量单由 orderBoost 在排单时单独生成，不能顺便给堂食加人。
    return state.campaigns.reduce((s, c) => {
      if (!c.remaining) return s;
      if (c.channel !== 'walkin') return s;
      return s + num(c.fixedTraffic, 0) + num(c.traffic, 0);
    }, 0);
  }
  function lateMult(state) {
    if (state.phase !== 'prep' && state.phase !== 'service') return 1;
    if (now(state) <= OPEN_MIN) return 1;
    const late = now(state) - OPEN_MIN;
    return 1 - Math.min(.30, Math.floor(late / 10) * num(B.prepLatePenalty, .03));
  }
  function priceIndex(state) {
    const menu = activeMenu(state);
    if (!menu.length) return 2;
    const avgPrice = menu.reduce((s, m) => s + num(m.price, 20), 0) / menu.length;
    const avgSug = menu.reduce((s, m) => s + num(drinkDef(m.drinkId)?.price, 20), 0) / menu.length;
    return avgSug > 0 ? avgPrice / avgSug : 1;
  }
  function priceAttract(value, suggested) {
    return clamp(1.35 - .62 * ((num(value, suggested) / Math.max(1, suggested)) - 1), .28, 1.6);
  }
  function menuAttraction(state) {
    const menu = activeMenu(state);
    if (!menu.length) return .2;
    const vals = menu.map(m => priceAttract(m.price, drinkDef(m.drinkId)?.price || m.price));
    return clamp(vals.reduce((a, b) => a + b, 0) / vals.length, .2, 1.4);
  }
  function menuBreadthMult(state) {
    const count = activeMenu(state).length;
    const free = num(DEMAND.menuBreadthFree, 4);
    const per = num(DEMAND.menuBreadthPerDrink, .03);
    const max = num(DEMAND.menuBreadthMax, .25);
    return 1 + Math.min(max, Math.max(0, count - free) * per);
  }
  function noveltyDrinks(state) {
    const map = state.research && state.research.newDrinkDay;
    if (!map || !NOVELTY_DAYS) return [];
    // 只有还在售的新品才享受「新品」加成。
    const active = new Set(activeMenu(state).map(m => m.drinkId));
    return Object.keys(map).filter(id => drinkDef(id) && active.has(id) && state.day - num(map[id], 0) < NOVELTY_DAYS);
  }
  function noveltyTrafficMult(state) {
    const per = num(DEMAND.noveltyTrafficPerDrink, .02);
    const max = num(DEMAND.noveltyTrafficMax, .10);
    return 1 + Math.min(max, noveltyDrinks(state).length * per);
  }
  function conversion(state) {
    const stars = starsForRep(state.rep);
    const count = activeMenu(state).length;
    const free = num(PRICING.conversionMenuFree, 4);
    const menuBonus = Math.min(num(PRICING.conversionMenuMax, .15), Math.max(0, count - free) * num(PRICING.conversionMenuWeight, .02));
    // 店面环境（绿植/装饰）提高价格容忍度：贵一点也不会那么掉转化。
    const rawIndex = priceIndex(state);
    const tolerance = envEffects(state).priceTolerance + num(locationOf(state) && locationOf(state).priceTolerance, 0);
    // 发薪日等「预算更高」的事件会让顾客对涨价没那么敏感。
    const budget = eventModifier(state, 'budgetMult', 1);
    const index = rawIndex > 1 ? 1 + (rawIndex - 1) * (1 - tolerance) / budget : rawIndex;
    return clamp(
      num(PRICING.conversionBase, 1.15) -
      num(PRICING.conversionPriceWeight, .45) * (index - 1) +
      (stars - 3) * num(PRICING.conversionStarWeight, .04) +
      // 性价比细项：长期定价偏贵会把 value 拉低，转化率跟着掉（而不是只体现在评价文字里）。
      num(REPUTATION_CFG.valueConversionWeight, .45) * repPartOffset(state, 'value') +
      menuBonus,
      num(PRICING.conversionMin, .25),
      num(PRICING.conversionMax, 1.35)
    );
  }
  function baseWalkIns(state) {
    const stars = starsForRep(state.rep);
    const ev = eventObj(state);
    const eventAdd = ev ? num(ev.demandAdd, 0) : 0;
    const dem = B.demand || {};
    const raw = (num(dem.walkinBase, 19) + state.day * num(dem.walkinPerDay, 2.1) + (stars - 3) * num(dem.starTrafficWeight, 4) + campaignTraffic(state) + eventAdd) *
      num(weather(state).demandMult, 1) * (isWeekend(state) ? num(dem.weekendMult, 1.15) : 1) * lateMult(state) *
      menuBreadthMult(state) * noveltyTrafficMult(state) * envEffects(state).demandMult *
      // 口味细项：做错配方/品质差会把 taste 拉低，回头客变少，客流跟着掉。
      repPartMult(state, 'taste', REPUTATION_CFG.tasteTrafficWeight, .5, 1.5) *
      num(locationOf(state) && locationOf(state).demandMult, 1);
    return Math.max(4, round(raw));
  }
  function deliveryBase(state, platform) {
    const p = state.platforms[platform];
    if (!p || !p.enabled) return 0;
    const ratingMult = clamp(num(p.rating, 5) / 5, .4, 1.1);
    const menu = menuAttraction(state) * menuBreadthMult(state) * noveltyTrafficMult(state);
    return Math.max(0, round((5 + state.day * .7) * ratingMult * menu * eventModifier(state, 'platformMult', 1)));
  }
  function forecast(state) {
    const walkins = baseWalkIns(state);
    const conv = conversion(state);
    const walkinOrders = Math.max(0, round(walkins * conv));
    const platformOrders = {
      blue: deliveryBase(state, 'blue'),
      yellow: deliveryBase(state, 'yellow')
    };
    const platforms = state.platforms || {};
    let deliveryCampaignOrders = 0;
    let groupBuyOrders = 0;
    for (const campaign of state.campaigns) {
      if (!campaign.remaining) continue;
      const extra = Math.min(num(campaign.remaining, 0), Math.max(0, round(walkins * num(campaign.orderBoost, .15))));
      if (campaign.channel === 'delivery') {
        // 外卖渠道的活动只有在至少一个平台开着时才会产生订单。
        if (!(platforms.blue && platforms.blue.enabled) && !(platforms.yellow && platforms.yellow.enabled)) continue;
        deliveryCampaignOrders += extra;
      } else {
        groupBuyOrders += extra;
      }
    }
    // platformOrders 只放平台基础单；活动外卖单由 openShop 的 campaign 循环追加，
    // 避免 rollDayDemand 在基础单上再乘一次。
    const deliveryOrders = platformOrders.blue + platformOrders.yellow + deliveryCampaignOrders;
    const expectedOrders = walkinOrders + deliveryOrders + groupBuyOrders;
    const novelty = noveltyDrinks(state);
    const byDrink = activeMenu(state).map(m => {
      const d = drinkDef(m.drinkId);
      const boost = novelty.includes(m.drinkId) ? NOVELTY_WEIGHT : 1;
      const affinity = drinkAffinity(state, m.drinkId);
      const weight = priceAttract(m.price, d.price) * boost * affinity;
      return {
        drinkId: m.drinkId, price: m.price, weight, affinity,
        cost: foodCost(m.drinkId), margin: m.price - foodCost(m.drinkId)
      };
    });
    // 按价格吸引力分摊预计单量，估算平均毛利与毛利率，方便菜单里直接比较研发收益。
    const weightSum = byDrink.reduce((s, x) => s + x.weight, 0) || 1;
    byDrink.forEach(item => { item.share = item.weight / weightSum; });
    const avgMargin = byDrink.reduce((s, x) => s + (x.weight / weightSum) * x.margin, 0);
    const avgPrice = byDrink.reduce((s, x) => s + (x.weight / weightSum) * x.price, 0);
    const mix = byDrink.slice()
      .sort((a, b) => b.share - a.share)
      .map(item => ({
        drinkId: item.drinkId,
        share: item.share,
        cups: Math.round(expectedOrders * item.share * 10) / 10,
        affinity: item.affinity
      }));
    // 区间只是展示；实际值在 openShop 掷一次，forecast 本身不消耗 RNG。
    const variance = demandVariance(state);
    const walkinRange = demandRangeOf(walkinOrders, variance);
    const deliveryRange = demandRangeOf(deliveryOrders, variance * .5);
    const demandRange = {
      low: walkinRange.low + deliveryRange.low + groupBuyOrders,
      high: walkinRange.high + deliveryRange.high + groupBuyOrders,
      variance
    };
    return {
      walkins, conversion: conv, walkinOrders,
      platformOrders, campaignDeliveryOrders: deliveryCampaignOrders,
      deliveryOrders, groupBuyOrders, expectedOrders,
      byDrink, mix, demandRange, walkinRange, deliveryRange, orderCap: MAX_PLAN,
      actual: state.service && state.service.planStats ? state.service.planStats : null,
      window: currentDemandWindow(state),
      priceIndex: priceIndex(state), stars: starsForRep(state.rep),
      weather: weather(state), event: eventObj(state),
      menuBreadth: menuBreadthMult(state), novelty, noveltyTraffic: noveltyTrafficMult(state),
      avgMargin: round2(avgMargin), avgPrice: round2(avgPrice),
      expectedGross: Math.round(expectedOrders * avgMargin), expectedRevenue: Math.round(expectedOrders * avgPrice)
    };
  }
  // 价格对销量的影响：当前价 vs 建议价下的预计日销与日毛利，供菜单直接展示。
  function priceImpact(state, drinkId) {
    const d = drinkDef(drinkId);
    const entry = menuEntry(state, drinkId);
    if (!d || !entry) return null;
    const f = forecast(state);
    const total = f.byDrink.reduce((s, x) => s + x.weight, 0) || 1;
    const mine = f.byDrink.find(x => x.drinkId === drinkId);
    if (!mine) return null;
    const cups = f.expectedOrders * mine.weight / total;
    // 建议价口径要和当前价一致：新品加成、天气/事件偏好都要算进去。
    const suggestedWeight = priceAttract(d.price, d.price) *
      (noveltyDrinks(state).includes(drinkId) ? NOVELTY_WEIGHT : 1) *
      drinkAffinity(state, drinkId);
    const suggestedTotal = Math.max(.01, total - mine.weight + suggestedWeight);
    const suggestedCups = f.expectedOrders * suggestedWeight / suggestedTotal;
    const ratio = num(entry.price, d.price) / Math.max(1, d.price);
    const delta = suggestedCups > 0 ? (cups - suggestedCups) / suggestedCups : 0;
    return {
      price: num(entry.price, d.price),
      suggested: d.price,
      ratio,
      cups: Math.round(cups * 10) / 10,
      suggestedCups: Math.round(suggestedCups * 10) / 10,
      delta,
      margin: mine.margin,
      dailyGross: Math.round(cups * mine.margin),
      position: ratio > 1.25 ? '偏贵' : ratio > 1.05 ? '稍贵' : ratio < .8 ? '很便宜' : ratio < .95 ? '偏便宜' : '适中'
    };
  }
  function setPrice(state, drinkId, patch) {
    const entry = menuEntry(state, drinkId);
    if (!entry) return { ok: false, reason: '菜单中没有这款饮品' };
    if (patch.price != null) {
      const p = num(patch.price, entry.price);
      const d = drinkDef(drinkId);
      const cap = Math.max(1, num(PRICING.maxPriceMult, 1.35));
      if (p < 1) return { ok: false, reason: '价格必须大于 0' };
      if (d && p > d.price * cap + 1e-9) return { ok: false, reason: '价格不能超过建议价的 ' + cap + ' 倍' };
      entry.price = round(p * 10) / 10;
    }
    if (patch.deliveryPrice != null) {
      const p = num(patch.deliveryPrice, entry.deliveryPrice);
      if (p < 1) return { ok: false, reason: '外卖价必须大于 0' };
      entry.deliveryPrice = round(p * 10) / 10;
    }
    return { ok: true, entry };
  }
  function toggleMenuDrink(state, drinkId, active) {
    const e = menuEntry(state, drinkId);
    if (!e) return { ok: false, reason: '菜单中没有这款饮品' };
    e.active = !!active;
    return { ok: true };
  }
  function addCampaign(state, spec) {
    const tpl = CAMP[spec.templateId] || {};
    if (state.campaigns.length >= 2) return { ok: false, reason: '最多同时开 2 个活动' };
    const cost = num(spec.cost, tpl.cost || 0);
    if (state.cash < cost) return { ok: false, reason: '现金不足' };
    const c = {
      id: 'camp' + (++campSeq),
      templateId: spec.templateId,
      label: spec.label || tpl.name || '门店活动',
      channel: spec.channel || tpl.channel || 'walkin',
      discount: clamp(num(spec.discount, tpl.discount || 0), 0, .5),
      quota: clamp(Math.round(num(spec.quota, tpl.quota || 20)), 1, 200),
      remaining: clamp(Math.round(num(spec.quota, tpl.quota || 20)), 1, 200),
      daysLeft: clamp(Math.round(num(spec.days, tpl.days || 1)), 1, 15),
      orderBoost: clamp(num(tpl.orderBoost || spec.orderBoost, .15), 0, .6),
      avgPriceMult: clamp(num(tpl.avgPriceMult || spec.avgPriceMult, 1 - clamp(num(spec.discount, tpl.discount || 0), 0, .5)), .5, 1),
      platformFee: Math.max(0, num(tpl.platformFee, 0)),
      fixedTraffic: Math.min(30, Math.max(0, num(tpl.fixedTraffic, 0))),
      cost
    };
    state.cash -= cost;
    state.stats.campaignCost = num(state.stats.campaignCost, 0) + cost;
    state.campaigns.push(c);
    return { ok: true, campaign: c };
  }
  let campSeq = 0;
  function removeCampaign(state, id) {
    const c = state.campaigns.find(x => x.id === id);
    if (!c) return { ok: false, reason: '活动不存在' };
    state.campaigns = state.campaigns.filter(x => x.id !== id);
    return { ok: true };
  }

  // ---------------------------------------------------------------
  // orders / customers
  // ---------------------------------------------------------------
  function customerFor(state, vip) {
    const i = randInt(state, 0, CUSTOMER_NAMES.length - 1);
    return {
      id: i, name: CUSTOMER_NAMES[i],
      avatar: {
        bg: pick(state, BG_COLORS), shirt: pick(state, SHIRT_COLORS),
        hair: pick(state, HAIR_COLORS), style: pick(state, ['bob', 'short', 'bun']),
        accessory: pick(state, ['glasses', 'clip', 'earring', null])
      },
      vip: !!vip
    };
  }
  function customizationFor(state, d, type) {
    const target = drinkTarget(d);
    const unlockedMilks = MILK_IDS.filter(id => unlockedIngredient(state, id));
    const unlockedToppings = INGREDIENTS.filter(i => i.category === 'topping' && unlockedIngredient(state, i.id)).map(i => i.id);
    // 发薪日/校园庆典等「预算」事件会影响换奶基、加小料的概率。
    const budget = eventModifier(state, 'budgetMult', 1);
    const custom = {
      size: rand(state) < .58 ? '大杯' : '中杯',
      sugar: pick(state, [0, 3, 5, 7, 10]),
      ice: pickWeighted(state, weatherIceList(state).map(([value, weight]) => ({ value, weight }))),
      milk: target.milk,
      toppings: target.toppings.slice(),
      extraTopping: null
    };
    if (target.milk && unlockedMilks.length > 1 && rand(state) < clamp(.16 * budget, .05, .4)) {
      custom.milk = pick(state, unlockedMilks);
    }
    if (rand(state) < clamp(.20 * budget, .05, .5) && target.toppings.length < 2) {
      const pool = unlockedToppings.filter(t => !target.toppings.includes(t));
      if (pool.length) custom.extraTopping = pick(state, pool);
    }
    if (type === 'delivery' && rand(state) < .25) custom.size = '大杯';
    return custom;
  }
  function orderPrice(state, drinkId, type, custom, campaign) {
    const m = menuEntry(state, drinkId);
    const base = type === 'delivery' ? num(m?.deliveryPrice, m?.price || 20) : num(m?.price, 20);
    let p = base + (custom.extraTopping ? 3 : 0) + (custom.milk && drinkDef(drinkId).recipe.milk && custom.milk !== drinkDef(drinkId).recipe.milk ? 2 : 0);
    if (campaign) p *= num(campaign.avgPriceMult, 1 - num(campaign.discount, 0));
    return Math.max(1, round(p * 10) / 10);
  }
  function newOrder(state, spec) {
    const d = drinkDef(spec.drinkId);
    if (!d) return null;
    const target = targetForDrink(spec.drinkId, spec.custom);
    if (spec.custom && spec.custom.extraTopping) target.extraTopping = spec.custom.extraTopping;
    // Customers order whether or not the ingredient is in stock right now: a
    // missing prep can still be started while they wait, and they only leave
    // when their patience (or delivery deadline) runs out.
    const type = spec.type === 'delivery' ? 'delivery' : 'walkin';
    // 每位顾客的耐心在区间内随机，座位/动线再整体拉长；
    // 「速度」细项也会拉长/缩短耐心：出杯慢的店，客人更坐不住。
    const [pLo, pHi] = spec.vip ? VIP_PATIENCE : WALKIN_PATIENCE;
    const basePatience = pLo + rand(state) * (pHi - pLo);
    const patience = type === 'walkin'
      ? Math.round(basePatience * envEffects(state).patienceMult *
        repPartMult(state, 'speed', REPUTATION_CFG.speedPatienceWeight, .5, 1.5))
      : 0;
    const order = {
      id: 'o' + (state.nextOrderId++),
      type,
      drinkId: spec.drinkId,
      targetCup: target,
      cup: null,
      price: num(spec.price, orderPrice(state, spec.drinkId, type, target)),
      deliveryFee: type === 'delivery' ? num(spec.deliveryFee, 3) : 0,
      platform: type === 'delivery' ? spec.platform : null,
      status: 'queued',
      customer: customerFor(state, spec.vip),
      patience,
      patienceMax: patience,
      deadline: type === 'delivery' ? now(state) + DELIVERY_WINDOW : null,
      createdAt: now(state),
      createdAtReal: 0,
      staffId: null,
      madeBy: null,
      quality: 100,
      errors: [],
      review: null,
      groupbuy: !!spec.groupbuy,
      campaignId: spec.campaignId || null,
      makeRemaining: 0,
      packRemaining: 0,
      deliveryRemaining: 0,
      riderId: null,
      riderMode: null,
      riderFallback: false,
      late: false,
      packed: false,
      priority: false
    };
    state.orders.push(order);
    state.stats.orders++;
    if (type === 'delivery') state.stats.deliveryOrders++;
    else state.stats.walkinOrders++;
    if (spec.groupbuy) state.stats.campaignOrders++;
    emit({
      type: 'order_arrive', t: now(state),
      orderId: order.id, drinkId: order.drinkId, orderType: order.type,
      platform: order.platform, groupbuy: order.groupbuy,
      vip: isVip(order), customerName: customerNameOf(order),
      patience: order.patience, deadline: order.deadline, price: order.price
    });
    return order;
  }
  // A customer leaves without the drink they ordered. loseOrder() already
  // counted the lost visit; this only records the stock-out subset, i.e. the
  // drink still could not be made when the customer gave up.
  function recordStockout(state, drinkId, type) {
    const d = drinkDef(drinkId);
    if (!d) return;
    const entry = menuEntry(state, drinkId);
    const price = type === 'delivery'
      ? num(entry && entry.deliveryPrice, d.price + 2)
      : num(entry && entry.price, d.price);
    state.stats.stockoutLost = num(state.stats.stockoutLost, 0) + 1;
    state.stats.stockoutRevenue = num(state.stats.stockoutRevenue, 0) + price;
    state.stats.stockoutByDrink = state.stats.stockoutByDrink || {};
    state.stats.stockoutByDrink[drinkId] = num(state.stats.stockoutByDrink[drinkId], 0) + 1;
  }
  function chooseDrink(state, type) {
    const menu = activeMenu(state);
    if (!menu.length) return null;
    const novelty = noveltyDrinks(state);
    const entries = menu.map(m => {
      const d = drinkDef(m.drinkId);
      const price = type === 'delivery' ? m.deliveryPrice : m.price;
      const boost = novelty.includes(m.drinkId) ? NOVELTY_WEIGHT : 1;
      return {
        value: m,
        weight: priceAttract(price, d ? d.price : price) * boost * drinkAffinity(state, m.drinkId)
      };
    });
    return pickWeighted(state, entries);
  }
  function makePlanItem(state, type, campaign, platform) {
    const entry = chooseDrink(state, type);
    if (!entry) return null;
    const d = drinkDef(entry.drinkId);
    const custom = customizationFor(state, d, type);
    return {
      type, platform: platform || null, campaignId: campaign ? campaign.id : null,
      groupbuy: !!campaign,
      drinkId: entry.drinkId, custom,
      price: orderPrice(state, entry.drinkId, type, custom, campaign),
      at: 0,
      vip: rand(state) < .14
    };
  }
  function openShop(state) {
    if (state.phase !== 'prep') return { ok: false, reason: '不在准备阶段' };
    if (!activeMenu(state).length) return { ok: false, reason: '至少需要一款在售饮品' };
    if (!activeMenu(state).some(m => isDrinkMakeable(state, m.drinkId))) return { ok: false, reason: '至少需要一款能做出来的饮品（先备料）' };
    const f = forecast(state);
    const openAt = Math.max(OPEN_MIN, now(state));
    // 最后点单时间前至少留 10 分钟营业，否则今天不开了。
    if (openAt >= LAST_ORDER_MIN - MIN_OPEN_MINUTES) return { ok: false, reason: '已经错过今天的营业时间' };
    // 今天真正来多少客人，只在开门时掷一次；预测只给区间。
    const actual = rollDayDemand(state, f);
    const plan = [];
    const add = (type, campaign, platform) => {
      if (plan.length >= MAX_PLAN) return false;
      const item = makePlanItem(state, type, campaign, platform);
      if (item) plan.push(item);
      return !!item;
    };
    // Regular walk-ins.
    for (let i = 0; i < Math.min(actual.walkinOrders, MAX_PLAN); i++) add('walkin', null, null);
    // Platform delivery orders, one platform at a time in proportion to demand.
    const platformPool = [];
    if (state.platforms.blue.enabled) for (let i = 0; i < Math.min(actual.platformOrders.blue, MAX_PLAN); i++) platformPool.push('blue');
    if (state.platforms.yellow.enabled) for (let i = 0; i < Math.min(actual.platformOrders.yellow, MAX_PLAN); i++) platformPool.push('yellow');
    for (const platform of platformPool) add('delivery', null, platform);
    // Campaign orders are additional traffic, not just a discount on base orders.
    for (const campaign of state.campaigns) {
      if (!campaign.remaining) continue;
      let n = Math.min(campaign.remaining, Math.max(0, round(actual.walkins * num(campaign.orderBoost, .15))));
      const channel = campaign.channel === 'delivery' ? 'delivery' : 'walkin';
      if (channel === 'delivery' && !state.platforms.blue.enabled && !state.platforms.yellow.enabled) n = 0;
      for (let i = 0; i < n; i++) {
        if (plan.length >= MAX_PLAN) break;
        if (campaign.remaining <= 0) break;
        const platform = channel === 'delivery'
          ? (state.platforms.blue.enabled ? 'blue' : 'yellow')
          : null;
        if (add(channel, campaign, platform)) {
          campaign.remaining--;
          actual.groupBuyOrders++;
        }
      }
    }
    // 晚开门时也从“开门后”开始排，避免把一整天的单一次性刷出来。
    // 订单按日内曲线分布：午市、下午茶自然变密，而不是均匀铺满。
    const firstAt = Math.max(OPEN_MIN + 5, round(openAt) + 5);
    interleavePlan(plan);
    distributePlanTimes(plan, firstAt, LAST_ORDER_MIN, DEMAND_CURVE);
    // 以最终 plan 为准回填实际计数，MAX_PLAN 截断时数字仍然自洽。
    actual.platformOrders = {
      blue: plan.filter(p => p.type === 'delivery' && p.platform === 'blue').length,
      yellow: plan.filter(p => p.type === 'delivery' && p.platform === 'yellow').length
    };
    actual.deliveryOrders = plan.filter(p => p.type === 'delivery').length;
    actual.groupBuyOrders = plan.filter(p => p.groupbuy).length;
    actual.walkinOrders = plan.filter(p => p.type !== 'delivery' && !p.groupbuy).length;
    actual.walkins = plan.length;
    actual.total = plan.length;
    state.service = { started: true, paused: false, elapsed: 0, plan, planIndex: 0, planStats: actual };
    state.phase = 'service';
    // Do not rewind the clock: opening late shortens the shift and the
    // forecast has already applied the missed-lunch-rush penalty.
    state.clock.minute = openAt;
    state.clock.paused = false;
    state.stats.dayOrdersTarget = plan.length;
    return { ok: true, plan, forecast: f, actual };
  }
  function spawnPlanOrders(state) {
    const svc = state.service;
    if (!svc || !svc.plan) return;
    const t = now(state);
    if (t > LAST_ORDER_MIN) return; // 最后点单时间已过，不再接新客
    while (svc.planIndex < svc.plan.length && svc.plan[svc.planIndex].at <= t) {
      const spec = svc.plan[svc.planIndex++];
      newOrder(state, spec);
    }
  }

  // ---------------------------------------------------------------
  // reviews
  // ---------------------------------------------------------------
  function waitedRatio(state, order) {
    if (order.type === 'walkin') return clamp(1 - order.patience / Math.max(1, order.patienceMax), 0, 1);
    if (!order.deadline) return 0;
    return clamp(1 - (order.deadline - now(state)) / Math.max(1, DELIVERY_WINDOW), 0, 1);
  }
  function scoreCup(state, order, cup) {
    const t = order.targetCup;
    const c = cup || {};
    const checks = [
      ['tea', t.tea, c.tea],
      ['milk', t.milk, c.milk],
      ['foam', t.foam, c.foam],
      ['fruit', t.fruit, c.fruit],
      ['toppings', asArray(t.toppings), asArray(c.toppings)],
      ['syrup', asArray(t.syrup), asArray(c.syrup)]
    ];
    let coreMatches = 0;
    const reasons = [];
    for (const [name, a, b] of checks) {
      const ok = name === 'toppings' || name === 'syrup' ? eqSet(a, b) : (a || null) === (b || null);
      if (ok) coreMatches++;
      else reasons.push(name);
    }
    const extraWrong = c.extraTopping && !t.extraTopping;
    const coreScore = (coreMatches / checks.length) * 55;
    const sizeScore = (c.size || t.size) === t.size ? 5 : 0;
    const sugarScore = num(c.sugar, -1) === num(t.sugar, t.sugar) ? 8 : 0;
    const iceScore = (c.ice || t.ice) === t.ice ? 7 : 0;
    const waitScore = 15 * (1 - waitedRatio(state, order));
    const quality = num(order.quality, 100) / 100 * 10;
    const sequenceOk = sequenceMatches(t, c.sequence);
    const sequenceScore = sequenceOk ? 2 : 0;
    const coreWrong = coreMatches < checks.length;
    // 玩家亲手做的正确杯有「手作」加成；员工杯、错误杯、乱加料杯没有。
    const madeByPlayer = order.madeBy === 'player';
    const handmade = madeByPlayer && !coreWrong && !extraWrong ? HANDMADE_BONUS : 0;
    const score = clamp(coreScore + sizeScore + sugarScore + iceScore + waitScore + quality + sequenceScore + handmade - (extraWrong ? 2 : 0), 0, 100);
    let rating = clamp(1 + 4 * score / 100, 1, 5);
    if (coreWrong) rating = Math.min(3.5, rating);
    else if (score >= 92) rating = Math.max(rating, 4.7);
    let tips = 0;
    if (order.type === 'walkin' && !coreWrong) {
      if (rating >= 4.5) tips = order.customer.vip ? 6 : 3;
      else if (rating >= 3.5) tips = order.customer.vip ? 4 : 2;
      else if (rating >= 2.5) tips = 1;
      // 「服务」细项直接体现在小费上：服务好的店小费更多，服务差的店小费打折。
      if (tips > 0) tips = round2(tips * repPartMult(state, 'service', REPUTATION_CFG.serviceTipWeight, 0, 2));
    }
    const handmadeTip = madeByPlayer && !coreWrong && !extraWrong && order.type === 'walkin' ? HANDMADE_TIP : 0;
    tips += handmadeTip;
    let text;
    if (rating >= 4.6) text = pick(state, ['太好喝了，明天还来。', '这杯的比例刚刚好。', '茶香很干净，珍珠也刚好。', '下次还点这家。']);
    else if (rating >= 3.6) text = pick(state, ['还不错，下次少冰一点。', '味道没问题，就是有点慢。', '正常发挥，包装再稳一点就好了。']);
    else if (rating >= 2.6) text = '和我想的不太一样，不过也能喝。';
    else text = coreWrong ? '这不是我点的那杯……' : '等太久了。';
    return {
      score: round(score), rating: round(rating * 10) / 10, tips, handmade, handmadeTip,
      coreWrong, reasons, text, waitScore: round(waitScore), qualityScore: round(quality),
      sequenceOk, sequenceScore
    };
  }
  // 口碑细项：口味/速度/服务/性价比，按每单缓慢滑动，方便看出问题出在哪一项。
  function updateRepParts(state, scores) {
    const cur = state.repParts || (state.repParts = { taste: 60, speed: 60, service: 60, value: 60 });
    for (const k of ['taste', 'speed', 'service', 'value']) {
      const target = clamp(num(scores[k], 60), 0, 100);
      cur[k] = clamp(num(cur[k], 60) * .9 + target * .1, 0, 100);
    }
    return cur;
  }
  function reviewOrder(state, order) {
    const cup = order.cup;
    const r = scoreCup(state, order, cup);
    const repBefore = num(state.rep, 60);
    order.review = r;
    order.status = 'done';
    order.reviewAt = now(state);
    // 店长在岗时，差评对口碑的拉动按比例减弱；店面灯光让好评更容易积累；
    // 探店博主等事件让当天好评的口碑收益更高。
    const repMult = r.rating >= 3.5 ? eventModifier(state, 'repMult', 1) : 1;
    // 口碑惯性：按「本单评分折算成 0–100 后与当前口碑的落差」计分，
    // 而不是直接向 rating/5*100 收敛 —— 落差小就几乎不动，落差大才明显。
    const repTarget = clamp(r.rating / 5 * 100, 0, 100);
    const repGap = repTarget - state.rep;
    const repDirection = repGap < 0
      ? num(REVIEW_CFG.repDownMult, 1.6) * (1 - managerEffects(state).repShield)
      : (1 + envEffects(state).repGain) * repMult;
    const weight = num(REVIEW_CFG.repNew, .035) *
      (1 + num(REVIEW_CFG.repGapBoost, .6) * Math.abs(repGap) / 100) * repDirection;
    state.rep = clamp(state.rep + repGap * weight, 0, 100);
    const d = order.drinkId ? drinkDef(order.drinkId) : null;
    const suggested = d ? num(d.price, order.price) : num(order.price, 0);
    const priceRatio = num(order.price, suggested) / Math.max(1, suggested);
    const parts = {
      taste: clamp(100 - asArray(r.reasons).length * 18 + (num(order.quality, 100) - 60) * .12, 0, 100),
      speed: clamp(100 * (1 - waitedRatio(state, order)), 0, 100),
      service: clamp(100 - asArray(order.errors).length * 12 - (r.sequenceOk ? 0 : 6), 0, 100),
      // 性价比只看「这一杯卖得比建议价贵多少」和备料品质；好不好喝归 taste，等得久不久归 speed。
      value: clamp(60 + (1 - priceRatio) * 55 + (num(order.quality, 100) - 80) * .25, 0, 100)
    };
    r.parts = parts;
    updateRepParts(state, parts);
    state.stats.served++;
    state.stats.revenue += order.price;
    if (order.type === 'delivery') {
      state.stats.revenue += num(order.deliveryFee, 0);
      state.stats.deliveryFees = (state.stats.deliveryFees || 0) + num(order.deliveryFee, 0);
    }
    state.stats.tips += r.tips;
    state.stats.totalWait += Math.max(0, now(state) - order.createdAt);
    state.stats.byDrink[order.drinkId] = (state.stats.byDrink[order.drinkId] || 0) + 1;
    if (r.rating >= 4.5) state.stats.perfect++;
    else if (r.rating >= 3.5) state.stats.good++;
    else state.stats.bad++;
    state.stats.reviews.unshift({ day: state.day, drinkId: order.drinkId, rating: r.rating, text: r.text, at: now(state) });
    state.stats.reviews = state.stats.reviews.slice(0, 40);
    state.cash += order.price + r.tips;
    // 活动订单的平台/渠道费（外卖满减、团购套餐等）在成交时扣除。
    const campaign = order.campaignId ? state.campaigns.find(c => c.id === order.campaignId) : null;
    const campaignFee = campaign ? Math.max(0, num(campaign.platformFee, 0)) : 0;
    if (campaignFee) {
      state.cash -= campaignFee;
      state.stats.platformFees = num(state.stats.platformFees, 0) + campaignFee;
    }
    if (order.drinkId) {
      state.stats.byDrinkRevenue = state.stats.byDrinkRevenue || {};
      state.stats.byDrinkRevenue[order.drinkId] = num(state.stats.byDrinkRevenue[order.drinkId], 0) + num(order.price, 0);
    }
    if (state.stats.history.length < 80) state.stats.history.push({ day: state.day, orderId: order.id, drinkId: order.drinkId, rating: r.rating, price: order.price, type: order.type });
    // 出杯完成：把 core 算出的归因（等待 15 分 / 品质 10 分 / 四细项 / 手作小费）一起带出去，
    // UI 不必再自己去翻 order.review。
    emit({
      type: 'order_done', t: now(state),
      orderId: order.id, drinkId: order.drinkId, orderType: order.type, platform: order.platform,
      madeBy: order.madeBy || 'staff',
      rating: r.rating, score: r.score, tip: r.tips,
      price: num(order.price, 0),
      deliveryFee: order.type === 'delivery' ? num(order.deliveryFee, 0) : 0,
      revenue: round2(num(order.price, 0) + (order.type === 'delivery' ? num(order.deliveryFee, 0) : 0)),
      waitScore: r.waitScore, qualityScore: r.qualityScore,
      errors: asArray(order.errors).slice(),
      parts: { taste: parts.taste, speed: parts.speed, service: parts.service, value: parts.value },
      handmade: num(r.handmade, 0), handmadeTip: num(r.handmadeTip, 0),
      text: r.text, repDelta: round2(num(state.rep, 60) - repBefore),
      customerName: customerNameOf(order), vip: isVip(order)
    });
    return r;
  }
  function loseOrder(state, order, reason) {
    if (order.status === 'lost' || order.status === 'done') return;
    const cancelled = reason === 'cancelled';
    order.status = 'lost';
    order.lostReason = reason || 'patience';
    state.stats.lost++;
    // The customer left without a drink that still cannot be made: this visit
    // is a stock-out loss, whatever ended the wait. A deliberate cancel still
    // shows as "cancelled" in the order list, but counts toward stock-out stats.
    if (!order.cup && !canConsumeCup(state, order.targetCup).ok) {
      if (reason !== 'closed' && !cancelled) order.lostReason = 'stockout';
      recordStockout(state, order.drinkId, order.type);
    }
    const shield = managerEffects(state).repShield;
    // 先记下扣之前的值：事件里带的是「实际扣了多少」，不是配置里的名义值
    // （店长护盾、0/100 夹值都会让两者不同）。
    const platform = order.type === 'delivery' && order.platform && state.platforms[order.platform]
      ? state.platforms[order.platform] : null;
    const repBefore = num(state.rep, 60);
    const platformBefore = platform ? num(platform.rating, 5) : 0;
    const cur = state.repParts || (state.repParts = { taste: 60, speed: 60, service: 60, value: 60 });
    const speedBefore = num(cur.speed, 60);
    const serviceBefore = num(cur.service, 60);
    if (platform) {
      platform.rating = clamp(num(platform.rating, 5) - (cancelled ? .1 : .2) * (1 - shield), 1, 5);
      if (!cancelled) state.stats.lateDeliveries++;
    }
    // 退单是玩家主动止损，惩罚比自然流失轻，但不能低于打烊损失。
    const repLoss = reason === 'closed' ? 1 : cancelled ? 1.5 : 3;
    state.rep = clamp(state.rep - repLoss * (1 - shield), 0, 100);
    // 流失主要拉低「速度」和「服务」两项细评。
    cur.speed = clamp(num(cur.speed, 60) - (cancelled ? 2 : 6), 0, 100);
    cur.service = clamp(num(cur.service, 60) - (cancelled ? 2 : 4), 0, 100);
    const text = reason === 'closed' ? '打烊了还没拿到。'
      : cancelled ? '客人没等到，退单了。'
      : reason === 'late' ? '外卖超时，客人退了。'
      : order.lostReason === 'stockout' ? '点了杯没有的，等到最后也没喝上。'
      : '等太久，走了。';
    state.stats.reviews.unshift({ day: state.day, drinkId: order.drinkId, rating: 1, text, at: now(state) });
    emit({
      type: 'order_lost', t: now(state),
      orderId: order.id, drinkId: order.drinkId, orderType: order.type, platform: order.platform || null,
      reason: reason || 'patience', lostReason: order.lostReason,
      repDelta: round2(num(state.rep, 60) - repBefore),
      platformDelta: platform ? round2(num(platform.rating, 5) - platformBefore) : 0,
      speedDelta: round2(num(cur.speed, 60) - speedBefore),
      serviceDelta: round2(num(cur.service, 60) - serviceBefore),
      customerName: customerNameOf(order), vip: isVip(order), price: num(order.price, 0)
    });
    if (platform) emitPlatformRating(state, order.platform, platformBefore, platform.rating, cancelled ? 'cancelled' : 'lost');
  }
  // 营业中给排队单加急：员工选单时先做加急单；同时最多 MAX_PRIORITY 单。
  function setOrderPriority(state, orderId, on) {
    const order = state.orders.find(o => o.id === orderId);
    if (!order) return { ok: false, reason: '订单不存在' };
    if (on) {
      if (order.status !== 'queued') return { ok: false, reason: '只能加急排队中的订单' };
      const pinned = state.orders.filter(o => o.id !== orderId && o.priority && o.status !== 'done' && o.status !== 'lost').length;
      if (pinned >= MAX_PRIORITY) return { ok: false, reason: '最多同时加急 ' + MAX_PRIORITY + ' 单' };
    }
    order.priority = !!on;
    return { ok: true, order };
  }
  // 缺料/等不及时可以主动退单，腾出队列；损失比自然流失轻，但仍记流失与缺料。
  function cancelOrder(state, orderId) {
    const order = state.orders.find(o => o.id === orderId);
    if (!order) return { ok: false, reason: '订单不存在' };
    if (order.status !== 'queued') return { ok: false, reason: '已经开做了，不能退单' };
    loseOrder(state, order, 'cancelled');
    state.stats.cancelled = num(state.stats.cancelled, 0) + 1;
    return { ok: true, order };
  }

  // ---------------------------------------------------------------
  // staff
  // ---------------------------------------------------------------
  const STAFF_STATIONS = ['prep', 'maker', 'packer', 'rider', 'manager'];
  function staffOn(staff, station) {
    if (!staff) return false;
    if (Array.isArray(staff.stations) && staff.stations.length) return staff.stations.includes(station);
    return staff.station === station;
  }
  function staffStationList(staff) {
    if (!staff) return [];
    if (Array.isArray(staff.stations) && staff.stations.length) return staff.stations.slice();
    return staff.station && staff.station !== 'none' ? [staff.station] : [];
  }
  function staffSkill(staff, station) {
    if (!staff) return 1;
    if (staff.skills && Number.isFinite(Number(staff.skills[station]))) {
      return clamp(Math.round(num(staff.skills[station], 1)), 1, 5);
    }
    // Old saves / synthetic test staff: fall back to their primary role.
    if (staff.role === station) return clamp(Math.round(num(staff.accuracy, num(staff.speed, 3))), 1, 5);
    return 1;
  }
  function staffXp(staff, station) {
    return Math.max(0, Math.round(num(staff && staff.xp && staff.xp[station], 0)));
  }
  function staffSkillProgress(staff, station) {
    const skill = staffSkill(staff, station);
    const xp = staffXp(staff, station);
    const next = skill >= 5 ? null : num(STAFF_XP_THRESHOLDS[skill], 0);
    const prev = skill <= 1 ? 0 : num(STAFF_XP_THRESHOLDS[skill - 1], 0);
    return {
      skill, xp, next, prev,
      pct: next == null ? 1 : clamp((xp - prev) / Math.max(1, next - prev), 0, 1)
    };
  }
  function addStaffXp(state, staff, station, amount) {
    if (!staff) return null;
    if (!staff.xp || typeof staff.xp !== 'object') staff.xp = {};
    const gain = Math.max(0, num(amount, 0));
    const before = staffSkill(staff, station);
    const xp = staffXp(staff, station) + gain;
    staff.xp[station] = xp;
    let skill = before;
    while (skill < 5 && xp >= num(STAFF_XP_THRESHOLDS[skill], 0)) skill++;
    if (skill !== before) {
      staff.skills = staff.skills || {};
      staff.skills[station] = skill;
      if (station === 'maker') {
        staff.speed = skill;
        staff.accuracy = skill;
      }
      return { staff, station, from: before, to: skill };
    }
    return null;
  }

  // 岗位日薪：1 级新手价 baseWage + 主岗每级 wageStep + 第二岗每级 secondSkillWage。
  // 正式候选人和兼职共用这套梯度（UI 也调它，别在 UI 里另抄一份）。
  function staffWageFor(roleId, primarySkill, secondSkill) {
    const role = roleDef(roleId);
    if (!role) return 0;
    const p = clamp(Math.round(num(primarySkill, 1)), 1, 5);
    const q = clamp(Math.round(num(secondSkill, 1)), 1, 5);
    return Math.max(40, Math.round(
      num(role.baseWage, 60) + (p - 1) * Math.max(1, num(role.wageStep, 35)) + (q - 1) * SECOND_SKILL_WAGE
    ));
  }
  function tempWageFor(roleId, skill) {
    const role = roleDef(roleId);
    if (!role) return 0;
    const lv = clamp(Math.round(num(skill, 3)), 1, 5);
    return Math.max(45, Math.round(
      (num(role.baseWage, 60) + (lv - 1) * Math.max(1, num(role.wageStep, 35))) * TEMP_WAGE_MULT
    ));
  }
  function generateCandidates(state) {
    const roles = STAFF_ROLES.length ? STAFF_ROLES : [{ id: 'maker', name: '制茶师', wage:[120,220] }];
    const names = ['小满','阿禾','阿哲','小野','团子','露露','阿森','小一','七喜','可可','阿桃','米粒'];
    const namePool = names.slice();
    const round = num(state.staff && state.staff.paidRefreshes, 0);
    state.staff.candidates = [0, 1, 2].map((_, i) => {
      const role = pick(state, roles);
      const name = namePool.length ? namePool.splice(randInt(state, 0, namePool.length - 1), 1)[0] : '店员' + (i + 1);
      const skills = {};
      for (const id of STAFF_STATIONS) skills[id] = 1;
      // 主岗熟练度 3–5，第二擅长岗位 2–4，其他岗位 1–2：不是全能，但也不是同质化。
      const primarySkill = randInt(state, 3, 5);
      skills[role.id] = primarySkill;
      const second = pick(state, STAFF_STATIONS.filter(id => id !== role.id));
      const secondSkill = randInt(state, 2, 4);
      skills[second] = Math.max(skills[second], secondSkill);
      for (const id of STAFF_STATIONS) {
        if (id !== role.id && id !== second) skills[id] = randInt(state, 1, 2);
      }
      // 工资从「1 级新手价」起算，随熟练度逐级加：主岗每级 wageStep，第二岗每级 secondSkillWage。
      // 这样 3 级的人开局雇得起，5 级老师傅的日薪差不多翻倍，请不请得起是个真决策。
      const wage = Math.max(40, Math.round(
        staffWageFor(role.id, primarySkill, secondSkill) + randInt(state, -WAGE_JITTER, WAGE_JITTER)
      ));
      return {
        id: 'cand' + state.day + '_' + round + '_' + i,
        name,
        role: role.id,
        roleName: role.name,
        skills,
        speed: skills.maker,
        accuracy: skills.maker,
        wage,
        stamina: 100,
        glyph: role.glyph || '☕',
        color: role.color || '#5bc6b4'
      };
    });
    return state.staff.candidates;
  }
  function refreshCandidates(state) {
    if (state.staff.lastRefreshDay === state.day) return state.staff.candidates;
    const candidates = generateCandidates(state);
    state.staff.lastRefreshDay = state.day;
    return candidates;
  }
  function candidateRefreshCost(state) {
    const cfg = B.staff || {};
    const n = Math.max(0, num(state.staff && state.staff.paidRefreshes, 0));
    const base = Math.max(1, num(cfg.candidateRefreshCost, 30));
    const growth = Math.max(1, num(cfg.candidateRefreshGrowth, 2));
    const max = Math.max(base, num(cfg.candidateRefreshMax, 240));
    return Math.min(max, Math.round(base * Math.pow(growth, n)));
  }
  function refreshCandidatesPaid(state) {
    if (!state.flags || !state.flags.staffHiring) return { ok: false, reason: '需要先研发「招聘许可」' };
    if (state.phase !== 'prep') return { ok: false, reason: '只能在开店准备时刷新候选' };
    state.staff = state.staff || { roster: [], candidates: [], max: 6, lastRefreshDay: 0, paidRefreshes: 0 };
    if (state.staff.lastRefreshDay !== state.day) {
      const candidates = refreshCandidates(state);
      return { ok: true, free: true, cost: 0, candidates };
    }
    const cost = candidateRefreshCost(state);
    if (state.cash < cost) return { ok: false, reason: '现金不足，刷新需要 ' + fmtMoney(cost) };
    state.cash -= cost;
    state.staff.paidRefreshes = Math.max(0, num(state.staff.paidRefreshes, 0)) + 1;
    const candidates = generateCandidates(state);
    state.staff.lastRefreshDay = state.day;
    return { ok: true, free: false, cost, candidates };
  }
  function hireStaff(state, candidateIndex) {
    if (!state.flags.staffHiring) return { ok: false, reason: '需要先研发「招聘许可」' };
    if (state.staff.roster.length >= state.staff.max) return { ok: false, reason: '员工已满' };
    const c = state.staff.candidates[candidateIndex];
    if (!c) return { ok: false, reason: '候选不存在' };
    const fee = c.wage * 2;
    if (state.cash < fee) return { ok: false, reason: '招聘费不足（' + fmtMoney(fee) + '）' };
    state.cash -= fee;
    const skills = {};
    for (const id of STAFF_STATIONS) {
      skills[id] = c.skills && Number.isFinite(Number(c.skills[id]))
        ? clamp(Math.round(Number(c.skills[id])), 1, 5)
        : (c.role === id ? clamp(Math.round(num(c.accuracy, 3)), 1, 5) : 1);
    }
    state.staff.roster.push({
      id: 'staff' + (++staffSeq), name: c.name, role: c.role,
      roleName: c.roleName, skills, speed: skills.maker, accuracy: skills.maker,
      xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
      wage: c.wage, stamina: 100, station: 'none', stations: [], status: 'idle',
      glyph: c.glyph, color: c.color
    });
    state.staff.candidates.splice(candidateIndex, 1);
    return { ok: true };
  }
  function hireTempStaff(state, roleId) {
    if (!state.flags || !state.flags.staffHiring) return { ok: false, reason: '需要先研发「招聘许可」' };
    if (state.phase !== 'prep') return { ok: false, reason: '临时兼职只能在开店准备时招' };
    state.staff = state.staff || { roster: [], candidates: [], max: 6 };
    if ((state.staff.roster || []).length >= num(state.staff.max, 6)) return { ok: false, reason: '员工已满' };
    const role = roleDef(roleId);
    if (!role || !STAFF_STATIONS.includes(role.station)) return { ok: false, reason: '没有这个岗位' };
    const usedNames = new Set((state.staff.roster || []).map(s => s.name));
    const name = TEMP_NAMES.find(n => !usedNames.has(n)) || ('兼职' + (++tempSeq));
    const skills = {};
    for (const id of STAFF_STATIONS) skills[id] = 1;
    skills[role.id] = randInt(state, TEMP_SKILL_MIN, TEMP_SKILL_MAX);
    const station = role.station;
    const cap = stationCapacity(state, station);
    const used = (state.staff.roster || []).filter(s => staffOn(s, station)).length;
    const stations = used < cap ? [station] : [];
    const staff = {
      id: 'temp' + (++tempSeq), name, role: role.id, roleName: role.name,
      skills, speed: skills.maker, accuracy: skills.maker,
      xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
      // 兼职也按自己的熟练度计价（同样从 1 级新手价起算），再打 tempWageMult 折扣。
      wage: tempWageFor(role.id, skills[role.id]),
      stamina: 100, station: stations.length ? station : 'none', stations,
      status: 'idle', temporary: true, hiredDay: state.day, expiresDay: state.day,
      glyph: role.glyph, color: role.color
    };
    state.staff.roster.push(staff);
    return { ok: true, staff };
  }
  let tempSeq = 0;
  let staffSeq = 0;
  function fireStaff(state, id) {
    const s = state.staff.roster.find(x => x.id === id);
    if (!s) return { ok: false, reason: '员工不存在' };
    state.orders.filter(o => o.staffId === id).forEach(o => { o.staffId = null; if (o.status === 'making') o.status = 'queued'; });
    state.staff.roster = state.staff.roster.filter(x => x.id !== id);
    return { ok: true };
  }
  function assignStaff(state, staffId, station) {
    const s = state.staff.roster.find(x => x.id === staffId);
    if (!s) return { ok: false, reason: '员工不存在' };
    if (station === 'none') {
      state.orders.filter(o => o.staffId === s.id && o.status === 'making').forEach(o => { o.staffId = null; o.status = 'queued'; });
      s.station = 'none'; s.stations = []; s.status = 'idle';
      return { ok: true };
    }
    if (!STAFF_STATIONS.includes(station)) return { ok: false, reason: '没有这个岗位' };
    if (staffOn(s, station) && staffStationList(s).length === 1) return { ok: true };
    const cap = stationCapacity(state, station);
    const used = state.staff.roster.filter(x => x.id !== staffId && staffOn(x, station)).length;
    if (used >= cap) return { ok: false, reason: '该工位已满' };
    if (s.status === 'working') {
      state.orders.filter(o => o.staffId === s.id && o.status === 'making').forEach(o => { o.staffId = null; o.status = 'queued'; });
      s.status = 'idle';
    }
    s.stations = [station];
    s.station = station;
    s.status = 'idle';
    return { ok: true };
  }

  function toggleStaffStation(state, staffId, station) {
    const s = state.staff.roster.find(x => x.id === staffId);
    if (!s) return { ok: false, reason: '员工不存在' };
    if (station === 'none') {
      state.orders.filter(o => o.staffId === s.id && o.status === 'making').forEach(o => { o.staffId = null; o.status = 'queued'; });
      s.stations = []; s.station = 'none'; s.status = 'idle';
      return { ok: true, active: false };
    }
    if (!STAFF_STATIONS.includes(station)) return { ok: false, reason: '没有这个岗位' };
    const current = staffStationList(s);
    if (current.includes(station)) {
      if (station === 'maker') {
        state.orders.filter(o => o.staffId === s.id && o.status === 'making').forEach(o => { o.staffId = null; o.status = 'queued'; });
        s.status = 'idle';
      }
      const next = current.filter(x => x !== station);
      s.stations = next;
      s.station = next.length ? next[next.length - 1] : 'none';
      return { ok: true, active: false };
    }
    const cap = stationCapacity(state, station);
    const used = state.staff.roster.filter(x => x.id !== staffId && staffOn(x, station)).length;
    if (used >= cap) return { ok: false, reason: '该工位已满' };
    s.stations = current.concat(station);
    s.station = station;
    return { ok: true, active: true };
  }
  function stationCapacity(state, station) {
    const eff = equipmentEffects(state);
    if (station === 'maker') return eff.stations;
    if (station === 'manager') return 1;
    if (station === 'prep') return 2;
    if (station === 'packer') return 1;
    if (station === 'rider') return eff.bagCapacity;
    return 1;
  }
  function payWages(state) {
    const gross = state.staff.roster.reduce((s, x) => s + num(x.wage, 0), 0);
    // 店长在岗时替店里谈下工资折扣（按管理熟练度）。
    const discount = Math.round(gross * managerEffects(state).wageDiscount);
    const wages = Math.max(0, gross - discount);
    state.closing = state.closing || {};
    state.closing.wages = wages;
    state.closing.wageGross = gross;
    state.closing.wageDiscount = discount;
    state.stats.wages = wages;
    return wages;
  }

  // ---------------------------------------------------------------
  // bank
  // ---------------------------------------------------------------
  function bankLoans(state) {
    if (!state.bank || !Array.isArray(state.bank.loans)) state.bank = { loans: [], nextId: 1 };
    return state.bank.loans;
  }
  function bankOutstanding(state) {
    return bankLoans(state).reduce((sum, loan) => sum + Math.max(0, num(loan.total, 0)), 0);
  }
  function bankCreditLimit(state) {
    return Math.max(0, num(BANK.creditLimit, 12000));
  }
  function bankLoanOptions(state) {
    const outstanding = bankOutstanding(state);
    const count = bankLoans(state).length;
    const maxLoans = Math.max(1, num(BANK.maxLoans, 3));
    return BANK_OFFERS.map(offer => {
      const total = Math.round(offer.amount * (1 + num(offer.rate, 0)) * 100) / 100;
      const dueDay = state.day + Math.max(1, num(offer.termDays, 7));
      let reason = '';
      if (!['prep', 'service', 'closing'].includes(state.phase)) reason = '现在不能办理';
      else if (count >= maxLoans) reason = '同时在贷笔数已满';
      else if (outstanding + offer.amount > bankCreditLimit(state)) reason = '超出授信额度';
      return {
        ...offer, total, dueDay,
        canTake: !reason, reason
      };
    });
  }
  function takeBankLoan(state, offerId) {
    if (!['prep', 'service', 'closing'].includes(state.phase)) return { ok: false, reason: '现在不能办理' };
    if (!Array.isArray(state.bank.loans)) state.bank = { loans: [], nextId: 1 };
    const options = bankLoanOptions(state);
    const offer = options.find(x => x.id === offerId);
    if (!offer) return { ok: false, reason: '没有这个贷款产品' };
    if (!offer.canTake) return { ok: false, reason: offer.reason || '暂时不能办理' };
    const id = 'bank' + (state.bank.nextId || 1);
    state.bank.nextId = (state.bank.nextId || 1) + 1;
    const loan = {
      id, offerId: offer.id, name: offer.name,
      amount: offer.amount, total: offer.total,
      rate: offer.rate, termDays: offer.termDays,
      startDay: state.day, dueDay: offer.dueDay,
      overdue: false
    };
    state.bank.loans.push(loan);
    state.cash += offer.amount;
    state.debt += offer.total;
    return { ok: true, loan };
  }
  function repayBankLoan(state, loanId) {
    const loan = bankLoans(state).find(x => x.id === loanId);
    if (!loan) return { ok: false, reason: '贷款不存在' };
    const total = Math.max(0, num(loan.total, 0));
    if (state.cash < total) return { ok: false, reason: '现金不足，无法还清这笔贷款' };
    state.cash -= total;
    state.debt = Math.max(0, state.debt - total);
    state.stats.bankInterest = num(state.stats.bankInterest, 0) + Math.max(0, total - num(loan.amount, total));
    state.bank.loans = bankLoans(state).filter(x => x.id !== loanId);
    return { ok: true, repaid: total };
  }
  function settleBankLoans(state) {
    let repaid = 0;
    let overdue = 0;
    let interest = 0;
    const overduePenalty = Math.max(0, num(BANK.overduePenalty, .03));
    const addDays = Math.max(1, num(BANK.overdueDays, 3));
    const remaining = [];
    for (const loan of bankLoans(state)) {
      if (loan.dueDay > state.day) { remaining.push(loan); continue; }
      const total = Math.max(0, num(loan.total, 0));
      if (state.cash >= total) {
        state.cash -= total;
        state.debt = Math.max(0, state.debt - total);
        repaid += total;
        // 本金之外的差额就是这笔贷款实际支付的利息。
        interest += Math.max(0, total - Math.max(0, num(loan.amount, total)));
      } else {
        const extra = Math.max(1, Math.round(total * overduePenalty));
        loan.total = total + extra;
        loan.overdue = true;
        loan.dueDay = state.day + addDays;
        state.debt += extra;
        state.rep = clamp(state.rep - 2, 0, 100);
        overdue++;
        remaining.push(loan);
      }
    }
    state.bank.loans = remaining;
    return { repaid: Math.round(repaid * 100) / 100, overdue, interest: Math.round(interest * 100) / 100 };
  }
  // 单杯工作量：不同配料的工序不同（水果/奶盖最费时间，茶底/奶基次之，大杯与加料再加时）。
  function cupWorkload(target) {
    const t = target || {};
    let w = 1.1;
    if (t.tea) w += 1.5;
    if (t.milk) w += 1.0;
    if (t.foam) w += 2.0;
    if (t.fruit) w += 2.6;
    w += asArray(t.toppings).length * 1.0;
    if (asArray(t.syrup).length) w += .7;
    if (t.size === '大杯') w += .5;
    return w;
  }
  function makeSeconds(state, order, staff) {
    const eff = equipmentEffects(state);
    const skill = staffSkill(staff, 'maker');
    const stamina = num(staff && staff.stamina, 100);
    // 疲劳：体力低时明显变慢，接近虚脱时更慢。
    const fatigue = stamina < 20 ? 1.3 : stamina < 40 ? 1.15 : 1;
    const skillFactor = .55 + skill * .09; // 1 级 0.64 → 5 级 1.0
    const envSpeed = envEffects(state).staffSpeed;
    return Math.max(MAKE_MIN_SECONDS, cupWorkload(order.targetCup) * MAKE_WORKLOAD_SECONDS / skillFactor / eff.sealSpeed / envSpeed * fatigue);
  }
  // 店长（管理岗）：管理熟练度每升 1 级，各项加成线性增加；不在管理岗就不生效。
  function managerSkill(state) {
    return (state.staff && Array.isArray(state.staff.roster) ? state.staff.roster : [])
      .filter(s => staffOn(s, 'manager'))
      .reduce((best, s) => Math.max(best, staffSkill(s, 'manager')), 0);
  }
  function managerEffects(state) {
    const skill = managerSkill(state);
    return {
      skill,
      errorCut: skill * .008,        // 员工出错率 −0.8 个百分点/级（最高 −4）
      staminaDrain: skill * .08,     // 员工体力消耗 −8%/级（最高 −40%）
      staminaRecover: skill * .08,   // 员工体力恢复 +8%/级（最高 +40%）
      wageDiscount: skill * .02,     // 日结工资 −2%/级（最高 −10%）
      wasteDiscount: skill * .02,    // 废料处理费 −2%/级（最高 −10%）
      repShield: skill * .10,        // 口碑差评冲击 −10%/级（最高 −50%）
      platformRecover: skill * .01   // 成功配送后平台评分向 5 分恢复 +1 个百分点/级
    };
  }
  function drainStamina(state, staff, amount) {
    if (!staff) return;
    const mult = 1 - managerEffects(state).staminaDrain;
    staff.stamina = clamp(staff.stamina - Math.max(0, num(amount, 0)) * mult, 0, 100);
  }
  function recoverStamina(state, staff, amount) {
    if (!staff) return;
    const mult = 1 + managerEffects(state).staminaRecover;
    staff.stamina = clamp(staff.stamina + Math.max(0, num(amount, 0)) * mult, 0, 100);
  }
  function applyStaffErrors(state, order, staff) {
    const eff = equipmentEffects(state);
    const accuracy = staffSkill(staff, 'maker');
    // 疲劳会放大出错率：体力低于 40 / 20 时逐渐明显。
    const stamina = num(staff && staff.stamina, 100);
    const fatigue = stamina < 20 ? .03 : stamina < 40 ? .015 : 0;
    const chance = clamp(.20 - accuracy * .035 - eff.errorReduce - managerEffects(state).errorCut + fatigue, .01, .2);
    const cup = cupFromTarget(order.targetCup);
    const errors = [];
    if (rand(state) < chance) {
      const kind = pick(state, ['milk', 'topping', 'sugar', 'ice', 'tea']);
      if (kind === 'milk' && cup.milk) {
        const options = MILK_IDS.filter(id => id !== cup.milk && unlockedIngredient(state, id));
        if (options.length) {
          cup.milk = pick(state, options);
          errors.push('奶基');
        }
      } else if (kind === 'topping') {
        const options = INGREDIENTS.filter(i => i.category === 'topping' && unlockedIngredient(state, i.id) && !cup.toppings.includes(i.id)).map(i => i.id);
        if (options.length && cup.toppings.length) {
          cup.toppings[0] = pick(state, options);
          errors.push('小料');
        }
      } else if (kind === 'sugar') {
        cup.sugar = pick(state, [0, 3, 5, 7, 10].filter(x => x !== cup.sugar));
        errors.push('糖度');
      } else if (kind === 'ice') {
        cup.ice = pick(state, ['none', 'less', 'normal', 'more'].filter(x => x !== cup.ice));
        errors.push('冰量');
      } else if (kind === 'tea') {
        const options = INGREDIENTS.filter(i => i.category === 'tea' && unlockedIngredient(state, i.id) && i.id !== cup.tea).map(i => i.id);
        if (options.length) { cup.tea = pick(state, options); errors.push('茶底'); }
      }
    }
    return { cup, errors };
  }

  // ---------------------------------------------------------------
  // staff tick / production
  // ---------------------------------------------------------------
  function startStaffOrder(state, staff, order) {
    if (!order || order.status !== 'queued') return false;
    const check = canConsumeCup(state, order.targetCup);
    if (!check.ok) return false;
    order.status = 'making';
    order.staffId = staff.id;
    staff.status = 'working';
    order.makeRemaining = makeSeconds(state, order, staff);
    return true;
  }
  function completeStaffOrder(state, order, staff) {
    const made = applyStaffErrors(state, order, staff);
    const consume = consumeCup(state, made.cup);
    if (!consume.ok) {
      order.status = 'queued';
      order.staffId = null;
      staff.status = 'idle';
      return { ok: false, reason: consume.reason };
    }
    order.cup = made.cup;
    order.errors = made.errors;
    order.madeBy = 'staff';
    order.quality = consume.quality;
    order.staffId = null;
    staff.status = 'idle';
    if (made.errors.length) {
      emit({
        type: 'staff_error', t: now(state),
        staffId: staff.id, staffName: staff.name || '',
        orderId: order.id, drinkId: order.drinkId,
        errors: made.errors.slice()
      });
    }
    addStaffXp(state, staff, 'maker', num(STAFF_XP.maker, 12));
    // 体力消耗与这一杯的工序量挂钩：复杂饮品更累。
    drainStamina(state, staff, 1.1 + cupWorkload(order.targetCup) * .12);
    if (staff.stamina <= 8) staff.status = 'break';
    state.cash -= serveExtrasCost(state, made.cup, order.type === 'delivery');
    state.stats.serveCost += serveExtrasCost(state, made.cup, order.type === 'delivery');
    if (order.type === 'delivery') {
      order.status = 'packing';
      const bestPacker = state.staff.roster
        .filter(s => staffOn(s, 'packer'))
        .reduce((best, s) => Math.max(best, staffSkill(s, 'packer')), 0);
      order.packRemaining = Math.max(1.2, 4 - bestPacker * .5);
    } else {
      reviewOrder(state, order);
    }
    return { ok: true, order };
  }
  function tickStaff(state, dt) {
    for (const s of state.staff.roster) {
      if (s.status === 'break') {
        recoverStamina(state, s, dt * 5);
        if (s.stamina >= 45) s.status = 'idle';
        continue;
      }
      if (s.status !== 'working') recoverStamina(state, s, dt * .6);
      if (!staffOn(s, 'maker') || s.status === 'break') continue;
      let current = state.orders.find(o => o.staffId === s.id && o.status === 'making');
      if (!current) {
        const queued = state.orders.filter(o => o.status === 'queued')
          .sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || num(a.createdAt, 0) - num(b.createdAt, 0));
        for (const o of queued) {
          if (startStaffOrder(state, s, o)) { current = o; break; }
        }
      }
      if (!current) continue;
      current.makeRemaining -= dt;
      if (current.makeRemaining <= 0) {
        const r = completeStaffOrder(state, current, s);
        if (!r.ok) {
          // put it back into queue and let the next idle maker try later
          current.status = 'queued';
          current.staffId = null;
        }
      }
    }
  }

  // ---------------------------------------------------------------
  // packing / delivery / tick orders
  // ---------------------------------------------------------------
  function tickOrders(state, dt) {
    for (const o of state.orders) {
      if (o.status === 'queued' || o.status === 'making') {
        if (o.type === 'walkin') {
          // 耐心是游戏分钟；真实秒 tick 要乘时间倍率。
          o.patience -= dt * GMPS;
          if (o.patience <= 0) loseOrder(state, o, 'patience');
        }
      }
      if (o.type === 'delivery' && o.deadline && now(state) > o.deadline && ['queued', 'making', 'packing', 'ready', 'delivering'].includes(o.status)) {
        o.late = true;
        if (o.status === 'queued' && o.patience <= 0) loseOrder(state, o, 'late');
      }
      if (o.status === 'packing') {
        o.packRemaining -= dt;
        if (o.packRemaining <= 0) {
          o.packed = true;
          o.status = 'delivering';
          const packer = state.staff.roster.find(s => staffOn(s, 'packer'));
          if (packer) addStaffXp(state, packer, 'packer', num(STAFF_XP.packer, 8));
          assignDelivery(state, o);
        }
      }
      if (o.status === 'delivering') {
        o.deliveryRemaining -= dt;
        if (o.deliveryRemaining <= 0) completeDelivery(state, o);
      }
    }
  }
  function setPlatformRiderMode(state, id, mode) {
    if (!['blue', 'yellow'].includes(id)) return { ok: false, reason: '未知平台' };
    if (!['platform', 'self'].includes(mode)) return { ok: false, reason: '未知配送方式' };
    if (!state.platforms[id]) return { ok: false, reason: '平台不存在' };
    state.platforms[id].riderMode = mode;
    return { ok: true };
  }
  function assignDelivery(state, order) {
    const mode = order.platform && state.platforms[order.platform] ? state.platforms[order.platform].riderMode : 'platform';
    let rider = null;
    if (mode === 'self') {
      rider = state.staff.roster.find(s => staffOn(s, 'rider') && (s.status === 'idle' || s.status === 'working') && !state.orders.some(o => o.riderId === s.id && o.status === 'delivering'));
    }
    if (rider) {
      order.riderId = rider.id;
      order.riderMode = 'self';
      rider.status = 'working';
      const skill = staffSkill(rider, 'rider');
      order.deliveryRemaining = 20 / (0.75 + skill * .1) / equipmentEffects(state).deliverySpeed;
      order.riderName = rider.name;
    } else {
      order.riderId = 'platform';
      order.riderMode = 'platform';
      order.riderName = '平台骑手';
      order.riderFallback = mode === 'self';
      // 平台骑手：约 20–32 游戏分钟（10–16 真实秒）。
      order.deliveryRemaining = 10 + rand(state) * 6;
    }
  }
  function completeDelivery(state, order) {
    const p = order.platform ? state.platforms[order.platform] : null;
    const cfg = B.delivery || {};
    const platformFee = p ? order.price * (order.platform === 'blue' ? num(cfg.blueFee, .15) : num(cfg.yellowFee, .18)) : 0;
    const riderFee = order.riderId === 'platform' ? num(cfg.platformRiderFee, 3) : 0;
    const ratingBefore = p ? num(p.rating, 5) : 0;
    order.status = 'done';
    order.reviewAt = now(state);
    // reviewOrder() adds the drink price and tip. Here we only settle the
    // delivery fee and platform/rider costs, so the order is not paid twice.
    state.cash += order.deliveryFee - platformFee - riderFee;
    state.stats.platformFees += platformFee + riderFee;
    state.stats.deliveries++;
    if (order.late) state.stats.lateDeliveries++;
    if (p) {
      let r = num(p.rating, 5);
      if (order.late) r -= .22;
      if (order.errors.length) r -= .15;
      // 店长在岗时，平台评分每次成功配送向 5 分恢复得更多一点；
      // 「服务」细项同样影响恢复速度：服务好的店平台评分回升更快。
      const recover = clamp(
        .1 + managerEffects(state).platformRecover +
        num(REPUTATION_CFG.servicePlatformRecover, .1) * repPartOffset(state, 'service'),
        .05, .35
      );
      p.rating = clamp(r * (1 - recover) + 5 * recover, 1, 5);
    }
    const rider = state.staff.roster.find(s => s.id === order.riderId);
    if (rider) {
      rider.status = 'idle';
      drainStamina(state, rider, 1);
      addStaffXp(state, rider, 'rider', num(STAFF_XP.rider, 10));
    }
    emit({
      type: 'delivery_done', t: now(state),
      orderId: order.id, drinkId: order.drinkId, platform: order.platform || null,
      late: !!order.late,
      ratingDelta: p ? round2(num(p.rating, 5) - ratingBefore) : 0,
      riderId: order.riderId, riderName: order.riderName || '',
      errors: asArray(order.errors).slice()
    });
    if (p) {
      emitPlatformRating(
        state, order.platform, ratingBefore, p.rating,
        order.late ? 'late' : (asArray(order.errors).length ? 'error' : 'recover')
      );
    }
    reviewOrder(state, order);
  }

  // ---------------------------------------------------------------
  // manual serving
  // ---------------------------------------------------------------
  function serveManual(state, orderId, cup) {
    const order = state.orders.find(o => o.id === orderId);
    if (!order) return { ok: false, reason: '订单不存在' };
    if (!['queued', 'ready', 'making'].includes(order.status)) return { ok: false, reason: '订单已结束' };
    if (order.status === 'making' && order.staffId) return { ok: false, reason: '店员正在制作这杯' };
    if (!cup) return { ok: false, reason: '还没有做好的杯子' };
    const actual = {
      size: cup.size, sugar: num(cup.sugar, 7), ice: cup.ice,
      tea: cup.tea || null, milk: cup.milk || null, foam: cup.foam || null,
      fruit: cup.fruit || null, toppings: asArray(cup.toppings).filter(Boolean),
      syrup: normalSyrup(cup.syrup), extraTopping: cup.extraTopping || null,
      sequence: asArray(cup.sequence)
    };
    if (actual.extraTopping && !actual.toppings.includes(actual.extraTopping)) actual.toppings.push(actual.extraTopping);
    const check = canConsumeCup(state, actual);
    if (!check.ok) return { ok: false, reason: check.reason };
    const consumed = consumeCup(state, actual);
    if (!consumed.ok) return { ok: false, reason: consumed.reason };
    order.cup = actual;
    order.madeBy = 'player';
    const score = scoreCup(state, order, actual);
    order.errors = score.reasons.slice();
    order.quality = consumed.quality;
    const extra = serveExtrasCost(state, order.cup, order.type === 'delivery');
    state.cash -= extra;
    state.stats.serveCost += extra;
    if (order.type === 'delivery') {
      order.status = 'packing';
      order.packRemaining = 3;
      return { ok: true, order, pendingDelivery: true };
    }
    const review = reviewOrder(state, order);
    return { ok: true, order, review };
  }
  function discardCup(state, cup) {
    if (!cup) return { ok: false, reason: '没有杯子' };
    const c = canConsumeCup(state, cup);
    if (!c.ok) return { ok: false, reason: c.reason };
    consumeCup(state, cup);
    state.stats.wasteCups++;
    state.stats.serveCost += .6;
    state.cash -= .6;
    return { ok: true };
  }

  // ---------------------------------------------------------------
  // closing / settlement / days
  // ---------------------------------------------------------------
  function closeDay(state) {
    if (state.phase === 'closing' || state.phase === 'settle') return { ok: true, already: true };
    if (!['service', 'prep'].includes(state.phase)) return { ok: false, reason: '不在营业阶段' };
    state.phase = 'closing';
    state.clock.paused = true;
    // unfinished orders are lost / returned
    for (const o of state.orders) {
      if (!['done', 'lost'].includes(o.status)) loseOrder(state, o, 'closed');
    }
    expireBatches(state);
    const wages = payWages(state);
    const remaining = state.batches.reduce((s, b) => s + b.servings, 0);
    state.closing = {
      wasteChoice: null,
      wages,
      wageGross: num(state.closing.wageGross, wages),
      wageDiscount: num(state.closing.wageDiscount, 0),
      rent: locationRent(state),
      wasteCost: 0,
      leftovers: remaining,
      loans: 0,
      bankRepaid: 0,
      bankInterest: 0,
      bankOverdue: 0,
      branchIncome: 0,
      branchCost: 0,
      branchProfit: 0,
      branchRows: [],
      completedAt: now(state)
    };
    return { ok: true, closing: state.closing };
  }
  function wasteOptions(state) {
    const servings = state.batches.reduce((s, b) => s + b.servings, 0);
    // 店长在岗时，废料回收处理费也打折。
    const recycleBase = 8 + Math.ceil(servings * .4);
    const recycleCost = Math.round(recycleBase * (1 - managerEffects(state).wasteDiscount));
    return {
      recycle: { cost: recycleCost, baseCost: recycleBase, eco: 8, rep: 1, label: '分类回收' },
      discard: { cost: 0, baseCost: 0, eco: -6, rep: -1, label: '直接丢弃' },
      servings
    };
  }
  function chooseWaste(state, choice) {
    if (state.phase !== 'closing') return { ok: false, reason: '不在打烊阶段' };
    if (state.closing && state.closing.wasteChoice) return { ok: false, reason: '废料处理方式已经选过' };
    if (!['recycle', 'discard'].includes(choice)) return { ok: false, reason: '未知废料处理方式' };
    const opts = wasteOptions(state);
    const o = opts[choice];
    state.closing.wasteChoice = choice;
    state.closing.wasteCost = o.cost;
    state.cash -= o.cost;
    state.rep = clamp(state.rep + o.rep, 0, 100);
    state.closing.wasteEco = o.eco;
    return { ok: true, cost: o.cost };
  }
  function settleDay(state) {
    if (state.phase === 'settle') return { ok: false, reason: '已结算' };
    if (state.phase !== 'closing') {
      const c = closeDay(state);
      if (!c.ok) return c;
    }
    if (!state.closing.wasteChoice) chooseWaste(state, 'discard');
    const wages = num(state.closing.wages, 0);
    const rent = num(state.closing.rent, RENT);
    state.cash -= wages + rent;
    state.stats.wages = wages;
    // 分店由店长按日经营，先结算当天分店净利，再处理银行与应急借款。
    const branchSettle = settleBranches(state);
    state.closing.branchIncome = branchSettle.income;
    state.closing.branchCost = branchSettle.cost;
    state.closing.branchProfit = branchSettle.profit;
    state.closing.branchRows = branchSettle.rows;
    // Bank loans due today are debited before emergency financing; if cash is
    // short, they roll over with a penalty instead of silently disappearing.
    const bankSettle = settleBankLoans(state);
    state.closing.bankRepaid = bankSettle.repaid;
    state.closing.bankOverdue = bankSettle.overdue;
    // 提前还款时已记入 stats.bankInterest；到期扣款这里再补上当日利息。
    state.closing.bankInterest = num(state.stats.bankInterest, 0) + bankSettle.interest;
    // manager experience: one settlement per day.
    state.staff.roster.filter(s => staffOn(s, 'manager')).forEach(s => addStaffXp(state, s, 'manager', num(STAFF_XP.manager, 5)));
    // 应急借款：默认按缺口一直借到现金转正（MAX_LOANS=0）；保留可配置上限。
    let loans = 0;
    if (state.cash < 0) {
      const needed = Math.max(0, Math.ceil(-state.cash / LOAN_AMOUNT));
      const allowed = MAX_LOANS > 0 ? Math.min(needed, MAX_LOANS) : needed;
      // 防止 NaN/Infinity 把日结拖死；正常财务状态远达不到这个量级。
      loans = Math.min(allowed, 1000000);
      state.cash += loans * LOAN_AMOUNT;
      state.debt += loans * LOAN_AMOUNT * (1 + LOAN_INTEREST);
    }
    state.closing.loans = loans;
    const revenue = state.stats.revenue;
    const tips = state.stats.tips;
    const prepCost = state.stats.prepCost;
    const serveCost = state.stats.serveCost;
    const campaignCost = num(state.stats.campaignCost, 0);
    const platformFees = state.stats.platformFees;
    const wasteCost = state.closing.wasteCost;
    const bankInterest = num(state.closing.bankInterest, 0);
    const income = revenue + tips;
    const variableCosts = prepCost + serveCost + campaignCost + platformFees;
    const grossProfit = income - variableCosts;
    const fixedCosts = wages + rent + wasteCost + bankInterest;
    const costs = variableCosts + fixedCosts;
    const profit = income - costs;
    const branchProfit = num(branchSettle.profit, 0);
    const totalProfit = profit + branchProfit;
    const grossMargin = income > 0 ? grossProfit / income : 0;
    // 单品销量与估算毛利：售价按实收，成本按配方成本估算（不含外卖包装）。
    const drinkSales = Object.keys(state.stats.byDrink || {}).map(id => {
      const cups = num(state.stats.byDrink[id], 0);
      if (!cups || !drinkDef(id)) return null;
      const entry = menuEntry(state, id);
      const fallback = cups * num(entry && entry.price, drinkDef(id).price);
      const drinkRevenue = num((state.stats.byDrinkRevenue || {})[id], 0) || fallback;
      const cost = cups * drinkCost(id, false);
      return {
        drinkId: id, cups, revenue: Math.round(drinkRevenue), cost: Math.round(cost),
        gross: Math.round(drinkRevenue - cost),
        marginPct: drinkRevenue > 0 ? (drinkRevenue - cost) / drinkRevenue : 0
      };
    }).filter(Boolean).sort((a, b) => b.gross - a.gross);
    const summary = {
      day: state.day, revenue, tips, costs, profit: totalProfit,
      storeProfit: profit,
      income, variableCosts, grossProfit, grossMargin, fixedCosts,
      branchIncome: num(branchSettle.income, 0), branchCost: num(branchSettle.cost, 0),
      branchProfit, branches: branchSettle.rows,
      totalIncome: income + num(branchSettle.income, 0), totalCosts: costs + num(branchSettle.cost, 0),
      wages, wageGross: num(state.closing.wageGross, wages), wageDiscount: num(state.closing.wageDiscount, 0),
      rent, wasteCost,
      prepCost, serveCost, campaignCost, platformFees, bankInterest,
      served: state.stats.served, lost: state.stats.lost, cancelled: num(state.stats.cancelled, 0),
      drinkSales,
      stockoutLost: num(state.stats.stockoutLost, 0),
      stockoutRevenue: num(state.stats.stockoutRevenue, 0),
      stockoutByDrink: state.stats.stockoutByDrink || {},
      expiredBatches: num(state.stats.expiredBatches, 0),
      expiredServings: num(state.stats.expiredServings, 0),
      bankRepaid: bankSettle.repaid,
      bankOverdue: bankSettle.overdue,
      bankDebt: bankOutstanding(state),
      reviews: state.stats.reviews.slice(0, 8), rep: state.rep,
      stars: starsForRep(state.rep), loans, debt: state.debt,
      wasteChoice: state.closing.wasteChoice,
      leftovers: state.closing.leftovers
    };
    state.totals.served += state.stats.served;
    state.totals.revenue += revenue + state.stats.tips;
    state.totals.profit += totalProfit;
    state.totals.losses += state.stats.lost;
    state.totals.days++;
    // 每日汇总历史：无尽模式下用来看趋势（评级也用累计值，不依赖单日）。
    state.dayHistory = pushDayHistory(state, {
      day: state.day,
      revenue: round2(revenue + tips),
      profit: round2(totalProfit),
      served: state.stats.served,
      lost: state.stats.lost,
      rep: round2(state.rep),
      cash: round2(state.cash),
      debt: round2(num(state.debt, 0) + num(bankOutstanding(state), 0)),
      grade: grade(state),
      weatherId: state.weatherId || null,
      eventId: state.eventId || null
    });
    state.phase = 'settle';
    state.lastSummary = summary;
    state.stats.summary = summary;
    return { ok: true, summary };
  }
  function nextDay(state) {
    if (state.phase !== 'settle' && state.phase !== 'ending') return { ok: false, reason: '请先完成日结' };
    // 不再有「第 15 天强制结业」：结业只能由玩家在准备阶段主动调用 retire()。
    state.day++;
    state.phase = 'prep';
    state.clock = { minute: PREP_START, paused: false };
    state.batches = [];
    state.prepTasks = [];
    state.orders = [];
    state.service = { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0, planStats: null };
    state.closing = { wasteChoice: null, wages: 0, wageGross: 0, wageDiscount: 0, rent: RENT, wasteCost: 0, leftovers: 0, loans: 0, bankRepaid: 0, bankInterest: 0, bankOverdue: 0, branchIncome: 0, branchCost: 0, branchProfit: 0, branchRows: [] };
    state.stats = {
      served: 0, lost: 0, cancelled: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
      reviews: [], totalWait: 0, byDrink: {}, byDrinkRevenue: {}, deliveries: 0, lateDeliveries: 0,
      wasteCups: 0, prepCost: 0, serveCost: 0, campaignCost: 0, bankInterest: 0, wages: 0, platformFees: 0,
      orders: 0, walkinOrders: 0, deliveryOrders: 0, campaignOrders: 0,
      stockoutLost: 0, stockoutRevenue: 0, stockoutByDrink: {},
      expiredBatches: 0, expiredServings: 0,
      history: state.stats.history || []
    };
    state.campaigns.forEach(c => c.daysLeft--);
    state.campaigns = state.campaigns.filter(c => c.daysLeft > 0 && c.remaining > 0);
    // 清理过期的新品上架记录，避免存档越攒越大。
    const newDrinkDay = state.research.newDrinkDay || {};
    for (const id of Object.keys(newDrinkDay)) {
      if (state.day - num(newDrinkDay[id], 0) > NOVELTY_DAYS + 2) delete newDrinkDay[id];
    }
    state.staff.roster.forEach(s => { s.stamina = 100; s.status = s.station === 'none' ? 'idle' : 'idle'; });
    state.staff.roster = state.staff.roster.filter(s => !s.temporary);
    state.staff.lastRefreshDay = 0;
    state.staff.paidRefreshes = 0;
    state.staff.candidates = [];
    state.rep = clamp(state.rep, 0, 100);
    // 每日自然衰减：没人维护的口碑会慢慢掉；四个细项同步衰减，避免它们被锁死在 100。
    const repDecay = Math.max(0, num(REVIEW_CFG.repDecayPerDay, .4));
    state.rep = clamp(state.rep - repDecay, 0, 100);
    if (state.repParts && typeof state.repParts === 'object') {
      for (const k of ['taste', 'speed', 'service', 'value']) {
        state.repParts[k] = clamp(num(state.repParts[k], 60) - repDecay, 0, 100);
      }
    }
    const w = pickWeather(state);
    state.weatherId = w.id;
    const pool = state.day <= 3 ? EVENTS.filter(e => num(e.demandAdd, 0) >= 0) : EVENTS;
    state.eventId = (pool.length && rand(state) < .28) ? pick(state, pool).id : null;
    refreshCandidates(state);
    return { ok: true };
  }
  // 评级「规模项」的日目标倍率：只看客流基数随天数增长的部分（不含口碑/天气/活动），
  // 这样同一套经营水平在第 15 天和第 60 天应该拿到同一个评级，而不是被时间推着升级。
  function gradeDayScale(state, cfg) {
    const dem = B.demand || {};
    const base0 = Math.max(1, num(dem.walkinBase, 19) + num(dem.walkinPerDay, 2.1) * num(cfg && cfg.dayScaleFrom, 15));
    const baseNow = Math.max(1, num(dem.walkinBase, 19) + num(dem.walkinPerDay, 2.1) * Math.max(1, num(state && state.day, 1)));
    // 指数 < 1：目标随客流增长，但慢于客流。
    // 完全 1:1 会让 30 天以后谁都拿不到 S（每单毛利被工资和废料摊薄，利润涨不过客流）；
    // 完全不缩放又会让第 30 天躺平自动升 S。0.75 是两者之间：
    // 15 天基线 A、强玩法 S；30 天仍可拿 S；60 天只有真正把规模和效率都做起来才行。
    return Math.max(1, Math.pow(baseNow / base0, num(cfg && cfg.dayScaleExp, .75)));
  }
  // 评级打分明细：全部用 totals 累计值（无尽模式下天数不固定，单日数字没有可比性）。
  // 返回 { score, parts, grade, capped, ... }，UI 可以直接展示「哪一项拖了后腿」。
  function gradeScore(state) {
    const cfg = B.grade || {};
    const totals = (state && state.totals) || {};
    const stars = starsForRep(state.rep);
    const revenue = Math.max(0, num(totals.revenue, 0));
    const profit = num(totals.profit, 0);
    const served = Math.max(0, num(totals.served, 0));
    const losses = Math.max(0, num(totals.losses, 0));
    const days = Math.max(1, num(totals.days, 0));
    const debt = Math.max(0, num(state.debt, 0)) + Math.max(0, num(bankOutstanding(state), 0));
    const netWorth = num(state.cash, 0) - debt;
    const margin = revenue > 0 ? profit / revenue : 0;
    const lossRate = served + losses > 0 ? losses / (served + losses) : 0;
    const dailyProfit = profit / days;
    // 只把已开通的平台计入评级；没开平台不应因为默认 5 分而白拿加分。
    const enabledPlatforms = [state.platforms.blue, state.platforms.yellow].filter(p => p && p.enabled);
    const platform = enabledPlatforms.length
      ? enabledPlatforms.reduce((sum, p) => sum + num(p.rating, 5), 0) / enabledPlatforms.length
      : 3;
    // 规模项的日目标按「当天客流规模 ÷ 基准日客流规模」等比放大。
    // 否则取消 15 天上限后，营收随天数线性增长，评级会自己通胀（第 30 天躺平也能 S）。
    const profitTarget = Math.max(1, num(cfg.dailyProfitTarget, 1300) * gradeDayScale(state, cfg));
    const parts = {
      stars: round2(stars * num(cfg.starWeight, 3)),
      rep: round2(clamp(num(state.rep, 60) / 100, 0, 1) * num(cfg.repWeight, 3)),
      margin: round2(clamp(margin / Math.max(.01, num(cfg.marginTarget, .6)), -1, 1) * num(cfg.marginWeight, 8)),
      loss: round2(clamp(1 - lossRate / Math.max(.01, num(cfg.lossTarget, .15)), -1, 1) * num(cfg.lossWeight, 10)),
      scale: round2(clamp(dailyProfit / profitTarget, -1, 1) * num(cfg.dailyProfitWeight, 53)),
      platform: round2(enabledPlatforms.length ? clamp((platform - 3) * num(cfg.platformWeight, 3), -2 * num(cfg.platformWeight, 3), 2 * num(cfg.platformWeight, 3)) : 0),
      netWorth: round2(clamp(netWorth / Math.max(1, num(cfg.netWorthTarget, 3000)), -1, 1) * num(cfg.netWorthWeight, 5)),
      debt: debt > 0 ? -round2(num(cfg.debtPenalty, 15)) : 0
    };
    const score = round2(Object.keys(parts).reduce((s, k) => s + parts[k], 0));
    // 硬性上限：累计净利 ≤ 0（亏钱）或背着未还债务时，最高只能拿 A。
    const capped = profit <= 0 || debt > 0;
    let letter = score >= num(cfg.sMin, 84) ? 'S'
      : score >= num(cfg.aMin, 75) ? 'A'
      : score >= num(cfg.bMin, 52) ? 'B' : 'C';
    if (capped && letter === 'S') letter = 'A';
    return {
      score, parts, grade: letter, capped, stars,
      margin: round2(margin), lossRate: round2(lossRate), dailyProfit: round2(dailyProfit),
      debt: round2(debt), days: num(totals.days, 0)
    };
  }
  function grade(state) {
    return gradeScore(state).grade;
  }
  // 每日汇总历史：只保留最近 MAX_DAY_HISTORY 天，避免无尽模式下存档无限膨胀。
  const MAX_DAY_HISTORY = 120;
  function pushDayHistory(state, entry) {
    const list = Array.isArray(state.dayHistory) ? state.dayHistory.slice() : [];
    list.push(entry);
    return list.slice(-MAX_DAY_HISTORY);
  }
  // 玩家主动结业：只能在准备阶段触发（营业中/日结中不能反悔）。
  // 结业后 phase='ending'，仍可用 nextDay() 继续无尽经营。
  function retire(state) {
    if (!state) return { ok: false, reason: '没有存档' };
    if (state.phase !== 'prep') return { ok: false, reason: '只能在准备阶段结业' };
    state.phase = 'ending';
    state.flags = state.flags || {};
    state.flags.endingSeen = true;
    const g = gradeScore(state);
    return { ok: true, grade: g.grade, day: state.day, score: g.score, parts: g.parts };
  }

  // ---------------------------------------------------------------
  // tick
  // ---------------------------------------------------------------
  function tick(state, dt) {
    const events = [];
    if (!state || state.clock?.paused) return { events };
    // 事件只在 tick 期间收集：sink 为 null 时 emit() 是空操作，tick 之外的调用
    // （玩家手动出杯 / 主动退单 / 测试直接调 API）不会往这里塞东西。
    const prevSink = eventSink;
    eventSink = events;
    try {
      if (state.phase === 'prep') {
        const readyBefore = readyTaskIds(state);
        state.clock.minute += num(dt, 0) * GMPS;
        emitPrepReady(state, readyBefore);
        expireBatches(state);
        tickPrepStaff(state);
        if (state.clock.minute >= CLOSE_MIN) {
          const c = closeDay(state);
          events.push({ type: 'phase', phase: 'closing' });
          if (!c.ok) events.push({ type: 'toast', message: c.reason });
        }
        return { events };
      }
      if (state.phase !== 'service') return { events };
      const readyBefore = readyTaskIds(state);
      state.clock.minute += num(dt, 0) * GMPS;
      emitPrepReady(state, readyBefore);
      state.service.elapsed += dt;
      expireBatches(state);
      tickPrepStaff(state);
      spawnPlanOrders(state);
      tickOrders(state, dt);
      tickStaff(state, dt);
      // staff drain/rest：上班就会累，忙碌的店员体力持续下降，闲着才恢复。
      for (const s of state.staff.roster) {
        if (s.status === 'working') drainStamina(state, s, dt * .055);
        if (s.status === 'idle') recoverStamina(state, s, dt * .6);
      }
      // delivery staff can only be freed by tickOrders; no extra.
      for (const o of state.orders) {
        if (o.status === 'queued' && o.type === 'delivery' && o.deadline && now(state) > o.deadline + 20) loseOrder(state, o, 'late');
      }
      // 缺料等待是持续状态，只在「刚变成缺料」时发一次事件。
      scanStockouts(state);
      // 20:00 起不再接单，进入「收尾」：把已经在做/排队的单做完再打烊。
      // 只有队列清空，或收尾超过 closeGraceMin，才真正进入打烊结算。
      const live = state.orders.filter(o => !['done', 'lost'].includes(o.status)).length;
      if (state.clock.minute >= CLOSE_MIN && (live === 0 || state.clock.minute >= CLOSE_MIN + CLOSE_GRACE_MIN)) {
        const c = closeDay(state);
        events.push({ type: 'phase', phase: 'closing' });
        if (!c.ok) events.push({ type: 'toast', message: c.reason });
      }
      return { events };
    } finally {
      eventSink = prevSink;
    }
  }

  // ---------------------------------------------------------------
  // save
  // ---------------------------------------------------------------
  // 旧存档没有 planStats 时，从 service.plan 反推一份，保证营业页能显示实际目标。
  function normalizePlanStats(raw, plan) {
    const list = Array.isArray(plan) ? plan : [];
    const fallback = {
      variance: 0,
      factor: 1,
      walkins: list.length,
      walkinOrders: list.filter(p => p && p.type !== 'delivery' && !p.groupbuy).length,
      platformOrders: {
        blue: list.filter(p => p && p.type === 'delivery' && p.platform === 'blue').length,
        yellow: list.filter(p => p && p.type === 'delivery' && p.platform === 'yellow').length
      },
      deliveryOrders: list.filter(p => p && p.type === 'delivery').length,
      groupBuyOrders: list.filter(p => p && p.groupbuy).length,
      total: list.length
    };
    if (!raw || typeof raw !== 'object') return list.length ? fallback : null;
    const platforms = raw.platformOrders && typeof raw.platformOrders === 'object' ? raw.platformOrders : {};
    return {
      variance: clamp(num(raw.variance, fallback.variance), 0, .6),
      factor: clamp(num(raw.factor, fallback.factor), .4, 1.6),
      walkins: Math.max(0, Math.round(num(raw.walkins, fallback.walkins))),
      walkinOrders: Math.max(0, Math.round(num(raw.walkinOrders, fallback.walkinOrders))),
      platformOrders: {
        blue: Math.max(0, Math.round(num(platforms.blue, fallback.platformOrders.blue))),
        yellow: Math.max(0, Math.round(num(platforms.yellow, fallback.platformOrders.yellow)))
      },
      deliveryOrders: Math.max(0, Math.round(num(raw.deliveryOrders, fallback.deliveryOrders))),
      groupBuyOrders: Math.max(0, Math.round(num(raw.groupBuyOrders, fallback.groupBuyOrders))),
      total: Math.max(0, Math.round(num(raw.total, fallback.total)))
    };
  }
  function sanitize(raw) {
    try {
      if (typeof raw === 'string') raw = JSON.parse(raw);
      if (!raw || typeof raw !== 'object') return null;
      if (num(raw.v, 0) !== 2) return null;
      const s = raw;
      s.day = clamp(Math.round(num(s.day, 1)), 1, MAX_DAY);
      s.shopName = typeof s.shopName === 'string' && s.shopName.trim() ? s.shopName.trim().slice(0, 12) : ((D.INITIAL && D.INITIAL.shopName) || '半糖日常');
      s.locationId = LOC[s.locationId] ? s.locationId : ((LOCATIONS[0] && LOCATIONS[0].id) || 'alley');
      s.chain = s.chain && typeof s.chain === 'object' ? s.chain : { branches: [], max: 2, nextId: 1 };
      s.chain.max = clamp(Math.round(num(s.chain.max, 2)), 0, 2);
      s.chain.branches = Array.isArray(s.chain.branches) ? s.chain.branches.slice(0, s.chain.max).filter(b => b && LOC[b.locationId]).map(b => ({
        id: String(b.id || 'branch'),
        name: String(b.name || ((LOC[b.locationId].name) + '分店')).slice(0, 20),
        locationId: b.locationId,
        manager: {
          id: String((b.manager && b.manager.id) || ''),
          name: String((b.manager && b.manager.name) || '店长').slice(0, 8),
          skill: clamp(Math.round(num(b.manager && b.manager.skill, 3)), 1, 5),
          wage: Math.max(0, num(b.manager && b.manager.wage, 300))
        },
        staffCount: clamp(Math.round(num(b.staffCount, 2)), 1, 6),
        staffWage: Math.max(0, num(b.staffWage, 160)),
        menuCount: clamp(Math.round(num(b.menuCount, 6)), 1, 30),
        avgPrice: Math.max(1, num(b.avgPrice, 20)),
        openedDay: clamp(Math.round(num(b.openedDay, s.day)), 1, MAX_DAY),
        lastProfit: num(b.lastProfit, 0)
      })) : [];
      s.chain.nextId = Math.max(1, Math.round(num(s.chain.nextId, 1)));
      s.cash = Math.max(-99999, num(s.cash, START_CASH));
      s.debt = Math.max(0, num(s.debt, 0));
      s.rep = clamp(num(s.rep, 60), 0, 100);
      s.repParts = s.repParts && typeof s.repParts === 'object' ? s.repParts : { taste: s.rep, speed: s.rep, service: s.rep, value: s.rep };
      for (const k of ['taste', 'speed', 'service', 'value']) s.repParts[k] = clamp(num(s.repParts[k], s.rep), 0, 100);
      s.clock = s.clock || { minute: PREP_START, paused: false };
      s.clock.minute = clamp(num(s.clock.minute, PREP_START), 0, 2400);
      s.clock.paused = !!s.clock.paused;
      s.research = s.research || {};
      s.research.nodes = Array.isArray(s.research.nodes) ? s.research.nodes.filter(id => nodeDef(id)) : [];
      s.research.ingredients = Array.isArray(s.research.ingredients) ? s.research.ingredients.filter(id => ing(id)) : starterIngredients();
      s.research.drinks = Array.isArray(s.research.drinks) ? s.research.drinks.filter(id => drinkDef(id)) : starterDrinks();
      s.research.newDrinkDay = s.research.newDrinkDay && typeof s.research.newDrinkDay === 'object' ? s.research.newDrinkDay : {};
      for (const id of Object.keys(s.research.newDrinkDay)) {
        if (!drinkDef(id) || !s.research.drinks.includes(id)) delete s.research.newDrinkDay[id];
        else s.research.newDrinkDay[id] = clamp(num(s.research.newDrinkDay[id], s.day), 1, MAX_DAY);
      }
      s.research.equipment = s.research.equipment || {};
      for (const line of ['brew','pearl','foam','sealer','fridge','station','bag']) s.research.equipment[line] = clamp(num(s.research.equipment[line], 0), 0, 3);
      s.research.env = s.research.env || {};
      for (const def of ENVIRONMENT) s.research.env[def.id] = clamp(num(s.research.env[def.id], 0), 0, ENV_MAX_LEVEL);
      s.batches = Array.isArray(s.batches) ? s.batches.filter(b => b && ing(b.ingredientId)).map(b => ({
        id: String(b.id || 'b'), ingredientId: b.ingredientId, servings: Math.max(0, num(b.servings, 0)),
        quality: clamp(num(b.quality, 100), 0, 100), readyAt: num(b.readyAt, 0), expiresAt: num(b.expiresAt, 0), station: b.station || null
      })) : [];
      s.prepTasks = Array.isArray(s.prepTasks) ? s.prepTasks.filter(t => t && ing(t.ingredientId)).slice(0, 12) : [];
      s.menu = Array.isArray(s.menu) ? s.menu.filter(m => m && drinkDef(m.drinkId)).map(m => ({ drinkId: m.drinkId, price: Math.max(1, num(m.price, 20)), deliveryPrice: Math.max(1, num(m.deliveryPrice, num(m.price, 20) + 2)), active: m.active !== false })) : [];
      if (!s.menu.length) s.menu = starterDrinks().map(id => ({ drinkId: id, price: DRINK[id].price, deliveryPrice: DRINK[id].price + 2, active: true }));
      s.campaigns = Array.isArray(s.campaigns) ? s.campaigns.slice(0, 4) : [];
      s.staff = s.staff || { roster: [], candidates: [], max: 6, lastRefreshDay: 0, paidRefreshes: 0 };
      s.staff.paidRefreshes = Math.max(0, Math.round(num(s.staff.paidRefreshes, 0)));
      s.staff.roster = Array.isArray(s.staff.roster) ? s.staff.roster.slice(0, 12) : [];
      s.staff.candidates = Array.isArray(s.staff.candidates) ? s.staff.candidates.slice(0, 5) : [];
      s.staff.max = clamp(num(s.staff.max, 6), 1, 12);
      s.staff.roster = s.staff.roster.filter(x => x && x.id && x.role).map(x => {
        const skills = {};
        for (const role of STAFF_STATIONS) {
          skills[role] = x.skills && Number.isFinite(Number(x.skills[role]))
            ? clamp(Math.round(Number(x.skills[role])), 1, 5)
            : (x.role === role ? clamp(Math.round(num(x.accuracy, num(x.speed, 3))), 1, 5) : 1);
        }
        const stations = Array.isArray(x.stations)
          ? x.stations.filter(id => STAFF_STATIONS.includes(id))
          : (x.station && x.station !== 'none' && STAFF_STATIONS.includes(x.station) ? [x.station] : []);
        return {
          ...x,
          skills,
          xp: Object.assign({ prep:0, maker:0, packer:0, rider:0, manager:0 }, x.xp || {}),
          stations,
          speed: clamp(num(x.speed, skills.maker), 1, 5),
          accuracy: clamp(num(x.accuracy, skills.maker), 1, 5),
          wage: Math.max(0, num(x.wage, 120)),
          stamina: clamp(num(x.stamina, 100), 0, 100),
          station: stations.length ? stations[stations.length - 1] : 'none',
          status: ['idle', 'working', 'break'].includes(x.status) ? x.status : 'idle',
          temporary: !!x.temporary,
          hiredDay: clamp(num(x.hiredDay, s.day), 1, MAX_DAY),
          expiresDay: clamp(num(x.expiresDay, x.hiredDay || s.day), 1, MAX_DAY)
        };
      }).filter(x => !x.temporary || x.hiredDay === s.day);
      s.platforms = s.platforms || {};
      for (const id of ['blue','yellow']) {
        s.platforms[id] = s.platforms[id] || { enabled: false, rating: 5 };
        s.platforms[id].enabled = !!s.platforms[id].enabled;
        s.platforms[id].rating = clamp(num(s.platforms[id].rating, 5), 1, 5);
        s.platforms[id].riderMode = ['platform', 'self'].includes(s.platforms[id].riderMode) ? s.platforms[id].riderMode : 'platform';
      }
      s.bank = s.bank && typeof s.bank === 'object' ? s.bank : { loans: [], nextId: 1 };
      s.bank.loans = Array.isArray(s.bank.loans) ? s.bank.loans.filter(x => x && x.id).slice(0, 8).map(x => ({
        id: String(x.id), offerId: String(x.offerId || ''), name: String(x.name || '银行贷款'),
        amount: Math.max(0, num(x.amount, 0)), total: Math.max(0, num(x.total, 0)),
        rate: Math.max(0, num(x.rate, 0)), termDays: Math.max(1, num(x.termDays, 7)),
        startDay: clamp(num(x.startDay, s.day), 1, MAX_DAY), dueDay: clamp(num(x.dueDay, s.day + 7), 1, MAX_DAY),
        overdue: !!x.overdue
      })) : [];
      s.bank.nextId = Math.max(1, num(s.bank.nextId, 1));
      s.weatherId = (WEATHERS.find(w => w.id === s.weatherId) ? s.weatherId : (WEATHERS[0]?.id || 'sunny'));
      s.eventId = EVENTS.find(e => e.id === s.eventId) ? s.eventId : null;
      s.flags = Object.assign({ tutorialDone:false, endingSeen:false, staffHiring:false, staffCap1:false, staffCap2:false, platformBlue:false, platformYellow:false }, s.flags || {});
      s.totals = Object.assign({ served:0, revenue:0, profit:0, losses:0, days:0 }, s.totals || {});
      // 每日汇总历史：旧档没有这个字段时给空数组。
      s.dayHistory = Array.isArray(s.dayHistory)
        ? s.dayHistory.filter(e => e && typeof e === 'object').slice(-MAX_DAY_HISTORY).map(e => ({
          day: clamp(Math.round(num(e.day, s.day)), 1, MAX_DAY),
          revenue: round2(num(e.revenue, 0)),
          profit: round2(num(e.profit, 0)),
          served: Math.max(0, Math.round(num(e.served, 0))),
          lost: Math.max(0, Math.round(num(e.lost, 0))),
          rep: clamp(num(e.rep, 60), 0, 100),
          cash: round2(num(e.cash, 0)),
          debt: Math.max(0, round2(num(e.debt, 0))),
          grade: ['S', 'A', 'B', 'C'].includes(e.grade) ? e.grade : 'C',
          weatherId: WEATHERS.find(w => w.id === e.weatherId) ? e.weatherId : null,
          eventId: EVENTS.find(ev => ev.id === e.eventId) ? e.eventId : null
        }))
        : [];
      s.settings = Object.assign({ sound:true, motion:true, speed:1 }, s.settings || {});
      s.settings.speed = [1, 2, 4].includes(Number(s.settings.speed)) ? Number(s.settings.speed) : 1;
      s.rngCursor = Math.max(0, num(s.rngCursor, 0));
      s.lastSummary = s.lastSummary && typeof s.lastSummary === 'object' ? s.lastSummary : null;
      s.phase = ['prep','service','closing','settle','ending'].includes(s.phase) ? s.phase : 'prep';
      s.orders = Array.isArray(s.orders) ? s.orders.slice(0, MAX_PLAN + 60).filter(o => o && o.id) : [];
      s.nextOrderId = Math.max(1, num(s.nextOrderId, 1));
      s.service = s.service || { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0, planStats: null };
      s.service.plan = Array.isArray(s.service.plan) ? s.service.plan.slice(0, MAX_PLAN) : [];
      s.service.planIndex = Math.max(0, Math.min(s.service.plan.length, num(s.service.planIndex, 0)));
      s.service.planStats = normalizePlanStats(s.service.planStats, s.service.plan);
      s.service.paused = false;
      s.orders.forEach(o => { o.priority = !!o.priority; });
      const sd = {
        served:0, lost:0, cancelled:0, revenue:0, tips:0, perfect:0, good:0, bad:0,
        reviews:[], totalWait:0, byDrink:{}, byDrinkRevenue:{}, deliveries:0, lateDeliveries:0,
        wasteCups:0, prepCost:0, serveCost:0, campaignCost:0, bankInterest:0, wages:0, platformFees:0,
        orders:0, walkinOrders:0, deliveryOrders:0, campaignOrders:0,
        stockoutLost:0, stockoutRevenue:0, stockoutByDrink:{}, expiredBatches:0, expiredServings:0, history:[]
      };
      s.stats = Object.assign(sd, s.stats || {});
      if (!s.stats.stockoutByDrink || typeof s.stats.stockoutByDrink !== 'object') s.stats.stockoutByDrink = {};
      if (!s.stats.byDrinkRevenue || typeof s.stats.byDrinkRevenue !== 'object') s.stats.byDrinkRevenue = {};
      s.stats.stockoutLost = Math.max(0, num(s.stats.stockoutLost, 0));
      s.stats.expiredBatches = Math.max(0, Math.round(num(s.stats.expiredBatches, 0)));
      s.stats.expiredServings = Math.max(0, Math.round(num(s.stats.expiredServings, 0)));
      s.stats.stockoutRevenue = Math.max(0, num(s.stats.stockoutRevenue, 0));
      s.stats.cancelled = Math.max(0, Math.round(num(s.stats.cancelled, 0)));
      s.stats.bankInterest = Math.max(0, num(s.stats.bankInterest, 0));
      s.closing = Object.assign({ wasteChoice:null, wages:0, wageGross:0, wageDiscount:0, rent:RENT, wasteCost:0, leftovers:0, loans:0, bankRepaid:0, bankInterest:0, bankOverdue:0, branchIncome:0, branchCost:0, branchProfit:0, branchRows:[] }, s.closing || {});
      if (!Array.isArray(s.stats.reviews)) s.stats.reviews = [];
      s.stats.reviews = s.stats.reviews.slice(0, 60);
      s.stats.history = Array.isArray(s.stats.history) ? s.stats.history.slice(-100) : [];
      if (s.phase === 'service') s.clock.paused = true;
      return s;
    } catch (e) {
      return null;
    }
  }
  function serialize(state) { return JSON.stringify(state); }
  function save(state) {
    const text = serialize(state);
    if (typeof localStorage !== 'undefined') localStorage.setItem(SAVE_KEY, text);
    return text;
  }
  function load() {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return sanitize(raw);
    } catch (e) { return null; }
  }

  return {
    newGame, tick, forecast, openShop, closeDay, settleDay, nextDay, grade, gradeScore, retire,
    refreshCandidates, refreshCandidatesPaid, candidateRefreshCost, hireStaff, hireTempStaff, fireStaff, assignStaff, toggleStaffStation, payWages, staffWageFor, tempWageFor,
    setShopName, bankLoanOptions, takeBankLoan, repayBankLoan, bankOutstanding, setPlatformRiderMode,
    staffSkillProgress, addStaffXp,
    startPrepTask, collectPrepTask, availableServings, consumeCup, canConsumeCup, expireBatches, managerEffects,
    prepTaskProgress, prepTaskStatus, prepStationFor, stationCapacity,
    setPrice, toggleMenuDrink, addCampaign, removeCampaign,
    serveManual, discardCup, reviewOrder, scoreCup, targetForDrink, cupFromTarget,
    setOrderPriority, cancelOrder,
    demandVariance, drinkAffinity, prepBatchCost, distributePlanTimes, currentDemandWindow,
    canBuyResearch, buyResearch, canUpgradeEquipment, upgradeEquipment,
    equipmentEffects, stationCapacity, setPlatform: function (state, id, enabled) {
      if (!['blue','yellow'].includes(id)) return { ok: false, reason: '未知平台' };
      if (enabled && id === 'blue' && !state.flags.platformBlue) return { ok: false, reason: '需要研发「小蓝外卖」' };
      if (enabled && id === 'yellow' && !state.flags.platformYellow) return { ok: false, reason: '需要研发「小黄外卖」' };
      state.platforms[id].enabled = !!enabled;
      return { ok: true };
    },
    platformRating: function (state, id) { return state.platforms[id] ? state.platforms[id].rating : 0; },
    isDrinkMakeable, activeMenu, menuEntry, unlockedDrink, unlockedIngredient,
    noveltyDrinks, menuBreadth: menuBreadthMult, noveltyTraffic: noveltyTrafficMult,
    envEffects, envLevel, priceImpact, cupWorkload,
    locationOf, locationDef, locationRent, relocationOptions, canRelocate, relocateShop,
    branchManagerCandidates, branchForecast, canOpenBranch, openBranch, settleBranches,
    foodCost, drinkCost, starsForRep, weather: function (state) { return weather(state); },
    event: function (state) { return eventObj(state); }, isWeekend,
    wasteOptions, chooseWaste,
    sanitize, serialize, save, load, SAVE_KEY,
    _debug: { rand, RENT, GMPS, CLOSE_MIN, LAST_ORDER_MIN, CLOSE_GRACE_MIN, makeSeconds, scoreCup, waitRatio: waitedRatio, campaignTraffic, distributePlanTimes, rollDayDemand, DEMAND_CURVE, MAX_PRIORITY, MAX_PLAN }
  };
});
