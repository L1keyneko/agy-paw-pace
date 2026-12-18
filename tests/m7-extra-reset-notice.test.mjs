import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {
  acknowledgeExtraResetNotice,
  buildWeeklyTrackingByPool,
  detectExtraWeeklyResets,
  enqueueExtraResetNotices,
  selectExtraResetBubbleCategory,
} from '../src/engine/index.mjs';
import { DEFAULT_BUBBLE_LINES, WINDOW_GLOBAL_KEY } from '../src/shared/constants.mjs';
import { createPawPaceDaemon } from '../src/daemon/paw-pace-daemon.mjs';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeWeeklySnapshot({ poolId = 'gemini', remainingPct = 100, resetMs = 0, fetchedAtMs = Date.now() }) {
  const pool = {
    poolId,
    label: poolId === 'claude' ? 'Anthropic Claude' : 'Google Gemini',
    weekly: {
      windowKind: 'weekly',
      remainingPct,
      remainingFraction: remainingPct / 100,
      resetMs,
      disabled: false,
    },
    fiveHour: {
      windowKind: '5h',
      remainingPct: 100,
      remainingFraction: 1,
      resetMs: 0,
      unactivated: true,
      disabled: false,
    },
  };
  return {
    source: 'quota_summary',
    fetchedAtMs,
    pools: [pool],
    poolsById: { [poolId]: pool },
  };
}

test('selectExtraResetBubbleCategory maps all 5 remaining quota tiers accurately', () => {
  assert.equal(selectExtraResetBubbleCategory(0), 'extraResetExhausted');
  assert.equal(selectExtraResetBubbleCategory(0.01), 'extraResetLow');
  assert.equal(selectExtraResetBubbleCategory(20), 'extraResetLow');
  assert.equal(selectExtraResetBubbleCategory(20.01), 'extraResetMid');
  assert.equal(selectExtraResetBubbleCategory(50), 'extraResetMid');
  assert.equal(selectExtraResetBubbleCategory(50.01), 'extraResetHigh');
  assert.equal(selectExtraResetBubbleCategory(99.9), 'extraResetHigh');
  assert.equal(selectExtraResetBubbleCategory(100), 'extraResetUnused');
});

test('detectExtraWeeklyResets distinguishes early extra resets from normal expired resets', () => {
  const nowMs = Date.parse('2026-12-08T10:00:00Z');
  const prevResetMs = nowMs + 3 * 24 * 3600_000; // 原周刷新还有 3 天
  const nextResetMs = nowMs + 7 * 24 * 3600_000; // 刷新成新的 7 天周期

  // 1) 周刷新时间未结束 + 刷新时间推进且额度回满 -> 命中（20% 以下档）
  const earlyPushed = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: prevResetMs, remainingPct: 18 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 100, resetMs: nextResetMs, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(earlyPushed.length, 1);
  assert.equal(earlyPushed[0].bubbleCategory, 'extraResetLow');
  assert.equal(earlyPushed[0].prevRemainingPct, 18);

  // 2) 周刷新时间未结束 + 刷新时间归零（未激活满额） -> 命中（完全用尽档）
  const earlyUnactivated = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: prevResetMs, remainingPct: 0 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 100, resetMs: 0, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(earlyUnactivated.length, 1);
  assert.equal(earlyUnactivated[0].bubbleCategory, 'extraResetExhausted');
  assert.equal(earlyUnactivated[0].nextResetMs, 0);

  // 3) 重置前完全没用（100%）但周刷新时间提前重置 -> 命中 extraResetUnused
  const unusedExtra = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: prevResetMs, remainingPct: 100 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 100, resetMs: nextResetMs, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(unusedExtra.length, 1);
  assert.equal(unusedExtra[0].bubbleCategory, 'extraResetUnused');

  // 4) 正常周刷新到期（nowMs >= prevResetMs - clockSkewMs）-> 不触发
  const normalReset = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: nowMs + 60_000, remainingPct: 10 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 100, resetMs: nextResetMs, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(normalReset.length, 0);

  // 5) 刷新时间没变 -> 不触发
  const sameReset = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: prevResetMs, remainingPct: 40 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 100, resetMs: prevResetMs, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(sameReset.length, 0);

  // 6) 剩余额度未回满 -> 不触发
  const notFull = detectExtraWeeklyResets({
    prevWeeklyByPool: { gemini: { resetMs: prevResetMs, remainingPct: 40 } },
    nextSnapshot: makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 80, resetMs: nextResetMs, fetchedAtMs: nowMs }),
    nowMs,
  });
  assert.equal(notFull.length, 0);

  // 7) 队列去重与确认移除
  const enq1 = enqueueExtraResetNotices([], earlyPushed);
  assert.equal(enq1.added.length, 1);
  const enqDup = enqueueExtraResetNotices(enq1.queue, earlyPushed);
  assert.equal(enqDup.added.length, 0);
  const ack = acknowledgeExtraResetNotice(enq1.queue, earlyPushed[0].id);
  assert.equal(ack.removed.id, earlyPushed[0].id);
  assert.equal(ack.queue.length, 0);

  // 8) 追踪表更新
  const tracked = buildWeeklyTrackingByPool(
    { claude: { resetMs: prevResetMs, remainingPct: 55, updatedAtMs: nowMs - 1000 } },
    makeWeeklySnapshot({ poolId: 'gemini', remainingPct: 72, resetMs: prevResetMs, fetchedAtMs: nowMs }),
    nowMs
  );
  assert.equal(tracked.gemini.remainingPct, 72);
  assert.equal(tracked.claude.remainingPct, 55);
});

test('daemon detects extra weekly reset both offline (across restart) and online, and clears on ack', async () => {
  const dataDir = makeTempDir('paw-pace-extra-reset-');
  const nowMs = Date.now();
  const prevWeekResetIso = new Date(nowMs + 4 * 24 * 3600_000).toISOString();
  const nextWeekResetIso = new Date(nowMs + 7 * 24 * 3600_000).toISOString();

  let currentResponse = {
    response: {
      groups: [
        {
          displayName: 'Google Gemini',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              displayName: 'Weekly Limit Remaining',
              window: 'weekly',
              remainingFraction: 0.42,
              resetTime: prevWeekResetIso,
            },
            {
              bucketId: 'gemini-5h',
              displayName: 'Five Hour Limit Remaining',
              window: '5h',
              remainingFraction: 0.8,
              resetTime: new Date(nowMs + 3 * 3600_000).toISOString(),
            },
          ],
        },
      ],
    },
  };

  const makeFakeLs = () => ({
    isConfigured: () => true,
    retrieveUserQuotaSummary: async () => ({ ok: true, statusCode: 200, data: currentResponse }),
    getUserStatus: async () => ({ ok: false, error: 'unused' }),
  });

  // 阶段 1：daemon1 启动并记录当前周额度（42%，4 天后刷新），然后关闭（模拟离线）
  const daemon1 = createPawPaceDaemon({
    dataDir,
    enableCdp: false,
    enableHttp: false,
    lsClient: makeFakeLs(),
  });
  await daemon1.start({ registerSignals: false });
  assert.equal(daemon1.getState().extraResetNotices.length, 0);
  await daemon1.stop({ teardownDom: false });

  // 阶段 2：离线期间发生额外重置（额度回满至 100%，刷新时间清空回到未激活态）
  currentResponse = {
    response: {
      groups: [
        {
          displayName: 'Google Gemini',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              displayName: 'Weekly Limit Remaining',
              window: 'weekly',
              remainingFraction: 1,
            },
            {
              bucketId: 'gemini-5h',
              displayName: 'Five Hour Limit Remaining',
              window: '5h',
              remainingFraction: 1,
            },
          ],
        },
      ],
    },
  };

  // 重启 daemon2（无 CDP 连接）：应检出离线额外重置并持久化到 extraResetNotices，且不补触发常规打卡队列
  const daemon2 = createPawPaceDaemon({
    dataDir,
    enableCdp: false,
    enableHttp: false,
    lsClient: makeFakeLs(),
  });
  await daemon2.start({ registerSignals: false });
  const offlineState = daemon2.getState();
  assert.equal(offlineState.checkInQueue.length, 0);
  assert.equal(offlineState.extraResetNotices.length, 1);
  assert.equal(offlineState.extraResetNotices[0].poolId, 'gemini');
  assert.equal(offlineState.extraResetNotices[0].bubbleCategory, 'extraResetMid');
  assert.equal(offlineState.extraResetNotices[0].prevRemainingPct, 42);

  // 前端确认后移除
  daemon2.handleBridgeMessage({
    type: 'extra_reset_acked',
    payload: { eventId: offlineState.extraResetNotices[0].id },
  });
  assert.equal(daemon2.getState().extraResetNotices.length, 0);
  await daemon2.stop({ teardownDom: false });

  // 阶段 3：在线状态下发生额外重置
  let attachedCount = 1;
  const fakeCdp = {
    start() {},
    async stop() {},
    async broadcastState() {},
    getStatus: () => ({ running: true, attachedCount, targets: attachedCount ? [{ id: 't1' }] : [] }),
  };

  currentResponse = {
    response: {
      groups: [
        {
          displayName: 'Google Gemini',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              displayName: 'Weekly Limit Remaining',
              window: 'weekly',
              remainingFraction: 0.75,
              resetTime: prevWeekResetIso,
            },
            {
              bucketId: 'gemini-5h',
              displayName: 'Five Hour Limit Remaining',
              window: '5h',
              remainingFraction: 0.6,
              resetTime: new Date(nowMs + 2 * 3600_000).toISOString(),
            },
          ],
        },
      ],
    },
  };

  const daemon3 = createPawPaceDaemon({
    dataDir,
    enableCdp: true,
    enableHttp: false,
    cdpInjector: fakeCdp,
    lsClient: makeFakeLs(),
  });
  await daemon3.start({ registerSignals: false });
  assert.equal(daemon3.getState().extraResetNotices.length, 0);

  // 在线时突然额外重置（刷新时间推后到 7 天后且剩余 100%）
  currentResponse = {
    response: {
      groups: [
        {
          displayName: 'Google Gemini',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              displayName: 'Weekly Limit Remaining',
              window: 'weekly',
              remainingFraction: 1,
              resetTime: nextWeekResetIso,
            },
            {
              bucketId: 'gemini-5h',
              displayName: 'Five Hour Limit Remaining',
              window: '5h',
              remainingFraction: 1,
            },
          ],
        },
      ],
    },
  };

  await daemon3.collector.refresh({ forceRefresh: false, reason: 'turn_end', maxAgeMs: 0 });
  const onlineState = daemon3.getState();
  assert.equal(onlineState.extraResetNotices.length, 1);
  assert.equal(onlineState.extraResetNotices[0].bubbleCategory, 'extraResetHigh');
  assert.equal(onlineState.extraResetNotices[0].prevRemainingPct, 75);

  await daemon3.stop({ teardownDom: false });
});

function createMinimalDomEnv() {
  const elementsById = new Map();
  const makeStyle = () => ({
    setProperty(k, v) {
      this[k] = String(v);
    },
    getPropertyValue(k) {
      return this[k] || '';
    },
    removeProperty(k) {
      delete this[k];
    },
  });

  function createEl(tagName) {
    const attrs = new Map();
    const listeners = new Map();
    const el = {
      tagName: String(tagName || 'div').toUpperCase(),
      children: [],
      parentNode: null,
      style: makeStyle(),
      className: '',
      textContent: '',
      innerHTML: '',
      value: '',
      offsetWidth: 480,
      offsetHeight: 36,
      width: 32,
      height: 32,
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') elementsById.set(String(v), el);
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      appendChild(child) {
        if (!child) return child;
        child.parentNode = el;
        el.children.push(child);
        return child;
      },
      remove() {
        if (el.parentNode) {
          el.parentNode.children = el.parentNode.children.filter((c) => c !== el);
          el.parentNode = null;
        }
      },
      contains(target) {
        if (target === el) return true;
        return el.children.some((c) => (typeof c.contains === 'function' ? c.contains(target) : false));
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        if (listeners.has(type)) listeners.get(type).delete(fn);
      },
      getBoundingClientRect() {
        return { left: 100, top: 400, right: 580, bottom: 480, width: 480, height: 80 };
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      getContext() {
        return {
          clearRect() {},
          fillRect() {},
          save() {},
          restore() {},
          translate() {},
          scale() {},
          drawImage() {},
          beginPath() {},
          arc() {},
          fill() {},
        };
      },
    };
    return el;
  }

  const head = createEl('head');
  const body = createEl('body');
  const inputBox = createEl('div');
  inputBox.setAttribute('data-testid', 'agent-input-box');
  body.appendChild(inputBox);

  const docListeners = new Map();
  const document = {
    head,
    body,
    documentElement: createEl('html'),
    visibilityState: 'visible',
    createElement: (tag) => createEl(tag),
    getElementById: (id) => elementsById.get(String(id)) || null,
    querySelector: (sel) => (sel.includes('agent-input') ? inputBox : null),
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (docListeners.has(type)) docListeners.get(type).delete(fn);
    },
    dispatchEvent(evt) {
      const set = docListeners.get(evt && evt.type);
      if (set) for (const fn of [...set]) fn(evt);
    },
    hasFocus: () => true,
  };

  const bridgeMessages = [];
  const win = {
    document,
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({ backgroundColor: 'rgb(30, 30, 30)', getPropertyValue: () => '' }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    __agyPawPaceBridge: (raw) => {
      bridgeMessages.push(JSON.parse(raw));
    },
  };
  win.window = win;
  win.globalThis = win;
  return { win, bridgeMessages };
}

test('bundled client displays tiered extra-reset proactive bubble, prioritizes it over checkIn/welcome, and sends ack', () => {
  const { source } = bundleRendererSource();
  const { win, bridgeMessages } = createMinimalDomEnv();
  const nowMs = Date.now();

  const baseState = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      featureTipsSeen: 1,
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      bubble: { autoCloseSec: 5, lines: DEFAULT_BUBBLE_LINES },
    },
    calibration: { pools: {} },
    quota: makeWeeklySnapshot({
      poolId: 'gemini',
      remainingPct: 100,
      resetMs: nowMs + 7 * 24 * 3600_000,
      fetchedAtMs: nowMs,
    }),
    anchorsByPool: {},
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [
      { id: 'gemini:weekly:checkin-1', poolId: 'gemini', barType: 'weekly', status: 'pending' },
    ],
    extraResetNotices: [
      {
        id: 'gemini:extra_weekly:1:2',
        poolId: 'gemini',
        barType: 'weekly',
        prevResetMs: nowMs + 3 * 24 * 3600_000,
        nextResetMs: nowMs + 7 * 24 * 3600_000,
        prevRemainingPct: 0,
        nextRemainingPct: 100,
        bubbleCategory: 'extraResetExhausted',
        detectedAtMs: nowMs,
      },
    ],
    selectedBar: '5h',
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: 'test-extra',
    rootId: 'agy-paw-pace-root',
    bindingName: '__agyPawPaceBridge',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState: baseState,
  };
  vm.runInNewContext(source, win);
  const api = win[WINDOW_GLOBAL_KEY];
  assert.ok(api);

  try {
    // 1) 完全用尽档：优先于 weeklyResetPrompt 与 welcomeBack 弹出，且发送 extra_reset_acked
    assert.ok(DEFAULT_BUBBLE_LINES.extraResetExhausted.includes(api.getDiagnostics().bubbleText));
    assert.ok(
      bridgeMessages.some(
        (m) => m.type === 'extra_reset_acked' && m.payload && m.payload.eventId === 'gemini:extra_weekly:1:2'
      )
    );

    // 2) 依次验证其余 4 个档位台词均能正确命中
    const tierCases = [
      { id: 'extra-low', pct: 15, cat: 'extraResetLow' },
      { id: 'extra-mid', pct: 45, cat: 'extraResetMid' },
      { id: 'extra-high', pct: 80, cat: 'extraResetHigh' },
      { id: 'extra-unused', pct: 100, cat: 'extraResetUnused' },
    ];
    for (const tc of tierCases) {
      const nextState = structuredClone(baseState);
      nextState.checkInQueue = [];
      nextState.extraResetNotices = [
        {
          id: tc.id,
          poolId: 'gemini',
          barType: 'weekly',
          prevRemainingPct: tc.pct,
          nextRemainingPct: 100,
          bubbleCategory: tc.cat,
          detectedAtMs: nowMs,
        },
      ];
      api.updateState(nextState);
      assert.ok(
        DEFAULT_BUBBLE_LINES[tc.cat].includes(api.getDiagnostics().bubbleText),
        `expected bubble in ${tc.cat}, got: ${api.getDiagnostics().bubbleText}`
      );
      assert.ok(
        bridgeMessages.some((m) => m.type === 'extra_reset_acked' && m.payload && m.payload.eventId === tc.id)
      );
    }
  } finally {
    try {
      api.teardown();
    } catch {}
  }
});

test('quota bar and time bar toggle Magic UI sparkles reminder on full reset, track switch, and consumption', async () => {
  const { source } = bundleRendererSource();
  const { win } = createMinimalDomEnv();
  const nowMs = Date.now();

  function findByClass(node, cls, out = []) {
    if (!node) return out;
    const classes = String(node.className || '').split(/\s+/);
    if (classes.includes(cls)) out.push(node);
    const children = Array.isArray(node.children) ? node.children : [];
    for (const c of children) findByClass(c, cls, out);
    return out;
  }

  // 初始场景：5h 已重置回满（100%），周跑道已消耗（剩 72%），当前默认选 5h
  const state = {
    activePoolId: 'gemini',
    config: {
      enabled: true,
      defaultBar: '5h',
      sleep: { enabled: false, start: '00:00', end: '08:00' },
      timeBar: { enabled: true, syncWithQuotaBar: true },
      bubble: { autoCloseSec: 5, lines: DEFAULT_BUBBLE_LINES },
    },
    calibration: { pools: {} },
    quota: {
      source: 'quota_summary',
      fetchedAtMs: nowMs,
      pools: [
        {
          poolId: 'gemini',
          label: 'Google Gemini',
          weekly: { windowKind: 'weekly', remainingPct: 72, resetMs: nowMs + 4 * 24 * 3600_000, disabled: false },
          fiveHour: { windowKind: '5h', remainingPct: 100, resetMs: 0, unactivated: true, disabled: false },
        },
      ],
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          weekly: { windowKind: 'weekly', remainingPct: 72, resetMs: nowMs + 4 * 24 * 3600_000, disabled: false },
          fiveHour: { windowKind: '5h', remainingPct: 100, resetMs: 0, unactivated: true, disabled: false },
        },
      },
    },
    anchorsByPool: {},
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    checkInQueue: [],
    extraResetNotices: [],
    selectedBar: '5h',
  };

  win.__AGY_PAW_PACE_BOOTSTRAP__ = {
    version: '0.1.0',
    bundleHash: 'test-sparkles',
    rootId: 'agy-paw-pace-root',
    bindingName: '__agyPawPaceBridge',
    selectors: ['[data-testid="agent-input-box"]'],
    initialState: state,
  };
  vm.runInNewContext(source, win);
  const api = win[WINDOW_GLOBAL_KEY];

  try {
    const rootEl = win.document.body.children.find((c) => c && c.id === 'agy-paw-pace-root');
    const quotaRow = findByClass(rootEl, 'pp-bar-row')[0];
    const timeRow = findByClass(rootEl, 'pp-time-bar-row')[0];
    const sparkleLayers = findByClass(rootEl, 'pp-bar-sparkles');
    const sparkleStars = findByClass(rootEl, 'pp-sparkle-star');

    assert.equal(sparkleLayers.length, 2);
    assert.equal(sparkleStars.length, 20);

    // 校验 4 个配色方案颜色槽位全部出现，且闪烁速度已加快（0.85s ~ 1.45s）
    const tones = new Set(sparkleStars.map((el) => el.getAttribute('data-tone')));
    assert.deepEqual([...tones].sort(), ['c1', 'c2', 'c3', 'c4']);
    for (const star of sparkleStars) {
      const dur = parseFloat(star.style['--pp-sp-dur']);
      assert.ok(dur >= 0.85 && dur <= 1.46, `unexpected sparkle dur: ${dur}`);
    }

    // 1) 当前在满额未激活的 5h 跑道：额度跑道与时间跑道均开启星星提醒
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '1');

    // 2) 切换到未重置（72%、剩 4 天）的周跑道：提醒消失
    api.switchBar('weekly');
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '0');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    // 3) 无消耗状态下切回满额的 5h 跑道：提醒重新出现
    api.switchBar('5h');
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '1');

    // 4) 额度跑道与时间跑道解耦：额度仍是 100%，但时间已经开始流逝（剩 4h）-> 仅额度跑道亮星星，时间跑道不亮
    const timeTickingOnlyState = structuredClone(state);
    timeTickingOnlyState.quota.pools[0].fiveHour = {
      windowKind: '5h',
      remainingPct: 100,
      resetMs: nowMs + 4 * 3600_000,
      unactivated: false,
      disabled: false,
    };
    timeTickingOnlyState.quota.poolsById.gemini.fiveHour = timeTickingOnlyState.quota.pools[0].fiveHour;
    api.updateState(timeTickingOnlyState);
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    // 5) 关闭 resetSparklesEnabled 开关：即使满额也不显示星光提醒
    const disabledSparklesState = structuredClone(state);
    disabledSparklesState.config.resetSparklesEnabled = false;
    api.updateState(disabledSparklesState);
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '0');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    // 6) Ctrl+Enter 模式下普通 Enter 换行（输入框未清空）：不误取消星光
    api.updateState(state);
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '1');
    const inputBox = win.document.querySelector('[data-testid="agent-input-box"]');
    inputBox.textContent = '第一行内容';
    win.document.dispatchEvent({ type: 'keydown', key: 'Enter', shiftKey: false, ctrlKey: false, isComposing: false, target: inputBox });
    inputBox.textContent = '第一行内容\n第二行内容';
    await new Promise((r) => setTimeout(r, 110));
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '1');

    // 7) 按 Ctrl+Enter 真正发送（输入框提交清空）：80ms 内星光立即消失（无需等后端同步）
    win.document.dispatchEvent({ type: 'keydown', key: 'Enter', shiftKey: false, ctrlKey: true, isComposing: false, target: inputBox });
    inputBox.textContent = '';
    await new Promise((r) => setTimeout(r, 110));
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '0');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    // 8) 后端同步真实消耗后，再发生下一次重置回满 -> 星光正常恢复
    const consumedState = structuredClone(state);
    consumedState.quota.pools[0].fiveHour = {
      windowKind: '5h',
      remainingPct: 94,
      resetMs: nowMs + 5 * 3600_000 - 60_000,
      unactivated: false,
      disabled: false,
    };
    consumedState.quota.poolsById.gemini.fiveHour = consumedState.quota.pools[0].fiveHour;
    api.updateState(consumedState);
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '0');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    api.updateState(state);
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '1');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '1');

    // 9) 普通 Enter 发送模式（输入框提交清空）：同样在 80ms 内立即消失
    inputBox.textContent = '新的一轮对话';
    win.document.dispatchEvent({ type: 'keydown', key: 'Enter', shiftKey: false, ctrlKey: false, isComposing: false, target: inputBox });
    inputBox.textContent = '';
    await new Promise((r) => setTimeout(r, 110));
    assert.equal(quotaRow.getAttribute('data-reset-ready'), '0');
    assert.equal(timeRow.getAttribute('data-reset-ready'), '0');

    // 10) 校验样式表中包含 Magic UI Sparkles 4 色与动画规则
    const css = win.__AGY_PAW_PACE_MODS__.overlayStyles.getOverlayCss();
    assert.ok(css.includes('.pp-bar-sparkles'));
    assert.ok(css.includes('@keyframes pp-magic-sparkle'));
    assert.ok(css.includes('--pp-sparkle-c4'));
    assert.ok(css.includes('[data-reset-ready="1"]'));
  } finally {
    try {
      api.teardown();
    } catch {}
  }
});
