import { StatusBadge } from './StatusBadge.js';
import { DIMENSIONS, TOOLS, getCategoryById, getToolDimension } from '../config/tools.js';
import { iconSvg } from '../utils/icons.js';
import { toolClip } from '../config/toolClips.js';
import { TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { isToolWidgetOpen, onToolWidgetChange, openToolWidget } from './ToolWidget.js';

/**
 * Renders a single tool card from a tool registry entry
 * (see src/shared/config/tools.js).
 *
 * Anatomy, top to bottom: a slim window bar (tool icon, category, numbered
 * pill), the tool's own artwork inset as a framed preview, then a two-tone title, a spec line, three
 * feature chips, the description, and a footer holding status + the call to
 * action. Everything on the card is derived from the registry entry — there
 * is no per-tool markup anywhere, and nothing here loads an asset the app
 * doesn't already ship.
 *
 * Three derivations do the work that would otherwise need hand-written HTML
 * per card:
 *
 *  - the index pill counts the tool's position in TOOLS, so reordering the
 *    registry renumbers every card automatically;
 *  - the title splits on its last word, which is the distinguishing one in
 *    every name the registry uses (Reduce *Polys*, Rig *Inspector*), and
 *    that word takes the accent colour;
 *  - the spec line reuses the `keywords` already stored for search rather
 *    than introducing a second copy of the same prose as the description.
 *
 * Hover lighting is not implemented here: shared/effects/CursorSpotlight.js
 * already tracks `.tool-card`, sets `--card-mx`/`--card-my` and toggles
 * `.is-lit`. This card is built to catch that light (see components.css)
 * rather than to run its own pointer listeners — 17 cards each with their
 * own listener is exactly the cost that system exists to avoid.
 *
 * Options: `index` overrides the numbered pill (for pages that show tools
 * in their own order), and `featured` renders the double-width variant
 * using the tool's wide `banner` artwork. `headline` renders a full-row
 * card with the artwork (wide `banner` when the tool has one, else the
 * square thumbnail) beside the body, for the most-used tool at the top of a grid.
 * `price` puts the tool's one-off price on the artwork (£3, or nothing for a free tool).
 *
 * @param {import('../config/tools.js').TOOLS[number]} tool
 * @param {{ index?: number, featured?: boolean, headline?: boolean, price?: boolean }} [options]
 * @returns {HTMLElement}
 */
export function ToolCard(tool, { index: displayIndex, featured = false, headline = false, price = false } = {}) {
  const category = getCategoryById(tool.category);
  const isAvailable = tool.status === 'available' || tool.status === 'beta';

  const card = document.createElement('a');
  const wide = featured && Boolean(tool.banner);
  card.className = `tool-card${wide ? ' tool-card--featured' : ''}${headline ? ' tool-card--headline' : ''}${headline && tool.banner ? ' tool-card--headline-banner' : ''}${tool.cardTheme ? ` tool-card--${tool.cardTheme}` : ''}`;
  card.href = tool.route;
  card.dataset.status = tool.status;
  card.dataset.dim = getToolDimension(tool).id;
  if (category) card.style.setProperty('--card-accent', `var(${category.accent})`);

  const position = displayIndex ?? TOOLS.indexOf(tool) + 1;
  const index = String(position > 0 ? position : 0).padStart(2, '0');
  const headlineBanner = headline && Boolean(tool.banner);
  const image = wide || headlineBanner ? tool.banner : tool.thumbnail;

  card.innerHTML = `
    <div class="tool-card__bar">
      ${iconSvg(tool.icon, { class: 'tool-card__bar-icon' })}
      <span class="tool-card__bar-label">${escapeHtml(category?.label ?? 'Tool')}</span>
      ${dimensionTag(tool)}
      <span class="tool-card__index">${headline ? 'Most used · ' : wide ? 'New · ' : ''}#${index}</span>
    </div>

    <div class="tool-card__visual${image ? ' tool-card__visual--photo' : ''}">
      ${
        image
          ? `<img class="tool-card__visual-img" src="${escapeAttr(image)}" alt="" ${wide || headline ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />`
          : iconSvg(tool.icon, { class: 'tool-card__visual-icon' })
      }
      <span class="tool-card__scan" aria-hidden="true"></span>
      ${tool.free ? '<span class="tool-card__free">Free tool</span>' : ''}
      ${price && !tool.free && toolProduct(tool.id) ? `<span class="tool-card__price"><b>${TOOL_PRICE_LABEL}</b> · unlimited</span>` : ''}
    </div>

    <div class="tool-card__body">
      <h3 class="tool-card__name">${accentTitle(tool.name)}</h3>
      ${specLine(tool) ? `<p class="tool-card__spec">${specLine(tool)}</p>` : ''}
      ${featureChips(tool)}
      ${formatsLine(tool)}
      <p class="tool-card__description">${escapeHtml(tool.description)}</p>
      <div class="tool-card__footer"></div>
    </div>
  `;

  const footer = card.querySelector('.tool-card__footer');
  if (tool.status !== 'available') footer.appendChild(StatusBadge(tool.status)); // 16 Nov: no 'Available' on every card

  const cta = document.createElement('span');
  cta.className = `tool-card__cta${isAvailable ? '' : ' tool-card__cta--soon'}`;
  cta.innerHTML = isAvailable
    ? `<span>Open Tool</span><svg class="tool-card__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13"/><path d="m12 5 7 7-7 7"/></svg>`
    : '<span>Coming soon</span>';
  footer.appendChild(cta);

  if (isAvailable) {
    const popBtn = document.createElement('button');
    popBtn.type = 'button';
    popBtn.className = 'bento-card__popout tool-card__popout';
    popBtn.title = `Pop out ${tool.name} as a resizable external desktop widget (stays open while you browse Asset Bench, closes when you leave the site)`;
    popBtn.setAttribute('aria-pressed', String(isToolWidgetOpen(tool.id)));
    popBtn.innerHTML = `${iconSvg('popout', { class: 'bento-card__popout-icon' })}<span>${isToolWidgetOpen(tool.id) ? 'Active' : 'Pop out'}</span>`;
    popBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openToolWidget(tool, { detach: true });
    });
    onToolWidgetChange(({ open, tool: active }) => {
      if (!card.isConnected) return;
      const isThisOpen = open && active?.id === tool.id;
      popBtn.setAttribute('aria-pressed', String(isThisOpen));
      const span = popBtn.querySelector('span');
      if (span) span.textContent = isThisOpen ? 'Active' : 'Pop out';
    });
    footer.appendChild(popBtn);
  }

  attachHoverClip(card, toolClip(tool.id));

  return card;
}

const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * Plays the tool's clip over the card artwork while the pointer is on the
 * card. The video element is only made on the first hover, so a grid of 28
 * cards downloads nothing extra until someone points at one. Touch screens
 * keep the still artwork.
 */
function attachHoverClip(card, clip) {
  if (!clip || !canHover) return;
  const visual = card.querySelector('.tool-card__visual');
  let video = null;
  let hovering = false;
  let preloadObserver = null;
  const ensureVideo = () => {
    if (video) return video;
    video = document.createElement('video');
    video.className = 'tool-card__clip';
    video.src = clip.src;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('playing', () => {
      if (hovering) card.classList.add('is-playing');
    });
    visual.appendChild(video);
    return video;
  };

  if (typeof IntersectionObserver === 'function') {
    preloadObserver = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      ensureVideo();
      preloadObserver.disconnect();
    }, { rootMargin: '320px 0px', threshold: 0 });
    preloadObserver.observe(card);
  }
  card.addEventListener('pointerenter', () => {
    hovering = true;
    ensureVideo().play().catch(() => {});
  });
  card.addEventListener('pointerleave', () => {
    hovering = false;
    if (!video) return;
    video.pause();
    card.classList.remove('is-playing');
  });
}

/**
 * Splits a tool name so its last word carries the accent colour — the last
 * word is the distinguishing one in every registry name (Optimise *GLB*,
 * Model *Splitter*). An ampersand is pulled across with the word that
 * follows it so "GLB Builder, Merger & Animator" doesn't break as "… &" / "Merger".
 */
export function accentTitle(name) {
  const words = String(name).trim().split(/\s+/);
  if (words.length < 2) return `<span class="accent">${escapeHtml(name)}</span>`;

  let tailCount = 1;
  if (words[words.length - 2] === '&') tailCount = 2;

  const head = words.slice(0, words.length - tailCount).join(' ');
  const tail = words.slice(words.length - tailCount).join(' ');
  return `${escapeHtml(head)} <span class="accent">${escapeHtml(tail)}</span>`;
}

/**
 * The 2D / 3D / 3D → 2D tag every tool card carries (DIMENSIONS in config/tools.js).
 * Its colour, and the card border's, come from the card's `data-dim` (components.css).
 */
export function dimensionTag(tool) {
  const dim = getToolDimension(tool);
  return `<span class="dim-tag dim-tag--${dim.id}" title="${escapeHtml(dim.title)}">${escapeHtml(dim.label)}</span>`;
}

/** One line saying what the 2D / 3D / 3D → 2D tags and border colours mean. */
export function dimensionLegend() {
  return `<p class="dim-legend">${DIMENSIONS.map((d) => `<span class="dim-legend__item" data-dim="${d.id}"><span class="dim-tag dim-tag--${d.id}">${escapeHtml(d.label)}</span>${escapeHtml(d.title)}</span>`).join('')}</p>`;
}

/**
 * The small uppercase spec line under the title, built from the `keywords`
 * the registry already stores for search. Long keywords are skipped rather
 * than truncated — a spec line should read as terse labels, and a clipped
 * word reads as a bug.
 */
function specLine(tool) {
  const parts = (tool.keywords ?? [])
    .filter((word) => typeof word === 'string' && word.length <= 12)
    .slice(0, 3)
    .map((word) => escapeHtml(word));
  return parts.length ? parts.join(' <span class="tool-card__spec-dot">·</span> ') : '';
}

/**
 * Three compact benefit chips. Icons come from the app's own hand-authored
 * set (shared/utils/icons.js); a tool without `features` simply renders no
 * chip row rather than falling back to invented labels.
 */
export function featureChips(tool) {
  const features = (tool.features ?? []).slice(0, 3);
  if (!features.length) return '';

  return `
    <ul class="tool-card__features">
      ${features
        .map(
          (feature) => `
        <li class="tool-card__feature">
          ${iconSvg(feature.icon, { class: 'tool-card__feature-icon' })}
          <span>${escapeHtml(feature.label)}</span>
        </li>`
        )
        .join('')}
    </ul>
  `;
}

export function formatsLine(tool) {
  const list = tool?.acceptedFormats;
  if (!Array.isArray(list) || !list.length) return '';
  return `<p class="tool-card__formats" aria-label="Accepted formats"><span class="tool-card__formats-label">Accepts</span> ${list.map((f) => `<span class="tool-card__fmt">${escapeHtml(f)}</span>`).join('')}</p>`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}
