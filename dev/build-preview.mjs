#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLOR_SCHEMES, DEFAULT_CONFIG, PLUGIN_VERSION } from '../src/shared/constants.mjs';
import { bundleRendererSource } from '../src/cdp/bundle.mjs';
import { buildInjectionScript } from '../src/cdp/injector.mjs';

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..');
}

export function buildPreviewHtml({ pluginRoot = resolveDefaultPluginRoot() } = {}) {
  const bundled = bundleRendererSource({ pluginRoot });
  const now = Date.now();
  const initialState = {
    plugin: 'agy-paw-pace',
    version: PLUGIN_VERSION,
    activePoolId: 'gemini',
    config: {
      ...DEFAULT_CONFIG,
      hoverExpandSec: 0.5,
      autoHideSec: 1,
      sleep: { enabled: true, start: '00:00', end: '08:00' },
    },
    calibration: {
      schemaVersion: 1,
      pools: {
        gemini: { status: 'calibrated', k: 4.2, sampleCount: 12, sumDeltaWeekPct: 3.1 },
        claude: { status: 'calibrating', k: null, sampleCount: 1, sumDeltaWeekPct: 0.2 },
      },
    },
    quota: {
      source: 'preview_mock',
      fetchedAtMs: now,
      pools: [],
      poolsById: {
        gemini: {
          poolId: 'gemini',
          label: 'Google Gemini',
          fiveHour: { remainingPct: 48, resetMs: now + 3 * 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 62, resetMs: now + 4 * 86_400_000, disabled: false },
        },
        claude: {
          poolId: 'claude',
          label: 'Anthropic Claude',
          fiveHour: { remainingPct: 86, resetMs: now + 4 * 3_600_000, unactivated: false, disabled: false },
          weekly: { remainingPct: 74, resetMs: now + 5 * 86_400_000, disabled: false },
        },
      },
    },
    anchorsByPool: {},
    overtimeState: { overtime: null, exemptHistory: [], strike: null },
    strikeNoticeId: '',
    checkInQueue: [],
    autoCheckInEvents: [],
    cooldown: { inCooldown: false, remainingMs: 0 },
  };

  const bootScript = buildInjectionScript({
    clientSource: bundled.source,
    version: PLUGIN_VERSION,
    bundleHash: bundled.bundleHash,
    initialState,
  });

  // 转义 script 内嵌闭合标签防止 HTML 截断
  const safeScript = bootScript.replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>agy-paw-pace M3 本地交互预览</title>
  <style>
    :root { color-scheme: dark; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
      background: #0B1020;
      color: #E2E8F0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      padding: 14px 20px 28px;
      box-sizing: border-box;
      transition: background-color 180ms ease, color 180ms ease;
    }
    body.light-theme {
      background: #F1F5F9;
      color: #0F172A;
    }
    .controls {
      width: min(820px, 100%);
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 14px;
      padding: 14px 16px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 10px 14px;
      font-size: 12px;
    }
    body.light-theme .controls {
      background: rgba(255, 255, 255, 0.9);
      border-color: rgba(15, 23, 42, 0.12);
    }
    .ctrl-group { display: flex; flex-direction: column; gap: 5px; }
    .ctrl-col { display: flex; flex-direction: column; gap: 12px; }
    .ctrl-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    button, select {
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid rgba(148, 163, 184, 0.3);
      background: rgba(51, 65, 85, 0.45);
      color: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    body.light-theme button, body.light-theme select {
      background: #E2E8F0;
    }
    button:hover { border-color: #4F8BFF; }
    .pill-matrix-card {
      width: min(820px, 100%);
      margin-top: 8px;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 14px;
      padding: 10px 14px;
      box-sizing: border-box;
      font-size: 12px;
    }
    body.light-theme .pill-matrix-card {
      background: rgba(255, 255, 255, 0.9);
      border-color: rgba(15, 23, 42, 0.12);
    }
    .pill-matrix-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      gap: 8px;
      flex-wrap: wrap;
    }
    .pill-matrix-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
      gap: 8px;
    }
    .pill-item-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 10px;
      border: 1px solid rgba(148, 163, 184, 0.2);
      background: rgba(15, 23, 42, 0.35);
      color: inherit;
      cursor: pointer;
      text-align: left;
    }
    body.light-theme .pill-item-btn {
      background: rgba(241, 245, 249, 0.9);
      border-color: rgba(15, 23, 42, 0.1);
    }
    .pill-item-btn.is-active {
      border-color: #4F8BFF;
      box-shadow: 0 0 0 1px rgba(79, 139, 255, 0.35);
    }
    .preview-pill-chip {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 500;
      line-height: 1.2;
      white-space: nowrap;
      font-feature-settings: "palt" 1, "halt" 1;
    }
    .preview-pill-chip[data-cjk-punct-end="1"] {
      padding-inline: 7.5px 2.5px;
    }
    .pill-item-meta {
      font-family: ui-monospace, monospace;
      font-size: 10px;
      opacity: 0.72;
    }
    .log-box {
      width: min(820px, 100%);
      height: 88px;
      margin-top: 8px;
      overflow: auto;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      padding: 8px 10px;
      border-radius: 10px;
      background: rgba(0, 0, 0, 0.28);
      border: 1px solid rgba(148, 163, 184, 0.18);
      box-sizing: border-box;
    }
    .log-box[hidden] {
      display: none;
    }
    .chat-box-wrap {
      width: min(720px, 100%);
      margin-top: auto;
      padding-top: 80px;
    }
    [data-testid="agent-input-box"] {
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(30, 41, 59, 0.85);
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
    }
    body.light-theme [data-testid="agent-input-box"] {
      background: #FFFFFF;
    }
    .fake-editor {
      min-height: 40px;
      outline: none;
      font-size: 14px;
    }
    .fake-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="controls">
    <div class="ctrl-group">
      <strong>外观与方向</strong>
      <div class="ctrl-row">
        <button id="btn-theme">切换明/暗主题</button>
        <button id="btn-dir">方向: standard</button>
        <button id="btn-pill-toggle">状态显示: 完整</button>
      </div>
      <div class="ctrl-row">
        <label>配色方案
          <select id="sel-scheme">
            <option value="follow_theme" selected>跟随主题</option>
            <option value="cat_eyes">猫猫瞳色</option>
            <option value="neon_sunset">Neon Sunset</option>
            <option value="fire_and_ice">Fire&amp;Ice</option>
            <option value="aurora">Aurora</option>
            <option value="quiet_morning">Quiet Morning</option>
          </select>
        </label>
        <label>宿主主色 <input id="inp-color" type="color" value="#5E72E4" /></label>
        <label>配速标记主色 <input id="inp-marker-color" type="color" value="#F472B6" /></label>
      </div>
      <div class="ctrl-row">
        <label>尺寸 <select id="sel-size"><option>24</option><option selected>32</option><option>48</option><option>64</option></select></label>
        <label>细条透明度: <span id="lbl-compact-op">75%</span>
          <input id="rng-compact-op" type="range" min="0" max="1" step="0.05" value="0.75" />
        </label>
      </div>
    </div>

    <div class="ctrl-col">
      <div class="ctrl-group">
        <strong>池与算法模式</strong>
        <div class="ctrl-row">
          <button id="btn-pool">当前池: gemini</button>
          <button id="btn-mode">5h模式: smart</button>
        </div>
        <div class="ctrl-row">
          <button id="btn-cal">校准态: calibrated</button>
          <button id="btn-unact">5h激活: 是</button>
        </div>
      </div>

      <div class="ctrl-group">
        <strong>状态机动作测试</strong>
        <div class="ctrl-row">
          <button id="btn-strike">触发睡眠罢工 (点宠物4下解锁)</button>
          <button id="btn-end-ot">结束加班</button>
        </div>
        <div class="ctrl-row">
          <button id="btn-rst-wk">周重置打卡</button>
          <button id="btn-rst-5h">5h重置打卡</button>
          <button id="btn-rst-both">同时重置</button>
          <button id="btn-checkin-mode">打卡模式: 开</button>
          <button id="btn-toggle-settings">模拟 Settings 弹窗</button>
          <button id="btn-bubble" type="button">触发气泡</button>
          <button id="btn-expand-now" type="button">展开/收起详情</button>
          <button id="btn-toggle-log" type="button">日志: 隐藏</button>
        </div>
      </div>
    </div>

    <div class="ctrl-group">
      <strong>余量与配速调试滑块</strong>
      <label>5h 实际余量: <span id="lbl-5h">48%</span>
        <input id="rng-5h" type="range" min="0" max="100" value="48" />
      </label>
      <label>5h 配速位置: <span id="lbl-v5h">自动</span>
        <input id="rng-v5h" type="range" min="0" max="100" value="60" />
      </label>
      <label>周 实际余量: <span id="lbl-wk">62%</span>
        <input id="rng-wk" type="range" min="0" max="100" value="62" />
      </label>
      <label>周 配速位置: <span id="lbl-vwk">自动</span>
        <input id="rng-vwk" type="range" min="0" max="100" value="55" />
      </label>
      <div class="ctrl-row">
        <button id="btn-reset-pace" type="button">重置自动配速</button>
      </div>
    </div>
  </div>

  <div class="pill-matrix-card">
    <div class="pill-matrix-head">
      <strong>MD3 动态状态标签调试矩阵（点击任意标签即可切换下方真实悬浮窗状态）</strong>
      <span id="lbl-scheme-summary" class="pill-item-meta">dark · follow_theme</span>
    </div>
    <div class="pill-matrix-grid" id="pill-matrix-grid"></div>
  </div>

  <div id="mock-settings-host"></div>

  <div class="log-box" id="bridge-log" hidden>Bridge 日志将在此显示...</div>

  <div class="chat-box-wrap">
    <div data-testid="agent-input-box">
      <div class="fake-editor" contenteditable="true">悬停猫娘/猫爪/细进度条 0.5s 展开详情；单击猫爪看配速百分比，连点猫爪放彩蛋；左键向下拖拽猫娘蓄力松手弹射，长按 1s 刷新，双击切换 5h/周~</div>
      <div class="fake-toolbar">
        <button id="btn-model-chip" type="button">Gemini 4 Neon</button>
      </div>
    </div>
  </div>

  <script>
    const logEl = document.getElementById('bridge-log');
    function appendLog(msg) {
      const line = document.createElement('div');
      line.textContent = '[' + new Date().toLocaleTimeString() + '] ' + msg;
      logEl.prepend(line);
    }

    const previewState = ${JSON.stringify(initialState)};

    window.__agyPawPaceBridge = function (raw) {
      appendLog('bridge -> ' + raw);
      try {
        const msg = JSON.parse(raw);
        if (msg.type === 'checkin_completed') {
          if (msg.payload && msg.payload.clearAll !== false) {
            previewState.checkInQueue = [];
          } else {
            previewState.checkInQueue = previewState.checkInQueue.filter((e) => e.id !== msg.payload.eventId);
          }
          window.__AGY_PAW_PACE__.updateState(previewState);
        } else if (msg.type === 'strike_click') {
          const eng = window.__AGY_PAW_PACE_ENGINE__;
          const res = eng.registerStrikeClick({
            overtimeState: previewState.overtimeState,
            nowMs: Date.now(),
            sleepConfig: previewState.config.sleep,
            exemptMode: 'from_activation',
          });
          previewState.overtimeState = res.state;
          if (res.unlocked) previewState.strikeNoticeId = '';
          window.__AGY_PAW_PACE__.updateState(previewState);
        } else if (msg.type === 'update_config') {
          const p = (msg.payload && msg.payload.patch) || {};
          for (const [k, v] of Object.entries(p)) {
            if (v && typeof v === 'object' && !Array.isArray(v) && previewState.config[k]) {
              previewState.config[k] = { ...previewState.config[k], ...v };
            } else {
              previewState.config[k] = v;
            }
          }
          window.__AGY_PAW_PACE__.updateState(previewState);
        } else if (msg.type === 'reset_calibration') {
          const pid = msg.payload && msg.payload.poolId;
          if (pid) previewState.calibration.pools[pid] = { status: 'calibrating', k: null, sampleCount: 0, sumDeltaWeekPct: 0 };
          else previewState.calibration.pools = {};
          window.__AGY_PAW_PACE__.updateState(previewState);
        } else if (msg.type === 'check_update') {
          previewState.updateState = { ok: true, hasUpdate: true, latestVersion: '0.2.0', notes: '模拟检测到新版本 0.2.0（M4 Preview）' };
          window.__AGY_PAW_PACE__.updateState(previewState);
        } else if (msg.type === 'guard_shortcuts') {
          previewState.shortcutStatus = { ok: true, dryRun: Boolean(msg.payload && msg.payload.dryRun), scanned: 3, matched: 1, alreadyOk: ['Desktop/Antigravity.lnk'], patched: [] };
          window.__AGY_PAW_PACE__.updateState(previewState);
        }
      } catch {}
    };
  </script>
  <script>${safeScript}</script>
  <script>
    const api = () => window.__AGY_PAW_PACE__;
    const manualPace = { fiveHour: null, weekly: null };

    // 预览页专用：支持手动滑块精准覆盖 5h / 周 配速位置（virtualPct），并联动重算状态与虚线/星光几何
    if (window.__AGY_PAW_PACE_ENGINE__ && typeof window.__AGY_PAW_PACE_ENGINE__.evaluatePoolPace === 'function') {
      const eng = window.__AGY_PAW_PACE_ENGINE__;
      const origEval = eng.evaluatePoolPace;
      eng.evaluatePoolPace = function (args) {
        const res = origEval.call(this, args);
        if (!res) return res;
        const cfg = (args && args.config) || {};
        const direction = cfg.barDirection === 'right_aligned' ? 'right_aligned' : 'standard';
        const lowQuotaThresholdPct = Number.isFinite(Number(cfg.lowQuotaThresholdPct))
          ? Number(cfg.lowQuotaThresholdPct)
          : 10;

        if (manualPace.fiveHour !== null && res.fiveHour) {
          const v = manualPace.fiveHour;
          res.fiveHour.virtualPct = v;
          res.fiveHour.status = eng.classifyPaceStatus({
            actualPct: res.fiveHour.actualPct,
            virtualPct: v,
            activated: res.fiveHour.activated,
            weeklyCapPct: res.fiveHour.weeklyCapPct,
            hasWeeklyCap: res.fiveHour.hasWeeklyCap,
            lowQuotaThresholdPct,
            isCalibrating: res.isCalibrating,
          });
          res.fiveHour.geometry = eng.computeBarGeometry({
            actualPct: res.fiveHour.actualPct,
            virtualPct: v,
            weeklyCapPct: res.fiveHour.hasWeeklyCap ? res.fiveHour.weeklyCapPct : 100,
            direction,
          });
        }
        if (manualPace.weekly !== null && res.weekly) {
          const v = manualPace.weekly;
          res.weekly.virtualPct = v;
          res.weekly.status = eng.classifyPaceStatus({
            actualPct: res.weekly.actualPct,
            virtualPct: v,
            activated: Boolean(res.weekly.resetMs > 0),
            weeklyCapPct: 100,
            hasWeeklyCap: false,
            lowQuotaThresholdPct,
            isCalibrating: res.isCalibrating,
          });
          res.weekly.geometry = eng.computeBarGeometry({
            actualPct: res.weekly.actualPct,
            virtualPct: v,
            weeklyCapPct: 100,
            direction,
          });
        }
        return res;
      };
    }

    const COLOR_SCHEMES_MAP = ${JSON.stringify(COLOR_SCHEMES)};
    const PILL_PRESETS = [
      { tone: 'checkin', label: '等待打卡…' },
      { tone: 'strike', label: '现在是睡觉时间！' },
      { tone: 'overtime', label: '正在加班！' },
      { tone: 'critical', label: '没、没有余量了 > <' },
      { tone: 'warn', label: '配速分析中…' },
      { tone: 'on_pace', label: '节奏正好！' },
      { tone: 'overspend', label: '消耗有些快…' },
      { tone: 'surplus', label: '还有余裕呢！' },
      { tone: 'unlimited', label: '无、无限额度？' },
      { tone: 'welcome', label: '你回来啦~' },
      { tone: 'continue', label: '那么继续吧！' },
    ];
    let selectedPreviewTone = '';

    function renderPillMatrix() {
      const eng = window.__AGY_PAW_PACE_ENGINE__;
      const grid = document.getElementById('pill-matrix-grid');
      if (!eng || typeof eng.buildMd3PillPalette !== 'function' || !grid) return;

      const themeMode = document.body.classList.contains('light-theme') ? 'light' : 'dark';
      const schemeId = (previewState.config.theme && previewState.config.theme.colorScheme) || 'follow_theme';
      const scheme = COLOR_SCHEMES_MAP[schemeId] || COLOR_SCHEMES_MAP.follow_theme;
      const hostAccent = (previewState.config.theme && previewState.config.theme.accentColor) || '#5E72E4';
      const markerColor = (document.getElementById('inp-marker-color') && document.getElementById('inp-marker-color').value) || '#F472B6';
      const seedColor = schemeId === 'follow_theme' ? hostAccent : scheme.track;
      const surplusColor = schemeId === 'follow_theme' ? 'color-mix(in srgb, ' + hostAccent + ' 74%, #FFFFFF)' : scheme.surplus;
      const overspendColor = scheme.overspend;

      const md3 = eng.buildMd3PillPalette({
        seedColor,
        surplusColor,
        overspendColor,
        paceMarkerColor: markerColor,
        themeMode,
      });
      const sumEl = document.getElementById('lbl-scheme-summary');
      if (sumEl) sumEl.textContent = themeMode + ' · ' + schemeId + ' (seed ' + seedColor + ', marker ' + markerColor + ')';

      grid.textContent = '';
      for (const item of PILL_PRESETS) {
        const pair = md3[item.tone];
        if (!pair) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-item-btn' + (selectedPreviewTone === item.tone ? ' is-active' : '');

        const chip = document.createElement('span');
        chip.className = 'preview-pill-chip';
        chip.textContent = item.label;
        chip.style.color = pair.fg;
        chip.style.background = pair.bg;
        if (/[！？]$/.test(item.label)) chip.setAttribute('data-cjk-punct-end', '1');

        const meta = document.createElement('span');
        meta.className = 'pill-item-meta';
        meta.textContent = pair.fg;

        btn.appendChild(chip);
        btn.appendChild(meta);
        btn.onclick = () => applyPillDebugState(item.tone);
        grid.appendChild(btn);
      }
    }

    function applyPillDebugState(tone) {
      selectedPreviewTone = tone;
      const poolId = previewState.activePoolId;
      const pool = previewState.quota.poolsById[poolId];
      const cal = previewState.calibration.pools[poolId] || (previewState.calibration.pools[poolId] = {});
      const now = Date.now();

      // 重置基础状态
      previewState.checkInQueue = [];
      previewState.overtimeState = { overtime: null, exemptHistory: [], strike: null };
      previewState.strikeNoticeId = '';
      previewState.config.sleep = { enabled: false, start: '00:00', end: '08:00' };
      cal.status = 'calibrated';
      cal.k = 4.2;
      cal.persistedK = 4.2;
      pool.fiveHour = { remainingPct: 60, resetMs: now + 3 * 3600e3, unactivated: false, disabled: false };
      pool.weekly = { remainingPct: 75, resetMs: now + 4 * 86400e3, disabled: false };
      manualPace.fiveHour = 60;
      manualPace.weekly = 60;

      if (tone === 'checkin') {
        previewState.checkInQueue = [
          { id: poolId + ':5h:' + now, poolId, barType: '5h', prevRemainingPct: 48, status: 'pending' },
        ];
      } else if (tone === 'strike' || tone === 'overtime') {
        const d = new Date();
        const sh = String(d.getHours()).padStart(2, '0');
        const eh = String((d.getHours() + 2) % 24).padStart(2, '0');
        previewState.config.sleep = { enabled: true, start: sh + ':00', end: eh + ':00' };
        let otState = window.__AGY_PAW_PACE_ENGINE__.evaluateSleepStrike({
          overtimeState: previewState.overtimeState,
          nowMs: now,
          sleepConfig: previewState.config.sleep,
          workDetected: true,
        }).state;
        if (tone === 'overtime') {
          for (let i = 0; i < 4; i++) {
            otState = window.__AGY_PAW_PACE_ENGINE__.registerStrikeClick({
              overtimeState: otState,
              nowMs: now + i * 50,
              sleepConfig: previewState.config.sleep,
              exemptMode: 'from_activation',
            }).state;
          }
        }
        previewState.overtimeState = otState;
      } else if (tone === 'critical') {
        pool.fiveHour.remainingPct = 8;
        manualPace.fiveHour = 55;
      } else if (tone === 'warn') {
        cal.status = 'calibrating';
        cal.k = null;
        cal.persistedK = null;
      } else if (tone === 'on_pace') {
        pool.fiveHour.remainingPct = 60;
        manualPace.fiveHour = 60;
      } else if (tone === 'overspend') {
        pool.fiveHour.remainingPct = 35;
        manualPace.fiveHour = 65;
      } else if (tone === 'surplus') {
        pool.fiveHour.remainingPct = 85;
        manualPace.fiveHour = 55;
      } else if (tone === 'unlimited') {
        pool.fiveHour = { remainingPct: 80, resetMs: 0, unactivated: false, disabled: false };
      } else if (tone === 'welcome') {
        // 通过切换未激活态并在状态上提示说明；若要看真实 welcome，可重载或直接触发重注
        pool.fiveHour = { remainingPct: 100, resetMs: 0, unactivated: true, disabled: false };
        if (window.__AGY_PAW_PACE_BOOTSTRAP__) {
          window.__AGY_PAW_PACE_BOOTSTRAP__.initialState = structuredClone(previewState);
          window.__AGY_PAW_PACE_BOOTSTRAP__.bundleHash = 'preview-welcome-' + now;
          const scripts = document.getElementsByTagName('script');
          for (const s of scripts) {
            if (s.textContent && s.textContent.includes('__AGY_PAW_PACE__')) {
              try { (0, eval)(s.textContent); } catch {}
              break;
            }
          }
        }
      } else if (tone === 'continue') {
        pool.fiveHour = { remainingPct: 100, resetMs: 0, unactivated: true, disabled: false };
      }

      document.getElementById('rng-5h').value = String(pool.fiveHour.remainingPct);
      document.getElementById('lbl-5h').textContent = pool.fiveHour.remainingPct + '%';
      sync();
      api().setExpanded(true);
      renderPillMatrix();
    }

    function sync() {
      api().updateState(structuredClone(previewState));
      renderPillMatrix();
    }

    document.getElementById('btn-theme').onclick = () => {
      document.body.classList.toggle('light-theme');
      sync();
    };
    document.getElementById('btn-dir').onclick = (e) => {
      const next = previewState.config.barDirection === 'standard' ? 'right_aligned' : 'standard';
      previewState.config.barDirection = next;
      e.target.textContent = '方向: ' + next;
      sync();
    };
    document.getElementById('btn-pill-toggle').onclick = (e) => {
      const order = ['full', 'compact', 'off'];
      const labels = { full: '完整', compact: '简洁', off: '关闭' };
      const cur = previewState.config.statusPillMode || 'full';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      previewState.config.statusPillMode = next;
      e.target.textContent = '状态显示: ' + labels[next];
      sync();
    };
    document.getElementById('sel-scheme').onchange = (e) => {
      previewState.config.theme.colorScheme = e.target.value;
      sync();
    };
    document.getElementById('inp-color').oninput = (e) => {
      previewState.config.theme.accentColor = e.target.value;
      document.documentElement.style.setProperty('--vscode-button-background', e.target.value);
      sync();
    };
    document.getElementById('inp-marker-color').oninput = (e) => {
      if (api() && typeof api().setPaceMarkerColor === 'function') {
        api().setPaceMarkerColor(e.target.value);
      }
      renderPillMatrix();
    };
    document.getElementById('rng-compact-op').oninput = (e) => {
      const v = Number(e.target.value);
      previewState.config.theme.compactBarOpacity = v;
      document.getElementById('lbl-compact-op').textContent = Math.round(v * 100) + '%';
      sync();
    };
    document.getElementById('sel-size').onchange = (e) => {
      previewState.config.pet.sizePx = Number(e.target.value);
      sync();
    };
    document.getElementById('btn-pool').onclick = (e) => {
      previewState.activePoolId = previewState.activePoolId === 'gemini' ? 'claude' : 'gemini';
      e.target.textContent = '当前池: ' + previewState.activePoolId;
      sync();
    };
    document.getElementById('btn-mode').onclick = (e) => {
      previewState.config.fiveHourMode = previewState.config.fiveHourMode === 'smart' ? 'independent' : 'smart';
      e.target.textContent = '5h模式: ' + previewState.config.fiveHourMode;
      sync();
    };
    document.getElementById('btn-cal').onclick = (e) => {
      const p = previewState.calibration.pools[previewState.activePoolId];
      if (p.status === 'calibrated') {
        p.status = 'calibrating'; p.k = null;
      } else {
        p.status = 'calibrated'; p.k = 4.2;
      }
      e.target.textContent = '校准态: ' + p.status;
      sync();
    };
    document.getElementById('btn-unact').onclick = (e) => {
      const b = previewState.quota.poolsById[previewState.activePoolId].fiveHour;
      b.unactivated = !b.unactivated;
      if (b.unactivated) { b.remainingPct = 100; b.resetMs = 0; }
      else { b.remainingPct = Number(document.getElementById('rng-5h').value); b.resetMs = Date.now() + 3 * 3600e3; }
      e.target.textContent = '5h激活: ' + (b.unactivated ? '否' : '是');
      sync();
    };
    document.getElementById('rng-5h').oninput = (e) => {
      const v = Number(e.target.value);
      document.getElementById('lbl-5h').textContent = v + '%';
      const b = previewState.quota.poolsById[previewState.activePoolId].fiveHour;
      b.unactivated = false;
      b.resetMs = b.resetMs || (Date.now() + 3 * 3600e3);
      b.remainingPct = v;
      sync();
    };
    document.getElementById('rng-v5h').oninput = (e) => {
      const v = Number(e.target.value);
      manualPace.fiveHour = v;
      document.getElementById('lbl-v5h').textContent = v + '% (手动)';
      sync();
    };
    document.getElementById('rng-wk').oninput = (e) => {
      const v = Number(e.target.value);
      document.getElementById('lbl-wk').textContent = v + '%';
      previewState.quota.poolsById[previewState.activePoolId].weekly.remainingPct = v;
      sync();
    };
    document.getElementById('rng-vwk').oninput = (e) => {
      const v = Number(e.target.value);
      manualPace.weekly = v;
      document.getElementById('lbl-vwk').textContent = v + '% (手动)';
      sync();
    };
    document.getElementById('btn-reset-pace').onclick = () => {
      manualPace.fiveHour = null;
      manualPace.weekly = null;
      document.getElementById('lbl-v5h').textContent = '自动';
      document.getElementById('lbl-vwk').textContent = '自动';
      sync();
    };
    document.getElementById('btn-strike').onclick = () => {
      const now = new Date();
      const sh = String(now.getHours()).padStart(2, '0');
      const eh = String((now.getHours() + 2) % 24).padStart(2, '0');
      previewState.config.sleep = { enabled: true, start: sh + ':00', end: eh + ':00' };
      const res = window.__AGY_PAW_PACE_ENGINE__.evaluateSleepStrike({
        overtimeState: previewState.overtimeState,
        nowMs: Date.now(),
        sleepConfig: previewState.config.sleep,
        workDetected: true,
      });
      previewState.overtimeState = res.state;
      previewState.strikeNoticeId = 'preview-' + Date.now();
      sync();
    };
    document.getElementById('btn-end-ot').onclick = () => {
      previewState.overtimeState = { overtime: null, exemptHistory: [], strike: null };
      previewState.strikeNoticeId = '';
      sync();
    };
    function triggerReset(types) {
      const evts = types.map((barType) => ({
        id: previewState.activePoolId + ':' + barType + ':' + Date.now() + ':' + Math.random(),
        poolId: previewState.activePoolId,
        barType,
        detectedAtMs: Date.now(),
      }));
      if (previewState.config.checkInEnabled) {
        previewState.checkInQueue.push(...evts);
      } else {
        previewState.autoCheckInEvents.push(...evts);
      }
      sync();
    }
    document.getElementById('btn-rst-wk').onclick = () => triggerReset(['weekly']);
    document.getElementById('btn-rst-5h').onclick = () => triggerReset(['5h']);
    document.getElementById('btn-rst-both').onclick = () => triggerReset(['weekly', '5h']);
    document.getElementById('btn-checkin-mode').onclick = (e) => {
      previewState.config.checkInEnabled = !previewState.config.checkInEnabled;
      e.target.textContent = '打卡模式: ' + (previewState.config.checkInEnabled ? '开' : '关');
      sync();
    };
    const PREVIEW_BUBBLES = [
      { text: '节奏正好，继续保持喵~', tone: 'normal' },
      { text: '消耗有点快喔，注意控制配速！', tone: 'warn' },
      { text: '主人，现在是睡觉时间，本喵罢工啦！', tone: 'strike' },
      { text: '加班模式启动，再陪主人冲刺一会儿~', tone: 'overtime' },
      { text: '新周期开始啦，拖着我到标记处打卡上班吧！', tone: 'checkin' },
    ];
    let previewBubbleIdx = 0;
    document.getElementById('btn-bubble').onclick = () => {
      const item = PREVIEW_BUBBLES[previewBubbleIdx % PREVIEW_BUBBLES.length];
      previewBubbleIdx += 1;
      api().showBubble(item.text, { tone: item.tone, autoCloseSec: 6 });
    };
    document.getElementById('btn-expand-now').onclick = () => {
      const diag = api().getDiagnostics();
      api().setExpanded(!diag.expanded);
    };
    document.getElementById('btn-toggle-log').onclick = (e) => {
      logEl.hidden = !logEl.hidden;
      e.target.textContent = '日志: ' + (logEl.hidden ? '隐藏' : '显示');
      window.dispatchEvent(new Event('resize'));
    };
    document.getElementById('btn-toggle-settings').onclick = () => {
      const host = document.getElementById('mock-settings-host');
      if (host.firstChild) {
        host.textContent = '';
        return;
      }
      const dlg = document.createElement('div');
      dlg.setAttribute('role', 'dialog');
      dlg.style.cssText = 'width:min(820px,100%);margin:12px auto;border-radius:12px;border:1px solid rgba(148,163,184,0.28);padding:12px;background:rgba(15,23,42,0.85);';
      const inner = document.createElement('div');
      inner.className = 'p-6 space-y-4';
      const h2 = document.createElement('h2');
      h2.textContent = '外观';
      const sec = document.createElement('div');
      sec.className = 'space-y-2';
      sec.textContent = '模拟 Antigravity 原生 Settings 面板';
      inner.appendChild(h2);
      inner.appendChild(sec);
      dlg.appendChild(inner);
      host.appendChild(dlg);
    };

    // 首次打开预览页时默认展开详情并渲染 MD3 状态标签矩阵
    document.documentElement.style.setProperty('--vscode-button-background', '#5E72E4');
    renderPillMatrix();
    setTimeout(() => {
      try { api().setExpanded(true); } catch {}
    }, 80);
  </script>
</body>
</html>`;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const argv = process.argv.slice(2);
  let outPath = path.join(os.tmpdir(), 'paw-pace-preview.html');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      outPath = path.resolve(argv[++i]);
    }
  }
  const html = buildPreviewHtml();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(JSON.stringify({ ok: true, outPath, bytes: Buffer.byteLength(html, 'utf8') }));
}
