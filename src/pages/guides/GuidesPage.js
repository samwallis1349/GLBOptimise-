import './guides.css';
import { GUIDES, getGuideBySlug } from '../../shared/config/guides.js';
import { getToolById } from '../../shared/config/tools.js';
import { escapeHtml } from '../../shared/components/ToolCard.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
import { AdSenseAd } from '../../shared/components/AdSenseAd.js';

export function render(container, params = {}) {
  container.innerHTML = '';
  const slug = params?.slug;

  if (slug) {
    const guide = getGuideBySlug(slug);
    if (guide) {
      container.appendChild(renderArticle(guide));
      return;
    }
  }

  container.appendChild(renderIndex());
}

function renderLowerAdvert() {
  const wrap = document.createElement('div');
  wrap.className = 'guide-advert';
  wrap.appendChild(AdvertCard('advert'));
  const ad = AdSenseAd({ placement: 'tool' });
  if (ad) wrap.appendChild(ad);
  return wrap;
}

function renderSectionInner(sec) {
  const paras = (sec.paragraphs ?? []).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const bullets = sec.bullets?.length
    ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
    : '';
  const table = sec.table
    ? `<div class="guide-table-wrap"><table class="guide-table"><thead><tr>${sec.table.headers
        .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
        .join('')}</tr></thead><tbody>${sec.table.rows
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    : '';
  return `<h3>${escapeHtml(sec.heading)}</h3>${paras}${bullets}${table}`;
}

/** Opens the matching regal floating popout guide panel when "View Guide" is clicked. */
function openGuidePopout(guide) {
  document.querySelector('.guide-popout-overlay')?.remove();

  const tools = (guide.tools ?? []).map(getToolById).filter((t) => t && t.status !== 'paused');
  const gallery = guide.gallery ?? [];

  const overlay = document.createElement('div');
  overlay.className = 'guide-popout-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'guide-popout-title');

  overlay.innerHTML = `
    <div class="guide-popout">
      <header class="guide-popout__bar">
        <div class="guide-popout__meta">
          <span class="guide-card__cat">${escapeHtml(guide.category)}</span>
          <span>${escapeHtml(guide.readTime)}</span>
          <span aria-hidden="true">·</span>
          <span>Updated ${escapeHtml(guide.updated)}</span>
        </div>
        <div class="guide-popout__bar-actions">
          <a class="guide-popout__full" href="/guides/${guide.slug}">Full page ↗</a>
          <button type="button" class="guide-popout__close" aria-label="Close guide">✕</button>
        </div>
      </header>

      <div class="guide-popout__scroll">
        <div class="guide-popout__hero">
          ${
            guide.image
              ? `<div class="guide-popout__thumb">
                  <img src="${guide.image}" alt="${escapeHtml(guide.imageAlt || guide.title)}" width="480" height="480" loading="lazy" decoding="async" />
                </div>`
              : ''
          }
          <div class="guide-popout__intro">
            <h2 class="guide-popout__title" id="guide-popout-title">${escapeHtml(guide.title)}</h2>
            <p class="guide-summary">${escapeHtml(guide.summary)}</p>
          </div>
        </div>

        <div class="guide-popout__sections">
          ${guide.sections.map((sec) => `<section class="guide-popout__section">${renderSectionInner(sec)}</section>`).join('')}
        </div>

        ${
          gallery.length
            ? `<div class="guide-popout__gallery">
                ${gallery
                  .map(
                    (item) => `<figure class="guide-popout__figure">
                      <img src="${item.src}" alt="${escapeHtml(item.caption)}" width="640" height="360" loading="lazy" decoding="async" />
                      <figcaption>${escapeHtml(item.caption)}</figcaption>
                    </figure>`,
                  )
                  .join('')}
              </div>`
            : ''
        }

        ${
          tools.length
            ? `<div class="guide-popout__tools">
                <h3>Tools used in this guide</h3>
                <div class="guide-popout__tool-pills">
                  ${tools
                    .map(
                      (t) => `<a class="guide-popout__tool-pill" href="${t.route}">${escapeHtml(t.name)} →</a>`,
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>
    </div>
  `;

  const previousFocus = document.activeElement;
  const onKeydown = (e) => {
    if (e.key === 'Escape') close();
  };
  const close = () => {
    overlay.classList.add('is-closing');
    document.removeEventListener('keydown', onKeydown);
    document.documentElement.style.overflow = '';
    setTimeout(() => {
      overlay.remove();
      previousFocus?.focus?.();
    }, 200);
  };

  overlay.querySelector('.guide-popout__close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelectorAll('a').forEach((a) => a.addEventListener('click', close));

  document.addEventListener('keydown', onKeydown);
  document.documentElement.style.overflow = 'hidden';
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-open'));
  overlay.querySelector('.guide-popout__close').focus({ preventScroll: true });
}

function renderIndex() {
  const section = document.createElement('section');
  section.className = 'section container guides-page';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">3D &amp; Game Asset Guides</h1>
        <p class="tool-page__description">
          Practical, factual guides covering our newest and most popular tools — quad retopology in Auto Retopology, merging &amp;
          animating GLBs, Colouring Page Maker, Image to SVG Converter, PBR texture swapping, animation retargeting, shrinking GLBs, and
          isometric sprite workflows.
        </p>
      </div>
    </div>

    <div class="guides-grid">
      ${GUIDES.map(
        (g) => `
        <article class="guide-card" data-guide-slug="${g.slug}">
          <div class="guide-card__media">
            ${
              g.image
                ? `<img src="${g.image}" alt="${escapeHtml(g.imageAlt || g.title)}" width="640" height="640" loading="lazy" decoding="async" />`
                : ''
            }
            <span class="guide-card__cat">${escapeHtml(g.category)}</span>
          </div>
          <div class="guide-card__body">
            <h2 class="guide-card__title">
              <a class="guide-card__title-link" href="/guides/${g.slug}">${escapeHtml(g.title)}</a>
            </h2>
            <p class="guide-card__desc">${escapeHtml(g.description)}</p>
            <div class="guide-card__footer">
              <button type="button" class="guide-card__btn" data-open-guide="${g.slug}">View Guide</button>
            </div>
          </div>
        </article>`,
      ).join('')}
    </div>
  `;

  section.querySelectorAll('[data-open-guide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const guide = getGuideBySlug(btn.dataset.openGuide);
      if (guide) openGuidePopout(guide);
    });
  });

  section.querySelectorAll('.guide-card__media').forEach((media) => {
    media.addEventListener('click', () => {
      const slug = media.closest('[data-guide-slug]')?.dataset.guideSlug;
      const guide = slug ? getGuideBySlug(slug) : null;
      if (guide) openGuidePopout(guide);
    });
  });

  section.appendChild(renderLowerAdvert());
  return section;
}

function renderSectionCard(sec) {
  const paras = (sec.paragraphs ?? []).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const bullets = sec.bullets?.length
    ? `<ul>${sec.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
    : '';
  const table = sec.table
    ? `<div class="guide-table-wrap"><table class="guide-table"><thead><tr>${sec.table.headers
        .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
        .join('')}</tr></thead><tbody>${sec.table.rows
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    : '';
  const spanClass = sec.table ? ' guide-section-card--wide' : '';
  return `<section class="panel info-page info-page--wide guide-section-card${spanClass}">
    <h2>${escapeHtml(sec.heading)}</h2>
    ${paras}
    ${bullets}
    ${table}
  </section>`;
}

function renderArticle(guide) {
  const section = document.createElement('section');
  section.className = 'section container guides-page';

  const tools = (guide.tools ?? []).map(getToolById).filter((t) => t && t.status !== 'paused');
  const others = GUIDES.filter((g) => g.slug !== guide.slug);
  const gallery = guide.gallery ?? [];

  section.innerHTML = `
    <article class="guide-article-wide">
      <header class="panel guide-hero">
        <div class="guide-hero__text">
          <nav class="guide-breadcrumb" aria-label="Breadcrumb">
            <a href="/guides">Guides</a>
            <span aria-hidden="true">/</span>
            <span class="guide-card__cat">${escapeHtml(guide.category)}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(guide.readTime)}</span>
            <span aria-hidden="true">·</span>
            <span>Updated ${escapeHtml(guide.updated)}</span>
          </nav>
          <h1 class="tool-page__title guide-hero__title">${escapeHtml(guide.title)}</h1>
          <p class="guide-summary">${escapeHtml(guide.summary)}</p>
        </div>
        ${
          guide.image
            ? `<div class="guide-hero__media">
                <img src="${guide.image}" alt="${escapeHtml(guide.imageAlt || guide.title)}" width="640" height="360" decoding="async" />
              </div>`
            : ''
        }
      </header>

      <div class="guide-sections-grid">
        ${guide.sections.map(renderSectionCard).join('')}
      </div>

      ${
        gallery.length
          ? `<div class="guide-gallery">
              ${gallery
                .map(
                  (item) => `<figure class="panel guide-gallery__item">
                    <img src="${item.src}" alt="${escapeHtml(item.caption)}" width="640" height="360" loading="lazy" decoding="async" />
                    <figcaption>${escapeHtml(item.caption)}</figcaption>
                  </figure>`,
                )
                .join('')}
            </div>`
          : ''
      }

      ${
        tools.length
          ? `<section class="panel guide-tools-panel">
              <h2>Tools used in this guide</h2>
              <div class="guide-tools__grid">
                ${tools
                  .map(
                    (t) => `<a class="guide-tool-link" href="${t.route}">
                      ${t.thumbnail ? `<img class="guide-tool-link__thumb" src="${t.thumbnail}" alt="" width="320" height="180" loading="lazy" decoding="async" />` : ''}
                      <div class="guide-tool-link__body">
                        <strong>${escapeHtml(t.name)} →</strong>
                        <span>${escapeHtml(t.description)}</span>
                      </div>
                    </a>`,
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <section class="panel guide-more-panel">
        <h2>More Asset Bench guides</h2>
        <div class="guide-more__grid">
          ${others
            .map(
              (o) => `<a class="guide-more__card" href="/guides/${o.slug}">
                ${o.image ? `<img src="${o.image}" alt="" width="320" height="180" loading="lazy" decoding="async" />` : ''}
                <div>
                  <span class="guide-more__cat">${escapeHtml(o.category)}</span>
                  <strong>${escapeHtml(o.title)}</strong>
                </div>
              </a>`,
            )
            .join('')}
        </div>
      </section>
    </article>
  `;

  section.appendChild(renderLowerAdvert());
  return section;
}
