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
import { renderSettingsPageHtml } from '../src/daemon/settings-ui.mjs';
import { parseCliArgs } from '../sidecars/paw-pace/main.mjs';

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
      const ct = String(headers['Content-Type'] || headers['content-type'] || '');
      let parsedBody = null;
      if (rawBody) {
        parsedBody = ct.includes('application/json') ? JSON.parse(rawBody) : rawBody;
      }
      resolveDone({
        statusCode,
        headers,
        rawBody,
        body: parsedBody,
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

test('sidecar manifest, port env parsing, and aux pane settings HTTP routes', async () => {
  const sidecarManifest = JSON.parse(
    fs.readFileSync(path.resolve('sidecars/paw-pace/sidecar.json'), 'utf8')
  );
  assert.equal(sidecarManifest.has_web_ui, true);
  assert.ok(Array.isArray(sidecarManifest.ui_config?.views));
  const auxView = sidecarManifest.ui_config.views.find(
    (v) => v && v.entrypoint === 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'
  );
  assert.ok(auxView);
  assert.equal(auxView.path, '/settings.html');

  const fromEnv = parseCliArgs([], { ANTIGRAVITY_SIDECAR_WEB_PORT: '18423' });
  assert.equal(fromEnv.httpPort, 18423);
  const fromFlag = parseCliArgs(['--port', '19999'], { ANTIGRAVITY_SIDECAR_WEB_PORT: '18423' });
  assert.equal(fromFlag.httpPort, 19999);
  const fallbackPort = parseCliArgs([], {});
  assert.equal(fallbackPort.httpPort, 0);

  const actions = [];
  const httpSvc = createLocalHttpServer({
    host: '127.0.0.1',
    authToken: 'ui-token-789',
    getSettingsHtml: () => renderSettingsPageHtml({ authToken: 'ui-token-789' }),
    getSettingsPanelScript: () => '/* settings-panel-bundle */',
    onAction: async (body) => {
      actions.push(body);
      return { ok: true, state: { config: { enabled: false } } };
    },
  });

  // GET /settings.html -> 200 HTML
  {
    const req = createMockReq({ method: 'GET', url: '/settings.html' });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 200);
    assert.match(String(out.headers['Content-Type']), /text\/html/);
    assert.match(out.rawBody, /\/assets\/settings-panel\.js/);
    assert.match(out.rawBody, /ui-token-789/);
  }

  // GET /assets/settings-panel.js -> 200 JS
  {
    const req = createMockReq({ method: 'GET', url: '/assets/settings-panel.js' });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 200);
    assert.match(String(out.headers['Content-Type']), /application\/javascript/);
    assert.equal(out.rawBody, '/* settings-panel-bundle */');
  }

  // POST /api/action 缺 token -> 401
  {
    const req = createMockReq({
      method: 'POST',
      url: '/api/action',
      body: JSON.stringify({ type: 'update_config', payload: { patch: { enabled: false } } }),
    });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 401);
  }

  // POST /api/action 合法 token -> 200
  {
    const req = createMockReq({
      method: 'POST',
      url: '/api/action',
      headers: { 'x-paw-pace-token': 'ui-token-789' },
      body: JSON.stringify({ type: 'update_config', payload: { patch: { enabled: false } } }),
    });
    const res = createMockRes();
    await httpSvc.handleRequest(req, res);
    const out = await res.done;
    assert.equal(out.statusCode, 200);
    assert.equal(out.body.ok, true);
    assert.equal(out.body.result.state.config.enabled, false);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].type, 'update_config');
  }
});

test('DataStore.saveCalibration preserves persisted disk k on non-force empty write and clears on force reset', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-cal-guard-'));
  try {
    const store1 = createDataStore({ dataDir: tmpDir });
    store1.init();
    store1.saveCalibration({
      schemaVersion: 1,
      pools: {
        gemini: {
          samples: [{ delta5hPct: 4, deltaWeekPct: 1, ratio: 4, tsMs: 1000 }],
          sumDelta5hPct: 4,
          sumDeltaWeekPct: 1,
          k: 4,
          persistedK: 4,
          provisionalK: 4,
          status: 'calibrated',
          sampleCount: 1,
          rejectedCount: 0,
          lastSampleAtMs: 1000,
          lastRejectReason: '',
        },
      },
    });

    // 模拟另一实例或瞬时读失败后以空校准对象非强制写盘 -> 必须保留磁盘上已有的 persistedK
    const store2 = createDataStore({ dataDir: tmpDir });
    store2.saveCalibration({
      schemaVersion: 1,
      pools: {
        gemini: {
          samples: [],
          k: null,
          persistedK: null,
          status: 'calibrating',
          sampleCount: 0,
          rejectedCount: 1,
        },
      },
    });
    const preserved = store2.getCalibration();
    assert.equal(preserved.pools.gemini.status, 'calibrated');
    assert.equal(preserved.pools.gemini.persistedK, 4);

    // 主动重置（force: true）时允许清空
    store2.saveCalibration({ schemaVersion: 1, pools: {} }, { force: true });
    const reset = store2.getCalibration();
    assert.deepEqual(reset.pools, {});
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
