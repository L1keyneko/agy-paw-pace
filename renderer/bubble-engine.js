(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const FALLBACK_LINES = Object.freeze({
    idle: ['待机占位1', '待机占位2'],
    calibrating: ['校准占位1', '校准占位2'],
    slacking: ['摸鱼占位1', '摸鱼占位2'],
    onPace: ['节奏刚好占位1', '节奏刚好占位2'],
    mildOver: ['轻微超支占位1', '轻微超支占位2'],
    heavyOver: ['超支占位1', '超支占位2'],
    critical: ['额度告急1', '额度告急2'],
    switchTo5h: ['切换5占位1', '切换5占位2'],
    switchToWeekly: ['切换7占位1', '切换7占位2'],
    strikeTrigger: ['罢工触发1', '罢工触发2'],
    strikeClicks: ['不想工作1', '不想工作2', '不想工作3'],
    overtimeUnlocked: ['不情愿开始工作1', '不情愿开始工作2'],
    weeklyResetPrompt: ['周刷新1', '周刷新2'],
    weeklyResetAction: ['周刷新3'],
    fiveHourResetPrompt: ['5刷新1', '5刷新2'],
    fiveHourResetAction: ['5刷新3'],
  });

  function formatCountdown(resetMs, nowMs) {
    const target = Number(resetMs || 0);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (!Number.isFinite(target) || target <= 0) return '未激活';
    const diffMs = target - now;
    if (diffMs <= 0) return '已到期';
    const totalMin = Math.floor(diffMs / 60_000);
    if (totalMin < 1) return '<1m';
    const days = Math.floor(totalMin / (24 * 60));
    const hours = Math.floor((totalMin % (24 * 60)) / 60);
    const mins = totalMin % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  }

  function formatPct(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '--';
    return `${n.toFixed(1)}%`;
  }

  function formatSignedDiff(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '--';
    if (Math.abs(n) < 0.05) return '0.0%';
    const sign = n > 0 ? '+' : '-';
    return `${sign}${Math.abs(n).toFixed(1)}%`;
  }

  function buildTemplateVars({ poolLabel, pace, activeBar = '5h', nowMs = Date.now() } = {}) {
    const five = pace && pace.fiveHour ? pace.fiveHour : null;
    const wk = pace && pace.weekly ? pace.weekly : null;
    const active = activeBar === 'weekly' ? wk : five;
    const diffVal = active && active.status ? active.status.diffPct : 0;
    const resetMs = active ? active.resetMs : 0;
    const kVal = pace && Number.isFinite(pace.kPool) && pace.kPool > 0 ? `${pace.kPool.toFixed(1)}x` : '校准中';

    return {
      pool: String(poolLabel || (pace && pace.poolId) || 'Gemini'),
      rem_5h: five ? formatPct(five.actualPct) : '--',
      v_5h: five ? formatPct(five.virtualPct) : '--',
      rem_wk: wk ? formatPct(wk.actualPct) : '--',
      v_wk: wk ? formatPct(wk.virtualPct) : '--',
      diff: formatSignedDiff(diffVal),
      reset: formatCountdown(resetMs, nowMs),
      ratio: kVal,
    };
  }

  function renderBubbleTemplate(template, vars) {
    const raw = String(template ?? '');
    if (!vars || typeof vars !== 'object') return raw;
    return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
      if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
        return String(vars[key]);
      }
      return match;
    });
  }

  function createLinePicker() {
    const lastIdxByCat = Object.create(null);

    function pick(category, linesMap) {
      const source =
        linesMap && Array.isArray(linesMap[category]) && linesMap[category].length > 0
          ? linesMap[category]
          : FALLBACK_LINES[category];
      if (!Array.isArray(source) || source.length === 0) return '';
      if (source.length === 1) return String(source[0]);

      const prevIdx = lastIdxByCat[category];
      let idx = Math.floor(Math.random() * source.length);
      if (idx === prevIdx) {
        idx = (idx + 1) % source.length;
      }
      lastIdxByCat[category] = idx;
      return String(source[idx]);
    }

    return { pick };
  }

  function selectClickBubbleCategory({ pace, activeBar = '5h' } = {}) {
    if (!pace) return 'idle';
    const bar = activeBar === 'weekly' ? pace.weekly : pace.fiveHour;
    if (!bar || !bar.status) return 'idle';

    if (activeBar === '5h' && !bar.activated) return 'idle';
    if (bar.status.isCritical) return 'critical';
    if (activeBar === '5h' && pace.isCalibrating && bar.activated) {
      return 'calibrating';
    }
    return bar.status.bubbleCategory || 'onPace';
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.bubbleEngine = {
    FALLBACK_LINES,
    formatCountdown,
    formatPct,
    formatSignedDiff,
    buildTemplateVars,
    renderBubbleTemplate,
    createLinePicker,
    selectClickBubbleCategory,
  };
})(typeof window !== 'undefined' ? window : globalThis);
