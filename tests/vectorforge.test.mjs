import test from 'node:test';
import assert from 'node:assert/strict';

import { TOOLS } from '../src/shared/config/tools.js';
import { DEFAULT_SETTINGS, PRESETS, applyPreset } from '../src/tools/image-to-vector/modules/presets.js';
import { AI_COLOURING_ENDPOINT, AI_COLOURING_MODELS, AI_COLOURING_STYLES } from '../src/tools/image-to-vector/modules/ai-colouring.js';
import { applyRcasSharpen, runImageEnhancePipeline, upscaleFsrEasu } from '../src/tools/image-to-vector/modules/image-enhancer.js';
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
  assert.equal(PRESETS.length, 9);
  assert.equal(PRESETS.some((p) => p.id === 'colouring-page'), false, 'old local colouring-page option is removed');
  const aiPreset = PRESETS.find((p) => p.id === 'ai-colouring-page');
  assert.ok(aiPreset, 'ai-colouring-page preset exists');
  assert.equal(aiPreset.name, 'AI Colouring Page (Free)');
  const enhancePreset = PRESETS.find((p) => p.id === 'upscale-sharpen');
  assert.ok(enhancePreset, 'upscale-sharpen preset exists');
  assert.equal(AI_COLOURING_ENDPOINT, '/api/ai/colouring-page');
  assert.equal(AI_COLOURING_MODELS.cf.modelId, '@cf/black-forest-labs/flux-2-klein-4b');
  assert.equal(AI_COLOURING_MODELS.openai.modelId, 'gpt-image-1.5');
  assert.equal(AI_COLOURING_STYLES.length, 4);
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

test('VectorForge initial splash image exists in public/images/', async () => {
  const { existsSync, statSync } = await import('node:fs');
  assert.ok(existsSync('public/images/vectorforge-splash.png'), 'vectorforge-splash.png exists in public/images/');
  assert.ok(statSync('public/images/vectorforge-splash.png').size > 10000, 'vectorforge-splash.png is a non-empty PNG');
});

test('AI Colouring Page clean-ink vectorization produces editable transparent #000000 SVG', () => {
  // Synthetic black-on-white AI colouring page bitmap (outer ring + inner shape on pure white paper)
  const w = 192;
  const h = 192;
  const buf = makeBuffer(w, h);
  fillRect(buf, w, h, 0, 0, w, h, () => [255, 255, 255, 255]);
  fillCircle(buf, w, h, 96, 96, 62, (_nx, _ny, d) => (d > 0.86 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  fillCircle(buf, w, h, 76, 82, 10, (_nx, _ny, d) => (d > 0.55 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  fillCircle(buf, w, h, 116, 82, 10, (_nx, _ny, d) => (d > 0.55 ? [0, 0, 0, 255] : [255, 255, 255, 255]));

  const settings = applyPreset({ ...DEFAULT_SETTINGS }, 'ai-colouring-page');
  const result = runVectorizePipeline({
    rgba: buf,
    workWidth: w,
    workHeight: h,
    outputWidth: 512,
    outputHeight: 512,
    settings,
    title: 'Splash AI Colouring Page',
    sourceIsAiLineArt: true,
  });

  assert.equal(result.validation.valid, true, `AI colouring SVG invalid: ${result.validation.errors.join(', ')}`);
  assert.equal(result.layers.length, 1);
  assert.equal(result.layers[0].color, '#000000');
  assert.ok(result.stats.totalPaths > 0, 'produced vector paths');
  assert.doesNotMatch(result.svg, /<image\b/i, 'contains no embedded raster <image>');
  assert.doesNotMatch(result.svg, /id="vf-background"/, 'transparent background by default');
});

test('AI Colouring Page adaptive threshold handles delicate faint thin-line AI output', () => {
  const w = 160;
  const h = 160;
  const buf = makeBuffer(w, h);
  fillRect(buf, w, h, 0, 0, w, h, () => [255, 255, 255, 255]);
  // Delicate grey 1px-ish thin ring (luma ~195, which old fixed threshold=160 missed!)
  fillCircle(buf, w, h, 80, 80, 48, (_nx, _ny, d) => (d > 0.94 ? [195, 195, 195, 255] : [255, 255, 255, 255]));

  const settings = applyPreset({ ...DEFAULT_SETTINGS }, 'ai-colouring-page');
  const result = runVectorizePipeline({
    rgba: buf,
    workWidth: w,
    workHeight: h,
    outputWidth: 320,
    outputHeight: 320,
    settings,
    title: 'Delicate AI Line Art',
    sourceIsAiLineArt: true,
  });

  assert.equal(result.validation.valid, true, `Faint AI colouring SVG invalid: ${result.validation.errors.join(', ')}`);
  assert.ok(result.stats.totalPaths > 0, 'adaptive threshold captured delicate thin lines');
});

test('AMD FSR 1.0 EASU Upscaler & RCAS Image Sharpener upscale cleanly and sharpen edges', () => {
  const w = 64;
  const h = 48;
  const buf = makeBuffer(w, h);
  // Soft diagonal edge + transparent corner
  fillRect(buf, w, h, 0, 0, w, h, (u, v) => {
    if (u < 0.15 && v < 0.15) return [0, 0, 0, 0];
    const edge = u + v > 1.0 ? 210 : 60;
    const soft = Math.abs(u + v - 1.0) < 0.08 ? 135 : edge;
    return [soft, soft * 0.9, soft * 0.8, 255];
  });

  // 1. Standalone RCAS sharpen (1x)
  const sharpened = applyRcasSharpen(buf, w, h, { strength: 0.8, clarity: 0.3, denoise: 0.1 });
  assert.equal(sharpened.length, buf.length);
  assert.equal(sharpened[3], 0, 'preserves transparent corner alpha');

  // 2. 2x FSR EASU upscale
  const up2 = upscaleFsrEasu(buf, w, h, w * 2, h * 2);
  assert.equal(up2.length, w * 2 * h * 2 * 4);
  assert.equal(up2[3], 0, 'preserves transparency after FSR EASU 2x upscale');

  // 3. Full 4x progressive pipeline (2x -> 2x EASU + RCAS)
  const res4 = runImageEnhancePipeline({
    rgba: buf,
    width: w,
    height: h,
    scale: 4,
    sharpen: 70,
    clarity: 25,
    denoise: 15,
  });
  assert.equal(res4.width, w * 4);
  assert.equal(res4.height, h * 4);
  assert.equal(res4.effectiveScale, 4);
  assert.equal(res4.rgba.length, w * 4 * h * 4 * 4);
});

test('4-colour Logo Simplification preserves vivid crimson hero hue instead of collapsing to sepia', () => {
  const w = 160;
  const h = 120;
  const buf = makeBuffer(w, h);
  // Warm tan/grey dusty backdrop (large area) + dark shadows + cream highlights + vivid red hero suit
  fillRect(buf, w, h, 0, 0, w, h, (u, v) => [175 + u * 35, 148 + v * 28, 120 + v * 20, 255]);
  fillRect(buf, w, h, 0, 0, w, 40, () => [52, 72, 82, 255]);
  fillRect(buf, w, h, 18, 70, 32, 42, () => [28, 22, 20, 255]);
  fillRect(buf, w, h, 110, 12, 36, 36, () => [252, 240, 210, 255]);
  fillCircle(buf, w, h, 80, 68, 28, () => [195, 28, 28, 255]);

  const settings = applyPreset({ ...DEFAULT_SETTINGS }, 'logo-simplification');
  const result = runVectorizePipeline({
    rgba: buf,
    workWidth: w,
    workHeight: h,
    outputWidth: w,
    outputHeight: h,
    settings,
    title: 'Red Hero Logo Test',
  });

  assert.equal(result.validation.valid, true);
  assert.equal(result.layers.length, 4, `expected 4 distinct block colours, got ${result.layers.length}`);
  const hasRed = result.layers.some((l) => {
    const r = parseInt(l.color.slice(1, 3), 16);
    const g = parseInt(l.color.slice(3, 5), 16);
    const b = parseInt(l.color.slice(5, 7), 16);
    return r > 140 && r - g > 60 && r - b > 60;
  });
  assert.equal(hasRed, true, `expected a vivid red block colour in 4-colour palette, got: ${result.layers.map((l) => l.color).join(', ')}`);
});

