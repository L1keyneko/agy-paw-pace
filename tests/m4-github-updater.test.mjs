import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUpdate,
  assertSafeExtractPath,
  checkForUpdates,
  classifyChangedScope,
  compareSemver,
  isAllowedGitHubDownloadUrl,
  parseGitHubRepo,
  parseSha256Text,
  verifySha256Buffer,
} from '../src/updater/github-updater.mjs';

test('repo parser, semver comparator, download URL whitelist, sha256, and zip-slip guards', () => {
  assert.deepEqual(parseGitHubRepo('L1keyneko/agy-paw-pace'), {
    owner: 'L1keyneko',
    repo: 'agy-paw-pace',
    slug: 'L1keyneko/agy-paw-pace',
  });
  assert.deepEqual(parseGitHubRepo('https://github.com/L1keyneko/agy-paw-pace.git'), {
    owner: 'L1keyneko',
    repo: 'agy-paw-pace',
    slug: 'L1keyneko/agy-paw-pace',
  });
  assert.equal(parseGitHubRepo('../evil/repo'), null);
  assert.equal(parseGitHubRepo('owner/repo;rm -rf'), null);

  assert.equal(compareSemver('0.1.0', 'v0.2.0'), -1);
  assert.equal(compareSemver('1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(compareSemver('1.2.3', 'v1.2.3'), 0);
  assert.equal(compareSemver('1.2.4', '1.2.3'), 1);

  assert.equal(isAllowedGitHubDownloadUrl('https://github.com/a/b/releases/download/v1/pkg.zip'), true);
  assert.equal(isAllowedGitHubDownloadUrl('http://github.com/a/b/pkg.zip'), false);
  assert.equal(isAllowedGitHubDownloadUrl('https://evil.example.com/pkg.zip'), false);

  const buf = Buffer.from('paw-pace-archive-content', 'utf8');
  const hex = crypto.createHash('sha256').update(buf).digest('hex');
  assert.equal(verifySha256Buffer(buf, hex), true);
  assert.equal(verifySha256Buffer(buf, '0'.repeat(64)), false);
  assert.equal(parseSha256Text(`${hex}  agy-paw-pace.zip\n`, 'agy-paw-pace.zip'), hex);

  assert.throws(() => assertSafeExtractPath('/tmp/extract', '../escape.txt'), /traversal|Unsafe/);
  assert.throws(() => assertSafeExtractPath('/tmp/extract', '/etc/passwd'), /Unsafe/);
  assert.equal(classifyChangedScope(['renderer/paw-pace-client.js', 'src/engine/index.mjs']), 'renderer_only');
  assert.equal(classifyChangedScope(['renderer/paw-pace-client.js', 'src/daemon/http-server.mjs']), 'sidecar');
});

test('git mode updater blocks dirty tree and runs ff-only pull classifying changedScope', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-git-upd-'));
  try {
    fs.mkdirSync(path.join(tmpDir, '.git'));

    // 脏工作区拒绝
    const dirtyRes = await applyUpdate({
      pluginRoot: tmpDir,
      mode: 'git',
      execFileImpl: (file, args, opts, cb) => {
        if (args.includes('status')) return cb(null, ' M renderer/paw-pace-client.js', '');
        cb(null, '', '');
      },
    });
    assert.equal(dirtyRes.ok, false);
    assert.match(dirtyRes.error, /未提交改动/);

    // 干净工作区严格 ff-only pull
    const cmds = [];
    const cleanRes = await applyUpdate({
      pluginRoot: tmpDir,
      mode: 'git',
      execFileImpl: (file, args, opts, cb) => {
        cmds.push([file, ...args]);
        if (args.includes('status')) return cb(null, '', '');
        if (args.includes('rev-parse')) return cb(null, 'aaaa1111', '');
        if (args.includes('diff')) return cb(null, 'renderer/paw-pace-client.js\n', '');
        cb(null, '', '');
      },
    });
    assert.equal(cleanRes.ok, true);
    assert.equal(cleanRes.changedScope, 'renderer_only');
    assert.equal(cleanRes.needsRestart, false);
    assert.ok(
      cmds.some(
        (c) =>
          c[0] === 'git' &&
          c.includes('pull') &&
          c.includes('--ff-only') &&
          c.includes('--no-recurse-submodules')
      )
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('release mode updater verifies sha256, rejects tampered zip, and preserves data/', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-rel-upd-'));
  try {
    const dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'renderer'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'config.json'), '{"keep":"user-cfg"}', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'renderer', 'obsolete.js'), 'old', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'plugin.json'), '{"name":"agy-paw-pace","version":"0.1.0"}', 'utf8');

    const fakeZipBuf = Buffer.from('FAKE_ZIP_BYTES_V0_2_0', 'utf8');
    const validSha = crypto.createHash('sha256').update(fakeZipBuf).digest('hex');

    const mockFetch = (shaContent) => async (url) => {
      if (url.includes('/releases/latest')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            tag_name: 'v0.2.0',
            body: 'Release notes 0.2.0',
            html_url: 'https://github.com/L1keyneko/agy-paw-pace/releases/tag/v0.2.0',
            assets: [
              {
                name: 'agy-paw-pace-0.2.0.zip',
                browser_download_url: 'https://github.com/L1keyneko/agy-paw-pace/releases/download/v0.2.0/agy-paw-pace-0.2.0.zip',
              },
              {
                name: 'agy-paw-pace-0.2.0.zip.sha256',
                browser_download_url: 'https://github.com/L1keyneko/agy-paw-pace/releases/download/v0.2.0/agy-paw-pace-0.2.0.zip.sha256',
              },
            ],
          }),
        };
      }
      if (url.endsWith('.sha256')) {
        return { ok: true, status: 200, text: async () => shaContent };
      }
      return { ok: true, status: 200, arrayBuffer: async () => fakeZipBuf };
    };

    const chk = await checkForUpdates({
      pluginRoot: tmpDir,
      currentVersion: '0.1.0',
      repo: 'L1keyneko/agy-paw-pace',
      mode: 'release',
      fetchImpl: mockFetch(`${validSha}  agy-paw-pace-0.2.0.zip`),
    });
    assert.equal(chk.ok, true);
    assert.equal(chk.hasUpdate, true);
    assert.equal(chk.latestVersion, '0.2.0');

    // 篡改校验和应拒绝更新
    const badRes = await applyUpdate({
      pluginRoot: tmpDir,
      currentVersion: '0.1.0',
      repo: 'L1keyneko/agy-paw-pace',
      mode: 'release',
      fetchImpl: mockFetch(`${'f'.repeat(64)}  agy-paw-pace-0.2.0.zip`),
    });
    assert.equal(badRes.ok, false);
    assert.match(badRes.error, /SHA-256/);
    assert.equal(fs.existsSync(path.join(tmpDir, 'renderer', 'obsolete.js')), true);

    // 校验通过则原子同步代码并严格保留 data/
    const goodRes = await applyUpdate({
      pluginRoot: tmpDir,
      currentVersion: '0.1.0',
      repo: 'L1keyneko/agy-paw-pace',
      mode: 'release',
      fetchImpl: mockFetch(`${validSha}  agy-paw-pace-0.2.0.zip`),
      extractZipImpl: async (zipPath, destDir) => {
        const inner = path.join(destDir, 'agy-paw-pace-0.2.0');
        fs.mkdirSync(path.join(inner, 'renderer'), { recursive: true });
        fs.writeFileSync(path.join(inner, 'plugin.json'), '{"name":"agy-paw-pace","version":"0.2.0"}', 'utf8');
        fs.writeFileSync(path.join(inner, 'renderer', 'paw-pace-client.js'), '// v0.2.0', 'utf8');
      },
    });
    assert.equal(goodRes.ok, true);
    assert.equal(goodRes.toVersion, '0.2.0');
    assert.equal(fs.existsSync(path.join(tmpDir, 'renderer', 'obsolete.js')), false);
    assert.equal(fs.readFileSync(path.join(tmpDir, 'renderer', 'paw-pace-client.js'), 'utf8'), '// v0.2.0');
    assert.equal(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'), '{"keep":"user-cfg"}');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
