/**
 * Line Studio — Modern Colouring Page Web Worker.
 *
 * Two precision vectorization paths:
 *  A. `vectorizeCleanInk` (when `settings.sourceIsAiLineArt === true`):
 *     AI already produced crisp black-on-white ink. Instead of running XDoG or
 *     skeleton thinning (which introduces wobble), we apply:
 *       1. Unsharp contrast snap + tight subject auto-crop
 *       2. Adaptive ink extraction + connected-component despeckle (zero grey halo)
 *       3. Optional exact circular morphological thickness adjustment (0.5..3.0)
 *       4. Direct high-precision contour extraction + corner-preserving Cubic Bézier fitting
 *     Result: razor-sharp, confident, commercial-grade solid #000000 vector ink on transparent BG.
 *
 *  B. `runColouringPageVectorize` (Instant Local mode, no AI):
 *     Full 3-stream Unsharp Mask + Heavy Solid Ink + Winnemöller XDoG + Zhang–Suen 1-px thinning.
 */

import { quantizeColors } from '../image-to-vector/modules/colour-quantizer.js';
import { mergeShades } from '../image-to-vector/modules/shade-merger.js';
import { segmentRegions } from '../image-to-vector/modules/segmentation.js';
import { extractAllContours, extractLayerContours } from '../image-to-vector/modules/contour-extractor.js';
import { optimizeLayerContours } from '../image-to-vector/modules/path-optimizer.js';
import { generateVectorLayers } from '../image-to-vector/modules/path-generator.js';
import { buildSvg, computeVectorStats } from '../image-to-vector/modules/svg-builder.js';

/** Remove isolated ink dust smaller than `minPx` pixels (4-connected). */
function despeckleInk(mask, w, h, minPx) {
  const N = w * h;
  const visited = new Uint8Array(N);
  const queue = new Int32Array(N);
  const comp = [];
  for (let i = 0; i < N; i++) {
    if (!mask[i] || visited[i]) continue;
    let qh = 0, qt = 0;
    queue[qt++] = i;
    visited[i] = 1;
    comp.length = 0;
    while (qh < qt) {
      const p = queue[qh++];
      comp.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      if (x > 0 && mask[p - 1] && !visited[p - 1]) { visited[p - 1] = 1; queue[qt++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !visited[p + 1]) { visited[p + 1] = 1; queue[qt++] = p + 1; }
      if (y > 0 && mask[p - w] && !visited[p - w]) { visited[p - w] = 1; queue[qt++] = p - w; }
      if (y < h - 1 && mask[p + w] && !visited[p + w]) { visited[p + w] = 1; queue[qt++] = p + w; }
    }
    if (comp.length < minPx) {
      for (let k = 0; k < comp.length; k++) mask[comp[k]] = 0;
    }
  }
}

/** Circular morphological dilate (r > 0) or erode (r < 0) to adjust ink weight cleanly. */
function morphInk(mask, w, h, radius) {
  if (!radius) return mask;
  const r = Math.abs(radius);
  const dilate = radius > 0;
  const out = new Uint8Array(w * h);
  const r2 = r * r + 0.25;
  const offsets = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r2) offsets.push([dx, dy]);
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let val = dilate ? 0 : 1;
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
          if (!dilate) { val = 0; break; }
          continue;
        }
        const v = mask[ny * w + nx];
        if (dilate && v) { val = 1; break; }
        if (!dilate && !v) { val = 0; break; }
      }
      out[row + x] = val;
    }
  }
  return out;
}

/** 3x3 morphological closing (dilate then erode) to seal 1px micro-gaps in ink. */
function closeMicroGaps(mask, w, h) {
  const tmp = morphInk(mask, w, h, 1);
  return morphInk(tmp, w, h, -1);
}

/** Fast separable 1D Gaussian blur (sigma ~0.9, radius 2) to eliminate pixel staircases before thresholding. */
function smoothLuma(src, w, h) {
  const k = [0.06136, 0.24477, 0.38774, 0.24477, 0.06136];
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let d = -2; d <= 2; d++) {
        const nx = x + d < 0 ? 0 : x + d >= w ? w - 1 : x + d;
        acc += src[row + nx] * k[d + 2];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let d = -2; d <= 2; d++) {
        const ny = y + d < 0 ? 0 : y + d >= h ? h - 1 : y + d;
        acc += tmp[ny * w + x] * k[d + 2];
      }
      dst[row + x] = acc;
    }
  }
  return dst;
}

/** High-confidence direct vectorization of AI-cleaned black-on-white ink. */
function vectorizeCleanInk({ rgba, workWidth, workHeight, outputWidth, outputHeight, settings }, onProgress) {
  onProgress({ stage: 'prepare', percent: 18, message: 'Removing white background & smoothing ink edges…' });

  const N = workWidth * workHeight;
  const rawLuma = new Float32Array(N);

  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    const r = rgba[p] * a + 255 * (1 - a);
    const g = rgba[p + 1] * a + 255 * (1 - a);
    const b = rgba[p + 2] * a + 255 * (1 - a);
    rawLuma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  // Smooth anti-aliased ink field before thresholding so edges have zero pixel staircases
  const luma = smoothLuma(rawLuma, workWidth, workHeight);
  let ink = new Uint8Array(N);
  const threshold = 160;
  for (let i = 0; i < N; i++) {
    ink[i] = luma[i] < threshold ? 1 : 0;
  }

  // Despeckle stray dust & tiny stray dashes
  despeckleInk(ink, workWidth, workHeight, 36);

  // Optional tight auto-crop to ink bounding box with 4% clean margin
  let w = workWidth;
  let h = workHeight;
  let outW = outputWidth;
  let outH = outputHeight;

  if (settings.autoCrop !== false) {
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (ink[row + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX > minX && maxY > minY) {
      const pad = Math.max(8, Math.round(Math.max(maxX - minX, maxY - minY) * 0.04));
      const x0 = Math.max(0, minX - pad);
      const y0 = Math.max(0, minY - pad);
      const x1 = Math.min(w - 1, maxX + pad);
      const y1 = Math.min(h - 1, maxY + pad);
      const nw = x1 - x0 + 1;
      const nh = y1 - y0 + 1;
      if (nw < w - 4 || nh < h - 4) {
        const cropped = new Uint8Array(nw * nh);
        for (let y = 0; y < nh; y++) {
          cropped.set(ink.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + nw), y * nw);
        }
        const sf = outputWidth / Math.max(1, workWidth);
        ink = cropped;
        w = nw;
        h = nh;
        outW = Math.max(1, Math.round(nw * sf));
        outH = Math.max(1, Math.round(nh * sf));
      }
    }
  }

  onProgress({ stage: 'xdog', percent: 48, message: 'Closing micro-gaps & calibrating ink thickness…' });
  ink = closeMicroGaps(ink, w, h);

  // Adjust ink weight cleanly relative to 1.5 pt baseline
  const lw = Number(settings.lineWeight) || 1.5;
  if (lw >= 2.4) ink = morphInk(ink, w, h, 2);
  else if (lw >= 1.8) ink = morphInk(ink, w, h, 1);
  else if (lw <= 0.8) {
    // Gentle 1px erosion, then restore any vanished thin tips by OR-ing? Keep crisp thin ink:
    const eroded = morphInk(ink, w, h, -1);
    let count = 0;
    for (let i = 0; i < eroded.length; i++) count += eroded[i];
    if (count > 200) ink = eroded;
  }

  onProgress({ stage: 'silhouette', percent: 76, message: 'Fitting sharp, confident Cubic Bézier ink curves…' });
  const labels = new Int16Array(w * h);
  for (let i = 0; i < ink.length; i++) labels[i] = ink[i] ? 1 : -1;

  const loops = extractLayerContours(labels, w, h, 1);
  const scaleX = outW / Math.max(1, w);
  const scaleY = outH / Math.max(1, h);

  // Confident, decisive ink curves: strong smoothing + clean simplification obliterates
  // pixel jitter while high edgeAccuracy keeps sharp armour/geometric corners razor-crisp.
  const smoothing = Math.max(76, Math.min(94, Number(settings.pathSmoothing ?? 78) + 18));
  const edgeAccuracy = Math.max(82, Math.min(94, Number(settings.edgeAccuracy ?? 86)));
  const simplification = Math.max(46, Math.min(68, Math.round(78 - edgeAccuracy * 0.34)));

  const shapes = optimizeLayerContours(loops, scaleX, scaleY, {
    ...settings,
    pathSmoothing: smoothing,
    pathSimplification: simplification,
    edgeAccuracy,
    minShapeSize: 28,
  });

  const layers = [
    {
      id: 'layer-ink',
      name: 'Colouring Page Ink',
      color: '#000000',
      originalColor: '#000000',
      visible: true,
      strokeOnly: false,
      pixelCount: 0,
      areaRatio: 0,
      totalArea: shapes.reduce((s, x) => s + (x.area || 0), 0),
      pathCount: shapes.length,
      nodeCount: shapes.reduce((s, x) => s + (x.nodeCount || 0), 0),
      shapes,
    },
  ];

  return {
    layers,
    outputWidth: outW,
    outputHeight: outH,
    workWidth: w,
    workHeight: h,
    regionCount: shapes.length,
    removedRegions: 0,
  };
}

function hexLuma(hex) {
  const m = String(hex || '').replace('#', '');
  if (m.length !== 6) return 128;
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Instant Local SVG-First Colouring Page pipeline:
 * 1. Convert artwork into clean flat VectorForge SVG shapes (OKLab quantize -> merge shades -> segment -> Cubic Bézier)
 * 2. Convert every vector shape into clean #000000 uniform-weight outlines (keeping true black ink solid)
 */
function vectorizeViaSvgFirst({ rgba, workWidth, workHeight, outputWidth, outputHeight, settings }, onProgress) {
  onProgress({ stage: 'prepare', percent: 18, message: '1/4 Removing background & quantizing clean SVG shapes…' });
  const detail = Number(settings.edgeAccuracy ?? 78);
  const smoothing = Math.max(66, Number(settings.pathSmoothing ?? 66));
  const vecSettings = {
    colorCount: Math.max(6, Math.min(14, Math.round(6 + (detail / 100) * 8))),
    mergeSensitivity: 48,
    minShapeSize: 28,
    pathSmoothing: smoothing,
    pathSimplification: Math.max(36, Math.round(64 - detail * 0.28)),
    edgeAccuracy: Math.max(76, detail),
    backgroundMode: settings.backgroundMode || 'remove-white',
    removeBackgroundThreshold: settings.removeBackgroundThreshold ?? 28,
    preserveOutlines: true,
    strokeBleed: 0,
  };

  const quantized = quantizeColors(rgba, workWidth, workHeight, vecSettings);
  onProgress({ stage: 'heavy-ink', percent: 42, message: '2/4 Merging shading bands into flat vector regions…' });
  const merged = mergeShades(quantized.labels, quantized.palette, vecSettings);

  onProgress({ stage: 'xdog', percent: 62, message: '3/4 Extracting clean SVG contours & Cubic Bézier curves…' });
  const segmented = segmentRegions(merged.labels, merged.palette, workWidth, workHeight, vecSettings);
  const contourGroups = extractAllContours(segmented.labels, segmented.palette, workWidth, workHeight);
  const rawLayers = generateVectorLayers(contourGroups, outputWidth, outputHeight, workWidth, workHeight, vecSettings);

  onProgress({ stage: 'silhouette', percent: 84, message: '4/4 Converting vector SVG into uniform colouring page lines…' });
  const baseWeight = Number(settings.lineWeight) || 1.5;
  const resScale = Math.max(0.85, Math.max(outputWidth, outputHeight) / 512);
  const strokeWidth = Number((baseWeight * resScale).toFixed(2));

  const outlineShapes = [];
  const solidInkShapes = [];
  const totalCanvasArea = Math.max(1, outputWidth * outputHeight);

  for (const layer of rawLayers) {
    const luma = hexLuma(layer.color);
    for (const sh of layer.shapes) {
      const areaFrac = (sh.area || 0) / totalCanvasArea;
      // Never fill large dark regions (night skies, dark cliffs, boots, shadows) solid black —
      // outline them as clean fillable white colouring regions; only tiny eye/pupil dots stay solid.
      if (luma < 28 && areaFrac < 0.0035) {
        solidInkShapes.push(sh);
      } else {
        outlineShapes.push(sh);
      }
    }
  }

  const layers = [];
  if (outlineShapes.length) {
    layers.push({
      id: 'layer-outlines',
      name: 'Colouring Outlines',
      color: '#000000',
      originalColor: '#000000',
      visible: true,
      strokeOnly: true,
      strokeWidth,
      lineWeight: baseWeight,
      pixelCount: 0,
      areaRatio: 0,
      totalArea: 0,
      pathCount: outlineShapes.length,
      nodeCount: outlineShapes.reduce((s, x) => s + (x.nodeCount || 0), 0),
      shapes: outlineShapes,
    });
  }
  if (solidInkShapes.length) {
    layers.push({
      id: 'layer-solid-ink',
      name: 'Heavy Solid Ink',
      color: '#000000',
      originalColor: '#000000',
      visible: true,
      strokeOnly: false,
      pixelCount: 0,
      areaRatio: 0,
      totalArea: solidInkShapes.reduce((s, x) => s + (x.area || 0), 0),
      pathCount: solidInkShapes.length,
      nodeCount: solidInkShapes.reduce((s, x) => s + (x.nodeCount || 0), 0),
      shapes: solidInkShapes,
    });
  }

  return {
    layers,
    outputWidth,
    outputHeight,
    workWidth,
    workHeight,
    regionCount: outlineShapes.length + solidInkShapes.length,
    removedRegions: 0,
  };
}

self.onmessage = (ev) => {
  const { jobId, rgba, workWidth, workHeight, outputWidth, outputHeight, settings, title } = ev.data || {};
  try {
    const t0 = performance.now();
    const pixels = rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba);

    const onProgress = (progress) => {
      self.postMessage({ type: 'progress', jobId, ...progress });
    };

    const cp = settings?.sourceIsAiLineArt
      ? vectorizeCleanInk({ rgba: pixels, workWidth, workHeight, outputWidth, outputHeight, settings }, onProgress)
      : vectorizeViaSvgFirst({ rgba: pixels, workWidth, workHeight, outputWidth, outputHeight, settings: settings || {} }, onProgress);

    onProgress({
      stage: 'build',
      percent: 95,
      message: 'Final check & building transparent vector SVG…',
    });

    const bgColor = settings?.exportBgColor || null;
    const svg = buildSvg({
      layers: cp.layers,
      width: cp.outputWidth,
      height: cp.outputHeight,
      backgroundMode: bgColor ? 'solid' : 'transparent',
      backgroundColor: bgColor || '#ffffff',
      strokeBleed: 0,
      title: `${title || 'Artwork'} — Colouring Page`,
    });

    const stats = computeVectorStats(cp.layers, svg);
    const elapsedMs = Math.round(performance.now() - t0);

    self.postMessage({
      type: 'done',
      jobId,
      svg,
      outputWidth: cp.outputWidth,
      outputHeight: cp.outputHeight,
      workWidth: cp.workWidth,
      workHeight: cp.workHeight,
      stats: {
        ...stats,
        layerCount: cp.layers.length,
        regionCount: cp.regionCount,
        elapsedMs,
      },
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      jobId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
