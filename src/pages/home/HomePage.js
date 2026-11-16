import { APP_DESCRIPTION } from '../../shared/config/app.js';
import { CATEGORIES, GAME_2D_GROUPS, PINNED_ORDER, TOOLS, getOrderedTools, getToolById } from '../../shared/config/tools.js';
import { dimensionLegend } from '../../shared/components/ToolCard.js';
import { BentoCard } from '../../shared/components/BentoCard.js';
import { groupByCategory, advertPlaces, sectionSpans } from '../../shared/config/homeLayout.js';
import { WinnerCard } from '../../shared/components/WinnerCard.js';
import { cachedUsageCounts, fetchUsageCounts, rankByUsage } from '../../services/UsageService.js';
import { initCursorSpotlight } from '../../shared/effects/CursorSpotlight.js';
import { iconSvg } from '../../shared/utils/icons.js';
import { openCommandPalette } from '../../shared/effects/CommandPalette.js';
import { ColossusHero } from './wizard-hero/ColossusHero.js';
import { DONATE_URL, PRICE_LABEL, TEAM_PRICE_LABEL } from '../../shared/config/billing.js';
import { AdvertCard } from '../../shared/components/AdvertCard.js';
import { TOOL_PRICE_LABEL } from '../../shared/config/toolProducts.js';
import { AdSenseAd } from '../../shared/components/AdSenseAd.js';
import { VsCodeApi } from './vscode-api/VsCodeApi.js';
import { VaultStrip } from './VaultStrip.js';
import { openExtensionsModal, EXTENSION_ICON } from '../../shared/components/ExtensionsModal.js';
import { openPopoutPreviewModal } from '../../shared/components/ToolWidget.js';

const BENEFITS = [
  { icon: 'zap', title: 'Works in browser', desc: 'Your files stay on your device' },
  { icon: 'shield', title: 'One payment', desc: `Every tool for ${PRICE_LABEL}, forever` },
  { icon: 'gamepad', title: 'Game ready', desc: 'Perfect for Three.js, Unity, Unreal' },
  { icon: 'grid', title: `${TOOLS.length} focused tools`, desc: 'Everything you need in one place' },
];

const LIVE_STATUSES = new Set(['available', 'beta']);

export function render(container) {
  container.innerHTML = '';

  const heroVisual = ColossusHero();
  // The one homepage ad sits below the API section, clear of the hero and the
  // pricing strip. AdSenseAd() returns null when ads are off, so nothing renders.
  const ad = AdSenseAd({ placement: 'homepage' });
  // Hero first, so a visitor sees what Asset Bench is before anything else; the Vault strip follows it
  // (14 Nov, user: "un jumble the top of our homepage"). The share bar is hidden on this page (is-home).
  document.body.classList.add('is-home');
  container.append(
    HeroSection(heroVisual.element),
    VaultStrip(),
    WorkbenchIntro(),
    ToolsBlock(),
    IsoAssetsBlock(),
    PricingStrip(),
    VsCodeApi(),
    ...(ad ? [ad] : []),
    SupportPanel(),
    CTAPanel()
  );

  const disposeSpotlight = initCursorSpotlight(container);
  const disposeHero = heroVisual.mount();

  return () => {
    document.body.classList.remove('is-home');
    disposeSpotlight();
    disposeHero();
  };
}

function HeroSection(wizardEl) {
  const hero = document.createElement('section');
  hero.className = 'hero-split container';
  hero.dataset.layoutEditable = '';
  hero.dataset.layoutId = 'home-hero';
  hero.dataset.layoutName = 'Hero';
  hero.setAttribute('data-layout-lock-children', '');

  const liveCount = TOOLS.filter((t) => LIVE_STATUSES.has(t.status)).length;
  const quickTools = TOOLS.filter((t) => LIVE_STATUSES.has(t.status)).sort((a,b) => Number(b.id === 'thumbnail-maker') - Number(a.id === 'thumbnail-maker')).slice(0, 4);
  const shortcut = navigator.platform?.includes('Mac') ? '⌘K' : 'Ctrl K';

  const content = document.createElement('div');
  content.className = 'hero-split__content';
  content.innerHTML = `
    <div class="hero-split__eyebrow">Prepare &bull; Optimise &bull; Convert &bull; Inspect</div>
    <h1 class="hero-split__title">ASSET <span class="accent">BENCH</span><span class="visually-hidden">: browser tools and isometric art for game-ready assets</span></h1>
    <p class="hero-split__tagline">Small tools. Bigger worlds.</p>
    <p class="hero-split__description">${APP_DESCRIPTION}</p>
    <div class="hero-finder">
      <button type="button" class="hero-finder__search" aria-label="Search Asset Bench tools">
        ${iconSvg('search', { class: 'hero-finder__icon' })}
        <span class="hero-finder__placeholder">What do you need to do?<span class="hero-finder__placeholder-more"> Search ${TOOLS.length} tools…</span></span>
        <kbd class="hero-finder__kbd">${shortcut}</kbd>
      </button>
      <div class="hero-finder__quick" aria-label="Popular tools">
        ${quickTools
          .map((t) => `<a class="hero-finder__chip" href="${t.route}">${iconSvg(t.icon, { class: 'hero-finder__chip-icon' })}${t.name}</a>`)
          .join('')}
        <a class="hero-finder__chip hero-finder__chip--all" href="/tools">All ${liveCount} live tools →</a>
      </div>
    </div>
    <div class="hero-split__actions">
      <a class="btn btn--primary" href="/tools">Explore tools →</a>
      <button type="button" class="btn btn--secondary hero-split__free">Free 3D model ↓</button>
    </div>
    <p class="hero-split__more">
      <span class="hero-split__extensions-tag">New</span>
      <button type="button" class="hero-split__link" data-popout-preview>${iconSvg('popout')} Pop a tool out as a desktop widget</button>
      <span aria-hidden="true">·</span>
      <button type="button" class="hero-split__link" data-extensions>${EXTENSION_ICON} Browser extensions</button>
    </p>
    <div class="hero-benefits">
      ${BENEFITS.map(
        (b) => `
        <div class="hero-benefit">
          ${iconSvg(b.icon, { class: 'hero-benefit__icon' })}
          <div>
            <div class="hero-benefit__title">${b.title}</div>
            <div class="hero-benefit__desc">${b.desc}</div>
          </div>
        </div>`
      ).join('')}
    </div>
  `;
  content.querySelector('.hero-finder__search').addEventListener('click', () => openCommandPalette());
  content.querySelector('[data-popout-preview]').addEventListener('click', () => openPopoutPreviewModal());
  content.querySelector('[data-extensions]').addEventListener('click', () => openExtensionsModal());
  content.querySelector('.hero-split__free').addEventListener('click', () => {
    const form = document.getElementById('free-model');
    form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form?.querySelector('input')?.focus({ preventScroll: true });
  });

  hero.append(content, wizardEl);
  return hero;
}

function WorkbenchIntro() {
  const section = document.createElement('section');
  section.className = 'workbench-intro container';
  section.innerHTML = `
    <div class="workbench-intro__heading">
      <div class="workbench-intro__eyebrow">The Workbench</div>
      <h2 class="workbench-intro__title">${TOOLS.length} tools to prepare, optimise and inspect your 2D and 3D assets</h2>
    </div>
    <p class="workbench-intro__desc">A complete suite of browser-based tools for game-ready assets. Click a tool to get started.</p>
    ${dimensionLegend()}
  `;
  return section;
}

function ToolsBlock() {
  const section = document.createElement('section');
  section.className = 'home-tools home-bento container';
  section.dataset.layoutEditable = '';
  section.dataset.layoutId = 'home-tools';
  section.dataset.layoutName = 'Tools';
  section.setAttribute('data-layout-lock-children', '');

  const catNav = document.createElement('nav');
  catNav.className = 'home-cat-nav';
  catNav.setAttribute('aria-label', 'Tool categories');
  catNav.innerHTML = `
    <span class="home-cat-nav__label">Categories:</span>
    <button type="button" class="home-cat-nav__pill" data-cat="" aria-pressed="true">All Tools <span class="home-cat-nav__count">${TOOLS.length}</span></button>
    ${CATEGORIES.map((c) => {
      const cnt = TOOLS.filter((t) => t.category === c.id).length;
      return `<button type="button" class="home-cat-nav__pill" data-cat="${c.id}" aria-pressed="false">${iconSvg(c.icon, { class: 'home-cat-nav__icon' })}<span>${c.label}</span><span class="home-cat-nav__count">${cnt}</span></button>`;
    }).join('')}
    <a class="home-cat-nav__pill" href="#home-iso">${iconSvg('grid', { class: 'home-cat-nav__icon' })}<span>Isometric &amp; 2D</span></a>
  `;
  section.appendChild(catNav);

  const grid = document.createElement('div');
  grid.className = 'bento';
  let activeCat = '';
  let latestCounts = cachedUsageCounts();
  // The adverts pushed by API (AdvertCard.js): full-width banners half a tool card tall, one every 6 tools (30 Oct, user:
  // 'an advert banner ... every 6 tools'; was every 3 rows). 'advert' first, then 'advert-2', 'advert-3'... An
  // empty one stays hidden. The worker's /api/banner/slots lists the same places (worker/index.js bannerSlots). Made once and moved back into place when the grid re-ranks.
  const posts = [];
  const postAt = (k) => (posts[k] ??= AdvertCard(k ? `advert-${k + 1}` : 'advert'));
  // The /tools bento pattern on one ranked list: PINNED_ORDER first, in that
  // fixed order (the first takes the big live-preview panel), then every other
  // tool by usage.
  // Grouped by category with a title over each (31 Oct, shared/config/homeLayout.js): ranked by usage inside each
  // section, the first section opening with the big feature card, a banner after every 6 tools at a row end.
  const fill = (counts) => {
    latestCounts = counts;
    const allGroups = groupByCategory(rankByUsage(getOrderedTools(), counts, PINNED_ORDER));
    const groups = activeCat ? allGroups.filter((g) => g.category.id === activeCat) : allGroups;
    const places = advertPlaces(groups.map((g) => g.tools.length));
    const children = [];
    groups.forEach(({ category, tools }, gi) => {
      children.push(categoryTitle(category, tools.length));
      const spans = sectionSpans(tools.length, { feature: gi === 0 });
      tools.forEach((tool, i) => {
        const feature = gi === 0 && i === 0;
        const card = feature ? WinnerCard(tool) : BentoCard(tool);
        if (feature) card.classList.add('bento-feature');
        else if (spans[i].cols > 4) card.classList.add('bento-card--wide');
        card.style.setProperty('--span-c', spans[i].cols);
        card.style.setProperty('--span-r', spans[i].rows);
        children.push(card);
        const k = places.findIndex((p) => p.group === gi && p.index === i);
        if (k >= 0) children.push(postAt(k));
      });
    });
    grid.replaceChildren(...children);
  };
  catNav.querySelectorAll('button[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.cat || '';
      catNav.querySelectorAll('button[data-cat]').forEach((b) => {
        b.setAttribute('aria-pressed', String((b.dataset.cat || '') === activeCat));
      });
      fill(latestCounts);
    });
  });
  fill(latestCounts);
  fetchUsageCounts().then((counts) => grid.isConnected && fill(counts));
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
      <a class="btn btn--secondary home-iso__more" href="/2d-games#isometric">All 2D &amp; iso tools →</a>
    </div>
  `;
  const grid = document.createElement('div');
  grid.className = 'bento home-iso__grid';
  grid.replaceChildren(...tools.map(BentoCard));
  section.appendChild(grid);
  return section;
}

/** The three ways to pay, straight after the tools, linking to the full pricing page. */
function PricingStrip() {
  const strip = document.createElement('section');
  strip.className = 'pricing-strip container';
  strip.dataset.layoutEditable = '';
  strip.dataset.layoutId = 'home-pricing-strip';
  strip.dataset.layoutName = 'Pricing Strip';
  strip.innerHTML = `
    <a class="pricing-strip__item" href="/pricing"><span>Free</span><b>£0</b><small>10 downloads per tool, no card</small></a>
    <a class="pricing-strip__item" href="/pricing"><span>Single tool</span><b>${TOOL_PRICE_LABEL}</b><small>pay once</small></a>
    <a class="pricing-strip__item pricing-strip__item--featured" href="/pricing"><span>All Access</span><b>${PRICE_LABEL}</b><small>every tool + the API</small></a>
    <a class="pricing-strip__item" href="/pricing"><span>Team</span><b>${TEAM_PRICE_LABEL}</b><small>25 machines + 5,000 API ops</small></a>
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

/** A category's title across the full grid width (the /tools page's group header): icon, name, tool count, blurb. */
function categoryTitle(category, count) {
  const head = document.createElement('header');
  head.id = `home-cat-${category.id}`;
  head.className = 'bento-group__head bento-cat-title';
  head.innerHTML = `
    <span class="bento-group__icon" aria-hidden="true">${iconSvg(category.icon, { class: 'bento-group__icon-svg' })}</span>
    <h2 class="bento-group__title">${category.label}</h2>
    <span class="bento-group__count">${count} tool${count === 1 ? '' : 's'}</span>
    <a class="bento-cat-title__all" href="/tools#bento-group-${category.id}">See all →</a>
    ${category.blurb ? `<p class="bento-group__blurb">${category.blurb}</p>` : ''}`;
  return head;
}
