// Robot Lair arm, from the Model to Iso Sprites tool (5 Dec 2026, user: "put our robot and arm through the sprite tool,
// keep as much detail as possible"). Steps:
//   1. node scripts/vault-models/arm-lair-sprites.mjs --height 1.9 --spec '<spec>' --glb arm/robot-arm.glb
//      (the pick-and-place baked into PlaceA/PlaceB/Idle clips + robot-arm.json: claw and base in world space)
//   2. node scripts/vault-models/iso-tool-export.mjs arm/robot-arm.glb arm.zip --clips PlaceA,PlaceB,Idle --dirs 4
//      --frames 22 --tile hd
//   3. node scripts/vault-models/arm-iso-pack.mjs <frames dir> <robot-arm.json> public/vault/lair/arm
// The tool draws the model unturned in its "sw" view, centred on its Home-pose footprint with its feet at y = 0, from
// a 30 deg camera turned 45 deg, at tileW / sqrt 2 px per metre; so the claw's spot in every frame follows from its
// world position. arm.json gets the frame size, the base point (foot), the claw per frame and the drawn size (span)
// that keeps the lair's scale (PX_PER_M room px per metre).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const [src, infoFile, outArg] = process.argv.slice(2);
if (!src || !infoFile || !outArg) throw new Error('usage: arm-iso-pack.mjs <frames dir> <robot-arm.json> <out dir>');
const out = path.resolve(outArg);
const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
const metaFile = fs.readdirSync(src).find((f) => f.endsWith('-sprites.json'));
const name = metaFile.replace(/-sprites\.json$/, '');
const meta = JSON.parse(fs.readFileSync(path.join(src, metaFile), 'utf8'));
const first = Object.values(meta.frames)[0];
const N = first.frame.w;
const ax = first.pivot.x * N, ay = first.pivot.y * N;
const tileW = meta.meta.tile.w;
const ppm = tileW / Math.SQRT2;
const e = ((meta.meta.cameraAngle ?? 30) * Math.PI) / 180;
const PX_PER_M = 340 / 2.8; // lairGeometry.js
const toFrame = ([x, y, z]) => {
  const X = x - info.rest.cx, Y = y - info.rest.minY, Z = z - info.rest.cz;
  const sx = (X - Z) / Math.SQRT2;
  const sy = (-Math.sin(e) * (X + Z)) / Math.SQRT2 + Math.cos(e) * Y;
  return [(ax + sx * ppm) / N, (ay - sy * ppm) / N];
};
// --dir se: a model pre-turned -90 deg (scripts/vault-models/turn-glb.mjs) exported in the tool's one-view mode ("se") is the sw
// view of the original, at a third of the render time
const DIR = (() => { const i = process.argv.indexOf('--dir'); return i > 0 ? process.argv[i + 1] : 'sw'; })();
const files = (anim) => fs.readdirSync(src).filter((f) => new RegExp(`^${name}_iso_${anim}_${DIR}_\\d+\\.png$`).test(f)).sort().map((f) => path.join(src, f));
// a webp is at most 16383 px wide, so a 44-frame strip of 768 px HD cells is shrunk to fit (--frame, default the most
// that fits); the claw and foot are fractions of the frame, so they hold at any size
const longest = Math.max(info.place, 1);
const F = Math.min(N, Number(process.argv[process.argv.indexOf('--frame') + 1]) || Math.floor(16383 / longest));
const strip = async (list, file) => {
  const cells = await Promise.all(list.map((f) => sharp(f).resize(F, F, { kernel: 'lanczos3' }).png().toBuffer()));
  await sharp({ create: { width: F * list.length, height: F, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(cells.map((c, i) => ({ input: c, left: i * F, top: 0 })))
    .webp({ quality: 90, alphaQuality: 95 }).toFile(file);
  return fs.statSync(file).size;
};
const place = [...files('placea'), ...files('placeb')];
const idle = files('idle');
if (place.length !== info.place) throw new Error(`expected ${info.place} place frames, got ${place.length}`);
fs.mkdirSync(out, { recursive: true });
console.log('place', place.length, await strip(place, path.join(out, 'place.webp')));
console.log('idle', idle.length, await strip(idle, path.join(out, 'idle.webp')));
const foot = toFrame(info.base).map((v) => +v.toFixed(4));
const arm = {
  frame: F, fps: 10, foot, span: Math.round((N * PX_PER_M) / ppm), frames: { place: place.length, idle: idle.length },
  grab: info.grab, release: info.release, tcp: info.tcp.map((p) => toFrame(p).map((v) => +v.toFixed(4))),
  source: 'Model to Iso Sprites tool, HD tile',
};
fs.writeFileSync(path.join(out, 'arm.json'), JSON.stringify(arm));
console.log({ frame: F, cell: N, foot, span: arm.span, grab: arm.grab, release: arm.release, tcp0: arm.tcp[0], tcpGrab: arm.tcp[arm.grab] });
