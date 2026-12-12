const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const Data = require('../js/data.js');

// 构造一名员工；station 既决定角色也决定默认排班。
function staffMember(id, station, skills, wage) {
  const all = { prep: 1, maker: 1, packer: 1, rider: 1, manager: 1, ...skills };
  return {
    id, name: id, role: station, roleName: '店员', skills: all,
    xp: { prep: 0, maker: 0, packer: 0, rider: 0, manager: 0 },
    speed: all.maker, accuracy: all.maker, wage, stamina: 100,
    station, stations: [station], status: 'idle'
  };
}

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
  assert.equal(s.stats.bankInterest, 10, '提前还款的利息应进入当日成本');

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

test('delivery platforms can choose platform or self rider', () => {
  const s = C.newGame(1209);
  assert.equal(C.setPlatformRiderMode(s, 'blue', 'self').ok, true);
  assert.equal(s.platforms.blue.riderMode, 'self');
  assert.equal(C.setPlatformRiderMode(s, 'blue', 'platform').ok, true);
  assert.equal(s.platforms.blue.riderMode, 'platform');
});

test('opening the shop no longer pre-charges stock-out losses', () => {
  const s = C.newGame(1215);
  // 只备波霸奶茶的料：另外三款在售饮品一时做不出来。
  for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    assert.equal(r.ok, true, r.reason);
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  const opened = C.openShop(s);
  assert.equal(opened.ok, true, opened.reason);
  assert.equal(opened.plan.length, opened.actual.walkinOrders, '按实际客流排满订单，不因缺料丢单');
  assert.equal(opened.plan.length, s.service.planStats.total, '实际排单数应与 planStats 一致');
  assert.equal(s.stats.lost, 0, '刚开门不应有流失');
  assert.equal(s.stats.stockoutLost, 0, '刚开门不应扣缺料流失');
  assert.equal(s.orders.length, 0, '订单要等顾客到店才生成');

  // 顾客到店点单：做不出来的饮品也照样排队等备料，而不是被直接记成流失。
  let starved = null;
  for (let i = 0; i < 120 && !starved && s.phase === 'service'; i++) {
    C.tick(s, 1);
    starved = s.orders.find(o => o.status === 'queued' && !C.canConsumeCup(s, o.targetCup).ok) || null;
  }
  assert.ok(starved, '应有缺料订单留在队列里等备料');
  const lostBefore = s.stats.lost;
  assert.equal(s.stats.stockoutLost, 0, '耐心没结束前不算缺料流失');

  // 耐心耗尽才流失，并单独记一笔缺料流失。
  starved.patience = 0.5;
  C.tick(s, 1);
  assert.equal(starved.status, 'lost');
  assert.equal(starved.lostReason, 'stockout');
  assert.equal(s.stats.lost, lostBefore + 1);
  assert.ok(s.stats.stockoutLost >= 1);
  assert.ok(s.stats.stockoutRevenue > 0);
  assert.ok(s.stats.stockoutByDrink[starved.drinkId] > 0);

  // 日结摘要照旧带上缺料流失这一项。
  assert.equal(C.closeDay(s).ok, true);
  const settled = C.settleDay(s);
  assert.ok(settled.summary.stockoutLost >= 1);
});

test('a stock-out order served within patience is delivered, not lost', () => {
  const s = C.newGame(1216);
  for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    assert.equal(r.ok, true, r.reason);
    s.clock.minute = r.task.readyAt;
    C.collectPrepTask(s, r.task.id);
  }
  assert.equal(C.openShop(s).ok, true);

  let starved = null;
  for (let i = 0; i < 120 && !starved && s.phase === 'service'; i++) {
    C.tick(s, 1);
    starved = s.orders.find(o => o.status === 'queued' && !C.canConsumeCup(s, o.targetCup).ok) || null;
  }
  assert.ok(starved, '应有缺料订单在等');
  assert.ok(starved.patience > 0, '顾客应该还在耐心内等着');

  // 营业中回后厨补料，把这一杯缺的原料备出来。
  const target = starved.targetCup;
  const ids = [target.tea, target.milk, target.foam, target.fruit]
    .concat(target.toppings || [], target.syrup || []).filter(Boolean);
  for (const id of Array.from(new Set(ids))) {
    const station = C.prepStationFor(id);
    if (!station) continue;
    const started = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    assert.equal(started.ok, true, '补料失败 ' + id + ': ' + started.reason);
    s.clock.minute = started.task.readyAt;
    assert.equal(C.collectPrepTask(s, started.task.id).ok, true);
  }
  assert.equal(C.canConsumeCup(s, target).ok, true, '补料后这一杯应该能做了');

  const served = C.serveManual(s, starved.id, C.cupFromTarget(target));
  assert.equal(served.ok, true, served.reason);
  assert.equal(starved.status, 'done');
  assert.equal(s.stats.lost, 0, '耐心内补齐并出杯不应算流失');
  assert.equal(s.stats.stockoutLost, 0);
  assert.equal(s.stats.served, 1);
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

test('manager buffs only apply while scheduled on the management station', () => {
  const s = C.newGame(1217);
  const none = C.managerEffects(s);
  assert.equal(none.skill, 0);
  assert.equal(none.errorCut, 0);
  assert.equal(none.wageDiscount, 0);

  const mgr = staffMember('mgr', 'manager', { manager: 5 }, 320);
  s.staff.roster = [mgr];
  const eff = C.managerEffects(s);
  assert.equal(eff.skill, 5);
  assert.ok(Math.abs(eff.errorCut - .04) < 1e-9, '5 级店长出错率应 −4 个百分点');
  assert.ok(Math.abs(eff.staminaDrain - .4) < 1e-9);
  assert.ok(Math.abs(eff.staminaRecover - .4) < 1e-9);
  assert.ok(Math.abs(eff.wageDiscount - .1) < 1e-9);
  assert.ok(Math.abs(eff.wasteDiscount - .1) < 1e-9);
  assert.ok(Math.abs(eff.repShield - .5) < 1e-9);
  assert.ok(Math.abs(eff.platformRecover - .05) < 1e-9);

  // 排到制作岗就不再算管理加成。
  mgr.station = 'maker';
  mgr.stations = ['maker'];
  assert.equal(C.managerEffects(s).skill, 0);
});

test('manager cuts daily wages and waste handling cost', () => {
  const s = C.newGame(1218);
  s.cash = 5000;
  s.staff.roster = [
    staffMember('mk', 'maker', { maker: 3 }, 150),
    staffMember('mgr', 'manager', { manager: 5 }, 320)
  ];
  const t = C.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
  s.clock.minute = t.task.readyAt;
  C.collectPrepTask(s, t.task.id);
  const waste = C.wasteOptions(s);
  assert.equal(waste.recycle.baseCost, 8 + Math.ceil(waste.servings * .4));
  assert.equal(waste.recycle.cost, Math.round(waste.recycle.baseCost * .9), '店长应将废料处理费打折 10%');
  assert.ok(waste.recycle.cost < waste.recycle.baseCost);

  assert.equal(C.closeDay(s).ok, true);
  assert.equal(s.closing.wageGross, 470);
  assert.equal(s.closing.wageDiscount, 47, '店长应将总工资打折 10%');
  assert.equal(s.closing.wages, 423);
  assert.equal(s.stats.wages, 423);
  C.chooseWaste(s, 'recycle');
  assert.equal(s.closing.wasteCost, waste.recycle.cost);
  const settled = C.settleDay(s);
  assert.equal(settled.summary.wageGross, 470);
  assert.equal(settled.summary.wageDiscount, 47);
  assert.equal(settled.summary.wages, 423);
});

test('manager cuts staff stamina drain and speeds up recovery', () => {
  // 备料收取任务时扣体力：1 点，店长 5 级 → 0.6 点。
  const drain = (withManager) => {
    const s = C.newGame(withManager ? 1221 : 1222);
    const cook = staffMember('cook', 'prep', { prep: 3 }, 120);
    s.staff.roster = withManager ? [cook, staffMember('mgr', 'manager', { manager: 5 }, 320)] : [cook];
    const t = C.startPrepTask(s, { station: 'tea', ingredientId: 'four', batches: 1 });
    s.clock.minute = t.task.readyAt;
    C.tick(s, 1);
    return s.staff.roster[0].stamina;
  };
  assert.ok(Math.abs(drain(false) - 99) < 1e-9);
  assert.ok(Math.abs(drain(true) - 99.4) < 1e-9, '体力消耗应 −40%');

  // 休息恢复：每秒 4 点，店长 5 级 → 每秒 5.6 点。
  const recover = (withManager) => {
    const s = C.newGame(withManager ? 1223 : 1224);
    s.phase = 'service';
    s.clock.minute = 600;
    const cook = staffMember('cook', 'prep', { prep: 3 }, 120);
    cook.status = 'break';
    cook.stamina = 0;
    s.staff.roster = withManager ? [cook, staffMember('mgr', 'manager', { manager: 5 }, 320)] : [cook];
    C.tick(s, 1);
    return s.staff.roster[0].stamina;
  };
  assert.ok(Math.abs(recover(false) - 5) < 1e-9);
  assert.ok(Math.abs(recover(true) - 7) < 1e-9, '体力恢复应 +40%');
});

test('manager softens reputation damage from bad reviews', () => {
  const badCupOrder = () => {
    const target = C.targetForDrink('boya', null);
    return {
      id: 'bad1', type: 'walkin', drinkId: 'boya', targetCup: target,
      cup: {
        size: '中杯', sugar: 0, ice: 'more', tea: 'four', milk: null,
        foam: null, fruit: null, toppings: [], syrup: null, extraTopping: null, sequence: []
      },
      customer: { vip: false, name: '客人' }, patience: 0, patienceMax: 90,
      quality: 0, price: 18, errors: [], status: 'queued', createdAt: 600
    };
  };
  const plain = C.newGame(1225);
  const bad = C.reviewOrder(plain, badCupOrder());
  assert.ok(bad.rating < 3.5, '这杯应算差评');
  const buffed = C.newGame(1226);
  buffed.staff.roster = [staffMember('mgr', 'manager', { manager: 5 }, 320)];
  const same = C.reviewOrder(buffed, badCupOrder());
  assert.equal(same.rating, bad.rating);
  assert.ok(buffed.rep > plain.rep, '有店长时差评对口碑的冲击应更小，' + plain.rep + ' vs ' + buffed.rep);
});

test('orders stop before closing time and the shop finishes the queue first', () => {
  const prepBoba = (s) => {
    for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
      const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
      s.clock.minute = r.task.readyAt;
      C.collectPrepTask(s, r.task.id);
    }
  };
  const bobaOnly = (seed) => {
    const s = C.newGame(seed);
    prepBoba(s);
    assert.equal(C.openShop(s).ok, true);
    return s;
  };
  const s = bobaOnly(1230);
  const lastAt = Math.max.apply(null, s.service.plan.map(p => p.at));
  assert.ok(lastAt <= C._debug.LAST_ORDER_MIN, '最后一单应在停止接单之前，实际 ' + lastAt);

  // 最后点单时间过后不再进新客。
  s.clock.minute = C._debug.LAST_ORDER_MIN + 1;
  const before = s.orders.length;
  C.tick(s, 1);
  assert.equal(s.orders.length, before, '停止接单后不应再出现新订单');

  // 有一位客人已经在排队：20:00 不立刻打烊，先收尾。
  s.clock.minute = 606;
  C.tick(s, .5);
  const live = s.orders.filter(o => !['done', 'lost'].includes(o.status));
  assert.ok(live.length > 0, '应有已到店的客人');
  s.clock.minute = C._debug.CLOSE_MIN;
  C.tick(s, .5);
  assert.equal(s.phase, 'service', '20:00 后应先收尾而不是立刻打烊');

  // 客人都走了（或做完了）才真正打烊。
  s.orders.forEach(o => { if (o.status === 'queued' || o.status === 'making') o.patience = 0.05; });
  C.tick(s, .5);
  assert.equal(s.phase, 'closing', '队列清空后应进入打烊');

  // 收尾也有上限：超过 closeGraceMin 后即使还有单也强制打烊。
  const s2 = bobaOnly(1231);
  s2.clock.minute = 606;
  C.tick(s2, .5);
  assert.ok(s2.orders.some(o => !['done', 'lost'].includes(o.status)));
  s2.clock.minute = C._debug.CLOSE_MIN + C._debug.CLOSE_GRACE_MIN + 1;
  C.tick(s2, .1);
  assert.equal(s2.phase, 'closing', '收尾超时后应强制打烊');

  // 晚开门：订单从开门之后才开始排，不会把一整天的单一次性刷出来。
  const late = C.newGame(1232);
  prepBoba(late);
  late.clock.minute = 700;
  const lateOpen = C.openShop(late);
  assert.equal(lateOpen.ok, true, lateOpen.reason);
  const lateFirst = Math.min.apply(null, lateOpen.plan.map(p => p.at));
  assert.ok(lateFirst >= 705, '晚开门应从开门后才来客人，实际 ' + lateFirst);

  // 太晚就不开了（最后点单前至少留 10 分钟）。
  const tooLate = C.newGame(1233);
  prepBoba(tooLate);
  tooLate.clock.minute = C._debug.LAST_ORDER_MIN - 5;
  assert.equal(C.openShop(tooLate).ok, false, '最后点单前 10 分钟内不应再开门');
});

test('a wider menu and new releases bring more traffic and get picked more', () => {
  const s = C.newGame(1240);
  const base = C.forecast(s);
  const extra = Data.DRINKS.filter(d => d.unlock !== 'starter').slice(0, 8);
  assert.equal(extra.length, 8);
  for (const d of extra) {
    s.research.drinks.push(d.id);
    s.menu.push({ drinkId: d.id, price: d.price, deliveryPrice: d.price + 2, active: true });
  }
  const wide = C.forecast(s);
  assert.ok(wide.menuBreadth > 1, '菜单变宽应有客流加成');
  assert.ok(wide.walkins > base.walkins, '更多在售款应带来更多客流');
  assert.ok(wide.conversion > base.conversion, '菜单宽度应提升转化');
  assert.ok(wide.expectedOrders > base.expectedOrders);

  const novelty = extra.slice(0, 3).map(d => d.id);
  novelty.forEach(id => { s.research.newDrinkDay[id] = s.day; });
  const fresh = C.forecast(s);
  assert.equal(fresh.novelty.length, 3);
  assert.ok(fresh.walkins > wide.walkins, '新品上架应额外带客');
  const id = novelty[0];
  const wFresh = fresh.byDrink.find(x => x.drinkId === id).weight;
  const wWide = wide.byDrink.find(x => x.drinkId === id).weight;
  assert.ok(wFresh > wWide, '新品点单权重应更高');

  s.day += 4;
  assert.equal(C.forecast(s).novelty.length, 0, '新品期过后加成消失');
});

test('researching a new drink records its release day', () => {
  const s = C.newGame(1241);
  assert.equal(C.buyResearch(s, 'tea_adv').ok, true);
  assert.equal(C.buyResearch(s, 'fruit_tropical').ok, true);
  assert.equal(C.buyResearch(s, 'pack_heytea1').ok, true);
  const node = Data.RESEARCH.find(n => n.id === 'pack_heytea1');
  node.unlocks.drinks.forEach(id => assert.ok(s.research.newDrinkDay[id] >= 1, id + ' 应记录上架日'));
  assert.ok(C.noveltyDrinks(s).length >= 1);
});

test('settlement reports gross profit, fixed costs and per-drink sales', () => {
  const s = C.newGame(1250);
  s.cash = 5000;
  for (const [station, id] of [
    ['tea', 'four'], ['tea', 'jasmine'], ['tea', 'dahongpao'],
    ['foam', 'cheese'], ['pearl', 'blackpearl'], ['fruit', 'grape'], ['fruit', 'strawberry']
  ]) {
    const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
    s.clock.minute = Math.max(s.clock.minute, r.task.readyAt);
    C.collectPrepTask(s, r.task.id);
  }
  assert.equal(C.openShop(s).ok, true);
  let order = null;
  for (let i = 0; i < 40 && !order && s.phase === 'service'; i++) {
    C.tick(s, 1);
    order = s.orders.find(o => o.status === 'queued' && C.canConsumeCup(s, o.targetCup).ok) || null;
  }
  assert.ok(order, '应有可做的订单');
  assert.equal(C.serveManual(s, order.id, C.cupFromTarget(order.targetCup)).ok, true);
  C.closeDay(s);
  const sum = C.settleDay(s).summary;
  assert.ok(sum.revenue > 0);
  assert.equal(sum.income, sum.revenue + sum.tips);
  assert.equal(sum.variableCosts, sum.prepCost + sum.serveCost + sum.platformFees);
  assert.ok(Math.abs(sum.grossProfit - (sum.income - sum.variableCosts)) < 1e-9);
  assert.equal(sum.fixedCosts, sum.wages + sum.rent + sum.wasteCost);
  assert.ok(Math.abs(sum.profit - (sum.grossProfit - sum.fixedCosts)) < 1e-9);
  assert.ok(Number.isFinite(sum.grossMargin));
  assert.ok(Math.abs(sum.grossMargin - sum.grossProfit / sum.income) < 1e-9);
  const sale = sum.drinkSales.find(x => x.drinkId === order.drinkId);
  assert.ok(sale, '应有单品销量记录');
  assert.equal(sale.cups, 1);
  assert.ok(sale.gross > 0 && sale.marginPct > 0);
  // 外卖成本应包含包装
  assert.ok(C.drinkCost(order.drinkId, true) > C.drinkCost(order.drinkId, false));
});

test('environment research raises traffic, patience, price tolerance and staff speed', () => {
  const s = C.newGame(1300);
  s.cash = 10000;
  const base = C.forecast(s);
  const boya = { targetCup: C.targetForDrink('boya', null) };
  const baseMake = C._debug.makeSeconds(s, boya, { skills: { maker: 3 }, stamina: 100 });
  assert.equal(C.envEffects(s).score, 0);

  for (const id of ['env_lamp1', 'env_seat1', 'env_plant1', 'env_music1']) {
    assert.equal(C.buyResearch(s, id).ok, true, id);
  }
  const eff = C.envEffects(s);
  assert.equal(eff.score, 4);
  assert.equal(eff.levels.seating, 1);
  assert.ok(eff.patienceMult > 1);
  assert.ok(eff.staffSpeed > 1);
  assert.ok(C.forecast(s).walkins > base.walkins, '座位应带来更多客流');
  assert.ok(C._debug.makeSeconds(s, boya, { skills: { maker: 3 }, stamina: 100 }) < baseMake, '音乐应加快出杯');

  // 价格容忍：同样涨价，环境好的店预计卖得更多。
  C.setPrice(s, 'grape', { price: 28 });
  const withEnv = C.priceImpact(s, 'grape');
  const plain = C.newGame(1301);
  plain.cash = 10000;
  C.setPrice(plain, 'grape', { price: 28 });
  assert.ok(withEnv.cups > C.priceImpact(plain, 'grape').cups, '绿植环境应撑住高价销量');
});

test('crafting time depends on drink complexity, skill and fatigue', () => {
  const s = C.newGame(1310);
  const simple = { targetCup: C.targetForDrink('boya', null) };
  const complex = { targetCup: C.targetForDrink('grape', null) };
  const mid = { skills: { maker: 3 }, stamina: 100 };
  const tSimple = C._debug.makeSeconds(s, simple, mid);
  const tComplex = C._debug.makeSeconds(s, complex, mid);
  assert.ok(tComplex > tSimple * 1.4, '复杂饮品应明显更慢');
  assert.ok(C._debug.makeSeconds(s, complex, { skills: { maker: 5 }, stamina: 100 }) <
    C._debug.makeSeconds(s, complex, { skills: { maker: 1 }, stamina: 100 }), '熟练度越高越快');
  assert.ok(C._debug.makeSeconds(s, complex, { skills: { maker: 3 }, stamina: 15 }) > tComplex, '疲劳会拖慢出杯');
});

test('staff candidates have role-biased skills and skill-based wages', () => {
  const s = C.newGame(1311);
  s.flags.staffHiring = true;
  s.cash = 10000;
  const list = C.refreshCandidates(s);
  assert.equal(list.length, 3);
  for (const c of list) {
    const primary = c.skills[c.role];
    assert.ok(primary >= 3 && primary <= 5, c.id + ' 主岗熟练度应在 3-5');
    const secondary = Object.keys(c.skills)
      .filter(k => k !== c.role)
      .reduce((best, k) => Math.max(best, c.skills[k]), 0);
    assert.ok(secondary >= 2 && secondary <= 4, c.id + ' 第二岗位应在 2-4');
    for (const [k, v] of Object.entries(c.skills)) {
      if (k !== c.role) assert.ok(v >= 1 && v <= 4, c.id + ' ' + k + ' 熟练度越界');
    }
    // 工资 = 基础 + 主岗溢价 + 第二岗溢价 + 随机溢价，与能力挂钩。
    const role = Data.STAFF_ROLES.find(r => r.id === c.role);
    const expected = role.baseWage + (primary - 3) * 22 + (secondary - 3) * 10;
    assert.ok(c.wage >= expected - 16, c.id + ' 工资低于公式下限: ' + c.wage + ' vs ' + expected);
    assert.ok(c.wage <= expected + 21, c.id + ' 工资高于公式上限: ' + c.wage + ' vs ' + expected);
  }
});

test('price impact shows how price changes daily sales', () => {
  const s = C.newGame(1330);
  const base = C.priceImpact(s, 'grape');
  assert.equal(base.price, 22);
  assert.ok(base.cups > 0);
  assert.equal(base.price, base.suggested);
  assert.ok(Math.abs(base.delta) < 1e-9, '建议价下销量变化应为 0');

  assert.equal(C.setPrice(s, 'grape', { price: 32 }).ok, true);
  const pricey = C.priceImpact(s, 'grape');
  assert.ok(pricey.cups < base.cups, '涨价应减少预计销量');
  assert.ok(pricey.delta < 0);
  assert.equal(C.setPrice(s, 'grape', { price: 17 }).ok, true);
  const cheap = C.priceImpact(s, 'grape');
  assert.ok(cheap.cups > base.cups, '降价应增加预计销量');
  assert.ok(cheap.delta > 0);
  assert.ok(cheap.position === '偏便宜' || cheap.position === '很便宜');
});

test('reputation sub-scores react to recipe, wait and price', () => {
  const target = C.targetForDrink('boya', null);
  const makeOrder = (over) => ({
    id: 'r1', type: 'walkin', drinkId: 'boya', targetCup: target,
    cup: Object.assign({}, target), customer: { vip: false }, patience: 90, patienceMax: 90,
    quality: 100, price: 18, errors: [], status: 'queued', createdAt: 600, ...(over || {})
  });
  const s = C.newGame(1320);
  s.repParts = { taste: 95, speed: 95, service: 95, value: 95 };
  const good = C.reviewOrder(s, makeOrder());
  assert.ok(good.parts, '评价应带细项');
  assert.ok(good.parts.taste > 90, '配方正确口味应高分');
  const afterGood = s.repParts.taste;
  const bad = C.reviewOrder(s, makeOrder({ id: 'r2', cup: { ...target, tea: 'four' } }));
  assert.ok(bad.parts.taste < good.parts.taste, '做错茶底口味细项应下降');
  assert.ok(s.repParts.taste < afterGood, '做错后口味细项下降');

  const pricey = C.reviewOrder(C.newGame(1321), makeOrder({ price: 33 }));
  const cheap = C.reviewOrder(C.newGame(1322), makeOrder({ price: 12 }));
  assert.ok(cheap.parts.value > pricey.parts.value, '定价便宜性价比更高');
});

test('customer patience is generous enough to prep and serve', () => {
  const prepBoba = (s) => {
    for (const [station, id] of [['tea', 'dahongpao'], ['pearl', 'blackpearl']]) {
      const r = C.startPrepTask(s, { station, ingredientId: id, batches: 1 });
      s.clock.minute = r.task.readyAt;
      C.collectPrepTask(s, r.task.id);
    }
  };
  const s = C.newGame(1400);
  prepBoba(s);
  assert.equal(C.openShop(s).ok, true);
  let order = null;
  for (let i = 0; i < 20 && !order; i++) { C.tick(s, 1); order = s.orders[0] || null; }
  assert.ok(order, '应有客人到店');
  const range = order.customer.vip ? [30, 50] : [40, 65];
  assert.ok(order.patienceMax >= range[0] && order.patienceMax <= range[1], '耐心应在 ' + range.join('–') + ' 分钟内，实际 ' + order.patienceMax);
  assert.ok(order.patience > order.patienceMax - 5, '到店时耐心应接近满值');

  // 每位顾客的耐心在区间内随机波动。
  for (let i = 0; i < 80; i++) C.tick(s, 1);
  const patiences = s.orders.filter(o => o.type === 'walkin').map(o => o.patienceMax);
  assert.ok(patiences.length >= 2, '应有多个堂食顾客');
  assert.ok(new Set(patiences).size >= 2, '顾客耐心应随机波动，实际 ' + JSON.stringify(patiences));

  // 外卖交付窗口 60 游戏分钟。
  const s2 = C.newGame(1401);
  s2.cash = 5000;
  prepBoba(s2);
  assert.equal(C.buyResearch(s2, 'platform_blue').ok, true);
  assert.equal(C.setPlatform(s2, 'blue', true).ok, true);
  assert.equal(C.openShop(s2).ok, true);
  let delivery = null;
  for (let i = 0; i < 60 && !delivery; i++) {
    C.tick(s2, 1);
    delivery = s2.orders.find(o => o.type === 'delivery') || null;
  }
  assert.ok(delivery, '应有外卖订单');
  assert.equal(delivery.deadline - delivery.createdAt, 60, '外卖交付窗口应为 60 分钟');
});
