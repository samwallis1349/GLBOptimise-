/**
 * Post-Checkout Basket Thank-You & Download Hub (/basket/thanks?session_id=cs_...).
 * Verifies the Stripe Checkout Session with GET /api/basket/result, clears the basket,
 * and shows direct download links for every purchased 3D pack + free items + Studio/Merch next steps.
 */
import { clearBasket } from './shopBasket.js';
import './vault.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function render(container) {
  document.title = 'Order Confirmed — Asset Bench Shop';
  const sessionId = new URLSearchParams(location.search).get('session_id') || '';

  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container" style="max-width:760px;padding:48px 20px 80px;">
      <div data-basket-thanks style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:18px;padding:28px 26px;">
        <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#f59e0b;font-weight:700">Checkout Receipt</p>
        <h1 style="margin:0 0 12px;font-size:1.75rem">Checking your payment…</h1>
        <p style="margin:0;color:#9aa4b2">Confirming your Stripe checkout session and preparing your downloads.</p>
      </div>
    </div>
  `;
  container.replaceChildren(root);

  const box = root.querySelector('[data-basket-thanks]');

  if (!sessionId) {
    box.innerHTML = `
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#f59e0b;font-weight:700">Checkout</p>
      <h1 style="margin:0 0 12px;font-size:1.65rem">Missing payment reference</h1>
      <p style="margin:0 0 18px;color:#9aa4b2">Open the link in your order email, or get a new one from <a href="/keys">Your keys and orders</a>.</p>
      <a class="vlt-btn vlt-btn--gold" href="/shop">Back to Shop →</a>
    `;
    return () => {};
  }

  let dead = false;
  let retries = 0;

  async function poll() {
    if (dead) return;
    try {
      const res = await fetch(`/api/basket/result?session_id=${encodeURIComponent(sessionId)}`);
      const data = await res.json().catch(() => ({}));
      if (dead) return;

      if (res.status === 202 && data.pending && retries < 8) {
        retries++;
        setTimeout(poll, 2200);
        return;
      }

      if (!res.ok || !data.ok) {
        box.innerHTML = `
          <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#f87171;font-weight:700">Checkout Issue</p>
          <h1 style="margin:0 0 12px;font-size:1.65rem">${data.refunded ? 'This order was refunded' : "We couldn't verify this order yet"}</h1>
          <p style="margin:0 0 18px;color:#9aa4b2">${esc(data.error || 'Please refresh in a moment or contact support with your Stripe receipt.')}</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            ${data.refunded ? '' : '<button type="button" class="vlt-btn vlt-btn--gold" data-retry>Try again</button>'}
            <a class="vlt-btn vlt-btn--ghost" href="/shop">Back to Shop</a>
          </div>
        `;
        box.querySelector('[data-retry]')?.addEventListener('click', () => { retries = 0; poll(); });
        return;
      }

      clearBasket();
      const total = ((Number(data.totalPence) || 0) / 100).toFixed(2);
      const items = Array.isArray(data.items) ? data.items : [];

      box.innerHTML = `
        <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#34d399;font-weight:700">✓ Payment Confirmed · £${esc(total)} ${esc(data.currency || 'GBP')}</p>
        <h1 style="margin:0 0 8px;font-size:1.75rem">Thank you for your order!</h1>
        <p style="margin:0 0 22px;color:#9aa4b2">
          ${data.email ? `Receipt sent to <strong>${esc(data.email)}</strong>. ` : ''}Your downloads and next steps are ready below.${items.some((it) => it.expires) ? ' Each paid download link works for 24 hours. Open this page again for a new one, or use <a href="/keys">Your keys and orders</a>.' : ''}
        </p>

        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:22px;">
          ${items.map((it) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.09);flex-wrap:wrap;">
              <div>
                <strong style="display:block;font-size:0.95rem">${esc(it.name)}</strong>
                <small style="color:#9aa4b2">${esc(it.category || 'Item')}${it.qty > 1 ? ` × ${it.qty}` : ''} · ${it.unitPence > 0 ? `£${((it.unitPence * (it.qty || 1)) / 100).toFixed(2)}` : 'Free'}</small>
                ${it.note ? `<small style="display:block;margin-top:4px;color:#fbbf24">${esc(it.note)}</small>` : ''}
              </div>
              ${it.downloadUrl
                ? `<a class="vlt-btn vlt-btn--gold" href="${esc(it.downloadUrl)}"${it.filename ? ` download="${esc(it.filename)}"` : ''}>⬇ Download</a>`
                : it.nextHref
                  ? `<a class="vlt-btn vlt-btn--gold" href="${esc(it.nextHref)}">${esc(it.nextLabel || 'Continue →')}</a>`
                  : '<span style="color:#34d399;font-size:0.85rem;font-weight:600">✓ Confirmed</span>'}
            </div>
          `).join('')}
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a class="vlt-btn vlt-btn--ghost" href="/shop">← Continue browsing Shop</a>
        </div>
      `;
    } catch (err) {
      if (dead) return;
      box.innerHTML = `
        <h1 style="margin:0 0 10px">Connection error</h1>
        <p style="margin:0 0 18px;color:#9aa4b2">${esc(err?.message || 'Could not reach AssetBench.')}</p>
        <a class="vlt-btn vlt-btn--gold" href="/shop">Back to Shop</a>
      `;
    }
  }

  poll();
  return () => { dead = true; };
}
