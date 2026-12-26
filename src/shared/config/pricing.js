/**
 * Canonical pricing, free-allowance and AI-credit configuration (PRICE-01 / PRICE-05).
 * Shared by both the browser UI and the Cloudflare Worker so numbers never drift.
 */

export const FREE_ALLOWANCES = {
  exportsPerMonth: 10,  // Free exports a calendar month per account, across every tool (worker/exports.js)
  toolDownloads: 3,      // Per tool, only while the new plans are switched off (services/UsesService.js)
  extensionUses: 10,     // Free uses per Chrome / Edge browser extension
  sandboxDownloads: 10,  // Free downloads in the Cloud API Sandbox (/docs)
  cloudApiOpsFree: 100,  // Free Cloud API operations / month on Basic
};

/** What's on sale (worker/accountPlans.js sells it; the amounts live in Stripe). */
export const SALE = { pass: '£4.99', month: '£9', year: '£79', founder: '£59' };
/** Launch 2: true shows Pro and the founder price on the pages. The server has its own switch (PRO_PLANS). */
export const PRO_ON_SALE = false;
export const FREE_LINE = `${FREE_ALLOWANCES.exportsPerMonth} free exports a month`;
export const PLANS_LINE = `Try every tool free, with ${FREE_ALLOWANCES.exportsPerMonth} exports a month and no card needed. The 7-day pass is ${SALE.pass} once and doesn’t renew.${PRO_ON_SALE ? ` Pro is ${SALE.month} a month or ${SALE.year} a year, and renews until you cancel.` : ''}`;

export const PRO_AI_CREDITS = {
  allaccess: 50,
  fullaccess: 50,
  team: 100,
  tool: 20,
  default: 30,
};

export const PLANS = {
  basic: {
    id: 'basic',
    name: 'Basic',
    priceGbp: 0,
    label: '£0',
    freeDownloadsPerTool: FREE_ALLOWANCES.toolDownloads,
    apiOpsPerMonth: FREE_ALLOWANCES.cloudApiOpsFree,
  },
  tool: {
    id: 'tool',
    name: 'Individual Tool',
    priceGbp: 4.99,
    pricePence: 499,
    label: '£4.99',
    cadence: 'once',
    devices: 2,
    proAiCreditsPerMonth: PRO_AI_CREDITS.tool,
  },
  fullaccess: {
    id: 'fullaccess',
    name: 'Full Access',
    priceGbp: 7.99,
    pricePence: 799,
    label: '£7.99/month',
    cadence: 'month',
    devices: 3,
    apiOpsPerMonth: 1000,
    proAiCreditsPerMonth: PRO_AI_CREDITS.fullaccess,
  },
  lifetime: {
    id: 'lifetime',
    name: 'Lifetime',
    priceGbp: 39.99,
    pricePence: 3999,
    label: '£39.99 once',
    cadence: 'once',
    devices: 3,
    apiOpsPerMonth: 1000,
    proAiCreditsPerMonth: PRO_AI_CREDITS.allaccess,
  },
};

/** The Meshy premium pipeline in the AI Game-Ready Optimiser: one run (remake, remesh, rig, animations) per payment. */
export const PIPELINE_RUN_PENCE = 200; // £2.00
export const PIPELINE_RUN_LABEL = '£2';
/** Premium pipeline runs included each month with a licence (23 Dec 2026, user: "yes add that feature").
 *  Plan ids as in the licence records (worker/stripe.js STRIPE_PLANS); plans not listed get none and pay per run. */
export const PIPELINE_RUNS_INCLUDED = {
  fullaccess: 3,
  allaccess: 2, // Lifetime
  team: 10,
};

export const PACK_PRICES = {
  characterPackGbp: 3.0,
  characterPackPence: 300,
  aiImagePackGbp: 5.0,
  aiImagePackPence: 500,
};
