import { APP_NAME, CONTACT_EMAIL, OPERATOR_NAME } from '../../shared/config/app.js';
import { FREE_USES } from '../../shared/config/billing.js';

const UPDATED = '15 December 2026';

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
      <h2>All sales are final</h2>
      <p>
        ${APP_NAME} licences are digital products, delivered instantly and
        usable straight away. Because every tool gives you
        ${FREE_USES} free downloads before you buy, we don't offer refunds if you change
        your mind, no longer need the tools, or bought without trying them
        first. This applies to Individual tool licences, Full Access monthly
        payments, Lifetime licences, and earlier All Access, Site Pack and Team
        payments. You can cancel Full Access (or an existing Team subscription) at
        any time to stop future payments; access continues until the end of the
        billing period you've paid for, and part-months aren't refunded.
      </p>

      <h2>Shop downloads</h2>
      <p>
        The same applies to digital items bought in the ${APP_NAME} Shop, including
        3D model and character packs, AI image packs, animation packs and other
        downloads. They are delivered as a download link straight after payment,
        so they can't be returned or refunded once the download has been made
        available, unless they are faulty or not as described (see below).
        Physical merchandise is different: you can cancel within 14 days of
        receiving it by emailing us, then return it unused within a further
        14 days for a refund of the item price and standard delivery.
      </p>

      <h2 id="game-admin-fee">Indie Game Showcase admin fee (£5.00)</h2>
      <p>
        Submitting a game to the <a href="/games">${APP_NAME} Indie Games Showcase</a>
        requires a one-off <strong>£5.00 GBP admin fee</strong>. Because this fee
        covers manual safety review, link verification, and showcase administration
        that begins straight after submission, it is non-refundable once review
        has started or if a listing is rejected or removed for breaking our
        <a href="/terms#game-hosting">Indie Games hosting terms</a> (such as
        malware, copyright infringement, or prohibited links). If you were charged
        twice in error, or a technical fault on our side prevented your submission
        from being reviewed, contact us and we will put it right or refund the
        £5.00 fee.
      </p>

      <h2>Try before you buy</h2>
      <p>
        Please use each tool's free downloads to check that the tools work with your
        files, browser and devices before purchasing.
      </p>

      <h2>Your right to cancel</h2>
      <p>
        UK consumer law normally gives you 14 days to cancel an online
        purchase. For digital content, that right ends once delivery starts
        if you agreed to immediate delivery. When you buy, you ask for your
        licence key or download to be delivered straight away and accept
        that you lose the right to cancel once it has been delivered. In the
        Shop basket you confirm this by ticking a box before you go to
        payment.
      </p>

      <h2>When we will help</h2>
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
