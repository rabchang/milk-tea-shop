(function () {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  let mounted = false;
  let lastFocus = null;

  function data() { return (window.MT && window.MT.Data) || {}; }
  function core() { return (window.MT && window.MT.Core) || null; }
  function labels() { return data().LABELS || {}; }

  function mountScenes() {
    if (mounted) return;
    const tpl = document.getElementById('scene-template');
    if (!tpl) return;
    $$('.scene-mount').forEach(mount => {
      if (!mount.childElementCount) mount.appendChild(tpl.content.cloneNode(true));
    });
    mounted = true;
    initStage();
    initScene();
  }

  // 金额口径（全站唯一实现）：小于 ¥100 的小额保留一位小数 —— 单价、配方成本、
  // 平台费这类要看清零头；¥100 及以上取整并加千分位 —— 现金、日结、工资这类大额。
  // setup / service / closing 里的兜底分支与这里保持同一套规则。
  const MONEY_SMALL = 100;
  function fmtMoney(n) {
    const v = Number(n) || 0;
    const abs = Math.abs(v);
    if (abs < MONEY_SMALL) {
      const r = Math.round(abs * 10) / 10;
      const sign = v < 0 && r > 0 ? '−' : '';
      if (r >= MONEY_SMALL) return sign + '¥' + String(Math.round(r)); // 99.95 这类进位
      return sign + '¥' + (Number.isInteger(r) ? String(r) : r.toFixed(1));
    }
    const r = Math.round(abs);
    const sign = v < 0 && r > 0 ? '−' : '';
    return sign + '¥' + r.toLocaleString('zh-CN');
  }

  function timeText(minute) {
    const m = Math.max(0, Math.floor(minute || 0));
    const h = Math.floor(m / 60) % 24;
    const mm = m % 60;
    return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }

  function starsFor(rep) {
    const full = Math.max(0, Math.min(5, Math.round((rep || 0) / 20)));
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }

  function weatherName(id) {
    const w = (data().WEATHERS || []).find(x => x.id === id);
    return w ? w.name : '晴';
  }

  function num(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function escapeHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function uniq(list) { return Array.from(new Set(list)); }
  function staffStationsOf(person) {
    if (!person) return [];
    if (Array.isArray(person.stations) && person.stations.length) return person.stations;
    return person.station && person.station !== 'none' ? [person.station] : [];
  }
  function drinkDef(id) { return (data().DRINKS || []).find(x => x && x.id === id) || null; }
  function ingredientName(id) {
    const item = (data().INGREDIENTS || []).find(x => x && x.id === id);
    return item ? item.name : '';
  }
  function signed(n) {
    const v = Math.round(num(n, 0) * 10) / 10;
    if (!v) return '0';
    return (v < 0 ? '−' : '+') + Math.abs(v);
  }
  function trimNum(n) {
    const v = Math.round(num(n, 0) * 10) / 10;
    return String(v);
  }

  const CREW_LABEL = { prep: '备料', maker: '制茶', packer: '打包', rider: '外送', manager: '管理' };
  const STATUS_LABEL = { idle: '空闲', working: '在忙', break: '休息' };
  const STATION_LABEL = { tea: '茶炉', pearl: '珍珠锅', steam: '蒸锅', fruit: '水果台', foam: '奶盖台' };
  const PLATFORM_LABEL = { blue: '小蓝', yellow: '小黄' };
  // core 的出错标签是「哪一项错了」，这里翻成人话。
  const ERROR_TEXT = { '奶基': '奶基放错了', '小料': '小料放错了', '糖度': '糖度不对', '冰量': '冰量不对', '茶底': '茶底放错了' };
  const RATING_REASON = { late: '超时', cancelled: '退单', lost: '流失', error: '出品有误', recover: '恢复' };
  // 与 core 的疲劳阈值一致：<40 变慢且更容易出错，<20 更慢。
  const TIRED_AT = 40;
  const EXHAUSTED_AT = 20;
  const MAX_GUESTS = 3;
  const MAX_FLOATERS = 6;
  const MAX_NOTES = 3;

  function sceneTimeClass(minute) {
    const m = num(minute, 0);
    if (m < 660) return 'is-morning';
    if (m < 960) return 'is-noon';
    if (m < 1200) return 'is-evening';
    return 'is-night';
  }
  function sceneWeatherClass(id) {
    return 'is-' + (String(id || 'sunny').replace(/[^a-z]/g, '') || 'sunny');
  }
  function weatherParticles(id) {
    const count = id === 'rain' ? 14 : id === 'cold' ? 12 : id === 'heat' ? 4 : id === 'cloudy' ? 3 : 5;
    let out = '';
    for (let i = 0; i < count; i++) out += '<i style="--i:' + i + '"></i>';
    return out;
  }

  // ---------------------------------------------------------------
  // 店景反馈层：顾客气泡 / 飘字 / 备注 / 黑板 / 挂钟
  // ---------------------------------------------------------------
  const stage = {
    ready: false, customer: null, bubble: null, avatar: null, name: null,
    patience: null, fill: null, notes: null, fx: null,
    orderId: '', pct: -1, tier: '', hurry: false
  };
  const floaters = [];
  const notes = [];

  // index.html 里这三块带 hidden（历史遗留的死 DOM），运行时解除；
  // 之后是否显示完全由 updateStage / onEvents 控制。
  function initStage() {
    if (stage.ready) return;
    const customer = document.getElementById('stage-customer');
    const notesEl = document.getElementById('stage-notes');
    const fx = document.getElementById('serve-fx');
    if (!customer && !notesEl && !fx) return;
    stage.customer = customer;
    stage.notes = notesEl;
    stage.fx = fx;
    stage.bubble = document.getElementById('stage-bubble');
    stage.avatar = document.getElementById('stage-avatar');
    stage.name = document.getElementById('stage-name');
    stage.patience = document.getElementById('patience-mini');
    stage.fill = document.getElementById('patience-mini-fill');
    if (notesEl) notesEl.hidden = false;
    if (fx) fx.hidden = false;
    if (customer) customer.hidden = true; // 没有客人时不占位
    stage.ready = true;
  }

  function freeSlot(list, max) {
    for (let i = 0; i < max; i++) {
      if (!list.some(entry => entry.slot === i)) return i;
    }
    const oldest = list.shift();
    if (!oldest) return 0;
    clearTimeout(oldest.timer);
    if (oldest.el.parentNode) oldest.el.parentNode.removeChild(oldest.el);
    return oldest.slot;
  }

  // 飘字：可叠加（各占一个槽位）、自动消失、不拦截点击。
  function floatText(text, kind) {
    if (!stage.fx || !text) return;
    const slot = freeSlot(floaters, MAX_FLOATERS);
    const el = document.createElement('span');
    el.className = 'serve-float is-' + (kind || 'info');
    el.style.setProperty('--slot', String(slot));
    el.textContent = text;
    stage.fx.appendChild(el);
    const entry = { el, slot, timer: 0 };
    entry.timer = setTimeout(() => {
      const i = floaters.indexOf(entry);
      if (i >= 0) floaters.splice(i, 1);
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2000);
    floaters.push(entry);
  }

  function pushNote(title, sub, kind) {
    if (!stage.notes || !title) return;
    const slot = freeSlot(notes, MAX_NOTES);
    const el = document.createElement('div');
    el.className = 'stage-note ' + (kind || '');
    el.style.setProperty('--slot', String(slot));
    el.innerHTML = '<b>' + escapeHtml(title) + '</b>' + (sub ? '<span>' + escapeHtml(sub) + '</span>' : '');
    stage.notes.appendChild(el);
    const entry = { el, slot, timer: 0 };
    entry.timer = setTimeout(() => {
      const i = notes.indexOf(entry);
      if (i >= 0) notes.splice(i, 1);
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2300);
    notes.push(entry);
  }

  function patiencePct(order) {
    const max = Math.max(1, num(order && order.patienceMax, 0));
    return Math.round(clamp(num(order && order.patience, 0) / max, 0, 1) * 100);
  }
  function patienceTier(pct) { return pct > 50 ? '' : pct >= 20 ? 'is-mid' : 'is-low'; }

  // 排队客人按「剩余耐心」升序：谁最着急谁排前面（不是到达顺序）。
  function urgentWalkins(state) {
    if (!state || state.phase !== 'service') return [];
    return (state.orders || [])
      .filter(o => o && o.type === 'walkin' && (o.status === 'queued' || o.status === 'making'))
      .sort((a, b) => num(a.patience, 0) - num(b.patience, 0) || num(a.createdAt, 0) - num(b.createdAt, 0));
  }

  function bubbleText(order) {
    const d = drinkDef(order.drinkId);
    const L = labels();
    const cup = order.targetCup || {};
    const bits = [];
    const ice = L.ICE && cup.ice ? L.ICE[cup.ice] : '';
    if (ice) bits.push(ice);
    const sugar = L.SUGAR && cup.sugar != null ? L.SUGAR[cup.sugar] : '';
    if (sugar) bits.push(sugar);
    return '一杯' + (d ? d.name : '奶茶') + (bits.length ? '，' + bits.join('、') : '');
  }

  function updateStage(state) {
    if (!stage.ready || !stage.customer) return;
    const order = urgentWalkins(state)[0] || null;
    if (!order) {
      if (!stage.customer.hidden) stage.customer.hidden = true;
      stage.orderId = '';
      return;
    }
    if (stage.customer.hidden) stage.customer.hidden = false;
    const c = order.customer || {};
    if (order.id !== stage.orderId) {
      stage.orderId = order.id;
      const art = (window.MTArt || {});
      if (stage.avatar) stage.avatar.innerHTML = art.avatar ? art.avatar(c.avatar) : '';
      if (stage.name) stage.name.textContent = c.name || '客人';
      if (stage.bubble) stage.bubble.textContent = bubbleText(order);
      stage.customer.classList.toggle('is-vip', !!c.vip);
      // 换人时耐心条直接就位，不要从上一位客人的宽度滑过来。
      if (stage.fill) {
        stage.fill.style.transition = 'none';
        stage.pct = -1;
        void stage.fill.offsetWidth;
        stage.fill.style.transition = '';
      }
    }
    // 耐心条原地改宽度：节点不重建，CSS transition 才播得起来。
    const pct = patiencePct(order);
    if (stage.fill && pct !== stage.pct) {
      stage.fill.style.width = pct + '%';
      stage.pct = pct;
      if (stage.patience) stage.patience.setAttribute('aria-label', '耐心 ' + pct + '%');
    }
    const tier = patienceTier(pct);
    if (stage.patience && tier !== stage.tier) {
      stage.patience.classList.remove('is-mid', 'is-low');
      if (tier) stage.patience.classList.add(tier);
      stage.tier = tier;
    }
    const hurry = pct < 20;
    if (hurry !== stage.hurry) {
      stage.customer.classList.toggle('is-hurry', hurry);
      stage.hurry = hurry;
    }
  }

  // ---------------------------------------------------------------
  // 挂钟与黑板：模板 SVG 里没有 id/class，初始化时按坐标认一次，之后只改属性。
  // ---------------------------------------------------------------
  const scene = {
    ready: false, minuteHands: [], hourHands: [], clockTexts: [],
    chalkNames: [], chalkPrices: [], chalkLines: [], chalkHours: [],
    minDeg: null, hourDeg: null, caption: '',
    chalkName: '', chalkPrice: '', chalkLine: '', chalkHoursText: ''
  };

  function initScene() {
    if (scene.ready) return;
    const mounts = $$('.scene-mount');
    if (!mounts.length) return;
    for (const mount of mounts) {
      const svg = mount.querySelector('svg');
      if (!svg) continue;
      // 两根指针都从表心 (386,212) 出发；竖直那根是分针。
      const hands = $$('line', svg).filter(l => l.getAttribute('x1') === '386' && l.getAttribute('y1') === '212');
      for (const hand of hands) {
        if (hand.getAttribute('x2') === '386') scene.minuteHands.push(hand);
        else scene.hourHands.push(hand);
      }
      const clockGroup = hands.length ? hands[0].parentNode : null;
      const caption = clockGroup ? clockGroup.querySelector('text') : null;
      if (caption) scene.clockTexts.push(caption);

      const name = svg.querySelector('.chalk-name');
      const price = svg.querySelector('.chalk-price');
      if (name) scene.chalkNames.push(name);
      if (price) scene.chalkPrices.push(price);
      const board = name ? name.parentNode : null;
      if (board) {
        const priceY = price ? num(price.getAttribute('y'), 0) : 0;
        const extras = $$('text', board)
          .filter(t => t !== name && t !== price)
          .map(t => ({ el: t, y: num(t.getAttribute('y'), 0) }))
          .filter(t => t.y > priceY)
          .sort((a, b) => a.y - b.y);
        if (extras.length) scene.chalkLines.push(extras[0].el);
        if (extras.length > 1) scene.chalkHours.push(extras[extras.length - 1].el);
      }
    }
    scene.ready = true;
  }

  function clockCaption(state) {
    const phase = state && state.phase;
    if (phase === 'prep') return '准备中';
    if (phase === 'service') return '营业中';
    if (phase === 'closing') return '打烊中';
    if (phase === 'settle' || phase === 'ending') return '日结';
    return '营业中';
  }

  function openHoursText() {
    const B = data().BALANCE || {};
    return timeText(num(B.openMinute, 600)) + ' — ' + timeText(num(B.closeMinute, 1200));
  }

  function recipeLine(drinkId) {
    const C = core();
    const d = drinkDef(drinkId);
    if (!d) return '';
    let target = null;
    try {
      target = C && typeof C.targetForDrink === 'function' ? C.targetForDrink(drinkId, null) : null;
    } catch (err) { target = null; }
    if (!target) {
      const r = d.recipe || {};
      target = { tea: r.tea, milk: r.milk, foam: r.foam, fruit: r.fruit, toppings: r.toppings || [], syrup: r.syrup };
    }
    const ids = [];
    if (target.tea) ids.push(target.tea);
    if (target.milk) ids.push(target.milk);
    if (target.foam) ids.push(target.foam);
    if (target.fruit) ids.push(target.fruit);
    for (const t of (target.toppings || [])) if (t) ids.push(t);
    const syrup = target.syrup;
    if (Array.isArray(syrup)) for (const s of syrup) if (s) ids.push(s);
    else if (syrup) ids.push(syrup);
    return uniq(ids).map(ingredientName).filter(Boolean).join(' · ');
  }

  // 今日主推：在售饮品里 drinkAffinity（天气/事件偏好）最高的那款。
  function featuredDrink(state) {
    const C = core();
    if (!C || typeof C.activeMenu !== 'function' || typeof C.drinkAffinity !== 'function') return null;
    let menu = [];
    try { menu = C.activeMenu(state) || []; } catch (err) { return null; }
    let best = null;
    let bestAffinity = -Infinity;
    for (const entry of menu) {
      let affinity = 1;
      try { affinity = num(C.drinkAffinity(state, entry.drinkId), 1); } catch (err) { affinity = 1; }
      if (affinity > bestAffinity) { bestAffinity = affinity; best = entry; }
    }
    if (!best) return null;
    const d = drinkDef(best.drinkId);
    return {
      id: best.drinkId,
      name: d ? d.name : best.drinkId,
      price: '¥' + Math.round(num(best.price, d ? d.price : 20)),
      line: recipeLine(best.drinkId)
    };
  }

  function setAll(list, prop, value) {
    for (const el of list) {
      if (prop === 'text') el.textContent = value;
      else el.setAttribute(prop, value);
    }
  }

  function updateScene(state) {
    if (!scene.ready) return;
    const minute = num(state && state.clock && state.clock.minute, 0);
    const minDeg = Math.round((minute % 60) * 6);
    const hourDeg = Math.round(((minute / 60) % 12) * 30);
    if (minDeg !== scene.minDeg) {
      scene.minDeg = minDeg;
      setAll(scene.minuteHands, 'transform', 'rotate(' + minDeg + ' 386 212)');
    }
    if (hourDeg !== scene.hourDeg) {
      scene.hourDeg = hourDeg;
      setAll(scene.hourHands, 'transform', 'rotate(' + hourDeg + ' 386 212)');
    }
    const caption = clockCaption(state);
    if (caption !== scene.caption) {
      scene.caption = caption;
      setAll(scene.clockTexts, 'text', caption);
    }
    const featured = featuredDrink(state);
    if (featured) {
      if (featured.name !== scene.chalkName) {
        scene.chalkName = featured.name;
        setAll(scene.chalkNames, 'text', featured.name);
      }
      if (featured.price !== scene.chalkPrice) {
        scene.chalkPrice = featured.price;
        setAll(scene.chalkPrices, 'text', featured.price);
      }
      if (featured.line && featured.line !== scene.chalkLine) {
        scene.chalkLine = featured.line;
        setAll(scene.chalkLines, 'text', featured.line);
      }
    }
    const hours = openHoursText();
    if (hours !== scene.chalkHoursText) {
      scene.chalkHoursText = hours;
      setAll(scene.chalkHours, 'text', hours);
    }
  }

  // ---------------------------------------------------------------
  // 左侧店景的实时层：时段光线、天气、门口排队、当班店员、环境装饰与今日数据。
  // 逐块 keyed diff 更新，避免每 250ms 重建 DOM 导致头像/动画频闪；
  // 耐心条与体力条都只改宽度/类名，节点保持同一个，transition 才播得起来。
  // ---------------------------------------------------------------
  const LIVE_SKELETON = '<div class="scene-sky"></div><div class="scene-fx"></div>' +
    '<div class="scene-guests"></div><div class="scene-crew"></div>' +
    '<div class="scene-deco-row"></div>';

  function ensureLive(liveEl) {
    if (liveEl.__mtLive) return liveEl.__mtLive;
    liveEl.innerHTML = LIVE_SKELETON;
    const q = sel => liveEl.querySelector(sel);
    const guests = q('.scene-guests');
    const more = document.createElement('span');
    more.className = 'scene-guest-more';
    more.style.order = '50'; // 排在所有客人卡片之后
    more.hidden = true;
    guests.appendChild(more);
    liveEl.__mtLive = {
      sky: q('.scene-sky'), fx: q('.scene-fx'), guests,
      crew: q('.scene-crew'), deco: q('.scene-deco-row'), more,
      guestNodes: {}, crewNodes: {},
      decoKey: '', skyClass: '', weather: '', moreText: ''
    };
    return liveEl.__mtLive;
  }

  function liveRefs() {
    const liveEl = document.getElementById('scene-live');
    return liveEl ? (liveEl.__mtLive || null) : null;
  }

  function createGuestNode(order) {
    const c = order.customer || {};
    const art = (window.MTArt || {});
    const el = document.createElement('div');
    el.className = 'scene-guest' + (c.vip ? ' is-vip' : '');
    el.setAttribute('data-order-id', order.id);
    el.innerHTML = '<span class="scene-guest-avatar">' + (art.avatar ? art.avatar(c.avatar) : '') + '</span>' +
      '<b>' + escapeHtml(c.name || '客人') + '</b>' +
      '<em></em>' +
      '<span class="scene-guest-bar"><i></i></span>';
    return { el, em: el.querySelector('em'), bar: el.querySelector('.scene-guest-bar i'), pct: -1, tier: '', text: '' };
  }

  // 流失的客人「转身离开」：节点先接管出 diff，再播离场动画，播完移除。
  function leaveGuest(orderId) {
    const live = liveRefs();
    if (!live || !orderId) return;
    const node = live.guestNodes[orderId];
    if (!node) return;
    delete live.guestNodes[orderId];
    node.el.style.order = '99';
    node.el.classList.add('is-leaving');
    setTimeout(() => { if (node.el.parentNode) node.el.parentNode.removeChild(node.el); }, 620);
  }

  function updateGuests(state, live) {
    const all = urgentWalkins(state);
    const shown = all.slice(0, MAX_GUESTS);
    for (let i = 0; i < shown.length; i++) {
      const o = shown[i];
      let node = live.guestNodes[o.id];
      if (!node) {
        node = createGuestNode(o);
        live.guests.appendChild(node.el);
        live.guestNodes[o.id] = node;
      }
      // 用 flex order 排序：不动 DOM 位置，进场动画不会被重播。
      node.el.style.order = String(i);
      const pct = patiencePct(o);
      if (pct !== node.pct) { node.bar.style.width = pct + '%'; node.pct = pct; }
      const tier = patienceTier(pct);
      if (tier !== node.tier) {
        node.el.classList.remove('is-mid', 'is-low');
        if (tier) node.el.classList.add(tier);
        node.tier = tier;
      }
      const text = escNum(o.patience) + '分';
      if (text !== node.text) { node.em.textContent = text; node.text = text; }
    }
    for (const id of Object.keys(live.guestNodes)) {
      if (shown.some(o => o.id === id)) continue;
      const node = live.guestNodes[id];
      delete live.guestNodes[id];
      if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
    }
    const waiting = all.length - shown.length;
    const moreText = waiting > 0 ? '门口还有 ' + waiting + ' 位在等' : '';
    if (moreText !== live.moreText) {
      live.moreText = moreText;
      live.more.textContent = moreText;
      live.more.hidden = !moreText;
    }
  }

  function createCrewNode(s) {
    const el = document.createElement('div');
    el.className = 'scene-crew-chip';
    el.setAttribute('data-staff-id', s.id);
    el.innerHTML = '<span class="scene-crew-dot"></span>' +
      '<b>' + escapeHtml(s.name || '店员') + '</b>' +
      '<span class="scene-crew-role"></span>' +
      '<span class="scene-crew-state"></span>' +
      '<i class="scene-stamina"></i>';
    return {
      el, role: el.querySelector('.scene-crew-role'), state: el.querySelector('.scene-crew-state'),
      bar: el.querySelector('.scene-stamina'),
      roleText: '', stateText: '', status: '', stamina: -1, fatigue: '', errTimer: 0
    };
  }

  function currentTaskOf(state, s) {
    const orders = (state && state.orders) || [];
    const making = orders.find(o => o && o.staffId === s.id && o.status === 'making');
    if (making) return making.id;
    const delivering = orders.find(o => o && o.riderId === s.id && o.status === 'delivering');
    if (delivering) return delivering.id;
    return '';
  }

  function updateCrew(state, live) {
    const roster = (state.staff && state.staff.roster) || [];
    const onDuty = roster.filter(s => s && staffStationsOf(s).length).slice(0, 5);
    for (const s of onDuty) {
      let node = live.crewNodes[s.id];
      if (!node) {
        node = createCrewNode(s);
        live.crew.appendChild(node.el);
        live.crewNodes[s.id] = node;
      }
      // 全部岗位（不只是首个）+ 各自熟练度。
      const roleText = staffStationsOf(s)
        .map(st => (CREW_LABEL[st] || st) + ' ' + num(s.skills && s.skills[st], 1))
        .join(' · ');
      if (roleText !== node.roleText) { node.role.textContent = roleText; node.roleText = roleText; }
      const status = s.status === 'break' ? 'break' : s.status === 'working' ? 'working' : 'idle';
      const task = currentTaskOf(state, s);
      const stateText = (STATUS_LABEL[status] || '') + (task ? ' ' + task : '');
      if (stateText !== node.stateText) { node.state.textContent = stateText; node.stateText = stateText; }
      if (status !== node.status) {
        node.el.classList.remove('is-idle', 'is-working', 'is-break');
        node.el.classList.add('is-' + status);
        node.status = status;
      }
      const stamina = Math.round(clamp(num(s.stamina, 100), 0, 100));
      if (stamina !== node.stamina) {
        node.stamina = stamina;
        node.bar.style.setProperty('--v', stamina + '%');
        node.bar.setAttribute('aria-label', '体力 ' + stamina);
      }
      const fatigue = stamina < EXHAUSTED_AT ? 'is-exhausted' : stamina < TIRED_AT ? 'is-tired' : '';
      if (fatigue !== node.fatigue) {
        node.el.classList.remove('is-tired', 'is-exhausted');
        if (fatigue) node.el.classList.add(fatigue);
        node.fatigue = fatigue;
      }
    }
    for (const id of Object.keys(live.crewNodes)) {
      if (onDuty.some(s => s.id === id)) continue;
      const node = live.crewNodes[id];
      delete live.crewNodes[id];
      clearTimeout(node.errTimer);
      if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
    }
  }

  function flashCrewError(staffId) {
    const live = liveRefs();
    if (!live || !staffId) return;
    const node = live.crewNodes[staffId];
    if (!node) return;
    node.el.classList.remove('is-error');
    void node.el.offsetWidth; // 重启动画
    node.el.classList.add('is-error');
    clearTimeout(node.errTimer);
    node.errTimer = setTimeout(() => node.el.classList.remove('is-error'), 900);
  }

  function updateLive(state) {
    if (!state) return;
    const liveEl = document.getElementById('scene-live');
    if (!liveEl) return;
    const live = ensureLive(liveEl);

    const skyClass = 'scene-sky ' + sceneTimeClass(state.clock && state.clock.minute);
    if (skyClass !== live.skyClass) {
      live.sky.className = skyClass;
      live.skyClass = skyClass;
    }

    const weather = String(state.weatherId || 'sunny');
    if (weather !== live.weather) {
      live.fx.className = 'scene-fx ' + sceneWeatherClass(weather);
      live.fx.innerHTML = weatherParticles(weather);
      live.weather = weather;
    }

    updateGuests(state, live);
    updateCrew(state, live);

    // 环境装饰：等级变化才重建。
    const env = (state.research && state.research.env) || {};
    const decoKey = ['plants', 'lighting', 'seating', 'music'].map(k => num(env[k], 0)).join(',');
    if (decoKey !== live.decoKey) {
      live.decoKey = decoKey;
      const deco = [];
      for (let i = 0; i < num(env.plants, 0); i++) deco.push('<span class="scene-deco is-plant">植</span>');
      for (let i = 0; i < num(env.lighting, 0); i++) deco.push('<span class="scene-deco is-lamp">灯</span>');
      for (let i = 0; i < num(env.seating, 0); i++) deco.push('<span class="scene-deco is-seat">座</span>');
      for (let i = 0; i < num(env.music, 0); i++) deco.push('<span class="scene-deco is-note">♪</span>');
      live.deco.innerHTML = deco.join('');
    }
  }
  function escNum(v) { return String(Math.max(0, Math.ceil(num(v, 0)))); }

  // ---------------------------------------------------------------
  // tick 事件 → 店景反馈。app.js 每个 tick 调一次（不是每个 render），
  // 所以这里只做一次性动画，不做状态同步。
  // ---------------------------------------------------------------
  function onEvents(events) {
    if (!events || !events.length) return;
    for (const ev of events) {
      if (!ev || !ev.type) continue;
      if (ev.type === 'order_done') {
        floatText('+' + fmtMoney(num(ev.revenue, 0)) + ' · ★' + num(ev.rating, 0).toFixed(1), 'good');
      } else if (ev.type === 'order_lost') {
        if (ev.orderType === 'walkin') leaveGuest(ev.orderId);
        floatText('−口碑 ' + trimNum(Math.abs(num(ev.repDelta, 0))), 'bad');
      } else if (ev.type === 'prep_ready') {
        floatText((STATION_LABEL[ev.station] || '工位') + ' 出锅', 'info');
      } else if (ev.type === 'staff_error') {
        flashCrewError(ev.staffId);
        const detail = (ev.errors || []).map(e => ERROR_TEXT[e] || e).join(' · ');
        pushNote((ev.staffName || '店员') + ' 做错了', detail, 'miss');
      } else if (ev.type === 'platform_rating') {
        if (num(ev.delta, 0) < 0) {
          pushNote((PLATFORM_LABEL[ev.platform] || '平台') + ' ' + signed(ev.delta), RATING_REASON[ev.reason] || '评分下降', 'miss');
        }
      } else if (ev.type === 'batch_expired') {
        pushNote((ingredientName(ev.ingredientId) || '原料') + ' 过期', Math.round(num(ev.servings, 0)) + ' 份报废', 'okay');
      }
    }
  }

  function phaseLabel(state) {
    if (!state) return '';
    if (state.phase === 'prep') return '准备中';
    if (state.phase === 'service') return state.clock && state.clock.paused ? '已暂停' : '营业中';
    if (state.phase === 'closing') return '打烊中';
    if (state.phase === 'settle') return '日结';
    return '';
  }

  function flowIndex(phase) {
    return ({ prep:0, service:1, closing:2, settle:3 })[phase] ?? -1;
  }

  function updateFlow(phase) {
    const idx = flowIndex(phase);
    $$('#flow-steps li').forEach((li, i) => {
      li.classList.toggle('is-active', i === idx);
      li.classList.toggle('is-done', idx >= 0 && i < idx);
    });
  }

  function showPause(show, copy) {
    const screen = $('#pause-screen');
    if (!screen) return;
    if (show) {
      lastFocus = document.activeElement;
      $('#pause-copy').textContent = copy || '时间停在这里，客人还等着。';
      screen.hidden = false;
      document.body.classList.add('modal-open');
      $('#btn-resume').focus({ preventScroll:true });
    } else {
      screen.hidden = true;
      if ($('#help-mask')?.hidden !== false) document.body.classList.remove('modal-open');
      if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll:true });
    }
  }

  function openHelp() {
    const mask = $('#help-mask');
    if (!mask || !mask.hidden) return;
    lastFocus = document.activeElement;
    mask.hidden = false;
    document.body.classList.add('modal-open');
    $('#help-modal').focus({ preventScroll:true });
  }

  function closeHelp() {
    const mask = $('#help-mask');
    if (!mask || mask.hidden) return;
    mask.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll:true });
  }

  function toast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('is-show'), 2400);
  }

  function render(state) {
    mountScenes();
    if (!state) return;
    const phase = state.phase || 'title';
    const world = ['prep', 'service', 'closing'].includes(phase);
    const isTitle = phase === 'title';
    const isSettle = phase === 'settle' || phase === 'ending';

    $('#screen-title').hidden = !isTitle;
    $('#screen-world').hidden = !world;
    $('#screen-settle').hidden = !isSettle;
    $('#hud').hidden = !world;
    $('#flowbar').hidden = isTitle;
    updateFlow(phase);
    // 黑板与挂钟跟状态联动（标题页也用同一份模板，顺带去掉写死的文字）。
    updateScene(state);

    if (world) {
      const shopName = state.shopName || '半糖日常';
      const brand = $('#brand-name');
      if (brand) brand.textContent = shopName;
      const loc = (data().LOCATIONS || []).find(x => x.id === state.locationId);
      const brandSub = $('#brand-sub');
      if (brandSub) brandSub.textContent = loc ? loc.name : '街角奶茶店';
      $$('.scene-shop-name').forEach(el => { el.textContent = shopName; });
      const openT = timeText(num((data().BALANCE || {}).openMinute, 600));
      const closeT = timeText(num((data().BALANCE || {}).closeMinute, 1200));
      const footer = $('#world-footer');
      if (footer) footer.textContent = shopName + ' · 营业时间 ' + openT + '–' + closeT;
      document.title = shopName + ' · 半糖日常';
      const temp = { sunny: 24, cloudy: 21, rain: 18, heat: 32, cold: 9 }[state.weatherId] || 22;
      const weatherText = weatherName(state.weatherId) + ' · ' + temp + '°';
      $('#hud-day').textContent = state.day;
      $('#hud-weather').textContent = weatherText;
      $('#hud-cash').textContent = fmtMoney(state.cash);
      $('#hud-rep').textContent = Math.round(state.rep);
      $('#hud-stars').textContent = starsFor(state.rep);
      $('#hud-stars').setAttribute('aria-label', `口碑 ${Math.round(state.rep)} / 100`);
      const rp = state.repParts || {};
      const repDetail = rp.taste != null
        ? `口碑 ${Math.round(state.rep)} / 100\n口味 ${Math.round(num(rp.taste, 60))} · 速度 ${Math.round(num(rp.speed, 60))} · 服务 ${Math.round(num(rp.service, 60))} · 性价比 ${Math.round(num(rp.value, 60))}`
        : `口碑 ${Math.round(state.rep)} / 100`;
      $('#hud-stars').setAttribute('title', repDetail);
      $('#hud-rep').setAttribute('title', repDetail);
      $('#hud-time').textContent = timeText(state.clock && state.clock.minute);
      $('#hud-phase').textContent = phaseLabel(state);
      const speed = [1, 2, 4].includes(Number(state.settings && state.settings.speed))
        ? Number(state.settings.speed) : 1;
      $$('#speed-control [data-speed]').forEach(btn => {
        const active = Number(btn.getAttribute('data-speed')) === speed;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      updateLive(state);
      updateStage(state);
      const stageCard = $('#stage-card');
      if (stageCard) stageCard.dataset.weather = state.weatherId || 'sunny';
      const guests = (state.orders || []).filter(o => o.type === 'walkin' && (o.status === 'queued' || o.status === 'making')).length;

      const meta = {
        prep: { eyebrow:'开门前，把今天的料备齐', title:'开店准备' },
        service: { eyebrow:'客人在等，先看谁最急', title:'营业中' },
        closing: { eyebrow:'把剩下的料和账清一清', title:'打烊与日结' }
      }[phase] || { eyebrow:'第 ' + state.day + ' 天', title:'半糖日常' };
      $('#work-eyebrow').textContent = meta.eyebrow;
      $('#work-title').textContent = meta.title;

      $('#setup-root').hidden = phase !== 'prep';
      $('#service-root').hidden = phase !== 'service';
      $('#closing-root').hidden = phase !== 'closing';

      const tag = phase === 'prep' ? '准备中' : phase === 'service' ? (state.clock?.paused ? '已暂停' : '营业中') : '打烊中';
      $('#stage-tag').textContent = tag;
      $('#stage-card').classList.toggle('is-open', phase === 'service' && !state.clock?.paused);
      $('#stage-hint').textContent = phase === 'prep'
        ? '茶要现泡，珍珠要现煮。开门前先把料备齐。'
        : phase === 'service'
          ? (guests ? guests + ' 位客人在等，先做最着急的一杯。' : '客人还没来，检查菜单和备料。')
          : '把今天的账算清楚。';
      $('#stage-queue').textContent = phase === 'service'
        ? '排队 ' + guests + ' 位'
        : phase === 'prep' ? '还没开门' : '正在收尾';
      const pauseVisible = phase === 'prep' || phase === 'service';
      $('#btn-pause').hidden = !pauseVisible;
      $('#btn-pause-head').hidden = !pauseVisible;
      $('#btn-pause').setAttribute('aria-pressed', state.clock?.paused ? 'true' : 'false');
    }

    const cont = $('#btn-continue');
    if (cont) cont.hidden = !state.saveAvailable;
    $('#title-save-note').textContent = state.saveAvailable
      ? '上次的店还开着。'
      : '存档在这台浏览器里，关掉也还在。';
  }

  window.MT = window.MT || {};
  window.MT.UI = window.MT.UI || {};
  window.MT.UI.Shell = {
    mountScenes, render, toast, openHelp, closeHelp, showPause, onEvents,
    fmtMoney, timeText, starsFor, weatherName, phaseLabel
  };
})();
