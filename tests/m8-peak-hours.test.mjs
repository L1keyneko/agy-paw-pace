import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, reconcileConfig } from '../src/shared/constants.mjs';
import { sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';
import {
  DAY_MS,
  HOUR_MS,
  getAwakeBreakdown,
  getEffectiveSleepSegmentsInRange,
  getPeakSegmentsInRange,
} from '../src/engine/sleep-schedule.mjs';
import {
  FIVE_HOUR_MS,
  WEEK_MS,
  calculateFiveHourPace,
  calculateWeeklyVirtualPct,
} from '../src/engine/pace-calculator.mjs';
import { createEmptyOvertimeState, evaluateSleepStrike } from '../src/engine/overtime.mjs';
import { evaluatePoolPace } from '../src/engine/index.mjs';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';

// 2026-06-07 是周日 (UTC day = 0)
const SUN_00_UTC = Date.UTC(2026, 5, 7, 0, 0, 0, 0);

test('DEFAULT_CONFIG.peakHours, reconcileConfig, and sanitizeConfigPatch validate and clamp peakHours', () => {
  assert.deepEqual(DEFAULT_CONFIG.peakHours, {
    enabled: false,
    quotaSharePct: 50,
    slots: [],
  });

  const rec = reconcileConfig({
    peakHours: {
      enabled: 1,
      quotaSharePct: 145,
      slots: [
        { days: [5, 1, 5, 9, -1, 0], start: '22:00', end: '02:00' },
        { days: [2], start: '99:99', end: '10:00' },
      ],
    },
  });
  assert.equal(rec.config.peakHours.enabled, true);
  assert.equal(rec.config.peakHours.quotaSharePct, 100);
  assert.deepEqual(rec.config.peakHours.slots, [
    { days: [0, 1, 5], start: '22:00', end: '02:00' },
  ]);

  const sanitized = sanitizeConfigPatch({
    peakHours: {
      enabled: true,
      quotaSharePct: -12,
      slots: [
        { days: [3, 1, 3], start: '09:00', end: '12:00' },
        { days: [4], start: 'bad', end: '18:00' },
      ],
    },
  });
  assert.deepEqual(sanitized.peakHours, {
    enabled: true,
    quotaSharePct: 0,
    slots: [{ days: [1, 3], start: '09:00', end: '12:00' }],
  });
});

test('getPeakSegmentsInRange handles multi-day selection, cross-midnight slots, and overlaps with sleep', () => {
  const weekStart = SUN_00_UTC;
  const weekEnd = SUN_00_UTC + WEEK_MS;
  const peakHours = {
    enabled: true,
    quotaSharePct: 60,
    slots: [
      // 周一、三 09:00~17:00（各 8h = 16h）
      { days: [1, 3], start: '09:00', end: '17:00' },
      // 周五 22:00~次日 02:00（跨天 4h）
      { days: [5], start: '22:00', end: '02:00' },
    ],
  };

  const segs = getPeakSegmentsInRange(weekStart, weekEnd, peakHours, 0);
  const totalPeakMs = segs.reduce((sum, s) => sum + (s.endMs - s.startMs), 0);
  assert.equal(totalPeakMs, 20 * HOUR_MS);

  // 睡眠每天 00:00~08:00（7 * 8h = 56h），其中周六 00:00~02:00 与周五跨天绝好调重叠 2h
  const sleep = { enabled: true, start: '00:00', end: '08:00' };
  const effSleep = getEffectiveSleepSegmentsInRange(weekStart, weekEnd, {
    sleep,
    peakHours,
    tzOffsetMinutes: 0,
  });
  const totalSleepMs = effSleep.reduce((sum, s) => sum + (s.endMs - s.startMs), 0);
  assert.equal(totalSleepMs, 54 * HOUR_MS);

  const bd = getAwakeBreakdown(weekStart, weekEnd, {
    sleep,
    peakHours,
    tzOffsetMinutes: 0,
  });
  assert.equal(bd.sleepMs, 54 * HOUR_MS);
  assert.equal(bd.peakMs, 20 * HOUR_MS);
  assert.equal(bd.awakeMs, 114 * HOUR_MS);
  assert.equal(bd.normalAwakeMs, 94 * HOUR_MS);
});

test('calculateWeeklyVirtualPct allocates quotaSharePct to peak hours and remainder to normal awake hours', () => {
  const weekStart = SUN_00_UTC;
  const weekEnd = SUN_00_UTC + WEEK_MS;
  // 无睡眠：总清醒 168h。周一~周五 09:00~17:00 = 40h 绝好调，其余 128h 普通清醒
  const peakHours = {
    enabled: true,
    quotaSharePct: 80,
    slots: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }],
  };
  const sleepOptions = {
    sleep: { enabled: false },
    peakHours,
    tzOffsetMinutes: 0,
  };

  // 周日一整天 24h 全是普通清醒：应消耗 20% * (24 / 128) = 3.75%
  const afterSun = calculateWeeklyVirtualPct({
    weekResetMs: weekEnd,
    nowMs: weekStart + DAY_MS,
    sleepOptions,
  });
  assert.ok(Math.abs(afterSun.virtualPct - (100 - 20 * (24 / 128))) < 1e-6);

  // 周一 09:00 -> 17:00 经过 8h 绝好调：应额外消耗 80% * (8 / 40) = 16%
  const mon09 = weekStart + DAY_MS + 9 * HOUR_MS;
  const mon17 = weekStart + DAY_MS + 17 * HOUR_MS;
  const atMon09 = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs: mon09, sleepOptions });
  const atMon17 = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs: mon17, sleepOptions });
  assert.ok(Math.abs(atMon09.virtualPct - atMon17.virtualPct - 16) < 1e-6);

  // 周末归 0
  const atEnd = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs: weekEnd, sleepOptions });
  assert.equal(atEnd.virtualPct, 0);

  // 关闭时严格退化为均匀配速
  const disabledOpts = {
    sleep: { enabled: false },
    peakHours: { ...peakHours, enabled: false },
    tzOffsetMinutes: 0,
  };
  const disabledAfterSun = calculateWeeklyVirtualPct({
    weekResetMs: weekEnd,
    nowMs: weekStart + DAY_MS,
    sleepOptions: disabledOpts,
  });
  assert.ok(Math.abs(disabledAfterSun.virtualPct - (100 * 6) / 7) < 1e-6);
});

test('calculateWeeklyVirtualPct handles 0% and 100% quotaSharePct and weekAnchor zero-jump', () => {
  const weekStart = SUN_00_UTC;
  const weekEnd = SUN_00_UTC + WEEK_MS;
  const slots = [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }];

  // 100% 全给绝好调：周日 24h 普通时间消耗 0%
  const allPeak = calculateWeeklyVirtualPct({
    weekResetMs: weekEnd,
    nowMs: weekStart + DAY_MS,
    sleepOptions: { sleep: { enabled: false }, peakHours: { enabled: true, quotaSharePct: 100, slots }, tzOffsetMinutes: 0 },
  });
  assert.ok(Math.abs(allPeak.virtualPct - 100) < 1e-6);

  // 0% 给绝好调：周一 09:00~17:00 绝好调消耗 0%
  const zeroPeakOpts = {
    sleep: { enabled: false },
    peakHours: { enabled: true, quotaSharePct: 0, slots },
    tzOffsetMinutes: 0,
  };
  const p1 = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs: weekStart + DAY_MS + 9 * HOUR_MS, sleepOptions: zeroPeakOpts });
  const p2 = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs: weekStart + DAY_MS + 17 * HOUR_MS, sleepOptions: zeroPeakOpts });
  assert.ok(Math.abs(p1.virtualPct - p2.virtualPct) < 1e-6);

  // weekAnchor 在锚点时刻严格保持 0 跳变
  const anchorMs = weekStart + 2 * DAY_MS;
  const anchoredAtNow = calculateWeeklyVirtualPct({
    weekResetMs: weekEnd,
    nowMs: anchorMs,
    sleepOptions: { sleep: { enabled: false }, peakHours: { enabled: true, quotaSharePct: 75, slots }, tzOffsetMinutes: 0 },
    weekAnchor: { weekResetMs: weekEnd, anchorMs, virtualPct: 68.5 },
  });
  assert.equal(anchoredAtNow.anchored, true);
  assert.ok(Math.abs(anchoredAtNow.virtualPct - 68.5) < 1e-6);
});

test('calculateFiveHourPace smart converted mode allocates higher budget during peak hours than normal hours', () => {
  const weekStart = SUN_00_UTC;
  const weekEnd = SUN_00_UTC + WEEK_MS;
  const peakHours = {
    enabled: true,
    quotaSharePct: 80,
    slots: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }],
  };
  const sleepOptions = {
    sleep: { enabled: false },
    peakHours,
    tzOffsetMinutes: 0,
  };

  // 周一 10:00~15:00 全在绝好调内
  const peakWinStart = weekStart + DAY_MS + 10 * HOUR_MS;
  const peakPace = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: peakWinStart + FIVE_HOUR_MS, unactivated: false },
    weeklyBucket: { remainingPct: 80, resetMs: weekEnd },
    nowMs: peakWinStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions,
  });

  // 周日 10:00~15:00 全在普通时间内
  const normalWinStart = weekStart + 10 * HOUR_MS;
  const normalPace = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: normalWinStart + FIVE_HOUR_MS, unactivated: false },
    weeklyBucket: { remainingPct: 80, resetMs: weekEnd },
    nowMs: normalWinStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions,
  });

  assert.equal(peakPace.mode, 'converted');
  assert.equal(normalPace.mode, 'converted');
  assert.ok(peakPace.budgetPct > normalPace.budgetPct * 4);
});

test('peak hours overlapping sleep: pace counts it as peak (not sleep), while pet strike still triggers', () => {
  const weekStart = SUN_00_UTC;
  const weekEnd = SUN_00_UTC + WEEK_MS;
  const sleep = { enabled: true, start: '00:00', end: '08:00' };
  const peakHours = {
    enabled: true,
    quotaSharePct: 50,
    slots: [{ days: [1], start: '01:00', end: '03:00' }], // 周一凌晨 01:00~03:00 与睡眠重叠
  };
  const config = { sleep, peakHours, barDirection: 'standard', fiveHourMode: 'smart' };

  const mon01 = weekStart + DAY_MS + 1 * HOUR_MS;
  const mon02 = weekStart + DAY_MS + 2 * HOUR_MS;

  // 1. 桌宠猫猫在重叠时段 02:00 检测到工作活动时，仍正常触发罢工提醒
  const strikeRes = evaluateSleepStrike({
    overtimeState: createEmptyOvertimeState(),
    nowMs: mon02,
    sleepConfig: sleep,
    tzOffsetMinutes: 0,
    workDetected: true,
  });
  assert.equal(strikeRes.triggeredFirstTime, true);
  assert.equal(strikeRes.state.strike?.active, true);

  // 2. 配速计算中，01:00 -> 02:00 处于绝好调而非睡眠，因此虚拟余量正常下降（消耗 50% * (1/2) = 25%）
  const pool = {
    poolId: 'gemini',
    weekly: { remainingPct: 80, resetMs: weekEnd },
    fiveHour: { remainingPct: 100, resetMs: 0, unactivated: true },
  };
  const paceAt01 = evaluatePoolPace({
    pool,
    config,
    overtimeState: strikeRes.state,
    nowMs: mon01,
    tzOffsetMinutes: 0,
  });
  const paceAt02 = evaluatePoolPace({
    pool,
    config,
    overtimeState: strikeRes.state,
    nowMs: mon02,
    tzOffsetMinutes: 0,
  });

  assert.equal(paceAt02.strikeActive, true);
  assert.ok(Math.abs(paceAt01.weekly.virtualPct - paceAt02.weekly.virtualPct - 25) < 1e-6);
});

test('settings-panel renders 绝好调时间 group below 睡眠 with toggle collapse, add/edit/remove slots, and quota share slider', () => {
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
    get lastChild() { return this.children[this.children.length - 1] || null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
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
    querySelector() { return null; }
    querySelectorAll() { return []; }
  }

  const body = new FakeEl('BODY');
  const dialog = new FakeEl('DIV');
  dialog.setAttribute('role', 'dialog');
  const panel = new FakeEl('DIV');
  const h2 = new FakeEl('H2');
  h2.textContent = 'Appearance';
  panel.appendChild(h2);
  dialog.appendChild(panel);
  body.appendChild(dialog);

  const findAll = (node, pred, out = []) => {
    if (pred(node)) out.push(node);
    for (const c of node.children || []) findAll(c, pred, out);
    if (node.shadowRoot) findAll(node.shadowRoot, pred, out);
    return out;
  };

  const sandbox = {
    document: {
      body,
      activeElement: null,
      createElement: (tag) => new FakeEl(tag),
      getElementById: (id) => findAll(body, (n) => n.id === id)[0] || null,
      querySelectorAll: (sel) => (sel === '[role="dialog"] h2' ? [h2] : []),
    },
    setTimeout,
    clearTimeout,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const bubbleCode = fs.readFileSync(path.resolve('renderer', 'bubble-engine.js'), 'utf8');
  const settingsCode = fs.readFileSync(path.resolve('renderer', 'settings-panel.js'), 'utf8');
  vm.runInNewContext(bubbleCode, sandbox);
  vm.runInNewContext(settingsCode, sandbox);

  const sent = [];
  const sp = sandbox.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    sendBridge: (type, payload) => sent.push({ type, payload }),
  });

  const baseState = {
    version: '0.1.5',
    config: {
      ...DEFAULT_CONFIG,
      peakHours: { enabled: false, quotaSharePct: 50, slots: [] },
    },
    calibration: { pools: {} },
  };
  assert.equal(sp.sync(baseState, { theme: 'dark' }), true);

  // 验证分组顺序：「绝好调时间」紧跟在「睡眠」大类下方
  const titles = findAll(body, (n) => n.className === 'pp-group-title').map((n) => n.textContent);
  const sleepIdx = titles.indexOf('睡眠');
  const peakIdx = titles.indexOf('绝好调时间');
  assert.ok(sleepIdx >= 0);
  assert.equal(peakIdx, sleepIdx + 1);

  const toggle = findAll(body, (n) => n.getAttribute('data-setting') === 'peak-hours-toggle')[0];
  const slotsWrap = findAll(body, (n) => n.getAttribute('data-setting') === 'peak-slots-wrap')[0];
  const shareRow = findAll(body, (n) => n.getAttribute('data-setting') === 'peak-quota-share-row')[0];
  const addBtn = findAll(body, (n) => n.getAttribute('data-setting') === 'peak-add-slot')[0];
  const shareInp = findAll(body, (n) => n.getAttribute('data-setting') === 'peak-quota-share')[0];

  // 默认关闭时隐藏时段区（含加号按钮）和额度分配行，且 CSS 显式覆盖 flex display
  assert.equal(slotsWrap.hidden, true);
  assert.equal(shareRow.hidden, true);
  assert.ok(settingsCode.includes('.pp-peak-slots[hidden]'));

  // 打开开关 -> 显示并发送 patch
  toggle.dispatchEvent({ type: 'click' });
  assert.equal(slotsWrap.hidden, false);
  assert.equal(shareRow.hidden, false);
  assert.ok(sent.some((e) => e.type === 'update_config' && e.payload.patch.peakHours?.enabled === true));

  // 点击加号控件 -> 新增一段绝好调时间，且加号控件位于最后一行
  addBtn.dispatchEvent({ type: 'click' });
  const slotRows = findAll(slotsWrap, (n) => n.getAttribute('data-setting') === 'peak-slot-row');
  assert.equal(slotRows.length, 1);
  assert.equal(slotsWrap.lastChild, addBtn);

  // 验证 7 个星期按键：天、一、二、三、四、五、六
  const dayBtns = findAll(slotRows[0], (n) => n.getAttribute('data-setting') === 'peak-slot-day');
  assert.deepEqual(
    dayBtns.map((b) => b.textContent),
    ['天', '一', '二', '三', '四', '五', '六']
  );

  // 点击「天」(day=0) 加入多选
  dayBtns[0].dispatchEvent({ type: 'click' });
  assert.equal(dayBtns[0].getAttribute('data-active'), '1');
  const lastSlotPatch = sent.filter((e) => e.payload?.patch?.peakHours?.slots).pop();
  assert.deepEqual(Array.from(lastSlotPatch.payload.patch.peakHours.slots[0].days), [0, 1, 2, 3, 4, 5]);

  // 修改跨天时间段 22:00 ~ 02:00
  const startInp = findAll(slotRows[0], (n) => n.getAttribute('data-setting') === 'peak-slot-start')[0];
  const endInp = findAll(slotRows[0], (n) => n.getAttribute('data-setting') === 'peak-slot-end')[0];
  startInp.value = '22:00';
  startInp.dispatchEvent({ type: 'change' });
  endInp.value = '02:00';
  endInp.dispatchEvent({ type: 'change' });
  const afterTimePatch = sent.filter((e) => e.payload?.patch?.peakHours?.slots).pop();
  assert.equal(afterTimePatch.payload.patch.peakHours.slots[0].start, '22:00');
  assert.equal(afterTimePatch.payload.patch.peakHours.slots[0].end, '02:00');

  // 拖动额度分配滑块至 75%
  shareInp.value = '75';
  shareInp.dispatchEvent({ type: 'input' });
  assert.ok(sent.some((e) => e.payload?.patch?.peakHours?.quotaSharePct === 75));

  // 删除时段
  const delBtn = findAll(slotRows[0], (n) => n.getAttribute('data-setting') === 'peak-slot-remove')[0];
  delBtn.dispatchEvent({ type: 'click' });
  assert.equal(findAll(slotsWrap, (n) => n.getAttribute('data-setting') === 'peak-slot-row').length, 0);
  assert.equal(slotsWrap.lastChild, addBtn);

  sp.teardown();
});

test('bundled PawPaceEngine exposes peakHours helpers matching ESM outputs', () => {
  const { source } = bundleRendererSource();
  const sandbox = { window: {}, globalThis: {} };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);

  const eng = sandbox.__AGY_PAW_PACE_ENGINE__;
  assert.equal(typeof eng.getPeakSegmentsInRange, 'function');
  assert.equal(typeof eng.getAwakeBreakdown, 'function');
  assert.equal(typeof eng.buildWeeklyPaceWeighter, 'function');

  const opts = {
    sleep: { enabled: true, start: '00:00', end: '08:00' },
    peakHours: {
      enabled: true,
      quotaSharePct: 70,
      slots: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }],
    },
    tzOffsetMinutes: 0,
  };
  const weekEnd = SUN_00_UTC + WEEK_MS;
  const nowMs = SUN_00_UTC + 2 * DAY_MS + 12 * HOUR_MS;
  const esmRes = calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs, sleepOptions: opts });
  const bundledRes = eng.calculateWeeklyVirtualPct({ weekResetMs: weekEnd, nowMs, sleepOptions: opts });
  assert.ok(Math.abs(esmRes.virtualPct - bundledRes.virtualPct) < 1e-9);
});
