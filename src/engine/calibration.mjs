export const DEFAULT_MIN_RATIO = 1;
export const DEFAULT_MAX_RATIO = 25;
export const DEFAULT_MIN_WEEK_DELTA_PCT = 0.5;
export const DEFAULT_FALLBACK_K = 4;
export const DEFAULT_DELTA_EPSILON_PCT = 1e-6;
export const DEFAULT_MAX_SAMPLES = 50;
export const DEFAULT_RESET_TOLERANCE_MS = 60_000;

/**
 * 创建空的单池动态校准记录。
 */
export function createEmptyPoolCalibration() {
  return {
    samples: [],
    sumDelta5hPct: 0,
    sumDeltaWeekPct: 0,
    k: null,
    persistedK: null,
    provisionalK: null,
    status: 'calibrating',
    sampleCount: 0,
    rejectedCount: 0,
    lastSampleAtMs: 0,
    lastRejectReason: '',
  };
}

function cloneCalibrationDoc(doc) {
  const pools = {};
  if (doc && typeof doc.pools === 'object' && doc.pools !== null) {
    for (const [poolId, entry] of Object.entries(doc.pools)) {
      if (!entry || typeof entry !== 'object') continue;
      pools[poolId] = {
        ...createEmptyPoolCalibration(),
        ...entry,
        samples: Array.isArray(entry.samples) ? entry.samples.map((s) => ({ ...s })) : [],
      };
    }
  }
  return {
    schemaVersion: 1,
    pools,
  };
}

/**
 * 根据累计有效样本重算单池动态换算比例 k_pool 与校准状态。
 */
export function recomputePoolCalibration(
  poolCal,
  { minWeekDeltaPct = DEFAULT_MIN_WEEK_DELTA_PCT, maxSamples = DEFAULT_MAX_SAMPLES } = {}
) {
  const next = {
    ...createEmptyPoolCalibration(),
    ...(poolCal && typeof poolCal === 'object' ? poolCal : {}),
    samples: Array.isArray(poolCal?.samples) ? poolCal.samples.map((s) => ({ ...s })) : [],
  };

  if (next.samples.length > maxSamples) {
    next.samples = next.samples.slice(next.samples.length - maxSamples);
  }

  let sum5h = 0;
  let sumWeek = 0;
  for (let i = 0; i < next.samples.length; i++) {
    const s = next.samples[i];
    if (!s) continue;
    const d5 = Number(s.delta5hPct);
    const dw = Number(s.deltaWeekPct);
    if (Number.isFinite(d5) && Number.isFinite(dw) && d5 > 0 && dw > 0) {
      sum5h += d5;
      sumWeek += dw;
    }
  }

  next.sumDelta5hPct = sum5h;
  next.sumDeltaWeekPct = sumWeek;
  next.sampleCount = next.samples.length;
  next.provisionalK = sumWeek > 0 ? sum5h / sumWeek : null;

  if (sumWeek >= minWeekDeltaPct && sum5h > 0) {
    next.k = sum5h / sumWeek;
    next.persistedK = next.k;
    next.status = 'calibrated';
  } else if (Number.isFinite(next.persistedK) && next.persistedK > 0) {
    next.k = next.persistedK;
    next.status = 'calibrated';
  } else {
    next.k = null;
    next.status = 'calibrating';
  }

  return next;
}

/**
 * 校验两次采样之间是否满足动态换算比例 k_pool 的 4 条样本过滤规则。
 */
export function evaluateQuotaSample(
  prevPool,
  nextPool,
  {
    minRatio = DEFAULT_MIN_RATIO,
    maxRatio = DEFAULT_MAX_RATIO,
    epsilonPct = DEFAULT_DELTA_EPSILON_PCT,
    resetToleranceMs = DEFAULT_RESET_TOLERANCE_MS,
    nowMs = Date.now(),
  } = {}
) {
  if (!prevPool || !nextPool) {
    return { valid: false, reason: 'missing_pool' };
  }
  if (!prevPool.poolId || prevPool.poolId !== nextPool.poolId) {
    return { valid: false, reason: 'pool_mismatch' };
  }

  const prev5 = prevPool.fiveHour;
  const prevWk = prevPool.weekly;
  const next5 = nextPool.fiveHour;
  const nextWk = nextPool.weekly;
  if (!prev5 || !prevWk || !next5 || !nextWk) {
    return { valid: false, reason: 'missing_bucket' };
  }
  if (prev5.disabled || prevWk.disabled || next5.disabled || nextWk.disabled) {
    return { valid: false, reason: 'bucket_disabled' };
  }

  const prev5Pct = Number(prev5.remainingPct);
  const next5Pct = Number(next5.remainingPct);
  const prevWkPct = Number(prevWk.remainingPct);
  const nextWkPct = Number(nextWk.remainingPct);
  if (
    !Number.isFinite(prev5Pct) ||
    !Number.isFinite(next5Pct) ||
    !Number.isFinite(prevWkPct) ||
    !Number.isFinite(nextWkPct)
  ) {
    return { valid: false, reason: 'non_finite_remaining' };
  }

  const prev5Reset = Number(prev5.resetMs || 0);
  const next5Reset = Number(next5.resetMs || 0);
  const prevWkReset = Number(prevWk.resetMs || 0);
  const nextWkReset = Number(nextWk.resetMs || 0);
  if (prev5Reset <= 0 || next5Reset <= 0 || prevWkReset <= 0 || nextWkReset <= 0) {
    return { valid: false, reason: 'missing_reset_time' };
  }
  if (
    Math.abs(next5Reset - prev5Reset) > resetToleranceMs ||
    Math.abs(nextWkReset - prevWkReset) > resetToleranceMs
  ) {
    return { valid: false, reason: 'window_reset_changed' };
  }

  if (next5Pct <= 0) {
    return { valid: false, reason: 'five_hour_clamped_zero' };
  }

  const delta5hPct = prev5Pct - next5Pct;
  const deltaWeekPct = prevWkPct - nextWkPct;
  if (delta5hPct <= epsilonPct || deltaWeekPct <= epsilonPct) {
    return { valid: false, reason: 'no_net_consumption' };
  }

  const ratio = delta5hPct / deltaWeekPct;
  if (!Number.isFinite(ratio) || ratio < minRatio || ratio > maxRatio) {
    return { valid: false, reason: 'ratio_out_of_bounds' };
  }

  return {
    valid: true,
    sample: {
      delta5hPct,
      deltaWeekPct,
      ratio,
      tsMs: nowMs,
    },
  };
}

/**
 * 纯函数记录一次采样增量并返回更新后的 calibration 文档。
 */
export function recordQuotaSample(calibrationDoc, prevPool, nextPool, options = {}) {
  const nextDoc = cloneCalibrationDoc(calibrationDoc);
  const poolId = (nextPool && nextPool.poolId) || (prevPool && prevPool.poolId) || '';
  if (!poolId) {
    return {
      calibration: nextDoc,
      accepted: false,
      reason: 'missing_pool',
      poolCalibration: null,
    };
  }

  const currentPool = recomputePoolCalibration(nextDoc.pools[poolId], options);
  const evaluated = evaluateQuotaSample(prevPool, nextPool, options);

  if (!evaluated.valid) {
    const isNeutralNoChange =
      evaluated.reason === 'no_net_consumption' &&
      prevPool?.fiveHour?.remainingPct === nextPool?.fiveHour?.remainingPct &&
      prevPool?.weekly?.remainingPct === nextPool?.weekly?.remainingPct;
    if (!isNeutralNoChange) {
      currentPool.rejectedCount += 1;
      currentPool.lastRejectReason = evaluated.reason;
    }
    nextDoc.pools[poolId] = currentPool;
    return {
      calibration: nextDoc,
      accepted: false,
      reason: evaluated.reason,
      poolCalibration: currentPool,
    };
  }

  currentPool.samples.push(evaluated.sample);
  currentPool.lastSampleAtMs = evaluated.sample.tsMs;
  currentPool.lastRejectReason = '';
  const recomputed = recomputePoolCalibration(currentPool, options);
  nextDoc.pools[poolId] = recomputed;

  return {
    calibration: nextDoc,
    accepted: true,
    reason: 'accepted',
    sample: evaluated.sample,
    poolCalibration: recomputed,
  };
}

/**
 * 重置指定配额池校准数据。
 */
export function resetPoolCalibration(calibrationDoc, poolId) {
  const nextDoc = cloneCalibrationDoc(calibrationDoc);
  if (poolId) {
    nextDoc.pools[poolId] = createEmptyPoolCalibration();
  }
  return nextDoc;
}

/**
 * 重置全部配额池校准数据。
 */
export function resetAllCalibration() {
  return {
    schemaVersion: 1,
    pools: {},
  };
}
