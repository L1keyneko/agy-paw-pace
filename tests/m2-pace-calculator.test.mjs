import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_MS,
  HOUR_MS,
} from '../src/engine/sleep-schedule.mjs';
import {
  calculateFiveHourPace,
  calculateWeeklyVirtualPct,
  classifyPaceStatus,
  computeBarGeometry,
  countFutureFiveHourWindows,
  createFiveHourAnchor,
} from '../src/engine/pace-calculator.mjs';

const TZ_UTC8 = 480;
const utc8 = (isoNoTz) => Date.parse(`${isoNoTz}+08:00`);

test('calculateWeeklyVirtualPct smooths linearly and freezes during sleep', () => {
  const weekReset = utc8('2026-12-08T00:00:00');
  const sleep = { enabled: true, start: '00:00', end: '08:00' };

  // 起点 100%, 终点 0%
  assert.equal(
    calculateWeeklyVirtualPct({ weekResetMs: weekReset, nowMs: weekReset - 7 * DAY_MS }).virtualPct,
    100
  );
  assert.equal(
    calculateWeeklyVirtualPct({ weekResetMs: weekReset, nowMs: weekReset }).virtualPct,
    0
  );

  // 无睡眠 7 天 = 168h, 过 42h (1/4) -> 75%
  const noSleepQuarter = calculateWeeklyVirtualPct({
    weekResetMs: weekReset,
    nowMs: weekReset - 7 * DAY_MS + 42 * HOUR_MS,
    sleepOptions: { sleep: { enabled: false }, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.ok(Math.abs(noSleepQuarter.virtualPct - 75) < 1e-9);

  // 有 8h 睡眠：00:00 ~ 08:00 睡眠期内冻结，仍为 100%
  const inFirstSleep = calculateWeeklyVirtualPct({
    weekResetMs: weekReset,
    nowMs: utc8('2026-12-01T04:00:00'),
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.equal(inFirstSleep.virtualPct, 100);

  // 第 1 天清醒 8h（到 16:00），占周总清醒 112h 的 8/112 -> 余量 100 * (104/112)
  const after8hAwake = calculateWeeklyVirtualPct({
    weekResetMs: weekReset,
    nowMs: utc8('2026-12-01T16:00:00'),
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.ok(Math.abs(after8hAwake.virtualPct - (100 * 104) / 112) < 1e-9);
});

test('5h normal mode across sleep normalizes over awake hours and handles unactivated/all-sleep freeze', () => {
  const sleep = { enabled: true, start: '00:00', end: '08:00' };

  // 未激活态冻结 100%
  const unactivated = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: 0, unactivated: true },
    nowMs: utc8('2026-12-01T12:00:00'),
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.equal(unactivated.activated, false);
  assert.equal(unactivated.mode, 'unactivated');
  assert.equal(unactivated.virtualPct, 100);

  // 7.A.1 验证：23:00 开启 5h 窗口（reset 04:00），23:00~00:00 仅 1h 清醒
  const reset5h = utc8('2026-12-02T04:00:00');
  const fiveBucket = { remainingPct: 80, resetMs: reset5h, unactivated: false };
  const pace2330 = calculateFiveHourPace({
    fiveHourBucket: fiveBucket,
    nowMs: utc8('2026-12-01T23:30:00'),
    fiveHourMode: 'independent',
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.equal(pace2330.mode, 'normal');
  assert.ok(Math.abs(pace2330.virtualPct - 50) < 1e-9);

  const pace0000 = calculateFiveHourPace({
    fiveHourBucket: fiveBucket,
    nowMs: utc8('2026-12-02T00:00:00'),
    fiveHourMode: 'independent',
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.ok(Math.abs(pace0000.virtualPct - 0) < 1e-9);

  // 极端全睡眠 5h 窗口（01:00 ~ 06:00 全在 00:00~08:00 内）防除零冻结
  const allSleepPace = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: utc8('2026-12-02T06:00:00'), unactivated: false },
    nowMs: utc8('2026-12-02T03:00:00'),
    fiveHourMode: 'independent',
    sleepOptions: { sleep, tzOffsetMinutes: TZ_UTC8 },
  });
  assert.equal(allSleepPace.frozenAllSleep, true);
  assert.equal(allSleepPace.virtualPct, 100);
});

test('countFutureFiveHourWindows greedy simulation with and without sleep', () => {
  const t0 = utc8('2026-12-01T00:00:00');
  assert.equal(
    countFutureFiveHourWindows(t0, t0 + 10 * HOUR_MS, {
      sleep: { enabled: false },
      tzOffsetMinutes: TZ_UTC8,
    }),
    2
  );
  assert.equal(
    countFutureFiveHourWindows(t0, t0 + 11 * HOUR_MS, {
      sleep: { enabled: false },
      tzOffsetMinutes: TZ_UTC8,
    }),
    3
  );

  // 00:00~08:00 睡眠，一整天 24h 可开：08-13, 13-18, 18-23, 23-24 -> 4 个窗口
  assert.equal(
    countFutureFiveHourWindows(t0, t0 + 24 * HOUR_MS, {
      sleep: { enabled: true, start: '00:00', end: '08:00' },
      tzOffsetMinutes: TZ_UTC8,
    }),
    4
  );

  // 00:00~05:00 全在 00:00~08:00 睡眠内 -> 0 个窗口
  assert.equal(
    countFutureFiveHourWindows(t0, t0 + 5 * HOUR_MS, {
      sleep: { enabled: true, start: '00:00', end: '08:00' },
      tzOffsetMinutes: TZ_UTC8,
    }),
    0
  );
});

test('smart converted vs fallback normal, calibrating, independent, and mid-window restart inference', () => {
  const tStart = utc8('2026-12-01T10:00:00');
  const reset5h = tStart + 5 * HOUR_MS; // 15:00
  const resetWeek = tStart + 25 * HOUR_MS; // 剩余 25h（本轮 5h + 4 个后续窗口 = 5 轮）
  const noSleep = { sleep: { enabled: false }, tzOffsetMinutes: TZ_UTC8 };

  // k=4, 最大可耗尽 W_max_burn = 100/4 + 4*(100/4) = 125%
  // Case A1: 周余量低于周虚拟余量（距周末 84h -> vWeek0 = 50%，rWeek0 = 40% 无富裕）-> 按周余量均匀换算
  const resetWeekHalf = tStart + 84 * HOUR_MS; // 整周 168h 的一半 -> vWeek0 = 50%
  const anchorNoSurplus = createFiveHourAnchor({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 40, resetMs: resetWeekHalf },
    nowMs: tStart,
    kPool: 4,
    isCalibrated: true,
  });
  // 无周空余：S0 = min(100, 40*4) = 100; U_budget = (40/84)*5*4 = 200/21
  const expectedNoSurplusMid = 100 - ((40 / 84) * 5 * 4) * 0.5;
  const convertedMid = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 80, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 35, resetMs: resetWeekHalf },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
    anchor: anchorNoSurplus,
  });
  assert.equal(convertedMid.mode, 'converted');
  assert.equal(convertedMid.startPct, 100);
  assert.ok(Math.abs(convertedMid.virtualPct - expectedNoSurplusMid) < 1e-9);

  // 中途重启无缓存锚点：按 rem5h=80, remWk=35, k=4 反推 rWeek0 = 35 + (100-80)/4 = 40 -> 与起点启动 0 差异
  const restartedMid = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 80, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 35, resetMs: resetWeekHalf },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(restartedMid.anchor.inferredStart, true);
  assert.ok(Math.abs(restartedMid.virtualPct - convertedMid.virtualPct) < 1e-9);

  // Case A2: 周额度有空余（vWeek0 = 50%，rWeek0 = 60% -> 空余 ΔW = 10%，k=4 -> 折算 40% 到 5h 起点）
  const surplusStart = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 60, resetMs: resetWeekHalf },
    nowMs: tStart,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(surplusStart.mode, 'converted');
  assert.ok(Math.abs(surplusStart.startPct - 60) < 1e-9);
  assert.ok(Math.abs(surplusStart.virtualPct - 60) < 1e-9);
  // 过 2.5h 后，虚拟配速按正常周速率 (50/84)*5*4 继续前进一半 -> 60 - (50/84)*2.5*4
  const expectedSurplusMid = 60 - (50 / 84) * 2.5 * 4;
  const surplusMid = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 80, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 55, resetMs: resetWeekHalf },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.ok(Math.abs(surplusMid.virtualPct - expectedSurplusMid) < 1e-9);

  // Case A3: 周空余超过整条 5h 跑道（距周末 25h -> vWeek0 ≈ 14.88%，rWeek0 = 50% -> ΔW*4 > 100%）-> 起点即为 0%
  const hugeSurplus = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 50, resetMs: resetWeek },
    nowMs: tStart,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(hugeSurplus.mode, 'converted');
  assert.equal(hugeSurplus.startPct, 0);
  assert.equal(hugeSurplus.virtualPct, 0);

  // Case B: 周余量 90%，后续只有 1 个 5h 窗口（共 10h）-> W_max_burn = 25 + 25 = 50% <= 90% -> 回落 normal
  const fallbackNormal = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 90, resetMs: tStart + 10 * HOUR_MS },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(fallbackNormal.mode, 'normal');
  assert.equal(fallbackNormal.fallbackFromSmart, true);
  assert.ok(Math.abs(fallbackNormal.virtualPct - 50) < 1e-9);

  // Case C: 独立模式强制 normal；calibrating 使用默认 k=4 进行换算与周上限封顶，样本达标后切换新 k
  const independent = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 10, resetMs: resetWeek },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 4,
    isCalibrated: true,
    fiveHourMode: 'independent',
    sleepOptions: noSleep,
  });
  assert.equal(independent.mode, 'normal');
  assert.equal(independent.hasWeeklyCap, true);
  assert.equal(independent.weeklyCapPct, 40);

  const calibrating = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 10, resetMs: resetWeek },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: null,
    isCalibrated: false,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(calibrating.mode, 'converted');
  assert.equal(calibrating.hasWeeklyCap, true);
  assert.equal(calibrating.weeklyCapPct, 40);
  // 默认 k=4: S0=40, paceBudget=(10/25)*5*4=8, 过半 2.5h -> 40 - 4 = 36
  assert.ok(Math.abs(calibrating.virtualPct - 36) < 1e-9);

  // 样本足够后使用新 k=6: weeklyCapPct=60, S0=60, paceBudget=(10/25)*5*6=12, 过半 -> 54
  const afterCalibrated = calculateFiveHourPace({
    fiveHourBucket: { remainingPct: 100, resetMs: reset5h, unactivated: false },
    weeklyBucket: { remainingPct: 10, resetMs: resetWeek },
    nowMs: tStart + 2.5 * HOUR_MS,
    kPool: 6,
    isCalibrated: true,
    fiveHourMode: 'smart',
    sleepOptions: noSleep,
  });
  assert.equal(afterCalibrated.mode, 'converted');
  assert.equal(afterCalibrated.weeklyCapPct, 60);
  assert.ok(Math.abs(afterCalibrated.virtualPct - 54) < 1e-9);
});

test('computeBarGeometry mirrors standard vs right_aligned and classifyPaceStatus covers all tiers', () => {
  const stdOver = computeBarGeometry({
    actualPct: 40,
    virtualPct: 60,
    weeklyCapPct: 80,
    direction: 'standard',
  });
  const rightOver = computeBarGeometry({
    actualPct: 40,
    virtualPct: 60,
    weeklyCapPct: 80,
    direction: 'right_aligned',
  });

  // 标准余量条: fill [0, 40], overspend [40, 20], cap [80, 20], pet=40 facing left
  assert.deepEqual(stdOver.fill, { leftPct: 0, widthPct: 40 });
  assert.deepEqual(stdOver.overspend, { leftPct: 40, widthPct: 20 });
  assert.deepEqual(stdOver.weeklyCap, { leftPct: 80, widthPct: 20 });
  assert.equal(stdOver.petPct, 40);
  assert.equal(stdOver.petFacing, 'left');
  assert.equal(stdOver.checkInTargetPct, 100);

  // 右对齐镜像: fill [60, 40], overspend [40, 20], cap [0, 20], pet=60 facing right
  assert.deepEqual(rightOver.fill, { leftPct: 60, widthPct: 40 });
  assert.deepEqual(rightOver.overspend, { leftPct: 40, widthPct: 20 });
  assert.deepEqual(rightOver.weeklyCap, { leftPct: 0, widthPct: 20 });
  assert.equal(rightOver.petPct, 60);
  assert.equal(rightOver.petFacing, 'right');
  assert.equal(rightOver.checkInTargetPct, 0);

  // 富裕态镜像
  const stdSurplus = computeBarGeometry({ actualPct: 75, virtualPct: 50, direction: 'standard' });
  const rightSurplus = computeBarGeometry({ actualPct: 75, virtualPct: 50, direction: 'right_aligned' });
  assert.deepEqual(stdSurplus.surplus, { leftPct: 50, widthPct: 25 });
  assert.deepEqual(rightSurplus.surplus, { leftPct: 25, widthPct: 25 });

  assert.equal(classifyPaceStatus({ activated: false, actualPct: 100, virtualPct: 100 }).bubbleCategory, 'idle');
  assert.equal(classifyPaceStatus({ actualPct: 8, virtualPct: 50 }).bubbleCategory, 'critical');
  assert.equal(classifyPaceStatus({ actualPct: 52, virtualPct: 50 }).bubbleCategory, 'onPace');
  assert.equal(classifyPaceStatus({ actualPct: 65, virtualPct: 50 }).bubbleCategory, 'slacking');
  assert.equal(classifyPaceStatus({ actualPct: 40, virtualPct: 50 }).bubbleCategory, 'mildOver');
  assert.equal(classifyPaceStatus({ actualPct: 20, virtualPct: 50 }).bubbleCategory, 'heavyOver');
});
