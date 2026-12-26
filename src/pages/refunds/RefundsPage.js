import { APP_NAME, CONTACT_EMAIL, OPERATOR_NAME } from '../../shared/config/app.js';

const UPDATED = '26 December 2026';

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">Refund Policy</h1>
        <p class="tool-page__description">Last updated ${UPDATED}</p>
      </div>
    </div>
    <div class="panel info-page">
      <h2>Licence keys</h2>
      <p>
        If you change your mind, email us within 14 days of buying a licence key
        and we'll refund you in full, even if you've used it. The key stops
        working once it's refunded.
      </p>
      <p>
        New monthly plans aren't available right now. If you already have a
        Full Access or Team subscription, <a href="/contact">contact us</a> to
        cancel it at any time. No more payments are taken, and your key works
        until the end of the period you've paid for.
      </p>

      <h2>Shop downloads</h2>
      <p>
        You normally have 14 days to cancel an online purchase. In the Shop
        basket, you tick a box to have your download straight away and accept
        that you lose this right once it's ready. If you weren't asked to tick
        that box, you can still cancel within 14 days of buying.
      </p>
      <p>
        You can cancel physical merchandise within 14 days of receiving it by
        emailing us. Return it unused within a further 14 days for a refund of
        the item price and standard delivery.
      </p>

      <h2 id="game-admin-fee">Indie Game Showcase admin fee (£5.00)</h2>
      <p>
        Paid game submissions to the <a href="/games">${APP_NAME} Indie Games
        Showcase</a> are paused at the moment, so nobody is being charged this
        fee. If you've already paid it and have a question or want to ask for a
        refund, email us.
      </p>

      <h2>If something is wrong</h2>
      <p>
        Nothing in this policy affects your statutory rights. If your licence
        key doesn't work, a tool or download you paid for is faulty, won't
        open, or doesn't match its description, or you were charged twice for the same
        purchase, contact us. We'll fix the problem, replace the key, or
        refund you where the law requires it.
      </p>

      <h2>Payments</h2>
      <p>
        Payments are processed by Stripe, our payment provider; any refund
        that is due goes back to the card or account you paid with. A
        refunded licence key stops working.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> with your
        order email address and a short description of the problem. If you have
        simply misplaced your licence key or need a copy of your invoice, you can
        recover it immediately on the <a href="/keys">Your keys and orders</a>
        page without waiting for support. ${APP_NAME} is operated by
        ${OPERATOR_NAME} in the United Kingdom.
      </p>
    </div>
  `;

  container.appendChild(section);
}
