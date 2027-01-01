import { saleStickerHtml, wasPrice, wasPriceHtml } from '../../shared/components/SaleSticker.js';
import { CONSENT } from '../../shared/config/buyWords.js';
import { consentBoxHtml } from '../../shared/components/consentBox.js';
import { listedMapAngle, mapAnglePillHtml } from '../../shared/components/MapAnglePill.js';
import { ASSETS, MERCH, ANIMATION_PACKS, isModel, isNewsArtPack } from './vaultCatalog.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS, getShopProduct } from '../../shared/config/shopProducts.js';
import { payMethodsHtml } from '../../shared/config/billing.js';
import { render as renderModelPage } from './ModelPage.js';
import { versionedUrl, VAULT_ASSET_VERSION } from './modelViewer.js';
import { mountAnimationPackViewer } from './AnimationPackViewer.js';
import { addToBasket, mountBasketDrawer, openGlobalBasket } from './shopBasket.js';
import { getImagePack, imagePackPriceLabel, imagePackDescription, imagePackPreviews } from '../../shared/config/imagePacks.js';
import './vault.css';
import './workshop/shopWorkshop.css';

const ORDERS_STORAGE_KEY = 'assetbench_shop_orders_v1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (id, small = false, ver = VAULT_ASSET_VERSION) => versionedUrl(`/vault/${id}${small ? '-sm' : ''}.webp`, ver);

/** Full-width HQ product banner stretching across the top of every listing page. */
function heroBannerHtml(src, alt, { wide = false, zoomable = false, pill = '' } = {}) {
  const modeClass = wide ? ' shp-hero-banner--wide' : ' shp-hero-banner--auto';
  return `
    <figure class="shp-hero-banner${modeClass}" data-hero-banner${zoomable ? ' data-hero-zoom role="button" tabindex="0"' : ''}>
      <img class="shp-hero-banner__bg" src="${esc(src)}" alt="" aria-hidden="true" loading="eager" decoding="async" />
      <img class="shp-hero-banner__img" src="${esc(src)}" alt="${esc(alt)}" loading="eager" decoding="sync" fetchpriority="high" />${pill}
    </figure>
  `;
}

function wireHeroBanner(root) {
  const fig = root.querySelector('[data-hero-banner]');
  const im = fig?.querySelector('.shp-hero-banner__img');
  if (!fig || !im) return;
  const sync = () => {
    if (!im.naturalWidth || !im.naturalHeight) return;
    const isWide = im.naturalWidth / im.naturalHeight >= 1.18;
    fig.classList.toggle('shp-hero-banner--wide', isWide);
    fig.classList.toggle('shp-hero-banner--auto', !isWide);
  };
  if (im.complete) sync();
  else im.addEventListener('load', sync, { once: true });
}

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

      ${heroBannerHtml(masterSrc || pageSrc, item.name)}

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
          <div class="shp-tag-row">
            <span class="shp-cat-tag">🖍 Colouring Page</span>
            <span class="shp-ai-badge">AI generated</span>
          </div>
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
          <p class="shp-item__hint">Want to turn your own image into a colouring page? Open <a href="/colouring-studio">Colouring Page Maker →</a></p>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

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

/** 🗺 An isometric map listing (16 Dec 2026): free ZIP or paid pack, published from Habitat's Shop Agent. */
function renderMapPage(container, item) {
  // 📰 18 Dec 2026: news art packs use this page too, with their own words
  const art = isNewsArtPack(item);
  const unit = art ? 'image' : 'map';
  const kindLabel = art ? 'AI Art Pack' : 'Isometric Map';
  const ver = item.live || VAULT_ASSET_VERSION;
  const pic = versionedUrl(`/vault/${item.id}.webp`, ver);
  const priceNum = Number(item.price) || 0;
  const isFree = priceNum === 0;
  const priceLabel = isFree ? 'Free' : `£${priceNum.toFixed(2)}`;
  const specs = item.specs && typeof item.specs === 'object' ? Object.entries(item.specs) : [];
  // a map pack's watermarked previews, one per map (16 Dec 2026), uploaded by Habitat as gallery1..N
  const gallery = Array.isArray(item.gallery) ? item.gallery.filter((g) => /^\/vault\/[a-z0-9-]+\.webp$/.test(g)).map((g) => versionedUrl(g, ver)) : [];
  // 18 Dec 2026 (user: "put in description of every map listing its exact degree ... bold somewhere"): the measured
  // viewing angle, shown in bold under the price and in the specs
  const viewDeg = art ? '' : String(item.specs?.viewingAngle || (Number.isFinite(Number(item.angle)) ? `${Number(item.angle)}°` : ''));
  const label = (k) => ({ format: 'Format', resolution: 'Resolution', view: 'View', viewingAngle: 'Viewing angle', madeWith: 'Made with', contents: 'Contents' })[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  document.title = `${item.name} — ${kindLabel} (${priceLabel}) · Asset Bench Shop`;
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=${art ? 'images' : 'maps'}">${art ? 'AI Art Packs' : 'Maps'}</a>
        <span aria-hidden="true">›</span>
        <span>${esc(item.name)}</span>
      </nav>
      ${heroBannerHtml(pic, item.name, { wide: true, pill: `${saleStickerHtml(priceNum, wasPrice(item))}${art ? '' : mapAnglePillHtml(listedMapAngle(item))}` })}
      <div class="shp-item__grid">
        <div class="shp-item__media">
          ${isFree ? '' : `<p class="shp-map-note">🔒 Watermarked previews. You get the full high-quality ${gallery.length > 1 ? `PNGs (all ${gallery.length} ${unit}s)` : 'PNG'}, with no watermark, when you buy.</p>`}
          ${gallery.length > 1
            ? `<div class="shp-map-gallery${gallery.length >= 4 ? ' shp-map-gallery--grid' : ''}">${gallery.map((g, n) => `<figure class="shp-item__single"><img src="${esc(g)}" alt="${esc(item.name)} — ${unit} ${n + 1} of ${gallery.length} (watermarked preview)" loading="${n < 2 ? 'eager' : 'lazy'}" />${art ? '' : mapAnglePillHtml(listedMapAngle(item, n))}<figcaption>${art ? 'Image' : 'Map'} ${n + 1} of ${gallery.length}</figcaption></figure>`).join('')}</div>`
            : `<figure class="shp-item__single"><img src="${esc(pic)}" alt="${esc(item.name)}" loading="eager" />${art ? '' : mapAnglePillHtml(listedMapAngle(item))}</figure>`}
        </div>
        <aside class="shp-item__info">
          <div class="shp-tag-row">
            <span class="shp-cat-tag">${art ? '🖼 AI Art Pack' : '🗺 Isometric Map'}</span>
            <span class="shp-ai-badge">AI generated</span>
          </div>
          <h1>${esc(item.name)}</h1>
          <div class="shp-item__price">${wasPriceHtml(priceNum, wasPrice(item))}${esc(priceLabel)}${isFree ? '' : ' <small>one-off · instant download</small>'}</div>
          ${viewDeg ? `<p class="shp-map-angle">📐 Viewing angle: <strong>${esc(viewDeg)}</strong> <small>camera tilt, measured from each map · true isometric is 30°</small></p>` : ''}
          ${item.description || item.tagline ? `<p class="shp-item__desc">${esc(item.description || item.tagline)}</p>` : ''}
          <dl class="shp-item__specs">
            ${specs.map(([k, v]) => `<div><dt>${esc(label(k))}</dt><dd>${k === 'viewingAngle' || k === 'view' ? `<strong>${esc(v)}</strong>` : esc(v)}</dd></div>`).join('')}
            ${item.license ? `<div><dt>Licence</dt><dd>${esc(item.license)}</dd></div>` : ''}
            <div><dt>Delivery</dt><dd>${isFree ? 'Instant ZIP download' : 'Download straight after payment. We also email you a link to download it again'}</dd></div>
          </dl>
          ${Array.isArray(item.tags) && item.tags.length ? `<p class="shp-item__hint">${item.tags.map((t) => `#${esc(t)}`).join(' ')}</p>` : ''}
          <div class="shp-item__actions">
            ${isFree
              ? `<a class="vlt-btn vlt-btn--gold" href="${esc(item.downloadZip)}" download="${esc(item.id)}-pack.zip">⬇ Download Free Map (.zip)</a>`
              : '<button type="button" class="vlt-btn vlt-btn--gold" data-buy-now>Buy now</button>'}
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
          ${art ? '' : `
          <a class="shp-map-tool-ad" href="/model-to-iso-sprites">
            <img class="shp-map-tool-ad__thumb" src="/thumbnails/model-to-iso-sprites.webp" alt="Model to Isometric Sprites tool" loading="lazy" />
            <div class="shp-map-tool-ad__body">
              <span class="shp-map-tool-ad__kicker">Matching Tool · 30° Iso Sprites</span>
              <strong>3D to Isometric Sprites</strong>
              <p>Turn your 3D GLB/FBX characters into matching 30° isometric, pixel art &amp; chibi sprites for this map.</p>
              <span class="shp-map-tool-ad__cta">Open free in browser →</span>
            </div>
          </a>`}
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

  const basket = mountBasketDrawer(root);
  const add = () => addToBasket({
    id: item.id,
    slug: item.id,
    name: item.name,
    category: kindLabel,
    priceLabel,
    priceNum,
    image: img(item.id, true, ver),
    actionHref: isFree ? item.downloadZip : `/shop/${item.id}`,
    actionLabel: isFree ? 'Download' : 'View',
    download: isFree ? `${item.id}-pack.zip` : '',
    ...(isFree ? {} : { single: true }),
  });
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => { add(); e.currentTarget.textContent = '✓ Added to basket'; });
  root.querySelector('[data-buy-now]')?.addEventListener('click', () => { add(); openGlobalBasket(); });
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

      ${heroBannerHtml(versionedUrl(p.image), p.name)}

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

            ${consentBoxHtml(`£${p.priceGbp} in total, once. It doesn’t renew. ${CONSENT.order}`).replace('data-consent', 'name="consent" value="yes" required data-consent')}
            <p class="swg__err" data-form-err hidden></p>

            <div class="shp-item__actions">
              <button type="submit" class="vlt-btn vlt-btn--gold" data-form-submit>🔒 Pay £${p.priceGbp}</button>
              <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
            </div>
            ${payMethodsHtml('sws-paymethods')}
          </form>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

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

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      window.location.href = `/shop?order=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(data.token)}`;
    } catch (err) {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = `🔒 Pay £${p.priceGbp}`;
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

      ${heroBannerHtml(artSrc, m.name)}

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <figure class="shp-item__single">
            <img src="${esc(artSrc)}" alt="${esc(m.name)}" loading="eager" />
          </figure>
        </div>

        <aside class="shp-item__info">
          <div class="shp-tag-row">
            <span class="shp-cat-tag">👕 ${esc(m.kind || 'Merch')}</span>
            <span class="shp-ai-badge">AI generated</span>
          </div>
          <h1>${esc(m.name)}</h1>
          <div class="shp-item__price">${esc(priceLabel)}</div>
          ${m.description ? `<p class="shp-item__desc">${esc(m.description)}</p>` : `<p class="shp-item__desc">Preview this Asset Bench design on tees, hoodies, caps, totes, mugs and posters in the 3D Merch Mockup Generator.</p>`}
          <dl class="shp-item__specs">
            <div><dt>Type</dt><dd>${esc(m.kind || 'Merchandise')}</dd></div>
            <div><dt>Customiser</dt><dd>3D Merch Mockup Generator (colour, scale &amp; garment swap)</dd></div>
            ${m.vectorSvg ? `<div><dt>Artwork</dt><dd>Crisp vector SVG master</dd></div>` : ''}
          </dl>
          <div class="shp-item__actions">
            <a class="vlt-btn vlt-btn--gold" href="${esc(studioHref)}">👕 Open in Merch Mockup Generator →</a>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
        </aside>
      </div>
    </div>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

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

      ${heroBannerHtml(posterSrc, pack.name)}

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <div data-apv-mount></div>
          <div class="shp-item__box">
            <h2>All ${pack.clips.length} Included Animation Clips</h2>
            <p class="shp-item__hint" style="margin:0 0 12px">Click any animation below to preview it live on the humanoid rig above, or tap ⬇ to download that individual clip.</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;">
              ${pack.clips.map((c, idx) => {
                const ext = /\.fbx$/i.test(c.file) ? '.fbx' : '.glb';
                return `
                <div class="apv-list-card${idx === 0 ? ' is-playing' : ''}" data-clip-card="${idx}">
                  <button type="button" class="apv-list-card__play" data-clip-preview="${idx}" title="Preview ${esc(c.name)} in humanoid viewport">
                    <span class="apv-list-card__play-ico" aria-hidden="true">▶</span>
                    <span style="min-width:0"><strong style="display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</strong><small style="opacity:0.62;font-size:11px">${esc(c.group)}</small></span>
                  </button>
                  <a class="apv-list-card__dl" href="${esc(c.file)}" download="${esc(c.id)}${ext}" title="Download ${esc(c.name)} (${ext})" aria-label="Download ${esc(c.name)}">⬇</a>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>

        <aside class="shp-item__info">
          <div class="apv-pack-thumb">
            <img src="${esc(posterSrc)}" alt="${esc(pack.name)}" loading="eager" />
            <div class="apv-pack-thumb__meta">
              <strong>${esc(pack.categoryLabel || `Free Animations · ${pack.clips.length} Clips`)}</strong>
              <span>${esc(pack.rig || 'Mixamo / Standard Humanoid')}</span>
            </div>
          </div>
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
  wireHeroBanner(root);

  const clipCards = Array.from(root.querySelectorAll('[data-clip-card]'));
  const viewer = mountAnimationPackViewer(root.querySelector('[data-apv-mount]'), pack, {
    onClipChange(idx) {
      clipCards.forEach((card, i) => card.classList.toggle('is-playing', i === idx));
    },
  });

  root.querySelectorAll('[data-clip-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.clipPreview) || 0;
      viewer.selectClip(idx, { pauseAutoCycle: true });
    });
  });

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

  return () => {
    viewer.destroy();
    basket.destroy();
  };
}

function renderImagePack(container, p) {
  const priceLabel = imagePackPriceLabel(p);
  document.title = `${p.name}: ${p.count} AI Images (${priceLabel}) · Asset Bench Shop`;
  const cover = versionedUrl(p.cover, '20261213');
  const previews = imagePackPreviews(p).map((u) => versionedUrl(u, '20261213'));
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=images">AI Art Packs</a>
        <span aria-hidden="true">›</span>
        <span>${esc(p.name)}</span>
      </nav>

      ${heroBannerHtml(cover, `${p.name}: ${p.count} AI-generated images`, { wide: true })}

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <figure class="shp-item__single">
            <img src="${esc(cover)}" alt="${esc(p.name)}: ${p.count} AI-generated images" loading="eager" />
          </figure>
        </div>

        <aside class="shp-item__info">
          <div class="shp-tag-row">
            <span class="shp-cat-tag">🖼 AI Art Pack · ${p.count} images</span>
            <span class="shp-ai-badge">AI generated</span>
          </div>
          <h1>${esc(p.name)}</h1>
          <div class="shp-item__price">${esc(priceLabel)} <small>one-off · instant download</small></div>
          <p class="shp-item__desc">${esc(imagePackDescription(p))}</p>
          <dl class="shp-item__specs">
            <div><dt>Images</dt><dd>${p.count} PNG files in one ZIP</dd></div>
            <div><dt>Themes</dt><dd>${esc(p.themes.join(' · '))}</dd></div>
            <div><dt>Content</dt><dd>AI generated content · hand-checked (no logos or watermarks in ZIP)</dd></div>
            <div><dt>Licence</dt><dd>Commercial use · no reselling the images as they are</dd></div>
            <div><dt>Delivery</dt><dd>Download straight after payment. We also email you a link to download it again</dd></div>
          </dl>
          <div class="shp-item__actions">
            <button type="button" class="vlt-btn vlt-btn--gold" data-buy-now>🔒 Buy now · ${esc(priceLabel)}</button>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
        </aside>
      </div>

      <section class="shp-preview-gal" aria-label="Watermarked sample previews">
        <div class="shp-preview-gal__head">
          <div>
            <h2>Browse Sample Images <span>(${previews.length} of ${p.count})</span></h2>
            <p>Watermarked low-res previews for browsing — click any image to inspect. All ${p.count} full-resolution unwatermarked PNGs are delivered instantly in the ZIP.</p>
          </div>
          <span class="shp-preview-gal__pill">Watermarked Preview · Unwatermarked in ZIP</span>
        </div>
        <div class="shp-preview-gal__grid">
          ${previews
            .map(
              (src, i) => `
            <button type="button" class="shp-preview-card" data-preview-idx="${i}" aria-label="Preview sample ${i + 1} of ${previews.length}">
              <img src="${esc(src)}" alt="${esc(p.name)} — watermarked sample ${i + 1}" loading="lazy" decoding="async" width="640" height="360" draggable="false" />
              <span class="shp-preview-card__num">${String(i + 1).padStart(2, '0')}</span>
            </button>`
            )
            .join('')}
        </div>
      </section>
    </div>

    <dialog class="shp-preview-lb" data-preview-lb aria-label="Watermarked image preview">
      <div class="shp-preview-lb__box">
        <div class="shp-preview-lb__bar">
          <strong data-lb-label>${esc(p.name)} · Preview 01 / ${String(previews.length).padStart(2, '0')}</strong>
          <div class="shp-preview-lb__acts">
            <button type="button" class="shp-preview-lb__buy" data-lb-buy>🔒 Buy Full Pack · ${esc(priceLabel)}</button>
            <button type="button" class="shp-preview-lb__close" data-lb-close aria-label="Close preview">× Close</button>
          </div>
        </div>
        <div class="shp-preview-lb__stage">
          <button type="button" class="shp-preview-lb__nav shp-preview-lb__nav--prev" data-lb-prev aria-label="Previous image">‹</button>
          <img data-lb-img alt="" draggable="false" />
          <button type="button" class="shp-preview-lb__nav shp-preview-lb__nav--next" data-lb-next aria-label="Next image">›</button>
        </div>
        <p class="shp-preview-lb__note">Watermarked preview · Purchasing unlocks all ${p.count} clean, full-resolution PNG files in one instant ZIP download.</p>
      </div>
    </dialog>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

  const basket = mountBasketDrawer(root);
  const add = () => addToBasket({
    id: p.id,
    slug: p.id,
    name: `${p.name} (${p.count} AI images)`,
    category: 'AI Image Pack',
    priceLabel,
    priceNum: Number(p.priceGbp),
    image: cover,
    actionHref: `/shop/${p.id}`,
    actionLabel: 'View',
    single: true,
  });
  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    add();
    e.currentTarget.textContent = '✓ Added to basket';
  });
  // Buy now: puts the pack in the basket (no duplicates) and opens the basket to check out.
  root.querySelector('[data-buy-now]')?.addEventListener('click', () => {
    add();
    openGlobalBasket();
  });

  // Watermarked gallery lightbox navigation
  const lb = root.querySelector('[data-preview-lb]');
  const lbImg = root.querySelector('[data-lb-img]');
  const lbLabel = root.querySelector('[data-lb-label]');
  let activeIdx = 0;

  const showPreview = (idx) => {
    activeIdx = ((idx % previews.length) + previews.length) % previews.length;
    lbImg.src = previews[activeIdx];
    lbImg.alt = `${p.name} — watermarked sample ${activeIdx + 1}`;
    lbLabel.textContent = `${p.name} · Preview ${String(activeIdx + 1).padStart(2, '0')} / ${String(previews.length).padStart(2, '0')}`;
    if (!lb.open) lb.showModal();
  };

  root.querySelectorAll('[data-preview-idx]').forEach((btn) => {
    btn.addEventListener('click', () => showPreview(Number(btn.dataset.previewIdx) || 0));
  });
  root.querySelector('[data-lb-prev]')?.addEventListener('click', () => showPreview(activeIdx - 1));
  root.querySelector('[data-lb-next]')?.addEventListener('click', () => showPreview(activeIdx + 1));
  root.querySelector('[data-lb-close]')?.addEventListener('click', () => lb?.close());
  root.querySelector('[data-lb-buy]')?.addEventListener('click', () => {
    lb?.close();
    add();
    openGlobalBasket();
  });
  lb?.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
  lb?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); showPreview(activeIdx - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); showPreview(activeIdx + 1); }
  });
  root.querySelector('.shp-preview-gal')?.addEventListener('contextmenu', (e) => {
    if (e.target.tagName === 'IMG') e.preventDefault();
  });
  lbImg?.addEventListener('contextmenu', (e) => e.preventDefault());

  return () => basket.destroy();
}

function renderCharacterKit(container, item) {
  const priceNum = Number(item.price) || 5;
  const priceLabel = `£${priceNum.toFixed(2).replace(/\.00$/, '')}`;
  const cover = img(item.id, false, item.live || VAULT_ASSET_VERSION);
  const previews = (item.previews || [{ label: item.name, src: cover }]).map((pr) => ({
    label: pr.label,
    src: versionedUrl(pr.src, item.live || VAULT_ASSET_VERSION),
  }));
  const heroes = Array.isArray(item.heroes) ? item.heroes : [];
  const clips = Array.isArray(item.clips) ? item.clips : [];
  const s = item.specs || {};
  const unit = item.unitLabel || 'hero';
  const units = `${unit}s`;
  const kitBadge = item.kitBadge || `⚔️ 3D Character Kit · ${heroes.length || 4} Heroes`;
  const variantsHeading = item.variantsHeading || `${heroes.length || 4} Included Heroes · One Shared Rig`;
  const variantsNote = item.variantsNote || 'Every hero uses the exact same Mixamo-compatible humanoid skeleton, mesh & UV layout — swap outfits at runtime or share one Animator Controller.';

  document.title = `${item.name} (${priceLabel}) — Rigged 3D Character Pack · Asset Bench Shop`;
  const root = document.createElement('div');
  root.className = 'vlt shp-item-page';
  root.innerHTML = `
    <div class="container shp-item">
      <nav class="shp-crumbs" aria-label="Breadcrumb">
        <a href="/shop">← Shop</a>
        <span aria-hidden="true">›</span>
        <a href="/shop?tab=characters">3D Characters</a>
        <span aria-hidden="true">›</span>
        <span>${esc(item.name)}</span>
      </nav>

      ${heroBannerHtml(cover, item.name, { wide: true, zoomable: true })}

      <div class="shp-item__grid">
        <div class="shp-item__media">
          <figure class="shp-item__single" style="cursor:zoom-in" data-kit-main-wrap>
            <img src="${esc(previews[0].src)}" alt="${esc(item.name)}" loading="eager" data-kit-main-img />
          </figure>
          <div class="shp-preview-gal__grid" style="margin-top:12px;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;">
            ${previews.map((pr, idx) => `
              <button type="button" class="shp-preview-card${idx === 0 ? ' is-active' : ''}" data-kit-thumb="${idx}" aria-label="View ${esc(pr.label)}" style="aspect-ratio:16/10;">
                <img src="${esc(pr.src)}" alt="${esc(pr.label)}" loading="lazy" decoding="async" style="object-fit:contain;background:#141a24;" />
                <span class="shp-preview-card__num">${esc(pr.label.replace(/^[^—]+—\s*/i, ''))}</span>
              </button>
            `).join('')}
          </div>

          ${heroes.length ? `
            <div class="shp-item__box" style="margin-top:18px;">
              <h2>${esc(variantsHeading)}</h2>
              <p class="shp-item__hint" style="margin:0 0 12px;">${esc(variantsNote)}</p>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;">
                ${heroes.map((h) => `
                  <div style="border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:10px;overflow:hidden;background:rgba(255,255,255,0.03);">
                    <img src="${esc(versionedUrl(h.img, item.live || VAULT_ASSET_VERSION))}" alt="${esc(h.name)}" loading="lazy" style="width:100%;aspect-ratio:1;object-fit:contain;background:#141a24;display:block;" />
                    <div style="padding:8px 10px;">
                      <strong style="display:block;font-size:14px;">${esc(h.name)}</strong>
                      <small style="opacity:0.72;font-size:12px;">${esc(h.role)}</small>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="shp-item__box" style="margin-top:18px;">
            <h2>What's Inside the ${esc(item.zipSizeLabel || 'ZIP')}</h2>
            <ul class="shp-item__deliv">
              <li><span>✓</span><strong>FBX/</strong> — ${heroes.length || 4} animated FBX ${esc(units)} (textures embedded) + ${heroes.length || 4} rigged no-animation FBX files ready for Mixamo or your own clips</li>
              <li><span>✓</span><strong>GLB/</strong> — ${heroes.length || 4} single-file rigged &amp; animated glTF binaries for Godot 4, Three.js, Babylon.js &amp; web</li>
              <li><span>✓</span><strong>Textures/</strong> — 2K PBR PNG maps per ${esc(unit)} (BaseColor, Normal, Roughness, Metallic)</li>
              <li><span>✓</span><strong>Animations (${clips.length} per ${esc(unit)} · 30 fps)</strong> — ${esc(clips.join(', '))}</li>
              <li><span>✓</span><strong>Docs &amp; Licence</strong> — Quick-start guides for Unity, Unreal Engine, Godot 4, Three.js &amp; Blender + commercial LICENSE.txt</li>
            </ul>
          </div>
        </div>

        <aside class="shp-item__info">
          <div class="shp-tag-row">
            <span class="shp-cat-tag">${esc(kitBadge)}</span>
            <span class="shp-ai-badge">AI generated</span>
          </div>
          <h1>${esc(item.name)}</h1>
          <div class="shp-item__price">${esc(priceLabel)} <small>one-off · instant ${esc(item.zipSizeLabel || 'ZIP')} download</small></div>
          <p class="shp-item__desc">${esc(item.description || item.tagline)}</p>
          <dl class="shp-item__specs">
            <div><dt>Characters</dt><dd>${esc(s.characters || '4 heroes')}</dd></div>
            <div><dt>Geometry</dt><dd>${esc(s.geometry || '9,871 quad faces / hero')}</dd></div>
            <div><dt>Rig</dt><dd>${esc(s.rigDetails || 'Humanoid, Mixamo-compatible')}</dd></div>
            <div><dt>Animations</dt><dd>${clips.length} clips per ${esc(unit)} (30 fps): ${esc(clips.join(' · '))}</dd></div>
            <div><dt>Textures</dt><dd>${esc(s.textures || `2K PBR maps per ${unit}`)}</dd></div>
            <div><dt>Formats</dt><dd>${esc(s.formats || 'FBX · GLB · PNG')}</dd></div>
            <div><dt>Engines</dt><dd>${esc(s.compatibility || 'Unity, Unreal 5, Godot 4, Blender, Three.js')}</dd></div>
            <div><dt>Content</dt><dd>AI generated (AI-assisted 3D, finished by seller)</dd></div>
            <div><dt>Licence</dt><dd>${esc(s.licenceTerms || 'Commercial use · no resale')}</dd></div>
            <div><dt>Delivery</dt><dd>Download straight after payment. We also email you a link to download it again</dd></div>
          </dl>
          <div class="shp-item__actions">
            <button type="button" class="vlt-btn vlt-btn--gold" data-buy-now>🔒 Buy now · ${esc(priceLabel)}</button>
            <button type="button" class="vlt-btn vlt-btn--ghost" data-add-basket>Add to basket</button>
          </div>
          ${payMethodsHtml('sws-paymethods')}
          <p class="shp-item__hint">Want to add even more moves? Drop any ${esc(unit)}'s FBX into <a href="/fbx-retarget-animation">FBX Retarget Animation →</a> or inspect clips in <a href="/animation-inspector">GLB & FBX Animation Viewer →</a></p>
        </aside>
      </div>
    </div>

    <dialog class="shp-preview-lb" data-kit-lb aria-label="Preview gallery">
      <div class="shp-preview-lb__box">
        <div class="shp-preview-lb__bar">
          <strong data-lb-label>${esc(previews[0].label)}</strong>
          <div class="shp-preview-lb__acts">
            <button type="button" class="shp-preview-lb__buy" data-lb-buy>🔒 Buy Full Kit · ${esc(priceLabel)}</button>
            <button type="button" class="shp-preview-lb__close" data-lb-close aria-label="Close preview">× Close</button>
          </div>
        </div>
        <div class="shp-preview-lb__stage">
          <button type="button" class="shp-preview-lb__nav shp-preview-lb__nav--prev" data-lb-prev aria-label="Previous preview">‹</button>
          <img data-lb-img alt="" />
          <button type="button" class="shp-preview-lb__nav shp-preview-lb__nav--next" data-lb-next aria-label="Next preview">›</button>
        </div>
      </div>
    </dialog>
  `;
  container.appendChild(root);
  wireHeroBanner(root);

  const basket = mountBasketDrawer(root);
  const add = () => addToBasket({
    id: item.id,
    slug: item.id,
    name: item.name,
    category: '3D Character Kit',
    priceLabel,
    priceNum,
    image: img(item.id, true, item.live || VAULT_ASSET_VERSION),
    actionHref: `/shop/${encodeURIComponent(item.id)}`,
    actionLabel: `Buy · ${priceLabel}`,
    single: true,
  });

  root.querySelector('[data-add-basket]')?.addEventListener('click', (e) => {
    add();
    e.currentTarget.textContent = '✓ Added to basket';
  });
  root.querySelector('[data-buy-now]')?.addEventListener('click', () => {
    add();
    openGlobalBasket();
  });

  const mainImg = root.querySelector('[data-kit-main-img]');
  const thumbs = [...root.querySelectorAll('[data-kit-thumb]')];
  const lb = root.querySelector('[data-kit-lb]');
  const lbImg = root.querySelector('[data-lb-img]');
  const lbLabel = root.querySelector('[data-lb-label]');
  let activeIdx = 0;

  const setActive = (idx, openModal = false) => {
    activeIdx = ((idx % previews.length) + previews.length) % previews.length;
    const cur = previews[activeIdx];
    if (mainImg) { mainImg.src = cur.src; mainImg.alt = cur.label; }
    thumbs.forEach((t, i) => t.classList.toggle('is-active', i === activeIdx));
    if (lbImg) { lbImg.src = cur.src; lbImg.alt = cur.label; }
    if (lbLabel) lbLabel.textContent = `${cur.label} (${String(activeIdx + 1).padStart(2, '0')} / ${String(previews.length).padStart(2, '0')})`;
    if (openModal && lb && !lb.open) lb.showModal();
  };

  thumbs.forEach((btn) => btn.addEventListener('click', () => setActive(Number(btn.dataset.kitThumb) || 0, false)));
  root.querySelector('[data-kit-main-wrap]')?.addEventListener('click', () => setActive(activeIdx, true));
  root.querySelector('[data-hero-zoom]')?.addEventListener('click', () => setActive(0, true));
  root.querySelector('[data-hero-zoom]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActive(0, true); } });
  root.querySelector('[data-lb-prev]')?.addEventListener('click', () => setActive(activeIdx - 1, true));
  root.querySelector('[data-lb-next]')?.addEventListener('click', () => setActive(activeIdx + 1, true));
  root.querySelector('[data-lb-close]')?.addEventListener('click', () => lb?.close());
  root.querySelector('[data-lb-buy]')?.addEventListener('click', () => { lb?.close(); add(); openGlobalBasket(); });
  lb?.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });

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

  // 0b. AI Image Packs
  const imagePack = getImagePack(slug);
  if (imagePack) {
    return renderImagePack(container, imagePack);
  }

  // 0c. Multi-Hero Character Kits (private R2 ZIP packs)
  const charKit = ASSETS.find((a) => a.kind === 'character-kit' && a.id === slug && !isTestingItem(a));
  if (charKit) {
    return renderCharacterKit(container, charKit);
  }

  // 1. 3D Models (built-in or live) -> full ModelPage with specs, 3D viewer & animation buttons
  const model = ASSETS.find((a) => isModel(a) && a.id === slug && !isTestingItem(a));
  if (model) {
    return renderModelPage(container, { id: model.id });
  }

  // 1b. 🗺 Isometric maps
  const map = ASSETS.find((a) => a.cat === 'maps' && a.sub === 'maps' && a.id === slug && !isTestingItem(a) && (Number(a.price) > 0 || (Number(a.price) === 0 && a.downloadZip)));
  if (map) {
    return renderMapPage(container, map);
  }
  const newsArt = ASSETS.find((a) => isNewsArtPack(a) && a.id === slug && !isTestingItem(a) && Number(a.price) > 0);
  if (newsArt) {
    return renderMapPage(container, newsArt);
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
  wireHeroBanner(root);
  document.title = 'Product not found — Asset Bench Shop';
  return () => {};
}
