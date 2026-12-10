import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJsonSafeSync, redactSecretText, writeFileAtomicSync } from '../shared/fs-safe.mjs';
import { DEFAULT_LOCALE, t } from '../shared/i18n.mjs';

export const CDP_OPT_IN_SWITCH = '--remote-debugging-port=0';
export const PATCHED_SHORTCUTS_FILENAME = 'patched-shortcuts.json';

/**
 * 纯线性扫描检测命令行是否已显式携带 --remote-debugging-port。
 */
export function hasRemoteDebuggingPortSwitch(commandLine) {
  const raw = String(commandLine || '');
  if (!raw) return false;
  const low = raw.toLowerCase();
  const needle = '--remote-debugging-port';
  let from = 0;
  while (from <= low.length - needle.length) {
    const idx = low.indexOf(needle, from);
    if (idx < 0) return false;
    const prev = idx === 0 ? ' ' : low[idx - 1];
    const afterIdx = idx + needle.length;
    const next = afterIdx >= low.length ? ' ' : low[afterIdx];
    const prevOk = prev === ' ' || prev === '\t' || prev === '"' || prev === "'";
    const nextOk = next === '=' || next === ' ' || next === '\t' || next === '"' || next === "'";
    if (prevOk && nextOk) return true;
    from = idx + needle.length;
  }
  return false;
}

/**
 * 无损追加 --remote-debugging-port=0（若已含任意 --remote-debugging-port 则原样保留）。
 */
export function appendCdpFlagToArguments(rawArgs) {
  const orig = String(rawArgs || '');
  if (hasRemoteDebuggingPortSwitch(orig)) {
    return { args: orig, changed: false };
  }
  const trimmed = orig.trim();
  if (!trimmed) {
    return { args: CDP_OPT_IN_SWITCH, changed: true };
  }
  return { args: `${trimmed} ${CDP_OPT_IN_SWITCH}`, changed: true };
}

/**
 * 纯线性词法扫描剥离 --remote-debugging-port=0，完整保留引号内空白与其余参数。
 */
export function stripCdpFlagFromArguments(rawArgs) {
  const s = String(rawArgs || '');
  if (!s) return { args: '', changed: false };
  const tokens = [];
  let i = 0;
  const len = s.length;
  let removed = false;

  while (i < len) {
    while (i < len && (s[i] === ' ' || s[i] === '\t' || s[i] === '\r' || s[i] === '\n')) i++;
    if (i >= len) break;
    const start = i;
    let inQuote = '';
    while (i < len) {
      const ch = s[i];
      if (inQuote) {
        if (ch === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (ch === inQuote) inQuote = '';
        i++;
      } else {
        if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break;
        if (ch === '"' || ch === "'") inQuote = ch;
        i++;
      }
    }
    const tok = s.slice(start, i);
    const unquoted =
      (tok.startsWith('"') && tok.endsWith('"')) || (tok.startsWith("'") && tok.endsWith("'"))
        ? tok.slice(1, -1)
        : tok;
    if (unquoted.toLowerCase() === CDP_OPT_IN_SWITCH) {
      removed = true;
    } else {
      tokens.push(tok);
    }
  }

  if (!removed) return { args: s, changed: false };
  return { args: tokens.join(' '), changed: true };
}

/**
 * 严格识别 Antigravity 主程序目标，自动排除第三方 tools、卸载器与内部子进程。
 */
export function isAntigravityShortcutTarget(targetPath, platform = process.platform) {
  const cleaned = String(targetPath || '').trim().replace(/^["']+|["']+$/g, '');
  if (!cleaned) return false;
  const lowPath = cleaned.replace(/\\/g, '/').toLowerCase();

  if (
    lowPath.includes('antigravity-tools') ||
    lowPath.includes('antigravity_tools') ||
    lowPath.includes('uninstall') ||
    lowPath.includes('language_server') ||
    lowPath.includes('crashpad')
  ) {
    return false;
  }

  const parts = lowPath.split('/');
  const base = (parts[parts.length - 1] || '').trim();
  if (!base) return false;

  if (platform === 'win32') {
    return base === 'antigravity.exe';
  }
  if (base === 'antigravity') return true;
  if (/^antigravity(?:[-_.][a-z0-9._+-]+)?\.appimage$/i.test(base)) return true;
  return false;
}

/**
 * 解析当前平台快捷方式扫描根目录（桌面 / 开始菜单 / 任务栏 / Linux applications）。
 */
export function resolveShortcutRoots({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
} = {}) {
  if (platform === 'win32') {
    const appData = env?.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    const programData = env?.ProgramData || 'C:\\ProgramData';
    const userProfile = env?.USERPROFILE || homeDir;
    const publicDir = env?.PUBLIC || 'C:\\Users\\Public';
    return [
      path.join(userProfile, 'Desktop'),
      path.join(publicDir, 'Desktop'),
      path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'),
    ];
  }
  if (platform === 'linux') {
    const xdgData = env?.XDG_DATA_HOME || path.join(homeDir, '.local', 'share');
    return [
      path.join(xdgData, 'applications'),
      path.join(homeDir, 'Desktop'),
    ];
  }
  return [];
}

/**
 * 递归扫描给定目录下的快捷方式文件（限定扩展名与深度上限）。
 */
export function scanShortcutFiles(
  roots,
  { ext = '.lnk', maxDepth = 3, maxFiles = 1000, fsImpl = fs } = {}
) {
  const results = [];
  const seen = new Set();
  const targetExt = String(ext || '.lnk').toLowerCase();

  function walk(dir, depth) {
    if (results.length >= maxFiles || depth > maxDepth) return;
    let entries;
    try {
      entries = fsImpl.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(targetExt)) {
        const resolved = path.resolve(fullPath);
        if (!seen.has(resolved)) {
          seen.add(resolved);
          results.push(resolved);
        }
      }
    }
  }

  for (const root of Array.isArray(roots) ? roots : []) {
    if (root) walk(root, 0);
  }
  return results;
}

function runPowerShell(script, envVars, execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        shell: false,
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, ...envVars },
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(redactSecretText(stderr || err.message)));
          return;
        }
        resolve(String(stdout || '').trim());
      }
    );
  });
}

/**
 * 创建默认 Windows .lnk COM 读写器（参数经环境变量传递，零字符串插值）。
 */
export function createWinLnkHandler({ execFileImpl = execFile } = {}) {
  const readScript = [
    '$sh = New-Object -ComObject WScript.Shell;',
    '$sc = $sh.CreateShortcut($env:PAW_PACE_LNK_PATH);',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
    '@{ targetPath = [string]$sc.TargetPath; arguments = [string]$sc.Arguments } | ConvertTo-Json -Compress',
  ].join(' ');

  const writeScript = [
    '$sh = New-Object -ComObject WScript.Shell;',
    '$sc = $sh.CreateShortcut($env:PAW_PACE_LNK_PATH);',
    '$sc.Arguments = [string]$env:PAW_PACE_LNK_ARGS;',
    '$sc.Save()',
  ].join(' ');

  return {
    async read(lnkPath) {
      const out = await runPowerShell(readScript, { PAW_PACE_LNK_PATH: lnkPath }, execFileImpl);
      if (!out) return { targetPath: '', arguments: '' };
      const parsed = JSON.parse(out);
      return {
        targetPath: String(parsed.targetPath || ''),
        arguments: String(parsed.arguments || ''),
      };
    },
    async writeArguments(lnkPath, nextArgs) {
      await runPowerShell(
        writeScript,
        { PAW_PACE_LNK_PATH: lnkPath, PAW_PACE_LNK_ARGS: String(nextArgs || '') },
        execFileImpl
      );
    },
  };
}

export function patchDesktopExecLine(content) {
  const lines = String(content || '').split(/\r?\n/);
  let changed = false;
  let matched = false;
  const out = lines.map((line) => {
    if (!/^\s*Exec\s*=/.test(line)) return line;
    const eqIdx = line.indexOf('=');
    const val = line.slice(eqIdx + 1).trim();
    if (!isAntigravityShortcutTarget(val.split(/\s+/)[0], 'linux')) return line;
    matched = true;
    const patched = appendCdpFlagToArguments(val);
    if (!patched.changed) return line;
    changed = true;
    return `Exec=${patched.args}`;
  });
  return { content: out.join('\n'), matched, changed };
}

export function restoreDesktopExecLine(content) {
  const lines = String(content || '').split(/\r?\n/);
  let changed = false;
  const out = lines.map((line) => {
    if (!/^\s*Exec\s*=/.test(line)) return line;
    const eqIdx = line.indexOf('=');
    const val = line.slice(eqIdx + 1).trim();
    const stripped = stripCdpFlagFromArguments(val);
    if (!stripped.changed) return line;
    changed = true;
    return `Exec=${stripped.args}`;
  });
  return { content: out.join('\n'), changed };
}

/**
 * 扫描并守护桌面 / 开始菜单 / 任务栏快捷方式的 --remote-debugging-port=0 启动参数。
 */
export async function guardShortcuts({
  dryRun = false,
  roots,
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  lnkHandler,
  patchLogPath,
  fsImpl = fs,
} = {}) {
  const scanRoots = Array.isArray(roots)
    ? roots
    : resolveShortcutRoots({ platform, env, homeDir });

  if (platform !== 'win32' && platform !== 'linux') {
    return {
      ok: true,
      dryRun,
      platform,
      scanned: 0,
      matched: 0,
      patched: [],
      alreadyOk: [],
      errors: [],
    };
  }

  const ext = platform === 'win32' ? '.lnk' : '.desktop';
  const files = scanShortcutFiles(scanRoots, { ext, fsImpl });
  const handler = platform === 'win32' ? lnkHandler || createWinLnkHandler() : null;

  const existingRecords = patchLogPath
    ? readJsonSafeSync(patchLogPath, { schemaVersion: 1, entries: {} })
    : { schemaVersion: 1, entries: {} };
  const entries =
    existingRecords && typeof existingRecords.entries === 'object' && existingRecords.entries !== null
      ? { ...existingRecords.entries }
      : {};

  let matched = 0;
  const patched = [];
  const alreadyOk = [];
  const errors = [];

  for (const filePath of files) {
    try {
      if (platform === 'win32') {
        const info = await handler.read(filePath);
        if (!isAntigravityShortcutTarget(info.targetPath, 'win32')) continue;
        matched += 1;
        const next = appendCdpFlagToArguments(info.arguments);
        if (!next.changed) {
          alreadyOk.push(filePath);
          continue;
        }
        if (!dryRun) {
          await handler.writeArguments(filePath, next.args);
          entries[filePath] = {
            targetPath: info.targetPath,
            previousArgs: info.arguments,
            patchedAtMs: Date.now(),
          };
        }
        patched.push({ path: filePath, before: info.arguments, after: next.args });
      } else {
        const raw = fsImpl.readFileSync(filePath, 'utf8');
        const res = patchDesktopExecLine(raw);
        if (!res.matched) continue;
        matched += 1;
        if (!res.changed) {
          alreadyOk.push(filePath);
          continue;
        }
        if (!dryRun) {
          writeFileAtomicSync(filePath, res.content);
          entries[filePath] = { patchedAtMs: Date.now() };
        }
        patched.push({ path: filePath });
      }
    } catch (err) {
      errors.push({ path: filePath, error: redactSecretText(err && err.message ? err.message : err) });
    }
  }

  if (!dryRun && patchLogPath && patched.length > 0) {
    writeFileAtomicSync(
      patchLogPath,
      `${JSON.stringify({ schemaVersion: 1, entries }, null, 2)}\n`
    );
  }

  return {
    ok: errors.length === 0,
    dryRun,
    platform,
    scanned: files.length,
    matched,
    patched,
    alreadyOk,
    errors,
  };
}

/**
 * 卸载时按补丁记录精确剥离 --remote-debugging-port=0，还原用户快捷方式。
 */
export async function restorePatchedShortcuts({
  dryRun = false,
  platform = process.platform,
  lnkHandler,
  patchLogPath,
  fsImpl = fs,
} = {}) {
  const record = patchLogPath
    ? readJsonSafeSync(patchLogPath, { schemaVersion: 1, entries: {} })
    : { schemaVersion: 1, entries: {} };
  const entries =
    record && typeof record.entries === 'object' && record.entries !== null ? { ...record.entries } : {};
  const handler = platform === 'win32' ? lnkHandler || createWinLnkHandler() : null;

  const restored = [];
  const errors = [];

  for (const filePath of Object.keys(entries)) {
    if (!fsImpl.existsSync(filePath)) {
      if (!dryRun) delete entries[filePath];
      continue;
    }
    try {
      if (platform === 'win32') {
        const info = await handler.read(filePath);
        const stripped = stripCdpFlagFromArguments(info.arguments);
        if (stripped.changed && !dryRun) {
          await handler.writeArguments(filePath, stripped.args);
        }
        if (!dryRun) delete entries[filePath];
        restored.push({ path: filePath, changed: stripped.changed, after: stripped.args });
      } else {
        const raw = fsImpl.readFileSync(filePath, 'utf8');
        const stripped = restoreDesktopExecLine(raw);
        if (stripped.changed && !dryRun) {
          writeFileAtomicSync(filePath, stripped.content);
        }
        if (!dryRun) delete entries[filePath];
        restored.push({ path: filePath, changed: stripped.changed });
      }
    } catch (err) {
      errors.push({ path: filePath, error: redactSecretText(err && err.message ? err.message : err) });
    }
  }

  if (!dryRun && patchLogPath) {
    writeFileAtomicSync(
      patchLogPath,
      `${JSON.stringify({ schemaVersion: 1, entries }, null, 2)}\n`
    );
  }

  return {
    ok: errors.length === 0,
    dryRun,
    restored,
    errors,
  };
}

/**
 * 裸启动单次非侵入提示守卫：同一宿主会话仅触发一次引导重启，绝不强杀正在运行的对话。
 */
export function createBareLaunchGuard() {
  let promptedKey = '';

  function evaluate({ discoveredPort, hostRunning = false, hostPid = 0, locale = DEFAULT_LOCALE } = {}) {
    if (discoveredPort) {
      promptedKey = '';
      return { bareLaunch: false, shouldPrompt: false };
    }
    if (!hostRunning) {
      return { bareLaunch: false, shouldPrompt: false };
    }
    const key = String(hostPid || 'active');
    if (promptedKey === key) {
      return { bareLaunch: true, shouldPrompt: false };
    }
    promptedKey = key;
    return {
      bareLaunch: true,
      shouldPrompt: true,
      message: t('shortcut.bareLaunchNotice', null, locale),
    };
  }

  function reset() {
    promptedKey = '';
  }

  return { evaluate, reset };
}
