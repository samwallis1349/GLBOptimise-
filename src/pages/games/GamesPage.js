/**
 * Asset Bench Indie Games Showcase — Unified SPA Module (/games/*)
 *
 * Routes handled:
 * - /games                        -> Public Catalog (search, genre, platform filters)
 * - /games/submit                 -> Submit a Game (£5.00 GBP one-off Stripe Checkout)
 * - /games/auth/magic             -> Single-use Magic Link Sign-In Exchange
 * - /games/manage                 -> Passwordless Developer Studio Portal
 * - /games/admin                  -> Admin Review Queue & Studio Trust Controls
 * - /games/:studioSlug            -> Studio Profile Page
 * - /games/:studioSlug/:gameSlug  -> Game Showcase Page (downloads via /dl/:gameSlug/:platform)
 */

import './games.css';
import { CURATED_GAMES, GAME_CHOOSER_MOODS } from './royaltyFreeCatalog.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';

const GENRES = [
  'Action', 'Adventure', 'Tactics', 'Puzzle', 'RPG', 'Roguelike',
  'Platformer', 'Simulation', 'Horror', 'Strategy', 'Visual Novel',
];
const PLATFORMS = ['WINDOWS', 'MACOS', 'LINUX', 'ANDROID', 'WEB'];
const AGE_RATINGS = ['Everyone', 'PEGI 7', 'PEGI 12', 'PEGI 16', 'PEGI 18'];
const RELEASE_STATUSES = ['PROTOTYPE', 'EARLY_ACCESS', 'RELEASED'];

const PLATFORM_LABELS = {
  WINDOWS: 'Windows',
  MACOS: 'macOS',
  LINUX: 'Linux',
  ANDROID: 'Android',
  WEB: 'Web',
};

const RELEASE_LABELS = {
  PROTOTYPE: 'Prototype',
  EARLY_ACCESS: 'Early Access',
  RELEASED: 'Released',
};

const FALLBACK_GAMES = CURATED_GAMES;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (!v) return 'External build';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)} GB`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(0)} MB`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)} KB`;
  return `${v} B`;
}

/** Minimal safe Markdown renderer (headings, bold, bullet lists, paragraphs). */
function renderSafeMarkdown(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const out = [];
  let inList = false;
  const inline = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) { out.push('</ul>'); inList = false; }
      continue;
    }
    if (trimmed.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${inline(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('### ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h3>${inline(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(trimmed.slice(2))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${inline(trimmed)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

function gameCardHtml(g) {
  const studioSlug = g.studio?.studioSlug || 'studio';
  const gameHref = `/games/${encodeURIComponent(studioSlug)}/${encodeURIComponent(g.slug)}`;
  const studioHref = `/games/${encodeURIComponent(studioSlug)}`;
  const allClean = (g.buildLinks || []).length > 0 && g.buildLinks.every((b) => b.scanStatus === 'CLEAN');
  return `
    <article class="abg__card">
      <a class="abg__card-media" href="${gameHref}">
        ${g.coverUrl
          ? `<img src="${esc(g.coverUrl)}" alt="${esc(g.title)}" loading="lazy" decoding="async" />`
          : `<div class="abg__card-placeholder">${esc(g.title)}</div>`}
        <div class="abg__card-badges">
          <span class="abg__badge">${esc(g.genre || 'Indie')} · ${esc(RELEASE_LABELS[g.releaseStatus] || 'Released')}</span>
          ${allClean ? '<span class="abg__badge abg__badge--clean">✓ Verified Clean</span>' : ''}
        </div>
      </a>
      <div class="abg__card-body">
        <div class="abg__card-meta">
          <a class="abg__studio-link" href="${studioHref}">${esc(g.studio?.studioName || 'Indie Studio')}${g.studio?.trustLevel === 'TRUSTED' ? ' ✓' : ''}</a>
          <span>v${esc(g.version || '1.0')} · ${fmtBytes(g.sizeBytes)}</span>
        </div>
        <h3 class="abg__card-title"><a href="${gameHref}">${esc(g.title)}</a></h3>
        <p class="abg__card-pitch">${esc(g.pitch)}</p>
        <div class="abg__tags">
          ${(g.platforms || []).map((p) => `<span class="abg__tag">${esc(PLATFORM_LABELS[p] || p)}</span>`).join('')}
          ${g.engine ? `<span class="abg__tag">${esc(g.engine)}</span>` : ''}
          ${g.license ? `<span class="abg__tag abg__tag--lic">${esc(g.license)}</span>` : ''}
        </div>
        <div class="abg__card-foot">
          <div class="abg__card-foot-left">
            <span class="abg__price-tag" aria-label="Price: Free">Free</span>
            <span class="abg__card-dl">⬇ ${Number(g.downloadsTotal || 0).toLocaleString()}</span>
          </div>
          <a class="abg__btn abg__btn--primary" style="min-height:32px;padding:0 12px;font-size:12.5px" href="${gameHref}">View &amp; Download →</a>
        </div>
      </div>
    </article>
  `;
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...opts,
    headers: {
      ...(opts.body && !(opts.body instanceof ArrayBuffer) && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* ============================================================================
 * 1. PUBLIC CATALOG (/games) — HERO SPLASH + GAME CHOOSER + SHOWCASE GRID
 * ========================================================================== */
function renderCatalog(root) {
  document.title = 'Indie Games Showcase — Free Downloads · £5 Admin Fee | Asset Bench';
  root.innerHTML = `
    <div class="container">
      <section class="abg__splash" data-splash aria-label="Featured indie games hero splash">
        <div class="abg__splash-bg" data-splash-bg></div>
        <div class="abg__splash-scrim"></div>
        <div class="abg__splash-content">
          <div class="abg__splash-copy" data-splash-copy>
            <p class="abg__eyebrow">🎮 Asset Bench Indie Games · Free &amp; Open-Source Showcase</p>
            <h1>Play Indie Games Free. Submit Yours for a £5 Admin Fee.</h1>
            <p class="abg__sub">Loading featured royalty-free indie releases…</p>
          </div>
          <div class="abg__splash-art-wrap" data-splash-art></div>
        </div>
        <div class="abg__splash-bar">
          <div class="abg__splash-thumbs" data-splash-thumbs aria-label="Switch featured game"></div>
          <div class="abg__splash-controls">
            <button type="button" class="abg__icon-btn" data-splash-prev aria-label="Previous featured game">◀</button>
            <button type="button" class="abg__icon-btn" data-splash-next aria-label="Next featured game">▶</button>
            <a class="abg__btn abg__btn--primary" href="/games/submit">+ Submit a Game (£5 Admin Fee)</a>
            <a class="abg__btn" href="/games/manage">Developer Portal</a>
            <a class="abg__btn" href="/games/admin">Admin</a>
          </div>
        </div>
      </section>

      <section class="abg__chooser" aria-label="Pick a free game chooser">
        <div class="abg__chooser-head">
          <div>
            <p class="abg__eyebrow" style="margin-bottom:3px">🎯 Game Chooser</p>
            <h2>What do you feel like playing?</h2>
          </div>
          <div class="abg__chooser-tools">
            <button type="button" class="abg__btn abg__btn--accent-ghost" data-surprise>🎲 Surprise Me</button>
            <span class="abg__chooser-stat" data-chooser-stat></span>
          </div>
        </div>
        <div class="abg__moods" data-moods role="tablist" aria-label="Game categories"></div>
        <p class="abg__chooser-blurb" data-mood-blurb></p>
        <div class="abg__spotlight" data-spotlight hidden></div>
      </section>

      <section class="vlt-ad" data-games-advert aria-label="Featured sponsor"></section>

      <section class="abg__filters" aria-label="Filter games">
        <input class="abg__input abg__search" type="search" placeholder="Search games, studios, licenses, tags or engines…" data-q />
        <select class="abg__select" data-genre aria-label="Filter by genre">
          <option value="">All Genres</option>
          ${GENRES.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
        </select>
        <div class="abg__pills" data-platforms>
          <button type="button" class="abg__pill is-active" data-plat="">All</button>
          ${PLATFORMS.map((p) => `<button type="button" class="abg__pill" data-plat="${p}">${PLATFORM_LABELS[p]}</button>`).join('')}
        </div>
      </section>

      <div class="abg__grid" data-grid>
        <p style="color:var(--abg-muted)">Loading indie games…</p>
      </div>

      <section class="abg__submit-banner" aria-label="Submit your indie game">
        <div>
          <p class="abg__eyebrow" style="margin-bottom:4px">🚀 Ship Your Indie Game</p>
          <h3>Want your game showcased here? One-off £5.00 admin fee.</h3>
          <p class="abg__sub">Keep 100% ownership &amp; host builds on GitHub Releases, itch.io, or R2. We wrap your download links in AES-256 encryption, run a human safety check, and give you a clean showcase page with zero player logins.</p>
        </div>
        <div class="abg__actions">
          <a class="abg__btn abg__btn--primary" href="/games/submit">+ Submit a Game (£5 Admin Fee)</a>
          <a class="abg__btn" href="/games/manage">Open Developer Portal</a>
        </div>
      </section>
    </div>
  `;

  const splashEl = root.querySelector('[data-splash]');
  const splashBgEl = root.querySelector('[data-splash-bg]');
  const splashCopyEl = root.querySelector('[data-splash-copy]');
  const splashArtEl = root.querySelector('[data-splash-art]');
  const splashThumbsEl = root.querySelector('[data-splash-thumbs]');
  const moodsEl = root.querySelector('[data-moods]');
  const moodBlurbEl = root.querySelector('[data-mood-blurb]');
  const chooserStatEl = root.querySelector('[data-chooser-stat]');
  const spotlightEl = root.querySelector('[data-spotlight]');
  const gamesAdvertEl = root.querySelector('[data-games-advert]');
  if (gamesAdvertEl) gamesAdvertEl.append(AdvertCard('ad-games'));
  const gridEl = root.querySelector('[data-grid]');
  const qEl = root.querySelector('[data-q]');
  const genreEl = root.querySelector('[data-genre]');
  const platBtns = Array.from(root.querySelectorAll('[data-plat]'));

  let activePlatform = '';
  let activeMoodId = 'all';
  let allGames = [];
  let featuredGames = [];
  let splashIdx = 0;
  let splashHover = false;
  let timerId = null;

  function gameUrl(g) {
    return `/games/${encodeURIComponent(g.studio?.studioSlug || 'studio')}/${encodeURIComponent(g.slug)}`;
  }

  function renderSplash() {
    if (!featuredGames.length) return;
    const g = featuredGames[splashIdx % featuredGames.length];
    const href = gameUrl(g);
    splashBgEl.style.backgroundImage = g.coverUrl ? `url("${g.coverUrl}")` : '';
    splashCopyEl.innerHTML = `
      <div class="abg__splash-tags">
        <span class="abg__price-tag" aria-label="Price: Free">Free</span>
        <span class="abg__badge abg__badge--accent">★ FEATURED GAME</span>
        <span class="abg__badge">${esc(g.genre || 'Indie')} · ${esc(g.engine || 'Native')}</span>
        ${g.license ? `<span class="abg__badge abg__badge--clean">🔓 ${esc(g.license)}</span>` : ''}
      </div>
      <h1><a href="${href}">${esc(g.title)}</a></h1>
      <p class="abg__sub">${esc(g.pitch)}</p>
      <div class="abg__splash-meta">
        <span>by <strong>${esc(g.studio?.studioName || 'Indie Studio')}</strong></span>
        <span>·</span>
        <span>${(g.platforms || []).map((p) => PLATFORM_LABELS[p] || p).join(' · ')}</span>
        <span>·</span>
        <span>⬇ ${Number(g.downloadsTotal || 0).toLocaleString()} free downloads</span>
      </div>
      <div class="abg__actions" style="margin-top:14px">
        <a class="abg__btn abg__btn--primary" href="${href}">⬇ Play / Download Free →</a>
        ${g.sourceUrl ? `<a class="abg__btn" href="${esc(g.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open Source Repo ↗</a>` : ''}
      </div>
    `;
    splashArtEl.innerHTML = `
      <a class="abg__splash-frame" href="${href}">
        ${g.coverUrl
          ? `<img src="${esc(g.coverUrl)}" alt="${esc(g.title)} cover art" />`
          : `<div class="abg__card-placeholder">${esc(g.title)}</div>`}
        <span class="abg__splash-frame-tag">v${esc(g.version || '1.0')} · ${fmtBytes(g.sizeBytes)}</span>
      </a>
    `;
    splashThumbsEl.innerHTML = featuredGames.map((fg, i) => `
      <button type="button" class="abg__splash-thumb ${i === splashIdx ? 'is-active' : ''}" data-sidx="${i}" title="${esc(fg.title)}">
        ${fg.coverUrl ? `<img src="${esc(fg.coverUrl)}" alt="" loading="lazy" />` : ''}
        <span>${esc(fg.title)}</span>
      </button>
    `).join('');
    splashThumbsEl.querySelectorAll('[data-sidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        splashIdx = Number(btn.dataset.sidx) || 0;
        renderSplash();
      });
    });
  }

  function renderMoods() {
    moodsEl.innerHTML = GAME_CHOOSER_MOODS.map((m) => {
      const cnt = allGames.filter(m.match).length;
      return `
        <button type="button" role="tab" aria-selected="${m.id === activeMoodId}" class="abg__mood ${m.id === activeMoodId ? 'is-active' : ''}" data-mood="${m.id}">
          <span class="abg__mood-ico" aria-hidden="true">${m.icon}</span>
          <span>${esc(m.label)}</span>
          <span class="abg__mood-cnt">${cnt}</span>
        </button>`;
    }).join('');
    const current = GAME_CHOOSER_MOODS.find((m) => m.id === activeMoodId) || GAME_CHOOSER_MOODS[0];
    moodBlurbEl.textContent = current.blurb;
    moodsEl.querySelectorAll('[data-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMoodId = btn.dataset.mood || 'all';
        renderMoods();
        draw();
      });
    });
  }

  function showSpotlight(g) {
    if (!g) { spotlightEl.hidden = true; return; }
    const href = gameUrl(g);
    spotlightEl.hidden = false;
    spotlightEl.innerHTML = `
      <div class="abg__spotlight-inner">
        <a class="abg__spotlight-img" href="${href}">
          ${g.coverUrl ? `<img src="${esc(g.coverUrl)}" alt="${esc(g.title)}" />` : ''}
        </a>
        <div class="abg__spotlight-body">
          <p class="abg__eyebrow" style="margin-bottom:3px">🎲 Random Pick · ${esc(g.genre)} · ${esc(g.license || 'Free')}</p>
          <h3><a href="${href}">${esc(g.title)}</a> <span class="abg__price-tag" style="vertical-align:middle;margin-left:6px" aria-label="Price: Free">Free</span></h3>
          <p>${esc(g.pitch)}</p>
          <div class="abg__actions" style="margin-top:8px">
            <a class="abg__btn abg__btn--primary" style="min-height:34px;font-size:13px" href="${href}">Open Game Showcase →</a>
            <button type="button" class="abg__btn" style="min-height:34px;font-size:13px" data-reroll>🎲 Spin Again</button>
            <button type="button" class="abg__btn" style="min-height:34px;font-size:13px" data-close-spot>Dismiss</button>
          </div>
        </div>
      </div>
    `;
    spotlightEl.querySelector('[data-reroll]')?.addEventListener('click', pickRandom);
    spotlightEl.querySelector('[data-close-spot]')?.addEventListener('click', () => { spotlightEl.hidden = true; });
  }

  function getFilteredGames() {
    const q = (qEl.value || '').trim().toLowerCase();
    const genre = genreEl.value;
    const mood = GAME_CHOOSER_MOODS.find((m) => m.id === activeMoodId) || GAME_CHOOSER_MOODS[0];
    return allGames.filter((g) => {
      if (!mood.match(g)) return false;
      if (genre && g.genre !== genre) return false;
      if (activePlatform && !(g.platforms || []).includes(activePlatform)) return false;
      if (q && !`${g.title} ${g.pitch} ${g.genre} ${g.license || ''} ${(g.tags || []).join(' ')} ${g.studio?.studioName || ''} ${g.engine || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function pickRandom() {
    const pool = getFilteredGames();
    const list = pool.length ? pool : allGames;
    if (!list.length) return;
    const chosen = list[Math.floor(Math.random() * list.length)];
    showSpotlight(chosen);
  }

  function draw() {
    const filtered = getFilteredGames();
    chooserStatEl.textContent = `${filtered.length} of ${allGames.length} free games shown`;
    if (!filtered.length) {
      gridEl.innerHTML = `<div class="abg__box" style="grid-column:1/-1;text-align:center"><p style="margin:0 0 12px;color:var(--abg-muted)">No games match those filters yet.</p><a class="abg__btn abg__btn--primary" href="/games/submit">Submit the first game (£5 Admin Fee) →</a></div>`;
      return;
    }
    gridEl.innerHTML = filtered.map(gameCardHtml).join('');
  }

  root.querySelector('[data-splash-prev]')?.addEventListener('click', () => {
    if (!featuredGames.length) return;
    splashIdx = (splashIdx - 1 + featuredGames.length) % featuredGames.length;
    renderSplash();
  });
  root.querySelector('[data-splash-next]')?.addEventListener('click', () => {
    if (!featuredGames.length) return;
    splashIdx = (splashIdx + 1) % featuredGames.length;
    renderSplash();
  });
  splashEl.addEventListener('mouseenter', () => { splashHover = true; });
  splashEl.addEventListener('mouseleave', () => { splashHover = false; });
  root.querySelector('[data-surprise]')?.addEventListener('click', pickRandom);

  qEl.addEventListener('input', draw);
  genreEl.addEventListener('change', draw);
  platBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activePlatform = btn.dataset.plat || '';
      platBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      draw();
    });
  });

  function hydrate(games) {
    allGames = games && games.length ? games : FALLBACK_GAMES;
    featuredGames = allGames.filter((g) => g.featured);
    if (!featuredGames.length) featuredGames = allGames.slice(0, 6);
    splashIdx = 0;
    renderSplash();
    renderMoods();
    draw();
    if (timerId) clearInterval(timerId);
    timerId = setInterval(() => {
      if (!splashHover && featuredGames.length > 1) {
        splashIdx = (splashIdx + 1) % featuredGames.length;
        renderSplash();
      }
    }, 6500);
  }

  apiJson('/api/games')
    .then((d) => hydrate(d.games || []))
    .catch(() => hydrate(FALLBACK_GAMES));

  return () => {
    if (timerId) clearInterval(timerId);
  };
}

/* ============================================================================
 * 2. GAME SHOWCASE PAGE (/games/:studioSlug/:gameSlug)
 * ========================================================================== */
function renderGameDetail(root, studioSlug, gameSlug) {
  root.innerHTML = `<div class="container"><p style="color:var(--abg-muted)">Loading game showcase…</p></div>`;

  const paint = (g) => {
    document.title = `${g.title} by ${g.studio?.studioName || 'Indie Studio'} — Free Download | Asset Bench Games`;
    const studioHref = `/games/${encodeURIComponent(g.studio?.studioSlug || studioSlug)}`;
    root.innerHTML = `
      <div class="container">
        <nav class="abg__crumbs" aria-label="Breadcrumb">
          <a href="/games">← Indie Games</a>
          <span>›</span>
          <a href="${studioHref}">${esc(g.studio?.studioName || studioSlug)}</a>
          <span>›</span>
          <span>${esc(g.title)}</span>
        </nav>

        <div class="abg__detail">
          <div>
            <div class="abg__cover-frame">
              ${g.coverUrl
                ? `<img src="${esc(g.coverUrl)}" alt="${esc(g.title)}" />`
                : `<div class="abg__card-placeholder">${esc(g.title)}</div>`}
            </div>

            ${(g.screenshots || []).length ? `
              <div class="abg__shots">
                ${g.screenshots.map((src, i) => `
                  <button type="button" class="abg__shot" data-shot="${esc(src)}" aria-label="View screenshot ${i + 1}">
                    <img src="${esc(src)}" alt="${esc(g.title)} screenshot ${i + 1}" loading="lazy" />
                  </button>`).join('')}
              </div>` : ''}

            <article class="abg__box">
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
                <div>
                  <p class="abg__eyebrow" style="margin-bottom:4px">${esc(g.genre)} · ${esc(RELEASE_LABELS[g.releaseStatus] || 'Released')}</p>
                  <h1 style="margin:0;font-size:clamp(1.5rem,2.6vw,2.1rem)">${esc(g.title)}</h1>
                </div>
                <a class="abg__studio-link" href="${studioHref}">by ${esc(g.studio?.studioName || studioSlug)}${g.studio?.trustLevel === 'TRUSTED' ? ' · ✓ Trusted Studio' : ''}</a>
              </div>
              <p style="font-size:16px;color:var(--abg-muted);margin:0 0 16px">${esc(g.pitch)}</p>
              <div class="abg__md">${renderSafeMarkdown(g.description)}</div>
              ${(g.tags || []).length ? `<div class="abg__tags" style="margin-top:14px">${g.tags.map((t) => `<span class="abg__tag">#${esc(t)}</span>`).join('')}</div>` : ''}
            </article>

            ${g.sysReqs ? `
              <section class="abg__box">
                <h3>System Requirements</h3>
                <p style="margin:0;color:var(--abg-muted);line-height:1.55">${esc(g.sysReqs)}</p>
              </section>` : ''}
          </div>

          <aside>
            <section class="abg__box">
              <div class="abg__dl-head">
                <h2>Verified Downloads</h2>
                <span class="abg__price-tag abg__price-tag--lg" aria-label="Price: Free">Free</span>
              </div>
              <p style="margin:0 0 14px;font-size:13px;color:var(--abg-muted)">Zero account needed. External build URLs are AES-256 encrypted and unlocked strictly through the Asset Bench safety gateway.</p>
              ${(g.buildLinks || []).length ? g.buildLinks.map((bl) => `
                <div class="abg__dl-card">
                  <div class="abg__dl-top">
                    <strong>${esc(PLATFORM_LABELS[bl.platform] || bl.platform)}</strong>
                    <span class="abg__badge ${bl.scanStatus === 'CLEAN' ? 'abg__badge--clean' : 'abg__badge--warn'}">${bl.scanStatus === 'CLEAN' ? '✓ Clean' : esc(bl.scanStatus)}</span>
                  </div>
                  <div class="abg__dl-meta">
                    <span>Host: <strong>${esc(bl.host)}</strong></span>
                    <span>Size: ${fmtBytes(bl.sizeBytes)}</span>
                    <span>⬇ ${Number(bl.downloads || 0).toLocaleString()}</span>
                  </div>
                  ${bl.sha256 ? `<div class="abg__sha" title="SHA-256 verification checksum">SHA-256: ${esc(bl.sha256)}</div>` : ''}
                  <a class="abg__btn abg__btn--primary" style="width:100%" href="/dl/${encodeURIComponent(g.slug)}/${encodeURIComponent(bl.platform.toLowerCase())}" rel="noopener noreferrer">
                    ⬇ Download for ${esc(PLATFORM_LABELS[bl.platform] || bl.platform)}
                  </a>
                </div>
              `).join('') : '<p style="color:var(--abg-muted)">No verified builds attached yet.</p>'}
            </section>

            <section class="abg__box">
              <h3>Release Details</h3>
              <dl class="abg__specs">
                <div><dt>Price</dt><dd><span class="abg__price-tag" aria-label="Price: Free">Free</span></dd></div>
                <div><dt>Version</dt><dd>v${esc(g.version || '1.0')}</dd></div>
                <div><dt>Engine</dt><dd>${esc(g.engine || 'Custom')}</dd></div>
                <div><dt>License</dt><dd>${esc(g.license || 'Free Indie')}</dd></div>
                <div><dt>Age Rating</dt><dd>${esc(g.ageRating || 'Everyone')}</dd></div>
                <div><dt>Downloads</dt><dd>${Number(g.downloadsTotal || 0).toLocaleString()}</dd></div>
                ${g.sourceUrl ? `<div><dt>Source Code</dt><dd><a class="abg__studio-link" href="${esc(g.sourceUrl)}" target="_blank" rel="noopener noreferrer">Official Repo ↗</a></dd></div>` : ''}
              </dl>
            </section>

            <section class="abg__box">
              <h3>Follow Game Updates</h3>
              <p style="margin:0 0 10px;font-size:13px;color:var(--abg-muted)">Get notified when ${esc(g.title)} ships a new build.</p>
              <form class="abg__form" data-sub-form>
                <input class="abg__input" type="email" name="email" required placeholder="player@example.com" />
                <button type="submit" class="abg__btn">Follow Updates</button>
                <div data-sub-msg></div>
              </form>
            </section>

            <section class="abg__box">
              <h3>Safety &amp; Moderation</h3>
              <p style="margin:0 0 10px;font-size:13px;color:var(--abg-muted)">Broken link, suspicious file, or copyright issue?</p>
              <form class="abg__form" data-rep-form>
                <select class="abg__select" name="reason">
                  <option value="BROKEN_LINK">Broken download link</option>
                  <option value="MALWARE">Suspected malware / unsafe build</option>
                  <option value="COPYRIGHT_DMCA">Copyright / DMCA</option>
                  <option value="INAPPROPRIATE">Inappropriate content</option>
                  <option value="OTHER">Other issue</option>
                </select>
                <textarea class="abg__textarea" style="min-height:74px" name="details" required minlength="5" placeholder="Describe the issue…"></textarea>
                <button type="submit" class="abg__btn">Submit Report</button>
                <div data-rep-msg></div>
              </form>
            </section>
          </aside>
        </div>

        <dialog class="abg__lightbox" data-lb>
          <img data-lb-img alt="" />
        </dialog>
      </div>
    `;

    const lb = root.querySelector('[data-lb]');
    const lbImg = root.querySelector('[data-lb-img]');
    root.querySelectorAll('[data-shot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lbImg.src = btn.dataset.shot;
        lb.showModal();
      });
    });
    lb?.addEventListener('click', () => lb.close());

    root.querySelector('[data-sub-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = root.querySelector('[data-sub-msg]');
      const email = new FormData(e.currentTarget).get('email');
      try {
        const res = await apiJson('/api/games/subscribe', { method: 'POST', body: JSON.stringify({ gameId: g.id, email }) });
        msg.innerHTML = `<div class="abg__alert">${esc(res.message)}</div>`;
        e.currentTarget.reset();
      } catch (err) {
        msg.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
      }
    });

    root.querySelector('[data-rep-form]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = root.querySelector('[data-rep-msg]');
      const fd = new FormData(e.currentTarget);
      try {
        const res = await apiJson('/api/games/report', {
          method: 'POST',
          body: JSON.stringify({ gameId: g.id, reason: fd.get('reason'), details: fd.get('details') }),
        });
        msg.innerHTML = `<div class="abg__alert">${esc(res.message)}</div>`;
        e.currentTarget.reset();
      } catch (err) {
        msg.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
      }
    });
  };

  apiJson(`/api/games/by-slug/${encodeURIComponent(studioSlug)}/${encodeURIComponent(gameSlug)}`)
    .then((d) => paint(d.game))
    .catch(() => {
      const local = FALLBACK_GAMES.find((x) => x.slug === gameSlug);
      if (local) paint(local);
      else root.innerHTML = `<div class="container"><div class="abg__box"><h1>Game not found</h1><p><a href="/games">← Back to Indie Games</a></p></div></div>`;
    });
}

/* ============================================================================
 * 3. STUDIO PROFILE PAGE (/games/:studioSlug)
 * ========================================================================== */
function renderStudio(root, studioSlug) {
  root.innerHTML = `<div class="container"><p style="color:var(--abg-muted)">Loading studio…</p></div>`;
  apiJson(`/api/games/studios/${encodeURIComponent(studioSlug)}`)
    .then(({ studio, games }) => {
      document.title = `${studio.studioName} — Asset Bench Indie Games`;
      root.innerHTML = `
        <div class="container">
          <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>${esc(studio.studioName)}</span></nav>
          <header class="abg__hero">
            <div>
              <p class="abg__eyebrow">${studio.trustLevel === 'TRUSTED' ? '✓ Verified Trusted Studio' : 'Indie Studio'}</p>
              <h1>${esc(studio.studioName)}</h1>
              <p class="abg__sub">${games.length} live game${games.length === 1 ? '' : 's'} published on Asset Bench Games.</p>
            </div>
            <div class="abg__actions"><a class="abg__btn" href="/games">Browse All Games</a></div>
          </header>
          <div class="abg__grid">${games.map(gameCardHtml).join('') || '<p style="color:var(--abg-muted)">No live games published yet.</p>'}</div>
        </div>
      `;
    })
    .catch(() => {
      const localGames = FALLBACK_GAMES.filter((g) => g.studio?.studioSlug === studioSlug);
      if (localGames.length) {
        const s = localGames[0].studio;
        root.innerHTML = `<div class="container"><nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>${esc(s.studioName)}</span></nav><header class="abg__hero"><div><p class="abg__eyebrow">✓ Verified Trusted Studio</p><h1>${esc(s.studioName)}</h1></div></header><div class="abg__grid">${localGames.map(gameCardHtml).join('')}</div></div>`;
      } else {
        root.innerHTML = `<div class="container"><div class="abg__box"><h1>Studio not found</h1><p><a href="/games">← Back to Indie Games</a></p></div></div>`;
      }
    });
}

/* ============================================================================
 * 4. SUBMIT A GAME (£5 ONE-OFF STRIPE CHECKOUT) (/games/submit)
 * ========================================================================== */
function renderSubmit(root) {
  document.title = 'Submit Your Indie Game (£5.00 Admin Fee) — Asset Bench Games';
  const cancelled = new URLSearchParams(location.search).get('cancelled') === '1';
  root.innerHTML = `
    <div class="container" style="max-width:860px">
      <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>Submit a Game</span></nav>
      <header class="abg__hero">
        <div>
          <p class="abg__eyebrow">One-Off £5.00 GBP Admin Fee</p>
          <h1>Publish Your Indie Game Showcase</h1>
          <p class="abg__sub">One-off £5.00 admin fee per game (covers manual listing moderation, safety checks &amp; anti-spam review). Your external build links are AES-256 encrypted, served through our safe download gateway, and 100% free for players to download.</p>
        </div>
      </header>

      ${cancelled ? '<div class="abg__alert abg__alert--err">Checkout was cancelled — your draft is saved or you can submit again below.</div>' : ''}
      <div data-submit-msg></div>

      <section class="abg__box">
        <form class="abg__form" data-submit-form>
          <div class="abg__form-grid">
            <label class="abg__field">Developer Email *
              <input class="abg__input" type="email" name="email" required placeholder="dev@yourstudio.com" />
              <small>Used for passwordless magic links &amp; review updates.</small>
            </label>
            <label class="abg__field">Studio Name *
              <input class="abg__input" type="text" name="studioName" required minlength="2" maxlength="60" placeholder="e.g. Northlight Foundry" />
            </label>
          </div>

          <div class="abg__form-grid">
            <label class="abg__field">Game Title *
              <input class="abg__input" type="text" name="gameTitle" required minlength="2" maxlength="80" placeholder="e.g. Cinder Relay" />
            </label>
            <label class="abg__field">Genre
              <select class="abg__select" name="genre">
                ${GENRES.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
              </select>
            </label>
          </div>

          <label class="abg__field">Short Pitch * (max 140 chars)
            <input class="abg__input" type="text" name="pitch" required minlength="10" maxlength="140" placeholder="One crisp sentence explaining what makes your game special." />
          </label>

          <label class="abg__field">Full Description (Markdown supported)
            <textarea class="abg__textarea" name="description" placeholder="## About the game&#10;&#10;Key features, controls, and story…"></textarea>
          </label>

          <div class="abg__form-grid">
            <label class="abg__field">Game Engine
              <input class="abg__input" type="text" name="engine" placeholder="Godot 4.3, Unity, Unreal, Love2D…" />
            </label>
            <label class="abg__field">Version
              <input class="abg__input" type="text" name="version" value="1.0.0" />
            </label>
          </div>

          <div class="abg__form-grid">
            <label class="abg__field">Release Status
              <select class="abg__select" name="releaseStatus">
                ${RELEASE_STATUSES.map((r) => `<option value="${r}" ${r === 'RELEASED' ? 'selected' : ''}>${RELEASE_LABELS[r]}</option>`).join('')}
              </select>
            </label>
            <label class="abg__field">Age Rating
              <select class="abg__select" name="ageRating">
                ${AGE_RATINGS.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}
              </select>
            </label>
          </div>

          <div class="abg__field">Platforms *
            <div class="abg__checks">
              ${PLATFORMS.map((p, i) => `
                <label class="abg__check">
                  <input type="checkbox" name="platforms" value="${p}" ${i === 0 ? 'checked' : ''} />
                  <span>${PLATFORM_LABELS[p]}</span>
                </label>`).join('')}
            </div>
          </div>

          <div class="abg__form-grid">
            <label class="abg__field">Primary External Build URL (HTTPS, optional now)
              <input class="abg__input" type="url" name="buildUrl" placeholder="https://github.com/you/game/releases/download/v1.0/game.zip" />
              <small>Encrypted with AES-256-GCM. Never exposed raw in HTML/JSON. You can add more platforms &amp; upload screenshots in Manage.</small>
            </label>
            <label class="abg__field">Build Platform
              <select class="abg__select" name="buildPlatform">
                ${PLATFORMS.map((p) => `<option value="${p}">${PLATFORM_LABELS[p]}</option>`).join('')}
              </select>
            </label>
          </div>

          <label class="abg__field">System Requirements
            <input class="abg__input" type="text" name="sysReqs" placeholder="64-bit OS, 4 GB RAM, 500 MB free disk space" />
          </label>

          <label class="abg__check" style="align-items:flex-start;line-height:1.45;padding:10px 12px">
            <input type="checkbox" name="acceptTerms" required style="margin-top:3px" />
            <span>I confirm I have the rights to distribute this game and media, that my build links are safe HTTPS links, and I agree to the <a class="abg__studio-link" href="/terms#game-hosting" target="_blank" rel="noopener">Indie Games Hosting Terms</a> and <a class="abg__studio-link" href="/refunds#game-admin-fee" target="_blank" rel="noopener">£5.00 Admin Fee Policy</a>.</span>
          </label>

          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:8px">
            <span style="font-size:13.5px;color:var(--abg-muted)">Secure Stripe Checkout · One-off £5.00 GBP admin fee · No subscriptions</span>
            <button type="submit" class="abg__btn abg__btn--primary" data-sub-btn>🔒 Pay £5.00 Admin Fee →</button>
          </div>
        </form>
      </section>
    </div>
  `;

  const form = root.querySelector('[data-submit-form]');
  const btn = root.querySelector('[data-sub-btn]');
  const msg = root.querySelector('[data-submit-msg]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.innerHTML = '';
    const fd = new FormData(form);
    const platforms = fd.getAll('platforms').map(String);
    if (!platforms.length) {
      msg.innerHTML = '<div class="abg__alert abg__alert--err">Select at least one platform.</div>';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Starting £5.00 Admin Fee Checkout…';
    try {
      const data = await apiJson('/api/games/submit', {
        method: 'POST',
        body: JSON.stringify({
          email: fd.get('email'),
          studioName: fd.get('studioName'),
          gameTitle: fd.get('gameTitle'),
          genre: fd.get('genre'),
          pitch: fd.get('pitch'),
          description: fd.get('description'),
          engine: fd.get('engine'),
          version: fd.get('version'),
          releaseStatus: fd.get('releaseStatus'),
          ageRating: fd.get('ageRating'),
          platforms,
          buildUrl: fd.get('buildUrl'),
          buildPlatform: fd.get('buildPlatform'),
          sysReqs: fd.get('sysReqs'),
        }),
      });
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      window.location.href = '/games/manage';
    } catch (err) {
      btn.disabled = false;
      btn.textContent = '🔒 Pay £5.00 Admin Fee →';
      msg.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
    }
  });
}

/* ============================================================================
 * 5. MAGIC LINK EXCHANGE (/games/auth/magic)
 * ========================================================================== */
function renderMagicAuth(root) {
  document.title = 'Signing In — Asset Bench Games';
  const token = new URLSearchParams(location.search).get('token') || '';
  root.innerHTML = `<div class="container" style="max-width:540px"><div class="abg__box"><h1>Verifying sign-in link…</h1><p style="color:var(--abg-muted)" data-magic-msg>Checking your single-use magic token…</p></div></div>`;
  const msg = root.querySelector('[data-magic-msg]');
  if (!token) {
    msg.textContent = 'Missing magic link token. Request a new one on the Developer Portal.';
    return;
  }
  apiJson('/api/games/auth/verify', { method: 'POST', body: JSON.stringify({ token }) })
    .then(() => { window.location.replace('/games/manage'); })
    .catch((err) => {
      msg.innerHTML = `<span style="color:#fca5a5">${esc(err.message)}</span><br/><br/><a class="abg__btn" href="/games/manage">Request a new link →</a>`;
    });
}

/* ============================================================================
 * 6. DEVELOPER MANAGE PORTAL (/games/manage)
 * ========================================================================== */
function renderManage(root) {
  document.title = 'Developer Portal — Asset Bench Games';
  const params = new URLSearchParams(location.search);
  const sessionId = params.get('session_id');
  const paidFlag = params.get('paid');

  root.innerHTML = `<div class="container"><p style="color:var(--abg-muted)">Loading developer studio portal…</p></div>`;

  const loadPortal = async () => {
    let paidBanner = '';
    if (sessionId) {
      try {
        const ver = await apiJson(`/api/games/checkout-verify?session_id=${encodeURIComponent(sessionId)}`);
        if (ver.paid) paidBanner = '<div class="abg__alert">✓ £5.00 admin fee confirmed! Your game is now queued for review (or live if your studio is Trusted).</div>';
      } catch { /* ignore */ }
    } else if (paidFlag === 'dev') {
      paidBanner = '<div class="abg__alert">Draft created in local dev mode. Upload screenshots and build links below.</div>';
    }

    let me;
    try {
      me = await apiJson('/api/games/manage/me');
    } catch {
      me = { authenticated: false };
    }

    if (!me.authenticated) {
      root.innerHTML = `
        <div class="container" style="max-width:580px">
          <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>Developer Portal</span></nav>
          ${paidBanner}
          <section class="abg__box">
            <p class="abg__eyebrow">Passwordless Developer Sign-In</p>
            <h1>Manage Your Games</h1>
            <p style="color:var(--abg-muted);margin:0 0 16px">Enter the email address you submitted a game with and we'll send a single-use 30-minute magic link.</p>
            <form class="abg__form" data-magic-form>
              <input class="abg__input" type="email" name="email" required placeholder="dev@yourstudio.com" />
              <button type="submit" class="abg__btn abg__btn--primary">Send Magic Sign-In Link →</button>
              <div data-magic-res></div>
            </form>
            <p style="margin:16px 0 0;font-size:13px;color:var(--abg-muted)">New developer? <a class="abg__studio-link" href="/games/submit">Submit your first game (£5 admin fee) →</a></p>
          </section>
        </div>
      `;
      root.querySelector('[data-magic-form]')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const resEl = root.querySelector('[data-magic-res]');
        const email = new FormData(e.currentTarget).get('email');
        try {
          const r = await apiJson('/api/games/auth/request', { method: 'POST', body: JSON.stringify({ email }) });
          resEl.innerHTML = `<div class="abg__alert">${esc(r.message)}</div>`;
        } catch (err) {
          resEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
      return;
    }

    const { studio, games } = me;
    root.innerHTML = `
      <div class="container">
        <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>Developer Portal</span></nav>
        ${paidBanner}
        <header class="abg__hero">
          <div>
            <p class="abg__eyebrow">${studio.trustLevel === 'TRUSTED' ? '✓ Trusted Studio' : 'Studio Account'} · ${esc(studio.email)}</p>
            <h1>${esc(studio.studioName)}</h1>
            <p class="abg__sub">Edit your showcase pages, upload cover art &amp; screenshots to Cloudflare R2, and manage AES-256 encrypted build links.</p>
          </div>
          <div class="abg__actions">
            <a class="abg__btn abg__btn--primary" href="/games/submit">+ Submit Another Game (£5 Admin Fee)</a>
            <button type="button" class="abg__btn" data-logout>Sign Out</button>
          </div>
        </header>

        ${games.length ? games.map((g) => `
          <section class="abg__box" data-game-box="${esc(g.id)}">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px">
              <div>
                <span class="abg__status abg__status--${esc(g.status)}">${esc(g.status)}</span>
                <span style="margin-left:8px;font-size:12.5px;color:var(--abg-muted)">Payment: <strong>${esc(g.paymentStatus)}</strong> · ⬇ ${Number(g.downloadsTotal || 0).toLocaleString()} downloads</span>
                <h2 style="margin:6px 0 0">${esc(g.title)}</h2>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                ${g.paymentStatus !== 'PAID' ? `<button type="button" class="abg__btn abg__btn--primary" data-pay-draft="${esc(g.id)}">🔒 Pay £5.00 Admin Fee →</button>` : ''}
                ${g.status === 'CHANGES_NEEDED' && g.paymentStatus === 'PAID' ? `<button type="button" class="abg__btn abg__btn--primary" data-resubmit="${esc(g.id)}">↻ Resubmit for Review</button>` : ''}
                ${g.status === 'LIVE' ? `<a class="abg__btn" href="/games/${encodeURIComponent(studio.studioSlug)}/${encodeURIComponent(g.slug)}">View Public Page →</a>` : ''}
              </div>
            </div>

            ${(g.reviewNotes || []).length ? `<div class="abg__alert abg__alert--err"><strong>Reviewer notes:</strong> ${g.reviewNotes.map((n) => esc(n.note)).join(' · ')}</div>` : ''}

            <div class="abg__form-grid">
              <div>
                <h3>Cover &amp; Screenshots (R2)</h3>
                <div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
                  ${g.coverUrl ? `<img src="${esc(g.coverUrl)}" alt="" style="width:120px;height:68px;object-fit:cover;border-radius:8px;border:1px solid var(--abg-line)" />` : '<span style="color:var(--abg-muted);font-size:13px">No cover uploaded yet</span>'}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
                  <label class="abg__btn" style="cursor:pointer">Upload Cover <input type="file" accept="image/*" hidden data-upload="${esc(g.id)}" data-kind="cover" /></label>
                  <label class="abg__btn" style="cursor:pointer">+ Add Screenshot (${(g.screenshots || []).length}/12) <input type="file" accept="image/*" hidden data-upload="${esc(g.id)}" data-kind="screenshot" /></label>
                </div>

                <h3>Encrypted External Build Links</h3>
                ${(g.buildLinks || []).map((bl) => `
                  <div class="abg__dl-card" style="padding:9px 11px">
                    <strong>${esc(PLATFORM_LABELS[bl.platform] || bl.platform)}</strong> · ${esc(bl.host)} · ${fmtBytes(bl.sizeBytes)} · <span style="color:#86efac">${esc(bl.scanStatus)}</span>
                  </div>`).join('') || '<p style="font-size:13px;color:var(--abg-muted)">No build links attached yet.</p>'}
                <form class="abg__form" style="margin-top:10px" data-bl-form="${esc(g.id)}">
                  <div class="abg__form-grid">
                    <select class="abg__select" name="platform">${PLATFORMS.map((p) => `<option value="${p}">${PLATFORM_LABELS[p]}</option>`).join('')}</select>
                    <input class="abg__input" type="url" name="url" required placeholder="https://github.com/.../build.zip" />
                  </div>
                  <button type="submit" class="abg__btn">Encrypt &amp; Save Build Link</button>
                </form>
              </div>

              <form class="abg__form" data-edit-form="${esc(g.id)}">
                <h3>Edit Listing Details</h3>
                <label class="abg__field">Title <input class="abg__input" name="title" value="${esc(g.title)}" required /></label>
                <label class="abg__field">Pitch <input class="abg__input" name="pitch" value="${esc(g.pitch)}" required maxlength="140" /></label>
                <div class="abg__form-grid">
                  <label class="abg__field">Genre
                    <select class="abg__select" name="genre">
                      ${GENRES.map((gn) => `<option value="${esc(gn)}" ${gn === g.genre ? 'selected' : ''}>${esc(gn)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="abg__field">Release Status
                    <select class="abg__select" name="releaseStatus">
                      ${RELEASE_STATUSES.map((rs) => `<option value="${rs}" ${rs === g.releaseStatus ? 'selected' : ''}>${RELEASE_LABELS[rs]}</option>`).join('')}
                    </select>
                  </label>
                </div>
                <div class="abg__form-grid">
                  <label class="abg__field">Version <input class="abg__input" name="version" value="${esc(g.version)}" /></label>
                  <label class="abg__field">Engine <input class="abg__input" name="engine" value="${esc(g.engine)}" /></label>
                </div>
                <label class="abg__field">System Requirements <input class="abg__input" name="sysReqs" value="${esc(g.sysReqs)}" /></label>
                <label class="abg__field">Description (Markdown) <textarea class="abg__textarea" name="description">${esc(g.description)}</textarea></label>
                <button type="submit" class="abg__btn abg__btn--primary">Save Changes</button>
                <div data-edit-msg="${esc(g.id)}"></div>
              </form>
            </div>
          </section>
        `).join('') : '<div class="abg__box"><p>No games submitted yet.</p><a class="abg__btn abg__btn--primary" href="/games/submit">Submit your first game (£5 admin fee) →</a></div>'}
      </div>
    `;

    root.querySelector('[data-logout]')?.addEventListener('click', async () => {
      await apiJson('/api/games/auth/logout', { method: 'POST' }).catch(() => {});
      loadPortal();
    });

    root.querySelectorAll('[data-upload]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const gid = input.dataset.upload;
        const kind = input.dataset.kind;
        const msgEl = root.querySelector(`[data-edit-msg="${gid}"]`);
        try {
          const bytes = await file.arrayBuffer();
          await apiJson(`/api/games/manage/${encodeURIComponent(gid)}/media?kind=${kind}`, {
            method: 'POST',
            headers: { 'Content-Type': file.type || 'image/webp' },
            body: bytes,
          });
          loadPortal();
        } catch (err) {
          if (msgEl) msgEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
    });

    root.querySelectorAll('[data-bl-form]').forEach((f) => {
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const gid = f.dataset.blForm;
        const fd = new FormData(f);
        const msgEl = root.querySelector(`[data-edit-msg="${gid}"]`);
        try {
          await apiJson(`/api/games/manage/${encodeURIComponent(gid)}/build-link`, {
            method: 'POST',
            body: JSON.stringify({ platform: fd.get('platform'), url: fd.get('url') }),
          });
          loadPortal();
        } catch (err) {
          if (msgEl) msgEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
    });

    root.querySelectorAll('[data-resubmit]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const gid = btn.dataset.resubmit;
        const msgEl = root.querySelector(`[data-edit-msg="${gid}"]`);
        try {
          await apiJson(`/api/games/manage/${encodeURIComponent(gid)}/resubmit`, { method: 'POST' });
          loadPortal();
        } catch (err) {
          if (msgEl) msgEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
    });

    root.querySelectorAll('[data-pay-draft]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const gid = btn.dataset.payDraft;
        const msgEl = root.querySelector(`[data-edit-msg="${gid}"]`);
        try {
          const r = await apiJson(`/api/games/manage/${encodeURIComponent(gid)}/pay`, { method: 'POST' });
          if (r.checkoutUrl) window.location.href = r.checkoutUrl;
          else loadPortal();
        } catch (err) {
          if (msgEl) msgEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
    });

    root.querySelectorAll('[data-edit-form]').forEach((f) => {
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const gid = f.dataset.editForm;
        const fd = new FormData(f);
        const msgEl = root.querySelector(`[data-edit-msg="${gid}"]`);
        try {
          await apiJson(`/api/games/manage/${encodeURIComponent(gid)}`, {
            method: 'PUT',
            body: JSON.stringify({
              title: fd.get('title'),
              pitch: fd.get('pitch'),
              genre: fd.get('genre'),
              releaseStatus: fd.get('releaseStatus'),
              version: fd.get('version'),
              engine: fd.get('engine'),
              sysReqs: fd.get('sysReqs'),
              description: fd.get('description'),
            }),
          });
          if (msgEl) msgEl.innerHTML = '<div class="abg__alert">Saved!</div>';
        } catch (err) {
          if (msgEl) msgEl.innerHTML = `<div class="abg__alert abg__alert--err">${esc(err.message)}</div>`;
        }
      });
    });
  };

  loadPortal();
}

/* ============================================================================
 * 7. ADMIN REVIEW QUEUE (/games/admin)
 * ========================================================================== */
function renderAdmin(root) {
  document.title = 'Games Review Queue — Asset Bench Admin';
  const STORAGE_ADMIN = 'ab_games_admin_key';
  let adminKey = '';
  try { adminKey = sessionStorage.getItem(STORAGE_ADMIN) || ''; } catch { /* ignore */ }

  const drawLogin = (errMsg = '') => {
    root.innerHTML = `
      <div class="container" style="max-width:520px">
        <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>Admin Review</span></nav>
        <section class="abg__box">
          <p class="abg__eyebrow">Moderation &amp; Trust</p>
          <h1>Admin Review Queue</h1>
          <p style="color:var(--abg-muted);margin:0 0 14px">Enter your Asset Bench Admin Key (<code>API_ADMIN_KEY</code>) to review £5 admin-fee game submissions and manage studio trust levels.</p>
          ${errMsg ? `<div class="abg__alert abg__alert--err">${esc(errMsg)}</div>` : ''}
          <form class="abg__form" data-admin-auth>
            <input class="abg__input" type="password" name="key" required placeholder="API_ADMIN_KEY" />
            <button type="submit" class="abg__btn abg__btn--primary">Unlock Review Queue →</button>
          </form>
        </section>
      </div>
    `;
    root.querySelector('[data-admin-auth]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      adminKey = String(new FormData(e.currentTarget).get('key') || '').trim();
      try { sessionStorage.setItem(STORAGE_ADMIN, adminKey); } catch { /* ignore */ }
      loadQueue();
    });
  };

  const loadQueue = async () => {
    if (!adminKey) { drawLogin(); return; }
    try {
      const data = await apiJson('/api/games/admin/queue', {
        headers: { Authorization: `Bearer ${adminKey}` },
      });
      root.innerHTML = `
        <div class="container">
          <nav class="abg__crumbs"><a href="/games">← Indie Games</a><span>›</span><span>Admin Review Queue</span></nav>
          <header class="abg__hero">
            <div>
              <p class="abg__eyebrow">Moderation Queue</p>
              <h1>Asset Bench Games Admin</h1>
              <p class="abg__sub">${data.games.length} total games · ${data.games.filter((g) => g.status === 'IN_REVIEW').length} awaiting review · ${data.reports.length} open reports</p>
            </div>
            <div class="abg__actions">
              <button type="button" class="abg__btn" data-admin-refresh>Refresh</button>
              <button type="button" class="abg__btn" data-admin-lock>Lock</button>
            </div>
          </header>

          <section class="abg__box">
            <h2>Submitted Games</h2>
            ${data.games.map((g) => `
              <div class="abg__dl-card">
                <div class="abg__dl-top">
                  <div>
                    <span class="abg__status abg__status--${esc(g.status)}">${esc(g.status)}</span>
                    <strong style="margin-left:8px;font-size:16px">${esc(g.title)}</strong>
                    <span style="margin-left:8px;color:var(--abg-muted);font-size:13px">by ${esc(g.studio?.studioName || 'Unknown')} (${esc(g.studio?.trustLevel || 'NEW')}) · Payment: ${esc(g.paymentStatus)}</span>
                  </div>
                  <span>⬇ ${Number(g.downloadsTotal || 0).toLocaleString()}</span>
                </div>
                <p style="margin:6px 0 10px;color:var(--abg-muted);font-size:13.5px">${esc(g.pitch)}</p>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
                  <input class="abg__input" style="flex:1 1 220px;min-height:34px" placeholder="Optional reviewer note…" data-note="${esc(g.id)}" />
                  <button type="button" class="abg__btn abg__btn--primary" style="min-height:34px" data-dec="APPROVE" data-gid="${esc(g.id)}">✓ Approve Live</button>
                  <button type="button" class="abg__btn" style="min-height:34px" data-dec="CHANGES_NEEDED" data-gid="${esc(g.id)}">Request Changes</button>
                  <button type="button" class="abg__btn abg__btn--danger" style="min-height:34px" data-dec="REJECT" data-gid="${esc(g.id)}">Reject</button>
                  <button type="button" class="abg__btn abg__btn--danger" style="min-height:34px" data-dec="DMCA_TAKEDOWN" data-gid="${esc(g.id)}">Takedown</button>
                </div>
              </div>
            `).join('')}
          </section>

          <section class="abg__box">
            <h2>Studios &amp; Trust Levels</h2>
            ${data.studios.map((s) => `
              <div class="abg__dl-card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
                <div>
                  <strong>${esc(s.studioName)}</strong> <span style="color:var(--abg-muted);font-size:13px">(${esc(s.email)}) · Trust: <strong>${s.banned ? 'BANNED' : esc(s.trustLevel)}</strong></span>
                </div>
                <div style="display:flex;gap:8px">
                  <button type="button" class="abg__btn" style="min-height:32px" data-trust="TRUSTED" data-sid="${esc(s.id)}">Mark Trusted</button>
                  <button type="button" class="abg__btn" style="min-height:32px" data-trust="NEW" data-sid="${esc(s.id)}">Set New</button>
                  <button type="button" class="abg__btn abg__btn--danger" style="min-height:32px" data-trust="BANNED" data-sid="${esc(s.id)}">Ban</button>
                </div>
              </div>
            `).join('')}
          </section>

          ${data.reports.length ? `
            <section class="abg__box">
              <h2>Player Reports (${data.reports.filter((r) => r.status !== 'RESOLVED').length} open / ${data.reports.length} total)</h2>
              ${data.reports.map((r) => `
                <div class="abg__dl-card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
                  <div>
                    <span class="abg__status ${r.status === 'RESOLVED' ? 'abg__status--LIVE' : 'abg__status--IN_REVIEW'}">${esc(r.status || 'OPEN')}</span>
                    <strong style="margin-left:8px">${esc(r.reason)}</strong> on <strong>${esc(r.gameTitle)}</strong> · <span style="color:var(--abg-muted)">${esc(r.createdAt)}</span>
                    <p style="margin:6px 0 0;color:var(--abg-muted)">${esc(r.details)}</p>
                  </div>
                  ${r.status !== 'RESOLVED' ? `<button type="button" class="abg__btn" style="min-height:32px" data-resolve-rep="${esc(r.id)}">✓ Mark Resolved</button>` : ''}
                </div>`).join('')}
            </section>` : ''}
        </div>
      `;

      root.querySelector('[data-admin-refresh]')?.addEventListener('click', loadQueue);
      root.querySelector('[data-admin-lock]')?.addEventListener('click', () => {
        adminKey = '';
        try { sessionStorage.removeItem(STORAGE_ADMIN); } catch { /* ignore */ }
        drawLogin();
      });
      root.querySelectorAll('[data-dec]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const gameId = btn.dataset.gid;
          const decision = btn.dataset.dec;
          const note = root.querySelector(`[data-note="${gameId}"]`)?.value || '';
          await apiJson('/api/games/admin/decision', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminKey}` },
            body: JSON.stringify({ gameId, decision, note }),
          });
          loadQueue();
        });
      });
      root.querySelectorAll('[data-trust]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await apiJson('/api/games/admin/studio-trust', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminKey}` },
            body: JSON.stringify({ studioId: btn.dataset.sid, trustLevel: btn.dataset.trust }),
          });
          loadQueue();
        });
      });
      root.querySelectorAll('[data-resolve-rep]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await apiJson('/api/games/admin/report-resolve', {
            method: 'POST',
            headers: { Authorization: `Bearer ${adminKey}` },
            body: JSON.stringify({ reportId: btn.dataset.resolveRep }),
          });
          loadQueue();
        });
      });
    } catch (err) {
      drawLogin(err.message);
    }
  };

  loadQueue();
}

/* ============================================================================
 * ROUTER ENTRY POINT
 * ========================================================================== */
export function render(container, params = {}) {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'abg';
  container.appendChild(root);

  const sub = String(params.sub || '').trim();
  const studioSlug = String(params.studioSlug || '').trim();
  const gameSlug = String(params.gameSlug || '').trim();

  let cleanup = null;
  if (sub === 'submit') renderSubmit(root);
  else if (sub === 'manage') renderManage(root);
  else if (sub === 'admin') renderAdmin(root);
  else if (sub === 'magic') renderMagicAuth(root);
  else if (studioSlug && gameSlug) renderGameDetail(root, studioSlug, gameSlug);
  else if (studioSlug) renderStudio(root, studioSlug);
  else cleanup = renderCatalog(root);

  return () => {
    if (typeof cleanup === 'function') cleanup();
  };
}
