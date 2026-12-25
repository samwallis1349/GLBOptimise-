import { hasStoredLicense, hasToolLicense } from '../../services/LicenseService.js';
import { accountUnlocks } from '../../services/AccountService.js';
import { FREE_USES, FREE_USES_PER_TOOL, usesLeft } from '../../services/UsesService.js';
import { getToolById } from './tools.js';

/**
 * Every visitor gets FREE_USES_PER_TOOL (3) free downloads per tool, no card needed (Basic plan). Every tool always
 * opens and fully functions; once a tool's free downloads are used, clicking download opens the pricing popup
 * (£4.99 once for an Individual tool unlimited forever, £7.99/month Full Access, or £39.99 once for Lifetime).
 * Legacy Site Pack and Team keys remain supported for existing buyers.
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

/** Small £3 "Buy dev a coffee" tip via Stripe Checkout (/checkout?plan=coffee). */
export const COFFEE_CHECKOUT_URL = '/checkout?plan=coffee&from=/';
export const COFFEE_PRICE_LABEL = '£3';

/**
 * Lifetime (internal plan ID 'allaccess' so existing All Access keys keep working):
 * £39.99 once, every current and future tool unlocked forever, plus 1,000 Cloud API operations/month and all extensions.
 */
export const PRICE_LABEL = '£39.99 once'; // Stripe price price_1Ulp9kDI4yFTZUk4jy6JEeum (lookup: lifetime_3999)

/** The Lifetime price as the plan cards show it. */
export const PRICE_HTML = '<b>£39.99</b> once, unlocked forever';

/** 💳 Stripe: the Worker's /checkout makes a Stripe Checkout page for Lifetime (internal id: allaccess). */
export const CHECKOUT_URL = '/checkout?plan=allaccess';

/**
 * Full Access (monthly subscription): £7.99/month, every browser tool, 1,000 Cloud API ops/month and all extensions
 * while active or trialing. Cancel any time.
 */
export const FULL_ACCESS_PRODUCT_ID = 'fullaccess';
export const FULL_ACCESS_PRICE_LABEL = '£7.99/month'; // Stripe price price_1UlpAWDI4yFTZUk4tMg2YP6N
export const FULL_ACCESS_PRICE_HTML = '<b>£7.99</b>/month, billed monthly';
export const FULL_ACCESS_CHECKOUT_URL = '/checkout?plan=fullaccess';

export const DISCOUNT_CODE = 'G0MTE1NA';

/** Legacy Site Pack (£5 once for 100 downloads) — hidden from new pricing UI, kept working for existing keys. */
export const SITE_PACK_PRODUCT_ID = 'sitepack';
export const SITE_PACK_PRICE_LABEL = '£5';
export const SITE_PACK_DOWNLOADS_LIMIT = 100;
export const SITE_PACK_DEVICE_LIMIT = 2;
export const SITE_PACK_CHECKOUT_URL = '/checkout?plan=sitepack';

/**
 * Legacy Team (£50/month, 25 machines, 5,000 API ops/month) — hidden from new pricing UI, kept working for existing keys.
 */
export const TEAM_PRODUCT_ID = 'team'; // licence API product_id (worker/stripe.js)
export const TEAM_PRICE_LABEL = '£50/month';
export const TEAM_MACHINES = 25;
export const TEAM_CHECKOUT_URL = '/checkout?plan=team';

/**
 * Licence IDs for Lifetime (internal 'allaccess' — keeps every existing All Access key valid).
 * Full Access ('fullaccess') and legacy Team ('team') keys are accepted by LicenseService too.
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

/** True if this tool has unlimited downloads: free tool, Lifetime / Full Access / Team key, Individual tool key, or everything is free. */
export function isUnlocked(toolId) {
  return unlockedHere(toolId) || accountUnlocks(toolId); // the account's pass, Pro or claimed key
}
/** Unlocked without an account: a free tool, or a licence key in this browser. These never ask the server. */
export function unlockedHere(toolId) {
  if (toolId != null && getToolById(toolId)?.free) return true; // tools marked `free` in tools.js are never gated
  if (toolId != null && hasToolLicense(toolId)) return true; // Individual tool key unlocks this tool unlimited
  return ALL_TOOLS_FREE || hasStoredLicense();
}

/**
 * True if the visitor can use this tool now: unlimited access (Lifetime / Full Access / Team / Individual tool / free tool),
 * or remaining downloads (Basic 3 free downloads or legacy Site Pack). Without a tool ID it checks full-suite access.
 */
export function hasAccess(toolId) {
  return isUnlocked(toolId) || (toolId != null && usesLeft(toolId) > 0);
}
