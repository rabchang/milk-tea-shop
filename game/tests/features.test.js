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

test('shop name can be customized within a safe length', () => {
  const s = C.newGame(1205);
  assert.equal(C.setShopName(s, '  街角茶铺  ').ok, true);
  assert.equal(s.shopName, '街角茶铺');
  assert.equal(C.setShopName(s, '一').ok, false);
  assert.equal(C.setShopName(s, '一二三四五六七八九十一二三').ok, false);
});

test('candidate refresh is free on the first daily visit, then paid and escalating', () => {
  const s = C.newGame(1211);
  s.cash = 1000;
  s.flags.staffHiring = true;
  const free = C.refreshCandidates(s);
  assert.equal(free.length, 3);
  const before = s.cash;
  const cost1 = C.candidateRefreshCost(s);
  const first = C.refreshCandidatesPaid(s);
  assert.equal(first.ok, true, first.reason);
  assert.equal(first.free, false);
  assert.equal(first.cost, cost1);
  assert.equal(s.cash, before - cost1);
  assert.equal(s.staff.paidRefreshes, 1);
  const cost2 = C.candidateRefreshCost(s);
  assert.ok(cost2 > cost1, '付费刷新费用应递增');
  s.cash = 1;
  const poor = C.refreshCandidatesPaid(s);
  assert.equal(poor.ok, false);
  assert.match(poor.reason, /现金不足/);
});

test('temporary staff are hired for the current day and leave at next day', () => {
  const s = C.newGame(1212);
  s.cash = 1000;
  s.flags.staffHiring = true;
  const hired = C.hireTempStaff(s, 'maker');
  assert.equal(hired.ok, true, hired.reason);
  const temp = s.staff.roster[0];
  assert.equal(temp.temporary, true);
  assert.equal(temp.station, 'maker');
  assert.ok(temp.wage > 0 && temp.wage < 180, '兼职日薪应低于正式制茶师');
  C.closeDay(s);
  C.settleDay(s);
  C.nextDay(s);
  assert.equal(s.staff.roster.some(x => x.temporary), false, '兼职次日应离店');
});

test('prep staff automatically start a batch when menu ingredient stock is below 3', () => {
  const s = C.newGame(1213);
  s.cash = 1000;
  s.staff.roster = [{
    id: 'auto-prep', name: '小满', role: 'prep', roleName: '备料员',
    skills: { prep: 4, maker: 1, packer: 1, rider: 1, manager: 1 },
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
    speed: 1, accuracy: 1, wage: 120, stamina: 100,
    station: 'prep', stations: ['prep'], status: 'idle'
  }];
  assert.ok(C.availableServings(s, 'four') < 3);
  C.tick(s, 0.1);
  assert.ok(s.prepTasks.length >= 1, '应自动开始备料');
  assert.ok(s.prepTasks.some(t => t.station === 'tea' || t.station === 'pearl' || t.station === 'fruit' || t.station === 'foam'));
  assert.ok(s.cash < 1000, '自动备料应扣原料成本');
});

test('staff earn role experience and level up their skill', () => {
  const s = C.newGame(1206);
  const staff = {
    id: 'xp-staff', name: '小满', role: 'maker',
    skills: { prep: 1, maker: 1, packer: 1, rider: 1, manager: 1 },
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
    speed: 1, accuracy: 1, station: 'none', stations: [], status: 'idle'
  };
  const level = C.addStaffXp(s, staff, 'maker', 40);
  assert.ok(level && level.to === 2, '40 经验应从 1 级升到 2 级');
  assert.equal(staff.skills.maker, 2);
  assert.equal(staff.speed, 2);
  assert.equal(C.staffSkillProgress(staff, 'maker').xp, 40);
  assert.equal(C.staffSkillProgress(staff, 'maker').skill, 2);
});

test('bank loans add cash, create debt, and can be repaid or auto-settled', () => {
  const s = C.newGame(1207);
  const cash = s.cash;
  const r = C.takeBankLoan(s, 'small');
  assert.equal(r.ok, true, r.reason);
  assert.equal(s.cash, cash + 2000);
  assert.ok(s.debt > 0);
  assert.equal(C.bankOutstanding(s), r.loan.total);
  assert.equal(C.repayBankLoan(s, r.loan.id).ok, true);
  assert.equal(C.bankOutstanding(s), 0);
  assert.equal(s.debt, 0);

  const s2 = C.newGame(1208);
  const loan = C.takeBankLoan(s2, 'small').loan;
  s2.day = loan.dueDay;
  s2.cash = 30000;
  assert.equal(C.closeDay(s2).ok, true);
  const settled = C.settleDay(s2);
  assert.equal(settled.ok, true);
  assert.ok(settled.summary.bankRepaid >= loan.total);
  assert.equal(C.bankOutstanding(s2), 0);
});

test('delivery platforms can choose platform or self rider, and stock-outs are counted', () => {
  const s = C.newGame(1209);
  assert.equal(C.setPlatformRiderMode(s, 'blue', 'self').ok, true);
  assert.equal(s.platforms.blue.riderMode, 'self');
  assert.equal(C.setPlatformRiderMode(s, 'blue', 'platform').ok, true);
  assert.equal(s.platforms.blue.riderMode, 'platform');

  // Keep boba makeable while leaving grape on the menu without cheese/grape stock.
  for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    assert.equal(r.ok, true);
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  C.toggleMenuDrink(s, 'strawberry', false);
  C.toggleMenuDrink(s, 'boya', false);
  const opened = C.openShop(s);
  assert.equal(opened.ok, true, opened.reason);
  assert.ok(s.stats.stockoutLost > 0, '缺料饮品应产生缺货流失');
  assert.ok(s.stats.stockoutRevenue > 0);
  assert.ok(s.stats.stockoutByDrink.grape > 0);
  C.closeDay(s);
  const settled = C.settleDay(s);
  assert.ok(settled.summary.stockoutLost > 0);
});

test('early close is allowed during service and records unfinished orders as lost', () => {
  const s = C.newGame(1210);
  for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  assert.equal(C.openShop(s).ok, true);
  const closed = C.closeDay(s);
  assert.equal(closed.ok, true);
  assert.equal(s.phase, 'closing');
  assert.ok(s.clock.paused);
});
