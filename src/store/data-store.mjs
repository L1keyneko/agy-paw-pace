import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CONFIG,
  PLUGIN_NAME,
  cloneJsonValue,
  deepMergeConfig,
  reconcileConfig,
} from '../shared/constants.mjs';
import { ensureDirSync, readJsonSafeSync, writeFileAtomicSync } from '../shared/fs-safe.mjs';

const LEGACY_MIGRATE_FILES = Object.freeze([
  'config.json',
  'calibration.json',
  'state.json',
  'patched-shortcuts.json',
]);
const MAX_CONFIG_BACKUPS = 5;

const DEFAULT_CALIBRATION = Object.freeze({
  schemaVersion: 1,
  pools: {},
});

const DEFAULT_STATE = Object.freeze({
  schemaVersion: 1,
  activePoolId: 'gemini',
  selectedBar: null,
  selectedTimeBar: null,
  lastResetByPool: {},
  lastWeeklyByPool: {},
  pendingExtraResetNotices: [],
  burnForecastSessionsByPool: {},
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
 * 解析外部持久化数据目录（默认放置于 %USERPROFILE%/.agy-paw-pace，独立于插件安装目录）。
 */
export function resolveDefaultDataDir(homeDir = os.homedir()) {
  return path.join(path.resolve(homeDir || os.homedir()), `.${PLUGIN_NAME}`);
}

/**
 * 创建独立数据目录管理器（默认读写 %USERPROFILE%/.agy-paw-pace，绝不触碰宿主数据库或 config.json）。
 */
export function createDataStore({
  pluginRoot,
  dataDir,
  legacyDataDir,
  homeDir = os.homedir(),
  env = process.env,
  configMigrations,
  configSchemaVersion,
} = {}) {
  const resolvedPluginRoot = path.resolve(pluginRoot || resolveDefaultPluginRoot());
  const envDataDir = env && typeof env.PAW_PACE_DATA_DIR === 'string' ? env.PAW_PACE_DATA_DIR.trim() : '';
  const resolvedDataDir = path.resolve(dataDir || envDataDir || resolveDefaultDataDir(homeDir));
  const resolvedLegacyDataDir = path.resolve(legacyDataDir || path.join(resolvedPluginRoot, 'data'));

  const paths = Object.freeze({
    pluginRoot: resolvedPluginRoot,
    dataDir: resolvedDataDir,
    legacyDataDir: resolvedLegacyDataDir,
    backupsDir: path.join(resolvedDataDir, 'backups'),
    configPath: path.join(resolvedDataDir, 'config.json'),
    calibrationPath: path.join(resolvedDataDir, 'calibration.json'),
    statePath: path.join(resolvedDataDir, 'state.json'),
    runtimePath: path.join(resolvedDataDir, 'runtime.json'),
    pidPath: path.join(resolvedDataDir, '.daemon.pid'),
  });

  let initialized = false;
  let configCache = null;
  let configFileSig = '';
  let calibrationCache = null;
  let stateCache = null;

  function getFileSig(filePath) {
    try {
      const st = fs.statSync(filePath);
      if (!st.isFile()) return '';
      return `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
    } catch {
      return '';
    }
  }

  function migrateLegacyFilesIfNeeded() {
    const legacyCandidates = [
      resolvedLegacyDataDir,
      path.resolve(homeDir || os.homedir(), PLUGIN_NAME),
    ];
    for (const candidate of legacyCandidates) {
      if (candidate.toLowerCase() === resolvedDataDir.toLowerCase()) continue;
      if (!fs.existsSync(candidate)) continue;
      ensureDirSync(paths.dataDir);
      for (const fileName of LEGACY_MIGRATE_FILES) {
        const srcFile = path.join(candidate, fileName);
        const dstFile = path.join(paths.dataDir, fileName);
        try {
          if (fs.existsSync(srcFile) && !fs.existsSync(dstFile)) {
            fs.copyFileSync(srcFile, dstFile);
          }
        } catch {
          // 单文件迁移失败不阻塞启动
        }
      }
    }
  }

  function backupConfigBeforeMigration(fromVersion) {
    try {
      if (!fs.existsSync(paths.configPath)) return;
      ensureDirSync(paths.backupsDir);
      const stamp = Date.now();
      const bakPath = path.join(paths.backupsDir, `config.v${fromVersion}.${stamp}.bak.json`);
      fs.copyFileSync(paths.configPath, bakPath);

      const entries = fs
        .readdirSync(paths.backupsDir)
        .filter((name) => /^config\.v\d+\.\d+\.bak\.json$/i.test(name))
        .sort();
      while (entries.length > MAX_CONFIG_BACKUPS) {
        const oldest = entries.shift();
        try {
          fs.unlinkSync(path.join(paths.backupsDir, oldest));
        } catch {}
      }
    } catch {
      // 备份失败不影响主迁移流程
    }
  }

  function loadConfigFromDisk({ persistMigration = true } = {}) {
    const existed = fs.existsSync(paths.configPath);
    const rawConfig = readJsonSafeSync(paths.configPath, DEFAULT_CONFIG, { backupCorrupt: true });
    const reconciled = reconcileConfig(rawConfig, {
      ...(configMigrations ? { migrations: configMigrations } : {}),
      ...(configSchemaVersion !== undefined ? { targetVersion: configSchemaVersion } : {}),
    });
    configCache = reconciled.config;
    if (existed && persistMigration && reconciled.migrated) {
      backupConfigBeforeMigration(reconciled.fromVersion);
      writeFileAtomicSync(paths.configPath, `${JSON.stringify(configCache, null, 2)}\n`);
    }
    configFileSig = getFileSig(paths.configPath);
    return configCache;
  }

  function init() {
    ensureDirSync(paths.dataDir);
    migrateLegacyFilesIfNeeded();

    loadConfigFromDisk({ persistMigration: true });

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
    const curSig = getFileSig(paths.configPath);
    if (curSig && curSig !== configFileSig) {
      loadConfigFromDisk({ persistMigration: true });
    }
    return cloneJsonValue(configCache);
  }

  function saveConfig(patch) {
    ensureInit();
    const merged = deepMergeConfig(configCache, patch);
    const reconciled = reconcileConfig(merged, {
      ...(configMigrations ? { migrations: configMigrations } : {}),
      ...(configSchemaVersion !== undefined ? { targetVersion: configSchemaVersion } : {}),
    });
    configCache = reconciled.config;
    writeFileAtomicSync(paths.configPath, `${JSON.stringify(configCache, null, 2)}\n`);
    configFileSig = getFileSig(paths.configPath);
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
