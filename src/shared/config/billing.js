import { hasStoredLicense, hasToolLicense } from '../../services/LicenseService.js';
import { FREE_USES, FREE_USES_PER_TOOL, usesLeft } from '../../services/UsesService.js';
import { getToolById } from './tools.js';

/**
 * Every visitor gets FREE_USES_PER_TOOL (3) free downloads per tool, no card needed. Every tool always opens
 * and fully functions; once a tool's free downloads are used, clicking download opens the pricing popup
 * (£3 once to unlock that tool unlimited, £5 Site Pack for 100 site-wide downloads, or £15 All Access forever).
 * The counts live in services/UsesService.js and services/DownloadGate.js spends them.
 */
export { FREE_USES, FREE_USES_PER_TOOL };

/**
 * Temporary: unlocks every tool for everyone and covers the welcome popup with
 * an "all tools free" notice while the Lemon Squeezy store is awaiting
 * verification. Set back to false once live checkout works.
 */
export const ALL_TOOLS_FREE = false;

/** PayPal donation page, offered in the free-tools popup and the footer. */
/**
 * Turn on once PayPal is switched on in Stripe (Settings -> Payment methods); until then the badge doesn't claim it.
 */
export const PAYPAL_ON = false;

/**
 * Under every checkout button (16 Nov, user: "add stripe payment buttons and boast stripe a bit"): "Secure checkout by
 * Stripe" with a lock, then the ways to pay that Stripe Checkout offers here. Card, Apple Pay, Google Pay and Link
 * are on by default in Stripe; PayPal only with PAYPAL_ON. (Was "Card or PayPal accepted" for Lemon Squeezy.)
 */
const LOCK = '<svg class="pay-stripe__lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4.5 6V4.75a3.5 3.5 0 1 1 7 0V6H12a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h.5Zm1.5 0h4V4.75a2 2 0 1 0-4 0V6Z"/></svg>';
export const payMethodsHtml = (cls = 'pay-methods') => `<div class="${cls}">
  <p class="pay-stripe">${LOCK} Secure checkout by <b class="pay-stripe__name">Stripe</b></p>
  <p class="pay-chips" aria-label="Ways to pay"><span>Card</span><span class="pay-chip--apple">Apple Pay</span><span class="pay-chip--google">Google Pay</span><span class="pay-chip--link">Link</span>${PAYPAL_ON ? '<span class="pay-methods__paypal"><b>Pay</b><i>Pal</i></span>' : ''}</p>
</div>`;

export const DONATE_URL = 'https://www.paypal.com/ncp/payment/SUD2ZPA339KCY';

/**
 * All Access: £15 once, every tool unlocked forever, plus the Cloud API's 1,000 operations a month (15 Nov 2026, user:
 * "change the main 10/m to £10 for ever"; it was a £10/month subscription). Team stays monthly.
 */
export const PRICE_LABEL = '£15 once'; // 22 Nov 2026: £15 (was £10); Stripe default price price_1UecbaDI4yFTZUk4eCRLcF4N

/** The price as the plan cards show it. */
export const PRICE_HTML = '<b>£15</b> once, unlocked forever';


/** 💳 Stripe (16 Nov 2026): the Worker's /checkout makes a Stripe Checkout page for the plan (worker/stripe.js). */
export const CHECKOUT_URL = '/checkout?plan=allaccess';

export const DISCOUNT_CODE = 'G0MTE1NA';

/** Site-wide download pack: £5 once for 100 downloads usable across every gated tool on up to 2 devices. */
export const SITE_PACK_PRODUCT_ID = 'sitepack';
export const SITE_PACK_PRICE_LABEL = '£5';
export const SITE_PACK_DOWNLOADS_LIMIT = 100;
export const SITE_PACK_DEVICE_LIMIT = 2;
export const SITE_PACK_CHECKOUT_URL = '/checkout?plan=sitepack';

/**
 * Team: every tool + 5,000 Cloud API operations/month on one key for a studio.
 * It is the Lemon Squeezy product the API calls Studio (worker/api/plans.js
 * `all`; API_LS_CHECKOUTS in wrangler.jsonc), and LicenseService also accepts
 * its keys for the browser tools.
 */
export const TEAM_PRODUCT_ID = 'team'; // licence API product_id (worker/stripe.js)
export const TEAM_PRICE_LABEL = '£50/month';
export const TEAM_MACHINES = 25;
export const TEAM_CHECKOUT_URL = '/checkout?plan=team';

/**
 * Lemon Squeezy IDs for the All Access product (formerly the £9.99 lifetime
 * product; its old one-off keys stay valid). Team keys (TEAM_PRODUCT_ID) are
 * accepted too; keys from any other store/product are rejected.
 */
export const LICENSE_STORE_ID = 'assetbench';
export const LICENSE_PRODUCT_ID = 'allaccess';

/** Machines one key can unlock. Must match STRIPE_PLANS.allaccess.limit in worker/stripe.js. */
export const LICENSE_MACHINE_LIMIT = 2;

/** Where customers find a lost key (it's on their Stripe receipt), see receipts and manage Team (pages/keys/KeysPage.js). */
export const MY_ORDERS_URL = '/keys';

/** The "email me my keys" form on /keys (needs RESEND_API_KEY on the Worker). Off: the key is on Stripe's receipt. */
export const KEY_EMAILS = false;

/** Stripe's customer portal login (invoices, card, cancelling Team). Set once the portal is switched on in Stripe. */
export const STRIPE_PORTAL_URL = '';

/** True if this tool has unlimited downloads: free tool, All Access / Team key, £3 single-tool key, or everything is free. */
export function isUnlocked(toolId) {
  if (toolId != null && getToolById(toolId)?.free) return true; // tools marked `free` in tools.js are never gated
  if (toolId != null && hasToolLicense(toolId)) return true; // £3 single-tool key unlocks this tool unlimited
  return ALL_TOOLS_FREE || hasStoredLicense();
}

/**
 * True if the visitor can use this tool now: unlimited access (All Access / Team / single-tool key / free tool),
 * or remaining downloads (free download or £5 site-wide pack). Without a tool ID it only asks about All Access.
 */
export function hasAccess(toolId) {
  return isUnlocked(toolId) || (toolId != null && usesLeft(toolId) > 0);
}
