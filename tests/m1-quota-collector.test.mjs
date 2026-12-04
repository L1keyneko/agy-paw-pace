import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuotaCollector } from '../src/quota/collector.mjs';

function makeSummary(fraction = 0.8) {
  return {
    groups: [
      {
        displayName: 'Google Gemini',
        buckets: [
          {
            bucketId: 'gemini-5h',
            window: '18000s',
            remainingFraction: fraction,
            resetTime: '2026-12-05T05:00:00.000Z',
          },
        ],
      },
    ],
  };
}

test('forceRefresh enforces >= 60s hard cooldown even if smaller cooldown is passed', async () => {
  let now = 1_000_000;
  const calls = [];
  const lsClient = {
    async retrieveUserQuotaSummary(opts) {
      calls.push({ method: 'RetrieveUserQuotaSummary', ...opts });
      return { ok: true, data: makeSummary(0.75) };
    },
    async getUserStatus() {
      calls.push({ method: 'GetUserStatus' });
      return { ok: false, error: 'unused' };
    },
  };

  const collector = createQuotaCollector({
    lsClient,
    nowFn: () => now,
    forceCooldownMs: 1000, // 应被钳位至 >= 60_000ms
    cacheMaxAgeMs: 10_000,
  });
  assert.equal(collector.getEffectiveCooldownMs(), 60_000);

  const r1 = await collector.refresh({ forceRefresh: true, accountKey: 'acct_a', windowId: 'win1' });
  assert.equal(r1.ok, true);
  assert.equal(r1.downgraded, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].forceRefresh, true);

  // 30s 后仍在冷却期，强制刷新必须被降级阻断且不触发新 RPC
  now += 30_000;
  const r2 = await collector.refresh({ forceRefresh: true, accountKey: 'acct_a', windowId: 'win1' });
  assert.equal(r2.ok, true);
  assert.equal(r2.downgraded, true);
  assert.equal(r2.source, 'cooldown_cached');
  assert.equal(r2.cooldownRemainingMs, 30_000);
  assert.equal(calls.length, 1);

  // 推进至满 60_000ms 后放行
  now += 30_000;
  const r3 = await collector.refresh({ forceRefresh: true, accountKey: 'acct_a', windowId: 'win1' });
  assert.equal(r3.ok, true);
  assert.equal(r3.downgraded, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].forceRefresh, true);
});

test('cooldown is isolated by accountKey and windowId', async () => {
  const now = 2_000_000;
  const calls = [];
  const lsClient = {
    async retrieveUserQuotaSummary(opts) {
      calls.push(opts);
      return { ok: true, data: makeSummary(0.9) };
    },
    async getUserStatus() {
      return { ok: false };
    },
  };

  const collector = createQuotaCollector({ lsClient, nowFn: () => now });

  await collector.refresh({ forceRefresh: true, accountKey: 'acct_1', windowId: 'win_1' });
  await collector.refresh({ forceRefresh: true, accountKey: 'acct_1', windowId: 'win_2' });
  await collector.refresh({ forceRefresh: true, accountKey: 'acct_2', windowId: 'win_1' });

  assert.equal(calls.length, 3);
});

test('dedupes concurrent in-flight requests and falls back to GetUserStatus', async () => {
  const now = 3_000_000;
  let summaryCalls = 0;
  let statusCalls = 0;
  const lsClient = {
    async retrieveUserQuotaSummary() {
      summaryCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { ok: false, statusCode: 503, error: 'summary unavailable' };
    },
    async getUserStatus() {
      statusCalls += 1;
      return {
        ok: true,
        data: {
          userStatus: {
            email: 'tester@example.com',
            clientModelConfigs: [
              {
                label: 'Gemini 4 Neon',
                quotaInfo: { remainingFraction: 0.42, resetTime: '2026-12-05T06:00:00.000Z' },
              },
            ],
          },
        },
      };
    },
  };

  const collector = createQuotaCollector({ lsClient, nowFn: () => now });
  const [a, b, c] = await Promise.all([
    collector.refresh({ forceRefresh: false }),
    collector.refresh({ forceRefresh: false }),
    collector.refresh({ forceRefresh: false }),
  ]);

  assert.equal(summaryCalls, 1);
  assert.equal(statusCalls, 1);
  assert.equal(a.ok, true);
  assert.equal(b.deduped || c.deduped, true);
  assert.equal(a.snapshot.source, 'get_user_status_fallback');
  assert.equal(a.snapshot.poolsById.gemini.buckets[0].remainingPct, 42);
});
