import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_PACE_MARKER_HEX,
  STATUS_PILL_TONES,
  buildMd3PillPalette,
  computeContrastRatio,
  extractDominantColorFromPixels,
  harmonizeHue,
  parseCssColorToRgb,
} from '../src/engine/md3-pill-palette.mjs';
import { COLOR_SCHEMES } from '../src/shared/constants.mjs';

const DIRECT_BAR_TONES = new Set(['overspend', 'surplus']);

test('buildMd3PillPalette generates valid high-contrast MD3 pill colors and preserves direct bar colors for overspend/surplus', () => {
  const lightSurface = { r: 255, g: 255, b: 255 };
  const darkSurface = { r: 30, g: 30, b: 30 };

  for (const scheme of Object.values(COLOR_SCHEMES)) {
    for (const themeMode of ['light', 'dark']) {
      const palette = buildMd3PillPalette({
        seedColor: scheme.track || '#4F8BFF',
        surplusColor: scheme.surplus || 'color-mix(in srgb, #4F8BFF 74%, #FFFFFF)',
        overspendColor: scheme.overspend,
        paceMarkerColor: DEFAULT_PACE_MARKER_HEX,
        themeMode,
      });

      const surface = themeMode === 'light' ? lightSurface : darkSurface;
      for (const tone of STATUS_PILL_TONES) {
        const pair = palette[tone];
        assert.ok(pair, `${scheme.id}/${themeMode} 缺少 tone=${tone}`);

        if (DIRECT_BAR_TONES.has(tone)) {
          if (tone === 'overspend' && scheme.overspend) {
            assert.equal(pair.fg, scheme.overspend.toUpperCase());
          }
          if (tone === 'surplus' && scheme.surplus) {
            assert.equal(pair.fg, scheme.surplus.toUpperCase());
          }
          continue;
        }

        assert.match(pair.fg, /^#[0-9A-F]{6}$/, `${scheme.id}/${themeMode}/${tone} fg 应为 6 位 Hex`);
        assert.match(pair.bg, /^rgba\(\d+, \d+, \d+, 0\.\d+\)$/, `${scheme.id}/${themeMode}/${tone} bg 应为 rgba`);

        const fgRgb = parseCssColorToRgb(pair.fg);
        const ratio = computeContrastRatio(fgRgb, surface);
        const minRatio = themeMode === 'light' ? 4.5 : 5.0;
        assert.ok(
          ratio >= minRatio,
          `${scheme.id}/${themeMode}/${tone} (${pair.fg}) 对比度 ${ratio.toFixed(2)} 低于 ${minRatio}`
        );
      }
    }
  }
});

test('on_pace adapts to paceMarkerColor and extractDominantColorFromPixels finds dominant marker color', () => {
  const pinkMarker = buildMd3PillPalette({
    seedColor: '#5E72E4',
    paceMarkerColor: '#F472B6',
    themeMode: 'dark',
  });
  const cyanMarker = buildMd3PillPalette({
    seedColor: '#5E72E4',
    paceMarkerColor: '#06B6D4',
    themeMode: 'dark',
  });
  assert.notEqual(pinkMarker.on_pace.fg, cyanMarker.on_pace.fg);

  // 2 个透明像素 + 2 个青色像素 -> 应提取出青色
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 0,
    255, 255, 255, 0,
    6, 182, 212, 255,
    6, 182, 212, 255,
  ]);
  assert.equal(extractDominantColorFromPixels(pixels), '#06B6D4');
});

test('MD3 harmonize subtly adapts semantic pill colors to theme seed without losing identity', () => {
  const neonSunsetDark = buildMd3PillPalette({
    seedColor: COLOR_SCHEMES.neon_sunset.track,
    surplusColor: COLOR_SCHEMES.neon_sunset.surplus,
    overspendColor: COLOR_SCHEMES.neon_sunset.overspend,
    themeMode: 'dark',
  });
  const auroraDark = buildMd3PillPalette({
    seedColor: COLOR_SCHEMES.aurora.track,
    surplusColor: COLOR_SCHEMES.aurora.surplus,
    overspendColor: COLOR_SCHEMES.aurora.overspend,
    themeMode: 'dark',
  });

  // 不同主题下同一语义色应发生 MD3 Harmonize 微调
  assert.notEqual(neonSunsetDark.overtime.fg, auroraDark.overtime.fg);
  assert.notEqual(neonSunsetDark.checkin.fg, auroraDark.checkin.fg);
  assert.notEqual(neonSunsetDark.unlimited.fg, auroraDark.unlimited.fg);

  // harmonizeHue 双向偏移均受 maxShiftDeg 约束
  assert.equal(harmonizeHue(20, 120, 0.5, 15), 35);
  assert.equal(harmonizeHue(20, 320, 0.5, 15), 5);
});
