import { APP_NAME, CONTACT_EMAIL } from '../../shared/config/app.js';
import { SELLER } from '../../shared/config/seller.js';
import { MY_ORDERS_URL } from '../../shared/config/billing.js';

export function render(container) {
  container.innerHTML = '';

  const address = CONTACT_EMAIL || 'sam@assetbench.co.uk';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">Contact ${APP_NAME}</h1>
        <p class="tool-page__description">Support, licences, bug reports, Cloud API enquiries and feedback.</p>
      </div>
    </div>
    <div class="panel info-page">
      <h2>Direct email</h2>
      <p>
        For support, bug reports, licence questions or feedback, email
        <strong><a href="mailto:${address}">${address}</a></strong>.
        Replies usually arrive within one to two UK working days.
      </p>
      <p>
        When reporting a problem with a 3D or 2D tool, please include the tool name, your browser and operating
        system (for example, Chrome on Windows or Safari on macOS), and a brief description of the file format and
        what happened. For licence or payment questions, include the email address you used at checkout so we can
        locate your order quickly.
      </p>

      <h2 id="seller">Business details</h2>
      <ul>
        <li><strong>Run by:</strong> ${SELLER.name}</li>
        <li><strong>Address:</strong> <span data-seller role="status"><button type="button" class="btn btn--secondary" style="min-height:44px">Show business address</button></span></li>
        <li><strong>Country:</strong> United Kingdom</li>
        <li><strong>Email:</strong> ${address}</li>
        <li><strong>Website:</strong> www.assetbench.co.uk</li>
      </ul>

      <h2>What to get in touch about</h2>
      <ul>
        <li>Technical support or a problem opening, converting or exporting an asset in any browser tool</li>
        <li>Bug reports, browser compatibility issues or unexpected geometry/texture output</li>
        <li>Plans, licence key activation, device resets and payment questions</li>
        <li>Cloud API integration questions, higher monthly operation limits or custom quotas</li>
        <li>Vault 3D character packs, licensing clarifications and press or partnership enquiries</li>
        <li>Ideas for new 3D, texture or 2D game-development tools you would like to see on ${APP_NAME}</li>
      </ul>

      <h2>Orders and licence keys</h2>
      <p>
        Payments are processed securely by Stripe, and your licence key is shown immediately after checkout and
        printed on the receipt Stripe emails you. To recover a lost key, view past receipts or manage a Full Access or Team
        subscription, visit <a href="${MY_ORDERS_URL}">Your keys and orders</a> and enter the email address you
        bought with.
      </p>

      <h2>Privacy and files</h2>
      <p>
        Because ${APP_NAME}’s tools process files locally in your browser, we never see the models or textures you
        work on. Please do not attach proprietary model files or personal information you do not need to share.
        See our <a href="/privacy">Privacy Policy</a> for full details on how ${APP_NAME} handles data, cookies
        and your privacy choices, or read our <a href="/refunds">Refund Policy</a> and
        <a href="/terms">Terms of Use</a>.
      </p>
    </div>
  `;

  // asked for, not printed: the address stays out of the page's code and search results (worker/seller.js)
  const seller = section.querySelector('[data-seller]');
  const button = seller.querySelector('button');
  button.addEventListener('click', async () => {
    button.disabled = true;
    const r = await fetch('/api/seller').then((x) => x.json()).catch(() => null);
    if (r?.address) { seller.textContent = r.address; return; }
    button.disabled = false;
    button.textContent = 'Couldn’t load it. Try again';
  });

  container.appendChild(section);
  if (location.hash === '#seller') setTimeout(() => { section.querySelector('#seller').scrollIntoView({ block: 'center' }); button.isConnected && button.focus({ preventScroll: true }); }, 60); // from the terms, checkouts and emails
}
