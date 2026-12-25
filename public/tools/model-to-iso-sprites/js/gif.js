/**
 * A small transparent animated GIF encoder (18 Dec 2026, for the Character Pack's GIF_Previews). GIF89a, one global
 * 256-colour palette for the whole animation (index 0 = transparent), LZW, loops forever. No library needed.
 */

/** Palette from every frame: 5-bit-per-channel buckets, the 255 most used (index 0 stays transparent). */
function buildPalette(frames) {
  const counts = new Map();
  for (const f of frames) {
    const d = f.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 255).map(([k]) => k);
  const rgb = new Uint8Array(256 * 3);
  top.forEach((k, n) => {
    const i = (n + 1) * 3;
    rgb[i] = ((k >> 10) & 31) * 8 + 4; rgb[i + 1] = ((k >> 5) & 31) * 8 + 4; rgb[i + 2] = (k & 31) * 8 + 4;
  });
  return { rgb, used: top.length + 1 };
}

/** Nearest palette entry for a 15-bit colour, cached. */
function makeMapper({ rgb, used }) {
  const cache = new Int16Array(32768).fill(-1);
  return (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let hit = cache[key];
    if (hit >= 0) return hit;
    let best = 1, bestD = Infinity;
    for (let n = 1; n < used; n++) {
      const dr = rgb[n * 3] - r, dg = rgb[n * 3 + 1] - g, db = rgb[n * 3 + 2] - b;
      const dist = dr * dr * 2 + dg * dg * 3 + db * db;
      if (dist < bestD) { bestD = dist; best = n; }
    }
    cache[key] = best;
    return best;
  };
}

/** GIF LZW (variable code size, clear at 4096), as packed bytes. */
function lzw(indices, minCode = 8) {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, next = eoi + 1;
  let dict = new Map();
  const out = [];
  let acc = 0, bits = 0;
  const emit = (code) => { acc |= code << bits; bits += size; while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; } };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const code = dict.get(key);
    if (code !== undefined) { prefix = code; continue; }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      dict = new Map(); size = minCode + 1; next = eoi + 1;
    } else {
      if (next >= 1 << size) size++;
      dict.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bits > 0) out.push(acc & 255);
  return out;
}

/**
 * frames: ImageData[] (all the same size). delayMs: time per frame. Returns a Blob (image/gif).
 * Transparent pixels (alpha < 128) stay transparent; each frame clears the last (disposal 2).
 */
export function encodeGif(frames, { delayMs = 83 } = {}) {
  if (!frames.length) throw new Error('No frames for the GIF.');
  const { width: w, height: h } = frames[0];
  const pal = buildPalette(frames);
  const map = makeMapper(pal);
  const bytes = [];
  const push16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
  const ascii = (s) => { for (const c of s) bytes.push(c.charCodeAt(0)); };
  ascii('GIF89a');
  push16(w); push16(h);
  bytes.push(0xf7, 0, 0); // global colour table, 8 bits, 256 entries
  for (const b of pal.rgb) bytes.push(b);
  bytes.push(0x21, 0xff, 11); ascii('NETSCAPE2.0'); bytes.push(3, 1, 0, 0, 0); // loop forever
  const delay = Math.max(2, Math.round(delayMs / 10));
  const idx = new Uint8Array(w * h);
  for (const f of frames) {
    const d = f.data;
    for (let p = 0, i = 0; p < idx.length; p++, i += 4) idx[p] = d[i + 3] < 128 ? 0 : map(d[i], d[i + 1], d[i + 2]);
    bytes.push(0x21, 0xf9, 4, 0x09); push16(delay); bytes.push(0, 0); // disposal 2, transparent index 0
    bytes.push(0x2c); push16(0); push16(0); push16(w); push16(h); bytes.push(0);
    bytes.push(8);
    const data = lzw(idx, 8);
    for (let i = 0; i < data.length; i += 255) {
      const n = Math.min(255, data.length - i);
      bytes.push(n);
      for (let j = 0; j < n; j++) bytes.push(data[i + j]);
    }
    bytes.push(0);
  }
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}
