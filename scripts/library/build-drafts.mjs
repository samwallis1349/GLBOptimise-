// Assets pages (30 Dec 2026): puts the free models in public/vault and writes src/pages/assets/libraryModels.js. The packs
// to sell come from build-bundles.mjs.
//   node scripts/library/build-drafts.mjs --from <folder with jobs.json, results.json, web/, pack/, thumbs/>
import fs from 'node:fs';
const from = process.argv[process.argv.indexOf('--from') + 1];
const jobs = JSON.parse(fs.readFileSync(`${from}/jobs.json`)), res = JSON.parse(fs.readFileSync(`${from}/results.json`));
const FREE = { 'chinese-cabinet': 'A tall Chinese wooden cabinet with carved panels, drawers and brass fittings.', 'gothicbed-01': 'A carved Gothic double bed with tall spired posts and white bedding.', 'rockingchair-01': 'A dark wooden rocking chair with turned spindles.', 'sofa-03': 'A carved leather and fabric sofa with cushions and a fringe.', boombox: 'A worn 1980s-style boombox with a tape deck, aerial and stickers.', 'cashregister-01': 'An old mechanical till with its cash drawer open.', 'ukulele-01': 'A small wooden ukulele with strings and tuning pegs.', 'chandelier-01': 'A brass chandelier with six white shades.', 'carrot-cake': 'A round carrot cake with icing and chopped nuts.', 'coffeecart-01': 'An office coffee cart with a filter machine, pots, tins and mugs.' };
// Original names and sizes we put right
for (const j of jobs) if (j.id === 'rockingchair-01') j.title = 'Rocking Chair 01';
const by = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
const size = (r) => `${r.size[0].toFixed(2)} × ${r.size[2].toFixed(2)} × ${r.size[1].toFixed(2)} m (W × D × H)`;
const V = 'public/vault'; // the free models are live files
const models = Object.keys(FREE).map((id) => {
  const j = jobs.find((x) => x.id === id), r = res[id], key = `${id}-free-3d-model`;
  fs.copyFileSync(`${from}/thumbs/${id}.webp`, `${V}/${key}.webp`);
  fs.copyFileSync(`${from}/thumbs/${id}-sm.webp`, `${V}/${key}-sm.webp`);
  fs.copyFileSync(`${from}/web/${id}.glb`, `${V}/models/${key}.glb`);
  fs.copyFileSync(`${from}/pack/${id}.glb`, `${V}/models/${key}-download.glb`);
  return {
    id: key, name: j.title, group: j.cat, pack: 'models-3d', cat: 'models', sub: 'static', price: 0, model: `/vault/models/${key}.glb`, download: `/vault/models/${key}-download.glb`,
    tagline: FREE[id], tags: ['3d-model', 'glb', 'free', 'cc0', ...j.tags.slice(0, 6)],
    source: { by: by(j.authors), site: 'Poly Haven', url: j.source, licence: 'CC0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    specs: { triangles: r.tris, textures: '1024 px PBR', formats: `GLB, ${(r.packKB / 1024).toFixed(1)} MB`, size: size(r) },
    kb: { view: r.webKB, download: r.packKB },
  };
});
fs.writeFileSync('src/pages/assets/libraryModels.js', `/** Free CC0 models on /free-assets, written by scripts/library/build-drafts.mjs. */\nexport const LIBRARY_MODELS = ${JSON.stringify(models, null, 1)};\n`);
console.log(models.length, 'free models');
