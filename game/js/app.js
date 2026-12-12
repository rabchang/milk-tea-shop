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
          if (result && result.events) {
            for (const ev of result.events) {
              if (ev.type === 'phase' && ev.phase) {
                render(true);
              }
              if (ev.type === 'toast') toast(ev.message);
            }
          }
        } catch (err) {
          showError(err.message || String(err));
        }
      }
    }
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
