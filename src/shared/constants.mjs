import { BUBBLE_LINES_BY_LOCALE, DEFAULT_LOCALE, normalizeLocale } from './i18n.mjs';

export const PLUGIN_NAME = 'agy-paw-pace';
export const PLUGIN_VERSION = '0.3.0';

export const ROOT_ELEMENT_ID = 'agy-paw-pace-root';
export const WINDOW_GLOBAL_KEY = '__AGY_PAW_PACE__';
export const CDP_BRIDGE_BINDING = '__agyPawPaceBridge';

export const ALLOWED_CDP_DOMAINS = Object.freeze(new Set(['Page', 'Runtime', 'Target']));

export const FORCE_REFRESH_COOLDOWN_MS = 60_000;
export const DEFAULT_CACHE_MAX_AGE_MS = 15_000;
export const ACTIVE_TURN_REFRESH_INTERVAL_MS = 60_000;

export const INPUT_BOX_SELECTORS = Object.freeze([
  '[data-testid="agent-input-box"]',
  '[data-testid*="agent-input"]',
  '[data-testid*="chat-input"]',
  'form:has([contenteditable="true"])',
  '[role="textbox"][contenteditable="true"]',
]);

export const QUOTA_FAMILY_RULES = Object.freeze([
  {
    key: 'gemini',
    label: 'Google Gemini',
    re: /gemini|google/i,
    excludeRe: /argon/i,
    primary: true,
  },
  {
    key: 'claude',
    label: 'Anthropic Claude',
    re: /claude|anthropic|opus|sonnet|haiku/i,
    primary: true,
  },
  {
    key: 'argon',
    label: 'Gemini 4 Argon',
    re: /argon/i,
    primary: false,
  },
  {
    key: 'openai',
    label: 'OpenAI',
    re: /openai|\bgpt|codex/i,
    primary: false,
  },
]);

export const DEFAULT_BUBBLE_LINES = BUBBLE_LINES_BY_LOCALE['zh-CN'];

export const COLOR_SCHEMES = Object.freeze({
  follow_theme: Object.freeze({
    id: 'follow_theme',
    label: '跟随主题',
    track: null,
    surplus: null,
    overspend: '#D3D3D3',
    timeBar: null,
  }),
  cat_eyes: Object.freeze({
    id: 'cat_eyes',
    label: '猫猫瞳色',
    track: '#5E72E4',
    surplus: '#FF629F',
    overspend: '#FEDB3D',
    timeBar: '#C7C2E9',
  }),
  neon_sunset: Object.freeze({
    id: 'neon_sunset',
    label: 'Neon Sunset',
    track: '#FF0055',
    surplus: '#8800FF',
    overspend: '#FF5500',
    timeBar: '#FFDD00',
  }),
  fire_and_ice: Object.freeze({
    id: 'fire_and_ice',
    label: 'Fire&Ice',
    track: '#F0F8FF',
    surplus: '#00BFFF',
    overspend: '#FF4500',
    timeBar: '#00BFFF',
  }),
  aurora: Object.freeze({
    id: 'aurora',
    label: 'Aurora',
    track: '#2B32B2',
    surplus: '#1488CC',
    overspend: '#7CFFC4',
    timeBar: '#0B1026',
  }),
  quiet_morning: Object.freeze({
    id: 'quiet_morning',
    label: 'Quiet Morning',
    track: '#5A5A6E',
    surplus: '#A4A4BF',
    overspend: '#828296',
    timeBar: '#EAEAEF',
  }),
});

export const COLOR_SCHEME_IDS = Object.freeze(Object.keys(COLOR_SCHEMES));

export const CONFIG_SCHEMA_VERSION = 2;

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: CONFIG_SCHEMA_VERSION,
  locale: DEFAULT_LOCALE,
  enabled: true,
  defaultBar: '5h',
  autoHideSec: 1,
  hoverExpandSec: 1,
  soundVolume: 60,
  sleep: {
    enabled: true,
    start: '00:00',
    end: '08:00',
  },
  peakHours: {
    enabled: false,
    quotaSharePct: 50,
    slots: [],
  },
  overtimeExemptMode: 'from_activation',
  barDirection: 'standard',
  fiveHourMode: 'smart',
  checkInEnabled: true,
  resetSparklesEnabled: true,
  burnForecastEnabled: true,
  powerSaveMode: false,
  featureTipsSeen: 0,
  statusPillMode: 'full',
  lowQuotaThresholdPct: 10,
  theme: {
    colorScheme: 'follow_theme',
    followHostTheme: true,
    accentColor: '#5E72E4',
    opacity: 1,
    compactBarOpacity: 0.75,
  },
  timeBar: {
    enabled: true,
    syncWithQuotaBar: false,
    customColorEnabled: false,
    customColor: '#C7C2E9',
    opacity: 0,
    dynamicColorMode: 'off',
    alertThresholdPct: 10,
  },
  pet: {
    sizePx: 32,
    spritePath: '',
    stretchBodyTop: null,
    stretchBodyBottom: null,
  },
  paceMarker: {
    sizePx: 12,
    imagePath: '',
  },
  bubble: {
    autoCloseSec: 5,
    lines: {},
  },
  updater: {
    repo: 'L1keyneko/agy-paw-pace',
    autoCheckOnStartup: true,
  },
});

const FORBIDDEN_MERGE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * 深拷贝普通 JSON 值。
 */
export function cloneJsonValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneJsonValue(item));
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_MERGE_KEYS.has(k)) continue;
      out[k] = cloneJsonValue(v);
    }
    return out;
  }
  return value;
}

/**
 * 安全深合并配置对象，过滤原型污染键。
 */
export function deepMergeConfig(base, patch) {
  const result = cloneJsonValue(isPlainObject(base) ? base : {});
  if (!isPlainObject(patch)) return result;

  for (const key of Object.keys(patch)) {
    if (FORBIDDEN_MERGE_KEYS.has(key)) continue;
    const nextVal = patch[key];
    if (nextVal === undefined) continue;
    if (isPlainObject(nextVal) && isPlainObject(result[key])) {
      result[key] = deepMergeConfig(result[key], nextVal);
    } else {
      result[key] = cloneJsonValue(nextVal);
    }
  }
  return result;
}

function arraysEqualStrings(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (String(a[i]) !== String(b[i])) return false;
  }
  return true;
}

/**
 * 配置版本顺序迁移表：未来发生字段改名、层级调整或类型变更时，在此追加 v -> v+1 纯函数。
 */
export const CONFIG_MIGRATIONS = Object.freeze({
  0: (cfg) => {
    const next = cloneJsonValue(isPlainObject(cfg) ? cfg : {});
    next.schemaVersion = 1;
    return next;
  },
  1: (cfg) => {
    const next = cloneJsonValue(isPlainObject(cfg) ? cfg : {});
    next.locale = normalizeLocale(next.locale);
    if (isPlainObject(next.bubble) && isPlainObject(next.bubble.lines)) {
      const customLines = {};
      for (const [cat, val] of Object.entries(next.bubble.lines)) {
        if (!Array.isArray(val) || val.length === 0) continue;
        const legacyDefault = DEFAULT_BUBBLE_LINES[cat];
        if (legacyDefault && arraysEqualStrings(val, legacyDefault)) continue;
        customLines[cat] = val;
      }
      next.bubble.lines = customLines;
    }
    next.schemaVersion = 2;
    return next;
  },
});

const VALID_DEFAULT_BARS = new Set(['5h', 'weekly']);
const VALID_BAR_DIRECTIONS = new Set(['standard', 'right_aligned']);
const VALID_FIVE_HOUR_MODES = new Set(['smart', 'independent']);
const VALID_EXEMPT_MODES = new Set(['from_activation', 'full_night']);
const VALID_STATUS_PILL_MODES = new Set(['full', 'dot', 'off']);
const VALID_TIME_BAR_DYNAMIC_MODES = new Set(['off', 'status', 'time']);
const TIME_HHMM_RE = /^\s*(\d{1,2}):(\d{2})\s*$/;

function isValidTimeHHMM(val) {
  if (typeof val !== 'string') return false;
  const m = TIME_HHMM_RE.exec(val);
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return false;
  if (hh === 24 && mm === 0) return true;
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function normalizePeakHoursSlot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const start = typeof raw.start === 'string' && isValidTimeHHMM(raw.start) ? raw.start.trim() : null;
  const end = typeof raw.end === 'string' && isValidTimeHHMM(raw.end) ? raw.end.trim() : null;
  if (!start || !end) return null;
  const rawDays = Array.isArray(raw.days) ? raw.days : [];
  const daySet = new Set();
  for (let i = 0; i < rawDays.length; i++) {
    const d = Number(rawDays[i]);
    if (Number.isInteger(d) && d >= 0 && d <= 6) {
      daySet.add(d);
    }
  }
  const days = Array.from(daySet).sort((a, b) => a - b);
  return { days, start, end };
}

/**
 * 集中式配置平滑升级与归并：
 * 1. 按 schemaVersion 顺序执行迁移函数；
 * 2. 深合并 DEFAULT_CONFIG 自动补齐新增字段；
 * 3. 字段级安全回退，避免单个非法值作废整份用户配置；
 * 4. 遇到未来更高版本 schemaVersion 时不做破坏性降级。
 */
export function reconcileConfig(
  rawConfig,
  { migrations = CONFIG_MIGRATIONS, targetVersion = CONFIG_SCHEMA_VERSION } = {}
) {
  const hasRawObj = isPlainObject(rawConfig);
  const rawVerNum = hasRawObj ? Number(rawConfig.schemaVersion) : 0;
  const fromVersion = Number.isInteger(rawVerNum) && rawVerNum >= 0 ? rawVerNum : 0;

  let working = hasRawObj ? cloneJsonValue(rawConfig) : {};
  let migrated = false;
  let futureVersion = false;
  let finalVersion = targetVersion;

  if (fromVersion > targetVersion) {
    futureVersion = true;
    finalVersion = fromVersion;
  } else if (fromVersion < targetVersion) {
    for (let v = fromVersion; v < targetVersion; v++) {
      const step = migrations && typeof migrations[v] === 'function' ? migrations[v] : null;
      if (step) {
        const out = step(working);
        if (isPlainObject(out)) working = out;
      }
      working.schemaVersion = v + 1;
    }
    working.schemaVersion = targetVersion;
    migrated = true;
  } else {
    working.schemaVersion = targetVersion;
  }

  const merged = deepMergeConfig(DEFAULT_CONFIG, working);
  merged.schemaVersion = finalVersion;

  // 字段级枚举安全归一化（非法取值仅回退该字段本身）
  merged.locale = normalizeLocale(merged.locale);
  const featureTipsSeenNum = Number(merged.featureTipsSeen);
  merged.featureTipsSeen =
    Number.isFinite(featureTipsSeenNum) && featureTipsSeenNum > 0 ? Math.trunc(featureTipsSeenNum) : 0;
  const soundVolumeNum = Number(merged.soundVolume);
  merged.soundVolume = Number.isFinite(soundVolumeNum)
    ? Math.round(Math.min(100, Math.max(0, soundVolumeNum)))
    : DEFAULT_CONFIG.soundVolume;
  if (!VALID_DEFAULT_BARS.has(merged.defaultBar)) merged.defaultBar = DEFAULT_CONFIG.defaultBar;
  if (!VALID_BAR_DIRECTIONS.has(merged.barDirection)) merged.barDirection = DEFAULT_CONFIG.barDirection;
  if (!VALID_FIVE_HOUR_MODES.has(merged.fiveHourMode)) merged.fiveHourMode = DEFAULT_CONFIG.fiveHourMode;
  if (!VALID_EXEMPT_MODES.has(merged.overtimeExemptMode)) {
    merged.overtimeExemptMode = DEFAULT_CONFIG.overtimeExemptMode;
  }
  if (!VALID_STATUS_PILL_MODES.has(merged.statusPillMode)) {
    merged.statusPillMode = DEFAULT_CONFIG.statusPillMode;
  }
  if (!merged.theme || !COLOR_SCHEMES[merged.theme.colorScheme]) {
    merged.theme = deepMergeConfig(DEFAULT_CONFIG.theme, merged.theme);
    merged.theme.colorScheme = DEFAULT_CONFIG.theme.colorScheme;
  }
  if (!merged.timeBar || !VALID_TIME_BAR_DYNAMIC_MODES.has(merged.timeBar.dynamicColorMode)) {
    merged.timeBar = deepMergeConfig(DEFAULT_CONFIG.timeBar, merged.timeBar);
    merged.timeBar.dynamicColorMode = DEFAULT_CONFIG.timeBar.dynamicColorMode;
  }
  if (!isPlainObject(merged.peakHours)) {
    merged.peakHours = cloneJsonValue(DEFAULT_CONFIG.peakHours);
  } else {
    merged.peakHours.enabled = Boolean(merged.peakHours.enabled);
    const shareNum = Number(merged.peakHours.quotaSharePct);
    merged.peakHours.quotaSharePct = Number.isFinite(shareNum)
      ? Math.round(Math.min(100, Math.max(0, shareNum)))
      : DEFAULT_CONFIG.peakHours.quotaSharePct;
    const rawSlots = Array.isArray(merged.peakHours.slots) ? merged.peakHours.slots : [];
    const normalizedSlots = [];
    for (let i = 0; i < rawSlots.length && normalizedSlots.length < 24; i++) {
      const slot = normalizePeakHoursSlot(rawSlots[i]);
      if (slot) normalizedSlots.push(slot);
    }
    merged.peakHours.slots = normalizedSlots;
  }

  return {
    config: merged,
    migrated,
    fromVersion,
    toVersion: finalVersion,
    futureVersion,
  };
}
