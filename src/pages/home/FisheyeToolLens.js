import './fisheye-lens.css';
import './tool-carousel.css';
import { getOrderedTools, PINNED_ORDER } from '../../shared/config/tools.js';
import { cachedUsageRuns, fetchUsageCounts, formatRunCount, rankByUsage } from '../../services/UsageService.js';
import { isToolWidgetOpen, onToolWidgetChange, openToolWidget } from '../../shared/components/ToolWidget.js';
import { toolClip } from '../../shared/config/toolClips.js';
import { iconSvg } from '../../shared/utils/icons.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

/**
 * The tool browser at the top of the home page (1 Dec 2026, user: "change that fisheye chooser for a square image
 * thumbnail chooser faded previous and post tool cards"): the current tool's square picture in the middle, the
 * previous and next tools' pictures smaller and faded either side (click them, the arrows or swipe to move), with
 * its name, description, Open / Pop out and the "All N tools" list beside it. Was a WebGL fisheye glass orb.
 * Keeps its old name and fisheye-* classes so the home page and its layout CSS stay as they are.
 * @returns {{ element: HTMLElement, mount: () => () => void }}
 */
export function FisheyeToolLens() {
  // 1 Dec 2026 (user: "order on most runs"): rank the tool browser by live site-wide runs, like the grids.
  // The free 3D Model Viewer is the home page's own top-left card, so it isn't listed again in this "All N tools" list (same rule as /tools); /glb-viewer stays.
  const listed = getOrderedTools().filter((t) => !t.hideFromToolsPage);
  const ordered = rankByUsage(listed, cachedUsageRuns(), PINNED_ORDER)
    .filter((t) => LIVE_STATUSES.has(t.status) && t.thumbnail);
  const baseTools = (ordered.length ? ordered : listed.filter((t) => t.thumbnail || t.lensThumbnail))
    .map((t) => ({ ...t, _lensSrc: t.lensThumbnail || t.thumbnail }));
  // Feature GLB Builder, Merger & Animator first in the top Tool Browser slider
  const firstIdx = baseTools.findIndex((t) => t.id === 'glb-builder');
  const tools = firstIdx > 0
    ? [baseTools[firstIdx], ...baseTools.slice(0, firstIdx), ...baseTools.slice(firstIdx + 1)]
    : baseTools;

  const section = document.createElement('section');
  section.className = 'fisheye-band container';
  section.setAttribute('aria-label', 'Tool browser');

  const first = tools[0];
  section.innerHTML = `
    <div class="fisheye-card">
      <div class="fisheye-stage tc-stage">
        <button type="button" class="fisheye-nav" data-dir="-1" aria-label="Previous tool">‹</button>
        <div class="tc-track" data-el="track">
          <button type="button" class="tc-tile tc-tile--side tc-tile--prev" data-dir="-1" data-el="prev" aria-label="Previous tool: ${tools[tools.length - 1]?.name || ''}">
            <img src="${tools[tools.length - 1]?._lensSrc || ''}" alt="" width="512" height="512" loading="eager" decoding="async" />
          </button>
          <a class="tc-tile tc-tile--current" href="${first?.route || '/tools'}" data-el="link" aria-label="Open ${first?.name || 'Tool'}">
            <img data-el="current" src="${first?._lensSrc || ''}" alt="${first?.name || ''}" width="768" height="768" loading="eager" decoding="async" />
            <video class="tc-tile__video" data-el="video" muted loop playsinline preload="none" aria-hidden="true"></video>
          </a>
          <button type="button" class="tc-tile tc-tile--side tc-tile--next" data-dir="1" data-el="next" aria-label="Next tool: ${tools[1 % Math.max(tools.length, 1)]?.name || ''}">
            <img src="${tools[1 % Math.max(tools.length, 1)]?._lensSrc || ''}" alt="" width="512" height="512" loading="eager" decoding="async" />
          </button>
        </div>
        <button type="button" class="fisheye-nav" data-dir="1" aria-label="Next tool">›</button>
      </div>
      <div class="fisheye-meta">
        <div class="fisheye-meta__eyebrow">
          <span>Tool Browser</span>
          <span class="fisheye-meta__count" data-el="count">01 / ${String(tools.length).padStart(2, '0')}</span>
          <span class="fisheye-meta__runs" data-el="runs">${formatRunCount(cachedUsageRuns()[first?.id] ?? 0)}</span>
        </div>
        <h3 class="fisheye-meta__name" data-el="name">${first?.name || ''}</h3>
        <p class="fisheye-meta__desc" data-el="desc">${first?.description || ''}</p>
        <div class="fisheye-meta__actions">
          <a class="btn btn--primary fisheye-meta__cta" href="${first?.route || '/tools'}" data-el="cta">Open ${first?.name || 'tool'} →</a>
          <button type="button" class="btn btn--secondary fisheye-meta__popout" data-el="popout" aria-pressed="${first ? isToolWidgetOpen(first.id) : false}" title="Pop out ${first?.name || 'tool'} as a floating widget">
            ${iconSvg('popout', { class: 'fisheye-meta__popout-icon' })}
            <span data-el="popout-label">${first && isToolWidgetOpen(first.id) ? 'Popped out' : 'Pop out'}</span>
          </button>
        </div>
        <details class="fisheye-dropdown" data-el="dropdown">
          <summary class="fisheye-dropdown__summary">
            <span>All ${tools.length} tools · open any link</span>
            <span class="fisheye-dropdown__chev" aria-hidden="true">▾</span>
          </summary>
          <div class="fisheye-dropdown__menu" role="list" aria-label="Links to all Asset Bench tools">
            ${tools
              .map(
                (t, i) => `
                  <a class="fisheye-dropdown__link${i === 0 ? ' is-current' : ''}" href="${t.route}" data-idx="${i}">
                    <span class="fisheye-dropdown__num">${String(i + 1).padStart(2, '0')}</span>
                    <span class="fisheye-dropdown__title">${t.name}</span>
                    <span class="fisheye-dropdown__go" aria-hidden="true">→</span>
                  </a>
                `,
              )
              .join('')}
          </div>
        </details>
        <span class="fisheye-meta__hint">Use ‹ › or click the side cards to flick through tools · click the picture to open it</span>
      </div>
    </div>
  `;

  const link = section.querySelector('[data-el="link"]');
  const track = section.querySelector('[data-el="track"]');
  const currentImg = section.querySelector('[data-el="current"]');
  const hoverVideo = section.querySelector('[data-el="video"]');
  const prevTile = section.querySelector('[data-el="prev"]');
  const nextTile = section.querySelector('[data-el="next"]');
  const countEl = section.querySelector('[data-el="count"]');
  const runsEl = section.querySelector('[data-el="runs"]');
  const nameEl = section.querySelector('[data-el="name"]');
  const descEl = section.querySelector('[data-el="desc"]');
  const ctaEl = section.querySelector('[data-el="cta"]');
  const popoutBtn = section.querySelector('[data-el="popout"]');
  const popoutLabel = section.querySelector('[data-el="popout-label"]');
  const dropdown = section.querySelector('[data-el="dropdown"]');
  const dropdownLinks = [...section.querySelectorAll('.fisheye-dropdown__link')];

  function mount() {
    if (!tools.length) return () => {};

    let disposed = false;
    let index = 0;
    const at = (i) => tools[((i % tools.length) + tools.length) % tools.length];
    // keep the neighbours' pictures warm so flicking is instant
    const preload = (i) => { const img = new Image(); img.decoding = 'async'; img.src = at(i)._lensSrc; };

    const syncPopoutButton = () => {
      const current = tools[index];
      if (!popoutBtn || !current) return;
      const open = isToolWidgetOpen(current.id);
      popoutBtn.setAttribute('aria-pressed', String(open));
      popoutBtn.classList.toggle('is-open', open);
      popoutBtn.title = `Pop out ${current.name} as a floating widget`;
      if (popoutLabel) popoutLabel.textContent = open ? 'Popped out' : 'Pop out';
    };

    const stopClip = () => {
      if (!hoverVideo) return;
      link.classList.remove('is-playing-clip');
      hoverVideo.pause();
    };
    const startClip = () => {
      if (!hoverVideo || reducedMotion) return;
      const clip = toolClip(tools[index]?.id);
      if (!clip) return;
      if (hoverVideo.dataset.src !== clip.src) {
        hoverVideo.dataset.src = clip.src;
        hoverVideo.src = clip.src;
        hoverVideo.load();
      }
      hoverVideo.currentTime = 0;
      const p = hoverVideo.play();
      if (p?.then) {
        p.then(() => { if (!disposed) link.classList.add('is-playing-clip'); }).catch(() => {});
      } else {
        link.classList.add('is-playing-clip');
      }
    };

    const showTool = (nextIdx, dir) => {
      stopClip();
      index = ((nextIdx % tools.length) + tools.length) % tools.length;
      const tool = tools[index];
      const prev = at(index - 1);
      const next = at(index + 1);

      link.href = tool.route;
      link.setAttribute('aria-label', `Open ${tool.name}`);
      currentImg.src = tool._lensSrc;
      currentImg.alt = tool.name;
      prevTile.querySelector('img').src = prev._lensSrc;
      prevTile.setAttribute('aria-label', `Previous tool: ${prev.name}`);
      nextTile.querySelector('img').src = next._lensSrc;
      nextTile.setAttribute('aria-label', `Next tool: ${next.name}`);
      countEl.textContent = `${String(index + 1).padStart(2, '0')} / ${String(tools.length).padStart(2, '0')}`;
      if (runsEl) runsEl.textContent = formatRunCount(cachedUsageRuns()[tool.id] ?? 0);
      nameEl.textContent = tool.name;
      descEl.textContent = tool.description;
      ctaEl.href = tool.route;
      ctaEl.textContent = `Open ${tool.name} →`;
      dropdownLinks.forEach((el, i) => el.classList.toggle('is-current', i === index));
      syncPopoutButton();
      // slide in from the side it came from
      track.classList.remove('is-from-left', 'is-from-right');
      void track.offsetWidth;
      track.classList.add(dir < 0 ? 'is-from-left' : 'is-from-right');
      preload(index + 2);
      preload(index - 2);
    };

    const AUTO_MS = 3800;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    let paused = false;
    let autoTimer = 0;

    const restartAuto = () => {
      clearInterval(autoTimer);
      if (disposed || reducedMotion || tools.length < 2) return;
      autoTimer = setInterval(() => {
        if (disposed || paused || document.hidden || dropdown?.open) return;
        showTool(index + 1, 1);
      }, AUTO_MS);
    };

    // the arrows and the faded side cards both carry data-dir
    const onNav = (e) => {
      const btn = e.target.closest('button[data-dir]');
      if (!btn) return;
      const dir = Number(btn.dataset.dir) || 1;
      showTool(index + dir, dir);
      restartAuto();
    };
    const onPause = () => { paused = true; };
    const onResume = () => { paused = false; };

    const onPopout = () => {
      const tool = tools[index];
      if (!tool) return;
      openToolWidget(tool, { detach: true });
      syncPopoutButton();
    };
    const offWidgetChange = onToolWidgetChange(syncPopoutButton);

    const onDropdownPreview = (e) => {
      const a = e.target.closest('a[data-idx]');
      if (!a) return;
      const nextIdx = Number(a.dataset.idx);
      if (Number.isInteger(nextIdx) && nextIdx !== index) showTool(nextIdx, nextIdx > index ? 1 : -1);
    };
    const onOutsideClick = (e) => {
      if (dropdown?.open && !dropdown.contains(e.target)) dropdown.open = false;
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && dropdown?.open) dropdown.open = false;
    };
    // swipe on phones
    let touchX = null;
    const onTouchStart = (e) => { touchX = e.touches[0]?.clientX ?? null; };
    const onTouchEnd = (e) => {
      if (touchX == null) return;
      const dx = (e.changedTouches[0]?.clientX ?? touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) < 40) return;
      showTool(index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      restartAuto();
    };

    section.addEventListener('click', onNav);
    section.addEventListener('pointerenter', onPause);
    section.addEventListener('pointerleave', onResume);
    link.addEventListener('pointerenter', startClip);
    link.addEventListener('pointerleave', stopClip);
    link.addEventListener('focus', startClip);
    link.addEventListener('blur', stopClip);
    section.addEventListener('focusin', onPause);
    section.addEventListener('focusout', onResume);
    popoutBtn?.addEventListener('click', onPopout);
    dropdown?.addEventListener('pointerover', onDropdownPreview);
    dropdown?.addEventListener('focusin', onDropdownPreview);
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    track.addEventListener('touchstart', onTouchStart, { passive: true });
    track.addEventListener('touchend', onTouchEnd);
    preload(1);
    preload(-1);
    preload(2);
    restartAuto();

    fetchUsageCounts().then(() => {
      if (disposed || !runsEl) return;
      runsEl.textContent = formatRunCount(cachedUsageRuns()[tools[index]?.id] ?? 0);
    });

    return () => {
      disposed = true;
      clearInterval(autoTimer);
      offWidgetChange();
      section.removeEventListener('click', onNav);
      section.removeEventListener('pointerenter', onPause);
      section.removeEventListener('pointerleave', onResume);
      link.removeEventListener('pointerenter', startClip);
      link.removeEventListener('pointerleave', stopClip);
      link.removeEventListener('focus', startClip);
      link.removeEventListener('blur', stopClip);
      section.removeEventListener('focusin', onPause);
      section.removeEventListener('focusout', onResume);
      popoutBtn?.removeEventListener('click', onPopout);
      dropdown?.removeEventListener('pointerover', onDropdownPreview);
      dropdown?.removeEventListener('focusin', onDropdownPreview);
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
      track.removeEventListener('touchstart', onTouchStart);
      track.removeEventListener('touchend', onTouchEnd);
    };
  }

  return { element: section, mount };
}
