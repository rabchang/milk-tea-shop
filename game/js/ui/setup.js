/* 半糖日常 2.3 · 准备阶段 UI（备料 / 菜单定价 / 团购活动 / 研发设备 / 员工 / 外卖）
 * 只读 state、只调用 MT.Core / MT.Data / MT.UI.Shell / MTArt / MT.App；不复制任何评分、需求或库存规则。
 * 契约：MT.UI.Setup.init(root) + MT.UI.Setup.render(state, root)，root = #setup-root。
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------
  // 静态词表（纯展示，不含规则）
  // ---------------------------------------------------------------
  const TABS = [
    { id: 'prep', label: '备料' },
    { id: 'menu', label: '菜单定价' },
    { id: 'campaign', label: '团购活动' },
    { id: 'research', label: '研发设备' },
    { id: 'env', label: '店面环境' },
    { id: 'location', label: '店铺' },
    { id: 'staff', label: '员工' },
    { id: 'platform', label: '外卖' },
    { id: 'bank', label: '资金' }
  ];

  const PREP_STATIONS = [
    { id: 'tea', name: '茶炉', glyph: '茶', color: '#cfe0a3', hint: '茶底' },
    { id: 'pearl', name: '珍珠锅', glyph: '珠', color: '#e3b98f', hint: '珍珠 / 小料' },
    { id: 'steam', name: '蒸锅', glyph: '蒸', color: '#c3b0e2', hint: '芋泥 / 麻薯' },
    { id: 'fruit', name: '水果台', glyph: '果', color: '#f3ae94', hint: '鲜果' },
    { id: 'foam', name: '奶盖台', glyph: '盖', color: '#f2d59b', hint: '芝士 / 奶霜' }
  ];

  const STAFF_STATION_LABEL = {
    prep: '备料岗', maker: '制作岗', packer: '打包岗', rider: '外送岗', manager: '管理岗', none: '未排班'
  };
  const STAFF_CAP_STATIONS = ['prep', 'maker', 'packer', 'rider', 'manager'];
  const STAFF_SKILL_LABEL = { prep: '备料', maker: '制茶', packer: '打包', rider: '外送', manager: '管理' };

  const CHANNEL_LABEL = { walkin: '堂食', delivery: '外卖', groupbuy: '团购' };
  const CHANNEL_GLYPH = { walkin: '店', delivery: '骑', groupbuy: '团' };
  const STATUS_LABEL = { idle: '空闲', working: '忙碌', break: '休息中' };
  const FLAG_LABEL = {
    staffHiring: '招聘许可', staffCap1: '扩招许可', staffCap2: '员工宿舍', platformBlue: '小蓝外卖', platformYellow: '小黄外卖',
    tutorialDone: '新手引导', endingSeen: '结局'
  };

  const PLATFORMS = [
    { id: 'blue', name: '小蓝外卖', glyph: '蓝', color: '#7fb7e8', feeKey: 'blueFee', nodeId: 'platform_blue', flag: 'platformBlue' },
    { id: 'yellow', name: '小黄外卖', glyph: '黄', color: '#f2b441', feeKey: 'yellowFee', nodeId: 'platform_yellow', flag: 'platformYellow' }
  ];

  const EQUIPMENT_LABEL = {
    teaSlots: '茶炉位', brewSpeed: '萃茶速度',
    pearlBonus: '小料出成', pearlSpeed: '小料速度',
    foamBonus: '奶盖出成', foamSpeed: '奶盖速度',
    sealSpeed: '封口速度', errorReduce: '封口减少出错',
    shelfMult: '保质期',
    stations: '制作工位',
    bagCapacity: '保温箱容量', deliverySpeed: '配送速度'
  };
  const EQUIPMENT_PERCENT = new Set([
    'brewSpeed', 'pearlSpeed', 'foamSpeed', 'sealSpeed', 'errorReduce', 'deliverySpeed', 'shelfMult'
  ]);

  const CHANNELS = [
    { id: 'all', label: '全部' },
    { id: 'walkin', label: '堂食' },
    { id: 'delivery', label: '外卖' },
    { id: 'groupbuy', label: '团购' }
  ];

  // ---------------------------------------------------------------
  // 模块闭包状态（render 不重置）
  // ---------------------------------------------------------------
  let activeTab = 'prep';
  let prepBatches = {};            // ingredientId -> 1..3
  let menuQuery = '';
  let menuBrand = 'all';
  let campaignChannel = 'all';
  let selectedCampaign = null;
  let pendingFireId = null;
  let flash = null;                // 最近一次失败原因（成功 / 关闭后清除）
  let composingSearch = false;
  let pointerHeld = false;
  let pointerDownAt = 0;
  let pointerBound = false;
  let pendingFireTimer = null;
  let rootEl = null;
  let dialogEl = null;             // 游戏内对话框（挂在 body 上，不受 250ms 重渲染影响）
  let dialogKind = null;           // 'rename' | 'retire' | null

  // ---------------------------------------------------------------
  // 基础引用与格式化
  // ---------------------------------------------------------------
  function win() { return typeof window !== 'undefined' ? window : null; }
  function data() { const w = win(); return (w && w.MT && w.MT.Data) || {}; }
  function core() { const w = win(); return (w && w.MT && w.MT.Core) || null; }
  function app() { const w = win(); return (w && w.MT && w.MT.App) || null; }
  function stateNow() { const a = app(); return a && a.getState ? a.getState() : null; }
  function list(key) { const v = data()[key]; return Array.isArray(v) ? v : []; }
  function byId(arr, id) { return arr.find(x => x && x.id === id) || null; }

  function ingDef(id) { return byId(list('INGREDIENTS'), id); }
  function drinkDef(id) { return byId(list('DRINKS'), id); }
  function roleDef(id) { return byId(list('STAFF_ROLES'), id); }
  function researchNodeDef(id) { return byId(list('RESEARCH'), id); }
  function equipmentLineDef(id) { return byId(list('EQUIPMENT'), id); }

  function ingLabel(id) { const i = ingDef(id); return i ? i.name : String(id == null ? '—' : id); }
  function ingGlyph(id) { const i = ingDef(id); return i ? (i.glyph || '·') : '·'; }
  function ingColor(id) { const i = ingDef(id); return i ? (i.color || '#f2d59b') : '#f2d59b'; }
  function drinkLabel(id) { const d = drinkDef(id); return d ? d.name : String(id == null ? '—' : id); }
  function prepStationName(id) {
    const st = PREP_STATIONS.find(x => x.id === id);
    return st ? st.name : String(id);
  }
  function prepStationDef(id) { return PREP_STATIONS.find(x => x.id === id) || null; }

  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  // 空状态统一带一只空杯，避免一屏里出现好几个「只有一行字」的虚线框
  function emptyHint(text) {
    return '<div class="empty-hint"><svg class="ic empty-art" aria-hidden="true"><use href="#i-cup"/></svg>' + esc(text) + '</div>';
  }

  function shell() { const w = win(); return (w && w.MT && w.MT.UI && w.MT.UI.Shell) || null; }

  function fmtMoney(n) {
    const sh = shell();
    if (sh && typeof sh.fmtMoney === 'function') return sh.fmtMoney(num(n, 0));
    // 兜底：规则同 Shell.fmtMoney —— 小于 ¥100 留一位小数，¥100 及以上取整加千分位
    const v = num(n, 0), abs = Math.abs(v);
    if (abs < 100) {
      const r = Math.round(abs * 10) / 10;
      const sign = v < 0 && r > 0 ? '−' : '';
      if (r >= 100) return sign + '¥' + String(Math.round(r));
      return sign + '¥' + (Number.isInteger(r) ? String(r) : r.toFixed(1));
    }
    const r = Math.round(abs);
    return (v < 0 && r > 0 ? '−' : '') + '¥' + r.toLocaleString('zh-CN');
  }
  function coin(n) {
    // 金额口径统一到 Shell.fmtMoney：小额留一位小数、大额取整加千分位，
    // 免得同一笔钱在资金页写成 ¥49626.2、在 HUD 写成 ¥49,626。
    return fmtMoney(n);
  }
  function timeText(minute) {
    const sh = shell();
    if (sh && typeof sh.timeText === 'function') return sh.timeText(num(minute, 0));
    const m = Math.max(0, Math.floor(num(minute, 0)));
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }
  function pct(v) { return (Math.round(num(v, 0) * 1000) / 10) + '%'; }
  function mult(v) { const n = num(v, 1); return '×' + (Math.round(n * 100) / 100).toFixed(2); }
  function stars(n) {
    const full = clamp(Math.round(num(n, 0)), 0, 5);
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }
  function pips(n, max) {
    const total = max || 5;
    const on = clamp(Math.round(num(n, 0)), 0, total);
    let out = '<span class="setup-pips">';
    for (let i = 0; i < total; i++) out += '<i class="' + (i < on ? 'is-on' : '') + '"></i>';
    return out + '</span>';
  }

  function artCup(def, size) {
    const w = win();
    const art = w && w.MTArt;
    if (!art || typeof art.cup !== 'function' || !def) return '';
    try {
      const build = Object.assign({}, def.recipe || {}, { size: '大杯' });
      return art.cup(build, size || 34) || '';
    } catch (e) { return ''; }
  }
  function artAvatar(seed, color) {
    const w = win();
    const art = w && w.MTArt;
    if (!art || typeof art.avatar !== 'function') return '';
    const n = typeof seed === 'string' ? seed.charCodeAt(0) : num(seed, 0);
    try {
      return art.avatar({
        bg: '#fff3d9',
        shirt: color || '#5bc6b4',
        hair: ['#4a3226', '#2d2420', '#7a4a2e', '#3c2d34'][Math.abs(n) % 4],
        style: ['bob', 'short', 'bun'][Math.abs(n) % 3],
        accessory: ['glasses', 'clip', 'earring', null][Math.abs(n) % 4]
      }) || '';
    } catch (e) { return ''; }
  }

  function tagName(id) {
    const tags = data().TAGS || {};
    return tags[id] ? tags[id].name : String(id);
  }
  function categoryLabel(id) {
    const c = (data().LABELS || {}).CATEGORY || {};
    return c[id] || id;
  }

  function safeForecast(s) {
    const empty = {
      walkins: 0, conversion: 0, walkinOrders: 0, deliveryOrders: 0, groupBuyOrders: 0,
      expectedOrders: 0, platformOrders: { blue: 0, yellow: 0 }, byDrink: [], priceIndex: 1, stars: 0,
      demandRange: { low: 0, high: 0, variance: 0 }, walkinRange: { low: 0, high: 0 },
      deliveryRange: { low: 0, high: 0 }, mix: [], actual: null, window: null, orderCap: 200
    };
    try {
      const c = core();
      const f = c && c.forecast(s);
      return f && Array.isArray(f.byDrink) ? f : empty;
    } catch (e) { return empty; }
  }
  function weatherOf(s) {
    try { const c = core(); return c && c.weather ? c.weather(s) : null; } catch (e) { return null; }
  }
  function eventOf(s) {
    try { const c = core(); return c && c.event ? c.event(s) : null; } catch (e) { return null; }
  }
  // 事件条目优先读 Data.EVENTS（与 core 用的是同一份数据），拿不到再退回 Core.event()。
  function eventDefOf(s) {
    const id = s && s.eventId;
    if (!id) return null;
    return byId(list('EVENTS'), id) || eventOf(s);
  }
  function tagBiasText(bias) {
    if (!Array.isArray(bias) || !bias.length) return '';
    return bias.slice()
      .sort((a, b) => Math.abs(num(b.mult, 1) - 1) - Math.abs(num(a.mult, 1) - 1))
      .slice(0, 3)
      .map(b => tagName(b.tag) + ' ' + (num(b.mult, 1) >= 1 ? '↑' : '↓') + Math.round(Math.abs(num(b.mult, 1) - 1) * 100) + '%')
      .join(' / ');
  }
  function windItem(label, text) {
    return '<span class="setup-wind-item"><i>' + esc(label) + '</i>' + esc(text) + '</span>';
  }
  // 今日风向横幅：准备页所有 tab 都能看到（挂在头部，不在备料 tab 里）。
  // 事件倍率直接读 Data.EVENTS 条目的 costMult / demandAdd / platformMult / tagBias。
  function windHtml(s, f) {
    const w = weatherOf(s) || {};
    const ev = eventDefOf(s);
    const mix = (f && Array.isArray(f.mix) ? f.mix.slice(0, 3) : [])
      .map(x => drinkLabel(x.drinkId) + ' ' + Math.round(num(x.share, 0) * 100) + '%');
    const weatherBias = tagBiasText(w.tagBias);
    const weatherRow = windItem('天气 · ' + (w.name || '晴'),
      '进店客流 ' + mult(num(w.demandMult, 1)) + (weatherBias ? ' · 品类偏好 ' + weatherBias : ''));
    let eventRow = '';
    if (ev) {
      const evBias = tagBiasText(ev.tagBias);
      const demandAdd = num(ev.demandAdd, 0);
      eventRow = '<span class="setup-wind-item is-event"><i>事件 · ' + esc(ev.name) + '</i>' +
        '<span class="setup-wind-fx">' +
          '<span>备料成本 <b>' + esc(mult(num(ev.costMult, 1))) + '</b></span>' +
          '<span>进店客流 <b>' + (demandAdd > 0 ? '+' : '') + esc(demandAdd) + ' 人</b></span>' +
          '<span>外卖单量 <b>' + esc(mult(num(ev.platformMult, 1))) + '</b></span>' +
          '<span>品类偏好 <b>' + esc(evBias || '无') + '</b></span>' +
        '</span>' +
        (ev.desc ? '<span class="setup-wind-desc">' + esc(ev.desc) + '</span>' : '') +
      '</span>';
    }
    return '<div class="setup-callout setup-wind">' +
      '<b>今日风向</b>' +
      weatherRow +
      eventRow +
      (mix.length ? windItem('预计多卖', mix.join('、')) : '') +
    '</div>';
  }

  function isIngredientUnlocked(s, id) {
    const c = core();
    if (c && c.unlockedIngredient) return !!c.unlockedIngredient(s, id);
    return !!(s.research && (s.research.ingredients || []).includes(id));
  }
  function isDrinkUnlocked(s, id) {
    const c = core();
    if (c && c.unlockedDrink) return !!c.unlockedDrink(s, id);
    return !!(s.research && (s.research.drinks || []).includes(id));
  }
  function menuEntryOf(s, id) {
    const c = core();
    if (c && c.menuEntry) return c.menuEntry(s, id);
    return (s.menu || []).find(m => m && m.drinkId === id) || null;
  }

  function roleLabel(id) {
    const r = roleDef(id);
    return r ? r.name : String(id);
  }
  function roleStation(id) {
    const r = roleDef(id);
    return r && r.station ? r.station : 'none';
  }
  function stationLabel(id) { return STAFF_STATION_LABEL[id] || String(id); }

  function unlockText(unlocks) {
    if (!unlocks) return '—';
    const parts = [];
    (unlocks.ingredients || []).forEach(id => {
      const i = ingDef(id);
      parts.push(i ? i.name : id);
    });
    const drinkNames = [];
    (unlocks.drinks || []).forEach(id => {
      const d = drinkDef(id);
      drinkNames.push(d ? d.name : id);
    });
    if (drinkNames.length > 4) parts.push(drinkNames.slice(0, 3).join('、') + ' 等 ' + drinkNames.length + ' 款');
    else parts.push(...drinkNames);
    (unlocks.flags || []).forEach(f => parts.push(FLAG_LABEL[f] || f));
    if (num(unlocks.staffSlots, 0)) parts.push('员工上限 +' + num(unlocks.staffSlots, 0));
    if (unlocks.env) {
      list('ENVIRONMENT').forEach(e => {
        if (unlocks.env[e.id]) parts.push(e.name + ' +' + num(unlocks.env[e.id], 0));
      });
    }
    return parts.length ? parts.join('、') : '—';
  }

  function recipeText(recipe) {
    if (!recipe) return '—';
    const parts = [];
    if (recipe.tea) parts.push(categoryLabel('tea') + ' ' + ingLabel(recipe.tea));
    if (recipe.milk) parts.push(categoryLabel('milk') + ' ' + ingLabel(recipe.milk));
    if (recipe.foam) parts.push(categoryLabel('foam') + ' ' + ingLabel(recipe.foam));
    if (recipe.fruit) parts.push(categoryLabel('fruit') + ' ' + ingLabel(recipe.fruit));
    const toppings = Array.isArray(recipe.toppings) ? recipe.toppings : (recipe.toppings ? [recipe.toppings] : []);
    if (toppings.length) parts.push(categoryLabel('topping') + ' ' + toppings.map(ingLabel).join(' + '));
    const syrups = Array.isArray(recipe.syrup) ? recipe.syrup : (recipe.syrup ? [recipe.syrup] : []);
    if (syrups.length) parts.push(categoryLabel('syrup') + ' ' + syrups.map(ingLabel).join(' + '));
    return parts.length ? parts.join(' · ') : '—';
  }

  function effectText(effects) {
    const keys = Object.keys(effects || {});
    if (!keys.length) return '—';
    return keys.map(k => {
      const label = EQUIPMENT_LABEL[k] || k;
      if (EQUIPMENT_PERCENT.has(k)) return label + ' +' + Math.round(num(effects[k], 0) * 100) + '%';
      return label + ' +' + num(effects[k], 0);
    }).join(' · ');
  }

  function equipmentSummary(eff) {
    if (!eff) return '';
    const chips = [];
    chips.push('茶炉位 ' + num(eff.teaSlots, 1));
    chips.push('制作工位 ' + num(eff.stations, 1));
    chips.push('保温箱 ' + num(eff.bagCapacity, 1));
    chips.push('保质期 +' + Math.round((num(eff.shelfMult, 1) - 1) * 100) + '%');
    chips.push('封口速度 +' + Math.round((num(eff.sealSpeed, 1) - 1) * 100) + '%');
    chips.push('奶盖出成 +' + num(eff.foamBonus, 0));
    chips.push('珍珠出成 +' + num(eff.pearlBonus, 0));
    return chips.join(' · ');
  }

  function deliveryCfg() {
    const b = data().BALANCE || {};
    return b.delivery || {};
  }

  // ---------------------------------------------------------------
  // MT.App 反馈
  // ---------------------------------------------------------------
  function toast(message) {
    const a = app();
    if (a && typeof a.toast === 'function') a.toast(String(message == null ? '' : message));
  }
  function refresh() {
    const a = app();
    if (a && typeof a.refresh === 'function') a.refresh();
  }
  function persist() {
    const a = app();
    if (a && typeof a.save === 'function') {
      try { a.save(true); } catch (e) { /* App 内部已提示存档失败 */ }
    }
  }
  function succeeded(message) {
    flash = null;
    if (message) toast(message);
    persist();
    refresh();
  }
  function failed(reason) {
    const text = reason || '操作失败';
    flash = text;
    toast(text);
    refresh();
  }
  function neutral() { refresh(); }

  function setTab(id) {
    if (!TABS.some(t => t.id === id)) return;
    activeTab = id;
    flash = null;
    const root = rootEl || (typeof document !== 'undefined' ? document.getElementById('setup-root') : null);
    const scroller = root && root.parentElement;
    if (scroller && typeof scroller.scrollTop === 'number') scroller.scrollTop = 0;
    refresh();
  }

  // ---------------------------------------------------------------
  // 焦点 / 指针保护：250ms 重渲染既不丢输入焦点，也不吞掉点击
  // ---------------------------------------------------------------
  function captureFocus(root) {
    try {
      if (typeof document === 'undefined') return null;
      const ae = document.activeElement;
      if (!ae || ae === document.body) return null;
      if (!root.contains || !root.contains(ae)) return null;
      const key = ae.getAttribute && ae.getAttribute('data-fkey');
      if (!key) return null;
      const snap = { key: key };
      if (typeof ae.selectionStart === 'number') snap.sel = [ae.selectionStart, ae.selectionEnd];
      return snap;
    } catch (e) { return null; }
  }
  function restoreFocus(root, snap) {
    if (!snap || !root || typeof root.querySelector !== 'function') return;
    try {
      const el = root.querySelector('[data-fkey="' + snap.key + '"]');
      if (!el) return;
      if (typeof el.focus === 'function') el.focus({ preventScroll: true });
      if (snap.sel && typeof el.setSelectionRange === 'function') {
        const len = String(el.value == null ? '' : el.value).length;
        el.setSelectionRange(Math.min(snap.sel[0], len), Math.min(snap.sel[1], len));
      }
    } catch (e) { /* 忽略焦点恢复失败 */ }
  }
  function shouldSkipRender() {
    if (composingSearch) return true;
    // 按住鼠标（mousedown→mouseup）期间不换 DOM，避免点击目标被移除导致 click 丢失。
    return pointerHeld && (Date.now() - pointerDownAt) < 4000;
  }

  // ---------------------------------------------------------------
  // 渲染入口
  // ---------------------------------------------------------------
  function render(state, root) {
    if (!state || !root) return;
    if (!core()) {
      root.innerHTML = emptyHint('页面没有加载完整，刷新一下。');
      return;
    }
    // 对话框开着但已经离开准备阶段（例如时间到点自动打烊）：直接收起，避免确认时才发现失效。
    if (dialogKind && state.phase !== 'prep') closeDialog();
    if (shouldSkipRender()) return;
    const snap = captureFocus(root);
    root.innerHTML = buildHTML(state);
    restoreFocus(root, snap);
  }

  function buildHTML(s) {
    const f = safeForecast(s);
    const tabId = TABS.some(t => t.id === activeTab) ? activeTab : 'prep';
    let body = '';
    if (tabId === 'menu') body = renderMenu(s, f);
    else if (tabId === 'campaign') body = renderCampaign(s, f);
    else if (tabId === 'research') body = renderResearch(s, f);
    else if (tabId === 'env') body = renderEnvironment(s, f);
    else if (tabId === 'location') body = renderLocation(s);
    else if (tabId === 'staff') body = renderStaff(s, f);
    else if (tabId === 'platform') body = renderPlatform(s, f);
    else if (tabId === 'bank') body = renderBank(s, f);
    else body = renderPrep(s, f);
    return '<div class="setup-shell">' + renderHead(s, f) + windHtml(s, f) + renderTabs(s) +
      '<div class="setup-body" role="tabpanel" aria-label="' + tabLabel(tabId) + '">' + body + '</div></div>';
  }

  function tabLabel(id) {
    const t = TABS.find(x => x.id === id);
    return t ? t.label : '准备';
  }

  // ---------------------------------------------------------------
  // 顶部：日期 / 天气 / 事件 / 现金 / 时间 / 客流 / 口碑 / 开门
  // ---------------------------------------------------------------
  function renderHead(s, f) {
    const clock = s.clock || { minute: 0 };
    const openMin = num((data().BALANCE || {}).openMinute, 600);
    const minute = num(clock.minute, 0);
    const remain = Math.max(0, openMin - Math.floor(minute));
    const late = minute >= openMin;
    const demandRange = f.demandRange || { low: num(f.expectedOrders, 0), high: num(f.expectedOrders, 0) };
    const walkinRange = f.walkinRange || { low: num(f.walkinOrders, 0), high: num(f.walkinOrders, 0) };
    const deliveryRange = f.deliveryRange || { low: num(f.deliveryOrders, 0), high: num(f.deliveryOrders, 0) };
    const flashHTML = flash
      ? '<p class="setup-warn" role="status"><span>' + esc(flash) + '</span>' +
        '<button type="button" class="setup-warn-x" data-act="dismiss-flash" aria-label="关闭提示">×</button></p>'
      : '';
    return '<header class="setup-head">' +
      '<div class="setup-head-top">' +
        '<div class="setup-head-title">' +
          '<div class="setup-head-line">' +
            '<h2>开门前</h2>' +
            '<button type="button" class="setup-shop-name" data-act="rename-shop" title="给这家店起个名字">' +
              '<span>招牌</span><b>' + esc(s.shopName || '半糖日常') + '</b><i>改</i></button>' +
          '</div>' +
          '<div class="setup-head-chips">' +
            '<span class="chip' + (late ? ' is-warn' : '') + '">' +
              (late
                ? '已过 ' + timeText(openMin) + '，晚开门客人会少'
                : '距 ' + timeText(openMin) + ' 开门还有 ' + remain + ' 分钟') +
            '</span>' +
          '</div>' +
        '</div>' +
        '<div class="setup-head-actions">' +
          '<div class="setup-forecast">' +
            '<span class="setup-kpi-k">今日预计</span>' +
            '<b class="setup-kpi-v setup-kpi-range" title="客流每天有波动；口碑越高，区间越窄">' + num(demandRange.low, 0) + '–' + num(demandRange.high, 0) + ' 单' +
              (f.orderCap && num(demandRange.high, 0) > num(f.orderCap, 0) ? ' · 上限 ' + num(f.orderCap, 0) : '') + '</b>' +
            '<span class="setup-kpi-sub">进店约 ' + num(f.walkins, 0) + ' 人 · 口碑越好越准</span>' +
            '<span class="setup-kpi-sub">堂食 ' + num(walkinRange.low, 0) + '–' + num(walkinRange.high, 0) + ' · 外卖 ' + num(deliveryRange.low, 0) + '–' + num(deliveryRange.high, 0) + ' · 团购 ' + num(f.groupBuyOrders, 0) + '</span>' +
          '</div>' +
          '<button type="button" class="btn btn-primary setup-open" data-act="open-shop">开门营业 →</button>' +
          '<button type="button" class="setup-retire-link" data-act="retire" title="结业结算：查看经营总评，之后仍可继续经营">结业结算</button>' +
        '</div>' +
      '</div>' + flashHTML +
    '</header>';
  }

  function renderTabs(s) {
    const activeCount = core().activeMenu ? core().activeMenu(s).length : (s.menu || []).filter(m => m.active).length;
    const tasks = (s.prepTasks || []).length;
    const campaigns = (s.campaigns || []).length;
    const owned = (s.research && s.research.nodes ? s.research.nodes : []).length;
    const roster = (s.staff && s.staff.roster ? s.staff.roster : []).length;
    const maxStaff = num(s.staff && s.staff.max, 6);
    const platformsOn = PLATFORMS.filter(p => s.platforms && s.platforms[p.id] && s.platforms[p.id].enabled).length;
    const debt = num(s.debt, 0);
    const env = core().envEffects ? core().envEffects(s) : { score: 0 };
    const branches = s.chain && Array.isArray(s.chain.branches) ? s.chain.branches.length : 0;
    const researchTotal = list('RESEARCH').length;
    const envScore = num(env.score, 0);
    // 徽章只放分子，分母挪到 title：满徽章时页签栏从 777px 压回 700px 以内，「资金」不再被裁掉
    const badges = {
      prep: tasks ? String(tasks) : '',
      menu: String(activeCount),
      campaign: String(campaigns),
      research: String(owned),
      env: String(envScore),
      location: String(branches),
      staff: String(roster),
      platform: platformsOn ? String(platformsOn) : '',
      bank: debt > 0 ? '贷' : ''
    };
    const badgeTitles = {
      prep: '进行中的备料 ' + tasks + ' 项',
      menu: '在售 ' + activeCount + ' 款',
      campaign: '进行中 ' + campaigns + ' / 2',
      research: '已研发 ' + owned + ' / ' + researchTotal,
      env: '环境 ' + envScore + ' / 12',
      location: '分店 ' + branches + ' / 2',
      staff: '员工 ' + roster + ' / ' + maxStaff,
      platform: '已开通 ' + platformsOn + ' / 2',
      bank: '有未还贷款'
    };
    const buttons = TABS.map(t => {
      const active = activeTab === t.id;
      const badge = badges[t.id];
      const title = badgeTitles[t.id];
      return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '"' +
        ' class="setup-tab' + (active ? ' is-active' : '') + '" data-act="tab" data-tab="' + t.id + '">' +
        '<span>' + t.label + '</span>' +
        (badge ? '<span class="setup-tab-badge"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(badge) + '</span>' : '') +
      '</button>';
    }).join('');
    return '<nav class="setup-tabs" role="tablist" aria-label="准备阶段功能">' + buttons + '</nav>';
  }

  // ---------------------------------------------------------------
  // 备料
  // ---------------------------------------------------------------
  function renderPrep(s, f) {
    const tasks = s.prepTasks || [];
    const stationHTML = PREP_STATIONS.map(st => renderStation(s, st)).join('');
    const prepStaff = (s.staff && s.staff.roster ? s.staff.roster : []).filter(x => staffStationsOf(x).includes('prep')).length;
    let batchTotal = 0;
    (s.batches || []).forEach(b => { batchTotal += num(b.servings, 0); });
    return '<div class="setup-stack">' +
      (prepStaff ? '<div class="setup-callout">备料工在岗：在售原料余量低于 3 份时会自动补一锅，做好后自动收取；每名备料工每个时段最多开一单。</div>' : '') +
      '<div class="setup-stations">' + stationHTML + '</div>' +
      '<div class="setup-grid-2">' +
        '<section class="setup-card">' +
          '<header class="setup-card-head"><div><h3>进行中的备料</h3></div>' +
            '<span class="setup-badge">' + tasks.length + ' 项</span></header>' +
          renderPrepTasks(s) +
        '</section>' +
        '<section class="setup-card">' +
          '<header class="setup-card-head"><div><h3>库存与保质</h3></div>' +
            '<span class="setup-badge">' + batchTotal + ' 份</span></header>' +
          renderStock(s) +
        '</section>' +
      '</div>' +
    '</div>';
  }

  function renderStation(s, st) {
    const activeTasks = (s.prepTasks || []).filter(t => t.station === st.id);
    const c = core();
    const all = list('INGREDIENTS').filter(i => {
      if (!i || i.pantry) return false;
      if (num(i.prepMin, 0) <= 0) return false;
      return c && c.prepStationFor ? c.prepStationFor(i.id) === st.id : false;
    });
    const unlocked = all.filter(i => isIngredientUnlocked(s, i.id));
    const locked = all.filter(i => !isIngredientUnlocked(s, i.id));
    const ordered = unlocked.concat(locked);
    const items = ordered.map(i => renderStationItem(s, st, i, unlocked.includes(i))).join('');
    return '<article class="setup-station" style="--station-color:' + esc(st.color) + '">' +
      '<header class="setup-station-head">' +
        '<span class="setup-station-glyph">' + esc(st.glyph) + '</span>' +
        '<div class="setup-station-title"><b>' + esc(st.name) + '</b>' +
          '<span>' + esc(st.hint) + ' · 可备 ' + unlocked.length + ' 种' +
          (locked.length ? ' · 未解锁 ' + locked.length + ' 种' : '') + '</span></div>' +
        '<span class="setup-station-state' + (activeTasks.length ? ' is-busy' : '') + '">' +
          (activeTasks.length ? '进行中 ' + activeTasks.length : '空闲') + '</span>' +
      '</header>' +
      '<div class="setup-ing-list">' +
        (items || '<p class="setup-note">这个工位今天不用备料。</p>') +
      '</div>' +
    '</article>';
  }

  function renderStationItem(s, st, ing, unlocked) {
    const batches = clamp(Math.round(num(prepBatches[ing.id], 1)), 1, 3);
    const c = core();
    const costPerBatch = c && typeof c.prepBatchCost === 'function'
      ? num(c.prepBatchCost(s, ing.id, 1), 0)
      : num(ing.cost, 0) * num(ing.yield, 1);
    const totalCost = c && typeof c.prepBatchCost === 'function'
      ? num(c.prepBatchCost(s, ing.id, batches), 0)
      : costPerBatch * batches;
    const node = !unlocked ? researchNodeDef(ing.unlock) : null;
    const meta = '成本 ' + coin(costPerBatch) + '/批 · 出成 ' + num(ing.yield, 1) + ' 份/批 · ' +
      num(ing.prepMin, 0) + ' 分钟';
    let controls = '';
    if (unlocked) {
      controls = '<div class="setup-ing-controls">' +
        '<div class="setup-stepper">' +
          '<button type="button" class="setup-step" data-act="prep-batches" data-ing="' + esc(ing.id) + '" data-dir="-1"' +
            ' aria-label="' + esc(ing.name) + '减少一批"' + (batches <= 1 ? ' disabled' : '') + '>−</button>' +
          '<span class="setup-count">' + batches + ' 批<em>约 ' + (num(ing.yield, 1) * batches) + ' 份</em></span>' +
          '<button type="button" class="setup-step" data-act="prep-batches" data-ing="' + esc(ing.id) + '" data-dir="1"' +
            ' aria-label="' + esc(ing.name) + '增加一批"' + (batches >= 3 ? ' disabled' : '') + '>+</button>' +
        '</div>' +
        '<button type="button" class="btn btn-sm setup-start" data-act="start-prep"' +
          ' data-ing="' + esc(ing.id) + '" data-station="' + esc(st.id) + '">开始备料 · ' + coin(totalCost) + '</button>' +
      '</div>';
    } else {
      controls = '<div class="setup-ing-controls"><span class="setup-lock">未解锁 · ' +
        (node ? '需研发「' + esc(node.name) + '」' : '暂不可备料') + '</span></div>';
    }
    return '<div class="setup-ing' + (unlocked ? '' : ' is-locked') + '">' +
      '<div class="setup-ing-main">' +
        '<span class="setup-ing-glyph" style="background:' + esc(ingColor(ing.id)) + '">' + esc(ingGlyph(ing.id)) + '</span>' +
        '<div class="setup-ing-name"><b>' + esc(ing.name) + '</b><span>' + esc(meta) + '</span></div>' +
        '<span class="setup-tag ' + (unlocked ? 'is-ok' : 'is-lock') + '">' + (unlocked ? '已解锁' : '未解锁') + '</span>' +
      '</div>' +
      controls +
    '</div>';
  }

  function renderPrepTasks(s) {
    const tasks = s.prepTasks || [];
    if (!tasks.length) {
      return emptyHint('还没开始备料。');
    }
    const c = core();
    const nowMin = num((s.clock || {}).minute, 0);
    const statusLabel = { brewing: '灶上煮着', perfect: '正合适', good: '有点过了', late: '放久了' };
    return '<div class="setup-task-list">' + tasks.map(t => {
      const progress = num(c && c.prepTaskProgress ? c.prepTaskProgress(s, t) : 0, 0);
      const status = (c && c.prepTaskStatus ? c.prepTaskStatus(s, t) : 'brewing') || 'brewing';
      const hint = status === 'perfect'
        ? '现在起锅，味道最好。'
        : status === 'good'
          ? '再煮就过了，抓紧起锅。'
          : status === 'late'
            ? '煮过头了，品质会掉一截。'
            : '预计 ' + timeText(num(t.readyAt, 0)) + ' 能起锅';
      const remain = Math.max(0, num(t.readyAt, 0) - nowMin);
      const winStart = num(t.readyAt, 0) - 4;
      const winEnd = num(t.readyAt, 0) + 4;
      const progressPct = Math.min(100, Math.round(progress * 100));
      return '<article class="setup-task is-' + status + '">' +
        '<div class="setup-task-head">' +
          '<div class="setup-task-title"><b>' + esc(ingLabel(t.ingredientId)) + ' × ' + num(t.batches, 1) + ' 批</b>' +
            '<span>' + esc(prepStationName(t.station)) + ' · ' + esc(hint) + '</span></div>' +
          '<span class="setup-status is-' + status + '">' + (statusLabel[status] || status) + '</span>' +
        '</div>' +
        '<div class="setup-progress"><i style="width:' + progressPct + '%"></i></div>' +
        '<div class="setup-task-meta">' +
          '<span>进度 ' + progressPct + '%</span>' +
          '<span>起锅时机 ' + timeText(winStart) + '–' + timeText(winEnd) + '</span>' +
          '<span>' + (remain > 0 ? '还需 ' + Math.ceil(remain) + ' 分钟' : '可以起锅了') + '</span>' +
        '</div>' +
        '<div class="setup-task-actions">' +
          '<span class="setup-note">起锅太早或太晚都会掉品质。</span>' +
          '<button type="button" class="btn btn-sm btn-primary" data-act="collect-prep" data-id="' + esc(t.id) + '">起锅收取</button>' +
        '</div>' +
      '</article>';
    }).join('') + '</div>';
  }

  function renderStock(s) {
    const nowMin = num((s.clock || {}).minute, 0);
    const agg = {};
    (s.batches || []).forEach(b => {
      if (!b) return;
      const servings = num(b.servings, 0);
      if (servings <= 0) return;
      const key = b.ingredientId;
      if (!agg[key]) agg[key] = { servings: 0, qualitySum: 0, expiresAt: Infinity, count: 0 };
      const a = agg[key];
      a.servings += servings;
      a.qualitySum += num(b.quality, 0) * servings;
      a.expiresAt = Math.min(a.expiresAt, num(b.expiresAt, 0));
      a.count++;
    });
    const ids = Object.keys(agg).sort((x, y) => agg[x].expiresAt - agg[y].expiresAt);
    const rows = ids.map(id => {
      const a = agg[id];
      const q = a.servings ? Math.round(a.qualitySum / a.servings) : 0;
      const shelf = a.expiresAt === Infinity ? 0 : Math.round(a.expiresAt - nowMin);
      const low = shelf <= 60;
      return '<div class="setup-stock-row' + (low ? ' is-low' : '') + '">' +
        '<span class="setup-ing-glyph" style="background:' + esc(ingColor(id)) + '">' + esc(ingGlyph(id)) + '</span>' +
        '<div class="setup-stock-main"><b>' + esc(ingLabel(id)) + '</b>' +
          '<span>' + a.servings + ' 份 · 品质 ' + q + ' · ' + a.count + ' 个批次</span></div>' +
        '<span class="setup-shelf">' + (shelf > 0 ? '保质剩 ' + shelf + ' 分钟' : '已过期') + '</span>' +
      '</div>';
    }).join('');
    const pantry = list('INGREDIENTS').filter(i => i && i.pantry && isIngredientUnlocked(s, i.id));
    const pantryHTML = pantry.length
      ? '<p class="setup-pantry">常备（免备料）：' + pantry.map(i => esc(i.name)).join('、') + '</p>'
      : '';
    if (!rows) return emptyHint('还没有备好的原料。') + pantryHTML;
    return '<div class="setup-stock-list">' + rows + '</div>' + pantryHTML;
  }

  // ---------------------------------------------------------------
  // 菜单定价
  // ---------------------------------------------------------------
  function renderMenu(s, f) {
    const byDrink = {};
    (f.byDrink || []).forEach(x => { if (x) byDrink[x.drinkId] = x; });
    const allDrinks = list('DRINKS');
    const rows = [];
    (s.menu || []).forEach(entry => {
      const d = drinkDef(entry.drinkId);
      if (d) rows.push({ d: d, entry: entry });
    });
    const inMenu = new Set((s.menu || []).map(m => m.drinkId));
    allDrinks.forEach(d => { if (d && !inMenu.has(d.id) && isDrinkUnlocked(s, d.id)) rows.push({ d: d, entry: null }); });

    const brands = [];
    const brandCount = {};
    rows.forEach(item => {
      const d = item.d;
      if (!d || !d.brand) return;
      if (!Object.prototype.hasOwnProperty.call(brandCount, d.brand)) { brandCount[d.brand] = 0; brands.push(d.brand); }
      brandCount[d.brand]++;
    });

    const q = menuQuery.trim().toLowerCase();
    const showBrandBar = rows.length > 6;
    const filtered = rows.filter(item => {
      const d = item.d;
      if (showBrandBar && menuBrand !== 'all' && d.brand !== menuBrand) return false;
      if (!q) return true;
      return String(d.name).toLowerCase().indexOf(q) >= 0 ||
        String(d.brand).toLowerCase().indexOf(q) >= 0 ||
        (d.tags || []).some(t => String(tagName(t)).toLowerCase().indexOf(q) >= 0);
    });

    const activeMenu = core().activeMenu ? core().activeMenu(s) : [];
    const activeCount = activeMenu.length;
    const avgPrice = activeMenu.length
      ? activeMenu.reduce((sum, m) => sum + num(m.price, 0), 0) / activeMenu.length
      : 0;
    const lockedCount = allDrinks.filter(d => d && !isDrinkUnlocked(s, d.id)).length;

    const filterHTML = '<div class="setup-filterbar">' +
      '<label class="setup-search">' +
        '<span class="setup-search-k">搜索</span>' +
        '<input type="search" data-fkey="menu-search" value="' + esc(menuQuery) + '"' +
          ' placeholder="饮品名 / 品牌 / 标签" aria-label="搜索饮品">' +
      '</label>' +
      (menuQuery ? '<button type="button" class="setup-clear" data-act="clear-search">清除</button>' : '') +
      (showBrandBar
        ? '<div class="setup-chipbar">' +          '<button type="button" class="setup-chip' + (menuBrand === 'all' ? ' is-active' : '') + '" data-act="brand-filter" data-brand="all">' +
            '全部<em>' + rows.length + '</em></button>' +
          brands.map(b => '<button type="button" class="setup-chip' + (menuBrand === b ? ' is-active' : '') + '"' +
            ' data-act="brand-filter" data-brand="' + esc(b) + '">' + esc(b) + '<em>' + brandCount[b] + '</em></button>').join('') +
          '</div>'
        : '') +
    '</div>';

    const range = f.demandRange || { low: num(f.expectedOrders, 0), high: num(f.expectedOrders, 0) };
    const summary = '<div class="setup-summary">' +
      '<span>在售 <b>' + activeCount + '</b> 款</span>' +
      '<span>均价 <b>' + coin(avgPrice) + '</b></span>' +
      '<span>预计订单 <b>' + num(range.low, 0) + '–' + num(range.high, 0) + '</b> 单</span>' +
      '<span title="配方毛利 = 售价 − 配方成本，不含平台抽成 / 包装 / 损耗">预计配方毛利 <b>' + coin(num(f.expectedGross, 0)) + '</b></span>' +
      (num(f.menuBreadth, 1) > 1 ? '<span>菜单加成 <b>+' + Math.round((num(f.menuBreadth, 1) - 1) * 100) + '%</b></span>' : '') +
      (f.novelty && f.novelty.length ? '<span>新品加成 <b>+' + Math.round((num(f.noveltyTraffic, 1) - 1) * 100) + '%</b></span>' : '') +
      (lockedCount ? '<span>未解锁 <b>' + lockedCount + '</b> 款</span>' : '') +
    '</div>';

    const listHTML = filtered.length
      ? filtered.map(item => renderMenuRow(s, byDrink, item)).join('')
      : emptyHint('没有找到这款饮品。');

    return '<div class="setup-stack">' +
      '<div class="setup-callout">定价是自己的事，客人会用订单投票；新品会自动上架，缺料时先在菜单里停售，避免客人等太久。研发带来的菜单加成看上面的「预计配方毛利」。</div>' +
      '<div class="setup-callout setup-basis">口径：这里所有毛利都是<b>配方毛利</b> = 售价 − 配方成本，<b>不含平台抽成 / 包装 / 损耗</b>；日结页的「现金毛利」才是真正到手的钱。</div>' +
      filterHTML + summary +
      '<div class="setup-menu-list">' + listHTML + '</div>' +
    '</div>';
  }

  function renderMenuRow(s, byDrink, item) {
    const d = item.d;
    const entry = item.entry;
    const unlocked = isDrinkUnlocked(s, d.id);
    const makeable = core().isDrinkMakeable ? !!core().isDrinkMakeable(s, d.id) : false;
    const cost = num(core().foodCost ? core().foodCost(d.id) : 0, 0);
    const price = entry ? num(entry.price, d.price) : num(d.price, 20);
    const deliveryPrice = entry ? num(entry.deliveryPrice, price + 2) : num(d.price, 20) + 2;
    const margin = price - cost;
    const marginPct = price > 0 ? Math.round(margin / price * 100) : 0;
    const deliveryMargin = deliveryPrice - num(core().drinkCost ? core().drinkCost(d.id, true) : cost, cost);
    const novelty = core().noveltyDrinks ? core().noveltyDrinks(s) : [];
    const isNew = novelty.indexOf(d.id) >= 0;
    const node = !unlocked ? researchNodeDef(d.unlock) : null;
    const active = !!(entry && entry.active);
    const tags = (d.tags || []).slice(0, 2)
      .map(t => '<span class="setup-tag">' + esc(tagName(t)) + '</span>').join('');
    const affinity = byDrink[d.id] ? num(byDrink[d.id].affinity, 1) : 1;
    let statusTags =
      (unlocked
        ? (active ? '<span class="setup-tag is-on">在售</span>' : '<span class="setup-tag">停售</span>') +
          (makeable ? '<span class="setup-tag is-ok">可做</span>' : '<span class="setup-tag is-warn">缺料</span>')
        : '<span class="setup-tag is-lock">未解锁</span>') +
      (isNew ? '<span class="setup-tag is-new">新品</span>' : '') +
      (affinity >= 1.08 ? '<span class="setup-tag is-hot" title="天气/事件偏好 ×' + (Math.round(affinity * 100) / 100) + '">今日热</span>' : '') +
      (affinity <= .92 ? '<span class="setup-tag is-cold" title="天气/事件偏好 ×' + (Math.round(affinity * 100) / 100) + '">今日冷</span>' : '') +
      (tags ? tags : '');
    let controls;
    if (unlocked && entry) {
      controls = '<div class="setup-menu-controls">' +
        '<div class="setup-price-row"><span class="setup-price-k">售价</span>' +
          '<button type="button" class="setup-step" data-act="menu-price" data-id="' + esc(d.id) + '" data-dir="-5" aria-label="' + esc(d.name) + '降价 5 元">−5</button>' +
          '<button type="button" class="setup-step" data-act="menu-price" data-id="' + esc(d.id) + '" data-dir="-1" aria-label="' + esc(d.name) + '降价 1 元">−1</button>' +
          '<b class="setup-price">' + coin(price) + '</b>' +
          '<button type="button" class="setup-step" data-act="menu-price" data-id="' + esc(d.id) + '" data-dir="1" aria-label="' + esc(d.name) + '涨价 1 元">+1</button>' +
          '<button type="button" class="setup-step" data-act="menu-price" data-id="' + esc(d.id) + '" data-dir="5" aria-label="' + esc(d.name) + '涨价 5 元">+5</button>' +
        '</div>' +
        '<div class="setup-price-row"><span class="setup-price-k">外卖</span>' +
          '<button type="button" class="setup-step" data-act="menu-delivery" data-id="' + esc(d.id) + '" data-dir="-1" aria-label="' + esc(d.name) + '外卖降价 1 元">−1</button>' +
          '<b class="setup-price">' + coin(deliveryPrice) + '</b>' +
          '<button type="button" class="setup-step" data-act="menu-delivery" data-id="' + esc(d.id) + '" data-dir="1" aria-label="' + esc(d.name) + '外卖涨价 1 元">+1</button>' +
        '</div>' +
        '<button type="button" class="btn btn-sm setup-toggle" data-act="menu-toggle" data-id="' + esc(d.id) + '">' +
          (active ? '停售' : '上架') + '</button>' +
      '</div>';
    } else {
      controls = '<div class="setup-menu-controls"><span class="setup-reason">' +
        (unlocked ? '研发后出现在菜单里' : (node ? '需研发「' + esc(node.name) + '」' : '尚未解锁')) +
      '</span></div>';
    }
    const meta = '<div class="setup-menu-meta">' +
      '<span>配方成本 <b>' + coin(cost) + '</b></span>' +
      '<span class="' + (margin < 0 ? 'is-bad' : '') + '" title="配方毛利 = 售价 − 配方成本，不含平台抽成 / 包装 / 损耗">配方毛利 <b>' + coin(margin) + '</b>（' + marginPct + '%）</span>' +
      '<span class="' + (deliveryMargin < 0 ? 'is-bad' : '') + '" title="外卖价 − 配方成本 − 外卖包装；仍不含平台抽成与骑手费">外卖毛利（含包装） <b>' + coin(deliveryMargin) + '</b></span>' +
      '<span>建议价 <b>' + coin(num(d.price, 0)) + '</b></span>' +
    '</div>';
    const impact = entry && core().priceImpact ? core().priceImpact(s, d.id) : null;
    const impactHTML = impact
      ? '<div class="setup-menu-impact' + (impact.delta < -.1 ? ' is-drop' : impact.delta > .05 ? ' is-up' : '') + '">' +
          '<span>预计日销 <b>' + esc(impact.cups) + '</b> 杯</span>' +
          (Math.abs(impact.delta) >= .03
            ? '<span>比建议价 <b>' + (impact.delta >= 0 ? '+' : '') + Math.round(impact.delta * 100) + '%</b></span>'
            : '') +
          '<span>日配方毛利 <b>≈' + coin(impact.dailyGross) + '</b></span>' +
        '</div>'
      : '';
    return '<article class="setup-menu-row' + (unlocked ? '' : ' is-locked') + (active ? '' : ' is-off') + '">' +
      '<span class="setup-menu-cup">' + artCup(d, 34) + '</span>' +
      '<div class="setup-menu-main">' +
        '<div class="setup-menu-name"><b>' + esc(d.name) + '</b>' + statusTags + '</div>' +
        '<div class="setup-menu-recipe">' + esc(recipeText(d.recipe)) + '</div>' +
        meta +
        impactHTML +
      '</div>' +
      controls +
    '</article>';
  }

  // ---------------------------------------------------------------
  // 团购活动
  // ---------------------------------------------------------------
  function renderCampaign(s, f) {
    const templates = list('CAMPAIGNS');
    const filtered = campaignChannel === 'all'
      ? templates
      : templates.filter(t => t.channel === campaignChannel);
    const selected = selectedCampaign ? byId(templates, selectedCampaign) : null;

    const channelBar = '<div class="setup-chipbar">' +
      CHANNELS.map(ch => '<button type="button" class="setup-chip' + (campaignChannel === ch.id ? ' is-active' : '') + '"' +
        ' data-act="campaign-channel" data-channel="' + ch.id + '">' + ch.label + '</button>').join('') +
    '</div>';

    const cards = filtered.length ? filtered.map(t => {
      const active = selectedCampaign === t.id;
      return '<button type="button" class="setup-promo' + (active ? ' is-active' : '') + '"' +
        ' data-act="pick-campaign" data-id="' + esc(t.id) + '">' +
        '<span class="setup-promo-glyph" style="background:' + esc(promoColor(t)) + '">' + esc(CHANNEL_GLYPH[t.channel] || '券') + '</span>' +
        '<b>' + esc(t.name) + '</b>' +
        '<span class="setup-promo-desc">' + esc(t.desc) + '</span>' +
        '<span class="setup-promo-fx">' +
          '<span>' + esc(CHANNEL_LABEL[t.channel] || t.channel) + '</span>' +
          '<span>单量 +' + pct(t.orderBoost) + '</span>' +
          '<span>客单价 ' + mult(t.avgPriceMult) + '</span>' +
          '<span>客流 +' + num(t.fixedTraffic, 0) + '</span>' +
        '</span>' +
        '<span class="setup-promo-foot">额度 ' + num(t.quota, 0) + ' 单 · ' + num(t.days, 0) + ' 天 · 费用 ' + coin(num(t.cost, 0)) + '</span>' +
      '</button>';
    }).join('') : emptyHint('这个渠道暂时没有可签的活动模板。');

    const detail = selected ? renderCampaignDetail(s, selected) : '<p class="setup-note">选一个活动看看。</p>';

    const activeList = (s.campaigns || []);
    const activeHTML = activeList.length
      ? '<div class="setup-campaign-list">' + activeList.map(c => {
        const tpl = byId(templates, c.templateId);
        return '<article class="setup-campaign">' +
          '<div class="setup-campaign-main">' +
            '<div class="setup-campaign-name"><b>' + esc(c.label || (tpl ? tpl.name : '门店活动')) + '</b>' +
              '<span class="setup-tag">' + esc(CHANNEL_LABEL[c.channel] || c.channel) + '</span></div>' +
            '<div class="setup-campaign-fx">' +
              '<span>剩余额度 ' + num(c.remaining, 0) + '/' + num(c.quota, 0) + ' 单</span>' +
              '<span>剩 ' + num(c.daysLeft, 0) + ' 天</span>' +
              '<span>单量 +' + pct(c.orderBoost) + '</span>' +
              '<span>客单价 ' + mult(c.avgPriceMult) + '</span>' +
            '</div>' +
            '<p class="setup-note">签约成本 ' + coin(num(c.cost, 0)) +
              '；额度用完或到期自动结束，提前结束不退费。</p>' +
          '</div>' +
          '<button type="button" class="btn btn-sm" data-act="remove-campaign" data-id="' + esc(c.id) + '">提前结束</button>' +
        '</article>';
      }).join('') + '</div>'
      : emptyHint('还没开活动。');

    return '<div class="setup-stack">' +
      '<div class="setup-callout">活动能带来排队，也会压低客单价。今天预计 <b>' + num(f.groupBuyOrders, 0) + '</b> 单活动订单。</div>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>门口海报与平台活动</h3></div>' +
          '<span class="setup-badge">' + activeList.length + '/2 进行中</span></header>' +
        channelBar +
        '<div class="setup-promo-grid">' + cards + '</div>' +
        detail +
      '</section>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>进行中的活动</h3></div>' +
          '<span class="setup-badge">' + activeList.length + '/2</span></header>' +
        activeHTML +
      '</section>' +
    '</div>';
  }

  function promoColor(t) {
    return ({ walkin: '#f6c6a8', delivery: '#a9c9e8', groupbuy: '#c8e0b4' })[t.channel] || '#f2d59b';
  }

  function renderCampaignDetail(s, t) {
    const running = (s.campaigns || []).length;
    let reason = '';
    if (running >= 2) reason = '最多同时进行 2 个活动';
    else if (num(s.cash, 0) < num(t.cost, 0)) reason = '现金不足，签约需要 ' + coin(num(t.cost, 0));
    const disabled = !!reason;
    return '<div class="setup-detail">' +
      '<div class="setup-detail-main">' +
        '<b>' + esc(t.name) + ' · ' + esc(CHANNEL_LABEL[t.channel] || t.channel) + '</b>' +
        '<p class="setup-note">' + esc(t.desc) + '</p>' +
        '<div class="setup-detail-fx">' +
          '<span>客流 +' + num(t.fixedTraffic, 0) + '</span>' +
          '<span>单量 +' + pct(t.orderBoost) + '</span>' +
          '<span>客单价 ' + mult(t.avgPriceMult) + '</span>' +
          '<span>额度 ' + num(t.quota, 0) + ' 单</span>' +
          '<span>持续 ' + num(t.days, 0) + ' 天</span>' +
          (num(t.platformFee, 0) ? '<span>平台费 ' + coin(num(t.platformFee, 0)) + '/单</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="setup-detail-action">' +
        '<span class="setup-cost">签约费用 <b>' + coin(num(t.cost, 0)) + '</b></span>' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="add-campaign" data-id="' + esc(t.id) + '"' +
          (disabled ? ' disabled' : '') + '>签约活动</button>' +
        (reason ? '<span class="setup-reason">' + esc(reason) + '</span>' : '') +
      '</div>' +
    '</div>';
  }

  // ---------------------------------------------------------------
  // 研发 & 设备
  // ---------------------------------------------------------------
  function researchDepth(nodeId, byIdMap, memo) {
    if (memo.has(nodeId)) return memo.get(nodeId);
    const node = byIdMap[nodeId];
    if (!node || !node.prereq || !node.prereq.length) { memo.set(nodeId, 0); return 0; }
    memo.set(nodeId, 0);
    const depth = 1 + Math.max.apply(null, node.prereq.map(id => researchDepth(id, byIdMap, memo)));
    memo.set(nodeId, depth);
    return depth;
  }

  function renderResearch(s) {
    const research = list('RESEARCH');
    const ownedSet = new Set((s.research && s.research.nodes) || []);
    const branchLabels = (data().LABELS || {}).BRANCH || {};
    const branches = ['ingredient', 'menu', 'business', 'env'];
    const byIdMap = Object.fromEntries(research.map(n => [n.id, n]));
    const memo = new Map();
    const depths = Object.fromEntries(research.map(n => [n.id, researchDepth(n.id, byIdMap, memo)]));
    const sections = branches.map(branch => {
      const nodes = research.filter(n => n.branch === branch)
        .sort((a, b) => (depths[a.id] - depths[b.id]) || (a.cost - b.cost));
      const ownedCount = nodes.filter(n => ownedSet.has(n.id)).length;
      const rows = nodes.map(n => {
        const depth = depths[n.id] || 0;
        return '<div class="setup-tree-row" style="--depth:' + depth + '">' +
          '<span class="setup-tree-depth">' + (depth + 1) + '</span>' +
          renderResearchNode(s, n, ownedSet) +
        '</div>';
      }).join('');
      return '<section class="setup-tree-branch" data-branch="' + esc(branch) + '">' +
        '<header class="setup-tree-head"><div>' +
          '<h3>' + esc(branchLabels[branch] || branch) + '</h3></div>' +
          '<span class="setup-badge">' + ownedCount + '/' + nodes.length + '</span></header>' +
        '<div class="setup-tree-list">' + rows + '</div>' +
      '</section>';
    }).join('');

    const equipment = list('EQUIPMENT');
    const eff = core().equipmentEffects ? core().equipmentEffects(s) : null;
    const equipmentHTML = '<section class="setup-card">' +
      '<header class="setup-card-head"><div><h3>设备升级</h3></div>' +
        '<span class="setup-badge">7 条产线</span></header>' +
      (eff ? '<p class="setup-effects">' + esc(equipmentSummary(eff)) + '</p>' : '') +
      '<div class="setup-equip-list">' + equipment.map(line => renderEquipmentLine(s, line)).join('') + '</div>' +
    '</section>';

    return '<div class="setup-stack">' +
      '<div class="setup-callout">钱花在配方和设备上，店才会长得快。每解锁一款新品都会扩大菜单吸引力（在售款越多客流越高），新品上架 3 天内有额外客流与点单加成。</div>' +
      '<div class="setup-tree">' + sections + '</div>' +
      equipmentHTML +
    '</div>';
  }

  function renderResearchNode(s, node, ownedSet) {
    const isOwned = ownedSet.has(node.id);
    const check = core().canBuyResearch ? core().canBuyResearch(s, node.id) : { ok: false, reason: '核心未就绪' };
    const prereqHTML = renderPrereq(node.prereq, ownedSet);
    const unlock = unlockText(node.unlocks);
    let foot;
    if (isOwned) {
      // 已研发只在头部挂一次「已研发」，底部不再重复（头部那个顶替了价格的位置）
      foot = '';
    } else if (check.ok) {
      foot = '<button type="button" class="btn btn-sm btn-primary" data-act="buy-research" data-id="' + esc(node.id) + '">研发</button>' +
        '<span class="setup-cost">' + coin(num(node.cost, 0)) + '</span>';
    } else {
      foot = '<button type="button" class="btn btn-sm" disabled>研发</button>' +
        '<span class="setup-cost">' + coin(num(node.cost, 0)) + '</span>' +
        '<span class="setup-reason">' + esc(check.reason || '暂不可研发') + '</span>';
    }
    return '<article class="setup-node' + (isOwned ? ' is-owned' : '') + (check.ok ? ' is-buyable' : '') + '">' +
      '<header class="setup-node-head"><b>' + esc(node.name) + '</b>' +
        (isOwned ? '<span class="setup-tag is-ok">已研发</span>' : '<span class="setup-cost">' + coin(num(node.cost, 0)) + '</span>') +
      '</header>' +
      '<p class="setup-node-line"><span>解锁</span>' + esc(unlock) + '</p>' +
      '<p class="setup-node-line"><span>前置</span>' + prereqHTML + '</p>' +
      (foot ? '<div class="setup-node-foot">' + foot + '</div>' : '') +
    '</article>';
  }

  function renderPrereq(prereq, ownedSet) {
    const ids = prereq || [];
    if (!ids.length) return '无';
    return ids.map(id => {
      const n = researchNodeDef(id);
      const done = ownedSet.has(id);
      return '<span class="' + (done ? 'is-ok' : 'is-miss') + '">' + esc(n ? n.name : id) + (done ? '✓' : '✗') + '</span>';
    }).join('、');
  }

  function renderEquipmentLine(s, line) {
    const level = num(s.research && s.research.equipment ? s.research.equipment[line.id] : 0, 0);
    const check = core().canUpgradeEquipment ? core().canUpgradeEquipment(s, line.id) : { ok: false, reason: '核心未就绪' };
    const maxed = level >= 3;
    const next = maxed ? null : (line.levels || [])[level];
    let actionHTML;
    if (maxed) {
      actionHTML = '<span class="setup-tag is-ok">已满级</span>';
    } else {
      actionHTML = '<div class="setup-equip-action">' +
        '<span class="setup-cost">' + coin(num(next && next.cost, 0)) + '</span>' +
        '<button type="button" class="btn btn-sm' + (check.ok ? ' btn-primary' : '') + '"' +
          ' data-act="upgrade-equipment" data-id="' + esc(line.id) + '"' + (check.ok ? '' : ' disabled') + '>升级</button>' +
      '</div>' + (!check.ok ? '<span class="setup-reason">' + esc(check.reason || '暂不可升级') + '</span>' : '');
    }
    return '<div class="setup-equip' + (maxed ? ' is-max' : '') + '">' +
      '<div class="setup-equip-main">' +
        '<div class="setup-equip-title"><b>' + esc(line.name) + '</b>' +
          '<span class="setup-pips">' + pipsHtml(level, 3) + '</span>' +
          '<em>Lv.' + level + '/3</em></div>' +
        '<span class="setup-equip-next">' +
          (maxed ? '已满级' : '下一级：' + esc(effectText(next ? next.effects : {})) + ' · ' + coin(num(next && next.cost, 0))) +
        '</span>' +
      '</div>' +
      actionHTML +
    '</div>';
  }

  function pipsHtml(n, max) {
    const total = max || 5;
    const on = clamp(Math.round(num(n, 0)), 0, total);
    let out = '';
    for (let i = 0; i < total; i++) out += '<i class="' + (i < on ? 'is-on' : '') + '"></i>';
    return out;
  }

  // ---------------------------------------------------------------
  // 店面环境
  // ---------------------------------------------------------------
  function pctText(v) {
    return (v >= 0 ? '+' : '−') + Math.round(Math.abs(v) * 100) + '%';
  }

  function renderEnvironment(s) {
    const C = core();
    if (!C || typeof C.envEffects !== 'function') return emptyHint('环境数据未就绪。');
    const env = C.envEffects(s);
    const defs = list('ENVIRONMENT');
    const nodes = list('RESEARCH').filter(n => n.branch === 'env');
    const owned = new Set((s.research && s.research.nodes) || []);
    const cards = defs.map(def => {
      const lv = num(env.levels[def.id], 0);
      const pips = [0, 1, 2].map(i => '<i class="' + (i < lv ? 'is-on' : '') + '"></i>').join('');
      const next = nodes.find(n => !owned.has(n.id) && num((n.unlocks.env || {})[def.id], 0) > 0) || null;
      let action = '<span class="setup-reason">已满级，环境分 +' + lv + '</span>';
      if (next) {
        const check = C.canBuyResearch(s, next.id);
        action = '<button type="button" class="btn btn-sm' + (check.ok ? ' btn-primary' : '') + '" data-act="buy-research" data-id="' + esc(next.id) + '" data-focus="env-' + esc(next.id) + '"' +
          (check.ok ? '' : ' disabled title="' + esc(check.reason || '') + '"') + '>研发「' + esc(next.name) + '」' + coin(next.cost) + '</button>' +
          (check.ok ? '' : '<span class="setup-reason">' + esc(check.reason || '') + '</span>');
      }
      return '<article class="setup-card setup-env-card" style="--env-color:' + esc(def.color) + '">' +
        '<header class="setup-card-head"><div><h3>' + esc(def.name) + '</h3></div>' +
          '<span class="setup-badge">等级 ' + lv + ' / 3</span></header>' +
        '<p class="setup-env-desc">' + esc(def.desc) + '</p>' +
        '<div class="setup-env-level"><span class="setup-env-pips">' + pips + '</span><span>' + esc(def.effect) + '</span></div>' +
        '<div class="setup-env-action">' + action + '</div>' +
      '</article>';
    }).join('');
    const summary = '<div class="setup-summary">' +
      '<span>环境分 <b>' + env.score + '/12</b></span>' +
      '<span>客流 <b>' + pctText(env.demandMult - 1) + '</b></span>' +
      '<span>顾客耐心 <b>' + pctText(env.patienceMult - 1) + '</b></span>' +
      '<span>价格容忍 <b>' + pctText(env.priceTolerance) + '</b></span>' +
      '<span>好评口碑 <b>' + pctText(env.repGain) + '</b></span>' +
      '<span>出杯速度 <b>' + pctText(env.staffSpeed - 1) + '</b></span>' +
    '</div>';
    return '<div class="setup-stack">' +
      '<div class="setup-callout">灯暖一点，客人愿意多坐；音乐别太吵，手上的活也顺。四项都升起来，贵一点也有人买。<b>' + esc(pctText(env.priceTolerance)) + '</b> 的价格容忍，说的就是这件事。</div>' +
      summary +
      '<div class="setup-grid-2 setup-env-grid">' + cards + '</div>' +
      '<p class="setup-note">环境等级来自「研发设备 → 店面环境」分支；整体环境设计可把四项各再 +1。</p>' +
    '</div>';
  }

  // ---------------------------------------------------------------
  // 选址 / 连锁
  // ---------------------------------------------------------------
  function renderLocation(s) {
    const C = core();
    if (!C || typeof C.relocationOptions !== 'function') return emptyHint('位置数据未就绪。');
    const current = C.locationOf ? C.locationOf(s) : null;
    const options = C.relocationOptions(s);
    const branches = (s.chain && Array.isArray(s.chain.branches)) ? s.chain.branches : [];
    const managers = C.branchManagerCandidates ? C.branchManagerCandidates(s) : [];
    const maxBranches = num(s.chain && s.chain.max, 2);
    const currentName = current ? current.name : '街角小店';

    const locationCards = options.map(loc => {
      const currentCard = loc.current;
      const check = currentCard ? { ok: false, reason: '当前门店' } : C.canRelocate(s, loc.id);
      const button = currentCard
        ? '<span class="setup-tag is-on">当前门店</span>'
        : '<button type="button" class="btn btn-sm' + (check.ok ? ' btn-primary' : '') + '" data-act="relocate" data-id="' + esc(loc.id) + '"' +
            (check.ok ? '' : ' disabled title="' + esc(check.reason || '') + '"') + '>搬到这里 · ' + coin(loc.relocateCost) + '</button>';
      return '<article class="setup-card setup-location-card' + (currentCard ? ' is-current' : '') + '">' +
        '<header class="setup-card-head"><div><h3>' + esc(loc.name) + '</h3></div>' +
          '<span class="setup-badge">' + esc(loc.short) + '</span></header>' +
        '<p class="setup-note">' + esc(loc.desc) + '</p>' +
        '<div class="setup-location-stats">' +
          '<span>租金 <b>' + coin(loc.rent) + '/天</b><em>约 ' + coin(loc.rent * 30) + '/月</em></span>' +
          '<span>客流 <b>×' + (Math.round(num(loc.demandMult, 1) * 100) / 100).toFixed(2) + '</b></span>' +
          '<span>价格容忍 <b>' + pctText(num(loc.priceTolerance, 0)) + '</b></span>' +
        '</div>' +
        '<div class="setup-location-actions">' + button +
          (!currentCard && !check.ok ? '<span class="setup-reason">' + esc(check.reason || '') + '</span>' : '') +
          (!currentCard ? '<span class="setup-note">门槛：第 ' + num(loc.minDay, 1) + ' 天 · 口碑 ' + num(loc.minRep, 0) + '</span>' : '') +
        '</div>' +
      '</article>';
    }).join('');

    const branchCards = branches.length
      ? '<div class="setup-branch-list">' + branches.map(branch => {
          const f = C.branchForecast ? C.branchForecast(s, branch) : null;
          const loc = options.find(x => x.id === branch.locationId) || {};
          return '<div class="setup-branch-row">' +
            '<div><b>' + esc(branch.name) + '</b><span>' + esc(loc.name || branch.locationId) + ' · 店长 ' + esc(branch.manager && branch.manager.name || '—') +
              '（管理 ' + num(branch.manager && branch.manager.skill, 1) + '）· ' + num(branch.staffCount, 0) + ' 名店员</span></div>' +
            (f ? '<div class="setup-branch-kpi"><span>预计 <b>' + f.cups + '</b> 杯/天</span><span>净利 <b>' + coin(f.profit) + '</b></span></div>' : '') +
          '</div>';
        }).join('') + '</div>'
      : emptyHint('还没有分店。分店由店长全权经营，日结自动计入分店净利。');

    const openCards = options.filter(loc => !loc.current).map(loc => {
      const buttons = managers.length
        ? managers.map(person => {
            const check = C.canOpenBranch(s, loc.id, person.id);
            return '<button type="button" class="btn btn-sm' + (check.ok ? ' btn-primary' : '') + '" data-act="open-branch" data-location="' + esc(loc.id) + '" data-manager="' + esc(person.id) + '"' +
              (check.ok ? '' : ' disabled title="' + esc(check.reason || '') + '"') + '>开分店 · ' + esc(person.name) + '</button>' +
              (check.ok ? '' : '<span class="setup-reason">' + esc(check.reason || '') + '</span>');
          }).join('')
        : '<span class="setup-note">需要一名管理熟练度 3 以上的正式店员。</span>';
      return '<div class="setup-open-branch">' +
        '<div class="setup-open-branch-head"><b>' + esc(loc.name) + '分店</b><span>投入 ' + coin(loc.branchCost) + ' · 租金 ' + coin(loc.rent) + '/天 · ' + num(loc.branchStaff, 2) + ' 名店员</span></div>' +
        '<div class="setup-open-branch-actions">' + buttons + '</div>' +
      '</div>';
    }).join('');

    return '<div class="setup-stack">' +
      '<div class="setup-callout">当前位置：<b>' + esc(currentName) + '</b>。搬迁会换租金、客流和价格容忍度，不改菜单和员工；分店由一名店长独立经营，日结自动结算。</div>' +
      '<div class="setup-location-grid">' + locationCards + '</div>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>连锁分店</h3></div>' +
          '<span class="setup-badge">' + branches.length + ' / ' + maxBranches + '</span></header>' +
        branchCards +
        (branches.length >= maxBranches ? '<p class="setup-note">分店数量已达上限。</p>' : openCards) +
      '</section>' +
      retireCardHtml(s) +
    '</div>';
  }

  // 结业入口：结业只是生成经营总评，不删档、不清进度，之后仍可继续经营。
  function retireCardHtml(s) {
    let grade = '';
    try {
      const C = core();
      if (C && typeof C.gradeScore === 'function') grade = C.gradeScore(s).grade;
    } catch (e) { grade = ''; }
    return '<section class="setup-card setup-retire-card">' +
      '<header class="setup-card-head"><div><h3>结业结算</h3></div>' +
        '<span class="setup-badge">第 ' + num(s.day, 1) + ' 天' + (grade ? ' · 当前评级 ' + esc(grade) : '') + '</span></header>' +
      '<p class="setup-note">想停下来看看成绩？结业后会生成经营总评（评级与分项得分）。结业不是删档：存档保留，看完总评仍可继续经营，天数和今天的备料都不会变。</p>' +
      '<button type="button" class="btn btn-sm" data-act="retire">结业并查看总评</button>' +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 员工
  // ---------------------------------------------------------------
  function renderStaff(s) {
    const hiring = !!(s.flags && s.flags.staffHiring);
    const staff = s.staff || { roster: [], candidates: [], max: 6 };
    const roster = staff.roster || [];
    const candidates = staff.candidates || [];
    const maxStaff = num(staff.max, 6);
    const wageSum = roster.reduce((sum, x) => sum + num(x.wage, 0), 0);

    const permitBanner = hiring ? '' :
      '<div class="setup-lock-banner">' +
        '<div><b>还没签招聘许可</b><span>签下来才能招人。</span></div>' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="goto-tab" data-tab="research">去研发招聘许可</button>' +
      '</div>';

    let candidatesHTML = '';
    if (hiring) {
      const freeRefresh = num(staff.lastRefreshDay, 0) !== num(s.day, 0);
      const refreshCost = freeRefresh ? 0 : (core().candidateRefreshCost ? core().candidateRefreshCost(s) : 30);
      const paidRefreshes = num(staff.paidRefreshes, 0);
      const canPay = freeRefresh || num(s.cash, 0) >= refreshCost;
      const candidateCards = candidates.length
        ? '<div class="setup-candidates">' + candidates.map((c, index) => renderCandidate(s, c, index)).join('') + '</div>'
        : emptyHint('今天还没人上门。');
      candidatesHTML = '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>今日候选</h3></div>' +
          '<div class="setup-head-actions">' +
            '<span class="setup-note">员工 ' + roster.length + '/' + maxStaff + ' · 日薪合计 ' + fmtMoney(wageSum) +
              (paidRefreshes ? ' · 已付费刷新 ' + paidRefreshes + ' 次' : '') + '</span>' +
            '<button type="button" class="btn btn-sm" data-act="refresh-candidates"' +
              (canPay ? '' : ' disabled title="现金不足"') + '>' +
              (freeRefresh ? '刷新候选（免费）' : '刷新候选 ' + coin(refreshCost)) +
            '</button>' +
          '</div>' +
        '</header>' +
        candidateCards +
      '</section>';
    }

    const rosterHTML = roster.length
      ? '<div class="setup-candidates">' + roster.map(st => renderRosterPerson(s, st)).join('') + '</div>'
      : emptyHint('还没招人。');

    // 兼职熟练度随机 2–4 级，预览按中间值 3 级算；实际日薪由 Core 按真实熟练度再算。
    const tempSkill = Math.round(((num((data().BALANCE || {}).staff && (data().BALANCE || {}).staff.tempSkillMin, 2)
      + num((data().BALANCE || {}).staff && (data().BALANCE || {}).staff.tempSkillMax, 4)) / 2));
    const tempRoles = list('STAFF_ROLES').map(role => {
      const C = core();
      const wage = C && typeof C.tempWageFor === 'function'
        ? C.tempWageFor(role.id, tempSkill)
        : Math.max(45, Math.round(num(role.baseWage, 60) * 0.72));
      const disabled = roster.length >= maxStaff;
      return '<button type="button" class="setup-temp-role" data-act="hire-temp" data-role="' + esc(role.id) + '"' +
        (disabled ? ' disabled title="员工已满"' : '') + '>' +
        '<span class="setup-temp-glyph" style="background:' + esc(role.color) + '">' + esc(role.glyph) + '</span>' +
        '<b>' + esc(role.name) + '</b><em>当日 ' + coin(wage) + '</em></button>';
    }).join('');
    const tempCard = hiring
      ? '<section class="setup-card setup-temp-card">' +
          '<header class="setup-card-head"><div><h3>临时兼职</h3></div>' +
            '<span class="setup-badge">当日有效 · 日结扣薪</span></header>' +
          '<p class="setup-note">不占候选名额，当天到岗、当天离开；熟练度低于正式员工，岗位满员时会先待命。</p>' +
          '<div class="setup-temp-grid">' + tempRoles + '</div>' +
        '</section>'
      : '';

    const caps = STAFF_CAP_STATIONS.map(station => {
      const cap = core().stationCapacity ? num(core().stationCapacity(s, station), 1) : 1;
      // 用 stations[] 判定在岗（core 的 staffOn 同口径），不能用 legacy 的单值 station。
      const used = roster.filter(x => staffStationsOf(x).includes(station)).length;
      return '<div class="setup-cap">' +
        '<div class="setup-cap-head"><b>' + esc(stationLabel(station)) + '</b>' +
          '<span>' + used + '/' + cap + '</span></div>' +
        '<i class="setup-cap-bar"><b style="width:' + (cap ? Math.min(100, Math.round(used / cap * 100)) : 0) + '%"></b></i>' +
      '</div>';
    }).join('');

    return '<div class="setup-stack">' +
      permitBanner +
      '<div class="setup-callout">店员可以身兼数职，熟练度各不相同；点技能可换岗。</div>' +
      tempCard +
      candidatesHTML +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>花名册</h3></div>' +
          '<span class="setup-badge">' + roster.length + '/' + maxStaff + ' · 日薪 ' + fmtMoney(wageSum) + '</span></header>' +
        rosterHTML +
      '</section>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>工位容量</h3></div>' +
          '<span class="setup-note">工位满了就排不进去。</span></header>' +
        '<div class="setup-cap-grid">' + caps + '</div>' +
      '</section>' +
    '</div>';
  }

  function staffSkillOf(person, role) {
    const v = person && person.skills && person.skills[role];
    if (Number.isFinite(Number(v))) return clamp(Math.round(Number(v)), 1, 5);
    if (person && person.role === role) return clamp(Math.round(num(person.accuracy, num(person.speed, 3))), 1, 5);
    return 1;
  }

  function staffStationsOf(person) {
    if (!person) return [];
    if (Array.isArray(person.stations) && person.stations.length) return person.stations.slice();
    return person.station && person.station !== 'none' ? [person.station] : [];
  }
  function staffStationsText(person) {
    const list = staffStationsOf(person).map(stationLabel);
    return list.length ? list.join(' + ') : '未排班';
  }

  function skillChipsHtml(person, interactive) {
    const assigned = staffStationsOf(person);
    return '<div class="setup-skill-row">' + STAFF_CAP_STATIONS.map(st => {
      const val = staffSkillOf(person, st);
      const active = assigned.indexOf(st) >= 0;
      const label = STAFF_SKILL_LABEL[st] || st;
      if (!interactive) {
        return '<span class="setup-skill' + (active ? ' is-active' : '') + '">' + esc(label) + ' <b>' + val + '</b></span>';
      }
      return '<button type="button" class="setup-skill setup-skill-btn' + (active ? ' is-active' : '') + '"' +
        ' data-act="toggle-skill" data-id="' + esc(person.id) + '" data-station="' + esc(st) + '"' +
        ' aria-pressed="' + (active ? 'true' : 'false') + '" title="熟练度 ' + val + '/5，点按切换">' + esc(label) + ' <b>' + val + '</b></button>';
    }).join('') + '</div>';
  }

  function renderCandidate(s, c, index) {
    const fee = num(c.wage, 0) * 2;
    const maxStaff = num(s.staff && s.staff.max, 6);
    const roster = (s.staff && s.staff.roster) || [];
    let reason = '';
    if (roster.length >= maxStaff) reason = '员工已满';
    else if (num(s.cash, 0) < fee) reason = '现金不足（签约金 ' + coin(fee) + '）';
    const disabled = !!reason;
    return '<article class="setup-person setup-candidate">' +
      '<span class="setup-person-avatar">' + artAvatar(c.id || c.name, c.color) + '</span>' +
      '<div class="setup-person-main">' +
        '<div class="setup-person-name"><b>' + esc(c.name) + '</b>' +
          '<span class="setup-role">' + esc(c.roleName || roleLabel(c.role)) + '</span></div>' +
        skillChipsHtml(c, false) +
        '<div class="setup-person-stats">' +
          '<span>主岗 <b>' + esc(num(c.skills && c.skills[c.role], 1)) + '/5</b></span>' +
          '<span>速度 ' + esc(num(c.speed, 0)) + '/5 ' + pipsHtml(c.speed, 5) + '</span>' +
          '<span>准确 ' + esc(num(c.accuracy, 0)) + '/5 ' + pipsHtml(c.accuracy, 5) + '</span>' +
        '</div>' +
        '<div class="setup-person-foot"><span>日薪 ' + fmtMoney(c.wage) + '</span>' +
          '<span>签约金 ' + fmtMoney(fee) + '</span>' +
          '<span>体力 ' + num(c.stamina, 100) + '</span></div>' +
        (c.role === 'manager'
          ? '<div class="setup-xp-row"><span>管理岗：全员少出错、体力更耐用、工资与废料费打折、差评冲击更小</span></div>'
          : '') +
      '</div>' +
      '<div class="setup-person-actions">' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="hire" data-index="' + index + '"' +
          (disabled ? ' disabled' : '') + '>招聘</button>' +
        (reason ? '<span class="setup-reason">' + esc(reason) + '</span>' : '') +
      '</div>' +
    '</article>';
  }

  function renderRosterPerson(s, person) {
    const assigned = staffStationsOf(person);
    const status = person.status || 'idle';
    const stamina = clamp(Math.round(num(person.stamina, 100)), 0, 100);
    const isPendingFire = pendingFireId === person.id;
    const targetStation = roleStation(person.role);
    const canAssign = targetStation && targetStation !== 'none';
    const xpStations = (assigned.length ? assigned : [targetStation]).filter(Boolean);
    const xpLine = xpStations.slice(0, 3).map(st => {
      const p = core() && core().staffSkillProgress ? core().staffSkillProgress(person, st) : null;
      if (!p) return '';
      const nextText = p.next == null ? '满级' : p.xp + '/' + p.next;
      return '<span>' + esc(STAFF_SKILL_LABEL[st] || st) + ' 经验 ' + nextText + '</span>';
    }).join('');
    const mgr = core() && core().managerEffects && assigned.indexOf('manager') >= 0 ? core().managerEffects(s) : null;
    const mgrLine = mgr && mgr.skill
      ? '<div class="setup-xp-row"><span>管理 ' + mgr.skill +
          ' · 出错 −' + (Math.round(mgr.errorCut * 1000) / 10) + '%' +
          ' · 体力 −' + Math.round(mgr.staminaDrain * 100) + '% / 回 +' + Math.round(mgr.staminaRecover * 100) + '%' +
          ' · 工资 −' + Math.round(mgr.wageDiscount * 100) + '%' +
          ' · 废料 −' + Math.round(mgr.wasteDiscount * 100) + '%' +
          ' · 差评 −' + Math.round(mgr.repShield * 100) + '%</span></div>'
      : '';
    const assignmentButton = assigned.length === 0
      ? '<button type="button" class="btn btn-sm btn-primary" data-act="assign-staff" data-id="' + esc(person.id) + '"' +
          ' data-station="' + esc(targetStation) + '"' + (canAssign ? '' : ' disabled') + '>上岗</button>'
      : '<button type="button" class="btn btn-sm" data-act="assign-staff" data-id="' + esc(person.id) + '"' +
          ' data-station="none">休息</button>';
    return '<article class="setup-person is-' + esc(status) + '">' +
      '<span class="setup-person-avatar">' + artAvatar(person.id || person.name, person.color) + '</span>' +
      '<div class="setup-person-main">' +
        '<div class="setup-person-name"><b>' + esc(person.name) + '</b>' +
          '<span class="setup-role">' + esc(person.roleName || roleLabel(person.role)) + '</span>' +
          (person.temporary ? '<span class="setup-role setup-role-temp">兼职</span>' : '') +
          '<span class="setup-status is-' + esc(status) + '">' + esc(STATUS_LABEL[status] || status) + '</span></div>' +
        '<div class="setup-person-stats">' +
          '<span>速度 ' + esc(num(person.speed, 0)) + '/5 ' + pipsHtml(person.speed, 5) + '</span>' +
          '<span>准确 ' + esc(num(person.accuracy, 0)) + '/5 ' + pipsHtml(person.accuracy, 5) + '</span>' +
        '</div>' +
        '<div class="setup-stamina"><span>体力</span>' +
          '<i class="setup-bar"><b style="width:' + stamina + '%"></b></i>' +
          '<em>' + stamina + '</em></div>' +
        '<div class="setup-person-foot"><span>日薪 ' + fmtMoney(person.wage) + '</span>' +
          '<span>工位：' + esc(staffStationsText(person)) + '</span></div>' +
        skillChipsHtml(person, true) +
        (xpLine ? '<div class="setup-xp-row">' + xpLine + '</div>' : '') +
        mgrLine +
      '</div>' +
      '<div class="setup-person-actions">' +
        assignmentButton +
        '<button type="button" class="btn btn-sm setup-danger" data-act="fire-staff" data-id="' + esc(person.id) + '">' +
          (isPendingFire ? '确认解雇' : '解雇') + '</button>' +
      '</div>' +
    '</article>';
  }

  // ---------------------------------------------------------------
  // 外卖平台
  // ---------------------------------------------------------------
  function renderBank(s) {
    const options = core().bankLoanOptions ? core().bankLoanOptions(s) : [];
    const loans = (s.bank && s.bank.loans) ? s.bank.loans : [];
    const outstanding = core().bankOutstanding ? core().bankOutstanding(s) : 0;
    const credit = num((data().BALANCE || {}).bank && (data().BALANCE || {}).bank.creditLimit, 12000);
    const loanRows = loans.length
      ? loans.map(loan => '<div class="setup-loan-row">' +
          '<div class="setup-loan-main"><b>' + esc(loan.name) + '</b>' +
            '<span>本金 ' + coin(loan.amount) + ' · 到期第 ' + num(loan.dueDay, 0) + ' 天 · 应还 ' + coin(loan.total) + '</span></div>' +
          (loan.overdue ? '<span class="setup-badge is-warn">已逾期</span>' : '') +
          '<button type="button" class="btn btn-sm" data-act="repay-loan" data-id="' + esc(loan.id) + '">还清</button>' +
        '</div>').join('')
      : emptyHint('没有未还贷款。');
    const offerRows = options.map(o => '<article class="setup-loan-offer' + (o.canTake ? '' : ' is-disabled') + '">' +
      '<header><b>' + esc(o.name) + '</b><span>' + coin(o.amount) + '</span></header>' +
      '<p>期限 ' + num(o.termDays, 0) + ' 天 · 费率 ' + pct(num(o.rate, 0)) + '</p>' +
      '<div class="setup-loan-total"><span>到期应还</span><b>' + coin(o.total) + '</b></div>' +
      '<div class="setup-loan-foot"><span>第 ' + num(o.dueDay, 0) + ' 天到期</span>' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="take-loan" data-offer="' + esc(o.id) + '"' +
          (o.canTake ? '' : ' disabled title="' + esc(o.reason) + '"') + '>借款</button></div>' +
      (o.canTake ? '' : '<p class="setup-reason">' + esc(o.reason) + '</p>') +
    '</article>').join('');
    return '<div class="setup-stack">' +
      '<div class="setup-callout">银行看流水，也看负债。借来的钱能救急，到期要还。</div>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>资金与授信</h3></div>' +
          '<span class="setup-badge">' + (loans.length ? loans.length + ' 笔在贷' : '无贷款') + '</span></header>' +
        '<div class="setup-bank-stats">' +
          '<div class="setup-stat"><span>现金</span><b>' + coin(num(s.cash, 0)) + '</b></div>' +
          '<div class="setup-stat"><span>总负债</span><b class="' + (num(s.debt, 0) > 0 ? 'is-warn' : '') + '">' + coin(num(s.debt, 0)) + '</b></div>' +
          '<div class="setup-stat"><span>授信额度</span><b>' + coin(credit) + '</b></div>' +
          '<div class="setup-stat"><span>已用额度</span><b>' + coin(outstanding) + '</b></div>' +
        '</div>' +
      '</section>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>未还贷款</h3></div></header>' +
        '<div class="setup-loan-list">' + loanRows + '</div>' +
      '</section>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>可借产品</h3></div>' +
          '<span class="hint">到期日结算时自动扣款；不足则逾期计罚</span></header>' +
        '<div class="setup-loan-offers">' + offerRows + '</div>' +
      '</section>' +
    '</div>';
  }

  function renderPlatform(s, f) {
    const cfg = deliveryCfg();
    const flags = s.flags || {};
    const platformOrders = f.platformOrders || { blue: 0, yellow: 0 };
    const roster = (s.staff && s.staff.roster) || [];
    const riders = roster.filter(x => {
      const stations = Array.isArray(x.stations) && x.stations.length ? x.stations : [x.station];
      return stations.includes('rider');
    });
    const cards = PLATFORMS.map(p => {
      const def = s.platforms && s.platforms[p.id] ? s.platforms[p.id] : { enabled: false, rating: 5, riderMode: 'platform' };
      const enabled = !!def.enabled;
      const unlocked = !!flags[p.flag];
      const node = researchNodeDef(p.nodeId);
      const prereqNames = (node && node.prereq ? node.prereq : [])
        .map(id => (researchNodeDef(id) || {}).name || id);
      const lockedReason = '需研发「' + esc(node ? node.name : p.name) + '」' +
        (prereqNames.length ? '（前置：' + esc(prereqNames.join('、')) + '）' : '') +
        ' <button type="button" class="setup-inline-link" data-act="goto-tab" data-tab="research">去研发</button>';
      const rating = num(def.rating, 5);
      const fee = num(cfg[p.feeKey], p.id === 'blue' ? 0.15 : 0.18);
      const orders = num(platformOrders[p.id], 0);
      const mode = def.riderMode === 'self' ? 'self' : 'platform';
      const riderFee = num(cfg.platformRiderFee, 3);
      return '<article class="setup-platform' + (enabled ? ' is-on' : '') + (unlocked ? '' : ' is-locked') + '">' +
        '<header class="setup-platform-head">' +
          '<span class="setup-platform-badge" style="background:' + esc(p.color) + '">' + esc(p.glyph) + '</span>' +
          '<div class="setup-platform-title"><b>' + esc(p.name) + '</b>' +
            '<span>' + (unlocked ? (enabled ? '接单中 · 今日预计 ' + orders + ' 单' : '已解锁 · 未开启') : '未解锁 · 需研发') + '</span></div>' +
          (unlocked
            ? '<button type="button" class="btn btn-sm ' + (enabled ? 'btn-ink' : 'btn-primary') + '"' +
                ' data-act="toggle-platform" data-id="' + p.id + '">' + (enabled ? '关闭接单' : '开启接单') + '</button>'
            : '<button type="button" class="btn btn-sm" disabled>未解锁</button>') +
        '</header>' +
        (unlocked ? '' :
          '<p class="setup-reason">' + lockedReason + '</p>') +
        '<div class="setup-platform-stats">' +
          '<div class="setup-stat"><span>平台评分</span><b>' + stars(rating) + ' ' + rating.toFixed(1) + '</b></div>' +
          '<div class="setup-stat"><span>平台抽成</span><b>' + pct(fee) + '</b></div>' +
          '<div class="setup-stat"><span>平台骑手</span><b>' + coin(riderFee) + '/单</b></div>' +
          '<div class="setup-stat"><span>预计外卖单</span><b>' + orders + ' 单</b></div>' +
        '</div>' +
        (unlocked ? '<div class="setup-rider-mode">' +
          '<span>配送方式</span>' +
          '<button type="button" class="setup-chip' + (mode === 'platform' ? ' is-active' : '') + '" data-act="rider-mode" data-id="' + p.id + '" data-mode="platform">平台骑手 ' + coin(riderFee) + '/单</button>' +
          '<button type="button" class="setup-chip' + (mode === 'self' ? ' is-active' : '') + '" data-act="rider-mode" data-id="' + p.id + '" data-mode="self">自营骑手 · ' + riders.length + ' 人</button>' +
        '</div>' : '') +
      '</article>';
    }).join('');

    const activeMenu = core().activeMenu ? core().activeMenu(s) : [];
    const priceRows = activeMenu.length
      ? activeMenu.map(m => {
        const d = drinkDef(m.drinkId);
        return '<div class="setup-delivery-row"><b>' + esc(d ? d.name : m.drinkId) + '</b>' +
          '<span>堂食 ' + coin(m.price) + ' · 外卖 ' + coin(m.deliveryPrice) + '</span></div>';
      }).join('')
      : emptyHint('还没有在售饮品。');

    return '<div class="setup-stack">' +
      '<div class="setup-callout">平台能多卖几杯，也会抽成。评分低了，单子就少。</div>' +
      '<div class="setup-platforms">' + cards + '</div>' +
      '<section class="setup-card">' +
        '<header class="setup-card-head"><div><h3>外卖菜单价</h3></div>' +
          '<span class="setup-badge">' + activeMenu.length + ' 款在售</span></header>' +
        '<p class="setup-note">外卖按外卖价结算。平台骑手每单另收 ' + coin(num(cfg.platformRiderFee, 3)) + '；自营骑手不按单收费，但要有排到「外送岗」的店员，没人时自动改平台骑手。' +
        '</p>' +
        '<div class="setup-delivery-prices">' + priceRows + '</div>' +
        '<button type="button" class="btn btn-sm" data-act="goto-tab" data-tab="menu">去「菜单定价」调外卖价</button>' +
      '</section>' +
    '</div>';
  }

  // ---------------------------------------------------------------
  // 游戏内对话框（替代 window.confirm / window.prompt）
  // 准备页每 250ms 会重写 root.innerHTML，所以对话框挂在 document.body 上，
  // 放在 root 外面才不会被重渲染冲掉；打开期间不重画，只在确认时读一次输入。
  // ---------------------------------------------------------------
  function ensureDialog() {
    const w = win();
    if (!w || !w.document || !w.document.body) return null;
    if (dialogEl && w.document.body.contains(dialogEl)) return dialogEl;
    const el = w.document.createElement('div');
    el.className = 'mt-dlg-mask';
    el.hidden = true;
    el.addEventListener('click', onDialogClick);
    el.addEventListener('keydown', onDialogKey);
    w.document.body.appendChild(el);
    dialogEl = el;
    return el;
  }

  function openDialog(kind, innerHtml) {
    const el = ensureDialog();
    if (!el) return false;
    dialogKind = kind;
    el.innerHTML = '<div class="mt-dlg" role="dialog" aria-modal="true">' + innerHtml + '</div>';
    el.hidden = false;
    const focusEl = el.querySelector('[data-dlg-focus]');
    if (focusEl && typeof focusEl.focus === 'function') {
      try { focusEl.focus({ preventScroll: true }); } catch (e) { focusEl.focus(); }
    }
    if (focusEl && typeof focusEl.select === 'function' && focusEl.tagName === 'INPUT') {
      try { focusEl.select(); } catch (e) { /* 忽略 */ }
    }
    return true;
  }

  function closeDialog() {
    dialogKind = null;
    if (dialogEl) { dialogEl.hidden = true; dialogEl.innerHTML = ''; }
  }

  function dialogError(message) {
    if (!dialogEl) return;
    const box = dialogEl.querySelector('[data-dlg-error]');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function onDialogClick(e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('[data-dlg-act]');
    if (!btn) {
      if (target === dialogEl) closeDialog();
      return;
    }
    const act = btn.getAttribute('data-dlg-act');
    if (act === 'cancel') { closeDialog(); return; }
    if (act === 'confirm') confirmDialog();
  }

  function onDialogKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(); return; }
    if (e.key !== 'Enter') return;
    const target = e.target;
    if (target && target.getAttribute && target.getAttribute('data-dlg-input') != null) {
      e.preventDefault();
      confirmDialog();
    }
  }

  function confirmDialog() {
    const kind = dialogKind;
    const s = stateNow();
    if (kind === 'rename') {
      const input = dialogEl && dialogEl.querySelector('[data-dlg-input]');
      const next = input ? input.value : '';
      const result = core().setShopName(s, next);
      if (!result || !result.ok) {
        dialogError((result && result.reason) || '改不了这个名字');
        return;
      }
      closeDialog();
      succeeded('招牌换成「' + result.shopName + '」。');
      return;
    }
    if (kind === 'retire') {
      closeDialog();
      doRetire(s);
      return;
    }
    closeDialog();
  }

  function doRenameShop(s) {
    const current = s.shopName || '半糖日常';
    openDialog('rename',
      '<h3 class="mt-dlg-title">改招牌</h3>' +
      '<p class="mt-dlg-text">给这家店起个名字（2–12 个字）。</p>' +
      '<label class="mt-dlg-field"><span>店名</span>' +
        '<input type="text" class="mt-dlg-input" data-dlg-input data-dlg-focus maxlength="12" value="' + esc(current) + '" aria-label="店名"></label>' +
      '<p class="mt-dlg-error" data-dlg-error hidden></p>' +
      '<div class="mt-dlg-actions">' +
        '<button type="button" class="btn btn-sm" data-dlg-act="cancel">取消</button>' +
        '<button type="button" class="btn btn-sm btn-primary" data-dlg-act="confirm">确认</button>' +
      '</div>');
  }

  // 结业：只调 Core.retire（准备阶段才允许），成功后 App 会自动切到结局页。
  function doRetire(s) {
    const C = core();
    if (!s || !C || typeof C.retire !== 'function') { failed('核心未加载，无法结业'); return; }
    let res;
    try { res = C.retire(s); } catch (err) { console.error(err); failed('结业失败：' + (err && err.message ? err.message : err)); return; }
    if (!res || !res.ok) { failed((res && res.reason) || '现在不能结业'); return; }
    succeeded('已结业：第 ' + res.day + ' 天 · 评级 ' + res.grade + '。看完总评仍可继续经营。');
  }

  function askRetire(s) {
    if (!s) return;
    if (s.phase !== 'prep') { failed('只能在准备阶段结业'); return; }
    let grade = '';
    try {
      const C = core();
      if (C && typeof C.gradeScore === 'function') grade = C.gradeScore(s).grade;
    } catch (e) { grade = ''; }
    openDialog('retire',
      '<h3 class="mt-dlg-title">结业结算？</h3>' +
      '<p class="mt-dlg-text">结业后会生成<b>经营总评</b>（评级与分项得分）。<b>结业不是删档</b>：存档保留，看完总评仍可继续经营，天数和今天的备料都不会变。</p>' +
      '<p class="mt-dlg-meta">第 ' + num(s.day, 1) + ' 天' + (grade ? ' · 当前评级 ' + esc(grade) : '') + '</p>' +
      '<div class="mt-dlg-actions">' +
        '<button type="button" class="btn btn-sm" data-dlg-act="cancel" data-dlg-focus>再想想</button>' +
        '<button type="button" class="btn btn-sm btn-primary" data-dlg-act="confirm">确认结业</button>' +
      '</div>');
  }

  // ---------------------------------------------------------------
  // 动作（事件委托入口）
  // ---------------------------------------------------------------
  function runAction(act, ds) {
    const s = stateNow();
    if (!s) return;
    ds = ds || {};
    switch (act) {
      case 'dismiss-flash': flash = null; neutral(); return;
      case 'tab': setTab(ds.tab); return;
      case 'goto-tab': setTab(ds.tab); return;
      case 'open-shop': doOpenShop(s); return;
      case 'rename-shop': doRenameShop(s); return;
      case 'retire': askRetire(s); return;
      case 'prep-batches': doPrepBatches(ds); return;
      case 'start-prep': doStartPrep(s, ds); return;
      case 'collect-prep': doCollectPrep(s, ds); return;
      case 'brand-filter': menuBrand = ds.brand || 'all'; neutral(); return;
      case 'clear-search': menuQuery = ''; neutral(); return;
      case 'menu-price': doMenuPrice(s, ds); return;
      case 'menu-delivery': doMenuDelivery(s, ds); return;
      case 'menu-toggle': doMenuToggle(s, ds); return;
      case 'campaign-channel': campaignChannel = ds.channel || 'all'; neutral(); return;
      case 'pick-campaign': selectedCampaign = selectedCampaign === ds.id ? null : ds.id; neutral(); return;
      case 'add-campaign': doAddCampaign(s, ds); return;
      case 'remove-campaign': doRemoveCampaign(s, ds); return;
      case 'buy-research': doBuyResearch(s, ds); return;
      case 'upgrade-equipment': doUpgradeEquipment(s, ds); return;
      case 'refresh-candidates': doRefreshCandidates(s); return;
      case 'hire-temp': doHireTemp(s, ds); return;
      case 'hire': doHire(s, ds); return;
      case 'assign-staff': doAssignStaff(s, ds); return;
      case 'assign-skill': doAssignStaff(s, ds); return;
      case 'toggle-skill': doToggleSkill(s, ds); return;
      case 'fire-staff': doFireStaff(s, ds); return;
      case 'toggle-platform': doTogglePlatform(s, ds); return;
      case 'rider-mode': doSetRiderMode(s, ds); return;
      case 'take-loan': doTakeLoan(s, ds); return;
      case 'repay-loan': doRepayLoan(s, ds); return;
      case 'relocate': doRelocate(s, ds); return;
      case 'open-branch': doOpenBranch(s, ds); return;
      default: return;
    }
  }

  function doRelocate(s, ds) {
    const result = core().relocateShop(s, ds.id);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '现在不能搬迁'); return; }
    succeeded('搬到「' + (result.location && result.location.name || ds.id) + '」。');
  }

  function doOpenBranch(s, ds) {
    const result = core().openBranch(s, ds.location, ds.manager);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '现在不能开分店'); return; }
    succeeded('「' + (result.branch && result.branch.name || '分店') + '」开业，店长已到岗。');
  }

  function doOpenShop(s) {    if (s && Array.isArray(s.prepTasks) && s.prepTasks.length) {
      failed('还有 ' + s.prepTasks.length + ' 个备料任务在制作，先把它们收取再开门。');
      return;
    }
    const result = core().openShop(s);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '现在还不能开门'); return; }
    const expected = result.forecast ? num(result.forecast.expectedOrders, 0) : num(safeForecast(s).expectedOrders, 0);
    succeeded('开门。今天预计 ' + expected + ' 单。');
  }

  function doPrepBatches(ds) {
    const id = ds.ing;
    if (!id) return;
    const current = clamp(Math.round(num(prepBatches[id], 1)), 1, 3);
    prepBatches[id] = clamp(current + num(ds.dir, 0), 1, 3);
    neutral();
  }

  function doStartPrep(s, ds) {
    const ingId = ds.ing;
    const station = ds.station;
    const batches = clamp(Math.round(num(prepBatches[ingId], 1)), 1, 3);
    const result = core().startPrepTask(s, { station: station, ingredientId: ingId, batches: batches });
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '无法开始备料'); return; }
    succeeded('开始备料：' + ingLabel(ingId) + ' × ' + batches + ' 批');
  }

  function doCollectPrep(s, ds) {
    const taskId = ds.id;
    const result = core().collectPrepTask(s, taskId);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '还不能起锅'); return; }
    const batch = result.batch || {};
    const quality = batch.quality != null ? batch.quality : result.quality;
    succeeded('起锅：' + ingLabel(batch.ingredientId) + ' × ' + num(batch.servings, 0) + ' 份 · 品质 ' + num(quality, 0));
  }

  function doMenuPrice(s, ds) {
    const id = ds.id;
    const entry = menuEntryOf(s, id);
    if (!entry) { failed('菜单中没有这款饮品'); return; }
    const result = core().setPrice(s, id, { price: num(entry.price, 20) + num(ds.dir, 1) });
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '改价失败'); return; }
    const price = result.entry ? result.entry.price : entry.price;
    succeeded(drinkLabel(id) + ' 售价 → ' + coin(price));
  }

  function doMenuDelivery(s, ds) {
    const id = ds.id;
    const entry = menuEntryOf(s, id);
    if (!entry) { failed('菜单中没有这款饮品'); return; }
    const result = core().setPrice(s, id, { deliveryPrice: num(entry.deliveryPrice, num(entry.price, 20) + 2) + num(ds.dir, 1) });
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '改价失败'); return; }
    const price = result.entry ? result.entry.deliveryPrice : entry.deliveryPrice;
    succeeded(drinkLabel(id) + ' 外卖价 → ' + coin(price));
  }

  function doMenuToggle(s, ds) {
    const id = ds.id;
    const entry = menuEntryOf(s, id);
    if (!entry) { failed('菜单中没有这款饮品'); return; }
    const next = !entry.active;
    const result = core().toggleMenuDrink(s, id, next);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '上架状态切换失败'); return; }
    succeeded(drinkLabel(id) + (next ? ' 已上架' : ' 已停售'));
  }

  function doAddCampaign(s, ds) {
    const template = byId(list('CAMPAIGNS'), ds.id);
    if (!template) { failed('活动模板不存在'); return; }
    const result = core().addCampaign(s, { templateId: template.id });
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '签约失败'); return; }
    selectedCampaign = null;
    succeeded('已签约活动：' + (result.campaign ? result.campaign.label : template.name) +
      '（' + coin(num(result.campaign ? result.campaign.cost : template.cost, 0)) + '）');
  }

  function doRemoveCampaign(s, ds) {
    const campaign = (s.campaigns || []).find(c => c.id === ds.id);
    const result = core().removeCampaign(s, ds.id);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '结束活动失败'); return; }
    succeeded('已提前结束：' + (campaign ? campaign.label : '活动'));
  }

  function doBuyResearch(s, ds) {
    const result = core().buyResearch(s, ds.id);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '研发失败'); return; }
    const node = result.node || researchNodeDef(ds.id);
    const unlocked = node ? unlockText(node.unlocks) : '—';
    succeeded('研发完成：' + (node ? node.name : ds.id) + (unlocked !== '—' ? '（解锁 ' + unlocked + '）' : ''));
  }

  function doUpgradeEquipment(s, ds) {
    const result = core().upgradeEquipment(s, ds.id);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '升级失败'); return; }
    const line = equipmentLineDef(ds.id);
    const level = num(s.research && s.research.equipment ? s.research.equipment[ds.id] : 0, 0);
    succeeded('设备升级：' + (line ? line.name : ds.id) + ' → Lv.' + level);
  }

  function doRefreshCandidates(s) {
    const result = core().refreshCandidatesPaid
      ? core().refreshCandidatesPaid(s)
      : (core().refreshCandidates ? { ok: true, candidates: core().refreshCandidates(s), free: true, cost: 0 } : null);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '刷新失败'); return; }
    const count = result.candidates ? result.candidates.length : 0;
    if (!count) { failed('今天没人来了，明天再看'); return; }
    succeeded(result.free ? '来了 ' + count + ' 位候选' : '付 ' + coin(result.cost) + '，来了 ' + count + ' 位候选');
  }

  function doHireTemp(s, ds) {
    const result = core().hireTempStaff(s, ds.role);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '临时招聘失败'); return; }
    succeeded('临时工 ' + result.staff.name + ' 今天到岗，日结扣薪。');
  }

  function doHire(s, ds) {
    const index = Math.round(num(ds.index, -1));
    const candidate = (s.staff && s.staff.candidates ? s.staff.candidates[index] : null);
    if (!candidate) { failed('候选不存在'); return; }
    const result = core().hireStaff(s, index);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '招聘失败'); return; }
    succeeded('已录用：' + candidate.name + '（' + (candidate.roleName || roleLabel(candidate.role)) + '）');
  }

  function doAssignStaff(s, ds) {
    const person = (s.staff && s.staff.roster ? s.staff.roster : []).find(x => x.id === ds.id);
    if (!person) { failed('员工不存在'); return; }
    const station = ds.station || 'none';
    const result = core().assignStaff(s, ds.id, station);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '排班失败'); return; }
    succeeded(person.name + (station === 'none' ? ' 已下排班' : ' 已排到' + stationLabel(station)));
  }

  function doToggleSkill(s, ds) {
    const person = (s.staff && s.staff.roster ? s.staff.roster : []).find(x => x.id === ds.id);
    if (!person) { failed('员工不存在'); return; }
    const station = ds.station;
    const result = core().toggleStaffStation(s, ds.id, station);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '换岗失败'); return; }
    succeeded(person.name + (result.active ? ' 兼' + stationLabel(station) : ' 卸下' + stationLabel(station)));
  }

  function doFireStaff(s, ds) {
    const person = (s.staff && s.staff.roster ? s.staff.roster : []).find(x => x.id === ds.id);
    if (!person) { failed('员工不存在'); return; }
    if (pendingFireId !== ds.id) {
      pendingFireId = ds.id;
      clearTimeout(pendingFireTimer);
      pendingFireTimer = setTimeout(() => {
        pendingFireId = null;
        if (activeTab === 'staff') neutral();
      }, 4000);
      neutral();
      return;
    }
    const result = core().fireStaff(s, ds.id);
    pendingFireId = null;
    clearTimeout(pendingFireTimer);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '解雇失败'); return; }
    succeeded('已解雇：' + person.name);
  }

  function doTogglePlatform(s, ds) {
    const platform = s.platforms && s.platforms[ds.id];
    if (!platform) { failed('平台不存在'); return; }
    const next = !platform.enabled;
    const result = core().setPlatform(s, ds.id, next);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '无法切换平台'); return; }
    const def = PLATFORMS.find(p => p.id === ds.id);
    succeeded((def ? def.name : '外卖平台') + (next ? ' 已开启接单' : ' 已关闭接单'));
  }

  function doSetRiderMode(s, ds) {
    const result = core().setPlatformRiderMode(s, ds.id, ds.mode);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '切换配送方式失败'); return; }
    const def = PLATFORMS.find(p => p.id === ds.id);
    succeeded((def ? def.name : '平台') + (ds.mode === 'self' ? ' 改走自营骑手' : ' 改走平台骑手'));
  }

  function doTakeLoan(s, ds) {
    const result = core().takeBankLoan(s, ds.offer);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '借款失败'); return; }
    succeeded('到账 ' + coin(result.loan.amount) + '，到期应还 ' + coin(result.loan.total) + '。');
  }

  function doRepayLoan(s, ds) {
    const result = core().repayBankLoan(s, ds.id);
    if (!result || !result.ok) { failed(result && result.reason ? result.reason : '还款失败'); return; }
    succeeded('已还清 ' + coin(result.repaid) + '。');
  }

  // ---------------------------------------------------------------
  // 事件绑定（只绑定一次）
  // ---------------------------------------------------------------
  function onClick(e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    const el = target.closest('[data-act]');
    if (!el || !el.getAttribute) return;
    if (el.disabled) return;
    const act = el.getAttribute('data-act');
    if (!act) return;
    e.preventDefault();
    runAction(act, el.dataset || {});
  }

  function onInput(e) {
    const target = e.target;
    if (!target || !target.getAttribute) return;
    if (target.getAttribute('data-fkey') === 'menu-search') {
      menuQuery = target.value;
      if (!composingSearch) neutral();
    }
  }

  function onCompositionStart(e) {
    const target = e.target;
    if (target && target.getAttribute && target.getAttribute('data-fkey') === 'menu-search') composingSearch = true;
  }

  function onCompositionEnd(e) {
    const target = e.target;
    if (target && target.getAttribute && target.getAttribute('data-fkey') === 'menu-search') {
      composingSearch = false;
      menuQuery = target.value;
      neutral();
    }
  }

  function onKeyDown(e) {
    if (e.key !== 'Escape') return;
    if (activeTab === 'menu' && menuQuery) {
      menuQuery = '';
      neutral();
    }
  }

  function onPointerDown() {
    pointerHeld = true;
    pointerDownAt = Date.now();
  }
  function onPointerUp() { pointerHeld = false; }

  function bindPointerGuard() {
    if (pointerBound) return;
    pointerBound = true;
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pointerup', onPointerUp, true);
      window.addEventListener('pointercancel', onPointerUp, true);
      window.addEventListener('blur', onPointerUp, false);
    }
  }

  function init(root) {
    if (!root) return;
    rootEl = root;
    if (root._setupBound) return;
    root._setupBound = true;
    if (root.addEventListener) {
      root.addEventListener('click', onClick);
      root.addEventListener('input', onInput);
      root.addEventListener('keydown', onKeyDown);
      root.addEventListener('compositionstart', onCompositionStart);
      root.addEventListener('compositionend', onCompositionEnd);
      root.addEventListener('pointerdown', onPointerDown, true);
    }
    bindPointerGuard();
  }

  // ---------------------------------------------------------------
  // 导出
  // ---------------------------------------------------------------
  const w = win();
  if (!w) return;
  w.MT = w.MT || {};
  w.MT.UI = w.MT.UI || {};
  w.MT.UI.Setup = {
    init: init,
    render: render,
    _debug: {
      setTab: setTab,
      getTab: function () { return activeTab; },
      getFlash: function () { return flash; },
      getMenuFilter: function () { return { query: menuQuery, brand: menuBrand }; },
      runAction: runAction,
      buildHTML: buildHTML
    }
  };
})();
