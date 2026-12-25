import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Import pure functions from chibi.js by stubbing minimal DOM/THREE only for bone & pixel helpers
import { stylizeChibiPixels, resolveChibiAnimations, CHIBI_PACK_ANIMS } from '../public/tools/model-to-iso-sprites/js/chibi.js';

test('chibi pack animations: always resolves Idle, Walk, Run, Attack, and Die (native clip or procedural fallback)', () => {
  assert.deepEqual(CHIBI_PACK_ANIMS.map((a) => a.id), ['idle', 'walk', 'run', 'attack', 'die']);
  const partial = [{ name: 'Idle_Standing', duration: 2 }, { name: 'Sword_Attack_01', duration: 1.2 }];
  const res = resolveChibiAnimations(partial);
  assert.equal(res.length, 5);
  assert.equal(res.find((a) => a.id === 'idle').source, 'clip');
  assert.equal(res.find((a) => a.id === 'attack').source, 'clip');
  assert.equal(res.find((a) => a.id === 'walk').source, 'procedural');
  assert.equal(res.find((a) => a.id === 'run').source, 'procedural');
  assert.equal(res.find((a) => a.id === 'die').source, 'procedural');
});

test('chibi stylizer: quantizes colours, keeps hard alpha, adds 1px dark RPG outline & optional 2:1 shadow', () => {
  const W = 24, H = 24;
  const data = new Uint8ClampedArray(W * H * 4);
  // Draw a 6x10 coloured character block in the center
  for (let y = 6; y < 16; y++) {
    for (let x = 9; x < 15; x++) {
      const i = (y * W + x) * 4;
      data[i] = 190; data[i + 1] = 80; data[i + 2] = 60; data[i + 3] = 255;
    }
  }
  const img = { width: W, height: H, data };
  stylizeChibiPixels(img, { mode: 'pixel', clusters: 4, outline: true, groundShadow: true });

  // Center pixel remains opaque & vibrant
  const center = (10 * W + 11) * 4;
  assert.equal(img.data[center + 3], 255);
  assert.ok(img.data[center] > img.data[center + 2], 'preserves warm hue');

  // Immediate exterior pixel (x=8, y=10) got a crisp 1px dark RPG ink outline
  const edge = (10 * W + 8) * 4;
  assert.equal(img.data[edge + 3], 255, 'outline pixel is opaque');
  assert.ok(img.data[edge] < 100 && img.data[edge + 1] < 100 && img.data[edge + 2] < 100, 'outline pixel is dark ink');

  // Far corner remains fully transparent
  assert.equal(img.data[3], 0, 'background stays transparent');
});

test('chibi UI & billing integration: viewport, button, existing checkout link, and unbranded AI route wired', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/tools/model-to-iso-sprites/index.html'), 'utf8');
  assert.match(html, /CHIBI ISOMETRIC/);
  assert.match(html, /id="chibiCanvas"/);
  assert.match(html, /DOWNLOAD SPRITE PACK/);
  assert.match(html, /\/checkout\?plan=tool&amp;tool=model-to-iso-sprites/);
  assert.match(html, /run-beacon\.js/, 'keeps existing AssetBench download/billing gate');

  const workerIdx = fs.readFileSync(path.join(ROOT, 'worker/index.js'), 'utf8');
  assert.match(workerIdx, /\/api\/ai\/chibi-promo/);
  const aiJs = fs.readFileSync(path.join(ROOT, 'worker/api/ai.js'), 'utf8');
  assert.match(aiJs, /export async function chibiPromoArt/);
  assert.match(aiJs, /no watermarks, no branding/i);
});
