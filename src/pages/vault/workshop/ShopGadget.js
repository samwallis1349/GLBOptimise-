/**
 * Public AssetBench Shop Gadget (mounted inside the existing right-hand `.sws-paycard` slot).
 * Preserves exact 336px height & 420-495px column width beside the unchanged coming-soon robot game.
 *
 * Features:
 *  - 5 compact horizontal-scroll categories: 3D, Graphics, Logos, Printables, Bundles
 *  - 13 defined products (Bundles kept available with no invented/unfinished packages)
 *  - Optional compact AI product finder (recommends existing catalogue products only)
 *  - Independently scrollable 2-column product card grid inside the fixed gadget bounds
 *  - Compact in-gadget product detail & order overlay (never navigates away to view details)
 *  - Compact in-gadget order status & secure download tracker (for returning Stripe customers)
 */

import { CONSENT } from '../../../shared/config/buyWords.js';
import { consentBoxHtml } from '../../../shared/components/consentBox.js';
import {
  SHOP_CATEGORIES,
  SHOP_PRODUCTS,
  getShopProduct,
  getShopProductsByCategory,
  matchShopProduct,
} from '../../../shared/config/shopProducts.js';
import { payMethodsHtml } from '../../../shared/config/billing.js';

const ORDERS_STORAGE_KEY = 'assetbench_shop_orders_v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function loadSavedOrders() {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveOrderRef(entry) {
  try {
    const list = loadSavedOrders().filter((x) => x.orderId !== entry.orderId);
    list.unshift(entry);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    /* ignore storage disabled */
  }
}

const STATUS_META = {
  awaiting_payment: { label: 'Awaiting Payment', cls: 'is-wait' },
  queued_for_habitat: { label: 'Queued for Specialist Agent', cls: 'is-queue' },
  in_production: { label: 'In Production', cls: 'is-work' },
  quality_check: { label: 'Quality Check', cls: 'is-work' },
  delivered: { label: 'Ready to Download', cls: 'is-done' },
  failed: { label: 'Needs Retry', cls: 'is-err' },
};

export function mountShopGadget(payCard, { onOrderQueued } = {}) {
  if (!payCard) return () => {};

  let activeCategory = '3d';
  let activeProductId = null;
  let activeOrderRef = null;
  let aiResult = null;
  let aiBusy = false;
  let submitting = false;
  let orderError = '';
  let pollTimer = null;
  let disposed = false;

  // Live readiness map fetched from /api/shop-orders/catalog (defaults to product.defaultLiveEnabled)
  const liveMap = Object.fromEntries(SHOP_PRODUCTS.map((p) => [p.id, Boolean(p.defaultLiveEnabled)]));

  payCard.innerHTML = `
    <div class="swg" data-swg>
      <!-- Top Bar: Brand Eyebrow + Optional Orders Pill + Collapse -->
      <div class="swg__top" data-swg-top>
        <span class="swg__eyebrow">✦ ASSETBENCH SHOP · PRODUCTION</span>
        <div class="swg__top-r">
          <button type="button" class="swg__topbtn" data-swg-orders-btn hidden title="Track your shop orders">📦 Orders</button>
          <button type="button" class="swg__topbtn swg__collapse" data-swg-collapse aria-expanded="true" title="Collapse shop order menu" aria-label="Collapse shop order menu">▾</button>
        </div>
      </div>

      <!-- 5 Compact Categories (single-row horizontal scroll on narrow screens) -->
      <nav class="swg__cats" role="tablist" aria-label="Shop product categories" data-swg-cats>
        ${SHOP_CATEGORIES.map((c) => `
          <button type="button" role="tab" class="swg__cat${c.id === activeCategory ? ' is-on' : ''}" data-swg-cat="${esc(c.id)}" aria-selected="${c.id === activeCategory ? 'true' : 'false'}">
            <span class="swg__cat-ico" aria-hidden="true">${c.icon}</span>
            <span class="swg__cat-lbl">${esc(c.label)}</span>
          </button>
        `).join('')}
      </nav>

      <!-- Optional Compact AI Product Finder Bar -->
      <form class="swg__ai" data-swg-ai-form hidden>
        <input type="text" class="swg__ai-input" data-swg-ai-input placeholder="What do you need? e.g. rigged hero, tileset, logo…" maxlength="220" aria-label="AI product finder" />
        <button type="submit" class="swg__ai-go" data-swg-ai-go>Find</button>
      </form>
      <div class="swg__ai-res" data-swg-ai-res hidden></div>

      <!-- Selected Category Heading -->
      <div class="swg__head">
        <strong class="swg__head-title" data-swg-cat-heading>3D Production</strong>
        <span class="swg__head-count" data-swg-cat-count>4 products</span>
      </div>

      <!-- Independently Scrollable 2-Column Product Grid -->
      <div class="swg__grid-wrap" data-swg-grid-wrap>
        <div class="swg__grid" data-swg-grid></div>
      </div>

      <!-- Compact Product Detail & Order Overlay (100% contained inside the gadget) -->
      <div class="swg__overlay" data-swg-detail hidden role="region" aria-label="Product details"></div>

      <!-- Compact Order Status & Download Overlay (100% contained inside the gadget) -->
      <div class="swg__overlay" data-swg-order-view hidden role="region" aria-label="Order status"></div>
    </div>
  `;

  const catsEl = payCard.querySelector('[data-swg-cats]');
  const headingEl = payCard.querySelector('[data-swg-cat-heading]');
  const countEl = payCard.querySelector('[data-swg-cat-count]');
  const gridEl = payCard.querySelector('[data-swg-grid]');
  const gridWrapEl = payCard.querySelector('[data-swg-grid-wrap]');
  const detailEl = payCard.querySelector('[data-swg-detail]');
  const orderViewEl = payCard.querySelector('[data-swg-order-view]');
  const aiToggleBtn = payCard.querySelector('[data-swg-ai-toggle]');
  const aiForm = payCard.querySelector('[data-swg-ai-form]');
  const aiInput = payCard.querySelector('[data-swg-ai-input]');
  const aiGoBtn = payCard.querySelector('[data-swg-ai-go]');
  const aiResEl = payCard.querySelector('[data-swg-ai-res]');
  const ordersBtn = payCard.querySelector('[data-swg-orders-btn]');
  const swgRoot = payCard.querySelector('[data-swg]');
  const swgTop = payCard.querySelector('[data-swg-top]');
  const collapseBtn = payCard.querySelector('[data-swg-collapse]');
  const SWG_COLLAPSE_KEY = 'ab-swg-collapsed-v1';
  let swgCollapsed = false;
  try { swgCollapsed = localStorage.getItem(SWG_COLLAPSE_KEY) === '1'; } catch { swgCollapsed = false; }
  const setSwgCollapsed = (collapsed, save = true) => {
    swgCollapsed = Boolean(collapsed);
    swgRoot?.classList.toggle('is-collapsed', swgCollapsed);
    payCard.classList.toggle('is-collapsed', swgCollapsed);
    if (collapseBtn) {
      collapseBtn.setAttribute('aria-expanded', String(!swgCollapsed));
      collapseBtn.textContent = swgCollapsed ? '▸' : '▾';
      collapseBtn.title = swgCollapsed ? 'Expand shop order menu' : 'Collapse shop order menu';
      collapseBtn.setAttribute('aria-label', collapseBtn.title);
    }
    if (save) {
      try { localStorage.setItem(SWG_COLLAPSE_KEY, swgCollapsed ? '1' : '0'); } catch { /* ignore */ }
    }
  };
  setSwgCollapsed(swgCollapsed, false);
  collapseBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setSwgCollapsed(!swgCollapsed);
  });
  swgTop?.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (swgCollapsed) setSwgCollapsed(false);
  });

  function refreshOrdersButton() {
    const saved = loadSavedOrders();
    ordersBtn.hidden = saved.length === 0;
    if (saved.length) ordersBtn.textContent = `📦 Orders (${saved.length})`;
  }

  function renderAiResult() {
    if (!aiResult) {
      aiResEl.hidden = true;
      aiResEl.innerHTML = '';
      return;
    }
    aiResEl.hidden = false;
    const p = aiResult.productId ? getShopProduct(aiResult.productId) : null;
    aiResEl.innerHTML = `
      <div class="swg__ai-pill">
        <span class="swg__ai-txt">${esc(aiResult.reason)}</span>
        <div class="swg__ai-acts">
          ${p ? `<button type="button" class="swg__mini-btn is-gold" data-swg-ai-open="${esc(p.id)}">View · £${p.priceGbp}</button>` : ''}
          <button type="button" class="swg__mini-x" data-swg-ai-clear aria-label="Dismiss recommendation">×</button>
        </div>
      </div>
    `;
    aiResEl.querySelector('[data-swg-ai-open]')?.addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.swgAiOpen;
      const prod = getShopProduct(id);
      if (prod) {
        activeCategory = prod.category;
        renderCategory();
        openDetail(prod.id);
      }
    });
    aiResEl.querySelector('[data-swg-ai-clear]')?.addEventListener('click', () => {
      aiResult = null;
      renderAiResult();
    });
  }

  function renderCategory() {
    const cat = SHOP_CATEGORIES.find((c) => c.id === activeCategory) || SHOP_CATEGORIES[0];
    const items = getShopProductsByCategory(cat.id).filter((p) => liveMap[p.id] !== false);

    catsEl.querySelectorAll('[data-swg-cat]').forEach((btn) => {
      const on = btn.dataset.swgCat === cat.id;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    headingEl.textContent = `${cat.icon} ${cat.heading}`;
    countEl.textContent = cat.id === 'bundles'
      ? 'Coming later'
      : `${items.length} product${items.length === 1 ? '' : 's'}`;

    gridWrapEl.scrollTop = 0;

    if (cat.id === 'bundles') {
      gridEl.classList.add('is-empty');
      gridEl.innerHTML = `
        <div class="swg__empty">
          <strong>📦 Bundles reserved for future releases</strong>
          <p>Combined multi-product packages will appear here once tested and ready. Browse 3D, Graphics, Logos or Printables to order individual products today.</p>
        </div>
      `;
      return;
    }

    gridEl.classList.remove('is-empty');
    gridEl.innerHTML = items.map((p) => {
      const live = liveMap[p.id] !== false;
      return `
        <article class="swg__card${live ? '' : ' is-paused'}" data-swg-card="${esc(p.id)}">
          <div class="swg__card-img">
            <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" decoding="async" />
            <span class="swg__card-price">£${p.priceGbp}</span>
          </div>
          <div class="swg__card-body">
            <h3 class="swg__card-name" title="${esc(p.name)}">${esc(p.shortName)}</h3>
            <div class="swg__card-foot">
              ${live ? '' : '<span class="swg__card-eta">Testing</span>'}<!-- 4 Dec 2026: no times on the tiles (user) -->
              <button type="button" class="swg__card-btn" data-swg-open="${esc(p.id)}">${live ? 'Order' : 'View'}</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    gridEl.querySelectorAll('[data-swg-open]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDetail(btn.dataset.swgOpen);
      });
    });
    gridEl.querySelectorAll('[data-swg-card]').forEach((card) => {
      card.addEventListener('click', () => openDetail(card.dataset.swgCard));
    });
  }

  function closeDetail() {
    activeProductId = null;
    orderError = '';
    submitting = false;
    detailEl.hidden = true;
    detailEl.innerHTML = '';
  }

  function openDetail(productId) {
    const p = getShopProduct(productId);
    if (!p) return;
    activeProductId = p.id;
    orderError = '';
    submitting = false;
    orderViewEl.hidden = true;
    const live = liveMap[p.id] !== false;

    detailEl.hidden = false;
    detailEl.scrollTop = 0;
    detailEl.innerHTML = `
      <div class="swg__ov-head">
        <button type="button" class="swg__back" data-swg-back>← Back to products</button>
        <span class="swg__ov-price">£${p.priceGbp}</span>
      </div>

      <div class="swg__detail-hero">
        <img class="swg__detail-thumb" src="${esc(p.image)}" alt="${esc(p.name)}" />
        <div class="swg__detail-meta">
          <h3 class="swg__detail-title">${esc(p.name)}</h3>
          <p class="swg__detail-desc">${esc(p.description)}</p>
        </div>
      </div>

      <div class="swg__section">
        <span class="swg__lbl">Deliverables</span>
        <ul class="swg__deliv">
          ${p.deliverables.map((d) => `<li>${esc(d)}</li>`).join('')}
        </ul>
      </div>

      <form class="swg__form" data-swg-order-form>
        <label class="swg__field">
          <span>Delivery email <b>*</b></span>
          <input type="email" name="email" required placeholder="you@studio.com" autocomplete="email" />
        </label>

        ${p.fields.map((f) => `
          <label class="swg__field">
            <span>${esc(f.label)}${f.required ? ' <b>*</b>' : ''}</span>
            ${f.type === 'textarea'
              ? `<textarea name="opt_${esc(f.id)}" rows="2" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}"></textarea>`
              : f.type === 'select'
                ? `<select name="opt_${esc(f.id)}">${(f.options || []).map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`
                : `<input type="text" name="opt_${esc(f.id)}" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}" />`}
          </label>
        `).join('')}

        ${p.fileUpload ? `
          <label class="swg__field swg__field--file">
            <span>${esc(p.fileUpload.label)}${p.fileUpload.required ? ' <b>*</b>' : ' (optional)'}</span>
            <input type="file" name="file" accept="${esc(p.fileUpload.accept)}" ${p.fileUpload.required ? 'required' : ''} />
          </label>
        ` : ''}

        ${consentBoxHtml(`£${p.priceGbp} in total, once. It doesn’t renew. ${CONSENT.order}`).replace('data-consent', 'name="consent" value="yes" required data-consent')}
        <p class="swg__err" data-swg-err hidden></p>

        <div class="swg__form-foot">
          <button type="submit" class="swg__submit" data-swg-submit ${live ? '' : 'disabled'}>
            ${live ? `🔒 Pay £${p.priceGbp}` : 'Pipeline verifying — not yet open'}
          </button>
          <span class="swg__eta">${esc(p.eta)} turnaround</span>
        </div>
        ${payMethodsHtml('sws-paymethods')}
      </form>
    `;

    detailEl.querySelector('[data-swg-back]')?.addEventListener('click', closeDetail);

    const form = detailEl.querySelector('[data-swg-order-form]');
    const errEl = detailEl.querySelector('[data-swg-err]');
    const submitBtn = detailEl.querySelector('[data-swg-submit]');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitting || !live) return;
      errEl.hidden = true;
      orderError = '';

      const fd = new FormData(form);
      const email = String(fd.get('email') || '').trim();
      const opts = {};
      let brief = '';
      for (const f of p.fields) {
        const val = String(fd.get(`opt_${f.id}`) || '').trim();
        if (f.id === 'brief') brief = val;
        else if (val) opts[f.id] = val;
      }
      if (!brief && opts.headline) brief = opts.headline;
      if (!brief && opts.brandName) brief = opts.brandName;

      const file = fd.get('file');
      if (p.fileUpload?.required && (!file || typeof file === 'string' || !file.size)) {
        errEl.textContent = `Please attach: ${p.fileUpload.label}.`;
        errEl.hidden = false;
        return;
      }

      submitting = true;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Starting secure checkout…';

      try {
        const payload = new FormData();
        payload.set('productId', p.id);
        payload.set('email', email);
        payload.set('brief', brief);
        payload.set('options', JSON.stringify(opts));
        payload.set('consent', 'yes'); // the box is required, so the form isn't sent without it
        if (file && typeof file !== 'string' && file.size > 0) {
          payload.append('file', file, file.name);
        }

        const res = await fetch('/api/shop-orders/create', { method: 'POST', body: payload });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Order request failed (${res.status}).`);
        }

        saveOrderRef({
          orderId: data.orderId,
          token: data.token,
          productId: p.id,
          productName: p.name,
          priceGbp: p.priceGbp,
          createdAt: new Date().toISOString(),
        });
        refreshOrdersButton();
        onOrderQueued?.({ orderId: data.orderId, product: p });

        if (data.checkoutUrl) {
          window.location.href = data.checkoutUrl;
          return;
        }
        closeDetail();
        openOrderView({ orderId: data.orderId, token: data.token });
      } catch (err) {
        submitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = `🔒 Pay £${p.priceGbp}`;
        errEl.textContent = err.message || 'Could not start order.';
        errEl.hidden = false;
      }
    });
  }

  function closeOrderView() {
    clearTimeout(pollTimer);
    activeOrderRef = null;
    orderViewEl.hidden = true;
    orderViewEl.innerHTML = '';
  }

  async function refreshActiveOrder(sessionId = '') {
    if (!activeOrderRef || disposed) return;
    const { orderId, token } = activeOrderRef;
    try {
      const qs = new URLSearchParams({ orderId, token });
      if (sessionId) qs.set('session_id', sessionId);
      const res = await fetch(`/api/shop-orders/status?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.order) throw new Error(data.error || 'Could not load order status.');
      renderOrderBody(data.order);
      // the Robot Lair (RobotLair.js) acts the order out: BenchBots at work while it's in production, the product
      // spinning on the workbench once it's delivered
      window.dispatchEvent(new CustomEvent('ab:lair-order', { detail: { orderId, productId: data.order.productId, status: data.order.status, progress: data.order.progress, downloadUrl: data.order.downloadUrl || '' } }));
      if (['queued_for_habitat', 'in_production', 'quality_check', 'awaiting_payment'].includes(data.order.status)) {
        clearTimeout(pollTimer);
        pollTimer = setTimeout(() => refreshActiveOrder(''), 6000);
      }
    } catch (err) {
      const box = orderViewEl.querySelector('[data-swg-order-body]');
      if (box) box.innerHTML = `<p class="swg__err">${esc(err.message)}</p>`;
    }
  }

  function renderOrderBody(order) {
    const box = orderViewEl.querySelector('[data-swg-order-body]');
    if (!box) return;
    const meta = STATUS_META[order.status] || { label: order.status, cls: 'is-wait' };
    box.innerHTML = `
      <div class="swg__ord-card">
        <div class="swg__ord-row">
          <strong>${esc(order.productName)}</strong>
          <span class="swg__ord-badge ${meta.cls}">${esc(meta.label)}</span>
        </div>
        <div class="swg__ord-id">Order <code>${esc(order.orderId)}</code> · £${Number(order.priceGbp || 0).toFixed(2)}</div>
        <div class="swg__ord-bar"><i style="width:${Math.max(6, Math.min(100, Number(order.progress) || 6))}%"></i></div>
        <p class="swg__ord-stage">${esc(order.stage || 'Processing order…')}</p>
        ${order.error ? `<p class="swg__err">${esc(order.error)}</p>` : ''}
        ${order.downloadUrl ? `
          <a class="swg__submit swg__dl-btn" href="${esc(order.downloadUrl)}">⬇ Download Finished Package (.zip)</a>
        ` : ''}
        ${order.deliverables?.length ? `
          <div class="swg__section">
            <span class="swg__lbl">Included files (${order.deliverables.length})</span>
            <ul class="swg__deliv">${order.deliverables.slice(0, 8).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
          </div>
        ` : ''}
      </div>
    `;
  }

  function openOrderView(ref, sessionId = '') {
    const saved = loadSavedOrders();
    activeOrderRef = ref || saved[0] || null;
    if (!activeOrderRef) return;
    detailEl.hidden = true;
    orderViewEl.hidden = false;
    orderViewEl.scrollTop = 0;

    orderViewEl.innerHTML = `
      <div class="swg__ov-head">
        <button type="button" class="swg__back" data-swg-ord-back>← Back to products</button>
        <button type="button" class="swg__mini-btn" data-swg-ord-refresh>↻ Refresh</button>
      </div>
      ${saved.length > 1 ? `
        <div class="swg__ord-tabs">
          ${saved.slice(0, 4).map((o) => `
            <button type="button" class="swg__mini-btn${o.orderId === activeOrderRef.orderId ? ' is-gold' : ''}" data-swg-ord-pick="${esc(o.orderId)}">${esc(o.orderId.slice(-6))}</button>
          `).join('')}
        </div>
      ` : ''}
      <div data-swg-order-body><p class="swg__ord-stage">Checking live order status…</p></div>
    `;

    orderViewEl.querySelector('[data-swg-ord-back]')?.addEventListener('click', closeOrderView);
    orderViewEl.querySelector('[data-swg-ord-refresh]')?.addEventListener('click', () => refreshActiveOrder(''));
    orderViewEl.querySelectorAll('[data-swg-ord-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        const hit = loadSavedOrders().find((x) => x.orderId === b.dataset.swgOrdPick);
        if (hit) openOrderView(hit);
      });
    });

    refreshActiveOrder(sessionId);
  }

  // Category tab events
  catsEl.querySelectorAll('[data-swg-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.swgCat;
      closeDetail();
      closeOrderView();
      renderCategory();
    });
  });

  // Optional AI Product Finder events (kept null-safe when duplicate Finder toggle is removed)
  aiToggleBtn?.addEventListener('click', () => {
    aiForm.hidden = !aiForm.hidden;
    aiToggleBtn.classList.toggle('is-on', !aiForm.hidden);
    if (!aiForm.hidden) aiInput.focus();
  });

  aiForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = aiInput.value.trim();
    if (!query || aiBusy) return;
    aiBusy = true;
    aiGoBtn.disabled = true;
    aiGoBtn.textContent = '…';
    try {
      const res = await fetch('/api/shop-orders/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        aiResult = data;
      } else {
        const local = matchShopProduct(query);
        aiResult = { matched: local.matched, productId: local.product?.id ?? null, reason: local.reason };
      }
    } catch {
      const local = matchShopProduct(query);
      aiResult = { matched: local.matched, productId: local.product?.id ?? null, reason: local.reason };
    } finally {
      aiBusy = false;
      aiGoBtn.disabled = false;
      aiGoBtn.textContent = 'Find';
      renderAiResult();
    }
  });

  ordersBtn.addEventListener('click', () => openOrderView(loadSavedOrders()[0]));

  // Initial render
  renderCategory();
  refreshOrdersButton();

  // Pull live catalogue readiness flags from Worker (non-blocking)
  fetch('/api/shop-orders/catalog')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (disposed || !data?.ok || !Array.isArray(data.products)) return;
      let changed = false;
      for (const p of data.products) {
        if (typeof p.liveEnabled === 'boolean' && liveMap[p.id] !== p.liveEnabled) {
          liveMap[p.id] = p.liveEnabled;
          changed = true;
        }
      }
      if (changed && !activeProductId) renderCategory();
    })
    .catch(() => {});

  // Check if customer returned from Stripe Checkout (?order=...&token=...&session_id=...)
  try {
    const sp = new URLSearchParams(window.location.search);
    const urlOrder = sp.get('order');
    const urlToken = sp.get('token');
    const urlSession = sp.get('session_id') || '';
    if (urlOrder && urlToken) {
      const existing = loadSavedOrders().find((x) => x.orderId === urlOrder);
      const ref = existing || { orderId: urlOrder, token: urlToken, productName: 'Shop Order', createdAt: new Date().toISOString() };
      saveOrderRef(ref);
      refreshOrdersButton();
      setSwgCollapsed(false);
      openOrderView(ref, urlSession);
    }
  } catch { /* ignore */ }

  // 4 Dec 2026 (user: "the new products on the shop page top, studio paid orders"): the Studio cards at the top of
  // the Shop page (VaultPage.js) open a product's order form here - window event 'ab:studio-order' { productId }.
  const onStudioOrder = (e) => {
    const p = getShopProduct(e.detail?.productId);
    if (!p || disposed) return;
    setSwgCollapsed(false);
    if (p.category !== activeCategory) payCard.querySelector(`[data-swg-cat="${p.category}"]`)?.click();
    openDetail(p.id);
    payCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  window.addEventListener('ab:studio-order', onStudioOrder);

  return () => {
    disposed = true;
    clearTimeout(pollTimer);
    window.removeEventListener('ab:studio-order', onStudioOrder);
  };
}
