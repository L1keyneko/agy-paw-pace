import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PLUGIN_VERSION } from '../shared/constants.mjs';
import { redactSecretText } from '../shared/fs-safe.mjs';
import { DEFAULT_LOCALE, t } from '../shared/i18n.mjs';

export const CODE_FILES = Object.freeze(['plugin.json', 'package.json', 'README.md', 'README.en.md']);
export const CODE_DIRS = Object.freeze(['assets', 'sidecars', 'src', 'renderer']);
const EXCLUDED_REL_PREFIXES = Object.freeze(['assets/screenshots/']);

function isExcludedRelPath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/');
  return EXCLUDED_REL_PREFIXES.some((prefix) => norm === prefix.slice(0, -1) || norm.startsWith(prefix));
}

export const ALLOWED_DOWNLOAD_HOSTS = Object.freeze(
  new Set([
    'github.com',
    'api.github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'codeload.github.com',
  ])
);

const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * 解析并严格校验 GitHub 仓库输入（支持 owner/repo 或 https://github.com/owner/repo）。
 */
export function parseGitHubRepo(raw) {
  const input = String(raw || '').trim();
  if (!input) return null;

  let slug = input;
  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'github.com') return null;
      slug = u.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    } catch {
      return null;
    }
  } else {
    slug = slug.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  }

  if (!REPO_SLUG_RE.test(slug) || slug.includes('..')) return null;
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

/**
 * 比较 SemVer 版本号，返回 -1 (a < b), 0 (a == b), 1 (a > b)。
 */
export function compareSemver(a, b) {
  const parse = (v) => {
    const clean = String(v || '').trim().replace(/^v/i, '');
    const [core, pre = ''] = clean.split('-', 2);
    const nums = core.split('.').map((n) => {
      const x = Number.parseInt(n, 10);
      return Number.isFinite(x) ? x : 0;
    });
    return {
      major: nums[0] || 0,
      minor: nums[1] || 0,
      patch: nums[2] || 0,
      pre,
    };
  };

  const pa = parse(a);
  const pb = parse(b);
  for (const k of ['major', 'minor', 'patch']) {
    if (pa[k] < pb[k]) return -1;
    if (pa[k] > pb[k]) return 1;
  }
  if (!pa.pre && !pb.pre) return 0;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre) < 0 ? -1 : pa.pre.localeCompare(pb.pre) > 0 ? 1 : 0;
}

/**
 * 仅允许 HTTPS 且属于官方 GitHub 域名的下载链接。
 */
export function isAllowedGitHubDownloadUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:') return false;
    return ALLOWED_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * 解析 .sha256 或 SHA256SUMS 文本，提取目标文件的 64 位 hex 摘要。
 */
export function parseSha256Text(text, targetFileName = '') {
  const lines = String(text || '').split(/\r?\n/);
  const wanted = path.basename(String(targetFileName || '')).toLowerCase();
  let firstHex = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^([a-fA-F0-9]{64})(?:[\s*]+(.+))?$/.exec(trimmed);
    if (!match) continue;
    const hex = match[1].toLowerCase();
    const fileCol = match[2] ? path.basename(match[2].trim()).toLowerCase() : '';
    if (!firstHex) firstHex = hex;
    if (wanted && fileCol === wanted) return hex;
  }
  return wanted && lines.filter((l) => l.trim()).length > 1 ? '' : firstHex;
}

/**
 * 使用常量时间比对校验 Buffer 的 SHA-256 摘要。
 */
export function verifySha256Buffer(buffer, expectedHex) {
  const normalized = String(expectedHex || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) return false;
  const actualHex = crypto.createHash('sha256').update(buffer).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(actualHex, 'utf8'), Buffer.from(normalized, 'utf8'));
}

/**
 * 防 Zip-Slip：校验解压路径严格位于 baseDir 内部。
 */
export function assertSafeExtractPath(baseDir, entryRelPath) {
  const raw = String(entryRelPath || '');
  if (!raw || path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) {
    throw new Error(`Unsafe archive entry path: ${raw}`);
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, raw);
  const rel = path.relative(resolvedBase, resolvedTarget);
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Archive path traversal blocked: ${raw}`);
  }
  return resolvedTarget;
}

/**
 * 判定更新变更范围：renderer_only 可直接热重注，sidecar 需要优雅重启子进程。
 */
export function classifyChangedScope(changedRelPaths = []) {
  const paths = Array.isArray(changedRelPaths) ? changedRelPaths.filter(Boolean) : [];
  if (paths.length === 0) return 'none';
  const allRendererOrEngine = paths.every((p) => {
    const norm = String(p).replace(/\\/g, '/').replace(/^\/+/, '');
    return norm.startsWith('renderer/') || norm.startsWith('src/engine/');
  });
  return allRendererOrEngine ? 'renderer_only' : 'sidecar';
}

export function detectDeployMode(pluginRoot, fsImpl = fs) {
  return fsImpl.existsSync(path.join(path.resolve(pluginRoot), '.git')) ? 'git' : 'release';
}

function execFilePromise(file, args, options = {}, execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    execFileImpl(
      file,
      args,
      {
        shell: false,
        windowsHide: true,
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        ...options,
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(redactSecretText(stderr || err.message)));
          return;
        }
        resolve({ stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
      }
    );
  });
}

function collectFilesRecursive(rootDir, relBase = '') {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = relBase ? path.posix.join(relBase, entry.name) : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) out.push(...collectFilesRecursive(full, rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function resolveStagingRoot(extractRoot) {
  if (fs.existsSync(path.join(extractRoot, 'plugin.json'))) return extractRoot;
  const entries = fs.readdirSync(extractRoot, { withFileTypes: true }).filter((e) => e.isDirectory());
  if (entries.length === 1) {
    const candidate = path.join(extractRoot, entries[0].name);
    if (fs.existsSync(path.join(candidate, 'plugin.json'))) return candidate;
  }
  return extractRoot;
}

/**
 * 仅同步白名单代码目录与文件至 pluginRoot，严格保留 data/ 与 .git/。
 */
export function syncStagingToPluginRoot({ stagingDir, pluginRoot } = {}) {
  const srcRoot = resolveStagingRoot(path.resolve(stagingDir));
  const dstRoot = path.resolve(pluginRoot);

  const expected = new Set();
  const copied = [];
  const pruned = [];
  const changedFiles = [];

  const fileChanged = (srcFile, dstFile) => {
    if (!fs.existsSync(dstFile)) return true;
    const a = fs.readFileSync(srcFile);
    const b = fs.readFileSync(dstFile);
    return !a.equals(b);
  };

  for (const file of CODE_FILES) {
    const srcFile = path.join(srcRoot, file);
    if (!fs.existsSync(srcFile)) continue;
    expected.add(file);
    const dstFile = path.join(dstRoot, file);
    if (fileChanged(srcFile, dstFile)) changedFiles.push(file);
    fs.mkdirSync(dstRoot, { recursive: true });
    fs.copyFileSync(srcFile, dstFile);
    copied.push(file);
  }

  for (const dir of CODE_DIRS) {
    const srcSub = path.join(srcRoot, dir);
    const dstSub = path.join(dstRoot, dir);
    for (const rel of collectFilesRecursive(srcSub, dir).filter((p) => !isExcludedRelPath(p))) {
      expected.add(rel);
      const srcFile = path.join(srcRoot, ...rel.split('/'));
      const dstFile = path.join(dstRoot, ...rel.split('/'));
      if (fileChanged(srcFile, dstFile)) changedFiles.push(rel);
      fs.mkdirSync(path.dirname(dstFile), { recursive: true });
      fs.copyFileSync(srcFile, dstFile);
      copied.push(rel);
    }
    if (fs.existsSync(dstSub)) {
      for (const rel of collectFilesRecursive(dstSub, dir)) {
        if (!expected.has(rel)) {
          fs.unlinkSync(path.join(dstRoot, ...rel.split('/')));
          pruned.push(rel);
          changedFiles.push(rel);
        }
      }
    }
  }

  return {
    copied,
    pruned,
    changedFiles,
    changedScope: classifyChangedScope(changedFiles),
  };
}

async function defaultExtractZip(zipPath, destDir, execFileImpl = execFile) {
  if (process.platform === 'win32') {
    await execFilePromise(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Expand-Archive -LiteralPath $env:PAW_PACE_ZIP -DestinationPath $env:PAW_PACE_DEST -Force',
      ],
      { env: { ...process.env, PAW_PACE_ZIP: zipPath, PAW_PACE_DEST: destDir } },
      execFileImpl
    );
    return;
  }
  await execFilePromise('unzip', ['-q', '-o', zipPath, '-d', destDir], {}, execFileImpl);
}

function validateExtractedTree(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    assertSafeExtractPath(dir, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Unsafe symlink in archive: ${entry.name}`);
    }
    if (entry.isDirectory()) {
      validateExtractedTree(full);
    }
  }
}

/**
 * 检查 GitHub 更新（自动识别 Git 仓库或 Releases 发布包模式）。
 */
export async function checkForUpdates({
  pluginRoot,
  currentVersion = PLUGIN_VERSION,
  repo = '',
  mode = 'auto',
  locale = DEFAULT_LOCALE,
  fetchImpl = globalThis.fetch,
  execFileImpl = execFile,
} = {}) {
  const resolvedRoot = path.resolve(pluginRoot);
  const effectiveMode = mode === 'auto' ? detectDeployMode(resolvedRoot) : mode;

  if (effectiveMode === 'git') {
    try {
      await execFilePromise('git', ['-c', 'core.fsmonitor=false', 'fetch', '--quiet'], { cwd: resolvedRoot }, execFileImpl);
      const countRes = await execFilePromise(
        'git',
        ['-c', 'core.fsmonitor=false', 'rev-list', '--count', 'HEAD..@{u}'],
        { cwd: resolvedRoot },
        execFileImpl
      );
      const behindCount = Number.parseInt(countRes.stdout, 10) || 0;
      let latestSummary = '';
      if (behindCount > 0) {
        const logRes = await execFilePromise(
          'git',
          ['-c', 'core.fsmonitor=false', 'log', '-n', '5', '--oneline', 'HEAD..@{u}'],
          { cwd: resolvedRoot },
          execFileImpl
        );
        latestSummary = logRes.stdout;
      }
      return {
        ok: true,
        mode: 'git',
        currentVersion,
        hasUpdate: behindCount > 0,
        behindCount,
        latestVersion: behindCount > 0 ? `+${behindCount} commits` : currentVersion,
        notes: latestSummary,
        checkedAtMs: Date.now(),
      };
    } catch (err) {
      const parsedRepo = parseGitHubRepo(repo);
      if (!parsedRepo) {
        return {
          ok: false,
          mode: 'git',
          currentVersion,
          hasUpdate: false,
          error: redactSecretText(err && err.message ? err.message : 'Git check failed'),
          checkedAtMs: Date.now(),
        };
      }
      // 无 upstream 时回退 Release API 检查
    }
  }

  const parsedRepo = parseGitHubRepo(repo);
  if (!parsedRepo) {
    return {
      ok: false,
      mode: 'release',
      currentVersion,
      hasUpdate: false,
      error: t('updater.err.invalidRepo', null, locale),
      checkedAtMs: Date.now(),
    };
  }

  try {
    const apiUrl = `https://api.github.com/repos/${parsedRepo.slug}/releases/latest`;
    const res = await fetchImpl(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'agy-paw-pace-updater',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res || !res.ok) {
      return {
        ok: false,
        mode: 'release',
        currentVersion,
        hasUpdate: false,
        error: t('updater.err.httpStatus', { status: res ? res.status : 'unknown' }, locale),
        checkedAtMs: Date.now(),
      };
    }

    const release = await res.json();
    const latestVersion = String(release.tag_name || release.name || '').replace(/^v/i, '').trim();
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const zipAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.zip')) || null;
    const shaAsset =
      assets.find((a) => {
        const n = String(a.name || '').toLowerCase();
        return n.endsWith('.sha256') || n === 'sha256sums' || n === 'sha256sums.txt';
      }) || null;

    const hasUpdate = Boolean(latestVersion && compareSemver(currentVersion, latestVersion) < 0);
    return {
      ok: true,
      mode: 'release',
      repo: parsedRepo.slug,
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      hasUpdate,
      htmlUrl: String(release.html_url || ''),
      notes: String(release.body || '').slice(0, 2000),
      zipAsset: zipAsset
        ? { name: String(zipAsset.name || ''), url: String(zipAsset.browser_download_url || '') }
        : null,
      shaAsset: shaAsset
        ? { name: String(shaAsset.name || ''), url: String(shaAsset.browser_download_url || '') }
        : null,
      checkedAtMs: Date.now(),
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'release',
      currentVersion,
      hasUpdate: false,
      error: redactSecretText(err && err.message ? err.message : 'Release check failed'),
      checkedAtMs: Date.now(),
    };
  }
}

/**
 * 应用更新：Git 模式 ff-only 拉取；Release 模式强校验 SHA-256 后原子替换并保留 data/。
 */
export async function applyUpdate({
  pluginRoot,
  currentVersion = PLUGIN_VERSION,
  repo = '',
  mode = 'auto',
  locale = DEFAULT_LOCALE,
  checkResult = null,
  expectedSha256 = '',
  fetchImpl = globalThis.fetch,
  execFileImpl = execFile,
  extractZipImpl = null,
} = {}) {
  const resolvedRoot = path.resolve(pluginRoot);
  const effectiveMode = mode === 'auto' ? detectDeployMode(resolvedRoot) : mode;

  if (effectiveMode === 'git') {
    const statusRes = await execFilePromise(
      'git',
      ['-c', 'core.fsmonitor=false', 'status', '--porcelain'],
      { cwd: resolvedRoot },
      execFileImpl
    );
    if (statusRes.stdout) {
      return {
        ok: false,
        mode: 'git',
        error: t('updater.err.dirtyWorktree', null, locale),
      };
    }

    const beforeHead = (
      await execFilePromise(
        'git',
        ['-c', 'core.fsmonitor=false', 'rev-parse', 'HEAD'],
        { cwd: resolvedRoot },
        execFileImpl
      )
    ).stdout;

    await execFilePromise('git', ['-c', 'core.fsmonitor=false', 'fetch', '--quiet'], { cwd: resolvedRoot }, execFileImpl);
    await execFilePromise(
      'git',
      ['-c', 'core.fsmonitor=false', 'pull', '--ff-only', '--no-recurse-submodules'],
      { cwd: resolvedRoot },
      execFileImpl
    );

    const diffRes = await execFilePromise(
      'git',
      ['-c', 'core.fsmonitor=false', 'diff', '--name-only', beforeHead, 'HEAD'],
      { cwd: resolvedRoot },
      execFileImpl
    );
    const changedFiles = diffRes.stdout ? diffRes.stdout.split(/\r?\n/).filter(Boolean) : [];
    const changedScope = classifyChangedScope(changedFiles);
    return {
      ok: true,
      mode: 'git',
      fromVersion: currentVersion,
      toVersion: currentVersion,
      changedFiles,
      changedScope,
      needsRestart: changedScope === 'sidecar',
    };
  }

  const latest =
    checkResult && checkResult.ok
      ? checkResult
      : await checkForUpdates({ pluginRoot: resolvedRoot, currentVersion, repo, mode: 'release', locale, fetchImpl });

  if (!latest.ok) {
    return { ok: false, mode: 'release', error: latest.error || t('updater.err.checkFailed', null, locale) };
  }
  if (!latest.zipAsset || !latest.zipAsset.url) {
    return { ok: false, mode: 'release', error: t('updater.err.noZipAsset', null, locale) };
  }
  if (!isAllowedGitHubDownloadUrl(latest.zipAsset.url)) {
    return { ok: false, mode: 'release', error: t('updater.err.untrustedDownloadHost', null, locale) };
  }

  let shaHex = String(expectedSha256 || '').trim().toLowerCase();
  if (!shaHex) {
    if (!latest.shaAsset || !latest.shaAsset.url || !isAllowedGitHubDownloadUrl(latest.shaAsset.url)) {
      return { ok: false, mode: 'release', error: t('updater.err.missingShaFile', null, locale) };
    }
    const shaRes = await fetchImpl(latest.shaAsset.url, { signal: AbortSignal.timeout(8000) });
    if (!shaRes || !shaRes.ok) {
      return { ok: false, mode: 'release', error: t('updater.err.shaDownloadFailed', null, locale) };
    }
    shaHex = parseSha256Text(await shaRes.text(), latest.zipAsset.name);
  }
  if (!/^[a-f0-9]{64}$/.test(shaHex)) {
    return { ok: false, mode: 'release', error: t('updater.err.invalidShaValue', null, locale) };
  }

  const zipRes = await fetchImpl(latest.zipAsset.url, { signal: AbortSignal.timeout(20_000) });
  if (!zipRes || !zipRes.ok) {
    return { ok: false, mode: 'release', error: t('updater.err.zipDownloadFailed', null, locale) };
  }
  const zipBuf = Buffer.from(await zipRes.arrayBuffer());
  if (!verifySha256Buffer(zipBuf, shaHex)) {
    return { ok: false, mode: 'release', error: t('updater.err.shaMismatch', null, locale) };
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-upd-'));
  try {
    const zipPath = path.join(tmpRoot, 'release.zip');
    const extractDir = path.join(tmpRoot, 'extract');
    fs.writeFileSync(zipPath, zipBuf);
    fs.mkdirSync(extractDir, { recursive: true });

    if (typeof extractZipImpl === 'function') {
      await extractZipImpl(zipPath, extractDir);
    } else {
      await defaultExtractZip(zipPath, extractDir, execFileImpl);
    }
    validateExtractedTree(extractDir);

    const synced = syncStagingToPluginRoot({ stagingDir: extractDir, pluginRoot: resolvedRoot });
    return {
      ok: true,
      mode: 'release',
      fromVersion: currentVersion,
      toVersion: latest.latestVersion || currentVersion,
      changedFiles: synced.changedFiles,
      changedScope: synced.changedScope,
      needsRestart: synced.changedScope === 'sidecar',
      copied: synced.copied,
      pruned: synced.pruned,
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}
