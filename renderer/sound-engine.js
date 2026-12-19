(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const SOUND_NAMES = Object.freeze([
    'click',
    'bubblePop',
    'bubbleEnd',
    'bubbleAlert',
    'trackSwitch',
    'checkInDone',
    'checkInMiss',
    'slingshotPull',
    'slingshotLaunch',
    'slingshotLand',
    'stretchPull',
    'stretchRelease',
    'detailJump',
    'detailLand',
    'pawClick',
    'pawConfetti',
    'longPressCharge',
    'longPressTrigger',
  ]);

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function resolveAudioContextCtor() {
    return G.AudioContext || G.webkitAudioContext || null;
  }

  function base64ToArrayBuffer(base64) {
    if (!base64 || typeof base64 !== 'string') return null;
    try {
      if (typeof G.atob === 'function') {
        const binary = G.atob(base64);
        const len = binary.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
      }
      if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
        const buf = Buffer.from(base64, 'base64');
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      }
    } catch {}
    return null;
  }

  function createNoiseBuffer(ctx, durationSec = 0.25) {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // 轻微柔化噪声（接近粉红噪声质感，更温暖不刺耳）
      last = (last + 0.08 * white) / 1.08;
      data[i] = clamp(last * 2.8, -1, 1);
    }
    return buffer;
  }

  function createSoundEngine({ getVolume, isFocused, assets } = {}) {
    let ctx = null;
    let masterGain = null;
    let compressor = null;
    let noiseBuffer = null;
    let destroyed = false;
    const activeContinuous = new Map();
    const decodedBuffers = new Map();
    const decodingPromises = new Map();
    const failedAssets = new Set();

    function getAssetMap() {
      if (assets && typeof assets === 'object') return assets;
      const globalAssets = G.__AGY_PAW_PACE_SOUND_ASSETS__;
      return globalAssets && typeof globalAssets === 'object' ? globalAssets : {};
    }

    function decodeAsset(audioCtx, name) {
      if (!audioCtx || typeof audioCtx.decodeAudioData !== 'function') return null;
      if (decodedBuffers.has(name)) return Promise.resolve(decodedBuffers.get(name));
      if (failedAssets.has(name)) return null;
      if (decodingPromises.has(name)) return decodingPromises.get(name);

      const b64 = getAssetMap()[name];
      if (!b64 || typeof b64 !== 'string') return null;
      const arrayBuf = base64ToArrayBuffer(b64);
      if (!arrayBuf) {
        failedAssets.add(name);
        return null;
      }

      const promise = new Promise((resolve) => {
        let settled = false;
        const finish = (buf) => {
          if (settled) return;
          settled = true;
          decodingPromises.delete(name);
          if (buf && !destroyed) {
            decodedBuffers.set(name, buf);
            resolve(buf);
          } else {
            failedAssets.add(name);
            resolve(null);
          }
        };
        try {
          const maybePromise = audioCtx.decodeAudioData(
            arrayBuf,
            (buf) => finish(buf),
            () => finish(null)
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then((buf) => finish(buf), () => finish(null));
          }
        } catch {
          finish(null);
        }
      });

      decodingPromises.set(name, promise);
      return promise;
    }

    function preloadAssets(audioCtx) {
      if (!audioCtx || typeof audioCtx.decodeAudioData !== 'function') return;
      const map = getAssetMap();
      const keys = Object.keys(map);
      for (let i = 0; i < keys.length; i++) {
        decodeAsset(audioCtx, keys[i]);
      }
    }

    function playDecodedBuffer(audioCtx, name, buffer, options = {}) {
      if (!audioCtx || !masterGain || !buffer || destroyed) return false;
      try {
        const src = audioCtx.createBufferSource();
        src.buffer = buffer;

        let gainVal = 0.78;
        let rateVal = 1;
        if (name === 'slingshotLaunch' && options && options.charge !== undefined) {
          const charge = clamp(Number(options.charge) || 0.5, 0.08, 1);
          rateVal = 0.97 + charge * 0.08;
        } else if (name === 'slingshotLand' && options && options.bounceIndex !== undefined) {
          const bounceIdx = Math.max(0, Math.floor(Number(options.bounceIndex) || 0));
          gainVal *= Math.pow(0.78, bounceIdx);
          rateVal = 1 + Math.min(3, bounceIdx) * 0.04;
        }

        if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
          src.playbackRate.setValueAtTime(rateVal, audioCtx.currentTime);
        } else if (src.playbackRate) {
          src.playbackRate.value = rateVal;
        }

        const env = audioCtx.createGain();
        if (env.gain && typeof env.gain.setValueAtTime === 'function') {
          env.gain.setValueAtTime(gainVal, audioCtx.currentTime);
        } else if (env.gain) {
          env.gain.value = gainVal;
        }

        src.connect(env);
        env.connect(masterGain);
        src.start(audioCtx.currentTime);
        src.onended = () => {
          try {
            src.disconnect();
            env.disconnect();
          } catch {}
        };
        return true;
      } catch {
        return false;
      }
    }

    function getNormalizedVolume() {
      const raw = typeof getVolume === 'function' ? Number(getVolume()) : 60;
      if (!Number.isFinite(raw) || raw <= 0) return 0;
      const pct = clamp(raw, 0, 100) / 100;
      // 感知响度曲线：在柔和舒适区间提供细腻控制，100% 时依然避免刺耳
      return Math.pow(pct, 1.35) * 0.55;
    }

    function canPlay() {
      if (destroyed) return false;
      if (getNormalizedVolume() <= 0) return false;
      if (typeof isFocused === 'function' && !isFocused()) return false;
      if (typeof document !== 'undefined' && document.hidden) return false;
      return true;
    }

    function ensureContext({ createIfMissing = true } = {}) {
      if (destroyed) return null;
      if (!ctx && createIfMissing) {
        const AudioCtx = resolveAudioContextCtor();
        if (!AudioCtx) return null;
        try {
          ctx = new AudioCtx();
          masterGain = ctx.createGain();
          masterGain.gain.value = getNormalizedVolume();
          if (typeof ctx.createDynamicsCompressor === 'function') {
            compressor = ctx.createDynamicsCompressor();
            compressor.threshold.value = -14;
            compressor.knee.value = 18;
            compressor.ratio.value = 4;
            compressor.attack.value = 0.004;
            compressor.release.value = 0.12;
            masterGain.connect(compressor);
            compressor.connect(ctx.destination);
          } else {
            masterGain.connect(ctx.destination);
          }
        } catch {
          ctx = null;
          masterGain = null;
          compressor = null;
          return null;
        }
      }
      if (ctx && masterGain) {
        try {
          masterGain.gain.setValueAtTime(getNormalizedVolume(), ctx.currentTime);
        } catch {
          masterGain.gain.value = getNormalizedVolume();
        }
      }
      return ctx;
    }

    function unlock() {
      if (destroyed) return false;
      const audioCtx = ensureContext({ createIfMissing: true });
      if (!audioCtx) return false;
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        try {
          const p = audioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }
      preloadAssets(audioCtx);
      return true;
    }

    function getNoise(audioCtx) {
      if (!noiseBuffer || noiseBuffer.sampleRate !== audioCtx.sampleRate) {
        noiseBuffer = createNoiseBuffer(audioCtx, 0.3);
      }
      return noiseBuffer;
    }

    /**
     * 播放一段带滤波与平滑 ADSR 包络的音色片段。
     */
    function scheduleTone(audioCtx, {
      type = 'sine',
      startTime = audioCtx.currentTime,
      duration = 0.08,
      freqStart = 440,
      freqMid = null,
      freqMidAt = 0.5,
      freqEnd = 440,
      freqCurve = 'exp',
      gain = 0.3,
      attack = 0.006,
      release = null,
      filterFreq = 0,
      filterType = 'lowpass',
      filterQ = 0.9,
      detune = 0,
    }) {
      const osc = audioCtx.createOscillator();
      const env = audioCtx.createGain();
      osc.type = type;
      if (detune) osc.detune.setValueAtTime(detune, startTime);

      const safeStartFreq = Math.max(20, freqStart);
      const safeEndFreq = Math.max(20, freqEnd);
      osc.frequency.setValueAtTime(safeStartFreq, startTime);

      const endTime = startTime + Math.max(0.015, duration);
      if (freqMid !== null && Number.isFinite(freqMid)) {
        const midTime = startTime + Math.max(0.008, duration * clamp(freqMidAt, 0.1, 0.9));
        const safeMidFreq = Math.max(20, freqMid);
        if (freqCurve === 'linear') {
          osc.frequency.linearRampToValueAtTime(safeMidFreq, midTime);
          osc.frequency.linearRampToValueAtTime(safeEndFreq, endTime);
        } else {
          osc.frequency.exponentialRampToValueAtTime(safeMidFreq, midTime);
          osc.frequency.exponentialRampToValueAtTime(safeEndFreq, endTime);
        }
      } else if (safeEndFreq !== safeStartFreq) {
        if (freqCurve === 'linear') {
          osc.frequency.linearRampToValueAtTime(safeEndFreq, endTime);
        } else {
          osc.frequency.exponentialRampToValueAtTime(safeEndFreq, endTime);
        }
      }

      const atk = Math.min(duration * 0.45, Math.max(0.002, attack));
      const rel = release !== null ? Math.min(duration * 0.85, Math.max(0.01, release)) : duration - atk;
      const peakTime = startTime + atk;
      const releaseStart = Math.max(peakTime, endTime - rel);

      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, gain), peakTime);
      if (releaseStart > peakTime + 0.001) {
        env.gain.setValueAtTime(Math.max(0.0005, gain), releaseStart);
      }
      env.gain.exponentialRampToValueAtTime(0.0001, endTime);

      let outputNode = osc;
      if (filterFreq > 0 && typeof audioCtx.createBiquadFilter === 'function') {
        const filter = audioCtx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(filterFreq, startTime);
        filter.Q.setValueAtTime(filterQ, startTime);
        osc.connect(filter);
        outputNode = filter;
      }

      outputNode.connect(env);
      env.connect(masterGain);

      osc.start(startTime);
      osc.stop(endTime + 0.015);
      osc.onended = () => {
        try {
          osc.disconnect();
          env.disconnect();
        } catch {}
      };
    }

    /**
     * 播放一段带滤波的短噪声（用于转场气声、彩带脆响等）。
     */
    function scheduleNoise(audioCtx, {
      startTime = audioCtx.currentTime,
      duration = 0.08,
      gain = 0.14,
      attack = 0.005,
      filterType = 'bandpass',
      filterFreqStart = 1200,
      filterFreqMid = null,
      filterFreqMidAt = 0.45,
      filterFreqEnd = 2400,
      filterQ = 1.4,
    }) {
      const src = audioCtx.createBufferSource();
      src.buffer = getNoise(audioCtx);
      const env = audioCtx.createGain();
      const endTime = startTime + Math.max(0.015, duration);
      const atk = Math.min(duration * 0.45, Math.max(0.001, attack));

      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(Math.max(0.0005, gain), startTime + atk);
      env.gain.exponentialRampToValueAtTime(0.0001, endTime);

      if (typeof audioCtx.createBiquadFilter === 'function') {
        const filter = audioCtx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.setValueAtTime(Math.max(80, filterFreqStart), startTime);
        if (filterFreqMid !== null && Number.isFinite(filterFreqMid)) {
          const midTime = startTime + Math.max(0.008, duration * clamp(filterFreqMidAt, 0.1, 0.9));
          filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreqMid), midTime);
          filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreqEnd || filterFreqMid), endTime);
        } else if (filterFreqEnd && filterFreqEnd !== filterFreqStart) {
          filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreqEnd), endTime);
        }
        filter.Q.setValueAtTime(filterQ, startTime);
        src.connect(filter);
        filter.connect(env);
      } else {
        src.connect(env);
      }
      env.connect(masterGain);

      src.start(startTime);
      src.stop(endTime + 0.015);
      src.onended = () => {
        try {
          src.disconnect();
          env.disconnect();
        } catch {}
      };
    }

    function playSynth(audioCtx, name, options = {}) {
      const now = audioCtx.currentTime;

      switch (name) {
        case 'click': {
          // 可爱卖萌、软弹翘尾的戳肉垫/果冻点击反馈
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.072,
            freqStart: 480,
            freqMid: 380,
            freqMidAt: 0.28,
            freqEnd: 660,
            gain: 0.28,
            attack: 0.006,
            filterFreq: 1950,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.012,
            duration: 0.044,
            freqStart: 760,
            freqEnd: 980,
            gain: 0.08,
            attack: 0.006,
            filterFreq: 2200,
          });
          return true;
        }

        case 'bubblePop': {
          // 软绵绵的水珠/气泡弹出音，温和不刺耳
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.095,
            freqStart: 330,
            freqMid: 520,
            freqMidAt: 0.55,
            freqEnd: 620,
            gain: 0.24,
            attack: 0.01,
            filterFreq: 1500,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.02,
            duration: 0.065,
            freqStart: 660,
            freqEnd: 820,
            gain: 0.07,
            attack: 0.008,
            filterFreq: 1600,
          });
          return true;
        }

        case 'bubbleEnd': {
          // 更高音、轻快俏皮的三连跳完成音（C6 -> E6 -> A6）
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.068,
            freqStart: 1046.5, // C6
            freqEnd: 1108.73,
            gain: 0.22,
            attack: 0.004,
            filterFreq: 4200,
          });
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now + 0.044,
            duration: 0.076,
            freqStart: 1318.51, // E6
            freqEnd: 1396.91,
            gain: 0.21,
            attack: 0.004,
            filterFreq: 4600,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.09,
            duration: 0.14,
            freqStart: 1760.0, // A6
            freqEnd: 1864.66,
            gain: 0.25,
            attack: 0.005,
            filterFreq: 5200,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.094,
            duration: 0.09,
            freqStart: 3520.0, // A7 轻盈晶亮泛音
            freqEnd: 3520.0,
            gain: 0.045,
            attack: 0.005,
            filterFreq: 5600,
          });
          return true;
        }

        case 'bubbleAlert': {
          // 高危非交互气泡提醒兜底合成音（仅在未提供正式音频采样时使用）
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now,
            duration: 0.11,
            freqStart: 660,
            freqEnd: 587.33,
            gain: 0.24,
            attack: 0.006,
            filterFreq: 2400,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.09,
            duration: 0.15,
            freqStart: 523.25,
            freqEnd: 493.88,
            gain: 0.26,
            attack: 0.006,
            filterFreq: 2200,
          });
          return true;
        }

        case 'trackSwitch': {
          // 轻柔丝滑的风声转场（降低音量，不喧宾夺主）
          scheduleNoise(audioCtx, {
            startTime: now,
            duration: 0.21,
            gain: 0.17,
            attack: 0.055,
            filterType: 'bandpass',
            filterFreqStart: 320,
            filterFreqMid: 1180,
            filterFreqMidAt: 0.42,
            filterFreqEnd: 460,
            filterQ: 0.85,
          });
          scheduleNoise(audioCtx, {
            startTime: now + 0.015,
            duration: 0.18,
            gain: 0.09,
            attack: 0.045,
            filterType: 'lowpass',
            filterFreqStart: 240,
            filterFreqMid: 580,
            filterFreqMidAt: 0.4,
            filterFreqEnd: 260,
            filterQ: 0.7,
          });
          return true;
        }

        case 'checkInDone': {
          // 温暖有完成感的三音琶音（C5 -> E5 -> G5）
          const notes = [523.25, 659.25, 783.99];
          for (let i = 0; i < notes.length; i++) {
            const t = now + i * 0.058;
            const isLast = i === notes.length - 1;
            scheduleTone(audioCtx, {
              type: 'sine',
              startTime: t,
              duration: isLast ? 0.24 : 0.12,
              freqStart: notes[i],
              freqEnd: notes[i] * 1.005,
              gain: isLast ? 0.3 : 0.22,
              attack: 0.006,
              filterFreq: 2600,
            });
            scheduleTone(audioCtx, {
              type: 'triangle',
              startTime: t,
              duration: isLast ? 0.18 : 0.09,
              freqStart: notes[i] * 2,
              freqEnd: notes[i] * 2,
              gain: isLast ? 0.08 : 0.05,
              attack: 0.006,
              filterFreq: 2800,
            });
          }
          return true;
        }

        case 'checkInMiss': {
          // 打卡失败的柔和回弹音，温和无刺耳惩罚感
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.135,
            freqStart: 360,
            freqMid: 260,
            freqMidAt: 0.55,
            freqEnd: 295,
            gain: 0.25,
            attack: 0.01,
            filterFreq: 1100,
          });
          return true;
        }

        case 'slingshotPull': {
          // 向下拖拽蓄力拉紧音（跨过阈值触发一次）
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now,
            duration: 0.16,
            freqStart: 230,
            freqEnd: 430,
            gain: 0.22,
            attack: 0.018,
            filterFreq: 1300,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.015,
            duration: 0.145,
            freqStart: 345,
            freqEnd: 560,
            gain: 0.12,
            attack: 0.02,
            filterFreq: 1500,
          });
          return true;
        }

        case 'slingshotLaunch': {
          // 释放弹起 Q 弹上飞音
          const charge = clamp(Number(options.charge) || 0.5, 0.08, 1);
          const pitchMul = 0.94 + charge * 0.14;
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.165,
            freqStart: 250 * pitchMul,
            freqMid: 620 * pitchMul,
            freqMidAt: 0.55,
            freqEnd: 820 * pitchMul,
            gain: 0.32,
            attack: 0.006,
            filterFreq: 2400,
          });
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now + 0.01,
            duration: 0.12,
            freqStart: 380 * pitchMul,
            freqEnd: 940 * pitchMul,
            gain: 0.11,
            attack: 0.008,
            filterFreq: 2200,
          });
          return true;
        }

        case 'slingshotLand': {
          // 弹射弹跳/落地音：按 bounceIndex 轻微衰减音量和微幅音高变化
          const bounceIdx = Math.max(0, Math.floor(Number(options.bounceIndex) || 0));
          const gainScale = Math.pow(0.78, bounceIdx);
          const pitchScale = 1 + Math.min(3, bounceIdx) * 0.045;
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.095,
            freqStart: 270 * pitchScale,
            freqMid: 165 * pitchScale,
            freqMidAt: 0.45,
            freqEnd: 235 * pitchScale,
            gain: 0.32 * gainScale,
            attack: 0.005,
            filterFreq: 1350,
          });
          return true;
        }

        case 'stretchPull': {
          // 向上提拉拉长时的软糯上升音（跨过阈值触发一次）
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.185,
            freqStart: 295,
            freqEnd: 515,
            gain: 0.22,
            attack: 0.022,
            filterFreq: 1400,
          });
          return true;
        }

        case 'stretchRelease': {
          // 提拉释放回弹音：比弹射更软、弹性较轻
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.145,
            freqStart: 440,
            freqEnd: 255,
            gain: 0.22,
            attack: 0.012,
            filterFreq: 1150,
          });
          return true;
        }

        case 'detailJump': {
          // 详情态展开猫猫起跳音：轻盈小跳
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.11,
            freqStart: 350,
            freqEnd: 630,
            gain: 0.22,
            attack: 0.008,
            filterFreq: 1800,
          });
          return true;
        }

        case 'detailLand': {
          // 详情态展开/收起猫猫落地音：轻软肉垫落地
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.08,
            freqStart: 235,
            freqEnd: 145,
            gain: 0.23,
            attack: 0.005,
            filterFreq: 1100,
          });
          return true;
        }

        case 'pawClick': {
          // 时间标记（肉球）点击：清脆有打击感的时钟滴答声
          scheduleNoise(audioCtx, {
            startTime: now,
            duration: 0.016,
            gain: 0.28,
            attack: 0.001,
            filterType: 'highpass',
            filterFreqStart: 3000,
            filterFreqEnd: 4600,
            filterQ: 1.2,
          });
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now,
            duration: 0.028,
            freqStart: 1980,
            freqEnd: 1420,
            gain: 0.34,
            attack: 0.0015,
            filterFreq: 4800,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now,
            duration: 0.018,
            freqStart: 3350,
            freqEnd: 2600,
            gain: 0.18,
            attack: 0.001,
            filterFreq: 5200,
          });
          return true;
        }

        case 'pawConfetti': {
          // 连击时间标记触发彩带：脆响 + 轻快星光洒下
          scheduleNoise(audioCtx, {
            startTime: now,
            duration: 0.055,
            gain: 0.16,
            attack: 0.003,
            filterType: 'highpass',
            filterFreqStart: 2400,
            filterFreqEnd: 4200,
            filterQ: 0.9,
          });
          const sparkles = [1174.66, 1396.91, 1567.98, 1760.0];
          for (let i = 0; i < sparkles.length; i++) {
            const t = now + 0.015 + i * 0.032;
            scheduleTone(audioCtx, {
              type: 'triangle',
              startTime: t,
              duration: 0.095,
              freqStart: sparkles[i],
              freqEnd: sparkles[i] * 1.03,
              gain: 0.15 - i * 0.018,
              attack: 0.004,
              filterFreq: 4200,
            });
          }
          return true;
        }

        case 'longPressTrigger': {
          // 长按刷新触发：清脆释放音
          stopContinuous('longPressCharge');
          scheduleTone(audioCtx, {
            type: 'triangle',
            startTime: now,
            duration: 0.085,
            freqStart: 698.46, // F5
            freqEnd: 880.0, // A5
            gain: 0.24,
            attack: 0.004,
            filterFreq: 3400,
          });
          scheduleTone(audioCtx, {
            type: 'sine',
            startTime: now + 0.04,
            duration: 0.145,
            freqStart: 1046.5, // C6
            freqEnd: 1174.66, // D6
            gain: 0.26,
            attack: 0.004,
            filterFreq: 3800,
          });
          return true;
        }

        default:
          return false;
      }
    }

    function play(name, options = {}) {
      if (!canPlay()) return false;
      const audioCtx = ensureContext({ createIfMissing: true });
      if (!audioCtx) return false;
      if (audioCtx.state === 'suspended') {
        try {
          const p = audioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }

      if (name === 'longPressTrigger') {
        stopContinuous('longPressCharge');
      }

      // 优先使用 assets/sounds/ 中的正式音频采样
      const cached = decodedBuffers.get(name);
      if (cached) {
        return playDecodedBuffer(audioCtx, name, cached, options);
      }

      const hasAsset = Boolean(getAssetMap()[name]) && !failedAssets.has(name);
      if (hasAsset && typeof audioCtx.decodeAudioData === 'function') {
        const p = decodeAsset(audioCtx, name);
        if (p) {
          p.then((buf) => {
            if (destroyed || !canPlay()) return;
            if (buf) {
              playDecodedBuffer(audioCtx, name, buf, options);
            } else {
              playSynth(audioCtx, name, options);
            }
          });
          return true;
        }
      }

      return playSynth(audioCtx, name, options);
    }

    function stopContinuous(name) {
      const handle = activeContinuous.get(name);
      if (!handle) return false;
      activeContinuous.delete(name);
      try {
        handle.stop();
      } catch {}
      return true;
    }

    function stopAllContinuous() {
      if (activeContinuous.size === 0) return;
      const entries = Array.from(activeContinuous.values());
      activeContinuous.clear();
      for (let i = 0; i < entries.length; i++) {
        try {
          entries[i].stop();
        } catch {}
      }
    }

    function startContinuous(name, options = {}) {
      stopContinuous(name);
      if (!canPlay()) return false;
      const audioCtx = ensureContext({ createIfMissing: true });
      if (!audioCtx) return false;
      if (audioCtx.state === 'suspended') {
        try {
          const p = audioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }

      if (name === 'longPressCharge') {
        const now = audioCtx.currentTime;
        const durationSec = clamp((Number(options.durationMs) || 800) / 1000, 0.2, 3.0);
        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const env = audioCtx.createGain();

        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(250, now);
        osc1.frequency.exponentialRampToValueAtTime(540, now + durationSec);
        osc2.frequency.setValueAtTime(375, now);
        osc2.frequency.exponentialRampToValueAtTime(810, now + durationSec);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.16, now + Math.min(0.12, durationSec * 0.3));
        env.gain.linearRampToValueAtTime(0.24, now + durationSec);

        let dest = env;
        if (typeof audioCtx.createBiquadFilter === 'function') {
          const filter = audioCtx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(900, now);
          filter.frequency.exponentialRampToValueAtTime(2400, now + durationSec);
          osc1.connect(filter);
          osc2.connect(filter);
          filter.connect(env);
        } else {
          osc1.connect(env);
          osc2.connect(env);
        }
        dest.connect(masterGain);

        osc1.start(now);
        osc2.start(now);

        let stopped = false;
        const stop = () => {
          if (stopped) return;
          stopped = true;
          try {
            const t = audioCtx.currentTime;
            env.gain.cancelScheduledValues(t);
            env.gain.setValueAtTime(Math.max(0.0001, env.gain.value || 0.0001), t);
            env.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
            osc1.stop(t + 0.03);
            osc2.stop(t + 0.03);
          } catch {
            try {
              osc1.stop();
              osc2.stop();
            } catch {}
          }
        };

        const autoStopTimer = setTimeout(() => {
          if (activeContinuous.get(name) === handle) {
            stopContinuous(name);
          }
        }, Math.round((durationSec + 0.15) * 1000));

        const handle = {
          stop: () => {
            clearTimeout(autoStopTimer);
            stop();
          },
        };
        activeContinuous.set(name, handle);
        return true;
      }

      return false;
    }

    function destroy() {
      destroyed = true;
      stopAllContinuous();
      decodedBuffers.clear();
      decodingPromises.clear();
      failedAssets.clear();
      if (ctx && typeof ctx.close === 'function') {
        try {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
      }
      ctx = null;
      masterGain = null;
      compressor = null;
      noiseBuffer = null;
    }

    return {
      unlock,
      play,
      startContinuous,
      stopContinuous,
      stopAllContinuous,
      destroy,
    };
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.soundEngine = {
    SOUND_NAMES,
    createSoundEngine,
  };
})(typeof window !== 'undefined' ? window : globalThis);
