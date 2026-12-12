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
      items: [
        { id: 'runestone-guardian', qty: 1, priceNum: 0 },
        { id: 'character-creator', qty: 1, priceNum: 0 },
        { id: 'mixamo-animation-pack', qty: 1 },
      ],
    }),
  });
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
