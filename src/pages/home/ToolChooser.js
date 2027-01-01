/**
 * AssetBench — "Find the right tool" interactive homepage chooser.
 *
 * Adapted from the AssetBench Find-the-Right-Tool mini app and wired directly
 * into the live TOOLS registry, SPA routes, iconSvg library, and 6-scheme theme system.
 */

import { TOOLS } from '../../shared/config/tools.js';
import { iconSvg } from '../../shared/utils/icons.js';
import { BentoCard } from '../../shared/components/BentoCard.js';
import { cachedUsageRuns, fetchUsageCounts } from '../../services/UsageService.js';
import './toolChooser.css';

const STORAGE_KEY = 'assetbench_tc_last_group';
const CLOSED_SENTINEL = '__closed__';
const HASH_PREFIX = '#tools-';
const CARD_STEP_GAP = 14;

const SEARCH_STOP_WORDS = new Set([
  'a', 'an', 'the', 'my', 'your', 'our', 'to', 'for', 'of', 'in', 'on', 'at',
  'by', 'with', 'from', 'and', 'or', 'is', 'it', 'be', 'do', 'i', 'want',
  'need', 'how', 'can', 'make', 'get', 'into', 'this', 'that', 'file', 'files',
]);

export const TOOL_CHOOSER_GROUPS = [
  { id: 'optimise', label: 'Optimise', desc: 'Make models smaller and faster', icon: 'zap', toolsAnchor: '/tools#bento-group-optimise' },
  { id: 'convert', label: 'Convert & check', desc: 'Open, convert and inspect files', icon: 'repeat', toolsAnchor: '/tools#bento-group-inspect' },
  { id: 'animate', label: 'Animate & rig', desc: 'Retarget, attach and animate', icon: 'activity', toolsAnchor: '/tools#bento-group-animation' },
  { id: 'scenes', label: 'Build scenes', desc: 'Merge, split and vary models', icon: 'layers', toolsAnchor: '/tools#bento-group-build' },
  { id: 'twod', label: '2D & sprites', desc: 'Sprites, icons and vectors', icon: 'grid', toolsAnchor: '/tools#bento-group-sprites' },
  { id: 'extras', label: 'Print, merch & extras', desc: 'Colouring pages, mock-ups, thumbnails', icon: 'sparkles', toolsAnchor: '/tools' },
];

/** Curated intent metadata (plain-English blurbs, badges, natural-language keywords & group mapping). */
const TOOL_META = {
  'ai-game-ready-optimiser': { group: 'optimise', does: 'Auto-optimise 3D models for Web, Mobile, VR & Unity/Unreal with 1-click physics.', badge: 'New · AI', keywords: 'ai game ready optimise mobile vr unity unreal lod draco smaller physics' },
  'optimise-glb': { group: 'optimise', does: 'Shrink a GLB with Draco, Meshopt and texture compression.', badge: 'Most used', keywords: 'compress smaller size file too big shrink draco meshopt' },
  'reduce-polys': { group: 'optimise', does: 'Lower the triangle count, keep the shape.', keywords: 'low poly decimate triangles simplify polygons' },
  'compress-textures': { group: 'optimise', does: 'KTX2, WebP or AVIF textures inside your model.', keywords: 'textures webp ktx2 avif smaller vram' },
  'generate-lods': { group: 'optimise', does: 'Make LOD0–LOD3 in one go.', keywords: 'lod level of detail mesh chain' },
  'ktx2-texture-encoder': { group: 'optimise', does: 'PNG/JPG to GPU-ready KTX2.', keywords: 'ktx2 basis gpu vram texture compress' },
  'texture-resizer': { group: 'optimise', does: 'Batch 4K → 2K → 1K textures.', keywords: 'resize 4k 2k 1k downscale textures' },
  'asset-pipeline': { group: 'optimise', does: 'Optimise a whole folder at once.', keywords: 'batch folder pipeline bulk' },
  'animation-optimiser': { group: 'optimise', does: 'Fewer keyframes, same motion.', keywords: 'keyframes animation smaller curves' },
  'strip-animations': { group: 'optimise', does: "Remove clips you don't need.", keywords: 'remove delete strip clips animations' },
  'retopolab': { group: 'optimise', does: 'Automatic clean quad retopology.', badge: 'Free', keywords: 'retopo quad mesh clean topology' },

  'convert-files': { group: 'convert', does: 'FBX, OBJ, STL and more to GLB.', badge: 'Most used', keywords: 'fbx to glb obj stl dae converter export' },
  'glb-viewer': { group: 'convert', does: 'Look at any 3D model right in the browser.', badge: 'Free', keywords: 'view preview open glb fbx obj 3d viewer' },
  'inspect-glb': { group: 'convert', does: 'See what makes a file big.', keywords: 'inspect audit stats triangles textures size' },
  'asset-compare': { group: 'convert', does: 'Compare two models side by side.', keywords: 'compare diff before after side by side' },
  'asset-report': { group: 'convert', does: 'Audit a folder, export CSV report.', keywords: 'audit report csv folder qa' },
  'mobile-ready-checker': { group: 'convert', does: 'Check if your model runs smoothly on phones & Quest.', keywords: 'mobile phone quest vr performance budget check' },

  'character-factory': { group: 'animate', does: 'AI character from a picture or words, rigged and animated.', badge: 'From £2', keywords: 'character maker rig animate sprites pixel gif ai meshy' },
  'fbx-retarget-animation': { group: 'animate', does: 'Put Mixamo moves onto any rigged character.', badge: 'Popular', keywords: 'mixamo bvh vrm retarget skeleton rig animate' },
  'character-equipment-animator': { group: 'animate', does: 'Attach and animate weapons, shields & gear.', keywords: 'equip weapon gear shield sword character' },
  'rig-inspector': { group: 'animate', does: 'Check bones, hierarchy and skin weights.', keywords: 'rig bones skeleton weights armature inspect' },
  'animation-inspector': { group: 'animate', does: 'Inspect clips, curves and animation loops.', keywords: 'clips curves timeline animation check' },
  'motion-forge': { group: 'animate', does: 'Spin, bounce and keyframe animations.', keywords: 'spin turntable bounce animate procedural' },
  'palm-bake': { group: 'animate', does: 'Bake weapons & props directly onto hand bones.', keywords: 'weapon bake hand bone attach prop' },

  'glb-builder': { group: 'scenes', does: 'Merge, arrange and animate models with floor decals.', badge: 'Top pick', keywords: 'merge combine arrange scene decals animate benchbot' },
  rigforge: { group: 'animate', does: 'Rig a small character: joints, weights, test, export.', badge: 'New', keywords: 'auto rig skeleton skinning weights t-pose a-pose humanoid' },
  'small-physics-engine': { group: 'animate', does: 'Test ragdolls, gravity and game-engine colliders.', badge: 'New', keywords: 'physics collider ragdoll rapier unity unreal godot' },
  'model-splitter': { group: 'scenes', does: 'Split a multi-part model into separate GLBs.', keywords: 'split separate parts meshes extract' },
  'texture-rewrapper': { group: 'scenes', does: 'Swap and rewrap PBR materials.', keywords: 'pbr materials textures swap rewrap' },
  'character-workshop': { group: 'scenes', does: 'Preview, pose and export rigged characters.', keywords: 'character pose workshop preview' },

  'model-to-iso-sprites': { group: 'twod', does: 'Render any 3D model into isometric sprite frames.', keywords: 'isometric sprites 2d render sheet frames' },
  'iso-scene-builder': { group: 'twod', does: 'Lay out isometric art on a game grid.', keywords: 'isometric map tile grid scene builder' },
  'alpha-cutout': { group: 'twod', does: 'Split sprite sheets and remove backgrounds.', keywords: 'sprite sheet cutout alpha background remove' },
  'image-to-vector': { group: 'twod', does: 'Turn PNG art into clean layered SVG vectors.', keywords: 'vector svg trace png image' },
  'app-icon-generator': { group: 'twod', does: 'Generate iOS, Android and web app icons.', keywords: 'app icon ios android favicon store' },
  'xcassets-generator': { group: 'twod', does: 'Build ready-to-drop Xcode asset catalogues.', keywords: 'xcode xcassets ios apple icons' },

  'colouring-studio': { group: 'extras', does: 'Turn photos or 3D art into printable colouring pages.', keywords: 'colouring coloring line art printable' },
  'merch-studio': { group: 'extras', does: 'Preview your art on T-shirts, hoodies & mugs in 3D.', badge: 'Free', keywords: 'merch mockup tshirt hoodie mug poster' },
  'thumbnail-maker': { group: 'extras', does: 'Render clean studio PNG thumbnails for models.', badge: 'Free', keywords: 'thumbnail screenshot render png' },
  'pack-pbr': { group: 'extras', does: 'Pack ORM maps or generate PBR maps from an image.', keywords: 'pbr orm roughness metallic normal map' },
};

function fallbackGroupForCategory(cat) {
  const c = String(cat || '').toLowerCase();
  if (/optimis|compress|texture|mesh/.test(c)) return 'optimise';
  if (/inspect|convert|view|audit/.test(c)) return 'convert';
  if (/anim|rig/.test(c)) return 'animate';
  if (/build|scene|phys|char/.test(c)) return 'scenes';
  if (/2d|sprite|icon|iso|vector/.test(c)) return 'twod';
  return 'extras';
}

function buildLiveToolsData() {
  const live = TOOLS.filter((t) => t && t.status !== 'paused' && t.route);
  const mapped = live.map((t) => {
    const meta = TOOL_META[t.id] || {};
    const isFree = t.free === true || t.pricing === 'free' || meta.badge === 'Free';
    return {
      id: t.id,
      raw: t,
      name: t.name,
      url: t.route,
      icon: t.icon || '',
      group: meta.group || fallbackGroupForCategory(t.category),
      does: meta.does || t.tagline || t.description || 'Browser-based 3D & 2D asset tool.',
      badge: meta.badge || (isFree ? 'Free' : ''),
      keywords: [
        meta.keywords || '',
        t.tagline || '',
        t.description || '',
        Array.isArray(t.tags) ? t.tags.join(' ') : '',
        Array.isArray(t.formats) ? t.formats.join(' ') : '',
      ].filter(Boolean).join(' '),
    };
  });

  // Order within each group so curated priority tools appear first
  const priorityOrder = Object.keys(TOOL_META);
  mapped.sort((a, b) => {
    const ia = priorityOrder.indexOf(a.id);
    const ib = priorityOrder.indexOf(b.id);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  return mapped;
}

function getToolInitials(name) {
  const cleaned = String(name || '').replace(/[→←↔/|&+-]/g, ' ').trim();
  if (!cleaned) return 'AB';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    if (/^\d[a-zA-Z]$/.test(words[0])) return words[0].toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const camelParts = words[0].match(/[A-Z][a-z0-9]*/g);
  if (camelParts && camelParts.length >= 2) return (camelParts[0][0] + camelParts[1][0]).toUpperCase();
  return words[0].slice(0, 2).toUpperCase();
}

function readSavedGroup() {
  try { return window.sessionStorage.getItem(STORAGE_KEY) || null; } catch { return null; }
}

function writeSavedGroup(groupId) {
  try {
    if (groupId) window.sessionStorage.setItem(STORAGE_KEY, groupId);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function createPlusMinusIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const hLine = document.createElementNS(ns, 'line');
  hLine.setAttribute('x1', '5'); hLine.setAttribute('y1', '12');
  hLine.setAttribute('x2', '19'); hLine.setAttribute('y2', '12');

  const vLine = document.createElementNS(ns, 'line');
  vLine.setAttribute('x1', '12'); vLine.setAttribute('y1', '5');
  vLine.setAttribute('x2', '12'); vLine.setAttribute('y2', '19');
  vLine.setAttribute('class', 'tc-cat-toggle-v');

  svg.appendChild(hLine);
  svg.appendChild(vLine);
  return svg;
}

function buildToolCard(tool, runsMap = {}) {
  if (tool.raw) {
    // Render AssetBench's real normal BentoCard, slightly scaled down for the chooser slider
    const card = BentoCard({ ...tool.raw, liveViewer: false, cardDemo: null }, { runs: runsMap[tool.id] ?? 0 });
    card.classList.add('tc-card', 'tc-bento-card');
    return card;
  }

  const link = document.createElement('a');
  link.className = 'tc-card';
  link.href = tool.url || '#';

  const top = document.createElement('div');
  top.className = 'tc-card-top';

  const icon = document.createElement('span');
  icon.className = 'tc-card-icon';
  icon.setAttribute('aria-hidden', 'true');
  const svgStr = tool.icon ? iconSvg(tool.icon, { class: 'tc-card-icon-svg' }) : '';
  if (svgStr) icon.innerHTML = svgStr;
  else icon.textContent = getToolInitials(tool.name);
  top.appendChild(icon);

  if (tool.badge) {
    const badge = document.createElement('span');
    const isFree = String(tool.badge).trim().toLowerCase() === 'free';
    badge.className = isFree ? 'tc-card-badge tc-badge-free' : 'tc-card-badge';
    badge.textContent = tool.badge;
    top.appendChild(badge);
  }

  const name = document.createElement('span');
  name.className = 'tc-card-name';
  name.textContent = tool.name;

  const desc = document.createElement('span');
  desc.className = 'tc-card-desc';
  desc.textContent = tool.does;

  const cta = document.createElement('span');
  cta.className = 'tc-card-cta';
  cta.appendChild(document.createTextNode('Open tool '));

  const arrow = document.createElement('span');
  arrow.className = 'tc-card-cta-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '→';
  cta.appendChild(arrow);

  link.appendChild(top);
  link.appendChild(name);
  link.appendChild(desc);
  link.appendChild(cta);

  return link;
}

function searchTools(query, indexedTools) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const rawTokens = normalized.replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return [];

  const meaningfulTokens = rawTokens.filter((t) => !SEARCH_STOP_WORDS.has(t));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;
  const scored = [];

  for (const entry of indexedTools) {
    let score = 0;
    let matchedTokens = 0;

    if (entry.nameLower.includes(normalized)) score += 40;
    if (entry.keywordsLower.includes(normalized)) score += 35;
    if (entry.doesLower.includes(normalized)) score += 25;

    for (const token of tokens) {
      let tokenHit = false;
      if (entry.nameLower.includes(token)) { score += 18; tokenHit = true; }
      if (entry.keywordsLower.includes(token)) { score += 14; tokenHit = true; }
      if (entry.doesLower.includes(token)) { score += 10; tokenHit = true; }
      if (entry.badgeLower.includes(token)) { score += 8; tokenHit = true; }
      if (entry.groupTextLower.includes(token)) { score += 4; tokenHit = true; }
      if (tokenHit) matchedTokens += 1;
    }

    if (matchedTokens > 0) {
      scored.push({
        tool: entry.tool,
        score,
        matchedAll: matchedTokens === tokens.length,
        matchedTokens,
      });
    }
  }

  const fullMatches = scored.filter((item) => item.matchedAll);
  const results = fullMatches.length > 0 ? fullMatches : scored;
  results.sort((a, b) => (b.matchedTokens !== a.matchedTokens ? b.matchedTokens - a.matchedTokens : b.score - a.score));
  return results.map((item) => item.tool);
}

/**
 * Create and mount the "Find the right tool" section directly under the homepage hero chooser.
 * Returns { element, openGroup, closePanel, destroy }.
 */
export function ToolChooser(customTools = null, customGroups = null) {
  const tools = Array.isArray(customTools) ? customTools : buildLiveToolsData();
  const groups = Array.isArray(customGroups) ? customGroups : TOOL_CHOOSER_GROUPS;

  const rootElement = document.createElement('section');
  rootElement.id = 'tool-chooser';
  rootElement.className = 'tc-section';
  rootElement.setAttribute('aria-labelledby', 'tc-heading');
  rootElement.innerHTML = `
    <div class="tc-inner">
      <div class="tc-top">
        <div class="tc-heading-group">
          <p class="tc-eyebrow" data-tc-eyebrow></p>
          <h2 id="tc-heading" class="tc-heading">Find the right tool</h2>
          <p class="tc-helper">Pick what you want to do. The tools for it slide open below.</p>
        </div>

        <div class="tc-search-wrap">
          <label class="tc-sr-only" for="tc-search-input">Search browser tools</label>
          <div class="tc-search-box">
            <svg class="tc-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="m20 20-3.5-3.5"></path>
            </svg>
            <input
              id="tc-search-input"
              class="tc-search-input"
              type="search"
              autocomplete="off"
              spellcheck="false"
              placeholder='Try "make my GLB smaller" or "fbx to glb"'
              data-tc-search
            />
            <button type="button" class="tc-search-clear" aria-label="Clear search" data-tc-search-clear hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18"></path>
                <path d="m6 6 12 12"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div class="tc-grid" data-tc-grid></div>

      <div class="tc-panel-wrap" data-tc-panel-wrap aria-hidden="true">
        <div class="tc-panel-clip">
          <div id="tc-panel" class="tc-panel" role="region" aria-labelledby="tc-panel-title" data-tc-panel hidden>
            <div class="tc-panel-header">
              <div class="tc-panel-heading">
                <h3 id="tc-panel-title" class="tc-panel-title" data-tc-panel-title></h3>
                <p class="tc-panel-desc" data-tc-panel-desc></p>
                <p class="tc-panel-meta" data-tc-panel-meta></p>
              </div>

              <div class="tc-panel-actions">
                <div class="tc-arrows" data-tc-arrows>
                  <button type="button" class="tc-arrow-btn" aria-label="Scroll tools left" data-tc-prev hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m15 18-6-6 6-6"></path>
                    </svg>
                  </button>
                  <button type="button" class="tc-arrow-btn" aria-label="Scroll tools right" data-tc-next hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m9 18 6-6-6-6"></path>
                    </svg>
                  </button>
                </div>

                <a class="tc-see-all" href="/tools" data-tc-see-all hidden></a>

                <button type="button" class="tc-close-btn" aria-label="Close tools panel" data-tc-close>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18"></path>
                    <path d="m6 6 12 12"></path>
                  </svg>
                </button>
              </div>
            </div>

            <div class="tc-slider-frame">
              <div class="tc-slider" data-tc-slider tabindex="0" aria-label="Matching tools"></div>
              <div class="tc-empty" data-tc-empty hidden>
                <p class="tc-empty-text" data-tc-empty-text></p>
                <button type="button" class="tc-empty-reset" data-tc-empty-reset>Clear search</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="tc-sr-only" aria-live="polite" aria-atomic="true" data-tc-live></div>
      <ul class="tc-sr-only" aria-label="All AssetBench tools" data-tc-seo-list></ul>
    </div>
  `;

  const eyebrowEl = rootElement.querySelector('[data-tc-eyebrow]');
  const gridEl = rootElement.querySelector('[data-tc-grid]');
  const searchInput = rootElement.querySelector('[data-tc-search]');
  const searchClearBtn = rootElement.querySelector('[data-tc-search-clear]');
  const panelWrap = rootElement.querySelector('[data-tc-panel-wrap]');
  const panelEl = rootElement.querySelector('[data-tc-panel]');
  const panelTitle = rootElement.querySelector('[data-tc-panel-title]');
  const panelDesc = rootElement.querySelector('[data-tc-panel-desc]');
  const panelMeta = rootElement.querySelector('[data-tc-panel-meta]');
  const arrowsWrap = rootElement.querySelector('[data-tc-arrows]');
  const prevBtn = rootElement.querySelector('[data-tc-prev]');
  const nextBtn = rootElement.querySelector('[data-tc-next]');
  const seeAllLink = rootElement.querySelector('[data-tc-see-all]');
  const closeBtn = rootElement.querySelector('[data-tc-close]');
  const sliderEl = rootElement.querySelector('[data-tc-slider]');
  const emptyEl = rootElement.querySelector('[data-tc-empty]');
  const emptyText = rootElement.querySelector('[data-tc-empty-text]');
  const emptyResetBtn = rootElement.querySelector('[data-tc-empty-reset]');
  const liveEl = rootElement.querySelector('[data-tc-live]');
  const seoListEl = rootElement.querySelector('[data-tc-seo-list]');

  const groupMap = new Map();
  const toolsByGroup = new Map();
  let latestRuns = cachedUsageRuns() || {};
  const priorityOrder = Object.keys(TOOL_META);

  function sortByMostRuns(list, runs = latestRuns) {
    return [...list].sort((a, b) => {
      const ra = Math.max(0, Number(runs?.[a.id]) || 0);
      const rb = Math.max(0, Number(runs?.[b.id]) || 0);
      if (rb !== ra) return rb - ra;
      const ia = priorityOrder.indexOf(a.id);
      const ib = priorityOrder.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  }

  for (const group of groups) {
    groupMap.set(group.id, group);
    toolsByGroup.set(group.id, []);
  }

  const indexedTools = tools.map((tool) => {
    if (toolsByGroup.has(tool.group)) toolsByGroup.get(tool.group).push(tool);
    const parentGroup = groupMap.get(tool.group);
    return {
      tool,
      nameLower: String(tool.name || '').toLowerCase(),
      doesLower: String(tool.does || '').toLowerCase(),
      keywordsLower: String(tool.keywords || '').toLowerCase(),
      badgeLower: String(tool.badge || '').toLowerCase(),
      groupTextLower: parentGroup ? `${parentGroup.label} ${parentGroup.desc}`.toLowerCase() : '',
    };
  });

  function resortAllGroups(runs = latestRuns) {
    for (const [gid, arr] of toolsByGroup.entries()) {
      toolsByGroup.set(gid, sortByMostRuns(arr, runs));
    }
  }
  resortAllGroups(latestRuns);

  let openGroupId = null;
  let activeSearch = '';
  let panelVisible = false;
  let lastTriggerEl = null;
  let closeTimer = null;
  let scrollRaf = null;
  const catButtons = new Map();
  const catButtonList = [];

  if (eyebrowEl) {
    eyebrowEl.textContent = tools.length === 1 ? '1 browser tool' : `${tools.length} browser tools`;
  }

  if (seoListEl) {
    const seoFrag = document.createDocumentFragment();
    for (const tool of tools) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = tool.url || '#';
      a.textContent = `${tool.name} — ${tool.does}`;
      a.tabIndex = -1;
      li.appendChild(a);
      seoFrag.appendChild(li);
    }
    seoListEl.appendChild(seoFrag);
  }

  if (gridEl) {
    const gridFrag = document.createDocumentFragment();
    for (const group of groups) {
      const groupTools = toolsByGroup.get(group.id) || [];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `tc-cat-${group.id}`;
      btn.className = 'tc-cat-btn';
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', 'tc-panel');
      btn.dataset.groupId = group.id;

      const copy = document.createElement('span');
      copy.className = 'tc-cat-copy';

      const labelRow = document.createElement('span');
      labelRow.className = 'tc-cat-label';
      if (group.icon) {
        const icoSpan = document.createElement('span');
        icoSpan.className = 'tc-cat-ico';
        icoSpan.setAttribute('aria-hidden', 'true');
        icoSpan.innerHTML = iconSvg(group.icon, { class: 'tc-cat-ico-svg' });
        labelRow.appendChild(icoSpan);
      }
      labelRow.appendChild(document.createTextNode(group.label));

      const desc = document.createElement('span');
      desc.className = 'tc-cat-desc';
      desc.textContent = group.desc;

      copy.appendChild(labelRow);
      copy.appendChild(desc);

      const right = document.createElement('span');
      right.className = 'tc-cat-right';

      const pill = document.createElement('span');
      pill.className = 'tc-cat-pill';
      pill.textContent = groupTools.length === 1 ? '1 tool' : `${groupTools.length} tools`;

      const toggleIcon = document.createElement('span');
      toggleIcon.className = 'tc-cat-toggle';
      toggleIcon.setAttribute('aria-hidden', 'true');
      toggleIcon.appendChild(createPlusMinusIcon());

      right.appendChild(pill);
      right.appendChild(toggleIcon);

      btn.appendChild(copy);
      btn.appendChild(right);

      btn.addEventListener('click', () => {
        if (openGroupId === group.id && !activeSearch) {
          closePanel({ restoreFocus: false, persist: true });
        } else {
          if (activeSearch && searchInput) {
            activeSearch = '';
            searchInput.value = '';
            if (searchClearBtn) searchClearBtn.hidden = true;
          }
          lastTriggerEl = btn;
          openGroup(group.id, { persist: true, announce: true });
        }
      });

      catButtons.set(group.id, btn);
      catButtonList.push(btn);
      gridFrag.appendChild(btn);
    }
    gridEl.appendChild(gridFrag);
  }

  function announce(message) {
    if (!liveEl) return;
    liveEl.textContent = '';
    window.requestAnimationFrame(() => { liveEl.textContent = message; });
  }

  function updateArrows() {
    if (!sliderEl || !prevBtn || !nextBtn) return;
    if (!panelVisible || sliderEl.hidden) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
      if (arrowsWrap) arrowsWrap.hidden = true;
      return;
    }
    const maxScroll = sliderEl.scrollWidth - sliderEl.clientWidth;
    if (maxScroll <= 2) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
      if (arrowsWrap) arrowsWrap.hidden = true;
      return;
    }
    const canLeft = sliderEl.scrollLeft > 2;
    const canRight = sliderEl.scrollLeft < maxScroll - 2;
    prevBtn.hidden = !canLeft;
    nextBtn.hidden = !canRight;
    if (arrowsWrap) arrowsWrap.hidden = !canLeft && !canRight;
  }

  function scheduleArrowUpdate() {
    if (scrollRaf !== null) return;
    scrollRaf = window.requestAnimationFrame(() => {
      scrollRaf = null;
      updateArrows();
    });
  }

  function scrollOneCard(direction) {
    if (!sliderEl) return;
    const firstCard = sliderEl.querySelector('.tc-card');
    const step = firstCard ? firstCard.getBoundingClientRect().width + CARD_STEP_GAP : 250;
    sliderEl.scrollBy({ left: direction * step, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  function syncCategoryButtons() {
    for (const [id, btn] of catButtons.entries()) {
      const isOpen = panelVisible && !activeSearch && openGroupId === id;
      btn.classList.toggle('tc-cat-open', isOpen);
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }

  function renderCards(list) {
    if (!sliderEl || !emptyEl) return;
    sliderEl.textContent = '';

    if (list.length === 0) {
      sliderEl.hidden = true;
      emptyEl.hidden = false;
      if (emptyText) emptyText.textContent = `No tools matched "${activeSearch}". Try another keyword like GLB, FBX, sprites or rig.`;
      updateArrows();
      return;
    }

    emptyEl.hidden = true;
    sliderEl.hidden = false;

    const frag = document.createDocumentFragment();
    for (const tool of list) frag.appendChild(buildToolCard(tool, latestRuns));
    sliderEl.appendChild(frag);
    sliderEl.scrollLeft = 0;
    window.requestAnimationFrame(updateArrows);
  }

  function revealPanel() {
    if (!panelWrap || !panelEl) return;
    if (closeTimer !== null) { window.clearTimeout(closeTimer); closeTimer = null; }
    panelEl.hidden = false;
    panelWrap.setAttribute('aria-hidden', 'false');
    panelVisible = true;

    if (prefersReducedMotion()) {
      panelWrap.classList.add('tc-panel-open');
      updateArrows();
    } else {
      void panelWrap.offsetHeight;
      panelWrap.classList.add('tc-panel-open');
      window.requestAnimationFrame(updateArrows);
    }
  }

  function openGroup(groupId, options = {}) {
    const { persist = true, announce: shouldAnnounce = false, scrollToSection = false } = options;
    const group = groupMap.get(groupId);
    if (!group) return;

    const list = toolsByGroup.get(groupId) || [];
    openGroupId = groupId;
    activeSearch = '';

    if (panelTitle) panelTitle.textContent = group.label;
    if (panelDesc) panelDesc.textContent = group.desc;
    if (panelMeta) {
      const countText = list.length === 1 ? '1 tool' : `${list.length} tools`;
      panelMeta.textContent = `${countText} · swipe or use the arrows`;
    }
    if (seeAllLink) {
      seeAllLink.href = group.toolsAnchor || '/tools';
      seeAllLink.textContent = `See all ${list.length} →`;
      seeAllLink.hidden = false;
    }

    revealPanel();
    renderCards(list);
    syncCategoryButtons();
    if (persist) writeSavedGroup(groupId);
    if (shouldAnnounce) announce(`${group.label} opened with ${list.length} tools.`);
    if (scrollToSection) {
      window.requestAnimationFrame(() => {
        rootElement.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      });
    }
  }

  function openSearchResults(rawQuery) {
    const trimmed = rawQuery.trim();
    activeSearch = trimmed;
    if (!trimmed) { closePanel({ restoreFocus: false, persist: false }); return; }

    const matches = searchTools(trimmed, indexedTools);
    openGroupId = null;
    lastTriggerEl = searchInput || null;

    if (panelTitle) panelTitle.textContent = 'Search results';
    if (panelDesc) panelDesc.textContent = `Matching tools for "${trimmed}"`;
    if (panelMeta) {
      panelMeta.textContent = matches.length === 0 ? '0 tools found'
        : matches.length === 1 ? '1 tool found'
        : `${matches.length} tools · swipe or use the arrows`;
    }
    if (seeAllLink) seeAllLink.hidden = true;

    revealPanel();
    renderCards(matches);
    syncCategoryButtons();
    announce(matches.length === 1 ? `1 tool matches ${trimmed}.` : `${matches.length} tools match ${trimmed}.`);
  }

  function closePanel(options = {}) {
    const { restoreFocus = true, persist = true } = options;
    const focusTarget = lastTriggerEl || (openGroupId ? catButtons.get(openGroupId) : null);

    openGroupId = null;
    if (activeSearch && searchInput) {
      activeSearch = '';
      searchInput.value = '';
      if (searchClearBtn) searchClearBtn.hidden = true;
    }

    panelVisible = false;
    syncCategoryButtons();
    if (persist) writeSavedGroup(CLOSED_SENTINEL);

    if (panelWrap && panelEl) {
      panelWrap.classList.remove('tc-panel-open');
      panelWrap.setAttribute('aria-hidden', 'true');
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      if (prefersReducedMotion()) {
        panelEl.hidden = true;
      } else {
        closeTimer = window.setTimeout(() => {
          closeTimer = null;
          if (!panelVisible) panelEl.hidden = true;
        }, 260);
      }
    }

    if (restoreFocus && focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus();
    }
  }

  function handleGridKeydown(event) {
    const currentBtn = event.target.closest('.tc-cat-btn');
    if (!currentBtn || !gridEl.contains(currentBtn)) return;
    const index = catButtonList.indexOf(currentBtn);
    if (index === -1) return;

    const total = catButtonList.length;
    const cols = (() => {
      if (catButtonList.length < 2) return 1;
      const firstTop = catButtonList[0].offsetTop;
      let count = 0;
      for (const b of catButtonList) {
        if (b.offsetTop === firstTop) count += 1;
        else break;
      }
      return Math.max(1, count);
    })();

    let nextIndex = null;
    switch (event.key) {
      case 'ArrowRight': nextIndex = (index + 1) % total; break;
      case 'ArrowLeft': nextIndex = (index - 1 + total) % total; break;
      case 'ArrowDown': nextIndex = index + cols < total ? index + cols : index % cols; break;
      case 'ArrowUp': nextIndex = index - cols >= 0 ? index - cols : Math.min(total - 1, Math.floor((total - 1) / cols) * cols + (index % cols)); break;
      case 'Home': nextIndex = 0; break;
      case 'End': nextIndex = total - 1; break;
      default: return;
    }
    event.preventDefault();
    catButtonList[nextIndex].focus();
  }

  function handleKeydown(event) {
    if (event.key !== 'Escape' || !panelVisible) return;
    if (!rootElement.contains(document.activeElement) && document.activeElement !== document.body) return;
    event.preventDefault();
    closePanel({ restoreFocus: true, persist: true });
  }

  function handleSearchInput() {
    const value = searchInput.value;
    if (searchClearBtn) searchClearBtn.hidden = value.length === 0;
    if (value.trim().length > 0) openSearchResults(value);
    else if (activeSearch) closePanel({ restoreFocus: false, persist: false });
  }

  function handleSearchClear() {
    if (!searchInput) return;
    searchInput.value = '';
    if (searchClearBtn) searchClearBtn.hidden = true;
    closePanel({ restoreFocus: false, persist: false });
    searchInput.focus();
  }

  function handlePrevClick() { scrollOneCard(-1); }
  function handleNextClick() { scrollOneCard(1); }
  function handleCloseClick() { closePanel({ restoreFocus: true, persist: true }); }

  function handleHashChange() {
    const hash = window.location.hash || '';
    if (!hash.startsWith(HASH_PREFIX)) return;
    const targetGroupId = decodeURIComponent(hash.slice(HASH_PREFIX.length));
    if (!groupMap.has(targetGroupId)) return;
    if (searchInput && activeSearch) {
      searchInput.value = '';
      if (searchClearBtn) searchClearBtn.hidden = true;
    }
    lastTriggerEl = catButtons.get(targetGroupId) || null;
    openGroup(targetGroupId, { persist: true, announce: true, scrollToSection: true });
  }

  let resizeObserver = null;
  function mount() {
    if (gridEl) gridEl.addEventListener('keydown', handleGridKeydown);
    if (searchInput) searchInput.addEventListener('input', handleSearchInput);
    if (searchClearBtn) searchClearBtn.addEventListener('click', handleSearchClear);
    if (emptyResetBtn) emptyResetBtn.addEventListener('click', handleSearchClear);
    if (prevBtn) prevBtn.addEventListener('click', handlePrevClick);
    if (nextBtn) nextBtn.addEventListener('click', handleNextClick);
    if (closeBtn) closeBtn.addEventListener('click', handleCloseClick);
    if (sliderEl) sliderEl.addEventListener('scroll', scheduleArrowUpdate, { passive: true });
    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('resize', scheduleArrowUpdate, { passive: true });
    window.addEventListener('hashchange', handleHashChange);

    if (sliderEl && typeof window.ResizeObserver === 'function') {
      resizeObserver = new window.ResizeObserver(scheduleArrowUpdate);
      resizeObserver.observe(sliderEl);
    }

    const initialHash = window.location.hash || '';
    if (initialHash.startsWith(HASH_PREFIX)) {
      const hashGroupId = decodeURIComponent(initialHash.slice(HASH_PREFIX.length));
      if (groupMap.has(hashGroupId)) {
        lastTriggerEl = catButtons.get(hashGroupId) || null;
        openGroup(hashGroupId, { persist: true, announce: false, scrollToSection: true });
      }
    } else {
      const savedGroupId = readSavedGroup();
      if (savedGroupId && groupMap.has(savedGroupId)) {
        lastTriggerEl = catButtons.get(savedGroupId) || null;
        openGroup(savedGroupId, { persist: false, announce: false, scrollToSection: false });
      } else if (savedGroupId !== CLOSED_SENTINEL && groups.length > 0) {
        // Auto-open the first category drawer on initial visit (apps ordered most-run from left)
        const firstId = groups[0].id;
        lastTriggerEl = catButtons.get(firstId) || null;
        openGroup(firstId, { persist: false, announce: false, scrollToSection: false });
      }
    }

    // Refresh live run counts and re-order tools most-run from left
    fetchUsageCounts()
      .then(() => {
        if (!rootElement.isConnected) return;
        latestRuns = cachedUsageRuns() || {};
        resortAllGroups(latestRuns);
        if (panelVisible && !activeSearch && openGroupId) {
          const prevScroll = sliderEl ? sliderEl.scrollLeft : 0;
          renderCards(toolsByGroup.get(openGroupId) || []);
          if (sliderEl && prevScroll > 0) sliderEl.scrollLeft = prevScroll;
        }
      })
      .catch(() => {});

    return destroy;
  }

  function destroy() {
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
    if (gridEl) gridEl.removeEventListener('keydown', handleGridKeydown);
    if (searchInput) searchInput.removeEventListener('input', handleSearchInput);
    if (searchClearBtn) searchClearBtn.removeEventListener('click', handleSearchClear);
    if (emptyResetBtn) emptyResetBtn.removeEventListener('click', handleSearchClear);
    if (prevBtn) prevBtn.removeEventListener('click', handlePrevClick);
    if (nextBtn) nextBtn.removeEventListener('click', handleNextClick);
    if (closeBtn) closeBtn.removeEventListener('click', handleCloseClick);
    if (sliderEl) sliderEl.removeEventListener('scroll', scheduleArrowUpdate);
    document.removeEventListener('keydown', handleKeydown);
    window.removeEventListener('resize', scheduleArrowUpdate);
    window.removeEventListener('hashchange', handleHashChange);
    if (resizeObserver) resizeObserver.disconnect();
  }

  return {
    element: rootElement,
    mount,
    openGroup: (groupId) => openGroup(groupId, { persist: true, announce: true }),
    closePanel: () => closePanel({ restoreFocus: false, persist: true }),
    destroy,
  };
}
