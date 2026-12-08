import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, cloneJsonValue, deepMergeConfig } from '../shared/constants.mjs';
import { ensureDirSync, readJsonSafeSync, writeFileAtomicSync } from '../shared/fs-safe.mjs';

const DEFAULT_CALIBRATION = Object.freeze({
  schemaVersion: 1,
  pools: {},
});

const DEFAULT_STATE = Object.freeze({
  schemaVersion: 1,
  activePoolId: 'gemini',
  lastResetByPool: {},
  lastWeeklyByPool: {},
  pendingExtraResetNotices: [],
  anchorsByPool: {},
  overtimeState: {
    overtime: null,
    exemptHistory: [],
    strike: null,
  },
  overtime: null,
  updatedAtMs: 0,
});

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..');
}

/**
 * 创建独立数据目录管理器（仅读写 pluginRoot/data，绝不触碰宿主数据库或 config.json）。
 */
export function createDataStore({ pluginRoot, dataDir, env = process.env } = {}) {
  const resolvedPluginRoot = path.resolve(pluginRoot || resolveDefaultPluginRoot());
  const envDataDir = env && typeof env.PAW_PACE_DATA_DIR === 'string' ? env.PAW_PACE_DATA_DIR.trim() : '';
  const resolvedDataDir = path.resolve(dataDir || envDataDir || path.join(resolvedPluginRoot, 'data'));

  const paths = Object.freeze({
    pluginRoot: resolvedPluginRoot,
    dataDir: resolvedDataDir,
    configPath: path.join(resolvedDataDir, 'config.json'),
    calibrationPath: path.join(resolvedDataDir, 'calibration.json'),
    statePath: path.join(resolvedDataDir, 'state.json'),
    runtimePath: path.join(resolvedDataDir, 'runtime.json'),
    pidPath: path.join(resolvedDataDir, '.daemon.pid'),
  });

  let initialized = false;
  let configCache = null;
  let calibrationCache = null;
  let stateCache = null;

  function init() {
    ensureDirSync(paths.dataDir);

    const rawConfig = readJsonSafeSync(paths.configPath, DEFAULT_CONFIG, { backupCorrupt: true });
    configCache = deepMergeConfig(DEFAULT_CONFIG, rawConfig);
    if (!configCache || typeof configCache !== 'object') {
      configCache = cloneJsonValue(DEFAULT_CONFIG);
    }

    const rawCal = readJsonSafeSync(paths.calibrationPath, DEFAULT_CALIBRATION, { backupCorrupt: true });
    calibrationCache = {
      schemaVersion: 1,
      pools: rawCal && typeof rawCal.pools === 'object' && !Array.isArray(rawCal.pools)
        ? cloneJsonValue(rawCal.pools)
        : {},
    };

    const rawState = readJsonSafeSync(paths.statePath, DEFAULT_STATE, { backupCorrupt: true });
    stateCache = deepMergeConfig(DEFAULT_STATE, rawState);

    initialized = true;
    return {
      config: cloneJsonValue(configCache),
      calibration: cloneJsonValue(calibrationCache),
      state: cloneJsonValue(stateCache),
    };
  }

  function ensureInit() {
    if (!initialized) init();
  }

  function getConfig() {
    ensureInit();
    return cloneJsonValue(configCache);
  }

  function saveConfig(patch) {
    ensureInit();
    const merged = deepMergeConfig(configCache, patch);
    configCache = deepMergeConfig(DEFAULT_CONFIG, merged);
    writeFileAtomicSync(paths.configPath, `${JSON.stringify(configCache, null, 2)}\n`);
    return getConfig();
  }

  function getCalibration() {
    ensureInit();
    return cloneJsonValue(calibrationCache);
  }

  function hasPersistedCalibrationData(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (Number.isFinite(entry.persistedK) && entry.persistedK > 0) return true;
    if (Number.isFinite(entry.k) && entry.k > 0) return true;
    return Array.isArray(entry.samples) && entry.samples.length > 0;
  }

  function saveCalibration(next, { force = false } = {}) {
    ensureInit();
    const normalized = {
      schemaVersion: 1,
      pools: next && typeof next.pools === 'object' && !Array.isArray(next.pools)
        ? cloneJsonValue(next.pools)
        : {},
    };
    if (!force) {
      const diskCal = readJsonSafeSync(paths.calibrationPath, null, { backupCorrupt: false });
      const diskPools =
        diskCal && typeof diskCal.pools === 'object' && !Array.isArray(diskCal.pools)
          ? diskCal.pools
          : null;
      if (diskPools) {
        for (const [poolId, diskEntry] of Object.entries(diskPools)) {
          if (!hasPersistedCalibrationData(diskEntry)) continue;
          const nextEntry = normalized.pools[poolId];
          if (!hasPersistedCalibrationData(nextEntry)) {
            normalized.pools[poolId] = cloneJsonValue(diskEntry);
          }
        }
      }
    }
    calibrationCache = normalized;
    writeFileAtomicSync(paths.calibrationPath, `${JSON.stringify(calibrationCache, null, 2)}\n`);
    return getCalibration();
  }

  function getState() {
    ensureInit();
    return cloneJsonValue(stateCache);
  }

  function saveState(patch) {
    ensureInit();
    const next = deepMergeConfig(stateCache, {
      ...(patch && typeof patch === 'object' ? patch : {}),
      updatedAtMs: Date.now(),
    });
    next.schemaVersion = 1;
    stateCache = next;
    writeFileAtomicSync(paths.statePath, `${JSON.stringify(stateCache, null, 2)}\n`);
    return getState();
  }

  function writeRuntimeInfo(info) {
    ensureDirSync(paths.dataDir);
    const sanitized = {
      host: String(info?.host || '127.0.0.1'),
      port: Number(info?.port || 0),
      pid: Number(info?.pid || process.pid),
      startedAtMs: Number(info?.startedAtMs || Date.now()),
      version: String(info?.version || '0.1.0'),
    };
    writeFileAtomicSync(paths.runtimePath, `${JSON.stringify(sanitized, null, 2)}\n`);
    return sanitized;
  }

  function clearRuntimeInfo() {
    writeRuntimeInfo({ host: '127.0.0.1', port: 0, pid: 0, startedAtMs: 0, version: '0.1.0' });
  }

  function getPaths() {
    return paths;
  }

  return {
    init,
    getConfig,
    saveConfig,
    getCalibration,
    saveCalibration,
    getState,
    saveState,
    writeRuntimeInfo,
    clearRuntimeInfo,
    getPaths,
  };
}
