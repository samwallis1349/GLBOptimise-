/**
 * 🛒 Multi-item Shop Basket Checkout via Stripe Checkout Sessions.
 *
 *   POST /api/basket/checkout          <- { items: [{ id, qty, ... }], email? }
 *        -> { ok, url, sessionId, totalPence, paidCount, freeCount }
 *        or { ok, freeOnly: true, freeItems } when basket has only free downloads
 *   GET  /api/basket/result?session_id=cs_...
 *        -> { ok, paid, totalPence, currency, items: [{ id, name, qty, unitPence, downloadUrl?, ... }] }
 *
 * All prices are strictly resolved server-side from AssetBench's trusted catalogue
 * (never trusting client-submitted prices). Purchased 3D character packs receive
 * 24-hour HMAC-signed R2 download links matching worker/packs.js.
 */

import { ASSETS, MERCH, ANIMATION_PACKS, isModel, isNewsArtPack } from '../src/pages/vault/vaultCatalog.js';
import { getShopProduct } from '../src/shared/config/shopProducts.js';
import { getImagePack, imagePackDescription } from '../src/shared/config/imagePacks.js';
import { getLibraryPack } from '../src/shared/config/libraryPacks.js';
import { stripe, hmac, shopOrigin } from './stripe.js';
import { PACK_PENCE } from './packs.js';
import { alertOwner, isPastOrder, isRefunded, markRefunded, ORDER_TTL_S, REFUNDED, sendOrderEmail } from './orderMail.js';
import { consentMeta } from './consent.js';

const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
const SAFE_ID = /^[a-z0-9](?:[a-z0-9-]{0,68}[a-z0-9])?$/;
const TTL_MS = 24 * 3600 * 1000;
const BASKET_TTL_S = 30 * 86400;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

const secretOf = (env) => env.LICENSE_SECRET || env.STRIPE_SECRET_KEY || env.API_ADMIN_KEY || '';

/** `order` ties the link to its payment, so a refund stops it (packs.js checks). */
async function signedPackUrl(env, id, exp, order) {
  const sig = await hmac(secretOf(env), `pack:${id}:${exp}:${order}`);
  return `/api/vault/pack-download?${new URLSearchParams({ id, exp: String(exp), order, sig })}`;
}

function merchPricePence(m) {
  if (/poster|print/i.test(m.kind || '')) return 1200;
  if (/sticker/i.test(m.kind || '')) return 600;
  return 1500;
}

/** Resolve one basket item strictly from server-side catalogue / live KV listings. */
async function resolveItem(raw, env, liveListings) {
  const id = String(raw?.id || '').trim();
  const qty = Math.max(1, Math.min(20, Math.round(Number(raw?.qty) || 1)));
  if (!id || !SAFE_ID.test(id)) return null;

  // 1. Free Animation Packs (all 5 packs)
  const animPack = ANIMATION_PACKS.find((p) => p.id === id);
  if (animPack) {
    return {
      id: animPack.id,
      kind: 'animation-pack',
      name: animPack.name,
      category: 'Animations',
      unitPence: 0,
      qty: 1,
      downloadUrl: animPack.downloadZip,
      filename: animPack.zipFilename || `${animPack.id}.zip`,
    };
  }

  // 1b. AI Image Packs (src/shared/config/imagePacks.js): paid ZIPs delivered by a signed R2 link after payment
  const imagePack = getImagePack(id);
  if (imagePack) {
    return {
      id: imagePack.id,
      kind: 'image-pack',
      name: `${imagePack.name}: ${imagePack.count} AI Images`,
      category: 'AI Image Pack',
      description: imagePackDescription(imagePack).slice(0, 220),
      unitPence: Math.round(Number(imagePack.priceGbp) * 100),
      qty: 1, // digital pack: quantity locked to 1
    };
  }

  // 1c. Packs from the Assets pages (src/shared/config/libraryPacks.js): a ZIP of CC0 work, by signed R2 link
  const libraryPack = getLibraryPack(id);
  if (libraryPack) {
    return {
      id: libraryPack.id,
      kind: 'pack',
      name: libraryPack.name,
      category: 'Asset Pack',
      description: `${libraryPack.tagline} A sorted collection of CC0 work by other makers.`.slice(0, 220),
      unitPence: Math.round(libraryPack.price * 100),
      qty: 1,
      zipOnly: true,
    };
  }

  // 2. Studio Orders (custom production products)
  const studio = getShopProduct(id);
  if (studio) {
    const unitPence = Math.max(100, Math.round((Number(studio.priceGbp) || 0) * 100));
    return {
      id: studio.id,
      kind: 'studio',
      name: `AssetBench Studio — ${studio.name}`,
      category: 'Studio Order',
      description: studio.summary || 'Custom production order fulfilled by AssetBench Studio',
      unitPence,
      qty,
      nextHref: `/shop/${encodeURIComponent(studio.id)}`,
      nextLabel: 'Submit brief & files →',
    };
  }

  // 3. Vault built-in or live assets (Colouring Pages, 3D Characters, 3D Props)
  const asset =
    ASSETS.find((a) => a.id === id) ||
    (Array.isArray(liveListings) ? liveListings.find((a) => a && a.id === id) : null);

  if (asset) {
    // 🗺 isometric maps (16 Dec 2026): free ZIP or a paid pack ZIP (zipOnly: never falls back to a model link)
    if (asset.cat === 'maps' && asset.sub === 'maps') {
      const price = Number(asset.price);
      if (price === 0 && asset.downloadZip) {
        return { id: asset.id, kind: 'colouring', name: asset.name, category: 'Isometric Map', unitPence: 0, qty: 1, downloadUrl: asset.downloadZip, filename: `${asset.id}-pack.zip` };
      }
      if (!(price > 0)) return null;
      return {
        id: asset.id,
        kind: 'pack',
        name: `${asset.name} — Isometric Map`,
        category: 'Isometric Map',
        description: (asset.tagline || 'Empty isometric game map (PNG)').slice(0, 220),
        unitPence: Math.round(price * 100),
        qty: 1,
        zipOnly: true,
      };
    }
    // 📰 news art packs (18 Dec 2026): a paid ZIP of AI news pictures, sold like a map pack
    if (isNewsArtPack(asset)) {
      const price = Number(asset.price);
      if (!(price > 0)) return null;
      return {
        id: asset.id,
        kind: 'pack',
        name: `${asset.name} — AI Art Pack`,
        category: 'AI Art Pack',
        description: (asset.tagline || 'AI-generated news pictures (PNG)').slice(0, 220),
        unitPence: Math.round(price * 100),
        qty: 1,
        zipOnly: true,
      };
    }
    if (asset.sub === 'colouring-pages') {
      return {
        id: asset.id,
        kind: 'colouring',
        name: asset.name,
        category: 'Colouring Page',
        unitPence: 0,
        qty: 1,
        downloadUrl: asset.downloadZip || `/api/vault/free-pack?id=${encodeURIComponent(asset.id)}`,
        filename: `${asset.id}-pack.zip`,
      };
    }
    if (asset.kind === 'character-kit' || isModel(asset) || asset.model) {
      const isFree = (asset.price ?? 0) === 0;
      if (isFree && asset.model) {
        return {
          id: asset.id,
          kind: 'free-model',
          name: asset.name,
          category: '3D Model',
          unitPence: 0,
          qty: 1,
          downloadUrl: asset.model,
          filename: `${asset.id}.glb`,
        };
      }
      const unitPence = Number.isFinite(Number(asset.price)) && Number(asset.price) > 0
        ? Math.round(Number(asset.price) * 100)
        : PACK_PENCE;
      return {
        id: asset.id,
        kind: 'pack',
        name: asset.kind === 'character-kit' ? asset.name : `${asset.name} — 3D Game-Ready Pack`,
        category: '3D Character Pack',
        description: (asset.tagline || 'Rigged & animated GLB/FBX game-ready character pack').slice(0, 220),
        unitPence,
        qty: 1, // digital pack: quantity locked to 1
        zipOnly: asset.kind === 'character-kit',
      };
    }
  }

  // 4. Merch items
  const merch = MERCH.find((m) => m.id === id);
  if (merch) {
    return {
      id: merch.id,
      kind: 'merch',
      name: `${merch.name} (${merch.kind || 'Merch'})`,
      category: merch.kind || 'Merch',
      description: 'AssetBench official merchandise',
      unitPence: merchPricePence(merch),
      qty,
      nextHref: `/merch-studio?name=${encodeURIComponent(merch.name)}`,
      nextLabel: 'Customise in Merch Mockup Generator →',
    };
  }

  return null;
}

async function createBasketCheckout(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Expected JSON body with items.' }, 400);
  }
  const rawItems = Array.isArray(body?.items) ? body.items.slice(0, 30) : [];
  if (!rawItems.length) return json({ ok: false, error: 'Your basket is empty.' }, 400);

  const liveListings = env.TRIALS
    ? await env.TRIALS.get('vault_listings', 'json').catch(() => [])
    : [];

  const resolved = [];
  const seen = new Set();
  for (const r of rawItems) {
    const item = await resolveItem(r, env, liveListings);
    if (!item) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    resolved.push(item);
  }

  if (!resolved.length) {
    return json({ ok: false, error: 'None of the selected items could be matched to the catalogue.' }, 400);
  }

  const freeItems = resolved.filter((x) => x.unitPence === 0);
  const paidItems = resolved.filter((x) => x.unitPence > 0);

  if (!paidItems.length) {
    return json({ ok: true, freeOnly: true, freeItems, paidCount: 0, freeCount: freeItems.length, totalPence: 0 });
  }

  if (!env.STRIPE_SECRET_KEY) {
    return json({ ok: false, error: 'Stripe checkout is not configured yet.' }, 503);
  }

  const origin = shopOrigin(request, env);
  const basketRef = crypto.randomUUID();
  const totalPence = paidItems.reduce((sum, x) => sum + x.unitPence * x.qty, 0);
  const email = String(body?.email || '').trim().slice(0, 120);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const manifest = {
    ref: basketRef,
    paidItems,
    freeItems,
    totalPence,
    email: emailValid ? email : '',
    createdAt: new Date().toISOString(),
  };

  if (env.TRIALS) {
    await env.TRIALS.put(`basket:${basketRef}`, JSON.stringify(manifest), { expirationTtl: BASKET_TTL_S });
  }

  const line_items = {};
  paidItems.forEach((item, i) => {
    line_items[i] = {
      quantity: item.qty,
      price_data: {
        currency: 'gbp',
        unit_amount: item.unitPence,
        product_data: {
          name: item.name.slice(0, 120),
          ...(item.description ? { description: item.description.slice(0, 220) } : {}),
        },
      },
    };
  });

  const hasPhysical = paidItems.some((x) => x.kind === 'merch');
  // UK Consumer Contracts Regulations 2013: digital content only loses the 14-day
  // cancellation right if the buyer expressly asks for immediate delivery and
  // acknowledges losing that right. The basket checkbox sends digitalConsent.
  const hasDigital = paidItems.some((x) => x.kind !== 'merch');
  if (hasDigital && body?.digitalConsent !== true) {
    return json({ ok: false, error: 'Please tick the box to confirm immediate delivery of your digital items before checkout.' }, 400);
  }
  const consentAt = new Date().toISOString();
  const params = {
    mode: 'payment',
    line_items,
    allow_promotion_codes: 'true',
    success_url: `${origin}/basket/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/shop?basket=1`,
    ...(emailValid ? { customer_email: email } : {}),
    ...(hasPhysical ? { shipping_address_collection: { allowed_countries: { 0: 'GB', 1: 'US', 2: 'CA', 3: 'AU', 4: 'IE', 5: 'DE', 6: 'FR', 7: 'NL', 8: 'ES', 9: 'IT' } } } : {}),
    metadata: {
      source: 'shop_basket',
      basket_ref: basketRef,
      item_count: String(paidItems.length),
      ...(hasDigital ? { digital_consent: 'immediate_delivery_waiver_accepted', digital_consent_at: consentAt, ...consentMeta('download') } : {}),
    },
    ...(hasDigital ? { custom_text: { submit: { message: 'Digital items are delivered immediately after payment. You agreed to immediate delivery and that your 14-day right to cancel ends once the download is made available.' } } } : {}),
  };

  try {
    const session = await stripe(env, 'POST', '/checkout/sessions', params);
    if (!session?.url) return json({ ok: false, error: 'Stripe did not return a checkout URL.' }, 502);
    return json({
      ok: true,
      url: session.url,
      sessionId: session.id,
      paidCount: paidItems.length,
      freeCount: freeItems.length,
      totalPence,
    });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'Could not start Stripe checkout.' }, 502);
  }
}

/** What the buyer gets, with fresh 24-hour download links. An item with a `note` couldn't be linked. */
async function deliverables(env, manifest, sessionId) {
  const exp = Date.now() + TTL_MS;
  const items = [];
  for (const p of manifest.paidItems || []) {
    if (p.kind === 'pack') {
      const hasZip = env.PACKS ? Boolean(await env.PACKS.head(`packs/${p.id}.zip`).catch(() => null)) : false;
      if (hasZip) {
        items.push({
          ...p,
          downloadUrl: await signedPackUrl(env, p.id, exp, sessionId),
          filename: `${p.id}.zip`,
          expires: exp,
        });
      } else if (p.zipOnly) {
        items.push({
          ...p,
          note: 'Your payment went through, but this pack is still syncing. Reply to your Stripe receipt and we will send it right away.',
        });
      } else {
        items.push({
          ...p,
          downloadUrl: `/vault/models/${encodeURIComponent(p.id)}.glb`,
          filename: `${p.id}.glb`,
          expires: null,
        });
      }
    } else if (p.kind === 'image-pack') {
      const hasZip = env.PACKS ? Boolean(await env.PACKS.head(`packs/${p.id}.zip`).catch(() => null)) : false;
      items.push({
        ...p,
        ...(hasZip
          ? { downloadUrl: await signedPackUrl(env, p.id, exp, sessionId), filename: `${p.id}.zip`, expires: exp }
          : { note: 'Your payment went through, but this pack is not uploaded yet. Reply to your Stripe receipt and we will send it.' }),
      });
    } else {
      items.push(p);
    }
  }
  for (const f of manifest.freeItems || []) {
    items.push(f);
  }
  return items;
}

async function recordSale(env, session, manifest) {
  // Record live sale once for owner analytics
  if (env.TRIALS && session.livemode) {
    const saleKey = `site-sale:basket:${session.id}`;
    const already = await env.TRIALS.get(saleKey).catch(() => null);
    if (!already) {
      const sale = {
        productId: `basket:${(manifest.paidItems || []).map((x) => x.id).join(',').slice(0, 60)}`,
        source: 'stripe',
        cents: Number(session.amount_total) || manifest.totalPence || 0,
        currency: String(session.currency || 'gbp').toUpperCase(),
        at: new Date().toISOString(),
      };
      await env.TRIALS.put(saleKey, JSON.stringify(sale), { metadata: sale }).catch(() => {});
    }
  }
}

const orderKey = (sessionId) => `basket-order:${sessionId}`;

/**
 * What a paid basket held. Saved from the 30-day basket the first time it's needed and then kept, without the buyer's
 * email address, so the order can be opened again later. Null if there's no record of it.
 */
async function savedOrder(env, session) {
  if (!env.TRIALS) return null;
  const saved = await env.TRIALS.get(orderKey(session.id), 'json');
  if (saved) return saved;
  const ref = session?.metadata?.basket_ref || '';
  const basket = ref ? await env.TRIALS.get(`basket:${ref}`, 'json') : null;
  if (!basket) return null;
  const { email, ...order } = basket;
  await env.TRIALS.put(orderKey(session.id), JSON.stringify({ ...order, savedAt: new Date().toISOString() }), { expirationTtl: ORDER_TTL_S });
  return order;
}

const thanksPath = (session) => `/basket/thanks?session_id=${encodeURIComponent(session.id)}`;
const label = (x) => (x.qty > 1 ? `${x.qty} × ${x.name}` : x.name);

/**
 * The webhook's side of a paid basket (26 Dec 2026; before this only the thank-you page delivered, so a buyer who
 * closed it got nothing). Emails the buyer a link to their downloads, once, and alerts the owner about anything a
 * person has to do: merchandise, studio jobs, a missing file. Throws if it couldn't, so Stripe tries again.
 */
export async function deliverBasketOrder(env, session) {
  const order = await savedOrder(env, session);
  if (!order) throw new Error('the saved basket for this payment was not found');
  await recordSale(env, session, order);
  if (await isRefunded(env, session.id)) return { ok: true, action: 'basket_order', refunded: true };

  const items = await deliverables(env, order, session.id);
  const downloads = items.filter((x) => x.downloadUrl);
  const byHand = items.filter((x) => !x.downloadUrl);
  const problems = byHand.map((x) => (x.note ? `No download file for: ${label(x)}` : `To make and send by hand: ${label(x)}`));
  const emailed = `basket-emailed:${session.id}`;
  let refused = false;
  if (downloads.length && !order.emailedAt && !await env.TRIALS.get(emailed)) {
    const to = session.customer_details?.email;
    if (isPastOrder(session)) problems.push('An older order came through again. The buyer was not emailed.');
    else if (to && await sendOrderEmail(env, {
      session, to, names: downloads.map(label), path: thanksPath(session),
      note: `Each download link on that page works for 24 hours. Open the page again for a new one.${byHand.length ? ' The rest of your order is handled separately.' : ''}`,
    })) await env.TRIALS.put(emailed, '1', { expirationTtl: ORDER_TTL_S });
    else { refused = true; problems.push('The email to the buyer was refused, so they have no download link yet. Their address is on the payment in Stripe.'); }
  }
  if (problems.length && !await alertOwner(env, `basket-${session.id}`, 'a shop order needs you', [`Checkout: ${session.id}`, ...problems])) {
    throw new Error('the owner could not be alerted about this order');
  }
  if (refused) throw new Error('the email to the buyer was refused');
  return { ok: true, action: 'basket_order', ...(problems.length ? { needsAttention: true } : {}) };
}

/** A payment refunded in full: marks the Shop order it bought, so its downloads stop. False if it wasn't one. */
export async function markShopRefund(env, charge) {
  const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!pi || !env.STRIPE_SECRET_KEY) return false;
  const s = (await stripe(env, 'GET', `/checkout/sessions?limit=1&payment_intent=${encodeURIComponent(pi)}`)).data?.[0];
  if (!s || !(s.metadata?.source === 'shop_basket' || s.metadata?.kind === 'shop_order' || s.payment_link)) return false;
  await markRefunded(env, s.id);
  return true;
}

/** What a paid basket held, by name, refunded or not. Empty when it isn't on file any more. */
export async function basketOrderNames(env, session) {
  const order = await savedOrder(env, session);
  return order ? [...(order.paidItems || []), ...(order.freeItems || [])].map(label) : [];
}

/** For "Your keys and orders": { names, path } of a paid basket with something to download, or null. */
export async function basketOrderLink(env, session) {
  if (session?.metadata?.source !== 'shop_basket' || await isRefunded(env, session.id, session)) return null;
  const order = await savedOrder(env, session);
  const names = order ? (await deliverables(env, order, session.id)).filter((x) => x.downloadUrl).map(label) : [];
  return names.length ? { names, path: thanksPath(session) } : null;
}

async function getBasketResult(request, env, url) {
  const sessionId = url.searchParams.get('session_id') || '';
  if (!SESSION_RE.test(sessionId)) {
    return json({ ok: false, error: 'Missing or invalid Stripe session reference.' }, 400);
  }

  let session;
  try {
    session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge`);
  } catch (err) {
    return json({ ok: false, error: `Stripe: ${err instanceof Error ? err.message : 'lookup failed'}` }, 502);
  }

  const isPaid = session?.payment_status === 'paid' || session?.payment_status === 'no_payment_required';
  if (!isPaid) {
    return json({ ok: false, pending: true, error: 'Stripe has not confirmed this payment yet.' }, 202);
  }

  const basketRef = session?.metadata?.basket_ref || '';
  if (!basketRef || session?.metadata?.source !== 'shop_basket') {
    return json({ ok: false, error: 'This payment session was not created from the Shop basket.' }, 403);
  }

  if (await isRefunded(env, session.id, session)) return json(REFUNDED, 410);

  const manifest = await savedOrder(env, session).catch(() => null);
  if (!manifest) {
    return json({ ok: false, error: 'Basket receipt record expired. Reply to your Stripe receipt email and we will send your downloads right away.' }, 404);
  }

  const items = await deliverables(env, manifest, session.id);
  await recordSale(env, session, manifest);

  return json({
    ok: true,
    paid: true,
    sessionId: session.id,
    email: session.customer_details?.email || manifest.email || '',
    totalPence: Number(session.amount_total) || manifest.totalPence || 0,
    currency: String(session.currency || 'gbp').toUpperCase(),
    items,
  });
}

export function handleBasketApi(request, env, url) {
  if (url.pathname === '/api/basket/checkout' && request.method === 'POST') {
    return createBasketCheckout(request, env);
  }
  if (url.pathname === '/api/basket/result' && request.method === 'GET') {
    return getBasketResult(request, env, url);
  }
  return json({ ok: false, error: 'Not found' }, 404);
}
