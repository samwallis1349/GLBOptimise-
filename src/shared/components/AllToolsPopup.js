import { CHECKOUT_URL, PRICE_LABEL, SITE_PACK_CHECKOUT_URL, SITE_PACK_DOWNLOADS_LIMIT, SITE_PACK_PRICE_LABEL, isUnlocked } from '../config/billing.js';
import { listedTools } from '../config/tools.js';
import { isWidgetWindowMode } from './ToolWidget.js';
import './allToolsPopup.css';

const DISMISS_KEY = 'ab_all_tools_popup_dismissed_at';
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours after user closes it
const SHOW_DELAY_MS = 20000;
const HIDDEN_PATHS = new Set(['/', '/pricing', '/thanks', '/vault/thanks', '/keys', '/checkout', '/backroom']);

function isDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {}
}

function shouldHideForRoute() {
  return HIDDEN_PATHS.has(location.pathname);
}

function hasBlockingOverlay() {
  return Boolean(document.querySelector('.modal-overlay, .welcome-modal-overlay, .uses-paywall, .spp-overlay.spp-open, dialog[open]'));
}

/**
 * Compact bottom-left pop-up nudging visitors toward All Access (every current & future tool for £15 once).
 * Respects existing licences, checkout/pricing routes, open modals, and a 24-hour dismiss cooldown.
 */
export function initAllToolsPopup() {
  if (isWidgetWindowMode() || isUnlocked()) return;

  let el = null;
  let timer = 0;

  const remove = () => {
    clearTimeout(timer);
    if (!el) return;
    el.classList.remove('is-open');
    const target = el;
    el = null;
    setTimeout(() => target.remove(), 220);
  };

  const mount = (force = false) => {
    if (el || isUnlocked() || shouldHideForRoute()) return;
    if (!force && (isDismissed() || hasBlockingOverlay())) {
      if (!force && !isDismissed()) {
        timer = setTimeout(() => mount(false), 4000);
      }
      return;
    }

    const toolCount = listedTools().length;
    el = document.createElement('aside');
    el.className = 'ab-alltools-pop';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Unlock all Asset Bench tools');
    el.innerHTML = `
      <div class="ab-alltools-pop__card">
        <button type="button" class="ab-alltools-pop__close" aria-label="Dismiss offer">✕</button>
        <div class="ab-alltools-pop__head">
          <img class="ab-alltools-pop__logo" src="/branding/asset-bench-logo.png" alt="" width="34" height="34" />
          <div>
            <span class="ab-alltools-pop__eyebrow">✦ ALL ACCESS · ONE-OFF</span>
            <h3 class="ab-alltools-pop__title">Unlock all ${toolCount} tools forever</h3>
          </div>
        </div>
        <p class="ab-alltools-pop__desc">
          Pay <strong>${PRICE_LABEL}</strong> for unlimited downloads across every tool + 1,000 Cloud API calls/mo — or unlock any tool unlimited for <strong>£3</strong>, or grab <a href="${SITE_PACK_CHECKOUT_URL}" style="color:#fbbf24;font-weight:700;text-decoration:underline">${SITE_PACK_DOWNLOADS_LIMIT} site-wide downloads for ${SITE_PACK_PRICE_LABEL}</a>.
        </p>
        <div class="ab-alltools-pop__actions">
          <a class="ab-alltools-pop__cta" href="${CHECKOUT_URL}">Unlock All Tools · ${PRICE_LABEL} →</a>
          <a class="ab-alltools-pop__more" href="/pricing">Details</a>
        </div>
        <p class="ab-alltools-pop__trust">🔒 Secure Stripe checkout · Card, Apple Pay &amp; Google Pay</p>
      </div>
    `;

    el.querySelector('.ab-alltools-pop__close')?.addEventListener('click', () => {
      markDismissed();
      remove();
    });

    el.querySelector('.ab-alltools-pop__more')?.addEventListener('click', () => {
      remove();
    });

    document.body.appendChild(el);
    requestAnimationFrame(() => el?.classList.add('is-open'));
  };

  const syncRoute = () => {
    if (shouldHideForRoute() || isUnlocked()) {
      remove();
    } else if (!el && !isDismissed()) {
      clearTimeout(timer);
      timer = setTimeout(() => mount(false), SHOW_DELAY_MS);
    }
  };

  window.addEventListener('popstate', syncRoute);
  window.addEventListener('ab:route-change', syncRoute);
  window.addEventListener('ab:license-change', syncRoute);
  document.addEventListener('click', () => {
    setTimeout(() => {
      if (el && (shouldHideForRoute() || isUnlocked())) remove();
    }, 60);
  });

  // Helper so you can preview the pop-up anytime in DevTools even after dismissing it
  window.__showAllToolsPopup = () => mount(true);

  if (!isDismissed() && !shouldHideForRoute()) {
    timer = setTimeout(() => mount(false), SHOW_DELAY_MS);
  }
}
