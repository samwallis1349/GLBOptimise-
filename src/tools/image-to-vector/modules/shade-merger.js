/**
 * Intelligent Perceptual Shade Merger.
 *
 * Merges perceptually close colour clusters in OKLab space according to the
 * `shadeMerging` control (0–100), while respecting `preserveOutlines`,
 * `preserveShadows`, and `preserveHighlights`.
 */

import { oklabToRgb, rgbToHex } from './colour-quantizer.js';

function oklabDistance(c1, c2) {
  const dL = c1.L - c2.L;
  const da = (c1.a - c2.a) * 1.85;
  const db = (c1.bLab - c2.bLab) * 1.85;
  return Math.sqrt(dL * dL + da * da + db * db);
}

function hueAngleDiffDeg(a1, b1, a2, b2) {
  const h1 = Math.atan2(b1, a1);
  const h2 = Math.atan2(b2, a2);
  let diff = Math.abs(h1 - h2) * (180 / Math.PI);
  if (diff > 180) diff = 360 - diff;
  return diff;
}

/**
 * Merge similar shades in OKLab space while strictly protecting distinct hues
 * (e.g. never merge crimson red into brown/grey or teal into neutral).
 * @param {Int16Array} labels
 * @param {Array<object>} palette
 * @param {object} settings
 */
export function mergeShades(labels, palette, settings) {
  const strength = settings.shadeMerging ?? 28;
  if (strength <= 0 || palette.length <= 2) {
    return { labels, palette };
  }

  // At low colour counts (<= 6), only merge genuine near-duplicate shades so the user's
  // requested 4-6 block colours stay vivid and distinct instead of collapsing to sepia/grey.
  const lowKScale = palette.length <= 5 ? 0.48 : palette.length <= 8 ? 0.72 : 1.0;
  // OKLab distance threshold: 0.015 (subtle) to 0.135 (aggressive)
  const threshold = (0.015 + (strength / 100) * 0.12) * lowKScale;

  // Work on mutable copy of palette sorted by dominance when merging
  const clusters = palette.map((c, idx) => ({
    ...c,
    origIds: [idx],
    alive: true,
  }));

  const isProtected = (a, b) => {
    const cA = Math.hypot(a.a, a.bLab);
    const cB = Math.hypot(b.a, b.bLab);

    // Protect distinct chromatic hues (e.g. red vs gold vs teal) from ever merging
    if (cA > 0.045 && cB > 0.045) {
      if (hueAngleDiffDeg(a.a, a.bLab, b.a, b.bLab) > 32) return true;
    }
    // Protect a vivid block colour from being muddied into a neutral grey/brown
    if ((cA > 0.08 && cB < 0.035) || (cB > 0.08 && cA < 0.035)) {
      return true;
    }
    // Don't merge dark outlines into non-outline fills when preserveOutlines is on
    if (settings.preserveOutlines && a.isOutline !== b.isOutline) {
      if (Math.abs(a.L - b.L) > 0.08) return true;
    }
    // Don't merge bright highlights into midtones when preserveHighlights is on
    if (settings.preserveHighlights && a.isHighlight !== b.isHighlight) {
      if (Math.abs(a.L - b.L) > 0.09) return true;
    }
    // Don't merge shadows into bright midtones when preserveShadows is on
    if (settings.preserveShadows && a.isShadow !== b.isShadow) {
      if (Math.abs(a.L - b.L) > 0.12) return true;
    }
    return false;
  };

  let aliveCount = clusters.length;
  while (aliveCount > 2) {
    let bestI = -1;
    let bestJ = -1;
    let bestDist = threshold;

    for (let i = 0; i < clusters.length; i++) {
      if (!clusters[i].alive) continue;
      for (let j = i + 1; j < clusters.length; j++) {
        if (!clusters[j].alive) continue;
        if (isProtected(clusters[i], clusters[j])) continue;
        const d = oklabDistance(clusters[i], clusters[j]);
        if (d < bestDist) {
          bestDist = d;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestI < 0) break;

    // Absorb smaller cluster into larger cluster using weighted OKLab average
    const keeper = clusters[bestI].count >= clusters[bestJ].count ? clusters[bestI] : clusters[bestJ];
    const donor = keeper === clusters[bestI] ? clusters[bestJ] : clusters[bestI];

    const totalW = keeper.count + donor.count;
    keeper.L = (keeper.L * keeper.count + donor.L * donor.count) / totalW;
    keeper.a = (keeper.a * keeper.count + donor.a * donor.count) / totalW;
    keeper.bLab = (keeper.bLab * keeper.count + donor.bLab * donor.count) / totalW;
    keeper.count = totalW;
    keeper.isOutline = keeper.isOutline || donor.isOutline;
    keeper.isShadow = keeper.isShadow || donor.isShadow;
    keeper.isHighlight = keeper.isHighlight || donor.isHighlight;
    keeper.origIds.push(...donor.origIds);
    donor.alive = false;
    aliveCount--;
  }

  // Compact surviving palette and remap pixel labels
  const remap = new Int16Array(palette.length);
  const nextPalette = [];

  for (const c of clusters) {
    if (!c.alive) continue;
    const newId = nextPalette.length;
    for (const orig of c.origIds) {
      remap[orig] = newId;
    }
    const [r, g, b] = oklabToRgb(c.L, c.a, c.bLab);
    nextPalette.push({
      id: newId,
      r,
      g,
      b,
      hex: rgbToHex(r, g, b),
      L: c.L,
      a: c.a,
      bLab: c.bLab,
      count: c.count,
      isOutline: c.isOutline,
      isShadow: c.isShadow,
      isHighlight: c.isHighlight,
    });
  }

  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    if (lbl >= 0) {
      labels[i] = remap[lbl];
    }
  }

  return { labels, palette: nextPalette };
}

