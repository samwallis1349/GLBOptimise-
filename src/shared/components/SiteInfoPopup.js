import { listedTools, getOrderedTools, getToolById } from '../config/tools.js';
import { FREE_USES } from '../config/billing.js';
import { cachedUsageRuns, fetchUsageCounts, formatRunCount } from '../../services/UsageService.js';
import { isWidgetWindowMode } from './ToolWidget.js';
import './siteInfoPopup.css';

const HIDDEN_PATHS = new Set(['/illustration', '/backroom', '/shop', '/vault', '/colouring-studio', '/line-studio']);
const CYCLE_MS = 5500;
const SPOTLIGHT_COUNT = 6;

/**
 * Builds the featured tool spotlight list:
 *  - Texture Rewrapper leads first ("use the texture remapper"),
 *  - followed by the top most-popular tools ranked by real site-wide run counts
 *    (falling back to getOrderedTools() when runs tie).
 */
function buildSpotlightTools(runs) {
  const live = getOrderedTools().filter((t) => t.thumbnail);
  const lead = getToolById('texture-rewrapper');
  const others = live
    .filter((t) => t.id !== 'texture-rewrapper')
    .map((t, idx) => ({ tool: t, idx, runs: Math.max(0, Number(runs?.[t.id]) || 0) }))
    .sort((a, b) => b.runs - a.runs || a.idx - b.idx)
    .map((x) => x.tool);

  const list = lead && lead.thumbnail ? [lead, ...others] : others;
  return list.slice(0, SPOTLIGHT_COUNT);
}

/**
 * Permanent right-side floating popup that smoothly glides up and down as the
 * visitor scrolls. Fits cleanly on the right edge with:
 *  1) A compact Asset Bench summary stating what the website does.
 *  2) A cycling Featured Tool ad card (thumbnail + title + short copy + live runs + link)
 *     starting on Texture Rewrapper and rotating through the most-run tools.
 */
export function initSiteInfoPopup() {
  if (isWidgetWindowMode()) return;
  if (document.getElementById('ab-site-info-rail')) return;

  const toolCount = listedTools().length;
  let runsMap = cachedUsageRuns();
  let spotlightTools = buildSpotlightTools(runsMap);
  let activeIdx = 0;
  let paused = false;
  let cycleTimer = 0;

  const aside = document.createElement('aside');
  aside.id = 'ab-site-info-rail';
  aside.className = 'ab-info-rail';
  aside.setAttribute('role', 'complementary');
  aside.setAttribute('aria-label', 'Asset Bench overview and popular tools');

  aside.innerHTML = `
    <button type="button" class="ab-info-rail__tab" aria-expanded="true" aria-label="Toggle Asset Bench overview">
      <span class="ab-info-rail__tab-dot" aria-hidden="true"></span>
      <span class="ab-info-rail__tab-label">About &amp; Tools</span>
    </button>
    <div class="ab-info-rail__card">
      <div class="ab-info-rail__glint" aria-hidden="true"></div>

      <!-- Compact Site Summary Header -->
      <div class="ab-info-rail__intro">
        <div class="ab-info-rail__intro-top">
          <div class="ab-info-rail__eyebrow">
            <img src="/branding/asset-bench-logo.png" alt="" width="14" height="14" />
            <span>Asset Bench · ${toolCount} Tools</span>
          </div>
          <button type="button" class="ab-info-rail__min" title="Dock to edge" aria-label="Dock overview to right edge">›</button>
        </div>
        <p class="ab-info-rail__site-desc">
          Browser-local 3D &amp; 2D game asset suite: optimise GLBs, wrap seamless PBR textures, retarget rigs &amp; export sprites — ${FREE_USES} free downloads per tool.
        </p>
      </div>

      <!-- Cycling Featured Tool Ad Spotlight -->
      <div class="ab-info-rail__ad" data-el="ad">
        <div class="ab-info-rail__ad-bar">
          <span class="ab-info-rail__ad-tag" data-el="tag">Featured Tool</span>
          <span class="ab-info-rail__ad-runs" data-el="runs"></span>
          <div class="ab-info-rail__ad-nav">
            <button type="button" class="ab-info-rail__arrow" data-dir="-1" aria-label="Previous popular tool">‹</button>
            <button type="button" class="ab-info-rail__arrow" data-dir="1" aria-label="Next popular tool">›</button>
          </div>
        </div>

        <a class="ab-info-rail__media" data-el="media-link" href="/texture-rewrapper">
          <img
            class="ab-info-rail__thumb"
            data-el="thumb"
            src="/thumbnails/texture-rewrapper.webp"
            alt="Texture Rewrapper"
            width="480"
            height="270"
            loading="lazy"
            decoding="async"
          />
          <span class="ab-info-rail__badge" data-el="badge">New · 2nd on Bench</span>
        </a>

        <div class="ab-info-rail__body">
          <a class="ab-info-rail__title-link" data-el="title-link" href="/texture-rewrapper">
            <h3 class="ab-info-rail__title" data-el="title">Texture Rewrapper</h3>
          </a>
          <p class="ab-info-rail__desc" data-el="desc"></p>
          <div class="ab-info-rail__dots" data-el="dots" aria-hidden="true"></div>
          <div class="ab-info-rail__actions">
            <a class="ab-info-rail__cta" data-el="cta" href="/texture-rewrapper">Open Tool →</a>
            <a class="ab-info-rail__link" href="/tools">All ${toolCount}</a>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(aside);

  const tabBtn = aside.querySelector('.ab-info-rail__tab');
  const minBtn = aside.querySelector('.ab-info-rail__min');
  const tagEl = aside.querySelector('[data-el="tag"]');
  const runsEl = aside.querySelector('[data-el="runs"]');
  const mediaLink = aside.querySelector('[data-el="media-link"]');
  const thumbEl = aside.querySelector('[data-el="thumb"]');
  const badgeEl = aside.querySelector('[data-el="badge"]');
  const titleLink = aside.querySelector('[data-el="title-link"]');
  const titleEl = aside.querySelector('[data-el="title"]');
  const descEl = aside.querySelector('[data-el="desc"]');
  const dotsEl = aside.querySelector('[data-el="dots"]');
  const ctaEl = aside.querySelector('[data-el="cta"]');

  const renderSpotlight = (idx) => {
    if (!spotlightTools.length) return;
    activeIdx = ((idx % spotlightTools.length) + spotlightTools.length) % spotlightTools.length;
    const tool = spotlightTools[activeIdx];
    const runVal = Math.max(0, Number(runsMap?.[tool.id]) || 0);

    mediaLink.href = tool.route;
    titleLink.href = tool.route;
    ctaEl.href = tool.route;

    thumbEl.src = tool.thumbnail;
    thumbEl.alt = tool.name;
    titleEl.textContent = tool.name;
    descEl.textContent = tool.description;
    ctaEl.textContent = `Try ${tool.name.length > 16 ? 'Tool' : tool.name} →`;

    if (tool.id === 'texture-rewrapper') {
      tagEl.textContent = 'Featured Tool';
      badgeEl.textContent = 'Seamless PBR · ZIP';
    } else {
      tagEl.textContent = `Top Run #${activeIdx}`;
      badgeEl.textContent = 'Most Popular';
    }

    runsEl.textContent = runVal > 0 ? formatRunCount(runVal) : 'Popular';
    dotsEl.innerHTML = spotlightTools
      .map((t, i) => `<span class="ab-info-rail__dot${i === activeIdx ? ' is-active' : ''}" data-dot="${i}" title="${t.name}"></span>`)
      .join('');
  };

  const restartCycle = () => {
    clearInterval(cycleTimer);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    cycleTimer = setInterval(() => {
      if (paused || document.hidden || aside.hidden || aside.classList.contains('is-collapsed')) return;
      renderSpotlight(activeIdx + 1);
    }, CYCLE_MS);
  };

  renderSpotlight(0);
  restartCycle();

  // Refresh with live site-wide run counts so the cycling order always reflects the most popular run tools
  fetchUsageCounts().then(() => {
    const freshRuns = cachedUsageRuns();
    if (!freshRuns || !Object.keys(freshRuns).length) return;
    runsMap = freshRuns;
    const currentId = spotlightTools[activeIdx]?.id;
    spotlightTools = buildSpotlightTools(runsMap);
    const keepIdx = spotlightTools.findIndex((t) => t.id === currentId);
    renderSpotlight(keepIdx >= 0 ? keepIdx : 0);
  });

  aside.addEventListener('click', (e) => {
    const arrow = e.target.closest('.ab-info-rail__arrow');
    if (arrow) {
      const dir = Number(arrow.dataset.dir) || 1;
      renderSpotlight(activeIdx + dir);
      restartCycle();
      return;
    }
    const dot = e.target.closest('[data-dot]');
    if (dot) {
      renderSpotlight(Number(dot.dataset.dot) || 0);
      restartCycle();
    }
  });

  aside.addEventListener('pointerenter', () => { paused = true; });
  aside.addEventListener('pointerleave', () => { paused = false; });
  aside.addEventListener('focusin', () => { paused = true; });
  aside.addEventListener('focusout', () => { paused = false; });

  const setCollapsed = (collapsed) => {
    aside.classList.toggle('is-collapsed', collapsed);
    tabBtn?.setAttribute('aria-expanded', String(!collapsed));
  };

  minBtn?.addEventListener('click', () => setCollapsed(true));
  tabBtn?.addEventListener('click', () => setCollapsed(!aside.classList.contains('is-collapsed')));

  // Tucked as an edge tab wherever it would sit on top of the page (22 Dec 2026: at laptop widths it covered cards and the
  // tools' right-hand panels). Since the full-width layout (23 Dec 2026) there is no spare margin at any size.
  setCollapsed(true);

  const syncRoute = () => {
    const p = location.pathname;
    aside.hidden = HIDDEN_PATHS.has(p) || p.startsWith('/shop/') || p.startsWith('/vault/') || p === '/robot-lair';
  };
  syncRoute();
  window.addEventListener('popstate', syncRoute);
  window.addEventListener('ab:route-change', syncRoute);

  // Smooth scroll-linked vertical motion: glides down & up with page scroll
  // while staying strictly clear of the sticky header and bottom-right Bench Bot.
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const BOTTOM_CLEARANCE = 88; // stays above PromoBot launcher (bottom: 24px, height: 44px)

  const getHeaderClearance = () => {
    const header = document.querySelector('.site-header, header');
    const bottom = header ? header.getBoundingClientRect().bottom : 104;
    return Math.max(112, Math.ceil(Math.max(0, bottom) + 10));
  };

  let currentY = getHeaderClearance();
  let targetY = currentY;
  let rafId = 0;

  const computeTargetY = () => {
    const vh = window.innerHeight || 900;
    const cardH = aside.offsetHeight || 410;
    const minY = getHeaderClearance();
    const maxY = Math.max(minY, vh - cardH - BOTTOM_CLEARANCE);
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll));
    return minY + (maxY - minY) * progress;
  };

  const applyPos = (y) => {
    aside.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
  };

  const tick = () => {
    const diff = targetY - currentY;
    if (Math.abs(diff) < 0.35) {
      currentY = targetY;
      applyPos(currentY);
      rafId = 0;
      return;
    }
    currentY += diff * 0.14;
    applyPos(currentY);
    rafId = requestAnimationFrame(tick);
  };

  const onScrollOrResize = () => {
    targetY = computeTargetY();
    if (reduceMotion) {
      currentY = targetY;
      applyPos(currentY);
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  currentY = computeTargetY();
  targetY = currentY;
  applyPos(currentY);

  window.addEventListener('scroll', onScrollOrResize, { passive: true });
  window.addEventListener('resize', onScrollOrResize, { passive: true });
  window.addEventListener('ab:route-change', () => setTimeout(onScrollOrResize, 120));
}
