/**
 * LOCAL TESTING: hands Stripe TEST MODE events to the site on this PC, signed with the secret in .dev.vars, because
 * Stripe can't reach localhost. It refuses a live key and only ever sends to localhost.
 *   node scripts/stripe-test-events.mjs [minutes, default 60]
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const vars = readFileSync('.dev.vars', 'utf8');
const read = (n) => vars.match(new RegExp(`^${n}\\s*=\\s*"?([^"\\s]+)`, 'm'))?.[1] ?? '';
const key = read('STRIPE_SECRET_KEY');
const secret = read('STRIPE_WEBHOOK_SECRET');
if (!/^(sk|rk)_test_/.test(key) || !secret) { console.error('Needs a Stripe test key and STRIPE_WEBHOOK_SECRET in .dev.vars.'); process.exit(1); }
const TYPES = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired', 'invoice.paid', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted', 'charge.refunded', 'charge.dispute.created'];
const since = Math.floor(Date.now() / 1000) - 5;
const stop = Date.now() + (Number(process.argv[2]) || 60) * 60_000;
const done = new Set();
console.log('Passing Stripe test events to http://localhost:8787');
while (Date.now() < stop) {
  try {
    const q = new URLSearchParams([['limit', '100'], ['created[gte]', String(since)], ...TYPES.map((t) => ['types[]', t])]);
    const { data = [] } = await (await fetch(`https://api.stripe.com/v1/events?${q}`, { headers: { Authorization: `Bearer ${key}` } })).json();
    for (const event of data.reverse()) {
      if (done.has(event.id) || event.livemode) continue;
      const body = JSON.stringify(event);
      const t = Math.floor(Date.now() / 1000);
      const res = await fetch('http://localhost:8787/api/stripe/webhook', { method: 'POST', headers: { 'Stripe-Signature': `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}` }, body });
      if (res.ok) done.add(event.id); // anything else is tried again, as Stripe would
      console.log(res.status, event.type);
    }
  } catch (e) { console.log('waiting:', e.message); }
  await new Promise((r) => { setTimeout(r, 1500); });
}
