/**
 * Reusable live Alpha Cutout background-removal engine extracted directly from
 * AssetBench's Alpha Cutout tool (public/tools/alpha-cutout/index.html):
 * - Auto border colour detection (detectBg)
 * - Perceptual weighted RGB distance (cdist)
 * - Gradient-following border flood-fill (floodBase) with speck cleanup & despill
 * - Smooth alpha feathering (smoothAlpha)
 */

function cdist(A, i, B, j) {
  const r1 = A[i];
  const g1 = A[i + 1];
  const b1 = A[i + 2];
  const r2 = B[j];
  const g2 = B[j + 1];
  const b2 = B[j + 2];
  const dr = (r1 - r2) / 255;
  const dg = (g1 - g2) / 255;
  const db = (b1 - b2) / 255;
  const base = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3;
  // Boost perceptual sensitivity in dark tones so dark handles/shadows don't merge into dark backgrounds
  const maxL = Math.max(r1, g1, b1, r2, g2, b2);
  if (maxL < 96) {
    const darkBoost = 1 + ((96 - maxL) / 96) * 1.15;
    return Math.min(1, base * darkBoost);
  }
  return base;
}

export function detectBorderBg(data, W, H) {
  const buckets = new Map();
  const add = (x, y) => {
    const i = (y * W + x) * 4;
    if (data[i + 3] < 200) return;
    const k = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    let b = buckets.get(k);
    if (!b) {
      b = [0, 0, 0, 0];
      buckets.set(k, b);
    }
    b[0] += data[i];
    b[1] += data[i + 1];
    b[2] += data[i + 2];
    b[3] += 1;
  };
  const step = Math.max(1, Math.floor((W + H) / 400));
  for (let x = 0; x < W; x += step) {
    add(x, 0);
    add(x, H - 1);
  }
  for (let y = 0; y < H; y += step) {
    add(0, y);
    add(W - 1, y);
  }
  let best = null;
  for (const b of buckets.values()) {
    if (!best || b[3] > best[3]) best = b;
  }
  return best ? [best[0] / best[3], best[1] / best[3], best[2] / best[3]] : [12, 16, 28];
}

function smoothAlpha(out, W, H, r) {
  const N = W * H;
  const a = new Float32Array(N);
  for (let p = 0; p < N; p += 1) a[p] = out[p * 4 + 3];
  const t = new Float32Array(N);
  for (let y = 0; y < H; y += 1) {
    let acc = 0;
    let n = 0;
    for (let x = -r; x < W; x += 1) {
      const ad = x + r;
      const rm = x - r - 1;
      if (ad < W) {
        acc += a[y * W + ad];
        n += 1;
      }
      if (rm >= 0) {
        acc -= a[y * W + rm];
        n -= 1;
      }
      if (x >= 0) t[y * W + x] = acc / n;
    }
  }
  for (let x = 0; x < W; x += 1) {
    let acc = 0;
    let n = 0;
    for (let y = -r; y < H; y += 1) {
      const ad = y + r;
      const rm = y - r - 1;
      if (ad < H) {
        acc += t[ad * W + x];
        n += 1;
      }
      if (rm >= 0) {
        acc -= t[rm * W + x];
        n -= 1;
      }
      if (y >= 0) out[(y * W + x) * 4 + 3] = acc / n;
    }
  }
}

export function detectBorderUniformity(data, W, H, bg) {
  let n = 0;
  let close = 0;
  const step = Math.max(1, Math.floor((W + H) / 400));
  const check = (x, y) => {
    const i = (y * W + x) * 4;
    if (data[i + 3] < 200) return;
    n += 1;
    if (cdist(data, i, bg, 0) < 0.08) close += 1;
  };
  for (let x = 0; x < W; x += step) {
    check(x, 0);
    check(x, H - 1);
  }
  for (let y = 0; y < H; y += step) {
    check(0, y);
    check(W - 1, y);
  }
  return n > 0 ? close / n : 0;
}

/**
 * Pure RGBA pixel-buffer Alpha Cutout pass (works both in browser and Node tests).
 * Supports:
 * - Outer border flood-fill with edge-gradient barrier (protects dark foreground handles)
 * - Automatic enclosed interior background hole removal (e.g. white pocket between arm & cape)
 * - Optional extra normalized seed points [{ x: 0..1, y: 0..1 }] from click-to-erase spots
 */
export function runAlphaCutoutPixels(
  orig,
  W,
  H,
  {
    tolerance = 22,
    edgeStep = 5.5,
    softness = 18,
    despill = true,
    removeInteriorHoles = true,
    extraSeeds = [],
  } = {}
) {
  const N = W * H;
  const out = new Uint8ClampedArray(orig.length);
  const bg = detectBorderBg(orig, W, H);
  const borderUniformRatio = detectBorderUniformity(orig, W, H, bg);
  const tolG = Math.max(0.04, Math.min(0.85, tolerance / 100));
  const stepLim = Math.max(0.02, Math.min(0.24, edgeStep / 100));
  const edgeBarrier = Math.max(0.045, stepLim * 1.45);
  const soft = Math.max(0.015, (softness / 100) * 0.35);

  // Precompute local edge-strength map so crisp object silhouettes (e.g. dark sword handle) block the BG flood
  const edgeMap = new Float32Array(N);
  for (let y = 1; y < H - 1; y += 1) {
    const row = y * W;
    for (let x = 1; x < W - 1; x += 1) {
      const p = row + x;
      const gx = cdist(orig, (p + 1) * 4, orig, (p - 1) * 4);
      const gy = cdist(orig, (p + W) * 4, orig, (p - W) * 4);
      edgeMap[p] = gx > gy ? gx : gy;
    }
  }

  const inR = new Uint8Array(N);
  const rR = new Float32Array(N);
  const rG = new Float32Array(N);
  const rB = new Float32Array(N);
  const q = new Int32Array(N);
  let qh = 0;
  let qt = 0;

  const seed = (p) => {
    if (p < 0 || p >= N || inR[p]) return;
    inR[p] = 1;
    rR[p] = orig[p * 4];
    rG[p] = orig[p * 4 + 1];
    rB[p] = orig[p * 4 + 2];
    q[qt++] = p;
  };

  const borderOK = (p) => orig[p * 4 + 3] < 16 || cdist(orig, p * 4, bg, 0) < tolG * 1.15;
  for (let x = 0; x < W; x += 1) {
    if (borderOK(x)) seed(x);
    const b = (H - 1) * W + x;
    if (borderOK(b)) seed(b);
  }
  for (let y = 0; y < H; y += 1) {
    const l = y * W;
    const r = y * W + W - 1;
    if (borderOK(l)) seed(l);
    if (borderOK(r)) seed(r);
  }

  // User click-to-erase extra seeds (normalized 0..1 coordinates)
  if (Array.isArray(extraSeeds)) {
    for (const pt of extraSeeds) {
      const sx = Math.max(0, Math.min(W - 1, Math.round(pt.x * (W - 1))));
      const sy = Math.max(0, Math.min(H - 1, Math.round(pt.y * (H - 1))));
      seed(sy * W + sx);
    }
  }

  let removedCount = 0;
  const runFlood = () => {
    while (qh < qt) {
      const p = q[qh++];
      removedCount += 1;
      const x = p % W;
      const pi = p * 4;
      const ref = [rR[p], rG[p], rB[p]];
      const tryN = (n) => {
        if (inR[n]) return;
        const ni = n * 4;
        if (orig[ni + 3] < 16) {
          inR[n] = 1;
          rR[n] = ref[0];
          rG[n] = ref[1];
          rB[n] = ref[2];
          q[qt++] = n;
          return;
        }
        // Hard stop at crisp silhouette boundaries (prevents flood eating dark foreground handles/rims)
        if (edgeMap[n] >= edgeBarrier) return;
        if (cdist(orig, ni, orig, pi) < stepLim && cdist(orig, ni, ref, 0) < tolG) {
          inR[n] = 1;
          rR[n] = ref[0];
          rG[n] = ref[1];
          rB[n] = ref[2];
          q[qt++] = n;
        }
      };
      if (x > 0) tryN(p - 1);
      if (x < W - 1) tryN(p + 1);
      if (p >= W) tryN(p - W);
      if (p < N - W) tryN(p + W);
    }
  };

  runFlood();

  // Pass 2: Automatically detect & remove enclosed interior background holes
  // (e.g. trapped white space between an arm and cape, legs, or weapon loops)
  // Only runs when outer border is a clean uniform backdrop (>= 70% matching border bg).
  if (removeInteriorHoles && borderUniformRatio >= 0.7) {
    const coreMatchTol = Math.min(0.055, tolG * 0.35);
    const holeFloodTol = Math.min(0.18, tolG * 0.85);
    let seededInterior = 0;

    for (let y = 1; y < H - 1; y += 1) {
      const row = y * W;
      for (let x = 1; x < W - 1; x += 1) {
        const p = row + x;
        if (inR[p]) continue;
        const i = p * 4;
        if (orig[i + 3] < 16) continue;
        // Require a flat pixel tightly matching the detected border background colour
        if (edgeMap[p] < 0.035 && cdist(orig, i, bg, 0) <= coreMatchTol) {
          seed(p);
          seededInterior += 1;
        }
      }
    }

    if (seededInterior > 0) {
      // Flood each interior hole out to its anti-aliased silhouette edge
      while (qh < qt) {
        const p = q[qh++];
        removedCount += 1;
        const x = p % W;
        const pi = p * 4;
        const tryHoleN = (n) => {
          if (inR[n]) return;
          const ni = n * 4;
          if (orig[ni + 3] < 16) {
            inR[n] = 1;
            q[qt++] = n;
            return;
          }
          if (cdist(orig, ni, bg, 0) < holeFloodTol && cdist(orig, ni, orig, pi) < Math.max(stepLim, 0.1)) {
            inR[n] = 1;
            rR[n] = bg[0];
            rG[n] = bg[1];
            rB[n] = bg[2];
            q[qt++] = n;
          }
        };
        if (x > 0) tryHoleN(p - 1);
        if (x < W - 1) tryHoleN(p + 1);
        if (p >= W) tryHoleN(p - W);
        if (p < N - W) tryHoleN(p + W);
      }
    }
  }

  for (let p = 0, i = 0; p < N; p += 1, i += 4) {
    out[i] = orig[i];
    out[i + 1] = orig[i + 1];
    out[i + 2] = orig[i + 2];
    if (inR[p]) {
      out[i + 3] = 0;
      continue;
    }
    const x = p % W;
    let r = 0;
    let g = 0;
    let b = 0;
    let c = 0;
    const acc = (n) => {
      if (inR[n]) {
        const j = n * 4;
        r += orig[j];
        g += orig[j + 1];
        b += orig[j + 2];
        c += 1;
      }
    };
    if (x > 0) acc(p - 1);
    if (x < W - 1) acc(p + 1);
    if (p >= W) acc(p - W);
    if (p < N - W) acc(p + W);
    if (!c) {
      out[i + 3] = orig[i + 3];
      continue;
    }
    const lb = [r / c, g / c, b / c];
    let a = (cdist(orig, i, lb, 0) - stepLim * 0.5) / soft;
    a = a < 0.15 ? 0.15 : a > 1 ? 1 : a;
    if (despill && a < 1) {
      out[i] = Math.max(0, Math.min(255, (orig[i] - (1 - a) * lb[0]) / a));
      out[i + 1] = Math.max(0, Math.min(255, (orig[i + 1] - (1 - a) * lb[1]) / a));
      out[i + 2] = Math.max(0, Math.min(255, (orig[i + 2] - (1 - a) * lb[2]) / a));
    }
    out[i + 3] = Math.round(a * orig[i + 3]);
  }

  smoothAlpha(out, W, H, 1);

  return {
    data: out,
    bg,
    removedRatio: N > 0 ? removedCount / N : 0,
  };
}

/**
 * Runs Alpha Cutout live on an HTMLCanvasElement and returns a new transparent canvas.
 */
export function applyAlphaCutoutCanvas(
  sourceCanvas,
  { tolerance = 22, maxDim = 512, removeInteriorHoles = true, extraSeeds = [] } = {}
) {
  if (!sourceCanvas || typeof document === 'undefined') return sourceCanvas;
  const sw = sourceCanvas.width || 512;
  const sh = sourceCanvas.height || 512;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * scale));
  const h = Math.max(16, Math.round(sh * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;
  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const res = runAlphaCutoutPixels(img.data, w, h, {
    tolerance,
    edgeStep: Math.max(4, Math.round(tolerance * 0.24)),
    softness: 18,
    despill: true,
    removeInteriorHoles,
    extraSeeds,
  });

  ctx.putImageData(new ImageData(res.data, w, h), 0, 0);
  return work;
}
