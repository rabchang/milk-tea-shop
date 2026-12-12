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
    const o = state.orders.find(x => x.status === 'queued');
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
    const o = s.orders.find(x => x.status === 'queued' && x.type === 'delivery');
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

test('a complete 15-day campaign can reach an ending', () => {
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
  }
  assert.equal(s.phase, 'ending');
  assert.ok(['S', 'A', 'B', 'C'].includes(C.grade(s)));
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
  assert.equal(C.grade(s), 'B', '没开平台时不应按 5 分平台评分拿 A');
  s.platforms.blue.enabled = true;
  s.platforms.blue.rating = 5;
  assert.equal(C.grade(s), 'A', '开通高评分平台后可以升到 A');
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

