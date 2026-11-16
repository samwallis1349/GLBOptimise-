import { hasStoredLicense, hasToolLicense } from '../../services/LicenseService.js';
import { FREE_USES, usesLeft } from '../../services/UsesService.js';
import { getToolById } from './tools.js';

/**
 * Every visitor gets FREE_USES downloads from each tool, no card needed (14 Nov 2026; this replaced the 4-day
 * trial). After that the tool shows the pricing block: All Access, or just that tool once it's on sale by itself.
 * The counts live in services/UsesService.js and services/DownloadGate.js spends them.
 */
export { FREE_USES };

/**
 * Temporary: unlocks every tool for everyone and covers the welcome popup with
 * an "all tools free" notice while the Lemon Squeezy store is awaiting
 * verification. Set back to false once live checkout works.
 */
export const ALL_TOOLS_FREE = false;

/** PayPal donation page, offered in the free-tools popup and the footer. */
/**
 * The line under every checkout button (14 Nov, user: "i want it advertised we accept paypal"): Lemon Squeezy's checkout
 * takes cards and PayPal, and the key is emailed either way.
 */
export const payMethodsHtml = (cls = 'pay-methods') => `<p class="${cls}"><span class="pay-methods__card">Card</span> or <span class="pay-methods__paypal"><b>Pay</b><i>Pal</i></span> accepted</p>`;

export const DONATE_URL = 'https://www.paypal.com/ncp/payment/SUD2ZPA339KCY';

/**
 * All Access: £10 once, every tool unlocked forever, plus the Cloud API's 1,000 operations a month (15 Nov 2026, user:
 * "change the main 10/m to £10 for ever"; it was a £10/month subscription). Team stays monthly.
 */
export const PRICE_LABEL = '£10 once';

/** The price as the plan cards show it. */
export const PRICE_HTML = '<b>£10</b> once, unlocked forever';


export const CHECKOUT_URL = 'https://assetbench.lemonsqueezy.com/checkout/buy/3d09253a-bc8b-44a4-853f-5882dc964807';

export const DISCOUNT_CODE = 'G0MTE1NA';

/**
 * Team: every tool + 5,000 Cloud API operations/month on one key for a studio.
 * It is the Lemon Squeezy product the API calls Studio (worker/api/plans.js
 * `all`; API_LS_CHECKOUTS in wrangler.jsonc), and LicenseService also accepts
 * its keys for the browser tools.
 */
export const TEAM_PRODUCT_ID = 1430376;
export const TEAM_PRICE_LABEL = '£50/month';
export const TEAM_MACHINES = 25;
export const TEAM_CHECKOUT_URL = 'https://assetbench.lemonsqueezy.com/checkout/buy/c65fbf3e-dc6d-43a6-9280-1013e0c36a31';

/**
 * Lemon Squeezy IDs for the All Access product (formerly the £9.99 lifetime
 * product; its old one-off keys stay valid). Team keys (TEAM_PRODUCT_ID) are
 * accepted too; keys from any other store/product are rejected.
 */
export const LICENSE_STORE_ID = 480634;
export const LICENSE_PRODUCT_ID = 1420844;

/** Machines one key can unlock. Must match the product's activation limit in Lemon Squeezy. */
export const LICENSE_MACHINE_LIMIT = 2;

/** Lemon Squeezy's buyer portal — where customers can look up a lost key. */
export const MY_ORDERS_URL = 'https://app.lemonsqueezy.com/my-orders';

/** True if the visitor has paid for this tool: All Access, a single-tool key for it, or everything is free. */
export function isUnlocked(toolId) {
  if (toolId != null && getToolById(toolId)?.free) return true; // tools marked `free` in tools.js are never gated
  return ALL_TOOLS_FREE || hasStoredLicense() || (toolId != null && hasToolLicense(toolId));
}

/**
 * True if the visitor can use this tool now: it's unlocked, or it still has free downloads left. Without a tool
 * ID it only asks about a paid key (All Access).
 */
export function hasAccess(toolId) {
  return isUnlocked(toolId) || (toolId != null && usesLeft(toolId) > 0);
}
