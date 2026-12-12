(function () {
  'use strict';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  let mounted = false;
  let lastFocus = null;

  function data() { return (window.MT && window.MT.Data) || {}; }

  function mountScenes() {
    if (mounted) return;
    const tpl = document.getElementById('scene-template');
    if (!tpl) return;
    $$('.scene-mount').forEach(mount => {
      if (!mount.childElementCount) mount.appendChild(tpl.content.cloneNode(true));
    });
    mounted = true;
  }

  function fmtMoney(n) {
    const sign = n < 0 ? '−' : '';
    return sign + '¥' + Math.abs(Math.round(n)).toLocaleString('zh-CN');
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
  function staffStationsOf(person) {
    if (!person) return [];
    if (Array.isArray(person.stations) && person.stations.length) return person.stations;
    return person.station && person.station !== 'none' ? [person.station] : [];
  }
  const CREW_LABEL = { prep: '备料', maker: '制茶', packer: '打包', rider: '外送', manager: '管理' };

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

  // 左侧店景的实时层：时段光线、天气、门口排队、当班店员、环境装饰与今日数据。
  // 逐块 diff 更新，避免每 250ms 重建 DOM 导致头像/动画频闪。
  const LIVE_SKELETON = '<div class="scene-sky"></div><div class="scene-fx"></div>' +
    '<div class="scene-guests"></div><div class="scene-crew"></div>' +
    '<div class="scene-deco-row"></div><div class="scene-live-stats"></div>';

  function ensureLive(liveEl) {
    if (liveEl.__mtLive) return liveEl.__mtLive;
    liveEl.innerHTML = LIVE_SKELETON;
    const q = sel => liveEl.querySelector(sel);
    liveEl.__mtLive = {
      sky: q('.scene-sky'), fx: q('.scene-fx'), guests: q('.scene-guests'),
      crew: q('.scene-crew'), deco: q('.scene-deco-row'), stats: q('.scene-live-stats'),
      guestKey: '', guestNodes: {}, crewKey: '', crewNodes: {},
      decoKey: '', statsKey: '', skyClass: '', weather: ''
    };
    return liveEl.__mtLive;
  }

  function statHtml(state, guestCount) {
    const stats = state.stats || {};
    const rp = state.repParts || {};
    return '<span>已出杯 <b>' + escNum(stats.served || 0) + '</b></span>' +
      '<span>排队 <b>' + guestCount + '</b></span>' +
      (stats.lost ? '<span class="is-warn">流失 <b>' + escNum(stats.lost) + '</b></span>' : '') +
      (rp.taste != null
        ? '<span>口味 <b>' + Math.round(num(rp.taste, 60)) + '</b></span>' +
          '<span>速度 <b>' + Math.round(num(rp.speed, 60)) + '</b></span>'
        : '');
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

    // 排队客人：只有订单集合变化时才重建卡片，其余更新耐心数字。
    const orders = state.orders || [];
    const guests = state.phase === 'service'
      ? orders.filter(o => o.type === 'walkin' && (o.status === 'queued' || o.status === 'making')).slice(0, 3)
      : [];
    const guestKey = guests.map(o => o.id).join(',');
    if (guestKey !== live.guestKey) {
      live.guestKey = guestKey;
      live.guestNodes = {};
      if (!guests.length) {
        live.guests.innerHTML = '';
      } else {
        const art = (window.MTArt || {});
        live.guests.innerHTML = guests.map(o => {
          const c = o.customer || {};
          const avatar = art.avatar ? art.avatar(c.avatar) : '';
          return '<div class="scene-guest' + (c.vip ? ' is-vip' : '') + '" data-order-id="' + escapeHtml(o.id) + '">' +
            '<span class="scene-guest-avatar">' + avatar + '</span>' +
            '<b>' + escapeHtml(c.name || '客人') + '</b>' +
            '<em></em>' +
          '</div>';
        }).join('');
        Array.prototype.forEach.call(live.guests.children, el => {
          live.guestNodes[el.getAttribute('data-order-id')] = el.querySelector('em');
        });
      }
    }
    for (const o of guests) {
      const em = live.guestNodes[o.id];
      if (!em) continue;
      const text = escNum(o.patience) + '分';
      if (em.textContent !== text) em.textContent = text;
    }

    // 当班店员：换人/换岗才重建，体力只改宽度。
    const roster = (state.staff && state.staff.roster) || [];
    const onDuty = roster.filter(s => staffStationsOf(s).length).slice(0, 4);
    const crewKey = onDuty.map(s => s.id + ':' + staffStationsOf(s)[0]).join(',');
    if (crewKey !== live.crewKey) {
      live.crewKey = crewKey;
      live.crewNodes = {};
      live.crew.innerHTML = onDuty.map(s => {
        const st = staffStationsOf(s)[0];
        const skill = num(s.skills && s.skills[st], 1);
        return '<div class="scene-crew-chip" data-staff-id="' + escapeHtml(s.id) + '">' +
          '<span class="scene-crew-dot"></span>' +
          '<b>' + escapeHtml(s.name || '店员') + '</b>' +
          '<span>' + escapeHtml(CREW_LABEL[st] || st) + ' ' + skill + '</span>' +
          '<i class="scene-stamina"></i>' +
        '</div>';
      }).join('');
      Array.prototype.forEach.call(live.crew.children, el => {
        live.crewNodes[el.getAttribute('data-staff-id')] = { chip: el, bar: el.querySelector('.scene-stamina') };
      });
    }
    for (const s of onDuty) {
      const node = live.crewNodes[s.id];
      if (!node) continue;
      const stamina = Math.round(clamp(num(s.stamina, 100), 0, 100));
      if (node.stamina !== stamina) {
        node.stamina = stamina;
        node.bar.style.setProperty('--v', stamina + '%');
        node.bar.setAttribute('aria-label', '体力 ' + stamina);
      }
      const tired = stamina < 35;
      if (node.tired !== tired) {
        node.tired = tired;
        node.chip.classList.toggle('is-tired', tired);
      }
    }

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

    // 底部数据条：数值变化才改文字。
    const stats = state.stats || {};
    const rp = state.repParts || {};
    const statsKey = [stats.served || 0, guests.length, stats.lost || 0,
      Math.round(num(rp.taste, 60)), Math.round(num(rp.speed, 60))].join(',');
    if (statsKey !== live.statsKey) {
      live.statsKey = statsKey;
      live.stats.innerHTML = statHtml(state, guests.length);
    }
  }
  function escNum(v) { return String(Math.max(0, Math.ceil(num(v, 0)))); }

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
      $('#pause-copy').textContent = copy || '客人还在等。你回来，时间才继续。';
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

    if (world) {
      const shopName = state.shopName || '半糖日常';
      const brand = $('#brand-name');
      if (brand) brand.textContent = shopName;
      const loc = (data().LOCATIONS || []).find(x => x.id === state.locationId);
      const brandSub = $('#brand-sub');
      if (brandSub) brandSub.textContent = (loc ? loc.name : '街角奶茶店') + ' 2.1';
      $$('.scene-shop-name').forEach(el => { el.textContent = shopName; });
      const footer = $('#world-footer');
      if (footer) footer.textContent = shopName + ' 2.1 · 街角小店，明天见。';
      document.title = shopName + ' · 半糖日常 2.1';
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
      const stage = $('#stage-card');
      if (stage) stage.dataset.weather = state.weatherId || 'sunny';
      const guests = (state.orders || []).filter(o => o.type === 'walkin' && (o.status === 'queued' || o.status === 'making')).length;

      const meta = {
        prep: { eyebrow:'DAY ' + state.day + ' · PREP', title:'开店准备', badge:'第 ' + state.day + ' 天' },
        service: { eyebrow:'DAY ' + state.day + ' · OPEN', title:'营业中', badge:'营业' },
        closing: { eyebrow:'DAY ' + state.day + ' · CLOSE', title:'打烊与日结', badge:'收店' }
      }[phase] || { eyebrow:'DAY ' + state.day, title:'半糖日常', badge:'' };
      $('#work-eyebrow').textContent = meta.eyebrow;
      $('#work-title').textContent = meta.title;
      $('#work-badge').textContent = meta.badge;

      $('#setup-root').hidden = phase !== 'prep';
      $('#service-root').hidden = phase !== 'service';
      $('#closing-root').hidden = phase !== 'closing';

      const tag = phase === 'prep' ? '准备中' : phase === 'service' ? (state.clock?.paused ? '已暂停' : 'OPEN · 营业中') : '打烊中';
      $('#stage-tag').textContent = tag;
      $('#stage-card').classList.toggle('is-open', phase === 'service' && !state.clock?.paused);
      $('#stage-weather').textContent = weatherText;
      $('#stage-hint').textContent = phase === 'prep'
        ? '茶要现泡，珍珠要现煮。开门前先把料备齐。'
        : phase === 'service'
          ? (guests ? guests + ' 位客人在等，先做最着急的一杯。' : '客人还没来，检查菜单和备料。')
          : '把今天的账算清楚。';
      $('#stage-queue').textContent = '第 ' + state.day + ' 天' + (phase === 'service' ? ' · 排队 ' + guests : ' · ' + weatherName(state.weatherId));
      const pauseVisible = phase === 'prep' || phase === 'service';
      $('#btn-pause').hidden = !pauseVisible;
      $('#btn-pause-head').hidden = !pauseVisible;
      $('#btn-pause').setAttribute('aria-pressed', state.clock?.paused ? 'true' : 'false');
    }

    const cont = $('#btn-continue');
    if (cont) cont.hidden = !state.saveAvailable;
    $('#title-save-note').textContent = state.saveAvailable
      ? '上次的店还开着。'
      : '今天也认真做一杯。';
  }

  window.MT = window.MT || {};
  window.MT.UI = window.MT.UI || {};
  window.MT.UI.Shell = {
    mountScenes, render, toast, openHelp, closeHelp, showPause,
    fmtMoney, timeText, starsFor, weatherName, phaseLabel
  };
})();
