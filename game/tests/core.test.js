const test = require('node:test');
const assert = require('node:assert/strict');
const Data = require('../js/data.js');
const C = require('../js/core.js');

function prepAll(state) {
  const ids = ['four', 'jasmine', 'dahongpao', 'cheese', 'blackpearl', 'grape', 'strawberry'];
  for (const id of ids) {
    const station = C.prepStationFor(id);
    if (!station) continue;
    const r = C.startPrepTask(state, { station, ingredientId: id, batches: 2 });
    assert.equal(r.ok, true, 'prep ' + id + ': ' + r.reason);
    state.clock.minute = r.task.readyAt;
    const c = C.collectPrepTask(state, r.task.id);
    assert.equal(c.ok, true, 'collect ' + id);
  }
}

function openAndRun(state, onOrder) {
  const opened = C.openShop(state);
  assert.equal(opened.ok, true, opened.reason);
  let guard = 0;
  while (state.phase === 'service' && guard++ < 4000) {
    C.tick(state, .1);
    if (onOrder) onOrder(state);
  }
  assert.notEqual(state.phase, 'service', 'service should end');
}

test('new game has the 4 starter drinks, 41 ingredient catalog and starter stock', () => {
  const s = C.newGame(123);
  assert.equal(s.day, 1);
  assert.equal(s.phase, 'prep');
  assert.equal(s.cash, 3000);
  assert.equal(s.menu.length, 4);
  assert.deepEqual(s.menu.map(m => m.drinkId).sort(), ['boba', 'boya', 'grape', 'strawberry']);
  assert.ok(s.research.ingredients.includes('grape'));
  assert.equal(Data.DRINKS.length, 105);
  assert.equal(Data.INGREDIENTS.length, 41);
});

test('prep tasks produce batches, consume one serving and expire', () => {
  const s = C.newGame(7);
  const r = C.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  assert.equal(r.ok, true);
  assert.ok(s.cash < 3000);
  s.clock.minute = r.task.readyAt;
  const c = C.collectPrepTask(s, r.task.id);
  assert.equal(c.ok, true);
  assert.equal(c.quality, 100);
  assert.equal(C.availableServings(s, 'four'), 6);
  const before = s.cash;
  const cup = C.targetForDrink('grape', null);
  cup.toppings = [];
  cup.extraTopping = null;
  // consume only the tea to prove stock decrements without a full drink
  const one = C.consumeCup(s, { ...cup, foam: null, fruit: null, milk: null });
  assert.equal(one.ok, true);
  assert.equal(C.availableServings(s, 'four'), 5);
  s.clock.minute = c.batch.expiresAt + 1;
  C.expireBatches(s);
  assert.equal(C.availableServings(s, 'four'), 0);
});

test('research purchases require prerequisites, cash, and unlock menu items', () => {
  const s = C.newGame(2);
  assert.equal(C.canBuyResearch(s, 'pack_heytea1').ok, false);
  assert.equal(C.canBuyResearch(s, 'tea_adv').ok, true);
  s.cash = 5000;
  assert.equal(C.buyResearch(s, 'tea_adv').ok, true);
  assert.ok(s.research.ingredients.includes('duck'));
  assert.equal(C.buyResearch(s, 'tea_adv').ok, false);
  assert.equal(C.buyResearch(s, 'tea_special').ok, true);
  assert.equal(C.canBuyResearch(s, 'platform_blue').ok, true);
  assert.equal(C.buyResearch(s, 'platform_blue').ok, true);
  assert.equal(s.flags.platformBlue, true);
  assert.equal(C.setPlatform(s, 'blue', true).ok, true);
  assert.equal(s.platforms.blue.enabled, true);
});

test('prices and campaigns alter forecast; high price reduces conversion', () => {
  const s = C.newGame(3);
  const low = C.forecast(s).walkinOrders;
  C.setPrice(s, 'grape', { price: 34 });
  const high = C.forecast(s).walkinOrders;
  assert.ok(high <= low, `${high} <= ${low}`);
  s.cash = 5000;
  const campaign = C.addCampaign(s, { templateId: 'opening_event' });
  assert.equal(campaign.ok, true);
  const boosted = C.forecast(s);
  assert.ok(boosted.groupBuyOrders > 0);
  assert.ok(boosted.walkinOrders + boosted.groupBuyOrders >= low);
});

test('manual serve accepts wrong drinks and records a lower review', () => {
  const s = C.newGame(11);
  prepAll(s);
  let served = 0;
  let wrong = 0;
  openAndRun(s, state => {
    // 客流提高后 2 锅备料不够卖一整天：只挑当前原料做得出来的单，
    // 缺料的单让顾客自己走（这正是产能/备料约束该有的表现）。
    const o = state.orders.find(x => x.status === 'queued' && C.canConsumeCup(state, x.targetCup).ok);
    if (!o) return;
    const cup = JSON.parse(JSON.stringify(o.targetCup));
    if (served === 0) {
      cup.tea = cup.tea === 'four' ? 'jasmine' : 'four';
      wrong++;
    }
    const r = C.serveManual(state, o.id, cup);
    if (r.ok) served++;
    else assert.fail('serve failed: ' + r.reason);
  });
  assert.equal(served > 0, true);
  assert.equal(wrong, 1);
  assert.equal(s.phase, 'closing');
  assert.ok(s.stats.served > 0);
  // Wrong core drink should be at most 3.5 stars.
  const bad = s.stats.reviews.find(r => r.rating <= 3.5);
  assert.ok(bad, 'a wrong drink should create a lower review');
  const st = C.settleDay(s);
  assert.equal(st.ok, true);
  assert.equal(C.nextDay(s).ok, true);
  assert.equal(s.day, 2);
  assert.equal(s.phase, 'prep');
});

test('equipment upgrades deduct money and raise station capacity', () => {
  const s = C.newGame(4);
  s.cash = 10000;
  const before = C.equipmentEffects(s).stations;
  assert.equal(C.upgradeEquipment(s, 'station').ok, true);
  assert.ok(C.equipmentEffects(s).stations > before);
  assert.equal(s.research.equipment.station, 1);
});

test('staff can be hired and a maker produces queued orders automatically', () => {
  const s = C.newGame(19);
  prepAll(s);
  s.flags.staffHiring = true;
  s.staff.candidates = [{
    id: 'cand-test', name: '小满', role: 'maker', roleName: '制茶师',
    speed: 5, accuracy: 5, wage: 150, stamina: 100
  }];
  s.cash = 5000;
  assert.equal(C.hireStaff(s, 0).ok, true);
  assert.equal(s.staff.roster.length, 1);
  const staff = s.staff.roster[0];
  assert.equal(C.assignStaff(s, staff.id, 'maker').ok, true);
  assert.equal(C.openShop(s).ok, true);
  let guard = 0;
  while (s.phase === 'service' && guard++ < 4000) C.tick(s, .1);
  assert.ok(s.stats.served > 0, 'staff should serve at least one order');
  assert.ok(s.stats.reviews.every(r => r.rating >= 1));
});

test('delivery orders are packed, delivered, and platform rating is updated', () => {
  const s = C.newGame(23);
  prepAll(s);
  s.flags.platformBlue = true;
  const enabled = C.setPlatform(s, 'blue', true);
  assert.equal(enabled.ok, true);
  assert.equal(C.openShop(s).ok, true);
  const hasDelivery = s.service.plan.some(p => p.type === 'delivery');
  assert.equal(hasDelivery, true, 'platform should create delivery orders');
  let guard = 0;
  while (s.phase === 'service' && guard++ < 4000) {
    C.tick(s, .1);
    // 保质期在营业中生效：备一次料不够卖一整天，只挑当前做得出来的外卖单。
    const o = s.orders.find(x => x.status === 'queued' && x.type === 'delivery' && C.canConsumeCup(s, x.targetCup).ok);
    if (o) {
      const cup = JSON.parse(JSON.stringify(o.targetCup));
      const r = C.serveManual(s, o.id, cup);
      if (!r.ok) assert.fail('delivery serve: ' + r.reason);
    }
  }
  assert.ok(s.stats.deliveries > 0, 'at least one delivery completed');
  assert.ok(s.platforms.blue.rating <= 5 && s.platforms.blue.rating >= 1);
});

test('closing requires a waste choice and settlement preserves save roundtrip', () => {
  const s = C.newGame(5);
  prepAll(s);
  openAndRun(s);
  assert.equal(s.phase, 'closing');
  const opts = C.wasteOptions(s);
  assert.ok(opts.recycle.cost >= 0);
  assert.equal(C.chooseWaste(s, 'discard').ok, true);
  const settled = C.settleDay(s);
  assert.equal(settled.ok, true);
  assert.equal(s.phase, 'settle');
  assert.ok(settled.summary.revenue >= 0);
  const round = C.sanitize(C.serialize(s));
  assert.ok(round);
  assert.equal(round.day, s.day);
  assert.equal(round.phase, 'settle');
  assert.equal(C.nextDay(s).ok, true);
  assert.equal(s.day, 2);
});

test('15 天不再强制结局：可以一直开下去，玩家可主动 retire 结业', () => {
  const s = C.newGame(31);
  // Keep each day simple: no orders, close and settle through the cycle.
  for (let d = 1; d <= 15; d++) {
    assert.equal(s.day, d);
    if (s.phase !== 'service') {
      s.clock.minute = 600;
      // Place a minimal batch so the shop can open.
      const r = C.startPrepTask(s, { station: 'tea', ingredientId: 'jasmine', batches: 1 });
      if (r.ok) { s.clock.minute = r.task.readyAt; C.collectPrepTask(s, r.task.id); }
      const op = C.openShop(s);
      assert.equal(op.ok, true, 'open day ' + d + ': ' + op.reason);
    }
    C.tick(s, 1);
    // 20:00 起进入「收尾」：没有店员时，排队客人最多再等收尾上限就强制打烊。
    s.clock.minute = 1200;
    for (let guard = 0; s.phase === 'service' && guard < 600; guard++) C.tick(s, .1);
    assert.equal(s.phase, 'closing');
    C.chooseWaste(s, 'discard');
    assert.equal(C.settleDay(s).ok, true);
    const next = C.nextDay(s);
    assert.equal(next.ok, true);
    assert.ok(!next.ending, '第 ' + d + ' 天不应被强制结业');
  }
  // 第 15 天之后照常进入第 16 天，没有任何强制结局。
  assert.equal(s.day, 16);
  assert.equal(s.phase, 'prep');
  assert.equal(s.flags.endingSeen, false);
  assert.equal(s.dayHistory.length, 15, '每天日结都应写入 dayHistory');

  // 结业只能在准备阶段触发。
  s.phase = 'settle';
  assert.equal(C.retire(s).ok, false, '日结阶段不能结业');
  s.phase = 'prep';
  const retired = C.retire(s);
  assert.equal(retired.ok, true);
  assert.equal(retired.day, 16);
  assert.equal(s.phase, 'ending');
  assert.equal(s.flags.endingSeen, true);
  assert.ok(['S', 'A', 'B', 'C'].includes(retired.grade));
  assert.equal(retired.grade, C.grade(s));
});

test('forecast is pure and returns a demand range narrowed by reputation', () => {
  const s = C.newGame(2101);
  prepAll(s);
  const cursor = s.rngCursor;
  const a = C.forecast(s);
  const b = C.forecast(s);
  assert.deepEqual(a, b, 'forecast 应是纯函数');
  assert.equal(s.rngCursor, cursor, 'forecast 不应消耗 RNG');
  assert.ok(a.demandRange.low <= a.expectedOrders && a.expectedOrders <= a.demandRange.high);
  assert.ok(a.demandRange.low < a.demandRange.high, '区间应有宽度');
  assert.ok(a.walkinRange.low <= a.walkinOrders && a.walkinOrders <= a.walkinRange.high);
  assert.equal(a.mix.length, a.byDrink.length);
  for (let i = 1; i < a.mix.length; i++) assert.ok(a.mix[i - 1].share >= a.mix[i].share);

  const lowRep = C.newGame(2102);
  lowRep.rep = 20;
  const highRep = C.newGame(2102);
  highRep.rep = 100;
  assert.ok(C.demandVariance(highRep) < C.demandVariance(lowRep), '口碑越高区间应越窄');
});

test('openShop rolls actual demand in range and distributes orders by the daily curve', () => {
  const s = C.newGame(2103);
  prepAll(s);
  const f = C.forecast(s);
  const opened = C.openShop(s);
  assert.equal(opened.ok, true, opened.reason);
  const actual = opened.actual;
  assert.ok(actual.walkinOrders >= f.walkinRange.low && actual.walkinOrders <= f.walkinRange.high, '实际堂食应在预测区间内');
  assert.equal(actual.total, opened.plan.length);
  assert.equal(actual.total, actual.walkinOrders + actual.deliveryOrders + actual.groupBuyOrders);
  assert.equal(s.service.planStats.total, actual.total);
  assert.equal(s.stats.dayOrdersTarget, opened.plan.length);
  assert.equal(opened.plan[0].at, 605, '开门后的第一单应尽快到店');
  for (let i = 1; i < opened.plan.length; i++) {
    assert.ok(opened.plan[i].at >= opened.plan[i - 1].at, '排单时间应非降');
    assert.ok(opened.plan[i].at >= 600 && opened.plan[i].at <= C._debug.LAST_ORDER_MIN);
  }

  const synthetic = Array.from({ length: 40 }, () => ({ at: 0 }));
  C.distributePlanTimes(synthetic, 600, C._debug.LAST_ORDER_MIN, Data.BALANCE.demand.curve);
  const lunch = synthetic.filter(p => p.at >= 690 && p.at < 810).length;
  const evening = synthetic.filter(p => p.at >= 1080).length;
  assert.ok(lunch > evening, '午市应比晚市密：' + lunch + ' vs ' + evening);
  assert.equal(synthetic[0].at, 600);
  for (let i = 1; i < synthetic.length; i++) assert.ok(synthetic[i].at >= synthetic[i - 1].at);

  const few = Array.from({ length: 3 }, () => ({ at: 0 }));
  C.distributePlanTimes(few, 600, 1190, Data.BALANCE.demand.curve);
  assert.equal(few[0].at, 600, '小样本也要保证开门有客');
  assert.ok(few.every(p => p.at >= 600 && p.at <= 1190));
});

test('weather and events change what customers order and how much they spend', () => {
  const heat = C.newGame(2104);
  heat.weatherId = 'heat';
  const cold = C.newGame(2104);
  cold.weatherId = 'cold';
  assert.ok(C.drinkAffinity(heat, 'grape') > 1.2, '热浪应更偏爱冰饮/果茶');
  assert.ok(C.drinkAffinity(cold, 'grape') < .9, '降温应降低冰饮偏好');
  const heatShare = C.forecast(heat).byDrink.find(x => x.drinkId === 'grape').share;
  const coldShare = C.forecast(cold).byDrink.find(x => x.drinkId === 'grape').share;
  assert.ok(heatShare > coldShare, '天气偏好应反映到预计点单结构');

  const normalCost = C.prepBatchCost(C.newGame(2105), 'dahongpao', 1);
  const sale = C.newGame(2105);
  sale.eventId = 'ingredient_sale';
  assert.ok(C.prepBatchCost(sale, 'dahongpao', 1) < normalCost, '原料促销应降低备料成本');

  const basePlatform = C.newGame(2106);
  basePlatform.flags.platformBlue = true;
  C.setPlatform(basePlatform, 'blue', true);
  const promoted = C.newGame(2106);
  promoted.flags.platformBlue = true;
  C.setPlatform(promoted, 'blue', true);
  promoted.eventId = 'platform_groupbuy';
  assert.ok(C.forecast(promoted).platformOrders.blue > C.forecast(basePlatform).platformOrders.blue, '平台团购应带来更多外卖单');

  const normalPrice = C.newGame(2107);
  const payday = C.newGame(2107);
  payday.eventId = 'payday';
  for (const state of [normalPrice, payday]) {
    for (const entry of state.menu) {
      const d = Data.DRINKS.find(x => x.id === entry.drinkId);
      C.setPrice(state, entry.drinkId, { price: Math.round(d.price * 1.2 * 10) / 10 });
    }
  }
  assert.ok(C.forecast(payday).conversion > C.forecast(normalPrice).conversion, '发薪日应更能接受涨价');

  const target = C.targetForDrink('grape', null);
  const order = {
    id: 'o-blogger', drinkId: 'grape', targetCup: target, cup: C.cupFromTarget(target), price: 22,
    type: 'walkin', quality: 100, patience: 100, patienceMax: 100,
    customer: { vip: false }, errors: [], madeBy: 'staff', status: 'queued'
  };
  const normal = C.newGame(2108);
  const blogger = C.newGame(2108);
  blogger.eventId = 'blogger_visit';
  C.reviewOrder(normal, JSON.parse(JSON.stringify(order)));
  C.reviewOrder(blogger, JSON.parse(JSON.stringify(order)));
  assert.ok(blogger.rep > normal.rep, '探店博主应让好评更容易积累');
});

test('priority orders are made first and capped', () => {
  const s = C.newGame(2109);
  prepAll(s);
  s.flags.staffHiring = true;
  s.cash = 5000;
  s.staff.candidates = [{
    id: 'cand-priority', name: '小满', role: 'maker', roleName: '制茶师',
    skills: { prep: 2, maker: 5, packer: 2, rider: 2, manager: 2 },
    speed: 5, accuracy: 5, wage: 150, stamina: 100
  }];
  assert.equal(C.hireStaff(s, 0).ok, true);
  const staff = s.staff.roster[0];
  assert.equal(C.openShop(s).ok, true);
  assert.ok(s.service.plan.length >= 3);
  s.service.plan[0].at = 606;
  s.service.plan[1].at = 607;
  s.service.plan[2].at = 608;
  s.clock.minute = 610;
  C.tick(s, .1);
  const queued = s.orders.filter(o => o.status === 'queued').slice(0, 3);
  assert.equal(queued.length, 3, '应生成三张排队单');
  assert.equal(C.assignStaff(s, staff.id, 'maker').ok, true);
  assert.equal(C.setOrderPriority(s, queued[1].id, true).ok, true);
  assert.equal(C.setOrderPriority(s, queued[2].id, true).ok, true);
  assert.equal(C.setOrderPriority(s, queued[0].id, true).ok, false, '最多加急 2 单');
  C.tick(s, .1);
  const pinned = s.orders.find(o => o.id === queued[1].id);
  assert.equal(pinned.staffId, staff.id, '员工应先做加急单');
  assert.equal(s.orders.find(o => o.id === queued[0].id).staffId, null);
});

test('cancelOrder writes off a queued stock-out order without double counting', () => {
  const s = C.newGame(2110);
  for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  assert.equal(C.openShop(s).ok, true);
  let starved = null;
  for (let i = 0; i < 2000 && !starved; i++) {
    C.tick(s, .1);
    starved = s.orders.find(o => o.status === 'queued' && !C.canConsumeCup(s, o.targetCup).ok) || null;
  }
  assert.ok(starved, '应有一张缺料排队单');
  const repBefore = s.rep;
  starved.status = 'making';
  assert.equal(C.cancelOrder(s, starved.id).ok, false, '员工已开做的单不应退');
  starved.status = 'queued';
  const res = C.cancelOrder(s, starved.id);
  assert.equal(res.ok, true);
  assert.equal(starved.status, 'lost');
  assert.equal(starved.lostReason, 'cancelled');
  assert.equal(s.stats.cancelled, 1);
  assert.equal(s.stats.lost, 1);
  assert.ok(s.stats.stockoutLost >= 1);
  assert.ok(repBefore - s.rep > 0 && repBefore - s.rep < 3, '退单惩罚应轻于自然流失');
});

test('hand-made correct cups earn a small score and tip bonus', () => {
  const s = C.newGame(2111);
  const target = C.targetForDrink('grape', null);
  const cup = C.cupFromTarget(target);
  const base = {
    id: 'o-hand', drinkId: 'grape', targetCup: target, cup,
    price: 22, type: 'walkin', quality: 60, patience: 80, patienceMax: 100,
    customer: { vip: false }, errors: [], status: 'queued', madeBy: 'player'
  };
  const player = C.scoreCup(s, base, cup);
  const staff = C.scoreCup(s, Object.assign({}, base, { madeBy: 'staff' }), cup);
  assert.equal(player.handmade, 2);
  assert.equal(staff.handmade, 0);
  assert.equal(player.score, staff.score + 2);
  assert.equal(player.tips, staff.tips + 1);
  const wrongCup = C.cupFromTarget(target);
  wrongCup.tea = 'jasmine';
  const wrong = C.scoreCup(s, Object.assign({}, base, { madeBy: 'player' }), wrongCup);
  assert.equal(wrong.handmade, 0, '做错配方的杯不应有手作加成');
  assert.equal(wrong.tips, 0);
});

test('high-demand day can exceed the old 60-order cap, up to 200', () => {
  const s = C.newGame(2120);
  prepAll(s);
  s.day = 15;
  s.rep = 85;
  assert.equal(C.addCampaign(s, { templateId: 'second_half' }).ok, true);
  assert.equal(C.addCampaign(s, { templateId: 'opening_event' }).ok, true);
  const f = C.forecast(s);
  assert.ok(f.expectedOrders > 60, '活动叠满时应超过旧上限，实际 ' + f.expectedOrders);
  const opened = C.openShop(s);
  assert.equal(opened.ok, true, opened.reason);
  assert.ok(opened.plan.length > 60, '排单不应再被 60 截断');
  assert.ok(opened.plan.length <= 200, '最多 200 单');
  assert.equal(opened.actual.total, opened.plan.length);
  assert.equal(C._debug.MAX_PLAN, 200);
});

test('campaign traffic is channel-scoped and campaign cost/fee are accounted', () => {
  const s = C.newGame(2201);
  const before = C.forecast(s);
  const camp = C.addCampaign(s, { templateId: 'delivery_coupon' });
  assert.equal(camp.ok, true);
  const after = C.forecast(s);
  assert.equal(after.walkins, before.walkins, '外卖活动不应增加堂食客流');
  assert.equal(after.deliveryOrders, before.deliveryOrders, '没有开平台时不应有外卖单');

  // 活动订单的 platformFee 在成交时扣除。
  const target = C.targetForDrink('grape', null);
  const order = {
    id: 'o-campaign', drinkId: 'grape', targetCup: target, cup: C.cupFromTarget(target), price: 22,
    type: 'walkin', quality: 100, patience: 100, patienceMax: 100,
    customer: { vip: false }, errors: [], madeBy: 'staff', status: 'queued', campaignId: camp.campaign.id
  };
  const cashBefore = s.cash;
  C.reviewOrder(s, order);
  assert.equal(s.stats.platformFees, 3);
  assert.equal(s.cash, cashBefore + 22 + order.review.tips - 3);

  C.closeDay(s);
  C.chooseWaste(s, 'discard');
  const sum = C.settleDay(s).summary;
  assert.equal(sum.campaignCost, 180, '活动成本应进入日结');
  assert.ok(sum.variableCosts >= 180);
});

test('bank loan interest is reported as a cost', () => {
  const s = C.newGame(2202);
  s.cash = 5000;
  const loan = C.takeBankLoan(s, 'small');
  assert.equal(loan.ok, true);
  s.bank.loans[0].dueDay = s.day;
  C.closeDay(s);
  C.chooseWaste(s, 'discard');
  const sum = C.settleDay(s).summary;
  assert.equal(sum.bankRepaid, 2010);
  assert.equal(sum.bankInterest, 10);
  assert.ok(sum.profit <= sum.grossProfit - sum.fixedCosts + 1e-9);
});

test('a delivery order that misses its deadline is recorded as late, not patience', () => {
  const s = C.newGame(2203);
  prepAll(s);
  s.flags.platformBlue = true;
  C.setPlatform(s, 'blue', true);
  assert.equal(C.openShop(s).ok, true);
  let delivery = null;
  for (let i = 0; i < 4000 && !delivery; i++) {
    C.tick(s, .1);
    delivery = s.orders.find(o => o.type === 'delivery') || null;
  }
  assert.ok(delivery, '应出现外卖订单');
  delivery.deadline = s.clock.minute + 1;
  for (let i = 0; i < 100 && delivery.status !== 'lost'; i++) C.tick(s, .1);
  assert.equal(delivery.status, 'lost');
  assert.equal(delivery.lostReason, 'late');
});

test('disabled platforms do not boost the grade', () => {
  const s = C.newGame(2204);
  s.rep = 60;
  s.cash = 3000;
  s.debt = 0;
  s.platforms.blue.enabled = false;
  s.platforms.yellow.enabled = false;
  // 新评级公式：没开平台时 platform 项必须是 0（不能因为默认 5 分白拿加分）。
  const off = C.gradeScore(s);
  assert.equal(off.parts.platform, 0, '没开平台时不应按 5 分平台评分拿加分');
  s.platforms.blue.enabled = true;
  s.platforms.blue.rating = 5;
  const on = C.gradeScore(s);
  assert.ok(on.parts.platform > 0, '开通高评分平台后应有平台加分');
  assert.ok(on.score > off.score, '开通平台后总分应更高');
  // 但平台分只有 8 分，光靠平台分升不了级：没营业过的新店仍是 C。
  assert.equal(C.grade(s), 'C', '没有任何经营记录时不该靠平台评分升级');
  s.platforms.blue.rating = 1;
  assert.ok(C.gradeScore(s).parts.platform < 0, '平台评分崩了要扣分');
});

test('relocation changes rent/demand and a chain branch settles daily', () => {
  const s = C.newGame(2301);
  s.day = 3;
  s.rep = 65;
  s.cash = 30000;
  const baseWalkins = C.forecast(s).walkins;
  const moved = C.relocateShop(s, 'community');
  assert.equal(moved.ok, true, moved.reason);
  assert.equal(s.locationId, 'community');
  assert.equal(s.cash, 30000 - 2500);
  assert.ok(C.forecast(s).walkins > baseWalkins, '社区店客流应高于街角');
  C.closeDay(s);
  assert.equal(s.closing.rent, 280, '日结房租应使用新位置');

  const b = C.newGame(2302);
  b.day = 3;
  b.rep = 65;
  b.cash = 30000;
  const manager = {
    id: 'branch-manager', name: '阿禾', role: 'manager', roleName: '店长',
    skills: { prep: 1, maker: 1, packer: 1, rider: 1, manager: 4 },
    speed: 1, accuracy: 1, wage: 300, stamina: 100, station: 'manager', stations: ['manager'], status: 'idle',
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 }
  };
  b.staff.roster.push(manager);
  const opened = C.openBranch(b, 'community', manager.id);
  assert.equal(opened.ok, true, opened.reason);
  assert.equal(b.chain.branches.length, 1);
  assert.equal(b.staff.roster.some(x => x.id === manager.id), false, '店长应转到分店');
  const forecast = C.branchForecast(b, opened.branch);
  assert.ok(forecast.cups > 0 && forecast.revenue > 0 && forecast.rent === 280);
  const cashBefore = b.cash;
  C.closeDay(b);
  C.chooseWaste(b, 'discard');
  const settled = C.settleDay(b);
  assert.equal(settled.ok, true);
  assert.ok(settled.summary.branchProfit !== 0);
  assert.equal(settled.summary.branches.length, 1);
  assert.ok(b.cash !== cashBefore, '分店净利应进入现金');
  const saved = C.sanitize(C.serialize(b));
  assert.equal(saved.locationId, 'alley');
  assert.equal(saved.chain.branches.length, 1);
  assert.equal(saved.chain.branches[0].manager.skill, 4);
});

test('sanitize keeps planStats/priority/cancelled and rebuilds planStats for old saves', () => {
  const s = C.newGame(2112);
  s.phase = 'service';
  s.service.plan = [{ type: 'walkin', platform: null, groupbuy: false }, { type: 'delivery', platform: 'blue', groupbuy: false }];
  s.service.planStats = null;
  s.stats.cancelled = 2;
  s.orders = [{ id: 'o-old', priority: true }];
  const loaded = C.sanitize(C.serialize(s));
  assert.ok(loaded);
  assert.equal(loaded.service.planStats.total, 2);
  assert.equal(loaded.service.planStats.walkinOrders, 1);
  assert.equal(loaded.service.planStats.deliveryOrders, 1);
  assert.equal(loaded.service.planStats.platformOrders.blue, 1);
  assert.equal(loaded.orders[0].priority, true);
  assert.equal(loaded.stats.cancelled, 2);
  s.settings.speed = 4;
  assert.equal(C.sanitize(C.serialize(s)).settings.speed, 4, '倍速应保存在设置里');
  s.settings.speed = 3;
  assert.equal(C.sanitize(C.serialize(s)).settings.speed, 1, '非法倍速应回退到 1×');
});

// ---------------------------------------------------------------------------
// tick 事件流（反馈层）：事件只在状态真的变化时发一次，且只在 tick 内产生。
// ---------------------------------------------------------------------------
function firstOrder(s, sink) {
  for (let i = 0; i < 400 && !s.orders.length; i++) {
    const r = C.tick(s, .1);
    if (sink) for (const ev of r.events) sink.push(ev);
  }
  assert.ok(s.orders.length, '开门后应有订单到店');
  return s.orders[0];
}
function collectEvents(s, ticks, dt) {
  const out = [];
  for (let i = 0; i < ticks; i++) {
    const r = C.tick(s, dt == null ? .1 : dt);
    for (const ev of r.events) out.push(ev);
  }
  return out;
}
function countOf(events, type) { return events.filter(e => e.type === type).length; }
function prepStock(state, rounds) {
  const ids = ['four', 'jasmine', 'dahongpao', 'cheese', 'blackpearl', 'grape', 'strawberry'];
  for (let r = 0; r < rounds; r++) {
    for (const id of ids) {
      const station = C.prepStationFor(id);
      if (!station) continue;
      const started = C.startPrepTask(state, { station, ingredientId: id, batches: 3 });
      if (!started.ok) continue;
      state.clock.minute = started.task.readyAt;
      C.collectPrepTask(state, started.task.id);
    }
  }
  state.clock.minute = 480; // 备料把时钟推后了，开门时间按准备阶段起点算
}

test('tick 事件流：新订单到店、缺料、批次过期、备料出锅、流失都会发，且不重复', () => {
  const s = C.newGame(4301);
  prepAll(s);
  assert.equal(C.openShop(s).ok, true);
  const seen = [];
  const order = firstOrder(s, seen);
  assert.ok(countOf(seen, 'order_arrive') >= 1, '到店事件应已发出');
  const arrive = seen.find(e => e.type === 'order_arrive');
  assert.equal(arrive.orderId, order.id);
  assert.equal(arrive.drinkId, order.drinkId);
  assert.equal(arrive.orderType, order.type);
  assert.equal(typeof arrive.vip, 'boolean');
  assert.equal(typeof arrive.t, 'number');
  // 到店那一刻的耐心就是初始耐心（之后每 tick 递减，所以不能直接比 order.patience）。
  assert.equal(arrive.patience, order.patienceMax);
  assert.equal(arrive.price, order.price);

  // 备料出锅：开一锅推进到 readyAt，只应发一次，之后不再重复。
  const task = C.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  assert.equal(task.ok, true, task.reason);
  let ready = [];
  for (let i = 0; i < 400 && !ready.length; i++) {
    ready = ready.concat(C.tick(s, .1).events.filter(e => e.type === 'prep_ready'));
  }
  assert.equal(ready.length, 1, '出锅只发一次');
  assert.equal(ready[0].taskId, task.task.id);
  assert.equal(ready[0].ingredientId, 'four');
  assert.equal(ready[0].station, 'tea');
  assert.equal(countOf(collectEvents(s, 60), 'prep_ready'), 0, '已出锅的任务不应每 tick 重复发');

  // 缺料：清空批次后排队单开始等料，只在「刚变成缺料」时发一次。
  s.batches = [];
  const stockout = collectEvents(s, 3).filter(e => e.type === 'stockout');
  assert.ok(stockout.length >= 1, '缺料应发事件');
  assert.ok(Array.isArray(stockout[0].missing) && stockout[0].missing.length > 0);
  assert.equal(countOf(collectEvents(s, 10), 'stockout'), 0, '持续缺料不应每 tick 重复发');

  // 批次过期：造一个马上过期的批次，实际移除时发一次。
  s.batches = [{
    id: 'b-test', ingredientId: 'four', servings: 6, quality: 100,
    readyAt: s.clock.minute, expiresAt: s.clock.minute + .1, station: 'tea'
  }];
  const expired = collectEvents(s, 3).filter(e => e.type === 'batch_expired');
  assert.equal(expired.length, 1);
  assert.equal(expired[0].ingredientId, 'four');
  assert.equal(expired[0].servings, 6);
  assert.equal(expired[0].station, 'tea');
  assert.equal(countOf(collectEvents(s, 5), 'batch_expired'), 0, '批次已移除，不应重复发');

  // 流失：耐心耗尽发一次。
  const target = s.orders.find(o => o.status === 'queued') || order;
  target.patience = .01;
  const lost = collectEvents(s, 3).filter(e => e.type === 'order_lost' && e.orderId === target.id);
  assert.equal(lost.length, 1, '同一单只流失一次');
});

test('order_lost 事件带的口碑/平台/细项变化与 loseOrder 实际扣的一致', () => {
  const s = C.newGame(4302);
  prepAll(s);
  assert.equal(C.openShop(s).ok, true);
  const order = firstOrder(s);
  assert.equal(order.type, 'walkin');
  order.patience = .01;
  const repBefore = s.rep;
  const speedBefore = s.repParts.speed;
  const serviceBefore = s.repParts.service;
  const ev = collectEvents(s, 3).find(e => e.type === 'order_lost' && e.orderId === order.id);
  assert.ok(ev, '应发出 order_lost');
  assert.equal(ev.repDelta, Math.round((s.rep - repBefore) * 100) / 100);
  assert.equal(ev.speedDelta, Math.round((s.repParts.speed - speedBefore) * 100) / 100);
  assert.equal(ev.serviceDelta, Math.round((s.repParts.service - serviceBefore) * 100) / 100);
  // 没有店长护盾时就是名义值：口碑 −3、速度 −6、服务 −4。
  assert.equal(ev.repDelta, -3);
  assert.equal(ev.speedDelta, -6);
  assert.equal(ev.serviceDelta, -4);
  assert.equal(ev.platformDelta, 0);
  assert.equal(ev.drinkId, order.drinkId);
  assert.equal(ev.orderType, 'walkin');
});

test('order_lost 事件与 loseOrder 实际扣分一致（含外卖平台扣分）', () => {
  const s = C.newGame(4303);
  prepAll(s);
  s.flags.platformBlue = true;
  assert.equal(C.setPlatform(s, 'blue', true).ok, true);
  assert.equal(C.openShop(s).ok, true);
  // 造一单已超时的外卖单：走 loseOrder 的 late 分支，同时扣平台评分。
  const order = firstOrder(s);
  order.type = 'delivery';
  order.platform = 'blue';
  order.deadline = s.clock.minute - 1;
  order.patience = 0;
  const repBefore = s.rep;
  const ratingBefore = s.platforms.blue.rating;
  const events = collectEvents(s, 3);
  const ev = events.find(e => e.type === 'order_lost' && e.orderId === order.id);
  assert.ok(ev, '外卖超时流失应发事件');
  assert.equal(ev.repDelta, Math.round((s.rep - repBefore) * 100) / 100);
  assert.equal(ev.platformDelta, Math.round((s.platforms.blue.rating - ratingBefore) * 100) / 100);
  assert.ok(ev.platformDelta < 0, '外卖流失应扣平台评分');
  const rating = events.find(e => e.type === 'platform_rating' && e.platform === 'blue');
  assert.ok(rating, '平台评分变化应有事件');
  assert.equal(rating.to, Math.round(s.platforms.blue.rating * 100) / 100);
  assert.equal(rating.delta, ev.platformDelta);
  const again = collectEvents(s, 3).filter(e => e.type === 'order_lost' && e.orderId === order.id);
  assert.equal(again.length, 0, '已流失的订单不应重复发事件');
});

test('tick 事件流：出杯完成、员工出错、骑手送达、平台评分变化', () => {
  const s = C.newGame(4307);
  prepStock(s, 3);
  s.cash = 50000;
  s.flags.staffHiring = true;
  s.flags.platformBlue = true;
  assert.equal(C.setPlatform(s, 'blue', true).ok, true);
  s.staff.roster.push({
    id: 'staff-err', name: '小满', role: 'maker', roleName: '制茶师',
    skills: { prep: 1, maker: 1, packer: 1, rider: 1, manager: 1 },
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
    speed: 1, accuracy: 1, wage: 150, stamina: 15, station: 'maker', stations: ['maker'], status: 'idle'
  });
  s.staff.roster.push({
    id: 'staff-rider', name: '阿森', role: 'rider', roleName: '骑手',
    skills: { prep: 1, maker: 1, packer: 1, rider: 3, manager: 1 },
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
    speed: 1, accuracy: 1, wage: 120, stamina: 100, station: 'rider', stations: ['rider'], status: 'idle'
  });
  s.platforms.blue.riderMode = 'self';
  assert.equal(C.openShop(s).ok, true);

  const all = [];
  for (let guard = 0; s.phase === 'service' && guard < 8000; guard++) {
    for (const ev of C.tick(s, .1).events) all.push(ev);
  }
  const done = all.filter(e => e.type === 'order_done');
  const errors = all.filter(e => e.type === 'staff_error');
  const delivered = all.filter(e => e.type === 'delivery_done');
  const ratings = all.filter(e => e.type === 'platform_rating');
  assert.ok(done.length > 0, '应有出杯完成事件');
  assert.ok(errors.length > 0, '低熟练度店员应至少出一次错');
  assert.ok(delivered.length > 0, '应有送达事件');
  assert.ok(ratings.length > 0, '平台评分变化应有事件');

  for (const ev of done) {
    assert.equal(typeof ev.t, 'number');
    assert.ok(['staff', 'player'].includes(ev.madeBy));
    assert.ok(ev.rating >= 1 && ev.rating <= 5);
    assert.ok(ev.score >= 0 && ev.score <= 100);
    assert.ok(ev.revenue > 0);
    assert.ok(ev.waitScore >= 0 && ev.waitScore <= 15);
    assert.ok(ev.qualityScore >= 0 && ev.qualityScore <= 10);
    assert.ok(Array.isArray(ev.errors));
    assert.ok(ev.parts && typeof ev.parts.taste === 'number' && typeof ev.parts.speed === 'number');
  }
  for (const ev of errors) {
    assert.ok(ev.staffId && ev.orderId && ev.drinkId);
    assert.ok(Array.isArray(ev.errors) && ev.errors.length > 0);
  }
  for (const ev of delivered) {
    assert.equal(ev.platform, 'blue');
    assert.equal(typeof ev.late, 'boolean');
    assert.equal(typeof ev.ratingDelta, 'number');
  }
  for (const ev of ratings) {
    assert.equal(ev.platform, 'blue');
    assert.notEqual(ev.from, ev.to, '评分没变就不该发事件');
  }
  // 一次性事件不重复：同一单只出杯一次、只送达一次、只报错一次。
  assert.equal(new Set(done.map(e => e.orderId)).size, done.length);
  assert.equal(new Set(delivered.map(e => e.orderId)).size, delivered.length);
  assert.equal(new Set(errors.map(e => e.orderId)).size, errors.length);
});

test('事件只在 tick 内产生：tick 之外调用 API 不会往下一 tick 漏事件', () => {
  const s = C.newGame(4305);
  prepAll(s);
  assert.equal(C.openShop(s).ok, true);
  const order = firstOrder(s);
  // 玩家主动退单走的是 tick 之外的 cancelOrder：状态变了，但不该凭空产生事件。
  assert.equal(C.cancelOrder(s, order.id).ok, true);
  assert.equal(order.status, 'lost');
  assert.equal(countOf(collectEvents(s, 2), 'order_lost'), 0, 'tick 之外的流失不应产生事件');
  // 直接调 expireBatches 同样不产生事件。
  s.batches = [{
    id: 'b-manual', ingredientId: 'four', servings: 3, quality: 100,
    readyAt: s.clock.minute, expiresAt: s.clock.minute - 1, station: 'tea'
  }];
  assert.equal(C.expireBatches(s), 1);
  assert.equal(countOf(collectEvents(s, 1), 'batch_expired'), 0, 'tick 之外的过期不应产生事件');
});

test('tick 仍然返回原有的打烊事件，新事件都带时间戳', () => {
  const s = C.newGame(4306);
  s.clock.minute = 1199.5;
  const r = C.tick(s, 1);
  assert.equal(s.phase, 'closing');
  assert.ok(r.events.some(e => e.type === 'phase' && e.phase === 'closing'));
  const s2 = C.newGame(4308);
  prepAll(s2);
  assert.equal(C.openShop(s2).ok, true);
  for (const ev of collectEvents(s2, 60)) {
    if (ev.type === 'phase' || ev.type === 'toast') continue;
    assert.equal(typeof ev.t, 'number', ev.type + ' 应带 t');
  }
});

// 无尽模式：评级不能因为天数变多就自己通胀。
// 客流按 walkinBase + walkinPerDay*day 线性涨，若「日均净利」目标固定，第 30 天躺平也能 S。
test('grade does not inflate with day count in endless mode', () => {
  const mk = (day, profitPerDay) => {
    const s = C.newGame(7101);
    s.day = day;
    s.rep = 95;            // 固定一套「不错的经营水平」：5 星口碑
    s.cash = 5000;         // 净资产满分
    s.debt = 0;
    s.totals = { served: 600, revenue: profitPerDay * 10 / 0.6, profit: profitPerDay * 10, losses: 10, days: 10 };
    return s;
  };
  const early = C.gradeScore(mk(15, 900));
  const late = C.gradeScore(mk(60, 900));
  assert.ok(late.score <= early.score + 0.5,
    '同样的日均净利，第 60 天不该比第 15 天更容易拿高分（' + early.score + ' → ' + late.score + '）');
  assert.ok(late.parts.scale < early.parts.scale, '规模项目标应随天数放大');
  assert.notEqual(late.grade, 'S', '天数多不等于该拿 S');
});

test('five stars alone cannot earn an S', () => {
  const s = C.newGame(7102);
  s.rep = 100;
  s.cash = 3000;
  s.debt = 0;
  s.totals = { served: 10, revenue: 200, profit: 120, losses: 0, days: 1 };
  // 5 星 + 满分口碑最多 18 分；规模上不去就上不了 S。
  assert.notEqual(C.grade(s), 'S', '口碑满分不该单独换来 S');
  assert.ok(C.gradeScore(s).parts.scale < 10, '小店的规模项应该很低');
});

// 工资梯度：新手便宜、老师傅贵。开局的店要雇得起 3 级的人，后期请 5 级才要权衡。
test('staff wage rises with skill level, and a 3-level maker stays affordable', () => {
  const l1 = C.staffWageFor('maker', 1, 1);
  const l3 = C.staffWageFor('maker', 3, 3);
  const l5 = C.staffWageFor('maker', 5, 5);
  assert.ok(l1 < 80, `1 级制茶师应是新手价（${l1}）`);
  assert.ok(l3 > l1 && l5 > l3, '等级越高日薪越高');
  assert.ok(l5 >= l3 * 1.5, `5 级老师傅日薪应明显高于 3 级（${l3} → ${l5}）`);
  // 第 1 天大约 21 单、毛利 200 出头：3 级制茶师必须落在雇得起的范围。
  assert.ok(l3 < 170, `3 级制茶师日薪 ${l3} 应该早期雇得起`);
});

test('candidate wage follows the skill gradient', () => {
  const byLevel = new Map();
  for (let seed = 1; seed <= 150; seed++) {
    const s = C.newGame(seed);
    s.flags.staffHiring = true;
    s.day = seed;              // 绕开 lastRefreshDay 缓存
    s.staff.lastRefreshDay = 0;
    for (const c of C.refreshCandidates(s)) {
      if (c.role !== 'maker') continue; // 只看制茶师，避免不同角色基准价混在一起
      const lv = c.skills.maker;
      if (!byLevel.has(lv)) byLevel.set(lv, []);
      byLevel.get(lv).push(c.wage);
    }
  }
  const avg = lv => {
    const a = byLevel.get(lv) || [];
    return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  };
  const lo = avg(3), hi = avg(5);
  assert.ok(lo != null && hi != null, '应能采到 3 级和 5 级的制茶师候选');
  assert.ok(hi > lo, `5 级候选平均日薪应高于 3 级（${Math.round(lo)} → ${Math.round(hi)}）`);
});
