import { TOOLS, getOrderedTools } from '../shared/config/tools.js';
import { hasAccess } from '../shared/config/billing.js';
import { Paywall } from '../shared/components/Paywall.js';
import { ToolOffer } from '../shared/components/ToolOffer.js';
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
import { ToolClip } from '../shared/components/ToolClip.js';
import { AdSenseAd } from '../shared/components/AdSenseAd.js';
import { AdvertCard, toolAdvertName } from '../shared/components/AdvertCard.js';
import { isWidgetWindowMode, ToolWidgetBar, WidgetWindowChrome } from '../shared/components/ToolWidget.js';
import { initUses } from '../services/UsesService.js';
import { recordToolOpen } from '../services/UsageService.js';
import { pageSeo } from '../shared/config/seo.js';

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
  const mod = await import(`../tools/${tool.id}/index.js`);
  const result = await mod.mount(container, params);
  // Drop a file anywhere on the tool, not just on its drop zone (which hides once a model is loaded).
  const stopDrop = ToolDropAnywhere(container);
  installFileDropFallback(container);
  // FBX in, GLB out: FBX files are converted before the tool sees them.
  const fbx = FbxBridge(tool, container);
  // No model to hand? Load the AssetBench Robot into the tool (3D tools only; SampleModel.js).
  const sample = SampleModel(tool, container);
  // Interactive in-tool tutorial for every tool that doesn't already mount its own StudioTutorial
  const tutorial = isWidgetWindowMode() ? null : mountToolTutorial(tool, container);
  // 16 Nov review ("five stacked notices before the tool"): only these helpers stay above it, side by side in
  // one row; the widget, extension and unlock notices go straight under the tool.
  if (fbx || sample || tutorial) {
    const prelude = document.createElement('div');
    prelude.className = 'tool-prelude';
    prelude.append(...[sample, fbx, tutorial?.button].filter(Boolean));
    container.prepend(prelude);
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
  // Under the tool, in one group: free downloads left / unlock, the Chrome extension, the pop-out widget.
  const extras = [ToolOffer(tool), ExtensionBar(tool), ToolWidgetBar(tool)].filter(Boolean);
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
    tutorial?.destroy();
    if (typeof result === 'function') result();
  };
}

/** Give file based tools a page-wide drop target when their own dropzone did not handle the files. */
function installFileDropFallback(container) {
  const hint = document.createElement('div');
  hint.className = 'tool-file-drop-hint';
  hint.textContent = 'Drop files to open';
  hint.hidden = true;
  container.append(hint);
  const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
  const ownDropzone = (target) => target instanceof Element && target.closest(
    '.dropzone,[data-drop],.upload-dropzone,.file-dropzone,[class*="dropzone"]'
  );
  container.addEventListener('dragenter', (event) => {
    if (hasFiles(event)) hint.hidden = false;
  });
  container.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault();
  });
  container.addEventListener('dragleave', (event) => {
    if (!container.contains(event.relatedTarget)) hint.hidden = true;
  });
  container.addEventListener('drop', (event) => {
    hint.hidden = true;
    if (event.defaultPrevented || ownDropzone(event.target)) return;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    const ext = (file) => `.${file.name.split('.').pop().toLowerCase()}`;
    const inputs = [...container.querySelectorAll('input[type="file"]')];
    const input = inputs.find((candidate) => {
      const accepts = candidate.accept.toLowerCase().split(',').map((part) => part.trim());
      return files.some((file) => accepts.includes(ext(file)) || accepts.includes('*/*'));
    }) ?? (inputs.length === 1 ? inputs[0] : null);
    if (!input) return;
    event.preventDefault();
    const transfer = new DataTransfer();
    for (const file of (input.multiple ? files : files.slice(0, 1))) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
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
    path: '/vault',
    // Live listings first (pages/vault/liveListings.js): the Shop page builds its lists from ASSETS when it loads.
    handler: page('/shop', async () => { await (await import('../pages/vault/liveListings.js')).loadLiveListings(); return import('../pages/vault/VaultPage.js'); }),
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
