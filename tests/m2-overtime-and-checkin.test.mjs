import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_MS,
  HOUR_MS,
  calculateWeeklyVirtualPct,
  completeActiveCheckIn,
  createEmptyOvertimeState,
  detectQuotaResets,
  endOvertimeEarly,
  enqueueCheckIns,
  evaluateCheckInDrop,
  evaluatePoolPace,
  evaluateSleepStrike,
  reconcileOvertimeState,
  registerStrikeClick,
} from '../src/engine/index.mjs';

const TZ_UTC8 = 480;
const utc8 = (isoNoTz) => Date.parse(`${isoNoTz}+08:00`);

test('sleep strike triggers on work during sleep and unlocks overtime on 4 rapid clicks', () => {
  const sleep = { enabled: true, start: '00:00', end: '08:00' };
  let state = createEmptyOvertimeState();

  // 非睡眠期工作不触发罢工
  const awakeRes = evaluateSleepStrike({
    overtimeState: state,
    nowMs: utc8('2026-12-05T14:00:00'),
    sleepConfig: sleep,
    tzOffsetMinutes: TZ_UTC8,
    workDetected: true,
  });
  assert.equal(awakeRes.triggeredFirstTime, false);
  assert.equal(awakeRes.state.strike, null);

  // 01:00 睡眠期内工作 -> 触发罢工
  const tStrike = utc8('2026-12-05T01:00:00');
  const strikeRes = evaluateSleepStrike({
    overtimeState: state,
    nowMs: tStrike,
    sleepConfig: sleep,
    tzOffsetMinutes: TZ_UTC8,
    workDetected: true,
  });
  state = strikeRes.state;
  assert.equal(strikeRes.triggeredFirstTime, true);
  assert.equal(state.strike.active, true);

  // 第 1, 2 下在时间窗内，第 3 下超过 2000ms 重置为 1
  const c1 = registerStrikeClick({ overtimeState: state, nowMs: tStrike + 100, sleepConfig: sleep, tzOffsetMinutes: TZ_UTC8 });
  assert.equal(c1.intercepted, true);
  assert.equal(c1.clickCount, 1);
  assert.equal(c1.promptIndex, 0);

  const c2 = registerStrikeClick({ overtimeState: c1.state, nowMs: tStrike + 500, sleepConfig: sleep, tzOffsetMinutes: TZ_UTC8 });
  assert.equal(c2.clickCount, 2);
  assert.equal(c2.promptIndex, 1);

  const cExpired = registerStrikeClick({ overtimeState: c2.state, nowMs: tStrike + 4000, sleepConfig: sleep, tzOffsetMinutes: TZ_UTC8 });
  assert.equal(cExpired.clickCount, 1);

  // 快速完成第 2, 3, 4 下解锁加班
  const k2 = registerStrikeClick({ overtimeState: cExpired.state, nowMs: tStrike + 4300, sleepConfig: sleep, tzOffsetMinutes: TZ_UTC8 });
  const k3 = registerStrikeClick({ overtimeState: k2.state, nowMs: tStrike + 4600, sleepConfig: sleep, tzOffsetMinutes: TZ_UTC8 });
  assert.equal(k3.clickCount, 3);
  assert.equal(k3.promptIndex, 2);
  assert.equal(k3.unlocked, false);

  const k4 = registerStrikeClick({
    overtimeState: k3.state,
    nowMs: tStrike + 4900,
    sleepConfig: sleep,
    tzOffsetMinutes: TZ_UTC8,
    exemptMode: 'from_activation',
  });
  assert.equal(k4.unlocked, true);
  assert.equal(k4.state.strike, null);
  assert.equal(k4.state.overtime.active, true);

  // 下一周期睡眠自动恢复正常规则
  const nextNight = reconcileOvertimeState(k4.state, utc8('2026-12-06T00:10:00'), sleep, TZ_UTC8);
  assert.equal(nextNight.state.overtime.active, false);
  assert.equal(nextNight.sleepStatus.inEffectiveSleep, true);
});

test('overtime mode 1 (from_activation) guarantees zero jump while mode 2 (full_night) recalculates whole night', () => {
  const sleep = { enabled: true, start: '00:00', end: '08:00' };
  const weekReset = utc8('2026-12-08T00:00:00');
  const tActivate = utc8('2026-12-05T01:00:00');

  const beforeWeek = calculateWeeklyVirtualPct({
    weekResetMs: weekReset,
    nowMs: tActivate,
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });

  const baseStrike = evaluateSleepStrike({
    overtimeState: createEmptyOvertimeState(),
    nowMs: tActivate,
    sleepConfig: sleep,
    tzOffsetMinutes: TZ_UTC8,
    workDetected: true,
  }).state;

  // 方案 1：from_activation
  let s1 = baseStrike;
  for (let i = 0; i < 4; i++) {
    s1 = registerStrikeClick({
      overtimeState: s1,
      nowMs: tActivate + i * 100,
      sleepConfig: sleep,
      tzOffsetMinutes: TZ_UTC8,
      exemptMode: 'from_activation',
      currentVirtualWeekByPool: {
        gemini: { weekResetMs: weekReset, virtualPct: beforeWeek.virtualPct },
      },
    }).state;
  }

  const tUnlocked = tActivate + 300;
  const poolSnapshot = {
    poolId: 'gemini',
    weekly: { remainingPct: 60, resetMs: weekReset, disabled: false },
    fiveHour: { remainingPct: 100, resetMs: 0, unactivated: true, disabled: false },
  };
  const paceAtUnlock = evaluatePoolPace({
    pool: poolSnapshot,
    config: { sleep },
    overtimeState: s1,
    nowMs: tUnlocked,
    tzOffsetMinutes: TZ_UTC8,
  });

  // 激活瞬间 0 突跳（误差 < 1e-9）
  assert.ok(Math.abs(paceAtUnlock.weekly.virtualPct - beforeWeek.virtualPct) < 1e-9);

  // 加班期间 01:00 -> 04:00 恢复线性下降，且周重置终点严格归 0
  const paceAt4am = evaluatePoolPace({
    pool: poolSnapshot,
    config: { sleep },
    overtimeState: s1,
    nowMs: utc8('2026-12-05T04:00:00'),
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.ok(paceAt4am.weekly.virtualPct < paceAtUnlock.weekly.virtualPct);

  const paceAtEnd = evaluatePoolPace({
    pool: poolSnapshot,
    config: { sleep },
    overtimeState: s1,
    nowMs: weekReset,
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(paceAtEnd.weekly.virtualPct, 0);

  // 手动提前结束加班同样保持 0 突跳
  const ended = endOvertimeEarly({
    overtimeState: s1,
    nowMs: utc8('2026-12-05T04:00:00'),
    currentVirtualWeekByPool: {
      gemini: { weekResetMs: weekReset, virtualPct: paceAt4am.weekly.virtualPct },
    },
  });
  assert.equal(ended.ended, true);
  assert.equal(ended.state.overtime.active, false);
  const paceAfterEarlyEnd = evaluatePoolPace({
    pool: poolSnapshot,
    config: { sleep },
    overtimeState: ended.state,
    nowMs: utc8('2026-12-05T04:00:00'),
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.ok(Math.abs(paceAfterEarlyEnd.weekly.virtualPct - paceAt4am.weekly.virtualPct) < 1e-9);

  // 方案 2：full_night 豁免整晚 00:00~08:00，周总清醒时长增加 8h
  let s2 = baseStrike;
  for (let i = 0; i < 4; i++) {
    s2 = registerStrikeClick({
      overtimeState: s2,
      nowMs: tActivate + i * 100,
      sleepConfig: sleep,
      tzOffsetMinutes: TZ_UTC8,
      exemptMode: 'full_night',
    }).state;
  }
  const paceFullNight = evaluatePoolPace({
    pool: poolSnapshot,
    config: { sleep },
    overtimeState: s2,
    nowMs: tUnlocked,
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.ok(paceFullNight.weekly.virtualPct > beforeWeek.virtualPct);
});

test('online reset check-in skips offline resets, queues simultaneous resets, and verifies drop target', () => {
  const mkSnap = (r5h, rWk, rem5h = 50, remWk = 50, unactivated = false) => ({
    pools: [
      {
        poolId: 'gemini',
        fiveHour: { remainingPct: rem5h, resetMs: r5h, unactivated, disabled: false },
        weekly: { remainingPct: remWk, resetMs: rWk, disabled: false },
      },
    ],
    poolsById: {
      gemini: {
        poolId: 'gemini',
        fiveHour: { remainingPct: rem5h, resetMs: r5h, unactivated, disabled: false },
        weekly: { remainingPct: remWk, resetMs: rWk, disabled: false },
      },
    },
  });

  const prev = mkSnap(1_000_000, 10_000_000);
  const next = mkSnap(1_000_000 + 5 * HOUR_MS, 10_000_000 + 7 * DAY_MS, 100, 100, true);

  // 离线期间不补触发打卡
  assert.deepEqual(
    detectQuotaResets({ prevSnapshot: prev, nextSnapshot: next, isWindowOnline: false }),
    []
  );
  assert.deepEqual(
    detectQuotaResets({ prevSnapshot: null, nextSnapshot: next, isWindowOnline: true }),
    []
  );

  // 无消耗（100%）或未激活桶发生重置时不触发打卡
  const fullPrev = mkSnap(1_000_000, 10_000_000, 100, 100, false);
  assert.deepEqual(
    detectQuotaResets({ prevSnapshot: fullPrev, nextSnapshot: next, isWindowOnline: true, nowMs: 999 }),
    []
  );
  const unactivatedPrev = mkSnap(1_000_000, 10_000_000, 50, 100, true);
  assert.deepEqual(
    detectQuotaResets({ prevSnapshot: unactivatedPrev, nextSnapshot: next, isWindowOnline: true, nowMs: 999 }),
    []
  );

  // 在线且有消耗时同时重置：weekly 在前、5h 在后依次入队，并附带重置前余量
  const events = detectQuotaResets({ prevSnapshot: prev, nextSnapshot: next, isWindowOnline: true, nowMs: 999 });
  assert.deepEqual(
    events.map((e) => e.barType),
    ['weekly', '5h']
  );
  assert.equal(events[0].prevRemainingPct, 50);
  assert.equal(events[1].prevRemainingPct, 50);

  const enqueued = enqueueCheckIns([], events, { checkInEnabled: true });
  assert.equal(enqueued.queue.length, 2);

  // 关闭打卡开关则转为自动奔跑指令
  const autoRes = enqueueCheckIns([], events, { checkInEnabled: false });
  assert.equal(autoRes.queue.length, 0);
  assert.equal(autoRes.autoActions.length, 2);

  // 拖拽容差判定与完成出队（支持单步出队与 clearAll 全局单次打卡清空）
  assert.equal(evaluateCheckInDrop({ currentPct: 96, targetPct: 100, tolerancePct: 5 }).matched, true);
  assert.equal(evaluateCheckInDrop({ currentPct: 89, targetPct: 100, tolerancePct: 5 }).matched, false);

  const clearedAll = completeActiveCheckIn(enqueued.queue, enqueued.queue[0].id, { clearAll: true });
  assert.equal(clearedAll.completed.barType, 'weekly');
  assert.equal(clearedAll.remainingCount, 0);
  assert.deepEqual(clearedAll.queue, []);

  const step1 = completeActiveCheckIn(enqueued.queue);
  assert.equal(step1.completed.barType, 'weekly');
  assert.equal(step1.nextActive.barType, '5h');
  assert.equal(step1.remainingCount, 1);

  const step2 = completeActiveCheckIn(step1.queue);
  assert.equal(step2.completed.barType, '5h');
  assert.equal(step2.nextActive, null);
  assert.equal(step2.remainingCount, 0);
});

test('src/engine/*.mjs remains pure ECMAScript without node:* imports', () => {
  const engineDir = path.resolve('src', 'engine');
  const files = fs.readdirSync(engineDir).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.length >= 6);
  for (const file of files) {
    const content = fs.readFileSync(path.join(engineDir, file), 'utf8');
    assert.equal(/['"]node:[^'"]+['"]/.test(content), false, `${file} must not import node:* modules`);
  }
});
