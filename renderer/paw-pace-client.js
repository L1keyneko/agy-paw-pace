(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || typeof document === 'undefined') return;

  const boot = G.__AGY_PAW_PACE_BOOTSTRAP__ || {};
  const GLOBAL_KEY = '__AGY_PAW_PACE__';
  const ROOT_ID = boot.rootId || 'agy-paw-pace-root';
  const BINDING_NAME = boot.bindingName || '__agyPawPaceBridge';
  const SELECTORS = Array.isArray(boot.selectors) && boot.selectors.length > 0
    ? boot.selectors
    : [
        '[data-testid="agent-input-box"]',
        '[data-testid*="agent-input"]',
        '[data-testid*="chat-input"]',
        'form:has([contenteditable="true"])',
        '[role="textbox"][contenteditable="true"]',
      ];

  // 幂等重注：卸载旧实例
  try {
    if (G[GLOBAL_KEY] && typeof G[GLOBAL_KEY].teardown === 'function') {
      G[GLOBAL_KEY].teardown();
    }
  } catch {}

  let destroyed = false;
  let state = boot.initialState || null;
  let hostAnchorEl = null;
  let resizeObserver = null;
  let mutationObserver = null;
  let rafId = 0;
  let modelDebounceTimer = 0;
  let lastAnchorFound = null;
  let lastModelSignature = '';

  const rootEl = document.createElement('div');
  rootEl.id = ROOT_ID;
  rootEl.setAttribute('data-paw-pace-version', String(boot.version || '0.1.0'));
  rootEl.setAttribute('data-paw-pace-stage', 'm1-skeleton');
  rootEl.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:40;';

  const shadow = rootEl.attachShadow ? rootEl.attachShadow({ mode: 'open' }) : rootEl;
  const stageEl = document.createElement('div');
  stageEl.setAttribute('data-paw-pace-layer', 'overlay');
  stageEl.style.cssText = 'position:relative;width:100%;height:0;pointer-events:none;';
  shadow.appendChild(stageEl);

  function sendBridge(type, payload) {
    if (destroyed) return false;
    try {
      const fn = G[BINDING_NAME];
      if (typeof fn !== 'function') return false;
      fn(JSON.stringify({ type, payload: payload || {}, ts: Date.now() }));
      return true;
    } catch {
      return false;
    }
  }

  function findInputAnchor() {
    for (let i = 0; i < SELECTORS.length; i++) {
      try {
        const el = document.querySelector(SELECTORS[i]);
        if (el && el.getBoundingClientRect) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 40 && rect.height > 20) {
            return { el, selector: SELECTORS[i], rect };
          }
        }
      } catch {}
    }
    return null;
  }

  function syncAnchorGeometry() {
    rafId = 0;
    if (destroyed) return;
    const found = findInputAnchor();
    if (!found) {
      hostAnchorEl = null;
      rootEl.style.display = 'none';
      if (lastAnchorFound !== false) {
        lastAnchorFound = false;
        sendBridge('anchor_status', { found: false });
      }
      return;
    }

    if (hostAnchorEl !== found.el) {
      hostAnchorEl = found.el;
      if (resizeObserver) {
        try {
          resizeObserver.disconnect();
          resizeObserver.observe(hostAnchorEl);
        } catch {}
      }
    }

    rootEl.style.display = 'block';
    rootEl.style.left = `${Math.round(found.rect.left)}px`;
    rootEl.style.top = `${Math.round(found.rect.top)}px`;
    rootEl.style.width = `${Math.round(found.rect.width)}px`;

    if (lastAnchorFound !== true) {
      lastAnchorFound = true;
      sendBridge('anchor_status', {
        found: true,
        selector: found.selector,
        width: Math.round(found.rect.width),
        top: Math.round(found.rect.top),
      });
    }
  }

  function scheduleGeometrySync() {
    if (destroyed || rafId) return;
    if (typeof G.requestAnimationFrame === 'function') {
      rafId = G.requestAnimationFrame(syncAnchorGeometry);
    } else {
      rafId = setTimeout(syncAnchorGeometry, 16);
    }
  }

  function inspectActiveModelLabel() {
    if (!hostAnchorEl) return '';
    try {
      const buttons = hostAnchorEl.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < buttons.length; i++) {
        const text = String(buttons[i].textContent || '').trim();
        if (/(gemini|claude|opus|sonnet|haiku|argon|gpt|codex)/i.test(text) && text.length <= 64) {
          return text;
        }
      }
    } catch {}
    return '';
  }

  function scheduleModelCheck() {
    if (destroyed) return;
    clearTimeout(modelDebounceTimer);
    modelDebounceTimer = setTimeout(() => {
      const label = inspectActiveModelLabel();
      if (label && label !== lastModelSignature) {
        lastModelSignature = label;
        sendBridge('model_changed', { modelText: label });
      }
    }, 250);
  }

  function mount() {
    if (!document.body) return;
    const stale = document.getElementById(ROOT_ID);
    if (stale && stale.parentNode) {
      stale.parentNode.removeChild(stale);
    }
    document.body.appendChild(rootEl);

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => scheduleGeometrySync());
    }
    if (typeof MutationObserver === 'function') {
      mutationObserver = new MutationObserver(() => {
        scheduleGeometrySync();
        scheduleModelCheck();
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: false,
      });
    }

    G.addEventListener('resize', scheduleGeometrySync, { passive: true });
    G.addEventListener('scroll', scheduleGeometrySync, { passive: true, capture: true });

    syncAnchorGeometry();
    scheduleModelCheck();
    sendBridge('hello', {
      version: boot.version || '0.1.0',
      bundleHash: boot.bundleHash || '',
      anchorFound: Boolean(hostAnchorEl),
      modelText: lastModelSignature,
    });
  }

  function updateState(nextState) {
    if (destroyed) return false;
    state = nextState;
    rootEl.setAttribute('data-paw-pace-updated', String(Date.now()));
    return true;
  }

  function requestRefresh(force) {
    return sendBridge('request_refresh', { force: Boolean(force) });
  }

  function notifyTurnCompleted() {
    return sendBridge('turn_completed', {});
  }

  function getDiagnostics() {
    return {
      version: boot.version || '0.1.0',
      bundleHash: boot.bundleHash || '',
      anchorFound: Boolean(hostAnchorEl),
      modelText: lastModelSignature,
      hasState: Boolean(state),
      destroyed,
    };
  }

  function teardown() {
    if (destroyed) return;
    destroyed = true;
    clearTimeout(modelDebounceTimer);
    if (rafId) {
      try {
        if (typeof G.cancelAnimationFrame === 'function') G.cancelAnimationFrame(rafId);
        else clearTimeout(rafId);
      } catch {}
      rafId = 0;
    }
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {}
      resizeObserver = null;
    }
    if (mutationObserver) {
      try {
        mutationObserver.disconnect();
      } catch {}
      mutationObserver = null;
    }
    try {
      G.removeEventListener('resize', scheduleGeometrySync);
      G.removeEventListener('scroll', scheduleGeometrySync, true);
    } catch {}
    try {
      if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    } catch {}
    try {
      if (G[GLOBAL_KEY] && G[GLOBAL_KEY].bundleHash === (boot.bundleHash || '')) {
        delete G[GLOBAL_KEY];
      }
    } catch {}
  }

  G[GLOBAL_KEY] = {
    version: boot.version || '0.1.0',
    bundleHash: boot.bundleHash || '',
    updateState,
    requestRefresh,
    notifyTurnCompleted,
    getDiagnostics,
    teardown,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
