import { APP_NAME } from '../../shared/config/app.js';
import { PRICE_LABEL, SITE_PACK_PRICE_LABEL } from '../../shared/config/billing.js';
import { CONSENT } from '../../shared/config/buyWords.js';
import { DESKTOP_PRICE_LABEL } from '../../shared/config/desktopCatalog.js';
import { TOOL_PRICE_LABEL } from '../../shared/config/toolProducts.js';
import { getLibraryPack } from '../../shared/config/libraryPacks.js';
import { getToolById } from '../../shared/config/tools.js';
import { consentBoxHtml, needsConsent, soldByHtml } from '../../shared/components/consentBox.js';
import { ASSETS } from '../vault/vaultCatalog.js';
import { plansOnSale } from '../../services/AccountService.js';
import { loadLiveListings, PACK_PRICE } from '../vault/liveListings.js';

/**
 * /buy: the last look before paying (26 Dec 2026). Every /checkout link, including those in the published browser
 * extensions, lands here first, so the price, what renews and the tick box are always seen. ?plan=&tool= for keys and
 * subscriptions (POST /checkout), ?pack= for one £3 pack (the basket's checkout).
 */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const once = (label) => label.replace(/ once$/, '');

function planItem(plan, tool, fromExtension) {
  const name = getToolById(tool)?.name ?? tool;
  const key = (title, price, points) => ({ title, price: once(price), points: [...points, 'It doesn’t renew, so there’s nothing to cancel.'], consent: CONSENT.key });
  switch (plan) {
    case 'tool': case 'single_tool': return key(fromExtension ? `${name}: browser extension` : name, TOOL_PRICE_LABEL, ['One licence key, unlimited use, on up to 2 devices.']);
    case 'desktop': case 'windows': case 'desktop_edition': return key(`${name}: Windows Desktop Edition`, DESKTOP_PRICE_LABEL, ['One licence key, on up to 2 Windows PCs.', 'Works offline once it’s activated.']);
    case 'allaccess': case 'lifetime': return key('Lifetime', PRICE_LABEL, ['One licence key for every tool, on up to 3 devices.']);
    case 'sitepack': return key('Site Pack', SITE_PACK_PRICE_LABEL, ['100 downloads to use across every tool.']);
    default: return null;
  }
}

export async function render(container) {
  document.title = `Check your order | ${APP_NAME}`;
  const params = new URLSearchParams(location.search);
  const pack = params.get('pack');
  const library = pack ? getLibraryPack(pack) : null; // a pack from the Assets pages
  if (pack && !library) await loadLiveListings();
  const asset = library ? library : pack ? ASSETS.find((a) => a.id === pack) : null;
  const wanted = (params.get('plan') || '').toLowerCase();
  const fromExtension = params.get('from') === 'extension';
  // the server refuses these too once the pass is on sale (worker/stripe.js)
  const ended = !asset && !/desktop|windows/.test(wanted) && !(fromExtension && /tool/.test(wanted)) && (await plansOnSale().catch(() => null))?.on;
  const item = ended ? null : asset
    ? { title: asset.name, price: `£${Number(asset.price ?? PACK_PRICE).toFixed(2)}`, points: ['The full pack, as a ZIP to download.', 'It doesn’t renew.'], consent: CONSENT.download }
    : planItem(wanted, params.get('tool'), fromExtension);

  const section = document.createElement('section');
  section.className = 'section container';
  container.replaceChildren(section);
  const head = '<div class="tool-page__header"><div><h1 class="tool-page__title">Check your order</h1></div></div>';
  if (!item) {
    section.innerHTML = `${head}<div class="panel info-page"><p>That isn’t on sale any more. Keys already bought keep working. See <a href="/pricing">plans</a> or the <a href="/shop">Shop</a>.</p></div>`;
    return;
  }
  section.innerHTML = `${head}<div class="panel info-page" style="max-width:560px;display:grid;gap:14px">
    <h2 style="margin:0">${esc(item.title)}</h2>
    <p style="margin:0"><b>${esc(item.price)} in total, once.</b></p>
    <ul class="offer-points">${item.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    ${item.consent ? consentBoxHtml(item.consent) : ''}
    <button type="button" class="btn btn--primary" data-pay style="min-height:48px;justify-content:center">Pay ${esc(item.price)}</button>
    ${soldByHtml()}
    <p data-msg role="status" aria-live="polite" style="margin:0"></p>
    <p class="text-secondary" style="margin:0">You pay on Stripe’s secure page. No account needed. See the <a href="/terms">terms</a> and <a href="/refunds">refund policy</a>.</p>
  </div>`;
  const btn = section.querySelector('[data-pay]');
  const msg = section.querySelector('[data-msg]');
  const agreed = needsConsent(section, btn);
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    msg.textContent = 'Opening the checkout…';
    try {
      const [url, body] = asset
        ? ['/api/basket/checkout', { items: [{ id: asset.id }], digitalConsent: agreed() }]
        : [`/checkout${location.search}`, { consent: agreed() }];
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const r = await res.json().catch(() => ({}));
      if (!r.ok || !r.url) throw new Error(r.error || 'The checkout can’t be opened right now. Please try again.');
      location.href = r.url;
    } catch (err) {
      msg.textContent = err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : err.message;
      btn.disabled = false;
    }
  });
}
