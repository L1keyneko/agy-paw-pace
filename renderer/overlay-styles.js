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
  --pp-accent: #4F8BFF;
  --pp-opacity: 0.88;
  --pp-panel-bg: rgba(18, 22, 34, 0.82);
  --pp-panel-border: rgba(148, 163, 184, 0.24);
  --pp-text: #F1F5F9;
  --pp-muted: #94A3B8;
  --pp-track-bg: rgba(148, 163, 184, 0.16);
  --pp-cap-stripe: rgba(100, 116, 139, 0.34);
  --pp-cap-bg: rgba(51, 65, 85, 0.35);
  --pp-tick: #F8FAFC;
  --pp-bubble-bg: rgba(15, 23, 42, 0.94);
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
  --pp-panel-bg: rgba(255, 255, 255, 0.86);
  --pp-panel-border: rgba(15, 23, 42, 0.14);
  --pp-text: #0F172A;
  --pp-muted: #475569;
  --pp-track-bg: rgba(15, 23, 42, 0.10);
  --pp-cap-stripe: rgba(100, 116, 139, 0.26);
  --pp-cap-bg: rgba(148, 163, 184, 0.22);
  --pp-tick: #0F172A;
  --pp-bubble-bg: rgba(255, 255, 255, 0.96);
  --pp-bubble-border: rgba(15, 23, 42, 0.16);
  --pp-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
}

.pp-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 4px;
  padding: 7px 10px 8px;
  border-radius: 10px;
  border: 1px solid var(--pp-panel-border);
  background: var(--pp-panel-bg);
  opacity: 0;
  transform: translateY(8px) scaleY(0.92);
  transform-origin: bottom center;
  pointer-events: none;
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: var(--pp-shadow);
  transition: opacity 210ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  box-sizing: border-box;
}

.pp-stage[data-expanded="1"] .pp-panel {
  opacity: var(--pp-opacity);
  transform: translateY(0) scaleY(1);
  pointer-events: auto;
}

.pp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
  font-size: 11px;
  line-height: 1;
}

.pp-header-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pp-pool-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--pp-accent) 20%, transparent);
  border: 1px solid color-mix(in srgb, var(--pp-accent) 44%, transparent);
  color: var(--pp-text);
  font-weight: 600;
  font-size: 10.5px;
}

.pp-status-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 10px;
  color: var(--pp-muted);
  background: var(--pp-track-bg);
}

.pp-status-pill[hidden] {
  display: none;
}

.pp-status-pill[data-tone="warn"] {
  color: #F59E0B;
  background: rgba(245, 158, 11, 0.14);
}

.pp-status-pill[data-tone="overtime"] {
  color: #F43F5E;
  background: rgba(244, 63, 94, 0.14);
}

.pp-refresh-btn {
  appearance: none;
  border: 1px solid var(--pp-panel-border);
  background: var(--pp-track-bg);
  color: var(--pp-text);
  border-radius: 6px;
  height: 18px;
  padding: 0 6px;
  font-size: 10.5px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.pp-refresh-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--pp-accent) 60%, transparent);
  background: color-mix(in srgb, var(--pp-accent) 18%, transparent);
}

.pp-refresh-btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}

.pp-bars {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.pp-bar-row {
  display: grid;
  grid-template-columns: 44px 1fr 78px;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: opacity 180ms ease;
}

.pp-bar-row[data-active="0"] {
  opacity: 0.72;
}

.pp-bar-label {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--pp-muted);
  white-space: nowrap;
}

.pp-bar-row[data-active="1"] .pp-bar-label {
  color: var(--pp-text);
}

.pp-bar-meta {
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--pp-muted);
  white-space: nowrap;
}

.pp-bar-row[data-active="1"] .pp-bar-meta {
  color: var(--pp-text);
  font-weight: 600;
}

.pp-track {
  position: relative;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: var(--pp-track-bg);
  overflow: hidden;
  border: 1px solid transparent;
  box-sizing: border-box;
}

.pp-bar-row[data-active="0"] .pp-track {
  height: 6px;
}

.pp-bar-row[data-active="1"] .pp-track {
  border-color: color-mix(in srgb, var(--pp-accent) 42%, transparent);
  box-shadow: 0 0 8px color-mix(in srgb, var(--pp-accent) 22%, transparent);
}

.pp-bar-row[data-checkin-target="1"] .pp-track {
  border-color: #F59E0B;
  box-shadow: 0 0 10px rgba(245, 158, 11, 0.34);
}

.pp-seg {
  position: absolute;
  top: 0;
  bottom: 0;
  transition: left 180ms linear, width 180ms linear;
}

.pp-seg-fill {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--pp-accent) 88%, #ffffff 12%),
    var(--pp-accent)
  );
  border-radius: 999px;
}

.pp-bar-row[data-critical="1"] .pp-seg-fill {
  background: linear-gradient(90deg, #F97316, #EF4444);
}

.pp-seg-overspend {
  background-color: color-mix(in srgb, var(--pp-accent) 24%, transparent);
  background-image: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--pp-accent) 42%, transparent) 0 4px,
    transparent 4px 8px
  );
  background-size: 16px 16px;
  animation: pp-stripe-slide 1.8s linear infinite;
}

.pp-seg-surplus {
  background: color-mix(in srgb, var(--pp-accent) 30%, #34D399 24%);
  background-image:
    radial-gradient(circle, rgba(255, 255, 255, 0.88) 1px, transparent 1.5px),
    radial-gradient(circle, rgba(250, 204, 21, 0.85) 1px, transparent 1.5px);
  background-size: 14px 10px, 20px 10px;
  background-position: 0 2px, 7px 6px;
  animation: pp-star-flow 2.4s linear infinite;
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

.pp-tick-virtual {
  position: absolute;
  top: -1px;
  bottom: -1px;
  width: 2px;
  margin-left: -1px;
  background: var(--pp-tick);
  box-shadow: 0 0 6px var(--pp-tick);
  border-radius: 1px;
  pointer-events: none;
  z-index: 3;
}

.pp-checkin-zone {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 14px;
  border-radius: 999px;
  border: 1.5px dashed #F59E0B;
  background: rgba(245, 158, 11, 0.18);
  z-index: 4;
  pointer-events: none;
  animation: pp-pulse 1.2s ease-in-out infinite;
}

.pp-checkin-zone[data-side="left"] {
  left: 0;
}

.pp-checkin-zone[data-side="right"] {
  right: 0;
}

.pp-checkin-zone[data-hot="1"] {
  background: rgba(16, 185, 129, 0.34);
  border-color: #10B981;
  transform: scale(1.15);
}

.pp-pet-hit {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate(-50%, -100%);
  pointer-events: auto;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  z-index: 6;
  transition: left 180ms ease-out, top 220ms cubic-bezier(0.22, 1, 0.36, 1);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pp-pet-hit[data-dragging="1"] {
  transition: none;
  cursor: grabbing;
}

.pp-pet-hit[data-checkin="1"]:not([data-dragging="1"]) {
  cursor: grab;
}

.pp-pet-hit[data-shake="1"] {
  animation: pp-shake 220ms ease-in-out;
}

.pp-pet-canvas {
  display: block;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.28));
}

.pp-bubble {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translate(-50%, 6px) scale(0.95);
  min-width: 96px;
  max-width: 260px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--pp-bubble-border);
  background: var(--pp-bubble-bg);
  color: var(--pp-text);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  box-shadow: var(--pp-shadow);
  opacity: 0;
  pointer-events: none;
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  z-index: 8;
}

.pp-bubble[data-open="1"] {
  opacity: 1;
  transform: translate(-50%, 0) scale(1);
  pointer-events: auto;
}

.pp-bubble[data-tone="strike"] {
  border-color: rgba(244, 63, 94, 0.56);
}

.pp-bubble[data-tone="overtime"] {
  border-color: rgba(249, 115, 22, 0.58);
}

.pp-bubble[data-tone="critical"] {
  border-color: rgba(239, 68, 68, 0.62);
}

.pp-bubble[data-tone="checkin"] {
  border-color: rgba(245, 158, 11, 0.65);
}

.pp-bubble::after {
  content: "";
  position: absolute;
  left: var(--pp-arrow-left, 50%);
  top: 100%;
  transform: translateX(-50%);
  border-width: 5px 5px 0 5px;
  border-style: solid;
  border-color: var(--pp-bubble-bg) transparent transparent transparent;
}

@keyframes pp-stripe-slide {
  0% { background-position: 0 0; }
  100% { background-position: 16px 0; }
}

@keyframes pp-star-flow {
  0% { background-position: 0 2px, 7px 6px; }
  100% { background-position: 28px 2px, 47px 6px; }
}

@keyframes pp-pulse {
  0%, 100% { opacity: 0.72; }
  50% { opacity: 1; }
}

@keyframes pp-shake {
  0%, 100% { transform: translate(-50%, -100%); }
  25% { transform: translate(calc(-50% - 3px), -100%); }
  75% { transform: translate(calc(-50% + 3px), -100%); }
}

.pp-stage[data-paused="1"] *,
.pp-stage[data-paused="1"] *::before,
.pp-stage[data-paused="1"] *::after {
  animation-play-state: paused !important;
}

@media (prefers-reduced-motion: reduce) {
  .pp-panel,
  .pp-seg,
  .pp-pet-hit,
  .pp-bubble {
    transition: none !important;
    animation: none !important;
  }
}
`;
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.overlayStyles = {
    getOverlayCss,
  };
})(typeof window !== 'undefined' ? window : globalThis);
