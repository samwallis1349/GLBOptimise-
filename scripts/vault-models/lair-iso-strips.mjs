// Robot Lair character sprites from an "AssetBench Model to Iso Sprites" export (4-5 Dec 2026, user:
// "benchbot_viewer-iso-frames.zip <- change the robots in lair for these" / "runestone_guardian-iso-frames.zip <- add one
// of these characters"). Packs the per-frame PNGs (anchor in <name>-sprites.json) into the lair's WebP strips:
//   walk-<yaw>.webp  iso_walk_<dir>, every STEP-th frame
//   idle-<yaw>.webp  iso_idle_<dir> if the export has an idle, else one standing frame of the walk
// yaw is the lair's grid facing: 0 = down-left (sw), 90 = down-right (se), 180 = up-right (ne), 270 = up-left (nw).
//   node scripts/vault-models/lair-iso-strips.mjs <frames dir> <out dir> [--step 2] [--anims paint]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const [src, outArg] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
if (!src || !outArg) throw new Error('usage: lair-iso-strips.mjs <frames dir> <out dir> [--step N]');
const out = path.resolve(outArg);
const metaFile = fs.readdirSync(src).find((f) => f.endsWith('-sprites.json'));
const name = metaFile.replace(/-sprites\.json$/, '');
const meta = JSON.parse(fs.readFileSync(path.join(src, metaFile), 'utf8'));
const first = Object.values(meta.frames)[0];
const N = first.frame.w;
const DIRS = { 0: 'sw', 90: 'se', 180: 'ne', 270: 'nw' };
const STEP = Number(arg('step', 1));
fs.mkdirSync(out, { recursive: true });

const files = (anim, dir) => fs.readdirSync(src).filter((f) => new RegExp(`^${name}_iso_${anim}_${dir}_\\d+\\.png$`).test(f)).sort().map((f) => path.join(src, f));
const strip = async (list, file) => {
  await sharp({ create: { width: N * list.length, height: N, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(list.map((f, i) => ({ input: f, left: i * N, top: 0 })))
    .webp({ quality: 88, alphaQuality: 92 }).toFile(file);
  return fs.statSync(file).size;
};
const counts = {};
// --anims paint,work: other clips as <anim>-<yaw>.webp strips (5 Dec 2026: the robot's painting clip); no walk/idle then
const ANIMS = arg('anims', '') ? arg('anims').split(',') : null;
if (ANIMS) {
  for (const [yaw, dir] of Object.entries(DIRS)) {
    for (const anim of ANIMS) {
      const list = files(anim, dir).filter((_, i) => i % STEP === 0);
      if (!list.length) throw new Error(`no ${anim} frames for ${dir}`);
      counts[anim] = list.length;
      console.log(`${anim}-${yaw}`, list.length, await strip(list, path.join(out, `${anim}-${yaw}.webp`)));
    }
  }
}
for (const [yaw, dir] of ANIMS ? [] : Object.entries(DIRS)) {
  const walk = files('walk', dir).filter((_, i) => i % STEP === 0);
  const idleAll = files('idle', dir);
  const idle = idleAll.length ? idleAll : [files('walk', dir)[0]];
  counts.walk = walk.length;
  counts.idle = idle.length;
  console.log(`walk-${yaw}`, walk.length, await strip(walk, path.join(out, `walk-${yaw}.webp`)));
  console.log(`idle-${yaw}`, idle.length, await strip(idle, path.join(out, `idle-${yaw}.webp`)));
}
const info = { frame: N, foot: [first.pivot.x, first.pivot.y], frames: counts };
fs.writeFileSync(path.join(out, 'sprites.json'), JSON.stringify(info, null, 2));
console.log(info);
