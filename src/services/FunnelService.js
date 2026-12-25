import { hasConsent } from './ConsentService.js';
import { isAdminLicense } from './LicenseService.js';
import { emitSitePulse } from './SitePulseBus.js';

/**
 * Sales funnel counters (20 Nov 2026): free_download, paywall_shown and checkout_click, sent to the Worker's anonymous
 * daily counters (worker/api/stats.js PAGE_EVENTS; key_activated is counted on the Worker when a key is activated).
 * GET /api/stats returns them together as `funnel`. Nothing about the visitor is sent, only the event name.
 * Test browsers and the owner's admin key aren't counted. Never throws.
 */
export function trackFunnel(event) {
  try {
    emitSitePulse({ type: 'funnel', label: `Funnel · ${String(event).replace(/_/g, ' ')}`, intensity: 1.05 });
    if (typeof navigator !== 'undefined' && (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent))) return;
    if (isAdminLicense() || !hasConsent('analytics')) return;
    fetch('/api/v1/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {});
  } catch {
    /* counting must never get in the way */
  }
}

let checkoutWatch = false;
/** Counts clicks on any checkout link on the site (All Access, Team, single tools). */
export function watchCheckoutClicks() {
  if (checkoutWatch || typeof document === 'undefined') return;
  checkoutWatch = true;
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (/^\/checkout\b|checkout\.stripe\.com|buy\.stripe\.com/.test(href)) trackFunnel('checkout_click');
  }, true);
}
