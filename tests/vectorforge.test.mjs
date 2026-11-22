import test from 'node:test';
import assert from 'node:assert/strict';

import { TOOLS } from '../src/shared/config/tools.js';
import { DEFAULT_SETTINGS, PRESETS, applyPreset } from '../src/tools/image-to-vector/modules/presets.js';
import { runVectorizePipeline } from '../src/tools/image-to-vector/modules/processing-worker.js';
import { buildSvg } from '../src/tools/image-to-vector/modules/svg-builder.js';
import { validateSvg } from '../src/tools/image-to-vector/modules/svg-validator.js';
import { mergeLayersByIds, splitLayerById } from '../src/tools/image-to-vector/modules/path-generator.js';
import { buildVectorPdfBytes } from '../src/tools/image-to-vector/modules/export-manager.js';

/**
 * Synthetic RGBA raster generators for all 6 required real-world test categories.
 */
function makeBuffer(w, h) {
  return new Uint8ClampedArray(w * h * 4);
}

function setPx(buf, w, h, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const i = (y * w + x) * 4;
  buf[i] = Math.max(0, Math.min(255, Math.round(r)));
  buf[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
  buf[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  buf[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
}

function fillCircle(buf, w, h, cx, cy, rad, colorFn) {
  const r2 = rad * rad;
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) {
        const [r, g, b, a = 255] = colorFn(dx / rad, dy / rad, Math.sqrt(d2) / rad);
        setPx(buf, w, h, x, y, r, g, b, a);
      }
    }
  }
}

function fillRect(buf, w, h, x0, y0, rw, rh, colorFn) {
  for (let y = y0; y < y0 + rh; y++) {
    for (let x = x0; x < x0 + rw; x++) {
      const [r, g, b, a = 255] = colorFn((x - x0) / Math.max(1, rw), (y - y0) / Math.max(1, rh));
      setPx(buf, w, h, x, y, r, g, b, a);
    }
  }
}

/** 1. Shaded fantasy character (gradients, metallic helmet, cape, dark outlines, transparent alpha) */
function makeShadedFantasyCharacter(w = 192, h = 192) {
  const buf = makeBuffer(w, h);
  // Crimson shaded cape
  fillRect(buf, w, h, 42, 86, 108, 92, (u, v) => [170 + u * 50 - v * 40, 24 + u * 12, 28 + v * 10, 255]);
  // Dark cape outline
  fillRect(buf, w, h, 38, 86, 4, 92, () => [20, 18, 22, 255]);
  fillRect(buf, w, h, 150, 86, 4, 92, () => [20, 18, 22, 255]);
  // Steel shaded armor chest
  fillRect(buf, w, h, 62, 92, 68, 76, (u) => {
    const shade = 75 + (1 - Math.abs(u - 0.35)) * 135;
    return [shade * 0.9, shade * 0.96, shade * 1.06, 255];
  });
  // Gold crest diamond
  fillCircle(buf, w, h, 96, 128, 18, (nx, ny) => [245 - ny * 40, 165 - nx * 25, 20, 255]);
  // Shaded helmet with highlight & outline
  fillCircle(buf, w, h, 96, 62, 34, () => [18, 18, 22, 255]);
  fillCircle(buf, w, h, 96, 62, 30, (nx, ny, d) => {
    const hi = Math.max(0, 1 - Math.hypot(nx + 0.3, ny + 0.3));
    const base = 70 + hi * 175 - d * 35;
    return [base, base * 1.03, base * 1.08, 255];
  });
  // Visor & glowing amber eyes
  fillRect(buf, w, h, 74, 58, 44, 12, () => [15, 20, 32, 255]);
  fillCircle(buf, w, h, 86, 64, 4, () => [251, 191, 36, 255]);
  fillCircle(buf, w, h, 106, 64, 4, () => [251, 191, 36, 255]);
  return buf;
}

/** 2. Cartoon character */
function makeCartoonCharacter(w = 160, h = 160) {
  const buf = makeBuffer(w, h);
  fillCircle(buf, w, h, 80, 80, 56, () => [20, 16, 16, 255]);
  fillCircle(buf, w, h, 80, 80, 50, () => [232, 106, 36, 255]);
  fillCircle(buf, w, h, 80, 96, 32, () => [255, 243, 223, 255]);
  fillCircle(buf, w, h, 62, 70, 9, () => [20, 16, 16, 255]);
  fillCircle(buf, w, h, 98, 70, 9, () => [20, 16, 16, 255]);
  fillCircle(buf, w, h, 60, 67, 3, () => [255, 255, 255, 255]);
  fillCircle(buf, w, h, 96, 67, 3, () => [255, 255, 255, 255]);
  return buf;
}

/** 3. Company logo with an interior hole (ring) */
function makeCompanyLogo(w = 160, h = 160) {
  const buf = makeBuffer(w, h);
  // Outer amber ring with transparent hole in center
  fillCircle(buf, w, h, 80, 80, 60, (_nx, _ny, d) =>
    d > 0.55 ? [245, 158, 11, 255] : d > 0.32 ? [28, 34, 43, 255] : [0, 0, 0, 0],
  );
  return buf;
}

/** 4. Transparent illustration */
function makeTransparentIllustration(w = 144, h = 144) {
  const buf = makeBuffer(w, h);
  fillCircle(buf, w, h, 54, 72, 34, () => [59, 130, 246, 255]);
  fillCircle(buf, w, h, 92, 72, 34, () => [16, 185, 129, 255]);
  return buf;
}

/** 5. Photograph-like continuous gradient landscape */
function makePhotographScene(w = 160, h = 120) {
  const buf = makeBuffer(w, h);
  fillRect(buf, w, h, 0, 0, w, 65, (u, v) => [35 + v * 120, 95 + v * 90, 185 + (1 - v) * 60, 255]);
  fillCircle(buf, w, h, 120, 32, 16, () => [254, 240, 138, 255]);
  fillRect(buf, w, h, 0, 65, w, 55, (u, v) => [28 + u * 35, 92 + (1 - v) * 45, 42 + v * 18, 255]);
  return buf;
}

/** 6. Detailed digital artwork */
function makeDetailedDigitalArt(w = 160, h = 160) {
  const buf = makeBuffer(w, h);
  fillRect(buf, w, h, 0, 0, w, h, (u, v) => [20 + u * 40, 16 + v * 30, 52 + v * 60, 255]);
  fillCircle(buf, w, h, 80, 80, 52, (nx, ny) => [168 + nx * 50, 45 + ny * 40, 210 - nx * 40, 255]);
  fillCircle(buf, w, h, 80, 80, 24, () => [250, 204, 21, 255]);
  fillRect(buf, w, h, 24, 126, 112, 14, () => [56, 189, 248, 255]);
  return buf;
}

test('VectorForge is registered in AssetBench TOOLS at /image-to-vector', () => {
  const tool = TOOLS.find((t) => t.id === 'image-to-vector');
  assert.ok(tool, 'image-to-vector tool entry exists');
  assert.equal(tool.route, '/image-to-vector');
  assert.equal(tool.status, 'available');
  assert.equal(PRESETS.length, 7);
});

const SUITE = [
  { name: 'Shaded Fantasy Character', gen: makeShadedFantasyCharacter, w: 192, h: 192, preset: 'clean-illustration', colors: 8, expectAlpha: true },
  { name: 'Cartoon Character', gen: makeCartoonCharacter, w: 160, h: 160, preset: 'bold-cartoon', colors: 6, expectAlpha: true },
  { name: 'Company Logo (with hole)', gen: makeCompanyLogo, w: 160, h: 160, preset: 'logo-simplification', colors: 4, expectAlpha: true },
  { name: 'Transparent Illustration', gen: makeTransparentIllustration, w: 144, h: 144, preset: 'flat-colour', colors: 4, expectAlpha: true },
  { name: 'Photograph Scene', gen: makePhotographScene, w: 160, h: 120, preset: 'faithful-vector', colors: 12, expectAlpha: false },
  { name: 'Detailed Digital Artwork', gen: makeDetailedDigitalArt, w: 160, h: 160, preset: 'detailed-illustration', colors: 10, expectAlpha: false },
];

for (const tc of SUITE) {
  test(`VectorForge converts ${tc.name} into valid editable vector SVG & PDF`, () => {
    const rgba = tc.gen(tc.w, tc.h);
    const settings = { ...applyPreset({ ...DEFAULT_SETTINGS }, tc.preset), colorCount: tc.colors };

    const result = runVectorizePipeline({
      rgba,
      workWidth: tc.w,
      workHeight: tc.h,
      outputWidth: tc.w,
      outputHeight: tc.h,
      settings,
      title: tc.name,
    });

    assert.equal(result.validation.valid, true, `SVG invalid: ${result.validation.errors.join(', ')}`);
    assert.ok(result.layers.length >= 2, 'produced at least 2 colour layers');
    assert.ok(result.layers.length <= tc.colors, `reduced to <= ${tc.colors} colours (got ${result.layers.length})`);
    assert.ok(result.stats.totalPaths > 0, 'generated real vector paths');
    assert.doesNotMatch(result.svg, /<image\b/i, 'contains no embedded raster <image>');
    assert.match(result.svg, /viewBox="0 0 \d+ \d+"/, 'has valid viewBox');
    assert.match(result.svg, /<path d="M/, 'contains real <path> geometry');

    if (tc.expectAlpha) {
      assert.equal(result.analysis.hasTransparency, true, 'detected transparency');
      assert.doesNotMatch(result.svg, /id="vf-background"/, 'preserves transparency without forced backdrop');
    }

    // Verify PDF 1.4 vector export succeeds
    const pdfBytes = buildVectorPdfBytes({
      layers: result.layers,
      width: tc.w,
      height: tc.h,
      backgroundMode: settings.backgroundMode,
      backgroundColor: settings.backgroundColor,
    });
    const pdfHead = new TextDecoder().decode(pdfBytes.slice(0, 16));
    const pdfTail = new TextDecoder().decode(pdfBytes.slice(-16));
    assert.ok(pdfHead.startsWith('%PDF-1.4'), 'PDF starts with %PDF-1.4 header');
    assert.ok(pdfTail.includes('%%EOF'), 'PDF ends with %%EOF trailer');
    assert.ok(pdfBytes.byteLength > 250, 'PDF contains real vector path stream');
  });
}

test('Layer operations (recolor, hide, merge, split, single-layer export) update SVG immediately', () => {
  const rgba = makeShadedFantasyCharacter(192, 192);
  const settings = { ...applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration'), colorCount: 8 };
  const result = runVectorizePipeline({
    rgba,
    workWidth: 192,
    workHeight: 192,
    outputWidth: 192,
    outputHeight: 192,
    settings,
    title: 'Fantasy Knight',
  });

  // 1. Recolour first layer
  const targetId = result.layers[0].id;
  const recolored = result.layers.map((l) => (l.id === targetId ? { ...l, color: '#FF00AA' } : l));
  const svgRecolored = buildSvg({ layers: recolored, width: 192, height: 192 });
  assert.ok(svgRecolored.includes('fill="#FF00AA"'), 'recolour updates SVG fill immediately');
  assert.equal(validateSvg(svgRecolored).valid, true);

  // 2. Hide first layer
  const hidden = recolored.map((l) => (l.id === targetId ? { ...l, visible: false } : l));
  const svgHidden = buildSvg({ layers: hidden, width: 192, height: 192 });
  assert.ok(!svgHidden.includes(`data-layer-id="${targetId}"`), 'hiding layer removes it from SVG');
  assert.equal(validateSvg(svgHidden).valid, true);

  // 3. Merge two layers
  if (result.layers.length >= 2) {
    const merged = mergeLayersByIds(result.layers, [result.layers[0].id, result.layers[1].id]);
    assert.equal(merged.length, result.layers.length - 1, 'merge reduces layer count by 1');
  }

  // 4. Split a multi-shape layer if present
  const multi = result.layers.find((l) => l.shapes.length > 1);
  if (multi) {
    const split = splitLayerById(result.layers, multi.id);
    assert.ok(split.length > result.layers.length, 'split increases layer count');
  }

  // 5. Individual layer SVG export
  const singleSvg = buildSvg({ layers: result.layers, width: 192, height: 192, onlyLayerId: targetId });
  const singleVal = validateSvg(singleSvg);
  assert.equal(singleVal.valid, true, 'single-layer SVG is valid');
  assert.equal(singleVal.stats.layerCount, 1, 'single-layer SVG contains exactly 1 group');
});

