import { APP_NAME } from '../../shared/config/app.js';
import { KEY_EMAILS, STRIPE_PORTAL_URL } from '../../shared/config/billing.js';

/**
 * /keys "Your keys and orders" (16 Nov 2026, replaces Lemon Squeezy My Orders): where the key is (on the receipt
 * Stripe emailed - worker/stripe.js prints it there), Stripe's customer portal for receipts, the card and cancelling
 * Team, and (with KEY_EMAILS) a form that emails every key again (POST /api/licence/resend).
 */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function render(container) {
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header"><div>
      <h1 class="tool-page__title">Your keys and orders</h1>
      <p class="tool-page__description">Find a licence key, download an order again, or manage your subscription</p>
    </div></div>
    <div class="panel info-page">
      <h2>Find your licence key</h2>
      <p>Bought the 7-day pass or Pro? There’s no key: it’s on <a href="/account">your account</a>.</p>
      <p>Your key is printed on the receipt Stripe emailed you when you bought, under <strong>Licence key</strong>. Search your inbox for <strong>${APP_NAME}</strong> or <strong>Stripe</strong> (check spam too). Full Access and Team keys are on every monthly invoice as well.</p>
      ${KEY_EMAILS ? `
      <h2>Email me my keys and downloads</h2>
      <p>Enter the email address you bought with. We'll email the ${APP_NAME} licence keys and Shop orders bought with it, with links to download again.</p>
      <form class="keys-form" data-el="form">
        <label class="visually-hidden" for="keys-email">Email address</label>
        <input id="keys-email" type="email" name="email" required autocomplete="email" placeholder="you@example.com">
        <button type="submit" class="btn btn--primary">Email me</button>
      </form>
      <p class="text-secondary" data-el="msg" role="status"></p>` : `<p>Can't find the receipt? <a href="/contact">Contact us</a> with the email address you bought with and we'll send your key.</p>`}
      <h2>Receipts, card and subscriptions</h2>
      ${STRIPE_PORTAL_URL
        ? `<p>Open the <a href="${esc(STRIPE_PORTAL_URL)}" target="_blank" rel="noopener">billing portal ↗</a> with the same email to see your receipts (and the key on them), update your card, or cancel Full Access or Team. Cancelling stops the next payment; the key keeps working until the end of the billing period you've paid for.</p>`
        : `<p>Every payment comes with an emailed receipt from Stripe. To update your card or cancel Full Access or Team, <a href="/contact">contact us</a> and we'll do it straight away.</p>`}
    </div>`;
  section.insertAdjacentHTML('afterbegin', '<style>.keys-form{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}.keys-form input{flex:1;min-width:220px;padding:10px 12px;border-radius:8px}</style>');
  container.appendChild(section);
  document.title = `Your keys and orders | ${APP_NAME}`;
  const form = section.querySelector('[data-el="form"]');
  const msg = section.querySelector('[data-el="msg"]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    btn.disabled = true;
    msg.textContent = 'Sending…';
    try {
      const r = await fetch('/api/licence/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value }) }).then((x) => x.json());
      msg.textContent = r.message || r.error || 'Done.';
    } catch {
      msg.textContent = 'Could not reach the site. Check your connection and try again.';
    }
    btn.disabled = false;
  });
}
