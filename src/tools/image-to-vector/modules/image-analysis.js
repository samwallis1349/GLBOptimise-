/**
 * Image Analysis module.
 * Computes dimensions, transparency metrics, colour distribution, dominant colours,
 * Sobel edge density, and complexity estimation directly on RGBA pixel buffers.
 */

function toHex(r, g, b) {
  return (
    '#' +
    ((1 << 24) | (r << 16) | (g << 8) | b)
      .toString(16)
      .slice(1)
      .toUpperCase()
  );
}

/**
 * Analyze an RGBA pixel buffer (Uint8ClampedArray | Uint8Array).
 * @param {Uint8ClampedArray|Uint8Array} data
 * @param {number} width
 * @param {number} height
 */
export function analyzeImage(data, width, height) {
  const totalPixels = width * height;
  if (totalPixels === 0) {
    return {
      width,
      height,
      totalPixels: 0,
      opaquePixels: 0,
      transparentPixels: 0,
      hasTransparency: false,
      transparencyRatio: 0,
      uniqueBuckets: 0,
      dominantColors: [],
      edgeDensity: 0,
      complexity: 'low',
      recommendedColors: 4,
    };
  }

  // 1. Transparency & 5-bit quantized RGB histogram (32x32x32 = 32768 buckets)
  const buckets = new Uint32Array(32768);
  const sumR = new Float64Array(32768);
  const sumG = new Float64Array(32768);
  const sumB = new Float64Array(32768);

  let opaquePixels = 0;
  let transparentPixels = 0;

  // Luminance buffer for Sobel edge detection
  const luma = new Float32Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const a = data[off + 3];

    if (a < 24) {
      transparentPixels++;
      luma[i] = -1; // mark transparent
      continue;
    }

    opaquePixels++;
    luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    buckets[key]++;
    sumR[key] += r;
    sumG[key] += g;
    sumB[key] += b;
  }

  // 2. Dominant colours from populated buckets
  const populated = [];
  for (let k = 0; k < 32768; k++) {
    if (buckets[k] > 0) {
      populated.push(k);
    }
  }
  populated.sort((a, b) => buckets[b] - buckets[a]);

  const dominantColors = [];
  for (let i = 0; i < populated.length && dominantColors.length < 8; i++) {
    const k = populated[i];
    const cnt = buckets[k];
    const r = Math.round(sumR[k] / cnt);
    const g = Math.round(sumG[k] / cnt);
    const b = Math.round(sumB[k] / cnt);

    // Keep dominant swatches visually distinct
    const tooClose = dominantColors.some((c) => {
      const dr = c.r - r;
      const dg = c.g - g;
      const db = c.b - b;
      return dr * dr + dg * dg + db * db < 700;
    });
    if (!tooClose) {
      dominantColors.push({
        r,
        g,
        b,
        hex: toHex(r, g, b),
        ratio: opaquePixels > 0 ? cnt / opaquePixels : 0,
      });
    }
  }

  // 3. Sobel edge density (subsampled on huge images for speed)
  const step = totalPixels > 400000 ? 2 : 1;
  let edgeHits = 0;
  let edgeSamples = 0;
  for (let y = 1; y < height - 1; y += step) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += step) {
      const idx = row + x;
      if (luma[idx] < 0) continue;
      edgeSamples++;
      const tl = luma[idx - width - 1] < 0 ? 0 : luma[idx - width - 1];
      const tc = luma[idx - width] < 0 ? 0 : luma[idx - width];
      const tr = luma[idx - width + 1] < 0 ? 0 : luma[idx - width + 1];
      const ml = luma[idx - 1] < 0 ? 0 : luma[idx - 1];
      const mr = luma[idx + 1] < 0 ? 0 : luma[idx + 1];
      const bl = luma[idx + width - 1] < 0 ? 0 : luma[idx + width - 1];
      const bc = luma[idx + width] < 0 ? 0 : luma[idx + width];
      const br = luma[idx + width + 1] < 0 ? 0 : luma[idx + width + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy);
      if (mag > 90) edgeHits++;
    }
  }

  const edgeDensity = edgeSamples > 0 ? edgeHits / edgeSamples : 0;
  const uniqueBuckets = populated.length;
  const transparencyRatio = transparentPixels / totalPixels;

  // 4. Complexity estimation & auto-palette recommendation
  let complexity = 'low';
  let recommendedColors = 6;
  if (uniqueBuckets > 2500 || (uniqueBuckets > 900 && edgeDensity > 0.14)) {
    complexity = 'high';
    recommendedColors = Math.min(20, Math.max(12, Math.round(Math.log2(uniqueBuckets) * 1.4)));
  } else if (uniqueBuckets > 220 || edgeDensity > 0.08) {
    complexity = 'medium';
    recommendedColors = Math.min(12, Math.max(6, Math.round(Math.log2(uniqueBuckets + 1) * 1.1)));
  } else {
    complexity = 'low';
    recommendedColors = Math.max(2, Math.min(8, dominantColors.length || 4));
  }

  return {
    width,
    height,
    totalPixels,
    opaquePixels,
    transparentPixels,
    hasTransparency: transparentPixels > 0,
    transparencyRatio,
    uniqueBuckets,
    dominantColors,
    edgeDensity,
    complexity,
    recommendedColors,
  };
}

