import { awakeDuration, getAwakeBreakdown, getNextWakeTime } from './sleep-schedule.mjs';
import { DEFAULT_FALLBACK_K } from './calibration.mjs';

export const FIVE_HOUR_MS = 5 * 3_600_000;
export const WEEK_MS = 7 * 24 * 3_600_000;
export const ON_PACE_TOLERANCE_PCT = 3;
export const HEAVY_OVER_THRESHOLD_PCT = 20;

export function clampPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/**
 * 构造周周期内的加权有效时间度量器：
 * - 当绝好调时间开启且周内同时存在绝好调时长 (peakMs > 0) 与普通清醒时长 (normalAwakeMs > 0) 时，
 *   绝好调时段总权重为 quotaSharePct/100，普通清醒时段总权重为 1 - quotaSharePct/100；
 * - 否则退化为原始均匀清醒时长 awakeDuration。
 */
export function buildWeeklyPaceWeighter(tWeekStart, tWeekEnd, sleepOptions = {}) {
  const peakHours = sleepOptions && sleepOptions.peakHours;
  if (!peakHours || !peakHours.enabled) {
    return {
      isWeighted: false,
      measure: (a, b) => awakeDuration(a, b, sleepOptions),
    };
  }

  const weekBd = getAwakeBreakdown(tWeekStart, tWeekEnd, sleepOptions);
  if (weekBd.peakMs <= 0 || weekBd.normalAwakeMs <= 0) {
    return {
      isWeighted: false,
      measure: (a, b) => awakeDuration(a, b, sleepOptions),
    };
  }

  const share = clampPct(peakHours.quotaSharePct ?? 50) / 100;
  const peakWeight = share / weekBd.peakMs;
  const normalWeight = (1 - share) / weekBd.normalAwakeMs;

  return {
    isWeighted: true,
    share,
    peakWeight,
    normalWeight,
    measure: (a, b) => {
      const bd = getAwakeBreakdown(a, b, sleepOptions);
      return bd.peakMs * peakWeight + bd.normalAwakeMs * normalWeight;
    },
  };
}

/**
 * 计算周额度虚拟余量（实时线性平滑）。
 */
export function calculateWeeklyVirtualPct({
  weekResetMs,
  nowMs = Date.now(),
  sleepOptions = {},
  weekAnchor = null,
} = {}) {
  const resetMs = Number(weekResetMs || 0);
  if (!Number.isFinite(resetMs) || resetMs <= 0) {
    return {
      valid: false,
      virtualPct: 100,
      totalAwakeMs: 0,
      elapsedAwakeMs: 0,
      anchored: false,
    };
  }

  const tWeekStart = resetMs - WEEK_MS;
  const tWeekEnd = resetMs;

  if (nowMs <= tWeekStart) {
    const totalAwakeMs = awakeDuration(tWeekStart, tWeekEnd, sleepOptions);
    return { valid: true, virtualPct: 100, totalAwakeMs, elapsedAwakeMs: 0, anchored: false };
  }
  if (nowMs >= tWeekEnd) {
    const totalAwakeMs = awakeDuration(tWeekStart, tWeekEnd, sleepOptions);
    return { valid: true, virtualPct: 0, totalAwakeMs, elapsedAwakeMs: totalAwakeMs, anchored: false };
  }

  const weighter = buildWeeklyPaceWeighter(tWeekStart, tWeekEnd, sleepOptions);

  if (
    weekAnchor &&
    Number(weekAnchor.weekResetMs) === resetMs &&
    Number.isFinite(weekAnchor.anchorMs) &&
    Number.isFinite(weekAnchor.virtualPct) &&
    nowMs >= weekAnchor.anchorMs &&
    weekAnchor.anchorMs < tWeekEnd
  ) {
    const anchorPct = clampPct(weekAnchor.virtualPct);
    const totalAwakeMs = awakeDuration(weekAnchor.anchorMs, tWeekEnd, sleepOptions);
    const elapsedAwakeMs = awakeDuration(weekAnchor.anchorMs, nowMs, sleepOptions);
    const totalWeight = weighter.measure(weekAnchor.anchorMs, tWeekEnd);
    const elapsedWeight = weighter.measure(weekAnchor.anchorMs, nowMs);
    const virtualPct =
      totalWeight <= 0 ? anchorPct : clampPct(anchorPct * (1 - elapsedWeight / totalWeight));
    return {
      valid: true,
      virtualPct,
      totalAwakeMs,
      elapsedAwakeMs,
      anchored: true,
    };
  }

  const totalAwakeMs = awakeDuration(tWeekStart, tWeekEnd, sleepOptions);
  const elapsedAwakeMs = awakeDuration(tWeekStart, nowMs, sleepOptions);
  const totalWeight = weighter.measure(tWeekStart, tWeekEnd);
  const elapsedWeight = weighter.measure(tWeekStart, nowMs);
  const virtualPct =
    totalWeight <= 0 ? 100 : clampPct(100 * (1 - elapsedWeight / totalWeight));

  return {
    valid: true,
    virtualPct,
    totalAwakeMs,
    elapsedAwakeMs,
    anchored: false,
  };
}

/**
 * 贪心模拟计算 tStartMs 到 tWeekEndMs 之间最多还能新开的 5h 窗口数。
 * 若前一个窗口终点落在有效睡眠期内，下一窗口顺延至起床时刻开启。
 */
export function countFutureFiveHourWindows(tStartMs, tWeekEndMs, sleepOptions = {}) {
  if (!Number.isFinite(tStartMs) || !Number.isFinite(tWeekEndMs) || tWeekEndMs <= tStartMs) {
    return 0;
  }

  let cursor = tStartMs;
  let count = 0;
  for (let guard = 0; guard < 64 && cursor < tWeekEndMs; guard++) {
    const wake = getNextWakeTime(cursor, sleepOptions);
    if (wake === null || wake >= tWeekEndMs) break;
    const winEnd = Math.min(wake + FIVE_HOUR_MS, tWeekEndMs);
    if (awakeDuration(wake, winEnd, sleepOptions) > 0) {
      count += 1;
    }
    if (winEnd <= cursor) break;
    cursor = winEnd;
  }
  return count;
}

/**
 * 为 5h 窗口生成锚点；若中途启动则按有效 kPool（未校准时回退默认比例）反推窗口起点周余量避免虚拟条跳变。
 */
export function createFiveHourAnchor({
  fiveHourBucket,
  weeklyBucket,
  nowMs = Date.now(),
  kPool = null,
  isCalibrated = false,
  fromOvertime = false,
  startVirtualPct = null,
} = {}) {
  if (!fiveHourBucket || fiveHourBucket.unactivated || !Number.isFinite(fiveHourBucket.resetMs) || fiveHourBucket.resetMs <= 0) {
    return null;
  }

  const reset5hMs = Number(fiveHourBucket.resetMs);
  const weekResetMs = weeklyBucket && Number.isFinite(weeklyBucket.resetMs) ? Number(weeklyBucket.resetMs) : 0;
  const t5hStart = reset5hMs - FIVE_HOUR_MS;
  const rem5h = Number.isFinite(fiveHourBucket.remainingPct) ? clampPct(fiveHourBucket.remainingPct) : 100;
  const hasWeekRem = Boolean(weeklyBucket && Number.isFinite(weeklyBucket.remainingPct));
  const remWeek = hasWeekRem ? clampPct(weeklyBucket.remainingPct) : null;
  const effectiveK = Number.isFinite(kPool) && kPool > 0 ? kPool : DEFAULT_FALLBACK_K;

  if (fromOvertime) {
    return {
      reset5hMs,
      weekResetMs,
      anchorMs: nowMs,
      r5h0Pct: rem5h,
      rWeek0Pct: remWeek,
      fromOvertime: true,
      startVirtualPct: clampPct(startVirtualPct ?? rem5h),
      inferredStart: false,
    };
  }

  let rWeek0Pct = remWeek;
  let inferredStart = false;
  if (rem5h < 100 - 1e-6 && Number.isFinite(effectiveK) && effectiveK > 0 && remWeek !== null) {
    rWeek0Pct = Math.min(100, remWeek + (100 - rem5h) / effectiveK);
    inferredStart = true;
  }

  return {
    reset5hMs,
    weekResetMs,
    anchorMs: t5hStart,
    r5h0Pct: 100,
    rWeek0Pct,
    fromOvertime: false,
    startVirtualPct: 100,
    inferredStart,
  };
}

/**
 * 计算 5h 额度虚拟余量、模式判定（normal/converted/unactivated）与周上限封顶。
 */
export function calculateFiveHourPace({
  fiveHourBucket,
  weeklyBucket = null,
  nowMs = Date.now(),
  kPool = null,
  isCalibrated = false,
  fiveHourMode = 'smart',
  sleepOptions = {},
  anchor = null,
  weekAnchor = null,
} = {}) {
  const effectiveK =
    isCalibrated && Number.isFinite(kPool) && kPool > 0
      ? kPool
      : Number.isFinite(kPool) && kPool > 0
        ? kPool
        : DEFAULT_FALLBACK_K;
  const hasEffectiveK = Number.isFinite(effectiveK) && effectiveK > 0;
  const hasWeekRem = Boolean(weeklyBucket && Number.isFinite(weeklyBucket.remainingPct));
  const weeklyCapPct =
    hasEffectiveK && hasWeekRem ? clampPct(weeklyBucket.remainingPct * effectiveK) : 100;
  const hasWeeklyCap = hasEffectiveK && weeklyCapPct < 100 - 1e-6;

  if (
    !fiveHourBucket ||
    fiveHourBucket.unactivated ||
    !Number.isFinite(fiveHourBucket.resetMs) ||
    fiveHourBucket.resetMs <= 0
  ) {
    return {
      activated: false,
      mode: 'unactivated',
      virtualPct: 100,
      startPct: 100,
      budgetPct: 0,
      weeklyCapPct,
      hasWeeklyCap,
      effectiveAwakeMs: 0,
      elapsedAwakeMs: 0,
      futureWindows: 0,
      maxBurnWeekPct: null,
      frozenAllSleep: false,
      fallbackFromSmart: false,
      anchor: null,
    };
  }

  const effectiveAnchor =
    anchor && Number(anchor.reset5hMs) === Number(fiveHourBucket.resetMs)
      ? anchor
      : createFiveHourAnchor({
          fiveHourBucket,
          weeklyBucket,
          nowMs,
          kPool: effectiveK,
          isCalibrated,
        });

  const reset5hMs = Number(fiveHourBucket.resetMs);
  const weekResetMs =
    weeklyBucket && Number.isFinite(weeklyBucket.resetMs) && weeklyBucket.resetMs > 0
      ? Number(weeklyBucket.resetMs)
      : 0;
  const t1 = weekResetMs > 0 ? Math.min(reset5hMs, weekResetMs) : reset5hMs;
  const tAnchor = Number(effectiveAnchor.anchorMs);

  const effectiveAwakeMs = awakeDuration(tAnchor, t1, sleepOptions);
  const clampedNow = Math.min(Math.max(nowMs, tAnchor), t1);
  const elapsedAwakeMs = awakeDuration(tAnchor, clampedNow, sleepOptions);

  let mode = 'normal';
  let fallbackFromSmart = false;
  let futureWindows = 0;
  let maxBurnWeekPct = null;

  const canEvaluateSmart =
    fiveHourMode === 'smart' &&
    hasEffectiveK &&
    weekResetMs > 0 &&
    Number.isFinite(effectiveAnchor.rWeek0Pct);

  if (canEvaluateSmart) {
    futureWindows = weekResetMs > t1 ? countFutureFiveHourWindows(t1, weekResetMs, sleepOptions) : 0;
    const r5h0 = clampPct(effectiveAnchor.r5h0Pct);
    const rWeek0 = clampPct(effectiveAnchor.rWeek0Pct);
    maxBurnWeekPct = r5h0 / effectiveK + futureWindows * (100 / effectiveK);
    if (rWeek0 >= maxBurnWeekPct) {
      mode = 'normal';
      fallbackFromSmart = true;
    } else {
      mode = 'converted';
    }
  }

  const weighter =
    weekResetMs > 0
      ? buildWeeklyPaceWeighter(weekResetMs - WEEK_MS, weekResetMs, sleepOptions)
      : null;

  let startPct = effectiveAnchor.fromOvertime ? clampPct(effectiveAnchor.startVirtualPct) : 100;
  let budgetPct = startPct;

  if (mode === 'converted') {
    const rWeek0 = clampPct(effectiveAnchor.rWeek0Pct);
    const totalWeekWeight = weighter
      ? weighter.measure(tAnchor, weekResetMs)
      : awakeDuration(tAnchor, weekResetMs, sleepOptions);
    const windowWeight = weighter ? weighter.measure(tAnchor, t1) : effectiveAwakeMs;
    const weekAtAnchor = calculateWeeklyVirtualPct({
      weekResetMs,
      nowMs: tAnchor,
      sleepOptions,
      weekAnchor,
    });
    const vWeek0 = weekAtAnchor.valid ? clampPct(weekAtAnchor.virtualPct) : rWeek0;
    const weekSurplus0 = Math.max(0, rWeek0 - vWeek0);
    const baseWeekPct = Math.min(rWeek0, vWeek0);
    if (!effectiveAnchor.fromOvertime) {
      const startCapPct = Math.min(100, rWeek0 * effectiveK);
      startPct = clampPct(startCapPct - weekSurplus0 * effectiveK);
    }
    const paceBudget =
      totalWeekWeight > 0 ? (baseWeekPct / totalWeekWeight) * windowWeight * effectiveK : startPct;
    budgetPct = Math.min(startPct, paceBudget);
  }

  const frozenAllSleep = effectiveAwakeMs <= 0;
  let progress = 0;
  if (!frozenAllSleep) {
    if (weighter && weighter.isWeighted) {
      const windowWeight = weighter.measure(tAnchor, t1);
      const elapsedWeight = weighter.measure(tAnchor, clampedNow);
      if (windowWeight > 0) {
        progress = elapsedWeight / windowWeight;
      } else {
        progress = mode === 'converted' ? 0 : elapsedAwakeMs / effectiveAwakeMs;
      }
    } else {
      progress = elapsedAwakeMs / effectiveAwakeMs;
    }
  }
  const virtualPct = frozenAllSleep
    ? clampPct(startPct)
    : clampPct(startPct - budgetPct * progress);

  return {
    activated: true,
    mode,
    virtualPct,
    startPct,
    budgetPct,
    weeklyCapPct,
    hasWeeklyCap,
    effectiveAwakeMs,
    elapsedAwakeMs,
    futureWindows,
    maxBurnWeekPct,
    frozenAllSleep,
    fallbackFromSmart,
    anchor: effectiveAnchor,
  };
}

/**
 * 判定进度条配速状态（超支/富裕/待机/告急/台词分类）。
 */
export function classifyPaceStatus({
  actualPct,
  virtualPct,
  activated = true,
  weeklyCapPct = 100,
  hasWeeklyCap = false,
  lowQuotaThresholdPct = 10,
  isCalibrating = false,
} = {}) {
  const rawActual = clampPct(actualPct);
  const cap = clampPct(weeklyCapPct);
  const effectiveActualPct = hasWeeklyCap ? Math.min(rawActual, cap) : rawActual;
  const vPct = clampPct(virtualPct);
  const diffPct = effectiveActualPct - vPct;
  const hitWeeklyCap = Boolean(hasWeeklyCap && rawActual >= cap - 1e-6);
  const isCritical = Boolean(
    activated &&
      ((lowQuotaThresholdPct > 0 && effectiveActualPct <= lowQuotaThresholdPct) || hitWeeklyCap)
  );

  const visualState = !activated ? 'idle' : diffPct < 0 ? 'over' : 'surplus';

  let bubbleCategory;
  if (!activated) {
    bubbleCategory = 'idle';
  } else if (isCritical) {
    bubbleCategory = 'critical';
  } else if (Math.abs(diffPct) <= ON_PACE_TOLERANCE_PCT) {
    bubbleCategory = 'onPace';
  } else if (diffPct > ON_PACE_TOLERANCE_PCT) {
    bubbleCategory = 'slacking';
  } else if (diffPct < -HEAVY_OVER_THRESHOLD_PCT) {
    bubbleCategory = 'heavyOver';
  } else {
    bubbleCategory = 'mildOver';
  }

  return {
    activated,
    rawActualPct: rawActual,
    effectiveActualPct,
    virtualPct: vPct,
    diffPct,
    hitWeeklyCap,
    isCritical,
    isCalibrating: Boolean(isCalibrating),
    visualState,
    bubbleCategory,
  };
}

/**
 * 计算进度条各视觉区段与宠物锚点百分比坐标（支持标准余量条与方案 2 右对齐余量条）。
 */
export function computeBarGeometry({
  actualPct,
  virtualPct,
  weeklyCapPct = 100,
  direction = 'standard',
} = {}) {
  const actual = clampPct(actualPct);
  const virtual = clampPct(virtualPct);
  const cap = clampPct(weeklyCapPct);
  const effectiveActual = Math.min(actual, cap);
  const hasCapZone = cap < 100 - 1e-6;
  const isRightAligned = direction === 'right_aligned';

  if (!isRightAligned) {
    // 方案 1：标准余量条（左 0% -> 右 100%，消耗从右往左缩）
    const overspend =
      effectiveActual < virtual
        ? { leftPct: effectiveActual, widthPct: virtual - effectiveActual }
        : null;
    const surplus =
      effectiveActual > virtual
        ? { leftPct: virtual, widthPct: effectiveActual - virtual }
        : null;
    const weeklyCap = hasCapZone ? { leftPct: cap, widthPct: 100 - cap } : null;

    return {
      direction: 'standard',
      fill: { leftPct: 0, widthPct: effectiveActual },
      overspend,
      surplus,
      weeklyCap,
      virtualTickPct: virtual,
      petPct: effectiveActual,
      petFacing: 'left',
      checkInTargetPct: 100,
    };
  }

  // 方案 2：右对齐余量条（左 100% 满血 -> 右 0% 耗尽，消耗从左往右掏空，与方案 1 水平镜像）
  const overspend =
    effectiveActual < virtual
      ? { leftPct: 100 - virtual, widthPct: virtual - effectiveActual }
      : null;
  const surplus =
    effectiveActual > virtual
      ? { leftPct: 100 - effectiveActual, widthPct: effectiveActual - virtual }
      : null;
  const weeklyCap = hasCapZone ? { leftPct: 0, widthPct: 100 - cap } : null;

  return {
    direction: 'right_aligned',
    fill: { leftPct: 100 - effectiveActual, widthPct: effectiveActual },
    overspend,
    surplus,
    weeklyCap,
    virtualTickPct: 100 - virtual,
    petPct: 100 - effectiveActual,
    petFacing: 'right',
    checkInTargetPct: 0,
  };
}
