(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  function getOverlayCss() {
    return `
:host {
  all: initial;
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.pp-stage {
  --pp-accent: #3B82F6;
  --pp-surplus-color: color-mix(in srgb, #3B82F6 74%, #FFFFFF);
  --pp-overspend-color: #D3D3D3;
  --pp-overspend-bg: color-mix(in srgb, var(--pp-overspend-color) 16%, transparent);
  --pp-overspend-line: color-mix(in srgb, var(--pp-overspend-color) 86%, transparent);
  --pp-opacity: 1;
  --pp-compact-opacity: 0.75;
  --pp-bar-inset: 12px;
  --pp-anchor-height: 0px;
  --pp-time-color: var(--pp-accent);
  --pp-time-opacity: var(--pp-compact-opacity);
  --pp-text: #F1F5F9;
  --pp-text-shadow: 0 1px 3px rgba(15, 23, 42, 0.55);
  --pp-muted: #94A3B8;
  --pp-track-bg: transparent;
  --pp-track-bg-compact: transparent;
  --pp-cap-stripe: rgba(100, 116, 139, 0.34);
  --pp-cap-bg: rgba(51, 65, 85, 0.35);
  --pp-pill-bg: rgba(148, 163, 184, 0.20);
  --pp-bubble-bg: #161E2E;
  --pp-bubble-ink: #E2E8F0;
  --pp-bubble-text: #F8FAFC;
  --pp-bubble-shadow-color: #29B6F6;
  --pp-bubble-border: rgba(148, 163, 184, 0.34);
  --pp-shadow: 0 8px 24px rgba(0, 0, 0, 0.32);
  position: relative;
  width: 100%;
  height: 0;
  overflow: visible;
  pointer-events: none;
  user-select: none;
  color: var(--pp-text);
}

.pp-stage[data-theme="light"] {
  --pp-overspend-bg: color-mix(in srgb, var(--pp-overspend-color) 16%, transparent);
  --pp-overspend-line: color-mix(in srgb, var(--pp-overspend-color) 86%, transparent);
  --pp-text: #0F172A;
  --pp-text-shadow: 0 1px 2px rgba(255, 255, 255, 0.72);
  --pp-muted: #475569;
  --pp-track-bg: transparent;
  --pp-track-bg-compact: transparent;
  --pp-cap-stripe: rgba(100, 116, 139, 0.26);
  --pp-cap-bg: rgba(148, 163, 184, 0.22);
  --pp-pill-bg: rgba(15, 23, 42, 0.09);
  --pp-bubble-bg: #FFFFFF;
  --pp-bubble-ink: #111827;
  --pp-bubble-text: #111827;
  --pp-bubble-shadow-color: #1DA9F2;
  --pp-bubble-border: rgba(15, 23, 42, 0.16);
  --pp-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
}

/* 无背景框悬浮层：横向始终与对话框圆角内缘对齐，保证展开/收起零横向位移 */
.pp-panel {
  position: absolute;
  left: var(--pp-bar-inset);
  right: var(--pp-bar-inset);
  bottom: 0;
  padding: 0;
  border: none;
  background: transparent;
  box-shadow: none;
  pointer-events: none;
  box-sizing: border-box;
  z-index: 3;
}

.pp-stage[data-expanded="1"] .pp-panel {
  pointer-events: auto;
}

/* 详情态顶部标题与状态行（位于进度条上方左侧，层级低于桌宠） */
.pp-detail-header {
  position: absolute;
  left: 0;
  bottom: 18px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  opacity: 0;
  transform: translateY(5px);
  pointer-events: none;
  transition: opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 4;
  white-space: nowrap;
}

.pp-stage[data-expanded="1"] .pp-detail-header {
  opacity: var(--pp-opacity);
  transform: translateY(0);
}

/* 反向余量模式：标题置于右侧，状态标签置于标题左侧 */
.pp-stage[data-direction="right_aligned"] .pp-detail-header {
  left: auto;
  right: 0;
  flex-direction: row-reverse;
}

.pp-title-viewport {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 16px;
  overflow: visible;
}

.pp-title-item {
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: var(--pp-text);
  text-shadow: var(--pp-text-shadow);
  white-space: nowrap;
}

.pp-title-item.pp-title-exit {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
}

.pp-stage[data-direction="right_aligned"] .pp-title-item.pp-title-exit {
  left: auto;
  right: 0;
}

/* Magic UI Dia Text Reveal 先扫光消失、再扫光进入 */
.pp-title-item.pp-dia-enter {
  background-image: linear-gradient(
    90deg,
    var(--pp-text) 0%,
    var(--pp-text) 34%,
    var(--pp-accent) 42%,
    var(--pp-surplus-color) 50%,
    var(--pp-overspend-color) 58%,
    var(--pp-time-color) 66%,
    transparent 76%,
    transparent 100%
  );
  background-size: 320% 100%;
  background-position: 100% 0%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  text-shadow: none;
  will-change: background-position;
  animation: pp-dia-reveal-in 500ms cubic-bezier(0.22, 1, 0.36, 1) 220ms both;
}

.pp-title-item.pp-dia-exit {
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    transparent 34%,
    var(--pp-time-color) 42%,
    var(--pp-overspend-color) 48%,
    var(--pp-surplus-color) 54%,
    var(--pp-accent) 60%,
    var(--pp-text) 68%,
    var(--pp-text) 100%
  );
  background-size: 320% 100%;
  background-position: 100% 0%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  text-shadow: none;
  will-change: background-position, opacity;
  animation: pp-dia-reveal-out 250ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
}

/* Magic UI Text Animate 逐字符交错进入/退出（用于猫爪百分比提示） */
.pp-ta-char {
  display: inline-block;
  will-change: transform, opacity, filter;
}

.pp-title-enter .pp-ta-char {
  opacity: 0;
  animation: pp-ta-char-in 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: var(--pp-char-delay, 0ms);
}

.pp-title-exit .pp-ta-char {
  opacity: 1;
  animation: pp-ta-char-out 220ms cubic-bezier(0.4, 0, 0.6, 1) forwards;
  animation-delay: var(--pp-char-delay, 0ms);
}

/* 状态标签与标题统一使用 Dia Text Reveal 配色流光扫入 */
.pp-status-pill-viewport {
  position: relative;
  display: inline-flex;
  align-items: center;
  overflow: hidden;
  border-radius: 999px;
}

.pp-status-pill-viewport[hidden] {
  display: none;
}

.pp-status-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--pp-muted);
  background: var(--pp-pill-bg);
  white-space: nowrap;
  overflow: hidden;
  font-feature-settings: "palt" 1, "halt" 1;
}

.pp-status-pill.pp-dia-enter {
  -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 38%, transparent 72%, transparent 100%);
  mask-image: linear-gradient(90deg, #000 0%, #000 38%, transparent 72%, transparent 100%);
  -webkit-mask-size: 320% 100%;
  mask-size: 320% 100%;
  -webkit-mask-position: 100% 0%;
  mask-position: 100% 0%;
  animation: pp-dia-mask-in 500ms cubic-bezier(0.22, 1, 0.36, 1) var(--pp-dia-delay, 220ms) both;
}

.pp-status-pill.pp-dia-enter::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    transparent 34%,
    var(--pp-accent) 44%,
    var(--pp-surplus-color) 52%,
    var(--pp-overspend-color) 60%,
    var(--pp-time-color) 68%,
    transparent 78%,
    transparent 100%
  );
  background-size: 320% 100%;
  background-position: 100% 0%;
  opacity: 0.78;
  animation: pp-dia-sheen-in 500ms cubic-bezier(0.22, 1, 0.36, 1) var(--pp-dia-delay, 220ms) both;
}

.pp-status-pill.pp-status-pill-exit {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, transparent 34%, #000 66%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 0%, transparent 34%, #000 66%, #000 100%);
  -webkit-mask-size: 320% 100%;
  mask-size: 320% 100%;
  -webkit-mask-position: 100% 0%;
  mask-position: 100% 0%;
  animation: pp-dia-mask-out 250ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
}

.pp-status-pill.pp-status-pill-exit::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  background-image: linear-gradient(
    90deg,
    transparent 0%,
    transparent 34%,
    var(--pp-time-color) 42%,
    var(--pp-overspend-color) 48%,
    var(--pp-surplus-color) 54%,
    var(--pp-accent) 60%,
    transparent 70%,
    transparent 100%
  );
  background-size: 320% 100%;
  background-position: 100% 0%;
  opacity: 0.78;
  animation: pp-dia-sheen-in 250ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
}

.pp-status-pill[data-cjk-punct-end="1"] {
  padding-inline: 7.5px 2.5px;
}

.pp-status-pill[hidden] {
  display: none;
}

.pp-status-pill[data-tone="checkin"] {
  color: var(--pp-pill-checkin-fg, #FF9AA2);
  background: var(--pp-pill-checkin-bg, rgba(255, 154, 162, 0.16));
}

.pp-status-pill[data-tone="warn"] {
  color: var(--pp-pill-warn-fg, #D97706);
  background: var(--pp-pill-warn-bg, rgba(245, 158, 11, 0.16));
}

.pp-status-pill[data-tone="strike"] {
  color: var(--pp-pill-strike-fg, #F43F5E);
  background: var(--pp-pill-strike-bg, rgba(244, 63, 94, 0.16));
}

.pp-status-pill[data-tone="overtime"] {
  color: var(--pp-pill-overtime-fg, #3949AB);
  background: var(--pp-pill-overtime-bg, rgba(57, 73, 171, 0.16));
}

.pp-status-pill[data-tone="critical"] {
  color: var(--pp-pill-critical-fg, #E11D48);
  background: var(--pp-pill-critical-bg, rgba(225, 29, 72, 0.18));
}

.pp-status-pill[data-tone="on_pace"] {
  color: var(--pp-pill-on_pace-fg, var(--pp-accent));
  background: var(--pp-pill-on_pace-bg, color-mix(in srgb, var(--pp-accent) 16%, transparent));
}

.pp-status-pill[data-tone="overspend"] {
  color: var(--pp-overspend-color);
  background: color-mix(in srgb, var(--pp-overspend-color) 16%, transparent);
}

.pp-status-pill[data-tone="surplus"] {
  color: var(--pp-surplus-color);
  background: color-mix(in srgb, var(--pp-surplus-color) 16%, transparent);
}

.pp-status-pill[data-tone="unlimited"] {
  color: var(--pp-pill-unlimited-fg, var(--pp-accent));
  background: var(--pp-pill-unlimited-bg, color-mix(in srgb, var(--pp-accent) 16%, transparent));
}

.pp-status-pill[data-tone="welcome"] {
  color: var(--pp-pill-welcome-fg, var(--pp-accent));
  background: var(--pp-pill-welcome-bg, color-mix(in srgb, var(--pp-accent) 16%, transparent));
}

.pp-status-pill[data-tone="continue"] {
  color: var(--pp-pill-continue-fg, var(--pp-accent));
  background: var(--pp-pill-continue-bg, color-mix(in srgb, var(--pp-accent) 16%, transparent));
}

/* 进度条主行：简洁态为紧贴上沿的细描边进度条，详情态抬升变粗 */
.pp-bar-row {
  position: relative;
  width: 100%;
  height: 2px;
  margin-bottom: -1px;
  opacity: var(--pp-compact-opacity);
  transition: height 220ms cubic-bezier(0.22, 1, 0.36, 1), margin-bottom 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}

.pp-stage[data-expanded="1"] .pp-bar-row {
  height: 7px;
  margin-bottom: 6px;
  opacity: 1;
}

.pp-track {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: transparent;
  overflow: visible;
  box-sizing: border-box;
  pointer-events: auto;
  cursor: pointer;
  user-select: none;
  transition: background-color 200ms ease, box-shadow 200ms ease;
}

.pp-stage[data-expanded="0"] .pp-track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: -4px;
  bottom: -4px;
}

.pp-stage[data-expanded="1"] .pp-track {
  background: transparent;
}

/* 轨道内部裁切层：用于圆角裁切填充条，简洁态在 0%~5% 端做透明度渐隐淡出 */
.pp-track-clip {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  overflow: hidden;
  pointer-events: none;
}

.pp-stage[data-expanded="0"] .pp-track-clip {
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 5%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 5%, #000 100%);
}

.pp-stage[data-expanded="0"][data-direction="right_aligned"] .pp-track-clip {
  -webkit-mask-image: linear-gradient(270deg, transparent 0%, #000 5%, #000 100%);
  mask-image: linear-gradient(270deg, transparent 0%, #000 5%, #000 100%);
}

.pp-seg {
  position: absolute;
  top: 0;
  bottom: 0;
  transition: left 260ms ease-out, width 260ms ease-out;
}

/* 额度进度条默认 Amaranth Pink (#F19CBB)，右侧圆头 */
.pp-seg-fill {
  background: var(--pp-accent);
  border-radius: 0 999px 999px 0;
}

.pp-stage[data-direction="right_aligned"] .pp-seg-fill {
  border-radius: 999px 0 0 999px;
}

.pp-stage[data-expanded="1"] .pp-seg-fill {
  border-radius: 999px;
}

.pp-bar-row[data-critical="1"] .pp-seg-fill {
  background: linear-gradient(90deg, #F97316, #EF4444);
}

/* 简洁态消耗超额区间（实际更快，位于猫爪与桌宠之间）：Sunflower (#FEDB3D) 75% 透明度小圆点虚线 */
.pp-seg-overspend {
  background-color: transparent;
  background-image: radial-gradient(
    circle,
    color-mix(in srgb, var(--pp-overspend-color) 75%, transparent) 1px,
    transparent 1.25px
  );
  background-size: 5px 100%;
  background-repeat: repeat-x;
  background-position: left center;
}

/* 详情态消耗超额区间：改造 Magic UI Line Shadow Text 为 45° 流动斜纹动效，自适应深/浅主题 */
.pp-stage[data-expanded="1"] .pp-seg-overspend {
  background-color: var(--pp-overspend-bg);
  background-image: linear-gradient(
    45deg,
    transparent 42%,
    var(--pp-overspend-line) 42%,
    var(--pp-overspend-line) 58%,
    transparent 58%
  );
  background-size: 6px 6px;
  background-repeat: repeat;
  border-radius: 0 999px 999px 0;
  animation: pp-line-shadow 2.2s linear infinite;
}

.pp-stage[data-expanded="1"][data-direction="right_aligned"] .pp-seg-overspend {
  border-radius: 999px 0 0 999px;
}

.pp-bar-row[data-critical="1"] .pp-seg-overspend {
  background-image: radial-gradient(
    circle,
    color-mix(in srgb, var(--pp-overspend-color) 75%, transparent) 1px,
    transparent 1.25px
  );
}

.pp-stage[data-expanded="1"] .pp-bar-row[data-critical="1"] .pp-seg-overspend {
  background-color: var(--pp-overspend-bg);
  background-image: linear-gradient(
    45deg,
    transparent 42%,
    var(--pp-overspend-line) 42%,
    var(--pp-overspend-line) 58%,
    transparent 58%
  );
  background-size: 6px 6px;
  background-repeat: repeat;
  animation: pp-line-shadow 2.2s linear infinite;
}

/* 配速余量区间（配速 > 实际，从配速标记到桌宠的进度为余量） Aurora 流光动效，配色自适应 */
.pp-seg-surplus {
  background-color: var(--pp-surplus-color);
  background-image: linear-gradient(
    135deg,
    var(--pp-surplus-color) 0%,
    color-mix(in srgb, var(--pp-surplus-color) 70%, #FFFFFF) 24%,
    color-mix(in srgb, var(--pp-surplus-color) 84%, #000000) 50%,
    color-mix(in srgb, var(--pp-surplus-color) 80%, #FFFFFF) 76%,
    var(--pp-surplus-color) 100%
  );
  background-size: 240% 240%;
  border-radius: 0 999px 999px 0;
  animation: pp-aurora-flow 4.5s ease-in-out infinite alternate;
}

.pp-stage[data-direction="right_aligned"] .pp-seg-surplus {
  border-radius: 999px 0 0 999px;
}

.pp-seg-cap {
  background-color: var(--pp-cap-bg);
  background-image: repeating-linear-gradient(
    45deg,
    var(--pp-cap-stripe) 0 4px,
    transparent 4px 8px
  );
  border-left: 1px dashed rgba(148, 163, 184, 0.55);
  border-right: 1px dashed rgba(148, 163, 184, 0.55);
}

/* 对话框底部时间跑道（刷新时间进度条，向下展开，无反向/桌宠/分段标记） */
.pp-time-panel {
  position: absolute;
  left: var(--pp-bar-inset);
  right: var(--pp-bar-inset);
  top: var(--pp-anchor-height);
  padding: 0;
  border: none;
  background: transparent;
  box-shadow: none;
  pointer-events: none;
  box-sizing: border-box;
  z-index: 3;
}

.pp-time-panel[hidden] {
  display: none;
}

.pp-stage[data-time-expanded="1"] .pp-time-panel {
  pointer-events: auto;
}

.pp-time-bar-row {
  position: relative;
  width: 100%;
  height: 2px;
  margin-top: -1px;
  opacity: var(--pp-time-opacity);
  transition: height 220ms cubic-bezier(0.22, 1, 0.36, 1), margin-top 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}

.pp-stage[data-time-expanded="1"] .pp-time-bar-row {
  height: 6px;
  margin-top: 2px;
  opacity: 1;
}

.pp-time-bar-row[data-alert="1"] {
  opacity: 1 !important;
}

.pp-time-track {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: transparent;
  overflow: visible;
  box-sizing: border-box;
  pointer-events: auto;
  cursor: pointer;
}

.pp-stage[data-time-expanded="0"] .pp-time-track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: -4px;
  bottom: -4px;
}

.pp-time-track-clip {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  overflow: hidden;
  pointer-events: none;
}

.pp-stage[data-time-expanded="0"] .pp-time-track-clip {
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 5%, #000 100%);
  mask-image: linear-gradient(90deg, transparent 0%, #000 5%, #000 100%);
}

.pp-time-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  background: var(--pp-time-color);
  border-radius: 0 999px 999px 0;
  transition: width 260ms ease-out, background-color 220ms ease;
}

.pp-stage[data-time-expanded="1"] .pp-time-fill {
  border-radius: 999px;
}

.pp-time-bar-row[data-alert="1"] .pp-time-fill {
  background: linear-gradient(90deg, #F97316, #EF4444);
}

/* 重置满额提醒（改造自 Magic UI Sparkles Text）：进度条周围闪烁双色四角星与柔和微光 */
.pp-bar-row[data-reset-ready="1"] {
  opacity: max(var(--pp-compact-opacity), 0.92);
}

.pp-time-bar-row[data-reset-ready="1"] {
  opacity: max(var(--pp-time-opacity), 0.92);
}

.pp-bar-row[data-reset-ready="1"] .pp-seg-fill {
  box-shadow: 0 0 8px color-mix(in srgb, var(--pp-surplus-color) 46%, transparent);
}

.pp-time-bar-row[data-reset-ready="1"] .pp-time-fill {
  box-shadow: 0 0 8px color-mix(in srgb, var(--pp-time-color) 50%, transparent);
}

.pp-bar-sparkles {
  position: absolute;
  left: 0;
  right: 0;
  top: -8px;
  bottom: -8px;
  pointer-events: none;
  overflow: visible;
  opacity: 0;
  visibility: hidden;
  transition: opacity 220ms ease, visibility 220ms ease;
  z-index: 3;
}

.pp-bar-row[data-reset-ready="1"] .pp-bar-sparkles,
.pp-time-bar-row[data-reset-ready="1"] .pp-bar-sparkles {
  opacity: 1;
  visibility: visible;
}

.pp-sparkle-star {
  position: absolute;
  left: var(--pp-sp-x, 50%);
  top: var(--pp-sp-y, 50%);
  width: var(--pp-sp-size, 9px);
  height: var(--pp-sp-size, 9px);
  transform: translate(-50%, -50%) scale(0) rotate(75deg);
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
  filter: brightness(1.35) saturate(1.15) drop-shadow(0 0 4px color-mix(in srgb, currentColor 72%, #FFFFFF));
  animation: pp-magic-sparkle var(--pp-sp-dur, 1.15s) ease-in-out var(--pp-sp-delay, 0s) infinite;
}

.pp-sparkle-star[data-tone="c1"] {
  color: var(--pp-sparkle-c1, var(--pp-accent, #5E72E4));
}

.pp-sparkle-star[data-tone="c2"] {
  color: var(--pp-sparkle-c2, var(--pp-surplus-color, #FF629F));
}

.pp-sparkle-star[data-tone="c3"] {
  color: var(--pp-sparkle-c3, var(--pp-overspend-color, #FEDB3D));
}

.pp-sparkle-star[data-tone="c4"] {
  color: var(--pp-sparkle-c4, var(--pp-time-color, #C7C2E9));
}

.pp-bar-row[data-reset-ready="0"] .pp-sparkle-star,
.pp-time-bar-row[data-reset-ready="0"] .pp-sparkle-star {
  animation-play-state: paused;
}

.pp-time-detail-header {
  position: absolute;
  left: 0;
  bottom: calc(100%);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  opacity: 0;
  transform: translateY(4px);
  pointer-events: none;
  transition: opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 4;
  white-space: nowrap;
}

.pp-stage[data-time-expanded="1"] .pp-time-detail-header {
  opacity: var(--pp-opacity);
  transform: translateY(0);
  pointer-events: auto;
  cursor: pointer;
}

.pp-time-sep {
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--pp-muted);
  text-shadow: var(--pp-text-shadow);
  user-select: none;
}

.pp-time-remaining {
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  color: var(--pp-text);
  text-shadow: var(--pp-text-shadow);
  white-space: nowrap;
}

/* 像素猫爪配速标记顶层覆层：置于桌宠 (z-index: 10) 上方，横向与进度条完全对齐 */
.pp-paw-layer {
  position: absolute;
  left: var(--pp-bar-inset);
  right: var(--pp-bar-inset);
  bottom: 0;
  height: 2px;
  margin-bottom: -1px;
  pointer-events: none;
  z-index: 14;
  transition: height 220ms cubic-bezier(0.22, 1, 0.36, 1), margin-bottom 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-stage[data-expanded="1"] .pp-paw-layer {
  height: 7px;
  margin-bottom: 6px;
}

/* 像素猫爪/自定义配速进度标记：略微上移，可悬停展开与点击交互 */
.pp-tick-virtual {
  position: absolute;
  top: calc(50% - 3px);
  width: calc(var(--pp-marker-size, 12px) * 0.92);
  height: calc(var(--pp-marker-size, 12px) * 0.84);
  transform: translate(-50%, -50%);
  pointer-events: auto;
  cursor: pointer;
  user-select: none;
  z-index: 15;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: left 260ms cubic-bezier(0.22, 1, 0.36, 1), top 200ms ease, width 200ms ease, height 200ms ease;
  filter: drop-shadow(0 1px 2px rgba(15, 23, 42, 0.35));
}

.pp-tick-virtual[hidden] {
  display: none !important;
}

.pp-tick-virtual[data-marker="custom"] {
  width: var(--pp-marker-size, 12px);
  height: var(--pp-marker-size, 12px);
}

.pp-tick-virtual::before {
  content: '';
  position: absolute;
  inset: -4px;
}

.pp-tick-virtual[data-checkin="1"] {
  z-index: 18;
}

.pp-tick-virtual[data-checkin="1"]::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  transform: translate(-50%, -50%) scale(0.92);
  background: radial-gradient(
    circle,
    rgba(255, 154, 162, 0.72) 0%,
    rgba(244, 114, 182, 0.36) 46%,
    rgba(244, 114, 182, 0) 76%
  );
  box-shadow: 0 0 12px rgba(255, 154, 162, 0.65);
  pointer-events: none;
  z-index: -1;
  animation: pp-paw-checkin-halo 1.35s ease-in-out infinite;
}

.pp-tick-virtual[data-checkin="1"] .pp-paw-svg,
.pp-tick-virtual[data-checkin="1"] .pp-paw-img {
  filter: drop-shadow(0 0 4px rgba(255, 154, 162, 0.75));
}

.pp-tick-virtual[data-checkin="1"][data-checkin-hot="1"]::after {
  background: radial-gradient(
    circle,
    rgba(16, 185, 129, 0.82) 0%,
    rgba(52, 211, 153, 0.42) 48%,
    rgba(16, 185, 129, 0) 78%
  );
  box-shadow: 0 0 16px rgba(16, 185, 129, 0.82);
  transform: translate(-50%, -50%) scale(1.18);
  animation: none;
}

.pp-tick-virtual[data-checkin="1"][data-checkin-hot="1"] .pp-paw-svg {
  transform: rotate(-15deg) scale(1.18);
  filter: drop-shadow(0 0 6px rgba(16, 185, 129, 0.85));
}

.pp-tick-virtual[data-checkin="1"][data-checkin-hot="1"] .pp-paw-img {
  transform: scale(1.18);
  filter: drop-shadow(0 0 6px rgba(16, 185, 129, 0.85));
}

.pp-stage[data-expanded="1"] .pp-tick-virtual {
  top: calc(50% - 4px);
  width: calc(var(--pp-marker-size, 12px) * 1.08);
  height: var(--pp-marker-size, 12px);
}

.pp-stage[data-expanded="1"] .pp-tick-virtual[data-marker="custom"] {
  width: calc(var(--pp-marker-size, 12px) * 1.12);
  height: calc(var(--pp-marker-size, 12px) * 1.12);
}

.pp-paw-svg {
  width: 100%;
  height: 100%;
  display: block;
  shape-rendering: crispEdges;
}

.pp-paw-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-paw-svg[hidden],
.pp-paw-img[hidden] {
  display: none !important;
}

.pp-tick-virtual .pp-paw-svg {
  transform: rotate(-15deg);
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-tick-virtual:active .pp-paw-svg {
  transform: rotate(-15deg) scale(0.86);
}

.pp-tick-virtual:active .pp-paw-img {
  transform: scale(0.86);
}

/* 单击猫爪弹出的配速消耗百分比（Magic UI Text Animate） */
.pp-paw-pct-tip {
  position: absolute;
  bottom: calc(100% + var(--pp-paw-tip-lift, 14px));
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  letter-spacing: 0.01em;
  color: var(--pp-text);
  text-shadow: var(--pp-text-shadow);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  z-index: 16;
  transition: left 180ms linear, bottom 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-paw-pct-tip[data-open="1"] {
  opacity: 1;
}

.pp-paw-pct-tip.pp-paw-tip-enter .pp-ta-char {
  opacity: 0;
  animation: pp-paw-char-in 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  animation-delay: var(--pp-char-delay, 0ms);
}

.pp-paw-pct-tip.pp-paw-tip-exit .pp-ta-char {
  opacity: 1;
  animation: pp-paw-char-out 240ms cubic-bezier(0.4, 0, 0.6, 1) forwards;
  animation-delay: var(--pp-char-delay, 0ms);
}

@keyframes pp-paw-char-in {
  0% {
    opacity: 0;
    transform: translateY(6px) scale(0.9);
    filter: blur(3px);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
    filter: blur(0);
  }
}

@keyframes pp-paw-char-out {
  0% {
    opacity: 1;
    transform: translateY(0) scale(1);
    filter: blur(0);
  }
  100% {
    opacity: 0;
    transform: translateY(-5px) scale(0.92);
    filter: blur(3px);
  }
}

/* 猫爪 Confetti 彩蛋粒子层 */
.pp-confetti-layer {
  position: absolute;
  inset: 0;
  overflow: visible;
  pointer-events: none;
  z-index: 15;
}

.pp-confetti-piece {
  position: absolute;
  left: 0;
  top: 0;
  width: 11px;
  height: 10px;
  pointer-events: none;
  will-change: transform, opacity;
  transform-origin: center center;
}

/* 详情态右侧余量百分比（与进度条及对话框右对齐，空间不足时隐藏） */
.pp-bar-meta {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--pp-text);
  text-shadow: var(--pp-text-shadow);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 180ms ease;
  z-index: 4;
}

.pp-stage[data-expanded="1"] .pp-bar-meta[data-visible="1"] {
  opacity: var(--pp-opacity);
}

/* 反向余量模式：实际余量百分比置于进度条/对话框左侧 */
.pp-stage[data-direction="right_aligned"] .pp-bar-meta {
  right: auto;
  left: 0;
}

.pp-pet-hit[hidden] {
  display: none !important;
}

/* 桌宠层级始终高于标题、加班中状态与进度条 */
.pp-pet-hit {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -100%);
  pointer-events: auto;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  z-index: 10;
  transition: left 180ms ease-out, top 240ms cubic-bezier(0.34, 1.48, 0.64, 1);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pp-pet-hit[data-dragging="1"] {
  transition: none;
  cursor: grabbing;
}

.pp-pet-hit[data-jumping="1"] {
  transition: left 180ms ease-out;
}

.pp-pet-hit[data-slingshot="1"],
.pp-pet-hit[data-stretching="1"] {
  transition: none;
  cursor: grabbing;
}

.pp-pet-hit[data-jumping="1"] .pp-pet-canvas,
.pp-pet-hit[data-slingshot="1"] .pp-pet-canvas,
.pp-pet-hit[data-stretching="1"] .pp-pet-canvas {
  transition: none;
}

.pp-pet-hit[data-checkin="1"]:not([data-dragging="1"]) {
  cursor: grab;
}

.pp-pet-hit[data-shake="1"] {
  animation: pp-shake 220ms ease-in-out;
}

.pp-pet-hit[data-longpress="1"] .pp-pet-canvas {
  transform: scale(0.92, 1.06);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--pp-accent) 70%, #ffffff 30%));
}

/* 点击按压反馈：按下微微压扁，松开 Q 弹回弹 */
.pp-pet-hit[data-pressed="1"]:not([data-longpress="1"]):not([data-jumping="1"]):not([data-slingshot="1"]):not([data-stretching="1"]):not([data-dragging="1"]) .pp-pet-canvas {
  transform: scale(1.08, 0.90);
  transition: transform 75ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease;
}

.pp-pet-canvas {
  display: block;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.28));
  transform-origin: bottom center;
  transition: transform 210ms cubic-bezier(0.34, 1.56, 0.64, 1), filter 160ms ease;
}

.pp-bubble {
  --pp-bubble-shadow-active: var(--pp-bubble-shadow-color);
  position: absolute;
  left: auto;
  right: calc(50% - 30px);
  bottom: calc(100% + 9px);
  transform: translateY(6px) scale(0.94);
  transform-origin: calc(100% - 30px) 100%;
  width: max-content;
  min-width: 0px;
  max-width: 320px;
  padding: 6px 12px;
  background: transparent;
  color: var(--pp-bubble-text);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 12;
  box-sizing: border-box;
}

.pp-bubble[data-align="left"] {
  left: calc(50% - 30px);
  right: auto;
  transform-origin: 30px 100%;
}

.pp-bubble[data-open="1"] {
  opacity: 1;
  transform: translateY(0) scale(1);
  pointer-events: auto;
}

/* 像素阶梯切角主体：右下硬投影层 + 2px 像素描边层 + 内底填充层 */
.pp-bubble-shadow,
.pp-bubble-outline {
  position: absolute;
  inset: 0;
  pointer-events: none;
  clip-path: polygon(
    4px 0, calc(100% - 4px) 0,
    calc(100% - 4px) 2px, calc(100% - 2px) 2px,
    calc(100% - 2px) 4px, 100% 4px,
    100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px),
    calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px),
    calc(100% - 4px) 100%, 4px 100%,
    4px calc(100% - 2px), 2px calc(100% - 2px),
    2px calc(100% - 4px), 0 calc(100% - 4px),
    0 4px, 2px 4px,
    2px 2px, 4px 2px
  );
}

.pp-bubble-shadow {
  background: var(--pp-bubble-shadow-active);
  transform: translate(3px, 3px);
  z-index: 0;
}

.pp-bubble-outline {
  background: var(--pp-bubble-ink);
  z-index: 1;
}

.pp-bubble-fill {
  position: absolute;
  inset: 2px;
  background: var(--pp-bubble-bg);
  pointer-events: none;
  z-index: 2;
  clip-path: polygon(
    2px 0, calc(100% - 2px) 0,
    calc(100% - 2px) 2px, 100% 2px,
    100% calc(100% - 2px), calc(100% - 2px) calc(100% - 2px),
    calc(100% - 2px) 100%, 2px 100%,
    2px calc(100% - 2px), 0 calc(100% - 2px),
    0 2px, 2px 2px
  );
}

.pp-bubble-text {
  position: relative;
  z-index: 4;
  display: block;
}

.pp-bubble-quota {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pp-bubble-quota[data-quota-tone="surplus"] {
  color: var(--pp-surplus-color);
}

.pp-bubble-quota[data-quota-tone="overspend"] {
  color: var(--pp-overspend-color);
}

/* 气泡小尾巴（粗描边、偏移硬投影、尖角对准） */
.pp-bubble-tail {
  position: absolute;
  top: calc(100% - 2px);
  right: 16px;
  width: 18px;
  height: 10px;
  overflow: visible;
  pointer-events: none;
  z-index: 3;
}

.pp-bubble[data-align="left"] .pp-bubble-tail {
  right: auto;
  left: 16px;
  transform: scaleX(-1);
}

.pp-bubble-tail-shadow {
  fill: var(--pp-bubble-shadow-active);
}

.pp-bubble-tail-outline {
  fill: var(--pp-bubble-ink);
}

.pp-bubble-tail-fill {
  fill: var(--pp-bubble-bg);
}

/* 十字星星装饰 */
.pp-bubble-sparkle {
  position: absolute;
  pointer-events: none;
  z-index: 3;
  fill: var(--pp-bubble-ink);
  shape-rendering: crispEdges;
}

.pp-bubble-sparkle-tl {
  left: -11px;
  top: -7px;
  width: 9px;
  height: 9px;
}

.pp-bubble-sparkle-br {
  right: -13px;
  bottom: -11px;
  width: 22px;
  height: 14px;
}

.pp-bubble[data-align="left"] .pp-bubble-sparkle-br {
  right: auto;
  left: -13px;
  transform: scaleX(-1);
}

.pp-bubble[data-align="left"] .pp-bubble-sparkle-tl {
  left: auto;
  right: -11px;
}

@keyframes pp-dia-reveal-in {
  0% {
    background-position: 100% 0%;
  }
  100% {
    background-position: 0% 0%;
  }
}

@keyframes pp-dia-reveal-out {
  0% {
    background-position: 100% 0%;
    opacity: 1;
  }
  96% {
    opacity: 1;
  }
  100% {
    background-position: 0% 0%;
    opacity: 0;
  }
}

@keyframes pp-dia-mask-in {
  0% {
    -webkit-mask-position: 100% 0%;
    mask-position: 100% 0%;
  }
  100% {
    -webkit-mask-position: 0% 0%;
    mask-position: 0% 0%;
  }
}

@keyframes pp-dia-mask-out {
  0% {
    -webkit-mask-position: 100% 0%;
    mask-position: 100% 0%;
    opacity: 1;
  }
  96% {
    opacity: 1;
  }
  100% {
    -webkit-mask-position: 0% 0%;
    mask-position: 0% 0%;
    opacity: 0;
  }
}

@keyframes pp-dia-sheen-in {
  0% {
    background-position: 100% 0%;
    opacity: 0.85;
  }
  80% {
    opacity: 0.6;
  }
  100% {
    background-position: 0% 0%;
    opacity: 0;
  }
}

@keyframes pp-ta-char-in {
  0% {
    opacity: 0;
    filter: blur(5px);
    transform: translateX(-8px) translateY(4px) scale(0.96);
  }
  100% {
    opacity: 1;
    filter: blur(0);
    transform: translateX(0) translateY(0) scale(1);
  }
}

@keyframes pp-ta-char-out {
  0% {
    opacity: 1;
    filter: blur(0);
    transform: translateX(0) translateY(0);
  }
  100% {
    opacity: 0;
    filter: blur(4px);
    transform: translateX(10px) translateY(-2px);
  }
}

@keyframes pp-line-shadow {
  0% { background-position: 0 0; }
  100% { background-position: 24px -24px; }
}

@keyframes pp-aurora-flow {
  0% { background-position: 0% 50%; }
  25% { background-position: 50% 100%; }
  50% { background-position: 100% 50%; }
  75% { background-position: 50% 0%; }
  100% { background-position: 0% 50%; }
}

@keyframes pp-paw-checkin-halo {
  0%, 100% {
    opacity: 0.62;
    transform: translate(-50%, -50%) scale(0.86);
  }
  50% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.22);
  }
}

@keyframes pp-shake {
  0%, 100% { transform: translate(-50%, -100%); }
  25% { transform: translate(calc(-50% - 3px), -100%); }
  75% { transform: translate(calc(-50% + 3px), -100%); }
}

@keyframes pp-magic-sparkle {
  0%, 100% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0) rotate(75deg);
  }
  50% {
    opacity: 0.75;
    transform: translate(-50%, -50%) scale(1) rotate(120deg);
  }
  80% {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0) rotate(150deg);
  }
}

.pp-stage[data-paused="1"] *,
.pp-stage[data-paused="1"] *::before,
.pp-stage[data-paused="1"] *::after {
  animation-play-state: paused !important;
}

@media (prefers-reduced-motion: reduce) {
  .pp-panel,
  .pp-detail-header,
  .pp-bar-row,
  .pp-track,
  .pp-seg,
  .pp-time-panel,
  .pp-time-bar-row,
  .pp-time-fill,
  .pp-time-detail-header,
  .pp-tick-virtual,
  .pp-tick-virtual::after,
  .pp-bar-meta,
  .pp-pet-hit,
  .pp-pet-canvas,
  .pp-title-item,
  .pp-dia-enter,
  .pp-dia-exit,
  .pp-status-pill,
  .pp-status-pill.pp-dia-enter::after,
  .pp-status-pill.pp-status-pill-exit,
  .pp-status-pill.pp-status-pill-exit::after,
  .pp-ta-char,
  .pp-bubble,
  .pp-bar-sparkles,
  .pp-sparkle-star {
    transition: none !important;
    animation: none !important;
  }

  .pp-bar-row[data-reset-ready="1"] .pp-sparkle-star,
  .pp-time-bar-row[data-reset-ready="1"] .pp-sparkle-star {
    opacity: 0.75;
    transform: translate(-50%, -50%) scale(0.82) rotate(120deg);
  }
}
`;
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.overlayStyles = {
    getOverlayCss,
  };
})(typeof window !== 'undefined' ? window : globalThis);
