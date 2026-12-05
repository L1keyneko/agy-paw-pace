import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPawPaceDaemon, sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';

function createSettingsSandboxDom() {
  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.id = '';
      this.className = '';
      this.type = '';
      this.value = '';
      this.placeholder = '';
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

    get textContent() {
      return this._textContent;
    }

    set textContent(v) {
      this._textContent = String(v ?? '');
    }

    get firstChild() {
      return this.children[0] || null;
    }

    get lastChild() {
      return this.children[this.children.length - 1] || null;
    }

    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }

    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }

    appendChild(c) {
      c.parentNode = this;
      c.parentElement = this;
      this.children.push(c);
      return c;
    }

    removeChild(c) {
      const idx = this.children.indexOf(c);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        c.parentNode = null;
        c.parentElement = null;
      }
      return c;
    }

    attachShadow() {
      const sr = new FakeEl('SHADOW');
      this.shadowRoot = sr;
      return sr;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    dispatchEvent(evt) {
      for (const fn of this.listeners.get(evt.type) || []) fn(evt);
    }

    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }

    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children || []) {
          if (sel === '.pp-row-desc' && c.className === 'pp-row-desc') out.push(c);
          walk(c);
        }
        if (n.shadowRoot) walk(n.shadowRoot);
      };
      walk(this);
      return out;
    }
  }

  const body = new FakeEl('BODY');
  const dialog = new FakeEl('DIV');
  dialog.setAttribute('role', 'dialog');
  const panel = new FakeEl('DIV');
  panel.className = 'p-6 space-y-4';
  const h2 = new FakeEl('H2');
  h2.textContent = 'Appearance';
  const prismSec = new FakeEl('DIV');
  prismSec.id = 'ag-cs-settings-sec';
  prismSec.className = 'space-y-2';

  panel.appendChild(h2);
  panel.appendChild(prismSec);
  dialog.appendChild(panel);
  body.appendChild(dialog);

  const findById = (n, id) => {
    if (n.id === id) return n;
    for (const c of n.children || []) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  };

  const document = {
    body,
    activeElement: null,
    createElement: (tag) => new FakeEl(tag),
    getElementById: (id) => findById(body, id),
    querySelectorAll: (sel) => {
      if (sel === '[role="dialog"] h2') return [h2];
      return [];
    },
  };

  const sandbox = { document, globalThis: {} };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  return { sandbox, panel, prismSec, findById };
}

test('settings-panel mounts alongside obsidian-prism, switches tabs, and emits config/action events', () => {
  const { sandbox, panel, prismSec } = createSettingsSandboxDom();
  const bubbleCode = fs.readFileSync(path.resolve('renderer', 'bubble-engine.js'), 'utf8');
  const settingsCode = fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8');
  vm.runInNewContext(bubbleCode, sandbox);
  vm.runInNewContext(settingsCode, sandbox);

  const mod = sandbox.__AGY_PAW_PACE_MODS__.settingsPanel;
  const sent = [];
  const sp = mod.createSettingsPanel({ sendBridge: (type, payload) => sent.push({ type, payload }) });

  const state = {
    version: '0.1.0',
    deployMode: 'release',
    config: {
      enabled: true,
      defaultBar: '5h',
      autoHideSec: 5,
      hoverExpandSec: 1,
      sleep: { enabled: true, start: '00:00', end: '08:00' },
      overtimeExemptMode: 'from_activation',
      barDirection: 'standard',
      fiveHourMode: 'smart',
      checkInEnabled: true,
      lowQuotaThresholdPct: 10,
      theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
      pet: { sizePx: 32, spritePath: '' },
      bubble: { autoCloseSec: 6, lines: {} },
      updater: { repo: 'L1keyneko/agy-paw-pace', autoCheckOnStartup: true },
    },
    calibration: {
      pools: {
        gemini: { status: 'calibrated', k: 4.15, sampleCount: 8, sumDeltaWeekPct: 2.5 },
      },
    },
    overtimeState: { overtime: { active: true } },
    updateState: { ok: true, hasUpdate: true, latestVersion: '0.2.0', notes: 'new' },
  };

  assert.equal(sp.sync(state, { theme: 'dark' }), true);
  const sec = sandbox.document.getElementById('agy-paw-pace-settings-sec');
  assert.ok(sec);
  assert.equal(sec.tagName, 'SECTION');
  assert.equal(sec.getAttribute('translate'), 'no');
  assert.equal(sec.getAttribute('data-ag-localization-skip'), 'true');
  // 与 obsidian-prism 和平共存
  assert.equal(panel.children.includes(prismSec), true);
  assert.equal(panel.children.includes(sec), true);

  // 递归搜集 Shadow DOM 内按钮并触发关键操作
  const collectButtons = (n) => {
    const out = [];
    if (n.tagName === 'BUTTON') out.push(n);
    for (const c of n.children || []) out.push(...collectButtons(c));
    if (n.shadowRoot) out.push(...collectButtons(n.shadowRoot));
    return out;
  };
  const buttons = collectButtons(sec);
  const findBtn = (txt) => buttons.find((b) => b.textContent === txt);

  findBtn('左空右满').dispatchEvent({ type: 'click' });
  findBtn('快速').dispatchEvent({ type: 'click' });
  findBtn('手动结束加班').dispatchEvent({ type: 'click' });
  findBtn('全部重置校准').dispatchEvent({ type: 'click' });
  findBtn('检查 GitHub 更新').dispatchEvent({ type: 'click' });
  findBtn('确认应用更新').dispatchEvent({ type: 'click' });
  findBtn('修复快捷方式').dispatchEvent({ type: 'click' });

  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.barDirection === 'right_aligned'));
  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.hoverExpandSec === 0.5));
  assert.ok(sent.some((e) => e.type === 'end_overtime'));
  assert.ok(sent.some((e) => e.type === 'reset_calibration'));
  assert.ok(sent.some((e) => e.type === 'check_update'));
  assert.ok(sent.some((e) => e.type === 'apply_update'));
  assert.ok(sent.some((e) => e.type === 'guard_shortcuts' && e.payload.dryRun === false));

  sp.setTab('update');
  assert.equal(sp.getDiagnostics().activeTab, 'update');

  sp.teardown();
  assert.equal(sandbox.document.getElementById('agy-paw-pace-settings-sec'), null);
});

test('sanitizeConfigPatch clamps numbers and rejects invalid repo/sleep values', () => {
  const clean = sanitizeConfigPatch({
    autoHideSec: 999,
    hoverExpandSec: -5,
    lowQuotaThresholdPct: 0,
    sleep: { enabled: true, start: '23:30', end: '99:99' },
    barDirection: 'right_aligned',
    updater: { repo: 'https://github.com/L1keyneko/agy-paw-pace.git', autoCheckOnStartup: false },
  });
  assert.equal(clean.autoHideSec, 60);
  assert.equal(clean.hoverExpandSec, 0);
  assert.equal(clean.lowQuotaThresholdPct, 1);
  assert.equal(clean.sleep.start, '23:30');
  assert.equal(clean.sleep.end, undefined);
  assert.equal(clean.updater.repo, 'L1keyneko/agy-paw-pace');

  const badRepo = sanitizeConfigPatch({ updater: { repo: '../bad/repo' } });
  assert.equal(badRepo.updater, undefined);
});

test('daemon handles update_config, reset_calibration, check_update, and apply_update restart policy', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m4-daemon-'));
  try {
    let restartCalls = 0;
    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: {
        isConfigured: () => false,
        async retrieveUserQuotaSummary() { return { ok: false }; },
        async getUserStatus() { return { ok: false }; },
      },
      updater: {
        detectDeployMode: () => 'release',
        checkForUpdates: async () => ({
          ok: true,
          mode: 'release',
          hasUpdate: true,
          latestVersion: '0.2.0',
          notes: 'v0.2.0',
        }),
        applyUpdate: async () => ({
          ok: true,
          mode: 'release',
          toVersion: '0.2.0',
          changedScope: 'sidecar',
          needsRestart: true,
        }),
      },
      onRestartRequested: async () => {
        restartCalls += 1;
      },
    });

    daemon.store.init();
    daemon.store.saveCalibration({
      schemaVersion: 1,
      pools: { gemini: { status: 'calibrated', k: 4.5, sampleCount: 3, sumDeltaWeekPct: 1.0, samples: [] } },
    });

    daemon.handleBridgeMessage({
      type: 'update_config',
      payload: { patch: { barDirection: 'right_aligned', autoHideSec: 12 } },
    });
    assert.equal(daemon.store.getConfig().barDirection, 'right_aligned');
    assert.equal(daemon.store.getConfig().autoHideSec, 12);

    daemon.handleBridgeMessage({ type: 'reset_calibration', payload: { poolId: 'gemini' } });
    assert.equal(daemon.store.getCalibration().pools.gemini.status, 'calibrating');

    daemon.handleBridgeMessage({ type: 'check_update', payload: {} });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(daemon.getState().updateState.hasUpdate, true);
    assert.equal(daemon.getState().updateState.latestVersion, '0.2.0');

    daemon.handleBridgeMessage({ type: 'apply_update', payload: {} });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(restartCalls, 1);
    assert.equal(daemon.getState().updateState.hasUpdate, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
