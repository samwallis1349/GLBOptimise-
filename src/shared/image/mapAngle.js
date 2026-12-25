/**
 * Camera angle of an isometric map, worked out from its pixels in the browser.
 *
 * Streets, walls and roof edges run along two ground directions that are at
 * right angles in the world. Seen from a camera tilted `t` above the ground
 * their on-screen slopes multiply to sin²(t), whichever way the map is turned:
 *   slopeA = tan(turn) · sin(t)      slopeB = sin(t) / tan(turn)
 * So the two strongest line directions give the tilt. A 2:1 map has slopes of
 * 0.5 (26.6° on screen), which is a camera angle of 30°.
 *
 * Pure maths on RGBA pixels, no DOM, so node --test can cover it.
 */

const BINS = 360; // half-degree bins over 180° of line direction
const DEG = Math.PI / 180;
export const ANALYSIS_SIDE = 900;

export const tiltFromSlopes = (a, b) => Math.asin(Math.min(1, Math.sqrt(Math.abs(a * b)))) / DEG;
/** On-screen slope of a 45°-turned ground line, in degrees: 30° camera → 26.6°. */
export const lineAngleFromTilt = (tilt) => Math.atan(Math.sin(tilt * DEG)) / DEG;
export const tiltFromLineAngle = (line) => Math.asin(Math.min(1, Math.tan(line * DEG))) / DEG;

function grey({ data, width, height }) {
  const n = width * height, luma = new Float32Array(n), solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    solid[i] = data[i * 4 + 3] > 200 ? 1 : 0;
    luma[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  return { luma, solid };
}

/** Separable [1 4 6 4 1] blur, run three times so stair-stepped pixel art still reads as straight lines. */
function blur(src, w, h) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w, a = Math.max(0, x - 2), b = Math.max(0, x - 1), d = Math.min(w - 1, x + 1), e = Math.min(w - 1, x + 2);
    tmp[i + x] = (src[i + a] + src[i + e] + 4 * (src[i + b] + src[i + d]) + 6 * src[i + x]) / 16;
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - 2) * w, b = Math.max(0, y - 1) * w, d = Math.min(h - 1, y + 1) * w, e = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) out[y * w + x] = (tmp[a + x] + tmp[e + x] + 4 * (tmp[b + x] + tmp[d + x]) + 6 * tmp[y * w + x]) / 16;
  }
  return out;
}

/** Votes for line direction from every pixel whose neighbourhood is one clean straight edge. */
function directionVotes(luma, solid, w, h) {
  const n = w * h;
  let xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!solid[i] || !solid[i - 1] || !solid[i + 1] || !solid[i - w] || !solid[i + w]) continue;
    const gx = (luma[i - w + 1] + 2 * luma[i + 1] + luma[i + w + 1] - luma[i - w - 1] - 2 * luma[i - 1] - luma[i + w - 1]) / 8;
    const gy = (luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1] - luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1]) / 8;
    xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy;
  }
  xx = blur(xx, w, h); yy = blur(yy, w, h); xy = blur(xy, w, h);
  const votes = [0, 1, 2, 3].map(() => new Float32Array(BINS)); // one histogram per quarter of the picture
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, sum = xx[i] + yy[i];
    if (sum < 6) continue;
    const spread = Math.hypot(xx[i] - yy[i], 2 * xy[i]), clean = spread / sum;
    if (clean < 0.9) continue;
    // Direction of the line itself: at right angles to the gradient. 0° = flat, + = downhill to the right.
    let dir = 0.5 * Math.atan2(2 * xy[i], xx[i] - yy[i]) / DEG + 90;
    if (dir >= 180) dir -= 180;
    const at = dir * 2, lo = Math.floor(at), f = at - lo;
    const weight = Math.min(12, Math.sqrt(sum)) * (clean - 0.85); // capped, so a few harsh edges can't outvote the map
    const v = votes[(y > h / 2 ? 2 : 0) + (x > w / 2 ? 1 : 0)];
    v[lo % BINS] += weight * (1 - f); v[(lo + 1) % BINS] += weight * f;
  }
  return votes;
}

function smooth(hist) {
  const out = new Float32Array(BINS), k = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06];
  for (let i = 0; i < BINS; i++) for (let j = -3; j <= 3; j++) out[i] += hist[(i + j + BINS) % BINS] * k[j + 3];
  return out;
}

/** Strongest direction between two angles, as { deg, height } above the local background. */
function peak(hist, from, to) {
  let best = -1, bin = -1;
  for (let b = Math.ceil(from * 2); b <= to * 2; b++) if (hist[b] > best) { best = hist[b]; bin = b; }
  let w = 0, s = 0;
  for (let j = -3; j <= 3; j++) { const v = Math.max(0, hist[(bin + j + BINS) % BINS] - best * 0.4); w += v; s += v * j; }
  return { deg: (bin + (w ? s / w : 0)) / 2, height: best };
}

const MIN_LINE = 8, MAX_LINE = 56;

function solve(hist) {
  const s = smooth(hist);
  const right = peak(s, MIN_LINE, MAX_LINE), left = peak(s, 180 - MAX_LINE, 180 - MIN_LINE);
  const a = right.deg, b = 180 - left.deg;
  return { a, b, tilt: tiltFromSlopes(Math.tan(a * DEG), Math.tan(b * DEG)), right, left };
}

/**
 * @param {{data: Uint8ClampedArray, width: number, height: number}} image RGBA pixels
 * @returns {{ degrees: number|null, confidence: 'high'|'low'|'none', turn: number }}
 *   degrees: camera angle, or null when the picture has no clear ground directions.
 *   turn: how the ground grid is turned; 45 is the usual even diamond.
 */
export function measureMapAngle(image) {
  const { width: w, height: h } = image;
  const none = { degrees: null, confidence: 'none', turn: 45 };
  if (!w || !h || w < 48 || h < 48) return none;
  const { luma, solid } = grey(image);
  const quarters = directionVotes(blur(blur(blur(luma, w, h), w, h), w, h), solid, w, h);
  const total = new Float32Array(BINS);
  for (const q of quarters) for (let i = 0; i < BINS; i++) total[i] += q[i];
  let sum = 0;
  for (const v of total) sum += v;
  if (sum < w * h * 0.0015) return none;

  const r = solve(total);
  const mean = sum / BINS;
  const strength = Math.min(r.right.height, r.left.height) / mean; // 1 = no preferred direction at all
  const balance = Math.min(r.right.height, r.left.height) / Math.max(r.right.height, r.left.height);
  const degrees = Math.round(r.tilt * 10) / 10;
  if (!Number.isFinite(degrees) || strength < 1.6) {
    // One clear direction only (a lone bridge or street): right if the grid is an even diamond, so only an estimate.
    const main = r.right.height > r.left.height ? r.a : r.b;
    if (Math.max(r.right.height, r.left.height) / mean < 2.4 || main < 14 || main > 40) return none;
    return { degrees: Math.round(tiltFromLineAngle(main) * 10) / 10, confidence: 'low', turn: 45 };
  }

  // Streets that lean differently across the picture (perspective, or a loosely drawn map) make it an estimate.
  const parts = quarters.map((q) => { let t = 0; for (const v of q) t += v; return t > sum * 0.08 ? solve(q) : null; }).filter(Boolean);
  const range = (f) => { const v = parts.map(f); return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0; };
  const drift = Math.max(range((p) => p.a), range((p) => p.b));
  const turn = Math.atan(Math.sqrt(Math.tan(r.a * DEG) / Math.tan(r.b * DEG))) / DEG;
  return {
    degrees,
    confidence: strength >= 2.6 && balance >= 0.35 && drift < 5 ? 'high' : 'low',
    turn: Math.round(turn * 10) / 10,
  };
}

/** Measures a loaded image, bitmap or canvas in the browser. Nothing is uploaded. */
export function measureImageAngle(source) {
  const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
  if (!w || !h) return { degrees: null, confidence: 'none', turn: 45 };
  const k = Math.min(1, ANALYSIS_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return measureMapAngle(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

/** "30.2°" when clear, "~30°" for an estimate, "" when unknown. */
export const formatMapAngle = ({ degrees, confidence }) => (degrees == null ? '' : confidence === 'high' ? `${degrees}°` : `~${Math.round(degrees)}°`);
