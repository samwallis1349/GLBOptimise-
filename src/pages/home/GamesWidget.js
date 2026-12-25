import './gamesWidget.css';
import { CURATED_GAMES, GAME_CHOOSER_MOODS } from '../games/royaltyFreeCatalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const PLAT_SHORT = {
  WINDOWS: 'Win',
  MACOS: 'Mac',
  LINUX: 'Linux',
  ANDROID: 'Android',
  WEB: 'Web',
};

/**
 * Interactive Indie Games Showcase Banner & Chooser Widget Gadget for the homepage.
 * Displays a live rotating splash of royalty-free & indie releases with quick mood tabs,
 * a Random Pick spinner, clickable mini-tiles, and 1-click links to /games & /games/submit.
 */
export function GamesWidget() {
  const section = document.createElement('section');
  section.className = 'home-games-widget container';
  section.setAttribute('aria-label', 'Free Indie Games Showcase');

  section.innerHTML = `
    <div class="hgw__shell">
      <div class="hgw__top">
        <div class="hgw__title-wrap">
          <span class="hgw__eyebrow">🎮 Indie Games Showcase</span>
          <h2>Play Royalty-Free &amp; Indie Games Free</h2>
        </div>
        <div class="hgw__top-actions">
          <button type="button" class="hgw__btn" data-hgw-random>🎲 Random Pick</button>
          <button type="button" class="hgw__btn" data-hgw-prev aria-label="Previous game">◀</button>
          <button type="button" class="hgw__btn" data-hgw-next aria-label="Next game">▶</button>
          <a class="hgw__btn" href="/games">Browse All →</a>
          <a class="hgw__btn hgw__btn--primary" href="/games/submit">+ Submit (£5 Admin Fee)</a>
        </div>
      </div>

      <div class="hgw__body">
        <div class="hgw__stage" data-hgw-stage></div>
        <div class="hgw__deck">
          <div class="hgw__moods" data-hgw-moods role="tablist" aria-label="Filter showcase games"></div>
          <div class="hgw__tiles" data-hgw-tiles></div>
          <div class="hgw__deck-foot">
            <span>Zero player accounts · Verified external builds · £5 one-off dev admin fee</span>
            <a href="/games" style="color:var(--hgw-accent);font-weight:700;text-decoration:none">Open Full Arcade →</a>
          </div>
        </div>
      </div>
    </div>
  `;

  const stageEl = section.querySelector('[data-hgw-stage]');
  const moodsEl = section.querySelector('[data-hgw-moods]');
  const tilesEl = section.querySelector('[data-hgw-tiles]');

  let games = [...CURATED_GAMES];
  let moodId = 'all';
  let activeSlug = games[0]?.slug || '';
  let hovered = false;
  let timer = null;

  const gameHref = (g) => `/games/${encodeURIComponent(g.studio?.studioSlug || 'studio')}/${encodeURIComponent(g.slug)}`;

  function filtered() {
    const mood = GAME_CHOOSER_MOODS.find((m) => m.id === moodId) || GAME_CHOOSER_MOODS[0];
    const list = games.filter(mood.match);
    return list.length ? list : games;
  }

  function currentGame() {
    const list = filtered();
    return list.find((g) => g.slug === activeSlug) || list[0];
  }

  function renderStage() {
    const g = currentGame();
    if (!g) return;
    activeSlug = g.slug;
    const href = gameHref(g);
    const plats = (g.platforms || []).map((p) => PLAT_SHORT[p] || p).join(' · ');
    stageEl.innerHTML = `
      ${g.coverUrl ? `<img class="hgw__stage-img" src="${esc(g.coverUrl)}" alt="${esc(g.title)}" loading="lazy" />` : ''}
      <div class="hgw__stage-scrim"></div>
      <div class="hgw__stage-badges">
        <span class="hgw__pill">${esc(g.genre || 'Indie')} · ${esc(g.engine || 'Native')}</span>
        <span class="hgw__pill hgw__pill--green">🔓 ${esc(g.license || 'Free Download')}</span>
      </div>
      <div class="hgw__stage-info">
        <h3>${esc(g.title)}</h3>
        <p>${esc(g.pitch)}</p>
        <div class="hgw__stage-foot">
          <div class="hgw__stage-left">
            <span class="hgw__price-tag" aria-label="Price: Free">Free</span>
            <span class="hgw__stage-meta">${esc(plats)} · ⬇ ${Number(g.downloadsTotal || 0).toLocaleString()}</span>
          </div>
          <a class="hgw__btn hgw__btn--primary" href="${href}">⬇ View &amp; Download Free →</a>
        </div>
      </div>
    `;
  }

  function renderMoods() {
    moodsEl.innerHTML = GAME_CHOOSER_MOODS.slice(0, 5).map((m) => `
      <button type="button" role="tab" aria-selected="${m.id === moodId}" class="hgw__mood ${m.id === moodId ? 'is-active' : ''}" data-m="${m.id}">
        <span>${m.icon}</span><span>${esc(m.label)}</span>
      </button>
    `).join('');
    moodsEl.querySelectorAll('[data-m]').forEach((btn) => {
      btn.addEventListener('click', () => {
        moodId = btn.dataset.m || 'all';
        const list = filtered();
        if (list.length && !list.some((g) => g.slug === activeSlug)) {
          activeSlug = list[0].slug;
        }
        renderMoods();
        renderTiles();
        renderStage();
      });
    });
  }

  function renderTiles() {
    const list = filtered().slice(0, 6);
    tilesEl.innerHTML = list.map((g) => `
      <button type="button" class="hgw__tile ${g.slug === activeSlug ? 'is-active' : ''}" data-slug="${esc(g.slug)}" title="${esc(g.title)} — ${esc(g.genre)}">
        ${g.coverUrl ? `<img src="${esc(g.coverUrl)}" alt="${esc(g.title)}" loading="lazy" />` : ''}
        <span class="hgw__tile-price" aria-label="Price: Free">Free</span>
        <span class="hgw__tile-meta">
          <span class="hgw__tile-title">${esc(g.title)}</span>
          <span class="hgw__tile-sub">${esc(g.genre)} · ${esc(g.engine || 'Free')}</span>
        </span>
      </button>
    `).join('');
    tilesEl.querySelectorAll('[data-slug]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSlug = btn.dataset.slug || '';
        renderTiles();
        renderStage();
      });
    });
  }

  function step(delta) {
    const list = filtered();
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex((g) => g.slug === activeSlug));
    const next = list[(idx + delta + list.length) % list.length];
    activeSlug = next.slug;
    renderTiles();
    renderStage();
  }

  section.querySelector('[data-hgw-prev]')?.addEventListener('click', () => step(-1));
  section.querySelector('[data-hgw-next]')?.addEventListener('click', () => step(1));
  section.querySelector('[data-hgw-random]')?.addEventListener('click', () => {
    const list = filtered();
    if (list.length <= 1) return;
    const others = list.filter((g) => g.slug !== activeSlug);
    activeSlug = others[Math.floor(Math.random() * others.length)].slug;
    renderTiles();
    renderStage();
  });

  section.addEventListener('mouseenter', () => { hovered = true; });
  section.addEventListener('mouseleave', () => { hovered = false; });

  function mount() {
    renderMoods();
    renderTiles();
    renderStage();

    // Hydrate from live /api/games if available
    fetch('/api/games')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.games?.length) {
          games = d.games;
          renderTiles();
          renderStage();
        }
      })
      .catch(() => {});

    timer = setInterval(() => {
      if (!hovered) step(1);
    }, 6000);

    return () => {
      if (timer) clearInterval(timer);
    };
  }

  return { element: section, mount };
}
