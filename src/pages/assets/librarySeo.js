import { LIBRARY_SEO } from '../../shared/config/seo.js';
import { LIBRARY_PACKS } from '../../shared/config/libraryPacks.js';
import { LIBRARY_MODELS } from './libraryModels.js';
import more from './library.json' with { type: 'json' };
import inside from './paidPacks.json' with { type: 'json' };

/** Everything on /free-assets, for its pages and for the build (scripts/seo-pages.mjs). Loading it gives each page its title and description. */
export const LIBRARY = [...LIBRARY_MODELS, ...more.models];
export const FREE_PACKS = more.packs;
export const PAID_PACKS = LIBRARY_PACKS.map((p) => ({ ...inside.find((x) => x.id === p.id), ...p }));
export const LIBRARY_PATHS = [...LIBRARY, ...FREE_PACKS, ...PAID_PACKS].map((x) => `/free-assets/${x.id}`);

/** "43 PNG, 2 WAV files" */
export const packFiles = (p, most = 1) => {
  const list = p.files.slice(0, most).map(([k, c]) => `${c.toLocaleString('en-GB')} ${k === 'blend' ? 'Blender' : k.toUpperCase()}`);
  return `${list.join(', ')} file${list.length === 1 && p.files[0][1] === 1 ? '' : 's'}`;
};

const KIND = { isometric: 'Isometric Art', characters: '2D Sprites', items: 'Game Icons', effects: '2D Effects', backgrounds: '2D Backgrounds', vfx: 'VFX Flipbook', sounds: 'Sound Effects' };
for (const m of LIBRARY) LIBRARY_SEO.set(`/free-assets/${m.id}`, { name: m.name, title: `${m.name}: Free 3D Model (GLB, CC0)`, description: `${m.tagline} Free GLB, ${m.specs.triangles.toLocaleString('en-GB')} triangles, by ${m.source.by} on ${m.source.site} (CC0).`, image: `/vault/${m.id}.webp` });
for (const p of FREE_PACKS) LIBRARY_SEO.set(`/free-assets/${p.id}`, { name: p.name, title: `${p.name}: Free ${KIND[p.cat]} (CC0)`, description: `${p.name} by ${p.by}: ${packFiles(p, 3)} in one free ZIP. CC0, so you can use it for anything.`, image: p.samples ? '' : `/packs/${p.id}.webp` });
for (const p of PAID_PACKS) LIBRARY_SEO.set(`/free-assets/${p.id}`, { name: p.name, title: `${p.name} (£${p.price})`, description: `${p.tagline} ${p.items.length} ${p.items[0].tris === undefined ? 'sets' : 'models'} in one sorted download, all CC0. £${p.price}, paid once.`, image: `/packs/${p.id}-cover.webp` });
