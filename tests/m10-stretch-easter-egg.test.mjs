import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';
import { DEFAULT_CONFIG } from '../src/shared/constants.mjs';

const STRETCH_LINES = [
  '…喵？',
  '怎、怎么变长喵！',
  '猫猫还在成长期，是会长高的 ><',
];

function createMockCanvasContext() {
  const ops = [];
  const ctx = {
    fillStyle: '#000000',
    imageSmoothingEnabled: true,
    clearRect(x, y, w, h) {
      ops.push({ op: 'clearRect', x, y, w, h });
    },
    save() {
      ops.push({ op: 'save' });
    },
    restore() {
      ops.push({ op: 'restore' });
    },
    translate(x, y) {
      ops.push({ op: 'translate', x, y });
    },
    scale(sx, sy) {
      ops.push({ op: 'scale', sx, sy });
    },
    fillRect(x, y, w, h) {
      ops.push({ op: 'fillRect', x, y, w, h, c: this.fillStyle });
    },
    drawImage(...args) {
      ops.push({ op: 'drawImage', args });
    },
  };
  return { ctx, ops };
}

class FakeElement {
  constructor(tagName) {
    this.tagName = String(tagName || 'div').toUpperCase();
    this.id = '';
    this.className = '';
    this.textContent = '';
    this.innerHTML = '';
    this.value = '';
    this.type = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.width = 0;
    this.height = 0;
    this.offsetWidth = 420;
    this.offsetHeight = 80;
    this.style = {
      setProperty(k, v) {
        this[k] = String(v);
      },
      getPropertyValue(k) {
        return this[k] || '';
      },
    };
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this._rect = { left: 100, top: 400, width: 420, height: 80, right: 520, bottom: 480 };
  }

  get parentElement() {
    return this.parentNode;
  }

  get isConnected() {
    return Boolean(this.parentNode);
  }

  appendChild(child) {
    if (!child) return child;
    if (child.parentNode && child.parentNode !== this) {
      const idx = child.parentNode.children.indexOf(child);
      if (idx >= 0) child.parentNode.children.splice(idx, 1);
    }
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx >= 0) this.children.splice(idx, 1);
    if (child) child.parentNode = null;
    return child;
  }

  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }

  setAttribute(k, v) {
    this.attrs.set(String(k), String(v));
  }

  getAttribute(k) {
    return this.attrs.has(String(k)) ? this.attrs.get(String(k)) : null;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }

  removeEventListener(type, fn) {
    if (this.listeners.has(type)) this.listeners.get(type).delete(fn);
  }

  dispatchEvent(evt) {
    const event = evt && typeof evt === 'object' ? { target: this, preventDefault() {}, stopPropagation() {}, ...evt } : { type: String(evt), target: this };
    const set = this.listeners.get(event.type);
    if (set) {
      for (const fn of [...set]) fn(event);
    }
    return true;
  }

  contains(other) {
    if (other === this) return true;
    for (const c of this.children) {
      if (c.contains && c.contains(other)) return true;
    }
    return false;
  }

  getBoundingClientRect() {
    return { ...this._rect };
  }

  getContext() {
    return createMockCanvasContext().ctx;
  }

  querySelector(sel) {
    const s = String(sel || '').trim();
    if (s.startsWith('.')) {
      const cls = s.slice(1);
      return findByClass(this, cls)[0] || null;
    }
    return null;
  }

  querySelectorAll(sel) {
    const s = String(sel || '').trim();
    if (s.startsWith('.')) {
      return findByClass(this, s.slice(1));
    }
    return [];
  }

  attachShadow() {
    if (!this.shadowRoot) {
      this.shadowRoot = new FakeElement('shadow-root');
    }
    return this.shadowRoot;
  }
}

function findByClass(root, cls, out = []) {
  if (!root) return out;
  if (typeof root.className === 'string' && root.className.split(/\s+/).includes(cls)) {
    out.push(root);
  }
  for (const child of root.children || []) findByClass(child, cls, out);
  if (root.shadowRoot) findByClass(root.shadowRoot, cls, out);
  return out;
}

function findByAttr(root, key, val, out = []) {
  if (!root) return out;
  if (root.getAttribute && root.getAttribute(key) === val) out.push(root);
  for (const child of root.children || []) findByAttr(child, key, val, out);
  if (root.shadowRoot) findByAttr(root.shadowRoot, key, val, out);
  return out;
}

function createFakeDom() {
  const html = new FakeElement('html');
  const head = new FakeElement('head');
  const body = new FakeElement('body');
  html.appendChild(head);
  html.appendChild(body);

  const textarea = new FakeElement('textarea');
  textarea.setAttribute('placeholder', 'Ask anything');
  textarea._rect = { left: 100, top: 400, width: 420, height: 80, right: 520, bottom: 480 };
  body.appendChild(textarea);

  const docListeners = new Map();
  const winListeners = new Map();

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    activeElement: null,
    createElement(tag) {
      return new FakeElement(tag);
    },
    createElementNS(_ns, tag) {
      return new FakeElement(tag);
    },
    getElementById(id) {
      const walk = (n) => {
        if (!n) return null;
        if (n.id === id) return n;
        for (const c of n.children || []) {
          const hit = walk(c);
          if (hit) return hit;
        }
        return null;
      };
      return walk(html);
    },
    querySelectorAll(sel) {
      if (String(sel).includes('textarea') || String(sel).includes('agent-input-box')) return [textarea];
      return [];
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (docListeners.has(type)) docListeners.get(type).delete(fn);
    },
    dispatchEvent(evt) {
      const set = docListeners.get(evt.type);
      if (set) for (const fn of [...set]) fn(evt);
    },
  };

  const win = {
    document: doc,
    innerWidth: 1200,
    innerHeight: 800,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({
      backgroundColor: 'rgb(20, 22, 30)',
      color: 'rgb(240, 240, 248)',
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      getPropertyValue: () => '',
    }),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (winListeners.has(type)) winListeners.get(type).delete(fn);
    },
    dispatchEvent(evt) {
      const set = winListeners.get(evt.type);
      if (set) for (const fn of [...set]) fn(evt);
    },
    requestAnimationFrame(fn) {
      return setTimeout(() => fn(Date.now()), 16);
    },
    cancelAnimationFrame(id) {
      clearTimeout(id);
    },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    JSON,
    console,
  };
  win.window = win;
  win.globalThis = win;
  return { win, doc };
}

test('pet-sprite 3-slice stretch keeps head and feet intact for built-in kitty and custom sprite sheets', async () => {
  const code = fs.readFileSync(path.resolve('renderer', 'pet-sprite.js'), 'utf8');
  class MockImage {
    set src(val) {
      this._src = val;
      this.width = 128; // 4 cols * 32px
      this.height = 224; // 7 rows * 32px
      queueMicrotask(() => {
        if (typeof this.onload === 'function') this.onload();
      });
    }
  }
  const sandbox = { globalThis: { Image: MockImage } };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(code, sandbox);

  const spriteMod = sandbox.globalThis.__AGY_PAW_PACE_MODS__.petSprite;
  assert.equal(spriteMod.computeStretchHeightPx(32, 1), 32);
  assert.equal(spriteMod.computeStretchHeightPx(32, 2.5), 80);
  assert.equal(spriteMod.computeStretchHeightPx(32, 5), 96, '应封顶在 3 倍高度');

  // 1) 内置像素猫娘：拉长 2.5x（32 -> 80px），头部(y<17)与脚部(y>=28)均保持 1px 高度，仅中段身体被拉长
  const builtinRenderer = spriteMod.createSpriteRenderer({});
  const stretchCtx = createMockCanvasContext();
  builtinRenderer.renderFrame(stretchCtx.ctx, {
    state: 'idle',
    frameIndex: 0,
    sizePx: 32,
    facing: 'left',
    stretchScale: 2.5,
  });

  const clearOp = stretchCtx.ops.find((o) => o.op === 'clearRect');
  assert.deepEqual(clearOp, { op: 'clearRect', x: 0, y: 0, w: 32, h: 80 });

  const rects = stretchCtx.ops.filter((o) => o.op === 'fillRect');
  const headRects = rects.filter((r) => r.y < 17);
  const bodyRects = rects.filter((r) => r.y >= 17 && r.y < 76);
  const footRects = rects.filter((r) => r.y >= 76);

  assert.ok(headRects.length > 0 && headRects.every((r) => r.h === 1), '头部像素应严格保持 1:1 不拉伸');
  assert.ok(bodyRects.length > 0 && bodyRects.some((r) => r.h > 1), '身体中段像素应被纵向拉长');
  assert.ok(footRects.length > 0 && footRects.every((r) => r.h === 1), '脚部像素应严格保持 1:1 踩稳底部');

  // 2) 自定义精灵图：按 stretchBand 切为头/身/脚 3 次 drawImage，总高严格等于 targetH
  const customRenderer = spriteMod.createSpriteRenderer({ customSpriteUrl: 'http://127.0.0.1/custom.png' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(customRenderer.isUsingCustomSprite(), true);

  const customCtx = createMockCanvasContext();
  customRenderer.renderFrame(customCtx.ctx, {
    state: 'idle',
    frameIndex: 0,
    sizePx: 32,
    facing: 'left',
    stretchScale: 2,
    stretchBand: { top: 0.4, bottom: 0.85 },
  });

  const drawOps = customCtx.ops.filter((o) => o.op === 'drawImage');
  assert.equal(drawOps.length, 3, '自定义精灵图拉伸应拆为头/身/脚三段 drawImage');
  const totalDstH = drawOps.reduce((sum, o) => sum + o.args[8], 0);
  assert.equal(totalDstH, 64, '三段绘制高度之和应严格等于 2x 高度 64px');
  assert.ok(drawOps[1].args[8] > drawOps[0].args[8], '中段身体应承担全部拉长量');
});

test('bundled client supports upward stretch up to 3x, overshooting cursor, rebound, 10s bubble cooldown, and pausing/resuming other bubbles', async () => {
  const { win, doc } = createFakeDom();
  const bundled = bundleRendererSource({ version: '0.2.1' });
  win.__agyPawPaceBridge = () => {};
  vm.runInNewContext(bundled.source, win);

  const api = win.__AGY_PAW_PACE__;
  assert.ok(api);

  try {
  const now = Date.now();
  const initialState = {
    version: '0.2.1',
    activePoolId: 'gemini',
    config: { ...structuredClone(DEFAULT_CONFIG), featureTipsSeen: 1 },
    quota: {
      fetchedAtMs: now,
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Gemini',
          fiveHour: { remainingPct: 75, resetTimeMs: now + 3 * 3600_000 },
          weekly: { remainingPct: 80, resetTimeMs: now + 4 * 86400_000 },
        },
      },
    },
    calibration: { pools: {} },
    overtimeState: { strike: { active: false }, overtime: { active: false } },
    checkInQueue: [],
  };
  api.updateState(initialState);

  const rootEl = doc.getElementById('agy-paw-pace-root');
  const petHit = findByClass(rootEl, 'pp-pet-hit')[0];
  const petCanvas = findByClass(rootEl, 'pp-pet-canvas')[0];
  assert.ok(petHit && petCanvas);

  // 1) 向上拖拽（包含自然斜向偏移，例如先移 dx=+4, dy=-7 不应误取消提拉）
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 31 });
  petHit.dispatchEvent({ type: 'pointermove', clientX: 204, clientY: 373, pointerId: 31 }); // hypot=8.06 > 8, 但仍应成功进入提拉
  assert.equal(petHit.getAttribute('data-stretching'), '1', '轻微斜向向上拖拽不应被长按容差误取消');
  petHit.dispatchEvent({ type: 'pointermove', clientX: 206, clientY: 360, pointerId: 31 }); // dy = -20 -> 1.625x
  assert.equal(petHit.getAttribute('data-stretching'), '1');
  assert.ok(api.getDiagnostics().petStretchScale >= 1.5 && api.getDiagnostics().petStretchScale < 3);

  // 拉长超过 1.35x 应立即弹出彩蛋气泡之一
  const firstBubble = api.getDiagnostics().bubbleText;
  assert.equal(api.getDiagnostics().bubbleOpen, true);
  assert.equal(api.getDiagnostics().bubbleIsEasterEgg, true);
  assert.ok(STRETCH_LINES.includes(firstBubble), `应触发提拉彩蛋台词，实际为: ${firstBubble}`);

  // 2) 彩蛋气泡显示期间，其他普通气泡应被暂停排队，不覆盖彩蛋气泡
  api.showBubble('这是一条被暂停的普通气泡');
  assert.equal(api.getDiagnostics().bubbleText, firstBubble, '彩蛋气泡期间不应被普通气泡覆盖');
  assert.equal(api.getDiagnostics().pausedBubbleCount, 1);

  // 3) 继续向上拖动超过最大拉长限度（2x）：产生微小高度拉长（2.0x ~ 2.22x）并伴随较小的横向挤压变扁（scaleX < 1），且未松手不回弹
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 180, pointerId: 31 });
  const overDiag = api.getDiagnostics();
  assert.ok(overDiag.petStretchScale > 2 && overDiag.petStretchScale <= 2.22, `超拉应产生微小额外高度拉长，实际=${overDiag.petStretchScale}`);
  assert.ok(overDiag.petStretchScaleX < 0.95 && overDiag.petStretchScaleX >= 0.85, `超拉应伴随较小横向挤压变扁，实际 scaleX=${overDiag.petStretchScaleX}`);
  assert.ok(petCanvas.height > 64 && petCanvas.height <= 72, `超拉画布高度应略高于 64px，实际=${petCanvas.height}`);
  assert.equal(petHit.getAttribute('data-stretching'), '1');

  // 4) 松开光标后启动弹性回缩，结束后恢复 1x
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, pointerId: 31 });
  assert.equal(petHit.getAttribute('data-stretching'), '1', '松开后应处于弹性回缩动画中');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(petHit.getAttribute('data-stretching'), '0', '回缩动画完成后应恢复常态');
  assert.equal(api.getDiagnostics().petStretchScale, 1);
  assert.equal(petCanvas.height, 32);

  // 5) 彩蛋气泡结束后，被暂停的普通气泡应自动继续显示
  api.hideBubble();
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(api.getDiagnostics().bubbleOpen, true, `paused bubble should resume: ${JSON.stringify(api.getDiagnostics())}`);
  assert.equal(api.getDiagnostics().bubbleIsEasterEgg, false);
  assert.equal(api.getDiagnostics().bubbleText, '这是一条被暂停的普通气泡');

  // 6) 10 秒冷却内再次拉长：不重复触发彩蛋气泡，不打断当前普通气泡
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 32 });
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 300, pointerId: 32 });
  assert.equal(api.getDiagnostics().bubbleText, '这是一条被暂停的普通气泡', '10s 冷却内拉长不应再触发彩蛋气泡');
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 300, pointerId: 32 });
  await new Promise((r) => setTimeout(r, 520));

  // 7) 展开详情态后立刻提拉：0.5s 弹跳动画仍正常播放，提拉高度随实际位置动态重算，松手后落稳在展开跑道(-13)
  assert.equal(api.getDiagnostics().petY, -1, '展开前猫猫应位于简洁态位置 -1');
  api.setExpanded(true);
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 33 });
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 356, pointerId: 33 }); // dy = -24 -> 1.75x
  const scaleBeforeJump = api.getDiagnostics().petStretchScale;
  assert.ok(Math.abs(scaleBeforeJump - 1.75) < 0.05, `起跳前拉长倍率应约为 1.75，实际为 ${scaleBeforeJump}`);
  // 等待 0.5s 延迟 + 跳上跑道（~540ms），期间保持按住不松手
  await new Promise((r) => setTimeout(r, 1150));
  assert.equal(api.getDiagnostics().petY, -13, '提拉期间猫猫应正常弹跳并落到展开跑道 -13');
  const scaleAfterJump = api.getDiagnostics().petStretchScale;
  assert.ok(
    scaleAfterJump < scaleBeforeJump - 0.25,
    `猫猫跳高 12px 后，按实际位置重算的提拉倍率应减小（前=${scaleBeforeJump}, 后=${scaleAfterJump}）`
  );
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 356, pointerId: 33 });
  await new Promise((r) => setTimeout(r, 540));
  assert.equal(api.getDiagnostics().petY, -13, '松手回弹后猫猫应稳稳留在展开跑道 -13');
  assert.equal(api.getDiagnostics().petStretchScale, 1);

  // 8) 拉出超过最大值后发生弹跳：弹跳期间猫咪头顶位置（petY - petCanvas.height）始终保持不变，再次向上移动光标时继续拉长
  api.setExpanded(false);
  await new Promise((r) => setTimeout(r, 520));
  assert.equal(api.getDiagnostics().petY, -1);
  api.setExpanded(true);
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 34 });
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 330, pointerId: 34 }); // dy = -50 -> 超过 2x
  const overDiagBeforeJump = api.getDiagnostics();
  assert.ok(overDiagBeforeJump.petStretchScale > 2, `超拉倍率应大于 2，实际=${overDiagBeforeJump.petStretchScale}`);
  const headTopBeforeJump = overDiagBeforeJump.petY - petCanvas.height;
  // 在起跳中（约 720ms）和落地后（1150ms）均应保持头顶位置不变
  await new Promise((r) => setTimeout(r, 720));
  const midJumpDiag = api.getDiagnostics();
  const headTopMidJump = midJumpDiag.petY - petCanvas.height;
  assert.ok(
    Math.abs(headTopMidJump - headTopBeforeJump) <= 1,
    `超拉起跳中头顶位置应保持不变（前=${headTopBeforeJump}, 空中=${headTopMidJump}）`
  );
  await new Promise((r) => setTimeout(r, 480));
  const afterJumpDiag = api.getDiagnostics();
  assert.equal(afterJumpDiag.petY, -13, '超拉期间弹跳应正常落到 -13');
  const headTopAfterJump = afterJumpDiag.petY - petCanvas.height;
  assert.ok(
    Math.abs(headTopAfterJump - headTopBeforeJump) <= 1,
    `超拉落地后头顶位置应保持不变（前=${headTopBeforeJump}, 后=${headTopAfterJump}）`
  );
  // 再次向上移动光标：头顶继续向上拉长
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 270, pointerId: 34 });
  const headTopAfterMorePull = api.getDiagnostics().petY - petCanvas.height;
  assert.ok(
    headTopAfterMorePull < headTopAfterJump - 2,
    `再次向上移动光标应继续拉高头顶（跳后=${headTopAfterJump}, 再拉=${headTopAfterMorePull}）`
  );
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 270, pointerId: 34 });
  await new Promise((r) => setTimeout(r, 540));
  assert.equal(api.getDiagnostics().petStretchScale, 1);
  assert.equal(api.getDiagnostics().petStretchScaleX, 1);

  // 9) 展开态未跳跃时拉伸并在跑道展开后于界外松开：回弹结束后应自动返回简洁态（expanded === false）
  const fastHideState = structuredClone(initialState);
  fastHideState.config.autoHideSec = 0.15;
  api.updateState(fastHideState);
  api.setExpanded(false);
  await new Promise((r) => setTimeout(r, 420));
  api.setExpanded(true);
  assert.equal(api.getDiagnostics().expanded, true);
  // 立即在未跳跃时开始拉伸，并拖到展开边界之外（clientY = 180）
  petHit.dispatchEvent({ type: 'pointerdown', button: 0, clientX: 200, clientY: 380, pointerId: 35 });
  petHit.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 180, pointerId: 35 });
  doc.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 180, pointerId: 35 });
  // 松开后等待回弹（460ms）+ autoHideSec（150ms）
  petHit.dispatchEvent({ type: 'pointerup', button: 0, clientX: 200, clientY: 180, pointerId: 35 });
  await new Promise((r) => setTimeout(r, 850));
  assert.equal(api.getDiagnostics().expanded, false, '松开拉伸并完成回弹后，跑道应自动返回简洁态');
  } finally {
    api.teardown();
  }
});

test('settings panel shows dual-line stretch marker only for custom sprite and daemon sanitizes stretch bounds', () => {
  const { win, doc } = createFakeDom();
  const code = fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8');
  vm.runInNewContext(code, win);

  const patches = [];
  const container = doc.createElement('div');
  doc.body.appendChild(container);
  const panel = win.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    container,
    sendBridge(type, payload) {
      if (type === 'update_config' && payload && payload.patch) patches.push(payload.patch);
    },
  });

  try {
    const baseState = {
      version: '0.2.1',
      config: structuredClone(DEFAULT_CONFIG),
      quota: { poolsById: {} },
      calibration: { pools: {} },
    };
    panel.sync(baseState, { theme: 'dark' });

    const stretchRow = findByAttr(container, 'data-setting', 'pet-stretch-marks-row')[0];
    assert.ok(stretchRow, '设置面板应包含身体拉伸部位标记行');
    assert.equal(stretchRow.hidden, true, '使用内置猫娘时应隐藏自定义身体标记');

    const customState = structuredClone(baseState);
    customState.config.pet.spritePath = 'https://example.com/my-pet.png';
    customState.config.pet.stretchBodyTop = 0.4;
    customState.config.pet.stretchBodyBottom = 0.85;
    panel.sync(customState, { theme: 'dark' });
    assert.equal(stretchRow.hidden, false, '填写自定义精灵图后应显示双线身体标记');

    const resetBtn = findByAttr(container, 'data-setting', 'pet-stretch-reset')[0];
    assert.ok(resetBtn);
    resetBtn.dispatchEvent({ type: 'click' });
    assert.ok(
      patches.some((p) => p && p.pet && p.pet.stretchBodyTop === null && p.pet.stretchBodyBottom === null),
      '点击重置标记应发送 null 清除自定义比例'
    );
  } finally {
    panel.teardown();
  }

  // 守护进程配置清洗：边界钳位、最小间距与 null 重置
  const clamped = sanitizeConfigPatch({ pet: { stretchBodyTop: 0.85, stretchBodyBottom: 0.86 } });
  assert.ok(clamped.pet.stretchBodyBottom - clamped.pet.stretchBodyTop >= 0.08);
  const resetPatch = sanitizeConfigPatch({ pet: { stretchBodyTop: null, stretchBodyBottom: null } });
  assert.equal(resetPatch.pet.stretchBodyTop, null);
  assert.equal(resetPatch.pet.stretchBodyBottom, null);
});
