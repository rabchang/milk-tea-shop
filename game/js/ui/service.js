/* 半糖日常 2.0 · 营业页 UI（MT.UI.Service）
 * 契约：game/docs/CONTRACT.md §4；权威行为在 game/js/core.js，本文件只读 state 并调用 MT.Core。
 * 约定：
 *   - 模块闭包保存 selectedOrderId / draft / tab / result，250ms 重渲染不会丢掉手工杯草稿。
 *   - 事件在 #service-root 上委托绑定一次（init 或首次 render），不逐次绑定。
 *   - 自己做配方比对只用于 UI 提示，不阻止出杯；评价/库存/时间全部交给 Core。
 */
(function () {
  'use strict';

  const ROOT_ID = 'service-root';
  const DEFAULT_CLOSE_MINUTE = 1200;

  // 订单流水线分组：core 订单状态 -> 中文分组
  const GROUP_DEFS = [
    { id: 'queued', label: '排队', matches: function (o) { return o.status === 'queued'; } },
    { id: 'making', label: '制作中', matches: function (o) { return o.status === 'making' || o.status === 'ready'; } },
    { id: 'packing', label: '打包', matches: function (o) { return o.status === 'packing'; } },
    { id: 'delivering', label: '配送', matches: function (o) { return o.status === 'delivering'; } },
    { id: 'done', label: '完成', matches: function (o) { return o.status === 'done' || o.status === 'lost'; } }
  ];
  const TAB_DEFS = [
    { id: 'all', label: '全部' },
    { id: 'queued', label: '排队' },
    { id: 'making', label: '制作中' },
    { id: 'packing', label: '打包' },
    { id: 'delivering', label: '配送' },
    { id: 'done', label: '完成' }
  ];
  const MAX_PER_GROUP = { queued: 12, making: 8, packing: 8, delivering: 8, done: 6 };
  const STATUS_LABEL = { queued: '排队', making: '制作中', ready: '待出杯', packing: '打包中', delivering: '配送中', done: '完成', lost: '流失' };
  const STATION_LABEL = { none: '未排班', prep: '备料台', maker: '制作台', packer: '打包台', rider: '外送', manager: '管理岗' };
  const STAFF_STATUS_LABEL = { idle: '待命', working: '忙碌', break: '休息' };
  const REASON_LABEL = { tea: '茶底', milk: '奶基', foam: '奶盖', fruit: '水果', toppings: '小料', syrup: '糖浆', size: '杯型', sugar: '糖度', ice: '冰量' };

  // 手工台配方比对项（key / 显示名）
  const CUP_CHECKS = [
    { key: 'tea', label: '茶底' },
    { key: 'milk', label: '奶基' },
    { key: 'foam', label: '奶盖' },
    { key: 'fruit', label: '水果' },
    { key: 'toppings', label: '小料', list: true },
    { key: 'syrup', label: '糖浆', list: true },
    { key: 'size', label: '杯型' },
    { key: 'sugar', label: '糖度' },
    { key: 'ice', label: '冰量' }
  ];

  // 手工台分类选料（category 对应 Data.INGREDIENTS.category）
  const ING_GROUPS = [
    { part: 'tea', label: '茶底', category: 'tea', max: 1 },
    { part: 'milk', label: '奶基', category: 'milk', max: 1 },
    { part: 'foam', label: '奶盖', category: 'foam', max: 1 },
    { part: 'fruit', label: '水果', category: 'fruit', max: 1 },
    { part: 'toppings', label: '小料', category: 'topping', max: 2 },
    { part: 'syrup', label: '糖浆', category: 'syrup', max: 2 }
  ];

  // ---------------------------------------------------------------
  // 模块状态（闭包；250ms render 不得清空）
  // ---------------------------------------------------------------
  let root = null;
  let lastState = null;
  let lastHtml = '';
  let pointerDown = false;
  const ui = {
    selectedOrderId: null,   // 手工台正在做的订单
    draftOrderId: null,      // 草稿属于哪个订单
    draft: null,             // 手工杯草稿
    tab: 'all',              // 流水线筛选
    result: null             // 上一次出杯结果卡
  };

  // ---------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clampNum(n, min, max) {
    n = Number(n);
    if (!isFinite(n)) n = min;
    return Math.max(min, Math.min(max, n));
  }
  function asArr(v) { return v == null ? [] : Array.isArray(v) ? v.slice() : [v]; }
  function arrEq(a, b) {
    const x = asArr(a).filter(Boolean).slice().sort();
    const y = asArr(b).filter(Boolean).slice().sort();
    return x.length === y.length && x.every(function (v, i) { return v === y[i]; });
  }
  function data() { return (window.MT && window.MT.Data) || {}; }
  function core() { return (window.MT && window.MT.Core) || null; }
  function app() { return (window.MT && window.MT.App) || null; }
  function art() { return window.MTArt || null; }
  function shell() { return (window.MT && window.MT.UI && window.MT.UI.Shell) || null; }

  let metaCache = null;
  function meta() {
    if (metaCache) return metaCache;
    const D = data();
    const LABELS = D.LABELS || {};
    metaCache = {
      ings: {},
      ingsList: D.INGREDIENTS || [],
      drinks: {},
      drinksList: D.DRINKS || [],
      roles: {},
      labels: LABELS,
      sugar: Object.keys(LABELS.SUGAR || { 0: '0 糖', 3: '三分糖', 5: '五分糖', 7: '七分糖', 10: '全糖' }).map(Number).filter(function (n) { return isFinite(n); }).sort(function (a, b) { return a - b; }),
      ice: Object.keys(LABELS.ICE || { none: '去冰', less: '少冰', normal: '正常冰', more: '多冰' }),
      size: Object.keys(LABELS.SIZE || { '中杯': '中杯', '大杯': '大杯' })
    };
    (metaCache.ingsList || []).forEach(function (i) { metaCache.ings[i.id] = i; });
    (metaCache.drinksList || []).forEach(function (d) { metaCache.drinks[d.id] = d; });
    ((D.STAFF_ROLES) || []).forEach(function (r) { metaCache.roles[r.id] = r; });
    return metaCache;
  }

  function fmtMoney(n) {
    const s = shell();
    if (s && typeof s.fmtMoney === 'function') return s.fmtMoney(n);
    n = Number(n) || 0;
    return (n < 0 ? '−' : '') + '¥' + Math.abs(Math.round(n)).toLocaleString('zh-CN');
  }
  function timeText(minute) {
    const s = shell();
    if (s && typeof s.timeText === 'function') return s.timeText(minute);
    const m = Math.max(0, Math.floor(minute || 0));
    return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  function starsForRating(rating) {
    const full = clampNum(Math.round(Number(rating) || 0), 0, 5);
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }
  function starsForRep(rep) {
    const C = core();
    const full = C && typeof C.starsForRep === 'function' ? C.starsForRep(rep) : clampNum(Math.round((Number(rep) || 0) / 20), 0, 5);
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }
  function drinkName(id) {
    const d = meta().drinks[id];
    return d ? d.name : (id || '饮品');
  }
  function ingredientName(id) {
    const i = meta().ings[id];
    return i ? i.name : (id || '');
  }
  function roleName(id) {
    const r = meta().roles[id];
    return r ? r.name : (id || '');
  }
  function closeMinute() {
    const D = data();
    const fromBalance = D.BALANCE && Number(D.BALANCE.closeMinute);
    if (isFinite(fromBalance) && fromBalance > 0) return fromBalance;
    const C = core();
    if (C && C._debug && isFinite(C._debug.CLOSE_MIN)) return C._debug.CLOSE_MIN;
    return DEFAULT_CLOSE_MINUTE;
  }

  function toast(message) {
    if (!message) return;
    const a = app();
    if (a && typeof a.toast === 'function') { a.toast(message); return; }
    const s = shell();
    if (s && typeof s.toast === 'function') { s.toast(message); return; }
    console.log('[UI] ' + message);
  }
  function refreshSelf() {
    const a = app();
    if (a && typeof a.refresh === 'function') { a.refresh(); return; }
    if (lastState && root) render(lastState, root);
  }
  function scrollWorkTop() {
    const body = root && root.closest ? root.closest('.work-body') : null;
    if (body) body.scrollTop = 0;
  }
  function afterChange(message) {
    if (message) toast(message);
    const a = app();
    if (a) {
      if (typeof a.save === 'function') a.save();
      if (typeof a.refresh === 'function') a.refresh();
    } else {
      refreshSelf();
    }
  }
  function stateNow() {
    return lastState || (app() && typeof app().getState === 'function' ? app().getState() : null);
  }
  // 对 Core 的只读查询做防御：旧存档 / 局部状态缺少字段时不要让整页渲染崩掉。
  function safe(fn, fallback) {
    try { return fn(); } catch (err) { console.warn('[service] core query failed', err); return fallback; }
  }

  // ---------------------------------------------------------------
  // 杯（cup）工具
  // ---------------------------------------------------------------
  function blankDraft() {
    // 核心原料不预填；只预填杯型 / 糖度 / 冰量这三种基础选择。
    return {
      size: '大杯', sugar: 7, ice: 'less',
      tea: null, milk: null, foam: null, fruit: null,
      toppings: [], syrup: [], extraTopping: null
    };
  }
  function draftArtCup(draft) {
    return {
      size: draft.size,
      tea: draft.tea,
      milk: draft.milk,
      fruit: draft.fruit,
      foam: draft.foam,
      topping: draft.toppings.indexOf('boba') >= 0 ? 'boba' : (draft.toppings[0] || null),
      toppings: draft.toppings.slice()
    };
  }
  function valueText(key, value) {
    const L = meta().labels || {};
    if (key === 'size') return (L.SIZE && L.SIZE[value]) || value || '—';
    if (key === 'sugar') return (L.SUGAR && L.SUGAR[value]) || String(value == null ? '—' : value);
    if (key === 'ice') return (L.ICE && L.ICE[value]) || value || '—';
    if (key === 'toppings' || key === 'syrup') {
      const arr = asArr(value).filter(Boolean);
      return arr.length ? arr.map(ingredientName).join(' + ') : '无';
    }
    return value ? ingredientName(value) : '无';
  }
  function cupSummary(cup) {
    if (!cup) return '';
    const bits = [valueText('size', cup.size), valueText('sugar', cup.sugar), valueText('ice', cup.ice)];
    ['tea', 'milk', 'foam', 'fruit'].forEach(function (k) {
      if (cup[k]) bits.push(ingredientName(cup[k]));
    });
    asArr(cup.toppings).forEach(function (id) { bits.push(ingredientName(id)); });
    asArr(cup.syrup).forEach(function (id) { bits.push(ingredientName(id)); });
    return bits.join(' · ');
  }
  function checkCup(draft, target) {
    const rows = [];
    CUP_CHECKS.forEach(function (def) {
      const k = def.key;
      const t = target ? target[k] : null;
      const d = draft ? draft[k] : null;
      let ok;
      if (k === 'toppings' || k === 'syrup') ok = arrEq(t, d);
      else if (k === 'sugar') ok = Number(t) === Number(d) && d != null;
      else ok = (t || null) === (d || null);
      const draftEmpty = (k === 'toppings' || k === 'syrup') ? asArr(d).filter(Boolean).length === 0 : (d == null || d === '');
      rows.push({ key: k, label: def.label, ok: ok, empty: draftEmpty, targetText: valueText(k, t), draftText: valueText(k, d) });
    });
    const mismatches = rows.filter(function (r) { return !r.ok && !r.empty; });
    const missing = rows.filter(function (r) { return !r.ok && r.empty; });
    return { rows: rows, mismatches: mismatches, missing: missing, match: rows.every(function (r) { return r.ok; }) };
  }
  function missingStock(state, cup) {
    const C = core();
    if (!C || typeof C.availableServings !== 'function') return [];
    const ids = [];
    [cup.tea, cup.milk, cup.foam, cup.fruit].forEach(function (id) { if (id) ids.push(id); });
    asArr(cup.toppings).forEach(function (id) { if (id) ids.push(id); });
    asArr(cup.syrup).forEach(function (id) { if (id) ids.push(id); });
    const seen = {};
    return ids.filter(function (id) {
      if (seen[id]) return false;
      seen[id] = true;
      const def = meta().ings[id];
      if (!def || def.pantry) return false;
      return safe(function () { return Number(C.availableServings(state, id)); }, 0) < 1;
    }).map(ingredientName);
  }

  // ---------------------------------------------------------------
  // 订单 / 员工查询
  // ---------------------------------------------------------------
  function ordersOf(state) { return (state && state.orders) || []; }
  function orderById(state, id) { return ordersOf(state).find(function (o) { return o.id === id; }) || null; }
  function staffById(state, id) {
    return (((state && state.staff && state.staff.roster) || []).find(function (s) { return s.id === id; })) || null;
  }
  function staffName(state, id) {
    const s = staffById(state, id);
    return s ? s.name : '';
  }
  function manualEligible(order) {
    if (!order) return false;
    if (!(order.status === 'queued' || order.status === 'ready')) return false;
    if (order.staffId) return false;
    return true;
  }
  function activeWalkinCount(state) {
    return ordersOf(state).filter(function (o) { return o.type !== 'delivery' && (o.status === 'queued' || o.status === 'making'); }).length;
  }
  function activeDeliveryCount(state) {
    return ordersOf(state).filter(function (o) { return o.type === 'delivery' && o.status !== 'done' && o.status !== 'lost'; }).length;
  }
  function groupOrders(state) {
    const all = ordersOf(state).slice();
    const out = {};
    GROUP_DEFS.forEach(function (def) {
      const list = all.filter(def.matches);
      if (def.id === 'queued') {
        list.sort(function (a, b) {
          const nowMin = state.clock ? state.clock.minute : 0;
          const ua = a.type === 'delivery' && a.deadline ? a.deadline - nowMin : Number(a.patience);
          const ub = b.type === 'delivery' && b.deadline ? b.deadline - nowMin : Number(b.patience);
          return ua - ub;
        });
      } else if (def.id === 'done') {
        list.sort(function (a, b) { return (b.reviewAt || b.createdAt || 0) - (a.reviewAt || a.createdAt || 0); });
      } else {
        list.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      }
      out[def.id] = list;
    });
    return out;
  }
  function typeLabel(order) {
    if (order.type === 'delivery') {
      if (order.platform === 'blue') return '外卖 · 小蓝';
      if (order.platform === 'yellow') return '外卖 · 小黄';
      return '外卖';
    }
    return order.groupbuy ? '团购' : '堂食';
  }
  function lostReason(order) {
    if (order.lostReason === 'closed') return '打烊未完成';
    if (order.lostReason === 'late') return '外卖超时';
    return '等太久离开';
  }

  // ---------------------------------------------------------------
  // 顶栏
  // ---------------------------------------------------------------
  function statusBarHtml(state) {
    const C = core();
    const minute = state.clock ? state.clock.minute : 0;
    const paused = !!(state.clock && state.clock.paused);
    const fx = C && typeof C.forecast === 'function'
      ? safe(function () { return C.forecast(state); }, null)
      : null;
    const remain = Math.max(0, Math.round(closeMinute() - minute));
    const remainText = remain >= 60
      ? Math.floor(remain / 60) + ' 小时' + (remain % 60 ? ' ' + (remain % 60) + ' 分' : '')
      : remain + ' 分钟';
    const stats = state.stats || {};
    return '<div class="svc-top">' +
      '<div class="svc-chips">' +
        '<span class="chip svc-clock" title="营业时钟">' + esc(timeText(minute)) + '</span>' +
        '<span class="chip">现金 <b>' + esc(fmtMoney(state.cash)) + '</b></span>' +
        '<span class="chip">堂食 <b>' + activeWalkinCount(state) + '</b></span>' +
        '<span class="chip">外卖 <b>' + activeDeliveryCount(state) + '</b></span>' +
        (fx ? '<span class="chip" title="今日预计进店客流">客流 <b>' + esc(fx.walkins) + '</b></span>' : '') +
        '<span class="chip svc-close-chip" title="距离自动打烊">距打烊 ' + esc(remainText) + '</span>' +
        '<span class="chip">已出杯 <b>' + esc(stats.served || 0) + '</b></span>' +
        (stats.lost ? '<span class="chip svc-warn-chip">流失 <b>' + esc(stats.lost) + '</b></span>' : '') +
      '</div>' +
      '<div class="svc-top-actions">' +
        (paused
          ? '<span class="chip svc-paused-chip">已暂停</span><button class="btn btn-sm btn-primary" type="button" data-act="resume" data-focus="resume">继续营业</button>'
          : '<button class="btn btn-sm" type="button" data-act="pause" data-focus="pause">暂停一下</button>') +
      '</div>' +
    '</div>' +
    (paused ? '<div class="svc-paused-banner">已暂停：顾客耐心、制作倒计时与外卖时限都已冻结。点「继续营业」或页面顶部的暂停按钮恢复。</div>' : '');
  }

  // ---------------------------------------------------------------
  // 出杯结果卡
  // ---------------------------------------------------------------
  function resultHtml(state) {
    const r = ui.result;
    if (!r) return '';
    const review = r.review || null;
    const avatar = r.customer && art() && typeof art().avatar === 'function' ? art().avatar(r.customer.avatar) : '';
    const name = r.customer ? (r.customer.name || '顾客') : '顾客';
    const ratingText = review ? (Number(review.rating) >= 4.5 ? '完美出杯' : Number(review.rating) >= 3.5 ? '好评出杯' : Number(review.rating) >= 2.5 ? '一般出杯' : '不太满意') : '';
    const reasons = review && review.reasons && review.reasons.length
      ? '<p class="result-note">不符项：' + review.reasons.map(function (k) { return REASON_LABEL[k] || k; }).join('、') + '</p>'
      : '';
    const rewards = [];
    if (r.pendingDelivery) {
      rewards.push('<span>已出杯</span><span>等待打包</span>');
    } else if (review) {
      rewards.push('<span>+' + esc(fmtMoney(r.price)) + '</span>');
      if (Number(review.tips) > 0) rewards.push('<span>小费 +' + esc(fmtMoney(review.tips)) + '</span>');
      if (review.score != null) rewards.push('<span>评分 ' + esc(review.score) + ' / 100</span>');
    }
    const title = r.pendingDelivery ? '外卖已出杯' : (ratingText || '出杯完成');
    const score = r.pendingDelivery ? '→' : (review ? Number(review.rating || 0).toFixed(1) : '✓');
    const copy = r.pendingDelivery
      ? '这一单会自动打包，交给骑手或平台骑手配送；超时和配方错误都会影响平台评分。'
      : (review ? review.text : '这杯已经交给顾客。');
    return '<section class="result-card svc-result-card">' +
      '<div class="result-avatar">' + avatar + '</div>' +
      '<p class="result-tier">' + (r.pendingDelivery ? 'DELIVERY · ' + esc(r.drinkName) : 'SERVED · ' + esc(name)) + '</p>' +
      '<h2>' + esc(title) + '</h2>' +
      '<div class="result-score">' + esc(score) + '<small>' + (r.pendingDelivery ? '' : ' 星') + '</small></div>' +
      '<p class="result-copy">“' + esc(copy) + '”</p>' +
      '<div class="result-rewards">' + rewards.join('') + '</div>' +
      reasons +
      '<button class="btn btn-sm" type="button" data-act="dismiss-result" data-focus="dismiss-result">继续接单 →</button>' +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 流水线
  // ---------------------------------------------------------------
  function ordersHtml(state) {
    const groups = groupOrders(state);
    const counts = { all: ordersOf(state).length };
    GROUP_DEFS.forEach(function (d) { counts[d.id] = groups[d.id].length; });
    const tabs = TAB_DEFS.map(function (t) {
      const n = counts[t.id] || 0;
      const active = ui.tab === t.id;
      return '<button class="svc-tab' + (active ? ' is-active' : '') + '" type="button" data-act="tab" data-tab="' + t.id + '" data-focus="tab-' + t.id + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        esc(t.label) + (n ? ' <b>' + n + '</b>' : '') + '</button>';
    }).join('');

    let visible = GROUP_DEFS;
    if (ui.tab !== 'all') visible = GROUP_DEFS.filter(function (d) { return d.id === ui.tab; });
    else visible = GROUP_DEFS.filter(function (d) { return groups[d.id].length > 0; });

    let body = '';
    if (!ordersOf(state).length) {
      body = '<div class="empty-hint">还没有订单。顾客会按营业节奏陆续进店；也可以先让员工把原料准备好。</div>';
    } else if (!visible.length) {
      body = '<div class="empty-hint">这个阶段还没有订单，看看其他分组吧。</div>';
    } else {
      body = visible.map(function (def) {
        const list = groups[def.id];
        const max = MAX_PER_GROUP[def.id] || 8;
        const shown = list.slice(0, max);
        const rest = list.length - shown.length;
        return '<div class="svc-group">' +
          '<div class="svc-group-head"><span class="svc-group-title">' + esc(def.label) + ' <b>' + list.length + '</b></span>' +
          (def.id === 'done' ? '<span class="hint">最近完成的订单</span>' : '') + '</div>' +
          (list.length
            ? '<div class="svc-orders">' + shown.map(function (o) { return orderCardHtml(state, o); }).join('') + '</div>' +
              (rest > 0 ? '<p class="svc-more">还有 ' + rest + ' 单未显示</p>' : '')
            : '<div class="empty-hint">暂无' + esc(def.label) + '订单。</div>') +
        '</div>';
      }).join('');
    }
    return '<section class="card svc-card">' +
      '<div class="card-head"><div><span class="label">订单流水线</span></div><span class="hint">点排队订单可以亲手制作</span></div>' +
      '<div class="svc-tabs" role="group" aria-label="订单筛选">' + tabs + '</div>' +
      body +
    '</section>';
  }

  function patienceBarHtml(order) {
    const max = Math.max(1, Number(order.patienceMax) || 1);
    const pct = clampNum((Number(order.patience) || 0) / max * 100, 0, 100);
    const cls = pct <= 25 ? ' is-low' : pct <= 50 ? ' is-mid' : '';
    return '<span class="patience-mini svc-patience' + cls + '" aria-label="顾客耐心"><i style="width:' + pct.toFixed(1) + '%"></i></span>' +
      '<span class="svc-timer-text">耐心 ' + Math.max(0, Math.ceil(Number(order.patience) || 0)) + 's</span>';
  }
  function deadlineHtml(state, order) {
    const minute = state.clock ? state.clock.minute : 0;
    const left = Math.round((Number(order.deadline) || 0) - minute);
    const low = order.late || left <= 15;
    return '<span class="ticket-timer' + (low ? ' is-low' : '') + '">' + (order.late ? '已超时' : '剩 ' + Math.max(0, left) + ' 分钟') + '</span>' +
      (order.riderName ? '<span class="svc-rider">骑手 · ' + esc(order.riderName) + '</span>' : '');
  }
  function progressHtml(state, order) {
    if (order.status === 'making') {
      const left = Math.max(0, Number(order.makeRemaining) || 0);
      const who = order.staffId ? staffName(state, order.staffId) : '';
      return '<span class="svc-running">' + (who ? esc(who) + ' 制作中' : '制作中') + ' · 约 ' + left.toFixed(1) + 's</span>';
    }
    if (order.status === 'packing') {
      return '<span class="svc-running">打包中 · 约 ' + Math.max(0, Number(order.packRemaining) || 0).toFixed(1) + 's</span>';
    }
    if (order.status === 'delivering') {
      return '<span class="svc-running">' + (order.riderName ? esc(order.riderName) : '骑手') + ' 配送中 · 约 ' + Math.max(0, Number(order.deliveryRemaining) || 0).toFixed(1) + 's</span>';
    }
    return '';
  }
  function orderCardHtml(state, order) {
    const minute = state.clock ? state.clock.minute : 0;
    const drink = drinkName(order.drinkId);
    const customer = order.customer || {};
    const vip = customer.vip ? '<span class="vip-badge">VIP</span>' : '';
    const badges = ['<span class="svc-badge is-type">' + esc(typeLabel(order)) + '</span>'];
    if (order.status === 'done') {
      const rv = order.review;
      badges.push('<span class="svc-badge is-done">' + (order.madeBy === 'staff' ? '员工出杯' : order.madeBy === 'player' ? '你亲手出杯' : '已完成') + '</span>');
      if (rv) badges.push('<span class="svc-badge is-rating">' + esc(starsForRating(rv.rating)) + ' ' + Number(rv.rating || 0).toFixed(1) + '</span>');
    } else if (order.status === 'lost') {
      badges.push('<span class="svc-badge is-lost">流失 · ' + esc(lostReason(order)) + '</span>');
    } else {
      badges.push('<span class="svc-badge is-status">' + esc(STATUS_LABEL[order.status] || order.status) + '</span>');
    }
    if (order.late && order.status !== 'done' && order.status !== 'lost') badges.push('<span class="svc-badge is-warn">超时</span>');
    if (order.errors && order.errors.length) badges.push('<span class="svc-badge is-warn">' + esc(order.errors.join('、')) + '</span>');

    let foot = '';
    if (manualEligible(order)) {
      foot = '<button class="btn btn-sm btn-primary svc-make-btn" type="button" data-act="order" data-order-id="' + esc(order.id) + '" data-focus="order-' + esc(order.id) + '">亲手制作</button>';
    } else if (order.status === 'queued' || order.status === 'making') {
      foot = progressHtml(state, order) || '<span class="svc-running">等待员工接单</span>';
    } else if (order.status === 'packing' || order.status === 'delivering') {
      foot = progressHtml(state, order);
    } else if (order.status === 'done') {
      const rv = order.review;
      foot = rv ? '<span class="svc-review">“' + esc(rv.text) + '”</span>' : '';
    } else if (order.status === 'lost') {
      foot = '<span class="svc-review">顾客没能拿到这杯。</span>';
    }

    const timer = order.type === 'walkin'
      ? '<div class="svc-timer-row">' + patienceBarHtml(order) + '</div>'
      : '<div class="svc-timer-row">' + deadlineHtml(state, order) + '</div>';
    return '<article class="ticket svc-order' + (order.status === 'lost' ? ' is-lost' : '') + '">' +
      '<div class="ticket-top">' +
        '<div class="svc-order-main">' +
          '<div class="ticket-name"><h2>' + esc(drink) + '</h2>' + vip + '</div>' +
          '<div class="ticket-sub">' + esc(customer.name || '顾客') + ' · 单号 ' + esc(order.id) + '</div>' +
        '</div>' +
        '<div class="ticket-price"><b>' + esc(fmtMoney(order.price)) + '</b><span>' + esc(order.createdAt != null ? timeText(order.createdAt) : '') + ' 下单</span></div>' +
      '</div>' +
      '<div class="svc-order-badges">' + badges.join('') + '</div>' +
      timer +
      '<div class="recipe-line svc-order-recipe">' + esc(cupSummary(order.targetCup)) + '</div>' +
      (foot ? '<div class="svc-order-foot">' + foot + '</div>' : '') +
    '</article>';
  }

  // ---------------------------------------------------------------
  // 手工制作台
  // ---------------------------------------------------------------
  function targetChipsHtml(target) {
    if (!target) return '';
    const L = meta().labels || {};
    const chips = [
      '杯型 <b>' + esc(valueText('size', target.size)) + '</b>',
      '<b>' + esc(valueText('sugar', target.sugar)) + '</b>',
      '<b>' + esc(valueText('ice', target.ice)) + '</b>'
    ];
    ['tea', 'milk', 'foam', 'fruit'].forEach(function (k) {
      if (target[k]) chips.push((L.CATEGORY && L.CATEGORY[k] ? L.CATEGORY[k] : k) + ' <b>' + esc(ingredientName(target[k])) + '</b>');
    });
    asArr(target.toppings).forEach(function (id) { chips.push('小料 <b>' + esc(ingredientName(id)) + '</b>'); });
    asArr(target.syrup).forEach(function (id) { chips.push('糖浆 <b>' + esc(ingredientName(id)) + '</b>'); });
    return chips.map(function (c) { return '<span class="req-chip">' + c + '</span>'; }).join('');
  }

  function optionButton(part, value, label, opts) {
    opts = opts || {};
    const active = !!opts.active;
    const dot = opts.color ? '<i class="dot" style="background:' + esc(opts.color) + '"></i>' : '';
    const stock = opts.stockText ? '<span class="stock">' + esc(opts.stockText) + '</span>' : '';
    return '<button class="opt-btn' + (active ? ' is-active' : '') + '" type="button" data-act="pick" data-part="' + esc(part) + '" data-value="' + esc(value) + '"' +
      ' aria-pressed="' + (active ? 'true' : 'false') + '"' + (opts.disabled ? ' disabled' : '') +
      ' data-focus="pick-' + esc(part) + '-' + esc(value) + '">' + dot + esc(label) + stock + '</button>';
  }

  function ingredientGroupHtml(state, group) {
    const C = core();
    const draft = ui.draft;
    const selected = group.part === 'toppings' || group.part === 'syrup' ? asArr(draft[group.part]) : null;
    const list = meta().ingsList.filter(function (i) {
      return i.category === group.category && (state.research.ingredients || []).indexOf(i.id) >= 0;
    });
    if (!list.length) return '<div class="group-row"><span class="group-label">' + esc(group.label) + '</span><div class="opt-row"><span class="hint">还没有解锁这种原料</span></div></div>';
    const buttons = list.map(function (i) {
      const active = selected ? selected.indexOf(i.id) >= 0 : draft[group.part] === i.id;
      const stock = safe(function () {
        return C && typeof C.availableServings === 'function' ? Number(C.availableServings(state, i.id)) : 0;
      }, 0);
      const out = !i.pantry && stock < 1;
      const full = !!selected && selected.length >= group.max && !active;
      const disabled = out ? !active : full;
      let stockText = '';
      if (!i.pantry) stockText = out ? '缺货' : String(stock);
      else if (group.part === 'milk' || group.part === 'syrup') stockText = '常备';
      return optionButton(group.part, i.id, i.name, {
        active: active, disabled: disabled, color: i.color, stockText: stockText
      });
    }).join('');
    const hint = group.max > 1 ? '<span class="svc-group-hint">最多 ' + group.max + ' 种</span>' : '';
    return '<div class="group-row"><span class="group-label">' + esc(group.label) + hint + '</span><div class="opt-row">' + buttons + '</div></div>';
  }

  function plainGroupHtml(part, label, values, valueLabel, activeValue) {
    const buttons = values.map(function (v) {
      return optionButton(part, v, valueLabel(v), { active: String(activeValue) === String(v) });
    }).join('');
    return '<div class="group-row"><span class="group-label">' + esc(label) + '</span><div class="opt-row">' + buttons + '</div></div>';
  }

  function manualHtml(state) {
    const order = orderById(state, ui.selectedOrderId);
    if (!order) return '';
    const draft = ui.draft || (ui.draft = blankDraft());
    const target = order.targetCup || {};
    const check = checkCup(draft, target);
    const stockMissing = missingStock(state, target);
    const cup = art() && typeof art().cup === 'function'
      ? art().cup(draftArtCup(draft), 120)
      : '<div class="cup-placeholder">杯子<br>预览</div>';
    const avatar = order.customer && art() && typeof art().avatar === 'function' ? art().avatar(order.customer.avatar) : '';
    const timer = order.type === 'walkin'
      ? '<div class="svc-timer-row">' + patienceBarHtml(order) + '</div>'
      : '<div class="svc-timer-row">' + deadlineHtml(state, order) + '</div>';

    const rows = check.rows.map(function (r) {
      const cls = r.empty && !r.ok ? '' : r.ok ? 'is-ok' : 'is-bad';
      const mark = r.empty && !r.ok ? '' : r.ok ? '✓ ' : '× ';
      return '<div class="check-row ' + cls + '"><span>' + esc(r.label) + '</span><b>' + esc(mark + r.draftText) + '</b>' +
        '<i class="check-target">目标 ' + esc(r.targetText) + '</i></div>';
    }).join('');

    let guide;
    if (check.match) {
      guide = '<b>配方吻合</b><span>可以出杯了。杯型、糖度、冰量也和小票一致。</span>';
    } else if (check.mismatches.length) {
      guide = '<b>配方不符</b><span>与订单不一致：' + check.mismatches.map(function (r) { return r.label; }).join('、') + '。仍可出杯，只是评价会低一些。</span>';
    } else {
      guide = '<b>还没选完</b><span>照着上方小票，把茶底 / 奶基 / 奶盖 / 水果 / 小料 / 糖浆一类类选进去。</span>';
    }
    const missingNote = stockMissing.length
      ? '<div class="svc-missing-stock">缺货：' + esc(stockMissing.join('、')) + '。这一杯可能出不了，先去准备页补做原料。</div>'
      : '';

    return '<section class="card svc-card svc-manual">' +
      '<div class="card-head"><div><span class="label">手工制作台</span></div>' +
        '<button class="btn btn-sm" type="button" data-act="back" data-focus="back">← 返回流水线</button></div>' +
      '<div class="ticket svc-ticket">' +
        '<div class="ticket-top">' +
          '<div class="ui-row svc-ticket-who">' +
            '<div class="cust-avatar svc-mini-avatar">' + avatar + '</div>' +
            '<div>' +
              '<div class="ticket-name"><h2>' + esc(drinkName(order.drinkId)) + '</h2>' + (order.customer && order.customer.vip ? '<span class="vip-badge">VIP</span>' : '') + '</div>' +
              '<div class="ticket-sub">' + esc(order.customer && order.customer.name || '顾客') + ' · ' + esc(typeLabel(order)) + ' · 单号 ' + esc(order.id) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="ticket-price"><b>' + esc(fmtMoney(order.price)) + '</b><span>出杯收入</span></div>' +
        '</div>' +
        '<div class="ticket-recipe">' + targetChipsHtml(target) + '</div>' +
        timer +
      '</div>' +
      '<div class="svc-manual-actions svc-manual-actions-top">' +
        '<button class="btn btn-sm" type="button" data-act="discard" data-focus="discard-top">倒掉重做</button>' +
        '<button class="btn btn-primary" type="button" data-act="serve" data-focus="serve-top">出杯 →</button>' +
      '</div>' +
      '<div class="station">' +
        '<div class="station-top">' +
          '<div class="cup-build svc-cup-build">' + cup + '</div>' +
          '<div class="checklist svc-checklist">' + rows + '</div>' +
        '</div>' +
        '<div class="station-groups">' +
          ingredientGroupHtml(state, ING_GROUPS[0]) +
          ingredientGroupHtml(state, ING_GROUPS[1]) +
          ingredientGroupHtml(state, ING_GROUPS[2]) +
          ingredientGroupHtml(state, ING_GROUPS[3]) +
          ingredientGroupHtml(state, ING_GROUPS[4]) +
          ingredientGroupHtml(state, ING_GROUPS[5]) +
          plainGroupHtml('size', '杯型', meta().size, function (v) { return (meta().labels.SIZE || {})[v] || v; }, draft.size) +
          plainGroupHtml('sugar', '糖度', meta().sugar, function (v) { return (meta().labels.SUGAR || {})[v] || String(v); }, draft.sugar) +
          plainGroupHtml('ice', '冰量', meta().ice, function (v) { return (meta().labels.ICE || {})[v] || v; }, draft.ice) +
        '</div>' +
        '<div class="station-note"><div class="station-guide">' + guide +
          '<em>小票是顾客要求；出杯不阻止错误配方。倒掉会记录废料并消耗已选原料。</em></div></div>' +
        missingNote +
        '<div class="svc-manual-actions">' +
          '<button class="btn btn-sm" type="button" data-act="discard" data-focus="discard">倒掉重做</button>' +
          '<button class="btn btn-primary" type="button" data-act="serve" data-focus="serve">出杯 →</button>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 外卖板
  // ---------------------------------------------------------------
  function deliveryRowHtml(state, order) {
    const minute = state.clock ? state.clock.minute : 0;
    const left = order.deadline ? Math.round(order.deadline - minute) : null;
    const status = STATUS_LABEL[order.status] || order.status;
    const rider = order.riderName || (order.riderId === 'platform' ? '平台骑手' : '待分配骑手');
    return '<div class="svc-delivery' + (order.late ? ' is-late' : '') + '">' +
      '<span class="svc-delivery-name">' + esc(drinkName(order.drinkId)) + '</span>' +
      '<span class="svc-delivery-meta">' + esc(order.platform === 'blue' ? '小蓝' : order.platform === 'yellow' ? '小黄' : '外卖') + ' · ' + esc(status) + ' · ' + esc(rider) + '</span>' +
      (left != null ? '<span class="svc-delivery-time' + (order.late ? ' is-low' : '') + '">' + (order.late ? '已超时' : '剩 ' + Math.max(0, left) + ' 分') + '</span>' : '') +
      '</div>';
  }

  function deliveryBoardHtml(state) {
    const platforms = state.platforms || {};
    const platformCards = ['blue', 'yellow'].map(function (id) {
      const p = platforms[id];
      if (!p) return '';
      const active = ordersOf(state).filter(function (o) { return o.type === 'delivery' && o.platform === id && o.status !== 'done' && o.status !== 'lost'; }).length;
      return '<div class="svc-platform' + (p.enabled ? ' is-on' : '') + '">' +
        '<div class="ui-spread"><b>' + (id === 'blue' ? '小蓝外卖' : '小黄外卖') + '</b>' +
          '<span class="chip">' + (p.enabled ? '已开启' : '未开启') + '</span></div>' +
        '<div class="ui-row svc-platform-rating"><span class="stars">' + starsForRating(p.rating) + '</span>' +
          '<b>' + Number(p.rating || 0).toFixed(1) + '</b><span class="hint">活跃 ' + active + ' 单</span></div>' +
      '</div>';
    }).join('');
    const all = ordersOf(state).filter(function (o) { return o.type === 'delivery'; });
    const active = all.filter(function (o) { return o.status !== 'done' && o.status !== 'lost'; });
    active.sort(function (a, b) { return (Number(a.deadline) || 0) - (Number(b.deadline) || 0); });
    const lateCount = active.filter(function (o) { return o.late; }).length;
    const roster = (state.staff && state.staff.roster) || [];
    const staffRows = roster.filter(function (s) { return s.role === 'packer' || s.role === 'rider'; }).map(function (s) {
      return '<span class="svc-staff-mini">' + esc(roleName(s.role)) + ' ' + esc(s.name) + ' · ' + esc(STAFF_STATUS_LABEL[s.status] || s.status) +
        (s.role === 'rider' ? ' · 体力 ' + Math.round(s.stamina) : '') + '</span>';
    }).join('');
    return '<section class="card svc-card">' +
      '<div class="card-head"><div><span class="label">外卖板</span></div>' +
        '<span class="hint">' + (active.length ? '活跃配送 ' + active.length + (lateCount ? ' · 超时 ' + lateCount : '') : '当前没有活跃外卖单') + '</span></div>' +
      '<div class="svc-platforms">' + (platformCards || '<span class="hint">还没有外卖平台</span>') + '</div>' +
      (active.length ? '<div class="svc-deliveries">' + active.map(function (o) { return deliveryRowHtml(state, o); }).join('') + '</div>' : '') +
      (staffRows ? '<div class="svc-delivery-staff">' + staffRows + '</div>' : '') +
      (!Object.keys(platforms).some(function (id) { return platforms[id] && platforms[id].enabled; })
        ? '<p class="svc-note">外卖平台还没开启：去准备页研发「小蓝外卖 / 小黄外卖」并开启平台。没有自聘骑手时平台会派单，每单收 ¥3 配送费。</p>'
        : '') +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 员工
  // ---------------------------------------------------------------
  function staffPanelHtml(state) {
    const C = core();
    const roster = (state.staff && state.staff.roster) || [];
    const eff = C && typeof C.equipmentEffects === 'function'
      ? safe(function () { return C.equipmentEffects(state); }, null)
      : null;
    const head = '<div class="card-head"><div><span class="label">员工与工位</span></div>' +
      '<span class="hint">' + roster.length + ' / ' + ((state.staff && state.staff.max) || 6) + ' 人' +
      (eff ? ' · 制作工位 ' + eff.stations + ' · 备料工位 ' + eff.teaSlots + ' 茶炉' : '') + '</span></div>';
    if (!roster.length) {
      return '<section class="card svc-card">' + head +
        '<div class="empty-hint">还没有员工。去准备页研发「招聘许可」后招聘，员工会自动接单、打包和配送。</div>' +
      '</section>';
    }
    const cards = roster.map(function (s) {
      const making = ordersOf(state).filter(function (o) { return o.staffId === s.id && o.status === 'making'; }).length;
      const stamina = clampNum(Number(s.stamina) || 0, 0, 100);
      const cls = stamina <= 25 ? ' is-low' : stamina <= 55 ? ' is-mid' : '';
      return '<div class="svc-staff-card">' +
        '<div class="svc-staff-name"><b>' + esc(s.name) + '</b><span class="chip">' + esc(roleName(s.role)) + '</span></div>' +
        '<div class="svc-staff-meta">' + esc(STATION_LABEL[s.station] || s.station) + ' · ' + esc(STAFF_STATUS_LABEL[s.status] || s.status) +
          ' · 速度 ' + esc(s.speed) + ' · 准确 ' + esc(s.accuracy) + (making ? ' · 在制 ' + making + ' 单' : '') + '</div>' +
        '<div class="svc-stamina"><span class="xp-bar"><i style="width:' + stamina + '%"></i></span><em>体力 ' + Math.round(stamina) + '</em></div>' +
      '</div>';
    }).join('');
    return '<section class="card svc-card">' + head + '<div class="svc-staff">' + cards + '</div>' +
      '<p class="svc-note">制茶师会自动领取排队订单；他们的错误率和速度由准确度/速度决定。你也可以直接点订单「亲手制作」。</p>' +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 组装 + 渲染
  // ---------------------------------------------------------------
  function buildHtml(state) {
    if (!state) return '';
    if (state.phase !== 'service') {
      return '<div class="svc"><div class="empty-hint">现在不在营业阶段。开门营业后会在这里看到订单流水线。</div></div>';
    }
    return '<div class="svc">' +
      statusBarHtml(state) +
      resultHtml(state) +
      (ui.selectedOrderId ? manualHtml(state) : ordersHtml(state)) +
      deliveryBoardHtml(state) +
      staffPanelHtml(state) +
    '</div>';
  }

  function ensureBound(el) {
    if (!el || el.__mtServiceBound) return;
    el.__mtServiceBound = true;
    el.addEventListener('click', onClick);
    el.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    window.addEventListener('blur', onPointerUp);
  }
  function onPointerDown() { pointerDown = true; }
  function onPointerUp() { pointerDown = false; }

  function restoreFocus(el, key) {
    if (!key) return;
    const target = el.querySelector('[data-focus="' + key.replace(/"/g, '\\"') + '"]');
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }

  function render(state, nextRoot) {
    if (!state) return;
    if (nextRoot) root = nextRoot;
    if (!root && typeof document !== 'undefined') root = document.getElementById(ROOT_ID);
    if (!root) return;
    lastState = state;
    ensureBound(root);

    // 选中的订单可能已被员工接走 / 出杯 / 流失：只清理失效的选中，不清草稿以外的状态。
    if (ui.selectedOrderId && !orderById(state, ui.selectedOrderId)) {
      ui.selectedOrderId = null;
      ui.draft = null;
      ui.draftOrderId = null;
    }
    // 指针按下时不要替换 DOM，避免按钮在 mousedown 与 click 之间被重建而丢点击。
    if (pointerDown) return;

    const html = buildHtml(state);
    if (html === lastHtml) return;
    lastHtml = html;

    let focusKey = null;
    if (typeof document !== 'undefined') {
      const active = document.activeElement;
      if (active && root.contains(active)) focusKey = active.getAttribute('data-focus');
    }
    root.innerHTML = html;
    restoreFocus(root, focusKey);
  }

  // ---------------------------------------------------------------
  // 交互
  // ---------------------------------------------------------------
  function selectOrder(id) {
    const state = stateNow();
    if (!state) return;
    const order = orderById(state, id);
    if (!order) { toast('订单不存在，可能已经结束'); return; }
    if (!manualEligible(order)) {
      toast(order.status === 'making' && order.staffId ? '店员正在制作这一单，可以去做别的订单' : '这一单已经不能手工制作了');
      return;
    }
    if (ui.draftOrderId !== id || !ui.draft) {
      ui.draft = blankDraft();
      ui.draftOrderId = id;
    }
    ui.selectedOrderId = id;
    ui.result = null;
    refreshSelf();
    scrollWorkTop();
  }

  function pick(part, value) {
    if (!ui.draft) return;
    const draft = ui.draft;
    const state = stateNow();
    const target = ui.selectedOrderId && state ? orderById(state, ui.selectedOrderId) : null;
    if (!target) { ui.selectedOrderId = null; ui.draft = null; refreshSelf(); return; }
    const C = core();
    const single = ['tea', 'milk', 'foam', 'fruit'].indexOf(part) >= 0;
    if (single) {
      const def = meta().ings[value];
      const stock = C && def && !def.pantry ? safe(function () { return Number(C.availableServings(state, value)); }, 0) : 99;
      if (stock < 1) { toast(ingredientName(value) + ' 缺货，先去准备页补做'); return; }
      draft[part] = draft[part] === value ? null : value;
    } else if (part === 'toppings' || part === 'syrup') {
      const list = draft[part];
      const idx = list.indexOf(value);
      const def = meta().ings[value];
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        const stock = C && def && !def.pantry ? safe(function () { return Number(C.availableServings(state, value)); }, 0) : 99;
        if (stock < 1) { toast(ingredientName(value) + ' 缺货，先去准备页补做'); return; }
        if (list.length >= 2) { toast(part === 'toppings' ? '小料最多选 2 种' : '糖浆最多选 2 种'); return; }
        list.push(value);
      }
    } else if (part === 'size' || part === 'ice') {
      draft[part] = value;
    } else if (part === 'sugar') {
      draft.sugar = Number(value);
    }
    refreshSelf();
  }

  function serve() {
    const state = stateNow();
    const C = core();
    if (!state || !C || typeof C.serveManual !== 'function') { toast('核心未加载，无法出杯'); return; }
    const order = ui.selectedOrderId ? orderById(state, ui.selectedOrderId) : null;
    if (!order || !ui.draft) { toast('先在流水线里选一单再出杯'); return; }
    const draft = ui.draft;
    const cup = {
      size: draft.size, sugar: draft.sugar, ice: draft.ice,
      tea: draft.tea, milk: draft.milk, foam: draft.foam, fruit: draft.fruit,
      toppings: draft.toppings.slice(), syrup: draft.syrup.slice(), extraTopping: null
    };
    let res;
    try {
      res = C.serveManual(state, order.id, cup);
    } catch (err) {
      console.error(err);
      toast('出杯失败：' + (err && err.message ? err.message : err));
      return;
    }
    if (!res || !res.ok) {
      toast('出杯失败：' + ((res && res.reason) || '未知原因'));
      refreshSelf();
      return;
    }
    const served = res.order || order;
    const review = res.review || served.review || null;
    ui.result = {
      orderId: served.id,
      drinkName: drinkName(served.drinkId),
      customer: served.customer,
      price: Number(served.price) || 0,
      review: review,
      pendingDelivery: !!res.pendingDelivery
    };
    ui.selectedOrderId = null;
    ui.draft = null;
    ui.draftOrderId = null;
    let msg;
    if (res.pendingDelivery) {
      msg = '已出杯，等待打包与骑手配送';
    } else if (review) {
      msg = '出杯完成：' + Number(review.rating || 0).toFixed(1) + ' 星 · 收入 ' + fmtMoney(served.price) +
        (Number(review.tips) > 0 ? ' · 小费 ' + fmtMoney(review.tips) : '');
    } else {
      msg = '出杯完成';
    }
    afterChange(msg);
    scrollWorkTop();
  }

  function discardDraft() {
    const state = stateNow();
    const C = core();
    const draft = ui.draft;
    if (!draft) return;
    const hasCore = !!(draft.tea || draft.milk || draft.foam || draft.fruit) || draft.toppings.length > 0 || draft.syrup.length > 0;
    if (!hasCore) {
      ui.draft = blankDraft();
      toast('草稿已清空（没有消耗原料）');
      refreshSelf();
      return;
    }
    if (!C || typeof C.discardCup !== 'function' || !state) {
      ui.draft = blankDraft();
      toast('已清空草稿');
      refreshSelf();
      return;
    }
    const cup = {
      size: draft.size, sugar: draft.sugar, ice: draft.ice,
      tea: draft.tea, milk: draft.milk, foam: draft.foam, fruit: draft.fruit,
      toppings: draft.toppings.slice(), syrup: draft.syrup.slice(), extraTopping: null
    };
    let res;
    try { res = C.discardCup(state, cup); } catch (err) { console.error(err); res = { ok: false, reason: err.message || String(err) }; }
    if (!res || !res.ok) { toast('倒掉失败：' + ((res && res.reason) || '未知原因')); return; }
    ui.draft = blankDraft();
    afterChange('倒掉一杯，记作今日废料，可以重新做');
  }

  function togglePause() {
    const state = stateNow();
    const a = app();
    if (!state) return;
    if (!a || typeof a.setPaused !== 'function') { toast('请使用页面顶部的暂停按钮'); return; }
    const paused = !!(state.clock && state.clock.paused);
    try { a.setPaused(!paused); } catch (err) { console.error(err); toast('暂停失败：' + (err.message || err)); return; }
    if (!paused) toast('已暂停：慢慢看配方，时间都冻结了');
  }

  function onClick(event) {
    const btn = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
    if (!btn || (root && !root.contains(btn))) return;
    const act = btn.getAttribute('data-act');
    try {
      if (act === 'order') { selectOrder(btn.getAttribute('data-order-id')); return; }
      if (act === 'back') { ui.selectedOrderId = null; refreshSelf(); return; }
      if (act === 'tab') { ui.tab = btn.getAttribute('data-tab') || 'all'; refreshSelf(); return; }
      if (act === 'pick') { pick(btn.getAttribute('data-part'), btn.getAttribute('data-value')); return; }
      if (act === 'serve') { serve(); return; }
      if (act === 'discard') { discardDraft(); return; }
      if (act === 'dismiss-result') { ui.result = null; refreshSelf(); return; }
      if (act === 'pause' || act === 'resume') { togglePause(); return; }
    } catch (err) {
      console.error(err);
      toast('操作失败：' + (err && err.message ? err.message : err));
    }
  }

  function init(nextRoot) {
    if (nextRoot) root = nextRoot;
    if (!root && typeof document !== 'undefined') root = document.getElementById(ROOT_ID);
    ensureBound(root);
  }

  window.MT = window.MT || {};
  window.MT.UI = window.MT.UI || {};
  window.MT.UI.Service = { init: init, render: render };
})();
