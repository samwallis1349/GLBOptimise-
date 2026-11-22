import { ANGLES, ASSETS, CATEGORIES, PACKS, angleLabel, typeLabel, isModel } from './vaultCatalog.js';
import { mountFileViewer } from './fileViewer.js'; // 21 Nov: was the free iso tools (isoTools.js)
import { mountViewer } from './modelViewer.js';
import { TRIPO_GUIDE_PATH, TRIPO_LINK_ATTRS } from '../../shared/config/tripo.js';
import { trackApiEvent } from '../../shared/components/ApiLaunchModal.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
import { buyLink, PACK_PRICE } from './liveListings.js'; // 💷 £3 packs (21 Nov)
import './vault.css';

/**
 * Vault — the premium gallery: Asset Bench's own game asset libraries plus
 * merch. No user uploads (copyright), so everything shown is ours.
 * Browse by pack and camera angle, open any graphic for a large preview,
 * and use the free isometric tools (grid maker, map mock-up, prompt builder; isoTools.js).
 */

const img = (id, small = true) => `/vault/${id}${small ? '-sm' : ''}.webp`;
const packOf = (id) => PACKS.find((p) => p.id === id);
// Libraries with nothing published yet stay hidden; covers fall back to the library's first graphics.
const LIVE_PACKS = PACKS.filter((p) => ASSETS.some((a) => a.pack === p.id));
const GRID_ASSETS = ASSETS; // includes 3D character models (which link to /vault/models/<id>)
const MODEL_LISTINGS = ASSETS.filter(isModel);
// 21 Nov (user: "add a tab to the 3d character section ... 'un-rigged models'"): rigged characters (sub 'rigged' or any
// clips) on the first tab; every other model - game-ready props, kitbash parts, static characters - on the second.
const isRigged = (a) => a.sub === 'rigged' || (a.clips?.length ?? 0) > 0;
const RIGGED = MODEL_LISTINGS.filter(isRigged);
const STATIC_MODELS = MODEL_LISTINGS.filter((a) => !isRigged(a));
// Free libraries are other people's CC0 art (Kenney), credited; the premium ones are ours.
const OWN_PACKS = LIVE_PACKS.filter((p) => !p.source);
const FREE_PACKS = LIVE_PACKS.filter((p) => p.source);
// Kenney's four free libraries are one library to the visitor (21 Nov): one card that opens to show the four, and one
// "Kenney" filter in the gallery. inPack() matches a filter value against an asset's library.
const KENNEY_FILTER = 'kenney';
const inPack = (a, pack) => pack === 'all' || a.pack === pack || (pack === KENNEY_FILTER && FREE_PACKS.some((f) => f.id === a.pack));
const chipFor = (pack) => (FREE_PACKS.some((f) => f.id === pack) ? KENNEY_FILTER : pack);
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
      ? `${models.length} rigged 3D character${models.length === 1 ? '' : 's'} · ${models[0].clips?.length ?? 10} animations · GLB & FBX · ${(models[0].price ?? 0) === 0 ? 'Free Download' : `£${models[0].price.toFixed(2)}`}`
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
function kenneyCard() {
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
    const clips = a.clips?.length ?? 10;
    const tris = (a.specs?.triangles ?? 30898).toLocaleString('en-GB');
    return `
      <a class="vlt-card vlt-card--model" style="--tone:${p.tone}" href="#vlt-characters" aria-label="Jump to ${esc(a.name)} 3D model card & gallery">
        <span class="vlt-card__stage"><img src="${img(a.id)}" alt="${esc(a.name)}" loading="lazy" /></span>
        <span class="vlt-card__angle">3D · ${clips} clips</span>
        <span class="vlt-card__price">${priceLabel}</span>
        <span class="vlt-card__info">
          <span class="vlt-card__name">${esc(a.name)}</span>
          <span class="vlt-card__meta">${esc(a.tagline ?? `${p.name} · ${typeLabel(a)}`)}</span>
          <span class="vlt-card__pills">
            <span>GLB &amp; FBX</span>
            <span>${tris} tris</span>
            <span>${a.specs?.bones ?? 24} bones</span>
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

/** An un-rigged model on the second tab: its picture, name, size and a link to its 3D sheet. */
function staticModelCard(a) {
  const tris = Number(a.specs?.triangles) || 0;
  const buy = buyLink(a);
  return `
    <article class="vlt-static">
      <a class="vlt-static__pic" href="/vault/models/${esc(a.id)}"><img src="${img(a.id, true)}" alt="${esc(a.name)}" loading="lazy" /></a>
      <div class="vlt-static__body">
        <h3><a href="/vault/models/${esc(a.id)}">${esc(a.name)}</a></h3>
        <p>${esc(a.tagline ?? 'Static game-ready model')}</p>
        <span class="vlt-static__meta">${tris ? `${tris.toLocaleString('en-GB')} tris · ` : ''}GLB · no rig</span>
        <a class="vlt-btn vlt-btn--gold" href="${(a.price ?? 0) === 0 ? esc(a.model) : buy ? esc(buy) : `/vault/models/${esc(a.id)}`}" ${(a.price ?? 0) === 0 ? `download="${esc(a.id)}.glb"` : ''}>${(a.price ?? 0) === 0 ? '⬇ Free GLB' : buy ? `£${PACK_PRICE} · Buy` : 'View model'}</a>
      </div>
    </article>`;
}

function modelSpotlightCard(a) {
  const isFreeModel = (a.price ?? 0) === 0;
  const priceLabel = isFreeModel ? 'Free Download' : `£${PACK_PRICE}`;
  const buy = buyLink(a);
  const clips = a.clips ?? ['Idle', 'Walk', 'Run', 'Attack', 'Jump', 'Death', 'HitReaction', 'SpecialAbility', 'Victory', 'Talking'];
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
        <div class="vlt-char-spot__clips" role="group" aria-label="Animation clips">
          ${clips.map((c, idx) => `<button type="button" class="vlt-chip${idx === 0 ? ' is-active' : ''}" data-clip="${esc(c)}">${esc(c)}</button>`).join('')}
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
          <div><dt>Animations</dt><dd>${clips.length} clips (Movement, Combat, Expressive)</dd></div>
          <div><dt>Textures</dt><dd>1024 px PBR (Albedo, Normal, Metallic, Roughness)</dd></div>
          <div><dt>Engines</dt><dd>Unity, Unreal 5, Godot 4, Blender</dd></div>
        </dl>
        <div class="vlt-char-spot__actions">
          ${isFreeModel
            ? `<a class="vlt-btn vlt-btn--gold" href="${esc(modelUrl)}" download="${esc(a.id)}.glb">⬇ Download Free GLB</a>`
            : buy
              ? `<a class="vlt-btn vlt-btn--gold" href="${esc(buy)}" rel="noopener">${priceLabel} · Buy the full pack</a>`
              : `<button type="button" class="vlt-btn vlt-btn--gold" disabled>${priceLabel} · Full pack coming soon</button>`}
          <a class="vlt-btn vlt-btn--ghost" href="/palm-bake">Equip Weapons in Weapon Bake →</a>
        </div>
      </div>
    </article>`;
}

/** 👕 Merch Studio with a Vault picture already on the tee (src/tools/merch-studio passes ?art / ?name to the app). */
export const studioLink = (art, name) => `/merch-studio?${new URLSearchParams({ art, name: String(name ?? '').slice(0, 40) })}`;


export function render(container) {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'vlt';
  root.innerHTML = `
    <section class="vlt-hero">
      <div class="container vlt-hero__inner">
        <div class="vlt-hero__copy">
          <p class="vlt-eyebrow">${LOCK} The Vault · Premium</p>
          <h1>Game asset libraries, <span>drawn at the angle your game uses.</span></h1>
          <p class="vlt-hero__lead">Hand-picked packs of buildings, props, VFX, icons and tiles, sorted by camera angle, with most in the 25–30° isometric range. The premium libraries are made by Asset Bench, with no user uploads, so we hold the rights to every graphic in them. Free starter libraries of CC0 art from Kenney sit alongside, credited.</p>
          <div class="vlt-hero__stats">
            <span><strong>${OWN_PACKS.length + (FREE_PACKS.length ? 1 : 0)}</strong> libraries</span>
            <span><strong>${sprites(ASSETS.filter(isFree)).toLocaleString('en-GB')}</strong> free sprites</span>
            <span><strong>${ASSETS.length}</strong> graphics</span>
            <span><strong>${ASSETS.filter((a) => a.angle >= 25 && a.angle <= 30).length}</strong> at 25–30°</span>
          </div>
          <div class="vlt-hero__cta"><a class="vlt-btn vlt-btn--gold" href="/pricing">Unlock with All Access</a><a class="vlt-btn vlt-btn--ghost" href="#vlt-characters">Browse 3D characters</a></div>
        </div>
        <div class="vlt-hero__show" aria-hidden="true">
          <img class="vlt-hero__float vlt-hero__float--main" src="${img('drone-hangar', false)}" alt="" />
          <img class="vlt-hero__float vlt-hero__float--a" src="${img('plant-stall')}" alt="" />
          <img class="vlt-hero__float vlt-hero__float--b" src="${img('garden-coin')}" alt="" />
        </div>
      </div>
    </section>

    <nav class="vlt-quick" aria-label="Vault quick menu">
      <div class="container vlt-quick__inner">
        <span class="vlt-quick__brand">${LOCK} Vault</span>
        <div class="vlt-quick__links">
          <a href="#vlt-characters" data-quick="vlt-characters">3D Characters</a>
          <a href="#vlt-libraries" data-quick="vlt-libraries">Libraries</a>
          <a href="#vlt-tools" data-quick="vlt-tools">✦ 3D viewer</a>
          <a href="#vlt-merch" data-quick="vlt-merch">Merch Studio</a>
        </div>
        <a class="vlt-btn vlt-btn--gold vlt-quick__cta" href="/pricing">Unlock</a>
      </div>
    </nav>

    <!-- 20 Nov (user: "on the vault page put the characters 1st"): characters before the libraries. -->
    ${MODEL_LISTINGS.length ? `
    <section class="container vlt-section" id="vlt-characters">
      <div class="vlt-section__head">
        <div>
          <p class="vlt-eyebrow">3D Characters · Game-Ready Packs</p>
          <h2>3D Characters</h2>
        </div>
        <p>Rigged, animated humanoid characters with Idle, Walk, Run, Attack and Death clips (some with more), 1024 px PBR textures, import guides and live 3D inspection.</p>
      </div>
      <div class="vlt-tabs" role="tablist" aria-label="3D characters" data-tabs>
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

    <section class="container vlt-section" id="vlt-libraries">
      <div class="vlt-section__head"><h2>Libraries</h2><p>Each library is one game's worth of art in a matching style.</p></div>
      <div class="vlt-packs">${OWN_PACKS.map(packCard).join('')}</div>
      ${FREE_PACKS.length ? kenneyCard() : ''}
    </section>

    <section class="container vlt-ad" data-ad-slot="ad-vault-2"></section>

    <section class="container vlt-section" id="vlt-tools">
      <div class="vlt-section__head vlt-tools__head">
        <p class="vlt-eyebrow vlt-eyebrow--free">✦ Free 3D viewer</p>
        <h2>Look inside any 3D model, free.</h2>
        <p>Drop a GLB, glTF, FBX, OBJ or STL and turn it round in 3D: wireframe, animations, triangles and size. It runs in your browser - nothing is uploaded.</p>
      </div>
      <div data-tools-slot></div>
    </section>

    <section class="container vlt-ad" data-ad-slot="ad-vault"></section>

    <section class="container vlt-section" id="vlt-merch">
      <div class="vlt-section__head"><h2>Merch Studio</h2><p>Put Vault art - or your own - on a tee, hoodie, cap, tote, mug or phone case, spin it in 3D and save a PNG. <a class="vlt-btn vlt-btn--ghost vlt-merch__open" href="/merch-studio">Open full page →</a></p></div>
      <iframe class="vlt-merch-studio" src="/tools/mockup-studio/index.html?embed=1" title="Asset Bench Merch Studio" loading="lazy" allow="fullscreen"></iframe>
    </section>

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
    else if (t.dataset.open) open(shown.findIndex((a) => a.id === t.dataset.open));
    else if (t.dataset.step) open((current + Number(t.dataset.step) + shown.length) % shown.length);
    else if ('close' in t.dataset) modal.close();
    else if (t.dataset.bg) { q('[data-stage]').dataset.bg = t.dataset.bg; setActive('[data-bg]', t); }
  });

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

  mountFileViewer(q('[data-tools-slot]'));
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
  ['vlt-characters', 'vlt-libraries', 'vlt-tools', 'vlt-merch'].forEach((id) => { const el = q(`#${id}`); if (el) spy.observe(el); });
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

  return () => {
    spy.disconnect();
    viewerCleanups.forEach((fn) => fn());
  };
}
