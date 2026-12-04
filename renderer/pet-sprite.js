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

  // GEMINI-CHAN 参考图色板 (docs/image/reference-pixel-pet.webp)
  const PALETTE = Object.freeze({
    O: '#231A38', // 深紫黑描边
    C: '#2E254D', // 项圈/深紫领线
    S: '#FFE1CC', // 暖浅米肤色
    s: '#EBB7A4', // 刘海/脸部阴影
    H: '#A8C0FF', // 发顶高光浅天蓝紫
    B: '#99AEFF', // 主浅天蓝紫（猫耳/顶发）
    M: '#7B7EF0', // 中段薰衣草蓝紫
    D: '#554EB3', // 暗部深蓝紫
    P: '#F472B6', // 发尾亮粉玫红
    p: '#EC6BA8', // 发尾次级粉紫
    E: '#F8FAFF', // 内耳极浅白紫
    V: '#6D28D9', // 左眼魅紫暗
    v: '#E879F9', // 左眼粉紫亮
    A: '#B45309', // 右眼琥珀棕
    a: '#FBBF24', // 右眼金橙亮
    W: '#FFFFFF', // 高光/白衣
    G: '#CBD5E1', // 白衣阴影
    K: '#38BDF8', // 星发夹天蓝 / 汗滴
    Y: '#FACC15', // 星发夹明黄
    R: '#FB7185', // 星发夹珊瑚粉 / 腮红
    Q: '#FBCFE8', // 星发夹粉白
    T: '#60A5FA', // 领结天蓝
    N: '#E11D48', // 加班红头带
    F: '#78350F', // 咖啡/茶杯
    Z: '#94A3B8', // 烟尘/蒸汽灰白
  });

  // 16x16 基础立绘网格（Q版大头、小呆毛、双尖猫耳、四色星发夹、异色瞳、粉发尾、白衣领结）
  const BASE_GRID = [
    '......OO........',
    '.....OB..OO..OO.',
    '...OOBBOOBMOOEBO',
    '..OBEEBHHHHBBEBO',
    '..OBBHHHHHHHHBBO',
    '..OMHHHsHHsHHMMO',
    '.OMMsSSSSSSSSsMO',
    '.OMsWVvSSSSWaAso',
    '.ODsVVVSSSSAAAsO',
    '.ODsRSSSSssSSRDO',
    '..POCCWTWWTWCCpO',
    '..pO.OWWWWWWO.pO',
    '.....OWGWWGWO...',
    '.....OOWWWWO....',
    '.....OO....OO...',
    '................',
  ];

  // 修正第 7 行小写 o 与右侧发夹高亮（统一保持 16 列精确对齐）
  const NORMALIZED_BASE_GRID = [
    '......OO........',
    '.....OB..OO..OO.',
    '..OOOBBOOBMOOBEO',
    '.OBEEBHHHHBBEEBO',
    '.OBBHHHHHHHHBBBO',
    '.OMHHHsHHsHHKYMO',
    '.OMMsSSSSSSSSQRO',
    '.OMsWVvSSSSWaAsO',
    '.ODsVVVSSSSAAAsO',
    '.ODsRSSSSssSSRDO',
    '..POCCWTWWTWCCpO',
    '..pO.OWWWWWWO.pO',
    '.....OWGWWGWO...',
    '.....OOWWWWO....',
    '.....OO....OO...',
    '................',
  ];

  function buildGridFromBase(mutator) {
    const rows = NORMALIZED_BASE_GRID.map((r) => r.split(''));
    if (typeof mutator === 'function') {
      mutator(rows);
    }
    return rows;
  }

  function setPx(rows, x, y, ch) {
    if (y >= 0 && y < 16 && x >= 0 && x < 16) {
      rows[y][x] = ch;
    }
  }

  function drawBlinkEyes(rows) {
    // 半眯/眨眼线
    setPx(rows, 4, 7, 'S'); setPx(rows, 5, 7, 'S'); setPx(rows, 6, 7, 'S');
    setPx(rows, 11, 7, 'S'); setPx(rows, 12, 7, 'S'); setPx(rows, 13, 7, 'S');
    setPx(rows, 4, 8, 'O'); setPx(rows, 5, 8, 'O'); setPx(rows, 6, 8, 'O');
    setPx(rows, 11, 8, 'O'); setPx(rows, 12, 8, 'O'); setPx(rows, 13, 8, 'O');
  }

  function drawSquintXDEyes(rows) {
    // > < 挤眼
    setPx(rows, 4, 7, 'O'); setPx(rows, 5, 7, 'S'); setPx(rows, 6, 7, 'S');
    setPx(rows, 4, 8, 'S'); setPx(rows, 5, 8, 'O'); setPx(rows, 6, 8, 'S');
    setPx(rows, 11, 7, 'S'); setPx(rows, 12, 7, 'S'); setPx(rows, 13, 7, 'O');
    setPx(rows, 11, 8, 'S'); setPx(rows, 12, 8, 'O'); setPx(rows, 13, 8, 'S');
    // 加重腮红
    setPx(rows, 3, 9, 'R'); setPx(rows, 4, 9, 'R');
    setPx(rows, 13, 9, 'R'); setPx(rows, 14, 9, 'R');
  }

  function shiftLegs(rows, leftDx, rightDx, leftDy = 0, rightDy = 0) {
    // 清空原双脚区域
    for (let x = 4; x <= 13; x++) {
      setPx(rows, x, 14, '.');
      setPx(rows, x, 15, '.');
    }
    setPx(rows, 5 + leftDx, 14 + leftDy, 'O');
    setPx(rows, 6 + leftDx, 14 + leftDy, 'O');
    setPx(rows, 11 + rightDx, 14 + rightDy, 'O');
    setPx(rows, 12 + rightDx, 14 + rightDy, 'O');
  }

  function getProceduralOverlayPixels(state, frameIndex, unactivated) {
    const extras = [];
    const f = frameIndex % 4;

    if (state === 'idle') {
      if (unactivated) {
        extras.push({ x: 14, y: 1 + (f % 2), c: PALETTE.K });
        extras.push({ x: 15, y: 1 + (f % 2), c: PALETTE.K });
        extras.push({ x: 14, y: 2 + (f % 2), c: PALETTE.W });
      } else if (f === 1 || f === 3) {
        extras.push({ x: 0, y: 2, c: f === 1 ? PALETTE.K : PALETTE.Y });
        extras.push({ x: 15, y: 1, c: f === 1 ? PALETTE.P : PALETTE.K });
      }
    } else if (state === 'running') {
      // 天蓝汗滴 + 脚底烟尘粒子
      extras.push({ x: 14, y: 4 + (f % 2), c: PALETTE.K });
      extras.push({ x: 14, y: 5 + (f % 2), c: PALETTE.W });
      if (f % 2 === 0) {
        extras.push({ x: 14, y: 14, c: PALETTE.Z });
        extras.push({ x: 15, y: 13, c: PALETTE.Z });
      } else {
        extras.push({ x: 15, y: 14, c: PALETTE.Z });
      }
    } else if (state === 'slacking') {
      // 小茶杯与热气 + 星点
      extras.push({ x: 13, y: 11, c: PALETTE.W });
      extras.push({ x: 14, y: 11, c: PALETTE.F });
      extras.push({ x: 13, y: 12, c: PALETTE.W });
      extras.push({ x: 14, y: 12, c: PALETTE.W });
      extras.push({ x: 14, y: f % 2 === 0 ? 9 : 8, c: PALETTE.Z });
      extras.push({ x: 1, y: 1 + (f % 2), c: PALETTE.Y });
    } else if (state === 'transition') {
      // 闪光星尘拖尾
      extras.push({ x: 14, y: 9 + (f % 2), c: PALETTE.W });
      extras.push({ x: 15, y: 7 + (f % 3), c: PALETTE.K });
      extras.push({ x: 15, y: 11 - (f % 2), c: PALETTE.P });
    } else if (state === 'strike') {
      // 左侧举起抗议牌（白底紫斜杠禁行）+ 右上 Zzz
      for (let x = 0; x <= 3; x++) {
        for (let y = 9; y <= 12; y++) {
          extras.push({ x, y, c: x === 0 || x === 3 || y === 9 || y === 12 ? PALETTE.O : PALETTE.W });
        }
      }
      extras.push({ x: 1, y: 10, c: PALETTE.V });
      extras.push({ x: 2, y: 11, c: PALETTE.V });
      extras.push({ x: 1, y: 13, c: PALETTE.F });
      extras.push({ x: 14, y: 1 + (f % 2), c: PALETTE.v });
      extras.push({ x: 15, y: 0 + (f % 2), c: PALETTE.v });
    } else if (state === 'overtime') {
      // 加班红头带飘带 + 右手咖啡杯
      extras.push({ x: 15, y: 4 + (f % 2), c: PALETTE.N });
      extras.push({ x: 15, y: 5 + (f % 2), c: PALETTE.Y });
      extras.push({ x: 1, y: 11, c: PALETTE.F });
      extras.push({ x: 2, y: 11, c: PALETTE.F });
      extras.push({ x: 1, y: 12, c: PALETTE.O });
      extras.push({ x: 2, y: 12, c: PALETTE.O });
      extras.push({ x: 1, y: 9 + (f % 2), c: PALETTE.Z });
    } else if (state === 'checkin_drag') {
      // 拖拽挣扎汗珠与四散星花
      extras.push({ x: 1, y: 5 + (f % 2), c: PALETTE.K });
      extras.push({ x: 15, y: 6 - (f % 2), c: PALETTE.K });
    }

    return extras;
  }

  function buildFrameGrid(state, frameIndex, unactivated) {
    const f = frameIndex % 4;
    return buildGridFromBase((rows) => {
      if (state === 'idle') {
        if (unactivated || f === 3) drawBlinkEyes(rows);
      } else if (state === 'running') {
        if (f === 0 || f === 2) shiftLegs(rows, -1, 1, 0, -1);
        else shiftLegs(rows, 1, -1, -1, 0);
        // 发尾摆动
        setPx(rows, 1, 10, 'P');
        setPx(rows, 15, 10, f % 2 === 0 ? 'p' : 'P');
      } else if (state === 'slacking') {
        drawBlinkEyes(rows);
        if (f % 2 === 1) shiftLegs(rows, 0, 1, 0, 0);
      } else if (state === 'transition') {
        if (f % 2 === 0) shiftLegs(rows, -1, 1, 0, -1);
        else shiftLegs(rows, 1, -1, -1, 0);
      } else if (state === 'strike') {
        drawBlinkEyes(rows);
      } else if (state === 'overtime') {
        // 额头红黄加班头带
        for (let x = 2; x <= 13; x++) {
          setPx(rows, x, 5, x === 8 ? 'Y' : 'N');
        }
        if (f % 2 === 0) shiftLegs(rows, -1, 1, 0, -1);
        else shiftLegs(rows, 1, -1, -1, 0);
      } else if (state === 'checkin_drag') {
        drawSquintXDEyes(rows);
        if (f % 2 === 0) shiftLegs(rows, -1, 0, -1, 0);
        else shiftLegs(rows, 0, 1, 0, -1);
      }
    });
  }

  function drawProceduralFrame(ctx, { state, frameIndex, sizePx, facing, unactivated }) {
    const unit = sizePx / 16;
    const f = Math.abs(Math.floor(frameIndex || 0)) % 4;
    const yBob =
      state === 'idle' && (f === 1 || f === 2)
        ? unit * 0.5
        : state === 'running' || state === 'overtime'
          ? (f % 2 === 1 ? -unit * 0.5 : 0)
          : state === 'checkin_drag'
            ? (f % 2 === 0 ? -unit * 0.4 : unit * 0.4)
            : 0;

    ctx.save();
    if (facing === 'right') {
      ctx.translate(sizePx, 0);
      ctx.scale(-1, 1);
    }

    const grid = buildFrameGrid(state, f, Boolean(unactivated));
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const ch = grid[y][x];
        if (ch === '.' || !PALETTE[ch]) continue;
        ctx.fillStyle = PALETTE[ch];
        ctx.fillRect(
          Math.floor(x * unit),
          Math.floor(y * unit + yBob),
          Math.ceil(unit),
          Math.ceil(unit)
        );
      }
    }

    const extras = getProceduralOverlayPixels(state, f, Boolean(unactivated));
    for (let i = 0; i < extras.length; i++) {
      const p = extras[i];
      ctx.fillStyle = p.c;
      ctx.fillRect(
        Math.floor(p.x * unit),
        Math.floor(p.y * unit + yBob),
        Math.ceil(unit),
        Math.ceil(unit)
      );
    }

    ctx.restore();
  }

  /**
   * 创建支持外部 7x4 精灵表热替换与自动回退程序化 GEMINI-CHAN 的渲染器。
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
      } = {}
    ) {
      if (!ctx) return;
      const safeState = PET_STATES.includes(state) ? state : 'idle';
      const safeSize = Math.max(16, Math.min(96, Number(sizePx) || 32));
      const f = Math.abs(Math.floor(frameIndex || 0)) % 4;

      ctx.clearRect(0, 0, safeSize, safeSize);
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
          ctx.drawImage(
            loadedImage,
            f * cellW,
            row * cellH,
            cellW,
            cellH,
            0,
            0,
            safeSize,
            safeSize
          );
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
    createSpriteRenderer,
  };
})(typeof window !== 'undefined' ? window : globalThis);
