export * from './sleep-schedule.mjs';
export * from './calibration.mjs';
export * from './overtime.mjs';
export * from './pace-calculator.mjs';
export * from './reset-checkin.mjs';
export * from './md3-pill-palette.mjs';
export * from './burn-forecast.mjs';

import { DEFAULT_FALLBACK_K, createEmptyPoolCalibration, recomputePoolCalibration } from './calibration.mjs';
import { getActiveExemptRanges, reconcileOvertimeState } from './overtime.mjs';
import {
  calculateFiveHourPace,
  calculateWeeklyVirtualPct,
  clampPct,
  classifyPaceStatus,
  computeBarGeometry,
} from './pace-calculator.mjs';

/**
 * 聚合计算单个配额池的周/5h 虚拟余量、状态分类与进度条几何坐标。
 */
export function evaluatePoolPace({
  pool,
  calibrationPool = null,
  config = {},
  overtimeState = null,
  fiveHourAnchor = null,
  nowMs = Date.now(),
  tzOffsetMinutes,
} = {}) {
  const poolId = (pool && pool.poolId) || 'gemini';
  const sleep = config.sleep || { enabled: false };
  const peakHours = config.peakHours || { enabled: false, quotaSharePct: 50, slots: [] };
  const direction = config.barDirection === 'right_aligned' ? 'right_aligned' : 'standard';
  const fiveHourMode = config.fiveHourMode === 'independent' ? 'independent' : 'smart';
  const lowQuotaThresholdPct = Number.isFinite(Number(config.lowQuotaThresholdPct))
    ? Number(config.lowQuotaThresholdPct)
    : 10;

  const cal = recomputePoolCalibration(calibrationPool || createEmptyPoolCalibration());
  const isCalibrated = cal.status === 'calibrated' && Number.isFinite(cal.k) && cal.k > 0;
  const kPool = isCalibrated ? cal.k : DEFAULT_FALLBACK_K;

  const reconciled = reconcileOvertimeState(overtimeState, nowMs, sleep, tzOffsetMinutes);
  const exemptRanges = getActiveExemptRanges(reconciled.state, nowMs);
  const sleepOptions = { sleep, exemptRanges, peakHours, tzOffsetMinutes };

  const weeklyBucket = pool && pool.weekly ? pool.weekly : null;
  const fiveHourBucket = pool && pool.fiveHour ? pool.fiveHour : null;

  const weekAnchor =
    reconciled.state.overtime?.weekAnchorsByPool && reconciled.state.overtime.weekAnchorsByPool[poolId]
      ? reconciled.state.overtime.weekAnchorsByPool[poolId]
      : null;

  const weeklyActual =
    weeklyBucket && Number.isFinite(weeklyBucket.remainingPct)
      ? clampPct(weeklyBucket.remainingPct)
      : 100;
  const weeklyCalc = calculateWeeklyVirtualPct({
    weekResetMs: weeklyBucket ? weeklyBucket.resetMs : 0,
    nowMs,
    sleepOptions,
    weekAnchor,
  });
  const weeklyStatus = classifyPaceStatus({
    actualPct: weeklyActual,
    virtualPct: weeklyCalc.virtualPct,
    activated: Boolean(weeklyBucket && weeklyBucket.resetMs > 0),
    weeklyCapPct: 100,
    hasWeeklyCap: false,
    lowQuotaThresholdPct,
    isCalibrating: !isCalibrated,
  });
  const weeklyGeometry = computeBarGeometry({
    actualPct: weeklyActual,
    virtualPct: weeklyCalc.virtualPct,
    weeklyCapPct: 100,
    direction,
  });

  const fiveHourActual =
    fiveHourBucket && Number.isFinite(fiveHourBucket.remainingPct)
      ? clampPct(fiveHourBucket.remainingPct)
      : 100;
  const fiveHourCalc = calculateFiveHourPace({
    fiveHourBucket,
    weeklyBucket,
    nowMs,
    kPool,
    isCalibrated,
    fiveHourMode,
    sleepOptions,
    anchor: fiveHourAnchor,
    weekAnchor,
  });
  const fiveHourStatus = classifyPaceStatus({
    actualPct: fiveHourActual,
    virtualPct: fiveHourCalc.virtualPct,
    activated: fiveHourCalc.activated,
    weeklyCapPct: fiveHourCalc.weeklyCapPct,
    hasWeeklyCap: fiveHourCalc.hasWeeklyCap,
    lowQuotaThresholdPct,
    isCalibrating: !isCalibrated,
  });
  const fiveHourGeometry = computeBarGeometry({
    actualPct: fiveHourActual,
    virtualPct: fiveHourCalc.virtualPct,
    weeklyCapPct: fiveHourCalc.hasWeeklyCap ? fiveHourCalc.weeklyCapPct : 100,
    direction,
  });

  return {
    poolId,
    isCalibrating: !isCalibrated,
    usingDefaultK: !isCalibrated,
    kPool,
    calibrationStatus: cal.status,
    sleepStatus: reconciled.sleepStatus,
    overtimeActive: Boolean(reconciled.state.overtime && reconciled.state.overtime.active),
    strikeActive: Boolean(reconciled.state.strike && reconciled.state.strike.active),
    weekly: {
      actualPct: weeklyActual,
      virtualPct: weeklyCalc.virtualPct,
      resetMs: weeklyBucket ? Number(weeklyBucket.resetMs || 0) : 0,
      valid: weeklyCalc.valid,
      anchored: weeklyCalc.anchored,
      status: weeklyStatus,
      geometry: weeklyGeometry,
    },
    fiveHour: {
      actualPct: fiveHourActual,
      virtualPct: fiveHourCalc.virtualPct,
      resetMs: fiveHourBucket ? Number(fiveHourBucket.resetMs || 0) : 0,
      activated: fiveHourCalc.activated,
      mode: fiveHourCalc.mode,
      weeklyCapPct: fiveHourCalc.weeklyCapPct,
      hasWeeklyCap: fiveHourCalc.hasWeeklyCap,
      frozenAllSleep: fiveHourCalc.frozenAllSleep,
      fallbackFromSmart: fiveHourCalc.fallbackFromSmart,
      anchor: fiveHourCalc.anchor,
      status: fiveHourStatus,
      geometry: fiveHourGeometry,
    },
  };
}
