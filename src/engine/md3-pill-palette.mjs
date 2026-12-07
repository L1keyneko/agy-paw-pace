/**
 * MD3 风格动态状态标签配色引擎（零外部依赖，基于 OKLCH 感知均匀色空间 + MD3 Harmonize 调和）。
 * 根据当前主题主色（track）、余量色（surplus）、超额色（overspend）与深/浅色模式，
 * 为 11 种状态标签情绪自动派生高可读性的前景色（fg）与半透明胶囊背景色（bg）。
 */

export const STATUS_PILL_TONES = Object.freeze([
  'checkin',
  'strike',
  'overtime',
  'critical',
  'warn',
  'on_pace',
  'overspend',
  'surplus',
  'unlimited',
  'welcome',
  'continue',
]);

const DEFAULT_SEED_HEX = '#5E72E4';
export const DEFAULT_PACE_MARKER_HEX = '#F472B6';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function normalizeHue(deg) {
  const h = Number(deg) % 360;
  return h < 0 ? h + 360 : h;
}

/**
 * 解析 #RGB / #RRGGBB / rgb(...) / rgba(...) 为 0..255 的 { r, g, b }。
 */
export function parseCssColorToRgb(input) {
  const s = String(input || '').trim();
  if (!s) return null;

  const hex6 = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  const hex3 = /^#([0-9a-fA-F]{3})$/.exec(s);
  if (hex3) {
    const [a, b, c] = hex3[1];
    return {
      r: parseInt(a + a, 16),
      g: parseInt(b + b, 16),
      b: parseInt(c + c, 16),
    };
  }

  const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)/i.exec(s);
  if (rgbMatch) {
    return {
      r: clamp(Math.round(Number(rgbMatch[1])), 0, 255),
      g: clamp(Math.round(Number(rgbMatch[2])), 0, 255),
      b: clamp(Math.round(Number(rgbMatch[3])), 0, 255),
    };
  }

  return null;
}

function srgbToLinear(c255) {
  const c = clamp(c255 / 255, 0, 1);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(lin) {
  const c = clamp(lin, 0, 1);
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp(Math.round(v * 255), 0, 255);
}

function rgbToHex({ r, g, b }) {
  const to2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

/**
 * sRGB -> OKLCH（Björn Ottosson 标准矩阵）。
 */
export function rgbToOklch({ r, g, b }) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bv = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.hypot(a, bv);
  const H = C < 1e-6 ? 0 : normalizeHue((Math.atan2(bv, a) * 180) / Math.PI);
  return { L, C, H };
}

function oklchToLinearRgbRaw(L, C, H) {
  const rad = (normalizeHue(H) * Math.PI) / 180;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return {
    r: +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
}

function isInLinearSrgbGamut({ r, g, b }) {
  const eps = 1e-5;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
}

/**
 * OKLCH -> sRGB，自动二分收缩色度 C 以保持感知亮度 L 和色相 H 不偏移。
 */
export function oklchToRgb(L, C, H) {
  const targetL = clamp(L, 0, 1);
  const targetC = Math.max(0, C);
  const hue = normalizeHue(H);

  let raw = oklchToLinearRgbRaw(targetL, targetC, hue);
  if (!isInLinearSrgbGamut(raw)) {
    let lo = 0;
    let hi = targetC;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const test = oklchToLinearRgbRaw(targetL, mid, hue);
      if (isInLinearSrgbGamut(test)) {
        lo = mid;
        raw = test;
      } else {
        hi = mid;
      }
    }
    raw = oklchToLinearRgbRaw(targetL, lo, hue);
  }

  return {
    r: linearToSrgb(raw.r),
    g: linearToSrgb(raw.g),
    b: linearToSrgb(raw.b),
  };
}

/**
 * MD3 Harmonize：将语义色相朝当前主题主色相轻微拉近，既保留情绪辨识度又与主题浑然一体。
 */
export function harmonizeHue(designHue, seedHue, factor = 0.28, maxShiftDeg = 18) {
  const d = normalizeHue(designHue);
  const s = normalizeHue(seedHue);
  let delta = ((s - d + 540) % 360) - 180;
  const shift = clamp(delta * factor, -maxShiftDeg, maxShiftDeg);
  return normalizeHue(d + shift);
}

/**
 * 计算两个 RGB 颜色的 WCAG 2.1 对比度（1..21），供测试与可读性校验使用。
 */
export function computeContrastRatio(rgbA, rgbB) {
  const lum = ({ r, g, b }) =>
    0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  const l1 = lum(rgbA);
  const l2 = lum(rgbB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function makeTonePair(
  hue,
  baseChroma,
  isLight,
  {
    vibrant = false,
    fgLShift = 0,
    bgAlphaLight = vibrant ? 0.16 : 0.14,
    bgAlphaDark = vibrant ? 0.22 : 0.18,
  } = {}
) {
  const defaultLightL = vibrant ? 0.49 : 0.45;
  const defaultDarkL = vibrant ? 0.78 : 0.81;
  const fgL = isLight
    ? clamp(defaultLightL + fgLShift, 0.4, 0.55)
    : clamp(defaultDarkL + fgLShift, 0.71, 0.87);
  const fgC = isLight
    ? clamp(baseChroma, vibrant ? 0.14 : 0.06, vibrant ? 0.25 : 0.165)
    : clamp(baseChroma, vibrant ? 0.135 : 0.055, vibrant ? 0.23 : 0.135);
  const fgRgb = oklchToRgb(fgL, fgC, hue);

  const bgL = isLight ? (vibrant ? 0.68 : 0.58) : vibrant ? 0.72 : 0.66;
  const bgC = clamp(baseChroma * (vibrant ? 1.05 : 0.95), vibrant ? 0.12 : 0.05, vibrant ? 0.23 : 0.15);
  const bgRgb = oklchToRgb(bgL, bgC, hue);
  const alpha = isLight ? bgAlphaLight : bgAlphaDark;

  return {
    fg: rgbToHex(fgRgb),
    bg: `rgba(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}, ${alpha})`,
  };
}

function extractColorOklch(colorStr) {
  const rgb = parseCssColorToRgb(colorStr);
  return rgb ? rgbToOklch(rgb) : null;
}

/**
 * 从 RGBA 像素数组（如离屏 canvas getImageData）中按色度加权提取主色（供自定义图片配速标记使用）。
 */
export function extractDominantColorFromPixels(rgbaData, fallbackHex = DEFAULT_PACE_MARKER_HEX) {
  if (!rgbaData || typeof rgbaData.length !== 'number' || rgbaData.length < 4) {
    return fallbackHex;
  }
  const buckets = new Array(24);
  for (let i = 0; i < 24; i++) {
    buckets[i] = { weight: 0, rSum: 0, gSum: 0, bSum: 0 };
  }
  let bestGrayWeight = 0;
  let grayR = 0;
  let grayG = 0;
  let grayB = 0;

  for (let i = 0; i + 3 < rgbaData.length; i += 4) {
    const a = rgbaData[i + 3];
    if (a < 128) continue;
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const oklch = rgbToOklch({ r, g, b });
    if (oklch.L < 0.14 || oklch.L > 0.94) continue;
    const alphaW = a / 255;
    if (oklch.C < 0.04) {
      bestGrayWeight += alphaW;
      grayR += r * alphaW;
      grayG += g * alphaW;
      grayB += b * alphaW;
      continue;
    }
    const w = alphaW * (0.25 + oklch.C * 4);
    const idx = Math.floor(normalizeHue(oklch.H) / 15) % 24;
    buckets[idx].weight += w;
    buckets[idx].rSum += r * w;
    buckets[idx].gSum += g * w;
    buckets[idx].bSum += b * w;
  }

  let top = null;
  for (let i = 0; i < buckets.length; i++) {
    if (buckets[i].weight > 0 && (!top || buckets[i].weight > top.weight)) {
      top = buckets[i];
    }
  }
  if (top && top.weight > 0) {
    return rgbToHex({
      r: top.rSum / top.weight,
      g: top.gSum / top.weight,
      b: top.bSum / top.weight,
    });
  }
  if (bestGrayWeight > 0) {
    return rgbToHex({
      r: grayR / bestGrayWeight,
      g: grayG / bestGrayWeight,
      b: grayB / bestGrayWeight,
    });
  }
  return fallbackHex;
}

function makeDirectColorPair(colorStr, fallbackPair) {
  const rgb = parseCssColorToRgb(colorStr);
  if (!rgb) {
    const s = String(colorStr || '').trim();
    if (s) {
      return {
        fg: s,
        bg: `color-mix(in srgb, ${s} 16%, transparent)`,
      };
    }
    return fallbackPair;
  }
  return {
    fg: rgbToHex(rgb),
    bg: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.16)`,
  };
}

/**
 * 根据当前主题配色（track/surplus/overspend）、配速标记主色（paceMarkerColor）与宿主深浅色，
 * 按 MD3 情绪角色动态生成状态标签配色；其中 overspend 与 surplus 直接沿用对应进度条颜色。
 */
export function buildMd3PillPalette({
  seedColor = DEFAULT_SEED_HEX,
  surplusColor = null,
  overspendColor = null,
  paceMarkerColor = DEFAULT_PACE_MARKER_HEX,
  themeMode = 'dark',
} = {}) {
  const isLight = themeMode === 'light';
  const seedOklch = extractColorOklch(seedColor) || rgbToOklch(parseCssColorToRgb(DEFAULT_SEED_HEX));
  const seedHue = seedOklch.C < 0.025 ? 255 : seedOklch.H;
  const seedChroma = clamp(seedOklch.C < 0.04 ? 0.14 : seedOklch.C, 0.09, 0.2);
  const vibrantSeedChroma = clamp(Math.max(seedChroma * 1.25, 0.18), 0.16, 0.23);

  const markerOklch =
    extractColorOklch(paceMarkerColor) || rgbToOklch(parseCssColorToRgb(DEFAULT_PACE_MARKER_HEX));
  const markerHue = markerOklch.C < 0.025 ? seedHue : markerOklch.H;
  const markerChroma = clamp(
    markerOklch.C < 0.04 ? vibrantSeedChroma : Math.max(markerOklch.C * 1.15, 0.18),
    0.16,
    0.23
  );

  // 语义锚点色相（从设计基色解析，便于与 MD3 Harmonize 结合）
  const checkinBase = rgbToOklch(parseCssColorToRgb('#FF9AA2')); // 温暖樱花粉
  const strikeBase = rgbToOklch(parseCssColorToRgb('#F43F5E')); // 抗议玫红
  const overtimeBase = rgbToOklch(parseCssColorToRgb('#3949AB')); // 深夜靛蓝
  const criticalBase = rgbToOklch(parseCssColorToRgb('#E11D48')); // 告急赤红
  const warnBase = rgbToOklch(parseCssColorToRgb('#D97706')); // 过程琥珀

  const fallbackSurplus = makeTonePair(normalizeHue(seedHue + 28), seedChroma, isLight);
  const fallbackOverspend = makeTonePair(harmonizeHue(42, seedHue, 0.25, 16), 0.2, isLight, {
    vibrant: true,
    fgLShift: isLight ? -0.01 : 0.01,
  });

  return {
    // 1. 温暖互动：等待打卡…（明快樱花粉）
    checkin: makeTonePair(harmonizeHue(checkinBase.H, seedHue, 0.24, 15), 0.19, isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.02 : 0.03,
    }),
    // 2. 强烈抗议：现在是睡觉时间！（鲜亮玫红）
    strike: makeTonePair(harmonizeHue(strikeBase.H, seedHue, 0.22, 14), 0.22, isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.0 : -0.02,
    }),
    // 3. 冷静深夜：正在加班！（沉稳深夜靛蓝）
    overtime: makeTonePair(harmonizeHue(overtimeBase.H, seedHue, 0.25, 16), 0.135, isLight),
    // 3.5 危险告急：没、没有余量了 > <（高饱和鲜亮绯红）
    critical: makeTonePair(harmonizeHue(criticalBase.H, seedHue, 0.18, 12), 0.24, isLight, {
      vibrant: true,
      fgLShift: isLight ? -0.01 : -0.03,
      bgAlphaLight: 0.18,
      bgAlphaDark: 0.25,
    }),
    // 4. 过程提示：配速分析中…
    warn: makeTonePair(harmonizeHue(warnBase.H, seedHue, 0.22, 14), 0.135, isLight),
    // 4.5 平衡舒心：节奏正好！（跟随当前配速标记主色动态生成）
    on_pace: makeTonePair(markerHue, markerChroma, isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.01 : 0.02,
    }),
    // 5. 偏快提醒：消耗有些快…（直接使用当前超额态进度条颜色）
    overspend: makeDirectColorPair(overspendColor, fallbackOverspend),
    // 6. 轻松宽裕：还有余裕呢！（直接使用当前余量态进度条颜色）
    surplus: makeDirectColorPair(surplusColor, fallbackSurplus),
    // 7. 神秘奇幻：无、无限额度？（MD3 Vibrant Tertiary，主题主色 +60°）
    unlimited: makeTonePair(normalizeHue(seedHue + 60), clamp(vibrantSeedChroma * 1.02, 0.17, 0.23), isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.0 : 0.02,
    }),
    // 8. 亲切归来：你回来啦~（MD3 Vibrant Secondary，明亮暖移）
    welcome: makeTonePair(normalizeHue(seedHue + 24), clamp(vibrantSeedChroma * 0.92, 0.155, 0.21), isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.01 : 0.03,
    }),
    // 9. 轻快出发：那么继续吧！（MD3 Vibrant Primary Shift）
    continue: makeTonePair(normalizeHue(seedHue - 18), clamp(vibrantSeedChroma * 0.98, 0.165, 0.22), isLight, {
      vibrant: true,
      fgLShift: isLight ? 0.0 : 0.02,
    }),
  };
}

/**
 * 将给定颜色转换为更鲜艳的高饱和版本（用于时间跑道 20%~50% 时间动态态）。
 */
export function makeVibrantColor(cssColor, fallbackHex = '#3B82F6') {
  const rgb = parseCssColorToRgb(cssColor) || parseCssColorToRgb(fallbackHex) || { r: 59, g: 130, b: 246 };
  const base = rgbToOklch(rgb);
  const hue = base.C < 0.01 ? 255 : base.H;
  const nextC = clamp(Math.max(base.C * 1.45 + 0.06, 0.14), 0.14, 0.28);
  let nextL = base.L;
  if (nextL < 0.36) {
    nextL = clamp(base.L + 0.2, 0.42, 0.62);
  } else if (nextL > 0.86) {
    nextL = 0.74;
  }
  let outHex = rgbToHex(oklchToRgb(nextL, nextC, hue));
  if (outHex === rgbToHex(rgb)) {
    const altL = nextL > 0.65 ? clamp(nextL - 0.08, 0.3, 0.85) : clamp(nextL + 0.08, 0.35, 0.9);
    outHex = rgbToHex(oklchToRgb(altL, nextC, hue));
  }
  return outHex;
}
