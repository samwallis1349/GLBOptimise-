import JSZip from 'jszip';
import {
  AutoSliceSettings,
  CutoutSettings,
  ExportOptions,
  GridSettings,
  KeyColor,
  ProcessStats,
  SliceMode,
  SpriteFrame,
} from '../types/cutout';

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function createKeyColor(r: number, g: number, b: number, seedX?: number, seedY?: number): KeyColor {
  return {
    id: `${r}-${g}-${b}-${Math.random().toString(36).slice(2, 7)}`,
    r,
    g,
    b,
    hex: rgbToHex(r, g, b),
    seedX,
    seedY,
  };
}

/**
 * Perceptually weighted Euclidean RGB color distance normalized to [0, 255].
 */
function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Weighted luminance-aware Euclidean distance scaled to 0..255
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db);
}

/**
 * Samples the 4 corners and perimeter midpoints to find the dominant background color.
 */
export function detectDominantBorderColor(imageData: ImageData): KeyColor {
  const { width, height, data } = imageData;
  const sampleCoords: [number, number][] = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
    [0, Math.floor(height / 2)],
    [width - 1, Math.floor(height / 2)],
    [Math.min(2, width - 1), Math.min(2, height - 1)],
    [Math.max(0, width - 3), Math.min(2, height - 1)],
    [Math.min(2, width - 1), Math.max(0, height - 3)],
    [Math.max(0, width - 3), Math.max(0, height - 3)],
  ];

  // Quantize into 16-step buckets to find the most frequent border hue
  const buckets = new Map<string, { count: number; sumR: number; sumG: number; sumB: number; sx: number; sy: number }>();

  for (const [x, y] of sampleCoords) {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 20) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b, sx: x, sy: y });
    }
  }

  let best: { count: number; sumR: number; sumG: number; sumB: number; sx: number; sy: number } | null = null;
  for (const b of buckets.values()) {
    if (!best || b.count > best.count) best = b;
  }

  if (!best) {
    return createKeyColor(255, 255, 255, 0, 0);
  }

  return createKeyColor(
    Math.round(best.sumR / best.count),
    Math.round(best.sumG / best.count),
    Math.round(best.sumB / best.count),
    best.sx,
    best.sy
  );
}

/**
 * Main local pixel processor: computes alpha cutout, choke/erode, spill decontamination,
 * and composites manual brush mask overrides.
 */
export function processCutout(
  source: ImageData,
  settings: CutoutSettings,
  manualMask: Int8Array | null
): { output: ImageData; stats: ProcessStats } {
  const start = performance.now();
  const { width, height, data } = source;
  const totalPixels = width * height;
  const outData = new Uint8ClampedArray(data);
  const keyColors = settings.keyColors.length > 0 ? settings.keyColors : [detectDominantBorderColor(source)];
  const tolerance = settings.tolerance;
  const softness = Math.max(0, settings.softness);
  const hardCut = tolerance;
  const softEnd = tolerance + softness;

  // Store computed alpha [0..255] before choke/manual overrides
  const alphaBuf = new Uint8Array(totalPixels);
  // Store index of closest key color for spill decontamination
  const closestKeyIdx = new Uint8Array(totalPixels);

  // Precompute per-pixel minimum distance to active key colors
  const minDist = new Float32Array(totalPixels);
  const keyCount = keyColors.length;

  for (let p = 0; p < totalPixels; p++) {
    const idx = p * 4;
    const origA = data[idx + 3];
    if (origA === 0) {
      minDist[p] = 0;
      alphaBuf[p] = 0;
      continue;
    }
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    let bestD = 999;
    let bestK = 0;
    for (let k = 0; k < keyCount; k++) {
      const kc = keyColors[k];
      const d = colorDistance(r, g, b, kc.r, kc.g, kc.b);
      if (d < bestD) {
        bestD = d;
        bestK = k;
      }
    }
    minDist[p] = bestD;
    closestKeyIdx[p] = bestK;
    alphaBuf[p] = origA;
  }

  if (settings.mode === 'contiguous' || settings.mode === 'auto-corners') {
    // Iterative BFS flood fill from all perimeter pixels (plus any explicit seed clicks)
    const visited = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let qHead = 0;
    let qTail = 0;

    const tryEnqueue = (x: number, y: number) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return;
      const p = y * width + x;
      if (visited[p]) return;
      if (minDist[p] <= softEnd || data[p * 4 + 3] < 16) {
        visited[p] = 1;
        queue[qTail++] = p;
      }
    };

    // Seed entire perimeter
    for (let x = 0; x < width; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      tryEnqueue(0, y);
      tryEnqueue(width - 1, y);
    }

    // Seed explicit user click points in contiguous mode
    if (settings.mode === 'contiguous') {
      for (const kc of keyColors) {
        if (typeof kc.seedX === 'number' && typeof kc.seedY === 'number') {
          tryEnqueue(kc.seedX, kc.seedY);
        }
      }
    }

    while (qHead < qTail) {
      const p = queue[qHead++];
      const d = minDist[p];
      const origA = data[p * 4 + 3];

      if (d <= hardCut || origA === 0) {
        alphaBuf[p] = 0;
      } else if (softness > 0 && d < softEnd) {
        const factor = (d - hardCut) / softness;
        // Smoothstep ramp for natural anti-aliased edge
        const smooth = factor * factor * (3 - 2 * factor);
        alphaBuf[p] = Math.round(origA * smooth);
      }

      // Only expand flood fill through pixels that are fairly close to background
      // so feathering doesn't leak through soft edges into the interior
      if (d <= hardCut + softness * 0.45 || origA < 16) {
        const x = p % width;
        const y = (p - x) / width;
        if (x > 0) tryEnqueue(x - 1, y);
        if (x < width - 1) tryEnqueue(x + 1, y);
        if (y > 0) tryEnqueue(x, y - 1);
        if (y < height - 1) tryEnqueue(x, y + 1);
      }
    }
  } else if (settings.mode === 'global') {
    for (let p = 0; p < totalPixels; p++) {
      const origA = data[p * 4 + 3];
      if (origA === 0) {
        alphaBuf[p] = 0;
        continue;
      }
      const d = minDist[p];
      if (d <= hardCut) {
        alphaBuf[p] = 0;
      } else if (softness > 0 && d < softEnd) {
        const t = (d - hardCut) / softness;
        const smooth = t * t * (3 - 2 * t);
        alphaBuf[p] = Math.round(origA * smooth);
      }
    }
  } else if (settings.mode === 'chroma-matte') {
    // Soft luminance + chromaticity matte ideal for solid/paper/green studio backgrounds
    const effectiveSoft = Math.max(softness, 12);
    const matteEnd = hardCut + effectiveSoft;
    for (let p = 0; p < totalPixels; p++) {
      const origA = data[p * 4 + 3];
      if (origA === 0) {
        alphaBuf[p] = 0;
        continue;
      }
      const d = minDist[p];
      if (d <= hardCut * 0.85) {
        alphaBuf[p] = 0;
      } else if (d < matteEnd) {
        const t = Math.max(0, Math.min(1, (d - hardCut * 0.85) / (matteEnd - hardCut * 0.85)));
        alphaBuf[p] = Math.round(origA * t);
      }
    }
  }

  // Optional invert mask
  if (settings.invertMask) {
    for (let p = 0; p < totalPixels; p++) {
      const origA = data[p * 4 + 3];
      if (origA === 0) continue;
      alphaBuf[p] = 255 - alphaBuf[p];
    }
  }

  // Optional morphological choke (erode < 0, dilate > 0)
  if (settings.choke !== 0) {
    const passes = Math.min(3, Math.abs(Math.round(settings.choke)));
    const isErode = settings.choke < 0;
    let srcA = alphaBuf;
    let dstA = new Uint8Array(totalPixels);

    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < height; y++) {
        const yOff = y * width;
        for (let x = 0; x < width; x++) {
          const p = yOff + x;
          let extreme = srcA[p];
          // 4-connected neighborhood for crisp 1px edge shaving
          if (x > 0) {
            const v = srcA[p - 1];
            if (isErode ? v < extreme : v > extreme) extreme = v;
          }
          if (x < width - 1) {
            const v = srcA[p + 1];
            if (isErode ? v < extreme : v > extreme) extreme = v;
          }
          if (y > 0) {
            const v = srcA[p - width];
            if (isErode ? v < extreme : v > extreme) extreme = v;
          }
          if (y < height - 1) {
            const v = srcA[p + width];
            if (isErode ? v < extreme : v > extreme) extreme = v;
          }
          dstA[p] = extreme;
        }
      }
      if (pass < passes - 1) {
        const tmp = srcA;
        srcA = dstA;
        dstA = tmp;
      }
    }
    alphaBuf.set(dstA);
  }

  // Alpha dust cutoff
  if (settings.alphaCutoff > 0) {
    const cut = settings.alphaCutoff;
    for (let p = 0; p < totalPixels; p++) {
      if (alphaBuf[p] <= cut) alphaBuf[p] = 0;
    }
  }

  // Apply manual brush mask overrides (-1 erase, +1 restore)
  if (manualMask && manualMask.length === totalPixels) {
    for (let p = 0; p < totalPixels; p++) {
      const m = manualMask[p];
      if (m === -1) {
        alphaBuf[p] = 0;
      } else if (m === 1) {
        alphaBuf[p] = data[p * 4 + 3];
      }
    }
  }

  // Spill suppression / color decontamination for semi-transparent & boundary pixels
  const decontamStrength = Math.max(0, Math.min(1, settings.decontaminate / 100));

  let transparentPixels = 0;
  let opaquePixels = 0;
  let semiTransparentPixels = 0;

  for (let p = 0; p < totalPixels; p++) {
    const idx = p * 4;
    const a = alphaBuf[p];
    outData[idx + 3] = a;

    if (a === 0) {
      transparentPixels++;
      continue;
    }

    if (a === 255) {
      opaquePixels++;
    } else {
      semiTransparentPixels++;
    }

    // Decontaminate pixels near the alpha boundary or semi-transparent pixels
    if (decontamStrength > 0 && a < 252) {
      const kc = keyColors[closestKeyIdx[p]];
      const alphaNorm = Math.max(0.18, a / 255);
      // Un-mix background key color contribution: C_fg = (C - (1 - a) * C_bg) / a
      const unmixedR = (outData[idx] - (1 - alphaNorm) * kc.r) / alphaNorm;
      const unmixedG = (outData[idx + 1] - (1 - alphaNorm) * kc.g) / alphaNorm;
      const unmixedB = (outData[idx + 2] - (1 - alphaNorm) * kc.b) / alphaNorm;

      outData[idx] = Math.max(0, Math.min(255, Math.round(outData[idx] + (unmixedR - outData[idx]) * decontamStrength)));
      outData[idx + 1] = Math.max(
        0,
        Math.min(255, Math.round(outData[idx + 1] + (unmixedG - outData[idx + 1]) * decontamStrength))
      );
      outData[idx + 2] = Math.max(
        0,
        Math.min(255, Math.round(outData[idx + 2] + (unmixedB - outData[idx + 2]) * decontamStrength))
      );
    } else if (decontamStrength > 0.25 && a === 255) {
      // Also check 1px opaque edge neighbors that touch transparent pixels to pull away background halo
      const x = p % width;
      const y = (p - x) / width;
      const touchesTransparent =
        (x > 0 && alphaBuf[p - 1] < 60) ||
        (x < width - 1 && alphaBuf[p + 1] < 60) ||
        (y > 0 && alphaBuf[p - width] < 60) ||
        (y < height - 1 && alphaBuf[p + width] < 60);

      if (touchesTransparent) {
        const d = minDist[p];
        if (d < softEnd + 45) {
          const kc = keyColors[closestKeyIdx[p]];
          const weight = decontamStrength * 0.45 * (1 - d / (softEnd + 45));
          // Sample average of interior opaque neighbors if available
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let count = 0;
          const neighbors = [p - 1, p + 1, p - width, p + width];
          for (const np of neighbors) {
            if (np >= 0 && np < totalPixels && alphaBuf[np] === 255 && minDist[np] > d + 10) {
              const ni = np * 4;
              sumR += data[ni];
              sumG += data[ni + 1];
              sumB += data[ni + 2];
              count++;
            }
          }
          if (count > 0) {
            const avgR = sumR / count;
            const avgG = sumG / count;
            const avgB = sumB / count;
            outData[idx] = Math.round(outData[idx] * (1 - weight) + avgR * weight);
            outData[idx + 1] = Math.round(outData[idx + 1] * (1 - weight) + avgG * weight);
            outData[idx + 2] = Math.round(outData[idx + 2] * (1 - weight) + avgB * weight);
          } else {
            // Pull slightly away from key color
            const push = weight * 0.6;
            outData[idx] = Math.max(0, Math.min(255, Math.round(outData[idx] + (outData[idx] - kc.r) * push)));
            outData[idx + 1] = Math.max(0, Math.min(255, Math.round(outData[idx + 1] + (outData[idx + 1] - kc.g) * push)));
            outData[idx + 2] = Math.max(0, Math.min(255, Math.round(outData[idx + 2] + (outData[idx + 2] - kc.b) * push)));
          }
        }
      }
    }
  }

  return {
    output: new ImageData(outData, width, height),
    stats: {
      totalPixels,
      transparentPixels,
      opaquePixels,
      semiTransparentPixels,
      transparentRatio: totalPixels > 0 ? transparentPixels / totalPixels : 0,
      processTimeMs: Math.round(performance.now() - start),
    },
  };
}

/**
 * Generates an Alpha Matte B&W preview or a Fringe Diagnostic red-highlight preview.
 */
export function buildDiagnosticImageData(processed: ImageData, kind: 'alpha' | 'fringe'): ImageData {
  const { width, height, data } = processed;
  const out = new Uint8ClampedArray(data.length);

  if (kind === 'alpha') {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      out[i] = a;
      out[i + 1] = a;
      out[i + 2] = a;
      out[i + 3] = 255;
    }
  } else {
    // Fringe diagnostic: highlight semi-transparent halo pixels in bright crimson
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) {
        out[i] = 0;
        out[i + 1] = 0;
        out[i + 2] = 0;
        out[i + 3] = 0;
      } else if (a < 245) {
        // Semi-transparent edge pixel
        out[i] = 239;
        out[i + 1] = 68;
        out[i + 2] = 68;
        out[i + 3] = Math.max(150, a);
      } else {
        out[i] = data[i];
        out[i + 1] = data[i + 1];
        out[i + 2] = data[i + 2];
        out[i + 3] = 255;
      }
    }
  }

  return new ImageData(out, width, height);
}

/**
 * Computes tight non-transparent bounding box inside a rectangular sub-region.
 */
function findTightBounds(
  imageData: ImageData,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  alphaThreshold: number
): { x: number; y: number; width: number; height: number; pixelCount: number } | null {
  const { width, height, data } = imageData;
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(width, Math.ceil(rx + rw));
  const y1 = Math.min(height, Math.ceil(ry + rh));

  let minX = x1;
  let minY = y1;
  let maxX = -1;
  let maxY = -1;
  let count = 0;

  for (let y = y0; y < y1; y++) {
    const row = y * width;
    for (let x = x0; x < x1; x++) {
      if (data[(row + x) * 4 + 3] >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
  }

  if (count === 0 || maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    pixelCount: count,
  };
}

/**
 * Slices a processed sprite sheet into individual SpriteFrame bounding boxes.
 */
export function detectSpriteFrames(
  processed: ImageData,
  sliceMode: SliceMode,
  grid: GridSettings,
  auto: AutoSliceSettings,
  prevIncludedMap?: Map<string, boolean>
): SpriteFrame[] {
  const { width, height, data } = processed;

  if (sliceMode === 'single') {
    const tight = findTightBounds(processed, 0, 0, width, height, Math.max(1, auto.alphaThreshold));
    if (!tight) return [];
    const pad = auto.padding;
    const x = Math.max(0, tight.x - pad);
    const y = Math.max(0, tight.y - pad);
    const x2 = Math.min(width, tight.x + tight.width + pad);
    const y2 = Math.min(height, tight.y + tight.height + pad);
    return [
      {
        id: 'frame-0',
        index: 0,
        name: 'cutout_01',
        x,
        y,
        width: x2 - x,
        height: y2 - y,
        pixelCount: tight.pixelCount,
        included: prevIncludedMap?.get('frame-0') ?? true,
      },
    ];
  }

  if (sliceMode === 'grid') {
    const cols = Math.max(1, Math.min(32, Math.round(grid.cols)));
    const rows = Math.max(1, Math.min(32, Math.round(grid.rows)));
    const availW = Math.max(1, width - grid.marginX * 2 - grid.spacingX * (cols - 1));
    const availH = Math.max(1, height - grid.marginY * 2 - grid.spacingY * (rows - 1));
    const cellW = availW / cols;
    const cellH = availH / rows;

    const frames: SpriteFrame[] = [];
    let frameNum = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = Math.round(grid.marginX + c * (cellW + grid.spacingX));
        const cy = Math.round(grid.marginY + r * (cellH + grid.spacingY));
        const cw = Math.max(1, Math.round(cellW));
        const ch = Math.max(1, Math.round(cellH));

        const tight = findTightBounds(processed, cx, cy, cw, ch, 8);
        if (grid.skipEmpty && !tight) continue;

        const id = `grid-${r}-${c}`;
        const box = grid.trimCells && tight ? tight : { x: cx, y: cy, width: cw, height: ch, pixelCount: tight?.pixelCount ?? 0 };
        frames.push({
          id,
          index: frameNum,
          name: `frame_${String(frameNum + 1).padStart(2, '0')}`,
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          pixelCount: box.pixelCount,
          included: prevIncludedMap?.get(id) ?? true,
        });
        frameNum++;
      }
    }

    return frames;
  }

  // Auto-detect connected islands via iterative BFS
  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const threshold = Math.max(1, auto.alphaThreshold);

  interface RawBox {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    pixelCount: number;
  }

  const rawBoxes: RawBox[] = [];

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const startP = rowOff + x;
      if (visited[startP]) continue;
      if (data[startP * 4 + 3] < threshold) continue;

      let qHead = 0;
      let qTail = 0;
      visited[startP] = 1;
      queue[qTail++] = startP;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let pixelCount = 0;

      while (qHead < qTail) {
        const p = queue[qHead++];
        const px = p % width;
        const py = (p - px) / width;
        pixelCount++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        // 8-connected neighbors
        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= height) continue;
          const nRow = ny * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = px + dx;
            if (nx < 0 || nx >= width) continue;
            const np = nRow + nx;
            if (!visited[np] && data[np * 4 + 3] >= threshold) {
              visited[np] = 1;
              queue[qTail++] = np;
            }
          }
        }
      }

      if (pixelCount >= Math.max(1, auto.minArea)) {
        rawBoxes.push({ minX, minY, maxX, maxY, pixelCount });
      }
    }
  }

  // Merge nearby boxes within mergeGap pixels (iterative fixed-point pass)
  const gap = Math.max(0, auto.mergeGap);
  let merged = rawBoxes;
  if (gap > 0 && merged.length > 1) {
    let changed = true;
    let safety = 0;
    while (changed && safety < 20) {
      changed = false;
      safety++;
      const next: RawBox[] = [];
      const used = new Uint8Array(merged.length);

      for (let i = 0; i < merged.length; i++) {
        if (used[i]) continue;
        let a = { ...merged[i] };
        used[i] = 1;

        for (let j = i + 1; j < merged.length; j++) {
          if (used[j]) continue;
          const b = merged[j];
          const overlapX = a.minX - gap <= b.maxX && a.maxX + gap >= b.minX;
          const overlapY = a.minY - gap <= b.maxY && a.maxY + gap >= b.minY;
          if (overlapX && overlapY) {
            a.minX = Math.min(a.minX, b.minX);
            a.minY = Math.min(a.minY, b.minY);
            a.maxX = Math.max(a.maxX, b.maxX);
            a.maxY = Math.max(a.maxY, b.maxY);
            a.pixelCount += b.pixelCount;
            used[j] = 1;
            changed = true;
          }
        }
        next.push(a);
      }
      merged = next;
    }
  }

  // Sort in natural reading order: group into rows by vertical center overlap, then sort left-to-right
  merged.sort((a, b) => a.minY - b.minY);
  const rows: RawBox[][] = [];
  for (const box of merged) {
    const centerY = (box.minY + box.maxY) / 2;
    let placed = false;
    for (const row of rows) {
      const ref = row[0];
      if (centerY >= ref.minY && centerY <= ref.maxY) {
        row.push(box);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push([box]);
  }
  const ordered: RawBox[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.minX - b.minX);
    ordered.push(...row);
  }

  const pad = Math.max(0, auto.padding);
  return ordered.map((b, i) => {
    const x = Math.max(0, b.minX - pad);
    const y = Math.max(0, b.minY - pad);
    const x2 = Math.min(width, b.maxX + 1 + pad);
    const y2 = Math.min(height, b.maxY + 1 + pad);
    const id = `island-${i}`;
    return {
      id,
      index: i,
      name: `sprite_${String(i + 1).padStart(2, '0')}`,
      x,
      y,
      width: x2 - x,
      height: y2 - y,
      pixelCount: b.pixelCount,
      included: prevIncludedMap?.get(id) ?? true,
    };
  });
}

/**
 * Renders a single SpriteFrame onto an offscreen canvas, optionally centered into uniform cell dimensions.
 */
export function renderFrameCanvas(
  processedCanvas: HTMLCanvasElement,
  frame: SpriteFrame,
  uniformSize?: { width: number; height: number } | null,
  extraPadding = 0
): HTMLCanvasElement {
  const outW = (uniformSize ? uniformSize.width : frame.width) + extraPadding * 2;
  const outH = (uniformSize ? uniformSize.height : frame.height) + extraPadding * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(outW));
  canvas.height = Math.max(1, Math.round(outH));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const dx = uniformSize ? Math.floor((uniformSize.width - frame.width) / 2) + extraPadding : extraPadding;
  const dy = uniformSize ? Math.floor((uniformSize.height - frame.height) / 2) + extraPadding : extraPadding;

  ctx.drawImage(processedCanvas, frame.x, frame.y, frame.width, frame.height, dx, dy, frame.width, frame.height);
  return canvas;
}

/**
 * Builds a re-packed uniform sprite sheet + JSON atlas metadata from included frames.
 */
export function buildPackedSpriteSheet(
  processedCanvas: HTMLCanvasElement,
  frames: SpriteFrame[],
  options: ExportOptions
): { canvas: HTMLCanvasElement; atlasJson: string } {
  const active = frames.filter((f) => f.included);
  const cols = Math.max(1, Math.min(active.length || 1, options.packColumns));
  const rows = Math.max(1, Math.ceil(active.length / cols));
  const spacing = Math.max(0, options.packSpacing);
  const pad = Math.max(0, options.padSize);

  const maxW = active.reduce((m, f) => Math.max(m, f.width), 1) + pad * 2;
  const maxH = active.reduce((m, f) => Math.max(m, f.height), 1) + pad * 2;

  const sheetW = cols * maxW + Math.max(0, cols - 1) * spacing;
  const sheetH = rows * maxH + Math.max(0, rows - 1) * spacing;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, sheetW);
  canvas.height = Math.max(1, sheetH);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const atlasFrames: Record<
    string,
    {
      frame: { x: number; y: number; w: number; h: number };
      spriteSourceSize: { x: number; y: number; w: number; h: number };
      sourceSize: { w: number; h: number };
    }
  > = {};

  active.forEach((f, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = col * (maxW + spacing);
    const cellY = row * (maxH + spacing);
    const offsetX = Math.floor((maxW - f.width) / 2);
    const offsetY = Math.floor((maxH - f.height) / 2);

    ctx.drawImage(
      processedCanvas,
      f.x,
      f.y,
      f.width,
      f.height,
      cellX + offsetX,
      cellY + offsetY,
      f.width,
      f.height
    );

    const key = `${options.prefix || 'frame'}_${String(idx + 1).padStart(2, '0')}.png`;
    atlasFrames[key] = {
      frame: { x: cellX, y: cellY, w: maxW, h: maxH },
      spriteSourceSize: { x: offsetX, y: offsetY, w: f.width, h: f.height },
      sourceSize: { w: maxW, h: maxH },
    };
  });

  const atlas = {
    frames: atlasFrames,
    meta: {
      app: 'SpriteSheet Forge',
      format: 'RGBA8888',
      size: { w: canvas.width, h: canvas.height },
      frameSize: { w: maxW, h: maxH },
      frameCount: active.length,
      columns: cols,
      rows,
    },
  };

  return { canvas, atlasJson: JSON.stringify(atlas, null, 2) };
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG blob.'));
    }, 'image/png');
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates and downloads a ZIP archive containing all included frames (+ optional sheet & atlas).
 */
export async function downloadFramesAsZip(
  processedCanvas: HTMLCanvasElement,
  frames: SpriteFrame[],
  options: ExportOptions
): Promise<number> {
  const active = frames.filter((f) => f.included);
  if (active.length === 0) return 0;

  const zip = new JSZip();
  const folder = zip.folder('frames');
  const maxW = active.reduce((m, f) => Math.max(m, f.width), 1);
  const maxH = active.reduce((m, f) => Math.max(m, f.height), 1);
  const uniformSize = options.normalizeUniformSize ? { width: maxW, height: maxH } : null;
  const prefix = (options.prefix || 'frame').replace(/[^a-zA-Z0-9_-]/g, '_');

  for (let i = 0; i < active.length; i++) {
    const f = active[i];
    const fc = renderFrameCanvas(processedCanvas, f, uniformSize, options.padSize);
    const blob = await canvasToBlob(fc);
    folder?.file(`${prefix}_${String(i + 1).padStart(2, '0')}.png`, blob);
  }

  if (options.includeSheetInZip || options.includeAtlasInZip) {
    const { canvas: sheetCanvas, atlasJson } = buildPackedSpriteSheet(processedCanvas, active, options);
    if (options.includeSheetInZip) {
      const sheetBlob = await canvasToBlob(sheetCanvas);
      zip.file(`${prefix}_sheet.png`, sheetBlob);
    }
    if (options.includeAtlasInZip) {
      zip.file(`${prefix}_atlas.json`, atlasJson);
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `${prefix}_cutout_bundle.zip`);
  return active.length;
}
