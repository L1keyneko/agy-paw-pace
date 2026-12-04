import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runSetup } from '../scripts/setup.mjs';

test('setup script syncs runtime files, prunes obsolete code, and strictly preserves data/', () => {
  const tmpTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-setup-'));
  try {
    const dataDir = path.join(tmpTarget, 'data');
    const srcDir = path.join(tmpTarget, 'src');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(srcDir, { recursive: true });

    const userConfig = JSON.stringify({ autoHideSec: 12, custom: 'keep-me' });
    const userCal = JSON.stringify({ pools: { gemini: { k: 4.2 } } });
    fs.writeFileSync(path.join(dataDir, 'config.json'), userConfig, 'utf8');
    fs.writeFileSync(path.join(dataDir, 'calibration.json'), userCal, 'utf8');
    fs.writeFileSync(path.join(srcDir, 'obsolete-old.mjs'), '// stale file', 'utf8');

    // dry-run 不应修改磁盘
    const dryRes = runSetup({ action: 'install', targetDir: tmpTarget, dryRun: true });
    assert.equal(dryRes.dryRun, true);
    assert.ok(fs.existsSync(path.join(srcDir, 'obsolete-old.mjs')));
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), false);

    // 真实 install：同步运行文件、删除过时代码文件、完整保留 data/
    const installRes = runSetup({ action: 'install', targetDir: tmpTarget, dryRun: false });
    assert.equal(installRes.preservedData, true);
    assert.ok(installRes.pruned.includes('src/obsolete-old.mjs'));
    assert.equal(fs.existsSync(path.join(srcDir, 'obsolete-old.mjs')), false);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), true);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'sidecars', 'paw-pace', 'main.mjs')), true);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'renderer', 'paw-pace-client.js')), true);

    assert.equal(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'), userConfig);
    assert.equal(fs.readFileSync(path.join(dataDir, 'calibration.json'), 'utf8'), userCal);

    // 卸载默认保留 data/
    const uninstallRes = runSetup({ action: 'uninstall', targetDir: tmpTarget, dryRun: false });
    assert.equal(uninstallRes.preservedData, true);
    assert.equal(fs.existsSync(path.join(tmpTarget, 'plugin.json')), false);
    assert.equal(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8'), userConfig);
  } finally {
    fs.rmSync(tmpTarget, { recursive: true, force: true });
  }
});
