import { ALL_TOOLS_FREE, FREE_USES_PER_TOOL, PRICE_LABEL, SITE_PACK_DOWNLOADS_LIMIT, SITE_PACK_PRICE_LABEL } from '../config/billing.js';
import { TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { TOOLS } from '../config/tools.js';
import { hasStoredLicense } from '../../services/LicenseService.js';

const DISMISS_KEY = 'assetbench_trial_banner_dismissed';

function isDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Slim top-of-page banner for visitors without All Access: how the free downloads work. */
export function TrialBanner() {
  if (ALL_TOOLS_FREE || hasStoredLicense() || isDismissed()) return document.createDocumentFragment();

  const bar = document.createElement('div');
  bar.className = 'trial-banner';
  bar.innerHTML = `
    <span>Try every tool freely — ${FREE_USES_PER_TOOL} free downloads per tool, no card needed. Then ${TOOLS.some((t) => toolProduct(t.id)) ? `unlock any tool unlimited for ${TOOL_PRICE_LABEL}, ` : ''}${SITE_PACK_DOWNLOADS_LIMIT} site-wide downloads for ${SITE_PACK_PRICE_LABEL}, or <a href="/pricing">All Access ${PRICE_LABEL}</a>.</span>
    <button type="button" class="trial-banner__close" aria-label="Dismiss">&times;</button>
  `;

  bar.querySelector('.trial-banner__close').addEventListener('click', () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* nothing to do */
    }
    bar.remove();
  });

  return bar;
}
