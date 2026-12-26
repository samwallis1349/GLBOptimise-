/**
 * Secure Public Shop ↔ Private Habitat Order Handover & AI Product Finder (Cloudflare Worker).
 *
 * Public endpoints (safe for website visitors; never expose Habitat credentials or admin data):
 *   GET  /api/shop-orders/catalog
 *   POST /api/shop-orders/recommend            <- { query } -> recommends an existing catalogue product only
 *   POST /api/shop-orders/create               <- multipart or JSON order + optional customer file upload
 *   GET  /api/shop-orders/status?orderId=&token=[&session_id=]
 *   GET  /api/shop-orders/download/:orderId?token=
 *
 * Private Habitat-only endpoints (strictly authenticated with API_ADMIN_KEY Bearer token):
 *   GET  /api/shop-orders/habitat/pending
 *   GET  /api/shop-orders/habitat/order/:orderId
 *   GET  /api/shop-orders/habitat/input/:orderId/:fileId
 *   POST /api/shop-orders/habitat/status       <- { orderId, status, stage, progress?, error?, retries?, notes? }
 *   POST /api/shop-orders/habitat/deliver      <- multipart: orderId, manifest (JSON), archive (ZIP)
 *   POST /api/shop-orders/habitat/readiness    <- { products: { [productId]: { liveEnabled, lastTestPassed, lastTestAt } } }
 */

import { alertOwner, isPastOrder, isRefunded, mailSender, ORDER_TTL_S, REFUNDED, sendOrderEmail } from './orderMail.js';
import { consentMeta, NEEDS_TICK } from './consent.js';
import {
  SHOP_CATEGORIES,
  SHOP_PRODUCTS,
  getShopProduct,
  matchShopProduct,
} from '../src/shared/config/shopProducts.js';
import { authorised } from './vault.js';
import { hmac, stripe, shopOrigin } from './stripe.js';

const ORDER_PREFIX = 'shop_order:';
const ORDER_INDEX_KEY = 'shop_orders_index';
const READINESS_KEY = 'shop_products_readiness';
const R2_INPUT_PREFIX = 'shop-orders/inputs/';
const R2_DELIVERY_PREFIX = 'shop-orders/deliverables/';
const KV_FILE_PREFIX = 'shop_file:';

const MAX_INPUT_BYTES = 50 * 1024 * 1024;
const MAX_DELIVERY_BYTES = 100 * 1024 * 1024;
const KV_MAX_BYTES = 20 * 1024 * 1024;
const MAX_INDEX = 500;
const AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });

const clean = (v, max = 500) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const safeFile = (name) => String(name || 'upload.bin').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 90) || 'upload.bin';

function sameText(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  if (!x || x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

function makeOrderId() {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  return `AB-${ts}-${rnd}`;
}

async function orderAccessToken(env, orderId, nonce) {
  const secret = env.SHOP_ORDER_SECRET || env.LICENSE_SECRET || env.STRIPE_SECRET_KEY || env.API_ADMIN_KEY || 'assetbench-shop-order-dev';
  return (await hmac(secret, `shop-order:${orderId}:${nonce}`)).slice(0, 40);
}

async function verifyOrderToken(env, order, token) {
  if (!order || !token) return false;
  const expected = await orderAccessToken(env, order.orderId, order.nonce);
  return sameText(expected, token);
}

async function putBinary(env, r2Key, kvKey, bytes, contentType) {
  if (env.PACKS) {
    await env.PACKS.put(r2Key, bytes, { httpMetadata: { contentType } });
    return 'r2';
  }
  if (!env.TRIALS) throw new Error('Order file storage is not configured.');
  if (bytes.byteLength > KV_MAX_BYTES) throw new Error('File exceeds KV limit and R2 bucket is unavailable.');
  await env.TRIALS.put(kvKey, bytes, { metadata: { contentType } });
  return 'kv';
}

async function getBinary(env, r2Key, kvKey) {
  if (env.PACKS) {
    const obj = await env.PACKS.get(r2Key);
    if (obj) return { body: obj.body, contentType: obj.httpMetadata?.contentType || 'application/octet-stream', size: obj.size };
  }
  if (env.TRIALS) {
    const { value, metadata } = await env.TRIALS.getWithMetadata(kvKey, 'arrayBuffer');
    if (value) return { body: value, contentType: metadata?.contentType || 'application/octet-stream', size: value.byteLength };
  }
  return null;
}

async function readIndex(env) {
  if (!env.TRIALS) return [];
  try { return (await env.TRIALS.get(ORDER_INDEX_KEY, 'json')) ?? []; } catch { return []; }
}

async function writeIndex(env, ids) {
  if (!env.TRIALS) return;
  await env.TRIALS.put(ORDER_INDEX_KEY, JSON.stringify(ids.slice(0, MAX_INDEX)));
}

async function readOrder(env, orderId) {
  if (!env.TRIALS || !orderId) return null;
  try { return await env.TRIALS.get(ORDER_PREFIX + orderId, 'json'); } catch { return null; }
}

async function writeOrder(env, order) {
  if (!env.TRIALS) throw new Error('Order store (TRIALS KV) is not configured.');
  order.updatedAt = new Date().toISOString();
  await env.TRIALS.put(ORDER_PREFIX + order.orderId, JSON.stringify(order), { expirationTtl: ORDER_TTL_S });
  const ids = (await readIndex(env)).filter((id) => id !== order.orderId);
  ids.unshift(order.orderId);
  await writeIndex(env, ids);
}

async function readReadiness(env) {
  if (!env.TRIALS) return {};
  try { return (await env.TRIALS.get(READINESS_KEY, 'json')) ?? {}; } catch { return {}; }
}

function isProductLive(product, readinessMap) {
  const entry = readinessMap?.[product.id];
  if (entry && typeof entry.liveEnabled === 'boolean') return entry.liveEnabled;
  return Boolean(product.defaultLiveEnabled);
}

/** Public-safe view of an order (never exposes private agent paths, keys or other orders). */
function publicOrderView(order, token = '') {
  return {
    orderId: order.orderId,
    productId: order.productId,
    productName: order.productName,
    priceGbp: order.priceGbp,
    status: order.status,
    stage: order.stage || '',
    progress: Number(order.progress) || 0,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    paidAt: order.paidAt || null,
    deliveredAt: order.deliveredAt || null,
    error: order.status === 'failed' ? (order.error || 'Production encountered an error and has been flagged for retry.') : null,
    deliverables: Array.isArray(order.deliverables) ? order.deliverables : [],
    downloadUrl: order.status === 'delivered' && order.deliveryFile && token
      ? `/api/shop-orders/download/${encodeURIComponent(order.orderId)}?token=${encodeURIComponent(token)}`
      : null,
  };
}

/**
 * Push a newly paid order to Habitat's private ingest webhook if HABITAT_ORDER_WEBHOOK_URL is configured.
 * If not configured (or Habitat is offline), the order remains in `queued_for_habitat` so Habitat's
 * authenticated pull loop picks it up automatically without data loss.
 */
async function pushOrderToHabitat(env, order) {
  const url = String(env.HABITAT_ORDER_WEBHOOK_URL || '').trim();
  const secret = String(env.HABITAT_ORDER_SECRET || env.API_ADMIN_KEY || '').trim();
  if (!url || !secret) return { pushed: false, reason: 'pull-mode' };

  const payload = JSON.stringify({
    orderId: order.orderId,
    productId: order.productId,
    agentId: order.agentId,
    productName: order.productName,
    priceGbp: order.priceGbp,
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    brief: order.brief,
    options: order.options,
    inputFiles: order.inputFiles,
    paidAt: order.paidAt,
    createdAt: order.createdAt,
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await hmac(secret, `${ts}.${payload}`);
  try {
    const res = await (env.fetch ?? fetch)(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Habitat-Timestamp': ts,
        'X-Habitat-Signature': sig,
      },
      body: payload,
    });
    return { pushed: res.ok, status: res.status };
  } catch (err) {
    return { pushed: false, error: err.message };
  }
}

/**
 * Called from worker/stripe.js webhook OR from /api/shop-orders/status once Stripe confirms payment. With `strict`
 * (the webhook) it throws when the order can't be found or handed over, so Stripe retries; the retry hands it over.
 */
export async function markShopOrderPaid(env, orderId, session = null, { strict = false } = {}) {
  const order = await readOrder(env, orderId);
  if (!order) {
    if (strict) throw new Error(`Paid shop order ${orderId} was not found`);
    return null;
  }
  if (order.status === 'awaiting_payment') {
    order.status = 'queued_for_habitat';
    order.stage = 'Payment confirmed — dispatching to specialist workshop agent';
    order.progress = 10;
    order.paidAt = new Date().toISOString();
    if (session?.id) order.stripeSessionId = session.id;
    if (session?.payment_intent) {
      order.paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent.id;
    }
    if (session?.customer_details?.email && !order.customerEmail) {
      order.customerEmail = clean(session.customer_details.email, 160);
    }
    await writeOrder(env, order);
  }
  if (order.status === 'queued_for_habitat' && !order.habitatNotifiedAt) {
    const push = await pushOrderToHabitat(env, order);
    if (push.pushed) {
      order.habitatNotifiedAt = new Date().toISOString();
      await writeOrder(env, order);
    } else if (strict && push.reason !== 'pull-mode') {
      throw new Error(`Shop order ${orderId} was not accepted by the workshop (${push.status || push.error})`);
    }
  }
  return order;
}

/** A signed-in customer's own orders (worker/account.js; the email is verified there), newest first. */
export async function shopOrdersForEmail(env, email) {
  const orders = await Promise.all((await readIndex(env)).map((id) => readOrder(env, id)));
  const mine = orders.filter((o) => o && o.status !== 'awaiting_payment' && String(o.customerEmail || '').trim().toLowerCase() === email).slice(0, 30);
  return Promise.all(mine.map(async (o) => {
    const token = await orderAccessToken(env, o.orderId, o.nonce);
    return { ...publicOrderView(o, token), viewUrl: `/shop?order=${encodeURIComponent(o.orderId)}&token=${encodeURIComponent(token)}` };
  }));
}

/** The webhook's side of a made-to-order payment: hands it over, then emails the buyer the link to their order. */
export async function deliverShopOrder(env, orderId, session) {
  const order = await markShopOrderPaid(env, orderId, session, { strict: true });
  const done = `order-email:${orderId}`;
  if (await env.TRIALS.get(done) || isPastOrder(session)) return order;
  if (!mailSender(env)) { // the workshop has the order, so it isn't lost: log it, don't fail the payment
    console.error('order email not sent, email is not set up:', orderId);
    return order;
  }
  const to = session?.customer_details?.email || order.customerEmail;
  const token = await orderAccessToken(env, orderId, order.nonce);
  const sent = Boolean(to) && await sendOrderEmail(env, {
    session, to, names: [order.productName], path: `/shop?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}`,
  });
  if (!sent && !await alertOwner(env, `shop-${orderId}`, 'a shop order email was refused', [`Order: ${orderId}`, 'The buyer has not been sent their order link.'])) {
    throw new Error('the owner could not be alerted about this shop order');
  }
  await env.TRIALS.put(done, '1', { expirationTtl: 40 * 86400 });
  return order;
}

/** For "Your keys and orders": { names, path } of a paid made-to-order job, or null. */
export async function shopOrderLink(env, session) {
  const id = session?.metadata?.kind === 'shop_order' ? session.metadata.orderId : null;
  const order = id && !await isRefunded(env, session.id, session) ? await readOrder(env, id) : null;
  if (!order) return null;
  return { names: [order.productName], path: `/shop?order=${encodeURIComponent(id)}&token=${encodeURIComponent(await orderAccessToken(env, id, order.nonce))}` };
}

// ── Public Handlers ──────────────────────────────────────────────────────────

async function handleCatalog(env) {
  const readiness = await readReadiness(env);
  return json({
    ok: true,
    categories: SHOP_CATEGORIES,
    products: SHOP_PRODUCTS.map((p) => ({
      ...p,
      // Never expose internal Habitat agentId to public catalogue consumers
      agentId: undefined,
      liveEnabled: isProductLive(p, readiness),
      lastTestPassed: readiness[p.id]?.lastTestPassed ?? null,
    })),
  });
}

async function handleRecommend(request, env) {
  const body = await request.json().catch(() => ({}));
  const query = clean(body?.query, 300);
  if (!query) return json({ ok: false, error: 'Tell me what you want to create.' }, 400);

  const readiness = await readReadiness(env);
  const deterministic = matchShopProduct(query);

  // Use Cloudflare Workers AI when bound, strictly constrained to the 13 existing catalogue IDs.
  if (env.AI) {
    try {
      const catalogueLines = SHOP_PRODUCTS.map(
        (p) => `- ${p.id} (${p.category}): ${p.name} (£${p.priceGbp}) — ${p.summary}`,
      ).join('\n');
      const res = await env.AI.run(AI_MODEL, {
        messages: [
          {
            role: 'system',
            content:
              'You are the AssetBench Shop Product Finder. Match the visitor request to ONE existing product from the list below. '
              + 'NEVER invent products, NEVER promise unavailable services, and NEVER return an ID outside this list. '
              + 'If nothing fits, set productId to null. Reply ONLY with JSON: {"productId": string|null, "reason": "one short helpful sentence under 140 chars"}.\n\n'
              + catalogueLines,
          },
          { role: 'user', content: query },
        ],
        max_tokens: 140,
        temperature: 0.1,
      });
      const raw = typeof res?.response === 'string' ? res.response : '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed.productId === null) {
          return json({
            ok: true,
            source: 'ai',
            matched: false,
            productId: null,
            reason: clean(parsed.reason, 180) || deterministic.reason,
          });
        }
        const product = getShopProduct(parsed.productId);
        if (product) {
          return json({
            ok: true,
            source: 'ai',
            matched: true,
            productId: product.id,
            category: product.category,
            productName: product.name,
            priceGbp: product.priceGbp,
            liveEnabled: isProductLive(product, readiness),
            reason: clean(parsed.reason, 180) || `${product.name} (£${product.priceGbp}) — ${product.summary}`,
          });
        }
      }
    } catch {
      /* fall back cleanly to deterministic catalogue matcher */
    }
  }

  return json({
    ok: true,
    source: 'matcher',
    matched: deterministic.matched,
    productId: deterministic.product?.id ?? null,
    category: deterministic.product?.category ?? null,
    productName: deterministic.product?.name ?? null,
    priceGbp: deterministic.product?.priceGbp ?? null,
    liveEnabled: deterministic.product ? isProductLive(deterministic.product, readiness) : false,
    reason: deterministic.reason,
  });
}

async function handleCreateOrder(request, env) {
  if (!env.TRIALS) return json({ ok: false, error: 'Order storage is not configured.' }, 503);

  let productId = '';
  let customerEmail = '';
  let customerName = '';
  let agreed = false;
  let brief = '';
  let options = {};
  const uploadedFiles = [];

  const ct = request.headers.get('Content-Type') || '';
  if (ct.includes('multipart/form-data')) {
    let form;
    try { form = await request.formData(); } catch { return json({ ok: false, error: 'Invalid form upload.' }, 400); }
    productId = clean(form.get('productId'), 60);
    customerEmail = clean(form.get('email'), 160).toLowerCase();
    customerName = clean(form.get('name'), 80);
    agreed = form.get('consent') === 'yes';
    brief = clean(form.get('brief'), 2000);
    try { options = JSON.parse(String(form.get('options') || '{}')) || {}; } catch { options = {}; }
    for (const [key, val] of form.entries()) {
      if ((key === 'file' || key === 'files') && val && typeof val !== 'string' && val.size > 0) {
        if (val.size > MAX_INPUT_BYTES) return json({ ok: false, error: `Uploaded file exceeds ${MAX_INPUT_BYTES / 1024 / 1024} MB limit.` }, 413);
        uploadedFiles.push(val);
      }
    }
  } else {
    const body = await request.json().catch(() => ({}));
    productId = clean(body?.productId, 60);
    customerEmail = clean(body?.email, 160).toLowerCase();
    customerName = clean(body?.name, 80);
    agreed = body?.consent === true;
    brief = clean(body?.brief, 2000);
    options = body?.options && typeof body.options === 'object' ? body.options : {};
  }

  const product = getShopProduct(productId);
  if (!product) return json({ ok: false, error: 'Unknown product.' }, 400);

  const readiness = await readReadiness(env);
  if (!isProductLive(product, readiness)) {
    return json({ ok: false, error: `${product.name} is currently undergoing workshop pipeline verification and is not open for live orders yet.` }, 409);
  }

  if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return json({ ok: false, error: 'Please enter a valid email address for order delivery.' }, 400);
  }
  if (!brief || brief.length < 4) {
    return json({ ok: false, error: 'Please provide brief instructions so the specialist agent knows what to create.' }, 400);
  }
  if (product.requiresFile && uploadedFiles.length === 0) {
    return json({ ok: false, error: `${product.name} requires an uploaded file (${product.fileUpload?.label || 'input file'}).` }, 400);
  }

  if (!agreed) return json({ ok: false, error: NEEDS_TICK }, 400);

  const orderId = makeOrderId();
  const nonce = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const token = await orderAccessToken(env, orderId, nonce);

  const storedInputs = [];
  for (let i = 0; i < uploadedFiles.length; i++) {
    const file = uploadedFiles[i];
    const fileId = `in_${i + 1}_${safeFile(file.name)}`;
    const buf = await file.arrayBuffer();
    const mime = file.type || 'application/octet-stream';
    await putBinary(env, `${R2_INPUT_PREFIX}${orderId}/${fileId}`, `${KV_FILE_PREFIX}in:${orderId}:${fileId}`, buf, mime);
    storedInputs.push({ fileId, name: safeFile(file.name), size: buf.byteLength, contentType: mime });
  }

  const safeOptions = {};
  for (const [k, v] of Object.entries(options || {}).slice(0, 16)) {
    if (/^[a-zA-Z0-9_-]{1,40}$/.test(k)) safeOptions[k] = clean(v, 300);
  }

  const order = {
    orderId,
    nonce,
    productId: product.id,
    agentId: product.agentId,
    productName: product.name,
    category: product.category,
    priceGbp: product.priceGbp,
    customerEmail,
    customerName,
    brief,
    options: safeOptions,
    inputFiles: storedInputs,
    status: 'awaiting_payment',
    stage: 'Awaiting Stripe checkout payment',
    progress: 0,
    retries: 0,
    deliverables: [],
    deliveryFile: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    paidAt: null,
    deliveredAt: null,
    stripeSessionId: null,
    error: null,
  };

  // Create real Stripe Checkout session when STRIPE_SECRET_KEY is configured.
  const origin = shopOrigin(request, env);
  let checkoutUrl = null;
  if (env.STRIPE_SECRET_KEY) {
    try {
      const session = await stripe(env, 'POST', '/checkout/sessions', {
        mode: 'payment',
        customer_email: customerEmail,
        line_items: {
          0: {
            price_data: {
              currency: 'gbp',
              unit_amount: Math.round(product.priceGbp * 100),
              product_data: {
                name: `AssetBench Shop — ${product.name}`,
                description: `${product.summary} (Order ${orderId})`,
              },
            },
            quantity: 1,
          },
        },
        success_url: `${origin}/shop?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/shop?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(token)}&cancelled=1`,
        metadata: {
          kind: 'shop_order',
          orderId,
          productId: product.id,
          agentId: product.agentId,
          ...consentMeta('order'),
        },
        payment_intent_data: {
          metadata: {
            kind: 'shop_order',
            orderId,
            productId: product.id,
            agentId: product.agentId,
          },
        },
      });
      order.stripeSessionId = session.id;
      checkoutUrl = session.url;
    } catch (err) {
      return json({ ok: false, error: `Checkout could not start: ${err.message}` }, 502);
    }
  } else {
    return json({ ok: false, error: 'Live Stripe payment is not configured on this environment.' }, 503);
  }

  await writeOrder(env, order);
  return json({
    ok: true,
    orderId,
    token,
    checkoutUrl,
    order: publicOrderView(order, token),
  });
}

async function handleOrderStatus(request, env, url) {
  const orderId = clean(url.searchParams.get('orderId'), 64);
  const token = clean(url.searchParams.get('token'), 80);
  const sessionId = clean(url.searchParams.get('session_id'), 200);
  let order = await readOrder(env, orderId);
  if (!order || !(await verifyOrderToken(env, order, token))) {
    return json({ ok: false, error: 'Order not found or invalid access token.' }, 404);
  }

  // If returning from Stripe checkout before the webhook arrives, verify directly with Stripe.
  if (order.status === 'awaiting_payment' && sessionId && env.STRIPE_SECRET_KEY && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) {
    try {
      const session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
      if (session?.metadata?.orderId === orderId && (session.payment_status === 'paid' || session.payment_status === 'no_payment_required')) {
        order = await markShopOrderPaid(env, orderId, session);
      }
    } catch { /* wait for webhook or next poll */ }
  }

  return json({ ok: true, order: publicOrderView(order, token) });
}

async function handleCustomerDownload(request, env, url, orderId) {
  const token = clean(url.searchParams.get('token'), 80);
  const order = await readOrder(env, orderId);
  if (!order || !(await verifyOrderToken(env, order, token))) {
    return json({ ok: false, error: 'Order not found or invalid access token.' }, 404);
  }
  if (order.stripeSessionId && await isRefunded(env, order.stripeSessionId)) return json(REFUNDED, 410);
  if (order.status !== 'delivered' || !order.deliveryFile) {
    return json({ ok: false, error: 'Your deliverables are not ready yet.' }, 409);
  }
  const file = await getBinary(
    env,
    `${R2_DELIVERY_PREFIX}${order.orderId}/${order.deliveryFile.fileId}`,
    `${KV_FILE_PREFIX}out:${order.orderId}:${order.deliveryFile.fileId}`,
  );
  if (!file) return json({ ok: false, error: 'Deliverable package could not be located.' }, 404);

  return new Response(file.body, {
    status: 200,
    headers: {
      'Content-Type': file.contentType || 'application/zip',
      'Content-Disposition': `attachment; filename="${safeFile(order.deliveryFile.name)}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}

// ── Private Habitat-Only Endpoints (API_ADMIN_KEY Bearer Auth) ───────────────

async function handleHabitatPending(request, env) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const ids = await readIndex(env);
  const orders = [];
  for (const id of ids.slice(0, 120)) {
    const o = await readOrder(env, id);
    if (!o) continue;
    // Never send unpaid orders to production
    if (o.status === 'awaiting_payment') continue;
    orders.push({
      orderId: o.orderId,
      productId: o.productId,
      agentId: o.agentId,
      productName: o.productName,
      category: o.category,
      priceGbp: o.priceGbp,
      customerEmail: o.customerEmail,
      customerName: o.customerName,
      brief: o.brief,
      options: o.options,
      inputFiles: o.inputFiles,
      status: o.status,
      stage: o.stage,
      progress: o.progress,
      retries: o.retries,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      deliveredAt: o.deliveredAt,
      error: o.error,
    });
  }
  return json({ ok: true, orders });
}

async function handleHabitatGetOrder(request, env, orderId) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const order = await readOrder(env, orderId);
  if (!order) return json({ ok: false, error: 'Order not found' }, 404);
  return json({ ok: true, order: { ...order, nonce: undefined } });
}

async function handleHabitatInputFile(request, env, orderId, fileId) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const order = await readOrder(env, orderId);
  if (!order) return json({ ok: false, error: 'Order not found' }, 404);
  const meta = (order.inputFiles || []).find((f) => f.fileId === fileId);
  if (!meta) return json({ ok: false, error: 'Input file not found' }, 404);
  const bin = await getBinary(env, `${R2_INPUT_PREFIX}${orderId}/${fileId}`, `${KV_FILE_PREFIX}in:${orderId}:${fileId}`);
  if (!bin) return json({ ok: false, error: 'Input file missing from storage' }, 404);
  return new Response(bin.body, {
    status: 200,
    headers: { 'Content-Type': meta.contentType || bin.contentType, 'Cache-Control': 'no-store' },
  });
}

async function handleHabitatStatus(request, env) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => ({}));
  const orderId = clean(body?.orderId, 64);
  const agentId = clean(body?.agentId, 64);
  const order = await readOrder(env, orderId);
  if (!order) return json({ ok: false, error: 'Order not found' }, 404);
  // Enforce strict 1-to-1 product-agent ownership: reject wrong agent updates
  if (agentId && order.agentId !== agentId) {
    return json({ ok: false, error: `Agent mismatch: order ${orderId} belongs to ${order.agentId}, not ${agentId}.` }, 403);
  }
  const allowed = new Set(['queued_for_habitat', 'in_production', 'quality_check', 'failed', 'delivered']);
  if (body.status && allowed.has(body.status)) order.status = body.status;
  if (body.stage != null) order.stage = clean(body.stage, 200);
  if (Number.isFinite(Number(body.progress))) order.progress = Math.max(0, Math.min(100, Math.round(Number(body.progress))));
  if (Number.isFinite(Number(body.retries))) order.retries = Math.max(0, Math.floor(Number(body.retries)));
  if (body.error !== undefined) order.error = body.error ? clean(body.error, 400) : null;
  await writeOrder(env, order);
  return json({ ok: true, orderId: order.orderId, status: order.status });
}

async function handleHabitatDeliver(request, env) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: 'Send multipart/form-data' }, 400); }
  const orderId = clean(form.get('orderId'), 64);
  const agentId = clean(form.get('agentId'), 64);
  const order = await readOrder(env, orderId);
  if (!order) return json({ ok: false, error: 'Order not found' }, 404);
  if (agentId && order.agentId !== agentId) {
    return json({ ok: false, error: `Agent mismatch: order ${orderId} belongs to ${order.agentId}, not ${agentId}.` }, 403);
  }
  const archive = form.get('archive');
  if (!archive || typeof archive === 'string' || !archive.size) {
    return json({ ok: false, error: 'Deliverable archive file is required.' }, 400);
  }
  if (archive.size > MAX_DELIVERY_BYTES) {
    return json({ ok: false, error: 'Deliverable archive exceeds 100 MB limit.' }, 413);
  }
  let manifest = {};
  try { manifest = JSON.parse(String(form.get('manifest') || '{}')) || {}; } catch { manifest = {}; }

  const fileId = `delivery_${safeFile(archive.name || `${order.productId}-${order.orderId}.zip`)}`;
  const buf = await archive.arrayBuffer();
  const mime = archive.type || 'application/zip';
  await putBinary(env, `${R2_DELIVERY_PREFIX}${orderId}/${fileId}`, `${KV_FILE_PREFIX}out:${orderId}:${fileId}`, buf, mime);

  order.status = 'delivered';
  order.stage = 'Quality check passed — deliverables ready for download';
  order.progress = 100;
  order.error = null;
  order.deliveredAt = new Date().toISOString();
  order.deliveryFile = { fileId, name: safeFile(archive.name || `${order.productId}-${order.orderId}.zip`), size: buf.byteLength, contentType: mime };
  order.deliverables = Array.isArray(manifest.files) ? manifest.files.slice(0, 60).map((f) => clean(f, 120)) : [];
  await writeOrder(env, order);

  return json({ ok: true, orderId: order.orderId, status: order.status, size: buf.byteLength });
}

async function handleHabitatReadiness(request, env) {
  if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => ({}));
  const current = await readReadiness(env);
  const next = { ...current };
  for (const [productId, info] of Object.entries(body?.products || {})) {
    if (!getShopProduct(productId)) continue;
    next[productId] = {
      liveEnabled: Boolean(info?.liveEnabled && info?.lastTestPassed),
      lastTestPassed: Boolean(info?.lastTestPassed),
      lastTestAt: info?.lastTestAt || new Date().toISOString(),
    };
  }
  if (env.TRIALS) await env.TRIALS.put(READINESS_KEY, JSON.stringify(next));
  return json({ ok: true, readiness: next });
}

// ── Router ───────────────────────────────────────────────────────────────────

export async function handleShopOrdersApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === '/api/shop-orders/catalog' && method === 'GET') return handleCatalog(env);
  if (pathname === '/api/shop-orders/recommend' && method === 'POST') return handleRecommend(request, env);
  if (pathname === '/api/shop-orders/create' && method === 'POST') return handleCreateOrder(request, env);
  if (pathname === '/api/shop-orders/status' && method === 'GET') return handleOrderStatus(request, env, url);

  const dl = pathname.match(/^\/api\/shop-orders\/download\/([A-Za-z0-9-]+)$/);
  if (dl && method === 'GET') return handleCustomerDownload(request, env, url, dl[1]);

  // Private Habitat endpoints
  if (pathname === '/api/shop-orders/habitat/pending' && method === 'GET') return handleHabitatPending(request, env);
  if (pathname === '/api/shop-orders/habitat/status' && method === 'POST') return handleHabitatStatus(request, env);
  if (pathname === '/api/shop-orders/habitat/deliver' && method === 'POST') return handleHabitatDeliver(request, env);
  if (pathname === '/api/shop-orders/habitat/readiness' && method === 'POST') return handleHabitatReadiness(request, env);

  const hOrder = pathname.match(/^\/api\/shop-orders\/habitat\/order\/([A-Za-z0-9-]+)$/);
  if (hOrder && method === 'GET') return handleHabitatGetOrder(request, env, hOrder[1]);

  const hInput = pathname.match(/^\/api\/shop-orders\/habitat\/input\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  if (hInput && method === 'GET') return handleHabitatInputFile(request, env, hInput[1], hInput[2]);

  return json({ ok: false, error: 'Not found' }, 404);
}
