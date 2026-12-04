import crypto from 'node:crypto';
import fs from 'node:fs';
import { PLUGIN_NAME, PLUGIN_VERSION } from '../shared/constants.mjs';
import { readJsonSafeSync, redactSecretText, writeFileAtomicSync } from '../shared/fs-safe.mjs';
import { createDataStore } from '../store/data-store.mjs';
import { createLanguageServerClient } from '../quota/ls-rpc.mjs';
import { detectModelPoolFromText } from '../quota/parser.mjs';
import { createQuotaCollector } from '../quota/collector.mjs';
import { createCdpInjector } from '../cdp/injector.mjs';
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

  const collector = createQuotaCollector({
    lsClient,
    logger,
    onSnapshot: async (snapshot) => {
      if (cdpInjector) {
        await cdpInjector.broadcastState(buildPublicState(snapshot));
      }
    },
  });

  function buildPublicState(snapshotOverride = undefined) {
    const config = store.getConfig();
    const calibration = store.getCalibration();
    const persistentState = store.getState();
    const quota = snapshotOverride !== undefined ? snapshotOverride : collector.getCachedSnapshot();

    return {
      plugin: PLUGIN_NAME,
      version: PLUGIN_VERSION,
      activePoolId: persistentState.activePoolId || 'gemini',
      config,
      calibration,
      quota,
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
    getState: () => buildPublicState(),
    collector,
    store,
  };
}
