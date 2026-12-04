import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deepMergeConfig, DEFAULT_CONFIG } from '../src/shared/constants.mjs';
import { redactSecretText, writeFileAtomicSync } from '../src/shared/fs-safe.mjs';
import { createDataStore } from '../src/store/data-store.mjs';
import {
  createLocalHttpServer,
  timingSafeTokenEqual,
  validateHostHeader,
  validateOriginHeader,
} from '../src/daemon/http-server.mjs';

function createMockReq({ method = 'GET', url = '/health', headers = {}, body = '' } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = { host: '127.0.0.1:45678', ...headers };
  queueMicrotask(() => {
    if (body) {
      req.emit('data', Buffer.from(body, 'utf8'));
    }
    req.emit('end');
  });
  return req;
}

function createMockRes() {
  let statusCode = 0;
  let headers = {};
  let rawBody = '';
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });
  return {
    writeHead(code, hdrs) {
      statusCode = code;
      headers = hdrs || {};
    },
    end(chunk = '') {
      rawBody += chunk ? String(chunk) : '';
      resolveDone({
        statusCode,
        headers,
        body: rawBody ? JSON.parse(rawBody) : null,
      });
    },
    done,
  };
}

test('deepMergeConfig blocks prototype pollution and DataStore backs up corrupt JSON', () => {
  const malicious = JSON.parse('{"__proto__":{"polluted":"yes"},"sleep":{"start":"01:00"}}');
  const merged = deepMergeConfig(DEFAULT_CONFIG, malicious);
  assert.equal(({}).polluted, undefined);
  assert.equal(merged.sleep.start, '01:00');
  assert.equal(merged.sleep.end, '08:00');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-store-'));
  try {
    const dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'config.json'), '{corrupt-json', 'utf8');

    const store = createDataStore({ pluginRoot: tmpDir, dataDir });
    const initialized = store.init();
    assert.equal(initialized.config.defaultBar, '5h');

    const files = fs.readdirSync(dataDir);
    assert.ok(files.some((f) => f.startsWith('config.json.corrupt.')));

    writeFileAtomicSync(path.join(dataDir, 'atomic.txt'), 'hello-atomic');
    assert.equal(fs.readFileSync(path.join(dataDir, 'atomic.txt'), 'utf8'), 'hello-atomic');

    store.writeRuntimeInfo({ host: '127.0.0.1', port: 12345, pid: 999 });
    const runtimeText = fs.readFileSync(path.join(dataDir, 'runtime.json'), 'utf8');
    assert.equal(runtimeText.includes('csrf'), false);
    assert.equal(runtimeText.includes('token'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('HTTP host/origin/token validators and local route security checks', async () => {
  assert.equal(validateHostHeader('127.0.0.1:8080'), true);
  assert.equal(validateHostHeader('localhost:3000'), true);
  assert.equal(validateHostHeader('[::1]:9222'), true);
  assert.equal(validateHostHeader('evil.example.com:8080'), false);

  assert.equal(validateOriginHeader(undefined), true);
  assert.equal(validateOriginHeader('vscode-file://vscode-app'), true);
  assert.equal(validateOriginHeader('http://127.0.0.1:3000'), true);
  assert.equal(validateOriginHeader('http://127.0.0.1.evil.com'), false);
  assert.equal(validateOriginHeader('https://attacker.example'), false);

  assert.equal(timingSafeTokenEqual('abc123', 'abc123'), true);
  assert.equal(timingSafeTokenEqual('short', 'much-longer-token'), false);
  assert.equal(timingSafeTokenEqual('', ''), false);

  assert.throws(() => createLocalHttpServer({ host: '0.0.0.0' }), /127\.0\.0\.1/);

  let refreshCalled = 0;
  const httpSvc = createLocalHttpServer({
    host: '127.0.0.1',
    authToken: 'secret-token-xyz',
    getHealth: () => ({ lsConfigured: true }),
    getState: () => ({ activePoolId: 'gemini' }),
    onRefresh: async (body) => {
      refreshCalled += 1;
      return { refreshed: true, force: Boolean(body.force) };
    },
  });

  // 恶意 Host -> 403
  {
    const req = createMockReq({ headers: { host: 'evil.com' } });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 403);
  }

  // 恶意 Origin -> 403
  {
    const req = createMockReq({ headers: { origin: 'https://evil.com' } });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 403);
  }

  // GET /health -> 200
  {
    const req = createMockReq({ method: 'GET', url: '/health' });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 200);
    assert.equal(out.body.lsConfigured, true);
  }

  // POST /api/refresh 缺 token -> 401
  {
    const req = createMockReq({ method: 'POST', url: '/api/refresh', body: '{"force":true}' });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 401);
  }

  // POST /api/refresh 正确 token -> 200
  {
    const req = createMockReq({
      method: 'POST',
      url: '/api/refresh',
      headers: { 'x-paw-pace-token': 'secret-token-xyz', origin: 'vscode-file://vscode-app' },
      body: '{"force":true}',
    });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 200);
    assert.equal(out.body.result.force, true);
    assert.equal(refreshCalled, 1);
  }

  // POST /api/refresh 超大 body (>16KB) -> 413
  {
    const req = createMockReq({
      method: 'POST',
      url: '/api/refresh',
      headers: { 'x-paw-pace-token': 'secret-token-xyz' },
      body: JSON.stringify({ pad: 'a'.repeat(20 * 1024) }),
    });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 413);
  }
});

test('redactSecretText masks tokens, query secrets, and email addresses', () => {
  const raw = 'POST http://user:pass@127.0.0.1:2737/rpc?token=abc123 x-codeium-csrf-token: my-secret-csrf user@example.com';
  const safe = redactSecretText(raw);
  assert.equal(safe.includes('pass'), false);
  assert.equal(safe.includes('abc123'), false);
  assert.equal(safe.includes('my-secret-csrf'), false);
  assert.equal(safe.includes('user@example.com'), false);
});
