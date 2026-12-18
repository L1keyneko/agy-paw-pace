(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  function getI18n() {
    return G.__AGY_PAW_PACE_I18N__ || (G.__AGY_PAW_PACE_MODS__ && G.__AGY_PAW_PACE_MODS__.i18n) || null;
  }

  function tr(key, vars, locale, fallback) {
    const i18n = getI18n();
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key, vars || null, locale || i18n.DEFAULT_LOCALE || 'zh-CN');
    }
    return fallback;
  }

  const FALLBACK_LINES = Object.freeze({
    idle: ['今天也有在好好工作！', '没、没有在发呆 > <'],
    calibrating: ['今天要做多少喵？', '唔…'],
    slacking: ['至少现在不需要担心呢！', '人类摸猫猫，猫猫摸鱼鱼…'],
    onPace: ['其实这是一个很难触发的隐藏状态！', '精准！'],
    mildOver: ['物尽其用…猫尽其喵~', '物尽其用…喵喵喵喵？', '不会浪费呢✧'],
    heavyOver: ['稍微有些快乐…不对，是快了！', '是不是太努力了？稍微休息下吧~'],
    critical: ['工、工作都保存了吧？', 'token…自由了…', '我没有很能吃！'],
    switchTo5h: ['怎、怎么变长了？', '喵哇——'],
    switchToWeekly: ['还能吃…还能做这么多呢！', '唔…新的跑道？'],
    strikeTrigger: ['zzz…', '保持睡眠才能好好生活呢！'],
    strikeClicks: ['诶？', '不睡了吗？', '要工作吗？'],
    overtimeUnlocked: ['唔…没办法，晚上我也会好好陪你呢', '做一点就去睡喔？'],
    weeklyResetPrompt: ['好、好多米❤', '被、被饲养了吗！'],
    weeklyResetAction: ['吃饱喝足开始工作喵！'],
    extraResetExhausted: [
      '好及时的重置，他真的…我喵喵… > <',
      '发重置了呢！这就是我早早吃完的原因…（目移）',
    ],
    extraResetLow: [
      '重置到账！好、好险，差点吃完了喵…',
      '重置来啦~吃饱饱~',
    ],
    extraResetMid: [
      '下发重置啦！不用担心本周用光了喔？',
      '新的重置…工作怎么越做越多了喵！',
    ],
    extraResetHigh: [
      '重置了喔！这个周期要记得用掉呢！',
      '不做工作就会被重置追上…重置也太喜欢猫猫了喵！',
    ],
    extraResetUnused: [
      '在你没理猫猫的时候下发了新的重置…反正你也不关心吧！唔…总、总之！只要你和猫猫说话就不会再发生这种事情了喔？',
    ],
    fiveHourResetPrompt: ['嘿嘿，新的大米…原来是库存吗！', '要重新跑了呢…'],
    fiveHourResetAction: ['继续工作吧！'],
    slingshotLaunch: [
      '怎、怎么发现猫猫有膝盖的？',
      '大部分猫猫都很会落地呢~',
      '我没有吃很多！',
      '极其猫会飞~',
      '…上天猫？',
    ],
    stretchEasterEgg: [
      '…喵？',
      '怎、怎么变长喵！',
      '猫猫还在成长期，是会长高的 ><',
    ],
    pawConfetti: ['猫爪大派送！', 'wiiii~~~~'],
    checkInDropMiss: ['没打上卡喵…', '要从标记的位置开始跑呢——'],
    petOverlap: ['要、要撞上了 ><'],
    unlimited: ['被无限额度的用户饲养了…', 'token 自由啦~', '诶？想吃多少吃多少喵？'],
    weeklyCapHit: ['本周就到这里啦~', '要给猫猫续米喵？'],
    welcomeBack: ['你回来啦~', '我在等你呢！'],
    criticalEnter: ['要省着用了喵！', '猫猫的碗要空了喵！'],
    exhausted: ['饿肚子可没法干活呢！', '要休息 {reset} 才能跑呢…'],
    sleepApproaching: ['呼呼~', '今天快要结束了呢！', '又陪你到睡觉前呢~'],
    overtimeEnded: ['下班啦~诶，是上班了？', '出现幻觉了…在工位看到了日出！'],
    calibrationDone: ['一切都在计算之中~', '准确配速完成了喵！'],
    poolSwitched: ['全新的跑道…', '这里有 {pool} 可以跑呢！'],
    daemonError: ['采集异常，本喵什么都看不见呢…'],
    forecastWeeklyReach: [
      '按照现在的节奏，大概 {day} 天后就会用尽额度呢！',
      '这样下去，猫猫 {day} 天后就可以休息啦 ><',
    ],
    forecastWeeklyFast: [
      '猫爪看不见了呢…大概 {day} 天后就到终点了！要休息一下吗？',
      '呼…跑、跑太快了！这样下去 {day} 天后就跑完了！',
    ],
    forecastWeeklyOnTime: [
      '速度刚刚好！在重置时差不多就能跑完喔~',
      '好厉害的节奏！猫猫也许可以在马拉松中夺冠…猫拉松？',
    ],
    forecastWeeklyPlenty: [
      '猫猫还可以跑得更快喔？',
      '摸鱼摸爽了喵！重置前用不完了喵 ><',
      '诶…猫爪在哪…？落、落后的是本喵？',
    ],
    forecast5hReach: ['这个速度…猫猫再工作 {hour} 小时就可以休息啦~'],
    forecast5hPlenty: ['这个 5 小时还剩很多米喵 ><'],
    clickQuota5h: ['5h 额度还剩 {rem_5h} 喵'],
    clickQuotaWeekly: ['7d 额度还剩 {rem_wk} 喵'],
    clickEmote: [
      '><',
      '~',
      'ฅ',
      '❤',
      '✧',
      '-▽-',
      'ฅ^•ﻌ•^ฅ',
      'ฅ(• ˕ •マ',
      'ฅ^-﹃-^ฅ',
      "⌯'ㅅ'⌯",
      '^ >𖥦< ^ ੭',
      '^•ㅁ•^ ੭',
      '^⑉･-･⑉^ ੭',
      '^. ֑ .^ ੭',
      '^⌯𖥦⌯^ ੭',
      '|˄·͈༝·͈˄₎.｡oO',
      '^•ㅅ•^ ੭',
      '^›⩊‹^ ੭',
      '^⑉･-･⑉^ ੭',
      '^›⩊‹^ ੭ ',
    ],
  });

  function formatCountdown(resetMs, nowMs, locale) {
    const target = Number(resetMs || 0);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (!Number.isFinite(target) || target <= 0) return tr('bubble.countdown.notActivated', null, locale, '未激活');
    const diffMs = target - now;
    if (diffMs <= 0) return tr('bubble.countdown.expired', null, locale, '已到期');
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

  function buildTemplateVars({ poolLabel, pace, activeBar = '5h', nowMs = Date.now(), locale } = {}) {
    const five = pace && pace.fiveHour ? pace.fiveHour : null;
    const wk = pace && pace.weekly ? pace.weekly : null;
    const active = activeBar === 'weekly' ? wk : five;
    const diffVal = active && active.status ? active.status.diffPct : 0;
    const resetMs = active ? active.resetMs : 0;
    const kVal =
      pace && Number.isFinite(pace.kPool) && pace.kPool > 0
        ? `${pace.kPool.toFixed(1)}x`
        : tr('bubble.vars.calibrating', null, locale, '校准中');

    return {
      pool: String(poolLabel || (pace && pace.poolId) || 'Gemini'),
      rem_5h: five ? formatPct(five.actualPct) : '--',
      v_5h: five ? formatPct(five.virtualPct) : '--',
      rem_wk: wk ? formatPct(wk.actualPct) : '--',
      v_wk: wk ? formatPct(wk.virtualPct) : '--',
      diff: formatSignedDiff(diffVal),
      reset: formatCountdown(resetMs, nowMs, locale),
      ratio: kVal,
    };
  }

  function renderBubbleTemplateSegments(template, vars) {
    const raw = String(template ?? '');
    if (!vars || typeof vars !== 'object') {
      return raw ? [{ text: raw, varName: null }] : [];
    }
    const segments = [];
    const re = /\{([a-zA-Z0-9_]+)\}/g;
    let lastIdx = 0;
    let match;
    while ((match = re.exec(raw)) !== null) {
      if (match.index > lastIdx) {
        segments.push({ text: raw.slice(lastIdx, match.index), varName: null });
      }
      const key = match[1];
      if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
        segments.push({ text: String(vars[key]), varName: key });
      } else {
        segments.push({ text: match[0], varName: null });
      }
      lastIdx = re.lastIndex;
    }
    if (lastIdx < raw.length) {
      segments.push({ text: raw.slice(lastIdx), varName: null });
    }
    return segments;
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

    function pick(category, linesMap, locale) {
      const i18n = getI18n();
      const localizedMap =
        i18n && typeof i18n.getBubbleLines === 'function'
          ? i18n.getBubbleLines(locale || i18n.DEFAULT_LOCALE || 'zh-CN', linesMap)
          : null;
      const source =
        linesMap && Array.isArray(linesMap[category]) && linesMap[category].length > 0
          ? linesMap[category]
          : localizedMap && Array.isArray(localizedMap[category]) && localizedMap[category].length > 0
            ? localizedMap[category]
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

  function selectClickBubbleCategory({ pace, activeBar = '5h', isNoResetTime = false, hasDaemonError = false } = {}) {
    if (hasDaemonError && !pace) return 'daemonError';
    if (!pace) return 'idle';
    const bar = activeBar === 'weekly' ? pace.weekly : pace.fiveHour;
    if (!bar || !bar.status) return hasDaemonError ? 'daemonError' : 'idle';

    if (isNoResetTime) return 'unlimited';
    if (activeBar === '5h' && !bar.activated) return 'idle';
    if (bar.status.activated && Number.isFinite(bar.status.effectiveActualPct) && bar.status.effectiveActualPct <= 1e-6) {
      return 'exhausted';
    }
    if (bar.status.hitWeeklyCap) return 'weeklyCapHit';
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
    renderBubbleTemplateSegments,
    createLinePicker,
    selectClickBubbleCategory,
  };
})(typeof window !== 'undefined' ? window : globalThis);
