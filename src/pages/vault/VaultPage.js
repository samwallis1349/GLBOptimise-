import { ANGLES, ASSETS, CATEGORIES, PACKS, angleLabel, typeLabel, isModel } from './vaultCatalog.js';
// import { mountInstall } from './installViewer.js'; (unused since 3 Dec 2026: 3D viewer removed, workshop game coming soon)
// import { mountFileViewer } from './fileViewer.js'; // 21 Nov: was the free iso tools (isoTools.js) (unused since 3 Dec 2026: 3D viewer removed, workshop game coming soon)
import { mountViewer } from './modelViewer.js';
import { mountShopGadget } from './workshop/ShopGadget.js';
import { mountRobotLair } from './workshop/RobotLair.js';
import './workshop/shopWorkshop.css';
import { TRIPO_GUIDE_PATH, TRIPO_LINK_ATTRS } from '../../shared/config/tripo.js';
import { trackApiEvent } from '../../shared/components/ApiLaunchModal.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
import { buyLink, PACK_PRICE } from './liveListings.js'; // 💷 £3 packs (21 Nov)
import { PRICE_LABEL, CHECKOUT_URL } from '../../shared/config/billing.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS } from '../../shared/config/shopProducts.js'; // 🏭 Studio paid orders (4 Dec)
import './vault.css';

/**
 * Vault — the premium gallery: Asset Bench's own game asset libraries plus
 * merch. No user uploads (copyright), so everything shown is ours.
 * Browse by pack and camera angle, open any graphic for a large preview,
 * and use the free isometric tools (grid maker, map mock-up, prompt builder; isoTools.js).
 */

const img = (id, small = true) => `/vault/${id}${small ? '-sm' : ''}.webp`;
const packOf = (id) => PACKS.find((p) => p.id === id);
const isRigged = (a) => a.sub === 'rigged' || (a.clips?.length ?? 0) > 0;
const isColouring = (a) => a.pack === 'colouring-pages' || a.sub === 'colouring-pages' || a.cat === 'colouring-pages';
// Kenney's four free libraries are one library to the visitor (21 Nov): one card that opens to show the four, and one
// "Kenney" filter in the gallery. inPack() matches a filter value against an asset's library.
const KENNEY_FILTER = 'kenney';
const isFree = (a) => Boolean(packOf(a.pack)?.source);
const sprites = (list) => list.reduce((n, a) => n + (a.count ?? 0), 0);
const coverOf = (p) => { const ok = p.cover.filter((id) => ASSETS.some((a) => a.id === id)); return (ok.length ? ok : ASSETS.filter((a) => a.pack === p.id).map((a) => a.id)).slice(0, 3); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/></svg>';

function packCard(p) {
  const packAssets = ASSETS.filter((a) => a.pack === p.id);
  const count = packAssets.length;
  const models = packAssets.filter(isModel);
  const angles = [...new Set(packAssets.map((a) => a.angle))].sort((a, b) => a - b);
  const n = sprites(packAssets);
  const metaText = p.source
    ? `${count} sheets · ${n.toLocaleString('en-GB')} sprites · by ${esc(p.source.by)} · ${angles.map(angleLabel).join(' · ')}`
    : models.length && !models.some((m) => (m.clips?.length ?? 0) > 0) // 🧊 un-rigged models (21 Nov)
      ? `${models.length} static 3D model${models.length === 1 ? '' : 's'} · GLB · no rig · ${models.every((m) => (m.price ?? 0) === 0) ? 'Free Download' : `from £${PACK_PRICE}`}`
    : models.length
      ? `${models.length} rigged 3D character${models.length === 1 ? '' : 's'} · ${models[0].clips?.length ?? 0} animation${(models[0].clips?.length ?? 0) === 1 ? '' : 's'} · GLB & FBX · ${(models[0].price ?? 0) === 0 ? 'Free Download' : `£${models[0].price.toFixed(2)}`}`
      : `${count} graphic${count === 1 ? '' : 's'} · ${angles.map(angleLabel).join(' · ')}`;
  return `
    <button type="button" class="vlt-pack" style="--tone:${p.tone}" data-pack="${p.id}">
      <span class="vlt-pack__art vlt-pack__art--${coverOf(p).length}">${coverOf(p).map((c) => `<img src="${img(c)}" alt="" loading="lazy" />`).join('')}</span>
      <span class="vlt-pack__body">
        <span class="vlt-pack__name">${esc(p.name)}</span>
        <span class="vlt-pack__blurb">${esc(p.blurb)}</span>
        <span class="vlt-pack__meta">${metaText}</span>
      </span>
      ${p.source ? `<span class="vlt-premium vlt-premium--free">Free · CC0</span>` : models.length ? `<span class="vlt-premium vlt-premium--free">Live 3D · ${(models[0].price ?? 0) === 0 ? 'Free' : `£${models[0].price.toFixed(2)}`}</span>` : `<span class="vlt-premium">${LOCK} Premium</span>`}
    </button>`;
}

/** Kenney's libraries as one: a card that opens (a <details>) to show his four packs. */
function kenneyCard(FREE_PACKS) {
  const all = ASSETS.filter((a) => FREE_PACKS.some((f) => f.id === a.pack));
  const covers = FREE_PACKS.map((f) => coverOf(f)[0]).filter(Boolean).slice(0, 3);
  return `
      <details class="vlt-kenney">
        <summary class="vlt-pack vlt-kenney__card" style="--tone:${FREE_PACKS[0].tone}">
          <span class="vlt-pack__art vlt-pack__art--${covers.length}">${covers.map((c) => `<img src="${img(c)}" alt="" loading="lazy" />`).join('')}</span>
          <span class="vlt-pack__body">
            <span class="vlt-pack__name">Kenney · Free starter libraries</span>
            <span class="vlt-pack__blurb">${FREE_PACKS.length} libraries of isometric game art by <a href="${FREE_PACKS[0].source.url}" target="_blank" rel="noopener">Kenney</a>: ${FREE_PACKS.map((f) => esc(f.name)).join(', ')}. Public domain (CC0) - free for any game, commercial included.</span>
            <span class="vlt-pack__meta">${all.length} sheets · ${sprites(all).toLocaleString('en-GB')} sprites · by Kenney</span>
          </span>
          <span class="vlt-premium vlt-premium--free">Free · CC0</span>
          <span class="vlt-kenney__toggle" aria-hidden="true"><span class="vlt-kenney__more">Show the ${FREE_PACKS.length} libraries</span><span class="vlt-kenney__less">Hide</span> <i>▾</i></span>
        </summary>
        <div class="vlt-packs vlt-packs--free vlt-kenney__packs">${FREE_PACKS.map(packCard).join('')}</div>
      </details>`;
}

function assetCard(a) {
  const p = packOf(a.pack);
  // Model listings open their full product sheet (/vault/models/<id>) with interactive 3D turntable & specs.
  if (isModel(a)) {
    const priceLabel = (a.price ?? 0) === 0 ? 'Free' : `£${a.price.toFixed(2)}`;
    const clips = a.clips?.length ?? 0; // 2 Dec 2026 (user: vault artist must accept models with any number of animations): no phantom 10
    const tris = (a.specs?.triangles ?? 30898).toLocaleString('en-GB');
    return `
      <a class="vlt-card vlt-card--model" style="--tone:${p.tone}" href="#vlt-characters" aria-label="Jump to ${esc(a.name)} 3D model card & gallery">
        <span class="vlt-card__stage"><img src="${img(a.id)}" alt="${esc(a.name)}" loading="lazy" /></span>
        <span class="vlt-card__angle">3D · ${clips} clip${clips === 1 ? '' : 's'}</span>
        <span class="vlt-card__price">${priceLabel}</span>
        <span class="vlt-card__info">
          <span class="vlt-card__name">${esc(a.name)}</span>
          <span class="vlt-card__meta">${esc(a.tagline ?? `${p.name} · ${typeLabel(a)}`)}</span>
          <span class="vlt-card__pills">
            <span>GLB &amp; FBX</span>
            <span>${tris} tris</span>
            <span>${a.specs?.bones ?? 24} bones</span>
            <span>Visual Studio</span>
            <span>${(a.price ?? 0) === 0 ? 'Free Download' : buyLink(a) ? `£${PACK_PRICE}` : 'Coming soon'}</span>
          </span>
          <span class="vlt-card__cta">Inspect 3D model ↑</span>
        </span>
      </a>`;
  }
  const inner = `
      <span class="vlt-card__stage"><img src="${img(a.id)}" alt="${esc(a.name)}" loading="lazy" /></span>
      <span class="vlt-card__angle">${angleLabel(a.angle)}</span>
      ${p.source ? '<span class="vlt-card__free" title="Free, CC0">Free</span>' : `<span class="vlt-card__lock" title="Premium">${LOCK}</span>`}
      <span class="vlt-card__info"><span class="vlt-card__name">${esc(a.name)}</span><span class="vlt-card__meta">${esc(p.name)} · ${esc(typeLabel(a))}${a.count ? ` · ${a.count} sprites` : ''}${p.source ? ` · by ${esc(p.source.by)}` : ''}</span></span>`;
  return `
    <button type="button" class="vlt-card" style="--tone:${p.tone}" data-open="${a.id}" aria-label="Preview ${esc(a.name)}">${inner}</button>`;
}

/** An un-rigged model on the second tab: its picture, name, size and a popup for details & art. */
function staticModelCard(a) {
  const tris = Number(a.specs?.triangles) || 0;
  const buy = buyLink(a);
  return `
    <article class="vlt-static">
      <button type="button" class="vlt-static__pic" data-model-popup="${esc(a.id)}" aria-label="View ${esc(a.name)} details &amp; artwork"><img src="${img(a.id, true)}" alt="${esc(a.name)}" loading="lazy" /></button>
      <div class="vlt-static__body">
        <h3><button type="button" class="vlt-linkbtn" data-model-popup="${esc(a.id)}">${esc(a.name)}</button></h3>
        <p>${esc(a.tagline ?? 'Static game-ready model')}</p>
        <span class="vlt-static__meta">${tris ? `${tris.toLocaleString('en-GB')} tris · ` : ''}GLB · no rig · Visual Studio</span>
        <div class="vlt-static__acts">
          <a class="vlt-btn vlt-btn--gold" href="${(a.price ?? 0) === 0 ? esc(a.model) : buy ? esc(buy) : '#'}" ${(a.price ?? 0) === 0 ? `download="${esc(a.id)}.glb"` : buy ? 'rel="noopener"' : `data-model-popup="${esc(a.id)}"`}>${(a.price ?? 0) === 0 ? '⬇ Free GLB' : buy ? `£${PACK_PRICE} · Buy` : 'Details &amp; Art'}</a>
          <button type="button" class="vlt-btn vlt-btn--ghost" data-model-popup="${esc(a.id)}">Details &amp; Art</button>
        </div>
      </div>
    </article>`;
}

function modelSpotlightCard(a) {
  const isFreeModel = (a.price ?? 0) === 0;
  const priceLabel = isFreeModel ? 'Free Download' : `£${PACK_PRICE}`;
  const buy = buyLink(a);
  const clips = a.clips ?? []; // 2 Dec 2026 (user: vault artist must accept models with any number of animations): 0 or many, as listed (was a default of 10 names)
  // 20 Nov: priced characters (the Vault Artist's listings, £2.50) aren't sold yet, so they don't say "free" or offer
  // the download; their card says the pack is coming (vaultCatalog.js 'characters': one payment link, once storage exists).
  const badges = a.badges ?? ['Commercial Use', 'Royalty-Free', isFreeModel ? 'Free Download' : buy ? 'Instant Download' : 'Full pack coming soon'];
  const modelUrl = a.model ?? `/vault/models/${a.id}.glb`;
  return `
    <article class="vlt-char-spot" data-model-gallery="${a.id}" data-model-url="${esc(modelUrl)}">
      <div class="vlt-char-spot__media">
        <div class="vlt-char-spot__stage">
          <div class="vmp-viewer" data-mode="loading" data-model-stage>
            <button type="button" class="vmp-viewer__badge" data-spin-btn aria-pressed="true">Spin</button>
            <div class="vmp-viewer__tools">
              <button type="button" class="vmp-viewer__tool" data-wire-btn aria-pressed="false">Wireframe</button>
              <button type="button" class="vmp-viewer__tool" data-grid-btn aria-pressed="false">Engine Grid</button>
            </div>
            <div class="vmp-viewer__status" data-viewer-status>Drag to orbit · Loading 3D model…</div>
          </div>
        </div>
        <div class="vlt-char-spot__clips" role="group" aria-label="Animation clips"${clips.length ? '' : ' hidden'}>
          ${clips.map((c, idx) => `<button type="button" class="vlt-chip${idx === 0 ? ' is-active' : ''}" data-clip="${esc(c)}">${esc(a.clipLabels?.[c] ?? c)}</button>`).join('')}
        </div>
      </div>
      <div class="vlt-char-spot__body">
        <div class="vlt-char-spot__top">
          <p class="vlt-eyebrow">3D Characters · Rigged &amp; Animated</p>
          <span class="vlt-char-spot__price">${priceLabel}</span>
        </div>
        <h3>${esc(a.name)}</h3>
        <p class="vlt-char-spot__tagline">${esc(a.tagline ?? '')}</p>
        <div class="vlt-char-spot__badges">
          ${badges.map((b) => `<span>✓ ${esc(b)}</span>`).join('')}
        </div>
        <p class="vlt-char-spot__desc">${esc(a.hook ?? a.description ?? '')}</p>
        <dl class="vlt-char-spot__facts">
          <div><dt>Formats</dt><dd>${esc(a.specs?.formats ?? 'GLB, FBX, PNG')}</dd></div>
          <div><dt>Geometry</dt><dd>${(a.specs?.triangles ?? 30898).toLocaleString('en-GB')} triangles</dd></div>
          <div><dt>Rigging</dt><dd>${a.specs?.bones ?? 24}-bone humanoid rig</dd></div>
          <div><dt>Animations</dt><dd>${clips.length ? `${clips.length} animation clip${clips.length === 1 ? '' : 's'}` : 'None (rigged, no clips)'}</dd></div>
          <div><dt>Textures</dt><dd>${esc(a.specs?.textures ?? '1024 px PBR (Albedo, Normal, Metallic, Roughness)')}</dd></div>
          <div><dt>Engines</dt><dd>${esc(a.specs?.compatibility ?? 'Unity, Unreal 5, Godot 4, Blender, Visual Studio')}</dd></div>
        </dl>
        <div class="vlt-char-spot__actions">
          ${isFreeModel
            ? `<a class="vlt-btn vlt-btn--gold" href="${esc(modelUrl)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
            : buy
              ? `<a class="vlt-btn vlt-btn--gold" href="${esc(buy)}" rel="noopener">${priceLabel} · Buy the full pack</a>`
              : `<button type="button" class="vlt-btn vlt-btn--gold" disabled>${priceLabel} · Full pack coming soon</button>`}
          <button type="button" class="vlt-btn vlt-btn--ghost" data-model-popup="${esc(a.id)}">Artwork &amp; Info</button>
        </div>
      </div>
    </article>`;
}

/** 👕 Merch Studio with a Vault picture already on the tee (src/tools/merch-studio passes ?art / ?name to the app). */
export const studioLink = (art, name) => `/merch-studio?${new URLSearchParams({ art, name: String(name ?? '').slice(0, 40) })}`;


/**
 * "Pick your camera" hero (3 Dec 2026, user: "change the hero for this" - Shop hero pick your camera@2x.png): the same
 * asset (BenchBot, rendered by scripts/vault-models/hero-cameras.mjs) through each game camera, with three shop assets
 * drawn for that camera underneath.
 */
const HERO_CAMERAS = [
  { id: 'iso', label: 'Isometric', still: 'benchbot-iso', picks: ['drone-hangar', 'plant-stall', 'garden-coin'] },
  { id: 'top', label: 'Top-down', still: 'benchbot-top', picks: ['stone-tiles', 'grass-dirt-and-gravel-terrain-tile-atlas', 'post-apocalyptic-survivor-character-sheet'] },
  { id: 'side', label: 'Side-on', still: 'benchbot-side', picks: ['desert-ruins-asset-portfolio', 'desert-dead-tree-sprite-collection', 'emerald-leaf-energy-sprite-sheet'] },
  { id: 'threeq', label: '3/4 view', still: 'benchbot-threeq', picks: ['runic-battle-axe', 'gilded-guardian-shield', 'futuristic-drone'] },
];
const HERO_SHORT = { 'drone-hangar': 'Sci-fi hangar', 'plant-stall': 'Market stall', 'garden-coin': 'Greenfolk coin', 'grass-dirt-and-gravel-terrain-tile-atlas': 'Terrain tile atlas', 'post-apocalyptic-survivor-character-sheet': 'Survivor sheet', 'desert-ruins-asset-portfolio': 'Desert ruins', 'desert-dead-tree-sprite-collection': 'Dead trees', 'emerald-leaf-energy-sprite-sheet': 'Leaf energy FX' };
const heroCamName = (a) => (a.angle === 0 ? 'Front' : a.angle === 90 ? 'Top-down' : 'Isometric');

function heroPickCard(id, cam) {
  const a = ASSETS.find((x) => x.id === id);
  if (!a) return '';
  const model = isModel(a);
  const src = model && cam.id === 'threeq' && a.views?.includes(`${id}-three-quarter`) ? img(`${id}-three-quarter`) : img(id);
  const kind = model ? '3D model' : typeLabel(a) || a.sub;
  const view = model ? (cam.id === 'threeq' ? '3/4 view' : cam.label) : heroCamName(a);
  const inner = `<span class="vlt-cam__pick-pic"><img src="${esc(src)}" alt="" loading="lazy" /></span>
      <strong>${esc(HERO_SHORT[id] ?? a.name)}</strong><small>${esc(kind)} · ${esc(view)}</small>`;
  return model && a.model
    ? `<a class="vlt-cam__pick" href="/vault/models/${esc(id)}">${inner}</a>`
    : `<div class="vlt-cam__pick">${inner}</div>`;
}

function colouringPageCard(a) {
  const srcSmall = a._artSrc || img(a.id, true);
  const srcFull = a._artSrc || img(a.id, false);
  const masterSrc = a.master || a._masterSrc || '';
  const formats = Array.isArray(a.formats) && a.formats.length
    ? a.formats
    : [...(masterSrc ? ['Master Coloured'] : []), 'PNG', 'JPG', 'SVG', 'WebP'];
  const sp = a.specs ?? {};
  const specRows = [
    sp.paperSize ? ['Paper', sp.paperSize.split('·')[0].trim()] : null,
    sp.lineStyle ? ['Style', sp.lineStyle] : null,
    sp.ageLevel ? ['Level', sp.ageLevel] : null,
    sp.resolution ? ['Resolution', sp.resolution.split('·')[0].trim()] : null,
  ].filter(Boolean);
  return `
    <article class="vlt-colour-card vlt-colour-card--free">
      <div class="vlt-colour-card__inner">
        <button type="button" class="vlt-colour-card__pic" data-colour-preview="${esc(srcFull)}" data-colour-name="${esc(a.name)}" data-colour-id="${esc(a.id)}" aria-label="Preview ${esc(a.name)} colouring page">
          <img src="${esc(srcSmall)}" alt="${esc(a.name)}" loading="lazy" />
          <span class="vlt-colour-card__badge">✦ FREE</span>
        </button>
        <div class="vlt-colour-card__body">
          <p class="vlt-colour-card__eyebrow">${a._fromModel ? `Free 3D Character Bonus · ${esc(a._fromModel)}` : `Free Print-Ready Colouring Page${a.genre ? ` · ${esc(a.genre)}` : ''}`}</p>
          <h3>${esc(a.name)}</h3>
          <p>${esc(a.tagline ?? 'Includes Master Coloured copy + free printable PNG, JPG, SVG & WebP colouring page.')}</p>
          <div class="vlt-colour-card__pills">
            ${formats.map((f) => `<span>${esc(f)}</span>`).join('')}
          </div>
          ${specRows.length ? `
          <dl class="vlt-colour-card__specs">
            ${specRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
          </dl>` : ''}
          <div class="vlt-colour-card__actions">
            <a class="vlt-btn vlt-btn--gold" href="${esc(a.downloadZip || srcFull)}" download="${esc(a.downloadZip ? `${a.id}-pack.zip` : `${a.id}.png`)}">${a.downloadZip ? '⬇ Download Pack (.ZIP)' : '⬇ Free Download'}</a>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-colour-preview="${esc(srcFull)}" data-colour-name="${esc(a.name)}" data-colour-id="${esc(a.id)}">🔍 Preview</button>
            ${masterSrc ? `<button type="button" class="vlt-btn vlt-btn--ghost" data-colour-preview="${esc(masterSrc)}" data-colour-name="${esc(a.name)} — Master Coloured Copy" data-colour-id="${esc(a.id)}" data-colour-master="1">🎨 Master</button>` : ''}
          </div>
        </div>
      </div>
    </article>`;
}

export function render(container) {
  // Compute lists fresh on every render so live listings from /api/vault/listings always appear immediately.
  const LIVE_PACKS = PACKS.filter((p) => ASSETS.some((a) => a.pack === p.id));
  const GRID_ASSETS = ASSETS;
  const MODEL_LISTINGS = ASSETS.filter(isModel);
  const RIGGED = MODEL_LISTINGS.filter(isRigged);
  const STATIC_MODELS = MODEL_LISTINGS.filter((a) => !isRigged(a));
  const OWN_PACKS = LIVE_PACKS.filter((p) => !p.source);
  const FREE_PACKS = LIVE_PACKS.filter((p) => p.source);
  const inPack = (a, pack) => pack === 'all' || a.pack === pack || (pack === KENNEY_FILTER && FREE_PACKS.some((f) => f.id === a.pack));
  const chipFor = (pack) => (FREE_PACKS.some((f) => f.id === pack) ? KENNEY_FILTER : pack);

  // Dedicated colouring pages (curated catalog + any live Shop Agent colouring page uploads)
  const standaloneColouring = ASSETS.filter(isColouring);
  const COLOURING_PAGES = standaloneColouring;

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'vlt';
  root.innerHTML = `
    <!-- Interactive 3D Browser-Game Workshop Stage (top of /shop) -->
    <section class="vlt-hero vlt-cam" data-cam-hero>
      <div class="container vlt-cam__inner">
        <div class="vlt-cam__copy">
          <p class="vlt-eyebrow">${LOCK} The Shop · Made in-house</p>
          <h1>Pick your camera. <span>Get assets drawn for it.</span></h1>
          <p class="vlt-cam__lead">Game asset packs sorted by camera angle: 3D characters, buildings, props, VFX, icons and tiles. Every pack is made by Asset Bench, so you get full commercial rights to every file.</p>
          <div class="vlt-cam__picker">
            <p class="vlt-cam__label">Your game's camera</p>
            <div class="vlt-cam__pills" role="group" aria-label="Your game's camera">
              ${HERO_CAMERAS.map((c, i) => `<button type="button" class="vlt-cam__pill${i ? '' : ' is-on'}" data-cam="${c.id}" aria-pressed="${i ? 'false' : 'true'}">${esc(c.label)}</button>`).join('')}
            </div>
          </div>
          <div class="vlt-cam__cta">
            <a class="vlt-btn vlt-cam__buy" href="${CHECKOUT_URL}">Unlock every pack <span>· ${esc(PRICE_LABEL)}</span></a>
            <a class="vlt-btn vlt-btn--ghost vlt-cam__browse" href="#vlt-characters" data-cam-browse>Browse ${esc(HERO_CAMERAS[0].label.toLowerCase())} assets</a>
          </div>
          <ul class="vlt-cam__ticks">
            <li>Full commercial rights</li>
            <li>Rigged characters included</li>
            <li>Free CC0 starter packs from <a href="https://kenney.nl" target="_blank" rel="noopener">Kenney</a></li>
          </ul>
        </div>
        <div class="vlt-cam__show">
          <figure class="vlt-cam__stage">
            <span class="vlt-cam__chip"><i aria-hidden="true"></i>Same asset · <b data-cam-chip>${esc(HERO_CAMERAS[0].label)}</b> camera</span>
            <img class="vlt-cam__still" src="/vault/hero/${HERO_CAMERAS[0].still}.webp?v=4" alt="BenchBot, the Asset Bench robot, seen through an isometric game camera" data-cam-still width="900" height="900" />
            <figcaption>BenchBot · rigged character</figcaption>
          </figure>
          <div class="vlt-cam__picks" data-cam-picks>${HERO_CAMERAS[0].picks.map((id) => heroPickCard(id, HERO_CAMERAS[0])).join('')}</div>
        </div>
      </div>
    </section>

    <!-- 4 Dec 2026 (user: "put the lair back in"); 5 Dec 2026 moved to the top of the page, under the hero (RobotLair.js) -->
    <section class="vlt-workshop-band" id="vlt-workshop" aria-label="Robot Lair">
      <div class="container">
        <div class="vlt-workshop-head">
          <div>
            <p class="vlt-eyebrow vlt-eyebrow--free">🤖 Robot Lair · Where Studio orders get built</p>
            <h1 class="vlt-workshop-head__title">Step inside the <span>Robot Lair.</span></h1>
          </div>
          <p class="vlt-workshop-head__sub">BenchBot works every Studio paid order here, at the terminal and the workbench. Click him to place yours.</p>
        </div>
        <div class="vlt-lair" data-lair-slot></div>
      </div>
    </section>

    <!-- 4 Dec 2026 (user: "update the website with the new products on the shop page top, studio paid orders"):
         the 13 made-to-order Studio products (shared/config/shopProducts.js), each built by its own Genius Agent in the
         Build Workshop. "Order" opens that product's form in the Studio Order Card (ShopGadget.js, 'ab:studio-order'). -->
    <section class="container vlt-section vlt-studio" id="vlt-studio" aria-labelledby="vlt-studio-title">
      <div class="vlt-studio__head">
        <p class="vlt-eyebrow">🏭 Studio · paid orders</p>
        <h2 id="vlt-studio-title">Made to order by the AssetBench Studio</h2>
        <p class="vlt-studio__sub">${SHOP_PRODUCTS.length} production services, each run by its own specialist agent. Pick one, send your brief, pay once, and the finished files come back to you within <b>1–24 hours</b>.</p>
      </div>
      <div class="vlt-studio__grid">
        ${SHOP_PRODUCTS.map((p) => { const c = SHOP_CATEGORIES.find((x) => x.id === p.category); return `
          <article class="vlt-studio__card">
            <div class="vlt-studio__art"><img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" width="320" height="180"><span class="vlt-studio__tag">${c ? `${c.icon} ${esc(c.label)}` : ''}</span></div>
            <div class="vlt-studio__body">
              <h4>${esc(p.name)}</h4>
              <p>${esc(p.summary)}</p>
              <div class="vlt-studio__foot">
                <b>£${p.priceGbp}</b>
                <button type="button" class="vlt-btn vlt-btn--gold" data-studio-order="${esc(p.id)}">Order →</button>
              </div>
            </div>
          </article>`; }).join('')}
        <!-- 4 Dec 2026 (user: "dismantle the robot lair, make the right card that updates with choice the last squares of
             the top grid, making the grid of services square"): the order card fills the grid's last row (CSS --span-N). -->
        <aside class="sws-paycard vlt-studio__gadget" data-paycard aria-label="Studio order card" style="${[8, 4, 3, 2].map((n) => `--span-${n}:${n - (SHOP_PRODUCTS.length % n)}`).join(';')}"></aside>
      </div>
    </section>

    <!-- 3 Dec 2026 (user: "put the merch tool at the top of the page under hero", then "move the assetbench workshop to above the merch tool"). -->
    <section class="container vlt-section vlt-section--merch-top" id="vlt-merch">
      <div class="vlt-section__head"><h2>Merch Studio</h2><p>Put Shop art - or your own - on a tee, hoodie, cap, tote, mug or phone case, spin it in 3D and save a PNG. <a class="vlt-btn vlt-btn--ghost vlt-merch__open" href="/merch-studio">Open full page →</a></p></div>
      <iframe class="vlt-merch-studio" src="/tools/mockup-studio/index.html?embed=1" title="Asset Bench Merch Studio" loading="eager" allow="fullscreen"></iframe>
    </section>

    <!-- 3 Dec 2026: free 3D viewer and duplicate Studio Bench iframe removed; studio services live in the workshop order card above. -->


    <nav class="vlt-quick" aria-label="Shop quick menu">
      <div class="container vlt-quick__inner">
        <span class="vlt-quick__brand">${LOCK} Shop</span>
        <div class="vlt-quick__links">
          <a href="#vlt-studio" data-quick="vlt-studio">🏭 Studio Orders <small>${SHOP_PRODUCTS.length}</small></a>
          <a href="#vlt-workshop" data-quick="vlt-workshop">🤖 Robot Lair</a>
          <a href="#vlt-merch" data-quick="vlt-merch">👕 Merch Studio</a>
          <a href="#vlt-characters" data-quick="vlt-characters">🧊 3D Models <small>${MODEL_LISTINGS.length}</small></a>
          <a href="#vlt-colouring" data-quick="vlt-colouring">🖍 Colouring Pages <small>${COLOURING_PAGES.length}</small></a>
        </div>
        <a class="vlt-btn vlt-btn--gold vlt-quick__cta" href="/pricing">Unlock</a>
      </div>
    </nav>

    <!-- 20 Nov (user: "on the vault page put the characters 1st"): 3D Models section matching Shop Agent's 3D Models tab. -->
    ${MODEL_LISTINGS.length ? `
    <section class="container vlt-section" id="vlt-characters">
      <div class="vlt-section__head">
        <div>
          <p class="vlt-eyebrow">3D Models · Game-Ready Packs</p>
          <h2>🧊 3D Models</h2>
        </div>
        <p>Rigged, animated humanoid characters with Idle, Walk, Run, Attack and Death clips, 1024 px PBR textures, Character Art, Line Studio colouring page, import guides and live 3D inspection.</p>
      </div>
      <div class="vlt-tabs" role="tablist" aria-label="3D models" data-tabs>
        <span class="vlt-tabs__glider" aria-hidden="true"></span>
        <button type="button" class="vlt-tabs__tab is-on" role="tab" id="vlt-tab-rigged" aria-controls="vlt-panel-rigged" aria-selected="true" data-tab="rigged">Rigged &amp; animated <span class="vlt-tabs__n">${RIGGED.length}</span></button>
        <button type="button" class="vlt-tabs__tab" role="tab" id="vlt-tab-static" aria-controls="vlt-panel-static" aria-selected="false" tabindex="-1" data-tab="static">Un-rigged models <span class="vlt-tabs__n">${STATIC_MODELS.length}</span></button>
      </div>
      <div class="vlt-tabpanel is-on" role="tabpanel" id="vlt-panel-rigged" aria-labelledby="vlt-tab-rigged">
        <div class="vlt-char-list">
          ${RIGGED.map(modelSpotlightCard).join('')}
        </div>
      </div>
      <div class="vlt-tabpanel" role="tabpanel" id="vlt-panel-static" aria-labelledby="vlt-tab-static" hidden>
        ${STATIC_MODELS.length
          ? `<div class="vlt-static-grid">${STATIC_MODELS.map(staticModelCard).join('')}</div>`
          : `<div class="vlt-static-empty"><span class="vlt-static-empty__icon" aria-hidden="true">◇</span><h3>No un-rigged models yet</h3><p>Static, game-ready models with no skeleton (props, buildings, vehicles and characters to rig yourself) will appear here as they're added.</p></div>`}
      </div>
    </section>` : ''}

    <!-- 🖍 Colouring Pages section matching Shop Agent's Colouring Pages tab (always present on /shop). -->
    <section class="container vlt-section" id="vlt-colouring">
      <div class="vlt-section__head">
        <div>
          <p class="vlt-eyebrow">Master Coloured Copy + PNG · JPG · SVG · WebP</p>
          <h2>🖍 Colouring Pages</h2>
        </div>
        <p>Every colouring page includes the full-colour Master Copy plus crisp black-and-white printable PNG, JPG, SVG &amp; WebP files — 100% free to download.</p>
      </div>
      ${COLOURING_PAGES.length ? `
      <div class="vlt-cfish" data-cfish aria-label="Master Coloured Copies Fisheye Scroller">
        <div class="vlt-cfish__head">
          <span class="vlt-cfish__tag">🎨 Master Coloured Copies · Fisheye Scroller</span>
          <span class="vlt-cfish__counter" data-cfish-count>01 / ${String(COLOURING_PAGES.length).padStart(2, '0')}</span>
        </div>
        <div class="vlt-cfish__stage">
          <button type="button" class="vlt-cfish__arrow is-prev" data-cfish-step="-1" aria-label="Previous master copy">‹</button>
          <div class="vlt-cfish__track" data-cfish-track></div>
          <button type="button" class="vlt-cfish__arrow is-next" data-cfish-step="1" aria-label="Next master copy">›</button>
        </div>
        <div class="vlt-cfish__bar">
          <div class="vlt-cfish__info">
            <b data-cfish-name></b>
            <span>Master Coloured Copy · Includes PNG, JPG, SVG &amp; WebP colouring page</span>
          </div>
          <div class="vlt-cfish__acts">
            <button type="button" class="vlt-btn vlt-btn--gold" data-cfish-view-master>🎨 View Master</button>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-cfish-view-page>🖍 Colouring Page</button>
            <a class="vlt-btn vlt-btn--ghost" href="/colouring-studio">✦ Open ColouringStudio →</a>
          </div>
        </div>
      </div>` : ''}
      ${COLOURING_PAGES.length
        ? `<div class="vlt-colour-grid">${COLOURING_PAGES.map(colouringPageCard).join('')}</div>`
        : `<div class="vlt-static-empty">
            <span class="vlt-static-empty__icon" aria-hidden="true">🖍</span>
            <h3>Colouring Pages Shop Ready</h3>
            <p>Printable black-and-white colouring pages published from the Shop Agent appear here live with instant download — or make your own right now in ColouringStudio.</p>
            <a class="vlt-btn vlt-btn--gold" href="/colouring-studio" style="margin-top:10px">Open ColouringStudio →</a>
          </div>`}
    </section>

    <section class="container vlt-ad" data-ad-slot="ad-vault-2"></section>


    <section class="container vlt-ad" data-ad-slot="ad-vault"></section>


    <section class="container vlt-section">
      <aside class="vlt-tripo" aria-label="Make your own 3D models with Tripo">
        <div class="vlt-tripo__flow" aria-hidden="true">
          <span class="vlt-tripo__step vlt-tripo__step--prompt"><span>"a 30° isometric watchtower"</span></span>
          <span class="vlt-tripo__arrow">→</span>
          <span class="vlt-tripo__step vlt-tripo__step--model"><span class="vlt-tripo__cube"><i></i><i></i><i></i><i></i><i></i><i></i></span><small>Tripo 3D model</small></span>
          <span class="vlt-tripo__arrow">→</span>
          <span class="vlt-tripo__step vlt-tripo__step--ready"><img src="${img('drone-hangar')}" alt="" loading="lazy" /><small>Game-ready</small></span>
        </div>
        <div class="vlt-tripo__copy">
          <p class="vlt-eyebrow">Make your own · Tripo</p>
          <h2>Turn a prompt or picture into a 3D model.</h2>
          <p>Generate a model with Tripo, then bring it back to Asset Bench to cut the polygons, compress the textures and render it at the angle your game uses.</p>
          <a class="vlt-tripo__guide" href="${TRIPO_GUIDE_PATH}">How to make Tripo models game-ready →</a>
        </div>
        <div class="vlt-tripo__action">
          <a class="vlt-btn vlt-btn--gold" ${TRIPO_LINK_ATTRS} data-tripo-banner>Try Tripo <span aria-hidden="true">↗</span></a>
          <small>Affiliate link</small>
        </div>
      </aside>
    </section>

    <dialog class="vlt-modal" data-modal aria-label="Asset preview">
      <div class="vlt-modal__stage" data-stage><img alt="" data-modal-img /></div>
      <div class="vlt-modal__side">
        <button type="button" class="vlt-modal__close" data-close aria-label="Close preview">×</button>
        <p class="vlt-eyebrow" data-modal-pack></p>
        <h2 data-modal-name></h2>
        <dl class="vlt-modal__facts">
          <div><dt>Camera angle</dt><dd data-modal-angle></dd></div>
          <div><dt>Type</dt><dd data-modal-type></dd></div>
          <div><dt>Preview</dt><dd data-modal-size>–</dd></div>
          <div><dt>Sprites</dt><dd data-modal-count>–</dd></div>
          <div><dt>Source</dt><dd data-modal-source>Made by Asset Bench</dd></div>
        </dl>
        <div class="vlt-modal__bg" role="group" aria-label="Preview background">
          <span>Background</span>
          <button type="button" class="vlt-chip is-active" data-bg="dark">Dark</button>
          <button type="button" class="vlt-chip" data-bg="light">Light</button>
          <button type="button" class="vlt-chip" data-bg="check">Checker</button>
        </div>
        <a class="vlt-btn vlt-btn--gold vlt-btn--block" href="/pricing" data-modal-get>${LOCK} Unlock full resolution</a>
        <div class="vlt-modal__nav"><button type="button" class="vlt-btn vlt-btn--ghost" data-step="-1">← Previous</button><button type="button" class="vlt-btn vlt-btn--ghost" data-step="1">Next →</button></div>
      </div>
    </dialog>

    <dialog class="vlt-mpop" data-model-modal aria-label="Model details and artwork"></dialog>
  `;
  container.appendChild(root);

  const q = (s) => root.querySelector(s);
  const qa = (s) => [...root.querySelectorAll(s)];
  let pack = 'all';
  let angle = 'all';
  let cat = 'all';
  let sub = 'all';
  let shown = [];
  let current = -1;

  function renderGrid() {
    if (!q('[data-grid]')) return; // the gallery was taken off the page (21 Nov)
    const test = ANGLES.find((a) => a.id === angle).test;
    shown = GRID_ASSETS.filter((a) => inPack(a, pack) && (cat === 'all' || a.cat === cat) && (sub === 'all' || a.sub === sub) && test(a.angle));
    const modelsInShown = (pack === 'characters' || cat === 'models') ? shown.filter(isModel) : [];
    const spotlightHtml = modelsInShown.map(modelSpotlightCard).join('');
    q('[data-grid]').innerHTML = shown.length
      ? `${spotlightHtml}${shown.map(assetCard).join('')}`
      : '<p class="vlt-empty">Nothing here yet with these filters. New packs are on the way.</p>';
    q('[data-gallery-count]').textContent = `${shown.length} of ${GRID_ASSETS.length} assets. Click any graphic to preview or any 3D character to open its interactive listing.`;
  }

  const setActive = (selector, el) => qa(selector).forEach((b) => { b.classList.toggle('is-active', b === el); b.setAttribute('aria-pressed', String(b === el)); });

  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.dataset.quick || t.dataset.quickAngle) {
      e.preventDefault();
      if (t.dataset.quickAngle) {
        angle = t.dataset.quickAngle;
        setActive('[data-filter-angle]', q(`[data-filter-angle="${angle}"]`));
        renderGrid();
      }
      q(`#${t.dataset.quick || 'vlt-characters'}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (t.dataset.filterCat) {
      const c = CATEGORIES.find((x) => x.id === t.dataset.filterCat);
      if (c?.section) { q(`#${c.section}`).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      cat = t.dataset.filterCat; sub = 'all'; setActive('[data-filter-cat]', t);
      if (cat !== 'all' && pack !== 'all' && !GRID_ASSETS.some((a) => a.cat === cat && inPack(a, pack))) {
        pack = 'all';
        setActive('[data-filter-pack]', q('[data-filter-pack="all"]'));
      }
      const subs = q('[data-subs]');
      subs.hidden = !c;
      subs.innerHTML = c ? `<button type="button" class="vlt-chip is-active" data-filter-sub="all" aria-pressed="true">All ${esc(c.name)}</button>${c.subs.map((x) => `<button type="button" class="vlt-chip" data-filter-sub="${x.id}" aria-pressed="false" title="${esc(x.blurb)}">${esc(x.name)} <small>${ASSETS.filter((a) => a.cat === c.id && a.sub === x.id).length}</small></button>`).join('')}` : '';
      renderGrid();
      return;
    }
    if (t.dataset.filterSub) { sub = t.dataset.filterSub; setActive('[data-filter-sub]', t); renderGrid(); return; }
    if (t.dataset.filterPack) {
      pack = t.dataset.filterPack;
      if (pack !== 'all' && (cat !== 'all' || sub !== 'all') && !GRID_ASSETS.some((a) => inPack(a, pack) && (cat === 'all' || a.cat === cat) && (sub === 'all' || a.sub === sub))) {
        cat = 'all';
        sub = 'all';
        setActive('[data-filter-cat]', q('[data-filter-cat="all"]'));
        q('[data-subs]').hidden = true;
      }
      setActive('[data-filter-pack]', t);
      renderGrid();
    }
    else if (t.dataset.filterAngle) { angle = t.dataset.filterAngle; setActive('[data-filter-angle]', t); renderGrid(); }
    else if (t.dataset.pack) {
      pack = t.dataset.pack;
      cat = 'all';
      sub = 'all';
      angle = 'all';
      setActive('[data-filter-cat]', q('[data-filter-cat="all"]'));
      q('[data-subs]').hidden = true;
      setActive('[data-filter-angle]', q('[data-filter-angle="all"]'));
      setActive('[data-filter-pack]', q(`[data-filter-pack="${chipFor(pack)}"]`));
      renderGrid();
      // No gallery now: the 3D libraries jump to their tab in 3D Characters; the 2D ones open the pricing page.
      if (pack === 'characters' || pack === 'models-3d') {
        q(`[data-tab="${pack === 'models-3d' ? 'static' : 'rigged'}"]`)?.click();
        q('#vlt-characters')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (!FREE_PACKS.some((f) => f.id === pack)) window.location.href = '/pricing';
    }
    else if (t.dataset.modelPopup) {
      e.preventDefault();
      openModelPopup(t.dataset.modelPopup);
    }
    else if (t.dataset.mpopClose !== undefined) modelModal.close();
    else if (t.dataset.mpopZoom) {
      const stage = modelModal.querySelector('[data-mpop-zoom-stage]');
      if (stage) {
        const isCol = t.dataset.mpopColour === '1';
        stage.hidden = false;
        stage.classList.toggle('is-colouring', isCol);
        stage.querySelector('img').src = t.dataset.mpopZoom;
        stage.querySelector('img').alt = t.dataset.mpopLabel || 'Artwork';
        stage.querySelector('[data-mpop-zoom-label]').textContent = t.dataset.mpopLabel || '';
      }
    }
    else if (t.dataset.mpopZoomClose !== undefined) {
      const stage = modelModal.querySelector('[data-mpop-zoom-stage]');
      if (stage) stage.hidden = true;
    }
    else if (t.dataset.colourPreview) {
      const isMaster = t.dataset.colourMaster === '1';
      const item = t.dataset.colourId ? COLOURING_PAGES.find((x) => x.id === t.dataset.colourId) : null;
      const sp = item?.specs ?? {};
      const big = q('[data-modal-img]');
      big.src = t.dataset.colourPreview;
      big.alt = t.dataset.colourName || 'Colouring page';
      big.onload = () => { q('[data-modal-size]').textContent = sp.resolution || `${big.naturalWidth} × ${big.naturalHeight} px`; };
      q('[data-modal-pack]').textContent = isMaster ? 'Master Coloured Copy' : `Colouring Pages${item?.genre ? ` · ${item.genre}` : ' · Line Studio'}`;
      q('[data-modal-name]').textContent = t.dataset.colourName || 'Colouring Page';
      q('[data-modal-angle]').textContent = sp.paperSize || (isMaster ? 'Full-Colour Reference' : 'A4 (210 × 297 mm) · Flat Print');
      q('[data-modal-type]').textContent = [sp.lineStyle || (isMaster ? 'Master Coloured Artwork' : 'Black & white printable colouring page'), sp.ageLevel].filter(Boolean).join(' · ');
      q('[data-modal-count]').textContent = sp.formats || (Array.isArray(item?.formats) && item.formats.length ? item.formats.join(', ') : 'Master Coloured, PNG, JPG, SVG, WebP');
      q('[data-modal-source]').textContent = sp.licenceTerms || item?.license || 'Free Personal & Classroom Use · Made by Asset Bench';
      q('[data-stage]').dataset.bg = isMaster ? 'dark' : 'light';
      setActive('[data-bg]', q(`[data-bg="${isMaster ? 'dark' : 'light'}"]`));
      const get = q('[data-modal-get]');
      if (item?.downloadZip) {
        get.href = item.downloadZip;
        get.setAttribute('download', `${item.id}-pack.zip`);
        get.textContent = '⬇ Download Free Pack (.ZIP)';
      } else {
        get.href = '/colouring-studio';
        get.removeAttribute('download');
        get.textContent = '✦ Open ColouringStudio →';
      }
      get.removeAttribute('target'); get.removeAttribute('rel');
      modal.style.setProperty('--tone', '#fbbf24');
      if (!modal.open) modal.showModal();
    }
    else if (t.dataset.open) open(shown.findIndex((a) => a.id === t.dataset.open));
    else if (t.dataset.step) open((current + Number(t.dataset.step) + shown.length) % shown.length);
    else if ('close' in t.dataset) modal.close();
    else if (t.dataset.bg) { q('[data-stage]').dataset.bg = t.dataset.bg; setActive('[data-bg]', t); }
  });

  // ---------- model details & artwork popup ----------
  const modelModal = q('[data-model-modal]');
  function openModelPopup(id) {
    const a = MODEL_LISTINGS.find((m) => m.id === id);
    if (!a || !modelModal) return;
    const rigged = isRigged(a);
    const isFreeModel = (a.price ?? 0) === 0;
    const priceLabel = isFreeModel ? 'Free' : `£${PACK_PRICE}`;
    const buy = buyLink(a);
    const modelUrl = a.model ?? `/vault/models/${a.id}.glb`;
    const tris = Number(a.specs?.triangles ?? a.specs?.Triangles) || 0;
    const bones = a.specs?.bones ?? (rigged ? 24 : 0);
    const clips = a.clips ?? [];

    // Collect attached character art + any matching standalone colouring page
    const artItems = [...(a.art ?? [])];
    for (const cp of standaloneColouring) {
      if (cp.id.startsWith(`${a.id}-`) && !artItems.some((x) => x.src === img(cp.id, false))) {
        artItems.push({ src: img(cp.id, false), label: 'Colouring Page' });
      }
    }
    if (!artItems.length) {
      artItems.push({ src: img(a.id, false), label: 'Studio Render' });
    }
    const colouringItems = artItems.filter((x) => /colou?ring/i.test(x.label || ''));
    const artworkItems = artItems.filter((x) => !/colou?ring/i.test(x.label || ''));

    const cardHtml = (item, isCol = false) => `
      <button type="button" class="vlt-mpop__artcard${isCol ? ' is-colouring' : ''}" data-mpop-zoom="${esc(item.src)}" data-mpop-label="${esc(item.label || (isCol ? 'Colouring Page' : 'Artwork'))}" data-mpop-colour="${isCol ? '1' : '0'}">
        <span class="vlt-mpop__artframe"><img src="${esc(item.src)}" alt="${esc(item.label || a.name)}" loading="lazy" /></span>
        <span class="vlt-mpop__artcap">${isCol ? '🖍 ' : ''}${esc(item.label || (isCol ? 'Colouring Page' : 'Artwork'))}</span>
      </button>`;

    modelModal.innerHTML = `
      <div class="vlt-mpop__head">
        <div>
          <p class="vlt-eyebrow">${rigged ? 'Rigged 3D Character' : 'Static 3D Model'}${a.credit ? ` · Credit: ${esc(a.credit)}` : ''}</p>
          <h2>${esc(a.name)}</h2>
        </div>
        <div class="vlt-mpop__headright">
          <span class="vlt-mpop__price">${priceLabel}</span>
          <button type="button" class="vlt-modal__close" data-mpop-close aria-label="Close popup">×</button>
        </div>
      </div>

      <div class="vlt-mpop__body">
        <section class="vlt-mpop__info">
          ${a.tagline || a.hook || a.description ? `<p class="vlt-mpop__desc">${esc(a.tagline || a.hook || a.description)}</p>` : ''}
          <dl class="vlt-mpop__facts">
            <div><dt>Formats</dt><dd>${esc(a.specs?.formats ?? a.specs?.Format ?? (rigged ? 'GLB, FBX, PNG' : 'GLB'))}</dd></div>
            ${tris ? `<div><dt>Triangles</dt><dd>${tris.toLocaleString('en-GB')}</dd></div>` : ''}
            <div><dt>Rig</dt><dd>${rigged ? `${bones}-bone humanoid` : 'Static · No rig'}</dd></div>
            ${clips.length ? `<div><dt>Animations</dt><dd>${clips.length} clips (${esc(clips.slice(0, 6).join(', '))}${clips.length > 6 ? '…' : ''})</dd></div>` : ''}
            <div><dt>Textures</dt><dd>${esc(a.specs?.textures ?? '1024 px PBR')}</dd></div>
            <div><dt>Engines</dt><dd>Unity, Unreal 5, Godot 4, Blender, Visual Studio</dd></div>
            <div><dt>Licence</dt><dd>${esc(a.license ?? a.specs?.licenceTerms ?? a.specs?.License ?? 'Commercial · Royalty-Free')}</dd></div>
          </dl>
          <div class="vlt-mpop__actions">
            ${isFreeModel
              ? `<a class="vlt-btn vlt-btn--gold" href="${esc(modelUrl)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
              : buy
                ? `<a class="vlt-btn vlt-btn--gold" href="${esc(buy)}" rel="noopener">${priceLabel} · Buy Full Pack</a>`
                : `<button type="button" class="vlt-btn vlt-btn--gold" disabled>${priceLabel} · Pack coming soon</button>`}
            <button type="button" class="vlt-btn vlt-btn--ghost" data-mpop-close>Close</button>
          </div>
        </section>

        ${artworkItems.length ? `
        <section class="vlt-mpop__sec">
          <h3>Artwork <span>(${artworkItems.length})</span></h3>
          <div class="vlt-mpop__grid">${artworkItems.map((x) => cardHtml(x, false)).join('')}</div>
        </section>` : ''}

        ${colouringItems.length ? `
        <section class="vlt-mpop__sec">
          <h3>🖍 Colouring Page${colouringItems.length === 1 ? '' : 's'} <span>(${colouringItems.length})</span></h3>
          <div class="vlt-mpop__grid">${colouringItems.map((x) => cardHtml(x, true)).join('')}</div>
        </section>` : ''}
      </div>

      <div class="vlt-mpop__zoom" data-mpop-zoom-stage hidden>
        <div class="vlt-mpop__zoombar">
          <span data-mpop-zoom-label></span>
          <button type="button" class="vlt-btn vlt-btn--ghost" data-mpop-zoom-close>← Back</button>
        </div>
        <div class="vlt-mpop__zoomimg"><img alt="" /></div>
      </div>`;

    if (!modelModal.open) modelModal.showModal();
  }
  modelModal.addEventListener('click', (e) => { if (e.target === modelModal) modelModal.close(); });

  // ---------- preview ----------
  const modal = q('[data-modal]');
  function open(i) {
    if (i < 0 || !shown[i]) return;
    current = i;
    const a = shown[i];
    const p = packOf(a.pack);
    const big = q('[data-modal-img]');
    big.src = img(a.id, false);
    big.alt = a.name;
    big.onload = () => { q('[data-modal-size]').textContent = `${big.naturalWidth} × ${big.naturalHeight} px`; };
    q('[data-modal-pack]').textContent = p.name;
    q('[data-modal-name]').textContent = a.name;
    q('[data-modal-angle]').textContent = angleLabel(a.angle);
    q('[data-modal-type]').textContent = typeLabel(a);
    q('[data-modal-count]').textContent = a.count ? `${a.count} on this sheet` : 'One picture';
    const src = p.source;
    q('[data-modal-source]').innerHTML = src ? `<a href="${src.url}" target="_blank" rel="noopener">${esc(src.by)}</a> · ${esc(src.licence)}` : 'Made by Asset Bench';
    const get = q('[data-modal-get]');
    get.href = src ? src.url : '/pricing';
    get.innerHTML = src ? `Get it free from ${esc(src.by)} <span aria-hidden="true">↗</span>` : `${LOCK} Unlock full resolution`;
    if (src) { get.target = '_blank'; get.rel = 'noopener'; } else { get.removeAttribute('target'); get.removeAttribute('rel'); }
    modal.style.setProperty('--tone', p.tone);
    if (!modal.open) modal.showModal();
  }
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') open((current + 1) % shown.length);
    if (e.key === 'ArrowLeft') open((current - 1 + shown.length) % shown.length);
  });

  // "Pick your camera" hero: switch the still, the chip, the three picks and the browse label together.
  const camHero = q('[data-cam-hero]');
  // warm the other stills so a switch is instant
  HERO_CAMERAS.slice(1).forEach((c) => { const i = new Image(); i.src = `/vault/hero/${c.still}.webp?v=4`; });
  camHero?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cam]');
    if (!btn) return;
    const cam = HERO_CAMERAS.find((c) => c.id === btn.dataset.cam);
    if (!cam) return;
    camHero.querySelectorAll('[data-cam]').forEach((b) => { const on = b === btn; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    const still = camHero.querySelector('[data-cam-still]');
    still.src = `/vault/hero/${cam.still}.webp?v=4`;
    still.alt = `BenchBot, the Asset Bench robot, seen through a ${cam.label.toLowerCase()} game camera`;
    camHero.querySelector('[data-cam-chip]').textContent = cam.label;
    camHero.querySelector('[data-cam-picks]').innerHTML = cam.picks.map((id) => heroPickCard(id, cam)).join('');
    camHero.querySelector('[data-cam-browse]').textContent = `Browse ${cam.label.toLowerCase()} assets`;
  });
  const stopInstall = () => {}; // the 3D viewer + install button left the page (3 Dec 2026)
  // Banner network slots (Showrunner books them via /api/banner; listed at /api/banner/slots). Empty slots stay hidden.
  qa('[data-ad-slot]').forEach((slot) => slot.append(AdvertCard(slot.dataset.adSlot)));

  // Fold-down boxes (21 Nov, user: "make the gallery 1/3 of its height ... use drop down engineering"): the box is cut
  // to `data-fold-share` of its section's full height, with a fade and "Show all" sliding it open. It measures again
  // when its content changes (the gallery's filters), and steps aside when there is little left to hide.
  for (const fold of qa('[data-fold]')) {
    const share = Number(fold.dataset.foldShare) || 0.5;
    const section = fold.closest('section');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vlt-fold__btn';
    btn.setAttribute('aria-expanded', 'false');
    fold.after(btn);
    let open = false;
    let lastCap = 0;
    let timer = 0;
    const label = () => {
      const n = fold.querySelectorAll('[data-grid] > *').length;
      btn.innerHTML = open ? 'Show less <i>▴</i>' : `Show all${n ? ` ${n}` : ''} <i>▾</i>`;
    };
    const measure = () => {
      const full = fold.scrollHeight;
      const rest = section.scrollHeight - fold.offsetHeight; // the heading and filters around the box
      let cap = Math.max(320, Math.round((rest + full) * share - rest - 56));
      if (lastCap && Math.abs(cap - lastCap) < 80) cap = lastCap; // pictures loading in don't nudge it
      lastCap = cap;
      const folds = full > cap + 120;
      fold.classList.toggle('is-folded', folds && !open);
      btn.hidden = !folds;
      fold.style.maxHeight = !folds ? 'none' : open ? 'none' : `${cap}px`;
      label();
    };
    btn.addEventListener('click', () => {
      // Slide: from the current height to the new one (max-height can't animate to 'none', so the open height is set
      // for the slide, then let go so the opened gallery can still grow).
      const from = fold.offsetHeight;
      open = !open;
      btn.setAttribute('aria-expanded', String(open));
      fold.classList.add('is-sliding');
      fold.style.maxHeight = `${from}px`;
      void fold.offsetHeight;
      fold.style.maxHeight = open ? `${fold.scrollHeight}px` : `${lastCap}px`;
      fold.classList.toggle('is-folded', !open);
      label();
      setTimeout(() => { fold.classList.remove('is-sliding'); measure(); }, 600);
      if (!open) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(measure, 250); }).observe(fold.firstElementChild ?? fold);
    measure();
  }

  // 3D Characters tabs (21 Nov): the glider slides under the chosen tab, the panel fades up; arrow keys move between them.
  const tabs = q('[data-tabs]');
  if (tabs) {
    const buttons = [...tabs.querySelectorAll('[role="tab"]')];
    const glide = () => {
      const on = buttons.find((b) => b.classList.contains('is-on'));
      if (on) { tabs.style.setProperty('--gx', `${on.offsetLeft}px`); tabs.style.setProperty('--gw', `${on.offsetWidth}px`); }
    };
    const choose = (btn, focus = false) => {
      for (const b of buttons) {
        const on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        const panel = q(`#${b.getAttribute('aria-controls')}`);
        if (!panel) continue;
        panel.hidden = !on;
        panel.classList.toggle('is-on', false);
        if (on) requestAnimationFrame(() => panel.classList.add('is-on'));
      }
      if (focus) btn.focus();
      glide();
      window.dispatchEvent(new Event('resize')); // the 3D viewers in a panel that was hidden size themselves again
    };
    buttons.forEach((b) => b.addEventListener('click', () => choose(b)));
    tabs.addEventListener('keydown', (e) => {
      const i = buttons.indexOf(document.activeElement);
      if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      choose(buttons[next], true);
    });
    glide();
    requestAnimationFrame(() => { glide(); tabs.classList.add('is-ready'); });
    window.addEventListener('resize', glide);
  }
  q('[data-tripo-banner]').addEventListener('click', () => trackApiEvent('tripo_banner_click'));

  // Quick menu: highlight the section in view.
  const quickLinks = qa('[data-quick]');
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) quickLinks.forEach((l) => l.classList.toggle('is-current', l.dataset.quick === en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['vlt-characters', 'vlt-colouring', 'vlt-tools', 'vlt-merch'].forEach((id) => { const el = q(`#${id}`); if (el) spy.observe(el); });
  if (location.hash) {
    const target = q(location.hash);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  renderGrid();

  // Mount interactive 3D turntable gallery inside each model card.
  const viewerCleanups = [];
  qa('[data-model-gallery]').forEach((wrap) => {
    const stage = wrap.querySelector('[data-model-stage]');
    const spinBtn = wrap.querySelector('[data-spin-btn]');
    const wireBtn = wrap.querySelector('[data-wire-btn]');
    const gridBtn = wrap.querySelector('[data-grid-btn]');
    const status = wrap.querySelector('[data-viewer-status]');
    const clipBtns = [...wrap.querySelectorAll('[data-clip]')];
    let api = null;

    const updateStatus = () => {
      if (!status || !api) return;
      status.innerHTML = `Drag to orbit · Playing <span>${esc(api.activeClip || 'Idle')}</span>${api.wireframe ? ' · <strong>Wireframe</strong>' : ''}${api.grid ? ' · <strong>Engine Grid</strong>' : ''}`;
    };

    const stop = mountViewer(stage, wrap.dataset.posterUrl || '', wrap.dataset.modelUrl, (readyApi) => {
      api = readyApi;
      updateStatus();
    });
    viewerCleanups.push(stop);

    spinBtn?.addEventListener('click', () => {
      if (!api) return;
      api.setSpinning(!api.spinning);
      spinBtn.setAttribute('aria-pressed', String(api.spinning));
      spinBtn.classList.toggle('is-paused', !api.spinning);
      spinBtn.textContent = api.spinning ? 'Spin' : 'Paused';
    });
    wireBtn?.addEventListener('click', () => {
      if (!api) return;
      api.setWireframe(!api.wireframe);
      wireBtn.setAttribute('aria-pressed', String(api.wireframe));
      wireBtn.classList.toggle('is-active', api.wireframe);
      updateStatus();
    });
    gridBtn?.addEventListener('click', () => {
      if (!api) return;
      api.setGrid(!api.grid);
      gridBtn.setAttribute('aria-pressed', String(api.grid));
      gridBtn.classList.toggle('is-active', api.grid);
      updateStatus();
    });
    clipBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!api) return;
        api.play(btn.dataset.clip);
        clipBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        updateStatus();
      });
    });
  });

  // ---------- Master Coloured Copy Fisheye Scroller (#vlt-colouring header) ----------
  let cfishTimer = 0;
  const cfishWrap = q('[data-cfish]');
  if (cfishWrap && COLOURING_PAGES.length) {
    const track = cfishWrap.querySelector('[data-cfish-track]');
    const countEl = cfishWrap.querySelector('[data-cfish-count]');
    const nameEl = cfishWrap.querySelector('[data-cfish-name]');
    const btnMaster = cfishWrap.querySelector('[data-cfish-view-master]');
    const btnPage = cfishWrap.querySelector('[data-cfish-view-page]');
    const n = COLOURING_PAGES.length;
    let cIdx = 0;
    let cPaused = false;
    const masterOf = (item) => item.master || item._masterSrc || item._artSrc || img(item.id, false);
    const pageOf = (item) => item._artSrc || img(item.id, false);

    const drawCfish = () => {
      const cur = COLOURING_PAGES[cIdx];
      countEl.textContent = `${String(cIdx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
      nameEl.textContent = cur.name;
      btnMaster.dataset.colourPreview = masterOf(cur);
      btnMaster.dataset.colourName = `${cur.name} — Master Coloured Copy`;
      btnMaster.dataset.colourId = cur.id;
      btnMaster.dataset.colourMaster = '1';
      btnPage.dataset.colourPreview = pageOf(cur);
      btnPage.dataset.colourName = cur.name;
      btnPage.dataset.colourId = cur.id;
      btnPage.dataset.colourMaster = '0';

      const offsets = n === 1 ? [0] : n === 2 ? [-1, 0, 1] : [-2, -1, 0, 1, 2];
      track.innerHTML = offsets.map((o) => {
        const i = ((cIdx + o) % n + n) % n;
        const item = COLOURING_PAGES[i];
        const a = Math.abs(o);
        const scale = (1 - a * 0.24).toFixed(2);
        const op = (1 - a * 0.34).toFixed(2);
        const tx = o * 78;
        const blur = (a * 0.5).toFixed(1);
        const z = 10 - a;
        return `<button type="button" class="vlt-cfish__item${o === 0 ? ' is-on' : ''}" data-cfish-go="${i}" style="transform:translateX(${tx}%) scale(${scale});opacity:${op};z-index:${z};filter:blur(${blur}px)" aria-label="${esc(item.name)}" ${o === 0 ? 'aria-current="true"' : ''}>
          <img src="${esc(masterOf(item))}" alt="${esc(item.name)}" loading="lazy" />
          ${o === 0 ? '<span class="vlt-cfish__dome" aria-hidden="true"></span>' : ''}
        </button>`;
      }).join('');
    };

    const stepCfish = (delta) => { cIdx = ((cIdx + delta) % n + n) % n; drawCfish(); };
    cfishWrap.addEventListener('click', (e) => {
      const stepBtn = e.target.closest('[data-cfish-step]');
      if (stepBtn) { stepCfish(Number(stepBtn.dataset.cfishStep) || 1); return; }
      const goBtn = e.target.closest('[data-cfish-go]');
      if (goBtn) {
        const target = Number(goBtn.dataset.cfishGo);
        if (target === cIdx) {
          btnMaster.click();
        } else {
          cIdx = target;
          drawCfish();
        }
      }
    });
    cfishWrap.addEventListener('pointerenter', () => { cPaused = true; });
    cfishWrap.addEventListener('pointerleave', () => { cPaused = false; });
    cfishWrap.addEventListener('focusin', () => { cPaused = true; });
    cfishWrap.addEventListener('focusout', () => { cPaused = false; });
    drawCfish();
    if (n > 1 && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      cfishTimer = setInterval(() => { if (!cPaused && !document.hidden) stepCfish(1); }, 4000);
    }
  }

  // the Studio order card, last tiles of the Studio grid (the Robot Lair / 3D workshop band is gone, 4 Dec 2026)
  viewerCleanups.push(mountShopGadget(q('[data-paycard]')));
  viewerCleanups.push(mountRobotLair(q('[data-lair-slot]'), { onOrder: () => document.getElementById('vlt-studio')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }));
  // Studio cards: "Order" opens the product in the Studio Order Card
  root.querySelectorAll('[data-studio-order]').forEach((b) => b.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('ab:studio-order', { detail: { productId: b.dataset.studioOrder } }));
  }));

  return () => {
    stopInstall();
    clearInterval(cfishTimer);
    spy.disconnect();
    viewerCleanups.forEach((fn) => fn());
  };
}
