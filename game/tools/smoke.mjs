/* 半糖日常 2.0 · QA-01 浏览器验收冒烟（Node 24 零依赖）
 *
 * 用法：
 *   node game/tools/smoke.mjs
 *   node game/tools/smoke.mjs --keep-open   # 失败时保留浏览器日志方便排查（默认也保留报告输出）
 *
 * 做法：
 *   - 用 game/tools/serve.mjs 在 127.0.0.1 随机端口起本地静态服务器（页面无外部请求）；
 *   - 用 Edge headless + CDP（Input.dispatchMouseEvent 真实点击）跑完整一天；
 *   - 1440×900 与 390×844 两个视口截图（game/screenshots/qa-*.png）；
 *   - 收集 console error / page exception / 外部网络请求 / 横向溢出；
 *   - 只用页面内 MT.App + MT.Core 做“读状态”和少量难以点击的状态合成，并在报告里单独列出。
 *
 * 退出码：0 = 全部检查通过；1 = 有检查失败（详见 stdout 的报告 JSON）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.resolve(HERE, '..');
const SHOT_DIR = path.join(GAME_DIR, 'screenshots');
const EDGE_PATH = process.env.MT_EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const REPORT_PATH = path.join(os.tmpdir(), 'mt-qa-smoke-report-' + Date.now() + '.json');

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

// ---------------------------------------------------------------
// 报告
// ---------------------------------------------------------------
const report = {
  ok: true,
  startedAt: new Date().toISOString(),
  edge: EDGE_PATH,
  baseUrl: null,
  viewports: { desktop: DESKTOP, mobile: MOBILE },
  checks: [],
  consoleErrors: [],
  pageExceptions: [],
  logErrors: [],
  requests: [],
  externalRequests: [],
  failedRequests: [],
  overflow: {},
  screenshots: [],
  uiClicks: [],
  synthesized: [],
  notes: [],
  stateSnapshots: {}
};
function check(name, ok, detail) {
  report.checks.push({ name, ok: !!ok, detail: detail == null ? null : detail });
  if (ok) console.log('  ✔ ' + name + (detail ? ' — ' + detail : ''));
  else { report.ok = false; console.error('  ✖ ' + name + (detail ? ' — ' + detail : '')); }
  return !!ok;
}
function uiClick(desc, selector) {
  report.uiClicks.push({ desc, selector });
  console.log('  · 真实点击: ' + desc);
}
function synth(desc) {
  report.synthesized.push(desc);
  console.log('  · 状态合成/加速: ' + desc);
}
function note(msg) { report.notes.push(msg); console.log('  · 备注: ' + msg); }

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------
// 启动本地服务器 + Edge
// ---------------------------------------------------------------
async function launchEdge(port, profile, logFile) {
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update',
    '--disable-features=msEdgeFirstRunExperience,msEdgeTabPreload',
    '--force-device-scale-factor=1',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--window-size=' + DESKTOP.width + ',' + DESKTOP.height,
    'about:blank'
  ];
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(EDGE_PATH, args, { stdio: ['ignore', 'ignore', fd] });
  child.on('error', () => { /* 由目标探测失败统一报错 */ });
  return { child, fd };
}

async function waitForTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      const page = list.find(t => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page;
    } catch (e) { /* 还没起来 */ }
    await sleep(200);
  }
  return null;
}

function connectCdp(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const api = {
      ws,
      nextId: 0,
      pending: new Map(),
      handlers: [],
      send(method, params) {
        return new Promise((res, rej) => {
          const id = ++api.nextId;
          api.pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params: params || {} }));
        });
      },
      on(fn) { api.handlers.push(fn); }
    };
    ws.onopen = () => resolve(api);
    ws.onerror = e => reject(new Error('CDP WebSocket 连接失败: ' + (e && e.message ? e.message : 'error')));
    ws.onmessage = event => {
      let msg;
      try { msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data)); } catch (e) { return; }
      if (msg.id && api.pending.has(msg.id)) {
        const p = api.pending.get(msg.id);
        api.pending.delete(msg.id);
        if (msg.error) p.rej(new Error(msg.error.message || 'CDP error'));
        else p.res(msg.result || {});
        return;
      }
      for (const fn of api.handlers) { try { fn(msg); } catch (e) { /* noop */ } }
    };
  });
}

// ---------------------------------------------------------------
// 页面操作封装
// ---------------------------------------------------------------
function makePage(cdp, log) {
  const page = {
    cdp,
    viewport: { width: DESKTOP.width, height: DESKTOP.height },
    async evaluate(expression) {
      const r = await cdp.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
        includeCommandLineAPI: false
      });
      if (r.exceptionDetails) {
        const text = (r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || 'evaluate 抛出异常';
        throw new Error(text + ' | expr=' + expression.slice(0, 200));
      }
      return r.result ? r.result.value : undefined;
    },
    async tryEvaluate(expression) {
      try { return await this.evaluate(expression); } catch (e) { return undefined; }
    },
    async waitFor(expression, timeoutMs, label) {
      const limit = timeoutMs || 10000;
      const deadline = Date.now() + limit;
      let last;
      while (Date.now() < deadline) {
        const v = await this.tryEvaluate(expression);
        if (v) return v;
        last = v;
        await sleep(100);
      }
      throw new Error('等待超时' + (label ? ' [' + label + ']' : '') + ' 表达式: ' + expression.slice(0, 240));
    },
    async screenshot(name) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
      const file = path.join(SHOT_DIR, name);
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      const size = fs.statSync(file).size;
      report.screenshots.push({ name, file, bytes: size });
      if (size < 2000) throw new Error('截图疑似空白: ' + name + ' size=' + size);
      console.log('  📸 ' + name + ' (' + Math.round(size / 1024) + ' KB)');
      return file;
    },
    async locate(selector, index) {
      const vw = this.viewport.width, vh = this.viewport.height;
      return this.tryEvaluate(`(() => {
        const els = document.querySelectorAll(${JSON.stringify(selector)});
        const el = els[${index || 0}];
        if (!el) return { found: false };
        if (el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const pts = [
          [r.left + r.width / 2, r.top + r.height / 2],
          [r.left + r.width / 2, r.top + r.height * 0.3],
          [r.left + r.width / 2, r.top + r.height * 0.7]
        ];
        let hit = null;
        for (const p of pts) {
          const x = p[0], y = p[1];
          if (x < 2 || y < 2 || x > ${vw} - 2 || y > ${vh} - 2) continue;
          const top = document.elementFromPoint(x, y);
          if (top && (top === el || el.contains(top))) { hit = [x, y]; break; }
        }
        const rectVisible = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < ${vh} && r.right > 0 && r.left < ${vw};
        return {
          found: true,
          visible: rectVisible && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0',
          disabled: !!(el.disabled || el.getAttribute('aria-disabled') === 'true'),
          covered: !hit,
          x: hit ? hit[0] : (r.left + r.width / 2),
          y: hit ? hit[1] : (r.top + r.height / 2),
          text: (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80),
          tag: el.tagName
        };
      })()`);
    },
    async clickAt(x, y) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await sleep(25);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(120);
    },
    /**
     * 真实鼠标点击（CDP click 事件）。verify 为点击后应成立的页面表达式。
     */
    async click(selector, opts) {
      opts = opts || {};
      const timeout = opts.timeout || 5000;
      const deadline = Date.now() + timeout;
      let last = '';
      while (Date.now() < deadline) {
        const info = await this.locate(selector, opts.index || 0);
        if (info && info.found && info.visible && !info.disabled && !info.covered) {
          try {
            await this.clickAt(info.x, info.y);
            if (!opts.verify) {
              if (opts.desc) uiClick(opts.desc, selector);
              return info;
            }
            const ok = await this.waitFor(opts.verify, opts.verifyTimeout || 4000).then(() => true).catch(() => false);
            if (ok) {
              if (opts.desc) uiClick(opts.desc, selector);
              return info;
            }
            last = '点击后校验超时';
          } catch (e) { last = e.message; }
        } else if (info && info.found && info.covered) {
          last = '元素被遮挡';
        } else if (info && info.found && info.disabled) {
          last = '元素 disabled: ' + info.text;
        } else if (info && info.found) {
          last = '元素不可见: ' + info.text;
        } else {
          last = '选择器未匹配';
        }
        await sleep(180);
      }
      throw new Error('点击失败: ' + selector + ' (' + last + ')');
    },
    state(exprTail) {
      const base = 'MT.App.getState()';
      if (!exprTail) return this.evaluate(base);
      return this.evaluate('(() => { const s = ' + base + '; ' + exprTail + ' })()');
    },
    async phase() { return this.state('return s.phase;'); },
    async setViewport(vp) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width, height: vp.height, deviceScaleFactor: 1,
        mobile: vp === MOBILE, screenWidth: vp.width, screenHeight: vp.height,
        screenOrientation: { type: 'portraitPrimary', angle: 0 }
      });
      this.viewport = { width: vp.width, height: vp.height };
    },
    async reloadAndWaitTitle() {
      await cdp.send('Page.reload', { ignoreCache: true });
      await this.waitFor('document.readyState === "complete" && !!(window.MT && MT.App && MT.App.getState)', 20000, 'reload 后 App 就绪');
      await this.waitFor('MT.App.getState() && MT.App.getState().phase === "title"', 10000, 'reload 后标题页');
      await sleep(400);
    },
    async overflow(label) {
      const m = await this.evaluate(`(() => {
        const de = document.documentElement;
        const body = document.body;
        const w = Math.max(de ? de.scrollWidth : 0, body ? body.scrollWidth : 0);
        return { innerWidth: innerWidth, innerHeight: innerHeight, scrollWidth: w, delta: w - innerWidth };
      })()`);
      report.overflow[label] = m;
      check('无横向溢出 · ' + label, m.delta <= 0, 'innerWidth=' + m.innerWidth + ' scrollWidth=' + m.scrollWidth + ' delta=' + m.delta);
      return m;
    }
  };
  log.page = page;
  return page;
}

// ---------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------
async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const server = await startServer({ port: 0, quiet: true });
  report.baseUrl = server.url;
  console.log('本地静态服务器: ' + server.url + ' (root=' + server.root + ')');

  const cdpPort = 9300 + Math.floor(Math.random() * 500);
  const profile = path.join(os.tmpdir(), 'mt-qa-edge-' + Date.now() + '-' + process.pid);
  const edgeLog = path.join(os.tmpdir(), 'mt-qa-edge-' + Date.now() + '.log');
  const launched = await launchEdge(cdpPort, profile, edgeLog);
  const log = {};
  let cdp = null;
  let edge = launched.child;

  const cleanup = async () => {
    try { if (cdp && cdp.ws) cdp.ws.close(); } catch (e) { /* noop */ }
    try { edge.kill(); } catch (e) { /* noop */ }
    try { fs.closeSync(launched.fd); } catch (e) { /* noop */ }
    await sleep(300);
    try { await server.close(); } catch (e) { /* noop */ }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }); } catch (e) { /* noop */ }
  };

  try {
    const target = await waitForTarget(cdpPort, 25000);
    if (!target) throw new Error('Edge 未启动或 CDP 目标不可用（端口 ' + cdpPort + '）');
    cdp = await connectCdp(target.webSocketDebuggerUrl);

    cdp.on(msg => {
      if (msg.method === 'Runtime.consoleAPICalled') {
        const type = msg.params.type;
        const text = (msg.params.args || []).map(a => (a.value !== undefined ? String(a.value) : (a.description || a.type || ''))).join(' ');
        if (type === 'error') report.consoleErrors.push(text);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {};
        report.pageExceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception');
      } else if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry || {};
        if (e.level === 'error') report.logErrors.push((e.source || '') + ': ' + (e.text || ''));
      } else if (msg.method === 'Network.requestWillBeSent') {
        const url = msg.params.request && msg.params.request.url;
        if (url) {
          report.requests.push(url);
          const isLocal = url.startsWith(server.url) || url.startsWith('http://127.0.0.1:' + server.port);
          const isData = url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:');
          if (!isLocal && !isData) report.externalRequests.push(url);
        }
      } else if (msg.method === 'Network.loadingFailed') {
        if (msg.params.errorText && msg.params.errorText !== 'net::ERR_ABORTED') {
          report.failedRequests.push(msg.params.errorText);
        }
      } else if (msg.method === 'Page.javascriptDialogOpening') {
        cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => { /* noop */ });
      }
    });

    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('Log.enable');
    const page = makePage(cdp, log);
    await page.setViewport(DESKTOP);

    // =========== 0. 标题页 ===========
    console.log('\n[0] 标题页');
    await cdp.send('Page.navigate', { url: server.url + 'index.html' });
    await page.waitFor('document.readyState === "complete" && !!(window.MT && MT.App && MT.App.getState)', 20000, '页面就绪');
    await page.waitFor('MT.App.getState().phase === "title"', 5000, '标题状态');
    check('标题页渲染（#screen-title 可见、新开一家按钮存在）',
      await page.evaluate(`(() => { const t = document.querySelector('#screen-title'); const b = document.querySelector('#btn-new'); return !!(t && !t.hidden && b && b.offsetParent !== null); })()`));
    await page.overflow('title-1440');
    await page.screenshot('qa-1440-title.png');

    // 真实点击“新开一家”
    await page.click('#btn-new', {
      desc: '标题页「新开一家」',
      verify: 'MT.App.getState().phase === "prep"'
    });
    check('新开一家 → 进入准备阶段', (await page.phase()) === 'prep');
    await page.overflow('prep-1440');
    await sleep(300);
    const speedButtons = await page.evaluate(`document.querySelectorAll('#speed-control [data-speed]').length`);
    check('倍速：1×/2×/4× 按钮存在', speedButtons === 3, String(speedButtons));
    await page.click('#speed-control [data-speed="2"]', {
      desc: '切到 2 倍速',
      verify: 'MT.App.getState().settings.speed === 2'
    });
    await page.click('#speed-control [data-speed="1"]', {
      desc: '切回 1 倍速',
      verify: 'MT.App.getState().settings.speed === 1'
    });
    const prepRangeText = await page.evaluate(`document.querySelector('.setup-kpi-range') ? document.querySelector('.setup-kpi-range').textContent.trim() : ''`);
    check('准备页：预计订单显示为区间', /[0-9]+[–-][0-9]+/.test(prepRangeText), prepRangeText);
    await page.screenshot('qa-1440-prep-start.png');

    // =========== 1. 准备页：真实点击备料 ===========
    console.log('\n[1] 准备页 · 备料（真实点击）');
    const startedTasks = [];
    async function startPrepByClick(ingredientId, station, batches) {
      for (let i = 1; i < batches; i++) {
        await page.click('[data-act="prep-batches"][data-ing="' + ingredientId + '"][data-dir="1"]', {
          desc: '备料批数 +1 (' + ingredientId + ')'
        });
      }
      const before = await page.state('return s.prepTasks.length;');
      await page.click('[data-act="start-prep"][data-ing="' + ingredientId + '"]', {
        desc: station + '工位开工：' + ingredientId + ' ×' + batches + ' 批',
        verify: `MT.App.getState().prepTasks.length === ${before + 1}`
      });
      const task = await page.state(`return s.prepTasks.find(t => t.ingredientId === ${JSON.stringify(ingredientId)} && t.batches === ${batches}) || null;`);
      if (!task) throw new Error('未找到刚开工的备料任务: ' + ingredientId);
      startedTasks.push(task);
      return task;
    }
    async function collectReadyTasks() {
      const deadline = Date.now() + 25000;
      while (Date.now() < deadline) {
        const ready = await page.state('return s.prepTasks.filter(t => s.clock.minute >= t.readyAt).map(t => ({ id: t.id, ing: t.ingredientId, diff: s.clock.minute - t.readyAt }));');
        if (ready.length) {
          for (const t of ready) {
            await page.click('[data-act="collect-prep"][data-id="' + t.id + '"]', {
              desc: '起锅收取：' + t.ing + '（窗口偏差 ' + Math.round(t.diff) + ' 分钟）',
              verify: `!MT.App.getState().prepTasks.some(t => t.id === ${JSON.stringify(t.id)})`
            });
          }
        }
        const left = await page.state('return s.prepTasks.length;');
        if (left === 0) return;
        await sleep(120);
      }
      throw new Error('备料任务在超时内未全部收取');
    }

    await startPrepByClick('four', 'tea', 3);
    await startPrepByClick('cheese', 'foam', 3);
    await startPrepByClick('blackpearl', 'pearl', 2);
    await startPrepByClick('grape', 'fruit', 3);
    await collectReadyTasks();
    await startPrepByClick('jasmine', 'tea', 3);
    await startPrepByClick('strawberry', 'fruit', 3);
    await collectReadyTasks();
    await startPrepByClick('dahongpao', 'tea', 2);
    await collectReadyTasks();

    const stockAfter = await page.state('return { batches: s.batches.length, servings: s.batches.reduce((a,b)=>a+b.servings,0), prepTasks: s.prepTasks.length, quality: s.batches.map(b=>b.quality) };');
    check('备料：至少开工/收集 1 个工位（5 个工位均已真实点击）', stockAfter.batches >= 4, JSON.stringify(stockAfter));
    check('备料品质在合法区间（60/65/82/100）', stockAfter.quality.every(q => [60, 65, 82, 100].includes(q)), JSON.stringify(stockAfter.quality));

    // =========== 2. 菜单调价（真实点击） ===========
    console.log('\n[2] 菜单定价（真实点击）');
    await page.click('[data-act="tab"][data-tab="menu"]', { desc: '准备页切换「菜单定价」标签', verify: `MT.UI.Setup._debug.getTab() === 'menu'` });
    const priceBefore = await page.state('const m = s.menu.find(x=>x.drinkId==="grape"); return m ? m.price : null;');
    await page.click('[data-act="menu-price"][data-id="grape"][data-dir="1"]', {
      desc: '多肉葡萄 售价 +1',
      verify: `MT.App.getState().menu.find(x=>x.drinkId==="grape").price === ${priceBefore + 1}`
    });
    const priceAfter = await page.state('return s.menu.find(x=>x.drinkId==="grape").price;');
    check('调价：售价按钮生效', priceAfter === priceBefore + 1, priceBefore + ' → ' + priceAfter);
    await page.click('[data-act="menu-delivery"][data-id="grape"][data-dir="1"]', {
      desc: '多肉葡萄 外卖价 +1',
      verify: `MT.App.getState().menu.find(x=>x.drinkId==="grape").deliveryPrice > 0`
    });
    await page.overflow('menu-1440');

    // =========== 3. 研发（真实点击） ===========
    console.log('\n[3] 研发设备（真实点击）');
    await page.click('[data-act="tab"][data-tab="research"]', { desc: '切换「研发设备」标签', verify: `MT.UI.Setup._debug.getTab() === 'research'` });
    await page.click('[data-act="buy-research"][data-id="permit_staff"]', {
      desc: '研发「招聘许可」',
      verify: 'MT.App.getState().research.nodes.includes("permit_staff")'
    });
    await page.click('[data-act="buy-research"][data-id="platform_blue"]', {
      desc: '研发「小蓝外卖」',
      verify: 'MT.App.getState().research.nodes.includes("platform_blue")'
    });
    const research = await page.state('return { nodes: s.research.nodes.slice(), staffHiring: s.flags.staffHiring, platformBlue: s.flags.platformBlue, cash: s.cash };');
    check('研发：购买 2 个节点并解锁招聘/外卖权限', research.nodes.includes('permit_staff') && research.nodes.includes('platform_blue') && research.staffHiring && research.platformBlue, '现金 ' + Math.round(research.cash));
    const tree = await page.evaluate(`({ rows: document.querySelectorAll('.setup-tree-row').length, branches: document.querySelectorAll('.setup-tree-branch').length })`);
    check('研发：树状布局 4 分支（含店面环境）、全部节点', tree.rows >= 22 && tree.branches === 4, JSON.stringify(tree));
    await sleep(200);
    await page.screenshot('qa-1440-research.png');
    await page.overflow('research-1440');

    // =========== 4. 团购开/关（真实点击） ===========
    console.log('\n[4] 团购活动（真实点击）');
    await page.click('[data-act="tab"][data-tab="campaign"]', { desc: '切换「团购活动」标签', verify: `MT.UI.Setup._debug.getTab() === 'campaign'` });
    await page.click('[data-act="pick-campaign"][data-id="second_half"]', { desc: '选中活动「第二杯半价」', verify: `!!document.querySelector('[data-act="add-campaign"][data-id="second_half"]')` });
    await page.click('[data-act="add-campaign"][data-id="second_half"]', {
      desc: '签约团购活动',
      verify: 'MT.App.getState().campaigns.length === 1'
    });
    check('团购：打开活动', (await page.state('return s.campaigns.length;')) === 1);
    await page.click('[data-act="remove-campaign"]', {
      desc: '提前结束团购活动',
      verify: 'MT.App.getState().campaigns.length === 0'
    });
    check('团购：关闭活动', (await page.state('return s.campaigns.length;')) === 0);

    // =========== 5. 员工招聘/排班（真实点击） ===========
    console.log('\n[5] 员工招聘 / 排班（真实点击）');
    await page.click('[data-act="tab"][data-tab="staff"]', { desc: '切换「员工」标签', verify: `MT.UI.Setup._debug.getTab() === 'staff'` });
    let candidateCount = await page.state('return s.staff.candidates.length;');
    if (candidateCount === 0) {
      await page.click('[data-act="refresh-candidates"]', { desc: '刷新今日候选', verify: 'MT.App.getState().staff.candidates.length > 0' });
      candidateCount = await page.state('return s.staff.candidates.length;');
    }
    let makerIndex = await page.state('return s.staff.candidates.findIndex(c => c.role === "maker");');
    if (makerIndex < 0) {
      // 候选随机不到制茶师时，合成一个制茶师候选（报告里注明）
      await page.evaluate(`(() => {
        const s = MT.App.getState();
        if (!s.staff.candidates.length) return false;
        const c = s.staff.candidates[0];
        c.role = 'maker'; c.roleName = '制茶师'; c.glyph = '茶'; c.color = '#e08b5f';
        MT.App.refresh();
        return true;
      })()`);
      synth('今日候选没有制茶师时，将第 1 位候选调整为「制茶师」（真实招聘/排班按钮仍走 UI 点击）');
      makerIndex = 0;
    }
    await page.click('[data-act="hire"][data-index="' + makerIndex + '"]', {
      desc: '招聘候选 #' + makerIndex,
      verify: 'MT.App.getState().staff.roster.length === 1'
    });
    const staffId = await page.state('return s.staff.roster[0] && s.staff.roster[0].id;');
    check('员工：招聘成功', !!staffId);
    const cashBeforeRefresh = await page.state('return s.cash;');
    await page.click('[data-act="refresh-candidates"]', {
      desc: '付费刷新招聘候选',
      verify: 'MT.App.getState().staff.paidRefreshes === 1'
    });
    const refreshSnap = await page.state('return { cash: s.cash, paid: s.staff.paidRefreshes, count: s.staff.candidates.length };');
    check('员工：付费刷新候选', refreshSnap.paid === 1 && refreshSnap.count === 3 && refreshSnap.cash < cashBeforeRefresh, JSON.stringify(refreshSnap));
    await page.click('[data-act="hire-temp"][data-role="rider"]', {
      desc: '临时招聘一名外送兼职',
      verify: 'MT.App.getState().staff.roster.some(x => x.temporary === true)'
    });
    const tempHire = await page.state(`const t = s.staff.roster.find(x => x.temporary); return t ? { name: t.name, station: t.station, wage: t.wage } : null;`);
    check('员工：临时兼职当日到岗', !!tempHire && tempHire.station === 'rider', JSON.stringify(tempHire));
    await page.click('[data-act="assign-staff"][data-id="' + staffId + '"]', {
      desc: '排班「上岗」到制作岗',
      verify: `MT.App.getState().staff.roster[0].station === 'maker'`
    });
    check('员工：排班到制作岗', (await page.state('return s.staff.roster[0].station;')) === 'maker', 'staff=' + staffId);
    await page.click('[data-act="toggle-skill"][data-id="' + staffId + '"][data-station="packer"]', {
      desc: '多岗位：兼打包岗',
      verify: `MT.App.getState().staff.roster[0].stations.includes('packer') && MT.App.getState().staff.roster[0].stations.includes('maker')`
    });
    check('员工：同兼制作与打包', (await page.state(`return (s.staff.roster[0].stations || []).slice();`)).indexOf('packer') >= 0);
    await page.evaluate(`(() => { window.scrollTo(0,0); const b=document.querySelector('.work-body'); if(b) b.scrollTop=0; return true; })()`);
    await page.screenshot('qa-1440-staff.png');
    // 先排班再休息，保证准备阶段没有员工抢先接单（稍后用 Core 重新排班来验证自动制作）
    await page.click('[data-act="assign-staff"][data-id="' + staffId + '"]', {
      desc: '点击「休息」取消排班（避免抢手工台的单）',
      verify: `MT.App.getState().staff.roster[0].station === 'none' && MT.App.getState().staff.roster[0].stations.length === 0`
    });
    check('员工：休息后完全下岗', (await page.state(`return s.staff.roster[0].stations.length === 0;`)) === true);

    // =========== 6. 外卖平台（真实点击） ===========
    console.log('\n[6] 外卖平台（真实点击）');
    await page.click('[data-act="tab"][data-tab="platform"]', { desc: '切换「外卖」标签', verify: `MT.UI.Setup._debug.getTab() === 'platform'` });
    await page.click('[data-act="toggle-platform"][data-id="blue"]', {
      desc: '开启「小蓝外卖」接单',
      verify: 'MT.App.getState().platforms.blue.enabled === true'
    });
    check('外卖：平台开启', await page.state('return s.platforms.blue.enabled;'));
    await page.click('[data-act="rider-mode"][data-id="blue"][data-mode="self"]', {
      desc: '外卖切到自营骑手',
      verify: `MT.App.getState().platforms.blue.riderMode === 'self'`
    });
    check('外卖：可选自营骑手', (await page.state('return s.platforms.blue.riderMode;')) === 'self');

    // =========== 6b. 银行贷款 / 店名 ===========
    console.log('\n[6b] 银行贷款 / 自定义店名');
    await page.click('[data-act="tab"][data-tab="bank"]', { desc: '切换「资金」标签', verify: `MT.UI.Setup._debug.getTab() === 'bank'` });
    let bankSnap = await page.state('return { loans: s.bank.loans.length, debt: s.debt, cash: s.cash };');
    check('银行：打开资金页', bankSnap.loans === 0 && bankSnap.debt === 0, JSON.stringify(bankSnap));
    await page.click('[data-act="take-loan"][data-offer="small"]', {
      desc: '借一笔小额周转',
      verify: 'MT.App.getState().bank.loans.length === 1'
    });
    bankSnap = await page.state('return { loans: s.bank.loans.length, debt: s.debt, cash: s.cash };');
    check('银行：借款到账并记债', bankSnap.loans === 1 && bankSnap.debt > 0, JSON.stringify(bankSnap));
    await page.screenshot('qa-1440-bank.png');
    await page.click('[data-act="repay-loan"]', {
      desc: '还清银行贷款',
      verify: 'MT.App.getState().bank.loans.length === 0'
    });
    check('银行：可提前还清', (await page.state('return s.bank.loans.length;')) === 0);

    await page.evaluate(`(() => { window.prompt = () => '半糖小铺'; return true; })()`);
    await page.click('[data-act="rename-shop"]', {
      desc: '自定义店名',
      verify: `MT.App.getState().shopName === '半糖小铺'`
    });
    check('店名：招牌已更换', (await page.state('return s.shopName;')) === '半糖小铺');

    // =========== 7. 开门营业（真实点击） ===========
    console.log('\n[7] 开门营业（真实点击）');
    await page.click('[data-act="tab"][data-tab="prep"]', { desc: '回到「备料」标签' });
    await sleep(200);
    await page.screenshot('qa-1440-prep.png');
    await page.overflow('prep-ready-1440');
    const forecast = await page.state('const f = MT.Core.forecast(s); return { expected: f.expectedOrders, walkin: f.walkinOrders, delivery: f.deliveryOrders };');
    await page.click('[data-act="open-shop"]', {
      desc: '开门营业',
      verify: 'MT.App.getState().phase === "service"'
    });
    check('开门：进入营业阶段', (await page.phase()) === 'service', '预计 ' + JSON.stringify(forecast));
    check('开门：生成排单', (await page.state('return s.service.plan.length;')) > 0);
    const planStats = await page.state(`return s.service.planStats ? {
      total: s.service.planStats.total,
      plan: s.service.plan.length,
      walkin: s.service.planStats.walkinOrders,
      delivery: s.service.planStats.deliveryOrders,
      groupbuy: s.service.planStats.groupBuyOrders
    } : null;`);
    check('开门：实际排单写入 planStats', !!planStats && planStats.total === planStats.plan, JSON.stringify(planStats));

    // =========== 8. 营业：手工制作错误配方（真实点击） ===========
    console.log('\n[8] 营业 · 手工台做一杯错误配方（真实点击）');
    await page.waitFor(`MT.App.getState().orders.some(o => o.type === 'walkin' && o.status === 'queued' && !o.staffId)`, 45000, '可手工制作的堂食订单出现');
    await page.overflow('service-1440');
    const manualOrder = await page.state(`
      const o = s.orders.filter(x => x.type === 'walkin' && x.status === 'queued' && !x.staffId).sort((a,b)=>a.createdAt-b.createdAt)[0];
      return o ? { id: o.id, drinkId: o.drinkId, targetTea: o.targetCup.tea, patience: o.patience } : null;`);
    check('营业：出现可手工制作的排队订单', !!manualOrder, manualOrder ? manualOrder.drinkId + ' ' + manualOrder.id : '');
    if (!manualOrder) throw new Error('没有可手工制作的订单');

    // 营业中换岗：加打包岗再点一次还原，确保不改变后续自动制作流程。
    const stationBefore = await page.state(`const p = s.staff.roster.find(x => x.id === ${JSON.stringify(staffId)}); return p ? (p.stations || []).slice() : null;`);
    if (stationBefore) {
      await page.click('[data-act="staff-station"][data-id="' + staffId + '"][data-station="packer"]', {
        desc: '营业中把店员换到打包岗',
        verify: `((MT.App.getState().staff.roster.find(x=>x.id===${JSON.stringify(staffId)})||{}).stations||[]).indexOf('packer') >= 0`
      });
      await page.click('[data-act="staff-station"][data-id="' + staffId + '"][data-station="packer"]', {
        desc: '营业中把打包岗取消',
        verify: `((MT.App.getState().staff.roster.find(x=>x.id===${JSON.stringify(staffId)})||{}).stations||[]).indexOf('packer') < 0`
      });
      check('营业：员工可现场换岗', true, JSON.stringify(stationBefore));
    } else {
      check('营业：员工可现场换岗', false, '员工不存在');
    }

    // 加急：点一下再取消，验证按钮与状态都生效。
    await page.click('[data-act="pin-order"][data-order-id="' + manualOrder.id + '"]', {
      desc: '给排队单加急',
      verify: `(MT.App.getState().orders.find(o=>o.id===${JSON.stringify(manualOrder.id)})||{}).priority === true`
    });
    await page.click('[data-act="pin-order"][data-order-id="' + manualOrder.id + '"]', {
      desc: '取消加急',
      verify: `(MT.App.getState().orders.find(o=>o.id===${JSON.stringify(manualOrder.id)})||{}).priority === false`
    });
    check('营业：订单可加急/取消', true, manualOrder.id);
    await sleep(350);
    const serviceVisual = await page.evaluate(`({
      line: !!document.querySelector('.svc-line'),
      cups: document.querySelectorAll('.svc-order-cup svg').length,
      flows: document.querySelectorAll('.svc-flow').length
    })`);
    check('营业：流水线、订单杯图、阶段进度可见', serviceVisual.line && serviceVisual.cups > 0 && serviceVisual.flows > 0, JSON.stringify(serviceVisual));
    await page.click('[data-act="open-prep"]', {
      desc: '营业中打开备料间',
      verify: '!!document.querySelector(".svc-prep-panel")'
    });
    check('营业：备料面板打开', !!(await page.evaluate('!!document.querySelector(".svc-prep-panel")')));
    await page.screenshot('qa-1440-prep-live.png');
    const prepBefore = await page.state('return s.prepTasks.length;');
    const prepButton = await page.evaluate(`(() => {
      const b = document.querySelector('.svc-prep-panel [data-act="start-prep"]');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    await sleep(250);
    const prepAfter = await page.state('return s.prepTasks.length;');
    check('营业：可以在开门后备料', !!prepButton && prepAfter > prepBefore, prepBefore + ' → ' + prepAfter);
    await page.click('[data-act="close-prep"]', {
      desc: '关闭备料间',
      verify: '!document.querySelector(".svc-prep-panel")'
    });
    await page.click('[data-act="order"][data-order-id="' + manualOrder.id + '"]', {
      desc: '点订单「亲手制作」',
      verify: '!!document.querySelector(".svc-manual")'
    });
    check('手工台：打开', !!(await page.evaluate('!!document.querySelector(".svc-manual")')));
    const seq = await page.evaluate(`({ steps: document.querySelectorAll('.svc-seq-step').length, moves: document.querySelectorAll('[data-act="seq-move"]:not([disabled])').length, cup: !!document.querySelector('.svc-cup-build svg') })`);
    check('手工台：制作顺序 + 杯图', seq.steps > 0 && seq.cup, JSON.stringify(seq));
    if (seq.moves > 0) {
      const seqFirst = await page.evaluate(`document.querySelector('.svc-seq-step b') ? document.querySelector('.svc-seq-step b').textContent : null`);
      await page.click('[data-act="seq-move"]:not([disabled])', { desc: '手工台调整制作顺序' });
      const seqSecond = await page.evaluate(`document.querySelector('.svc-seq-step b') ? document.querySelector('.svc-seq-step b').textContent : null`);
      check('手工台：顺序按钮生效', seqFirst !== seqSecond, (seqFirst || '') + ' → ' + (seqSecond || ''));
    } else {
      check('手工台：顺序按钮存在（该饮品只有一步）', seq.steps > 0);
    }
    // 真实点击一个错误茶底（与订单目标不同且有库存）
    const wrongTea = await page.evaluate(`(() => {
      const s = MT.App.getState();
      const o = s.orders.find(x => x.id === ${JSON.stringify(manualOrder.id)});
      const target = o && o.targetCup ? o.targetCup.tea : null;
      const teas = ['four', 'jasmine', 'dahongpao'].filter(id => id !== target);
      const pick = teas.find(id => MT.Core.availableServings(s, id) > 0) || teas[0];
      return pick || null;
    })()`);
    if (wrongTea) {
      await page.click('[data-act="pick"][data-part="tea"][data-value="' + wrongTea + '"]', {
        desc: '手工台选择错误茶底：' + wrongTea
      });
    }
    await sleep(200);
    await page.evaluate(`(() => { window.scrollTo(0,0); const b=document.querySelector('.work-body'); if(b) b.scrollTop=0; return true; })()`);
    await sleep(200);
    await page.screenshot('qa-1440-manual.png');
    await page.click('[data-act="serve"]', {
      desc: '手工台「出杯」（错误配方）',
      verify: '!!document.querySelector(".svc-result-card")'
    });
    const wrongResult = await page.state(`
      const o = s.orders.find(x => x.id === ${JSON.stringify(manualOrder.id)});
      return { status: o ? o.status : null, rating: o && o.review ? o.review.rating : null,
               coreWrong: o && o.review ? o.review.coreWrong : null, madeBy: o ? o.madeBy : null,
               resultCard: !!document.querySelector('.svc-result-card'),
               errorBanner: (document.querySelector('#error-banner') || {}).hidden === false };`);
    check('错误出杯：仍能出杯（status=done）', wrongResult.status === 'done', JSON.stringify(wrongResult));
    check('错误出杯：评价低（coreWrong 且 ≤3.5 星）', wrongResult.coreWrong === true && wrongResult.rating <= 3.5, 'rating=' + wrongResult.rating);
    check('错误出杯：页面无错误横幅', wrongResult.errorBanner === false);
    await page.evaluate(`(() => { const el = document.querySelector('.svc-result-card'); if (el) el.scrollIntoView({ block: 'center' }); return true; })()`);
    await sleep(350);
    await page.screenshot('qa-1440-manual-wrong.png');
    await page.click('[data-act="dismiss-result"]', { desc: '关闭出杯结果卡' });

    // =========== 9. 员工自动制作（合成排班 + 等待真实 tick） ===========
    console.log('\n[9] 员工自动制作');
    const assigned = await page.evaluate(`(() => {
      const s = MT.App.getState();
      const r = MT.Core.assignStaff(s, ${JSON.stringify(staffId)}, 'maker');
      MT.App.refresh();
      return r;
    })()`);
    synth('通过页面内 MT.Core.assignStaff 把员工重新排到制作岗（该员工由 UI 招聘/排班过）');
    check('员工：重新排班成功', assigned && assigned.ok === true);
    await page.waitFor('MT.App.getState().orders.some(o => o.madeBy === "staff" && o.status === "done")', 90000, '员工自动完成 1 单');
    const staffResult = await page.state(`
      const o = s.orders.find(x => x.madeBy === 'staff' && x.status === 'done');
      return { id: o.id, rating: o.review ? o.review.rating : null, staffId: o.staffId, served: s.stats.served, staffStation: s.staff.roster[0].station };`);
    check('员工自动制作：至少 1 单完成', !!staffResult.id, JSON.stringify(staffResult));
    check('员工自动制作：订单有评价且非 NaN', Number.isFinite(staffResult.rating));
    const staffXp = await page.state('return (s.staff.roster[0].xp || {}).maker || 0;');
    check('员工：制作经验增长', staffXp > 0, 'maker xp=' + staffXp);

    // =========== 10. 外卖订单（真实 tick，平台自动打包/骑手） ===========
    console.log('\n[10] 外卖打包 / 配送');
    await page.waitFor(`MT.App.getState().orders.some(o => o.type === 'delivery' && (o.status === 'packing' || o.status === 'delivering'))`, 180000, '外卖进入打包/配送');
    const activeDelivery = await page.state(`const o = s.orders.find(x => x.type === 'delivery' && (x.status === 'packing' || x.status === 'delivering')); return o ? { id: o.id, status: o.status, rider: o.riderName || null } : null;`);
    check('外卖：出现打包/配送中的外卖单', !!activeDelivery, JSON.stringify(activeDelivery));
    // 滚动到外卖板截图
    const scrolled = await page.evaluate(`(() => { const el = document.querySelector('.svc-platforms'); if (el) { el.scrollIntoView({block:'center'}); return true; } return false; })()`);
    if (scrolled) { await sleep(300); await page.screenshot('qa-1440-delivery.png'); }
    await page.waitFor('MT.App.getState().stats.deliveries >= 1', 150000, '外卖配送完成');
    const deliveryResult = await page.state('return { deliveries: s.stats.deliveries, late: s.stats.lateDeliveries, rating: s.platforms.blue.rating, fees: s.stats.platformFees };');
    check('外卖：至少 1 单完成配送', deliveryResult.deliveries >= 1, JSON.stringify(deliveryResult));
    check('外卖：平台评分合法', Number.isFinite(deliveryResult.rating) && deliveryResult.rating >= 1 && deliveryResult.rating <= 5);
    await page.evaluate(`(() => { window.scrollTo(0,0); const b=document.querySelector('.work-body'); if(b) b.scrollTop=0; return true; })()`);
    await sleep(200);
    await page.screenshot('qa-1440-service.png');
    await page.overflow('service-running-1440');
    const serviceSnap = await page.state(`return { orders: s.orders.length, served: s.stats.served, lost: s.stats.lost, cash: s.cash, staff: s.staff.roster.length, minute: s.clock.minute };`);
    report.stateSnapshots.service = serviceSnap;
    check('营业：统计无 NaN/undefined', Object.values(serviceSnap).every(v => v === null || typeof v !== 'number' || Number.isFinite(v)), JSON.stringify(serviceSnap));
    await page.click('[data-act="request-close"]', {
      desc: '营业中请求提前打烊',
      verify: '!!document.querySelector(".svc-close-confirm")'
    });
    check('营业：提前打烊需二次确认', !!(await page.evaluate('!!document.querySelector(".svc-close-confirm")')));
    await page.click('[data-act="cancel-close"]', {
      desc: '取消提前打烊',
      verify: 'MT.App.getState().phase === "service"'
    });

    // =========== 11. 打烊 / 日结 / 下一天（真实点击） ===========
    console.log('\n[11] 打烊 / 日结 / 下一天（真实点击）');
    // 加速到打烊：合成时钟（UI 自动化无法真实等待 5 分钟营业时间）
    await page.evaluate('(() => { const s = MT.App.getState(); s.clock.minute = Math.max(s.clock.minute, 1196); return s.clock.minute; })()');
    synth('把营业时钟快进到 1196 分钟以进入打烊（20:00 后先收尾，tick 仍由 App 真实驱动）');
    await page.waitFor('MT.App.getState().phase === "closing"', 90000, '进入打烊阶段');
    check('打烊：进入 closing 阶段', (await page.phase()) === 'closing');
    await sleep(300);
    await page.screenshot('qa-1440-closing.png');
    await page.overflow('closing-1440');
    await page.click('[data-act="waste"][data-choice="recycle"]', {
      desc: '打烊页选择「分类回收」',
      verify: 'MT.App.getState().closing.wasteChoice === "recycle"'
    });
    check('打烊：废料处理方式生效', (await page.state('return s.closing.wasteChoice;')) === 'recycle');
    await page.click('[data-act="settle"]', {
      desc: '点击「日结 →」',
      verify: 'MT.App.getState().phase === "settle"'
    });
    const summary = await page.state('const x = s.lastSummary || null; return x ? { day: x.day, revenue: x.revenue, profit: x.profit, wages: x.wages, rent: x.rent, served: x.served, lost: x.lost, loans: x.loans } : null;');
    check('日结：生成结算摘要', !!summary && Number.isFinite(summary.profit), JSON.stringify(summary));
    check('日结：数值无 NaN', !!summary && [summary.revenue, summary.profit, summary.wages, summary.rent, summary.served, summary.lost, summary.loans].every(Number.isFinite), JSON.stringify(summary));
    await sleep(300);
    await page.screenshot('qa-1440-settle.png');
    await page.overflow('settle-1440');
    await page.click('[data-act="next-day"]', {
      desc: '点击「下一天 · 第 2 天 →」',
      verify: 'MT.App.getState().phase === "prep" && MT.App.getState().day === 2'
    });
    check('下一天：进入第 2 天准备阶段', (await page.state('return { day: s.day, phase: s.phase };')).day === 2);
    const fingerprint = await page.state(`return {
      day: s.day, phase: s.phase, cash: Math.round(s.cash),
      grapePrice: (s.menu.find(m => m.drinkId === 'grape') || {}).price,
      research: s.research.nodes.slice(),
      staff: s.staff.roster.map(x => ({ id: x.id, role: x.role, station: x.station })),
      blue: s.platforms.blue.enabled, rep: Math.round(s.rep)
    };`);
    report.stateSnapshots.day2Fingerprint = fingerprint;
    await page.evaluate('MT.App.save(true)');
    synth('调用 MT.App.save(true) 强制落盘，保证刷新后能读档');

    // =========== 12. 刷新页面 → 继续经营（真实点击） ===========
    console.log('\n[12] 刷新页面 → 继续经营（持久化）');
    await page.reloadAndWaitTitle();
    const continueVisible = await page.evaluate(`(() => { const b = document.querySelector('#btn-continue'); return !!(b && !b.hidden && b.offsetParent !== null); })()`);
    check('刷新后：检测到存档，「继续经营」按钮可见', continueVisible);
    await page.click('#btn-continue', {
      desc: '标题页点击「继续经营」',
      verify: 'MT.App.getState().phase === "prep" || MT.App.getState().phase === "service"'
    });
    const restored = await page.state(`return {
      day: s.day, phase: s.phase, cash: Math.round(s.cash),
      grapePrice: (s.menu.find(m => m.drinkId === 'grape') || {}).price,
      research: s.research.nodes.slice(),
      staff: s.staff.roster.map(x => ({ id: x.id, role: x.role, station: x.station })),
      blue: s.platforms.blue.enabled, rep: Math.round(s.rep)
    };`);
    check('持久化：日期保持', restored.day === fingerprint.day, fingerprint.day + ' → ' + restored.day);
    check('持久化：调价保持', restored.grapePrice === fingerprint.grapePrice, fingerprint.grapePrice + ' → ' + restored.grapePrice);
    check('持久化：研发节点保持', JSON.stringify(restored.research) === JSON.stringify(fingerprint.research), JSON.stringify(restored.research));
    check('持久化：员工保持', JSON.stringify(restored.staff) === JSON.stringify(fingerprint.staff), JSON.stringify(restored.staff));
    check('持久化：外卖平台状态保持', restored.blue === fingerprint.blue);
    check('持久化：口碑保持', restored.rep === fingerprint.rep, fingerprint.rep + ' → ' + restored.rep);
    await page.overflow('prep-day2-1440');

    // =========== 13. 390×844 手机视口 ===========
    console.log('\n[13] 手机视口 390×844');
    await page.setViewport(MOBILE);
    await page.reloadAndWaitTitle();
    await page.overflow('title-390');
    await page.screenshot('qa-390-title.png');
    await page.click('#btn-continue', {
      desc: '手机视口点击「继续经营」',
      verify: 'MT.App.getState().phase === "prep"'
    });
    await sleep(300);
    await page.overflow('prep-390');
    await page.screenshot('qa-390-prep.png');
    // 手机视口下检查菜单 / 研发标签的横向溢出
    await page.click('[data-act="tab"][data-tab="menu"]', { desc: '手机视口切换「菜单定价」标签', verify: `MT.UI.Setup._debug.getTab() === 'menu'` });
    await sleep(200);
    await page.overflow('menu-390');
    await page.screenshot('qa-390-menu.png');
    await page.click('[data-act="tab"][data-tab="research"]', { desc: '手机视口切换「研发设备」标签', verify: `MT.UI.Setup._debug.getTab() === 'research'` });
    await sleep(200);
    await page.overflow('research-390');
    await page.screenshot('qa-390-research.png');
    await page.click('[data-act="tab"][data-tab="bank"]', { desc: '手机视口切换「资金」标签', verify: `MT.UI.Setup._debug.getTab() === 'bank'` });
    await page.overflow('bank-390');
    await page.screenshot('qa-390-bank.png');
    await page.click('[data-act="tab"][data-tab="prep"]', { desc: '手机视口回到「备料」标签', verify: `MT.UI.Setup._debug.getTab() === 'prep'` });
    // 手机视口用真实点击备料并开门（第 2 天没有库存）
    await page.click('[data-act="start-prep"][data-ing="four"]', {
      desc: '手机视口 · 茶炉开工 four',
      verify: 'MT.App.getState().prepTasks.length === 1'
    });
    await page.click('[data-act="start-prep"][data-ing="cheese"]', {
      desc: '手机视口 · 奶盖台开工 cheese',
      verify: 'MT.App.getState().prepTasks.length === 2'
    });
    await page.click('[data-act="start-prep"][data-ing="grape"]', {
      desc: '手机视口 · 水果台开工 grape',
      verify: 'MT.App.getState().prepTasks.length === 3'
    });
    await page.waitFor('MT.App.getState().prepTasks.every(t => MT.App.getState().clock.minute >= t.readyAt)', 20000, '手机视口备料完成');
    for (let i = 0; i < 3; i++) {
      const first = await page.state('const t = s.prepTasks[0]; return t ? { id: t.id, ing: t.ingredientId } : null;');
      if (!first) break;
      await page.click('[data-act="collect-prep"][data-id="' + first.id + '"]', {
        desc: '手机视口 · 起锅收取 ' + first.ing,
        verify: `!MT.App.getState().prepTasks.some(t => t.id === ${JSON.stringify(first.id)})`
      });
    }
    await page.click('[data-act="open-shop"]', {
      desc: '手机视口 · 开门营业',
      verify: 'MT.App.getState().phase === "service"'
    });
    await page.waitFor('MT.App.getState().orders.length > 0', 30000, '手机视口订单出现');
    await sleep(400);
    await page.overflow('service-390');
    await page.evaluate('window.scrollTo(0,0)');
    await page.screenshot('qa-390-service.png');

    // =========== 14. 汇总检查 ===========
    console.log('\n[14] 汇总检查');
    check('控制台 console.error 为 0', report.consoleErrors.length === 0, JSON.stringify(report.consoleErrors.slice(0, 5)));
    check('页面异常 pageexception 为 0', report.pageExceptions.length === 0, JSON.stringify(report.pageExceptions.slice(0, 5)));
    check('Log.entryAdded error 为 0', report.logErrors.length === 0, JSON.stringify(report.logErrors.slice(0, 5)));
    check('外部网络请求为 0', report.externalRequests.length === 0, JSON.stringify(report.externalRequests.slice(0, 5)));
    check('资源加载失败为 0', report.failedRequests.length === 0, JSON.stringify(report.failedRequests.slice(0, 5)));
    const desktopShots = report.screenshots.filter(s => /-1440-/.test(s.name));
    const mobileShots = report.screenshots.filter(s => /-390-/.test(s.name));
    check('1440×900 截图 ≥ 2 张', desktopShots.length >= 2, desktopShots.map(s => s.name).join(', '));
    check('390×844 截图 ≥ 2 张', mobileShots.length >= 2, mobileShots.map(s => s.name).join(', '));
    const overflowBad = Object.entries(report.overflow).filter(([, m]) => m.delta > 0);
    check('所有已测视口无横向溢出', overflowBad.length === 0, overflowBad.map(([k, m]) => k + ':' + m.delta).join(', '));
  } catch (err) {
    report.ok = false;
    report.fatal = err && err.stack ? err.stack : String(err);
    console.error('\n冒烟流程异常: ' + (err && err.message ? err.message : err));
  } finally {
    report.edgeLog = edgeLog;
    await cleanup();
    report.finishedAt = new Date().toISOString();
    report.screenshots.sort((a, b) => a.name.localeCompare(b.name));
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
    const pass = report.checks.filter(c => c.ok).length;
    const fail = report.checks.filter(c => !c.ok).length;
    console.log('\n================ QA 冒烟报告 ================');
    console.log('检查: ' + pass + ' 通过 / ' + fail + ' 失败 / 共 ' + report.checks.length);
    console.log('截图: ' + report.screenshots.length + ' 张 → ' + SHOT_DIR);
    console.log('真实点击: ' + report.uiClicks.length + ' 次；状态合成/加速: ' + report.synthesized.length + ' 处');
    console.log('console.error=' + report.consoleErrors.length +
      ' pageexception=' + report.pageExceptions.length +
      ' logError=' + report.logErrors.length +
      ' 外部请求=' + report.externalRequests.length +
      ' 加载失败=' + report.failedRequests.length);
    const badOverflow = Object.entries(report.overflow).filter(([, m]) => m.delta > 0);
    console.log('横向溢出: ' + (badOverflow.length ? badOverflow.map(([k, m]) => k + '=' + m.delta + 'px').join(', ') : '无'));
    console.log('完整报告 JSON: ' + REPORT_PATH);
    console.log('结果: ' + (report.ok ? 'PASS' : 'FAIL'));
    console.log('==============================================');
    if (!report.ok) process.exitCode = 1;
  }
}

main().catch(err => {
  console.error('冒烟脚本崩溃: ' + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
});
