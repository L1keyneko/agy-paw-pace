import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT_CACHE = new Map();
const MAX_PORT_CACHE_SIZE = 16;
const MAX_PORT_FILE_BYTES = 2048;

function setBoundedCache(key, value) {
  if (PORT_CACHE.has(key)) PORT_CACHE.delete(key);
  else if (PORT_CACHE.size >= MAX_PORT_CACHE_SIZE) {
    const oldest = PORT_CACHE.keys().next().value;
    if (oldest !== undefined) PORT_CACHE.delete(oldest);
  }
  PORT_CACHE.set(key, value);
}

/**
 * 清理 DevToolsActivePort 解析缓存（供测试或重连使用）。
 */
export function clearPortFileCache() {
  PORT_CACHE.clear();
}

/**
 * 解析当前平台下 Antigravity DevToolsActivePort 候选路径。
 */
export function resolvePortFileCandidates({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
} = {}) {
  const candidates = [];
  if (platform === 'win32') {
    const appData = env?.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    candidates.push(path.join(appData, 'Antigravity', 'DevToolsActivePort'));
  } else if (platform === 'darwin') {
    candidates.push(path.join(homeDir, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));
  } else {
    const xdg = env?.XDG_CONFIG_HOME || path.join(homeDir, '.config');
    candidates.push(path.join(xdg, 'Antigravity', 'DevToolsActivePort'));
  }
  return candidates;
}

function parsePortNumber(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,5}$/.test(text)) return null;
  const port = Number(text);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}

/**
 * 发现本地 Antigravity 调试端口（读取环境变量或 DevToolsActivePort）。
 */
export function discoverActivePort({
  overridePort = null,
  customPortFile = null,
  env = process.env,
  platform = process.platform,
  homeDir = os.homedir(),
  fsImpl = fs,
} = {}) {
  if (overridePort !== null && overridePort !== undefined && overridePort !== '') {
    const port = parsePortNumber(overridePort);
    if (port) {
      return { port, wsPath: '', sourceFile: 'override' };
    }
  }

  const envPort = env?.PAW_PACE_CDP_PORT || env?.AG_CDP_PORT;
  if (envPort) {
    const port = parsePortNumber(envPort);
    if (port) {
      return { port, wsPath: '', sourceFile: 'env' };
    }
  }

  const files = customPortFile
    ? [customPortFile]
    : resolvePortFileCandidates({ platform, env, homeDir });

  for (const file of files) {
    const key = path.resolve(file);
    try {
      const st = fsImpl.statSync(file);
      if (!st || !st.isFile()) {
        PORT_CACHE.delete(key);
        continue;
      }

      const sig = `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
      const cached = PORT_CACHE.get(key);
      if (cached && cached.sig === sig) {
        if (cached.result) return cached.result;
        continue;
      }

      if (st.size > MAX_PORT_FILE_BYTES) {
        setBoundedCache(key, { sig, result: null });
        continue;
      }

      const text = fsImpl.readFileSync(file, 'utf8');
      if (text.length > MAX_PORT_FILE_BYTES) {
        setBoundedCache(key, { sig, result: null });
        continue;
      }

      const lines = text.split(/\r?\n/);
      const port = parsePortNumber(lines[0]);
      const wsPath = typeof lines[1] === 'string' ? lines[1].trim() : '';
      const result = port ? { port, wsPath, sourceFile: key } : null;
      setBoundedCache(key, { sig, result });
      if (result) return result;
    } catch {
      PORT_CACHE.delete(key);
    }
  }

  return null;
}

/**
 * 评估宿主调试状态：cdp_ready / bare_launch_suspected / host_not_detected。
 */
export function evaluateLaunchState({ discoveredPort, hostProcessDetected = false } = {}) {
  if (discoveredPort && discoveredPort.port) {
    return 'cdp_ready';
  }
  return hostProcessDetected ? 'bare_launch_suspected' : 'host_not_detected';
}
