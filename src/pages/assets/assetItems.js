import { FREE_PACKS, LIBRARY, PAID_PACKS, packFiles } from './librarySeo.js';
import { categories } from './LibraryPage.js';

/** Everything on /free-assets as cards for the Shop layout (vault/VaultPage.js). */
const ALL_ANGLES = ['Isometric', 'Top-down', 'Side-on', '3/4 view'];
const ANGLES = { models: ALL_ANGLES, isometric: ['Isometric', '3/4 view'], characters: ['Side-on', 'Top-down'], items: ['Side-on'], effects: ['Side-on', 'Top-down'], backgrounds: ['Side-on'], vfx: ['Side-on'], sounds: [] };
const SOUND_PIC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><rect width="480" height="480" fill="#1c1c20"/><g stroke="#f0a63a" stroke-width="16" stroke-linecap="round">' + [60, 130, 220, 150, 280, 120, 200, 90, 50].map((h, i) => `<line x1="${80 + i * 40}" x2="${80 + i * 40}" y1="${240 - h / 2}" y2="${240 + h / 2}"/>`).join('') + '</g></svg>')}`;
const n = (v) => v.toLocaleString('en-GB');
const size = (mb) => (mb < 0.1 ? `${Math.max(1, Math.round(mb * 1024))} KB` : `${mb.toFixed(1)} MB`);

const card = (o) => ({ slug: o.id, priceNum: 0, priceLabel: 'Free', is3D: false, aiGenerated: false, coverFit: false, ver: '1', viewHref: `/free-assets/${o.id}`, longDesc: o.shortDesc, category: o.categoryLabel, ...o });

export function assetItems() {
  const items = [];
  for (const m of LIBRARY) items.push(card({
    id: m.id, tab: 'models', categoryLabel: m.group, name: m.name, shortDesc: `${n(m.specs.triangles)} triangles · ${size(m.kb.download / 1024)} · by ${m.source.by} · CC0`,
    longDesc: `${m.tagline} ${n(m.specs.triangles)} triangles, ${size(m.kb.download / 1024)} GLB by ${m.source.by}, CC0.`,
    poster: `/vault/${m.id}-sm.webp`, posterHq: `/vault/${m.id}.webp`, is3D: true, modelUrl: m.model, cameras: ANGLES.models,
    direct: { href: m.download, label: 'Download', file: true },
  }));
  for (const p of FREE_PACKS) items.push(card({
    id: p.id, tab: p.cat, categoryLabel: p.group, name: p.name, shortDesc: `${packFiles(p)} · ${size(p.mb)} · by ${p.by} · CC0`,
    poster: p.cat === 'sounds' ? SOUND_PIC : `/packs/${p.id}.webp`, cameras: ANGLES[p.cat] ?? [], sample: p.samples?.[0] ? `/packs/${p.samples[0].file}` : '',
    direct: { href: `/free-files/${p.id}.zip`, label: 'Download', file: true },
  }));
  for (const p of PAID_PACKS) {
    const what = p.items[0].tris === undefined ? `${p.items.length} sets` : `${p.items.length} models`;
    items.push(card({
      id: p.id, tab: 'packs', categoryLabel: 'Pack to buy', name: p.name, shortDesc: `${what} · ${n(p.mb)} MB ZIP`, longDesc: p.tagline,
      priceNum: p.price, priceLabel: `£${p.price}`, poster: `/packs/${p.id}-cover.webp`, coverFit: true, cameras: ALL_ANGLES,
      direct: { href: `/buy?pack=${p.id}`, label: `Buy £${p.price}` },
    }));
  }
  // Packs lead "Popular"; after that the catalogue's own order.
  items.forEach((it, i) => { it.releaseOrder = items.length - i; it.popularity = it.priceNum ? 1000 - i : 500 - i / 10; });
  return items;
}

const feature = (angle, id) => {
  const p = PAID_PACKS.find((x) => x.id === id);
  return { id: angle, label: angle, still: `/packs/${id}-cover.webp`, name: p.name, href: `/free-assets/${id}`, hint: `Free files and packs that suit a ${angle.toLowerCase()} camera.` };
};

export function assetsShop(pythonCount) {
  const tabs = [{ id: 'all', label: 'All' }, ...categories.map((c) => ({ id: c.id, label: c.name })), { id: 'packs', label: 'Packs to buy' }];
  return {
    items: assetItems,
    tabs,
    defaultTab: 'models',
    links: [{ label: 'Python scripts', count: pythonCount, href: '/free-assets?tab=python' }],
    angles: [feature('Isometric', 'medieval-isometric-pack'), feature('Top-down', 'space-shooter-kit'), feature('Side-on', '2d-characters-pack'), feature('3/4 view', 'furniture-3d-pack')],
    eyebrow: 'Asset Bench · Free CC0 assets and packs',
    title: 'Pick your camera. Grab the assets.',
    lead: '3D models, isometric art, 2D sprites, effects and sounds to download free, and sorted packs to buy.',
    noun: ['asset', 'assets'],
  };
}
