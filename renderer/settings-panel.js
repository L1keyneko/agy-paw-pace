(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || typeof document === 'undefined') return;

  const SETTINGS_SECTION_ID = 'agy-paw-pace-settings-sec';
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

  const BUBBLE_CATEGORY_META = Object.freeze([
    { key: 'slacking', label: '1. 富裕摸鱼态' },
    { key: 'onPace', label: '2. 节奏刚好态' },
    { key: 'mildOver', label: '3. 轻微超支态' },
    { key: 'heavyOver', label: '4. 重度超支态' },
    { key: 'critical', label: '5. 额度告急态' },
    { key: 'idle', label: '6. 5h 未激活/待机' },
    { key: 'calibrating', label: '7. 校准中提示' },
    { key: 'switchTo5h', label: '8a. 切到 5h 气泡' },
    { key: 'switchToWeekly', label: '8b. 切到周额度气泡' },
    { key: 'strikeTrigger', label: '9a. 睡眠罢工触发' },
    { key: 'strikeClicks', label: '9b. 罢工连击抗议 (1~3)' },
    { key: 'overtimeUnlocked', label: '9c. 罢工第4下解锁加班' },
    { key: 'weeklyResetPrompt', label: '10a. 周额度刷新提示' },
    { key: 'weeklyResetAction', label: '10b. 周额度刷新操作' },
    { key: 'fiveHourResetPrompt', label: '10c. 5h 额度刷新提示' },
    { key: 'fiveHourResetAction', label: '10d. 5h 额度刷新操作' },
  ]);

  const TABS = Object.freeze([
    { id: 'basic', label: '基础交互' },
    { id: 'sleep', label: '睡眠算法' },
    { id: 'pet', label: '宠物台词' },
    { id: 'update', label: '版本更新' },
  ]);

  const ACCENT_PRESETS = ['#F19CBB', '#FF629F', '#4F8BFF', '#10B981'];

  function findClosest(el, predicate) {
    let cur = el;
    let guard = 0;
    while (cur && guard < 20) {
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

  /**
   * 多级容错定位 Antigravity 原生 Settings 面板容器。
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

  function getSettingsCss() {
    return `
:host {
  all: initial;
  display: block;
  margin-top: 10px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.pp-set-wrap {
  --pp-s-bg: rgba(24, 29, 44, 0.78);
  --pp-s-card: rgba(15, 20, 32, 0.56);
  --pp-s-border: rgba(148, 163, 184, 0.22);
  --pp-s-text: #F1F5F9;
  --pp-s-muted: #94A3B8;
  --pp-s-accent: #4F8BFF;
  --pp-s-pill: rgba(148, 163, 184, 0.14);
  border-radius: 12px;
  border: 1px solid var(--pp-s-border);
  background: var(--pp-s-bg);
  color: var(--pp-s-text);
  overflow: hidden;
  box-sizing: border-box;
}

.pp-set-wrap[data-theme="light"] {
  --pp-s-bg: rgba(248, 250, 252, 0.92);
  --pp-s-card: rgba(255, 255, 255, 0.88);
  --pp-s-border: rgba(15, 23, 42, 0.14);
  --pp-s-text: #0F172A;
  --pp-s-muted: #475569;
  --pp-s-pill: rgba(15, 23, 42, 0.08);
}

.pp-set-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 14px;
  cursor: pointer;
}

.pp-set-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pp-set-title {
  font-size: 13px;
  font-weight: 600;
}

.pp-set-badge {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--pp-s-accent) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--pp-s-accent) 42%, transparent);
  color: var(--pp-s-text);
}

.pp-set-head-right {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pp-set-body {
  border-top: 1px solid var(--pp-s-border);
  padding: 10px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pp-set-body[hidden] {
  display: none;
}

.pp-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  background: var(--pp-s-card);
  border: 1px solid var(--pp-s-border);
  width: fit-content;
}

.pp-tab-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--pp-s-muted);
  font-size: 11.5px;
  font-weight: 500;
  height: 24px;
  padding: 0 10px;
  border-radius: 6px;
  cursor: pointer;
}

.pp-tab-btn[aria-selected="true"] {
  background: color-mix(in srgb, var(--pp-s-accent) 22%, transparent);
  color: var(--pp-s-text);
  font-weight: 600;
}

.pp-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pp-pane[hidden] {
  display: none;
}

.pp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--pp-s-card);
  border: 1px solid var(--pp-s-border);
}

.pp-row-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1 1 180px;
  min-width: 160px;
}

.pp-row-title {
  font-size: 12.5px;
  font-weight: 500;
}

.pp-row-desc {
  font-size: 11px;
  color: var(--pp-s-muted);
  line-height: 1.4;
}

.pp-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.pp-seg {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  border-radius: 8px;
  background: var(--pp-s-pill);
  border: 1px solid var(--pp-s-border);
}

.pp-btn {
  appearance: none;
  border: 1px solid var(--pp-s-border);
  background: var(--pp-s-pill);
  color: var(--pp-s-text);
  border-radius: 7px;
  height: 26px;
  padding: 0 10px;
  font-size: 11.5px;
  cursor: pointer;
}

.pp-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--pp-s-accent) 60%, transparent);
}

.pp-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pp-btn[data-active="1"],
.pp-btn[data-primary="1"] {
  background: color-mix(in srgb, var(--pp-s-accent) 22%, transparent);
  border-color: color-mix(in srgb, var(--pp-s-accent) 55%, transparent);
  font-weight: 600;
}

.pp-btn[data-danger="1"] {
  border-color: rgba(244, 63, 94, 0.48);
  color: #FB7185;
}

.pp-seg .pp-btn {
  border: 0;
  background: transparent;
  height: 22px;
  padding: 0 9px;
}

.pp-seg .pp-btn[data-active="1"] {
  background: color-mix(in srgb, var(--pp-s-accent) 26%, transparent);
}

.pp-input,
.pp-select,
.pp-textarea {
  box-sizing: border-box;
  border-radius: 7px;
  border: 1px solid var(--pp-s-border);
  background: var(--pp-s-pill);
  color: var(--pp-s-text);
  font-family: inherit;
  font-size: 12px;
  padding: 4px 8px;
}

.pp-input[type="number"] {
  width: 68px;
}

.pp-input[type="time"] {
  width: 96px;
}

.pp-range {
  width: 112px;
  accent-color: var(--pp-s-accent);
  cursor: pointer;
}

.pp-range-val {
  min-width: 34px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--pp-s-muted);
  text-align: right;
}

.pp-input-wide {
  width: 200px;
}

.pp-textarea {
  width: 100%;
  min-height: 76px;
  resize: vertical;
  line-height: 1.45;
}

.pp-swatch {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 2px solid transparent;
  cursor: pointer;
  padding: 0;
}

.pp-swatch[data-active="1"] {
  border-color: var(--pp-s-text);
}

.pp-cal-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.pp-cal-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--pp-s-pill);
}

.pp-pre-log {
  width: 100%;
  margin: 0;
  padding: 8px;
  border-radius: 7px;
  background: var(--pp-s-pill);
  color: var(--pp-s-muted);
  font-family: ui-monospace, monospace;
  font-size: 11px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  box-sizing: border-box;
}
`;
  }

  function createSettingsPanel({ sendBridge } = {}) {
    let secEl = null;
    let shadow = null;
    let wrapEl = null;
    let bodyEl = null;
    let badgeEl = null;
    let toggleOpenBtn = null;
    let topEnableBtn = null;
    let activeTab = 'basic';
    let isOpen = false;
    let latestState = null;
    let latestTheme = 'dark';
    let selectedLineCat = 'slacking';
    let dirtyLineCat = false;

    const tabBtns = Object.create(null);
    const paneEls = Object.create(null);
    const refs = Object.create(null);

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

    function makeRow(title, desc) {
      const row = makeEl('div', 'pp-row');
      const info = makeEl('div', 'pp-row-info');
      info.appendChild(makeEl('div', 'pp-row-title', title));
      if (desc) info.appendChild(makeEl('div', 'pp-row-desc', desc));
      const ctrl = makeEl('div', 'pp-ctrl');
      row.appendChild(info);
      row.appendChild(ctrl);
      return { row, info, ctrl };
    }

    function makeSeg(options, onSelect) {
      const wrap = makeEl('div', 'pp-seg');
      const buttons = [];
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const btn = makeEl('button', 'pp-btn', opt.label);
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

    function setOpen(nextOpen) {
      isOpen = Boolean(nextOpen);
      if (bodyEl) bodyEl.hidden = !isOpen;
      if (toggleOpenBtn) toggleOpenBtn.textContent = isOpen ? '收起' : '展开';
      if (secEl) secEl.setAttribute('data-open', isOpen ? '1' : '0');
    }

    function setTab(nextTab) {
      activeTab = TABS.some((t) => t.id === nextTab) ? nextTab : 'basic';
      for (const t of TABS) {
        if (tabBtns[t.id]) {
          tabBtns[t.id].setAttribute('aria-selected', t.id === activeTab ? 'true' : 'false');
        }
        if (paneEls[t.id]) {
          paneEls[t.id].hidden = t.id !== activeTab;
        }
      }
    }

    function buildDom() {
      secEl = document.createElement('section');
      secEl.id = SETTINGS_SECTION_ID;
      const safeAttrs = [
        ['data-ag-no-i18n', ''],
        ['translate', 'no'],
        ['data-no-translate', 'true'],
        ['data-ag-localization-skip', 'true'],
        ['data-agy-no-translate', 'true'],
        ['data-antigravity-zh-skip', '1'],
        ['data-open', '0'],
      ];
      for (const [k, v] of safeAttrs) {
        secEl.setAttribute(k, v);
      }

      shadow = secEl.attachShadow ? secEl.attachShadow({ mode: 'open' }) : secEl;
      const st = document.createElement('style');
      st.textContent = getSettingsCss();
      shadow.appendChild(st);

      wrapEl = makeEl('div', 'pp-set-wrap');
      wrapEl.setAttribute('data-theme', latestTheme);
      shadow.appendChild(wrapEl);

      // 折叠手风琴头部
      const head = makeEl('div', 'pp-set-head');
      const headLeft = makeEl('div', 'pp-set-head-left');
      headLeft.appendChild(makeEl('span', 'pp-set-title', 'Paw Pace · 额度配速与像素宠物'));
      badgeEl = makeEl('span', 'pp-set-badge', 'v0.1.0');
      headLeft.appendChild(badgeEl);

      const headRight = makeEl('div', 'pp-set-head-right');
      topEnableBtn = makeEl('button', 'pp-btn', '已启用');
      topEnableBtn.type = 'button';
      topEnableBtn.addEventListener('click', (e) => {
        e.stopPropagation?.();
        const cur = !(latestState && latestState.config && latestState.config.enabled === false);
        sendPatch({ enabled: !cur });
      });

      toggleOpenBtn = makeEl('button', 'pp-btn', '展开');
      toggleOpenBtn.type = 'button';
      toggleOpenBtn.addEventListener('click', (e) => {
        e.stopPropagation?.();
        setOpen(!isOpen);
      });

      head.addEventListener('click', () => setOpen(!isOpen));
      headRight.appendChild(topEnableBtn);
      headRight.appendChild(toggleOpenBtn);
      head.appendChild(headLeft);
      head.appendChild(headRight);
      wrapEl.appendChild(head);

      bodyEl = makeEl('div', 'pp-set-body');
      bodyEl.hidden = true;
      wrapEl.appendChild(bodyEl);

      // 4 个子 Tab
      const tabsEl = makeEl('div', 'pp-tabs');
      for (const t of TABS) {
        const btn = makeEl('button', 'pp-tab-btn', t.label);
        btn.type = 'button';
        btn.setAttribute('data-tab', t.id);
        btn.setAttribute('aria-selected', t.id === activeTab ? 'true' : 'false');
        btn.addEventListener('click', () => setTab(t.id));
        tabsEl.appendChild(btn);
        tabBtns[t.id] = btn;
      }
      bodyEl.appendChild(tabsEl);

      // Pane 1: 基础交互
      const pBasic = makeEl('div', 'pp-pane');
      paneEls.basic = pBasic;

      {
        const r = makeRow('启用悬浮层与宠物', '关闭后暂停显示输入框上方悬浮层，保留配置与数据');
        refs.enabledSeg = makeSeg(
          [
            { value: 'true', label: '开启' },
            { value: 'false', label: '暂停' },
          ],
          (v) => sendPatch({ enabled: v === 'true' })
        );
        r.ctrl.appendChild(refs.enabledSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('默认绑定进度条', '折叠时宠物默认锚定的进度条（亦可双击宠物实时切换）');
        refs.defaultBarSeg = makeSeg(
          [
            { value: '5h', label: '5h 额度' },
            { value: 'weekly', label: '周额度' },
          ],
          (v) => sendPatch({ defaultBar: v })
        );
        r.ctrl.appendChild(refs.defaultBarSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('进度条方向', '标准余量条（左满右空）/ 右对齐余量条（消耗从左往右掏空）');
        refs.dirSeg = makeSeg(
          [
            { value: 'standard', label: '标准余量条' },
            { value: 'right_aligned', label: '左空右满' },
          ],
          (v) => sendPatch({ barDirection: v })
        );
        r.ctrl.appendChild(refs.dirSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('展开详情的悬浮时间', '鼠标悬停宠物多久后展开详情（点击宠物会中断本次计时）');
        refs.hoverExpandSeg = makeSeg(
          [
            { value: '0.5', label: '快速' },
            { value: '1', label: '正常' },
            { value: '1.5', label: '慢速' },
          ],
          (v) => sendPatch({ hoverExpandSec: Number(v) })
        );
        r.ctrl.appendChild(refs.hoverExpandSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('展开详情的保持时间', '鼠标移出宠物、进度条与标题包围区域后多久缩回简洁态');
        refs.autoHideSeg = makeSeg(
          [
            { value: '0.5', label: '快速' },
            { value: '1', label: '正常' },
            { value: '1.5', label: '慢速' },
          ],
          (v) => sendPatch({ autoHideSec: Number(v) })
        );
        r.ctrl.appendChild(refs.autoHideSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('重置打卡模式', '开启后在线检测到任意重置需手动拖拽打卡；关闭则自动奔跑打卡');
        refs.checkInSeg = makeSeg(
          [
            { value: 'true', label: '手动拖拽打卡' },
            { value: 'false', label: '自动打卡' },
          ],
          (v) => sendPatch({ checkInEnabled: v === 'true' })
        );
        r.ctrl.appendChild(refs.checkInSeg.wrap);
        pBasic.appendChild(r.row);
      }

      {
        const r = makeRow('省电模式', '开启后在窗口失焦或隐藏时冻结宠物与进度条动效；关闭则始终保持动效运行');
        refs.powerSaveSeg = makeSeg(
          [
            { value: 'true', label: '开启' },
            { value: 'false', label: '关闭' },
          ],
          (v) => sendPatch({ powerSaveMode: v === 'true' })
        );
        r.ctrl.appendChild(refs.powerSaveSeg.wrap);
        pBasic.appendChild(r.row);
      }

      // Pane 2: 睡眠算法
      const pSleep = makeEl('div', 'pp-pane');
      pSleep.hidden = true;
      paneEls.sleep = pSleep;

      {
        const r = makeRow('每日睡眠时间', '睡眠期内虚拟消耗自动冻结；支持跨午夜区间（如 23:30 ~ 07:30）');
        refs.sleepSeg = makeSeg(
          [
            { value: 'true', label: '开启' },
            { value: 'false', label: '关闭' },
          ],
          (v) => sendPatch({ sleep: { enabled: v === 'true' } })
        );
        const startInp = makeEl('input', 'pp-input');
        startInp.type = 'time';
        startInp.addEventListener('change', () => sendPatch({ sleep: { start: startInp.value } }));
        const endInp = makeEl('input', 'pp-input');
        endInp.type = 'time';
        endInp.addEventListener('change', () => sendPatch({ sleep: { end: endInp.value } }));
        refs.sleepStartInp = startInp;
        refs.sleepEndInp = endInp;
        r.ctrl.appendChild(refs.sleepSeg.wrap);
        r.ctrl.appendChild(startInp);
        r.ctrl.appendChild(makeEl('span', 'pp-row-desc', '~'));
        r.ctrl.appendChild(endInp);
        pSleep.appendChild(r.row);
      }

      {
        const r = makeRow('加班模式状态与豁免范围', '罢工态 4 连击激活本轮加班；方案 1 激活瞬间 0 突跳');
        refs.overtimeDescEl = r.info.querySelector('.pp-row-desc') || r.info.lastChild;
        refs.exemptSeg = makeSeg(
          [
            { value: 'from_activation', label: '激活起豁免' },
            { value: 'full_night', label: '豁免整晚' },
          ],
          (v) => sendPatch({ overtimeExemptMode: v })
        );
        const endOtBtn = makeEl('button', 'pp-btn', '手动结束加班');
        endOtBtn.type = 'button';
        endOtBtn.setAttribute('data-danger', '1');
        endOtBtn.addEventListener('click', () => emit('end_overtime', { ts: Date.now() }));
        refs.endOtBtn = endOtBtn;
        r.ctrl.appendChild(refs.exemptSeg.wrap);
        r.ctrl.appendChild(endOtBtn);
        pSleep.appendChild(r.row);
      }

      {
        const r = makeRow('5h 进度条换算模式', '智能换算按周余量动态折算（花不完回落普通）；独立模式始终按普通模式');
        refs.fiveModeSeg = makeSeg(
          [
            { value: 'smart', label: '智能换算' },
            { value: 'independent', label: '独立模式' },
          ],
          (v) => sendPatch({ fiveHourMode: v })
        );
        r.ctrl.appendChild(refs.fiveModeSeg.wrap);
        pSleep.appendChild(r.row);
      }

      {
        const r = makeRow('额度告急警报阈值 (%)', '实际可用余量低于该百分比时触发告急红条与台词');
        const inp = makeEl('input', 'pp-input');
        inp.type = 'number';
        inp.min = '1';
        inp.max = '50';
        inp.step = '1';
        inp.addEventListener('change', () => sendPatch({ lowQuotaThresholdPct: Number(inp.value) }));
        refs.lowPctInp = inp;
        r.ctrl.appendChild(inp);
        pSleep.appendChild(r.row);
      }

      {
        const r = makeRow('实时动态换算监控 (k_pool)', '各配额池独立观测 Δ5h / Δweek，累计 ≥0.5% 周消耗后生效');
        const resetAllBtn = makeEl('button', 'pp-btn', '全部重置校准');
        resetAllBtn.type = 'button';
        resetAllBtn.setAttribute('data-danger', '1');
        resetAllBtn.addEventListener('click', () => emit('reset_calibration', { poolId: '' }));
        r.ctrl.appendChild(resetAllBtn);
        const calList = makeEl('div', 'pp-cal-list');
        refs.calList = calList;
        r.row.appendChild(calList);
        pSleep.appendChild(r.row);
      }

      // Pane 3: 宠物台词
      const pPet = makeEl('div', 'pp-pane');
      pPet.hidden = true;
      paneEls.pet = pPet;

      {
        const r = makeRow('主题与自定义主色', '默认跟随 Antigravity 明暗主题，进度条默认 Amaranth Pink (#F19CBB)');
        refs.followThemeSeg = makeSeg(
          [
            { value: 'true', label: '跟随宿主' },
            { value: 'false', label: '固定深色' },
          ],
          (v) => sendPatch({ theme: { followHostTheme: v === 'true' } })
        );
        r.ctrl.appendChild(refs.followThemeSeg.wrap);

        refs.swatchBtns = [];
        for (const color of ACCENT_PRESETS) {
          const sw = makeEl('button', 'pp-swatch');
          sw.type = 'button';
          sw.style.background = color;
          sw.setAttribute('data-color', color);
          sw.addEventListener('click', () => sendPatch({ theme: { accentColor: color } }));
          r.ctrl.appendChild(sw);
          refs.swatchBtns.push(sw);
        }

        const colorInp = makeEl('input', 'pp-input');
        colorInp.type = 'color';
        colorInp.addEventListener('change', () => sendPatch({ theme: { accentColor: colorInp.value } }));
        refs.accentColorInp = colorInp;
        r.ctrl.appendChild(colorInp);

        const opInp = makeEl('input', 'pp-input');
        opInp.type = 'number';
        opInp.min = '0.3';
        opInp.max = '1';
        opInp.step = '0.05';
        opInp.addEventListener('change', () => sendPatch({ theme: { opacity: Number(opInp.value) } }));
        refs.opacityInp = opInp;
        r.ctrl.appendChild(opInp);
        pPet.appendChild(r.row);
      }

      {
        const r = makeRow('细进度条透明度', '调整未展开简洁态下对话框上沿细进度条的整体透明度 (0%~100%)');
        const rangeInp = makeEl('input', 'pp-range');
        rangeInp.type = 'range';
        rangeInp.min = '0';
        rangeInp.max = '1';
        rangeInp.step = '0.05';
        rangeInp.setAttribute('data-setting', 'compact-bar-opacity');
        const valSpan = makeEl('span', 'pp-range-val', '85%');
        rangeInp.addEventListener('input', () => {
          const v = Number(rangeInp.value);
          valSpan.textContent = `${Math.round(v * 100)}%`;
          sendPatch({ theme: { compactBarOpacity: v } });
        });
        rangeInp.addEventListener('change', () => {
          const v = Number(rangeInp.value);
          valSpan.textContent = `${Math.round(v * 100)}%`;
          sendPatch({ theme: { compactBarOpacity: v } });
        });
        refs.compactOpacityInp = rangeInp;
        refs.compactOpacityVal = valSpan;
        r.ctrl.appendChild(rangeInp);
        r.ctrl.appendChild(valSpan);
        pPet.appendChild(r.row);
      }

      {
        const r = makeRow('宠物尺寸 & 精灵表', '默认 32px；可填写外部 7×4 精灵图路径/URL，失败自动回退');
        const sizeInp = makeEl('input', 'pp-input');
        sizeInp.type = 'number';
        sizeInp.min = '20';
        sizeInp.max = '72';
        sizeInp.step = '2';
        sizeInp.addEventListener('change', () => sendPatch({ pet: { sizePx: Number(sizeInp.value) } }));
        const spriteInp = makeEl('input', 'pp-input pp-input-wide');
        spriteInp.type = 'text';
        spriteInp.placeholder = '留空使用内置像素猫娘';
        spriteInp.addEventListener('change', () => sendPatch({ pet: { spritePath: spriteInp.value.trim() } }));
        refs.petSizeInp = sizeInp;
        refs.spritePathInp = spriteInp;
        r.ctrl.appendChild(sizeInp);
        r.ctrl.appendChild(spriteInp);
        pPet.appendChild(r.row);
      }

      {
        const r = makeRow('气泡自动关闭时长 (秒)', '默认 6s，悬停气泡期间暂停倒计时');
        const inp = makeEl('input', 'pp-input');
        inp.type = 'number';
        inp.min = '1';
        inp.max = '60';
        inp.step = '1';
        inp.addEventListener('change', () => sendPatch({ bubble: { autoCloseSec: Number(inp.value) } }));
        refs.bubbleAutoCloseInp = inp;
        r.ctrl.appendChild(inp);
        pPet.appendChild(r.row);
      }

      {
        const r = makeRow(
          '自定义交互台词（每行一条）',
          '可用变量: {pool} {rem_5h} {v_5h} {rem_wk} {v_wk} {diff} {reset} {ratio}'
        );
        const sel = makeEl('select', 'pp-select');
        for (const item of BUBBLE_CATEGORY_META) {
          const opt = makeEl('option', '', item.label);
          opt.value = item.key;
          sel.appendChild(opt);
        }
        sel.value = selectedLineCat;
        sel.addEventListener('change', () => {
          selectedLineCat = sel.value;
          dirtyLineCat = false;
          syncLineEditor();
        });

        const ta = makeEl('textarea', 'pp-textarea');
        ta.addEventListener('input', () => {
          dirtyLineCat = true;
        });

        const saveBtn = makeEl('button', 'pp-btn', '保存台词');
        saveBtn.type = 'button';
        saveBtn.setAttribute('data-primary', '1');
        saveBtn.addEventListener('click', () => {
          const lines = String(ta.value || '')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === 0) return;
          dirtyLineCat = false;
          sendPatch({ bubble: { lines: { [selectedLineCat]: lines } } });
        });

        const resetBtn = makeEl('button', 'pp-btn', '恢复默认');
        resetBtn.type = 'button';
        resetBtn.addEventListener('click', () => {
          const be = G.__AGY_PAW_PACE_MODS__ && G.__AGY_PAW_PACE_MODS__.bubbleEngine;
          const fallback = (be && be.FALLBACK_LINES && be.FALLBACK_LINES[selectedLineCat]) || [];
          dirtyLineCat = false;
          if (fallback.length > 0) {
            ta.value = fallback.join('\n');
            sendPatch({ bubble: { lines: { [selectedLineCat]: [...fallback] } } });
          }
        });

        refs.lineCatSelect = sel;
        refs.lineTextarea = ta;
        r.ctrl.appendChild(sel);
        r.ctrl.appendChild(saveBtn);
        r.ctrl.appendChild(resetBtn);
        r.row.appendChild(ta);
        pPet.appendChild(r.row);
      }

      // Pane 4: 版本更新
      const pUpdate = makeEl('div', 'pp-pane');
      pUpdate.hidden = true;
      paneEls.update = pUpdate;

      {
        const r = makeRow('GitHub 仓库配置', '格式 owner/repo；同时支持 Git 仓库模式与 Releases 发布包模式');
        refs.versionDescEl = r.info.querySelector('.pp-row-desc') || r.info.lastChild;
        const repoInp = makeEl('input', 'pp-input pp-input-wide');
        repoInp.type = 'text';
        repoInp.placeholder = '例如 owner/agy-paw-pace';
        const saveRepoBtn = makeEl('button', 'pp-btn', '保存仓库');
        saveRepoBtn.type = 'button';
        saveRepoBtn.addEventListener('click', () => {
          sendPatch({ updater: { repo: repoInp.value.trim() } });
        });
        refs.repoInp = repoInp;
        r.ctrl.appendChild(repoInp);
        r.ctrl.appendChild(saveRepoBtn);
        pUpdate.appendChild(r.row);
      }

      {
        const r = makeRow('启动后台检查更新', '每次启动后台静默检查一次；有新版时小宠物冒泡提醒，需确认后才更新');
        refs.autoCheckSeg = makeSeg(
          [
            { value: 'true', label: '开启' },
            { value: 'false', label: '关闭' },
          ],
          (v) => sendPatch({ updater: { autoCheckOnStartup: v === 'true' } })
        );
        const checkBtn = makeEl('button', 'pp-btn', '检查 GitHub 更新');
        checkBtn.type = 'button';
        checkBtn.setAttribute('data-primary', '1');
        checkBtn.addEventListener('click', () => emit('check_update', {}));

        const applyBtn = makeEl('button', 'pp-btn', '确认应用更新');
        applyBtn.type = 'button';
        applyBtn.disabled = true;
        applyBtn.addEventListener('click', () => emit('apply_update', {}));

        const logPre = makeEl('pre', 'pp-pre-log', '尚未检查更新');
        refs.checkUpdateBtn = checkBtn;
        refs.applyUpdateBtn = applyBtn;
        refs.updateLogPre = logPre;
        r.ctrl.appendChild(refs.autoCheckSeg.wrap);
        r.ctrl.appendChild(checkBtn);
        r.ctrl.appendChild(applyBtn);
        r.row.appendChild(logPre);
        pUpdate.appendChild(r.row);
      }

      {
        const r = makeRow(
          '快捷方式 CDP 参数守护',
          '维护桌面 / 开始菜单 / 任务栏快捷方式的 --remote-debugging-port=0；若遇自动更新裸启动请使用引导重启'
        );
        const dryBtn = makeEl('button', 'pp-btn', '检测状态');
        dryBtn.type = 'button';
        dryBtn.addEventListener('click', () => emit('guard_shortcuts', { dryRun: true }));

        const fixBtn = makeEl('button', 'pp-btn', '修复快捷方式');
        fixBtn.type = 'button';
        fixBtn.addEventListener('click', () => emit('guard_shortcuts', { dryRun: false }));

        const scPre = makeEl('pre', 'pp-pre-log', '快捷方式未检测');
        refs.shortcutPre = scPre;
        r.ctrl.appendChild(dryBtn);
        r.ctrl.appendChild(fixBtn);
        r.row.appendChild(scPre);
        pUpdate.appendChild(r.row);
      }

      bodyEl.appendChild(pBasic);
      bodyEl.appendChild(pSleep);
      bodyEl.appendChild(pPet);
      bodyEl.appendChild(pUpdate);
      setTab(activeTab);
    }

    function syncLineEditor() {
      if (!refs.lineTextarea || dirtyLineCat || isNodeFocused(refs.lineTextarea)) return;
      const cfg = (latestState && latestState.config) || {};
      const customLines = cfg.bubble && cfg.bubble.lines && cfg.bubble.lines[selectedLineCat];
      const be = G.__AGY_PAW_PACE_MODS__ && G.__AGY_PAW_PACE_MODS__.bubbleEngine;
      const fallback = (be && be.FALLBACK_LINES && be.FALLBACK_LINES[selectedLineCat]) || [];
      const arr = Array.isArray(customLines) && customLines.length > 0 ? customLines : fallback;
      refs.lineTextarea.value = arr.join('\n');
    }

    function sync(state, { theme = 'dark' } = {}) {
      if (state) latestState = state;
      latestTheme = theme === 'light' ? 'light' : 'dark';

      const panel = findSettingsPanel(document);
      if (!panel) return false;

      if (!secEl) buildDom();

      const existing = document.getElementById(SETTINGS_SECTION_ID);
      if (existing && existing !== secEl && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }

      if (secEl.parentNode !== panel) {
        panel.appendChild(secEl);
      }

      wrapEl.setAttribute('data-theme', latestTheme);
      const cfg = (latestState && latestState.config) || {};
      wrapEl.style.setProperty('--pp-s-accent', (cfg.theme && cfg.theme.accentColor) || '#F19CBB');

      const ver = (latestState && latestState.version) || '0.1.0';
      const deployMode = (latestState && latestState.deployMode) || 'release';
      badgeEl.textContent = `v${ver}`;

      const enabled = cfg.enabled !== false;
      topEnableBtn.textContent = enabled ? '已启用' : '已暂停';
      topEnableBtn.setAttribute('data-active', enabled ? '1' : '0');

      refs.enabledSeg.setActive(enabled ? 'true' : 'false');
      refs.defaultBarSeg.setActive(cfg.defaultBar === 'weekly' ? 'weekly' : '5h');
      refs.dirSeg.setActive(cfg.barDirection === 'right_aligned' ? 'right_aligned' : 'standard');
      refs.checkInSeg.setActive(cfg.checkInEnabled === false ? 'false' : 'true');
      refs.powerSaveSeg.setActive(cfg.powerSaveMode === true ? 'true' : 'false');
      const toSpeedTier = (val, fallback = 1) => {
        const n = Number(val);
        const eff = Number.isFinite(n) && n > 0 ? n : fallback;
        if (eff <= 0.75) return '0.5';
        if (eff <= 1.25) return '1';
        return '1.5';
      };
      refs.hoverExpandSeg.setActive(toSpeedTier(cfg.hoverExpandSec, 1));
      refs.autoHideSeg.setActive(toSpeedTier(cfg.autoHideSec, 1));

      const sleep = cfg.sleep || {};
      refs.sleepSeg.setActive(sleep.enabled === false ? 'false' : 'true');
      if (!isNodeFocused(refs.sleepStartInp)) refs.sleepStartInp.value = sleep.start || '00:00';
      if (!isNodeFocused(refs.sleepEndInp)) refs.sleepEndInp.value = sleep.end || '08:00';
      refs.exemptSeg.setActive(cfg.overtimeExemptMode === 'full_night' ? 'full_night' : 'from_activation');
      refs.fiveModeSeg.setActive(cfg.fiveHourMode === 'independent' ? 'independent' : 'smart');
      if (!isNodeFocused(refs.lowPctInp)) refs.lowPctInp.value = String(cfg.lowQuotaThresholdPct ?? 10);

      const otActive = Boolean(
        latestState &&
          latestState.overtimeState &&
          latestState.overtimeState.overtime &&
          latestState.overtimeState.overtime.active
      );
      refs.endOtBtn.disabled = !otActive;
      refs.overtimeDescEl.textContent = otActive
        ? '当前处于加班模式（本次睡眠周期结束后自动恢复）'
        : '当前未加班；睡眠期连击小宠物 4 下即可解锁加班';

      // 动态校准池列表
      while (refs.calList.firstChild) refs.calList.removeChild(refs.calList.firstChild);
      const calPools = (latestState && latestState.calibration && latestState.calibration.pools) || {};
      const poolIds = Object.keys(calPools);
      if (poolIds.length === 0) {
        refs.calList.appendChild(makeEl('div', 'pp-cal-item', '暂无采样记录（发生 5h 与周净消耗后自动记录）'));
      } else {
        for (const pid of poolIds) {
          const p = calPools[pid] || {};
          const kText = Number.isFinite(p.k) && p.k > 0 ? `k=${p.k.toFixed(2)}` : '校准中';
          const statusText = p.status === 'calibrated' ? '已校准' : '校准中';
          const sumWk = Number(p.sumDeltaWeekPct || 0).toFixed(2);
          const item = makeEl('div', 'pp-cal-item');
          item.appendChild(
            makeEl(
              'span',
              '',
              `${pid} · ${statusText} · ${kText} · 样本 ${p.sampleCount || 0} (Δwk ${sumWk}%)`
            )
          );
          const rstBtn = makeEl('button', 'pp-btn', '重置');
          rstBtn.type = 'button';
          rstBtn.addEventListener('click', () => emit('reset_calibration', { poolId: pid }));
          item.appendChild(rstBtn);
          refs.calList.appendChild(item);
        }
      }

      const th = cfg.theme || {};
      refs.followThemeSeg.setActive(th.followHostTheme === false ? 'false' : 'true');
      const accent = String(th.accentColor || '#F19CBB');
      if (!isNodeFocused(refs.accentColorInp)) refs.accentColorInp.value = accent;
      for (const sw of refs.swatchBtns) {
        sw.setAttribute('data-active', sw.getAttribute('data-color').toLowerCase() === accent.toLowerCase() ? '1' : '0');
      }
      if (!isNodeFocused(refs.opacityInp)) refs.opacityInp.value = String(th.opacity ?? 0.88);
      const compactOpVal = Number.isFinite(Number(th.compactBarOpacity)) ? Number(th.compactBarOpacity) : 0.85;
      if (!isNodeFocused(refs.compactOpacityInp)) refs.compactOpacityInp.value = String(compactOpVal);
      if (refs.compactOpacityVal) refs.compactOpacityVal.textContent = `${Math.round(compactOpVal * 100)}%`;
      const pet = cfg.pet || {};
      if (!isNodeFocused(refs.petSizeInp)) refs.petSizeInp.value = String(pet.sizePx ?? 32);
      if (!isNodeFocused(refs.spritePathInp)) refs.spritePathInp.value = String(pet.spritePath || '');
      if (!isNodeFocused(refs.bubbleAutoCloseInp)) {
        refs.bubbleAutoCloseInp.value = String((cfg.bubble && cfg.bubble.autoCloseSec) ?? 6);
      }
      syncLineEditor();

      const upd = cfg.updater || {};
      refs.versionDescEl.textContent = `当前版本 v${ver} · 部署形态: ${deployMode === 'git' ? 'Git 仓库' : 'Release 发布包'}`;
      if (!isNodeFocused(refs.repoInp)) refs.repoInp.value = String(upd.repo || '');
      refs.autoCheckSeg.setActive(upd.autoCheckOnStartup === false ? 'false' : 'true');

      const uState = latestState && latestState.updateState;
      if (!uState) {
        refs.applyUpdateBtn.disabled = true;
        refs.updateLogPre.textContent = '尚未检查更新';
      } else if (uState.checking || uState.applying) {
        refs.applyUpdateBtn.disabled = true;
        refs.updateLogPre.textContent = uState.applying ? '正在应用更新...' : '正在检查 GitHub 更新...';
      } else if (!uState.ok && uState.error) {
        refs.applyUpdateBtn.disabled = true;
        refs.updateLogPre.textContent = `检查/更新失败: ${uState.error}`;
      } else if (uState.hasUpdate) {
        refs.applyUpdateBtn.disabled = false;
        refs.updateLogPre.textContent =
          `发现新版本: ${uState.latestVersion}\n` + (uState.notes || '点击「确认应用更新」完成拉取与 SHA-256 校验。');
      } else {
        refs.applyUpdateBtn.disabled = true;
        refs.updateLogPre.textContent = uState.lastAppliedMessage || `当前已是最新版本 (${uState.latestVersion || ver})`;
      }

      const sc = latestState && latestState.shortcutStatus;
      if (sc) {
        const patchedCount = Array.isArray(sc.patched) ? sc.patched.length : 0;
        const okCount = Array.isArray(sc.alreadyOk) ? sc.alreadyOk.length : 0;
        refs.shortcutPre.textContent =
          `模式: ${sc.dryRun ? '仅检测' : '已执行'} | 扫描 ${sc.scanned || 0} | 匹配 Antigravity ${sc.matched || 0} | 已含CDP ${okCount} | 待修补/已修补 ${patchedCount}`;
      }

      return true;
    }

    function teardown() {
      if (secEl && secEl.parentNode) {
        secEl.parentNode.removeChild(secEl);
      }
      secEl = null;
      shadow = null;
    }

    function getDiagnostics() {
      return {
        mounted: Boolean(secEl && secEl.parentNode),
        open: isOpen,
        activeTab,
        theme: latestTheme,
        sectionId: SETTINGS_SECTION_ID,
      };
    }

    return {
      sync,
      setOpen,
      setTab,
      teardown,
      getDiagnostics,
    };
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.settingsPanel = {
    SETTINGS_SECTION_ID,
    BUBBLE_CATEGORY_META,
    findSettingsPanel,
    createSettingsPanel,
  };
})(typeof window !== 'undefined' ? window : globalThis);
