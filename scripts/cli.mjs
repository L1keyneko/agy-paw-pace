#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_NAME, PLUGIN_VERSION } from '../src/shared/constants.mjs';
import { resolveDefaultDataDir } from '../src/store/data-store.mjs';
import {
  PATCHED_SHORTCUTS_FILENAME,
  guardShortcuts,
  restorePatchedShortcuts,
} from '../src/updater/shortcut-guard.mjs';
import { resolveDefaultTargetDir, runSetup } from './setup.mjs';
import { runDoctor } from './doctor.mjs';

const VALID_COMMANDS = new Set([
  'install',
  'uninstall',
  'status',
  'doctor',
  'guard-shortcuts',
  'restore-shortcuts',
  'help',
  'version',
]);

export function formatHelpText() {
  return [
    `${PLUGIN_NAME} v${PLUGIN_VERSION} - Zero-ASAR quota pacing bar & pixel pet for Antigravity 2.0`,
    '',
    'Usage / 用法:',
    `  npx ${PLUGIN_NAME}@latest [command] [options]`,
    '',
    'Commands / 子命令:',
    '  install             Deploy plugin & guard shortcuts (default / 默认)',
    '  uninstall           Restore shortcuts & remove plugin code (preserves ~/.agy-paw-pace)',
    '  status              Show install & persistent data status',
    '  doctor              Run offline contract checks (--live for read-only live diagnostics)',
    '  guard-shortcuts     Add --remote-debugging-port=0 to Antigravity shortcuts',
    '  restore-shortcuts   Remove --remote-debugging-port=0 from patched shortcuts',
    '  help                Show this help message',
    '',
    'Options / 选项:',
    '  --dry-run           Preview changes without writing to disk',
    '  --no-shortcuts      Skip shortcut guard/restore during install/uninstall',
    '  --purge-data        Also delete persistent user data when uninstalling',
    '  --live              Enable live read-only checks for doctor',
    '  --target <dir>      Override plugin install directory',
    '  --json              Output raw JSON',
    '  -v, --version       Print version',
    '  -h, --help          Show help',
  ].join('\n');
}

export function parseCliArgs(argv = []) {
  const opts = {
    command: 'install',
    commandExplicit: false,
    dryRun: false,
    noShortcuts: false,
    purgeData: false,
    live: false,
    json: false,
    targetDir: resolveDefaultTargetDir(),
    unknownArgs: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') {
      opts.command = 'help';
      opts.commandExplicit = true;
    } else if (a === '-v' || a === '--version') {
      opts.command = 'version';
      opts.commandExplicit = true;
    } else if (a === '--dry-run') {
      opts.dryRun = true;
    } else if (a === '--no-shortcuts') {
      opts.noShortcuts = true;
    } else if (a === '--purge-data') {
      opts.purgeData = true;
    } else if (a === '--live') {
      opts.live = true;
    } else if (a === '--json') {
      opts.json = true;
    } else if (a === '--target') {
      if (argv[i + 1] && !argv[i + 1].startsWith('-')) {
        opts.targetDir = path.resolve(argv[++i]);
      } else {
        opts.unknownArgs.push('--target (missing value)');
      }
    } else if (a === '--install' || a === '--uninstall' || a === '--status' || a === '--guard-shortcuts' || a === '--restore-shortcuts') {
      opts.command = a.slice(2);
      opts.commandExplicit = true;
    } else if (!a.startsWith('-') && !opts.commandExplicit) {
      if (VALID_COMMANDS.has(a)) {
        opts.command = a;
        opts.commandExplicit = true;
      } else {
        opts.unknownArgs.push(a);
      }
    } else {
      opts.unknownArgs.push(a);
    }
  }

  return opts;
}

function resolveEffectiveDataDir(targetDir) {
  const defaultTarget = path.resolve(resolveDefaultTargetDir());
  return path.resolve(targetDir).toLowerCase() === defaultTarget.toLowerCase()
    ? resolveDefaultDataDir()
    : path.join(path.resolve(targetDir), 'data');
}

function formatShortcutNote(shortcutsRes, action) {
  if (!shortcutsRes) return 'Shortcuts: skipped (--no-shortcuts)';
  if (shortcutsRes.platform === 'darwin') {
    return 'Shortcuts: macOS auto-patching is not supported yet; launch Antigravity with --remote-debugging-port=0 manually.';
  }
  const patchedCount = Array.isArray(shortcutsRes.patched)
    ? shortcutsRes.patched.length
    : Array.isArray(shortcutsRes.restored)
      ? shortcutsRes.restored.length
      : 0;
  const alreadyOkCount = Array.isArray(shortcutsRes.alreadyOk) ? shortcutsRes.alreadyOk.length : 0;
  if (action === 'restore') {
    return `Shortcuts: restored ${patchedCount} shortcut(s).`;
  }
  return `Shortcuts: matched ${shortcutsRes.matched ?? 0}, patched ${patchedCount}, already configured ${alreadyOkCount}.`;
}

export async function runCli(argv = [], deps = {}) {
  const opts = parseCliArgs(argv);
  const setupFn = deps.runSetup || runSetup;
  const guardFn = deps.guardShortcuts || guardShortcuts;
  const restoreFn = deps.restorePatchedShortcuts || restorePatchedShortcuts;
  const doctorFn = deps.runDoctor || runDoctor;
  const stdout = deps.stdout || ((line) => console.log(line));
  const stderr = deps.stderr || ((line) => console.error(line));

  if (opts.unknownArgs.length > 0) {
    stderr(`Unknown argument(s): ${opts.unknownArgs.join(', ')}`);
    stderr(`Run "npx ${PLUGIN_NAME}@latest --help" for usage.`);
    return { exitCode: 1, ok: false, error: 'unknown_args', unknownArgs: opts.unknownArgs };
  }

  if (opts.command === 'help') {
    stdout(formatHelpText());
    return { exitCode: 0, ok: true, command: 'help' };
  }

  if (opts.command === 'version') {
    if (opts.json) {
      stdout(JSON.stringify({ name: PLUGIN_NAME, version: PLUGIN_VERSION }, null, 2));
    } else {
      stdout(`${PLUGIN_NAME} v${PLUGIN_VERSION}`);
    }
    return { exitCode: 0, ok: true, command: 'version', version: PLUGIN_VERSION };
  }

  const effectiveDataDir = resolveEffectiveDataDir(opts.targetDir);
  const patchLogPath = path.join(effectiveDataDir, PATCHED_SHORTCUTS_FILENAME);

  if (opts.command === 'status') {
    const res = setupFn({ action: 'status', targetDir: opts.targetDir });
    if (opts.json) {
      stdout(JSON.stringify(res, null, 2));
    } else {
      stdout(`${PLUGIN_NAME} v${PLUGIN_VERSION}`);
      stdout(`Installed: ${res.installed ? 'yes' : 'no'}`);
      stdout(`Plugin dir: ${res.targetDir}`);
      stdout(`Data dir:   ${res.dataDir} (${res.hasDataDir ? 'exists' : 'not created yet'})`);
    }
    return { exitCode: 0, ok: true, command: 'status', result: res };
  }

  if (opts.command === 'doctor') {
    const report = await doctorFn({ live: opts.live, targetDir: opts.targetDir });
    stdout(JSON.stringify(report, null, 2));
    return { exitCode: report.ok ? 0 : 1, ok: Boolean(report.ok), command: 'doctor', result: report };
  }

  if (opts.command === 'guard-shortcuts') {
    const res = await guardFn({ dryRun: opts.dryRun, patchLogPath });
    if (opts.json) {
      stdout(JSON.stringify(res, null, 2));
    } else {
      stdout(`${opts.dryRun ? '[dry-run] ' : ''}${formatShortcutNote(res, 'guard')}`);
    }
    return { exitCode: res.ok === false ? 1 : 0, ok: res.ok !== false, command: 'guard-shortcuts', result: res };
  }

  if (opts.command === 'restore-shortcuts') {
    const res = await restoreFn({ dryRun: opts.dryRun, patchLogPath });
    if (opts.json) {
      stdout(JSON.stringify(res, null, 2));
    } else {
      stdout(`${opts.dryRun ? '[dry-run] ' : ''}${formatShortcutNote(res, 'restore')}`);
    }
    return { exitCode: res.ok === false ? 1 : 0, ok: res.ok !== false, command: 'restore-shortcuts', result: res };
  }

  if (opts.command === 'uninstall') {
    const shortcuts = opts.noShortcuts
      ? null
      : await restoreFn({ dryRun: opts.dryRun, patchLogPath });
    const setup = setupFn({
      action: 'uninstall',
      targetDir: opts.targetDir,
      dryRun: opts.dryRun,
      purgeData: opts.purgeData,
    });
    const payload = { ok: true, command: 'uninstall', dryRun: opts.dryRun, setup, shortcuts };
    if (opts.json) {
      stdout(JSON.stringify(payload, null, 2));
    } else {
      const prefix = opts.dryRun ? '[dry-run] ' : '';
      stdout(`${prefix}Uninstalled ${PLUGIN_NAME} from ${setup.targetDir}`);
      stdout(`${prefix}${formatShortcutNote(shortcuts, 'restore')}`);
      stdout(
        setup.preservedData
          ? `${prefix}Persistent data preserved at: ${setup.dataDir}`
          : `${prefix}Persistent data removed: ${setup.dataDir}`
      );
    }
    return { exitCode: 0, ...payload };
  }

  // Default: install
  const setup = setupFn({
    action: 'install',
    targetDir: opts.targetDir,
    dryRun: opts.dryRun,
  });
  const shortcuts = opts.noShortcuts
    ? null
    : await guardFn({ dryRun: opts.dryRun, patchLogPath });
  const payload = { ok: true, command: 'install', dryRun: opts.dryRun, setup, shortcuts };

  if (opts.json) {
    stdout(JSON.stringify(payload, null, 2));
  } else {
    const prefix = opts.dryRun ? '[dry-run] ' : '';
    stdout(`${prefix}Deployed ${PLUGIN_NAME} v${PLUGIN_VERSION} -> ${setup.targetDir} (${setup.copied.length} files)`);
    stdout(`${prefix}${formatShortcutNote(shortcuts, 'guard')}`);
    stdout(`${prefix}Persistent data dir: ${setup.dataDir}`);
    if (!opts.dryRun) {
      stdout('');
      stdout('Next step / 下一步:');
      stdout('  Completely quit Antigravity (including the system tray icon) and relaunch it.');
      stdout('  请完全退出 Antigravity（包括系统托盘图标）后再重新启动以加载 Paw Pace。');
    }
  }
  return { exitCode: 0, ...payload };
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isExecutedDirectly()) {
  const res = await runCli(process.argv.slice(2));
  if (res.exitCode !== 0) {
    process.exit(res.exitCode);
  }
}
