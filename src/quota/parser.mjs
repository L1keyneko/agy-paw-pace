import { QUOTA_FAMILY_RULES } from '../shared/constants.mjs';
import { hashAccountId } from '../shared/fs-safe.mjs';

const UNIT_SECONDS = Object.freeze({
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
});

const WINDOW_ORDER = Object.freeze({
  '5h': 0,
  daily: 1,
  weekly: 2,
  monthly: 3,
  other: 4,
});

const WINDOW_LABELS = Object.freeze({
  '5h': '5-hour',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
});

/**
 * 解析窗口时长为秒数；支持字符串（18000s/5h/7d）、数字秒、protobuf Duration。
 */
export function parseWindowSeconds(windowVal) {
  if (typeof windowVal === 'number') {
    return Number.isFinite(windowVal) && windowVal > 0 ? windowVal : 0;
  }
  if (windowVal && typeof windowVal === 'object') {
    const secs = Number(windowVal.seconds ?? 0);
    const nanos = Number(windowVal.nanos ?? 0);
    const total = (Number.isFinite(secs) ? secs : 0) + (Number.isFinite(nanos) ? nanos / 1e9 : 0);
    return total > 0 ? total : 0;
  }
  const text = String(windowVal || '').trim();
  if (!text) return 0;
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    return Number(text);
  }
  const m = /^\s*(\d+(?:\.\d+)?)\s*([smhdw])\s*$/i.exec(text);
  if (!m) return 0;
  const unit = UNIT_SECONDS[m[2].toLowerCase()];
  return unit ? Number(m[1]) * unit : 0;
}

/**
 * 识别配额窗口类型：5h / weekly / daily / monthly / other。
 */
export function classifyQuotaWindow(windowVal, ...hints) {
  const seconds = parseWindowSeconds(windowVal);
  if (seconds > 0) {
    if (Math.abs(seconds - 18000) <= 60) {
      return { kind: '5h', seconds, label: WINDOW_LABELS['5h'] };
    }
    if (Math.abs(seconds - 86400) <= 60) {
      return { kind: 'daily', seconds, label: WINDOW_LABELS.daily };
    }
    if (Math.abs(seconds - 604800) <= 60) {
      return { kind: 'weekly', seconds, label: WINDOW_LABELS.weekly };
    }
    const hours = seconds / 3600;
    const label = hours >= 48 && hours % 24 === 0 ? `${hours / 24}-day` : `${Number(hours.toFixed(1))}-hour`;
    return { kind: 'other', seconds, label };
  }

  const joined = [typeof windowVal === 'string' ? windowVal : '', ...hints]
    .filter((t) => typeof t === 'string' && t)
    .join(' ')
    .toLowerCase();

  if (/week|7\s*-?\s*d(ay)?\b|168\s*h|604800/.test(joined)) {
    return { kind: 'weekly', seconds: 604800, label: WINDOW_LABELS.weekly };
  }
  if (/(^|[^\d.])5\s*-?\s*h(our|r)?s?\b|five[\s_-]*hour|18000/.test(joined)) {
    return { kind: '5h', seconds: 18000, label: WINDOW_LABELS['5h'] };
  }
  if (/\bdaily\b|\bday\b|24\s*-?\s*h|86400/.test(joined)) {
    return { kind: 'daily', seconds: 86400, label: WINDOW_LABELS.daily };
  }
  if (/month|30\s*-?\s*d/.test(joined)) {
    return { kind: 'monthly', seconds: 2592000, label: WINDOW_LABELS.monthly };
  }
  return { kind: 'other', seconds: 0, label: '' };
}

/**
 * 匹配配额池家族，未命中内置规则时允许动态 poolId 兜底。
 */
export function classifyPoolFamily(...texts) {
  const joined = texts.filter((t) => typeof t === 'string' && t.trim()).join(' ');
  if (!joined) return null;
  for (const rule of QUOTA_FAMILY_RULES) {
    if (rule.re.test(joined) && (!rule.excludeRe || !rule.excludeRe.test(joined))) {
      return rule;
    }
  }
  return null;
}

function clampFraction(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * 归一化单条配额 bucket（严格处理 proto3 缺省 0 值，并保留双精度浮点比例）。
 */
export function normalizeQuotaBucket(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const hasFraction =
    raw.remainingFraction !== undefined &&
    raw.remainingFraction !== null &&
    raw.remainingFraction !== '' &&
    Number.isFinite(Number(raw.remainingFraction));
  const hasAmount =
    raw.remainingAmount !== undefined &&
    raw.remainingAmount !== null &&
    raw.remainingAmount !== '' &&
    Number.isFinite(Number(raw.remainingAmount));

  const resetTime = typeof raw.resetTime === 'string' ? raw.resetTime.trim() : '';
  const parsedResetMs = resetTime ? Date.parse(resetTime) : 0;
  const resetMs = Number.isFinite(parsedResetMs) && parsedResetMs > 0 ? parsedResetMs : 0;
  const disabled = Boolean(raw.disabled);

  let remainingFraction = null;
  let inferredZero = false;

  if (hasFraction) {
    remainingFraction = clampFraction(Number(raw.remainingFraction));
  } else if (!hasAmount && resetMs > 0 && !disabled) {
    // proto3 会省略数值为 0 的标量字段；仅有 resetTime 时按已耗尽处理
    remainingFraction = 0;
    inferredZero = true;
  } else if (!hasAmount && !disabled) {
    return null;
  }

  const displayName = typeof raw.displayName === 'string' ? raw.displayName.trim() : '';
  const bucketId = typeof raw.bucketId === 'string' ? raw.bucketId.trim() : '';
  const windowInfo = classifyQuotaWindow(raw.window, bucketId, displayName);
  const remainingPct = remainingFraction === null ? null : remainingFraction * 100;
  const usedPct = remainingPct === null ? null : 100 - remainingPct;
  const unactivated =
    windowInfo.kind === '5h' &&
    remainingFraction !== null &&
    remainingFraction >= 1 - 1e-9 &&
    resetMs === 0 &&
    !disabled;

  return {
    id: bucketId || displayName || String(raw.window || windowInfo.kind || 'quota'),
    label: displayName,
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    windowKind: windowInfo.kind,
    windowSeconds: windowInfo.seconds,
    windowLabel: windowInfo.label || displayName || windowInfo.kind,
    remainingFraction,
    remainingPct,
    usedPct,
    remainingAmount: hasAmount ? Number(raw.remainingAmount) : null,
    resetTime,
    resetMs,
    disabled,
    inferredZero,
    unactivated,
  };
}

function makeFallbackPoolId(label, index) {
  const slug = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || `pool_${index}`;
}

function finalizePools(poolMap) {
  const familyOrder = new Map(QUOTA_FAMILY_RULES.map((r, idx) => [r.key, idx]));
  const pools = [];

  for (const pool of poolMap.values()) {
    if (!pool.buckets.length) continue;
    pool.buckets.sort(
      (a, b) =>
        (WINDOW_ORDER[a.windowKind] ?? 9) - (WINDOW_ORDER[b.windowKind] ?? 9) ||
        (a.resetMs || 0) - (b.resetMs || 0)
    );
    pool.fiveHour = pool.buckets.find((b) => b.windowKind === '5h') || null;
    pool.weekly = pool.buckets.find((b) => b.windowKind === 'weekly') || null;
    pools.push(pool);
  }

  pools.sort((a, b) => {
    const aPrimary = a.primary ? 0 : 1;
    const bPrimary = b.primary ? 0 : 1;
    if (aPrimary !== bPrimary) return aPrimary - bPrimary;

    const aRank = familyOrder.has(a.family) ? familyOrder.get(a.family) : 999;
    const bRank = familyOrder.has(b.family) ? familyOrder.get(b.family) : 999;
    if (aRank !== bRank) return aRank - bRank;

    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.label.localeCompare(b.label);
  });

  const poolsById = {};
  for (const pool of pools) {
    poolsById[pool.poolId] = pool;
  }
  return { pools, poolsById };
}

function ensurePoolEntry(poolMap, { poolId, familyRule, label, description, orderIndex }) {
  let pool = poolMap.get(poolId);
  if (!pool) {
    pool = {
      poolId,
      family: familyRule ? familyRule.key : poolId,
      primary: Boolean(familyRule && familyRule.primary),
      label: label || (familyRule ? familyRule.label : poolId),
      description: description || '',
      orderIndex: typeof orderIndex === 'number' ? orderIndex : 9999,
      buckets: [],
      fiveHour: null,
      weekly: null,
    };
    poolMap.set(poolId, pool);
  }
  return pool;
}

/**
 * 解析主接口 RetrieveUserQuotaSummary 返回结构。
 */
export function parseUserQuotaSummary(rawRes, nowMs = Date.now()) {
  if (!rawRes || typeof rawRes !== 'object' || rawRes.error) return null;
  const root = rawRes.response && typeof rawRes.response === 'object' ? rawRes.response : rawRes;
  const poolMap = new Map();

  const rawGroups = Array.isArray(root.groups) ? root.groups : [];
  for (let gi = 0; gi < rawGroups.length; gi++) {
    const g = rawGroups[gi];
    if (!g || typeof g !== 'object') continue;
    const groupLabel = typeof g.displayName === 'string' ? g.displayName.trim() : '';
    const groupDesc = typeof g.description === 'string' ? g.description.trim() : '';
    const rawBuckets = Array.isArray(g.buckets) ? g.buckets : [];
    const hints = rawBuckets.flatMap((b) => [b && b.displayName, b && b.bucketId]);

    const familyRule =
      classifyPoolFamily(groupLabel) ||
      classifyPoolFamily(groupDesc) ||
      classifyPoolFamily(...hints);

    const basePoolId = familyRule ? familyRule.key : makeFallbackPoolId(groupLabel || g.groupId, gi);
    const existing = poolMap.get(basePoolId);
    const poolId =
      existing && existing.label && groupLabel && existing.label !== groupLabel
        ? `${basePoolId}_${gi}`
        : basePoolId;

    const pool = ensurePoolEntry(poolMap, {
      poolId,
      familyRule,
      label: groupLabel,
      description: groupDesc,
      orderIndex: gi,
    });

    for (const rb of rawBuckets) {
      const bucket = normalizeQuotaBucket(rb);
      if (bucket) pool.buckets.push(bucket);
    }
  }

  const rawTopBuckets = Array.isArray(root.buckets) ? root.buckets : [];
  for (let bi = 0; bi < rawTopBuckets.length; bi++) {
    const rb = rawTopBuckets[bi];
    const bucket = normalizeQuotaBucket(rb);
    if (!bucket) continue;
    const familyRule = classifyPoolFamily(rb.displayName, rb.bucketId, rb.description);
    const poolId = familyRule ? familyRule.key : makeFallbackPoolId(rb.displayName || rb.bucketId, bi);
    const pool = ensurePoolEntry(poolMap, {
      poolId,
      familyRule,
      label: familyRule ? familyRule.label : rb.displayName || poolId,
      description: '',
      orderIndex: 1000 + bi,
    });
    pool.buckets.push(bucket);
  }

  const { pools, poolsById } = finalizePools(poolMap);
  return {
    source: 'quota_summary',
    fetchedAtMs: nowMs,
    description: typeof root.description === 'string' ? root.description.trim() : '',
    pools,
    poolsById,
  };
}

/**
 * 解析兜底接口 GetUserStatus 返回结构（提取 clientModelConfigs[].quotaInfo，并脱敏账号标识）。
 */
export function parseGetUserStatusFallback(rawRes, nowMs = Date.now()) {
  if (!rawRes || typeof rawRes !== 'object' || rawRes.error) return null;
  const us = rawRes.userStatus && typeof rawRes.userStatus === 'object' ? rawRes.userStatus : null;
  if (!us) return null;

  const modelConfigs =
    (us.cascadeModelConfigData && Array.isArray(us.cascadeModelConfigData.clientModelConfigs)
      ? us.cascadeModelConfigData.clientModelConfigs
      : null) ||
    (Array.isArray(us.clientModelConfigs) ? us.clientModelConfigs : []);

  const poolMap = new Map();
  for (let i = 0; i < modelConfigs.length; i++) {
    const cfg = modelConfigs[i];
    if (!cfg || typeof cfg !== 'object' || !cfg.quotaInfo) continue;

    const label = String(cfg.label || cfg.modelName || '').trim();
    const modelId = String(cfg.modelOrAlias?.model || cfg.model || '').trim();
    const provider = String(cfg.provider || '').trim();
    const familyRule = classifyPoolFamily(label, modelId, provider);
    const poolId = familyRule ? familyRule.key : makeFallbackPoolId(provider || label || modelId, i);

    const bucket = normalizeQuotaBucket({
      displayName: label || modelId || poolId,
      remainingFraction: cfg.quotaInfo.remainingFraction,
      resetTime: cfg.quotaInfo.resetTime,
      disabled: cfg.quotaInfo.disabled,
    });
    if (!bucket) continue;

    const pool = ensurePoolEntry(poolMap, {
      poolId,
      familyRule,
      label: familyRule ? familyRule.label : label || poolId,
      description: '',
      orderIndex: i,
    });

    const prev = pool.buckets[0];
    if (!prev) {
      pool.buckets.push(bucket);
    } else if (
      bucket.remainingFraction !== null &&
      (prev.remainingFraction === null || bucket.remainingFraction < prev.remainingFraction)
    ) {
      pool.buckets[0] = bucket;
    }
  }

  const accountKey = hashAccountId(us.email || us.userId || '');
  const { pools, poolsById } = finalizePools(poolMap);
  return {
    source: 'get_user_status_fallback',
    fetchedAtMs: nowMs,
    accountKey,
    pools,
    poolsById,
  };
}

/**
 * 根据模型展示名称推断所属配额池 ID。
 */
export function detectModelPoolFromText(modelText, fallbackPoolId = 'gemini') {
  const familyRule = classifyPoolFamily(String(modelText || ''));
  return familyRule ? familyRule.key : fallbackPoolId;
}
