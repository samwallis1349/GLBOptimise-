/**
 * Perceptual OKLab Colour Quantizer.
 *
 * Implements:
 * - Edge-preserving bilateral pre-filtering (flattens noisy gradients while protecting crisp outlines)
 * - Background removal (optional 'remove-white' border flood-fill)
 * - Accurate sRGB <-> OKLab perceptual colour conversion
 * - Feature-aware K-Means++ clustering in OKLab (2..64 colours) with explicit protection
 *   for outlines (dark high-gradient pixels), deep shadows, and bright highlights.
 */

export function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(v) {
  const clamped = v < 0 ? 0 : v > 1 ? 1 : v;
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function rgbToOklab(r, g, b) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function oklabToRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function rgbToHex(r, g, b) {
  return (
    '#' +
    ((1 << 24) | ((r & 255) << 16) | ((g & 255) << 8) | (b & 255))
      .toString(16)
      .slice(1)
      .toUpperCase()
  );
}

/**
 * Edge-preserving fast bilateral-style smoothing filter.
 * Smooths flat/gradient interiors while keeping sharp edges crisp.
 */
export function edgePreservingSmooth(src, width, height, noiseRemoval, edgeAccuracy) {
  if (noiseRemoval <= 5) return new Uint8ClampedArray(src);

  const passes = noiseRemoval >= 68 ? 3 : noiseRemoval >= 45 ? 2 : 1;
  const rangeSigma = 18 + (100 - edgeAccuracy) * 0.48 + noiseRemoval * 0.32;
  const invTwoSigmaSq = 1 / (2 * rangeSigma * rangeSigma);

  let input = new Uint8ClampedArray(src);
  let output = new Uint8ClampedArray(src.length);

  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      const yMin = y > 0 ? y - 1 : 0;
      const yMax = y < height - 1 ? y + 1 : height - 1;
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const a0 = input[idx + 3];
        if (a0 < 24) {
          output[idx] = 0;
          output[idx + 1] = 0;
          output[idx + 2] = 0;
          output[idx + 3] = 0;
          continue;
        }

        const r0 = input[idx];
        const g0 = input[idx + 1];
        const b0 = input[idx + 2];

        let wSum = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;

        const xMin = x > 0 ? x - 1 : 0;
        const xMax = x < width - 1 ? x + 1 : width - 1;

        for (let ny = yMin; ny <= yMax; ny++) {
          const rowOff = ny * width;
          for (let nx = xMin; nx <= xMax; nx++) {
            const nIdx = (rowOff + nx) * 4;
            if (input[nIdx + 3] < 24) continue;
            const dr = input[nIdx] - r0;
            const dg = input[nIdx + 1] - g0;
            const db = input[nIdx + 2] - b0;
            const distSq = dr * dr + dg * dg + db * db;
            const w = Math.exp(-distSq * invTwoSigmaSq);
            wSum += w;
            rSum += input[nIdx] * w;
            gSum += input[nIdx + 1] * w;
            bSum += input[nIdx + 2] * w;
          }
        }

        if (wSum > 0) {
          output[idx] = Math.round(rSum / wSum);
          output[idx + 1] = Math.round(gSum / wSum);
          output[idx + 2] = Math.round(bSum / wSum);
          output[idx + 3] = a0;
        } else {
          output[idx] = r0;
          output[idx + 1] = g0;
          output[idx + 2] = b0;
          output[idx + 3] = a0;
        }
      }
    }
    if (pass < passes - 1) {
      const tmp = input;
      input = output;
      output = tmp;
    }
  }
  return output;
}

/**
 * Remove connected border background (e.g., white or uniform backdrop) when requested.
 */
export function removeBackdrop(rgba, width, height, threshold = 24) {
  const out = new Uint8ClampedArray(rgba);
  const total = width * height;
  if (total === 0) return out;

  // Sample 4 corners to detect backdrop colour
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    (total - 1) * 4,
  ];
  let refR = 255;
  let refG = 255;
  let refB = 255;
  let validCorners = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const c of corners) {
    if (out[c + 3] >= 24) {
      sumR += out[c];
      sumG += out[c + 1];
      sumB += out[c + 2];
      validCorners++;
    }
  }
  if (validCorners > 0) {
    refR = sumR / validCorners;
    refG = sumG / validCorners;
    refB = sumB / validCorners;
  }

  const thrSq = threshold * threshold * 3;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x, y) => {
    const p = y * width + x;
    if (visited[p]) return;
    const off = p * 4;
    if (out[off + 3] < 24) {
      visited[p] = 1;
      queue[tail++] = p;
      return;
    }
    const dr = out[off] - refR;
    const dg = out[off + 1] - refG;
    const db = out[off + 2] - refB;
    if (dr * dr + dg * dg + db * db <= thrSq) {
      visited[p] = 1;
      out[off + 3] = 0;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) trySeed(x - 1, y);
    if (x < width - 1) trySeed(x + 1, y);
    if (y > 0) trySeed(x, y - 1);
    if (y < height - 1) trySeed(x, y + 1);
  }

  return out;
}

/**
 * Perceptual OKLab K-Means++ colour quantizer.
 *
 * @param {Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @param {object} settings
 * @returns {{ labels: Int16Array, palette: Array<object>, oklabData: Float32Array }}
 */
export function quantizeColors(rgba, width, height, settings) {
  const total = width * height;
  const targetK = Math.max(2, Math.min(64, Math.round(settings.colorCount || 8)));
  const sensitivity = (settings.colorSensitivity ?? 65) / 100; // 0..1
  // In OKLab, L spans 0..1 while (a, b) typically spans -0.22..+0.25.
  // Strong chroma weighting prevents K-Means from degenerating into monochrome/sepia lightness bands
  // and keeps distinct hues (e.g. bright crimson red, teal, gold) separated even at 4-6 colours,
  // ensuring shaded colour folds stay in their hue block instead of collapsing into dark brown/grey.
  const lowKBoost = targetK <= 5 ? 1.15 : targetK <= 8 ? 0.6 : targetK <= 12 ? 0.28 : 0;
  const chromaWeight = 1.9 + sensitivity * 1.4 + lowKBoost;
  const chromaWeightSq = chromaWeight * chromaWeight;

  // 1. Pre-process backdrop & edge-preserving smooth
  let work = rgba;
  if (settings.backgroundMode === 'remove-white') {
    work = removeBackdrop(work, width, height, settings.removeBackgroundThreshold ?? 28);
  }
  work = edgePreservingSmooth(
    work,
    width,
    height,
    settings.noiseRemoval ?? 35,
    settings.edgeAccuracy ?? 70,
  );

  // 2. Convert opaque pixels to OKLab and collect compact weighted histogram (6-bit per channel)
  const oklabData = new Float32Array(total * 3);
  const opaqueMask = new Uint8Array(total);
  const histMap = new Map();

  let darkestKey = -1;
  let darkestL = 2;
  let brightestKey = -1;
  let brightestL = -1;
  let shadowKey = -1;
  let shadowScore = -1;
  let opaqueCount = 0;

  for (let i = 0; i < total; i++) {
    const off = i * 4;
    if (work[off + 3] < 28) {
      opaqueMask[i] = 0;
      continue;
    }
    opaqueMask[i] = 1;
    opaqueCount++;
    const r = work[off];
    const g = work[off + 1];
    const b = work[off + 2];
    const [L, a, b_] = rgbToOklab(r, g, b);
    const o3 = i * 3;
    oklabData[o3] = L;
    oklabData[o3 + 1] = a;
    oklabData[o3 + 2] = b_;

    // 6-bit per channel bucket (max ~262k, typically 1k–15k unique buckets)
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let entry = histMap.get(key);
    if (!entry) {
      entry = { L, a, b: b_, r, g, bRGB: b, sumL: L, sumA: a, sumB: b_, count: 1 };
      histMap.set(key, entry);
    } else {
      entry.sumL += L;
      entry.sumA += a;
      entry.sumB += b_;
      entry.count++;
    }
  }

  const samples = [];
  let vibrantKey = -1;
  let vibrantScore = -1;
  const minSignificantCount = Math.max(4, Math.round(opaqueCount * 0.0003));

  for (const [key, e] of histMap.entries()) {
    const L = e.sumL / e.count;
    const a = e.sumA / e.count;
    const b = e.sumB / e.count;
    const chroma = Math.sqrt(a * a + b * b);
    const sample = { L, a, b, chroma, count: e.count, key };
    samples.push(sample);

    if (e.count >= minSignificantCount) {
      if (L < darkestL) {
        darkestL = L;
        darkestKey = samples.length - 1;
      }
      if (L > brightestL) {
        brightestL = L;
        brightestKey = samples.length - 1;
      }
      // Vivid hero hue candidate (ensures saturated block colours like bright red aren't lost at 4 colours)
      if (chroma >= 0.08 && L > 0.25 && L < 0.88) {
        const vScore = chroma * chroma * chroma * Math.sqrt(e.count) * (0.45 + L);
        if (vScore > vibrantScore) {
          vibrantScore = vScore;
          vibrantKey = samples.length - 1;
        }
      }
      // Mid-dark rich shadow candidate
      if (L > 0.16 && L < 0.42) {
        const sc = e.count * (0.5 + chroma * 3);
        if (sc > shadowScore) {
          shadowScore = sc;
          shadowKey = samples.length - 1;
        }
      }
    }
  }

  const labels = new Int16Array(total);
  labels.fill(-1);

  if (samples.length === 0) {
    return { labels, palette: [], oklabData };
  }

  const K = Math.min(targetK, samples.length);

  // 3. Deterministic hue-first feature-aware K-Means++ seeding in OKLab
  const centroids = [];
  const usedIdx = new Set();

  const addSeed = (idx, role = null) => {
    if (idx < 0 || idx >= samples.length || usedIdx.has(idx) || centroids.length >= K) return;
    usedIdx.add(idx);
    const s = samples[idx];
    centroids.push({ L: s.L, a: s.a, b: s.b, role });
  };

  // Preserve outlines (deep dark tones), highlights (crisp whites/creams), and the most vivid hero hue first
  if (settings.preserveOutlines && darkestKey >= 0 && darkestL < 0.28) {
    addSeed(darkestKey, 'outline');
  }
  if ((settings.preserveHighlights || K >= 3) && brightestKey >= 0 && brightestL > 0.78) {
    addSeed(brightestKey, 'highlight');
  }
  if (vibrantKey >= 0 && K >= 3) {
    addSeed(vibrantKey, 'vivid');
  }
  // Only reserve a dedicated shadow seed when K >= 6 so 4-5 colour logos stay vivid and distinct
  if (settings.preserveShadows && shadowKey >= 0 && K >= 6) {
    addSeed(shadowKey, 'shadow');
  }
  // Ensure at least one dominant seed if none were added yet
  if (centroids.length === 0) {
    let maxCountIdx = 0;
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].count > samples[maxCountIdx].count) maxCountIdx = i;
    }
    addSeed(maxCountIdx, null);
  }

  // Fill remaining centroids with deterministic farthest-weighted K-Means++ favoring distinct hues
  const minDist = new Float64Array(samples.length);
  minDist.fill(Infinity);

  const distSqWeighted = (s, c) => {
    const dL = s.L - c.L;
    const da = s.a - c.a;
    const db = s.b - c.b;
    return dL * dL + (da * da + db * db) * chromaWeightSq;
  };

  for (let i = 0; i < samples.length; i++) {
    let best = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const d = distSqWeighted(samples[i], centroids[c]);
      if (d < best) best = d;
    }
    minDist[i] = best;
  }

  while (centroids.length < K) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < samples.length; i++) {
      if (usedIdx.has(i)) continue;
      // Weight by perceptual distance * sqrt(count) * chroma affinity so vivid block colours beat redundant neutral greys
      const chromaBoost = 1 + samples[i].chroma * (K <= 8 ? 4.2 : 2.2);
      const score = minDist[i] * Math.sqrt(samples[i].count) * chromaBoost;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    addSeed(bestIdx, null);
    const newest = centroids[centroids.length - 1];
    for (let i = 0; i < samples.length; i++) {
      const d = distSqWeighted(samples[i], newest);
      if (d < minDist[i]) minDist[i] = d;
    }
  }

  // 4. Weighted K-Means iterations on the OKLab histogram samples
  //    Chroma-weighted centroid updates prevent saturated hues from turning muddy brown when averaged with soft borders.
  const sampleAssign = new Int16Array(samples.length);
  const sumL = new Float64Array(K);
  const sumA = new Float64Array(K);
  const sumB = new Float64Array(K);
  const sumW = new Float64Array(K);
  const sumChromaW = new Float64Array(K);
  const chromaPull = K <= 6 ? 3.5 : K <= 12 ? 2.0 : 0.8;

  const maxIter = 20;
  for (let iter = 0; iter < maxIter; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    sumW.fill(0);
    sumChromaW.fill(0);

    let changed = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = distSqWeighted(s, centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (sampleAssign[i] !== bestC) {
        sampleAssign[i] = bestC;
        changed++;
      }
      const w = s.count;
      const role = centroids[bestC].role;
      const isVividHero = role === 'vivid' && K <= 6;
      const isDarkOutline = role === 'outline' && K <= 6;
      // Keep vivid hero hues anchored to bright, clean chromatic pixels (not dragged into brown/shadow)
      // and keep dark ink outlines anchored to true dark neutrals (not stealing shaded red/blue folds).
      let cw;
      let lw;
      if (isVividHero) {
        cw = w * (0.04 + s.chroma * s.chroma * 72);
        lw = cw * (0.4 + s.L);
      } else if (isDarkOutline) {
        const neutralDark = Math.max(0.15, 1.1 - s.chroma * 6.5) * Math.max(0.2, 1.15 - s.L * 2.2);
        cw = w * neutralDark;
        lw = cw;
      } else {
        cw = w * (1 + s.chroma * chromaPull);
        lw = w;
      }
      sumL[bestC] += s.L * lw;
      sumA[bestC] += s.a * cw;
      sumB[bestC] += s.b * cw;
      sumW[bestC] += lw;
      sumChromaW[bestC] += cw;
    }

    for (let c = 0; c < centroids.length; c++) {
      if (sumW[c] > 0) {
        centroids[c].L = sumL[c] / sumW[c];
        centroids[c].a = sumA[c] / sumChromaW[c];
        centroids[c].b = sumB[c] / sumChromaW[c];
      }
    }

    if (changed === 0 && iter > 2) break;
  }

  // 5. Assign every opaque pixel to its nearest OKLab centroid.
  //    At low K (<= 6), slightly relax lightness distance for chromatic clusters so shaded folds
  //    of a hero colour (e.g. dark red on a red suit) stay in the colour block rather than falling into dark ink.
  const pixelCounts = new Uint32Array(centroids.length);
  const clusterChroma = new Float64Array(centroids.length);
  for (let c = 0; c < centroids.length; c++) {
    clusterChroma[c] = Math.hypot(centroids[c].a, centroids[c].b);
  }
  // Track vivid-weighted swatch accumulators for clean, bright block-colour swatches at low K
  const swL = new Float64Array(centroids.length);
  const swA = new Float64Array(centroids.length);
  const swB = new Float64Array(centroids.length);
  const swW = new Float64Array(centroids.length);

  for (let i = 0; i < total; i++) {
    if (!opaqueMask[i]) {
      labels[i] = -1;
      continue;
    }
    const o3 = i * 3;
    const L = oklabData[o3];
    const a = oklabData[o3 + 1];
    const b = oklabData[o3 + 2];
    const pixChroma = Math.hypot(a, b);

    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const dL = L - centroids[c].L;
      const da = a - centroids[c].a;
      const db = b - centroids[c].b;
      // For chromatic pixels in low-K block modes, prioritise hue match over shadow lightness
      const lScale = K <= 6 && clusterChroma[c] > 0.08 && pixChroma > 0.065 && L > 0.22 ? 0.55 : 1.0;
      const d = dL * dL * lScale + (da * da + db * db) * chromaWeightSq;
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    labels[i] = bestC;
    pixelCounts[bestC]++;

    if (K <= 8 && clusterChroma[bestC] > 0.075) {
      // Weight swatch toward the brightest, cleanest chromatic pixels in this colour block
      const pw = (0.02 + pixChroma * pixChroma * pixChroma * 140) * (0.35 + L);
      swL[bestC] += L * pw;
      swA[bestC] += a * pw;
      swB[bestC] += b * pw;
      swW[bestC] += pw;
    }
  }

  // 6. Build crisp, vivid block-colour palette output (pruning empty clusters)
  const remap = new Int16Array(centroids.length);
  remap.fill(-1);
  const palette = [];
  const blockPunch = K <= 6 ? 1.2 : K <= 10 ? 1.1 : 1.0;

  for (let c = 0; c < centroids.length; c++) {
    if (pixelCounts[c] === 0) continue;
    const newId = palette.length;
    remap[c] = newId;

    let outL = centroids[c].L;
    let outA = centroids[c].a;
    let outB = centroids[c].b;
    if (K <= 8 && swW[c] > 0 && clusterChroma[c] > 0.075) {
      // Blend centroid toward the clean vivid core of the cluster so block colours stay bright & pure
      const coreL = swL[c] / swW[c];
      const coreA = swA[c] / swW[c];
      const coreB = swB[c] / swW[c];
      const blend = K <= 6 ? 0.82 : 0.55;
      outL = outL * (1 - blend) + coreL * blend;
      outA = outA * (1 - blend) + coreA * blend;
      outB = outB * (1 - blend) + coreB * blend;
    }

    const rawC = Math.hypot(outA, outB);
    // Avoid over-punching already-saturated flat logo colours (rawC >= 0.21)
    const boost = rawC > 0.06 && rawC < 0.21 ? Math.min(blockPunch, 0.22 / rawC) : 1.0;
    const finalA = outA * boost;
    const finalB = outB * boost;
    const [r, g, b] = oklabToRgb(outL, finalA, finalB);
    palette.push({
      id: newId,
      r,
      g,
      b,
      hex: rgbToHex(r, g, b),
      L: outL,
      a: finalA,
      bLab: finalB,
      count: pixelCounts[c],
      isOutline: centroids[c].role === 'outline' || outL < 0.22,
      isShadow: centroids[c].role === 'shadow' || (outL >= 0.22 && outL < 0.4),
      isHighlight: centroids[c].role === 'highlight' || outL > 0.82,
    });
  }

  if (palette.length !== centroids.length) {
    for (let i = 0; i < total; i++) {
      if (labels[i] >= 0) labels[i] = remap[labels[i]];
    }
  }

  return { labels, palette, oklabData };
}

