import { lineAngleFromTilt, tiltFromLineAngle } from '../../../src/shared/image/mapAngle.js';

export const ISO_ANGLE_TOLERANCE_DEG = 5.0;

export interface IsoAngleDetectionResult {
  angleDeg: number;
  confidence: number;
  hasAlpha: boolean;
}

export interface IsoAngleMatchStatus {
  deltaDeg: number;
  withinTolerance: boolean;
  suggestedPitchCorrection: number;
}

/**
 * Measures an object's camera angle (30° for 2:1 pixel iso, 35.3° for true isometric) using a weighted Sobel edge-orientation histogram.
 * Automatically ignores transparent pixels and uniform solid backgrounds.
 */
export function detectIsometricAngle(
  img: HTMLImageElement,
  options?: { isObject?: boolean }
): IsoAngleDetectionResult {
  const maxDim = 280;
  const srcW = img.naturalWidth || img.width || 256;
  const srcH = img.naturalHeight || img.height || 256;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(24, Math.round(srcW * scale));
  const h = Math.max(24, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Detect whether image actually uses alpha transparency
  let transparentCount = 0;
  const totalPx = w * h;
  const luma = new Float32Array(totalPx);
  const valid = new Uint8Array(totalPx);

  for (let i = 0; i < totalPx; i++) {
    const a = data[i * 4 + 3];
    if (a < 235) transparentCount++;
    valid[i] = a > 120 ? 1 : 0;
    luma[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  const hasAlpha = transparentCount > totalPx * 0.025;

  // Orientation histogram over 0°..90° in 0.5° bins (180 bins)
  const BINS = 180;
  const hist = new Float32Array(BINS);
  let totalEdgeEnergy = 0;
  let diagEdgeEnergy = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!valid[idx]) continue;

      // Skip silhouette boundary directly against transparent pixels if we want interior geometry edges,
      // while still allowing exterior edges of simple props to contribute at reduced weight
      const alphaBorder =
        hasAlpha &&
        (!valid[idx - 1] || !valid[idx + 1] || !valid[idx - w] || !valid[idx + w]);

      const tl = luma[(y - 1) * w + (x - 1)];
      const tc = luma[(y - 1) * w + x];
      const tr = luma[(y - 1) * w + (x + 1)];
      const ml = luma[y * w + (x - 1)];
      const mr = luma[y * w + (x + 1)];
      const bl = luma[(y + 1) * w + (x - 1)];
      const bc = luma[(y + 1) * w + x];
      const br = luma[(y + 1) * w + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy);

      if (mag < 26) continue;

      // Edge tangent angle is perpendicular to gradient (gx, gy): tangent = (-gy, gx)
      // Fold symmetrically to [0°, 90°] from horizontal so left & right isometric axes reinforce each other!
      const tangentDeg = (Math.atan2(Math.abs(gx), Math.abs(gy)) * 180) / Math.PI;
      const weight = alphaBorder ? mag * 0.65 : mag;
      totalEdgeEnergy += weight;

      const bin = Math.min(BINS - 1, Math.max(0, Math.round(tangentDeg * 2)));
      hist[bin] += weight;

      if (tangentDeg >= 10 && tangentDeg <= 55) {
        diagEdgeEnergy += weight;
      }
    }
  }

  // Smooth histogram with a 5-bin triangular kernel for clean sub-degree peak detection
  const smooth = new Float32Array(BINS);
  const kernel = [0.1, 0.2, 0.4, 0.2, 0.1];
  for (let i = 0; i < BINS; i++) {
    let acc = 0;
    for (let k = -2; k <= 2; k++) {
      const j = Math.max(0, Math.min(BINS - 1, i + k));
      acc += hist[j] * kernel[k + 2];
    }
    smooth[i] = acc;
  }

  // Search for dominant isometric ground-plane diagonal in [10°, 55°] (bins 20..110)
  // Also track horizontal (0°..8°) & 45° oblique peaks to detect non-isometric sprites accurately
  let bestIsoBin = 60; // 30.0° default
  let bestIsoVal = -1;
  for (let b = 20; b <= 110; b++) {
    if (smooth[b] > bestIsoVal) {
      bestIsoVal = smooth[b];
      bestIsoBin = b;
    }
  }

  // Check if image is overwhelmingly orthographic/top-down (almost purely 0° & 90° edges, minimal diagonals)
  let axisAlignedEnergy = 0;
  for (let b = 0; b <= 14; b++) axisAlignedEnergy += hist[b];
  for (let b = 166; b < BINS; b++) axisAlignedEnergy += hist[b];

  let angleDeg = bestIsoBin / 2;
  let confidence = totalEdgeEnergy > 1 ? Math.min(1, diagEdgeEnergy / (totalEdgeEnergy * 0.45)) : 0.2;

  if (options?.isObject && totalEdgeEnergy > 1 && axisAlignedEnergy > diagEdgeEnergy * 3.8 && bestIsoVal < hist[0] * 0.35) {
    // Clearly flat front-view / top-down orthographic sprite (~0° angle)
    angleDeg = 0;
    confidence = 0.85;
  } else if (totalEdgeEnergy < 100 || bestIsoVal <= 0) {
    angleDeg = 30.0;
    confidence = 0.25;
  } else {
    // Parabolic interpolation around bestIsoBin for 0.1° precision
    const left = smooth[Math.max(0, bestIsoBin - 1)];
    const mid = smooth[bestIsoBin];
    const right = smooth[Math.min(BINS - 1, bestIsoBin + 1)];
    const denom = left - 2 * mid + right;
    const offset = Math.abs(denom) > 1e-4 ? (0.5 * (left - right)) / denom : 0;
    const clampedOffset = Math.max(-0.5, Math.min(0.5, offset));
    angleDeg = Math.round(((bestIsoBin + clampedOffset) / 2) * 10) / 10;
  }

  // Everything above works on the slope of lines on screen; the app talks in camera angle.
  angleDeg = Math.round(tiltFromLineAngle(angleDeg) * 10) / 10;

  return {
    angleDeg,
    confidence: Math.round(confidence * 100) / 100,
    hasAlpha,
  };
}

/**
 * Compares an object's detected isometric angle against the base map's angle.
 * Within ±5° is considered a seamless perspective match; beyond ±5° raises a small warning
 * and calculates a gentle vertical pitch correction factor.
 */
export function evaluateIsoAngleMatch(
  objectAngleDeg: number,
  mapAngleDeg: number
): IsoAngleMatchStatus {
  const deltaDeg = Math.round(Math.abs(objectAngleDeg - mapAngleDeg) * 10) / 10;
  const withinTolerance = deltaDeg <= ISO_ANGLE_TOLERANCE_DEG;

  const safeObjRad = (lineAngleFromTilt(Math.max(12, Math.min(80, objectAngleDeg || 30))) * Math.PI) / 180;
  const safeMapRad = (lineAngleFromTilt(Math.max(12, Math.min(80, mapAngleDeg || 30))) * Math.PI) / 180;
  const rawPitch = Math.tan(safeMapRad) / Math.tan(safeObjRad);
  const suggestedPitchCorrection = Math.round(Math.max(0.65, Math.min(1.45, rawPitch)) * 100) / 100;

  return {
    deltaDeg,
    withinTolerance,
    suggestedPitchCorrection,
  };
}
