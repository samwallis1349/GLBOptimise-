import {
  PAYPAL_ON,
  CHECKOUT_URL,
  DISCOUNT_CODE,
  FULL_ACCESS_CHECKOUT_URL,
  FULL_ACCESS_PRICE_HTML,
  FULL_ACCESS_PRICE_LABEL,
  FULL_ACCESS_PRODUCT_ID,
  LICENSE_MACHINE_LIMIT,
  PRICE_LABEL,
  PRICE_HTML,
  MY_ORDERS_URL,
  TEAM_PRODUCT_ID,
  FREE_USES,
} from '../../shared/config/billing.js';
import { FREE_ALLOWANCES, PRO_AI_CREDITS } from '../../shared/config/pricing.js';
import { initUses } from '../../services/UsesService.js';
import { deactivateLicense, deactivateSitePackLicense, deactivateToolLicense, getSitePackLicenses, getStoredLicense, getToolLicenses } from '../../services/LicenseService.js';
import { TOOLS } from '../../shared/config/tools.js';
import { TOOL_DEVICE_LIMIT, TOOL_PRICE_LABEL, toolProduct } from '../../shared/config/toolProducts.js';
import { LicenseActivationForm } from '../../shared/components/LicenseActivationForm.js';
import { splashHero } from '../../shared/components/WelcomeOffer.js';
import { refundNoticeHtml } from '../../shared/components/RefundNotice.js';
import { PlanCard } from '../../shared/components/PlanCard.js';

function maskKey(key) {
  return key.length > 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : key;
}

function activePlanName(license) {
  if (license?.plan === FULL_ACCESS_PRODUCT_ID) return 'Full Access';
  if (license?.plan === TEAM_PRODUCT_ID) return 'Team';
  return 'Lifetime';
}

/** Panel for a visitor who already has a license on this machine. */
function licensedPanel(license, onChange) {
  const panel = document.createElement('div');
  panel.className = 'panel panel--elevated pricing-card';

  const planName = activePlanName(license);
  const limit = license.limit || LICENSE_MACHINE_LIMIT;
  const usage = license.usage ? `This key is active on ${license.usage} of ${limit} machines.` : `One key works on up to ${limit} machines.`;
  const apiAllowance = license.plan === TEAM_PRODUCT_ID ? '5,000' : '1,000';

  panel.innerHTML = `
    <p><strong>${planName} active — every tool and the Cloud API are unlocked.</strong></p>
    <p class="text-secondary" style="margin-top: var(--space-3);">
      Key <code>${maskKey(license.key)}</code>. ${usage}
      This same licence key also works as your <a href="/docs/">Cloud API key</a> (${apiAllowance} operations/month).
      Moving to a new computer? Remove this machine first to free up its slot.
    </p>
    <button type="button" class="btn btn--secondary" style="margin-top: var(--space-4);">Remove this machine</button>
    <p class="pricing-manage-row"><a class="pricing-manage" href="${MY_ORDERS_URL}">Find your key, receipt or subscription →</a></p>
    <p class="license-form__status" role="status"></p>
  `;

  const button = panel.querySelector('button');
  const status = panel.querySelector('.license-form__status');
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.className = 'license-form__status';
    status.textContent = 'Removing...';
    const result = await deactivateLicense();
    if (result.ok) {
      onChange();
    } else {
      button.disabled = false;
      status.classList.add('license-form__status--error');
      status.textContent = result.error;
    }
  });

  return panel;
}

/** Single-tool keys active in this browser, each removable so it can move elsewhere. */
function toolKeysPanel(licenses, onChange) {
  const panel = document.createElement('div');
  panel.className = 'panel pricing-card pricing-tool-keys';
  panel.innerHTML = '<p><strong>Individual tool keys on this browser</strong></p>';

  for (const { toolId, key } of licenses) {
    const name = TOOLS.find((tool) => tool.id === toolId)?.name ?? toolId;
    const row = document.createElement('div');
    row.className = 'pricing-tool-keys__row';
    row.innerHTML = `
      <span>${name} <code>${maskKey(key)}</code> <small class="text-secondary">(unlimited)</small></span>
      <button type="button" class="btn btn--secondary">Remove from this browser</button>
      <p class="license-form__status" role="status"></p>
    `;
    const button = row.querySelector('button');
    const status = row.querySelector('.license-form__status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      status.className = 'license-form__status';
      status.textContent = 'Removing...';
      const result = await deactivateToolLicense(toolId);
      if (result.ok) {
        onChange();
      } else {
        button.disabled = false;
        status.classList.add('license-form__status--error');
        status.textContent = result.error;
      }
    });
    panel.appendChild(row);
  }
  return panel;
}

/** Existing Site Pack keys active in this browser, removable to move devices. */
function sitePackKeysPanel(licenses, onChange) {
  const panel = document.createElement('div');
  panel.className = 'panel pricing-card pricing-tool-keys';
  panel.innerHTML = '<p><strong>Site-wide download pack on this browser</strong></p>';

  for (const { key, downloadsLeft, downloadsLimit } of licenses) {
    const row = document.createElement('div');
    row.className = 'pricing-tool-keys__row';
    row.innerHTML = `
      <span>Site Pack (all tools) <code>${maskKey(key)}</code> <small class="text-secondary">(${downloadsLeft} of ${downloadsLimit} downloads left)</small></span>
      <button type="button" class="btn btn--secondary">Remove from this browser</button>
      <p class="license-form__status" role="status"></p>
    `;
    const button = row.querySelector('button');
    const status = row.querySelector('.license-form__status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      status.className = 'license-form__status';
      status.textContent = 'Removing...';
      const result = await deactivateSitePackLicense();
      if (result.ok) {
        onChange();
      } else {
        button.disabled = false;
        status.classList.add('license-form__status--error');
        status.textContent = result.error;
      }
    });
    panel.appendChild(row);
  }
  return panel;
}

/** Basic (free): 3 free downloads per tool, no card needed. */
function basicCard() {
  const toolCount = TOOLS.filter((t) => t.status !== 'paused').length;
  return PlanCard({
    title: 'Basic',
    badge: 'Free',
    lede: 'Try every browser tool on your own files before spending a penny',
    head: `${FREE_USES} free downloads per tool`,
    lines: [`= across all ${toolCount} browser tools`, '= no card or account needed'],
    price: '<b>£0</b> free forever',
    cta: 'Start using tools',
    ctaHref: '/tools',
    renews: 'No card needed. Thumbnail Maker and Merch Studio stay free.',
    features: [
      `${FREE_USES} free downloads on every tool`,
      'Runs in your browser, files stay on your device',
      'No account, no card, no time limit',
      { text: 'Unlimited downloads', off: true },
      { text: 'Cloud API operations', off: true },
    ],
    tone: 'plain',
    hidePayMethods: true,
    sameTab: true,
  });
}

/** Individual tool: pick a tool, unlock it unlimited forever for £4.99 once. */
function singleToolCard() {
  const tools = TOOLS.filter((t) => t.status === 'available' || t.status === 'beta').filter((t) => toolProduct(t.id));
  if (!tools.length) return null;
  const card = PlanCard({
    title: 'Individual tool',
    lede: 'For when you only need one tool — unlimited forever',
    head: 'Unlimited downloads on one tool',
    lines: ['= pick any tool, unlocked forever', `= use on phone and computer (${TOOL_DEVICE_LIMIT} devices)`],
    price: `<b>${TOOL_PRICE_LABEL}</b> once, unlimited on that tool`,
    cta: `Unlock tool · ${TOOL_PRICE_LABEL}`,
    ctaHref: toolProduct(tools[0].id).checkoutUrl,
    renews: 'One-time payment, no subscription, no download cap.',
    features: [
      'Unlimited downloads on that tool forever',
      `Use on up to ${TOOL_DEVICE_LIMIT} devices`,
      'Runs in your browser, files stay on your device',
      'No expiry, no subscription',
      { text: 'Every other tool', off: true },
      { text: 'Cloud API operations', off: true },
    ],
    tone: 'plain',
  });
  const select = document.createElement('select');
  select.className = 'plan-card__select';
  select.setAttribute('aria-label', 'Tool to unlock unlimited');
  select.innerHTML = tools.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  const cta = card.querySelector('.plan-card__cta');
  select.addEventListener('change', () => { cta.href = toolProduct(select.value).checkoutUrl; });
  card.querySelector('.plan-card__price').after(select);
  return card;
}

/** Full Access: monthly subscription, recommended tier. */
function fullAccessCard() {
  const toolCount = TOOLS.filter((t) => t.status !== 'paused').length;
  const card = PlanCard({
    title: 'Full Access',
    badge: 'API',
    lede: 'Unlock every browser tool, extension and the Cloud API while subscribed',
    head: 'Every tool + 1,000 API ops/month',
    lines: [`= all ${toolCount} browser tools, unlimited`, '= cancel any time'],
    price: FULL_ACCESS_PRICE_HTML,
    cta: 'Get Full Access',
    ctaHref: FULL_ACCESS_CHECKOUT_URL,
    renews: `${FULL_ACCESS_PRICE_LABEL}, renews monthly until you cancel.`,
    features: [
      `Every current and future browser tool (${toolCount} today)`,
      '1,000 Cloud API operations/month, same key',
      `${PRO_AI_CREDITS.fullaccess} Pro AI generations/month (ColouringStudio & VectorForge)`,
      'Every browser extension unlocked, same key',
      `One key on up to ${LICENSE_MACHINE_LIMIT} machines`,
      'Cancel any time from Your keys and orders',
    ],
    tone: 'amber',
  });
  const title = card.querySelector('.plan-card__title');
  title.insertAdjacentHTML('beforeend', '<span class="plan-card__badge plan-card__badge--star">★ Recommended</span>');
  return card;
}

/** Lifetime: one-off payment, replaces All Access. */
function lifetimeCard() {
  const toolCount = TOOLS.filter((t) => t.status !== 'paused').length;
  return PlanCard({
    title: 'Lifetime',
    badge: 'Pay once',
    lede: 'Everything in Full Access, paid once with no monthly bill ever again',
    head: 'Every tool forever + 1,000 API ops/mo',
    lines: [`= all ${toolCount} current & future browser tools`, '= one key for tools, extensions and API'],
    price: PRICE_HTML,
    cta: 'Get Lifetime',
    ctaHref: CHECKOUT_URL,
    renews: 'Pay once, no subscription, nothing to cancel.',
    features: [
      `Every current and future browser tool (${toolCount} today)`,
      '1,000 Cloud API operations/month, same key',
      `${PRO_AI_CREDITS.allaccess} Pro AI generations/month (ColouringStudio & VectorForge)`,
      'Every browser extension unlocked, same key (extensions do not use up a machine)',
      `One key on up to ${LICENSE_MACHINE_LIMIT} machines`,
      'Pay once: no subscription, nothing to cancel',
    ],
    tone: 'copper',
  });
}

const FAQ = [
  ['Full Access vs Lifetime — what is the difference?', `Both unlock every browser tool, every browser extension, and 1,000 Cloud API operations a month on up to ${LICENSE_MACHINE_LIMIT} machines. Full Access is ${FULL_ACCESS_PRICE_LABEL} while your subscription is active and can be cancelled any time from <a href="${MY_ORDERS_URL}">Your keys and orders</a>. Lifetime is ${PRICE_LABEL} — pay once and keep access for good, including tools added later.`],
  ['What happens to my files?', 'Core browser tools run on your own device and never upload your files. Optional AI features (ColouringStudio AI, VectorForge AI, Pack PBR AI, Icon Generator AI) and the Cloud API send only the file or prompt you submit over HTTPS to produce your result.'],
  ['How do Pro AI credits work?', `Full Access and Lifetime include ${PRO_AI_CREDITS.fullaccess} Pro AI generations per month (Individual Tool keys for ColouringStudio or VectorForge include ${PRO_AI_CREDITS.tool}/month). Credits reset on the 1st of each month, and free Workers AI modes remain available alongside them.`],
  ['How do the free downloads work?', `With Basic (free), every tool stays open and fully usable so you can test your files freely. You get ${FREE_ALLOWANCES.toolDownloads} free downloads on every browser tool, with no card and no time limit (several files saved together count once). Browser extensions have their own separate ${FREE_ALLOWANCES.extensionUses}-use free allowance, and the Cloud API Sandbox includes ${FREE_ALLOWANCES.sandboxDownloads} free sandbox downloads. After that, unlock any tool unlimited for ${TOOL_PRICE_LABEL} once, subscribe to Full Access (${FULL_ACCESS_PRICE_LABEL}), or get Lifetime (${PRICE_LABEL}). Thumbnail Maker, Merch Studio, RetopoLab and 3D Model Viewer stay free for everyone.`],
  ['Individual tool, Full Access or Lifetime?', `An Individual tool licence is ${TOOL_PRICE_LABEL} once for unlimited downloads on that tool forever (up to ${TOOL_DEVICE_LIMIT} devices). Full Access (${FULL_ACCESS_PRICE_LABEL}) unlocks every tool, extension and the Cloud API while subscribed. Lifetime (${PRICE_LABEL}) gives you the same full suite for a single one-off payment.`],
  ['Do the browser extensions need a separate payment?', `No. Both Full Access and Lifetime unlock every Asset Bench extension with the same key, and extensions don't use up any of your key's machines. Without them, each extension gives 10 free uses, then ${TOOL_PRICE_LABEL} once unlocks everything in that extension.`],
  ['How do I cancel Full Access?', `Full Access renews monthly until you cancel. You can cancel or update your card any time from <a href="${MY_ORDERS_URL}">Your keys and orders</a>. Your key stays active until the end of the billing period you've paid for.`],
  ['I bought All Access earlier — does my key still work?', 'Yes. Existing All Access keys automatically keep full Lifetime access to every current and future tool, browser extensions, and 1,000 Cloud API operations a month.'],
  ['I lost my key.', `It's printed on the receipt Stripe emailed you when you bought (search your inbox for Asset Bench). More help: <a href="${MY_ORDERS_URL}">Your keys and orders</a>.`],
];

/** Plans + "already bought" + FAQ, for a visitor without a licence. */
function buyPanel(onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'pricing-buy';

  const grid = document.createElement('div');
  grid.className = 'plan-grid';
  grid.append(...[basicCard(), singleToolCard(), fullAccessCard(), lifetimeCard()].filter(Boolean));
  grid.style.setProperty('--plans', grid.children.length);

  const extra = document.createElement('div');
  extra.className = 'panel pricing-card pricing-extra';
  extra.innerHTML = `
    <div class="pricing-discount">
      <div class="pricing-discount__art-wrap" aria-hidden="true">
        <img class="pricing-discount__art" src="/pricing/ten-percent-off.webp" alt="" loading="lazy" decoding="async" />
      </div>
      <div class="pricing-discount__content">
        <span class="pricing-discount__eyebrow">Special offer</span>
        <strong>10% off Lifetime</strong>
        <span>Use this code at checkout:</span>
        <div class="pricing-discount__code-row">
          <code>${DISCOUNT_CODE}</code>
          <button type="button" class="pricing-discount__copy" aria-label="Copy discount code ${DISCOUNT_CODE}">Copy code</button>
        </div>
        <span class="pricing-discount__status" role="status" aria-live="polite"></span>
      </div>
    </div>
    <p class="pricing-cancel">✓ Individual tool and Lifetime are one-time payments. Full Access renews monthly until you cancel.</p>
    <p class="pricing-manage-row">Lost your key, or managing a subscription? <a class="pricing-manage" href="${MY_ORDERS_URL}">Your keys and orders →</a></p>
    ${refundNoticeHtml()}
    <p class="text-secondary" style="margin-top: var(--space-5);">
      Already bought? Paste the key from your receipt email:
    </p>
  `;

  const copy = extra.querySelector('.pricing-discount__copy');
  const copyStatus = extra.querySelector('.pricing-discount__status');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(DISCOUNT_CODE);
      copyStatus.textContent = 'Code copied. Enter it at checkout.';
    } catch {
      copyStatus.textContent = 'Select the code above to copy it.';
    }
  });
  extra.appendChild(LicenseActivationForm({ onActivated: () => setTimeout(onChange, 800) }));

  const faq = document.createElement('section');
  faq.className = 'pricing-faq';
  faq.innerHTML = `<h2>Questions</h2>${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}`;

  const note = document.createElement('p');
  note.className = 'plan-note';
  note.innerHTML = `Note: core browser tools run on your own device without uploading your files; optional AI features and the Cloud API send only the file or prompt you submit. Individual tool and Lifetime are one-time payments. Full Access renews monthly until you cancel from <a href="${MY_ORDERS_URL}">Your keys and orders</a>. Checkout is handled by Stripe: pay by card, Apple Pay, Google Pay or Link${PAYPAL_ON ? ', or PayPal' : ''}.`;

  // 💳 "Payments by Stripe" (16 Nov 2026, user: "boast stripe a bit").
  const trust = document.createElement('section');
  trust.className = 'stripe-trust';
  trust.innerHTML = `<div class="stripe-trust__mark" aria-hidden="true">Stripe</div>
    <div><h3>Payments by Stripe</h3>
    <ul>
      <li>Your card details go straight to Stripe, never to us</li>
      <li>PCI DSS Level 1, the payment industry's highest security standard</li>
      <li>Card, Apple Pay, Google Pay and Link${PAYPAL_ON ? ', or PayPal' : ''}</li>
      <li>3D Secure bank checks where your bank asks for them</li>
      <li>Your key on screen straight away, and on your receipt</li>
      <li>Pay in pounds; Stripe converts other cards automatically</li>
    </ul></div>`;

  wrap.append(grid, trust, note, extra, faq);
  return wrap;
}

export async function render(container) {
  await initUses();
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';

  const license = getStoredLicense();
  const planName = activePlanName(license);

  section.classList.add('pricing-page');
  section.innerHTML = `
    <div class="pricing-page__header">
      <h1 class="pricing-page__title">${license ? `You have ${planName}` : 'Start free, or unlock everything'}</h1>
      <p class="pricing-page__sub">
        ${!license ? `Start on Basic with ${FREE_USES} free downloads on every tool, no card needed. Then unlock an Individual tool forever for ${TOOL_PRICE_LABEL}, go monthly with Full Access (${FULL_ACCESS_PRICE_LABEL}), or pay once for Lifetime (${PRICE_LABEL}).` : (license.plan === FULL_ACCESS_PRODUCT_ID ? 'Every tool, extension and the Cloud API are unlocked while your subscription is active.' : 'One payment. Every tool, for good.')}
      </p>
    </div>
  `;

  // 💳 Back from /checkout without paying, or it couldn't start (worker/stripe.js handleCheckout).
  const why = new URLSearchParams(location.search).get('checkout');
  if (why) {
    const say = { 'pick-a-tool': `Pick the tool you want, then press Unlock tool · ${TOOL_PRICE_LABEL}.`, 'unknown-plan': 'That checkout link is out of date. Pick a plan below.' }[why] ?? 'The checkout couldn\'t open just now. Please try again in a minute, or contact us.';
    section.insertAdjacentHTML('beforeend', `<p class="plan-note" role="status" style="border:1px solid var(--color-danger,#ff6b6b);border-radius:10px;padding:10px 14px">${say}</p>`);
  }

  const rerender = () => render(container);
  const card = license ? licensedPanel(license, rerender) : buyPanel(rerender);
  if (license) card.prepend(splashHero());
  section.appendChild(card);
  const sitePackKeys = getSitePackLicenses();
  if (sitePackKeys.length) section.appendChild(sitePackKeysPanel(sitePackKeys, rerender));
  const toolKeys = getToolLicenses();
  if (toolKeys.length) section.appendChild(toolKeysPanel(toolKeys, rerender));
  container.appendChild(section);
}
