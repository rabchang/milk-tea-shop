const test = require('node:test');
const assert = require('node:assert/strict');
const Data = require('../js/data.js');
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

test('staff cup making is fast enough for the shortest customer patience', () => {
  const s = C.newGame(905);
  const maker = { skills: { maker: 3 }, stamina: 100 };
  const ids = ['boya', 'boba', 'grape', 'strawberry']; // 初始 4 款：从简单茶底到水果奶盖
  const seconds = ids.map(id => C._debug.makeSeconds(s, { targetCup: C.targetForDrink(id, null) }, maker));
  // 最短耐心（游戏分钟）换算成真实秒；一杯最多吃掉一半，剩下留给排队和打包。
  const halfShortestPatience = Data.BALANCE.patience.walkin[0] / C._debug.GMPS / 2;
  seconds.forEach((sec, i) => {
    assert.ok(sec <= halfShortestPatience,
      ids[i] + ' 单杯 ' + sec.toFixed(2) + ' 秒，超过最短耐心一半 ' + halfShortestPatience + ' 秒');
  });
  // 也别快到没有制作过程，熟练度和设备升级才有意义。
  assert.ok(Math.max(...seconds) >= 3, '最复杂的初始饮品应仍能看出制作耗时');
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
