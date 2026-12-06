export const PLUGIN_NAME = 'agy-paw-pace';
export const PLUGIN_VERSION = '0.1.0';

export const ROOT_ELEMENT_ID = 'agy-paw-pace-root';
export const WINDOW_GLOBAL_KEY = '__AGY_PAW_PACE__';
export const CDP_BRIDGE_BINDING = '__agyPawPaceBridge';

export const ALLOWED_CDP_DOMAINS = Object.freeze(new Set(['Page', 'Runtime', 'Target']));

export const FORCE_REFRESH_COOLDOWN_MS = 60_000;
export const DEFAULT_CACHE_MAX_AGE_MS = 15_000;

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

export const DEFAULT_BUBBLE_LINES = Object.freeze({
  idle: ['待机占位1', '待机占位2'],
  calibrating: ['校准占位1', '校准占位2'],
  slacking: ['摸鱼占位1', '摸鱼占位2'],
  onPace: ['节奏刚好占位1', '节奏刚好占位2'],
  mildOver: ['轻微超支占位1', '轻微超支占位2'],
  heavyOver: ['超支占位1', '超支占位2'],
  critical: ['额度告急1', '额度告急2'],
  switchTo5h: ['切换5占位1', '切换5占位2'],
  switchToWeekly: ['切换7占位1', '切换7占位2'],
  strikeTrigger: ['罢工触发1', '罢工触发2'],
  strikeClicks: ['不想工作1', '不想工作2', '不想工作3'],
  overtimeUnlocked: ['不情愿开始工作1', '不情愿开始工作2'],
  weeklyResetPrompt: ['周刷新1', '周刷新2'],
  weeklyResetAction: ['周刷新3'],
  fiveHourResetPrompt: ['5刷新1', '5刷新2'],
  fiveHourResetAction: ['5刷新3'],
});

export const COLOR_SCHEMES = Object.freeze({
  follow_theme: Object.freeze({
    id: 'follow_theme',
    label: '跟随主题',
    track: null,
    surplus: null,
    overspend: '#D3D3D3',
  }),
  cat_eyes: Object.freeze({
    id: 'cat_eyes',
    label: '猫猫瞳色',
    track: '#5E72E4',
    surplus: '#FF629F',
    overspend: '#FEDB3D',
  }),
  neon_sunset: Object.freeze({
    id: 'neon_sunset',
    label: 'Neon Sunset',
    track: '#FF0055',
    surplus: '#8800FF',
    overspend: '#FF5500',
  }),
  fire_and_ice: Object.freeze({
    id: 'fire_and_ice',
    label: 'Fire&Ice',
    track: '#F0F8FF',
    surplus: '#00BFFF',
    overspend: '#FF4500',
  }),
  aurora: Object.freeze({
    id: 'aurora',
    label: 'Aurora',
    track: '#2B32B2',
    surplus: '#1488CC',
    overspend: '#7CFFC4',
  }),
  quiet_morning: Object.freeze({
    id: 'quiet_morning',
    label: 'Quiet Morning',
    track: '#5A5A6E',
    surplus: '#A4A4BF',
    overspend: '#828296',
  }),
});

export const COLOR_SCHEME_IDS = Object.freeze(Object.keys(COLOR_SCHEMES));

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  defaultBar: '5h',
  autoHideSec: 1,
  hoverExpandSec: 1,
  sleep: {
    enabled: true,
    start: '00:00',
    end: '08:00',
  },
  overtimeExemptMode: 'from_activation',
  barDirection: 'standard',
  fiveHourMode: 'smart',
  checkInEnabled: true,
  powerSaveMode: false,
  statusPillMode: 'full',
  lowQuotaThresholdPct: 10,
  theme: {
    colorScheme: 'follow_theme',
    followHostTheme: true,
    accentColor: '#5E72E4',
    opacity: 1,
    compactBarOpacity: 0.75,
  },
  pet: {
    sizePx: 32,
    spritePath: '',
  },
  bubble: {
    autoCloseSec: 5,
    lines: DEFAULT_BUBBLE_LINES,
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
