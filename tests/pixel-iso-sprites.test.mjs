import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  PIXEL_DIRS,
  PIXEL_ANIMS,
  SAMPLE_SIDE_SPRITES,
  GENERATOR_PRESETS,
  normalizeSideSprite,
  extractPalette,
  renderIsoPixelFrame,
  buildFourDirSheet,
  generatePixelArtSprite,
  buildUnifiedPixelPalette,
  computeSharedCropBounds,
  fineSharpenRawGrid,
  stylizeScannedRenderToPixelGrid,
  createGrid,
  setPixel,
} from '../public/tools/model-to-iso-sprites/js/pixelIso.js';

function countOpaque(grid) {
  let n = 0;
  for (let i = 3; i < grid.data.length; i += 4) if (grid.data[i] === 255) n++;
  return n;
}

function hasAntiAliasedAlpha(grid) {
  for (let i = 3; i < grid.data.length; i += 4) {
    const a = grid.data[i];
    if (a !== 0 && a !== 255) return true;
  }
  return false;
}

test('Side-view to 30° iso preserves crisp binary alpha (zero anti-aliasing) across all 4 directions and animations', () => {
  const sample = SAMPLE_SIDE_SPRITES[0].grid;
  const norm = normalizeSideSprite(sample, { autoKeyBg: true, maxDim: 32 });
  const srcPalette = new Set(extractPalette(norm).map((p) => p.hex));
  assert.ok(srcPalette.size >= 5, 'sample sprite should have rich retro palette');

  const signatures = new Set();
  for (const dir of PIXEL_DIRS) {
    for (const anim of PIXEL_ANIMS) {
      const f0 = renderIsoPixelFrame(norm, { dir, anim, frameIndex: 0, size: 64, background: 'transparent', shadow: true, outline: true, preservePalette: true });
      const f2 = renderIsoPixelFrame(norm, { dir, anim, frameIndex: 2, size: 64, background: 'transparent', shadow: true, outline: true, preservePalette: true });
      assert.equal(f0.width, 64);
      assert.equal(f0.height, 64);
      assert.equal(hasAntiAliasedAlpha(f0), false, `no semi-transparent AA pixels for ${dir}/${anim}`);
      assert.ok(countOpaque(f0) > 200, `frame ${dir}/${anim} must render visible pixels`);
      if (anim === 'walk') {
        assert.notDeepEqual(f0.data, f2.data, `walk frames 0 and 2 should animate for ${dir}`);
      }
      signatures.add(crypto.createHash('sha256').update(f0.data).digest('hex'));
    }
  }
  assert.ok(signatures.size >= 4, 'all 4 directions should produce distinct isometric angles');
});

test('Solid Black (#000000) background option fills every non-sprite pixel cleanly with pure black', () => {
  const norm = normalizeSideSprite(SAMPLE_SIDE_SPRITES[1].grid);
  const frame = renderIsoPixelFrame(norm, { dir: 's', anim: 'idle', frameIndex: 0, size: 48, background: 'black', shadow: false });
  assert.equal(hasAntiAliasedAlpha(frame), false);
  // All 4 corners must be pure opaque black (0, 0, 0, 255)
  const corners = [0, (47) * 4, (47 * 48) * 4, (48 * 48 - 1) * 4];
  for (const idx of corners) {
    assert.deepEqual([...frame.data.slice(idx, idx + 4)], [0, 0, 0, 255]);
  }
});

test('Auto-key strips opaque solid background from uploaded side-view pixel sprite without halo', () => {
  const g = createGrid(16, 16);
  // Fill solid magenta background
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) setPixel(g, x, y, [255, 0, 255, 255]);
  }
  // Draw a crisp 6x10 golden sprite inside
  for (let y = 3; y < 13; y++) {
    for (let x = 5; x < 11; x++) setPixel(g, x, y, [232, 189, 90, 255]);
  }
  const norm = normalizeSideSprite(g, { autoKeyBg: true, maxDim: 32 });
  assert.equal(norm.width, 6);
  assert.equal(norm.height, 10);
  const pal = extractPalette(norm);
  assert.equal(pal.length, 1);
  assert.equal(pal[0].hex, '#e8bd5a');
});

test('4-Direction sprite sheet builds exact (4*size) x (4*size) grid with crisp pixels', () => {
  const norm = normalizeSideSprite(SAMPLE_SIDE_SPRITES[2].grid);
  const { sheet } = buildFourDirSheet(norm, { size: 32, anim: 'walk', background: 'transparent' });
  assert.equal(sheet.width, 128);
  assert.equal(sheet.height, 128);
  assert.equal(hasAntiAliasedAlpha(sheet), false);
  assert.ok(countOpaque(sheet) > 800);
});

test('Dedicated Pixel Art Generator produces crisp zero-AA sprites for every preset & converts to 30° iso', () => {
  for (const preset of GENERATOR_PRESETS) {
    const res = generatePixelArtSprite({ prompt: preset.prompt, paletteId: 'auto', seed: 777 });
    assert.ok(res.grid.width >= 6 && res.grid.height >= 6, `${preset.id} sprite non-empty`);
    assert.equal(hasAntiAliasedAlpha(res.grid), false, `${preset.id} has zero AA`);
    const iso = renderIsoPixelFrame(res.grid, { dir: 'w', anim: 'walk', frameIndex: 1, size: 64, background: 'transparent' });
    assert.equal(hasAntiAliasedAlpha(iso), false, `${preset.id} iso frame has zero AA`);
    assert.ok(countOpaque(iso) > 150, `${preset.id} iso frame visible`);
  }
});

test('3D Model Scan stylizer extracts unified palette, preserves crisp binary alpha, and creates close pixel sprite', () => {
  // Simulate a 192x192 raw 3D WebGL render of a multi-material character (green stone torso, cyan rune chest, gold helm)
  const raw = createGrid(192, 192);
  for (let y = 30; y < 70; y++) {
    for (let x = 76; x < 116; x++) setPixel(raw, x, y, [232, 189, 90, 255]); // gold helmet
  }
  for (let y = 70; y < 140; y++) {
    for (let x = 66; x < 126; x++) setPixel(raw, x, y, [52, 128, 72, 255]); // green stone body
  }
  for (let y = 85; y < 110; y++) {
    for (let x = 86; x < 106; x++) setPixel(raw, x, y, [60, 230, 255, 255]); // cyan glowing rune
  }
  // Add soft anti-aliased halo pixel outside edge to verify scanner strips fuzzy alpha
  setPixel(raw, 65, 90, [52, 128, 72, 60]);

  const bounds = computeSharedCropBounds([raw]);
  assert.equal(bounds.x, 66);
  assert.equal(bounds.y, 30);

  const pal = buildUnifiedPixelPalette([raw], 8);
  assert.ok(pal.colors.length >= 3, 'extracts all distinct model material clusters');

  const pix = stylizeScannedRenderToPixelGrid(raw, pal, {
    cropBounds: bounds, pixelGridSize: 32, size: 64, background: 'transparent', shadow: true, outline: true,
  });
  assert.equal(pix.width, 64);
  assert.equal(pix.height, 64);
  assert.equal(hasAntiAliasedAlpha(pix), false, 'scanned pixel sprite has strict binary alpha (zero AA)');
  assert.ok(countOpaque(pix) > 500, 'scanned sprite has substantial silhouette');

  // Verify Solid Black mode works cleanly on scanned 3D model sprites too
  const pixBlack = stylizeScannedRenderToPixelGrid(raw, pal, {
    cropBounds: bounds, pixelGridSize: 32, size: 64, background: 'black', shadow: false, outline: true, sharpener: 'crisp',
  });
  assert.deepEqual([...pixBlack.data.slice(0, 4)], [0, 0, 0, 255]);

  // Verify Fine Sharpener pre-pass preserves binary transparency (zero alpha bleed) and sharpens interior edges
  const sharpened = fineSharpenRawGrid(raw, 0.85);
  assert.equal(sharpened.data[(90 * 192 + 65) * 4 + 3], 0, 'fine sharpener never bleeds alpha onto background');
  const pixOff = stylizeScannedRenderToPixelGrid(raw, pal, {
    cropBounds: bounds, pixelGridSize: 32, size: 64, background: 'transparent', shadow: false, outline: true, sharpener: 'off',
  });
  const pixCrisp = stylizeScannedRenderToPixelGrid(raw, pal, {
    cropBounds: bounds, pixelGridSize: 32, size: 64, background: 'transparent', shadow: false, outline: true, sharpener: 'crisp',
  });
  assert.equal(hasAntiAliasedAlpha(pixCrisp), false, 'crisp sharpener stays strictly zero-AA');
  assert.notDeepEqual(pixOff.data, pixCrisp.data, 'crisp fine sharpener visibly enhances rim/crease/sel-out contrast');
});
