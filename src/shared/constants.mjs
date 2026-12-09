export const PLUGIN_NAME = 'agy-paw-pace';
export const PLUGIN_VERSION = '0.1.5';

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
  idle: ['今天也有在好好工作！', '没、没有在发呆 > <'],
  calibrating: ['今天要做多少喵？', '唔…'],
  slacking: ['至少现在不需要担心呢！', '人类摸猫猫，猫猫摸鱼鱼…'],
  onPace: ['其实这是一个很难触发的隐藏状态！', '精准！'],
  mildOver: ['物尽其用…猫尽其喵~', '物尽其用…喵喵喵喵？', '不会浪费呢✧'],
  heavyOver: ['稍微有些快乐…不对，是快了！', '是不是太努力了？稍微休息下吧~'],
  critical: ['工、工作都保存了吧？', 'token…自由了…', '我没有很能吃！'],
  switchTo5h: ['怎、怎么变长了？', '喵哇——'],
  switchToWeekly: ['还能吃…还能做这么多呢！', '唔…新的跑道？'],
  strikeTrigger: ['zzz…', '保持睡眠才能好好生活呢！'],
  strikeClicks: ['诶？', '不睡了吗？', '要工作吗？'],
  overtimeUnlocked: ['唔…没办法，晚上我也会好好陪你呢', '做一点就去睡喔？'],
  weeklyResetPrompt: ['好、好多米❤', '被、被饲养了吗！'],
  weeklyResetAction: ['吃饱喝足开始工作喵！'],
  extraResetExhausted: [
    '好及时的重置，他真的…我喵喵… > <',
    '发重置了呢！这就是我早早吃完的原因…（目移）',
  ],
  extraResetLow: [
    '重置到账！好、好险，差点吃完了喵…',
    '重置来啦~吃饱饱~',
  ],
  extraResetMid: [
    '下发重置啦！不用担心本周用光了喔？',
    '新的重置…工作怎么越做越多了喵！',
  ],
  extraResetHigh: [
    '重置了喔！这个周期要记得用掉呢！',
    '不做工作就会被重置追上…重置也太喜欢猫猫了喵！',
  ],
  extraResetUnused: [
    '在你没理猫猫的时候下发了新的重置…反正你也不关心吧！唔…总、总之！只要你和猫猫说话就不会再发生这种事情了喔？',
  ],
  fiveHourResetPrompt: ['嘿嘿，新的大米…原来是库存吗！', '要重新跑了呢…'],
  fiveHourResetAction: ['继续工作吧！'],
  slingshotLaunch: [
    '怎、怎么发现猫猫有膝盖的？',
    '大部分猫猫都很会落地呢~',
    '我没有吃很多！',
    '极其猫会飞~',
    '…上天猫？',
  ],
  pawConfetti: ['猫爪大派送！', 'wiiii~~~~'],
  checkInDropMiss: ['没打上卡喵…', '要从标记的位置开始跑呢——'],
  petOverlap: ['要、要撞上了 > <'],
  unlimited: ['被无限额度的用户饲养了…', 'token 自由啦~', '诶？想吃多少吃多少喵？'],
  weeklyCapHit: ['本周就到这里啦~', '要给猫猫续米喵？'],
  welcomeBack: ['你回来啦~', '我在等你呢！'],
  criticalEnter: ['要省着用了喵！', '猫猫的碗要空了喵！'],
  exhausted: ['饿肚子可没法干活呢！', '要休息 {reset} 才能跑呢…'],
  sleepApproaching: ['呼呼~', '今天快要结束了呢！', '又陪你到睡觉前呢~'],
  overtimeEnded: ['下班啦~诶，是上班了？', '出现幻觉了…在工位看到了日出！'],
  calibrationDone: ['一切都在计算之中~', '准确配速完成了喵！'],
  poolSwitched: ['全新的跑道…', '这里有 {pool} 可以跑呢！'],
  daemonError: ['采集异常，本喵什么都看不见呢…'],
});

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

export const CONFIG_SCHEMA_VERSION = 1;

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: CONFIG_SCHEMA_VERSION,
  enabled: true,
  defaultBar: '5h',
  autoHideSec: 1,
  hoverExpandSec: 1,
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
  timeBar: {
    enabled: true,
    syncWithQuotaBar: true,
    customColorEnabled: false,
    customColor: '#C7C2E9',
    opacity: 0,
    dynamicColorMode: 'off',
    alertThresholdPct: 5,
  },
  pet: {
    sizePx: 32,
    spritePath: '',
  },
  paceMarker: {
    sizePx: 12,
    imagePath: '',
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

/**
 * 配置版本顺序迁移表：未来发生字段改名、层级调整或类型变更时，在此追加 v -> v+1 纯函数。
 */
export const CONFIG_MIGRATIONS = Object.freeze({
  0: (cfg) => {
    const next = cloneJsonValue(isPlainObject(cfg) ? cfg : {});
    next.schemaVersion = 1;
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
