import JSZip from 'jszip';
import { renderStyledIcon } from './renderer.js';
import { runVectorizePipeline } from '../image-to-vector/modules/processing-worker.js';

/**
 * Multi-platform icon exporter — preserves the exact Xcode AppIcon.appiconset,
 * Android mipmaps, Game UI spritesheet + JSON, Web favicons + site.webmanifest,
 * plus single/multi-format PNG, WebP, and binary ICO exports.
 */

export const IOS_SPECS = [
  { idiom: 'iphone', size: '20x20', scale: '2x', px: 40, file: 'icon-20@2x.png' },
  { idiom: 'iphone', size: '20x20', scale: '3x', px: 60, file: 'icon-20@3x.png' },
  { idiom: 'iphone', size: '29x29', scale: '2x', px: 58, file: 'icon-29@2x.png' },
  { idiom: 'iphone', size: '29x29', scale: '3x', px: 87, file: 'icon-29@3x.png' },
  { idiom: 'iphone', size: '40x40', scale: '2x', px: 80, file: 'icon-40@2x.png' },
  { idiom: 'iphone', size: '40x40', scale: '3x', px: 120, file: 'icon-40@3x.png' },
  { idiom: 'iphone', size: '60x60', scale: '2x', px: 120, file: 'icon-60@2x.png' },
  { idiom: 'iphone', size: '60x60', scale: '3x', px: 180, file: 'icon-60@3x.png' },
  { idiom: 'ipad', size: '20x20', scale: '1x', px: 20, file: 'icon-20.png' },
  { idiom: 'ipad', size: '20x20', scale: '2x', px: 40, file: 'icon-20@2x-ipad.png' },
  { idiom: 'ipad', size: '29x29', scale: '1x', px: 29, file: 'icon-29.png' },
  { idiom: 'ipad', size: '29x29', scale: '2x', px: 58, file: 'icon-29@2x-ipad.png' },
  { idiom: 'ipad', size: '40x40', scale: '1x', px: 40, file: 'icon-40.png' },
  { idiom: 'ipad', size: '40x40', scale: '2x', px: 80, file: 'icon-40@2x-ipad.png' },
  { idiom: 'ipad', size: '76x76', scale: '1x', px: 76, file: 'icon-76.png' },
  { idiom: 'ipad', size: '76x76', scale: '2x', px: 152, file: 'icon-76@2x.png' },
  { idiom: 'ipad', size: '83.5x83.5', scale: '2x', px: 167, file: 'icon-83.5@2x.png' },
  { idiom: 'ios-marketing', size: '1024x1024', scale: '1x', px: 1024, file: 'icon-1024.png' },
  { idiom: 'mac', size: '16x16', scale: '1x', px: 16, file: 'mac-16.png' },
  { idiom: 'mac', size: '16x16', scale: '2x', px: 32, file: 'mac-16@2x.png' },
  { idiom: 'mac', size: '32x32', scale: '1x', px: 32, file: 'mac-32.png' },
  { idiom: 'mac', size: '32x32', scale: '2x', px: 64, file: 'mac-32@2x.png' },
  { idiom: 'mac', size: '128x128', scale: '1x', px: 128, file: 'mac-128.png' },
  { idiom: 'mac', size: '128x128', scale: '2x', px: 256, file: 'mac-128@2x.png' },
  { idiom: 'mac', size: '256x256', scale: '1x', px: 256, file: 'mac-256.png' },
  { idiom: 'mac', size: '256x256', scale: '2x', px: 512, file: 'mac-256@2x.png' },
  { idiom: 'mac', size: '512x512', scale: '1x', px: 512, file: 'mac-512.png' },
  { idiom: 'mac', size: '512x512', scale: '2x', px: 1024, file: 'mac-512@2x.png' },
];

export const ANDROID_SPECS = [
  { path: 'res/mipmap-mdpi/ic_launcher.png', px: 48 },
  { path: 'res/mipmap-hdpi/ic_launcher.png', px: 72 },
  { path: 'res/mipmap-xhdpi/ic_launcher.png', px: 96 },
  { path: 'res/mipmap-xxhdpi/ic_launcher.png', px: 144 },
  { path: 'res/mipmap-xxxhdpi/ic_launcher.png', px: 192 },
  { path: 'playstore-512x512.png', px: 512 },
];

export const GAME_SIZES = [512, 256, 128, 64, 32];

export const WEB_SPECS = [
  { file: 'favicon-16x16.png', px: 16 },
  { file: 'favicon-32x32.png', px: 32 },
  { file: 'favicon-48x48.png', px: 48 },
  { file: 'favicon-64x64.png', px: 64 },
  { file: 'icon-128x128.png', px: 128 },
  { file: 'apple-touch-icon-180x180.png', px: 180 },
  { file: 'android-chrome-192x192.png', px: 192 },
  { file: 'android-chrome-512x512.png', px: 512 },
];

export const EXPORT_FORMATS = [
  { id: 'png', label: 'PNG', mime: 'image/png', ext: 'png' },
  { id: 'webp', label: 'WebP', mime: 'image/webp', ext: 'webp' },
  { id: 'ico', label: 'ICO', mime: 'image/x-icon', ext: 'ico' },
  { id: 'svg', label: 'SVG', mime: 'image/svg+xml', ext: 'svg' },
];

export const EXPORT_SIZE_PRESETS = [
  { id: 'web', label: 'Web 32/64/128', summary: '32 · 64 · 128 px + ICO · ZIP', kind: 'web-pack' },
  { id: 'iphone', label: 'iPhone 180', summary: '180 × 180 px', px: 180, kind: 'single' },
  { id: 'ipad', label: 'iPad 167', summary: '167 × 167 px', px: 167, kind: 'single' },
  { id: 'macos', label: 'macOS 1024', summary: '1024 × 1024 px', px: 1024, kind: 'single' },
  { id: 'android-512', label: 'Android 512', summary: '512 × 512 px', px: 512, kind: 'single' },
  { id: 'custom', label: 'Custom', summary: 'Custom px', px: 512, kind: 'custom' },
  { id: 'xcode', label: 'Xcode (28)', summary: 'AppIcon.appiconset + Contents.json · ZIP', kind: 'xcode-zip' },
  { id: 'android-zip', label: 'Android (6)', summary: 'mipmap-mdpi..xxxhdpi + 512 · ZIP', kind: 'android-zip' },
  { id: 'game-zip', label: 'Game UI (6)', summary: 'spritesheet.png + JSON + 512..32 · ZIP', kind: 'game-zip' },
  { id: 'full-zip', label: 'Full Pack (48)', summary: 'iOS + Android + Game + Web + ICO · ZIP', kind: 'full-zip' },
];

export function buildIosContentsJson() {
  return {
    images: IOS_SPECS.map((s) => ({
      filename: s.file,
      idiom: s.idiom,
      scale: s.scale,
      size: s.size,
    })),
    info: { author: 'AssetBench App Icon Generator', version: 1 },
  };
}

export function buildSpritesheetJson(iconName = 'app-icon') {
  const frames = {};
  let x = 0;
  for (const s of GAME_SIZES) {
    frames[`${iconName}_${s}x${s}.png`] = {
      frame: { x, y: 0, w: s, h: s },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s, h: s },
      sourceSize: { w: s, h: s },
    };
    x += s + 8;
  }
  return {
    frames,
    meta: {
      app: 'AssetBench App Icon Generator',
      version: '1.0',
      image: 'spritesheet.png',
      format: 'RGBA8888',
      size: { w: x - 8, h: 512 },
      scale: '1',
    },
  };
}

export function buildWebManifestJson(appName = 'App Icon') {
  return {
    name: appName,
    short_name: appName,
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    theme_color: '#060a13',
    background_color: '#060a13',
    display: 'standalone',
  };
}

/**
 * Encodes one or more PNG byte arrays into a valid Windows/Web .ico binary container.
 * Uses standard PNG-in-ICO frames (supported by every modern browser, Windows, and macOS).
 */
export function buildIcoBuffer(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const totalBytes = headerSize + entries.reduce((sum, e) => sum + e.bytes.byteLength, 0);
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);

  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type 1 = ICO
  view.setUint16(4, count, true);

  let offset = headerSize;
  entries.forEach((entry, i) => {
    const dir = 6 + i * 16;
    const dim = entry.px >= 256 ? 0 : entry.px;
    view.setUint8(dir + 0, dim);
    view.setUint8(dir + 1, dim);
    view.setUint8(dir + 2, 0); // palette
    view.setUint8(dir + 3, 0); // reserved
    view.setUint16(dir + 4, 1, true); // planes
    view.setUint16(dir + 6, 32, true); // bpp
    view.setUint32(dir + 8, entry.bytes.byteLength, true);
    view.setUint32(dir + 12, offset, true);
    out.set(entry.bytes, offset);
    offset += entry.bytes.byteLength;
  });

  return out;
}

function canvasToBlob(canvas, mime = 'image/png', quality = 0.94) {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), mime, quality));
}

function renderResizedBlob(masterCanvas, px, mime = 'image/png') {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(masterCanvas, 0, 0, px, px);
  return canvasToBlob(c, mime);
}

async function buildIcoBlobFromMaster(masterCanvas, sizes = [16, 32, 48, 64, 128, 256]) {
  const entries = [];
  for (const px of sizes) {
    const clamped = Math.max(16, Math.min(256, px));
    const blob = await renderResizedBlob(masterCanvas, clamped, 'image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    entries.push({ px: clamped, bytes });
  }
  return new Blob([buildIcoBuffer(entries)], { type: 'image/x-icon' });
}

function renderSpritesheetCanvas(masterCanvas) {
  const totalW = GAME_SIZES.reduce((sum, s) => sum + s + 8, 0) - 8;
  const sheet = document.createElement('canvas');
  sheet.width = totalW;
  sheet.height = 512;
  const ctx = sheet.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  let x = 0;
  for (const s of GAME_SIZES) {
    ctx.drawImage(masterCanvas, x, 0, s, s);
    x += s + 8;
  }
  return sheet;
}

/**
 * Triggers a standard `<a download>` click so AssetBench's DownloadGate
 * automatically handles free-download counting and Paywall enforcement.
 */
export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function slugifyName(name = 'app-icon') {
  return (
    String(name || 'app-icon')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'app-icon'
  );
}

/**
 * Vectorizes an RGBA pixel buffer into clean, editable SVG markup with an exact colour count
 * using AssetBench's VectorForge OKLab quantizer + Cubic Bézier contour pipeline.
 */
export function vectorizeRgbaToSvg({
  rgba,
  workWidth,
  workHeight,
  outputSize = 512,
  colorCount = 12,
  title = 'AssetBench Icon',
}) {
  const clampedColors = Math.max(2, Math.min(32, Math.round(Number(colorCount) || 12)));
  const outDim = Math.max(16, Math.min(2048, Math.round(Number(outputSize) || 512)));
  const result = runVectorizePipeline({
    rgba,
    workWidth,
    workHeight,
    outputWidth: outDim,
    outputHeight: outDim,
    title,
    settings: {
      autoPalette: false,
      colorCount: clampedColors,
      backgroundMode: 'transparent',
      strokeBleed: 0.35,
      smoothness: 0.45,
      simplification: 1.0,
      minRegionArea: 4,
      shadeMergeThreshold: 10,
      protectOutlines: true,
    },
  });
  return result.svg;
}

export function vectorizeCanvasToSvg(
  masterCanvas,
  { colorCount = 12, outputSize = 512, workDim = 256, title = 'AssetBench Icon' } = {}
) {
  const dim = Math.max(64, Math.min(384, Math.round(Number(workDim) || 256)));
  const work = document.createElement('canvas');
  work.width = dim;
  work.height = dim;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(masterCanvas, 0, 0, dim, dim);
  const { data } = ctx.getImageData(0, 0, dim, dim);
  return vectorizeRgbaToSvg({
    rgba: data,
    workWidth: dim,
    workHeight: dim,
    outputSize,
    colorCount,
    title,
  });
}

export async function exportIconSelection({
  sourceCanvas,
  config,
  presetId = 'iphone',
  formatId = 'png',
  customSize = 512,
  svgColors = 12,
  itemName = 'app-icon',
}) {
  const slug = slugifyName(itemName);
  const master = document.createElement('canvas');
  master.width = 1024;
  master.height = 1024;
  renderStyledIcon(master, sourceCanvas, config, { includeMarginShadow: false });

  const preset = EXPORT_SIZE_PRESETS.find((p) => p.id === presetId) || EXPORT_SIZE_PRESETS[1];

  // Single image exports: iPhone 180, iPad 167, macOS 1024, Android 512, Custom (in PNG / WebP / ICO / SVG)
  if (preset.kind === 'single' || preset.kind === 'custom') {
    const px =
      preset.kind === 'custom'
        ? Math.max(16, Math.min(2048, Math.round(Number(customSize) || 512)))
        : preset.px;

    if (formatId === 'svg') {
      const svgText = vectorizeCanvasToSvg(master, {
        colorCount: svgColors,
        outputSize: px,
        title: itemName,
      });
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const filename = `${slug}-${px}x${px}-${Math.round(svgColors)}c.svg`;
      triggerDownload(blob, filename);
      return { filename, count: 1 };
    }

    if (formatId === 'ico') {
      const icoSizes = px <= 256 ? [16, 32, 48, Math.min(256, px)] : [16, 32, 48, 64, 128, 256];
      const uniqueSizes = [...new Set(icoSizes)].sort((a, b) => a - b);
      const blob = await buildIcoBlobFromMaster(master, uniqueSizes);
      const filename = `${slug}-${px}x${px}.ico`;
      triggerDownload(blob, filename);
      return { filename, count: 1 };
    }

    const fmt = EXPORT_FORMATS.find((f) => f.id === formatId) || EXPORT_FORMATS[0];
    const blob = await renderResizedBlob(master, px, fmt.mime);
    const filename = `${slug}-${px}x${px}.${fmt.ext}`;
    triggerDownload(blob, filename);
    return { filename, count: 1 };
  }

  const zip = new JSZip();

  // Web 32 / 64 / 128 + favicon.ico + site.webmanifest
  if (presetId === 'web') {
    for (const px of [16, 32, 48, 64, 128, 180, 192, 512]) {
      zip.file(`web/${slug}-${px}x${px}.png`, await renderResizedBlob(master, px, 'image/png'));
    }
    zip.file('web/favicon.ico', await buildIcoBlobFromMaster(master, [16, 32, 48, 64]));
    zip.file('web/site.webmanifest', JSON.stringify(buildWebManifestJson(itemName), null, 2));
    const blob = await zip.generateAsync({ type: 'blob' });
    const filename = `${slug}-web-icons.zip`;
    triggerDownload(blob, filename);
    return { filename, count: 10 };
  }

  const iosOpaqueMaster = document.createElement('canvas');
  iosOpaqueMaster.width = 1024;
  iosOpaqueMaster.height = 1024;
  renderStyledIcon(iosOpaqueMaster, sourceCanvas, { ...config, shape: 'square' }, { includeMarginShadow: false });

  // Xcode AppIcon.appiconset only
  if (presetId === 'xcode') {
    const iosFolder = zip.folder('AppIcon.appiconset');
    for (const spec of IOS_SPECS) {
      const src = spec.idiom === 'mac' ? master : iosOpaqueMaster;
      iosFolder.file(spec.file, await renderResizedBlob(src, spec.px));
    }
    iosFolder.file('Contents.json', JSON.stringify(buildIosContentsJson(), null, 2));
    const blob = await zip.generateAsync({ type: 'blob' });
    const filename = `${slug}-AppIcon.appiconset.zip`;
    triggerDownload(blob, filename);
    return { filename, count: IOS_SPECS.length + 1 };
  }

  // Android mipmaps only
  if (presetId === 'android-zip') {
    for (const spec of ANDROID_SPECS) {
      zip.file(spec.path, await renderResizedBlob(master, spec.px));
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const filename = `${slug}-android-mipmaps.zip`;
    triggerDownload(blob, filename);
    return { filename, count: ANDROID_SPECS.length };
  }

  // Game UI spritesheet + inventory icons
  if (presetId === 'game-zip') {
    const sheetCanvas = renderSpritesheetCanvas(master);
    zip.file('spritesheet.png', await canvasToBlob(sheetCanvas));
    zip.file('spritesheet.json', JSON.stringify(buildSpritesheetJson(slug), null, 2));
    for (const px of GAME_SIZES) {
      zip.file(`inventory/${slug}_${px}x${px}.png`, await renderResizedBlob(master, px));
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const filename = `${slug}-game-ui-sprites.zip`;
    triggerDownload(blob, filename);
    return { filename, count: GAME_SIZES.length + 2 };
  }

  // Full multi-platform ZIP (Xcode AppIcon.appiconset + Android mipmaps + Game UI spritesheet + Web + favicon.ico)
  const iosFolder = zip.folder('ios/AppIcon.appiconset');
  for (const spec of IOS_SPECS) {
    const src = spec.idiom === 'mac' ? master : iosOpaqueMaster;
    iosFolder.file(spec.file, await renderResizedBlob(src, spec.px));
  }
  iosFolder.file('Contents.json', JSON.stringify(buildIosContentsJson(), null, 2));

  const androidFolder = zip.folder('android');
  for (const spec of ANDROID_SPECS) {
    androidFolder.file(spec.path, await renderResizedBlob(master, spec.px));
  }

  const gameFolder = zip.folder('game-ui');
  const sheetCanvas = renderSpritesheetCanvas(master);
  gameFolder.file('spritesheet.png', await canvasToBlob(sheetCanvas));
  gameFolder.file('spritesheet.json', JSON.stringify(buildSpritesheetJson(slug), null, 2));
  for (const px of GAME_SIZES) {
    gameFolder.file(`inventory/${slug}_${px}x${px}.png`, await renderResizedBlob(master, px));
  }

  const webFolder = zip.folder('web');
  for (const spec of WEB_SPECS) {
    webFolder.file(spec.file, await renderResizedBlob(master, spec.px));
  }
  webFolder.file('favicon.ico', await buildIcoBlobFromMaster(master, [16, 32, 48, 64]));
  webFolder.file('site.webmanifest', JSON.stringify(buildWebManifestJson(itemName), null, 2));

  zip.file('master-1024x1024.png', await canvasToBlob(master));
  zip.file('master-1024x1024.webp', await canvasToBlob(master, 'image/webp'));
  zip.file(
    'README.txt',
    [
      `AssetBench iOS App Icon Generator — ${itemName}`,
      '================================================',
      '1. ios/AppIcon.appiconset  -> Drag directly into Xcode Assets.xcassets',
      '2. android/res/mipmap-*    -> Copy into Android Studio app/src/main/res/',
      '3. game-ui/                -> Unity / Godot spritesheet.png + spritesheet.json + inventory PNGs',
      '4. web/                    -> Favicons + favicon.ico + apple-touch-icon + site.webmanifest',
      '5. master-1024x1024.png/webp -> Full-resolution 1024x1024 master assets',
    ].join('\n')
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${slug}-complete-icon-pack.zip`;
  triggerDownload(blob, filename);
  return { filename, count: IOS_SPECS.length + ANDROID_SPECS.length + GAME_SIZES.length + WEB_SPECS.length + 7 };
}

/**
 * Combines 2+ icon canvases side-by-side into a single horizontal sheet canvas (2-in-1 / N-in-1 image).
 */
export function buildCombinedSheetCanvas(masterCanvases, px = 512, gap = 0) {
  const n = Math.max(1, masterCanvases.length);
  const cell = Math.max(16, Math.min(2048, Math.round(Number(px) || 512)));
  const sheet = document.createElement('canvas');
  sheet.width = cell * n + gap * (n - 1);
  sheet.height = cell;
  const ctx = sheet.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    masterCanvases.forEach((c, idx) => {
      ctx.drawImage(c, idx * (cell + gap), 0, cell, cell);
    });
  }
  return sheet;
}

/**
 * Exports 2 or more saved icons together inside ONE single file:
 * - combineMode === 'sheet': downloads 1 combined PNG or WebP file containing all icons side-by-side
 * - combineMode === 'zip': downloads 1 ZIP archive containing every icon in the chosen size/format + combined sheet + manifest.json
 */
export async function exportMultiIconSet({
  items,
  combineMode = 'zip',
  formatId = 'png',
  customSize = 512,
  svgColors = 12,
}) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const px = Math.max(16, Math.min(2048, Math.round(Number(customSize) || 512)));
  const n = items.length;
  const masters = items.map((item) => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    renderStyledIcon(c, item.sourceCanvas, item.config, { includeMarginShadow: false });
    return { name: item.name, slug: slugifyName(item.name), canvas: c };
  });

  if (combineMode === 'sheet') {
    if (formatId === 'svg') {
      const innerGroups = masters
        .map((m, idx) => {
          const singleSvg = vectorizeCanvasToSvg(m.canvas, {
            colorCount: svgColors,
            outputSize: px,
            title: m.name,
          });
          const body = singleSvg
            .replace(/^[\s\S]*?<svg[^>]*>/i, '')
            .replace(/<\/svg>\s*$/i, '')
            .replace(/<title>[\s\S]*?<\/title>/i, '');
          return `  <g id="icon-${idx + 1}-${m.slug}" transform="translate(${idx * px}, 0)">\n${body}\n  </g>`;
        })
        .join('\n');
      const combinedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${px * n} ${px}" width="${px * n}" height="${px}" shape-rendering="geometricPrecision">\n${innerGroups}\n</svg>`;
      const blob = new Blob([combinedSvg], { type: 'image/svg+xml;charset=utf-8' });
      const filename = `icons-${n}-in-1-${px}px-${Math.round(svgColors)}c.svg`;
      triggerDownload(blob, filename);
      return { filename, count: n };
    }
    const fmt = formatId === 'webp' ? EXPORT_FORMATS[1] : EXPORT_FORMATS[0];
    const sheet = buildCombinedSheetCanvas(masters.map((m) => m.canvas), px, 0);
    const blob = await canvasToBlob(sheet, fmt.mime);
    const filename = `icons-${n}-in-1-${px}px.${fmt.ext}`;
    triggerDownload(blob, filename);
    return { filename, count: n };
  }

  const zip = new JSZip();
  const fmt = EXPORT_FORMATS.find((f) => f.id === formatId) || EXPORT_FORMATS[0];
  const manifestEntries = [];

  for (let i = 0; i < masters.length; i += 1) {
    const m = masters[i];
    const prefix = String(i + 1).padStart(2, '0');
    if (formatId === 'svg') {
      const file = `${prefix}-${m.slug}-${px}x${px}-${Math.round(svgColors)}c.svg`;
      const svgText = vectorizeCanvasToSvg(m.canvas, {
        colorCount: svgColors,
        outputSize: px,
        title: m.name,
      });
      zip.file(file, svgText);
      manifestEntries.push({ index: i + 1, name: m.name, file, size: px, format: 'svg', colors: Math.round(svgColors) });
    } else if (formatId === 'ico') {
      const icoSizes = px <= 256 ? [16, 32, 48, Math.min(256, px)] : [16, 32, 48, 64, 128, 256];
      const uniqueSizes = [...new Set(icoSizes)].sort((a, b) => a - b);
      const file = `${prefix}-${m.slug}-${px}x${px}.ico`;
      zip.file(file, await buildIcoBlobFromMaster(m.canvas, uniqueSizes));
      manifestEntries.push({ index: i + 1, name: m.name, file, size: px, format: 'ico' });
    } else {
      const file = `${prefix}-${m.slug}-${px}x${px}.${fmt.ext}`;
      zip.file(file, await renderResizedBlob(m.canvas, px, fmt.mime));
      manifestEntries.push({ index: i + 1, name: m.name, file, size: px, format: fmt.ext });
    }
  }

  // Also include the combined N-in-1 sheet inside the ZIP for convenience
  const combinedSheet = buildCombinedSheetCanvas(masters.map((m) => m.canvas), Math.min(px, 512), 0);
  zip.file(`combined-${n}-in-1-sheet.png`, await canvasToBlob(combinedSheet, 'image/png'));
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        generator: 'AssetBench App Icon Generator',
        bundle: `${n}-in-1`,
        pixelSize: px,
        format: fmt.ext,
        icons: manifestEntries,
      },
      null,
      2
    )
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `icons-${n}-in-1-${px}px.zip`;
  triggerDownload(blob, filename);
  return { filename, count: n };
}
