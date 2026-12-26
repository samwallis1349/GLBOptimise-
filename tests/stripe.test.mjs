import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as S from '../worker/stripe.js';

function kv() { const m = new Map(); return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } }; }
function fakeStripe(sessions) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('api.resend.com')) return new Response('{}', { status: 200 });
    const path = url.replace('https://api.stripe.com/v1', '');
    if (path.startsWith('/products/')) return Response.json({ id: path.split('/')[2], default_price: 'price_' + path.split('/')[2] });
    if (path === '/customers' && init.method === 'POST') return Response.json({ id: 'cus_1', params: Object.fromEntries(new URLSearchParams(init.body)) });
    if (path === '/checkout/sessions' && init.method === 'POST') { const p = new URLSearchParams(init.body); return Response.json({ id: 'cs_test_abcdefghijkl', url: 'https://checkout.stripe.com/c/pay/cs_test_abcdefghijkl', params: Object.fromEntries(p) }); }
    if (path.startsWith('/checkout/sessions/')) { const s = sessions[decodeURIComponent(path.split('/')[3])]; return s ? Response.json(s) : Response.json({ error: { message: 'No such session' } }, { status: 404 }); }
    return Response.json({ error: { message: 'unexpected ' + path } }, { status: 400 });
  };
  return { f, calls };
}
const envOf = (extra = {}) => ({ TRIALS: kv(), STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_PRODUCTS: { allaccess: 'prod_A', team: 'prod_T', tool: 'prod_S' }, RESEND_API_KEY: 're_x', ...extra });
const sign = (body, secret = 'whsec_test', t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
const hook = (env, event) => { const body = JSON.stringify(event); return S.handleStripeWebhook(new Request('https://x/api/stripe/webhook', { method: 'POST', body, headers: { 'Stripe-Signature': sign(body) } }), env); };
const lic = (env, action, fields) => S.handleLicenses(new Request(`https://x/api/licenses/${action}`, { method: 'POST', body: new URLSearchParams(fields).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), env, action).then((r) => r.json().then((j) => ({ status: r.status, ...j })));

test('checkout redirects to Stripe with the product default price and plan metadata', async () => {
  const { f, calls } = fakeStripe({}); S.resetPriceCache();
  const env = envOf({ fetch: f });
  const r = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=tool&tool=reduce-polys&from=/reduce-polys'), env, new Set(['reduce-polys']));
  assert.equal(r.status, 303); assert.match(r.headers.get('Location'), /checkout\.stripe\.com/);
  const p = new URLSearchParams(calls.find((c) => c.url.endsWith('/checkout/sessions')).init.body);
  assert.equal(p.get('mode'), 'payment'); assert.equal(p.get('line_items[0][price]'), 'price_prod_S'); assert.equal(p.get('metadata[plan]'), 'tool'); assert.equal(p.get('metadata[tool]'), 'reduce-polys');
  assert.equal(p.get('cancel_url'), 'https://www.assetbench.co.uk/reduce-polys');
  // the key is on the receipt: customer invoice field + the one-off invoice, and matches the key the licence gets
  const c = new URLSearchParams(calls.find((x) => x.url.endsWith('/customers')).init.body);
  const ref = p.get('metadata[licence_ref]');
  const key = await S.keyForRef(env, ref);
  assert.equal(c.get('invoice_settings[custom_fields][0][value]'), key);
  assert.equal(p.get('invoice_creation[invoice_data][custom_fields][0][value]'), key);
  assert.equal(p.get('customer'), 'cus_1');
  assert.equal(await S.keyForSession(env, { id: 'cs_x', metadata: { licence_ref: ref } }), key); assert.match(p.get('success_url'), /\/thanks\?session_id=\{CHECKOUT_SESSION_ID\}$/);
  const t = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=team'), env);
  assert.equal(new URLSearchParams(calls.filter((c) => c.url.endsWith('/checkout/sessions')).at(-1).init.body).get('mode'), 'subscription');
  const bad = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=tool&tool=nope'), env, new Set(['reduce-polys']));
  assert.match(bad.headers.get('Location'), /pricing\?checkout=pick-a-tool/);
});

test('webhook rejects bad signatures and old timestamps', async () => {
  const env = envOf();
  const body = '{"type":"x"}';
  const r1 = await S.handleStripeWebhook(new Request('https://x', { method: 'POST', body, headers: { 'Stripe-Signature': sign(body, 'wrong') } }), env);
  assert.equal(r1.status, 400);
  const r2 = await S.handleStripeWebhook(new Request('https://x', { method: 'POST', body, headers: { 'Stripe-Signature': sign(body, 'whsec_test', Math.floor(Date.now() / 1000) - 1000) } }), env);
  assert.equal(r2.status, 400);
});

test('paid All Access: webhook and thank-you page give the same key; it activates on 3 devices; it is a Cloud API key; refund disables it', async () => {
  const session = { id: 'cs_test_allaccess000001', payment_status: 'paid', metadata: { plan: 'allaccess', licence_ref: 'ref-aa' }, payment_intent: 'pi_1', customer_details: { email: 'buyer@example.com' }, amount_total: 1000, currency: 'gbp', livemode: false };
  const { f, calls } = fakeStripe({ [session.id]: session });
  const env = envOf({ fetch: f });
  const page = await (await S.handleCheckoutResult(new Request(`https://x/api/checkout/result?session_id=${session.id}`), env)).json();
  assert.equal(page.ok, true); assert.match(page.key, /^[A-F0-9]{8}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{12}$/);
  assert.equal((await hook(env, { type: 'checkout.session.completed', data: { object: session } })).status, 200);
  assert.equal(page.key, await S.keyForSession(env, session));
  assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1, 'emailed once');
  await hook(env, { type: 'checkout.session.completed', data: { object: session } });
  assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1, 'not emailed twice');
  const a1 = await lic(env, 'activate', { license_key: page.key.toLowerCase(), instance_name: 'Chrome on Windows' });
  assert.equal(a1.activated, true); assert.equal(a1.meta.product_id, 'allaccess'); assert.equal(a1.license_key.activation_usage, 1);
  const a2 = await lic(env, 'activate', { license_key: page.key, instance_name: 'Safari' });
  assert.equal((await lic(env, 'activate', { license_key: page.key, instance_name: 'third' })).activated, true);
  const a4 = await lic(env, 'activate', { license_key: page.key, instance_name: 'fourth' });
  assert.equal(a4.activated, false); assert.match(a4.error, /activation limit/);
  assert.equal((await lic(env, 'validate', { license_key: page.key, instance_id: a1.instance.id })).valid, true);
  assert.equal((await lic(env, 'deactivate', { license_key: page.key, instance_id: a2.instance.id })).deactivated, true);
  const hash = await S.sha256(page.key);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).plan, 'allaccess');
  await hook(env, { type: 'charge.refunded', data: { object: { refunded: true, payment_intent: 'pi_1' } } });
  assert.equal((await lic(env, 'validate', { license_key: page.key })).valid, false);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).revoked, true);
  assert.equal((await lic(env, 'validate', { license_key: 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA' })).status, 404);
});

test('team subscription: off when cancelled, back on when paid; single tool carries its tool', async () => {
  const team = { id: 'cs_test_team0000000001', payment_status: 'paid', metadata: { plan: 'team' }, subscription: 'sub_1', livemode: false };
  const tool = { id: 'cs_test_tool0000000001', payment_status: 'paid', metadata: { plan: 'tool', tool: 'reduce-polys' }, payment_intent: 'pi_2', livemode: true, amount_total: 99, currency: 'gbp' };
  const { f } = fakeStripe({});
  const env = envOf({ fetch: f, RESEND_API_KEY: undefined });
  await hook(env, { type: 'checkout.session.completed', data: { object: team } });
  const key = await S.keyForSession(env, team);
  assert.equal((await lic(env, 'activate', { license_key: key })).license_key.activation_limit, 25);
  await hook(env, { type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'unpaid' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, false);
  await hook(env, { type: 'invoice.paid', data: { object: { subscription: 'sub_1' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, true);
  await hook(env, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, false);
  await hook(env, { type: 'checkout.session.completed', data: { object: tool } });
  const tk = await S.keyForSession(env, tool);
  const v = await lic(env, 'validate', { license_key: tk });
  assert.equal(v.meta.product_id, 'tool'); assert.equal(v.meta.tool_id, 'reduce-polys');
  assert.equal(v.license_key.downloads_limit, undefined, '£3 single-tool key has no download cap');
  assert.equal(v.license_key.downloads_remaining, undefined);
  assert.equal(env.TRIALS.m.has(`apikey:${await S.sha256(tk)}`), false, 'single tool is not an API key');
  assert.ok(env.TRIALS.m.has(`site-sale:${tool.id}`), 'live sale recorded for stats');

  // Single-tool keys are unlimited: spend is a no-op and the key stays valid and activatable forever.
  const s1 = await lic(env, 'spend', { license_key: tk, count: '1' });
  assert.equal(s1.ok, true); assert.equal(s1.spent, false);
  const act = await lic(env, 'activate', { license_key: tk, instance_name: 'Chrome' });
  assert.equal(act.status, 200); assert.equal(act.activated, true);
});

test('thank-you page waits for an unpaid session', async () => {
  const s = { id: 'cs_test_unpaid00000001', payment_status: 'unpaid', metadata: { plan: 'allaccess' } };
  const { f } = fakeStripe({ [s.id]: s });
  const j = await (await S.handleCheckoutResult(new Request(`https://x/api/checkout/result?session_id=${s.id}`), envOf({ fetch: f }))).json();
  assert.equal(j.ok, false); assert.equal(j.pending, true);
});

test('lost key: emails every paid key for that address, same answer either way, rate limited', async () => {
  const s1 = { id: 'cs_test_lost0000000001', payment_status: 'paid', metadata: { plan: 'allaccess' }, customer_details: { email: 'found@example.com' }, livemode: false };
  const calls = [];
  const f = async (url, init = {}) => { calls.push({ url, init }); if (url.includes('resend.com')) return new Response('{}'); if (url.includes('customer_details')) return Response.json({ data: url.includes('found%40') ? [s1, { id: 'cs_test_unpaid0000002', payment_status: 'unpaid', metadata: { plan: 'tool' } }] : [] }); return Response.json({}); };
  const env = envOf({ fetch: f });
  const ask = (email) => S.handleResendKeys(new Request('https://x/api/licence/resend', { method: 'POST', body: JSON.stringify({ email }), headers: { 'CF-Connecting-IP': '1.2.3.4' } }), env).then((r) => r.json());
  const a = await ask('found@example.com');
  const b = await ask('nobody@example.com');
  assert.equal(a.message, b.message);
  const mail = calls.filter((c) => c.url.includes('resend.com'));
  assert.equal(mail.length, 1);
  assert.ok(JSON.parse(mail[0].init.body).text.includes(await S.keyForSession(env, s1)));
  await ask('x1@example.com'); await ask('x2@example.com'); await ask('x4@example.com');
  assert.equal((await ask('x3@example.com')).ok, false, 'limited per network');
});

test('Stripe sends buyers back to the shop, never the illustrator subdomain (wrangler dev reports that host)', async () => {
  const { f, calls } = fakeStripe({}); S.resetPriceCache();
  const env = envOf({ fetch: f });
  const go = async (url, referer) => { await S.handleCheckout(new Request(url, { headers: referer ? { Referer: referer } : {} }), env); return new URLSearchParams(calls.filter((c) => c.url.endsWith('/checkout/sessions')).at(-1).init.body).get('success_url'); };
  assert.match(await go('https://illustrator.assetbench.co.uk/checkout?plan=allaccess', 'http://localhost:8787/pricing'), /^http:\/\/localhost:8787\/thanks/);
  assert.match(await go('https://illustrator.assetbench.co.uk/checkout?plan=allaccess'), /^https:\/\/www\.assetbench\.co\.uk\/thanks/);
  assert.match(await go('https://www.assetbench.co.uk/checkout?plan=allaccess', 'https://assetbench.co.uk/pricing'), /^https:\/\/www\.assetbench\.co\.uk\/thanks/);
  assert.match(await go('https://www.assetbench.co.uk/checkout?plan=allaccess', 'https://evil.example/x'), /^https:\/\/www\.assetbench\.co\.uk\/thanks/);
});

test('a live key with test product ids finds the live product by name', async () => {
  S.resetPriceCache();
  const f = async (url, init = {}) => {
    const path = url.replace('https://api.stripe.com/v1', '');
    if (path.startsWith('/products/')) return Response.json({ error: { message: 'No such product' } }, { status: 404 });
    if (path.startsWith('/products?')) return Response.json({ data: [{ id: 'prod_live_other', name: 'Something else', default_price: 'price_x' }, { id: 'prod_live_aa', name: 'Asset Bench All Access', default_price: 'price_live_aa' }] });
    if (path === '/customers') return Response.json({ id: 'cus_1' });
    if (path === '/checkout/sessions') return Response.json({ id: 'cs_live_x', url: 'https://checkout.stripe.com/c/pay/cs_live_x', body: init.body });
    return Response.json({}, { status: 400 });
  };
  const env = envOf({ fetch: async (u, i) => { const r = await f(u, i); if (u.endsWith('/checkout/sessions')) env.last = new URLSearchParams(i.body); return r; } });
  const r = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=allaccess'), env);
  assert.equal(r.status, 303);
  assert.equal(env.last.get('line_items[0][price]'), 'price_live_aa');
});

test('£5 site-wide 100-download pack: checkout supports inline GBP £5 fallback, issues 100-download key across all tools, and stops at 100', async () => {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init });
    const path = url.replace('https://api.stripe.com/v1', '');
    if (path.startsWith('/products?')) return Response.json({ data: [] });
    if (path === '/customers' && init.method === 'POST') return Response.json({ id: 'cus_sp' });
    if (path === '/checkout/sessions' && init.method === 'POST') return Response.json({ id: 'cs_test_sitepack00001', url: 'https://checkout.stripe.com/c/pay/cs_test_sitepack00001' });
    return Response.json({ error: { message: 'unexpected ' + path } }, { status: 400 });
  };
  S.resetPriceCache();
  const env = envOf({ fetch: f, STRIPE_PRODUCTS: { allaccess: 'prod_A', team: 'prod_T', tool: 'prod_S' } });
  const r = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=sitepack'), env);
  assert.equal(r.status, 303);
  const p = new URLSearchParams(calls.find((c) => c.url.endsWith('/checkout/sessions')).init.body);
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('metadata[plan]'), 'sitepack');
  assert.equal(p.get('line_items[0][price_data][currency]'), 'gbp');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '500');

  const spSession = { id: 'cs_test_sitepack00001', payment_status: 'paid', metadata: { plan: 'sitepack' }, payment_intent: 'pi_sp', livemode: true, amount_total: 500, currency: 'gbp' };
  await hook(env, { type: 'checkout.session.completed', data: { object: spSession } });
  const key = await S.keyForSession(env, spSession);
  const v = await lic(env, 'validate', { license_key: key });
  assert.equal(v.meta.product_id, 'sitepack');
  assert.equal(v.meta.tool_id, null);
  assert.equal(v.license_key.downloads_limit, 100);
  assert.equal(v.license_key.downloads_remaining, 100);

  const s100 = await lic(env, 'spend', { license_key: key, count: '100' });
  assert.equal(s100.ok, true);
  assert.equal(s100.license_key.downloads_remaining, 0);
  const over = await lic(env, 'spend', { license_key: key, count: '1' });
  assert.equal(over.status, 400);
  assert.match(over.error, /100 downloads/);
});

test('Full Access £7.99/month subscription: checkout mode=subscription, 3-device limit, Cloud API key, revokes on cancel/unpaid/payment_failed', async () => {
  const { f, calls } = fakeStripe({});
  S.resetPriceCache();
  const env = envOf({
    fetch: f,
    RESEND_API_KEY: undefined,
    PRICE_FULL_ACCESS_MONTHLY: 'price_test_full_799',
  });

  const res = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=fullaccess'), env);
  assert.equal(res.status, 303);
  const params = new URLSearchParams(calls.find((c) => c.url.endsWith('/checkout/sessions')).init.body);
  assert.equal(params.get('mode'), 'subscription');
  assert.equal(params.get('line_items[0][price]'), 'price_test_full_799');
  assert.equal(params.get('metadata[plan]'), 'fullaccess');

  const session = {
    id: 'cs_test_fullaccess0001',
    payment_status: 'paid',
    metadata: { plan: 'fullaccess', licence_ref: 'ref-fa' },
    subscription: 'sub_fa_1',
    customer_details: { email: 'sub@example.com' },
    amount_total: 799,
    currency: 'gbp',
    livemode: false,
  };
  assert.equal((await hook(env, { type: 'checkout.session.completed', data: { object: session } })).status, 200);
  const key = await S.keyForSession(env, session);
  const hash = await S.sha256(key);

  // Activates on up to 3 devices and grants Cloud API fullaccess plan
  const a1 = await lic(env, 'activate', { license_key: key, instance_name: 'Desktop' });
  assert.equal(a1.activated, true);
  assert.equal(a1.meta.product_id, 'fullaccess');
  assert.equal(a1.license_key.activation_limit, 3);
  const a2 = await lic(env, 'activate', { license_key: key, instance_name: 'Laptop' });
  assert.equal(a2.activated, true);
  assert.equal((await lic(env, 'activate', { license_key: key, instance_name: 'Third' })).activated, true);
  assert.equal((await lic(env, 'activate', { license_key: key, instance_name: 'Fourth' })).activated, false);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).plan, 'fullaccess');
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).revoked, false);

  // invoice.payment_failed revokes both browser licence and Cloud API key
  await hook(env, { type: 'invoice.payment_failed', data: { object: { subscription: 'sub_fa_1' } } });
  assert.equal((await lic(env, 'validate', { license_key: key, instance_id: a1.instance.id })).valid, false);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).revoked, true);

  // invoice.paid restores access
  await hook(env, { type: 'invoice.paid', data: { object: { subscription: 'sub_fa_1' } } });
  assert.equal((await lic(env, 'validate', { license_key: key, instance_id: a1.instance.id })).valid, true);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).revoked, false);

  // trialing stays active, canceled / unpaid / deleted revokes
  await hook(env, { type: 'customer.subscription.updated', data: { object: { id: 'sub_fa_1', status: 'trialing' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, true);
  await hook(env, { type: 'customer.subscription.updated', data: { object: { id: 'sub_fa_1', status: 'canceled' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, false);
  assert.equal(JSON.parse(env.TRIALS.m.get(`apikey:${hash}`)).revoked, true);
  await hook(env, { type: 'customer.subscription.deleted', data: { object: { id: 'sub_fa_1', status: 'canceled' } } });
  assert.equal((await lic(env, 'validate', { license_key: key })).valid, false);
});

test('live price IDs, ?plan=lifetime alias, and legacy price ID webhook recognition', async () => {
  const { f, calls } = fakeStripe({});
  S.resetPriceCache();
  const env = envOf({
    fetch: f,
    STRIPE_SECRET_KEY: 'sk_live_mock',
    RESEND_API_KEY: undefined,
  });

  // Live defaults use the new GBP price IDs directly without needing a product lookup
  await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=tool&tool=reduce-polys'), env, new Set(['reduce-polys']));
  await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=fullaccess'), env);
  await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=lifetime'), env);
  const checkouts = calls.filter((c) => c.url.endsWith('/checkout/sessions')).map((c) => new URLSearchParams(c.init.body));
  assert.equal(checkouts[0].get('line_items[0][price]'), 'price_1Ulp8eDI4yFTZUk4KtnsEe7W');
  assert.equal(checkouts[1].get('line_items[0][price]'), 'price_1UlpAWDI4yFTZUk4tMg2YP6N');
  assert.equal(checkouts[1].get('mode'), 'subscription');
  assert.equal(checkouts[2].get('line_items[0][price]'), 'price_1Ulp9kDI4yFTZUk4jy6JEeum');
  assert.equal(checkouts[2].get('metadata[plan]'), 'allaccess', 'lifetime alias stores canonical allaccess plan');

  // Webhook recognises legacy price IDs even when metadata.plan is absent
  const legacyAllAccess = {
    id: 'cs_live_legacy_aa',
    payment_status: 'paid',
    metadata: {},
    line_items: { data: [{ price: { id: 'price_1UecbaDI4yFTZUk4eCRLcF4N' } }] },
    payment_intent: 'pi_old_aa',
    livemode: true,
  };
  const legacySingle = {
    id: 'cs_live_legacy_st',
    payment_status: 'paid',
    metadata: { tool: 'optimise-glb' },
    line_items: { data: [{ price: { id: 'price_1UeclADI4yFTZUk49UaxWlXj' } }] },
    payment_intent: 'pi_old_st',
    livemode: true,
  };
  assert.equal((await hook(env, { type: 'checkout.session.completed', data: { object: legacyAllAccess } })).status, 200);
  assert.equal((await hook(env, { type: 'checkout.session.completed', data: { object: legacySingle } })).status, 200);
  const oldAaKey = await S.keyForSession(env, legacyAllAccess);
  const oldStKey = await S.keyForSession(env, legacySingle);
  assert.equal((await lic(env, 'validate', { license_key: oldAaKey })).meta.product_id, 'allaccess');
  assert.equal((await lic(env, 'validate', { license_key: oldStKey })).meta.product_id, 'tool');
  assert.equal((await lic(env, 'validate', { license_key: oldStKey })).meta.tool_id, 'optimise-glb');
});


test('Buy Dev a Coffee (£3 tip) creates direct GBP 300p Stripe Checkout session and resolves on /api/checkout/result', async () => {
  const { f, calls } = fakeStripe({
    cs_test_coffee00000001: {
      id: 'cs_test_coffee00000001',
      payment_status: 'paid',
      metadata: { plan: 'coffee', kind: 'tip' },
      amount_total: 300,
      currency: 'gbp',
      livemode: false,
    },
  });
  S.resetPriceCache();
  const env = envOf({ fetch: f });
  const r = await S.handleCheckout(new Request('https://www.assetbench.co.uk/checkout?plan=coffee&from=/'), env);
  assert.equal(r.status, 303);
  assert.match(r.headers.get('Location'), /checkout\.stripe\.com/);
  const sessCall = calls.find((c) => c.url.endsWith('/checkout/sessions'));
  const p = new URLSearchParams(sessCall.init.body);
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('line_items[0][price_data][currency]'), 'gbp');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '300');
  assert.equal(p.get('metadata[plan]'), 'coffee');
  assert.equal(p.get('metadata[kind]'), 'tip');
  assert.equal(p.get('cancel_url'), 'https://www.assetbench.co.uk/');

  const res = await (await S.handleCheckoutResult(new Request('https://x/api/checkout/result?session_id=cs_test_coffee00000001'), env)).json();
  assert.equal(res.ok, true);
  assert.equal(res.plan, 'coffee');
  assert.equal(res.isTip, true);
});
