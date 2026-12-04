import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

function createMockCanvasContext() {
  const ops = [];
  const colors = new Set();
  const ctx = {
    fillStyle: '#000000',
    imageSmoothingEnabled: true,
    clearRect(x, y, w, h) {
      ops.push({ op: 'clearRect', x, y, w, h });
    },
    save() {
      ops.push({ op: 'save' });
    },
    restore() {
      ops.push({ op: 'restore' });
    },
    translate(x, y) {
      ops.push({ op: 'translate', x, y });
    },
    scale(sx, sy) {
      ops.push({ op: 'scale', sx, sy });
    },
    fillRect(x, y, w, h) {
      colors.add(this.fillStyle);
      ops.push({ op: 'fillRect', x, y, w, h, c: this.fillStyle });
    },
    drawImage() {
      ops.push({ op: 'drawImage' });
    },
  };
  return { ctx, ops, colors };
}

test('pet-sprite renders all 7 GEMINI-CHAN states, frame differences, facing mirror, and image fallback', () => {
  const code = fs.readFileSync(path.resolve('renderer', 'pet-sprite.js'), 'utf8');
  const errorImgs = [];
  class MockImage {
    set src(val) {
      this._src = val;
      queueMicrotask(() => {
        if (typeof this.onerror === 'function') {
          errorImgs.push(val);
          this.onerror(new Error('load failed'));
        }
      });
    }
  }
  const sandbox = { globalThis: { Image: MockImage } };
  sandbox.window = sandbox.globalThis;
  vm.runInNewContext(code, sandbox);

  const spriteMod = sandbox.globalThis.__AGY_PAW_PACE_MODS__.petSprite;
  assert.deepEqual([...spriteMod.PET_STATES], [
    'idle',
    'running',
    'slacking',
    'transition',
    'strike',
    'overtime',
    'checkin_drag',
  ]);

  const renderer = spriteMod.createSpriteRenderer({ customSpriteUrl: 'http://127.0.0.1/missing.png' });
  assert.equal(renderer.isUsingCustomSprite(), false);

  const signaturesByState = {};
  for (const state of spriteMod.PET_STATES) {
    const f0 = createMockCanvasContext();
    const f1 = createMockCanvasContext();
    renderer.renderFrame(f0.ctx, { state, frameIndex: 0, sizePx: 32, facing: 'left' });
    renderer.renderFrame(f1.ctx, { state, frameIndex: 1, sizePx: 32, facing: 'left' });

    const rects0 = f0.ops.filter((o) => o.op === 'fillRect');
    const rects1 = f1.ops.filter((o) => o.op === 'fillRect');
    assert.ok(rects0.length > 80, `${state} should draw rich pixel grid`);
    assert.notEqual(JSON.stringify(rects0), JSON.stringify(rects1), `${state} frame 0 vs 1 should animate`);
    signaturesByState[state] = {
      sig: JSON.stringify(rects0),
      colors: f0.colors,
    };
  }

  // running 与 overtime 视觉上必须明显不同（红头带/咖啡杯）
  assert.notEqual(signaturesByState.running.sig, signaturesByState.overtime.sig);
  assert.ok(signaturesByState.overtime.colors.has('#E11D48'));
  assert.ok(signaturesByState.overtime.colors.has('#78350F'));

  // 右朝向镜像调用 scale(-1, 1)
  const rightCtx = createMockCanvasContext();
  renderer.renderFrame(rightCtx.ctx, { state: 'running', frameIndex: 0, sizePx: 32, facing: 'right' });
  assert.ok(rightCtx.ops.some((o) => o.op === 'scale' && o.sx === -1 && o.sy === 1));
});
