import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { COLOR_SCHEME_IDS, PLUGIN_NAME, PLUGIN_VERSION, normalizePeakHoursSlot } from '../shared/constants.mjs';
import { readJsonSafeSync, redactSecretText, writeFileAtomicSync } from '../shared/fs-safe.mjs';
import { DEFAULT_LOCALE, normalizeLocale, t } from '../shared/i18n.mjs';
import { bundleI18nSource } from '../cdp/bundle.mjs';
import { createDataStore, resolveDefaultDataDir } from '../store/data-store.mjs';
import { createLanguageServerClient } from '../quota/ls-rpc.mjs';
import { detectModelPoolFromText } from '../quota/parser.mjs';
import { createQuotaCollector } from '../quota/collector.mjs';
import { createCdpInjector } from '../cdp/injector.mjs';
import {
  acknowledgeExtraResetNotice,
  buildWeeklyTrackingByPool,
  completeActiveCheckIn,
  createEmptyOvertimeState,
  createFiveHourAnchor,
  detectExtraWeeklyResets,
  detectQuotaResets,
  endOvertimeEarly,
  enqueueCheckIns,
  enqueueExtraResetNotices,
  evaluateBurnForecastOnTurnComplete,
  evaluatePoolPace,
  evaluateSleepStrike,
  getActiveExemptRanges,
  hydrateBurnForecastSessions,
  parseTimeOfDayMinutes,
  reconcileOvertimeState,
  recordBurnForecastQuestionStart,
  recordQuotaSample,
  registerStrikeClick,
  DEFAULT_FALLBACK_K,
  resetAllCalibration,
  resetPoolCalibration,
  serializeBurnForecastSessions,
  syncBurnForecastPoolWindow,
} from '../engine/index.mjs';
import * as defaultUpdater from '../updater/github-updater.mjs';
import * as defaultShortcutGuard from '../updater/shortcut-guard.mjs';
import { createLocalHttpServer } from './http-server.mjs';
import { renderSettingsPageHtml } from './settings-ui.mjs';

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * 校验并钳位来自前端 Settings 或 HTTP API 的配置补丁。
 */
export function sanitizeConfigPatch(rawPatch) {
  if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) return {};
  const patch = {};

  if (typeof rawPatch.locale === 'string' && rawPatch.locale.trim()) {
    patch.locale = normalizeLocale(rawPatch.locale);
  }
  if (typeof rawPatch.enabled === 'boolean') patch.enabled = rawPatch.enabled;
  if (rawPatch.defaultBar === '5h' || rawPatch.defaultBar === 'weekly') {
    patch.defaultBar = rawPatch.defaultBar;
  }
  if (rawPatch.autoHideSec !== undefined) {
    patch.autoHideSec = Number(clampNum(rawPatch.autoHideSec, 0, 60, 1).toFixed(2));
  }
  if (rawPatch.hoverExpandSec !== undefined) {
    patch.hoverExpandSec = Number(clampNum(rawPatch.hoverExpandSec, 0, 10, 1).toFixed(2));
  }
  if (rawPatch.soundVolume !== undefined) {
    patch.soundVolume = Math.round(clampNum(rawPatch.soundVolume, 0, 100, 60));
  }
  if (rawPatch.overtimeExemptMode === 'from_activation' || rawPatch.overtimeExemptMode === 'full_night') {
    patch.overtimeExemptMode = rawPatch.overtimeExemptMode;
  }
  if (rawPatch.barDirection === 'standard' || rawPatch.barDirection === 'right_aligned') {
    patch.barDirection = rawPatch.barDirection;
  }
  if (rawPatch.fiveHourMode === 'smart' || rawPatch.fiveHourMode === 'independent') {
    patch.fiveHourMode = rawPatch.fiveHourMode;
  }
  if (typeof rawPatch.checkInEnabled === 'boolean') {
    patch.checkInEnabled = rawPatch.checkInEnabled;
  }
  if (typeof rawPatch.resetSparklesEnabled === 'boolean') {
    patch.resetSparklesEnabled = rawPatch.resetSparklesEnabled;
  }
  if (typeof rawPatch.burnForecastEnabled === 'boolean') {
    patch.burnForecastEnabled = rawPatch.burnForecastEnabled;
  }
  if (typeof rawPatch.powerSaveMode === 'boolean') {
    patch.powerSaveMode = rawPatch.powerSaveMode;
  }
  if (rawPatch.featureTipsSeen !== undefined) {
    const num = Number(rawPatch.featureTipsSeen);
    patch.featureTipsSeen = Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
  }
  if (
    rawPatch.statusPillMode === 'off' ||
    rawPatch.statusPillMode === 'compact' ||
    rawPatch.statusPillMode === 'full'
  ) {
    patch.statusPillMode = rawPatch.statusPillMode;
  } else if (typeof rawPatch.showStatusPill === 'boolean') {
    patch.statusPillMode = rawPatch.showStatusPill ? 'full' : 'off';
  }
  if (rawPatch.lowQuotaThresholdPct !== undefined) {
    patch.lowQuotaThresholdPct = Math.round(clampNum(rawPatch.lowQuotaThresholdPct, 0, 50, 10));
  }

  if (rawPatch.sleep && typeof rawPatch.sleep === 'object') {
    const sleep = {};
    if (typeof rawPatch.sleep.enabled === 'boolean') sleep.enabled = rawPatch.sleep.enabled;
    if (typeof rawPatch.sleep.start === 'string' && parseTimeOfDayMinutes(rawPatch.sleep.start, null) !== null) {
      sleep.start = rawPatch.sleep.start.trim();
    }
    if (typeof rawPatch.sleep.end === 'string' && parseTimeOfDayMinutes(rawPatch.sleep.end, null) !== null) {
      sleep.end = rawPatch.sleep.end.trim();
    }
    if (Object.keys(sleep).length > 0) patch.sleep = sleep;
  }

  if (rawPatch.peakHours && typeof rawPatch.peakHours === 'object' && !Array.isArray(rawPatch.peakHours)) {
    const peakHours = {};
    if (typeof rawPatch.peakHours.enabled === 'boolean') {
      peakHours.enabled = rawPatch.peakHours.enabled;
    }
    if (rawPatch.peakHours.quotaSharePct !== undefined) {
      peakHours.quotaSharePct = Math.round(clampNum(rawPatch.peakHours.quotaSharePct, 0, 100, 50));
    }
    if (Array.isArray(rawPatch.peakHours.slots)) {
      const slots = [];
      for (let i = 0; i < rawPatch.peakHours.slots.length && slots.length < 24; i++) {
        const slot = normalizePeakHoursSlot(rawPatch.peakHours.slots[i]);
        if (slot) slots.push(slot);
      }
      peakHours.slots = slots;
    }
    if (Object.keys(peakHours).length > 0) patch.peakHours = peakHours;
  }

  if (rawPatch.theme && typeof rawPatch.theme === 'object') {
    const theme = {};
    if (typeof rawPatch.theme.colorScheme === 'string' && COLOR_SCHEME_IDS.includes(rawPatch.theme.colorScheme)) {
      theme.colorScheme = rawPatch.theme.colorScheme;
    }
    if (typeof rawPatch.theme.followHostTheme === 'boolean') {
      theme.followHostTheme = rawPatch.theme.followHostTheme;
    }
    if (typeof rawPatch.theme.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawPatch.theme.accentColor.trim())) {
      theme.accentColor = rawPatch.theme.accentColor.trim();
    }
    if (rawPatch.theme.opacity !== undefined) {
      theme.opacity = Number(clampNum(rawPatch.theme.opacity, 0.3, 1, 1).toFixed(2));
    }
    if (rawPatch.theme.compactBarOpacity !== undefined) {
      theme.compactBarOpacity = Number(clampNum(rawPatch.theme.compactBarOpacity, 0, 1, 0.75).toFixed(2));
    }
    if (Object.keys(theme).length > 0) patch.theme = theme;
  }

  if (rawPatch.timeBar && typeof rawPatch.timeBar === 'object') {
    const timeBar = {};
    if (typeof rawPatch.timeBar.enabled === 'boolean') {
      timeBar.enabled = rawPatch.timeBar.enabled;
    }
    if (typeof rawPatch.timeBar.syncWithQuotaBar === 'boolean') {
      timeBar.syncWithQuotaBar = rawPatch.timeBar.syncWithQuotaBar;
    }
    if (typeof rawPatch.timeBar.customColorEnabled === 'boolean') {
      timeBar.customColorEnabled = rawPatch.timeBar.customColorEnabled;
    }
    if (
      typeof rawPatch.timeBar.customColor === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(rawPatch.timeBar.customColor.trim())
    ) {
      timeBar.customColor = rawPatch.timeBar.customColor.trim().toUpperCase();
    }
    if (rawPatch.timeBar.opacity !== undefined) {
      timeBar.opacity = Number(clampNum(rawPatch.timeBar.opacity, 0, 1, 0).toFixed(2));
    }
    if (
      rawPatch.timeBar.dynamicColorMode === 'off' ||
      rawPatch.timeBar.dynamicColorMode === 'status' ||
      rawPatch.timeBar.dynamicColorMode === 'time'
    ) {
      timeBar.dynamicColorMode = rawPatch.timeBar.dynamicColorMode;
    }
    if (rawPatch.timeBar.alertThresholdPct !== undefined) {
      timeBar.alertThresholdPct = Math.round(clampNum(rawPatch.timeBar.alertThresholdPct, 0, 50, 10));
    }
    if (Object.keys(timeBar).length > 0) patch.timeBar = timeBar;
  }

  if (rawPatch.pet && typeof rawPatch.pet === 'object') {
    const pet = {};
    if (rawPatch.pet.sizePx !== undefined) {
      const n = Number(rawPatch.pet.sizePx);
      if (Number.isFinite(n)) {
        pet.sizePx = n <= 0 ? 0 : Math.round(clampNum(n, 20, 72, 32));
      }
    }
    if (typeof rawPatch.pet.spritePath === 'string') {
      pet.spritePath = rawPatch.pet.spritePath.trim().slice(0, 512);
    }
    if (rawPatch.pet.stretchBodyTop !== undefined) {
      if (rawPatch.pet.stretchBodyTop === null || rawPatch.pet.stretchBodyTop === '') {
        pet.stretchBodyTop = null;
      } else {
        const n = Number(rawPatch.pet.stretchBodyTop);
        if (Number.isFinite(n)) {
          pet.stretchBodyTop = Math.round(clampNum(n, 0.05, 0.9, 0.45) * 1000) / 1000;
        }
      }
    }
    if (rawPatch.pet.stretchBodyBottom !== undefined) {
      if (rawPatch.pet.stretchBodyBottom === null || rawPatch.pet.stretchBodyBottom === '') {
        pet.stretchBodyBottom = null;
      } else {
        const n = Number(rawPatch.pet.stretchBodyBottom);
        if (Number.isFinite(n)) {
          pet.stretchBodyBottom = Math.round(clampNum(n, 0.12, 0.98, 0.88) * 1000) / 1000;
        }
      }
    }
    if (
      typeof pet.stretchBodyTop === 'number' &&
      typeof pet.stretchBodyBottom === 'number' &&
      pet.stretchBodyBottom - pet.stretchBodyTop < 0.08
    ) {
      pet.stretchBodyBottom = Math.min(0.98, Math.round((pet.stretchBodyTop + 0.08) * 1000) / 1000);
      if (pet.stretchBodyBottom - pet.stretchBodyTop < 0.08) {
        pet.stretchBodyTop = Math.max(0.05, Math.round((pet.stretchBodyBottom - 0.08) * 1000) / 1000);
      }
    }
    if (Object.keys(pet).length > 0) patch.pet = pet;
  }

  if (rawPatch.paceMarker && typeof rawPatch.paceMarker === 'object') {
    const paceMarker = {};
    if (rawPatch.paceMarker.sizePx !== undefined) {
      const n = Number(rawPatch.paceMarker.sizePx);
      if (Number.isFinite(n)) {
        paceMarker.sizePx = n <= 0 ? 0 : Math.round(clampNum(n, 5, 28, 12));
      }
    }
    if (typeof rawPatch.paceMarker.imagePath === 'string') {
      paceMarker.imagePath = rawPatch.paceMarker.imagePath.trim().slice(0, 512);
    }
    if (
      typeof rawPatch.paceMarker.color === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(rawPatch.paceMarker.color.trim())
    ) {
      paceMarker.color = rawPatch.paceMarker.color.trim();
    }
    if (Object.keys(paceMarker).length > 0) patch.paceMarker = paceMarker;
  }

  if (rawPatch.bubble && typeof rawPatch.bubble === 'object') {
    const bubble = {};
    if (rawPatch.bubble.autoCloseSec !== undefined) {
      bubble.autoCloseSec = Math.round(clampNum(rawPatch.bubble.autoCloseSec, 0, 20, 5));
    }
    if (rawPatch.bubble.lines && typeof rawPatch.bubble.lines === 'object') {
      const lines = {};
      for (const [k, v] of Object.entries(rawPatch.bubble.lines)) {
        if (!Array.isArray(v)) continue;
        const cleaned = v.map((item) => String(item || '').trim().slice(0, 240)).filter(Boolean).slice(0, 20);
        if (cleaned.length > 0) lines[k] = cleaned;
      }
      if (Object.keys(lines).length > 0) bubble.lines = lines;
    }
    if (Object.keys(bubble).length > 0) patch.bubble = bubble;
  }

  if (rawPatch.updater && typeof rawPatch.updater === 'object') {
    const updater = {};
    if (typeof rawPatch.updater.autoCheckOnStartup === 'boolean') {
      updater.autoCheckOnStartup = rawPatch.updater.autoCheckOnStartup;
    }
    if (typeof rawPatch.updater.repo === 'string') {
      const trimmed = rawPatch.updater.repo.trim();
      if (!trimmed) {
        updater.repo = '';
      } else {
        const parsed = defaultUpdater.parseGitHubRepo(trimmed);
        if (parsed) updater.repo = parsed.slug;
      }
    }
    if (Object.keys(updater).length > 0) patch.updater = updater;
  }

  return patch;
}

function isPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

/**
 * 校验 PID 是否确实属于 agy-paw-pace 守护进程，避免系统重启后 PID 被其他进程复用导致假死锁。
 */
function isOurDaemonPid(pid) {
  const num = Number(pid);
  if (!isPidAlive(num)) return false;
  if (num === process.pid) return true;

  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${num}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 2000,
      }).trim();
      if (!out || /^INFO:/i.test(out)) return false;
      const firstLine = out.split(/\r?\n/)[0] || '';
      const match = firstLine.match(/^"([^"]+)"/);
      const imageName = match ? match[1].toLowerCase() : '';
      if (imageName && imageName !== 'node.exe') {
        return false;
      }
      if (imageName === 'node.exe') {
        try {
          const cmdLine = execFileSync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `(Get-CimInstance Win32_Process -Filter "ProcessId=${num}").CommandLine`,
            ],
            { encoding: 'utf8', windowsHide: true, timeout: 3000 }
          ).trim();
          if (cmdLine && !/paw-pace|main\.mjs|--test/i.test(cmdLine)) {
            return false;
          }
        } catch {}
      }
      return true;
    }

    const cmdLine = execFileSync('ps', ['-p', String(num), '-o', 'args='], {
      encoding: 'utf8',
      timeout: 2000,
    }).trim();
    if (!cmdLine) return false;
    if (!/\bnode\b/i.test(cmdLine)) return false;
    if (!/paw-pace|main\.mjs|--test/i.test(cmdLine)) return false;
    return true;
  } catch {
    return true;
  }
}

/**
 * 创建 agy-paw-pace Sidecar 守护进程（编排数据存储、额度采集、CDP 注入与本地 HTTP 服务）。
 */
export function createPawPaceDaemon({
  pluginRoot,
  dataDir,
  env = process.env,
  httpPort = 0,
  cdpPort = null,
  enableCdp = true,
  enableHttp = true,
  lsClient: customLsClient,
  cdpInjector: customCdpInjector = null,
  updater = defaultUpdater,
  shortcutGuard = defaultShortcutGuard,
  onRestartRequested = null,
  onUninstallCompleted = null,
  allowRemovePluginRoot = false,
  autoCheckDelayMs = 3000,
  logger = console,
} = {}) {
  const store = createDataStore({ pluginRoot, dataDir, env });
  const lsClient = customLsClient || createLanguageServerClient({ env });
  const authToken = crypto.randomBytes(24).toString('hex');

  let running = false;
  let startedAtMs = 0;
  let httpServer = null;
  let cdpInjector = null;
  let signalsRegistered = false;
  let autoCheckTimer = null;
  let checkInQueue = [];
  let autoCheckInEvents = [];
  let hadOfflineGap = false;
  let strikeNoticeId = '';
  let selectedBar = '5h';
  let selectedTimeBar = '5h';
  const suspendedActiveTurnByWindow = new Map();
  let burnForecastSessionsByPool = new Map();
  let pendingBurnForecast = null;
  let updateState = null;

  function persistBurnForecastSessions() {
    store.saveState({
      burnForecastSessionsByPool: serializeBurnForecastSessions(burnForecastSessionsByPool),
    });
  }

  function hydratePersistedBurnForecastSessions(nowMs = Date.now()) {
    const st = store.getState();
    burnForecastSessionsByPool = hydrateBurnForecastSessions(
      st && st.burnForecastSessionsByPool ? st.burnForecastSessionsByPool : {},
      nowMs
    );
  }

  function findActivePoolInSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.pools) || snapshot.pools.length === 0) return null;
    const activePoolId = store.getState().activePoolId || 'gemini';
    return snapshot.pools.find((p) => p && p.poolId === activePoolId) || snapshot.pools[0] || null;
  }

  function buildForecastRuntimeContext(nowMs) {
    const cfg = store.getConfig();
    const st = store.getState();
    const ot = st.overtimeState || createEmptyOvertimeState();
    const reconciled = reconcileOvertimeState(ot, nowMs, cfg.sleep);
    const exemptRanges = getActiveExemptRanges(reconciled.state, nowMs);
    return {
      enabled: cfg.burnForecastEnabled !== false,
      sleepOptions: { sleep: cfg.sleep || { enabled: false }, exemptRanges, peakHours: cfg.peakHours || null },
      strikeActive: Boolean(reconciled.state.strike && reconciled.state.strike.active),
      hasDaemonError: Boolean(collector.getLastError()),
    };
  }

  function recordActivePoolForecastQuestionStart(nowMs = Date.now()) {
    const snapshot = collector.getCachedSnapshot();
    const pool = findActivePoolInSnapshot(snapshot);
    if (!pool || !pool.poolId) return;
    const ctx = buildForecastRuntimeContext(nowMs);
    const res = recordBurnForecastQuestionStart({
      sessionsByPool: burnForecastSessionsByPool,
      poolId: pool.poolId,
      pool,
      nowMs,
      enabled: ctx.enabled,
      strikeActive: ctx.strikeActive,
      hasDaemonError: ctx.hasDaemonError,
    });
    if (res && res.started) {
      persistBurnForecastSessions();
    }
  }

  function evaluateActivePoolForecastAfterTurn(snapshot, nowMs = Date.now()) {
    const pool = findActivePoolInSnapshot(snapshot);
    if (!pool || !pool.poolId) return false;
    const ctx = buildForecastRuntimeContext(nowMs);
    const res = evaluateBurnForecastOnTurnComplete({
      sessionsByPool: burnForecastSessionsByPool,
      poolId: pool.poolId,
      pool,
      activeBar: selectedBar,
      enabled: ctx.enabled,
      sleepOptions: ctx.sleepOptions,
      nowMs,
      strikeActive: ctx.strikeActive,
      hasDaemonError: ctx.hasDaemonError,
    });
    if (res && (res.triggered || res.reset || res.reason !== 'inactive' && res.reason !== 'suppressed' && res.reason !== 'invalid')) {
      persistBurnForecastSessions();
    }
    if (res && res.triggered && res.forecast) {
      pendingBurnForecast = {
        id: `bf_${crypto.randomBytes(6).toString('hex')}`,
        ...res.forecast,
      };
      return true;
    }
    return false;
  }

  function hydratePersistedBarSelections() {
    const cfg = store.getConfig();
    const st = store.getState();
    const cfgBar = cfg && cfg.defaultBar === 'weekly' ? 'weekly' : '5h';
    selectedBar = st && (st.selectedBar === '5h' || st.selectedBar === 'weekly') ? st.selectedBar : cfgBar;
    const syncWithQuota = Boolean(cfg && cfg.timeBar && cfg.timeBar.syncWithQuotaBar === true);
    if (syncWithQuota) {
      selectedTimeBar = selectedBar;
    } else {
      selectedTimeBar =
        st && (st.selectedTimeBar === '5h' || st.selectedTimeBar === 'weekly')
          ? st.selectedTimeBar
          : selectedBar;
    }
  }
  let shortcutStatus = null;

  function processSnapshotUpdate(snapshot, prevSnapshot) {
    if (!snapshot || !Array.isArray(snapshot.pools)) return;
    const nowMs = snapshot.fetchedAtMs || Date.now();
    const config = store.getConfig();
    let calDoc = store.getCalibration();
    let calChanged = false;
    let forecastSessionsChanged = false;
    if (snapshot && Array.isArray(snapshot.pools)) {
      for (const pool of snapshot.pools) {
        if (!pool || !pool.poolId) continue;
        const syncRes = syncBurnForecastPoolWindow({
          sessionsByPool: burnForecastSessionsByPool,
          poolId: pool.poolId,
          pool,
          nowMs,
        });
        if (syncRes.reset || syncRes.consumed) {
          forecastSessionsChanged = true;
        }
        if (syncRes.reset && pendingBurnForecast && pendingBurnForecast.poolId === pool.poolId) {
          pendingBurnForecast = null;
        }
      }
    }

    const persistentState = store.getState();
    const anchorsByPool = { ...(persistentState.anchorsByPool || {}) };
    const prevPersistedWeekly = persistentState.lastWeeklyByPool || {};
    const prevWeeklyByPool = { ...prevPersistedWeekly };
    if (prevSnapshot && Array.isArray(prevSnapshot.pools)) {
      for (const prevPool of prevSnapshot.pools) {
        if (!prevPool || !prevPool.poolId || !prevPool.weekly || prevPool.weekly.disabled) continue;
        const rem = Number(prevPool.weekly.remainingPct);
        if (!Number.isFinite(rem)) continue;
        prevWeeklyByPool[prevPool.poolId] = {
          resetMs: Number(prevPool.weekly.resetMs || 0),
          remainingPct: rem,
          updatedAtMs: Number(prevSnapshot.fetchedAtMs || nowMs),
        };
      }
    }
    let pendingExtraResetNotices = Array.isArray(persistentState.pendingExtraResetNotices)
      ? persistentState.pendingExtraResetNotices.map((item) => ({ ...item }))
      : [];
    let stateChanged = false;

    // 无论离线还是在线，只要在原定周刷新时间尚未结束时出现时间和剩余额度回满，均触发额外重置提醒
    const extraResetEvents = detectExtraWeeklyResets({
      prevWeeklyByPool,
      nextSnapshot: snapshot,
      nowMs,
    });
    if (extraResetEvents.length > 0) {
      const enqExtra = enqueueExtraResetNotices(pendingExtraResetNotices, extraResetEvents);
      if (enqExtra.added.length > 0) {
        pendingExtraResetNotices = enqExtra.queue;
        stateChanged = true;
      }
    }

    const nextWeeklyByPool = buildWeeklyTrackingByPool(prevWeeklyByPool, snapshot, nowMs);
    if (JSON.stringify(nextWeeklyByPool) !== JSON.stringify(prevPersistedWeekly)) {
      stateChanged = true;
    }

    let workDetected = false;
    if (prevSnapshot && prevSnapshot.poolsById) {
      for (const nextPool of snapshot.pools) {
        const prevPool = prevSnapshot.poolsById[nextPool.poolId];
        if (!prevPool) continue;

        const prev5 = prevPool.fiveHour?.remainingPct;
        const next5 = nextPool.fiveHour?.remainingPct;
        const prevWk = prevPool.weekly?.remainingPct;
        const nextWk = nextPool.weekly?.remainingPct;
        if (
          (Number.isFinite(prev5) && Number.isFinite(next5) && prev5 - next5 > 1e-6) ||
          (Number.isFinite(prevWk) && Number.isFinite(nextWk) && prevWk - nextWk > 1e-6)
        ) {
          workDetected = true;
        }

        const prevPoolCal = calDoc.pools && calDoc.pools[nextPool.poolId];
        const prevRejected = Number(prevPoolCal && prevPoolCal.rejectedCount) || 0;
        const sampleRes = recordQuotaSample(calDoc, prevPool, nextPool, { nowMs });
        calDoc = sampleRes.calibration;
        const nextRejected = Number(sampleRes.poolCalibration && sampleRes.poolCalibration.rejectedCount) || 0;
        if (sampleRes.accepted || nextRejected !== prevRejected) {
          calChanged = true;
        }
      }
    }

    if (calChanged) {
      store.saveCalibration(calDoc);
    }

    const isWindowOnline = Boolean(cdpInjector && cdpInjector.getStatus().attachedCount > 0);
    if (!isWindowOnline) {
      hadOfflineGap = true;
    } else if (hadOfflineGap) {
      // 窗口刚从离线恢复上线：本帧仅用于刷新基准快照，不补触发离线期间发生的重置打卡
      hadOfflineGap = false;
    } else if (prevSnapshot && config.checkInEnabled !== false) {
      const resetEvents = detectQuotaResets({
        prevSnapshot,
        nextSnapshot: snapshot,
        isWindowOnline: true,
        nowMs,
      });
      if (resetEvents.length > 0) {
        const enqueued = enqueueCheckIns(checkInQueue, resetEvents, {
          checkInEnabled: true,
        });
        checkInQueue = enqueued.queue;
      }
    }

    const prevOvertimeState = persistentState.overtimeState || createEmptyOvertimeState();
    const hasPendingCheckIn = checkInQueue.length > 0;
    const strikeEval =
      workDetected && !hasPendingCheckIn
        ? evaluateSleepStrike({
            overtimeState: prevOvertimeState,
            nowMs,
            sleepConfig: config.sleep,
            workDetected: true,
          })
        : reconcileOvertimeState(prevOvertimeState, nowMs, config.sleep);

    if (strikeEval.triggeredFirstTime && strikeEval.state.strike) {
      strikeNoticeId = `${strikeEval.state.strike.cycleKey}:${strikeEval.state.strike.triggeredAtMs}`;
    } else if (!strikeEval.state.strike || !strikeEval.state.strike.active) {
      strikeNoticeId = '';
    }

    if (JSON.stringify(strikeEval.state) !== JSON.stringify(prevOvertimeState)) {
      stateChanged = true;
    }

    for (const pool of snapshot.pools) {
      const fiveHour = pool.fiveHour;
      const poolCal = calDoc.pools && calDoc.pools[pool.poolId];
      const isCalibrated = Boolean(poolCal && poolCal.status === 'calibrated' && poolCal.k > 0);
      const kPool = isCalibrated ? poolCal.k : DEFAULT_FALLBACK_K;

      if (!fiveHour || fiveHour.unactivated || !fiveHour.resetMs) {
        if (anchorsByPool[pool.poolId]) {
          delete anchorsByPool[pool.poolId];
          stateChanged = true;
        }
        continue;
      }

      const existing = anchorsByPool[pool.poolId];
      if (!existing || Number(existing.reset5hMs) !== Number(fiveHour.resetMs)) {
        const created = createFiveHourAnchor({
          fiveHourBucket: fiveHour,
          weeklyBucket: pool.weekly,
          nowMs,
          kPool,
          isCalibrated,
        });
        if (created) {
          anchorsByPool[pool.poolId] = created;
          stateChanged = true;
        }
      }
    }

    if (stateChanged || forecastSessionsChanged) {
      store.saveState({
        anchorsByPool,
        overtimeState: strikeEval.state,
        lastWeeklyByPool: nextWeeklyByPool,
        pendingExtraResetNotices,
        ...(forecastSessionsChanged
          ? { burnForecastSessionsByPool: serializeBurnForecastSessions(burnForecastSessionsByPool) }
          : {}),
      });
    }
  }

  const collector = createQuotaCollector({
    lsClient,
    logger,
    onSnapshot: async (snapshot, prevSnapshot) => {
      processSnapshotUpdate(snapshot, prevSnapshot);
      if (cdpInjector) {
        await cdpInjector.broadcastState(buildPublicState(snapshot));
      }
    },
  });

  function buildPublicState(snapshotOverride = undefined, nowMs = Date.now()) {
    const config = store.getConfig();
    const calibration = store.getCalibration();
    const persistentState = store.getState();
    const quota = snapshotOverride !== undefined ? snapshotOverride : collector.getCachedSnapshot();
    const overtimeState = persistentState.overtimeState || createEmptyOvertimeState();
    const anchorsByPool = persistentState.anchorsByPool || {};

    const paceByPool = {};
    if (quota && Array.isArray(quota.pools)) {
      for (const pool of quota.pools) {
        paceByPool[pool.poolId] = evaluatePoolPace({
          pool,
          calibrationPool: calibration.pools ? calibration.pools[pool.poolId] : null,
          config,
          overtimeState,
          fiveHourAnchor: anchorsByPool[pool.poolId] || null,
          nowMs,
        });
      }
    }

    return {
      plugin: PLUGIN_NAME,
      version: PLUGIN_VERSION,
      activePoolId: persistentState.activePoolId || 'gemini',
      config,
      calibration,
      quota,
      anchorsByPool,
      paceByPool,
      overtimeState,
      strikeNoticeId,
      checkInQueue: checkInQueue.map((item) => ({ ...item })),
      autoCheckInEvents: autoCheckInEvents.map((item) => ({ ...item })),
      extraResetNotices: (Array.isArray(persistentState.pendingExtraResetNotices)
        ? persistentState.pendingExtraResetNotices
        : []
      ).map((item) => ({ ...item })),
      pendingBurnForecast: pendingBurnForecast
        ? { ...pendingBurnForecast, vars: { ...(pendingBurnForecast.vars || {}) } }
        : null,
      selectedBar,
      selectedTimeBar,
      deployMode: updater.detectDeployMode(store.getPaths().pluginRoot),
      updateState,
      shortcutStatus,
      cooldown: collector.getCooldownStatus({
        accountKey: (quota && quota.accountKey) || 'default',
        windowId: 'main',
      }),
      lastError: collector.getLastError(),
      cdp: cdpInjector ? cdpInjector.getStatus() : { running: false, attachedCount: 0, targets: [] },
    };
  }

  function handleBridgeMessage(msg) {
    if (!msg || !msg.type) return;
    const windowId = msg.targetId || 'main';
    const currentSnapshot = collector.getCachedSnapshot();
    const accountKey = (currentSnapshot && currentSnapshot.accountKey) || 'default';

    if (msg.type === 'hello') {
      if (msg.payload && msg.payload.modelText) {
        const nextPool = detectModelPoolFromText(msg.payload.modelText, store.getState().activePoolId || 'gemini');
        store.saveState({ activePoolId: nextPool });
      }
      if (cdpInjector) {
        cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      }
      return;
    }

    if (msg.type === 'model_changed') {
      const prevPool = store.getState().activePoolId || 'gemini';
      const nextPool = detectModelPoolFromText(msg.payload?.modelText, prevPool);
      store.saveState({ activePoolId: nextPool });
      if (nextPool !== prevPool && pendingBurnForecast && pendingBurnForecast.poolId !== nextPool) {
        pendingBurnForecast = null;
      }
      collector
        .refresh({ forceRefresh: false, reason: 'model_switch', accountKey, windowId })
        .catch(() => {});
      return;
    }

    if (msg.type === 'turn_active_refresh') {
      const turnId =
        msg.payload && msg.payload.turnId !== undefined && msg.payload.turnId !== null
          ? String(msg.payload.turnId)
          : 'active';
      if (suspendedActiveTurnByWindow.get(windowId) === turnId) {
        return;
      }
      collector
        .refresh({ forceRefresh: false, reason: 'turn_active', accountKey, windowId })
        .then((res) => {
          if (!res || !res.ok) {
            suspendedActiveTurnByWindow.set(windowId, turnId);
          }
        })
        .catch(() => {
          suspendedActiveTurnByWindow.set(windowId, turnId);
        });
      return;
    }

    if (msg.type === 'turn_started') {
      const nowMs = Number(msg.payload?.ts) || Date.now();
      recordActivePoolForecastQuestionStart(nowMs);
      return;
    }

    if (msg.type === 'turn_completed') {
      suspendedActiveTurnByWindow.delete(windowId);
      collector
        .refresh({ forceRefresh: false, reason: 'turn_end', accountKey, windowId, maxAgeMs: 0 })
        .then((res) => {
          const snap = (res && res.snapshot) || collector.getCachedSnapshot();
          if (evaluateActivePoolForecastAfterTurn(snap, Date.now()) && cdpInjector) {
            cdpInjector.broadcastState(buildPublicState()).catch(() => {});
          }
        })
        .catch(() => {});
      return;
    }

    if (msg.type === 'request_refresh') {
      collector
        .refresh({
          forceRefresh: Boolean(msg.payload?.force),
          reason: 'manual',
          accountKey,
          windowId,
        })
        .then((res) => {
          if (res && res.ok) {
            suspendedActiveTurnByWindow.delete(windowId);
          }
        })
        .catch(() => {});
      return;
    }

    if (msg.type === 'bar_switched') {
      if (msg.payload && (msg.payload.barType === '5h' || msg.payload.barType === 'weekly')) {
        selectedBar = msg.payload.barType;
        const cfg = store.getConfig();
        const syncWithQuota = Boolean(cfg && cfg.timeBar && cfg.timeBar.syncWithQuotaBar === true);
        if (syncWithQuota) {
          selectedTimeBar = selectedBar;
        }
        store.saveConfig({ defaultBar: selectedBar });
        store.saveState({ selectedBar, selectedTimeBar });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'time_bar_switched') {
      if (msg.payload && (msg.payload.barType === '5h' || msg.payload.barType === 'weekly')) {
        selectedTimeBar = msg.payload.barType;
        store.saveState({ selectedTimeBar });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'checkin_completed') {
      const clearAll = msg.payload?.clearAll !== false;
      const completedRes = completeActiveCheckIn(checkInQueue, msg.payload?.eventId || null, { clearAll });
      checkInQueue = completedRes.queue;
      if (cdpInjector) {
        cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      }
      return;
    }

    if (msg.type === 'extra_reset_acked') {
      const st = store.getState();
      const ackRes = acknowledgeExtraResetNotice(st.pendingExtraResetNotices, msg.payload?.eventId || null);
      if (ackRes.removed) {
        store.saveState({ pendingExtraResetNotices: ackRes.queue });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'burn_forecast_acked') {
      const targetId = msg.payload?.eventId || null;
      if (pendingBurnForecast && (!targetId || pendingBurnForecast.id === targetId)) {
        pendingBurnForecast = null;
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'feature_tips_seen') {
      const nextVal = Number(msg.payload?.value);
      const val = Number.isFinite(nextVal) && nextVal > 0 ? Math.trunc(nextVal) : 1;
      const cfg = store.getConfig();
      if (Number(cfg.featureTipsSeen || 0) !== val) {
        store.saveConfig({ featureTipsSeen: val });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'user_message_sent') {
      const nowMs = Number(msg.payload?.ts) || Date.now();
      recordActivePoolForecastQuestionStart(nowMs);
      if (checkInQueue.length > 0) {
        return;
      }
      const cfg = store.getConfig();
      const prevState = store.getState();
      const prevOt = prevState.overtimeState || createEmptyOvertimeState();
      const res = evaluateSleepStrike({
        overtimeState: prevOt,
        nowMs,
        sleepConfig: cfg.sleep,
        workDetected: true,
      });
      if (res.triggeredFirstTime && res.state.strike) {
        strikeNoticeId = `${res.state.strike.cycleKey}:${res.state.strike.triggeredAtMs}`;
      }
      if (JSON.stringify(res.state) !== JSON.stringify(prevOt)) {
        store.saveState({ overtimeState: res.state });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'strike_click') {
      const nowMs = Number(msg.payload?.ts) || Date.now();
      const cfg = store.getConfig();
      const st = store.getState();
      const calDoc = store.getCalibration();
      const snapshot = collector.getCachedSnapshot();
      const prevOt = st.overtimeState || createEmptyOvertimeState();
      const anchorsByPool = { ...(st.anchorsByPool || {}) };
      const currentVirtualWeekByPool = {};
      const currentVirtual5hByPool = {};

      if (snapshot && Array.isArray(snapshot.pools)) {
        for (const pool of snapshot.pools) {
          const pace = evaluatePoolPace({
            pool,
            calibrationPool: calDoc.pools ? calDoc.pools[pool.poolId] : null,
            config: cfg,
            overtimeState: prevOt,
            fiveHourAnchor: anchorsByPool[pool.poolId] || null,
            nowMs,
          });
          if (pace.weekly.valid && pace.weekly.resetMs > 0) {
            currentVirtualWeekByPool[pool.poolId] = {
              weekResetMs: pace.weekly.resetMs,
              virtualPct: pace.weekly.virtualPct,
            };
          }
          if (pace.fiveHour.activated) {
            currentVirtual5hByPool[pool.poolId] = pace.fiveHour.virtualPct;
          }
        }
      }

      const clickRes = registerStrikeClick({
        overtimeState: prevOt,
        nowMs,
        sleepConfig: cfg.sleep,
        exemptMode: cfg.overtimeExemptMode || 'from_activation',
        currentVirtualWeekByPool,
      });

      if (clickRes.intercepted) {
        if (clickRes.unlocked) {
          strikeNoticeId = '';
          if (snapshot && Array.isArray(snapshot.pools)) {
            for (const pool of snapshot.pools) {
              if (!pool.fiveHour || pool.fiveHour.unactivated || !pool.fiveHour.resetMs) continue;
              const poolCal = calDoc.pools && calDoc.pools[pool.poolId];
              const isCalibrated = Boolean(poolCal && poolCal.status === 'calibrated' && poolCal.k > 0);
              const kPool = isCalibrated ? poolCal.k : DEFAULT_FALLBACK_K;
              if ((cfg.overtimeExemptMode || 'from_activation') === 'from_activation') {
                anchorsByPool[pool.poolId] = createFiveHourAnchor({
                  fiveHourBucket: pool.fiveHour,
                  weeklyBucket: pool.weekly,
                  nowMs,
                  kPool,
                  isCalibrated,
                  fromOvertime: true,
                  startVirtualPct: currentVirtual5hByPool[pool.poolId],
                });
              } else {
                anchorsByPool[pool.poolId] = createFiveHourAnchor({
                  fiveHourBucket: pool.fiveHour,
                  weeklyBucket: pool.weekly,
                  nowMs,
                  kPool,
                  isCalibrated,
                });
              }
            }
          }
        }
        store.saveState({ overtimeState: clickRes.state, anchorsByPool });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'end_overtime') {
      const nowMs = Number(msg.payload?.ts) || Date.now();
      const cfg = store.getConfig();
      const st = store.getState();
      const calDoc = store.getCalibration();
      const snapshot = collector.getCachedSnapshot();
      const prevOt = st.overtimeState || createEmptyOvertimeState();
      const anchorsByPool = { ...(st.anchorsByPool || {}) };
      const currentVirtualWeekByPool = {};
      const currentVirtual5hByPool = {};

      if (snapshot && Array.isArray(snapshot.pools)) {
        for (const pool of snapshot.pools) {
          const pace = evaluatePoolPace({
            pool,
            calibrationPool: calDoc.pools ? calDoc.pools[pool.poolId] : null,
            config: cfg,
            overtimeState: prevOt,
            fiveHourAnchor: anchorsByPool[pool.poolId] || null,
            nowMs,
          });
          if (pace.weekly.valid && pace.weekly.resetMs > 0) {
            currentVirtualWeekByPool[pool.poolId] = {
              weekResetMs: pace.weekly.resetMs,
              virtualPct: pace.weekly.virtualPct,
            };
          }
          if (pace.fiveHour.activated) {
            currentVirtual5hByPool[pool.poolId] = pace.fiveHour.virtualPct;
          }
        }
      }

      const endRes = endOvertimeEarly({
        overtimeState: prevOt,
        nowMs,
        currentVirtualWeekByPool,
      });
      if (endRes.ended) {
        if (prevOt.overtime && prevOt.overtime.mode === 'from_activation' && snapshot && Array.isArray(snapshot.pools)) {
          for (const pool of snapshot.pools) {
            if (!pool.fiveHour || pool.fiveHour.unactivated || !pool.fiveHour.resetMs) continue;
            const poolCal = calDoc.pools && calDoc.pools[pool.poolId];
            const isCalibrated = Boolean(poolCal && poolCal.status === 'calibrated' && poolCal.k > 0);
            anchorsByPool[pool.poolId] = createFiveHourAnchor({
              fiveHourBucket: pool.fiveHour,
              weeklyBucket: pool.weekly,
              nowMs,
              kPool: isCalibrated ? poolCal.k : DEFAULT_FALLBACK_K,
              isCalibrated,
              fromOvertime: true,
              startVirtualPct: currentVirtual5hByPool[pool.poolId],
            });
          }
        }
        store.saveState({ overtimeState: endRes.state, anchorsByPool });
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'update_config') {
      const sanitized = sanitizeConfigPatch(msg.payload?.patch || msg.payload);
      if (Object.keys(sanitized).length > 0) {
        if (sanitized.burnForecastEnabled === false) {
          pendingBurnForecast = null;
        }
        store.saveConfig(sanitized);
        if (cdpInjector) {
          cdpInjector.broadcastState(buildPublicState()).catch(() => {});
        }
      }
      return;
    }

    if (msg.type === 'reset_calibration') {
      const poolId = String(msg.payload?.poolId || '').trim();
      const nextCal = poolId
        ? resetPoolCalibration(store.getCalibration(), poolId)
        : resetAllCalibration();
      store.saveCalibration(nextCal, { force: true });
      if (cdpInjector) {
        cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      }
      return;
    }

    if (msg.type === 'check_update') {
      runCheckUpdate().catch(() => {});
      return;
    }

    if (msg.type === 'apply_update') {
      runApplyUpdate().catch(() => {});
      return;
    }

    if (msg.type === 'guard_shortcuts') {
      runGuardShortcuts({ dryRun: Boolean(msg.payload?.dryRun) }).catch(() => {});
      return;
    }

    if (msg.type === 'uninstall_plugin') {
      runUninstallPlugin().catch(() => {});
    }
  }

  async function runCheckUpdate() {
    const cfg = store.getConfig();
    updateState = { ...(updateState || {}), checking: true };
    if (cdpInjector) {
      await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
    }
    const locale = normalizeLocale(cfg.locale || DEFAULT_LOCALE);
    const res = await updater.checkForUpdates({
      pluginRoot: store.getPaths().pluginRoot,
      currentVersion: PLUGIN_VERSION,
      repo: cfg.updater && cfg.updater.repo,
      locale,
    });
    updateState = { ...res, checking: false, applying: false };
    if (cdpInjector) {
      await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
    }
    return updateState;
  }

  async function runApplyUpdate({ silent = false } = {}) {
    const cfg = store.getConfig();
    updateState = { ...(updateState || {}), applying: true };
    if (cdpInjector) {
      await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
    }
    const locale = normalizeLocale(cfg.locale || DEFAULT_LOCALE);
    const res = await updater.applyUpdate({
      pluginRoot: store.getPaths().pluginRoot,
      currentVersion: PLUGIN_VERSION,
      repo: cfg.updater && cfg.updater.repo,
      locale,
      checkResult: updateState && updateState.ok ? updateState : null,
    });
    if (!res.ok) {
      updateState = { ...(updateState || {}), ok: false, applying: false, error: res.error };
      if (cdpInjector) {
        await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      }
      return res;
    }
    updateState = {
      ok: true,
      applying: false,
      checking: false,
      hasUpdate: false,
      latestVersion: res.toVersion || PLUGIN_VERSION,
      silentCompleted: Boolean(silent),
      silentCompletedVersion: silent ? (res.toVersion || PLUGIN_VERSION) : '',
      lastAppliedMessage: silent
        ? t('daemon.update.silentApplied', { ver: res.toVersion || PLUGIN_VERSION }, locale)
        : res.changedScope === 'renderer_only'
          ? t('daemon.update.hotReloaded', { ver: res.toVersion || PLUGIN_VERSION }, locale)
          : t('daemon.update.restarting', { ver: res.toVersion || PLUGIN_VERSION }, locale),
      checkedAtMs: Date.now(),
    };
    if (cdpInjector) {
      await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      if (!silent && res.changedScope === 'renderer_only') {
        await cdpInjector.reinjectAll().catch(() => {});
      }
    }
    if (!silent && res.needsRestart) {
      if (typeof onRestartRequested === 'function') {
        await onRestartRequested(res);
      } else {
        const t = setTimeout(() => {
          stop({ teardownDom: false }).finally(() => process.exit(0));
        }, 300);
        if (t && typeof t.unref === 'function') t.unref();
      }
    }
    return res;
  }

  async function runAutoSilentUpdate() {
    const checked = await runCheckUpdate();
    if (!running || !checked || !checked.ok || !checked.hasUpdate) return checked;
    return runApplyUpdate({ silent: true });
  }

  function isSafeInstalledPluginDir(targetPath) {
    if (!targetPath) return false;
    const normalized = path.resolve(targetPath).replace(/\\/g, '/').toLowerCase();
    return normalized.endsWith(`/.gemini/config/plugins/${PLUGIN_NAME.toLowerCase()}`);
  }

  async function runUninstallPlugin() {
    const paths = store.getPaths();
    await stop({ teardownDom: true });

    const dirsToRemove = new Set();
    if (paths.dataDir && fs.existsSync(paths.dataDir)) {
      dirsToRemove.add(path.resolve(paths.dataDir));
    }
    const isInstalledProdDir = isSafeInstalledPluginDir(paths.pluginRoot);
    if (isInstalledProdDir) {
      const defaultInstallDir = path.resolve(os.homedir(), '.gemini', 'config', 'plugins', PLUGIN_NAME);
      if (fs.existsSync(defaultInstallDir)) {
        dirsToRemove.add(defaultInstallDir);
      }
      const defaultExternalDataDir = path.resolve(resolveDefaultDataDir());
      if (fs.existsSync(defaultExternalDataDir)) {
        dirsToRemove.add(defaultExternalDataDir);
      }
    }
    if (
      paths.pluginRoot &&
      fs.existsSync(paths.pluginRoot) &&
      (allowRemovePluginRoot || isInstalledProdDir)
    ) {
      dirsToRemove.add(path.resolve(paths.pluginRoot));
    }

    const removed = [];
    const deferred = [];
    for (const dir of dirsToRemove) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        removed.push(dir);
      } catch {
        deferred.push(dir);
      }
    }

    if (deferred.length > 0 && typeof onUninstallCompleted !== 'function') {
      try {
        const script = `const fs=require('node:fs');setTimeout(()=>{for(const p of ${JSON.stringify(
          deferred
        )}){try{fs.rmSync(p,{recursive:true,force:true});}catch{}}},1200);`;
        const child = spawn(process.execPath, ['-e', script], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        if (child && typeof child.unref === 'function') child.unref();
      } catch {}
    }

    const result = { ok: true, removed, deferred };
    if (typeof onUninstallCompleted === 'function') {
      await onUninstallCompleted(result);
    } else {
      const t = setTimeout(() => process.exit(0), 200);
      if (t && typeof t.unref === 'function') t.unref();
    }
    return result;
  }

  async function runGuardShortcuts({ dryRun = false } = {}) {
    const paths = store.getPaths();
    const patchLogPath = path.join(paths.dataDir, shortcutGuard.PATCHED_SHORTCUTS_FILENAME || 'patched-shortcuts.json');
    const res = await shortcutGuard.guardShortcuts({ dryRun, patchLogPath });
    shortcutStatus = res;
    if (cdpInjector) {
      await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
    }
    return res;
  }

  function acquirePidLock() {
    const { pidPath } = store.getPaths();
    const existing = readJsonSafeSync(pidPath, null);
    if (existing && existing.pid && existing.pid !== process.pid && isOurDaemonPid(existing.pid)) {
      throw new Error(`Another agy-paw-pace daemon is already running (pid=${existing.pid})`);
    }
    writeFileAtomicSync(
      pidPath,
      `${JSON.stringify({ pid: process.pid, startedAtMs: Date.now() }, null, 2)}\n`
    );
  }

  function releasePidLock() {
    const { pidPath } = store.getPaths();
    try {
      const existing = readJsonSafeSync(pidPath, null);
      if (!existing || !existing.pid || existing.pid === process.pid) {
        if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
      }
    } catch {}
  }

  function registerSignalHandlers() {
    if (signalsRegistered) return;
    signalsRegistered = true;
    const shutdown = () => {
      stop({ teardownDom: true }).finally(() => process.exit(0));
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    if (process.platform !== 'win32') {
      process.once('SIGHUP', shutdown);
    }
  }

  async function start({ registerSignals = true } = {}) {
    if (running) return getStatus();
    acquirePidLock();
    store.init();
    startedAtMs = Date.now();
    running = true;

    cdpInjector = customCdpInjector
      ? customCdpInjector
      : enableCdp
        ? createCdpInjector({
            version: PLUGIN_VERSION,
            overridePort: cdpPort,
            getInitialState: () => buildPublicState(),
            onBridgeMessage: handleBridgeMessage,
            onStatusChange: (status) => {
              if (!status || !status.attachedCount) {
                hadOfflineGap = true;
              }
            },
            logger,
          })
        : null;

    let httpAddr = { host: '127.0.0.1', port: 0 };
    if (enableHttp) {
      httpServer = createLocalHttpServer({
        host: '127.0.0.1',
        port: httpPort,
        authToken,
        getHealth: () => ({
          plugin: PLUGIN_NAME,
          version: PLUGIN_VERSION,
          pid: process.pid,
          startedAtMs,
          lsConfigured: lsClient.isConfigured(),
          cdp: cdpInjector ? cdpInjector.getStatus() : { running: false, attachedCount: 0 },
        }),
        getState: () => buildPublicState(),
        getSettingsHtml: () => {
          const cfg = store.getConfig();
          const locale = normalizeLocale(cfg && cfg.locale);
          return renderSettingsPageHtml({ authToken, locale });
        },
        getSettingsPanelScript: () => {
          const pluginRoot = store.getPaths().pluginRoot;
          const scriptPath = path.join(pluginRoot, 'renderer', 'settings-panel.js');
          return `${bundleI18nSource(pluginRoot)}\n\n${fs.readFileSync(scriptPath, 'utf8')}`;
        },
        onAction: async (body) => {
          const type = String((body && body.type) || '').trim();
          const payload = body && typeof body.payload === 'object' && body.payload !== null ? body.payload : {};
          if (!type) {
            const err = new Error('Missing action type');
            err.statusCode = 400;
            throw err;
          }
          if (type === 'guard_shortcuts') {
            await runGuardShortcuts({ dryRun: Boolean(payload.dryRun) });
          } else if (type === 'check_update') {
            await runCheckUpdate();
          } else if (type === 'apply_update') {
            await runApplyUpdate();
          } else if (type === 'uninstall_plugin') {
            await runUninstallPlugin();
            return { ok: true, uninstalled: true };
          } else {
            handleBridgeMessage({ type, payload, targetId: 'sidecar_ui' });
          }
          return { ok: true, state: buildPublicState() };
        },
        onRefresh: async (body) =>
          collector.refresh({
            forceRefresh: Boolean(body && body.force),
            reason: 'http_api',
            accountKey: 'default',
            windowId: String((body && body.windowId) || 'main'),
          }),
        onReinject: async () => (cdpInjector ? cdpInjector.reinjectAll() : []),
        onUpdateConfig: async (body) => {
          const sanitized = sanitizeConfigPatch(body);
          if (sanitized.burnForecastEnabled === false) {
            pendingBurnForecast = null;
          }
          const next = store.saveConfig(sanitized);
          if (cdpInjector) await cdpInjector.broadcastState(buildPublicState()).catch(() => {});
          return next;
        },
        onCheckUpdate: async () => runCheckUpdate(),
        onApplyUpdate: async () => runApplyUpdate(),
        logger,
      });
      httpAddr = await httpServer.start();
    }

    store.writeRuntimeInfo({
      host: httpAddr.host,
      port: httpAddr.port,
      pid: process.pid,
      startedAtMs,
      version: PLUGIN_VERSION,
    });

    if (lsClient.isConfigured()) {
      await collector.refresh({ forceRefresh: false, reason: 'startup' }).catch(() => {});
    }

    hydratePersistedBarSelections();
    hydratePersistedBurnForecastSessions();
    const startupCfg = store.getConfig();

    if (cdpInjector) {
      cdpInjector.start();
    }
    if (startupCfg.updater && startupCfg.updater.autoCheckOnStartup && startupCfg.updater.repo) {
      autoCheckTimer = setTimeout(() => {
        if (running) runAutoSilentUpdate().catch(() => {});
      }, Math.max(0, Number(autoCheckDelayMs) || 3000));
      if (autoCheckTimer && typeof autoCheckTimer.unref === 'function') autoCheckTimer.unref();
    }

    if (registerSignals) {
      registerSignalHandlers();
    }

    return getStatus();
  }

  async function runOnce() {
    store.init();
    if (lsClient.isConfigured()) {
      await collector.refresh({ forceRefresh: false, reason: 'once' }).catch(() => {});
    }
    if (enableCdp) {
      cdpInjector = createCdpInjector({
        version: PLUGIN_VERSION,
        overridePort: cdpPort,
        getInitialState: () => buildPublicState(),
        onBridgeMessage: handleBridgeMessage,
        logger,
      });
      await cdpInjector.scanAndAttach().catch(() => {});
      await cdpInjector.stop({ teardownDom: false });
    }
    return getStatus();
  }

  async function stop({ teardownDom = true } = {}) {
    running = false;
    suspendedActiveTurnByWindow.clear();
    if (autoCheckTimer) {
      clearTimeout(autoCheckTimer);
      autoCheckTimer = null;
    }
    if (cdpInjector) {
      await cdpInjector.stop({ teardownDom }).catch(() => {});
    }
    if (httpServer) {
      await httpServer.stop().catch(() => {});
      httpServer = null;
    }
    store.clearRuntimeInfo();
    releasePidLock();
  }

  function getStatus() {
    const paths = store.getPaths();
    const runtime = readJsonSafeSync(paths.runtimePath, {
      host: '127.0.0.1',
      port: 0,
      pid: 0,
      startedAtMs: 0,
      version: PLUGIN_VERSION,
    });
    const pidLock = readJsonSafeSync(paths.pidPath, null);
    const pidRunning = Boolean(pidLock && pidLock.pid && isOurDaemonPid(pidLock.pid));
    return {
      plugin: PLUGIN_NAME,
      version: PLUGIN_VERSION,
      running: running || pidRunning,
      pid: running ? process.pid : pidLock && pidLock.pid ? pidLock.pid : 0,
      dataDir: paths.dataDir,
      lsConfigured: lsClient.isConfigured(),
      http: httpServer ? httpServer.getAddress() : { host: runtime.host || '127.0.0.1', port: runtime.port || 0 },
      cdp: cdpInjector ? cdpInjector.getStatus() : { running: false, attachedCount: 0, targets: [] },
      lastError: redactSecretText(collector.getLastError()),
    };
  }

  return {
    start,
    stop,
    runOnce,
    getStatus,
    getState: (nowMs) => buildPublicState(undefined, nowMs),
    handleBridgeMessage,
    collector,
    store,
  };
}
