import { ANGLES, ASSETS, CATEGORIES, MERCH, PACKS, angleLabel, typeLabel } from './vaultCatalog.js';
import { mountIsoTools } from './isoTools.js';
import { TRIPO_GUIDE_PATH, TRIPO_LINK_ATTRS } from '../../shared/config/tripo.js';
import { trackApiEvent } from '../../shared/components/ApiLaunchModal.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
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
// Free libraries are other people's CC0 art (Kenney), credited; the premium ones are ours.
const OWN_PACKS = LIVE_PACKS.filter((p) => !p.source);
const FREE_PACKS = LIVE_PACKS.filter((p) => p.source);
const isFree = (a) => Boolean(packOf(a.pack)?.source);
const sprites = (list) => list.reduce((n, a) => n + (a.count ?? 0), 0);
const coverOf = (p) => { const ok = p.cover.filter((id) => ASSETS.some((a) => a.id === id)); return (ok.length ? ok : ASSETS.filter((a) => a.pack === p.id).map((a) => a.id)).slice(0, 3); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/></svg>';
const TEE = (colour) => `<svg class="vlt-tee" viewBox="0 0 200 200" aria-hidden="true"><path d="M62 18 30 34 8 74l30 14 10-16v112h104V72l10 16 30-14-22-40-32-16c-4 14-18 22-38 22S66 32 62 18Z" fill="${colour}" stroke="rgba(255,255,255,.12)" stroke-width="1.5"/></svg>`;

function packCard(p) {
  const count = ASSETS.filter((a) => a.pack === p.id).length;
  const angles = [...new Set(ASSETS.filter((a) => a.pack === p.id).map((a) => a.angle))].sort((a, b) => a - b);
  const n = sprites(ASSETS.filter((a) => a.pack === p.id));
  return `
    <button type="button" class="vlt-pack" style="--tone:${p.tone}" data-pack="${p.id}">
      <span class="vlt-pack__art vlt-pack__art--${coverOf(p).length}">${coverOf(p).map((c) => `<img src="${img(c)}" alt="" loading="lazy" />`).join('')}</span>
      <span class="vlt-pack__body">
        <span class="vlt-pack__name">${esc(p.name)}</span>
        <span class="vlt-pack__blurb">${esc(p.blurb)}</span>
        <span class="vlt-pack__meta">${p.source ? `${count} sheets · ${n.toLocaleString('en-GB')} sprites · by ${esc(p.source.by)}` : `${count} graphic${count === 1 ? '' : 's'}`} · ${angles.map(angleLabel).join(' · ')}</span>
      </span>
      ${p.source ? `<span class="vlt-premium vlt-premium--free">Free · CC0</span>` : `<span class="vlt-premium">${LOCK} Premium</span>`}
    </button>`;
}

function assetCard(a) {
  const p = packOf(a.pack);
  return `
    <button type="button" class="vlt-card" style="--tone:${p.tone}" data-open="${a.id}" aria-label="Preview ${esc(a.name)}">
      <span class="vlt-card__stage"><img src="${img(a.id)}" alt="${esc(a.name)}" loading="lazy" /></span>
      <span class="vlt-card__angle">${angleLabel(a.angle)}</span>
      ${p.source ? '<span class="vlt-card__free" title="Free, CC0">Free</span>' : `<span class="vlt-card__lock" title="Premium">${LOCK}</span>`}
      <span class="vlt-card__info"><span class="vlt-card__name">${esc(a.name)}</span><span class="vlt-card__meta">${esc(p.name)} · ${esc(typeLabel(a))}${a.count ? ` · ${a.count} sprites` : ''}${p.source ? ` · by ${esc(p.source.by)}` : ''}</span></span>
    </button>`;
}

function merchCard(m) {
  const art = `<img class="vlt-merch__print" src="${img(m.art)}" alt="" loading="lazy" />`;
  // A studio mockup made by the Vault Artist (public/vault/<mockup>-sm.webp) when there is one; otherwise drawn here.
  const mock = m.mockup
    ? `<span class="vlt-merch__mock vlt-merch__mock--photo"><img src="/vault/${m.mockup}-sm.webp" alt="${esc(m.name)}" loading="lazy" /></span>`
    : m.kind === 'T-shirt'
    ? `<span class="vlt-merch__mock vlt-merch__mock--tee">${TEE(m.shirt)}${art}</span>`
    : m.kind === 'Art print'
      ? `<span class="vlt-merch__mock vlt-merch__mock--poster"><span class="vlt-merch__frame">${art}</span></span>`
      : `<span class="vlt-merch__mock vlt-merch__mock--stickers"><span class="vlt-merch__sheet">${art}</span></span>`;
  return `
    <article class="vlt-merch">
      ${mock}
      <div class="vlt-merch__body"><span class="vlt-merch__kind">${esc(m.kind)}</span><h3>${esc(m.name)}</h3><button type="button" class="vlt-btn vlt-btn--ghost" disabled>Coming soon</button></div>
    </article>`;
}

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
            <span><strong>${LIVE_PACKS.length}</strong> libraries</span>
            <span><strong>${FREE_PACKS.length}</strong> free</span>
            <span><strong>${ASSETS.length}</strong> graphics</span>
            <span><strong>${ASSETS.filter((a) => a.angle >= 25 && a.angle <= 30).length}</strong> at 25–30°</span>
          </div>
          <div class="vlt-hero__cta"><a class="vlt-btn vlt-btn--gold" href="/pricing">Unlock with All Access</a><a class="vlt-btn vlt-btn--ghost" href="#vlt-gallery">Browse the gallery</a></div>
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
          <a href="#vlt-libraries" data-quick="vlt-libraries">Libraries</a>
          <a href="#vlt-tools" data-quick="vlt-tools">✦ Free tools</a>
          <a href="#vlt-gallery" data-quick="vlt-gallery">Gallery</a>
          <a href="#vlt-gallery" data-quick-angle="iso">25–30° iso</a>
          <a href="#vlt-merch" data-quick="vlt-merch">Merch</a>
        </div>
        <a class="vlt-btn vlt-btn--gold vlt-quick__cta" href="/pricing">Unlock</a>
      </div>
    </nav>

    <section class="container vlt-section" id="vlt-libraries">
      <div class="vlt-section__head"><h2>Libraries</h2><p>Each library is one game's worth of art in a matching style.</p></div>
      <div class="vlt-packs">${OWN_PACKS.map(packCard).join('')}</div>
      ${FREE_PACKS.length ? `
      <div class="vlt-section__head vlt-free__head">
        <h3>Free starter libraries</h3>
        <p>${sprites(ASSETS.filter(isFree)).toLocaleString('en-GB')} isometric sprites by <a href="${FREE_PACKS[0].source.url}" target="_blank" rel="noopener">Kenney</a>, public domain (CC0). Free for any game, commercial included.</p>
      </div>
      <div class="vlt-packs vlt-packs--free">${FREE_PACKS.map(packCard).join('')}</div>` : ''}
    </section>

    <section class="container vlt-ad" data-ad-slot="ad-vault-2"></section>

    <section class="container vlt-section" id="vlt-tools">
      <div class="vlt-section__head vlt-tools__head">
        <p class="vlt-eyebrow vlt-eyebrow--free">✦ Free isometric tools</p>
        <h2>Plan your iso game, free.</h2>
        <p>Make a grid at your game's angle, sketch a level with Vault art, or write a prompt that matches the Vault's style. It all runs in your browser, with no sign-up.</p>
      </div>
      <div data-tools-slot></div>
    </section>

    <section class="container vlt-section" id="vlt-gallery">
      <div class="vlt-section__head"><h2>Gallery</h2><p data-gallery-count></p></div>
      <div class="vlt-filters">
        <div class="vlt-filters__row" role="group" aria-label="Filter by category">
          <span class="vlt-angles__label">Category</span>
          <button type="button" class="vlt-chip is-active" data-filter-cat="all" aria-pressed="true">All</button>
          ${CATEGORIES.map((c) => `<button type="button" class="vlt-chip" data-filter-cat="${c.id}" aria-pressed="false" title="${esc(c.blurb)}">${esc(c.name)}</button>`).join('')}
        </div>
        <div class="vlt-filters__row" role="group" aria-label="Filter by type" data-subs hidden></div>
        <div class="vlt-filters__row" role="group" aria-label="Filter by library">
          <button type="button" class="vlt-chip is-active" data-filter-pack="all" aria-pressed="true">All libraries</button>
          ${LIVE_PACKS.map((p) => `<button type="button" class="vlt-chip" data-filter-pack="${p.id}" aria-pressed="false" style="--tone:${p.tone}"><i></i>${esc(p.name)}</button>`).join('')}
        </div>
        <div class="vlt-filters__row vlt-angles" role="group" aria-label="Filter by camera angle">
          <span class="vlt-angles__label">Angle</span>
          ${ANGLES.map((a) => `<button type="button" class="vlt-chip vlt-chip--angle${a.id === 'all' ? ' is-active' : ''}" data-filter-angle="${a.id}" aria-pressed="${a.id === 'all'}">${a.label}</button>`).join('')}
        </div>
      </div>
      <div class="vlt-grid" data-grid></div>
    </section>

    <section class="container vlt-ad" data-ad-slot="ad-vault"></section>

    <section class="container vlt-section" id="vlt-merch">
      <div class="vlt-section__head"><h2>Merch</h2><p>The same art on tees, prints and stickers.</p></div>
      <div class="vlt-merch-grid">${MERCH.map(merchCard).join('')}</div>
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
    const test = ANGLES.find((a) => a.id === angle).test;
    shown = ASSETS.filter((a) => (pack === 'all' || a.pack === pack) && (cat === 'all' || a.cat === cat) && (sub === 'all' || a.sub === sub) && test(a.angle));
    q('[data-grid]').innerHTML = shown.length ? shown.map(assetCard).join('') : '<p class="vlt-empty">Nothing here yet with these filters. New packs are on the way.</p>';
    q('[data-gallery-count]').textContent = `${shown.length} of ${ASSETS.length} graphics. Click any one to preview it large.`;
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
      q(`#${t.dataset.quick || 'vlt-gallery'}`).scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (t.dataset.filterCat) {
      const c = CATEGORIES.find((x) => x.id === t.dataset.filterCat);
      if (c?.section) { q(`#${c.section}`).scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      cat = t.dataset.filterCat; sub = 'all'; setActive('[data-filter-cat]', t);
      const subs = q('[data-subs]');
      subs.hidden = !c;
      subs.innerHTML = c ? `<button type="button" class="vlt-chip is-active" data-filter-sub="all" aria-pressed="true">All ${esc(c.name)}</button>${c.subs.map((x) => `<button type="button" class="vlt-chip" data-filter-sub="${x.id}" aria-pressed="false" title="${esc(x.blurb)}">${esc(x.name)} <small>${ASSETS.filter((a) => a.cat === c.id && a.sub === x.id).length}</small></button>`).join('')}` : '';
      renderGrid();
      return;
    }
    if (t.dataset.filterSub) { sub = t.dataset.filterSub; setActive('[data-filter-sub]', t); renderGrid(); return; }
    if (t.dataset.filterPack) { pack = t.dataset.filterPack; setActive('[data-filter-pack]', t); renderGrid(); }
    else if (t.dataset.filterAngle) { angle = t.dataset.filterAngle; setActive('[data-filter-angle]', t); renderGrid(); }
    else if (t.dataset.pack) {
      pack = t.dataset.pack;
      setActive('[data-filter-pack]', q(`[data-filter-pack="${pack}"]`));
      renderGrid();
      q('#vlt-gallery').scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  mountIsoTools(q('[data-tools-slot]'));
  // Banner network slots (Showrunner books them via /api/banner; listed at /api/banner/slots). Empty slots stay hidden.
  qa('[data-ad-slot]').forEach((slot) => slot.append(AdvertCard(slot.dataset.adSlot)));
  q('[data-tripo-banner]').addEventListener('click', () => trackApiEvent('tripo_banner_click'));

  // Quick menu: highlight the section in view.
  const quickLinks = qa('[data-quick]');
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) quickLinks.forEach((l) => l.classList.toggle('is-current', l.dataset.quick === en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['vlt-libraries', 'vlt-tools', 'vlt-gallery', 'vlt-merch'].forEach((id) => spy.observe(q(`#${id}`)));
  renderGrid();
}
