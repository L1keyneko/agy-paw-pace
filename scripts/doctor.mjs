#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  CDP_BRIDGE_BINDING,
  PLUGIN_NAME,
  ROOT_ELEMENT_ID,
  WINDOW_GLOBAL_KEY,
} from '../src/shared/constants.mjs';
import { readJsonSafeSync, redactSecretText } from '../src/shared/fs-safe.mjs';
import { resolveDefaultDataDir } from '../src/store/data-store.mjs';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { discoverActivePort } from '../src/cdp/port-discovery.mjs';
import { listEligibleTargets } from '../src/cdp/transport.mjs';
import { createLanguageServerClient } from '../src/quota/ls-rpc.mjs';
import { parseGetUserStatusFallback, parseUserQuotaSummary } from '../src/quota/parser.mjs';
import { guardShortcuts } from '../src/updater/shortcut-guard.mjs';

export const ALLOWED_PLUGIN_MANIFEST_FIELDS = Object.freeze(
  new Set([
    'name',
    'displayName',
    'version',
    'description',
    'logo',
    'suggestedPrompts',
    'author',
    'homepage',
    'repository',
    'disabled',
  ])
);

export const SETTINGS_SECTION_ID = 'agy-paw-pace-settings-sec';
export const SETTINGS_NAV_BTN_ID = 'agy-paw-pace-settings-nav';

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..');
}

export function resolveDefaultTargetDir(homeDir = os.homedir()) {
  return path.join(homeDir, '.gemini', 'config', 'plugins', PLUGIN_NAME);
}

/**
 * 校验 plugin.json 顶层字段白名单与 logo 资产存在性。
 */
export function checkManifestContract(pluginRoot) {
  const manifestPath = path.join(pluginRoot, 'plugin.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, error: 'Missing plugin.json' };
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    return { ok: false, error: `Invalid plugin.json: ${redactSecretText(err.message)}` };
  }

  const keys = Object.keys(manifest || {});
  const unknownFields = keys.filter((k) => !ALLOWED_PLUGIN_MANIFEST_FIELDS.has(k));
  const logoRel = typeof manifest.logo === 'string' ? manifest.logo : '';
  const logoExists = Boolean(logoRel && fs.existsSync(path.join(pluginRoot, logoRel)));

  return {
    ok: unknownFields.length === 0 && Boolean(manifest.name) && (!logoRel || logoExists),
    name: manifest.name || '',
    version: manifest.version || '',
    unknownFields,
    logo: logoRel,
    logoExists,
  };
}

/**
 * 校验 sidecar.json 契约与入口文件存在性。
 */
export function checkSidecarContract(pluginRoot) {
  const sidecarDir = path.join(pluginRoot, 'sidecars', 'paw-pace');
  const sidecarPath = path.join(sidecarDir, 'sidecar.json');
  if (!fs.existsSync(sidecarPath)) {
    return { ok: false, error: 'Missing sidecars/paw-pace/sidecar.json' };
  }
  let sidecar;
  try {
    sidecar = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
  } catch (err) {
    return { ok: false, error: `Invalid sidecar.json: ${redactSecretText(err.message)}` };
  }

  const entryFile = Array.isArray(sidecar.args) && sidecar.args[0] ? String(sidecar.args[0]) : '';
  const entryExists = Boolean(entryFile && fs.existsSync(path.join(sidecarDir, entryFile)));
  const views = Array.isArray(sidecar.ui_config && sidecar.ui_config.views)
    ? sidecar.ui_config.views
    : [];
  const hasAuxPaneView = views.some(
    (v) =>
      v &&
      typeof v.title === 'string' &&
      v.title.trim().length > 0 &&
      typeof v.path === 'string' &&
      v.path.startsWith('/') &&
      v.entrypoint === 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'
  );
  const ok =
    Boolean(sidecar.command) &&
    Array.isArray(sidecar.args) &&
    sidecar.args.length > 0 &&
    Boolean(sidecar.restart_policy) &&
    sidecar.has_web_ui === true &&
    hasAuxPaneView &&
    entryExists;

  return {
    ok,
    command: sidecar.command || '',
    args: sidecar.args || [],
    restartPolicy: sidecar.restart_policy || '',
    hasWebUi: sidecar.has_web_ui,
    hasAuxPaneView,
    entryExists,
  };
}

/**
 * 校验 DOM/Global 命名空间不与 obsidian-prism / gemini-neko-cockpit 冲突。
 */
export function checkCoexistenceNamespaces() {
  const ownTokens = {
    rootId: ROOT_ELEMENT_ID,
    settingsSectionId: SETTINGS_SECTION_ID,
    settingsNavBtnId: SETTINGS_NAV_BTN_ID,
    windowGlobalKey: WINDOW_GLOBAL_KEY,
    cdpBinding: CDP_BRIDGE_BINDING,
  };
  const reservedPrefixes = ['ag-cs-', 'ag-prism', 'neko-cockpit', '__prism', '__neko'];
  const conflicts = [];
  for (const [k, val] of Object.entries(ownTokens)) {
    const low = String(val).toLowerCase();
    for (const p of reservedPrefixes) {
      if (low.includes(p)) {
        conflicts.push({ key: k, value: val, conflictingPrefix: p });
      }
    }
  }
  return {
    ok: conflicts.length === 0,
    tokens: ownTokens,
    conflicts,
  };
}

/**
 * 脱敏摘要解析后的配额快照（绝不输出凭据或邮箱）。
 */
function summarizeParsedQuota(parsed) {
  if (!parsed || !Array.isArray(parsed.pools)) return null;
  return {
    source: parsed.source,
    poolCount: parsed.pools.length,
    pools: parsed.pools.map((p) => ({
      poolId: p.poolId,
      label: p.label,
      fiveHour: p.fiveHour
        ? {
            remainingPct: p.fiveHour.remainingPct,
            hasResetTime: Boolean(p.fiveHour.resetMs > 0),
            unactivated: Boolean(p.fiveHour.unactivated),
            inferredZero: Boolean(p.fiveHour.inferredZero),
          }
        : null,
      weekly: p.weekly
        ? {
            remainingPct: p.weekly.remainingPct,
            hasResetTime: Boolean(p.weekly.resetMs > 0),
            inferredZero: Boolean(p.weekly.inferredZero),
          }
        : null,
    })),
  };
}

/**
 * 执行插件契约自检（默认离线，--live 时只读探测真实 Language Server、CDP 与快捷方式）。
 */
export async function runDoctor({
  pluginRoot = resolveDefaultPluginRoot(),
  targetDir = resolveDefaultTargetDir(),
  live = false,
  lsClient,
  env = process.env,
} = {}) {
  const resolvedRoot = path.resolve(pluginRoot);
  const resolvedTarget = path.resolve(targetDir);

  const manifestCheck = checkManifestContract(resolvedRoot);
  const sidecarCheck = checkSidecarContract(resolvedRoot);
  const coexistenceCheck = checkCoexistenceNamespaces();

  let bundleCheck;
  try {
    const bundled = bundleRendererSource({ pluginRoot: resolvedRoot });
    new vm.Script(bundled.source);
    bundleCheck = {
      ok: true,
      bundleHash: bundled.bundleHash,
      bytes: Buffer.byteLength(bundled.source, 'utf8'),
      filesCount: bundled.files.length,
    };
  } catch (err) {
    bundleCheck = { ok: false, error: redactSecretText(err && err.message ? err.message : err) };
  }

  const defaultDataDir = resolveDefaultDataDir();
  const legacyDataDir = path.join(resolvedTarget, 'data');
  const targetDataDir = fs.existsSync(defaultDataDir) ? defaultDataDir : legacyDataDir;
  const targetRuntime = readJsonSafeSync(path.join(targetDataDir, 'runtime.json'), null);
  const deployCheck = {
    targetDir: resolvedTarget,
    dataDir: targetDataDir,
    installed:
      fs.existsSync(path.join(resolvedTarget, 'plugin.json')) &&
      fs.existsSync(path.join(resolvedTarget, 'sidecars', 'paw-pace', 'main.mjs')),
    hasDataDir: fs.existsSync(targetDataDir),
    runtime: targetRuntime
      ? {
          host: targetRuntime.host || '127.0.0.1',
          port: Number(targetRuntime.port || 0),
          pid: Number(targetRuntime.pid || 0),
          version: String(targetRuntime.version || ''),
        }
      : null,
  };

  const report = {
    ok: Boolean(manifestCheck.ok && sidecarCheck.ok && coexistenceCheck.ok && bundleCheck.ok),
    mode: live ? 'live' : 'offline',
    nodeVersion: process.version,
    nodeExecPath: process.execPath,
    pluginRoot: resolvedRoot,
    checks: {
      manifest: manifestCheck,
      sidecar: sidecarCheck,
      bundle: bundleCheck,
      coexistence: coexistenceCheck,
      deploy: deployCheck,
    },
  };

  if (!live) {
    return report;
  }

  const client = lsClient || createLanguageServerClient({ env });
  const liveChecks = {
    lsConfigured: client.isConfigured(),
    pluginsInventory: null,
    quota: null,
    cdp: null,
    shortcutsDryRun: null,
  };

  if (client.isConfigured()) {
    const pluginsRes = await client.call('GetAllPlugins', { workspaceUris: [] }, 5000);
    if (pluginsRes.ok && pluginsRes.data && Array.isArray(pluginsRes.data.plugins)) {
      const compact = pluginsRes.data.plugins.map((p) => {
        const segs = String(p.path || '').split(/[\\/]/).filter(Boolean);
        return {
          name: String(p.name || ''),
          dir: segs[segs.length - 1] || '',
          disabled: Boolean(p.disabled),
        };
      });
      const selfEntries = compact.filter((p) => p.name === PLUGIN_NAME || p.dir === PLUGIN_NAME);
      liveChecks.pluginsInventory = {
        ok: true,
        totalPlugins: compact.length,
        discoveredSelf: selfEntries,
        nameCollision: selfEntries.length > 1,
        plugins: compact,
      };
    } else {
      liveChecks.pluginsInventory = {
        ok: false,
        error: redactSecretText((pluginsRes && pluginsRes.error) || 'Empty GetAllPlugins response'),
      };
    }

    const qRes = await client.retrieveUserQuotaSummary({ forceRefresh: false });
    let parsedQuota = qRes.ok ? parseUserQuotaSummary(qRes.data) : null;
    const rawKeys = qRes.ok && qRes.data && typeof qRes.data === 'object' ? Object.keys(qRes.data) : [];

    if (!parsedQuota || parsedQuota.pools.length === 0) {
      const stRes = await client.getUserStatus();
      const fb = stRes.ok ? parseGetUserStatusFallback(stRes.data) : null;
      if (fb && fb.pools.length > 0) {
        parsedQuota = fb;
      }
      liveChecks.quota = {
        ok: Boolean(parsedQuota && parsedQuota.pools.length > 0),
        primaryRawKeys: rawKeys,
        primaryError: qRes.ok ? '' : redactSecretText(qRes.error),
        summary: summarizeParsedQuota(parsedQuota),
      };
    } else {
      liveChecks.quota = {
        ok: true,
        primaryRawKeys: rawKeys,
        summary: summarizeParsedQuota(parsedQuota),
      };
    }
  }

  const discoveredPort = discoverActivePort({ env });
  if (discoveredPort && discoveredPort.port) {
    try {
      const targets = await listEligibleTargets(discoveredPort.port);
      liveChecks.cdp = {
        ok: true,
        port: discoveredPort.port,
        eligibleTargetCount: targets.length,
        targets: targets.map((t) => ({
          title: redactSecretText(String(t.title || '')).slice(0, 80),
          scheme: String(t.url || '').split(':')[0] || '',
        })),
      };
    } catch (err) {
      liveChecks.cdp = {
        ok: false,
        port: discoveredPort.port,
        error: redactSecretText(err && err.message ? err.message : err),
      };
    }
  } else {
    liveChecks.cdp = {
      ok: false,
      port: null,
      note: 'DevToolsActivePort not found (host may be bare-launched or stopped)',
    };
  }

  try {
    const scRes = await guardShortcuts({ dryRun: true });
    liveChecks.shortcutsDryRun = {
      ok: scRes.ok,
      platform: scRes.platform,
      scanned: scRes.scanned,
      matched: scRes.matched,
      alreadyOkCount: Array.isArray(scRes.alreadyOk) ? scRes.alreadyOk.length : 0,
      needsPatchCount: Array.isArray(scRes.patched) ? scRes.patched.length : 0,
    };
  } catch (err) {
    liveChecks.shortcutsDryRun = {
      ok: false,
      error: redactSecretText(err && err.message ? err.message : err),
    };
  }

  report.live = liveChecks;
  return report;
}

function parseDoctorArgs(argv) {
  const opts = { live: false, targetDir: resolveDefaultTargetDir() };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--live') opts.live = true;
    else if (argv[i] === '--target' && argv[i + 1]) opts.targetDir = path.resolve(argv[++i]);
  }
  return opts;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const opts = parseDoctorArgs(process.argv.slice(2));
  const report = await runDoctor(opts);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}
