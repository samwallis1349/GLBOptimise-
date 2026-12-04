/**
 * Remove background (3 Dec 2026, user: "add an upload image feature, include a remove background feature").
 *
 * Runs in the browser, nothing is uploaded. For artwork on a plain or near-plain backdrop (logos, drawings,
 * product shots on white or a flat colour):
 *  1. the backdrop colour is the median of the image's edge pixels;
 *  2. a flood fill from every edge pixel takes the pixels close to that colour (so the same colour inside the art -
 *     a white shirt on a white backdrop - stays, as long as it is enclosed by the art);
 *  3. a soft band past the cut-off gives anti-aliased edges, and those edge pixels have the backdrop colour taken
 *     back out of them (no white halo on a dark tee);
 *  4. the result is cropped to what is left, with a little margin.
 * `strength` 2 widens the colour match for noisier or gradient backdrops.
 * An image that already has a transparent edge is returned as it is (`changed: false`).
 */
export interface RemoveBgResult {
  dataUrl: string;
  width: number;
  height: number;
  changed: boolean;
  /** Share of the picture that became transparent, 0..1. */
  removed: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = src;
  });
}

export async function removeBackground(src: string, strength = 1, maxDim = 1600): Promise<RemoveBgResult> {
  const img = await loadImage(src);
  const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * ratio));
  const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const n = w * h;

  // Edge pixels: the backdrop sample. Already transparent round the edge = nothing to do.
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const clearEdge = edge.filter((i) => d[i * 4 + 3] < 32).length;
  if (clearEdge > edge.length * 0.5) return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h, changed: false, removed: 0 };

  const opaque = edge.filter((i) => d[i * 4 + 3] >= 32);
  const median = (k: number) => {
    const v = opaque.map((i) => d[i * 4 + k]).sort((a, b) => a - b);
    return v[v.length >> 1] ?? 255;
  };
  const bg = [median(0), median(1), median(2)];

  // How far each pixel is from the backdrop (weighted RGB, roughly how different it looks).
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const dr = d[o] - bg[0], dg = d[o + 1] - bg[1], db = d[o + 2] - bg[2];
    dist[i] = Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
  }
  // Tolerance from how noisy the edge itself is, within sensible bounds.
  const edgeSpread = opaque.reduce((s, i) => s + dist[i], 0) / Math.max(1, opaque.length);
  const tol = Math.min(70, Math.max(14, edgeSpread * 2.5 + 12)) * (strength >= 2 ? 1.7 : 1);
  const soft = tol * 0.8;

  // Flood fill from the edges through backdrop-coloured pixels.
  const alpha = new Uint8ClampedArray(n).fill(255);
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  for (const i of edge) if (dist[i] < tol + soft && !seen[i]) { seen[i] = 1; stack.push(i); }
  let removed = 0;
  while (stack.length) {
    const i = stack.pop()!;
    const dv = dist[i];
    if (dv < tol) { alpha[i] = 0; removed++; }
    else { alpha[i] = Math.min(alpha[i], Math.round(255 * Math.min(1, (dv - tol) / soft))); continue; } // soft edge: stop here
    const x = i % w, y = (i / w) | 0;
    if (x > 0) { const j = i - 1; if (!seen[j] && dist[j] < tol + soft) { seen[j] = 1; stack.push(j); } }
    if (x < w - 1) { const j = i + 1; if (!seen[j] && dist[j] < tol + soft) { seen[j] = 1; stack.push(j); } }
    if (y > 0) { const j = i - w; if (!seen[j] && dist[j] < tol + soft) { seen[j] = 1; stack.push(j); } }
    if (y < h - 1) { const j = i + w; if (!seen[j] && dist[j] < tol + soft) { seen[j] = 1; stack.push(j); } }
  }

  // Apply, taking the backdrop colour back out of part-transparent edge pixels.
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = Math.min(alpha[i], d[o + 3]);
    if (a < 255 && a > 0) {
      const f = a / 255;
      for (let k = 0; k < 3; k++) d[o + k] = Math.max(0, Math.min(255, Math.round((d[o + k] - bg[k] * (1 - f)) / f)));
    }
    d[o + 3] = a;
    if (a > 8) {
      const x = i % w, y = (i / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  if (maxX < 0) throw new Error('That would remove the whole picture - try an image with a plainer background');

  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.03);
  const cx = Math.max(0, minX - pad), cy = Math.max(0, minY - pad);
  const cw = Math.min(w, maxX + pad + 1) - cx, ch = Math.min(h, maxY + pad + 1) - cy;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
  return { dataUrl: out.toDataURL('image/png'), width: cw, height: ch, changed: removed > 0, removed: removed / n };
}
