import { accountUnlocks } from '../../services/AccountService.js';
import { ALL_TOOLS_FREE } from '../config/billing.js';
import { FREE_ALLOWANCES, SALE, PRO_ON_SALE } from '../config/pricing.js';
import { hasStoredLicense } from '../../services/LicenseService.js';

const DISMISS_KEY = 'assetbench_trial_banner_dismissed';

function isDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/** Slim top-of-page banner for visitors without a full licence: the free exports and the plans. */
export function TrialBanner() {
  if (ALL_TOOLS_FREE || accountUnlocks() || hasStoredLicense() || isDismissed()) return document.createDocumentFragment();

  const bar = document.createElement('div');
  bar.className = 'trial-banner';
  bar.innerHTML = `
    <span>Try every tool free: ${FREE_ALLOWANCES.exportsPerMonth} exports a month, no card needed. Need more? 7 days for ${SALE.pass} (doesn’t renew)${PRO_ON_SALE ? `, or Pro from ${SALE.month} a month` : ''}. <a href="/pricing">See plans</a></span>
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
