import { saleStickerHtml, wasPrice, wasPriceHtml } from '../../shared/components/SaleSticker.js';
import { listedMapAngle, mapAnglePillHtml } from '../../shared/components/MapAnglePill.js';
import { ASSETS, MERCH, ANIMATION_PACKS, isModel, isNewsArtPack } from './vaultCatalog.js';
import { buyLink, PACK_PRICE } from './liveListings.js';
import { SHOP_CATEGORIES, SHOP_PRODUCTS } from '../../shared/config/shopProducts.js';
import { IMAGE_PACKS, imagePackPriceLabel } from '../../shared/config/imagePacks.js';
import {
  DESKTOP_EDITIONS,
  DESKTOP_PRICE_GBP,
  DESKTOP_PRICE_LABEL,
  DESKTOP_COMPAT,
  desktopCheckoutUrl,
  isAvailableDesktopEdition,
} from '../../shared/config/desktopCatalog.js';
import { TRIPO_GUIDE_PATH, TRIPO_LINK_ATTRS } from '../../shared/config/tripo.js';
import { trackApiEvent } from '../../shared/components/ApiLaunchModal.js';
import { mountViewer, disposeActiveViewer, versionedUrl, VAULT_ASSET_VERSION } from './modelViewer.js';
import { addToBasket, mountBasketDrawer } from './shopBasket.js';
import { isTestingItem } from './ShopItemPage.js';
import './vault.css';
import './shopStudio.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const img = (id, small = true, ver = VAULT_ASSET_VERSION) => versionedUrl(`/vault/${id}${small ? '-sm' : ''}.webp`, ver);

export const studioLink = (art, name) => `/merch-studio?${new URLSearchParams({ art, name: String(name ?? '').slice(0, 40) })}`;

const CAMERA_ANGLES = [
  { id: 'Isometric', label: 'Isometric', still: '/vault/hero/benchbot-iso.webp', hint: '25–35° isometric silhouettes tuned for strategy, RPG, and tactics grids.' },
  { id: 'Top-down', label: 'Top-down', still: '/vault/hero/benchbot-top.webp', hint: 'Readable shoulders, clear head shapes, and crisp ground shadows from above.' },
  { id: 'Side-on', label: 'Side-on', still: '/vault/hero/benchbot-side.webp', hint: 'Bold profile posture built for 2.5D platformers and side-scrollers.' },
  { id: '3/4 view', label: '3/4 view', still: '/vault/hero/benchbot-threeq.webp', hint: 'Balanced heroic proportions designed for third-person adventures and dioramas.' },
];

const SHOP_TABS = [
  { id: 'all', label: 'All' },
  { id: 'maps', label: 'Maps' },
  { id: 'desktop', label: 'Windows Apps' },
  { id: 'colouring', label: 'Colouring Pages' },
  { id: 'animations', label: 'Animations' },
  { id: 'characters', label: '3D Characters' },
  { id: 'models', label: '3D Props & Models' },
  { id: 'images', label: 'AI Art Packs' },
  { id: 'studio', label: 'Studio Orders' },
  { id: 'merch', label: 'Merch' },
];

const STATUS_LABELS = {
  awaiting_payment: 'Awaiting Payment',
  queued_for_habitat: 'Queued for Specialist Agent',
  in_production: 'In Production',
  quality_check: 'Quality Check',
  delivered: 'Ready to Download',
  failed: 'Needs Retry',
};

function camerasForAsset(a, is3D) {
  if (is3D) return ['Isometric', 'Top-down', 'Side-on', '3/4 view'];
  const ang = Number(a.angle);
  if (ang === 90) return ['Top-down'];
  if (ang === 0) return ['Side-on', '3/4 view'];
  if (ang >= 25 && ang <= 35) return ['Isometric', '3/4 view'];
  return ['Isometric', '3/4 view'];
}

function buildAllCatalogItems(studioLiveMap) {
  const items = [];
  let order = 100;

  // 0. Local Windows Desktop Editions (one-time £9.99 offline Windows installers — only built & verified editions)
  for (const ed of DESKTOP_EDITIONS) {
    if (!isAvailableDesktopEdition(ed)) continue;
    const checkoutHref = desktopCheckoutUrl(ed.toolId);
    items.push({
      id: `desktop-${ed.toolId}`,
      slug: `desktop-${ed.toolId}`,
      tab: 'desktop',
      category: 'Windows Desktop App',
      categoryLabel: `Windows App · ${ed.downloadSize} · Local Offline`,
      name: ed.editionTitle,
      shortDesc: `${ed.shortDesc} ${DESKTOP_COMPAT} · One-time purchase, no subscription.`,
      longDesc: `${ed.shortDesc} Runs 100% locally on your Windows PC (${ed.downloadSize}, v${ed.version}) with zero compulsory uploads, native project saving, and offline activation on up to 2 PCs.`,
      priceNum: DESKTOP_PRICE_GBP,
      priceLabel: DESKTOP_PRICE_LABEL,
      poster: versionedUrl(ed.preview),
      posterHq: versionedUrl(ed.preview),
      is3D: false,
      isDesktopApp: true,
      directCheckoutHref: checkoutHref,
      ver: VAULT_ASSET_VERSION,
      cameras: ['Isometric', 'Top-down', 'Side-on', '3/4 view'],
      coverFit: true,
      popularity: 260,
      releaseOrder: 260,
      viewHref: '/desktop',
      actionHref: checkoutHref,
      actionLabel: `Buy · ${DESKTOP_PRICE_LABEL}`,
      download: '',
      single: true,
    });
  }

  // 1. Real Colouring Pages FIRST on Shop (excluding Testing)
  for (const a of ASSETS) {
    if (a.sub !== 'colouring-pages' || isTestingItem(a)) continue;
    const ver = a.live || VAULT_ASSET_VERSION;
    const poster = a.master ? versionedUrl(a.master, ver) : img(a.id, true, ver);
    const zipHref = a.downloadZip || `/api/vault/free-pack?id=${encodeURIComponent(a.id)}`;
    items.push({
      id: a.id,
      slug: a.id,
      tab: 'colouring',
      category: 'Colouring Pages',
      categoryLabel: 'Colouring Page',
      name: a.name,
      shortDesc: a.tagline || 'Print-ready B&W colouring page pack with full-colour master.',
      longDesc: a.tagline || 'Includes full-colour Master Copy plus crisp black-and-white printable PNG, JPG, SVG & WebP files.',
      priceNum: 0,
      priceLabel: 'Free',
      poster,
      is3D: false,
      aiGenerated: true,
      ver,
      cameras: ['Side-on', '3/4 view'],
      coverFit: false,
      popularity: 200,
      releaseOrder: a.live ? 220 : order--,
      viewHref: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: zipHref,
      actionLabel: 'Download',
      download: `${a.id}-pack.zip`,
    });
  }

  // 1b. Free Animation Packs (69 total free clips across 5 themed packs)
  ANIMATION_PACKS.forEach((pack, idx) => {
    items.push({
      id: pack.id,
      slug: pack.id,
      tab: 'animations',
      category: 'Animations',
      categoryLabel: pack.categoryLabel,
      name: pack.name,
      shortDesc: pack.tagline,
      longDesc: pack.description,
      priceNum: 0,
      priceLabel: 'Free',
      poster: versionedUrl(pack.poster),
      is3D: false,
      ver: VAULT_ASSET_VERSION,
      cameras: ['Isometric', 'Top-down', 'Side-on', '3/4 view'],
      coverFit: true,
      popularity: 185 - idx * 2,
      releaseOrder: 215 - idx,
      deliverablesLine: `${pack.clips.length} free motion clips · Retarget-ready ZIP`,
      viewHref: `/shop/${encodeURIComponent(pack.id)}`,
      actionHref: pack.downloadZip,
      actionLabel: 'Download ZIP',
      download: pack.zipFilename || `${pack.id}.zip`,
    });
  });

  // 2. Real 3D Characters, Character Kits & Static 3D Models (built-in + live, excluding Testing)
  for (const a of ASSETS) {
    const isKit = a.kind === 'character-kit';
    if ((!isModel(a) && !isKit) || isTestingItem(a)) continue;
    const ver = a.live || VAULT_ASSET_VERSION;
    const isRigged = isKit || a.sub === 'rigged' || Boolean(a.clips?.length);
    const isFree = (a.price ?? 0) === 0;
    const priceNum = isFree ? 0 : (Number(a.price) > 0 ? Number(a.price) : PACK_PRICE);
    const priceLabel = isFree ? 'Free' : `£${priceNum}`;
    const buy = !isKit && priceNum === PACK_PRICE ? buyLink(a) : '';
    const clipInfo = isKit
      ? `${a.shortBadge || `${a.heroes?.length || 4} Heroes`} · ${a.clips?.length || 5} anims · FBX & GLB`
      : (a.clips?.length ? `${a.clips.length} clips` : 'Static GLB');
    items.push({
      id: a.id,
      slug: a.id,
      tab: isRigged ? 'characters' : 'models',
      category: isRigged ? '3D Characters' : '3D Props & Models',
      categoryLabel: isKit ? `3D Character Kit · ${clipInfo}` : (isRigged ? `3D Character · ${clipInfo}` : 'Static 3D Model'),
      name: a.name,
      shortDesc: a.tagline || a.description || (isRigged ? 'Rigged & animated game-ready 3D character.' : 'Game-ready static GLB model.'),
      longDesc: a.description || a.hook || a.tagline || 'Game-ready GLB model optimised for Unity, Unreal Engine, Godot, Blender and Three.js.',
      priceNum,
      priceLabel,
      poster: img(a.id, true, ver),
      is3D: Boolean(a.model),
      aiGenerated: !a.credit, // CC0 models by other people carry a credit
      modelUrl: a.model || '',
      ver,
      cameras: camerasForAsset(a, true),
      coverFit: false,
      popularity: isKit ? 225 : (isRigged ? 90 + (a.clips?.length || 0) : 70),
      releaseOrder: isKit ? 240 : (a.live ? 200 : order--),
      viewHref: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: isFree && a.model ? a.model : (buy || `/shop/${encodeURIComponent(a.id)}`),
      actionLabel: isFree && a.model ? 'Download GLB' : `Buy · ${priceLabel}`,
      download: isFree && a.model ? `${a.id}.glb` : '',
      ...(isKit ? { single: true } : {}),
    });
  }

  // 2a. 🗺 Isometric maps (16 Dec 2026: published by Habitat's Shop Agent from the Elite Digital Artist's Map Maker).
  // Only maps that can actually be had are listed: a free ZIP, or a price for the paid pack.
  for (const a of ASSETS) {
    if (a.cat !== 'maps' || a.sub !== 'maps' || isTestingItem(a)) continue;
    const priceNum = Number(a.price);
    const isFree = priceNum === 0 && Boolean(a.downloadZip);
    if (!isFree && !(priceNum > 0)) continue;
    const ver = a.live || VAULT_ASSET_VERSION;
    const priceLabel = isFree ? 'Free' : `£${priceNum.toFixed(2).replace(/\.00$/, '')}`;
    items.push({
      id: a.id,
      slug: a.id,
      tab: 'maps',
      category: 'Maps',
      categoryLabel: 'Isometric Map',
      name: a.name,
      shortDesc: a.tagline || 'Empty isometric game map.',
      longDesc: a.description || a.tagline || 'Empty isometric game map.',
      priceNum: isFree ? 0 : priceNum,
      priceLabel,
      poster: img(a.id, false, ver),
      posterHq: img(a.id, false, ver),
      is3D: false,
      isWideMap: true,
      was: wasPrice(a),
      mapAngle: listedMapAngle(a),
      aiGenerated: true,
      ver,
      cameras: camerasForAsset(a, false),
      coverFit: true,
      popularity: 175,
      releaseOrder: a.live ? 225 : order--,
      viewHref: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: isFree ? a.downloadZip : `/shop/${encodeURIComponent(a.id)}`,
      actionLabel: isFree ? 'Download' : `Buy · ${priceLabel}`,
      download: isFree ? `${a.id}-pack.zip` : '',
      ...(isFree ? {} : { single: true }),
    });
  }

  // 2a2. 📰 News art packs (18 Dec 2026: published by Habitat's Shop Agent, 25 AI news pictures per paid ZIP)
  for (const a of ASSETS) {
    if (!isNewsArtPack(a) || isTestingItem(a)) continue;
    const priceNum = Number(a.price);
    if (!(priceNum > 0)) continue;
    const ver = a.live || VAULT_ASSET_VERSION;
    const count = Array.isArray(a.gallery) && a.gallery.length ? a.gallery.length : Number(a.specs?.images) || 25;
    items.push({
      id: a.id,
      slug: a.id,
      tab: 'images',
      category: 'AI Image Packs',
      categoryLabel: `AI News Art Pack · ${count} images`,
      name: a.name,
      shortDesc: a.tagline || 'AI-generated news pictures.',
      longDesc: a.description || a.tagline || 'AI-generated news pictures.',
      priceNum,
      priceLabel: `£${priceNum.toFixed(2).replace(/\.00$/, '')}`,
      poster: img(a.id, true, ver),
      is3D: false,
      aiGenerated: true,
      ver,
      cameras: camerasForAsset(a, false),
      coverFit: false,
      popularity: 70,
      releaseOrder: a.live ? 206 : order--,
      viewHref: `/shop/${encodeURIComponent(a.id)}`,
      actionHref: `/shop/${encodeURIComponent(a.id)}`,
      actionLabel: `Buy · £${priceNum.toFixed(2).replace(/\.00$/, '')}`,
      download: '',
      single: true,
    });
  }

  // 2b. AI Image Packs (paid ZIPs, instant download after basket checkout)
  IMAGE_PACKS.forEach((p, idx) => {
    const priceLabel = imagePackPriceLabel(p);
    items.push({
      id: p.id,
      slug: p.id,
      tab: 'images',
      category: 'AI Image Packs',
      categoryLabel: `AI Image Pack · ${p.count} images`,
      name: p.name,
      shortDesc: p.tagline,
      longDesc: `${p.count} hand-checked AI-generated images. Commercial use, instant download.`,
      priceNum: Number(p.priceGbp),
      priceLabel,
      poster: versionedUrl(p.cover, '20261213'),
      is3D: false,
      aiGenerated: true,
      ver: VAULT_ASSET_VERSION,
      cameras: ['Isometric', 'Top-down', 'Side-on', '3/4 view'],
      coverFit: false,
      popularity: 80 - idx,
      releaseOrder: 230 - idx,
      viewHref: `/shop/${encodeURIComponent(p.id)}`,
      actionHref: `/shop/${encodeURIComponent(p.id)}`,
      actionLabel: `Buy · ${priceLabel}`,
      download: '',
      single: true,
    });
  });

  // 3. Real Studio Orders (excluding any marked Testing / liveEnabled: false)
  for (const p of SHOP_PRODUCTS) {
    if (isTestingItem(p) || studioLiveMap[p.id] === false) continue;
    const cat = SHOP_CATEGORIES.find((c) => c.id === p.category);
    items.push({
      id: p.id,
      slug: p.id,
      tab: 'studio',
      category: 'Studio Orders',
      categoryLabel: cat ? `Studio · ${cat.label}` : 'Studio Order',
      name: p.name,
      shortDesc: p.summary,
      longDesc: p.description,
      priceNum: p.priceGbp,
      priceLabel: `£${p.priceGbp}`,
      // 16 Dec 2026: services get their own amber "made to order" picture (scripts/make-studio-thumbs.mjs) so they
      // stand out from the tools, which use the plain art
      poster: versionedUrl(`/thumbnails/studio/${p.id}.webp`),
      is3D: false,
      ver: VAULT_ASSET_VERSION,
      cameras: ['Isometric', 'Top-down', 'Side-on', '3/4 view'],
      coverFit: true,
      popularity: 85,
      releaseOrder: order--,
      eta: p.eta,
      icon: cat?.icon || '🏭',
      deliverablesLine: (p.deliverables || []).slice(0, 2).join(' · '),
      viewHref: `/shop/${encodeURIComponent(p.id)}`,
      actionHref: `/shop/${encodeURIComponent(p.id)}`,
      actionLabel: `Order · £${p.priceGbp}`,
      download: '',
    });
  }

  // 4. Real Merch items (excluding Testing)
  for (const m of MERCH) {
    if (isTestingItem(m)) continue;
    const priceNum = /poster|print/i.test(m.kind) ? 12 : /sticker/i.test(m.kind) ? 6 : 15;
    const priceLabel = `£${priceNum}`;
    const poster = m.mockup ? versionedUrl(`/vault/${m.mockup}.webp`) : img(m.art, true);
    const href = studioLink(img(m.art, false), m.name);
    items.push({
      id: m.id,
      slug: m.id,
      tab: 'merch',
      category: 'Merch',
      categoryLabel: m.kind || 'Merch',
      name: m.name,
      shortDesc: `${m.kind || 'Merchandise'} — customise colour, scale and garment in 3D Merch Studio.`,
      longDesc: `Preview ${m.name} on heavyweight tees, hoodies, mugs, caps and posters inside Asset Bench Merch Studio.`,
      priceNum,
      priceLabel,
      poster,
      is3D: false,
      aiGenerated: true,
      ver: VAULT_ASSET_VERSION,
      cameras: ['3/4 view', 'Side-on'],
      coverFit: false,
      popularity: 55,
      releaseOrder: order--,
      viewHref: `/shop/${encodeURIComponent(m.id)}`,
      actionHref: href,
      actionLabel: 'Customise',
      download: '',
    });
  }

  return items;
}

const BASKET_ICON_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 12.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 2-1.6L22 7H6"/></svg>`;

function productCardHtml(item) {
  const cardClasses = [
    'ab-pcard',
    item.coverFit ? 'ab-pcard--cover' : '',
    item.isWideMap ? 'ab-pcard--wide' : '',
    item.isDesktopApp ? 'ab-pcard--desktop' : '',
  ].filter(Boolean).join(' ');
  const actsHtml = item.direct
    ? `<a class="ab-pcard__add ab-pcard__buy" href="${esc(item.direct.href)}"${item.direct.file ? ' download' : ''}>⬇ ${esc(item.direct.label)}</a>
       <a class="ab-pcard__view" href="${esc(item.viewHref)}">View</a>`
    : item.isDesktopApp
    ? `<a class="ab-pcard__add ab-pcard__buy" href="${esc(item.directCheckoutHref)}">⬇ Buy ${esc(item.priceLabel)}</a>
       <a class="ab-pcard__view" href="${esc(item.viewHref)}">Details</a>`
    : `<button type="button" class="ab-pcard__add" data-basket-add="${esc(item.id)}" aria-label="Add ${esc(item.name)} to basket" title="Add to basket">${BASKET_ICON_SVG}<span>Add</span></button>
       <a class="ab-pcard__view" href="${esc(item.viewHref)}">View</a>`;
  return `
    <article class="${cardClasses}" data-card-id="${esc(item.id)}"${item.is3D ? ` data-model-url="${esc(item.modelUrl)}" data-poster-url="${esc(item.poster)}" data-model-ver="${esc(item.ver)}"` : ''}>
      <div class="ab-pcard__media" data-card-stage>
        <a class="ab-pcard__img-link" href="${esc(item.viewHref)}" aria-label="View ${esc(item.name)}">
          <img class="ab-pcard__poster" src="${esc(item.poster)}" alt="${esc(item.name)}" loading="lazy" decoding="async" width="${item.isWideMap ? 768 : 480}" height="${item.isWideMap ? 512 : 480}" />
        </a>
        ${item.isDesktopApp ? `<span class="ab-pcard__ai ab-pcard__ai--win">Windows 10/11 · Offline</span>` : (item.aiGenerated ? `<span class="ab-pcard__ai" aria-label="AI generated asset">AI generated</span>` : '')}
        ${saleStickerHtml(item.priceNum, item.was)}
        ${mapAnglePillHtml(item.mapAngle)}
        ${item.is3D ? `<button type="button" class="ab-pcard__3d" data-card-spin aria-label="Spin ${esc(item.name)} in 3D">⟳ 3D</button>` : ''}
      </div>
      <div class="ab-pcard__body">
        <span class="ab-pcard__cat">${esc(item.categoryLabel)}</span>
        <h3 class="ab-pcard__name"><a href="${esc(item.viewHref)}">${esc(item.name)}</a></h3>
        <p class="ab-pcard__desc">${esc(item.shortDesc)}</p>
        ${item.sample ? `<audio class="ab-pcard__audio" controls preload="none" src="${esc(item.sample)}" aria-label="${esc(`Listen to ${item.name}`)}"></audio>` : ''}
        <div class="ab-pcard__foot">
          <span class="ab-pcard__price${item.priceNum === 0 ? ' is-free' : ''}">${wasPriceHtml(item.priceNum, item.was)}${esc(item.priceLabel)}</span>
          <div class="ab-pcard__acts">
            ${actsHtml}
          </div>
        </div>
      </div>
    </article>
  `;
}

/** The Shop's own sections under the grid. */
function shopExtras() {
  return `
    <!-- 5. Made to Order by Asset Bench Studio Strip -->
    <section id="studio-orders" class="ab-studio-strip ab-shop__bench-grid" aria-labelledby="studio-orders-heading">
      <div class="container">
        <div class="ab-studio-strip__head">
          <div>
            <p class="ab-studio-strip__eyebrow">
              <img src="/branding/asset-bench-logo.png" alt="" width="18" height="18" loading="lazy" decoding="async" />
              Asset Bench Bespoke Desk · 1–24 hr turnaround
            </p>
            <h2 id="studio-orders-heading">Made to order by the Asset Bench Studio</h2>
            <p class="ab-studio-strip__sub">Send a short brief or reference — specialist production pipelines deliver verified files straight to your order tracker.</p>
          </div>
          <div class="ab-studio-strip__arrows">
            <button type="button" data-strip-scroll="-320" aria-label="Scroll studio orders left">‹</button>
            <button type="button" data-strip-scroll="320" aria-label="Scroll studio orders right">›</button>
          </div>
        </div>
        <div class="ab-studio-track" data-studio-track></div>
      </div>
    </section>

    <!-- 6. Feature Banners: Local Windows Downloads, Robot Lair & Merch Studio -->
    <section class="ab-banners" aria-label="Desktop downloads and interactive studios">
      <div class="container ab-banners__grid ab-banners__grid--3">
        <a class="ab-fbanner ab-fbanner--desktop" href="/desktop">
          <div class="ab-shop__rim-top" aria-hidden="true"></div>
          <div class="ab-fbanner__art" aria-hidden="true">
            <img src="${versionedUrl('/thumbnails/iso-scene-builder.webp')}" alt="" loading="lazy" decoding="async" width="600" height="400" />
          </div>
          <div class="ab-fbanner__content">
            <p class="ab-fbanner__eyebrow">Local Windows Download · £9.99 One-Time</p>
            <h2>AssetBench Desktop — Windows Editions</h2>
            <p>Install Isometric World Animator directly on Windows 10 &amp; 11 (90.6 MB). 100% local offline processing, native project saving, no monthly subscription.</p>
          </div>
          <span class="ab-btn ab-btn--primary ab-fbanner__cta">Browse Windows Apps →</span>
        </a>

        <a class="ab-fbanner" href="/robot-lair">
          <div class="ab-shop__rim-top" aria-hidden="true"></div>
          <div class="ab-fbanner__art" aria-hidden="true">
            <img src="${versionedUrl('/vault/lair/robot-lair.webp')}" alt="" loading="lazy" decoding="async" width="600" height="400" />
          </div>
          <div class="ab-fbanner__content">
            <p class="ab-fbanner__eyebrow">Interactive Workshop</p>
            <h2>Step inside the Robot Lair</h2>
            <p>Watch BenchBot and the 6-axis workshop arm build Studio orders, or drop an image to generate a free 5-colour action colouring page.</p>
          </div>
          <span class="ab-btn ab-btn--primary ab-fbanner__cta">Enter the Robot Lair →</span>
        </a>

        <a class="ab-fbanner" href="/merch-studio">
          <div class="ab-shop__rim-top" aria-hidden="true"></div>
          <div class="ab-fbanner__art" aria-hidden="true">
            <img src="${versionedUrl('/vault/merch/tee-vec-brass-vanguard.webp')}" alt="" loading="lazy" decoding="async" width="600" height="400" />
          </div>
          <div class="ab-fbanner__content">
            <p class="ab-fbanner__eyebrow">3D Customiser &amp; Print Studio</p>
            <h2>Merch Studio — put art on tees, mugs and hoodies</h2>
            <p>Turn Asset Bench artwork or your own image into heavyweight tees, hoodies, caps, totes, mugs and posters in real-time 3D.</p>
          </div>
          <span class="ab-btn ab-btn--gold-outline ab-fbanner__cta">Browse Merch Studio →</span>
        </a>
      </div>
    </section>

    <!-- 7. Trust & Engine Compatibility Row -->
    <section class="ab-trust" aria-label="Licensing and engine compatibility">
      <div class="container">
        <ul class="ab-trust__list">
          <li><span class="ab-trust__dot" aria-hidden="true">✓</span>Full commercial rights</li>
          <li><span class="ab-trust__dot" aria-hidden="true">✓</span>Royalty-free forever</li>
          <li><span class="ab-trust__dot" aria-hidden="true">✓</span>Instant browser download</li>
          <li><span class="ab-trust__dot" aria-hidden="true">✓</span>Unity, Unreal, Godot &amp; Blender</li>
        </ul>
      </div>
    </section>

    <!-- 8. Tripo Affiliate Banner -->
    <section class="container vlt-section">
      <aside class="vlt-tripo" aria-label="Make your own 3D models with Tripo">
        <div class="vlt-tripo__copy">
          <p class="vlt-eyebrow">Make your own · Tripo</p>
          <h2>Turn a prompt or picture into a 3D model.</h2>
          <p>Generate a model with Tripo, then bring it back to Asset Bench to cut polygons, compress textures and prep it for your engine.</p>
          <a class="vlt-tripo__guide" href="${TRIPO_GUIDE_PATH}">How to make Tripo models game-ready →</a>
        </div>
        <div class="vlt-tripo__action">
          <a class="ab-btn ab-btn--primary" ${TRIPO_LINK_ATTRS} data-tripo-banner>Try Tripo ↗</a>
          <small>Affiliate link</small>
        </div>
      </aside>
    </section>
  `;
}

/** Returning Stripe Studio Order tracker banner (untouched /api/shop-orders/status flow). */
function mountStripeReturnTracker(host) {
  const sp = new URLSearchParams(window.location.search);
  const orderId = sp.get('order');
  const token = sp.get('token');
  const sessionId = sp.get('session_id') || '';
  if (!orderId || !token || !host) return () => {};

  let timer = 0;
  let dead = false;
  host.hidden = false;
  host.innerHTML = `<div class="shp-order-banner"><strong>Checking your Studio order <code>${esc(orderId)}</code>…</strong></div>`;

  const poll = async () => {
    if (dead) return;
    try {
      const qs = new URLSearchParams({ orderId, token });
      if (sessionId) qs.set('session_id', sessionId);
      const res = await fetch(`/api/shop-orders/status?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (dead) return;
      if (!res.ok || !data.ok || !data.order) throw new Error(data.error || 'Could not load order status.');
      const o = data.order;
      const statusTxt = STATUS_LABELS[o.status] || o.status;
      host.innerHTML = `
        <div class="shp-order-banner">
          <div>
            <p class="vlt-eyebrow">Studio Order · ${esc(statusTxt)}</p>
            <strong>${esc(o.productName)}</strong> <code>${esc(o.orderId)}</code>
            <p>${esc(o.stage || 'In progress…')}</p>
          </div>
          <div class="shp-order-banner__acts">
            ${o.downloadUrl ? `<a class="ab-btn ab-btn--primary" href="${esc(o.downloadUrl)}">⬇ Download Package (.zip)</a>` : ''}
            <button type="button" class="ab-btn ab-btn--surface" data-order-refresh>↻ Refresh</button>
          </div>
        </div>
      `;
      host.querySelector('[data-order-refresh]')?.addEventListener('click', poll);
      if (['queued_for_habitat', 'in_production', 'quality_check', 'awaiting_payment'].includes(o.status)) {
        timer = setTimeout(poll, 6000);
      }
    } catch (err) {
      if (!dead) host.innerHTML = `<div class="shp-order-banner"><p>${esc(err.message)}</p></div>`;
    }
  };
  poll();
  return () => {
    dead = true;
    clearTimeout(timer);
  };
}

/** shop: another catalogue to show in this layout (pages/assets/assetItems.js); without it, the Shop. */
export function render(container, options) {
  const shop = options?.items ? options : null; // the router passes its own second value to the Shop
  container.innerHTML = '';
  const tabs = shop?.tabs ?? SHOP_TABS;
  const angles = shop?.angles ?? CAMERA_ANGLES;
  const defaultTab = shop?.defaultTab ?? 'animations';
  const [one, many] = shop?.noun ?? ['pack', 'packs'];
  const links = (cls) => (shop?.links ?? []).map((l) => `<a class="${cls}" href="${esc(l.href)}">${cls === 'ab-browser__cat' ? `<span>${esc(l.label)}</span><small>${l.count}</small>` : esc(l.label)}</a>`).join('');

  const studioLiveMap = Object.fromEntries(SHOP_PRODUCTS.map((p) => [p.id, Boolean(p.defaultLiveEnabled)]));
  const urlTab = new URLSearchParams(window.location.search).get('tab');
  let selectedTab = tabs.some((t) => t.id === urlTab) ? urlTab : defaultTab;
  let selectedCamera = null;
  let sortBy = 'popular';
  let browserIndex = 0;
  let disposed = false;
  let cardViewerCleanups = [];

  const root = document.createElement('div');
  root.className = shop ? 'ab-shop ab-shop--assets' : 'ab-shop';

  root.innerHTML = `
    <div class="container" data-order-tracker hidden></div>

    <!-- 1. Hero with Interactive Camera Filter & Framed BenchBot Showcase -->
    <section class="ab-shop-hero ab-shop__bench-grid">
      <div class="ab-shop__rim-top" aria-hidden="true"></div>
      <div class="ab-shop-hero__glow" aria-hidden="true"></div>
      <div class="container ab-shop-hero__inner">
        <div>
          <p class="ab-shop-hero__eyebrow">${esc(shop?.eyebrow ?? 'Asset Bench UK Studio · assetbench.co.uk · Includes AI generated content')}</p>
          <h1>${esc(shop?.title ?? 'Pick your camera. Get assets drawn for it.')}</h1>
          <p class="ab-shop-hero__lead">${esc(shop?.lead ?? 'Rigged 3D characters, static GLB props, printable colouring packs, Studio production orders and merch — crafted for real game cameras.')}</p>

          <div class="ab-shop-cam">
            <div class="ab-shop-cam__head">
              <strong>📷 Filter catalogue by camera angle</strong>
              <button type="button" class="ab-shop-cam__reset" data-cam-reset hidden>↺ Show all angles</button>
            </div>
            <div class="ab-shop-cam__pills" role="group" aria-label="Camera perspective filter">
              ${angles.map((c) => `<button type="button" class="ab-shop-cam__pill" data-cam="${esc(c.id)}" aria-pressed="false">${esc(c.label)}</button>`).join('')}
            </div>
            <p class="ab-shop-cam__foot">
              <span data-cam-hint>Click any camera view to filter matching packs in the grid below.</span>
              <span class="ab-shop-cam__count" data-cam-count>0 packs</span>
            </p>
          </div>
        </div>

        <div class="ab-shop-hero__stage-wrap">
          <div class="ab-shop-hero__frame">
            <div class="ab-shop__rim-top" aria-hidden="true"></div>
            <img data-hero-still src="${versionedUrl(angles[0].still)}" alt="${esc(angles[0].name ?? 'BenchBot — Asset Bench rigged 3D character')}" width="600" height="600" decoding="async" fetchpriority="high" />
            <div class="ab-shop-hero__ticks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <div class="ab-shop-hero__reg" aria-hidden="true"><span>ASSET BENCH · UK</span><span>CAMERA READY</span></div>
            <div class="ab-shop-hero__scrim">
              <div>
                <small data-hero-cam-lbl>${shop ? 'Featured pack' : 'Featured 3D character'}</small>
                <strong data-hero-name>${esc(shop ? angles[0].name : 'BenchBot · Rigged & Animated')}</strong>
              </div>
              <a class="ab-shop-hero__inspect" data-hero-link href="${esc(shop ? angles[0].href : '/shop/benchbot-mascot')}">${shop ? 'See the pack' : 'Inspect 3D'}</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. Asset Bench Browser (Category Chooser + 3D Perspective Coverflow) -->
    <section class="ab-browser ab-shop__bench-grid" aria-label="Asset Browser showcase" tabindex="0" data-browser>
      <div class="ab-shop__rim-top" aria-hidden="true"></div>
      <div class="container ab-browser__inner">
        <div class="ab-browser__bar">
          <div class="ab-browser__bar-head">
            <div class="ab-browser__brand">
              <img src="/branding/asset-bench-logo.png" alt="" width="20" height="20" decoding="async" />
              Asset Bench Browser
              <span>— pick a category to scroll through it</span>
            </div>
            <span class="ab-browser__browsing" data-browsing-lbl>Browsing</span>
          </div>
          <div class="ab-browser__cats" role="tablist" aria-label="Shop categories" data-browser-cats>
            ${tabs.map((t) => `<button type="button" role="tab" class="ab-browser__cat" data-shop-tab="${esc(t.id)}" aria-selected="false"><span>${esc(t.label)}</span><small data-tab-count="${esc(t.id)}">0</small></button>`).join('')}${links('ab-browser__cat')}
          </div>
        </div>

        <div class="ab-browser__grid" data-browser-grid>
          <div class="ab-coverflow">
            <button type="button" class="ab-coverflow__nav" data-cf-prev aria-label="Previous item">‹</button>
            <div class="ab-coverflow__stage" data-cf-stage></div>
            <button type="button" class="ab-coverflow__nav" data-cf-next aria-label="Next item">›</button>
          </div>
          <div class="ab-spotlight" data-spotlight></div>
        </div>
      </div>
    </section>

    <!-- 3. Filter & Sort Bar (in-flow, no second sticky sub-nav) -->
    <div id="shop-catalogue" class="ab-catalog-bar">
      <div class="container ab-catalog-bar__inner">
        <div class="ab-catalog-tabs" role="tablist" aria-label="Filter catalogue">
          ${tabs.map((t) => `<button type="button" role="tab" class="ab-catalog-tab" data-shop-tab="${esc(t.id)}" aria-selected="false">${esc(t.label)}</button>`).join('')}${links('ab-catalog-tab')}
        </div>
        <div class="ab-catalog-bar__right">
          <select class="ab-catalog-sort" data-sort aria-label="Sort catalogue">
            <option value="popular">Popular</option>
            <option value="newest">Newest</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
          <button type="button" class="ab-basket-trigger" data-basket-open>
            🛒 Basket <span class="ab-basket-trigger__badge" data-basket-count hidden>0</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 4. Responsive 3-4 Column Product Grid -->
    <section class="container ab-grid-section" aria-label="Asset catalogue">
      <div class="ab-grid-head">
        <h2 data-grid-heading>All Assets &amp; Packs <span>(0)</span></h2>
        <button type="button" class="ab-cam-chip" data-cam-clear hidden></button>
      </div>
      <div class="ab-prod-grid" data-prod-grid></div>
    </section>

    ${shop ? '' : shopExtras()}
  `;

  container.appendChild(root);

  const basket = shop ? { open() {}, destroy() {} } : mountBasketDrawer(root);
  const stopOrderTracker = shop ? () => {} : mountStripeReturnTracker(root.querySelector('[data-order-tracker]'));

  const heroStill = root.querySelector('[data-hero-still]');
  const heroCamLbl = root.querySelector('[data-hero-cam-lbl]');
  const camResetBtn = root.querySelector('[data-cam-reset]');
  const camHintEl = root.querySelector('[data-cam-hint]');
  const camCountEl = root.querySelector('[data-cam-count]');
  const browsingLbl = root.querySelector('[data-browsing-lbl]');
  const browserGrid = root.querySelector('[data-browser-grid]');
  const cfStage = root.querySelector('[data-cf-stage]');
  const spotlightEl = root.querySelector('[data-spotlight]');
  const gridHeading = root.querySelector('[data-grid-heading]');
  const camClearBtn = root.querySelector('[data-cam-clear]');
  const prodGrid = root.querySelector('[data-prod-grid]');
  const studioTrack = root.querySelector('[data-studio-track]');
  const sortSelect = root.querySelector('[data-sort]');

  let allItems = [];
  let itemById = new Map();

  const cleanupCardViewers = () => {
    disposeActiveViewer();
    cardViewerCleanups.forEach((fn) => fn());
    cardViewerCleanups = [];
  };

  function getScopedForBrowser() {
    if (selectedTab === 'all') return allItems;
    return allItems.filter((x) => x.tab === selectedTab);
  }

  function getFilteredGridItems() {
    const base = allItems.filter((item) => {
      const okTab = selectedTab === 'all' || item.tab === selectedTab;
      const okCam = !selectedCamera || item.cameras.includes(selectedCamera);
      return okTab && okCam;
    });
    return [...base].sort((a, b) => {
      if (sortBy === 'newest') return b.releaseOrder - a.releaseOrder;
      if (sortBy === 'price-asc') return a.priceNum - b.priceNum || b.popularity - a.popularity;
      if (sortBy === 'price-desc') return b.priceNum - a.priceNum || b.popularity - a.popularity;
      return b.popularity - a.popularity;
    });
  }

  function renderBrowser() {
    const scoped = getScopedForBrowser();
    const tabMeta = tabs.find((t) => t.id === selectedTab) || tabs[0];
    browsingLbl.textContent = `Browsing: ${tabMeta.label} (${scoped.length})`;

    if (!scoped.length) {
      cfStage.innerHTML = '<p class="vlt-empty">No items in this category yet.</p>';
      spotlightEl.innerHTML = '';
      return;
    }

    const total = scoped.length;
    browserIndex = ((browserIndex % total) + total) % total;
    const active = scoped[browserIndex];
    const prev = scoped[(browserIndex - 1 + total) % total];
    const next = scoped[(browserIndex + 1) % total];
    const isWide = Boolean(active.isWideMap || selectedTab === 'maps');
    if (browserGrid) browserGrid.classList.toggle('ab-browser__grid--wide', isWide);

    const activeSrc = active.posterHq || active.poster;
    const prevSrc = prev.posterHq || prev.poster;
    const nextSrc = next.posterHq || next.poster;

    cfStage.innerHTML = `
      <div class="ab-coverflow__plinth" aria-hidden="true"></div>
      ${total >= 3 ? `<button type="button" class="ab-coverflow__peek ab-coverflow__peek--prev${prev.coverFit ? ' is-cover' : ''}${isWide ? ' is-wide' : ''}" data-cf-prev aria-label="Previous: ${esc(prev.name)}"><img src="${esc(prevSrc)}" alt="" loading="lazy" decoding="async" width="${isWide ? 480 : 240}" height="${isWide ? 320 : 240}" /></button>` : ''}
      ${total >= 2 ? `<button type="button" class="ab-coverflow__peek ab-coverflow__peek--next${next.coverFit ? ' is-cover' : ''}${isWide ? ' is-wide' : ''}" data-cf-next aria-label="Next: ${esc(next.name)}"><img src="${esc(nextSrc)}" alt="" loading="lazy" decoding="async" width="${isWide ? 480 : 240}" height="${isWide ? 320 : 240}" /></button>` : ''}
      <a class="ab-coverflow__main${active.coverFit ? ' is-cover' : ''}${isWide ? ' is-wide' : ''}" href="${esc(active.viewHref)}" aria-label="Open ${esc(active.name)}">
        <div class="ab-shop__rim-top" aria-hidden="true"></div>
        <img src="${esc(activeSrc)}" alt="${esc(active.name)}" loading="eager" decoding="async" width="${isWide ? 1024 : 560}" height="${isWide ? 683 : 560}" />
        ${saleStickerHtml(active.priceNum, active.was)}
        ${mapAnglePillHtml(active.mapAngle)}
        ${active.is3D ? '<span class="ab-coverflow__badge">3D</span>' : ''}
        ${active.isDesktopApp ? '<span class="ab-coverflow__badge">WINDOWS .EXE</span>' : ''}
      </a>
    `;

    const counter = `${String(browserIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    const primaryActionHtml = active.direct
      ? `<a class="ab-btn ab-btn--primary" href="${esc(active.direct.href)}"${active.direct.file ? ' download' : ''}>⬇ ${esc(active.direct.label)}</a>
         <a class="ab-btn ab-btn--surface" href="${esc(active.viewHref)}">Open ${esc(active.name)} →</a>`
      : active.isDesktopApp
      ? `<a class="ab-btn ab-btn--primary" href="${esc(active.directCheckoutHref)}">⬇ Buy Windows Edition · ${esc(active.priceLabel)}</a>
         <a class="ab-btn ab-btn--surface" href="${esc(active.viewHref)}">View Desktop Details →</a>`
      : `<a class="ab-btn ab-btn--primary" href="${esc(active.viewHref)}">Open ${esc(active.name)} →</a>
         <button type="button" class="ab-btn ab-btn--surface" data-basket-add="${esc(active.id)}">🛒 Add · ${esc(active.priceLabel)}</button>`;
    spotlightEl.innerHTML = `
      <div class="ab-spotlight__meta">
        <span class="ab-spotlight__cat">${esc(active.category)}</span>
        <span class="ab-spotlight__pill ab-spotlight__pill--gold">${counter}</span>
        <span class="ab-spotlight__pill">${wasPriceHtml(active.priceNum, active.was)}${esc(active.priceLabel)}</span>
      </div>
      <h2>${esc(active.name)}</h2>
      <p class="ab-spotlight__desc">${esc(active.longDesc)}</p>
      ${active.sample ? `<audio class="ab-pcard__audio" controls preload="none" src="${esc(active.sample)}"></audio>` : ''}
      <div class="ab-spotlight__acts">
        ${primaryActionHtml}
        <button type="button" class="ab-btn ab-btn--gold-outline" data-cf-surprise ${total <= 1 ? 'disabled' : ''}>🔀 Surprise me</button>
      </div>
      <select class="ab-spotlight__jump" data-cf-jump aria-label="Jump directly to product">
        ${scoped.map((it, i) => `<option value="${i}"${i === browserIndex ? ' selected' : ''}>${String(i + 1).padStart(2, '0')} · ${esc(it.name)} (${esc(it.priceLabel)})</option>`).join('')}
      </select>
      <p class="ab-spotlight__hint">Scrolling ${total} ${total === 1 ? 'item' : 'items'} in ${esc(tabMeta.label.toLowerCase())} · use ‹ › or click side cards to flick through</p>
    `;
  }

  function renderStudioStrip() {
    if (!studioTrack) return;
    const studioItems = allItems.filter((x) => x.tab === 'studio');
    studioTrack.innerHTML = studioItems.map((s) => `
      <article class="ab-studio-card">
        <a class="ab-studio-card__pic" href="${esc(s.viewHref)}" tabindex="-1" aria-hidden="true"><img src="${esc(s.poster)}" alt="" width="1024" height="1024" loading="lazy" decoding="async" /></a>
        <div>
          <div class="ab-studio-card__top">
            <span class="ab-studio-card__ico" aria-hidden="true">${s.icon || '🏭'}</span>
            <span class="ab-studio-card__price">${esc(s.priceLabel)}</span>
          </div>
          <h3>${esc(s.name)}</h3>
          <p>${esc(s.shortDesc)}</p>
          ${s.deliverablesLine ? `<p class="ab-studio-card__deliv">${esc(s.deliverablesLine)}</p>` : ''}
        </div>
        <div class="ab-studio-card__foot">
          <span class="ab-studio-card__eta">⏱ ${esc(s.eta || '1–24 hr')}</span>
          <div class="ab-studio-card__acts">
            <button type="button" class="ab-studio-card__cart" data-basket-add="${esc(s.id)}" aria-label="Add ${esc(s.name)} to basket" title="Add to basket">${BASKET_ICON_SVG}</button>
            <a class="ab-studio-card__cta" href="${esc(s.viewHref)}">Order →</a>
          </div>
        </div>
      </article>
    `).join('');
  }

  function renderAll() {
    cleanupCardViewers();
    allItems = shop ? shop.items() : buildAllCatalogItems(studioLiveMap);
    itemById = new Map(allItems.map((x) => [x.id, x]));

    // Tab counts & active states
    for (const tab of tabs) {
      const count = tab.id === 'all' ? allItems.length : allItems.filter((x) => x.tab === tab.id).length;
      root.querySelectorAll(`[data-tab-count="${tab.id}"]`).forEach((el) => { el.textContent = String(count); });
    }
    root.querySelectorAll('[data-shop-tab]').forEach((btn) => {
      const on = btn.dataset.shopTab === selectedTab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });

    // Camera filter UI & Hero BenchBot angle swap (static WebP, zero WebGL!)
    const camMeta = angles.find((c) => c.id === selectedCamera) || null;
    root.querySelectorAll('[data-cam]').forEach((btn) => {
      const on = btn.dataset.cam === selectedCamera;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    camResetBtn.hidden = !selectedCamera;
    const camMatches = selectedCamera ? allItems.filter((x) => x.cameras.includes(selectedCamera)).length : allItems.length;
    camCountEl.textContent = `${camMatches} ${camMatches === 1 ? one : many}`;
    camHintEl.textContent = camMeta ? camMeta.hint : 'Click any camera view to filter matching packs in the grid below.';
    if (heroStill) heroStill.src = versionedUrl((camMeta || angles[0]).still);
    if (heroCamLbl) heroCamLbl.textContent = camMeta ? `${camMeta.label} camera ready` : (shop ? 'Featured pack' : 'Featured 3D character');
    if (shop) {
      const f = camMeta || angles[0];
      root.querySelector('[data-hero-name]').textContent = f.name;
      root.querySelector('[data-hero-link]').setAttribute('href', f.href);
    }

    // Coverflow Browser
    renderBrowser();

    // Main Product Grid
    const gridItems = getFilteredGridItems();
    const tabLabel = selectedTab === 'all' ? 'All Assets & Packs' : (tabs.find((t) => t.id === selectedTab)?.label || 'Shop');
    gridHeading.innerHTML = `${esc(tabLabel)} <span>(${gridItems.length})</span>`;
    camClearBtn.hidden = !selectedCamera;
    if (selectedCamera) camClearBtn.textContent = `Camera: ${selectedCamera} ×`;

    prodGrid.classList.toggle('ab-prod-grid--maps', selectedTab === 'maps');
    prodGrid.innerHTML = gridItems.length
      ? gridItems.map(productCardHtml).join('')
      : '<p class="vlt-empty">No matching items for this filter yet.</p>';

    renderStudioStrip();
  }

  // Event delegation across Shop
  root.addEventListener('click', (e) => {
    const camBtn = e.target.closest('[data-cam]');
    if (camBtn) {
      const next = camBtn.dataset.cam;
      selectedCamera = selectedCamera === next ? null : next;
      renderAll();
      return;
    }
    if (e.target.closest('[data-cam-reset]') || e.target.closest('[data-cam-clear]')) {
      selectedCamera = null;
      renderAll();
      return;
    }

    const tabBtn = e.target.closest('[data-shop-tab]');
    if (tabBtn) {
      const next = tabBtn.dataset.shopTab;
      if (next && next !== selectedTab) {
        selectedTab = next;
        browserIndex = 0;
        try {
          const u = new URL(window.location.href);
          if (next === defaultTab) u.searchParams.delete('tab');
          else u.searchParams.set('tab', next);
          window.history.replaceState(null, '', u.pathname + u.search);
        } catch {}
        renderAll();
      }
      return;
    }

    if (e.target.closest('[data-cf-prev]')) {
      browserIndex -= 1;
      renderBrowser();
      return;
    }
    if (e.target.closest('[data-cf-next]')) {
      browserIndex += 1;
      renderBrowser();
      return;
    }
    if (e.target.closest('[data-cf-surprise]')) {
      const scoped = getScopedForBrowser();
      if (scoped.length > 1) {
        let next = Math.floor(Math.random() * scoped.length);
        if (next === browserIndex) next = (next + 1) % scoped.length;
        browserIndex = next;
        renderBrowser();
      }
      return;
    }

    const scrollBtn = e.target.closest('[data-strip-scroll]');
    if (scrollBtn) {
      studioTrack?.scrollBy({ left: Number(scrollBtn.dataset.stripScroll) || 320, behavior: 'smooth' });
      return;
    }

    if (e.target.closest('[data-basket-open]')) {
      basket.open();
      return;
    }

    const addBtn = e.target.closest('[data-basket-add]');
    if (addBtn) {
      const item = itemById.get(addBtn.dataset.basketAdd);
      if (item) {
        addToBasket(item);
        const prev = addBtn.innerHTML;
        addBtn.textContent = addBtn.classList.contains('ab-studio-card__cart') ? '✓' : '✓ Added';
        addBtn.classList.add('is-added');
        setTimeout(() => {
          addBtn.innerHTML = prev;
          addBtn.classList.remove('is-added');
        }, 1200);
      }
      return;
    }

    // On-demand single-active-viewer 3D Spin right inside a product card
    const spinBtn = e.target.closest('[data-card-spin]');
    if (spinBtn) {
      e.preventDefault();
      e.stopPropagation();
      const card = spinBtn.closest('.ab-pcard');
      const stage = card?.querySelector('[data-card-stage]');
      const modelUrl = card?.dataset.modelUrl;
      const posterUrl = card?.dataset.posterUrl;
      const ver = card?.dataset.modelVer || VAULT_ASSET_VERSION;
      if (!stage || !modelUrl) return;

      if (stage.dataset.mode === 'live') {
        disposeActiveViewer();
        return;
      }

      const imgLink = stage.querySelector('.ab-pcard__img-link');
      if (imgLink) imgLink.hidden = true;
      spinBtn.textContent = '…';
      spinBtn.disabled = true;

      const controller = mountViewer(stage, posterUrl, modelUrl, () => {
        spinBtn.disabled = false;
        spinBtn.textContent = '× 3D';
        spinBtn.classList.add('is-live');
      }, {
        version: ver,
        showLaunchButton: false,
        onDispose: () => {
          if (imgLink) imgLink.hidden = false;
          spinBtn.disabled = false;
          spinBtn.textContent = '⟳ 3D';
          spinBtn.classList.remove('is-live');
        },
      });
      cardViewerCleanups.push(controller);
      controller.start();
    }
  });

  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-cf-jump]')) {
      browserIndex = Number(e.target.value) || 0;
      renderBrowser();
    }
  });

  sortSelect?.addEventListener('change', () => {
    sortBy = sortSelect.value || 'popular';
    renderAll();
  });

  root.querySelector('[data-browser]')?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); browserIndex -= 1; renderBrowser(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); browserIndex += 1; renderBrowser(); }
  });

  root.querySelector('[data-tripo-banner]')?.addEventListener('click', () => trackApiEvent('tripo_banner_click'));

  renderAll();
  if (urlTab && tabs.some((t) => t.id === urlTab)) {
    requestAnimationFrame(() => {
      const target = root.querySelector('[data-browser]') || root.querySelector('[data-prod-grid]');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (new URLSearchParams(location.search).get('basket') === '1') {
    basket.open();
  }

  const done = () => {
    disposed = true;
    cleanupCardViewers();
    stopOrderTracker();
    basket.destroy();
  };
  if (shop) {
    root.querySelector('[data-basket-open]')?.remove();
    return done;
  }

  // Pull live Studio readiness so any product marked "Testing" (liveEnabled: false) is hidden from public view.
  fetch('/api/shop-orders/catalog')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (disposed || !data?.ok || !Array.isArray(data.products)) return;
      let changed = false;
      for (const p of data.products) {
        if (typeof p.liveEnabled === 'boolean' && studioLiveMap[p.id] !== p.liveEnabled) {
          studioLiveMap[p.id] = p.liveEnabled;
          changed = true;
        }
      }
      if (changed) renderAll();
    })
    .catch(() => {});

  return done;
}
