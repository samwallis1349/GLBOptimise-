// Every asset category on /free-assets (30 Dec 2026): the rest of the 3D models and all the free packs.
// Writes src/pages/assets/library.json and puts pictures, viewer models and sound samples in public/.
// The downloads go to library-drafts/free/, ready for the bucket's free/ folder (upload-files.mjs).
//   node scripts/library/build-categories.mjs --from <folder with jobsAll.json, results.json, rows.json, packs.txt, web/, pack/, thumbs/>
import fs from 'node:fs';
import { LIBRARY_MODELS } from '../../src/pages/assets/libraryModels.js';
const from = process.argv[process.argv.indexOf('--from') + 1];
const read = (f) => JSON.parse(fs.readFileSync(`${from}/${f}`));
const res = read('results.json'), rows = read('rows.json');
const built = Object.fromEntries(fs.readFileSync(`${from}/packs.txt`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.id, r]));
const V = 'public/vault', P = 'public/packs', FREE = 'library-drafts/free';
for (const d of [P, FREE]) fs.mkdirSync(d, { recursive: true });
fs.mkdirSync(`${V}/models`, { recursive: true });
const by = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const live = new Set(LIBRARY_MODELS.map((m) => m.id));
const NOTE = { 'chinese-commode': ' Halved in size, because the original was 4.5 m wide.', 'explosive-barrel': ' Sized to 0.9 m tall, with smaller textures than the original.' };
const models = read('jobsAll.json').filter((j) => !live.has(`${j.id}-free-3d-model`)).map((j) => {
  const r = res[j.id], key = `${j.id}-free-3d-model`;
  for (const [a, b] of [[`thumbs/${j.id}.webp`, `${key}.webp`], [`thumbs/${j.id}-sm.webp`, `${key}-sm.webp`], [`web/${j.id}.glb`, `models/${key}.glb`]]) fs.copyFileSync(`${from}/${a}`, `${V}/${b}`);
  fs.copyFileSync(`${from}/pack/${j.id}.glb`, `${FREE}/${key}.glb`);
  const oga = /opengameart/.test(j.source);
  return {
    id: key, name: j.title, group: j.cat, pack: 'models-3d', cat: 'models', sub: 'static', price: 0, model: `/vault/models/${key}.glb`, download: `/free-files/${key}.glb`,
    tagline: `${j.title}, converted to one GLB file with its textures inside.${NOTE[j.id] ?? ''}`, tags: ['3d-model', 'glb', 'free', 'cc0', ...(j.tags ?? []).slice(0, 6)],
    source: { by: by(j.authors), site: oga ? 'OpenGameArt' : 'Poly Haven', url: j.source, licence: 'CC0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', ...(oga && { format: 'OBJ' }) },
    specs: { triangles: r.tris, textures: '1024 px PBR', formats: `GLB, ${(r.packKB / 1024).toFixed(1)} MB`, size: `${r.size[0].toFixed(2)} × ${r.size[2].toFixed(2)} × ${r.size[1].toFixed(2)} m (W × D × H)` },
    kb: { view: r.webKB, download: r.packKB },
  };
});
const HIDE = new Set(['', 'txt', 'license', 'url', 'html', 'import', 'meta', 'tres', 'hidden']);
const packs = rows.map((r) => {
  const b = built[r.id];
  for (const f of [`${r.id}.webp`, ...b.samples.map((x) => x.file)]) if (fs.existsSync(`library-drafts/packs/${f}`)) fs.copyFileSync(`library-drafts/packs/${f}`, `${P}/${f}`);
  fs.copyFileSync(`library-drafts/packs/${r.id}.zip`, `${FREE}/${r.id}.zip`);
  const files = Object.entries(b.count).filter(([k]) => k.length < 13 && !HIDE.has(k) && !/^\d+$/.test(k)).sort((x, y) => y[1] - x[1]);
  return { id: r.id, name: r.cat === 'vfx' ? r.title.replace(/([a-z])(\d)/, '$1 $2').replace('02HD', '02 HD') : r.title, cat: r.cat, group: r.group, by: r.by, site: /unity\.com/.test(r.source) ? 'Unity' : 'OpenGameArt', url: r.source, choice: r.licences > 1 || undefined, files, mb: b.mb, samples: b.samples.length ? b.samples : undefined };
});
fs.writeFileSync('src/pages/assets/library.json', JSON.stringify({ models, packs }));
console.log(models.length, 'more models,', packs.length, 'packs,', Math.round(packs.reduce((n, p) => n + p.mb, 0)), 'MB of packs,', packs.filter((p) => p.mb > 25).length, 'over 25 MB,', Math.round(fs.statSync('src/pages/assets/library.json').size / 1024), 'KB list');
