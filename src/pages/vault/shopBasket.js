/**
 * Full-featured Shop Basket & Multi-Item Stripe Checkout Drawer for Asset Bench.
 * Persists items in localStorage, supports qty +/- steppers, free-item instant downloads,
 * and unified multi-item Stripe Checkout via POST /api/basket/checkout.
 */
import { CONSENT } from '../../shared/config/buyWords.js';
import { soldByHtml } from '../../shared/components/consentBox.js';
import { ASSETS, MERCH } from './vaultCatalog.js';

const STORAGE_KEY = 'ab_shop_basket_v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** A map saved in the basket before its price changed shows the price that will be charged now. */
function atTodaysPrice(item) {
  const price = Number(ASSETS.find((a) => a.id === item.id && a.cat === 'maps')?.price);
  return price > 0 && price !== Number(item.priceNum) ? { ...item, priceNum: price, priceLabel: `£${price.toFixed(2)}` } : item;
}

export function loadBasket() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && x.id && x.name).map(atTodaysPrice) : [];
  } catch {
    return [];
  }
}

function saveBasket(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new CustomEvent('ab:basket-change', { detail: { items } }));
}

export function addToBasket(item) {
  if (!item?.id) return loadBasket();
  const items = loadBasket();
  const idx = items.findIndex((x) => x.id === item.id);
  const isFree = (Number(item.priceNum) || 0) === 0;
  // single: a digital download sold once per order (AI Image Packs) - adding it again never raises the quantity
  if (idx >= 0) {
    items[idx] = {
      ...items[idx],
      ...item,
      qty: isFree || item.single ? 1 : Math.min(20, (Number(items[idx].qty) || 1) + 1),
    };
  } else {
    items.unshift({
      id: item.id,
      slug: item.slug || item.id,
      name: item.name,
      category: item.category || '',
      priceLabel: item.priceLabel || 'Free',
      priceNum: Number(item.priceNum) || 0,
      image: item.image || item.poster || '',
      actionHref: item.actionHref || `/shop/${item.slug || item.id}`,
      actionLabel: item.actionLabel || 'Open',
      download: item.download || '',
      single: Boolean(item.single),
      qty: 1,
    });
  }
  saveBasket(items);
  return items;
}

export function updateBasketQty(id, delta) {
  const items = loadBasket();
  const idx = items.findIndex((x) => x.id === id);
  if (idx < 0) return items;
  if (items[idx].single && delta > 0) return items;
  const next = (Number(items[idx].qty) || 1) + delta;
  if (next <= 0) items.splice(idx, 1);
  else items[idx] = { ...items[idx], qty: Math.min(20, next) };
  saveBasket(items);
  return items;
}

export function removeFromBasket(id) {
  const items = loadBasket().filter((x) => x.id !== id);
  saveBasket(items);
  return items;
}

export function clearBasket() {
  saveBasket([]);
}

export function basketCount(items = loadBasket()) {
  return items.reduce((sum, x) => sum + (Number(x.qty) || 1), 0);
}

let stylesInjected = false;
function ensureBasketStyles() {
  if (stylesInjected || document.getElementById('ab-basket-styles')) return;
  stylesInjected = true;
  const st = document.createElement('style');
  st.id = 'ab-basket-styles';
  st.textContent = `
    .shp-basket-dlg {
      padding: 0; border: none; background: transparent; max-width: none; max-height: none;
      width: 100%; height: 100%; margin: 0; color: var(--text-primary, #f5f7fa);
    }
    .shp-basket-dlg::backdrop { background: rgba(5, 7, 12, 0.72); backdrop-filter: blur(6px); }
    .shp-basket-dlg[open] { display: flex; justify-content: flex-end; }
    .shp-basket {
      width: min(460px, 100vw); height: 100%; display: flex; flex-direction: column;
      background: var(--bg-surface, #12151e); border-left: 1px solid var(--border-subtle, rgba(255,255,255,0.12));
      box-shadow: -20px 0 60px rgba(0, 0, 0, 0.55);
    }
    .shp-basket__head {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 18px 20px; border-bottom: 1px solid rgba(255,255,255,0.08);
    }
    .shp-basket__head h2 { margin: 2px 0 0; font-size: 1.15rem; font-weight: 700; }
    .shp-basket__eyebrow {
      margin: 0; font-size: 0.72rem; letter-spacing: 0.09em; text-transform: uppercase;
      color: var(--accent, #f59e0b); font-weight: 700;
    }
    .shp-basket__close {
      width: 34px; height: 34px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14);
      background: rgba(255,255,255,0.04); color: inherit; font-size: 1.25rem; line-height: 1;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
    }
    .shp-basket__close:hover { background: rgba(255,255,255,0.1); }
    .shp-basket__body {
      flex: 1 1 auto; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 12px;
    }
    .shp-basket__empty {
      margin: 28px 0; text-align: center; color: var(--text-secondary, #9aa4b2); font-size: 0.92rem; line-height: 1.55;
    }
    .shp-basket__item {
      display: grid; grid-template-columns: 58px 1fr auto; gap: 12px; align-items: center;
      padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.03);
      border: 1px solid rgba(255,255,255,0.08);
    }
    .shp-basket__item img {
      width: 58px; height: 58px; object-fit: cover; border-radius: 8px; background: rgba(0,0,0,0.3);
    }
    .shp-basket__meta { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .shp-basket__meta strong {
      font-size: 0.9rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .shp-basket__meta span { font-size: 0.78rem; color: var(--text-secondary, #9aa4b2); }
    .shp-basket__meta b { color: var(--accent, #f59e0b); font-weight: 700; }
    .shp-basket__controls { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
    .shp-basket__qty {
      display: inline-flex; align-items: center; border: 1px solid rgba(255,255,255,0.14);
      border-radius: 8px; overflow: hidden; background: rgba(0,0,0,0.22);
    }
    .shp-basket__qty button {
      width: 24px; height: 24px; border: none; background: transparent; color: inherit;
      cursor: pointer; font-weight: 700; font-size: 0.85rem;
    }
    .shp-basket__qty button:hover { background: rgba(255,255,255,0.09); }
    .shp-basket__qty span { min-width: 22px; text-align: center; font-size: 0.78rem; font-weight: 600; }
    .shp-basket__acts { display: flex; align-items: center; gap: 6px; }
    .shp-basket__dl {
      padding: 5px 9px; border-radius: 8px; font-size: 0.75rem; font-weight: 600; text-decoration: none;
      border: 1px solid rgba(245, 158, 11, 0.45); color: #fbbf24; background: rgba(245, 158, 11, 0.1);
    }
    .shp-basket__rm {
      width: 28px; height: 28px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
      background: transparent; color: var(--text-secondary, #9aa4b2); cursor: pointer; font-size: 1rem;
    }
    .shp-basket__rm:hover { color: #f87171; border-color: rgba(248, 113, 113, 0.45); }
    .shp-basket__foot {
      padding: 16px 20px 20px; border-top: 1px solid rgba(255,255,255,0.09);
      background: rgba(0,0,0,0.22); display: flex; flex-direction: column; align-items: stretch; gap: 11px;
    }
    .shp-basket__rows { width: 100%; display: flex; flex-direction: column; gap: 6px; font-size: 0.85rem; }
    .shp-basket__row { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; color: var(--text-secondary, #9aa4b2); }
    .shp-basket__total {
      width: 100%; display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
      padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.08);
      font-size: 0.98rem; font-weight: 600;
    }
    .shp-basket__total strong { font-size: 1.25rem; color: var(--accent, #f59e0b); }
    .shp-basket__email {
      width: 100%; box-sizing: border-box; padding: 9px 11px; border-radius: 9px;
      border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.04);
      color: inherit; font-size: 0.85rem;
    }
    .shp-basket__email:focus { outline: none; border-color: var(--accent, #f59e0b); }
    .shp-basket__checkout {
      width: 100%; padding: 12px 16px; border-radius: 11px; border: none; cursor: pointer;
      background: linear-gradient(135deg, var(--accent, #f59e0b), #ea580c);
      color: #0b0d13; font-weight: 800; font-size: 0.95rem; letter-spacing: 0.01em;
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      transition: transform 0.12s ease, opacity 0.15s ease;
    }
    .shp-basket__checkout:hover:not(:disabled) { transform: translateY(-1px); }
    .shp-basket__checkout:disabled { opacity: 0.65; cursor: wait; }
    .shp-basket__sub-acts { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
    .shp-basket__ghost {
      padding: 8px 12px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14);
      background: transparent; color: var(--text-secondary, #cbd5e1); font-size: 0.8rem;
      font-weight: 600; cursor: pointer; text-decoration: none;
    }
    .shp-basket__ghost:hover { background: rgba(255,255,255,0.07); color: #fff; }
    .shp-basket__msg {
      margin: 0; font-size: 0.8rem; padding: 8px 10px; border-radius: 8px;
      background: rgba(248, 113, 113, 0.14); color: #fca5a5; border: 1px solid rgba(248, 113, 113, 0.3);
    }
    .shp-basket__msg.is-ok {
      background: rgba(52, 211, 153, 0.14); color: #6ee7b7; border-color: rgba(52, 211, 153, 0.3);
    }
    .shp-basket__trust {
      margin: 0; font-size: 0.72rem; text-align: center; color: var(--text-secondary, #8b95a5);
    }
  `;
  document.head.appendChild(st);
}

/** Trigger clean browser downloads for all free items in the basket. */
function downloadFreeItems(items) {
  const free = items.filter((x) => (Number(x.priceNum) || 0) === 0 && x.actionHref);
  free.forEach((item, idx) => {
    setTimeout(() => {
      const a = document.createElement('a');
      a.href = item.actionHref;
      if (item.download) a.download = item.download;
      else a.target = '_blank';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, idx * 350);
  });
  return free.length;
}

let globalDrawer = null;

function ensureGlobalDrawer() {
  if (globalDrawer && globalDrawer.el?.isConnected) return globalDrawer;
  globalDrawer = createBasketDrawer(document.body);
  return globalDrawer;
}

/**
 * Mounts/attaches to the single shared slide-over checkout basket dialog and syncs all `[data-basket-count]` badges.
 * Keeping one shared instance ensures the Header Basket button and Shop Basket button always open the exact same drawer.
 */
export function mountBasketDrawer() {
  const drawer = ensureGlobalDrawer();
  drawer.sync();
  return {
    open: () => drawer.open(),
    destroy: () => {},
  };
}

/** Opens the shared global checkout basket from anywhere in the app (e.g. Header). */
export function openGlobalBasket() {
  ensureGlobalDrawer().open();
}

function createBasketDrawer(root) {
  ensureBasketStyles();
  const dialog = document.createElement('dialog');
  dialog.className = 'shp-basket-dlg';
  dialog.setAttribute('aria-label', 'Your AssetBench Checkout Basket');
  dialog.innerHTML = `
    <div class="shp-basket">
      <header class="shp-basket__head">
        <div>
          <p class="shp-basket__eyebrow">Checkout Basket</p>
          <h2>Your items</h2>
        </div>
        <button type="button" class="shp-basket__close" data-basket-close aria-label="Close basket">×</button>
      </header>
      <div class="shp-basket__body" data-basket-list></div>
      <footer class="shp-basket__foot" data-basket-foot></footer>
    </div>
  `;
  root.appendChild(dialog);

  const listEl = dialog.querySelector('[data-basket-list]');
  const footEl = dialog.querySelector('[data-basket-foot]');
  let savedEmail = '';
  try { savedEmail = localStorage.getItem('ab_basket_email_v1') || ''; } catch {}
  let statusMsg = null;
  let checkingOut = false;
  let digitalConsent = false;

  const syncAllBadges = (count) => {
    document.querySelectorAll('[data-basket-count]').forEach((el) => {
      el.textContent = String(count);
      el.hidden = count === 0;
    });
  };

  const render = () => {
    const items = loadBasket();
    const count = basketCount(items);
    syncAllBadges(count);

    if (!items.length) {
      listEl.innerHTML = `
        <div class="shp-basket__empty">
          <p style="font-size:1.8rem;margin:0 0 8px">🛒</p>
          <p style="margin:0 0 12px">Your checkout basket is empty.<br>Add 3D models, AI image packs, free animations, colouring pages, Studio orders, or merch from the Shop.</p>
          <a class="shp-basket__ghost" href="/shop" data-basket-close>Browse Shop →</a>
        </div>
      `;
      footEl.innerHTML = '';
      return;
    }

    const paidItems = items.filter((x) => (Number(x.priceNum) || 0) > 0);
    const freeItems = items.filter((x) => (Number(x.priceNum) || 0) === 0);
    const total = paidItems.reduce((s, x) => s + (Number(x.priceNum) || 0) * (Number(x.qty) || 1), 0);

    listEl.innerHTML = items.map((item) => {
      const priceNum = Number(item.priceNum) || 0;
      const qty = Number(item.qty) || 1;
      const linePrice = priceNum > 0 ? `£${(priceNum * qty).toFixed(2)}` : 'Free';
      return `
        <div class="shp-basket__item" data-basket-item="${esc(item.id)}">
          ${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" width="58" height="58" />` : '<div style="width:58px;height:58px;border-radius:8px;background:rgba(255,255,255,0.06)"></div>'}
          <div class="shp-basket__meta">
            <strong title="${esc(item.name)}">${esc(item.name)}</strong>
            <span>${esc(item.category)} · <b>${linePrice}</b></span>
            <div class="shp-basket__controls">
              ${priceNum > 0 && item.single ? `
                <span>Instant download after payment</span>
              ` : priceNum > 0 ? `
                <div class="shp-basket__qty" aria-label="Quantity">
                  <button type="button" data-basket-dec="${esc(item.id)}" aria-label="Decrease quantity">−</button>
                  <span>${qty}</span>
                  <button type="button" data-basket-inc="${esc(item.id)}" aria-label="Increase quantity">+</button>
                </div>
              ` : `
                <a class="shp-basket__dl" href="${esc(item.actionHref)}"${item.download ? ` download="${esc(item.download)}"` : ''}>⬇ Free download</a>
              `}
            </div>
          </div>
          <div class="shp-basket__acts">
            <button type="button" class="shp-basket__rm" data-basket-rm="${esc(item.id)}" aria-label="Remove ${esc(item.name)}">×</button>
          </div>
        </div>
      `;
    }).join('');

    const merchIds = new Set(MERCH.map((m) => m.id));
    const hasDigital = paidItems.some((x) => !merchIds.has(x.id));
    footEl.innerHTML = `
      ${statusMsg ? `<p class="shp-basket__msg${statusMsg.ok ? ' is-ok' : ''}">${esc(statusMsg.text)}</p>` : ''}
      <div class="shp-basket__rows">
        ${freeItems.length ? `<div class="shp-basket__row"><span>Free downloads (${freeItems.length})</span><span>£0.00</span></div>` : ''}
        ${paidItems.length ? `<div class="shp-basket__row"><span>Paid items (${paidItems.reduce((s, x) => s + (Number(x.qty) || 1), 0)})</span><span>£${total.toFixed(2)}</span></div>` : ''}
      </div>
      <div class="shp-basket__total">
        <span>Total</span>
        <strong>${total > 0 ? `£${total.toFixed(2)}` : 'Free'}</strong>
      </div>
      ${paidItems.length ? `
        <input type="email" class="shp-basket__email" data-basket-email placeholder="Receipt &amp; download email (optional)" value="${esc(savedEmail)}" autocomplete="email" />
        ${hasDigital ? `
        <label class="shp-basket__consent" style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:1.4;margin:10px 0 4px;cursor:pointer">
          <input type="checkbox" data-basket-consent ${digitalConsent ? 'checked' : ''} style="margin-top:2px;flex:none" />
          <span>£${total.toFixed(2)} in total, once. It doesn’t renew. ${CONSENT.download} <a href="/refunds" target="_blank" rel="noopener">Refund policy</a></span>
        </label>` : ''}
        <button type="button" class="shp-basket__checkout" data-basket-checkout ${checkingOut || (hasDigital && !digitalConsent) ? 'disabled' : ''}>
          ${checkingOut ? 'Starting Stripe Checkout…' : `🔒 Pay £${total.toFixed(2)}`}
        </button>
        ${soldByHtml()}
      ` : `
        <button type="button" class="shp-basket__checkout" data-basket-download-free>
          ⬇ Download All ${freeItems.length} Free Item${freeItems.length === 1 ? '' : 's'}
        </button>
      `}
      <div class="shp-basket__sub-acts">
        ${paidItems.length && freeItems.length ? `<button type="button" class="shp-basket__ghost" data-basket-download-free>⬇ Download ${freeItems.length} free now</button>` : '<span></span>'}
        <button type="button" class="shp-basket__ghost" data-basket-clear>Clear basket</button>
      </div>
      <p class="shp-basket__trust">${paidItems.length ? 'Visa · Mastercard · Apple Pay · Google Pay · Secured by Stripe' : 'Instant browser downloads · No card needed'}</p>
    `;
  };

  async function runCheckout() {
    if (checkingOut) return;
    const items = loadBasket();
    if (!items.length) return;
    const emailInput = footEl.querySelector('[data-basket-email]');
    if (emailInput) {
      savedEmail = emailInput.value.trim();
      try { localStorage.setItem('ab_basket_email_v1', savedEmail); } catch {}
    }
    checkingOut = true;
    statusMsg = null;
    render();
    try {
      const res = await fetch('/api/basket/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: savedEmail,
          digitalConsent,
          items: items.map((x) => ({ id: x.id, qty: x.qty || 1 })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Checkout could not start (${res.status})`);
      }
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      if (data.freeOnly) {
        const n = downloadFreeItems(items);
        statusMsg = { ok: true, text: `Started ${n} free download${n === 1 ? '' : 's'}.` };
      }
    } catch (err) {
      statusMsg = { ok: false, text: err?.message || 'Could not start checkout. Please try again.' };
    } finally {
      checkingOut = false;
      render();
    }
  }

  dialog.addEventListener('change', (e) => {
    const box = e.target.closest && e.target.closest('[data-basket-consent]');
    if (!box) return;
    digitalConsent = box.checked;
    const btn = footEl.querySelector('[data-basket-checkout]');
    if (btn && !checkingOut) btn.disabled = !digitalConsent;
  });

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-basket-close]')) {
      dialog.close();
      return;
    }
    const dec = e.target.closest('[data-basket-dec]');
    if (dec) {
      statusMsg = null;
      updateBasketQty(dec.dataset.basketDec, -1);
      return;
    }
    const inc = e.target.closest('[data-basket-inc]');
    if (inc) {
      statusMsg = null;
      updateBasketQty(inc.dataset.basketInc, 1);
      return;
    }
    const rm = e.target.closest('[data-basket-rm]');
    if (rm) {
      statusMsg = null;
      removeFromBasket(rm.dataset.basketRm);
      return;
    }
    if (e.target.closest('[data-basket-clear]')) {
      statusMsg = null;
      clearBasket();
      return;
    }
    if (e.target.closest('[data-basket-checkout]')) {
      runCheckout();
      return;
    }
    if (e.target.closest('[data-basket-download-free]')) {
      const n = downloadFreeItems(loadBasket());
      statusMsg = { ok: true, text: `Started ${n} free download${n === 1 ? '' : 's'}.` };
      render();
    }
  });

  const onChange = () => render();
  window.addEventListener('ab:basket-change', onChange);
  render();

  return {
    el: dialog,
    sync: () => render(),
    open: () => {
      statusMsg = null;
      render();
      if (!dialog.open) dialog.showModal();
    },
    destroy: () => {
      window.removeEventListener('ab:basket-change', onChange);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
