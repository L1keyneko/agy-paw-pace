import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_MS,
  HOUR_MS,
  awakeDuration,
  getNextWakeTime,
  getRawSleepSegmentsInRange,
  getSleepStatusAt,
  parseTimeOfDayMinutes,
  subtractIntervals,
} from '../src/engine/sleep-schedule.mjs';

const TZ_UTC8 = 480;
const utc8 = (isoNoTz) => Date.parse(`${isoNoTz}+08:00`);

test('parseTimeOfDayMinutes handles valid and invalid inputs', () => {
  assert.equal(parseTimeOfDayMinutes('00:00'), 0);
  assert.equal(parseTimeOfDayMinutes('08:30'), 510);
  assert.equal(parseTimeOfDayMinutes('23:59'), 1439);
  assert.equal(parseTimeOfDayMinutes('24:00'), 1440);
  assert.equal(parseTimeOfDayMinutes('24:01', null), null);
  assert.equal(parseTimeOfDayMinutes('bad', 100), 100);
});

test('weekly awakeDuration matches 168h without sleep and 112h with 8h sleep', () => {
  const tStart = utc8('2026-12-01T00:00:00');
  const tEnd = tStart + 7 * DAY_MS;

  const awakeNoSleep = awakeDuration(tStart, tEnd, {
    sleep: { enabled: false, start: '00:00', end: '08:00' },
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(awakeNoSleep, 168 * HOUR_MS);

  const awakeWith8h = awakeDuration(tStart, tEnd, {
    sleep: { enabled: true, start: '00:00', end: '08:00' },
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(awakeWith8h, 112 * HOUR_MS);

  // 跨午夜睡眠 23:30~07:30 同样是每日 8h -> 周总清醒 112h
  const awakeCrossMidnight = awakeDuration(tStart, tEnd, {
    sleep: { enabled: true, start: '23:30', end: '07:30' },
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(awakeCrossMidnight, 112 * HOUR_MS);
});

test('cross-midnight sleep boundaries, degenerate ranges, and exempt subtraction', () => {
  const sleep = { enabled: true, start: '23:30', end: '07:30' };

  // 23:29:59 不在睡眠，23:30:00 在睡眠，07:29:59 在睡眠，07:30:00 不在睡眠
  assert.equal(
    getSleepStatusAt(utc8('2026-12-04T23:29:59'), { sleep, tzOffsetMinutes: TZ_UTC8 }).inEffectiveSleep,
    false
  );
  assert.equal(
    getSleepStatusAt(utc8('2026-12-04T23:30:00'), { sleep, tzOffsetMinutes: TZ_UTC8 }).inEffectiveSleep,
    true
  );
  assert.equal(
    getSleepStatusAt(utc8('2026-12-05T07:29:59'), { sleep, tzOffsetMinutes: TZ_UTC8 }).inEffectiveSleep,
    true
  );
  assert.equal(
    getSleepStatusAt(utc8('2026-12-05T07:30:00'), { sleep, tzOffsetMinutes: TZ_UTC8 }).inEffectiveSleep,
    false
  );

  // start === end 或反转区间安全返回 0
  assert.equal(awakeDuration(1000, 1000, { sleep, tzOffsetMinutes: TZ_UTC8 }), 0);
  assert.equal(awakeDuration(2000, 1000, { sleep, tzOffsetMinutes: TZ_UTC8 }), 0);
  assert.deepEqual(
    getRawSleepSegmentsInRange(0, 10 * HOUR_MS, { enabled: true, start: '08:00', end: '08:00' }, TZ_UTC8),
    []
  );

  // 部分重叠与多段豁免区间扣减
  const subtracted = subtractIntervals(
    [{ startMs: 0, endMs: 100 }],
    [
      { startMs: 10, endMs: 30 },
      { startMs: 25, endMs: 40 },
      { startMs: 80, endMs: 120 },
    ]
  );
  assert.deepEqual(subtracted, [
    { startMs: 0, endMs: 10 },
    { startMs: 40, endMs: 80 },
  ]);

  // 豁免部分睡眠段 01:00 ~ 07:30 后，00:00~08:00 睡眠窗内实际清醒为 6.5h
  const winStart = utc8('2026-12-05T00:00:00');
  const winEnd = utc8('2026-12-05T08:00:00');
  const awakeWithPartialExempt = awakeDuration(winStart, winEnd, {
    sleep: { enabled: true, start: '00:00', end: '08:00' },
    exemptRanges: [{ startMs: utc8('2026-12-05T01:00:00'), endMs: utc8('2026-12-05T08:00:00') }],
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(awakeWithPartialExempt, 7 * HOUR_MS);
});

test('getNextWakeTime handles awake, sleeping, exempt-adjacent, and full-day sleep', () => {
  const sleep = { enabled: true, start: '23:30', end: '07:30' };
  const awakeMoment = utc8('2026-12-05T10:00:00');
  assert.equal(getNextWakeTime(awakeMoment, { sleep, tzOffsetMinutes: TZ_UTC8 }), awakeMoment);

  const sleepMoment = utc8('2026-12-05T02:00:00');
  assert.equal(
    getNextWakeTime(sleepMoment, { sleep, tzOffsetMinutes: TZ_UTC8 }),
    utc8('2026-12-05T07:30:00')
  );

  // 若 07:30 被豁免到 06:00~07:30，则在 05:00 时下一个起床时间为 06:00
  const wakeFromExempt = getNextWakeTime(utc8('2026-12-05T05:00:00'), {
    sleep,
    exemptRanges: [{ startMs: utc8('2026-12-05T06:00:00'), endMs: utc8('2026-12-05T07:30:00') }],
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(wakeFromExempt, utc8('2026-12-05T06:00:00'));

  // 极端全天睡眠 (00:00~24:00) 返回 null
  const allSleepWake = getNextWakeTime(utc8('2026-12-05T12:00:00'), {
    sleep: { enabled: true, start: '00:00', end: '24:00' },
    tzOffsetMinutes: TZ_UTC8,
  });
  assert.equal(allSleepWake, null);
});
