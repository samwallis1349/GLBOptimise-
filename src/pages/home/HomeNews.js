import '../news/news.css';
import { SEED_NEWS_ARTICLES, isArticlePublished, sortArticlesDesc, toPublicSummary } from '../../shared/news/seedNews.js';

const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const seedArticles = () => {
  const origin = typeof location === 'undefined' ? 'https://www.assetbench.co.uk' : location.origin;
  return sortArticlesDesc(SEED_NEWS_ARTICLES.filter((article) => isArticlePublished(article))).map((article) => toPublicSummary(article, origin));
};

/** Homepage news carousel and breaking wire, using the existing Newsroom presentation. */
export function HomeNews() {
  const section = document.createElement('section');
  section.className = 'abn-page abn-home-news';
  section.setAttribute('aria-label', 'News');

  let articles = seedArticles();
  let heroIndex = 0;
  let timer = 0;
  let paused = false;
  let disposed = false;

  const published = () => articles;
  const featured = () => {
    const list = published();
    const chosen = list.filter((article) => article.featured);
    return (chosen.length ? chosen : list).slice(0, 5);
  };
  const breaking = () => published().filter((article) => article.breaking).slice(0, 12);

  const paint = () => {
    const stories = featured();
    const urgent = breaking();
    heroIndex = stories.length ? heroIndex % stories.length : 0;
    const current = stories[heroIndex];
    const ticker = urgent.length ? `
      <section class="abn-ticker-sec" aria-label="Breaking news">
        <div class="abn-wrap"><div class="abn-ticker">
          <div class="abn-ticker__badge">Breaking News</div>
          <div class="abn-ticker__viewport"><div class="abn-ticker__track">
            ${[...urgent, ...urgent].map((item) => `<a class="abn-ticker__item" href="/news/${esc(item.slug)}"><span class="abn-ticker__cat">${esc(item.category.shortName)}</span><span class="abn-ticker__sep">/</span><span class="abn-ticker__title">${esc(item.title)}</span></a><span class="abn-ticker__sep" aria-hidden="true">·</span>`).join('')}
          </div></div>
        </div></div>
      </section>` : '';

    const hero = current ? `
      <section class="abn-hero-sec" aria-label="Featured news">
        <div class="abn-wrap"><div class="abn-hero" data-news-hero>
          <div class="abn-hero__media"><img class="abn-hero__img" src="${esc(current.image.url)}" alt="${esc(current.image.alt)}" width="1280" height="720" fetchpriority="low" /></div>
          <div class="abn-hero__scrim-v" aria-hidden="true"></div><div class="abn-hero__scrim-h" aria-hidden="true"></div>
          <div class="abn-hero__content">
            <div class="abn-meta-line"><span>${esc(current.category.name)}</span><span class="abn-dot">·</span><span>${esc(current.author.name)}</span><span class="abn-dot">·</span><time datetime="${esc(current.publishedAt)}">${esc(new Date(current.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</time></div>
            <h2 class="abn-hero__title"><a href="/news/${esc(current.slug)}">${esc(current.title)}</a></h2>
            <p class="abn-hero__deck">${esc(current.subtitle || current.summary)}</p>
            <div class="abn-hero__actions"><a class="abn-btn-primary" href="/news/${esc(current.slug)}"><span>Read Story</span></a>
              ${stories.length > 1 ? `<div class="abn-hero__pager"><span class="abn-hero__count">${String(heroIndex + 1).padStart(2, '0')} / ${String(stories.length).padStart(2, '0')}</span><button type="button" class="abn-hero__arrow" data-news-step="-1" aria-label="Previous featured story">‹</button><button type="button" class="abn-hero__arrow" data-news-step="1" aria-label="Next featured story">›</button></div>` : ''}
            </div>
          </div>
        </div></div>
      </section>` : '';

    section.innerHTML = `${ticker}${hero}`;
    section.querySelectorAll('[data-news-step]').forEach((button) => button.addEventListener('click', () => {
      heroIndex = (heroIndex + Number(button.dataset.newsStep) + featured().length) % featured().length;
      paint();
    }));
  };

  const onEnter = () => { paused = true; };
  const onLeave = () => { paused = false; };
  section.addEventListener('pointerenter', onEnter);
  section.addEventListener('pointerleave', onLeave);
  paint();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    timer = window.setInterval(() => {
      if (!disposed && !paused && !document.hidden && featured().length > 1) {
        heroIndex = (heroIndex + 1) % featured().length;
        paint();
      }
    }, 9000);
  }
  fetch('/api/news?limit=50', { headers: { Accept: 'application/json' } })
    .then((response) => response.ok ? response.json() : null)
    .then((payload) => {
      if (!disposed && Array.isArray(payload?.data) && payload.data.length) {
        articles = payload.data;
        heroIndex = 0;
        paint();
      }
    })
    .catch(() => {});

  return {
    element: section,
    dispose() {
      disposed = true;
      clearInterval(timer);
      section.removeEventListener('pointerenter', onEnter);
      section.removeEventListener('pointerleave', onLeave);
    },
  };
}

/**
 * Compact full-width Newsroom card mounted under the 2nd tool row on the homepage.
 * Fetches live stories from /api/news?limit=50 (falling back to seed stories immediately)
 * so it automatically stays in sync whenever new stories are published.
 */
export function InlineNewsCard() {
  const card = document.createElement('section');
  card.className = 'home-news-card';
  card.style.gridColumn = '1 / -1';
  card.setAttribute('aria-label', 'Latest AssetBench News');

  let articles = seedArticles();
  let idx = 0;
  let timer = 0;
  let paused = false;
  let disposed = false;

  const stories = () => {
    const list = articles.length ? articles : seedArticles();
    const feat = list.filter((a) => a.featured);
    return (feat.length ? feat : list).slice(0, 6);
  };

  const paint = () => {
    const list = stories();
    if (!list.length) return;
    idx = ((idx % list.length) + list.length) % list.length;
    const cur = list[idx];
    const dateStr = cur.publishedAt
      ? new Date(cur.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : '';
    const isBreaking = Boolean(cur.breaking);
    card.innerHTML = `
      <a class="home-news-card__media" href="/news/${esc(cur.slug)}" aria-label="Read ${esc(cur.title)}">
        <img class="home-news-card__bg" src="${esc(cur.image?.url || '')}" alt="" aria-hidden="true" loading="lazy" decoding="async" />
        <img class="home-news-card__img" src="${esc(cur.image?.url || '')}" alt="${esc(cur.image?.alt || cur.title)}" width="640" height="360" loading="lazy" decoding="async" />
        <span class="home-news-card__badge${isBreaking ? ' is-breaking' : ''}">${isBreaking ? 'Breaking News' : 'Newsroom'}</span>
      </a>
      <div class="home-news-card__body">
        <div class="home-news-card__meta">
          <span class="home-news-card__cat">${esc(cur.category?.name || 'News')}</span>
          <span aria-hidden="true">·</span>
          <span>${esc(cur.author?.name || 'AssetBench Newsroom')}</span>
          ${dateStr ? `<span aria-hidden="true">·</span><time datetime="${esc(cur.publishedAt)}">${esc(dateStr)}</time>` : ''}
        </div>
        <h3 class="home-news-card__title"><a href="/news/${esc(cur.slug)}">${esc(cur.title)}</a></h3>
        <p class="home-news-card__deck">${esc(cur.subtitle || cur.summary || '')}</p>
        <div class="home-news-card__foot">
          <div class="home-news-card__acts">
            <a class="home-news-card__read" href="/news/${esc(cur.slug)}">Read story →</a>
            <a class="home-news-card__all" href="/news">All news</a>
          </div>
          ${list.length > 1 ? `
            <div class="home-news-card__pager">
              <span class="home-news-card__count">${String(idx + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}</span>
              <button type="button" class="home-news-card__nav" data-hnc-step="-1" aria-label="Previous news story">‹</button>
              <button type="button" class="home-news-card__nav" data-hnc-step="1" aria-label="Next news story">›</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
    card.querySelectorAll('[data-hnc-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        idx += Number(btn.dataset.hncStep) || 1;
        paint();
      });
    });
  };

  const onEnter = () => { paused = true; };
  const onLeave = () => { paused = false; };
  card.addEventListener('pointerenter', onEnter);
  card.addEventListener('pointerleave', onLeave);

  paint();

  if (typeof window !== 'undefined' && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
    timer = window.setInterval(() => {
      if (!disposed && !paused && !document.hidden && stories().length > 1) {
        idx += 1;
        paint();
      }
    }, 8500);
  }

  fetch('/api/news?limit=50', { headers: { Accept: 'application/json' } })
    .then((res) => (res.ok ? res.json() : null))
    .then((payload) => {
      if (!disposed && Array.isArray(payload?.data) && payload.data.length) {
        articles = payload.data;
        idx = 0;
        paint();
      }
    })
    .catch(() => {});

  return {
    element: card,
    dispose() {
      disposed = true;
      clearInterval(timer);
      card.removeEventListener('pointerenter', onEnter);
      card.removeEventListener('pointerleave', onLeave);
    },
  };
}
