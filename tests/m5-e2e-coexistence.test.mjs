import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { createCdpInjector } from '../src/cdp/injector.mjs';
import { CdpSession } from '../src/cdp/transport.mjs';
import { createPawPaceDaemon } from '../src/daemon/paw-pace-daemon.mjs';
import { runDoctor } from '../scripts/doctor.mjs';

test('E2E 1: Gemini / Claude model switching and independent multi-pool calibration with Argon fallback', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m5-pools-'));
  try {
    const nowMs = Date.now();
    const r5h = new Date(nowMs + 3 * 3_600_000).toISOString();
    const rWk = new Date(nowMs + 5 * 86_400_000).toISOString();
    let frame = 0;

    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: {
        isConfigured: () => true,
        async retrieveUserQuotaSummary() {
          frame += 1;
          // 第1帧基线，第2帧 Gemini 消耗 4%/1%(k=4), Claude 消耗 6%/0.75%(k=8), Argon 兜底
          const g5 = frame === 1 ? 0.90 : 0.86;
          const gw = frame === 1 ? 0.80 : 0.79;
          const c5 = frame === 1 ? 0.92 : 0.86;
          const cw = frame === 1 ? 0.70 : 0.6925;
          return {
            ok: true,
            data: {
              groups: [
                {
                  displayName: 'Google Gemini',
                  buckets: [
                    { bucketId: 'g-5h', window: '18000s', remainingFraction: g5, resetTime: r5h },
                    { bucketId: 'g-wk', window: '604800s', remainingFraction: gw, resetTime: rWk },
                  ],
                },
                {
                  displayName: 'Anthropic Claude',
                  buckets: [
                    { bucketId: 'c-5h', window: '18000s', remainingFraction: c5, resetTime: r5h },
                    { bucketId: 'c-wk', window: '604800s', remainingFraction: cw, resetTime: rWk },
                  ],
                },
                {
                  displayName: 'Gemini 4 Argon',
                  buckets: [
                    { bucketId: 'a-5h', window: '18000s', remainingFraction: 0.95, resetTime: r5h },
                  ],
                },
              ],
            },
          };
        },
        async getUserStatus() {
          return { ok: false };
        },
      },
    });

    daemon.store.init();
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });

    daemon.handleBridgeMessage({ type: 'model_changed', payload: { modelText: 'Claude Opus 4.5' } });
    let st = daemon.getState(nowMs);
    assert.equal(st.activePoolId, 'claude');
    assert.equal(st.calibration.pools.gemini.status, 'calibrated');
    assert.equal(st.calibration.pools.claude.status, 'calibrated');
    assert.ok(Math.abs(st.calibration.pools.gemini.k - 4) < 1e-6);
    assert.ok(Math.abs(st.calibration.pools.claude.k - 8) < 1e-6);
    assert.ok(st.paceByPool.argon);

    daemon.handleBridgeMessage({ type: 'model_changed', payload: { modelText: 'Gemini 4 Neon' } });
    st = daemon.getState(nowMs);
    assert.equal(st.activePoolId, 'gemini');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E 2: Sleep strike 4-click overtime persists across daemon restart with zero jump', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m5-restart-'));
  try {
    const now = new Date();
    const sh = String(now.getHours()).padStart(2, '0');
    const eh = String((now.getHours() + 2) % 24).padStart(2, '0');
    const nowMs = Date.now();
    const r5h = new Date(nowMs + 3 * 3_600_000).toISOString();
    const rWk = new Date(nowMs + 5 * 86_400_000).toISOString();

    const makeLs = () => ({
      isConfigured: () => true,
      async retrieveUserQuotaSummary() {
        return {
          ok: true,
          data: {
            groups: [
              {
                displayName: 'Google Gemini',
                buckets: [
                  { bucketId: 'g-5h', window: '18000s', remainingFraction: 0.72, resetTime: r5h },
                  { bucketId: 'g-wk', window: '604800s', remainingFraction: 0.64, resetTime: rWk },
                ],
              },
            ],
          },
        };
      },
      async getUserStatus() {
        return { ok: false };
      },
    });

    const daemonA = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: makeLs(),
    });
    daemonA.store.init();
    daemonA.store.saveConfig({ sleep: { enabled: true, start: `${sh}:00`, end: `${eh}:00` } });
    await daemonA.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });

    daemonA.handleBridgeMessage({ type: 'user_message_sent', payload: { ts: nowMs } });
    for (let i = 0; i < 4; i++) {
      daemonA.handleBridgeMessage({ type: 'strike_click', payload: { ts: nowMs + i * 100 } });
    }
    const unlockTs = nowMs + 300;
    const beforeState = daemonA.getState(unlockTs);
    assert.equal(beforeState.overtimeState.overtime.active, true);

    // 模拟宿主/Sidecar 重启：同一 dataDir 创建新 daemon
    const daemonB = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: makeLs(),
    });
    daemonB.store.init();
    await daemonB.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    const afterState = daemonB.getState(unlockTs);

    assert.equal(afterState.overtimeState.overtime.active, true);
    assert.ok(
      Math.abs(afterState.paceByPool.gemini.weekly.virtualPct - beforeState.paceByPool.gemini.weekly.virtualPct) < 1e-6
    );
    assert.ok(
      Math.abs(afterState.paceByPool.gemini.fiveHour.virtualPct - beforeState.paceByPool.gemini.fiveHour.virtualPct) < 1e-6
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E 3: Online simultaneous reset queues [weekly, 5h] check-ins while offline startup never backfills', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m5-checkin-'));
  try {
    const nowMs = Date.now();
    let r5h = nowMs + 2 * 3_600_000;
    let rWk = nowMs + 24 * 3_600_000;
    let rem5h = 0.3;
    let remWk = 0.2;

    let attachedCount = 2;
    const broadcastedStates = [];
    const mockInjector = {
      start() {},
      async stop() {},
      async broadcastState(payload) {
        broadcastedStates.push(payload);
        return [];
      },
      async reinjectAll() { return []; },
      getStatus() {
        return {
          running: true,
          attachedCount,
          targets: attachedCount > 0 ? [{ targetId: 't1' }, { targetId: 't2' }].slice(0, attachedCount) : [],
        };
      },
    };

    const lsClient = {
      isConfigured: () => true,
      async retrieveUserQuotaSummary() {
        return {
          ok: true,
          data: {
            groups: [
              {
                displayName: 'Google Gemini',
                buckets: [
                  { bucketId: 'g-5h', window: '18000s', remainingFraction: rem5h, resetTime: new Date(r5h).toISOString() },
                  { bucketId: 'g-wk', window: '604800s', remainingFraction: remWk, resetTime: new Date(rWk).toISOString() },
                ],
              },
            ],
          },
        };
      },
      async getUserStatus() { return { ok: false }; },
    };

    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: true,
      enableHttp: false,
      cdpInjector: mockInjector,
      lsClient,
    });
    await daemon.start({ registerSignals: false });

    // 第二帧同时重置 weekly + 5h（在线且存在消耗 -> 进入待打卡）
    r5h += 5 * 3_600_000;
    rWk += 7 * 86_400_000;
    rem5h = 1;
    remWk = 1;
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });

    let st = daemon.getState(nowMs);
    assert.deepEqual(
      st.checkInQueue.map((e) => e.barType),
      ['weekly', '5h']
    );

    // 任意一个对话框打卡一次，即清空全部待打卡队列并广播给所有对话框
    daemon.handleBridgeMessage({
      targetId: 't1',
      type: 'checkin_completed',
      payload: { eventId: st.checkInQueue[0].id },
    });
    assert.equal(daemon.getState(nowMs).checkInQueue.length, 0);
    assert.equal(broadcastedStates[broadcastedStates.length - 1].checkInQueue.length, 0);

    // 满额无消耗状态下再次重置：不应触发待打卡
    r5h += 5 * 3_600_000;
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    assert.equal(daemon.getState(nowMs).checkInQueue.length, 0);

    // 先产生消耗，再模拟所有窗口关闭（离线），在离线期间发生重置并重新打开窗口：不应补触发打卡
    rem5h = 0.5;
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    attachedCount = 0;
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    attachedCount = 1;
    r5h += 5 * 3_600_000;
    rem5h = 1;
    await daemon.collector.refresh({ forceRefresh: false, maxAgeMs: 0 });
    assert.equal(daemon.getState(nowMs).checkInQueue.length, 0);

    await daemon.stop({ teardownDom: false });

    // 模拟离线关窗期间发生新重置后重启：首帧不应补触发打卡
    r5h += 5 * 3_600_000;
    const daemonRestarted = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: true,
      enableHttp: false,
      cdpInjector: mockInjector,
      lsClient,
    });
    await daemonRestarted.start({ registerSignals: false });
    assert.equal(daemonRestarted.getState(nowMs).checkInQueue.length, 0);
    await daemonRestarted.stop({ teardownDom: false });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E 4: renderer_only update hot-reinjects via CDP without restart and Page.loadEventFired re-injects', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m5-hotreinject-'));
  try {
    let evalCount = 0;
    class MockWs {
      constructor() {
        this.listeners = new Map();
        queueMicrotask(() => this.emit('open', {}));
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
        queueMicrotask(() => {
          let result = {};
          if (msg.method === 'Page.getFrameTree') result = { frameTree: { frame: { id: 'f-main' } } };
          else if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') result = { identifier: 's1' };
          else if (msg.method === 'Runtime.evaluate') {
            evalCount += 1;
            result = { result: { type: 'boolean', value: true } };
          }
          this.emit('message', { data: JSON.stringify({ id: msg.id, result }) });
        });
      }
      close() {
        this.emit('close', {});
      }
    }

    let wsInstance = null;
    const injector = createCdpInjector({
      clientScriptPath: path.resolve('renderer', 'paw-pace-client.js'),
      scanIntervalMs: 0,
      portDiscovery: {
        discoverActivePort: () => ({ port: 9222, wsPath: '' }),
        evaluateLaunchState: () => 'cdp_ready',
      },
      transport: {
        listEligibleTargets: async () => [
          {
            id: 'win-1',
            type: 'page',
            title: 'Antigravity',
            url: 'vscode-file://vscode-app/workbench.html',
            webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/1',
          },
        ],
        CdpSession: {
          async connect(url) {
            wsInstance = new MockWs(url);
            await new Promise((r) => setTimeout(r, 10));
            return new CdpSession(wsInstance);
          },
        },
      },
    });

    let restartCount = 0;
    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: true,
      enableHttp: false,
      cdpInjector: injector,
      lsClient: { isConfigured: () => false },
      updater: {
        detectDeployMode: () => 'release',
        applyUpdate: async () => ({
          ok: true,
          mode: 'release',
          toVersion: '0.1.1',
          changedScope: 'renderer_only',
          needsRestart: false,
        }),
      },
      onRestartRequested: async () => {
        restartCount += 1;
      },
    });

    await daemon.start({ registerSignals: false });
    await new Promise((r) => setTimeout(r, 30));
    const initialEval = evalCount;
    assert.ok(initialEval >= 1);

    // 触发 Page.loadEventFired -> 自动重新注入
    wsInstance.emit('message', { data: JSON.stringify({ method: 'Page.loadEventFired', params: {} }) });
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(evalCount > initialEval);

    // 触发 renderer_only 更新 -> 热重注且不重启
    const beforeUpdateEval = evalCount;
    daemon.handleBridgeMessage({ type: 'apply_update', payload: {} });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(restartCount, 0);
    assert.ok(evalCount > beforeUpdateEval);

    await daemon.stop({ teardownDom: false });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('E2E 5: Offline doctor passes and DOM coexists cleanly with obsidian-prism & gemini-neko-cockpit', async () => {
  const report = await runDoctor({ live: false });
  assert.equal(report.ok, true);
  assert.equal(report.checks.manifest.ok, true);
  assert.equal(report.checks.sidecar.ok, true);
  assert.equal(report.checks.bundle.ok, true);
  assert.equal(report.checks.coexistence.ok, true);

  // 构建含 gemini-neko-cockpit + obsidian-prism 的多插件共存 DOM 沙盒
  class NodeEl {
    constructor(tag) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = '';
      this.className = '';
      this.style = { setProperty: (k, v) => { this.style[k] = v; } };
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.shadowRoot = null;
      this._textContent = '';
      this.listeners = new Map();
      this.value = '';
    }
    get textContent() { return this._textContent; }
    set textContent(v) { this._textContent = String(v ?? ''); }
    get firstChild() { return this.children[0] || null; }
    get lastChild() { return this.children[this.children.length - 1] || null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    appendChild(c) { c.parentNode = this; c.parentElement = this; this.children.push(c); return c; }
    removeChild(c) {
      const idx = this.children.indexOf(c);
      if (idx >= 0) { this.children.splice(idx, 1); c.parentNode = null; c.parentElement = null; }
      return c;
    }
    attachShadow() { const sr = new NodeEl('SHADOW'); this.shadowRoot = sr; return sr; }
    addEventListener(t, fn) { if (!this.listeners.has(t)) this.listeners.set(t, []); this.listeners.get(t).push(fn); }
    removeEventListener() {}
    dispatchEvent(evt) { for (const fn of this.listeners.get(evt.type) || []) fn(evt); }
    contains(n) { return n === this || this.children.some((c) => c.contains(n)); }
    getBoundingClientRect() { return { left: 100, top: 400, width: 520, height: 60 }; }
    querySelectorAll() { return []; }
    querySelector() { return null; }
    getContext() { return { clearRect() {}, save() {}, restore() {}, translate() {}, scale() {}, fillRect() {} }; }
  }

  const body = new NodeEl('BODY');
  const inputBox = new NodeEl('DIV');
  inputBox.setAttribute('data-testid', 'agent-input-box');
  const nekoStatsBar = new NodeEl('DIV');
  nekoStatsBar.id = 'gemini-neko-cockpit-bar';
  nekoStatsBar.textContent = 'Ctx 42k | Cache 91%';
  const nekoWidget = new NodeEl('DIV');
  nekoWidget.id = 'gemini-neko-mascot';
  nekoWidget.textContent = 'Neko';

  const dialog = new NodeEl('DIV');
  dialog.setAttribute('role', 'dialog');
  const settingsPanelEl = new NodeEl('DIV');
  settingsPanelEl.className = 'p-6 space-y-4';
  const h2 = new NodeEl('H2');
  h2.textContent = 'Appearance';
  const prismSec = new NodeEl('DIV');
  prismSec.id = 'ag-cs-settings-sec';
  prismSec.className = 'space-y-2';
  prismSec.textContent = 'Obsidian Prism Settings';

  settingsPanelEl.appendChild(h2);
  settingsPanelEl.appendChild(prismSec);
  dialog.appendChild(settingsPanelEl);
  body.appendChild(inputBox);
  body.appendChild(nekoStatsBar);
  body.appendChild(nekoWidget);
  body.appendChild(dialog);

  const findById = (n, id) => {
    if (n.id === id) return n;
    for (const c of n.children || []) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const doc = {
    readyState: 'complete',
    hidden: false,
    documentElement: new NodeEl('HTML'),
    body,
    hasFocus: () => true,
    createElement: (tag) => new NodeEl(tag),
    getElementById: (id) => findById(body, id),
    querySelector: (sel) => (sel === '[data-testid="agent-input-box"]' ? inputBox : null),
    querySelectorAll: (sel) => (sel === '[role="dialog"] h2' ? [h2] : []),
    addEventListener() {},
    removeEventListener() {},
  };

  const bundled = bundleRendererSource();
  const win = {
    document: doc,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    cancelAnimationFrame: (id) => clearTimeout(id),
    addEventListener() {},
    removeEventListener() {},
    __agyPawPaceBridge() {},
  };
  win.window = win;
  win.globalThis = win;
  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: bundled.bundleHash,
    bindingName: '__agyPawPaceBridge',
    rootId: 'agy-paw-pace-root',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState: {
      activePoolId: 'gemini',
      config: { enabled: true, defaultBar: '5h', theme: { accentColor: '#4F8BFF', opacity: 0.88 }, pet: { sizePx: 32 } },
      calibration: { pools: {} },
      quota: { poolsById: {} },
    },
  };

  vm.runInNewContext(bundled.source, win);
  try {
    assert.ok(doc.getElementById('agy-paw-pace-root'));
    assert.ok(doc.getElementById('agy-paw-pace-settings-sec'));
    win.__AGY_PAW_PACE__.setExpanded(true);
    win.__AGY_PAW_PACE__.switchBar('weekly');
  } finally {
    win.__AGY_PAW_PACE__.teardown();
  }

  // 卸载后原有插件节点丝毫未动，自身节点清理干净
  assert.equal(doc.getElementById('agy-paw-pace-root'), null);
  assert.equal(doc.getElementById('agy-paw-pace-settings-sec'), null);
  assert.equal(doc.getElementById('gemini-neko-cockpit-bar').textContent, 'Ctx 42k | Cache 91%');
  assert.equal(doc.getElementById('gemini-neko-mascot').textContent, 'Neko');
  assert.equal(doc.getElementById('ag-cs-settings-sec').textContent, 'Obsidian Prism Settings');
  assert.equal(settingsPanelEl.children.length, 2);
});
