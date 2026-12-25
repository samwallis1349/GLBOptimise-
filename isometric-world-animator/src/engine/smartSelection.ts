import { DetectedRegion, EffectPatch, HoverTargetInfo, PatchKind } from '../types/animator';

export interface PixelSampler {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface FloodFillResult {
  alphaMask: Uint8Array;
  edgePoints: Array<{ u: number; v: number }>;
  pixelCount: number;
  coveragePct: number;
  width: number;
  height: number;
  bounds: { minU: number; minV: number; maxU: number; maxV: number };
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2);
  return Math.min(d, 360 - d);
}

/**
 * Builds an offscreen pixel buffer once per loaded map for sub-millisecond
 * hover classification and edge-aware region-growing flood fills.
 */
export function createPixelSampler(img: HTMLImageElement, maxWidth = 384): PixelSampler {
  const srcW = img.naturalWidth || img.width || 1280;
  const srcH = img.naturalHeight || img.height || 720;
  const scale = Math.min(1, maxWidth / Math.max(srcW, srcH));
  const width = Math.max(64, Math.round(srcW * scale));
  const height = Math.max(48, Math.round(srcH * scale));

  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  return { width, height, data };
}

/**
 * Inspects a normalized map point (u, v) using both AI-detected regions AND local
 * color/luminance/contrast features to decide what the user is pointing at.
 */
export function classifyPointOnMap(
  sampler: PixelSampler,
  u: number,
  v: number,
  detectedRegions: DetectedRegion[]
): HoverTargetInfo {
  const { width, height, data } = sampler;
  const px = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
  const py = Math.max(0, Math.min(height - 1, Math.floor(v * height)));

  // Sample 3x3 average + brightest pixel in a 5x5 window (great for small lanterns/torches/windows!)
  let avgR = 0, avgG = 0, avgB = 0, count = 0;
  let maxVal = 0, brightR = 0, brightG = 0, brightB = 0;
  let brightHue = 0, brightSat = 0;

  for (let dy = -2; dy <= 2; dy++) {
    const yy = py + dy;
    if (yy < 0 || yy >= height) continue;
    for (let dx = -2; dx <= 2; dx++) {
      const xx = px + dx;
      if (xx < 0 || xx >= width) continue;
      const idx = (yy * width + xx) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const [h, s, val] = rgbToHsv(r, g, b);
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
        avgR += r;
        avgG += g;
        avgB += b;
        count++;
      }
      if (val > maxVal) {
        maxVal = val;
        brightR = r;
        brightG = g;
        brightB = b;
        brightHue = h;
        brightSat = s;
      }
    }
  }

  avgR /= Math.max(1, count);
  avgG /= Math.max(1, count);
  avgB /= Math.max(1, count);
  const [hue, sat, val] = rgbToHsv(avgR, avgG, avgB);
  const sampledHex = rgbToHex(brightR || avgR, brightG || avgG, brightB || avgB);

  // 1. Check tight AI hotspot regions first (lanterns, torches, windows, chimneys, waterfalls)
  let tightMatch: DetectedRegion | null = null;
  let tightArea = Infinity;
  for (const reg of detectedRegions) {
    if (['lanterns', 'windows', 'chimneys', 'waterfall'].includes(reg.category)) {
      const padX = Math.max(0.028, reg.rx * 1.25);
      const padY = Math.max(0.028, reg.ry * 1.25);
      if (Math.abs(u - reg.cx) <= padX && Math.abs(v - reg.cy) <= padY) {
        const area = reg.rx * reg.ry;
        if (area < tightArea) {
          tightArea = area;
          tightMatch = reg;
        }
      }
    }
  }

  if (tightMatch) {
    if (tightMatch.category === 'lanterns') {
      const isCyanMagic = brightHue >= 165 && brightHue <= 220 && brightSat > 0.35;
      return {
        u,
        v,
        detectedKind: isCyanMagic ? 'magic' : 'torch',
        label: tightMatch.label || (isCyanMagic ? 'Glowing Crystal / Light' : 'Lantern / Torch'),
        actionHint: isCyanMagic
          ? 'Click to add glowing crystal aura'
          : 'Click to add fire & warm lantern glow',
        sampledHex: tightMatch.sampledHex || sampledHex,
      };
    }
    if (tightMatch.category === 'windows') {
      return {
        u,
        v,
        detectedKind: 'window',
        label: tightMatch.label || 'Building Window',
        actionHint: 'Click to illuminate window',
        sampledHex: '#FFBA52',
      };
    }
    if (tightMatch.category === 'chimneys') {
      return {
        u,
        v,
        detectedKind: 'smoke',
        label: tightMatch.label || 'Chimney / Vent',
        actionHint: 'Click to add rising smoke plume',
        sampledHex: '#D6D4CC',
      };
    }
    if (tightMatch.category === 'waterfall') {
      return {
        u,
        v,
        detectedKind: 'waterfall',
        label: tightMatch.label || 'Waterfall Cascade',
        actionHint: 'Click to trace & animate waterfall',
        sampledHex: '#7CE8FF',
      };
    }
  }

  // 2. Pixel-level intelligent classification (works instantaneously on ANY uploaded map!)
  // Glowing cyan crystal / magic light spot
  if (maxVal > 0.78 && brightHue >= 170 && brightHue <= 212 && brightSat >= 0.42 && v > 0.14) {
    // Distinguish bright cyan crystal point vs large waterfall
    let brightNeighbors = 0;
    for (let dy = -6; dy <= 6; dy += 2) {
      for (let dx = -6; dx <= 6; dx += 2) {
        const xx = Math.max(0, Math.min(width - 1, px + dx));
        const yy = Math.max(0, Math.min(height - 1, py + dy));
        const idx = (yy * width + xx) * 4;
        const [, ns, nv] = rgbToHsv(data[idx], data[idx + 1], data[idx + 2]);
        if (nv > 0.72 && ns < 0.45) brightNeighbors++;
      }
    }
    if (brightNeighbors > 18) {
      return {
        u,
        v,
        detectedKind: 'waterfall',
        label: 'Waterfall',
        actionHint: 'Click to trace waterfall & animate cascade',
        sampledHex: '#8AE8FF',
      };
    }
    return {
      u,
      v,
      detectedKind: 'magic',
      label: 'Glowing Light / Crystal',
      actionHint: 'Click to add pulsing light glow or fire',
      sampledHex: rgbToHex(brightR, brightG, brightB),
    };
  }

  // Warm torch / lantern / window glow spot
  if (maxVal > 0.7 && brightHue >= 14 && brightHue <= 54 && brightSat >= 0.48 && v > 0.1) {
    return {
      u,
      v,
      detectedKind: 'torch',
      label: 'Torch / Warm Light',
      actionHint: 'Click to add flickering fire & warm glow',
      sampledHex: rgbToHex(brightR, brightG, brightB),
    };
  }

  // Waterfall white-cyan foam
  if (v > 0.08 && v < 0.75 && val > 0.74 && sat < 0.42 && (hue >= 175 && hue <= 225 || sat < 0.14)) {
    return {
      u,
      v,
      detectedKind: 'waterfall',
      label: 'Waterfall / Foam',
      actionHint: 'Click to animate waterfall cascade',
      sampledHex: '#9CEBFF',
    };
  }

  // Sky horizon band at top
  if (v < 0.14 && ((hue >= 180 && hue <= 265) || (hue <= 45 && sat > 0.18))) {
    return {
      u,
      v,
      detectedKind: 'sky',
      label: 'Sky Horizon',
      actionHint: 'Click to animate sky & drifting clouds',
      sampledHex,
    };
  }

  // Water body (blue / teal / turquoise)
  if (v > 0.08 && hue >= 165 && hue <= 236 && sat >= 0.2 && val >= 0.14) {
    return {
      u,
      v,
      detectedKind: 'water',
      label: 'Water',
      actionHint: 'Click to detect water edges & animate ripples',
      sampledHex,
    };
  }

  // Trees & foliage (greens / olives / forest pines)
  if (hue >= 62 && hue <= 160 && sat >= 0.2 && val >= 0.1 && val <= 0.82) {
    return {
      u,
      v,
      detectedKind: 'wind',
      label: 'Trees & Foliage',
      actionHint: 'Click to detect canopy & add wind sway',
      sampledHex,
    };
  }

  // Default: Structures / Ground — clicking drops a customizable patch (smoke, fire, light, etc.)
  return {
    u,
    v,
    detectedKind: 'smoke',
    label: 'Structure / Ground',
    actionHint: 'Click to place Fire, Smoke, Light, or Wind patch here',
    sampledHex,
  };
}

/**
 * Real BFS edge-aware region-growing flood fill ("Magic Wand") that starts at (u, v)
 * and traces the exact connected water body or tree canopy right up to rock/bridge edges,
 * also extracting perimeter shoreline edge points for visual feedback!
 */
export function smartFloodFillRegion(
  sampler: PixelSampler,
  u: number,
  v: number,
  mode: 'water' | 'waterfall' | 'foliage'
): FloodFillResult {
  const { width, height, data } = sampler;
  const startX = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
  const startY = Math.max(0, Math.min(height - 1, Math.floor(v * height)));

  const startIdx = (startY * width + startX) * 4;
  const [seedH, seedS, seedV] = rgbToHsv(data[startIdx], data[startIdx + 1], data[startIdx + 2]);

  const total = width * height;
  const visited = new Uint8Array(total);
  const alphaMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const matchesPixel = (idx4: number, y: number): boolean => {
    const r = data[idx4];
    const g = data[idx4 + 1];
    const b = data[idx4 + 2];
    const [h, s, val] = rgbToHsv(r, g, b);

    if (mode === 'water') {
      if (y / height < 0.06) return false;
      // Accept connected water shades (deep teal to cyan highlights & white sea foam touching water)
      const isWaterHue = h >= 162 && h <= 238 && s >= 0.16 && val >= 0.1;
      const isWaterFoam = s < 0.36 && val > 0.62 && b >= r * 0.92;
      const closeToSeed = hueDistance(h, seedH) < 34 && Math.abs(val - seedV) < 0.48;
      return isWaterHue || (isWaterFoam && closeToSeed);
    }

    if (mode === 'waterfall') {
      const isFoam = (val > 0.56 && s < 0.55 && b >= r * 0.88) || (h >= 175 && h <= 228 && val > 0.48);
      return isFoam && Math.abs(y - startY) < height * 0.48;
    }

    // foliage / trees
    const isGreen = h >= 58 && h <= 162 && s >= 0.16 && val >= 0.08 && val <= 0.86;
    const closeSeed = hueDistance(h, seedH) < 42 && Math.abs(s - seedS) < 0.55;
    return isGreen && closeSeed;
  };

  const startPos = startY * width + startX;
  visited[startPos] = 1;
  alphaMask[startPos] = 255;
  queue[tail++] = startPos;

  let minX = startX, maxX = startX, minY = startY, maxY = startY;
  let pixelCount = 0;
  const maxPixels = mode === 'water' ? Math.round(total * 0.65) : Math.round(total * 0.28);

  while (head < tail && pixelCount < maxPixels) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    pixelCount++;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    // 4-neighbor expansion stops crisply at dark outlines, rocks, and bridges!
    const neighbors = [
      x > 0 ? pos - 1 : -1,
      x + 1 < width ? pos + 1 : -1,
      y > 0 ? pos - width : -1,
      y + 1 < height ? pos + width : -1,
    ];

    for (let n = 0; n < 4; n++) {
      const np = neighbors[n];
      if (np < 0 || visited[np]) continue;
      visited[np] = 1;
      const ny = (np / width) | 0;
      if (matchesPixel(np * 4, ny)) {
        alphaMask[np] = 255;
        queue[tail++] = np;
      }
    }
  }

  // Gentle 1px morphological closing to fill tiny specular glint pinholes inside water/trees
  const closed = new Uint8Array(alphaMask);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (alphaMask[p] === 0) {
        const countN =
          (alphaMask[p - 1] > 0 ? 1 : 0) +
          (alphaMask[p + 1] > 0 ? 1 : 0) +
          (alphaMask[p - width] > 0 ? 1 : 0) +
          (alphaMask[p + width] > 0 ? 1 : 0);
        if (countN >= 3) closed[p] = 240;
      }
    }
  }

  // Extract boundary shoreline/canopy edge points for visual outline flash
  const edgePoints: Array<{ u: number; v: number }> = [];
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const p = y * width + x;
      if (closed[p] > 128) {
        if (
          closed[p - 1] === 0 ||
          closed[p + 1] === 0 ||
          closed[p - width] === 0 ||
          closed[p + width] === 0
        ) {
          edgePoints.push({ u: x / width, v: y / height });
        }
      }
    }
  }

  return {
    alphaMask: closed,
    edgePoints,
    pixelCount,
    coveragePct: Math.round((pixelCount / total) * 1000) / 10,
    width,
    height,
    bounds: {
      minU: minX / width,
      minV: minY / height,
      maxU: maxX / width,
      maxV: maxY / height,
    },
  };
}

/**
 * Automatically finds individual high-contrast glowing light/torch/crystal centroids
 * on the map while rejecting broad sunlit water glints and waterfalls.
 */
export function extractPointHotspots(sampler: PixelSampler): EffectPatch[] {
  const { width, height, data } = sampler;
  const visited = new Uint8Array(width * height);
  const patches: EffectPatch[] = [];

  const getLuma = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(width - 1, x));
    const cy = Math.max(0, Math.min(height - 1, y));
    const idx = (cy * width + cx) * 4;
    return (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
  };

  const isLocalPeak = (x: number, y: number, centerV: number, kind: PatchKind): boolean => {
    // Sample a ring 7px away — a true lamp/torch/crystal stands out against darker surroundings,
    // whereas bright river foam or sunlit water reflections are surrounded by similarly bright water!
    const r = 7;
    const ringOffsets: Array<[number, number]> = [
      [-r, 0], [r, 0], [0, -r], [0, r],
      [-5, -5], [5, -5], [-5, 5], [5, 5],
    ];
    let ringSum = 0;
    let blueWaterNeighbors = 0;
    for (const [dx, dy] of ringOffsets) {
      const nx = Math.max(0, Math.min(width - 1, x + dx));
      const ny = Math.max(0, Math.min(height - 1, y + dy));
      ringSum += getLuma(nx, ny);
      const nIdx = (ny * width + nx) * 4;
      const [nh, ns, nv] = rgbToHsv(data[nIdx], data[nIdx + 1], data[nIdx + 2]);
      if (nh >= 165 && nh <= 230 && ns > 0.25 && nv > 0.28) {
        blueWaterNeighbors++;
      }
    }
    const ringAvg = ringSum / ringOffsets.length;
    // Reject cyan spots floating in the middle of open water (glints/reflections)
    if (kind === 'magic' && blueWaterNeighbors >= 5) return false;
    return centerV - ringAvg > 0.22;
  };

  const classifyHotspot = (idx: number, yn: number): PatchKind | null => {
    if (yn < 0.08) return null;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const [h, s, v] = rgbToHsv(r, g, b);
    // Bright cyan glowing crystals / arcane beacons (very high luminance + crisp saturation)
    if (v > 0.88 && h >= 182 && h <= 204 && s >= 0.58) return 'magic';
    // Warm amber torches / street lanterns
    if (v > 0.84 && h >= 20 && h <= 46 && s >= 0.58) return 'lantern';
    return null;
  };

  for (let y = 4; y < height - 4; y += 2) {
    const yn = y / height;
    for (let x = 4; x < width - 4; x += 2) {
      const pos = y * width + x;
      if (visited[pos]) continue;
      const kind = classifyHotspot(pos * 4, yn);
      if (!kind) continue;

      const q = [pos];
      visited[pos] = 1;
      let sumX = 0, sumY = 0, cnt = 0;
      let sumR = 0, sumG = 0, sumB = 0;

      while (q.length > 0 && cnt < 110) {
        const p = q.pop()!;
        const cx = p % width;
        const cy = (p - cx) / width;
        sumX += cx;
        sumY += cy;
        sumR += data[p * 4];
        sumG += data[p * 4 + 1];
        sumB += data[p * 4 + 2];
        cnt++;

        const ns = [p - 1, p + 1, p - width, p + width];
        for (const np of ns) {
          if (np < 0 || np >= width * height || visited[np]) continue;
          const ny = (np / width) | 0;
          if (classifyHotspot(np * 4, ny / height) === kind) {
            visited[np] = 1;
            q.push(np);
          }
        }
      }

      // Only accept compact high-contrast point light sources (4..75 px)
      if (cnt >= 4 && cnt <= 75) {
        const meanX = Math.round(sumX / cnt);
        const meanY = Math.round(sumY / cnt);
        const centerV = Math.max(sumR / cnt, sumG / cnt, sumB / cnt) / 255;
        if (!isLocalPeak(meanX, meanY, centerV, kind)) continue;

        const cu = meanX / width;
        const cv = meanY / height;
        const tooClose = patches.some((pt) => Math.hypot(pt.u - cu, pt.v - cv) < 0.06);
        if (!tooClose && patches.length < 10) {
          const hex = rgbToHex(sumR / cnt, sumG / cnt, sumB / cnt);
          patches.push({
            id: `auto-pin-${kind}-${patches.length}`,
            kind,
            label: kind === 'magic' ? 'Glowing Crystal' : 'Warm Lantern',
            u: cu,
            v: cv,
            radius: Math.max(0.022, Math.min(0.042, (Math.sqrt(cnt) / width) * 2.0)),
            softness: 0.6,
            color: hex,
            aiSuggested: true,
          });
        }
      }
    }
  }

  return patches;
}
