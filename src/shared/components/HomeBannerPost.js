import { iconSvg } from '../utils/icons.js';
import { fetchBannersFeed, publicBannerMediaUrl } from './AdvertCard.js';

const DEFAULT_BANNER = {
  name: 'api-launch',
  badge: 'NEW · ASSETBENCH API',
  title: 'Make Every 3D Model Game-Ready From Your Own Code',
  text: 'One call checks a GLB against phones, Quest and the web. One more makes it game-ready: fewer polygons, WebP or KTX2 textures and LODs. App icons and store screenshots too. 100 free operations a month, or 1,000/month with Full Access & Lifetime.',
  mediaType: 'image',
  mediaUrl: '/images/api-promo.webp',
  linkUrl: '/docs/',
  linkText: 'Try the API Free →',
  updatedAt: Date.now(),
};

function formatBannerDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function isVideoUrl(url) {
  if (!url) return false;
  const clean = url.toLowerCase().split('?')[0];
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.m4v') ||
    url.includes('youtube.com') ||
    url.includes('youtu.be') ||
    url.includes('vimeo.com')
  );
}

function renderMediaElement(rawMediaUrl, mediaType, title) {
  const mediaUrl = publicBannerMediaUrl(rawMediaUrl);
  const isVideo = mediaType === 'video' || isVideoUrl(mediaUrl);

  if (isVideo) {
    // YouTube embed
    if (mediaUrl.includes('youtube.com') || mediaUrl.includes('youtu.be')) {
      const match = mediaUrl.match(/(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=)([^#&?]*)/);
      const videoId = match && match[1].length === 11 ? match[1] : null;
      if (videoId) {
        return `
          <div class="home-banner-post__video-wrap">
            <iframe class="home-banner-post__iframe" src="https://www.youtube.com/embed/${videoId}" title="${title || 'Video'}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
          </div>`;
      }
    }

    // Native HTML5 video
    return `
      <div class="home-banner-post__video-wrap">
        <video class="home-banner-post__video" src="${mediaUrl}" controls autoplay muted loop playsinline preload="metadata"></video>
      </div>`;
  }

  // Image fallback
  return `
    <div class="home-banner-post__img-wrap">
      <img class="home-banner-post__img" src="${mediaUrl || DEFAULT_BANNER.mediaUrl}" alt="${title || 'Featured Post'}" loading="lazy" />
    </div>`;
}

/**
 * Creates the dynamic bottom-of-homepage post banner.
 * Can be updated remotely via POST /api/banner by external programs.
 */
export function HomeBannerPost() {
  const section = document.createElement('section');
  section.className = 'home-banner-post container';
  section.setAttribute('aria-label', 'Featured Announcement');

  // Support previewing any named banner via query param: /?banner=my-name
  const params = new URLSearchParams(window.location.search);
  const requestedBanner = params.get('banner');

  function render(banner) {
    const data = banner || DEFAULT_BANNER;
    const dateFormatted = formatBannerDate(data.updatedAt);

    section.innerHTML = `
      <div class="home-banner-post__inner">
        <div class="home-banner-post__media">
          ${renderMediaElement(data.mediaUrl, data.mediaType, data.title)}
        </div>
        <div class="home-banner-post__content">
          <div class="home-banner-post__meta">
            ${data.badge ? `<span class="home-banner-post__badge">${data.badge}</span>` : ''}
            ${dateFormatted ? `<span class="home-banner-post__date">${dateFormatted}</span>` : ''}
          </div>
          <h2 class="home-banner-post__title">${data.title}</h2>
          <p class="home-banner-post__text">${data.text || data.description || ''}</p>
          <div class="home-banner-post__actions">
            ${
              data.linkUrl
                ? `
              <a class="btn btn--primary home-banner-post__btn" href="${data.linkUrl}" ${data.linkUrl.startsWith('http') ? 'target="_blank" rel="noopener noreferrer"' : ''}>
                ${data.linkText || 'Learn More →'}
              </a>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
  }

  // Render fallback immediately so layout is stable
  render(DEFAULT_BANNER);

  // Reuse the single edge-cached banners feed shared with AdvertCard
  fetchBannersFeed()
    .then((feed) => {
      if (!feed || !section.isConnected) return;
      const targetKey = requestedBanner
        ? requestedBanner.trim().toLowerCase()
        : (feed.active ? String(feed.active).toLowerCase() : null);
      const banner = targetKey ? feed.byName.get(targetKey) : null;
      if (banner) render(banner);
    })
    .catch(() => {
      // Keep fallback if offline / in local dev without worker
    });

  return section;
}
