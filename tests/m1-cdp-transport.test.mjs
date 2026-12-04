import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearPortFileCache,
  discoverActivePort,
  evaluateLaunchState,
} from '../src/cdp/port-discovery.mjs';
import { CdpSession, assertAllowedCdpMethod, isEligibleTarget } from '../src/cdp/transport.mjs';
import { buildInjectionScript, createCdpInjector } from '../src/cdp/injector.mjs';

class MockWebSocket {
  constructor(url) {
    this.url = url;
    this.sent = [];
    this.listeners = new Map();
    queueMicrotask(() => {
      this.emit('open', {});
    });
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  emit(type, evt) {
    for (const fn of this.listeners.get(type) || []) fn(evt);
  }

  send(raw) {
    const msg = JSON.parse(raw);
    this.sent.push(msg);
    queueMicrotask(() => {
      let result = {};
      if (msg.method === 'Page.getFrameTree') {
        result = { frameTree: { frame: { id: 'main-frame-1' } } };
      } else if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') {
        result = { identifier: 'doc-script-1' };
      } else if (msg.method === 'Runtime.evaluate') {
        result = { result: { type: 'boolean', value: true } };
      }
      this.emit('message', { data: JSON.stringify({ id: msg.id, result }) });
    });
  }

  close() {
    this.emit('close', {});
  }
}

test('assertAllowedCdpMethod strictly enforces Page/Runtime/Target whitelist', async () => {
  assert.equal(assertAllowedCdpMethod('Page.enable'), 'Page.enable');
  assert.equal(assertAllowedCdpMethod('Runtime.addBinding'), 'Runtime.addBinding');
  assert.equal(assertAllowedCdpMethod('Target.getTargets'), 'Target.getTargets');

  for (const blocked of [
    'Network.enable',
    'DOM.getDocument',
    'Debugger.enable',
    'Storage.getCookies',
    'Input.dispatchMouseEvent',
    'InvalidMethod',
  ]) {
    assert.throws(() => assertAllowedCdpMethod(blocked), /Blocked CDP domain|Invalid CDP method/);
  }

  const ws = new MockWebSocket('ws://127.0.0.1:9222/devtools/page/1');
  const session = new CdpSession(ws);
  await assert.rejects(() => session.send('Network.enable'), /Blocked CDP domain/);
  session.close();
});

test('isEligibleTarget filters non-workbench targets and accepts Antigravity windows', () => {
  assert.equal(
    isEligibleTarget({
      type: 'page',
      url: 'vscode-file://vscode-app/c:/antigravity/workbench.html',
      title: 'Antigravity',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1',
    }),
    true
  );
  assert.equal(
    isEligibleTarget({
      type: 'page',
      url: 'devtools://devtools/bundled/inspector.html',
      title: 'DevTools',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/2',
    }),
    false
  );
  assert.equal(
    isEligibleTarget({
      type: 'page',
      url: 'plugin://swarm--swarm_board-1/',
      title: 'Swarm',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/3',
    }),
    false
  );
  assert.equal(
    isEligibleTarget({
      type: 'page',
      url: 'http://127.0.0.1:3000/viewer',
      title: 'Antigravity',
      webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/4',
    }),
    false
  );
});

test('discoverActivePort parses DevToolsActivePort, caches, refreshes, and rejects oversized files', () => {
  clearPortFileCache();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-port-'));
  try {
    const portFile = path.join(tmpDir, 'DevToolsActivePort');
    fs.writeFileSync(portFile, '9333\n/devtools/browser/abc\n', 'utf8');

    const first = discoverActivePort({ customPortFile: portFile, env: {} });
    assert.deepEqual(first, {
      port: 9333,
      wsPath: '/devtools/browser/abc',
      sourceFile: path.resolve(portFile),
    });
    assert.equal(evaluateLaunchState({ discoveredPort: first }), 'cdp_ready');

    // 修改端口后应刷新缓存
    fs.writeFileSync(portFile, '9444\n/devtools/browser/def\n', 'utf8');
    const updatedTime = new Date(Date.now() + 5000);
    fs.utimesSync(portFile, updatedTime, updatedTime);
    const second = discoverActivePort({ customPortFile: portFile, env: {} });
    assert.equal(second.port, 9444);

    // 非法端口拒绝
    fs.writeFileSync(portFile, '99999\n', 'utf8');
    const invalidTime = new Date(Date.now() + 10000);
    fs.utimesSync(portFile, invalidTime, invalidTime);
    assert.equal(discoverActivePort({ customPortFile: portFile, env: {} }), null);

    // 超过 2048 字节拒绝
    fs.writeFileSync(portFile, `9555\n${'x'.repeat(2100)}`, 'utf8');
    const hugeTime = new Date(Date.now() + 15000);
    fs.utimesSync(portFile, hugeTime, hugeTime);
    assert.equal(discoverActivePort({ customPortFile: portFile, env: {} }), null);
    assert.equal(evaluateLaunchState({ discoveredPort: null, hostProcessDetected: true }), 'bare_launch_suspected');
  } finally {
    clearPortFileCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('renderer client script compiles cleanly and CdpInjector verifies main-frame binding & lifecycle', async () => {
  const clientPath = path.resolve('renderer', 'paw-pace-client.js');
  const clientSource = fs.readFileSync(clientPath, 'utf8');
  const wrapped = buildInjectionScript({ clientSource, version: '0.1.0', initialState: { ok: true } });
  // 语法编译检查
  new vm.Script(wrapped);

  const sockets = [];
  const bridgeMessages = [];
  const injector = createCdpInjector({
    clientScriptPath: clientPath,
    scanIntervalMs: 0,
    portDiscovery: {
      discoverActivePort: () => ({ port: 9222, wsPath: '' }),
      evaluateLaunchState: ({ discoveredPort }) => (discoveredPort ? 'cdp_ready' : 'host_not_detected'),
    },
    transport: {
      listEligibleTargets: async () => [
        {
          id: 'target-1',
          type: 'page',
          title: 'Antigravity',
          url: 'vscode-file://vscode-app/workbench.html',
          webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1',
        },
      ],
      CdpSession: {
        async connect(wsUrl) {
          const ws = new MockWebSocket(wsUrl);
          sockets.push(ws);
          await new Promise((r) => setTimeout(r, 10));
          return new CdpSession(ws);
        },
      },
    },
    onBridgeMessage: (msg) => bridgeMessages.push(msg),
  });

  const status = await injector.scanAndAttach();
  assert.equal(status.attachedCount, 1);
  assert.equal(sockets.length, 1);

  const ws = sockets[0];
  const methods = ws.sent.map((m) => m.method);
  assert.ok(methods.includes('Page.enable'));
  assert.ok(methods.includes('Runtime.enable'));
  assert.ok(methods.includes('Page.getFrameTree'));
  assert.ok(methods.includes('Runtime.addBinding'));
  assert.ok(methods.includes('Page.addScriptToEvaluateOnNewDocument'));

  // 注册主 frame 上下文 (id=10) 与子 iframe 上下文 (id=20)
  ws.emit('message', {
    data: JSON.stringify({
      method: 'Runtime.executionContextCreated',
      params: { context: { id: 10, auxData: { frameId: 'main-frame-1', isDefault: true } } },
    }),
  });
  ws.emit('message', {
    data: JSON.stringify({
      method: 'Runtime.executionContextCreated',
      params: { context: { id: 20, auxData: { frameId: 'child-iframe-9', isDefault: true } } },
    }),
  });

  // 子 iframe 回调应被拒绝
  ws.emit('message', {
    data: JSON.stringify({
      method: 'Runtime.bindingCalled',
      params: {
        name: '__agyPawPaceBridge',
        executionContextId: 20,
        payload: JSON.stringify({ type: 'hello', payload: { spoofed: true } }),
      },
    }),
  });
  assert.equal(bridgeMessages.length, 0);

  // 主 frame 回调应放行
  ws.emit('message', {
    data: JSON.stringify({
      method: 'Runtime.bindingCalled',
      params: {
        name: '__agyPawPaceBridge',
        executionContextId: 10,
        payload: JSON.stringify({ type: 'hello', payload: { anchorFound: true } }),
      },
    }),
  });
  assert.equal(bridgeMessages.length, 1);
  assert.equal(bridgeMessages[0].payload.anchorFound, true);

  const reinjectRes = await injector.reinjectAll();
  assert.deepEqual(reinjectRes, [{ targetId: 'target-1', ok: true }]);

  await injector.teardownAll();
  assert.ok(ws.sent.some((m) => m.method === 'Page.removeScriptToEvaluateOnNewDocument'));
  assert.equal(injector.getStatus().attachedCount, 0);
});
