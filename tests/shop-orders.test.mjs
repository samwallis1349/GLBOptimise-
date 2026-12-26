import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { hmac } from '../worker/stripe.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS, PRODUCT_TO_AGENT, matchShopProduct } from '../src/shared/config/shopProducts.js';

function makeEnv() {
  const kv = new Map();
  const r2 = new Map();
  const env = {
    API_ADMIN_KEY: 'test-habitat-admin-secret-999',
    STRIPE_SECRET_KEY: 'sk_test_mock_key',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_mock_secret',
    SHOP_ORDER_SECRET: 'shop-order-hmac-secret',
    TRIALS: {
      get: async (k, opts) => {
        const entry = kv.get(k);
        if (!entry) return null;
        if (opts === 'json') return JSON.parse(entry.value);
        if (opts === 'arrayBuffer') return entry.value;
        return entry.value;
      },
      getWithMetadata: async (k) => {
        const entry = kv.get(k);
        return entry ? { value: entry.value, metadata: entry.metadata || null } : { value: null, metadata: null };
      },
      put: async (k, value, opts) => { kv.set(k, { value, metadata: opts?.metadata || null }); },
      delete: async (k) => { kv.delete(k); },
    },
    PACKS: {
      put: async (k, body, opts) => {
        const buf = body instanceof ArrayBuffer ? new Uint8Array(body) : new Uint8Array(body);
        r2.set(k, { body: buf, size: buf.byteLength, httpMetadata: opts?.httpMetadata || {} });
      },
      get: async (k) => r2.get(k) || null,
    },
    fetch: async (url) => {
      if (String(url).includes('/checkout/sessions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'cs_test_1234567890abcdef', url: 'https://checkout.stripe.com/c/pay/cs_test_1234567890abcdef' }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
    ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) },
  };
  return env;
}

test('shop catalogue defines exactly 5 categories, 13 products with 1-to-1 agents, and zero fake bundles', () => {
  assert.deepEqual(SHOP_CATEGORIES.map((c) => c.id), ['3d', 'graphics', 'logos', 'printables', 'bundles']);
  assert.equal(SHOP_PRODUCTS.length, 13);
  assert.equal(SHOP_PRODUCTS.filter((p) => p.category === '3d').length, 4);
  assert.equal(SHOP_PRODUCTS.filter((p) => p.category === 'graphics').length, 5);
  assert.equal(SHOP_PRODUCTS.filter((p) => p.category === 'logos').length, 1);
  assert.equal(SHOP_PRODUCTS.filter((p) => p.category === 'printables').length, 3);
  assert.equal(SHOP_PRODUCTS.filter((p) => p.category === 'bundles').length, 0, 'Bundles must not invent unfinished products');
  assert.equal(new Set(Object.values(PRODUCT_TO_AGENT)).size, 13, 'Every product maps to its own unique agent');
});

test('AI product finder matches existing catalogue products and never invents products', async () => {
  const env = makeEnv();
  const res = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'I need a rigged 3D character with 25 animations from my sketch' }),
  }), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.matched, true);
  assert.equal(body.productId, 'character-creator');

  const noMatch = matchShopProduct('book me a flight to mars tomorrow');
  assert.equal(noMatch.matched, false);
  assert.equal(noMatch.product, null);
});

test('secure shop-to-habitat order handover enforces auth, strict agent routing, readiness gate and customer download', async () => {
  const env = makeEnv();

  // 1. Private Habitat endpoints reject public/unauthenticated visitors
  const unauth = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/pending'), env);
  assert.equal(unauth.status, 401);

  // 2. Public catalogue hides internal agentId
  const catRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/catalog'), env);
  const catBody = await catRes.json();
  assert.equal(catBody.products.length, 13);
  assert.equal(catBody.products[0].agentId, undefined, 'agentId must not be exposed publicly');

  // 3. Create order with uploaded file
  const form = new FormData();
  form.set('productId', 'lod-optimisation-pack');
  form.set('email', 'dev@indiegame.co.uk');
  form.set('brief', 'Optimise hero sword for Quest VR with LOD0-LOD3');
  form.set('options', JSON.stringify({ target: 'Meta Quest VR' }));
  form.set('consent', 'yes');
  form.append('file', new Blob([new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0])], { type: 'model/gltf-binary' }), 'sword.glb');

  const createRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/create', { method: 'POST', body: form }), env);
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.match(created.orderId, /^AB-/);
  assert.ok(created.token);
  assert.ok(created.checkoutUrl.includes('checkout.stripe.com'));
  assert.equal(created.order.status, 'awaiting_payment');

  // Unpaid orders are NOT visible to Habitat pending queue yet
  const pendingBefore = await (await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/pending', {
    headers: { Authorization: `Bearer ${env.API_ADMIN_KEY}` },
  }), env)).json();
  assert.equal(pendingBefore.orders.length, 0);

  // 4. Signed Stripe webhook marks order paid & queues it for Habitat
  const webhookPayload = JSON.stringify({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_1234567890abcdef',
        payment_status: 'paid',
        payment_intent: 'pi_test_123',
        metadata: { kind: 'shop_order', orderId: created.orderId, productId: 'lod-optimisation-pack', agentId: 'agent-lod-optimisation' },
      },
    },
  });
  const ts = Math.floor(Date.now() / 1000);
  const sig = await hmac(env.STRIPE_WEBHOOK_SECRET, `${ts}.${webhookPayload}`);
  const whRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/stripe/webhook', {
    method: 'POST',
    headers: { 'Stripe-Signature': `t=${ts},v1=${sig}` },
    body: webhookPayload,
  }), env);
  assert.equal(whRes.status, 200);

  // 5. Habitat fetches paid order & uploaded input file
  const pendingAfter = await (await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/pending', {
    headers: { Authorization: `Bearer ${env.API_ADMIN_KEY}` },
  }), env)).json();
  assert.equal(pendingAfter.orders.length, 1);
  assert.equal(pendingAfter.orders[0].agentId, 'agent-lod-optimisation');
  const fileId = pendingAfter.orders[0].inputFiles[0].fileId;
  const inputRes = await worker.fetch(new Request(`https://www.assetbench.co.uk/api/shop-orders/habitat/input/${created.orderId}/${fileId}`, {
    headers: { Authorization: `Bearer ${env.API_ADMIN_KEY}` },
  }), env);
  assert.equal(inputRes.status, 200);
  assert.equal((await inputRes.arrayBuffer()).byteLength, 8);

  // 6. Wrong Genius Agent is strictly blocked from updating or delivering this order
  const wrongAgent = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.API_ADMIN_KEY}` },
    body: JSON.stringify({ orderId: created.orderId, agentId: 'agent-logo-creation', status: 'in_production' }),
  }), env);
  assert.equal(wrongAgent.status, 403);

  // 7. Correct Genius Agent uploads deliverable ZIP
  const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
  const delivForm = new FormData();
  delivForm.set('orderId', created.orderId);
  delivForm.set('agentId', 'agent-lod-optimisation');
  delivForm.set('manifest', JSON.stringify({ files: ['LOD0.glb', 'LOD1.glb', 'LOD2.glb', 'LOD3.glb', 'optimisation-scorecard.json'] }));
  delivForm.set('archive', new Blob([zipBytes], { type: 'application/zip' }), 'lod-pack.zip');

  const delivRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/deliver', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.API_ADMIN_KEY}` },
    body: delivForm,
  }), env);
  assert.equal(delivRes.status, 200);

  // 8. Customer checks status with valid token (wrong token fails) & downloads finished ZIP
  const badStatus = await worker.fetch(new Request(`https://www.assetbench.co.uk/api/shop-orders/status?orderId=${created.orderId}&token=wrong`), env);
  assert.equal(badStatus.status, 404);

  const goodStatus = await (await worker.fetch(new Request(`https://www.assetbench.co.uk/api/shop-orders/status?orderId=${created.orderId}&token=${created.token}`), env)).json();
  assert.equal(goodStatus.order.status, 'delivered');
  assert.ok(goodStatus.order.downloadUrl);

  const dlRes = await worker.fetch(new Request(`https://www.assetbench.co.uk${goodStatus.order.downloadUrl}`), env);
  assert.equal(dlRes.status, 200);
  assert.deepEqual(new Uint8Array(await dlRes.arrayBuffer()), zipBytes);

  // 9. Phase 6 Readiness Gate: pausing a product blocks new orders
  const pauseRes = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/habitat/readiness', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.API_ADMIN_KEY}` },
    body: JSON.stringify({ products: { 'colouring-page-factory': { liveEnabled: false, lastTestPassed: false } } }),
  }), env);
  assert.equal(pauseRes.status, 200);

  const blocked = await worker.fetch(new Request('https://www.assetbench.co.uk/api/shop-orders/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId: 'colouring-page-factory', email: 'a@b.com', brief: 'Dragon castle', consent: true }),
  }), env);
  assert.equal(blocked.status, 409);
});
