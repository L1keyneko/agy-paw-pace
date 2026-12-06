import crypto from 'node:crypto';
import http from 'node:http';
import { redactSecretText } from '../shared/fs-safe.mjs';

const LOCAL_HOST_RE = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const LOCAL_ORIGIN_RE = /^(?:vscode-file:\/\/|app:\/\/|file:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$))/i;
const MAX_BODY_BYTES = 16 * 1024;

export function validateHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string') return false;
  const trimmed = hostHeader.trim();
  return LOCAL_HOST_RE.test(trimmed);
}

export function validateOriginHeader(originHeader) {
  if (originHeader === undefined || originHeader === null || originHeader === '') {
    return true;
  }
  if (typeof originHeader !== 'string') return false;
  const trimmed = originHeader.trim();
  if (!trimmed || trimmed === 'null') return true;
  return LOCAL_ORIGIN_RE.test(trimmed);
}

export function timingSafeTokenEqual(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  if (!actual || !expected) return false;
  const aBuf = Buffer.from(actual, 'utf8');
  const bBuf = Buffer.from(expected, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += buf.length;
      if (total > maxBytes) {
        fail(413, 'Request body too large');
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON request body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      fail(400, err && err.message ? err.message : 'Request stream error');
    });
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, statusCode, contentType, body, extraHeaders = {}) {
  const text = String(body || '');
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(text, 'utf8'),
    ...extraHeaders,
  });
  res.end(text);
}

/**
 * 创建严格绑定 127.0.0.1 并校检 Host / Origin / Token 的本地控制面 HTTP 服务。
 */
export function createLocalHttpServer({
  host = '127.0.0.1',
  port = 0,
  authToken = crypto.randomBytes(24).toString('hex'),
  getHealth = () => ({ ok: true }),
  getState = () => ({}),
  getSettingsHtml = null,
  getSettingsPanelScript = null,
  onAction = async () => ({ ok: true }),
  onRefresh = async () => ({ ok: true }),
  onReinject = async () => ({ ok: true }),
  onUpdateConfig = async () => ({ ok: true }),
  onCheckUpdate = async () => ({ ok: true }),
  onApplyUpdate = async () => ({ ok: true }),
  logger,
} = {}) {
  if (host !== '127.0.0.1') {
    throw new Error(`Local HTTP server must bind to 127.0.0.1, got "${host}"`);
  }

  async function handleRequest(req, res) {
    const headers = req && req.headers ? req.headers : {};
    if (!validateHostHeader(headers.host)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden host header' });
      return;
    }
    if (!validateOriginHeader(headers.origin)) {
      sendJson(res, 403, { ok: false, error: 'Forbidden origin header' });
      return;
    }

    const extraHeaders = {};
    if (headers.origin) {
      extraHeaders.Vary = 'Origin';
    }

    let pathname = '/';
    try {
      const urlObj = new URL(String(req.url || '/'), 'http://127.0.0.1');
      pathname = urlObj.pathname;
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid URL' }, extraHeaders);
      return;
    }

    const method = String(req.method || 'GET').toUpperCase();

    try {
      if ((pathname === '/' || pathname === '/settings.html') && typeof getSettingsHtml === 'function') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const html = await getSettingsHtml();
        sendText(res, 200, 'text/html; charset=utf-8', html, extraHeaders);
        return;
      }

      if (pathname === '/assets/settings-panel.js' && typeof getSettingsPanelScript === 'function') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const js = await getSettingsPanelScript();
        sendText(res, 200, 'application/javascript; charset=utf-8', js, extraHeaders);
        return;
      }

      if (pathname === '/health') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const health = await getHealth();
        sendJson(res, 200, { ok: true, ...health }, extraHeaders);
        return;
      }

      if (pathname === '/api/state') {
        if (method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const state = await getState();
        sendJson(res, 200, { ok: true, state }, extraHeaders);
        return;
      }

      if (
        pathname === '/api/action' ||
        pathname === '/api/refresh' ||
        pathname === '/api/reinject' ||
        pathname === '/api/config' ||
        pathname === '/api/update/check' ||
        pathname === '/api/update/apply'
      ) {
        if (method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method not allowed' }, extraHeaders);
          return;
        }
        const suppliedToken = Array.isArray(headers['x-paw-pace-token'])
          ? headers['x-paw-pace-token'][0]
          : headers['x-paw-pace-token'];
        if (!timingSafeTokenEqual(suppliedToken, authToken)) {
          sendJson(res, 401, { ok: false, error: 'Unauthorized' }, extraHeaders);
          return;
        }
        const body = await readJsonBody(req);
        if (pathname === '/api/action') {
          const result = await onAction(body);
          sendJson(res, 200, { ok: true, result }, extraHeaders);
          return;
        }
        if (pathname === '/api/refresh') {
          const result = await onRefresh(body);
          sendJson(res, 200, { ok: true, result }, extraHeaders);
          return;
        }
        if (pathname === '/api/reinject') {
          const result = await onReinject(body);
          sendJson(res, 200, { ok: true, result }, extraHeaders);
          return;
        }
        if (pathname === '/api/config') {
          const result = await onUpdateConfig(body);
          sendJson(res, 200, { ok: true, result }, extraHeaders);
          return;
        }
        if (pathname === '/api/update/check') {
          const result = await onCheckUpdate(body);
          sendJson(res, 200, { ok: true, result }, extraHeaders);
          return;
        }
        const result = await onApplyUpdate(body);
        sendJson(res, 200, { ok: true, result }, extraHeaders);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' }, extraHeaders);
    } catch (err) {
      const code = Number(err && err.statusCode) || 500;
      const msg = redactSecretText(err && err.message ? err.message : 'Internal server error');
      if (code >= 500 && logger && typeof logger.error === 'function') {
        logger.error('HTTP request error:', msg);
      }
      sendJson(res, code, { ok: false, error: msg }, extraHeaders);
    }
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res);
  });

  function start() {
    return new Promise((resolve, reject) => {
      const onErr = (err) => {
        server.off('listening', onListen);
        reject(err);
      };
      const onListen = () => {
        server.off('error', onErr);
        resolve(getAddress());
      };
      server.once('error', onErr);
      server.once('listening', onListen);
      server.listen(port, '127.0.0.1');
    });
  }

  function stop() {
    return new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
  }

  function getAddress() {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      return { host: '127.0.0.1', port: 0 };
    }
    return { host: addr.address || '127.0.0.1', port: addr.port || 0 };
  }

  return {
    server,
    handleRequest,
    authToken,
    start,
    stop,
    getAddress,
  };
}
