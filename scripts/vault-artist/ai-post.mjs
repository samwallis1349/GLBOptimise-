// Finish an AI-generated picture for the Vault: cut it out of its plain background, trim it, and (for sprite sheets)
// slice the grid into evenly sized, bottom-aligned frames. Run by the Vault Artist in Habitat after an image model
// has drawn the picture on a flat white background (his prompt wrapper asks for that).
//
//   node scripts/vault-artist/ai-post.mjs --in <png|jpg|webp> --dir <out dir> --id <id> --mode cutout
//   node scripts/vault-artist/ai-post.mjs --in sheet.png --dir out --id hero-walk --mode sheet --cols 4 --rows 2 [--frame 256]
//   node scripts/vault-artist/ai-post.mjs --in map.png --dir out --id island --mode none
//
// Writes to --dir:
//   <id>.png        full size: transparent cutout (cutout), packed sheet (sheet) or the picture as it is (none)
//   <id>.webp       1400 px preview, <id>-sm.webp 560 px (transparency kept)
//   <id>.json       { mode, width, height, frames?, cols?, rows?, frame? }
//
// The cutout: the background colour is read from the picture's border, then flood-filled in from the edges with a
// soft band (so enclosed areas of the subject that happen to be white stay), and edge pixels are un-mixed from the
// background so there's no white halo.
import { resolve } from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import { launch, save, args, dataUrl } from './lib/browser.mjs';

const a = args();
if (!a.in || !a.dir || !a.id) { console.error('Pass --in <file> --dir <out dir> --id <id> [--mode cutout|sheet|none]'); process.exit(1); }
if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(a.id)) { console.error('The id must be lowercase letters, numbers and dashes'); process.exit(1); }
const mode = ['cutout', 'sheet', 'none'].includes(a.mode) ? a.mode : 'cutout';
const cols = Math.max(1, Math.min(8, Number(a.cols) || 4));
const rows = Math.max(1, Math.min(8, Number(a.rows) || 2));
const frame = Math.max(64, Math.min(512, Number(a.frame) || 256));
const dir = resolve(a.dir);

const { browser, page } = await launch({ width: 800, height: 600 });
console.log(`Finishing ${a.id} (${mode})`);
const out = await page.evaluate(async ({ src, mode, cols, rows, frame }) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);

  if (mode !== 'none') {
    const id = ctx.getImageData(0, 0, W, H);
    const d = id.data;
    // Background colour: the median of the border pixels, channel by channel.
    const border = [];
    for (let x = 0; x < W; x += 2) border.push(x * 4, ((H - 1) * W + x) * 4);
    for (let y = 0; y < H; y += 2) border.push(y * W * 4, (y * W + W - 1) * 4);
    const med = (k) => { const v = border.map((i) => d[i + k]).sort((p, q) => p - q); return v[v.length >> 1]; };
    const bg = [med(0), med(1), med(2)];
    const T0 = 14, T1 = 52; // fully background below T0, fully subject above T1, soft in between
    const dist = new Float32Array(W * H);
    for (let p = 0; p < W * H; p++) {
      const i = p * 4;
      dist[p] = Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);
    }
    const seen = new Uint8Array(W * H);
    const q = new Int32Array(W * H);
    let head = 0, tail = 0;
    const push = (p) => { if (!seen[p] && dist[p] < T1) { seen[p] = 1; q[tail++] = p; } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
    for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    while (head < tail) {
      const p = q[head++];
      const x = p % W, y = (p / W) | 0;
      if (x > 0) push(p - 1);
      if (x < W - 1) push(p + 1);
      if (y > 0) push(p - W);
      if (y < H - 1) push(p + W);
    }
    for (let p = 0; p < W * H; p++) {
      if (!seen[p]) continue;
      const i = p * 4;
      const al = dist[p] <= T0 ? 0 : (dist[p] - T0) / (T1 - T0);
      if (al <= 0) { d[i + 3] = 0; continue; }
      for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - bg[k] * (1 - al)) / al)); // un-mix the halo
      d[i + 3] = Math.round(al * 255);
    }
    ctx.putImageData(id, 0, 0);
  }

  const bbox = (c, x0, y0, w, h) => {
    const px = c.getImageData(x0, y0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 12) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    return maxX < 0 ? null : { x: x0 + minX, y: y0 + minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  let result = cv;
  const meta = { mode, width: W, height: H };
  if (mode === 'cutout') {
    const b = bbox(ctx, 0, 0, W, H);
    if (b) {
      const pad = Math.round(Math.max(b.w, b.h) * 0.04);
      const t = Object.assign(document.createElement('canvas'), { width: b.w + pad * 2, height: b.h + pad * 2 });
      t.getContext('2d').drawImage(cv, b.x, b.y, b.w, b.h, pad, pad, b.w, b.h);
      result = t;
      Object.assign(meta, { width: t.width, height: t.height });
    }
  } else if (mode === 'sheet') {
    // Image models rarely keep to the grid they're asked for, so each figure is found on its own: the cut-out's
    // blobs on a coarse mask (4 px cells, grown by 2 cells so a cape or plume joins its body), tiny specks dropped,
    // put in reading order (rows by height, then left to right), and packed into even, bottom-aligned frames.
    const S = 4, mw = Math.ceil(W / S), mh = Math.ceil(H / S);
    const px = ctx.getImageData(0, 0, W, H).data;
    const on = new Uint8Array(mw * mh);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 40) on[((y / S) | 0) * mw + ((x / S) | 0)] = 1;
    const R = 2, grown = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      if (!on[y * mw + x]) continue;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < mh && xx >= 0 && xx < mw) grown[yy * mw + xx] = 1; }
    }
    const label = new Int32Array(mw * mh).fill(-1);
    const blobs = [];
    for (let i = 0; i < mw * mh; i++) {
      if (!grown[i] || label[i] >= 0) continue;
      const b = { minX: mw, minY: mh, maxX: -1, maxY: -1, cells: 0 };
      const stack = [i]; label[i] = blobs.length;
      while (stack.length) {
        const p = stack.pop(), x = p % mw, y = (p / mw) | 0;
        if (on[p]) { b.cells++; if (x < b.minX) b.minX = x; if (x > b.maxX) b.maxX = x; if (y < b.minY) b.minY = y; if (y > b.maxY) b.maxY = y; }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy, q = yy * mw + xx;
          if (xx >= 0 && xx < mw && yy >= 0 && yy < mh && grown[q] && label[q] < 0) { label[q] = blobs.length; stack.push(q); }
        }
      }
      if (b.maxX >= 0) blobs.push(b);
    }
    const big = Math.max(1, ...blobs.map((b) => b.cells));
    let figs = blobs.filter((b) => b.cells > big * 0.12).map((b) => ({ x: b.minX * S, y: b.minY * S, w: (b.maxX - b.minX + 1) * S, h: (b.maxY - b.minY + 1) * S }));
    // Figures drawn touching come out as one wide blob: split it at its thinnest columns into as many as fit.
    const medW = figs.map((f) => f.w).sort((p, q) => p - q)[figs.length >> 1] || 1;
    figs = figs.flatMap((f) => {
      const parts = Math.round(f.w / medW);
      if (parts < 2 || f.w < medW * 1.6) return [f];
      const col = new Float32Array(f.w);
      for (let x = 0; x < f.w; x++) for (let y = 0; y < f.h; y += 2) col[x] += px[((f.y + y) * W + f.x + x) * 4 + 3];
      const cuts = [0];
      for (let i = 1; i < parts; i++) {
        const c = Math.round((i * f.w) / parts), r = Math.round(medW * 0.3);
        let best = c;
        for (let x = Math.max(1, c - r); x < Math.min(f.w - 1, c + r); x++) if (col[x] < col[best]) best = x;
        cuts.push(best);
      }
      cuts.push(f.w);
      return cuts.slice(1).map((e, i) => ({ x: f.x + cuts[i], y: f.y, w: e - cuts[i], h: f.h }));
    });
    const medH = figs.map((f) => f.h).sort((p, q) => p - q)[figs.length >> 1] || 1;
    figs.sort((p, q) => (p.y + p.h) - (q.y + q.h));
    const lines = [];
    for (const f of figs) { const l = lines.find((r) => Math.abs((r[0].y + r[0].h) - (f.y + f.h)) < medH * 0.5); if (l) l.push(f); else lines.push([f]); }
    figs = lines.flatMap((l) => l.sort((p, q) => p.x - q.x));
    const n = Math.max(1, figs.length);
    const oc = Math.min(cols, n), orows = Math.ceil(n / oc);
    const biggest = Math.max(1, ...figs.map((b) => Math.max(b.w, b.h)));
    const k = (frame * 0.9) / biggest;
    const t = Object.assign(document.createElement('canvas'), { width: frame * oc, height: frame * orows });
    const tc = t.getContext('2d');
    tc.imageSmoothingQuality = 'high';
    figs.forEach((b, i) => {
      const fx = (i % oc) * frame, fy = Math.floor(i / oc) * frame;
      const w = b.w * k, h = b.h * k;
      tc.drawImage(cv, b.x, b.y, b.w, b.h, fx + (frame - w) / 2, fy + frame * 0.95 - h, w, h);
    });
    result = t;
    Object.assign(meta, { width: t.width, height: t.height, cols: oc, rows: orows, frame, frames: figs.length, asked: cols * rows });
  }

  const shot = (maxW) => {
    const s = Math.min(1, maxW / result.width);
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(result.width * s), height: Math.round(result.height * s) });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(result, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.9);
  };
  return { png: result.toDataURL('image/png'), big: shot(1400), small: shot(560), meta };
}, { src: await dataUrl(resolve(a.in)), mode, cols, rows, frame });

await mkdir(dir, { recursive: true });
await save(resolve(dir, `${a.id}.png`), out.png);
await save(resolve(dir, `${a.id}.webp`), out.big);
await save(resolve(dir, `${a.id}-sm.webp`), out.small);
await writeFile(resolve(dir, `${a.id}.json`), JSON.stringify(out.meta, null, 2));
await browser.close();
console.log(`Done. ${out.meta.width} × ${out.meta.height}${out.meta.frames ? ` · ${out.meta.frames} frames` : ''}`);
