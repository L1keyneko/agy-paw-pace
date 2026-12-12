import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOR_SCHEMES, DEFAULT_CONFIG } from '../src/shared/constants.mjs';
import { makeVibrantColor } from '../src/engine/md3-pill-palette.mjs';
import { createPawPaceDaemon, sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';

test('COLOR_SCHEMES fourth color and DEFAULT_CONFIG.timeBar match specification', () => {
  assert.equal(COLOR_SCHEMES.follow_theme.timeBar, null);
  assert.equal(COLOR_SCHEMES.cat_eyes.timeBar, '#C7C2E9');
  assert.equal(COLOR_SCHEMES.neon_sunset.timeBar, '#FFDD00');
  assert.equal(COLOR_SCHEMES.fire_and_ice.timeBar, '#00BFFF');
  assert.equal(COLOR_SCHEMES.aurora.timeBar, '#0B1026');
  assert.equal(COLOR_SCHEMES.quiet_morning.timeBar, '#EAEAEF');

  assert.deepEqual(DEFAULT_CONFIG.timeBar, {
    enabled: true,
    syncWithQuotaBar: false,
    customColorEnabled: false,
    customColor: '#C7C2E9',
    opacity: 0,
    dynamicColorMode: 'off',
    alertThresholdPct: 10,
  });
});

test('sanitizeConfigPatch validates and clamps all timeBar fields', () => {
  const valid = sanitizeConfigPatch({
    timeBar: {
      enabled: false,
      syncWithQuotaBar: false,
      customColorEnabled: true,
      customColor: '#aabbcc',
      opacity: 0.456,
      dynamicColorMode: 'time',
      alertThresholdPct: 12,
    },
  });
  assert.deepEqual(valid.timeBar, {
    enabled: false,
    syncWithQuotaBar: false,
    customColorEnabled: true,
    customColor: '#AABBCC',
    opacity: 0.46,
    dynamicColorMode: 'time',
    alertThresholdPct: 12,
  });

  const clamped = sanitizeConfigPatch({
    timeBar: {
      customColor: 'not-a-hex',
      opacity: 2.5,
      dynamicColorMode: 'invalid_mode',
      alertThresholdPct: 99,
    },
  });
  assert.equal(clamped.timeBar.customColor, undefined);
  assert.equal(clamped.timeBar.opacity, 1);
  assert.equal(clamped.timeBar.dynamicColorMode, undefined);
  assert.equal(clamped.timeBar.alertThresholdPct, 50);

  const zeroAlert = sanitizeConfigPatch({
    timeBar: {
      opacity: -0.5,
      alertThresholdPct: -10,
      dynamicColorMode: 'status',
    },
  });
  assert.equal(zeroAlert.timeBar.opacity, 0);
  assert.equal(zeroAlert.timeBar.alertThresholdPct, 0);
  assert.equal(zeroAlert.timeBar.dynamicColorMode, 'status');
});

test('makeVibrantColor produces valid distinct vibrant hex for scheme colors', () => {
  for (const hex of ['#C7C2E9', '#FFDD00', '#00BFFF', '#0B1026', '#EAEAEF']) {
    const out = makeVibrantColor(hex);
    assert.match(out, /^#[0-9A-F]{6}$/);
    assert.notEqual(out, hex);
  }
});

function createClientDomEnv() {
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
      this._rect = { left: 100, top: 400, width: 520, height: 84 };
    }

    get textContent() {
      return this._textContent;
    }

    set textContent(v) {
      this._textContent = String(v ?? '');
    }

    get firstChild() {
      return this.children[0] || null;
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
      if (this.className === 'pp-track') return { left: 112, top: 398, width: 496, height: 7 };
      if (this.className === 'pp-time-track') return { left: 112, top: 484, width: 496, height: 7 };
      if (this.className === 'pp-time-detail-header') return { left: 112, top: 502, width: 496, height: 18 };
      if (this.className === 'pp-stage') return { left: 100, top: 400, width: 520, height: 0 };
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
  };

  const sandbox = {
    document,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: null,
    cancelAnimationFrame: null,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  return { sandbox, body, findByClass };
}

test('bundled client renders bottom time bar with formatting, double-click switch, dynamic colors, and alert override', () => {
  const { sandbox, body, findByClass } = createClientDomEnv();
  const bridgeMessages = [];
  sandbox.__agyPawPaceBridge = (raw) => bridgeMessages.push(JSON.parse(raw));

  const nowMs = Date.now();
  const initialState = {
    version: '0.1.0',
    activePoolId: 'gemini',
    selectedBar: '5h',
    config: {
      ...DEFAULT_CONFIG,
      hoverExpandSec: 0,
      autoHideSec: 1,
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      theme: { ...DEFAULT_CONFIG.theme, colorScheme: 'cat_eyes', compactBarOpacity: 0.75 },
      timeBar: { ...DEFAULT_CONFIG.timeBar, syncWithQuotaBar: true },
    },
    quota: {
      fetchedAtMs: nowMs,
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: {
            remainingPct: 30,
            resetMs: nowMs + (3 * 60 + 5) * 60_000 + 15_000, // 3h5min
            unactivated: false,
          },
          weekly: {
            remainingPct: 80,
            resetMs: nowMs + (2 * 24 + 12) * 3600_000 + 15_000, // 2d12h
          },
        },
      },
    },
    calibration: {
      pools: {
        gemini: {
          status: 'calibrated',
          k: 10,
          persistedK: 10,
          samples: [
            { fiveHourDelta: 10, weeklyDelta: 1, ratio: 10, ts: nowMs - 60_000 },
          ],
        },
      },
    },
    overtimeState: null,
    checkInQueue: [],
  };

  const bundle = bundleRendererSource({
    pluginRoot: path.resolve('.'),
    initialState,
    bundleHash: 'time-bar-test',
  });
  vm.runInNewContext(bundle.source, sandbox);

  const client = sandbox.__AGY_PAW_PACE__;
  try {
  client.updateState(initialState);
  const stageEl = findByClass(body, 'pp-stage')[0];
  const timePanelEl = findByClass(body, 'pp-time-panel')[0];
  const timeBarRowEl = findByClass(body, 'pp-time-bar-row')[0];
  const timeFillEl = findByClass(body, 'pp-time-fill')[0];
  const timeDetailHeaderEl = findByClass(body, 'pp-time-detail-header')[0];
  const getTimeTitleText = () => {
    const vp = timeDetailHeaderEl.children[0];
    return vp.children[vp.children.length - 1].textContent;
  };

  assert.ok(timePanelEl, 'bottom time panel should be mounted');
  assert.equal(stageEl.style['--pp-anchor-height'], '84px');
  assert.equal(stageEl.style['--pp-time-color'], '#C7C2E9');
  assert.equal(stageEl.style['--pp-time-opacity'], 'var(--pp-compact-opacity)');
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');
  assert.equal(timeDetailHeaderEl.children[0].getAttribute('data-motion'), 'dia-text-reveal');
  assert.equal(getTimeTitleText(), '5h窗口刷新 · 3h5min');
  assert.ok(parseFloat(timeFillEl.style.width) > 60 && parseFloat(timeFillEl.style.width) < 64);

  // Expand both bars and verify unified Dia Text Reveal on time title and quota title + status pill
  client.setExpanded(true);
  client.setTimeExpanded(true);
  const statusPillViewport = findByClass(body, 'pp-status-pill-viewport')[0];
  const statusPillEl = findByClass(body, 'pp-status-pill')[0];
  assert.equal(statusPillViewport.getAttribute('data-motion'), 'dia-text-reveal');

  // Double-click switches to weekly and formats as 每周刷新 · 2d12h with Dia Text Reveal
  timePanelEl.dispatchEvent({ type: 'dblclick', preventDefault() {}, stopPropagation() {} });
  assert.equal(getTimeTitleText(), '每周刷新 · 2d12h');
  assert.ok(findByClass(timeDetailHeaderEl, 'pp-dia-enter').length >= 1);
  assert.ok(bridgeMessages.some((m) => m.type === 'bar_switched' && m.payload.barType === 'weekly'));
  // Quota title + status pill animate together using Dia Text Reveal
  assert.ok(statusPillEl.className.includes('pp-dia-enter'));

  // Switch back to 5h for dynamic color and alert tests
  timePanelEl.dispatchEvent({ type: 'dblclick', preventDefault() {}, stopPropagation() {} });
  assert.equal(getTimeTitleText(), '5h窗口刷新 · 3h5min');

  // Unsynced mode: double-clicking time bar switches only time bar, not quota bar
  const quotaBarRowEl = findByClass(body, 'pp-bar-row')[0];
  const prevSwitchMsgCount = bridgeMessages.filter((m) => m.type === 'bar_switched').length;
  client.updateState({
    ...initialState,
    config: {
      ...initialState.config,
      timeBar: { ...initialState.config.timeBar, syncWithQuotaBar: false },
    },
  });
  timePanelEl.dispatchEvent({ type: 'dblclick', preventDefault() {}, stopPropagation() {} });
  assert.equal(getTimeTitleText(), '每周刷新 · 2d12h');
  assert.equal(quotaBarRowEl.getAttribute('data-bar-type'), '5h');
  assert.equal(bridgeMessages.filter((m) => m.type === 'bar_switched').length, prevSwitchMsgCount);
  assert.ok(bridgeMessages.some((m) => m.type === 'time_bar_switched' && m.payload.barType === 'weekly'));

  // Re-enabling sync aligns time bar back with quota bar (5h)
  client.updateState({
    ...initialState,
    config: {
      ...initialState.config,
      timeBar: { ...initialState.config.timeBar, syncWithQuotaBar: true },
    },
  });
  assert.equal(getTimeTitleText(), '5h窗口刷新 · 3h5min');

  // Custom color & independent opacity
  client.updateState({
    ...initialState,
    config: {
      ...initialState.config,
      timeBar: {
        ...initialState.config.timeBar,
        customColorEnabled: true,
        customColor: '#12AB34',
        opacity: 0.4,
      },
    },
  });
  assert.equal(stageEl.style['--pp-time-color'], '#12AB34');
  assert.equal(stageEl.style['--pp-time-opacity'], '0.4');

  // Status dynamic mode: 5h remainingPct=30% while weekly has no surplus -> overspend -> cat_eyes overspend #FEDB3D
  client.updateState({
    ...initialState,
    quota: {
      fetchedAtMs: nowMs,
      poolsById: {
        gemini: {
          ...initialState.quota.poolsById.gemini,
          weekly: { ...initialState.quota.poolsById.gemini.weekly, remainingPct: 25 },
        },
      },
    },
    config: {
      ...initialState.config,
      timeBar: { ...initialState.config.timeBar, dynamicColorMode: 'status' },
    },
  });
  assert.equal(stageEl.style['--pp-time-color'], '#FEDB3D');

  // Status dynamic mode: surplus -> cat_eyes surplus #FF629F
  client.updateState({
    ...initialState,
    quota: {
      fetchedAtMs: nowMs,
      poolsById: {
        gemini: {
          ...initialState.quota.poolsById.gemini,
          fiveHour: { remainingPct: 95, resetMs: nowMs + 3 * 3600_000, unactivated: false },
        },
      },
    },
    config: {
      ...initialState.config,
      timeBar: { ...initialState.config.timeBar, dynamicColorMode: 'status' },
    },
  });
  assert.equal(stageEl.style['--pp-time-color'], '#FF629F');

  // Time dynamic mode: 20%~50% (vibrant), 10%~20% (#FBCF3D), <=10% (#FF6C9E)
  const makeTimeDynState = (remMs, alertThresholdPct = 5) => ({
    ...initialState,
    quota: {
      fetchedAtMs: nowMs,
      poolsById: {
        gemini: {
          ...initialState.quota.poolsById.gemini,
          fiveHour: { remainingPct: 50, resetMs: nowMs + remMs, unactivated: false },
        },
      },
    },
    config: {
      ...initialState.config,
      timeBar: {
        ...initialState.config.timeBar,
        dynamicColorMode: 'time',
        alertThresholdPct,
      },
    },
  });

  // 35% remaining -> vibrant cat_eyes timeBar
  client.updateState(makeTimeDynState(0.35 * 5 * 3600_000, 5));
  assert.equal(stageEl.style['--pp-time-color'], makeVibrantColor('#C7C2E9'));
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');

  // 15% remaining -> #FBCF3D
  client.updateState(makeTimeDynState(0.15 * 5 * 3600_000, 5));
  assert.equal(stageEl.style['--pp-time-color'], '#FBCF3D');
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');

  // 8% remaining -> #FF6C9E (above 5% alert threshold)
  client.updateState(makeTimeDynState(0.08 * 5 * 3600_000, 5));
  assert.equal(stageEl.style['--pp-time-color'], '#FF6C9E');
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');

  // 4% remaining -> alert triggered (<= 5%)
  client.updateState(makeTimeDynState(0.04 * 5 * 3600_000, 5));
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '1');

  // alertThresholdPct = 0 disables alert
  client.updateState(makeTimeDynState(0.04 * 5 * 3600_000, 0));
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');

  // Expired 5h resetMs (window just refreshed) automatically refills to 100%, clears alert, and requests soft refresh once
  const prevRefreshCount = bridgeMessages.filter((m) => m.type === 'request_refresh').length;
  const expiredState = makeTimeDynState(-1000, 5);
  client.updateState(expiredState);
  assert.equal(timeFillEl.style.width, '100.00%');
  assert.equal(timeBarRowEl.getAttribute('data-alert'), '0');
  assert.equal(getTimeTitleText(), '5h窗口刷新 · --');
  assert.equal(
    bridgeMessages.filter((m) => m.type === 'request_refresh' && m.payload.force === false).length,
    prevRefreshCount + 1
  );
  // Repeating update with same expired resetMs does not spam refresh
  client.updateState(expiredState);
  assert.equal(
    bridgeMessages.filter((m) => m.type === 'request_refresh' && m.payload.force === false).length,
    prevRefreshCount + 1
  );

  // Disabled hides time panel
  client.updateState({
    ...initialState,
    config: {
      ...initialState.config,
      timeBar: { ...initialState.config.timeBar, enabled: false },
    },
  });
  assert.equal(timePanelEl.hidden, true);
  } finally {
    client.teardown();
  }
});

test('settings-panel renders 4th scheme swatch and 时间跑道 group with disable/follow/patch behavior', () => {
  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = '';
      this.className = '';
      this.type = '';
      this.value = '';
      this.min = '';
      this.max = '';
      this.step = '';
      this.hidden = false;
      this.disabled = false;
      this.style = { setProperty: (k, v) => { this.style[k] = v; } };
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.shadowRoot = null;
      this._textContent = '';
      this.listeners = new Map();
    }
    get textContent() { return this._textContent; }
    set textContent(v) { this._textContent = String(v ?? ''); }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    appendChild(c) { c.parentNode = this; c.parentElement = this; this.children.push(c); return c; }
    removeChild(c) {
      const idx = this.children.indexOf(c);
      if (idx >= 0) { this.children.splice(idx, 1); c.parentNode = null; c.parentElement = null; }
      return c;
    }
    attachShadow() { const sr = new FakeEl('SHADOW'); this.shadowRoot = sr; return sr; }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatchEvent(evt) { for (const fn of this.listeners.get(evt.type) || []) fn(evt); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children || []) {
          if (
            (sel === 'button' && c.tagName === 'BUTTON') ||
            (sel.startsWith('.') && String(c.className || '').split(/\s+/).includes(sel.slice(1)))
          ) {
            out.push(c);
          }
          walk(c);
        }
        if (n.shadowRoot) walk(n.shadowRoot);
      };
      walk(this);
      return out;
    }
  }

  const container = new FakeEl('DIV');
  const document = {
    body: container,
    activeElement: null,
    createElement: (tag) => new FakeEl(tag),
    getElementById: () => null,
    querySelectorAll: () => [],
  };
  const sandbox = { document, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const settingsCode = fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8');
  vm.runInNewContext(settingsCode, sandbox);

  const sent = [];
  const sp = sandbox.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    sendBridge: (type, payload) => sent.push({ type, payload }),
    container,
  });

  const baseState = {
    version: '0.1.0',
    config: {
      ...DEFAULT_CONFIG,
      theme: { ...DEFAULT_CONFIG.theme, colorScheme: 'neon_sunset' },
      timeBar: { ...DEFAULT_CONFIG.timeBar },
    },
    calibration: { pools: {} },
    overtimeState: null,
  };
  sp.sync(baseState, { theme: 'dark' });

  const findByAttr = (node, attr, val) => {
    const out = [];
    const walk = (n) => {
      if (n.getAttribute && n.getAttribute(attr) === val) out.push(n);
      for (const c of n.children || []) walk(c);
      if (n.shadowRoot) walk(n.shadowRoot);
    };
    walk(node);
    return out;
  };

  // Verify 4 swatches per color scheme option
  const ddItems = container.querySelectorAll('.pp-dd-opt');
  const schemeItems = ddItems.filter((item) => item.querySelectorAll('.pp-dd-swatch').length > 0);
  assert.equal(schemeItems.length, 6);
  for (const item of schemeItems) {
    assert.equal(item.querySelectorAll('.pp-dd-swatch').length, 4);
  }

  // Verify 时间跑道 group appears directly after 外观
  const groupTitles = container.querySelectorAll('.pp-group-title').map((el) => el.textContent);
  const appearanceIdx = groupTitles.indexOf('外观');
  const timeBarIdx = groupTitles.indexOf('时间跑道');
  assert.ok(appearanceIdx >= 0 && timeBarIdx === appearanceIdx + 1);

  // Color swatch follows neon_sunset 4th color (#FFDD00) when custom color toggle is off
  const swatchEl = findByAttr(container, 'data-setting', 'time-bar-color-swatch')[0];
  const colorInp = findByAttr(container, 'data-setting', 'time-bar-color-input')[0];
  assert.equal(swatchEl.style.background, '#FFDD00');
  assert.equal(swatchEl.getAttribute('data-disabled'), '1');
  assert.equal(colorInp.disabled, true);

  // Enabling custom color unlocks picker and emits patch on color change
  sp.sync({
    ...baseState,
    config: {
      ...baseState.config,
      timeBar: { ...baseState.config.timeBar, customColorEnabled: true, customColor: '#112233' },
    },
  }, { theme: 'dark' });
  assert.equal(swatchEl.style.background, '#112233');
  assert.equal(swatchEl.getAttribute('data-disabled'), '0');
  assert.equal(colorInp.disabled, false);

  colorInp.value = '#445566';
  colorInp.dispatchEvent({ type: 'change' });
  assert.ok(
    sent.some((m) => m.type === 'update_config' && m.payload.patch?.timeBar?.customColor === '#445566')
  );

  // Dynamic mode 3-way segmented control emits patch
  const dynWrap = findByAttr(container, 'data-setting', 'time-bar-dynamic-mode')[0];
  const dynBtns = dynWrap.querySelectorAll('button');
  assert.deepEqual(dynBtns.map((b) => b.textContent), ['关闭', '状态动态', '时间动态']);
  dynBtns[2].dispatchEvent({ type: 'click' });
  assert.ok(
    sent.some((m) => m.type === 'update_config' && m.payload.patch?.timeBar?.dynamicColorMode === 'time')
  );

  // Alert threshold slider max=50 default=10
  const alertInp = findByAttr(container, 'data-setting', 'time-bar-alert-threshold')[0];
  assert.equal(alertInp.max, '50');
  assert.equal(alertInp.value, '10');

  // Verify 跑道联动 toggle exists right under 显示时间跑道 and emits patch
  const syncToggle = findByAttr(container, 'data-setting', 'time-bar-sync-quota')[0];
  assert.ok(syncToggle);
  assert.equal(syncToggle.getAttribute('aria-checked'), 'false');
  syncToggle.dispatchEvent({ type: 'click' });
  assert.ok(
    sent.some((m) => m.type === 'update_config' && m.payload.patch?.timeBar?.syncWithQuotaBar === true)
  );

  // Disabling master toggle grays out dependent rows
  sp.sync({
    ...baseState,
    config: {
      ...baseState.config,
      timeBar: { ...baseState.config.timeBar, enabled: false },
    },
  }, { theme: 'dark' });
  const disabledRows = findByAttr(container, 'data-disabled', '1').filter((n) => n.className === 'pp-row');
  assert.equal(disabledRows.length, 5);
  assert.equal(syncToggle.disabled, true);
  assert.equal(alertInp.disabled, true);

  sp.teardown();
});

test('daemon persists selectedBar and selectedTimeBar to dataDir and restores them across restart', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-bar-persist-'));
  const fakeLsClient = {
    isConfigured: () => false,
    fetchQuotaSummary: async () => {
      throw new Error('offline');
    },
  };

  try {
    const daemon1 = createPawPaceDaemon({
      pluginRoot: path.resolve('.'),
      dataDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: fakeLsClient,
    });
    await daemon1.start({ registerSignals: false });

    // Disable syncWithQuotaBar, set quota bar to weekly and time bar to 5h
    daemon1.handleBridgeMessage({
      type: 'update_config',
      payload: { patch: { timeBar: { syncWithQuotaBar: false } } },
    });
    daemon1.handleBridgeMessage({
      type: 'bar_switched',
      payload: { barType: 'weekly' },
    });
    daemon1.handleBridgeMessage({
      type: 'time_bar_switched',
      payload: { barType: '5h' },
    });

    const st1 = daemon1.getState();
    assert.equal(st1.selectedBar, 'weekly');
    assert.equal(st1.selectedTimeBar, '5h');
    await daemon1.stop();

    // Restart a new daemon against the same persisted dataDir
    const daemon2 = createPawPaceDaemon({
      pluginRoot: path.resolve('.'),
      dataDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: fakeLsClient,
    });
    await daemon2.start({ registerSignals: false });
    const st2 = daemon2.getState();
    assert.equal(st2.selectedBar, 'weekly');
    assert.equal(st2.selectedTimeBar, '5h');

    // Verify client initializes with persisted selectedBar/selectedTimeBar without resetting timeBar to weekly
    const { sandbox, body, findByClass } = createClientDomEnv();
    sandbox.__agyPawPaceBridge = () => {};
    sandbox.__AGY_PAW_PACE_BOOTSTRAP__ = { initialState: st2 };
    const bundle = bundleRendererSource({
      pluginRoot: path.resolve('.'),
      bundleHash: 'persist-restore-test',
    });
    vm.runInNewContext(bundle.source, sandbox);
    const client = sandbox.__AGY_PAW_PACE__;
    try {
      const diag = client.getDiagnostics();
      assert.equal(diag.selectedBar, 'weekly');
      assert.equal(diag.selectedTimeBar, '5h');
      const timeBarRowEl = findByClass(body, 'pp-time-bar-row')[0];
      assert.equal(timeBarRowEl.getAttribute('data-bar-type'), '5h');

      // Also verify updateState syncs persisted selections when state arrives asynchronously
      client.updateState({ ...st2, selectedBar: '5h', selectedTimeBar: 'weekly' });
      assert.equal(client.getDiagnostics().selectedBar, '5h');
      assert.equal(client.getDiagnostics().selectedTimeBar, 'weekly');
      assert.equal(timeBarRowEl.getAttribute('data-bar-type'), 'weekly');
    } finally {
      client.teardown();
    }

    await daemon2.stop();
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
