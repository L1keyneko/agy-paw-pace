import { DAY_MS, getSleepStatusAt } from './sleep-schedule.mjs';

export const REQUIRED_STRIKE_CLICKS = 4;
export const DEFAULT_STRIKE_CLICK_WINDOW_MS = 2000;
export const EXEMPT_RETENTION_MS = 8 * DAY_MS;

export function createEmptyOvertimeState() {
  return {
    overtime: null,
    exemptHistory: [],
    strike: null,
  };
}

/**
 * 清理过期或无效的加班豁免历史段（默认保留最近 8 天，覆盖 7 天滑动窗口）。
 */
export function pruneExemptHistory(exemptHistory, nowMs, retentionMs = EXEMPT_RETENTION_MS) {
  if (!Array.isArray(exemptHistory)) return [];
  const cutoff = Number.isFinite(nowMs) ? nowMs - retentionMs : -Infinity;
  const out = [];
  for (let i = 0; i < exemptHistory.length; i++) {
    const item = exemptHistory[i];
    if (!item) continue;
    const startMs = Number(item.startMs);
    const endMs = Number(item.endMs);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    if (endMs <= cutoff) continue;
    out.push({
      startMs,
      endMs,
      cycleKey: String(item.cycleKey || startMs),
      mode: item.mode === 'full_night' ? 'full_night' : 'from_activation',
    });
  }
  return out;
}

function cloneOvertimeState(overtimeState, nowMs) {
  const base = overtimeState && typeof overtimeState === 'object' ? overtimeState : {};
  const overtime =
    base.overtime && typeof base.overtime === 'object'
      ? {
          ...base.overtime,
          exemptRange: base.overtime.exemptRange ? { ...base.overtime.exemptRange } : null,
          weekAnchorsByPool:
            base.overtime.weekAnchorsByPool && typeof base.overtime.weekAnchorsByPool === 'object'
              ? { ...base.overtime.weekAnchorsByPool }
              : {},
        }
      : null;

  return {
    overtime,
    exemptHistory: pruneExemptHistory(base.exemptHistory, nowMs),
    strike: base.strike && typeof base.strike === 'object' ? { ...base.strike } : null,
  };
}

/**
 * 提取全部加班豁免时间区间，供 awakeDuration / getSleepStatusAt 使用。
 */
export function getActiveExemptRanges(overtimeState, nowMs = Date.now()) {
  if (!overtimeState || typeof overtimeState !== 'object') return [];
  const ranges = [];
  const history = pruneExemptHistory(overtimeState.exemptHistory, nowMs);
  for (let i = 0; i < history.length; i++) {
    ranges.push({ startMs: history[i].startMs, endMs: history[i].endMs });
  }
  const activeEx = overtimeState.overtime?.active ? overtimeState.overtime.exemptRange : null;
  if (activeEx && Number.isFinite(activeEx.startMs) && Number.isFinite(activeEx.endMs)) {
    ranges.push({ startMs: activeEx.startMs, endMs: activeEx.endMs });
  }
  return ranges;
}

/**
 * 协调加班与罢工状态：睡眠结束时自动恢复正常睡眠规则并清空过期罢工态。
 */
export function reconcileOvertimeState(overtimeState, nowMs, sleepConfig, tzOffsetMinutes) {
  const next = cloneOvertimeState(overtimeState, nowMs);

  if (next.overtime && next.overtime.active && Number.isFinite(nowMs) && nowMs >= next.overtime.sleepEndMs) {
    next.overtime = {
      ...next.overtime,
      active: false,
      expiredAtMs: next.overtime.sleepEndMs,
    };
  }

  const exemptRanges = getActiveExemptRanges(next, nowMs);
  const sleepStatus = getSleepStatusAt(nowMs, {
    sleep: sleepConfig,
    exemptRanges,
    tzOffsetMinutes,
  });

  if (!sleepStatus.inEffectiveSleep) {
    next.strike = null;
  } else if (next.strike && sleepStatus.rawSegment && next.strike.cycleKey !== sleepStatus.rawSegment.cycleKey) {
    next.strike = null;
  }

  return {
    state: next,
    sleepStatus,
    exemptRanges,
  };
}

/**
 * 睡眠期内检测到工作活动时触发或维持罢工态。
 */
export function evaluateSleepStrike({
  overtimeState,
  nowMs = Date.now(),
  sleepConfig,
  tzOffsetMinutes,
  workDetected = false,
} = {}) {
  const reconciled = reconcileOvertimeState(overtimeState, nowMs, sleepConfig, tzOffsetMinutes);
  const next = reconciled.state;

  if (!reconciled.sleepStatus.inEffectiveSleep || !reconciled.sleepStatus.rawSegment) {
    return {
      state: next,
      triggeredFirstTime: false,
      inEffectiveSleep: false,
      sleepStatus: reconciled.sleepStatus,
    };
  }

  if (!workDetected) {
    return {
      state: next,
      triggeredFirstTime: false,
      inEffectiveSleep: true,
      sleepStatus: reconciled.sleepStatus,
    };
  }

  if (next.strike && next.strike.active) {
    return {
      state: next,
      triggeredFirstTime: false,
      inEffectiveSleep: true,
      sleepStatus: reconciled.sleepStatus,
    };
  }

  const rawSeg = reconciled.sleepStatus.rawSegment;
  next.strike = {
    active: true,
    cycleKey: rawSeg.cycleKey,
    sleepStartMs: rawSeg.startMs,
    sleepEndMs: rawSeg.endMs,
    triggeredAtMs: nowMs,
    clicks: 0,
    lastClickAtMs: 0,
  };

  return {
    state: next,
    triggeredFirstTime: true,
    inEffectiveSleep: true,
    sleepStatus: reconciled.sleepStatus,
  };
}

/**
 * 罢工态独占连击计数器：第 1~3 下抗议，第 4 下解锁本轮加班模式。
 */
export function registerStrikeClick({
  overtimeState,
  nowMs = Date.now(),
  sleepConfig,
  tzOffsetMinutes,
  exemptMode = 'from_activation',
  clickWindowMs = DEFAULT_STRIKE_CLICK_WINDOW_MS,
  currentVirtualWeekByPool = {},
} = {}) {
  const reconciled = reconcileOvertimeState(overtimeState, nowMs, sleepConfig, tzOffsetMinutes);
  const next = reconciled.state;

  if (!reconciled.sleepStatus.inEffectiveSleep || !next.strike || !next.strike.active) {
    return {
      state: next,
      intercepted: false,
      unlocked: false,
      clickCount: 0,
      promptIndex: -1,
    };
  }

  const withinWindow =
    next.strike.lastClickAtMs > 0 && nowMs - next.strike.lastClickAtMs <= clickWindowMs;
  const clickCount = withinWindow ? next.strike.clicks + 1 : 1;

  if (clickCount < REQUIRED_STRIKE_CLICKS) {
    next.strike = {
      ...next.strike,
      clicks: clickCount,
      lastClickAtMs: nowMs,
    };
    return {
      state: next,
      intercepted: true,
      unlocked: false,
      clickCount,
      promptIndex: clickCount - 1,
    };
  }

  const rawSeg = reconciled.sleepStatus.rawSegment || {
    startMs: next.strike.sleepStartMs,
    endMs: next.strike.sleepEndMs,
    cycleKey: next.strike.cycleKey,
  };
  const mode = exemptMode === 'full_night' ? 'full_night' : 'from_activation';
  const exemptStartMs = mode === 'full_night' ? rawSeg.startMs : nowMs;
  const exemptRange = {
    startMs: exemptStartMs,
    endMs: rawSeg.endMs,
    cycleKey: rawSeg.cycleKey,
    mode,
  };

  const weekAnchorsByPool = {};
  if (mode === 'from_activation' && currentVirtualWeekByPool && typeof currentVirtualWeekByPool === 'object') {
    for (const [poolId, anchor] of Object.entries(currentVirtualWeekByPool)) {
      if (!anchor || !Number.isFinite(anchor.virtualPct) || !Number.isFinite(anchor.weekResetMs)) continue;
      weekAnchorsByPool[poolId] = {
        weekResetMs: Number(anchor.weekResetMs),
        anchorMs: nowMs,
        virtualPct: Number(anchor.virtualPct),
      };
    }
  }

  const filteredHistory = next.exemptHistory.filter((item) => item.cycleKey !== rawSeg.cycleKey);
  filteredHistory.push(exemptRange);

  next.strike = null;
  next.exemptHistory = filteredHistory;
  next.overtime = {
    active: true,
    mode,
    cycleKey: rawSeg.cycleKey,
    activatedAtMs: nowMs,
    sleepStartMs: rawSeg.startMs,
    sleepEndMs: rawSeg.endMs,
    exemptRange: { startMs: exemptRange.startMs, endMs: exemptRange.endMs },
    weekAnchorsByPool,
  };

  return {
    state: next,
    intercepted: true,
    unlocked: true,
    clickCount: REQUIRED_STRIKE_CLICKS,
    promptIndex: -1,
    overtime: next.overtime,
    needReanchor5h: true,
  };
}

/**
 * 手动提前结束本轮加班模式（截断未来豁免部分并保持 0 突跳锚点）。
 */
export function endOvertimeEarly({
  overtimeState,
  nowMs = Date.now(),
  currentVirtualWeekByPool = {},
} = {}) {
  const next = cloneOvertimeState(overtimeState, nowMs);
  if (!next.overtime || !next.overtime.active) {
    return {
      state: next,
      ended: false,
      needReanchor5h: false,
    };
  }

  const cycleKey = next.overtime.cycleKey;
  const updatedHistory = [];
  for (let i = 0; i < next.exemptHistory.length; i++) {
    const seg = next.exemptHistory[i];
    if (seg.cycleKey !== cycleKey) {
      updatedHistory.push(seg);
      continue;
    }
    if (nowMs > seg.startMs) {
      updatedHistory.push({
        ...seg,
        endMs: Math.min(seg.endMs, nowMs),
      });
    }
  }
  next.exemptHistory = updatedHistory;

  const weekAnchorsByPool = { ...(next.overtime.weekAnchorsByPool || {}) };
  if (
    next.overtime.mode === 'from_activation' &&
    currentVirtualWeekByPool &&
    typeof currentVirtualWeekByPool === 'object'
  ) {
    for (const [poolId, anchor] of Object.entries(currentVirtualWeekByPool)) {
      if (!anchor || !Number.isFinite(anchor.virtualPct) || !Number.isFinite(anchor.weekResetMs)) continue;
      weekAnchorsByPool[poolId] = {
        weekResetMs: Number(anchor.weekResetMs),
        anchorMs: nowMs,
        virtualPct: Number(anchor.virtualPct),
      };
    }
  }

  next.overtime = {
    ...next.overtime,
    active: false,
    endedEarlyAtMs: nowMs,
    exemptRange:
      next.overtime.exemptRange && nowMs > next.overtime.exemptRange.startMs
        ? {
            startMs: next.overtime.exemptRange.startMs,
            endMs: Math.min(next.overtime.exemptRange.endMs, nowMs),
          }
        : null,
    weekAnchorsByPool,
  };

  return {
    state: next,
    ended: true,
    needReanchor5h: true,
  };
}
