/**
 * A full-width advert card in the homepage tool grid, pushed from outside by API
 * (any program, or the Game's Marketing studio "Asset Bench site card" platform).
 *
 * The advert is the `advert` banner (worker/index.js handleBanner): an image or
 * a video, plus a text description, an optional title and an optional link.
 * Upload the file to POST /api/banner/media?name=advert, then save the advert
 * with POST /api/banner { name: 'advert', active: false, ... }, so the
 * bottom-of-page banner is left alone. Nothing renders until there is one.
 *
 * The homepage has one every 3 rows of tools, each its own banner: `advert`
 * (the first), then `advert-2`, `advert-3`... (pages/home/HomePage.js).
 */

const BANNERS_FEED_URL = '/banners-feed.json';
const BANNERS_CACHE_MS = 60_000;
let bannersFeedPromise = null;
let bannersFeedAt = 0;

/**
 * Rewrite /api/banner/media?... to the public edge-cached /banner-media?... alias
 * so browser image loads & video Range requests stay outside /api/* rate limits.
 */
export function publicBannerMediaUrl(raw) {
  const s = String(raw ?? '').trim();
  if (s.startsWith('/api/banner/media')) {
    return `/banner-media${s.slice('/api/banner/media'.length)}`;
  }
  return s;
}

/**
 * Coalesce all homepage & tool-page banner reads into ONE edge-cached request
 * instead of firing 7-9 simultaneous GET /api/banner?name=... calls per page load.
 */
export function fetchBannersFeed() {
  const now = Date.now();
  if (bannersFeedPromise && now - bannersFeedAt < BANNERS_CACHE_MS) {
    return bannersFeedPromise;
  }
  bannersFeedAt = now;
  bannersFeedPromise = fetch(BANNERS_FEED_URL)
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (!data || !Array.isArray(data.banners)) return null;
      const byName = new Map();
      for (const b of data.banners) {
        if (b && b.name) byName.set(String(b.name).toLowerCase(), b);
      }
      return { active: data.active || null, byName };
    })
    .catch(() => null);
  return bannersFeedPromise;
}

/**
 * Every tool page has one at its bottom too, named ad-<tool id> (ad-reduce-polys, ad-inspect-glb...). The full list
 * of names, homepage and tools, is at GET /api/banner/slots (worker/index.js).
 */
export const toolAdvertName = (toolId) => `ad-${toolId}`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Same-site paths, or http(s) addresses; anything else is dropped. */
function safeUrl(raw) {
  const s = publicBannerMediaUrl(raw);
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? s : '';
  } catch {
    return '';
  }
}

const FULL_CARD_STYLES = new Set([
  'full-card',
  'full-card-fit',
  'full-card-btn',
  'full-card-plus',
]);

/**
 * Decides whether a creative should render as `cover` (fills edge-to-edge) or
 * `contain` (letterboxed over a blurred ambient backdrop so zero artwork is
 * cropped off card boundaries).
 */
export function computeMediaFit({ natW, natH, boxW, boxH, style = 'classic' }) {
  if (style === 'full-card-fit') {
    return { fit: 'contain', orientation: natW && natH ? (natW / natH < 0.95 ? 'portrait' : natW / natH <= 1.15 ? 'square' : 'landscape') : 'landscape', align: '' };
  }
  if (!natW || !natH || !boxW || !boxH) {
    return { fit: 'cover', orientation: 'landscape', align: '' };
  }
  const natRatio = natW / natH;
  const boxRatio = boxW / boxH;
  const mismatch = Math.max(natRatio / boxRatio, boxRatio / natRatio);
  const orientation = natRatio < 0.95 ? 'portrait' : natRatio <= 1.15 ? 'square' : 'landscape';
  // If cover would crop more than ~22% of either axis, switch to contain + ambient backdrop.
  const shouldContain = mismatch > 1.28;
  const align = shouldContain && style === 'full-card-plus' ? 'left' : '';
  return { fit: shouldContain ? 'contain' : 'cover', orientation, align };
}

function media(post, style) {
  const src = safeUrl(post.mediaUrl);
  if (!src) return '';
  const alt = esc(post.title || post.text.slice(0, 120));
  const tag = post.mediaType === 'video'
    ? `<video class="bento-post__media" src="${esc(src)}" autoplay muted loop playsinline preload="metadata" aria-label="${alt}"></video>`
    : `<img class="bento-post__media" src="${esc(src)}" alt="${alt}" loading="lazy" decoding="async">`;
  if (FULL_CARD_STYLES.has(style)) return tag;
  const ambient = post.mediaType !== 'video'
    ? `<img class="bento-post__media-bg" src="${esc(src)}" alt="" aria-hidden="true" loading="lazy" decoding="async">`
    : '';
  return `<div class="bento-post__media-frame">${ambient}${tag}</div>`;
}

const VALID_STYLES = new Set([
  'classic',
  'full-card',
  'full-card-fit',
  'full-card-btn',
  'full-card-plus',
  'neon-cyber',
  'cinema-backdrop',
  'spotlight-right',
  'terminal-dev',
  'royal-gold',
  'versus-split',
  'glass-pill',
  'jumbo-left',
  'jumbo-right',
  'panoramic-bleed',
  'center-stage',
  'center-cinema',
  'center-neon',
]);

function syncMediaFit(card) {
  const mediaEl = card.querySelector('.bento-post__media');
  if (!mediaEl) return;
  const natW = mediaEl.tagName === 'VIDEO' ? mediaEl.videoWidth : mediaEl.naturalWidth;
  const natH = mediaEl.tagName === 'VIDEO' ? mediaEl.videoHeight : mediaEl.naturalHeight;
  if (!natW || !natH) return;
  const frame = mediaEl.closest('.bento-post__media-frame') || card;
  const rect = frame.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const { fit, orientation, align } = computeMediaFit({
    natW,
    natH,
    boxW: rect.width,
    boxH: rect.height,
    style: card.dataset.style || 'classic',
  });
  card.dataset.fit = fit;
  card.dataset.mediaOrientation = orientation;
  if (align) card.dataset.fitAlign = align;
  else delete card.dataset.fitAlign;
}

function bindMediaFit(card) {
  const mediaEl = card.querySelector('.bento-post__media');
  if (!mediaEl) return;
  const update = () => syncMediaFit(card);
  if (mediaEl.tagName === 'VIDEO') {
    mediaEl.addEventListener('loadedmetadata', update, { once: true });
    if (mediaEl.readyState >= 1) update();
  } else {
    mediaEl.addEventListener('load', update);
    if (mediaEl.complete && mediaEl.naturalWidth) update();
  }
  if (typeof ResizeObserver === 'function') {
    if (card._fitObserver) card._fitObserver.disconnect();
    const ro = new ResizeObserver(update);
    ro.observe(card);
    card._fitObserver = ro;
  }
}

function render(card, post) {
  const link = safeUrl(post.linkUrl);
  const external = /^https?:/.test(link);
  const style = VALID_STYLES.has(post.style) ? post.style : 'classic';
  const isPureBanner = style === 'full-card' || style === 'full-card-fit';
  const isBtnOnly = style === 'full-card-btn';
  const hasCopy = !isPureBanner && Boolean(post.badge || post.title || post.text || link);
  const mediaSrc = safeUrl(post.mediaUrl);
  card.className = `bento-post bento-post--${style}${!mediaSrc ? ' bento-post--text' : ''}${!hasCopy ? ' bento-post--media-only' : ''}`;
  card.dataset.style = style;
  card.dataset.fit = style === 'full-card-fit' ? 'contain' : 'cover';
  delete card.dataset.fitAlign;
  const needsBackdrop = (style === 'cinema-backdrop' || style === 'center-cinema' || FULL_CARD_STYLES.has(style)) && mediaSrc && post.mediaType !== 'video';
  const bgMedia = needsBackdrop
    ? `<img class="bento-post__backdrop" src="${esc(mediaSrc)}" alt="" aria-hidden="true" loading="lazy" decoding="async">`
    : '';
  const fullOverlayLink = isPureBanner && link
    ? `<a class="bento-post__full-hit" href="${esc(link)}"${external ? ' target="_blank" rel="noopener"' : ''} aria-label="${esc(post.title || post.text || 'Open link')}"></a>`
    : '';
  card.innerHTML = `
    ${bgMedia}
    ${media(post, style)}
    ${fullOverlayLink}
    ${isBtnOnly && link ? `<div class="bento-post__body bento-post__body--btn-only"><a class="btn btn--primary bento-post__link" href="${esc(link)}"${external ? ' target="_blank" rel="noopener"' : ''}>${esc(post.linkText || 'Find out more →')}</a></div>` : hasCopy ? `<div class="bento-post__body">
      ${post.badge ? `<span class="bento-post__badge">${esc(post.badge)}</span>` : ''}
      ${post.title ? `<h3 class="bento-post__title">${esc(post.title)}</h3>` : ''}
      ${post.text ? `<p class="bento-post__text">${esc(post.text)}</p>` : ''}
      ${link ? `<a class="btn btn--primary bento-post__link" href="${esc(link)}"${external ? ' target="_blank" rel="noopener"' : ''}>${esc(post.linkText || 'Find out more →')}</a>` : ''}
    </div>` : ''}
  `;
  bindMediaFit(card);
}

/**
 * Returns the card element straight away (hidden), and fills and shows it
 * once the post arrives. The caller places it in the grid.
 * @param {string} [name] which banner it shows: 'advert', 'advert-2'...
 * @returns {HTMLElement}
 */
export function AdvertCard(name = 'advert') {
  const card = document.createElement('article');
  card.className = 'bento-post';
  card.hidden = true;
  card.dataset.advert = name; // its reference name, for whoever is looking at the page
  const key = String(name || 'advert').trim().toLowerCase();
  fetchBannersFeed()
    .then((feed) => {
      const post = feed?.byName?.get(key);
      if (!post || !(post.text || post.mediaUrl)) return;
      render(card, { ...post, text: post.text || '' });
      card.hidden = false;
    })
    .catch(() => {}); // vite dev has no Worker: no card
  return card;
}
