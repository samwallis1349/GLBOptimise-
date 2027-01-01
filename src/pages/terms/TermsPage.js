import { APP_NAME, CONTACT_EMAIL, OPERATOR_NAME } from '../../shared/config/app.js';
import { ALL_TOOLS_FREE, LICENSE_MACHINE_LIMIT } from '../../shared/config/billing.js';
import { REMIND_DAYS } from '../../shared/config/buyWords.js';
import { SELLER } from '../../shared/config/seller.js';
import { FREE_ALLOWANCES, PRO_ON_SALE, SALE } from '../../shared/config/pricing.js';

const UPDATED = '26 December 2026';
const mail = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;

/** Launch 2: shown once Pro is on sale. */
const proTerms = () => `
      <h2 id="pro">Pro</h2>
      <p>Pro gives you unlimited exports and batch in the website tools for as long as you subscribe.</p>
      <ul>
        <li><strong>Monthly:</strong> ${SALE.month}, taken today and then every month.</li>
        <li><strong>Yearly:</strong> ${SALE.year}, taken today and then every year (the same as £6.58 a month).</li>
      </ul>
      <p>
        Pro renews automatically until you cancel. There’s no minimum time after the period you’ve paid for. We’ll email you
        ${REMIND_DAYS.month} days before a payment about every 6 months on monthly Pro, and ${REMIND_DAYS.yearFirst} days and ${REMIND_DAYS.yearSecond} days before each yearly renewal.
      </p>
      <p>If we change the price, we’ll email you at least 30 days before it affects you, so you can cancel first.</p>
      <h3 id="cancel">How to cancel Pro</h3>
      <p>
        You can cancel at any time, with no notice and no charge: sign in, open <a href="/account">Account</a>, choose
        Manage billing and then cancel. You can also just email us and say you want to cancel. Pro then works until the end
        of the time you’ve paid for, and you aren’t charged again. We’ll email you the end date.
      </p>
      <p>If you cancel within 14 days of first paying, you can have a full refund instead: see the <a href="/refunds#pro">refund policy</a>.</p>
      <h3>If a payment fails</h3>
      <p>If a renewal payment fails, Pro keeps working for up to 7 days while the payment is retried. After that it stops until the payment goes through.</p>

      <h2 id="founder">Founder price</h2>
      <p>The first 50 people to buy yearly Pro at the founder price pay ${SALE.founder} a year instead of ${SALE.year} (the same as £4.92 a month).</p>
      <ul>
        <li>There are 50 places in total, one per account.</li>
        <li>Your price stays at ${SALE.founder} at each renewal for as long as your subscription continues.</li>
        <li>If your subscription ends, or you have a refund, the founder price ends too and you can’t get it back.</li>
        <li>We don’t resell places that people give up.</li>
        <li>Founder Pro includes the same things as Pro and renews in the same way.</li>
      </ul>`;

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">Terms of Use</h1>
        <p class="tool-page__description">Last updated ${UPDATED}</p>
      </div>
    </div>
    <div class="panel info-page">
      <p>
        These terms cover your use of the ${APP_NAME} website and tools. ${SELLER.line} ("we", "us"). Email: ${mail}. Our <a href="/contact#seller">business address</a> is on the contact page.
        By using the site you agree to these terms. Nothing in them takes away your legal rights as a consumer.
      </p>

      <h2>Using ${APP_NAME}</h2>
      <p>You may use the website and its tools for any lawful purpose, personal or commercial.</p>

      <h2>Tools and results</h2>
      <p>
        ${APP_NAME} provides tools for optimising, converting, inspecting and
        creating digital assets. We work hard to make them reliable, but we
        can't guarantee that every conversion, optimisation or generated file
        will be perfect or suit your project. Check results before you use
        them in production or anything important, and keep your original
        files.
      </p>

      <h2>Your files</h2>
      <p>Most tools work inside your browser. Your files stay on your device and aren’t uploaded. Some optional features do need to send something:</p>
      <ul>
        <li>AI features send the picture, text or model details you submit to our server and to the AI company that makes the result.</li>
        <li>The Cloud API sends the files you submit to our server, which returns the result and doesn’t keep them.</li>
        <li>“Send to Meshy” in a tool sends your model, or pictures of it, to Meshy.</li>
        <li>The AI 3D Character Generator sends your picture or description to Meshy, and we store the finished files with your account.</li>
        <li>Shop orders and game listings send us the pictures and details you submit, and we store them.</li>
      </ul>
      <p>The <a href="/privacy">privacy page</a> says who receives what and how long it’s kept.</p>

      <h2 id="free">Free</h2>
      <p>
        Free costs nothing. You can open any tool, load files and see the result without an account. To save a file you
        sign in, and each account gets ${FREE_ALLOWANCES.exportsPerMonth} exports a calendar month across all tools.
        ${ALL_TOOLS_FREE ? 'At the moment, every tool is unlocked for everyone; this may end at any time, and then these rules apply.' : ''}
      </p>
      <ul>
        <li>Your ${FREE_ALLOWANCES.exportsPerMonth} exports start again on the 1st of each month (UK winter time). Unused ones don’t carry over.</li>
        <li>An export that fails isn’t counted, up to 20 times a month.</li>
        <li>Tools marked as free, such as Auto Retopology, 3D Model Viewer, Merch Mockup Generator and 3D Thumbnail Generator, have no limit and need no account.</li>
        <li>Saving several files together (batch) isn’t included. You can save them one at a time.</li>
      </ul>

      <h2 id="pass">7-day pass</h2>
      <p>The 7-day pass costs ${SALE.pass} once. For 7 days from payment you get unlimited exports and batch in the website tools.</p>
      <ul>
        <li>It doesn’t renew, so there’s nothing to cancel.</li>
        <li>Buying another while one is running adds 7 days.</li>
        <li>It works in current versions of Chrome, Edge, Firefox and Safari. Large models need a computer with enough memory, so try your own file with a free export first.</li>
        <li>Before you pay, you tick a box asking us to start straight away.</li>
        <li>You can cancel within 14 days of buying it, and we’ll refund the days you haven’t used. See the <a href="/refunds#pass">refund policy</a> and the <a href="/refunds#cancel-form">cancellation form</a>.</li>
        <li>We email you a confirmation with the price, the end time and what you agreed to.</li>
      </ul>

      ${PRO_ON_SALE ? proTerms() : ''}

      <h2 id="included">What the ${PRO_ON_SALE ? 'pass and Pro include' : 'pass includes'}</h2>
      <p>
        An account is for one person’s own use, on any device they sign in on. Don’t share or resell it. “Batch” means saving
        several files together, in the tools that offer it. “Unlimited” has a safety limit of 1,000 exports an hour.
      </p>
      <p>
        These are sold separately and aren’t part of the pass${PRO_ON_SALE ? ' or Pro' : ''}: browser extensions, the Cloud API
        (${FREE_ALLOWANCES.cloudApiOpsFree} free operations a month), Windows editions, Pro AI images, premium
        pipeline runs, the AI 3D Character Generator and the Shop.
      </p>

      <h2 id="keys">Existing keys and purchases</h2>
      <p>
        If you bought a licence key or subscription before these plans, nothing changes. It keeps the price, tools,
        extensions, Cloud API allowance and downloads it was sold with. You don’t need an account to use it. This covers
        single-tool, Full Access, Lifetime, All Access, Site Pack and Team keys. Full Access, Lifetime and All Access keys
        work on up to ${LICENSE_MACHINE_LIMIT} devices. Earlier subscriptions keep renewing until you cancel, by emailing us or, if
        you’ve added the key to an account, through Manage billing.
      </p>
      <p>
        Licence keys are checked with our server from time to time. A key that has been refunded or disabled stops unlocking
        tools. A key can’t be active on more devices than its limit; remove one device to add another. Keep your key private.
      </p>

      <h2>Payments</h2>
      <p>
        Payments are taken by Stripe. We never see or store your card details. The price shown beside each buy button is the
        total you pay. Refunds and your right to cancel are explained in the <a href="/refunds">refund policy</a>.
      </p>

      <h2>Closing your account</h2>
      <p>
        You can delete your account at any time from the <a href="/account">Account</a> page. ${PRO_ON_SALE ? 'If you have Pro, cancel it first. ' : ''}
        Deleting your account ends any time left on a pass${PRO_ON_SALE ? ' or Pro' : ''}. Licence keys keep working. If a free account isn’t used for
        24 months we delete it, after an email warning at least 30 days before. We never do that to an account with a purchase,
        an active plan or a licence key. The <a href="/privacy#deleting">privacy page</a> lists what is deleted.
      </p>

      <h2 id="game-hosting">Indie Games Showcase &amp; Hosting Terms</h2>
      <p>
        The <a href="/games">${APP_NAME} Indie Games Showcase</a> lets independent
        developers publish free-to-play or free-to-download showcase pages and
        also highlights curated open-source / royalty-free titles. By submitting
        or listing a game, you agree to these basic hosting terms:
      </p>
      <ul>
        <li>
          <strong>Showcase hosting &amp; external builds:</strong> ${APP_NAME} hosts
          your public game page, cover art, screenshots, and release details, and
          routes player downloads through our encrypted, rate-limited
          <code>/dl/</code> redirect gateway to your external HTTPS build link
          (such as GitHub Releases, itch.io, Cloudflare R2, or S3). We do not store
          or mirror your executable binaries on our servers.
        </li>
        <li>
          <strong>One-off £5.00 admin fee:</strong> Paid submissions are paused at the
          moment. When they're open, submitting a game carries a
          one-off <strong>£5.00 GBP admin fee</strong> collected via Stripe Checkout.
          This fee covers manual safety review, link verification, and showcase
          administration. ${APP_NAME} takes <strong>0% revenue share</strong> and
          charges no recurring hosting fee. Payment covers review administration
          and does not guarantee approval if a submission breaks these terms (see
          the <a href="/refunds#game-admin-fee">refund policy</a>).
        </li>
        <li>
          <strong>Ownership &amp; display permission:</strong> You keep 100%
          ownership of your game, builds, trademarks, and artwork. By submitting,
          you confirm you hold the rights to distribute everything you upload or
          link, and you grant ${APP_NAME} a non-exclusive, revocable permission to
          display your title, cover art, screenshots, and description on
          ${APP_NAME} (including showcase banners and widgets) while your listing
          is live. You can request removal or unpublish your listing at any time
          from the Developer Portal.
        </li>
        <li>
          <strong>Open-source &amp; royalty-free showcase titles:</strong> Curated
          open-source games featured in the catalog (such as GPL, MIT, or Creative
          Commons releases) remain governed by their original licences, link to
          their official public release pages, and credit their authors and source
          repositories. Maintainers may contact us at any time to update or remove
          a curated listing.
        </li>
        <li>
          <strong>Clean builds &amp; prohibited content:</strong> External build
          links must use HTTPS, point directly to a real release host (no URL
          shorteners or private/loopback addresses), and match the game described.
          Malware, spyware, deceptive installers, crypto-miners, pirated or
          infringing material, and unlawful or abusive content are strictly
          prohibited. You are responsible for keeping your external download links
          working and safe.
        </li>
        <li>
          <strong>Review, moderation &amp; takedowns:</strong> New studios go
          through manual review before going live; Trusted studios may publish
          updates directly. We may request changes, hide, suspend, or permanently
          remove any game or studio that violates these terms, points to broken or
          unsafe files, or receives a valid copyright/DMCA or security report.
        </li>
        <li>
          <strong>For players:</strong> Games listed on ${APP_NAME} are free to
          download without creating a player account. External builds are provided
          by their respective developers or open-source maintainers "as is".
          Always check platform requirements and SHA-256 checksums where provided,
          and use the Report form on any game page if a link breaks or looks
          suspicious.
        </li>
      </ul>

      <h2>Availability</h2>
      <p>
        We aim to keep ${APP_NAME} running smoothly, but we can’t promise it will always be available or free of errors.
        Nothing in these terms takes away your legal rights. If something you paid for is faulty or not as described, see the
        <a href="/refunds#wrong">refund policy</a>.
      </p>

      <h2>Intellectual property</h2>
      <p>
        You keep all rights to the files you use with ${APP_NAME}, and to what
        you make from them, subject to any third-party rights in those files.
        ${APP_NAME} claims no ownership of your assets. Only use files you have
        the right to use.
      </p>
      <p>
        The ${APP_NAME} website, name, branding, software and content belong
        to ${OPERATOR_NAME} and are protected by copyright and other laws.
      </p>

      <h2>What you must not do</h2>
      <ul>
        <li>use ${APP_NAME} for anything unlawful</li>
        <li>try to disrupt, overload or abuse the site or its services</li>
        <li>use the tools with malicious files designed to cause harm</li>
        <li>try to get around the export limits or licensing, or share or resell accounts or licence keys</li>
        <li>try to attack, probe or compromise ${APP_NAME}'s systems</li>
      </ul>

      <h2>Changes to the service</h2>
      <p>${APP_NAME} may add, change, improve or remove tools over time.</p>

      <h2>Changes to these terms</h2>
      <p>
        We may update these terms. The date at the top shows when they last changed. Changes don’t reduce what you’ve already
        bought: a pass keeps the terms it was sold with.${PRO_ON_SALE ? ' If a change affects a subscription, we’ll email you at least 30 days before it applies, and you can cancel.' : ''}
      </p>

      <h2 id="complaints">Questions and complaints</h2>
      <p>
        If something has gone wrong, email ${mail} and say what happened. We’ll reply and try to put it right. If you bought
        something, include the email address you used.
      </p>
      <p>
        Questions about these terms? See the <a href="/contact">contact page</a>.
        How data is handled is explained on the <a href="/privacy">privacy page</a>.
      </p>
    </div>
  `;

  container.appendChild(section);
}
