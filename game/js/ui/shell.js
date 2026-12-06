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
      $$('.scene-shop-name').forEach(el => { el.textContent = shopName; });
      const footer = $('#world-footer');
      if (footer) footer.textContent = shopName + ' 2.0 · 街角小店，明天见。';
      document.title = shopName + ' · 半糖日常 2.0';
      $('#hud-day').textContent = state.day;
      $('#hud-weather').textContent = weatherName(state.weatherId);
      $('#hud-cash').textContent = fmtMoney(state.cash);
      $('#hud-rep').textContent = Math.round(state.rep);
      $('#hud-stars').textContent = starsFor(state.rep);
      $('#hud-stars').setAttribute('aria-label', `口碑 ${Math.round(state.rep)} / 100`);
      $('#hud-time').textContent = timeText(state.clock && state.clock.minute);
      $('#hud-phase').textContent = phaseLabel(state);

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
      $('#stage-weather').textContent = weatherName(state.weatherId);
      $('#stage-hint').textContent = phase === 'prep'
        ? '茶要现泡，珍珠要现煮。'
        : phase === 'service'
          ? '客人点单了，做茶吧。'
          : '把今天的账算清楚。';
      $('#stage-queue').textContent = '第 ' + state.day + ' 天 · ' + weatherName(state.weatherId);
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
