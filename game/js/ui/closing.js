/* 半糖日常 2.0 · 打烊 / 日结 / 结局 UI（MT.UI.Closing）
 * 契约：game/docs/CONTRACT.md §4；权威行为在 game/js/core.js，本文件只读 state 并调用 MT.Core。
 * 容器：render(state, #closing-root) 打烊页；renderSettle(state, #settle-root) 日结 / 结局页。
 * 事件在各自的 root 上委托绑定一次，250ms 重渲染不会重复绑定。
 */
(function () {
  'use strict';

  const CLOSING_ID = 'closing-root';
  const SETTLE_ID = 'settle-root';
  const GRADE_TITLE = { S: '传奇小店', A: '街角名店', B: '稳稳的小店', C: '还在摸索' };
  const GRADE_STORY = {
    S: '从第一天的手忙脚乱，到最后一天门口排起小队。你把「半糖日常」做成了附近人绕路也要来的招牌，这家小店有了自己的名字。',
    A: '15 天里，你把节奏稳了下来：该备的料没缺，该出的杯没慌。街角的小店有了熟客，也有了继续开下去的理由。',
    B: '有几天手忙脚乱，也有几天刚刚好。15 天后，这家小店还稳稳地站在街角，账本上写着「明天再努力一点」。',
    C: '缺料、超时、亏损都发生过。店还开着，明天继续。'
  };
  const STATION_LABEL = { none: '未排班', prep: '备料台', maker: '制作台', packer: '打包台', rider: '外送', manager: '管理岗' };
  const STAFF_STATUS_LABEL = { idle: '待命', working: '忙碌', break: '休息' };

  // ---------------------------------------------------------------
  // 模块状态
  // ---------------------------------------------------------------
  let closingRoot = null;
  let settleRoot = null;
  let lastState = null;
  let lastClosingHtml = '';
  let lastSettleHtml = '';
  let pointerDown = false;

  // ---------------------------------------------------------------
  // 基础工具（与 service.js 独立，避免跨文件依赖）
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
  function data() { return (window.MT && window.MT.Data) || {}; }
  function core() { return (window.MT && window.MT.Core) || null; }
  function app() { return (window.MT && window.MT.App) || null; }
  function shell() { return (window.MT && window.MT.UI && window.MT.UI.Shell) || null; }

  let metaCache = null;
  function meta() {
    if (metaCache) return metaCache;
    const D = data();
    metaCache = {
      ings: {}, ingsList: D.INGREDIENTS || [],
      drinks: {}, drinksList: D.DRINKS || [],
      roles: {},
      weathers: D.WEATHERS || []
    };
    (metaCache.ingsList || []).forEach(function (i) { metaCache.ings[i.id] = i; });
    (metaCache.drinksList || []).forEach(function (d) { metaCache.drinks[d.id] = d; });
    (D.STAFF_ROLES || []).forEach(function (r) { metaCache.roles[r.id] = r; });
    return metaCache;
  }
  function ingredientName(id) {
    const i = meta().ings[id];
    return i ? i.name : (id || '');
  }
  function ingredientColor(id) {
    const i = meta().ings[id];
    return (i && i.color) || '#f2b441';
  }
  function drinkName(id) {
    const d = meta().drinks[id];
    return d ? d.name : (id || '饮品');
  }
  function roleName(id) {
    const r = meta().roles[id];
    return r ? r.name : (id || '');
  }
  function weatherName(id) {
    const w = (meta().weathers || []).find(function (x) { return x.id === id; });
    return w ? w.name : '晴';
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
  function gradeFor(state) {
    const C = core();
    if (C && typeof C.grade === 'function') {
      try { return C.grade(state); } catch (e) { /* fall through */ }
    }
    return 'C';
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
    if (lastState) {
      if (lastState.phase === 'closing' && closingRoot) render(lastState, closingRoot);
      else if (settleRoot) renderSettle(lastState, settleRoot);
    }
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

  // ---------------------------------------------------------------
  // 数据汇总
  // ---------------------------------------------------------------
  function summaryOf(state) {
    return state.lastSummary || (state.stats && state.stats.summary) || null;
  }
  function leftoverRows(state) {
    const now = state.clock ? state.clock.minute : 0;
    const map = {};
    (state.batches || []).forEach(function (b) {
      if (!b || !b.servings) return;
      const row = map[b.ingredientId] || (map[b.ingredientId] = { id: b.ingredientId, servings: 0, qualitySum: 0, qualityN: 0, expiresAt: Infinity, count: 0 });
      row.servings += Number(b.servings) || 0;
      row.qualitySum += (Number(b.quality) || 0) * (Number(b.servings) || 0);
      row.qualityN += Number(b.servings) || 0;
      row.expiresAt = Math.min(row.expiresAt, Number(b.expiresAt) || 0);
      row.count++;
    });
    return Object.keys(map).map(function (id) {
      const row = map[id];
      row.quality = row.qualityN ? Math.round(row.qualitySum / row.qualityN) : 0;
      row.minutesLeft = Math.max(0, Math.round(row.expiresAt - now));
      return row;
    }).sort(function (a, b) { return a.expiresAt - b.expiresAt; });
  }
  function reviewStats(state) {
    const stats = state.stats || {};
    const reviews = (stats.reviews || []).slice();
    const ratings = reviews.map(function (r) { return Number(r.rating) || 0; });
    const avg = ratings.length ? ratings.reduce(function (s, n) { return s + n; }, 0) / ratings.length : 0;
    return {
      reviews: reviews,
      avg: avg,
      perfect: stats.perfect || 0,
      good: stats.good || 0,
      bad: stats.bad || 0,
      total: reviews.length
    };
  }
  function platformScore(state) {
    const ps = state.platforms || {};
    const enabled = ['blue', 'yellow'].filter(function (id) { return ps[id] && ps[id].enabled; });
    if (!enabled.length) return null;
    const avg = enabled.reduce(function (s, id) { return s + (Number(ps[id].rating) || 0); }, 0) / enabled.length;
    return { enabled: enabled, avg: avg };
  }
  function wasteOptionsSafe(state) {
    const C = core();
    if (C && typeof C.wasteOptions === 'function') {
      try { return C.wasteOptions(state); } catch (e) { console.error(e); }
    }
    const servings = (state.batches || []).reduce(function (s, b) { return s + (Number(b.servings) || 0); }, 0);
    return {
      servings: servings,
      recycle: { cost: 8 + Math.ceil(servings * 0.4), eco: 8, rep: 1, label: '分类回收' },
      discard: { cost: 0, eco: -6, rep: -1, label: '直接丢弃' }
    };
  }

  // ---------------------------------------------------------------
  // 打烊页
  // ---------------------------------------------------------------
  function closingSummaryHtml(state) {
    const stats = state.stats || {};
    const rv = reviewStats(state);
    const avgStars = rv.avg ? starsForRating(rv.avg) : '☆☆☆☆☆';
    const quotes = rv.reviews.slice(0, 3).map(function (r) {
      return '<blockquote>“' + esc(r.text) + '”<cite>' + esc(drinkName(r.drinkId)) + ' · ' + esc(starsForRating(r.rating)) + ' ' + Number(r.rating || 0).toFixed(1) + ' 星</cite></blockquote>';
    }).join('');
    return '<section class="card cls-card">' +
      '<div class="card-head">' +
        '<div><p class="eyebrow">DAY ' + esc(state.day) + ' · CLOSING</p><span class="label">今日小结</span></div>' +
        '<span class="chip">' + esc(weatherName(state.weatherId)) + ' · 打烊 ' + esc(timeText(state.clock && state.clock.minute)) + '</span>' +
      '</div>' +
      '<div class="forecast-grid cls-stats">' +
        '<div class="f-stat"><span>今日订单</span><strong>' + esc(stats.orders || 0) + '<em>单</em></strong></div>' +
        '<div class="f-stat"><span>出杯</span><strong>' + esc(stats.served || 0) + '<em>杯</em></strong></div>' +
        '<div class="f-stat"><span>流失</span><strong>' + esc(stats.lost || 0) + '<em>位</em></strong></div>' +
        '<div class="f-stat"><span>营业额</span><strong class="green">' + esc(fmtMoney(stats.revenue || 0)) + '</strong></div>' +
        '<div class="f-stat"><span>小费</span><strong>' + esc(fmtMoney(stats.tips || 0)) + '</strong></div>' +
        '<div class="f-stat"><span>做废</span><strong>' + esc(stats.wasteCups || 0) + '<em>杯</em></strong></div>' +
      '</div>' +
      '<div class="cls-review-summary">' +
        '<div class="cls-avg"><b>' + esc(rv.avg ? rv.avg.toFixed(1) : '—') + '</b><span>平均评分</span><span class="stars">' + avgStars + '</span></div>' +
        '<div class="cls-review-counts">' +
          '<span class="cls-count is-good">好评 ' + esc(rv.perfect) + '</span>' +
          '<span class="cls-count is-mid">中评 ' + esc(rv.good) + '</span>' +
          '<span class="cls-count is-bad">差评 ' + esc(rv.bad) + '</span>' +
          '<span class="cls-count">评价 ' + esc(rv.total) + ' 条</span>' +
        '</div>' +
      '</div>' +
      (quotes ? '<div class="feedback cls-quotes">' + quotes + '</div>' : '<p class="svc-note">今天还没收到评价。</p>') +
    '</section>';
  }

  function leftoverListHtml(state) {
    const rows = leftoverRows(state);
    const wasteCups = (state.stats && state.stats.wasteCups) || 0;
    let body = '';
    if (!rows.length) {
      body = '<div class="waste-empty">没有剩料，备得刚好。</div>';
    } else {
      body = '<div class="cls-batch-list">' + rows.map(function (row) {
        return '<div class="cls-batch">' +
          '<span class="cls-batch-name"><i class="dot" style="background:' + esc(ingredientColor(row.id)) + '"></i>' + esc(ingredientName(row.id)) + '</span>' +
          '<span class="cls-batch-servings">剩 ' + esc(row.servings) + ' 份</span>' +
          '<span class="cls-batch-quality">品质 ' + esc(row.quality) + '</span>' +
          '<span class="cls-batch-expire' + (row.minutesLeft <= 60 ? ' is-low' : '') + '">' + esc(timeText(row.expiresAt)) + ' 到期 · 剩 ' + esc(row.minutesLeft) + ' 分钟</span>' +
        '</div>';
      }).join('') + '</div>';
    }
    if (wasteCups) {
      body += '<div class="cls-batch cls-waste-cups"><span class="cls-batch-name">倒掉重做的杯子</span>' +
        '<span class="cls-batch-servings">' + esc(wasteCups) + ' 杯</span><span class="cls-batch-quality">已计废料</span><span class="cls-batch-expire">—</span></div>';
    }
    return body;
  }

  function wastePickerHtml(state) {
    const opts = wasteOptionsSafe(state);
    const chosen = state.closing && state.closing.wasteChoice;
    function optionHtml(id, opt) {
      const active = chosen === id;
      const disabled = !!chosen;
      const eco = Number(opt.eco) || 0;
      const rep = Number(opt.rep) || 0;
      return '<button class="waste-option' + (active ? ' is-active' : '') + '" type="button" data-act="waste" data-choice="' + id + '"' +
        ' data-focus="waste-' + id + '"' + (disabled ? ' disabled aria-disabled="true"' : '') + '>' +
        '<b>' + esc(opt.label || (id === 'recycle' ? '分类回收' : '直接丢弃')) + '</b>' +
        '<span>' + (id === 'recycle'
          ? '剩余原料集中分类回收，更环保，口碑 '+ (rep > 0 ? '+' : '') + rep + '。'
          : '直接作为垃圾丢弃，省钱但会扣口碑 ' + rep + '。') + '</span>' +
        '<em class="' + (eco > 0 ? 'eco-good' : 'eco-bad') + '">处理费 ' + esc(fmtMoney(opt.cost || 0)) +
          ' · 环保 ' + (eco > 0 ? '+' : '') + eco + ' · 口碑 ' + (rep > 0 ? '+' : '') + rep + '</em>' +
      '</button>';
    }
    return '<div class="waste-options">' + optionHtml('recycle', opts.recycle) + optionHtml('discard', opts.discard) + '</div>' +
      '<div class="waste-total"><span>剩料 ' + esc(opts.servings || 0) + ' 份 · 做废 ' + esc((state.stats && state.stats.wasteCups) || 0) + ' 杯</span>' +
        '<span>' + (chosen ? '已选择 <b>' + esc(chosen === 'recycle' ? '分类回收' : '直接丢弃') + '</b>' : '未选择，日结默认直接丢弃') + '</span></div>';
  }

  function wasteCardHtml(state) {
    const opts = wasteOptionsSafe(state);
    return '<section class="card cls-card">' +
      '<div class="card-head">' +
        '<div><span class="label">剩余原料与废料</span></div>' +
        '<span class="hint">' + esc(opts.servings || 0) + ' 份剩余 · 打烊后按处理方式结算</span>' +
      '</div>' +
      leftoverListHtml(state) +
      '<div class="receipt-rule"></div>' +
      '<div class="cls-subhead"><span class="label">废料处理</span><span class="hint">处理费 / 环保 / 口碑</span></div>' +
      wastePickerHtml(state) +
    '</section>';
  }

  function costCardHtml(state) {
    const stats = state.stats || {};
    const closing = state.closing || {};
    const wages = Number(closing.wages) || 0;
    const wageDiscount = Number(closing.wageDiscount) || 0;
    const rent = Number(closing.rent) || 0;
    const wasteCost = Number(closing.wasteCost) || 0;
    const prepCost = Number(stats.prepCost) || 0;
    const serveCost = Number(stats.serveCost) || 0;
    const platformFees = Number(stats.platformFees) || 0;
    const revenue = Number(stats.revenue) || 0;
    const tips = Number(stats.tips) || 0;
    const income = revenue + tips;
    const variableCosts = prepCost + serveCost + platformFees;
    const grossProfit = income - variableCosts;
    const grossMarginPct = income > 0 ? Math.round(grossProfit / income * 100) : 0;
    const fixedCosts = wages + rent + wasteCost;
    const profit = grossProfit - fixedCosts;
    return '<section class="card cls-card">' +
      '<div class="card-head">' +
        '<div><p class="eyebrow">TODAY\'S LEDGER</p><span class="label">毛利 / 工资 / 房租与预计净利</span></div>' +
        '<span class="hint">日结时统一扣除</span>' +
      '</div>' +
      '<div class="cls-ledger">' +
        '<div class="rline"><span>营业收入</span><b>+' + esc(fmtMoney(revenue)) + '</b></div>' +
        '<div class="rline"><span>小费</span><b>+' + esc(fmtMoney(tips)) + '</b></div>' +
        '<div class="rline"><span>备料成本</span><b>' + esc(fmtMoney(-prepCost)) + '</b></div>' +
        '<div class="rline"><span>出杯耗材（杯 / 包装）</span><b>' + esc(fmtMoney(-serveCost)) + '</b></div>' +
        '<div class="rline"><span>平台抽成与骑手</span><b>' + esc(fmtMoney(-platformFees)) + '</b></div>' +
        '<div class="rline strong"><span>毛利</span><b>' + esc(fmtMoney(grossProfit)) + '</b></div>' +
        '<div class="rline muted"><span>毛利率</span><b>' + grossMarginPct + '%</b></div>' +
        '<div class="rline"><span>员工工资</span><b>' + esc(fmtMoney(-wages)) + '</b></div>' +
        (wageDiscount > 0 ? '<div class="rline muted"><span>店长谈薪 · 工资省下</span><b>+' + esc(fmtMoney(wageDiscount)) + '</b></div>' : '') +
        '<div class="rline"><span>房租</span><b>' + esc(fmtMoney(-rent)) + '</b></div>' +
        '<div class="rline"><span>废料处理</span><b>' + esc(fmtMoney(-wasteCost)) + '</b></div>' +
        '<div class="rline total"><span>预计净利</span><b>' + esc(fmtMoney(profit)) + '</b></div>' +
        '<div class="rline muted"><span>当前现金余额</span><b>' + esc(fmtMoney(state.cash)) + '</b></div>' +
      '</div>' +
      '<p class="cls-note">毛利 = 收入 − 原料 / 耗材 / 平台费；净利再扣工资、房租与废料。钱不够就先借，利息 5%，最多四笔。</p>' +
      '<button class="btn btn-primary cls-settle-btn" type="button" data-act="settle" data-focus="settle">日结 →</button>' +
    '</section>';
  }

  function staffWageCardHtml(state) {
    const roster = (state.staff && state.staff.roster) || [];
    const total = roster.reduce(function (s, x) { return s + (Number(x.wage) || 0); }, 0);
    const wageDiscount = Number(state.closing && state.closing.wageDiscount) || 0;
    const rows = roster.map(function (s) {
      return '<div class="cls-staff-row">' +
        '<span class="cls-staff-name"><b>' + esc(s.name) + '</b><span class="hint">' + esc(roleName(s.role)) + '</span></span>' +
        '<span class="hint">' + esc(STATION_LABEL[s.station] || s.station) + ' · ' + esc(STAFF_STATUS_LABEL[s.status] || s.status) + '</span>' +
        '<b class="cls-staff-wage">' + esc(fmtMoney(s.wage)) + '</b>' +
      '</div>';
    }).join('');
    return '<section class="card cls-card">' +
      '<div class="card-head"><div><span class="label">员工工资</span></div><span class="hint">共 ' + esc(fmtMoney(total)) +
        (wageDiscount > 0 ? ' · 店长谈薪 −' + esc(fmtMoney(wageDiscount)) + '，实付 ' + esc(fmtMoney(total - wageDiscount)) : '') +
      '</span></div>' +
      (rows || '<div class="empty-hint">没有员工，今天不用开工资。</div>') +
    '</section>';
  }

  function reputationCardHtml(state) {
    const ps = state.platforms || {};
    function platformLine(id, name) {
      const p = ps[id];
      if (!p) return '';
      return '<div class="rep-line"><span>' + name + ' ' + (p.enabled ? '<span class="chip">已开启</span>' : '<span class="hint">未开启</span>') + '</span>' +
        '<b>' + esc(starsForRating(p.rating)) + ' ' + Number(p.rating || 0).toFixed(1) + '</b></div>';
    }
    const grade = gradeFor(state);
    return '<section class="card cls-card">' +
      '<div class="card-head"><div><span class="label">平台评分与店铺星级</span></div><span class="hint">影响明天客流</span></div>' +
      platformLine('blue', '小蓝外卖') +
      platformLine('yellow', '小黄外卖') +
      '<div class="rep-line"><span>店铺星级</span><b><span class="stars">' + esc(starsForRep(state.rep)) + '</span> ' + Math.round(state.rep) + ' / 100</b></div>' +
      (Number(state.debt) > 0 ? '<div class="rep-line"><span>债务</span><b>' + esc(fmtMoney(-state.debt)) + '</b></div>' : '') +
      '<div class="settle-grade cls-grade"><b>' + esc(grade) + '</b><span>当前评级 · ' + esc(GRADE_TITLE[grade] || '') + '</span><span class="grade-stamp">第 ' + esc(state.day) + ' 天</span></div>' +
    '</section>';
  }

  function closingHtml(state) {
    return '<div class="cls">' +
      closingSummaryHtml(state) +
      wasteCardHtml(state) +
      costCardHtml(state) +
      '<div class="cls-two">' + staffWageCardHtml(state) + reputationCardHtml(state) + '</div>' +
    '</div>';
  }

  // ---------------------------------------------------------------
  // 日结页
  // ---------------------------------------------------------------
  function reviewQuotesHtml(state, summary) {
    const stats = state.stats || {};
    const list = (summary && summary.reviews && summary.reviews.length ? summary.reviews : (stats.reviews || []).slice(0, 6)).slice(0, 4);
    if (!list.length) return '<p class="side-note">今天没有评价。</p>';
    return list.map(function (r) {
      return '<blockquote>“' + esc(r.text) + '”<cite>' + esc(drinkName(r.drinkId)) + ' · ' + esc(starsForRating(r.rating)) + ' ' + Number(r.rating || 0).toFixed(1) + ' 星</cite></blockquote>';
    }).join('');
  }

  function settleReceiptHtml(state, summary) {
    const S = summary || {};
    const stats = state.stats || {};
    const revenue = Number(S.revenue != null ? S.revenue : stats.revenue) || 0;
    const tips = Number(S.tips != null ? S.tips : stats.tips) || 0;
    const wages = Number(S.wages != null ? S.wages : (state.closing && state.closing.wages)) || 0;
    const wageDiscount = Number(S.wageDiscount != null ? S.wageDiscount : (state.closing && state.closing.wageDiscount)) || 0;
    const rent = Number(S.rent != null ? S.rent : (state.closing && state.closing.rent)) || 0;
    const wasteCost = Number(S.wasteCost != null ? S.wasteCost : (state.closing && state.closing.wasteCost)) || 0;
    const prepCost = Number(S.prepCost != null ? S.prepCost : stats.prepCost) || 0;
    const serveCost = Number(S.serveCost != null ? S.serveCost : stats.serveCost) || 0;
    const campaignCost = Number(S.campaignCost != null ? S.campaignCost : stats.campaignCost) || 0;
    const platformFees = Number(S.platformFees != null ? S.platformFees : stats.platformFees) || 0;
    const costs = Number(S.costs != null ? S.costs : prepCost + serveCost + campaignCost + platformFees + wages + rent + wasteCost) || 0;
    const profit = Number(S.profit != null ? S.profit : revenue + tips - costs) || 0;
    const income = Number(S.income != null ? S.income : revenue + tips) || 0;
    const branchIncome = Number(S.branchIncome || 0) || 0;
    const branchCost = Number(S.branchCost || 0) || 0;
    const branchProfit = Number(S.branchProfit || 0) || 0;
    const branches = Array.isArray(S.branches) ? S.branches : [];
    const storeProfit = Number(S.storeProfit != null ? S.storeProfit : profit - branchProfit) || 0;
    const grossProfit = Number(S.grossProfit != null ? S.grossProfit : income - (prepCost + serveCost + platformFees)) || 0;
    const grossMarginPct = income > 0 ? Math.round(grossProfit / income * 100) : 0;
    const loans = Number(S.loans || 0);
    const loanAmount = Number((data().BALANCE || {}).loanAmount) || 500;
    const debt = Number(S.debt != null ? S.debt : state.debt) || 0;
    const stockoutLost = Number(S.stockoutLost != null ? S.stockoutLost : stats.stockoutLost) || 0;
    const stockoutRevenue = Number(S.stockoutRevenue != null ? S.stockoutRevenue : stats.stockoutRevenue) || 0;
    const bankRepaid = Number(S.bankRepaid != null ? S.bankRepaid : (state.closing && state.closing.bankRepaid)) || 0;
    const bankInterest = Number(S.bankInterest != null ? S.bankInterest : (state.closing && state.closing.bankInterest)) || 0;
    const bankOverdue = Number(S.bankOverdue != null ? S.bankOverdue : (state.closing && state.closing.bankOverdue)) || 0;
    const bankDebt = Number(S.bankDebt != null ? S.bankDebt : 0) || 0;
    const wasteChoice = S.wasteChoice || (state.closing && state.closing.wasteChoice);
    const isLastDay = Number(state.day) >= 15;
    return '<div class="receipt-card">' +
      '<div class="receipt-head">' +
        '<div><span class="receipt-shop">' + esc(state.shopName || '半糖日常') + ' · MILK TEA</span>' +
          '<h2>第 ' + esc(S.day || state.day) + ' 天 · 日结单</h2>' +
          '<p>' + esc(weatherName(state.weatherId)) + ' · 营业结束</p></div>' +
        '<span class="receipt-stamp">已结算</span>' +
      '</div>' +
      '<div class="receipt-rule"></div>' +
      '<div class="receipt-lines">' +
        '<div class="rline"><span>售出 · ' + esc(Number(S.served != null ? S.served : stats.served) || 0) + ' 杯</span><b>' + esc(fmtMoney(revenue)) + '</b></div>' +
        '<div class="rline"><span>小费</span><b>' + esc(fmtMoney(tips)) + '</b></div>' +
        '<div class="rline strong"><span>收入合计</span><b>' + esc(fmtMoney(revenue + tips)) + '</b></div>' +
        '<div class="rline"><span>备料成本</span><b>' + esc(fmtMoney(-prepCost)) + '</b></div>' +
        '<div class="rline"><span>出杯耗材</span><b>' + esc(fmtMoney(-serveCost)) + '</b></div>' +
        (campaignCost > 0 ? '<div class="rline"><span>活动推广</span><b>' + esc(fmtMoney(-campaignCost)) + '</b></div>' : '') +
        '<div class="rline"><span>平台抽成与骑手</span><b>' + esc(fmtMoney(-platformFees)) + '</b></div>' +
        '<div class="rline strong"><span>毛利</span><b>' + esc(fmtMoney(grossProfit)) + '</b></div>' +
        '<div class="rline muted"><span>毛利率</span><b>' + grossMarginPct + '%</b></div>' +
        '<div class="rline"><span>员工工资</span><b>' + esc(fmtMoney(-wages)) + '</b></div>' +
        (wageDiscount > 0 ? '<div class="rline muted"><span>店长谈薪 · 工资省下</span><b>+' + esc(fmtMoney(wageDiscount)) + '</b></div>' : '') +
        '<div class="rline"><span>房租</span><b>' + esc(fmtMoney(-rent)) + '</b></div>' +
        '<div class="rline"><span>废料处理（' + esc(wasteChoice === 'recycle' ? '分类回收' : '直接丢弃') + '）</span><b>' + esc(fmtMoney(-wasteCost)) + '</b></div>' +
        (stockoutLost > 0 ? '<div class="rline"><span>缺料流失 · ' + esc(stockoutLost) + ' 位</span><b>约 ' + esc(fmtMoney(stockoutRevenue)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>总店净利</span><b>' + esc(fmtMoney(storeProfit)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店收入 · ' + branches.length + ' 家</span><b>' + esc(fmtMoney(branchIncome)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店成本</span><b>' + esc(fmtMoney(-branchCost)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店净利</span><b>' + esc(fmtMoney(branchProfit)) + '</b></div>' : '') +
        '<div class="rline total"><span>今日净利</span><b>' + esc(fmtMoney(profit)) + '</b></div>' +
        (loans > 0 ? '<div class="rline"><span>应急借款 · ' + esc(loans) + ' 笔</span><b>+' + esc(fmtMoney(loans * loanAmount)) + '</b></div>' : '') +
        (bankInterest > 0 ? '<div class="rline"><span>其中贷款利息</span><b>' + esc(fmtMoney(-bankInterest)) + '</b></div>' : '') +
        (bankRepaid > 0 ? '<div class="rline"><span>银行还款</span><b>' + esc(fmtMoney(-bankRepaid)) + '</b></div>' : '') +
        (bankOverdue > 0 ? '<div class="rline"><span>银行贷款逾期</span><b class="is-warn">' + esc(bankOverdue) + ' 笔</b></div>' : '') +
        (bankDebt > 0 ? '<div class="rline muted"><span>银行贷款余额</span><b>' + esc(fmtMoney(bankDebt)) + '</b></div>' : '') +
        '<div class="rline muted"><span>现金余额</span><b>' + esc(fmtMoney(state.cash)) + '</b></div>' +
        '<div class="rline muted"><span>债务</span><b>' + esc(fmtMoney(-debt)) + '</b></div>' +
      '</div>' +
      '<div class="receipt-rule dashed"></div>' +
      '<div class="receipt-foot">' + (isLastDay ? '第 15 天 · 感谢一路以来的每一位客人' : '感谢光临 · 明天也请多关照') + '</div>' +
      '<div class="receipt-barcode" aria-hidden="true"></div>' +
    '</div>';
  }

  // 单品销量与估算毛利：优先用日结摘要里的 drinkSales，旧存档按今日统计估算。
  function drinkSalesOf(state, summary) {
    const S = summary || {};
    if (Array.isArray(S.drinkSales)) return S.drinkSales;
    const stats = state.stats || {};
    const C = core();
    const byDrink = stats.byDrink || {};
    return Object.keys(byDrink).map(function (id) {
      const cups = Number(byDrink[id]) || 0;
      if (!cups || !drinkName(id)) return null;
      const revenue = Number((stats.byDrinkRevenue || {})[id]) || 0;
      const cost = C && typeof C.foodCost === 'function' ? cups * Number(C.foodCost(id)) : 0;
      return {
        drinkId: id, cups: cups, revenue: revenue, cost: cost,
        gross: revenue - cost, marginPct: revenue > 0 ? (revenue - cost) / revenue : 0
      };
    }).filter(Boolean).sort(function (a, b) { return b.gross - a.gross; });
  }

  function drinkSalesCardHtml(state, summary) {
    const rows = drinkSalesOf(state, summary).slice(0, 6);
    if (!rows.length) return '';
    const body = rows.map(function (r) {
      const pct = Math.round((Number(r.marginPct) || 0) * 100);
      return '<div class="cls-staff-row">' +
        '<span class="cls-staff-name"><b>' + esc(drinkName(r.drinkId)) + '</b><span class="hint">' + esc(r.cups) + ' 杯</span></span>' +
        '<span class="hint">' + esc(fmtMoney(Number(r.revenue) || 0)) + '</span>' +
        '<b class="cls-staff-wage">毛利 ' + esc(fmtMoney(r.gross)) + ' · ' + pct + '%</b>' +
      '</div>';
    }).join('');
    return '<section class="card side-card">' +
      '<div class="card-head"><span class="label">单品销量与毛利</span><span class="hint">成本按配方估算</span></div>' +
      body +
    '</section>';
  }

  function repPartsCardHtml(state) {
    const rp = state.repParts || {};
    const items = [['taste', '口味'], ['speed', '速度'], ['service', '服务'], ['value', '性价比']];
    const body = items.map(function (it) {
      const v = Math.round(Number(rp[it[0]] != null ? rp[it[0]] : state.rep) || 0);
      const pct = Math.max(0, Math.min(100, v));
      return '<div class="rep-part">' +
        '<span class="rep-part-label">' + esc(it[1]) + '</span>' +
        '<i class="rep-part-bar"><b style="width:' + pct + '%"></b></i>' +
        '<b class="rep-part-value">' + pct + '</b>' +
      '</div>';
    }).join('');
    return '<section class="card side-card">' +
      '<div class="card-head"><span class="label">口碑细项</span><span class="hint">口味 / 速度 / 服务 / 性价比</span></div>' +
      body +
      '<p class="side-note">口味看配方与品质，速度看等待，服务看做错与制作顺序，性价比看定价。</p>' +
    '</section>';
  }

  function settleSideHtml(state, summary) {
    const S = summary || {};
    const stats = state.stats || {};
    const grade = gradeFor(state);
    const rv = reviewStats(state);
    const served = Number(S.served != null ? S.served : stats.served) || 0;
    const lost = Number(S.lost != null ? S.lost : stats.lost) || 0;
    const cancelled = Number(S.cancelled != null ? S.cancelled : stats.cancelled) || 0;
    const deliveries = Number(stats.deliveries) || 0;
    const lateDeliveries = Number(stats.lateDeliveries) || 0;
    const wasteCups = Number(stats.wasteCups) || 0;
    const stockoutLost = Number(S.stockoutLost != null ? S.stockoutLost : stats.stockoutLost) || 0;
    const isLastDay = Number(state.day) >= 15;
    const nextLabel = isLastDay ? '查看 15 天结局 →' : '下一天 · 第 ' + (Number(state.day) + 1) + ' 天 →';
    const tips = [
      '钱不够就先借，债务明天还在。',
      '口碑由每一杯的评价累积，评价越高明天客流越大。',
      '升级设备、研发新配方，明天就能做更多饮品。'
    ][Number(state.day) % 3];
    return '<div class="settle-side">' +
      '<div class="settle-grade"><b>' + esc(grade) + '</b><span>' + esc(GRADE_TITLE[grade] || '') + ' · 第 ' + esc(state.day) + ' 天日结</span>' +
        '<span class="grade-stamp">' + (isLastDay ? 'FINAL DAY' : 'DAY CLEAR') + '</span></div>' +
      '<section class="card side-card">' +
        '<div class="card-head"><span class="label">今日成绩</span><span class="rep-badge">' + esc(served) + ' 杯</span></div>' +
        '<div class="settle-stats">' +
          '<div class="settle-stat"><span>完成订单</span><b>' + esc(served) + '</b><em>杯</em></div>' +
          '<div class="settle-stat"><span>流失客人</span><b>' + esc(lost) + '</b><em>位</em></div>' +
          (cancelled ? '<div class="settle-stat"><span>其中主动退单</span><b>' + esc(cancelled) + '</b><em>单</em></div>' : '') +
          '<div class="settle-stat"><span>其中缺料流失</span><b>' + esc(stockoutLost) + '</b><em>位</em></div>' +
          '<div class="settle-stat"><span>外卖完成</span><b>' + esc(deliveries) + '</b><em>单</em>' + (lateDeliveries ? '<em>超时 ' + esc(lateDeliveries) + '</em>' : '') + '</div>' +
          '<div class="settle-stat"><span>做废的杯子</span><b>' + esc(wasteCups) + '</b><em>杯</em></div>' +
          '<div class="settle-stat"><span>平均评分</span><b>' + esc(rv.avg ? rv.avg.toFixed(1) : '—') + '</b><em>星</em></div>' +
          '<div class="settle-stat"><span>店铺口碑</span><b>' + esc(Math.round(state.rep)) + '</b><em>/100</em></div>' +
        '</div>' +
        '<p class="side-note">' + esc(starsForRep(state.rep)) + ' · 平台评分影响外卖单量。</p>' +
      '</section>' +
      repPartsCardHtml(state) +
      drinkSalesCardHtml(state, summary) +
      '<section class="card side-card">' +
        '<div class="card-head"><span class="label">评价摘录</span><span class="hint">' + esc(rv.total) + ' 条</span></div>' +
        '<div class="feedback">' + reviewQuotesHtml(state, summary) + '</div>' +
      '</section>' +
      '<div class="settle-actions">' +
        '<button class="btn btn-primary" type="button" data-act="next-day" data-focus="next-day">' + esc(nextLabel) + '</button>' +
      '</div>' +
      '<p class="settle-tip">' + esc(tips) + '</p>' +
    '</div>';
  }

  function settleHtml(state) {
    const summary = summaryOf(state);
    const warning = summary ? '' : '<p class="cls-note cls-warn">没有找到本日结算摘要（可能来自旧存档），下面按今日统计展示。</p>';
    return '<div class="cls-settle">' + warning + '<div class="settle-wrap">' + settleReceiptHtml(state, summary) + settleSideHtml(state, summary) + '</div></div>';
  }

  // ---------------------------------------------------------------
  // 结局页
  // ---------------------------------------------------------------
  function endingHtml(state) {
    const C = core();
    let grade = 'C';
    if (C && typeof C.grade === 'function') {
      try { grade = C.grade(state); } catch (e) { grade = 'C'; }
    }
    const totals = state.totals || {};
    const served = Number(totals.served) || 0;
    const revenue = Number(totals.revenue) || 0;
    const profit = Number(totals.profit) || 0;
    const losses = Number(totals.losses) || 0;
    const platform = platformScore(state);
    const avgStars = starsForRep(state.rep);
    const story = (GRADE_STORY[grade] || GRADE_STORY.C + '在 15 天里，你把这家街角小店撑了下来。')
      .replace(/半糖日常/g, state.shopName || '半糖日常');
    const stat = function (label, value, unit) {
      return '<div class="cert-stat"><span>' + esc(label) + '</span><b>' + esc(value) + '</b>' + (unit ? '<em>' + esc(unit) + '</em>' : '') + '</div>';
    };
    return '<div class="ending-wrap">' +
      '<div class="ending-deco" aria-hidden="true"><span class="s1">★</span><span class="s2">✳</span><span class="s3">♥</span><span class="s4">✧</span><span class="s5">★</span></div>' +
      '<div class="cert">' +
        '<div class="cert-top"><span class="cert-kicker">HALF SUGAR DAYS · 15 DAYS</span><span class="cert-seal">ENDING</span></div>' +
        '<div class="cert-main">' +
          '<div class="grade-badge"><span>' + esc(grade) + '</span><small>FINAL GRADE</small></div>' +
          '<div class="cert-copy">' +
            '<p class="eyebrow">DAY 15 · 经营结局</p>' +
            '<h1>' + esc(GRADE_TITLE[grade] || '街角小店') + '</h1>' +
            '<p class="cert-story">' + esc(story) + ' 这 15 天你端出 ' + esc(served) + ' 杯奶茶，总营业额 ' + esc(fmtMoney(revenue)) +
              '，净利 ' + esc(fmtMoney(profit)) + (Number(state.debt) > 0 ? '，还背着 ' + esc(fmtMoney(state.debt)) + ' 债务。' : '，账本终于有了余额。') + '</p>' +
            '<div class="cert-stars">' + avgStars + '<span>口碑 ' + Math.round(state.rep) + ' / 100</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="cert-stats">' +
          stat('总营业额', fmtMoney(revenue)) +
          stat('总净利', fmtMoney(profit)) +
          stat('服务人次', served, '杯') +
          stat('流失订单', losses, '单') +
          stat('最终现金', fmtMoney(state.cash)) +
          stat('债务', fmtMoney(state.debt)) +
          stat('平台评分', platform ? platform.avg.toFixed(1) : '—') +
          stat('废杯总数', Number((state.stats && state.stats.wasteCups) || 0), '杯') +
        '</div>' +
        '<div class="cert-actions">' +
          '<button class="btn btn-primary" type="button" data-act="endless" data-focus="endless">继续无尽经营 →</button>' +
          '<button class="btn" type="button" data-act="new-game" data-focus="new-game">再开一家</button>' +
          '<button class="btn" type="button" data-act="home" data-focus="home">回到标题</button>' +
        '</div>' +
        '<p class="cert-note">评级看口碑、现金和平台评分。</p>' +
      '</div>' +
    '</div>';
  }

  // ---------------------------------------------------------------
  // 动作
  // ---------------------------------------------------------------
  function chooseWaste(choice) {
    const state = stateNow();
    const C = core();
    if (!state || !C || typeof C.chooseWaste !== 'function') { toast('核心未加载，无法处理废料'); return; }
    if (state.phase !== 'closing') { toast('不在打烊阶段'); return; }
    if (state.closing && state.closing.wasteChoice) {
      toast('已经选择过废料处理方式：' + (state.closing.wasteChoice === 'recycle' ? '分类回收' : '直接丢弃'));
      return;
    }
    let res;
    try { res = C.chooseWaste(state, choice); } catch (err) { console.error(err); res = { ok: false, reason: err.message || String(err) }; }
    if (!res || !res.ok) { toast('废料处理失败：' + ((res && res.reason) || '未知原因')); return; }
    afterChange(choice === 'recycle' ? '已选择分类回收：口碑 +1，处理费已从现金扣除' : '已选择直接丢弃：省钱，但口碑 -1');
  }

  function settleDay() {
    const state = stateNow();
    const C = core();
    if (!state || !C || typeof C.settleDay !== 'function') { toast('核心未加载，无法日结'); return; }
    if (state.phase !== 'closing' && state.phase !== 'settle') { toast('现在不在打烊阶段'); return; }
    let res;
    try { res = C.settleDay(state); } catch (err) { console.error(err); toast('日结失败：' + (err.message || err)); return; }
    if (!res || !res.ok) { toast('日结失败：' + ((res && res.reason) || '未知原因')); refreshSelf(); return; }
    const summary = res.summary || summaryOf(state);
    afterChange('日结完成：' + (summary ? '净利 ' + fmtMoney(summary.profit) : '已生成日结单'));
  }

  function nextDay() {
    const state = stateNow();
    const C = core();
    if (!state || !C || typeof C.nextDay !== 'function') { toast('核心未加载，无法进入下一天'); return; }
    if (state.phase !== 'settle') { toast('请先完成今天的日结'); return; }
    let res;
    try { res = C.nextDay(state); } catch (err) { console.error(err); toast('进入下一天失败：' + (err.message || err)); return; }
    if (!res || !res.ok) { toast('进入下一天失败：' + ((res && res.reason) || '未知原因')); return; }
    if (res.ending) {
      let grade = '';
      try { grade = C && C.grade ? C.grade(state) : ''; } catch (e) { grade = ''; }
      afterChange('15 天经营结束！最终评级 ' + (grade || res.grade || '—') + ' · 来看结局吧');
    } else {
      afterChange('第 ' + state.day + ' 天开始，先准备原料再开门。');
    }
  }

  function newGame() {
    const a = app();
    if (!a || typeof a.newGame !== 'function') { toast('请刷新页面，从标题页新开一家'); return; }
    try { a.newGame(); } catch (err) { console.error(err); toast('重开失败：' + (err.message || err)); }
  }

  function endless() {
    const state = stateNow();
    const C = core();
    if (!state || !C || typeof C.nextDay !== 'function') { toast('核心未加载，无法继续经营'); return; }
    if (state.phase !== 'ending') { toast('现在不是结局阶段'); return; }
    let res;
    try { res = C.nextDay(state); } catch (err) { console.error(err); toast('继续经营失败：' + (err.message || err)); return; }
    if (!res || !res.ok) { toast('继续经营失败：' + ((res && res.reason) || '未知原因')); return; }
    afterChange('第 ' + state.day + ' 天开始。15 天结束了，但小店还在营业。');
  }

  function backToTitle() {
    const a = app();
    if (typeof window.confirm === 'function') {
      const ok = window.confirm('回标题？会先存档。');
      if (!ok) return;
    }
    if (a && typeof a.save === 'function') { try { a.save(); } catch (e) { console.warn(e); } }
    if (typeof window.location !== 'undefined' && window.location && typeof window.location.reload === 'function') {
      window.location.reload();
    } else {
      toast('请刷新页面回到标题');
    }
  }

  function onClick(event) {
    const btn = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    try {
      if (act === 'waste') { chooseWaste(btn.getAttribute('data-choice')); return; }
      if (act === 'settle') { settleDay(); return; }
      if (act === 'next-day') { nextDay(); return; }
      if (act === 'endless') { endless(); return; }
      if (act === 'new-game') { newGame(); return; }
      if (act === 'home') { backToTitle(); return; }
    } catch (err) {
      console.error(err);
      toast('操作失败：' + (err && err.message ? err.message : err));
    }
  }
  function onPointerDown() { pointerDown = true; }
  function onPointerUp() { pointerDown = false; }

  function bindRoot(el) {
    if (!el || el.__mtClosingBound) return;
    el.__mtClosingBound = true;
    el.addEventListener('click', onClick);
    el.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerUp, true);
    window.addEventListener('blur', onPointerUp);
  }
  function restoreFocus(el, key) {
    if (!key) return;
    const target = el.querySelector('[data-focus="' + key.replace(/"/g, '\\"') + '"]');
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }
  function paint(el, html, previousHtml) {
    if (!el || html === previousHtml) return previousHtml;
    let focusKey = null;
    if (typeof document !== 'undefined') {
      const active = document.activeElement;
      if (active && el.contains(active)) focusKey = active.getAttribute('data-focus');
    }
    el.innerHTML = html;
    restoreFocus(el, focusKey);
    return html;
  }

  // ---------------------------------------------------------------
  // 对外 render
  // ---------------------------------------------------------------
  function init(nextRoot) {
    if (nextRoot) closingRoot = nextRoot;
    if (!closingRoot && typeof document !== 'undefined') closingRoot = document.getElementById(CLOSING_ID);
    bindRoot(closingRoot);
  }

  function render(state, nextRoot) {
    if (!state) return;
    if (nextRoot) closingRoot = nextRoot;
    if (!closingRoot && typeof document !== 'undefined') closingRoot = document.getElementById(CLOSING_ID);
    if (!closingRoot) return;
    lastState = state;
    bindRoot(closingRoot);
    if (pointerDown) return;
    lastClosingHtml = paint(closingRoot, closingHtml(state), lastClosingHtml);
  }

  function renderSettle(state, nextRoot) {
    if (!state) return;
    if (nextRoot) settleRoot = nextRoot;
    if (!settleRoot && typeof document !== 'undefined') settleRoot = document.getElementById(SETTLE_ID);
    if (!settleRoot) return;
    lastState = state;
    bindRoot(settleRoot);
    if (pointerDown) return;
    const html = state.phase === 'ending' ? endingHtml(state) : settleHtml(state);
    lastSettleHtml = paint(settleRoot, html, lastSettleHtml);
  }

  window.MT = window.MT || {};
  window.MT.UI = window.MT.UI || {};
  window.MT.UI.Closing = { init: init, render: render, renderSettle: renderSettle };
})();
