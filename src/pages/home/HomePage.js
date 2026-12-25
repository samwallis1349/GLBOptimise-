import { CATEGORIES, GAME_2D_GROUPS, TOOLS, getOrderedTools, PINNED_ORDER, HELD_BELOW, getToolById } from '../../shared/config/tools.js';
import { BentoCard } from '../../shared/components/BentoCard.js';
import { homeSections, advertPlaces, sectionSpans, wideSpans, endsRow } from '../../shared/config/homeLayout.js';
import { WinnerCard } from '../../shared/components/WinnerCard.js';
import { cachedUsageCounts, cachedUsageRuns, fetchUsageCounts, formatRunCount, rankByUsage } from '../../services/UsageService.js';
import { initCursorSpotlight } from '../../shared/effects/CursorSpotlight.js';
import { iconSvg } from '../../shared/utils/icons.js';
import { BenchHero } from './bench-hero/BenchHero.js';
import { ColossusHero } from './wizard-hero/ColossusHero.js';
import { DONATE_URL, FREE_USES, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL } from '../../shared/config/billing.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
import { TOOL_PRICE_LABEL } from '../../shared/config/toolProducts.js';
import { AdSenseAd } from '../../shared/components/AdSenseAd.js';
import { VaultStrip } from './VaultStrip.js';
import { FisheyeToolLens } from './FisheyeToolLens.js';
import { ApiKeyCard } from '../../shared/components/ToolApiModal.js';
import { HomeNews, InlineNewsCard } from './HomeNews.js';
import { ShopSwipeWidget } from './ShopSwipeWidget.js';
import { ToolChooser } from './ToolChooser.js';
import { GamesWidget } from './GamesWidget.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

export function render(container) {
  container.innerHTML = '';

  const benchHero = BenchHero({ onAbout: openAboutPopupModal });
  const heroVisual = ColossusHero();
  const toolLens = FisheyeToolLens();
  const toolChooser = ToolChooser();
  const gamesWidget = GamesWidget();
  const homeNews = HomeNews();
  const row2News = InlineNewsCard();
  // The one homepage ad sits below the API section, clear of the hero and the
  // pricing strip. AdSenseAd() returns null when ads are off, so nothing renders.
  const ad = AdSenseAd({ placement: 'homepage' });
  // Hero first, so a visitor sees what Asset Bench is before anything else; the Vault strip follows it
  // (14 Nov, user: "un jumble the top of our homepage"). The share bar is hidden on this page (is-home).
  document.body.classList.add('is-home');
  // 22 Dec 2026 redesign: the bench hero, then finding a tool (browser, chooser), the shop, the ranked grids, and the
  // rest. Every module that was here still is; the shop slider and chooser moved out of the grid section to get room.
  container.append(
    benchHero.element,
    toolLens.element,
    Band('home-find', toolChooser.element),
    Band('home-shop', ShopSwipeWidget()),
    ToolsBlock(row2News.element),
    FreeModelSection(heroVisual.element),
    gamesWidget.element,
    homeNews.element,
    PricingStrip(),
    VaultStrip(),
    ...(ad ? [ad] : []),
    SupportPanel(),
    CTAPanel(),
    ApiKeyBottomSection()
  );

  const disposeSpotlight = initCursorSpotlight(container);
  const disposeBench = benchHero.mount();
  const disposeHero = heroVisual.mount();
  const disposeLens = toolLens.mount();
  const disposeChooser = toolChooser.mount();
  const disposeGames = gamesWidget.mount();

  return () => {
    document.body.classList.remove('is-home');
    disposeSpotlight();
    disposeBench();
    disposeHero();
    disposeLens();
    disposeChooser();
    disposeGames();
    homeNews.dispose();
    row2News.dispose();
  };
}

/** A full-width band holding one of the page's big modules, on the bento tokens. */
function Band(name, el) {
  const section = document.createElement('section');
  section.className = `home-band home-bento container ${name}`;
  section.append(el);
  return section;
}

function openAboutPopupModal(liveCount) {
  const existing = document.getElementById('ab-what-is-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'ab-what-is-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'What is Asset Bench?');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(10,12,18,0.75);backdrop-filter:blur(6px);';

  overlay.innerHTML = `
    <div style="position:relative;width:100%;max-width:520px;background:var(--surface,#141720);border:1px solid var(--border,rgba(255,255,255,0.12));border-radius:16px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.55);color:var(--text,#f5f7fa);">
      <button type="button" data-close aria-label="Close" style="position:absolute;top:12px;right:12px;z-index:2;width:32px;height:32px;border-radius:999px;border:1px solid rgba(255,255,255,0.18);background:rgba(15,18,26,0.8);color:#fff;font-size:18px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;">&times;</button>
      <img src="/assets/what-is-assetbench.webp?v=20261211" alt="Asset Bench game dev tools" loading="lazy" decoding="async" width="520" height="220" style="width:100%;height:220px;object-fit:cover;display:block;border-bottom:1px solid var(--border,rgba(255,255,255,0.1));" />
      <div style="padding:1.25rem 1.4rem 1.4rem;">
        <span style="display:inline-block;font-size:0.72rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:var(--accent,#ff7a18);margin-bottom:0.4rem;">Game Dev Tools</span>
        <h2 style="margin:0 0 0.6rem;font-size:1.35rem;line-height:1.25;">Browser tools for game-ready 3D &amp; 2D assets</h2>
        <p style="margin:0 0 1rem;font-size:0.95rem;line-height:1.55;color:var(--text-muted,rgba(245,247,250,0.78));">
          Asset Bench is a suite of ${liveCount} fast, browser-based game dev tools. Optimise GLBs, reduce polys, bake PBR maps, inspect rigs, convert sprites, and pack textures — all running locally on your device with zero installs.
        </p>
        <div style="display:flex;justify-content:flex-end;">
          <button type="button" class="btn btn--primary" data-close>Got it</button>
        </div>
      </div>
    </div>
  `;

  const close = () => {
    try { localStorage.setItem('ab_what_is_seen', '1'); } catch { /* ignore */ }
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close]')) close();
  });
  document.body.appendChild(overlay);
}

/** The free rigged Director (ColossusHero), now below the tools rather than beside the page title. */
function FreeModelSection(modelEl) {
  const section = document.createElement('section');
  section.className = 'home-free-model container';
  section.appendChild(modelEl);
  return section;
}

/**
 * The Mockup Studio (20 Nov): the merch mockup tool from AI Studio (source in mockup-studio/, built into
 * public/tools/mockup-studio/), in a frame under the third row of tools. Made once; the frame only loads when near.
 */
let studioEl = null;
function mockupStudio() {
  if (studioEl) return studioEl;
  studioEl = document.createElement('section');
  studioEl.className = 'home-mockup-studio';
  studioEl.style.gridColumn = '1 / -1';
  studioEl.innerHTML = `
    <header class="home-mockup-studio__head"><h2>Mockup Studio</h2><p>Put your art on tees, hoodies, caps, totes, mugs and phone cases. Spin it in 3D and save a PNG. <a class="home-mockup-studio__link" href="/merch-studio">Open Merch Studio tool →</a></p></header>
    <iframe class="home-mockup-studio__frame" data-src="/tools/mockup-studio/index.html?embed=1" title="Asset Bench Mockup Studio" loading="lazy" allow="fullscreen"></iframe>`;
  // PERF-05: Defer loading the embedded Mockup Studio iframe until the user scrolls close to it.
  const frame = studioEl.querySelector('iframe[data-src]');
  const loadFrame = () => {
    if (frame && !frame.getAttribute('src')) {
      frame.setAttribute('src', frame.dataset.src);
    }
  };
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        loadFrame();
        io.disconnect();
      }
    }, { rootMargin: '400px 0px' });
    io.observe(studioEl);
  } else {
    loadFrame();
  }
  return studioEl;
}

function ToolsBlock(row2NewsEl = null) {
  const section = document.createElement('section');
  section.className = 'home-tools home-bento container';
  section.dataset.layoutEditable = '';
  section.dataset.layoutId = 'home-tools';
  section.dataset.layoutName = 'Tools';
  section.setAttribute('data-layout-lock-children', '');

  // 16 Dec 2026 (user): the thin "Browse Categories" menu is gone from the home page; the grid shows every category.

  const grid = document.createElement('div');
  grid.className = 'bento';
  const activeCat = ''; // the category filter went with the Browse Categories menu
  let latestCounts = cachedUsageCounts();
  let latestRuns = cachedUsageRuns();
  // The adverts pushed by API (AdvertCard.js): full-width banners half a tool card tall, one every 6 tools (30 Oct, user:
  // 'an advert banner ... every 6 tools'; was every 3 rows). 'advert' first, then 'advert-2', 'advert-3'... An
  // empty one stays hidden. The worker's /api/banner/slots lists the same places (worker/index.js bannerSlots). Made once and moved back into place when the grid re-ranks.
  const posts = [];
  const postAt = (k) => (posts[k] ??= AdvertCard(k ? `advert-${k + 1}` : 'advert'));
  let row3Advert = null;
  // 1 Dec 2026: the live 3D Model Viewer card is made once and moved back into place when the grid re-ranks (usage
  // counts arriving, category pills), so BenchBot isn't re-downloaded and a model a visitor dropped in stays loaded.
  const liveCards = new Map();
  const row3Post = () => (row3Advert ??= AdvertCard('advert-row-3'));
  // The /tools bento pattern on one ranked list, most downloads first.
  // Grouped by category with a title over each (31 Oct, shared/config/homeLayout.js): ranked by usage inside each
  // section, the first section opening with the big feature card, a banner after every 6 tools at a row end.
  const fill = (counts, runs = latestRuns) => {
    latestCounts = counts;
    latestRuns = runs;
    // 21 Dec 2026: Grid 1 = Most used tools (live runs descending), Grid 2 = New tools, Grid 3 = Top views down.
    const groups = homeSections(getOrderedTools(), activeCat, { runs, views: counts });
    const places = advertPlaces(groups.map((g) => g.tools.length));
    const children = [];
    let rows = 0;
    groups.forEach(({ category, tools }, gi) => {
      children.push(categoryTitle(category, tools.length));
      const spans = sectionSpans(tools.length, { feature: gi === 0 });
      const wide = wideSpans(spans);
      tools.forEach((tool, i) => {
        const reused = tool.liveViewer && liveCards.has(tool.id);
        const card = reused ? liveCards.get(tool.id) : BentoCard(tool, { runs: runs[tool.id] ?? 0 });
        if (tool.liveViewer) liveCards.set(tool.id, card);
        card.classList.toggle('bento-card--wide', spans[i].cols > 4);
        if (gi === 0 && i === 0 && !card.querySelector('.bento-xmas')) {
          card.classList.add('bento-card--xmas');
          const xmas = document.createElement('div');
          xmas.className = 'bento-xmas';
          xmas.setAttribute('aria-hidden', 'true');
          xmas.innerHTML = `
            <svg class="bento-xmas__svg" viewBox="0 0 130 120" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <radialGradient id="xmasGold" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stop-color="#fff3b0"/>
                  <stop offset="45%" stop-color="#f59e0b"/>
                  <stop offset="100%" stop-color="#92400e"/>
                </radialGradient>
                <radialGradient id="xmasRed" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stop-color="#fca5a5"/>
                  <stop offset="45%" stop-color="#dc2626"/>
                  <stop offset="100%" stop-color="#7f1d1d"/>
                </radialGradient>
              </defs>
              <!-- Evergreen garland draping the top-right corner -->
              <path d="M18 0 C48 16, 86 24, 130 12 L130 0 Z" fill="#14532d"/>
              <path d="M28 0 C56 22, 92 32, 130 28 L130 8 C92 18, 56 12, 28 0 Z" fill="#166534"/>
              <path d="M74 14 C94 28, 112 46, 130 74 L130 20 C112 24, 92 20, 74 14 Z" fill="#15803d"/>
              <!-- Holly berries -->
              <circle cx="96" cy="18" r="3.4" fill="#ef4444"/>
              <circle cx="103" cy="21" r="3.2" fill="#dc2626"/>
              <circle cx="99" cy="25" r="3.0" fill="#b91c1c"/>
              <!-- Twinkling fairy lights -->
              <circle class="bento-xmas__light l1" cx="44" cy="11" r="2.8" fill="#fde047"/>
              <circle class="bento-xmas__light l2" cx="68" cy="18" r="2.8" fill="#38bdf8"/>
              <circle class="bento-xmas__light l3" cx="88" cy="24" r="2.8" fill="#fb7185"/>
              <circle class="bento-xmas__light l4" cx="114" cy="36" r="2.8" fill="#fde047"/>
              <circle class="bento-xmas__light l5" cx="122" cy="56" r="2.6" fill="#4ade80"/>
              <!-- Swaying red bauble -->
              <g class="bento-xmas__bauble b1">
                <line x1="62" y1="16" x2="62" y2="44" stroke="#fcd34d" stroke-width="1.4"/>
                <rect x="58.5" y="42" width="7" height="4" rx="1" fill="#fbbf24"/>
                <circle cx="62" cy="57" r="12" fill="url(#xmasRed)"/>
                <path d="M53 55 Q62 61 71 55" stroke="#fde68a" stroke-width="1.3" stroke-linecap="round" opacity="0.85"/>
                <circle cx="57.5" cy="52" r="2.4" fill="#ffffff" opacity="0.45"/>
              </g>
              <!-- Swaying gold bauble -->
              <g class="bento-xmas__bauble b2">
                <line x1="106" y1="24" x2="106" y2="62" stroke="#fcd34d" stroke-width="1.4"/>
                <rect x="102.5" y="60" width="7" height="4" rx="1" fill="#fef08a"/>
                <circle cx="106" cy="76" r="13.5" fill="url(#xmasGold)"/>
                <path d="M96 74 Q106 81 116 74" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" opacity="0.7"/>
                <circle cx="101" cy="70" r="2.8" fill="#ffffff" opacity="0.55"/>
              </g>
            </svg>
            <span class="bento-xmas__snow s1">❄</span>
            <span class="bento-xmas__snow s2">✦</span>
            <span class="bento-xmas__snow s3">❄</span>
            <span class="bento-xmas__snow s4">✦</span>
          `;
          card.appendChild(xmas);
        }
        card.style.setProperty('--span-c', spans[i].cols);
        card.style.setProperty('--span-w', wide[i]);
        card.style.setProperty('--span-r', spans[i].rows);
        children.push(card);
        // News card after the 2nd tool row; Advert card + Mockup Studio after the 3rd tool row.
        if (endsRow(i, tools.length, gi === 0) && !activeCat) {
          rows += 1;
          if (rows === 2 && row2NewsEl) children.push(row2NewsEl);
          if (rows === 3) children.push(row3Post(), mockupStudio());
        }
        const k = places.findIndex((p) => p.group === gi && p.index === i);
        if (k >= 0) children.push(postAt(k));
      });
    });
    grid.replaceChildren(...children);
  };
  fill(latestCounts, latestRuns);
  fetchUsageCounts().then((counts) => {
    if (!grid.isConnected) return;
    const runs = cachedUsageRuns();
    fill(counts, runs);
    document.querySelectorAll('[data-runs-for]').forEach((el) => {
      const n = Math.max(0, Math.floor(Number(runs[el.dataset.runsFor]) || 0));
      el.classList.toggle('is-active', n > 0);
      const val = el.querySelector('.tool-runs-card__value');
      if (val) val.textContent = formatRunCount(n);
    });
  });
  section.appendChild(grid);

  return section;
}

/** "Isometric game assets": the iso tools together, under the main grid (GAME_2D_GROUPS isometric). */
function IsoAssetsBlock() {
  const group = GAME_2D_GROUPS.find((g) => g.id === 'isometric');
  const tools = (group?.tools ?? []).map(getToolById).filter(Boolean);
  const section = document.createElement('section');
  section.id = 'home-iso';
  section.className = 'home-iso home-bento container';
  section.dataset.layoutEditable = '';
  section.dataset.layoutId = 'home-iso';
  section.dataset.layoutName = 'Isometric game assets';
  if (!tools.length) return section;
  section.innerHTML = `
    <div class="home-iso__head">
      <div>
        <p class="home-iso__eyebrow">2:1 isometric · sprites · scenes</p>
        <h2 class="home-iso__title">${group.label}</h2>
        <p class="home-iso__lede">${group.description}</p>
      </div>
    </div>
  `;
  const grid = document.createElement('div');
  grid.className = 'bento home-iso__grid';
  grid.replaceChildren(...tools.map(BentoCard));
  section.appendChild(grid);
  return section;
}

/** The four plans, straight after the tools, linking to the full pricing page. */
function PricingStrip() {
  const strip = document.createElement('section');
  strip.className = 'pricing-strip container';
  strip.dataset.layoutEditable = '';
  strip.dataset.layoutId = 'home-pricing-strip';
  strip.dataset.layoutName = 'Pricing Strip';
  strip.innerHTML = `
    <a class="pricing-strip__item" href="/pricing"><span>Basic</span><b>£0</b><small>${FREE_USES} free downloads per tool, no card</small></a>
    <a class="pricing-strip__item" href="/pricing"><span>Individual tool</span><b>${TOOL_PRICE_LABEL}</b><small>one tool, unlimited forever</small></a>
    <a class="pricing-strip__item pricing-strip__item--featured" href="/pricing"><span>Full Access</span><b>${FULL_ACCESS_PRICE_LABEL}</b><small>every tool + API, cancel any time</small></a>
    <a class="pricing-strip__item" href="/pricing"><span>Lifetime</span><b>${PRICE_LABEL}</b><small>every tool forever + API</small></a>
  `;
  return strip;
}

/** Generic donate ask between the tools and the closing CTA. */
function SupportPanel() {
  const panel = document.createElement('section');
  panel.className = 'cta-panel support-panel container';
  panel.dataset.layoutEditable = '';
  panel.dataset.layoutId = 'home-support';
  panel.dataset.layoutName = 'Support Panel';
  panel.setAttribute('data-layout-lock-children', '');

  panel.innerHTML = `
    <div class="cta-panel__intro">
      <div class="cta-panel__icon support-panel__icon" aria-hidden="true">${iconSvg('heart')}</div>
      <div>
        <div class="cta-panel__title">Support the tools</div>
        <div class="cta-panel__desc">Asset Bench is built and run independently. A small donation keeps the tools free, fast and growing.</div>
      </div>
    </div>
    <div class="cta-panel__action">
      <a class="btn btn--secondary support-panel__button" href="${DONATE_URL}" target="_blank" rel="noopener">${iconSvg('heart')} Support the tools <span aria-hidden="true">→</span></a>
    </div>
  `;

  return panel;
}

function CTAPanel() {
  const panel = document.createElement('section');
  panel.className = 'cta-panel cta-panel--start container';
  panel.dataset.layoutEditable = '';
  panel.dataset.layoutId = 'home-cta';
  panel.dataset.layoutName = 'CTA Panel';
  panel.setAttribute('data-layout-lock-children', '');

  panel.innerHTML = `
    <div class="cta-panel__intro">
      <div class="cta-panel__icon" aria-hidden="true">${iconSvg('package-open')}</div>
      <div>
        <div class="cta-panel__title">Ready to get started?</div>
        <div class="cta-panel__desc">Drop a model on the bench and see what you can do.</div>
      </div>
    </div>
    <div class="cta-panel__action">
      <a class="btn btn--primary" href="/optimise-glb">${iconSvg('package-open')} Optimise a GLB →</a>
      <div class="cta-panel__formats">GLB <span>·</span> glTF <span>·</span> FBX <span>·</span> OBJ</div>
    </div>
  `;

  const formats = panel.querySelector('.cta-panel__formats');
  formats.classList.add('format-pills');
  formats.replaceChildren(...['GLB', 'FBX', 'GLTF', 'OBJ'].map((format) => {
    const pill = document.createElement('span');
    pill.className = 'format-pill';
    pill.textContent = format;
    return pill;
  }));

  return panel;
}

function ApiKeyBottomSection() {
  const section = document.createElement('section');
  section.className = 'home-api-key container';
  section.style.marginTop = '24px';
  section.appendChild(ApiKeyCard());
  return section;
}

/** A category's title across the full grid width (the /tools page's group header): icon, name, tool count, blurb. */
function categoryTitle(category, count) {
  const head = document.createElement('header');
  head.id = `home-cat-${category.id}`;
  head.className = 'bento-group__head bento-cat-title';
  head.innerHTML = `
    <span class="bento-group__icon" aria-hidden="true">${iconSvg(category.icon, { class: 'bento-group__icon-svg' })}</span>
    <h2 class="bento-group__title">${category.label}</h2>
    <span class="bento-group__count">${count} tool${count === 1 ? '' : 's'}</span>
    <a class="bento-cat-title__all" href="/tools${category.id === 'all' ? '' : `#bento-group-${category.id}`}">See all →</a>
    ${category.blurb ? `<p class="bento-group__blurb">${category.blurb}</p>` : ''}`;
  return head;
}
