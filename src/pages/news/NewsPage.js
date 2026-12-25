import './news.css';
import { navigate } from '../../app/router.js';
import {
  CATEGORY_MAP,
  LEGACY_CATEGORY_SLUGS,
  NEWS_CATEGORIES,
  SEED_NEWS_ARTICLES,
  isArticlePublished,
  normalizeNewsCategorySlug,
  sortArticlesDesc,
  toEditorialFull,
  toPublicSummary,
} from '../../shared/news/seedNews.js';

const PRESET_IMAGES = [
  { label: 'Neural Rendering Workstation', url: '/news/images/hero-neural-rendering.webp' },
  { label: 'Three.js Volumetric Worlds', url: '/news/images/hero-threejs-worlds.webp' },
  { label: 'Game Engine Volumetric Canyon', url: '/news/images/feature-game-engine.webp' },
  { label: '3D Sculpting & Retopology', url: '/news/images/feature-3d-sculpting.webp' },
  { label: 'Indie Studio Desk', url: '/news/images/feature-indie-studio.webp' },
  { label: 'Digital Art Obsidian & Brass', url: '/news/images/feature-digital-art.webp' },
];

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso) {
  const d = new Date(iso || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtShortAgo(iso) {
  const diff = Math.max(0, Date.now() - Date.parse(iso || ''));
  if (!Number.isFinite(diff)) return '';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d ago`;
  return fmtDate(iso);
}

function parseVideoEmbed(url) {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  const yt = raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,})/);
  if (yt) return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  const vim = raw.match(/vimeo\.com\/(\d+)/);
  if (vim) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vim[1]}` };
  if (/\.(mp4|webm)(\?.*)?$/i.test(raw)) return { kind: 'video', src: raw };
  return { kind: 'link', src: raw };
}

function seedPublishedSummaries() {
  const origin = typeof location !== 'undefined' ? location.origin : 'https://www.assetbench.co.uk';
  return sortArticlesDesc(SEED_NEWS_ARTICLES.filter((a) => isArticlePublished(a))).map((a) => toPublicSummary(a, origin));
}

function seedEditorialBySlug(slug) {
  const origin = typeof location !== 'undefined' ? location.origin : 'https://www.assetbench.co.uk';
  const pub = sortArticlesDesc(SEED_NEWS_ARTICLES.filter((a) => isArticlePublished(a)));
  const found = pub.find((a) => a.slug.toLowerCase() === String(slug || '').toLowerCase());
  return found ? toEditorialFull(found, pub, origin) : null;
}

async function fetchLiveSummaries() {
  try {
    const res = await fetch('/api/news?limit=100', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.data) && data.data.length > 0) return data.data;
    }
  } catch {
    /* local offline fallback */
  }
  return seedPublishedSummaries();
}

async function fetchLiveArticle(slug) {
  try {
    const res = await fetch(`/api/news/${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const json = await res.json();
      if (json?.data) return json.data;
    }
  } catch {
    /* local offline fallback */
  }
  return seedEditorialBySlug(slug);
}

const ICONS = {
  cube: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3L4 7.5v9L12 21l8-4.5v-9L12 3z" stroke-linejoin="round"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke-linejoin="round"/></svg>',
  search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  rss: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.2" fill="currentColor"/></svg>',
  code: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
  lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  arrowRight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
  arrowUpRight: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>',
  arrowLeft: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>',
  chevLeft: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m15 18-6-6 6-6"/></svg>',
  chevRight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m9 18 6-6-6-6"/></svg>',
  play: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  pause: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
};

// Keep Desk auth token in memory only during this session
let deskToken = '';

/**
 * Renders the AssetBench Newsroom page across all /news/* views:
 *   - /news             -> Latest front page (Ticker + Rotating Hero + Editorial Grid)
 *   - /news/assetbench  -> Official AssetBench Updates & Tooling Releases
 *   - /news/api-docs    -> Public News API v1 & RSS 2.0 Documentation
 *   - /news/desk        -> Private Publishing Desk CMS (owner key protected)
 *   - /news/:slug       -> Full editorial article reader
 */
export async function render(container, params = {}) {
  const path = location.pathname.replace(/\/+$/, '') || '/news';
  const queryParams = new URLSearchParams(location.search);
  let view = 'latest';
  let slug = params?.slug || '';
  let initialCategory = 'all';

  if (path === '/news/assetbench') {
    view = 'assetbench';
  } else if (path === '/news/api-docs') {
    view = 'api-docs';
  } else if (path === '/news/desk') {
    view = 'desk';
  } else if (params?.category || path.startsWith('/news/category/')) {
    view = 'latest';
    const rawCat = decodeURIComponent(params?.category || path.slice('/news/category/'.length)).toLowerCase();
    const canonical = normalizeNewsCategorySlug(rawCat);
    if (canonical) {
      initialCategory = canonical;
      if (LEGACY_CATEGORY_SLUGS[rawCat]) {
        history.replaceState(null, '', `/news/category/${canonical}${location.search}`);
      }
    }
  } else if (slug || (path.startsWith('/news/') && path !== '/news')) {
    const rawSlug = decodeURIComponent(slug || path.slice('/news/'.length));
    const legacyTarget = LEGACY_CATEGORY_SLUGS[rawSlug.toLowerCase()];
    if (legacyTarget) {
      view = 'latest';
      initialCategory = legacyTarget;
      history.replaceState(null, '', `/news/category/${legacyTarget}${location.search}`);
    } else {
      view = 'article';
      slug = rawSlug;
    }
  } else {
    const qCat = (queryParams.get('category') || queryParams.get('cat') || '').trim().toLowerCase();
    const canonical = normalizeNewsCategorySlug(qCat);
    if (canonical) {
      initialCategory = canonical;
      if (LEGACY_CATEGORY_SLUGS[qCat]) {
        const nextUrl = new URL(location.href);
        if (nextUrl.searchParams.has('category')) nextUrl.searchParams.set('category', canonical);
        if (nextUrl.searchParams.has('cat')) nextUrl.searchParams.set('cat', canonical);
        history.replaceState(null, '', `${nextUrl.pathname}${nextUrl.search}`);
      }
    }
  }

  const state = {
    view,
    slug,
    articles: seedPublishedSummaries(),
    activeCategory: initialCategory,
    heroIndex: 0,
    heroPaused: false,
    tickerPaused: false,
    tickerSlow: false,
    tickerManual: null,
    searchOpen: false,
    searchQuery: '',
    article: view === 'article' ? seedEditorialBySlug(slug) : null,
    deskArticles: [],
    deskError: '',
    deskNotice: '',
    editingId: null,
  };

  container.innerHTML = `<div class="abn-page" id="abn-root"></div>`;
  const root = container.querySelector('#abn-root');

  let heroTimer = null;
  let scrollHandler = null;
  let keyHandler = null;
  let destroyed = false;

  const stopTimers = () => {
    if (heroTimer) {
      clearInterval(heroTimer);
      heroTimer = null;
    }
    if (scrollHandler) {
      window.removeEventListener('scroll', scrollHandler);
      scrollHandler = null;
    }
  };

  const featuredList = () => {
    const f = state.articles.filter((a) => a.featured);
    return (f.length ? f : state.articles).slice(0, 5);
  };

  const breakingList = () => {
    const b = state.articles.filter((a) => a.breaking);
    return (b.length ? b : state.articles).slice(0, 12);
  };

  const renderHeader = () => `
    <header class="abn-header">
      <div class="abn-wrap">
        <div class="abn-header__bar">
          <div class="abn-brand-row">
            <button type="button" class="abn-brand-btn" data-go="/news">
              <span class="abn-cube" aria-hidden="true">${ICONS.cube}</span>
              <span class="abn-brand-title">AssetBench <span>Newsroom</span></span>
            </button>
            <span class="abn-slash" aria-hidden="true">/</span>
            <p class="abn-tagline">Technology, creativity and the future of game development.</p>
          </div>

          <div class="abn-header__controls">
            <nav class="abn-tabs" aria-label="Newsroom views">
              <button type="button" class="abn-tab${state.view === 'latest' ? ' is-active' : ''}" data-go="/news">Latest</button>
              <button type="button" class="abn-tab${state.view === 'assetbench' ? ' is-active' : ''}" data-go="/news/assetbench">AssetBench</button>
            </nav>

            <div class="abn-utils">
              <button type="button" class="abn-util-btn" data-open-search aria-label="Search Newsroom">
                ${ICONS.search}<span>Search</span>
              </button>
              <a class="abn-util-btn abn-util-btn--icon" href="/news/rss.xml" target="_blank" rel="noopener noreferrer" title="RSS 2.0 Feed" aria-label="RSS 2.0 Feed">
                ${ICONS.rss}
              </a>
              <button type="button" class="abn-util-btn${state.view === 'api-docs' ? ' is-active' : ''}" data-go="/news/api-docs" title="Public News API">
                ${ICONS.code}<span>API</span>
              </button>
              <button type="button" class="abn-util-btn${state.view === 'desk' ? ' is-active' : ''}" data-go="/news/desk" title="Publishing Desk">
                ${ICONS.lock}<span>Desk</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  `;

  const renderTicker = () => {
    const items = breakingList();
    if (!items.length) return '';
    const focused = state.tickerManual !== null ? items[state.tickerManual % items.length] : null;
    const doubled = [...items, ...items];

    return `
      <section class="abn-ticker-sec" aria-label="Breaking and latest news wire">
        <div class="abn-wrap">
          <div class="abn-ticker">
            <div class="abn-ticker__badge">Latest Wire</div>
            <div class="abn-ticker__viewport">
              ${
                focused
                  ? `<div class="abn-ticker__focus">
                      <span class="abn-ticker__cat">${esc(focused.category.shortName)}</span>
                      <span class="abn-ticker__sep">·</span>
                      <button type="button" class="abn-ticker__focus-btn" data-article="${esc(focused.slug)}">${esc(focused.title)}</button>
                      <span class="abn-ticker__ago">${esc(fmtShortAgo(focused.publishedAt))}</span>
                    </div>`
                  : `<div class="abn-ticker__track${state.tickerPaused ? ' is-paused' : ''}${state.tickerSlow ? ' is-slow' : ''}">
                      ${doubled
                        .map(
                          (item) => `
                        <button type="button" class="abn-ticker__item" data-article="${esc(item.slug)}">
                          <span class="abn-ticker__cat">${esc(item.category.shortName)}</span>
                          <span class="abn-ticker__sep">/</span>
                          <span class="abn-ticker__title">${esc(item.title)}</span>
                          <span class="abn-ticker__ago">${esc(fmtShortAgo(item.publishedAt))}</span>
                        </button>
                        <span class="abn-ticker__sep" aria-hidden="true">·</span>`
                        )
                        .join('')}
                    </div>`
              }
            </div>
            <div class="abn-ticker__controls">
              <button type="button" class="abn-ticker__ctl" data-ticker="prev" aria-label="Previous headline" title="Previous">${ICONS.chevLeft}</button>
              <button type="button" class="abn-ticker__ctl" data-ticker="toggle" aria-label="${state.tickerPaused ? 'Resume' : 'Pause'}" title="${state.tickerPaused ? 'Resume' : 'Pause'}">${state.tickerPaused ? ICONS.play : ICONS.pause}</button>
              <button type="button" class="abn-ticker__ctl" data-ticker="next" aria-label="Next headline" title="Next">${ICONS.chevRight}</button>
              <button type="button" class="abn-ticker__ctl" data-ticker="speed" title="Toggle speed">${state.tickerSlow ? 'Slow' : 'Normal'}</button>
            </div>
          </div>
        </div>
      </section>
    `;
  };

  const renderHero = () => {
    const stories = featuredList();
    if (!stories.length) return '';
    const idx = state.heroIndex % stories.length;
    const cur = stories[idx];
    const stripStories = stories.slice(0, 3);

    return `
      <section class="abn-hero-sec" aria-label="Featured story">
        <div class="abn-wrap">
          <div class="abn-hero" id="abn-hero-box">
            <div class="abn-hero__media">
              <img class="abn-hero__img" src="${esc(cur.image.url)}" alt="${esc(cur.image.alt)}" width="1280" height="720" fetchpriority="high" />
            </div>
            <div class="abn-hero__scrim-v" aria-hidden="true"></div>
            <div class="abn-hero__scrim-h" aria-hidden="true"></div>

            <div class="abn-hero__content">
              <div class="abn-meta-line">
                <button type="button" class="abn-cat-link" data-cat="${esc(cur.category.slug)}">${esc(cur.category.name)}</button>
                <span class="abn-dot">·</span>
                <span>${esc(cur.author.name)}</span>
                <span class="abn-dot">·</span>
                <time datetime="${esc(cur.publishedAt)}">${esc(fmtDate(cur.publishedAt))}</time>
                <span class="abn-dot">·</span>
                <span>${cur.readTimeMinutes} min read</span>
                ${cur.isVideoFeature ? `<span class="abn-dot">·</span><span class="abn-video-tag">${ICONS.play} Video Feature</span>` : ''}
              </div>

              <h1 class="abn-hero__title">
                <button type="button" data-article="${esc(cur.slug)}">${esc(cur.title)}</button>
              </h1>

              <p class="abn-hero__deck">${esc(cur.subtitle || cur.summary)}</p>

              <div class="abn-hero__actions">
                <button type="button" class="abn-btn-primary" data-article="${esc(cur.slug)}">
                  <span>Read Story</span>${ICONS.arrowRight}
                </button>

                ${
                  stories.length > 1
                    ? `<div class="abn-hero__pager">
                        <span class="abn-hero__count">${String(idx + 1).padStart(2, '0')} / ${String(stories.length).padStart(2, '0')}</span>
                        <button type="button" class="abn-hero__arrow" data-hero="prev" aria-label="Previous featured story">${ICONS.chevLeft}</button>
                        <button type="button" class="abn-hero__arrow" data-hero="next" aria-label="Next featured story">${ICONS.chevRight}</button>
                      </div>`
                    : ''
                }
              </div>
            </div>

            ${
              stripStories.length > 1
                ? `<div class="abn-hero__strip">
                    ${stripStories
                      .map(
                        (st, i) => `
                      <button type="button" class="abn-hero__slot${i === idx ? ' is-active' : ''}" data-hero-idx="${i}">
                        <span class="abn-hero__slot-kicker">0${i + 1} · ${esc(st.category.shortName)}</span>
                        <span class="abn-hero__slot-title">${esc(st.title)}</span>
                      </button>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>
      </section>
    `;
  };

  const renderEditorialGrid = () => {
    const featuredPrimaryId = featuredList()[0]?.id;
    let pool = state.articles;
    if (state.activeCategory !== 'all') {
      pool = pool.filter((a) => a.category.slug === state.activeCategory);
    } else {
      const withoutLead = pool.filter((a) => a.id !== featuredPrimaryId);
      if (withoutLead.length >= 6) pool = withoutLead;
    }

    const lead = pool[0];
    const compact = pool.slice(1, 4);
    const medium = pool.slice(4, 7);
    const dispatches = pool.slice(7);

    return `
      <section class="abn-section" aria-label="Latest editorial stories">
        <div class="abn-wrap">
          <div class="abn-sec-head">
            <div>
              <span class="abn-sec-eyebrow">Latest Stories</span>
              <h2 class="abn-sec-title">Front Page &amp; Technical Dispatches</h2>
            </div>
            <span class="abn-sec-count">${pool.length} published</span>
          </div>

          <div class="abn-filter-row" role="tablist" aria-label="Filter stories by category">
            <button type="button" role="tab" aria-selected="${state.activeCategory === 'all'}" class="abn-pill${state.activeCategory === 'all' ? ' is-active' : ''}" data-filter-cat="all">All Stories</button>
            ${NEWS_CATEGORIES.map(
              (c) =>
                `<button type="button" role="tab" aria-selected="${state.activeCategory === c.slug}" class="abn-pill${state.activeCategory === c.slug ? ' is-active' : ''}" data-filter-cat="${esc(c.slug)}">${esc(c.shortName)}</button>`
            ).join('')}
          </div>

          ${
            !pool.length
              ? state.activeCategory === 'releases'
                ? `<div class="abn-panel-card" style="text-align:center;padding:42px;">
                    <p style="margin:0;font-size:18px;font-weight:700;">New releases from AssetBench developers will appear here.</p>
                  </div>`
                : `<div class="abn-panel-card" style="text-align:center;padding:42px;">
                    <p style="margin:0;font-size:18px;font-weight:700;">No stories in this category yet.</p>
                    <p style="margin:8px 0 0;color:var(--abn-muted);font-size:14px;">Switch category or publish a new dispatch from the Desk.</p>
                  </div>`
              : `
                <div class="abn-spread">
                  ${
                    lead
                      ? `<article class="abn-card">
                          <button type="button" class="abn-card__img-btn" data-article="${esc(lead.slug)}">
                            <img class="abn-card__img" src="${esc(lead.image.url)}" alt="${esc(lead.image.alt)}" loading="lazy" width="800" height="500" />
                            ${lead.isVideoFeature ? `<span class="abn-card__video-pill">${ICONS.play} Video Report</span>` : ''}
                          </button>
                          <div class="abn-card__body">
                            <div class="abn-meta-line">
                              <button type="button" class="abn-cat-link" data-cat="${esc(lead.category.slug)}">${esc(lead.category.name)}</button>
                              <span class="abn-dot">·</span>
                              <time datetime="${esc(lead.publishedAt)}">${esc(fmtDate(lead.publishedAt))}</time>
                              <span class="abn-dot">·</span>
                              <span>${lead.readTimeMinutes} min read</span>
                            </div>
                            <h3 class="abn-card__title"><button type="button" data-article="${esc(lead.slug)}">${esc(lead.title)}</button></h3>
                            <p class="abn-card__summary">${esc(lead.summary)}</p>
                            <div class="abn-card__foot">
                              <span>By ${esc(lead.author.name)}</span>
                              <button type="button" class="abn-read-link" data-article="${esc(lead.slug)}">Read article ${ICONS.arrowUpRight}</button>
                            </div>
                          </div>
                        </article>`
                      : ''
                  }

                  <div class="abn-stack">
                    ${compact
                      .map(
                        (st) => `
                      <article class="abn-compact">
                        <div class="abn-compact__body">
                          <div class="abn-meta-line" style="font-size:12px;">
                            <button type="button" class="abn-cat-link" data-cat="${esc(st.category.slug)}">${esc(st.category.shortName)}</button>
                            <span class="abn-dot">·</span>
                            <time datetime="${esc(st.publishedAt)}">${esc(fmtDate(st.publishedAt))}</time>
                            <span class="abn-dot">·</span>
                            <span>${st.readTimeMinutes} min</span>
                          </div>
                          <h3 class="abn-compact__title"><button type="button" data-article="${esc(st.slug)}">${esc(st.title)}</button></h3>
                          <p class="abn-compact__summary">${esc(st.summary)}</p>
                        </div>
                        <button type="button" class="abn-compact__thumb" data-article="${esc(st.slug)}" aria-label="${esc(st.title)}">
                          <img src="${esc(st.image.url)}" alt="${esc(st.image.alt)}" loading="lazy" width="220" height="164" />
                        </button>
                      </article>`
                      )
                      .join('')}
                  </div>
                </div>

                ${
                  medium.length
                    ? `<div class="abn-grid-3">
                        ${medium
                          .map(
                            (st) => `
                          <article class="abn-card">
                            <button type="button" class="abn-card__img-btn" data-article="${esc(st.slug)}">
                              <img class="abn-card__img" src="${esc(st.image.url)}" alt="${esc(st.image.alt)}" loading="lazy" width="600" height="375" />
                            </button>
                            <div class="abn-card__body" style="padding:18px 20px;">
                              <div class="abn-meta-line" style="font-size:12px;">
                                <button type="button" class="abn-cat-link" data-cat="${esc(st.category.slug)}">${esc(st.category.shortName)}</button>
                                <span class="abn-dot">·</span>
                                <time datetime="${esc(st.publishedAt)}">${esc(fmtDate(st.publishedAt))}</time>
                                <span class="abn-dot">·</span>
                                <span>${st.readTimeMinutes} min</span>
                              </div>
                              <h3 class="abn-card__title abn-card__title--md"><button type="button" data-article="${esc(st.slug)}">${esc(st.title)}</button></h3>
                              <p class="abn-card__summary" style="font-size:13.5px;">${esc(st.summary)}</p>
                              <div class="abn-card__foot">
                                <span>${esc(st.author.name)}</span>
                                <button type="button" class="abn-read-link" data-article="${esc(st.slug)}">Read ${ICONS.arrowUpRight}</button>
                              </div>
                            </div>
                          </article>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }

                ${
                  dispatches.length
                    ? `<div class="abn-dispatches">
                        ${dispatches
                          .map(
                            (st) => `
                          <div class="abn-dispatch-row">
                            <div>
                              <div class="abn-meta-line" style="font-size:12px;margin-bottom:4px;">
                                <button type="button" class="abn-cat-link" data-cat="${esc(st.category.slug)}">${esc(st.category.shortName)}</button>
                                <span class="abn-dot">·</span>
                                <time datetime="${esc(st.publishedAt)}">${esc(fmtDate(st.publishedAt))}</time>
                                <span class="abn-dot">·</span>
                                <span>${esc(st.author.name)}</span>
                              </div>
                              <button type="button" class="abn-dispatch-row__title" data-article="${esc(st.slug)}">${esc(st.title)}</button>
                            </div>
                            <button type="button" class="abn-read-link" data-article="${esc(st.slug)}">Read ${ICONS.arrowUpRight}</button>
                          </div>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              `
          }
        </div>
      </section>
    `;
  };

  const renderAssetBenchUpdates = () => {
    const abArticles = state.articles.filter((a) => a.category.slug === 'assetbench-updates');
    const lead = abArticles[0];
    const rest = abArticles.slice(1);

    return `
      <section class="abn-section" aria-label="AssetBench Updates">
        <div class="abn-wrap">
          <div class="abn-sec-head">
            <div>
              <span class="abn-sec-eyebrow">Workbench Labs · Official Dispatches</span>
              <h1 class="abn-sec-title">AssetBench Updates &amp; Tooling Releases</h1>
              <p style="margin:8px 0 0;color:var(--abn-muted);font-size:14.5px;max-width:680px;">
                Releases, local-first browser benchmarks, and pipeline updates across GLB Optimiser, Character Equipment Animator, Asset Arranger, Asset Report, and AssetBench.co.uk.
              </p>
            </div>
            <button type="button" class="abn-read-link" data-go="/news/api-docs">Public News API &amp; RSS ${ICONS.arrowUpRight}</button>
          </div>

          ${
            !lead
              ? `<div class="abn-panel-card" style="text-align:center;">No AssetBench updates published yet.</div>`
              : `
                <article class="abn-ab-lead">
                  <button type="button" class="abn-ab-lead__media" data-article="${esc(lead.slug)}">
                    <img src="${esc(lead.image.url)}" alt="${esc(lead.image.alt)}" width="800" height="480" />
                  </button>
                  <div class="abn-card__body" style="padding:28px 30px;justify-content:space-between;">
                    <div>
                      <div class="abn-meta-line">
                        <span class="abn-cat-link" style="cursor:default;">AssetBench</span>
                        <span class="abn-dot">·</span>
                        <time datetime="${esc(lead.publishedAt)}">${esc(fmtDate(lead.publishedAt))}</time>
                        <span class="abn-dot">·</span>
                        <span>${lead.readTimeMinutes} min read</span>
                      </div>
                      <h2 class="abn-card__title" style="margin-top:12px;"><button type="button" data-article="${esc(lead.slug)}">${esc(lead.title)}</button></h2>
                      <p class="abn-card__summary">${esc(lead.summary)}</p>
                    </div>
                    <div class="abn-card__foot">
                      <span>${esc(lead.author.name)}</span>
                      <button type="button" class="abn-read-link" data-article="${esc(lead.slug)}">Read update ${ICONS.arrowUpRight}</button>
                    </div>
                  </div>
                </article>

                ${
                  rest.length
                    ? `<div class="abn-grid-3">
                        ${rest
                          .map(
                            (st) => `
                          <article class="abn-card">
                            <button type="button" class="abn-card__img-btn" data-article="${esc(st.slug)}">
                              <img class="abn-card__img" src="${esc(st.image.url)}" alt="${esc(st.image.alt)}" loading="lazy" width="600" height="375" />
                            </button>
                            <div class="abn-card__body" style="padding:18px 20px;">
                              <div class="abn-meta-line" style="font-size:12px;">
                                <span class="abn-cat-link" style="cursor:default;">AssetBench</span>
                                <span class="abn-dot">·</span>
                                <time datetime="${esc(st.publishedAt)}">${esc(fmtDate(st.publishedAt))}</time>
                                <span class="abn-dot">·</span>
                                <span>${st.readTimeMinutes} min</span>
                              </div>
                              <h3 class="abn-card__title abn-card__title--md"><button type="button" data-article="${esc(st.slug)}">${esc(st.title)}</button></h3>
                              <p class="abn-card__summary" style="font-size:13.5px;">${esc(st.summary)}</p>
                              <div class="abn-card__foot">
                                <span>${esc(st.author.name)}</span>
                                <button type="button" class="abn-read-link" data-article="${esc(st.slug)}">Read ${ICONS.arrowUpRight}</button>
                              </div>
                            </div>
                          </article>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              `
          }
        </div>
      </section>
    `;
  };

  const renderBlocks = (blocks = []) =>
    blocks
      .map((b) => {
        if (b.type === 'paragraph') return `<p>${esc(b.text)}</p>`;
        if (b.type === 'heading') return b.level === 3 ? `<h3>${esc(b.text)}</h3>` : `<h2>${esc(b.text)}</h2>`;
        if (b.type === 'quote') {
          return `<figure class="abn-quote"><blockquote>“${esc(b.text)}”</blockquote>${
            b.attribution ? `<figcaption>— ${esc(b.attribution)}</figcaption>` : ''
          }</figure>`;
        }
        if (b.type === 'image') {
          return `<figure class="abn-article__hero-fig">
            <div class="abn-article__hero-box" style="aspect-ratio:16/10;"><img src="${esc(b.url)}" alt="${esc(b.alt || '')}" loading="lazy" /></div>
            ${b.caption ? `<figcaption class="abn-article__figcap">${esc(b.caption)}</figcaption>` : ''}
          </figure>`;
        }
        if (b.type === 'video') {
          const parsed = parseVideoEmbed(b.url);
          if (!parsed) return '';
          if (parsed.kind === 'iframe') {
            return `<figure class="abn-article__hero-fig"><div class="abn-article__hero-box"><iframe src="${esc(parsed.src)}" title="${esc(b.title || 'Video')}" style="width:100%;height:100%;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>${b.caption ? `<figcaption class="abn-article__figcap">${esc(b.caption)}</figcaption>` : ''}</figure>`;
          }
          if (parsed.kind === 'video') {
            return `<figure class="abn-article__hero-fig"><div class="abn-article__hero-box"><video controls src="${esc(parsed.src)}" style="width:100%;height:100%;background:#000;"></video></div>${b.caption ? `<figcaption class="abn-article__figcap">${esc(b.caption)}</figcaption>` : ''}</figure>`;
          }
          return `<aside class="abn-callout"><h4>Video Briefing</h4><p><a href="${esc(parsed.src)}" target="_blank" rel="noopener noreferrer" style="color:var(--abn-amber-bright);">${esc(b.title || parsed.src)}</a></p></aside>`;
        }
        if (b.type === 'code') {
          return `<figure class="abn-code"><div class="abn-code__head"><span>${esc(b.language || 'code')}</span><span>AssetBench Technical Excerpt</span></div><pre><code>${esc(b.code)}</code></pre>${b.caption ? `<figcaption class="abn-article__figcap" style="padding:8px 16px 12px;margin:0;border-top:1px solid var(--abn-border);">${esc(b.caption)}</figcaption>` : ''}</figure>`;
        }
        if (b.type === 'callout') {
          return `<aside class="abn-callout"><h4>${esc(b.title || 'Note')}</h4><p>${esc(b.text)}</p></aside>`;
        }
        return '';
      })
      .join('');

  const renderArticleView = () => {
    const a = state.article;
    if (!a) {
      return `
        <div class="abn-wrap" style="padding-top:48px;text-align:center;">
          <h1 class="abn-sec-title">Article not found</h1>
          <p style="color:var(--abn-muted);margin:10px 0 22px;">This dispatch may have been moved or unpublished.</p>
          <button type="button" class="abn-btn-primary" data-go="/news">${ICONS.arrowLeft} Back to Newsroom</button>
        </div>`;
    }

    return `
      <div class="abn-progress" id="abn-read-progress"></div>
      <div class="abn-wrap">
        <article class="abn-article">
          <button type="button" class="abn-back-btn" data-go="/news">${ICONS.arrowLeft} Back to AssetBench Newsroom</button>

          <div class="abn-meta-line">
            <button type="button" class="abn-cat-link" data-cat="${esc(a.category.slug)}">${esc(a.category.name)}</button>
            <span class="abn-dot">·</span>
            <time datetime="${esc(a.publishedAt)}">${esc(fmtDate(a.publishedAt))}</time>
            <span class="abn-dot">·</span>
            <span>${a.readTimeMinutes} min read</span>
          </div>

          <h1 class="abn-article__title">${esc(a.title)}</h1>
          ${a.subtitle ? `<p class="abn-article__subtitle">${esc(a.subtitle)}</p>` : ''}

          <div class="abn-article__byline">
            <div>
              <strong>${esc(a.authorFull?.name || a.author.name)}</strong>
              <span style="color:var(--abn-muted);margin-left:8px;">${esc(a.authorFull?.role || a.author.role)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${
                a.sourceUrl && /^https?:\/\/(?:www\.)?assetbench\.co\.uk(\/games\/.+)$/i.test(a.sourceUrl)
                  ? `<button type="button" class="abn-btn-primary" data-go="${esc(a.sourceUrl.replace(/^https?:\/\/(?:www\.)?assetbench\.co\.uk/i, ''))}">Play &amp; Download Free ${ICONS.arrowRight}</button>`
                  : a.sourceUrl && /^https?:\/\//i.test(a.sourceUrl)
                    ? `<a class="abn-btn-secondary" href="${esc(a.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original Source ${ICONS.arrowUpRight}</a>`
                    : ''
              }
              <button type="button" class="abn-btn-secondary" id="abn-copy-link">Copy Link</button>
            </div>
          </div>

          <figure class="abn-article__hero-fig">
            <div class="abn-article__hero-box">
              <img src="${esc(a.image.url)}" alt="${esc(a.image.alt)}" width="1280" height="720" fetchpriority="high" />
            </div>
            ${a.image.caption ? `<figcaption class="abn-article__figcap">${esc(a.image.caption)}</figcaption>` : ''}
          </figure>

          <div class="abn-prose">
            ${renderBlocks(a.blocks)}
          </div>

          ${
            a.tags?.length
              ? `<div class="abn-tags">
                  ${a.tags.map((t) => `<button type="button" class="abn-tag" data-search-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
                </div>`
              : ''
          }

          <div class="abn-author-card">
            <strong>${esc(a.authorFull?.name || a.author.name)}</strong>
            <small>${esc(a.authorFull?.role || a.author.role)}</small>
            <p>${esc(a.authorFull?.bio || 'Editorial reporting and pipeline benchmarks from AssetBench.co.uk.')}</p>
          </div>
        </article>

        ${
          a.relatedArticles?.length
            ? `<section class="abn-section" style="padding-top:16px;">
                <div class="abn-sec-head">
                  <div>
                    <span class="abn-sec-eyebrow">Keep Reading</span>
                    <h2 class="abn-sec-title">Related Dispatches</h2>
                  </div>
                </div>
                <div class="abn-grid-3">
                  ${a.relatedArticles
                    .map(
                      (r) => `
                    <article class="abn-card">
                      <button type="button" class="abn-card__img-btn" data-article="${esc(r.slug)}">
                        <img class="abn-card__img" src="${esc(r.image.url)}" alt="${esc(r.image.alt)}" loading="lazy" width="600" height="375" />
                      </button>
                      <div class="abn-card__body" style="padding:16px 18px;">
                        <div class="abn-meta-line" style="font-size:12px;">
                          <span class="abn-cat-link">${esc(r.category.shortName)}</span>
                          <span class="abn-dot">·</span>
                          <span>${r.readTimeMinutes} min</span>
                        </div>
                        <h3 class="abn-card__title abn-card__title--md"><button type="button" data-article="${esc(r.slug)}">${esc(r.title)}</button></h3>
                      </div>
                    </article>`
                    )
                    .join('')}
                </div>
              </section>`
            : ''
        }
      </div>
    `;
  };

  const renderApiDocs = () => {
    const origin = typeof location !== 'undefined' ? location.origin : 'https://www.assetbench.co.uk';
    const endpoints = [
      { method: 'GET', path: '/api/news?limit=20', desc: 'Paginated published stories (supports ?category=, ?q=, ?page=).' },
      { method: 'GET', path: '/api/news/featured', desc: 'Currently featured front-page stories.' },
      { method: 'GET', path: '/api/news/breaking', desc: 'Latest wire ticker items.' },
      { method: 'GET', path: '/api/news/categories', desc: 'All editorial categories with live published counts.' },
      { method: 'GET', path: '/api/news/introducing-assetbench-newsroom-and-open-news-distribution-api', desc: 'Single editorial dispatch by slug with blocks & related stories.' },
      { method: 'GET', path: '/news/rss.xml', desc: 'Standards-compliant RSS 2.0 XML syndication feed.' },
      { method: 'POST', path: '/api/news/admin/media?name=story-art', desc: 'Authenticated (Bearer API_ADMIN_KEY): upload generated PNG/JPEG/WebP artwork and get /api/news/media URL.' },
      { method: 'POST', path: '/api/news/admin/articles', desc: 'Authenticated (Bearer API_ADMIN_KEY): publish a news card with verbatim text, heroImage, and sourceUrl (used by Habitat).' },
    ];

    return `
      <div class="abn-wrap" style="padding-top:18px;">
        <button type="button" class="abn-back-btn" data-go="/news">${ICONS.arrowLeft} Back to Newsroom</button>

        <div class="abn-sec-head">
          <div>
            <span class="abn-sec-eyebrow">Public Distribution · v1.0</span>
            <h1 class="abn-sec-title">AssetBench News API &amp; RSS Feed</h1>
          </div>
          <a class="abn-btn-primary" href="/news/rss.xml" target="_blank" rel="noopener noreferrer">${ICONS.rss} Open RSS 2.0</a>
        </div>

        <div class="abn-panel-card">
          <p style="margin:0 0 18px;color:var(--abn-text);font-size:15px;line-height:1.65;">
            Pull live headlines, cover imagery, editorial summaries, and canonical links from <strong>AssetBench Newsroom</strong> with zero authentication and CORS enabled.
          </p>
          ${endpoints
            .map(
              (ep) => `
            <div class="abn-endpoint-row">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="abn-method">${ep.method}</span>
                <code style="font-size:13px;color:var(--abn-ivory);">${esc(ep.path)}</code>
                <span style="font-size:13px;color:var(--abn-muted);">${esc(ep.desc)}</span>
              </div>
              <button type="button" class="abn-btn-secondary" data-try-endpoint="${esc(ep.path)}">Try</button>
            </div>`
            )
            .join('')}
        </div>

        <div class="abn-code" id="abn-api-preview">
          <div class="abn-code__head"><span>curl example</span><span>AssetBench News API v1</span></div>
          <pre><code id="abn-api-out">curl -s "${esc(origin)}/api/news?limit=5" | jq .</code></pre>
        </div>
      </div>
    `;
  };

  const renderDesk = () => {
    if (!deskToken) {
      return `
        <div class="abn-wrap" style="padding-top:24px;max-width:520px;">
          <button type="button" class="abn-back-btn" data-go="/news">${ICONS.arrowLeft} Back to Newsroom</button>
          <div class="abn-panel-card">
            <span class="abn-sec-eyebrow">Private Editorial CMS</span>
            <h1 class="abn-sec-title" style="font-size:24px;margin-bottom:8px;">Publishing Desk</h1>
            <p style="margin:0 0 18px;color:var(--abn-muted);font-size:14px;">
              Enter your AssetBench owner key to create, edit, publish, or remove Newsroom stories live in Cloudflare KV.
            </p>
            <form id="abn-desk-login" class="abn-field">
              <label for="abn-desk-key">Owner Key</label>
              <input id="abn-desk-key" type="password" autocomplete="current-password" placeholder="Enter API_ADMIN_KEY / NEWS_ADMIN_KEY" required />
              ${state.deskError ? `<p style="color:#f87171;font-size:13px;margin:4px 0 0;">${esc(state.deskError)}</p>` : ''}
              <button type="submit" class="abn-btn-primary" style="margin-top:10px;justify-content:center;">Unlock Publishing Desk</button>
            </form>
          </div>
        </div>
      `;
    }

    const editing = state.editingId ? state.deskArticles.find((a) => a.id === state.editingId) : null;
    const bodyText = editing
      ? (editing.blocks || [])
          .map((b) => {
            if (b.type === 'heading') return `## ${b.text}`;
            if (b.type === 'quote') return `> ${b.text}${b.attribution ? ` — ${b.attribution}` : ''}`;
            if (b.type === 'callout') return `::: ${b.title}: ${b.text}`;
            return b.text || '';
          })
          .filter(Boolean)
          .join('\n\n')
      : '';

    return `
      <div class="abn-wrap" style="padding-top:18px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
          <button type="button" class="abn-back-btn" style="margin:0;" data-go="/news">${ICONS.arrowLeft} Back to Newsroom</button>
          <button type="button" class="abn-btn-secondary" id="abn-desk-logout">Lock Desk</button>
        </div>

        <div class="abn-sec-head">
          <div>
            <span class="abn-sec-eyebrow">AssetBench Newsroom CMS</span>
            <h1 class="abn-sec-title">Publishing Desk</h1>
          </div>
          <span class="abn-sec-count">${state.deskArticles.length} total stories</span>
        </div>

        ${state.deskNotice ? `<div class="abn-callout" style="margin-bottom:18px;"><p>${esc(state.deskNotice)}</p></div>` : ''}
        ${state.deskError ? `<div class="abn-callout" style="border-color:#ef4444;margin-bottom:18px;"><p style="color:#fca5a5;">${esc(state.deskError)}</p></div>` : ''}

        <div class="abn-panel-card">
          <h2 style="margin:0 0 16px;font-size:18px;">${editing ? `Editing: ${esc(editing.title)}` : 'Publish New Story'}</h2>
          <form id="abn-desk-form" class="abn-form-grid">
            <div class="abn-field abn-field--full">
              <label for="abn-f-title">Headline</label>
              <input id="abn-f-title" required value="${esc(editing?.title || '')}" placeholder="e.g. Character Equipment Animator Adds World-Space Gravity & Body Collision" />
            </div>
            <div class="abn-field">
              <label for="abn-f-cat">Category</label>
              <select id="abn-f-cat">
                ${NEWS_CATEGORIES.map((c) => `<option value="${esc(c.slug)}"${(normalizeNewsCategorySlug(editing?.category) || 'assetbench-updates') === c.slug ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="abn-field">
              <label for="abn-f-status">Status</label>
              <select id="abn-f-status">
                <option value="published"${(editing?.status || 'published') === 'published' ? ' selected' : ''}>Published</option>
                <option value="draft"${editing?.status === 'draft' ? ' selected' : ''}>Draft</option>
              </select>
            </div>
            <div class="abn-field abn-field--full">
              <label for="abn-f-summary">Summary / Deck</label>
              <input id="abn-f-summary" required value="${esc(editing?.summary || '')}" placeholder="One-sentence summary shown on cards and RSS." />
            </div>
            <div class="abn-field">
              <label for="abn-f-img">Cover Image</label>
              <select id="abn-f-img">
                ${PRESET_IMAGES.map((im) => `<option value="${esc(im.url)}"${editing?.heroImage === im.url ? ' selected' : ''}>${esc(im.label)}</option>`).join('')}
              </select>
            </div>
            <div class="abn-field">
              <label for="abn-f-tags">Tags (comma separated)</label>
              <input id="abn-f-tags" value="${esc((editing?.tags || ['AssetBench', '3D']).join(', '))}" />
            </div>
            <div class="abn-field abn-field--full">
              <label for="abn-f-body">Body (blank line between paragraphs · start with <code>## </code> for heading, <code>&gt; </code> for quote, <code>::: Title: </code> for callout)</label>
              <textarea id="abn-f-body" rows="7" required placeholder="Write your dispatch here…">${esc(bodyText)}</textarea>
            </div>
            <div class="abn-field abn-field--full" style="flex-direction:row;align-items:center;gap:18px;flex-wrap:wrap;">
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="abn-f-featured"${editing?.featured ? ' checked' : ''} /> Featured in Hero</label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="abn-f-breaking"${editing?.breaking ? ' checked' : ''} /> Show in Latest Wire</label>
              <div style="margin-left:auto;display:flex;gap:8px;">
                ${editing ? `<button type="button" class="abn-btn-secondary" id="abn-cancel-edit">Cancel Edit</button>` : ''}
                <button type="submit" class="abn-btn-primary">${editing ? 'Save Changes' : 'Publish Story'}</button>
              </div>
            </div>
          </form>
        </div>

        <div class="abn-panel-card" style="overflow-x:auto;">
          <table class="abn-desk-table">
            <thead><tr><th>Story</th><th>Category</th><th>Status</th><th>Flags</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.deskArticles
                .map(
                  (a) => `
                <tr>
                  <td><strong>${esc(a.title)}</strong><br><small style="color:var(--abn-dim);">/news/${esc(a.slug)}</small></td>
                  <td>${esc(CATEGORY_MAP[a.category]?.shortName || a.category)}</td>
                  <td><span class="abn-status-chip abn-status-chip--${a.status === 'published' ? 'published' : 'draft'}">${esc(a.status)}</span></td>
                  <td style="font-size:12px;color:var(--abn-muted);">${[a.featured ? 'Hero' : '', a.breaking ? 'Wire' : ''].filter(Boolean).join(' · ') || '—'}</td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="abn-btn-secondary" style="padding:4px 9px;font-size:12px;" data-desk-edit="${esc(a.id)}">Edit</button>
                    <button type="button" class="abn-btn-secondary" style="padding:4px 9px;font-size:12px;margin-left:4px;" data-desk-del="${esc(a.id)}">Delete</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  };

  const renderSearchModal = () => {
    if (!state.searchOpen) return '';
    const q = state.searchQuery.trim().toLowerCase();
    const hits = q
      ? state.articles.filter((a) => {
          const hay = `${a.title} ${a.subtitle} ${a.summary} ${a.category.name} ${(a.tags || []).join(' ')} ${a.author.name}`.toLowerCase();
          return hay.includes(q);
        })
      : state.articles.slice(0, 6);

    return `
      <div class="abn-modal-backdrop" id="abn-search-backdrop">
        <div class="abn-modal" role="dialog" aria-modal="true" aria-label="Search AssetBench Newsroom">
          <div class="abn-search-head">
            ${ICONS.search}
            <input id="abn-search-input" class="abn-search-input" type="search" value="${esc(state.searchQuery)}" placeholder="Search articles, topics, WebGPU, shaders, AssetBench…" autofocus />
            <button type="button" class="abn-btn-secondary" style="padding:4px 10px;font-size:12px;" data-close-search>Esc</button>
          </div>
          <div class="abn-search-results">
            ${
              hits.length
                ? hits
                    .map(
                      (h) => `
                  <button type="button" class="abn-search-hit" data-article="${esc(h.slug)}">
                    <strong>${esc(h.title)}</strong>
                    <span>${esc(h.category.shortName)} · ${esc(fmtDate(h.publishedAt))} · ${h.readTimeMinutes} min read</span>
                  </button>`
                    )
                    .join('')
                : `<p style="padding:20px;text-align:center;color:var(--abn-muted);margin:0;">No matching stories for “${esc(state.searchQuery)}”.</p>`
            }
          </div>
        </div>
      </div>
    `;
  };

  function parseMarkdownToBlocks(text) {
    const chunks = String(text || '')
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);
    return chunks.map((chunk) => {
      if (chunk.startsWith('### ')) return { type: 'heading', level: 3, text: chunk.slice(4).trim() };
      if (chunk.startsWith('## ')) return { type: 'heading', level: 2, text: chunk.slice(3).trim() };
      if (chunk.startsWith('> ')) {
        const clean = chunk.slice(2).trim();
        const parts = clean.split(/\s+—\s+/);
        return { type: 'quote', text: parts[0], attribution: parts[1] || '' };
      }
      if (chunk.startsWith('::: ')) {
        const clean = chunk.slice(4).trim();
        const colon = clean.indexOf(':');
        if (colon > 0) return { type: 'callout', title: clean.slice(0, colon).trim(), text: clean.slice(colon + 1).trim() };
        return { type: 'callout', title: 'AssetBench Note', text: clean };
      }
      return { type: 'paragraph', text: chunk };
    });
  }

  async function loadDeskArticles() {
    if (!deskToken) return;
    const res = await fetch('/api/news/admin/articles', {
      headers: { Authorization: `Bearer ${deskToken}` },
    });
    if (res.status === 401) {
      deskToken = '';
      state.deskError = 'Session expired. Enter your key again.';
      return;
    }
    if (res.ok) {
      const json = await res.json();
      state.deskArticles = Array.isArray(json.data) ? json.data : [];
    }
  }

  function paint() {
    if (destroyed) return;
    stopTimers();

    let bodyHtml = '';
    if (state.view === 'latest') {
      bodyHtml = `${renderTicker()}${renderHero()}${renderEditorialGrid()}`;
    } else if (state.view === 'assetbench') {
      bodyHtml = `${renderTicker()}${renderAssetBenchUpdates()}`;
    } else if (state.view === 'article') {
      bodyHtml = renderArticleView();
    } else if (state.view === 'api-docs') {
      bodyHtml = renderApiDocs();
    } else if (state.view === 'desk') {
      bodyHtml = renderDesk();
    }

    root.innerHTML = `${renderHeader()}${bodyHtml}${renderSearchModal()}`;
    bindDomEvents();
  }

  function bindDomEvents() {
    // Hero auto-rotation (pauses on hover & prefers-reduced-motion)
    const heroBox = root.querySelector('#abn-hero-box');
    const stories = featuredList();
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (heroBox && stories.length > 1 && !prefersReduced) {
      heroBox.addEventListener('mouseenter', () => { state.heroPaused = true; });
      heroBox.addEventListener('mouseleave', () => { state.heroPaused = false; });
      heroTimer = setInterval(() => {
        if (!state.heroPaused && !state.searchOpen && !document.hidden) {
          state.heroIndex = (state.heroIndex + 1) % stories.length;
          paint();
        }
      }, 9000);
    }

    // Article reading progress bar
    const progBar = root.querySelector('#abn-read-progress');
    if (progBar) {
      scrollHandler = () => {
        const doc = document.documentElement;
        const max = Math.max(1, doc.scrollHeight - window.innerHeight);
        const pct = Math.max(0, Math.min(100, (window.scrollY / max) * 100));
        progBar.style.width = `${pct}%`;
      };
      window.addEventListener('scroll', scrollHandler, { passive: true });
      scrollHandler();
    }

    // Copy link button on article page
    const copyBtn = root.querySelector('#abn-copy-link');
    copyBtn?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy Link'; }, 1600);
      } catch {
        copyBtn.textContent = 'Copy failed';
      }
    });

    // Search input live filtering
    const searchInput = root.querySelector('#abn-search-input');
    if (searchInput) {
      searchInput.focus();
      searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
      searchInput.addEventListener('input', () => {
        state.searchQuery = searchInput.value;
        paint();
      });
    }

    // Desk login form
    const loginForm = root.querySelector('#abn-desk-login');
    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = root.querySelector('#abn-desk-key')?.value?.trim() || '';
      state.deskError = '';
      try {
        const res = await fetch('/api/news/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key }),
        });
        if (!res.ok) {
          state.deskError = 'Invalid key — check NEWS_ADMIN_KEY / BANNER_KEY.';
          paint();
          return;
        }
        deskToken = key;
        await loadDeskArticles();
        paint();
      } catch {
        state.deskError = 'Publishing Desk API is only reachable on the live Cloudflare Worker.';
        paint();
      }
    });

    root.querySelector('#abn-desk-logout')?.addEventListener('click', () => {
      deskToken = '';
      state.editingId = null;
      paint();
    });

    root.querySelector('#abn-cancel-edit')?.addEventListener('click', () => {
      state.editingId = null;
      paint();
    });

    // Desk create / update form
    const deskForm = root.querySelector('#abn-desk-form');
    deskForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.deskError = '';
      state.deskNotice = '';
      const payload = {
        title: root.querySelector('#abn-f-title').value.trim(),
        category: root.querySelector('#abn-f-cat').value,
        status: root.querySelector('#abn-f-status').value,
        summary: root.querySelector('#abn-f-summary').value.trim(),
        subtitle: root.querySelector('#abn-f-summary').value.trim(),
        heroImage: root.querySelector('#abn-f-img').value,
        tags: root.querySelector('#abn-f-tags').value.split(',').map((t) => t.trim()).filter(Boolean),
        blocks: parseMarkdownToBlocks(root.querySelector('#abn-f-body').value),
        featured: root.querySelector('#abn-f-featured').checked,
        breaking: root.querySelector('#abn-f-breaking').checked,
      };
      const isEdit = Boolean(state.editingId);
      const url = isEdit ? `/api/news/admin/articles/${encodeURIComponent(state.editingId)}` : '/api/news/admin/articles';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        state.deskError = err.error || 'Could not save article.';
      } else {
        state.deskNotice = isEdit ? 'Article updated live.' : 'New story published live!';
        state.editingId = null;
        await loadDeskArticles();
        state.articles = await fetchLiveSummaries();
      }
      paint();
    });
  }

  // Delegated click handler on root
  root.addEventListener('click', async (e) => {
    const goBtn = e.target.closest('[data-go]');
    if (goBtn) {
      e.preventDefault();
      navigate(goBtn.dataset.go);
      return;
    }

    const artBtn = e.target.closest('[data-article]');
    if (artBtn) {
      e.preventDefault();
      state.searchOpen = false;
      navigate(`/news/${artBtn.dataset.article}`);
      return;
    }

    const catLink = e.target.closest('[data-cat]');
    if (catLink) {
      const slugVal = normalizeNewsCategorySlug(catLink.dataset.cat) || 'game-dev';
      if (slugVal === 'assetbench-updates') {
        navigate('/news/assetbench');
      } else if (state.view !== 'latest') {
        navigate(`/news/category/${slugVal}`);
      } else {
        state.activeCategory = slugVal;
        history.replaceState(null, '', `/news/category/${slugVal}`);
        paint();
      }
      return;
    }

    const filterBtn = e.target.closest('[data-filter-cat]');
    if (filterBtn) {
      const nextCat = filterBtn.dataset.filterCat || 'all';
      state.activeCategory = nextCat;
      const nextUrl = nextCat === 'all' ? '/news' : `/news/category/${nextCat}`;
      history.replaceState(null, '', nextUrl);
      const catMeta = nextCat !== 'all' ? CATEGORY_MAP[nextCat] : null;
      document.title = catMeta
        ? `${catMeta.shortName} News — AssetBench Newsroom`
        : 'AssetBench Newsroom — Technology, 3D Pipelines & Game Dev News | Asset Bench';
      paint();
      return;
    }

    const heroAct = e.target.closest('[data-hero]');
    if (heroAct) {
      const n = featuredList().length || 1;
      state.heroIndex = heroAct.dataset.hero === 'prev' ? (state.heroIndex - 1 + n) % n : (state.heroIndex + 1) % n;
      paint();
      return;
    }

    const heroSlot = e.target.closest('[data-hero-idx]');
    if (heroSlot) {
      state.heroIndex = Number(heroSlot.dataset.heroIdx) || 0;
      paint();
      return;
    }

    const tickerBtn = e.target.closest('[data-ticker]');
    if (tickerBtn) {
      const items = breakingList();
      const act = tickerBtn.dataset.ticker;
      if (act === 'toggle') {
        state.tickerManual = null;
        state.tickerPaused = !state.tickerPaused;
      } else if (act === 'speed') {
        state.tickerManual = null;
        state.tickerSlow = !state.tickerSlow;
      } else if (items.length) {
        state.tickerPaused = true;
        const cur = state.tickerManual === null ? 0 : state.tickerManual;
        state.tickerManual = (cur + (act === 'prev' ? -1 : 1) + items.length) % items.length;
      }
      paint();
      return;
    }

    if (e.target.closest('[data-open-search]')) {
      state.searchOpen = true;
      paint();
      return;
    }

    if (e.target.closest('[data-close-search]') || e.target.id === 'abn-search-backdrop') {
      state.searchOpen = false;
      paint();
      return;
    }

    const tagBtn = e.target.closest('[data-search-tag]');
    if (tagBtn) {
      state.searchQuery = tagBtn.dataset.searchTag;
      state.searchOpen = true;
      paint();
      return;
    }

    const tryEp = e.target.closest('[data-try-endpoint]');
    if (tryEp) {
      const ep = tryEp.dataset.tryEndpoint;
      const out = root.querySelector('#abn-api-out');
      if (out) {
        out.textContent = `Fetching ${ep}…`;
        try {
          const res = await fetch(ep);
          const txt = await res.text();
          try {
            out.textContent = JSON.stringify(JSON.parse(txt), null, 2).slice(0, 6000);
          } catch {
            out.textContent = txt.slice(0, 6000);
          }
        } catch (err) {
          out.textContent = `Error: ${err.message}`;
        }
      }
      return;
    }

    const editBtn = e.target.closest('[data-desk-edit]');
    if (editBtn) {
      state.editingId = editBtn.dataset.deskEdit;
      paint();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const delBtn = e.target.closest('[data-desk-del]');
    if (delBtn) {
      if (!confirm('Delete this article permanently?')) return;
      const id = delBtn.dataset.deskDel;
      const res = await fetch(`/api/news/admin/articles/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (res.ok) {
        state.deskNotice = 'Article deleted.';
        await loadDeskArticles();
        state.articles = await fetchLiveSummaries();
        paint();
      }
    }
  });

  keyHandler = (e) => {
    if (e.key === 'Escape' && state.searchOpen) {
      state.searchOpen = false;
      paint();
    }
  };
  window.addEventListener('keydown', keyHandler);

  // Paint immediately with bundled seed data (0ms flash!), then hydrate live KV data
  paint();

  if (view === 'article') {
    const liveArt = await fetchLiveArticle(slug);
    if (!destroyed && liveArt) {
      state.article = liveArt;
      document.title = `${liveArt.title} — AssetBench Newsroom`;
      paint();
    }
  } else if (view === 'desk' && deskToken) {
    await loadDeskArticles();
    if (!destroyed) paint();
  }

  const liveList = await fetchLiveSummaries();
  if (!destroyed && liveList.length) {
    state.articles = liveList;
    paint();
  }

  return () => {
    destroyed = true;
    stopTimers();
    if (keyHandler) window.removeEventListener('keydown', keyHandler);
  };
}
