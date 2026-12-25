import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBasketApi } from '../worker/basketCheckout.js';

function makeKv() {
  const map = new Map();
  return {
    async get(k, type) {
      const v = map.get(k);
      if (v === undefined) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(k, v) {
      map.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    },
    _map: map,
  };
}

test('basket checkout returns freeOnly for free-only baskets (Mixamo animations + colouring page)', async () => {
  const env = { TRIALS: makeKv() };
  const req = new Request('https://www.assetbench.co.uk/api/basket/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [
        { id: 'mixamo-animation-pack', qty: 1 },
        { id: 'gamer-santa-hover-sleigh', qty: 1 },
      ],
    }),
  });
  const res = await handleBasketApi(req, env, new URL(req.url));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.freeOnly, true);
  assert.equal(data.freeItems.length, 2);
  assert.equal(data.totalPence, 0);
});

test('basket checkout creates multi-item Stripe session with server-verified prices and delivers signed downloads on result', async () => {
  const kv = makeKv();
  const stripeCalls = [];
  let createdBasketRef = '';
  const fakeFetch = async (url, init) => {
    const u = String(url);
    stripeCalls.push({ url: u, method: init?.method, body: init?.body });
    if (u.endsWith('/checkout/sessions') && init?.method === 'POST') {
      const params = new URLSearchParams(init.body);
      createdBasketRef = params.get('metadata[basket_ref]') || '';
      return new Response(JSON.stringify({
        id: 'cs_test_basket1234567890',
        url: 'https://checkout.stripe.com/c/pay/cs_test_basket1234567890',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('/checkout/sessions/cs_test_basket1234567890') && init?.method === 'GET') {
      return new Response(JSON.stringify({
        id: 'cs_test_basket1234567890',
        payment_status: 'paid',
        livemode: false,
        amount_total: 2300,
        currency: 'gbp',
        customer_details: { email: 'buyer@example.com' },
        metadata: { source: 'shop_basket', basket_ref: createdBasketRef },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };

  const env = {
    TRIALS: kv,
    PACKS: { async head(key) { return key === 'packs/runestone-guardian.zip' ? { size: 1234 } : null; } },
    STRIPE_SECRET_KEY: 'sk_test_fake',
    fetch: fakeFetch,
  };

  // Client tries to spoof priceNum=0 — server MUST ignore and charge £3 (300p) + £20 (2000p) = £23 (2300p)
  const req = new Request('https://www.assetbench.co.uk/api/basket/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'buyer@example.com',
      digitalConsent: true,
      items: [
        { id: 'runestone-guardian', qty: 1, priceNum: 0 },
        { id: 'character-creator', qty: 1, priceNum: 0 },
        { id: 'mixamo-animation-pack', qty: 1 },
      ],
    }),
  });
  // without the immediate-delivery tick nothing is sold, and Stripe isn't asked
  const noTick = new Request(req.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'buyer@example.com', items: [{ id: 'runestone-guardian', qty: 1 }] }) });
  assert.equal((await handleBasketApi(noTick, env, new URL(req.url))).status, 400);
  assert.equal(stripeCalls.length, 0);
  const res = await handleBasketApi(req, env, new URL(req.url));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.url, 'https://checkout.stripe.com/c/pay/cs_test_basket1234567890');
  assert.equal(data.totalPence, 2300);
  assert.equal(data.paidCount, 2);
  assert.equal(data.freeCount, 1);

  // Verify post-checkout /api/basket/result returns signed pack download + studio nextHref + free animation ZIP
  const res2 = await handleBasketApi(
    new Request('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_basket1234567890'),
    env,
    new URL('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_basket1234567890'),
  );
  assert.equal(res2.status, 200);
  const receipt = await res2.json();
  assert.equal(receipt.ok, true);
  assert.equal(receipt.paid, true);
  assert.equal(receipt.items.length, 3);
  const guardian = receipt.items.find((x) => x.id === 'runestone-guardian');
  assert.ok(guardian.downloadUrl.startsWith('/api/vault/pack-download?id=runestone-guardian'), 'Paid pack gets HMAC-signed download URL');
  const mixamo = receipt.items.find((x) => x.id === 'mixamo-animation-pack');
  assert.equal(mixamo.downloadUrl, '/animations/mixamo-animations-pack.zip');
});

test('Modular Hero Kit resolves server-side to £5 (500p) and delivers a signed R2 ZIP link after checkout', async () => {
  const kv = makeKv();
  let createdBasketRef = '';
  const fakeFetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('/checkout/sessions') && init?.method === 'POST') {
      const params = new URLSearchParams(init.body);
      createdBasketRef = params.get('metadata[basket_ref]') || '';
      assert.equal(params.get('line_items[0][price_data][unit_amount]'), '500');
      assert.equal(params.get('line_items[0][price_data][currency]'), 'gbp');
      return new Response(JSON.stringify({
        id: 'cs_test_modularherokit123',
        url: 'https://checkout.stripe.com/c/pay/cs_test_modularherokit123',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u.includes('/checkout/sessions/cs_test_modularherokit123') && init?.method === 'GET') {
      return new Response(JSON.stringify({
        id: 'cs_test_modularherokit123',
        payment_status: 'paid',
        livemode: false,
        amount_total: 500,
        currency: 'gbp',
        customer_details: { email: 'hero@example.com' },
        metadata: { source: 'shop_basket', basket_ref: createdBasketRef },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };

  const env = {
    TRIALS: kv,
    PACKS: { async head(key) { return key === 'packs/modular-hero-kit.zip' ? { size: 202850438 } : null; } },
    STRIPE_SECRET_KEY: 'sk_test_fake',
    fetch: fakeFetch,
  };

  const req = new Request('https://www.assetbench.co.uk/api/basket/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'hero@example.com',
      digitalConsent: true,
      items: [{ id: 'modular-hero-kit', qty: 1, priceNum: 0 }],
    }),
  });
  const res = await handleBasketApi(req, env, new URL(req.url));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.totalPence, 500);

  const res2 = await handleBasketApi(
    new Request('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_modularherokit123'),
    env,
    new URL('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_modularherokit123'),
  );
  assert.equal(res2.status, 200);
  const receipt = await res2.json();
  assert.equal(receipt.ok, true);
  assert.equal(receipt.totalPence, 500);
  const kit = receipt.items.find((x) => x.id === 'modular-hero-kit');
  assert.ok(kit.downloadUrl.startsWith('/api/vault/pack-download?id=modular-hero-kit'), 'Modular Hero Kit gets signed R2 link');
  assert.equal(kit.filename, 'modular-hero-kit.zip');
});

test('elder-frog-pack (£5 character kit) uses server-side 500p price and signed R2 download', async () => {
  const kv = makeKv();
  let createdBasketRef = '';
  const fakeFetch = async (url, init = {}) => {
    if (String(url).endsWith('/checkout/sessions') && init.method === 'POST') {
      const params = new URLSearchParams(init.body);
      createdBasketRef = params.get('metadata[basket_ref]') || '';
      assert.equal(params.get('line_items[0][price_data][unit_amount]'), '500');
      assert.match(params.get('line_items[0][price_data][product_data][name]'), /Elder Frog Pack/i);
      return new Response(JSON.stringify({ id: 'cs_test_elderfrog123', url: 'https://checkout.stripe.com/c/pay/cs_test_elderfrog123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (String(url).includes('/checkout/sessions/cs_test_elderfrog123')) {
      return new Response(JSON.stringify({
        id: 'cs_test_elderfrog123',
        payment_status: 'paid',
        livemode: false,
        amount_total: 500,
        currency: 'gbp',
        customer_details: { email: 'frog@example.com' },
        metadata: { source: 'shop_basket', basket_ref: createdBasketRef },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };

  const env = {
    TRIALS: kv,
    PACKS: { async head(key) { return key === 'packs/elder-frog-pack.zip' ? { size: 224710000 } : null; } },
    STRIPE_SECRET_KEY: 'sk_test_fake',
    fetch: fakeFetch,
  };

  const req = new Request('https://www.assetbench.co.uk/api/basket/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'frog@example.com',
      digitalConsent: true,
      items: [{ id: 'elder-frog-pack', qty: 1, priceNum: 0 }],
    }),
  });
  const res = await handleBasketApi(req, env, new URL(req.url));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.totalPence, 500);

  const res2 = await handleBasketApi(
    new Request('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_elderfrog123'),
    env,
    new URL('https://www.assetbench.co.uk/api/basket/result?session_id=cs_test_elderfrog123'),
  );
  assert.equal(res2.status, 200);
  const receipt = await res2.json();
  assert.equal(receipt.ok, true);
  assert.equal(receipt.totalPence, 500);
  const kit = receipt.items.find((x) => x.id === 'elder-frog-pack');
  assert.ok(kit.downloadUrl.startsWith('/api/vault/pack-download?id=elder-frog-pack'), 'Elder Frog Pack gets signed R2 link');
  assert.equal(kit.filename, 'elder-frog-pack.zip');
});
