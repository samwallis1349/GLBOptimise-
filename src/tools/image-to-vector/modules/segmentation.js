/**
 * Region Segmentation & Small-Region Cleanup.
 *
 * Implements:
 * - Spatial coherence majority pass (removes 1-pixel anti-alias fringes without blurring edges)
 * - Fast iterative 4-connected component labelling (no recursion limit issues)
 * - Small-region absorption: merges regions below `minShapeSize` into their dominant bordering colour
 */

/**
 * Spatial majority filter on the label map (only flips isolated specks surrounded by >= 6 of another label).
 */
function spatialDespeckle(labels, width, height, passes = 1) {
  let src = labels;
  let dst = new Int16Array(labels.length);

  for (let p = 0; p < passes; p++) {
    dst.set(src);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const idx = row + x;
        const cur = src[idx];
        if (cur < 0) continue; // preserve transparency boundary strictly

        // Check 8 neighbours
        let sameCount = 0;
        let bestLbl = cur;
        let bestCnt = 0;

        const n0 = src[idx - width - 1];
        const n1 = src[idx - width];
        const n2 = src[idx - width + 1];
        const n3 = src[idx - 1];
        const n4 = src[idx + 1];
        const n5 = src[idx + width - 1];
        const n6 = src[idx + width];
        const n7 = src[idx + width + 1];

        const ns = [n0, n1, n2, n3, n4, n5, n6, n7];
        for (let i = 0; i < 8; i++) {
          if (ns[i] === cur) sameCount++;
        }
        if (sameCount >= 3) continue; // part of a real line or region

        // Find dominant opaque neighbour
        for (let i = 0; i < 8; i++) {
          const cand = ns[i];
          if (cand < 0 || cand === cur) continue;
          let cnt = 1;
          for (let j = i + 1; j < 8; j++) {
            if (ns[j] === cand) cnt++;
          }
          if (cnt > bestCnt) {
            bestCnt = cnt;
            bestLbl = cand;
          }
        }
        if (bestCnt >= 5) {
          dst[idx] = bestLbl;
        }
      }
    }
    if (p < passes - 1) {
      const tmp = src;
      src = dst;
      dst = tmp;
    }
  }

  return dst;
}

/**
 * Segment into 4-connected components and absorb regions smaller than minArea.
 * @param {Int16Array} inputLabels
 * @param {Array<object>} palette
 * @param {number} width
 * @param {number} height
 * @param {object} settings
 */
export function segmentRegions(inputLabels, palette, width, height, settings) {
  const total = width * height;
  if (total === 0 || palette.length === 0) {
    return { labels: inputLabels, palette, regionCount: 0, removedRegions: 0 };
  }

  const noiseRemoval = settings.noiseRemoval ?? 35;
  const detailPreservation = settings.detailPreservation ?? 60;
  const baseMinShape = settings.minShapeSize ?? 18;

  // Effective minimum pixel area scales gently with image size and detail preservation
  const imgScale = Math.max(0.5, (width * height) / (512 * 512));
  const detailFactor = 1.4 - (detailPreservation / 100) * 0.9; // 0.5..1.4
  const minArea = Math.max(2, Math.round(baseMinShape * Math.sqrt(imgScale) * detailFactor));

  // 1. Optional spatial despeckle pass (stronger block coherence when noiseRemoval is high)
  const despecklePasses = noiseRemoval >= 65 ? 3 : noiseRemoval >= 45 ? 2 : noiseRemoval >= 20 ? 1 : 0;
  const labels =
    despecklePasses > 0
      ? spatialDespeckle(inputLabels, width, height, despecklePasses)
      : new Int16Array(inputLabels);

  // 2. Iterative 4-connected component labelling
  const compId = new Int32Array(total);
  compId.fill(-1);
  const queue = new Int32Array(total);

  const compPixels = []; // for small components only, store pixel indices to remap quickly
  const compSizes = [];
  const compColors = [];
  let nextComp = 0;

  for (let i = 0; i < total; i++) {
    if (compId[i] !== -1) continue;
    const col = labels[i];
    if (col < 0) {
      compId[i] = -2; // transparent
      continue;
    }

    const cid = nextComp++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    compId[i] = cid;

    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;

      if (x > 0) {
        const n = p - 1;
        if (compId[n] === -1 && labels[n] === col) {
          compId[n] = cid;
          queue[tail++] = n;
        }
      }
      if (x < width - 1) {
        const n = p + 1;
        if (compId[n] === -1 && labels[n] === col) {
          compId[n] = cid;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = p - width;
        if (compId[n] === -1 && labels[n] === col) {
          compId[n] = cid;
          queue[tail++] = n;
        }
      }
      if (y < height - 1) {
        const n = p + width;
        if (compId[n] === -1 && labels[n] === col) {
          compId[n] = cid;
          queue[tail++] = n;
        }
      }
    }

    compSizes.push(tail);
    compColors.push(col);
    // Keep pixel list only for components that may be absorbed
    if (tail < minArea) {
      compPixels.push(queue.slice(0, tail));
    } else {
      compPixels.push(null);
    }
  }

  // 3. Absorb small regions into their most frequent bordering opaque colour
  const neighborCounts = new Int32Array(palette.length);
  let removedRegions = 0;

  for (let cid = 0; cid < nextComp; cid++) {
    const pixels = compPixels[cid];
    if (!pixels) continue;

    const curCol = compColors[cid];
    // Preserve thin dark outlines down to 40% of minArea when preserveOutlines is enabled
    const isOutlineCol = palette[curCol]?.isOutline;
    if (settings.preserveOutlines && isOutlineCol && pixels.length >= Math.max(3, minArea * 0.4)) {
      continue;
    }

    neighborCounts.fill(0);
    let bestCol = -1;
    let bestHits = 0;

    for (let k = 0; k < pixels.length; k++) {
      const p = pixels[k];
      const x = p % width;
      const y = (p - x) / width;

      const check = (n) => {
        const nc = labels[n];
        if (nc >= 0 && nc !== curCol) {
          const hits = ++neighborCounts[nc];
          if (hits > bestHits) {
            bestHits = hits;
            bestCol = nc;
          }
        }
      };

      if (x > 0) check(p - 1);
      if (x < width - 1) check(p + 1);
      if (y > 0) check(p - width);
      if (y < height - 1) check(p + width);
    }

    if (bestCol >= 0) {
      for (let k = 0; k < pixels.length; k++) {
        labels[pixels[k]] = bestCol;
      }
      removedRegions++;
    }
  }

  // 4. Recount palette pixels after segmentation cleanup
  const counts = new Uint32Array(palette.length);
  for (let i = 0; i < total; i++) {
    const c = labels[i];
    if (c >= 0) counts[c]++;
  }
  const updatedPalette = palette.map((p, idx) => ({
    ...p,
    count: counts[idx],
  }));

  return {
    labels,
    palette: updatedPalette,
    regionCount: Math.max(0, nextComp - removedRegions),
    removedRegions,
  };
}

