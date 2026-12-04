import '../shared/components/seasonal-promo/promo-popup.js';
import '../shared/components/seasonal-promo/promo-popup.css';
import { TOOLS } from '../shared/config/tools.js';

const LAUNCH_SEEN_KEY = 'ab_what_is_seen';
const SESSION_MODAL_KEY = 'ab_promo_modal_shown';
const DEDUPE_MS = 2500;
let installed = false;
let lastOpenAt = 0;

function markSessionPromoShown() {
  try { sessionStorage.setItem(SESSION_MODAL_KEY, '1'); } catch { /* ignore */ }
}

function hasSessionPromoShown() {
  try { return sessionStorage.getItem(SESSION_MODAL_KEY) === '1'; } catch { return false; }
}

function liveToolCount() {
  return TOOLS.filter((t) => t.status === 'available' || t.status === 'beta').length;
}

/** Show the hybrid Launch + Seasonal Promo popup (e.g. on launch or non-tool freebie downloads). */
export function openSeasonalPromoPopup({ source = 'download', force = false } = {}) {
  if (typeof window === 'undefined') return;
  if (!installed) initSeasonalPromoPopup();
  if (!force && document.querySelector('.uses-paywall')) return;
  const now = Date.now();
  if (!force && now - lastOpenAt < DEDUPE_MS) return;
  lastOpenAt = now;
  markSessionPromoShown();
  window.SeasonalPromoPopup?.open({ source });
}

/** Show the hybrid popup on site launch (once per visitor, replacing the old standalone launch popup). */
export function openLaunchHybridPopup() {
  try {
    if (localStorage.getItem(LAUNCH_SEEN_KEY)) return;
  } catch { /* ignore storage errors */ }
  openSeasonalPromoPopup({ source: 'launch', force: true });
}

/** Mount the hybrid popup without auto-opening it, then wire download triggers and Christmas draw submission. */
export function initSeasonalPromoPopup() {
  if (installed || typeof window === 'undefined' || !window.SeasonalPromoPopup) return;
  installed = true;
  window.SeasonalPromoPopup.init({
    theme: 'pine',
    timerMode: 'both',
    autoOpen: false,
    launchHeader: true,
    toolCount: liveToolCount(),
    onClose: () => {
      try { localStorage.setItem(LAUNCH_SEEN_KEY, '1'); } catch { /* ignore */ }
    },
    onDrawSubmit: (email, ticketCode) => {
      fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: `christmas-draw:${ticketCode}` }),
      }).catch(() => {});
    },
  });

  // Catch direct <a download> clicks on non-tool pages (e.g., Shop freebies), at most once per session.
  // Tool downloads are handled by DownloadGate (Saved! toast on free download, pricing popup when blocked).
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || hasSessionPromoShown()) return;
    if (!event.target?.closest?.('a[download]')) return;
    if (TOOLS.some((t) => t.route === location.pathname)) return;
    openSeasonalPromoPopup({ source: 'download' });
  }, false);
}
