import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  countUniqueRgbColors,
  quantiseRgbaToExactColors,
  buildActionPackZip,
} from '../src/pages/vault/workshop/colourPage.js';
import { colouringPipeline } from '../worker/api/ai.js';

test('quantiseRgbaToExactColors guarantees exact 8 distinct opaque RGB colours on a rich gradient image', () => {
  const w = 64;
  const h = 64;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      rgba[i] = (x * 4) & 255;
      rgba[i + 1] = (y * 4) & 255;
      rgba[i + 2] = ((x * 3 + y * 5) ^ 0x55) & 255;
      rgba[i + 3] = 255;
    }
  }
  assert.ok(countUniqueRgbColors(rgba) > 100, 'input should have many colours');

  const res = quantiseRgbaToExactColors(rgba, w, h, 8);
  assert.equal(res.verified, true);
  assert.equal(res.uniqueColorCount, 8);
  assert.equal(countUniqueRgbColors(rgba), 8);
  assert.equal(res.palette.length, 8);
  assert.equal(new Set(res.palette).size, 8);
  for (const hex of res.palette) {
    assert.match(hex, /^#[0-9a-f]{6}$/);
  }
  for (let i = 3; i < rgba.length; i += 4) {
    assert.equal(rgba[i], 255);
  }
});

test('quantiseRgbaToExactColors guarantees exact 8 colours even on a flat 2-colour image', () => {
  const w = 32;
  const h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const dark = p % 2 === 0;
    rgba[i] = dark ? 15 : 240;
    rgba[i + 1] = dark ? 15 : 240;
    rgba[i + 2] = dark ? 20 : 235;
    rgba[i + 3] = 255;
  }
  assert.equal(countUniqueRgbColors(rgba), 2);

  const res = quantiseRgbaToExactColors(rgba, w, h, 8);
  assert.equal(res.verified, true);
  assert.equal(res.uniqueColorCount, 8);
  assert.equal(countUniqueRgbColors(rgba), 8);
  assert.equal(new Set(res.palette).size, 8);
});

test('quantiseRgbaToExactColors flattens semi-transparent pixels cleanly to opaque 8 colours', () => {
  const w = 40;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    rgba[i] = (p * 13) & 255;
    rgba[i + 1] = (p * 29) & 255;
    rgba[i + 2] = (p * 47) & 255;
    rgba[i + 3] = (p * 7) % 256;
  }

  const res = quantiseRgbaToExactColors(rgba, w, h, 8);
  assert.equal(res.verified, true);
  assert.equal(res.uniqueColorCount, 8);
  assert.equal(countUniqueRgbColors(rgba), 8);
  for (let i = 3; i < rgba.length; i += 4) {
    assert.equal(rgba[i], 255);
  }
});

test('buildActionPackZip packages colour copy and ColouringStudio outputs into a valid ZIP', async () => {
  const colourBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const linePngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8]);
  const svgText = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 150"><path d="M0 0 L100 150"/></svg>';

  const zipBlob = await buildActionPackZip({
    colourBlob: new Blob([colourBytes], { type: 'image/png' }),
    colouringPngBlob: new Blob([linePngBytes], { type: 'image/png' }),
    colouringSvg: svgText,
  });

  const zipBuf = new Uint8Array(await zipBlob.arrayBuffer());
  assert.equal(zipBuf[0], 0x50); // P
  assert.equal(zipBuf[1], 0x4b); // K
  assert.equal(zipBuf[2], 0x03);
  assert.equal(zipBuf[3], 0x04);

  const loaded = await JSZip.loadAsync(zipBuf);
  const names = Object.keys(loaded.files).sort();
  assert.deepEqual(names, [
    'action-scene-5-colour.png',
    'colouring-page.png',
    'colouring-page.svg',
  ]);

  const gotColour = new Uint8Array(await loaded.file('action-scene-5-colour.png').async('uint8array'));
  const gotLinePng = new Uint8Array(await loaded.file('colouring-page.png').async('uint8array'));
  const gotSvg = await loaded.file('colouring-page.svg').async('string');
  assert.deepEqual(gotColour, colourBytes);
  assert.deepEqual(gotLinePng, linePngBytes);
  assert.equal(gotSvg, svgText);
});

test('colouringPipeline with look=colour8 uses 5-colour action scene prompt and returns look=colour8 PNG', async () => {
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  let capturedSystem = '';
  const env = {
    AI: {
      async run(model, input) {
        if (/vision/i.test(model)) {
          return { description: 'A sleek blue combat robot holding a glowing shield in a dynamic stance.' };
        }
        if (/llama-3\.1/i.test(model)) {
          capturedSystem = input?.messages?.[0]?.content || '';
          return {
            response: 'Dynamic 8-colour graphic novel screen-print action poster of a sleek blue combat robot leaping through sparks with deep navy shadow, slate blue secondary shadow, ink-black outline, cobalt main armour, titanium grey secondary, crisp white highlight, burnt-amber environment, and fiery orange accent.',
          };
        }
        return fakePng;
      },
    },
  };

  const fd = new FormData();
  fd.append('image', new Blob([fakePng], { type: 'image/png' }), 'hero.png');
  fd.append('engine', 'astra');
  fd.append('look', 'colour8');

  const req = new Request('https://assetbench.co.uk/api/ai/colouring-pipeline', {
    method: 'POST',
    body: fd,
  });

  const res = await colouringPipeline(req, env);
  assert.equal(res.status, 200);
  const body = await res.text();
  const events = body.trim().split('\n').map((line) => JSON.parse(line));

  const analyseEv = events.find((e) => e.step === 'analyse');
  const promptEv = events.find((e) => e.step === 'prompt');
  const genEv = events.find((e) => e.step === 'generate');

  assert.ok(analyseEv?.text.includes('combat robot'));
  assert.ok(/5-colour/i.test(capturedSystem), 'planner system prompt should specify 5-colour action scene');
  assert.ok(promptEv?.text.includes('exactly 5 distinct flat solid colours'));
  assert.equal(/christmas|advent/i.test(promptEv.text), false, 'prompt must not contain Christmas/advent text');
  assert.equal(genEv?.look, 'colour8');
  assert.ok(genEv?.image.startsWith('data:image/png;base64,'));
});

test('colouringPipeline gives owner unlimited access when license_key matches ADMIN_UNLOCK_KEY even when daily caps are maxed', async () => {
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const env = {
    ADMIN_UNLOCK_KEY: 'ab-admin-test-secret',
    TRIALS: {
      async get() { return '999'; }, // every visitor/site daily cap maxed out
      async put() {},
    },
    AI: {
      async run(model) {
        if (/vision/i.test(model)) return { description: 'A red race car.' };
        if (/llama-3\.1/i.test(model)) return { response: 'Explosive 8-colour graphic novel racing action scene with sparks, drifting wheels, canyon cliffs and bold flat colours.' };
        return fakePng;
      },
    },
  };

  // Without admin key -> 429 daily limit
  const fd1 = new FormData();
  fd1.append('image', new Blob([fakePng], { type: 'image/png' }), 'car.png');
  const blocked = await colouringPipeline(new Request('https://assetbench.co.uk/api/ai/colouring-pipeline', { method: 'POST', body: fd1 }), env);
  assert.equal(blocked.status, 429);

  // With owner admin key -> 200 unlimited
  const fd2 = new FormData();
  fd2.append('image', new Blob([fakePng], { type: 'image/png' }), 'car.png');
  fd2.append('license_key', 'ab-admin-test-secret');
  const allowed = await colouringPipeline(new Request('https://assetbench.co.uk/api/ai/colouring-pipeline', { method: 'POST', body: fd2 }), env);
  assert.equal(allowed.status, 200);
});
