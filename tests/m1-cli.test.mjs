import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseCliArgs, runCli } from '../scripts/cli.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('parseCliArgs parses commands, flags, and unknown arguments', () => {
  const def = parseCliArgs([]);
  assert.equal(def.command, 'install');
  assert.equal(def.dryRun, false);
  assert.equal(def.noShortcuts, false);
  assert.deepEqual(def.unknownArgs, []);

  const uninst = parseCliArgs(['uninstall', '--purge-data', '--no-shortcuts', '--dry-run', '--json']);
  assert.equal(uninst.command, 'uninstall');
  assert.equal(uninst.purgeData, true);
  assert.equal(uninst.noShortcuts, true);
  assert.equal(uninst.dryRun, true);
  assert.equal(uninst.json, true);

  const bad = parseCliArgs(['nonexistent-cmd']);
  assert.deepEqual(bad.unknownArgs, ['nonexistent-cmd']);
});

test('runCli installs, checks status, and uninstalls in an isolated temp target while preserving data', async () => {
  const tmpTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-cli-'));
  try {
    const dataDir = path.join(tmpTarget, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'config.json'), '{"keep":true}', 'utf8');

    const logs = [];
    const errs = [];
    let guardCalls = 0;
    let restoreCalls = 0;

    const deps = {
      stdout: (line) => logs.push(line),
      stderr: (line) => errs.push(line),
      guardShortcuts: async ({ dryRun }) => {
        guardCalls += 1;
        return { ok: true, platform: 'win32', matched: 1, patched: dryRun ? [] : ['a.lnk'], alreadyOk: [] };
      },
      restorePatchedShortcuts: async () => {
        restoreCalls += 1;
        return { ok: true, platform: 'win32', restored: ['a.lnk'] };
      },
    };

    const dryInstall = await runCli(['install', '--target', tmpTarget, '--dry-run', '--json'], deps);
    assert.equal(dryInstall.exitCode, 0);
    assert.equal(guardCalls, 1);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), false);

    const realInstall = await runCli(['install', '--target', tmpTarget, '--json'], deps);
    assert.equal(realInstall.exitCode, 0);
    assert.equal(guardCalls, 2);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), true);

    const statusLogs = [];
    const statusRes = await runCli(['status', '--target', tmpTarget, '--json'], {
      ...deps,
      stdout: (line) => statusLogs.push(line),
    });
    assert.equal(statusRes.exitCode, 0);
    assert.equal(JSON.parse(statusLogs.join('\n')).installed, true);

    const uninstRes = await runCli(['uninstall', '--target', tmpTarget, '--json'], deps);
    assert.equal(uninstRes.exitCode, 0);
    assert.equal(restoreCalls, 1);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), false);
    assert.equal(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'), '{"keep":true}');

    const errRes = await runCli(['--unknown-flag'], deps);
    assert.equal(errRes.exitCode, 1);
    assert.ok(errs.length > 0);
  } finally {
    fs.rmSync(tmpTarget, { recursive: true, force: true });
  }
});

test('package.json npm distribution contract and LF shebang on CLI bin', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.notEqual(pkg.private, true);
  assert.equal(pkg.name, 'agy-paw-pace');
  assert.equal(pkg.bin['agy-paw-pace'], 'scripts/cli.mjs');

  const cliBuf = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'cli.mjs'), 'utf8');
  assert.ok(cliBuf.startsWith('#!/usr/bin/env node\n'), 'scripts/cli.mjs must start with LF shebang');
  assert.equal(cliBuf.includes('\r\n'), false, 'scripts/cli.mjs must use LF line endings');
});
