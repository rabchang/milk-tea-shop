const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

test('R&D staff expansion nodes raise the roster cap', () => {
  const s = C.newGame(1201);
  s.cash = 5000;
  const before = s.staff.max;
  assert.equal(C.buyResearch(s, 'permit_staff').ok, true);
  assert.equal(C.buyResearch(s, 'staff_cap1').ok, true);
  assert.equal(s.staff.max, before + 2);
  assert.equal(C.buyResearch(s, 'staff_cap2').ok, true);
  assert.equal(s.staff.max, before + 4);
  assert.equal(s.flags.staffCap1, true);
  assert.equal(s.flags.staffCap2, true);
});

test('a staff member can take different stations using their own proficiency', () => {
  const s = C.newGame(1202);
  s.cash = 5000;
  s.flags.staffHiring = true;
  s.staff.candidates = [{
    id: 'cand-multi', name: '阿桃', role: 'maker', roleName: '制茶师',
    skills: { prep: 2, maker: 5, packer: 3, rider: 1, manager: 2 },
    speed: 5, accuracy: 5, wage: 150, stamina: 100
  }];
  assert.equal(C.hireStaff(s, 0).ok, true);
  const staff = s.staff.roster[0];
  assert.equal(C.assignStaff(s, staff.id, 'packer').ok, true);
  assert.equal(staff.station, 'packer');
  assert.equal(C.assignStaff(s, staff.id, 'prep').ok, true);
  assert.equal(staff.station, 'prep');
  assert.equal(C.assignStaff(s, staff.id, 'maker').ok, true);
  assert.equal(staff.station, 'maker');
  assert.equal(C.toggleStaffStation(s, staff.id, 'packer').ok, true);
  assert.ok(staff.stations.includes('maker') && staff.stations.includes('packer'), '可以同时兼两岗');
  assert.equal(C.toggleStaffStation(s, staff.id, 'packer').ok, true);
  assert.equal(staff.stations.includes('packer'), false);
  assert.equal(C.assignStaff(s, staff.id, 'none').ok, true);
  assert.equal(staff.station, 'none');
  assert.deepEqual(staff.stations, []);
});

test('manual cup sequence can be customized; standard order earns the small bonus', () => {
  const s = C.newGame(1203);
  const target = C.targetForDrink('grape', null);
  const order = { type: 'walkin', targetCup: target, customer: { vip: false }, patience: 90, patienceMax: 90, quality: 100, price: 22, id: 'seq' };
  const standard = { ...target, sequence: C.cupFromTarget(target).sequence };
  const custom = { ...target, sequence: [...C.cupFromTarget(target).sequence].reverse() };
  const a = C.scoreCup(s, order, standard);
  const b = C.scoreCup(s, order, custom);
  assert.equal(a.sequenceOk, true);
  assert.equal(b.sequenceOk, false);
  assert.ok(a.sequenceScore > b.sequenceScore);
  assert.ok(a.score >= b.score);
});

test('prep can be started and collected during service', () => {
  const s = C.newGame(1204);
  s.cash = 5000;
  // Make two drinks possible, then open.
  for (const [station, id] of [['tea', 'jasmine'], ['tea', 'four']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    assert.equal(r.ok, true);
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  assert.equal(C.openShop(s).ok, true);
  const t = C.startPrepTask(s, { station: 'tea', ingredientId: 'dahongpao', batches: 1 });
  assert.equal(t.ok, true, t.reason);
  s.clock.minute = t.task.readyAt;
  const c = C.collectPrepTask(s, t.task.id);
  assert.equal(c.ok, true);
  assert.ok(C.availableServings(s, 'dahongpao') > 0);
});
