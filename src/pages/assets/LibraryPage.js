import './assets.css';
import { escapeHtml as esc } from '../../shared/components/ToolCard.js';
import { FREE_PACKS, LIBRARY, packFiles as files } from './librarySeo.js';
import * as paid from './PaidPacks.js';

/**
 * The Assets tab's library: one list per category, split into the catalogue's sub-categories, and a page per item.
 * 3D models open in the Shop's own model page; 2D, effects and sound packs have their own page here; packs to buy are in
 * PaidPacks.js. The ZIPs are in storage (/free-files/, worker/packs.js); pictures and sound samples are in public/packs/.
 */
const CATEGORIES = [
  { id: 'models', name: '3D models', intro: 'GLB files with their textures inside. Turn each one around before you download it.', groups: ['Beds and Storage', 'Chairs and Sofas', 'Tables and Desks', 'Decor', 'Household Props', 'Lighting', 'Nature Plants and Food', 'Tools and Industrial', 'Weapons'] },
  { id: 'isometric', name: 'Isometric', intro: 'Buildings, roads, dungeons, trees and vehicles drawn at an isometric angle.', groups: ['Medieval and Historic Buildings', 'City and Roads', 'Dungeons Ruins and Walls', 'Nature and Ground', 'Vehicles'] },
  { id: 'characters', name: '2D characters and vehicles', intro: 'Sprites for characters, ships and tanks.', groups: ['Characters', 'Spaceships and Shooters', 'Tanks and War'] },
  { id: 'items', name: '2D items and icons', intro: 'Inventory items, skill icons and menu art.', groups: ['Items and Weapons', 'Skills and Powers', 'Menu Art'] },
  { id: 'effects', name: '2D effects', intro: 'Animated explosions, magic, fire, smoke and hits, as sprite sheets or single frames.', groups: ['Explosions', 'Magic', 'Fire and Smoke', 'Hits Blood and Muzzle Flash', 'Particles and Glows', 'Mixed Effects'] },
  { id: 'backgrounds', name: '2D backgrounds and tiles', intro: 'Scenes, scrolling layers and level tiles.', groups: ['Backgrounds', 'Tiles and Level Art'] },
  { id: 'vfx', name: 'VFX flipbooks', intro: 'Rendered fire, smoke and explosion sheets from Unity, as EXR, TGA and PNG.', groups: ['Explosions', 'Fire', 'Smoke and Clouds'] },
  { id: 'sounds', name: 'Sounds', intro: 'Sound effects in ZIP packs. Play a few before you download.', groups: ['Explosions and Weapons', 'Hits and Impacts', 'Sci-Fi and Space', 'Retro and Mixed'] },
];
const NAMES = { 'Nature Plants and Food': 'Nature, plants and food', 'Dungeons Ruins and Walls': 'Dungeons, ruins and walls', 'Hits Blood and Muzzle Flash': 'Hits, blood and muzzle flash', 'Sci-Fi and Space': 'Sci-fi and space' };
const groupName = (g) => NAMES[g] ?? g[0] + g.slice(1).toLowerCase();
const n = (v) => v.toLocaleString('en-GB');
const size = (mb) => (mb < 0.1 ? `${Math.max(1, Math.round(mb * 1024))} KB` : `${mb.toFixed(1)} MB`);

/** The categories that have something in them, each with its items. */
export const categories = CATEGORIES.map((c) => ({ ...c, items: c.id === 'models' ? LIBRARY : FREE_PACKS.filter((p) => p.cat === c.id) })).filter((c) => c.items.length);

const modelCard = (m) => `<li><a class="lib-card" href="/free-assets/${m.id}">
    <img src="/vault/${m.id}-sm.webp" alt="" width="560" height="560" loading="lazy" decoding="async" />
    <h4>${esc(m.name)}</h4>
    <p>${n(m.specs.triangles)} triangles · ${size(m.kb.download / 1024)}</p>
    <p>By ${esc(m.source.by)} · CC0</p>
  </a></li>`;
const packCard = (p) => `<li><a class="lib-card" href="/free-assets/${p.id}">
    <img src="/packs/${p.id}.webp" alt="" width="720" height="720" loading="lazy" decoding="async" />
    <h4>${esc(p.name)}</h4>
    <p>${files(p)} · ${size(p.mb)}</p>
    <p>By ${esc(p.by)} · CC0</p>
  </a></li>`;
const player = (p, s) => `<audio controls preload="none" src="/packs/${s.file}" aria-label="${esc(`${s.name} from ${p.name}`)}"></audio>`;
const soundRow = (p) => `<li class="lib-sound">
    <div><h4><a href="/free-assets/${p.id}">${esc(p.name)}</a></h4>
    <p>${files(p)} · ${size(p.mb)}</p><p>By ${esc(p.by)} · CC0</p></div>
    ${player(p, p.samples[0])}
  </li>`;
const slugOf = (g) => g.toLowerCase().replace(/[^a-z]+/g, '-');

export function listMarkup(c) {
  const groups = c.groups.map((g) => [g, c.items.filter((i) => i.group === g)]).filter(([, list]) => list.length);
  const card = c.id === 'models' ? modelCard : packCard;
  return `<section aria-labelledby="library-title">
    <div class="lib-head"><h2 id="library-title">${c.id === 'models' ? 'Free 3D models' : esc(c.name)}</h2>
    <p>${esc(c.intro)} Everything here is CC0, so you can use it for anything.</p></div>
    ${c.items.length > 20 ? `<nav class="lib-jump" aria-label="${esc(c.name)} categories">${groups.map(([g, list]) => `<a href="#${slugOf(g)}">${esc(groupName(g))} <span>${list.length}</span></a>`).join('')}</nav>` : ''}
    ${paid.forCategory(c.id)}
    ${groups.map(([g, list]) => `<section class="lib-group" id="${slugOf(g)}"><h3>${esc(groupName(g))}</h3>
    ${c.id === 'sounds' ? `<ul>${list.map(soundRow).join('')}</ul>` : `<ul class="lib-grid">${list.map(card).join('')}</ul>`}</section>`).join('')}
  </section>`;
}

/** A 2D, effects or sound pack's own page. */
function renderPack(container, p) {
  const c = CATEGORIES.find((x) => x.id === p.cat);
  container.innerHTML = `<div class="assets-page"><section class="section container">
    <nav class="lib-crumbs" aria-label="Breadcrumb"><a href="/free-assets">← Assets</a> › <a href="/free-assets?tab=${c.id}">${esc(c.name)}</a> › <span>${esc(p.name)}</span></nav>
    <div class="lib-top lib-top--pack">
      ${p.samples ? `<div class="lib-samples"><h2>Listen</h2>${p.samples.map((s) => `<p>${esc(s.name.replaceAll('_', ' '))}</p>${player(p, s)}`).join('')}</div>` : `<img src="/packs/${p.id}.webp" alt="Preview of ${esc(p.name)}" width="720" height="720" />`}
      <div>
        <h1>${esc(p.name)}</h1>
        <p class="lib-price">Free</p>
        <p>Made by ${esc(p.by)}. Asset Bench didn’t make this pack.</p>
        <a class="py-zip" href="/free-files/${p.id}.zip" download>Download ZIP <span>${size(p.mb)}</span></a>
      </div>
    </div>
    <dl class="lib-facts">
      <div><dt>Inside</dt><dd>${files(p, 5)}</dd></div>
      <div><dt>Category</dt><dd>${esc(groupName(p.group))}</dd></div>
      <div><dt>Source</dt><dd><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.site)}</a></dd></div>
      <div><dt>Licence</dt><dd><a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0</a>, free for any use${p.choice ? '. The maker offers other licences too; this copy is CC0' : ''}</dd></div>
    </dl>
  </section></div>`;
}

export async function render(container, { slug }) {
  const forSale = paid.findPaid(slug);
  if (forSale) return paid.render(container, forSale);
  const pack = FREE_PACKS.find((p) => p.id === slug);
  if (pack) return renderPack(container, pack);
  const asset = LIBRARY.find((m) => m.id === slug);
  return (await import('../vault/ModelPage.js')).render(container, { asset, id: slug });
}
