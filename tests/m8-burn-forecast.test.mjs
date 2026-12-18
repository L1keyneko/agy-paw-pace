import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURN_FORECAST_IDLE_RESET_MS,
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  advanceAwakeDuration,
  evaluateBurnForecastOnTurnComplete,
  hasBurnForecastIdleExpired,
  hydrateBurnForecastSessions,
  pickRandomForecastTargetTurns,
  recordBurnForecastQuestionStart,
  serializeBurnForecastSessions,
  syncBurnForecastPoolWindow,
} from '../src/engine/index.mjs';
import { DEFAULT_CONFIG, reconcileConfig } from '../src/shared/constants.mjs';
import { BUBBLE_LINES_BY_LOCALE, t } from '../src/shared/i18n.mjs';
import { sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';

const BASE_TIME = Date.UTC(2026, 4, 10, 10, 0, 0); // 10:00 UTC

function makePool({
  poolId = 'gemini',
  weeklyPct = 80,
  weeklyResetMs = BASE_TIME + 6 * DAY_MS,
  fiveHourPct = 80,
  fiveHourResetMs = BASE_TIME + 4 * HOUR_MS,
  fiveHourUnactivated = false,
  noWeekly = false,
  noFiveHour = false,
} = {}) {
  return {
    poolId,
    label: poolId,
    weekly: noWeekly
      ? null
      : {
          remainingPct: weeklyPct,
          resetMs: weeklyResetMs,
        },
    fiveHour: noFiveHour
      ? null
      : {
          remainingPct: fiveHourPct,
          resetMs: fiveHourResetMs,
          unactivated: fiveHourUnactivated,
        },
  };
}

test('pickRandomForecastTargetTurns 落在 [5, 10] 闭区间', () => {
  assert.equal(pickRandomForecastTargetTurns(() => 0), 5);
  assert.equal(pickRandomForecastTargetTurns(() => 0.999999), 10);
  for (let i = 0; i < 20; i++) {
    const n = pickRandomForecastTargetTurns();
    assert.ok(Number.isInteger(n) && n >= 5 && n <= 10);
  }
});

test('advanceAwakeDuration 正确跳过睡眠段折算日历时刻', () => {
  // 睡眠 00:00 ~ 08:00 (tzOffset=0)，从 22:00 开始推进 4 小时清醒时间 -> 次日 10:00
  const start = Date.UTC(2026, 4, 10, 22, 0, 0);
  const sleepOptions = {
    sleep: { enabled: true, start: '00:00', end: '08:00' },
    tzOffsetMinutes: 0,
  };
  const end = advanceAwakeDuration(start, 4 * HOUR_MS, sleepOptions);
  assert.equal(end, Date.UTC(2026, 4, 11, 10, 0, 0));

  // 睡眠关闭时直接线性相加
  const linearEnd = advanceAwakeDuration(start, 4 * HOUR_MS, { sleep: { enabled: false } });
  assert.equal(linearEnd, start + 4 * HOUR_MS);
});

test('未满 30min 或 5h 消耗 < 5% 时跳过且保留统计继续累计，达标后触发并重置', () => {
  const sessions = new Map();
  const fixedRand = () => 0; // targetTurns = 5

  // 起点：第一次提问发出
  const startPool = makePool({ weeklyPct: 80, fiveHourPct: 80 });
  const startRes = recordBurnForecastQuestionStart({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: startPool,
    nowMs: BASE_TIME,
    randomFn: fixedRand,
  });
  assert.equal(startRes.started, true);

  // 前 4 轮未达次数
  for (let i = 1; i <= 4; i++) {
    const r = evaluateBurnForecastOnTurnComplete({
      sessionsByPool: sessions,
      poolId: 'gemini',
      pool: makePool({ weeklyPct: 79, fiveHourPct: 75 }),
      nowMs: BASE_TIME + 10 * MINUTE_MS,
      randomFn: fixedRand,
    });
    assert.equal(r.triggered, false);
    assert.equal(r.reason, 'turns_not_reached');
  }

  // 第 5 轮：达到次数但仅过去 20 分钟 -> 跳过且保留统计
  const rShort = evaluateBurnForecastOnTurnComplete({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: makePool({ weeklyPct: 78, fiveHourPct: 70 }),
    nowMs: BASE_TIME + 20 * MINUTE_MS,
    randomFn: fixedRand,
  });
  assert.equal(rShort.triggered, false);
  assert.equal(rShort.reason, 'duration_too_short');
  assert.equal(sessions.get('gemini').active, true);
  assert.equal(sessions.get('gemini').turnCount, 5);

  // 第 6 轮：满 35 分钟，但 5h 仅消耗 4% (< 5%) -> 跳过且保留统计
  const rLowBurn = evaluateBurnForecastOnTurnComplete({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: makePool({ weeklyPct: 79, fiveHourPct: 76 }),
    nowMs: BASE_TIME + 35 * MINUTE_MS,
    randomFn: fixedRand,
  });
  assert.equal(rLowBurn.triggered, false);
  assert.equal(rLowBurn.reason, 'burn_below_threshold');
  assert.equal(sessions.get('gemini').active, true);

  // 第 7 轮：满 40 分钟，5h 消耗 20% (>= 5%)，预计 2 小时后耗尽 (<= 4h 重置) -> 触发 5h 可以用尽并重置统计
  const rHit = evaluateBurnForecastOnTurnComplete({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: makePool({ weeklyPct: 79, fiveHourPct: 60 }),
    nowMs: BASE_TIME + 40 * MINUTE_MS,
    randomFn: fixedRand,
  });
  assert.equal(rHit.triggered, true);
  assert.equal(rHit.forecast.chosen, '5h');
  assert.equal(rHit.forecast.category, 'forecast5hReach');
  assert.equal(rHit.forecast.vars.hour, '2.0');
  // 触发后立即重置，等待下一次提问发出作为新起点
  assert.equal(sessions.get('gemini').active, false);
  assert.equal(sessions.get('gemini').turnCount, 0);
});

test('切额度池保留原池统计，切回原池可继续累计；窗口重置则清空该池统计', () => {
  const sessions = new Map();
  const fixedRand = () => 0; // targetTurns = 5

  // gemini 开始统计并完成 3 轮
  recordBurnForecastQuestionStart({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: makePool({ poolId: 'gemini', weeklyPct: 90, fiveHourPct: 90 }),
    nowMs: BASE_TIME,
    randomFn: fixedRand,
  });
  for (let i = 0; i < 3; i++) {
    evaluateBurnForecastOnTurnComplete({
      sessionsByPool: sessions,
      poolId: 'gemini',
      pool: makePool({ poolId: 'gemini', weeklyPct: 89, fiveHourPct: 85 }),
      nowMs: BASE_TIME + 10 * MINUTE_MS,
      randomFn: fixedRand,
    });
  }
  assert.equal(sessions.get('gemini').turnCount, 3);

  // 切换到 claude 进行新统计
  recordBurnForecastQuestionStart({
    sessionsByPool: sessions,
    poolId: 'claude',
    pool: makePool({ poolId: 'claude', weeklyPct: 70, fiveHourPct: 70 }),
    nowMs: BASE_TIME + 15 * MINUTE_MS,
    randomFn: fixedRand,
  });
  evaluateBurnForecastOnTurnComplete({
    sessionsByPool: sessions,
    poolId: 'claude',
    pool: makePool({ poolId: 'claude', weeklyPct: 69, fiveHourPct: 65 }),
    nowMs: BASE_TIME + 20 * MINUTE_MS,
    randomFn: fixedRand,
  });

  // gemini 统计原样保留
  assert.equal(sessions.get('gemini').active, true);
  assert.equal(sessions.get('gemini').turnCount, 3);
  assert.equal(sessions.get('claude').turnCount, 1);

  // 切回 gemini 继续完成第 4、5 轮并触发
  for (let i = 0; i < 2; i++) {
    const res = evaluateBurnForecastOnTurnComplete({
      sessionsByPool: sessions,
      poolId: 'gemini',
      pool: makePool({ poolId: 'gemini', weeklyPct: 88, fiveHourPct: 60 }),
      nowMs: BASE_TIME + 35 * MINUTE_MS,
      randomFn: fixedRand,
    });
    if (i === 1) {
      assert.equal(res.triggered, true);
      assert.equal(res.forecast.poolId, 'gemini');
    }
  }

  // claude 窗口重置后清空 claude 统计
  const syncRes = syncBurnForecastPoolWindow({
    sessionsByPool: sessions,
    poolId: 'claude',
    pool: makePool({
      poolId: 'claude',
      weeklyPct: 70,
      fiveHourPct: 100,
      fiveHourResetMs: BASE_TIME + 9 * HOUR_MS,
    }),
    nowMs: BASE_TIME + 40 * MINUTE_MS,
    randomFn: fixedRand,
  });
  assert.equal(syncRes.reset, true);
  assert.equal(sessions.get('claude').active, false);
  assert.equal(sessions.get('claude').turnCount, 0);
});

test('5h 内无额度消耗自动重置，有消耗则续期；重启恢复保留未超时统计并清空超时统计', () => {
  const sessions = new Map();
  const fixedRand = () => 0; // targetTurns = 5

  // 1) 在 BASE_TIME 启动统计（使用较远重置时间，避免触发窗口重置）
  const startPool = makePool({
    poolId: 'gemini',
    weeklyPct: 80,
    weeklyResetMs: BASE_TIME + 6 * DAY_MS,
    fiveHourPct: 80,
    fiveHourResetMs: BASE_TIME + 12 * HOUR_MS,
  });
  recordBurnForecastQuestionStart({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: startPool,
    nowMs: BASE_TIME,
    randomFn: fixedRand,
  });

  // 2) 3 小时后产生消耗 -> 刷新 lastConsumptionAtMs，不重置
  const t3h = BASE_TIME + 3 * HOUR_MS;
  const syncConsumed = syncBurnForecastPoolWindow({
    sessionsByPool: sessions,
    poolId: 'gemini',
    pool: makePool({
      poolId: 'gemini',
      weeklyPct: 79,
      weeklyResetMs: BASE_TIME + 6 * DAY_MS,
      fiveHourPct: 75,
      fiveHourResetMs: BASE_TIME + 12 * HOUR_MS,
    }),
    nowMs: t3h,
    randomFn: fixedRand,
  });
  assert.equal(syncConsumed.reset, false);
  assert.equal(syncConsumed.consumed, true);
  assert.equal(sessions.get('gemini').lastConsumptionAtMs, t3h);

  // 3) 距离起点 6h，但距离上次消耗仅 3h (< 5h) -> 模拟关闭界面后重启恢复，应保留统计
  const serialized = serializeBurnForecastSessions(sessions);
  const restoredActive = hydrateBurnForecastSessions(serialized, BASE_TIME + 6 * HOUR_MS, fixedRand);
  assert.equal(restoredActive.get('gemini').active, true);
  assert.equal(restoredActive.get('gemini').lastConsumptionAtMs, t3h);
  assert.equal(hasBurnForecastIdleExpired(restoredActive.get('gemini'), BASE_TIME + 6 * HOUR_MS), false);

  // 4) 距离上次消耗满 5h (t3h + 5h = BASE_TIME + 8h) 无新消耗 -> 重启恢复自动清空
  const tExpired = t3h + BURN_FORECAST_IDLE_RESET_MS;
  const restoredExpired = hydrateBurnForecastSessions(serialized, tExpired, fixedRand);
  assert.equal(restoredExpired.get('gemini').active, false);
  assert.equal(restoredExpired.get('gemini').turnCount, 0);

  // 5) 在线状态下 5h 无新消耗也会被 syncBurnForecastPoolWindow 重置
  const syncExpired = syncBurnForecastPoolWindow({
    sessionsByPool: restoredActive,
    poolId: 'gemini',
    pool: makePool({
      poolId: 'gemini',
      weeklyPct: 79,
      weeklyResetMs: BASE_TIME + 6 * DAY_MS,
      fiveHourPct: 75,
      fiveHourResetMs: BASE_TIME + 12 * HOUR_MS,
    }),
    nowMs: tExpired,
    randomFn: fixedRand,
  });
  assert.equal(syncExpired.reset, true);
  assert.equal(restoredActive.get('gemini').active, false);
});

test('周额度四档边界、极端不到 1 天、1h 容差优先周额度、均无法用尽按当前跑道提醒', () => {
  const fixedRand = () => 0; // targetTurns = 5

  // 辅助函数：跑满 5 轮并评估
  function runCase({ startPool, endPool, elapsedMs = HOUR_MS, activeBar = '5h' }) {
    const sessions = new Map();
    recordBurnForecastQuestionStart({
      sessionsByPool: sessions,
      poolId: startPool.poolId,
      pool: startPool,
      nowMs: BASE_TIME,
      randomFn: fixedRand,
    });
    let res = null;
    for (let i = 0; i < 5; i++) {
      res = evaluateBurnForecastOnTurnComplete({
        sessionsByPool: sessions,
        poolId: endPool.poolId,
        pool: endPool,
        activeBar,
        nowMs: BASE_TIME + elapsedMs,
        randomFn: fixedRand,
      });
    }
    return res;
  }

  // 1) 很快用尽 (>= 3.5 天提前) 且耗尽 < 1 天 -> dayLessThanOne = true，且与 5h 差 <= 1h 时优先周额度
  // 1h 消耗周 50% (剩余 20% -> 0.4h 后耗尽，离 6 天重置提前 ~5.98 天)，5h 消耗 50% (剩余 10% -> 0.2h 后耗尽，差 0.2h <= 1h)
  const fastTie = runCase({
    startPool: makePool({ weeklyPct: 70, fiveHourPct: 60 }),
    endPool: makePool({ weeklyPct: 20, fiveHourPct: 10 }),
  });
  assert.equal(fastTie.triggered, true);
  assert.equal(fastTie.forecast.chosen, 'weekly');
  assert.equal(fastTie.forecast.category, 'forecastWeeklyFast');
  assert.equal(fastTie.forecast.vars.dayLessThanOne, true);

  // 2) 可以用尽 (1.5 <= leadDays < 3.5)：重置在 5 天后，当前周剩余 50%，1h 消耗 0.8333% -> 60h (2.5 天后) 耗尽，提前 2.5 天
  // 5h 1h 消耗 5%，剩余 95% -> 19h 后耗尽 (> 4h 重置，5h 不会耗尽)
  const reachRes = runCase({
    startPool: makePool({
      weeklyPct: 50 + 50 / 60,
      weeklyResetMs: BASE_TIME + HOUR_MS + 5 * DAY_MS,
      fiveHourPct: 100,
    }),
    endPool: makePool({
      weeklyPct: 50,
      weeklyResetMs: BASE_TIME + HOUR_MS + 5 * DAY_MS,
      fiveHourPct: 95,
    }),
  });
  assert.equal(reachRes.triggered, true);
  assert.equal(reachRes.forecast.chosen, 'weekly');
  assert.equal(reachRes.forecast.category, 'forecastWeeklyReach');
  assert.equal(reachRes.forecast.vars.day, '3');

  // 3) 刚好用尽 (-1 <= leadDays < 1.5)：重置在 2 天后，预计 2.5 天后耗尽 (leadDays = -0.5)
  const onTimeRes = runCase({
    startPool: makePool({
      weeklyPct: 50 + 50 / 60,
      weeklyResetMs: BASE_TIME + HOUR_MS + 2 * DAY_MS,
      fiveHourPct: 100,
    }),
    endPool: makePool({
      weeklyPct: 50,
      weeklyResetMs: BASE_TIME + HOUR_MS + 2 * DAY_MS,
      fiveHourPct: 95,
    }),
  });
  assert.equal(onTimeRes.triggered, true);
  assert.equal(onTimeRes.forecast.chosen, 'weekly');
  assert.equal(onTimeRes.forecast.category, 'forecastWeeklyOnTime');

  // 4) 均无法用尽时：activeBar = '5h' -> forecast5hPlenty；activeBar = 'weekly' -> forecastWeeklyPlenty
  const plentyStart = makePool({
    weeklyPct: 90,
    weeklyResetMs: BASE_TIME + HOUR_MS + 2 * DAY_MS,
    fiveHourPct: 100,
    fiveHourResetMs: BASE_TIME + HOUR_MS + 3 * HOUR_MS,
  });
  const plentyEnd = makePool({
    weeklyPct: 89.5, // 0.5%/h -> 179h (~7.45d) 后耗尽，leadDays = -5.45 < -1
    weeklyResetMs: BASE_TIME + HOUR_MS + 2 * DAY_MS,
    fiveHourPct: 95, // 5%/h -> 19h 后耗尽 (> 3h 重置)
    fiveHourResetMs: BASE_TIME + HOUR_MS + 3 * HOUR_MS,
  });
  const plenty5h = runCase({ startPool: plentyStart, endPool: plentyEnd, activeBar: '5h' });
  assert.equal(plenty5h.triggered, true);
  assert.equal(plenty5h.forecast.chosen, '5h');
  assert.equal(plenty5h.forecast.category, 'forecast5hPlenty');

  const plentyWk = runCase({ startPool: plentyStart, endPool: plentyEnd, activeBar: 'weekly' });
  assert.equal(plentyWk.triggered, true);
  assert.equal(plentyWk.forecast.chosen, 'weekly');
  assert.equal(plentyWk.forecast.category, 'forecastWeeklyPlenty');
});

test('配置默认值、配置校验与中英文 i18n 文案齐全', () => {
  assert.equal(DEFAULT_CONFIG.burnForecastEnabled, true);
  const rec = reconcileConfig({ burnForecastEnabled: false });
  assert.equal(rec.config.burnForecastEnabled, false);
  assert.deepEqual(sanitizeConfigPatch({ burnForecastEnabled: false }), { burnForecastEnabled: false });
  assert.deepEqual(sanitizeConfigPatch({ burnForecastEnabled: 'yes' }), {});

  const categories = [
    'forecastWeeklyReach',
    'forecastWeeklyFast',
    'forecastWeeklyOnTime',
    'forecastWeeklyPlenty',
    'forecast5hReach',
    'forecast5hPlenty',
  ];
  for (const loc of ['zh-CN', 'en']) {
    for (const cat of categories) {
      const lines = BUBBLE_LINES_BY_LOCALE[loc][cat];
      assert.ok(Array.isArray(lines) && lines.length > 0, `Missing ${loc}.${cat}`);
    }
    assert.ok(t('settings.burnForecast.label', null, loc));
    assert.ok(t('settings.burnForecast.desc', null, loc));
    assert.ok(t('bubble.vars.lessThanOneDay', null, loc));
  }
});
