import { APP_NAME, OPERATOR_NAME } from '../../shared/config/app.js';
import { ALL_TOOLS_FREE } from '../../shared/config/billing.js';
import { FREE_ALLOWANCES, SALE } from '../../shared/config/pricing.js';

const UPDATED = '15 December 2026';

export function render(container) {
  container.innerHTML = '';

  // Single-tool packs are described whenever single-tool checkout is active.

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
        These terms cover your use of the ${APP_NAME} website and tools.
        ${APP_NAME} is operated by ${OPERATOR_NAME} ("we", "us"). By using
        the site you agree to these terms. Nothing in these terms affects your
        statutory rights as a consumer.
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
      <p>
        The tools process your files in your browser, on your own device. Your
        models, textures and images are not uploaded to ${APP_NAME}'s servers.
        The few things the site does send — such as trial and licence checks
        and anonymous tool-usage counts — are described on the
        <a href="/privacy">privacy page</a>.
      </p>

      <h2>Free exports, plans and licences</h2>
      <p>
        You can open any tool, load files and preview the result without an account. Saving a file needs you to sign in,
        except in tools marked as free without limits or with a licence key.
        Each account gets ${FREE_ALLOWANCES.exportsPerMonth} free exports a calendar month in total across all tools;
        files saved together count as one.
        ${ALL_TOOLS_FREE ? 'At the moment, every tool is temporarily unlocked for everyone; this may end at any time, after which the free export and licence rules apply.' : ''}
      </p>
      <p>
        The <strong>7-day pass</strong> is a one-time payment of ${SALE.pass} for unlimited exports and batch processing for 7 days
        from payment. It does not renew. Buying another adds 7 days.
      </p>
      <p>
        <strong>Pro</strong> is a subscription at ${SALE.month} a month or ${SALE.year} a year for unlimited exports and batch processing.
        It renews until you cancel. If you cancel, it keeps working until the end of the period you’ve paid for.
      </p>
      <p>
        Licence keys bought before these plans (single-tool, Full Access, Lifetime, All Access, Site Pack and Team) are no longer sold to new
        customers through the pricing page and continue to be honoured on their original terms.
      </p>
      <p>
        Licence keys are checked with our payment provider from time to time.
        A key that is refunded or disabled may stop unlocking tools, and a key
        can't be activated on more machines than its limit. Keep your key
        private.
      </p>

      <h2>Payments</h2>
      <p>
        Payments are processed by Stripe, which handles checkout, payment
        and receipts. ${APP_NAME} never sees or stores your card
        details. Licences are delivered instantly, so all sales are final
        except where the law requires otherwise — see the
        <a href="/refunds">refund policy</a>. Questions about an order can be
        sent through the <a href="/contact">contact page</a>.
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
          <strong>One-off £5.00 admin fee:</strong> Submitting a game carries a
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
        ${APP_NAME} is provided "as is" and "as available". We aim to keep it
        running smoothly, but we can't promise it will always be available,
        uninterrupted or error-free.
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
        <li>try to bypass the trial or licensing, or share or resell licence keys</li>
        <li>try to attack, probe or compromise ${APP_NAME}'s systems</li>
      </ul>

      <h2>Changes to the service</h2>
      <p>${APP_NAME} may add, change, improve or remove tools over time.</p>

      <h2>Changes to these terms</h2>
      <p>
        These terms may be updated. The date at the top shows when they last
        changed. Continuing to use the site after a change means you accept
        the updated terms.
      </p>

      <h2>Contact and privacy</h2>
      <p>
        Questions about these terms? See the <a href="/contact">contact page</a>.
        How data is handled is explained on the <a href="/privacy">privacy page</a>.
      </p>
    </div>
  `;

  container.appendChild(section);
}
