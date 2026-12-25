/**
 * Reusable AssetBench Studio Workbench chrome helpers (Simple Physics layout).
 * Produces the pinned dark-navy + amber header bar, pipeline step strip, and
 * common SVG icons shared across all rebuilt tools.
 */

export const wbIcon = (paths, cls = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${cls ? ` class="${cls}"` : ''} aria-hidden="true">${paths}</svg>`;

export const WB_ICONS = {
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86 1.82 18a1.5 1.5 0 0 0 1.29 2.25h17.78A1.5 1.5 0 0 0 22.18 18L13.71 3.86a1.5 1.5 0 0 0-2.42 0Z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  play: '<polygon points="5 3 19 12 5 21 5 3"/>',
};

/**
 * Renders the 48px Simple Physics-style studio header bar.
 */
export function wbHeader({
  title,
  subtitle,
  actionId = '',
  actionLabel = 'Export GLB',
  statusId = '',
  statusText = '',
  disabled = false,
}) {
  return `
    <header class="ab-wb__header">
      <div class="ab-wb__brand">
        <a class="ab-wb__logo" href="/" aria-label="AssetBench Home">
          <span class="ab-wb__logo-icon">${wbIcon(WB_ICONS.box)}</span>
          <span class="ab-wb__wordmark">ASSET <b>BENCH</b></span>
        </a>
        <span class="ab-wb__divider" aria-hidden="true"></span>
        <div class="ab-wb__titles">
          <h1 class="ab-wb__title">${title}</h1>
          <span class="ab-wb__subtitle">${subtitle}</span>
        </div>
      </div>
      <div class="ab-wb__header-right">
        ${statusId ? `<span class="ab-wb__status-pill" id="${statusId}">${statusText}</span>` : ''}
        ${actionId ? `<button type="button" class="ab-wb__btn ab-wb__btn--amber" id="${actionId}"${disabled ? ' disabled' : ''}>${actionLabel}</button>` : ''}
      </div>
    </header>
  `;
}

/**
 * Renders the 40px numbered step/pipeline bar with arrows & emerald checks.
 * Each item: { num, label, active?, href?, attrs?, countAttr? }
 */
export function wbPipeline(steps, ariaLabel = 'Tool workflow pipeline', navClass = '') {
  return `
    <nav class="ab-wb__pipeline${navClass ? ` ${navClass}` : ''}" aria-label="${ariaLabel}">
      ${steps
        .map((s, i) => {
          const tag = s.href ? 'a' : 'button';
          const baseAttr = s.href ? `href="${s.href}"` : 'type="button"';
          const cls = `ab-wb__step${s.active ? ' is-active' : ''}${s.extraClass ? ` ${s.extraClass}` : ''}`;
          return `
            <span class="ab-wb__step-wrap">
              <${tag} class="${cls}" ${baseAttr} ${s.attrs ?? ''}>
                <span class="ab-wb__step-num">${s.num ?? i + 1}</span>
                <span>${s.label}</span>
                ${s.countAttr ? `<span class="ab-wb__step-count" ${s.countAttr}></span>` : ''}
                ${wbIcon(WB_ICONS.check, 'ab-wb__step-check')}
              </${tag}>
              ${i < steps.length - 1 ? '<span class="ab-wb__arrow" aria-hidden="true">→</span>' : ''}
            </span>
          `;
        })
        .join('')}
    </nav>
  `;
}
