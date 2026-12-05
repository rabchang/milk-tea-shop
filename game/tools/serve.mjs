/* 半糖日常 2.0 · QA-01 零依赖静态服务器
 *
 * 用法：
 *   node game/tools/serve.mjs                 # http://127.0.0.1:4173/ 服务 game/
 *   node game/tools/serve.mjs --port 5000     # 自定义端口
 *   node game/tools/serve.mjs --root game --port 4173
 *
 * 只绑定 127.0.0.1，不发起任何外部请求，不依赖 npm。
 * 也可以 import { startServer } from './serve.mjs'（smoke.mjs 复用）。
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GAME_DIR = path.resolve(HERE, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

function isInside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(text);
}

/**
 * 启动静态服务器。
 * @param {{port?:number, root?:string, quiet?:boolean}} [options]
 * @returns {Promise<{server:import('node:http').Server, port:number, root:string, url:string, close:()=>Promise<void>}>}
 */
export function startServer(options = {}) {
  const requestedPort = options.port == null ? 4173 : Number(options.port);
  const root = path.resolve(options.root || GAME_DIR);
  const quiet = !!options.quiet;

  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return Promise.reject(new Error('静态目录不存在: ' + root));
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }
      const rawUrl = String(req.url || '/');
      const queryIndex = rawUrl.indexOf('?');
      const pathname = decodeURIComponent(queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl);
      if (pathname.includes('\0')) { sendText(res, 400, 'Bad Request'); return; }

      let filePath = path.resolve(root, '.' + (pathname.startsWith('/') ? pathname : '/' + pathname));
      if (!isInside(root, filePath)) { sendText(res, 403, 'Forbidden'); return; }

      let stat = await fsp.stat(filePath).catch(() => null);
      if (stat && stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        stat = await fsp.stat(filePath).catch(() => null);
      }
      if (!stat || !stat.isFile()) { sendText(res, 404, 'Not Found: ' + pathname); return; }

      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      };
      res.writeHead(200, headers);
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filePath)
        .on('error', () => { try { res.destroy(); } catch (e) { /* noop */ } })
        .pipe(res);
    } catch (err) {
      sendText(res, 500, 'Internal Error: ' + (err && err.message ? err.message : String(err)));
    }
  });

  return new Promise((resolve, reject) => {
    const onError = err => {
      if (err && err.code === 'EADDRINUSE') reject(new Error('端口被占用: ' + requestedPort));
      else reject(err);
    };
    server.once('error', onError);
    server.listen(requestedPort, '127.0.0.1', () => {
      server.removeListener('error', onError);
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : requestedPort;
      const url = 'http://127.0.0.1:' + port + '/';
      if (!quiet) console.log('[serve] 半糖日常 2.0 → ' + url + ' (root=' + root + ')');
      resolve({
        server,
        port,
        root,
        url,
        close: () => new Promise(done => server.close(() => done()))
      });
    });
  });
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = { port: 4173, root: GAME_DIR, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') { out.port = Number(argv[++i]); continue; }
    if (arg.startsWith('--port=')) { out.port = Number(arg.slice(7)); continue; }
    if (arg === '--root' || arg === '-r') { out.root = path.resolve(argv[++i] || GAME_DIR); continue; }
    if (arg.startsWith('--root=')) { out.root = path.resolve(arg.slice(7)); continue; }
    if (arg === '--quiet' || arg === '-q') { out.quiet = true; continue; }
    if (arg === '--help' || arg === '-h') { out.help = true; continue; }
    if (/^\d+$/.test(arg)) { out.port = Number(arg); continue; }
  }
  return out;
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const a = path.resolve(entry);
    const b = fileURLToPath(import.meta.url);
    return process.platform === 'win32'
      ? a.toLowerCase() === b.toLowerCase()
      : a === b;
  } catch (e) {
    return false;
  }
}

if (isDirectRun()) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log([
      '半糖日常 2.0 · 零依赖静态服务器',
      '用法: node game/tools/serve.mjs [--port 4173] [--root game] [--quiet]',
      '默认: http://127.0.0.1:4173/ 服务 game/ 目录；只绑定 127.0.0.1。'
    ].join('\n'));
    process.exit(0);
  }
  if (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535) {
    console.error('[serve] 端口无效: ' + args.port);
    process.exit(2);
  }
  try {
    const running = await startServer(args);
    const stop = async () => {
      try { await running.close(); } catch (e) { /* noop */ }
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    // 保持进程存活，直到收到信号。
    await new Promise(() => {});
  } catch (err) {
    console.error('[serve] 启动失败: ' + (err && err.message ? err.message : String(err)));
    process.exit(1);
  }
}
