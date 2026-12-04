import { DEFAULT_CACHE_MAX_AGE_MS, FORCE_REFRESH_COOLDOWN_MS } from '../shared/constants.mjs';
import { parseGetUserStatusFallback, parseUserQuotaSummary } from './parser.mjs';

/**
 * 创建带 60s 硬性冷却守卫（按 accountKey + windowId 隔离）与双接口兜底的额度采集器。
 */
export function createQuotaCollector({
  lsClient,
  nowFn = () => Date.now(),
  forceCooldownMs = FORCE_REFRESH_COOLDOWN_MS,
  cacheMaxAgeMs = DEFAULT_CACHE_MAX_AGE_MS,
  onSnapshot,
  onError,
  logger,
} = {}) {
  // 硬性冷却下限：绝不允许小于 60 秒
  const effectiveCooldownMs = Math.max(
    FORCE_REFRESH_COOLDOWN_MS,
    Number(forceCooldownMs) || FORCE_REFRESH_COOLDOWN_MS
  );
  const effectiveCacheMaxAgeMs = Math.max(0, Number(cacheMaxAgeMs ?? DEFAULT_CACHE_MAX_AGE_MS));

  const lastForceRefreshAt = new Map();
  const inFlight = new Map();
  let cachedSnapshot = null;
  let lastAccountKey = 'default';
  let lastError = '';

  function buildScopeKey(accountKey, windowId) {
    const acct = String(accountKey || lastAccountKey || 'default').trim() || 'default';
    const win = String(windowId || 'main').trim() || 'main';
    return `${acct}::${win}`;
  }

  function getCooldownStatus({ accountKey = 'default', windowId = 'main' } = {}) {
    const scopeKey = buildScopeKey(accountKey, windowId);
    const now = nowFn();
    const lastAt = lastForceRefreshAt.get(scopeKey) || 0;
    const elapsed = now - lastAt;
    const remainingMs = lastAt > 0 && elapsed < effectiveCooldownMs ? effectiveCooldownMs - elapsed : 0;
    return {
      scopeKey,
      inCooldown: remainingMs > 0,
      remainingMs,
      nextAllowedAtMs: remainingMs > 0 ? lastAt + effectiveCooldownMs : now,
      cooldownMs: effectiveCooldownMs,
    };
  }

  async function executeFetch({ isRemoteForce, reason, scopeKey }) {
    const now = nowFn();
    const summaryRes = await lsClient.retrieveUserQuotaSummary({ forceRefresh: isRemoteForce });
    let parsed = summaryRes && summaryRes.ok ? parseUserQuotaSummary(summaryRes.data, now) : null;

    if (!parsed || parsed.pools.length === 0) {
      const statusRes = await lsClient.getUserStatus();
      const fallback = statusRes && statusRes.ok ? parseGetUserStatusFallback(statusRes.data, now) : null;
      if (fallback && fallback.pools.length > 0) {
        parsed = fallback;
        if (fallback.accountKey && fallback.accountKey !== 'default') {
          lastAccountKey = fallback.accountKey;
        }
      } else {
        const errMsg =
          (summaryRes && !summaryRes.ok && summaryRes.error) ||
          (statusRes && !statusRes.ok && statusRes.error) ||
          'No quota pools returned from Language Server';
        lastError = errMsg;
        if (typeof onError === 'function') {
          try {
            onError(errMsg, { reason, forceRefresh: isRemoteForce, scopeKey });
          } catch {}
        }
        return {
          ok: false,
          error: errMsg,
          snapshot: cachedSnapshot,
        };
      }
    }

    lastError = '';
    const prevSnapshot = cachedSnapshot;
    cachedSnapshot = parsed;
    if (typeof onSnapshot === 'function') {
      try {
        await onSnapshot(parsed, prevSnapshot, {
          reason,
          forceRefresh: isRemoteForce,
          scopeKey,
        });
      } catch (err) {
        if (logger && typeof logger.warn === 'function') {
          logger.warn('onSnapshot callback error:', err && err.message ? err.message : err);
        }
      }
    }
    return {
      ok: true,
      snapshot: parsed,
    };
  }

  async function refresh({
    forceRefresh = false,
    reason = 'manual',
    accountKey = 'default',
    windowId = 'main',
    maxAgeMs,
  } = {}) {
    const cooldown = getCooldownStatus({ accountKey, windowId });
    const now = nowFn();
    let isRemoteForce = Boolean(forceRefresh);
    let downgraded = false;

    if (isRemoteForce && cooldown.inCooldown) {
      downgraded = true;
      isRemoteForce = false;
      if (cachedSnapshot) {
        return {
          ok: true,
          snapshot: cachedSnapshot,
          source: 'cooldown_cached',
          downgraded: true,
          cooldownRemainingMs: cooldown.remainingMs,
          reason,
        };
      }
    }

    const cacheWindow = maxAgeMs === undefined ? effectiveCacheMaxAgeMs : Math.max(0, Number(maxAgeMs) || 0);
    if (!isRemoteForce && cachedSnapshot && now - cachedSnapshot.fetchedAtMs < cacheWindow) {
      return {
        ok: true,
        snapshot: cachedSnapshot,
        source: 'cache',
        downgraded,
        cooldownRemainingMs: cooldown.remainingMs,
        reason,
      };
    }

    const flightKey = `${cooldown.scopeKey}::${isRemoteForce ? 'force' : 'soft'}`;
    if (inFlight.has(flightKey)) {
      const shared = await inFlight.get(flightKey);
      return {
        ...shared,
        deduped: true,
        downgraded: downgraded || shared.downgraded,
      };
    }

    if (isRemoteForce) {
      // 发起前立即占位，防止并发穿透冷却守卫
      lastForceRefreshAt.set(cooldown.scopeKey, now);
    }

    const promise = (async () => {
      const outcome = await executeFetch({
        isRemoteForce,
        reason,
        scopeKey: cooldown.scopeKey,
      });
      const updatedCooldown = getCooldownStatus({ accountKey, windowId });
      return {
        ok: outcome.ok,
        snapshot: outcome.snapshot,
        error: outcome.error || '',
        source: outcome.ok ? outcome.snapshot.source : 'error',
        downgraded,
        cooldownRemainingMs: updatedCooldown.remainingMs,
        reason,
      };
    })();

    inFlight.set(flightKey, promise);
    try {
      return await promise;
    } finally {
      inFlight.delete(flightKey);
    }
  }

  function getCachedSnapshot() {
    return cachedSnapshot;
  }

  function getLastError() {
    return lastError;
  }

  return {
    refresh,
    getCooldownStatus,
    getCachedSnapshot,
    getLastError,
    getEffectiveCooldownMs: () => effectiveCooldownMs,
  };
}
