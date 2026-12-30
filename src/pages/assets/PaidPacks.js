import { escapeHtml as esc } from '../../shared/components/ToolCard.js';
import { PAID_PACKS as PACKS } from './librarySeo.js';

/** The packs to buy on /free-assets. Prices: shared/config/libraryPacks.js. /buy takes the payment; the ZIP comes by private link. */
const n = (v) => v.toLocaleString('en-GB');
const cover = (p) => `/packs/${p.id}-cover.webp`;
const makersOf = (p) => [...new Set(p.items.map((i) => i.by))].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
const what = (p) => (p.items[0].tris === undefined ? `${p.items.length} sets, ${n(p.items.reduce((t, i) => t + i.files, 0))} files` : `${p.items.length} models`);
const FOR = {
  models: ['furniture-3d-pack', 'props-and-tools-3d-pack', 'decor-and-lighting-3d-pack'], isometric: ['medieval-isometric-pack'], characters: ['2d-characters-pack', 'space-shooter-kit'],
  items: ['game-icons-pack'], effects: ['2d-effects-mega-pack'], backgrounds: ['2d-backgrounds-pack'], vfx: ['cinematic-vfx-flipbooks'], sounds: ['game-sound-effects-pack'],
};

export const packCount = PACKS.length;
export const findPaid = (id) => PACKS.find((p) => p.id === id);

const card = (p) => `<li><a class="lib-card" href="/free-assets/${p.id}">
    <img src="${cover(p)}" alt="" width="1600" height="900" loading="lazy" decoding="async" />
    <h4>${esc(p.name)}</h4>
    <p class="lib-cost">£${p.price}</p>
    <p>${what(p)} · ${n(p.mb)} MB</p>
  </a></li>`;

/** The packs that go with one category, above its free files. */
export function forCategory(id) {
  const list = (FOR[id] ?? []).map(findPaid);
  return `<section class="lib-buy" aria-labelledby="lib-buy"><h3 id="lib-buy">Get them in one download</h3><ul class="lib-grid lib-grid--packs">${list.map(card).join('')}</ul></section>`;
}

export function listMarkup() {
  return `<section aria-labelledby="library-title">
    <div class="lib-head"><h2 id="library-title">Packs to buy</h2>
    <p>Each pack is one download, sorted into folders with a list of who made what. You pay once.</p></div>
    <ul class="lib-grid lib-grid--packs">${PACKS.map(card).join('')}</ul>
  </section>`;
}

export function render(container, p) {
  const makers = makersOf(p), three = p.items[0].tris !== undefined, extras = p.items.filter((i) => !i.page).length;
  const groups = [...new Set(p.items.map((i) => i.group))];
  const tris = p.items.map((i) => i.tris);
  const fact = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
  container.innerHTML = `<div class="assets-page"><section class="section container">
    <nav class="lib-crumbs" aria-label="Breadcrumb"><a href="/free-assets">← Assets</a> › <a href="/free-assets?tab=packs">Packs to buy</a> › <span>${esc(p.name)}</span></nav>
    <div class="lib-top">
      <img src="${cover(p)}" alt="Some of what is in the ${esc(p.name)}" width="1600" height="900" />
      <div>
        <h1>${esc(p.name)}</h1>
        <p class="lib-price">£${p.price}</p>
        <p>${esc(p.tagline)}</p>
        <p><strong>A ready-to-use collection of CC0 work.</strong> Asset Bench didn’t make the originals. You’re paying for ${three ? 'converting, checking and sorting them' : 'collecting, checking and sorting them'} into one download. ${extras ? `You can also get ${p.items.length - extras} of the ${p.items.length} free here, one at a time.` : 'You can also get each one free here, one at a time.'}</p>
        <a class="py-zip" href="/buy?pack=${p.id}">Buy for £${p.price}</a>
        <p>One payment, no account needed. You download the ZIP straight after paying.</p>
      </div>
    </div>
    <dl class="lib-facts">
      ${three ? fact('Models', p.items.length) + fact('Triangles', `${n(Math.min(...tris))} to ${n(Math.max(...tris))} each`) + fact('Format', 'GLB, textures inside') + fact('Textures', '1024 px PBR')
    : fact('Sets', p.items.length) + fact('Files', p.files.slice(0, 4).map(([k, v]) => `${n(v)} ${k === 'blend' ? 'Blender' : k.toUpperCase()}`).join(', '))}
      ${fact('Download', `${n(p.mb)} MB ZIP`)}
      ${fact('Licence', '<a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0</a>, free for any use')}
    </dl>
    <h2 class="lib-contents">What’s inside</h2>
    ${groups.map((g) => { const list = p.items.filter((i) => i.group === g); return `<section class="lib-group"><h3>${esc(g[0] + g.slice(1).toLowerCase())} <span>${list.length}</span></h3>
      <ul class="${list[0].pic ? 'lib-grid lib-grid--small' : ''}">${list.map((i) => `<li class="${i.pic ? 'lib-card' : 'lib-sound'}">
        ${i.pic ? `<img src="${i.pic}" alt="" width="560" height="560" loading="lazy" decoding="async" />` : '<div>'}
        <h4>${esc(i.name)}</h4>
        <p>${i.tris === undefined ? `${n(i.files)} file${i.files === 1 ? '' : 's'}` : `${n(i.tris)} triangles`}</p>
        <p>By ${esc(i.by)} · <a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">Original<span class="visually-hidden"> ${esc(i.name)}</span></a></p>
        ${i.pic ? '' : `</div><audio controls preload="none" src="/packs/${i.samples[0].file}" aria-label="${esc(i.name)}"></audio>`}
      </li>`).join('')}</ul></section>`; }).join('')}
    <footer class="py-licence"><h3>Licence and credits</h3>
      <p>Everything here is CC0, so you can use, change and share it, including in paid work, without credit. The ZIP has a contents list naming each maker and linking to each original. The makers haven’t endorsed this pack.</p>
      <p>Work by ${esc(makers.join('; '))}.</p>
    </footer>
  </section></div>`;
}
