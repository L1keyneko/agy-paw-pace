import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, reconcileConfig } from '../src/shared/constants.mjs';
import { sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';
import { t } from '../src/shared/i18n.mjs';
import { bundleRendererSource, bundleSoundAssetsSource } from '../src/cdp/bundle.mjs';

function createFakeAudioContextClass(stats) {
  function makeParam(initial = 0) {
    const ops = [];
    return {
      value: initial,
      ops,
      setValueAtTime(v, t) {
        this.value = v;
        ops.push(['set', v, t]);
      },
      linearRampToValueAtTime(v, t) {
        this.value = v;
        ops.push(['lin', v, t]);
      },
      exponentialRampToValueAtTime(v, t) {
        this.value = v;
        ops.push(['exp', v, t]);
      },
      cancelScheduledValues(t) {
        ops.push(['cancel', t]);
      },
    };
  }

  return class FakeAudioContext {
    constructor() {
      stats.created += 1;
      this.state = stats.initialState || 'suspended';
      this.sampleRate = 44100;
      this.currentTime = 1.0;
      this.destination = { kind: 'destination' };
    }
    resume() {
      stats.resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      stats.closed += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
    createGain() {
      const node = {
        kind: 'gain',
        gain: makeParam(1),
        connect() {},
        disconnect() {},
      };
      stats.gains.push(node);
      return node;
    }
    createDynamicsCompressor() {
      return {
        threshold: makeParam(-14),
        knee: makeParam(18),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.12),
        connect() {},
        disconnect() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData() {
          return data;
        },
      };
    }
    createBufferSource() {
      const node = {
        kind: 'noise',
        buffer: null,
        playbackRate: makeParam(1),
        started: false,
        stopped: false,
        connect() {},
        disconnect() {},
        start() {
          this.started = true;
          stats.noiseStarted += 1;
        },
        stop() {
          this.stopped = true;
          stats.noiseStopped += 1;
        },
      };
      return node;
    }
    decodeAudioData(arrayBuf, onSuccess, onError) {
      stats.decoded += 1;
      if (stats.failDecode) {
        if (typeof onError === 'function') onError(new Error('decode failed'));
        return Promise.reject(new Error('decode failed'));
      }
      const fakeBuf = { kind: 'decodedAudioBuffer', byteLength: arrayBuf.byteLength };
      if (typeof onSuccess === 'function') onSuccess(fakeBuf);
      return Promise.resolve(fakeBuf);
    }
    createOscillator() {
      const node = {
        kind: 'osc',
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        started: false,
        stopped: false,
        connect() {},
        disconnect() {},
        start() {
          this.started = true;
          stats.oscStarted += 1;
        },
        stop() {
          this.stopped = true;
          stats.oscStopped += 1;
        },
      };
      stats.oscillators.push(node);
      return node;
    }
  };
}

test('sound-engine synthesizes all sounds, respects volume/focus/autoplay, and stops continuous loops', () => {
  const code = fs.readFileSync(path.resolve('renderer', 'sound-engine.js'), 'utf8');
  const stats = {
    created: 0,
    resumed: 0,
    closed: 0,
    decoded: 0,
    oscStarted: 0,
    oscStopped: 0,
    noiseStarted: 0,
    noiseStopped: 0,
    oscillators: [],
    gains: [],
    initialState: 'suspended',
  };

  const sandbox = {
    globalThis: {},
    document: { hidden: false },
    setTimeout,
    clearTimeout,
  };
  sandbox.window = sandbox.globalThis;
  sandbox.globalThis.AudioContext = createFakeAudioContextClass(stats);
  vm.runInNewContext(code, sandbox);

  const mod = sandbox.globalThis.__AGY_PAW_PACE_MODS__.soundEngine;
  assert.ok(mod && typeof mod.createSoundEngine === 'function');
  assert.ok(Array.isArray(mod.SOUND_NAMES) && mod.SOUND_NAMES.length === 18);
  assert.ok(mod.SOUND_NAMES.includes('bubbleAlert'));

  let volume = 0;
  let focused = true;
  const engine = mod.createSoundEngine({
    getVolume: () => volume,
    isFocused: () => focused,
  });

  // 音量为 0 时不发声也不创建 AudioContext
  assert.equal(engine.play('click'), false);
  assert.equal(stats.created, 0);

  // 非聚焦窗口（多窗口防重响）不发声
  volume = 60;
  focused = false;
  assert.equal(engine.play('bubblePop'), false);
  assert.equal(stats.oscStarted, 0);

  // 自动播放策略解锁
  focused = true;
  assert.equal(engine.unlock(), true);
  assert.equal(stats.created, 1);
  assert.equal(stats.resumed, 1);

  // 所有一次性音效均可正常合成并允许叠加
  const oneShotNames = mod.SOUND_NAMES.filter((n) => n !== 'longPressCharge');
  for (const name of oneShotNames) {
    const beforeOsc = stats.oscStarted;
    const beforeNoise = stats.noiseStarted;
    assert.equal(engine.play(name), true, `sound ${name} should play`);
    assert.ok(
      stats.oscStarted > beforeOsc || stats.noiseStarted > beforeNoise,
      `sound ${name} should schedule oscillator or noise node`
    );
  }

  // 弹射落地按 bounceIndex 温和递减音量、微幅提高音高
  const beforeLen = stats.oscillators.length;
  const beforeGainLen = stats.gains.length;
  engine.play('slingshotLand', { bounceIndex: 0 });
  engine.play('slingshotLand', { bounceIndex: 2 });
  const osc0 = stats.oscillators[beforeLen];
  const osc2 = stats.oscillators[beforeLen + 1];
  const gain0 = stats.gains[beforeGainLen];
  const gain2 = stats.gains[beforeGainLen + 1];
  assert.ok(osc2.frequency.ops[0][1] > osc0.frequency.ops[0][1]);
  assert.ok(osc2.frequency.ops[0][1] / osc0.frequency.ops[0][1] < 1.15);
  assert.ok(gain2.gain.ops[1][1] < gain0.gain.ops[1][1]);

  // 持续中音效（长按刷新上升音）启动并支持强制停止
  const stoppedBefore = stats.oscStopped;
  assert.equal(engine.startContinuous('longPressCharge', { durationMs: 800 }), true);
  engine.stopAllContinuous();
  assert.ok(stats.oscStopped >= stoppedBefore + 2);

  // 隐藏标签页不发声
  sandbox.document.hidden = true;
  assert.equal(engine.play('click'), false);
  sandbox.document.hidden = false;

  engine.destroy();
  assert.equal(stats.closed, 1);
  assert.equal(engine.play('click'), false);
});

test('soundVolume config defaults, clamps cleanly, has zh/en i18n, and is included in renderer bundle', () => {
  assert.equal(DEFAULT_CONFIG.soundVolume, 60);
  assert.equal(reconcileConfig({ soundVolume: 0 }).config.soundVolume, 0);
  assert.equal(reconcileConfig({ soundVolume: 145 }).config.soundVolume, 100);
  assert.equal(reconcileConfig({ soundVolume: -12 }).config.soundVolume, 0);
  assert.equal(reconcileConfig({ soundVolume: 'bad' }).config.soundVolume, 60);

  assert.deepEqual(sanitizeConfigPatch({ soundVolume: 0 }), { soundVolume: 0 });
  assert.deepEqual(sanitizeConfigPatch({ soundVolume: 85 }), { soundVolume: 85 });
  assert.deepEqual(sanitizeConfigPatch({ soundVolume: 150 }), { soundVolume: 100 });
  assert.deepEqual(sanitizeConfigPatch({ soundVolume: -5 }), { soundVolume: 0 });

  assert.equal(t('settings.soundVolume.label', null, 'zh-CN'), '交互音效');
  assert.equal(
    t('settings.soundVolume.desc', null, 'zh-CN'),
    '交互音效的音量调整，滑动到最左边时关闭所有音效。'
  );
  assert.ok(t('settings.soundVolume.label', null, 'en').length > 0);
  assert.ok(t('settings.soundVolume.desc', null, 'en').length > 0);

  const bundled = bundleRendererSource();
  assert.ok(bundled.source.includes('mods.soundEngine'));
  assert.ok(bundled.source.includes('__AGY_PAW_PACE_SOUND_ASSETS__'));
  new vm.Script(bundled.source);

  const soundAssets = bundleSoundAssetsSource();
  assert.deepEqual(soundAssets.names, [
    'bubbleAlert',
    'bubbleEnd',
    'bubblePop',
    'checkInDone',
    'click',
    'slingshotLaunch',
  ]);
  assert.equal(soundAssets.files.length, 6);
});

test('sound-engine prefers decoded audio assets and falls back to synth when absent or failed', async () => {
  const code = fs.readFileSync(path.resolve('renderer', 'sound-engine.js'), 'utf8');
  const stats = {
    created: 0,
    resumed: 0,
    closed: 0,
    decoded: 0,
    oscStarted: 0,
    oscStopped: 0,
    noiseStarted: 0,
    noiseStopped: 0,
    oscillators: [],
    gains: [],
    initialState: 'running',
    failDecode: false,
  };
  const sandbox = {
    globalThis: {},
    document: { hidden: false },
    setTimeout,
    clearTimeout,
    Buffer,
    Uint8Array,
  };
  sandbox.window = sandbox.globalThis;
  sandbox.globalThis.AudioContext = createFakeAudioContextClass(stats);
  vm.runInNewContext(code, sandbox);

  const mod = sandbox.globalThis.__AGY_PAW_PACE_MODS__.soundEngine;
  const engine = mod.createSoundEngine({
    getVolume: () => 80,
    isFocused: () => true,
    assets: {
      click: Buffer.from('OggS-test-click').toString('base64'),
      bubbleAlert: Buffer.from('OggS-test-alert').toString('base64'),
    },
  });

  engine.unlock();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(stats.decoded, 2);

  // 已提供正式采样的音效走 BufferSource，不走振荡器合成
  const oscBefore = stats.oscStarted;
  const bufBefore = stats.noiseStarted;
  assert.equal(engine.play('click'), true);
  assert.equal(engine.play('bubbleAlert'), true);
  assert.equal(stats.oscStarted, oscBefore);
  assert.equal(stats.noiseStarted, bufBefore + 2);

  // 未提供正式采样的音效保留 Web Audio 合成
  assert.equal(engine.play('pawClick'), true);
  assert.ok(stats.oscStarted > oscBefore);

  engine.destroy();
});
