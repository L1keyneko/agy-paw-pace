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

  const sandbox = { document, globalThis: {}, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  return { sandbox, panel, prismSec, findById };
}

test('settings-panel mounts alongside obsidian-prism, handles custom dropdowns, hold buttons, and emits config/action events', async () => {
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
  const collectByTag = (n, tag) => {
    const out = [];
    if (n.tagName === tag) out.push(n);
    for (const c of n.children || []) out.push(...collectByTag(c, tag));
    if (n.shadowRoot) out.push(...collectByTag(n.shadowRoot, tag));
    return out;
  };
  const buttons = collectByTag(sec, 'BUTTON');
  const getDeepText = (n) =>
    (n.textContent || '') + (n.children || []).map((c) => getDeepText(c)).join('');
  const findBtn = (txt) => buttons.find((b) => getDeepText(b) === txt);

  const allPanelText = getDeepText(sec.shadowRoot);
  assert.ok(allPanelText.includes('1% 周限额 = 4.15% 5 小时限额'));
  assert.ok(allPanelText.includes('样本收集中…你是不是没有在工作！'));
  assert.ok(
    allPanelText.includes(
      '观测各配额池的 5 小时限额与周限额的换算比例，样本收集需要至少 0.5% 周限额，样本不足时将使用默认比例换算。'
    )
  );

  findBtn('Neon Sunset').dispatchEvent({ type: 'click' });
  findBtn('反向余量').dispatchEvent({ type: 'click' });

  // 自定义下拉框交互：点击触发器展开，再点击「快速」选项
  const ddTriggers = buttons.filter((b) => b.getAttribute('role') === 'combobox');
  assert.equal(ddTriggers.length, 4);
  ddTriggers[2].dispatchEvent({ type: 'click' });
  const fastOpts = buttons.filter((b) => b.getAttribute('role') === 'option' && b.getAttribute('data-val') === '0.5');
  assert.ok(fastOpts.length >= 1);
  fastOpts[0].dispatchEvent({ type: 'click' });

  // 长按按钮防误触验证：短按立刻松开不应触发，长按 800ms 触发并播放激活动效
  const endOtBtn = findBtn('下班！');
  const resetBtn = findBtn('重置');
  endOtBtn.dispatchEvent({ type: 'pointerdown', button: 0 });
  endOtBtn.dispatchEvent({ type: 'pointerup' });
  assert.equal(sent.some((e) => e.type === 'end_overtime'), false);

  endOtBtn.dispatchEvent({ type: 'pointerdown', button: 0 });
  resetBtn.dispatchEvent({ type: 'pointerdown', button: 0 });
  assert.equal(endOtBtn.getAttribute('data-holding'), '1');
  assert.equal(resetBtn.getAttribute('data-holding'), '1');
  await new Promise((r) => setTimeout(r, 850));
  assert.equal(endOtBtn.getAttribute('data-activated'), '1');
  assert.equal(resetBtn.getAttribute('data-activated'), '1');

  findBtn('修复快捷方式').dispatchEvent({ type: 'click' });

  // 危险区域删除插件 -> 打开二次确认弹窗 -> 确认删除
  const delBtns = buttons.filter((b) => b.textContent === '删除插件');
  assert.equal(delBtns.length, 2);
  delBtns[0].dispatchEvent({ type: 'click' });
  assert.equal(sp.getDiagnostics().deleteModalOpen, true);
  delBtns[1].dispatchEvent({ type: 'click' });
  assert.equal(sp.getDiagnostics().deleteModalOpen, false);

  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.theme?.colorScheme === 'neon_sunset'));
  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.barDirection === 'right_aligned'));
  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.hoverExpandSec === 0.5));
  assert.ok(sent.some((e) => e.type === 'end_overtime'));
  assert.ok(sent.some((e) => e.type === 'reset_calibration'));
  assert.ok(sent.some((e) => e.type === 'guard_shortcuts' && e.payload.dryRun === false));
  assert.ok(sent.some((e) => e.type === 'uninstall_plugin'));

  assert.equal(sp.getDiagnostics().mode, 'inline');

  sp.teardown();
  assert.equal(sandbox.document.getElementById('agy-paw-pace-settings-sec'), null);
});

test('settings-panel mounts into sidebar below Not in Project with Plugins title and switches cleanly', () => {
  class MiniEl {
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
      this._text = '';
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.listeners = new Map();
    }
    get textContent() { return this._text; }
    set textContent(v) { this._text = String(v ?? ''); }
    get firstChild() { return this.children[0] || null; }
    get lastChild() { return this.children[this.children.length - 1] || null; }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 ? this.parentNode.children[idx + 1] || null : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx > 0 ? this.parentNode.children[idx - 1] || null : null;
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    appendChild(c) { c.parentNode = this; c.parentElement = this; this.children.push(c); return c; }
    insertBefore(c, ref) {
      c.parentNode = this;
      c.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, c);
      else this.children.push(c);
      return c;
    }
    removeChild(c) {
      const idx = this.children.indexOf(c);
      if (idx >= 0) { this.children.splice(idx, 1); c.parentNode = null; c.parentElement = null; }
      return c;
    }
    attachShadow() { const sr = new MiniEl('SHADOW'); this.shadowRoot = sr; return sr; }
    addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(fn); }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    }
    dispatchEvent(evt) { for (const fn of this.listeners.get(evt.type) || []) fn(evt); }
    contains(n) { return n === this || this.children.some((c) => c.contains(n)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children || []) {
          if (
            (sel === '[role="dialog"]' && c.getAttribute('role') === 'dialog') ||
            (sel === '[role="dialog"] h2' && c.tagName === 'H2') ||
            (sel.includes('button') && (c.tagName === 'BUTTON' || c.tagName === 'A' || c.tagName === 'DIV')) ||
            (sel === '.pp-desc' && c.className === 'pp-desc')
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

  const body = new MiniEl('BODY');
  const head = new MiniEl('HEAD');
  const dialog = new MiniEl('DIV');
  dialog.setAttribute('role', 'dialog');
  const sidebar = new MiniEl('ASIDE');
  const scrollWrap = new MiniEl('DIV');
  const settingsSec = new MiniEl('DIV');
  const settingsTitle = new MiniEl('DIV');
  settingsTitle.textContent = 'Settings';
  const generalBtn = new MiniEl('BUTTON');
  generalBtn.textContent = 'General';
  const appearanceBtn = new MiniEl('BUTTON');
  appearanceBtn.textContent = 'Appearance';
  settingsSec.appendChild(settingsTitle);
  settingsSec.appendChild(generalBtn);
  settingsSec.appendChild(appearanceBtn);

  const notInProjSec = new MiniEl('DIV');
  const notInProjTitle = new MiniEl('DIV');
  notInProjTitle.textContent = 'Not in Project';
  const convBtn = new MiniEl('BUTTON');
  convBtn.textContent = 'Conversations';
  notInProjSec.appendChild(notInProjTitle);
  notInProjSec.appendChild(convBtn);

  scrollWrap.appendChild(settingsSec);
  scrollWrap.appendChild(notInProjSec);

  const bottomBox = new MiniEl('DIV');
  const feedbackBtn = new MiniEl('BUTTON');
  feedbackBtn.textContent = 'Give Feedback';
  bottomBox.appendChild(feedbackBtn);
  sidebar.appendChild(scrollWrap);
  sidebar.appendChild(bottomBox);

  const rightMain = new MiniEl('MAIN');
  const p6 = new MiniEl('DIV');
  p6.className = 'p-6';
  const h2 = new MiniEl('H2');
  h2.textContent = 'Appearance';
  p6.appendChild(h2);
  rightMain.appendChild(p6);

  dialog.appendChild(sidebar);
  dialog.appendChild(rightMain);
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
    body,
    head,
    documentElement: head,
    activeElement: null,
    createElement: (tag) => new MiniEl(tag),
    getElementById: (id) => findById(body, id) || findById(head, id),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
  };

  const sandbox = { document: doc, globalThis: {} };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8'), sandbox);

  const sent = [];
  const sp = sandbox.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    sendBridge(type, payload) {
      sent.push({ type, payload });
    },
  });
  assert.equal(sp.sync({ version: '0.1.0', config: {} }, { theme: 'light' }), true);
  assert.equal(sp.getDiagnostics().mode, 'sidebar');
  assert.equal(sp.getDiagnostics().sidebarActive, false);

  // 验证 Plugins 分组精准插在 Not in Project 大类正下方，且标题为 Plugins
  const navGroup = doc.getElementById('agy-paw-pace-settings-nav-group');
  assert.ok(navGroup);
  assert.equal(navGroup.firstChild.textContent, 'Plugins');
  assert.equal(scrollWrap.children.indexOf(navGroup), scrollWrap.children.indexOf(notInProjSec) + 1);

  // 点击 Paw Pace 激活覆层，原生节点 p6 丝毫未动
  const navBtn = doc.getElementById('agy-paw-pace-settings-nav');
  navBtn.dispatchEvent({ type: 'click' });
  assert.equal(sp.getDiagnostics().sidebarActive, true);
  assert.equal(sidebar.getAttribute('data-pp-nav-active'), '1');
  assert.equal(rightMain.children.includes(p6), true);

  // 点击原生 Appearance 按钮立刻退出 Paw Pace 视图
  sidebar.dispatchEvent({ type: 'click', target: appearanceBtn });
  assert.equal(sp.getDiagnostics().sidebarActive, false);
  assert.equal(sidebar.getAttribute('data-pp-nav-active'), null);

  sp.teardown();
  assert.equal(doc.getElementById('agy-paw-pace-settings-nav-group'), null);
  assert.equal(doc.getElementById('agy-paw-pace-settings-sec'), null);
});

test('sanitizeConfigPatch clamps numbers and rejects invalid repo/sleep values', () => {
  const clean = sanitizeConfigPatch({
    autoHideSec: 999,
    hoverExpandSec: -5,
    lowQuotaThresholdPct: -3,
    sleep: { enabled: true, start: '23:30', end: '99:99' },
    barDirection: 'right_aligned',
    updater: { repo: 'https://github.com/L1keyneko/agy-paw-pace.git', autoCheckOnStartup: false },
  });
  assert.equal(clean.autoHideSec, 60);
  assert.equal(clean.hoverExpandSec, 0);
  assert.equal(clean.lowQuotaThresholdPct, 0);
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

    // 切换进度条自动持久化记住上次选择
    daemon.handleBridgeMessage({ type: 'bar_switched', payload: { barType: 'weekly' } });
    assert.equal(daemon.store.getConfig().defaultBar, 'weekly');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('daemon runs silent auto-update on startup without immediate restart and supports uninstall_plugin', async () => {
  const tmpPlugin = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m4-uninstall-'));
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-m4-ext-data-'));
  try {
    let restartCalls = 0;
    let uninstallRes = null;
    const daemon = createPawPaceDaemon({
      pluginRoot: tmpPlugin,
      dataDir: tmpData,
      enableCdp: false,
      enableHttp: false,
      autoCheckDelayMs: 10,
      allowRemovePluginRoot: true,
      lsClient: { isConfigured: () => false },
      updater: {
        detectDeployMode: () => 'release',
        checkForUpdates: async () => ({
          ok: true,
          mode: 'release',
          hasUpdate: true,
          latestVersion: '0.2.5',
        }),
        applyUpdate: async () => ({
          ok: true,
          mode: 'release',
          toVersion: '0.2.5',
          changedScope: 'sidecar',
          needsRestart: true,
        }),
      },
      onRestartRequested: async () => {
        restartCalls += 1;
      },
      onUninstallCompleted: async (res) => {
        uninstallRes = res;
      },
    });

    daemon.store.init();
    daemon.store.saveConfig({ updater: { repo: 'L1keyneko/agy-paw-pace', autoCheckOnStartup: true } });
    await daemon.start({ registerSignals: false });
    await new Promise((r) => setTimeout(r, 60));

    // 启动静默更新完成后不立即重启，且带上 silentCompleted 标记供桌宠冒泡提示
    assert.equal(restartCalls, 0);
    assert.equal(daemon.getState().updateState.silentCompleted, true);
    assert.equal(daemon.getState().updateState.silentCompletedVersion, '0.2.5');

    // 卸载插件应同时清理外部持久化目录与插件安装目录
    daemon.handleBridgeMessage({ type: 'uninstall_plugin', payload: {} });
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(uninstallRes && uninstallRes.ok);
    assert.equal(fs.existsSync(tmpData), false);
    assert.equal(fs.existsSync(tmpPlugin), false);
  } finally {
    fs.rmSync(tmpData, { recursive: true, force: true });
    fs.rmSync(tmpPlugin, { recursive: true, force: true });
  }
});

test('settings-panel collapses dependent rows when timeBar, sleep, or autoUpdate toggles are off', () => {
  const { sandbox } = createSettingsSandboxDom();
  vm.runInNewContext(fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8'), sandbox);
  const sent = [];
  const sp = sandbox.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    sendBridge(type, payload) {
      sent.push({ type, payload });
    },
  });

  const findByAttr = (node, attr, val) => {
    const out = [];
    if (node.getAttribute && node.getAttribute(attr) === val) out.push(node);
    for (const c of node.children || []) out.push(...findByAttr(c, attr, val));
    if (node.shadowRoot) out.push(...findByAttr(node.shadowRoot, attr, val));
    return out;
  };

  sp.sync({
    version: '0.1.0',
    config: {
      timeBar: { enabled: true },
      sleep: { enabled: true, start: '00:00', end: '08:00' },
      updater: { autoCheckOnStartup: true, repo: '' },
    },
  }, { theme: 'light' });

  const sec = sandbox.document.getElementById('agy-paw-pace-settings-sec');
  const sleepTimeRow = findByAttr(sec, 'data-setting', 'sleep-time-row')[0];
  const sleepOtModeRow = findByAttr(sec, 'data-setting', 'sleep-overtime-mode-row')[0];
  const sleepEndOtRow = findByAttr(sec, 'data-setting', 'sleep-end-overtime-row')[0];
  const updaterRepoRow = findByAttr(sec, 'data-setting', 'updater-repo-row')[0];
  const updaterShortcutRow = findByAttr(sec, 'data-setting', 'updater-shortcut-row')[0];

  assert.equal(sleepTimeRow.hidden, false);
  assert.equal(sleepOtModeRow.hidden, false);
  assert.equal(sleepEndOtRow.hidden, false);
  assert.equal(updaterRepoRow.hidden, false);
  assert.equal(updaterShortcutRow.hidden, false);

  // 关闭三个联动主开关：对应从属项全部收起，快捷方式守护保持可见
  sp.sync({
    version: '0.1.0',
    config: {
      timeBar: { enabled: false },
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      updater: { autoCheckOnStartup: false, repo: '' },
    },
  }, { theme: 'light' });

  const hiddenTimeBarRows = findByAttr(sec, 'data-disabled', '1').filter((n) => n.className === 'pp-row');
  assert.equal(hiddenTimeBarRows.length, 5);
  assert.equal(hiddenTimeBarRows.every((r) => r.hidden === true), true);
  assert.equal(sleepTimeRow.hidden, true);
  assert.equal(sleepOtModeRow.hidden, true);
  assert.equal(sleepEndOtRow.hidden, true);
  assert.equal(updaterRepoRow.hidden, true);
  assert.equal(updaterShortcutRow.hidden, false);

  // 桌宠与配速标记：桌宠尺寸为 0 收起自定义桌宠形象，配速标记尺寸为 0 收起自定义配速标记
  const petSizeInp = findByAttr(sec, 'data-setting', 'pet-size')[0];
  const petSpriteRow = findByAttr(sec, 'data-setting', 'pet-sprite-row')[0];
  const pmSizeInp = findByAttr(sec, 'data-setting', 'pace-marker-size')[0];
  const pmImgRow = findByAttr(sec, 'data-setting', 'pace-marker-image-row')[0];
  const pmImgInp = findByAttr(sec, 'data-setting', 'pace-marker-image')[0];
  assert.ok(petSizeInp && petSpriteRow && pmSizeInp && pmImgRow && pmImgInp);
  assert.equal(petSpriteRow.hidden, false);
  assert.equal(pmImgRow.hidden, false);

  sp.sync({
    version: '0.1.0',
    config: {
      pet: { sizePx: 0 },
      paceMarker: { sizePx: 0, imagePath: 'https://example.com/paw.png' },
    },
  }, { theme: 'light' });
  assert.equal(petSizeInp.value, '18');
  assert.equal(petSpriteRow.hidden, true);
  assert.equal(pmSizeInp.value, '4');
  assert.equal(pmImgRow.hidden, true);
  assert.equal(pmImgInp.value, 'https://example.com/paw.png');

  // 点击桌宠尺寸和配速标记尺寸前的重置按钮恢复默认值（32px / 12px）
  const petSizeResetBtn = findByAttr(sec, 'data-setting', 'pet-size-reset')[0];
  const pmSizeResetBtn = findByAttr(sec, 'data-setting', 'pace-marker-size-reset')[0];
  assert.ok(petSizeResetBtn && pmSizeResetBtn);
  sent.length = 0;
  petSizeResetBtn.dispatchEvent({ type: 'click' });
  assert.equal(petSizeInp.value, '32');
  assert.equal(petSpriteRow.hidden, false);
  assert.ok(sent.some((m) => m.type === 'update_config' && m.payload.patch?.pet?.sizePx === 32));

  pmSizeResetBtn.dispatchEvent({ type: 'click' });
  assert.equal(pmSizeInp.value, '12');
  assert.equal(pmImgRow.hidden, false);
  assert.ok(sent.some((m) => m.type === 'update_config' && m.payload.patch?.paceMarker?.sizePx === 12));

  // 限额告警阈值和时间告警在 0% 时右侧显示「关闭」
  const lowQuotaInp = findByAttr(sec, 'data-setting', 'low-quota-threshold')[0];
  const timeAlertInp = findByAttr(sec, 'data-setting', 'time-bar-alert-threshold')[0];
  assert.ok(lowQuotaInp && timeAlertInp);
  assert.equal(lowQuotaInp.min, '0');
  sp.sync({
    version: '0.1.0',
    config: {
      lowQuotaThresholdPct: 0,
      timeBar: { enabled: true, alertThresholdPct: 0 },
    },
  }, { theme: 'light' });
  assert.equal(lowQuotaInp.value, '0');
  assert.equal(lowQuotaInp.parentNode.children[lowQuotaInp.parentNode.children.length - 1].textContent, '关闭');
  assert.equal(timeAlertInp.value, '0');
  assert.equal(timeAlertInp.parentNode.children[timeAlertInp.parentNode.children.length - 1].textContent, '关闭');

  // 校验最小尺寸钳位与 0 关闭
  assert.equal(sanitizeConfigPatch({ lowQuotaThresholdPct: 0 }).lowQuotaThresholdPct, 0);
  assert.equal(sanitizeConfigPatch({ pet: { sizePx: 0 } }).pet.sizePx, 0);
  assert.equal(sanitizeConfigPatch({ pet: { sizePx: 12 } }).pet.sizePx, 20);
  assert.equal(sanitizeConfigPatch({ paceMarker: { sizePx: 0 } }).paceMarker.sizePx, 0);
  assert.equal(sanitizeConfigPatch({ paceMarker: { sizePx: 2 } }).paceMarker.sizePx, 5);

  sp.teardown();
});

test('daemon recovers from stale .daemon.pid when PID is reused by an unrelated live process', async () => {
  const { spawn } = await import('node:child_process');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-stale-pid-'));
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  try {
    assert.ok(child.pid > 0);
    fs.writeFileSync(
      path.join(tmpDir, '.daemon.pid'),
      JSON.stringify({ pid: child.pid, startedAtMs: Date.now() - 60000 })
    );
    const daemon = createPawPaceDaemon({
      pluginRoot: path.resolve('.'),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: {
        isConfigured: () => false,
        fetchQuota: async () => ({ ok: false }),
      },
    });
    const status = await daemon.start({ registerSignals: false });
    assert.equal(status.running, true);
    assert.equal(status.pid, process.pid);
    await daemon.stop({ teardownDom: false });
  } finally {
    try { child.kill(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
