(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || typeof document === 'undefined') return;

  const boot = G.__AGY_PAW_PACE_BOOTSTRAP__ || {};
  const GLOBAL_KEY = '__AGY_PAW_PACE__';
  const ROOT_ID = boot.rootId || 'agy-paw-pace-root';
  const BINDING_NAME = boot.bindingName || '__agyPawPaceBridge';
  const LONG_PRESS_REFRESH_MS = 1000;
  const ACTIVE_TURN_REFRESH_INTERVAL_MS =
    Number.isFinite(Number(boot.activeTurnRefreshIntervalMs)) && Number(boot.activeTurnRefreshIntervalMs) > 0
      ? Number(boot.activeTurnRefreshIntervalMs)
      : 60_000;
  const SLINGSHOT_PULL_RATIO = 0.75;
  const SLINGSHOT_DRAG_START_PX = 8;
  const SLINGSHOT_LAUNCH_MIN_PULL_PX = 10;
  const SLINGSHOT_MAX_LAUNCH_RATIO = 15;
  const STRETCH_DRAG_START_PX = 6;
  const STRETCH_MAX_SCALE = 2;
  const STRETCH_OVERPULL_EXTRA_SCALE = 0.22;
  const STRETCH_OVERPULL_MAX_SQUEEZE_X = 0.14;
  const STRETCH_BUBBLE_TRIGGER_SCALE = 1.35;
  const STRETCH_BUBBLE_COOLDOWN_MS = 10_000;
  const STRETCH_REBOUND_MS = 460;
  const LONG_PRESS_VISUAL_DELAY_MS = 180;
  const PET_PRESS_MIN_VISUAL_MS = 70;
  const LONG_PRESS_MOVE_TOLERANCE_PX = 8;
  const DEFAULT_BAR_INSET_PX = 12;
  const COMPACT_PET_Y = -1;
  const EXPANDED_PET_Y = -13;
  const EXPAND_JUMP_DELAY_MS = 500;
  const COLLAPSE_DROP_DELAY_MS = 200;
  const JUMP_CROUCH_RATIO = 0.125;
  const JUMP_OVERSHOOT_RATIO = 0.375;
  const JUMP_CROUCH_MS = 130;
  const JUMP_RISE_MS = 180;
  const JUMP_LAND_MS = 160;
  const JUMP_SETTLE_MS = 70;
  const DROP_FALL_MS = 180;
  const DROP_SETTLE_MS = 80;
  const TICKER_STIFFNESS = 220;
  const TICKER_DAMPING = 34;
  const EXPANDED_BOUNDS_PAD_PX = 4;
  const PAW_PCT_HOLD_MS = 1000;
  const PAW_PCT_EXIT_MS = 260;
  const PAW_MULTI_CLICK_WINDOW_MS = 380;
  const PAW_CONFETTI_BUBBLE_COOLDOWN_MS = 5000;
  const SLEEP_APPROACHING_WINDOW_MS = 15 * 60_000;
  const FIVE_HOUR_WINDOW_MS = 5 * 60 * 60 * 1000;
  const WEEKLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_CONFETTI_PIECES = 64;
  const CONFETTI_FILTERS = [
    '',
    'hue-rotate(36deg) saturate(1.15) brightness(1.08)',
    'hue-rotate(92deg) saturate(1.05)',
    'hue-rotate(175deg) saturate(1.1)',
    'hue-rotate(255deg) saturate(1.15)',
    'hue-rotate(-35deg) saturate(1.2)',
  ];

  const SELECTORS =
    Array.isArray(boot.selectors) && boot.selectors.length > 0
      ? boot.selectors
      : [
          '[data-testid="agent-input-box"]',
          '[data-testid*="agent-input"]',
          '[data-testid*="chat-input"]',
          'form:has([contenteditable="true"])',
          '[role="textbox"][contenteditable="true"]',
        ];

  try {
    if (G[GLOBAL_KEY] && typeof G[GLOBAL_KEY].teardown === 'function') {
      G[GLOBAL_KEY].teardown();
    }
  } catch {}

  const Engine = G.__AGY_PAW_PACE_ENGINE__ || null;
  const Mods = G.__AGY_PAW_PACE_MODS__ || {};
  const I18n = G.__AGY_PAW_PACE_I18N__ || Mods.i18n || null;
  const BubbleEngine = Mods.bubbleEngine || null;
  const SoundEngineMod = Mods.soundEngine || null;
  const PetSprite = Mods.petSprite || null;
  const OverlayStyles = Mods.overlayStyles || null;
  const SettingsPanelMod = Mods.settingsPanel || null;
  let settingsPanel = null;
  let lastUpdateNoticeVersion = '';
  let lastSilentUpdateDoneVersion = '';
  let bareLaunchNoticed = false;

  let destroyed = false;
  let state = boot.initialState || null;
  let selectedBar =
    (state && (state.selectedBar === 'weekly' || state.selectedBar === '5h')
      ? state.selectedBar
      : state && state.config && state.config.defaultBar) || '5h';
  let selectedTimeBar =
    state && (state.selectedTimeBar === 'weekly' || state.selectedTimeBar === '5h')
      ? state.selectedTimeBar
      : selectedBar;
  let expanded = false;
  let hoverInside = false;
  let lastPointerClientX = NaN;
  let lastPointerClientY = NaN;
  let hoverCancelledUntilLeave = false;
  let timeExpanded = false;
  let timeHoverInside = false;
  let bubbleHovered = false;
  let windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let paused = Boolean(
    state && state.config && state.config.powerSaveMode === true && (document.hidden || !windowFocused)
  );

  let hostAnchorEl = null;
  let observedAnchorEl = null;
  let anchorBoxWidth = 420;
  let anchorBoxHeight = 60;
  let lastAnchorLeft = null;
  let lastAnchorTop = null;
  let barInsetPx = DEFAULT_BAR_INSET_PX;
  let lastAnchorFound = null;
  let hostPointerTracking = false;
  let hostDragRafId = 0;
  let postPointerSyncTimer = 0;
  let lastModelSignature = '';
  let lastTheme = 'dark';
  let lastPillPaletteKey = '';
  let paceMarkerDominantColor =
    (Engine && Engine.DEFAULT_PACE_MARKER_HEX) || '#F472B6';
  let loadedPaceMarkerPath = '';
  let paceMarkerLoadToken = 0;

  let hoverExpandTimer = 0;
  let autoHideTimer = 0;
  let timeHoverExpandTimer = 0;
  let timeAutoHideTimer = 0;
  let bubbleTimer = 0;
  let clickDebounceTimer = 0;
  let modelDebounceTimer = 0;
  let turnDebounceTimer = 0;
  let activeTurnRefreshTimer = 0;
  let activeTurnId = 0;
  let activeTurnRefreshSuspended = false;
  let enterVerifyTimer = 0;
  let longPressVisualTimer = 0;
  let longPressTimer = 0;
  let petVerticalTimer = 0;
  let pawPctHoldTimer = 0;
  let pawPctHideTimer = 0;
  let pawClickResetTimer = 0;
  let pawClickCount = 0;
  let pawPctState = { open: false, text: '', avoidLiftPx: 14 };
  let confettiParticles = [];
  let titleCleanupTimers = new Set();
  let statusPillAnimTimer = 0;
  let lastStatusPillState = { visible: false, tone: '', text: '' };
  let geometryRafId = 0;
  let animRafId = 0;
  let paceTickTimer = 0;
  let lastFrameAtMs = 0;
  let spriteFrameIdx = 0;
  let shakeTimer = 0;
  let prevHadStopBtn = false;

  let localOvertimeOverride = null;
  let localRemovedCheckInIds = new Set();
  let announcedCheckInIds = new Set();
  let announcedExtraResetIds = new Set();
  let ackedBurnForecastIds = new Set();
  let queuedBurnForecast = null;
  let queuedBurnForecastTimer = 0;
  let sparkleDismissedByPool = Object.create(null);
  let consumedAutoCheckInIds = new Set();
  let lastNormalPetPct = null;
  let checkInHoldPct = null;
  let prevHadActiveCheckIn = false;
  let initialQuotaPoolSeen = false;
  let welcomePendingByPool = Object.create(null);
  let welcomeBubbleShown = false;
  let continueAfterCheckInByPool = Object.create(null);
  let lastStrikeNoticeId = '';
  let lastPawConfettiBubbleAtMs = 0;
  let lastStretchBubbleAtMs = 0;
  let prevCriticalByKey = Object.create(null);
  let criticalEnterNotifiedByCycle = Object.create(null);
  let prevExhaustedByKey = Object.create(null);
  let exhaustedNotifiedByCycle = Object.create(null);
  let lastSleepApproachingCycleKey = '';
  let prevOvertimeActive = false;
  let prevOvertimeCycleKey = '';
  let prevOvertimeSleepEndMs = 0;
  let lastOvertimeEndedCycleKey = '';
  let prevCalibratingByPool = Object.create(null);
  let lastActivePoolId = '';
  let lastReportedDaemonError = '';
  const autoResetRefreshKeys = new Set();
  let dragState = null;
  let longPressState = null;
  let slingshotState = null;
  let stretchState = null;
  let stretchReboundAnim = null;
  let currentStretchScale = 1;
  let currentStretchScaleX = 1;
  let transitionAnim = null;
  let petVerticalAnim = null;
  let petGroundedY = COMPACT_PET_Y;
  let activeBubble = {
    open: false,
    text: '',
    tone: 'normal',
    shadowColor: '',
    isEasterEgg: false,
    fromPetClick: false,
    isFeatureTips: false,
  };
  let pausedBubbleQueue = [];
  let pausedBubbleFlushTimer = 0;
  let lastBubbleShadowColor = '';
  let petClickBubbleStage = 0;
  let firstTimeTipsPrompted = false;
  let featureTipsSeenSent = false;
  let featureTipsState = { active: false, index: -1 };

  // 标题切换状态与 Magic UI Number Ticker 弹簧物理状态
  let renderedTitleBar = selectedBar;
  let renderedTimeTitleBar = selectedBar;
  let displayedPct = null;
  let pctTicker = null;

  // 桌宠与标题/加班状态重合记录（预留给彩蛋动画的接口）
  const petOverlapListeners = new Set();
  let petOverlapState = {
    overlapping: false,
    withTitle: false,
    withOvertimeBadge: false,
    withStatusPill: false,
    overlapZone: 'none',
    petX: 0,
    barType: selectedBar,
    expanded: false,
    updatedAtMs: Date.now(),
  };

  const linePicker = BubbleEngine ? BubbleEngine.createLinePicker() : null;
  const spriteRenderer = PetSprite
    ? PetSprite.createSpriteRenderer({
        customSpriteUrl: state && state.config && state.config.pet ? state.config.pet.spritePath : '',
      })
    : null;

  function getLocale() {
    const raw = state && state.config && state.config.locale;
    if (I18n && typeof I18n.normalizeLocale === 'function') {
      return I18n.normalizeLocale(raw);
    }
    return typeof raw === 'string' && raw.trim() ? raw.trim() : 'zh-CN';
  }

  function tr(key, vars, fallback) {
    if (I18n && typeof I18n.t === 'function') {
      return I18n.t(key, vars || null, getLocale());
    }
    return fallback !== undefined ? fallback : key;
  }

  function estimateTextWidthPx(text, cjkPx, asciiPx) {
    const s = String(text || '');
    let width = 0;
    for (let i = 0; i < s.length; i++) {
      width += s.charCodeAt(i) > 0x7f ? cjkPx : asciiPx;
    }
    return width;
  }

  function getBarTitleText(barType) {
    return barType === 'weekly'
      ? tr('client.barTitle.weekly', null, '周额度')
      : tr('client.barTitle.5h', null, '5h额度');
  }

  function getTimeBarTitleText(barType) {
    return barType === 'weekly'
      ? tr('client.timeBarTitle.weekly', null, '每周刷新')
      : tr('client.timeBarTitle.5h', null, '5h窗口刷新');
  }

  function formatTimeBarRemaining(remainingMs, hasValidReset) {
    if (!hasValidReset || !Number.isFinite(remainingMs)) return '--';
    if (remainingMs <= 0) return '0min';
    const totalMin = Math.floor(remainingMs / 60_000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) return `${days}d${hours}h`;
    if (hours > 0) return `${hours}h${mins}min`;
    if (mins > 0) return `${mins}min`;
    return '<1min';
  }

  function createPixelPawMarker() {
    if (typeof document.createElementNS === 'function') {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('class', 'pp-paw-svg');
      svg.setAttribute('viewBox', '0 0 11 10');
      svg.setAttribute('aria-hidden', 'true');
      const rects = [
        // 柔和深粉轮廓
        [1, 2, 2, 1, '#BE185D'], [0, 3, 1, 2, '#BE185D'], [3, 3, 1, 2, '#BE185D'],
        [4, 0, 3, 1, '#BE185D'], [3, 1, 1, 2, '#BE185D'], [7, 1, 1, 2, '#BE185D'],
        [8, 2, 2, 1, '#BE185D'], [7, 3, 1, 2, '#BE185D'], [10, 3, 1, 2, '#BE185D'],
        [3, 4, 5, 1, '#BE185D'], [2, 5, 1, 3, '#BE185D'], [8, 5, 1, 3, '#BE185D'],
        [3, 8, 5, 1, '#BE185D'], [4, 9, 3, 1, '#BE185D'],
        // 三颗小脚趾肉垫
        [1, 3, 2, 2, '#F472B6'],
        [4, 1, 3, 2, '#F472B6'],
        [8, 3, 2, 2, '#F472B6'],
        // 中央大掌垫
        [3, 5, 5, 3, '#F472B6'],
        [4, 4, 3, 1, '#F472B6'],
        [4, 8, 3, 1, '#F472B6'],
        // 像素高光点
        [1, 3, 1, 1, '#FCE7F3'],
        [4, 1, 1, 1, '#FCE7F3'],
        [8, 3, 1, 1, '#FCE7F3'],
        [4, 5, 2, 1, '#FCE7F3'],
      ];
      for (let i = 0; i < rects.length; i++) {
        const [x, y, w, h, fill] = rects[i];
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', String(x));
        r.setAttribute('y', String(y));
        r.setAttribute('width', String(w));
        r.setAttribute('height', String(h));
        r.setAttribute('fill', fill);
        svg.appendChild(r);
      }
      return svg;
    }
    const fallback = document.createElement('span');
    fallback.className = 'pp-paw-svg';
    fallback.setAttribute('data-paw-marker', '1');
    return fallback;
  }

  const rootEl = document.createElement('div');
  rootEl.id = ROOT_ID;
  rootEl.setAttribute('data-paw-pace-version', String(boot.version || '0.1.0'));
  rootEl.setAttribute('data-paw-pace-stage', 'm3-ui');
  rootEl.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:40;';

  const shadow = rootEl.attachShadow ? rootEl.attachShadow({ mode: 'open' }) : rootEl;
  const styleEl = document.createElement('style');
  styleEl.textContent = OverlayStyles ? OverlayStyles.getOverlayCss() : '';
  shadow.appendChild(styleEl);

  const stageEl = document.createElement('div');
  stageEl.className = 'pp-stage';
  stageEl.setAttribute('data-expanded', '0');
  stageEl.setAttribute('data-time-expanded', '0');
  stageEl.setAttribute('data-theme', 'dark');
  stageEl.setAttribute('data-paused', paused ? '1' : '0');
  stageEl.setAttribute('data-pet-overlap', 'none');
  shadow.appendChild(stageEl);

  // 无背景框悬浮单进度条层
  const panelEl = document.createElement('div');
  panelEl.className = 'pp-panel';
  stageEl.appendChild(panelEl);

  // 详情态顶部左侧标题 + 状态（加班中/罢工中/校准中）
  const detailHeaderEl = document.createElement('div');
  detailHeaderEl.className = 'pp-detail-header';

  const titleViewportEl = document.createElement('span');
  titleViewportEl.className = 'pp-title-viewport';
  titleViewportEl.setAttribute('data-motion', 'dia-text-reveal');
  let activeTitleEl = document.createElement('span');
  activeTitleEl.className = 'pp-title-item';
  activeTitleEl.textContent = getBarTitleText(selectedBar);
  activeTitleEl.setAttribute('data-title-text', getBarTitleText(selectedBar));
  titleViewportEl.appendChild(activeTitleEl);

  const statusPillViewportEl = document.createElement('span');
  statusPillViewportEl.className = 'pp-status-pill-viewport';
  statusPillViewportEl.setAttribute('data-motion', 'dia-text-reveal');
  statusPillViewportEl.hidden = true;

  const statusPillEl = document.createElement('span');
  statusPillEl.className = 'pp-status-pill';
  statusPillEl.hidden = true;
  statusPillViewportEl.appendChild(statusPillEl);

  detailHeaderEl.appendChild(titleViewportEl);
  detailHeaderEl.appendChild(statusPillViewportEl);
  panelEl.appendChild(detailHeaderEl);

  // 改造自 Magic UI Sparkles Text 的四角星 SVG 路径与排布预设
  const MAGIC_SPARKLE_PATH =
    'M9.82531 0.843845C10.0553 0.215178 10.9446 0.215178 11.1746 0.843845L11.8618 2.72026C12.4006 4.19229 12.3916 6.39157 13.5 7.5C14.6084 8.60843 16.8077 8.59935 18.2797 9.13822L20.1561 9.82534C20.7858 10.0553 20.7858 10.9447 20.1561 11.1747L18.2797 11.8618C16.8077 12.4007 14.6084 12.3916 13.5 13.5C12.3916 14.6084 12.4006 16.8077 11.8618 18.2798L11.1746 20.1562C10.9446 20.7858 10.0553 20.7858 9.82531 20.1562L9.13819 18.2798C8.59932 16.8077 8.60843 14.6084 7.5 13.5C6.39157 12.3916 4.19225 12.4007 2.72023 11.8618L0.843814 11.1747C0.215148 10.9447 0.215148 10.0553 0.843814 9.82534L2.72023 9.13822C4.19225 8.59935 6.39157 8.60843 7.5 7.5C8.60843 6.39157 8.59932 4.19229 9.13819 2.72026L9.82531 0.843845Z';

  const BAR_SPARKLE_COUNT = 10;
  const BAR_SPARKLE_TONES = Object.freeze(['c1', 'c2', 'c3', 'c4']);

  function createBarSparklesLayer(variant) {
    const layer = document.createElement('div');
    layer.className = 'pp-bar-sparkles';
    layer.setAttribute('data-motion', 'magic-sparkles');
    layer.setAttribute('data-variant', variant);
    layer.setAttribute('aria-hidden', 'true');

    const ns = 'http://www.w3.org/2000/svg';
    const hasNs = typeof document.createElementNS === 'function';

    // 随机分配 4 色并确保当前配色方案的 4 个颜色均被覆盖
    const tones = [];
    for (let i = 0; i < BAR_SPARKLE_COUNT; i++) {
      tones.push(BAR_SPARKLE_TONES[i % BAR_SPARKLE_TONES.length]);
    }
    for (let i = tones.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = tones[i];
      tones[i] = tones[j];
      tones[j] = tmp;
    }

    for (let i = 0; i < BAR_SPARKLE_COUNT; i++) {
      const xPct = 3 + Math.random() * 94;
      // 0% ~ 100% 覆盖跑道上方、跑道重叠区与跑道下方
      const yPct = Math.random() * 100;
      const sizePx = Math.round(6 + Math.random() * 7);
      const durSec = 0.85 + Math.random() * 0.6;
      const delaySec = Math.random() * 1.2;

      let starEl;
      if (hasNs) {
        starEl = document.createElementNS(ns, 'svg');
        starEl.setAttribute('class', 'pp-sparkle-star');
        starEl.setAttribute('viewBox', '0 0 21 21');
        starEl.setAttribute('aria-hidden', 'true');
        const pathEl = document.createElementNS(ns, 'path');
        pathEl.setAttribute('d', MAGIC_SPARKLE_PATH);
        pathEl.setAttribute('fill', 'currentColor');
        starEl.appendChild(pathEl);
      } else {
        starEl = document.createElement('span');
        starEl.className = 'pp-sparkle-star';
      }
      starEl.setAttribute('data-tone', tones[i]);
      starEl.style.setProperty('--pp-sp-x', `${xPct.toFixed(1)}%`);
      starEl.style.setProperty('--pp-sp-y', `${yPct.toFixed(1)}%`);
      starEl.style.setProperty('--pp-sp-size', `${sizePx}px`);
      starEl.style.setProperty('--pp-sp-delay', `${delaySec.toFixed(2)}s`);
      starEl.style.setProperty('--pp-sp-dur', `${durSec.toFixed(2)}s`);
      layer.appendChild(starEl);
    }

    return layer;
  }

  function isBarSparkleDismissed(poolId, barType, barData) {
    if (!poolId || !barType) return false;
    const poolEntry = sparkleDismissedByPool[poolId];
    if (!poolEntry || !poolEntry[barType]) return false;
    const dismissed = poolEntry[barType];
    if (!barData) return true;
    const curResetMs = Number(barData.resetMs || 0);
    const curActualPct = Number(barData.actualPct);
    // 后端已同步到新周期或真实消耗后，清除本次临时抑制，交由真实状态接管
    if (
      (Number.isFinite(curActualPct) && curActualPct < 100 - 1e-6) ||
      curResetMs !== dismissed.resetMs
    ) {
      delete poolEntry[barType];
      if (!poolEntry['5h'] && !poolEntry.weekly) {
        delete sparkleDismissedByPool[poolId];
      }
      return false;
    }
    return true;
  }

  function dismissSparklesForActivePool() {
    const activePoolId = getActivePoolId();
    if (!activePoolId) return;
    const pool =
      (state && state.quota && state.quota.poolsById && state.quota.poolsById[activePoolId]) || null;
    const fiveResetMs = Number(pool && pool.fiveHour && pool.fiveHour.resetMs) || 0;
    const weeklyResetMs = Number(pool && pool.weekly && pool.weekly.resetMs) || 0;
    sparkleDismissedByPool[activePoolId] = {
      '5h': { resetMs: fiveResetMs },
      weekly: { resetMs: weeklyResetMs },
    };
    updateView();
  }

  function isQuotaBarResetReady(barData, barType, poolId) {
    if (getConfig().resetSparklesEnabled === false) return false;
    if (!barData) return false;
    if (isBarSparkleDismissed(poolId || getActivePoolId(), barType, barData)) return false;
    const pct = Number(barData.actualPct);
    return Number.isFinite(pct) && pct >= 100 - 1e-6;
  }

  function isTimeBarResetReady({ barData, barType, poolId, hasValidReset, remainingMs, windowMs }) {
    if (getConfig().resetSparklesEnabled === false) return false;
    if (!barData) return false;
    if (isBarSparkleDismissed(poolId || getActivePoolId(), barType, barData)) return false;
    if (!hasValidReset) return true;
    return Number.isFinite(remainingMs) && Number.isFinite(windowMs) && remainingMs >= windowMs - 1000;
  }

  // 单一当前激活进度条（简洁态为细描边，详情态抬升变粗）
  const barRowEl = document.createElement('div');
  barRowEl.className = 'pp-bar-row';
  barRowEl.setAttribute('data-bar-type', selectedBar);
  barRowEl.setAttribute('data-active', '1');
  barRowEl.setAttribute('data-critical', '0');
  barRowEl.setAttribute('data-checkin-target', '0');
  barRowEl.setAttribute('data-reset-ready', '0');

  const trackEl = document.createElement('div');
  trackEl.className = 'pp-track';

  const trackClipEl = document.createElement('div');
  trackClipEl.className = 'pp-track-clip';

  const segFillEl = document.createElement('div');
  segFillEl.className = 'pp-seg pp-seg-fill';
  const segOverspendEl = document.createElement('div');
  segOverspendEl.className = 'pp-seg pp-seg-overspend';
  segOverspendEl.hidden = true;
  const segSurplusEl = document.createElement('div');
  segSurplusEl.className = 'pp-seg pp-seg-surplus';
  segSurplusEl.hidden = true;
  const segCapEl = document.createElement('div');
  segCapEl.className = 'pp-seg pp-seg-cap';
  segCapEl.hidden = true;

  trackClipEl.appendChild(segFillEl);
  trackClipEl.appendChild(segOverspendEl);
  trackClipEl.appendChild(segSurplusEl);
  trackClipEl.appendChild(segCapEl);

  trackEl.appendChild(trackClipEl);
  trackEl.appendChild(createBarSparklesLayer('quota'));

  const pctLabelEl = document.createElement('span');
  pctLabelEl.className = 'pp-bar-meta';
  pctLabelEl.setAttribute('data-visible', '0');
  pctLabelEl.setAttribute('data-motion', 'number-ticker');
  pctLabelEl.textContent = '--';

  barRowEl.appendChild(trackEl);
  barRowEl.appendChild(pctLabelEl);
  panelEl.appendChild(barRowEl);

  // 单一像素宠物与向上弹出气泡
  const petHitEl = document.createElement('div');
  petHitEl.className = 'pp-pet-hit';
  petHitEl.setAttribute('role', 'button');
  petHitEl.setAttribute('tabindex', '0');
  petHitEl.setAttribute('aria-label', tr('client.aria.pet', null, 'Paw Pace 像素宠物'));
  petHitEl.setAttribute('data-overlap-zone', 'none');
  petHitEl.setAttribute('data-pressed', '0');
  petHitEl.setAttribute('data-longpress', '0');
  petHitEl.setAttribute('data-slingshot', '0');
  petHitEl.setAttribute('data-stretching', '0');

  const petCanvasEl = document.createElement('canvas');
  petCanvasEl.className = 'pp-pet-canvas';
  petCanvasEl.width = 32;
  petCanvasEl.height = 32;
  petHitEl.appendChild(petCanvasEl);

  function createPixelBubbleTail() {
    if (typeof document.createElementNS !== 'function') {
      const fb = document.createElement('span');
      fb.className = 'pp-bubble-tail';
      return fb;
    }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'pp-bubble-tail');
    svg.setAttribute('viewBox', '0 0 18 10');
    svg.setAttribute('aria-hidden', 'true');

    const shadowPath = document.createElementNS(ns, 'path');
    shadowPath.setAttribute('class', 'pp-bubble-tail-shadow');
    shadowPath.setAttribute('transform', 'translate(2.8, 2)');
    shadowPath.setAttribute('d', 'M 6 0 L 16 0 C 14.2 4.8 10.4 7.6 4.4 8.2 C 6.8 5.6 7.2 3.0 6 0 Z');
    svg.appendChild(shadowPath);

    const outlinePath = document.createElementNS(ns, 'path');
    outlinePath.setAttribute('class', 'pp-bubble-tail-outline');
    outlinePath.setAttribute('d', 'M 6 0 L 16 0 C 14.2 4.8 10.4 7.6 4.4 8.2 C 6.8 5.6 7.2 3.0 6 0 Z');
    svg.appendChild(outlinePath);

    const fillPath = document.createElementNS(ns, 'path');
    fillPath.setAttribute('class', 'pp-bubble-tail-fill');
    fillPath.setAttribute('d', 'M 8.2 -1 L 13.8 -1 C 12.4 3.0 10.0 5.3 6.8 6.2 C 8.0 4.0 8.4 1.8 8.2 -1 Z');
    svg.appendChild(fillPath);

    return svg;
  }

  function createPixelSparkleSvg(className, viewBox, rects) {
    if (typeof document.createElementNS !== 'function') {
      const fb = document.createElement('span');
      fb.className = `pp-bubble-sparkle ${className}`;
      return fb;
    }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', `pp-bubble-sparkle ${className}`);
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < rects.length; i++) {
      const [x, y, w, h] = rects[i];
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      svg.appendChild(r);
    }
    return svg;
  }

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'pp-bubble';
  bubbleEl.setAttribute('data-open', '0');
  bubbleEl.setAttribute('data-tone', 'normal');
  bubbleEl.setAttribute('data-align', 'center');

  const bubbleShadowEl = document.createElement('div');
  bubbleShadowEl.className = 'pp-bubble-shadow';
  const bubbleOutlineEl = document.createElement('div');
  bubbleOutlineEl.className = 'pp-bubble-outline';
  const bubbleFillEl = document.createElement('div');
  bubbleFillEl.className = 'pp-bubble-fill';
  const bubbleTextEl = document.createElement('span');
  bubbleTextEl.className = 'pp-bubble-text';

  const bubbleTailEl = createPixelBubbleTail();
  const bubbleSparkleTlEl = createPixelSparkleSvg('pp-bubble-sparkle-tl', '0 0 9 9', [
    [3, 0, 3, 3],
    [3, 6, 3, 3],
    [0, 3, 3, 3],
    [6, 3, 3, 3],
  ]);
  const bubbleSparkleBrEl = createPixelSparkleSvg('pp-bubble-sparkle-br', '0 0 22 14', [
    // 左下小星
    [2, 6, 2, 2],
    [2, 10, 2, 2],
    [0, 8, 2, 2],
    [4, 8, 2, 2],
    // 右上大星
    [15, 1, 3, 3],
    [15, 7, 3, 3],
    [12, 4, 3, 3],
    [18, 4, 3, 3],
  ]);

  bubbleEl.appendChild(bubbleShadowEl);
  bubbleEl.appendChild(bubbleOutlineEl);
  bubbleEl.appendChild(bubbleFillEl);
  bubbleEl.appendChild(bubbleTailEl);
  bubbleEl.appendChild(bubbleSparkleTlEl);
  bubbleEl.appendChild(bubbleSparkleBrEl);
  bubbleEl.appendChild(bubbleTextEl);
  petHitEl.appendChild(bubbleEl);
  stageEl.appendChild(petHitEl);

  // 猫爪配速标记顶层覆层（图层置于桌宠上方，含百分比提示与 Confetti 粒子层）
  const pawLayerEl = document.createElement('div');
  pawLayerEl.className = 'pp-paw-layer';

  const confettiLayerEl = document.createElement('div');
  confettiLayerEl.className = 'pp-confetti-layer';

  const tickEl = document.createElement('div');
  tickEl.className = 'pp-tick-virtual';
  tickEl.setAttribute('role', 'button');
  tickEl.setAttribute('tabindex', '0');
  tickEl.setAttribute('aria-label', tr('client.aria.pawMarker', null, '配速进度猫爪标记'));
  tickEl.setAttribute('data-marker', 'pixel-paw');
  tickEl.setAttribute('data-checkin', '0');
  tickEl.setAttribute('data-checkin-hot', '0');
  const defaultPawSvgEl = createPixelPawMarker();
  const customPawImgEl = document.createElement('img');
  customPawImgEl.className = 'pp-paw-img';
  customPawImgEl.alt = tr('client.alt.pawMarker', null, '配速标记');
  customPawImgEl.hidden = true;
  tickEl.appendChild(defaultPawSvgEl);
  tickEl.appendChild(customPawImgEl);

  const pawPctTipEl = document.createElement('div');
  pawPctTipEl.className = 'pp-paw-pct-tip';
  pawPctTipEl.setAttribute('data-open', '0');
  pawPctTipEl.setAttribute('data-avoid', '0');
  pawPctTipEl.setAttribute('data-motion', 'text-animate');

  pawLayerEl.appendChild(confettiLayerEl);
  pawLayerEl.appendChild(tickEl);
  pawLayerEl.appendChild(pawPctTipEl);
  stageEl.appendChild(pawLayerEl);

  // 对话框底部时间跑道（刷新时间进度条，向下展开）
  const timePanelEl = document.createElement('div');
  timePanelEl.className = 'pp-time-panel';

  const timeBarRowEl = document.createElement('div');
  timeBarRowEl.className = 'pp-time-bar-row';
  timeBarRowEl.setAttribute('data-bar-type', selectedBar);
  timeBarRowEl.setAttribute('data-alert', '0');
  timeBarRowEl.setAttribute('data-reset-ready', '0');

  const timeTrackEl = document.createElement('div');
  timeTrackEl.className = 'pp-time-track';

  const timeTrackClipEl = document.createElement('div');
  timeTrackClipEl.className = 'pp-time-track-clip';

  const timeFillEl = document.createElement('div');
  timeFillEl.className = 'pp-time-fill';
  timeFillEl.style.width = '100%';

  timeTrackClipEl.appendChild(timeFillEl);
  timeTrackEl.appendChild(timeTrackClipEl);
  timeTrackEl.appendChild(createBarSparklesLayer('time'));
  timeBarRowEl.appendChild(timeTrackEl);

  const timeDetailHeaderEl = document.createElement('div');
  timeDetailHeaderEl.className = 'pp-time-detail-header';

  const timeTitleViewportEl = document.createElement('span');
  timeTitleViewportEl.className = 'pp-title-viewport';
  timeTitleViewportEl.setAttribute('data-motion', 'dia-text-reveal');
  let activeTimeTitleEl = document.createElement('span');
  activeTimeTitleEl.className = 'pp-title-item';
  const initialTimeTitle = `${getTimeBarTitleText(selectedBar)} · --`;
  activeTimeTitleEl.textContent = initialTimeTitle;
  activeTimeTitleEl.setAttribute('data-title-text', initialTimeTitle);
  timeTitleViewportEl.appendChild(activeTimeTitleEl);

  timeDetailHeaderEl.appendChild(timeTitleViewportEl);

  timePanelEl.appendChild(timeBarRowEl);
  timePanelEl.appendChild(timeDetailHeaderEl);
  stageEl.appendChild(timePanelEl);

  let resizeObserver = null;
  let mutationObserver = null;

  function sendBridge(type, payload) {
    if (destroyed) return false;
    try {
      const fn = G[BINDING_NAME];
      if (typeof fn !== 'function') return false;
      fn(JSON.stringify({ type, payload: payload || {}, ts: Date.now() }));
      return true;
    } catch {
      return false;
    }
  }

  function getConfig() {
    return (state && state.config) || {};
  }

  function getSoundVolumePct() {
    const raw = getConfig().soundVolume;
    if (raw === undefined || raw === null) return 60;
    const num = Number(raw);
    if (!Number.isFinite(num)) return 60;
    return Math.min(100, Math.max(0, Math.round(num)));
  }

  function isAudioWindowFocused() {
    if (destroyed || !windowFocused) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;
    return true;
  }

  function restoreWindowFocusOnInteraction() {
    if (destroyed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!windowFocused) {
      windowFocused = true;
      onVisibilityOrFocusChange();
    }
  }

  const soundEngine =
    SoundEngineMod && typeof SoundEngineMod.createSoundEngine === 'function'
      ? SoundEngineMod.createSoundEngine({
          getVolume: getSoundVolumePct,
          isFocused: isAudioWindowFocused,
        })
      : null;

  function unlockSfx() {
    if (soundEngine && typeof soundEngine.unlock === 'function') {
      soundEngine.unlock();
    }
  }

  function playSfx(name, options) {
    if (!soundEngine || typeof soundEngine.play !== 'function') return false;
    return soundEngine.play(name, options);
  }

  function startSfxLoop(name, options) {
    if (!soundEngine || typeof soundEngine.startContinuous !== 'function') return false;
    return soundEngine.startContinuous(name, options);
  }

  function stopSfxLoop(name) {
    if (!soundEngine || typeof soundEngine.stopContinuous !== 'function') return false;
    return soundEngine.stopContinuous(name);
  }

  function stopAllSfxLoops() {
    if (soundEngine && typeof soundEngine.stopAllContinuous === 'function') {
      soundEngine.stopAllContinuous();
    }
  }

  function isPetHidden() {
    const raw = Number(getConfig().pet && getConfig().pet.sizePx);
    return Number.isFinite(raw) && raw <= 0;
  }

  function getPetSizePx() {
    const raw = Number(getConfig().pet && getConfig().pet.sizePx);
    if (!Number.isFinite(raw) || raw <= 0) return 32;
    return Math.max(20, Math.min(72, Math.round(raw)));
  }

  function getActivePoolId() {
    return (state && state.activePoolId) || 'gemini';
  }

  function getActiveOvertimeState() {
    if (localOvertimeOverride) return localOvertimeOverride;
    return (state && state.overtimeState) || null;
  }

  function computePaused() {
    if (getConfig().powerSaveMode !== true) return false;
    return Boolean(document.hidden || !windowFocused);
  }

  function isNormalSlingshotEligible() {
    if (getActiveCheckInQueue().length > 0) return false;
    const ot = getActiveOvertimeState();
    if (ot && ot.strike && ot.strike.active) return false;
    return true;
  }

  function getActiveCheckInQueue() {
    const cfg = getConfig();
    if (cfg.checkInEnabled === false) return [];
    return (state && Array.isArray(state.checkInQueue) ? state.checkInQueue : []).filter(
      (item) => item && item.id && !localRemovedCheckInIds.has(item.id)
    );
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        typeof G.matchMedia === 'function' && G.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      return false;
    }
  }

  function computeCurrentPace(nowMs = Date.now()) {
    const poolId = getActivePoolId();
    const quota = state && state.quota;
    const pool = quota && quota.poolsById ? quota.poolsById[poolId] : null;
    const cfg = getConfig();
    const overtimeState = getActiveOvertimeState();

    if (Engine && pool && typeof Engine.evaluatePoolPace === 'function') {
      const calPool = state && state.calibration && state.calibration.pools ? state.calibration.pools[poolId] : null;
      const anchor = state && state.anchorsByPool ? state.anchorsByPool[poolId] : null;
      const computed = Engine.evaluatePoolPace({
        pool,
        calibrationPool: calPool,
        config: cfg,
        overtimeState,
        fiveHourAnchor: anchor,
        nowMs,
      });
      return { pool, pace: computed };
    }

    const fallbackPace = state && state.paceByPool ? state.paceByPool[poolId] || null : null;
    return { pool, pace: fallbackPace };
  }

  function detectHostTheme() {
    try {
      const htmlEl = document.documentElement;
      const agTheme = htmlEl && htmlEl.getAttribute && htmlEl.getAttribute('data-ag-cs-theme');
      if (agTheme === 'light' || agTheme === 'dark') return agTheme;
      const body = document.body;
      const cls = `${htmlEl ? htmlEl.className : ''} ${body ? body.className : ''}`.toLowerCase();
      if (/\b(theme-light|light-theme|vs|light)\b/.test(cls) && !/\bdark\b/.test(cls)) return 'light';
      if (/\b(theme-dark|dark-theme|vs-dark|dark)\b/.test(cls)) return 'dark';
      if (typeof G.getComputedStyle === 'function' && body) {
        const bg = G.getComputedStyle(body).backgroundColor || '';
        const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(bg);
        if (m) {
          const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.722 * Number(m[3]);
          return lum > 140 ? 'light' : 'dark';
        }
      }
      if (typeof G.matchMedia === 'function' && G.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
    } catch {}
    return 'dark';
  }

  function readAnchorBarInset(anchorEl) {
    if (!anchorEl || typeof G.getComputedStyle !== 'function') return DEFAULT_BAR_INSET_PX;
    try {
      const cs = G.getComputedStyle(anchorEl);
      const tl = parseFloat(cs.borderTopLeftRadius || cs.borderRadius || '');
      const tr = parseFloat(cs.borderTopRightRadius || cs.borderRadius || '');
      const raw = Number.isFinite(tl) && Number.isFinite(tr) ? Math.max(tl, tr) : Number.isFinite(tl) ? tl : tr;
      if (Number.isFinite(raw) && raw > 0) {
        return Math.max(4, Math.min(20, Math.round(raw)));
      }
    } catch {}
    return DEFAULT_BAR_INSET_PX;
  }

  function getTrackMetrics() {
    try {
      const stageRect = stageEl.getBoundingClientRect();
      const trackRect = trackEl.getBoundingClientRect();
      if (trackRect && trackRect.width > 20 && stageRect) {
        return {
          leftOffset: trackRect.left - stageRect.left,
          width: trackRect.width,
          petY: expanded ? EXPANDED_PET_Y : COMPACT_PET_Y,
        };
      }
    } catch {}

    const width = Math.max(80, anchorBoxWidth - barInsetPx * 2);
    return {
      leftOffset: barInsetPx,
      width,
      petY: expanded ? EXPANDED_PET_Y : COMPACT_PET_Y,
    };
  }

  // 简洁态与详情态使用完全一致的横向轨道映射，确保展开/收起零横向位移
  function pctToStageX(pct) {
    const size = getPetSizePx();
    const half = size / 2;
    const clampedPct = Math.min(100, Math.max(0, Number(pct) || 0));
    const metrics = getTrackMetrics();
    const rawX = metrics.leftOffset + metrics.width * (clampedPct / 100);
    const minX = half;
    const maxX = Math.max(minX, anchorBoxWidth - half);
    return Math.min(maxX, Math.max(minX, rawX));
  }

  function stageXToPct(stageX) {
    const metrics = getTrackMetrics();
    if (metrics.width <= 0) return 0;
    const pct = ((stageX - metrics.leftOffset) / metrics.width) * 100;
    return Math.min(100, Math.max(0, pct));
  }

  function resolvePetStateAndFacing({ pace, activeBar, checkInActive, isDragging, unactivated }) {
    if (isDragging) {
      return { petState: 'checkin_drag', facing: 'left' };
    }
    if (checkInActive) {
      return { petState: 'idle', facing: 'left' };
    }
    const overtimeState = getActiveOvertimeState();
    const strikeActive = Boolean(overtimeState && overtimeState.strike && overtimeState.strike.active);
    if (strikeActive) {
      return { petState: 'strike', facing: 'left' };
    }
    if (transitionAnim && transitionAnim.active) {
      return { petState: 'transition', facing: transitionAnim.facing || 'left' };
    }

    const bar = pace ? (activeBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const facing = bar && bar.geometry ? bar.geometry.petFacing : 'left';
    if (!bar || (activeBar === '5h' && (!bar.activated || unactivated))) {
      return { petState: 'idle', facing };
    }
    if (!expanded && !(pace && pace.overtimeActive) && bar.status && bar.status.visualState !== 'over') {
      return { petState: 'idle', facing };
    }
    if (pace && pace.overtimeActive) {
      return { petState: 'overtime', facing };
    }
    if (bar.status && bar.status.visualState === 'over') {
      return { petState: 'running', facing };
    }
    return { petState: 'slacking', facing };
  }

  function populateTextAnimateChars(containerEl, text, staggerMs) {
    while (containerEl.firstChild) {
      containerEl.removeChild(containerEl.firstChild);
    }
    const chars = Array.from(String(text || ''));
    for (let i = 0; i < chars.length; i++) {
      const ch = document.createElement('span');
      ch.className = 'pp-ta-char';
      ch.textContent = chars[i] === ' ' ? '\u00A0' : chars[i];
      ch.style.setProperty('--pp-char-delay', `${i * staggerMs}ms`);
      containerEl.appendChild(ch);
    }
  }

  function animateTitleTo(nextBarType) {
    const nextText = getBarTitleText(nextBarType);
    if (renderedTitleBar === nextBarType && activeTitleEl.getAttribute('data-title-text') === nextText) {
      return;
    }
    const prevText =
      activeTitleEl.getAttribute('data-title-text') ||
      activeTitleEl.textContent ||
      getBarTitleText(renderedTitleBar);
    renderedTitleBar = nextBarType;

    if (!expanded || prefersReducedMotion()) {
      activeTitleEl.className = 'pp-title-item';
      activeTitleEl.setAttribute('data-title-text', nextText);
      activeTitleEl.textContent = nextText;
      return;
    }

    const exitingEl = activeTitleEl;
    exitingEl.className = 'pp-title-item pp-title-exit pp-dia-exit';
    exitingEl.textContent = prevText;

    const enteringEl = document.createElement('span');
    enteringEl.className = 'pp-title-item pp-title-enter pp-dia-enter';
    enteringEl.setAttribute('data-title-text', nextText);
    enteringEl.textContent = nextText;
    titleViewportEl.appendChild(enteringEl);
    activeTitleEl = enteringEl;

    const exitCleanupId = setTimeout(() => {
      titleCleanupTimers.delete(exitCleanupId);
      if (destroyed) return;
      try {
        if (exitingEl.parentNode === titleViewportEl) {
          titleViewportEl.removeChild(exitingEl);
        }
      } catch {}
    }, 260);
    titleCleanupTimers.add(exitCleanupId);

    const cleanupId = setTimeout(() => {
      titleCleanupTimers.delete(cleanupId);
      if (destroyed) return;
      try {
        if (exitingEl.parentNode === titleViewportEl) {
          titleViewportEl.removeChild(exitingEl);
        }
      } catch {}
      if (activeTitleEl === enteringEl) {
        enteringEl.className = 'pp-title-item';
        enteringEl.textContent = nextText;
      }
    }, 760);
    titleCleanupTimers.add(cleanupId);
  }

  function animateTimeTitleTo(nextBarType, remainingText) {
    const nextText = `${getTimeBarTitleText(nextBarType)} · ${remainingText || '--'}`;
    const barChanged = renderedTimeTitleBar !== nextBarType;
    if (!barChanged && activeTimeTitleEl.getAttribute('data-title-text') === nextText) {
      return;
    }
    const prevText =
      activeTimeTitleEl.getAttribute('data-title-text') ||
      activeTimeTitleEl.textContent ||
      `${getTimeBarTitleText(renderedTimeTitleBar)} · --`;
    renderedTimeTitleBar = nextBarType;

    // 仅剩余时间倒计时更新、或收起态/减弱动效时，直接更新文本而不重播 Dia Reveal
    if (!barChanged || !timeExpanded || prefersReducedMotion()) {
      activeTimeTitleEl.setAttribute('data-title-text', nextText);
      activeTimeTitleEl.textContent = nextText;
      return;
    }

    const exitingEl = activeTimeTitleEl;
    exitingEl.className = 'pp-title-item pp-title-exit pp-dia-exit';
    exitingEl.textContent = prevText;

    const enteringEl = document.createElement('span');
    enteringEl.className = 'pp-title-item pp-title-enter pp-dia-enter';
    enteringEl.setAttribute('data-title-text', nextText);
    enteringEl.textContent = nextText;
    timeTitleViewportEl.appendChild(enteringEl);
    activeTimeTitleEl = enteringEl;

    const exitCleanupId = setTimeout(() => {
      titleCleanupTimers.delete(exitCleanupId);
      if (destroyed) return;
      try {
        if (exitingEl.parentNode === timeTitleViewportEl) {
          timeTitleViewportEl.removeChild(exitingEl);
        }
      } catch {}
    }, 260);
    titleCleanupTimers.add(exitCleanupId);

    const cleanupId = setTimeout(() => {
      titleCleanupTimers.delete(cleanupId);
      if (destroyed) return;
      try {
        if (exitingEl.parentNode === timeTitleViewportEl) {
          timeTitleViewportEl.removeChild(exitingEl);
        }
      } catch {}
      if (activeTimeTitleEl === enteringEl) {
        enteringEl.className = 'pp-title-item';
        enteringEl.textContent = nextText;
      }
    }, 760);
    titleCleanupTimers.add(cleanupId);
  }

  // Magic UI Number Ticker 弹簧阻尼数字动画 (stiffness=100, damping=60)
  function syncPctCounter(targetPct, nowMs) {
    if (!Number.isFinite(targetPct)) {
      pctTicker = null;
      displayedPct = null;
      pctLabelEl.textContent = '--';
      return;
    }

    if (displayedPct === null || prefersReducedMotion()) {
      pctTicker = null;
      displayedPct = targetPct;
      pctLabelEl.textContent = `${displayedPct.toFixed(1)}%`;
      return;
    }

    if (!pctTicker) {
      if (Math.abs(targetPct - displayedPct) >= 0.05) {
        pctTicker = {
          active: true,
          value: displayedPct,
          target: targetPct,
          velocity: 0,
          lastMs: nowMs,
        };
        ensureAnimLoop();
      }
    } else if (Math.abs(targetPct - pctTicker.target) >= 0.05) {
      pctTicker.target = targetPct;
      pctTicker.active = true;
      pctTicker.lastMs = nowMs;
      ensureAnimLoop();
    }

    if (pctTicker && pctTicker.active) {
      const dt = Math.min(0.032, Math.max(0.001, (nowMs - pctTicker.lastMs) / 1000));
      pctTicker.lastMs = nowMs;
      const force = TICKER_STIFFNESS * (pctTicker.target - pctTicker.value);
      const dampingForce = -TICKER_DAMPING * pctTicker.velocity;
      const accel = force + dampingForce;
      pctTicker.velocity += accel * dt;
      pctTicker.value += pctTicker.velocity * dt;

      if (Math.abs(pctTicker.target - pctTicker.value) < 0.04 && Math.abs(pctTicker.velocity) < 0.08) {
        pctTicker.value = pctTicker.target;
        pctTicker.velocity = 0;
        pctTicker.active = false;
        pctTicker = null;
        displayedPct = targetPct;
      } else {
        displayedPct = pctTicker.value;
      }
    }

    pctLabelEl.textContent = `${displayedPct.toFixed(1)}%`;
  }

  function updatePctLabelVisibility({ barData, petX, petSize }) {
    if (!expanded || !barData || !barData.geometry) {
      pctLabelEl.setAttribute('data-visible', '0');
      return;
    }

    const g = barData.geometry;
    const actualVal = Number(barData.actualPct);
    if (!Number.isFinite(actualVal) || actualVal >= 99.5) {
      pctLabelEl.setAttribute('data-visible', '0');
      return;
    }

    const metrics = getTrackMetrics();
    const labelW = Number(pctLabelEl.offsetWidth) > 0 ? Number(pctLabelEl.offsetWidth) : 42;
    const minSpacePx = labelW + 6;
    const isRightAligned = getConfig().barDirection === 'right_aligned';

    const hasPetBox = Number.isFinite(petX) && Number.isFinite(petSize) && petSize > 0;
    let availablePx;
    if (isRightAligned) {
      const fillLeftPct = g.fill.leftPct;
      const barLeftFreePx = metrics.width * (Math.min(100, Math.max(0, fillLeftPct)) / 100);
      availablePx = hasPetBox ? Math.min(barLeftFreePx, petX - petSize / 2 - metrics.leftOffset) : barLeftFreePx;
    } else {
      const fillRightPct = g.fill.leftPct + g.fill.widthPct;
      const barRightFreePx = metrics.width * (1 - Math.min(100, Math.max(0, fillRightPct)) / 100);
      availablePx = hasPetBox
        ? Math.min(barRightFreePx, metrics.leftOffset + metrics.width - (petX + petSize / 2))
        : barRightFreePx;
    }

    pctLabelEl.setAttribute('data-visible', availablePx >= minSpacePx ? '1' : '0');
  }

  function getElementHorizontalBounds(el, stageLeft, fallbackLeft, fallbackWidth) {
    try {
      if (el && typeof el.getBoundingClientRect === 'function') {
        const rect = el.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.width < anchorBoxWidth) {
          return {
            left: rect.left - stageLeft,
            right: rect.right - stageLeft,
          };
        }
      }
    } catch {}
    return {
      left: fallbackLeft,
      right: fallbackLeft + fallbackWidth,
    };
  }

  function updatePetOverlapState({
    petX,
    petSize,
    barType,
    isOvertimeBadge,
    isStatusVisible,
    nowMs,
    pool = null,
    pace = null,
    suppressBubble = false,
  }) {
    let withTitle = false;
    let withStatusPill = false;
    let withOvertimeBadge = false;

    if (expanded) {
      const petLeft = petX - petSize / 2;
      const petRight = petX + petSize / 2;
      let stageLeft = 0;
      try {
        stageLeft = stageEl.getBoundingClientRect().left;
      } catch {}
      const metrics = getTrackMetrics();
      const isRightAligned = getConfig().barDirection === 'right_aligned';
      const trackRight = metrics.leftOffset + metrics.width;
      const titleBounds = getElementHorizontalBounds(
        titleViewportEl,
        stageLeft,
        isRightAligned ? trackRight - 46 : metrics.leftOffset,
        46
      );
      withTitle = petLeft < titleBounds.right && petRight > titleBounds.left;

      if (isStatusVisible) {
        const statusBounds = getElementHorizontalBounds(
          statusPillEl,
          stageLeft,
          isRightAligned ? titleBounds.left - 6 - 44 : titleBounds.right + 6,
          44
        );
        withStatusPill = petLeft < statusBounds.right && petRight > statusBounds.left;
        withOvertimeBadge = Boolean(withStatusPill && isOvertimeBadge);
      }
    }

    const overlapping = Boolean(withTitle || withStatusPill);
    let overlapZone = 'none';
    if (withTitle && withStatusPill) overlapZone = 'both';
    else if (withOvertimeBadge) overlapZone = 'overtime';
    else if (withStatusPill) overlapZone = 'status';
    else if (withTitle) overlapZone = 'title';

    const changed =
      petOverlapState.overlapping !== overlapping ||
      petOverlapState.withTitle !== withTitle ||
      petOverlapState.withOvertimeBadge !== withOvertimeBadge ||
      petOverlapState.withStatusPill !== withStatusPill ||
      petOverlapState.overlapZone !== overlapZone ||
      petOverlapState.barType !== barType ||
      petOverlapState.expanded !== expanded;

    const prevSnapshot = { ...petOverlapState };
    petOverlapState = {
      overlapping,
      withTitle,
      withOvertimeBadge,
      withStatusPill,
      overlapZone,
      petX: Math.round(petX),
      barType,
      expanded,
      updatedAtMs: nowMs,
    };

    petHitEl.setAttribute('data-overlap-zone', overlapZone);
    stageEl.setAttribute('data-pet-overlap', overlapZone);

    if (changed) {
      const nextSnapshot = { ...petOverlapState };
      if (!prevSnapshot.overlapping && nextSnapshot.overlapping && !suppressBubble && !activeBubble.open) {
        renderBubbleByCategory('petOverlap', {
          pool,
          pace,
          activeBar: barType,
          tone: 'normal',
          isInteractive: true,
        });
      }
      for (const listener of [...petOverlapListeners]) {
        try {
          listener(nextSnapshot, prevSnapshot);
        } catch {}
      }
      try {
        if (typeof G.CustomEvent === 'function' && typeof rootEl.dispatchEvent === 'function') {
          rootEl.dispatchEvent(
            new G.CustomEvent('paw-pace:pet-overlap-change', {
              detail: { current: nextSnapshot, previous: prevSnapshot },
            })
          );
        }
      } catch {}
    }
  }

  function applyActiveBarUi(barType, barData, checkInEvent, nowMs) {
    barRowEl.setAttribute('data-bar-type', barType);
    barRowEl.setAttribute('data-active', '1');
    barRowEl.setAttribute('data-checkin-target', checkInEvent ? '1' : '0');
    barRowEl.setAttribute('data-reset-ready', isQuotaBarResetReady(barData, barType, getActivePoolId()) ? '1' : '0');

    animateTitleTo(barType);

    if (!barData || !barData.geometry) {
      const fullTargetPct = getConfig().barDirection === 'right_aligned' ? 0 : 100;
      const fallbackTickPct = checkInEvent ? fullTargetPct : 100;
      segFillEl.style.left = '0%';
      segFillEl.style.width = '100%';
      segOverspendEl.hidden = true;
      segSurplusEl.hidden = true;
      segCapEl.hidden = true;
      tickEl.style.left = `${fallbackTickPct.toFixed(2)}%`;
      pawPctTipEl.style.left = `${fallbackTickPct.toFixed(2)}%`;
      tickEl.setAttribute('data-checkin', checkInEvent ? '1' : '0');
      tickEl.setAttribute('data-checkin-hot', '0');
      barRowEl.setAttribute('data-critical', '0');
      syncPctCounter(NaN, nowMs);
      return;
    }

    const g = barData.geometry;
    barRowEl.setAttribute('data-critical', barData.status && barData.status.isCritical ? '1' : '0');

    segFillEl.style.left = `${g.fill.leftPct.toFixed(2)}%`;
    segFillEl.style.width = `${g.fill.widthPct.toFixed(2)}%`;

    if (g.overspend && g.overspend.widthPct > 0.05) {
      segOverspendEl.hidden = false;
      segOverspendEl.style.left = `${g.overspend.leftPct.toFixed(2)}%`;
      segOverspendEl.style.width = `${g.overspend.widthPct.toFixed(2)}%`;
    } else {
      segOverspendEl.hidden = true;
    }

    if (g.surplus && g.surplus.widthPct > 0.05) {
      segSurplusEl.hidden = false;
      segSurplusEl.style.left = `${g.surplus.leftPct.toFixed(2)}%`;
      segSurplusEl.style.width = `${g.surplus.widthPct.toFixed(2)}%`;
    } else {
      segSurplusEl.hidden = true;
    }

    if (g.weeklyCap && g.weeklyCap.widthPct > 0.05) {
      segCapEl.hidden = false;
      segCapEl.style.left = `${g.weeklyCap.leftPct.toFixed(2)}%`;
      segCapEl.style.width = `${g.weeklyCap.widthPct.toFixed(2)}%`;
    } else {
      segCapEl.hidden = true;
    }

    const pawTickPct = checkInEvent ? g.checkInTargetPct : g.virtualTickPct;
    tickEl.style.left = `${pawTickPct.toFixed(2)}%`;
    pawPctTipEl.style.left = `${pawTickPct.toFixed(2)}%`;

    if (checkInEvent) {
      tickEl.setAttribute('data-checkin', '1');
      const hot = Boolean(
        dragState &&
          Math.abs(dragState.currentPct - g.checkInTargetPct) <=
            Math.max(5, (16 / Math.max(100, getTrackMetrics().width)) * 100)
      );
      tickEl.setAttribute('data-checkin-hot', hot ? '1' : '0');
    } else {
      tickEl.setAttribute('data-checkin', '0');
      tickEl.setAttribute('data-checkin-hot', '0');
    }

    syncPctCounter(Number(barData.actualPct), nowMs);
  }

  function clearPawPctTimers() {
    clearTimeout(pawPctHoldTimer);
    clearTimeout(pawPctHideTimer);
    pawPctHoldTimer = 0;
    pawPctHideTimer = 0;
  }

  function hidePawPacePct() {
    clearPawPctTimers();
    pawPctState = { open: false, text: '', avoidLiftPx: 14 };
    pawPctTipEl.setAttribute('data-open', '0');
    pawPctTipEl.setAttribute('data-avoid', '0');
    pawPctTipEl.className = 'pp-paw-pct-tip';
  }

  function computePawPctAvoidLiftPx(tickStageX, text) {
    const baseLift = expanded ? 14 : 12;
    const estWidth = Math.max(36, String(text || '').length * 7.5 + 10);
    const tipLeft = tickStageX - estWidth / 2;
    const tipRight = tickStageX + estWidth / 2;
    const petSize = getPetSizePx();
    const petX = parseFloat(petHitEl.style.left) || 0;
    const petLeft = petX - petSize * 0.5 - 4;
    const petRight = petX + petSize * 0.5 + 4;
    const overlapsPet = tipRight > petLeft && tipLeft < petRight;

    let pawLayerTop = NaN;
    let stageLeft = NaN;
    try {
      const pr = pawLayerEl.getBoundingClientRect();
      const sr = stageEl.getBoundingClientRect();
      if (pr && Number.isFinite(pr.top)) pawLayerTop = pr.top;
      if (sr && Number.isFinite(sr.left)) stageLeft = sr.left;
    } catch {}

    let overlapsHeader = false;
    let measuredHeaderLift = 0;
    if (expanded) {
      const m = getTrackMetrics();
      const isRightAligned = getConfig().barDirection === 'right_aligned';
      const titleText = getBarTitleText(renderedTitleBar);
      const statusWidth = statusPillEl.hidden
        ? 0
        : Math.max(40, estimateTextWidthPx(statusPillEl.textContent, 9.5, 6.2) + 14);
      const estHeaderSpan = Math.max(96, estimateTextWidthPx(titleText, 14, 8.5)) + (statusWidth ? statusWidth + 8 : 0) + 10;

      if (isRightAligned) {
        const trackRight = (Number(m.leftOffset) || 0) + m.width;
        let headerLeft = trackRight - estHeaderSpan;
        try {
          const hr = detailHeaderEl.getBoundingClientRect();
          if (hr && hr.width > 0 && Number.isFinite(stageLeft) && Number.isFinite(hr.left)) {
            headerLeft = Math.min(headerLeft, hr.left - stageLeft - 8);
          }
          if (hr && hr.height > 0 && Number.isFinite(pawLayerTop) && Number.isFinite(hr.top)) {
            measuredHeaderLift = Math.ceil(pawLayerTop - hr.top) + 2;
          }
        } catch {}
        overlapsHeader = tipRight > headerLeft;
      } else {
        let headerRight = (Number(m.leftOffset) || 0) + estHeaderSpan;
        try {
          const hr = detailHeaderEl.getBoundingClientRect();
          if (hr && hr.width > 0 && Number.isFinite(stageLeft)) {
            const hrRight = Number.isFinite(hr.right) ? hr.right : Number(hr.left || 0) + hr.width;
            if (Number.isFinite(hrRight)) {
              headerRight = Math.max(headerRight, hrRight - stageLeft + 8);
            }
          }
          if (hr && hr.height > 0 && Number.isFinite(pawLayerTop) && Number.isFinite(hr.top)) {
            measuredHeaderLift = Math.ceil(pawLayerTop - hr.top) + 2;
          }
        } catch {}
        overlapsHeader = tipLeft < headerRight;
      }
    }

    let lift = baseLift;
    if (overlapsHeader) {
      lift = Math.max(lift, 24, measuredHeaderLift);
    }
    if (overlapsPet) {
      const petClearance = petSize + 2;
      lift = Math.max(lift, petClearance);
    }
    return { lift, avoided: lift > baseLift };
  }

  function showPawPacePct() {
    if (destroyed) return;
    const { pace } = computeCurrentPace();
    const activeCheckIn = getActiveCheckInQueue()[0] || null;
    const effectiveBar = selectedBar;
    const activeBarData = pace ? (effectiveBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const virtualPct = activeBarData && Number.isFinite(Number(activeBarData.virtualPct))
      ? Number(activeBarData.virtualPct)
      : NaN;
    const text = Number.isFinite(virtualPct) ? `${virtualPct.toFixed(1)}%` : '--';
    const tickPct =
      activeCheckIn && activeBarData && activeBarData.geometry
        ? Number(activeBarData.geometry.checkInTargetPct)
        : activeBarData && activeBarData.geometry && Number.isFinite(Number(activeBarData.geometry.virtualTickPct))
          ? Number(activeBarData.geometry.virtualTickPct)
          : 100;
    const tickStageX = pctToStageX(tickPct);
    const { lift, avoided } = computePawPctAvoidLiftPx(tickStageX, text);

    clearPawPctTimers();
    pawPctState = { open: true, text, avoidLiftPx: lift };
    pawPctTipEl.style.left = `${tickPct.toFixed(2)}%`;
    pawPctTipEl.style.setProperty('--pp-paw-tip-lift', `${Math.round(lift)}px`);
    pawPctTipEl.setAttribute('data-open', '1');
    pawPctTipEl.setAttribute('data-avoid', avoided ? '1' : '0');

    if (prefersReducedMotion()) {
      pawPctTipEl.className = 'pp-paw-pct-tip';
      pawPctTipEl.textContent = text;
    } else {
      pawPctTipEl.className = 'pp-paw-pct-tip';
      populateTextAnimateChars(pawPctTipEl, text, 26);
      pawPctTipEl.className = 'pp-paw-pct-tip pp-paw-tip-enter';
    }

    pawPctHoldTimer = setTimeout(() => {
      pawPctHoldTimer = 0;
      if (destroyed || !pawPctState.open) return;
      if (prefersReducedMotion()) {
        hidePawPacePct();
        return;
      }
      pawPctTipEl.className = 'pp-paw-pct-tip pp-paw-tip-exit';
      pawPctHideTimer = setTimeout(() => {
        pawPctHideTimer = 0;
        if (!destroyed) hidePawPacePct();
      }, PAW_PCT_EXIT_MS);
    }, PAW_PCT_HOLD_MS);
  }

  function clearConfettiParticles() {
    for (let i = 0; i < confettiParticles.length; i++) {
      try {
        const el = confettiParticles[i].el;
        if (el && el.parentNode === confettiLayerEl) {
          confettiLayerEl.removeChild(el);
        }
      } catch {}
    }
    confettiParticles = [];
  }

  function spawnPawConfetti(clickCount) {
    if (destroyed) return;
    const { pace } = computeCurrentPace();
    const activeBarData = pace ? (selectedBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const tickPct =
      activeBarData && activeBarData.geometry && Number.isFinite(Number(activeBarData.geometry.virtualTickPct))
        ? Number(activeBarData.geometry.virtualTickPct)
        : 100;
    const trackW = getTrackMetrics().width;
    const originX = (tickPct / 100) * trackW;
    const originY = expanded ? -6 : -4;
    const minBurst = Math.min(16, 10 + Math.max(0, (clickCount || 2) - 2) * 2);
    const burstCount = Math.min(20, minBurst + Math.floor(Math.random() * (21 - minBurst)));

    while (confettiParticles.length + burstCount > MAX_CONFETTI_PIECES && confettiParticles.length > 0) {
      const oldest = confettiParticles.shift();
      try {
        if (oldest && oldest.el && oldest.el.parentNode === confettiLayerEl) {
          confettiLayerEl.removeChild(oldest.el);
        }
      } catch {}
    }

    const nowMs = Date.now();
    for (let i = 0; i < burstCount; i++) {
      const pieceEl = document.createElement('div');
      pieceEl.className = 'pp-confetti-piece';
      const svg = createPixelPawMarker();
      const filterStr = CONFETTI_FILTERS[i % CONFETTI_FILTERS.length];
      if (filterStr) pieceEl.style.filter = filterStr;
      pieceEl.appendChild(svg);
      confettiLayerEl.appendChild(pieceEl);

      // Magic UI Confetti 扇形向上喷射物理初值（2x 喷射高度）
      const spreadRad = ((Math.random() - 0.5) * 72 * Math.PI) / 180;
      const angle = -Math.PI / 2 + spreadRad;
      const speed = 340 + Math.random() * 240;
      const scale = 0.72 + Math.random() * 0.45;
      const p = {
        el: pieceEl,
        x: originX + (Math.random() - 0.5) * 6,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rot: -15 + (Math.random() - 0.5) * 60,
        vRot: (Math.random() - 0.5) * 680,
        wobble: Math.random() * Math.PI * 2,
        vWobble: 8 + Math.random() * 6,
        scale,
        bornMs: nowMs,
        lastMs: nowMs,
        lifeMs: 1050 + Math.random() * 400,
      };
      pieceEl.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${p.rot.toFixed(1)}deg) scale(${p.scale.toFixed(2)})`;
      confettiParticles.push(p);
    }

    ensureAnimLoop();
  }

  function stepConfettiParticles(nowMs) {
    if (confettiParticles.length === 0) return;
    const gravity = 500;
    const alive = [];
    for (let i = 0; i < confettiParticles.length; i++) {
      const p = confettiParticles[i];
      const age = nowMs - p.bornMs;
      if (age >= p.lifeMs) {
        try {
          if (p.el && p.el.parentNode === confettiLayerEl) {
            confettiLayerEl.removeChild(p.el);
          }
        } catch {}
        continue;
      }
      const dt = Math.min(0.04, Math.max(0.001, (nowMs - p.lastMs) / 1000));
      p.lastMs = nowMs;
      const drag = Math.pow(0.94, dt * 60);
      p.vx *= drag;
      p.vy = p.vy * drag + gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      p.wobble += p.vWobble * dt;

      const progress = age / p.lifeMs;
      const opacity = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      const flipX = Math.cos(p.wobble);
      const sx = (p.scale * (0.35 + 0.65 * Math.abs(flipX)) * (flipX < 0 ? -1 : 1)).toFixed(3);
      const sy = p.scale.toFixed(3);
      p.el.style.opacity = opacity.toFixed(3);
      p.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${p.rot.toFixed(1)}deg) scale(${sx}, ${sy})`;
      alive.push(p);
    }
    confettiParticles = alive;
  }

  function pickRandomSchemeBubbleShadowColor() {
    const palette = resolveColorSchemePalette(getConfig(), lastTheme);
    const candidates = [palette.track, palette.surplus, palette.overspend].filter(
      (c) => typeof c === 'string' && c.trim().length > 0
    );
    if (candidates.length === 0) return '#29B6F6';
    if (candidates.length === 1) {
      lastBubbleShadowColor = candidates[0];
      return candidates[0];
    }
    let idx = Math.floor(Math.random() * candidates.length);
    if (candidates[idx] === lastBubbleShadowColor) {
      idx = (idx + 1) % candidates.length;
    }
    lastBubbleShadowColor = candidates[idx];
    return candidates[idx];
  }

  function resolveQuotaVarTone(barData) {
    if (barData && barData.status && barData.status.visualState === 'over') {
      return 'overspend';
    }
    return 'surplus';
  }

  function buildQuotaTonesFromPace(pace) {
    return {
      rem_5h: resolveQuotaVarTone(pace && pace.fiveHour),
      rem_wk: resolveQuotaVarTone(pace && pace.weekly),
    };
  }

  function clearBubbleTextChildren() {
    bubbleTextEl.textContent = '';
    while (bubbleTextEl.firstChild) {
      bubbleTextEl.removeChild(bubbleTextEl.firstChild);
    }
    if (Array.isArray(bubbleTextEl.children) && bubbleTextEl.children.length > 0) {
      for (let i = bubbleTextEl.children.length - 1; i >= 0; i--) {
        if (typeof bubbleTextEl.removeChild === 'function') {
          bubbleTextEl.removeChild(bubbleTextEl.children[i]);
        }
      }
    }
  }

  function renderBubbleTextContent(cleanText, segments, quotaTones) {
    const hasQuotaVar =
      Array.isArray(segments) &&
      segments.some((seg) => seg && (seg.varName === 'rem_5h' || seg.varName === 'rem_wk'));
    clearBubbleTextChildren();
    if (!hasQuotaVar) {
      bubbleTextEl.textContent = cleanText;
      return;
    }
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || !seg.text) continue;
      if (seg.varName === 'rem_5h' || seg.varName === 'rem_wk') {
        const span = document.createElement('span');
        span.className = 'pp-bubble-quota';
        span.setAttribute('data-quota-var', seg.varName);
        span.setAttribute('data-quota-tone', (quotaTones && quotaTones[seg.varName]) || 'surplus');
        span.textContent = seg.text;
        bubbleTextEl.appendChild(span);
      } else if (typeof document.createTextNode === 'function') {
        bubbleTextEl.appendChild(document.createTextNode(seg.text));
      } else {
        const plain = document.createElement('span');
        plain.textContent = seg.text;
        bubbleTextEl.appendChild(plain);
      }
    }
  }

  function flushPausedBubbleQueue() {
    if (destroyed || paused || activeBubble.open || pausedBubbleQueue.length === 0) return;
    const next = pausedBubbleQueue.shift();
    if (!next || !next.text) return;
    showBubble(next.text, {
      tone: next.tone,
      autoCloseSec: next.autoCloseSec,
      segments: next.segments,
      quotaTones: next.quotaTones,
    });
  }

  const FEATURE_TIPS_STEPS = Object.freeze([
    {
      key: 'client.bubble.featureTipsPrompt',
      fallback: '📖 要查看功能提示吗？左键点击继续查看，再次右键关闭提示~',
    },
    {
      key: 'client.bubble.featureTips.1',
      fallback: '1/13: 🖱️ 光标悬浮在这里，可以展开跑道详情喔~',
    },
    {
      key: 'client.bubble.featureTips.2',
      fallback: '2/13: 🖱️ 双击跑道或桌宠猫猫，切换 5h 额度跑道和周额度跑道~',
    },
    {
      key: 'client.bubble.featureTips.3',
      fallback: '3/13: 🔋 整个上沿都是跑道！Paw Pace 使用分段进度条，有实心颜色的部分就是当前剩余的额度！',
    },
    {
      key: 'client.bubble.featureTips.4',
      fallback: '4/13: 🐾 猫爪是配速标记，控制消耗在配速标记附近，就可以在重置前刚好用完全部的额度呢~',
    },
    {
      key: 'client.bubble.featureTips.5',
      fallback: '5/13: 🐾 如果猫猫超过了配速标记，这段进度条就会显示成虚线，说明当前的消耗有些快，可能会在重置前用完喔~',
    },
    {
      key: 'client.bubble.featureTips.6',
      fallback:
        '6/13: ⚙️ 在整个窗口的右上角插件中，可以在侧边栏打开 Paw Pce 设置，填写您的工作习惯，设定睡觉时间和绝好调时间，来让配速更加精准~',
    },
    {
      key: 'client.bubble.featureTips.7',
      fallback: '7/13: ⚙️ 设置中还可以调整外观配色、提醒或者自定义桌宠和标记形象~有新衣服给猫猫吗❤',
    },
    {
      key: 'client.bubble.featureTips.8',
      fallback:
        '8/13: 🛏️ 如果设定了睡眠时间，猫猫会在这段时间罢工，进度条也不会再刷新！连续点击叫醒猫猫来继续工作，这段时间也会从睡眠中排除，以重新计算配速~',
    },
    {
      key: 'client.bubble.featureTips.9',
      fallback: '9/13: ⏰ 工作中超过了重置时间，猫猫需要打卡才能继续工作！把猫猫拖动到猫爪标记上打卡，来开启新一轮窗口的工作吧~',
    },
    {
      key: 'client.bubble.featureTips.10',
      fallback: '10/13: ⏳ 下沿是时间跑道，其实没有什么在跑啦~操作和上沿的跑道一样，也是悬浮和双击，请试试看~',
    },
    {
      key: 'client.bubble.featureTips.11',
      fallback: '11/13: 对了，请不要随便拖拽猫猫…会发生可怕~~~~的事！请专心工作啦~',
    },
    {
      key: 'client.bubble.featureTips.12',
      fallback: '12/13: 好~~~~长的提示就结束啦，忘记的话请随时右键查看喔~',
    },
    {
      key: 'client.bubble.featureTips.13',
      fallback: '13/13: 喵^›⩊‹^ ੭',
    },
  ]);

  function showFeatureTipAt(idx) {
    const step = FEATURE_TIPS_STEPS[idx];
    if (!step) {
      closeFeatureTips();
      return;
    }
    featureTipsState = { active: true, index: idx };
    showBubble(tr(step.key, null, step.fallback), {
      tone: 'normal',
      autoCloseSec: idx === 0 ? 10 : 0,
      isFeatureTips: true,
      interruptClickBubble: true,
    });
  }

  function markFeatureTipsSeen() {
    if (Number(getConfig().featureTipsSeen || 0) <= 0 && !featureTipsSeenSent) {
      if (sendBridge('feature_tips_seen', { value: 1 })) {
        featureTipsSeenSent = true;
        if (state && state.config) {
          state.config.featureTipsSeen = 1;
        }
      }
    }
  }

  function startFeatureTips() {
    suppressClickUntilMs = 0;
    firstTimeTipsPrompted = true;
    markFeatureTipsSeen();
    showFeatureTipAt(0);
  }

  function closeFeatureTips() {
    featureTipsState = { active: false, index: -1 };
    hideBubble();
  }

  function advanceFeatureTips() {
    if (!featureTipsState.active) return false;
    const nextIdx = featureTipsState.index + 1;
    if (nextIdx >= FEATURE_TIPS_STEPS.length) {
      playSfx('bubbleEnd');
      closeFeatureTips();
      return true;
    }
    showFeatureTipAt(nextIdx);
    return true;
  }

  function isFeatureTipsLastStep() {
    return Boolean(featureTipsState.active && featureTipsState.index + 1 >= FEATURE_TIPS_STEPS.length);
  }

  function isNormalFinalBubbleClick() {
    if (isFeatureTipsLastStep()) return false;
    if (getActiveCheckInQueue().length > 0) return false;
    const ot = getActiveOvertimeState();
    if (ot && ot.strike && ot.strike.active) return false;
    return Boolean(activeBubble.open && petClickBubbleStage >= 3);
  }

  function willPetLeftClickEndBubble(nowMs = Date.now()) {
    if (isFeatureTipsLastStep()) return true;
    if (getActiveCheckInQueue().length > 0) return false;
    const ot = getActiveOvertimeState();
    if (ot && ot.strike && ot.strike.active) {
      const requiredClicks = (Engine && Number(Engine.REQUIRED_STRIKE_CLICKS)) || 4;
      const clickWindowMs = (Engine && Number(Engine.DEFAULT_STRIKE_CLICK_WINDOW_MS)) || 2000;
      const withinWindow = ot.strike.lastClickAtMs > 0 && nowMs - ot.strike.lastClickAtMs <= clickWindowMs;
      const nextClicks = withinWindow ? Number(ot.strike.clicks || 0) + 1 : 1;
      return nextClicks >= requiredClicks;
    }
    return false;
  }

  function onRightPointerDownSfx(evt) {
    if (!evt || evt.button !== 2) return;
    restoreWindowFocusOnInteraction();
    unlockSfx();
    playSfx(featureTipsState.active ? 'bubbleEnd' : 'click');
  }

  function handleFeatureTipsContextMenu(evt) {
    evt && evt.preventDefault?.();
    evt && evt.stopPropagation?.();
    restoreWindowFocusOnInteraction();
    unlockSfx();
    if (featureTipsState.active) {
      closeFeatureTips();
    } else {
      startFeatureTips();
    }
  }

  function isInFeatureTipsSession() {
    return Boolean(featureTipsState.active || (activeBubble.open && activeBubble.isFeatureTips));
  }

  function showBubble(
    text,
    {
      tone = 'normal',
      autoCloseSec,
      isEasterEgg = false,
      fromPetClick = false,
      isFeatureTips = false,
      isInteractive = false,
      interruptClickBubble = false,
      segments = null,
      quotaTones = null,
    } = {}
  ) {
    if (destroyed) return;
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const inFeatureTips = isInFeatureTipsSession();
    if (
      inFeatureTips &&
      !isFeatureTips &&
      (isInteractive || isEasterEgg || fromPetClick)
    ) {
      return;
    }
    const shouldQueueBehindEasterEgg = !isEasterEgg && activeBubble.open && activeBubble.isEasterEgg;
    const shouldQueueBehindPetClick =
      !fromPetClick && !interruptClickBubble && !isEasterEgg && activeBubble.open && activeBubble.fromPetClick;
    const shouldQueueBehindFeatureTips = !isFeatureTips && inFeatureTips;
    if (shouldQueueBehindEasterEgg || shouldQueueBehindPetClick || shouldQueueBehindFeatureTips) {
      const lastQueued = pausedBubbleQueue[pausedBubbleQueue.length - 1];
      if (!lastQueued || lastQueued.text !== cleanText) {
        if (pausedBubbleQueue.length >= 3) {
          pausedBubbleQueue.shift();
        }
        pausedBubbleQueue.push({ text: cleanText, tone, autoCloseSec, segments, quotaTones });
      }
      return;
    }
    if (!fromPetClick) {
      petClickBubbleStage = 0;
    }
    const wasOpen = Boolean(activeBubble.open);
    clearTimeout(bubbleTimer);
    clearTimeout(pausedBubbleFlushTimer);
    pausedBubbleFlushTimer = 0;
    const shadowColor = pickRandomSchemeBubbleShadowColor();
    activeBubble = {
      open: true,
      text: cleanText,
      tone,
      shadowColor,
      isEasterEgg: Boolean(isEasterEgg),
      fromPetClick: Boolean(fromPetClick),
      isFeatureTips: Boolean(isFeatureTips),
      autoCloseSec,
    };
    renderBubbleTextContent(cleanText, segments, quotaTones);
    bubbleEl.style.setProperty('--pp-bubble-shadow-active', shadowColor);
    bubbleEl.setAttribute('data-tone', tone);
    bubbleEl.setAttribute('data-open', '1');
    if (!wasOpen) {
      playSfx('bubblePop');
    }
    if (tone === 'critical' && !fromPetClick && !isInteractive && !isEasterEgg && !isFeatureTips) {
      playSfx('bubbleAlert');
    }
    scheduleBubbleAutoClose(autoCloseSec);
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    petClickBubbleStage = 0;
    featureTipsState = { active: false, index: -1 };
    activeBubble.open = false;
    activeBubble.isEasterEgg = false;
    activeBubble.fromPetClick = false;
    activeBubble.isFeatureTips = false;
    activeBubble.autoCloseSec = undefined;
    bubbleEl.setAttribute('data-open', '0');
    if (pausedBubbleQueue.length > 0 && !destroyed) {
      clearTimeout(pausedBubbleFlushTimer);
      pausedBubbleFlushTimer = setTimeout(() => {
        pausedBubbleFlushTimer = 0;
        flushPausedBubbleQueue();
      }, 120);
      return;
    }
    if (queuedBurnForecast && !destroyed) {
      clearTimeout(queuedBurnForecastTimer);
      queuedBurnForecastTimer = setTimeout(() => {
        queuedBurnForecastTimer = 0;
        flushQueuedBurnForecast();
      }, 120);
    }
  }

  function ackBurnForecast(eventId) {
    if (!eventId) return;
    ackedBurnForecastIds.add(eventId);
    sendBridge('burn_forecast_acked', { eventId });
  }

  function presentBurnForecast(notice, { pool, pace, activeBar } = {}) {
    if (!notice || !notice.category || !BubbleEngine || !linePicker) return;
    const locale = getLocale();
    const baseVars = BubbleEngine.buildTemplateVars({
      poolLabel: (pool && pool.label) || getActivePoolId(),
      pace,
      activeBar,
      nowMs: Date.now(),
      locale,
    });
    const extraVars = notice.vars && typeof notice.vars === 'object' ? { ...notice.vars } : {};
    if (extraVars.dayLessThanOne) {
      extraVars.day = tr('bubble.vars.lessThanOneDay', null, '不到 1');
      delete extraVars.dayLessThanOne;
    }
    renderBubbleByCategory(notice.category, {
      pool,
      pace,
      activeBar,
      tone: 'normal',
      overrideVars: { ...baseVars, ...extraVars },
    });
    ackBurnForecast(notice.id);
  }

  function flushQueuedBurnForecast() {
    if (destroyed || paused || !queuedBurnForecast || activeBubble.open) return;
    const notice = queuedBurnForecast;
    const cfg = getConfig();
    const activePoolId = getActivePoolId();
    const pool = getActivePool();
    const pace = getActivePace();
    const strikeActive = Boolean(pace && pace.strikeActive);
    const hasErr = Boolean(state && state.lastError);
    const activeCheckIn = getActiveCheckIn();
    if (
      cfg.burnForecastEnabled === false ||
      strikeActive ||
      hasErr ||
      !pool ||
      notice.poolId !== activePoolId
    ) {
      queuedBurnForecast = null;
      ackBurnForecast(notice.id);
      return;
    }
    if (activeCheckIn) return;
    queuedBurnForecast = null;
    presentBurnForecast(notice, { pool, pace, activeBar: selectedBar });
  }

  const COLOR_SCHEME_PALETTES = Object.freeze({
    cat_eyes: { track: '#5E72E4', surplus: '#FF629F', overspend: '#FEDB3D', timeBar: '#C7C2E9' },
    neon_sunset: { track: '#FF0055', surplus: '#8800FF', overspend: '#FF5500', timeBar: '#FFDD00' },
    fire_and_ice: { track: '#F0F8FF', surplus: '#00BFFF', overspend: '#FF4500', timeBar: '#00BFFF' },
    aurora: { track: '#2B32B2', surplus: '#1488CC', overspend: '#7CFFC4', timeBar: '#0B1026' },
    quiet_morning: { track: '#5A5A6E', surplus: '#A4A4BF', overspend: '#828296', timeBar: '#EAEAEF' },
  });

  function detectHostAccentColor(themeMode) {
    const fallback = themeMode === 'light' ? '#2563EB' : '#3B82F6';
    try {
      if (typeof getComputedStyle !== 'function') return fallback;
      const rootStyle = document.documentElement ? getComputedStyle(document.documentElement) : null;
      const bodyStyle = document.body ? getComputedStyle(document.body) : null;
      const vars = [
        '--ag-accent',
        '--accent',
        '--primary',
        '--color-primary',
        '--vscode-focusBorder',
        '--vscode-button-background',
        '--vscode-textLink-foreground',
      ];
      for (let i = 0; i < vars.length; i++) {
        const v1 = rootStyle && rootStyle.getPropertyValue(vars[i]).trim();
        if (v1 && v1 !== 'transparent' && v1 !== 'none') return v1;
        const v2 = bodyStyle && bodyStyle.getPropertyValue(vars[i]).trim();
        if (v2 && v2 !== 'transparent' && v2 !== 'none') return v2;
      }
    } catch {}
    return fallback;
  }

  function resolveColorSchemePalette(cfg, themeMode) {
    const schemeId = (cfg && cfg.theme && cfg.theme.colorScheme) || 'follow_theme';
    if (schemeId !== 'follow_theme' && COLOR_SCHEME_PALETTES[schemeId]) {
      return COLOR_SCHEME_PALETTES[schemeId];
    }
    const hostAccent = detectHostAccentColor(themeMode);
    return {
      track: hostAccent,
      surplus: `color-mix(in srgb, ${hostAccent} 74%, #FFFFFF)`,
      overspend: '#D3D3D3',
      timeBar: hostAccent,
    };
  }

  function scheduleBubbleAutoClose(overrideSec) {
    clearTimeout(bubbleTimer);
    if (!activeBubble.open || bubbleHovered) return;
    const cfg = getConfig();
    const resolvedOverride = overrideSec !== undefined ? overrideSec : activeBubble.autoCloseSec;
    const rawSec = resolvedOverride !== undefined ? resolvedOverride : cfg.bubble && cfg.bubble.autoCloseSec;
    const sec = rawSec === undefined || rawSec === null ? 5 : Number(rawSec);
    if (!Number.isFinite(sec) || sec <= 0) return;
    bubbleTimer = setTimeout(() => {
      hideBubble();
    }, sec * 1000);
  }

  function renderBubbleByCategory(
    category,
    {
      pool,
      pace,
      activeBar,
      tone = 'normal',
      overrideVars = null,
      isEasterEgg = false,
      fromPetClick = false,
      isInteractive = false,
      interruptClickBubble = false,
    } = {}
  ) {
    if (!BubbleEngine || !linePicker) return;
    const cfg = getConfig();
    const locale = getLocale();
    const linesMap = cfg.bubble && cfg.bubble.lines ? cfg.bubble.lines : null;
    const tpl = linePicker.pick(category, linesMap, locale);
    const vars =
      overrideVars ||
      BubbleEngine.buildTemplateVars({
        poolLabel: (pool && pool.label) || getActivePoolId(),
        pace,
        activeBar,
        nowMs: Date.now(),
        locale,
      });
    const segments =
      typeof BubbleEngine.renderBubbleTemplateSegments === 'function'
        ? BubbleEngine.renderBubbleTemplateSegments(tpl, vars)
        : null;
    const rendered = segments ? segments.map((s) => s.text).join('') : BubbleEngine.renderBubbleTemplate(tpl, vars);
    showBubble(rendered, {
      tone,
      isEasterEgg,
      fromPetClick,
      isInteractive,
      interruptClickBubble,
      segments,
      quotaTones: buildQuotaTonesFromPace(pace),
    });
  }

  function clearPetVerticalMotion() {
    clearTimeout(petVerticalTimer);
    petVerticalTimer = 0;
    petVerticalAnim = null;
    petHitEl.setAttribute('data-jumping', '0');
    petCanvasEl.style.transform = '';
  }

  function clearStretchReboundAnim() {
    stretchReboundAnim = null;
    currentStretchScale = 1;
    currentStretchScaleX = 1;
    if (!(stretchState && stretchState.active)) {
      petHitEl.setAttribute('data-stretching', '0');
    }
  }

  function stepStretchReboundAnim(nowMs) {
    if (!stretchReboundAnim) return null;
    const anim = stretchReboundAnim;
    const elapsed = Math.max(0, nowMs - anim.startMs);
    const durationMs = Math.max(120, Number(anim.durationMs) || STRETCH_REBOUND_MS);
    const u = Math.min(1, elapsed / durationMs);
    if (u < 1) {
      const decay = Math.exp(-5.2 * u);
      const osc = Math.cos(u * Math.PI * 2.5);
      const s = 1 + (anim.fromScale - 1) * decay * osc;
      if (s >= 1) {
        const fromSqueeze = Math.max(0, Number(anim.fromSqueezeX) || 0);
        const remainRatio = anim.fromScale > 1 ? Math.max(0, Math.min(1, (s - 1) / (anim.fromScale - 1))) : 0;
        return {
          scaleX: 1 - fromSqueeze * remainRatio,
          scaleY: 1,
          stretchScale: Math.min(STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE, s),
        };
      }
      const squash = Math.min(0.18, (1 - s) * 0.65);
      return {
        scaleX: 1 + squash * 0.9,
        scaleY: 1 - squash,
        stretchScale: 1,
      };
    }
    stretchReboundAnim = null;
    if (!(stretchState && stretchState.active)) {
      petHitEl.setAttribute('data-stretching', '0');
    }
    syncHoverAndScheduleAutoHide();
    return { scaleX: 1, scaleY: 1, stretchScale: 1 };
  }

  function stepPetVerticalAnim(nowMs) {
    if (!petVerticalAnim) return null;
    const anim = petVerticalAnim;
    const elapsed = Math.max(0, nowMs - anim.startMs);

    if (anim.type === 'jump') {
      const petVisible = !isPetHidden() || getActiveCheckInQueue().length > 0;
      const crouchPx = anim.petSize * JUMP_CROUCH_RATIO;
      const overshootPx = anim.petSize * JUMP_OVERSHOOT_RATIO;
      const crouchY = anim.fromY + crouchPx;
      const peakY = anim.toY - overshootPx;
      const t1 = JUMP_CROUCH_MS;
      const t2 = t1 + JUMP_RISE_MS;
      const t3 = t2 + JUMP_LAND_MS;
      const t4 = t3 + JUMP_SETTLE_MS;

      if (elapsed < t1) {
        const p = 1 - Math.pow(1 - elapsed / JUMP_CROUCH_MS, 2);
        return {
          y: anim.fromY + crouchPx * p,
          scaleX: 1 + 0.12 * p,
          scaleY: 1 - 0.16 * p,
        };
      }
      if (!anim.jumpSoundPlayed) {
        anim.jumpSoundPlayed = true;
        if (petVisible) playSfx('detailJump');
      }
      if (elapsed < t2) {
        const u = (elapsed - t1) / JUMP_RISE_MS;
        const p = 1 - Math.pow(1 - u, 2);
        return {
          y: crouchY + (peakY - crouchY) * p,
          scaleX: 0.92 + 0.08 * p,
          scaleY: 1.10 - 0.10 * p,
        };
      }
      if (elapsed < t3) {
        const u = (elapsed - t2) / JUMP_LAND_MS;
        const p = u * u;
        return {
          y: peakY + (anim.toY - peakY) * p,
          scaleX: 1 - 0.03 * p,
          scaleY: 1 + 0.04 * p,
        };
      }
      if (!anim.landSoundPlayed) {
        anim.landSoundPlayed = true;
        if (petVisible) playSfx('detailLand');
      }
      if (elapsed < t4) {
        const u = (elapsed - t3) / JUMP_SETTLE_MS;
        const p = 1 - Math.pow(1 - u, 2);
        return {
          y: anim.toY,
          scaleX: 1.06 - 0.06 * p,
          scaleY: 0.92 + 0.08 * p,
        };
      }

      petGroundedY = anim.toY;
      petVerticalAnim = null;
      petHitEl.setAttribute('data-jumping', '0');
      petCanvasEl.style.transform = '';
      return { y: anim.toY, scaleX: 1, scaleY: 1 };
    }

    if (anim.type === 'slingshot') {
      const s1 = anim.riseMs;
      const s2 = s1 + anim.fallMs;
      if (elapsed < s1) {
        const u = elapsed / anim.riseMs;
        const p = 1 - Math.pow(1 - u, 2.2);
        return {
          y: anim.fromY + (anim.peakY - anim.fromY) * p,
          scaleX: 0.80 + 0.20 * p,
          scaleY: 1.24 - 0.24 * p,
        };
      }
      if (elapsed < s2) {
        const u = (elapsed - s1) / anim.fallMs;
        const p = u * u;
        return {
          y: anim.peakY + (anim.toY - anim.peakY) * p,
          scaleX: 1 - 0.06 * p,
          scaleY: 1 + 0.08 * p,
        };
      }

      // 落地弹跳缓冲段（起跳高度 > 2 * petSize 时按高度衰减弹跳 1~3 次）
      let cursor = s2;
      const bounces = Array.isArray(anim.bounces) ? anim.bounces : [];
      if (!Number.isFinite(anim.landedCount)) anim.landedCount = 0;
      if (anim.landedCount === 0) {
        anim.landedCount = 1;
        playSfx('slingshotLand', { bounceIndex: 0 });
      }
      for (let i = 0; i < bounces.length; i++) {
        const b = bounces[i];
        const tSquashEnd = cursor + b.squashMs;
        if (elapsed < tSquashEnd) {
          const u = (elapsed - cursor) / b.squashMs;
          const s = Math.sin(u * Math.PI);
          return {
            y: anim.toY,
            scaleX: 1 + b.squashAmp * s,
            scaleY: 1 - b.squashAmp * 1.15 * s,
          };
        }
        const tRiseEnd = tSquashEnd + b.riseMs;
        if (elapsed < tRiseEnd) {
          const u = (elapsed - tSquashEnd) / b.riseMs;
          const p = 1 - Math.pow(1 - u, 2);
          return {
            y: anim.toY - b.heightPx * p,
            scaleX: 1 - 0.07 * (1 - p),
            scaleY: 1 + 0.09 * (1 - p),
          };
        }
        const tFallEnd = tRiseEnd + b.fallMs;
        if (elapsed < tFallEnd) {
          const u = (elapsed - tRiseEnd) / b.fallMs;
          const p = u * u;
          return {
            y: anim.toY - b.heightPx * (1 - p),
            scaleX: 1 - 0.04 * p,
            scaleY: 1 + 0.05 * p,
          };
        }
        if (anim.landedCount <= i + 1) {
          anim.landedCount = i + 2;
          playSfx('slingshotLand', { bounceIndex: i + 1 });
        }
        cursor = tFallEnd;
      }

      const sEnd = cursor + anim.settleMs;
      if (elapsed < sEnd) {
        const u = (elapsed - cursor) / anim.settleMs;
        const p = 1 - Math.pow(1 - u, 2);
        const amp = bounces.length > 0 ? 0.08 : 0.16;
        return {
          y: anim.toY,
          scaleX: 1 + amp * (1 - p),
          scaleY: 1 - amp * 1.12 * (1 - p),
        };
      }

      petGroundedY = anim.toY;
      petVerticalAnim = null;
      petHitEl.setAttribute('data-jumping', '0');
      petHitEl.setAttribute('data-slingshot', '0');
      petCanvasEl.style.transform = '';
      syncHoverAndScheduleAutoHide();
      return { y: anim.toY, scaleX: 1, scaleY: 1 };
    }

    // drop: 重力加速掉落 + 落地缓冲
    const petVisible = !isPetHidden() || getActiveCheckInQueue().length > 0;
    const d1 = DROP_FALL_MS;
    const d2 = d1 + DROP_SETTLE_MS;
    if (elapsed < d1) {
      const u = elapsed / DROP_FALL_MS;
      const p = u * u;
      return {
        y: anim.fromY + (anim.toY - anim.fromY) * p,
        scaleX: 1 - 0.04 * p,
        scaleY: 1 + 0.06 * p,
      };
    }
    if (!anim.landSoundPlayed) {
      anim.landSoundPlayed = true;
      if (petVisible) playSfx('detailLand');
    }
    if (elapsed < d2) {
      const u = (elapsed - d1) / DROP_SETTLE_MS;
      const p = 1 - Math.pow(1 - u, 2);
      return {
        y: anim.toY,
        scaleX: 1.09 - 0.09 * p,
        scaleY: 0.88 + 0.12 * p,
      };
    }

    petGroundedY = anim.toY;
    petVerticalAnim = null;
    petHitEl.setAttribute('data-jumping', '0');
    petCanvasEl.style.transform = '';
    return { y: anim.toY, scaleX: 1, scaleY: 1 };
  }

  function setExpanded(nextExpanded) {
    const target = Boolean(nextExpanded);
    if (expanded === target) return;
    expanded = target;
    stageEl.setAttribute('data-expanded', expanded ? '1' : '0');
    clearPetVerticalMotion();

    if (prefersReducedMotion()) {
      petGroundedY = expanded ? EXPANDED_PET_Y : COMPACT_PET_Y;
      updateView();
      return;
    }

    if (expanded) {
      // 进度条先出现，0.5s 后桌宠蓄力起跳落到进度条上
      petVerticalTimer = setTimeout(() => {
        petVerticalTimer = 0;
        if (destroyed || !expanded) return;
        petVerticalAnim = {
          type: 'jump',
          startMs: Date.now(),
          fromY: petGroundedY,
          toY: EXPANDED_PET_Y,
          petSize: getPetSizePx(),
        };
        petHitEl.setAttribute('data-jumping', '1');
        ensureAnimLoop();
        updateView();
      }, EXPAND_JUMP_DELAY_MS);
    } else {
      // 进度条先回落，0.5s 后桌宠掉落到细进度条上
      petVerticalTimer = setTimeout(() => {
        petVerticalTimer = 0;
        if (destroyed || expanded) return;
        petVerticalAnim = {
          type: 'drop',
          startMs: Date.now(),
          fromY: petGroundedY,
          toY: COMPACT_PET_Y,
          petSize: getPetSizePx(),
        };
        petHitEl.setAttribute('data-jumping', '1');
        ensureAnimLoop();
        updateView();
      }, COLLAPSE_DROP_DELAY_MS);
    }

    updateView();
  }

  function clearHoverAndHideTimers() {
    clearTimeout(hoverExpandTimer);
    clearTimeout(autoHideTimer);
    clearTimeout(timeHoverExpandTimer);
    clearTimeout(timeAutoHideTimer);
  }

  function setTimeExpanded(nextExpanded) {
    const target = Boolean(nextExpanded);
    if (timeExpanded === target) return;
    timeExpanded = target;
    stageEl.setAttribute('data-time-expanded', timeExpanded ? '1' : '0');
  }

  function scheduleTimeAutoHide() {
    clearTimeout(timeAutoHideTimer);
    if (!timeExpanded || timeHoverInside) return;
    const sec = Number(getConfig().autoHideSec ?? 1);
    if (!Number.isFinite(sec) || sec <= 0) return;
    timeAutoHideTimer = setTimeout(() => {
      if (!timeHoverInside) {
        setTimeExpanded(false);
      }
    }, sec * 1000);
  }

  function updateTimeBarUi({ cfg, palette, barType, barData, isFiveHourUnactivated, nowMs }) {
    const tbCfg = (cfg && cfg.timeBar) || {};
    if (tbCfg.enabled === false) {
      timePanelEl.hidden = true;
      setTimeExpanded(false);
      return;
    }
    timePanelEl.hidden = false;

    const windowMs = barType === 'weekly' ? WEEKLY_WINDOW_MS : FIVE_HOUR_WINDOW_MS;
    const resetMs = barData && Number.isFinite(Number(barData.resetMs)) ? Number(barData.resetMs) : 0;
    const isStandby = barType === '5h' && Boolean(isFiveHourUnactivated);
    const isExpiredReset = resetMs > 0 && nowMs >= resetMs;
    if (isExpiredReset && !isStandby) {
      const refreshKey = `${getActivePoolId()}:${barType}:${resetMs}`;
      if (!autoResetRefreshKeys.has(refreshKey)) {
        autoResetRefreshKeys.add(refreshKey);
        requestRefresh(false);
      }
    }
    const hasValidReset = resetMs > nowMs && !isStandby;
    const remainingMs = hasValidReset ? Math.max(0, resetMs - nowMs) : windowMs;
    const remainingPct = hasValidReset ? Math.min(100, Math.max(0, (remainingMs / windowMs) * 100)) : 100;

    const customColor =
      typeof tbCfg.customColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(tbCfg.customColor.trim())
        ? tbCfg.customColor.trim()
        : '';
    const baseTimeColor =
      tbCfg.customColorEnabled === true && customColor ? customColor : palette.timeBar || palette.track;

    const rawOp = Number(tbCfg.opacity);
    if (Number.isFinite(rawOp) && rawOp > 0) {
      stageEl.style.setProperty('--pp-time-opacity', String(Math.min(1, rawOp)));
    } else {
      stageEl.style.setProperty('--pp-time-opacity', 'var(--pp-compact-opacity)');
    }

    const alertThresholdPct = Number.isFinite(Number(tbCfg.alertThresholdPct))
      ? Math.min(50, Math.max(0, Number(tbCfg.alertThresholdPct)))
      : 10;
    const isAlert = hasValidReset && alertThresholdPct > 0 && remainingPct <= alertThresholdPct;
    timeBarRowEl.setAttribute('data-alert', isAlert ? '1' : '0');

    const dynamicMode =
      tbCfg.dynamicColorMode === 'status' || tbCfg.dynamicColorMode === 'time'
        ? tbCfg.dynamicColorMode
        : 'off';
    let resolvedColor = baseTimeColor;
    if (dynamicMode === 'status') {
      const status = barData && barData.status ? barData.status : null;
      const diffPct = status && Number.isFinite(status.diffPct) ? status.diffPct : 0;
      const tol = Engine && Number.isFinite(Engine.ON_PACE_TOLERANCE_PCT) ? Engine.ON_PACE_TOLERANCE_PCT : 3;
      if (status && status.activated && diffPct < -tol) {
        resolvedColor = palette.overspend;
      } else if (status && status.activated && diffPct > tol) {
        resolvedColor = palette.surplus;
      } else {
        resolvedColor = palette.track;
      }
    } else if (dynamicMode === 'time') {
      if (!hasValidReset || remainingPct > 50) {
        resolvedColor = baseTimeColor;
      } else if (remainingPct > 20) {
        resolvedColor =
          Engine && typeof Engine.makeVibrantColor === 'function'
            ? Engine.makeVibrantColor(baseTimeColor, palette.track)
            : baseTimeColor;
      } else if (remainingPct > 10) {
        resolvedColor = '#FBCF3D';
      } else {
        resolvedColor = '#FF6C9E';
      }
    }

    stageEl.style.setProperty('--pp-time-color', resolvedColor);
    timeBarRowEl.setAttribute('data-bar-type', barType);
    timeBarRowEl.setAttribute(
      'data-reset-ready',
      isTimeBarResetReady({
        barData,
        barType,
        poolId: getActivePoolId(),
        hasValidReset,
        remainingMs,
        windowMs,
      })
        ? '1'
        : '0'
    );
    timeFillEl.style.width = `${remainingPct.toFixed(2)}%`;
    animateTimeTitleTo(barType, formatTimeBarRemaining(remainingMs, hasValidReset));
  }

  function syncHoverAndScheduleAutoHide() {
    if (!expanded || destroyed) return;
    if (Number.isFinite(lastPointerClientX) && Number.isFinite(lastPointerClientY)) {
      if (!isPointInExpandedBounds(lastPointerClientX, lastPointerClientY)) {
        hoverInside = false;
      }
    }
    scheduleAutoHide();
  }

  function scheduleAutoHide() {
    clearTimeout(autoHideTimer);
    if (!expanded || hoverInside || bubbleHovered) return;
    if (
      getActiveCheckInQueue().length > 0 ||
      dragState ||
      (slingshotState && slingshotState.active) ||
      (stretchState && stretchState.active) ||
      Boolean(stretchReboundAnim) ||
      (petVerticalAnim && petVerticalAnim.type === 'slingshot') ||
      (transitionAnim && transitionAnim.active)
    ) {
      return;
    }
    const sec = Number(getConfig().autoHideSec ?? 1);
    if (!Number.isFinite(sec) || sec <= 0) return;
    autoHideTimer = setTimeout(() => {
      if (
        !hoverInside &&
        !bubbleHovered &&
        getActiveCheckInQueue().length === 0 &&
        !dragState &&
        !(stretchState && stretchState.active) &&
        !stretchReboundAnim &&
        !(slingshotState && slingshotState.active)
      ) {
        setExpanded(false);
      }
    }, sec * 1000);
  }

  function getPetTargetPosition({ pace, activeBar, checkInEvent }) {
    const barType = activeBar;
    const bar = pace ? (barType === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    let petPct = bar && bar.geometry ? bar.geometry.petPct : 100;
    if (checkInEvent && Number.isFinite(checkInHoldPct)) {
      petPct = checkInHoldPct;
    }
    const x = pctToStageX(petPct);
    const y = petGroundedY;
    return { x, y, barType, petPct };
  }

  function startTransitionRun({ fromX, fromY, toX, toY, onComplete }) {
    const dx = toX - fromX;
    transitionAnim = {
      active: true,
      startMs: Date.now(),
      durationMs: 360,
      fromX,
      fromY,
      toX,
      toY,
      facing: dx >= 0 ? 'right' : 'left',
      onComplete,
    };
    ensureAnimLoop();
  }

  function getConfiguredStretchBand() {
    const cfgPet = getConfig().pet || {};
    const hasTop = cfgPet.stretchBodyTop !== null && cfgPet.stretchBodyTop !== undefined && Number.isFinite(Number(cfgPet.stretchBodyTop));
    const hasBottom = cfgPet.stretchBodyBottom !== null && cfgPet.stretchBodyBottom !== undefined && Number.isFinite(Number(cfgPet.stretchBodyBottom));
    if (!hasTop && !hasBottom) return null;
    return {
      top: hasTop ? Number(cfgPet.stretchBodyTop) : undefined,
      bottom: hasBottom ? Number(cfgPet.stretchBodyBottom) : undefined,
    };
  }

  function drawPetCanvas(petState, facing, unactivated, stretchScale = 1) {
    if (!spriteRenderer) return;
    const size = getPetSizePx();
    const targetH =
      PetSprite && typeof PetSprite.computeStretchHeightPx === 'function'
        ? PetSprite.computeStretchHeightPx(size, stretchScale)
        : size;
    if (petCanvasEl.width !== size || petCanvasEl.height !== targetH) {
      petCanvasEl.width = size;
      petCanvasEl.height = targetH;
      petCanvasEl.style.width = `${size}px`;
      petCanvasEl.style.height = `${targetH}px`;
    }
    let ctx = null;
    try {
      ctx = petCanvasEl.getContext && petCanvasEl.getContext('2d');
    } catch {}
    if (!ctx) return;
    spriteRenderer.renderFrame(ctx, {
      state: petState,
      frameIndex: spriteFrameIdx,
      sizePx: size,
      facing,
      unactivated,
      stretchScale,
      stretchBand: getConfiguredStretchBand(),
    });
  }

  function updateView(nowMs = Date.now()) {
    if (destroyed) return;
    const cfg = getConfig();
    lastTheme = detectHostTheme();
    if (cfg.enabled === false) {
      rootEl.style.display = 'none';
      if (settingsPanel) {
        settingsPanel.sync(state, { theme: lastTheme });
      }
      return;
    }
    if (lastAnchorFound) {
      rootEl.style.display = 'block';
    }

    const nextPaused = computePaused();
    if (nextPaused !== paused) {
      paused = nextPaused;
      stageEl.setAttribute('data-paused', paused ? '1' : '0');
      if (paused) stopAnimationLoop();
      else ensureAnimLoop();
    }

    const palette = resolveColorSchemePalette(cfg, lastTheme);
    stageEl.setAttribute('data-theme', lastTheme);
    stageEl.setAttribute('data-direction', cfg.barDirection === 'right_aligned' ? 'right_aligned' : 'standard');
    stageEl.style.setProperty('--pp-accent', palette.track);
    stageEl.style.setProperty('--pp-surplus-color', palette.surplus);
    stageEl.style.setProperty('--pp-overspend-color', palette.overspend);
    stageEl.style.setProperty('--pp-sparkle-c1', palette.track);
    stageEl.style.setProperty('--pp-sparkle-c2', palette.surplus);
    stageEl.style.setProperty('--pp-sparkle-c3', palette.overspend);
    stageEl.style.setProperty('--pp-sparkle-c4', palette.timeBar || palette.track);
    if (Engine && typeof Engine.buildMd3PillPalette === 'function') {
      const markerColor =
        (cfg.paceMarker && typeof cfg.paceMarker.color === 'string' && cfg.paceMarker.color.trim()) ||
        paceMarkerDominantColor;
      const pillKey = `${lastTheme}|${palette.track}|${palette.surplus}|${palette.overspend}|${markerColor}`;
      if (pillKey !== lastPillPaletteKey) {
        lastPillPaletteKey = pillKey;
        const pillPalette = Engine.buildMd3PillPalette({
          seedColor: palette.track,
          surplusColor: palette.surplus,
          overspendColor: palette.overspend,
          paceMarkerColor: markerColor,
          themeMode: lastTheme,
        });
        for (const [toneKey, pair] of Object.entries(pillPalette)) {
          if (!pair) continue;
          stageEl.style.setProperty(`--pp-pill-${toneKey}-fg`, pair.fg);
          stageEl.style.setProperty(`--pp-pill-${toneKey}-bg`, pair.bg);
        }
      }
    }
    stageEl.style.setProperty('--pp-opacity', '1');
    const compactOp = Number(cfg.theme && cfg.theme.compactBarOpacity);
    stageEl.style.setProperty(
      '--pp-compact-opacity',
      String(Number.isFinite(compactOp) ? Math.min(1, Math.max(0, compactOp)) : 0.75)
    );
    stageEl.style.setProperty('--pp-bar-inset', `${barInsetPx}px`);
    stageEl.style.setProperty('--pp-anchor-height', `${anchorBoxHeight}px`);

    if (spriteRenderer && cfg.pet) {
      spriteRenderer.setCustomSpriteUrl(cfg.pet.spritePath || '');
    }

    const { pool, pace } = computeCurrentPace(nowMs);
    const checkInQueue = getActiveCheckInQueue();
    const activeCheckIn = checkInQueue[0] || null;
    syncPaceMarkerUi(cfg, activeCheckIn);
    const effectiveBar = selectedBar;
    const activeBarData = pace ? (effectiveBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;

    if (activeCheckIn) {
      if (!Number.isFinite(checkInHoldPct)) {
        if (Number.isFinite(lastNormalPetPct)) {
          checkInHoldPct = lastNormalPetPct;
        } else if (
          activeCheckIn.barType === effectiveBar &&
          Number.isFinite(Number(activeCheckIn.prevRemainingPct))
        ) {
          const prevRem = Math.min(100, Math.max(0, Number(activeCheckIn.prevRemainingPct)));
          checkInHoldPct = cfg.barDirection === 'right_aligned' ? 100 - prevRem : prevRem;
        } else if (activeBarData && activeBarData.geometry && Number.isFinite(activeBarData.geometry.petPct)) {
          checkInHoldPct = activeBarData.geometry.petPct;
        } else {
          checkInHoldPct = cfg.barDirection === 'right_aligned' ? 0 : 100;
        }
      }
      if (!expanded) {
        expanded = true;
        petGroundedY = EXPANDED_PET_Y;
        stageEl.setAttribute('data-expanded', '1');
      }
    } else if (prevHadActiveCheckIn) {
      // 其他对话框完成打卡或状态同步清空待打卡队列：同步退出待打卡态并归位
      const completedPoolId = (pool && pool.poolId) || getActivePoolId();
      if (completedPoolId) {
        delete welcomePendingByPool[completedPoolId];
        continueAfterCheckInByPool[completedPoolId] = true;
      }
      const prevX = parseFloat(petHitEl.style.left);
      const prevY = Number.isFinite(parseFloat(petHitEl.style.top))
        ? parseFloat(petHitEl.style.top)
        : petGroundedY;
      dragState = null;
      checkInHoldPct = null;
      if (activeBubble.open && activeBubble.tone === 'checkin' && !(transitionAnim && transitionAnim.active)) {
        hideBubble();
      }
      if (!(transitionAnim && transitionAnim.active) && Number.isFinite(prevX)) {
        const destPos = getPetTargetPosition({ pace, activeBar: selectedBar, checkInEvent: null });
        if (Math.abs(destPos.x - prevX) > 1) {
          startTransitionRun({
            fromX: prevX,
            fromY: prevY,
            toX: destPos.x,
            toY: destPos.y,
            onComplete: () => scheduleAutoHide(),
          });
        } else {
          scheduleAutoHide();
        }
      }
    } else if (checkInHoldPct !== null) {
      checkInHoldPct = null;
    }
    prevHadActiveCheckIn = Boolean(activeCheckIn);

    const activePoolId = (pool && pool.poolId) || getActivePoolId();
    const fiveHourBucket = pool && pool.fiveHour ? pool.fiveHour : null;
    const isFiveHourUnactivated = Boolean(fiveHourBucket && fiveHourBucket.unactivated);

    if (pool && !initialQuotaPoolSeen) {
      initialQuotaPoolSeen = true;
      if (isFiveHourUnactivated && !activeCheckIn && activePoolId) {
        welcomePendingByPool[activePoolId] = true;
      }
    }
    if (pace && pace.fiveHour && pace.fiveHour.activated && activePoolId) {
      delete welcomePendingByPool[activePoolId];
      delete continueAfterCheckInByPool[activePoolId];
    }

    const overtimeState = getActiveOvertimeState();
    const strikeActive = !activeCheckIn && Boolean(overtimeState && overtimeState.strike && overtimeState.strike.active);
    const statusPillMode =
      cfg.statusPillMode === 'off' || cfg.statusPillMode === 'compact' || cfg.statusPillMode === 'full'
        ? cfg.statusPillMode
        : cfg.showStatusPill === false
          ? 'off'
          : 'full';
    const activeStatus = activeBarData && activeBarData.status ? activeBarData.status : null;
    const activeDiffPct = activeStatus && Number.isFinite(activeStatus.diffPct) ? activeStatus.diffPct : 0;
    const lowQuotaThresholdPct = Number.isFinite(Number(cfg.lowQuotaThresholdPct))
      ? Number(cfg.lowQuotaThresholdPct)
      : 10;
    const onPaceTolerancePct =
      Engine && Number.isFinite(Engine.ON_PACE_TOLERANCE_PCT) ? Engine.ON_PACE_TOLERANCE_PCT : 3;
    const isCriticalByThreshold = Boolean(
      activeStatus &&
        activeStatus.activated &&
        lowQuotaThresholdPct > 0 &&
        Number.isFinite(activeStatus.effectiveActualPct) &&
        activeStatus.effectiveActualPct <= lowQuotaThresholdPct
    );
    const isNoResetTime = Boolean(
      pace &&
        activeStatus &&
        !activeStatus.activated &&
        (effectiveBar === 'weekly' || !isFiveHourUnactivated)
    );
    const isFiveHourStandby = Boolean(
      pace && effectiveBar === '5h' && activeStatus && !activeStatus.activated && isFiveHourUnactivated
    );
    const syncTimeWithQuota = Boolean(cfg.timeBar && cfg.timeBar.syncWithQuotaBar === true);
    if (syncTimeWithQuota) {
      selectedTimeBar = effectiveBar;
    }
    const effectiveTimeBar = syncTimeWithQuota ? effectiveBar : selectedTimeBar;
    const activeTimeBarData = pace ? (effectiveTimeBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    updateTimeBarUi({
      cfg,
      palette,
      barType: effectiveTimeBar,
      barData: activeTimeBarData,
      isFiveHourUnactivated,
      nowMs,
    });
    let isOvertimeBadge = false;
    let isStatusVisible = false;

    const hideStatusPill = () => {
      statusPillViewportEl.hidden = true;
      statusPillEl.hidden = true;
      statusPillEl.className = 'pp-status-pill';
      statusPillEl.setAttribute('data-cjk-punct-end', '0');
      lastStatusPillState = { visible: false, tone: '', text: '' };
    };

    const barSwitchedForPill = renderedTitleBar !== effectiveBar;

    const applyStatusPill = (tone, text) => {
      const prev = lastStatusPillState;
      const changed = !prev.visible || prev.tone !== tone || prev.text !== text;
      const shouldReveal = (changed && prev.visible) || barSwitchedForPill;

      statusPillViewportEl.hidden = false;
      statusPillEl.hidden = false;
      statusPillEl.setAttribute('data-tone', tone);
      statusPillEl.textContent = text;
      statusPillEl.setAttribute('data-cjk-punct-end', /[！？]$/.test(text) ? '1' : '0');
      isStatusVisible = true;

      if (shouldReveal && expanded && !prefersReducedMotion()) {
        clearTimeout(statusPillAnimTimer);
        try {
          const children = statusPillViewportEl.children || [];
          for (let i = children.length - 1; i >= 0; i--) {
            if (children[i] !== statusPillEl) {
              statusPillViewportEl.removeChild(children[i]);
            }
          }
        } catch {}

        let exitingPill = null;
        if (prev.visible && prev.text) {
          exitingPill = document.createElement('span');
          exitingPill.className = 'pp-status-pill pp-status-pill-exit';
          exitingPill.setAttribute('data-tone', prev.tone);
          exitingPill.setAttribute('data-cjk-punct-end', /[！？]$/.test(prev.text) ? '1' : '0');
          exitingPill.textContent = prev.text;
          statusPillViewportEl.appendChild(exitingPill);
        }

        const delayMs = exitingPill ? (barSwitchedForPill ? 260 : 220) : barSwitchedForPill ? 80 : 0;
        statusPillEl.style.setProperty('--pp-dia-delay', `${delayMs}ms`);
        statusPillEl.className = 'pp-status-pill';
        try {
          void statusPillEl.offsetWidth;
        } catch {}
        statusPillEl.className = 'pp-status-pill pp-dia-enter';

        if (exitingPill) {
          const pillExitId = setTimeout(() => {
            titleCleanupTimers.delete(pillExitId);
            if (destroyed) return;
            try {
              if (exitingPill.parentNode === statusPillViewportEl) {
                statusPillViewportEl.removeChild(exitingPill);
              }
            } catch {}
          }, 260);
          titleCleanupTimers.add(pillExitId);
        }

        statusPillAnimTimer = setTimeout(() => {
          statusPillAnimTimer = 0;
          if (destroyed) return;
          try {
            if (exitingPill && exitingPill.parentNode === statusPillViewportEl) {
              statusPillViewportEl.removeChild(exitingPill);
            }
          } catch {}
          statusPillEl.className = 'pp-status-pill';
        }, 540 + delayMs);
      }

      lastStatusPillState = { visible: true, tone, text };
    };

    petHitEl.setAttribute('aria-label', tr('client.aria.pet', null, 'Paw Pace 像素宠物'));
    tickEl.setAttribute('aria-label', tr('client.aria.pawMarker', null, '配速进度猫爪标记'));
    customPawImgEl.alt = tr('client.alt.pawMarker', null, '配速标记');

    if (statusPillMode === 'off') {
      hideStatusPill();
    } else if (activeCheckIn) {
      applyStatusPill('checkin', tr('client.pill.checkin', null, '等待打卡…'));
    } else if (strikeActive) {
      applyStatusPill('strike', tr('client.pill.strike', null, '现在是睡觉时间！'));
    } else if (pace && pace.overtimeActive) {
      applyStatusPill('overtime', tr('client.pill.overtime', null, '正在加班！'));
      isOvertimeBadge = true;
    } else if (isCriticalByThreshold) {
      applyStatusPill('critical', tr('client.pill.critical', null, '没、没有余量了 > <'));
    } else if (statusPillMode === 'compact') {
      hideStatusPill();
    } else if (pace && pace.isCalibrating) {
      applyStatusPill('warn', tr('client.pill.warn', null, '配速分析中…'));
    } else if (activeStatus && activeStatus.activated && Math.abs(activeDiffPct) <= onPaceTolerancePct) {
      applyStatusPill('on_pace', tr('client.pill.on_pace', null, '节奏正好！'));
    } else if (activeStatus && activeStatus.activated && activeDiffPct < -onPaceTolerancePct) {
      applyStatusPill('overspend', tr('client.pill.overspend', null, '消耗有些快…'));
    } else if (activeStatus && activeStatus.activated && activeDiffPct > onPaceTolerancePct) {
      applyStatusPill('surplus', tr('client.pill.surplus', null, '还有余裕呢！'));
    } else if (isNoResetTime) {
      applyStatusPill('unlimited', tr('client.pill.unlimited', null, '无、无限额度？'));
    } else if (
      isFiveHourStandby &&
      activePoolId &&
      welcomePendingByPool[activePoolId] &&
      !continueAfterCheckInByPool[activePoolId]
    ) {
      applyStatusPill('welcome', tr('client.pill.welcome', null, '你回来啦~'));
    } else if (isFiveHourStandby) {
      applyStatusPill('continue', tr('client.pill.continue', null, '那么继续吧！'));
    } else {
      hideStatusPill();
    }

    applyActiveBarUi(effectiveBar, activeBarData, activeCheckIn, nowMs);

    // 首次启动时若未记录功能提示触发，在所有气泡之前先弹出功能提示气泡的提示
    const featureTipsSeen = Number(cfg.featureTipsSeen || 0);
    if (featureTipsSeen > 0) {
      firstTimeTipsPrompted = true;
      featureTipsSeenSent = true;
    } else if (firstTimeTipsPrompted && !featureTipsSeenSent) {
      markFeatureTipsSeen();
    }
    if (
      !firstTimeTipsPrompted &&
      featureTipsSeen <= 0 &&
      Boolean(state) &&
      Boolean(hostAnchorEl) &&
      rootEl.style.display !== 'none' &&
      !document.hidden &&
      !activeBubble.open
    ) {
      firstTimeTipsPrompted = true;
      markFeatureTipsSeen();
      showBubble(
        tr(
          'client.bubble.featureTipsIntro',
          null,
          '📖 这里有功能提示教学可以查看喔！右键点击猫猫或跑道即可开启~'
        ),
        {
          tone: 'normal',
          autoCloseSec: 0,
          isFeatureTips: true,
        }
      );
    }

    // 额外重置主动气泡提醒（离线/在线均提醒，优先于常规周重置打卡与欢迎气泡）
    let extraResetTriggeredThisFrame = false;
    const extraResetNotices = state && Array.isArray(state.extraResetNotices) ? state.extraResetNotices : [];
    const activeExtraReset =
      !strikeActive && activePoolId
        ? extraResetNotices.find(
            (item) => item && item.id && item.poolId === activePoolId && !announcedExtraResetIds.has(item.id)
          ) || null
        : null;
    if (activeExtraReset) {
      extraResetTriggeredThisFrame = true;
      announcedExtraResetIds.add(activeExtraReset.id);
      sendBridge('extra_reset_acked', { eventId: activeExtraReset.id });
      if (activeCheckIn && activeCheckIn.poolId === activeExtraReset.poolId && activeCheckIn.barType === 'weekly') {
        announcedCheckInIds.add(activeCheckIn.id);
      }
      const extraCategory =
        activeExtraReset.bubbleCategory ||
        (Engine && typeof Engine.selectExtraResetBubbleCategory === 'function'
          ? Engine.selectExtraResetBubbleCategory(activeExtraReset.prevRemainingPct)
          : 'extraResetHigh');
      renderBubbleByCategory(extraCategory, { pool, pace, activeBar: 'weekly', tone: 'checkin' });
    }

    // 首次进入待打卡 / 罢工提醒 / 自动打卡
    if (activeCheckIn && !announcedCheckInIds.has(activeCheckIn.id)) {
      announcedCheckInIds.add(activeCheckIn.id);
      renderBubbleByCategory(
        activeCheckIn.barType === 'weekly' ? 'weeklyResetPrompt' : 'fiveHourResetPrompt',
        { pool, pace, activeBar: activeCheckIn.barType, tone: 'checkin' }
      );
    }

    const noticeId = (state && state.strikeNoticeId) || '';
    if (strikeActive && noticeId && noticeId !== lastStrikeNoticeId) {
      lastStrikeNoticeId = noticeId;
      renderBubbleByCategory('strikeTrigger', { pool, pace, activeBar: effectiveBar, tone: 'strike' });
    }

    // 启动自动检查更新气泡提示与静默更新完成提示
    const updState = state && state.updateState;
    const autoUpdEnabled = !cfg.updater || cfg.updater.autoCheckOnStartup !== false;
    if (
      autoUpdEnabled &&
      updState &&
      updState.hasUpdate &&
      updState.latestVersion &&
      updState.latestVersion !== lastUpdateNoticeVersion
    ) {
      lastUpdateNoticeVersion = updState.latestVersion;
      showBubble(tr('client.bubble.updateAvailable', null, '有新的更新了喵！'), {
        tone: 'normal',
      });
    }
    if (
      updState &&
      updState.silentCompleted &&
      updState.silentCompletedVersion &&
      updState.silentCompletedVersion !== lastSilentUpdateDoneVersion
    ) {
      lastSilentUpdateDoneVersion = updState.silentCompletedVersion;
      showBubble(tr('client.bubble.updateSilentDone', null, '更新在后台悄悄完成了喵！'), {
        tone: 'normal',
      });
    }

    const bareNotice = state && state.bareLaunchNotice;
    if (bareNotice && bareNotice.shouldPrompt && !bareLaunchNoticed) {
      bareLaunchNoticed = true;
      showBubble(
        bareNotice.message ||
          tr('client.bubble.bareLaunchFallback', null, '检测到 Antigravity 裸启动，可在设置中修复快捷方式后重启恢复。'),
        {
          tone: 'checkin',
          autoCloseSec: 10,
        }
      );
    }

    // 采集异常气泡提示
    const errRaw = state && state.lastError;
    const errKey = errRaw
      ? String(typeof errRaw === 'string' ? errRaw : errRaw.message || errRaw.code || JSON.stringify(errRaw))
      : '';
    if (!errKey) {
      lastReportedDaemonError = '';
    } else if (errKey !== lastReportedDaemonError) {
      lastReportedDaemonError = errKey;
      if (!activeCheckIn && !strikeActive) {
        renderBubbleByCategory('daemonError', { pool, pace, activeBar: effectiveBar, tone: 'critical' });
      }
    }

    // 模型池切换气泡提示
    if (pool && activePoolId) {
      if (!lastActivePoolId) {
        lastActivePoolId = activePoolId;
      } else if (activePoolId !== lastActivePoolId) {
        lastActivePoolId = activePoolId;
        if (!activeCheckIn && !strikeActive && !extraResetTriggeredThisFrame) {
          renderBubbleByCategory('poolSwitched', { pool, pace, activeBar: effectiveBar, tone: 'normal' });
        }
      }
    }

    // 首次开窗且宠物锚点可见时弹出欢迎气泡
    if (
      !welcomeBubbleShown &&
      Boolean(state) &&
      Boolean(hostAnchorEl) &&
      rootEl.style.display !== 'none' &&
      !document.hidden &&
      !activeCheckIn &&
      !strikeActive &&
      !activeBubble.open
    ) {
      welcomeBubbleShown = true;
      renderBubbleByCategory('welcomeBack', { pool, pace, activeBar: effectiveBar, tone: 'normal' });
    }

    // 校准完成气泡提示
    if (pace && activePoolId) {
      const isCalNow = Boolean(pace.isCalibrating);
      const wasCal = prevCalibratingByPool[activePoolId];
      prevCalibratingByPool[activePoolId] = isCalNow;
      if (wasCal === true && !isCalNow && Number.isFinite(pace.kPool) && pace.kPool > 0 && !activeCheckIn && !strikeActive) {
        renderBubbleByCategory('calibrationDone', { pool, pace, activeBar: effectiveBar, tone: 'normal' });
      }
    }

    // 加班自然结束与睡前提醒气泡
    const isOvertimeNow = Boolean(pace && pace.overtimeActive);
    const otObj = overtimeState && overtimeState.overtime ? overtimeState.overtime : null;
    if (isOvertimeNow && otObj) {
      prevOvertimeCycleKey = String(otObj.cycleKey || '');
      prevOvertimeSleepEndMs = Number(otObj.sleepEndMs || 0);
    } else if (prevOvertimeActive && !isOvertimeNow) {
      const endedNaturally = Boolean(
        (otObj && otObj.expiredAtMs) || (prevOvertimeSleepEndMs > 0 && nowMs >= prevOvertimeSleepEndMs)
      );
      const endedCycleKey = String((otObj && otObj.cycleKey) || prevOvertimeCycleKey || '');
      if (endedNaturally && endedCycleKey && endedCycleKey !== lastOvertimeEndedCycleKey && !activeCheckIn && !strikeActive) {
        lastOvertimeEndedCycleKey = endedCycleKey;
        renderBubbleByCategory('overtimeEnded', { pool, pace, activeBar: effectiveBar, tone: 'overtime' });
      }
    }
    prevOvertimeActive = isOvertimeNow;

    if (
      !activeCheckIn &&
      !strikeActive &&
      !isOvertimeNow &&
      cfg.sleep &&
      cfg.sleep.enabled &&
      Engine &&
      typeof Engine.getRawSleepSegmentsInRange === 'function'
    ) {
      const upcomingSegs = Engine.getRawSleepSegmentsInRange(nowMs, nowMs + SLEEP_APPROACHING_WINDOW_MS, cfg.sleep);
      for (let i = 0; i < upcomingSegs.length; i++) {
        const seg = upcomingSegs[i];
        if (seg && seg.startMs > nowMs && seg.startMs - nowMs <= SLEEP_APPROACHING_WINDOW_MS) {
          if (seg.cycleKey && seg.cycleKey !== lastSleepApproachingCycleKey) {
            lastSleepApproachingCycleKey = seg.cycleKey;
            renderBubbleByCategory('sleepApproaching', { pool, pace, activeBar: effectiveBar, tone: 'normal' });
          }
          break;
        }
      }
    }

    // 首次跌入低额度告急或耗尽主动预警
    if (activeStatus && activeBarData) {
      const statusKey = `${activePoolId}:${effectiveBar}`;
      const resetCycleKey = `${statusKey}:${Number(activeBarData.resetMs) || 0}`;
      const isExhaustedNow = Boolean(
        activeStatus.activated &&
          Number.isFinite(activeStatus.effectiveActualPct) &&
          activeStatus.effectiveActualPct <= 1e-6
      );
      const isCriticalNow = Boolean(activeStatus.activated && activeStatus.isCritical && !isExhaustedNow);
      const wasExhausted = prevExhaustedByKey[statusKey];
      const wasCritical = prevCriticalByKey[statusKey];
      prevExhaustedByKey[statusKey] = isExhaustedNow;
      prevCriticalByKey[statusKey] = isCriticalNow;

      if (wasExhausted === false && isExhaustedNow && !exhaustedNotifiedByCycle[resetCycleKey] && !activeCheckIn && !strikeActive) {
        exhaustedNotifiedByCycle[resetCycleKey] = true;
        renderBubbleByCategory('exhausted', { pool, pace, activeBar: effectiveBar, tone: 'critical' });
      } else if (
        wasCritical === false &&
        isCriticalNow &&
        !criticalEnterNotifiedByCycle[resetCycleKey] &&
        !activeCheckIn &&
        !strikeActive
      ) {
        criticalEnterNotifiedByCycle[resetCycleKey] = true;
        renderBubbleByCategory('criticalEnter', { pool, pace, activeBar: effectiveBar, tone: 'critical' });
      }
    }

    // 消耗预测气泡（若当前已有气泡打开，排队等待上一个气泡自然或手动结束后再弹出）
    const pendingForecast = state && state.pendingBurnForecast ? state.pendingBurnForecast : null;
    if (queuedBurnForecast) {
      if (
        cfg.burnForecastEnabled === false ||
        strikeActive ||
        Boolean(errKey) ||
        !pool ||
        queuedBurnForecast.poolId !== activePoolId ||
        (pendingForecast && pendingForecast.id !== queuedBurnForecast.id) ||
        !pendingForecast
      ) {
        const staleId = queuedBurnForecast.id;
        queuedBurnForecast = null;
        if (staleId && !ackedBurnForecastIds.has(staleId)) {
          ackBurnForecast(staleId);
        }
      } else if (!activeCheckIn && !activeBubble.open) {
        flushQueuedBurnForecast();
      }
    }
    if (pendingForecast && pendingForecast.id && !ackedBurnForecastIds.has(pendingForecast.id)) {
      if (
        cfg.burnForecastEnabled === false ||
        strikeActive ||
        Boolean(errKey) ||
        !pool ||
        pendingForecast.poolId !== activePoolId
      ) {
        ackBurnForecast(pendingForecast.id);
      } else if (!activeCheckIn && !activeBubble.open) {
        presentBurnForecast(pendingForecast, { pool, pace, activeBar: effectiveBar });
      } else {
        queuedBurnForecast = pendingForecast;
      }
    }

    if (settingsPanel) {
      settingsPanel.sync(state, { theme: lastTheme });
    }

    // 更新宠物位置与动画帧
    const hidePet = isPetHidden() && !activeCheckIn;
    petHitEl.hidden = hidePet;
    if (hidePet) {
      updatePctLabelVisibility({ barData: activeBarData, petX: NaN, petSize: 0 });
      return;
    }
    petHitEl.setAttribute('data-checkin', activeCheckIn ? '1' : '0');
    petHitEl.setAttribute('data-dragging', dragState ? '1' : '0');

    let petX;
    let petY;
    let activeStretchScale = 1;
    let activeStretchScaleX = 1;
    const vertFrame = stepPetVerticalAnim(nowMs);
    const reboundFrame = stepStretchReboundAnim(nowMs);
    if (dragState) {
      petX = pctToStageX(dragState.currentPct);
      petY = expanded ? EXPANDED_PET_Y : COMPACT_PET_Y;
    } else if (stretchState && stretchState.active) {
      const pos = getPetTargetPosition({ pace, activeBar: effectiveBar, checkInEvent: activeCheckIn });
      petX = pos.x;
      petY = vertFrame ? vertFrame.y : pos.y;
      const petSize = Math.max(16, getPetSizePx());
      const maxBasePullPx = petSize * (STRETCH_MAX_SCALE - 1);
      const maxBaseHeightPx = petSize * STRETCH_MAX_SCALE;
      const maxTotalScale = STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE;
      let nextScale;
      let nextScaleX = 1;

      if (stretchState.overMax && Number.isFinite(stretchState.lockedHeadTopY)) {
        // 超拉状态下，弹跳期间头顶位置锁定在 lockedHeadTopY 不变；仅随光标新移动继续拉长
        const cursorDeltaUp = Number(stretchState.pendingCursorDeltaUp) || 0;
        stretchState.pendingCursorDeltaUp = 0;

        if (cursorDeltaUp !== 0) {
          const curHeight = Math.max(petSize, petY - stretchState.lockedHeadTopY);
          if (cursorDeltaUp > 0) {
            if (curHeight < maxBaseHeightPx) {
              const roomToMax = maxBaseHeightPx - curHeight;
              if (cursorDeltaUp <= roomToMax) {
                const newHeight = curHeight + cursorDeltaUp;
                stretchState.lockedHeadTopY = petY - newHeight;
                stretchState.overPullPx = 0;
              } else {
                const extraOver = cursorDeltaUp - roomToMax;
                stretchState.overPullPx = Math.max(0, (stretchState.overPullPx || 0) + extraOver);
                const tension = 1 - Math.exp(-stretchState.overPullPx / (petSize * 2.2));
                const newScale = STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE * tension;
                stretchState.lockedHeadTopY = petY - petSize * newScale;
              }
            } else {
              stretchState.overPullPx = Math.max(0, (stretchState.overPullPx || 0) + cursorDeltaUp);
              const tension = 1 - Math.exp(-stretchState.overPullPx / (petSize * 2.2));
              const newScale = STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE * tension;
              stretchState.lockedHeadTopY = petY - petSize * newScale;
            }
          } else {
            // 向下回拖：先释放超拉量，再平滑退回正常拉伸区
            const releasePx = -cursorDeltaUp;
            if ((stretchState.overPullPx || 0) > releasePx) {
              stretchState.overPullPx -= releasePx;
              const tension = 1 - Math.exp(-stretchState.overPullPx / (petSize * 2.2));
              const newScale = STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE * tension;
              stretchState.lockedHeadTopY = petY - petSize * newScale;
            } else {
              const remainDown = releasePx - (stretchState.overPullPx || 0);
              stretchState.overPullPx = 0;
              stretchState.overMax = false;
              const curHeight = Math.max(petSize, Math.min(maxBaseHeightPx, petY - stretchState.lockedHeadTopY));
              const newPull = Math.max(0, curHeight - petSize - remainDown);
              stretchState.startPetY = petY;
              stretchState.startY = stretchState.lastClientY + newPull;
              stretchState.lockedHeadTopY = null;
            }
          }
        }

        if (stretchState.overMax && Number.isFinite(stretchState.lockedHeadTopY)) {
          const desiredHeight = Math.max(petSize, petY - stretchState.lockedHeadTopY);
          nextScale = Math.min(maxTotalScale, Math.max(1, desiredHeight / petSize));
          if (nextScale > STRETCH_MAX_SCALE) {
            const overRatio = Math.max(0, Math.min(1, (nextScale - STRETCH_MAX_SCALE) / STRETCH_OVERPULL_EXTRA_SCALE));
            nextScaleX = 1 - STRETCH_OVERPULL_MAX_SQUEEZE_X * overRatio;
          } else {
            nextScaleX = 1;
          }
          stretchState.pullPx = Math.max(0, desiredHeight - petSize);
        }
      }

      if (!stretchState.overMax) {
        const petShiftY = petY - stretchState.startPetY;
        const effectivePullUpPx = Math.max(0, (stretchState.startY - stretchState.lastClientY) + petShiftY);
        if (effectivePullUpPx <= maxBasePullPx) {
          nextScale = Math.max(1, 1 + effectivePullUpPx / petSize);
          nextScaleX = 1;
        } else {
          stretchState.overMax = true;
          const overPx = effectivePullUpPx - maxBasePullPx;
          stretchState.overPullPx = overPx;
          const tension = 1 - Math.exp(-overPx / (petSize * 2.2));
          nextScale = STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE * tension;
          nextScaleX = 1 - STRETCH_OVERPULL_MAX_SQUEEZE_X * tension;
          stretchState.lockedHeadTopY = petY - petSize * nextScale;
        }
        stretchState.pullPx = effectivePullUpPx;
      }

      stretchState.lastPetY = petY;
      stretchState.scale = nextScale;
      stretchState.scaleX = nextScaleX;
      activeStretchScale = nextScale;
      activeStretchScaleX = nextScaleX;
      if (!stretchState.bubbleTriggered && nextScale >= STRETCH_BUBBLE_TRIGGER_SCALE) {
        stretchState.bubbleTriggered = true;
        triggerStretchEasterEggBubble(nowMs);
      }
    } else if (slingshotState && slingshotState.active) {
      const pos = getPetTargetPosition({ pace, activeBar: effectiveBar, checkInEvent: activeCheckIn });
      petX = pos.x;
      const charge = slingshotState.charge || 0;
      const visualSinkPx = getPetSizePx() * SLINGSHOT_PULL_RATIO * 0.45 * charge;
      petY = petGroundedY + visualSinkPx;
      petCanvasEl.style.transform = `scale(${(1 + 0.24 * charge).toFixed(3)}, ${(1 - 0.34 * charge).toFixed(3)})`;
    } else if (transitionAnim && transitionAnim.active) {
      const elapsed = nowMs - transitionAnim.startMs;
      const t = Math.min(1, Math.max(0, elapsed / transitionAnim.durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      petX = transitionAnim.fromX + (transitionAnim.toX - transitionAnim.fromX) * eased;
      petY = vertFrame ? vertFrame.y : transitionAnim.fromY + (transitionAnim.toY - transitionAnim.fromY) * eased;
      if (t >= 1) {
        const doneCb = transitionAnim.onComplete;
        transitionAnim = null;
        if (typeof doneCb === 'function') doneCb();
      }
    } else {
      const pos = getPetTargetPosition({ pace, activeBar: effectiveBar, checkInEvent: activeCheckIn });
      petX = pos.x;
      petY = vertFrame ? vertFrame.y : pos.y;
      if (!activeCheckIn && Number.isFinite(pos.petPct)) {
        lastNormalPetPct = pos.petPct;
      }
    }

    if (!(slingshotState && slingshotState.active)) {
      if (reboundFrame && !(stretchState && stretchState.active)) {
        activeStretchScale = Math.min(
          STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE,
          Math.max(1, reboundFrame.stretchScale)
        );
      }
      const isStretchingNow = Boolean(stretchState && stretchState.active);
      const sx =
        (isStretchingNow ? 1 : vertFrame ? vertFrame.scaleX : 1) *
        (reboundFrame ? reboundFrame.scaleX : 1) *
        activeStretchScaleX;
      const sy = (isStretchingNow ? 1 : vertFrame ? vertFrame.scaleY : 1) * (reboundFrame ? reboundFrame.scaleY : 1);
      if (Math.abs(sx - 1) < 1e-3 && Math.abs(sy - 1) < 1e-3) {
        petCanvasEl.style.transform = '';
      } else {
        petCanvasEl.style.transform = `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      }
      currentStretchScaleX = sx;
    } else {
      currentStretchScaleX = 1;
    }
    currentStretchScale = activeStretchScale;

    petHitEl.style.left = `${Math.round(petX)}px`;
    petHitEl.style.top = `${Math.round(petY)}px`;

    const petSize = getPetSizePx();
    updatePctLabelVisibility({ barData: activeBarData, petX, petSize });
    updatePetOverlapState({
      petX,
      petSize,
      barType: effectiveBar,
      isOvertimeBadge,
      isStatusVisible,
      nowMs,
      pool,
      pace,
      suppressBubble: Boolean(activeCheckIn || strikeActive),
    });

    // 靠左时气泡向右展开，其余情况向左展开；两端均锚定 30px 使尾巴尖角精准对准猫猫中心
    if (petX < 180) {
      bubbleEl.setAttribute('data-align', 'left');
    } else {
      bubbleEl.setAttribute('data-align', 'center');
    }

    const unactivated = Boolean(pace && pace.fiveHour && !pace.fiveHour.activated);
    const { petState, facing } = resolvePetStateAndFacing({
      pace,
      activeBar: effectiveBar,
      checkInActive: Boolean(activeCheckIn),
      isDragging: Boolean(dragState),
      unactivated,
    });
    petHitEl.setAttribute('data-pet-state', petState);
    drawPetCanvas(petState, facing, unactivated, activeStretchScale);
  }

  function runAutoCheckInSequence(evt, pool, pace) {
    setExpanded(true);
    const barType = evt.barType === 'weekly' ? 'weekly' : '5h';
    selectedBar = barType;
    const bar = pace ? (barType === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const targetPct = bar && bar.geometry ? bar.geometry.checkInTargetPct : 100;
    const fromX = parseFloat(petHitEl.style.left) || pctToStageX(50);
    const toY = getTrackMetrics().petY;
    const toFullX = pctToStageX(targetPct);

    renderBubbleByCategory(barType === 'weekly' ? 'weeklyResetPrompt' : 'fiveHourResetPrompt', {
      pool,
      pace,
      activeBar: barType,
      tone: 'checkin',
    });

    startTransitionRun({
      fromX,
      fromY: toY,
      toX: toFullX,
      toY,
      onComplete: () => {
        renderBubbleByCategory(barType === 'weekly' ? 'weeklyResetAction' : 'fiveHourResetAction', {
          pool,
          pace,
          activeBar: barType,
          tone: 'checkin',
        });
        const finalPos = getPetTargetPosition({ pace, activeBar: barType, checkInEvent: null });
        setTimeout(() => {
          if (destroyed) return;
          startTransitionRun({
            fromX: toFullX,
            fromY: toY,
            toX: finalPos.x,
            toY: finalPos.y,
            onComplete: () => {
              scheduleAutoHide();
            },
          });
        }, 220);
      },
    });
  }

  function triggerShake() {
    clearTimeout(shakeTimer);
    petHitEl.setAttribute('data-shake', '0');
    try {
      void petHitEl.offsetWidth;
    } catch {}
    petHitEl.setAttribute('data-shake', '1');
    shakeTimer = setTimeout(() => {
      petHitEl.setAttribute('data-shake', '0');
    }, 240);
  }

  function handleStrikePetClick() {
    const nowMs = Date.now();
    const cfg = getConfig();
    const overtimeState = getActiveOvertimeState();
    const { pool, pace } = computeCurrentPace(nowMs);

    if (Engine && typeof Engine.registerStrikeClick === 'function') {
      const currentVirtualWeekByPool = {};
      if (pace && pace.weekly && Number.isFinite(pace.weekly.resetMs) && pace.weekly.resetMs > 0) {
        currentVirtualWeekByPool[getActivePoolId()] = {
          weekResetMs: pace.weekly.resetMs,
          virtualPct: pace.weekly.virtualPct,
        };
      }
      const res = Engine.registerStrikeClick({
        overtimeState,
        nowMs,
        sleepConfig: cfg.sleep,
        exemptMode: cfg.overtimeExemptMode || 'from_activation',
        currentVirtualWeekByPool,
      });
      if (res.intercepted) {
        localOvertimeOverride = res.state;
        sendBridge('strike_click', { ts: nowMs });
        if (res.unlocked) {
          transitionAnim = null;
          playSfx('bubbleEnd');
          renderBubbleByCategory('overtimeUnlocked', {
            pool,
            pace,
            activeBar: selectedBar,
            tone: 'overtime',
            interruptClickBubble: true,
          });
        } else {
          triggerShake();
          const localizedLines =
            I18n && typeof I18n.getBubbleLines === 'function'
              ? I18n.getBubbleLines(getLocale(), cfg.bubble && cfg.bubble.lines)
              : null;
          const lines =
            (cfg.bubble && cfg.bubble.lines && Array.isArray(cfg.bubble.lines.strikeClicks) && cfg.bubble.lines.strikeClicks.length > 0
              ? cfg.bubble.lines.strikeClicks
              : localizedLines && localizedLines.strikeClicks) || ['诶？', '不睡了吗？', '要工作吗？'];
          const line = lines[Math.min(lines.length - 1, Math.max(0, res.promptIndex))] || lines[0] || '诶？';
          showBubble(line, { tone: 'strike', interruptClickBubble: true });
        }
        updateView(nowMs);
        return true;
      }
    }
    sendBridge('strike_click', { ts: nowMs });
    return false;
  }

  function switchBar(targetBar) {
    const nextBar = targetBar === 'weekly' ? 'weekly' : '5h';
    const currentPace = computeCurrentPace().pace;
    const prevX =
      parseFloat(petHitEl.style.left) ||
      getPetTargetPosition({
        pace: currentPace,
        activeBar: selectedBar,
      }).x;
    const prevY = Number.isFinite(parseFloat(petHitEl.style.top))
      ? parseFloat(petHitEl.style.top)
      : getTrackMetrics().petY;

    selectedBar = nextBar;
    playSfx('trackSwitch');

    const { pool, pace } = computeCurrentPace();
    const hidePet = isPetHidden() && getActiveCheckInQueue().length === 0;
    if (hidePet) {
      transitionAnim = null;
      if (expanded) scheduleAutoHide();
    } else {
      const nextPos = getPetTargetPosition({ pace, activeBar: nextBar });
      startTransitionRun({
        fromX: prevX,
        fromY: prevY,
        toX: nextPos.x,
        toY: nextPos.y,
        onComplete: () => {
          if (expanded) scheduleAutoHide();
        },
      });

      renderBubbleByCategory(nextBar === '5h' ? 'switchTo5h' : 'switchToWeekly', {
        pool,
        pace,
        activeBar: nextBar,
        isInteractive: true,
        interruptClickBubble: true,
      });
    }
    sendBridge('bar_switched', { barType: nextBar });
    updateView();
  }

  function handleSinglePetClick() {
    if (isInFeatureTipsSession()) return;
    const stage = activeBubble.open ? petClickBubbleStage : 0;

    // 第 4 次点击：播放消失动画并归零计数（音效已在按下瞬间播放 bubbleEnd）
    if (stage >= 3) {
      hideBubble();
      return;
    }

    const nowMs = Date.now();
    const { pool, pace } = computeCurrentPace(nowMs);
    const activeBarData = pace ? (selectedBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const activeStatus = activeBarData && activeBarData.status ? activeBarData.status : null;
    const isFiveHourUnactivated = Boolean(pool && pool.fiveHour && pool.fiveHour.unactivated);
    const isNoResetTime = Boolean(
      pace && activeStatus && !activeStatus.activated && (selectedBar === 'weekly' || !isFiveHourUnactivated)
    );
    const hasDaemonError = Boolean(state && state.lastError);
    const cat = BubbleEngine
      ? BubbleEngine.selectClickBubbleCategory({
          pace,
          activeBar: selectedBar,
          isNoResetTime,
          hasDaemonError,
        })
      : 'onPace';
    const isCriticalTone =
      cat === 'critical' || cat === 'exhausted' || cat === 'weeklyCapHit' || cat === 'daemonError';
    const tone = isCriticalTone ? 'critical' : pace && pace.overtimeActive ? 'overtime' : 'normal';

    if (stage === 0) {
      // 第 1 次点击：提示当前剩余额度
      petClickBubbleStage = 1;
      const quotaCat = selectedBar === 'weekly' ? 'clickQuotaWeekly' : 'clickQuota5h';
      renderBubbleByCategory(quotaCat, {
        pool,
        pace,
        activeBar: selectedBar,
        tone,
        fromPetClick: true,
      });
      return;
    }

    if (stage === 1) {
      // 第 2 次点击：显示常规点击交互台词
      petClickBubbleStage = 2;
      renderBubbleByCategory(cat, {
        pool,
        pace,
        activeBar: selectedBar,
        tone,
        fromPetClick: true,
      });
      return;
    }

    // 第 3 次点击：播放随机表情气泡
    petClickBubbleStage = 3;
    renderBubbleByCategory('clickEmote', {
      pool,
      pace,
      activeBar: selectedBar,
      tone: 'normal',
      fromPetClick: true,
    });
  }

  function cancelLongPress({ keepSuppress = false } = {}) {
    clearTimeout(longPressVisualTimer);
    clearTimeout(longPressTimer);
    longPressVisualTimer = 0;
    longPressTimer = 0;
    stopSfxLoop('longPressCharge');
    petHitEl.setAttribute('data-longpress', '0');
    if (longPressState && longPressState.triggered && keepSuppress) {
      suppressClickUntilMs = Date.now() + 300;
    }
    longPressState = null;
  }

  function cancelSlingshot() {
    if (!slingshotState) return;
    const wasActive = slingshotState.active;
    slingshotState = null;
    if (wasActive) {
      petHitEl.setAttribute('data-jumping', '0');
      petHitEl.setAttribute('data-slingshot', '0');
      petCanvasEl.style.transform = '';
      updateView();
    }
  }

  function cancelStretch() {
    if (!stretchState) return;
    const wasActive = stretchState.active;
    stretchState = null;
    if (wasActive) {
      currentStretchScale = 1;
      petHitEl.setAttribute('data-stretching', '0');
      petCanvasEl.style.transform = '';
      updateView();
      syncHoverAndScheduleAutoHide();
    }
  }

  function triggerStretchEasterEggBubble(nowMs = Date.now()) {
    if (isInFeatureTipsSession()) return false;
    if (nowMs - lastStretchBubbleAtMs < STRETCH_BUBBLE_COOLDOWN_MS) return false;
    lastStretchBubbleAtMs = nowMs;
    const { pool, pace } = computeCurrentPace();
    renderBubbleByCategory('stretchEasterEgg', {
      pool,
      pace,
      activeBar: selectedBar,
      tone: 'normal',
      isEasterEgg: true,
    });
    return true;
  }

  function startStretchRebound(fromScale, fromScaleX = 1) {
    const safeScale = Math.min(
      STRETCH_MAX_SCALE + STRETCH_OVERPULL_EXTRA_SCALE,
      Math.max(1, Number(fromScale) || 1)
    );
    const fromSqueezeX = Math.max(0, Math.min(STRETCH_OVERPULL_MAX_SQUEEZE_X, 1 - (Number(fromScaleX) || 1)));
    stretchState = null;
    suppressClickUntilMs = Date.now() + 300;
    clearTimeout(clickDebounceTimer);
    clickDebounceTimer = 0;

    if (prefersReducedMotion() || safeScale <= 1.02) {
      clearStretchReboundAnim();
      petCanvasEl.style.transform = '';
      updateView();
      syncHoverAndScheduleAutoHide();
      return;
    }

    stretchReboundAnim = {
      startMs: Date.now(),
      fromScale: safeScale,
      fromSqueezeX,
      durationMs: STRETCH_REBOUND_MS,
    };
    playSfx('stretchRelease');
    petHitEl.setAttribute('data-stretching', '1');
    ensureAnimLoop();
    updateView();
  }

  function getSlingshotMaxPullPx() {
    try {
      if (hostAnchorEl && typeof hostAnchorEl.getBoundingClientRect === 'function') {
        const rect = hostAnchorEl.getBoundingClientRect();
        if (rect && Number.isFinite(rect.height) && rect.height > 20) {
          return Math.round(rect.height);
        }
      }
    } catch {}
    return Math.max(48, Math.round(getPetSizePx() * 2.5));
  }

  function buildSlingshotBounces(launchHeightPx, petSize) {
    const ratio = petSize > 0 ? launchHeightPx / petSize : 0;
    if (ratio <= 2) return [];
    const bounceCount = ratio > 11 ? 3 : ratio > 6 ? 2 : 1;
    const firstFactor = bounceCount === 3 ? 0.2 : bounceCount === 2 ? 0.22 : 0.24;
    let h = Math.max(petSize * 0.48, Math.min(petSize * 3.1, launchHeightPx * firstFactor));
    const bounces = [];
    for (let i = 0; i < bounceCount; i++) {
      const hRatio = Math.max(0.25, h / petSize);
      const intensity = Math.min(1, hRatio / 2.5);
      bounces.push({
        heightPx: h,
        squashMs: Math.round(28 + 14 * intensity),
        riseMs: Math.round(62 + 62 * Math.sqrt(hRatio)),
        fallMs: Math.round(58 + 58 * Math.sqrt(hRatio)),
        squashAmp: 0.05 + 0.06 * intensity,
      });
      h *= 0.36;
    }
    return bounces;
  }

  function launchSlingshot(charge, fromY) {
    const safeCharge = Math.min(1, Math.max(0.08, Number(charge) || 0.2));
    const petSize = getPetSizePx();
    const launchHeightPx = petSize * (0.9 + (SLINGSHOT_MAX_LAUNCH_RATIO - 0.9) * safeCharge);
    const targetY = expanded ? EXPANDED_PET_Y : COMPACT_PET_Y;
    const sqrtCharge = Math.sqrt(safeCharge);
    const bounces = buildSlingshotBounces(launchHeightPx, petSize);

    slingshotState = null;
    suppressClickUntilMs = Date.now() + 300;
    clearTimeout(clickDebounceTimer);
    clickDebounceTimer = 0;

    clearPetVerticalMotion();
    petVerticalAnim = {
      type: 'slingshot',
      startMs: Date.now(),
      fromY: Number.isFinite(fromY) ? fromY : targetY,
      peakY: targetY - launchHeightPx,
      toY: targetY,
      riseMs: Math.round(240 + 420 * sqrtCharge),
      fallMs: Math.round(220 + 400 * sqrtCharge),
      bounces,
      settleMs: 110,
      petSize,
    };
    petHitEl.setAttribute('data-jumping', '1');
    petHitEl.setAttribute('data-slingshot', '1');
    playSfx('slingshotLaunch', { charge: safeCharge });
    const { pool, pace } = computeCurrentPace();
    renderBubbleByCategory('slingshotLaunch', {
      pool,
      pace,
      activeBar: selectedBar,
      tone: 'normal',
      isInteractive: true,
      interruptClickBubble: true,
    });
    ensureAnimLoop();
    updateView();
  }

  function triggerLongPressRefresh() {
    if (!longPressState || destroyed) return;
    longPressState.triggered = true;
    suppressClickUntilMs = Date.now() + 300;
    clearTimeout(clickDebounceTimer);
    clickDebounceTimer = 0;
    clearTimeout(longPressVisualTimer);
    longPressVisualTimer = 0;
    longPressTimer = 0;
    stopSfxLoop('longPressCharge');
    petHitEl.setAttribute('data-longpress', '0');

    const cd = state && state.cooldown;
    if (cd && cd.inCooldown && cd.remainingMs > 0) {
      triggerShake();
      const sec = Math.ceil(cd.remainingMs / 1000);
      showBubble(tr('client.bubble.refreshCooldown', { sec }, `刷新冷却中，${sec}s 后再试喔~`), {
        tone: 'normal',
        autoCloseSec: 3,
        isInteractive: true,
        interruptClickBubble: true,
      });
      return;
    }

    playSfx('longPressTrigger');
    requestRefresh(true);
    triggerShake();
    showBubble(tr('client.bubble.refreshing', null, '正在刷新额度~'), {
      tone: 'normal',
      autoCloseSec: 2.5,
      isInteractive: true,
      interruptClickBubble: true,
    });
  }

  // 展开态最小外接长方形保持区域判定（包含桌宠、进度条与标题）
  function isPointInExpandedBounds(clientX, clientY) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
    const targets = [trackEl, detailHeaderEl, petHitEl, tickEl];
    if (activeBubble.open) targets.push(bubbleEl);
    let minL = Infinity;
    let minT = Infinity;
    let maxR = -Infinity;
    let maxB = -Infinity;
    let validCount = 0;

    for (let i = 0; i < targets.length; i++) {
      try {
        const r = targets[i].getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) {
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
          validCount += 1;
        }
      } catch {}
    }
    if (validCount === 0) return false;
    return (
      clientX >= minL - EXPANDED_BOUNDS_PAD_PX &&
      clientX <= maxR + EXPANDED_BOUNDS_PAD_PX &&
      clientY >= minT - EXPANDED_BOUNDS_PAD_PX &&
      clientY <= maxB + EXPANDED_BOUNDS_PAD_PX
    );
  }

  function isPointInTimeExpandedBounds(clientX, clientY) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
    const targets = [timeTrackEl, timeDetailHeaderEl];
    let minL = Infinity;
    let minT = Infinity;
    let maxR = -Infinity;
    let maxB = -Infinity;
    let validCount = 0;

    for (let i = 0; i < targets.length; i++) {
      try {
        const r = targets[i].getBoundingClientRect();
        if (r && (r.width > 0 || r.height > 0)) {
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
          validCount += 1;
        }
      } catch {}
    }
    if (validCount === 0) return false;
    return (
      clientX >= minL - EXPANDED_BOUNDS_PAD_PX &&
      clientX <= maxR + EXPANDED_BOUNDS_PAD_PX &&
      clientY >= minT - EXPANDED_BOUNDS_PAD_PX &&
      clientY <= maxB + EXPANDED_BOUNDS_PAD_PX
    );
  }

  function onDocumentPointerMove(evt) {
    if (destroyed || !evt) return;
    if (hostPointerTracking) {
      if (typeof evt.buttons === 'number' && evt.buttons === 0) {
        stopHostPointerTracking();
      } else {
        scheduleGeometrySync();
      }
    }
    if (slingshotState || stretchState) {
      handleVerticalPetDragMove(evt);
    }
    const x = Number(evt.clientX);
    const y = Number(evt.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    lastPointerClientX = x;
    lastPointerClientY = y;
    if (expanded) {
      const inside = isPointInExpandedBounds(x, y);
      if (inside) {
        hoverInside = true;
        clearTimeout(autoHideTimer);
        autoHideTimer = 0;
      } else if (hoverInside) {
        hoverInside = false;
        scheduleAutoHide();
      }
    }
    if (timeExpanded) {
      const insideTime = isPointInTimeExpandedBounds(x, y);
      if (insideTime) {
        timeHoverInside = true;
        clearTimeout(timeAutoHideTimer);
        timeAutoHideTimer = 0;
      } else if (timeHoverInside) {
        timeHoverInside = false;
        scheduleTimeAutoHide();
      }
    }
  }

  function onDocumentPointerLeave() {
    if (destroyed) return;
    if (expanded && hoverInside) {
      hoverInside = false;
      scheduleAutoHide();
    }
    if (timeExpanded && timeHoverInside) {
      timeHoverInside = false;
      scheduleTimeAutoHide();
    }
  }

  // 事件绑定：热区悬停展开（点击可中断）与自动隐藏
  function onEnterHotspot() {
    hoverInside = true;
    clearTimeout(autoHideTimer);
    autoHideTimer = 0;
    if (expanded || hoverCancelledUntilLeave) return;
    const delayMs = Math.max(0, Number(getConfig().hoverExpandSec ?? 1) * 1000);
    clearTimeout(hoverExpandTimer);
    hoverExpandTimer = setTimeout(() => {
      hoverExpandTimer = 0;
      if (hoverInside && !hoverCancelledUntilLeave) setExpanded(true);
    }, delayMs);
  }

  function onLeaveHotspot(evt) {
    hoverCancelledUntilLeave = false;
    clearTimeout(hoverExpandTimer);
    hoverExpandTimer = 0;
    releasePetPressed({ immediate: true });
    cancelLongPress({ keepSuppress: true });
    if (expanded && evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      if (isPointInExpandedBounds(Number(evt.clientX), Number(evt.clientY))) {
        hoverInside = true;
        return;
      }
    }
    hoverInside = false;
    scheduleAutoHide();
  }

  function onEnterTimeHotspot() {
    timeHoverInside = true;
    clearTimeout(timeAutoHideTimer);
    timeAutoHideTimer = 0;
    if (timeExpanded) return;
    const delayMs = Math.max(0, Number(getConfig().hoverExpandSec ?? 1) * 1000);
    clearTimeout(timeHoverExpandTimer);
    timeHoverExpandTimer = setTimeout(() => {
      timeHoverExpandTimer = 0;
      if (timeHoverInside) setTimeExpanded(true);
    }, delayMs);
  }

  function onLeaveTimeHotspot(evt) {
    clearTimeout(timeHoverExpandTimer);
    timeHoverExpandTimer = 0;
    if (timeExpanded && evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      if (isPointInTimeExpandedBounds(Number(evt.clientX), Number(evt.clientY))) {
        timeHoverInside = true;
        return;
      }
    }
    timeHoverInside = false;
    scheduleTimeAutoHide();
  }

  timeTrackEl.addEventListener('pointerenter', onEnterTimeHotspot);
  timeTrackEl.addEventListener('pointerleave', onLeaveTimeHotspot);
  timePanelEl.addEventListener('pointerenter', () => {
    timeHoverInside = true;
    clearTimeout(timeAutoHideTimer);
    timeAutoHideTimer = 0;
  });
  timePanelEl.addEventListener('pointerleave', onLeaveTimeHotspot);
  timePanelEl.addEventListener('pointerdown', onRightPointerDownSfx);
  timePanelEl.addEventListener('contextmenu', handleFeatureTipsContextMenu);
  timePanelEl.addEventListener('click', (evt) => {
    if (featureTipsState.active) {
      evt && evt.stopPropagation?.();
      if (!isFeatureTipsLastStep()) playSfx('click');
      advanceFeatureTips();
    }
  });
  timePanelEl.addEventListener('dblclick', (evt) => {
    evt && evt.preventDefault?.();
    evt && evt.stopPropagation?.();
    if (featureTipsState.active) return;
    const cfg = getConfig();
    const syncWithQuota = Boolean(cfg.timeBar && cfg.timeBar.syncWithQuotaBar === true);
    if (syncWithQuota) {
      switchBar(selectedBar === '5h' ? 'weekly' : '5h');
    } else {
      selectedTimeBar = selectedTimeBar === '5h' ? 'weekly' : '5h';
      playSfx('trackSwitch');
      sendBridge('time_bar_switched', { barType: selectedTimeBar });
      updateView();
    }
  });

  function handleTrackDoubleClick(evt) {
    evt && evt.preventDefault?.();
    evt && evt.stopPropagation?.();
    if (featureTipsState.active) return;
    if (!expanded) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = 0;
      hoverCancelledUntilLeave = true;
    }
    if (getActiveCheckInQueue().length > 0) return;
    switchBar(selectedBar === '5h' ? 'weekly' : '5h');
  }

  petHitEl.addEventListener('pointerenter', onEnterHotspot);
  petHitEl.addEventListener('pointerleave', onLeaveHotspot);
  trackEl.addEventListener('pointerenter', onEnterHotspot);
  trackEl.addEventListener('pointerleave', onLeaveHotspot);
  trackEl.addEventListener('dblclick', handleTrackDoubleClick);
  tickEl.addEventListener('pointerenter', onEnterHotspot);
  tickEl.addEventListener('pointerleave', onLeaveHotspot);
  tickEl.addEventListener('pointerdown', (evt) => {
    if (evt && evt.button !== undefined && evt.button !== 0) return;
    if (!expanded) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = 0;
      hoverCancelledUntilLeave = true;
    }
  });
  tickEl.addEventListener('click', (evt) => {
    evt && evt.stopPropagation?.();
    if (!expanded) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = 0;
      hoverCancelledUntilLeave = true;
    }
    clearTimeout(pawClickResetTimer);
    pawClickCount += 1;
    pawClickResetTimer = setTimeout(() => {
      pawClickResetTimer = 0;
      pawClickCount = 0;
    }, PAW_MULTI_CLICK_WINDOW_MS);

    showPawPacePct();
    playSfx('pawClick');
    if (pawClickCount >= 2) {
      spawnPawConfetti(pawClickCount);
      playSfx('pawConfetti');
      const nowMs = Date.now();
      if (nowMs - lastPawConfettiBubbleAtMs >= PAW_CONFETTI_BUBBLE_COOLDOWN_MS) {
        lastPawConfettiBubbleAtMs = nowMs;
        const { pool, pace } = computeCurrentPace(nowMs);
        renderBubbleByCategory('pawConfetti', {
          pool,
          pace,
          activeBar: selectedBar,
          tone: 'normal',
          isInteractive: true,
          interruptClickBubble: true,
        });
      }
    }
  });
  panelEl.addEventListener('pointerenter', () => {
    hoverInside = true;
    clearTimeout(autoHideTimer);
  });
  panelEl.addEventListener('pointerleave', onLeaveHotspot);
  panelEl.addEventListener('pointerdown', onRightPointerDownSfx);
  panelEl.addEventListener('contextmenu', handleFeatureTipsContextMenu);
  panelEl.addEventListener('click', (evt) => {
    if (featureTipsState.active) {
      evt && evt.stopPropagation?.();
      if (!isFeatureTipsLastStep()) playSfx('click');
      advanceFeatureTips();
    }
  });
  panelEl.addEventListener('dblclick', handleTrackDoubleClick);
  bubbleEl.addEventListener('pointerdown', onRightPointerDownSfx);
  bubbleEl.addEventListener('pointerenter', () => {
    bubbleHovered = true;
    clearTimeout(bubbleTimer);
  });
  bubbleEl.addEventListener('pointerleave', () => {
    bubbleHovered = false;
    scheduleBubbleAutoClose();
  });
  bubbleEl.addEventListener('contextmenu', handleFeatureTipsContextMenu);
  bubbleEl.addEventListener('click', (e) => {
    e.stopPropagation?.();
    if (featureTipsState.active) {
      if (!isFeatureTipsLastStep()) playSfx('click');
      advanceFeatureTips();
      return;
    }
    const cfg = getConfig();
    const rawAutoClose =
      activeBubble.autoCloseSec !== undefined ? activeBubble.autoCloseSec : cfg.bubble && cfg.bubble.autoCloseSec;
    const autoCloseSec = rawAutoClose === undefined || rawAutoClose === null ? 5 : Number(rawAutoClose);
    if (activeBubble.open && autoCloseSec === 0) {
      playSfx('click');
      hideBubble();
    }
  });

  // 打卡拖拽、长按 1s 刷新与点击/双击手势路由
  let suppressClickUntilMs = 0;
  let petPressedAtMs = 0;
  let petPressReleaseTimer = 0;

  function setPetPressed() {
    clearTimeout(petPressReleaseTimer);
    petPressReleaseTimer = 0;
    petPressedAtMs = Date.now();
    petHitEl.setAttribute('data-pressed', '1');
  }

  function releasePetPressed({ immediate = false } = {}) {
    clearTimeout(petPressReleaseTimer);
    petPressReleaseTimer = 0;
    if (petHitEl.getAttribute('data-pressed') !== '1') return;
    if (immediate) {
      petHitEl.setAttribute('data-pressed', '0');
      return;
    }
    const elapsed = Date.now() - petPressedAtMs;
    const remainMs = PET_PRESS_MIN_VISUAL_MS - elapsed;
    if (remainMs <= 0) {
      petHitEl.setAttribute('data-pressed', '0');
      return;
    }
    petPressReleaseTimer = setTimeout(() => {
      petPressReleaseTimer = 0;
      if (!destroyed) petHitEl.setAttribute('data-pressed', '0');
    }, remainMs);
  }

  petHitEl.addEventListener('pointerdown', (evt) => {
    if (evt && evt.target && bubbleEl.contains && bubbleEl.contains(evt.target)) return;
    if (evt && evt.button === 2) {
      restoreWindowFocusOnInteraction();
      unlockSfx();
      playSfx(featureTipsState.active ? 'bubbleEnd' : 'click');
      setPetPressed();
      return;
    }
    if (evt && evt.button !== undefined && evt.button !== 0) return;

    // 点击/按下桌宠时中断未展开的悬停展开计时，不展开详情
    if (!expanded) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = 0;
      hoverCancelledUntilLeave = true;
    }

    const queue = getActiveCheckInQueue();
    const activeCheckIn = queue[0];
    if (activeCheckIn) {
      cancelLongPress();
      cancelSlingshot();
      cancelStretch();
      evt.preventDefault?.();
      const startX = Number(evt.clientX || 0);
      const initialPct = stageXToPct(parseFloat(petHitEl.style.left) || 0);
      dragState = {
        pointerId: evt.pointerId,
        startX,
        moved: false,
        currentPct: initialPct,
        event: activeCheckIn,
      };
      try {
        petHitEl.setPointerCapture && evt.pointerId !== undefined && petHitEl.setPointerCapture(evt.pointerId);
      } catch {}
      updateView();
      return;
    }

    // 非打卡态左键触发：点击压扁反馈；长按 1s 刷新；正常态向下拖拽 >= 8px 进入弹射蓄力，向上拖拽 >= 8px 进入提拉拉长彩蛋
    cancelLongPress();
    cancelSlingshot();
    cancelStretch();
    restoreWindowFocusOnInteraction();
    unlockSfx();
    if (isNormalFinalBubbleClick()) {
      playSfx('bubbleEnd');
    } else if (!willPetLeftClickEndBubble()) {
      playSfx('click');
    }
    setPetPressed();
    const startX = Number((evt && evt.clientX) || 0);
    const startY = Number((evt && evt.clientY) || 0);
    if (evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      lastPointerClientX = startX;
      lastPointerClientY = startY;
    }
    longPressState = {
      pointerId: evt && evt.pointerId,
      startX,
      startY,
      startMs: Date.now(),
      triggered: false,
    };
    if (isNormalSlingshotEligible()) {
      evt.preventDefault?.();
      slingshotState = {
        pointerId: evt && evt.pointerId,
        startX,
        startY,
        active: false,
        pullPx: 0,
        charge: 0,
      };
      const currentPetY = Number.isFinite(parseFloat(petHitEl.style.top))
        ? parseFloat(petHitEl.style.top)
        : petGroundedY;
      stretchState = {
        pointerId: evt && evt.pointerId,
        startX,
        startY,
        lastClientY: startY,
        startPetY: currentPetY,
        lastPetY: currentPetY,
        overMax: false,
        overPullPx: 0,
        lockedHeadTopY: null,
        pendingCursorDeltaUp: 0,
        active: false,
        pullPx: 0,
        scale: 1,
        scaleX: 1,
        bubbleTriggered: false,
      };
    }
    longPressVisualTimer = setTimeout(() => {
      if (
        longPressState &&
        !longPressState.triggered &&
        !dragState &&
        !(slingshotState && slingshotState.active) &&
        !(stretchState && stretchState.active)
      ) {
        petHitEl.setAttribute('data-longpress', '1');
        startSfxLoop('longPressCharge', { durationMs: LONG_PRESS_REFRESH_MS - LONG_PRESS_VISUAL_DELAY_MS });
      }
    }, LONG_PRESS_VISUAL_DELAY_MS);
    longPressTimer = setTimeout(() => {
      if ((slingshotState && slingshotState.active) || (stretchState && stretchState.active)) return;
      triggerLongPressRefresh();
    }, LONG_PRESS_REFRESH_MS);
  });

  function handleStretchPointerMove(evt) {
    if (!stretchState) return false;
    if (!isNormalSlingshotEligible()) {
      cancelStretch();
      return false;
    }
    const dx = Number((evt && evt.clientX) || 0) - stretchState.startX;
    const clientY = Number((evt && evt.clientY) || 0);
    if (evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      lastPointerClientX = Number(evt.clientX);
      lastPointerClientY = clientY;
    }
    const dy = clientY - stretchState.startY;
    const pullUpPx = Math.max(0, -dy);

    if (!stretchState.active) {
      if (pullUpPx >= STRETCH_DRAG_START_PX && pullUpPx >= Math.abs(dx) * 0.65) {
        cancelLongPress();
        cancelSlingshot();
        clearStretchReboundAnim();
        stretchState.active = true;
        stretchState.lastClientY = clientY;
        petHitEl.setAttribute('data-stretching', '1');
        playSfx('stretchPull');
        try {
          petHitEl.setPointerCapture &&
            stretchState.pointerId !== undefined &&
            petHitEl.setPointerCapture(stretchState.pointerId);
        } catch {}
      } else {
        return false;
      }
    }

    if (stretchState.overMax) {
      stretchState.pendingCursorDeltaUp = (stretchState.pendingCursorDeltaUp || 0) + (stretchState.lastClientY - clientY);
    }
    stretchState.lastClientY = clientY;
    updateView();
    return true;
  }

  function handleSlingshotPointerMove(evt) {
    if (!slingshotState) return false;
    if (!isNormalSlingshotEligible()) {
      cancelSlingshot();
      return false;
    }
    const dx = Number((evt && evt.clientX) || 0) - slingshotState.startX;
    const dy = Number((evt && evt.clientY) || 0) - slingshotState.startY;

    if (!slingshotState.active) {
      if (dy >= SLINGSHOT_DRAG_START_PX && dy > Math.abs(dx) * 1.2) {
        cancelLongPress();
        cancelStretch();
        clearStretchReboundAnim();
        slingshotState.active = true;
        clearPetVerticalMotion();
        petHitEl.setAttribute('data-jumping', '1');
        petHitEl.setAttribute('data-slingshot', '1');
        playSfx('slingshotPull');
        try {
          petHitEl.setPointerCapture &&
            slingshotState.pointerId !== undefined &&
            petHitEl.setPointerCapture(slingshotState.pointerId);
        } catch {}
      } else {
        return false;
      }
    }

    const maxPullPx = getSlingshotMaxPullPx();
    const clampedPull = Math.max(0, Math.min(maxPullPx, dy));
    slingshotState.pullPx = clampedPull;
    slingshotState.charge = maxPullPx > 0 ? clampedPull / maxPullPx : 0;
    updateView();
    return true;
  }

  function handleVerticalPetDragMove(evt) {
    if (stretchState && stretchState.active) {
      return handleStretchPointerMove(evt);
    }
    if (slingshotState && slingshotState.active) {
      return handleSlingshotPointerMove(evt);
    }
    if (stretchState && handleStretchPointerMove(evt)) {
      return true;
    }
    if (slingshotState && handleSlingshotPointerMove(evt)) {
      return true;
    }
    const refState = slingshotState || stretchState;
    if (refState) {
      const dx = Number((evt && evt.clientX) || 0) - refState.startX;
      const dy = Number((evt && evt.clientY) || 0) - refState.startY;
      if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_TOLERANCE_PX) {
        cancelLongPress();
      }
      if (Math.abs(dx) >= 16 && Math.abs(dx) > Math.abs(dy) * 1.8) {
        cancelSlingshot();
        cancelStretch();
      }
    }
    return false;
  }

  function finishStretch() {
    if (!stretchState) return false;
    const st = stretchState;
    if (!st.active) {
      stretchState = null;
      return false;
    }
    suppressClickUntilMs = Date.now() + 300;
    if (st.scale > 1.02) {
      startStretchRebound(st.scale, st.scaleX);
      return true;
    }
    cancelStretch();
    return true;
  }

  function finishSlingshot() {
    if (!slingshotState) return false;
    const st = slingshotState;
    if (!st.active) {
      slingshotState = null;
      return false;
    }
    suppressClickUntilMs = Date.now() + 300;
    if (st.pullPx >= SLINGSHOT_LAUNCH_MIN_PULL_PX) {
      const currentY = petGroundedY + getPetSizePx() * SLINGSHOT_PULL_RATIO * 0.45 * st.charge;
      launchSlingshot(st.charge, currentY);
      return true;
    }
    cancelSlingshot();
    return true;
  }

  petHitEl.addEventListener('pointermove', (evt) => {
    if (dragState) {
      const dx = Number(evt.clientX || 0) - dragState.startX;
      if (Math.abs(dx) > 3) dragState.moved = true;
      let stageLeft = 0;
      try {
        stageLeft = stageEl.getBoundingClientRect().left;
      } catch {}
      const relX = Number(evt.clientX || 0) - stageLeft;
      dragState.currentPct = stageXToPct(relX);
      updateView();
      return;
    }

    if (slingshotState || stretchState) {
      handleVerticalPetDragMove(evt);
      return;
    }

    if (longPressState && !longPressState.triggered) {
      const dx = Number((evt && evt.clientX) || 0) - longPressState.startX;
      const dy = Number((evt && evt.clientY) || 0) - longPressState.startY;
      if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_TOLERANCE_PX) {
        cancelLongPress();
      }
    }
  });

  function finishCheckInDrag() {
    if (!dragState) return;
    const finished = dragState;
    dragState = null;
    if (finished.moved) {
      suppressClickUntilMs = Date.now() + 300;
    }

    const { pool, pace } = computeCurrentPace();
    const bar = pace ? (selectedBar === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const targetPct =
      bar && bar.geometry
        ? bar.geometry.checkInTargetPct
        : getConfig().barDirection === 'right_aligned'
          ? 0
          : 100;
    const trackW = Math.max(100, getTrackMetrics().width);
    const tolerance = Math.max(5, (16 / trackW) * 100);
    const matched = Engine
      ? Engine.evaluateCheckInDrop({ currentPct: finished.currentPct, targetPct, tolerancePct: tolerance }).matched
      : Math.abs(finished.currentPct - targetPct) <= tolerance;

    if (matched) {
      const currentQueue = getActiveCheckInQueue();
      for (let i = 0; i < currentQueue.length; i++) {
        if (currentQueue[i] && currentQueue[i].id) {
          localRemovedCheckInIds.add(currentQueue[i].id);
        }
      }
      localRemovedCheckInIds.add(finished.event.id);
      const checkedPoolId = finished.event.poolId || (pool && pool.poolId) || getActivePoolId();
      if (checkedPoolId) {
        delete welcomePendingByPool[checkedPoolId];
        continueAfterCheckInByPool[checkedPoolId] = true;
      }
      checkInHoldPct = null;
      prevHadActiveCheckIn = false;
      sendBridge('checkin_completed', { eventId: finished.event.id, clearAll: true });
      playSfx('checkInDone');
      renderBubbleByCategory(
        finished.event.barType === 'weekly' ? 'weeklyResetAction' : 'fiveHourResetAction',
        { pool, pace, activeBar: finished.event.barType, tone: 'checkin', interruptClickBubble: true }
      );
      const fromX = pctToStageX(finished.currentPct);
      const fromY = getTrackMetrics().petY;
      const destPos = getPetTargetPosition({
        pace,
        activeBar: selectedBar,
        checkInEvent: null,
      });
      startTransitionRun({
        fromX,
        fromY,
        toX: destPos.x,
        toY: destPos.y,
        onComplete: () => scheduleAutoHide(),
      });
    } else if (finished.moved) {
      playSfx('checkInMiss');
      renderBubbleByCategory('checkInDropMiss', {
        pool,
        pace,
        activeBar: finished.event.barType,
        tone: 'checkin',
        interruptClickBubble: true,
      });
    }
    updateView();
  }

  petHitEl.addEventListener('pointerup', (evt) => {
    if (evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      lastPointerClientX = Number(evt.clientX);
      lastPointerClientY = Number(evt.clientY);
    }
    if (dragState) {
      releasePetPressed({ immediate: true });
      finishCheckInDrag();
      return;
    }
    if (stretchState) {
      const handledStretch = finishStretch();
      if (handledStretch) {
        releasePetPressed({ immediate: true });
        cancelSlingshot();
        cancelLongPress();
        return;
      }
    }
    if (slingshotState) {
      const handled = finishSlingshot();
      if (handled) {
        releasePetPressed({ immediate: true });
        cancelStretch();
        cancelLongPress();
        return;
      }
    }
    releasePetPressed();
    cancelLongPress({ keepSuppress: true });
  });

  petHitEl.addEventListener('pointercancel', () => {
    releasePetPressed({ immediate: true });
    if (stretchState) {
      finishStretch();
    }
    if (slingshotState) {
      finishSlingshot();
    }
    cancelLongPress({ keepSuppress: true });
    if (dragState) {
      dragState = null;
      updateView();
    }
  });

  petHitEl.addEventListener('contextmenu', handleFeatureTipsContextMenu);
  petHitEl.addEventListener('click', (evt) => {
    if (!expanded) {
      clearTimeout(hoverExpandTimer);
      hoverExpandTimer = 0;
      hoverCancelledUntilLeave = true;
    }
    if (suppressClickUntilMs > Date.now()) {
      suppressClickUntilMs = 0;
      return;
    }
    suppressClickUntilMs = 0;
    if (evt && evt.target && bubbleEl.contains && bubbleEl.contains(evt.target)) {
      return;
    }

    if (featureTipsState.active) {
      advanceFeatureTips();
      return;
    }

    const queue = getActiveCheckInQueue();
    if (queue.length > 0) {
      const { pool, pace } = computeCurrentPace();
      renderBubbleByCategory(
        queue[0].barType === 'weekly' ? 'weeklyResetPrompt' : 'fiveHourResetPrompt',
        { pool, pace, activeBar: queue[0].barType, tone: 'checkin', interruptClickBubble: true }
      );
      return;
    }

    const overtimeState = getActiveOvertimeState();
    if (overtimeState && overtimeState.strike && overtimeState.strike.active) {
      clearTimeout(clickDebounceTimer);
      clickDebounceTimer = 0;
      handleStrikePetClick();
      return;
    }

    if (clickDebounceTimer) {
      clearTimeout(clickDebounceTimer);
      clickDebounceTimer = 0;
      switchBar(selectedBar === '5h' ? 'weekly' : '5h');
      return;
    }

    clickDebounceTimer = setTimeout(() => {
      clickDebounceTimer = 0;
      handleSinglePetClick();
    }, 230);
  });

  function stepHostDragSync() {
    hostDragRafId = 0;
    if (destroyed || !hostPointerTracking) return;
    syncAnchorGeometry();
    if (typeof G.requestAnimationFrame === 'function') {
      hostDragRafId = G.requestAnimationFrame(stepHostDragSync);
    }
  }

  function startHostPointerTracking() {
    if (destroyed) return;
    hostPointerTracking = true;
    clearTimeout(postPointerSyncTimer);
    postPointerSyncTimer = 0;
    if (!hostDragRafId && typeof G.requestAnimationFrame === 'function') {
      hostDragRafId = G.requestAnimationFrame(stepHostDragSync);
    }
  }

  function stopHostPointerTracking() {
    const wasTracking = hostPointerTracking;
    hostPointerTracking = false;
    if (hostDragRafId) {
      try {
        if (typeof G.cancelAnimationFrame === 'function') G.cancelAnimationFrame(hostDragRafId);
        else clearTimeout(hostDragRafId);
      } catch {}
      hostDragRafId = 0;
    }
    if (wasTracking && !destroyed) {
      scheduleGeometrySync();
      clearTimeout(postPointerSyncTimer);
      postPointerSyncTimer = setTimeout(() => {
        postPointerSyncTimer = 0;
        if (!destroyed) syncAnchorGeometry();
      }, 140);
    }
  }

  function onDocumentPointerDown(evt) {
    restoreWindowFocusOnInteraction();
    unlockSfx();
    let insideSelf = false;
    try {
      const path = typeof evt.composedPath === 'function' ? evt.composedPath() : [];
      insideSelf = path.includes(rootEl);
    } catch {}
    if (!insideSelf) {
      startHostPointerTracking();
      if (activeBubble.open && !activeBubble.fromPetClick && !activeBubble.isFeatureTips) {
        hideBubble();
      }
    }
  }

  function onDocumentPointerUp(evt) {
    if (evt && Number.isFinite(Number(evt.clientX)) && Number.isFinite(Number(evt.clientY))) {
      lastPointerClientX = Number(evt.clientX);
      lastPointerClientY = Number(evt.clientY);
    }
    stopHostPointerTracking();
    if (stretchState) {
      finishStretch();
    }
    if (slingshotState) {
      finishSlingshot();
    }
    releasePetPressed();
  }

  function onVisibilityOrFocusChange() {
    if (document.hidden || !windowFocused) {
      stopAllSfxLoops();
    }
    paused = computePaused();
    stageEl.setAttribute('data-paused', paused ? '1' : '0');
    if (paused) {
      releasePetPressed({ immediate: true });
      cancelLongPress();
      cancelSlingshot();
      stopAnimationLoop();
    } else {
      updateView();
      ensureAnimLoop();
    }
  }

  function onWindowBlur() {
    windowFocused = false;
    releasePetPressed({ immediate: true });
    stopAllSfxLoops();
    stopHostPointerTracking();
    if (!activeBubble.fromPetClick && !activeBubble.isFeatureTips) {
      hideBubble();
    }
    onVisibilityOrFocusChange();
  }

  function onWindowFocus() {
    windowFocused = true;
    onVisibilityOrFocusChange();
  }

  function stopAnimationLoop() {
    if (animRafId) {
      try {
        if (typeof G.cancelAnimationFrame === 'function') G.cancelAnimationFrame(animRafId);
        else clearTimeout(animRafId);
      } catch {}
      animRafId = 0;
    }
    clearInterval(paceTickTimer);
    paceTickTimer = 0;
  }

  function stepAnimation(ts) {
    animRafId = 0;
    if (destroyed || paused) return;
    const now = typeof ts === 'number' && ts > 0 ? ts : Date.now();
    const hasHighFreqAnim = Boolean(
      (transitionAnim && transitionAnim.active) ||
        (pctTicker && pctTicker.active) ||
        Boolean(petVerticalAnim) ||
        Boolean(stretchReboundAnim) ||
        confettiParticles.length > 0
    );
    if (confettiParticles.length > 0) {
      stepConfettiParticles(Date.now());
    }
    if (now - lastFrameAtMs >= 160) {
      lastFrameAtMs = now;
      spriteFrameIdx = (spriteFrameIdx + 1) % 4;
      syncAnchorGeometry();
      updateView(Date.now());
    } else if (hasHighFreqAnim) {
      updateView(Date.now());
    }
    if (typeof G.requestAnimationFrame === 'function') {
      animRafId = G.requestAnimationFrame(stepAnimation);
    } else {
      animRafId = setTimeout(() => stepAnimation(Date.now()), 160);
    }
  }

  function ensureAnimLoop() {
    if (destroyed || paused) return;
    if (!paceTickTimer) {
      paceTickTimer = setInterval(() => {
        if (!paused && !destroyed) updateView();
      }, 1000);
    }
    if (!animRafId) {
      if (typeof G.requestAnimationFrame === 'function') {
        animRafId = G.requestAnimationFrame(stepAnimation);
      } else {
        animRafId = setTimeout(() => stepAnimation(Date.now()), 160);
      }
    }
  }

  function observeAnchorHierarchy(el) {
    if (!resizeObserver) return;
    if (observedAnchorEl === el && el) return;
    observedAnchorEl = el || null;
    try {
      resizeObserver.disconnect();
      if (document.body) {
        resizeObserver.observe(document.body);
      }
      let cur = el;
      let depth = 0;
      while (cur && cur !== document.body && cur !== document.documentElement && depth < 16) {
        resizeObserver.observe(cur);
        cur = cur.parentElement || cur.parentNode;
        depth += 1;
      }
    } catch {}
  }

  function isElementInsideNode(parent, child) {
    if (!parent || !child) return false;
    if (parent === child) return true;
    try {
      if (typeof parent.contains === 'function') {
        return parent.contains(child);
      }
    } catch {}
    let cur = child.parentElement || child.parentNode;
    let guard = 0;
    while (cur && guard < 40) {
      if (cur === parent) return true;
      cur = cur.parentElement || cur.parentNode;
      guard += 1;
    }
    return false;
  }

  function isAnchorVisibleAndUnoccluded(el, rect) {
    if (!el || !rect) return false;
    if (el.isConnected === false) return false;
    if (rect.width <= 40 || rect.height <= 20) return false;

    const vw = Number(G.innerWidth) || 0;
    const vh = Number(G.innerHeight) || 0;
    let visLeft = rect.left;
    let visRight = typeof rect.right === 'number' ? rect.right : rect.left + rect.width;
    let visTop = rect.top;
    let visBottom = typeof rect.bottom === 'number' ? rect.bottom : rect.top + rect.height;

    if (vw > 0 && vh > 0) {
      visLeft = Math.max(visLeft, 0);
      visRight = Math.min(visRight, vw);
      visTop = Math.max(visTop, 0);
      visBottom = Math.min(visBottom, vh);
      if (visRight - visLeft <= 40 || visBottom - visTop <= 20) {
        return false;
      }
    }

    const hasComputedStyle = typeof G.getComputedStyle === 'function';
    let cur = el;
    let depth = 0;
    while (cur && cur !== document.documentElement && depth < 40) {
      if (cur.hidden === true) return false;
      if (hasComputedStyle) {
        try {
          const cs = G.getComputedStyle(cur);
          if (cs) {
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') {
              return false;
            }
            const op = Number.parseFloat(cs.opacity);
            if (Number.isFinite(op) && op <= 0.01) {
              return false;
            }
            if (cur !== el && typeof cur.getBoundingClientRect === 'function') {
              const ovX = cs.overflowX || cs.overflow || '';
              const ovY = cs.overflowY || cs.overflow || '';
              const clipsX = ovX === 'hidden' || ovX === 'clip';
              const clipsY = ovY === 'hidden' || ovY === 'clip';
              if (clipsX || clipsY) {
                const cRect = cur.getBoundingClientRect();
                if (cRect && (cRect.width > 0 || cRect.height > 0 || clipsX || clipsY)) {
                  const cRight = typeof cRect.right === 'number' ? cRect.right : cRect.left + cRect.width;
                  const cBottom = typeof cRect.bottom === 'number' ? cRect.bottom : cRect.top + cRect.height;
                  if (clipsX) {
                    visLeft = Math.max(visLeft, cRect.left);
                    visRight = Math.min(visRight, cRight);
                  }
                  if (clipsY) {
                    visTop = Math.max(visTop, cRect.top);
                    visBottom = Math.min(visBottom, cBottom);
                  }
                  if (visRight - visLeft <= 40 || visBottom - visTop <= 20) {
                    return false;
                  }
                }
              }
            }
          }
        } catch {}
      }
      cur = cur.parentElement || cur.parentNode;
      depth += 1;
    }

    const canHitTest =
      vw > 0 &&
      vh > 0 &&
      (typeof document.elementsFromPoint === 'function' || typeof document.elementFromPoint === 'function');
    if (canHitTest) {
      const visW = visRight - visLeft;
      const sampleY = Math.min(vh - 1, Math.max(0, visTop + (visBottom - visTop) * 0.5));
      const sampleXs = [
        Math.min(vw - 1, Math.max(0, visLeft + visW * 0.2)),
        Math.min(vw - 1, Math.max(0, visLeft + visW * 0.5)),
        Math.min(vw - 1, Math.max(0, visLeft + visW * 0.8)),
      ];
      let testedCount = 0;
      let occludedCount = 0;

      for (let i = 0; i < sampleXs.length; i++) {
        let stack = [];
        try {
          if (typeof document.elementsFromPoint === 'function') {
            stack = document.elementsFromPoint(sampleXs[i], sampleY) || [];
          } else {
            const single = document.elementFromPoint(sampleXs[i], sampleY);
            if (single) stack = [single];
          }
        } catch {
          stack = [];
        }

        let topEl = null;
        for (let j = 0; j < stack.length; j++) {
          const hit = stack[j];
          if (!hit || hit === document.documentElement || hit === document.body) continue;
          if (isElementInsideNode(rootEl, hit)) continue;
          const tag = String(hit.tagName || '').toUpperCase();
          const isEmbeddedFrame = tag === 'IFRAME' || tag === 'WEBVIEW';
          const isMediaLike = isEmbeddedFrame || tag === 'CANVAS' || tag === 'IMG' || tag === 'SVG' || tag === 'VIDEO';
          if (!isEmbeddedFrame && hasComputedStyle) {
            try {
              const hcs = G.getComputedStyle(hit);
              if (hcs) {
                if (hcs.pointerEvents === 'none' || hcs.visibility === 'hidden') continue;
                const hop = Number.parseFloat(hcs.opacity);
                if (Number.isFinite(hop) && hop <= 0.01) continue;
                if (!isMediaLike && typeof hcs.backgroundColor === 'string') {
                  const bg = hcs.backgroundColor.trim().toLowerCase();
                  const isTransparentBg =
                    bg === 'transparent' ||
                    /^rgba\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*0(?:\.0+)?\s*\)$/.test(bg) ||
                    /^hsla\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*0(?:\.0+)?\s*\)$/.test(bg);
                  const hasBgImg = Boolean(hcs.backgroundImage && hcs.backgroundImage !== 'none');
                  const hasBackdrop = Boolean(hcs.backdropFilter && hcs.backdropFilter !== 'none');
                  if (isTransparentBg && !hasBgImg && !hasBackdrop) continue;
                }
              }
            } catch {}
          }
          topEl = hit;
          break;
        }

        if (!topEl) continue;
        testedCount += 1;
        if (isElementInsideNode(el, topEl) || isElementInsideNode(topEl, el)) {
          return true;
        }
        occludedCount += 1;
      }

      if (testedCount > 0 && occludedCount === testedCount) {
        return false;
      }
    }

    return true;
  }

  function findInputAnchor() {
    let fallbackDomEl = null;
    for (let i = 0; i < SELECTORS.length; i++) {
      try {
        const el = document.querySelector(SELECTORS[i]);
        if (el && el.getBoundingClientRect) {
          if (!fallbackDomEl) fallbackDomEl = el;
          const rect = el.getBoundingClientRect();
          if (isAnchorVisibleAndUnoccluded(el, rect)) {
            return { el, selector: SELECTORS[i], rect };
          }
        }
      } catch {}
    }
    if (fallbackDomEl) {
      observeAnchorHierarchy(fallbackDomEl);
    }
    return null;
  }

  function syncAnchorGeometry() {
    geometryRafId = 0;
    if (destroyed) return;
    const found = findInputAnchor();
    if (!found) {
      hostAnchorEl = null;
      lastAnchorLeft = null;
      lastAnchorTop = null;
      rootEl.style.display = 'none';
      if (activeBubble.open) hideBubble();
      if (pawPctState.open) hidePawPacePct();
      if (lastAnchorFound !== false) {
        lastAnchorFound = false;
        sendBridge('anchor_status', { found: false });
      }
      return;
    }

    const anchorChanged = hostAnchorEl !== found.el;
    if (anchorChanged) {
      hostAnchorEl = found.el;
      observeAnchorHierarchy(hostAnchorEl);
    }

    const nextWidth = Math.max(180, Math.round(found.rect.width));
    const nextHeight = Math.max(20, Math.round(found.rect.height));
    const nextLeft = Math.round(found.rect.left);
    const nextTop = Math.round(found.rect.top);
    const nextInset = readAnchorBarInset(hostAnchorEl);
    const geometryChanged =
      anchorChanged ||
      lastAnchorFound !== true ||
      nextWidth !== anchorBoxWidth ||
      nextHeight !== anchorBoxHeight ||
      nextLeft !== lastAnchorLeft ||
      nextTop !== lastAnchorTop ||
      nextInset !== barInsetPx;

    anchorBoxWidth = nextWidth;
    anchorBoxHeight = nextHeight;
    lastAnchorLeft = nextLeft;
    lastAnchorTop = nextTop;
    barInsetPx = nextInset;

    if (getConfig().enabled !== false) {
      rootEl.style.display = 'block';
    }
    rootEl.style.left = `${nextLeft}px`;
    rootEl.style.top = `${nextTop}px`;
    rootEl.style.width = `${anchorBoxWidth}px`;

    if (lastAnchorFound !== true) {
      lastAnchorFound = true;
      sendBridge('anchor_status', {
        found: true,
        selector: found.selector,
        width: anchorBoxWidth,
        top: nextTop,
      });
    }
    if (geometryChanged) {
      updateView();
    }
  }

  function scheduleGeometrySync() {
    if (destroyed || geometryRafId) return;
    if (typeof G.requestAnimationFrame === 'function') {
      geometryRafId = G.requestAnimationFrame(syncAnchorGeometry);
    } else {
      geometryRafId = setTimeout(syncAnchorGeometry, 16);
    }
  }

  function inspectActiveModelLabel() {
    if (!hostAnchorEl) return '';
    try {
      const buttons = hostAnchorEl.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < buttons.length; i++) {
        const text = String(buttons[i].textContent || '').trim();
        if (/(gemini|claude|opus|sonnet|haiku|argon|gpt|codex)/i.test(text) && text.length <= 64) {
          return text;
        }
      }
    } catch {}
    return '';
  }

  function inspectStopButtonPresent() {
    if (!hostAnchorEl) return false;
    try {
      const el = hostAnchorEl.querySelector('button[aria-label*="Stop" i], button[aria-label*="停止" i], [data-testid*="stop"]');
      return Boolean(el);
    } catch {
      return false;
    }
  }

  function stopActiveTurnRefresh() {
    if (activeTurnRefreshTimer) {
      clearInterval(activeTurnRefreshTimer);
      activeTurnRefreshTimer = 0;
    }
  }

  function startActiveTurnRefresh() {
    if (destroyed || activeTurnRefreshTimer || activeTurnRefreshSuspended) return;
    activeTurnRefreshTimer = setInterval(() => {
      if (destroyed) {
        stopActiveTurnRefresh();
        return;
      }
      if (!inspectStopButtonPresent()) {
        stopActiveTurnRefresh();
        return;
      }
      if (paused) return;
      if (activeTurnRefreshSuspended || (state && state.lastError)) {
        activeTurnRefreshSuspended = true;
        stopActiveTurnRefresh();
        return;
      }
      sendBridge('turn_active_refresh', { turnId: activeTurnId });
    }, ACTIVE_TURN_REFRESH_INTERVAL_MS);
  }

  function scheduleModelAndTurnCheck() {
    if (destroyed) return;
    clearTimeout(modelDebounceTimer);
    modelDebounceTimer = setTimeout(() => {
      const label = inspectActiveModelLabel();
      if (label && label !== lastModelSignature) {
        lastModelSignature = label;
        sendBridge('model_changed', { modelText: label });
      }
      const hasStop = inspectStopButtonPresent();
      if (!prevHadStopBtn && hasStop) {
        dismissSparklesForActivePool();
        sendBridge('turn_started', { ts: Date.now() });
        activeTurnId += 1;
        activeTurnRefreshSuspended = false;
        startActiveTurnRefresh();
      }
      if (prevHadStopBtn && !hasStop) {
        stopActiveTurnRefresh();
        activeTurnRefreshSuspended = false;
        clearTimeout(turnDebounceTimer);
        turnDebounceTimer = setTimeout(() => {
          sendBridge('turn_completed', { turnId: activeTurnId });
        }, 400);
      }
      prevHadStopBtn = hasStop;
    }, 250);
  }

  function isHostSendButton(target) {
    if (!target || !hostAnchorEl) return false;
    let cur = target;
    let depth = 0;
    while (cur && cur !== hostAnchorEl && depth < 6) {
      const tag = String(cur.tagName || '').toUpperCase();
      const role = typeof cur.getAttribute === 'function' ? String(cur.getAttribute('role') || '').toLowerCase() : '';
      if (tag === 'BUTTON' || role === 'button') {
        const type = typeof cur.getAttribute === 'function' ? String(cur.getAttribute('type') || '').toLowerCase() : '';
        const aria = typeof cur.getAttribute === 'function' ? String(cur.getAttribute('aria-label') || '') : '';
        const title = typeof cur.getAttribute === 'function' ? String(cur.getAttribute('title') || '') : '';
        const testId = typeof cur.getAttribute === 'function' ? String(cur.getAttribute('data-testid') || '') : '';
        if (
          type === 'submit' ||
          /\b(send|submit)\b|发送/i.test(`${aria} ${title} ${testId}`)
        ) {
          return true;
        }
      }
      cur = cur.parentElement || cur.parentNode;
      depth += 1;
    }
    return false;
  }

  function onDocumentClick(evt) {
    if (!hostAnchorEl || !evt || !evt.target) return;
    try {
      if (hostAnchorEl.contains && hostAnchorEl.contains(evt.target) && isHostSendButton(evt.target)) {
        dismissSparklesForActivePool();
        sendBridge('user_message_sent', { ts: Date.now() });
      }
    } catch {}
  }

  function getHostInputText(target) {
    let el = target;
    if (!el || (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT' && el.getAttribute?.('contenteditable') !== 'true')) {
      if (hostAnchorEl && typeof hostAnchorEl.querySelector === 'function') {
        try {
          el =
            hostAnchorEl.querySelector('textarea, [role="textbox"][contenteditable="true"], [contenteditable="true"]') ||
            target ||
            hostAnchorEl;
        } catch {}
      }
    }
    if (!el) return '';
    const tag = String(el.tagName || '').toUpperCase();
    const raw = tag === 'TEXTAREA' || tag === 'INPUT' ? el.value : el.innerText !== undefined ? el.innerText : el.textContent;
    return String(raw || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
  }

  function onDocumentKeyDown(evt) {
    restoreWindowFocusOnInteraction();
    unlockSfx();
    if (!hostAnchorEl || !evt || evt.key !== 'Enter' || evt.shiftKey || evt.altKey || evt.isComposing) return;
    try {
      const target = evt.target;
      if (!target || !hostAnchorEl.contains || !hostAnchorEl.contains(target)) return;
      const beforeText = getHostInputText(target);
      if (!beforeText) return;
      // 延后短暂时间核验输入框是否真正提交清空或出现停止按钮，避免 Ctrl+Enter 模式下普通 Enter 换行误触
      clearTimeout(enterVerifyTimer);
      enterVerifyTimer = setTimeout(() => {
        enterVerifyTimer = 0;
        if (destroyed || !hostAnchorEl) return;
        const afterText = getHostInputText(target);
        const submitted = afterText.length === 0 || inspectStopButtonPresent();
        if (!submitted) return;
        dismissSparklesForActivePool();
        sendBridge('user_message_sent', { ts: Date.now() });
      }, 80);
    } catch {}
  }

  function mount() {
    if (!document.body) return;
    const stale = document.getElementById(ROOT_ID);
    if (stale && stale.parentNode) {
      stale.parentNode.removeChild(stale);
    }
    document.body.appendChild(rootEl);

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => scheduleGeometrySync());
    }
    if (typeof MutationObserver === 'function') {
      mutationObserver = new MutationObserver((records) => {
        let hasExternalChange = !Array.isArray(records) || records.length === 0;
        let hasChildListChange = !Array.isArray(records) || records.length === 0;
        if (Array.isArray(records)) {
          for (let i = 0; i < records.length; i++) {
            const rec = records[i];
            if (!rec || isElementInsideNode(rootEl, rec.target)) continue;
            hasExternalChange = true;
            if (rec.type === 'childList') hasChildListChange = true;
          }
        }
        if (!hasExternalChange) return;
        scheduleGeometrySync();
        if (hasChildListChange) {
          scheduleModelAndTurnCheck();
          if (settingsPanel) {
            lastTheme = detectHostTheme();
            settingsPanel.sync(state, { theme: lastTheme });
          }
        }
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden', 'aria-hidden', 'inert', 'data-state'],
        characterData: false,
      });
    }

    G.addEventListener('resize', scheduleGeometrySync, { passive: true });
    G.addEventListener('scroll', scheduleGeometrySync, { passive: true, capture: true });
    document.addEventListener('transitionend', scheduleGeometrySync, { passive: true, capture: true });
    G.addEventListener('blur', onWindowBlur);
    G.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocusChange);
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('pointermove', onDocumentPointerMove, { passive: true });
    document.addEventListener('pointerup', onDocumentPointerUp);
    document.addEventListener('pointercancel', onDocumentPointerUp);
    document.addEventListener('pointerleave', onDocumentPointerLeave);
    document.addEventListener('keydown', onDocumentKeyDown, true);
    document.addEventListener('click', onDocumentClick, true);

    if (!settingsPanel && SettingsPanelMod && typeof SettingsPanelMod.createSettingsPanel === 'function') {
      lastTheme = detectHostTheme();
      settingsPanel = SettingsPanelMod.createSettingsPanel({ sendBridge });
      settingsPanel.sync(state, { theme: lastTheme });
    }
    syncAnchorGeometry();
    scheduleModelAndTurnCheck();
    updateView();
    if (!paused) ensureAnimLoop();

    sendBridge('hello', {
      version: boot.version || '0.1.0',
      bundleHash: boot.bundleHash || '',
      anchorFound: Boolean(hostAnchorEl),
      modelText: lastModelSignature,
    });
  }

  function updateState(nextState) {
    if (destroyed) return false;
    state = nextState;
    if (nextState && (nextState.selectedBar === '5h' || nextState.selectedBar === 'weekly')) {
      selectedBar = nextState.selectedBar;
    }
    if (nextState && (nextState.selectedTimeBar === '5h' || nextState.selectedTimeBar === 'weekly')) {
      selectedTimeBar = nextState.selectedTimeBar;
    }
    if (nextState && nextState.overtimeState) {
      // 后端权威状态同步，清空临时本地覆盖
      localOvertimeOverride = null;
    }
    if (nextState && Array.isArray(nextState.checkInQueue)) {
      const serverIds = new Set(nextState.checkInQueue.map((item) => item && item.id));
      for (const id of [...localRemovedCheckInIds]) {
        if (!serverIds.has(id)) localRemovedCheckInIds.delete(id);
      }
    }
    if (nextState && Array.isArray(nextState.extraResetNotices)) {
      const serverExtraIds = new Set(nextState.extraResetNotices.map((item) => item && item.id));
      for (const id of [...announcedExtraResetIds]) {
        if (!serverExtraIds.has(id)) announcedExtraResetIds.delete(id);
      }
    }
    if (nextState && nextState.lastError && activeTurnRefreshTimer) {
      activeTurnRefreshSuspended = true;
      stopActiveTurnRefresh();
    }
    rootEl.setAttribute('data-paw-pace-updated', String(Date.now()));
    updateView();
    return true;
  }

  function requestRefresh(force) {
    return sendBridge('request_refresh', { force: Boolean(force) });
  }

  function notifyTurnCompleted() {
    return sendBridge('turn_completed', {});
  }

  function getPetOverlapState() {
    return { ...petOverlapState };
  }

  function onPetOverlapChange(callback) {
    if (typeof callback !== 'function') return () => {};
    petOverlapListeners.add(callback);
    return () => {
      petOverlapListeners.delete(callback);
    };
  }

  function getDiagnostics() {
    const { pace } = computeCurrentPace();
    return {
      version: boot.version || '0.1.0',
      bundleHash: boot.bundleHash || '',
      anchorFound: Boolean(hostAnchorEl),
      modelText: lastModelSignature,
      hasState: Boolean(state),
      expanded,
      selectedBar,
      selectedTimeBar,
      paused,
      theme: lastTheme,
      petState: petHitEl.getAttribute('data-pet-state') || 'idle',
      petX: parseFloat(petHitEl.style.left) || 0,
      petY: parseFloat(petHitEl.style.top) || 0,
      petStretchScale: currentStretchScale,
      petStretchScaleX: currentStretchScaleX,
      petStretching: Boolean((stretchState && stretchState.active) || Boolean(stretchReboundAnim)),
      petOverlap: getPetOverlapState(),
      pctText: pctLabelEl.textContent,
      pctVisible: pctLabelEl.getAttribute('data-visible') === '1',
      titleText: getBarTitleText(renderedTitleBar),
      bubbleOpen: activeBubble.open,
      bubbleText: activeBubble.text,
      bubbleIsEasterEgg: Boolean(activeBubble.isEasterEgg),
      featureTipsActive: featureTipsState.active,
      featureTipsIndex: featureTipsState.index,
      pausedBubbleCount: pausedBubbleQueue.length,
      pawPctOpen: pawPctState.open,
      pawPctText: pawPctState.text,
      pawPctAvoidLiftPx: pawPctState.avoidLiftPx,
      confettiCount: confettiParticles.length,
      checkInCount: getActiveCheckInQueue().length,
      hasEngine: Boolean(Engine),
      hasPace: Boolean(pace),
      destroyed,
    };
  }

  function teardown() {
    if (destroyed) return;
    destroyed = true;
    clearHoverAndHideTimers();
    if (soundEngine && typeof soundEngine.destroy === 'function') {
      soundEngine.destroy();
    }
    releasePetPressed({ immediate: true });
    cancelLongPress();
    cancelSlingshot();
    cancelStretch();
    clearStretchReboundAnim();
    clearPetVerticalMotion();
    clearPawPctTimers();
    clearConfettiParticles();
    clearTimeout(pawClickResetTimer);
    pawClickResetTimer = 0;
    pawClickCount = 0;
    lastPawConfettiBubbleAtMs = 0;
    lastStretchBubbleAtMs = 0;
    pausedBubbleQueue = [];
    petClickBubbleStage = 0;
    featureTipsState = { active: false, index: -1 };
    clearTimeout(pausedBubbleFlushTimer);
    pausedBubbleFlushTimer = 0;
    clearTimeout(bubbleTimer);
    clearTimeout(clickDebounceTimer);
    clearTimeout(modelDebounceTimer);
    clearTimeout(turnDebounceTimer);
    stopActiveTurnRefresh();
    clearTimeout(enterVerifyTimer);
    enterVerifyTimer = 0;
    clearTimeout(shakeTimer);
    clearTimeout(statusPillAnimTimer);
    statusPillAnimTimer = 0;
    clearTimeout(postPointerSyncTimer);
    postPointerSyncTimer = 0;
    stopHostPointerTracking();
    observedAnchorEl = null;
    for (const tid of titleCleanupTimers) {
      clearTimeout(tid);
    }
    titleCleanupTimers.clear();
    petOverlapListeners.clear();
    stopAnimationLoop();

    if (geometryRafId) {
      try {
        if (typeof G.cancelAnimationFrame === 'function') G.cancelAnimationFrame(geometryRafId);
        else clearTimeout(geometryRafId);
      } catch {}
      geometryRafId = 0;
    }
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {}
      resizeObserver = null;
    }
    if (mutationObserver) {
      try {
        mutationObserver.disconnect();
      } catch {}
      mutationObserver = null;
    }
    try {
      G.removeEventListener('resize', scheduleGeometrySync);
      G.removeEventListener('scroll', scheduleGeometrySync, true);
      document.removeEventListener('transitionend', scheduleGeometrySync, true);
      G.removeEventListener('blur', onWindowBlur);
      G.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocusChange);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      document.removeEventListener('pointermove', onDocumentPointerMove);
      document.removeEventListener('pointerup', onDocumentPointerUp);
      document.removeEventListener('pointercancel', onDocumentPointerUp);
      document.removeEventListener('pointerleave', onDocumentPointerLeave);
      document.removeEventListener('keydown', onDocumentKeyDown, true);
      document.removeEventListener('click', onDocumentClick, true);
    } catch {}
    try {
      if (settingsPanel) settingsPanel.teardown();
    } catch {}
    try {
      if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    } catch {}
    try {
      if (G[GLOBAL_KEY] && G[GLOBAL_KEY].bundleHash === (boot.bundleHash || '')) {
        delete G[GLOBAL_KEY];
      }
    } catch {}
  }

  function normalizeMarkerImageSrc(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    if (/^(https?:|data:|blob:|file:)/i.test(str)) return str;
    if (/^[a-zA-Z]:[\\/]/.test(str)) {
      return `file:///${str.replace(/\\/g, '/')}`;
    }
    if (str.startsWith('/')) {
      return `file://${str}`;
    }
    return str;
  }

  function applyDefaultPaceMarker() {
    customPawImgEl.hidden = true;
    defaultPawSvgEl.hidden = false;
    tickEl.setAttribute('data-marker', 'pixel-paw');
    const defColor = (Engine && Engine.DEFAULT_PACE_MARKER_HEX) || '#F472B6';
    if (paceMarkerDominantColor !== defColor) {
      paceMarkerDominantColor = defColor;
      lastPillPaletteKey = '';
    }
  }

  function syncPaceMarkerUi(cfg, activeCheckIn) {
    const pm = (cfg && cfg.paceMarker) || {};
    const rawSize = Number(pm.sizePx);
    const sizePx = !Number.isFinite(rawSize)
      ? 12
      : rawSize <= 0
        ? 0
        : Math.min(28, Math.max(5, Math.round(rawSize)));
    const shouldHide = sizePx <= 0 && !activeCheckIn;
    tickEl.hidden = shouldHide;
    if (shouldHide) {
      hidePawPacePct();
    } else {
      const effectivePx = sizePx > 0 ? sizePx : 12;
      stageEl.style.setProperty('--pp-marker-size', `${effectivePx}px`);
    }

    const nextPath = typeof pm.imagePath === 'string' ? pm.imagePath.trim() : '';
    if (nextPath === loadedPaceMarkerPath) return;
    loadedPaceMarkerPath = nextPath;
    const token = ++paceMarkerLoadToken;

    if (!nextPath) {
      applyDefaultPaceMarker();
      return;
    }

    const src = normalizeMarkerImageSrc(nextPath);
    if (!src || typeof Image !== 'function') {
      applyDefaultPaceMarker();
      return;
    }

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (destroyed || token !== paceMarkerLoadToken) return;
        customPawImgEl.src = src;
        customPawImgEl.hidden = false;
        defaultPawSvgEl.hidden = true;
        tickEl.setAttribute('data-marker', 'custom');
        try {
          if (Engine && typeof Engine.extractDominantColorFromPixels === 'function') {
            const c = document.createElement('canvas');
            c.width = 24;
            c.height = 24;
            const ctx = c.getContext && c.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, 24, 24);
              const data = ctx.getImageData(0, 0, 24, 24).data;
              const domHex = Engine.extractDominantColorFromPixels(data);
              if (domHex && domHex !== paceMarkerDominantColor) {
                paceMarkerDominantColor = domHex;
                lastPillPaletteKey = '';
                updateView();
              }
            }
          }
        } catch {}
      };
      img.onerror = () => {
        if (destroyed || token !== paceMarkerLoadToken) return;
        applyDefaultPaceMarker();
      };
      img.src = src;
    } catch {
      applyDefaultPaceMarker();
    }
  }

  function setPaceMarkerColor(color) {
    const next = String(color || '').trim() || ((Engine && Engine.DEFAULT_PACE_MARKER_HEX) || '#F472B6');
    if (next === paceMarkerDominantColor) return;
    paceMarkerDominantColor = next;
    lastPillPaletteKey = '';
    updateView();
  }

  G[GLOBAL_KEY] = {
    version: boot.version || '0.1.0',
    bundleHash: boot.bundleHash || '',
    updateState,
    requestRefresh,
    notifyTurnCompleted,
    setExpanded,
    setTimeExpanded,
    switchBar,
    setPaceMarkerColor,
    showBubble,
    hideBubble,
    getPetOverlapState,
    onPetOverlapChange,
    getDiagnostics,
    teardown,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
