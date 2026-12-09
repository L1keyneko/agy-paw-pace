export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/**
 * 解析 HH:MM 为当日分钟数（00:00~24:00 -> 0~1440），非法返回 fallbackMinutes。
 */
export function parseTimeOfDayMinutes(hhmm, fallbackMinutes = null) {
  if (typeof hhmm !== 'string') return fallbackMinutes;
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(hhmm);
  if (!m) return fallbackMinutes;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return fallbackMinutes;
  if (hh === 24 && mm === 0) return 1440;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallbackMinutes;
  return hh * 60 + mm;
}

/**
 * 合并重叠或紧贴的时间区间 [{ startMs, endMs }]。
 */
export function mergeIntervals(intervals) {
  if (!Array.isArray(intervals) || intervals.length === 0) return [];
  const valid = [];
  for (let i = 0; i < intervals.length; i++) {
    const item = intervals[i];
    if (!item) continue;
    const s = Number(item.startMs);
    const e = Number(item.endMs);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
      valid.push({ startMs: s, endMs: e });
    }
  }
  if (valid.length === 0) return [];
  valid.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const merged = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr.startMs <= prev.endMs) {
      if (curr.endMs > prev.endMs) prev.endMs = curr.endMs;
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

/**
 * 计算区间集合差：baseIntervals \ exemptIntervals。
 */
export function subtractIntervals(baseIntervals, exemptIntervals) {
  const base = mergeIntervals(baseIntervals);
  if (base.length === 0) return [];
  const exempt = mergeIntervals(exemptIntervals);
  if (exempt.length === 0) return base;

  const result = [];
  for (let i = 0; i < base.length; i++) {
    let pieces = [{ startMs: base[i].startMs, endMs: base[i].endMs }];
    for (let j = 0; j < exempt.length; j++) {
      const ex = exempt[j];
      const nextPieces = [];
      for (let k = 0; k < pieces.length; k++) {
        const p = pieces[k];
        if (ex.endMs <= p.startMs || ex.startMs >= p.endMs) {
          nextPieces.push(p);
          continue;
        }
        if (ex.startMs > p.startMs) {
          nextPieces.push({ startMs: p.startMs, endMs: ex.startMs });
        }
        if (ex.endMs < p.endMs) {
          nextPieces.push({ startMs: ex.endMs, endMs: p.endMs });
        }
      }
      pieces = nextPieces;
      if (pieces.length === 0) break;
    }
    for (let k = 0; k < pieces.length; k++) {
      result.push(pieces[k]);
    }
  }
  return result;
}

function getCalendarYmd(ms, tzOffsetMinutes) {
  if (Number.isFinite(tzOffsetMinutes)) {
    const d = new Date(ms + tzOffsetMinutes * MINUTE_MS);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth(),
      day: d.getUTCDate(),
      dayOfWeek: d.getUTCDay(),
    };
  }
  const d = new Date(ms);
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
    dayOfWeek: d.getDay(),
  };
}

function makeTimestampFromYmd(year, month, dayOffset, minutesOfDay, tzOffsetMinutes) {
  const hh = Math.floor(minutesOfDay / 60);
  const mm = minutesOfDay % 60;
  if (Number.isFinite(tzOffsetMinutes)) {
    return Date.UTC(year, month, dayOffset, hh, mm, 0, 0) - tzOffsetMinutes * MINUTE_MS;
  }
  return new Date(year, month, dayOffset, hh, mm, 0, 0).getTime();
}

/**
 * 获取与 [tStartMs, tEndMs] 有正交集的原始完整睡眠段（支持跨午夜）。
 */
export function getRawSleepSegmentsInRange(tStartMs, tEndMs, sleepConfig, tzOffsetMinutes) {
  if (!Number.isFinite(tStartMs) || !Number.isFinite(tEndMs) || tEndMs <= tStartMs) {
    return [];
  }
  if (!sleepConfig || !sleepConfig.enabled) return [];

  const startMin = parseTimeOfDayMinutes(sleepConfig.start, null);
  const endMin = parseTimeOfDayMinutes(sleepConfig.end, null);
  if (startMin === null || endMin === null || startMin === endMin) {
    return [];
  }

  const crossesMidnight = startMin > endMin;
  const startYmd = getCalendarYmd(tStartMs, tzOffsetMinutes);
  const approxDays = Math.ceil((tEndMs - tStartMs) / DAY_MS) + 3;
  const segments = [];

  for (let d = -1; d <= approxDays; d++) {
    const dayNum = startYmd.day + d;
    const segStartMs = makeTimestampFromYmd(
      startYmd.year,
      startYmd.month,
      dayNum,
      startMin,
      tzOffsetMinutes
    );
    const segEndMs = makeTimestampFromYmd(
      startYmd.year,
      startYmd.month,
      crossesMidnight ? dayNum + 1 : dayNum,
      endMin,
      tzOffsetMinutes
    );

    if (segEndMs <= segStartMs) continue;
    if (segEndMs > tStartMs && segStartMs < tEndMs) {
      segments.push({
        startMs: segStartMs,
        endMs: segEndMs,
        cycleKey: String(segStartMs),
      });
    }
    if (segStartMs >= tEndMs) break;
  }

  return segments;
}

/**
 * 获取 [tStartMs, tEndMs] 内的绝好调时间区间（已裁剪至边界并合并重叠，支持按星期多选与跨午夜）。
 */
export function getPeakSegmentsInRange(tStartMs, tEndMs, peakHoursConfig, tzOffsetMinutes) {
  if (!Number.isFinite(tStartMs) || !Number.isFinite(tEndMs) || tEndMs <= tStartMs) {
    return [];
  }
  if (!peakHoursConfig || !peakHoursConfig.enabled || !Array.isArray(peakHoursConfig.slots)) {
    return [];
  }
  if (peakHoursConfig.slots.length === 0) return [];

  const startYmd = getCalendarYmd(tStartMs, tzOffsetMinutes);
  const approxDays = Math.ceil((tEndMs - tStartMs) / DAY_MS) + 3;
  const clipped = [];

  for (let sIdx = 0; sIdx < peakHoursConfig.slots.length; sIdx++) {
    const slot = peakHoursConfig.slots[sIdx];
    if (!slot || typeof slot !== 'object') continue;
    const startMin = parseTimeOfDayMinutes(slot.start, null);
    const endMin = parseTimeOfDayMinutes(slot.end, null);
    if (startMin === null || endMin === null || startMin === endMin) continue;

    const rawDays = Array.isArray(slot.days) ? slot.days : [];
    const daySet = new Set();
    for (let i = 0; i < rawDays.length; i++) {
      const d = Number(rawDays[i]);
      if (Number.isInteger(d) && d >= 0 && d <= 6) daySet.add(d);
    }
    if (daySet.size === 0) continue;

    const crossesMidnight = startMin > endMin;
    for (let d = -1; d <= approxDays; d++) {
      const dow = (((startYmd.dayOfWeek + d) % 7) + 7) % 7;
      if (!daySet.has(dow)) continue;

      const dayNum = startYmd.day + d;
      const segStartMs = makeTimestampFromYmd(
        startYmd.year,
        startYmd.month,
        dayNum,
        startMin,
        tzOffsetMinutes
      );
      const segEndMs = makeTimestampFromYmd(
        startYmd.year,
        startYmd.month,
        crossesMidnight ? dayNum + 1 : dayNum,
        endMin,
        tzOffsetMinutes
      );

      if (segEndMs <= segStartMs) continue;
      if (segEndMs > tStartMs && segStartMs < tEndMs) {
        const s = Math.max(tStartMs, segStartMs);
        const e = Math.min(tEndMs, segEndMs);
        if (e > s) clipped.push({ startMs: s, endMs: e });
      }
      if (segStartMs >= tEndMs) break;
    }
  }

  return mergeIntervals(clipped);
}

/**
 * 获取 [tStartMs, tEndMs] 内扣除了加班豁免段与绝好调重叠段后的有效睡眠区间（已裁剪至边界）。
 */
export function getEffectiveSleepSegmentsInRange(
  tStartMs,
  tEndMs,
  { sleep, exemptRanges = [], peakHours = null, tzOffsetMinutes } = {}
) {
  if (!Number.isFinite(tStartMs) || !Number.isFinite(tEndMs) || tEndMs <= tStartMs) {
    return [];
  }
  const rawSegments = getRawSleepSegmentsInRange(tStartMs, tEndMs, sleep, tzOffsetMinutes);
  if (rawSegments.length === 0) return [];

  const clippedRaw = [];
  for (let i = 0; i < rawSegments.length; i++) {
    const s = Math.max(tStartMs, rawSegments[i].startMs);
    const e = Math.min(tEndMs, rawSegments[i].endMs);
    if (e > s) clippedRaw.push({ startMs: s, endMs: e });
  }
  if (clippedRaw.length === 0) return [];

  const clippedExempt = [];
  if (Array.isArray(exemptRanges)) {
    for (let i = 0; i < exemptRanges.length; i++) {
      const ex = exemptRanges[i];
      if (!ex) continue;
      const s = Math.max(tStartMs, Number(ex.startMs));
      const e = Math.min(tEndMs, Number(ex.endMs));
      if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
        clippedExempt.push({ startMs: s, endMs: e });
      }
    }
  }

  if (peakHours && peakHours.enabled) {
    const peakSegments = getPeakSegmentsInRange(tStartMs, tEndMs, peakHours, tzOffsetMinutes);
    for (let i = 0; i < peakSegments.length; i++) {
      clippedExempt.push(peakSegments[i]);
    }
  }

  return subtractIntervals(clippedRaw, clippedExempt);
}

/**
 * 计算区间 [tStartMs, tEndMs] 内的清醒时长拆分（总清醒 / 绝好调 / 普通清醒 / 有效睡眠）。
 */
export function getAwakeBreakdown(tStartMs, tEndMs, options = {}) {
  if (!Number.isFinite(tStartMs) || !Number.isFinite(tEndMs) || tEndMs <= tStartMs) {
    return {
      physicalMs: 0,
      sleepMs: 0,
      awakeMs: 0,
      peakMs: 0,
      normalAwakeMs: 0,
    };
  }
  const physicalMs = tEndMs - tStartMs;
  const effectiveSleep = getEffectiveSleepSegmentsInRange(tStartMs, tEndMs, options);
  let sleepMs = 0;
  for (let i = 0; i < effectiveSleep.length; i++) {
    sleepMs += effectiveSleep[i].endMs - effectiveSleep[i].startMs;
  }
  const awakeMs = Math.max(0, physicalMs - sleepMs);

  let peakMs = 0;
  if (options && options.peakHours && options.peakHours.enabled) {
    const peakSegments = getPeakSegmentsInRange(
      tStartMs,
      tEndMs,
      options.peakHours,
      options.tzOffsetMinutes
    );
    for (let i = 0; i < peakSegments.length; i++) {
      peakMs += peakSegments[i].endMs - peakSegments[i].startMs;
    }
  }
  const clampedPeakMs = Math.min(awakeMs, Math.max(0, peakMs));
  const normalAwakeMs = Math.max(0, awakeMs - clampedPeakMs);

  return {
    physicalMs,
    sleepMs,
    awakeMs,
    peakMs: clampedPeakMs,
    normalAwakeMs,
  };
}

/**
 * 计算区间 [tStartMs, tEndMs] 内的有效清醒时长（毫秒）。
 */
export function awakeDuration(tStartMs, tEndMs, options = {}) {
  return getAwakeBreakdown(tStartMs, tEndMs, options).awakeMs;
}

/**
 * 查询某时刻所处的原始睡眠段与有效睡眠状态（半开区间 [startMs, endMs)）。
 */
export function getSleepStatusAt(nowMs, { sleep, exemptRanges = [], tzOffsetMinutes } = {}) {
  if (!Number.isFinite(nowMs)) {
    return {
      inRawSleep: false,
      inEffectiveSleep: false,
      rawSegment: null,
      effectiveSegment: null,
    };
  }

  const rawSegments = getRawSleepSegmentsInRange(
    nowMs - 2 * DAY_MS,
    nowMs + 2 * DAY_MS,
    sleep,
    tzOffsetMinutes
  );

  let rawSegment = null;
  for (let i = 0; i < rawSegments.length; i++) {
    if (nowMs >= rawSegments[i].startMs && nowMs < rawSegments[i].endMs) {
      rawSegment = rawSegments[i];
      break;
    }
  }

  if (!rawSegment) {
    return {
      inRawSleep: false,
      inEffectiveSleep: false,
      rawSegment: null,
      effectiveSegment: null,
    };
  }

  const effectiveSegments = subtractIntervals([rawSegment], exemptRanges);
  let effectiveSegment = null;
  for (let i = 0; i < effectiveSegments.length; i++) {
    if (nowMs >= effectiveSegments[i].startMs && nowMs < effectiveSegments[i].endMs) {
      effectiveSegment = effectiveSegments[i];
      break;
    }
  }

  return {
    inRawSleep: true,
    inEffectiveSleep: Boolean(effectiveSegment),
    rawSegment,
    effectiveSegment,
  };
}

/**
 * 从 tMs 出发找到下一个非有效睡眠时刻；若处于清醒期则返回 tMs，极端全天睡眠返回 null。
 */
export function getNextWakeTime(tMs, options = {}) {
  if (!Number.isFinite(tMs)) return null;
  const horizonMs = tMs + 10 * DAY_MS;
  const effectiveSegments = getEffectiveSleepSegmentsInRange(
    tMs - 2 * DAY_MS,
    horizonMs,
    options
  );
  if (effectiveSegments.length === 0) return tMs;

  let cursor = tMs;
  for (let guard = 0; guard < 32; guard++) {
    let advanced = false;
    for (let i = 0; i < effectiveSegments.length; i++) {
      const seg = effectiveSegments[i];
      if (cursor >= seg.startMs && cursor < seg.endMs) {
        cursor = seg.endMs;
        advanced = true;
        break;
      }
    }
    if (cursor >= horizonMs) return null;
    if (!advanced) return cursor;
  }
  return null;
}
