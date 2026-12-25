import { CATEGORIES, getOrderedTools, getToolDimension } from '../../shared/config/tools.js';
import { buildToolGrids, wideFeatureSpans } from '../../shared/config/homeLayout.js';
import { BentoCard, layoutSpans } from '../../shared/components/BentoCard.js';
import { WinnerCard } from '../../shared/components/WinnerCard.js';
import { ApiKeyCard } from '../../shared/components/ToolApiModal.js';
import { dimensionLegend, escapeHtml } from '../../shared/components/ToolCard.js';
import { iconSvg } from '../../shared/utils/icons.js';
import { cachedUsageCounts, cachedUsageRuns, fetchUsageCounts, rankByUsage } from '../../services/UsageService.js';

/** The filter pills, in order. `cat` is the ?cat= value; `match` decides which tools stay. */
const FILTERS = [
  { cat: '', label: 'All', match: () => true },
  ...CATEGORIES.map((c) => ({ cat: c.id, label: c.label, match: (tool) => tool.category === c.id })),
  // A 3D → 2D tool (model in, sprites out) shows under both.
  { cat: '3d', label: '3D', match: (tool) => getToolDimension(tool).id !== '2d' },
  { cat: '2d', label: '2D', match: (tool) => getToolDimension(tool).id !== '3d' },
];

/** The "Utility" dropdown (?use=), from fields the registry already has. */
const UTILITIES = [
  { use: '', label: 'Any tool', match: () => true },
  { use: 'free', label: 'Free tools', match: (tool) => Boolean(tool.free) },
  { use: 'fbx', label: 'Takes FBX', match: (tool) => Boolean(tool.fbxInput) },
  { use: 'beta', label: 'In beta', match: (tool) => tool.status === 'beta' },
];

const MOBILE = '(max-width: 767px)';

export function render(container) {
  container.innerHTML = '';

  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') ?? '',
    cat: FILTERS.some((f) => f.cat === params.get('cat')) ? params.get('cat') : '',
    use: UTILITIES.some((u) => u.use === params.get('use')) ? params.get('use') : '',
  };

  const page = document.createElement('div');
  page.className = 'bento-page';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">All Tools</h1>
        <p class="tool-page__description">Most used tools first, then new tools, followed by top views down.</p>
        <p class="tool-page__note">We made these tools for game devs. Enjoy!</p>
      </div>
    </div>

    <div class="bento-filters" role="search">
      <label class="bento-filters__search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <span class="visually-hidden">Search tools</span>
        <input type="search" name="q" placeholder="Search tools — GLB, sprites, KTX2, app icons…" autocomplete="off" />
      </label>
      <div class="bento-filters__pills" role="group" aria-label="Filter by category">
        ${FILTERS.map((f) => `<button type="button" class="bento-pill" data-cat="${f.cat}" aria-pressed="false">${escapeHtml(f.label)}</button>`).join('')}
      </div>
      <div class="bento-filters__selects">
        <label class="bento-select"><span class="visually-hidden">Category</span>
          <select name="cat">${FILTERS.map((f) => `<option value="${f.cat}">${f.cat ? escapeHtml(f.label) : 'Category'}</option>`).join('')}</select>
        </label>
        <label class="bento-select"><span class="visually-hidden">Utility</span>
          <select name="use">${UTILITIES.map((u) => `<option value="${u.use}">${u.use ? escapeHtml(u.label) : 'Utility'}</option>`).join('')}</select>
        </label>
      </div>
      <p class="bento-filters__count" aria-live="polite"></p>
      ${dimensionLegend()}
    </div>
  `;

  // Three bento grids: 1) Most used tools, 2) New tools, 3) Top views down.
  const groupsHost = document.createElement('div');
  groupsHost.className = 'bento-groups-host';
  section.appendChild(groupsHost);

  const LEAD_BADGES = { 'most-used': null, 'new-tools': 'New', 'top-views': 'Most viewed' };
  let cards = [];
  let groups = [];

  const buildGroups = (views, runs) => {
    const allTools = getOrderedTools().filter((tool) => !tool.hideFromToolsPage);
    const sections = buildToolGrids(allTools, { runs, views, mostUsedSize: 9, newToolsSize: 6 });
    cards = [];
    groups = sections.map(({ category, tools }) => {
      const group = document.createElement('section');
      group.className = 'bento-group';
      group.setAttribute('aria-labelledby', `bento-group-${category.id}`);
      group.innerHTML = `
        <header class="bento-group__head">
          <span class="bento-group__icon" aria-hidden="true">${iconSvg(category.icon, { class: 'bento-group__icon-svg' })}</span>
          <h2 class="bento-group__title" id="bento-group-${category.id}">${escapeHtml(category.label)}</h2>
          <span class="bento-group__count"></span>
          ${category.blurb ? `<p class="bento-group__blurb">${escapeHtml(category.blurb)}</p>` : ''}
        </header>
        <div class="bento"></div>
      `;
      const grid = group.querySelector('.bento');
      const spans = layoutSpans(tools.length);
      const wide = wideFeatureSpans(tools.length);
      const badge = LEAD_BADGES[category.id];
      const own = tools.map((tool, i) => {
        const card = i === 0
          ? featureCard(tool, { first: category.id === 'most-used', badge })
          : BentoCard(tool, { runs: runs[tool.id] ?? 0 });
        card.style.setProperty('--span-c', spans[i].cols);
        card.style.setProperty('--span-w', wide[i]);
        card.style.setProperty('--span-r', spans[i].rows);
        if (i > 0 && spans[i].cols > 4) card.classList.add('bento-card--wide');
        return { tool, card, featured: i === 0 };
      });
      grid.append(...own.map((c) => c.card));
      cards.push(...own);
      return { group, own, count: group.querySelector('.bento-group__count') };
    });
    groupsHost.replaceChildren(...groups.map((g) => g.group));
  };

  buildGroups(cachedUsageCounts(), cachedUsageRuns());

  const empty = document.createElement('div');
  empty.className = 'bento-empty';
  empty.hidden = true;
  empty.innerHTML = '<p>No tools match that.</p><button type="button" class="btn btn--secondary">Clear filters</button>';
  section.appendChild(empty);
  const apiKeyWrap = document.createElement('div');
  apiKeyWrap.style.marginTop = '28px';
  apiKeyWrap.appendChild(ApiKeyCard());
  section.appendChild(apiKeyWrap);

  page.appendChild(section);
  container.appendChild(page);

  // Phones stack one column: preserve each grid's ranked order.
  const setMobileOrder = () => {
    for (const { own } of groups) {
      own.forEach(({ card }, idx) => card.style.setProperty('--m-order', idx));
    }
  };
  setMobileOrder();
  // Refresh grids with live site-wide runs & views when they arrive.
  fetchUsageCounts().then((views) => {
    if (!section.isConnected) return;
    buildGroups(views, cachedUsageRuns());
    setMobileOrder();
    apply();
  });

  const input = section.querySelector('input[name="q"]');
  const catSelect = section.querySelector('select[name="cat"]');
  const useSelect = section.querySelector('select[name="use"]');
  const count = section.querySelector('.bento-filters__count');

  const apply = () => {
    const filter = FILTERS.find((f) => f.cat === state.cat);
    const utility = UTILITIES.find((u) => u.use === state.use);
    const words = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = Boolean(state.cat || state.use || words.length);

    let shown = 0;
    for (const { tool, card } of cards) {
      const haystack = searchText(tool);
      const hit = filter.match(tool) && utility.match(tool) && words.every((w) => haystack.includes(w));
      card.hidden = !hit;
      if (hit) shown += 1;
    }
    for (const { group, own, count: groupCount } of groups) {
      const visible = own.filter(({ card }) => !card.hidden).length;
      group.hidden = visible === 0;
      group.querySelector('.bento').classList.toggle('is-filtered', filtered);
      groupCount.textContent = filtered ? `${visible} of ${own.length}` : `${own.length} tools`;
    }
    empty.hidden = shown > 0;
    count.textContent = filtered ? `Showing ${shown} of ${cards.length} tools` : `${cards.length} tools`;

    section.querySelectorAll('.bento-pill').forEach((pill) => pill.setAttribute('aria-pressed', String(pill.dataset.cat === state.cat)));
    catSelect.value = state.cat;
    useSelect.value = state.use;
    if (input.value !== state.q) input.value = state.q;

    const next = new URLSearchParams();
    if (state.q.trim()) next.set('q', state.q.trim());
    if (state.cat) next.set('cat', state.cat);
    if (state.use) next.set('use', state.use);
    const url = `${location.pathname}${next.size ? `?${next}` : ''}`;
    if (url !== `${location.pathname}${location.search}`) history.replaceState(history.state, '', url);
  };

  input.addEventListener('input', () => { state.q = input.value; apply(); });
  section.querySelectorAll('.bento-pill').forEach((pill) => pill.addEventListener('click', () => { state.cat = pill.dataset.cat; apply(); }));
  catSelect.addEventListener('change', () => { state.cat = catSelect.value; apply(); });
  useSelect.addEventListener('change', () => { state.use = useSelect.value; apply(); });
  empty.querySelector('button').addEventListener('click', () => {
    Object.assign(state, { q: '', cat: '', use: '' });
    apply();
    input.focus();
  });

  apply();
}

/** Each section's lead tool gets the live-preview card; Grid 1 says "Most used", Grid 2 "New", Grid 3 "Most viewed". */
function featureCard(tool, { first, badge = null }) {
  const card = WinnerCard(tool, first ? { lazy: false } : { badge: badge || 'Featured', lazy: true });
  card.classList.add('bento-feature');
  return card;
}

function searchText(tool) {
  const category = CATEGORIES.find((c) => c.id === tool.category)?.label ?? '';
  return [tool.name, tool.description, category, ...(tool.keywords ?? []), ...(tool.features ?? []).map((f) => f.label)]
    .join(' ')
    .toLowerCase();
}
