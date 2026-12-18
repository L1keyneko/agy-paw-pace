(function (root) {
  'use strict';

  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const PET_STATES = Object.freeze([
    'idle',
    'running',
    'slacking',
    'transition',
    'strike',
    'overtime',
    'checkin_drag',
  ]);

  const GRID_SIZE = 32;
  const BUILTIN_STRETCH_BAND = Object.freeze({
    top: 17 / GRID_SIZE,
    bottom: 28 / GRID_SIZE,
  });
  const DEFAULT_CUSTOM_STRETCH_BAND = Object.freeze({
    top: 0.45,
    bottom: 0.88,
  });

  function normalizeStretchBand(band, fallback) {
    const base = fallback || DEFAULT_CUSTOM_STRETCH_BAND;
    const rawTop = band && Number.isFinite(Number(band.top)) ? Number(band.top) : base.top;
    const rawBottom = band && Number.isFinite(Number(band.bottom)) ? Number(band.bottom) : base.bottom;
    let top = Math.max(0.05, Math.min(0.9, rawTop));
    let bottom = Math.max(0.12, Math.min(0.98, rawBottom));
    if (bottom - top < 0.08) {
      bottom = Math.min(0.98, top + 0.08);
      if (bottom - top < 0.08) {
        top = Math.max(0.05, bottom - 0.08);
      }
    }
    return { top, bottom };
  }

  function computeStretchHeightPx(sizePx, stretchScale) {
    const safeSize = Math.max(16, Math.min(96, Number(sizePx) || 32));
    const scale = Number.isFinite(Number(stretchScale)) ? Math.max(1, Math.min(3, Number(stretchScale))) : 1;
    if (scale <= 1.001) return safeSize;
    return Math.max(safeSize, Math.round(safeSize * scale));
  }

  // Gemini 极其猫（日系二次元萌系比例 · 紫发微卷猫娘 · 紫金异瞳 · JK水手服）32x32 柔彩透明感色板
  const PALETTE = Object.freeze({
    // 极弱柔彩轮廓（避免粗黑铁丝框，营造二次元通透水彩氛围）
    O: '#322757', // 睫毛 / 鞋底 / 极暗锚点
    o: '#5C5294', // 局部背光柔紫描边（左侧暗发缘 / 领裙暗线）
    u: '#8A83CC', // 亮部空气感微过渡缘

    // 蓝紫微卷波浪长发 + 大面积通透月光高光 + 发梢梦幻粉紫渐变
    L: '#EFF3FF', // 顶发通透月光亮高光（对标参考图柔亮蓬松感）
    H: '#C7D3FF', // 亮薰衣草蓝紫
    B: '#95A0F8', // 核心主蓝紫（Gemini 极其猫标志发色）
    M: '#7379DF', // 中段卷发阴影蓝紫
    D: '#5455B0', // 深发缝 / 下颌收脸暗影
    P: '#F0AEF9', // 发梢梦幻亮粉紫渐变
    p: '#CA7EE6', // 发梢中粉紫渐变

    // 猫耳内部
    e: '#F9BACB', // 内耳樱花粉
    E: '#FFF7FB', // 内耳雪白小绒毛

    // 皮肤与软萌腮红（暖粉白瓷肌）
    S: '#FFF0E8', // 透亮暖白蜜桃肤色
    s: '#F3C8BF', // 刘海柔影 / 脖颈 / 下颌柔影
    R: '#F99CB6', // 紧贴眼下的嫩粉腮红 / 柔粉下巴影
    r: '#E46D92', // 开心/惊慌小嘴

    // 竖长发光紫金异瞳（3px高透明感二次元大眼）
    W: '#FFFFFF', // 纯白眼白 / 星芒高光
    w: '#F3F4FF', // 清澈柔白眼白下段 / 水手服白衣
    V: '#7B25A8', // 左眼上段深魅紫
    v: '#DC4DF0', // 左眼中段亮洋红紫
    q: '#F7BEFC', // 左眼下段粉紫透明反光
    A: '#B85D0E', // 右眼上段深琥珀金
    a: '#F5A613', // 右眼中段亮金橙
    g: '#FDE456', // 右眼下段柠檬金透明反光

    // Gemini 四角星发卡与氛围星光
    G: '#F5C973', // 发卡暖金镶边
    K: '#7CEEFF', // 发卡冰蓝水晶 / 汗滴亮蓝
    k: '#38BDF8', // 汗滴 / 星尘天蓝
    X: '#A78BFA', // 发卡星心亮紫晶

    // JK 水手服（对标参考图柔白紫影上衣 + 深靛紫大领结与竖向立体百褶裙）
    c: '#DBD8F5', // 白水手服柔和淡紫阴影 / 短袜影
    C: '#3B3678', // 水手领 / 袖口杠 / 蝴蝶结暗部 / 小皮鞋
    T: '#5851A8', // 水手领亮面 / 领结中色 / 百褶裙中褶
    t: '#7E76D1', // 领结高光 / 百褶裙亮褶
    U: '#2B265C', // 百褶裙深暗褶 / 鞋底暗部

    // 7态专属道具与情绪色（保留 overtime 断言色 #E11D48 与 #78350F）
    N: '#E11D48', // 加班红头带主色
    n: '#FB7185', // 加班红头带亮面
    Y: '#FACC15', // 闪耀明黄星 / 加班头带徽章
    F: '#78350F', // 深烘焙咖啡 / 木牌柄
    f: '#C48852', // 暖茶汤 / 浅木色
    Z: '#CBD5E1', // 蒸汽 / 烟尘柔白灰
  });

  // 32x32 二次元萌系比例基础立绘（严格居中对称轴 x=15|16：高颅顶大蓬松长发 + 8px窄小瓜子脸 + 3x3竖长紫金异瞳 + 1:1纤瘦JK水手服）
  const BASE_GRID = [
    '...............HHH..............', // 00 弯弯小呆毛顶弧
    '..............HB.H..............', // 01 呆毛灵动小勾
    '.........BB....BB....BB.........', // 02 双猫耳尖(9..10 / 21..22) + 呆毛根
    '........BBeB.HLLLLH.BeBB........', // 03 猫耳樱花粉内耳 + 高颅顶起势
    '........BeEHHLLLLLLHHEeB........', // 04 猫耳白绒毛 + 大面积通透月光高光
    '.......BBEHLLHHHHHHLLHEBB.......', // 05 蓬松饱满高颅顶(宽18px)
    '.......BBHHLLBBBBBBLLHHBB.......', // 06 柔亮蓝紫头顶发丝
    '......MBBHHBBBBBBBBBBHGKBM......', // 07 蓬松鬓发 + 星发卡上尖
    '......MBBHBBHBBLLBBHBGKWXBM.....', // 08 空气刘海层次 + 四角星发卡核心
    '.....oMBBMBBBsBHBsBBsBGXGMM.....', // 09 柔顺长刘海垂落 + 星发卡下身
    '.....oMBBMBBsRHBHBRsBMBKDMo.....', // 10 压低刘海(中间垂坠一缕) + 冰蓝星坠
    '.....oMBBMBBOOOHSOOOBBMBMo......', // 11 上睫毛(左12..14/右17..19) + 眉间刘海尖(15)
    '.....oMBMBMDWVvSSaAWDMBMMo......', // 12 竖长紫金异瞳上层(外眼白W + 宝石瞳光)
    '.....oMBMBMDwvvSSaawDMBMMo......', // 13 竖长紫金异瞳中层(发光洋红紫 / 琥珀金)
    '.....oMBBMMDwqvSSagwDMMBMo......', // 14 竖长紫金异瞳下层(透明粉紫/柠檬金反光)
    '.....oMBBMMDRSSSSSSRDMMBBo......', // 15 紧贴眼下嫩粉腮红(12,19) + 窄小精致脸颊
    '.....oMpBMMBDssRRssDBMMpBo......', // 16 收尖瓜子小下巴(柔粉影RR) + 侧发包裹
    '.....oMpBMoCTTCsSCTToMBpMo......', // 17 纤细脖颈 + 深靛紫宽水手领
    '.....oPpBMoCwCTttTCwoMBpPo......', // 18 水手领白线 + 胸前大蝴蝶结结扣
    '.....oPPpMcwwcTCCTcwwcMpPPu.....', // 19 柔白水手服 + 立体蝴蝶结 + 细垂袖 + 粉紫卷发
    '......uPPpcwwcTCTTcwwcpPPu......', // 20 纤瘦白衣腰身 + 领结垂带 + 微卷发尾
    '.......uPuCTcwcTTcwcTCuPu.......', // 21 袖口深靛紫杠 + 白衣柔影 + 粉紫发尖
    '..........sSUCCTtCCUSs....uHu...', // 22 粉嫩小小手 + 高腰裙头 + 猫尾尖
    '..........sSUTtCTtTUSs...uBPu...', // 23 小手指尖 + 百褶裙上段 + 猫尾上段
    '...........oUTtCUTtCUo..uBBMu...', // 24 百褶裙中上(明暗竖褶) + 猫尾弯弧
    '..........oUTtCUTtCTtUo.uMBMo...', // 25 百褶裙中下 + 猫尾贴近裙摆
    '..........oUCTUCTtCTtUoUDMMo....', // 26 百褶裙下摆 + 猫尾无缝连体长出
    '..........oUC.UCT.CTU.oUDDo.....', // 27 百褶裙真实凹凸锯齿褶皱底边
    '............sS....Ss............', // 28 纤细娇俏小腿(2px宽)
    '............cw....wc............', // 29 白色JK短袜
    '...........oCT....TCo...........', // 30 深靛紫小皮鞋鞋面
    '...........OUU....UUO...........', // 31 小皮鞋鞋底踩实
  ];

  function buildGridFromBase(mutator) {
    const rows = BASE_GRID.map((r) => r.split(''));
    if (typeof mutator === 'function') {
      mutator(rows);
    }
    return rows;
  }

  function setPx(rows, x, y, ch) {
    if (y >= 0 && y < GRID_SIZE && x >= 0 && x < GRID_SIZE) {
      rows[y][x] = ch;
    }
  }

  function fillRectPx(rows, x0, y0, w, h, ch) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        setPx(rows, x, y, ch);
      }
    }
  }

  function clearEyeArea(rows) {
    // 精确清理二次元窄脸双眼区域 (左眼 x=12..14, 右眼 x=17..19, y=11..14)，保留眉间刘海尖(15,11)与鼻梁(15..16)
    fillRectPx(rows, 12, 11, 3, 4, 'S');
    fillRectPx(rows, 17, 11, 3, 4, 'S');
  }

  function drawBlinkEyes(rows) {
    clearEyeArea(rows);
    // 温柔弧形闭眼
    setPx(rows, 12, 13, 'O');
    setPx(rows, 13, 14, 'O');
    setPx(rows, 14, 13, 'O');

    setPx(rows, 17, 13, 'O');
    setPx(rows, 18, 14, 'O');
    setPx(rows, 19, 13, 'O');
  }

  function drawHappyCurveEyes(rows) {
    clearEyeArea(rows);
    // 摸鱼开心月牙笑眼 ^ ^
    setPx(rows, 12, 13, 'O');
    setPx(rows, 13, 12, 'O');
    setPx(rows, 14, 13, 'O');

    setPx(rows, 17, 13, 'O');
    setPx(rows, 18, 12, 'O');
    setPx(rows, 19, 13, 'O');

    // 加重粉嫩腮红 + 甜美小微笑
    setPx(rows, 12, 15, 'R');
    setPx(rows, 13, 15, 'R');
    setPx(rows, 18, 15, 'R');
    setPx(rows, 19, 15, 'R');
    setPx(rows, 15, 16, 'r');
    setPx(rows, 16, 16, 'r');
  }

  function drawSleepyEyes(rows) {
    clearEyeArea(rows);
    // 睡眠罢工困倦半睁眼（微垂上眼皮 + 一线异瞳微光）
    setPx(rows, 12, 12, 'O'); setPx(rows, 13, 12, 'O'); setPx(rows, 14, 12, 'O');
    setPx(rows, 12, 13, 'w'); setPx(rows, 13, 13, 'V'); setPx(rows, 14, 13, 'v');

    setPx(rows, 17, 12, 'O'); setPx(rows, 18, 12, 'O'); setPx(rows, 19, 12, 'O');
    setPx(rows, 17, 13, 'a'); setPx(rows, 18, 13, 'A'); setPx(rows, 19, 13, 'w');

    // 委屈小嘴
    setPx(rows, 15, 16, 's');
    setPx(rows, 16, 16, 'r');
  }

  function drawWinkRightEye(rows) {
    // 左眼保持水灵紫瞳，右眼俏皮 Wink 眨眼 <
    fillRectPx(rows, 17, 11, 3, 4, 'S');
    setPx(rows, 18, 12, 'O');
    setPx(rows, 19, 12, 'O');
    setPx(rows, 17, 13, 'O');
    setPx(rows, 18, 14, 'O');
    setPx(rows, 19, 14, 'O');
    // 开心小嘴
    setPx(rows, 15, 16, 'r');
    setPx(rows, 16, 16, 'r');
  }

  function drawSquintXDEyes(rows) {
    clearEyeArea(rows);
    // 拖拽挣扎 > < 挤眼
    setPx(rows, 12, 12, 'O');
    setPx(rows, 13, 12, 'O');
    setPx(rows, 14, 13, 'O');
    setPx(rows, 12, 14, 'O');
    setPx(rows, 13, 14, 'O');

    setPx(rows, 18, 12, 'O');
    setPx(rows, 19, 12, 'O');
    setPx(rows, 17, 13, 'O');
    setPx(rows, 18, 14, 'O');
    setPx(rows, 19, 14, 'O');

    // 双倍惊慌腮红 + 小惊呼圆嘴 o
    setPx(rows, 12, 15, 'R');
    setPx(rows, 13, 15, 'R');
    setPx(rows, 18, 15, 'R');
    setPx(rows, 19, 15, 'R');
    setPx(rows, 15, 15, 'r');
    setPx(rows, 16, 15, 'r');
    setPx(rows, 15, 16, 'r');
    setPx(rows, 16, 16, 'r');
  }

  function applyBreathSquash(rows) {
    // 像素细腻呼吸：双脚与百褶裙稳踩地面，头部与头发(y=0..16)轻柔下沉 1px
    for (let y = 16; y >= 1; y--) {
      rows[y] = rows[y - 1].slice();
    }
    rows[0] = new Array(GRID_SIZE).fill('.');
  }

  function swayAhoge(rows, dx) {
    if (dx === 0) return;
    fillRectPx(rows, 12, 0, 8, 2, '.');
    setPx(rows, 15 + dx, 0, 'H');
    setPx(rows, 16 + dx, 0, 'H');
    setPx(rows, 17 + dx, 0, 'H');
    setPx(rows, 14 + dx, 1, 'H');
    setPx(rows, 15 + dx, 1, 'B');
    setPx(rows, 17 + dx, 1, 'H');
  }

  function animateTail(rows, variant) {
    // 清理原猫尾区域 (x=23..31, y=21..27)，保留裙边 x=22
    for (let y = 21; y <= 27; y++) {
      const startX = y >= 26 ? 23 : 24;
      for (let x = startX; x < GRID_SIZE; x++) {
        if (y === 21 && x <= 24) continue;
        rows[y][x] = '.';
      }
    }

    if (variant === 0) {
      // 标准连体优雅上翘猫尾
      setPx(rows, 26, 22, 'u'); setPx(rows, 27, 22, 'H'); setPx(rows, 28, 22, 'u');
      setPx(rows, 25, 23, 'u'); setPx(rows, 26, 23, 'B'); setPx(rows, 27, 23, 'P'); setPx(rows, 28, 23, 'u');
      setPx(rows, 24, 24, 'u'); setPx(rows, 25, 24, 'B'); setPx(rows, 26, 24, 'B'); setPx(rows, 27, 24, 'M'); setPx(rows, 28, 24, 'u');
      setPx(rows, 24, 25, 'u'); setPx(rows, 25, 25, 'M'); setPx(rows, 26, 25, 'B'); setPx(rows, 27, 25, 'M'); setPx(rows, 28, 25, 'o');
      setPx(rows, 23, 26, 'U'); setPx(rows, 24, 26, 'D'); setPx(rows, 25, 26, 'M'); setPx(rows, 26, 26, 'M'); setPx(rows, 27, 26, 'o');
      setPx(rows, 23, 27, 'U'); setPx(rows, 24, 27, 'D'); setPx(rows, 25, 27, 'D'); setPx(rows, 26, 27, 'o');
    } else if (variant === 1) {
      // 欢快上扬猫尾（高翘 1px）
      setPx(rows, 26, 21, 'u'); setPx(rows, 27, 21, 'H'); setPx(rows, 28, 21, 'u');
      setPx(rows, 25, 22, 'u'); setPx(rows, 26, 22, 'B'); setPx(rows, 27, 22, 'P'); setPx(rows, 28, 22, 'u');
      setPx(rows, 25, 23, 'u'); setPx(rows, 26, 23, 'B'); setPx(rows, 27, 23, 'B'); setPx(rows, 28, 23, 'u');
      setPx(rows, 24, 24, 'o'); setPx(rows, 25, 24, 'M'); setPx(rows, 26, 24, 'B'); setPx(rows, 27, 24, 'o');
      setPx(rows, 23, 25, 'o'); setPx(rows, 24, 25, 'D'); setPx(rows, 25, 25, 'M'); setPx(rows, 26, 25, 'o');
      setPx(rows, 23, 26, 'U'); setPx(rows, 24, 26, 'D'); setPx(rows, 25, 26, 'M'); setPx(rows, 26, 26, 'o');
      setPx(rows, 23, 27, 'U'); setPx(rows, 24, 27, 'D'); setPx(rows, 25, 27, 'o');
    } else {
      // 舒展后摆猫尾（奔跑/慵懒平展）
      setPx(rows, 28, 24, 'u'); setPx(rows, 29, 24, 'H'); setPx(rows, 30, 24, 'u');
      setPx(rows, 25, 25, 'u'); setPx(rows, 26, 25, 'B'); setPx(rows, 27, 25, 'B'); setPx(rows, 28, 25, 'P'); setPx(rows, 29, 25, 'P'); setPx(rows, 30, 25, 'u');
      setPx(rows, 23, 26, 'U'); setPx(rows, 24, 26, 'D'); setPx(rows, 25, 26, 'M'); setPx(rows, 26, 26, 'B'); setPx(rows, 27, 26, 'M'); setPx(rows, 28, 26, 'M'); setPx(rows, 29, 26, 'o');
      setPx(rows, 23, 27, 'U'); setPx(rows, 24, 27, 'D'); setPx(rows, 25, 27, 'D'); setPx(rows, 26, 27, 'o');
    }
  }

  function animateHairTips(rows, swayDir) {
    // 两侧微卷粉紫长发发梢随风轻晃
    if (swayDir === 0) return;
    fillRectPx(rows, 4, 19, 6, 3, '.');
    fillRectPx(rows, 22, 19, 6, 3, '.');
    const s = swayDir > 0 ? 1 : -1;
    // 左卷发下段
    setPx(rows, 5 + s, 19, 'o'); setPx(rows, 6 + s, 19, 'P'); setPx(rows, 7 + s, 19, 'P'); setPx(rows, 8 + s, 19, 'p'); setPx(rows, 9 + s, 19, 'M');
    setPx(rows, 6 + s, 20, 'u'); setPx(rows, 7 + s, 20, 'P'); setPx(rows, 8 + s, 20, 'P'); setPx(rows, 9 + s, 20, 'p');
    setPx(rows, 7 + s, 21, 'u'); setPx(rows, 8 + s, 21, 'P'); setPx(rows, 9 + s, 21, 'u');
    // 右卷发下段
    setPx(rows, 22 + s, 19, 'M'); setPx(rows, 23 + s, 19, 'p'); setPx(rows, 24 + s, 19, 'P'); setPx(rows, 25 + s, 19, 'P'); setPx(rows, 26 + s, 19, 'u');
    setPx(rows, 22 + s, 20, 'p'); setPx(rows, 23 + s, 20, 'P'); setPx(rows, 24 + s, 20, 'P'); setPx(rows, 25 + s, 20, 'u');
    setPx(rows, 22 + s, 21, 'u'); setPx(rows, 23 + s, 21, 'P'); setPx(rows, 24 + s, 21, 'u');
  }

  function drawSlimLegAt(rows, baseX, baseY, isLeft) {
    // 绘制纤细二次元小腿(2px宽) + 白短袜 + 深靛紫小皮鞋
    setPx(rows, baseX, baseY, isLeft ? 's' : 'S');
    setPx(rows, baseX + 1, baseY, isLeft ? 'S' : 's');

    setPx(rows, baseX, baseY + 1, isLeft ? 'c' : 'w');
    setPx(rows, baseX + 1, baseY + 1, isLeft ? 'w' : 'c');

    const toeX = isLeft ? baseX - 1 : baseX;
    setPx(rows, toeX, baseY + 2, isLeft ? 'o' : 'T');
    setPx(rows, toeX + 1, baseY + 2, 'C');
    setPx(rows, toeX + 2, baseY + 2, isLeft ? 'T' : 'o');

    setPx(rows, toeX, baseY + 3, 'O');
    setPx(rows, toeX + 1, baseY + 3, 'U');
    setPx(rows, toeX + 2, baseY + 3, 'O');
  }

  function shiftLegs(rows, leftDx, rightDx, leftDy = 0, rightDy = 0) {
    fillRectPx(rows, 8, 28, 16, 4, '.');
    drawSlimLegAt(rows, 12 + leftDx, 28 + leftDy, true);
    drawSlimLegAt(rows, 18 + rightDx, 28 + rightDy, false);
  }

  function raiseHandsStruggle(rows, phase) {
    // 拖拽挣扎时双手举到肩旁挥动
    fillRectPx(rows, 10, 22, 2, 2, '.');
    fillRectPx(rows, 20, 22, 2, 2, '.');
    const dy = phase % 2 === 0 ? 0 : -1;
    // 左小手抬起
    setPx(rows, 8, 19 + dy, 'S'); setPx(rows, 9, 19 + dy, 'S');
    setPx(rows, 8, 20 + dy, 'C'); setPx(rows, 9, 20 + dy, 'w');
    // 右小手抬起
    setPx(rows, 22, 19 - dy, 'S'); setPx(rows, 23, 19 - dy, 'S');
    setPx(rows, 22, 20 - dy, 'w'); setPx(rows, 23, 20 - dy, 'C');
  }

  function drawOvertimeHeadband(rows, f) {
    // 额头热血加班红头带（#E11D48）+ 正中明黄必胜徽章（#FACC15）
    for (let x = 9; x <= 22; x++) {
      setPx(rows, x, 8, x === 15 || x === 16 ? 'Y' : (x % 3 === 0 ? 'n' : 'N'));
      setPx(rows, x, 9, x === 15 || x === 16 ? 'Y' : 'N');
    }
    setPx(rows, 8, 8, 'O');
    setPx(rows, 23, 8, 'O');
    // 右侧脑后飞扬的红头带双飘带
    const wave = f % 2 === 0 ? 0 : 1;
    setPx(rows, 24, 8 + wave, 'N'); setPx(rows, 25, 8 + wave, 'n'); setPx(rows, 26, 7 + wave, 'N'); setPx(rows, 27, 7 + wave, 'N');
    setPx(rows, 24, 9 + wave, 'N'); setPx(rows, 25, 10 + wave, 'N'); setPx(rows, 26, 10 + wave, 'n');
  }

  function drawSparkle(extras, cx, cy, coreColor, armColor) {
    extras.push({ x: cx, y: cy, c: coreColor });
    extras.push({ x: cx - 1, y: cy, c: armColor });
    extras.push({ x: cx + 1, y: cy, c: armColor });
    extras.push({ x: cx, y: cy - 1, c: armColor });
    extras.push({ x: cx, y: cy + 1, c: armColor });
  }

  function getProceduralOverlayPixels(state, frameIndex, unactivated) {
    const extras = [];
    const f = frameIndex % 4;

    if (state === 'idle') {
      if (unactivated) {
        const dy = f % 2;
        extras.push({ x: 26, y: 2 + dy, c: PALETTE.K });
        extras.push({ x: 27, y: 2 + dy, c: PALETTE.K });
        extras.push({ x: 28, y: 3 + dy, c: PALETTE.K });
        extras.push({ x: 27, y: 4 + dy, c: PALETTE.W });
        extras.push({ x: 27, y: 6 + dy, c: PALETTE.K });
      } else {
        // 柔和二次元星光粒子闪烁
        if (f === 1) {
          drawSparkle(extras, 3, 6, PALETTE.W, PALETTE.K);
          extras.push({ x: 28, y: 4, c: PALETTE.Y });
        } else if (f === 2) {
          extras.push({ x: 3, y: 6, c: PALETTE.K });
          drawSparkle(extras, 28, 5, PALETTE.W, PALETTE.P);
        } else if (f === 3) {
          extras.push({ x: 3, y: 7, c: PALETTE.Y });
          extras.push({ x: 28, y: 5, c: PALETTE.P });
        }
      }
    } else if (state === 'running') {
      // 左侧额边晶莹小汗滴
      const sy = 8 + (f % 2);
      extras.push({ x: 3, y: sy, c: PALETTE.k });
      extras.push({ x: 2, y: sy + 1, c: PALETTE.K });
      extras.push({ x: 3, y: sy + 1, c: PALETTE.W });
      extras.push({ x: 3, y: sy + 2, c: PALETTE.k });
      // 脚后跟轻快奔跑小烟尘
      if (f % 2 === 0) {
        extras.push({ x: 22, y: 30, c: PALETTE.Z });
        extras.push({ x: 23, y: 29, c: PALETTE.w });
        extras.push({ x: 24, y: 30, c: PALETTE.Z });
        extras.push({ x: 26, y: 29, c: PALETTE.Z });
      } else {
        extras.push({ x: 23, y: 30, c: PALETTE.Z });
        extras.push({ x: 25, y: 29, c: PALETTE.w });
        extras.push({ x: 27, y: 29, c: PALETTE.Z });
      }
    } else if (state === 'slacking') {
      // 左侧捧着精致小白瓷热茶杯 + 袅袅白气
      const cupX = 3;
      const cupY = 20;
      for (let x = cupX; x <= cupX + 4; x++) {
        extras.push({ x, y: cupY, c: x === cupX || x === cupX + 4 ? PALETTE.o : PALETTE.f });
        extras.push({ x, y: cupY + 1, c: x === cupX || x === cupX + 4 ? PALETTE.o : (x === cupX + 2 ? PALETTE.R : PALETTE.w) });
        extras.push({ x, y: cupY + 2, c: x === cupX || x === cupX + 4 ? PALETTE.o : PALETTE.c });
        extras.push({ x, y: cupY + 3, c: PALETTE.o });
      }
      extras.push({ x: cupX - 1, y: cupY + 1, c: PALETTE.o });
      extras.push({ x: cupX - 1, y: cupY + 2, c: PALETTE.o });
      const steamShift = f % 2;
      extras.push({ x: cupX + 1 + steamShift, y: cupY - 2, c: PALETTE.Z });
      extras.push({ x: cupX + 2 - steamShift, y: cupY - 3, c: PALETTE.w });
      extras.push({ x: cupX + 3, y: cupY - 4 - steamShift, c: PALETTE.Z });
      drawSparkle(extras, 27, 4 + (f % 2), PALETTE.W, PALETTE.Y);
    } else if (state === 'transition') {
      // 跨轨梦幻三色星尘拖尾
      drawSparkle(extras, 28, 12 + (f % 2), PALETTE.W, PALETTE.K);
      drawSparkle(extras, 27, 19 - (f % 2), PALETTE.W, PALETTE.P);
      extras.push({ x: 29, y: 16 + (f % 3), c: PALETTE.Y });
      extras.push({ x: 30, y: 14 - (f % 2), c: PALETTE.K });
      extras.push({ x: 3, y: 11 + (f % 2), c: PALETTE.Y });
      extras.push({ x: 2, y: 16 - (f % 2), c: PALETTE.P });
    } else if (state === 'strike') {
      // 左侧高举精致抗议小木牌（紫红禁行标志 + 木柄）
      const px = 1;
      const py = 14;
      for (let x = px; x <= px + 6; x++) {
        for (let y = py; y <= py + 6; y++) {
          const border = x === px || x === px + 6 || y === py || y === py + 6;
          extras.push({ x, y, c: border ? PALETTE.O : PALETTE.W });
        }
      }
      extras.push({ x: px + 2, y: py + 1, c: PALETTE.V });
      extras.push({ x: px + 3, y: py + 1, c: PALETTE.V });
      extras.push({ x: px + 4, y: py + 1, c: PALETTE.V });
      extras.push({ x: px + 1, y: py + 2, c: PALETTE.V });
      extras.push({ x: px + 5, y: py + 2, c: PALETTE.V });
      extras.push({ x: px + 1, y: py + 3, c: PALETTE.V });
      extras.push({ x: px + 5, y: py + 3, c: PALETTE.V });
      extras.push({ x: px + 1, y: py + 4, c: PALETTE.V });
      extras.push({ x: px + 5, y: py + 4, c: PALETTE.V });
      extras.push({ x: px + 2, y: py + 5, c: PALETTE.V });
      extras.push({ x: px + 3, y: py + 5, c: PALETTE.V });
      extras.push({ x: px + 4, y: py + 5, c: PALETTE.V });
      extras.push({ x: px + 2, y: py + 2, c: PALETTE.N });
      extras.push({ x: px + 3, y: py + 3, c: PALETTE.N });
      extras.push({ x: px + 4, y: py + 4, c: PALETTE.N });
      for (let y = py + 7; y <= py + 10; y++) {
        extras.push({ x: px + 3, y, c: PALETTE.F });
      }
      // 右上角清晰像素 Zz 睡眠气泡
      const zy = 1 + (f % 2);
      extras.push({ x: 26, y: zy, c: PALETTE.v });
      extras.push({ x: 27, y: zy, c: PALETTE.v });
      extras.push({ x: 28, y: zy, c: PALETTE.v });
      extras.push({ x: 29, y: zy, c: PALETTE.v });
      extras.push({ x: 28, y: zy + 1, c: PALETTE.P });
      extras.push({ x: 27, y: zy + 2, c: PALETTE.P });
      extras.push({ x: 26, y: zy + 3, c: PALETTE.v });
      extras.push({ x: 27, y: zy + 3, c: PALETTE.v });
      extras.push({ x: 28, y: zy + 3, c: PALETTE.v });
      extras.push({ x: 29, y: zy + 3, c: PALETTE.v });

      extras.push({ x: 28, y: zy + 5, c: PALETTE.K });
      extras.push({ x: 29, y: zy + 5, c: PALETTE.K });
      extras.push({ x: 30, y: zy + 5, c: PALETTE.K });
      extras.push({ x: 29, y: zy + 6, c: PALETTE.W });
      extras.push({ x: 28, y: zy + 7, c: PALETTE.K });
      extras.push({ x: 29, y: zy + 7, c: PALETTE.K });
      extras.push({ x: 30, y: zy + 7, c: PALETTE.K });
    } else if (state === 'overtime') {
      // 左侧深烘焙加班热咖啡杯（保留断言色 #78350F）
      const cx = 3;
      const cy = 20;
      for (let x = cx; x <= cx + 4; x++) {
        extras.push({ x, y: cy, c: x === cx || x === cx + 4 ? PALETTE.O : PALETTE.F });
        extras.push({ x, y: cy + 1, c: x === cx || x === cx + 4 ? PALETTE.O : PALETTE.F });
        extras.push({ x, y: cy + 2, c: x === cx || x === cx + 4 ? PALETTE.O : PALETTE.w });
        extras.push({ x, y: cy + 3, c: x === cx || x === cx + 4 ? PALETTE.O : PALETTE.F });
        extras.push({ x, y: cy + 4, c: PALETTE.O });
      }
      extras.push({ x: cx - 1, y: cy + 1, c: PALETTE.O });
      extras.push({ x: cx - 1, y: cy + 2, c: PALETTE.O });
      extras.push({ x: cx + 1 + (f % 2), y: cy - 2, c: PALETTE.Z });
      extras.push({ x: cx + 3 - (f % 2), y: cy - 3, c: PALETTE.w });
      drawSparkle(extras, 28, 3 + (f % 2), PALETTE.Y, PALETTE.N);
    } else if (state === 'checkin_drag') {
      const dy = f % 2;
      extras.push({ x: 2, y: 10 + dy, c: PALETTE.k });
      extras.push({ x: 3, y: 11 + dy, c: PALETTE.K });
      extras.push({ x: 3, y: 12 + dy, c: PALETTE.W });

      extras.push({ x: 28, y: 11 - dy, c: PALETTE.k });
      extras.push({ x: 29, y: 12 - dy, c: PALETTE.K });
      extras.push({ x: 28, y: 13 - dy, c: PALETTE.W });

      drawSparkle(extras, 4, 5 + dy, PALETTE.W, PALETTE.Y);
      drawSparkle(extras, 27, 6 - dy, PALETTE.W, PALETTE.P);
    }

    return extras;
  }

  function buildFrameGrid(state, frameIndex, unactivated) {
    const f = frameIndex % 4;
    return buildGridFromBase((rows) => {
      if (state === 'idle') {
        if (unactivated || f === 3) drawBlinkEyes(rows);
        swayAhoge(rows, f === 1 ? 1 : f === 3 ? -1 : 0);
        if (f === 1 || f === 2) applyBreathSquash(rows);
        animateTail(rows, f === 1 || f === 2 ? 1 : 0);
        if (f === 2) animateHairTips(rows, 1);
      } else if (state === 'running') {
        swayAhoge(rows, f % 2 === 0 ? 1 : 0);
        animateTail(rows, f % 2 === 0 ? 2 : 0);
        animateHairTips(rows, f % 2 === 0 ? 1 : -1);
        if (f === 0 || f === 2) shiftLegs(rows, -2, 2, 0, -1);
        else shiftLegs(rows, 1, -1, -1, 0);
      } else if (state === 'slacking') {
        drawHappyCurveEyes(rows);
        swayAhoge(rows, f >= 2 ? -1 : 0);
        if (f === 1 || f === 2) applyBreathSquash(rows);
        animateTail(rows, f % 2 === 0 ? 2 : 1);
        if (f % 2 === 1) shiftLegs(rows, 0, 1, 0, 0);
      } else if (state === 'transition') {
        if (f === 1 || f === 2) drawWinkRightEye(rows);
        swayAhoge(rows, 1);
        animateTail(rows, 1);
        animateHairTips(rows, 1);
        if (f % 2 === 0) shiftLegs(rows, -2, 2, -1, -2);
        else shiftLegs(rows, 2, -1, -2, -1);
      } else if (state === 'strike') {
        drawSleepyEyes(rows);
        swayAhoge(rows, f % 2 === 0 ? -1 : 0);
        if (f === 2 || f === 3) applyBreathSquash(rows);
        animateTail(rows, 2);
      } else if (state === 'overtime') {
        drawOvertimeHeadband(rows, f);
        animateTail(rows, f % 2 === 0 ? 1 : 2);
        animateHairTips(rows, f % 2 === 0 ? 1 : -1);
        if (f % 2 === 0) shiftLegs(rows, -2, 2, 0, -1);
        else shiftLegs(rows, 1, -1, -1, 0);
      } else if (state === 'checkin_drag') {
        drawSquintXDEyes(rows);
        raiseHandsStruggle(rows, f);
        swayAhoge(rows, f % 2 === 0 ? -1 : 1);
        animateTail(rows, f % 2 === 0 ? 1 : 2);
        if (f % 2 === 0) shiftLegs(rows, -2, 1, -1, -2);
        else shiftLegs(rows, 1, 2, -2, -1);
      }
    });
  }

  function drawProceduralFrame(
    ctx,
    { state, frameIndex, sizePx, facing, unactivated, stretchScale = 1, stretchBand = null }
  ) {
    const unit = sizePx / GRID_SIZE;
    const targetHeightPx = computeStretchHeightPx(sizePx, stretchScale);
    const extraH = Math.max(0, targetHeightPx - sizePx);
    const band = normalizeStretchBand(stretchBand, BUILTIN_STRETCH_BAND);
    const bodyStart = Math.max(1, Math.min(GRID_SIZE - 2, Math.round(band.top * GRID_SIZE)));
    const bodyEnd = Math.max(bodyStart + 1, Math.min(GRID_SIZE, Math.round(band.bottom * GRID_SIZE)));
    const bodySpan = bodyEnd - bodyStart;
    const bodyDestH = bodySpan * unit + extraH;

    const mapLogicY = (ly) => {
      if (extraH <= 0) return ly * unit;
      if (ly <= bodyStart) return ly * unit;
      if (ly >= bodyEnd) return ly * unit + extraH;
      return bodyStart * unit + ((ly - bodyStart) / bodySpan) * bodyDestH;
    };

    const f = Math.abs(Math.floor(frameIndex || 0)) % 4;

    const yBobLogic =
      state === 'running' || state === 'overtime'
        ? (f % 2 === 1 ? -1 : 0)
        : state === 'transition'
          ? (f % 2 === 0 ? -1 : -2)
          : state === 'checkin_drag'
            ? (f % 2 === 0 ? -1 : 0)
            : 0;

    ctx.save();
    if (facing === 'right') {
      ctx.translate(sizePx, 0);
      ctx.scale(-1, 1);
    }

    const drawPixel = (x, y, color) => {
      const ly = y + yBobLogic;
      if (x < 0 || x >= GRID_SIZE || ly < 0 || ly >= GRID_SIZE) return;
      const px0 = Math.floor(x * unit);
      const py0 = Math.floor(mapLogicY(ly));
      const px1 = Math.max(px0 + 1, Math.floor((x + 1) * unit));
      const py1 = Math.max(py0 + 1, Math.floor(mapLogicY(ly + 1)));
      ctx.fillStyle = color;
      ctx.fillRect(px0, py0, px1 - px0, py1 - py0);
    };

    const grid = buildFrameGrid(state, f, Boolean(unactivated));
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const ch = grid[y][x];
        if (ch === '.' || !PALETTE[ch]) continue;
        drawPixel(x, y, PALETTE[ch]);
      }
    }

    const extras = getProceduralOverlayPixels(state, f, Boolean(unactivated));
    for (let i = 0; i < extras.length; i++) {
      const p = extras[i];
      drawPixel(p.x, p.y, p.c);
    }

    ctx.restore();
  }

  /**
   * 创建支持外部 7x4 精灵表热替换与自动回退程序化 GEMINI-CHAN（32x32）的渲染器。
   */
  function createSpriteRenderer({ customSpriteUrl = '' } = {}) {
    let spriteUrl = String(customSpriteUrl || '').trim();
    let loadedImage = null;
    let imageReady = false;

    function loadSprite(url) {
      spriteUrl = String(url || '').trim();
      loadedImage = null;
      imageReady = false;
      if (!spriteUrl || typeof G.Image !== 'function') return;
      try {
        const img = new G.Image();
        img.onload = () => {
          if (spriteUrl === url && img.width >= 4 && img.height >= 7) {
            loadedImage = img;
            imageReady = true;
          }
        };
        img.onerror = () => {
          if (spriteUrl === url) {
            loadedImage = null;
            imageReady = false;
          }
        };
        img.src = spriteUrl;
      } catch {
        loadedImage = null;
        imageReady = false;
      }
    }

    if (spriteUrl) {
      loadSprite(spriteUrl);
    }

    function setCustomSpriteUrl(nextUrl) {
      const normalized = String(nextUrl || '').trim();
      if (normalized !== spriteUrl) {
        loadSprite(normalized);
      }
    }

    function renderFrame(
      ctx,
      {
        state = 'idle',
        frameIndex = 0,
        sizePx = 32,
        facing = 'left',
        unactivated = false,
        stretchScale = 1,
        stretchBand = null,
      } = {}
    ) {
      if (!ctx) return;
      const safeState = PET_STATES.includes(state) ? state : 'idle';
      const safeSize = Math.max(16, Math.min(96, Number(sizePx) || 32));
      const targetHeightPx = computeStretchHeightPx(safeSize, stretchScale);
      const f = Math.abs(Math.floor(frameIndex || 0)) % 4;

      ctx.clearRect(0, 0, safeSize, targetHeightPx);
      if ('imageSmoothingEnabled' in ctx) {
        ctx.imageSmoothingEnabled = false;
      }

      if (imageReady && loadedImage && typeof ctx.drawImage === 'function') {
        const row = PET_STATES.indexOf(safeState);
        const cellW = Math.floor(loadedImage.width / 4);
        const cellH = Math.floor(loadedImage.height / 7);
        if (cellW > 0 && cellH > 0) {
          ctx.save();
          if (facing === 'right') {
            ctx.translate(safeSize, 0);
            ctx.scale(-1, 1);
          }
          const sx = f * cellW;
          const sy = row * cellH;
          if (targetHeightPx <= safeSize) {
            ctx.drawImage(loadedImage, sx, sy, cellW, cellH, 0, 0, safeSize, safeSize);
          } else {
            const band = normalizeStretchBand(stretchBand, DEFAULT_CUSTOM_STRETCH_BAND);
            const srcHeadH = Math.max(1, Math.min(cellH - 1, Math.round(cellH * band.top)));
            const srcFootStart = Math.max(srcHeadH + 1, Math.min(cellH, Math.round(cellH * band.bottom)));
            const srcBodyH = Math.max(1, srcFootStart - srcHeadH);
            const srcFootH = Math.max(0, cellH - srcFootStart);

            const dstHeadH = Math.max(1, Math.round(safeSize * (srcHeadH / cellH)));
            const dstFootH = srcFootH > 0 ? Math.max(1, Math.round(safeSize * (srcFootH / cellH))) : 0;
            const dstBodyH = Math.max(1, targetHeightPx - dstHeadH - dstFootH);

            ctx.drawImage(loadedImage, sx, sy, cellW, srcHeadH, 0, 0, safeSize, dstHeadH);
            ctx.drawImage(loadedImage, sx, sy + srcHeadH, cellW, srcBodyH, 0, dstHeadH, safeSize, dstBodyH);
            if (srcFootH > 0 && dstFootH > 0) {
              ctx.drawImage(
                loadedImage,
                sx,
                sy + srcFootStart,
                cellW,
                srcFootH,
                0,
                dstHeadH + dstBodyH,
                safeSize,
                dstFootH
              );
            }
          }
          ctx.restore();
          return;
        }
      }

      drawProceduralFrame(ctx, {
        state: safeState,
        frameIndex: f,
        sizePx: safeSize,
        facing: facing === 'right' ? 'right' : 'left',
        unactivated,
        stretchScale,
        stretchBand: BUILTIN_STRETCH_BAND,
      });
    }

    return {
      renderFrame,
      setCustomSpriteUrl,
      isUsingCustomSprite: () => imageReady,
    };
  }

  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});
  mods.petSprite = {
    PET_STATES,
    PALETTE,
    GRID_SIZE,
    BUILTIN_STRETCH_BAND,
    DEFAULT_CUSTOM_STRETCH_BAND,
    normalizeStretchBand,
    computeStretchHeightPx,
    createSpriteRenderer,
  };
})(typeof window !== 'undefined' ? window : globalThis);
