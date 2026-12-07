import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleEngineSource, bundleRendererSource } from '../src/cdp/bundle.mjs';
import { evaluatePoolPace } from '../src/engine/index.mjs';
import { DEFAULT_BUBBLE_LINES } from '../src/shared/constants.mjs';

test('bundleRendererSource produces valid syntax and exposes PawPaceEngine matching ESM outputs', () => {
  const bundled = bundleRendererSource();
  assert.match(bundled.bundleHash, /^[a-f0-9]{12}$/);
  assert.ok(bundled.source.length > 5000);

  // 验证完整前端打包脚本语法编译通过
  new vm.Script(bundled.source);

  // 单独在 vm 中执行引擎打包脚本并比对核心算法输出
  const engineCode = bundleEngineSource();
  const sandbox = { window: undefined, globalThis: {} };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(engineCode, sandbox);

  const engine = sandbox.globalThis.__AGY_PAW_PACE_ENGINE__;
  assert.ok(engine);
  assert.equal(typeof engine.evaluatePoolPace, 'function');
  assert.equal(typeof engine.awakeDuration, 'function');
  assert.equal(typeof engine.registerStrikeClick, 'function');
  assert.equal(typeof engine.computeBarGeometry, 'function');
  assert.equal(typeof engine.detectQuotaResets, 'function');

  const nowMs = Date.parse('2026-12-04T15:00:00+08:00');
  const pool = {
    poolId: 'gemini',
    fiveHour: { remainingPct: 60, resetMs: nowMs + 2 * 3_600_000, unactivated: false, disabled: false },
    weekly: { remainingPct: 75, resetMs: nowMs + 4 * 86_400_000, disabled: false },
  };
  const cfg = { sleep: { enabled: true, start: '00:00', end: '08:00' }, fiveHourMode: 'smart' };

  const vmOut = engine.evaluatePoolPace({ pool, config: cfg, nowMs });
  const esmOut = evaluatePoolPace({ pool, config: cfg, nowMs });
  assert.ok(Math.abs(vmOut.weekly.virtualPct - esmOut.weekly.virtualPct) < 1e-9);
  assert.ok(Math.abs(vmOut.fiveHour.virtualPct - esmOut.fiveHour.virtualPct) < 1e-9);
});

test('bubble-engine renders all 8 placeholders, prevents consecutive duplicates, and preserves raw text safely', () => {
  const bubbleCode = fs.readFileSync(path.resolve('renderer', 'bubble-engine.js'), 'utf8');
  const sandbox = { globalThis: {} };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(bubbleCode, sandbox);

  const be = sandbox.globalThis.__AGY_PAW_PACE_MODS__.bubbleEngine;
  const nowMs = Date.parse('2026-12-04T12:00:00Z');
  const vars = be.buildTemplateVars({
    poolLabel: 'Google Gemini',
    activeBar: '5h',
    nowMs,
    pace: {
      poolId: 'gemini',
      kPool: 4.25,
      isCalibrating: false,
      fiveHour: {
        actualPct: 65.4,
        virtualPct: 70.2,
        resetMs: nowMs + 90 * 60_000,
        activated: true,
        status: { diffPct: -4.8, bubbleCategory: 'mildOver', isCritical: false },
      },
      weekly: {
        actualPct: 81.0,
        virtualPct: 80.0,
        resetMs: nowMs + 50 * 3_600_000,
        status: { diffPct: 1.0, bubbleCategory: 'onPace', isCritical: false },
      },
    },
  });

  const tpl = '{pool}|5h:{rem_5h}/{v_5h}|wk:{rem_wk}/{v_wk}|diff:{diff}|rst:{reset}|k:{ratio}|unk:{unknown}';
  const rendered = be.renderBubbleTemplate(tpl, vars);
  assert.equal(
    rendered,
    'Google Gemini|5h:65.4%/70.2%|wk:81.0%/80.0%|diff:-4.8%|rst:1h 30m|k:4.3x|unk:{unknown}'
  );

  // 带脚本标签的自定义文案不被改动或执行，原样文本保留
  const xssAttempt = be.renderBubbleTemplate('<script>alert(1)</script> {pool}', vars);
  assert.equal(xssAttempt, '<script>alert(1)</script> Google Gemini');

  // 2 条台词防连续重复
  const picker = be.createLinePicker();
  const customLines = { slacking: ['A', 'B'] };
  const first = picker.pick('slacking', customLines);
  const second = picker.pick('slacking', customLines);
  assert.notEqual(first, second);
});

test('bubble-engine FALLBACK_LINES stays synced with DEFAULT_BUBBLE_LINES and routes extended click categories', () => {
  const bubbleCode = fs.readFileSync(path.resolve('renderer', 'bubble-engine.js'), 'utf8');
  const sandbox = { globalThis: {} };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(bubbleCode, sandbox);

  const be = sandbox.globalThis.__AGY_PAW_PACE_MODS__.bubbleEngine;
  assert.deepEqual(JSON.parse(JSON.stringify(be.FALLBACK_LINES)), DEFAULT_BUBBLE_LINES);
  assert.equal(Object.keys(be.FALLBACK_LINES).length, 35);

  assert.equal(
    be.selectClickBubbleCategory({ pace: null, activeBar: '5h', hasDaemonError: true }),
    'daemonError'
  );
  assert.equal(
    be.selectClickBubbleCategory({
      pace: { fiveHour: { activated: false, status: { activated: false } } },
      activeBar: '5h',
      isNoResetTime: true,
    }),
    'unlimited'
  );
  assert.equal(
    be.selectClickBubbleCategory({
      pace: {
        fiveHour: {
          activated: true,
          status: { activated: true, effectiveActualPct: 0, isCritical: true, hitWeeklyCap: false },
        },
      },
      activeBar: '5h',
    }),
    'exhausted'
  );
  assert.equal(
    be.selectClickBubbleCategory({
      pace: {
        fiveHour: {
          activated: true,
          status: { activated: true, effectiveActualPct: 25, isCritical: true, hitWeeklyCap: true },
        },
      },
      activeBar: '5h',
    }),
    'weeklyCapHit'
  );
});
