// The packs to sell (30 Dec 2026): the catalogue's bundles, each a ZIP sorted into folders with README.txt and CONTENTS.csv,
// plus a cover. ZIPs go to library-drafts/paid/, ready for the bucket's packs/ folder. Then --list writes src/pages/assets/paidPacks.json.
//   node scripts/library/build-bundles.mjs --from <folder with bundles.json, rows.json, rowsX.json, packs.txt, packsX.txt, jobsAll.json,
//     results.json, pack/, thumbs/> --only <folder with the bundle-only ZIPs> --work <empty folder> [--part 0/4 | --list]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { LIBRARY_PACKS } from '../../src/shared/config/libraryPacks.js';
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const from = arg('from'), only = arg('only');
const read = (f) => JSON.parse(fs.readFileSync(`${from}/${f}`));
const lines = (f) => fs.readFileSync(`${from}/${f}`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const TAR = 'C:/Windows/System32/tar.exe', D = 'library-drafts', OUT = `${D}/paid`;
// The catalogue's 12th, Isometric City Pack, isn't sold: only 6 sets, two of them already in the shop
const PACKS = LIBRARY_PACKS.map((p) => [p.name, p.price]);
const bundles = read('bundles.json'), jobs = Object.fromEntries(read('jobsAll.json').map((j) => [j.id, j])), res = read('results.json');
const rows = Object.fromEntries([...read('rows.json'), ...read('rowsX.json')].map((r) => [r.id, r]));
const built = Object.fromEntries([...lines('packs.txt'), ...lines('packsX.txt')].map((r) => [r.id, r]));
const names = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const plain = (t) => t.replace(/ \d+$/, '');
const HIDE = new Set(['', 'txt', 'license', 'url', 'html', 'import', 'meta', 'tres', 'hidden']);
function items(name) {
  const seen = {};
  return bundles[name].map((b) => {
    if (b.model) { const j = jobs[b.model], r = res[b.model]; return { id: b.model, name: j.title, group: b.group, by: names(j.authors), url: j.source, tris: r.tris, files: 1, kinds: { glb: 1 }, kb: r.packKB, pic: `/vault/${b.model}-free-3d-model-sm.webp`, page: `${b.model}-free-3d-model` }; }
    const r = rows[b.pack], c = built[b.pack], extra = /-pack-only$/.test(r.id);
    const kinds = Object.fromEntries(Object.entries(c.count).filter(([k]) => k.length < 13 && !HIDE.has(k) && !/^\d+$/.test(k)));
    let title = r.cat === 'vfx' ? r.title.replace(/([a-z])(\d)/, '$1 $2').replace('02HD', '02 HD') : r.title;
    const n = (seen[title] = (seen[title] ?? 0) + 1); if (n > 1) title += ` ${n}`;
    return { id: r.id, name: title, group: b.group, by: r.by, url: r.source, files: Object.values(kinds).reduce((a, v) => a + v, 0), kinds, kb: Math.round(c.mb * 1024), pic: r.cat === 'sounds' ? undefined : `/packs/${r.id}.webp`, samples: c.samples.length ? c.samples : undefined, page: extra ? undefined : r.id };
  });
}
const idOf = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const q = (v) => `"${String(v).replaceAll('"', '""')}"`;
async function cover(id, list) {
  const W = 1600, H = 900, layers = [], pics = list.filter((i) => i.pic);
  const three = list[0].tris !== undefined;
  if (pics.length) { // eight pieces spread across the pack
    const n = Math.min(8, pics.length), cols = n > 6 ? 4 : 3, lineCount = Math.ceil(n / cols), w = Math.floor(W / cols), h = Math.floor(H / lineCount);
    for (let i = 0; i < Math.min(n, cols * lineCount); i++) {
      const it = pics[Math.floor(((i + 0.5) * pics.length) / n)];
      const src = three ? `${from}/thumbs/${it.id}.webp` : `${D}${it.pic}`;
      layers.push({ input: await sharp(src).resize(three ? { width: w, height: h, fit: 'contain', background: '#0000' } : { width: w - 8, height: h - 8, fit: 'cover' }).png().toBuffer(), left: (i % cols) * w + (three ? 0 : 4), top: Math.floor(i / cols) * h + (three ? 0 : 4) });
    }
  } else { // sounds: the real waveforms
    const s = list.filter((i) => i.samples).slice(0, 8);
    for (const [i, it] of s.entries()) {
      const f = `${arg('work')}/wave${i}.png`;
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${D}/packs/${it.samples[0].file}`, '-filter_complex', 'aformat=channel_layouts=mono,showwavespic=s=360x380:colors=#f2a83c:scale=sqrt', '-frames:v', '1', f], { stdio: 'pipe' });
      layers.push({ input: f, left: 20 + (i % 4) * 400, top: 35 + Math.floor(i / 4) * 450 });
    }
  }
  const back = three ? '<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#8f96a1"/><stop offset="1" stop-color="#b9bec6"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>' : '<rect width="100%" height="100%" fill="#0d0f13"/>';
  await sharp(Buffer.from(`<svg width="${W}" height="${H}">${back}</svg>`)).composite(layers).webp({ quality: 86 }).toFile(`${D}/packs/${id}-cover.webp`);
}
async function build([name, price]) {
  const id = idOf(name), list = items(name), work = path.resolve(arg('work')), root = path.join(work, id);
  fs.rmSync(root, { recursive: true, force: true });
  for (const i of list) {
    const to = path.join(root, i.group);
    fs.mkdirSync(to, { recursive: true });
    if (i.tris !== undefined) { fs.copyFileSync(`${from}/pack/${i.id}.glb`, path.join(to, `${i.id}.glb`)); i.path = `${i.group}/${i.id}.glb`; continue; }
    const extra = /-pack-only$/.test(i.id), short = i.id.replace(/-(free-pack|pack-only)$/, '');
    execFileSync(TAR, ['-xf', path.resolve(extra ? only : D, 'packs', `${i.id}.zip`), '-C', to], { stdio: 'pipe' });
    fs.renameSync(path.join(to, i.id), path.join(to, short));
    i.path = `${i.group}/${short}`;
  }
  const three = list[0].tris !== undefined, makers = [...new Set(list.map((i) => i.by))];
  const head = three ? ['file', 'name', 'made by', 'original', 'triangles'] : ['folder', 'name', 'made by', 'original', 'files'];
  fs.writeFileSync(path.join(root, 'CONTENTS.csv'), '\ufeff' + [head, ...list.map((i) => [i.path, i.name, i.by, i.url, i.tris ?? i.files])].map((r) => r.map(q).join(',')).join('\r\n'));
  const notes = [three && 'Asset Bench converted these from their original files and textures to single GLB files, checked their sizes and sorted\r\nthem into folders. Units are metres and Y is up. Open them in Blender, Godot or three.js. Unity needs a glTF importer\r\nsuch as glTFast. Unreal Engine 5 imports .glb files directly.',
    list.some((i) => i.id === 'chinese-commode') && 'Two were adjusted: Chinese Commode is half its original size (it was 4.5 m wide), and Rocking Chair 01 now stands on\r\nthe floor.',
    list.some((i) => i.id === 'explosive-barrel') && 'Explosive Barrel was sized to 0.9 m tall and its textures were reduced to 1024 px.',
    !three && 'Asset Bench collected these, checked the licences and sorted them into folders. Each folder has the maker\'s own files.',
    list.some((i) => /^flame/.test(i.id)) && 'PNG copies of the TGA sheets were added.',
    list.some((i) => /^pixvoxel/.test(i.id)) && 'The PixVoxel sprites stay in the maker\'s own .7z files, because they open into about 711,000 small files.'].filter(Boolean);
  fs.writeFileSync(path.join(root, 'README.txt'), `${name.toUpperCase()}\r\n\r\nA collection of CC0 work. Asset Bench did not make the originals, and their makers have not endorsed this pack.\r\nCONTENTS.csv names who made each item and links to the original, where you can also get it free.\r\n\r\n${notes.join('\r\n\r\n')}\r\n\r\nLicence: CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). You can use, change and share everything here,\r\nincluding in commercial work. No credit is needed.\r\n`);
  fs.mkdirSync(OUT, { recursive: true });
  const zip = path.resolve(OUT, `${id}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync(TAR, ['-a', '-cf', zip, '-C', work, id], { stdio: 'pipe' });
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  if (id !== 'furniture-3d-pack') await cover(id, list); else fs.copyFileSync(`${D}/vault/furniture-3d-pack/cover.webp`, `${D}/packs/${id}-cover.webp`);
  console.log(name, '|', `£${price}`, '|', list.length, 'items', '|', (fs.statSync(zip).size / 1048576).toFixed(1), 'MB', '|', makers.length, 'makers');
}
if (process.argv.includes('--list')) {
  const all = PACKS.map(([name]) => {
    const id = idOf(name), list = items(name), kinds = {};
    for (const i of list) for (const [k, v] of Object.entries(i.kinds)) kinds[k] = (kinds[k] ?? 0) + v;
    for (const f of [`${id}-cover.webp`, ...list.filter((i) => /-pack-only$/.test(i.id) && i.pic).map((i) => `${i.id}.webp`)]) fs.copyFileSync(`${D}/packs/${f}`, `public/packs/${f}`);
    return { id, mb: Math.round(fs.statSync(`${OUT}/${id}.zip`).size / 1048576), files: Object.entries(kinds).sort((a, b) => b[1] - a[1]), items: list.map(({ kinds: _k, kb: _b, ...i }) => i) };
  });
  fs.writeFileSync('src/pages/assets/paidPacks.json', JSON.stringify(all));
  console.log(all.length, 'packs,', all.reduce((n, p) => n + p.items.length, 0), 'items,', all.reduce((n, p) => n + p.mb, 0), 'MB,');
} else {
  const [part, parts] = (arg('part') ?? '0/1').split('/').map(Number);
  fs.mkdirSync(arg('work'), { recursive: true });
  for (const p of PACKS.filter((_, i) => i % parts === part)) await build(p);
}
