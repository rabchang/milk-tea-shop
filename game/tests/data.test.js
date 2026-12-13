'use strict';

// DATA-01 数据测试：node --test game/tests/data.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DATA_PATH = path.join(__dirname, '..', 'js', 'data.js');
const Data = require(DATA_PATH);

const HEX = /^#[0-9a-fA-F]{6}$/;
const CATEGORIES = ['tea', 'milk', 'foam', 'syrup', 'topping', 'fruit'];
const CHANNELS = ['walkin', 'delivery', 'groupbuy'];
const BRANCHES = ['ingredient', 'menu', 'business', 'env'];
const STAT_KEYS = ['speed', 'accuracy', 'stamina'];

const byId = (list) => new Map(list.map((item) => [item.id, item]));
const INGREDIENT_INDEX = byId(Data.INGREDIENTS);
const RESEARCH_INDEX = byId(Data.RESEARCH);
const ENVIRONMENT_INDEX = byId(Data.ENVIRONMENT);
const DRINK_INDEX = byId(Data.DRINKS);

function ingredientIdsOf(drink) {
  const recipe = drink.recipe;
  const ids = [];
  ['tea', 'milk', 'foam', 'fruit'].forEach((field) => {
    if (recipe[field] != null) ids.push(recipe[field]);
  });
  recipe.toppings.forEach((id) => ids.push(id));
  if (Array.isArray(recipe.syrup)) recipe.syrup.forEach((id) => ids.push(id));
  else if (recipe.syrup != null) ids.push(recipe.syrup);
  return ids;
}

function reachableResearchIds() {
  const reachable = new Set(Data.RESEARCH.filter((node) => node.prereq.length === 0).map((node) => node.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of Data.RESEARCH) {
      if (reachable.has(node.id)) continue;
      if (node.prereq.every((id) => reachable.has(id))) {
        reachable.add(node.id);
        changed = true;
      }
    }
  }
  return reachable;
}

test('UMD：Node 下 module.exports 导出完整 API', () => {
  assert.equal(typeof Data, 'object');
  const required = ['INGREDIENTS', 'DRINKS', 'RESEARCH', 'EQUIPMENT', 'LOCATIONS', 'STAFF_ROLES', 'CAMPAIGNS',
    'WEATHERS', 'EVENTS', 'BALANCE', 'INITIAL', 'LABELS', 'TAGS', 'tagName'];
  required.forEach((key) => assert.ok(key in Data, `缺少导出 ${key}`));
  assert.equal(typeof Data.tagName, 'function');
});

test('UMD：浏览器沙箱下挂到 window.MT.Data', () => {
  const code = fs.readFileSync(DATA_PATH, 'utf8');
  const fakeWindow = {};
  const sandbox = { self: fakeWindow, window: fakeWindow };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'data.js' });
  assert.ok(fakeWindow.MT && fakeWindow.MT.Data, 'window.MT.Data 未定义');
  assert.equal(fakeWindow.MT.Data.DRINKS.length, 105);
  assert.equal(typeof fakeWindow.MT.Data.tagName, 'function');
});

test('数量：41 原料 / 105 饮品 / 36 研发（含 9 个环境节点）/ 7 设备线 / 4 环境项 / 5 员工 / 5 活动 / >=5 天气 / >=8 事件', () => {
  assert.equal(Data.INGREDIENTS.length, 41);
  assert.equal(Data.DRINKS.length, 105);
  assert.equal(Data.RESEARCH.length, 36);
  assert.equal(Data.RESEARCH.filter((node) => node.branch === 'env').length, 9);
  assert.equal(Data.EQUIPMENT.length, 7);
  assert.equal(Data.LOCATIONS.length, 3);
  assert.equal(Data.ENVIRONMENT.length, 4);
  assert.equal(Data.STAFF_ROLES.length, 5);
  assert.equal(Data.CAMPAIGNS.length, 5);
  assert.ok(Data.WEATHERS.length >= 5, `天气 ${Data.WEATHERS.length} < 5`);
  assert.ok(Data.EVENTS.length >= 8, `事件 ${Data.EVENTS.length} < 8`);
  Data.LOCATIONS.forEach((loc) => {
    assert.ok(loc.name && loc.short && loc.desc, `位置 ${loc.id} 文案不完整`);
    assert.ok(loc.rent > 0 && loc.demandMult > 0, `位置 ${loc.id} 租金/客流非法`);
    assert.ok(loc.priceTolerance >= 0 && loc.relocateCost >= 0, `位置 ${loc.id} 搬迁参数非法`);
    assert.ok(loc.minDay >= 1 && loc.minRep >= 0, `位置 ${loc.id} 门槛非法`);
    assert.ok(loc.branchCost >= 0 && loc.branchStaff >= 1, `位置 ${loc.id} 分店参数非法`);
  });
});

test('ID 唯一：各集合内 id 不重复', () => {
  const collections = ['INGREDIENTS', 'DRINKS', 'RESEARCH', 'EQUIPMENT', 'LOCATIONS', 'STAFF_ROLES', 'CAMPAIGNS', 'WEATHERS', 'EVENTS'];
  for (const name of collections) {
    const ids = Data[name].map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length, `${name} 存在重复 id`);
  }
});

test('INGREDIENTS 字段、分类、备料与解锁引用', () => {
  for (const item of Data.INGREDIENTS) {
    assert.equal(typeof item.id, 'string');
    assert.ok(item.id.length > 0);
    assert.equal(typeof item.name, 'string');
    assert.ok(item.name.length > 0);
    assert.ok(CATEGORIES.includes(item.category), `${item.id} 分类非法: ${item.category}`);
    assert.equal(typeof item.cost, 'number');
    assert.ok(item.cost > 0, `${item.id} cost 必须 > 0`);
    assert.equal(typeof item.prepMin, 'number');
    assert.ok(item.prepMin >= 0, `${item.id} prepMin 必须 >= 0`);
    assert.equal(typeof item.yield, 'number');
    assert.ok(item.yield >= 1, `${item.id} yield 必须 >= 1`);
    assert.equal(typeof item.shelfMin, 'number');
    assert.ok(item.shelfMin >= 0, `${item.id} shelfMin 必须 >= 0`);
    assert.equal(typeof item.pantry, 'boolean');
    // pantry 常备免备料（prepMin=0）；非 pantry 必须备料。
    assert.equal(item.pantry, item.prepMin === 0, `${item.id} pantry 与 prepMin 不一致`);
    assert.equal(typeof item.glyph, 'string');
    assert.ok(item.glyph.length > 0, `${item.id} 缺少 glyph`);
    assert.match(item.color, HEX, `${item.id} color 非十六进制`);
    assert.ok(Array.isArray(item.tags) && item.tags.length > 0, `${item.id} tags 为空`);
    item.tags.forEach((tag) => assert.equal(typeof tag, 'string'));
    assert.ok(item.unlock === 'starter' || RESEARCH_INDEX.has(item.unlock), `${item.id} unlock 引用非法: ${item.unlock}`);
  }
  for (const category of CATEGORIES) {
    assert.ok(Data.INGREDIENTS.some((item) => item.category === category), `缺少分类 ${category}`);
  }
});

test('DRINKS 字段、配方引用、toppings、价格、palette、tags', () => {
  for (const drink of Data.DRINKS) {
    assert.equal(typeof drink.name, 'string');
    assert.ok(drink.name.length > 0);
    assert.equal(typeof drink.brand, 'string');
    assert.ok(drink.brand.length > 0);
    assert.equal(typeof drink.price, 'number');
    assert.ok(drink.price > 0, `${drink.id} 价格必须 > 0`);
    assert.ok(drink.unlock === 'starter' || RESEARCH_INDEX.has(drink.unlock), `${drink.id} unlock 引用非法: ${drink.unlock}`);

    const recipe = drink.recipe;
    assert.ok(recipe && typeof recipe === 'object');
    ['tea', 'milk', 'foam', 'fruit'].forEach((field) => {
      if (recipe[field] == null) return;
      const ingredient = INGREDIENT_INDEX.get(recipe[field]);
      assert.ok(ingredient, `${drink.id}.${field} 引用了不存在的原料 ${recipe[field]}`);
      assert.equal(ingredient.category, field, `${drink.id}.${field} 分类不符: ${ingredient.category}`);
    });

    assert.ok(Array.isArray(recipe.toppings), `${drink.id}.toppings 必须为数组`);
    assert.ok(recipe.toppings.length <= 2, `${drink.id} toppings 超过 2 个`);
    assert.equal(new Set(recipe.toppings).size, recipe.toppings.length, `${drink.id} toppings 重复`);
    recipe.toppings.forEach((id) => {
      const ingredient = INGREDIENT_INDEX.get(id);
      assert.ok(ingredient, `${drink.id} toppings 引用了不存在的原料 ${id}`);
      assert.equal(ingredient.category, 'topping', `${drink.id} toppings 非小料: ${id}`);
    });

    // syrup 支持 null | string | string[]（双糖浆），引用必须存在且为糖浆。
    if (Array.isArray(recipe.syrup)) {
      assert.ok(recipe.syrup.length >= 1 && recipe.syrup.length <= 2, `${drink.id} syrup 数组长度异常`);
      assert.equal(new Set(recipe.syrup).size, recipe.syrup.length, `${drink.id} syrup 重复`);
      recipe.syrup.forEach((id) => {
        const ingredient = INGREDIENT_INDEX.get(id);
        assert.ok(ingredient && ingredient.category === 'syrup', `${drink.id} syrup 非糖浆: ${id}`);
      });
    } else if (recipe.syrup != null) {
      const ingredient = INGREDIENT_INDEX.get(recipe.syrup);
      assert.ok(ingredient && ingredient.category === 'syrup', `${drink.id} syrup 非糖浆: ${recipe.syrup}`);
    }

    assert.ok(Array.isArray(drink.tags) && drink.tags.length > 0, `${drink.id} tags 为空`);
    drink.tags.forEach((tag) => {
      assert.ok(Data.TAGS[tag], `${drink.id} 使用了未定义标签 ${tag}`);
    });

    assert.ok(drink.palette && typeof drink.palette === 'object', `${drink.id} 缺少 palette`);
    ['base', 'liquid', 'accent'].forEach((key) => {
      assert.match(drink.palette[key], HEX, `${drink.id}.palette.${key} 非十六进制`);
    });
  }
});

test('双糖浆（酒酿桂花）数据可表达', () => {
  const drink = DRINK_INDEX.get('fermented_osmanthus');
  assert.ok(drink, '缺少 fermented_osmanthus');
  assert.deepEqual(drink.recipe.syrup, ['fermented', 'osmanthus']);
});

test('RESEARCH 字段、前置 DAG 无环、解锁引用与全覆盖', () => {
  const reachable = reachableResearchIds();
  assert.equal(reachable.size, Data.RESEARCH.length, '研发 DAG 存在环或不可达节点');

  const expectedNodes = new Set(['tea_adv', 'tea_special', 'milk_dairy', 'milk_plant', 'foam_tech',
    'topping_classic', 'topping_craft', 'fruit_tropical', 'fruit_premium', 'syrup_flavor',
    'pack_heytea1', 'pack_heytea2', 'pack_nayuki1', 'pack_nayuki2', 'pack_yidiandian',
    'pack_chagee', 'pack_original', 'pack_starbucks', 'pack_coco', 'pack_hushang',
    'pack_mixue', 'pack_chabaidao',
    'permit_staff', 'staff_cap1', 'staff_cap2', 'platform_blue', 'platform_yellow',
    'env_lamp1', 'env_lamp2', 'env_seat1', 'env_seat2', 'env_plant1', 'env_plant2',
    'env_music1', 'env_music2', 'env_design']);
  assert.deepEqual(new Set(Data.RESEARCH.map((node) => node.id)), expectedNodes);

  const unlockedIngredients = new Set();
  const unlockedDrinks = new Set();
  for (const node of Data.RESEARCH) {
    assert.equal(typeof node.name, 'string');
    assert.ok(node.name.length > 0);
    assert.ok(BRANCHES.includes(node.branch), `${node.id} branch 非法: ${node.branch}`);
    assert.ok(node.cost > 0, `${node.id} 费用必须 > 0`);
    assert.ok(Array.isArray(node.prereq));
    node.prereq.forEach((id) => assert.ok(RESEARCH_INDEX.has(id), `${node.id} 前置不存在: ${id}`));
    assert.ok(reachable.has(node.id), `${node.id} 从根节点不可达`);

    assert.ok(Array.isArray(node.unlocks.ingredients));
    assert.ok(Array.isArray(node.unlocks.drinks));
    assert.ok(Array.isArray(node.unlocks.flags));
    node.unlocks.ingredients.forEach((id) => {
      assert.ok(INGREDIENT_INDEX.has(id), `${node.id} 解锁不存在的原料 ${id}`);
      unlockedIngredients.add(id);
    });
    node.unlocks.drinks.forEach((id) => {
      assert.ok(DRINK_INDEX.has(id), `${node.id} 解锁不存在的饮品 ${id}`);
      unlockedDrinks.add(id);
    });
    node.unlocks.flags.forEach((flag) => {
      assert.equal(typeof flag, 'string');
      assert.ok(flag.length > 0);
      assert.ok(Object.prototype.hasOwnProperty.call(Data.INITIAL.flags, flag), `${node.id} 解锁的 flag 未在 INITIAL 声明: ${flag}`);
    });
    if (node.branch === 'env') {
      assert.ok(node.unlocks.env && Object.keys(node.unlocks.env).length > 0, `${node.id} 环境节点缺少 unlocks.env`);
    }
    if (node.unlocks.env) {
      Object.keys(node.unlocks.env).forEach((id) => {
        assert.ok(ENVIRONMENT_INDEX.has(id), `${node.id} 解锁不存在的环境项 ${id}`);
        assert.ok(Number(node.unlocks.env[id]) > 0);
      });
    }
  }

  // starter + 研发解锁 = 全量，且未解锁项都有可达研发节点。
  const starters = {
    ingredients: Data.INGREDIENTS.filter((item) => item.unlock === 'starter').map((item) => item.id),
    drinks: Data.DRINKS.filter((item) => item.unlock === 'starter').map((item) => item.id)
  };
  starters.ingredients.forEach((id) => unlockedIngredients.add(id));
  starters.drinks.forEach((id) => unlockedDrinks.add(id));
  assert.equal(unlockedIngredients.size, Data.INGREDIENTS.length, '存在未解锁原料');
  assert.equal(unlockedDrinks.size, Data.DRINKS.length, '存在未解锁饮品');

  for (const ingredient of Data.INGREDIENTS) {
    if (ingredient.unlock === 'starter') continue;
    const node = RESEARCH_INDEX.get(ingredient.unlock);
    assert.ok(node.unlocks.ingredients.includes(ingredient.id), `${ingredient.id} 未在其 unlock 节点中解锁`);
    assert.ok(reachable.has(node.id));
  }
  for (const drink of Data.DRINKS) {
    if (drink.unlock === 'starter') continue;
    const node = RESEARCH_INDEX.get(drink.unlock);
    assert.ok(node.unlocks.drinks.includes(drink.id), `${drink.id} 未在其 unlock 节点中解锁`);
    assert.ok(reachable.has(node.id));
  }

  // 经营类节点 flag 与前置（供 core 使用）。
  assert.ok(RESEARCH_INDEX.get('permit_staff').unlocks.flags.includes('staffHiring'));
  assert.ok(RESEARCH_INDEX.get('platform_blue').unlocks.flags.includes('platformBlue'));
  assert.ok(RESEARCH_INDEX.get('platform_yellow').unlocks.flags.includes('platformYellow'));
  assert.deepEqual(RESEARCH_INDEX.get('platform_yellow').prereq, ['platform_blue']);
});

test('INITIAL：4 款初始饮品、原料覆盖、菜单与初始状态', () => {
  const initial = Data.INITIAL;
  assert.equal(initial.cash, 3000);
  assert.equal(initial.rep, 60);
  assert.equal(initial.day, 1);
  assert.equal(initial.phase, 'prep');
  assert.equal(initial.clockMinute, 480);
  assert.equal(initial.weatherId, 'sunny');
  assert.ok(Data.WEATHERS.some((weather) => weather.id === initial.weatherId));
  assert.equal(initial.eventId, null);
  assert.deepEqual(initial.drinks, ['grape', 'strawberry', 'boba', 'boya']);
  assert.deepEqual(initial.menu.map((entry) => entry.drinkId), ['grape', 'strawberry', 'boba', 'boya']);
  assert.deepEqual(new Set(initial.ingredients).size, initial.ingredients.length);
  initial.ingredients.forEach((id) => assert.ok(INGREDIENT_INDEX.has(id), `INITIAL.ingredients 引用不存在: ${id}`));

  // 初始 4 款配方所需全部原料（含 cheese/fresh/blackpearl/grape/strawberry/four/jasmine/dahongpao）。
  const required = new Set();
  initial.drinks.forEach((drinkId) => ingredientIdsOf(DRINK_INDEX.get(drinkId)).forEach((id) => required.add(id)));
  required.forEach((id) => assert.ok(initial.ingredients.includes(id), `INITIAL.ingredients 缺少初始配方原料 ${id}`));
  ['cheese', 'fresh', 'blackpearl', 'grape', 'strawberry', 'four', 'jasmine', 'dahongpao']
    .forEach((id) => assert.ok(initial.ingredients.includes(id), `INITIAL.ingredients 缺少 ${id}`));
  assert.deepEqual([...initial.ingredients].sort(), [...required].sort());

  // 菜单条目与 DRINKS 默认价一致。
  for (const entry of initial.menu) {
    const drink = DRINK_INDEX.get(entry.drinkId);
    assert.ok(drink, `INITIAL.menu 引用不存在饮品 ${entry.drinkId}`);
    assert.equal(entry.price, drink.price, `${entry.drinkId} 初始价与默认价不一致`);
    assert.ok(entry.deliveryPrice >= entry.price, `${entry.drinkId} 外卖价低于堂食价`);
    assert.equal(entry.active, true);
  }

  // 初始设备/研发/平台/招聘状态。
  assert.deepEqual(initial.nodes, []);
  assert.deepEqual(Object.keys(initial.equipment).sort(), Data.EQUIPMENT.map((line) => line.id).sort());
  Object.values(initial.equipment).forEach((level) => assert.equal(level, 0));
  assert.ok(Array.isArray(initial.staff.roster) && Array.isArray(initial.staff.candidates));
  assert.equal(initial.staff.max, 6);
  assert.deepEqual(initial.platforms.blue, { enabled: false, rating: 5.0, riderMode: 'platform' });
  assert.deepEqual(initial.platforms.yellow, { enabled: false, rating: 5.0, riderMode: 'platform' });
  assert.equal(initial.shopName, '半糖日常');
  assert.equal(initial.flags.staffHiring, false);
});

test('EQUIPMENT：7 条线 × 3 级、成本递增、效果清晰（含 DATA_SPEC brew 数值）', () => {
  const expectedLines = ['brew', 'pearl', 'foam', 'sealer', 'fridge', 'station', 'bag'];
  assert.deepEqual(Data.EQUIPMENT.map((line) => line.id), expectedLines);

  const effectKeys = new Set();
  for (const line of Data.EQUIPMENT) {
    assert.equal(typeof line.name, 'string');
    assert.ok(line.name.length > 0);
    assert.equal(line.levels.length, 3, `${line.id} 必须 3 级`);
    let lastCost = 0;
    for (const level of line.levels) {
      assert.equal(typeof level.cost, 'number');
      assert.ok(level.cost > lastCost, `${line.id} 成本未递增`);
      lastCost = level.cost;
      const keys = Object.keys(level.effects);
      assert.ok(keys.length > 0, `${line.id} 等级缺少 effects`);
      keys.forEach((key) => {
        assert.equal(typeof level.effects[key], 'number');
        assert.ok(Number.isFinite(level.effects[key]), `${line.id}.${key} 非有限数字`);
        effectKeys.add(key);
      });
    }
  }

  // CONTRACT equipmentEffects 派生键必须都能从数据聚合出来。
  ['teaSlots', 'brewSpeed', 'pearlBonus', 'foamBonus', 'sealSpeed', 'shelfMult', 'stations', 'bagCapacity']
    .forEach((key) => assert.ok(effectKeys.has(key), `缺少设备派生效果 ${key}`));

  const brew = Data.EQUIPMENT.find((line) => line.id === 'brew');
  assert.deepEqual(brew.levels.map((level) => level.cost), [800, 1800, 3500]);
  assert.deepEqual(brew.levels.map((level) => level.effects.teaSlots), [1, 1, 1]);
  assert.deepEqual(brew.levels.map((level) => level.effects.brewSpeed), [0.10, 0.10, 0.10]);
  assert.equal(brew.levels.some((level) => 'teaQuality' in level.effects), false, '未实现的茶汤品质不应再出现在数据里');

  const station = Data.EQUIPMENT.find((line) => line.id === 'station');
  const extraStations = station.levels.reduce((sum, level) => sum + level.effects.stations, 0);
  assert.equal(extraStations, 3, 'station 满级应额外 3 个工位（基础工位=1）');
  assert.equal(Data.BALANCE.equipment.maxLevel, 3);
});

test('STAFF_ROLES：5 角色、工资梯度、字段与站点', () => {
  // baseWage 是「1 级新手价」，wageStep 是主岗每级涨幅；见 data.js 注释。
  const wageBands = {
    prep: [40, 70],
    maker: [45, 75],
    packer: [32, 60],
    rider: [38, 65],
    manager: [140, 200]
  };
  assert.equal(Data.STAFF_ROLES.length, 5);
  Data.STAFF_ROLES.forEach((role) => {
    assert.ok(wageBands[role.id], `未知角色 ${role.id}`);
    assert.equal(role.station, role.id);
    const [min, max] = wageBands[role.id];
    assert.ok(role.baseWage >= min && role.baseWage <= max, `${role.id} 1 级工资 ${role.baseWage} 超出 ${min}-${max}`);
    assert.ok(Number(role.wageStep) > 0, `${role.id} 需要正的 wageStep，工资才会随等级涨`);
    assert.ok(Number(role.wageStep) >= 20, `${role.id} wageStep 太小，等级涨了工资几乎不动`);
    assert.ok(Array.isArray(role.statKeys) && role.statKeys.length > 0);
    role.statKeys.forEach((key) => assert.ok(STAT_KEYS.includes(key), `${role.id} 未知 statKey ${key}`));
    assert.equal(typeof role.name, 'string');
    assert.ok(role.name.length > 0);
    assert.equal(typeof role.glyph, 'string');
    assert.ok(role.glyph.length > 0);
    assert.match(role.color, HEX);
  });
});

test('CAMPAIGNS：5 模板、字段完整、渠道合法', () => {
  const required = ['id', 'name', 'desc', 'channel', 'orderBoost', 'avgPriceMult', 'platformFee', 'quota', 'days', 'cost', 'fixedTraffic'];
  Data.CAMPAIGNS.forEach((campaign) => {
    required.forEach((key) => assert.ok(key in campaign, `活动 ${campaign.id} 缺少字段 ${key}`));
    assert.ok(CHANNELS.includes(campaign.channel), `${campaign.id} channel 非法: ${campaign.channel}`);
    assert.ok(campaign.orderBoost >= 0);
    assert.ok(campaign.avgPriceMult > 0 && campaign.avgPriceMult <= 1.2, `${campaign.id} avgPriceMult 超范围`);
    assert.ok(campaign.platformFee >= 0);
    assert.ok(Number.isInteger(campaign.quota) && campaign.quota > 0);
    assert.ok(campaign.days > 0);
    assert.ok(campaign.cost >= 0);
    assert.ok(campaign.fixedTraffic >= 0);
    assert.ok(campaign.name.length > 0 && campaign.desc.length > 0);
  });
  assert.ok(Data.CAMPAIGNS.some((campaign) => campaign.id === 'second_half'), '缺少 CONTRACT 示例 second_half 模板');
});

test('WEATHERS：>=5、需求系数与标签偏置引用合法', () => {
  assert.ok(Data.WEATHERS.length >= 5);
  Data.WEATHERS.forEach((weather) => {
    assert.ok(weather.demandMult > 0, `${weather.id} demandMult 必须 > 0`);
    assert.ok(Array.isArray(weather.tagBias) && weather.tagBias.length > 0, `${weather.id} tagBias 为空`);
    weather.tagBias.forEach((bias) => {
      assert.ok(Data.TAGS[bias.tag], `${weather.id} tagBias 引用未定义标签 ${bias.tag}`);
      assert.ok(bias.mult > 0, `${weather.id} tagBias.mult 必须 > 0`);
    });
  });
});

test('EVENTS：>=8、字段完整、类型可读', () => {
  assert.ok(Data.EVENTS.length >= 8);
  Data.EVENTS.forEach((event) => {
    assert.equal(typeof event.name, 'string');
    assert.ok(event.name.length > 0);
    assert.equal(typeof event.demandAdd, 'number');
    assert.ok(Number.isFinite(event.demandAdd));
    assert.equal(typeof event.budgetMult, 'number');
    assert.ok(event.budgetMult > 0, `${event.id} budgetMult 必须 > 0`);
    assert.equal(typeof event.type, 'string');
    assert.ok(event.type.length > 0, `${event.id} 缺少 type`);
    ['payday', 'school_festival', 'blogger_visit', 'rival_open', 'ingredient_sale', 'platform_groupbuy', 'weekend_market', 'cold_snap']
      .forEach((id) => assert.ok(Data.EVENTS.some((event) => event.id === id), `缺少事件 ${id}`));
  });
});

test('BALANCE：DATA_SPEC 指定常量与公式系数分区完整', () => {
  const exact = {
    cash: 3000,
    rent: 150,
    gameMinutesPerSecond: 2,
    prepStart: 480,
    openMinute: 600,
    closeMinute: 1200,
    prepLatePenalty: 0.03,
    prepLatePenaltyMax: 0.30,
    serviceSeconds: 300,
    maxDebtLoans: 0,
    loanAmount: 500,
    loanInterest: 0.05,
    cupCost: 0.6,
    packagingCost: 0.8
  };
  Object.keys(exact).forEach((key) => assert.equal(Data.BALANCE[key], exact[key], `BALANCE.${key} 不符`));
  assert.ok(Data.BALANCE.openMinute < Data.BALANCE.closeMinute);
  assert.ok(Data.BALANCE.prepLatePenaltyStepMin > 0);
  assert.ok(Data.BALANCE.prep.perfectQuality >= Data.BALANCE.prep.goodQuality);
  assert.ok(Data.BALANCE.prep.goodQuality >= Data.BALANCE.prep.autoQuality);
  const minNumeric = { demand: 2, pricing: 2, review: 2, reputation: 4, grade: 6, staff: 2, delivery: 2, prep: 2, equipment: 1, waste: 1 };
  Object.keys(minNumeric).forEach((section) => {
    const value = Data.BALANCE[section];
    assert.ok(value && typeof value === 'object', `BALANCE.${section} 缺失`);
    const numeric = Object.values(value).filter((item) => typeof item === 'number');
    assert.ok(numeric.length >= minNumeric[section], `BALANCE.${section} 公式系数不足`);
    numeric.forEach((item) => assert.ok(Number.isFinite(item), `BALANCE.${section} 含非法数值`));
  });
  assert.equal(Data.BALANCE.staff.max, Data.INITIAL.staff.max);
});

test('LABELS / TAGS：糖冰杯型、分类、研发节点名、标签字典与 tagName()', () => {
  assert.deepEqual(Object.keys(Data.LABELS.SUGAR).map(Number).sort((a, b) => a - b), [0, 3, 5, 7, 10]);
  assert.deepEqual(Object.keys(Data.LABELS.ICE).sort(), ['less', 'more', 'none', 'normal']);
  Object.values(Data.LABELS.SUGAR).forEach((label) => assert.ok(label.length > 0));
  Object.values(Data.LABELS.ICE).forEach((label) => assert.ok(label.length > 0));
  assert.ok(Data.LABELS.SIZE['中杯'] && Data.LABELS.SIZE['大杯']);
  CATEGORIES.forEach((category) => {
    assert.equal(typeof Data.LABELS.CATEGORY[category], 'string');
    assert.ok(Data.LABELS.CATEGORY[category].length > 0);
  });
  BRANCHES.forEach((branch) => {
    assert.equal(typeof Data.LABELS.BRANCH[branch], 'string');
    assert.ok(Data.LABELS.BRANCH[branch].length > 0);
  });
  Data.RESEARCH.forEach((node) => assert.equal(Data.LABELS.RESEARCH[node.id], node.name));
  Data.EQUIPMENT.forEach((line) => assert.equal(Data.LABELS.EQUIPMENT[line.id], line.name));

  const tagIds = Object.keys(Data.TAGS);
  assert.ok(tagIds.length >= 10);
  tagIds.forEach((id) => {
    const tag = Data.TAGS[id];
    assert.equal(tag.id, id);
    assert.ok(tag.name.length > 0);
    assert.match(tag.color, HEX);
    assert.equal(Data.tagName(id), tag.name);
  });
  assert.equal(Data.tagName('classic'), '经典');
  assert.equal(Data.tagName('not-a-tag'), 'not-a-tag');
});

test('需求区间 / 日内曲线 / 营业事件：字段完整且曲线覆盖营业时间', () => {
  const demand = Data.BALANCE.demand;
  assert.ok(demand.variance > 0 && demand.variance < 0.5, '需求方差应为 0–0.5');
  const curve = demand.curve;
  assert.ok(Array.isArray(curve) && curve.length >= 4, '至少 4 个客流时段');
  assert.equal(curve[0].start, Data.BALANCE.openMinute);
  assert.equal(curve[curve.length - 1].end, Data.BALANCE.closeMinute - Data.BALANCE.lastOrderBeforeClose);
  curve.forEach((seg, index) => {
    assert.ok(seg.end > seg.start, '曲线段必须正向');
    assert.ok(seg.weight > 0, '曲线权重必须为正');
    assert.ok(typeof seg.label === 'string' && seg.label.length > 0, '曲线段要有名字');
    if (index > 0) assert.equal(seg.start, curve[index - 1].end, '曲线段必须首尾相接');
  });

  assert.ok(Data.BALANCE.service.maxPriority >= 1);
  assert.ok(Data.BALANCE.service.maxPlan >= 200);
  assert.ok(Data.BALANCE.review.handmadeBonus > 0);
  assert.ok(Data.BALANCE.review.handmadeTip > 0);

  const event = (id) => Data.EVENTS.find((e) => e.id === id);
  assert.ok(event('blogger_visit').repMult > 1);
  assert.ok(event('ingredient_sale').costMult < 1);
  assert.ok(event('platform_groupbuy').platformMult > 1);
  assert.ok(Array.isArray(event('cold_snap').tagBias) && event('cold_snap').tagBias.length > 0);
  Data.EVENTS.forEach((e) => {
    ['repMult', 'costMult', 'platformMult', 'budgetMult'].forEach((key) => {
      if (e[key] != null) assert.ok(Number.isFinite(e[key]), e.id + '.' + key + ' 应为数值');
    });
    (e.tagBias || []).forEach((bias) => {
      assert.ok(Data.TAGS[bias.tag], e.id + ' 引用了未知标签 ' + bias.tag);
      assert.ok(Number.isFinite(bias.mult) && bias.mult > 0);
    });
  });
});
