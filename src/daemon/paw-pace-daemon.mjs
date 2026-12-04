import crypto from 'node:crypto';
import fs from 'node:fs';
import { PLUGIN_NAME, PLUGIN_VERSION } from '../shared/constants.mjs';
import { readJsonSafeSync, redactSecretText, writeFileAtomicSync } from '../shared/fs-safe.mjs';
import { createDataStore } from '../store/data-store.mjs';
import { createLanguageServerClient } from '../quota/ls-rpc.mjs';
import { detectModelPoolFromText } from '../quota/parser.mjs';
import { createQuotaCollector } from '../quota/collector.mjs';
import { createCdpInjector } from '../cdp/injector.mjs';
import {
  completeActiveCheckIn,
  createEmptyOvertimeState,
  createFiveHourAnchor,
  detectQuotaResets,
  endOvertimeEarly,
  enqueueCheckIns,
  evaluatePoolPace,
  evaluateSleepStrike,
  reconcileOvertimeState,
  recordQuotaSample,
  registerStrikeClick,
} from '../engine/index.mjs';
import { createLocalHttpServer } from './http-server.mjs';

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
  let checkInQueue = [];
  let autoCheckInEvents = [];
  let strikeNoticeId = '';
  let selectedBar = '5h';

  function processSnapshotUpdate(snapshot, prevSnapshot) {
    if (!snapshot || !Array.isArray(snapshot.pools)) return;
    const nowMs = snapshot.fetchedAtMs || Date.now();
    const config = store.getConfig();
    let calDoc = store.getCalibration();
    let calChanged = false;
    const persistentState = store.getState();
    const anchorsByPool = { ...(persistentState.anchorsByPool || {}) };
    let stateChanged = false;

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

        const sampleRes = recordQuotaSample(calDoc, prevPool, nextPool, { nowMs });
        calDoc = sampleRes.calibration;
        if (sampleRes.accepted || sampleRes.poolCalibration?.rejectedCount) {
          calChanged = true;
        }
      }
    }

    if (calChanged) {
      store.saveCalibration(calDoc);
    }

    const prevOvertimeState = persistentState.overtimeState || createEmptyOvertimeState();
    const strikeEval = workDetected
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
      const kPool = isCalibrated ? poolCal.k : null;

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

    if (prevSnapshot) {
      const isWindowOnline = Boolean(cdpInjector && cdpInjector.getStatus().attachedCount > 0);
      const resetEvents = detectQuotaResets({
        prevSnapshot,
        nextSnapshot: snapshot,
        isWindowOnline,
        nowMs,
      });
      if (resetEvents.length > 0) {
        const enqueued = enqueueCheckIns(checkInQueue, resetEvents, {
          checkInEnabled: config.checkInEnabled !== false,
        });
        checkInQueue = enqueued.queue;
        if (enqueued.autoActions && enqueued.autoActions.length > 0) {
          autoCheckInEvents = [...autoCheckInEvents, ...enqueued.autoActions].slice(-10);
        }
      }
    }

    if (stateChanged) {
      store.saveState({
        anchorsByPool,
        overtimeState: strikeEval.state,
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
      selectedBar,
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
      const nextPool = detectModelPoolFromText(msg.payload?.modelText, store.getState().activePoolId || 'gemini');
      store.saveState({ activePoolId: nextPool });
      collector
        .refresh({ forceRefresh: false, reason: 'model_switch', accountKey, windowId })
        .catch(() => {});
      return;
    }

    if (msg.type === 'turn_completed') {
      collector
        .refresh({ forceRefresh: false, reason: 'turn_end', accountKey, windowId })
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
        .catch(() => {});
      return;
    }

    if (msg.type === 'bar_switched') {
      if (msg.payload && (msg.payload.barType === '5h' || msg.payload.barType === 'weekly')) {
        selectedBar = msg.payload.barType;
      }
      return;
    }

    if (msg.type === 'checkin_completed') {
      const completedRes = completeActiveCheckIn(checkInQueue, msg.payload?.eventId || null);
      checkInQueue = completedRes.queue;
      if (cdpInjector) {
        cdpInjector.broadcastState(buildPublicState()).catch(() => {});
      }
      return;
    }

    if (msg.type === 'user_message_sent') {
      const nowMs = Number(msg.payload?.ts) || Date.now();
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
              const kPool = isCalibrated ? poolCal.k : null;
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
              kPool: isCalibrated ? poolCal.k : null,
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
    }
  }

  function acquirePidLock() {
    const { pidPath } = store.getPaths();
    const existing = readJsonSafeSync(pidPath, null);
    if (existing && existing.pid && existing.pid !== process.pid && isPidAlive(existing.pid)) {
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
    store.init();
    acquirePidLock();
    startedAtMs = Date.now();
    running = true;

    cdpInjector = enableCdp
      ? createCdpInjector({
          version: PLUGIN_VERSION,
          overridePort: cdpPort,
          getInitialState: () => buildPublicState(),
          onBridgeMessage: handleBridgeMessage,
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
        onRefresh: async (body) =>
          collector.refresh({
            forceRefresh: Boolean(body && body.force),
            reason: 'http_api',
            accountKey: 'default',
            windowId: String((body && body.windowId) || 'main'),
          }),
        onReinject: async () => (cdpInjector ? cdpInjector.reinjectAll() : []),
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

    if (cdpInjector) {
      cdpInjector.start();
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
    const pidRunning = Boolean(pidLock && pidLock.pid && isPidAlive(pidLock.pid));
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
