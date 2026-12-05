export const DEFAULT_RESET_DETECT_TOLERANCE_MS = 60_000;
export const DEFAULT_DROP_TOLERANCE_PCT = 5;

function isBucketReset(prevBucket, nextBucket, barType, resetToleranceMs) {
  if (!prevBucket || !nextBucket) return false;
  if (prevBucket.disabled || nextBucket.disabled) return false;
  if (prevBucket.unactivated) return false;

  const prevRem = Number(prevBucket.remainingPct);
  if (!Number.isFinite(prevRem) || prevRem >= 100 - 1e-6) {
    return false;
  }

  const prevReset = Number(prevBucket.resetMs || 0);
  const nextReset = Number(nextBucket.resetMs || 0);

  if (prevReset > 0 && nextReset > prevReset + resetToleranceMs) {
    return true;
  }

  if (barType === '5h' && prevReset > 0 && nextBucket.unactivated) {
    return true;
  }

  const nextRem = Number(nextBucket.remainingPct);
  if (
    prevReset > 0 &&
    nextReset > 0 &&
    nextReset !== prevReset &&
    Number.isFinite(nextRem) &&
    nextRem - prevRem >= 15 &&
    nextRem >= 95
  ) {
    return true;
  }

  return false;
}

/**
 * 仅在窗口在线且重置前存在额度消耗时检测周/5h 重置事件；离线不补触发（同池同时重置按 weekly -> 5h 排序）。
 */
export function detectQuotaResets({
  prevSnapshot,
  nextSnapshot,
  isWindowOnline = true,
  nowMs = Date.now(),
  resetToleranceMs = DEFAULT_RESET_DETECT_TOLERANCE_MS,
} = {}) {
  if (!isWindowOnline || !prevSnapshot || !nextSnapshot) return [];
  const prevById = prevSnapshot.poolsById || {};
  const nextPools = Array.isArray(nextSnapshot.pools) ? nextSnapshot.pools : [];
  const events = [];

  for (let i = 0; i < nextPools.length; i++) {
    const nextPool = nextPools[i];
    if (!nextPool || !nextPool.poolId) continue;
    const prevPool = prevById[nextPool.poolId];
    if (!prevPool) continue;

    if (isBucketReset(prevPool.weekly, nextPool.weekly, 'weekly', resetToleranceMs)) {
      const resetMs = Number(nextPool.weekly?.resetMs || nowMs);
      events.push({
        id: `${nextPool.poolId}:weekly:${resetMs}`,
        poolId: nextPool.poolId,
        barType: 'weekly',
        prevResetMs: Number(prevPool.weekly?.resetMs || 0),
        nextResetMs: resetMs,
        prevRemainingPct: Number(prevPool.weekly?.remainingPct),
        detectedAtMs: nowMs,
      });
    }

    if (isBucketReset(prevPool.fiveHour, nextPool.fiveHour, '5h', resetToleranceMs)) {
      const resetMs = Number(nextPool.fiveHour?.resetMs || 0);
      events.push({
        id: `${nextPool.poolId}:5h:${resetMs || nowMs}`,
        poolId: nextPool.poolId,
        barType: '5h',
        prevResetMs: Number(prevPool.fiveHour?.resetMs || 0),
        nextResetMs: resetMs,
        prevRemainingPct: Number(prevPool.fiveHour?.remainingPct),
        detectedAtMs: nowMs,
      });
    }
  }

  return events;
}

/**
 * 将检测到的重置事件加入打卡队列（开启时入人工拖拽队列，关闭时转为自动奔跑打卡指令）。
 */
export function enqueueCheckIns(queue = [], events = [], { checkInEnabled = true } = {}) {
  const nextQueue = Array.isArray(queue) ? queue.map((item) => ({ ...item })) : [];
  if (!Array.isArray(events) || events.length === 0) {
    return {
      queue: nextQueue,
      added: [],
      autoActions: [],
    };
  }

  if (!checkInEnabled) {
    return {
      queue: nextQueue,
      added: [],
      autoActions: events.map((evt) => ({ ...evt, mode: 'auto_run' })),
    };
  }

  const existingIds = new Set(nextQueue.map((item) => item.id));
  const added = [];
  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    if (!evt || !evt.id || existingIds.has(evt.id)) continue;
    existingIds.add(evt.id);
    const entry = { ...evt, status: 'pending' };
    nextQueue.push(entry);
    added.push(entry);
  }

  return {
    queue: nextQueue,
    added,
    autoActions: [],
  };
}

/**
 * 判定用户拖拽小宠物松手位置是否命中无消耗起点（满血端）。
 */
export function evaluateCheckInDrop({
  currentPct,
  targetPct,
  tolerancePct = DEFAULT_DROP_TOLERANCE_PCT,
} = {}) {
  const cur = Number(currentPct);
  const tgt = Number(targetPct);
  if (!Number.isFinite(cur) || !Number.isFinite(tgt)) {
    return { matched: false, distancePct: Infinity };
  }
  const distancePct = Math.abs(cur - tgt);
  return {
    matched: distancePct <= tolerancePct,
    distancePct,
  };
}

/**
 * 完成当前打卡事件并返回剩余队列与下一待打卡项（clearAll=true 时一次清空全部待打卡项）。
 */
export function completeActiveCheckIn(queue = [], eventId = null, { clearAll = false } = {}) {
  const list = Array.isArray(queue) ? queue.map((item) => ({ ...item })) : [];
  if (list.length === 0) {
    return {
      queue: [],
      completed: null,
      nextActive: null,
      remainingCount: 0,
    };
  }

  let idx = 0;
  if (eventId) {
    idx = list.findIndex((item) => item.id === eventId);
    if (idx === -1) {
      if (clearAll) {
        return {
          queue: [],
          completed: list[0] || null,
          nextActive: null,
          remainingCount: 0,
        };
      }
      return {
        queue: list,
        completed: null,
        nextActive: list[0] || null,
        remainingCount: list.length,
      };
    }
  }

  const [completed] = list.splice(idx, 1);
  if (clearAll) {
    return {
      queue: [],
      completed,
      nextActive: null,
      remainingCount: 0,
    };
  }
  return {
    queue: list,
    completed,
    nextActive: list[0] || null,
    remainingCount: list.length,
  };
}
