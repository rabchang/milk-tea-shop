const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

test('prep can never soft-lock past closing time: auto close → settle → next day', () => {
  const s = C.newGame(901);
  s.clock.minute = 1199.5;
  const r = C.tick(s, 1);
  assert.equal(s.phase, 'closing');
  assert.ok(r.events.some(e => e.type === 'phase' && e.phase === 'closing'));
  assert.equal(C.settleDay(s).ok, true);
  assert.equal(s.phase, 'settle');
  assert.equal(C.nextDay(s).ok, true);
  assert.equal(s.phase, 'prep');
  assert.equal(s.day, 2);
});

test('wrong core recipe gives no tip even if the overall rating survives', () => {
  const s = C.newGame(902);
  const target = C.targetForDrink('boya', null);
  const order = {
    type: 'walkin', targetCup: target, cup: null, customer: { vip: false },
    patience: 50, patienceMax: 90, quality: 100, price: 18, id: 'x'
  };
  const cup = { ...target, tea: 'four' };
  const r = C.scoreCup(s, order, cup);
  assert.equal(r.coreWrong, true);
  assert.ok(r.rating <= 3.5);
  assert.equal(r.tips, 0);
});

test('employee candidates can only be generated once per day even if emptied', () => {
  const s = C.newGame(903);
  s.flags.staffHiring = true;
  s.cash = 10000;
  const first = C.refreshCandidates(s);
  assert.equal(first.length, 3);
  for (let i = 0; i < 3; i++) {
    assert.equal(C.hireStaff(s, 0).ok, true);
  }
  assert.equal(s.staff.candidates.length, 0);
  const second = C.refreshCandidates(s);
  assert.equal(second.length, 0, 'same-day refresh must not re-roll');
});

test('waste choice can only be applied once', () => {
  const s = C.newGame(904);
  s.clock.minute = 1199;
  C.tick(s, 1);
  assert.equal(s.phase, 'closing');
  const first = C.chooseWaste(s, 'recycle');
  assert.equal(first.ok, true);
  const cashAfter = s.cash;
  const second = C.chooseWaste(s, 'discard');
  assert.equal(second.ok, false);
  assert.equal(s.cash, cashAfter);
  assert.equal(s.closing.wasteChoice, 'recycle');
});
