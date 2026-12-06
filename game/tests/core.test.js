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
    // Force close at 20:00.
    s.clock.minute = 1200;
    C.tick(s, .1);
    assert.equal(s.phase, 'closing');
    C.chooseWaste(s, 'discard');
    assert.equal(C.settleDay(s).ok, true);
    const next = C.nextDay(s);
    assert.equal(next.ok, true);
  }
  assert.equal(s.phase, 'ending');
  assert.ok(['S', 'A', 'B', 'C'].includes(C.grade(s)));
});

