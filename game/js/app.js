(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const SAVE_KEY = 'bansugar.save.v2';

  let state = null;
  let saveAvailable = false;
  let lastRender = 0;
  let lastSave = 0;
  let helpWasRunning = false;
  let timer = null;
  let lastRouteKey = '';

  function core() { return window.MT && window.MT.Core; }
  function shell() { return window.MT && window.MT.UI && window.MT.UI.Shell; }

  function setSaveAvailable(v) {
    saveAvailable = v;
    if (state) state.saveAvailable = v;
  }

  function checkSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const parsed = core() && core().sanitize ? core().sanitize(raw) : JSON.parse(raw);
      return !!parsed && parsed.phase !== 'title';
    } catch (e) { return false; }
  }

  function updateTitleButton() {
    const btn = $('#btn-continue');
    if (btn) btn.hidden = !saveAvailable;
  }

  function render(force) {
    if (!state) return;
    const now = Date.now();
    if (!force && now - lastRender < 250) return;
    lastRender = now;
    state.saveAvailable = saveAvailable;
    if (shell()) shell().render(state);
    renderActive();
    updateTitleButton();
  }

  function renderActive() {
    if (!state) return;
    const phase = state.phase;
    const routeKey = phase + ':' + state.day;
    if (routeKey !== lastRouteKey) {
      lastRouteKey = routeKey;
      const body = $('#work-body');
      if (body) body.scrollTop = 0;
    }
    try {
      if (phase === 'prep') {
        const setup = window.MT.UI.Setup;
        if (setup) { ensureInit(setup, $('#setup-root')); setup.render(state, $('#setup-root')); }
      } else if (phase === 'service') {
        const service = window.MT.UI.Service;
        if (service) { ensureInit(service, $('#service-root')); service.render(state, $('#service-root')); }
      } else if (phase === 'closing') {
        const closing = window.MT.UI.Closing;
        if (closing) { ensureInit(closing, $('#closing-root')); closing.render(state, $('#closing-root')); }
      } else if (phase === 'settle' || phase === 'ending') {
        const closing = window.MT.UI.Closing;
        if (closing) { closing.renderSettle(state, $('#settle-root')); }
      }
    } catch (err) {
      showError(err.message || String(err));
    }
  }

  function ensureInit(mod, root) {
    if (!mod || !root) return;
    if (!mod._inited) {
      mod._inited = true;
      if (typeof mod.init === 'function') mod.init(root);
    }
  }

  function showError(message) {
    const el = $('#error-banner');
    if (!el) return;
    el.hidden = false;
    el.textContent = '运行错误：' + message;
    console.error(message);
  }

  function toast(message) {
    if (shell()) shell().toast(message);
  }

  // ---------------------------------------------------------------
  // 事件分发
  // tick 回来的事件分三路：店景动画（Shell.onEvents）、营业页（Service.onEvents，
  // 由另一个模块实现，没实现就跳过）以及 toast。4× 倍速下事件很密，toast 走
  // 「同类合并 + 冷却」：冷却期内只累加计数，冷却到了再合并成一条，不刷屏。
  // ---------------------------------------------------------------
  const NOTICE_ORDER = ['order_lost', 'stockout', 'batch_expired', 'order_arrive'];
  const NOTICE_RULES = {
    order_arrive: {
      cooldown: 1800,
      text: n => (n.count > 1 ? '来了 ' + n.count + ' 位客人' : '来了 1 位客人')
    },
    order_lost: {
      cooldown: 1200,
      text: n => {
        const parts = [];
        if (n.rep) parts.push('口碑 ' + signed(n.rep));
        if (n.speed) parts.push('速度 ' + signed(n.speed));
        if (n.service) parts.push('服务 ' + signed(n.service));
        if (n.platform) parts.push(platformLabel(n.platformId) + ' ' + signed(n.platform));
        const head = n.count > 1 ? '流失 ' + n.count + ' 单' : '客人走了';
        return parts.length ? head + '：' + parts.join(' · ') : head;
      }
    },
    stockout: {
      cooldown: 2400,
      text: n => {
        const names = Array.from(n.names).slice(0, 3);
        if (!names.length) return '';
        return '缺料：' + names.join('、') + (n.count > 1 ? '（' + n.count + ' 单在等）' : '');
      }
    },
    batch_expired: {
      cooldown: 2000,
      text: n => {
        const names = Array.from(n.names).slice(0, 2);
        if (!names.length) return '';
        return names.join('、') + ' 过期 ' + Math.round(n.servings) + ' 份';
      }
    }
  };
  const notices = new Map();
  const noticeLast = {};

  function signed(v) {
    const n = Math.round(Number(v) * 10) / 10;
    if (!Number.isFinite(n) || n === 0) return '0';
    return (n < 0 ? '−' : '+') + Math.abs(n);
  }
  function platformLabel(id) { return id === 'yellow' ? '小黄' : '小蓝'; }

  function collectNotice(type, ev) {
    let n = notices.get(type);
    if (!n) {
      n = { count: 0, rep: 0, speed: 0, service: 0, platform: 0, platformId: null, servings: 0, names: new Set() };
      notices.set(type, n);
    }
    n.count++;
    if (ev) {
      n.rep += Number(ev.repDelta) || 0;
      n.speed += Number(ev.speedDelta) || 0;
      n.service += Number(ev.serviceDelta) || 0;
      if (ev.platformDelta) { n.platform += Number(ev.platformDelta) || 0; n.platformId = ev.platform || n.platformId; }
      n.servings += Number(ev.servings) || 0;
      const name = ev.ingredientId ? ingredientName(ev.ingredientId) : '';
      if (name) n.names.add(name);
      for (const item of (ev.missingNames || [])) n.names.add(item);
    }
  }

  function ingredientName(id) {
    const list = (window.MT && window.MT.Data && window.MT.Data.INGREDIENTS) || [];
    const found = list.find(x => x && x.id === id);
    return found ? found.name : '';
  }

  function flushNotices() {
    const now = Date.now();
    for (const type of NOTICE_ORDER) {
      const n = notices.get(type);
      if (!n) continue;
      const rule = NOTICE_RULES[type];
      if (!rule) { notices.delete(type); continue; }
      if (now - (noticeLast[type] || 0) < rule.cooldown) continue;
      const message = rule.text(n);
      notices.delete(type);
      if (!message) continue;
      noticeLast[type] = now;
      toast(message);
    }
  }

  // 换店/读档时丢掉上一局攒着的提示，别把旧局的消息带到新的一天。
  function resetNotices() {
    notices.clear();
    for (const key of Object.keys(noticeLast)) delete noticeLast[key];
  }

  function dispatchEvents(events) {
    if (!events || !events.length) return;
    const ui = (window.MT && window.MT.UI) || {};
    if (ui.Shell && typeof ui.Shell.onEvents === 'function') {
      try { ui.Shell.onEvents(events, state); } catch (err) { console.error('Shell.onEvents', err); }
    }
    // Service 模块由另一个 agent 负责：这里只保证调用点存在，没实现就不报错。
    if (ui.Service && typeof ui.Service.onEvents === 'function') {
      try { ui.Service.onEvents(events, state); } catch (err) { console.error('Service.onEvents', err); }
    }
    for (const ev of events) {
      if (!ev) continue;
      if (ev.type === 'phase' && ev.phase) render(true);
      else if (ev.type === 'toast') toast(ev.message);
      else collectNotice(ev.type, ev);
    }
  }

  function save(force) {
    if (!state || state.phase === 'title') return;
    if (!force && Date.now() - lastSave < 10000) return;
    lastSave = Date.now();
    try {
      if (core()) core().save(state);
      setSaveAvailable(true);
    } catch (err) {
      console.warn('save failed', err);
      toast('存档失败（可能浏览器禁用本地存储）');
    }
  }

  function setPaused(paused, message) {
    if (!state || !state.clock) return;
    state.clock.paused = !!paused;
    if (shell()) {
      if (paused) shell().showPause(true, message);
      else shell().showPause(false);
    }
    render(true);
  }

  function togglePause() {
    if (!state || !['prep', 'service'].includes(state.phase)) return;
    setPaused(!state.clock.paused);
  }

  function setSpeed(speed) {
    if (!state) return;
    const value = [1, 2, 4].includes(Number(speed)) ? Number(speed) : 1;
    state.settings = state.settings || {};
    state.settings.speed = value;
    render(true);
    save(true);
  }

  function newGame() {
    if (checkSave() && !window.confirm('已有一份存档，新开一家会覆盖它。继续吗？')) return;
    try {
      state = core().newGame(Date.now());
      state.phase = 'prep';
      state.saveAvailable = false;
      setSaveAvailable(false);
      resetNotices();
      save(true);
      render(true);
      toast('开张吧。');
    } catch (err) {
      showError(err.message || String(err));
    }
  }

  function continueGame() {
    try {
      const loaded = core().load();
      if (!loaded) { setSaveAvailable(false); toast('没有可继续的店。'); return; }
      state = loaded;
      state.saveAvailable = true;
      if (!state.clock) state.clock = { minute: 480, paused: false };
      state.clock.paused = state.phase === 'service';
      resetNotices();
      render(true);
      if (state.phase === 'service') shell().showPause(true, '回来了。时间还停在离开的时候。');
      toast('第 ' + state.day + ' 天，继续。');
    } catch (err) {
      showError(err.message || String(err));
    }
  }

  function goHome() {
    if (!state) return;
    if (!window.confirm('回到标题会保存当前进度。确定吗？')) return;
    save(true);
    if (state.phase === 'service') state.clock.paused = true;
    state.phase = 'title';
    shell().showPause(false);
    render(true);
  }

  function openHelp() {
    if (!state) return;
    const was = state.phase === 'service' || state.phase === 'prep';
    helpWasRunning = was && state.clock && !state.clock.paused;
    if (helpWasRunning) state.clock.paused = true;
    shell().openHelp();
    render(true);
  }

  function closeHelp() {
    shell().closeHelp();
    if (helpWasRunning && state && state.clock) {
      state.clock.paused = false;
      helpWasRunning = false;
      render(true);
    }
  }

  function tickLoop() {
    if (!state) return;
    if (!core()) return;
    if (state.phase === 'prep' || state.phase === 'service') {
      if (!state.clock.paused) {
        try {
          const speed = [1, 2, 4].includes(Number(state.settings && state.settings.speed))
            ? Number(state.settings.speed) : 1;
          const result = core().tick(state, 0.1 * speed);
          dispatchEvents(result && result.events);
        } catch (err) {
          showError(err.message || String(err));
        }
      }
    }
    flushNotices();
    render(false);
    if (state.phase !== 'title' && Date.now() - lastSave > 10000) save();
  }

  function bindStatic() {
    $('#btn-new')?.addEventListener('click', newGame);
    $('#btn-continue')?.addEventListener('click', continueGame);
    $('#btn-home')?.addEventListener('click', goHome);
    $('#btn-pause')?.addEventListener('click', togglePause);
    $('#btn-pause-head')?.addEventListener('click', togglePause);
    $$('#speed-control [data-speed]').forEach(btn => {
      btn.addEventListener('click', () => setSpeed(Number(btn.getAttribute('data-speed'))));
    });
    $('#btn-resume')?.addEventListener('click', () => setPaused(false));
    $('#pause-screen')?.addEventListener('click', e => { if (e.target === $('#pause-screen')) setPaused(false); });
    $('#btn-help')?.addEventListener('click', openHelp);
    $$('[data-help]').forEach(el => el.addEventListener('click', openHelp));
    $$('[data-close-help]').forEach(el => el.addEventListener('click', closeHelp));
    $('#help-mask')?.addEventListener('click', e => { if (e.target === $('#help-mask')) closeHelp(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if ($('#help-mask') && !$('#help-mask').hidden) { closeHelp(); return; }
        if ($('#pause-screen') && !$('#pause-screen').hidden) { setPaused(false); return; }
      }
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if ($('#help-mask') && !$('#help-mask').hidden) return;
        if (['prep', 'service'].includes(state?.phase)) { e.preventDefault(); togglePause(); }
      }
    });
    window.addEventListener('error', e => showError(e.message || '未知错误'));
    window.addEventListener('unhandledrejection', e => showError(String(e.reason || 'Promise 错误')));
  }

  function init() {
    try {
      if (!window.MT || !MT.Core) {
        showError('页面没有加载完整，刷新一下');
        return;
      }
      // Mount visual scenes even before a save exists, so the title looks complete.
      if (window.MT.UI.Shell) MT.UI.Shell.mountScenes();
      setSaveAvailable(checkSave());
      // A fresh, unstarted state for the title screen only.
      state = core().newGame(Date.now());
      state.phase = 'title';
      state.saveAvailable = saveAvailable;
      bindStatic();
      // Expose the app bridge before the first render so UI modules can use it.
      window.MT.App = {
        getState: () => state,
        setState: s => { state = s; render(true); },
        refresh: () => render(true),
        save: (force = true) => save(force),
        toast,
        setPaused,
        setSpeed,
        render,
        newGame,
        continueGame
      };
      render(true);
      timer = setInterval(tickLoop, 100);
    } catch (err) {
      showError(err.message || String(err));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
