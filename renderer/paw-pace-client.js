(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || typeof document === 'undefined') return;

  const boot = G.__AGY_PAW_PACE_BOOTSTRAP__ || {};
  const GLOBAL_KEY = '__AGY_PAW_PACE__';
  const ROOT_ID = boot.rootId || 'agy-paw-pace-root';
  const BINDING_NAME = boot.bindingName || '__agyPawPaceBridge';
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
  const BubbleEngine = Mods.bubbleEngine || null;
  const PetSprite = Mods.petSprite || null;
  const OverlayStyles = Mods.overlayStyles || null;
  const SettingsPanelMod = Mods.settingsPanel || null;
  let settingsPanel = null;
  let lastUpdateNoticeVersion = '';
  let bareLaunchNoticed = false;

  let destroyed = false;
  let state = boot.initialState || null;
  let selectedBar = (state && state.config && state.config.defaultBar) || '5h';
  let expanded = false;
  let hoverInside = false;
  let bubbleHovered = false;
  let windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  let paused = Boolean(document.hidden || !windowFocused);

  let hostAnchorEl = null;
  let anchorBoxWidth = 420;
  let lastAnchorFound = null;
  let lastModelSignature = '';
  let lastTheme = 'dark';

  let hoverExpandTimer = 0;
  let autoHideTimer = 0;
  let bubbleTimer = 0;
  let clickDebounceTimer = 0;
  let modelDebounceTimer = 0;
  let turnDebounceTimer = 0;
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
  let consumedAutoCheckInIds = new Set();
  let lastStrikeNoticeId = '';
  let dragState = null;
  let transitionAnim = null;
  let activeBubble = { open: false, text: '', tone: 'normal' };

  const linePicker = BubbleEngine ? BubbleEngine.createLinePicker() : null;
  const spriteRenderer = PetSprite
    ? PetSprite.createSpriteRenderer({
        customSpriteUrl: state && state.config && state.config.pet ? state.config.pet.spritePath : '',
      })
    : null;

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
  stageEl.setAttribute('data-theme', 'dark');
  stageEl.setAttribute('data-paused', paused ? '1' : '0');
  shadow.appendChild(stageEl);

  // 折叠/展开双进度条面板
  const panelEl = document.createElement('div');
  panelEl.className = 'pp-panel';
  stageEl.appendChild(panelEl);

  const headerEl = document.createElement('div');
  headerEl.className = 'pp-header';
  const headerLeftEl = document.createElement('div');
  headerLeftEl.className = 'pp-header-left';
  const poolBadgeEl = document.createElement('span');
  poolBadgeEl.className = 'pp-pool-badge';
  poolBadgeEl.textContent = 'Gemini';
  const statusPillEl = document.createElement('span');
  statusPillEl.className = 'pp-status-pill';
  statusPillEl.hidden = true;
  headerLeftEl.appendChild(poolBadgeEl);
  headerLeftEl.appendChild(statusPillEl);

  const refreshBtnEl = document.createElement('button');
  refreshBtnEl.type = 'button';
  refreshBtnEl.className = 'pp-refresh-btn';
  refreshBtnEl.textContent = '↺ 刷新';
  headerEl.appendChild(headerLeftEl);
  headerEl.appendChild(refreshBtnEl);
  panelEl.appendChild(headerEl);

  const barsWrapEl = document.createElement('div');
  barsWrapEl.className = 'pp-bars';
  panelEl.appendChild(barsWrapEl);

  function createBarRow(barType, labelText) {
    const row = document.createElement('div');
    row.className = 'pp-bar-row';
    row.setAttribute('data-bar-type', barType);
    row.setAttribute('data-active', '0');
    row.setAttribute('data-critical', '0');
    row.setAttribute('data-checkin-target', '0');

    const label = document.createElement('span');
    label.className = 'pp-bar-label';
    label.textContent = labelText;

    const track = document.createElement('div');
    track.className = 'pp-track';

    const segFill = document.createElement('div');
    segFill.className = 'pp-seg pp-seg-fill';
    const segOverspend = document.createElement('div');
    segOverspend.className = 'pp-seg pp-seg-overspend';
    segOverspend.hidden = true;
    const segSurplus = document.createElement('div');
    segSurplus.className = 'pp-seg pp-seg-surplus';
    segSurplus.hidden = true;
    const segCap = document.createElement('div');
    segCap.className = 'pp-seg pp-seg-cap';
    segCap.hidden = true;
    const tickEl = document.createElement('div');
    tickEl.className = 'pp-tick-virtual';
    const checkInZone = document.createElement('div');
    checkInZone.className = 'pp-checkin-zone';
    checkInZone.hidden = true;
    checkInZone.setAttribute('data-side', 'right');
    checkInZone.setAttribute('data-hot', '0');

    track.appendChild(segFill);
    track.appendChild(segOverspend);
    track.appendChild(segSurplus);
    track.appendChild(segCap);
    track.appendChild(tickEl);
    track.appendChild(checkInZone);

    const meta = document.createElement('span');
    meta.className = 'pp-bar-meta';
    meta.textContent = '--';

    row.appendChild(label);
    row.appendChild(track);
    row.appendChild(meta);
    return {
      row,
      label,
      track,
      segFill,
      segOverspend,
      segSurplus,
      segCap,
      tickEl,
      checkInZone,
      meta,
    };
  }

  const bar5hUi = createBarRow('5h', '5h 额度');
  const barWeekUi = createBarRow('weekly', '周额度');
  barsWrapEl.appendChild(barWeekUi.row);
  barsWrapEl.appendChild(bar5hUi.row);

  // 单一像素宠物与向上弹出气泡
  const petHitEl = document.createElement('div');
  petHitEl.className = 'pp-pet-hit';
  petHitEl.setAttribute('role', 'button');
  petHitEl.setAttribute('tabindex', '0');
  petHitEl.setAttribute('aria-label', 'Paw Pace 像素宠物');

  const petCanvasEl = document.createElement('canvas');
  petCanvasEl.className = 'pp-pet-canvas';
  petCanvasEl.width = 32;
  petCanvasEl.height = 32;
  petHitEl.appendChild(petCanvasEl);

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'pp-bubble';
  bubbleEl.setAttribute('data-open', '0');
  bubbleEl.setAttribute('data-tone', 'normal');
  petHitEl.appendChild(bubbleEl);
  stageEl.appendChild(petHitEl);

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

  function getPetSizePx() {
    const raw = Number(getConfig().pet && getConfig().pet.sizePx);
    if (!Number.isFinite(raw)) return 32;
    return Math.max(20, Math.min(72, Math.round(raw)));
  }

  function getActivePoolId() {
    return (state && state.activePoolId) || 'gemini';
  }

  function getActiveOvertimeState() {
    if (localOvertimeOverride) return localOvertimeOverride;
    return (state && state.overtimeState) || null;
  }

  function getActiveCheckInQueue() {
    const cfg = getConfig();
    if (cfg.checkInEnabled === false) return [];
    const list = (state && Array.isArray(state.checkInQueue) ? state.checkInQueue : []).filter(
      (item) => item && item.id && !localRemovedCheckInIds.has(item.id)
    );
    return list;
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
    const cfg = getConfig();
    if (cfg.theme && cfg.theme.followHostTheme === false) return 'dark';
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
          const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
          return lum > 140 ? 'light' : 'dark';
        }
      }
      if (typeof G.matchMedia === 'function' && G.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
    } catch {}
    return 'dark';
  }

  function getTrackMetrics(barType) {
    const ui = barType === 'weekly' ? barWeekUi : bar5hUi;
    try {
      const stageRect = stageEl.getBoundingClientRect();
      const trackRect = ui.track.getBoundingClientRect();
      if (trackRect && trackRect.width > 20 && stageRect) {
        return {
          leftOffset: trackRect.left - stageRect.left,
          width: trackRect.width,
          centerY: trackRect.top - stageRect.top + trackRect.height * 0.65,
        };
      }
    } catch {}

    // 折叠态或无真实排版引擎（如测试沙盒）回退估算
    const width = Math.max(120, anchorBoxWidth - 150);
    const leftOffset = 58;
    const centerY = expanded ? (barType === 'weekly' ? -34 : -14) : 0;
    return { leftOffset, width, centerY };
  }

  function pctToStageX(pct, barType, useFullWidthWhenCollapsed = false) {
    const size = getPetSizePx();
    const half = size / 2;
    const clampedPct = Math.min(100, Math.max(0, Number(pct) || 0));

    if (useFullWidthWhenCollapsed && !expanded) {
      const minX = half;
      const maxX = Math.max(minX, anchorBoxWidth - half);
      return minX + (maxX - minX) * (clampedPct / 100);
    }

    const metrics = getTrackMetrics(barType);
    const rawX = metrics.leftOffset + metrics.width * (clampedPct / 100);
    const minX = half;
    const maxX = Math.max(minX, anchorBoxWidth - half);
    return Math.min(maxX, Math.max(minX, rawX));
  }

  function stageXToPct(stageX, barType) {
    const metrics = getTrackMetrics(barType);
    if (metrics.width <= 0) return 0;
    const pct = ((stageX - metrics.leftOffset) / metrics.width) * 100;
    return Math.min(100, Math.max(0, pct));
  }

  function resolvePetStateAndFacing({ pace, activeBar, checkInActive, isDragging, unactivated }) {
    if (isDragging) {
      return { petState: 'checkin_drag', facing: 'left' };
    }
    const overtimeState = getActiveOvertimeState();
    const strikeActive = Boolean(overtimeState && overtimeState.strike && overtimeState.strike.active);
    if (strikeActive) {
      return { petState: 'strike', facing: 'left' };
    }
    if (transitionAnim && transitionAnim.active) {
      return { petState: 'transition', facing: transitionAnim.facing || 'left' };
    }
    if (checkInActive) {
      return { petState: 'idle', facing: 'left' };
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

  function applyBarUi(ui, barData, isActive, checkInEvent) {
    ui.row.setAttribute('data-active', isActive ? '1' : '0');
    ui.row.setAttribute('data-checkin-target', checkInEvent ? '1' : '0');

    if (!barData || !barData.geometry) {
      ui.segFill.style.left = '0%';
      ui.segFill.style.width = '100%';
      ui.segOverspend.hidden = true;
      ui.segSurplus.hidden = true;
      ui.segCap.hidden = true;
      ui.tickEl.style.left = '100%';
      ui.checkInZone.hidden = true;
      ui.meta.textContent = '--';
      ui.row.setAttribute('data-critical', '0');
      return;
    }

    const g = barData.geometry;
    ui.row.setAttribute('data-critical', barData.status && barData.status.isCritical ? '1' : '0');

    ui.segFill.style.left = `${g.fill.leftPct.toFixed(2)}%`;
    ui.segFill.style.width = `${g.fill.widthPct.toFixed(2)}%`;

    if (g.overspend && g.overspend.widthPct > 0.05) {
      ui.segOverspend.hidden = false;
      ui.segOverspend.style.left = `${g.overspend.leftPct.toFixed(2)}%`;
      ui.segOverspend.style.width = `${g.overspend.widthPct.toFixed(2)}%`;
    } else {
      ui.segOverspend.hidden = true;
    }

    if (g.surplus && g.surplus.widthPct > 0.05) {
      ui.segSurplus.hidden = false;
      ui.segSurplus.style.left = `${g.surplus.leftPct.toFixed(2)}%`;
      ui.segSurplus.style.width = `${g.surplus.widthPct.toFixed(2)}%`;
    } else {
      ui.segSurplus.hidden = true;
    }

    if (g.weeklyCap && g.weeklyCap.widthPct > 0.05) {
      ui.segCap.hidden = false;
      ui.segCap.style.left = `${g.weeklyCap.leftPct.toFixed(2)}%`;
      ui.segCap.style.width = `${g.weeklyCap.widthPct.toFixed(2)}%`;
    } else {
      ui.segCap.hidden = true;
    }

    ui.tickEl.style.left = `${g.virtualTickPct.toFixed(2)}%`;

    if (checkInEvent) {
      ui.checkInZone.hidden = false;
      ui.checkInZone.setAttribute('data-side', g.checkInTargetPct === 0 ? 'left' : 'right');
      const hot =
        dragState &&
        Math.abs(dragState.currentPct - g.checkInTargetPct) <=
          Math.max(5, (16 / Math.max(100, getTrackMetrics(checkInEvent.barType).width)) * 100);
      ui.checkInZone.setAttribute('data-hot', hot ? '1' : '0');
    } else {
      ui.checkInZone.hidden = true;
      ui.checkInZone.setAttribute('data-hot', '0');
    }

    const actualStr = `${Number(barData.actualPct).toFixed(1)}%`;
    const virtualStr = `${Number(barData.virtualPct).toFixed(1)}%`;
    ui.meta.textContent = `${actualStr} / ${virtualStr}`;
  }

  function showBubble(text, { tone = 'normal', autoCloseSec } = {}) {
    if (destroyed) return;
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    clearTimeout(bubbleTimer);
    activeBubble = { open: true, text: cleanText, tone };
    bubbleEl.textContent = cleanText;
    bubbleEl.setAttribute('data-tone', tone);
    bubbleEl.setAttribute('data-open', '1');
    scheduleBubbleAutoClose(autoCloseSec);
  }

  function hideBubble() {
    clearTimeout(bubbleTimer);
    activeBubble.open = false;
    bubbleEl.setAttribute('data-open', '0');
  }

  function scheduleBubbleAutoClose(overrideSec) {
    clearTimeout(bubbleTimer);
    if (!activeBubble.open || bubbleHovered) return;
    const cfg = getConfig();
    const sec = Number(overrideSec ?? (cfg.bubble && cfg.bubble.autoCloseSec) ?? 6);
    if (!Number.isFinite(sec) || sec <= 0) return;
    bubbleTimer = setTimeout(() => {
      hideBubble();
    }, sec * 1000);
  }

  function renderBubbleByCategory(category, { pool, pace, activeBar, tone = 'normal', overrideVars = null } = {}) {
    if (!BubbleEngine || !linePicker) return;
    const cfg = getConfig();
    const linesMap = cfg.bubble && cfg.bubble.lines ? cfg.bubble.lines : null;
    const tpl = linePicker.pick(category, linesMap);
    const vars =
      overrideVars ||
      BubbleEngine.buildTemplateVars({
        poolLabel: (pool && pool.label) || getActivePoolId(),
        pace,
        activeBar,
        nowMs: Date.now(),
      });
    const rendered = BubbleEngine.renderBubbleTemplate(tpl, vars);
    showBubble(rendered, { tone });
  }

  function setExpanded(nextExpanded) {
    const target = Boolean(nextExpanded);
    if (expanded === target) return;
    expanded = target;
    stageEl.setAttribute('data-expanded', expanded ? '1' : '0');
    updateView();
  }

  function clearHoverAndHideTimers() {
    clearTimeout(hoverExpandTimer);
    clearTimeout(autoHideTimer);
  }

  function scheduleAutoHide() {
    clearTimeout(autoHideTimer);
    if (hoverInside || bubbleHovered) return;
    if (getActiveCheckInQueue().length > 0 || dragState || (transitionAnim && transitionAnim.active)) {
      return;
    }
    const sec = Number(getConfig().autoHideSec ?? 5);
    if (!Number.isFinite(sec) || sec <= 0) return;
    autoHideTimer = setTimeout(() => {
      if (!hoverInside && !bubbleHovered && getActiveCheckInQueue().length === 0 && !dragState) {
        setExpanded(false);
      }
    }, sec * 1000);
  }

  function getPetTargetPosition({ pace, activeBar, checkInEvent }) {
    const barType = checkInEvent ? checkInEvent.barType : activeBar;
    const bar = pace ? (barType === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const petPct = bar && bar.geometry ? bar.geometry.petPct : 100;
    const x = pctToStageX(petPct, barType, true);
    const y = expanded ? getTrackMetrics(barType).centerY : 0;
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

  function drawPetCanvas(petState, facing, unactivated) {
    if (!spriteRenderer) return;
    const size = getPetSizePx();
    if (petCanvasEl.width !== size || petCanvasEl.height !== size) {
      petCanvasEl.width = size;
      petCanvasEl.height = size;
      petCanvasEl.style.width = `${size}px`;
      petCanvasEl.style.height = `${size}px`;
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
    });
  }

  function updateView(nowMs = Date.now()) {
    if (destroyed) return;
    const cfg = getConfig();
    if (cfg.enabled === false) {
      rootEl.style.display = 'none';
      return;
    }
    if (lastAnchorFound) {
      rootEl.style.display = 'block';
    }

    lastTheme = detectHostTheme();
    stageEl.setAttribute('data-theme', lastTheme);
    stageEl.style.setProperty('--pp-accent', (cfg.theme && cfg.theme.accentColor) || '#4F8BFF');
    stageEl.style.setProperty(
      '--pp-opacity',
      String(Number.isFinite(Number(cfg.theme && cfg.theme.opacity)) ? cfg.theme.opacity : 0.88)
    );

    if (spriteRenderer && cfg.pet) {
      spriteRenderer.setCustomSpriteUrl(cfg.pet.spritePath || '');
    }

    const { pool, pace } = computeCurrentPace(nowMs);
    const checkInQueue = getActiveCheckInQueue();
    const activeCheckIn = checkInQueue[0] || null;
    if (activeCheckIn && !expanded) {
      expanded = true;
      stageEl.setAttribute('data-expanded', '1');
    }

    const effectiveBar = activeCheckIn ? activeCheckIn.barType : selectedBar;
    poolBadgeEl.textContent = (pool && pool.label) || getActivePoolId();

    const overtimeState = getActiveOvertimeState();
    const strikeActive = Boolean(overtimeState && overtimeState.strike && overtimeState.strike.active);
    if (strikeActive) {
      statusPillEl.hidden = false;
      statusPillEl.setAttribute('data-tone', 'overtime');
      statusPillEl.textContent = `罢工中 (${(overtimeState.strike && overtimeState.strike.clicks) || 0}/4)`;
    } else if (pace && pace.overtimeActive) {
      statusPillEl.hidden = false;
      statusPillEl.setAttribute('data-tone', 'overtime');
      statusPillEl.textContent = '加班中';
    } else if (pace && pace.isCalibrating) {
      statusPillEl.hidden = false;
      statusPillEl.setAttribute('data-tone', 'warn');
      statusPillEl.textContent = '校准中';
    } else {
      statusPillEl.hidden = true;
    }

    // 刷新按钮冷却状态
    const cd = state && state.cooldown;
    if (cd && cd.inCooldown && cd.remainingMs > 0) {
      refreshBtnEl.disabled = true;
      refreshBtnEl.textContent = `↺ ${Math.ceil(cd.remainingMs / 1000)}s`;
    } else {
      refreshBtnEl.disabled = false;
      refreshBtnEl.textContent = '↺ 刷新';
    }

    applyBarUi(
      barWeekUi,
      pace ? pace.weekly : null,
      effectiveBar === 'weekly',
      activeCheckIn && activeCheckIn.barType === 'weekly' ? activeCheckIn : null
    );
    applyBarUi(
      bar5hUi,
      pace ? pace.fiveHour : null,
      effectiveBar === '5h',
      activeCheckIn && activeCheckIn.barType === '5h' ? activeCheckIn : null
    );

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

    // 7.A.4 启动后台检查发现新版本时小宠物冒泡提醒一次（不自动覆盖）
    const updState = state && state.updateState;
    if (updState && updState.hasUpdate && updState.latestVersion && updState.latestVersion !== lastUpdateNoticeVersion) {
      lastUpdateNoticeVersion = updState.latestVersion;
      showBubble(`发现新版本 ${updState.latestVersion}！可在 Settings → Paw Pace 确认更新~`, {
        tone: 'normal',
        autoCloseSec: 10,
      });
    }

    const bareNotice = state && state.bareLaunchNotice;
    if (bareNotice && bareNotice.shouldPrompt && !bareLaunchNoticed) {
      bareLaunchNoticed = true;
      showBubble(bareNotice.message || '检测到 Antigravity 裸启动，可在设置中修复快捷方式后重启恢复。', {
        tone: 'checkin',
        autoCloseSec: 10,
      });
    }

    if (settingsPanel) {
      settingsPanel.sync(state, { theme: lastTheme });
    }

    if (cfg.checkInEnabled === false && state && Array.isArray(state.autoCheckInEvents)) {
      for (let i = 0; i < state.autoCheckInEvents.length; i++) {
        const evt = state.autoCheckInEvents[i];
        if (evt && evt.id && !consumedAutoCheckInIds.has(evt.id)) {
          consumedAutoCheckInIds.add(evt.id);
          runAutoCheckInSequence(evt, pool, pace);
          break;
        }
      }
    }

    // 更新宠物位置与动画帧
    petHitEl.setAttribute('data-checkin', activeCheckIn ? '1' : '0');
    petHitEl.setAttribute('data-dragging', dragState ? '1' : '0');

    let petX;
    let petY;
    if (dragState) {
      petX = pctToStageX(dragState.currentPct, dragState.event.barType, false);
      petY = getTrackMetrics(dragState.event.barType).centerY;
    } else if (transitionAnim && transitionAnim.active) {
      const elapsed = nowMs - transitionAnim.startMs;
      const t = Math.min(1, Math.max(0, elapsed / transitionAnim.durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      petX = transitionAnim.fromX + (transitionAnim.toX - transitionAnim.fromX) * eased;
      petY = transitionAnim.fromY + (transitionAnim.toY - transitionAnim.fromY) * eased;
      if (t >= 1) {
        const doneCb = transitionAnim.onComplete;
        transitionAnim = null;
        if (typeof doneCb === 'function') doneCb();
      }
    } else {
      const pos = getPetTargetPosition({ pace, activeBar: effectiveBar, checkInEvent: activeCheckIn });
      petX = pos.x;
      petY = pos.y;
    }

    petHitEl.style.left = `${Math.round(petX)}px`;
    petHitEl.style.top = `${Math.round(petY)}px`;

    // 若靠近边缘，动态微调气泡偏移防止溢出
    if (petX < 120) {
      bubbleEl.style.left = '100%';
    } else if (petX > anchorBoxWidth - 120) {
      bubbleEl.style.left = '0%';
    } else {
      bubbleEl.style.left = '50%';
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
    drawPetCanvas(petState, facing, unactivated);
  }

  function runAutoCheckInSequence(evt, pool, pace) {
    setExpanded(true);
    const barType = evt.barType === 'weekly' ? 'weekly' : '5h';
    const bar = pace ? (barType === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const targetPct = bar && bar.geometry ? bar.geometry.checkInTargetPct : 100;
    const fromX = parseFloat(petHitEl.style.left) || pctToStageX(50, barType, false);
    const toY = getTrackMetrics(barType).centerY;
    const toFullX = pctToStageX(targetPct, barType, false);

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
          renderBubbleByCategory('overtimeUnlocked', { pool, pace, activeBar: selectedBar, tone: 'overtime' });
        } else {
          triggerShake();
          const lines = (cfg.bubble && cfg.bubble.lines && cfg.bubble.lines.strikeClicks) || ['不想工作1', '不想工作2', '不想工作3'];
          const line = lines[Math.min(lines.length - 1, Math.max(0, res.promptIndex))] || '不想工作1';
          showBubble(line, { tone: 'strike' });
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
    const prevX = parseFloat(petHitEl.style.left) || getPetTargetPosition({
      pace: computeCurrentPace().pace,
      activeBar: selectedBar,
    }).x;
    const prevY = parseFloat(petHitEl.style.top) || (expanded ? getTrackMetrics(selectedBar).centerY : 0);

    selectedBar = nextBar;
    setExpanded(true);

    const { pool, pace } = computeCurrentPace();
    const nextPos = getPetTargetPosition({ pace, activeBar: nextBar });
    startTransitionRun({
      fromX: prevX,
      fromY: prevY,
      toX: nextPos.x,
      toY: nextPos.y,
      onComplete: () => {
        scheduleAutoHide();
      },
    });

    renderBubbleByCategory(nextBar === '5h' ? 'switchTo5h' : 'switchToWeekly', {
      pool,
      pace,
      activeBar: nextBar,
    });
    sendBridge('bar_switched', { barType: nextBar });
    updateView();
  }

  function handleSinglePetClick() {
    const nowMs = Date.now();
    const { pool, pace } = computeCurrentPace(nowMs);
    const cat = BubbleEngine
      ? BubbleEngine.selectClickBubbleCategory({ pace, activeBar: selectedBar })
      : 'onPace';
    const tone = cat === 'critical' ? 'critical' : pace && pace.overtimeActive ? 'overtime' : 'normal';
    renderBubbleByCategory(cat, { pool, pace, activeBar: selectedBar, tone });
  }

  // 事件绑定：热区悬停展开与自动隐藏
  function onEnterHotspot() {
    hoverInside = true;
    clearTimeout(autoHideTimer);
    if (expanded) return;
    const delayMs = Math.max(0, Number(getConfig().hoverExpandSec ?? 1) * 1000);
    clearTimeout(hoverExpandTimer);
    hoverExpandTimer = setTimeout(() => {
      if (hoverInside) setExpanded(true);
    }, delayMs);
  }

  function onLeaveHotspot() {
    hoverInside = false;
    clearTimeout(hoverExpandTimer);
    scheduleAutoHide();
  }

  petHitEl.addEventListener('pointerenter', onEnterHotspot);
  petHitEl.addEventListener('pointerleave', onLeaveHotspot);
  panelEl.addEventListener('pointerenter', () => {
    hoverInside = true;
    clearTimeout(autoHideTimer);
  });
  panelEl.addEventListener('pointerleave', onLeaveHotspot);
  bubbleEl.addEventListener('pointerenter', () => {
    bubbleHovered = true;
    clearTimeout(bubbleTimer);
  });
  bubbleEl.addEventListener('pointerleave', () => {
    bubbleHovered = false;
    scheduleBubbleAutoClose();
  });

  // 打卡拖拽与点击手势路由
  let suppressNextClick = false;

  petHitEl.addEventListener('pointerdown', (evt) => {
    if (evt && evt.button !== undefined && evt.button !== 0) return;
    const queue = getActiveCheckInQueue();
    const activeCheckIn = queue[0];
    if (!activeCheckIn) return;

    evt.preventDefault?.();
    const startX = Number(evt.clientX || 0);
    const initialPct = stageXToPct(parseFloat(petHitEl.style.left) || 0, activeCheckIn.barType);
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
  });

  petHitEl.addEventListener('pointermove', (evt) => {
    if (!dragState) return;
    const dx = Number(evt.clientX || 0) - dragState.startX;
    if (Math.abs(dx) > 3) dragState.moved = true;
    let stageLeft = 0;
    try {
      stageLeft = stageEl.getBoundingClientRect().left;
    } catch {}
    const relX = Number(evt.clientX || 0) - stageLeft;
    dragState.currentPct = stageXToPct(relX, dragState.event.barType);
    updateView();
  });

  function finishCheckInDrag() {
    if (!dragState) return;
    const finished = dragState;
    dragState = null;
    if (finished.moved) {
      suppressNextClick = true;
    }

    const { pool, pace } = computeCurrentPace();
    const bar = pace ? (finished.event.barType === 'weekly' ? pace.weekly : pace.fiveHour) : null;
    const targetPct = bar && bar.geometry ? bar.geometry.checkInTargetPct : 100;
    const trackW = Math.max(100, getTrackMetrics(finished.event.barType).width);
    const tolerance = Math.max(5, (16 / trackW) * 100);
    const matched = Engine
      ? Engine.evaluateCheckInDrop({ currentPct: finished.currentPct, targetPct, tolerancePct: tolerance }).matched
      : Math.abs(finished.currentPct - targetPct) <= tolerance;

    if (matched) {
      localRemovedCheckInIds.add(finished.event.id);
      sendBridge('checkin_completed', { eventId: finished.event.id });
      renderBubbleByCategory(
        finished.event.barType === 'weekly' ? 'weeklyResetAction' : 'fiveHourResetAction',
        { pool, pace, activeBar: finished.event.barType, tone: 'checkin' }
      );
      const fromX = pctToStageX(finished.currentPct, finished.event.barType, false);
      const fromY = getTrackMetrics(finished.event.barType).centerY;
      const destPos = getPetTargetPosition({ pace, activeBar: selectedBar, checkInEvent: getActiveCheckInQueue()[0] || null });
      startTransitionRun({
        fromX,
        fromY,
        toX: destPos.x,
        toY: destPos.y,
        onComplete: () => scheduleAutoHide(),
      });
    }
    updateView();
  }

  petHitEl.addEventListener('pointerup', finishCheckInDrag);
  petHitEl.addEventListener('pointercancel', () => {
    dragState = null;
    updateView();
  });

  petHitEl.addEventListener('click', (evt) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    if (evt && evt.target && bubbleEl.contains && bubbleEl.contains(evt.target)) {
      return;
    }

    const queue = getActiveCheckInQueue();
    if (queue.length > 0) {
      const { pool, pace } = computeCurrentPace();
      renderBubbleByCategory(
        queue[0].barType === 'weekly' ? 'weeklyResetPrompt' : 'fiveHourResetPrompt',
        { pool, pace, activeBar: queue[0].barType, tone: 'checkin' }
      );
      return;
    }

    const overtimeState = getActiveOvertimeState();
    if (overtimeState && overtimeState.strike && overtimeState.strike.active) {
      clearTimeout(clickDebounceTimer);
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

  bar5hUi.row.addEventListener('click', () => {
    if (selectedBar !== '5h') switchBar('5h');
  });
  barWeekUi.row.addEventListener('click', () => {
    if (selectedBar !== 'weekly') switchBar('weekly');
  });
  refreshBtnEl.addEventListener('click', () => {
    requestRefresh(true);
  });

  function onDocumentPointerDown(evt) {
    if (!activeBubble.open) return;
    try {
      const path = typeof evt.composedPath === 'function' ? evt.composedPath() : [];
      if (path.includes(rootEl)) return;
    } catch {}
    hideBubble();
  }

  function onVisibilityOrFocusChange() {
    paused = Boolean(document.hidden || !windowFocused);
    stageEl.setAttribute('data-paused', paused ? '1' : '0');
    if (paused) {
      stopAnimationLoop();
    } else {
      updateView();
      ensureAnimLoop();
    }
  }

  function onWindowBlur() {
    windowFocused = false;
    hideBubble();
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
    if (now - lastFrameAtMs >= 160) {
      lastFrameAtMs = now;
      spriteFrameIdx = (spriteFrameIdx + 1) % 4;
      updateView();
    } else if (transitionAnim && transitionAnim.active) {
      updateView();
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

  function findInputAnchor() {
    for (let i = 0; i < SELECTORS.length; i++) {
      try {
        const el = document.querySelector(SELECTORS[i]);
        if (el && el.getBoundingClientRect) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 40 && rect.height > 20) {
            return { el, selector: SELECTORS[i], rect };
          }
        }
      } catch {}
    }
    return null;
  }

  function syncAnchorGeometry() {
    geometryRafId = 0;
    if (destroyed) return;
    const found = findInputAnchor();
    if (!found) {
      hostAnchorEl = null;
      rootEl.style.display = 'none';
      if (lastAnchorFound !== false) {
        lastAnchorFound = false;
        sendBridge('anchor_status', { found: false });
      }
      return;
    }

    if (hostAnchorEl !== found.el) {
      hostAnchorEl = found.el;
      if (resizeObserver) {
        try {
          resizeObserver.disconnect();
          resizeObserver.observe(hostAnchorEl);
        } catch {}
      }
    }

    anchorBoxWidth = Math.max(180, Math.round(found.rect.width));
    if (getConfig().enabled !== false) {
      rootEl.style.display = 'block';
    }
    rootEl.style.left = `${Math.round(found.rect.left)}px`;
    rootEl.style.top = `${Math.round(found.rect.top)}px`;
    rootEl.style.width = `${anchorBoxWidth}px`;

    if (lastAnchorFound !== true) {
      lastAnchorFound = true;
      sendBridge('anchor_status', {
        found: true,
        selector: found.selector,
        width: anchorBoxWidth,
        top: Math.round(found.rect.top),
      });
    }
    updateView();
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
      if (prevHadStopBtn && !hasStop) {
        clearTimeout(turnDebounceTimer);
        turnDebounceTimer = setTimeout(() => {
          sendBridge('turn_completed', {});
        }, 400);
      }
      prevHadStopBtn = hasStop;
    }, 250);
  }

  function onDocumentKeyDown(evt) {
    if (!hostAnchorEl || !evt || evt.key !== 'Enter' || evt.shiftKey || evt.isComposing) return;
    try {
      const target = evt.target;
      if (target && hostAnchorEl.contains && hostAnchorEl.contains(target)) {
        sendBridge('user_message_sent', { ts: Date.now() });
      }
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
      mutationObserver = new MutationObserver(() => {
        scheduleGeometrySync();
        scheduleModelAndTurnCheck();
        if (settingsPanel) settingsPanel.sync(state, { theme: lastTheme });
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: false,
      });
    }

    G.addEventListener('resize', scheduleGeometrySync, { passive: true });
    G.addEventListener('scroll', scheduleGeometrySync, { passive: true, capture: true });
    G.addEventListener('blur', onWindowBlur);
    G.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocusChange);
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('keydown', onDocumentKeyDown, true);

    if (!settingsPanel && SettingsPanelMod && typeof SettingsPanelMod.createSettingsPanel === 'function') {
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
      paused,
      theme: lastTheme,
      petState: petHitEl.getAttribute('data-pet-state') || 'idle',
      bubbleOpen: activeBubble.open,
      bubbleText: activeBubble.text,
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
    clearTimeout(bubbleTimer);
    clearTimeout(clickDebounceTimer);
    clearTimeout(modelDebounceTimer);
    clearTimeout(turnDebounceTimer);
    clearTimeout(shakeTimer);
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
      G.removeEventListener('blur', onWindowBlur);
      G.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocusChange);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      document.removeEventListener('keydown', onDocumentKeyDown, true);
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

  G[GLOBAL_KEY] = {
    version: boot.version || '0.1.0',
    bundleHash: boot.bundleHash || '',
    updateState,
    requestRefresh,
    notifyTurnCompleted,
    setExpanded,
    switchBar,
    showBubble,
    hideBubble,
    getDiagnostics,
    teardown,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
