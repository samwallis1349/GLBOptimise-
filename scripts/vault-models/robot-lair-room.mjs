// Robot Lair room picture for the Shop page (4 Dec 2026, user: "change the Robot lair to this isometric map ... change
// the coming soon to this map"): the user's steampunk workshop render, its black backdrop cut out (flood fill from the
// edges), the generator's corner label painted over (it sits on the empty black backdrop), trimmed to the room.
//   node scripts/vault-models/robot-lair-room.mjs <source.jpg>  ->  public/vault/lair/robot-lair.webp
import sharp from 'sharp';
const src = process.argv[2];
const out = 'public/vault/lair/robot-lair.webp';
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
// the corner label: bottom right, on the backdrop
for (let y = 1010; y < 1110; y++) for (let x = 1740; x < 2000; x++) { const i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; }
const dark = (p) => { const i = p * 4; return Math.max(data[i], data[i + 1], data[i + 2]) < 22; };
const seen = new Uint8Array(W * H); const stack = [];
for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
while (stack.length) {
  const p = stack.pop(); if (seen[p] || !dark(p)) continue; seen[p] = 1;
  const x = p % W, y = (p / W) | 0;
  if (x > 0) stack.push(p - 1); if (x < W - 1) stack.push(p + 1); if (y > 0) stack.push(p - W); if (y < H - 1) stack.push(p + W);
}
for (let p = 0; p < W * H; p++) {
  if (seen[p]) { data[p * 4 + 3] = 0; continue; }
  const x = p % W, y = (p / W) | 0;
  if ((x > 0 && seen[p - 1]) || (x < W - 1 && seen[p + 1]) || (y > 0 && seen[p - W]) || (y < H - 1 && seen[p + W])) {
    const i = p * 4; data[i + 3] = Math.min(255, Math.max(data[i], data[i + 1], data[i + 2]) * 6); // soft rim
  }
}
const img = sharp(data, { raw: { width: W, height: H, channels: 4 } });
const trimmed = await img.png().toBuffer().then((b) => sharp(b).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true }));
console.log('trim offset', trimmed.info.trimOffsetLeft, trimmed.info.trimOffsetTop, trimmed.info.width, trimmed.info.height);
await sharp(trimmed.data).webp({ quality: 88, alphaQuality: 92 }).toFile(out);
console.log(out);
