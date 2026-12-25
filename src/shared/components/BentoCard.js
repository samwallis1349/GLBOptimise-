import { StatusBadge } from './StatusBadge.js';
import { iconSvg } from '../utils/icons.js';
import { toolClip } from '../config/toolClips.js';
import { getCategoryById, getToolDimension } from '../config/tools.js';
import { accentTitle, dimensionTag, escapeHtml, featureChips, formatsLine } from './ToolCard.js';
import { isToolWidgetOpen, onToolWidgetChange, openToolWidget } from './ToolWidget.js';
import { openToolApiModal } from './ToolApiModal.js';
import { FREE_USES, isUnlocked } from '../config/billing.js';
import { TOOL_PRICE_LABEL } from '../config/toolProducts.js';

/** What it costs to use the tool, on the card itself. */
function accessLine(tool) {
  if (tool.free) return '<b>Free</b>, no limits';
  if (isUnlocked(tool.id)) return '<b>Unlocked</b>';
  return `<b>${FREE_USES} free</b>, then ${TOOL_PRICE_LABEL} once`;
}

const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One tool tile on the /tools bento grid: the tool's 16:9 clip poster on top
 * (its square thumbnail when it has no clip), then its icon tab, name,
 * status, chips, description and Open Tool.
 *
 * Pointing at the card plays the tool's clip (public/media/clips) over the
 * poster. The video element is only made on the first hover, so the page
 * downloads no video until someone points at a card; touch screens and
 * reduced-motion visitors keep the still.
 *
 * Cards sit under their category's heading, so they don't repeat the
 * category. The 2D / 3D tag sits on the poster and `data-dim` colours the
 * border (bento.css). The page sets each card's span (--span-c / --span-r) and adds
 * `bento-card--wide` when a card fills a short last row.
 *
 * @param {import('../config/tools.js').TOOLS[number]} tool
 * @returns {HTMLElement}
 */
export function BentoCard(tool, { runs } = {}) {
  const isAvailable = tool.status === 'available' || tool.status === 'beta';
  const category = getCategoryById(tool.category);
  const clip = toolClip(tool.id);
  const still = tool.thumbnail ?? clip?.poster; // the artwork, not a shrunken screenshot of the interface

  const card = document.createElement(tool.liveViewer ? 'div' : 'a');
  card.className = tool.isNew ? 'bento-card bento-card--new' : 'bento-card';
  if (tool.liveViewer) card.dataset.href = tool.route;
  else card.href = tool.route;
  card.dataset.status = tool.status;
  card.dataset.dim = getToolDimension(tool).id;
  if (category) card.dataset.category = category.id;

  const cta = isAvailable
    ? (tool.liveViewer
        ? `<a class="bento-card__cta" href="${tool.route}"><span>Open Tool</span><span aria-hidden="true">→</span></a>`
        : `<span class="bento-card__cta"><span>Open Tool</span><span aria-hidden="true">→</span></span>`)
    : '<span class="bento-card__cta bento-card__cta--soon"><span>Coming soon</span></span>';

  card.innerHTML = `
    <div class="bento-card__art">
      ${
        still
          ? `<img class="bento-card__still" src="${still}" alt="" width="640" height="360" loading="lazy" decoding="async"${tool.thumbPosition ? ` style="object-position:${escapeHtml(tool.thumbPosition)}"` : ''} />`
          : iconSvg(tool.icon, { class: 'bento-card__art-icon' })
      }
      ${dimensionTag(tool)}
      ${clip && canHover && !reduceMotion ? '<span class="bento-card__play" aria-hidden="true">▶ Preview</span>' : ''}
      ${tool.free ? '<span class="bento-card__free">Free tool</span>' : ''}
      ${tool.sticker ? `<span class="bento-card__sticker">${escapeHtml(tool.sticker)}</span>` : ''}
    </div>
    <div class="bento-card__body">
      ${category ? `<div class="bento-card__category">${escapeHtml(category.label)}</div>` : ''}
      <div class="bento-card__top">
        <span class="bento-card__tab" aria-hidden="true">${iconSvg(tool.icon, { class: 'bento-card__tab-icon' })}</span>
        <h3 class="bento-card__name">${tool.liveViewer ? `<a class="bento-card__title-link" href="${tool.route}">${accentTitle(tool.name)}</a>` : accentTitle(tool.name)}</h3>
        <span class="bento-card__badges"></span>
      </div>
      ${featureChips(tool)}
      ${formatsLine(tool)}
      <p class="bento-card__description" title="${escapeHtml(tool.description).replace(/"/g, '&quot;')}">${escapeHtml(tool.description)}</p>
      ${
        tool.cardDemo
          ? `<div class="bento-demo-box">
              <div class="bento-demo-box__meta">
                <span class="bento-demo-box__eyebrow">${escapeHtml(tool.cardDemo.eyebrow)}</span>
                <strong class="bento-demo-box__title">${escapeHtml(tool.cardDemo.title)}</strong>
                <small class="bento-demo-box__sub">${escapeHtml(tool.cardDemo.sub)}</small>
              </div>
              <button type="button" class="bento-demo-box__btn" data-demo-href="${escapeHtml(tool.cardDemo.href)}">
                ${iconSvg('zap', { class: 'bento-demo-box__icon' })}
                <span>${escapeHtml(tool.cardDemo.cta)}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>`
          : ''
      }
      ${isAvailable ? `<p class="bento-card__access">${accessLine(tool)}</p>` : ''}
      <div class="bento-card__footer">
        ${cta}
        <div class="bento-card__actions">
          ${
            isAvailable
              ? `<button type="button" class="bento-card__popout" title="Pop out ${escapeHtml(tool.name)} as a resizable external desktop widget (stays open while you browse Asset Bench, closes when you leave the site)" aria-pressed="${isToolWidgetOpen(tool.id)}">${iconSvg('popout', { class: 'bento-card__popout-icon' })}<span>${isToolWidgetOpen(tool.id) ? 'Active' : 'Pop-out'}</span></button>`
              : ''
          }
          ${
            tool.api
              ? `<button type="button" class="bento-card__api" title="Use ${escapeHtml(tool.name)} via the Cloud API (${escapeHtml(tool.api.endpoint)})">${iconSvg('sparkles', { class: 'bento-card__api-icon' })}<span>API Call</span></button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  if (tool.liveViewer) mountLiveViewer(card);

  if (tool.cardDemo) {
    card.querySelector('.bento-demo-box__btn')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.location.assign(tool.cardDemo.href);
    });
  }

  if (tool.api) {
    const openApi = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openToolApiModal(tool);
    };
    card.querySelector('.bento-card__api')?.addEventListener('click', openApi);
  }

  const popoutBtn = card.querySelector('.bento-card__popout');
  if (popoutBtn) {
    popoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openToolWidget(tool, { detach: true });
    });
    onToolWidgetChange(({ open, tool: active }) => {
      if (!card.isConnected) return;
      const isThisOpen = open && active?.id === tool.id;
      popoutBtn.setAttribute('aria-pressed', String(isThisOpen));
      const span = popoutBtn.querySelector('span');
      if (span) span.textContent = isThisOpen ? 'Active' : 'Pop-out';
    });
  }

  // 16 Nov review: every live tool said 'Available' - only the meaningful statuses (Beta, Coming soon...) show.
  if (tool.status !== 'available') card.querySelector('.bento-card__badges').appendChild(StatusBadge(tool.status));
  if (tool.cardVideo && canHover && !reduceMotion) playOnHover(card, tool.cardVideo.src);
  else if (clip && canHover && !reduceMotion) playOnHover(card, clip.src);
  return card;
}

/**
 * A tool's card video (tools.js `cardVideo: { src, after }`; 14 Nov, user: "put this .mp4 on the motionforge tool after
 * 4 seconds of the current thumbnail image"): the thumbnail shows for `after` ms, the video plays once over it, then it
 * fades back to the thumbnail and goes round again. Only while the card is on screen; the video isn't downloaded until
 * the card first comes into view.
 */
function cycleVideo(card, { src, after = 4000 }) {
  const art = card.querySelector('.bento-card__art');
  let video = null;
  let timer = 0;
  let visible = false;
  const wait = () => {
    clearTimeout(timer);
    if (visible) timer = setTimeout(play, after);
  };
  const play = () => {
    if (!visible || !card.isConnected) return;
    if (!video) {
      video = document.createElement('video');
      video.className = 'bento-card__clip';
      video.src = src;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('aria-hidden', 'true');
      video.addEventListener('playing', () => card.classList.add('is-playing'));
      video.addEventListener('ended', () => { card.classList.remove('is-playing'); wait(); });
      art.appendChild(video);
    }
    video.currentTime = 0;
    video.play().catch(() => wait());
  };
  if (typeof IntersectionObserver !== 'function') { visible = true; wait(); return; }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { if (!card.classList.contains('is-playing')) wait(); }
    else { clearTimeout(timer); video?.pause(); card.classList.remove('is-playing'); }
  }, { threshold: 0.4 }).observe(card);
}

/**
 * Spans for a bento grid on 12 columns: the first tool takes the big panel
 * (8 × 2), the next two stack beside it, and the rest follow three to a row,
 * so every card is the same size. A short last row widens to fill: one card
 * spans all 12, two take 6 each (both drawn side by side, see bento.css).
 */
export function layoutSpans(count) {
  const spans = [{ cols: 8, rows: 2 }, { cols: 4, rows: 1 }, { cols: 4, rows: 1 }].slice(0, count);
  const rest = count - spans.length;
  const lastRow = rest % 3;
  for (let i = 0; i < rest; i += 1) {
    const inLastRow = lastRow && i >= rest - lastRow;
    spans.push({ cols: inLastRow ? 12 / lastRow : 4, rows: 1 });
  }
  return spans;
}

/** Plays the clip over the poster while the pointer is on the card, from the start each time. */
function playOnHover(card, src) {
  const art = card.querySelector('.bento-card__art');
  let video = null;
  let hovering = false;
  let preloadObserver = null;
  const ensureVideo = () => {
    if (video) return video;
    video = document.createElement('video');
    video.className = 'bento-card__clip';
    video.src = src;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('playing', () => {
      if (hovering) card.classList.add('is-playing');
    });
    art.appendChild(video);
    return video;
  };

  // Fetch and decode the short clip shortly before its card is likely to be
  // hovered, so playback does not begin with a visible buffering pause.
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
 * 1 Dec 2026 (user: "put the viewer in the tool card thumbnail on the home page so they can drag and view their glb
 * straight away"): the 3D Model Viewer's card holds the real viewer (pages/vault/fileViewer.js) over its thumbnail.
 * The card is a link, so clicks inside the viewer never navigate: the drop box and "Open another" open the file
 * picker by hand, and the toggles work through the viewer's own listeners. three.js loads only when a file arrives.
 */
function mountLiveViewer(card) {
  const art = card.querySelector('.bento-card__art');
  if (!art) return;
  const slot = document.createElement('div');
  slot.className = 'bento-live';
  art.append(slot);
  // 3 Dec 2026 (user: "put a free sticker on the drag and drop viewport on homepage"): sits above the viewer
  const free = document.createElement('span');
  free.className = 'bento-live__free';
  free.setAttribute('aria-label', 'Free');
  free.textContent = 'FREE';
  art.append(free);
  card.classList.add('bento-card--live');
  // a drag on the model must turn it, not pick up the card's link (the browser drags the <a>, not the canvas)
  card.draggable = false;
  card.addEventListener('dragstart', (e) => { if (e.target === card || slot.contains(e.target)) e.preventDefault(); });
  import('../../pages/vault/fileViewer.js').then(({ mountFileViewer }) => {
    mountFileViewer(slot, {
      title: 'Drop your GLB, FBX or OBJ here to view it',
      initialModel: {
        url: '/vault/models/opt/benchbot-viewer.glb?v=20261211',
        poster: '/vault/benchbot-mascot-sm.webp?v=20261211',
        name: 'AssetBench Bot · rigged',
        clip: 'Samba Dance',
      },
      compactInfo: true,
      spin: false,
      front: true,
    });
    card.classList.add('is-viewing');
    const small = slot.querySelector('.vfv__drop small');
    if (small) small.textContent = 'Free, private model viewer. Drop a file or click to choose one.';
  }).catch(() => slot.remove());
  // Card is a <div> (with real links on the title and Open Tool CTA), so the 3D canvas, <select> animation picker,
  // file inputs and zoom buttons all work natively with zero link-click/drag conflicts.
  // a model in the card makes it the stage: keep it open, and let the card grow to show it
  slot.addEventListener('change', () => card.classList.add('is-viewing'), true);
  slot.addEventListener('drop', () => card.classList.add('is-viewing'), true);
  mountCardDropBox(card, slot);
}

/**
 * 1 Dec 2026 (user: "put a drag and drop your model box on the card right side"): a drop box in the card's text side.
 * A file dropped on it (or picked after a click) goes to the viewer on the left through the viewer's own file input,
 * exactly as if it had been dropped on the viewer. The card is a link, so the box never lets a click or drop navigate.
 */
function mountCardDropBox(card, slot) {
  const body = card.querySelector('.bento-card__body');
  if (!body) return;
  const box = document.createElement('div');
  box.className = 'bento-dropbox';
  box.setAttribute('role', 'button');
  box.tabIndex = 0;
  box.setAttribute('aria-label', 'Drag and drop your 3D model here, or click to choose a file');
  box.innerHTML = `
    ${iconSvg('layers-3', { class: 'bento-dropbox__icon' })}
    <span class="bento-dropbox__text"><b>Drag &amp; drop your model</b><small>GLB · glTF · FBX · OBJ · STL · ZIP, or click to choose. It stays on your device.</small></span>`;
  body.querySelector('.bento-card__footer')?.before(box);

  const viewerInput = () => slot.querySelector('input[type="file"][data-file]');
  const feed = (files) => {
    if (!files?.length) return;
    const input = viewerInput();
    if (!input) return; // viewer still loading; it's quick, and the box stays ready
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    card.querySelector('.bento-card__art')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const pick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    viewerInput()?.click();
  };
  box.addEventListener('click', pick);
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pick(e); });
  for (const type of ['dragenter', 'dragover']) box.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); box.classList.add('is-over'); });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) box.classList.remove('is-over'); });
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    box.classList.remove('is-over');
    feed([...(e.dataTransfer?.files ?? [])]);
  });
}
