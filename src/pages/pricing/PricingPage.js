import { planOffer } from '../../shared/config/buyWords.js';
import { consentBoxHtml, needsConsent, soldByHtml } from '../../shared/components/consentBox.js';
import { FULL_ACCESS_PRODUCT_ID, LICENSE_MACHINE_LIMIT, MY_ORDERS_URL, PAYPAL_ON, TEAM_PRODUCT_ID } from '../../shared/config/billing.js';
import { FREE_ALLOWANCES, PRO_ON_SALE, SALE } from '../../shared/config/pricing.js';
import { buyPlan, currentUser, loadUser, onAccountChange, plansOnSale } from '../../services/AccountService.js';
import { deactivateLicense, deactivateSitePackLicense, deactivateToolLicense, getSitePackLicenses, getStoredLicense, getToolLicenses } from '../../services/LicenseService.js';
import { TOOLS } from '../../shared/config/tools.js';
import { LicenseActivationForm } from '../../shared/components/LicenseActivationForm.js';
import { splashHero } from '../../shared/components/WelcomeOffer.js';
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

const EXPORTS = FREE_ALLOWANCES.exportsPerMonth;
const FREE_TOOLS = TOOLS.filter((t) => t.free && t.status !== 'paused').map((t) => t.name);
const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''));

/** A plan card whose button buys through the visitor's account instead of following a link. */
function buyCard(options) {
  const card = PlanCard({ ...options, ctaHref: '#' });
  const link = card.querySelector('.plan-card__cta');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = link.className;
  button.textContent = options.cta;
  link.replaceWith(button);
  return card;
}

const FAQ = [
  ['What counts as an export?', `Saving a file from a tool. Files saved together count as one, and saving the same file again straight away doesn’t count twice. An export that fails isn’t counted. ${listOf(FREE_TOOLS)} have no limit and never use your exports.`],
  ['When do my free exports start again?', 'On the 1st of every month. Unused ones don’t carry over.'],
  ['Do I need an account?', 'Not to open a tool, load your files or see the result. You sign in when you save, with Google or a link sent to your email. There’s no password.'],
  ['What is batch?', 'Saving several files in one go in Batch 3D Optimiser, Texture Resizer, PNG to KTX2 Converter and AI Model Optimiser. On Free you can still save them one at a time.'],
  ['Does the 7-day pass renew?', 'No. You pay once and it ends after 7 days. Buying another one adds 7 days.'],
  ...(PRO_ON_SALE ? [['How do I cancel Pro?', 'Open <a href="/account">your account</a> and choose Manage billing. Pro then works until the end of the time you’ve paid for, and you aren’t charged again.']] : []),
  ['Which browsers does it work in?', 'Current versions of Chrome, Edge, Firefox and Safari, on a computer or phone. Large models need a computer. Try your own file free before you buy.'],
  ['What isn’t included?', `${PRO_ON_SALE ? 'The pass and Pro cover' : 'The pass covers'} the tools on this website. The <a href="/docs/#plans-h">Cloud API</a>, browser extensions, <a href="/desktop">Windows editions</a>, Pro AI images, premium pipeline runs and the <a href="/shop">Shop</a> are separate.`],
  ['I already have a licence key. Does it still work?', 'Yes. Single-tool, Full Access, Lifetime and All Access keys keep everything they came with, and you don’t need to sign in to use them.'],
  ['What happens to my files?', 'The tools run on your own device and don’t upload your files. When you save, we record only the tool’s name and an export number. Optional AI features and the Cloud API do send the file or prompt you submit.'],
  ['I lost my key.', `It’s on the receipt Stripe emailed you. More help: <a href="${MY_ORDERS_URL}">Your keys and orders</a>.`],
];

/** Free, 7-day pass (and Pro once it's on sale), then "already have a key" and questions. */
function buyPanel(onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'pricing-buy';
  const status = document.createElement('p');
  status.className = 'plan-note pricing-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;
  const say = (text) => { status.textContent = text; status.hidden = !text; };

  const free = PlanCard({
    title: 'Free', lede: 'Try everything on your own files', head: `${EXPORTS} exports a month`, lines: ['shared across every tool'],
    price: '<b>£0</b>', cta: 'Start free', ctaHref: '/tools', renews: 'No card needed.', features: ['Every tool', 'Open, load and preview without an account', { text: 'Batch', off: true }],
    tone: 'plain', hidePayMethods: true, sameTab: true,
  });
  const pass = buyCard({
    title: '7-day pass', lede: 'For a project you need to finish', head: 'Unlimited exports', lines: ['for 7 days from payment'],
    price: `<b>${SALE.pass}</b> once`, cta: planOffer('pass').button, renews: ' ', features: ['Every tool', 'Batch', 'Buy again to add 7 days'], tone: PRO_ON_SALE ? 'plain' : 'amber',
  });
  const pro = buyCard({
    title: 'Pro', badge: 'Best for regular use', lede: 'For work you do all the time', head: 'Unlimited exports', lines: ['for as long as you’re subscribed'],
    price: '', cta: planOffer('pro-month').button, renews: ' ', features: ['Every tool', 'Batch', 'Cancel any time'], tone: 'amber',
  });

  const details = (card, plan, left) => {
    const o = planOffer(plan, left);
    const info = card.querySelector('.plan-card__renews');
    info.classList.add('plan-card__offer');
    card.querySelector('.plan-card__cta').before(info); // the full details come before the button that agrees to them
    info.innerHTML = `<strong>${o.price}</strong><ul class="offer-points">${o.points.map((x) => `<li>${x}</li>`).join('')}</ul>${o.consent ? consentBoxHtml(o.consent) : ''}`;
    card.querySelector('.plan-card__cta').textContent = o.button;
  };
  details(pass, 'pass');
  for (const card of [pass, pro]) card.querySelector('.plan-card__cta').insertAdjacentHTML('afterend', soldByHtml({ cancel: true }));

  const terms = document.createElement('div');
  terms.className = 'plan-card__billing';
  terms.setAttribute('role', 'group');
  terms.setAttribute('aria-label', 'Pay monthly or yearly');
  terms.innerHTML = '<button type="button" data-term="month">Monthly</button><button type="button" data-term="year">Yearly</button>';
  pro.querySelector('.plan-card__price').before(terms);

  let term = 'month';
  let sale = null; // null until the server has said what's on sale
  const founder = () => term === 'year' && Number(sale?.founderLeft) > 0;
  const paint = () => {
    const left = Number(sale?.founderLeft) || 0;
    terms.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.term === term)));
    pro.querySelector('.plan-card__price').innerHTML = term === 'month' ? `<b>${SALE.month}</b> a month` : founder() ? `<b>${SALE.founder}</b> a year <s>${SALE.year}</s>` : `<b>${SALE.year}</b> a year`;
    details(pro, term === 'month' ? 'pro-month' : 'pro-year', founder() ? left : 0);
  };
  const refresh = () => PRO_ON_SALE && plansOnSale().then((s) => { sale = s; paint(); }).catch(() => {});
  terms.addEventListener('click', (e) => { const t = e.target.closest('[data-term]')?.dataset.term; if (t) { term = t; paint(); } });
  paint();
  refresh();

  const buttons = [pass, pro].map((c) => c.querySelector('button.plan-card__cta'));
  const agreed = needsConsent(pass, buttons[0]);
  const buy = async (plan, expectFounder) => {
    buttons.forEach((b) => { b.disabled = true; });
    say('');
    try {
      if (!currentUser() && !await (await import('../../shared/components/SignInModal.js')).openSignIn({ reason: 'Sign in first, so the plan is added to your account.' })) return;
      say('Opening the checkout…');
      location.href = (await buyPlan(plan, { expectFounder, consent: plan === 'pass' && agreed() })).url;
    } catch (err) {
      say(err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : err.message);
      if (err.founderGone) refresh();
    } finally { buttons[0].disabled = !agreed(); buttons[1].disabled = false; }
  };
  buttons[0].addEventListener('click', () => buy('pass', false));
  buttons[1].addEventListener('click', () => buy(term === 'year' ? 'pro-year' : 'pro-month', founder()));

  const grid = document.createElement('div');
  grid.className = `plan-grid ${PRO_ON_SALE ? 'plan-grid--three' : 'plan-grid--two'}`;
  grid.append(free, pass, ...(PRO_ON_SALE ? [pro] : []));

  const mine = document.createElement('p');
  mine.className = 'plan-note';
  const showMine = () => {
    const plan = currentUser()?.plan;
    mine.hidden = !plan?.unlimited;
    if (plan?.unlimited) mine.innerHTML = `You have ${plan.name}. See or change it on <a href="/account">your account</a>.`;
  };
  showMine();

  const note = document.createElement('p');
  note.className = 'plan-note';
  note.innerHTML = 'The pass starts as soon as you’ve paid. See the <a href="/terms">terms</a> and <a href="/refunds">refund policy</a>.';

  const trust = document.createElement('section');
  trust.className = 'stripe-trust';
  trust.innerHTML = `<div class="stripe-trust__mark" aria-hidden="true">Stripe</div>
    <div><h3>Payments by Stripe</h3>
    <ul>
      <li>Your card details go straight to Stripe, never to us</li>
      <li>PCI DSS Level 1, the payment industry's highest security standard</li>
      <li>Card, Apple Pay, Google Pay and Link${PAYPAL_ON ? ', or PayPal' : ''}</li>
      <li>3D Secure bank checks where your bank asks for them</li>
      <li>Your plan is on your account straight away</li>
      <li>Pay in pounds; Stripe converts other cards automatically</li>
    </ul></div>`;

  const extra = document.createElement('div');
  extra.className = 'panel pricing-card pricing-extra';
  extra.innerHTML = `<p><strong>Already have a licence key?</strong> Paste it here to unlock this browser.</p>
    <p class="pricing-manage-row"><a class="pricing-manage" href="${MY_ORDERS_URL}">Your keys and orders →</a></p>`;
  extra.appendChild(LicenseActivationForm({ onActivated: () => setTimeout(onChange, 800) }));

  const faq = document.createElement('section');
  faq.className = 'pricing-faq';
  faq.innerHTML = `<h2>Questions</h2>${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}`;

  wrap.append(mine, grid, status, note, trust, extra, faq);
  const stop = onAccountChange(showMine);
  loadUser().then(showMine);
  return { wrap, stop };
}

export async function render(container) {
  let stop = () => {};
  const draw = () => {
    stop();
    stop = () => {};
    container.innerHTML = '';
    const license = getStoredLicense();
    const section = document.createElement('section');
    section.className = 'section container pricing-page';
    section.innerHTML = `
      <div class="pricing-page__header">
        <h1 class="pricing-page__title">${license ? `You have ${activePlanName(license)}` : 'Make your 3D assets game-ready.'}</h1>
        <p class="pricing-page__sub">${license ? 'Your key unlocks every tool in this browser.' : `Try every tool free. Get ${EXPORTS} exports a month, no card needed.`}</p>
      </div>`;
    const why = new URLSearchParams(location.search).get('checkout');
    if (why === 'ended' || why === 'monthly-paused') {
      section.insertAdjacentHTML('beforeend', '<p class="plan-note pricing-status" role="status">That plan isn’t on sale any more, and nothing has been charged. Keys already bought keep working.</p>');
    } else if (why) {
      section.insertAdjacentHTML('beforeend', '<p class="plan-note pricing-status" role="status">That checkout couldn’t be opened. Please try again below, or contact us if it keeps happening.</p>');
    }
    if (license) {
      const card = licensedPanel(license, draw);
      card.prepend(splashHero());
      section.appendChild(card);
    } else {
      const panel = buyPanel(draw);
      stop = panel.stop;
      section.appendChild(panel.wrap);
    }
    const sitePackKeys = getSitePackLicenses();
    if (sitePackKeys.length) section.appendChild(sitePackKeysPanel(sitePackKeys, draw));
    const toolKeys = getToolLicenses();
    if (toolKeys.length) section.appendChild(toolKeysPanel(toolKeys, draw));
    container.appendChild(section);
  };
  draw();
  return () => stop();
}
