import { TOOLS, getOrderedTools } from '../shared/config/tools.js';
import { exportAllowance } from '../services/ExportService.js';
import { hasAccess, isUnlocked } from '../shared/config/billing.js';
import { FREE_ALLOWANCES } from '../shared/config/pricing.js';
import { Paywall } from '../shared/components/Paywall.js';
import { ToolOffer } from '../shared/components/ToolOffer.js';
import { DesktopEditionBar } from '../shared/components/DesktopEditionBar.js';
import { ExtensionBar } from '../shared/components/ExtensionBar.js';
import { ToolNews } from '../shared/components/ToolNews.js';
import { ToolGuide } from '../shared/components/ToolGuide.js';
import { mountToolTutorial } from '../shared/components/ToolTutorial.js';
import { SampleModel } from '../shared/components/SampleModel.js';
import { TripoCard } from '../shared/components/TripoCard.js';
import { PartnerCard } from '../shared/components/PartnerCard.js';
import { FbxBridge } from '../shared/fbx/FbxBridge.js';
import { ToolDropAnywhere } from '../shared/components/ToolDropAnywhere.js';
import { ToolNextSteps } from '../shared/components/ToolNextSteps.js';
import { ToolChainCard } from '../shared/components/ToolChainCard.js';
import { ToolClip } from '../shared/components/ToolClip.js';
import { AdSenseAd } from '../shared/components/AdSenseAd.js';
import { AdvertCard, toolAdvertName } from '../shared/components/AdvertCard.js';
import { isWidgetWindowMode, ToolWidgetBar, WidgetWindowChrome } from '../shared/components/ToolWidget.js';
import { initUses, onUsesChange, usesLeft } from '../services/UsesService.js';
import { recordToolOpen } from '../services/UsageService.js';
import { pageSeo } from '../shared/config/seo.js';
import { ToolLayout } from '../shared/components/ToolLayout.js';

const GATED_STATUSES = new Set(['available', 'beta']);

/** Keeps the tab title and search tags in step with in-app navigation (see shared/config/seo.js). */
function applyHead(path) {
  const seo = pageSeo(path);
  document.title = seo.title;
  const set = (selector, attr, value) => document.querySelector(selector)?.setAttribute(attr, value);
  set('meta[name="description"]', 'content', seo.description);
  set('link[rel="canonical"]', 'href', seo.url);
  set('meta[property="og:title"]', 'content', seo.title);
  set('meta[property="og:description"]', 'content', seo.description);
  set('meta[property="og:url"]', 'content', seo.url);
  set('meta[property="og:image"]', 'content', seo.image);
}

const page = (path, load) => async (params, container) => {
  applyHead(path);
  return (await load()).render(container, params);
};

async function mountTool(tool, container, params) {
  if (GATED_STATUSES.has(tool.status)) recordToolOpen(tool.id, location.pathname);
  if (tool.layout === 'v2' && !isWidgetWindowMode()) return mountToolV2(tool, container, params);
  const mod = await import(`../tools/${tool.id}/index.js`);
  const result = await mod.mount(container, params);
  // Drop a file anywhere on the tool, not just on its drop zone (which hides once a model is loaded).
  // (5 Dec 2026: the second, page-wide "Drop files to open" fallback is gone - it stuck open after drops inside framed
  // tools; ToolDropAnywhere covers the page and the frames)
  const stopDrop = ToolDropAnywhere(container);
  // FBX in, GLB out: FBX files are converted before the tool sees them.
  const fbx = FbxBridge(tool, container);
  // No model to hand? Load the AssetBench Robot into the tool (3D tools only; SampleModel.js).
  const sample = SampleModel(tool, container);
  // Interactive in-tool tutorial for every tool that doesn't already mount its own StudioTutorial
  const tutorial = isWidgetWindowMode() ? null : mountToolTutorial(tool, container);
  // PRICE-06: Show remaining free downloads before the paywall triggers (updates live, hides when unlocked or free).
  let stopUsesChip = null;
  let usesChip = null;
  if (!isWidgetWindowMode() && !tool.free && GATED_STATUSES.has(tool.status) && !isUnlocked(tool.id)) {
    usesChip = document.createElement('a');
    usesChip.href = '/pricing';
    usesChip.className = 'tool-uses-chip';
    usesChip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;text-decoration:none;border:1px solid rgba(245,158,11,0.38);background:rgba(245,158,11,0.1);color:#fcd34d;white-space:nowrap;';
    const renderUses = () => {
      if (isUnlocked(tool.id)) {
        usesChip.hidden = true;
        return;
      }
      const left = usesLeft(tool.id);
      usesChip.hidden = false;
      const monthly = exportAllowance();
      if (monthly) {
        usesChip.textContent = !monthly.signedIn ? `${monthly.limit} free exports a month` : monthly.left ? `${monthly.left} of ${monthly.limit} free exports left this month` : 'Free exports used · See plans';
        return;
      }
      usesChip.textContent = left > 0
        ? `${left} of ${FREE_ALLOWANCES.toolDownloads} free downloads left`
        : 'Free downloads used · Unlock';
    };
    renderUses();
    stopUsesChip = onUsesChange(renderUses);
  }

  // 16 Nov review ("five stacked notices before the tool"): only these helpers stay above it, side by side in
  // one row; the widget, extension and unlock notices go straight under the tool.
  if (fbx || sample || tutorial || usesChip) {
    const prelude = document.createElement('div');
    prelude.className = 'tool-prelude';
    prelude.append(...[sample, fbx, tutorial?.button, usesChip].filter(Boolean));
    container.prepend(prelude);
  }
  // SEO-05: Ensure every mounted tool page (including iframe tools) keeps a semantic runtime H1 matching the tool name.
  if (!isWidgetWindowMode() && !container.querySelector('h1')) {
    const h1 = document.createElement('h1');
    h1.className = 'tool-page__title tool-shell-h1';
    h1.style.cssText = 'font-size:clamp(1.15rem,2vw,1.45rem);font-weight:700;margin:0 0 10px;padding:0 16px;letter-spacing:-0.01em;';
    h1.textContent = tool.name;
    container.prepend(h1);
  }
  if (isWidgetWindowMode()) {
    const isEmbeddedFrame = new URLSearchParams(location.search).get('embedded') === '1';
    if (!isEmbeddedFrame) container.prepend(WidgetWindowChrome(tool));
    else {
      document.body.classList.add('is-tool-widget', 'is-embedded-tool-widget');
      document.body.dataset.wsize = new URLSearchParams(location.search).get('wsize') || 'm';
    }
    return result;
  }
  // Extra Next-Tool Dropdown Widget Card + Small AI Tool Suggestion Strip on every tool page
  const chainCard = ToolChainCard(tool);
  if (chainCard) container.append(chainCard.el);
  // Under the tool, in one group: free downloads left / unlock, Windows Desktop Edition, Chrome extension, pop-out widget.
  const extras = [ToolOffer(tool), DesktopEditionBar(tool), ExtensionBar(tool), ToolWidgetBar(tool)].filter(Boolean);
  if (extras.length) {
    const after = document.createElement('div');
    after.className = 'tool-after';
    after.append(...extras);
    container.append(after);
  }
  // Need a model? Tripo (affiliate) on the 3D tools, straight under the tool.
  const tripo = TripoCard(tool);
  if (tripo) container.append(tripo);
  // ...or, on the other 3D tools, our own affiliate programme in the same place (config/partners.js).
  const partner = PartnerCard(tool);
  if (partner) container.append(partner);
  // The tool's 5-second clip, straight under it.
  const clip = ToolClip(tool);
  if (clip) container.append(clip);
  // The tools people run next, and the API for doing it in bulk.
  const next = ToolNextSteps(tool);
  if (next) container.append(next);
  // How-to guide and FAQs, then editorial news and pro tips
  const guide = ToolGuide(tool);
  if (guide) container.append(guide);
  // Editorial news, updates, and pro tips for this tool
  const news = ToolNews(tool);
  if (news) container.append(news);
  // One ad, below the whole tool — never between its controls, preview or downloads.
  const ad = AdSenseAd({ placement: 'tool', toolId: tool.id });
  if (ad) container.append(ad);
  // Its own advert card, pushed by API like the homepage's (AdvertCard.js), at the very bottom: as wide as the
  // next-steps cards (27 Oct, user: "append one at the bottom of every tool, the width of the cards on a row").
  const advert = document.createElement('section');
  advert.className = 'tool-advert';
  advert.append(AdvertCard(toolAdvertName(tool.id)));
  container.append(advert);
  return () => {
    stopDrop();
    stopUsesChip?.();
    tutorial?.destroy();
    chainCard?.destroy();
    if (typeof result === 'function') result();
  };
}

/**
 * A tool on the shared layout (tools.js `layout: 'v2'`, ToolLayout.js). The same shared parts as mountTool, in the
 * layout's slots: the tool's own cards first, then tips, What next?, How it works + Questions, a closed "More from
 * this tool" (tutorial, next-tool picker, extension, pop-out widget, clip, news, Cloud API) and the unlock panel.
 * Downloads are still counted and gated by DownloadGate, as on every tool.
 */
async function mountToolV2(tool, container, params) {
  const mod = await import(`../tools/${tool.id}/index.js`);
  const layout = ToolLayout(tool, mod.layout ?? {});
  container.innerHTML = '';
  container.append(layout.el);
  const result = await mod.mount(layout.toolArea, params);
  const stopDrop = ToolDropAnywhere(layout.toolArea);
  const helpers = [FbxBridge(tool, layout.toolArea), SampleModel(tool, layout.toolArea)].filter(Boolean);
  layout.slot('helpers').append(...helpers);

  const next = ToolNextSteps(tool);
  const api = next?.querySelector('.tool-next__api');
  if (next) {
    api?.remove();
    if (next.querySelector('.tool-next__item')) layout.slot('next').append(next);
  }
  const guide = ToolGuide(tool);
  if (guide) { guide.classList.remove('container'); guide.setAttribute('aria-label', 'How it works and questions'); layout.slot('guide').append(guide); }

  // Kept, but out of the tool area (16 Dec 2026 brief): nothing here is deleted
  const tutorial = mountToolTutorial(tool, layout.toolArea, { autoStart: false });
  const chainCard = ToolChainCard(tool);
  const more = [tutorial?.button, chainCard?.el, DesktopEditionBar(tool), ExtensionBar(tool), ToolWidgetBar(tool), TripoCard(tool), PartnerCard(tool), ToolClip(tool), ToolNews(tool), api].filter(Boolean);
  if (more.length) {
    layout.slot('more').append(...more);
    layout.slot('more-wrap').hidden = false;
  }
  const offer = ToolOffer(tool);
  if (offer) { layout.slot('unlock').append(offer); layout.slot('unlock').hidden = false; }

  const ad = AdSenseAd({ placement: 'tool', toolId: tool.id });
  if (ad) layout.slot('after').append(ad);
  const advert = document.createElement('section');
  advert.className = 'tool-advert';
  advert.append(AdvertCard(toolAdvertName(tool.id)));
  layout.slot('after').append(advert);
  return () => {
    stopDrop();
    tutorial?.destroy();
    chainCard?.destroy();
    layout.destroy();
    if (typeof result === 'function') result();
  };
}

/**
 * Route table. Static pages and tools are all dynamically imported with
 * literal (or single-variable-segment) specifiers so Vite can statically
 * analyze and code-split them — each tool's dependencies (e.g. Three.js,
 * glTF Transform for Optimise GLB) are only downloaded when a user
 * actually visits that tool.
 */
export const routes = [
  {
    path: '/',
    handler: page('/', () => import('../pages/home/HomePage.js')),
  },
  {
    path: '/tools',
    handler: page('/tools', () => import('../pages/tools/ToolsPage.js')),
  },
  {
    path: '/desktop',
    handler: page('/desktop', () => import('../pages/desktop/DesktopPage.js')),
  },
  {
    path: '/free-assets', // not /assets: that folder holds the built JS and CSS
    handler: page('/free-assets', () => import('../pages/assets/AssetsPage.js')),
  },
  {
    path: '/free-assets/:slug',
    handler: async (params, container) => {
      const mod = await import('../pages/assets/LibraryPage.js'); // brings the page's title and description
      applyHead(`/free-assets/${params.slug}`);
      return mod.render(container, params);
    },
  },
  {
    path: '/guides',
    handler: page('/guides', () => import('../pages/guides/GuidesPage.js')),
  },
  {
    path: '/guides/:slug',
    handler: async (params, container) => {
      applyHead(`/guides/${params.slug}`);
      return (await import('../pages/guides/GuidesPage.js')).render(container, params);
    },
  },
  {
    path: '/news',
    handler: page('/news', () => import('../pages/news/NewsPage.js')),
  },
  {
    path: '/news/assetbench',
    handler: page('/news', () => import('../pages/news/NewsPage.js')),
  },
  {
    path: '/news/api-docs',
    handler: page('/news', () => import('../pages/news/NewsPage.js')),
  },
  {
    path: '/news/desk',
    handler: page('/news', () => import('../pages/news/NewsPage.js')),
  },
  {
    path: '/news/category/:category',
    handler: async (params, container) => {
      applyHead(`/news/category/${params.category}`);
      return (await import('../pages/news/NewsPage.js')).render(container, params);
    },
  },
  {
    path: '/news/:slug',
    handler: async (params, container) => {
      applyHead(`/news/${params.slug}`);
      return (await import('../pages/news/NewsPage.js')).render(container, params);
    },
  },
  {
    path: '/tripo-to-game-ready',
    handler: page('/tripo-to-game-ready', () => import('../pages/tripo/TripoPage.js')),
  },
  {
    path: '/about',
    handler: page('/about', () => import('../pages/about/AboutPage.js')),
  },
  {
    path: '/pricing',
    handler: page('/pricing', () => import('../pages/pricing/PricingPage.js')),
  },
  // 1 Dec 2026 (user: "remove the media page"): gone; public/_redirects sends /media home too.
  { path: '/media', handler: async () => { location.replace('/'); } },
  // 2 Dec 2026 (user: "remove the media and 2D& iso pages from the website and menu"): its tools are all on /tools.
  { path: '/2d-games', handler: async () => { location.replace('/tools'); } },
  {
    path: '/shop',
    handler: page('/shop', async () => { await (await import('../pages/vault/liveListings.js')).loadLiveListings(); return import('../pages/vault/VaultPage.js'); }),
  },
  {
    path: '/shop/:slug',
    handler: async (params, container) => {
      applyHead(`/shop/${params.slug}`);
      await (await import('../pages/vault/liveListings.js')).loadLiveListings();
      return (await import('../pages/vault/ShopItemPage.js')).render(container, params);
    },
  },
  {
    path: '/robot-lair',
    handler: page('/robot-lair', () => import('../pages/vault/RobotLairPage.js')),
  },
  {
    path: '/vault',
    // Live listings first (pages/vault/liveListings.js): the Shop page builds its lists from ASSETS when it loads.
    handler: page('/shop', async () => { await (await import('../pages/vault/liveListings.js')).loadLiveListings(); return import('../pages/vault/VaultPage.js'); }),
  },
  {
    // 🛒 Multi-item Shop Basket checkout confirmation & download hub (worker/basketCheckout.js).
    path: '/basket/thanks',
    handler: page('/basket/thanks', () => import('../pages/vault/BasketThanksPage.js')),
  },
  {
    // 💷 21 Nov: where Stripe sends a buyer after the £3 character-pack payment link (worker/packs.js).
    path: '/vault/thanks',
    handler: page('/vault/thanks', async () => { await (await import('../pages/vault/liveListings.js')).loadLiveListings(); return import('../pages/vault/PackThanksPage.js'); }),
  },
  {
    // 20 Nov: each 3D character's product sheet. The build already wrote /vault/models/<id>.html and listed it in the
    // sitemap, but no route rendered it, so the live page was blank under the header.
    path: '/vault/models/:id',
    handler: async (params, container) => {
      applyHead(`/vault/models/${params.id}`);
      await (await import('../pages/vault/liveListings.js')).loadLiveListings();
      return (await import('../pages/vault/ModelPage.js')).render(container, params);
    },
  },
  {
    path: '/contact',
    handler: page('/contact', () => import('../pages/contact/ContactPage.js')),
  },
  // 🎮 Asset Bench Indie Games Showcase (£2 one-off hosting, encrypted /dl/ gateway)
  {
    path: '/games',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, {}),
  },
  {
    path: '/games/submit',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, { sub: 'submit' }),
  },
  {
    path: '/games/manage',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, { sub: 'manage' }),
  },
  {
    path: '/games/admin',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, { sub: 'admin' }),
  },
  {
    path: '/games/auth/magic',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, { sub: 'magic' }),
  },
  {
    path: '/games/:studioSlug/:gameSlug',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, params),
  },
  {
    path: '/games/:studioSlug',
    handler: async (params, container) => (await import('../pages/games/GamesPage.js')).render(container, params),
  },
  {
    path: '/terms',
    handler: page('/terms', () => import('../pages/terms/TermsPage.js')),
  },
  // 💳 Stripe (16 Nov 2026): the thank-you page after checkout, and lost keys / receipts / Team.
  {
    path: '/thanks',
    handler: page('/thanks', () => import('../pages/thanks/ThanksPage.js')),
  },
  {
    path: '/buy',
    handler: page('/buy', () => import('../pages/buy/BuyPage.js')),
  },
  {
    path: '/account',
    handler: page('/account', () => import('../pages/account/AccountPage.js')),
  },
  {
    path: '/account/:section',
    handler: page('/account', () => import('../pages/account/AccountPage.js')),
  },
  {
    path: '/keys',
    handler: page('/keys', () => import('../pages/keys/KeysPage.js')),
  },
  {
    path: '/refunds',
    handler: page('/refunds', () => import('../pages/refunds/RefundsPage.js')),
  },
  {
    path: '/privacy',
    handler: page('/privacy', () => import('../pages/privacy/PrivacyPage.js')),
  },
  {
    path: '/backroom',
    handler: async (params, container) => {
      return (await import('../pages/backroom/BackroomPage.js')).render(container, params);
    },
  },
  {
    path: '/wizard-compare',
    handler: page('/wizard-compare', () => import('../pages/wizard-compare/WizardComparePage.js')),
  },
  {
    path: '/colouring-widget',
    handler: async (params, container) => {
      document.title = 'Action Colouring Widget — Asset Bench';
      return (await import('../pages/widget-preview/ColouringWidgetPreviewPage.js')).render(container, params);
    },
  },
  {
    path: '/illustration',
    handler: async (params, container) => {
      const { IllustrationApp } = await import('../illustration/IllustrationApp.js');
      return IllustrationApp(container);
    },
  },
  // 3 Dec 2026: old /retarget-baker removed; redirect legacy routes to our latest baker (/fbx-retarget-animation).
  { path: '/retarget-baker', handler: async () => { location.replace('/fbx-retarget-animation'); } },
  { path: '/retarget-baker-studio', handler: async () => { location.replace('/fbx-retarget-animation'); } },
  // 23 Nov 2026: Model to Isometric merged into Model → Isometric Sprites (public/_redirects does the same for visitors).
  { path: '/model-to-isometric', handler: async () => { location.replace('/model-to-iso-sprites'); } },
  // 14 Dec 2026: Variant Forge removed; redirect legacy links to Texture Rewrapper.
  { path: '/variant-forge', handler: async () => { location.replace('/texture-rewrapper'); } },
  ...TOOLS.map((tool) => ({
    path: tool.route,
    handler: async (params, container) => {
      applyHead(tool.route);
      if (tool.status === 'paused') return pausedTool(tool, container); // taken down for now (tools.js)
      // Every tool always opens and fully functions; DownloadGate pops up the pricing modal when free downloads are used.
      if (GATED_STATUSES.has(tool.status)) await initUses();
      return mountTool(tool, container, params);
    },
  })),
];

/** A paused tool's page: it's temporarily unavailable, with links to similar live tools. Not indexed meanwhile. */
function pausedTool(tool, container) {
  document.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex, follow');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const similar = getOrderedTools().filter((t) => t.category === tool.category && t.id !== tool.id).slice(0, 3);
  container.innerHTML = `
    <section class="container tool-paused">
      <p class="tool-paused__eyebrow">Temporarily unavailable</p>
      <h1>${esc(tool.name)} is taking a short break</h1>
      <p class="tool-paused__lede">We've taken ${esc(tool.name)} down for a little while. It'll be back soon - in the meantime these tools might help.</p>
      <div class="tool-paused__links">
        ${similar.map((t) => `<a class="btn btn--secondary" href="${t.route}">${esc(t.name)}</a>`).join('')}
        <a class="btn btn--primary" href="/tools">See all tools</a>
      </div>
    </section>`;
}

export async function notFound(container) {
  return (await import('../pages/not-found/NotFoundPage.js')).render(container);
}
