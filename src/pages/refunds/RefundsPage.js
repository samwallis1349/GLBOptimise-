import { APP_NAME, CONTACT_EMAIL } from '../../shared/config/app.js';
import { FREE_ALLOWANCES, PRO_ON_SALE } from '../../shared/config/pricing.js';
import { SELLER } from '../../shared/config/seller.js';
import { CANCEL_FORM } from '../../shared/config/buyWords.js';
import { followHash, sellerAddressHtml, wireSellerAddress } from '../../shared/components/sellerAddress.js';

const UPDATED = '26 December 2026';
const mail = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;

/** Launch 2: shown once Pro is on sale. */
const proRefunds = () => `
      <h2 id="pro">Pro: your first payment</h2>
      <p>
        If you change your mind within 14 days of first paying for Pro, we’ll refund that payment in full, even if you’ve used
        it. This covers monthly, yearly and founder Pro. You don’t have to give a reason.
      </p>
      <p>
        Sign in, open <a href="/account">Account</a> and choose “End Pro and get a refund”. Or email ${mail} from your account’s
        address and say you want to cancel and be refunded. The money goes back to the card you paid with, within 14 days of
        you asking. Pro stops when we refund it, and nothing more is taken. A founder place that is refunded can’t be bought again.
      </p>

      <h2 id="renewals">Pro renewals</h2>
      <ul>
        <li><strong>Monthly:</strong> cancel at any time to stop the next payment. We don’t refund a month that has already renewed.</li>
        <li><strong>Yearly:</strong> each time a year renews, you have 14 days to cancel it, in the same way as above. We’ll refund the renewal, less a share for the days you had Pro. We’ll email you when it renews to remind you.</li>
      </ul>`;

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
      <h2>Refunds at a glance</h2>
      <ul>
        ${PRO_ON_SALE ? '<li><strong>First Pro payment:</strong> full refund if you ask within 14 days.</li><li><strong>Yearly Pro renewal:</strong> 14 days to change your mind, less the days used.</li>' : ''}
        <li><strong>7-day pass:</strong> cancel within 14 days of buying it and we’ll refund the days you haven’t used.</li>
        <li><strong>Downloads and licence keys:</strong> no change-of-mind refund once they’ve started or been delivered, if you asked for them straight away.</li>
        <li><strong>Merchandise:</strong> 14 days to cancel after it arrives.</li>
        <li><strong>Anything faulty or not as described:</strong> we’ll put it right, whatever you bought.</li>
      </ul>
      <p>You can try the tools with your ${FREE_ALLOWANCES.exportsPerMonth} free exports a month before you buy.</p>

      ${PRO_ON_SALE ? proRefunds() : ''}

      <h2 id="pass">7-day pass</h2>
      <p>
        You can cancel a pass within 14 days of buying it. We’ll refund the days you haven’t used. Email us to cancel, or use the <a href="/refunds#cancel-form">cancellation form</a>.
        The pass starts as soon as you’ve paid, so we ask you to tick a box first to say that’s what you want. We confirm it by
        email. You keep your rights if the pass doesn’t work.
      </p>

      <h2 id="downloads">Shop downloads</h2>
      <p>
        Model packs, image packs, animation packs and other downloads are ready straight after payment. Before you pay, you
        tick a box to ask for this and accept that you lose the 14-day right to cancel once the download is available. We
        confirm it by email. Things we make to order work the same way: you ask us to start straight away, and you lose the
        right to cancel once your files are available.
      </p>

      <h2 id="keys">Extensions, Windows editions, licence keys and pipeline runs</h2>
      <p>
        Licence keys for browser extensions and Windows editions, and premium pipeline runs, work like downloads: you tick a
        box to have them straight away, and you lose the right to cancel once they’ve been delivered or started.
      </p>
      <p>If a premium pipeline run fails, you choose: use it again, or have your money back.</p>

      <h2 id="merchandise">Merchandise</h2>
      <p>
        Physical merchandise is different: you can cancel within 14 days of receiving it by emailing us, then return it unused
        within a further 14 days for a refund of the item price and standard delivery. We pay the return postage if the item is
        faulty or wrong. Otherwise you pay it.
      </p>

      <h2 id="game-admin-fee">Indie Game Showcase admin fee (£5.00)</h2>
      <p>
        Paid game submissions to the <a href="/games">${APP_NAME} Indie Games Showcase</a> are paused at the moment, so nobody is being charged this
        fee. If you've already paid it and have a question or want to ask for a
        refund, email us.
      </p>

      <h2 id="cancel-form">Cancellation form</h2>
      <p>${CANCEL_FORM.before}</p>
      <div style="border:1px solid currentColor;padding:16px 20px;margin:12px 0">
        <h3 style="margin-top:0">${CANCEL_FORM.title}</h3>
        <p>To ${SELLER.name}, ${sellerAddressHtml()}, ${CONTACT_EMAIL}:</p>
        ${CANCEL_FORM.lines.map((l) => `<p>${l}</p>`).join('')}
      </div>
      <p>${CANCEL_FORM.after}</p>

      <h2 id="wrong">If something is wrong</h2>
      <p>
        Digital things you pay for must be of satisfactory quality, fit for purpose and as described. If yours isn’t, tell us.
        We’ll repair or replace it. If that can’t be done in a reasonable time, you can have some or all of your money back.
        If you were charged twice by mistake, we’ll refund the extra payment.
      </p>
      <p>These rights apply to everything we sell, whether or not you ticked a box. Nothing in this policy affects your legal rights.</p>

      <h2>How refunds are paid</h2>
      <p>
        Refunds go back to the card or account you paid with. When we refund a payment in full, what it paid for stops: the
        pass${PRO_ON_SALE ? ', Pro' : ''}, licence key or download link. A pass you cancel also stops when we refund the unused days.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> with your
        order email address and a short description of the problem. If you have
        simply misplaced your licence key or need a copy of your invoice, you can
        recover it immediately on the <a href="/keys">Your keys and orders</a>
        page without waiting for support. ${SELLER.line}. Our <a href="/contact#seller">business address</a> is on the contact page.
      </p>
    </div>
  `;

  wireSellerAddress(section);
  container.appendChild(section);
  for (const id of ['pass', 'cancel-form']) followHash(section, id);
}
