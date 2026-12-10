import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  BUBBLE_LINES_BY_LOCALE,
  DEFAULT_LOCALE,
  LOCALE_OPTIONS,
  MESSAGES,
  SUPPORTED_LOCALES,
  getBubbleLines,
  getPeakDayLabels,
  normalizeLocale,
  t,
} from '../src/shared/i18n.mjs';
import {
  CONFIG_SCHEMA_VERSION,
  DEFAULT_BUBBLE_LINES,
  DEFAULT_CONFIG,
  reconcileConfig,
} from '../src/shared/constants.mjs';
import { bundleI18nSource, bundleRendererSource } from '../src/cdp/bundle.mjs';
import { sanitizeConfigPatch } from '../src/daemon/paw-pace-daemon.mjs';
import { renderSettingsPageHtml } from '../src/daemon/settings-ui.mjs';
import { checkForUpdates } from '../src/updater/github-updater.mjs';
import { createBareLaunchGuard } from '../src/updater/shortcut-guard.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

test('i18n dictionaries have complete key parity between zh-CN and en', () => {
  assert.equal(DEFAULT_LOCALE, 'zh-CN');
  assert.deepEqual(SUPPORTED_LOCALES, ['zh-CN', 'en']);
  assert.equal(LOCALE_OPTIONS.length, 2);

  const zhKeys = Object.keys(MESSAGES['zh-CN']).sort();
  const enKeys = Object.keys(MESSAGES.en).sort();
  assert.deepEqual(enKeys, zhKeys, 'en 词典键集合必须与 zh-CN 完全一致');

  const zhBubbleCats = Object.keys(BUBBLE_LINES_BY_LOCALE['zh-CN']).sort();
  const enBubbleCats = Object.keys(BUBBLE_LINES_BY_LOCALE.en).sort();
  assert.deepEqual(enBubbleCats, zhBubbleCats, 'en 气泡分类必须与 zh-CN 完全一致');

  assert.equal(normalizeLocale(''), 'zh-CN');
  assert.equal(normalizeLocale('zh'), 'zh-CN');
  assert.equal(normalizeLocale('zh-Hans'), 'zh-CN');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('fr-FR'), 'zh-CN');

  assert.equal(t('client.barTitle.5h', null, 'zh-CN'), '5h额度');
  assert.equal(t('client.barTitle.5h', null, 'en'), '5h Quota');
  assert.equal(t('client.bubble.refreshCooldown', { sec: 12 }, 'en'), 'Refresh cooling down, try again in 12s, nya~');

  assert.deepEqual(getPeakDayLabels('zh-CN'), ['天', '一', '二', '三', '四', '五', '六']);
  assert.deepEqual(getPeakDayLabels('en'), ['7', '1', '2', '3', '4', '5', '6']);
});

test('config migration v1 -> v2 strips legacy default Chinese bubble lines while preserving custom overrides', () => {
  assert.equal(CONFIG_SCHEMA_VERSION, 2);
  assert.equal(DEFAULT_CONFIG.locale, 'zh-CN');
  assert.deepEqual(DEFAULT_CONFIG.bubble.lines, {});

  const legacyV1Config = {
    schemaVersion: 1,
    enabled: true,
    bubble: {
      autoCloseSec: 6,
      lines: {
        idle: [...DEFAULT_BUBBLE_LINES.idle],
        onPace: ['用户自定义台词！'],
      },
    },
  };

  const res = reconcileConfig(legacyV1Config);
  assert.equal(res.migrated, true);
  assert.equal(res.fromVersion, 1);
  assert.equal(res.toVersion, 2);
  assert.equal(res.config.locale, 'zh-CN');
  assert.equal(res.config.bubble.autoCloseSec, 6);
  assert.equal(res.config.bubble.lines.idle, undefined, '旧版默认中文台词应被剥离以允许切换语言生效');
  assert.deepEqual(res.config.bubble.lines.onPace, ['用户自定义台词！'], '用户自定义台词应被保留');

  const enLines = getBubbleLines('en', res.config.bubble.lines);
  assert.deepEqual(enLines.idle, BUBBLE_LINES_BY_LOCALE.en.idle);
  assert.deepEqual(enLines.onPace, ['用户自定义台词！']);

  assert.deepEqual(sanitizeConfigPatch({ locale: 'en' }), { locale: 'en' });
  assert.deepEqual(sanitizeConfigPatch({ locale: 'en-GB' }), { locale: 'en' });
  assert.deepEqual(sanitizeConfigPatch({ locale: 'invalid' }), { locale: 'zh-CN' });
});

test('bubble-engine uses bundled i18n for localized lines and countdown strings', () => {
  const ctx = { window: {}, globalThis: {} };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  vm.runInContext(bundleI18nSource(PLUGIN_ROOT), ctx);
  const bubbleSrc = fs.readFileSync(path.join(PLUGIN_ROOT, 'renderer', 'bubble-engine.js'), 'utf8');
  vm.runInContext(bubbleSrc, ctx);

  const engine = ctx.__AGY_PAW_PACE_MODS__.bubbleEngine;
  assert.equal(engine.formatCountdown(0, Date.now(), 'zh-CN'), '未激活');
  assert.equal(engine.formatCountdown(0, Date.now(), 'en'), 'Inactive');
  assert.equal(engine.formatCountdown(1000, 2000, 'en'), 'Expired');

  const varsEn = engine.buildTemplateVars({ poolLabel: 'Gemini', pace: {}, activeBar: '5h', locale: 'en' });
  assert.equal(varsEn.ratio, 'Calibrating');
  assert.equal(varsEn.reset, 'Inactive');

  const picker = engine.createLinePicker();
  const pickedEn = picker.pick('idle', {}, 'en');
  assert.ok(BUBBLE_LINES_BY_LOCALE.en.idle.includes(pickedEn));
  const pickedOverride = picker.pick('idle', { idle: ['Custom nya!'] }, 'en');
  assert.equal(pickedOverride, 'Custom nya!');
});

test('backend updater, shortcut guard, and standalone settings HTML honor locale', async () => {
  const updEn = await checkForUpdates({
    pluginRoot: PLUGIN_ROOT,
    repo: '',
    mode: 'release',
    locale: 'en',
  });
  assert.equal(updEn.ok, false);
  assert.match(updEn.error, /Invalid or missing GitHub repository/);

  const guard = createBareLaunchGuard();
  const noticeEn = guard.evaluate({ discoveredPort: 0, hostRunning: true, hostPid: 42, locale: 'en' });
  assert.equal(noticeEn.shouldPrompt, true);
  assert.match(noticeEn.message, /Antigravity launched without/);

  const htmlEn = renderSettingsPageHtml({ authToken: 'tok', locale: 'en' });
  assert.match(htmlEn, /<html lang="en">/);
  assert.match(htmlEn, /<title>Paw Pace Settings<\/title>/);

  const htmlZh = renderSettingsPageHtml({ authToken: 'tok', locale: 'zh-CN' });
  assert.match(htmlZh, /<html lang="zh-CN">/);
  assert.match(htmlZh, /<title>Paw Pace 设置<\/title>/);
});

test('settings-panel switches language live from zh-CN to en and renders Arabic weekday digits', () => {
  function createMockEl(tag) {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      className: '',
      id: '',
      type: '',
      value: '',
      min: '',
      max: '',
      step: '',
      title: '',
      placeholder: '',
      hidden: false,
      disabled: false,
      textContent: '',
      style: {
        setProperty(k, v) {
          this[k] = v;
        },
      },
      children,
      childNodes: children,
      parentNode: null,
      parentElement: null,
      get firstChild() {
        return children[0] || null;
      },
      get lastChild() {
        return children[children.length - 1] || null;
      },
      appendChild(child) {
        if (child.parentNode && child.parentNode !== el && Array.isArray(child.parentNode.children)) {
          const i = child.parentNode.children.indexOf(child);
          if (i >= 0) child.parentNode.children.splice(i, 1);
        }
        child.parentNode = el;
        child.parentElement = el;
        children.push(child);
        return child;
      },
      removeChild(child) {
        const i = children.indexOf(child);
        if (i >= 0) children.splice(i, 1);
        child.parentNode = null;
        child.parentElement = null;
        return child;
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener() {},
      dispatchEvent(evt) {
        const list = listeners.get(evt.type) || [];
        for (const fn of list) fn(evt);
      },
      attachShadow() {
        const sr = createMockEl('shadow-root');
        el.shadowRoot = sr;
        return sr;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (
              (sel === 'button' && c.tagName === 'BUTTON') ||
              (sel === '.pp-group-title' && String(c.className).includes('pp-group-title')) ||
              (sel === '[data-setting="peak-slot-day"]' && c.getAttribute('data-setting') === 'peak-slot-day')
            ) {
              out.push(c);
            }
            walk(c);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) {
        const walk = (n) => {
          for (const c of n.children || []) {
            if (sel === '.pp-desc' && String(c.className).includes('pp-desc')) return c;
            const hit = walk(c);
            if (hit) return hit;
          }
          return null;
        };
        return walk(el);
      },
    };
    return el;
  }

  const container = createMockEl('div');
  const doc = {
    createElement: (tag) => createMockEl(tag),
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const ctx = {
    document: doc,
    window: null,
    globalThis: null,
    setTimeout,
    clearTimeout,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  const bundled = bundleRendererSource({ pluginRoot: PLUGIN_ROOT });
  assert.ok(bundled.source.includes('__AGY_PAW_PACE_I18N__'));

  vm.runInContext(bundleI18nSource(PLUGIN_ROOT), ctx);
  const spSrc = fs.readFileSync(path.join(PLUGIN_ROOT, 'renderer', 'settings-panel.js'), 'utf8');
  vm.runInContext(spSrc, ctx);

  const sent = [];
  const panel = ctx.__AGY_PAW_PACE_MODS__.settingsPanel.createSettingsPanel({
    container,
    sendBridge: (type, payload) => sent.push({ type, payload }),
  });

  const baseState = {
    version: '0.1.5',
    config: {
      ...DEFAULT_CONFIG,
      locale: 'zh-CN',
      peakHours: {
        enabled: true,
        quotaSharePct: 60,
        slots: [{ days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }],
      },
    },
    calibration: { pools: {} },
    overtimeState: {},
  };

  panel.sync(baseState, { theme: 'dark' });
  const secEl = container.children[0];
  const shadow = secEl.shadowRoot;

  const groupTitlesZh = shadow.querySelectorAll('.pp-group-title').map((n) => n.textContent);
  assert.ok(groupTitlesZh.includes('外观'));
  assert.ok(groupTitlesZh.includes('绝好调时间'));
  const dayBtnsZh = shadow.querySelectorAll('[data-setting="peak-slot-day"]').map((n) => n.textContent);
  assert.deepEqual(dayBtnsZh, ['天', '一', '二', '三', '四', '五', '六']);

  // 通过下拉菜单切换到 English
  const allBtns = shadow.querySelectorAll('button');
  const enOpt = allBtns.find((b) => b.getAttribute('role') === 'option' && b.getAttribute('data-val') === 'en');
  assert.ok(enOpt, '应存在 English 语言选项');
  enOpt.dispatchEvent({ type: 'click' });

  assert.ok(
    sent.some((e) => e.type === 'update_config' && e.payload && e.payload.patch && e.payload.patch.locale === 'en'),
    '切换语言应发送 locale patch'
  );

  const groupTitlesEn = shadow.querySelectorAll('.pp-group-title').map((n) => n.textContent);
  assert.ok(groupTitlesEn.includes('Appearance'));
  assert.ok(groupTitlesEn.includes('Peak Hours'));
  const dayBtnsEn = shadow.querySelectorAll('[data-setting="peak-slot-day"]').map((n) => n.textContent);
  assert.deepEqual(dayBtnsEn, ['7', '1', '2', '3', '4', '5', '6']);

  panel.teardown();
});
