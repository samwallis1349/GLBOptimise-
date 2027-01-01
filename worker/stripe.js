/**
 * Stripe payments and Asset Bench's own licence keys (16 Nov 2026: replaces Lemon Squeezy, which also issued and
 * checked the keys; Stripe doesn't, so the Worker does).
 *
 *   GET  /checkout?plan=allaccess|lifetime|fullaccess|team|tool[&tool=<id>] -> 303 to a Stripe Checkout page
 *   GET  /api/checkout/result?session_id=cs_...                             -> { key, plan, tool } for /thanks
 *   POST /api/stripe/webhook                                                <- Stripe events (signature checked)
 *   POST /api/licenses/activate | validate | deactivate | spend             <- licence API
 *
 * Plans:
 *   allaccess  Lifetime £39.99 once (3 devices, Cloud API 'allaccess' 1,000 ops/mo; keeps internal id 'allaccess' for existing buyers)
 *   fullaccess Full Access £7.99/month subscription (3 devices, Cloud API 'allaccess' 1,000 ops/mo while active/trialing)
 *   tool       Individual tool £4.99 once (unlimited on one tool, 2 devices)
 *   sitepack   Legacy Site Pack £5 once (100 site-wide downloads, 2 devices — hidden from UI, kept working)
 *   team       Legacy Team £50/month (25 machines, Cloud API 'all' = Studio — hidden from UI, kept working)
 * Each is a Stripe product (STRIPE_PRODUCTS var); its default price is looked up, so changing a price in the Stripe
 * dashboard needs no code change.
 *
 * Keys look like Lemon Squeezy's (8-4-4-4-12 hex, upper case), so the Cloud API's key check (api/keys.js) accepts
 * them unchanged. A key is an HMAC of a random reference made when the checkout starts (metadata.licence_ref), so
 * the webhook and the thank-you page always make the SAME key, whichever gets there first.
 *
 * The key on Stripe's receipt (16 Nov, user: "put on own reciept" - no separate email service): before checkout a
 * Stripe customer is made with the key as an invoice custom field ("Licence key") and in the invoice footer, so the
 * receipt Stripe emails shows it, and so does every Team renewal invoice. Needs Settings -> Customer emails ->
 * "Successful payments" switched on in Stripe.
 *
 * KV (TRIALS namespace), never names or emails:
 *   lic:<sha256(key)>        { plan, tool, limit, instances, status, sessionId, subscription, paymentIntent, ... }
 *   licsession:<session id>  { key } for 30 days, so the thank-you page can show it again
 *   licsub:<subscription>    key hash        licpi:<payment intent>   key hash        liccus:<customer>  key hash
 *   apikey:<sha256(key)>     the Cloud API record (All Access and Team)
 *
 * Secrets (npx wrangler secret put ...): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, optional LICENSE_SECRET (key
 * derivation; defaults to STRIPE_SECRET_KEY). Optional RESEND_API_KEY: a separate key email and the /keys "email me
 * my keys" form; not used now (the key is on Stripe's receipt), kept for later.
 */

import { sellerLine, withSeller } from './seller.js';
import { bump } from './api/stats.js';
import { newPlansOn, planEvent } from './accountPlans.js';
import { EXTENSIONS } from '../src/shared/config/extensions.js';
import { getDesktopEdition } from '../src/shared/config/desktopCatalog.js';
import { claimEvent, failEvent, finishEvent } from './stripeEvents.js';
import { alertOwner, isPastOrder, mailSender, sendMail } from './orderMail.js';
import { consentLine, consentMeta, NEEDS_TICK, saveConsent } from './consent.js';

const STRIPE_API = 'https://api.stripe.com/v1';
const RESEND_API = 'https://api.resend.com/emails';
const SESSION_TTL = 30 * 86400;
const SIG_TOLERANCE_S = 300;

export const STRIPE_PLANS = {
  allaccess: { id: 'allaccess', name: 'Lifetime', mode: 'payment', limit: 3, apiPlan: 'allaccess' },
  fullaccess: { id: 'fullaccess', name: 'Full Access', mode: 'subscription', limit: 3, apiPlan: 'fullaccess' },
  team: { id: 'team', name: 'Team', mode: 'subscription', limit: 25, apiPlan: 'all' },
  tool: { id: 'tool', name: 'Individual tool', mode: 'payment', limit: 2, apiPlan: null },
  desktop: { id: 'desktop', name: 'Windows Desktop Edition', mode: 'payment', limit: 2, unitAmountPence: 999, currency: 'gbp', apiPlan: null, isDesktop: true },
  sitepack: { id: 'sitepack', name: 'Site Pack', mode: 'payment', limit: 2, downloads: 100, unitAmountPence: 500, currency: 'gbp', apiPlan: null },
  coffee: { id: 'coffee', name: 'Buy Dev a Coffee', mode: 'payment', limit: 0, unitAmountPence: 300, currency: 'gbp', apiPlan: null, isTip: true },
};

/** Devices a key works on: what it was sold with, or today's number if that's higher (Full Access and Lifetime went from 2 to 3). */
export const deviceLimit = (record) => Math.max(Number(record?.limit) || 0, STRIPE_PLANS[record?.plan]?.limit ?? 0);

const PLAN_ALIASES = { lifetime: 'allaccess', full_access: 'fullaccess', single_tool: 'tool', windows: 'desktop', desktop_edition: 'desktop' };
export const resolvePlanId = (raw) => {
  const key = String(raw || '').trim().toLowerCase();
  const id = PLAN_ALIASES[key] ?? key;
  return STRIPE_PLANS[id] ? id : null;
};

/** Live-mode Stripe Price IDs for the current pricing (account acct_1TU9XFDI4yFTZUk4). */
export const LIVE_PRICES = {
  tool: 'price_1Ulp8eDI4yFTZUk4KtnsEe7W',
  fullaccess: 'price_1UlpAWDI4yFTZUk4tMg2YP6N',
  allaccess: 'price_1Ulp9kDI4yFTZUk4jy6JEeum',
};

/**
 * Recognises both new and legacy Stripe Price IDs so in-flight checkouts and existing
 * buyers still map to the right plan even if session metadata is absent.
 */
export const PRICE_TO_PLAN = {
  // New live prices
  price_1Ulp8eDI4yFTZUk4KtnsEe7W: 'tool',       // Individual tool £4.99
  price_1UlpAWDI4yFTZUk4tMg2YP6N: 'fullaccess', // Full Access £7.99/month
  price_1Ulp9kDI4yFTZUk4jy6JEeum: 'allaccess',  // Lifetime £39.99
  // Old prices (active in Stripe until archived after deploy)
  price_1UeclADI4yFTZUk49UaxWlXj: 'tool',       // Old Single Tool £3
  price_1UcTmZDI4yFTZUk4tjlvJNJX: 'tool',       // Old Single Tool £0.99
  price_1UecbaDI4yFTZUk4eCRLcF4N: 'allaccess',  // Old All Access £15
  price_1UcTlVDI4yFTZUk4ricnIqvO: 'allaccess',  // Old All Access £10
};

const PRICE_ENV_KEYS = {
  tool: 'PRICE_SINGLE_TOOL',
  desktop: 'PRICE_DESKTOP_EDITION',
  fullaccess: 'PRICE_FULL_ACCESS_MONTHLY',
  allaccess: 'PRICE_LIFETIME',
  team: 'PRICE_TEAM',
  sitepack: 'PRICE_SITE_PACK',
};

const LIVE = new Set(['active', 'trialing']); // Subscriptions stay active only while active or trialing

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept' };
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
export async function hmac(secret, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const parseVar = (v) => { try { return typeof v === 'string' ? JSON.parse(v) : v || {}; } catch { return {}; } };

// ── Stripe REST (form-encoded, no SDK) ──
function form(params, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, name, out);
    else out.append(name, String(v));
  }
  return out;
}
/** `once`: a repeat with the same words does the thing one time only (Stripe's Idempotency-Key), for refunds. */
export async function stripe(env, method, path, params, { once = '' } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new Error('Stripe is not configured (STRIPE_SECRET_KEY).');
  const res = await (env.fetch ?? fetch)(`${STRIPE_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(once ? { 'Idempotency-Key': once } : {}) },
    body: params ? form(params).toString() : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body?.error?.message || `Stripe answered ${res.status}`), { status: res.status });
  return body;
}

const priceCache = new Map();
/** Product names in Stripe: when the STRIPE_PRODUCTS id isn't in this mode (e.g. test ids with a live key), the
 *  active product with this exact name is used, so going live only needs the 3 products made with these names. */
export const PRODUCT_NAMES = {
  allaccess: 'Asset Bench All Access',
  fullaccess: 'Asset Bench Full Access (Monthly)',
  team: 'Asset Bench Team',
  tool: 'Asset Bench Single Tool',
  desktop: 'Asset Bench Windows Desktop Edition',
  sitepack: 'Asset Bench Site Pack',
  coffee: 'Buy the Asset Bench Dev a Coffee',
};

function configuredPriceId(env, planId) {
  const envKey = PRICE_ENV_KEYS[planId];
  const direct = envKey ? env?.[envKey] : null;
  if (direct && typeof direct === 'string' && direct.trim()) return direct.trim();
  const mapPrice = parseVar(env?.STRIPE_PRICES)[planId];
  if (mapPrice && typeof mapPrice === 'string' && mapPrice.trim()) return mapPrice.trim();
  if (String(env?.STRIPE_SECRET_KEY || '').startsWith('sk_live_') && LIVE_PRICES[planId]) {
    return LIVE_PRICES[planId];
  }
  return null;
}

function planFromPriceId(env, priceId) {
  if (!priceId) return null;
  for (const [planId, envKey] of Object.entries(PRICE_ENV_KEYS)) {
    if (env?.[envKey] === priceId) return planId;
  }
  const map = parseVar(env?.STRIPE_PRICES);
  for (const [planId, pid] of Object.entries(map)) {
    if (pid === priceId && STRIPE_PLANS[planId]) return planId;
  }
  return PRICE_TO_PLAN[priceId] ?? null;
}

async function resolveSessionPlan(env, session, { strict = false } = {}) {
  const fromMeta = resolvePlanId(session?.metadata?.plan);
  if (fromMeta) return STRIPE_PLANS[fromMeta];
  const items = session?.line_items?.data ?? [];
  for (const item of items) {
    const pid = typeof item?.price === 'string' ? item.price : item?.price?.id;
    const matched = planFromPriceId(env, pid);
    if (matched) return STRIPE_PLANS[matched];
  }
  if (session?.id && env?.STRIPE_SECRET_KEY) {
    try {
      const expanded = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(session.id)}?expand[0]=line_items`);
      for (const item of expanded?.line_items?.data ?? []) {
        const pid = typeof item?.price === 'string' ? item.price : item?.price?.id;
        const matched = planFromPriceId(env, pid);
        if (matched) return STRIPE_PLANS[matched];
      }
    } catch (e) {
      // the webhook must not mistake "couldn't ask Stripe" for "not one of our plans"
      if (strict && e.status !== 404) throw e;
    }
  }
  return null;
}

async function productFor(env, planId) {
  const productId = parseVar(env.STRIPE_PRODUCTS)[planId];
  if (productId) {
    try { return await stripe(env, 'GET', `/products/${encodeURIComponent(productId)}`); } catch { /* not in this mode: find it by name */ }
  }
  const list = await stripe(env, 'GET', '/products?active=true&limit=100');
  const found = (list.data ?? []).find((p) => p.name === PRODUCT_NAMES[planId]);
  if (!found) throw new Error(`No active Stripe product named "${PRODUCT_NAMES[planId]}".`);
  return found;
}
async function lineItemFor(env, plan, toolId = null) {
  const configured = configuredPriceId(env, plan.id);
  if (configured) return { price: configured, quantity: 1 };
  const hit = priceCache.get(plan.id);
  if (!plan.isDesktop && hit && Date.now() - hit.at < 3600e3) return { price: hit.price, quantity: 1 };
  if (!plan.isDesktop) {
    try {
      const product = await productFor(env, plan.id);
      const price = typeof product.default_price === 'string' ? product.default_price : product.default_price?.id;
      if (price) {
        priceCache.set(plan.id, { price, at: Date.now() });
        return { price, quantity: 1 };
      }
    } catch (err) {
      if (!plan.unitAmountPence) throw err;
    }
  }
  if (!plan.unitAmountPence) throw new Error(`The Stripe product for ${plan.id} has no default price.`);
  const prettyTool = toolId ? toolId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';
  return {
    price_data: {
      currency: plan.currency || 'gbp',
      unit_amount: plan.unitAmountPence,
      product_data: {
        name: plan.isDesktop && prettyTool
          ? `Asset Bench ${prettyTool} — Windows Edition`
          : (PRODUCT_NAMES[plan.id] || `Asset Bench ${plan.name}`),
        description: plan.isTip
          ? 'One-off £3 tip to support Asset Bench indie development'
          : plan.isDesktop
            ? 'One-time £9.99 Windows 10/11 Desktop Edition licence (local offline processing, up to 2 PCs, free updates)'
            : (plan.downloads ? `${plan.downloads} site-wide downloads across every Asset Bench tool` : undefined),
      },
    },
    quantity: 1,
  };
}
export const resetPriceCache = () => priceCache.clear();

// ── Keys ──
/** The key for a licence reference: an HMAC of it, shaped like a Lemon Squeezy key. */
export async function keyForRef(env, ref) {
  const h = (await hmac(env.LICENSE_SECRET || env.STRIPE_SECRET_KEY || 'assetbench', `licence:${ref}`)).toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
/** The key for a paid checkout session (its licence_ref; sessions made before refs existed fall back to their id). */
export const keyForSession = (env, session) => keyForRef(env, session?.metadata?.licence_ref || session?.id);
const recKey = (hash) => `lic:${hash}`;
async function readRecord(env, key) {
  const hash = await sha256(String(key).trim().toUpperCase());
  return { hash, record: await env.TRIALS.get(recKey(hash), 'json') };
}
async function writeRecord(env, hash, record) {
  await env.TRIALS.put(recKey(hash), JSON.stringify(record));
}

/** The Cloud API record follows the licence (All Access and Team keys are API keys too). */
async function syncApiKey(env, hash, record) {
  const apiPlan = STRIPE_PLANS[record.plan]?.apiPlan;
  if (!apiPlan) return;
  const existing = await env.TRIALS.get(`apikey:${hash}`, 'json');
  await env.TRIALS.put(`apikey:${hash}`, JSON.stringify({
    ...(existing ?? { label: `Stripe ${record.plan}`, createdAt: new Date().toISOString(), source: 'stripe' }),
    plan: apiPlan,
    revoked: record.status !== 'active',
  }));
}

/**
 * The licence for a paid checkout session, made once (later calls return the same one). `session` is the Stripe
 * Checkout Session object. Returns { key, record, created }.
 */
export async function licenceForSession(env, session) {
  const plan = await resolveSessionPlan(env, session);
  if (!plan) throw new Error('That checkout was not for an Asset Bench plan.');
  const key = await keyForSession(env, session);
  const { hash, record: existing } = await readRecord(env, key);
  if (existing) return { key, record: existing, created: false };
  const tool = (plan.id === 'tool' || plan.id === 'desktop') ? String(session.metadata?.tool || '') || null : null;
  const record = {
    plan: plan.id,
    tool,
    limit: plan.limit,
    ...(plan.downloads ? { downloadsLimit: plan.downloads, downloadsUsed: 0 } : {}),
    instances: [],
    status: 'active',
    sessionId: session.id,
    subscription: typeof session.subscription === 'string' ? session.subscription : session.subscription?.id ?? null,
    paymentIntent: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
    livemode: Boolean(session.livemode),
    emailed: false,
    createdAt: new Date().toISOString(),
  };
  // The record is written last: once it exists, everything below is known to be done, so a retry after a failure
  // part-way repeats the lot instead of stopping at "already made".
  await env.TRIALS.put(`licsession:${session.id}`, JSON.stringify({ key }), { expirationTtl: SESSION_TTL });
  if (record.subscription) await env.TRIALS.put(`licsub:${record.subscription}`, hash);
  if (record.paymentIntent) await env.TRIALS.put(`licpi:${record.paymentIntent}`, hash);
  const customer = idOf(session.customer); // one Stripe customer per purchase, so this finds a subscription's refunds
  if (customer) await env.TRIALS.put(`liccus:${customer}`, hash);
  await syncApiKey(env, hash, record);
  // Sales for the owner's /api/stats (amount and currency only).
  if (session.livemode) {
    const sale = { productId: `stripe:${plan.id}`, source: 'stripe', cents: Number(session.amount_total) || 0, currency: String(session.currency || 'gbp').toUpperCase(), createdAt: record.createdAt };
    await env.TRIALS.put(`site-sale:${session.id}`, JSON.stringify(sale), { metadata: sale });
  }
  await writeRecord(env, hash, record);
  return { key, record, created: true };
}

const paid = (s) => s?.payment_status === 'paid' || s?.payment_status === 'no_payment_required';

const idOf = (v) => (typeof v === 'string' ? v : v?.id ?? null);

/** `at` is the Stripe event's time: a retried old event must not undo what a newer one already set. */
async function setStatusByHash(env, hash, status, at = null) {
  if (!hash) return false;
  const record = await env.TRIALS.get(recKey(hash), 'json');
  if (!record || (record.status === 'refunded' && status !== 'refunded')) return false;
  if (at && record.statusAt && at < record.statusAt) return false;
  if (record.status === status) {
    // an earlier attempt may have stopped between the licence and its API key
    await syncApiKey(env, hash, record);
    if (at && at !== record.statusAt) await writeRecord(env, hash, { ...record, statusAt: at });
    return false;
  }
  record.status = status;
  if (at) record.statusAt = at;
  record.updatedAt = new Date().toISOString();
  await writeRecord(env, hash, record);
  await syncApiKey(env, hash, record);
  return true;
}

/** Stripe object or null when it doesn't exist; any other failure throws, so the webhook is retried. */
const stripeOrNull = (env, path) => stripe(env, 'GET', path).catch((e) => { if (e.status === 404) return null; throw e; });

/**
 * The licence a refunded or disputed payment bought. One-off payments are found by payment intent; a subscription's
 * payments aren't linked that way, so they're found by the customer (made new for each purchase, carrying licence_ref).
 */
async function licenceHashForPayment(env, o) {
  const pi = idOf(o.payment_intent);
  const direct = pi ? await env.TRIALS.get(`licpi:${pi}`) : null;
  if (direct) return direct;
  let customer = idOf(o.customer);
  if (!customer && pi && env.STRIPE_SECRET_KEY) customer = idOf((await stripeOrNull(env, `/payment_intents/${encodeURIComponent(pi)}`))?.customer);
  if (!customer) return null;
  const linked = await env.TRIALS.get(`liccus:${customer}`);
  if (linked || !env.STRIPE_SECRET_KEY) return linked;
  const ref = (await stripeOrNull(env, `/customers/${encodeURIComponent(customer)}`))?.metadata?.licence_ref;
  return ref ? sha256(await keyForRef(env, ref)) : null; // bought before liccus: existed
}

/** Refund of an earlier period's payment on a subscription that has since renewed: access stays. */
async function refundsOldPeriod(env, subscription, charge) {
  if (!env.STRIPE_SECRET_KEY || !charge.created) return false;
  const sub = await stripeOrNull(env, `/subscriptions/${encodeURIComponent(subscription)}`);
  const start = sub?.current_period_start ?? sub?.items?.data?.[0]?.current_period_start;
  return Boolean(start && charge.created < start);
}

// ── Email (Resend) ──
const SITE = 'https://www.assetbench.co.uk';
async function emailKey(env, to, key, record, session) {
  const sender = mailSender(env);
  if (!sender || !to) return false;
  const dlLimit = (record.plan === 'tool' || record.plan === 'desktop') ? null : (record.downloadsLimit ?? STRIPE_PLANS[record.plan]?.downloads ?? null);
  const what = record.plan === 'desktop'
    ? `Asset Bench ${record.tool || 'tool'} — Windows Desktop Edition`
    : record.plan === 'tool'
      ? `unlimited access to ${record.tool || 'your Asset Bench tool'}`
      : record.plan === 'sitepack'
        ? `your Asset Bench ${dlLimit || 100}-download Site Pack`
        : `Asset Bench ${STRIPE_PLANS[record.plan].name}`;
  const agreed = consentLine(session);
  const machines = `${deviceLimit(record)} ${record.plan === 'team' ? 'machines' : record.plan === 'desktop' ? 'Windows PCs' : 'devices'}`;
  const packLine = record.plan === 'desktop'
    ? ' Paste this key into the installed Windows application once to activate it; afterwards it works offline.'
    : record.plan === 'tool'
      ? ' It unlocks unlimited downloads on that tool forever.'
      : dlLimit
        ? ` It includes ${dlLimit} downloads usable across every tool on Asset Bench.`
        : '';
  const text = `Thanks for buying ${what}.\n\nYour licence key:\n${key}\n\nPaste it into any Asset Bench tool's licence box (or the Pricing page) to activate it.${packLine} It works on up to ${machines}; remove one from the Pricing page to move it.${STRIPE_PLANS[record.plan].apiPlan ? '\n\nIt is also your Cloud API key: ' + SITE + '/docs/' : ''}${agreed ? `\n\n${agreed}` : ''}\n\nKeep this email. Questions: ${SITE}/contact`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;color:#15132b">
    <h2 style="margin:0 0 12px">Thanks for buying ${what}</h2>
    <p>Your licence key:</p>
    <p style="font:700 18px Consolas,monospace;background:#f3f0ff;padding:14px 16px;border-radius:10px;letter-spacing:.04em">${key}</p>
    <p>Paste it into any Asset Bench tool's licence box, or on the <a href="${SITE}/pricing">Pricing page</a>.${packLine} It works on up to ${machines}; remove one from the Pricing page to move it.</p>
    ${STRIPE_PLANS[record.plan].apiPlan ? `<p>It is also your <a href="${SITE}/docs/">Cloud API</a> key.</p>` : ''}
    ${agreed ? `<p>${agreed}</p>` : ''}
    <p style="color:#6b6790;font-size:13px">Keep this email. Questions? <a href="${SITE}/contact">Contact us</a>.</p></div>`;
  const res = await (env.fetch ?? fetch)(RESEND_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sender.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: sender.from, to: [to], subject: 'Your Asset Bench licence key', ...withSeller({ text, html }, env) }),
  });
  // Resend being down is worth Stripe's retry; an address it refuses is not (the key is on the receipt and /thanks too)
  if (res.status === 429 || res.status >= 500) throw new Error(`Key email failed (${res.status})`);
  if (!res.ok) console.error('licence key email refused:', res.status);
  return res.ok;
}

// ── Routes ──
/**
 * Where Stripe sends the buyer back to. Not request.url's origin: under `wrangler dev` that is the FIRST custom
 * domain in wrangler.jsonc (illustrator.assetbench.co.uk), which sent a test buyer to the illustration site
 * (16 Nov). The page the buyer came from (Referer) when it's ours or a local dev server, else the main site.
 */
const SHOP_HOSTS = new Set(['www.assetbench.co.uk', 'assetbench.co.uk']);
export function shopOrigin(request, env = {}) {
  const site = env.SITE_URL || SITE;
  try {
    const from = new URL(request.headers.get('Referer') || '');
    if (SHOP_HOSTS.has(from.hostname)) return site;
    if (['localhost', '127.0.0.1', '[::1]'].includes(from.hostname)) return from.origin; // wrangler dev / vite
  } catch { /* no referer */ }
  try {
    const u = new URL(request.url);
    if (['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return u.origin;
  } catch { /* fall through */ }
  return site;
}

/** GET /checkout?plan=…&tool=…: makes a Checkout Session and sends the buyer to it. */
/** The pass and Pro don't cover the browser extensions, so their own £4.99 unlock stays on sale (extensions' panel.js links here). */
const EXTENSION_TOOLS = new Set(EXTENSIONS.flatMap((e) => e.tools));
const forExtension = (plan, params) => plan.id === 'tool' && params.get('from') === 'extension' && EXTENSION_TOOLS.has(params.get('tool'));

/** Replaced by the pass and Pro (accountPlans.js); keys already bought keep working. */
const replaced = (env, plan, params) => newPlansOn(env) && ['tool', 'fullaccess', 'allaccess', 'sitepack'].includes(plan.id) && !forExtension(plan, params);

/**
 * /checkout as the site uses it. A link (GET) only opens /buy, which shows the price and what the buyer agrees to; that
 * page then POSTs { consent } here and gets the Stripe address back. One-off keys can't be bought without the tick.
 */
export async function checkoutRoute(request, env, toolIds = null) {
  const url = new URL(request.url);
  const plan = STRIPE_PLANS[resolvePlanId(url.searchParams.get('plan'))];
  if (plan?.mode === 'subscription') {
    return request.method === 'POST' ? json({ ok: false, error: 'That plan isn’t on sale. Nothing has been charged.' }, 503) : handleCheckout(request, env, toolIds);
  }
  if (request.method !== 'POST') {
    if (!plan || plan.isTip || replaced(env, plan, url.searchParams)) return handleCheckout(request, env, toolIds);
    return Response.redirect(`${shopOrigin(request, env)}/buy${url.search}`, 303);
  }
  if (!plan || !(request.headers.get('Content-Type') || '').startsWith('application/json')) return json({ ok: false, error: 'Choose what to buy.' }, 400);
  const consent = plan.mode === 'payment' && !plan.isTip ? 'key' : null;
  if (consent && (await request.json().catch(() => ({})))?.consent !== true) return json({ ok: false, error: NEEDS_TICK }, 400);
  const to = (await handleCheckout(request, env, toolIds, { consent })).headers.get('Location') || '';
  return /[?&]checkout=/.test(to) ? json({ ok: false, error: 'The checkout can’t be opened right now. Please try again.' }, 502) : json({ ok: true, url: to });
}

export async function handleCheckout(request, env, toolIds = null, { consent = null } = {}) {
  const url = new URL(request.url);
  const origin = shopOrigin(request, env);
  const back = (why) => Response.redirect(`${origin}/pricing?checkout=${encodeURIComponent(why)}`, 303);
  const planId = resolvePlanId(url.searchParams.get('plan'));
  const plan = planId ? STRIPE_PLANS[planId] : null;
  if (!plan) return back('unknown-plan');
  // 26 Dec 2026: no new monthly sign-ups. Keys and renewals that already exist carry on as before.
  if (plan.mode === 'subscription') return back('monthly-paused');
  if (replaced(env, plan, url.searchParams)) return back('ended');
  const needsTool = plan.id === 'tool' || plan.id === 'desktop';
  const tool = needsTool ? url.searchParams.get('tool') : null;
  if (needsTool && (!tool || (toolIds && !toolIds.has(tool)))) return back('pick-a-tool');
  if (plan.id === 'desktop' && getDesktopEdition(tool)?.status === 'withdrawn') return back('not-on-sale');
  try {
    const lineItem = await lineItemFor(env, plan, tool);
    const from = url.searchParams.get('from');
    const cancel = from && from.startsWith('/') && !from.startsWith('//') ? `${origin}${from}` : `${origin}${plan.isTip ? '/' : plan.isDesktop ? '/desktop' : '/pricing'}`;
    // Lightweight one-off tip (e.g. £3 Buy Dev a Coffee): no licence key needed, direct Stripe Checkout
    if (plan.isTip) {
      const session = await stripe(env, 'POST', '/checkout/sessions', {
        mode: 'payment',
        line_items: { 0: lineItem },
        success_url: `${origin}/thanks?session_id={CHECKOUT_SESSION_ID}&plan=coffee`,
        cancel_url: cancel,
        metadata: { plan: plan.id, kind: 'tip' },
        payment_intent_data: { metadata: { plan: plan.id, kind: 'tip' } },
      });
      return Response.redirect(session.url, 303);
    }
    // The key goes on the buyer's receipt: made now, printed on every invoice of this customer.
    const ref = crypto.randomUUID();
    const key = await keyForRef(env, ref);
    const footer = `${plan.isDesktop
      ? `Your Windows Desktop Edition (${tool}) licence key: ${key} - download your installer at assetbench.co.uk/desktop and paste this key into the app to activate (up to 2 Windows PCs, works offline). Keep this receipt.`
      : `Your ${plan.name}${plan.id === 'tool' ? ' (unlimited)' : plan.downloads ? ` (${plan.downloads} downloads)` : ''} licence key: ${key} - paste it into any Asset Bench tool's licence box or at assetbench.co.uk/pricing. Keep this receipt: it is your proof of purchase and holds your key.`} ${sellerLine(env)}.`;
    const fields = { 0: { name: 'Licence key', value: key } };
    const customer = await stripe(env, 'POST', '/customers', {
      description: `Asset Bench ${plan.name}`,
      metadata: { plan: plan.id, licence_ref: ref, ...(tool ? { tool } : {}) },
      invoice_settings: { custom_fields: fields, footer },
    });
    const session = await stripe(env, 'POST', '/checkout/sessions', {
      mode: plan.mode,
      customer: customer.id,
      customer_update: { name: 'auto', address: 'auto' },
      line_items: { 0: lineItem },
      success_url: `${origin}/thanks?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: cancel,
      allow_promotion_codes: true,
      metadata: { plan: plan.id, licence_ref: ref, ...(tool ? { tool } : {}), ...(consent ? consentMeta(consent) : {}) },
      ...(plan.mode === 'payment'
        ? { invoice_creation: { enabled: true, invoice_data: { custom_fields: fields, footer, metadata: { licence_ref: ref } } }, payment_intent_data: { metadata: { plan: plan.id, licence_ref: ref, ...(tool ? { tool } : {}) } } }
        : { subscription_data: { metadata: { plan: plan.id, licence_ref: ref } } }),
    });
    return Response.redirect(session.url, 303);
  } catch (e) {
    console.error('checkout failed', e.message);
    return back('unavailable');
  }
}

/** GET /api/checkout/result?session_id=…: the key for the thank-you page (makes it if the webhook hasn't yet). */
export async function handleCheckoutResult(request, env) {
  const id = new URL(request.url).searchParams.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) return json({ ok: false, error: 'That checkout link is not valid.' }, 400);
  const kept = await env.TRIALS.get(`licsession:${id}`, 'json');
  let key = kept?.key;
  let record = key ? (await readRecord(env, key)).record : null;
  if (!record) {
    let session;
    try { session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(id)}`); } catch (e) { return json({ ok: false, error: e.message }, 502); }
    if (!paid(session)) return json({ ok: false, pending: true, error: 'The payment has not gone through yet. This page will update by itself.' });
    const plan = await resolveSessionPlan(env, session);
    if (plan?.isTip || session?.metadata?.kind === 'tip') {
      if (session.livemode && env.TRIALS) {
        const sale = { productId: 'stripe:coffee', source: 'stripe', cents: Number(session.amount_total) || 300, currency: String(session.currency || 'gbp').toUpperCase(), createdAt: new Date().toISOString() };
        await env.TRIALS.put(`site-sale:${session.id}`, JSON.stringify(sale), { metadata: sale });
      }
      return json({ ok: true, plan: 'coffee', isTip: true, status: 'paid' });
    }
    ({ key, record } = await licenceForSession(env, session));
  }
  const downloads = (record.plan === 'tool' || record.plan === 'desktop') ? null : (record.downloadsLimit ?? STRIPE_PLANS[record.plan]?.downloads ?? null);
  return json({ ok: true, key, plan: record.plan, tool: record.tool, limit: deviceLimit(record), ...(downloads != null ? { downloads } : {}), status: record.status });
}

/** Checks Stripe-Signature: t=…,v1=… over "t.body" with the endpoint's signing secret. */
export async function verifyStripeSignature(rawBody, header, secret, now = Date.now()) {
  return (await signatureProblem(rawBody, header, secret, now)) === null;
}

/** Why a signature is refused, or null when it's good. Safe to log: never includes the secret or the signature. */
async function signatureProblem(rawBody, header, secret, now = Date.now()) {
  if (!header) return 'no Stripe-Signature header';
  if (!secret) return 'no signing secret';
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter(([k, v]) => k && v).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = header.split(',').filter((p) => p.trim().startsWith('v1=')).map((p) => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) return 'malformed Stripe-Signature header';
  if (Math.abs(now / 1000 - t) > SIG_TOLERANCE_S) return 'timestamp outside 5 minutes';
  const expected = await hmac(secret, `${t}.${rawBody}`);
  return sigs.some((s) => sameText(s, expected)) ? null : 'secret does not match this endpoint';
}

/**
 * POST /api/stripe/webhook. The signature is checked against the raw body, before anything is parsed. Each event is
 * delivered once (stripeEvents.js), and a delivery that fails answers 500 so Stripe sends it again.
 */
export async function handleStripeWebhook(request, env, deliver = {}) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const secret = String(env.STRIPE_WEBHOOK_SECRET || '').trim(); // a pasted secret often ends in a newline
  if (!secret || !env.TRIALS) return json({ error: 'Stripe webhook is not configured' }, 503);
  const raw = await request.text();
  const problem = await signatureProblem(raw, request.headers.get('Stripe-Signature'), secret);
  if (problem) {
    console.warn('stripe webhook refused:', problem);
    return json({ error: 'Invalid signature' }, 400);
  }
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: 'Invalid body' }, 400); }
  // A test payment must never unlock anything on the live site, nor the other way round.
  const keyMode = /^[a-z]+_(live|test)_/.exec(env.STRIPE_SECRET_KEY || '')?.[1];
  if (keyMode && typeof event.livemode === 'boolean' && event.livemode !== (keyMode === 'live')) {
    console.warn(`stripe webhook refused: ${event.livemode ? 'live' : 'test'} event, but the site uses a ${keyMode} key`);
    return json({ error: 'Event mode does not match this site' }, 400);
  }
  try {
    const claim = event.id ? await claimEvent(env, event) : 'claimed';
    if (claim === 'done') return json({ ok: true, duplicate: true });
    if (claim === 'busy') return json({ error: 'This event is being handled' }, 409); // Stripe asks again later
    const result = await deliverStripeEvent(env, event, deliver);
    if (event.id) await finishEvent(env, event);
    return json(result);
  } catch (e) {
    console.error('stripe webhook delivery failed', event.type, event.id, e.message);
    if (event.id) await failEvent(env, event, e).catch(() => {});
    if (event.type?.startsWith('checkout.session.')) {
      await alertOwner(env, `failed-${event.id}`, 'a paid order could not be delivered', [`Checkout: ${event.data?.object?.id}`, `Event: ${event.id}`, `Reason: ${e.message}`, 'Stripe will try again for up to 3 days.']);
    }
    return json({ error: 'Delivery failed' }, 500);
  }
}

/** Does what one verified event asks for. Throws if it couldn't, and is safe to run again after that. */
async function deliverStripeEvent(env, event, { onBasketPaid, isPackLink, onPackPaid, onShopRefund, onShopOrderPaid, onGameSubmissionPaid, onPipelinePassPaid, onFactoryPaid }) {
  if (/^checkout\.session\.(completed|async_payment_succeeded)$/.test(event.type) && paid(event.data?.object ?? {})) await saveConsent(env, event.data.object);
  if (await planEvent(env, event)) return { ok: true, action: 'account_plan' }; // passes and Pro belong to accounts, not keys
  const o = event.data?.object ?? {};
  const at = Number(event.created) || null;
  const invoiceSub = () => idOf(o.subscription) ?? idOf(o.parent?.subscription_details?.subscription);
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (!paid(o)) return { ok: true, ignored: true };
      if (o.metadata?.kind === 'shop_order' && o.metadata?.orderId && onShopOrderPaid) {
        await onShopOrderPaid(env, o.metadata.orderId, o);
        return { ok: true, action: 'shop_order' };
      }
      if (o.metadata?.kind === 'game_hosting' && o.metadata?.gameId && onGameSubmissionPaid) {
        await onGameSubmissionPaid(env, o.metadata.gameId, o);
        return { ok: true, action: 'game_hosting' };
      }
      // £2 premium pipeline run in the AI Game-Ready Optimiser (worker/api/autorig.js): marks its pass paid
      if (o.metadata?.kind === 'pipeline_pass' && onPipelinePassPaid) {
        await onPipelinePassPaid(env, o);
        return { ok: true, action: 'pipeline_pass' };
      }
      if (o.metadata?.kind === 'factory' && onFactoryPaid) {
        await onFactoryPaid(env, o);
        return { ok: true, action: 'factory' };
      }
      if (o.metadata?.kind === 'tip' || o.metadata?.plan === 'coffee') {
        if (o.livemode) {
          const sale = { productId: 'stripe:coffee', source: 'stripe', cents: Number(o.amount_total) || 300, currency: String(o.currency || 'gbp').toUpperCase(), createdAt: new Date().toISOString() };
          await env.TRIALS.put(`site-sale:${o.id}`, JSON.stringify(sale), { metadata: sale });
        }
        return { ok: true, action: 'tip' };
      }
      if (o.metadata?.source === 'shop_basket' && onBasketPaid) return onBasketPaid(env, o);
      if (onPackPaid && isPackLink?.(o)) return onPackPaid(env, o);
      const plan = await resolveSessionPlan(env, o, { strict: true });
      if (!plan) {
        if (!Number(o.amount_total)) return { ok: true, ignored: 'nothing was paid' };
        // Money taken for something we don't recognise: never ignored quietly.
        const told = await alertOwner(env, `unknown-${o.id}`, 'a payment was not recognised', [`Checkout: ${o.id}`, `Amount: ${(Number(o.amount_total) / 100).toFixed(2)} ${String(o.currency || 'gbp').toUpperCase()}`, 'Nothing was delivered automatically.']);
        if (!told) throw new Error('unrecognised payment, and the owner could not be alerted');
        return { ok: true, action: 'needs_attention' };
      }
      const { key, record } = await licenceForSession(env, o);
      if (!record.emailed && !isPastOrder(o) && await emailKey(env, o.customer_details?.email, key, record, o)) {
        record.emailed = true;
        await writeRecord(env, await sha256(key), record);
      }
      return { ok: true, action: 'licence' };
    }
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const sub = invoiceSub();
      if (sub) await setStatusByHash(env, await env.TRIALS.get(`licsub:${sub}`), event.type === 'invoice.paid' ? 'active' : 'inactive', at);
      return { ok: true };
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const status = event.type.endsWith('deleted') || !LIVE.has(o.status) ? 'inactive' : 'active';
      await setStatusByHash(env, await env.TRIALS.get(`licsub:${o.id}`), status, at);
      return { ok: true };
    }
    case 'charge.refunded': {
      if (!o.refunded) return { ok: true, ignored: 'partial refund' }; // only a full refund takes the key away
      const hash = await licenceHashForPayment(env, o);
      if (!hash && onShopRefund && await onShopRefund(env, o)) return { ok: true, action: 'shop_refund' };
      const subscription = hash ? (await env.TRIALS.get(recKey(hash), 'json'))?.subscription : null;
      if (subscription && await refundsOldPeriod(env, subscription, o)) return { ok: true, ignored: 'earlier period' };
      // a subscription that keeps renewing works again from its next payment; a one-off refund is final
      await setStatusByHash(env, hash, subscription ? 'inactive' : 'refunded', at);
      return { ok: true };
    }
    case 'charge.dispute.created': {
      // SEC-12: suspend the licence immediately on a card dispute/chargeback, matching charge.refunded.
      await setStatusByHash(env, await licenceHashForPayment(env, o), 'disputed', at);
      return { ok: true };
    }
    default:
      return { ok: true, ignored: true };
  }
}

/** /api/licenses/<action>: Lemon Squeezy's License API, answered from our records. */
export async function handleLicenses(request, env, action) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, CORS);
  if (!env.TRIALS) return json({ error: 'Licence storage is not configured.' }, 503, CORS);
  const type = request.headers.get('Content-Type') || '';
  const body = type.includes('application/json') ? await request.json().catch(() => ({})) : Object.fromEntries(new URLSearchParams(await request.text()));
  const key = String(body.license_key ?? '').trim();
  if (!key || key.length > 100) return json({ error: 'license_key is required.' }, 400, CORS);
  const { hash, record } = await readRecord(env, key);
  if (!record) return json({ activated: false, valid: false, deactivated: false, error: 'license_key not found.' }, 404, CORS);
  const downloadsLimit = record.plan === 'tool' ? null : (record.downloadsLimit ?? STRIPE_PLANS[record.plan]?.downloads ?? null);
  const getUsed = () => (downloadsLimit != null ? Math.min(downloadsLimit, Math.max(0, Number(record.downloadsUsed) || 0)) : null);
  const view = () => {
    const used = getUsed();
    const remaining = downloadsLimit != null ? Math.max(0, downloadsLimit - used) : null;
    return {
      license_key: {
        status: record.status === 'active' ? 'active' : record.status === 'refunded' ? 'disabled' : 'expired',
        activation_limit: deviceLimit(record),
        activation_usage: record.instances.length,
        ...(downloadsLimit != null ? { downloads_limit: downloadsLimit, downloads_used: used, downloads_remaining: remaining } : {}),
      },
      meta: {
        store_id: 'assetbench',
        product_id: record.plan,
        variant_id: record.plan,
        product_name: STRIPE_PLANS[record.plan]?.name ?? record.plan,
        tool_id: record.tool,
        ...(downloadsLimit != null ? { downloads_limit: downloadsLimit } : {}),
      },
    };
  };
  const makeProof = async (instanceId) => {
    const exp = Date.now() + 14 * 86400 * 1000;
    const sig = await hmac(env.LICENSE_SECRET || env.STRIPE_SECRET_KEY || 'assetbench', `proof:${hash}:${instanceId || ''}:${record.plan}:${record.tool || ''}:${exp}`);
    return `${exp}.${sig.slice(0, 32)}`;
  };
  if (action === 'validate') {
    const requestedTool = body.tool_id ? String(body.tool_id).trim() : null;
    if (record.plan === 'desktop' && requestedTool && record.tool && requestedTool !== record.tool) {
      return json({ valid: false, error: `This licence key is for ${record.tool}, not ${requestedTool}.`, ...view() }, 200, CORS);
    }
    const inst = body.instance_id ? record.instances.find((i) => i.id === body.instance_id) : null;
    const valid = record.status === 'active' && (!body.instance_id || Boolean(inst));
    const proof = valid ? await makeProof(inst?.id || body.instance_id || '') : null;
    return json({ valid, ...(proof ? { proof } : {}), error: valid ? null : record.status !== 'active' ? 'This license key is no longer active.' : 'instance_id not found.', ...(inst ? { instance: { id: inst.id, name: inst.name } } : {}), ...view() }, 200, CORS);
  }
  if (action === 'activate') {
    if (record.status !== 'active') return json({ activated: false, error: 'This license key is no longer active.', ...view() }, 400, CORS);
    const requestedTool = body.tool_id ? String(body.tool_id).trim() : null;
    if (record.plan === 'desktop' && requestedTool && record.tool && requestedTool !== record.tool) {
      return json({ activated: false, error: `This Windows Edition key is for ${record.tool}, not ${requestedTool}.`, ...view() }, 400, CORS);
    }
    if (downloadsLimit != null && getUsed() >= downloadsLimit) return json({ activated: false, error: `All ${downloadsLimit} downloads on this key have been used.`, ...view() }, 400, CORS);
    const machineId = body.machine_id ? String(body.machine_id).slice(0, 128) : null;
    // Reinstallation support: if the same Windows PC re-activates, reuse its existing activation slot.
    const existingMachine = machineId ? record.instances.find((i) => i.machineId && i.machineId === machineId) : null;
    if (existingMachine) {
      existingMachine.name = String(body.instance_name || existingMachine.name || 'Desktop').slice(0, 60);
      existingMachine.at = new Date().toISOString();
      await writeRecord(env, hash, record);
      const proof = await makeProof(existingMachine.id);
      return json({ activated: true, reinstalled: true, proof, error: null, instance: { id: existingMachine.id, name: existingMachine.name }, ...view() }, 200, CORS);
    }
    if (record.instances.length >= deviceLimit(record)) return json({ activated: false, error: 'This license key has reached the activation limit.', ...view() }, 400, CORS);
    const inst = { id: crypto.randomUUID(), name: String(body.instance_name || 'Browser').slice(0, 60), ...(machineId ? { machineId } : {}), at: new Date().toISOString() };
    record.instances.push(inst);
    await writeRecord(env, hash, record);
    await bump(env, 'key_activated'); // sales funnel counter (worker/api/stats.js)
    const proof = await makeProof(inst.id);
    return json({ activated: true, proof, error: null, instance: { id: inst.id, name: inst.name }, ...view() }, 200, CORS);
  }
  if (action === 'spend') {
    if (record.status !== 'active') return json({ ok: false, spent: false, error: 'This license key is no longer active.', ...view() }, 400, CORS);
    if (downloadsLimit == null) return json({ ok: true, spent: false, ...view() }, 200, CORS);
    const clientUsed = body.used !== undefined ? Math.min(downloadsLimit, Math.max(0, Math.floor(Number(body.used) || 0))) : 0;
    const base = Math.max(getUsed(), clientUsed);
    const delta = body.count !== undefined ? Math.max(0, Math.min(downloadsLimit, Math.floor(Number(body.count) || 0))) : 1;
    if (delta > 0 && base >= downloadsLimit) {
      if (record.downloadsUsed !== base || record.downloadsLimit !== downloadsLimit) {
        record.downloadsLimit = downloadsLimit;
        record.downloadsUsed = base;
        await writeRecord(env, hash, record);
      }
      return json({ ok: false, spent: false, error: `All ${downloadsLimit} downloads on this key have been used.`, ...view() }, 400, CORS);
    }
    record.downloadsLimit = downloadsLimit;
    record.downloadsUsed = Math.min(downloadsLimit, base + delta);
    await writeRecord(env, hash, record);
    return json({ ok: true, spent: delta > 0, ...view() }, 200, CORS);
  }
  if (action === 'deactivate') {
    const before = record.instances.length;
    record.instances = record.instances.filter((i) => i.id !== body.instance_id);
    if (record.instances.length === before) return json({ deactivated: false, error: 'instance_id not found.', ...view() }, 404, CORS);
    await writeRecord(env, hash, record);
    return json({ deactivated: true, error: null, ...view() }, 200, CORS);
  }
  return json({ error: 'Unknown action.' }, 404, CORS);
}

/**
 * POST /api/licence/resend { email }: "Lost your key?" - looks up that email's paid checkouts on Stripe and emails
 * every key again (keys are re-derived from the sessions, so no emails are stored here). Always answers the same,
 * so it can't be used to find out who bought. Limited to 5 a hour per network and 3 per email.
 */
export async function handleResendKeys(request, env, { orderLink } = {}) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!mailSender(env) || !env.STRIPE_SECRET_KEY || !env.TRIALS) return json({ ok: false, error: 'These emails are not set up yet. Contact us and we\'ll send your order.' }, 503);
  const body = await request.json().catch(() => ({}));
  const typed = String(body?.email ?? '').trim();
  const email = typed.toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(email)) return json({ ok: false, error: 'Enter the email address you bought with.' }, 400);
  const limit = async (name, max) => {
    const k = `resend:${name}:${await sha256(name === 'ip' ? request.headers.get('CF-Connecting-IP') || 'local' : email)}`;
    const n = Number(await env.TRIALS.get(k)) || 0;
    if (n >= max) return false;
    await env.TRIALS.put(k, String(n + 1), { expirationTtl: 3600 });
    return true;
  };
  if (!await limit('ip', 5) || !await limit('email', 3)) return json({ ok: false, error: 'Too many requests - try again in an hour.' }, 429);
  const done = json({ ok: true, message: 'If that email has bought from Asset Bench, its keys and downloads are on their way. Check your spam folder too.' });
  const sessions = new Map();
  try {
    for (const e of new Set([typed, email])) { // Stripe may match the address exactly as it was typed at checkout
      const list = await stripe(env, 'GET', `/checkout/sessions?status=complete&limit=50&customer_details[email]=${encodeURIComponent(e)}&expand[]=data.payment_intent.latest_charge`);
      for (const s of list.data ?? []) sessions.set(s.id, s);
    }
    const keys = [];
    const orders = [];
    for (const s of sessions.values()) {
      if (!paid(s) || String(s.customer_details?.email ?? '').trim().toLowerCase() !== email) continue;
      const order = orderLink && await orderLink(env, s);
      if (order) { orders.push(`${order.names.join(', ')}: ${env.SITE_URL || SITE}${order.path}`); continue; }
      if (s.metadata?.source === 'shop_basket' || s.metadata?.kind || !await resolveSessionPlan(env, s)) continue;
      const { key, record } = await licenceForSession(env, s);
      keys.push(`${STRIPE_PLANS[record.plan].name}${record.tool ? ` (${record.tool})` : ''}: ${key}${record.status === 'active' ? '' : ` - ${record.status}`}`);
    }
    if (!keys.length && !orders.length) return done;
    const parts = [
      ...(keys.length ? [`Your licence keys:\n\n${keys.join('\n')}\n\nPaste one into any Asset Bench tool's licence box, or on ${SITE}/pricing.`] : []),
      ...(orders.length ? [`Your orders and downloads:\n\n${orders.join('\n\n')}\n\nEach download link on those pages works for 24 hours. Open the page again for a new one.`] : []),
    ];
    const sent = await sendMail(env, { id: `again-${crypto.randomUUID()}`, purchase: true, to: email, subject: 'Your Asset Bench keys and orders', text: `${parts.join('\n\n\n')}\n\nDidn't ask for this? You can ignore it.` });
    if (!sent) console.error('keys and orders email refused');
  } catch (e) {
    console.error('keys and orders email failed:', e.message);
  }
  return done;
}
