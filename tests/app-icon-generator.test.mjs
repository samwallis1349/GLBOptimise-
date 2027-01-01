import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EXAMPLES,
  AI_ENGINES,
  cleanFilenameToSubject,
  analyzeImageSource,
  generateIconPrompt,
} from '../src/tools/app-icon-generator/artwork.js';
import {
  FISHEYE_PRESETS,
  computeSquirclePoints,
  warpFisheyeCoord,
} from '../src/tools/app-icon-generator/renderer.js';
import {
  IOS_SPECS,
  ANDROID_SPECS,
  GAME_SIZES,
  WEB_SPECS,
  EXPORT_FORMATS,
  EXPORT_SIZE_PRESETS,
  buildIosContentsJson,
  buildSpritesheetJson,
  buildWebManifestJson,
  buildIcoBuffer,
  vectorizeRgbaToSvg,
  slugifyName,
} from '../src/tools/app-icon-generator/exporter.js';

test('app icon examples cover every requested category', () => {
  const categories = new Set(EXAMPLES.map((e) => e.category));
  for (const required of ['Swords', 'Animal Faces', 'Shields', 'Crystals', 'Tools', 'Characters', 'Symbols']) {
    assert.ok(categories.has(required), `missing example category: ${required}`);
  }
});

test('prompt crafter generates tailored prompts for Midjourney, DALL-E 3, and Flux', () => {
  const analysis = analyzeImageSource(null, {
    width: 1024,
    height: 1024,
    format: 'PNG',
    name: 'ruby_dragon_shield_icon_final.png',
  });
  assert.equal(analysis.aspectLabel, 'square');
  assert.equal(cleanFilenameToSubject('ruby_dragon_shield_icon_final.png'), 'ruby dragon shield');

  for (const engine of AI_ENGINES) {
    const prompt = generateIconPrompt({
      subject: analysis.subjectHint,
      engine: engine.id,
      style: '3d',
      analysis,
      variant: 0,
    });
    assert.ok(prompt.includes('ruby dragon shield'), `prompt missing subject for ${engine.id}`);
    assert.ok(prompt.length > 80, `prompt unexpectedly short for ${engine.id}`);
  }

  const mj = generateIconPrompt({ subject: 'crystal', engine: 'midjourney', style: 'rpg', variant: 0 });
  const mjAlt = generateIconPrompt({ subject: 'crystal', engine: 'midjourney', style: 'rpg', variant: 1 });
  assert.ok(mj.includes('--ar 1:1'));
  assert.notEqual(mj, mjAlt, 'Regenerate Prompt should vary the output');
});

test('Apple squircle geometry and fisheye warp stay bounded and valid', () => {
  const pts = computeSquirclePoints(1024, 22.5, 64);
  assert.equal(pts.length, 65);
  for (const [x, y] of pts) {
    assert.ok(x >= -0.01 && x <= 1024.01, `x out of bounds: ${x}`);
    assert.ok(y >= -0.01 && y <= 1024.01, `y out of bounds: ${y}`);
  }

  assert.ok(FISHEYE_PRESETS.length >= 5);
  const [fx0, fy0] = warpFisheyeCoord(0.4, 0.3, 0);
  assert.equal(fx0, 0.4);
  assert.equal(fy0, 0.3);
  const [fx1, fy1] = warpFisheyeCoord(0.4, 0.3, 0.68);
  assert.ok(Number.isFinite(fx1) && Number.isFinite(fy1));
  assert.notEqual(fx1, 0.4);
});

test('multi-platform export manifests preserve Xcode, Android, Game UI, and Web specs', () => {
  const contents = buildIosContentsJson();
  assert.equal(contents.images.length, IOS_SPECS.length);
  assert.equal(contents.info.version, 1);
  assert.ok(contents.images.some((i) => i.idiom === 'ios-marketing' && i.size === '1024x1024'));
  assert.ok(contents.images.some((i) => i.idiom === 'iphone' && i.size === '60x60' && i.scale === '3x'));

  const sheet = buildSpritesheetJson('fire-sword');
  assert.equal(Object.keys(sheet.frames).length, GAME_SIZES.length);
  assert.equal(sheet.meta.image, 'spritesheet.png');

  const manifest = buildWebManifestJson('Fire Sword');
  assert.equal(manifest.icons.length, 2);

  assert.ok(ANDROID_SPECS.some((s) => s.path.includes('mipmap-xxxhdpi')));
  assert.ok(WEB_SPECS.some((s) => s.px === 32) && WEB_SPECS.some((s) => s.px === 64) && WEB_SPECS.some((s) => s.px === 128));
  assert.equal(slugifyName('Fire Sword!'), 'fire-sword');

  const sizeIds = new Set(EXPORT_SIZE_PRESETS.map((p) => p.id));
  for (const id of ['web', 'iphone', 'ipad', 'macos', 'android-512', 'custom', 'xcode', 'android-zip', 'game-zip', 'full-zip']) {
    assert.ok(sizeIds.has(id), `missing size preset ${id}`);
  }

  const fmtIds = new Set(EXPORT_FORMATS.map((f) => f.id));
  for (const id of ['png', 'webp', 'ico', 'svg']) {
    assert.ok(fmtIds.has(id), `missing export format ${id}`);
  }

  // Verify editable SVG vector conversion honors colour count with zero raster <image> tags
  const W = 24;
  const H = 24;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const inSquare = x >= 4 && x <= 19 && y >= 4 && y <= 19;
      rgba[i] = inSquare ? 239 : 15;
      rgba[i + 1] = inSquare ? 68 : 23;
      rgba[i + 2] = inSquare ? 68 : 42;
      rgba[i + 3] = 255;
    }
  }
  const svg = vectorizeRgbaToSvg({ rgba, workWidth: W, workHeight: H, outputSize: 256, colorCount: 4, title: 'Test Icon' });
  assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'), 'output must be valid SVG');
  assert.ok(svg.includes('<path '), 'SVG must contain editable vector paths');
  assert.ok(!svg.includes('<image'), 'SVG must not embed raster images');

  // Verify binary ICO header structure
  const ico = buildIcoBuffer([
    { px: 16, bytes: new Uint8Array([137, 80, 78, 71]) },
    { px: 32, bytes: new Uint8Array([137, 80, 78, 71, 13, 10]) },
  ]);
  const dv = new DataView(ico.buffer);
  assert.equal(dv.getUint16(0, true), 0);
  assert.equal(dv.getUint16(2, true), 1); // ICO type
  assert.equal(dv.getUint16(4, true), 2); // 2 images
  assert.equal(dv.getUint8(6), 16);
  assert.equal(dv.getUint8(22), 32);
});

import { getToolById } from '../src/shared/config/tools.js';
import { runAlphaCutoutPixels } from '../src/shared/studio/alphaCutout.js';

test('tool is named App Icon Generator and Alpha Cutout strips solid backgrounds', () => {
  const tool = getToolById('app-icon-generator');
  assert.equal(tool?.name, 'App Icon Generator');

  // Create a 16x16 image: solid dark navy background with a bright crimson 6x6 center square
  const W = 16;
  const H = 16;
  const buf = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const inCenter = x >= 5 && x <= 10 && y >= 5 && y <= 10;
      buf[i] = inCenter ? 239 : 12;
      buf[i + 1] = inCenter ? 68 : 18;
      buf[i + 2] = inCenter ? 68 : 34;
      buf[i + 3] = 255;
    }
  }

  const res = runAlphaCutoutPixels(buf, W, H, { tolerance: 25 });
  assert.ok(res.removedRatio > 0.6, 'border background should be removed');
  assert.equal(res.data[3], 0, 'top-left corner should be transparent');
  assert.ok(res.data[(8 * W + 8) * 4 + 3] > 200, 'center subject should stay opaque');

  // Verify a dark brown sword handle (#3b1d14) stays preserved against a close dark maroon BG (#1a0712)
  const darkBuf = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      const inHandle = x >= 6 && x <= 10 && y >= 5 && y <= 11;
      darkBuf[i] = inHandle ? 0x3b : 0x1a;
      darkBuf[i + 1] = inHandle ? 0x1d : 0x07;
      darkBuf[i + 2] = inHandle ? 0x14 : 0x12;
      darkBuf[i + 3] = 255;
    }
  }
  const darkRes = runAlphaCutoutPixels(darkBuf, W, H, { tolerance: 22 });
  assert.equal(darkRes.data[3], 0, 'dark maroon corner BG should be cut out');
  assert.ok(darkRes.data[(8 * W + 8) * 4 + 3] > 200, 'dark brown handle must stay opaque');

  // Verify enclosed white background pocket trapped under an arm/cape is removed automatically
  // while metallic silver armor highlights stay opaque
  const KW = 24;
  const KH = 24;
  const knightBuf = new Uint8ClampedArray(KW * KH * 4);
  for (let y = 0; y < KH; y += 1) {
    for (let x = 0; x < KW; x += 1) {
      const i = (y * KW + x) * 4;
      // Default: pure white outer BG
      let r = 255, g = 255, b = 255;
      // Knight silhouette ring (dark armor + red cape) enclosing a white pocket at x=9..14, y=9..14
      const inSilhouette = x >= 4 && x <= 19 && y >= 4 && y <= 19;
      const inTrappedPocket = x >= 9 && x <= 14 && y >= 9 && y <= 14;
      const inSilverHighlight = x >= 5 && x <= 7 && y >= 5 && y <= 7;
      if (inSilhouette && !inTrappedPocket) {
        if (inSilverHighlight) { r = 195; g = 200; b = 206; } // metallic highlight
        else if (x > 14) { r = 185; g = 22; b = 28; } // red cape
        else { r = 34; g = 34; b = 38; } // dark armor outline
      }
      knightBuf[i] = r; knightBuf[i + 1] = g; knightBuf[i + 2] = b; knightBuf[i + 3] = 255;
    }
  }
  const knightRes = runAlphaCutoutPixels(knightBuf, KW, KH, { tolerance: 22, removeInteriorHoles: true });
  assert.equal(knightRes.data[3], 0, 'outer white BG should be transparent');
  assert.equal(knightRes.data[(11 * KW + 11) * 4 + 3], 0, 'trapped white pocket under arm must be removed');
  assert.ok(knightRes.data[(6 * KW + 6) * 4 + 3] > 200, 'metallic silver armor highlight must stay opaque');
  assert.ok(knightRes.data[(11 * KW + 17) * 4 + 3] > 200, 'red cape must stay opaque');

  const tourSrc = readFileSync('src/shared/studio/StudioTutorial.js', 'utf8');
  assert.ok(tourSrc.includes("textContent = 'Skip step'"), 'tutorial must allow skipping one step');
  assert.ok(!/textContent\s*=\s*['"]skip all/i.test(tourSrc), 'tutorial must not offer a Skip all button');
});

test('app-icon-generator uses shared/studio components and brand-red accent only', () => {
  const indexSrc = readFileSync('src/tools/app-icon-generator/index.js', 'utf8');
  assert.ok(indexSrc.includes('../../shared/studio/index.js'), 'tool must import shared/studio');
  assert.ok(!indexSrc.includes('<iframe'), 'rebuilt tool must not use iframe');

  const studioCss = readFileSync('src/shared/studio/studio.css', 'utf8');
  assert.ok(studioCss.includes('minmax(0, 4fr) minmax(0, 3fr) minmax(0, 3fr)'), 'studio grid must be 40/30/30');
  assert.ok(!studioCss.includes('#fbbf24'), 'studio CSS must use brand red --accent only (no amber)');
});
