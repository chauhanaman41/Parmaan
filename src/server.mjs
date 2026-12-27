// HTTP server — REST API + static web/ (no build step, no runtime deps).
// Binds 127.0.0.1:4310 by default; request body capped at 50 MiB
// (API_CONTRACTS §7). Interrupted running cases are marked failed on startup.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOST, PORT, WEB_DIR, providerMode } from './config.mjs';
import { id, parseMultipartBody } from './util.mjs';
import { listCases, updateCase } from './evidence.mjs';
import { record } from './audit.mjs';
import { handle } from './api.mjs';

const MAX_BODY = 50 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export function markInterruptedRuns() {
  for (const c of listCases()) {
    if (c.status === 'running') {
      updateCase(c.id, { status: 'failed', stage: 'failed', error: 'interrupted (server restart)' });
      record('system', 'case.completed', c.id, { status: 'failed', error: 'interrupted (server restart)' });
    }
  }
}

function serveStatic(pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return null; }
  rel = rel.replace(/^\/+/, '');
  const file = normalize(join(WEB_DIR, rel === '' ? 'index.html' : rel));
  if (!file.startsWith(WEB_DIR) || !existsSync(file) || !statSync(file).isFile()) return null;
  return {
    status: 200,
    headers: { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' },
    body: readFileSync(file),
  };
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return { tooLarge: true };
    chunks.push(chunk);
  }
  return { buf: Buffer.concat(chunks) };
}

const ERROR_STATUS = { INVALID_INPUT: 400, UNAUTHORIZED: 401, INSUFFICIENT_CREDITS: 402, NOT_FOUND: 404, CONFLICT: 409, RATE_LIMITED: 429, PROVIDER_ERROR: 502 };

function parseJsonBody(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw Object.assign(new Error(`invalid JSON body: ${e.message}`), { code: 'INVALID_INPUT' });
  }
}

export function startServer({ host = HOST, port = PORT } = {}) {
  markInterruptedRuns();
  const server = createServer(async (req, res) => {
    const requestId = id('req');
    const method = req.method || 'GET';
    if (method === 'POST' && req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
      res.writeHead(403);
      res.end();
      return;
    }
    let pathname;
    try { pathname = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`).pathname; } catch { pathname = '/'; }
    try {
      const isApi = pathname === '/health' || pathname.startsWith('/api/');
      if (!isApi && method === 'GET') {
        const file = serveStatic(pathname);
        if (file) {
          res.writeHead(file.status, file.headers);
          res.end(file.body);
          return;
        }
      }
      const { buf, tooLarge } = await readBody(req);
      if (tooLarge) {
        res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: { code: 'INVALID_INPUT', message: 'request body exceeds 50 MiB', request_id: requestId } }));
        return;
      }
      let body = null;
      let parts = null;
      const ctype = req.headers['content-type'] || '';
      if (ctype.startsWith('multipart/form-data')) {
        const m = /boundary="?([^";]+)"?/.exec(ctype);
        if (!m) throw Object.assign(new Error('missing multipart boundary'), { code: 'INVALID_INPUT' });
        parts = parseMultipartBody(buf, m[1]);
        const manifest = parts.find((p) => p.name === 'manifest' && !p.filename);
        if (!manifest) throw Object.assign(new Error('multipart upload requires a manifest field'), { code: 'INVALID_INPUT' });
        body = parseJsonBody(manifest.data.toString('utf8'));
      } else if (buf.length) {
        body = parseJsonBody(buf.toString('utf8'));
      }
      const out = await handle({ method, path: pathname, body, parts, requestId });
      res.writeHead(out.status, out.headers || {});
      res.end(out.body);
    } catch (e) {
      const code = e && ERROR_STATUS[e.code] ? e.code : 'INTERNAL';
      res.writeHead(ERROR_STATUS[code] || 500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { code, message: (e && e.message) || String(e), request_id: requestId } }));
    }
  });
  server.listen(port, host);
  return server;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  startServer();
  const mode = providerMode() === 'sarvam' ? 'LIVE Sarvam • requests may spend credits' : 'Mock • no credits';
  console.log(`Pramaan listening on http://${HOST}:${PORT} • ${mode}`);
}
