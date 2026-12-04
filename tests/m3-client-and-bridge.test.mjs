import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { createPawPaceDaemon } from '../src/daemon/paw-pace-daemon.mjs';

function createFakeDomEnvironment() {
  const docListeners = new Map();
  const winListeners = new Map();

  class FakeElement {
    constructor(tagName) {
      this.tagName = String(tagName || 'DIV').toUpperCase();
      this.id = '';
      this.className = '';
      this.style = { setProperty: (k, v) => { this.style[k] = v; } };
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.hidden = false;
      this.disabled = false;
      this.width = 32;
      this.height = 32;
      this._textContent = '';
      this.listeners = new Map();
      this.shadowRoot = null;
      this._rect = { left: 100, top: 400, width: 520, height: 60 };
    }

    get textContent() {
      return this._textContent;
    }

    set textContent(v) {
      this._textContent = String(v ?? '');
    }

    setAttribute(k, v) {
      this.attributes.set(k, String(v));
    }

    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }

    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }

    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }

    attachShadow() {
      const sr = new FakeElement('SHADOW-ROOT');
      this.shadowRoot = sr;
      return sr;
    }

    contains(node) {
      if (node === this) return true;
      for (const c of this.children) {
        if (c.contains && c.contains(node)) return true;
      }
      if (this.shadowRoot && this.shadowRoot.contains(node)) return true;
      return false;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    removeEventListener(type, fn) {
      const list = this.listeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }

    dispatchEvent(evt) {
      const list = [...(this.listeners.get(evt.type) || [])];
      for (const fn of list) fn(evt);
    }

    getBoundingClientRect() {
      if (this.className === 'pp-track') {
        return { left: 160, top: 360, width: 300, height: 10 };
      }
      if (this.className === 'pp-stage') {
        return { left: 100, top: 400, width: 520, height: 0 };
      }
      return this._rect;
    }

    querySelectorAll() {
      return [];
    }

    querySelector() {
      return null;
    }

    getContext() {
      return {
        clearRect() {},
        save() {},
        restore() {},
        translate() {},
        scale() {},
        fillRect() {},
      };
    }
  }

  const findById = (node, id) => {
    if (node.id === id) return node;
    for (const c of node.children || []) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const findByClass = (node, cls) => {
    const out = [];
    if (String(node.className || '').split(/\s+/).includes(cls)) out.push(node);
    for (const c of node.children || []) out.push(...findByClass(c, cls));
    if (node.shadowRoot) out.push(...findByClass(node.shadowRoot, cls));
    return out;
  };

  const body = new FakeElement('BODY');
  const htmlEl = new FakeElement('HTML');
  const inputBox = new FakeElement('DIV');
  inputBox.setAttribute('data-testid', 'agent-input-box');
  body.appendChild(inputBox);

  const document = {
    readyState: 'complete',
    hidden: false,
    documentElement: htmlEl,
    body,
    hasFocus: () => true,
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => findById(body, id),
    querySelector: (sel) => (sel === '[data-testid="agent-input-box"]' ? inputBox : null),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      for (const fn of [...(docListeners.get(evt.type) || [])]) fn(evt);
    },
  };

  const bridgeEvents = [];
  const win = {
    document,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    cancelAnimationFrame: (id) => clearTimeout(id),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      for (const fn of [...(winListeners.get(evt.type) || [])]) fn(evt);
    },
    __agyPawPaceBridge(raw) {
      bridgeEvents.push(JSON.parse(raw));
    },
  };
  win.window = win;
  win.globalThis = win;

  return { win, document, body, findByClass, bridgeEvents };
}

test('overlay-styles defines light/dark themes, stripes, star flow, cap, and power-save rules', () => {
  const cssCode = fs.readFileSync(path.resolve('renderer', 'overlay-styles.js'), 'utf8');
  const sandbox = { globalThis: {} };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(cssCode, sandbox);

  const css = sandbox.globalThis.__AGY_PAW_PACE_MODS__.overlayStyles.getOverlayCss();
  assert.match(css, /\[data-theme="light"\]/);
  assert.match(css, /\.pp-seg-overspend/);
  assert.match(css, /\.pp-seg-surplus/);
  assert.match(css, /\.pp-seg-cap/);
  assert.match(css, /\.pp-checkin-zone/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\[data-paused="1"\]/);
});

test('bundled client handles mount, hover/double-click, strike 4-click, check-in drop, blur pause, and idempotent reinject', async () => {
  const { win, document, body, findByClass, bridgeEvents } = createFakeDomEnvironment();
  const bundled = bundleRendererSource();
  const nowMs = Date.now();
  const initialState = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      autoHideSec: 0.05,
      hoverExpandSec: 0.02,
      sleep: { enabled: true, start: '00:00', end: '23:59' },
      overtimeExemptMode: 'from_activation',
      barDirection: 'standard',
      fiveHourMode: 'smart',
      checkInEnabled: true,
      lowQuotaThresholdPct: 10,
      theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
      pet: { sizePx: 32, spritePath: '' },
      bubble: {
        autoCloseSec: 6,
        lines: {
          strikeClicks: ['不想工作1', '不想工作2', '不想工作3'],
          overtimeUnlocked: ['不情愿开始工作1'],
          switchToWeekly: ['切换7占位1'],
          fiveHourResetAction: ['5刷新3'],
        },
      },
    },
    calibration: { pools: {} },
    quota: {
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: { remainingPct: 60, resetMs: nowMs + 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 80, resetMs: nowMs + 5 * 86_400_000, disabled: false },
        },
      },
    },
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [],
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: bundled.bundleHash,
    bindingName: '__agyPawPaceBridge',
    rootId: 'agy-paw-pace-root',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState,
  };

  vm.runInNewContext(bundled.source, win);

  const api = win.__AGY_PAW_PACE__;
  try {
  assert.ok(api);
  const rootEl = document.getElementById('agy-paw-pace-root');
  assert.ok(rootEl);
  assert.equal(rootEl.getAttribute('data-paw-pace-stage'), 'm3-ui');

  const stageEl = findByClass(rootEl, 'pp-stage')[0];
  const petHit = findByClass(rootEl, 'pp-pet-hit')[0];

  // 悬停展开
  petHit.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(stageEl.getAttribute('data-expanded'), '1');

  // 离开自动隐藏回落
  petHit.dispatchEvent({ type: 'pointerleave' });
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(stageEl.getAttribute('data-expanded'), '0');

  // 折叠态双击立即展开并切换 weekly + transition
  petHit.dispatchEvent({ type: 'click' });
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(stageEl.getAttribute('data-expanded'), '1');
  assert.equal(api.getDiagnostics().selectedBar, 'weekly');
  assert.equal(api.getDiagnostics().petState, 'transition');
  assert.ok(bridgeEvents.some((e) => e.type === 'bar_switched' && e.payload.barType === 'weekly'));

  // 罢工态 4 连击独占拦截（通过引擎触发以匹配真实睡眠周期 cycleKey）
  const strikeState = structuredClone(initialState);
  strikeState.overtimeState = win.__AGY_PAW_PACE_ENGINE__.evaluateSleepStrike({
    overtimeState: strikeState.overtimeState,
    nowMs: Date.now(),
    sleepConfig: strikeState.config.sleep,
    workDetected: true,
  }).state;
  api.updateState(strikeState);
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(api.getDiagnostics().bubbleText, '不想工作1');
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(api.getDiagnostics().bubbleText, '不想工作2');
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(api.getDiagnostics().bubbleText, '不想工作3');
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(api.getDiagnostics().bubbleText, '不情愿开始工作1');
  assert.equal(api.getDiagnostics().petState, 'overtime');
  assert.equal(bridgeEvents.filter((e) => e.type === 'strike_click').length, 4);

  // 打卡拖拽命中满血端 (standard -> x = 160 + 300 = 460)
  const checkInState = structuredClone(initialState);
  checkInState.checkInQueue = [
    { id: 'gemini:5h:999', poolId: 'gemini', barType: '5h', status: 'pending' },
  ];
  api.updateState(checkInState);
  assert.equal(api.getDiagnostics().checkInCount, 1);

  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 250, pointerId: 1 });
  assert.equal(api.getDiagnostics().petState, 'checkin_drag');
  petHit.dispatchEvent({ type: 'pointermove', clientX: 460, pointerId: 1 });
  petHit.dispatchEvent({ type: 'pointerup', clientX: 460, pointerId: 1 });
  assert.equal(api.getDiagnostics().checkInCount, 0);
  assert.equal(api.getDiagnostics().bubbleText, '5刷新3');
  assert.ok(bridgeEvents.some((e) => e.type === 'checkin_completed' && e.payload.eventId === 'gemini:5h:999'));

  // 失焦暂停 0fps
  win.dispatchEvent({ type: 'blur' });
  assert.equal(stageEl.getAttribute('data-paused'), '1');
  assert.equal(api.getDiagnostics().paused, true);

  // 幂等重注清理旧实例，不重复挂载根节点
  win.__AGY_PAW_PACE_BOOTSTRAP__ = { ...win.__AGY_PAW_PACE_BOOTSTRAP__, bundleHash: 'reinjecthash' };
  vm.runInNewContext(bundled.source, win);
  assert.equal(api.getDiagnostics().destroyed, true);
  const roots = body.children.filter((c) => c.id === 'agy-paw-pace-root');
  assert.equal(roots.length, 1);
  } finally {
    try { win.__AGY_PAW_PACE__?.teardown(); } catch {}
    try { api?.teardown(); } catch {}
  }
});

test('daemon handleBridgeMessage completes sleep strike 4-click zero-jump overtime & check-in queue', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m3-daemon-'));
  try {
    const now = new Date();
    const sh = String(now.getHours()).padStart(2, '0');
    const eh = String((now.getHours() + 2) % 24).padStart(2, '0');
    const nowMs = Date.now();

    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: {
        isConfigured: () => true,
        async retrieveUserQuotaSummary() {
          return {
            ok: true,
            data: {
              groups: [
                {
                  displayName: 'Google Gemini',
                  buckets: [
                    { bucketId: 'gemini-5h', window: '18000s', remainingFraction: 0.7, resetTime: new Date(nowMs + 3 * 3600e3).toISOString() },
                    { bucketId: 'gemini-week', window: '604800s', remainingFraction: 0.6, resetTime: new Date(nowMs + 5 * 86400e3).toISOString() },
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
    daemon.store.saveConfig({ sleep: { enabled: true, start: `${sh}:00`, end: `${eh}:00` } });
    await daemon.collector.refresh({ forceRefresh: false });

    // 发送消息触发睡眠罢工
    daemon.handleBridgeMessage({ type: 'user_message_sent', payload: { ts: nowMs } });
    let st = daemon.getState(nowMs);
    assert.equal(st.overtimeState.strike.active, true);

    const beforeWeekVirtual = st.paceByPool.gemini.weekly.virtualPct;
    const before5hVirtual = st.paceByPool.gemini.fiveHour.virtualPct;

    // 4 连击解锁加班（from_activation 0 突跳）
    for (let i = 0; i < 4; i++) {
      daemon.handleBridgeMessage({ type: 'strike_click', payload: { ts: nowMs + i * 100 } });
    }
    const unlockTs = nowMs + 300;
    st = daemon.getState(unlockTs);
    assert.equal(st.overtimeState.overtime.active, true);
    assert.ok(Math.abs(st.paceByPool.gemini.weekly.virtualPct - beforeWeekVirtual) < 1e-6);
    assert.ok(Math.abs(st.paceByPool.gemini.fiveHour.virtualPct - before5hVirtual) < 1e-6);

    // 提前结束加班
    daemon.handleBridgeMessage({ type: 'end_overtime', payload: { ts: nowMs + 500 } });
    assert.equal(daemon.getState(nowMs + 500).overtimeState.overtime.active, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
