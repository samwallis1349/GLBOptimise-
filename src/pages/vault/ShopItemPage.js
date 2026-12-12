import { ASSETS, MERCH, ANIMATION_PACKS, isModel } from './vaultCatalog.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS, getShopProduct } from '../../shared/config/shopProducts.js';
import { payMethodsHtml } from '../../shared/config/billing.js';
import { render as renderModelPage } from './ModelPage.js';
import { versionedUrl, VAULT_ASSET_VERSION } from './modelViewer.js';
import { addToBasket, mountBasketDrawer } from './shopBasket.js';
import './vault.css';
import './workshop/shopWorkshop.css';

const ORDERS_STORAGE_KEY = 'assetbench_shop_orders_v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (id, small = false, ver = VAULT_ASSET_VERSION) => versionedUrl(`/vault/${id}${small ? '-sm' : ''}.webp`, ver);

export function isTestingItem(item) {
  if (!item) return true;
  if (item.testing === true || item.liveEnabled === false || item.defaultLiveEnabled === false) return true;
  if (String(item.status || '').toLowerCase() === 'testing') return true;
  if (/\btesting\b/i.test(String(item.name || ''))) return true;
  if (Array.isArray(item.badges) && item.badges.some((b) => /\btesting\b/i.test(String(b)))) return true;
  if (Array.isArray(item.tags) && item.tags.some((t) => /^testing$/i.test(String(t)))) return true;
  return false;
}

function saveOrderRef(entry) {
  try {
    const prev = JSON.parse(localStorage.getItem(ORDERS_STORAGE_KEY) || '[]');
    const list = (Array.isArray(prev) ? prev : []).filter((x) => x && x.orderId !== entry.orderId);
    list.unshift(entry);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    /* storage blocked */
  }
}

function renderColouringPage(container, item) {
  const ver = item.live || VAULT_ASSET_VERSION;
  const masterSrc = item.master ? versionedUrl(item.master, ver) : '';
  const pageSrc = versionedUrl(`/vault/${item.id}.webp`, ver);
  const zipHref = item.downloadZip || `/api/vault/free-pack?id=${encodeURIComponent(item.id)}`;
  const formats = Array.isArray(item.formats) && item.formats.length ? item.formats : ['PNG', 'JPG', 'SVG', 'WebP'];

  document.title = `${item.name} — Free Colouring Page · Asset Bench`;
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=colouring">Colouring Pages</a>
        <span aria-hidden="true">›</span>
        <span>${esc(item.name)}</span>
      </nav>

      <div class="shp-item__grid">
        <div class="shp-item__media">
          ${masterSrc ? `
            <div class="shp-item__duo">
              <figure>
                <img src="${esc(masterSrc)}" alt="${esc(item.name)} — Master Coloured Copy" loading="eager" />
                <figcaption>Master Coloured Copy</figcaption>
              </figure>
              <figure>
                <img src="${esc(pageSrc)}" alt="${esc(item.name)} — Printable Colouring Page" loading="eager" />
                <figcaption>Printable B&amp;W Colouring Page</figcaption>
              </figure>
            </div>
          ` : `
            <figure class="shp-item__single">
              <img src="${esc(pageSrc)}" alt="${esc(item.name)}" loading="eager" />
            </figure>
          `}
        </div>

        <aside class="shp-item__info">
          <span class="shp-cat-tag">🖍 Colouring Page</span>
          <h1>${esc(item.name)}</h1>
          <div class="shp-item__price">Free</div>
          ${item.tagline ? `<p class="shp-item__desc">${esc(item.tagline)}</p>` : ''}
          <dl class="shp-item__specs">
            <div><dt>Included formats</dt><dd>${esc(formats.join(' · '))}</dd></div>
            <div><dt>Print ready</dt><dd>Yes — crisp high-resolution line art</dd></div>
            <div><dt>Licence</dt><dd>Free to download &amp; print</dd></div>
          </dl>
          <div class="shp-item__actions">
            <a class="vlt-btn vlt-btn--gold" href="${esc(zipHref)}" download="${esc(item.id)}-pack.zip">⬇ Download Free Pack (.zip)</a>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
          <p class="shp-item__hint">Want to turn your own image into a colouring page? Open <a href="/colouring-studio">ColouringStudio →</a></p>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);

  const basket = mountBasketDrawer(root);
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket({
      id: item.id,
      slug: item.id,
      name: item.name,
      category: 'Colouring Page',
      priceLabel: 'Free',
      priceNum: 0,
      image: img(item.id, true, ver),
      actionHref: zipHref,
      actionLabel: 'Download',
      download: `${item.id}-pack.zip`,
    });
    e.currentTarget.textContent = '✓ Added to basket';
  });

  return () => basket.destroy();
}

function renderStudioProduct(container, p) {
  const cat = SHOP_CATEGORIES.find((c) => c.id === p.category);
  document.title = `${p.name} (£${p.priceGbp}) — Asset Bench Studio`;

  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=studio">Studio Orders</a>
        <span aria-hidden="true">›</span>
        <span>${esc(p.name)}</span>
      </nav>

      <div class="shp-item__grid shp-item__grid--studio">
        <div class="shp-item__media">
          <figure class="shp-item__single">
            <img src="${esc(versionedUrl(p.image))}" alt="${esc(p.name)}" loading="eager" />
          </figure>
          <div class="shp-item__box">
            <h2>What you receive</h2>
            <ul class="shp-item__deliv">
              ${p.deliverables.map((d) => `<li><span>✓</span>${esc(d)}</li>`).join('')}
            </ul>
            <dl class="shp-item__specs">
              <div><dt>Turnaround</dt><dd>${esc(p.eta)}</dd></div>
              <div><dt>Category</dt><dd>${cat ? `${cat.icon} ${esc(cat.heading)}` : 'Studio Order'}</dd></div>
              <div><dt>Delivery</dt><dd>Direct download link &amp; order tracker</dd></div>
            </dl>
          </div>
        </div>

        <aside class="shp-item__info shp-item__order-card">
          <span class="shp-cat-tag">${cat ? `${cat.icon} Studio · ${esc(cat.label)}` : 'Studio Order'}</span>
          <h1>${esc(p.name)}</h1>
          <div class="shp-item__price">£${p.priceGbp} <small>one-off · ${esc(p.eta)}</small></div>
          <p class="shp-item__desc">${esc(p.description)}</p>

          <form class="swg__form shp-order-form" data-studio-form>
            <label class="swg__field">
              <span>Delivery email <b>*</b></span>
              <input type="email" name="email" required placeholder="you@studio.com" autocomplete="email" />
            </label>

            ${p.fields.map((f) => `
              <label class="swg__field">
                <span>${esc(f.label)}${f.required ? ' <b>*</b>' : ''}</span>
                ${f.type === 'textarea'
                  ? `<textarea name="opt_${esc(f.id)}" rows="3" ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}"></textarea>`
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

            <p class="swg__err" data-form-err hidden></p>

            <div class="shp-item__actions">
              <button type="submit" class="vlt-btn vlt-btn--gold" data-form-submit>🔒 Order · £${p.priceGbp}</button>
              <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
            </div>
            ${payMethodsHtml('sws-paymethods')}
          </form>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);

  const basket = mountBasketDrawer(root);
  const form = root.querySelector('[data-studio-form]');
  const errEl = root.querySelector('[data-form-err]');
  const submitBtn = root.querySelector('[data-form-submit]');
  let submitting = false;

  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket({
      id: p.id,
      slug: p.id,
      name: p.name,
      category: cat ? `Studio · ${cat.label}` : 'Studio Order',
      priceLabel: `£${p.priceGbp}`,
      priceNum: p.priceGbp,
      image: versionedUrl(p.image),
      actionHref: `/shop/${p.id}`,
      actionLabel: `Order · £${p.priceGbp}`,
    });
    e.currentTarget.textContent = '✓ Added to basket';
  });

  // Submits to the exact untouched /api/shop-orders/create Stripe Checkout endpoint.
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitting) return;
    errEl.hidden = true;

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

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      window.location.href = `/shop?order=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(data.token)}`;
    } catch (err) {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = `🔒 Order · £${p.priceGbp}`;
      errEl.textContent = err.message || 'Could not start order.';
      errEl.hidden = false;
    }
  });

  return () => basket.destroy();
}

function renderMerchProduct(container, m) {
  const artSrc = m.mockup ? versionedUrl(`/vault/${m.mockup}.webp`) : img(m.art);
  const studioHref = `/merch-studio?${new URLSearchParams({ art: img(m.art), name: String(m.name).slice(0, 40) })}`;
  const priceLabel = /poster|print/i.test(m.kind) ? '£12' : /sticker/i.test(m.kind) ? '£6' : '£15';
  const priceNum = /poster|print/i.test(m.kind) ? 12 : /sticker/i.test(m.kind) ? 6 : 15;

  document.title = `${m.name} — Asset Bench Merch`;
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=merch">Merch</a>
        <span aria-hidden="true">›</span>
        <span>${esc(m.name)}</span>
      </nav>

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <figure class="shp-item__single">
            <img src="${esc(artSrc)}" alt="${esc(m.name)}" loading="eager" />
          </figure>
        </div>

        <aside class="shp-item__info">
          <span class="shp-cat-tag">👕 ${esc(m.kind || 'Merch')}</span>
          <h1>${esc(m.name)}</h1>
          <div class="shp-item__price">${esc(priceLabel)}</div>
          ${m.description ? `<p class="shp-item__desc">${esc(m.description)}</p>` : `<p class="shp-item__desc">Preview this Asset Bench design on tees, hoodies, caps, totes, mugs and posters in the 3D Merch Studio.</p>`}
          <dl class="shp-item__specs">
            <div><dt>Type</dt><dd>${esc(m.kind || 'Merchandise')}</dd></div>
            <div><dt>Customiser</dt><dd>3D Merch Studio (colour, scale &amp; garment swap)</dd></div>
            ${m.vectorSvg ? `<div><dt>Artwork</dt><dd>Crisp vector SVG master</dd></div>` : ''}
          </dl>
          <div class="shp-item__actions">
            <a class="vlt-btn vlt-btn--gold" href="${esc(studioHref)}">👕 Open in Merch Studio →</a>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);

  const basket = mountBasketDrawer(root);
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket({
      id: m.id,
      slug: m.id,
      name: m.name,
      category: m.kind || 'Merch',
      priceLabel,
      priceNum,
      image: artSrc,
      actionHref: studioHref,
      actionLabel: 'Customise',
    });
    e.currentTarget.textContent = '✓ Added to basket';
  });

  return () => basket.destroy();
}

function renderAnimationPack(container, pack) {
  document.title = `${pack.name} — Free Download · Asset Bench Shop`;
  const posterSrc = versionedUrl(pack.poster);
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=animations">Animations</a>
        <span aria-hidden="true">›</span>
        <span>${esc(pack.name)}</span>
      </nav>

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <figure class="shp-item__single">
            <img src="${esc(posterSrc)}" alt="${esc(pack.name)}" loading="eager" />
          </figure>
          <div class="shp-item__box">
            <h2>All ${pack.clips.length} Included Animation Clips (.glb)</h2>
            <p class="shp-item__hint" style="margin:0 0 12px">Download the complete bundle as one ZIP, or grab any individual GLB animation clip below.</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:8px;">
              ${pack.clips.map((c) => {
                const ext = /\.fbx$/i.test(c.file) ? '.fbx' : '.glb';
                return `
                <a href="${esc(c.file)}" download="${esc(c.id)}${ext}"
                   style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.03);color:inherit;text-decoration:none;font-size:13px;">
                  <span><strong style="display:block;font-weight:600">${esc(c.name)}</strong><small style="opacity:0.62;font-size:11px">${esc(c.group)}</small></span>
                  <span aria-hidden="true" style="color:#f59e0b;font-weight:700">⬇</span>
                </a>`;
              }).join('')}
            </div>
          </div>
        </div>

        <aside class="shp-item__info">
          <span class="shp-cat-tag">🦴 Free Animations · ${pack.clips.length} Clips</span>
          <h1>${esc(pack.name)}</h1>
          <div class="shp-item__price">Free</div>
          <p class="shp-item__desc">${esc(pack.description)}</p>
          <dl class="shp-item__specs">
            <div><dt>Included clips</dt><dd>${pack.clips.length} motion-only animation files</dd></div>
            <div><dt>Rig compatibility</dt><dd>${esc(pack.rig || 'Mixamo / Standard Humanoid')}</dd></div>
            <div><dt>Engine support</dt><dd>Unity · Unreal · Godot · Blender · Three.js</dd></div>
            <div><dt>Licence</dt><dd>${esc(pack.licence || 'Free to download & use')}</dd></div>
          </dl>
          <div class="shp-item__actions">
            <a class="vlt-btn vlt-btn--gold" href="${esc(pack.downloadZip)}" download="${esc(pack.zipFilename || `${pack.id}.zip`)}">⬇ Download All ${pack.clips.length} Clips (.zip)</a>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
          <p class="shp-item__hint">Retarget these onto your own character in <a href="/fbx-retarget-animation">FBX Retarget Animation →</a> or attach weapons &amp; gear in <a href="/character-equipment-animator">Character Equipment Animator →</a></p>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);

  const basket = mountBasketDrawer(root);
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    addToBasket({
      id: pack.id,
      slug: pack.id,
      name: pack.name,
      category: 'Animations',
      priceLabel: 'Free',
      priceNum: 0,
      image: posterSrc,
      actionHref: pack.downloadZip,
      actionLabel: 'Download ZIP',
      download: pack.zipFilename || `${pack.id}.zip`,
    });
    e.currentTarget.textContent = '✓ Added to basket';
  });

  return () => basket.destroy();
}

export function render(container, params = {}) {
  const slug = String(params.slug || params.id || '').trim();
  container.innerHTML = '';

  // 0. Free Animation Packs
  const animPack = ANIMATION_PACKS.find((p) => p.id === slug);
  if (animPack) {
    return renderAnimationPack(container, animPack);
  }

  // 1. 3D Models (built-in or live) -> full ModelPage with specs, 3D viewer & animation buttons
  const model = ASSETS.find((a) => isModel(a) && a.id === slug && !isTestingItem(a));
  if (model) {
    return renderModelPage(container, { id: model.id });
  }

  // 2. Colouring Pages
  const colouring = ASSETS.find((a) => a.sub === 'colouring-pages' && a.id === slug && !isTestingItem(a));
  if (colouring) {
    return renderColouringPage(container, colouring);
  }

  // 3. Studio Orders
  const studio = getShopProduct(slug);
  if (studio && !isTestingItem(studio)) {
    return renderStudioProduct(container, studio);
  }

  // 4. Merch
  const merch = MERCH.find((m) => m.id === slug && !isTestingItem(m));
  if (merch) {
    return renderMerchProduct(container, merch);
  }

  // Not found
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <section class="container vmp-missing">
      <h1>Product not found</h1>
      <p>This item isn't currently listed in the Shop. <a href="/shop">Back to the Shop</a>.</p>
    </section>
  `;
  container.appendChild(root);
  document.title = 'Product not found — Asset Bench Shop';
  return () => {};
}
