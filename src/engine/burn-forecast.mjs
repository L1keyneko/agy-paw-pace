import {
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  awakeDuration,
  getEffectiveSleepSegmentsInRange,
} from './sleep-schedule.mjs';
import { clampPct } from './pace-calculator.mjs';

export const BURN_FORECAST_MIN_TURNS = 5;
export const BURN_FORECAST_MAX_TURNS = 10;
export const BURN_FORECAST_MIN_AWAKE_MS = 30 * MINUTE_MS;
export const BURN_FORECAST_MIN_5H_BURN_PCT = 5;
export const BURN_FORECAST_TIE_TOLERANCE_MS = HOUR_MS;
export const BURN_FORECAST_IDLE_RESET_MS = 5 * HOUR_MS;

export const WEEKLY_FAST_LEAD_DAYS = 3.5;
export const WEEKLY_REACH_LEAD_DAYS = 1.5;
export const WEEKLY_ON_TIME_LEAD_DAYS = -1;

const RESET_DRIFT_TOLERANCE_MS = MINUTE_MS;
const MAX_ADVANCE_HORIZON_DAYS = 365;
const ADVANCE_CHUNK_DAYS = 14;

/**
 * 随机生成触发消耗预测所需的对话轮次（[5, 10] 闭区间整数）。
 */
export function pickRandomForecastTargetTurns(randomFn = Math.random) {
  const r = typeof randomFn === 'function' ? Number(randomFn()) : Math.random();
  const clamped = Number.isFinite(r) ? Math.min(0.999999999, Math.max(0, r)) : 0;
  const span = BURN_FORECAST_MAX_TURNS - BURN_FORECAST_MIN_TURNS + 1;
  return BURN_FORECAST_MIN_TURNS + Math.floor(clamped * span);
}

/**
 * 从 startMs 起向后推进 neededAwakeMs 清醒时长，跳过有效睡眠段，返回对应的真实日历时刻。
 */
export function advanceAwakeDuration(startMs, neededAwakeMs, sleepOptions = {}) {
  if (!Number.isFinite(startMs) || !Number.isFinite(neededAwakeMs) || neededAwakeMs < 0) {
    return Infinity;
  }
  if (neededAwakeMs === 0) return startMs;

  const sleep = sleepOptions && sleepOptions.sleep;
  if (!sleep || !sleep.enabled) {
    return startMs + neededAwakeMs;
  }

  let remaining = neededAwakeMs;
  let cursor = startMs;
  const maxEndMs = startMs + MAX_ADVANCE_HORIZON_DAYS * DAY_MS;

  while (cursor < maxEndMs && remaining > 0) {
    const chunkEnd = Math.min(maxEndMs, cursor + ADVANCE_CHUNK_DAYS * DAY_MS);
    const sleepSegs = getEffectiveSleepSegmentsInRange(cursor, chunkEnd, sleepOptions);

    let segCursor = cursor;
    for (let i = 0; i < sleepSegs.length; i++) {
      const seg = sleepSegs[i];
      if (seg.startMs > segCursor) {
        const awakeSpan = seg.startMs - segCursor;
        if (remaining <= awakeSpan) {
          return segCursor + remaining;
        }
        remaining -= awakeSpan;
      }
      if (seg.endMs > segCursor) {
        segCursor = seg.endMs;
      }
    }

    if (chunkEnd > segCursor) {
      const tailAwake = chunkEnd - segCursor;
      if (remaining <= tailAwake) {
        return segCursor + remaining;
      }
      remaining -= tailAwake;
    }

    cursor = chunkEnd;
  }

  return Infinity;
}

export function createBurnForecastSession(poolId, randomFn = Math.random) {
  return {
    poolId: String(poolId || ''),
    active: false,
    startMs: 0,
    lastConsumptionAtMs: 0,
    startWeeklyPct: null,
    startFiveHourPct: null,
    lastObservedWeeklyPct: null,
    lastObservedFiveHourPct: null,
    weekResetMs: 0,
    fiveHourResetMs: 0,
    turnCount: 0,
    targetTurns: pickRandomForecastTargetTurns(randomFn),
  };
}

export function resetBurnForecastSession(session, randomFn = Math.random) {
  if (!session) return null;
  session.active = false;
  session.startMs = 0;
  session.lastConsumptionAtMs = 0;
  session.startWeeklyPct = null;
  session.startFiveHourPct = null;
  session.lastObservedWeeklyPct = null;
  session.lastObservedFiveHourPct = null;
  session.weekResetMs = 0;
  session.fiveHourResetMs = 0;
  session.turnCount = 0;
  session.targetTurns = pickRandomForecastTargetTurns(randomFn);
  return session;
}

export function hasBurnForecastIdleExpired(session, nowMs = Date.now()) {
  if (!session || !session.active || !Number.isFinite(nowMs)) return false;
  const lastAt = Number(session.lastConsumptionAtMs) || Number(session.startMs) || 0;
  if (lastAt <= 0) return false;
  return nowMs - lastAt >= BURN_FORECAST_IDLE_RESET_MS;
}

function observePoolConsumption(session, pool, nowMs) {
  if (!session || !session.active || !pool) return false;
  let consumed = false;

  if (pool.weekly && Number.isFinite(Number(pool.weekly.remainingPct))) {
    const curWk = clampPct(pool.weekly.remainingPct);
    if (session.lastObservedWeeklyPct !== null && curWk < session.lastObservedWeeklyPct - 1e-6) {
      consumed = true;
    }
    session.lastObservedWeeklyPct = curWk;
  }

  if (pool.fiveHour && !pool.fiveHour.unactivated && Number.isFinite(Number(pool.fiveHour.remainingPct))) {
    const curFh = clampPct(pool.fiveHour.remainingPct);
    if (session.lastObservedFiveHourPct !== null && curFh < session.lastObservedFiveHourPct - 1e-6) {
      consumed = true;
    }
    session.lastObservedFiveHourPct = curFh;
  }

  if (consumed && Number.isFinite(nowMs) && nowMs > (Number(session.lastConsumptionAtMs) || 0)) {
    session.lastConsumptionAtMs = nowMs;
  }
  return consumed;
}

/**
 * 将内存中的按池统计序列化为可持久化的普通对象。
 */
export function serializeBurnForecastSessions(sessionsByPool) {
  const out = {};
  if (!sessionsByPool || typeof sessionsByPool.entries !== 'function') return out;
  for (const [poolId, s] of sessionsByPool.entries()) {
    if (!poolId || !s || typeof s !== 'object') continue;
    out[String(poolId)] = {
      poolId: String(s.poolId || poolId),
      active: Boolean(s.active),
      startMs: Number.isFinite(Number(s.startMs)) ? Number(s.startMs) : 0,
      lastConsumptionAtMs: Number.isFinite(Number(s.lastConsumptionAtMs)) ? Number(s.lastConsumptionAtMs) : 0,
      startWeeklyPct: Number.isFinite(Number(s.startWeeklyPct)) ? clampPct(s.startWeeklyPct) : null,
      startFiveHourPct: Number.isFinite(Number(s.startFiveHourPct)) ? clampPct(s.startFiveHourPct) : null,
      lastObservedWeeklyPct: Number.isFinite(Number(s.lastObservedWeeklyPct)) ? clampPct(s.lastObservedWeeklyPct) : null,
      lastObservedFiveHourPct: Number.isFinite(Number(s.lastObservedFiveHourPct))
        ? clampPct(s.lastObservedFiveHourPct)
        : null,
      weekResetMs: Number.isFinite(Number(s.weekResetMs)) ? Number(s.weekResetMs) : 0,
      fiveHourResetMs: Number.isFinite(Number(s.fiveHourResetMs)) ? Number(s.fiveHourResetMs) : 0,
      turnCount: Number.isInteger(Number(s.turnCount)) && Number(s.turnCount) >= 0 ? Number(s.turnCount) : 0,
      targetTurns:
        Number.isInteger(Number(s.targetTurns)) &&
        Number(s.targetTurns) >= BURN_FORECAST_MIN_TURNS &&
        Number(s.targetTurns) <= BURN_FORECAST_MAX_TURNS
          ? Number(s.targetTurns)
          : BURN_FORECAST_MIN_TURNS,
    };
  }
  return out;
}

/**
 * 从持久化对象恢复按池统计；已超过 5h 无消耗的记录会自动重置。
 */
export function hydrateBurnForecastSessions(rawMap, nowMs = Date.now(), randomFn = Math.random) {
  const map = new Map();
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return map;
  for (const [poolId, raw] of Object.entries(rawMap)) {
    if (!poolId || !raw || typeof raw !== 'object') continue;
    const base = createBurnForecastSession(poolId, randomFn);
    base.active = Boolean(raw.active);
    base.startMs = Number.isFinite(Number(raw.startMs)) ? Number(raw.startMs) : 0;
    base.lastConsumptionAtMs = Number.isFinite(Number(raw.lastConsumptionAtMs))
      ? Number(raw.lastConsumptionAtMs)
      : base.startMs;
    base.startWeeklyPct =
      raw.startWeeklyPct !== null && raw.startWeeklyPct !== undefined && Number.isFinite(Number(raw.startWeeklyPct))
        ? clampPct(raw.startWeeklyPct)
        : null;
    base.startFiveHourPct =
      raw.startFiveHourPct !== null &&
      raw.startFiveHourPct !== undefined &&
      Number.isFinite(Number(raw.startFiveHourPct))
        ? clampPct(raw.startFiveHourPct)
        : null;
    base.lastObservedWeeklyPct =
      raw.lastObservedWeeklyPct !== null &&
      raw.lastObservedWeeklyPct !== undefined &&
      Number.isFinite(Number(raw.lastObservedWeeklyPct))
        ? clampPct(raw.lastObservedWeeklyPct)
        : base.startWeeklyPct;
    base.lastObservedFiveHourPct =
      raw.lastObservedFiveHourPct !== null &&
      raw.lastObservedFiveHourPct !== undefined &&
      Number.isFinite(Number(raw.lastObservedFiveHourPct))
        ? clampPct(raw.lastObservedFiveHourPct)
        : base.startFiveHourPct;
    base.weekResetMs = Number.isFinite(Number(raw.weekResetMs)) ? Number(raw.weekResetMs) : 0;
    base.fiveHourResetMs = Number.isFinite(Number(raw.fiveHourResetMs)) ? Number(raw.fiveHourResetMs) : 0;
    base.turnCount = Number.isInteger(Number(raw.turnCount)) && Number(raw.turnCount) >= 0 ? Number(raw.turnCount) : 0;
    if (
      Number.isInteger(Number(raw.targetTurns)) &&
      Number(raw.targetTurns) >= BURN_FORECAST_MIN_TURNS &&
      Number(raw.targetTurns) <= BURN_FORECAST_MAX_TURNS
    ) {
      base.targetTurns = Number(raw.targetTurns);
    }
    if (base.active && (base.startMs <= 0 || hasBurnForecastIdleExpired(base, nowMs))) {
      resetBurnForecastSession(base, randomFn);
    }
    map.set(poolId, base);
  }
  return map;
}

function getPoolResetInfo(pool) {
  const wkReset =
    pool && pool.weekly && Number.isFinite(Number(pool.weekly.resetMs)) && Number(pool.weekly.resetMs) > 0
      ? Number(pool.weekly.resetMs)
      : 0;
  const fhActive = Boolean(
    pool &&
      pool.fiveHour &&
      !pool.fiveHour.unactivated &&
      Number.isFinite(Number(pool.fiveHour.resetMs)) &&
      Number(pool.fiveHour.resetMs) > 0
  );
  const fhReset = fhActive ? Number(pool.fiveHour.resetMs) : 0;
  return { wkReset, fhReset, fhActive };
}

export function hasBurnForecastWindowReset(session, pool) {
  if (!session || !session.active || !pool) return false;
  const { wkReset, fhReset, fhActive } = getPoolResetInfo(pool);

  if (session.weekResetMs > 0) {
    if (wkReset <= 0 || Math.abs(wkReset - session.weekResetMs) > RESET_DRIFT_TOLERANCE_MS) {
      return true;
    }
  }
  if (session.fiveHourResetMs > 0) {
    if (!fhActive || fhReset <= 0 || Math.abs(fhReset - session.fiveHourResetMs) > RESET_DRIFT_TOLERANCE_MS) {
      return true;
    }
  }
  return false;
}

function isPoolUnlimited(pool, nowMs) {
  const { wkReset, fhReset } = getPoolResetInfo(pool);
  return wkReset <= nowMs && fhReset <= nowMs;
}

function getOrCreateSession(sessionsByPool, poolId, randomFn) {
  let session = sessionsByPool.get(poolId);
  if (!session) {
    session = createBurnForecastSession(poolId, randomFn);
    sessionsByPool.set(poolId, session);
  }
  return session;
}

/**
 * 在用户发出提问时记录统计起点（仅当该池尚未激活起点时生效；切池保留原池统计）。
 */
export function recordBurnForecastQuestionStart({
  sessionsByPool,
  poolId,
  pool,
  nowMs = Date.now(),
  enabled = true,
  strikeActive = false,
  hasDaemonError = false,
  randomFn = Math.random,
} = {}) {
  if (!sessionsByPool || !poolId || !pool) return { started: false, reason: 'invalid' };
  if (!enabled || strikeActive || hasDaemonError) return { started: false, reason: 'suppressed' };

  const session = getOrCreateSession(sessionsByPool, poolId, randomFn);
  if (session.active && (hasBurnForecastWindowReset(session, pool) || hasBurnForecastIdleExpired(session, nowMs))) {
    resetBurnForecastSession(session, randomFn);
  }

  if (isPoolUnlimited(pool, nowMs)) {
    return { started: false, reason: 'unlimited', session };
  }

  if (session.active) {
    return { started: false, reason: 'already_active', session };
  }

  const { wkReset, fhReset } = getPoolResetInfo(pool);
  const startWk =
    pool.weekly && Number.isFinite(Number(pool.weekly.remainingPct))
      ? clampPct(pool.weekly.remainingPct)
      : null;
  const startFh =
    pool.fiveHour && Number.isFinite(Number(pool.fiveHour.remainingPct))
      ? clampPct(pool.fiveHour.remainingPct)
      : null;
  session.active = true;
  session.startMs = nowMs;
  session.lastConsumptionAtMs = nowMs;
  session.startWeeklyPct = startWk;
  session.startFiveHourPct = startFh;
  session.lastObservedWeeklyPct = startWk;
  session.lastObservedFiveHourPct = startFh;
  session.weekResetMs = wkReset;
  session.fiveHourResetMs = fhReset;
  session.turnCount = 0;

  return { started: true, session };
}

/**
 * 同步检查指定额度池是否发生了窗口重置、5h 无消耗超时，或观测到新的额度消耗。
 */
export function syncBurnForecastPoolWindow({
  sessionsByPool,
  poolId,
  pool,
  nowMs = Date.now(),
  randomFn = Math.random,
} = {}) {
  if (!sessionsByPool || !poolId || !pool) return { reset: false, consumed: false };
  const session = sessionsByPool.get(poolId);
  if (!session || !session.active) return { reset: false, consumed: false };
  if (hasBurnForecastWindowReset(session, pool) || hasBurnForecastIdleExpired(session, nowMs)) {
    resetBurnForecastSession(session, randomFn);
    return { reset: true, consumed: false };
  }
  const consumed = observePoolConsumption(session, pool, nowMs);
  return { reset: false, consumed };
}

/**
 * 在一轮对话完成并拿到最新配额快照后累加轮次并评估是否触发消耗预测。
 */
export function evaluateBurnForecastOnTurnComplete({
  sessionsByPool,
  poolId,
  pool,
  activeBar = '5h',
  enabled = true,
  sleepOptions = {},
  nowMs = Date.now(),
  strikeActive = false,
  hasDaemonError = false,
  randomFn = Math.random,
} = {}) {
  if (!sessionsByPool || !poolId || !pool) return { triggered: false, reason: 'invalid' };
  if (!enabled || strikeActive || hasDaemonError) return { triggered: false, reason: 'suppressed' };

  const session = sessionsByPool.get(poolId);
  if (!session || !session.active) {
    return { triggered: false, reason: 'inactive' };
  }

  if (hasBurnForecastWindowReset(session, pool)) {
    resetBurnForecastSession(session, randomFn);
    return { triggered: false, reason: 'window_reset', reset: true };
  }

  if (hasBurnForecastIdleExpired(session, nowMs)) {
    resetBurnForecastSession(session, randomFn);
    return { triggered: false, reason: 'idle_expired', reset: true };
  }

  observePoolConsumption(session, pool, nowMs);

  const { wkReset, fhReset, fhActive } = getPoolResetInfo(pool);
  if (session.weekResetMs <= 0 && wkReset > 0) {
    session.weekResetMs = wkReset;
  }
  if (session.fiveHourResetMs <= 0 && fhReset > 0) {
    session.fiveHourResetMs = fhReset;
  }

  session.turnCount += 1;

  const hasValidWeekly =
    wkReset > nowMs &&
    pool.weekly &&
    Number.isFinite(Number(pool.weekly.remainingPct)) &&
    session.startWeeklyPct !== null;
  const hasValidFiveHour =
    fhActive &&
    fhReset > nowMs &&
    pool.fiveHour &&
    Number.isFinite(Number(pool.fiveHour.remainingPct)) &&
    session.startFiveHourPct !== null;

  if (!hasValidWeekly && !hasValidFiveHour) {
    return { triggered: false, reason: 'unlimited' };
  }

  const curWeeklyPct = hasValidWeekly ? clampPct(pool.weekly.remainingPct) : null;
  const curFiveHourPct = hasValidFiveHour ? clampPct(pool.fiveHour.remainingPct) : null;

  const weeklyAlive = hasValidWeekly && curWeeklyPct > 1e-6;
  const fiveHourAlive = hasValidFiveHour && curFiveHourPct > 1e-6;
  if (!weeklyAlive && !fiveHourAlive) {
    return { triggered: false, reason: 'exhausted' };
  }

  if (session.turnCount < session.targetTurns) {
    return { triggered: false, reason: 'turns_not_reached', turnCount: session.turnCount, targetTurns: session.targetTurns };
  }

  const elapsedAwakeMs = awakeDuration(session.startMs, nowMs, sleepOptions);
  if (elapsedAwakeMs < BURN_FORECAST_MIN_AWAKE_MS) {
    return { triggered: false, reason: 'duration_too_short', elapsedAwakeMs };
  }

  const fiveHourBurnPct = hasValidFiveHour ? session.startFiveHourPct - curFiveHourPct : null;
  const weeklyBurnPct = hasValidWeekly ? session.startWeeklyPct - curWeeklyPct : null;

  if (hasValidFiveHour) {
    if (!(fiveHourBurnPct >= BURN_FORECAST_MIN_5H_BURN_PCT)) {
      return { triggered: false, reason: 'burn_below_threshold', fiveHourBurnPct };
    }
  } else if (!(weeklyBurnPct > 0)) {
    return { triggered: false, reason: 'burn_below_threshold', weeklyBurnPct };
  }

  let exhaust5hMs = Infinity;
  let fiveHourWillExhaust = false;
  if (fiveHourAlive && fiveHourBurnPct > 0) {
    const rate5hPerMs = fiveHourBurnPct / elapsedAwakeMs;
    const neededAwake5hMs = curFiveHourPct / rate5hPerMs;
    exhaust5hMs = advanceAwakeDuration(nowMs, neededAwake5hMs, sleepOptions);
    fiveHourWillExhaust = Number.isFinite(exhaust5hMs) && exhaust5hMs <= fhReset;
  }

  let exhaustWkMs = Infinity;
  let leadDays = -Infinity;
  let weeklyDepletes = false;
  if (weeklyAlive && weeklyBurnPct > 0) {
    const rateWkPerMs = weeklyBurnPct / elapsedAwakeMs;
    const neededAwakeWkMs = curWeeklyPct / rateWkPerMs;
    exhaustWkMs = advanceAwakeDuration(nowMs, neededAwakeWkMs, sleepOptions);
    if (Number.isFinite(exhaustWkMs)) {
      leadDays = (wkReset - exhaustWkMs) / DAY_MS;
      weeklyDepletes = leadDays >= WEEKLY_ON_TIME_LEAD_DAYS;
    }
  }

  let chosen = null;
  if (fiveHourWillExhaust && weeklyDepletes) {
    if (Math.abs(exhaustWkMs - exhaust5hMs) <= BURN_FORECAST_TIE_TOLERANCE_MS) {
      chosen = 'weekly';
    } else {
      chosen = exhaustWkMs < exhaust5hMs ? 'weekly' : '5h';
    }
  } else if (fiveHourWillExhaust) {
    chosen = '5h';
  } else if (weeklyDepletes) {
    chosen = 'weekly';
  } else {
    // 均无法用尽时，按当前跑道提醒；若当前跑道无有效桶则回退到另一个有效桶
    if (activeBar === 'weekly') {
      chosen = weeklyAlive ? 'weekly' : fiveHourAlive ? '5h' : null;
    } else {
      chosen = fiveHourAlive ? '5h' : weeklyAlive ? 'weekly' : null;
    }
  }

  if (!chosen) {
    return { triggered: false, reason: 'no_valid_bucket' };
  }

  let category = '';
  const vars = {};

  if (chosen === 'weekly') {
    if (leadDays >= WEEKLY_FAST_LEAD_DAYS) {
      category = 'forecastWeeklyFast';
    } else if (leadDays >= WEEKLY_REACH_LEAD_DAYS) {
      category = 'forecastWeeklyReach';
    } else if (leadDays >= WEEKLY_ON_TIME_LEAD_DAYS) {
      category = 'forecastWeeklyOnTime';
    } else {
      category = 'forecastWeeklyPlenty';
    }

    if (category === 'forecastWeeklyFast' || category === 'forecastWeeklyReach') {
      const daysToExhaust = Math.max(0, (exhaustWkMs - nowMs) / DAY_MS);
      if (daysToExhaust < 1) {
        vars.dayLessThanOne = true;
      } else {
        vars.day = String(Math.round(daysToExhaust));
      }
    }
  } else {
    if (fiveHourWillExhaust) {
      category = 'forecast5hReach';
      const hoursToExhaust = Math.max(0.1, (exhaust5hMs - nowMs) / HOUR_MS);
      vars.hour = hoursToExhaust.toFixed(1);
    } else {
      category = 'forecast5hPlenty';
    }
  }

  const forecast = {
    poolId,
    chosen,
    category,
    vars,
    elapsedAwakeMs,
    turnCount: session.turnCount,
    targetTurns: session.targetTurns,
    exhaust5hMs: Number.isFinite(exhaust5hMs) ? exhaust5hMs : null,
    exhaustWkMs: Number.isFinite(exhaustWkMs) ? exhaustWkMs : null,
    leadDays: Number.isFinite(leadDays) ? leadDays : null,
    createdAtMs: nowMs,
  };

  resetBurnForecastSession(session, randomFn);
  return { triggered: true, forecast };
}
