import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendCdpFlagToArguments,
  createBareLaunchGuard,
  guardShortcuts,
  hasRemoteDebuggingPortSwitch,
  isAntigravityShortcutTarget,
  patchDesktopExecLine,
  restoreDesktopExecLine,
  restorePatchedShortcuts,
  stripCdpFlagFromArguments,
} from '../src/updater/shortcut-guard.mjs';

test('lexical argument helpers append and strip --remote-debugging-port=0 without losing quotes', () => {
  assert.equal(hasRemoteDebuggingPortSwitch('--foo --remote-debugging-port=0'), true);
  assert.equal(hasRemoteDebuggingPortSwitch('--remote-debugging-port 9222'), true);
  assert.equal(hasRemoteDebuggingPortSwitch('--my-remote-debugging-port-fake=1'), false);

  // 已有自定义端口时原样保留
  const kept = appendCdpFlagToArguments('--user-data-dir="C:\\My Folder" --remote-debugging-port=9222');
  assert.equal(kept.changed, false);
  assert.equal(kept.args, '--user-data-dir="C:\\My Folder" --remote-debugging-port=9222');

  // 缺失时追加并可精准剥离，完整保留带空格引号参数
  const appended = appendCdpFlagToArguments('--user-data-dir="C:\\My Folder" --enable-gpu');
  assert.equal(appended.changed, true);
  assert.equal(appended.args, '--user-data-dir="C:\\My Folder" --enable-gpu --remote-debugging-port=0');

  const stripped = stripCdpFlagFromArguments(appended.args);
  assert.equal(stripped.changed, true);
  assert.equal(stripped.args, '--user-data-dir="C:\\My Folder" --enable-gpu');
});

test('isAntigravityShortcutTarget identifies main Antigravity binary and excludes third-party tools', () => {
  assert.equal(isAntigravityShortcutTarget('C:\\Programs\\Antigravity\\Antigravity.exe', 'win32'), true);
  assert.equal(isAntigravityShortcutTarget('"C:\\Programs\\Antigravity\\antigravity.exe"', 'win32'), true);
  assert.equal(isAntigravityShortcutTarget('C:\\Tools\\antigravity-tools.exe', 'win32'), false);
  assert.equal(isAntigravityShortcutTarget('C:\\Programs\\Antigravity\\Uninstall Antigravity.exe', 'win32'), false);

  assert.equal(isAntigravityShortcutTarget('/opt/Antigravity/antigravity', 'linux'), true);
  assert.equal(isAntigravityShortcutTarget('/home/u/Antigravity-2.36.0.AppImage', 'linux'), true);
  assert.equal(isAntigravityShortcutTarget('/opt/Antigravity/language_server', 'linux'), false);

  const patchedDesktop = patchDesktopExecLine('[Desktop Entry]\nExec=/opt/Antigravity/antigravity %U\n');
  assert.equal(patchedDesktop.changed, true);
  assert.match(patchedDesktop.content, /--remote-debugging-port=0/);
  const restoredDesktop = restoreDesktopExecLine(patchedDesktop.content);
  assert.equal(restoredDesktop.changed, true);
  assert.equal(restoredDesktop.content.includes('--remote-debugging-port=0'), false);
});

test('guardShortcuts and restorePatchedShortcuts patch temp .lnk files safely and revert cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-pace-lnk-'));
  try {
    const scDir = path.join(tmpDir, 'shortcuts');
    const dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(scDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    const agyLnk = path.join(scDir, 'Antigravity.lnk');
    const otherLnk = path.join(scDir, 'Other.lnk');
    const toolsLnk = path.join(scDir, 'Tools.lnk');
    fs.writeFileSync(agyLnk, 'fake-lnk', 'utf8');
    fs.writeFileSync(otherLnk, 'fake-lnk', 'utf8');
    fs.writeFileSync(toolsLnk, 'fake-lnk', 'utf8');

    const storeMap = new Map([
      [agyLnk, { targetPath: 'C:\\Users\\Likey\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe', arguments: '--profile=work' }],
      [otherLnk, { targetPath: 'C:\\Windows\\notepad.exe', arguments: '' }],
      [toolsLnk, { targetPath: 'C:\\Tools\\antigravity-tools.exe', arguments: '' }],
    ]);

    const mockHandler = {
      async read(p) {
        return { ...storeMap.get(p) };
      },
      async writeArguments(p, nextArgs) {
        const cur = storeMap.get(p);
        storeMap.set(p, { ...cur, arguments: nextArgs });
      },
    };

    const patchLogPath = path.join(dataDir, 'patched-shortcuts.json');

    // dry-run 不写入
    const dryRes = await guardShortcuts({
      dryRun: true,
      roots: [scDir],
      platform: 'win32',
      lnkHandler: mockHandler,
      patchLogPath,
    });
    assert.equal(dryRes.matched, 1);
    assert.equal(dryRes.patched.length, 1);
    assert.equal(fs.existsSync(patchLogPath), false);
    assert.equal(storeMap.get(agyLnk).arguments, '--profile=work');

    // 真实修补
    const runRes = await guardShortcuts({
      dryRun: false,
      roots: [scDir],
      platform: 'win32',
      lnkHandler: mockHandler,
      patchLogPath,
    });
    assert.equal(runRes.ok, true);
    assert.equal(storeMap.get(agyLnk).arguments, '--profile=work --remote-debugging-port=0');
    assert.equal(fs.existsSync(patchLogPath), true);

    // 卸载还原
    const revRes = await restorePatchedShortcuts({
      dryRun: false,
      platform: 'win32',
      lnkHandler: mockHandler,
      patchLogPath,
    });
    assert.equal(revRes.ok, true);
    assert.equal(storeMap.get(agyLnk).arguments, '--profile=work');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('createBareLaunchGuard prompts once per bare host PID and resets on CDP recovery', () => {
  const guard = createBareLaunchGuard();
  const first = guard.evaluate({ discoveredPort: null, hostRunning: true, hostPid: 4321 });
  assert.equal(first.bareLaunch, true);
  assert.equal(first.shouldPrompt, true);

  const second = guard.evaluate({ discoveredPort: null, hostRunning: true, hostPid: 4321 });
  assert.equal(second.bareLaunch, true);
  assert.equal(second.shouldPrompt, false);

  const recovered = guard.evaluate({ discoveredPort: { port: 9222 }, hostRunning: true, hostPid: 4321 });
  assert.equal(recovered.bareLaunch, false);

  const afterRecoverBare = guard.evaluate({ discoveredPort: null, hostRunning: true, hostPid: 4321 });
  assert.equal(afterRecoverBare.shouldPrompt, true);
});
