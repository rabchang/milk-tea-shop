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
  const STAFF_ROLES = D.STAFF_ROLES || [];
  const CAMPAIGNS = D.CAMPAIGNS || [];
  const WEATHERS = D.WEATHERS || [];
  const EVENTS = D.EVENTS || [];
  const B = D.BALANCE || {};
  const LABELS = D.LABELS || {};
  const ING = Object.fromEntries(INGREDIENTS.map(x => [x.id, x]));
  const DRINK = Object.fromEntries(DRINKS.map(x => [x.id, x]));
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
  const MAX_LOANS = num(B.maxDebtLoans, 4);
  const LOAN_AMOUNT = num(B.loanAmount, 500);
  const LOAN_INTEREST = num(B.loanInterest, 0.05);
  const BANK = B.bank || {};
  const BANK_OFFERS = Array.isArray(BANK.offers) ? BANK.offers : [];
  const STAFF_XP = B.staff && B.staff.xp ? B.staff.xp : { maker: 12, packer: 8, rider: 10, prep: 6, manager: 5 };
  const STAFF_XP_THRESHOLDS = B.staff && Array.isArray(B.staff.xpThresholds) ? B.staff.xpThresholds : [0, 40, 100, 180, 280];
  const TEMP_WAGE_MULT = Math.max(.1, num(B.staff && B.staff.tempWageMult, .72));
  const TEMP_SKILL_MIN = clamp(num(B.staff && B.staff.tempSkillMin, 2), 1, 5);
  const TEMP_SKILL_MAX = clamp(num(B.staff && B.staff.tempSkillMax, 4), TEMP_SKILL_MIN, 5);
  const AUTO_PREP_BELOW = Math.max(1, num(B.staff && B.staff.autoPrepBelow, 3));
  const AUTO_PREP_BATCHES = clamp(num(B.staff && B.staff.autoPrepBatches, 1), 1, 3);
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
  function round(n) { return Math.round(n); }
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
      cash: START_CASH,
      debt: 0,
      rep: 60,
      weatherId: (D.INITIAL && D.INITIAL.weatherId) || (WEATHERS[0] && WEATHERS[0].id) || 'sunny',
      eventId: null,
      clock: { minute: PREP_START, paused: false },
      research: {
        nodes: [],
        ingredients: starterIngredients(),
        drinks: starterDrinks(),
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
      service: { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0 },
      closing: { wasteChoice: null, wages: 0, rent: RENT, wasteCost: 0, leftovers: 0, loans: 0, bankRepaid: 0 },
      stats: {
        served: 0, lost: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
        reviews: [], totalWait: 0, byDrink: {}, deliveries: 0, lateDeliveries: 0,
        wasteCups: 0, prepCost: 0, serveCost: 0, wages: 0, platformFees: 0,
        orders: 0, walkinOrders: 0, deliveryOrders: 0, campaignOrders: 0,
        stockoutLost: 0, stockoutRevenue: 0, stockoutByDrink: {},
        history: []
      },
      totals: { served: 0, revenue: 0, profit: 0, losses: 0, days: 0 },
      flags: { tutorialDone: false, endingSeen: false, staffHiring: false, staffCap1: false, staffCap2: false, platformBlue: false, platformYellow: false },
      settings: { sound: true, motion: true }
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
      teaQuality: lv.brew * 3,
      sealSpeed: 1 + lv.sealer * .15,
      errorReduce: lv.sealer * .05,
      shelfMult: 1 + lv.fridge * .4,
      stations: 1 + lv.station,
      bagCapacity: 1 + lv.bag,
      deliverySpeed: 1 + lv.bag * .12
    };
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
      if (!state.research.drinks.includes(id)) state.research.drinks.push(id);
      if (!state.menu.some(m => m.drinkId === id)) {
        const d = drinkDef(id);
        state.menu.push({ drinkId: id, price: d ? d.price : 20, deliveryPrice: (d ? d.price : 20) + 2, active: true });
      }
    });
    (u.flags || []).forEach(f => { state.flags[f] = true; });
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
    return state.batches.filter(b => b.ingredientId === ingredientId && b.servings > 0);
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
    const cost = num(i.cost, 0) * num(i.yield, 1) * batches;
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
          cost: num(item?.cost, 0) * num(item?.yield, 1) * AUTO_PREP_BATCHES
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
        s.stamina = clamp(s.stamina - 1, 0, 100);
        addStaffXp(state, s, 'prep', num(STAFF_XP.prep, 6));
      } else if (s.status === 'working') {
        s.status = 'idle';
      }
    }
    // 余料低于阈值时自动补一锅；每名备料工每个 tick 最多发起一单。
    for (let i = 0; i < cooks.length; i++) {
      const started = autoStartPrepFor(state);
      if (!started) break;
      cooks[i].status = 'working';
    }
  }
  let batchSeq = 0;
  function expireBatches(state) {
    const before = state.batches.length;
    state.batches = state.batches.filter(b => b.expiresAt > now(state) && b.servings > 0);
    return before - state.batches.length;
  }
  function prepTaskStatus(state, task) {
    const p = prepTaskProgress(state, task);
    if (p < 1) return 'brewing';
    if (now(state) <= task.readyAt + 4) return 'perfect';
    if (now(state) <= task.readyAt + 10) return 'good';
    return 'late';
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
    return state.campaigns.reduce((s, c) => s + num(c.fixedTraffic, 0) + num(c.traffic, 0), 0);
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
  function conversion(state) {
    const stars = starsForRep(state.rep);
    const count = activeMenu(state).length;
    return clamp(1.15 - .45 * (priceIndex(state) - 1) + (stars - 3) * .04 + Math.min(.08, Math.max(0, count - 4) * .01), .25, 1.2);
  }
  function baseWalkIns(state) {
    const stars = starsForRep(state.rep);
    const ev = eventObj(state);
    const eventAdd = ev ? num(ev.demandAdd, 0) : 0;
    const dem = B.demand || {};
    const raw = (num(dem.walkinBase, 12) + state.day * num(dem.walkinPerDay, 1.35) + (stars - 3) * num(dem.starTrafficWeight, 4) + campaignTraffic(state) + eventAdd) *
      num(weather(state).demandMult, 1) * (isWeekend(state) ? num(dem.weekendMult, 1.15) : 1) * lateMult(state);
    return Math.max(4, round(raw));
  }
  function deliveryBase(state, platform) {
    const p = state.platforms[platform];
    if (!p || !p.enabled) return 0;
    const ratingMult = clamp(num(p.rating, 5) / 5, .4, 1.1);
    return Math.max(0, round((5 + state.day * .7) * ratingMult * menuAttraction(state)));
  }
  function forecast(state) {
    const walkins = baseWalkIns(state);
    const conv = conversion(state);
    const walkinOrders = Math.max(0, round(walkins * conv));
    const platformOrders = {
      blue: deliveryBase(state, 'blue'),
      yellow: deliveryBase(state, 'yellow')
    };
    const deliveryOrders = platformOrders.blue + platformOrders.yellow;
    const groupBuyOrders = state.campaigns.reduce((s, c) => {
      if (!c.remaining) return s;
      return s + Math.max(0, round(walkins * num(c.orderBoost, .15)));
    }, 0);
    const byDrink = activeMenu(state).map(m => {
      const d = drinkDef(m.drinkId);
      const a = priceAttract(m.price, d.price);
      return { drinkId: m.drinkId, price: m.price, weight: a, cost: foodCost(m.drinkId), margin: m.price - foodCost(m.drinkId) };
    });
    return {
      walkins, conversion: conv, walkinOrders,
      platformOrders, deliveryOrders, groupBuyOrders,
      expectedOrders: walkinOrders + deliveryOrders + groupBuyOrders,
      byDrink, priceIndex: priceIndex(state), stars: starsForRep(state.rep),
      weather: weather(state), event: eventObj(state)
    };
  }
  function setPrice(state, drinkId, patch) {
    const entry = menuEntry(state, drinkId);
    if (!entry) return { ok: false, reason: '菜单中没有这款饮品' };
    if (patch.price != null) {
      const p = num(patch.price, entry.price);
      const d = drinkDef(drinkId);
      if (p < 1) return { ok: false, reason: '价格必须大于 0' };
      if (d && p > d.price * 1.5) return { ok: false, reason: '价格不能超过建议价的 1.5 倍' };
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
    const custom = {
      size: rand(state) < .58 ? '大杯' : '中杯',
      sugar: pick(state, [0, 3, 5, 7, 10]),
      ice: pick(state, ['none', 'less', 'normal', 'more']),
      milk: target.milk,
      toppings: target.toppings.slice(),
      extraTopping: null
    };
    if (target.milk && unlockedMilks.length > 1 && rand(state) < .16) {
      custom.milk = pick(state, unlockedMilks);
    }
    if (rand(state) < .20 && target.toppings.length < 2) {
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
    // Stock can run dry between planning and arrival. That customer cannot
    // order this drink and counts as a stock-out loss at day close.
    if (!canConsumeCup(state, target).ok) {
      recordStockout(state, spec.drinkId, spec.type);
      return null;
    }
    const type = spec.type === 'delivery' ? 'delivery' : 'walkin';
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
      patience: type === 'walkin' ? (spec.vip ? 72 : 90) : 0,
      patienceMax: type === 'walkin' ? (spec.vip ? 72 : 90) : 0,
      deadline: type === 'delivery' ? now(state) + 90 : null,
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
      packed: false
    };
    state.orders.push(order);
    state.stats.orders++;
    if (type === 'delivery') state.stats.deliveryOrders++;
    else state.stats.walkinOrders++;
    if (spec.groupbuy) state.stats.campaignOrders++;
    return order;
  }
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
    // A customer who wanted this drink leaves; count the lost visit once.
    state.stats.lost = num(state.stats.lost, 0) + 1;
  }
  function chooseDrink(state, type) {
    const menu = activeMenu(state);
    if (!menu.length) return null;
    const entries = menu.map(m => {
      const d = drinkDef(m.drinkId);
      const price = type === 'delivery' ? m.deliveryPrice : m.price;
      return { value: m, weight: priceAttract(price, d ? d.price : price) };
    });
    return pickWeighted(state, entries);
  }
  function makePlanItem(state, type, campaign, platform) {
    const entry = chooseDrink(state, type);
    if (!entry) return null;
    const d = drinkDef(entry.drinkId);
    if (!isDrinkMakeable(state, entry.drinkId)) {
      recordStockout(state, entry.drinkId, type);
      return null;
    }
    const custom = customizationFor(state, d, type);
    const target = targetForDrink(entry.drinkId, custom);
    if (!canConsumeCup(state, target).ok) {
      recordStockout(state, entry.drinkId, type);
      return null;
    }
    const total = state.service.plan.length || 1;
    const at = OPEN_MIN + 5 + Math.floor(rand(state) * 555);
    return {
      type, platform: platform || null, campaignId: campaign ? campaign.id : null,
      groupbuy: !!campaign,
      drinkId: entry.drinkId, custom,
      price: orderPrice(state, entry.drinkId, type, custom, campaign),
      at: clamp(at, OPEN_MIN, CLOSE_MIN - 10),
      vip: rand(state) < .14
    };
  }
  function openShop(state) {
    if (state.phase !== 'prep') return { ok: false, reason: '不在准备阶段' };
    if (!activeMenu(state).length) return { ok: false, reason: '至少需要一款在售饮品' };
    if (!activeMenu(state).some(m => isDrinkMakeable(state, m.drinkId))) return { ok: false, reason: '至少需要一款能做出来的饮品（先备料）' };
    const f = forecast(state);
    const openAt = Math.max(OPEN_MIN, now(state));
    if (openAt >= CLOSE_MIN) return { ok: false, reason: '已经错过今天的营业时间' };
    const plan = [];
    const MAX_PLAN = 60;
    const add = (type, campaign, platform) => {
      if (plan.length >= MAX_PLAN) return false;
      const item = makePlanItem(state, type, campaign, platform);
      if (item) plan.push(item);
      return !!item;
    };
    // Regular walk-ins.
    for (let i = 0; i < Math.min(f.walkinOrders, MAX_PLAN); i++) add('walkin', null, null);
    // Platform delivery orders, one platform at a time in proportion to demand.
    const platformPool = [];
    if (state.platforms.blue.enabled) for (let i = 0; i < f.platformOrders.blue; i++) platformPool.push('blue');
    if (state.platforms.yellow.enabled) for (let i = 0; i < f.platformOrders.yellow; i++) platformPool.push('yellow');
    for (const platform of platformPool) add('delivery', null, platform);
    // Campaign orders are additional traffic, not just a discount on base orders.
    for (const campaign of state.campaigns) {
      if (!campaign.remaining) continue;
      let n = Math.min(campaign.remaining, Math.max(0, round(f.walkins * num(campaign.orderBoost, .15))));
      const channel = campaign.channel === 'delivery' ? 'delivery' : 'walkin';
      if (channel === 'delivery' && !state.platforms.blue.enabled && !state.platforms.yellow.enabled) n = 0;
      for (let i = 0; i < n; i++) {
        if (plan.length >= MAX_PLAN) break;
        if (campaign.remaining <= 0) break;
        const platform = channel === 'delivery'
          ? (state.platforms.blue.enabled ? 'blue' : 'yellow')
          : null;
        if (add(channel, campaign, platform)) campaign.remaining--;
      }
    }
    plan.sort((a, b) => a.at - b.at);
    // Spread orders evenly from just after opening so the shop feels alive
    // immediately, rather than waiting on a random first arrival.
    const span = Math.max(1, CLOSE_MIN - OPEN_MIN - 15);
    plan.forEach((item, i) => {
      item.at = OPEN_MIN + 5 + Math.round((i / Math.max(1, plan.length)) * span);
    });
    state.service = { started: true, paused: false, elapsed: 0, plan, planIndex: 0 };
    state.phase = 'service';
    // Do not rewind the clock: opening late shortens the shift and the
    // forecast has already applied the missed-lunch-rush penalty.
    state.clock.minute = openAt;
    state.clock.paused = false;
    state.stats.dayOrdersTarget = plan.length;
    return { ok: true, plan, forecast: f };
  }
  function spawnPlanOrders(state) {
    const svc = state.service;
    if (!svc || !svc.plan) return;
    const t = now(state);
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
    return clamp(1 - (order.deadline - now(state)) / 90, 0, 1);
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
    const score = clamp(coreScore + sizeScore + sugarScore + iceScore + waitScore + quality + sequenceScore - (extraWrong ? 2 : 0), 0, 100);
    let rating = clamp(1 + 4 * score / 100, 1, 5);
    const coreWrong = coreMatches < checks.length;
    if (coreWrong) rating = Math.min(3.5, rating);
    else if (score >= 92) rating = Math.max(rating, 4.7);
    const tips = order.type === 'walkin'
      ? (coreWrong ? 0 : rating >= 4.5 ? (order.customer.vip ? 6 : 3) : rating >= 3.5 ? (order.customer.vip ? 4 : 2) : rating >= 2.5 ? 1 : 0)
      : 0;
    let text;
    if (rating >= 4.6) text = pick(state, ['太好喝了，明天还来。', '这杯的比例刚刚好。', '茶香很干净，珍珠也刚好。', '下次还点这家。']);
    else if (rating >= 3.6) text = pick(state, ['还不错，下次少冰一点。', '味道没问题，就是有点慢。', '正常发挥，包装再稳一点就好了。']);
    else if (rating >= 2.6) text = '和我想的不太一样，不过也能喝。';
    else text = coreWrong ? '这不是我点的那杯……' : '等太久了。';
    return { score: round(score), rating: round(rating * 10) / 10, tips, coreWrong, reasons, text, waitScore: round(waitScore), qualityScore: round(quality), sequenceOk, sequenceScore };
  }
  function reviewOrder(state, order) {
    const cup = order.cup;
    const r = scoreCup(state, order, cup);
    order.review = r;
    order.status = 'done';
    order.reviewAt = now(state);
    state.rep = clamp(state.rep * .92 + (r.rating / 5) * 100 * .08, 0, 100);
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
    if (state.stats.history.length < 80) state.stats.history.push({ day: state.day, orderId: order.id, drinkId: order.drinkId, rating: r.rating, price: order.price, type: order.type });
    return r;
  }
  function loseOrder(state, order, reason) {
    if (order.status === 'lost' || order.status === 'done') return;
    order.status = 'lost';
    order.lostReason = reason || 'patience';
    state.stats.lost++;
    if (order.type === 'delivery' && order.platform && state.platforms[order.platform]) {
      const p = state.platforms[order.platform];
      p.rating = clamp(num(p.rating, 5) - .2, 1, 5);
      state.stats.lateDeliveries++;
    }
    state.rep = clamp(state.rep - (reason === 'closed' ? 1 : 3), 0, 100);
    state.stats.reviews.unshift({ day: state.day, drinkId: order.drinkId, rating: 1, text: reason === 'closed' ? '打烊了还没拿到。' : '等太久，走了。', at: now(state) });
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
      const primarySkill = randInt(state, 3, 5);
      skills[role.id] = primarySkill;
      const second = pick(state, STAFF_STATIONS.filter(id => id !== role.id));
      skills[second] = Math.max(skills[second], randInt(state, 2, 4));
      const base = num(role.baseWage, 150);
      const wage = Math.max(90, base + randInt(state, -20, 50));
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
      wage: Math.max(50, Math.round(num(role.baseWage, 150) * TEMP_WAGE_MULT)),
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
    const wages = state.staff.roster.reduce((s, x) => s + num(x.wage, 0), 0);
    state.closing.wages = wages;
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
    state.bank.loans = bankLoans(state).filter(x => x.id !== loanId);
    return { ok: true, repaid: total };
  }
  function settleBankLoans(state) {
    let repaid = 0;
    let overdue = 0;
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
    return { repaid: Math.round(repaid * 100) / 100, overdue };
  }
  function makeComplexity(target) {
    let n = 0;
    if (target.tea) n++;
    if (target.milk) n++;
    if (target.foam) n++;
    if (target.fruit) n++;
    n += asArray(target.toppings).length;
    if (target.syrup) n++;
    return clamp(.82 + n * .07, .82, 1.3);
  }
  function makeSeconds(state, order, staff) {
    const eff = equipmentEffects(state);
    const skill = staffSkill(staff, 'maker');
    return Math.max(2.2, 26 / skill * makeComplexity(order.targetCup) / eff.sealSpeed);
  }
  function managerBonus(state) {
    return state.staff.roster
      .filter(s => staffOn(s, 'manager'))
      .reduce((best, s) => Math.max(best, staffSkill(s, 'manager') / 5), 0);
  }
  function applyStaffErrors(state, order, staff) {
    const eff = equipmentEffects(state);
    const accuracy = staffSkill(staff, 'maker');
    const chance = clamp(.20 - accuracy * .035 - eff.errorReduce - managerBonus(state) * .04, .01, .2);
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
    addStaffXp(state, staff, 'maker', num(STAFF_XP.maker, 12));
    staff.stamina = clamp(staff.stamina - 2, 0, 100);
    if (staff.stamina <= 0) staff.status = 'break';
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
        s.stamina = clamp(s.stamina + dt * 4, 0, 100);
        if (s.stamina >= 35) s.status = 'idle';
        continue;
      }
      if (s.status !== 'working') s.stamina = clamp(s.stamina + dt * .6, 0, 100);
      if (!staffOn(s, 'maker') || s.status === 'break') continue;
      let current = state.orders.find(o => o.staffId === s.id && o.status === 'making');
      if (!current) {
        const queued = state.orders.filter(o => o.status === 'queued').sort((a, b) => a.createdAt - b.createdAt);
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
          o.patience -= dt;
          if (o.patience <= 0) loseOrder(state, o, 'patience');
        }
      }
      if (o.type === 'delivery' && o.deadline && now(state) > o.deadline && ['queued', 'making', 'packing', 'ready', 'delivering'].includes(o.status)) {
        o.late = true;
        if (o.status === 'queued' && o.patience <= 0) loseOrder(state, o, 'patience');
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
      order.deliveryRemaining = 24 + rand(state) * 12;
    }
  }
  function completeDelivery(state, order) {
    const p = order.platform ? state.platforms[order.platform] : null;
    const cfg = B.delivery || {};
    const platformFee = p ? order.price * (order.platform === 'blue' ? num(cfg.blueFee, .15) : num(cfg.yellowFee, .18)) : 0;
    const riderFee = order.riderId === 'platform' ? num(cfg.platformRiderFee, 3) : 0;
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
      p.rating = clamp(r * .9 + 5 * .1, 1, 5);
    }
    const rider = state.staff.roster.find(s => s.id === order.riderId);
    if (rider) {
      rider.status = 'idle';
      rider.stamina = clamp(rider.stamina - 1, 0, 100);
      addStaffXp(state, rider, 'rider', num(STAFF_XP.rider, 10));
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
      rent: RENT,
      wasteCost: 0,
      leftovers: remaining,
      loans: 0,
      bankRepaid: 0,
      bankOverdue: 0,
      completedAt: now(state)
    };
    return { ok: true, closing: state.closing };
  }
  function wasteOptions(state) {
    const servings = state.batches.reduce((s, b) => s + b.servings, 0);
    return {
      recycle: { cost: 8 + Math.ceil(servings * .4), eco: 8, rep: 1, label: '分类回收' },
      discard: { cost: 0, eco: -6, rep: -1, label: '直接丢弃' },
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
    // Bank loans due today are debited before emergency financing; if cash is
    // short, they roll over with a penalty instead of silently disappearing.
    const bankSettle = settleBankLoans(state);
    state.closing.bankRepaid = bankSettle.repaid;
    state.closing.bankOverdue = bankSettle.overdue;
    // manager experience: one settlement per day.
    state.staff.roster.filter(s => staffOn(s, 'manager')).forEach(s => addStaffXp(state, s, 'manager', num(STAFF_XP.manager, 5)));
    // emergency loans
    let loans = 0;
    while (state.cash < 0 && loans < MAX_LOANS) {
      state.cash += LOAN_AMOUNT;
      state.debt += LOAN_AMOUNT * (1 + LOAN_INTEREST);
      loans++;
    }
    state.closing.loans = loans;
    const revenue = state.stats.revenue;
    const costs = state.stats.prepCost + state.stats.serveCost + state.stats.platformFees + wages + rent + state.closing.wasteCost;
    const profit = revenue + state.stats.tips - costs;
    const summary = {
      day: state.day, revenue, tips: state.stats.tips, costs, profit,
      wages, rent, wasteCost: state.closing.wasteCost,
      prepCost: state.stats.prepCost, serveCost: state.stats.serveCost,
      platformFees: state.stats.platformFees,
      served: state.stats.served, lost: state.stats.lost,
      stockoutLost: num(state.stats.stockoutLost, 0),
      stockoutRevenue: num(state.stats.stockoutRevenue, 0),
      stockoutByDrink: state.stats.stockoutByDrink || {},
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
    state.totals.profit += profit;
    state.totals.losses += state.stats.lost;
    state.totals.days++;
    state.phase = 'settle';
    state.lastSummary = summary;
    state.stats.summary = summary;
    return { ok: true, summary };
  }
  function nextDay(state) {
    if (state.phase !== 'settle' && state.phase !== 'ending') return { ok: false, reason: '请先完成日结' };
    if (state.day >= 15 && state.phase === 'settle') {
      state.phase = 'ending';
      state.flags.endingSeen = true;
      return { ok: true, ending: true, grade: grade(state) };
    }
    state.day++;
    state.phase = 'prep';
    state.clock = { minute: PREP_START, paused: false };
    state.batches = [];
    state.prepTasks = [];
    state.orders = [];
    state.service = { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0 };
    state.closing = { wasteChoice: null, wages: 0, rent: RENT, wasteCost: 0, leftovers: 0, loans: 0, bankRepaid: 0, bankOverdue: 0 };
    state.stats = {
      served: 0, lost: 0, revenue: 0, tips: 0, perfect: 0, good: 0, bad: 0,
      reviews: [], totalWait: 0, byDrink: {}, deliveries: 0, lateDeliveries: 0,
      wasteCups: 0, prepCost: 0, serveCost: 0, wages: 0, platformFees: 0,
      orders: 0, walkinOrders: 0, deliveryOrders: 0, campaignOrders: 0,
      stockoutLost: 0, stockoutRevenue: 0, stockoutByDrink: {},
      history: state.stats.history || []
    };
    state.campaigns.forEach(c => c.daysLeft--);
    state.campaigns = state.campaigns.filter(c => c.daysLeft > 0 && c.remaining > 0);
    state.staff.roster.forEach(s => { s.stamina = 100; s.status = s.station === 'none' ? 'idle' : 'idle'; });
    state.staff.roster = state.staff.roster.filter(s => !s.temporary);
    state.staff.lastRefreshDay = 0;
    state.staff.paidRefreshes = 0;
    state.staff.candidates = [];
    state.rep = clamp(state.rep, 0, 100);
    const w = pickWeather(state);
    state.weatherId = w.id;
    const pool = state.day <= 3 ? EVENTS.filter(e => num(e.demandAdd, 0) >= 0) : EVENTS;
    state.eventId = (pool.length && rand(state) < .28) ? pick(state, pool).id : null;
    refreshCandidates(state);
    return { ok: true };
  }
  function grade(state) {
    const stars = starsForRep(state.rep);
    const cash = state.cash - state.debt;
    const platform = (state.platforms.blue.rating + state.platforms.yellow.rating) / 2;
    const score = stars * 16 + clamp(state.rep / 100, 0, 1) * 8 + clamp(cash / 12000, -0.5, 1) * 18 + clamp((platform - 3) * 4, -6, 8) - (state.totals.losses > 20 ? 4 : 0);
    if (score >= 82) return 'S';
    if (score >= 65) return 'A';
    if (score >= 48) return 'B';
    return 'C';
  }

  // ---------------------------------------------------------------
  // tick
  // ---------------------------------------------------------------
  function tick(state, dt) {
    const events = [];
    if (!state || state.clock?.paused) return { events };
    if (state.phase === 'prep') {
      state.clock.minute += num(dt, 0) * GMPS;
      tickPrepStaff(state);
      if (state.clock.minute >= CLOSE_MIN) {
        const c = closeDay(state);
        events.push({ type: 'phase', phase: 'closing' });
        if (!c.ok) events.push({ type: 'toast', message: c.reason });
      }
      return { events };
    }
    if (state.phase !== 'service') return { events };
    state.clock.minute += num(dt, 0) * GMPS;
    state.service.elapsed += dt;
    tickPrepStaff(state);
    spawnPlanOrders(state);
    tickOrders(state, dt);
    tickStaff(state, dt);
    // staff drain/rest
    for (const s of state.staff.roster) {
      if (s.status === 'working' && !staffOn(s, 'maker')) s.stamina = clamp(s.stamina - dt * .05, 0, 100);
      if (s.status === 'idle') s.stamina = clamp(s.stamina + dt * .6, 0, 100);
    }
    // delivery staff can only be freed by tickOrders; no extra.
    for (const o of state.orders) {
      if (o.status === 'queued' && o.type === 'delivery' && o.deadline && now(state) > o.deadline + 20) loseOrder(state, o, 'late');
    }
    if (state.clock.minute >= CLOSE_MIN) {
      const c = closeDay(state);
      events.push({ type: 'phase', phase: 'closing' });
      if (!c.ok) events.push({ type: 'toast', message: c.reason });
    }
    return { events };
  }

  // ---------------------------------------------------------------
  // save
  // ---------------------------------------------------------------
  function sanitize(raw) {
    try {
      if (typeof raw === 'string') raw = JSON.parse(raw);
      if (!raw || typeof raw !== 'object') return null;
      if (num(raw.v, 0) !== 2) return null;
      const s = raw;
      s.day = clamp(num(s.day, 1), 1, 999);
      s.shopName = typeof s.shopName === 'string' && s.shopName.trim() ? s.shopName.trim().slice(0, 12) : ((D.INITIAL && D.INITIAL.shopName) || '半糖日常');
      s.cash = Math.max(-99999, num(s.cash, START_CASH));
      s.debt = Math.max(0, num(s.debt, 0));
      s.rep = clamp(num(s.rep, 60), 0, 100);
      s.clock = s.clock || { minute: PREP_START, paused: false };
      s.clock.minute = clamp(num(s.clock.minute, PREP_START), 0, 2400);
      s.clock.paused = !!s.clock.paused;
      s.research = s.research || {};
      s.research.nodes = Array.isArray(s.research.nodes) ? s.research.nodes.filter(id => nodeDef(id)) : [];
      s.research.ingredients = Array.isArray(s.research.ingredients) ? s.research.ingredients.filter(id => ing(id)) : starterIngredients();
      s.research.drinks = Array.isArray(s.research.drinks) ? s.research.drinks.filter(id => drinkDef(id)) : starterDrinks();
      s.research.equipment = s.research.equipment || {};
      for (const line of ['brew','pearl','foam','sealer','fridge','station','bag']) s.research.equipment[line] = clamp(num(s.research.equipment[line], 0), 0, 3);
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
          hiredDay: clamp(num(x.hiredDay, s.day), 1, 999),
          expiresDay: clamp(num(x.expiresDay, x.hiredDay || s.day), 1, 999)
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
        startDay: clamp(num(x.startDay, s.day), 1, 999), dueDay: clamp(num(x.dueDay, s.day + 7), 1, 9999),
        overdue: !!x.overdue
      })) : [];
      s.bank.nextId = Math.max(1, num(s.bank.nextId, 1));
      s.weatherId = (WEATHERS.find(w => w.id === s.weatherId) ? s.weatherId : (WEATHERS[0]?.id || 'sunny'));
      s.eventId = EVENTS.find(e => e.id === s.eventId) ? s.eventId : null;
      s.flags = Object.assign({ tutorialDone:false, endingSeen:false, staffHiring:false, staffCap1:false, staffCap2:false, platformBlue:false, platformYellow:false }, s.flags || {});
      s.totals = Object.assign({ served:0, revenue:0, profit:0, losses:0, days:0 }, s.totals || {});
      s.settings = Object.assign({ sound:true, motion:true }, s.settings || {});
      s.rngCursor = Math.max(0, num(s.rngCursor, 0));
      s.lastSummary = s.lastSummary && typeof s.lastSummary === 'object' ? s.lastSummary : null;
      s.phase = ['prep','service','closing','settle','ending'].includes(s.phase) ? s.phase : 'prep';
      s.orders = Array.isArray(s.orders) ? s.orders.slice(0, 120).filter(o => o && o.id) : [];
      s.nextOrderId = Math.max(1, num(s.nextOrderId, 1));
      s.service = s.service || { started: false, paused: false, elapsed: 0, plan: [], planIndex: 0 };
      s.service.plan = Array.isArray(s.service.plan) ? s.service.plan.slice(0, 80) : [];
      s.service.planIndex = Math.max(0, Math.min(s.service.plan.length, num(s.service.planIndex, 0)));
      s.service.paused = false;
      const sd = {
        served:0, lost:0, revenue:0, tips:0, perfect:0, good:0, bad:0,
        reviews:[], totalWait:0, byDrink:{}, deliveries:0, lateDeliveries:0,
        wasteCups:0, prepCost:0, serveCost:0, wages:0, platformFees:0,
        orders:0, walkinOrders:0, deliveryOrders:0, campaignOrders:0,
        stockoutLost:0, stockoutRevenue:0, stockoutByDrink:{}, history:[]
      };
      s.stats = Object.assign(sd, s.stats || {});
      if (!s.stats.stockoutByDrink || typeof s.stats.stockoutByDrink !== 'object') s.stats.stockoutByDrink = {};
      s.stats.stockoutLost = Math.max(0, num(s.stats.stockoutLost, 0));
      s.stats.stockoutRevenue = Math.max(0, num(s.stats.stockoutRevenue, 0));
      s.closing = Object.assign({ wasteChoice:null, wages:0, rent:RENT, wasteCost:0, leftovers:0, loans:0, bankRepaid:0, bankOverdue:0 }, s.closing || {});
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
    newGame, tick, forecast, openShop, closeDay, settleDay, nextDay, grade,
    refreshCandidates, refreshCandidatesPaid, candidateRefreshCost, hireStaff, hireTempStaff, fireStaff, assignStaff, toggleStaffStation, payWages,
    setShopName, bankLoanOptions, takeBankLoan, repayBankLoan, bankOutstanding, setPlatformRiderMode,
    staffSkillProgress, addStaffXp,
    startPrepTask, collectPrepTask, availableServings, consumeCup, expireBatches,
    prepTaskProgress, prepTaskStatus, prepStationFor, stationCapacity,
    setPrice, toggleMenuDrink, addCampaign, removeCampaign,
    serveManual, discardCup, reviewOrder, scoreCup, targetForDrink, cupFromTarget,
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
    foodCost, starsForRep, weather: function (state) { return weather(state); },
    event: function (state) { return eventObj(state); }, isWeekend,
    wasteOptions, chooseWaste,
    sanitize, serialize, save, load, SAVE_KEY,
    _debug: { rand, RENT, GMPS, CLOSE_MIN, makeSeconds, scoreCup, waitRatio: waitedRatio, campaignTraffic }
  };
});
