export const DEFAULT_LOCALE = 'zh-CN';

export const SUPPORTED_LOCALES = Object.freeze(['zh-CN', 'en']);

export const LOCALE_OPTIONS = Object.freeze([
  Object.freeze({ value: 'zh-CN', label: '简体中文' }),
  Object.freeze({ value: 'en', label: 'English' }),
]);

export const PEAK_DAY_LABELS_BY_LOCALE = Object.freeze({
  'zh-CN': Object.freeze(['天', '一', '二', '三', '四', '五', '六']),
  en: Object.freeze(['7', '1', '2', '3', '4', '5', '6']),
});

export const BUBBLE_LINES_BY_LOCALE = Object.freeze({
  'zh-CN': Object.freeze({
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
    petOverlap: ['要、要撞上了 > <'],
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
      '摸鱼摸爽了喵！重置前用不完了喵><',
      '诶…猫爪去哪里啦？落、落后的是本喵？',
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
      '> ·',
      '✧',
      '-▽-',
      'ฅ^•ﻌ•^ฅ',
      'ฅ(• ˕ •マ',
      'ฅ^-﹃-^ฅ',
      "⌯'ㅅ'⌯",
      '^•ㅁ•^ ੭',
      '^⑉･-･⑉^ ੭',
      '^. ֑ .^ ੭',
      '^⌯𖥦⌯^ ੭',
      '|˄·͈༝·͈˄₎.｡oO',
      '^•ㅅ•^ ੭',
      '^›⩊‹^ ੭',
    ],
  }),
  en: Object.freeze({
    idle: ['Working hard today too, nya!', "N-not zoning out, I swear > <"],
    calibrating: ['How much are we doing today, nya?', 'Hmm…'],
    slacking: ['No need to worry right now, nya!', 'Human pets cat, cat slacks off~'],
    onPace: ['Whoa, a super rare hidden state, nya!', 'Purr-fect pace!'],
    mildOver: ['Every token put to good use, nya~', 'Make it count… meow meow?', 'Zero waste✧'],
    heavyOver: ['Feeling a bit fast—wait, too fast, nya!', 'Working too hard? Take a quick breather~'],
    critical: ['Y-you saved your work, right? > <', 'Tokens… are free at last…', "I didn't eat that much, nya!"],
    switchTo5h: ['W-why did it get longer, nya?', 'Myaaa——'],
    switchToWeekly: ['Still so much left to eat—I mean do, nya!', 'Ooh… a fresh track?'],
    strikeTrigger: ['zzz…', 'Good sleep makes a good life, nya!'],
    strikeClicks: ['Eh?', 'Not sleeping yet, nya?', 'Back to work?'],
    overtimeUnlocked: ["Mmm… fine, I'll stay up with you tonight, nya", 'Just a little bit, then bed, okay?'],
    weeklyResetPrompt: ['S-so many treats❤', 'Am I being spoiled right now, nya?!'],
    weeklyResetAction: ['Belly full, ready to work, nya!'],
    extraResetExhausted: [
      'A reset right on time… truly a blessing, nya > <',
      "Bonus reset! That's totally why I finished early… (looks away)",
    ],
    extraResetLow: [
      'Reset arrived! P-phew, almost emptied the bowl, nya…',
      'Fresh reset~ time to feast~',
    ],
    extraResetMid: [
      'Bonus reset dropped! No need to worry about running out this week, nya~',
      'Another reset… why is the workload growing, nya?!',
    ],
    extraResetHigh: [
      "It reset, nya! Don't forget to use it this cycle~",
      'Slacking lets resets catch up… resets sure love kitties, nya!',
    ],
    extraResetUnused: [
      "A new reset dropped while you ignored me… not like you care! H-hmph! Just talk to kitty and it won't happen again, okay?",
    ],
    fiveHourResetPrompt: ['Hehe, fresh treats… oh, from the stash, nya!', 'Time to run again…'],
    fiveHourResetAction: ["Let's keep going, nya!"],
    slingshotLaunch: [
      'H-how did you know cats have knees, nya?!',
      'Most cats nail the landing~',
      "I'm not heavy, nya!",
      'Flying kitty incoming~',
      '…To the moon, nya?',
    ],
    stretchEasterEgg: [
      '…Nya?',
      'W-why am I getting longer, nya?!',
      "Kitty's still growing, I can get taller ><",
    ],
    pawConfetti: ['Paw-fetti shower, nya!', 'wiiii~~~~'],
    checkInDropMiss: ['Missed the check-in, nya…', 'Gotta start from the paw marker——'],
    petOverlap: ['W-watch out, gonna bump > <'],
    unlimited: ['Adopted by an unlimited-quota human…', 'Token freedom, nya~', 'Wait, all-you-can-eat?!'],
    weeklyCapHit: ["That's a wrap for this week~", 'Refill the kitty bowl, nya?'],
    welcomeBack: ['Welcome back, nya~', 'I was waiting for you!'],
    criticalEnter: ['Time to ration carefully, nya!', "Kitty's bowl is almost empty, nya!"],
    exhausted: ["Can't work on an empty tummy, nya!", 'Need {reset} of rest before running…'],
    sleepApproaching: ['Yawn~', 'Almost the end of the day, nya!', 'Stayed with you till bedtime again~'],
    overtimeEnded: ['Clocking out~ wait, is it morning already?', 'Seeing things… is that a sunrise at the desk?!'],
    calibrationDone: ['All according to purr-calculation~', 'Pace calibration complete, nya!'],
    poolSwitched: ['A brand new track…', 'We can run on {pool} here, nya!'],
    daemonError: ["Collector hiccup—kitty can't see anything, nya…"],
    forecastWeeklyReach: [
      'At this pace, quota will run out in about {day} days, nya!',
      'Keep this up and kitty gets to rest in {day} days ><',
    ],
    forecastWeeklyFast: [
      "Can't even see the paws… finish line in about {day} days! Want a quick break?",
      'Phew… t-too fast! At this speed we will finish in {day} days, nya!',
    ],
    forecastWeeklyOnTime: [
      'Purr-fect pace! Should finish right around reset time~',
      'Amazing rhythm! Maybe kitty could win a marathon… a meow-athon?',
    ],
    forecastWeeklyPlenty: [
      'Kitty can run even faster, you know~?',
      "Slacking feels great, nya! Won't finish before reset ><",
      "Huh… where'd the paw marker go? W-wait, am I the one falling behind?!",
    ],
    forecast5hReach: ['At this speed… kitty can rest after {hour} more hours of work~'],
    forecast5hPlenty: ['Still tons of treats left in this 5h window, nya ><'],
    clickQuota5h: ['5h quota has {rem_5h} left, nya!'],
    clickQuotaWeekly: ['7d quota has {rem_wk} left, nya!'],
    clickEmote: [
      '><',
      '~',
      'ฅ',
      '❤',
      '> ·',
      '✧',
      '-▽-',
      'ฅ^•ﻌ•^ฅ',
      'ฅ(• ˕ •マ',
      'ฅ^-﹃-^ฅ',
      "⌯'ㅅ'⌯",
      '^•ㅁ•^ ੭',
      '^⑉･-･⑉^ ੭',
      '^. ֑ .^ ੭',
      '^⌯𖥦⌯^ ੭',
      '|˄·͈༝·͈˄₎.｡oO',
      '^•ㅅ•^ ੭',
      '^›⩊‹^ ੭',
    ],
  }),
});

export const MESSAGES = Object.freeze({
  'zh-CN': Object.freeze({
    // Client overlay
    'client.barTitle.5h': '5h额度',
    'client.barTitle.weekly': '周额度',
    'client.timeBarTitle.5h': '5h窗口刷新',
    'client.timeBarTitle.weekly': '每周刷新',
    'client.aria.pet': 'Paw Pace 像素宠物',
    'client.aria.pawMarker': '配速进度猫爪标记',
    'client.alt.pawMarker': '配速标记',
    'client.pill.checkin': '等待打卡…',
    'client.pill.strike': '现在是睡觉时间！',
    'client.pill.overtime': '正在加班！',
    'client.pill.critical': '没、没有余量了 > <',
    'client.pill.warn': '配速分析中…',
    'client.pill.on_pace': '节奏正好！',
    'client.pill.overspend': '消耗有些快…',
    'client.pill.surplus': '还有余裕呢！',
    'client.pill.unlimited': '无、无限额度？',
    'client.pill.welcome': '你回来啦~',
    'client.pill.continue': '那么继续吧！',
    'client.bubble.updateAvailable': '有新的更新了喵！',
    'client.bubble.updateSilentDone': '更新在后台悄悄完成了喵！',
    'client.bubble.bareLaunchFallback': '检测到 Antigravity 裸启动，可在设置中修复快捷方式后重启恢复。',
    'client.bubble.refreshCooldown': '刷新冷却中，{sec}s 后再试喔~',
    'client.bubble.refreshing': '正在刷新额度~',
    'client.bubble.featureTipsIntro': '📖 这里有功能提示教学可以查看喔！右键点击猫猫或跑道即可开启~',
    'client.bubble.featureTipsPrompt': '📖 要查看功能提示吗？左键点击继续查看，再次右键关闭提示~',
    'client.bubble.featureTips.1': '1/13: 🖱️ 光标悬浮在这里，可以展开跑道详情喔~',
    'client.bubble.featureTips.2': '2/13: 🖱️ 双击跑道或桌宠猫猫，切换 5h 额度跑道和周额度跑道~',
    'client.bubble.featureTips.3': '3/13: 🔋 整个上沿都是跑道！Paw Pace 使用分段进度条，有实心颜色的部分就是当前剩余的额度！',
    'client.bubble.featureTips.4': '4/13: 🐾 猫爪是配速标记，控制消耗在配速标记附近，就可以在重置前刚好用完全部的额度呢~',
    'client.bubble.featureTips.5': '5/13: 🐾 如果猫猫超过了配速标记，这段进度条就会显示成虚线，说明当前的消耗有些快，可能会在重置前用完喔~',
    'client.bubble.featureTips.6': '6/13: ⚙️ 在整个窗口的右上角插件中，可以在侧边栏打开 Paw Pce 设置，填写您的工作习惯，设定睡觉时间和绝好调时间，来让配速更加精准~',
    'client.bubble.featureTips.7': '7/13: ⚙️ 设置中还可以调整外观配色、提醒或者自定义桌宠和标记形象~有新衣服给猫猫吗❤',
    'client.bubble.featureTips.8': '8/13: 🛏️ 如果设定了睡眠时间，猫猫会在这段时间罢工，进度条也不会再刷新！连续点击叫醒猫猫来继续工作，这段时间也会从睡眠中排除，以重新计算配速~',
    'client.bubble.featureTips.9': '9/13: ⏰ 工作中超过了重置时间，猫猫需要打卡才能继续工作！把猫猫拖动到猫爪标记上打卡，来开启新一轮窗口的工作吧~',
    'client.bubble.featureTips.10': '10/13: ⏳ 下沿是时间跑道，其实没有什么在跑啦~操作和上沿的跑道一样，也是悬浮和双击，请试试看~',
    'client.bubble.featureTips.11': '11/13: 对了，请不要随便拖拽猫猫…会发生可怕~~~~的事！请专心工作啦~',
    'client.bubble.featureTips.12': '12/13: 好~~~~长的提示就结束啦，忘记的话请随时右键查看喔~',
    'client.bubble.featureTips.13': '13/13: 喵^›⩊‹^ ੭',

    // Bubble countdown / vars
    'bubble.countdown.notActivated': '未激活',
    'bubble.countdown.expired': '已到期',
    'bubble.vars.calibrating': '校准中',
    'bubble.vars.lessThanOneDay': '不到 1',

    // Color schemes
    'colorScheme.follow_theme': '跟随主题',
    'colorScheme.cat_eyes': '猫猫瞳色',
    'colorScheme.neon_sunset': 'Neon Sunset',
    'colorScheme.fire_and_ice': 'Fire&Ice',
    'colorScheme.aurora': 'Aurora',
    'colorScheme.quiet_morning': 'Quiet Morning',

    // Settings panel
    'settings.pageTitle': 'Paw Pace 设置',
    'settings.hero.title': 'Paw Pace · 猫猫配速',
    'settings.hero.desc': '面向 Google Antigravity 2.0 的零侵入式 额度配速进度条 插件，和极其猫一起轻松把握工作节奏~',
    'settings.holdBtn.title': '长按确认触发',

    'settings.group.appearance': '外观',
    'settings.language.label': '语言',
    'settings.language.desc': '切换插件界面与猫猫气泡的显示语言。',
    'settings.colorScheme.label': '配色方案',
    'settings.colorScheme.desc': '更改跑道的主题颜色配置。',
    'settings.statusPill.label': '状态显示',
    'settings.statusPill.desc': '在详情展开时显示当前的状态标签，简洁会显示部分关键状态标签。',
    'settings.statusPill.off': '关闭',
    'settings.statusPill.compact': '简洁',
    'settings.statusPill.full': '完整',
    'settings.compactOpacity.label': '跑道不透明度',
    'settings.compactOpacity.desc': '调整跑道的透明度。',
    'settings.barDirection.label': '跑道方向',
    'settings.barDirection.desc': '决定猫猫从右往左跑，还是从左往右跑。',
    'settings.barDirection.standard': '标准余量',
    'settings.barDirection.rightAligned': '反向余量',
    'settings.lowQuota.label': '限额告警阈值',
    'settings.lowQuota.desc': '实际可用余量低于告警阈值时触发跑道红条和台词。',
    'settings.powerSave.label': '省电模式',
    'settings.powerSave.desc': '开启省电模式后，在窗口失焦或隐藏时冻结宠物与进度条动效。',

    'settings.group.timeBar': '时间跑道',
    'settings.timeBarEnabled.label': '显示时间跑道',
    'settings.timeBarEnabled.desc': '在底部显示窗口剩余时间的进度条。',
    'settings.timeBarSync.label': '跑道联动',
    'settings.timeBarSync.desc': '时间跑道和额度跑道关联，同步切换 5h / 周显示。',
    'settings.timeBarColor.label': '时间跑道颜色',
    'settings.timeBarColor.desc': '单独调整时间跑道的配色，关闭后将跟随整体配色方案。',
    'settings.timeBarColor.pickTitle': '选择时间跑道颜色',
    'settings.timeBarOpacity.label': '时间跑道不透明度',
    'settings.timeBarOpacity.desc': '单独设置时间跑道的透明度，0% 时跟随跑道透明度设置。',
    'settings.timeBarDynamic.label': '动态颜色',
    'settings.timeBarDynamic.desc': '打开后将根据剩余刷新时间或状态显示不同的颜色。',
    'settings.timeBarDynamic.off': '关闭',
    'settings.timeBarDynamic.status': '状态动态',
    'settings.timeBarDynamic.time': '时间动态',
    'settings.timeBarAlert.label': '时间告警',
    'settings.timeBarAlert.desc': '剩余刷新时间低于告警阈值时触发特殊跑道颜色提醒，0% 关闭告警。',

    'settings.group.interaction': '交互',
    'settings.bubbleAutoClose.label': '气泡自动关闭时长',
    'settings.bubbleAutoClose.desc': '默认 5s，悬停气泡期间暂停倒计时（0 表示不自动关闭，再次点击关闭）。',
    'settings.hoverExpand.label': '展开详情悬停速度',
    'settings.hoverExpand.desc': '光标悬停时展开详情，在这里设置触发偏好。',
    'settings.autoHide.label': '展开详情隐藏速度',
    'settings.autoHide.desc': '详情展开后自动隐藏回简洁状态的速度，从光标移开后开始计时，在这里设置触发偏好。',
    'settings.soundVolume.label': '交互音效',
    'settings.soundVolume.desc': '交互音效的音量调整，滑动到最左边时关闭所有音效。',
    'settings.speed.fast': '快速',
    'settings.speed.normal': '正常',
    'settings.speed.slow': '慢速',
    'settings.resetSparkles.label': '跑道提醒动效',
    'settings.resetSparkles.desc': '重置发生时跑道出现星光动效。',
    'settings.burnForecast.label': '开启消耗预测',
    'settings.burnForecast.desc': '根据最近的消耗速度，在多个对话轮次后触发用尽时间预测提醒气泡。',

    'settings.group.petAndMarker': '桌宠与配速标记',
    'settings.petSize.label': '桌宠尺寸',
    'settings.petSize.desc': '默认 32px，移动滑块调整桌宠大小，滑至最左端关闭桌宠显示。',
    'settings.petSprite.label': '自定义桌宠形象',
    'settings.petSprite.desc': '填写自定义的精灵图本地路径或 URL 链接，留空返回默认设置。',
    'settings.petSprite.placeholder': '留空使用内置像素猫娘（支持本地路径或 URL）',
    'settings.petStretchMarks.label': '身体拉伸部位标记',
    'settings.petStretchMarks.desc': '拖动预览图上的两条虚线，标记向上提拉桌宠时仅拉长的身体范围（头部与脚部保持不变形）。',
    'settings.petStretchMarks.headLine': '头部底端',
    'settings.petStretchMarks.footLine': '脚部顶端',
    'settings.petStretchMarks.reset': '重置标记',
    'settings.petStretchMarks.testPull': '测试拉长',
    'settings.petStretchMarks.loading': '正在加载预览图…',
    'settings.petStretchMarks.loadError': '预览图加载失败，请检查路径或链接是否正确。',
    'settings.markerSize.label': '配速标记尺寸',
    'settings.markerSize.desc': '默认 12px，移动滑块调整配速标记大小，滑至最左端关闭配速标记显示。',
    'settings.markerImage.label': '自定义配速标记',
    'settings.markerImage.desc': '填写自定义的配速标记图片本地路径或 URL 链接，留空返回默认像素猫爪。',
    'settings.markerImage.placeholder': '留空使用内置像素猫爪（支持本地路径或 URL）',
    'settings.common.off': '关闭',
    'settings.common.resetDefault': '重置为默认',

    'settings.group.algorithm': '配速算法',
    'settings.fiveHourMode.label': '5 小时跑道换算模式',
    'settings.fiveHourMode.desc': '5 小时限额与周限额的动态换算方法，使 5 小时跑道的配速标记以周限额余量（或最大余量）为准；选择独立模式后，无论剩余的 5 小时配额能否用尽周限额，都只以 5 小时限额总量来进行配速。',
    'settings.fiveHourMode.smart': '智能换算',
    'settings.fiveHourMode.independent': '独立模式',
    'settings.calibration.label': '动态配速算法',
    'settings.calibration.desc': '观测各配额池的 5 小时限额与周限额的换算比例，样本收集需要至少 0.5% 周限额，样本不足时将使用默认比例换算。',
    'settings.calibration.samples': '已收集样本 {samples}, {sumWk}%',
    'settings.calibration.ratio': '1% 周限额 = {k}% 5 小时限额',
    'settings.calibration.collecting': '样本收集中…你是不是没有在工作！',
    'settings.calibration.reset': '重置',

    'settings.group.sleep': '睡眠',
    'settings.sleepTime.label': '每日睡眠时间',
    'settings.sleepTime.desc': '睡眠时间将不作为配速参考依据，可以设置跨零点时间，关闭后会一起关闭睡眠算法和加班模式。',
    'settings.overtimeMode.label': '加班模式算法',
    'settings.overtimeMode.desc': '加班开始后的扣除睡眠时间方法，用以计算配速：现在开加选项不会扣除加班前进入的睡眠时间；加一整晚选项则会将本轮睡眠时间全部扣除。',
    'settings.overtimeMode.fromActivation': '现在开加',
    'settings.overtimeMode.fullNight': '加一整晚',
    'settings.endOvertime.label': '结束加班',
    'settings.endOvertime.desc': '手动结束加班，然后开始睡觉！将会返还本轮剩余的睡眠时间。',
    'settings.endOvertime.btn': '下班！',

    'settings.group.peakHours': '绝好调时间',
    'settings.peakHours.label': '绝好调时间',
    'settings.peakHours.desc': '设置每天的绝好调工作时间，配速算法将给这段时间分配可自定义的更多额度。',
    'settings.peakHours.addAria': '添加绝好调时间',
    'settings.peakHours.deleteAria': '删除此绝好调时间段',
    'settings.peakHours.quotaShare.label': '额度分配',
    'settings.peakHours.quotaShare.desc': '给绝好调时间分配的额度总量。',

    'settings.group.updater': '版本更新',
    'settings.autoUpdate.label': '自动更新',
    'settings.autoUpdate.desc': '在启动时进行更新静默检查，当前版本 {ver}。',
    'settings.repo.label': 'GitHub 仓库配置',
    'settings.repo.desc': '更新源设置，自动更新时会拉取 Release 发布包。',
    'settings.repo.placeholder': '例如：L1keyneko/agy-paw-pace',
    'settings.shortcut.label': '快捷方式 CDP 参数守护',
    'settings.shortcut.desc': '维护桌面、开始菜单、任务栏中快捷方式的参数，含参启动才能正常使用自定义插件。',
    'settings.shortcut.btn': '修复快捷方式',
    'settings.shortcut.hint': '已扫描 {scanned} 个快捷方式，已含参数 {ok}，本次修补 {patched}',

    'settings.group.danger': '危险区域',
    'settings.delete.label': '删除插件',
    'settings.delete.desc': '删除本插件和用户设置……有问题的话请在 issue 中填写下反馈喵！谢谢使用喵！',
    'settings.delete.btn': '删除插件',
    'settings.delete.modalTitle': '删除插件',
    'settings.delete.modalBody': '确定要删除插件 Paw Pace 吗？这将同时删除此插件的目录和自定义内容。',
    'settings.delete.cancel': '取消',
    'settings.delete.confirm': '删除插件',

    // Standalone settings page
    'settingsPage.loadFailed': '设置模块加载失败，请重试或重启 Paw Pace Sidecar。',
    'settingsPage.saveFailed': '保存设置失败，请稍后重试',
    'settingsPage.disconnected': '无法连接到 Paw Pace 后台服务，正在等待重连…',
    'settingsPage.fetchFailed': '获取状态失败，正在重试…',

    // Daemon & updater messages
    'daemon.update.silentApplied': '已在后台静默更新至 {ver}，下次打开时生效',
    'daemon.update.hotReloaded': '已热更新前端脚本 ({ver})',
    'daemon.update.restarting': '已更新至 {ver}，正在重启 Sidecar...',
    'updater.err.invalidRepo': '尚未配置有效的 GitHub 仓库地址（owner/repo）',
    'updater.err.httpStatus': 'GitHub API 返回 HTTP {status}',
    'updater.err.dirtyWorktree': '工作区存在未提交改动，已阻止 git pull 以保护本地更改',
    'updater.err.checkFailed': '更新检查失败',
    'updater.err.noZipAsset': '最新 Release 未附带 .zip 发布包',
    'updater.err.untrustedDownloadHost': '发布包下载域名不在 GitHub HTTPS 白名单中',
    'updater.err.missingShaFile': '缺少受信任的 SHA-256 校验文件，已拒绝安装',
    'updater.err.shaDownloadFailed': '无法下载 SHA-256 校验文件',
    'updater.err.invalidShaValue': '未能解析有效的 64 位 SHA-256 校验值',
    'updater.err.zipDownloadFailed': '下载 Release 发布包失败',
    'updater.err.shaMismatch': '发布包 SHA-256 校验失败，文件可能已损坏或被篡改',
    'shortcut.bareLaunchNotice': '检测到 Antigravity 未携带 --remote-debugging-port=0 启动，请先修复快捷方式并在合适时机重启窗口恢复悬浮条。',
  }),

  en: Object.freeze({
    // Client overlay
    'client.barTitle.5h': '5h Quota',
    'client.barTitle.weekly': 'Weekly',
    'client.timeBarTitle.5h': '5h Reset',
    'client.timeBarTitle.weekly': 'Weekly Reset',
    'client.aria.pet': 'Paw Pace pixel pet',
    'client.aria.pawMarker': 'Pace paw marker',
    'client.alt.pawMarker': 'Pace marker',
    'client.pill.checkin': 'Check-in…',
    'client.pill.strike': 'Bedtime!',
    'client.pill.overtime': 'Overtime!',
    'client.pill.critical': 'L-low quota > <',
    'client.pill.warn': 'Analyzing…',
    'client.pill.on_pace': 'On pace!',
    'client.pill.overspend': 'A bit fast…',
    'client.pill.surplus': 'Plenty left!',
    'client.pill.unlimited': 'Unlimited?!',
    'client.pill.welcome': 'Welcome back~',
    'client.pill.continue': "Let's go!",
    'client.bubble.updateAvailable': 'A new update is out, nya!',
    'client.bubble.updateSilentDone': 'Quietly updated in the background, nya!',
    'client.bubble.bareLaunchFallback': 'Antigravity started without debug port. Fix shortcuts in Settings and restart to restore the bar.',
    'client.bubble.refreshCooldown': 'Refresh cooling down, try again in {sec}s, nya~',
    'client.bubble.refreshing': 'Refreshing quota, nya~',
    'client.bubble.featureTipsIntro': '📖 There is a feature guide available, nya! Right-click the cat or track bar to view~',
    'client.bubble.featureTipsPrompt': '📖 Want to view the feature guide? Left-click to continue, right-click again to close~',
    'client.bubble.featureTips.1': '1/13: 🖱️ Hover here to expand the track details, nya~',
    'client.bubble.featureTips.2': '2/13: 🖱️ Double-click the track or desktop cat to switch between the 5h and weekly quota tracks~',
    'client.bubble.featureTips.3': '3/13: 🔋 The entire top edge is a track! Paw Pace uses a segmented progress bar where the solid color shows your remaining quota!',
    'client.bubble.featureTips.4': '4/13: 🐾 The paw is the pace marker—keep usage near the marker to use up your quota right before reset~',
    'client.bubble.featureTips.5': '5/13: 🐾 If the cat passes the pace marker, that segment turns dashed, meaning you are burning a bit fast and might run out before reset~',
    'client.bubble.featureTips.6': '6/13: ⚙️ From the top-right extensions menu, open Paw Pace Settings in the sidebar to set your sleep and peak hours for more accurate pacing~',
    'client.bubble.featureTips.7': '7/13: ⚙️ In Settings you can also customize themes, alerts, or the pet and marker sprites—got any new outfits for the cat? ❤',
    'client.bubble.featureTips.8': '8/13: 🛏️ During sleep hours, the cat goes on strike and the bar pauses! Click repeatedly to wake the cat and exclude that time from sleep pacing~',
    'client.bubble.featureTips.9': '9/13: ⏰ When a reset passes while working, check in to keep going! Drag the cat onto the paw marker to start the new window~',
    'client.bubble.featureTips.10': '10/13: ⏳ The bottom edge is the time track—nothing runs on it, and hover/double-click work just like the top track, give it a try~',
    'client.bubble.featureTips.11': '11/13: Oh, and please do not drag the cat around casually… scary~~~~ things will happen! Focus on work~',
    'client.bubble.featureTips.12': '12/13: That wraps up the loooong guide! Right-click anytime if you forget~',
    'client.bubble.featureTips.13': '13/13: Nya ^›⩊‹^ ੭',

    // Bubble countdown / vars
    'bubble.countdown.notActivated': 'Inactive',
    'bubble.countdown.expired': 'Expired',
    'bubble.vars.calibrating': 'Calibrating',
    'bubble.vars.lessThanOneDay': '<1',

    // Color schemes
    'colorScheme.follow_theme': 'Follow Theme',
    'colorScheme.cat_eyes': 'Cat Eyes',
    'colorScheme.neon_sunset': 'Neon Sunset',
    'colorScheme.fire_and_ice': 'Fire&Ice',
    'colorScheme.aurora': 'Aurora',
    'colorScheme.quiet_morning': 'Quiet Morning',

    // Settings panel (concise English copy)
    'settings.pageTitle': 'Paw Pace Settings',
    'settings.hero.title': 'Paw Pace',
    'settings.hero.desc': 'Zero-invasive quota pacing bar & pixel kitty for Google Antigravity 2.0~',
    'settings.holdBtn.title': 'Hold to confirm',

    'settings.group.appearance': 'Appearance',
    'settings.language.label': 'Language',
    'settings.language.desc': 'Display language for UI and kitty bubbles.',
    'settings.colorScheme.label': 'Color Scheme',
    'settings.colorScheme.desc': 'Theme palette for the pacing bar.',
    'settings.statusPill.label': 'Status Pill',
    'settings.statusPill.desc': 'Show status pill on expand. Compact shows key states only.',
    'settings.statusPill.off': 'Off',
    'settings.statusPill.compact': 'Compact',
    'settings.statusPill.full': 'Full',
    'settings.compactOpacity.label': 'Bar Opacity',
    'settings.compactOpacity.desc': 'Adjust the compact bar opacity.',
    'settings.barDirection.label': 'Bar Direction',
    'settings.barDirection.desc': 'Choose whether kitty runs right-to-left or left-to-right.',
    'settings.barDirection.standard': 'Standard',
    'settings.barDirection.rightAligned': 'Reversed',
    'settings.lowQuota.label': 'Low Quota Alert',
    'settings.lowQuota.desc': 'Trigger red bar and alert lines below this threshold.',
    'settings.powerSave.label': 'Power Save',
    'settings.powerSave.desc': 'Pause pet and bar animations when window is unfocused.',

    'settings.group.timeBar': 'Time Bar',
    'settings.timeBarEnabled.label': 'Show Time Bar',
    'settings.timeBarEnabled.desc': 'Show remaining reset time bar at the bottom.',
    'settings.timeBarSync.label': 'Sync with Quota Bar',
    'settings.timeBarSync.desc': 'Switch 5h / Weekly together with the quota bar.',
    'settings.timeBarColor.label': 'Custom Color',
    'settings.timeBarColor.desc': 'Override time bar color; off follows the color scheme.',
    'settings.timeBarColor.pickTitle': 'Pick time bar color',
    'settings.timeBarOpacity.label': 'Time Bar Opacity',
    'settings.timeBarOpacity.desc': '0% follows the main bar opacity.',
    'settings.timeBarDynamic.label': 'Dynamic Color',
    'settings.timeBarDynamic.desc': 'Shift color based on pace status or remaining time.',
    'settings.timeBarDynamic.off': 'Off',
    'settings.timeBarDynamic.status': 'Status',
    'settings.timeBarDynamic.time': 'Time',
    'settings.timeBarAlert.label': 'Time Alert',
    'settings.timeBarAlert.desc': 'Highlight bar below remaining time threshold (0% disables).',

    'settings.group.interaction': 'Interaction',
    'settings.bubbleAutoClose.label': 'Bubble Timeout',
    'settings.bubbleAutoClose.desc': 'Default 5s, paused on hover (0 keeps open until clicked).',
    'settings.hoverExpand.label': 'Hover Expand Speed',
    'settings.hoverExpand.desc': 'Delay before expanding details on hover.',
    'settings.autoHide.label': 'Auto-Hide Speed',
    'settings.autoHide.desc': 'Delay before collapsing after pointer leaves.',
    'settings.soundVolume.label': 'Interaction Sound',
    'settings.soundVolume.desc': 'Adjust interaction sound volume. Slide all the way left to turn off all sounds.',
    'settings.speed.fast': 'Fast',
    'settings.speed.normal': 'Normal',
    'settings.speed.slow': 'Slow',
    'settings.resetSparkles.label': 'Reset Sparkles',
    'settings.resetSparkles.desc': 'Show sparkle animation on quota reset.',
    'settings.burnForecast.label': 'Enable Burn Forecast',
    'settings.burnForecast.desc': 'Show a depletion forecast bubble after several turns based on your recent burn rate.',

    'settings.group.petAndMarker': 'Pet & Marker',
    'settings.petSize.label': 'Pet Size',
    'settings.petSize.desc': 'Default 32px. Slide all the way left to hide.',
    'settings.petSprite.label': 'Custom Pet Sprite',
    'settings.petSprite.desc': 'Local path or URL for sprite sheet; blank uses default.',
    'settings.petSprite.placeholder': 'Blank for built-in pixel kitty (path or URL)',
    'settings.petStretchMarks.label': 'Stretch Body Region',
    'settings.petStretchMarks.desc': 'Drag the two lines on the preview to mark the body band stretched when pulling the pet upward (head & feet stay intact).',
    'settings.petStretchMarks.headLine': 'Head Bottom',
    'settings.petStretchMarks.footLine': 'Foot Top',
    'settings.petStretchMarks.reset': 'Reset',
    'settings.petStretchMarks.testPull': 'Test Stretch',
    'settings.petStretchMarks.loading': 'Loading preview…',
    'settings.petStretchMarks.loadError': 'Failed to load preview. Check the path or URL.',
    'settings.markerSize.label': 'Marker Size',
    'settings.markerSize.desc': 'Default 12px. Slide all the way left to hide.',
    'settings.markerImage.label': 'Custom Pace Marker',
    'settings.markerImage.desc': 'Local path or URL for marker image; blank uses default paw.',
    'settings.markerImage.placeholder': 'Blank for built-in pixel paw (path or URL)',
    'settings.common.off': 'Off',
    'settings.common.resetDefault': 'Reset to default',

    'settings.group.algorithm': 'Pacing',
    'settings.fiveHourMode.label': '5h Bar Mode',
    'settings.fiveHourMode.desc': 'Smart scales 5h pace by remaining weekly quota; Independent paces by 5h capacity alone.',
    'settings.fiveHourMode.smart': 'Smart',
    'settings.fiveHourMode.independent': 'Independent',
    'settings.calibration.label': 'Dynamic Calibration',
    'settings.calibration.desc': 'Learns the 5h-to-weekly ratio per pool (needs ≥0.5% weekly delta).',
    'settings.calibration.samples': 'Samples: {samples}, {sumWk}%',
    'settings.calibration.ratio': '1% weekly = {k}% 5h',
    'settings.calibration.collecting': 'Collecting samples… are you slacking, nya?',
    'settings.calibration.reset': 'Reset',

    'settings.group.sleep': 'Sleep',
    'settings.sleepTime.label': 'Daily Sleep',
    'settings.sleepTime.desc': 'Excludes sleep hours from pacing (overnight supported). Disabling also turns off overtime.',
    'settings.overtimeMode.label': 'Overtime Deduction',
    'settings.overtimeMode.desc': 'From Start keeps sleep before overtime; Full Night deducts the entire sleep block.',
    'settings.overtimeMode.fromActivation': 'From Start',
    'settings.overtimeMode.fullNight': 'Full Night',
    'settings.endOvertime.label': 'End Overtime',
    'settings.endOvertime.desc': 'End overtime manually and refund remaining sleep time.',
    'settings.endOvertime.btn': 'Clock Out!',

    'settings.group.peakHours': 'Peak Hours',
    'settings.peakHours.label': 'Peak Hours',
    'settings.peakHours.desc': 'Allocate extra quota share to your peak work windows.',
    'settings.peakHours.addAria': 'Add peak hour slot',
    'settings.peakHours.deleteAria': 'Delete peak hour slot',
    'settings.peakHours.quotaShare.label': 'Quota Share',
    'settings.peakHours.quotaShare.desc': 'Total quota share allocated to peak hours.',

    'settings.group.updater': 'Updates',
    'settings.autoUpdate.label': 'Auto Check Updates',
    'settings.autoUpdate.desc': 'Check silently on startup. Current: {ver}.',
    'settings.repo.label': 'GitHub Repository',
    'settings.repo.desc': 'Source repo for GitHub Release updates.',
    'settings.repo.placeholder': 'e.g. L1keyneko/agy-paw-pace',
    'settings.shortcut.label': 'CDP Shortcut Guard',
    'settings.shortcut.desc': 'Ensure shortcuts launch with CDP flag so the plugin can attach.',
    'settings.shortcut.btn': 'Fix Shortcuts',
    'settings.shortcut.hint': 'Scanned {scanned}, OK {ok}, patched {patched}',

    'settings.group.danger': 'Danger Zone',
    'settings.delete.label': 'Uninstall Plugin',
    'settings.delete.desc': 'Remove plugin and settings. Feedback on GitHub Issues is always welcome, nya!',
    'settings.delete.btn': 'Uninstall',
    'settings.delete.modalTitle': 'Uninstall Plugin',
    'settings.delete.modalBody': 'Remove Paw Pace? This will delete the plugin folder and all custom settings.',
    'settings.delete.cancel': 'Cancel',
    'settings.delete.confirm': 'Uninstall',

    // Standalone settings page
    'settingsPage.loadFailed': 'Failed to load settings module. Retry or restart Paw Pace Sidecar.',
    'settingsPage.saveFailed': 'Failed to save settings. Please try again.',
    'settingsPage.disconnected': 'Disconnected from Paw Pace daemon, reconnecting…',
    'settingsPage.fetchFailed': 'Failed to fetch state, retrying…',

    // Daemon & updater messages
    'daemon.update.silentApplied': 'Silently updated to {ver}; takes effect on next launch.',
    'daemon.update.hotReloaded': 'Hot-reloaded frontend script ({ver})',
    'daemon.update.restarting': 'Updated to {ver}, restarting Sidecar...',
    'updater.err.invalidRepo': 'Invalid or missing GitHub repository (owner/repo)',
    'updater.err.httpStatus': 'GitHub API returned HTTP {status}',
    'updater.err.dirtyWorktree': 'Uncommitted changes detected; blocked git pull to protect local edits',
    'updater.err.checkFailed': 'Update check failed',
    'updater.err.noZipAsset': 'Latest Release has no .zip asset',
    'updater.err.untrustedDownloadHost': 'Release download host is not in the GitHub HTTPS allowlist',
    'updater.err.missingShaFile': 'Missing trusted SHA-256 checksum file; installation rejected',
    'updater.err.shaDownloadFailed': 'Failed to download SHA-256 checksum file',
    'updater.err.invalidShaValue': 'Could not parse a valid 64-char SHA-256 checksum',
    'updater.err.zipDownloadFailed': 'Failed to download Release archive',
    'updater.err.shaMismatch': 'SHA-256 checksum mismatch; archive may be corrupted or tampered',
    'shortcut.bareLaunchNotice': 'Antigravity launched without --remote-debugging-port=0. Fix shortcuts in Settings and restart to restore the overlay.',
  }),
});

export function normalizeLocale(raw) {
  if (typeof raw !== 'string') return DEFAULT_LOCALE;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LOCALE;
  const lower = trimmed.toLowerCase();
  if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh_cn' || lower.startsWith('zh-hans')) {
    return 'zh-CN';
  }
  if (lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_')) {
    return 'en';
  }
  if (SUPPORTED_LOCALES.includes(trimmed)) {
    return trimmed;
  }
  return DEFAULT_LOCALE;
}

export function interpolateMessage(template, vars) {
  const raw = String(template ?? '');
  if (!vars || typeof vars !== 'object') return raw;
  return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    return match;
  });
}

export function t(key, vars = null, locale = DEFAULT_LOCALE) {
  const loc = normalizeLocale(locale);
  const dict = MESSAGES[loc] || MESSAGES[DEFAULT_LOCALE];
  const fallbackDict = MESSAGES[DEFAULT_LOCALE];
  const template =
    dict && Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : fallbackDict && Object.prototype.hasOwnProperty.call(fallbackDict, key)
        ? fallbackDict[key]
        : String(key || '');
  return interpolateMessage(template, vars);
}

export function getPeakDayLabels(locale = DEFAULT_LOCALE) {
  const loc = normalizeLocale(locale);
  return PEAK_DAY_LABELS_BY_LOCALE[loc] || PEAK_DAY_LABELS_BY_LOCALE.en;
}

export function getBubbleLines(locale = DEFAULT_LOCALE, userOverrides = null) {
  const loc = normalizeLocale(locale);
  const base = BUBBLE_LINES_BY_LOCALE[loc] || BUBBLE_LINES_BY_LOCALE[DEFAULT_LOCALE];
  const fallback = BUBBLE_LINES_BY_LOCALE[DEFAULT_LOCALE];
  const merged = {};
  const keys = new Set([
    ...Object.keys(fallback),
    ...Object.keys(base),
    ...(userOverrides && typeof userOverrides === 'object' ? Object.keys(userOverrides) : []),
  ]);
  for (const k of keys) {
    if (userOverrides && Array.isArray(userOverrides[k]) && userOverrides[k].length > 0) {
      merged[k] = userOverrides[k];
    } else if (Array.isArray(base[k]) && base[k].length > 0) {
      merged[k] = base[k];
    } else if (Array.isArray(fallback[k]) && fallback[k].length > 0) {
      merged[k] = fallback[k];
    }
  }
  return merged;
}

export function createTranslator(locale = DEFAULT_LOCALE) {
  const loc = normalizeLocale(locale);
  return {
    locale: loc,
    t: (key, vars = null) => t(key, vars, loc),
    getPeakDayLabels: () => getPeakDayLabels(loc),
    getBubbleLines: (userOverrides = null) => getBubbleLines(loc, userOverrides),
  };
}
