/**
 * 生成 Antigravity 侧边栏（Aux Pane）中展示的独立设置页面 HTML。
 * 复用了 renderer/settings-panel.js 的 Shadow DOM 设置界面。
 */
export function renderSettingsPageHtml({
  authToken = '',
  title = 'Paw Pace 设置',
} = {}) {
  const safeTokenJson = JSON.stringify(String(authToken || '')).replace(/<\//g, '<\\/');
  const safeTitle = String(title || 'Paw Pace 设置')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    :root {
      color-scheme: light dark;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100%;
      background: #14171F;
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      overflow-x: hidden;
    }
    @media (prefers-color-scheme: light) {
      html, body {
        background: #F8FAFC;
        color: #111827;
      }
    }
    #pp-root {
      width: 100%;
      min-height: 100vh;
    }
    #pp-banner {
      display: none;
      position: sticky;
      top: 0;
      z-index: 100;
      padding: 8px 14px;
      font-size: 12px;
      text-align: center;
      background: rgba(239, 68, 68, 0.14);
      color: #FCA5A5;
      border-bottom: 1px solid rgba(239, 68, 68, 0.32);
      backdrop-filter: blur(6px);
    }
    @media (prefers-color-scheme: light) {
      #pp-banner {
        background: #FEF2F2;
        color: #B91C1C;
        border-bottom-color: #FECACA;
      }
    }
  </style>
</head>
<body>
  <div id="pp-banner" role="status" aria-live="polite"></div>
  <div id="pp-root"></div>
  <script src="/assets/settings-panel.js"></script>
  <script>
    (function () {
      'use strict';
      const AUTH_TOKEN = ${safeTokenJson};
      const rootEl = document.getElementById('pp-root');
      const bannerEl = document.getElementById('pp-banner');
      const mods = window.__AGY_PAW_PACE_MODS__ || {};
      const settingsMod = mods.settingsPanel;

      if (!settingsMod || typeof settingsMod.createSettingsPanel !== 'function') {
        bannerEl.style.display = 'block';
        bannerEl.textContent = '设置模块加载失败，请重试或重启 Paw Pace Sidecar。';
        return;
      }

      const mqLight = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null;

      function detectTheme() {
        return mqLight && mqLight.matches ? 'light' : 'dark';
      }

      let latestState = null;
      let pollTimer = null;

      function setBanner(msg) {
        if (!msg) {
          bannerEl.style.display = 'none';
          bannerEl.textContent = '';
          return;
        }
        bannerEl.style.display = 'block';
        bannerEl.textContent = String(msg);
      }

      async function sendBridge(type, payload) {
        try {
          const resp = await fetch('/api/action', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-paw-pace-token': AUTH_TOKEN,
            },
            body: JSON.stringify({ type, payload: payload || {} }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) {
            setBanner((data && data.error) || '保存设置失败，请稍后重试');
            return;
          }
          setBanner('');
          const nextState = data.result && data.result.state ? data.result.state : data.state;
          if (nextState) {
            latestState = nextState;
            panel.sync(latestState, { theme: detectTheme() });
          } else {
            await fetchState();
          }
        } catch {
          setBanner('无法连接到 Paw Pace 后台服务，正在等待重连…');
        }
      }

      const panel = settingsMod.createSettingsPanel({
        sendBridge,
        container: rootEl,
      });

      async function fetchState() {
        try {
          const resp = await fetch('/api/state', { cache: 'no-store' });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok || !data.state) {
            setBanner('获取状态失败，正在重试…');
            return;
          }
          setBanner('');
          latestState = data.state;
          panel.sync(latestState, { theme: detectTheme() });
        } catch {
          setBanner('无法连接到 Paw Pace 后台服务，正在等待重连…');
        }
      }

      if (mqLight) {
        const onThemeChange = () => {
          if (latestState) panel.sync(latestState, { theme: detectTheme() });
        };
        if (typeof mqLight.addEventListener === 'function') {
          mqLight.addEventListener('change', onThemeChange);
        } else if (typeof mqLight.addListener === 'function') {
          mqLight.addListener(onThemeChange);
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          fetchState();
        }
      });

      fetchState();
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchState();
        }
      }, 2500);

      window.addEventListener('beforeunload', () => {
        if (pollTimer) window.clearInterval(pollTimer);
        panel.teardown();
      });
    })();
  </script>
</body>
</html>
`;
}
