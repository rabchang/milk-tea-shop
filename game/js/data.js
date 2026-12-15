/* 半糖日常 2.3 · 数据目录
 * 权威来源：game/docs/DATA_SPEC.md（字段与名单），状态/API 约定：game/docs/CONTRACT.md。
 * UMD：浏览器挂 window.MT.Data；Node 支持 module.exports。
 *
 * 约定：
 * - 备料工位 = ingredient.category（tea / fruit / topping / foam），pantry=true 的原料免备料。
 * - EQUIPMENT 的 effects 是“每级增量”，等级 0 = 未购买，最高 3；equipmentEffects 对各级求和。
 * - 初始原料 = starter 原料 + 初始 4 款饮品配方所需的全部原料。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MT = root.MT || {};
    root.MT.Data = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // INGREDIENTS（41）：id, name, category, cost, prepMin, yield, shelfMin,
  // unlock, pantry, glyph, color, tags[]
  // ---------------------------------------------------------------------------
  const INGREDIENTS = [
    // 茶底 7
    { id: 'jasmine', name: '茉莉雪芽', category: 'tea', cost: 1.2, prepMin: 20, yield: 6, shelfMin: 240, unlock: 'starter', pantry: false, glyph: '茉', color: '#cfe0a3', tags: ['tea', 'floral', 'light'] },
    { id: 'four', name: '四季春', category: 'tea', cost: 1.1, prepMin: 18, yield: 6, shelfMin: 240, unlock: 'starter', pantry: false, glyph: '四', color: '#a8c98c', tags: ['tea', 'floral', 'light'] },
    { id: 'dahongpao', name: '大红袍', category: 'tea', cost: 1.5, prepMin: 25, yield: 6, shelfMin: 240, unlock: 'starter', pantry: false, glyph: '袍', color: '#b5744b', tags: ['tea', 'roasted', 'rich'] },
    { id: 'duck', name: '鸭屎香', category: 'tea', cost: 1.6, prepMin: 22, yield: 6, shelfMin: 240, unlock: 'tea_adv', pantry: false, glyph: '鸭', color: '#d9b86c', tags: ['tea', 'floral', 'aroma'] },
    { id: 'ceylon', name: '锡兰红茶', category: 'tea', cost: 1.2, prepMin: 20, yield: 6, shelfMin: 240, unlock: 'tea_adv', pantry: false, glyph: '锡', color: '#c98a5b', tags: ['tea', 'roasted', 'classic'] },
    { id: 'tieguanyin', name: '铁观音', category: 'tea', cost: 1.5, prepMin: 20, yield: 6, shelfMin: 240, unlock: 'tea_special', pantry: false, glyph: '铁', color: '#b9cf8f', tags: ['tea', 'floral', 'aroma'] },
    { id: 'matcha', name: '宇治抹茶', category: 'tea', cost: 2.0, prepMin: 12, yield: 5, shelfMin: 120, unlock: 'tea_special', pantry: false, glyph: '抹', color: '#8fbf6a', tags: ['tea', 'matcha', 'rich'] },
    // 奶基 4
    { id: 'fresh', name: '鲜奶', category: 'milk', cost: 1.2, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'starter', pantry: true, glyph: '鲜', color: '#f4e4ce', tags: ['dairy', 'classic'] },
    { id: 'thick', name: '厚乳', category: 'milk', cost: 2.0, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'milk_dairy', pantry: true, glyph: '厚', color: '#f7e9d4', tags: ['dairy', 'rich'] },
    { id: 'coconut', name: '生椰乳', category: 'milk', cost: 1.8, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'milk_dairy', pantry: true, glyph: '椰', color: '#f6f2e6', tags: ['plant', 'coconut', 'light'] },
    { id: 'oat', name: '燕麦奶', category: 'milk', cost: 2.2, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'milk_plant', pantry: true, glyph: '燕', color: '#e8dcc2', tags: ['plant', 'light'] },
    // 奶盖 3
    { id: 'cheese', name: '芝士奶盖', category: 'foam', cost: 1.8, prepMin: 8, yield: 5, shelfMin: 180, unlock: 'starter', pantry: false, glyph: '芝', color: '#fdf2d2', tags: ['dairy', 'sweet', 'foam'] },
    { id: 'milkfoam', name: '奶霜', category: 'foam', cost: 1.4, prepMin: 6, yield: 6, shelfMin: 120, unlock: 'foam_tech', pantry: false, glyph: '霜', color: '#fff6e3', tags: ['dairy', 'light', 'foam'] },
    { id: 'cream', name: '奶油雪顶', category: 'foam', cost: 2.2, prepMin: 8, yield: 4, shelfMin: 120, unlock: 'foam_tech', pantry: false, glyph: '雪', color: '#fffaf0', tags: ['dairy', 'sweet', 'foam'] },
    // 糖浆 7（pantry）
    { id: 'brownsugar', name: '黑糖', category: 'syrup', cost: 0.6, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '糖', color: '#7a4a2a', tags: ['sweet', 'warm', 'brownsugar'] },
    { id: 'osmanthus', name: '桂花', category: 'syrup', cost: 0.8, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '桂', color: '#e9c15c', tags: ['sweet', 'floral', 'osmanthus'] },
    { id: 'caramel', name: '焦糖', category: 'syrup', cost: 0.7, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '焦', color: '#b5763a', tags: ['sweet', 'warm', 'caramel'] },
    { id: 'peach', name: '白桃', category: 'syrup', cost: 0.8, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '桃', color: '#f2a0a0', tags: ['sweet', 'fruit', 'peach'] },
    { id: 'vanilla', name: '香草', category: 'syrup', cost: 0.7, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '香', color: '#f0e3c0', tags: ['sweet', 'aroma', 'vanilla'] },
    { id: 'cocoa', name: '可可', category: 'syrup', cost: 0.9, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '可', color: '#6b4630', tags: ['sweet', 'rich', 'cocoa'] },
    { id: 'fermented', name: '酒酿', category: 'syrup', cost: 0.9, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'syrup_flavor', pantry: true, glyph: '酿', color: '#efe0c8', tags: ['sweet', 'warm', 'fermented'] },
    // 小料 12
    { id: 'blackpearl', name: '黑糖珍珠', category: 'topping', cost: 1.2, prepMin: 25, yield: 6, shelfMin: 240, unlock: 'starter', pantry: false, glyph: '珠', color: '#4a2f22', tags: ['topping', 'chewy', 'brownsugar'] },
    { id: 'boba', name: '波霸', category: 'topping', cost: 1.3, prepMin: 30, yield: 6, shelfMin: 240, unlock: 'topping_craft', pantry: false, glyph: '波', color: '#5a3a2a', tags: ['topping', 'chewy', 'brownsugar'] },
    { id: 'coconutjelly', name: '椰果', category: 'topping', cost: 0.7, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '冻', color: '#f2efe3', tags: ['topping', 'jelly', 'coconut'] },
    { id: 'grassjelly', name: '仙草', category: 'topping', cost: 0.7, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '仙', color: '#3f3a35', tags: ['topping', 'jelly', 'classic'] },
    { id: 'taro', name: '芋泥', category: 'topping', cost: 1.8, prepMin: 20, yield: 5, shelfMin: 180, unlock: 'topping_craft', pantry: false, glyph: '芋', color: '#b9a2d9', tags: ['topping', 'chewy', 'taro'] },
    { id: 'mochi', name: '麻薯', category: 'topping', cost: 1.6, prepMin: 15, yield: 5, shelfMin: 180, unlock: 'topping_craft', pantry: false, glyph: '薯', color: '#f6e8d8', tags: ['topping', 'chewy', 'soft'] },
    { id: 'pudding', name: '布丁', category: 'topping', cost: 0.9, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '布', color: '#f2c94c', tags: ['topping', 'soft', 'sweet'] },
    { id: 'redbean', name: '红豆', category: 'topping', cost: 0.8, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '豆', color: '#8e3b3b', tags: ['topping', 'bean', 'sweet'] },
    { id: 'barley', name: '青稞', category: 'topping', cost: 1.2, prepMin: 20, yield: 5, shelfMin: 180, unlock: 'topping_craft', pantry: false, glyph: '稞', color: '#c9b98a', tags: ['topping', 'chewy', 'grain'] },
    { id: 'agar', name: '寒天', category: 'topping', cost: 0.8, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '寒', color: '#e8f2ee', tags: ['topping', 'jelly', 'light'] },
    { id: 'popping', name: '爆爆珠', category: 'topping', cost: 1.0, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_craft', pantry: true, glyph: '爆', color: '#f28b4b', tags: ['topping', 'popping', 'fruit'] },
    { id: 'icecream', name: '冰淇淋', category: 'topping', cost: 1.2, prepMin: 0, yield: 1, shelfMin: 0, unlock: 'topping_classic', pantry: true, glyph: '冰', color: '#fff4e0', tags: ['topping', 'cream', 'sweet'] },
    // 水果 8
    { id: 'grape', name: '葡萄', category: 'fruit', cost: 1.5, prepMin: 8, yield: 5, shelfMin: 480, unlock: 'starter', pantry: false, glyph: '葡', color: '#9a7fd1', tags: ['fruit', 'grape', 'juicy'] },
    { id: 'strawberry', name: '草莓', category: 'fruit', cost: 1.5, prepMin: 8, yield: 5, shelfMin: 480, unlock: 'starter', pantry: false, glyph: '莓', color: '#ef7d9a', tags: ['fruit', 'strawberry', 'juicy'] },
    { id: 'mango', name: '芒果', category: 'fruit', cost: 1.4, prepMin: 10, yield: 5, shelfMin: 480, unlock: 'fruit_tropical', pantry: false, glyph: '芒', color: '#f2b441', tags: ['fruit', 'mango', 'juicy'] },
    { id: 'orange', name: '橙子', category: 'fruit', cost: 1.0, prepMin: 8, yield: 5, shelfMin: 480, unlock: 'fruit_tropical', pantry: false, glyph: '橙', color: '#f08a3c', tags: ['fruit', 'citrus', 'juicy'] },
    { id: 'grapefruit', name: '西柚', category: 'fruit', cost: 1.2, prepMin: 10, yield: 5, shelfMin: 480, unlock: 'fruit_tropical', pantry: false, glyph: '柚', color: '#f07a6a', tags: ['fruit', 'citrus', 'fresh'] },
    { id: 'lemon', name: '柠檬', category: 'fruit', cost: 0.8, prepMin: 6, yield: 6, shelfMin: 480, unlock: 'fruit_tropical', pantry: false, glyph: '柠', color: '#f4d35e', tags: ['fruit', 'citrus', 'fresh'] },
    { id: 'greengrape', name: '青提', category: 'fruit', cost: 1.6, prepMin: 8, yield: 5, shelfMin: 480, unlock: 'fruit_premium', pantry: false, glyph: '青', color: '#a8d16a', tags: ['fruit', 'grape', 'fresh'] },
    { id: 'peachfruit', name: '桃子', category: 'fruit', cost: 1.3, prepMin: 8, yield: 5, shelfMin: 480, unlock: 'fruit_premium', pantry: false, glyph: '桃', color: '#f4a98a', tags: ['fruit', 'peach', 'juicy'] }
  ];

  // ---------------------------------------------------------------------------
  // TAGS：饮品标签字典，供 DRINKS.tags / WEATHERS.tagBias / UI 使用
  // ---------------------------------------------------------------------------
  const TAGS = {
    classic: { id: 'classic', name: '经典', color: '#8b7355' },
    trendy: { id: 'trendy', name: '网红', color: '#d96f8a' },
    fruit: { id: 'fruit', name: '果茶', color: '#e8914a' },
    milk: { id: 'milk', name: '奶茶', color: '#e8c88f' },
    pure_tea: { id: 'pure_tea', name: '纯茶', color: '#9cb56a' },
    cheese: { id: 'cheese', name: '芝士奶盖', color: '#e5c66b' },
    boba: { id: 'boba', name: '珍珠波霸', color: '#6b4a33' },
    taro: { id: 'taro', name: '芋泥', color: '#a48ac9' },
    coconut: { id: 'coconut', name: '椰子', color: '#9fc9a0' },
    matcha: { id: 'matcha', name: '抹茶', color: '#7fae6f' },
    cocoa: { id: 'cocoa', name: '可可', color: '#8a5a3c' },
    osmanthus: { id: 'osmanthus', name: '桂花', color: '#e2b84f' },
    citrus: { id: 'citrus', name: '柑橘', color: '#efb84e' },
    warm: { id: 'warm', name: '暖饮', color: '#c98a5b' },
    iced: { id: 'iced', name: '冰饮', color: '#7fb0d9' },
    rich: { id: 'rich', name: '浓郁', color: '#b5744b' },
    light: { id: 'light', name: '清爽', color: '#a8c98c' }
  };

  function tagName(id) {
    return (TAGS[id] && TAGS[id].name) || String(id);
  }

  // 批量菜单数据：统一补齐 recipe 的空字段；原料全部复用现有 41 种原料，
  // 品牌之间共享茶底、奶基、奶盖、小料和糖浆，备料工位天然共用。
  function makeMenuDrink(id, name, brand, price, unlock, tags, recipe, palette) {
    return {
      id, name, brand, price, unlock, tags,
      recipe: {
        tea: recipe[0] || null,
        milk: recipe[1] || null,
        foam: recipe[2] || null,
        fruit: recipe[3] || null,
        toppings: recipe[4] || [],
        syrup: recipe[5] == null ? null : recipe[5]
      },
      palette: { base: palette[0], liquid: palette[1], accent: palette[2] }
    };
  }

  // ---------------------------------------------------------------------------
  // DRINKS（105）：id, name, brand, price, recipe{tea,milk,foam,fruit,toppings,syrup},
  // unlock, tags[], palette{base,liquid,accent}
  // recipe.syrup 支持 string | string[] | null；toppings 0–2 个。
  // ---------------------------------------------------------------------------
  const DRINKS = [
    {
      id: 'grape', name: '多肉葡萄', brand: '喜茶', price: 22,
      recipe: { tea: 'four', milk: null, foam: 'cheese', fruit: 'grape', toppings: [], syrup: null },
      unlock: 'starter', tags: ['fruit', 'cheese', 'trendy', 'iced'],
      palette: { base: '#f3e8ff', liquid: '#9a7fd1', accent: '#6b4fa8' }
    },
    {
      id: 'strawberry', name: '霸气芝士草莓', brand: '奈雪', price: 24,
      recipe: { tea: 'jasmine', milk: null, foam: 'cheese', fruit: 'strawberry', toppings: [], syrup: null },
      unlock: 'starter', tags: ['fruit', 'cheese', 'classic', 'iced'],
      palette: { base: '#ffe9ef', liquid: '#ef7d9a', accent: '#d94f75' }
    },
    {
      id: 'boba', name: '波霸奶茶', brand: '1点点', price: 19,
      recipe: { tea: 'dahongpao', milk: 'fresh', foam: null, fruit: null, toppings: ['blackpearl'], syrup: null },
      unlock: 'starter', tags: ['milk', 'boba', 'classic'],
      palette: { base: '#f5e9d9', liquid: '#c98a5b', accent: '#4a2f22' }
    },
    {
      id: 'boya', name: '伯牙绝弦', brand: '霸王茶姬', price: 18,
      recipe: { tea: 'jasmine', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: null },
      unlock: 'starter', tags: ['pure_tea', 'milk', 'classic'],
      palette: { base: '#f0f5e3', liquid: '#e9e3c8', accent: '#cfe0a3' }
    },
    {
      id: 'mango', name: '芝芝芒芒', brand: '喜茶', price: 24,
      recipe: { tea: 'four', milk: null, foam: 'cheese', fruit: 'mango', toppings: [], syrup: null },
      unlock: 'pack_heytea1', tags: ['fruit', 'cheese', 'trendy', 'iced'],
      palette: { base: '#fff3d9', liquid: '#f2c14e', accent: '#e08a2e' }
    },
    {
      id: 'greengrape', name: '多肉青提', brand: '喜茶', price: 26,
      recipe: { tea: 'jasmine', milk: null, foam: 'cheese', fruit: 'greengrape', toppings: [], syrup: null },
      unlock: 'pack_heytea1', tags: ['fruit', 'cheese', 'trendy', 'iced'],
      palette: { base: '#eef8dd', liquid: '#a8d16a', accent: '#6f9b3f' }
    },
    {
      id: 'grapefruit', name: '满杯红柚', brand: '喜茶', price: 22,
      recipe: { tea: 'duck', milk: null, foam: null, fruit: 'grapefruit', toppings: [], syrup: null },
      unlock: 'pack_heytea1', tags: ['fruit', 'citrus', 'iced', 'light'],
      palette: { base: '#ffe9e3', liquid: '#f07a6a', accent: '#d9543f' }
    },
    {
      id: 'brownsugar_boba', name: '烤黑糖波波牛乳', brand: '喜茶', price: 24,
      recipe: { tea: 'dahongpao', milk: 'thick', foam: null, fruit: null, toppings: ['boba'], syrup: 'brownsugar' },
      unlock: 'pack_heytea2', tags: ['milk', 'boba', 'warm', 'rich'],
      palette: { base: '#f3e5d8', liquid: '#a9764c', accent: '#5a3a2a' }
    },
    {
      id: 'taro_boba', name: '芋泥波波牛乳', brand: '喜茶', price: 26,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['taro', 'boba'], syrup: 'brownsugar' },
      unlock: 'pack_heytea2', tags: ['milk', 'taro', 'boba', 'rich'],
      palette: { base: '#f1eaf8', liquid: '#b9a2d9', accent: '#5a3a2a' }
    },
    {
      id: 'orange', name: '霸气橙子', brand: '奈雪', price: 22,
      recipe: { tea: 'four', milk: null, foam: null, fruit: 'orange', toppings: [], syrup: null },
      unlock: 'pack_nayuki1', tags: ['fruit', 'citrus', 'iced', 'light'],
      palette: { base: '#fff0d9', liquid: '#f08a3c', accent: '#cf6a1f' }
    },
    {
      id: 'grape_cheese', name: '霸气葡萄', brand: '奈雪', price: 25,
      recipe: { tea: 'duck', milk: null, foam: 'cheese', fruit: 'grape', toppings: [], syrup: null },
      unlock: 'pack_nayuki1', tags: ['fruit', 'cheese', 'trendy', 'iced'],
      palette: { base: '#f2e9fb', liquid: '#8f6fc9', accent: '#fdf2d2' }
    },
    {
      id: 'duck_treasure', name: '鸭屎香宝藏茶', brand: '奈雪', price: 23,
      recipe: { tea: 'duck', milk: null, foam: 'milkfoam', fruit: null, toppings: ['blackpearl'], syrup: null },
      unlock: 'pack_nayuki1', tags: ['pure_tea', 'boba', 'classic'],
      palette: { base: '#f7efdc', liquid: '#d9b86c', accent: '#4a2f22' }
    },
    {
      id: 'osmanthus_milk', name: '桂花乌龙奶茶', brand: '奈雪', price: 22,
      recipe: { tea: 'duck', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: 'osmanthus' },
      unlock: 'pack_nayuki2', tags: ['milk', 'osmanthus', 'warm', 'classic'],
      palette: { base: '#fff4dc', liquid: '#e7cf9a', accent: '#e9c15c' }
    },
    {
      id: 'cocoa_treasure', name: '可可宝藏茶', brand: '奈雪', price: 26,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['pudding', 'redbean'], syrup: 'cocoa' },
      unlock: 'pack_nayuki2', tags: ['milk', 'cocoa', 'warm', 'rich'],
      palette: { base: '#f0e4d8', liquid: '#8a5a3c', accent: '#6b4630' }
    },
    {
      id: 'four_marquise', name: '四季春玛奇朵', brand: '1点点', price: 18,
      recipe: { tea: 'four', milk: null, foam: 'milkfoam', fruit: null, toppings: [], syrup: null },
      unlock: 'pack_yidiandian', tags: ['pure_tea', 'cheese', 'classic'],
      palette: { base: '#eef5e0', liquid: '#cfd9a8', accent: '#fdf2d2' }
    },
    {
      id: 'icecream_blacktea', name: '冰淇淋红茶', brand: '1点点', price: 20,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['icecream'], syrup: null },
      unlock: 'pack_yidiandian', tags: ['pure_tea', 'iced', 'classic'],
      palette: { base: '#f6ecdf', liquid: '#c98a5b', accent: '#fff4e0' }
    },
    {
      id: 'ovaltine', name: '阿华田', brand: '1点点', price: 22,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['pudding'], syrup: 'cocoa' },
      unlock: 'pack_yidiandian', tags: ['milk', 'cocoa', 'warm', 'rich'],
      palette: { base: '#f3e4d6', liquid: '#a9774f', accent: '#6b4630' }
    },
    {
      id: 'caramel_milk', name: '焦糖奶茶', brand: '1点点', price: 20,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['blackpearl'], syrup: 'caramel' },
      unlock: 'pack_yidiandian', tags: ['milk', 'boba', 'warm', 'rich'],
      palette: { base: '#f7e9d4', liquid: '#c9925a', accent: '#4a2f22' }
    },
    {
      id: 'lemon_tea', name: '柠檬蜜茶', brand: '1点点', price: 17,
      recipe: { tea: 'four', milk: null, foam: null, fruit: 'lemon', toppings: [], syrup: 'peach' },
      unlock: 'pack_yidiandian', tags: ['fruit', 'citrus', 'iced', 'light'],
      palette: { base: '#fdf7d9', liquid: '#f4d35e', accent: '#a8c93c' }
    },
    {
      id: 'osmanthus_oolong', name: '桂馥兰香', brand: '霸王茶姬', price: 21,
      recipe: { tea: 'duck', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: 'osmanthus' },
      unlock: 'pack_chagee', tags: ['pure_tea', 'osmanthus', 'warm', 'classic'],
      palette: { base: '#f7f1dc', liquid: '#dcc27a', accent: '#e9c15c' }
    },
    {
      id: 'peach_oolong', name: '花田乌龙', brand: '霸王茶姬', price: 22,
      recipe: { tea: 'duck', milk: 'fresh', foam: null, fruit: 'peachfruit', toppings: [], syrup: null },
      unlock: 'pack_chagee', tags: ['fruit', 'pure_tea', 'iced', 'trendy'],
      palette: { base: '#fff0e6', liquid: '#f4a98a', accent: '#e07a55' }
    },
    {
      id: 'white_fog', name: '白雾红尘', brand: '霸王茶姬', price: 19,
      recipe: { tea: 'dahongpao', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: null },
      unlock: 'pack_chagee', tags: ['pure_tea', 'milk', 'classic'],
      palette: { base: '#f2eee4', liquid: '#d8c6a8', accent: '#b5744b' }
    },
    {
      id: 'green_guanyin', name: '青沫观音', brand: '霸王茶姬', price: 22,
      recipe: { tea: 'tieguanyin', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: null },
      unlock: 'pack_chagee', tags: ['pure_tea', 'milk', 'classic'],
      palette: { base: '#f1f6e4', liquid: '#d5dfb2', accent: '#b9cf8f' }
    },
    {
      id: 'magnolia', name: '万里木兰', brand: '霸王茶姬', price: 21,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: 'vanilla' },
      unlock: 'pack_chagee', tags: ['pure_tea', 'milk', 'classic'],
      palette: { base: '#f5f0e0', liquid: '#dcc9a0', accent: '#f0e3c0' }
    },
    {
      id: 'matcha_snow', name: '抹茶雪顶', brand: '本店特调', price: 26,
      recipe: { tea: 'matcha', milk: null, foam: 'cream', fruit: null, toppings: ['redbean'], syrup: null },
      unlock: 'pack_original', tags: ['matcha', 'rich', 'trendy'],
      palette: { base: '#eef5e2', liquid: '#8fbf6a', accent: '#fffaf0' }
    },
    {
      id: 'coconut_taro', name: '生椰芋泥', brand: '本店特调', price: 24,
      recipe: { tea: 'jasmine', milk: 'coconut', foam: null, fruit: null, toppings: ['taro'], syrup: null },
      unlock: 'pack_original', tags: ['milk', 'coconut', 'taro', 'rich'],
      palette: { base: '#f3f0f7', liquid: '#ddd3ea', accent: '#b9a2d9' }
    },
    {
      id: 'oat_oolong', name: '燕麦乌龙', brand: '本店特调', price: 22,
      recipe: { tea: 'duck', milk: 'oat', foam: null, fruit: null, toppings: [], syrup: null },
      unlock: 'pack_original', tags: ['milk', 'pure_tea', 'light'],
      palette: { base: '#f6efe0', liquid: '#d9c9a6', accent: '#b9a06a' }
    },
    {
      id: 'jelly_milk', name: '椰果仙草奶茶', brand: '本店特调', price: 20,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['coconutjelly', 'grassjelly'], syrup: null },
      unlock: 'pack_original', tags: ['milk', 'classic', 'light'],
      palette: { base: '#f6f1e3', liquid: '#d9c6a8', accent: '#3f3a35' }
    },
    {
      id: 'mochi_redbean', name: '麻薯红豆奶茶', brand: '本店特调', price: 23,
      recipe: { tea: 'ceylon', milk: 'fresh', foam: null, fruit: null, toppings: ['mochi', 'redbean'], syrup: null },
      unlock: 'pack_original', tags: ['milk', 'rich', 'warm'],
      palette: { base: '#f7ebea', liquid: '#c9938f', accent: '#8e3b3b' }
    },
    {
      id: 'fermented_osmanthus', name: '酒酿桂花奶茶', brand: '本店特调', price: 24,
      recipe: { tea: 'duck', milk: 'fresh', foam: null, fruit: null, toppings: [], syrup: ['fermented', 'osmanthus'] },
      unlock: 'pack_original', tags: ['milk', 'osmanthus', 'warm', 'trendy'],
      palette: { base: '#faf3e3', liquid: '#e6cf9c', accent: '#e9c15c' }
    }
  ];

  // ---------------------------------------------------------------------------
  // EXTRA DRINKS（75）：喜茶/奈雪/1点点/霸王茶姬/本店补款 + 星巴克/CoCo都可/沪上阿姨/蜜雪冰城/茶百道。
  // 全部复用现有原料；新增品牌各自用一个菜单研发包解锁。
  // ---------------------------------------------------------------------------
  const EXTRA_DRINKS = [
    // 喜茶 +3
    makeMenuDrink('heytea_berry_cheese', '芝芝莓莓', '喜茶', 24, 'pack_heytea1', ['fruit', 'cheese', 'trendy', 'iced'], ['jasmine', null, 'cheese', 'strawberry', [], null], ['#ffe9ef', '#ef7d9a', '#d94f75']),
    makeMenuDrink('heytea_peach_cheese', '芝芝桃桃', '喜茶', 24, 'pack_heytea1', ['fruit', 'cheese', 'trendy', 'iced'], ['duck', null, 'cheese', 'peachfruit', [], null], ['#fff0e6', '#f4a98a', '#e07a55']),
    makeMenuDrink('heytea_coconut_mango', '生椰芒芒', '喜茶', 25, 'pack_heytea2', ['fruit', 'coconut', 'trendy', 'iced'], ['four', 'coconut', null, 'mango', ['coconutjelly'], null], ['#fff3d9', '#f2c14e', '#f6f2e6']),
    // 奈雪 +3
    makeMenuDrink('nayuki_peach_cheese', '霸气芝士桃桃', '奈雪', 25, 'pack_nayuki1', ['fruit', 'cheese', 'classic', 'iced'], ['jasmine', null, 'cheese', 'peachfruit', [], null], ['#fff0e6', '#f4a98a', '#fdf2d2']),
    makeMenuDrink('nayuki_berry_cheese', '霸气莓莓', '奈雪', 24, 'pack_nayuki1', ['fruit', 'cheese', 'classic', 'iced'], ['four', null, 'cheese', 'strawberry', [], null], ['#ffe9ef', '#ef7d9a', '#fdf2d2']),
    makeMenuDrink('nayuki_coconut_taro', '生椰芋泥', '奈雪', 24, 'pack_nayuki2', ['milk', 'coconut', 'taro', 'rich'], ['jasmine', 'coconut', null, null, ['taro'], null], ['#f3f0f7', '#ddd3ea', '#b9a2d9']),
    // 1点点 +3
    makeMenuDrink('yidiandian_oolong_milk', '乌龙奶茶', '1点点', 18, 'pack_yidiandian', ['milk', 'classic', 'warm'], ['duck', 'fresh', null, null, ['blackpearl'], null], ['#f5e9d9', '#c98a5b', '#4a2f22']),
    makeMenuDrink('yidiandian_four_milk', '四季奶青', '1点点', 17, 'pack_yidiandian', ['milk', 'classic', 'light'], ['four', 'fresh', null, null, [], null], ['#eef5e0', '#cfd9a8', '#cfe0a3']),
    makeMenuDrink('yidiandian_redbean_milk', '红豆奶茶', '1点点', 19, 'pack_yidiandian', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', null, null, ['redbean'], null], ['#f7ebea', '#c9938f', '#8e3b3b']),
    // 霸王茶姬 +3
    makeMenuDrink('chagee_osmanthus', '桂花茶姬', '霸王茶姬', 21, 'pack_chagee', ['pure_tea', 'osmanthus', 'warm'], ['duck', 'fresh', null, null, [], 'osmanthus'], ['#fff4dc', '#e7cf9a', '#e9c15c']),
    makeMenuDrink('chagee_coconut', '生椰茶姬', '霸王茶姬', 22, 'pack_chagee', ['milk', 'coconut', 'light'], ['jasmine', 'coconut', null, null, ['agar'], null], ['#f6f2e6', '#e9e2cc', '#cfd9a8']),
    makeMenuDrink('chagee_taro', '芋泥茶姬', '霸王茶姬', 23, 'pack_chagee', ['milk', 'taro', 'rich'], ['ceylon', 'fresh', null, null, ['taro'], 'brownsugar'], ['#f1eaf8', '#b9a2d9', '#7a4a2a']),
    // 本店特调 +3
    makeMenuDrink('house_orange_tea', '满杯橙子', '本店特调', 20, 'pack_original', ['fruit', 'citrus', 'iced', 'light'], ['four', null, null, 'orange', [], null], ['#fff0d9', '#f08a3c', '#cf6a1f']),
    makeMenuDrink('house_peach_oolong', '蜜桃乌龙', '本店特调', 21, 'pack_original', ['fruit', 'pure_tea', 'iced'], ['duck', null, null, 'peachfruit', [], 'peach'], ['#fff0e6', '#f4a98a', '#f2a0a0']),
    makeMenuDrink('house_grapefruit', '柚见四季', '本店特调', 20, 'pack_original', ['fruit', 'citrus', 'iced', 'light'], ['four', null, null, 'grapefruit', ['agar'], null], ['#ffe9e3', '#f07a6a', '#e8f2ee']),
    // 星巴克 +12
    makeMenuDrink('sb_black_tea_latte', '红茶拿铁', '星巴克', 28, 'pack_starbucks', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', 'milkfoam', null, [], null], ['#f7ead8', '#d7b98c', '#fdf2d2']),
    makeMenuDrink('sb_matcha_frap', '抹茶星冰乐', '星巴克', 32, 'pack_starbucks', ['matcha', 'rich', 'iced'], ['matcha', 'fresh', null, null, ['icecream'], 'vanilla'], ['#eef5e2', '#8fbf6a', '#fff4e0']),
    makeMenuDrink('sb_caramel_macchiato', '焦糖玛奇朵', '星巴克', 30, 'pack_starbucks', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', 'milkfoam', null, [], 'caramel'], ['#f3e5d8', '#a9764c', '#b5763a']),
    makeMenuDrink('sb_vanilla_latte', '香草拿铁', '星巴克', 29, 'pack_starbucks', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', 'milkfoam', null, [], 'vanilla'], ['#f5f0e0', '#dcc9a0', '#f0e3c0']),
    makeMenuDrink('sb_oat_latte', '燕麦拿铁', '星巴克', 30, 'pack_starbucks', ['milk', 'light', 'warm'], ['ceylon', 'oat', 'milkfoam', null, [], null], ['#f6efe0', '#d9c9a6', '#e8dcc2']),
    makeMenuDrink('sb_mocha', '摩卡可可', '星巴克', 31, 'pack_starbucks', ['milk', 'cocoa', 'rich'], ['ceylon', 'fresh', 'cream', null, [], 'cocoa'], ['#f0e4d8', '#8a5a3c', '#6b4630']),
    makeMenuDrink('sb_peach_shaker', '冰摇桃桃', '星巴克', 28, 'pack_starbucks', ['fruit', 'iced', 'light'], ['jasmine', null, null, 'peachfruit', [], 'peach'], ['#fff0e6', '#f4a98a', '#f2a0a0']),
    makeMenuDrink('sb_berry_shaker', '冰摇红莓', '星巴克', 28, 'pack_starbucks', ['fruit', 'iced', 'light'], ['four', null, null, 'strawberry', [], null], ['#ffe9ef', '#ef7d9a', '#f7e0e6']),
    makeMenuDrink('sb_matcha_latte', '抹茶拿铁', '星巴克', 29, 'pack_starbucks', ['matcha', 'milk', 'warm'], ['matcha', 'fresh', null, null, [], null], ['#eef5e2', '#a9cf8a', '#f4e4ce']),
    makeMenuDrink('sb_osmanthus_latte', '桂花拿铁', '星巴克', 29, 'pack_starbucks', ['milk', 'osmanthus', 'warm'], ['ceylon', 'fresh', 'milkfoam', null, [], 'osmanthus'], ['#fff4dc', '#e7cf9a', '#e9c15c']),
    makeMenuDrink('sb_coconut_latte', '生椰拿铁', '星巴克', 29, 'pack_starbucks', ['milk', 'coconut', 'light'], ['ceylon', 'coconut', null, null, [], null], ['#f6f2e6', '#e9e2cc', '#f4e4ce']),
    makeMenuDrink('sb_cocoa_frap', '可可碎片星冰乐', '星巴克', 33, 'pack_starbucks', ['cocoa', 'rich', 'iced'], ['ceylon', 'fresh', null, null, ['icecream'], 'cocoa'], ['#f0e4d8', '#8a5a3c', '#fff4e0']),
    // CoCo都可 +12
    makeMenuDrink('coco_milk_tea', '都可奶茶', 'CoCo都可', 14, 'pack_coco', ['milk', 'classic', 'warm'], ['dahongpao', 'fresh', null, null, ['blackpearl'], null], ['#f5e9d9', '#c98a5b', '#4a2f22']),
    makeMenuDrink('coco_pearl_milk', '珍珠奶茶', 'CoCo都可', 13, 'pack_coco', ['milk', 'boba', 'classic'], ['ceylon', 'fresh', null, null, ['blackpearl'], null], ['#f5e9d9', '#c98a5b', '#4a2f22']),
    makeMenuDrink('coco_pudding', '布丁奶茶', 'CoCo都可', 14, 'pack_coco', ['milk', 'classic'], ['four', 'fresh', null, null, ['pudding'], null], ['#f6f1e3', '#e2c27a', '#f2c94c']),
    makeMenuDrink('coco_taro_boba', '芋泥啵啵', 'CoCo都可', 17, 'pack_coco', ['milk', 'taro', 'boba', 'rich'], ['ceylon', 'fresh', null, null, ['taro', 'boba'], 'brownsugar'], ['#f1eaf8', '#b9a2d9', '#5a3a2a']),
    makeMenuDrink('coco_taro_barley', '鲜芋青稞', 'CoCo都可', 17, 'pack_coco', ['milk', 'taro', 'boba'], ['ceylon', 'fresh', null, null, ['taro', 'barley'], null], ['#f1eaf8', '#c9b98a', '#b9a2d9']),
    makeMenuDrink('coco_lemon', '柠檬蜜', 'CoCo都可', 11, 'pack_coco', ['fruit', 'citrus', 'iced', 'light'], ['four', null, null, 'lemon', [], 'peach'], ['#fdf7d9', '#f4d35e', '#f2a0a0']),
    makeMenuDrink('coco_mango_latte', '芒果欧蕾', 'CoCo都可', 16, 'pack_coco', ['fruit', 'milk', 'iced'], ['jasmine', 'fresh', null, 'mango', [], null], ['#fff3d9', '#f2c14e', '#f4e4ce']),
    makeMenuDrink('coco_strawberry', '草莓欧蕾', 'CoCo都可', 16, 'pack_coco', ['fruit', 'milk', 'iced'], ['four', 'fresh', null, 'strawberry', [], null], ['#ffe9ef', '#ef7d9a', '#f4e4ce']),
    makeMenuDrink('coco_double', '双拼奶茶', 'CoCo都可', 15, 'pack_coco', ['milk', 'classic', 'boba'], ['ceylon', 'fresh', null, null, ['blackpearl', 'coconutjelly'], null], ['#f5e9d9', '#c98a5b', '#f2efe3']),
    makeMenuDrink('coco_redbean_mochi', '红豆麻薯', 'CoCo都可', 16, 'pack_coco', ['milk', 'taro', 'warm'], ['ceylon', 'fresh', null, null, ['redbean', 'mochi'], null], ['#f7ebea', '#c9938f', '#f6e8d8']),
    makeMenuDrink('coco_caramel', '焦糖奶茶', 'CoCo都可', 14, 'pack_coco', ['milk', 'warm', 'rich'], ['ceylon', 'fresh', null, null, [], 'caramel'], ['#f7e9d4', '#c9925a', '#b5763a']),
    makeMenuDrink('coco_coconut_jelly', '椰果奶茶', 'CoCo都可', 13, 'pack_coco', ['milk', 'classic', 'coconut'], ['four', 'fresh', null, null, ['coconutjelly'], null], ['#f6f1e3', '#d9c6a8', '#f2efe3']),
    // 沪上阿姨 +12
    makeMenuDrink('hushang_blood_rice', '血糯米奶茶', '沪上阿姨', 16, 'pack_hushang', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', null, null, ['redbean', 'barley'], null], ['#f7ebea', '#c9938f', '#8e3b3b']),
    makeMenuDrink('hushang_taro_boba', '芋泥啵啵奶茶', '沪上阿姨', 17, 'pack_hushang', ['milk', 'taro', 'boba', 'rich'], ['dahongpao', 'fresh', null, null, ['taro', 'boba'], null], ['#f1eaf8', '#b9a2d9', '#5a3a2a']),
    makeMenuDrink('hushang_mango_sago', '杨枝甘露', '沪上阿姨', 19, 'pack_hushang', ['fruit', 'coconut', 'trendy', 'iced'], ['jasmine', 'coconut', null, 'mango', ['coconutjelly'], null], ['#fff3d9', '#f2c14e', '#f6f2e6']),
    makeMenuDrink('hushang_grape_cheese', '芝士葡萄', '沪上阿姨', 21, 'pack_hushang', ['fruit', 'cheese', 'trendy', 'iced'], ['duck', null, 'cheese', 'grape', [], null], ['#f2e9fb', '#8f6fc9', '#fdf2d2']),
    makeMenuDrink('hushang_coconut_latte', '生椰拿铁', '沪上阿姨', 18, 'pack_hushang', ['milk', 'coconut', 'light'], ['ceylon', 'coconut', 'milkfoam', null, [], null], ['#f6f2e6', '#e9e2cc', '#fdf2d2']),
    makeMenuDrink('hushang_lemon_tea', '柠檬茶', '沪上阿姨', 12, 'pack_hushang', ['fruit', 'citrus', 'iced', 'light'], ['four', null, null, 'lemon', [], 'peach'], ['#fdf7d9', '#f4d35e', '#f2a0a0']),
    makeMenuDrink('hushang_strawberry_boba', '草莓啵啵', '沪上阿姨', 17, 'pack_hushang', ['fruit', 'milk', 'boba', 'iced'], ['jasmine', 'fresh', null, 'strawberry', ['boba'], null], ['#ffe9ef', '#ef7d9a', '#5a3a2a']),
    makeMenuDrink('hushang_peach_oolong', '桃桃乌龙', '沪上阿姨', 16, 'pack_hushang', ['fruit', 'pure_tea', 'iced'], ['duck', null, null, 'peachfruit', ['agar'], null], ['#fff0e6', '#f4a98a', '#e8f2ee']),
    makeMenuDrink('hushang_matcha_cheese', '抹茶奶盖', '沪上阿姨', 20, 'pack_hushang', ['matcha', 'cheese', 'rich'], ['matcha', null, 'cheese', null, ['redbean'], null], ['#eef5e2', '#8fbf6a', '#8e3b3b']),
    makeMenuDrink('hushang_brown_sugar', '黑糖珍珠奶茶', '沪上阿姨', 18, 'pack_hushang', ['milk', 'boba', 'warm', 'rich'], ['dahongpao', 'thick', null, null, ['boba'], 'brownsugar'], ['#f3e5d8', '#a9764c', '#5a3a2a']),
    makeMenuDrink('hushang_coconut_jelly', '椰果奶茶', '沪上阿姨', 14, 'pack_hushang', ['milk', 'coconut', 'classic'], ['ceylon', 'fresh', null, null, ['coconutjelly'], null], ['#f6f1e3', '#d9c6a8', '#f2efe3']),
    makeMenuDrink('hushang_cocoa_taro', '可可芋泥', '沪上阿姨', 19, 'pack_hushang', ['milk', 'taro', 'cocoa', 'rich'], ['ceylon', 'fresh', null, null, ['taro'], 'cocoa'], ['#f0e4d8', '#8a5a3c', '#b9a2d9']),
    // 蜜雪冰城 +12
    makeMenuDrink('mixue_lemonade', '冰鲜柠檬水', '蜜雪冰城', 7, 'pack_mixue', ['fruit', 'citrus', 'iced', 'light'], ['four', null, null, 'lemon', [], 'peach'], ['#fdf7d9', '#f4d35e', '#f2a0a0']),
    makeMenuDrink('mixue_pearl_milk', '珍珠奶茶', '蜜雪冰城', 8, 'pack_mixue', ['milk', 'boba', 'classic'], ['ceylon', 'fresh', null, null, ['blackpearl'], null], ['#f5e9d9', '#c98a5b', '#4a2f22']),
    makeMenuDrink('mixue_coconut_jelly', '椰果奶茶', '蜜雪冰城', 8, 'pack_mixue', ['milk', 'coconut', 'classic'], ['four', 'fresh', null, null, ['coconutjelly'], null], ['#f6f1e3', '#d9c6a8', '#f2efe3']),
    makeMenuDrink('mixue_orange', '满杯橙子', '蜜雪冰城', 9, 'pack_mixue', ['fruit', 'citrus', 'iced'], ['four', null, null, 'orange', [], null], ['#fff0d9', '#f08a3c', '#cf6a1f']),
    makeMenuDrink('mixue_strawberry_shake', '草莓摇摇奶昔', '蜜雪冰城', 10, 'pack_mixue', ['fruit', 'milk', 'iced', 'rich'], ['jasmine', 'fresh', null, 'strawberry', ['icecream'], null], ['#ffe9ef', '#ef7d9a', '#fff4e0']),
    makeMenuDrink('mixue_peach_four', '蜜桃四季春', '蜜雪冰城', 9, 'pack_mixue', ['fruit', 'pure_tea', 'iced'], ['four', null, null, 'peachfruit', [], 'peach'], ['#fff0e6', '#f4a98a', '#f2a0a0']),
    makeMenuDrink('mixue_matcha_shake', '抹茶奶昔', '蜜雪冰城', 11, 'pack_mixue', ['matcha', 'milk', 'rich'], ['matcha', 'fresh', null, null, ['icecream'], null], ['#eef5e2', '#8fbf6a', '#fff4e0']),
    makeMenuDrink('mixue_brown_sugar', '黑糖珍珠', '蜜雪冰城', 10, 'pack_mixue', ['milk', 'boba', 'warm', 'rich'], ['ceylon', 'thick', null, null, ['boba'], 'brownsugar'], ['#f3e5d8', '#a9764c', '#5a3a2a']),
    makeMenuDrink('mixue_grape_boba', '葡萄啵啵', '蜜雪冰城', 11, 'pack_mixue', ['fruit', 'milk', 'boba', 'iced'], ['jasmine', 'fresh', null, 'grape', ['boba'], null], ['#f3e8ff', '#9a7fd1', '#5a3a2a']),
    makeMenuDrink('mixue_redbean', '红豆奶茶', '蜜雪冰城', 9, 'pack_mixue', ['milk', 'classic', 'warm'], ['ceylon', 'fresh', null, null, ['redbean'], null], ['#f7ebea', '#c9938f', '#8e3b3b']),
    makeMenuDrink('mixue_pudding', '布丁奶茶', '蜜雪冰城', 9, 'pack_mixue', ['milk', 'classic'], ['four', 'fresh', null, null, ['pudding'], null], ['#f6f1e3', '#e2c27a', '#f2c94c']),
    makeMenuDrink('mixue_green_grape', '青提果茶', '蜜雪冰城', 11, 'pack_mixue', ['fruit', 'iced', 'light'], ['jasmine', null, null, 'greengrape', ['agar'], null], ['#eef8dd', '#a8d16a', '#e8f2ee']),
    // 茶百道 +12
    makeMenuDrink('chabaidao_mango', '杨枝甘露', '茶百道', 19, 'pack_chabaidao', ['fruit', 'coconut', 'trendy', 'iced'], ['jasmine', 'coconut', null, 'mango', ['coconutjelly'], null], ['#fff3d9', '#f2c14e', '#f6f2e6']),
    makeMenuDrink('chabaidao_soy', '豆乳玉麒麟', '茶百道', 20, 'pack_chabaidao', ['milk', 'rich', 'trendy'], ['duck', 'fresh', 'milkfoam', null, ['redbean'], 'vanilla'], ['#f5f0e0', '#dcc9a0', '#8e3b3b']),
    makeMenuDrink('chabaidao_taro', '芋圆啵啵', '茶百道', 18, 'pack_chabaidao', ['milk', 'taro', 'boba'], ['ceylon', 'fresh', null, null, ['taro', 'boba'], null], ['#f1eaf8', '#b9a2d9', '#5a3a2a']),
    makeMenuDrink('chabaidao_grape', '葡萄冻冻', '茶百道', 19, 'pack_chabaidao', ['fruit', 'iced', 'trendy'], ['duck', null, null, 'grape', ['agar'], null], ['#f2e9fb', '#8f6fc9', '#e8f2ee']),
    makeMenuDrink('chabaidao_strawberry', '草莓奶冻', '茶百道', 18, 'pack_chabaidao', ['fruit', 'milk', 'rich', 'iced'], ['four', 'fresh', null, 'strawberry', ['pudding'], null], ['#ffe9ef', '#ef7d9a', '#f2c94c']),
    makeMenuDrink('chabaidao_matcha', '抹茶奶芙', '茶百道', 21, 'pack_chabaidao', ['matcha', 'milk', 'rich'], ['matcha', 'fresh', 'cream', null, [], null], ['#eef5e2', '#8fbf6a', '#fffaf0']),
    makeMenuDrink('chabaidao_osmanthus', '桂花酒酿', '茶百道', 20, 'pack_chabaidao', ['milk', 'osmanthus', 'warm'], ['duck', 'fresh', null, null, [], ['osmanthus', 'fermented']], ['#faf3e3', '#e6cf9c', '#e9c15c']),
    makeMenuDrink('chabaidao_coconut_peach', '生椰桃桃', '茶百道', 19, 'pack_chabaidao', ['fruit', 'coconut', 'iced'], ['jasmine', 'coconut', null, 'peachfruit', [], null], ['#fff0e6', '#f4a98a', '#f6f2e6']),
    makeMenuDrink('chabaidao_boba', '黑糖波霸', '茶百道', 17, 'pack_chabaidao', ['milk', 'boba', 'warm', 'rich'], ['dahongpao', 'thick', null, null, ['boba'], 'brownsugar'], ['#f3e5d8', '#a9764c', '#5a3a2a']),
    makeMenuDrink('chabaidao_caramel', '焦糖布丁', '茶百道', 17, 'pack_chabaidao', ['milk', 'rich', 'warm'], ['ceylon', 'fresh', null, null, ['pudding'], 'caramel'], ['#f7e9d4', '#c9925a', '#f2c94c']),
    makeMenuDrink('chabaidao_green_grape', '青提茉莉', '茶百道', 18, 'pack_chabaidao', ['fruit', 'pure_tea', 'light'], ['jasmine', null, null, 'greengrape', [], null], ['#eef8dd', '#a8d16a', '#cfe0a3']),
    makeMenuDrink('chabaidao_grapefruit', '红柚茶', '茶百道', 17, 'pack_chabaidao', ['fruit', 'citrus', 'iced'], ['four', null, null, 'grapefruit', [], 'osmanthus'], ['#ffe9e3', '#f07a6a', '#e9c15c'])
  ];
  DRINKS.push(...EXTRA_DRINKS);


  // ---------------------------------------------------------------------------
  // RESEARCH（27）：id, branch, name, cost, prereq[], unlocks{ingredients,drinks,flags}
  // ---------------------------------------------------------------------------
  const RESEARCH = [
    { id: 'tea_adv', branch: 'ingredient', name: '进阶茶底', cost: 400, prereq: [], unlocks: { ingredients: ['duck', 'ceylon'], drinks: [], flags: [] } },
    { id: 'tea_special', branch: 'ingredient', name: '特种茶底', cost: 900, prereq: ['tea_adv'], unlocks: { ingredients: ['tieguanyin', 'matcha'], drinks: [], flags: [] } },
    { id: 'milk_dairy', branch: 'ingredient', name: '厚乳与生椰', cost: 500, prereq: [], unlocks: { ingredients: ['thick', 'coconut'], drinks: [], flags: [] } },
    { id: 'milk_plant', branch: 'ingredient', name: '燕麦奶', cost: 650, prereq: ['milk_dairy'], unlocks: { ingredients: ['oat'], drinks: [], flags: [] } },
    { id: 'foam_tech', branch: 'ingredient', name: '奶盖工艺', cost: 600, prereq: ['milk_dairy'], unlocks: { ingredients: ['milkfoam', 'cream'], drinks: [], flags: [] } },
    { id: 'topping_classic', branch: 'ingredient', name: '经典小料', cost: 400, prereq: [], unlocks: { ingredients: ['coconutjelly', 'grassjelly', 'pudding', 'redbean', 'agar', 'icecream'], drinks: [], flags: [] } },
    { id: 'topping_craft', branch: 'ingredient', name: '手作小料', cost: 800, prereq: ['topping_classic'], unlocks: { ingredients: ['boba', 'taro', 'mochi', 'barley', 'popping'], drinks: [], flags: [] } },
    { id: 'fruit_tropical', branch: 'ingredient', name: '热带水果', cost: 450, prereq: [], unlocks: { ingredients: ['mango', 'orange', 'grapefruit', 'lemon'], drinks: [], flags: [] } },
    { id: 'fruit_premium', branch: 'ingredient', name: '时令水果', cost: 600, prereq: ['fruit_tropical'], unlocks: { ingredients: ['greengrape', 'peachfruit'], drinks: [], flags: [] } },
    { id: 'syrup_flavor', branch: 'ingredient', name: '风味糖浆', cost: 500, prereq: [], unlocks: { ingredients: ['brownsugar', 'osmanthus', 'caramel', 'peach', 'vanilla', 'cocoa', 'fermented'], drinks: [], flags: [] } },
    { id: 'pack_heytea1', branch: 'menu', name: '喜茶经典', cost: 600, prereq: ['tea_adv', 'fruit_tropical'], unlocks: { ingredients: [], drinks: ['mango', 'greengrape', 'grapefruit', 'heytea_berry_cheese', 'heytea_peach_cheese'], flags: [] } },
    { id: 'pack_heytea2', branch: 'menu', name: '喜茶进阶', cost: 900, prereq: ['tea_adv', 'milk_dairy', 'topping_craft', 'syrup_flavor'], unlocks: { ingredients: [], drinks: ['brownsugar_boba', 'taro_boba', 'heytea_coconut_mango'], flags: [] } },
    { id: 'pack_nayuki1', branch: 'menu', name: '奈雪经典', cost: 650, prereq: ['tea_adv', 'foam_tech', 'fruit_tropical'], unlocks: { ingredients: [], drinks: ['orange', 'grape_cheese', 'duck_treasure', 'nayuki_peach_cheese', 'nayuki_berry_cheese'], flags: [] } },
    { id: 'pack_nayuki2', branch: 'menu', name: '奈雪进阶', cost: 800, prereq: ['tea_adv', 'syrup_flavor', 'topping_classic'], unlocks: { ingredients: [], drinks: ['osmanthus_milk', 'cocoa_treasure', 'nayuki_coconut_taro'], flags: [] } },
    { id: 'pack_yidiandian', branch: 'menu', name: '1点点经典', cost: 750, prereq: ['tea_adv', 'milk_plant', 'foam_tech', 'topping_classic', 'syrup_flavor'], unlocks: { ingredients: [], drinks: ['four_marquise', 'icecream_blacktea', 'ovaltine', 'caramel_milk', 'lemon_tea', 'yidiandian_oolong_milk', 'yidiandian_four_milk', 'yidiandian_redbean_milk'], flags: [] } },
    { id: 'pack_chagee', branch: 'menu', name: '霸王茶姬进阶', cost: 850, prereq: ['tea_special', 'syrup_flavor'], unlocks: { ingredients: [], drinks: ['osmanthus_oolong', 'peach_oolong', 'white_fog', 'green_guanyin', 'magnolia', 'chagee_osmanthus', 'chagee_coconut', 'chagee_taro'], flags: [] } },
    { id: 'pack_original', branch: 'menu', name: '本店特调', cost: 1200, prereq: ['tea_special', 'milk_plant', 'foam_tech', 'topping_craft', 'fruit_premium', 'syrup_flavor'], unlocks: { ingredients: [], drinks: ['matcha_snow', 'coconut_taro', 'oat_oolong', 'jelly_milk', 'mochi_redbean', 'fermented_osmanthus', 'house_orange_tea', 'house_peach_oolong', 'house_grapefruit'], flags: [] } },
    { id: 'pack_starbucks', branch: 'menu', name: '星巴克菜单', cost: 1600, prereq: ['tea_adv', 'tea_special', 'milk_plant', 'foam_tech', 'syrup_flavor'], unlocks: { ingredients: [], drinks: ['sb_black_tea_latte', 'sb_matcha_frap', 'sb_caramel_macchiato', 'sb_vanilla_latte', 'sb_oat_latte', 'sb_mocha', 'sb_peach_shaker', 'sb_berry_shaker', 'sb_matcha_latte', 'sb_osmanthus_latte', 'sb_coconut_latte', 'sb_cocoa_frap'], flags: [] } },
    { id: 'pack_coco', branch: 'menu', name: 'CoCo都可菜单', cost: 1000, prereq: ['tea_adv', 'topping_classic', 'fruit_tropical'], unlocks: { ingredients: [], drinks: ['coco_milk_tea', 'coco_pearl_milk', 'coco_pudding', 'coco_taro_boba', 'coco_taro_barley', 'coco_lemon', 'coco_mango_latte', 'coco_strawberry', 'coco_double', 'coco_redbean_mochi', 'coco_caramel', 'coco_coconut_jelly'], flags: [] } },
    { id: 'pack_hushang', branch: 'menu', name: '沪上阿姨菜单', cost: 1300, prereq: ['tea_adv', 'tea_special', 'milk_dairy', 'fruit_premium', 'topping_craft'], unlocks: { ingredients: [], drinks: ['hushang_blood_rice', 'hushang_taro_boba', 'hushang_mango_sago', 'hushang_grape_cheese', 'hushang_coconut_latte', 'hushang_lemon_tea', 'hushang_strawberry_boba', 'hushang_peach_oolong', 'hushang_matcha_cheese', 'hushang_brown_sugar', 'hushang_coconut_jelly', 'hushang_cocoa_taro'], flags: [] } },
    { id: 'pack_mixue', branch: 'menu', name: '蜜雪冰城菜单', cost: 900, prereq: ['tea_adv', 'fruit_tropical', 'milk_plant'], unlocks: { ingredients: [], drinks: ['mixue_lemonade', 'mixue_pearl_milk', 'mixue_coconut_jelly', 'mixue_orange', 'mixue_strawberry_shake', 'mixue_peach_four', 'mixue_matcha_shake', 'mixue_brown_sugar', 'mixue_grape_boba', 'mixue_redbean', 'mixue_pudding', 'mixue_green_grape'], flags: [] } },
    { id: 'pack_chabaidao', branch: 'menu', name: '茶百道菜单', cost: 1400, prereq: ['tea_adv', 'tea_special', 'foam_tech', 'fruit_premium', 'topping_classic'], unlocks: { ingredients: [], drinks: ['chabaidao_mango', 'chabaidao_soy', 'chabaidao_taro', 'chabaidao_grape', 'chabaidao_strawberry', 'chabaidao_matcha', 'chabaidao_osmanthus', 'chabaidao_coconut_peach', 'chabaidao_boba', 'chabaidao_caramel', 'chabaidao_green_grape', 'chabaidao_grapefruit'], flags: [] } },
    { id: 'permit_staff', branch: 'business', name: '招聘许可', cost: 500, prereq: [], unlocks: { ingredients: [], drinks: [], flags: ['staffHiring'], staffSlots: 0 } },
    { id: 'staff_cap1', branch: 'business', name: '扩招许可', cost: 700, prereq: ['permit_staff'], unlocks: { ingredients: [], drinks: [], flags: ['staffCap1'], staffSlots: 2 } },
    { id: 'staff_cap2', branch: 'business', name: '员工宿舍', cost: 1100, prereq: ['staff_cap1'], unlocks: { ingredients: [], drinks: [], flags: ['staffCap2'], staffSlots: 2 } },
    { id: 'platform_blue', branch: 'business', name: '小蓝外卖', cost: 900, prereq: [], unlocks: { ingredients: [], drinks: [], flags: ['platformBlue'] } },
    { id: 'platform_yellow', branch: 'business', name: '小黄外卖', cost: 1400, prereq: ['platform_blue'], unlocks: { ingredients: [], drinks: [], flags: ['platformYellow'] } },
    // 店面环境：提升门店观感，影响客流、耐心、价格容忍、好评口碑与员工出杯效率。
    { id: 'env_lamp1', branch: 'env', name: '暖光照明', cost: 360, prereq: [], unlocks: { ingredients: [], drinks: [], flags: [], env: { lighting: 1 } } },
    { id: 'env_lamp2', branch: 'env', name: '灯带与招牌', cost: 820, prereq: ['env_lamp1'], unlocks: { ingredients: [], drinks: [], flags: [], env: { lighting: 1 } } },
    { id: 'env_seat1', branch: 'env', name: '卡座区', cost: 420, prereq: [], unlocks: { ingredients: [], drinks: [], flags: [], env: { seating: 1 } } },
    { id: 'env_seat2', branch: 'env', name: '动线改造', cost: 900, prereq: ['env_seat1'], unlocks: { ingredients: [], drinks: [], flags: [], env: { seating: 1 } } },
    { id: 'env_plant1', branch: 'env', name: '绿植墙', cost: 380, prereq: [], unlocks: { ingredients: [], drinks: [], flags: [], env: { plants: 1 } } },
    { id: 'env_plant2', branch: 'env', name: '艺术装饰', cost: 880, prereq: ['env_plant1'], unlocks: { ingredients: [], drinks: [], flags: [], env: { plants: 1 } } },
    { id: 'env_music1', branch: 'env', name: '背景音响', cost: 400, prereq: [], unlocks: { ingredients: [], drinks: [], flags: [], env: { music: 1 } } },
    { id: 'env_music2', branch: 'env', name: '歌单订阅', cost: 860, prereq: ['env_music1'], unlocks: { ingredients: [], drinks: [], flags: [], env: { music: 1 } } },
    { id: 'env_design', branch: 'env', name: '整体环境设计', cost: 1400, prereq: ['env_lamp1', 'env_seat1', 'env_plant1', 'env_music1'], unlocks: { ingredients: [], drinks: [], flags: [], env: { lighting: 1, seating: 1, plants: 1, music: 1 } } }
  ];

  // ---------------------------------------------------------------------------
  // EQUIPMENT（7 条线 × 3 级）：effects 为每级增量，等级 0 = 未购买。
  // key 必须与 core.equipmentEffects 的实现一致；UI 直接展示这些 effects。
  // brew: teaSlots/brewSpeed；pearl: pearlBonus/pearlSpeed；
  // foam: foamBonus/foamSpeed；sealer: sealSpeed/errorReduce；
  // fridge: shelfMult；station: stations；bag: bagCapacity/deliverySpeed。
  // ---------------------------------------------------------------------------
  const EQUIPMENT = [
    {
      id: 'brew', name: '萃茶机',
      levels: [
        { cost: 800, effects: { teaSlots: 1, brewSpeed: 0.10 } },
        { cost: 1800, effects: { teaSlots: 1, brewSpeed: 0.10 } },
        { cost: 3500, effects: { teaSlots: 1, brewSpeed: 0.10 } }
      ]
    },
    {
      id: 'pearl', name: '珍珠锅',
      levels: [
        { cost: 600, effects: { pearlBonus: 2, pearlSpeed: 0.10 } },
        { cost: 1400, effects: { pearlBonus: 2, pearlSpeed: 0.10 } },
        { cost: 2800, effects: { pearlBonus: 2, pearlSpeed: 0.10 } }
      ]
    },
    {
      id: 'foam', name: '奶盖机',
      levels: [
        { cost: 700, effects: { foamBonus: 2, foamSpeed: 0.10 } },
        { cost: 1600, effects: { foamBonus: 2, foamSpeed: 0.10 } },
        { cost: 3200, effects: { foamBonus: 2, foamSpeed: 0.10 } }
      ]
    },
    {
      id: 'sealer', name: '封口机',
      levels: [
        { cost: 500, effects: { sealSpeed: 0.15, errorReduce: 0.05 } },
        { cost: 1200, effects: { sealSpeed: 0.15, errorReduce: 0.05 } },
        { cost: 2400, effects: { sealSpeed: 0.15, errorReduce: 0.05 } }
      ]
    },
    {
      id: 'fridge', name: '冷柜',
      levels: [
        { cost: 900, effects: { shelfMult: 0.40 } },
        { cost: 2000, effects: { shelfMult: 0.40 } },
        { cost: 4000, effects: { shelfMult: 0.40 } }
      ]
    },
    {
      id: 'station', name: '制作工位',
      levels: [
        { cost: 1200, effects: { stations: 1 } },
        { cost: 2600, effects: { stations: 1 } },
        { cost: 5200, effects: { stations: 1 } }
      ]
    },
    {
      id: 'bag', name: '外卖保温箱',
      levels: [
        { cost: 500, effects: { bagCapacity: 1, deliverySpeed: 0.12 } },
        { cost: 1100, effects: { bagCapacity: 1, deliverySpeed: 0.12 } },
        { cost: 2200, effects: { bagCapacity: 1, deliverySpeed: 0.12 } }
      ]
    }
  ];

  // ---------------------------------------------------------------------------
  // LOCATIONS（3 个位置）：当前店搬迁与连锁分店共用。
  // rent 为每日房租；demandMult 为客流倍率；priceTolerance 为价格容忍度；
  // relocateCost 为搬迁押金/改造；branchCost 为开分店的一次性投入。
  // ---------------------------------------------------------------------------
  const LOCATIONS = [
    {
      id: 'alley', name: '街角小店', short: '街角', desc: '社区街角，租金低，客流稳定。',
      rent: 150, demandMult: 1.0, priceTolerance: 0,
      relocateCost: 0, minDay: 1, minRep: 0,
      branchCost: 4000, branchStaff: 1
    },
    {
      id: 'community', name: '社区临街店', short: '社区', desc: '成熟社区主街，客流比街角高约五成，租金也更高。',
      rent: 280, demandMult: 1.5, priceTolerance: 0.02,
      relocateCost: 2500, minDay: 3, minRep: 65,
      branchCost: 9000, branchStaff: 2
    },
    {
      id: 'mall', name: '商场档口', short: '商场', desc: '商场负一层档口，客流和价格容忍度最高，租金压力也最大。',
      rent: 650, demandMult: 2.2, priceTolerance: 0.05,
      relocateCost: 12000, minDay: 8, minRep: 82,
      branchCost: 24000, branchStaff: 3
    }
  ];

  // ---------------------------------------------------------------------------
  // ENVIRONMENT（4 项门店环境）：等级来自研发节点 unlocks.env，最高 3 级。
  // 效果：客流 / 耐心 / 价格容忍 / 好评口碑 / 员工出杯速度。
  // ---------------------------------------------------------------------------
  const ENVIRONMENT = [
    { id: 'lighting', name: '灯光氛围', glyph: '灯', desc: '暖光让店更好看，好评更容易积累。', effect: '好评口碑增益 +2%/级', color: '#f2b441' },
    { id: 'seating', name: '座位与动线', glyph: '座', desc: '坐得下、走得顺，客人愿意多等一会儿。', effect: '客流 +3%/级，耐心 +4%/级', color: '#8fb56f' },
    { id: 'plants', name: '绿植与装饰', glyph: '植', desc: '好看的店能卖更贵，涨价空间更大。', effect: '价格容忍 +3%/级', color: '#5c8f55' },
    { id: 'music', name: '背景音乐', glyph: '音', desc: '节奏舒服，店员出杯更顺手。', effect: '出杯速度 +2%/级', color: '#b07fd1' }
  ];

  // ---------------------------------------------------------------------------
  // STAFF_ROLES（5）：id, name, station, baseWage, wageStep, statKeys[], glyph, color
  //
  // 日薪 = baseWage（1 级） + 主岗熟练度每级 wageStep + 第二岗每级 secondSkillWage + 随机溢价。
  // baseWage 是「新手价」而不是平均价：1 级的人很便宜，熟练度涨上去才变贵。
  // 这样开局 20 多单的小店也能雇得起一个 3 级制茶师，而 5 级的老师傅工资接近两倍。
  const STAFF_ROLES = [
    { id: 'prep', name: '备料员', station: 'prep', baseWage: 45, wageStep: 30, statKeys: ['speed', 'accuracy'], glyph: '刀', color: '#8fb56f' },
    { id: 'maker', name: '制茶师', station: 'maker', baseWage: 45, wageStep: 36, statKeys: ['speed', 'accuracy'], glyph: '茶', color: '#e08b5f' },
    { id: 'packer', name: '打包员', station: 'packer', baseWage: 38, wageStep: 26, statKeys: ['speed', 'stamina'], glyph: '袋', color: '#d5a13f' },
    { id: 'rider', name: '骑手', station: 'rider', baseWage: 40, wageStep: 28, statKeys: ['speed', 'stamina'], glyph: '骑', color: '#6f9fd8' },
    { id: 'manager', name: '店长', station: 'manager', baseWage: 150, wageStep: 52, statKeys: ['accuracy', 'stamina'], glyph: '账', color: '#b07fd1' }
  ];

  // ---------------------------------------------------------------------------
  // CAMPAIGNS（5 个模板）：id, name, desc, channel, orderBoost, avgPriceMult,
  // platformFee, quota, days, cost, fixedTraffic
  // ---------------------------------------------------------------------------
  const CAMPAIGNS = [
    { id: 'second_half', name: '第二杯半价', desc: '同款第二杯半价；活动单统一让利，吸引结伴客', channel: 'walkin', orderBoost: 0.25, avgPriceMult: 0.88, platformFee: 0, quota: 20, days: 3, cost: 0, fixedTraffic: 8 },
    { id: 'student_combo', name: '学生套餐', desc: '凭学生证套餐立减，吸引学生客', channel: 'walkin', orderBoost: 0.20, avgPriceMult: 0.85, platformFee: 0, quota: 40, days: 4, cost: 120, fixedTraffic: 10 },
    { id: 'delivery_coupon', name: '外卖满减', desc: '外卖平台满减券，配送单增加', channel: 'delivery', orderBoost: 0.30, avgPriceMult: 0.82, platformFee: 3, quota: 60, days: 5, cost: 180, fixedTraffic: 0 },
    { id: 'groupbuy_deal', name: '团购套餐', desc: '团购平台限时套餐，带来额外团购单', channel: 'groupbuy', orderBoost: 0.35, avgPriceMult: 0.80, platformFee: 2, quota: 50, days: 5, cost: 220, fixedTraffic: 0 },
    { id: 'opening_event', name: '开业酬宾', desc: '开业前两天全场折扣，快速积累口碑', channel: 'walkin', orderBoost: 0.50, avgPriceMult: 0.75, platformFee: 0, quota: 30, days: 2, cost: 300, fixedTraffic: 25 }
  ];

  // ---------------------------------------------------------------------------
  // WEATHERS（5）：id, name, demandMult, tagBias[{tag, mult}]
  // tagBias 引用 TAGS 中的饮品标签，对当天对应标签饮品做需求倾斜。
  // ---------------------------------------------------------------------------
  const WEATHERS = [
    { id: 'sunny', name: '晴', demandMult: 1.00, tagBias: [{ tag: 'iced', mult: 1.10 }, { tag: 'light', mult: 1.05 }, { tag: 'warm', mult: 0.95 }] },
    { id: 'cloudy', name: '多云', demandMult: 0.95, tagBias: [{ tag: 'classic', mult: 1.05 }, { tag: 'milk', mult: 1.03 }] },
    { id: 'rain', name: '小雨', demandMult: 0.82, tagBias: [{ tag: 'warm', mult: 1.15 }, { tag: 'milk', mult: 1.05 }, { tag: 'iced', mult: 0.90 }] },
    { id: 'heat', name: '热浪', demandMult: 1.18, tagBias: [{ tag: 'iced', mult: 1.30 }, { tag: 'fruit', mult: 1.15 }, { tag: 'rich', mult: 0.85 }] },
    { id: 'cold', name: '降温', demandMult: 0.86, tagBias: [{ tag: 'warm', mult: 1.30 }, { tag: 'rich', mult: 1.15 }, { tag: 'iced', mult: 0.80 }] }
  ];

  // ---------------------------------------------------------------------------
  // EVENTS（8）：id, name, desc, demandAdd, budgetMult, type
  // type: demand | budget | reputation | cost | platform | weather
  // ---------------------------------------------------------------------------
  const EVENTS = [
    { id: 'payday', name: '发薪日', desc: '发薪日顾客更舍得花钱', demandAdd: 6, budgetMult: 1.20, type: 'budget' },
    { id: 'school_festival', name: '校园庆典', desc: '校园活动带来一波学生客流', demandAdd: 12, budgetMult: 0.90, type: 'demand' },
    { id: 'blogger_visit', name: '探店博主', desc: '博主到店打卡，好评更容易积累口碑', demandAdd: 4, budgetMult: 1.10, repMult: 1.6, type: 'reputation' },
    { id: 'rival_open', name: '隔壁新店', desc: '隔壁新店抢走部分客流', demandAdd: -8, budgetMult: 0.95, type: 'demand' },
    { id: 'ingredient_sale', name: '原料促销', desc: '供货商促销，今日备料成本下降', demandAdd: 0, budgetMult: 1.00, costMult: 0.8, type: 'cost' },
    { id: 'platform_groupbuy', name: '平台团购', desc: '外卖平台团购活动带来集中订单', demandAdd: 8, budgetMult: 0.85, platformMult: 1.6, type: 'platform' },
    { id: 'weekend_market', name: '周末市集', desc: '周末市集带来逛街客流', demandAdd: 10, budgetMult: 1.05, type: 'demand' },
    { id: 'cold_snap', name: '气温骤变', desc: '气温骤变更多人点热饮', demandAdd: -3, budgetMult: 1.00, tagBias: [{ tag: 'warm', mult: 1.25 }, { tag: 'iced', mult: 0.85 }], type: 'weather' }
  ];

  // ---------------------------------------------------------------------------
  // BALANCE：经济 / 时间 / 需求 / 评价 / 员工 / 外卖公式系数
  // ---------------------------------------------------------------------------
  const BALANCE = {
    // 经济与时间（DATA_SPEC 指定值）
    cash: 3000,
    rent: 150,
    gameMinutesPerSecond: 2,
    prepStart: 480,
    openMinute: 600,
    closeMinute: 1200,
    // 顾客耐心统一用游戏分钟：普通客 26–46 分钟，VIP 20–34 分钟；
    // 外卖交付窗口 60 分钟。显示与计算都用分钟，不再混用真实秒。
    // 收紧耐心是「产能约束」的一部分：手速 1.2s/杯仍跟得上，3s/杯开始有压力。
    patience: {
      walkin: [26, 46],
      vip: [20, 34],
      deliveryMinutes: 60
    },
    // 打烊前 N 分钟停止接单；20:00 后进入「收尾」，剩余的单一律做完再打烊（最多再等 closeGraceMin 分钟）。
    lastOrderBeforeClose: 10,
    closeGraceMin: 60,
    prepLatePenalty: 0.03,
    prepLatePenaltyStepMin: 10,
    prepLatePenaltyMax: 0.30,
    serviceSeconds: 300,
    // 0 = 不设笔数上限：日结现金为负时按缺口继续借，直到现金转正。
    maxDebtLoans: 0,
    loanAmount: 500,
    loanInterest: 0.05,
    // 常备成本（不进 INGREDIENTS）
    cupCost: 0.6,
    packagingCost: 0.8,
    // 备料品质
    prep: {
      perfectQuality: 100,
      goodQuality: 80,
      autoQuality: 60,
      perfectEarlyMin: 6,
      perfectLateMin: 6,
      maxBatchesPerTask: 3
    },
    // 需求
    demand: {
      walkinBase: 19,
      walkinPerDay: 2.1,
      starTrafficWeight: 4,
      // 每天实际客流围绕预测值上下波动；口碑越高，区间越窄（见 core.demandVariance）。
      variance: 0.16,
      // 日内节奏：段内权重越大，订单越密。区间覆盖开门到最后点单时间。
      curve: [
        { start: 600,  end: 690,  label: '早市',   weight: 0.6 },
        { start: 690,  end: 810,  label: '午市',   weight: 2.4 },
        { start: 810,  end: 930,  label: '午后',   weight: 0.7 },
        { start: 930,  end: 1080, label: '下午茶', weight: 1.3 },
        { start: 1080, end: 1190, label: '晚市',   weight: 0.6 }
      ],
      weekdayMult: 1.0,
      weekendMult: 1.25,
      weekendDays: [0, 6],
      lateMultMin: 0.6,
      groupbuyOrderWeight: 0.6,
      deliveryBaseOrders: 6,
      deliveryMenuWeight: 0.4,
      deliveryRatingWeight: 1.0,
      // 菜单宽度：在售超过 menuBreadthFree 款后，每多一款多带 menuBreadthPerDrink 客流（封顶 menuBreadthMax）。
      menuBreadthFree: 4,
      menuBreadthPerDrink: 0.03,
      menuBreadthMax: 0.25,
      // 新品：研发解锁后 noveltyDays 天内额外带客，且更容易被点。
      noveltyDays: 3,
      noveltyTrafficPerDrink: 0.02,
      noveltyTrafficMax: 0.10,
      noveltyWeightMult: 1.6
    },
    // 定价→转化
    pricing: {
      conversionBase: 1.15,
      conversionPriceWeight: 0.75,
      conversionStarWeight: 0.04,
      conversionMenuWeight: 0.02,
      conversionMenuFree: 4,
      conversionMenuMax: 0.15,
      conversionMin: 0.25,
      conversionMax: 1.35,
      // 定价上限 = 建议价 × maxPriceMult（setPrice 校验用）。
      maxPriceMult: 1.35
    },
    // 评价 / 小费 / 口碑
    review: {
      coreWeight: 55,
      sizeWeight: 5,
      sugarWeight: 8,
      iceWeight: 7,
      waitWeight: 15,
      qualityWeight: 10,
      lowStarCap: 3.5,
      // 口碑惯性：每单只按「本单评分折算值 − 当前口碑」的落差拉动一小步，
      // 而不是直接向 rating/5*100 收敛。落差越大动得越快；差评方向额外乘
      // repDownMult（掉下去比爬上来容易）。
      repNew: 0.035,
      repGapBoost: 0.6,
      repDownMult: 1.6,
      // 每日自然衰减（nextDay 里扣）：不营业、口碑没人维护也会慢慢掉。
      repDecayPerDay: 0.4,
      tipHigh: 3,
      tipMid: 2,
      tipLow: 1,
      vipTipMult: 2,
      // 玩家亲手做出的正确杯：评分 +2、堂食小费 +1。
      handmadeBonus: 2,
      handmadeTip: 1
    },
    // 口碑四细项（taste / speed / service / value）如何反馈回经营。
    // 细项是 0–100 的滑动值，partBase 是「中性」值：高于它有加成，低于它有惩罚。
    // 偏移量 = (细项 − partBase) / 100，范围约 −0.6…+0.4。
    reputation: {
      partBase: 60,
      // value（性价比）→ conversion()：定价贵了真的掉客流。
      valueConversionWeight: 0.45,
      // taste（口味）→ baseWalkIns()：好喝才有人来。
      tasteTrafficWeight: 0.35,
      // speed（速度）→ 顾客耐心：出杯越慢，客人越坐不住。
      speedPatienceWeight: 0.45,
      // service（服务）→ 小费与平台评分恢复。
      serviceTipWeight: 0.5,
      servicePlatformRecover: 0.1
    },
    // 评级：S/A/B/C。满分 100 = 星级 15 + 口碑 3 + 净利率 8 + 流失 10 + 日均净利 53 + 平台 6 + 净资产 5。
    // 5 星不再是 S 的充分条件：星级+口碑最多 18 分，S 主要看「规模」（日均净利）
    // 与健康的净利率/流失率 —— 零投资的店规模上不去，最多 A。
    // 累计净利 ≤ 0 或背着未还债务时，最高只能拿 A。
    // 净资产只看「有没有周转余地」，不奖励囤钱不投资。
    grade: {
      sMin: 83,
      aMin: 75,
      bMin: 52,
      starWeight: 3,            // 每颗星 3 分，5 星 = 15
      repWeight: 3,             // 口碑 0–100 → 0–3
      marginWeight: 8,          // 累计净利率（totals.profit / totals.revenue）达到 marginTarget 得满分
      marginTarget: 0.6,
      lossWeight: 10,           // 流失率 0 得满分，lossTarget 时归零，再高为负
      lossTarget: 0.15,
      dailyProfitWeight: 53,    // 规模：累计净利 ÷ 已结算天数，达到「当天市场规模下的目标」得满分
      dailyProfitTarget: 1300,
      // 无尽模式下客流按 baseWalkIns = walkinBase + walkinPerDay*day 线性增长，
      // 若仍用固定的 ¥1300/天，评级会随天数自动通胀（第 30 天躺平也能拿 S）。
      // 这里把目标按「当天客流规模 ÷ 第 15 天客流规模」等比放大，评级才不会随时间漂移。
      dayScaleFrom: 15,
      dayScaleExp: 0.75,        // <1：目标随客流增长但慢于客流，避免长局评级通胀/过难
      platformWeight: 3,        // 已开通平台的平均评分，3 分中性（±2 倍权重）；没开平台不加不减
      netWorthWeight: 8,        // 净资产（现金 − 应急借款 − 银行贷款）达到 netWorthTarget 得满分
      netWorthTarget: 3000,
      debtPenalty: 15           // 有未还债务时的额外扣分（并且评级封顶 A）
    },
    // 营业中操作：同时最多加急的订单数；单日排单上限（防止 UI/模拟被极端活动拖垮）。
    service: { maxPriority: 2, maxPlan: 200 },
    // 员工
    staff: {
      max: 6,
      candidateCount: 3,
      statMin: 1,
      statMax: 5,
      // 工资 = 角色 baseWage（1 级）+ 主岗每级 wageStep + 第二岗每级 secondSkillWage + 随机溢价。
      // 新手便宜、老师傅贵，所以开局雇 3 级的人不肉疼，后期请 5 级才要权衡。
      secondSkillWage: 8,
      wageJitter: 12,
      // 单杯制作时间（真实秒）＝ 工序量 × makeWorkloadSeconds ÷ 熟练度 ÷ 封口机 ÷ 音乐 × 疲劳。
      // 调小整体加快；0.6 时 3 级制茶师做一杯约 3–6 秒（顾客最短耐心为 20 秒）。
      makeWorkloadSeconds: 0.6,
      makeMinSeconds: 1.2,
      errorBase: 0.20,
      errorAccuracyWeight: 0.035,
      errorMin: 0.01,
      errorMax: 0.20,
      staminaPerOrder: 2,
      // 候选人：每天首次免费；当天再次刷新需要付费，费用逐次递增。
      candidateRefreshCost: 30,
      candidateRefreshGrowth: 2,
      candidateRefreshMax: 240,
      // 临时兼职：当天有效，日结扣薪；岗位熟练度略低于正式员工。
      tempWageMult: 0.72,
      tempSkillMin: 2,
      tempSkillMax: 4,
      // 备料工自动补料：在售菜单所需原料余量低于此值时自动开一锅。
      autoPrepBelow: 3,
      autoPrepBatches: 1,
      // 熟练度成长：1→2 需要 40 经验，之后每级递增；工作一次加对应岗位经验。
      xpThresholds: [0, 40, 100, 180, 280],
      xp: { maker: 12, packer: 8, rider: 10, prep: 6, manager: 5 }
    },
    // 外卖
    delivery: {
      blueFee: 0.15,
      yellowFee: 0.18,
      platformRiderFee: 3,
      selfRiderDailyWage: 120,
      lateRatingPenalty: 0.2,
      errorRatingPenalty: 0.3,
      platformDeliverySeconds: 240,
      riderSpeed: 1.0,
      platformRatingMin: 1,
      platformRatingMax: 5
    },
    // 银行：小额周转 / 经营贷 / 扩张贷。利息为期内固定费率。
    bank: {
      creditLimit: 16000,
      maxLoans: 3,
      offers: [
        // 短期周转按 7/14/21 天收取 0.5%/1%/1.5% 手续费，约合年化 26%。
        { id: 'small', name: '小额周转', amount: 2000, termDays: 7, rate: 0.005 },
        { id: 'business', name: '经营贷', amount: 5000, termDays: 14, rate: 0.01 },
        { id: 'expand', name: '扩张贷', amount: 8000, termDays: 21, rate: 0.015 }
      ],
      overduePenalty: 0.03,
      overdueDays: 3
    },
    // 设备
    equipment: { maxLevel: 3 },
    // 废料
    waste: { recycleReturn: 0.5, discardCost: 0 }
  };

  // ---------------------------------------------------------------------------
  // INITIAL：起始解锁 / 现金 / 菜单 / 设备
  // 初始原料 = starter 原料 + 4 款初始饮品配方所需全部原料。
  // ---------------------------------------------------------------------------
  const DRINK_INDEX = {};
  DRINKS.forEach(function (drink) { DRINK_INDEX[drink.id] = drink; });

  function initialMenuEntry(drinkId) {
    const drink = DRINK_INDEX[drinkId];
    return { drinkId: drinkId, price: drink.price, deliveryPrice: drink.price + 2, active: true };
  }

  const INITIAL = {
    cash: 3000,
    rep: 60,
    day: 1,
    phase: 'prep',
    shopName: '半糖日常',
    clockMinute: 480,
    weatherId: 'sunny',
    eventId: null,
    ingredients: ['jasmine', 'four', 'dahongpao', 'fresh', 'cheese', 'blackpearl', 'grape', 'strawberry'],
    drinks: ['grape', 'strawberry', 'boba', 'boya'],
    nodes: [],
    equipment: { brew: 0, pearl: 0, foam: 0, sealer: 0, fridge: 0, station: 0, bag: 0 },
    menu: ['grape', 'strawberry', 'boba', 'boya'].map(initialMenuEntry),
    flags: { tutorialDone: false, endingSeen: false, staffHiring: false, staffCap1: false, staffCap2: false, platformBlue: false, platformYellow: false },
    staff: { max: 6, roster: [], candidates: [], lastRefreshDay: 0, paidRefreshes: 0 },
    platforms: {
      blue: { enabled: false, rating: 5.0, riderMode: 'platform' },
      yellow: { enabled: false, rating: 5.0, riderMode: 'platform' }
    },
    settings: { sound: true, motion: true }
  };

  // ---------------------------------------------------------------------------
  // LABELS：糖度 / 冰量 / 杯型 / 分类 / 研发节点名等展示文案
  // ---------------------------------------------------------------------------
  const LABELS = {
    SUGAR: { 0: '0 糖', 3: '三分糖', 5: '五分糖', 7: '七分糖', 10: '全糖' },
    ICE: { none: '去冰', less: '少冰', normal: '正常冰', more: '多冰' },
    SIZE: { '中杯': '中杯', '大杯': '大杯' },
    CATEGORY: { tea: '茶底', milk: '奶基', foam: '奶盖', syrup: '糖浆', topping: '小料', fruit: '水果' },
    BRANCH: { ingredient: '原料研发', menu: '菜单研发', business: '经营研发', env: '店面环境' },
    RESEARCH: RESEARCH.reduce(function (map, node) { map[node.id] = node.name; return map; }, {}),
    EQUIPMENT: EQUIPMENT.reduce(function (map, line) { map[line.id] = line.name; return map; }, {})
  };

  return {
    INGREDIENTS: INGREDIENTS,
    DRINKS: DRINKS,
    RESEARCH: RESEARCH,
    EQUIPMENT: EQUIPMENT,
    LOCATIONS: LOCATIONS,
    ENVIRONMENT: ENVIRONMENT,
    STAFF_ROLES: STAFF_ROLES,
    CAMPAIGNS: CAMPAIGNS,
    WEATHERS: WEATHERS,
    EVENTS: EVENTS,
    BALANCE: BALANCE,
    INITIAL: INITIAL,
    LABELS: LABELS,
    TAGS: TAGS,
    tagName: tagName
  };
}));
