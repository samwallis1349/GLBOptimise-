/**
 * Makes the pass, Pro and founder products, prices and billing portal in Stripe TEST MODE, and prints their price IDs
 * for wrangler.local.jsonc. Safe to run again: it finds what it made before. It refuses a live key.
 *   node scripts/stripe-test-plans.mjs
 */
import { readFileSync } from 'node:fs';

const key = readFileSync('.dev.vars', 'utf8').match(/^STRIPE_SECRET_KEY\s*=\s*"?([^"\s]+)/m)?.[1] ?? '';
if (!/^(sk|rk)_test_/.test(key)) { console.error('STRIPE_SECRET_KEY in .dev.vars is not a test key. Nothing was done.'); process.exit(1); }
async function stripe(method, path, params) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, { method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: params && new URLSearchParams(params) });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message);
  if (body.livemode) throw new Error('Stripe answered in live mode. Stopping.');
  return body;
}
const PRODUCTS = [
  ['pass', 'Asset Bench 7-day pass', [['PRICE_PASS_7DAY', 'ab_pass_7day', 499, null]]],
  ['pro', 'Asset Bench Pro', [['PRICE_PRO_MONTHLY', 'ab_pro_monthly', 900, 'month'], ['PRICE_PRO_YEARLY', 'ab_pro_yearly', 7900, 'year']]],
  ['founder', 'Asset Bench Pro (founder)', [['PRICE_FOUNDER_YEARLY', 'ab_founder_yearly', 5900, 'year']]],
];
const out = {};
let pro = null;
for (const [id, name, prices] of PRODUCTS) {
  const productId = `ab_${id}`;
  const product = await stripe('GET', `/products/${productId}`).catch(() => stripe('POST', '/products', { id: productId, name }));
  if (id === 'pro') pro = product.id;
  for (const [variable, lookup, pence, interval] of prices) {
    const found = (await stripe('GET', `/prices?active=true&lookup_keys[]=${lookup}`)).data[0];
    const price = found ?? await stripe('POST', '/prices', { product: product.id, currency: 'gbp', unit_amount: pence, lookup_key: lookup, ...(interval ? { 'recurring[interval]': interval } : {}) });
    if (price.unit_amount !== pence) throw new Error(`${lookup} is ${price.unit_amount}, expected ${pence}`);
    out[variable] = price.id;
  }
}
if (!(await stripe('GET', '/billing_portal/configurations?is_default=true&limit=1')).data.length) {
  await stripe('POST', '/billing_portal/configurations', {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][]': 'price',
    'features[subscription_update][proration_behavior]': 'create_prorations',
    'features[subscription_update][products][0][product]': pro,
    'features[subscription_update][products][0][prices][0]': out.PRICE_PRO_MONTHLY,
    'features[subscription_update][products][0][prices][1]': out.PRICE_PRO_YEARLY,
  });
}
console.log(JSON.stringify(out, null, 2));
