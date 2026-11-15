// Kenney CC0 packs -> Vault sheets (15 Nov 2026).
//
//   node scripts/kenney/build-vault.mjs "C:/Users/samwa/OneDrive/Desktop/GAMEASSETS/Kenney"
//
// Reads the 15 extracted packs (01 … 15), lays each group of sprites out as a neat contact sheet on a transparent
// background (uniform scale so tiles keep their relative sizes, bottom-centred in even cells), and writes
// public/vault/<id>.webp (1400 px) + <id>-sm.webp (560 px). Prints the ASSETS lines for vaultCatalog.js to
// scripts/kenney/assets.json. Kenney's own Preview/Sample picture becomes each pack's sample scene.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.argv[2];
const OUT = path.resolve('public/vault');
const W = 1400;
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const packDir = (n) => path.join(ROOT, fs.readdirSync(ROOT).find((d) => d.startsWith(String(n).padStart(2, '0'))));
const pngs = (n, sub = '') => walk(path.join(packDir(n), sub)).filter((f) => f.endsWith('.png')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const base = (f) => path.basename(f, '.png');
/** One of each direction set (x_N, x_E, x_S, x_W): keep the _S view, else the first. */
function oneView(files) {
  const by = new Map();
  for (const f of files) {
    const k = base(f).replace(/_(N|E|S|W)$/, '');
    const cur = by.get(k);
    if (!cur || /_S$/.test(base(f))) by.set(k, f);
  }
  return [...by.values()];
}
const match = (files, re) => files.filter((f) => re.test(base(f)));

/** Sprites trimmed of empty margins. */
const trimmed = async (f) => {
  const { data, info } = await sharp(f).ensureAlpha().trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
  return { buf: data, w: info.width, h: info.height };
};

/** rows: array of arrays of files (a fixed grid) - or files: a flat list laid out ~4:3. */
async function sheet(id, { files, rows, cols }) {
  rows ??= null;
  const flat = rows ? rows.flat() : files;
  const sprites = await Promise.all(flat.map(trimmed));
  const maxW = Math.max(...sprites.map((s) => s.w));
  const maxH = Math.max(...sprites.map((s) => s.h));
  const n = sprites.length;
  cols ??= rows ? Math.max(...rows.map((r) => r.length)) : Math.max(1, Math.min(n, Math.ceil(Math.sqrt((n * maxH) / maxW * (4 / 3)))));
  const nRows = rows ? rows.length : Math.ceil(n / cols);
  const pad = 0.1;
  const cellW = Math.floor(W / cols);
  const k = (cellW * (1 - pad)) / maxW; // one scale for the whole sheet
  const cellH = Math.ceil(maxH * k / (1 - pad));
  const H = cellH * nRows;
  const comps = [];
  let i = 0;
  const place = (s, r, c) => {
    const w = Math.max(1, Math.round(s.w * k));
    const h = Math.max(1, Math.round(s.h * k));
    comps.push({ s, w, h, left: c * cellW + Math.round((cellW - w) / 2), top: r * cellH + cellH - h - Math.round((cellH * pad) / 2) });
  };
  if (rows) rows.forEach((row, r) => row.forEach((_, c) => place(sprites[i++], r, c)));
  else sprites.forEach((s, j) => {
    const r = Math.floor(j / cols);
    const inRow = r === nRows - 1 ? n - r * cols : cols; // centre a short last row
    place(s, r, (j % cols) + (cols - inRow) / 2);
  });
  const layers = await Promise.all(comps.map(async (c) => ({ input: await sharp(c.s.buf).resize(c.w, c.h, { kernel: k < 1 ? 'lanczos3' : 'nearest' }).png().toBuffer(), left: Math.round(c.left), top: c.top })));
  const big = await sharp({ create: { width: cols * cellW, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer();
  await write(id, big);
  return n;
}

async function write(id, buf) {
  await sharp(buf).resize(W, W, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 100 }).toFile(path.join(OUT, `${id}.webp`));
  await sharp(buf).resize(560, 560, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, alphaQuality: 100 }).toFile(path.join(OUT, `${id}-sm.webp`));
}

async function scene(id, n) {
  const d = packDir(n);
  const f = ['Sample.png', 'Preview.png'].map((x) => path.join(d, x)).find((x) => fs.existsSync(x));
  await write(id, await sharp(f).png().toBuffer());
}

// ---------- the groups ----------
const A = []; // vault assets
const add = (a, count) => { A.push({ ...a, count }); console.log(`${a.id}: ${count ?? 'scene'}`); };
const K = (n, s) => `kenney-${n}-${s}`;

// Iso City library: 01-06
await scene(K('landscape', 'sample'), 1); add({ id: K('landscape', 'sample'), name: 'Landscape sample map', pack: 'kenney-city', cat: 'maps', sub: 'maps' });
add({ id: K('landscape', 'tiles'), name: 'Landscape tiles: grass, cliffs, rivers & water', pack: 'kenney-city', cat: 'maps', sub: 'tilesets' }, await sheet(K('landscape', 'tiles'), { files: pngs(1, 'PNG') }));
await scene(K('city', 'sample'), 2); add({ id: K('city', 'sample'), name: 'City sample map', pack: 'kenney-city', cat: 'maps', sub: 'maps' });
add({ id: K('city', 'tiles'), name: 'City tiles: roads, plazas & pavements', pack: 'kenney-city', cat: 'maps', sub: 'tilesets' }, await sheet(K('city', 'tiles'), { files: pngs(2, 'PNG') }));
add({ id: K('city', 'details'), name: 'City details: railings, barriers & a tree', pack: 'kenney-city', cat: 'graphics', sub: 'props' }, await sheet(K('city', 'details'), { files: pngs(2, 'Details') }));
await scene(K('buildings', 'sample'), 3); add({ id: K('buildings', 'sample'), name: 'Buildings sample scene', pack: 'kenney-city', cat: 'graphics', sub: 'scenes' });
add({ id: K('buildings', 'kit'), name: 'Modular buildings: floors, roofs & shopfronts', pack: 'kenney-city', cat: 'graphics', sub: 'buildings' }, await sheet(K('buildings', 'kit'), { files: pngs(3, 'PNG') }));
{
  const v = path.join(packDir(4), 'PNG');
  const colours = ['Red', 'Blue', 'Green', 'Black', 'Silver'];
  const models = fs.readdirSync(path.join(v, 'Civilian', 'Red')).sort();
  const views = (c, m) => walk(path.join(v, 'Civilian', c, m)).filter((f) => f.endsWith('.png')).sort();
  // The frames don't share an order between models or colours: take each one's widest frame (a 3/4 view).
  const widest = async (c, m) => {
    const fs_ = views(c, m);
    const sizes = await Promise.all(fs_.map(async (f) => (await trimmed(f)).w));
    return fs_[sizes.indexOf(Math.max(...sizes))];
  };
  const rows = await Promise.all(colours.map((c) => Promise.all(models.map((m) => widest(c, m)))));
  add({ id: K('vehicles', 'civilian'), name: 'Civilian cars, pick-ups & trucks in 5 colours', pack: 'kenney-city', cat: 'graphics', sub: 'vehicles' }, await sheet(K('vehicles', 'civilian'), { rows }));
  const service = ['Police', 'Ambulance', 'Taxi', 'Garbage'];
  const srows = service.map((s) => DIRS.map((d) => path.join(v, s, `${s.toLowerCase()}_${d}.png`)));
  add({ id: K('vehicles', 'service'), name: 'Police, ambulance, taxi & bin lorry: 8 directions', pack: 'kenney-city', cat: 'ui', sub: 'sprites' }, await sheet(K('vehicles', 'service'), { rows: srows }));
}
{
  const r = pngs(5);
  const roads = match(r, /^(road|crossroad|end|exit|bridge|lot)/);
  const water = match(r, /^(water|beach|river)/);
  const land = r.filter((f) => !roads.includes(f) && !water.includes(f));
  add({ id: K('roads', 'roads'), name: 'Roads, crossroads, bridges & car parks', pack: 'kenney-city', cat: 'maps', sub: 'tilesets' }, await sheet(K('roads', 'roads'), { files: roads }));
  add({ id: K('roads', 'coast'), name: 'Coast, beaches & rivers', pack: 'kenney-city', cat: 'maps', sub: 'tilesets' }, await sheet(K('roads', 'coast'), { files: water }));
  add({ id: K('roads', 'land'), name: 'Grass, hills & trees', pack: 'kenney-city', cat: 'graphics', sub: 'nature' }, await sheet(K('roads', 'land'), { files: land }));
  add({ id: K('roads', 'waterfalls'), name: 'Waterfalls, river slopes & high bridges', pack: 'kenney-city', cat: 'maps', sub: 'tilesets' }, await sheet(K('roads', 'waterfalls'), { files: pngs(6) }));
}

// Iso Miniatures library: 07-11
await scene(K('blocks', 'sample'), 7); add({ id: K('blocks', 'sample'), name: 'Blocks sample scene', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes' });
for (const [dir, s, name] of [['Voxel tiles', 'voxel', 'Voxel blocks'], ['Platformer tiles', 'platformer', 'Platformer blocks'], ['Abstract tiles', 'abstract', 'Abstract blocks']])
  add({ id: K('blocks', s), name, pack: 'kenney-mini', cat: 'maps', sub: 'tilesets' }, await sheet(K('blocks', s), { files: pngs(7, path.join('PNG', dir)) }));
{
  const iso = oneView(pngs(8, 'Isometric'));
  await scene(K('bases', 'sample'), 8); add({ id: K('bases', 'sample'), name: 'Miniature bases sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes' });
  add({ id: K('bases', 'round'), name: 'Round bases: grass, dirt, stone, snow & wood', pack: 'kenney-mini', cat: 'maps', sub: 'plots' }, await sheet(K('bases', 'round'), { files: match(iso, /^base_/) }));
  add({ id: K('bases', 'square'), name: 'Square bases: grass, dirt, stone, snow & wood', pack: 'kenney-mini', cat: 'maps', sub: 'plots' }, await sheet(K('bases', 'square'), { files: match(iso, /^square_/) }));
}
{
  const iso = oneView(pngs(9, 'Isometric'));
  const build = match(iso, /^(woodWall|roof|planks|chimney|ladder)/);
  await scene(K('farm', 'sample'), 9); add({ id: K('farm', 'sample'), name: 'Miniature farm sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes' });
  add({ id: K('farm', 'barn'), name: 'Barn kit: wooden walls, roofs & ladders', pack: 'kenney-mini', cat: 'graphics', sub: 'buildings' }, await sheet(K('farm', 'barn'), { files: build }));
  add({ id: K('farm', 'crops'), name: 'Crops, hay, sacks & fences', pack: 'kenney-mini', cat: 'graphics', sub: 'props' }, await sheet(K('farm', 'crops'), { files: iso.filter((f) => !build.includes(f)) }));
}
{
  const iso = oneView(pngs(10, 'Isometric'));
  const shelves = match(iso, /^(bookcase|wall)/);
  await scene(K('library', 'sample'), 10); add({ id: K('library', 'sample'), name: 'Miniature library sample', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes' });
  add({ id: K('library', 'bookcases'), name: 'Bookcases & library walls', pack: 'kenney-mini', cat: 'graphics', sub: 'props' }, await sheet(K('library', 'bookcases'), { files: shelves }));
  add({ id: K('library', 'furniture'), name: 'Library tables, candles, carpets & display cases', pack: 'kenney-mini', cat: 'graphics', sub: 'props' }, await sheet(K('library', 'furniture'), { files: iso.filter((f) => !shelves.includes(f)) }));
}
{
  await scene(K('prototype', 'sample'), 11); add({ id: K('prototype', 'sample'), name: 'Prototype sample level', pack: 'kenney-mini', cat: 'graphics', sub: 'scenes' });
  add({ id: K('prototype', 'blocks'), name: 'Prototype blocks, stairs, slopes & doorways', pack: 'kenney-mini', cat: 'maps', sub: 'tilesets' }, await sheet(K('prototype', 'blocks'), { files: oneView(pngs(11, 'Isometric')) }));
  const hum = path.join(packDir(11), 'Characters', 'Human');
  for (const [anim, label] of [['Run', 'run'], ['Pickup', 'pick-up']]) {
    const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((d) => Array.from({ length: 10 }, (_, i) => path.join(hum, `Human_${d}_${anim}${i}.png`)));
    add({ id: K('prototype', `human-${anim.toLowerCase()}`), name: `Prototype character ${label} cycle: 8 directions × 10 frames`, pack: 'kenney-mini', cat: 'ui', sub: 'sprites' }, await sheet(K('prototype', `human-${anim.toLowerCase()}`), { rows }));
  }
}

// Sketch Town library: 12-14
for (const [n, s, label] of [[12, 'sketch-town', 'Sketch Town'], [13, 'sketch-expansion', 'Sketch Town Expansion'], [14, 'sketch-desert', 'Sketch Desert']]) {
  const t = oneView(pngs(n, 'Tiles'));
  const castle = match(t, /^castle/);
  const build = match(t, /^(building|roof|balcony|chimney|dome|overhang|structure|tent|door|window|stairs)/);
  const ground = match(t, /^(grass|dirt|sand|water|river|cliff|path|furrow|road)/);
  const props = t.filter((f) => !castle.includes(f) && !build.includes(f) && !ground.includes(f));
  await scene(K(s, 'sample'), n); add({ id: K(s, 'sample'), name: `${label} sample map`, pack: 'kenney-sketch', cat: 'maps', sub: 'maps' });
  if (build.length) add({ id: K(s, 'buildings'), name: `${label}: buildings & roofs`, pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings' }, await sheet(K(s, 'buildings'), { files: build }));
  if (castle.length) add({ id: K(s, 'castle'), name: `${label}: castle walls, towers & gates`, pack: 'kenney-sketch', cat: 'graphics', sub: 'buildings' }, await sheet(K(s, 'castle'), { files: castle }));
  if (ground.length) add({ id: K(s, 'ground'), name: `${label}: ground, paths, rivers & cliffs`, pack: 'kenney-sketch', cat: 'maps', sub: 'tilesets' }, await sheet(K(s, 'ground'), { files: ground }));
  if (props.length) add({ id: K(s, 'props'), name: `${label}: trees, rocks, walls & props`, pack: 'kenney-sketch', cat: 'graphics', sub: 'props' }, await sheet(K(s, 'props'), { files: props }));
}

// Tower Defense library: 15
await scene(K('td', 'sample'), 15); add({ id: K('td', 'sample'), name: 'Tower defence sample map', pack: 'kenney-td', cat: 'maps', sub: 'maps' });
for (const c of ['grey', 'brown', 'red'])
  add({ id: K('td', `towers-${c}`), name: `Tower parts (${c}): bases, walls, tops & turrets`, pack: 'kenney-td', cat: 'models', sub: 'kitbash' }, await sheet(K('td', `towers-${c}`), { files: pngs(15, path.join('PNG', `Towers (${c})`)) }));
add({ id: K('td', 'landscape'), name: 'Tower defence ground: grass, dirt paths & water', pack: 'kenney-td', cat: 'maps', sub: 'tilesets' }, await sheet(K('td', 'landscape'), { files: pngs(15, path.join('PNG', 'Landscape')) }));
add({ id: K('td', 'details'), name: 'Trees, rocks & crystals', pack: 'kenney-td', cat: 'graphics', sub: 'nature' }, await sheet(K('td', 'details'), { files: pngs(15, path.join('PNG', 'Details')) }));

fs.writeFileSync(path.resolve('scripts/kenney/assets.json'), JSON.stringify(A, null, 1));
console.log(`${A.length} vault assets, ${A.reduce((s, a) => s + (a.count ?? 0), 0)} sprites`);
