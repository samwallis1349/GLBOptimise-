// 2D, effects and sound packs for the Assets tab (30 Dec 2026): from the catalogue's folders to library-drafts/packs/.
//   node scripts/library/build-packs.mjs --rows <packs.json> --work <empty folder for unpacked archives> --out library-drafts [--part 0/4]
// packs.json: [{ id, title, cat, group, dir, by, source, licences }]. Per pack: <id>.zip (every original file, plus PNG
// copies of TGA sheets and our SOURCE.txt), <id>.webp preview, and up to three sound samples. One JSON line each.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const [part, parts] = (arg('part') ?? '0/1').split('/').map(Number);
const rows = JSON.parse(fs.readFileSync(arg('rows'))).filter((_, i) => i % parts === part);
const out = path.resolve(arg('out'), 'packs'), work = path.resolve(arg('work'));
fs.mkdirSync(out, { recursive: true });
sharp.concurrency(2);
const TAR = 'C:/Windows/System32/tar.exe'; // Windows' own tar opens .7z and writes .zip
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)(\/|$)/i;
const S = 720;
// Opens into 711,000 tiny files, so it stays as the maker's own .7z
const KEEP_ARCHIVE = new Set(['pixvoxel-diverse-ortho-wargame-sprites-free-pack']);
const drop = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { /* still held by the virus checker: only our temporary copy */ } };
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name)).replaceAll('\\', '/')])).filter((f) => !JUNK.test(f));
const ext = (f) => (/\.([a-z0-9]+)$/i.exec(f)?.[1] ?? '').toLowerCase();
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/** One picture fitted into a w x h box; small pixel art is enlarged in whole steps so it stays crisp. */
async function fit(file, w, h) {
  let img = sharp(file, { density: 150, limitInputPixels: 4e8 }).ensureAlpha();
  try { img = sharp(await img.png().toBuffer()).trim({ threshold: 1 }); img = sharp(await img.png().toBuffer()); } catch { img = sharp(file, { density: 150, limitInputPixels: 4e8 }).ensureAlpha(); }
  const m = await img.metadata();
  const k = Math.min(w / m.width, h / m.height);
  const z = k >= 1 && Math.max(m.width, m.height) <= 256 ? Math.max(1, Math.min(Math.floor(k), 8)) : Math.min(k, 1.5);
  const W = Math.max(1, Math.round(m.width * z)), H = Math.max(1, Math.round(m.height * z));
  return { input: await img.resize(W, H, { kernel: z >= 2 ? 'nearest' : 'lanczos3', fit: 'fill' }).png().toBuffer(), W, H };
}
async function preview(dir, files, dark, to) {
  const pics = files.filter((f) => ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext(f))).sort(natural);
  if (!pics.length) return false;
  const size = (f) => fs.statSync(path.join(dir, f)).size;
  const own = pics.filter((f) => /preview|sample|promo|showcase|cover/i.test(path.basename(f)) && size(f) > 3000).sort((a, b) => size(b) - size(a))[0];
  const bg = dark === 'smoke' ? '#5d6470' : dark ? '#15171d' : '#a9aeb8';
  const layers = [];
  let pick = own ? [own] : pics;
  if (!own && pics.length > 16) { const step = pics.length / 16; pick = Array.from({ length: 16 }, (_, i) => pics[Math.floor(i * step)]); }
  // A few files are usually whole sheets: show the biggest ones large
  if (!own && pick.length > 4 && pick.length <= 16) pick = pick.filter((f, i, a) => a.length <= 9 || i < 16);
  const n = pick.length, pad = n === 1 ? 24 : 12;
  // The number of columns that shows the pictures biggest: long strips stack up, square ones make a grid
  const shapes = await Promise.all(pick.map((f) => sharp(path.join(dir, f), { limitInputPixels: 4e8 }).metadata().then((m) => m.width / m.height).catch(() => 1)));
  const area = (c) => { const w = (S - pad * (c + 1)) / c, l = Math.ceil(n / c), h = (S - pad * (l + 1)) / l; return shapes.reduce((t, a) => t + (w / h > a ? h * h * a : (w * w) / a), 0); };
  const cols = Array.from({ length: n }, (_, i) => i + 1).reduce((a, c) => (area(c) > area(a) * 1.02 ? c : a), 1), lines = Math.ceil(n / cols);
  const cw = Math.floor((S - pad * (cols + 1)) / cols), ch = Math.floor((S - pad * (lines + 1)) / lines);
  for (const [i, f] of pick.entries()) {
    try {
      const { input, W, H } = await fit(path.join(dir, f), cw, ch);
      layers.push({ input, left: pad + (i % cols) * (cw + pad) + Math.floor((cw - W) / 2), top: pad + Math.floor(i / cols) * (ch + pad) + Math.floor((ch - H) / 2) });
    } catch (e) { /* unreadable picture: leave its space empty */ }
  }
  if (!layers.length) return false;
  await sharp({ create: { width: S, height: S, channels: 3, background: bg } }).composite(layers).webp({ quality: 86 }).toFile(to);
  return own ? 'own' : `${layers.length} pictures`;
}

async function build(row) {
  const dir = path.join(work, row.id);
  drop(dir);
  fs.cpSync(row.dir, dir, { recursive: true });
  for (const f of walk(dir).filter((x) => ext(x) === '7z' && !KEEP_ARCHIVE.has(row.id))) { // unpack beside itself
    const to = path.join(dir, path.dirname(f), path.basename(f, path.extname(f)));
    fs.mkdirSync(to, { recursive: true });
    execFileSync(TAR, ['-xf', path.join(dir, f), '-C', to], { stdio: 'pipe' });
    fs.rmSync(path.join(dir, f));
  }
  for (const f of walk(dir).filter((x) => ext(x) === 'tga')) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, f), path.join(dir, f.replace(/\.tga$/i, '.png'))], { stdio: 'pipe' });
  fs.writeFileSync(path.join(dir, 'SOURCE.txt'), `${row.title}\r\nMade by: ${row.by}\r\nOriginal: ${row.source}\r\nLicence: CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/)${row.licences > 1 ? '\r\nThe maker offers a choice of licences. This copy is shared under CC0.' : ''}\r\n\r\nAsset Bench did not make this pack. The files are the maker's own${row.cat === 'vfx' ? ', with PNG copies of the sheets added' : ''}.\r\n`);
  const files = walk(dir);
  const count = {};
  for (const f of files) count[ext(f)] = (count[ext(f)] ?? 0) + 1;
  const zip = path.join(out, `${row.id}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync(TAR, ['-a', '-cf', zip, '-C', work, '--exclude', '__MACOSX', '--exclude', '.DS_Store', '--exclude', 'Thumbs.db', '--exclude', '._*', row.id], { stdio: 'pipe' });
  const sounds = files.filter((f) => ['ogg', 'wav', 'mp3', 'flac'].includes(ext(f))).sort(natural);
  const samples = [];
  if (row.cat === 'sounds') {
    const ok = sounds.filter((f) => { const b = fs.statSync(path.join(dir, f)).size; return b > 2000 && b < 1.5e6; });
    for (const at of [0, 0.4, 0.8]) {
      const f = ok[Math.floor(ok.length * at)];
      if (!f || samples.some((s) => s.name === path.basename(f, path.extname(f)))) continue;
      const file = `${row.id}-${samples.length + 1}.mp3`; // MP3 plays in every browser
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, f), '-t', '15', '-b:a', '128k', path.join(out, file)], { stdio: 'pipe' });
      samples.push({ file, name: path.basename(f, path.extname(f)) });
    }
  }
  const pic = row.cat === 'sounds' ? null : await preview(dir, files, /smoke(?!.*(fire|flame))|vapor/i.test(row.id) && !/fire/i.test(row.id) ? 'smoke' : ['effects', 'vfx'].includes(row.cat) || /space|ship|invader|blaster/i.test(row.title), path.join(out, `${row.id}.webp`));
  drop(dir);
  return { id: row.id, count, mb: +(fs.statSync(zip).size / 1048576).toFixed(2), pic, samples, sounds: sounds.length };
}
fs.mkdirSync(work, { recursive: true });
for (const row of rows) { try { console.log(JSON.stringify(await build(row))); } catch (e) { console.log(JSON.stringify({ id: row.id, error: String(e.stderr || e.message).slice(0, 300) })); process.exitCode = 1; } }
