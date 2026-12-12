import { CHECKOUT_URL, FULL_ACCESS_CHECKOUT_URL, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, isUnlocked } from '../config/billing.js';
import { TOOL_PRICE_LABEL } from '../config/toolProducts.js';
import { listedTools } from '../config/tools.js';
import { isWidgetWindowMode } from './ToolWidget.js';
import './allToolsPopup.css';

const DISMISS_KEY = 'ab_all_tools_popup_dismissed_at';
const FLOATING_PROMO_KEY = 'ab_floating_promo_shown';
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours after user closes it
const SHOW_DELAY_MS = 45000; // Delayed trigger (or exit intent after 8s)
const EXIT_MIN_TIME_MS = 8000;
const HIDDEN_PATHS = new Set(['/', '/pricing', '/thanks', '/vault/thanks', '/keys', '/checkout', '/backroom', '/colouring-studio', '/line-studio']);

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
  return Boolean(document.querySelector('.modal-overlay, .welcome-modal-overlay, .uses-paywall, .spp-overlay.spp-open, .promo-bot__nudge, .promo-bot.is-open, dialog[open]'));
}

function otherFloatingPromoShown() {
  try {
    const shown = sessionStorage.getItem(FLOATING_PROMO_KEY);
    return Boolean(shown && shown !== 'alltools');
  } catch {
    return false;
  }
}

function claimFloatingPromo() {
  try {
    sessionStorage.setItem(FLOATING_PROMO_KEY, 'alltools');
  } catch {}
  document.querySelector('.promo-bot__nudge')?.remove();
}

/**
 * Compact bottom-left pop-up nudging visitors toward Full Access (£7.99/month) and Lifetime (£39.99 once).
 * Respects existing licences, checkout/pricing routes, open modals, and a 24-hour dismiss cooldown.
 */
export function initAllToolsPopup() {
  if (isWidgetWindowMode() || isUnlocked()) return;

  let el = null;
  let timer = 0;
  let pageOpenedAt = Date.now();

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
    if (!force && (isDismissed() || otherFloatingPromoShown() || hasBlockingOverlay())) {
      if (!force && !isDismissed() && !otherFloatingPromoShown()) {
        timer = setTimeout(() => mount(false), 6000);
      }
      return;
    }
    claimFloatingPromo();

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
            <span class="ab-alltools-pop__eyebrow">✦ FULL ACCESS · RECOMMENDED</span>
            <h3 class="ab-alltools-pop__title">Unlock all ${toolCount} tools</h3>
          </div>
        </div>
        <p class="ab-alltools-pop__desc">
          Get unlimited downloads across every tool + 1,000 Cloud API calls/mo for <strong>${FULL_ACCESS_PRICE_LABEL}</strong> (cancel any time), pay <a href="${CHECKOUT_URL}" style="color:#fbbf24;font-weight:700;text-decoration:underline">${PRICE_LABEL} for Lifetime</a>, or unlock any single tool for <strong>${TOOL_PRICE_LABEL}</strong>.
        </p>
        <div class="ab-alltools-pop__actions">
          <a class="ab-alltools-pop__cta" href="${FULL_ACCESS_CHECKOUT_URL}">Get Full Access · ${FULL_ACCESS_PRICE_LABEL} →</a>
          <a class="ab-alltools-pop__more" href="/pricing">All plans</a>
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
    pageOpenedAt = Date.now();
    if (shouldHideForRoute() || isUnlocked()) {
      remove();
    } else if (!el && !isDismissed() && !otherFloatingPromoShown()) {
      clearTimeout(timer);
      timer = setTimeout(() => mount(false), SHOW_DELAY_MS);
    }
  };

  // Exit-intent trigger on desktop (only after visitor has engaged for >= 8s)
  document.addEventListener('mouseout', (e) => {
    if (e.relatedTarget || e.clientY > 8) return;
    if (Date.now() - pageOpenedAt < EXIT_MIN_TIME_MS) return;
    mount(false);
  });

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

  if (!isDismissed() && !shouldHideForRoute() && !otherFloatingPromoShown()) {
    timer = setTimeout(() => mount(false), SHOW_DELAY_MS);
  }
}
