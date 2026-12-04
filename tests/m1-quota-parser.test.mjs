import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectModelPoolFromText,
  normalizeQuotaBucket,
  parseGetUserStatusFallback,
  parseUserQuotaSummary,
} from '../src/quota/parser.mjs';

test('parseUserQuotaSummary parses primary and unknown pools with precision preserved', () => {
  const raw = {
    groups: [
      {
        displayName: 'Anthropic Claude',
        buckets: [
          {
            bucketId: 'claude-5h',
            window: '18000s',
            remainingFraction: 0.83456,
            resetTime: '2026-12-05T03:00:00.000Z',
          },
          {
            bucketId: 'claude-week',
            window: '604800s',
            remainingFraction: 0.72,
            resetTime: '2026-12-10T00:00:00.000Z',
          },
        ],
      },
      {
        displayName: 'Google Gemini',
        buckets: [
          {
            bucketId: 'gemini-5h',
            window: '5h',
            remainingFraction: 1,
          },
          {
            bucketId: 'gemini-week',
            window: '7d',
            remainingFraction: 0.9125,
            resetTime: '2026-12-11T00:00:00.000Z',
          },
        ],
      },
      {
        displayName: 'Custom Future Pool',
        buckets: [
          {
            bucketId: 'custom-5h',
            window: '18000s',
            remainingFraction: 0.5,
            resetTime: '2026-12-05T02:00:00.000Z',
          },
        ],
      },
    ],
  };

  const parsed = parseUserQuotaSummary(raw, 1700000000000);
  assert.equal(parsed.source, 'quota_summary');
  assert.deepEqual(
    parsed.pools.map((p) => p.poolId),
    ['gemini', 'claude', 'custom_future_pool']
  );

  const claude = parsed.poolsById.claude;
  assert.equal(claude.fiveHour.remainingFraction, 0.83456);
  assert.ok(Math.abs(claude.fiveHour.remainingPct - 83.456) < 1e-9);
  assert.equal(claude.fiveHour.unactivated, false);
  assert.equal(claude.weekly.windowKind, 'weekly');

  const gemini = parsed.poolsById.gemini;
  assert.equal(gemini.fiveHour.unactivated, true);
  assert.equal(gemini.weekly.remainingPct, 91.25);

  assert.equal(parsed.poolsById.custom_future_pool.fiveHour.remainingPct, 50);
});

test('normalizeQuotaBucket handles proto3 omitted zero vs missing empty bucket', () => {
  const omittedZero = normalizeQuotaBucket({
    bucketId: 'gemini-5h',
    window: '18000s',
    resetTime: '2026-12-05T01:00:00.000Z',
  });
  assert.ok(omittedZero);
  assert.equal(omittedZero.remainingFraction, 0);
  assert.equal(omittedZero.remainingPct, 0);
  assert.equal(omittedZero.inferredZero, true);

  const explicitZero = normalizeQuotaBucket({
    bucketId: 'gemini-5h',
    window: '18000s',
    remainingFraction: 0,
    resetTime: '2026-12-05T01:00:00.000Z',
  });
  assert.ok(explicitZero);
  assert.equal(explicitZero.remainingFraction, 0);
  assert.equal(explicitZero.inferredZero, false);

  const emptyBucket = normalizeQuotaBucket({
    bucketId: 'empty',
    window: '18000s',
  });
  assert.equal(emptyBucket, null);
});

test('parseGetUserStatusFallback parses clientModelConfigs and hashes email', () => {
  const raw = {
    userStatus: {
      email: 'Likey@Example.COM',
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: 'Gemini 4 Neon',
            modelOrAlias: { model: 'gemini-4-neon' },
            quotaInfo: {
              remainingFraction: 0.65,
              resetTime: '2026-12-05T04:00:00.000Z',
            },
          },
          {
            label: 'Claude Opus 4.5',
            modelOrAlias: { model: 'claude-opus-4-5' },
            quotaInfo: {
              resetTime: '2026-12-05T04:00:00.000Z',
            },
          },
        ],
      },
    },
  };

  const fallback = parseGetUserStatusFallback(raw, 12345);
  assert.equal(fallback.source, 'get_user_status_fallback');
  assert.match(fallback.accountKey, /^acct_[a-f0-9]{12}$/);
  assert.equal(JSON.stringify(fallback).toLowerCase().includes('likey@example.com'), false);
  assert.equal(fallback.poolsById.gemini.buckets[0].remainingFraction, 0.65);
  assert.equal(fallback.poolsById.claude.buckets[0].remainingFraction, 0);
  assert.equal(fallback.poolsById.claude.buckets[0].inferredZero, true);
});

test('detectModelPoolFromText maps model labels to expected pools', () => {
  assert.equal(detectModelPoolFromText('Gemini 4 Neon (XHigh)'), 'gemini');
  assert.equal(detectModelPoolFromText('Claude Sonnet 4.5'), 'claude');
  assert.equal(detectModelPoolFromText('Gemini 4 Argon'), 'argon');
  assert.equal(detectModelPoolFromText('Unknown Model', 'gemini'), 'gemini');
});
