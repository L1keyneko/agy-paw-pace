import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateQuotaSample,
  recordQuotaSample,
  resetAllCalibration,
  resetPoolCalibration,
} from '../src/engine/calibration.mjs';

function makePool(poolId, rem5h, remWeek, reset5h = 1_700_018_000_000, resetWeek = 1_700_600_000_000) {
  return {
    poolId,
    fiveHour: { remainingPct: rem5h, resetMs: reset5h, disabled: false },
    weekly: { remainingPct: remWeek, resetMs: resetWeek, disabled: false },
  };
}

test('calibration stays calibrating below 0.5% week delta and transitions to calibrated', () => {
  let doc = resetAllCalibration();
  const s1 = recordQuotaSample(doc, makePool('gemini', 100, 100), makePool('gemini', 98.5, 99.7), {
    nowMs: 1000,
  });
  doc = s1.calibration;
  assert.equal(s1.accepted, true);
  assert.equal(s1.poolCalibration.status, 'calibrating');
  assert.equal(s1.poolCalibration.k, null);
  assert.ok(Math.abs(s1.poolCalibration.provisionalK - 5) < 1e-9);

  // 累计周消耗达到 0.3 + 0.3 = 0.6 >= 0.5%
  const s2 = recordQuotaSample(doc, makePool('gemini', 98.5, 99.7), makePool('gemini', 96.4, 99.4), {
    nowMs: 2000,
  });
  doc = s2.calibration;
  assert.equal(s2.accepted, true);
  assert.equal(s2.poolCalibration.status, 'calibrated');
  // sum5h = 1.5 + 2.1 = 3.6; sumWeek = 0.3 + 0.3 = 0.6 -> k = 6.0
  assert.ok(Math.abs(s2.poolCalibration.k - 6) < 1e-9);
});

test('evaluateQuotaSample enforces all 4 filtering rules and bounds [1, 25]', () => {
  // 1. pool mismatch
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 90, 90), makePool('claude', 85, 89)).reason,
    'pool_mismatch'
  );

  // 2. reset_5h / reset_week changed (> 60s tolerance rejected, <= 60s jitter accepted)
  const smallJitter = evaluateQuotaSample(
    makePool('gemini', 90, 90, 100_000, 900_000),
    makePool('gemini', 85, 89, 105_000, 905_000)
  );
  assert.equal(smallJitter.valid, true);
  assert.equal(smallJitter.sample.ratio, 5);

  assert.equal(
    evaluateQuotaSample(
      makePool('gemini', 90, 90, 100_000, 900_000),
      makePool('gemini', 85, 89, 200_000, 900_000)
    ).reason,
    'window_reset_changed'
  );
  assert.equal(
    evaluateQuotaSample(
      makePool('gemini', 90, 90, 100_000, 900_000),
      makePool('gemini', 85, 89, 100_000, 1_000_000)
    ).reason,
    'window_reset_changed'
  );

  // 3a. no net consumption or refill
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 95, 89)).reason,
    'no_net_consumption'
  );
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 88, 90)).reason,
    'no_net_consumption'
  );

  // 3b. 5h hit zero truncation (next5h === 0) rejected
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 5, 90), makePool('gemini', 0, 88)).reason,
    'five_hour_clamped_zero'
  );

  // 4. ratio out of [1, 25]
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 89.5, 89)).reason,
    'ratio_out_of_bounds'
  );
  assert.equal(
    evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 60, 89)).reason,
    'ratio_out_of_bounds'
  );

  // 边界 k = 1 与 k = 25 均应放行
  const lowBound = evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 89, 89));
  assert.equal(lowBound.valid, true);
  assert.equal(lowBound.sample.ratio, 1);

  const highBound = evaluateQuotaSample(makePool('gemini', 90, 90), makePool('gemini', 65, 89));
  assert.equal(highBound.valid, true);
  assert.equal(highBound.sample.ratio, 25);
});

test('sliding window trims old samples, preserves persistedK, and supports pool/all reset', () => {
  let doc = resetAllCalibration();
  let cur5h = 100;
  let curWk = 100;
  for (let i = 0; i < 6; i++) {
    const prev = makePool('claude', cur5h, curWk);
    cur5h -= 2; // 2%
    curWk -= 0.4; // 0.4% -> k = 5
    const next = makePool('claude', cur5h, curWk);
    // 前 3 次按 1.0% 达标并写下 persistedK；后 3 次即使提高门槛到 2.0% 且只保留最新 3 条 (1.2%)，仍保持 calibrated
    doc = recordQuotaSample(doc, prev, next, {
      nowMs: 1000 + i,
      maxSamples: 3,
      minWeekDeltaPct: i < 3 ? 1.0 : 2.0,
    }).calibration;
  }

  // 仅保留最新 3 条样本 (sumWeek = 1.2 < 2.0)，但因曾经达标过 persistedK 保持 calibrated
  const claudeCal = doc.pools.claude;
  assert.equal(claudeCal.sampleCount, 3);
  assert.equal(claudeCal.status, 'calibrated');
  assert.ok(Math.abs(claudeCal.k - 5) < 1e-9);

  // 重置单池
  doc = recordQuotaSample(doc, makePool('gemini', 90, 90), makePool('gemini', 86, 89)).calibration;
  doc = resetPoolCalibration(doc, 'claude');
  assert.equal(doc.pools.claude.status, 'calibrating');
  assert.equal(doc.pools.claude.k, null);
  assert.equal(doc.pools.gemini.sampleCount, 1);
});
