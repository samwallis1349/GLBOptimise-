import {
  DESKTOP_COMPAT,
  DESKTOP_PRICE_LABEL,
  desktopCheckoutUrl,
  getDesktopEdition,
} from '../config/desktopCatalog.js';
import '../../pages/desktop/desktop.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Compact Windows Desktop Edition panel rendered on every eligible tool's product page.
 * Distinguishes clearly between the free browser tool and the £9.99 one-time installed
 * Windows Edition, and only exposes a direct purchase/download button for tools whose
 * Windows installer has actually been built and verified.
 */
export function DesktopEditionBar(tool) {
  if (!tool || tool.status === 'paused') return null;
  const ed = getDesktopEdition(tool.id);
  if (!ed || ed.status === 'withdrawn') return null;

  const ready = ed.status === 'available';
  const buyHref = desktopCheckoutUrl(tool.id, tool.route);

  const bar = document.createElement('aside');
  bar.className = 'ab-desk-bar';
  bar.setAttribute('aria-label', `${ed.editionTitle}`);
  bar.innerHTML = `
    <div class="ab-desk-bar__info">
      <div class="ab-desk-bar__top">
        <span class="ab-desk-bar__badge">🪟 Windows Edition</span>
        <strong>${esc(ed.desktopName)} — ${DESKTOP_PRICE_LABEL} one-time</strong>
        <span class="ab-desk-bar__meta">v${esc(ed.version)} · ${esc(ed.downloadSize)} · ${esc(DESKTOP_COMPAT)}</span>
      </div>
      <span class="ab-desk-bar__meta">
        ${ready
          ? `${esc(ed.shortDesc)} Runs 100% locally & offline on Windows (up to 2 PCs, free updates).`
          : `Standalone offline Windows 10/11 edition (${DESKTOP_PRICE_LABEL} once, no subscription) is queued for build. Try the browser tool free above or view available Windows apps.`}
      </span>
    </div>
    <div class="ab-desk-bar__acts">
      ${ready
        ? `<a class="ab-desk-btn ab-desk-btn--gold" href="${esc(buyHref)}">🪟 Buy Windows Edition · ${DESKTOP_PRICE_LABEL}</a>
           <a class="ab-desk-btn ab-desk-btn--ghost" href="/desktop">All Desktop Apps →</a>`
        : `<a class="ab-desk-btn ab-desk-btn--ghost" href="/desktop">🪟 AssetBench Desktop (${DESKTOP_PRICE_LABEL}) →</a>`}
    </div>
  `;
  return bar;
}
