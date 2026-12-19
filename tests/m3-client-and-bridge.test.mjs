import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { createPawPaceDaemon } from '../src/daemon/paw-pace-daemon.mjs';
import { createDataStore } from '../src/store/data-store.mjs';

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
  assert.match(css, /--pp-accent/);
  assert.match(css, /--pp-surplus-color/);
  assert.match(css, /--pp-overspend-color/);
  assert.match(css, /pp-aurora-flow/);
  assert.match(css, /pp-line-shadow/);
  assert.match(css, /pp-ta-char-in/);
  assert.match(css, /width 260ms ease-out/);
  assert.match(css, /mask-image:\s*linear-gradient\(90deg,\s*transparent 0%,\s*#000 5%/);
  assert.match(css, /--pp-compact-opacity/);
  assert.match(css, /\.pp-seg-overspend/);
  assert.match(css, /\.pp-seg-surplus/);
  assert.match(css, /\.pp-seg-cap/);
  assert.doesNotMatch(css, /\.pp-checkin-zone/);
  assert.match(css, /\.pp-tick-virtual\[data-checkin="1"\]/);
  assert.match(css, /@keyframes pp-paw-checkin-halo/);
  assert.match(css, /\.pp-bubble-shadow/);
  assert.match(css, /\.pp-bubble-tail/);
  assert.match(css, /\.pp-bubble-sparkle-tl/);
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
      featureTipsSeen: 1,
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

  // 悬停计时期间点击桌宠，应中断计时不展开，且触发按下压扁/松开回弹反馈（左键与右键均生效）
  petHit.dispatchEvent({ type: 'pointerenter' });
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 3 });
  assert.equal(petHit.getAttribute('data-pressed'), '1', '按下桌宠时应触发压扁反馈');
  petHit.dispatchEvent({ type: 'pointerup', clientX: 200, clientY: 380, pointerId: 3 });
  await new Promise((r) => setTimeout(r, 85));
  assert.equal(petHit.getAttribute('data-pressed'), '0', '松开桌宠后应弹回正常状态');
  petHit.dispatchEvent({ type: 'pointerdown', button: 2, clientX: 200, clientY: 380, pointerId: 4 });
  assert.equal(petHit.getAttribute('data-pressed'), '1', '右键按下桌宠时也应触发压扁反馈');
  petHit.dispatchEvent({ type: 'pointerup', button: 2, clientX: 200, clientY: 380, pointerId: 4 });
  await new Promise((r) => setTimeout(r, 85));
  assert.equal(petHit.getAttribute('data-pressed'), '0', '右键松开桌宠后应弹回正常状态');
  assert.equal(stageEl.getAttribute('data-expanded'), '0');
  petHit.dispatchEvent({ type: 'pointerleave' });

  // 正常悬停展开
  petHit.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(stageEl.getAttribute('data-expanded'), '1');

  // 离开自动隐藏回落
  petHit.dispatchEvent({ type: 'pointerleave' });
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(stageEl.getAttribute('data-expanded'), '0');

  // 折叠态双击切换 weekly + transition，且不展开详情页
  const xBeforeExpand = api.getDiagnostics().petX;
  petHit.dispatchEvent({ type: 'click' });
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(stageEl.getAttribute('data-expanded'), '0');
  assert.equal(api.getDiagnostics().selectedBar, 'weekly');
  assert.equal(api.getDiagnostics().petState, 'transition');
  assert.ok(bridgeEvents.some((e) => e.type === 'bar_switched' && e.payload.barType === 'weekly'));

  // 确认仅渲染单进度条、无刷新按钮、使用像素猫爪配速标
  assert.equal(findByClass(rootEl, 'pp-bar-row').length, 1);
  assert.equal(findByClass(rootEl, 'pp-refresh-btn').length, 0);
  const tickEl = findByClass(rootEl, 'pp-tick-virtual')[0];
  assert.equal(tickEl.getAttribute('data-marker'), 'pixel-paw');

  // 展开时进度条先出现，0.5s 后桌宠蓄力起跳落到进度条上，全程横向 X 坐标不变
  await new Promise((r) => setTimeout(r, 420));
  const compactX = api.getDiagnostics().petX;
  const compactY = api.getDiagnostics().petY;
  petHit.dispatchEvent({ type: 'pointerenter' });
  api.setExpanded(true);
  assert.equal(api.getDiagnostics().petX, compactX);
  assert.equal(api.getDiagnostics().petY, compactY);
  await new Promise((r) => setTimeout(r, 1120));
  assert.equal(api.getDiagnostics().petX, compactX);
  assert.notEqual(api.getDiagnostics().petY, compactY);

  // 详情态双击切换回 5h：标题触发 Dia Text Reveal 配色流光动画，数字使用 Number Ticker 收敛到 60.0%
  petHit.dispatchEvent({ type: 'click' });
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(stageEl.getAttribute('data-expanded'), '1');
  assert.equal(api.getDiagnostics().selectedBar, '5h');
  assert.equal(api.getDiagnostics().titleText, '5h额度');
  assert.ok(findByClass(rootEl, 'pp-title-enter').length >= 1);
  assert.ok(findByClass(rootEl, 'pp-dia-enter').length >= 1);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(api.getDiagnostics().pctText, '60.0%');
  assert.equal(api.getDiagnostics().pctVisible, true);

  // 进度条满（100%）空间不足时隐藏右侧百分比；低余量时记录桌宠与标题重合状态并通知监听器
  const overlapEvents = [];
  const offOverlap = api.onPetOverlapChange((next) => overlapEvents.push(next));
  const fullState = structuredClone(initialState);
  fullState.quota.poolsById.gemini.fiveHour.remainingPct = 100;
  api.updateState(fullState);
  assert.equal(api.getDiagnostics().pctVisible, false);

  const lowState = structuredClone(initialState);
  lowState.quota.poolsById.gemini.fiveHour.remainingPct = 2;
  api.updateState(lowState);
  assert.equal(api.getPetOverlapState().overlapping, true);
  assert.equal(api.getPetOverlapState().withTitle, true);
  assert.ok(overlapEvents.some((e) => e.withTitle === true));
  offOverlap();

  // 长按桌宠 1s 触发刷新，且松手紧随的 click 被屏蔽不误触发点击
  const beforeRefreshCount = bridgeEvents.filter((e) => e.type === 'request_refresh').length;
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 9 });
  await new Promise((r) => setTimeout(r, 1080));
  petHit.dispatchEvent({ type: 'pointerup', clientX: 200, clientY: 380, pointerId: 9 });
  petHit.dispatchEvent({ type: 'click' });
  assert.equal(bridgeEvents.filter((e) => e.type === 'request_refresh').length, beforeRefreshCount + 1);
  assert.equal(api.getDiagnostics().bubbleText, '正在刷新额度~');
  assert.equal(xBeforeExpand > 0, true);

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

  // 打卡状态：桌宠原地等待不移动、猫爪配速标记移至满额端（正向右侧 100% / 反向左侧 0%）并开启光晕提示，无旧打卡区元素
  const pawTickEl = findByClass(rootEl, 'pp-tick-virtual')[0];
  assert.equal(findByClass(rootEl, 'pp-checkin-zone').length, 0, '应已删去原先的打卡位置提示元素');
  const petXBeforeCheckIn = api.getDiagnostics().petX;
  const checkInState = structuredClone(initialState);
  checkInState.config.sleep.enabled = false;
  checkInState.quota.poolsById.gemini.fiveHour.remainingPct = 100;
  checkInState.checkInQueue = [
    { id: 'gemini:5h:999', poolId: 'gemini', barType: '5h', prevRemainingPct: 60, status: 'pending' },
  ];
  api.updateState(checkInState);
  assert.equal(api.getDiagnostics().checkInCount, 1);
  assert.equal(api.getDiagnostics().petX, petXBeforeCheckIn, '待打卡时桌宠应留在原地不移动');
  assert.equal(pawTickEl.style.left, '100.00%', '正向待打卡时猫爪配速标记应位于右侧 100% 满额位置');
  assert.equal(pawTickEl.getAttribute('data-checkin'), '1', '待打卡时猫爪应开启背景光晕提示');

  // 在 5h 跑道下触发周重置打卡时，保持 5h 跑道不切换
  const crossBarCheckInState = structuredClone(checkInState);
  crossBarCheckInState.checkInQueue = [
    { id: 'gemini:weekly:998', poolId: 'gemini', barType: 'weekly', prevRemainingPct: 80, status: 'pending' },
  ];
  api.updateState(crossBarCheckInState);
  assert.equal(api.getDiagnostics().selectedBar, '5h');
  assert.equal(api.getDiagnostics().titleText, '5h额度', '5h 跑道触发周重置打卡时不应切换到周额度跑道');
  assert.equal(findByClass(rootEl, 'pp-bar-row')[0].getAttribute('data-bar-type'), '5h');

  // 反向余量模式下，猫爪配速标记置于左侧 0% 满额位置
  const reverseCheckInState = structuredClone(checkInState);
  reverseCheckInState.config.barDirection = 'right_aligned';
  api.updateState(reverseCheckInState);
  assert.equal(pawTickEl.style.left, '0.00%', '反向待打卡时猫爪配速标记应位于左侧 0% 满额位置');
  api.updateState(checkInState);
  assert.equal(pawTickEl.style.left, '100.00%');

  // 拖拽桌宠到此时的猫爪配速标记上 (standard -> x = 160 + 300 = 460) 完成打卡
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 250, pointerId: 1 });
  assert.equal(api.getDiagnostics().petState, 'checkin_drag');
  petHit.dispatchEvent({ type: 'pointermove', clientX: 460, pointerId: 1 });
  assert.equal(pawTickEl.getAttribute('data-checkin-hot'), '1', '拖拽接近猫爪时应触发命中高亮反馈');
  petHit.dispatchEvent({ type: 'pointerup', clientX: 460, pointerId: 1 });
  assert.equal(api.getDiagnostics().checkInCount, 0);
  assert.equal(pawTickEl.getAttribute('data-checkin'), '0', '完成打卡后应关闭猫爪光晕');
  assert.notEqual(pawTickEl.style.left, '100.00%', '完成打卡后猫爪配速标记应回到实际配速位置');
  assert.equal(api.getDiagnostics().bubbleText, '5刷新3');
  assert.ok(
    bridgeEvents.some(
      (e) => e.type === 'checkin_completed' && e.payload.eventId === 'gemini:5h:999' && e.payload.clearAll === true
    )
  );

  // 猫爪标记与简洁态细进度条悬停均可触发展开详情，单击猫爪弹出配速百分比（1000ms 后淡出，重叠时向上避让），连点触发猫爪 Confetti 彩蛋
  const barTrackEl = findByClass(rootEl, 'pp-track')[0];
  const pawPctTipEl = findByClass(rootEl, 'pp-paw-pct-tip')[0];
  assert.ok(barTrackEl, '应存在进度条轨道');
  assert.ok(pawTickEl, '应存在像素猫爪配速标记');
  assert.ok(pawPctTipEl, '应存在配速百分比弹出提示');

  // 简洁态悬停细进度条触发详情展开
  api.setExpanded(false);
  petHit.dispatchEvent({ type: 'pointerleave' });
  barTrackEl.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(api.getDiagnostics().expanded, true);

  // 收起后悬停猫爪标记同样触发详情展开
  api.setExpanded(false);
  pawTickEl.dispatchEvent({ type: 'pointerleave' });
  pawTickEl.dispatchEvent({ type: 'pointerenter' });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(api.getDiagnostics().expanded, true);

  // 单击猫爪标记弹出配速百分比，且在双击及以上时喷射猫爪 Confetti 粒子
  pawTickEl.dispatchEvent({ type: 'click' });
  assert.equal(api.getDiagnostics().pawPctOpen, true);
  assert.match(api.getDiagnostics().pawPctText, /^\d+\.\d%$/);
  assert.equal(pawPctTipEl.getAttribute('data-open'), '1');
  assert.equal(api.getDiagnostics().confettiCount, 0);

  pawTickEl.dispatchEvent({ type: 'click' });
  const burstCnt = api.getDiagnostics().confettiCount;
  assert.ok(burstCnt >= 10 && burstCnt <= 20, `双击猫爪应触发 10~20 枚像素猫爪 Confetti，实际=${burstCnt}`);

  // 超过 1000ms + 淡出动画时间后配速百分比自动淡化消失
  await new Promise((r) => setTimeout(r, 1320));
  assert.equal(api.getDiagnostics().pawPctOpen, false);
  assert.equal(pawPctTipEl.getAttribute('data-open'), '0');

  // 猫爪靠近左侧标题区域时，展开态单击必须向上避让标题（不与标题重叠）
  const leftPawState = structuredClone(initialState);
  leftPawState.config.sleep.enabled = false;
  leftPawState.quota.poolsById.gemini.fiveHour.resetMs = Date.now() + 5 * 60 * 1000;
  leftPawState.quota.poolsById.gemini.fiveHour.remainingPct = 80;
  api.switchBar('5h');
  api.updateState(leftPawState);
  api.setExpanded(true);
  pawTickEl.dispatchEvent({ type: 'click' });
  assert.equal(
    pawPctTipEl.getAttribute('data-avoid'),
    '1',
    `diag=${JSON.stringify(api.getDiagnostics())}`
  );
  assert.ok(api.getDiagnostics().pawPctAvoidLiftPx >= 24, '靠近标题时应向上避让至少 24px');
  // 反向余量（right_aligned）模式：标题居右、状态在标题左侧、百分比居左，且左侧空间与右侧标题避让均按镜像计算
  const revState = structuredClone(initialState);
  revState.config.barDirection = 'right_aligned';
  revState.config.sleep.enabled = false;
  revState.quota.poolsById.gemini.fiveHour.remainingPct = 60;
  revState.quota.poolsById.gemini.fiveHour.resetMs = Date.now() + 5 * 60 * 1000;
  api.updateState(revState);
  api.setExpanded(true);
  assert.equal(stageEl.getAttribute('data-direction'), 'right_aligned');
  assert.equal(api.getDiagnostics().pctVisible, true);
  pawTickEl.dispatchEvent({ type: 'click' });
  assert.equal(pawPctTipEl.getAttribute('data-avoid'), '1');
  assert.ok(api.getDiagnostics().pawPctAvoidLiftPx >= 24, '反向余量时右侧猫爪应避让右侧标题');

  const revTightState = structuredClone(revState);
  revTightState.quota.poolsById.gemini.fiveHour.remainingPct = 95;
  api.updateState(revTightState);
  assert.equal(api.getDiagnostics().pctVisible, false, '反向余量左侧空间不足时应隐藏实际余量百分比');
  api.updateState(initialState);

  // 关闭桌宠（pet.sizePx = 0）时，双击整个跑道仍可自由切换 5h/周限额，且简洁态不展开、详情态百分比正常显示
  const hiddenPetState = structuredClone(initialState);
  hiddenPetState.config.pet.sizePx = 0;
  api.updateState(hiddenPetState);
  api.setExpanded(false);
  assert.equal(petHit.hidden, true);
  const barBeforeTrackDbl = api.getDiagnostics().selectedBar;
  barTrackEl.dispatchEvent({ type: 'dblclick' });
  const barAfterTrackDbl = api.getDiagnostics().selectedBar;
  assert.notEqual(barAfterTrackDbl, barBeforeTrackDbl, '关闭桌宠时双击跑道应切换 5h/周限额');
  assert.equal(api.getDiagnostics().expanded, false, '简洁态双击跑道不应展开详情');
  api.setExpanded(true);
  assert.equal(api.getDiagnostics().pctVisible, true, '关闭桌宠时详情态百分比应正常显示');
  barTrackEl.dispatchEvent({ type: 'dblclick' });
  assert.equal(api.getDiagnostics().selectedBar, barBeforeTrackDbl, '详情态双击跑道应切回原限额');
  api.updateState(initialState);

  // 弹射彩蛋：正常态左键向下拖拽触发弹射
  const beforeSlingshotRefresh = bridgeEvents.filter((e) => e.type === 'request_refresh').length;
  // 右键触发并关闭功能提示气泡
  let contextMenuBlocked = false;
  petHit.dispatchEvent({
    type: 'contextmenu',
    preventDefault() {
      contextMenuBlocked = true;
    },
  });
  assert.equal(contextMenuBlocked, true, '右键应触发功能提示并拦截默认菜单');
  assert.equal(api.getDiagnostics().featureTipsActive, true);
  petHit.dispatchEvent({ type: 'contextmenu' });
  assert.equal(api.getDiagnostics().featureTipsActive, false);

  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 11 });
  // 拉超输入框高度（fake DOM 中 anchor 高度 80px）但不松手：应保持蓄力下沉而不发射
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 500, pointerId: 11 });
  assert.equal(petHit.getAttribute('data-slingshot'), '1');
  assert.ok(api.getDiagnostics().petY >= -20, '未松开左键前不应弹起发射');
  // 松开左键后按满蓄力（15 * petSize）向上弹起，落地后进行多段弹跳缓冲再落稳
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 500, pointerId: 11 });
  await new Promise((r) => setTimeout(r, 360));
  assert.ok(api.getDiagnostics().petY < -180, `满蓄力弹起高度应显著高于旧上限，实际 petY=${api.getDiagnostics().petY}`);
  // 主落回（~1280ms）后应仍在弹跳缓冲中（data-slingshot === '1'）
  await new Promise((r) => setTimeout(r, 1220));
  assert.equal(petHit.getAttribute('data-slingshot'), '1', '高空落地后应进入弹跳缓冲段');
  await new Promise((r) => setTimeout(r, 1450));
  assert.equal(petHit.getAttribute('data-slingshot'), '0');
  assert.equal(bridgeEvents.filter((e) => e.type === 'request_refresh').length, beforeSlingshotRefresh);

  // 默认关闭省电模式时，窗口失焦不冻结动效；开启省电模式后失焦才冻结
  win.dispatchEvent({ type: 'blur' });
  assert.equal(stageEl.getAttribute('data-paused'), '0');
  assert.equal(api.getDiagnostics().paused, false);
  const powerSaveState = structuredClone(initialState);
  powerSaveState.config.powerSaveMode = true;
  api.updateState(powerSaveState);
  assert.equal(stageEl.getAttribute('data-paused'), '1');
  assert.equal(api.getDiagnostics().paused, true);

  // 验证状态标签完整状态文案、优先级、配色 tone、CJK 尾部标点视觉平衡与 showStatusPill 开关
  const statusPillEl = findByClass(rootEl, 'pp-status-pill')[0];
  assert.ok(statusPillEl, '应存在状态标签元素');
  assert.match(bundled.source, /\.pp-status-pill\[data-tone="overtime"\][\s\S]*?#3949AB/);
  assert.match(bundled.source, /\.pp-status-pill\[data-tone="overspend"\][\s\S]*?var\(--pp-overspend-color\)/);
  assert.match(bundled.source, /\.pp-status-pill\[data-tone="surplus"\][\s\S]*?var\(--pp-surplus-color\)/);
  assert.match(bundled.source, /\.pp-status-pill\[data-cjk-punct-end="1"\][\s\S]*?padding-inline/);

  // 1) 超额态（高于告警阈值，且实际余量 < 虚拟余量 - 3%）：消耗有些快…
  const overPillState = structuredClone(initialState);
  overPillState.config.sleep.enabled = false;
  overPillState.config.powerSaveMode = false;
  overPillState.config.lowQuotaThresholdPct = 10;
  overPillState.calibration = { pools: { gemini: { status: 'calibrated', k: 4, persistedK: 4, samples: [] } } };
  overPillState.quota.poolsById.gemini.fiveHour.remainingPct = 12;
  overPillState.quota.poolsById.gemini.weekly.remainingPct = 20;
  api.updateState(overPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '消耗有些快…');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'overspend');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '0');

  // 1.5) 节奏刚好（|diffPct| <= 3%）：节奏正好！
  const onPacePillState = structuredClone(overPillState);
  const currentPace5h = win.__AGY_PAW_PACE_ENGINE__.evaluatePoolPace({
    pool: onPacePillState.quota.poolsById.gemini,
    calibrationPool: onPacePillState.calibration.pools.gemini,
    config: onPacePillState.config,
    nowMs: Date.now(),
  }).fiveHour;
  onPacePillState.quota.poolsById.gemini.fiveHour.remainingPct = currentPace5h.virtualPct;
  api.updateState(onPacePillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '节奏正好！');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'on_pace');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '1');

  // 2) 余量态（实际余量 > 虚拟余量 + 3%）：还有余裕呢！
  const surplusPillState = structuredClone(overPillState);
  surplusPillState.quota.poolsById.gemini.weekly.remainingPct = 80;
  surplusPillState.quota.poolsById.gemini.fiveHour.remainingPct = 95;
  api.updateState(surplusPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '还有余裕呢！');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'surplus');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '1');

  // 3) 校准中优先于超额/余量/节奏刚好态：配速分析中…
  const calPillState = structuredClone(surplusPillState);
  calPillState.calibration = { pools: { gemini: { status: 'calibrating', k: null, persistedK: null, samples: [] } } };
  api.updateState(calPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '配速分析中…');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'warn');

  // 3.5) 额度告急优先于校准中：没、没有余量了 > <
  const criticalPillState = structuredClone(calPillState);
  criticalPillState.quota.poolsById.gemini.fiveHour.remainingPct = 10;
  api.updateState(criticalPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '没、没有余量了 > <');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'critical');

  // 4) 罢工中优先于额度告急/校准/配速态：现在是睡觉时间！
  const strikePillState = structuredClone(criticalPillState);
  strikePillState.config.sleep.enabled = true;
  strikePillState.overtimeState = win.__AGY_PAW_PACE_ENGINE__.evaluateSleepStrike({
    overtimeState: strikePillState.overtimeState,
    nowMs: Date.now(),
    sleepConfig: strikePillState.config.sleep,
    workDetected: true,
  }).state;
  api.updateState(strikePillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '现在是睡觉时间！');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'strike');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '1');

  // 4.5) 待打卡状态不视为罢工：即使存在罢工态也显示「等待打卡…」(#FF9AA2) 且宠物不进入罢工动画
  assert.match(bundled.source, /\.pp-status-pill\[data-tone="checkin"\][\s\S]*?#FF9AA2/);
  const checkInPillState = structuredClone(strikePillState);
  checkInPillState.checkInQueue = [
    { id: 'gemini:5h:1001', poolId: 'gemini', barType: '5h', status: 'pending' },
  ];
  api.updateState(checkInPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '等待打卡…');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'checkin');
  assert.equal(api.getDiagnostics().petState, 'idle');

  // 4.6) 完成打卡后在发新消息前（5h 仍未激活且已校准）显示持续提示：那么继续吧！
  const afterCheckInStandbyState = structuredClone(overPillState);
  afterCheckInStandbyState.checkInQueue = [];
  afterCheckInStandbyState.quota.poolsById.gemini.fiveHour = {
    remainingPct: 100,
    resetMs: 0,
    unactivated: true,
  };
  api.updateState(afterCheckInStandbyState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '那么继续吧！');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'continue');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '1');

  // 4.7) 没有返回重置时间时显示无限提示：无、无限额度？
  const unlimitedPillState = structuredClone(overPillState);
  unlimitedPillState.quota.poolsById.gemini.fiveHour = {
    remainingPct: 80,
    resetMs: 0,
    unactivated: false,
  };
  api.updateState(unlimitedPillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '无、无限额度？');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'unlimited');
  assert.equal(statusPillEl.getAttribute('data-cjk-punct-end'), '1');

  // 5) 加班中优先于校准/配速态：正在加班！
  const overtimePillState = structuredClone(calPillState);
  overtimePillState.config.sleep.enabled = true;
  let otRes = { state: strikePillState.overtimeState };
  for (let i = 0; i < 4; i++) {
    otRes = win.__AGY_PAW_PACE_ENGINE__.registerStrikeClick({
      overtimeState: otRes.state,
      nowMs: Date.now() + i * 50,
      sleepConfig: overtimePillState.config.sleep,
      exemptMode: 'from_activation',
    });
  }
  overtimePillState.overtimeState = otRes.state;
  api.updateState(overtimePillState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.textContent, '正在加班！');
  assert.equal(statusPillEl.getAttribute('data-tone'), 'overtime');

  // 6) 状态显示三态模式：off 全部隐藏、compact 仅显示 checkin/strike/overtime/critical、兼容旧 showStatusPill=false
  const compactOvertimeState = structuredClone(overtimePillState);
  compactOvertimeState.config.statusPillMode = 'compact';
  api.updateState(compactOvertimeState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.getAttribute('data-tone'), 'overtime');

  const compactCriticalState = structuredClone(criticalPillState);
  compactCriticalState.config.statusPillMode = 'compact';
  api.updateState(compactCriticalState);
  assert.equal(statusPillEl.hidden, false);
  assert.equal(statusPillEl.getAttribute('data-tone'), 'critical');

  const compactWarnState = structuredClone(calPillState);
  compactWarnState.config.statusPillMode = 'compact';
  api.updateState(compactWarnState);
  assert.equal(statusPillEl.hidden, true, '简洁模式下非关键状态（如 warn）应隐藏');

  const compactSurplusState = structuredClone(surplusPillState);
  compactSurplusState.config.statusPillMode = 'compact';
  api.updateState(compactSurplusState);
  assert.equal(statusPillEl.hidden, true, '简洁模式下非关键状态（如 surplus）应隐藏');

  const offPillState = structuredClone(overtimePillState);
  offPillState.config.statusPillMode = 'off';
  api.updateState(offPillState);
  assert.equal(statusPillEl.hidden, true);

  const legacyHiddenPillState = structuredClone(overtimePillState);
  delete legacyHiddenPillState.config.statusPillMode;
  legacyHiddenPillState.config.showStatusPill = false;
  api.updateState(legacyHiddenPillState);
  assert.equal(statusPillEl.hidden, true);

  // 幂等重注清理旧实例，不重复挂载根节点；并顺便验证首次打开即离线重置且已校准时显示欢迎提示「你回来啦~」
  const welcomeInitialState = structuredClone(overPillState);
  welcomeInitialState.quota.poolsById.gemini.fiveHour = {
    remainingPct: 100,
    resetMs: 0,
    unactivated: true,
  };
  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    ...win.__AGY_PAW_PACE_BOOTSTRAP__,
    bundleHash: 'reinjecthash',
    initialState: welcomeInitialState,
  };
  vm.runInNewContext(bundled.source, win);
  assert.equal(api.getDiagnostics().destroyed, true);
  const roots = body.children.filter((c) => c.id === 'agy-paw-pace-root');
  assert.equal(roots.length, 1);
  const reinjectedPillEl = findByClass(roots[0], 'pp-status-pill')[0];
  assert.equal(reinjectedPillEl.hidden, false);
  assert.equal(reinjectedPillEl.textContent, '你回来啦~');
  assert.equal(reinjectedPillEl.getAttribute('data-tone'), 'welcome');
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

test('bundled client triggers extended interactive and status bubbles with pawConfetti 5s cooldown', async () => {
  const { win, body, findByClass } = createFakeDomEnvironment();
  const nowMs = Date.now();
  const futureSleepDate = new Date(nowMs + 5 * 60_000);
  const sleepStart = `${String(futureSleepDate.getHours()).padStart(2, '0')}:${String(futureSleepDate.getMinutes()).padStart(2, '0')}`;
  const sleepEndDate = new Date(nowMs + 65 * 60_000);
  const sleepEnd = `${String(sleepEndDate.getHours()).padStart(2, '0')}:${String(sleepEndDate.getMinutes()).padStart(2, '0')}`;

  const initialState = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      autoHideSec: 1,
      hoverExpandSec: 0.02,
      sleep: { enabled: false, start: sleepStart, end: sleepEnd },
      overtimeExemptMode: 'from_activation',
      barDirection: 'standard',
      fiveHourMode: 'smart',
      checkInEnabled: true,
      featureTipsSeen: 1,
      lowQuotaThresholdPct: 10,
      theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
      pet: { sizePx: 32, spritePath: '' },
      bubble: { autoCloseSec: 6 },
    },
    calibration: { pools: { gemini: { isCalibrated: false, persistedK: null, samples: [] } } },
    quota: {
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: { remainingPct: 60, resetMs: nowMs + 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 80, resetMs: nowMs + 5 * 86_400_000, disabled: false },
        },
        claude: {
          poolId: 'claude',
          label: 'Anthropic Claude',
          fiveHour: { remainingPct: 70, resetMs: nowMs + 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 90, resetMs: nowMs + 5 * 86_400_000, disabled: false },
        },
      },
    },
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [],
    lastError: null,
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: 'bubbleext01',
    rootId: 'agy-paw-pace-root',
    bindingName: '__agyPawPaceBridge',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState,
  };
  win.__agyPawPaceBridge = () => {};

  const bundled = bundleRendererSource();
  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;
  const rootEl = body.children.find((c) => c.id === 'agy-paw-pace-root');
  const petHit = findByClass(rootEl, 'pp-pet-hit')[0];
  const pawTickEl = findByClass(rootEl, 'pp-tick-virtual')[0];

  try {
    // 0) welcomeBack：首次开窗且锚点可见时自动弹出欢迎气泡（即便 5h 已激活）
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.ok(['你回来啦~', '我在等你呢！'].includes(api.getDiagnostics().bubbleText));

    // 1) pawConfetti：5s 内只触发一次，不被第二次连击覆盖
    pawTickEl.dispatchEvent({ type: 'click' });
    pawTickEl.dispatchEvent({ type: 'click' });
    const firstConfettiText = api.getDiagnostics().bubbleText;
    assert.ok(['猫爪大派送！', 'wiiii~~~~'].includes(firstConfettiText));
    api.showBubble('保持不被覆盖');
    pawTickEl.dispatchEvent({ type: 'click' });
    assert.equal(api.getDiagnostics().bubbleText, '保持不被覆盖');

    // 2) slingshotLaunch：左键向下拖拽蓄力并松开触发彩蛋气泡
    petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 250, clientY: 380, pointerId: 12 });
    petHit.dispatchEvent({ type: 'pointermove', clientX: 250, clientY: 420, pointerId: 12 });
    petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 250, clientY: 420, pointerId: 12 });
    assert.ok(
      [
        '怎、怎么发现猫猫有膝盖的？',
        '大部分猫猫都很会落地呢~',
        '我没有吃很多！',
        '极其猫会飞~',
        '…上天猫？',
      ].includes(api.getDiagnostics().bubbleText)
    );

    // 3) checkInDropMiss：待打卡态拖到半路松手
    const checkInState = structuredClone(initialState);
    checkInState.checkInQueue = [{ id: 'gemini:5h:miss', poolId: 'gemini', barType: '5h', status: 'pending' }];
    api.updateState(checkInState);
    petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 250, pointerId: 21 });
    petHit.dispatchEvent({ type: 'pointermove', clientX: 300, pointerId: 21 });
    petHit.dispatchEvent({ type: 'pointerup', clientX: 300, pointerId: 21 });
    assert.ok(['没打上卡喵…', '要从标记的位置开始跑呢——'].includes(api.getDiagnostics().bubbleText));
    api.updateState(initialState);

    // 4) poolSwitched：切换模型池触发气泡
    const claudeState = structuredClone(initialState);
    claudeState.activePoolId = 'claude';
    api.updateState(claudeState);
    assert.ok(
      ['全新的跑道…', '这里有 Anthropic Claude 可以跑呢！'].includes(api.getDiagnostics().bubbleText)
    );

    // 5) calibrationDone：从校准中变为已校准
    const calibratedState = structuredClone(claudeState);
    calibratedState.calibration.pools.claude = { isCalibrated: true, persistedK: 4.5, samples: [] };
    api.updateState(calibratedState);
    assert.ok(['一切都在计算之中~', '准确配速完成了喵！'].includes(api.getDiagnostics().bubbleText));

    // 6) criticalEnter 与 exhausted：首次跌入低额度与耗尽
    const critState = structuredClone(calibratedState);
    critState.quota.poolsById.claude.fiveHour.remainingPct = 8;
    api.updateState(critState);
    assert.ok(['要省着用了喵！', '猫猫的碗要空了喵！'].includes(api.getDiagnostics().bubbleText));

    const exhaustedState = structuredClone(critState);
    exhaustedState.quota.poolsById.claude.fiveHour.remainingPct = 0;
    api.updateState(exhaustedState);
    const exText = api.getDiagnostics().bubbleText;
    assert.ok(exText === '饿肚子可没法干活呢！' || /^要休息 .+ 才能跑呢…$/.test(exText));

    // 7) sleepApproaching：开启睡眠且 15 分钟内即将入睡
    const sleepSoonState = structuredClone(calibratedState);
    sleepSoonState.config.sleep.enabled = true;
    api.updateState(sleepSoonState);
    assert.ok(
      ['呼呼~', '今天快要结束了呢！', '又陪你到睡觉前呢~'].includes(api.getDiagnostics().bubbleText)
    );

    // 8) overtimeEnded：加班中跨过结束时间自然退出
    const otActiveState = structuredClone(calibratedState);
    otActiveState.overtimeState = {
      overtime: {
        active: true,
        cycleKey: 'cycle-end-1',
        sleepStartMs: nowMs - 3_600_000,
        sleepEndMs: nowMs + 60_000,
        exemptRange: { startMs: nowMs - 1_800_000, endMs: nowMs + 60_000 },
      },
      exemptHistory: [],
      strike: null,
    };
    api.updateState(otActiveState);
    const otEndedState = structuredClone(otActiveState);
    otEndedState.overtimeState.overtime.active = false;
    otEndedState.overtimeState.overtime.expiredAtMs = nowMs;
    api.updateState(otEndedState);
    assert.ok(
      ['下班啦~诶，是上班了？', '出现幻觉了…在工位看到了日出！'].includes(api.getDiagnostics().bubbleText)
    );

    // 9) daemonError：采集异常气泡
    const errState = structuredClone(calibratedState);
    errState.lastError = { message: 'rpc timeout' };
    api.updateState(errState);
    assert.equal(api.getDiagnostics().bubbleText, '采集异常，本喵什么都看不见呢…');

    // 10) petOverlap：展开且无活动气泡时重合触发气泡
    assert.equal(findByClass(rootEl, 'pp-bubble-shadow').length, 1);
    assert.equal(findByClass(rootEl, 'pp-bubble-tail').length, 1);
    assert.equal(findByClass(rootEl, 'pp-bubble-sparkle-tl').length, 1);
    assert.equal(findByClass(rootEl, 'pp-bubble-sparkle-br').length, 1);

    // 校验气泡投影色从当前配色方案三色中随机选取且防连续重复
    const bubbleEl = findByClass(rootEl, 'pp-bubble')[0];
    const schemeState = structuredClone(calibratedState);
    schemeState.config.theme.colorScheme = 'cat_eyes';
    api.updateState(schemeState);
    api.showBubble('投影色测试1');
    const firstShadow = bubbleEl.style['--pp-bubble-shadow-active'];
    api.showBubble('投影色测试2');
    const secondShadow = bubbleEl.style['--pp-bubble-shadow-active'];
    assert.ok(['#5E72E4', '#FF629F', '#FEDB3D'].includes(firstShadow));
    assert.ok(['#5E72E4', '#FF629F', '#FEDB3D'].includes(secondShadow));
    assert.notEqual(firstShadow, secondShadow);
    api.hideBubble();
    const overlapState = structuredClone(calibratedState);
    overlapState.quota.poolsById.claude.fiveHour.remainingPct = 2;
    api.setExpanded(true);
    api.updateState(overlapState);
    // 确保清除 criticalEnter 后再进入重合上升沿
    api.setExpanded(false);
    api.hideBubble();
    api.setExpanded(true);
    assert.equal(api.getDiagnostics().bubbleText, '要、要撞上了 > <');
  } finally {
    try { api.teardown(); } catch {}
  }
});

test('bundled client hides when occluded by maximized pane and tracks sidebar drag in real time', async () => {
  const { win, document, body } = createFakeDomEnvironment();
  const bundled = bundleRendererSource();
  const inputBox = document.querySelector('[data-testid="agent-input-box"]');

  // 包一层父容器用于验证祖先 ResizeObserver 监听
  const chatPane = document.createElement('DIV');
  chatPane.className = 'chat-pane';
  body.removeChild(inputBox);
  chatPane.appendChild(inputBox);
  body.appendChild(chatPane);

  const maximizedPane = document.createElement('DIV');
  maximizedPane.className = 'maximized-aux-pane';
  body.appendChild(maximizedPane);

  let occludedByMaximized = false;
  win.innerWidth = 1280;
  win.innerHeight = 800;
  win.getComputedStyle = () => ({
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    overflow: 'visible',
    overflowX: 'visible',
    overflowY: 'visible',
    pointerEvents: 'auto',
    borderRadius: '12px',
  });
  document.elementsFromPoint = () => (occludedByMaximized ? [maximizedPane, body] : [inputBox, chatPane, body]);

  const observedTargets = [];
  let resizeCallback = null;
  win.ResizeObserver = class FakeResizeObserver {
    constructor(cb) {
      resizeCallback = cb;
    }
    observe(target) {
      observedTargets.push(target);
    }
    disconnect() {
      observedTargets.length = 0;
    }
  };

  const nowMs = Date.now();
  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.5',
    bundleHash: bundled.bundleHash,
    initialState: {
      version: '0.1.5',
      activePoolId: 'gemini',
      config: {
        enabled: true,
        defaultBar: '5h',
        sleep: { enabled: false, start: '00:00', end: '08:00' },
        theme: { colorScheme: 'follow_theme', followHostTheme: false, opacity: 1 },
      },
      calibration: { pools: { gemini: { status: 'calibrated', k: 4, samples: [] } } },
      quota: {
        fetchedAtMs: nowMs,
        poolsById: {
          gemini: {
            poolId: 'gemini',
            fiveHour: { remainingPct: 75, resetMs: nowMs + 3_600_000, unactivated: false },
            weekly: { remainingPct: 80, resetMs: nowMs + 4 * 86_400_000 },
          },
        },
      },
      overtimeState: { overtime: null, exemptHistory: [], strike: null },
      checkInQueue: [],
    },
  };

  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;
  const rootEl = document.getElementById('agy-paw-pace-root');

  try {
    assert.equal(rootEl.style.display, 'block');
    assert.equal(rootEl.style.left, '100px');
    // 1) ResizeObserver 应同时监听输入框与其父容器祖先链
    assert.ok(observedTargets.includes(inputBox));
    assert.ok(observedTargets.includes(chatPane));

    // 2) 拖动右侧边栏（pointerdown 后未松开 pointerup），输入框 width 不变但 left 持续左移
    document.dispatchEvent({ type: 'pointerdown', button: 0, composedPath: () => [body] });
    inputBox._rect = { left: 60, top: 400, width: 520, height: 60 };
    document.dispatchEvent({ type: 'pointermove', buttons: 1, clientX: 700, clientY: 300 });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(rootEl.style.left, '60px', '拖动侧边栏尚未松开光标时跑道条应实时跟随');

    // 再通过祖先容器 ResizeObserver 触发位置变更
    inputBox._rect = { left: 32, top: 400, width: 520, height: 60 };
    if (resizeCallback) resizeCallback([]);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(rootEl.style.left, '32px', '祖先容器尺寸变化时跑道条应立即同步位置');
    document.dispatchEvent({ type: 'pointerup', button: 0 });

    // 3) Maximize Pane 遮挡输入框时，隐藏插件所有显示（含气泡）
    api.showBubble('测试气泡');
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    occludedByMaximized = true;
    if (resizeCallback) resizeCallback([]);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(rootEl.style.display, 'none', 'Maximize Pane 遮挡对话区时应隐藏跑道条');
    assert.equal(api.getDiagnostics().anchorFound, false);
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 4) 取消 Maximize 恢复对话区后，重新显示
    occludedByMaximized = false;
    if (resizeCallback) resizeCallback([]);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(rootEl.style.display, 'block', '恢复对话区后应重新显示跑道条');
    assert.equal(api.getDiagnostics().anchorFound, true);
  } finally {
    try { api.teardown(); } catch {}
  }
});

test('daemon handles turn_active_refresh soft-only with error suspension and bypasses 15s cache on turn_completed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-paw-pace-active-turn-'));
  const nowMs = Date.now();
  let rpcCalls = 0;
  let forceTrueCalls = 0;
  let shouldFail = false;

  try {
    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDir,
      enableCdp: false,
      enableHttp: false,
      lsClient: {
        isConfigured: () => true,
        async retrieveUserQuotaSummary({ forceRefresh } = {}) {
          rpcCalls += 1;
          if (forceRefresh) forceTrueCalls += 1;
          if (shouldFail) {
            return { ok: false, error: 'simulated ls failure' };
          }
          return {
            ok: true,
            data: {
              groups: [
                {
                  displayName: 'Google Gemini',
                  buckets: [
                    { bucketId: 'gemini-5h', window: '18000s', remainingFraction: 0.75, resetTime: new Date(nowMs + 3 * 3600e3).toISOString() },
                    { bucketId: 'gemini-week', window: '604800s', remainingFraction: 0.8, resetTime: new Date(nowMs + 5 * 86400e3).toISOString() },
                  ],
                },
              ],
            },
          };
        },
        async getUserStatus() {
          return { ok: false, error: 'fallback failed' };
        },
      },
    });

    daemon.store.init();

    // 1) 首次 turn_active_refresh 走软刷新
    daemon.handleBridgeMessage({ type: 'turn_active_refresh', targetId: 'win-1', payload: { turnId: 1 } });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(rpcCalls, 1);
    assert.equal(forceTrueCalls, 0);

    // 2) 15s 本地缓存窗口内重复/多窗口 turn_active_refresh 不应穿透打 LS
    daemon.handleBridgeMessage({ type: 'turn_active_refresh', targetId: 'win-2', payload: { turnId: 1 } });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(rpcCalls, 1);

    // 3) turn_completed 应跳过 15s 本地缓存立刻软刷新
    daemon.handleBridgeMessage({ type: 'turn_completed', targetId: 'win-1', payload: { turnId: 1 } });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(rpcCalls, 2);
    assert.equal(forceTrueCalls, 0);

    // 4) 模拟本轮长对话中采集出错 -> 报错后暂停同窗口同 turnId 的后续自动刷新
    // 先用新 daemon（无缓存）测试失败挂起保护
    const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-paw-pace-active-turn-err-'));
    try {
      let errRpcCalls = 0;
      let errShouldFail = true;
      const daemon2 = createPawPaceDaemon({
        pluginRoot: process.cwd(),
        dataDir: tmpDir2,
        enableCdp: false,
        enableHttp: false,
        lsClient: {
          isConfigured: () => true,
          async retrieveUserQuotaSummary() {
            errRpcCalls += 1;
            if (errShouldFail) return { ok: false, error: 'rpc timeout' };
            return {
              ok: true,
              data: {
                groups: [
                  {
                    displayName: 'Google Gemini',
                    buckets: [
                      { bucketId: 'gemini-5h', window: '18000s', remainingFraction: 0.7, resetTime: new Date(nowMs + 3 * 3600e3).toISOString() },
                    ],
                  },
                ],
              },
            };
          },
          async getUserStatus() {
            return { ok: false, error: 'fallback failed' };
          },
        },
      });
      daemon2.store.init();

      daemon2.handleBridgeMessage({ type: 'turn_active_refresh', targetId: 'win-1', payload: { turnId: 1 } });
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(errRpcCalls, 1);

      // 同一 turnId 再次触发应被挂起拦截，不再调用 LS
      daemon2.handleBridgeMessage({ type: 'turn_active_refresh', targetId: 'win-1', payload: { turnId: 1 } });
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(errRpcCalls, 1);

      // 新一轮 turnId=2 解除挂起并恢复正常软刷新
      errShouldFail = false;
      daemon2.handleBridgeMessage({ type: 'turn_active_refresh', targetId: 'win-1', payload: { turnId: 2 } });
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(errRpcCalls, 2);
    } finally {
      fs.rmSync(tmpDir2, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('bundled client runs active-turn soft refresh periodically and suspends on error or stop button removal', async () => {
  const { win, document } = createFakeDomEnvironment();
  const bundled = bundleRendererSource();
  const inputBox = document.querySelector('[data-testid="agent-input-box"]');
  const bridgeEvents = [];
  let hasStopBtn = false;
  let mutationCb = null;

  inputBox.querySelector = (sel) => {
    if (String(sel).includes('Stop') && hasStopBtn) {
      return { tagName: 'BUTTON' };
    }
    return null;
  };

  win.MutationObserver = class {
    constructor(cb) {
      mutationCb = cb;
    }
    observe() {}
    disconnect() {}
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.2.1',
    bundleHash: 'activeturn01',
    rootId: 'agy-paw-pace-root',
    bindingName: '__agyPawPaceBridge',
    selectors: ['[data-testid="agent-input-box"]'],
    activeTurnRefreshIntervalMs: 45,
    initialState: {
      activePoolId: 'gemini',
      config: {
        enabled: true,
        defaultBar: '5h',
        autoHideSec: 1,
        hoverExpandSec: 0.05,
        sleep: { enabled: false, start: '00:00', end: '08:00' },
        powerSaveMode: false,
        theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
        pet: { sizePx: 32, spritePath: '' },
        bubble: { autoCloseSec: 5 },
      },
      quota: {
        poolsById: {
          gemini: {
            poolId: 'gemini',
            label: 'Google Gemini',
            fiveHour: { remainingPct: 80, resetMs: Date.now() + 3_600_000, unactivated: false, disabled: false },
            weekly: { remainingPct: 90, resetMs: Date.now() + 5 * 86_400_000, disabled: false },
          },
        },
      },
      overtimeState: { overtime: null, exemptHistory: [], strike: null },
      checkInQueue: [],
      lastError: '',
    },
  };

  win.__agyPawPaceBridge = (raw) => {
    try {
      bridgeEvents.push(JSON.parse(raw));
    } catch {}
  };

  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;

  try {
    // 1) 闲置时（无 Stop 按钮）不会发送 turn_active_refresh
    await new Promise((r) => setTimeout(r, 320));
    assert.equal(bridgeEvents.filter((e) => e.type === 'turn_active_refresh').length, 0);

    // 2) Stop 按钮出现 -> 防抖 250ms 后启动定时软刷新
    hasStopBtn = true;
    if (mutationCb) mutationCb([]);
    await new Promise((r) => setTimeout(r, 380));
    const activeEvents1 = bridgeEvents.filter((e) => e.type === 'turn_active_refresh');
    assert.ok(activeEvents1.length >= 1, '长对话进行中应周期触发 turn_active_refresh');
    assert.equal(activeEvents1[0].payload.turnId, 1);

    // 3) 收到 lastError 后立即暂停本轮自动刷新
    const errState = structuredClone(win.__AGY_PAW_PACE_BOOTSTRAP__.initialState);
    errState.lastError = 'rpc timeout';
    api.updateState(errState);
    const countAfterErr = bridgeEvents.filter((e) => e.type === 'turn_active_refresh').length;
    await new Promise((r) => setTimeout(r, 140));
    assert.equal(
      bridgeEvents.filter((e) => e.type === 'turn_active_refresh').length,
      countAfterErr,
      '报错后本轮不应继续发送 turn_active_refresh'
    );

    // 4) Stop 按钮消失 -> 触发 turn_completed（携带 turnId: 1）
    hasStopBtn = false;
    if (mutationCb) mutationCb([]);
    await new Promise((r) => setTimeout(r, 750));
    const completedEvents = bridgeEvents.filter((e) => e.type === 'turn_completed');
    assert.equal(completedEvents.length, 1);
    assert.equal(completedEvents[0].payload.turnId, 1);

    // 5) 恢复正常状态并开启新一轮对话 -> 恢复定时软刷新且 turnId 递增为 2
    api.updateState(win.__AGY_PAW_PACE_BOOTSTRAP__.initialState);
    hasStopBtn = true;
    if (mutationCb) mutationCb([]);
    await new Promise((r) => setTimeout(r, 380));
    const activeEvents2 = bridgeEvents.filter((e) => e.type === 'turn_active_refresh' && e.payload.turnId === 2);
    assert.ok(activeEvents2.length >= 1, '新一轮对话应恢复 turn_active_refresh 并递增 turnId');
  } finally {
    try { api.teardown(); } catch {}
  }
});

test('pet single-click bubble follows 4-stage sequence (quota -> interactive -> emote -> hide) and resets on auto-close', async () => {
  const { win, document, body, findByClass } = createFakeDomEnvironment();
  const nowMs = Date.now();
  const initialState = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      autoHideSec: 1,
      hoverExpandSec: 1,
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      overtimeExemptMode: 'from_activation',
      barDirection: 'standard',
      fiveHourMode: 'smart',
      checkInEnabled: true,
      featureTipsSeen: 1,
      lowQuotaThresholdPct: 10,
      theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
      pet: { sizePx: 32, spritePath: '' },
      bubble: { autoCloseSec: 0.4 },
    },
    calibration: { pools: { gemini: { isCalibrated: true, persistedK: 4.5, samples: [] } } },
    quota: {
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: { remainingPct: 62.5, resetMs: nowMs + 2 * 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 84.2, resetMs: nowMs + 5 * 86_400_000, disabled: false },
        },
      },
    },
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [],
    lastError: null,
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: 'clickseq01',
    rootId: 'agy-paw-pace-root',
    bindingName: '__agyPawPaceBridge',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState,
  };
  win.__agyPawPaceBridge = () => {};

  const bundled = bundleRendererSource();
  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;
  const rootEl = body.children.find((c) => c.id === 'agy-paw-pace-root');
  const petHit = findByClass(rootEl, 'pp-pet-hit')[0];
  const emotes = new Set([
    '><',
    '~',
    'ฅ',
    '❤',
    '> ·',
    '✧',
    '-▽-',
    'ฅ^•ﻌ•^ฅ',
    'ฅ(• ˕ •マ',
    'ฅ^-﹃-^ฅ',
    "⌯'ㅅ'⌯",
    '^•ㅁ•^ ੭',
    '^⑉･-･⑉^ ੭',
    '^. ֑ .^ ੭',
    '^⌯𖥦⌯^ ੭',
    '|˄·͈༝·͈˄₎.｡oO',
    '^•ㅅ•^ ੭',
    '^›⩊‹^ ੭',
  ]);

  const singleClick = async () => {
    petHit.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 260));
  };

  try {
    api.hideBubble();

    // 1) 第 1 次点击（5h 条）-> 剩余 5h 额度，且 {rem_5h} 按状态着余量/超额色并加粗
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵');
    const quotaSpan5h = findByClass(rootEl, 'pp-bubble-quota')[0];
    assert.ok(quotaSpan5h, '应存在加粗着色的额度高亮节点');
    assert.equal(quotaSpan5h.textContent, '62.5%');
    assert.equal(quotaSpan5h.getAttribute('data-quota-var'), 'rem_5h');
    assert.equal(quotaSpan5h.getAttribute('data-quota-tone'), 'surplus');

    // 2) 第 2 次点击 -> 常规点击交互台词（非额度提示且非表情）
    await singleClick();
    const secondText = api.getDiagnostics().bubbleText;
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.notEqual(secondText, '5h 额度还剩 62.5% 喵');
    assert.equal(emotes.has(secondText), false);

    // 3) 第 3 次点击 -> 随机表情气泡
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(emotes.has(api.getDiagnostics().bubbleText), true);

    // 4) 第 4 次点击 -> 播放消失动画关闭气泡
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 5) 切到 7d 条，中途不点击等待按 autoCloseSec 自动消失，再点击应重新从第 1 次开始
    api.switchBar('weekly');
    api.hideBubble();
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleText, '7d 额度还剩 84.2% 喵');

    // 等待超过 0.4s 自动消失
    await new Promise((r) => setTimeout(r, 480));
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 再次点击应重新计数，回到第 1 步（7d 剩余额度），不会跳到第 2 步
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(api.getDiagnostics().bubbleText, '7d 额度还剩 84.2% 喵');
    const quotaSpanWk = findByClass(rootEl, 'pp-bubble-quota')[0];
    assert.ok(quotaSpanWk);
    assert.equal(quotaSpanWk.textContent, '84.2%');
    assert.equal(quotaSpanWk.getAttribute('data-quota-var'), 'rem_wk');
    assert.equal(quotaSpanWk.getAttribute('data-quota-tone'), 'surplus');

    // 验证超额状态下 {rem_wk} 渲染为 overspend 色
    const overspendWkState = structuredClone(initialState);
    overspendWkState.quota.poolsById.gemini.weekly.remainingPct = 20;
    api.updateState(overspendWkState);
    api.hideBubble();
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleText, '7d 额度还剩 20.0% 喵');
    const quotaSpanWkOver = findByClass(rootEl, 'pp-bubble-quota')[0];
    assert.equal(quotaSpanWkOver.getAttribute('data-quota-tone'), 'overspend');
    api.updateState(initialState);

    // 6) 点击外部与窗口失焦时：4 阶段气泡保持存在且计数不归零
    const longState = structuredClone(initialState);
    longState.config.bubble.autoCloseSec = 5;
    api.updateState(longState);
    api.switchBar('5h');
    api.hideBubble();

    await singleClick();
    assert.equal(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵');
    document.dispatchEvent({ type: 'pointerdown', composedPath: () => [body] });
    win.dispatchEvent({ type: 'blur' });
    assert.equal(api.getDiagnostics().bubbleOpen, true, '点击外部与失焦不应关闭 4 阶段气泡');
    assert.equal(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵');

    // 7) 4 阶段气泡进行中，其他被动提醒进入排队，不打断本轮；结束后再依次弹出
    const errState = structuredClone(longState);
    errState.lastError = { message: 'queued error' };
    api.updateState(errState);
    assert.equal(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵', '被动提醒应排队，不打断 4 阶段气泡');

    // 继续完成第 2、3、4 次点击
    await singleClick();
    assert.notEqual(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵');
    assert.equal(emotes.has(api.getDiagnostics().bubbleText), false);
    await singleClick();
    assert.equal(emotes.has(api.getDiagnostics().bubbleText), true);
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 约 220ms 后排队的提醒气泡应弹出
    await new Promise((r) => setTimeout(r, 280));
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(api.getDiagnostics().bubbleText, '采集异常，本喵什么都看不见呢…');

    // 8) 主动交互气泡（如主动切换跑道 / 弹射彩蛋）覆盖 4 阶段气泡并将计数归零
    api.updateState(longState);
    api.hideBubble();
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleText, '5h 额度还剩 62.5% 喵');
    api.switchBar('weekly');
    assert.ok(['还能吃…还能做这么多呢！', '唔…新的跑道？'].includes(api.getDiagnostics().bubbleText));
    // 覆盖后计数应已归零，下一次单击从第 1 步（7d 额度）重新开始
    await singleClick();
    assert.equal(api.getDiagnostics().bubbleText, '7d 额度还剩 84.2% 喵');
  } finally {
    try { api.teardown(); } catch {}
  }
});

test('feature tips bubble supports first-time intro persistence, right-click trigger/close, and left-click full 14-step tour', async () => {
  const { win, document, body, findByClass } = createFakeDomEnvironment();
  const nowMs = Date.now();
  const bridgeEvents = [];
  const firstRunState = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      autoHideSec: 1,
      hoverExpandSec: 0.05,
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      overtimeExemptMode: 'from_activation',
      barDirection: 'standard',
      fiveHourMode: 'smart',
      checkInEnabled: true,
      lowQuotaThresholdPct: 10,
      theme: { followHostTheme: true, accentColor: '#4F8BFF', opacity: 0.88 },
      pet: { sizePx: 32, spritePath: '' },
      bubble: { autoCloseSec: 6 },
    },
    calibration: { pools: { gemini: { isCalibrated: true, persistedK: 2, samples: [] } } },
    quota: {
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: { remainingPct: 62.5, resetMs: nowMs + 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 84.2, resetMs: nowMs + 5 * 86_400_000, disabled: false },
        },
      },
    },
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [],
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.2.1',
    bundleHash: 'featuretips01',
    initialState: firstRunState,
  };
  win.__agyPawPaceBridge = (raw) => {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      bridgeEvents.push(parsed);
    } catch {}
  };

  const bundled = bundleRendererSource();
  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;

  try {
    // 1) 未记录 featureTipsSeen 时，在所有气泡之前先弹出教学提示，并持久化记录
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(
      api.getDiagnostics().bubbleText,
      '📖 这里有功能提示教学可以查看喔！右键点击猫猫或跑道即可开启~'
    );
    const seenEvents = bridgeEvents.filter((e) => e.type === 'feature_tips_seen');
    assert.equal(seenEvents.length, 1);
    assert.equal(seenEvents[0].payload.value, 1);

    const rootEl = body.children.find((c) => c.id === 'agy-paw-pace-root');
    const petHit = findByClass(rootEl, 'pp-pet-hit')[0];
    const bubbleEl = findByClass(rootEl, 'pp-bubble')[0];
    const panelEl = findByClass(rootEl, 'pp-panel')[0];

    // 1.5) 首次自动弹出的引导提示气泡存在期间，主动交互气泡直接忽略不入队，被动提醒保持排队
    const introQueuedCount = api.getDiagnostics().pausedBubbleCount;
    const introPawTickEl = findByClass(rootEl, 'pp-paw-tick')[0];
    if (introPawTickEl) {
      introPawTickEl.dispatchEvent({ type: 'click' });
      introPawTickEl.dispatchEvent({ type: 'click' });
    }
    petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 91 });
    petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 355, pointerId: 91 });
    petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 355, pointerId: 91 });
    assert.equal(
      api.getDiagnostics().bubbleText,
      '📖 这里有功能提示教学可以查看喔！右键点击猫猫或跑道即可开启~',
      '首次引导提示气泡不应被主动交互/彩蛋气泡打断'
    );
    assert.equal(
      api.getDiagnostics().pausedBubbleCount,
      introQueuedCount,
      '首次引导提示期间触发的主动气泡应直接忽略，不得进入排队'
    );

    // 2) 右键触发功能提示气泡（第 1 句确认提示）
    petHit.dispatchEvent({ type: 'contextmenu' });
    assert.equal(api.getDiagnostics().featureTipsActive, true);
    assert.equal(api.getDiagnostics().featureTipsIndex, 0);
    assert.equal(
      api.getDiagnostics().bubbleText,
      '📖 要查看功能提示吗？左键点击继续查看，再次右键关闭提示~'
    );

    const expectedTips = [
      '1/13: 🖱️ 光标悬浮在这里，可以展开跑道详情喔~',
      '2/13: 🖱️ 双击跑道或桌宠猫猫，切换 5h 额度跑道和周额度跑道~',
      '3/13: 🔋 整个上沿都是跑道！Paw Pace 使用分段进度条，有实心颜色的部分就是当前剩余的额度！',
      '4/13: 🐾 猫爪是配速标记，控制消耗在配速标记附近，就可以在重置前刚好用完全部的额度呢~',
      '5/13: 🐾 如果猫猫超过了配速标记，这段进度条就会显示成虚线，说明当前的消耗有些快，可能会在重置前用完喔~',
      '6/13: ⚙️ 在整个窗口的右上角插件中，可以在侧边栏打开 Paw Pce 设置，填写您的工作习惯，设定睡觉时间和绝好调时间，来让配速更加精准~',
      '7/13: ⚙️ 设置中还可以调整外观配色、提醒或者自定义桌宠和标记形象~有新衣服给猫猫吗❤',
      '8/13: 🛏️ 如果设定了睡眠时间，猫猫会在这段时间罢工，进度条也不会再刷新！连续点击叫醒猫猫来继续工作，这段时间也会从睡眠中排除，以重新计算配速~',
      '9/13: ⏰ 工作中超过了重置时间，猫猫需要打卡才能继续工作！把猫猫拖动到猫爪标记上打卡，来开启新一轮窗口的工作吧~',
      '10/13: ⏳ 下沿是时间跑道，其实没有什么在跑啦~操作和上沿的跑道一样，也是悬浮和双击，请试试看~',
      '11/13: 对了，请不要随便拖拽猫猫…会发生可怕~~~~的事！请专心工作啦~',
      '12/13: 好~~~~长的提示就结束啦，忘记的话请随时右键查看喔~',
      '13/13: 喵^›⩊‹^ ੭',
    ];

    // 3) 连续左键播放提示 1..13（混合点击猫猫、气泡和跑道面板）
    for (let i = 0; i < expectedTips.length; i++) {
      const target = i % 3 === 0 ? petHit : i % 3 === 1 ? bubbleEl : panelEl;
      target.dispatchEvent({ type: 'click' });
      assert.equal(api.getDiagnostics().featureTipsActive, true);
      assert.equal(api.getDiagnostics().featureTipsIndex, i + 1);
      assert.equal(api.getDiagnostics().bubbleText, expectedTips[i]);
    }

    // 4) 播放完最后一条后再次左键点击，结束并关闭功能提示气泡
    petHit.dispatchEvent({ type: 'click' });
    assert.equal(api.getDiagnostics().featureTipsActive, false);
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 5) 再次右键打开后，模拟菜单透明遮罩 + aria-hidden 不打断教学与渲染，中途随时右键关闭功能提示
    panelEl.dispatchEvent({ type: 'contextmenu' });
    assert.equal(api.getDiagnostics().featureTipsActive, true);
    assert.equal(api.getDiagnostics().featureTipsIndex, 0);
    petHit.dispatchEvent({ type: 'click' });
    assert.equal(api.getDiagnostics().featureTipsIndex, 1);

    const inputBox = document.querySelector('[data-testid="agent-input-box"]');
    const menuBackdrop = {
      tagName: 'DIV',
      contains: () => false,
    };
    const origElementsFromPoint = document.elementsFromPoint;
    const origGetComputedStyle = win.getComputedStyle;
    if (inputBox) {
      inputBox.setAttribute('aria-hidden', 'true');
      inputBox.setAttribute('inert', '');
      document.elementsFromPoint = () => [menuBackdrop, inputBox];
      win.getComputedStyle = (el) => {
        if (el === menuBackdrop) {
          return {
            display: 'block',
            visibility: 'visible',
            opacity: '1',
            pointerEvents: 'auto',
            backgroundColor: 'rgba(0, 0, 0, 0)',
            backgroundImage: 'none',
            backdropFilter: 'none',
          };
        }
        return origGetComputedStyle ? origGetComputedStyle(el) : { display: 'block', visibility: 'visible', opacity: '1' };
      };
      api.syncAnchorGeometry?.();
      document.dispatchEvent({ type: 'pointerdown', button: 0, composedPath: () => [menuBackdrop] });
      assert.equal(rootEl.style.display, 'block', '菜单透明遮罩与 aria-hidden 不应隐藏插件');
      assert.equal(api.getDiagnostics().featureTipsActive, true, '菜单透明遮罩不应打断功能提示教学');
      inputBox.setAttribute('aria-hidden', '');
      document.elementsFromPoint = origElementsFromPoint;
      win.getComputedStyle = origGetComputedStyle;
    }

    // 5.5) 教学中触发主动交互气泡（如长按刷新/猫爪礼花）应直接忽略不排队；被动提醒气泡才进入排队
    const beforePassiveCount = api.getDiagnostics().pausedBubbleCount;
    const pawTickEl = findByClass(rootEl, 'pp-paw-tick')[0];
    if (pawTickEl) {
      pawTickEl.dispatchEvent({ type: 'click' });
      pawTickEl.dispatchEvent({ type: 'click' });
    }
    assert.equal(api.getDiagnostics().pausedBubbleCount, beforePassiveCount, '主动交互气泡在教学中应忽略，不进入排队');
    const errInTips = structuredClone(firstRunState);
    errInTips.config.featureTipsSeen = 1;
    errInTips.lastError = { message: 'passive tip alert' };
    api.updateState(errInTips);
    assert.equal(api.getDiagnostics().pausedBubbleCount, beforePassiveCount + 1, '被动提醒气泡在教学中应进入排队');

    bubbleEl.dispatchEvent({ type: 'contextmenu' });
    assert.equal(api.getDiagnostics().featureTipsActive, false);
    assert.equal(api.getDiagnostics().bubbleOpen, false);
    await new Promise((r) => setTimeout(r, 180));
    assert.equal(api.getDiagnostics().bubbleOpen, true, '教学结束后排队的被动提醒气泡应弹出');
    assert.ok(
      ['你回来啦~', '我在等你呢！', '采集异常，本喵什么都看不见呢…'].includes(api.getDiagnostics().bubbleText)
    );
  } finally {
    try { api.teardown(); } catch {}
  }

  // 6) daemon handleBridgeMessage 持久化 feature_tips_seen 到 config.json
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-tips-'));
  try {
    const daemon = createPawPaceDaemon({
      pluginRoot: process.cwd(),
      dataDir: tmpDataDir,
      enableCdp: false,
      enableHttp: false,
    });
    const storeBefore = createDataStore({ dataDir: tmpDataDir });
    storeBefore.init();
    assert.equal(storeBefore.getConfig().featureTipsSeen, 0);
    daemon.handleBridgeMessage({ type: 'feature_tips_seen', payload: { value: 1 } });
    const storeAfter = createDataStore({ dataDir: tmpDataDir });
    storeAfter.init();
    assert.equal(storeAfter.getConfig().featureTipsSeen, 1);
  } finally {
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});

test('feature tips intro and active tour steps stay open, while right-click prompt auto-closes after 10s', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { win, body, findByClass } = createFakeDomEnvironment();
  const nowMs = Date.now();
  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.2.1',
    bundleHash: 'featuretipstimer02',
    initialState: {
      activePoolId: 'gemini',
      config: {
        enabled: true,
        defaultBar: '5h',
        featureTipsSeen: 0,
        bubble: { autoCloseSec: 3 },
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
    },
  };
  win.__agyPawPaceBridge = () => {};

  const bundled = bundleRendererSource();
  vm.runInNewContext(bundled.source, win);
  const api = win.__AGY_PAW_PACE__;

  try {
    const rootEl = body.children.find((c) => c.id === 'agy-paw-pace-root');
    const petHit = findByClass(rootEl, 'pp-pet-hit')[0];
    const bubbleEl = findByClass(rootEl, 'pp-bubble')[0];

    // 1) 首次安装引导气泡不自动关闭（20s 后仍开启），左键点击气泡可关闭
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    t.mock.timers.tick(20000);
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    bubbleEl.dispatchEvent({ type: 'click' });
    assert.equal(api.getDiagnostics().bubbleOpen, false);

    // 2) 右键触发第 0 句确认提示：5s 不关闭，悬停离开后 10s 无操作自动关闭
    petHit.dispatchEvent({ type: 'contextmenu' });
    assert.equal(api.getDiagnostics().featureTipsActive, true);
    assert.equal(api.getDiagnostics().featureTipsIndex, 0);
    t.mock.timers.tick(5000);
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    bubbleEl.dispatchEvent({ type: 'pointerenter' });
    t.mock.timers.tick(12000);
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    bubbleEl.dispatchEvent({ type: 'pointerleave' });
    t.mock.timers.tick(9500);
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    t.mock.timers.tick(600);
    assert.equal(api.getDiagnostics().bubbleOpen, false);
    assert.equal(api.getDiagnostics().featureTipsActive, false);

    // 3) 再次右键后左键进入教学进行中（index >= 1）：不自动关闭（20s 后仍开启）
    petHit.dispatchEvent({ type: 'contextmenu' });
    petHit.dispatchEvent({ type: 'click' });
    assert.equal(api.getDiagnostics().featureTipsActive, true);
    assert.equal(api.getDiagnostics().featureTipsIndex, 1);
    t.mock.timers.tick(20000);
    assert.equal(api.getDiagnostics().bubbleOpen, true);
    assert.equal(api.getDiagnostics().featureTipsActive, true);
  } finally {
    try { api.teardown(); } catch {}
  }
});
