import { APP_NAME } from '../../shared/config/app.js';
import { MY_ORDERS_URL, SITE_PACK_DOWNLOADS_LIMIT } from '../../shared/config/billing.js';
import { getToolById } from '../../shared/config/tools.js';
import { activateLicense } from '../../services/LicenseService.js';

/**
 * /thanks?session_id=cs_… (16 Nov 2026): where Stripe Checkout returns the buyer. Shows the licence key the Worker
 * made for this purchase (GET /api/checkout/result, worker/stripe.js), with Copy and "Use it in this browser". The
 * key is also printed on the receipt Stripe emails (worker/stripe.js handleCheckout). If the payment is still going through (e.g. a bank redirect), it checks again every 3 seconds.
 */
const PLAN_NAMES = { allaccess: 'Lifetime', fullaccess: 'Full Access', team: 'Team', tool: 'Individual tool', sitepack: 'Site Pack' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function render(container) {
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header"><div>
      <h1 class="tool-page__title">Thank you</h1>
      <p class="tool-page__description">Your ${APP_NAME} licence key</p>
    </div></div>
    <div class="panel info-page thanks-page" data-el="body"><p>Fetching your key…</p></div>`;
  section.insertAdjacentHTML('afterbegin', '<style>.thanks-key code{display:inline-block;font:700 20px/1.3 Consolas,"Cascadia Mono",monospace;letter-spacing:.04em;padding:12px 16px;border-radius:10px;background:var(--color-surface-2,rgba(255,255,255,.06));user-select:all;word-break:break-all}.thanks-actions{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}</style>');
  container.appendChild(section);
  document.title = `Thank you - your licence key | ${APP_NAME}`;
  const body = section.querySelector('[data-el="body"]');
  const id = new URLSearchParams(location.search).get('session_id');
  if (!id) {
    body.innerHTML = `<p>This page shows your key after you pay. Lost it? It's on your receipt - see <a href="${MY_ORDERS_URL}">Your keys and orders</a>.</p>`;
    return;
  }

  let tries = 0;
  const show = (r) => {
    const tool = r.tool ? getToolById(r.tool) : null;
    const dl = Number(r.downloads) || SITE_PACK_DOWNLOADS_LIMIT;
    const what = r.plan === 'tool'
      ? `unlimited downloads on ${tool?.name ?? 'your tool'} forever`
      : r.plan === 'sitepack'
        ? `${dl} site-wide downloads across every Asset Bench tool`
        : r.plan === 'team'
          ? 'Team: every tool and the Cloud API on up to 25 machines'
          : r.plan === 'fullaccess'
            ? 'Full Access: every tool, browser extensions and the Cloud API while subscribed'
            : 'Lifetime: every tool for good, plus browser extensions and the Cloud API';
    const hasApi = r.plan === 'allaccess' || r.plan === 'fullaccess' || r.plan === 'team';
    body.innerHTML = `
      <p><strong>${esc(PLAN_NAMES[r.plan] ?? r.plan)}</strong> - ${esc(what)}.</p>
      <p>Your licence key:</p>
      <p class="thanks-key"><code data-el="key">${esc(r.key)}</code></p>
      <div class="thanks-actions">
        <button type="button" class="btn btn--secondary" data-act="copy">Copy key</button>
        <button type="button" class="btn btn--primary" data-act="use">Use it in this browser</button>
      </div>
      <p class="text-secondary" data-el="note">It's also on the receipt Stripe emails you, so keep that email. It works on up to ${Number(r.limit) || 2} ${r.plan === 'team' ? 'machines' : 'devices'}; remove one from the Pricing page to move it.${hasApi ? ' It is your <a href="/docs/">Cloud API</a> key too.' : ''}</p>
      <p class="text-secondary">Lost it later? It's on your receipt - see <a href="${MY_ORDERS_URL}">Your keys and orders</a>.</p>`;
    const note = body.querySelector('[data-el="note"]');
    body.querySelector('[data-act="copy"]').addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(r.key); e.target.textContent = 'Copied ✓'; } catch { e.target.textContent = 'Select and copy it above'; }
    });
    body.querySelector('[data-act="use"]').addEventListener('click', async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Activating…';
      const res = await activateLicense(r.key, r.tool || null);
      if (res.ok) {
        e.target.textContent = r.plan === 'sitepack' ? 'Activated ✓' : 'Unlocked ✓';
        const to = r.tool ? getToolById(r.tool)?.route : '/tools';
        note.innerHTML = r.plan === 'tool'
          ? `${esc(tool?.name ?? 'Your tool')} is now unlocked unlimited in this browser. <a href="${esc(to || '/tools')}">Open ${esc(tool?.name ?? 'your tool')} →</a>`
          : r.plan === 'sitepack'
            ? `Your ${dl} site-wide downloads are ready across every tool. <a href="/tools">Go to the tools →</a>`
            : `This browser is unlocked. <a href="${esc(to || '/tools')}">${r.tool ? `Open ${esc(tool?.name ?? 'your tool')} →` : 'Go to the tools →'}</a>`;
      } else {
        e.target.disabled = false;
        e.target.textContent = 'Use it in this browser';
        note.textContent = res.error || 'That did not work - try again, or paste the key into the tool.';
      }
    });
  };
  const load = async () => {
    let r;
    try { r = await fetch(`/api/checkout/result?session_id=${encodeURIComponent(id)}`).then((x) => x.json()); } catch { r = { ok: false, error: 'Could not reach the site. Check your connection - this page will try again.' , pending: true }; }
    if (r.ok) return show(r);
    if (r.pending && tries++ < 40) {
      body.innerHTML = `<p>${esc(r.error || 'Waiting for the payment to go through…')}</p>`;
      setTimeout(load, 3000);
      return;
    }
    body.innerHTML = `<p>${esc(r.error || 'Something went wrong showing your key.')}</p><p>Your key is also printed on the receipt Stripe emails you. Not there? <a href="/contact">Contact us</a> and we'll send it.</p>`;
  };
  load();
}
