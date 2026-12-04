import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CDP_BRIDGE_BINDING,
  INPUT_BOX_SELECTORS,
  PLUGIN_VERSION,
  ROOT_ELEMENT_ID,
  WINDOW_GLOBAL_KEY,
} from '../shared/constants.mjs';
import { redactSecretText } from '../shared/fs-safe.mjs';
import { bundleRendererSource } from './bundle.mjs';
import * as defaultPortDiscovery from './port-discovery.mjs';
import { CdpSession, getBrowserWsUrl, listEligibleTargets, redactSensitiveUrl } from './transport.mjs';

function resolveDefaultClientScriptPath() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', 'renderer', 'paw-pace-client.js');
}

export function computeScriptHash(source) {
  return crypto.createHash('sha256').update(String(source || ''), 'utf8').digest('hex').slice(0, 12);
}

/**
 * 组装幂等注入脚本：先设定 bootstrap 上下文，再执行客户端自包含脚本。
 */
export function buildInjectionScript({
  clientSource,
  version = PLUGIN_VERSION,
  bundleHash,
  initialState = null,
} = {}) {
  const src = String(clientSource || '');
  const hash = bundleHash || computeScriptHash(src);
  const bootPayload = {
    version,
    bundleHash: hash,
    bindingName: CDP_BRIDGE_BINDING,
    rootId: ROOT_ELEMENT_ID,
    selectors: [...INPUT_BOX_SELECTORS],
    initialState,
  };
  return `(() => {\n  window.__AGY_PAW_PACE_BOOTSTRAP__ = ${JSON.stringify(bootPayload)};\n${src}\n})();`;
}

/**
 * 创建基于最小白名单 CDP 域（Page/Runtime/Target）的无损注入器。
 */
export function createCdpInjector({
  clientScriptPath = resolveDefaultClientScriptPath(),
  version = PLUGIN_VERSION,
  portDiscovery = defaultPortDiscovery,
  transport = { CdpSession, listEligibleTargets, getBrowserWsUrl },
  getInitialState = () => null,
  onBridgeMessage,
  onStatusChange,
  logger,
  scanIntervalMs = 5000,
  overridePort = null,
} = {}) {
  const attachedTargets = new Map();
  let scanTimer = null;
  let running = false;
  let scanning = false;
  let lastDiscoveredPort = null;
  let lastError = '';
  let lastBridgeAtMs = 0;

  function loadClientSource() {
    const rendererDir = path.dirname(path.resolve(clientScriptPath));
    const hasModularRenderer = fs.existsSync(path.join(rendererDir, 'pet-sprite.js'));
    if (hasModularRenderer) {
      const pluginRoot = path.resolve(rendererDir, '..');
      const bundled = bundleRendererSource({ pluginRoot, clientScriptPath });
      return {
        source: bundled.source,
        bundleHash: bundled.bundleHash,
      };
    }
    const source = fs.readFileSync(clientScriptPath, 'utf8');
    return {
      source,
      bundleHash: computeScriptHash(source),
    };
  }

  function emitStatus() {
    if (typeof onStatusChange === 'function') {
      try {
        onStatusChange(getStatus());
      } catch {}
    }
  }

  function buildRuntimeScript() {
    const { source, bundleHash } = loadClientSource();
    return {
      bundleHash,
      script: buildInjectionScript({
        clientSource: source,
        version,
        bundleHash,
        initialState: getInitialState ? getInitialState() : null,
      }),
    };
  }

  async function evaluateInjection(entry) {
    const { script, bundleHash } = buildRuntimeScript();
    entry.bundleHash = bundleHash;
    await entry.session.evaluate(script, false, 4000);
    if (entry.docScriptId) {
      await entry.session
        .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.docScriptId }, 2000)
        .catch(() => {});
      entry.docScriptId = '';
    }
    const added = await entry.session.send(
      'Page.addScriptToEvaluateOnNewDocument',
      { source: script },
      3000
    );
    entry.docScriptId = added && added.identifier ? String(added.identifier) : '';
  }

  async function attachTarget(target) {
    const targetId = String(target.id || target.targetId || target.webSocketDebuggerUrl);
    if (attachedTargets.has(targetId)) {
      return attachedTargets.get(targetId);
    }

    const session = await transport.CdpSession.connect(target.webSocketDebuggerUrl, 3000);
    const entry = {
      targetId,
      title: String(target.title || ''),
      url: redactSensitiveUrl(target.url || ''),
      session,
      mainFrameId: '',
      docScriptId: '',
      bundleHash: '',
      contexts: new Map(),
      lastError: '',
    };

    session.onClose = () => {
      attachedTargets.delete(targetId);
      emitStatus();
    };

    session.on('Runtime.executionContextCreated', (params) => {
      const ctx = params && params.context;
      if (!ctx || ctx.id === undefined) return;
      entry.contexts.set(ctx.id, {
        frameId: ctx.auxData && ctx.auxData.frameId ? String(ctx.auxData.frameId) : '',
        isDefault: Boolean(ctx.auxData && ctx.auxData.isDefault),
      });
    });

    session.on('Runtime.executionContextDestroyed', (params) => {
      if (params && params.executionContextId !== undefined) {
        entry.contexts.delete(params.executionContextId);
      }
    });

    session.on('Runtime.executionContextsCleared', () => {
      entry.contexts.clear();
    });

    session.on('Runtime.bindingCalled', (params) => {
      if (!params || params.name !== CDP_BRIDGE_BINDING) return;
      if (entry.mainFrameId) {
        const ctxId = params.executionContextId;
        if (ctxId !== undefined && ctxId !== null) {
          const ctx = entry.contexts.get(ctxId);
          if (!ctx || ctx.frameId !== entry.mainFrameId || !ctx.isDefault) {
            if (logger && typeof logger.warn === 'function') {
              logger.warn(`Ignored bridge message from non-main frame context (${ctxId})`);
            }
            return;
          }
        }
      }

      let msg;
      try {
        msg = JSON.parse(String(params.payload || '{}'));
      } catch {
        return;
      }
      lastBridgeAtMs = Date.now();
      if (typeof onBridgeMessage === 'function') {
        try {
          onBridgeMessage({
            targetId,
            type: String(msg.type || ''),
            payload: msg.payload || {},
            ts: Number(msg.ts || Date.now()),
          });
        } catch (err) {
          if (logger && typeof logger.warn === 'function') {
            logger.warn('onBridgeMessage error:', redactSecretText(err && err.message));
          }
        }
      }
    });

    session.on('Page.loadEventFired', () => {
      evaluateInjection(entry).catch((err) => {
        entry.lastError = redactSecretText(err && err.message);
      });
    });

    session.on('Page.frameNavigated', (params) => {
      const frame = params && params.frame;
      if (frame && !frame.parentId && entry.mainFrameId && frame.id === entry.mainFrameId) {
        evaluateInjection(entry).catch((err) => {
          entry.lastError = redactSecretText(err && err.message);
        });
      }
    });

    try {
      await session.send('Page.enable', {}, 3000);
      await session.send('Runtime.enable', {}, 3000);
      const tree = await session.send('Page.getFrameTree', {}, 3000).catch(() => null);
      if (tree && tree.frameTree && tree.frameTree.frame && tree.frameTree.frame.id) {
        entry.mainFrameId = String(tree.frameTree.frame.id);
      }
      await session.send('Runtime.addBinding', { name: CDP_BRIDGE_BINDING }, 3000);
      attachedTargets.set(targetId, entry);
      await evaluateInjection(entry);
      emitStatus();
      return entry;
    } catch (err) {
      attachedTargets.delete(targetId);
      session.close();
      throw err;
    }
  }

  async function scanAndAttach() {
    if (scanning) return getStatus();
    scanning = true;
    try {
      const discovered = portDiscovery.discoverActivePort({ overridePort });
      if (!discovered || !discovered.port) {
        lastDiscoveredPort = null;
        return getStatus();
      }
      lastDiscoveredPort = discovered.port;
      const targets = await transport.listEligibleTargets(discovered.port);
      const activeIds = new Set();
      for (const target of targets) {
        const id = String(target.id || target.targetId || target.webSocketDebuggerUrl);
        activeIds.add(id);
        if (!attachedTargets.has(id)) {
          try {
            await attachTarget(target);
          } catch (err) {
            lastError = redactSecretText(err && err.message);
          }
        }
      }
      for (const [id, entry] of attachedTargets.entries()) {
        if (!activeIds.has(id)) {
          entry.session.close();
          attachedTargets.delete(id);
        }
      }
      lastError = '';
      emitStatus();
      return getStatus();
    } catch (err) {
      lastError = redactSecretText(err && err.message);
      emitStatus();
      return getStatus();
    } finally {
      scanning = false;
    }
  }

  async function reinjectAll() {
    const results = [];
    for (const entry of attachedTargets.values()) {
      try {
        await evaluateInjection(entry);
        results.push({ targetId: entry.targetId, ok: true });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  async function broadcastState(statePayload) {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.updateState === 'function') { return api.updateState(${JSON.stringify(statePayload)}); } return false; })()`;
    const results = [];
    for (const entry of attachedTargets.values()) {
      try {
        const applied = await entry.session.evaluate(expr, false, 2000);
        results.push({ targetId: entry.targetId, ok: Boolean(applied) });
      } catch (err) {
        results.push({ targetId: entry.targetId, ok: false, error: redactSecretText(err && err.message) });
      }
    }
    return results;
  }

  async function teardownAll() {
    const expr = `(() => { const api = window[${JSON.stringify(WINDOW_GLOBAL_KEY)}]; if (api && typeof api.teardown === 'function') { api.teardown(); return true; } return false; })()`;
    for (const entry of [...attachedTargets.values()]) {
      try {
        if (entry.docScriptId) {
          await entry.session
            .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.docScriptId }, 1500)
            .catch(() => {});
          entry.docScriptId = '';
        }
        await entry.session.evaluate(expr, false, 1500).catch(() => {});
      } finally {
        entry.session.close();
      }
    }
    attachedTargets.clear();
    emitStatus();
  }

  function start() {
    if (running) return;
    running = true;
    scanAndAttach().catch(() => {});
    if (scanIntervalMs > 0) {
      scanTimer = setInterval(() => {
        if (running) scanAndAttach().catch(() => {});
      }, scanIntervalMs);
      if (scanTimer && typeof scanTimer.unref === 'function') scanTimer.unref();
    }
  }

  async function stop({ teardownDom = true } = {}) {
    running = false;
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    if (teardownDom) {
      await teardownAll();
    } else {
      for (const entry of attachedTargets.values()) {
        entry.session.close();
      }
      attachedTargets.clear();
    }
  }

  function getStatus() {
    return {
      running,
      cdpPort: lastDiscoveredPort,
      launchState: portDiscovery.evaluateLaunchState({
        discoveredPort: lastDiscoveredPort ? { port: lastDiscoveredPort } : null,
      }),
      attachedCount: attachedTargets.size,
      targets: [...attachedTargets.values()].map((e) => ({
        targetId: e.targetId,
        title: e.title,
        url: e.url,
        bundleHash: e.bundleHash,
      })),
      lastBridgeAtMs,
      lastError,
    };
  }

  return {
    start,
    stop,
    scanAndAttach,
    attachTarget,
    reinjectAll,
    broadcastState,
    teardownAll,
    getStatus,
  };
}
