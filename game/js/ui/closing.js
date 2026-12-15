/* 半糖日常 2.3 · 打烊 / 日结 / 结局 UI（MT.UI.Closing）
 * 契约：game/docs/CONTRACT.md §4；权威行为在 game/js/core.js，本文件只读 state 并调用 MT.Core。
 * 容器：render(state, #closing-root) 打烊页；renderSettle(state, #settle-root) 日结 / 结局页。
 * 事件在各自的 root 上委托绑定一次，250ms 重渲染不会重复绑定。
 */
(function () {
  'use strict';

  const CLOSING_ID = 'closing-root';
  const SETTLE_ID = 'settle-root';
  const GRADE_TITLE = { S: '传奇小店', A: '街角名店', B: '稳稳的小店', C: '还在摸索' };
  // 结局故事：只讲经营本身，不写死天数；具体天数、杯数、金额都由 state 现算。
  const GRADE_STORY = {
    S: '打烊时门口还有人等。熟客会替你跟新客人说，这家的珍珠是现煮的。账上第一次不用精打细算，这家店算是站住了。',
    A: '备料没怎么断过，出杯也没乱过阵脚。熟客开始有点头之交，账上有了余钱，可以想想接下来添什么。',
    B: '忙的时候乱过，闲的时候也发过愁。店还开着，账没塌，附近的人知道这儿有杯奶茶。',
    C: '缺过料，超过时，也亏过钱。店还开着，明天再试。'
  };
  // 分项短板 / 长处各一句：按 gradeScore().parts 的得分率动态挑最突出的一条。
  const PART_LABEL = {
    stars: '店铺星级', rep: '口碑', margin: '净利率', loss: '流失率',
    scale: '日均利润', platform: '平台评分', netWorth: '净资产', debt: '负债'
  };
  const PART_WEAK = {
    stars: '评价里最多的一句是「下次再说」。',
    rep: '口碑还没攒起来，客人来得快走得也快。',
    margin: '卖得不少，落到手里的却不多。',
    loss: '等太久的客人比记住名字的多。',
    scale: '店里的热闹没变成利润。',
    platform: '外卖平台上的分数还撑不起单量。',
    netWorth: '账上的余钱还撑不起下一次扩张。',
    debt: '还有债没还清，评级因此封顶在 A。'
  };
  const PART_STRONG = {
    stars: '熟客多到会替你介绍新客人。',
    rep: '这条街的人提起奶茶，先想到你这家。',
    margin: '每一杯都留下了该留的钱。',
    loss: '客人愿意等，也等得起。',
    scale: '日均利润已经像一家成熟的店。',
    platform: '外卖平台上的分数在帮你拉单。',
    netWorth: '账上的余钱够你再开一家。'
  };
  const STATION_LABEL = { none: '未排班', prep: '备料台', maker: '制作台', packer: '打包台', rider: '外送', manager: '管理岗' };
  const STAFF_STATUS_LABEL = { idle: '待命', working: '忙碌', break: '休息' };
  // Core.loseOrder() 会往 stats.reviews 塞 rating:1 的「流失留言」（不是真实评价），
  // 这五条是它的全部文案；统计平均分时按文案 + stats.lost 条数把它们剔除。
  const LOST_REVIEW_TEXTS = [
    '打烊了还没拿到。',
    '客人没等到，退单了。',
    '外卖超时，客人退了。',
    '点了杯没有的，等到最后也没喝上。',
    '等太久，走了。'
  ];
  const REVIEW_KEEP = 40;   // Core 只保留最近 40 条评价
  const TREND_RANGES = [15, 30, 120];

  // ---------------------------------------------------------------
  // 模块状态
  // ---------------------------------------------------------------
  let closingRoot = null;
  let settleRoot = null;
  let lastState = null;
  let lastClosingHtml = '';
  let lastSettleHtml = '';
  let pointerDown = false;
  let trendRange = 15;            // 趋势图显示最近多少天（15 / 30 / 120）
  let dialogEl = null;            // 游戏内对话框：挂在 body 上，不受 250ms 重渲染影响
  let dialogKind = null;

  // ---------------------------------------------------------------
  // 基础工具（与 service.js 独立，避免跨文件依赖）
  // ---------------------------------------------------------------
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // 空状态统一带一只空杯，避免一屏里出现好几个「只有一行字」的虚线框
  function emptyHint(text) {
    return '<div class="empty-hint"><svg class="ic empty-art" aria-hidden="true"><use href="#i-cup"/></svg>' + esc(text) + '</div>';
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
    // 兜底：规则同 Shell.fmtMoney —— 小于 ¥100 留一位小数，¥100 及以上取整加千分位
    const v = Number(n) || 0, abs = Math.abs(v);
    if (abs < 100) {
      const r = Math.round(abs * 10) / 10;
      const sign = v < 0 && r > 0 ? '−' : '';
      if (r >= 100) return sign + '¥' + String(Math.round(r));
      return sign + '¥' + (Number.isInteger(r) ? String(r) : r.toFixed(1));
    }
    const r = Math.round(abs);
    return (v < 0 && r > 0 ? '−' : '') + '¥' + r.toLocaleString('zh-CN');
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
      return row;
    }).sort(function (a, b) { return a.expiresAt - b.expiresAt; });
  }
  // 平均评分只算真实评价：Core.loseOrder() 塞进来的 rating:1 流失留言要剔除，
  // 否则「流失多」会被算成「评分低」。好评/中评/差评用 Core 的 perfect/good/bad 计数。
  function reviewStats(state) {
    const stats = state.stats || {};
    const reviews = (stats.reviews || []).slice();
    let lostBudget = Math.max(0, Number(stats.lost) || 0);
    const real = [];
    const lostNotes = [];
    reviews.forEach(function (r) {
      const text = String((r && r.text) || '');
      if (lostBudget > 0 && LOST_REVIEW_TEXTS.indexOf(text) >= 0) { lostBudget--; lostNotes.push(r); return; }
      real.push(r);
    });
    const ratings = real.map(function (r) { return Number(r.rating) || 0; });
    const avg = ratings.length ? ratings.reduce(function (s, n) { return s + n; }, 0) / ratings.length : 0;
    return {
      reviews: real,
      lostNotes: lostNotes,
      all: reviews,
      avg: avg,
      perfect: stats.perfect || 0,
      good: stats.good || 0,
      bad: stats.bad || 0,
      total: reviews.length,
      counted: real.length,
      capped: reviews.length >= REVIEW_KEEP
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
        '<div><span class="label">今日小结</span></div>' +
        '<span class="chip">打烊 ' + esc(timeText(state.clock && state.clock.minute)) + '</span>' +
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
          '<span class="cls-count">评价 ' + esc(rv.counted) + ' 条</span>' +
        '</div>' +
      '</div>' +
      '<p class="cls-note">平均评分只算已出杯的真实评价；流失客人的留言（' + esc(rv.lostNotes.length) + ' 条）不计入。评价列表只保留最近 ' + REVIEW_KEEP + ' 条。</p>' +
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
          // nextDay() 会无条件清空批次，所以这里不再显示「保质剩 N 分钟」这种误导性的倒计时。
          '<span class="cls-batch-expire">今日到期 · 明日全部清空</span>' +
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
      const rep = Number(opt.rep) || 0;
      return '<button class="waste-option' + (active ? ' is-active' : '') + '" type="button" data-act="waste" data-choice="' + id + '"' +
        ' data-focus="waste-' + id + '"' + (disabled ? ' disabled aria-disabled="true"' : '') + '>' +
        '<b>' + esc(opt.label || (id === 'recycle' ? '分类回收' : '直接丢弃')) + '</b>' +
        '<span>' + (id === 'recycle'
          ? '剩料分类处理，处理费高一点，口碑 ' + (rep > 0 ? '+' : '') + rep + '。'
          : '直接当垃圾倒掉，不付处理费，口碑 ' + rep + '。') + '</span>' +
        '<em>处理费 ' + esc(fmtMoney(opt.cost || 0)) + ' · 口碑 ' + (rep > 0 ? '+' : '') + rep + '</em>' +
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
      '<div class="cls-subhead"><span class="label">废料处理</span><span class="hint">处理费 / 口碑</span></div>' +
      wastePickerHtml(state) +
    '</section>';
  }

  function costCardHtml(state) {
    const stats = state.stats || {};
    const closing = state.closing || {};
    const wages = Number(closing.wages) || 0;
    const wageGross = Number(closing.wageGross) || 0;
    const wageDiscount = Number(closing.wageDiscount) || 0;
    const rent = Number(closing.rent) || 0;
    const wasteChosen = !!closing.wasteChoice;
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
    // 废料还没选时 closing.wasteCost 是 0，直接算净利会高估：按「分类回收」的费用给个预估。
    const opts = wasteChosen ? null : wasteOptionsSafe(state);
    const wasteEstimate = opts ? Math.max(0, Number(opts.recycle && opts.recycle.cost) || 0) : 0;
    return '<section class="card cls-card">' +
      '<div class="card-head">' +
        '<div><span class="label">现金毛利 / 工资 / 房租与预计净利</span></div>' +
        '<span class="hint">日结时统一扣除</span>' +
      '</div>' +
      '<div class="cls-ledger">' +
        '<div class="rline"><span>营业收入</span><b>+' + esc(fmtMoney(revenue)) + '</b></div>' +
        '<div class="rline"><span>小费</span><b>+' + esc(fmtMoney(tips)) + '</b></div>' +
        '<div class="rline"><span>备料成本</span><b>' + esc(fmtMoney(-prepCost)) + '</b></div>' +
        '<div class="rline"><span>出杯耗材（杯 / 包装）</span><b>' + esc(fmtMoney(-serveCost)) + '</b></div>' +
        '<div class="rline"><span>平台抽成与骑手</span><b>' + esc(fmtMoney(-platformFees)) + '</b></div>' +
        '<div class="rline strong"><span>现金毛利</span><b>' + esc(fmtMoney(grossProfit)) + '</b></div>' +
        '<div class="rline muted"><span>现金毛利率</span><b>' + grossMarginPct + '%</b></div>' +
        '<div class="rline"><span>员工工资（实付）</span><b>' + esc(fmtMoney(-wages)) + '</b></div>' +
        (wageDiscount > 0 ? '<div class="rline muted"><span>其中店长谈薪省下（原价 ' + esc(fmtMoney(wageGross)) + '）</span><b>' + esc(fmtMoney(wageDiscount)) + '</b></div>' : '') +
        '<div class="rline"><span>房租</span><b>' + esc(fmtMoney(-rent)) + '</b></div>' +
        '<div class="rline"><span>废料处理' + (wasteChosen ? '' : '（未选）') + '</span><b>' + (wasteChosen ? esc(fmtMoney(-wasteCost)) : '待定') + '</b></div>' +
        '<div class="rline total' + (Math.round(profit) < 0 ? ' is-neg' : '') + '"><span>预计净利' + (wasteChosen ? '' : '（未含废料处理费）') + '</span><b>' + esc(fmtMoney(profit)) + '</b></div>' +
        (wasteChosen ? '' : '<div class="rline muted"><span>按分类回收预估 −' + esc(fmtMoney(wasteEstimate)) + '，直接丢弃 ¥0</span><b>≈ ' + esc(fmtMoney(profit - wasteEstimate)) + '</b></div>') +
        '<div class="rline muted"><span>当前现金余额</span><b>' + esc(fmtMoney(state.cash)) + '</b></div>' +
      '</div>' +
      '<p class="cls-note">现金毛利 = 收入 − 备料 / 耗材 / 平台费（日结口径，和菜单页的「配方毛利」不是一回事）；净利再扣工资、房租与废料。现金不够时按缺口自动借应急款，利息 5%，本金和利息都记债。</p>' +
      '<button class="btn btn-primary cls-settle-btn" type="button" data-act="settle" data-focus="settle">日结 →</button>' +
    '</section>';
  }

  function staffStationsText(person) {
    const list = Array.isArray(person.stations) && person.stations.length
      ? person.stations.slice()
      : (person.station && person.station !== 'none' ? [person.station] : []);
    if (!list.length) return STATION_LABEL.none;
    return list.map(function (st) { return STATION_LABEL[st] || st; }).join(' + ');
  }

  function staffWageCardHtml(state) {
    const roster = (state.staff && state.staff.roster) || [];
    const closing = state.closing || {};
    const gross = Number(closing.wageGross) || roster.reduce(function (s, x) { return s + (Number(x.wage) || 0); }, 0);
    const wageDiscount = Number(closing.wageDiscount) || 0;
    const paid = Number(closing.wages) || Math.max(0, gross - wageDiscount);
    const rows = roster.map(function (s) {
      return '<div class="cls-staff-row">' +
        '<span class="cls-staff-name"><b>' + esc(s.name) + '</b><span class="hint">' + esc(roleName(s.role)) + '</span></span>' +
        '<span class="hint">' + esc(staffStationsText(s)) + ' · ' + esc(STAFF_STATUS_LABEL[s.status] || s.status) + '</span>' +
        '<b class="cls-staff-wage">' + esc(fmtMoney(s.wage)) + '</b>' +
      '</div>';
    }).join('');
    return '<section class="card cls-card">' +
      '<div class="card-head"><div><span class="label">员工工资</span></div><span class="hint">实付 ' + esc(fmtMoney(paid)) + '</span></div>' +
      (rows || emptyHint('没有员工，今天不用开工资。')) +
      (rows ? '<div class="cls-ledger cls-wage-ledger">' +
        '<div class="rline muted"><span>日薪原价合计</span><b>' + esc(fmtMoney(gross)) + '</b></div>' +
        (wageDiscount > 0 ? '<div class="rline muted"><span>店长谈薪折扣</span><b>−' + esc(fmtMoney(wageDiscount)) + '</b></div>' : '') +
        '<div class="rline strong"><span>实付工资</span><b>' + esc(fmtMoney(paid)) + '</b></div>' +
      '</div>' : '') +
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
    const source = summary && summary.reviews && summary.reviews.length ? summary.reviews : (stats.reviews || []).slice(0, 6);
    // 摘录只放真实评价；流失留言（Core.loseOrder 塞的 rating:1）不参与评分，也不混进摘录。
    const list = source.filter(function (r) { return LOST_REVIEW_TEXTS.indexOf(String((r && r.text) || '')) < 0; }).slice(0, 4);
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
    const wageGross = Number(S.wageGross != null ? S.wageGross : (state.closing && state.closing.wageGross)) || 0;
    return '<div class="receipt-card">' +
      '<div class="receipt-head">' +
        '<div><span class="receipt-shop">' + esc(state.shopName || '半糖日常') + ' · 手作茶饮</span>' +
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
        '<div class="rline strong"><span>现金毛利</span><b>' + esc(fmtMoney(grossProfit)) + '</b></div>' +
        '<div class="rline muted"><span>现金毛利率</span><b>' + grossMarginPct + '%</b></div>' +
        '<div class="rline"><span>员工工资（实付）</span><b>' + esc(fmtMoney(-wages)) + '</b></div>' +
        (wageDiscount > 0 ? '<div class="rline muted"><span>其中店长谈薪省下（原价 ' + esc(fmtMoney(wageGross)) + '）</span><b>' + esc(fmtMoney(wageDiscount)) + '</b></div>' : '') +
        '<div class="rline"><span>房租</span><b>' + esc(fmtMoney(-rent)) + '</b></div>' +
        '<div class="rline"><span>废料处理（' + esc(wasteChoice === 'recycle' ? '分类回收' : '直接丢弃') + '）</span><b>' + esc(fmtMoney(-wasteCost)) + '</b></div>' +
        (stockoutLost > 0 ? '<div class="rline"><span>缺料流失 · ' + esc(stockoutLost) + ' 位</span><b>约 ' + esc(fmtMoney(stockoutRevenue)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>总店净利</span><b>' + esc(fmtMoney(storeProfit)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店收入 · ' + branches.length + ' 家</span><b>' + esc(fmtMoney(branchIncome)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店成本</span><b>' + esc(fmtMoney(-branchCost)) + '</b></div>' : '') +
        (branches.length ? '<div class="rline"><span>分店净利</span><b>' + esc(fmtMoney(branchProfit)) + '</b></div>' : '') +
        '<div class="rline total' + (Math.round(profit) < 0 ? ' is-neg' : '') + '"><span>今日净利</span><b>' + esc(fmtMoney(profit)) + '</b></div>' +
        (loans > 0 ? '<div class="rline"><span>应急借款 · ' + esc(loans) + ' 笔</span><b>+' + esc(fmtMoney(loans * loanAmount)) + '</b></div>' : '') +
        (bankInterest > 0 ? '<div class="rline"><span>其中贷款利息</span><b>' + esc(fmtMoney(-bankInterest)) + '</b></div>' : '') +
        (bankRepaid > 0 ? '<div class="rline"><span>银行还款</span><b>' + esc(fmtMoney(-bankRepaid)) + '</b></div>' : '') +
        (bankOverdue > 0 ? '<div class="rline"><span>银行贷款逾期</span><b class="is-warn">' + esc(bankOverdue) + ' 笔</b></div>' : '') +
        (bankDebt > 0 ? '<div class="rline muted"><span>银行贷款余额</span><b>' + esc(fmtMoney(bankDebt)) + '</b></div>' : '') +
        '<div class="rline muted"><span>现金余额</span><b>' + esc(fmtMoney(state.cash)) + '</b></div>' +
        '<div class="rline muted"><span>债务</span><b>' + esc(fmtMoney(-debt)) + '</b></div>' +
      '</div>' +
      '<div class="receipt-rule dashed"></div>' +
      '<div class="receipt-foot">感谢光临 · 明天也请多关照</div>' +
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

  // 平台抽成 / 骑手费按各饮品的渠道结构分摊：只有「会产生平台费」的订单
  // （外卖单、带平台费的活动单）计入权重；平台费总额直接取 stats.platformFees，
  // 这里不重算 Core 的费率。订单明细缺失（旧存档）时返回 covered=false，UI 改标注「未分摊」。
  function drinkFeeShares(state, rows) {
    const orders = Array.isArray(state.orders) ? state.orders : [];
    const feeCampaigns = {};
    (state.campaigns || []).forEach(function (c) {
      if (c && Number(c.platformFee) > 0) feeCampaigns[c.id] = true;
    });
    const byDrink = {};
    let weightSum = 0;
    orders.forEach(function (o) {
      if (!o || o.status !== 'done' || !o.drinkId) return;
      const price = Number(o.price) || 0;
      const hit = byDrink[o.drinkId] || (byDrink[o.drinkId] = { cups: 0, deliveryCups: 0, feeWeight: 0, revenue: 0 });
      hit.cups++;
      hit.revenue += price;
      if (o.type === 'delivery') hit.deliveryCups++;
      const feeBearing = o.type === 'delivery' || (o.campaignId && feeCampaigns[o.campaignId]);
      if (feeBearing) { hit.feeWeight += price; weightSum += price; }
    });
    let covered = true;
    (rows || []).forEach(function (r) {
      const hit = byDrink[r.drinkId];
      if (!hit || hit.cups !== Number(r.cups)) covered = false;
    });
    return { byDrink: byDrink, weightSum: weightSum, covered: covered };
  }

  function drinkRowsWithFees(state, summary) {
    const base = drinkSalesOf(state, summary);
    const C = core();
    const stats = state.stats || {};
    const S = summary || {};
    const platformFees = Number(S.platformFees != null ? S.platformFees : stats.platformFees) || 0;
    const shares = drinkFeeShares(state, base);
    const revenueSum = base.reduce(function (s, r) { return s + (Number(r.revenue) || 0); }, 0);
    const allocated = shares.covered && (shares.weightSum > 0 || platformFees === 0);
    const rows = base.map(function (r) {
      const hit = shares.byDrink[r.drinkId] || { cups: 0, deliveryCups: 0, feeWeight: 0, revenue: 0 };
      const recipeCost = Number(r.cost) || 0;
      const packUnit = C && typeof C.drinkCost === 'function' && typeof C.foodCost === 'function'
        ? Math.max(0, Number(C.drinkCost(r.drinkId, true)) - Number(C.foodCost(r.drinkId)))
        : 0;
      const packaging = shares.covered ? hit.deliveryCups * packUnit : 0;
      let fee = 0;
      if (allocated && platformFees > 0) {
        fee = shares.weightSum > 0
          ? platformFees * hit.feeWeight / shares.weightSum
          : (revenueSum > 0 ? platformFees * (Number(r.revenue) || 0) / revenueSum : 0);
      }
      const revenue = Number(r.revenue) || 0;
      const gross = revenue - recipeCost - packaging - fee;
      return {
        drinkId: r.drinkId, cups: Number(r.cups) || 0, revenue: revenue,
        recipeCost: recipeCost, packaging: packaging, fee: fee,
        deliveryCups: hit.deliveryCups,
        gross: gross, marginPct: revenue > 0 ? gross / revenue : 0
      };
    }).sort(function (a, b) { return b.gross - a.gross; });
    return { rows: rows, allocated: allocated, platformFees: platformFees };
  }

  function drinkSalesCardHtml(state, summary) {
    const info = drinkRowsWithFees(state, summary);
    const rows = info.rows.slice(0, 6);
    if (!rows.length) return '';
    const body = rows.map(function (r) {
      const pct = Math.round((Number(r.marginPct) || 0) * 100);
      const detail = '实收 ' + fmtMoney(r.revenue) + ' · 配方 ' + fmtMoney(-r.recipeCost) +
        (info.allocated ? ' · 包装 ' + fmtMoney(-r.packaging) + ' · 平台分摊 ' + fmtMoney(-r.fee) : '');
      return '<div class="cls-drink-row">' +
        '<div class="cls-drink-head">' +
          '<span class="cls-drink-name"><b>' + esc(drinkName(r.drinkId)) + '</b><span class="hint">' + esc(r.cups) + ' 杯' +
            (r.deliveryCups ? ' · 外卖 ' + esc(r.deliveryCups) : '') + '</span></span>' +
          '<b class="cls-drink-gross' + (r.gross < 0 ? ' is-neg' : '') + '">' + esc(fmtMoney(r.gross)) + ' · ' + pct + '%</b>' +
        '</div>' +
        '<div class="cls-drink-detail">' + esc(detail) + '</div>' +
      '</div>';
    }).join('');
    return '<section class="card side-card">' +
      '<div class="card-head"><span class="label">单品毛利</span><span class="hint">' +
        (info.allocated ? '已分摊平台费用' : '未分摊平台费用') + '</span></div>' +
      body +
      '<p class="side-note">' + (info.allocated
        ? '平台抽成与骑手费按各饮品的外卖 / 活动实收占比分摊（合计 ' + esc(fmtMoney(info.platformFees)) + '）；配方成本与外卖包装取自 Core。'
        : '缺少订单明细（可能来自旧存档），这里只扣配方成本，平台费用未分摊。') + '</p>' +
    '</section>';
  }

  // 「菜单预计毛利 vs 今日实际毛利」对账：预计值用开门时排定的订单（service.plan），
  // 实际值用今天出杯的实收 − 配方成本，两者都是配方口径；再和日结的现金毛利对照。
  function grossCompareCardHtml(state, summary) {
    const C = core();
    const S = summary || {};
    const stats = state.stats || {};
    const plan = (state.service && Array.isArray(state.service.plan)) ? state.service.plan : [];
    let plannedGross = 0;
    plan.forEach(function (item) {
      if (!item || !item.drinkId) return;
      const cost = C && typeof C.foodCost === 'function' ? Number(C.foodCost(item.drinkId)) || 0 : 0;
      plannedGross += (Number(item.price) || 0) - cost;
    });
    const rows = drinkSalesOf(state, summary);
    const actualGross = rows.reduce(function (s, r) { return s + (Number(r.gross) || 0); }, 0);
    const actualCups = rows.reduce(function (s, r) { return s + (Number(r.cups) || 0); }, 0);
    const income = Number(S.income != null ? S.income : (Number(stats.revenue) || 0) + (Number(stats.tips) || 0)) || 0;
    const prepCost = Number(S.prepCost != null ? S.prepCost : stats.prepCost) || 0;
    const serveCost = Number(S.serveCost != null ? S.serveCost : stats.serveCost) || 0;
    const campaignCost = Number(S.campaignCost != null ? S.campaignCost : stats.campaignCost) || 0;
    const platformFees = Number(S.platformFees != null ? S.platformFees : stats.platformFees) || 0;
    const cashGross = Number(S.grossProfit != null ? S.grossProfit : income - (prepCost + serveCost + campaignCost + platformFees)) || 0;
    const lost = Number(S.lost != null ? S.lost : stats.lost) || 0;
    const stockoutLost = Number(S.stockoutLost != null ? S.stockoutLost : stats.stockoutLost) || 0;
    const gapPlan = actualGross - plannedGross;
    const gapCash = cashGross - actualGross;
    const line = function (label, value, cls, note) {
      return '<div class="rline' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + (note ? '<em>' + esc(note) + '</em>' : '') + '</span><b>' + esc(value) + '</b></div>';
    };
    return '<section class="card side-card cls-compare">' +
      '<div class="card-head"><span class="label">菜单预计毛利 vs 今日实际毛利</span><span class="hint">配方口径对账</span></div>' +
      '<div class="cls-ledger">' +
        (plan.length
          ? line('预计配方毛利', fmtMoney(plannedGross), '', '按开门排定的 ' + plan.length + ' 单')
          : line('预计配方毛利', '—', 'muted', '今天没有排单记录')) +
        line('实际配方毛利', fmtMoney(actualGross), 'strong', '实收 ' + actualCups + ' 杯 − 配方成本') +
        (plan.length
          ? line('差额', (gapPlan >= 0 ? '+' : '') + fmtMoney(gapPlan), 'muted',
              '流失 ' + lost + ' 位' + (stockoutLost ? '（缺料 ' + stockoutLost + ' 位）' : ''))
          : '') +
        line('现金毛利（日结口径）', fmtMoney(cashGross), 'strong', '收入 − 备料 / 耗材 / 平台 / 活动') +
        line('配方 → 现金', (gapCash >= 0 ? '+' : '') + fmtMoney(gapCash), 'muted',
          '备料结余与损耗、包装、平台费、小费与配送费') +
      '</div>' +
      '<p class="side-note">配方毛利 = 售价 − 配方成本，不含平台抽成 / 包装 / 损耗；现金毛利是日结实际到手的钱，两者差额就是损耗与渠道成本。</p>' +
    '</section>';
  }

  // ---------------------------------------------------------------
  // 趋势图（内联 SVG，零外部依赖）
  // ---------------------------------------------------------------
  function sparkSvg(values, color, label) {
    const w = 240;
    const h = 38;
    const pad = 4;
    const n = values.length;
    if (!n) return '';
    let min = Math.min.apply(null, values);
    let max = Math.max.apply(null, values);
    if (min === max) { min -= 1; max += 1; }
    const span = max - min;
    const x = function (i) { return n === 1 ? w / 2 : pad + (w - pad * 2) * (i / (n - 1)); };
    const y = function (v) { return h - pad - (h - pad * 2) * ((v - min) / span); };
    const pts = values.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
    const zeroLine = (min < 0 && max > 0)
      ? '<line class="cls-spark-zero" x1="0" x2="' + w + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" vector-effect="non-scaling-stroke"></line>'
      : '';
    return '<svg class="cls-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + '">' +
      zeroLine +
      '<polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline>' +
    '</svg>';
  }

  function trendCardHtml(state) {
    const history = Array.isArray(state.dayHistory) ? state.dayHistory : [];
    const range = TREND_RANGES.indexOf(trendRange) >= 0 ? trendRange : 15;
    const rangeButtons = TREND_RANGES.map(function (n) {
      return '<button type="button" class="cls-trend-range' + (n === range ? ' is-active' : '') + '"' +
        ' data-act="trend-range" data-range="' + n + '" data-focus="trend-' + n + '">' + n + ' 天</button>';
    }).join('');
    if (!history.length) {
      return '<section class="card side-card cls-trend">' +
        '<div class="card-head"><span class="label">近 ' + range + ' 天趋势</span><span class="cls-trend-ranges">' + rangeButtons + '</span></div>' +
        '<p class="side-note">还没有日结记录，明天再来看趋势。</p>' +
      '</section>';
    }
    const rows = history.slice(-range);
    const firstDay = Number(rows[0].day) || 0;
    const lastDay = Number(rows[rows.length - 1].day) || 0;
    const series = [
      { key: 'revenue', label: '营收', color: '#f2b441', fmt: function (v) { return fmtMoney(v); } },
      { key: 'profit', label: '净利', color: '#3fa796', fmt: function (v) { return fmtMoney(v); } },
      { key: 'rep', label: '口碑', color: '#5b8fd6', fmt: function (v) { return Math.round(v) + ' / 100'; } },
      { key: 'lost', label: '流失', color: '#d9536f', fmt: function (v) { return Math.round(v) + ' 位'; } }
    ];
    const body = series.map(function (s) {
      const values = rows.map(function (r) { return Number(r[s.key]) || 0; });
      const latest = values[values.length - 1];
      const min = Math.min.apply(null, values);
      const max = Math.max.apply(null, values);
      return '<div class="cls-trend-row">' +
        '<div class="cls-trend-meta"><b>' + esc(s.label) + '</b><span>' + esc(s.fmt(latest)) + '</span></div>' +
        sparkSvg(values, s.color, s.label + '趋势：' + s.fmt(min) + ' 至 ' + s.fmt(max)) +
        '<div class="cls-trend-foot"><span>最低 ' + esc(s.fmt(min)) + '</span><span>最高 ' + esc(s.fmt(max)) + '</span></div>' +
      '</div>';
    }).join('');
    return '<section class="card side-card cls-trend">' +
      '<div class="card-head"><span class="label">近 ' + rows.length + ' 天趋势</span><span class="cls-trend-ranges">' + rangeButtons + '</span></div>' +
      '<p class="cls-trend-span">第 ' + esc(firstDay) + ' 天 – 第 ' + esc(lastDay) + ' 天 · 每天日结各记一条</p>' +
      '<div class="cls-trend-rows">' + body + '</div>' +
      '<p class="side-note">数据来自 state.dayHistory（最多保留 120 天）。</p>' +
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
    // 结业改由准备页主动触发，日结页永远是「下一天」。
    const nextLabel = '下一天 · 第 ' + (Number(state.day) + 1) + ' 天 →';
    const tips = [
      '现金见底会自动借应急款，利息 5%，记得看债务。',
      '今天的差评会拖明天客流。口味、速度、服务、性价比，哪项低先补哪项。',
      '设备升级和研发不是摆设，明天就能少等一会儿。'
    ][Number(state.day) % 3];
    return '<div class="settle-side">' +
      '<div class="settle-grade"><b>' + esc(grade) + '</b><span>' + esc(GRADE_TITLE[grade] || '') + ' · 日结</span>' +
        '<span class="grade-stamp">今日打烊</span></div>' +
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
        '<p class="side-note">' + esc(starsForRep(state.rep)) + ' · 平台评分影响外卖单量。平均评分只算已出杯的评价，流失留言不计入。</p>' +
      '</section>' +
      trendCardHtml(state) +
      grossCompareCardHtml(state, summary) +
      repPartsCardHtml(state) +
      drinkSalesCardHtml(state, summary) +
      '<section class="card side-card">' +
        '<div class="card-head"><span class="label">评价摘录</span><span class="hint">最近 ' + esc(rv.total) + ' 条（上限 ' + REVIEW_KEEP + '）</span></div>' +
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
  function gradeScoreOf(state) {
    const C = core();
    if (C && typeof C.gradeScore === 'function') {
      try {
        const g = C.gradeScore(state);
        if (g && g.parts) return g;
      } catch (e) { console.error(e); }
    }
    return null;
  }

  // 分项满分：只读 Data.BALANCE.grade 的权重（与 Core.gradeScore 同一份配置），不在这里重算得分。
  function gradePartRows(state, g) {
    const cfg = (data().BALANCE || {}).grade || {};
    const w = function (key, fallback) {
      const v = Number(cfg[key]);
      return Number.isFinite(v) ? v : fallback;
    };
    const ps = state.platforms || {};
    const platformOn = ['blue', 'yellow'].some(function (id) { return ps[id] && ps[id].enabled; });
    const netWorth = (Number(state.cash) || 0) - (Number(g.debt) || 0);
    const rows = [
      { key: 'stars', max: 5 * w('starWeight', 3), actual: g.stars + ' 星' },
      { key: 'rep', max: w('repWeight', 3), actual: '口碑 ' + Math.round(Number(state.rep) || 0) + ' / 100' },
      { key: 'margin', max: w('marginWeight', 8), actual: '净利率 ' + Math.round((Number(g.margin) || 0) * 100) + '%' },
      { key: 'loss', max: w('lossWeight', 10), actual: '流失率 ' + Math.round((Number(g.lossRate) || 0) * 100) + '%' },
      { key: 'scale', max: w('dailyProfitWeight', 53), actual: '日均 ' + fmtMoney(g.dailyProfit) },
      { key: 'platform', max: platformOn ? 2 * w('platformWeight', 3) : 0, actual: platformOn ? '已开通平台' : '未开通平台' },
      { key: 'netWorth', max: w('netWorthWeight', 5), actual: '净资产 ' + fmtMoney(netWorth) },
      { key: 'debt', max: 0, actual: Number(g.debt) > 0 ? '负债 ' + fmtMoney(g.debt) : '无负债' }
    ];
    return rows.map(function (r) {
      const score = Number(g.parts[r.key]) || 0;
      const ratio = r.max > 0 ? Math.max(0, Math.min(1, score / r.max)) : 0;
      return {
        key: r.key, label: PART_LABEL[r.key] || r.key, actual: r.actual, max: r.max, score: score,
        ratio: ratio, skipped: r.key === 'platform' && !(r.max > 0)
      };
    });
  }

  function dynamicStorySentence(state, g) {
    const rows = gradePartRows(state, g).filter(function (r) { return !r.skipped; });
    if (Number(g.parts.debt) < 0) return PART_WEAK.debt;
    if (!rows.length) return '';
    const sorted = rows.slice().sort(function (a, b) { return a.ratio - b.ratio; });
    const weakest = sorted[0];
    const strongest = sorted[sorted.length - 1];
    if (weakest.ratio <= .5 && PART_WEAK[weakest.key]) return PART_WEAK[weakest.key];
    if (strongest.ratio >= .6 && PART_STRONG[strongest.key]) return PART_STRONG[strongest.key];
    return PART_WEAK[weakest.key] || '';
  }

  function gradePartsHtml(state, g) {
    const rows = gradePartRows(state, g);
    const body = rows.map(function (r) {
      if (r.skipped) {
        return '<div class="cert-part is-off"><span class="cert-part-name">' + esc(r.label) + '</span>' +
          '<span class="cert-part-actual">' + esc(r.actual) + '</span>' +
          '<b class="cert-part-score">不计分</b></div>';
      }
      return '<div class="cert-part' + (r.score < 0 ? ' is-neg' : '') + '">' +
        '<span class="cert-part-name">' + esc(r.label) + '</span>' +
        '<span class="cert-part-actual">' + esc(r.actual) + '</span>' +
        '<i class="cert-part-bar"><b style="width:' + Math.round(r.ratio * 100) + '%"></b></i>' +
        '<b class="cert-part-score">' + (r.score > 0 ? '+' : '') + esc(String(r.score)) + (r.max > 0 ? ' / ' + esc(String(r.max)) : '') + '</b>' +
      '</div>';
    }).join('');
    return '<div class="cert-parts">' +
      '<div class="cert-parts-head"><span class="label">评级分项得分</span><span class="hint">总分 ' + esc(String(g.score)) + ' · 满分 100</span></div>' +
      body +
      (g.capped ? '<p class="cert-cap">累计净利为负或仍有未还债务：评级最高只能拿 A。</p>' : '') +
      '<p class="side-note">分项与总分都来自 Core.gradeScore()，按累计数据计算，和具体经营了多少天无关。</p>' +
    '</div>';
  }

  function endingHtml(state) {
    const C = core();
    let grade = 'C';
    if (C && typeof C.grade === 'function') {
      try { grade = C.grade(state); } catch (e) { grade = 'C'; }
    }
    const g = gradeScoreOf(state);
    if (g && g.grade) grade = g.grade;
    const totals = state.totals || {};
    const served = Number(totals.served) || 0;
    const revenue = Number(totals.revenue) || 0;
    const profit = Number(totals.profit) || 0;
    const losses = Number(totals.losses) || 0;
    const days = Number(totals.days) || 0;
    const debt = Number(g && g.debt != null ? g.debt : state.debt) || 0;
    const platform = platformScore(state);
    const avgStars = starsForRep(state.rep);
    const base = (GRADE_STORY[grade] || GRADE_STORY.C).replace(/半糖日常/g, state.shopName || '半糖日常');
    const dynamic = g ? dynamicStorySentence(state, g) : '';
    const tail = days > 0
      ? '这 ' + days + ' 天你端出 ' + served + ' 杯奶茶，总营业额 ' + fmtMoney(revenue) + '，净利 ' + fmtMoney(profit) +
        (debt > 0 ? '，还背着 ' + fmtMoney(debt) + ' 债务。' : '，账本终于有了余额。')
      : '这家店还没结算过一天，账本还是空的。';
    const story = [base, dynamic, tail].filter(Boolean).join(' ');
    const stat = function (label, value, unit) {
      return '<div class="cert-stat"><span>' + esc(label) + '</span><b>' + esc(value) + '</b>' + (unit ? '<em>' + esc(unit) + '</em>' : '') + '</div>';
    };
    return '<div class="ending-wrap">' +
      '<div class="cert">' +
        '<div class="cert-top"><span class="cert-kicker">' + esc(state.shopName || '半糖日常') + ' · 经营总评</span><span class="cert-seal">结业</span></div>' +
        '<div class="cert-main">' +
          '<div class="grade-badge"><span>' + esc(grade) + '</span><small>最终评级</small></div>' +
          '<div class="cert-copy">' +
            '<h1>' + esc(GRADE_TITLE[grade] || '街角小店') + '</h1>' +
            '<p class="cert-story">' + esc(story) + '</p>' +
            '<div class="cert-stars">' + avgStars + '<span>口碑 ' + Math.round(state.rep) + ' / 100</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="cert-stats">' +
          stat('结业于', '第 ' + (Number(state.day) || 1) + ' 天') +
          stat('经营天数', days, '天') +
          stat('服务人次', served, '杯') +
          stat('总营业额', fmtMoney(revenue)) +
          stat('总净利', fmtMoney(profit)) +
          stat('流失订单', losses, '单') +
          stat('最终现金', fmtMoney(state.cash)) +
          stat('债务', fmtMoney(debt)) +
          stat('平台评分', platform ? platform.avg.toFixed(1) : '—') +
        '</div>' +
        (g ? gradePartsHtml(state, g) : '') +
        '<div class="cert-actions">' +
          '<button class="btn btn-primary" type="button" data-act="endless" data-focus="endless">继续经营</button>' +
          '<button class="btn" type="button" data-act="new-game" data-focus="new-game">再开一家</button>' +
          '<button class="btn" type="button" data-act="home" data-focus="home">回到标题</button>' +
        '</div>' +
        '<p class="cert-note">结业不是删档：点「继续经营」会回到第 ' + esc(state.day) + ' 天的准备阶段，当天的备料和天气都还在。</p>' +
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
    // Core 已经没有「到期强制结局」，结业只在准备页主动触发。
    afterChange('第 ' + state.day + ' 天开始，先准备原料再开门。');
  }

  function newGame() {
    const a = app();
    if (!a || typeof a.newGame !== 'function') { toast('请刷新页面，从标题页新开一家'); return; }
    try { a.newGame(); } catch (err) { console.error(err); toast('重开失败：' + (err.message || err)); }
  }

  // 继续经营：结业只是 Core.retire() 把 phase 改成 'ending'（外加一个标记位），
  // Core 没有「撤销结业」入口；而 Core.nextDay() 会把天数 +1、清空备料并重掷天气，
  // 等于白白跳过一整天。这里把 phase 原样改回 'prep'：天数、备料、天气都保持不变。
  function endless() {
    const state = stateNow();
    if (!state) { toast('没有存档'); return; }
    if (state.phase !== 'ending') { toast('现在不是结局阶段'); return; }
    state.phase = 'prep';
    afterChange('回到第 ' + state.day + ' 天的准备阶段，继续经营。');
  }

  function doBackToTitle() {
    const a = app();
    if (a && typeof a.save === 'function') { try { a.save(); } catch (e) { console.warn(e); } }
    if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
      window.location.reload();
    } else {
      toast('请刷新页面回到标题');
    }
  }

  function backToTitle() {
    const state = stateNow();
    openDialog('home',
      '<h3 class="mt-dlg-title">回到标题？</h3>' +
      '<p class="mt-dlg-text">会先存一次档，再回到标题页。存档不会丢，之后可以点「继续经营」回来。</p>' +
      (state ? '<p class="mt-dlg-meta">第 ' + esc(state.day) + ' 天 · ' + esc(state.shopName || '半糖日常') + '</p>' : '') +
      '<div class="mt-dlg-actions">' +
        '<button type="button" class="btn btn-sm" data-dlg-act="cancel" data-dlg-focus>再看看</button>' +
        '<button type="button" class="btn btn-sm btn-primary" data-dlg-act="confirm">存档并回标题</button>' +
      '</div>');
  }

  // ---------------------------------------------------------------
  // 游戏内对话框（替代 window.confirm）
  // 日结 / 结局页每 250ms 会重写 root.innerHTML，所以对话框挂在 document.body 上。
  // ---------------------------------------------------------------
  function ensureDialog() {
    if (dialogEl && typeof document !== 'undefined' && document.body && document.body.contains(dialogEl)) return dialogEl;
    if (typeof document === 'undefined' || !document.body) return null;
    const el = document.createElement('div');
    el.className = 'mt-dlg-mask';
    el.hidden = true;
    el.addEventListener('click', onDialogClick);
    el.addEventListener('keydown', onDialogKey);
    document.body.appendChild(el);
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
    return true;
  }

  function closeDialog() {
    dialogKind = null;
    if (dialogEl) { dialogEl.hidden = true; dialogEl.innerHTML = ''; }
  }

  function onDialogClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('[data-dlg-act]');
    if (!btn) {
      if (target === dialogEl) closeDialog();
      return;
    }
    const act = btn.getAttribute('data-dlg-act');
    if (act === 'cancel') { closeDialog(); return; }
    if (act === 'confirm') {
      const kind = dialogKind;
      closeDialog();
      if (kind === 'home') doBackToTitle();
    }
  }

  function onDialogKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); closeDialog(); }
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
      if (act === 'trend-range') {
        const n = Number(btn.getAttribute('data-range'));
        if (TREND_RANGES.indexOf(n) >= 0) { trendRange = n; refreshSelf(); }
        return;
      }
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
    // 对话框只属于结局页；离开结局阶段（例如点了「继续经营」）就收起。
    if (dialogKind && state.phase !== 'ending') closeDialog();
    if (pointerDown) return;
    const html = state.phase === 'ending' ? endingHtml(state) : settleHtml(state);
    lastSettleHtml = paint(settleRoot, html, lastSettleHtml);
  }

  window.MT = window.MT || {};
  window.MT.UI = window.MT.UI || {};
  window.MT.UI.Closing = { init: init, render: render, renderSettle: renderSettle };
})();
