(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || typeof document === 'undefined') return;

  const SETTINGS_SECTION_ID = 'agy-paw-pace-settings-sec';
  const SETTINGS_NAV_GROUP_ID = 'agy-paw-pace-settings-nav-group';
  const SETTINGS_NAV_BTN_ID = 'agy-paw-pace-settings-nav';
  const SETTINGS_SIDEBAR_STYLE_ID = 'agy-paw-pace-sidebar-style';

  const SETTINGS_TITLES = [
    'Appearance',
    '外观',
    '外觀',
    '外観',
    '외관',
    'App Settings',
    '应用设置',
    'General',
    '通用',
  ];

  const BOTTOM_NAV_MARKERS = ['Give Feedback', '提供反馈', '反馈', 'Feedback'];
  const NOT_IN_PROJECT_MARKERS = ['Not in Project', '不在项目中', '非项目'];
  const CONVERSATIONS_MARKERS = ['Conversations', '对话'];
  const GROUP_TITLE_MARKERS = ['Settings', 'Projects', 'Not in Project', '设置', '项目', '不在项目中'];
  const INACTIVE_NAV_PREF = ['Appearance', '外观', 'Shortcuts', 'Notifications', 'Models', 'Environment', 'Browser'];
  const HOLD_DURATION_MS = 800;

  const CHEVRON_DOWN_SVG = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const CHECK_SVG = `<svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 7.5L5.8 10.3L11.2 4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const RESET_ICON_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.2-3.07L3 6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3.25V6.5h3.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const COLOR_SCHEME_OPTIONS = Object.freeze([
    {
      value: 'follow_theme',
      label: '跟随主题',
      labelKey: 'colorScheme.follow_theme',
      swatches: [
        'var(--pp-follow-track, #3B82F6)',
        'color-mix(in srgb, var(--pp-follow-track, #3B82F6) 74%, #FFFFFF)',
        '#D3D3D3',
        'var(--pp-follow-track, #3B82F6)',
      ],
    },
    { value: 'cat_eyes', label: '猫猫瞳色', labelKey: 'colorScheme.cat_eyes', swatches: ['#5E72E4', '#FF629F', '#FEDB3D', '#C7C2E9'] },
    { value: 'neon_sunset', label: 'Neon Sunset', labelKey: 'colorScheme.neon_sunset', swatches: ['#FF0055', '#8800FF', '#FF5500', '#FFDD00'] },
    { value: 'fire_and_ice', label: 'Fire&Ice', labelKey: 'colorScheme.fire_and_ice', swatches: ['#F0F8FF', '#00BFFF', '#FF4500', '#00BFFF'] },
    { value: 'aurora', label: 'Aurora', labelKey: 'colorScheme.aurora', swatches: ['#2B32B2', '#1488CC', '#7CFFC4', '#0B1026'] },
    { value: 'quiet_morning', label: 'Quiet Morning', labelKey: 'colorScheme.quiet_morning', swatches: ['#5A5A6E', '#A4A4BF', '#828296', '#EAEAEF'] },
  ]);

  const SPEED_OPTIONS = Object.freeze([
    { value: '0.5', label: '快速', labelKey: 'settings.speed.fast' },
    { value: '1', label: '正常', labelKey: 'settings.speed.normal' },
    { value: '1.5', label: '慢速', labelKey: 'settings.speed.slow' },
  ]);

  const DEFAULT_LOCALE_OPTIONS = Object.freeze([
    { value: 'zh-CN', label: '简体中文' },
    { value: 'en', label: 'English' },
  ]);

  const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 136" width="38" height="38" aria-hidden="true"><g shape-rendering="crispEdges"><path fill="#C7D3FF" d="M70 6h12v4h-12zM66 10h4v4h-4zM78 10h4v4h-4zM58 18h4v4h-4zM78 18h4v4h-4zM50 22h8v4h-8zM82 22h8v4h-8zM46 26h4v4h-4zM58 26h24v4h-24zM90 26h4v4h-4zM42 30h8v4h-8zM90 30h8v4h-8zM42 34h8v4h-8zM90 34h4v4h-4zM42 38h4v4h-4zM54 38h4v4h-4zM82 38h4v4h-4zM66 42h4v4h-4zM62 46h4v4h-4zM70 46h4v4h-4zM66 50h4v4h-4zM114 86h4v4h-4z"/><path fill="#95A0F8" d="M70 10h4v4h-4zM42 14h8v4h-8zM66 14h8v4h-8zM90 14h8v4h-8zM38 18h8v4h-8zM50 18h4v4h-4zM86 18h4v4h-4zM94 18h8v4h-8zM38 22h4v4h-4zM98 22h4v4h-4zM34 26h8v4h-8zM98 26h8v4h-8zM34 30h8v4h-8zM58 30h24v4h-24zM98 30h8v4h-8zM34 34h8v4h-8zM50 34h40v4h-40zM102 34h4v4h-4zM34 38h8v4h-8zM46 38h8v4h-8zM58 38h8v4h-8zM74 38h8v4h-8zM86 38h4v4h-4zM106 38h4v4h-4zM34 42h8v4h-8zM46 42h12v4h-12zM62 42h4v4h-4zM70 42h4v4h-4zM78 42h8v4h-8zM90 42h4v4h-4zM34 46h8v4h-8zM46 46h8v4h-8zM66 46h4v4h-4zM74 46h4v4h-4zM86 46h4v4h-4zM94 46h4v4h-4zM34 50h8v4h-8zM46 50h8v4h-8zM86 50h8v4h-8zM98 50h4v4h-4zM34 54h4v4h-4zM42 54h4v4h-4zM94 54h4v4h-4zM34 58h4v4h-4zM42 58h4v4h-4zM94 58h4v4h-4zM34 62h8v4h-8zM98 62h4v4h-4zM34 66h8v4h-8zM98 66h8v4h-8zM38 70h4v4h-4zM94 70h4v4h-4zM38 74h4v4h-4zM94 74h4v4h-4zM110 90h4v4h-4zM110 94h8v4h-8zM110 98h4v4h-4z"/><path fill="#F9BACB" d="M46 18h4v4h-4zM90 18h4v4h-4zM42 22h4v4h-4zM94 22h4v4h-4z"/><path fill="#EFF3FF" d="M62 18h16v4h-16zM58 22h24v4h-24zM50 26h8v4h-8zM82 26h8v4h-8zM50 30h8v4h-8zM82 30h8v4h-8zM66 38h8v4h-8z"/><path fill="#FACC15" d="M118 18h4v4h-4z"/><path fill="#7CEEFF" d="M18 22h4v4h-4zM14 26h4v4h-4zM22 26h4v4h-4zM18 30h4v4h-4zM98 34h4v4h-4zM94 38h4v4h-4zM98 46h4v4h-4z"/><path fill="#FFF7FB" d="M46 22h4v4h-4zM90 22h4v4h-4zM42 26h4v4h-4zM94 26h4v4h-4z"/><path fill="#FFFFFF" d="M18 26h4v4h-4zM98 38h4v4h-4zM54 54h4v4h-4zM82 54h4v4h-4z"/><path fill="#7379DF" d="M30 34h4v4h-4zM106 34h4v4h-4zM30 38h4v4h-4zM110 38h4v4h-4zM30 42h4v4h-4zM42 42h4v4h-4zM106 42h8v4h-8zM30 46h4v4h-4zM42 46h4v4h-4zM90 46h4v4h-4zM106 46h4v4h-4zM30 50h4v4h-4zM42 50h4v4h-4zM94 50h4v4h-4zM102 50h4v4h-4zM30 54h4v4h-4zM38 54h4v4h-4zM46 54h4v4h-4zM90 54h4v4h-4zM98 54h8v4h-8zM30 58h4v4h-4zM38 58h4v4h-4zM46 58h4v4h-4zM90 58h4v4h-4zM98 58h8v4h-8zM30 62h4v4h-4zM42 62h8v4h-8zM90 62h8v4h-8zM102 62h4v4h-4zM30 66h4v4h-4zM42 66h8v4h-8zM90 66h8v4h-8zM30 70h4v4h-4zM42 70h4v4h-4zM90 70h4v4h-4zM102 70h4v4h-4zM42 74h4v4h-4zM90 74h4v4h-4zM42 78h4v4h-4zM94 78h4v4h-4zM106 98h4v4h-4zM106 102h4v4h-4zM106 106h4v4h-4z"/><path fill="#F5C973" d="M94 34h4v4h-4zM90 38h4v4h-4zM94 42h4v4h-4zM102 42h4v4h-4z"/><path fill="#A78BFA" d="M102 38h4v4h-4zM98 42h4v4h-4z"/><path fill="#5C5294" d="M26 42h4v4h-4zM26 46h4v4h-4zM110 46h4v4h-4zM26 50h4v4h-4zM106 50h4v4h-4zM26 54h4v4h-4zM106 54h4v4h-4zM26 58h4v4h-4zM106 58h4v4h-4zM26 62h4v4h-4zM106 62h4v4h-4zM26 66h4v4h-4zM106 66h4v4h-4zM26 70h4v4h-4zM46 70h4v4h-4zM86 70h4v4h-4zM106 70h4v4h-4zM26 74h4v4h-4zM46 74h4v4h-4zM86 74h4v4h-4zM106 74h4v4h-4zM26 78h4v4h-4zM50 98h4v4h-4zM90 98h4v4h-4zM102 98h4v4h-4zM114 98h4v4h-4zM46 102h4v4h-4zM94 102h8v4h-8zM110 102h4v4h-4zM46 106h4v4h-4zM94 106h4v4h-4zM110 106h4v4h-4zM46 110h4v4h-4zM94 110h4v4h-4zM106 110h4v4h-4zM50 122h4v4h-4zM86 122h4v4h-4z"/><path fill="#F3C8BF" d="M58 42h4v4h-4zM74 42h4v4h-4zM86 42h4v4h-4zM54 46h4v4h-4zM82 46h4v4h-4zM66 70h4v4h-4zM46 90h4v4h-4zM90 90h4v4h-4zM46 94h4v4h-4zM90 94h4v4h-4zM54 114h4v4h-4zM82 114h4v4h-4z"/><path fill="#F99CB6" d="M58 46h4v4h-4zM78 46h4v4h-4zM54 66h4v4h-4zM82 66h4v4h-4z"/><path fill="#5455B0" d="M102 46h4v4h-4zM50 54h4v4h-4zM86 54h4v4h-4zM50 58h4v4h-4zM86 58h4v4h-4zM50 62h4v4h-4zM86 62h4v4h-4zM50 66h4v4h-4zM86 66h4v4h-4zM102 102h4v4h-4zM102 106h4v4h-4zM102 110h4v4h-4z"/><path fill="#322757" d="M54 50h12v4h-12zM74 50h12v4h-12zM50 126h4v4h-4zM86 126h4v4h-4z"/><path fill="#FFF0E8" d="M70 50h4v4h-4zM66 54h8v4h-8zM66 58h8v4h-8zM66 62h8v4h-8zM58 66h24v4h-24zM70 70h4v4h-4zM50 90h4v4h-4zM86 90h4v4h-4zM50 94h4v4h-4zM86 94h4v4h-4zM58 114h4v4h-4zM78 114h4v4h-4z"/><path fill="#7B25A8" d="M58 54h4v4h-4z"/><path fill="#DC4DF0" d="M62 54h4v4h-4zM58 58h8v4h-8zM62 62h4v4h-4z"/><path fill="#F5A613" d="M74 54h4v4h-4zM74 58h8v4h-8zM74 62h4v4h-4z"/><path fill="#B85D0E" d="M78 54h4v4h-4z"/><path fill="#F3F4FF" d="M54 58h4v4h-4zM82 58h4v4h-4zM54 62h4v4h-4zM82 62h4v4h-4zM54 74h4v4h-4zM82 74h4v4h-4zM50 78h8v4h-8zM82 78h8v4h-8zM50 82h8v4h-8zM82 82h8v4h-8zM58 86h4v4h-4zM78 86h4v4h-4zM58 118h4v4h-4zM78 118h4v4h-4z"/><path fill="#F7BEFC" d="M58 62h4v4h-4z"/><path fill="#FDE456" d="M78 62h4v4h-4z"/><path fill="#CA7EE6" d="M34 70h4v4h-4zM98 70h4v4h-4zM34 74h4v4h-4zM98 74h4v4h-4zM38 78h4v4h-4zM98 78h4v4h-4zM42 82h4v4h-4zM94 82h4v4h-4z"/><path fill="#3B3678" d="M50 70h4v4h-4zM62 70h4v4h-4zM74 70h4v4h-4zM50 74h4v4h-4zM58 74h4v4h-4zM78 74h4v4h-4zM66 78h8v4h-8zM66 82h4v4h-4zM46 86h4v4h-4zM90 86h4v4h-4zM58 90h8v4h-8zM74 90h8v4h-8zM66 94h4v4h-4zM66 98h4v4h-4zM82 98h4v4h-4zM62 102h4v4h-4zM78 102h4v4h-4zM54 106h4v4h-4zM66 106h4v4h-4zM78 106h4v4h-4zM54 110h4v4h-4zM66 110h4v4h-4zM78 110h4v4h-4zM54 122h4v4h-4zM82 122h4v4h-4z"/><path fill="#5851A8" d="M54 70h8v4h-8zM78 70h8v4h-8zM62 74h4v4h-4zM74 74h4v4h-4zM62 78h4v4h-4zM74 78h4v4h-4zM62 82h4v4h-4zM70 82h8v4h-8zM50 86h4v4h-4zM66 86h8v4h-8zM86 86h4v4h-4zM66 90h4v4h-4zM58 94h4v4h-4zM70 94h4v4h-4zM78 94h4v4h-4zM58 98h4v4h-4zM74 98h4v4h-4zM54 102h4v4h-4zM70 102h4v4h-4zM82 102h4v4h-4zM58 106h4v4h-4zM70 106h4v4h-4zM82 106h4v4h-4zM70 110h4v4h-4zM82 110h4v4h-4zM58 122h4v4h-4zM78 122h4v4h-4z"/><path fill="#F0AEF9" d="M30 74h4v4h-4zM102 74h4v4h-4zM30 78h8v4h-8zM102 78h8v4h-8zM34 82h8v4h-8zM98 82h8v4h-8zM38 86h4v4h-4zM98 86h4v4h-4zM114 90h4v4h-4z"/><path fill="#7E76D1" d="M66 74h8v4h-8zM70 90h4v4h-4zM62 94h4v4h-4zM74 94h4v4h-4zM62 98h4v4h-4zM78 98h4v4h-4zM58 102h4v4h-4zM74 102h4v4h-4zM86 102h4v4h-4zM74 106h4v4h-4zM86 106h4v4h-4z"/><path fill="#DBD8F5" d="M46 78h4v4h-4zM58 78h4v4h-4zM78 78h4v4h-4zM90 78h4v4h-4zM46 82h4v4h-4zM58 82h4v4h-4zM78 82h4v4h-4zM90 82h4v4h-4zM54 86h4v4h-4zM62 86h4v4h-4zM74 86h4v4h-4zM82 86h4v4h-4zM54 118h4v4h-4zM82 118h4v4h-4z"/><path fill="#8A83CC" d="M110 78h4v4h-4zM30 82h4v4h-4zM106 82h4v4h-4zM34 86h4v4h-4zM42 86h4v4h-4zM94 86h4v4h-4zM102 86h4v4h-4zM110 86h4v4h-4zM118 86h4v4h-4zM106 90h4v4h-4zM118 90h4v4h-4zM106 94h4v4h-4zM118 94h4v4h-4z"/><path fill="#2B265C" d="M54 90h4v4h-4zM82 90h4v4h-4zM54 94h4v4h-4zM82 94h4v4h-4zM54 98h4v4h-4zM70 98h4v4h-4zM86 98h4v4h-4zM50 102h4v4h-4zM66 102h4v4h-4zM90 102h4v4h-4zM50 106h4v4h-4zM62 106h4v4h-4zM90 106h4v4h-4zM98 106h4v4h-4zM50 110h4v4h-4zM62 110h4v4h-4zM86 110h4v4h-4zM98 110h4v4h-4zM54 126h8v4h-8zM78 126h8v4h-8z"/></g></svg>`;

  const SAFE_NO_I18N_ATTRS = Object.freeze([
    ['data-ag-no-i18n', ''],
    ['translate', 'no'],
    ['data-no-translate', 'true'],
    ['data-ag-localization-skip', 'true'],
    ['data-agy-no-translate', 'true'],
    ['data-antigravity-zh-skip', '1'],
  ]);

  function applyNoI18n(el) {
    if (!el || typeof el.setAttribute !== 'function') return;
    for (const [k, v] of SAFE_NO_I18N_ATTRS) {
      el.setAttribute(k, v);
    }
  }

  function findClosest(el, predicate) {
    let cur = el;
    let guard = 0;
    while (cur && guard < 24) {
      if (predicate(cur)) return cur;
      cur = cur.parentElement || cur.parentNode || null;
      guard += 1;
    }
    return null;
  }

  function queryAllSafe(node, selector) {
    if (!node || typeof node.querySelectorAll !== 'function') return [];
    try {
      return Array.from(node.querySelectorAll(selector) || []);
    } catch {
      return [];
    }
  }

  function hasClass(el, clsName) {
    if (!el || typeof el.className !== 'string') return false;
    return el.className.split(/\s+/).includes(clsName);
  }

  function containsSafe(parent, child) {
    if (!parent || !child) return false;
    if (parent === child) return true;
    if (typeof parent.contains === 'function') {
      try {
        return parent.contains(child);
      } catch {}
    }
    let cur = child.parentElement || child.parentNode || null;
    let guard = 0;
    while (cur && guard < 30) {
      if (cur === parent) return true;
      cur = cur.parentElement || cur.parentNode || null;
      guard += 1;
    }
    return false;
  }

  /**
   * 定位 Antigravity 原生 Settings 面板容器（兼容降级内联模式）。
   */
  function findSettingsPanel(doc) {
    const d = doc || document;
    if (!d) return null;

    const h2List = [
      ...queryAllSafe(d, '[role="dialog"] h2'),
      ...queryAllSafe(d, 'main h2'),
    ];

    const prismAnchor = h2List.find(
      (h2) => h2 && h2.getAttribute && h2.getAttribute('data-prism-anchor') === 'appearance'
    );
    const targetH2 =
      prismAnchor ||
      h2List.find((h2) => SETTINGS_TITLES.includes(String(h2.textContent || '').trim()));

    if (targetH2) {
      const p6 = findClosest(targetH2, (n) => hasClass(n, 'p-6'));
      if (p6) return p6;
      const grand =
        (targetH2.parentElement && targetH2.parentElement.parentElement) ||
        (targetH2.parentNode && targetH2.parentNode.parentNode) ||
        null;
      if (grand) return grand;
    }

    const fallbackSelectors = [
      '[data-testid="settings-panel"]',
      '[data-testid*="settings-content"]',
      '[role="dialog"] div.p-6',
    ];
    for (let i = 0; i < fallbackSelectors.length; i++) {
      const els = queryAllSafe(d, fallbackSelectors[i]);
      if (els.length > 0) return els[0];
    }
    return null;
  }

  /**
   * 识别 Antigravity Settings 双栏结构（左侧边栏 + 右侧内容区）；若不存在侧边栏则返回 inline 降级模式。
   */
  function findSettingsLayout(doc) {
    const d = doc || document;
    if (!d) return null;

    const scopeCandidates = [
      ...queryAllSafe(d, '[role="dialog"]'),
      ...queryAllSafe(d, '[data-testid="settings-dialog"]'),
      ...queryAllSafe(d, '[data-testid="settings-page"]'),
    ];
    if (scopeCandidates.length === 0 && d.body) {
      scopeCandidates.push(d.body);
    }

    for (const rootEl of scopeCandidates) {
      const navCandidates = queryAllSafe(rootEl, 'aside button, nav button, [role="tablist"] button, [role="tab"], aside a, nav a, button');
      const appearanceBtn =
        navCandidates.find((el) => {
          if (!el || el.id === SETTINGS_NAV_BTN_ID) return false;
          const txt = String(el.textContent || '').trim();
          return txt.length > 0 && txt.length <= 28 && INACTIVE_NAV_PREF.includes(txt);
        }) ||
        navCandidates.find((el) => {
          if (!el || el.id === SETTINGS_NAV_BTN_ID) return false;
          const txt = String(el.textContent || '').trim();
          return txt.length > 0 && txt.length <= 28 && SETTINGS_TITLES.includes(txt);
        });
      if (!appearanceBtn) continue;

      // 侧边栏根容器：优先语义标签，或向上包含 Not in Project / Projects / Give Feedback 的整个左侧栏
      let sidebarEl = findClosest(appearanceBtn, (n) => {
        if (n === rootEl || n === d.body) return false;
        const tag = String(n.tagName || '').toUpperCase();
        if (tag === 'ASIDE' || tag === 'NAV') return true;
        if (n.getAttribute && n.getAttribute('role') === 'tablist') return true;
        if (n.getAttribute && String(n.getAttribute('data-testid') || '').includes('sidebar')) return true;
        return false;
      });

      if (!sidebarEl) {
        let cur = appearanceBtn.parentElement || appearanceBtn.parentNode;
        let best = cur;
        let guard = 0;
        while (cur && cur !== rootEl && cur !== d.body && guard < 8) {
          const allText = String(cur.textContent || '');
          const hasRightHeading = queryAllSafe(cur, 'h2').some((h) =>
            SETTINGS_TITLES.includes(String(h.textContent || '').trim())
          );
          if (hasRightHeading) break;
          best = cur;
          if (
            allText.includes('Not in Project') ||
            allText.includes('Give Feedback') ||
            allText.includes('Projects')
          ) {
            break;
          }
          cur = cur.parentElement || cur.parentNode;
          guard += 1;
        }
        sidebarEl = best;
      }

      if (!sidebarEl || sidebarEl === rootEl || sidebarEl === d.body) continue;

      const sideDescendants = queryAllSafe(sidebarEl, 'button, a, div, span, p, h2, h3, label');

      // 继承原生标题分组样式
      const referenceGroupTitleEl =
        sideDescendants.find((el) => {
          if (!el || el.id === SETTINGS_NAV_BTN_ID || el.id === SETTINGS_NAV_GROUP_ID) return false;
          if (el.children && el.children.length > 0) return false;
          const tag = String(el.tagName || '').toUpperCase();
          if (tag === 'BUTTON' || tag === 'A') return false;
          const txt = String(el.textContent || '').trim();
          return GROUP_TITLE_MARKERS.includes(txt);
        }) || null;

      // 寻找 Not in Project 大类锚点，用于将 Plugins 整体放在 Not in Project 下方
      let insertAfterEl = null;
      let insertContainerEl = null;

      const notInProjectTitle = sideDescendants.find((el) => {
        if (!el || el.id === SETTINGS_NAV_BTN_ID || el.id === SETTINGS_NAV_GROUP_ID) return false;
        const txt = String(el.textContent || '').trim();
        return txt.length > 0 && txt.length <= 28 && NOT_IN_PROJECT_MARKERS.includes(txt);
      });
      const conversationsEl = sideDescendants.find((el) => {
        if (!el || el.id === SETTINGS_NAV_BTN_ID || el.id === SETTINGS_NAV_GROUP_ID) return false;
        const txt = String(el.textContent || '').trim();
        return txt.length > 0 && txt.length <= 28 && CONVERSATIONS_MARKERS.includes(txt);
      });

      const anchorSeed = notInProjectTitle || conversationsEl;
      if (anchorSeed) {
        // 向上找到包含 Not in Project 且与 Settings 分组为同级兄弟的区块容器
        let cur = anchorSeed;
        let guard = 0;
        while (cur && cur.parentNode && cur !== sidebarEl && guard < 12) {
          const parent = cur.parentNode;
          if (containsSafe(parent, appearanceBtn)) {
            // 如果 Not in Project 标题和 Conversations 是平铺在同一个 parent 中，插在 Conversations 后面
            if (
              conversationsEl &&
              conversationsEl.parentNode === parent &&
              cur === notInProjectTitle
            ) {
              insertContainerEl = parent;
              insertAfterEl = conversationsEl;
            } else {
              insertContainerEl = parent;
              insertAfterEl = cur;
            }
            break;
          }
          cur = parent;
          guard += 1;
        }
      }

      // 备选锚点：底部 Give Feedback / 账号区块上方
      let bottomAnchorEl = null;
      const feedbackEl = sideDescendants.find((el) => {
        if (!el || el.id === SETTINGS_NAV_BTN_ID || el.id === SETTINGS_NAV_GROUP_ID) return false;
        const txt = String(el.textContent || '').trim();
        return txt.length > 0 && txt.length <= 32 && BOTTOM_NAV_MARKERS.includes(txt);
      });
      if (feedbackEl) {
        let cur = feedbackEl;
        while (cur && cur.parentNode && cur.parentNode !== sidebarEl) {
          cur = cur.parentNode;
        }
        if (cur && cur.parentNode === sidebarEl && !containsSafe(cur, appearanceBtn)) {
          bottomAnchorEl = cur;
        }
      }

      const navListEl = appearanceBtn.parentElement || appearanceBtn.parentNode || sidebarEl;

      // 寻找与左侧边栏并排的右侧主内容容器
      let contentEl = null;
      const rightPanel = findSettingsPanel(d);
      if (rightPanel && !containsSafe(sidebarEl, rightPanel)) {
        let cur = rightPanel;
        let best = rightPanel;
        let guard = 0;
        while (cur && cur !== rootEl && cur !== d.body && guard < 10) {
          const parent = cur.parentElement || cur.parentNode;
          if (!parent || containsSafe(cur, sidebarEl)) break;
          best = cur;
          if (containsSafe(parent, sidebarEl)) break;
          cur = parent;
          guard += 1;
        }
        contentEl = best;
      }

      if (!contentEl) {
        const rightCandidates = queryAllSafe(rootEl, 'main, [data-testid="settings-panel"], [data-testid*="settings-content"], div.p-6');
        contentEl = rightCandidates.find(
          (el) => el && el !== sidebarEl && !containsSafe(sidebarEl, el) && !containsSafe(el, sidebarEl)
        ) || null;
      }

      if (sidebarEl && contentEl) {
        return {
          mode: 'sidebar',
          rootEl,
          sidebarEl,
          navListEl,
          insertContainerEl,
          insertAfterEl,
          bottomAnchorEl,
          appearanceBtn,
          referenceGroupTitleEl,
          contentEl,
        };
      }
    }

    const inlinePanel = findSettingsPanel(d);
    if (inlinePanel) {
      return {
        mode: 'inline',
        panelEl: inlinePanel,
      };
    }

    return null;
  }

  function ensureSidebarHelperStyle(doc) {
    const d = doc || document;
    if (!d || typeof d.createElement !== 'function') return;
    if (d.getElementById && d.getElementById(SETTINGS_SIDEBAR_STYLE_ID)) return;
    const st = d.createElement('style');
    st.id = SETTINGS_SIDEBAR_STYLE_ID;
    st.textContent = `
#${SETTINGS_NAV_GROUP_ID} {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 16px;
  padding: 0;
  font-family: inherit;
}
#${SETTINGS_NAV_GROUP_ID} .pp-nav-group-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  padding: 4px 10px 6px;
  color: rgba(107, 114, 128, 0.92);
  user-select: none;
}
#${SETTINGS_NAV_GROUP_ID}[data-theme="dark"] .pp-nav-group-title {
  color: rgba(156, 163, 175, 0.82);
}
#${SETTINGS_NAV_BTN_ID} {
  appearance: none;
  border: 0;
  background: transparent;
  width: 100%;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.4;
  color: #1F2937;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
  box-sizing: border-box;
}
#${SETTINGS_NAV_BTN_ID}:hover {
  background: rgba(15, 23, 42, 0.055);
  color: #111827;
}
#${SETTINGS_NAV_BTN_ID}[data-active="1"] {
  background: rgba(15, 23, 42, 0.085);
  color: #111827;
  font-weight: 500;
}
#${SETTINGS_NAV_GROUP_ID}[data-theme="dark"] #${SETTINGS_NAV_BTN_ID} {
  color: #D1D5DB;
}
#${SETTINGS_NAV_GROUP_ID}[data-theme="dark"] #${SETTINGS_NAV_BTN_ID}:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #F9FAFB;
}
#${SETTINGS_NAV_GROUP_ID}[data-theme="dark"] #${SETTINGS_NAV_BTN_ID}[data-active="1"] {
  background: rgba(255, 255, 255, 0.11);
  color: #FFFFFF;
  font-weight: 500;
}
[data-pp-nav-active="1"] button:not(#${SETTINGS_NAV_BTN_ID}),
[data-pp-nav-active="1"] a:not(#${SETTINGS_NAV_BTN_ID}),
[data-pp-nav-active="1"] [role="tab"]:not(#${SETTINGS_NAV_BTN_ID}) {
  background-color: transparent !important;
  box-shadow: none !important;
  font-weight: 400 !important;
}
`;
    const head = d.head || d.documentElement || d.body;
    if (head && typeof head.appendChild === 'function') {
      head.appendChild(st);
    }
  }

  function getSettingsCss() {
    return `
:host {
  all: initial;
  display: block;
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  color-scheme: light dark;
}

.pp-page {
  --pp-bg: #F8FAFC;
  --pp-card: #FFFFFF;
  --pp-border: #E5E7EB;
  --pp-divider: #F1F5F9;
  --pp-text: #111827;
  --pp-muted: #6B7280;
  --pp-input-bg: #F3F4F6;
  --pp-input-hover: #E5E7EB;
  --pp-seg-bg: #F3F4F6;
  --pp-seg-active: #FFFFFF;
  --pp-seg-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  --pp-blue: #2873D3;
  --pp-blue-soft: rgba(40, 115, 211, 0.10);
  --pp-blue-border: rgba(40, 115, 211, 0.36);
  --pp-slider-fill: #2873D3;
  --pp-slider-track: #ECEEF1;
  --pp-dropdown-bg: #FFFFFF;
  --pp-dropdown-shadow: 0 4px 12px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.06);
  --pp-dropdown-trigger-shadow: inset 0 1px 2.5px rgba(15, 23, 42, 0.09), inset 0 0.5px 1px rgba(15, 23, 42, 0.05);
  --pp-dropdown-active-bg: #F3F4F6;
  --pp-dropdown-active-border: #E5E7EB;
  --pp-toggle-off: #D1D5DB;
  --pp-danger: #EF4444;
  --pp-danger-hover: #DC2626;
  --pp-danger-border: rgba(239, 68, 68, 0.45);
  --pp-danger-soft: rgba(239, 68, 68, 0.06);
  --pp-modal-bg: #FFFFFF;
  --pp-backdrop: rgba(15, 23, 42, 0.42);
  box-sizing: border-box;
  width: 100%;
  min-height: 100%;
  background: var(--pp-bg);
  color: var(--pp-text);
  padding: 24px 28px 40px;
}

.pp-page[data-mode="inline"] {
  border-radius: 12px;
  border: 1px solid var(--pp-border);
  margin-top: 12px;
  padding: 20px 22px 26px;
  min-height: auto;
}

.pp-page[data-mode="standalone"] {
  min-height: 100vh;
  padding: 16px 16px 32px;
}

@media (max-width: 520px) {
  .pp-page[data-mode="standalone"] .pp-row,
  .pp-page[data-mode="standalone"] .pp-row-top {
    flex-wrap: wrap;
    gap: 10px 14px;
  }

  .pp-page[data-mode="standalone"] .pp-info {
    flex: 1 1 180px;
  }

  .pp-page[data-mode="standalone"] .pp-input-repo {
    width: 100%;
    max-width: 100%;
  }

  .pp-page[data-mode="standalone"] .pp-ctrl {
    max-width: 100%;
  }
}

.pp-page[data-theme="dark"] {
  --pp-bg: #14171F;
  --pp-card: #1B1F2A;
  --pp-border: rgba(255, 255, 255, 0.09);
  --pp-divider: rgba(255, 255, 255, 0.07);
  --pp-text: #F3F4F6;
  --pp-muted: #9CA3AF;
  --pp-input-bg: rgba(255, 255, 255, 0.07);
  --pp-input-hover: rgba(255, 255, 255, 0.11);
  --pp-seg-bg: rgba(255, 255, 255, 0.06);
  --pp-seg-active: rgba(255, 255, 255, 0.14);
  --pp-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  --pp-blue: #3B82F6;
  --pp-blue-soft: rgba(59, 130, 246, 0.16);
  --pp-blue-border: rgba(59, 130, 246, 0.45);
  --pp-slider-fill: #3B82F6;
  --pp-slider-track: rgba(255, 255, 255, 0.14);
  --pp-dropdown-bg: #222634;
  --pp-dropdown-shadow: 0 6px 16px rgba(0, 0, 0, 0.36), 0 1px 4px rgba(0, 0, 0, 0.22);
  --pp-dropdown-trigger-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.36), inset 0 0.5px 1px rgba(0, 0, 0, 0.20);
  --pp-dropdown-active-bg: rgba(255, 255, 255, 0.08);
  --pp-dropdown-active-border: rgba(255, 255, 255, 0.12);
  --pp-toggle-off: rgba(255, 255, 255, 0.20);
  --pp-danger: #EF4444;
  --pp-danger-hover: #DC2626;
  --pp-danger-border: rgba(248, 113, 113, 0.48);
  --pp-danger-soft: rgba(239, 68, 68, 0.10);
  --pp-modal-bg: #1E222E;
  --pp-backdrop: rgba(0, 0, 0, 0.62);
}

.pp-inner {
  max-width: 760px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* 顶部插件 Header */
.pp-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 4px;
}

.pp-hero-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.pp-logo-box {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  background: var(--pp-card);
  border: 1px solid var(--pp-border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.pp-hero-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.pp-hero-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.pp-hero-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--pp-text);
}

.pp-ver-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--pp-blue);
  background: var(--pp-blue-soft);
  border: 1px solid var(--pp-blue-border);
  font-variant-numeric: tabular-nums;
}

.pp-hero-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--pp-muted);
}

/* 分组与圆角卡片 */
.pp-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pp-group-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--pp-text);
  padding-left: 2px;
}

.pp-group-title[data-danger="1"] {
  color: var(--pp-danger);
}

.pp-card {
  background: var(--pp-card);
  border: 1px solid var(--pp-border);
  border-radius: 12px;
  overflow: visible;
}

.pp-card[data-danger="1"] {
  border-color: var(--pp-danger-border);
}

.pp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  box-sizing: border-box;
  transition: opacity 160ms ease;
}

.pp-row[data-disabled="1"] {
  opacity: 0.45;
  pointer-events: none;
}

.pp-row + .pp-row {
  border-top: 1px solid var(--pp-divider);
}

.pp-row-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  box-sizing: border-box;
}

.pp-row-col + .pp-row,
.pp-row + .pp-row-col,
.pp-row-col + .pp-row-col {
  border-top: 1px solid var(--pp-divider);
}

.pp-row[hidden],
.pp-row-col[hidden],
.pp-time-row[hidden],
.pp-peak-slots[hidden],
.pp-peak-add-btn[hidden] {
  display: none !important;
}

.pp-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.pp-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1 1 220px;
  min-width: 0;
}

.pp-row-col > .pp-info {
  flex: 0 0 auto;
}

.pp-label {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--pp-text);
}

.pp-desc {
  font-size: 12px;
  line-height: 1.5;
  color: var(--pp-muted);
}

.pp-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.pp-color-swatch {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1px solid var(--pp-border);
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.22);
  cursor: pointer;
  overflow: hidden;
  flex-shrink: 0;
  transition: transform 140ms ease, opacity 140ms ease, border-color 140ms ease;
}

.pp-color-swatch:hover:not([data-disabled="1"]) {
  border-color: var(--pp-blue);
  transform: scale(1.05);
}

.pp-color-swatch[data-disabled="1"] {
  cursor: default;
  opacity: 0.72;
}

.pp-color-native {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  border: 0;
  padding: 0;
  margin: 0;
}

.pp-color-swatch[data-disabled="1"] .pp-color-native {
  pointer-events: none;
}

/* 原生风格 Toggle 开关（修长轨道 + 精致小圆滑块） */
.pp-toggle {
  position: relative;
  appearance: none;
  border: 0;
  width: 44px;
  height: 22px;
  border-radius: 999px;
  background: var(--pp-toggle-off);
  cursor: pointer;
  padding: 0;
  transition: background-color 160ms ease;
  flex-shrink: 0;
}

.pp-toggle::after {
  content: '';
  position: absolute;
  top: 4px;
  left: 4px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #FFFFFF;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-toggle[aria-checked="true"] {
  background: var(--pp-blue);
}

.pp-toggle[aria-checked="true"]::after {
  transform: translateX(22px);
}

/* 原生风格单选分段胶囊组 */
.pp-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--pp-seg-bg);
  flex-wrap: wrap;
}

.pp-seg-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--pp-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  height: 26px;
  padding: 0 11px;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
  white-space: nowrap;
}

.pp-seg-btn:hover {
  color: var(--pp-text);
}

.pp-seg-btn[data-active="1"] {
  background: var(--pp-seg-active);
  color: var(--pp-text);
  font-weight: 600;
  box-shadow: var(--pp-seg-shadow);
}

/* 原生风格滑块（图三：圆角粗轨道左蓝右灰 + 纯蓝实心圆把手） */
.pp-slider-wrap {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}

.pp-range {
  -webkit-appearance: none;
  appearance: none;
  width: 156px;
  height: 6px;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    var(--pp-slider-fill) 0%,
    var(--pp-slider-fill) var(--pp-pct, 50%),
    var(--pp-slider-track) var(--pp-pct, 50%),
    var(--pp-slider-track) 100%
  );
  transition: filter 140ms ease;
}

.pp-range::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 999px;
  background: transparent;
}

.pp-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -4px;
  border-radius: 999px;
  background: var(--pp-slider-fill);
  border: none;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.16);
  transition: transform 140ms ease, box-shadow 140ms ease;
}

.pp-range:hover::-webkit-slider-thumb {
  transform: scale(1.08);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--pp-slider-fill) 18%, transparent);
}

.pp-range:active::-webkit-slider-thumb {
  transform: scale(1.12);
  box-shadow: 0 0 0 5px color-mix(in srgb, var(--pp-slider-fill) 24%, transparent);
}

.pp-slider-val {
  min-width: 40px;
  text-align: right;
  font-size: 13px;
  font-weight: 500;
  color: var(--pp-text);
  font-variant-numeric: tabular-nums;
}

.pp-slider-reset {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--pp-muted);
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 140ms ease, color 140ms ease, transform 140ms ease;
}

.pp-slider-reset:hover {
  background: var(--pp-input-bg);
  color: var(--pp-text);
}

.pp-slider-reset:active {
  transform: scale(0.92);
}

.pp-slider-reset svg {
  display: block;
}

/* 浅灰圆角输入框 & 原生风格自定义下拉菜单（图二） */
.pp-input {
  appearance: none;
  box-sizing: border-box;
  border: 1px solid transparent;
  background: var(--pp-input-bg);
  color: var(--pp-text);
  font-family: inherit;
  font-size: 12.5px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  outline: none;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.pp-input:hover:not(:disabled) {
  background: var(--pp-input-hover);
}

.pp-input:focus {
  border-color: var(--pp-blue);
  background: var(--pp-card);
}

.pp-input:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.pp-input-full {
  width: 100%;
}

.pp-input-repo {
  width: 240px;
}

.pp-dd {
  position: relative;
  display: inline-block;
}

.pp-dd-trigger {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 96px;
  height: 32px;
  padding: 0 10px 0 12px;
  border-radius: 8px;
  border: 1px solid var(--pp-border);
  background: var(--pp-input-bg);
  box-shadow: var(--pp-dropdown-trigger-shadow);
  color: var(--pp-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  box-sizing: border-box;
}

.pp-dd-trigger:hover {
  background: var(--pp-input-hover);
}

.pp-dd-trigger-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pp-dd-opt-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  white-space: nowrap;
}

.pp-dd-swatches {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.pp-dd-swatch {
  width: 11px;
  height: 11px;
  border-radius: 3px;
  display: inline-block;
  flex-shrink: 0;
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.28);
}

.pp-dd-caret {
  display: inline-flex;
  align-items: center;
  color: var(--pp-muted);
  transition: transform 160ms ease;
}

.pp-dd[data-open="1"] .pp-dd-caret {
  transform: rotate(180deg);
}

.pp-dd-menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  min-width: 148px;
  padding: 5px;
  border-radius: 12px;
  background: var(--pp-dropdown-bg);
  border: 1px solid var(--pp-border);
  box-shadow: var(--pp-dropdown-shadow);
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 80;
  box-sizing: border-box;
  transform-origin: top right;
  animation: pp-dd-in 130ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pp-dd-menu[hidden] {
  display: none;
}

@keyframes pp-dd-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.pp-dd-opt {
  position: relative;
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pp-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 400;
  width: 100%;
  height: 32px;
  padding: 0 10px 0 12px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
  text-align: left;
  transition: background-color 120ms ease;
  box-sizing: border-box;
}

.pp-dd-opt:hover {
  background: var(--pp-dropdown-active-bg);
}

.pp-dd-opt[data-selected="1"] {
  background: var(--pp-dropdown-active-bg);
  border-color: var(--pp-dropdown-active-border);
  font-weight: 500;
}

.pp-dd-opt[data-selected="1"]::before {
  content: '';
  position: absolute;
  left: 4px;
  top: 5px;
  bottom: 5px;
  width: 2px;
  border-radius: 999px;
  background: var(--pp-blue);
}

.pp-dd-check {
  display: inline-flex;
  align-items: center;
  color: var(--pp-text);
  opacity: 0;
}

.pp-dd-opt[data-selected="1"] .pp-dd-check {
  opacity: 1;
}

.pp-num-box {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--pp-input-bg);
  border: 1px solid transparent;
  border-radius: 8px;
  height: 32px;
  padding: 0 10px;
  box-sizing: border-box;
}

.pp-num-box:focus-within {
  border-color: var(--pp-blue);
  background: var(--pp-card);
}

.pp-num-box input {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--pp-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  width: 44px;
  outline: none;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pp-num-unit {
  font-size: 12px;
  color: var(--pp-muted);
  user-select: none;
}

/* 睡眠时间双输入框 */
.pp-time-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pp-time-inp {
  width: 120px;
  font-variant-numeric: tabular-nums;
}

.pp-time-sep {
  font-size: 13px;
  color: var(--pp-muted);
  user-select: none;
}

/* 绝好调时间设置 */
.pp-peak-slots {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.pp-peak-slot-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--pp-input-bg);
  border: 1px solid var(--pp-divider);
  box-sizing: border-box;
}

.pp-peak-days {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
}

.pp-peak-day-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pp-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  box-sizing: border-box;
}

.pp-peak-day-btn:hover {
  background: var(--pp-input-hover);
  color: var(--pp-text);
}

.pp-peak-day-btn[data-active="1"] {
  background: var(--pp-blue);
  border-color: var(--pp-blue);
  color: #FFFFFF;
  font-weight: 600;
}

.pp-peak-time-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pp-peak-slot-row .pp-time-inp {
  width: 108px;
  background: var(--pp-card);
}

.pp-peak-del-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pp-muted);
  font-family: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  box-sizing: border-box;
}

.pp-peak-del-btn:hover {
  background: var(--pp-danger-soft);
  border-color: var(--pp-danger-border);
  color: var(--pp-danger);
}

.pp-peak-add-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 34px;
  border-radius: 9px;
  border: 1px dashed var(--pp-divider);
  background: transparent;
  color: var(--pp-muted);
  font-family: inherit;
  font-size: 18px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
  box-sizing: border-box;
}

.pp-peak-add-btn:hover:not(:disabled) {
  background: var(--pp-input-bg);
  border-color: var(--pp-blue);
  color: var(--pp-blue);
}

.pp-peak-add-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* 按钮体系 */
.pp-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid transparent;
  background: var(--pp-input-bg);
  color: var(--pp-text);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  height: 32px;
  padding: 0 14px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease, transform 140ms ease;
  white-space: nowrap;
  box-sizing: border-box;
}

.pp-btn:hover:not(:disabled) {
  background: var(--pp-input-hover);
}

.pp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pp-btn-danger-outline {
  background: transparent;
  border-color: var(--pp-danger-border);
  color: var(--pp-danger);
}

.pp-btn-danger-outline:hover:not(:disabled) {
  background: var(--pp-danger-soft);
  border-color: var(--pp-danger);
}

.pp-btn-danger-solid {
  background: var(--pp-danger);
  border-color: var(--pp-danger);
  color: #FFFFFF;
}

.pp-btn-danger-solid:hover:not(:disabled) {
  background: var(--pp-danger-hover);
  border-color: var(--pp-danger-hover);
}

/* 长按防误触按钮：长按向右扫满充能 + 触发后白字闪回原色且红浪继续向右扫过不回退 */
.pp-hold-btn {
  position: relative;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
}

.pp-hold-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(239, 68, 68, 0.24), rgba(239, 68, 68, 0.46));
  transform-origin: left center;
  transform: scaleX(0);
  opacity: 0;
  transition: transform 140ms ease-out, opacity 140ms ease-out;
  pointer-events: none;
  z-index: 0;
}

.pp-hold-btn[data-holding="1"] {
  transform: scale(0.97);
  border-color: var(--pp-danger);
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.16);
}

.pp-hold-btn[data-holding="1"] .pp-hold-fill {
  transform-origin: left center;
  transform: scaleX(1);
  opacity: 1;
  transition: transform var(--pp-hold-ms, 800ms) linear, opacity 80ms ease;
}

.pp-hold-btn[data-activated="1"] {
  background: transparent;
  border-color: var(--pp-danger);
  animation: pp-hold-activate 600ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.pp-hold-btn[data-activated="1"] .pp-hold-fill {
  background: var(--pp-danger);
  transition: none;
  animation: pp-hold-sweep-out 560ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
}

@keyframes pp-hold-activate {
  0% {
    color: #FFFFFF;
    transform: scale(0.96);
    box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.50);
  }
  32% {
    color: #FFFFFF;
    transform: scale(1.04);
    box-shadow: 0 0 0 7px rgba(239, 68, 68, 0);
  }
  68% {
    color: var(--pp-danger);
    transform: scale(1);
    box-shadow: 0 0 0 9px rgba(239, 68, 68, 0);
  }
  100% {
    color: var(--pp-danger);
    transform: scale(1);
    box-shadow: 0 0 0 10px rgba(239, 68, 68, 0);
  }
}

@keyframes pp-hold-sweep-out {
  0% {
    transform-origin: right center;
    transform: scaleX(1);
    opacity: 1;
  }
  26% {
    transform-origin: right center;
    transform: scaleX(1);
    opacity: 1;
  }
  100% {
    transform-origin: right center;
    transform: scaleX(0);
    opacity: 0;
  }
}

.pp-hold-label {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pp-cal-reset-btn {
  min-width: 76px;
  height: 32px;
  align-self: flex-end;
  border-radius: 8px;
}

.pp-overtime-btn {
  min-width: 78px;
}

.pp-overtime-btn .pp-hold-label {
  padding-left: 0.28em;
}

/* 动态配速算法双列校准卡片 */
.pp-cal-grid {
  display: flex;
  align-items: stretch;
  gap: 12px;
  flex-wrap: wrap;
}

.pp-cal-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  flex: 1 1 360px;
}

.pp-cal-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--pp-bg);
  border: 1px solid var(--pp-border);
  min-width: 0;
}

.pp-cal-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.pp-cal-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--pp-text);
}

.pp-cal-sub {
  font-size: 11px;
  color: var(--pp-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pp-cal-pill {
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--pp-text);
  background: var(--pp-input-bg);
  border-radius: 7px;
  padding: 6px 9px;
  font-variant-numeric: tabular-nums;
}

.pp-cal-pill[data-empty="1"] {
  color: var(--pp-muted);
}

.pp-cal-actions {
  display: flex;
  align-items: flex-end;
  flex-shrink: 0;
}

.pp-status-hint {
  font-size: 11.5px;
  color: var(--pp-muted);
  margin-top: 2px;
}

/* 删除插件二次确认弹窗（原生删除项目风格） */
.pp-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 999999;
  background: var(--pp-backdrop);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
}

.pp-modal-backdrop[hidden] {
  display: none;
}

.pp-modal {
  width: min(420px, 100%);
  background: var(--pp-modal-bg);
  border: 1px solid var(--pp-border);
  border-radius: 14px;
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.28);
  padding: 20px 22px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
}

.pp-modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--pp-text);
}

.pp-modal-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--pp-muted);
}

.pp-modal-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.pp-stretch-editor {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.pp-stretch-stage {
  position: relative;
  width: 96px;
  height: 96px;
  flex-shrink: 0;
  border-radius: 8px;
  border: 1px solid var(--pp-border-strong);
  background-color: var(--pp-surface-2);
  background-image:
    linear-gradient(45deg, rgba(128, 128, 128, 0.12) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(128, 128, 128, 0.12) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(128, 128, 128, 0.12) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(128, 128, 128, 0.12) 75%);
  background-size: 12px 12px;
  background-position: 0 0, 0 6px, 6px -6px, -6px 0;
  overflow: visible;
  user-select: none;
  touch-action: none;
}

.pp-stretch-preview-canvas {
  display: block;
  width: 96px;
  height: 96px;
  border-radius: 7px;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.pp-stretch-band {
  position: absolute;
  left: 0;
  right: 0;
  background: color-mix(in srgb, var(--pp-accent) 24%, transparent);
  pointer-events: none;
  z-index: 2;
}

.pp-stretch-line {
  position: absolute;
  left: -4px;
  right: -4px;
  height: 12px;
  transform: translateY(-50%);
  cursor: ns-resize;
  z-index: 4;
  display: flex;
  align-items: center;
}

.pp-stretch-line::before {
  content: '';
  display: block;
  width: 100%;
  height: 0;
  border-top: 2px dashed var(--pp-accent);
}

.pp-stretch-line-bottom::before {
  border-top-color: #38bdf8;
}

.pp-stretch-handle {
  position: absolute;
  left: 100%;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 1.4;
  white-space: nowrap;
  background: var(--pp-accent);
  color: #ffffff;
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  pointer-events: auto;
}

.pp-stretch-line-bottom .pp-stretch-handle {
  background: #0284c7;
}

.pp-stretch-controls {
  flex: 1;
  min-width: 180px;
  padding-left: 62px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pp-stretch-status {
  font-size: 11px;
  color: var(--pp-muted);
  min-height: 15px;
}

.pp-stretch-test-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pp-stretch-live-box {
  width: 40px;
  height: 96px;
  flex-shrink: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  border-radius: 6px;
  border: 1px dashed var(--pp-border);
  background: var(--pp-surface-2);
  padding: 2px;
  box-sizing: border-box;
  overflow: hidden;
}

.pp-stretch-live-canvas {
  display: block;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.pp-stretch-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
`;
  }

  function createSettingsPanel({ sendBridge, container = null } = {}) {
    let secEl = null;
    let shadow = null;
    let pageEl = null;
    let navGroupEl = null;
    let navTitleEl = null;
    let navBtnEl = null;
    let currentLayout = null;
    let boundSidebarEl = null;
    let savedContentPosition = null;
    let sidebarActive = false;
    let deleteModalOpen = false;
    let latestState = null;
    let latestTheme = 'dark';
    let latestLocale = 'zh-CN';
    const openDropdownClosers = new Set();
    const i18nUpdaters = [];

    const refs = Object.create(null);

    function getI18n() {
      return G.__AGY_PAW_PACE_I18N__ || (G.__AGY_PAW_PACE_MODS__ && G.__AGY_PAW_PACE_MODS__.i18n) || null;
    }

    function resolveLocale(raw) {
      const i18n = getI18n();
      if (i18n && typeof i18n.normalizeLocale === 'function') {
        return i18n.normalizeLocale(raw);
      }
      return typeof raw === 'string' && raw.trim() ? raw.trim() : 'zh-CN';
    }

    function tr(key, vars = null, fallback = undefined) {
      const i18n = getI18n();
      if (i18n && typeof i18n.t === 'function') {
        return i18n.t(key, vars, latestLocale);
      }
      return fallback !== undefined ? fallback : key;
    }

    function getPeakDayLabelsForCurrentLocale() {
      const i18n = getI18n();
      if (i18n && typeof i18n.getPeakDayLabels === 'function') {
        return i18n.getPeakDayLabels(latestLocale);
      }
      return latestLocale === 'zh-CN' ? ['天', '一', '二', '三', '四', '五', '六'] : ['7', '1', '2', '3', '4', '5', '6'];
    }

    function bindI18nText(el, key, fallback) {
      const update = () => {
        el.textContent = tr(key, null, fallback);
      };
      update();
      i18nUpdaters.push(update);
      return el;
    }

    function bindI18nAttr(el, attrName, key, fallback) {
      const update = () => {
        const val = tr(key, null, fallback);
        if (attrName === 'placeholder' || attrName === 'title') {
          el[attrName] = val;
        } else {
          el.setAttribute(attrName, val);
        }
      };
      update();
      i18nUpdaters.push(update);
      return el;
    }

    function applyLocale() {
      for (let i = 0; i < i18nUpdaters.length; i++) {
        try {
          i18nUpdaters[i]();
        } catch {}
      }
      if (typeof refs.renderPeakSlots === 'function') {
        refs.renderPeakSlots();
      }
    }

    function emit(type, payload) {
      if (typeof sendBridge === 'function') {
        sendBridge(type, payload || {});
      }
    }

    function sendPatch(patch) {
      emit('update_config', { patch });
    }

    function isNodeFocused(el) {
      try {
        if (shadow && shadow.activeElement === el) return true;
        if (document.activeElement === el) return true;
      } catch {}
      return false;
    }

    function makeEl(tag, cls, txt) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (txt !== undefined && txt !== null) el.textContent = String(txt);
      return el;
    }

    function makeGroup(titleKey, { danger = false, fallback = '' } = {}) {
      const group = makeEl('div', 'pp-group');
      const h3 = makeEl('h3', 'pp-group-title', '');
      bindI18nText(h3, titleKey, fallback || titleKey);
      if (danger) h3.setAttribute('data-danger', '1');
      const card = makeEl('div', 'pp-card');
      if (danger) card.setAttribute('data-danger', '1');
      group.appendChild(h3);
      group.appendChild(card);
      return { group, card };
    }

    function makeRow(titleKey, descKey, { titleFallback = '', descFallback = '' } = {}) {
      const row = makeEl('div', 'pp-row');
      const info = makeEl('div', 'pp-info');
      const labelEl = makeEl('div', 'pp-label', '');
      bindI18nText(labelEl, titleKey, titleFallback || titleKey);
      info.appendChild(labelEl);
      if (descKey) {
        const descEl = makeEl('div', 'pp-desc', '');
        bindI18nText(descEl, descKey, descFallback || descKey);
        info.appendChild(descEl);
      }
      const ctrl = makeEl('div', 'pp-ctrl');
      row.appendChild(info);
      row.appendChild(ctrl);
      return { row, info, ctrl };
    }

    function makeToggle(onChange) {
      const btn = makeEl('button', 'pp-toggle');
      btn.type = 'button';
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', 'false');
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', next ? 'true' : 'false');
        onChange(next);
      });
      return {
        el: btn,
        setChecked(val) {
          btn.setAttribute('aria-checked', val ? 'true' : 'false');
        },
      };
    }

    function makeSeg(options, onSelect) {
      const wrap = makeEl('div', 'pp-seg');
      const buttons = [];
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const btn = makeEl('button', 'pp-seg-btn', opt.label);
        if (opt.labelKey) {
          bindI18nText(btn, opt.labelKey, opt.label);
        }
        btn.type = 'button';
        btn.setAttribute('data-val', String(opt.value));
        btn.addEventListener('click', () => onSelect(opt.value));
        wrap.appendChild(btn);
        buttons.push(btn);
      }
      return {
        wrap,
        setActive(val) {
          for (let i = 0; i < buttons.length; i++) {
            buttons[i].setAttribute(
              'data-active',
              buttons[i].getAttribute('data-val') === String(val) ? '1' : '0'
            );
          }
        },
      };
    }

    function updateSliderVisual(inp) {
      if (!inp || !inp.style) return;
      const min = Number(inp.min ?? 0);
      const max = Number(inp.max ?? 100);
      const val = Number(inp.value ?? min);
      const span = max - min;
      const pct = span > 0 ? Math.min(100, Math.max(0, ((val - min) / span) * 100)) : 0;
      inp.style.setProperty('--pp-pct', `${pct}%`);
    }

    function closeAllDropdowns(exceptCloser = null) {
      for (const closer of openDropdownClosers) {
        if (closer !== exceptCloser) closer();
      }
    }

    function makeSwatchGroup(swatches) {
      if (!Array.isArray(swatches) || swatches.length === 0) return null;
      const box = makeEl('span', 'pp-dd-swatches');
      box.setAttribute('aria-hidden', 'true');
      for (const color of swatches) {
        const sq = makeEl('span', 'pp-dd-swatch');
        sq.style.background = color;
        box.appendChild(sq);
      }
      return box;
    }

    function makeDropdown(options, onChange) {
      const wrap = makeEl('div', 'pp-dd');
      wrap.setAttribute('data-open', '0');

      const trigger = makeEl('button', 'pp-dd-trigger');
      trigger.type = 'button';
      trigger.setAttribute('role', 'combobox');
      trigger.setAttribute('aria-expanded', 'false');
      const triggerMain = makeEl('span', 'pp-dd-trigger-main');
      const labelSpan = makeEl('span', 'pp-dd-label', (options[0] && options[0].label) || '');
      const triggerSwatches = makeEl('span', 'pp-dd-swatches');
      triggerSwatches.setAttribute('aria-hidden', 'true');
      triggerSwatches.hidden = true;
      triggerMain.appendChild(labelSpan);
      triggerMain.appendChild(triggerSwatches);
      const caretSpan = makeEl('span', 'pp-dd-caret');
      caretSpan.innerHTML = CHEVRON_DOWN_SVG;
      trigger.appendChild(triggerMain);
      trigger.appendChild(caretSpan);

      const menu = makeEl('div', 'pp-dd-menu');
      menu.setAttribute('role', 'listbox');
      menu.hidden = true;

      let currentVal = options[0] ? String(options[0].value) : '';
      const optBtns = [];

      const close = () => {
        wrap.setAttribute('data-open', '0');
        trigger.setAttribute('aria-expanded', 'false');
        menu.hidden = true;
      };
      openDropdownClosers.add(close);

      const getOptionLabel = (item) =>
        item.labelKey ? tr(item.labelKey, null, item.label) : item.label;

      const setValue = (val) => {
        currentVal = String(val);
        let matchedItem = null;
        for (const item of optBtns) {
          const sel = item.val === currentVal;
          item.btn.setAttribute('data-selected', sel ? '1' : '0');
          item.btn.setAttribute('aria-selected', sel ? 'true' : 'false');
          if (sel) matchedItem = item;
        }
        if (matchedItem) {
          labelSpan.textContent = getOptionLabel(matchedItem);
          triggerSwatches.textContent = '';
          if (Array.isArray(matchedItem.swatches) && matchedItem.swatches.length > 0) {
            for (const color of matchedItem.swatches) {
              const sq = makeEl('span', 'pp-dd-swatch');
              sq.style.background = color;
              triggerSwatches.appendChild(sq);
            }
            triggerSwatches.hidden = false;
          } else {
            triggerSwatches.hidden = true;
          }
        }
      };

      const refreshLabels = () => {
        for (const item of optBtns) {
          const text = getOptionLabel(item);
          if (item.textSpan) item.textSpan.textContent = text;
        }
        setValue(currentVal);
      };

      for (const opt of options) {
        const valStr = String(opt.value);
        const btn = makeEl('button', 'pp-dd-opt');
        btn.type = 'button';
        btn.setAttribute('role', 'option');
        btn.setAttribute('data-val', valStr);
        btn.setAttribute('data-selected', '0');
        const main = makeEl('span', 'pp-dd-opt-main');
        const textSpan = makeEl('span', '', opt.labelKey ? tr(opt.labelKey, null, opt.label) : opt.label);
        main.appendChild(textSpan);
        const swatchGroup = makeSwatchGroup(opt.swatches);
        if (swatchGroup) main.appendChild(swatchGroup);
        btn.appendChild(main);
        const chk = makeEl('span', 'pp-dd-check');
        chk.innerHTML = CHECK_SVG;
        btn.appendChild(chk);
        btn.addEventListener('click', (e) => {
          e.stopPropagation?.();
          setValue(valStr);
          close();
          onChange(valStr);
        });
        menu.appendChild(btn);
        optBtns.push({
          val: valStr,
          label: opt.label,
          labelKey: opt.labelKey || '',
          swatches: opt.swatches || null,
          btn,
          textSpan,
        });
      }

      i18nUpdaters.push(refreshLabels);

      trigger.addEventListener('click', (e) => {
        e.stopPropagation?.();
        const isOpen = wrap.getAttribute('data-open') === '1';
        closeAllDropdowns(close);
        if (isOpen) {
          close();
        } else {
          wrap.setAttribute('data-open', '1');
          trigger.setAttribute('aria-expanded', 'true');
          menu.hidden = false;
        }
      });

      wrap.appendChild(trigger);
      wrap.appendChild(menu);
      setValue(currentVal);

      return {
        wrap,
        trigger,
        menu,
        setValue,
        getValue: () => currentVal,
        close,
      };
    }

    function makeHoldButton({ label, labelKey = '', extraClass = '', holdMs = HOLD_DURATION_MS, onTrigger }) {
      const btn = makeEl('button', `pp-btn pp-hold-btn ${extraClass}`.trim());
      btn.type = 'button';
      bindI18nAttr(btn, 'title', 'settings.holdBtn.title', '长按确认触发');
      btn.style.setProperty('--pp-hold-ms', `${holdMs}ms`);
      btn.setAttribute('data-holding', '0');
      btn.setAttribute('data-activated', '0');

      const fill = makeEl('span', 'pp-hold-fill');
      const textSpan = makeEl('span', 'pp-hold-label', label);
      if (labelKey) {
        bindI18nText(textSpan, labelKey, label);
      }
      btn.appendChild(fill);
      btn.appendChild(textSpan);

      let holdTimer = 0;
      let activateTimer = 0;

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = 0;
        }
        btn.setAttribute('data-holding', '0');
      };

      const startHold = (e) => {
        if (btn.disabled) return;
        if (e && typeof e.button === 'number' && e.button !== 0) return;
        cancelHold();
        btn.setAttribute('data-activated', '0');
        btn.setAttribute('data-holding', '1');
        holdTimer = setTimeout(() => {
          holdTimer = 0;
          btn.setAttribute('data-holding', '0');
          btn.setAttribute('data-activated', '1');
          if (activateTimer) clearTimeout(activateTimer);
          activateTimer = setTimeout(() => {
            activateTimer = 0;
            btn.setAttribute('data-activated', '0');
          }, 620);
          if (typeof onTrigger === 'function') onTrigger();
        }, holdMs);
      };

      btn.addEventListener('pointerdown', startHold);
      btn.addEventListener('pointerup', cancelHold);
      btn.addEventListener('pointerleave', cancelHold);
      btn.addEventListener('pointercancel', cancelHold);
      btn.addEventListener('blur', cancelHold);

      return { btn, cancelHold };
    }

    function setDeleteModalOpen(open) {
      deleteModalOpen = Boolean(open);
      if (refs.deleteModalBackdrop) {
        refs.deleteModalBackdrop.hidden = !deleteModalOpen;
      }
    }

    function setSidebarActive(nextActive) {
      sidebarActive = Boolean(nextActive);
      if (navBtnEl) {
        navBtnEl.setAttribute('data-active', sidebarActive ? '1' : '0');
        navBtnEl.setAttribute('aria-selected', sidebarActive ? 'true' : 'false');
      }
      if (boundSidebarEl && typeof boundSidebarEl.setAttribute === 'function') {
        if (sidebarActive) boundSidebarEl.setAttribute('data-pp-nav-active', '1');
        else if (typeof boundSidebarEl.removeAttribute === 'function') {
          boundSidebarEl.removeAttribute('data-pp-nav-active');
        }
      }
      if (secEl && currentLayout && currentLayout.mode === 'sidebar') {
        secEl.style.display = sidebarActive ? 'block' : 'none';
      }
      if (!sidebarActive) {
        setDeleteModalOpen(false);
      }
    }

    function onSidebarClickCapture(e) {
      const target = e && e.target;
      if (!target) return;
      if (navGroupEl && containsSafe(navGroupEl, target)) return;
      const clickedNav = findClosest(target, (n) => {
        if (!n || n === boundSidebarEl) return false;
        const tag = String(n.tagName || '').toUpperCase();
        return tag === 'BUTTON' || tag === 'A' || (n.getAttribute && n.getAttribute('role') === 'tab');
      });
      if (clickedNav && sidebarActive) {
        setSidebarActive(false);
      }
    }

    function onModalKeyDown(e) {
      if (e && e.key === 'Escape') {
        closeAllDropdowns();
        if (deleteModalOpen) {
          e.stopPropagation?.();
          setDeleteModalOpen(false);
        }
      }
    }

    function onDocumentClickCloseDropdowns() {
      closeAllDropdowns();
    }

    function buildDom() {
      secEl = document.createElement('section');
      secEl.id = SETTINGS_SECTION_ID;
      applyNoI18n(secEl);

      shadow = secEl.attachShadow ? secEl.attachShadow({ mode: 'open' }) : secEl;
      const st = document.createElement('style');
      st.textContent = getSettingsCss();
      shadow.appendChild(st);

      pageEl = makeEl('div', 'pp-page');
      pageEl.setAttribute('data-theme', latestTheme);
      shadow.appendChild(pageEl);

      const inner = makeEl('div', 'pp-inner');
      pageEl.appendChild(inner);

      // 顶部插件 Header
      const hero = makeEl('div', 'pp-hero');
      const heroLeft = makeEl('div', 'pp-hero-left');
      const logoBox = makeEl('div', 'pp-logo-box');
      logoBox.innerHTML = LOGO_SVG;

      const heroMeta = makeEl('div', 'pp-hero-meta');
      const titleRow = makeEl('div', 'pp-hero-title-row');
      const heroTitleEl = makeEl('h2', 'pp-hero-title', '');
      bindI18nText(heroTitleEl, 'settings.hero.title', 'Paw Pace · 猫猫配速');
      titleRow.appendChild(heroTitleEl);
      refs.verBadge = makeEl('span', 'pp-ver-badge', 'v0.1.0');
      titleRow.appendChild(refs.verBadge);
      heroMeta.appendChild(titleRow);
      const heroDescEl = makeEl('p', 'pp-hero-desc', '');
      bindI18nText(
        heroDescEl,
        'settings.hero.desc',
        '面向 Google Antigravity 2.0 的零侵入式 额度配速进度条 插件，和极其猫一起轻松把握工作节奏~'
      );
      heroMeta.appendChild(heroDescEl);
      heroLeft.appendChild(logoBox);
      heroLeft.appendChild(heroMeta);

      refs.enabledToggle = makeToggle((val) => sendPatch({ enabled: val }));
      hero.appendChild(heroLeft);
      hero.appendChild(refs.enabledToggle.el);
      inner.appendChild(hero);

      // 1. 外观
      {
        const { group, card } = makeGroup('settings.group.appearance', { fallback: '外观' });

        {
          const r = makeRow('settings.language.label', 'settings.language.desc', {
            titleFallback: '语言',
            descFallback: '切换插件界面与猫猫气泡的显示语言。',
          });
          r.row.setAttribute('data-setting', 'locale-row');
          const i18nMod = getI18n();
          const localeOptions =
            i18nMod && Array.isArray(i18nMod.LOCALE_OPTIONS) && i18nMod.LOCALE_OPTIONS.length > 0
              ? i18nMod.LOCALE_OPTIONS
              : DEFAULT_LOCALE_OPTIONS;
          refs.localeDd = makeDropdown(localeOptions, (v) => {
            const nextLoc = resolveLocale(v);
            if (nextLoc !== latestLocale) {
              latestLocale = nextLoc;
              if (latestState && latestState.config) {
                latestState = {
                  ...latestState,
                  config: { ...latestState.config, locale: nextLoc },
                };
              }
              applyLocale();
              if (latestState) {
                sync(latestState, { theme: latestTheme });
              }
            }
            sendPatch({ locale: nextLoc });
          });
          refs.localeDd.wrap.setAttribute('data-setting', 'locale');
          r.ctrl.appendChild(refs.localeDd.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.colorScheme.label', 'settings.colorScheme.desc', {
            titleFallback: '配色方案',
            descFallback: '更改跑道的主题颜色配置。',
          });
          refs.colorSchemeDd = makeDropdown(COLOR_SCHEME_OPTIONS, (v) =>
            sendPatch({ theme: { colorScheme: v } })
          );
          r.ctrl.appendChild(refs.colorSchemeDd.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.statusPill.label', 'settings.statusPill.desc', {
            titleFallback: '状态显示',
            descFallback: '在详情展开时显示当前的状态标签，简洁会显示部分关键状态标签。',
          });
          refs.statusPillModeSeg = makeSeg(
            [
              { value: 'off', label: '关闭', labelKey: 'settings.statusPill.off' },
              { value: 'compact', label: '简洁', labelKey: 'settings.statusPill.compact' },
              { value: 'full', label: '完整', labelKey: 'settings.statusPill.full' },
            ],
            (v) => sendPatch({ statusPillMode: v })
          );
          r.ctrl.appendChild(refs.statusPillModeSeg.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.compactOpacity.label', 'settings.compactOpacity.desc', {
            titleFallback: '跑道不透明度',
            descFallback: '调整跑道的透明度。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '1';
          range.step = '0.05';
          range.setAttribute('data-setting', 'compact-bar-opacity');
          const valEl = makeEl('span', 'pp-slider-val', '75%');
          const onOpacity = () => {
            const v = Number(range.value);
            updateSliderVisual(range);
            valEl.textContent = `${Math.round(v * 100)}%`;
            sendPatch({ theme: { compactBarOpacity: v } });
          };
          range.addEventListener('input', onOpacity);
          range.addEventListener('change', onOpacity);
          updateSliderVisual(range);
          refs.compactOpacityInp = range;
          refs.compactOpacityVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.barDirection.label', 'settings.barDirection.desc', {
            titleFallback: '跑道方向',
            descFallback: '决定猫猫从右往左跑，还是从左往右跑。',
          });
          refs.dirSeg = makeSeg(
            [
              { value: 'standard', label: '标准余量', labelKey: 'settings.barDirection.standard' },
              { value: 'right_aligned', label: '反向余量', labelKey: 'settings.barDirection.rightAligned' },
            ],
            (v) => sendPatch({ barDirection: v })
          );
          r.ctrl.appendChild(refs.dirSeg.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.lowQuota.label', 'settings.lowQuota.desc', {
            titleFallback: '限额告警阈值',
            descFallback: '实际可用余量低于告警阈值时触发跑道红条和台词。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '50';
          range.step = '1';
          range.setAttribute('data-setting', 'low-quota-threshold');
          const valEl = makeEl('span', 'pp-slider-val', '10%');
          const onLowPct = () => {
            const v = Math.round(Number(range.value));
            updateSliderVisual(range);
            valEl.textContent = v <= 0 ? tr('settings.common.off', null, '关闭') : `${v}%`;
            sendPatch({ lowQuotaThresholdPct: v });
          };
          range.addEventListener('input', onLowPct);
          range.addEventListener('change', onLowPct);
          updateSliderVisual(range);
          refs.lowPctInp = range;
          refs.lowPctVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.powerSave.label', 'settings.powerSave.desc', {
            titleFallback: '省电模式',
            descFallback: '开启省电模式后，在窗口失焦或隐藏时冻结宠物与进度条动效。',
          });
          refs.powerSaveToggle = makeToggle((val) => sendPatch({ powerSaveMode: val }));
          r.ctrl.appendChild(refs.powerSaveToggle.el);
          card.appendChild(r.row);
        }

        inner.appendChild(group);
      }

      // 1.5 时间跑道
      {
        const { group, card } = makeGroup('settings.group.timeBar', { fallback: '时间跑道' });
        refs.timeBarDependentRows = [];

        {
          const r = makeRow('settings.timeBarEnabled.label', 'settings.timeBarEnabled.desc', {
            titleFallback: '显示时间跑道',
            descFallback: '在底部显示窗口剩余时间的进度条。',
          });
          refs.timeBarEnabledToggle = makeToggle((val) => {
            for (let i = 0; i < refs.timeBarDependentRows.length; i++) {
              refs.timeBarDependentRows[i].hidden = !val;
              refs.timeBarDependentRows[i].setAttribute('data-disabled', val ? '0' : '1');
            }
            sendPatch({ timeBar: { enabled: val } });
          });
          refs.timeBarEnabledToggle.el.setAttribute('data-setting', 'time-bar-enabled');
          r.ctrl.appendChild(refs.timeBarEnabledToggle.el);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.timeBarSync.label', 'settings.timeBarSync.desc', {
            titleFallback: '跑道联动',
            descFallback: '时间跑道和额度跑道关联，同步切换 5h / 周显示。',
          });
          refs.timeBarSyncToggle = makeToggle((val) => sendPatch({ timeBar: { syncWithQuotaBar: val } }));
          refs.timeBarSyncToggle.el.setAttribute('data-setting', 'time-bar-sync-quota');
          r.ctrl.appendChild(refs.timeBarSyncToggle.el);
          card.appendChild(r.row);
          refs.timeBarDependentRows.push(r.row);
        }

        {
          const r = makeRow('settings.timeBarColor.label', 'settings.timeBarColor.desc', {
            titleFallback: '时间跑道颜色',
            descFallback: '单独调整时间跑道的配色，关闭后将跟随整体配色方案。',
          });
          const swatchWrap = makeEl('label', 'pp-color-swatch');
          swatchWrap.setAttribute('data-setting', 'time-bar-color-swatch');
          swatchWrap.setAttribute('data-disabled', '1');
          bindI18nAttr(swatchWrap, 'title', 'settings.timeBarColor.pickTitle', '选择时间跑道颜色');
          const colorInp = makeEl('input', 'pp-color-native');
          colorInp.type = 'color';
          colorInp.value = '#C7C2E9';
          colorInp.disabled = true;
          colorInp.setAttribute('data-setting', 'time-bar-color-input');
          const onColorChange = () => {
            const hex = String(colorInp.value || '').trim().toUpperCase();
            if (/^#[0-9A-F]{6}$/.test(hex)) {
              swatchWrap.style.background = hex;
              sendPatch({ timeBar: { customColor: hex } });
            }
          };
          colorInp.addEventListener('input', onColorChange);
          colorInp.addEventListener('change', onColorChange);
          swatchWrap.appendChild(colorInp);

          refs.timeBarColorSwatch = swatchWrap;
          refs.timeBarColorInp = colorInp;
          refs.timeBarColorToggle = makeToggle((val) => sendPatch({ timeBar: { customColorEnabled: val } }));
          refs.timeBarColorToggle.el.setAttribute('data-setting', 'time-bar-color-enabled');

          r.ctrl.appendChild(swatchWrap);
          r.ctrl.appendChild(refs.timeBarColorToggle.el);
          card.appendChild(r.row);
          refs.timeBarDependentRows.push(r.row);
        }

        {
          const r = makeRow('settings.timeBarOpacity.label', 'settings.timeBarOpacity.desc', {
            titleFallback: '时间跑道不透明度',
            descFallback: '单独设置时间跑道的透明度，0% 时跟随跑道透明度设置。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '1';
          range.step = '0.05';
          range.setAttribute('data-setting', 'time-bar-opacity');
          const valEl = makeEl('span', 'pp-slider-val', '0%');
          const onTimeBarOpacity = () => {
            const v = Number(range.value);
            updateSliderVisual(range);
            valEl.textContent = `${Math.round(v * 100)}%`;
            sendPatch({ timeBar: { opacity: v } });
          };
          range.addEventListener('input', onTimeBarOpacity);
          range.addEventListener('change', onTimeBarOpacity);
          updateSliderVisual(range);
          refs.timeBarOpacityInp = range;
          refs.timeBarOpacityVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
          refs.timeBarDependentRows.push(r.row);
        }

        {
          const r = makeRow('settings.timeBarDynamic.label', 'settings.timeBarDynamic.desc', {
            titleFallback: '动态颜色',
            descFallback: '打开后将根据剩余刷新时间或状态显示不同的颜色。',
          });
          refs.timeBarDynamicSeg = makeSeg(
            [
              { value: 'off', label: '关闭', labelKey: 'settings.timeBarDynamic.off' },
              { value: 'status', label: '状态动态', labelKey: 'settings.timeBarDynamic.status' },
              { value: 'time', label: '时间动态', labelKey: 'settings.timeBarDynamic.time' },
            ],
            (v) => sendPatch({ timeBar: { dynamicColorMode: v } })
          );
          refs.timeBarDynamicSeg.wrap.setAttribute('data-setting', 'time-bar-dynamic-mode');
          r.ctrl.appendChild(refs.timeBarDynamicSeg.wrap);
          card.appendChild(r.row);
          refs.timeBarDependentRows.push(r.row);
        }

        {
          const r = makeRow('settings.timeBarAlert.label', 'settings.timeBarAlert.desc', {
            titleFallback: '时间告警',
            descFallback: '剩余刷新时间低于告警阈值时触发特殊跑道颜色提醒，0% 关闭告警。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '50';
          range.step = '1';
          range.setAttribute('data-setting', 'time-bar-alert-threshold');
          const valEl = makeEl('span', 'pp-slider-val', '10%');
          const onTimeBarAlert = () => {
            const v = Math.round(Number(range.value));
            updateSliderVisual(range);
            valEl.textContent = v <= 0 ? tr('settings.common.off', null, '关闭') : `${v}%`;
            sendPatch({ timeBar: { alertThresholdPct: v } });
          };
          range.addEventListener('input', onTimeBarAlert);
          range.addEventListener('change', onTimeBarAlert);
          updateSliderVisual(range);
          refs.timeBarAlertInp = range;
          refs.timeBarAlertVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
          refs.timeBarDependentRows.push(r.row);
        }

        inner.appendChild(group);
      }

      // 2. 交互
      {
        const { group, card } = makeGroup('settings.group.interaction', { fallback: '交互' });

        {
          const r = makeRow('settings.bubbleAutoClose.label', 'settings.bubbleAutoClose.desc', {
            titleFallback: '气泡自动关闭时长',
            descFallback: '默认 5s，悬停气泡期间暂停倒计时（0 表示不自动关闭，再次点击关闭）。',
          });
          const box = makeEl('div', 'pp-num-box');
          const inp = makeEl('input', '');
          inp.type = 'number';
          inp.min = '0';
          inp.max = '20';
          inp.step = '1';
          const commitBubbleSec = () => {
            const raw = Number(inp.value);
            const clamped = Number.isFinite(raw) ? Math.min(20, Math.max(0, Math.round(raw))) : 5;
            inp.value = String(clamped);
            sendPatch({ bubble: { autoCloseSec: clamped } });
          };
          inp.addEventListener('change', commitBubbleSec);
          inp.addEventListener('blur', commitBubbleSec);
          inp.addEventListener('keydown', (e) => {
            if (e && e.key === 'Enter') commitBubbleSec();
          });
          box.appendChild(inp);
          box.appendChild(makeEl('span', 'pp-num-unit', 'seconds'));
          refs.bubbleAutoCloseInp = inp;
          r.ctrl.appendChild(box);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.hoverExpand.label', 'settings.hoverExpand.desc', {
            titleFallback: '展开详情悬停速度',
            descFallback: '光标悬停时展开详情，在这里设置触发偏好。',
          });
          refs.hoverExpandDd = makeDropdown(SPEED_OPTIONS, (v) =>
            sendPatch({ hoverExpandSec: Number(v) })
          );
          r.ctrl.appendChild(refs.hoverExpandDd.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.autoHide.label', 'settings.autoHide.desc', {
            titleFallback: '展开详情隐藏速度',
            descFallback: '详情展开后自动隐藏回简洁状态的速度，从光标移开后开始计时，在这里设置触发偏好。',
          });
          refs.autoHideDd = makeDropdown(SPEED_OPTIONS, (v) =>
            sendPatch({ autoHideSec: Number(v) })
          );
          r.ctrl.appendChild(refs.autoHideDd.wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.soundVolume.label', 'settings.soundVolume.desc', {
            titleFallback: '交互音效',
            descFallback: '交互音效的音量调整，滑动到最左边时关闭所有音效。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '100';
          range.step = '1';
          range.value = '60';
          range.setAttribute('data-setting', 'sound-volume');
          const valEl = makeEl('span', 'pp-slider-val', '60%');
          const onSoundVolume = () => {
            const v = Math.min(100, Math.max(0, Math.round(Number(range.value) || 0)));
            updateSliderVisual(range);
            valEl.textContent = v <= 0 ? tr('settings.common.off', null, '关闭') : `${v}%`;
            sendPatch({ soundVolume: v });
          };
          range.addEventListener('input', onSoundVolume);
          range.addEventListener('change', onSoundVolume);
          updateSliderVisual(range);
          refs.soundVolumeInp = range;
          refs.soundVolumeVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.resetSparkles.label', 'settings.resetSparkles.desc', {
            titleFallback: '跑道提醒动效',
            descFallback: '重置发生时跑道出现星光动效。',
          });
          refs.resetSparklesToggle = makeToggle((checked) =>
            sendPatch({ resetSparklesEnabled: checked })
          );
          r.ctrl.appendChild(refs.resetSparklesToggle.el);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.burnForecast.label', 'settings.burnForecast.desc', {
            titleFallback: '开启消耗预测',
            descFallback: '根据最近的消耗速度，在多个对话轮次后触发用尽时间预测提醒气泡。',
          });
          refs.burnForecastToggle = makeToggle((checked) =>
            sendPatch({ burnForecastEnabled: checked })
          );
          r.ctrl.appendChild(refs.burnForecastToggle.el);
          card.appendChild(r.row);
        }

        inner.appendChild(group);
      }

      // 3. 桌宠与配速标记
      {
        const { group, card } = makeGroup('settings.group.petAndMarker', { fallback: '桌宠与配速标记' });

        {
          const r = makeRow('settings.petSize.label', 'settings.petSize.desc', {
            titleFallback: '桌宠尺寸',
            descFallback: '默认 32px，移动滑块调整桌宠大小，滑至最左端关闭桌宠显示。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '18';
          range.max = '72';
          range.step = '2';
          range.value = '32';
          range.setAttribute('data-setting', 'pet-size');
          const valEl = makeEl('span', 'pp-slider-val', '32px');
          const onSize = () => {
            const raw = Math.round(Number(range.value));
            const effective = raw <= 18 ? 0 : Math.max(20, raw);
            updateSliderVisual(range);
            valEl.textContent = effective <= 0 ? tr('settings.common.off', null, '关闭') : `${effective}px`;
            if (refs.spritePathRow) refs.spritePathRow.hidden = effective <= 0;
            if (refs.stretchMarksRow) {
              const hasSprite = Boolean(refs.spritePathInp && refs.spritePathInp.value.trim());
              refs.stretchMarksRow.hidden = effective <= 0 || !hasSprite;
            }
            sendPatch({ pet: { sizePx: effective } });
          };
          const resetBtn = makeEl('button', 'pp-slider-reset');
          resetBtn.type = 'button';
          resetBtn.innerHTML = RESET_ICON_SVG;
          resetBtn.setAttribute('data-setting', 'pet-size-reset');
          const updatePetResetTip = () => {
            const tip = tr('settings.common.resetDefault', null, '重置为默认');
            resetBtn.title = tip;
            resetBtn.setAttribute('aria-label', tip);
          };
          updatePetResetTip();
          i18nUpdaters.push(updatePetResetTip);
          resetBtn.addEventListener('click', () => {
            range.value = '32';
            onSize();
          });
          range.addEventListener('input', onSize);
          range.addEventListener('change', onSize);
          updateSliderVisual(range);
          refs.petSizeInp = range;
          refs.petSizeVal = valEl;
          refs.petSizeResetBtn = resetBtn;
          wrap.appendChild(resetBtn);
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
        }

        {
          const row = makeEl('div', 'pp-row-col');
          row.setAttribute('data-setting', 'pet-sprite-row');
          const info = makeEl('div', 'pp-info');
          info.appendChild(bindI18nText(makeEl('div', 'pp-label', ''), 'settings.petSprite.label', '自定义桌宠形象'));
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.petSprite.desc',
              '填写自定义的精灵图本地路径或 URL 链接，留空返回默认设置。'
            )
          );
          const inp = makeEl('input', 'pp-input pp-input-full');
          inp.type = 'text';
          bindI18nAttr(inp, 'placeholder', 'settings.petSprite.placeholder', '留空使用内置像素猫娘（支持本地路径或 URL）');
          const saveSprite = () => {
            const val = inp.value.trim();
            if (refs.updateStretchPreviewUrl) refs.updateStretchPreviewUrl(val);
            sendPatch({ pet: { spritePath: val } });
          };
          inp.addEventListener('blur', saveSprite);
          inp.addEventListener('change', saveSprite);
          inp.addEventListener('keydown', (e) => {
            if (e && e.key === 'Enter') {
              saveSprite();
              inp.blur?.();
            }
          });
          refs.spritePathRow = row;
          refs.spritePathInp = inp;
          row.appendChild(info);
          row.appendChild(inp);
          card.appendChild(row);
        }

        {
          const DEFAULT_TOP = 0.45;
          const DEFAULT_BOTTOM = 0.88;
          const MIN_GAP = 0.08;
          const row = makeEl('div', 'pp-row-col');
          row.setAttribute('data-setting', 'pet-stretch-marks-row');
          row.hidden = true;
          const info = makeEl('div', 'pp-info');
          info.appendChild(
            bindI18nText(makeEl('div', 'pp-label', ''), 'settings.petStretchMarks.label', '身体拉伸部位标记')
          );
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.petStretchMarks.desc',
              '拖动预览图上的两条虚线，标记向上提拉桌宠时仅拉长的身体范围（头部与脚部保持不变形）。'
            )
          );

          const editor = makeEl('div', 'pp-stretch-editor');
          const stage = makeEl('div', 'pp-stretch-stage');
          const previewCanvas = makeEl('canvas', 'pp-stretch-preview-canvas');
          previewCanvas.width = 96;
          previewCanvas.height = 96;
          const bandEl = makeEl('div', 'pp-stretch-band');

          const topLine = makeEl('div', 'pp-stretch-line pp-stretch-line-top');
          topLine.setAttribute('data-stretch-handle', 'top');
          const topHandle = makeEl('span', 'pp-stretch-handle', '');
          bindI18nText(topHandle, 'settings.petStretchMarks.headLine', '头部底端');
          topLine.appendChild(topHandle);

          const bottomLine = makeEl('div', 'pp-stretch-line pp-stretch-line-bottom');
          bottomLine.setAttribute('data-stretch-handle', 'bottom');
          const bottomHandle = makeEl('span', 'pp-stretch-handle', '');
          bindI18nText(bottomHandle, 'settings.petStretchMarks.footLine', '脚部顶端');
          bottomLine.appendChild(bottomHandle);

          stage.appendChild(previewCanvas);
          stage.appendChild(bandEl);
          stage.appendChild(topLine);
          stage.appendChild(bottomLine);

          const controls = makeEl('div', 'pp-stretch-controls');
          const statusEl = makeEl('div', 'pp-stretch-status', '');

          const testWrap = makeEl('div', 'pp-stretch-test-wrap');
          const liveBox = makeEl('div', 'pp-stretch-live-box');
          const liveCanvas = makeEl('canvas', 'pp-stretch-live-canvas');
          liveCanvas.width = 30;
          liveCanvas.height = 30;
          liveBox.appendChild(liveCanvas);

          const sliderCol = makeEl('div', 'pp-info');
          const testLabel = makeEl('div', 'pp-desc', '');
          bindI18nText(testLabel, 'settings.petStretchMarks.testPull', '测试拉长');
          const testSliderWrap = makeEl('div', 'pp-slider-wrap');
          const testRange = makeEl('input', 'pp-range');
          testRange.type = 'range';
          testRange.min = '1';
          testRange.max = '3';
          testRange.step = '0.05';
          testRange.value = '1.8';
          testRange.setAttribute('data-setting', 'pet-stretch-test');
          const testVal = makeEl('span', 'pp-slider-val', '1.8x');
          updateSliderVisual(testRange);
          testSliderWrap.appendChild(testRange);
          testSliderWrap.appendChild(testVal);
          sliderCol.appendChild(testLabel);
          sliderCol.appendChild(testSliderWrap);

          const actions = makeEl('div', 'pp-stretch-actions');
          const resetBtn = makeEl('button', 'pp-btn', '');
          resetBtn.type = 'button';
          resetBtn.setAttribute('data-setting', 'pet-stretch-reset');
          bindI18nText(resetBtn, 'settings.petStretchMarks.reset', '重置标记');
          actions.appendChild(resetBtn);
          sliderCol.appendChild(actions);

          testWrap.appendChild(liveBox);
          testWrap.appendChild(sliderCol);
          controls.appendChild(statusEl);
          controls.appendChild(testWrap);

          editor.appendChild(stage);
          editor.appendChild(controls);
          row.appendChild(info);
          row.appendChild(editor);
          card.appendChild(row);

          let curTop = DEFAULT_TOP;
          let curBottom = DEFAULT_BOTTOM;
          let curUrl = '';
          let previewImg = null;
          let previewImgReady = false;
          let draggingHandle = null;

          const clampBand = (nextTop, nextBottom, activeHandle) => {
            let t = Number.isFinite(Number(nextTop)) ? Number(nextTop) : DEFAULT_TOP;
            let b = Number.isFinite(Number(nextBottom)) ? Number(nextBottom) : DEFAULT_BOTTOM;
            t = Math.max(0.05, Math.min(0.9, t));
            b = Math.max(0.12, Math.min(0.98, b));
            if (b - t < MIN_GAP) {
              if (activeHandle === 'top') {
                t = Math.max(0.05, b - MIN_GAP);
              } else {
                b = Math.min(0.98, t + MIN_GAP);
              }
            }
            return {
              top: Math.round(t * 1000) / 1000,
              bottom: Math.round(b * 1000) / 1000,
            };
          };

          const drawStretchPreviews = () => {
            topLine.style.top = `${(curTop * 100).toFixed(1)}%`;
            bottomLine.style.top = `${(curBottom * 100).toFixed(1)}%`;
            bandEl.style.top = `${(curTop * 100).toFixed(1)}%`;
            bandEl.style.height = `${Math.max(0, (curBottom - curTop) * 100).toFixed(1)}%`;

            let pCtx = null;
            let lCtx = null;
            try {
              pCtx = previewCanvas.getContext && previewCanvas.getContext('2d');
              lCtx = liveCanvas.getContext && liveCanvas.getContext('2d');
            } catch {}

            if (pCtx) {
              pCtx.clearRect(0, 0, 96, 96);
              if ('imageSmoothingEnabled' in pCtx) pCtx.imageSmoothingEnabled = false;
              if (previewImgReady && previewImg && typeof pCtx.drawImage === 'function') {
                const cellW = Math.floor(previewImg.width / 4);
                const cellH = Math.floor(previewImg.height / 7);
                if (cellW > 0 && cellH > 0) {
                  pCtx.drawImage(previewImg, 0, 0, cellW, cellH, 0, 0, 96, 96);
                }
              }
            }

            if (lCtx) {
              const scale = Math.max(1, Math.min(3, Number(testRange.value) || 1));
              const baseSize = 30;
              const targetH = Math.max(baseSize, Math.round(baseSize * scale));
              if (liveCanvas.width !== baseSize || liveCanvas.height !== targetH) {
                liveCanvas.width = baseSize;
                liveCanvas.height = targetH;
                liveCanvas.style.width = `${baseSize}px`;
                liveCanvas.style.height = `${targetH}px`;
              }
              lCtx.clearRect(0, 0, baseSize, targetH);
              if ('imageSmoothingEnabled' in lCtx) lCtx.imageSmoothingEnabled = false;
              if (previewImgReady && previewImg && typeof lCtx.drawImage === 'function') {
                const cellW = Math.floor(previewImg.width / 4);
                const cellH = Math.floor(previewImg.height / 7);
                if (cellW > 0 && cellH > 0) {
                  const srcHeadH = Math.max(1, Math.min(cellH - 1, Math.round(cellH * curTop)));
                  const srcFootStart = Math.max(srcHeadH + 1, Math.min(cellH, Math.round(cellH * curBottom)));
                  const srcBodyH = Math.max(1, srcFootStart - srcHeadH);
                  const srcFootH = Math.max(0, cellH - srcFootStart);
                  const dstHeadH = Math.max(1, Math.round(baseSize * (srcHeadH / cellH)));
                  const dstFootH = srcFootH > 0 ? Math.max(1, Math.round(baseSize * (srcFootH / cellH))) : 0;
                  const dstBodyH = Math.max(1, targetH - dstHeadH - dstFootH);
                  lCtx.drawImage(previewImg, 0, 0, cellW, srcHeadH, 0, 0, baseSize, dstHeadH);
                  lCtx.drawImage(previewImg, 0, srcHeadH, cellW, srcBodyH, 0, dstHeadH, baseSize, dstBodyH);
                  if (srcFootH > 0 && dstFootH > 0) {
                    lCtx.drawImage(previewImg, 0, srcFootStart, cellW, srcFootH, 0, dstHeadH + dstBodyH, baseSize, dstFootH);
                  }
                }
              }
            }
          };

          const updatePreviewUrl = (nextUrl) => {
            const normalized = String(nextUrl || '').trim();
            const petHidden = Boolean(refs.spritePathRow && refs.spritePathRow.hidden);
            row.hidden = petHidden || !normalized;
            if (normalized === curUrl) {
              drawStretchPreviews();
              return;
            }
            curUrl = normalized;
            previewImg = null;
            previewImgReady = false;
            if (!normalized) {
              statusEl.textContent = '';
              drawStretchPreviews();
              return;
            }
            statusEl.textContent = tr('settings.petStretchMarks.loading', null, '正在加载预览图…');
            if (typeof G.Image !== 'function') {
              statusEl.textContent = `${Math.round(curTop * 100)}% ~ ${Math.round(curBottom * 100)}%`;
              drawStretchPreviews();
              return;
            }
            try {
              const img = new G.Image();
              img.onload = () => {
                if (curUrl !== normalized) return;
                if (img.width >= 4 && img.height >= 7) {
                  previewImg = img;
                  previewImgReady = true;
                  statusEl.textContent = `${Math.round(curTop * 100)}% ~ ${Math.round(curBottom * 100)}%`;
                  drawStretchPreviews();
                } else {
                  statusEl.textContent = tr(
                    'settings.petStretchMarks.loadError',
                    null,
                    '预览图加载失败，请检查路径或链接是否正确。'
                  );
                }
              };
              img.onerror = () => {
                if (curUrl !== normalized) return;
                previewImg = null;
                previewImgReady = false;
                statusEl.textContent = tr(
                  'settings.petStretchMarks.loadError',
                  null,
                  '预览图加载失败，请检查路径或链接是否正确。'
                );
                drawStretchPreviews();
              };
              img.src = normalized;
            } catch {
              statusEl.textContent = tr(
                'settings.petStretchMarks.loadError',
                null,
                '预览图加载失败，请检查路径或链接是否正确。'
              );
            }
          };

          const applyPointerY = (evt) => {
            if (!draggingHandle) return;
            let rect = null;
            try {
              rect = stage.getBoundingClientRect();
            } catch {}
            if (!rect || !rect.height) return;
            const ratio = Math.max(0, Math.min(1, (Number(evt.clientY || 0) - rect.top) / rect.height));
            const next =
              draggingHandle === 'top'
                ? clampBand(ratio, curBottom, 'top')
                : clampBand(curTop, ratio, 'bottom');
            curTop = next.top;
            curBottom = next.bottom;
            statusEl.textContent = `${Math.round(curTop * 100)}% ~ ${Math.round(curBottom * 100)}%`;
            drawStretchPreviews();
          };

          const startDrag = (handleName) => (evt) => {
            if (evt && evt.button !== undefined && evt.button !== 0) return;
            evt.preventDefault?.();
            draggingHandle = handleName;
            try {
              const target = handleName === 'top' ? topLine : bottomLine;
              target.setPointerCapture && evt.pointerId !== undefined && target.setPointerCapture(evt.pointerId);
            } catch {}
            applyPointerY(evt);
          };

          const endDrag = () => {
            if (!draggingHandle) return;
            draggingHandle = null;
            sendPatch({ pet: { stretchBodyTop: curTop, stretchBodyBottom: curBottom } });
          };

          topLine.addEventListener('pointerdown', startDrag('top'));
          bottomLine.addEventListener('pointerdown', startDrag('bottom'));
          topLine.addEventListener('pointermove', applyPointerY);
          bottomLine.addEventListener('pointermove', applyPointerY);
          topLine.addEventListener('pointerup', endDrag);
          bottomLine.addEventListener('pointerup', endDrag);
          topLine.addEventListener('pointercancel', endDrag);
          bottomLine.addEventListener('pointercancel', endDrag);

          const onTestScale = () => {
            const v = Math.max(1, Math.min(3, Number(testRange.value) || 1));
            updateSliderVisual(testRange);
            testVal.textContent = `${v.toFixed(1)}x`;
            drawStretchPreviews();
          };
          testRange.addEventListener('input', onTestScale);
          testRange.addEventListener('change', onTestScale);

          resetBtn.addEventListener('click', () => {
            curTop = DEFAULT_TOP;
            curBottom = DEFAULT_BOTTOM;
            statusEl.textContent = `${Math.round(curTop * 100)}% ~ ${Math.round(curBottom * 100)}%`;
            drawStretchPreviews();
            sendPatch({ pet: { stretchBodyTop: null, stretchBodyBottom: null } });
          });

          refs.stretchMarksRow = row;
          refs.updateStretchPreviewUrl = updatePreviewUrl;
          refs.syncStretchBand = (topVal, bottomVal, spriteUrlVal, isPetHidden) => {
            if (!draggingHandle) {
              const next = clampBand(
                topVal !== null && topVal !== undefined ? topVal : DEFAULT_TOP,
                bottomVal !== null && bottomVal !== undefined ? bottomVal : DEFAULT_BOTTOM,
                'bottom'
              );
              curTop = next.top;
              curBottom = next.bottom;
            }
            row.hidden = Boolean(isPetHidden) || !String(spriteUrlVal || '').trim();
            updatePreviewUrl(spriteUrlVal);
            if (previewImgReady || typeof G.Image !== 'function') {
              statusEl.textContent = `${Math.round(curTop * 100)}% ~ ${Math.round(curBottom * 100)}%`;
            }
            drawStretchPreviews();
          };
        }

        {
          const r = makeRow('settings.markerSize.label', 'settings.markerSize.desc', {
            titleFallback: '配速标记尺寸',
            descFallback: '默认 12px，移动滑块调整配速标记大小，滑至最左端关闭配速标记显示。',
          });
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '4';
          range.max = '28';
          range.step = '1';
          range.value = '12';
          range.setAttribute('data-setting', 'pace-marker-size');
          const valEl = makeEl('span', 'pp-slider-val', '12px');
          const onMarkerSize = () => {
            const raw = Math.round(Number(range.value));
            const effective = raw <= 4 ? 0 : Math.max(5, raw);
            updateSliderVisual(range);
            valEl.textContent = effective <= 0 ? tr('settings.common.off', null, '关闭') : `${effective}px`;
            if (refs.paceMarkerImageRow) refs.paceMarkerImageRow.hidden = effective <= 0;
            sendPatch({ paceMarker: { sizePx: effective } });
          };
          const resetBtn = makeEl('button', 'pp-slider-reset');
          resetBtn.type = 'button';
          resetBtn.innerHTML = RESET_ICON_SVG;
          resetBtn.setAttribute('data-setting', 'pace-marker-size-reset');
          const updateMarkerResetTip = () => {
            const tip = tr('settings.common.resetDefault', null, '重置为默认');
            resetBtn.title = tip;
            resetBtn.setAttribute('aria-label', tip);
          };
          updateMarkerResetTip();
          i18nUpdaters.push(updateMarkerResetTip);
          resetBtn.addEventListener('click', () => {
            range.value = '12';
            onMarkerSize();
          });
          range.addEventListener('input', onMarkerSize);
          range.addEventListener('change', onMarkerSize);
          updateSliderVisual(range);
          refs.paceMarkerSizeInp = range;
          refs.paceMarkerSizeVal = valEl;
          refs.paceMarkerSizeResetBtn = resetBtn;
          wrap.appendChild(resetBtn);
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
        }

        {
          const row = makeEl('div', 'pp-row-col');
          row.setAttribute('data-setting', 'pace-marker-image-row');
          const info = makeEl('div', 'pp-info');
          info.appendChild(bindI18nText(makeEl('div', 'pp-label', ''), 'settings.markerImage.label', '自定义配速标记'));
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.markerImage.desc',
              '填写自定义的配速标记图片本地路径或 URL 链接，留空返回默认像素猫爪。'
            )
          );
          const inp = makeEl('input', 'pp-input pp-input-full');
          inp.type = 'text';
          bindI18nAttr(inp, 'placeholder', 'settings.markerImage.placeholder', '留空使用内置像素猫爪（支持本地路径或 URL）');
          inp.setAttribute('data-setting', 'pace-marker-image');
          const saveMarkerImg = () => sendPatch({ paceMarker: { imagePath: inp.value.trim() } });
          inp.addEventListener('blur', saveMarkerImg);
          inp.addEventListener('change', saveMarkerImg);
          inp.addEventListener('keydown', (e) => {
            if (e && e.key === 'Enter') {
              saveMarkerImg();
              inp.blur?.();
            }
          });
          refs.paceMarkerImageRow = row;
          refs.paceMarkerImageInp = inp;
          row.appendChild(info);
          row.appendChild(inp);
          card.appendChild(row);
        }

        inner.appendChild(group);
      }

      // 4. 配速算法
      {
        const { group, card } = makeGroup('settings.group.algorithm', { fallback: '配速算法' });

        {
          const r = makeRow('settings.fiveHourMode.label', 'settings.fiveHourMode.desc', {
            titleFallback: '5 小时跑道换算模式',
            descFallback:
              '5 小时限额与周限额的动态换算方法，使 5 小时跑道的配速标记以周限额余量（或最大余量）为准；选择独立模式后，无论剩余的 5 小时配额能否用尽周限额，都只以 5 小时限额总量来进行配速。',
          });
          refs.fiveModeSeg = makeSeg(
            [
              { value: 'smart', label: '智能换算', labelKey: 'settings.fiveHourMode.smart' },
              { value: 'independent', label: '独立模式', labelKey: 'settings.fiveHourMode.independent' },
            ],
            (v) => sendPatch({ fiveHourMode: v })
          );
          r.ctrl.appendChild(refs.fiveModeSeg.wrap);
          card.appendChild(r.row);
        }

        {
          const row = makeEl('div', 'pp-row-col');
          const info = makeEl('div', 'pp-info');
          info.appendChild(bindI18nText(makeEl('div', 'pp-label', ''), 'settings.calibration.label', '动态配速算法'));
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.calibration.desc',
              '观测各配额池的 5 小时限额与周限额的换算比例，样本收集需要至少 0.5% 周限额，样本不足时将使用默认比例换算。'
            )
          );

          const grid = makeEl('div', 'pp-cal-grid');
          const cardsWrap = makeEl('div', 'pp-cal-cards');

          const makePoolCard = (poolTitle) => {
            const c = makeEl('div', 'pp-cal-card');
            const head = makeEl('div', 'pp-cal-head');
            const nameEl = makeEl('span', 'pp-cal-name', poolTitle);
            const subEl = makeEl('span', 'pp-cal-sub', tr('settings.calibration.samples', { samples: 0, sumWk: '0.00' }, '已收集样本 0, 0.00%'));
            head.appendChild(nameEl);
            head.appendChild(subEl);
            const pillEl = makeEl('div', 'pp-cal-pill', tr('settings.calibration.collecting', null, '样本收集中…你是不是没有在工作！'));
            pillEl.setAttribute('data-empty', '1');
            c.appendChild(head);
            c.appendChild(pillEl);
            return { card: c, subEl, pillEl };
          };

          refs.calGemini = makePoolCard('Gemini');
          refs.calClaude = makePoolCard('Claude');
          cardsWrap.appendChild(refs.calGemini.card);
          cardsWrap.appendChild(refs.calClaude.card);

          const actions = makeEl('div', 'pp-cal-actions');
          const resetHold = makeHoldButton({
            label: '重置',
            labelKey: 'settings.calibration.reset',
            extraClass: 'pp-btn-danger-outline pp-cal-reset-btn',
            onTrigger: () => emit('reset_calibration', { poolId: '' }),
          });
          refs.resetCalBtn = resetHold.btn;
          actions.appendChild(resetHold.btn);

          grid.appendChild(cardsWrap);
          grid.appendChild(actions);

          row.appendChild(info);
          row.appendChild(grid);
          card.appendChild(row);
        }

        inner.appendChild(group);
      }

      // 5. 睡眠
      {
        const { group, card } = makeGroup('settings.group.sleep', { fallback: '睡眠' });
        refs.sleepDependentRows = [];

        {
          const row = makeEl('div', 'pp-row-col');
          const top = makeEl('div', 'pp-row-top');
          const info = makeEl('div', 'pp-info');
          info.appendChild(bindI18nText(makeEl('div', 'pp-label', ''), 'settings.sleepTime.label', '每日睡眠时间'));
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.sleepTime.desc',
              '睡眠时间将不作为配速参考依据，可以设置跨零点时间，关闭后会一起关闭睡眠算法和加班模式。'
            )
          );
          refs.sleepToggle = makeToggle((val) => {
            if (refs.sleepTimeRow) refs.sleepTimeRow.hidden = !val;
            for (let i = 0; i < refs.sleepDependentRows.length; i++) {
              refs.sleepDependentRows[i].hidden = !val;
            }
            sendPatch({ sleep: { enabled: val } });
          });
          top.appendChild(info);
          top.appendChild(refs.sleepToggle.el);

          const timeRow = makeEl('div', 'pp-time-row');
          timeRow.setAttribute('data-setting', 'sleep-time-row');
          const startInp = makeEl('input', 'pp-input pp-time-inp');
          startInp.type = 'time';
          startInp.addEventListener('change', () => sendPatch({ sleep: { start: startInp.value } }));
          const endInp = makeEl('input', 'pp-input pp-time-inp');
          endInp.type = 'time';
          endInp.addEventListener('change', () => sendPatch({ sleep: { end: endInp.value } }));
          refs.sleepTimeRow = timeRow;
          refs.sleepStartInp = startInp;
          refs.sleepEndInp = endInp;
          timeRow.appendChild(startInp);
          timeRow.appendChild(makeEl('span', 'pp-time-sep', '~'));
          timeRow.appendChild(endInp);

          row.appendChild(top);
          row.appendChild(timeRow);
          card.appendChild(row);
        }

        {
          const r = makeRow('settings.overtimeMode.label', 'settings.overtimeMode.desc', {
            titleFallback: '加班模式算法',
            descFallback:
              '加班开始后的扣除睡眠时间方法，用以计算配速：现在开加选项不会扣除加班前进入的睡眠时间；加一整晚选项则会将本轮睡眠时间全部扣除。',
          });
          r.row.setAttribute('data-setting', 'sleep-overtime-mode-row');
          refs.exemptSeg = makeSeg(
            [
              { value: 'from_activation', label: '现在开加', labelKey: 'settings.overtimeMode.fromActivation' },
              { value: 'full_night', label: '加一整晚', labelKey: 'settings.overtimeMode.fullNight' },
            ],
            (v) => sendPatch({ overtimeExemptMode: v })
          );
          r.ctrl.appendChild(refs.exemptSeg.wrap);
          card.appendChild(r.row);
          refs.sleepDependentRows.push(r.row);
        }

        {
          const r = makeRow('settings.endOvertime.label', 'settings.endOvertime.desc', {
            titleFallback: '结束加班',
            descFallback: '手动结束加班，然后开始睡觉！将会返还本轮剩余的睡眠时间。',
          });
          r.row.setAttribute('data-setting', 'sleep-end-overtime-row');
          const endOtHold = makeHoldButton({
            label: '下班！',
            labelKey: 'settings.endOvertime.btn',
            extraClass: 'pp-btn-danger-outline pp-overtime-btn',
            onTrigger: () => emit('end_overtime', { ts: Date.now() }),
          });
          endOtHold.btn.disabled = true;
          refs.endOtBtn = endOtHold.btn;
          r.ctrl.appendChild(endOtHold.btn);
          card.appendChild(r.row);
          refs.sleepDependentRows.push(r.row);
        }

        inner.appendChild(group);
      }

      // 5.5 绝好调时间
      {
        const { group, card } = makeGroup('settings.group.peakHours', { fallback: '绝好调时间' });
        group.setAttribute('data-setting-group', 'peak-hours');
        refs.peakDependentRows = [];
        refs.peakSlotsState = [];
        refs.peakSlotsSig = '';
        refs.peakTimeInputs = [];

        const clonePeakSlots = (list) =>
          (Array.isArray(list) ? list : []).map((s) => ({
            days: Array.isArray(s.days) ? s.days.slice() : [],
            start: String(s.start || '09:00'),
            end: String(s.end || '18:00'),
          }));

        const slotsWrap = makeEl('div', 'pp-peak-slots');
        slotsWrap.setAttribute('data-setting', 'peak-slots-wrap');
        slotsWrap.hidden = true;
        refs.peakSlotsWrap = slotsWrap;

        const addBtn = makeEl('button', 'pp-peak-add-btn', '+');
        addBtn.type = 'button';
        addBtn.setAttribute('data-setting', 'peak-add-slot');
        bindI18nAttr(addBtn, 'aria-label', 'settings.peakHours.addAria', '添加绝好调时间');
        refs.peakAddSlotBtn = addBtn;

        const commitPeakSlots = (nextSlots, { rerender = true } = {}) => {
          const cloned = clonePeakSlots(nextSlots);
          refs.peakSlotsState = cloned;
          refs.peakSlotsSig = JSON.stringify(cloned);
          if (rerender) renderPeakSlots();
          sendPatch({ peakHours: { slots: cloned } });
        };

        const renderPeakSlots = () => {
          while (slotsWrap.firstChild) {
            slotsWrap.removeChild(slotsWrap.firstChild);
          }
          refs.peakTimeInputs = [];
          const peakDayLabels = getPeakDayLabelsForCurrentLocale();
          const slots = refs.peakSlotsState;
          for (let idx = 0; idx < slots.length; idx++) {
            const slot = slots[idx];
            const slotRow = makeEl('div', 'pp-peak-slot-row');
            slotRow.setAttribute('data-setting', 'peak-slot-row');
            slotRow.setAttribute('data-slot-index', String(idx));

            const daysWrap = makeEl('div', 'pp-peak-days');
            const activeSet = new Set(Array.isArray(slot.days) ? slot.days : []);
            for (let d = 0; d < peakDayLabels.length; d++) {
              const dayBtn = makeEl('button', 'pp-peak-day-btn', peakDayLabels[d]);
              dayBtn.type = 'button';
              dayBtn.setAttribute('data-setting', 'peak-slot-day');
              dayBtn.setAttribute('data-day', String(d));
              const isAct = activeSet.has(d);
              dayBtn.setAttribute('data-active', isAct ? '1' : '0');
              dayBtn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
              dayBtn.addEventListener('click', () => {
                const next = clonePeakSlots(refs.peakSlotsState);
                if (!next[idx]) return;
                const set = new Set(next[idx].days);
                if (set.has(d)) set.delete(d);
                else set.add(d);
                next[idx].days = Array.from(set).sort((a, b) => a - b);
                const nowAct = set.has(d);
                dayBtn.setAttribute('data-active', nowAct ? '1' : '0');
                dayBtn.setAttribute('aria-pressed', nowAct ? 'true' : 'false');
                commitPeakSlots(next, { rerender: false });
              });
              daysWrap.appendChild(dayBtn);
            }

            const timeGroup = makeEl('div', 'pp-peak-time-group');
            const startInp = makeEl('input', 'pp-input pp-time-inp');
            startInp.type = 'time';
            startInp.value = slot.start || '09:00';
            startInp.setAttribute('data-setting', 'peak-slot-start');
            startInp.addEventListener('change', () => {
              const next = clonePeakSlots(refs.peakSlotsState);
              if (!next[idx]) return;
              next[idx].start = startInp.value || '09:00';
              commitPeakSlots(next, { rerender: false });
            });

            const endInp = makeEl('input', 'pp-input pp-time-inp');
            endInp.type = 'time';
            endInp.value = slot.end || '18:00';
            endInp.setAttribute('data-setting', 'peak-slot-end');
            endInp.addEventListener('change', () => {
              const next = clonePeakSlots(refs.peakSlotsState);
              if (!next[idx]) return;
              next[idx].end = endInp.value || '18:00';
              commitPeakSlots(next, { rerender: false });
            });

            refs.peakTimeInputs.push(startInp, endInp);

            const delBtn = makeEl('button', 'pp-peak-del-btn', '×');
            delBtn.type = 'button';
            delBtn.setAttribute('data-setting', 'peak-slot-remove');
            delBtn.setAttribute('aria-label', tr('settings.peakHours.deleteAria', null, '删除此绝好调时间段'));
            delBtn.addEventListener('click', () => {
              const next = clonePeakSlots(refs.peakSlotsState);
              next.splice(idx, 1);
              commitPeakSlots(next, { rerender: true });
            });

            timeGroup.appendChild(startInp);
            timeGroup.appendChild(makeEl('span', 'pp-time-sep', '~'));
            timeGroup.appendChild(endInp);
            timeGroup.appendChild(delBtn);

            slotRow.appendChild(daysWrap);
            slotRow.appendChild(timeGroup);
            slotsWrap.appendChild(slotRow);
          }

          addBtn.disabled = slots.length >= 24;
          slotsWrap.appendChild(addBtn);
        };

        addBtn.addEventListener('click', () => {
          if (refs.peakSlotsState.length >= 24) return;
          const next = clonePeakSlots(refs.peakSlotsState);
          next.push({ days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' });
          commitPeakSlots(next, { rerender: true });
        });

        refs.renderPeakSlots = renderPeakSlots;
        renderPeakSlots();

        {
          const row = makeEl('div', 'pp-row-col');
          const top = makeEl('div', 'pp-row-top');
          const info = makeEl('div', 'pp-info');
          info.appendChild(bindI18nText(makeEl('div', 'pp-label', ''), 'settings.peakHours.label', '绝好调时间'));
          info.appendChild(
            bindI18nText(
              makeEl('div', 'pp-desc', ''),
              'settings.peakHours.desc',
              '设置每天的绝好调工作时间，配速算法将给这段时间分配可自定义的更多额度。'
            )
          );
          refs.peakToggle = makeToggle((val) => {
            if (refs.peakSlotsWrap) refs.peakSlotsWrap.hidden = !val;
            for (let i = 0; i < refs.peakDependentRows.length; i++) {
              refs.peakDependentRows[i].hidden = !val;
            }
            sendPatch({ peakHours: { enabled: val } });
          });
          refs.peakToggle.el.setAttribute('data-setting', 'peak-hours-toggle');
          top.appendChild(info);
          top.appendChild(refs.peakToggle.el);

          row.appendChild(top);
          row.appendChild(slotsWrap);
          card.appendChild(row);
        }

        {
          const r = makeRow('settings.peakHours.quotaShare.label', 'settings.peakHours.quotaShare.desc', {
            titleFallback: '额度分配',
            descFallback: '给绝好调时间分配的额度总量。',
          });
          r.row.setAttribute('data-setting', 'peak-quota-share-row');
          const wrap = makeEl('div', 'pp-slider-wrap');
          const range = makeEl('input', 'pp-range');
          range.type = 'range';
          range.min = '0';
          range.max = '100';
          range.step = '1';
          range.value = '50';
          range.setAttribute('data-setting', 'peak-quota-share');
          const valEl = makeEl('span', 'pp-slider-val', '50%');
          const onPeakShare = () => {
            const v = Math.round(Number(range.value));
            updateSliderVisual(range);
            valEl.textContent = `${v}%`;
            sendPatch({ peakHours: { quotaSharePct: v } });
          };
          range.addEventListener('input', onPeakShare);
          range.addEventListener('change', onPeakShare);
          updateSliderVisual(range);
          refs.peakQuotaShareInp = range;
          refs.peakQuotaShareVal = valEl;
          wrap.appendChild(range);
          wrap.appendChild(valEl);
          r.ctrl.appendChild(wrap);
          card.appendChild(r.row);
          refs.peakDependentRows.push(r.row);
        }

        inner.appendChild(group);
      }

      // 6. 版本更新
      {
        const { group, card } = makeGroup('settings.group.updater', { fallback: '版本更新' });

        {
          const r = makeRow('settings.autoUpdate.label', 'settings.autoUpdate.desc', {
            titleFallback: '自动更新',
            descFallback: '在启动时进行更新静默检查，当前版本 <v0.1.0>。',
          });
          refs.autoUpdateDescEl = r.info.querySelector('.pp-desc') || r.info.lastChild;
          refs.autoCheckToggle = makeToggle((val) => {
            if (refs.repoRow) refs.repoRow.hidden = !val;
            sendPatch({ updater: { autoCheckOnStartup: val } });
          });
          r.ctrl.appendChild(refs.autoCheckToggle.el);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.repo.label', 'settings.repo.desc', {
            titleFallback: 'GitHub 仓库配置',
            descFallback: '更新源设置，自动更新时会拉取 Release 发布包。',
          });
          r.row.setAttribute('data-setting', 'updater-repo-row');
          const repoInp = makeEl('input', 'pp-input pp-input-repo');
          repoInp.type = 'text';
          bindI18nAttr(repoInp, 'placeholder', 'settings.repo.placeholder', '例如：L1keyneko/agy-paw-pace');
          const saveRepo = () => sendPatch({ updater: { repo: repoInp.value.trim() } });
          repoInp.addEventListener('blur', saveRepo);
          repoInp.addEventListener('change', saveRepo);
          repoInp.addEventListener('keydown', (e) => {
            if (e && e.key === 'Enter') {
              saveRepo();
              repoInp.blur?.();
            }
          });
          refs.repoRow = r.row;
          refs.repoInp = repoInp;
          r.ctrl.appendChild(repoInp);
          card.appendChild(r.row);
        }

        {
          const r = makeRow('settings.shortcut.label', 'settings.shortcut.desc', {
            titleFallback: '快捷方式 CDP 参数守护',
            descFallback: '维护桌面、开始菜单、任务栏中快捷方式的参数，含参启动才能正常使用自定义插件。',
          });
          r.row.setAttribute('data-setting', 'updater-shortcut-row');
          const scHint = makeEl('div', 'pp-status-hint', '');
          scHint.hidden = true;
          r.info.appendChild(scHint);
          refs.shortcutHintEl = scHint;

          const fixBtn = makeEl('button', 'pp-btn', '');
          bindI18nText(fixBtn, 'settings.shortcut.btn', '修复快捷方式');
          fixBtn.type = 'button';
          fixBtn.addEventListener('click', () => emit('guard_shortcuts', { dryRun: false }));
          r.ctrl.appendChild(fixBtn);
          card.appendChild(r.row);
        }

        inner.appendChild(group);
      }

      // 7. 危险区域
      {
        const { group, card } = makeGroup('settings.group.danger', { danger: true, fallback: '危险区域' });
        const r = makeRow('settings.delete.label', 'settings.delete.desc', {
          titleFallback: '删除插件',
          descFallback: '删除本插件和用户设置……有问题的话请在 issue 中填写下反馈喵！谢谢使用喵！',
        });
        const delBtn = makeEl('button', 'pp-btn pp-btn-danger-solid', '');
        bindI18nText(delBtn, 'settings.delete.btn', '删除插件');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => setDeleteModalOpen(true));
        r.ctrl.appendChild(delBtn);
        card.appendChild(r.row);
        inner.appendChild(group);
      }

      // 二次确认删除弹窗
      const backdrop = makeEl('div', 'pp-modal-backdrop');
      backdrop.hidden = true;
      backdrop.addEventListener('click', (e) => {
        if (e && e.target === backdrop) setDeleteModalOpen(false);
      });
      const modal = makeEl('div', 'pp-modal');
      modal.setAttribute('role', 'alertdialog');
      modal.setAttribute('aria-modal', 'true');
      modal.appendChild(bindI18nText(makeEl('h3', 'pp-modal-title', ''), 'settings.delete.modalTitle', '删除插件'));
      modal.appendChild(
        bindI18nText(
          makeEl('p', 'pp-modal-body', ''),
          'settings.delete.modalBody',
          '确定要删除插件 Paw Pace 吗？这将同时删除此插件的目录和自定义内容。'
        )
      );
      const modalActions = makeEl('div', 'pp-modal-actions');
      const cancelBtn = makeEl('button', 'pp-btn', '');
      bindI18nText(cancelBtn, 'settings.delete.cancel', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => setDeleteModalOpen(false));
      const confirmBtn = makeEl('button', 'pp-btn pp-btn-danger-solid', '');
      bindI18nText(confirmBtn, 'settings.delete.confirm', '删除插件');
      confirmBtn.type = 'button';
      confirmBtn.addEventListener('click', () => {
        setDeleteModalOpen(false);
        emit('uninstall_plugin', {});
      });
      modalActions.appendChild(cancelBtn);
      modalActions.appendChild(confirmBtn);
      modal.appendChild(modalActions);
      backdrop.appendChild(modal);
      pageEl.appendChild(backdrop);

      refs.deleteModalBackdrop = backdrop;
      refs.deleteConfirmBtn = confirmBtn;
      refs.deleteCancelBtn = cancelBtn;

      pageEl.addEventListener('click', () => closeAllDropdowns());
      if (typeof document.addEventListener === 'function') {
        document.addEventListener('keydown', onModalKeyDown, true);
        document.addEventListener('click', onDocumentClickCloseDropdowns);
      }
    }

    function syncNativeNavStyles(layout) {
      if (typeof getComputedStyle !== 'function') return;
      try {
        // 1. 继承原生大类标题与入口项的字体、颜色、圆角和内边距
        let refTitleCs = null;
        let refBtnCs = null;
        if (navTitleEl && layout.referenceGroupTitleEl) {
          refTitleCs = getComputedStyle(layout.referenceGroupTitleEl);
          if (refTitleCs) {
            if (refTitleCs.fontFamily) navTitleEl.style.fontFamily = refTitleCs.fontFamily;
            if (refTitleCs.fontSize) navTitleEl.style.fontSize = refTitleCs.fontSize;
            if (refTitleCs.fontWeight) navTitleEl.style.fontWeight = refTitleCs.fontWeight;
            if (refTitleCs.lineHeight) navTitleEl.style.lineHeight = refTitleCs.lineHeight;
            if (refTitleCs.letterSpacing) navTitleEl.style.letterSpacing = refTitleCs.letterSpacing;
            if (refTitleCs.color) navTitleEl.style.color = refTitleCs.color;
            if (refTitleCs.paddingTop) navTitleEl.style.paddingTop = refTitleCs.paddingTop;
            if (refTitleCs.paddingBottom) navTitleEl.style.paddingBottom = refTitleCs.paddingBottom;
          }
        }
        if (navBtnEl && layout.appearanceBtn) {
          refBtnCs = getComputedStyle(layout.appearanceBtn);
          if (refBtnCs) {
            if (refBtnCs.fontFamily) navBtnEl.style.fontFamily = refBtnCs.fontFamily;
            if (refBtnCs.fontSize) navBtnEl.style.fontSize = refBtnCs.fontSize;
            if (refBtnCs.lineHeight) navBtnEl.style.lineHeight = refBtnCs.lineHeight;
            if (refBtnCs.paddingLeft) navBtnEl.style.paddingLeft = refBtnCs.paddingLeft;
            if (refBtnCs.paddingRight) navBtnEl.style.paddingRight = refBtnCs.paddingRight;
            if (refBtnCs.paddingTop) navBtnEl.style.paddingTop = refBtnCs.paddingTop;
            if (refBtnCs.paddingBottom) navBtnEl.style.paddingBottom = refBtnCs.paddingBottom;
            if (refBtnCs.borderRadius) navBtnEl.style.borderRadius = refBtnCs.borderRadius;
          }
        }

        // 2. 基于真实 BoundingClientRect 进行 0px 像素级水平对齐（消除嵌套容器 padding 偏差）
        if (
          navGroupEl &&
          navGroupEl.parentNode &&
          layout.appearanceBtn &&
          typeof navGroupEl.parentNode.getBoundingClientRect === 'function' &&
          typeof layout.appearanceBtn.getBoundingClientRect === 'function'
        ) {
          const parentEl = navGroupEl.parentNode;
          const parentRect = parentEl.getBoundingClientRect();
          const parentCs = getComputedStyle(parentEl);
          const parentPadL = parseFloat(parentCs && parentCs.paddingLeft) || 0;
          const parentPadR = parseFloat(parentCs && parentCs.paddingRight) || 0;
          const contentLeft = parentRect.left + parentPadL;
          const contentRight = parentRect.right - parentPadR;

          const btnRect = layout.appearanceBtn.getBoundingClientRect();
          if (btnRect.width > 0 && parentRect.width > 0) {
            const deltaL = Math.round(btnRect.left - contentLeft);
            const deltaR = Math.round(contentRight - btnRect.right);
            navGroupEl.style.marginLeft = `${deltaL}px`;
            navGroupEl.style.marginRight = `${deltaR}px`;

            if (navTitleEl && layout.referenceGroupTitleEl && typeof layout.referenceGroupTitleEl.getBoundingClientRect === 'function') {
              const titleRect = layout.referenceGroupTitleEl.getBoundingClientRect();
              const refTitlePadL = parseFloat(refTitleCs && refTitleCs.paddingLeft) || 0;
              const titleTextLeft = titleRect.left + refTitlePadL;
              const desiredTitlePadL = Math.max(0, Math.round(titleTextLeft - btnRect.left));
              navTitleEl.style.paddingLeft = `${desiredTitlePadL}px`;
            } else if (navTitleEl && refBtnCs && refBtnCs.paddingLeft) {
              navTitleEl.style.paddingLeft = refBtnCs.paddingLeft;
            }
          }
        }
      } catch {}
    }

    function ensureNavGroup() {
      if (navGroupEl) return navGroupEl;
      navGroupEl = document.createElement('div');
      navGroupEl.id = SETTINGS_NAV_GROUP_ID;
      applyNoI18n(navGroupEl);

      navTitleEl = document.createElement('div');
      navTitleEl.className = 'pp-nav-group-title';
      navTitleEl.textContent = 'Plugins';
      navGroupEl.appendChild(navTitleEl);

      navBtnEl = document.createElement('button');
      navBtnEl.id = SETTINGS_NAV_BTN_ID;
      navBtnEl.type = 'button';
      navBtnEl.textContent = 'Paw Pace';
      navBtnEl.setAttribute('data-active', '0');
      navBtnEl.setAttribute('aria-selected', 'false');
      navBtnEl.addEventListener('click', (e) => {
        e.preventDefault?.();
        e.stopPropagation?.();
        setSidebarActive(true);
      });
      navGroupEl.appendChild(navBtnEl);
      return navGroupEl;
    }

    function detachSidebarBinding() {
      if (boundSidebarEl && typeof boundSidebarEl.removeEventListener === 'function') {
        try {
          boundSidebarEl.removeEventListener('click', onSidebarClickCapture, true);
          boundSidebarEl.removeAttribute?.('data-pp-nav-active');
        } catch {}
      }
      boundSidebarEl = null;
      if (savedContentPosition && savedContentPosition.el && savedContentPosition.el.style) {
        savedContentPosition.el.style.position = savedContentPosition.prev;
      }
      savedContentPosition = null;
      if (navGroupEl && navGroupEl.parentNode) {
        navGroupEl.parentNode.removeChild(navGroupEl);
      }
    }

    function mountIntoLayout(layout) {
      if (!secEl) buildDom();

      const existing = document.getElementById(SETTINGS_SECTION_ID);
      if (existing && existing !== secEl && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }

      if (layout.mode === 'sidebar') {
        ensureSidebarHelperStyle(document);
        ensureNavGroup();
        navGroupEl.setAttribute('data-theme', latestTheme);

        if (boundSidebarEl !== layout.sidebarEl) {
          detachSidebarBinding();
          boundSidebarEl = layout.sidebarEl;
          sidebarActive = false;
          if (typeof boundSidebarEl.addEventListener === 'function') {
            boundSidebarEl.addEventListener('click', onSidebarClickCapture, true);
          }
        }

        // 优先将 Plugins 分组插入到 Not in Project 大类正下方；找不到时回退到 Give Feedback 上方或侧栏列表末尾
        if (layout.insertContainerEl && layout.insertAfterEl && layout.insertAfterEl.parentNode === layout.insertContainerEl) {
          const nextSib = layout.insertAfterEl.nextSibling || null;
          if (navGroupEl.parentNode !== layout.insertContainerEl || navGroupEl.previousSibling !== layout.insertAfterEl) {
            if (nextSib && typeof layout.insertContainerEl.insertBefore === 'function') {
              layout.insertContainerEl.insertBefore(navGroupEl, nextSib);
            } else {
              layout.insertContainerEl.appendChild(navGroupEl);
            }
          }
        } else if (layout.bottomAnchorEl && layout.bottomAnchorEl.parentNode === layout.sidebarEl) {
          if (navGroupEl.parentNode !== layout.sidebarEl) {
            layout.sidebarEl.insertBefore(navGroupEl, layout.bottomAnchorEl);
          }
        } else {
          const hostNav = layout.navListEl || layout.sidebarEl;
          if (navGroupEl.parentNode !== hostNav) {
            hostNav.appendChild(navGroupEl);
          }
        }
        syncNativeNavStyles(layout);

        // 在右侧内容容器挂载零侵入覆层，不改动任何宿主 React 子节点
        if (secEl.parentNode !== layout.contentEl) {
          if (savedContentPosition && savedContentPosition.el !== layout.contentEl) {
            savedContentPosition.el.style.position = savedContentPosition.prev;
            savedContentPosition = null;
          }
          const cs = typeof getComputedStyle === 'function' ? getComputedStyle(layout.contentEl) : null;
          if (!cs || cs.position === 'static') {
            savedContentPosition = {
              el: layout.contentEl,
              prev: (layout.contentEl.style && layout.contentEl.style.position) || '',
            };
            if (layout.contentEl.style) layout.contentEl.style.position = 'relative';
          }
          secEl.style.position = 'absolute';
          secEl.style.inset = '0';
          secEl.style.zIndex = '40';
          secEl.style.overflowY = 'auto';
          secEl.style.display = sidebarActive ? 'block' : 'none';
          layout.contentEl.appendChild(secEl);
        }

        pageEl.setAttribute('data-mode', 'sidebar');
        setSidebarActive(sidebarActive);
      } else if (layout.mode === 'standalone') {
        detachSidebarBinding();
        sidebarActive = false;
        secEl.style.position = '';
        secEl.style.inset = '';
        secEl.style.zIndex = '';
        secEl.style.overflowY = '';
        secEl.style.display = 'block';
        pageEl.setAttribute('data-mode', 'standalone');
        if (secEl.parentNode !== layout.panelEl) {
          layout.panelEl.appendChild(secEl);
        }
      } else {
        // 降级回内联模式（无侧边栏时直接追加到 Appearance 面板底部）
        detachSidebarBinding();
        sidebarActive = false;
        secEl.style.position = '';
        secEl.style.inset = '';
        secEl.style.zIndex = '';
        secEl.style.overflowY = '';
        secEl.style.display = 'block';
        pageEl.setAttribute('data-mode', 'inline');
        if (secEl.parentNode !== layout.panelEl) {
          layout.panelEl.appendChild(secEl);
        }
      }

      currentLayout = layout;
    }

    function toSpeedTier(val, fallback = 1) {
      const n = Number(val);
      const eff = Number.isFinite(n) && n > 0 ? n : fallback;
      if (eff <= 0.75) return '0.5';
      if (eff <= 1.25) return '1';
      return '1.5';
    }

    function updateCalCard(cardRef, poolData) {
      if (!cardRef) return;
      const p = poolData || {};
      const samples = Number(p.sampleCount || 0);
      const sumWk = Number(p.sumDeltaWeekPct || 0).toFixed(2);
      cardRef.subEl.textContent = tr(
        'settings.calibration.samples',
        { samples, sumWk },
        `已收集样本 ${samples}, ${sumWk}%`
      );
      if (p.status === 'calibrated' && Number.isFinite(p.k) && p.k > 0) {
        cardRef.pillEl.textContent = tr(
          'settings.calibration.ratio',
          { k: p.k.toFixed(2) },
          `1% 周限额 = ${p.k.toFixed(2)}% 5 小时限额`
        );
        cardRef.pillEl.setAttribute('data-empty', '0');
      } else {
        cardRef.pillEl.textContent = tr(
          'settings.calibration.collecting',
          null,
          '样本收集中…你是不是没有在工作！'
        );
        cardRef.pillEl.setAttribute('data-empty', '1');
      }
    }

    function sync(state, { theme = 'dark' } = {}) {
      if (state) latestState = state;
      latestTheme = theme === 'light' ? 'light' : 'dark';

      const layout = container
        ? { mode: 'standalone', panelEl: container }
        : findSettingsLayout(document);
      if (!layout) {
        if (boundSidebarEl) {
          detachSidebarBinding();
          sidebarActive = false;
          currentLayout = null;
        }
        return false;
      }

      mountIntoLayout(layout);

      pageEl.setAttribute('data-theme', latestTheme);
      if (navGroupEl) navGroupEl.setAttribute('data-theme', latestTheme);
      pageEl.style.setProperty('--pp-follow-track', latestTheme === 'light' ? '#2563EB' : '#3B82F6');

      const cfg = (latestState && latestState.config) || {};
      const nextLocale = resolveLocale(cfg.locale);
      if (nextLocale !== latestLocale) {
        latestLocale = nextLocale;
        applyLocale();
      }
      if (refs.localeDd) refs.localeDd.setValue(latestLocale);

      const ver = (latestState && latestState.version) || '0.1.0';
      const displayVer = String(ver).startsWith('v') ? String(ver) : `v${ver}`;
      refs.verBadge.textContent = displayVer;

      refs.enabledToggle.setChecked(cfg.enabled !== false);

      const th = cfg.theme || {};
      const scheme = th.colorScheme || 'follow_theme';
      refs.colorSchemeDd.setValue(scheme);
      const pillMode =
        cfg.statusPillMode === 'off' || cfg.statusPillMode === 'compact' || cfg.statusPillMode === 'full'
          ? cfg.statusPillMode
          : cfg.showStatusPill === false
            ? 'off'
            : 'full';
      refs.statusPillModeSeg.setActive(pillMode);

      const compactOpVal = Number.isFinite(Number(th.compactBarOpacity)) ? Number(th.compactBarOpacity) : 0.75;
      if (!isNodeFocused(refs.compactOpacityInp)) {
        refs.compactOpacityInp.value = String(compactOpVal);
        updateSliderVisual(refs.compactOpacityInp);
      }
      refs.compactOpacityVal.textContent = `${Math.round(compactOpVal * 100)}%`;

      refs.dirSeg.setActive(cfg.barDirection === 'right_aligned' ? 'right_aligned' : 'standard');

      const lowPct = Number.isFinite(Number(cfg.lowQuotaThresholdPct))
        ? Math.min(50, Math.max(0, Math.round(Number(cfg.lowQuotaThresholdPct))))
        : 10;
      if (!isNodeFocused(refs.lowPctInp)) {
        refs.lowPctInp.value = String(lowPct);
        updateSliderVisual(refs.lowPctInp);
      }
      refs.lowPctVal.textContent = lowPct <= 0 ? tr('settings.common.off', null, '关闭') : `${lowPct}%`;

      refs.powerSaveToggle.setChecked(cfg.powerSaveMode === true);

      const tb = cfg.timeBar || {};
      const tbEnabled = tb.enabled !== false;
      const tbCustomEnabled = tb.customColorEnabled === true;
      const tbCustomColor =
        typeof tb.customColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(tb.customColor.trim())
          ? tb.customColor.trim().toUpperCase()
          : '#C7C2E9';
      const schemeOpt =
        COLOR_SCHEME_OPTIONS.find((item) => item.value === scheme) || COLOR_SCHEME_OPTIONS[0];
      const schemeTimeSwatch = (schemeOpt && schemeOpt.swatches && schemeOpt.swatches[3]) || '#3B82F6';
      const schemeTimeHex =
        /^#[0-9a-fA-F]{6}$/.test(schemeTimeSwatch)
          ? schemeTimeSwatch
          : latestTheme === 'light'
            ? '#2563EB'
            : '#3B82F6';

      refs.timeBarEnabledToggle.setChecked(tbEnabled);
      for (let i = 0; i < refs.timeBarDependentRows.length; i++) {
        refs.timeBarDependentRows[i].hidden = !tbEnabled;
        refs.timeBarDependentRows[i].setAttribute('data-disabled', tbEnabled ? '0' : '1');
      }

      refs.timeBarSyncToggle.setChecked(tb.syncWithQuotaBar === true);
      refs.timeBarSyncToggle.el.disabled = !tbEnabled;

      refs.timeBarColorToggle.setChecked(tbCustomEnabled);
      refs.timeBarColorToggle.el.disabled = !tbEnabled;
      const canPickColor = tbEnabled && tbCustomEnabled;
      refs.timeBarColorSwatch.setAttribute('data-disabled', canPickColor ? '0' : '1');
      refs.timeBarColorSwatch.style.background = tbCustomEnabled ? tbCustomColor : schemeTimeSwatch;
      refs.timeBarColorInp.disabled = !canPickColor;
      if (!isNodeFocused(refs.timeBarColorInp)) {
        refs.timeBarColorInp.value = tbCustomEnabled ? tbCustomColor : schemeTimeHex;
      }

      const tbOpVal = Number.isFinite(Number(tb.opacity)) ? Math.min(1, Math.max(0, Number(tb.opacity))) : 0;
      refs.timeBarOpacityInp.disabled = !tbEnabled;
      if (!isNodeFocused(refs.timeBarOpacityInp)) {
        refs.timeBarOpacityInp.value = String(tbOpVal);
        updateSliderVisual(refs.timeBarOpacityInp);
      }
      refs.timeBarOpacityVal.textContent = `${Math.round(tbOpVal * 100)}%`;

      const tbDynMode =
        tb.dynamicColorMode === 'status' || tb.dynamicColorMode === 'time' ? tb.dynamicColorMode : 'off';
      refs.timeBarDynamicSeg.setActive(tbDynMode);
      const dynBtns = refs.timeBarDynamicSeg.wrap.querySelectorAll('button');
      for (let i = 0; i < dynBtns.length; i++) {
        dynBtns[i].disabled = !tbEnabled;
      }

      const tbAlertPct = Number.isFinite(Number(tb.alertThresholdPct))
        ? Math.min(50, Math.max(0, Math.round(Number(tb.alertThresholdPct))))
        : 10;
      refs.timeBarAlertInp.disabled = !tbEnabled;
      if (!isNodeFocused(refs.timeBarAlertInp)) {
        refs.timeBarAlertInp.value = String(tbAlertPct);
        updateSliderVisual(refs.timeBarAlertInp);
      }
      refs.timeBarAlertVal.textContent =
        tbAlertPct <= 0 ? tr('settings.common.off', null, '关闭') : `${tbAlertPct}%`;

      const rawBubbleSec = cfg.bubble && cfg.bubble.autoCloseSec;
      const bubbleSec = rawBubbleSec === undefined || rawBubbleSec === null ? 5 : Number(rawBubbleSec);
      if (!isNodeFocused(refs.bubbleAutoCloseInp)) refs.bubbleAutoCloseInp.value = String(bubbleSec);

      refs.hoverExpandDd.setValue(toSpeedTier(cfg.hoverExpandSec, 1));
      refs.autoHideDd.setValue(toSpeedTier(cfg.autoHideSec, 1));
      const rawSoundVolume = Number(cfg.soundVolume);
      const soundVolume = Number.isFinite(rawSoundVolume)
        ? Math.min(100, Math.max(0, Math.round(rawSoundVolume)))
        : 60;
      if (!isNodeFocused(refs.soundVolumeInp)) {
        refs.soundVolumeInp.value = String(soundVolume);
        updateSliderVisual(refs.soundVolumeInp);
      }
      refs.soundVolumeVal.textContent =
        soundVolume <= 0 ? tr('settings.common.off', null, '关闭') : `${soundVolume}%`;
      refs.resetSparklesToggle.setChecked(cfg.resetSparklesEnabled !== false);
      refs.burnForecastToggle.setChecked(cfg.burnForecastEnabled !== false);

      const pet = cfg.pet || {};
      const rawPetSize = Number(pet.sizePx);
      const petSize = !Number.isFinite(rawPetSize)
        ? 32
        : rawPetSize <= 0
          ? 0
          : Math.min(72, Math.max(20, Math.round(rawPetSize)));
      if (!isNodeFocused(refs.petSizeInp)) {
        refs.petSizeInp.value = String(petSize <= 0 ? 18 : petSize);
        updateSliderVisual(refs.petSizeInp);
      }
      refs.petSizeVal.textContent = petSize <= 0 ? tr('settings.common.off', null, '关闭') : `${petSize}px`;
      if (refs.spritePathRow) refs.spritePathRow.hidden = petSize <= 0;
      if (!isNodeFocused(refs.spritePathInp)) refs.spritePathInp.value = String(pet.spritePath || '');
      if (refs.syncStretchBand) {
        refs.syncStretchBand(pet.stretchBodyTop, pet.stretchBodyBottom, String(pet.spritePath || ''), petSize <= 0);
      }

      const pm = cfg.paceMarker || {};
      const rawPmSize = Number(pm.sizePx);
      const pmSize = !Number.isFinite(rawPmSize)
        ? 12
        : rawPmSize <= 0
          ? 0
          : Math.min(28, Math.max(5, Math.round(rawPmSize)));
      if (!isNodeFocused(refs.paceMarkerSizeInp)) {
        refs.paceMarkerSizeInp.value = String(pmSize <= 0 ? 4 : pmSize);
        updateSliderVisual(refs.paceMarkerSizeInp);
      }
      refs.paceMarkerSizeVal.textContent = pmSize <= 0 ? tr('settings.common.off', null, '关闭') : `${pmSize}px`;
      if (refs.paceMarkerImageRow) refs.paceMarkerImageRow.hidden = pmSize <= 0;
      if (!isNodeFocused(refs.paceMarkerImageInp)) {
        refs.paceMarkerImageInp.value = String(pm.imagePath || '');
      }

      refs.fiveModeSeg.setActive(cfg.fiveHourMode === 'independent' ? 'independent' : 'smart');

      const calPools = (latestState && latestState.calibration && latestState.calibration.pools) || {};
      updateCalCard(refs.calGemini, calPools.gemini);
      updateCalCard(refs.calClaude, calPools.claude);

      const sleep = cfg.sleep || {};
      const sleepEnabled = sleep.enabled !== false;
      refs.sleepToggle.setChecked(sleepEnabled);
      if (refs.sleepTimeRow) refs.sleepTimeRow.hidden = !sleepEnabled;
      for (let i = 0; i < refs.sleepDependentRows.length; i++) {
        refs.sleepDependentRows[i].hidden = !sleepEnabled;
      }
      refs.sleepStartInp.disabled = !sleepEnabled;
      refs.sleepEndInp.disabled = !sleepEnabled;
      if (!isNodeFocused(refs.sleepStartInp)) refs.sleepStartInp.value = sleep.start || '00:00';
      if (!isNodeFocused(refs.sleepEndInp)) refs.sleepEndInp.value = sleep.end || '08:00';

      refs.exemptSeg.setActive(cfg.overtimeExemptMode === 'full_night' ? 'full_night' : 'from_activation');

      const otActive = Boolean(
        latestState &&
          latestState.overtimeState &&
          latestState.overtimeState.overtime &&
          latestState.overtimeState.overtime.active
      );
      refs.endOtBtn.disabled = !otActive;

      const peak = cfg.peakHours || {};
      const peakEnabled = Boolean(peak.enabled);
      refs.peakToggle.setChecked(peakEnabled);
      if (refs.peakSlotsWrap) refs.peakSlotsWrap.hidden = !peakEnabled;
      for (let i = 0; i < refs.peakDependentRows.length; i++) {
        refs.peakDependentRows[i].hidden = !peakEnabled;
      }
      const nextPeakSlots = Array.isArray(peak.slots)
        ? peak.slots.map((s) => ({
            days: Array.isArray(s.days) ? s.days.slice() : [],
            start: String(s.start || '09:00'),
            end: String(s.end || '18:00'),
          }))
        : [];
      const nextPeakSig = JSON.stringify(nextPeakSlots);
      const anyPeakInputFocused = (refs.peakTimeInputs || []).some((inp) => isNodeFocused(inp));
      if (nextPeakSig !== refs.peakSlotsSig && !anyPeakInputFocused) {
        refs.peakSlotsState = nextPeakSlots;
        refs.peakSlotsSig = nextPeakSig;
        if (typeof refs.renderPeakSlots === 'function') refs.renderPeakSlots();
      }
      const peakShare = Number.isFinite(Number(peak.quotaSharePct))
        ? Math.round(Math.min(100, Math.max(0, Number(peak.quotaSharePct))))
        : 50;
      if (!isNodeFocused(refs.peakQuotaShareInp)) {
        refs.peakQuotaShareInp.value = String(peakShare);
        updateSliderVisual(refs.peakQuotaShareInp);
      }
      refs.peakQuotaShareVal.textContent = `${peakShare}%`;

      const upd = cfg.updater || {};
      const autoUpdateEnabled = upd.autoCheckOnStartup !== false;
      refs.autoUpdateDescEl.textContent = tr(
        'settings.autoUpdate.desc',
        { ver: displayVer },
        `在启动时进行更新静默检查，当前版本 ${displayVer}。`
      );
      refs.autoCheckToggle.setChecked(autoUpdateEnabled);
      if (refs.repoRow) refs.repoRow.hidden = !autoUpdateEnabled;
      if (!isNodeFocused(refs.repoInp)) refs.repoInp.value = String(upd.repo || '');

      const sc = latestState && latestState.shortcutStatus;
      if (sc && refs.shortcutHintEl) {
        const patchedCount = Array.isArray(sc.patched) ? sc.patched.length : 0;
        const okCount = Array.isArray(sc.alreadyOk) ? sc.alreadyOk.length : 0;
        refs.shortcutHintEl.hidden = false;
        refs.shortcutHintEl.textContent = tr(
          'settings.shortcut.hint',
          { scanned: sc.scanned || 0, ok: okCount, patched: patchedCount },
          `已扫描 ${sc.scanned || 0} 个快捷方式，已含参数 ${okCount}，本次修补 ${patchedCount}`
        );
      }

      return true;
    }

    function teardown() {
      detachSidebarBinding();
      if (typeof document.removeEventListener === 'function') {
        try {
          document.removeEventListener('keydown', onModalKeyDown, true);
          document.removeEventListener('click', onDocumentClickCloseDropdowns);
        } catch {}
      }
      openDropdownClosers.clear();
      if (secEl && secEl.parentNode) {
        secEl.parentNode.removeChild(secEl);
      }
      const styleEl = document.getElementById && document.getElementById(SETTINGS_SIDEBAR_STYLE_ID);
      if (styleEl && styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
      secEl = null;
      shadow = null;
      pageEl = null;
      navGroupEl = null;
      navTitleEl = null;
      navBtnEl = null;
      currentLayout = null;
      sidebarActive = false;
      deleteModalOpen = false;
    }

    function getDiagnostics() {
      return {
        mounted: Boolean(secEl && secEl.parentNode),
        mode: currentLayout ? currentLayout.mode : 'unmounted',
        sidebarActive,
        deleteModalOpen,
        theme: latestTheme,
        sectionId: SETTINGS_SECTION_ID,
        navButtonId: SETTINGS_NAV_BTN_ID,
      };
    }

    return {
      sync,
      setSidebarActive,
      teardown,
      getDiagnostics,
    };
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.settingsPanel = {
    SETTINGS_SECTION_ID,
    SETTINGS_NAV_GROUP_ID,
    SETTINGS_NAV_BTN_ID,
    COLOR_SCHEME_OPTIONS,
    findSettingsPanel,
    findSettingsLayout,
    createSettingsPanel,
  };
})(typeof window !== 'undefined' ? window : globalThis);
