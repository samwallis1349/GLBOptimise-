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

import { ASSETS, MERCH, ANIMATION_PACKS, isModel } from '../src/pages/vault/vaultCatalog.js';
import { getShopProduct } from '../src/shared/config/shopProducts.js';
import { stripe, hmac, shopOrigin } from './stripe.js';
import { PACK_PENCE } from './packs.js';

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

async function signedPackUrl(env, id, exp) {
  const sig = await hmac(secretOf(env), `pack:${id}:${exp}`);
  return `/api/vault/pack-download?${new URLSearchParams({ id, exp: String(exp), sig })}`;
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
    if (isModel(asset) || asset.model) {
      const isFree = (asset.price ?? 0) === 0;
      if (isFree) {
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
      return {
        id: asset.id,
        kind: 'pack',
        name: `${asset.name} — 3D Game-Ready Pack`,
        category: '3D Character Pack',
        description: 'Rigged & animated GLB/FBX game-ready character pack',
        unitPence: PACK_PENCE,
        qty: 1, // digital pack: quantity locked to 1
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
      nextLabel: 'Customise in Merch Studio →',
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
    },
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

async function getBasketResult(request, env, url) {
  const sessionId = url.searchParams.get('session_id') || '';
  if (!SESSION_RE.test(sessionId)) {
    return json({ ok: false, error: 'Missing or invalid Stripe session reference.' }, 400);
  }

  let session;
  try {
    session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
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

  const manifest = env.TRIALS
    ? await env.TRIALS.get(`basket:${basketRef}`, 'json').catch(() => null)
    : null;
  if (!manifest) {
    return json({ ok: false, error: 'Basket receipt record expired. Reply to your Stripe receipt email and we will send your downloads right away.' }, 404);
  }

  const exp = Date.now() + TTL_MS;
  const items = [];
  for (const p of manifest.paidItems || []) {
    if (p.kind === 'pack') {
      const hasZip = env.PACKS ? Boolean(await env.PACKS.head(`packs/${p.id}.zip`).catch(() => null)) : false;
      items.push({
        ...p,
        downloadUrl: hasZip ? await signedPackUrl(env, p.id, exp) : `/vault/models/${encodeURIComponent(p.id)}.glb`,
        filename: hasZip ? `${p.id}-pack.zip` : `${p.id}.glb`,
        expires: hasZip ? exp : null,
      });
    } else {
      items.push(p);
    }
  }
  for (const f of manifest.freeItems || []) {
    items.push(f);
  }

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
