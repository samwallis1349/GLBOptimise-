/**
 * AMD FidelityFX Super Resolution 1.0 (FSR 1.0: EASU + RCAS) Image Upscaler & Sharpener.
 *
 * Industry-proven, 100% client-side, zero-hallucination super-resolution & sharpening:
 * 1. EASU (Edge-Adaptive Spatial Upsampling):
 *    - 12-tap directional gradient & anisotropy estimator per output pixel
 *    - Rotated elliptical Lanczos-2 approximation aligned along local edges (eliminates jaggies)
 *    - Strict 4-tap nearest-neighbor min/max anti-ringing clamp (zero overshoot halos)
 *    - Progressive 2× stages for 3× / 4× scaling, preserving full RGBA alpha transparency
 * 2. RCAS (Robust Contrast-Adaptive Sharpening):
 *    - 5-tap cross local contrast envelope (N, S, E, W, C)
 *    - Per-pixel safe negative lobe limiting so crisp edges never halo or clip
 *    - Optional micro-noise attenuation & local detail clarity boost
 */

export const MAX_UPSCALE_DIM = 4096;
export const UPSCALE_FACTORS = [1, 2, 3, 4];

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Fast AMD FSR 1.0 rational Lanczos-2 tap weight.
 * Matches AMD FsrEasuTapF polynomial approximation with peak at d2=0 and zero-crossing at d2=1.
 */
function fsrLanczosWeight(dx, dy, dirX, dirY, lenX, lenY, lob, clp) {
  const rotX = dx * dirX + dy * dirY;
  const rotY = dx * -dirY + dy * dirX;
  const sx = rotX * lenX;
  const sy = rotY * lenY;
  let d2 = sx * sx + sy * sy;
  if (d2 > clp) d2 = clp;
  const wB = 0.4 * d2 - 1.0;
  const wA = lob * d2 - 1.0;
  const wB2 = wB * wB;
  const wA2 = wA * wA;
  return (1.5625 * wB2 - 0.5625) * wA2;
}

/**
 * Single-stage AMD FSR 1.0 EASU (Edge-Adaptive Spatial Upsampling) pass.
 * Reconstructs sharp diagonal & curved edges from `srcW × srcH` to `dstW × dstH` with zero ringing.
 */
export function upscaleFsrEasu(rgba, srcW, srcH, dstW, dstH, onProgress = () => {}) {
  if (dstW === srcW && dstH === srcH) {
    return new Uint8ClampedArray(rgba);
  }

  const N = srcW * srcH;
  const rCh = new Float32Array(N);
  const gCh = new Float32Array(N);
  const bCh = new Float32Array(N);
  const aCh = new Float32Array(N);
  const lum = new Float32Array(N);

  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const r = rgba[p] / 255;
    const g = rgba[p + 1] / 255;
    const b = rgba[p + 2] / 255;
    rCh[i] = r;
    gCh[i] = g;
    bCh[i] = b;
    aCh[i] = rgba[p + 3] / 255;
    // Perceptual green-weighted luma (matching FSR's fast luma estimator)
    lum[i] = 0.25 * r + 0.5 * g + 0.25 * b;
  }

  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;
  const lastX = srcW - 1;
  const lastY = srcH - 1;

  // 12-tap cross offsets relative to (x0, y0)
  //       b(0,-1)  c(1,-1)
  // e(-1,0) f(0,0) g(1,0) h(2,0)
  // i(-1,1) j(0,1) k(1,1) l(2,1)
  //       n(0,2)   o(1,2)
  const tapDx = [0, 1, -1, 0, 1, 2, -1, 0, 1, 2, 0, 1];
  const tapDy = [-1, -1, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2];
  const tapIdx = new Int32Array(12);

  const reportStep = Math.max(1, Math.floor(dstH / 16));

  for (let y = 0; y < dstH; y++) {
    if (y % reportStep === 0) {
      onProgress(y / dstH);
    }

    const srcY = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.floor(srcY);
    const fy = srcY - y0;

    const ym1 = y0 - 1 < 0 ? 0 : y0 - 1 > lastY ? lastY : y0 - 1;
    const y0c = y0 < 0 ? 0 : y0 > lastY ? lastY : y0;
    const yp1 = y0 + 1 < 0 ? 0 : y0 + 1 > lastY ? lastY : y0 + 1;
    const yp2 = y0 + 2 < 0 ? 0 : y0 + 2 > lastY ? lastY : y0 + 2;

    const rYm1 = ym1 * srcW;
    const rY0 = y0c * srcW;
    const rYp1 = yp1 * srcW;
    const rYp2 = yp2 * srcW;

    const outRow = y * dstW * 4;

    for (let x = 0; x < dstW; x++) {
      const srcX = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.floor(srcX);
      const fx = srcX - x0;

      const xm1 = x0 - 1 < 0 ? 0 : x0 - 1 > lastX ? lastX : x0 - 1;
      const x0c = x0 < 0 ? 0 : x0 > lastX ? lastX : x0;
      const xp1 = x0 + 1 < 0 ? 0 : x0 + 1 > lastX ? lastX : x0 + 1;
      const xp2 = x0 + 2 < 0 ? 0 : x0 + 2 > lastX ? lastX : x0 + 2;

      const iB = rYm1 + x0c;
      const iC = rYm1 + xp1;
      const iE = rY0 + xm1;
      const iF = rY0 + x0c;
      const iG = rY0 + xp1;
      const iH = rY0 + xp2;
      const iI = rYp1 + xm1;
      const iJ = rYp1 + x0c;
      const iK = rYp1 + xp1;
      const iL = rYp1 + xp2;
      const iN = rYp2 + x0c;
      const iO = rYp2 + xp1;

      tapIdx[0] = iB;
      tapIdx[1] = iC;
      tapIdx[2] = iE;
      tapIdx[3] = iF;
      tapIdx[4] = iG;
      tapIdx[5] = iH;
      tapIdx[6] = iI;
      tapIdx[7] = iJ;
      tapIdx[8] = iK;
      tapIdx[9] = iL;
      tapIdx[10] = iN;
      tapIdx[11] = iO;

      // 4-quadrant bilinear-weighted edge direction & anisotropy estimation (AMD FsrEasuSetF)
      const lb = lum[iB];
      const lc = lum[iC];
      const le = lum[iE];
      const lf = lum[iF];
      const lg = lum[iG];
      const lh = lum[iH];
      const li = lum[iI];
      const lj = lum[iJ];
      const lk = lum[iK];
      const ll = lum[iL];
      const ln = lum[iN];
      const lo = lum[iO];

      let dirX = 0;
      let dirY = 0;
      let len = 0;

      // Quadrant helper (biW = bilinear weight, a=top, b=left, c=center, d=right, e=bottom)
      const accumSet = (biW, lTop, lLeft, lMid, lRight, lBot) => {
        const dc = lRight - lLeft;
        const dx1 = Math.max(Math.abs(lRight - lMid), Math.abs(lMid - lLeft));
        const lenX = dx1 > 1e-5 ? clamp01(Math.abs(dc) / dx1) : 0;
        const dcY = lBot - lTop;
        const dy1 = Math.max(Math.abs(lBot - lMid), Math.abs(lMid - lTop));
        const lenY = dy1 > 1e-5 ? clamp01(Math.abs(dcY) / dy1) : 0;
        dirX += dc * biW;
        dirY += dcY * biW;
        len += (lenX * lenX + lenY * lenY) * 0.5 * biW;
      };

      const oFx = 1 - fx;
      const oFy = 1 - fy;
      accumSet(oFx * oFy, lb, le, lf, lg, lj);
      accumSet(fx * oFy, lc, lf, lg, lh, lk);
      accumSet(oFx * fy, lf, li, lj, lk, ln);
      accumSet(fx * fy, lg, lj, lk, ll, lo);

      // Normalize edge vector (fallback to horizontal if flat)
      const dirR = dirX * dirX + dirY * dirY;
      if (dirR < 1e-8) {
        dirX = 1;
        dirY = 0;
      } else {
        const inv = 1 / Math.sqrt(dirR);
        dirX *= inv;
        dirY *= inv;
      }

      // Compute elliptical kernel stretch along edge (AMD FSR EASU geometry)
      len = len * len;
      const stretch = 1 / Math.max(Math.abs(dirX), Math.abs(dirY));
      const lenX = 1 + (stretch - 1) * len;
      const lenY = 1 - 0.5 * len;
      const lob = 0.5 + (0.25 - 0.04 - 0.5) * len;
      const clp = 1 / lob;

      // 4 nearest texel min/max envelope for strict anti-ringing
      const minR = Math.min(rCh[iF], rCh[iG], rCh[iJ], rCh[iK]);
      const maxR = Math.max(rCh[iF], rCh[iG], rCh[iJ], rCh[iK]);
      const minG = Math.min(gCh[iF], gCh[iG], gCh[iJ], gCh[iK]);
      const maxG = Math.max(gCh[iF], gCh[iG], gCh[iJ], gCh[iK]);
      const minB = Math.min(bCh[iF], bCh[iG], bCh[iJ], bCh[iK]);
      const maxB = Math.max(bCh[iF], bCh[iG], bCh[iJ], bCh[iK]);
      const minA = Math.min(aCh[iF], aCh[iG], aCh[iJ], aCh[iK]);
      const maxA = Math.max(aCh[iF], aCh[iG], aCh[iJ], aCh[iK]);

      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;
      let accW = 0;

      for (let t = 0; t < 12; t++) {
        const idx = tapIdx[t];
        const w = fsrLanczosWeight(tapDx[t] - fx, tapDy[t] - fy, dirX, dirY, lenX, lenY, lob, clp);
        accR += rCh[idx] * w;
        accG += gCh[idx] * w;
        accB += bCh[idx] * w;
        accA += aCh[idx] * w;
        accW += w;
      }

      const invW = accW !== 0 ? 1 / accW : 1;
      const fR = Math.min(maxR, Math.max(minR, accR * invW));
      const fG = Math.min(maxG, Math.max(minG, accG * invW));
      const fB = Math.min(maxB, Math.max(minB, accB * invW));
      const fA = Math.min(maxA, Math.max(minA, accA * invW));

      const o = outRow + x * 4;
      out[o] = clamp255(fR * 255);
      out[o + 1] = clamp255(fG * 255);
      out[o + 2] = clamp255(fB * 255);
      out[o + 3] = clamp255(fA * 255);
    }
  }

  return out;
}

/**
 * AMD FidelityFX RCAS (Robust Contrast-Adaptive Sharpening) + optional micro-clarity & denoise.
 *
 * Sharpens soft textures & edges crisply without haloing or clipping highlights/shadows.
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @param {{ strength?: number, clarity?: number, denoise?: number }} [opts]
 *   strength: 0..1 (default 0.65), clarity: 0..1 (default 0), denoise: 0..1 (default 0.15)
 */
export function applyRcasSharpen(rgba, width, height, opts = {}) {
  const strength = clamp01(opts.strength ?? 0.65);
  const clarity = clamp01(opts.clarity ?? 0);
  const denoise = clamp01(opts.denoise ?? 0.15);

  if (strength <= 0.001 && clarity <= 0.001) {
    return new Uint8ClampedArray(rgba);
  }

  const N = width * height;
  const rIn = new Float32Array(N);
  const gIn = new Float32Array(N);
  const bIn = new Float32Array(N);
  const lIn = new Float32Array(N);

  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const r = rgba[p] / 255;
    const g = rgba[p + 1] / 255;
    const b = rgba[p + 2] / 255;
    rIn[i] = r;
    gIn[i] = g;
    bIn[i] = b;
    lIn[i] = 0.25 * r + 0.5 * g + 0.25 * b;
  }

  // Optional subtle mid-radius box blur for local-contrast clarity boost (3-pixel radius)
  let lBlur = null;
  if (clarity > 0.01) {
    const tmp = new Float32Array(N);
    lBlur = new Float32Array(N);
    const rad = 2;
    const span = rad * 2 + 1;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -rad; k <= rad; k++) {
          const nx = x + k < 0 ? 0 : x + k >= width ? width - 1 : x + k;
          sum += lIn[row + nx];
        }
        tmp[row + x] = sum / span;
      }
    }
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -rad; k <= rad; k++) {
          const ny = y + k < 0 ? 0 : y + k >= height ? height - 1 : y + k;
          sum += tmp[ny * width + x];
        }
        lBlur[row + x] = sum / span;
      }
    }
  }

  const out = new Uint8ClampedArray(rgba.length);
  // AMD RCAS lobe limit (0.25 - 1/16 = 0.1875 max safe negative lobe)
  const RCAS_LIMIT = 0.1875;
  const sharpScale = strength; // 0..1 maps smoothly to AMD RCAS stops
  const clarityAmt = clarity * 0.42;

  for (let y = 0; y < height; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < height - 1 ? y + 1 : height - 1;
    const row = y * width;
    const rowU = ym1 * width;
    const rowD = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < width - 1 ? x + 1 : width - 1;

      const iC = row + x;
      const iN = rowU + x;
      const iS = rowD + x;
      const iW = row + xm1;
      const iE = row + xp1;

      const p = iC * 4;
      const alpha = rgba[p + 3];

      // Skip sharpening fully transparent pixels
      if (alpha === 0) {
        out[p] = rgba[p];
        out[p + 1] = rgba[p + 1];
        out[p + 2] = rgba[p + 2];
        out[p + 3] = 0;
        continue;
      }

      const bL = lIn[iN];
      const dL = lIn[iW];
      const eL = lIn[iC];
      const fL = lIn[iE];
      const hL = lIn[iS];

      // Noise detection (AMD RCAS denoise term)
      let nz = 0.25 * (bL + dL + fL + hL) - eL;
      const rangeL = Math.max(Math.max(bL, dL, eL, fL, hL) - Math.min(bL, dL, eL, fL, hL), 1e-5);
      nz = clamp01(Math.abs(nz) / rangeL);
      nz = 1 - 0.5 * denoise * nz;

      // Per-channel min/max of 4 neighbors
      const mn4R = Math.min(rIn[iN], rIn[iW], rIn[iE], rIn[iS]);
      const mn4G = Math.min(gIn[iN], gIn[iW], gIn[iE], gIn[iS]);
      const mn4B = Math.min(bIn[iN], bIn[iW], bIn[iE], bIn[iS]);
      const mx4R = Math.max(rIn[iN], rIn[iW], rIn[iE], rIn[iS]);
      const mx4G = Math.max(gIn[iN], gIn[iW], gIn[iE], gIn[iS]);
      const mx4B = Math.max(bIn[iN], bIn[iW], bIn[iE], bIn[iS]);

      const hitMinR = Math.min(mn4R, rIn[iC]) / Math.max(4 * mx4R, 1e-5);
      const hitMinG = Math.min(mn4G, gIn[iC]) / Math.max(4 * mx4G, 1e-5);
      const hitMinB = Math.min(mn4B, bIn[iC]) / Math.max(4 * mx4B, 1e-5);

      const hitMaxR = (1 - Math.max(mx4R, rIn[iC])) / Math.max(4 * mn4R - 4, -4 + 1e-5);
      const hitMaxG = (1 - Math.max(mx4G, gIn[iC])) / Math.max(4 * mn4G - 4, -4 + 1e-5);
      const hitMaxB = (1 - Math.max(mx4B, bIn[iC])) / Math.max(4 * mn4B - 4, -4 + 1e-5);

      const lobeR = Math.max(-hitMinR, hitMaxR);
      const lobeG = Math.max(-hitMinG, hitMaxG);
      const lobeB = Math.max(-hitMinB, hitMaxB);

      let lobe = Math.max(-RCAS_LIMIT, Math.min(Math.max(lobeR, lobeG, lobeB), 0)) * sharpScale * nz;
      const rcpL = 1 / (4 * lobe + 1);

      let rOut = (lobe * (rIn[iN] + rIn[iW] + rIn[iE] + rIn[iS]) + rIn[iC]) * rcpL;
      let gOut = (lobe * (gIn[iN] + gIn[iW] + gIn[iE] + gIn[iS]) + gIn[iC]) * rcpL;
      let bOut = (lobe * (bIn[iN] + bIn[iW] + bIn[iE] + bIn[iS]) + bIn[iC]) * rcpL;

      // Optional local-contrast clarity micro-boost
      if (lBlur) {
        const diff = (eL - lBlur[iC]) * clarityAmt * nz;
        rOut += diff;
        gOut += diff;
        bOut += diff;
      }

      out[p] = clamp255(rOut * 255);
      out[p + 1] = clamp255(gOut * 255);
      out[p + 2] = clamp255(bOut * 255);
      out[p + 3] = alpha;
    }
  }

  return out;
}

/**
 * Full AMD FSR 1.0 Super-Resolution + RCAS Sharpener pipeline.
 * Supports 1× (pure RCAS sharpen), 2×, 3×, and 4× (progressive 2× -> 2× EASU + RCAS).
 */
export function runImageEnhancePipeline(job, onProgress = () => {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const {
    rgba,
    width,
    height,
    scale = 2,
    sharpen = 65,
    clarity = 25,
    denoise = 15,
    maxOutputDim = MAX_UPSCALE_DIM,
  } = job;

  const requestedScale = Math.max(1, Math.min(4, Number(scale) || 1));
  const rawDstW = Math.round(width * requestedScale);
  const rawDstH = Math.round(height * requestedScale);
  const capRatio = Math.min(1, maxOutputDim / Math.max(rawDstW, rawDstH));
  const dstW = Math.max(1, Math.round(rawDstW * capRatio));
  const dstH = Math.max(1, Math.round(rawDstH * capRatio));
  const effectiveScale = Number((dstW / Math.max(1, width)).toFixed(2));

  let curRgba = rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba);
  let curW = width;
  let curH = height;

  if (dstW > width || dstH > height) {
    if (effectiveScale > 2.2) {
      // Progressive two-stage EASU (2× then final target) keeps diagonal edges ultra-clean
      const midW = Math.min(dstW, Math.round(width * 2));
      const midH = Math.min(dstH, Math.round(height * 2));
      onProgress({
        stage: 'easu-1',
        percent: 12,
        message: `Stage 1/2: FSR EASU edge-adaptive upscale (${midW}×${midH})…`,
      });
      curRgba = upscaleFsrEasu(curRgba, curW, curH, midW, midH, (f) => {
        onProgress({
          stage: 'easu-1',
          percent: 12 + Math.round(f * 36),
          message: `Stage 1/2: FSR EASU edge-adaptive upscale (${midW}×${midH})…`,
        });
      });
      curW = midW;
      curH = midH;

      onProgress({
        stage: 'easu-2',
        percent: 50,
        message: `Stage 2/2: FSR EASU super-resolution (${dstW}×${dstH})…`,
      });
      curRgba = upscaleFsrEasu(curRgba, curW, curH, dstW, dstH, (f) => {
        onProgress({
          stage: 'easu-2',
          percent: 50 + Math.round(f * 32),
          message: `Stage 2/2: FSR EASU super-resolution (${dstW}×${dstH})…`,
        });
      });
      curW = dstW;
      curH = dstH;
    } else {
      onProgress({
        stage: 'easu',
        percent: 15,
        message: `FSR EASU edge-adaptive ${effectiveScale}× upscale (${dstW}×${dstH})…`,
      });
      curRgba = upscaleFsrEasu(curRgba, curW, curH, dstW, dstH, (f) => {
        onProgress({
          stage: 'easu',
          percent: 15 + Math.round(f * 65),
          message: `FSR EASU edge-adaptive ${effectiveScale}× upscale (${dstW}×${dstH})…`,
        });
      });
      curW = dstW;
      curH = dstH;
    }
  }

  onProgress({
    stage: 'rcas',
    percent: 85,
    message: `Applying RCAS contrast-adaptive sharpening (${Math.round(sharpen)}%)…`,
  });
  const finalRgba = applyRcasSharpen(curRgba, curW, curH, {
    strength: Number(sharpen) / 100,
    clarity: Number(clarity) / 100,
    denoise: Number(denoise) / 100,
  });

  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  onProgress({
    stage: 'done',
    percent: 100,
    message: `Enhanced ${curW}×${curH} (${effectiveScale}× FSR + RCAS) in ${elapsedMs} ms`,
  });

  return {
    rgba: finalRgba,
    width: curW,
    height: curH,
    sourceWidth: width,
    sourceHeight: height,
    requestedScale,
    effectiveScale,
    elapsedMs,
  };
}
