import { saleStickerHtml, wasPrice, wasPriceHtml } from '../../shared/components/SaleSticker.js';
import { listedMapAngle, mapAnglePillHtml } from '../../shared/components/MapAnglePill.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS } from '../../shared/config/shopProducts.js';
import { IMAGE_PACKS, imagePackPriceLabel } from '../../shared/config/imagePacks.js';
import {
  DESKTOP_EDITIONS,
  DESKTOP_PRICE_GBP,
  DESKTOP_PRICE_LABEL,
  desktopCheckoutUrl,
  isAvailableDesktopEdition,
} from '../../shared/config/desktopCatalog.js';
import { ASSETS, MERCH, ANIMATION_PACKS, isModel, isNewsArtPack } from '../vault/vaultCatalog.js';
import { PACK_PRICE, buyLink } from '../vault/liveListings.js';
import { VAULT_ASSET_VERSION, versionedUrl } from '../vault/modelViewer.js';
import { addToBasket } from '../vault/shopBasket.js';
import './shop-swipe-widget.css';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const BASKET_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 12.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 2-1.6L22 7H6"/></svg>`;
const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

function isTesting(item) {
  if (!item) return true;
  if (item.testing === true || item.liveEnabled === false || item.defaultLiveEnabled === false) return true;
  if (String(item.status || '').toLowerCase() === 'testing') return true;
  if (/\btesting\b/i.test(String(item.name || ''))) return true;
  return false;
}

/**
 * 🗺 Isometric maps and 📰 news art packs (18 Dec 2026, user: "on home page add maps to the shop slider"). They are live
 * listings published by Habitat (not in the build), so they come from /api/vault/listings once it has loaded.
 */
function liveShopItems() {
  const items = [];
  for (const a of ASSETS) {
    const isMap = a.cat === 'maps' && a.sub === 'maps';
    const isArt = isNewsArtPack(a);
    if ((!isMap && !isArt) || isTesting(a)) continue;
    const priceNum = Number(a.price);
    const isFree = isMap && priceNum === 0 && Boolean(a.downloadZip);
    if (!isFree && !(priceNum > 0)) continue;
    const priceLabel = isFree ? 'Free' : `£${priceNum.toFixed(2).replace(/\.00$/, '')}`;
    const count = Array.isArray(a.gallery) && a.gallery.length > 1 ? a.gallery.length : 0;
    items.push({
      id: a.id,
      group: isMap ? 'maps' : 'ai-art',
      badge: isMap ? (count ? `${count} maps` : 'Map') : `${count || 25} imgs`,
      category: isMap ? 'Isometric Map' : 'AI Art · News Pack',
      name: a.name,
      priceLabel,
      priceNum: isFree ? 0 : priceNum,
      was: wasPrice(a),
      isFree,
      poster: versionedUrl(`/vault/${a.id}${isMap ? '' : '-sm'}.webp`, a.live || VAULT_ASSET_VERSION),
      contain: false,
      wideMap: isMap,
      mapAngle: isMap ? listedMapAngle(a) : '',
      aiGenerated: true,
      href: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: isFree ? a.downloadZip : `/shop/${encodeURIComponent(a.id)}`,
      actionLabel: isFree ? 'Download' : `Buy · ${priceLabel}`,
      download: isFree ? `${a.id}-pack.zip` : '',
      ...(isFree ? {} : { single: true }),
    });
  }
  return items;
}

// The first entry is the first map on the home page; keep it the same as LEAD_MAP_ID in vault/liveListings.js.
const FEATURED_SEED_MAPS = [
  { id: 'babylonian-hanging-gardens-ziggurat-30deg-map-pack-3-maps', name: 'Babylonian Hanging Gardens & Ziggurat Map Pack (3 Maps)', price: 2.5, was: 4, count: 3 },
  { id: 'world-citadel-temple-islands-30deg-map-pack-4-maps', name: 'World Citadel & Temple Islands Map Pack (4 Maps)', price: 2.5, was: 4, count: 4, angle: 31.4 },
  { id: 'moroccan-medina-island-base-30deg-map-pack', name: 'Moroccan Medina Island Base Map Pack (1 Map)', price: 2, was: 3, count: 1, angle: 31.9 },
  { id: 'gothic-vampire-castle-map-pack-4-maps', name: 'Gothic Vampire Castle & Courtyard Map Pack (4 Maps)', price: 2.5, was: 4, count: 4 },
  { id: 'steampunk-brass-foundry-skydock-map-pack-4-maps', name: 'Steampunk Brass Foundry & Sky-Dock Map Pack (4 Maps)', price: 2.5, was: 4, count: 4 },
  { id: 'elven-canopy-sanctuary-glade-map-pack-4-maps', name: 'Elven Canopy Sanctuary & Glade Map Pack (4 Maps)', price: 2.5, was: 4, count: 4 },
  { id: 'medieval-alpine-timber-town-map-pack-4-maps', name: 'Medieval Alpine Timber Town Map Pack (4 Maps)', price: 2.5, was: 4, count: 4 },
  { id: 'caribbean-pirate-fortress-port-30deg-map-pack', name: 'Caribbean Pirate Fortress Port Map Pack (3 Maps)', price: 2.5, was: 4, count: 3 },
  { id: 'aztec-mayan-temple-city-30deg-map-pack', name: 'Aztec & Mayan Stepped Temple City Map Pack (3 Maps)', price: 2.5, was: 4, count: 3 },
];

function buildShopItems() {
  const items = [];

  // 0. Live Isometric Maps first (start slider on Isometric Maps; seed top featured packs for instant first paint)
  const live = liveShopItems();
  const liveMapIds = new Set(live.filter((it) => it.group === 'maps').map((it) => it.id));
  items.push(...live.filter((it) => it.group === 'maps'));
  for (const m of FEATURED_SEED_MAPS) {
    if (liveMapIds.has(m.id)) continue;
    const priceLabel = `£${m.price.toFixed(2).replace(/\.00$/, '')}`;
    items.push({
      id: m.id,
      group: 'maps',
      badge: `${m.count} map${m.count === 1 ? '' : 's'}`,
      category: 'Isometric Map',
      name: m.name,
      priceLabel,
      priceNum: m.price,
      was: m.was,
      isFree: false,
      poster: versionedUrl(`/vault/${m.id}.webp`, VAULT_ASSET_VERSION),
      contain: false,
      wideMap: true,
      mapAngle: `${m.angle ?? 30}°`,
      aiGenerated: true,
      href: `/shop/${encodeURIComponent(m.id)}`,
      actionHref: `/shop/${encodeURIComponent(m.id)}`,
      actionLabel: `Buy · ${priceLabel}`,
      download: '',
      single: true,
    });
  }

  // 0a. Local Windows Desktop Editions (only genuinely built & verified .exe editions)
  for (const ed of DESKTOP_EDITIONS) {
    if (!isAvailableDesktopEdition(ed)) continue;
    items.push({
      id: `desktop-${ed.toolId}`,
      group: 'desktop',
      badge: `Win · ${ed.downloadSize}`,
      category: 'Windows Desktop App · Offline',
      name: ed.editionTitle,
      priceLabel: DESKTOP_PRICE_LABEL,
      priceNum: DESKTOP_PRICE_GBP,
      isFree: false,
      isDesktopApp: true,
      poster: versionedUrl(ed.preview),
      contain: false,
      href: '/desktop',
      actionHref: desktopCheckoutUrl(ed.toolId),
      actionLabel: `Buy · ${DESKTOP_PRICE_LABEL}`,
      download: '',
      single: true,
    });
  }

  // 0b. AI Art Image Packs (8 curated 16:9 packs, £5.00 each) + any loaded live news art packs
  items.push(...live.filter((it) => it.group !== 'maps'));
  for (const p of IMAGE_PACKS) {
    const priceLabel = imagePackPriceLabel(p);
    const poster = versionedUrl(p.cover, '20261213');
    items.push({
      id: p.id,
      group: 'ai-art',
      badge: `${p.count} imgs`,
      category: 'AI Art · Image Pack',
      name: p.name,
      priceLabel,
      priceNum: Number(p.priceGbp),
      isFree: false,
      poster,
      contain: false,
      aiGenerated: true,
      href: `/shop/${encodeURIComponent(p.id)}`,
      actionHref: `/shop/${encodeURIComponent(p.id)}`,
      actionLabel: `Buy · ${priceLabel}`,
      download: '',
      single: true,
    });
  }

  // 1. Rigged 3D Characters, Character Kits & 3D Models
  for (const a of ASSETS) {
    const isKit = a.kind === 'character-kit';
    if ((!isModel(a) && !isKit) || isTesting(a)) continue;
    const isRigged = isKit || a.sub === 'rigged' || Boolean(a.clips?.length);
    const isFree = (a.price ?? 0) === 0;
    const priceNum = isFree ? 0 : (Number(a.price) > 0 ? Number(a.price) : Number(PACK_PRICE));
    const priceLabel = isFree ? 'Free' : `£${priceNum}`;
    const poster = versionedUrl(`/vault/${a.id}-sm.webp`, a.live || VAULT_ASSET_VERSION);
    const buy = !isKit && priceNum === Number(PACK_PRICE) ? buyLink(a) : '';
    items.push({
      id: a.id,
      group: '3d',
      badge: isKit ? (a.shortBadge || '4 Heroes') : '3D',
      category: isKit ? '3D Kit · FBX & GLB' : (isRigged ? `3D · ${a.clips?.length ?? 0} clips` : '3D Model'),
      name: a.name,
      priceLabel,
      priceNum,
      isFree,
      poster,
      contain: true,
      aiGenerated: !a.credit, // CC0 models by other people carry a credit
      href: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: isFree && a.model ? a.model : (buy || `/shop/${encodeURIComponent(a.id)}`),
      actionLabel: isFree && a.model ? 'Download GLB' : `Buy · ${priceLabel}`,
      download: isFree && a.model ? `${a.id}.glb` : '',
      ...(isKit ? { single: true } : {}),
    });
  }

  // 2. Studio Orders (13 bespoke AssetBench digital products)
  for (const p of SHOP_PRODUCTS) {
    if (isTesting(p)) continue;
    const cat = SHOP_CATEGORIES.find((c) => c.id === p.category);
    const poster = versionedUrl(`/thumbnails/studio/${p.id}.webp`); // amber "made to order" picture (scripts/make-studio-thumbs.mjs)
    items.push({
      id: p.id,
      group: 'studio',
      badge: p.eta || 'Studio',
      category: cat ? `Studio · ${cat.label}` : 'Studio Order',
      name: p.shortName || p.name,
      priceLabel: `£${p.priceGbp}`,
      priceNum: Number(p.priceGbp) || 0,
      isFree: false,
      poster,
      contain: false,
      href: `/shop/${encodeURIComponent(p.id)}`,
      actionHref: `/shop/${encodeURIComponent(p.id)}`,
      actionLabel: `Order · £${p.priceGbp}`,
      download: '',
    });
  }

  // 3. Free Animation Packs
  for (const pack of ANIMATION_PACKS) {
    const poster = versionedUrl(pack.poster);
    items.push({
      id: pack.id,
      group: 'animations',
      badge: `${pack.clips.length} clips`,
      category: 'Animation Pack',
      name: pack.name,
      priceLabel: 'Free',
      priceNum: 0,
      isFree: true,
      poster,
      contain: false,
      href: `/shop/${encodeURIComponent(pack.id)}`,
      actionHref: pack.downloadZip,
      actionLabel: 'Download ZIP',
      download: pack.zipFilename || `${pack.id}.zip`,
    });
  }

  // 4. Merch Studio items
  for (const m of MERCH) {
    if (isTesting(m)) continue;
    const priceNum = /poster|print/i.test(m.kind) ? 12 : /sticker/i.test(m.kind) ? 6 : 15;
    const poster = m.mockup
      ? versionedUrl(`/vault/${m.mockup}.webp`, VAULT_ASSET_VERSION)
      : versionedUrl(`/vault/${m.art}-sm.webp`, VAULT_ASSET_VERSION);
    items.push({
      id: m.id,
      group: 'merch',
      badge: 'Merch',
      category: m.kind || 'Merch',
      name: m.name,
      priceLabel: `£${priceNum}`,
      priceNum,
      isFree: false,
      poster,
      contain: true,
      aiGenerated: true,
      href: `/shop/${encodeURIComponent(m.id)}`,
      actionHref: `/shop/${encodeURIComponent(m.id)}`,
      actionLabel: 'Customise',
      download: '',
    });
  }

  return items;
}

const GROUPS = [
  { id: 'maps', label: 'Isometric Maps', icon: '🗺', href: '/shop?tab=maps' },
  { id: 'desktop', label: 'Windows Apps', icon: '💻', href: '/shop?tab=desktop' },
  { id: '3d', label: '3D Models', icon: '🧊', href: '/shop?tab=characters' },
  { id: 'ai-art', label: 'AI Art Packs', icon: '🖼', href: '/shop?tab=images' },
  { id: 'studio', label: 'Studio Orders', icon: '⚡', href: '/shop?tab=studio' },
  { id: 'animations', label: 'Animations', icon: '🦴', href: '/shop?tab=animations' },
  { id: 'merch', label: 'Merch', icon: '👕', href: '/shop?tab=merch' },
  { id: 'all', label: 'All Shop', icon: '✦', href: '/shop?tab=all' },
];

/**
 * Full-width widget for swiping through AssetBench Shop products.
 * Mounted on the homepage between Categories and the Free API Key card.
 */
export function ShopSwipeWidget() {
  const allItems = buildShopItems();
  const itemById = new Map(allItems.map((it) => [it.id, it]));
  let activeGroup = 'maps';
  const groupCount = (id) => (id === 'all' ? allItems.length : allItems.filter((it) => it.group === id).length);
  const groupMeta = (id) => GROUPS.find((g) => g.id === id) || GROUPS[0];

  const widget = document.createElement('section');
  widget.className = 'shop-widget';
  widget.setAttribute('aria-label', 'Swipe Shop products');

  widget.innerHTML = `
    <div class="shop-widget__bar">
      <div class="shop-widget__head-row">
        <div class="shop-widget__left">
          <h2 class="shop-widget__title"><a href="/shop"><span class="shop-widget__dot" aria-hidden="true"></span>Shop</a></h2>
          <span class="shop-widget__ai" title="Selected shop assets include AI generated content">AI generated content</span>
        </div>
        <div class="shop-widget__right">
          <span class="shop-widget__hint">Hover a category to preview · Click to open in Shop</span>
          <button type="button" class="shop-widget__nav" data-sw-dir="-1" aria-label="Previous shop products">‹</button>
          <button type="button" class="shop-widget__nav" data-sw-dir="1" aria-label="Next shop products">›</button>
          <a class="shop-widget__all" data-sw-all href="/shop?tab=maps">Browse Maps <span aria-hidden="true">→</span></a>
        </div>
      </div>
      <nav class="shop-widget__filters" aria-label="Browse shop categories">
        ${GROUPS.map(
          (g) =>
            `<a class="shop-widget__chip${g.id === 'maps' ? ' is-active' : ''}" href="${esc(g.href)}" data-sw-group="${esc(g.id)}" aria-current="${g.id === 'maps' ? 'true' : 'false'}">
              <span class="shop-widget__chip-ico" aria-hidden="true">${g.icon}</span>
              <span class="shop-widget__chip-lbl">${esc(g.label)}</span>
              <span class="shop-widget__chip-cnt" data-sw-count="${esc(g.id)}">${groupCount(g.id)}</span>
              <span class="shop-widget__chip-go" aria-hidden="true">↗</span>
            </a>`
        ).join('')}
      </nav>
    </div>
    <div class="shop-widget__stage">
      <div class="shop-widget__track" data-sw-track tabindex="0" role="region" aria-label="Shop products carousel"></div>
    </div>
  `;

  const track = widget.querySelector('[data-sw-track]');
  const allLink = widget.querySelector('[data-sw-all]');

  const syncCounts = () => {
    for (const g of GROUPS) {
      const el = widget.querySelector(`[data-sw-count="${g.id}"]`);
      if (el) el.textContent = String(groupCount(g.id));
    }
  };

  // 🗺 live maps / news art packs: load the shop's live listings without holding up the home page, then add them
  // after the AI art packs (only items not shown yet; the cards redraw only if the visitor hasn't scrolled)
  import('../vault/liveListings.js')
    .then((m) => m.loadLiveListings())
    .then(() => {
      const fresh = liveShopItems().filter((it) => !itemById.has(it.id));
      if (!fresh.length) return;
      const freshMaps = fresh.filter((it) => it.group === 'maps');
      const freshOther = fresh.filter((it) => it.group !== 'maps');
      if (freshMaps.length) {
        let mapEnd = 0;
        while (mapEnd < allItems.length && allItems[mapEnd].group === 'maps') mapEnd++;
        allItems.splice(mapEnd, 0, ...freshMaps);
      }
      if (freshOther.length) {
        let at = 0;
        while (at < allItems.length && (allItems[at].group === 'maps' || allItems[at].group === 'ai-art')) at++;
        allItems.splice(at, 0, ...freshOther);
      }
      for (const it of fresh) itemById.set(it.id, it);
      syncCounts();
      if (track.scrollLeft < 5 && (activeGroup === 'all' || fresh.some((it) => it.group === activeGroup))) renderCards();
    })
    .catch(() => { /* the slider still shows everything in the build */ });
  const prevBtn = widget.querySelector('[data-sw-dir="-1"]');
  const nextBtn = widget.querySelector('[data-sw-dir="1"]');

  const syncButtons = () => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    prevBtn.disabled = track.scrollLeft <= 4;
    nextBtn.disabled = track.scrollLeft >= maxScroll - 4;
  };

  const renderCards = () => {
    const list = activeGroup === 'all' ? allItems : allItems.filter((item) => item.group === activeGroup);
    const mapsMode = activeGroup === 'maps';
    widget.classList.toggle('shop-widget--maps', mapsMode);
    track.innerHTML = list
      .map(
        (item) => `
      <article class="shop-widget__card${item.contain ? ' is-contain' : ''}${item.wideMap ? ' is-wide-map' : ''}">
        <span class="shop-widget__thumb">
          <img src="${esc(item.poster)}" alt="${esc(item.name)}" loading="lazy" decoding="async" width="${item.wideMap ? 480 : 232}" height="${item.wideMap ? 320 : 158}" draggable="false" />
          ${item.badge ? `<span class="shop-widget__badge">${esc(item.badge)}</span>` : ''}
          ${item.aiGenerated ? `<span class="shop-widget__ai-tag">AI generated</span>` : ''}
          ${saleStickerHtml(item.priceNum, item.was)}
          ${mapAnglePillHtml(item.mapAngle)}
        </span>
        <span class="shop-widget__info">
          <span class="shop-widget__cat">${esc(item.category)}</span>
          <a class="shop-widget__name" href="${esc(item.href)}" draggable="false">${esc(item.name)}</a>
          <span class="shop-widget__foot">
            <span class="shop-widget__price${item.isFree ? ' is-free' : ''}">${wasPriceHtml(item.priceNum, item.was)}${esc(item.priceLabel)}</span>
            <span class="shop-widget__acts">
              ${item.isDesktopApp ? '' : `<button type="button" class="shop-widget__cart" data-sw-basket="${esc(item.id)}" aria-label="Add ${esc(item.name)} to basket" title="Add to basket">${BASKET_SVG}</button>`}
              <span class="shop-widget__go" aria-hidden="true">${item.isDesktopApp ? 'Windows →' : 'View →'}</span>
            </span>
          </span>
        </span>
      </article>`
      )
      .join('');
    track.scrollLeft = 0;
    requestAnimationFrame(syncButtons);
  };

  const previewGroup = (id) => {
    if (!id || id === activeGroup) return;
    activeGroup = id;
    const meta = groupMeta(activeGroup);
    widget.querySelectorAll('[data-sw-group]').forEach((b) => {
      const on = b.dataset.swGroup === activeGroup;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-current', String(on));
    });
    if (allLink) {
      allLink.href = meta.href;
      allLink.innerHTML = `Browse ${esc(meta.label)} <span aria-hidden="true">→</span>`;
    }
    renderCards();
  };

  // Hover/focus previews the category in the slider; clicking ALWAYS navigates straight to /shop at that category!
  widget.querySelectorAll('[data-sw-group]').forEach((link) => {
    const id = link.dataset.swGroup || 'all';
    link.addEventListener('mouseenter', () => previewGroup(id));
    link.addEventListener('focus', () => previewGroup(id));
  });

  const stepScroll = (dir) => {
    const delta = Math.max(280, Math.round(track.clientWidth * 0.72)) * dir;
    track.scrollBy({ left: delta, behavior: 'smooth' });
  };
  prevBtn.addEventListener('click', () => stepScroll(-1));
  nextBtn.addEventListener('click', () => stepScroll(1));
  track.addEventListener('scroll', syncButtons, { passive: true });
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); stepScroll(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepScroll(-1); }
  });

  // Smooth mouse drag-to-swipe (uses pointer capture only once dragging starts, so clicks stay crisp)
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startLeft = 0;

  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest('[data-sw-basket], [data-map-angle-pill]')) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startLeft = track.scrollLeft;
    track.classList.add('is-dragging');
  });

  track.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      try { track.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    if (moved) track.scrollLeft = startLeft - dx;
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    try { if (track.hasPointerCapture(e.pointerId)) track.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    syncButtons();
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  track.addEventListener('click', (e) => {
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      moved = false;
      return;
    }
    const cartBtn = e.target.closest('[data-sw-basket]');
    if (cartBtn) {
      e.preventDefault();
      e.stopPropagation();
      const item = itemById.get(cartBtn.dataset.swBasket);
      if (item) {
        addToBasket({
          id: item.id,
          slug: item.id,
          name: item.name,
          category: item.category,
          priceLabel: item.priceLabel,
          priceNum: item.priceNum,
          image: item.poster,
          actionHref: item.actionHref,
          actionLabel: item.actionLabel,
          download: item.download,
          single: Boolean(item.single),
        });
        cartBtn.classList.add('is-added');
        cartBtn.innerHTML = CHECK_SVG;
        cartBtn.title = 'Added to basket';
        setTimeout(() => {
          cartBtn.classList.remove('is-added');
          cartBtn.innerHTML = BASKET_SVG;
          cartBtn.title = 'Add to basket';
        }, 1300);
      }
    }
  });

  renderCards();
  return widget;
}
