import './app-icon-generator.css';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';
import {
  createStudioSection,
  createSegmentedToggle,
  createChipGroup,
  createSelectRow,
  createSliderRow,
  createToggleRow,
  createKeyValue,
  createPrimaryButton,
  createStudioModal,
  bindStudioShortcuts,
  createFisheyeLensOrb,
  createStudioTutorial,
  applyAlphaCutoutCanvas,
} from '../../shared/studio/index.js';
import {
  EXAMPLES,
  AI_ENGINES,
  AI_STYLES,
  createExampleCanvas,
  analyzeImageSource,
  generateIconPrompt,
} from './artwork.js';
import {
  FISHEYE_PRESETS,
  SHAPE_OPTIONS,
  GRADIENT_PRESETS,
  DEFAULT_ICON_CONFIG,
  renderStyledIcon,
  renderRawSource,
} from './renderer.js';
import {
  EXPORT_FORMATS,
  EXPORT_SIZE_PRESETS,
  exportIconSelection,
  exportMultiIconSet,
  vectorizeCanvasToSvg,
  triggerDownload,
  slugifyName,
} from './exporter.js';
import { SAMPLE_2D_IMAGE_LABEL, SAMPLE_2D_IMAGE_URL } from '../../shared/config/sampleImage.js';

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

const ICON_SVG = {
  examples:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>',
  upload:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>',
  camera:
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
  bg:
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18"/></svg>',
  refresh:
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
  copy:
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
  scissors:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" x2="8.12" y1="4" y2="15.88"/><line x1="14.47" x2="20" y1="14.48" y2="20"/><line x1="8.12" x2="12" y1="8.12" y2="12"/></svg>',
};

const BG_MODES = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
  { id: 'grid', label: 'Grid' },
];

const VIEW_MODES = [
  { id: 'live', label: 'Live', badge: 'LIVE + IPHONE' },
  { id: 'iphone', label: 'iPhone', badge: 'IPHONE FOCUS' },
  { id: 'store', label: 'Store', badge: 'APP STORE' },
  { id: 'game', label: 'Game', badge: 'GAME UI HUD' },
];

function buildIphoneMockupHtml(dataUrl, itemName, large = false, extraIcon = null) {
  const slots = [
    'Mail',
    'Photos',
    itemName,
    extraIcon ? extraIcon.name : 'Notes',
    'Maps',
    'Music',
    'Files',
    'Clock',
    'Camera',
    'Weather',
    'Calendar',
    'Settings',
  ];
  return `
    <div class="aig-iphone-frame${large ? ' aig-iphone-frame--large' : ''}">
      <div class="aig-iphone-top">
        <span class="aig-iphone-time">9:41</span>
        <div class="aig-iphone-notch"></div>
        <span class="aig-iphone-time">5G</span>
      </div>
      <div class="aig-iphone-grid">
        ${slots
          .map((lbl, i) => {
            if (i === 2) {
              return `<div class="aig-iphone-slot"><div class="aig-iphone-tile aig-iphone-tile--hero"><img src="${dataUrl}" alt="${itemName}"/></div><span class="aig-iphone-label">${lbl}</span></div>`;
            }
            if (i === 3 && extraIcon) {
              return `<div class="aig-iphone-slot"><div class="aig-iphone-tile aig-iphone-tile--hero"><img src="${extraIcon.thumbUrl}" alt="${extraIcon.name}"/></div><span class="aig-iphone-label">${lbl}</span></div>`;
            }
            return `<div class="aig-iphone-slot"><div class="aig-iphone-tile"></div><span class="aig-iphone-label">${lbl}</span></div>`;
          })
          .join('')}
      </div>
      <div class="aig-iphone-dock">
        <div class="aig-iphone-tile"></div>
        <div class="aig-iphone-tile"></div>
        <div class="aig-iphone-tile aig-iphone-tile--hero"><img src="${dataUrl}" alt=""/></div>
        <div class="aig-iphone-tile${extraIcon ? ' aig-iphone-tile--hero' : ''}">${extraIcon ? `<img src="${extraIcon.thumbUrl}" alt=""/>` : ''}</div>
      </div>
      <div class="aig-iphone-bar"></div>
    </div>`;
}

const PIXEL_SIZE_CHOICES = [
  { id: '16', label: '16 × 16 px (Favicon)', px: 16 },
  { id: '32', label: '32 × 32 px (Web)', px: 32 },
  { id: '48', label: '48 × 48 px (Android mdpi)', px: 48 },
  { id: '64', label: '64 × 64 px (Game / Web)', px: 64 },
  { id: '128', label: '128 × 128 px (Web / Mac)', px: 128 },
  { id: '167', label: '167 × 167 px (iPad Pro)', px: 167 },
  { id: '180', label: '180 × 180 px (iPhone @3x)', px: 180 },
  { id: '192', label: '192 × 192 px (Android PWA)', px: 192 },
  { id: '256', label: '256 × 256 px (Windows / Game)', px: 256 },
  { id: '512', label: '512 × 512 px (Play Store)', px: 512 },
  { id: '1024', label: '1024 × 1024 px (App Store / macOS)', px: 1024 },
  { id: '2048', label: '2048 × 2048 px (Ultra HD)', px: 2048 },
];

const PACK_EXPORT_PRESETS = EXPORT_SIZE_PRESETS.filter(
  (p) => p.kind !== 'single' && p.kind !== 'custom'
);

export function mount(container) {
  const workbenchLink = injectStylesheet(studioWorkbenchCssUrl);

  const state = {
    modeTab: 'examples',
    inputTab: 'examples',
    browserView: 'lens', // 'lens' (circular optical Fisheye Lens Orb) | 'grid'
    selectedExampleId: EXAMPLES[0].id,
    itemName: EXAMPLES[0].name,
    sourceMeta: { width: 1024, height: 1024, format: 'PNG', byteSize: 0 },
    sourceCanvas: createExampleCanvas(EXAMPLES[0].id, 1024),
    removeBg: false,
    cutoutTolerance: 22,
    cutoutInteriorHoles: true,
    cutoutSpotMode: false,
    cutoutExtraSeeds: [],
    cutoutCacheKey: '',
    cutoutPreviewCanvas: null,
    analysis: null,
    promptEngine: 'midjourney',
    promptStyle: EXAMPLES[0].style,
    promptVariant: 0,
    previewEnabled: true,
    viewMode: 'live',
    stageBgIndex: 0,
    exportPreset: 'custom', // 'custom' uses pixelSize in exportFormat, or a pack id ('web'|'xcode'|'android-zip'|'game-zip'|'full-zip')
    exportFormat: 'png',
    customSize: 180,
    svgColors: 12,
    renderVersion: 0,
    svgPreviewCache: null,
    stageSvgHovered: false,
    iconSet: [], // Multi-icon queue for 2-in-1 / N-in-1 export in 1 file
    combineMode: 'zip', // 'zip' (all icons in 1 ZIP) | 'sheet' (all icons in 1 combined PNG/WebP file)
    exporting: false,
    config: { ...DEFAULT_ICON_CONFIG },
  };

  // ==================== WORKBENCH SHELL (.ab-wb) ====================
  const pageWrap = document.createElement('div');
  pageWrap.className = 'aig-page-wrap';
  pageWrap.dataset.toolId = 'app-icon-generator';

  const workbench = document.createElement('section');
  workbench.className = 'aig-wb ab-wb';
  workbench.id = 'aig-workbench';
  workbench.setAttribute('aria-label', 'App Icon Generator Studio');

  workbench.innerHTML = `
    ${wbHeader({
      title: 'APP ICON GENERATOR',
      subtitle: 'ASSETBENCH.CO.UK · ALPHA CUTOUT · AI PROMPT · APPLE SPEC · XCODE & ANDROID',
      actionId: 'aig-header-export',
      actionLabel: 'Export Icon',
      statusId: 'aig-header-spec',
      statusText: 'APPLE SPEC · 22.5%',
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Icon Examples', active: true, attrs: 'data-wb-step="examples" data-tab-id="examples"' },
        { num: 2, label: 'Upload & Prompt', attrs: 'data-wb-step="upload" data-tab-id="upload"' },
        { num: 3, label: 'Alpha Cutout', attrs: 'data-wb-step="cutout"' },
        { num: 4, label: 'Style & FX', attrs: 'data-wb-step="effects" data-tab-id="effects"' },
        { num: 5, label: 'Export Pack', attrs: 'data-wb-step="export"' },
      ],
      'App Icon Generator workflow pipeline',
    )}

    <div class="ab-wb__body">
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll" id="aig-rail-left" aria-label="Source artwork and AI prompt">
        <div class="ab-wb__card" id="aig-source-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.image)} Starting Point</span>
            <span class="ab-wb__val-badge" id="aig-inputs-spec">${EXAMPLES.length} EXAMPLES</span>
          </div>
          <div class="aig-card-body" id="aig-source-body"></div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="aig-prompt-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} AI Prompt Crafter</span>
            <span class="ab-wb__val-badge" id="aig-prompt-spec">AUTO-ANALYSED</span>
          </div>
          <div class="aig-card-body" id="aig-prompt-body"></div>
        </div>
      </aside>

      <main class="ab-wb__stage aig-stage" id="aig-stage-main" aria-label="Live icon preview stage">
        <div class="ab-wb__vbar" id="aig-vbar" role="toolbar" aria-label="Stage view modes and actions"></div>
        <div class="aig-stage__viewport" id="aig-stage-viewport" data-bg="dark"></div>
        <div class="aig-stage__drop" id="aig-stage-drop">
          <span class="aig-stage__drop-title">Drop an image here</span>
          <span class="aig-stage__drop-sub">PNG · JPG · WebP · SVG · Or drag any example onto Stage</span>
        </div>
        <div class="ab-wb__vfoot aig-vfoot" id="aig-vfoot">
          <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
          <span class="ab-wb__val-badge" id="aig-stage-title">${state.itemName}</span>
          <span class="ab-wb__vfoot-hint ab-wb__mono" id="aig-stage-size">1024 × 1024 px · 100%</span>
          <span class="aig-stage-badge" id="aig-stage-badge">
            <span class="aig-stage-badge__dot" id="aig-stage-badge-dot" aria-hidden="true"></span>
            <span id="aig-stage-badge-text">LIVE + IPHONE</span>
          </span>
          <span class="ab-wb__vsep" aria-hidden="true"></span>
          <div class="aig-vfoot-scale" id="aig-vfoot-scale"></div>
        </div>
      </main>

      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll" id="aig-rail-right" aria-label="Alpha Cutout, styles and export">
        <div class="ab-wb__card" id="aig-cutout-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sparkles)} Background Remover</span>
            <span class="ab-wb__val-badge ab-wb__kv-v--emerald">ALPHA CUTOUT</span>
          </div>
          <div class="aig-card-body" id="aig-cutout-body"></div>
        </div>

        <div class="ab-wb__card" id="aig-config-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Style &amp; Export</span>
            <span class="ab-wb__val-badge" id="aig-config-spec">LIVE RENDER</span>
          </div>
          <div class="aig-card-body" id="aig-config-body"></div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber" id="aig-export-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.download)} Icon Set &amp; Export</span>
          </div>
          <div class="aig-card-body" id="aig-export-body"></div>
        </div>
      </aside>
    </div>

    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Export Packs &amp; Specs</span>
        <span class="ab-wb__bottom-sub" id="aig-bottom-output">180 × 180 px · PNG</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll" id="aig-bottom-strip" role="group" aria-label="Quick export presets">
        <button type="button" class="ab-wb__strip-card is-active" data-bottom-pack="custom">
          <span class="ab-wb__strip-title">Single Icon</span>
          <span class="ab-wb__strip-meta">PNG · WebP · ICO · SVG</span>
        </button>
        ${PACK_EXPORT_PRESETS.map(
          (p) => `
          <button type="button" class="ab-wb__strip-card" data-bottom-pack="${p.id}" title="${p.summary}">
            <span class="ab-wb__strip-title">${p.label}</span>
            <span class="ab-wb__strip-meta">${p.summary}</span>
          </button>`
        ).join('')}
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="aig-bottom-export">
            ${wbIcon(WB_ICONS.download)}
            <span id="aig-bottom-export-label">Export Icon</span>
          </button>
          <span class="ab-wb__ready-tag" id="aig-bottom-ready">Space: Raw · Ctrl+S: Export</span>
        </div>
      </div>
    </footer>
  `;

  // Header utility buttons (? How to Use, All Sizes Sheet) + Export CTA
  const headerRight = workbench.querySelector('.ab-wb__header-right');
  const headerExportBtn = workbench.querySelector('#aig-header-export');
  const statusSpec = workbench.querySelector('#aig-header-spec');

  const tutorialBtn = document.createElement('button');
  tutorialBtn.type = 'button';
  tutorialBtn.className = 'ab-wb__btn';
  tutorialBtn.textContent = '? How to Use';

  const inspectAllBtn = document.createElement('button');
  inspectAllBtn.type = 'button';
  inspectAllBtn.className = 'ab-wb__btn';
  inspectAllBtn.textContent = 'All Sizes Sheet';

  headerRight.insertBefore(tutorialBtn, headerExportBtn);
  headerRight.insertBefore(inspectAllBtn, headerExportBtn);

  const railLeft = workbench.querySelector('#aig-rail-left');
  const railRight = workbench.querySelector('#aig-rail-right');
  const sourceBody = workbench.querySelector('#aig-source-body');
  const promptBody = workbench.querySelector('#aig-prompt-body');
  const inputsSpecEl = workbench.querySelector('#aig-inputs-spec');
  const promptSpecEl = workbench.querySelector('#aig-prompt-spec');
  const cutoutCard = workbench.querySelector('#aig-cutout-card');
  const cutoutBody = workbench.querySelector('#aig-cutout-body');
  const configBody = workbench.querySelector('#aig-config-body');
  const exportBody = workbench.querySelector('#aig-export-body');
  const bottomOutputEl = workbench.querySelector('#aig-bottom-output');
  const bottomExportBtn = workbench.querySelector('#aig-bottom-export');
  const bottomExportLabel = workbench.querySelector('#aig-bottom-export-label');
  const stageMainEl = workbench.querySelector('#aig-stage-main');
  const stageVbar = workbench.querySelector('#aig-vbar');
  const stageViewport = workbench.querySelector('#aig-stage-viewport');
  const stageTitleEl = workbench.querySelector('#aig-stage-title');
  const stageSizeEl = workbench.querySelector('#aig-stage-size');
  const stageBadgeDot = workbench.querySelector('#aig-stage-badge-dot');
  const stageBadgeText = workbench.querySelector('#aig-stage-badge-text');
  const vfootScaleHost = workbench.querySelector('#aig-vfoot-scale');

  function setWbStep(step) {
    workbench.querySelectorAll('[data-wb-step]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.wbStep === step);
    });
  }

  // Stage wrapper object matching all stage methods
  const stage = {
    el: stageMainEl,
    viewport: stageViewport,
    setTitle: (text) => { stageTitleEl.textContent = text; },
    setSize: (text) => { stageSizeEl.textContent = text; },
    setBadge: (text, active = true) => {
      stageBadgeText.textContent = text;
      stageBadgeDot.style.opacity = active ? '1' : '0.35';
    },
    setBackground: (mode) => { stageViewport.dataset.bg = mode; },
  };

  // Drag & drop files or internal examples directly onto Stage
  let stageDragDepth = 0;
  stage.el.addEventListener('dragenter', (e) => {
    e.preventDefault();
    stageDragDepth += 1;
    stage.el.classList.add('is-dragover');
  });
  stage.el.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  stage.el.addEventListener('dragleave', (e) => {
    e.preventDefault();
    stageDragDepth = Math.max(0, stageDragDepth - 1);
    if (stageDragDepth === 0) stage.el.classList.remove('is-dragover');
  });
  stage.el.addEventListener('drop', (e) => {
    e.preventDefault();
    stageDragDepth = 0;
    stage.el.classList.remove('is-dragover');
    const exId = e.dataTransfer?.getData('text/x-aig-example');
    if (exId) {
      selectExample(exId);
      return;
    }
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageFile(file);
  });

  // ==================== CENTER STAGE CONTENT ====================
  const liveSplit = document.createElement('div');
  liveSplit.className = 'aig-live-split';

  const heroCol = document.createElement('div');
  heroCol.className = 'aig-hero-col';

  const heroWrap = document.createElement('div');
  heroWrap.className = 'aig-hero-wrap';

  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = 512;
  previewCanvas.height = 512;
  previewCanvas.className = 'aig-stage-canvas';
  previewCanvas.setAttribute('aria-label', 'Live app icon preview — drag to pan, scroll to zoom, or drop an image');

  const svgStageOverlay = document.createElement('div');
  svgStageOverlay.className = 'aig-svg-stage-overlay';
  svgStageOverlay.setAttribute('aria-hidden', 'true');

  heroWrap.append(previewCanvas, svgStageOverlay);
  heroCol.append(heroWrap);

  const liveIphoneWrap = document.createElement('div');
  liveIphoneWrap.setAttribute('aria-label', 'Live iPhone Home Screen mockup');

  liveSplit.append(heroCol, liveIphoneWrap);

  const simWrap = document.createElement('div');
  simWrap.className = 'aig-sim-wrap';
  simWrap.hidden = true;

  stage.viewport.append(liveSplit, simWrap);

  // Floating Top Toolbar (.ab-wb__vbar): View modes + BG cycle + Snapshot + Quick Remove BG
  const viewButtons = new Map();
  for (const vm of VIEW_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ab-wb__vbtn${vm.id === state.viewMode ? ' is-active' : ''}`;
    btn.textContent = vm.label;
    btn.addEventListener('click', () => {
      state.viewMode = vm.id;
      for (const [id, b] of viewButtons) b.classList.toggle('is-active', id === vm.id);
      renderStage();
    });
    viewButtons.set(vm.id, btn);
    stageVbar.appendChild(btn);
  }

  const sep1 = document.createElement('span');
  sep1.className = 'ab-wb__vsep';
  sep1.setAttribute('aria-hidden', 'true');
  stageVbar.appendChild(sep1);

  const bgToggleBtn = document.createElement('button');
  bgToggleBtn.type = 'button';
  bgToggleBtn.className = 'ab-wb__vbtn';
  bgToggleBtn.title = 'Cycle stage background (Dark / Light / Grid)';
  bgToggleBtn.innerHTML = `${ICON_SVG.bg}<span>Dark</span>`;
  bgToggleBtn.addEventListener('click', () => {
    state.stageBgIndex = (state.stageBgIndex + 1) % BG_MODES.length;
    const mode = BG_MODES[state.stageBgIndex];
    stage.setBackground(mode.id);
    bgToggleBtn.querySelector('span').textContent = mode.label;
  });

  const snapBtn = document.createElement('button');
  snapBtn.type = 'button';
  snapBtn.className = 'ab-wb__vbtn';
  snapBtn.title = 'Download 1024px PNG snapshot';
  snapBtn.innerHTML = `${ICON_SVG.camera}<span>Snap</span>`;
  snapBtn.addEventListener('click', () => handleSnapshot());

  const sep2 = document.createElement('span');
  sep2.className = 'ab-wb__vsep';
  sep2.setAttribute('aria-hidden', 'true');

  const stageRemoveBgBtn = document.createElement('button');
  stageRemoveBgBtn.type = 'button';
  stageRemoveBgBtn.id = 'aig-stage-removebg';
  stageRemoveBgBtn.className = 'ab-wb__vbtn ab-wb__vbtn--emerald';
  stageRemoveBgBtn.setAttribute('aria-pressed', 'false');
  stageRemoveBgBtn.title = 'Remove background live using AssetBench Alpha Cutout';
  stageRemoveBgBtn.innerHTML = `${ICON_SVG.scissors}<span>Remove BG</span>`;

  stageVbar.append(bgToggleBtn, snapBtn, sep2, stageRemoveBgBtn);

  // Inline Scale Slider inside Bottom Floating Pill (.ab-wb__vfoot)
  const scaleLbl = document.createElement('span');
  scaleLbl.className = 'ab-wb__vfoot-hint';
  scaleLbl.textContent = 'Scale';
  const scaleInput = document.createElement('input');
  scaleInput.type = 'range';
  scaleInput.id = 'aig-preview-scale';
  scaleInput.className = 'aig-vfoot-slider';
  scaleInput.min = '50';
  scaleInput.max = '180';
  scaleInput.step = '2';
  scaleInput.value = '100';
  scaleInput.setAttribute('aria-label', 'Scale graphic on preview');
  const scaleVal = document.createElement('span');
  scaleVal.className = 'ab-wb__val-badge';
  scaleVal.textContent = '100%';
  const scaleReset = document.createElement('button');
  scaleReset.type = 'button';
  scaleReset.className = 'ab-wb__vbtn';
  scaleReset.title = 'Reset scale & pan (100%)';
  scaleReset.textContent = '1:1';
  vfootScaleHost.append(scaleLbl, scaleInput, scaleVal, scaleReset);

  function setPreviewScale(pct) {
    const clamped = Math.max(50, Math.min(180, Math.round(pct)));
    state.config.scale = clamped / 100;
    scaleInput.value = String(clamped);
    scaleVal.textContent = `${clamped}%`;
    updateMetaLine();
    renderStage();
  }

  scaleInput.addEventListener('input', () => setPreviewScale(Number(scaleInput.value)));
  scaleReset.addEventListener('click', () => {
    state.config.panX = 0;
    state.config.panY = 0;
    setPreviewScale(100);
  });

  // Mouse wheel zoom on preview canvas
  previewCanvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 6 : -6;
      setPreviewScale(Math.round(state.config.scale * 100) + delta);
    },
    { passive: false }
  );

  // Pointer drag to pan graphic inside icon frame — OR click to punch out any trapped BG spot when Erase Spot is active!
  let panDrag = null;
  previewCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (state.removeBg && state.cutoutSpotMode) {
      const rect = previewCanvas.getBoundingClientRect();
      const padFrac = state.config.shadow ? 0.06 : 0;
      const u = ((e.clientX - rect.left) / Math.max(1, rect.width) - padFrac) / (1 - padFrac * 2);
      const v = ((e.clientY - rect.top) / Math.max(1, rect.height) - padFrac) / (1 - padFrac * 2);
      const zoom = Math.max(0.4, Math.min(2.2, Number(state.config.scale) || 1));
      const nx = (u - 0.5 - (Number(state.config.panX) || 0) / 100) / zoom + 0.5;
      const ny = (v - 0.5 - (Number(state.config.panY) || 0) / 100) / zoom + 0.5;
      if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
        state.cutoutExtraSeeds.push({ x: nx, y: ny });
        state.cutoutCacheKey = '';
        updateSpotBtnLabel();
        renderStage();
      }
      return;
    }
    panDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: state.config.panX,
      origPanY: state.config.panY,
    };
    previewCanvas.classList.add('is-panning');
    previewCanvas.setPointerCapture?.(e.pointerId);
  });
  previewCanvas.addEventListener('pointermove', (e) => {
    if (!panDrag) return;
    const rect = previewCanvas.getBoundingClientRect();
    const dxPct = ((e.clientX - panDrag.startX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - panDrag.startY) / Math.max(1, rect.height)) * 100;
    state.config.panX = Math.max(-45, Math.min(45, panDrag.origPanX + dxPct));
    state.config.panY = Math.max(-45, Math.min(45, panDrag.origPanY + dyPct));
    renderStage();
  });
  const endPan = () => {
    if (!panDrag) return;
    panDrag = null;
    previewCanvas.classList.remove('is-panning');
  };
  previewCanvas.addEventListener('pointerup', endPan);
  previewCanvas.addEventListener('pointercancel', endPan);

  // ==================== LEFT RAIL: EXAMPLES, UPLOAD & AI PROMPT ====================
  const inputSwitch = createSegmentedToggle({
    ariaLabel: 'Source input mode',
    value: state.inputTab,
    options: [
      { id: 'examples', label: 'Examples', iconSvg: ICON_SVG.examples },
      { id: 'upload', label: 'Upload', iconSvg: ICON_SVG.upload },
    ],
    onChange: (val) => setInputTab(val),
  });

  // --- Examples Section with Interactive Fisheye Lens Orb + Thumbnail Grid Toggle ---
  const examplesBox = createStudioSection({ label: 'Icon Examples', spec: '1/8' });

  const browserHeader = document.createElement('div');
  browserHeader.className = 'ab-studio-carousel__bar';
  const catReadout = document.createElement('span');
  catReadout.className = 'ab-studio-spec';
  catReadout.textContent = `${EXAMPLES[0].category} · ${EXAMPLES[0].name}`;

  const viewToggle = createChipGroup({
    ariaLabel: 'Example browser view',
    options: [
      { id: 'lens', label: 'Fisheye Lens' },
      { id: 'grid', label: 'Grid' },
    ],
    value: state.browserView,
    onChange: (val) => {
      state.browserView = val;
      lensWrap.hidden = val !== 'lens';
      gridWrap.hidden = val !== 'grid';
      if (val === 'lens') updateOrbCanvas();
    },
  });
  browserHeader.append(catReadout, viewToggle.el);

  const exampleCanvasCache = new Map();
  const getExampleThumbCanvas = (id) => {
    if (!exampleCanvasCache.has(id)) {
      exampleCanvasCache.set(id, createExampleCanvas(id, 512));
    }
    return exampleCanvasCache.get(id);
  };

  const fisheyeOrb = createFisheyeLensOrb({
    items: EXAMPLES.map((ex) => ({
      id: ex.id,
      name: ex.name,
      getCanvas: () => getExampleThumbCanvas(ex.id),
    })),
    selectedId: state.selectedExampleId,
    onSelect: (id) => selectExample(id),
    onDragStart: (e, id) => {
      if (id && id !== '__custom__') {
        e.dataTransfer?.setData('text/x-aig-example', id);
      }
    },
  });
  const lensWrap = fisheyeOrb.el;

  const gridWrap = document.createElement('div');
  gridWrap.className = 'aig-thumb-grid';
  gridWrap.hidden = true;

  const exampleButtons = new Map();
  EXAMPLES.forEach((ex, index) => {
    const thumbCanvas = createExampleCanvas(ex.id, 96);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.draggable = true;
    btn.className = `ab-studio-carousel__item${index === 0 ? ' is-active' : ''}`;
    btn.title = `${ex.category}: ${ex.name} (click or drag to Stage)`;

    const img = document.createElement('img');
    img.className = 'ab-studio-carousel__thumb';
    img.src = thumbCanvas.toDataURL('image/png');
    img.alt = ex.name;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'ab-studio-carousel__name';
    nameSpan.textContent = ex.name;

    btn.append(img, nameSpan);
    btn.addEventListener('click', () => selectExample(ex.id));
    btn.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/x-aig-example', ex.id);
    });
    exampleButtons.set(ex.id, btn);
    gridWrap.appendChild(btn);
  });

  examplesBox.el.append(browserHeader, lensWrap, gridWrap);

  // --- Upload Area Container ---
  const uploadBox = createStudioSection({ label: 'Upload Artwork', spec: 'DRAG · CLICK · PASTE' });
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  fileInput.hidden = true;

  const dropzone = document.createElement('div');
  dropzone.className = 'ab-studio-dropzone';
  dropzone.setAttribute('role', 'button');
  dropzone.tabIndex = 0;
  dropzone.innerHTML = `
    ${ICON_SVG.upload}
    <span class="ab-studio-dropzone__title">Drop an image or click to browse</span>
    <span class="ab-studio-dropzone__sub">PNG · JPG · WebP · SVG · Auto-analyses prompt</span>
  `;

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleImageFile(file);
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleImageFile(file);
    fileInput.value = '';
  });

  uploadBox.el.append(dropzone, fileInput);
  uploadBox.el.hidden = true;

  const metaLine = document.createElement('div');
  metaLine.className = 'ab-studio-meta';
  const metaDims = document.createElement('span');
  const metaFmt = document.createElement('span');
  metaLine.append(metaDims, metaFmt);

  sourceBody.append(inputSwitch.el, examplesBox.el, uploadBox.el, metaLine);

  // --- AI Auto-Analysis & Editable Prompt Section ---
  const engineChips = createChipGroup({
    ariaLabel: 'Target AI image generator',
    options: AI_ENGINES,
    value: state.promptEngine,
    onChange: (val) => {
      state.promptEngine = val;
      refreshPrompt();
    },
  });

  const styleSelect = createSelectRow({
    id: 'aig-prompt-style',
    ariaLabel: 'Visual prompt style',
    options: AI_STYLES.map((s) => ({ id: s.id, label: `Style: ${s.label}` })),
    value: state.promptStyle,
    onChange: (val) => {
      state.promptStyle = val;
      refreshPrompt();
    },
  });

  const promptTextarea = document.createElement('textarea');
  promptTextarea.className = 'ab-studio-textarea';
  promptTextarea.id = 'aig-prompt-output';
  promptTextarea.setAttribute('aria-label', 'Editable AI icon prompt');
  promptTextarea.placeholder = 'Upload an image or pick an example to auto-generate a tailored prompt...';

  const aiGenIconBtn = document.createElement('button');
  aiGenIconBtn.type = 'button';
  aiGenIconBtn.className = 'ab-wb__btn ab-wb__btn--amber ab-wb__btn--block';
  aiGenIconBtn.innerHTML = '<span>✨ Generate Icon (Free AI)</span>';
  aiGenIconBtn.addEventListener('click', async () => {
    const prompt = promptTextarea.value.trim();
    if (!prompt) return;
    aiGenIconBtn.disabled = true;
    const label = aiGenIconBtn.querySelector('span');
    label.textContent = 'Generating…';
    try {
      const res = await fetch('/api/ai/icon-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.image) throw new Error(data?.error || `HTTP ${res.status}`);
      const blob = await (await fetch(data.image)).blob();
      const file = new File([blob], 'ai-generated-icon.png', { type: blob.type || 'image/png' });
      await handleImageFile(file);
      label.textContent = '✓ Generated!';
      setTimeout(() => { label.textContent = '✨ Generate Icon (Free AI)'; }, 1800);
    } catch (err) {
      label.textContent = 'Failed — Try Again';
      console.error('[IconGenerator AI]', err);
      setTimeout(() => { label.textContent = '✨ Generate Icon (Free AI)'; }, 2200);
    } finally {
      aiGenIconBtn.disabled = false;
    }
  });

  const promptActions = document.createElement('div');
  promptActions.className = 'ab-wb__btn-row';

  const regenBtn = document.createElement('button');
  regenBtn.type = 'button';
  regenBtn.className = 'ab-wb__btn';
  regenBtn.innerHTML = `${ICON_SVG.refresh}<span>Regenerate</span>`;
  regenBtn.addEventListener('click', () => {
    state.promptVariant += 1;
    refreshPrompt();
  });

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'ab-wb__btn';
  copyBtn.innerHTML = `${ICON_SVG.copy}<span>Copy</span>`;
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promptTextarea.value);
      copyBtn.querySelector('span').textContent = 'Copied';
      setTimeout(() => {
        copyBtn.querySelector('span').textContent = 'Copy';
      }, 1400);
    } catch {
      promptTextarea.select();
    }
  });

  promptActions.append(regenBtn, copyBtn);
  promptBody.append(engineChips.el, styleSelect.el, promptTextarea, aiGenIconBtn, promptActions);

  // ==================== RIGHT RAIL: ALPHA CUTOUT, STYLE & EXPORT ====================
  // 0. Live Background Remover (Alpha Cutout)
  const removeBgBtn = document.createElement('button');
  removeBgBtn.type = 'button';
  removeBgBtn.id = 'aig-fx-removebg';
  removeBgBtn.className = 'ab-studio-bg-cta';
  removeBgBtn.setAttribute('aria-pressed', String(state.removeBg));
  removeBgBtn.innerHTML = `
    <span class="ab-studio-bg-cta__left">${ICON_SVG.scissors}<span>Remove Background</span></span>
    <span class="ab-studio-bg-cta__tag">Alpha Cutout</span>
  `;

  const cutoutStatusPill = document.createElement('div');
  cutoutStatusPill.className = 'ab-studio-engine-pill';
  cutoutStatusPill.hidden = !state.removeBg;
  cutoutStatusPill.innerHTML = `
    <span class="ab-studio-engine-pill__left">
      <span class="ab-studio-engine-pill__dot" aria-hidden="true"></span>
      <span>Using <strong>Alpha Cutout</strong> · Live BG Removal</span>
    </span>
    <a href="/alpha-cutout" target="_blank" rel="noopener">Full Tool ↗</a>
  `;

  const cutoutTolSlider = createSliderRow({
    id: 'aig-fx-cutout-tol',
    label: 'Cutout Tol',
    min: 8,
    max: 65,
    step: 1,
    value: state.cutoutTolerance,
    formatValue: (v) => `${v}%`,
    onChange: (v) => {
      state.cutoutTolerance = v;
      state.cutoutCacheKey = '';
      renderStage();
    },
  });
  cutoutTolSlider.el.hidden = !state.removeBg;

  const cutoutToolsRow = document.createElement('div');
  cutoutToolsRow.className = 'ab-studio-btn-row';
  cutoutToolsRow.hidden = !state.removeBg;

  const holesToggleBtn = document.createElement('button');
  holesToggleBtn.type = 'button';
  holesToggleBtn.className = 'aig-set-btn is-active';
  holesToggleBtn.textContent = 'Inner Holes: ON';
  holesToggleBtn.title = 'Automatically remove trapped background pockets (e.g. under arms or inside handles)';
  holesToggleBtn.addEventListener('click', () => {
    state.cutoutInteriorHoles = !state.cutoutInteriorHoles;
    holesToggleBtn.classList.toggle('is-active', state.cutoutInteriorHoles);
    holesToggleBtn.textContent = state.cutoutInteriorHoles ? 'Inner Holes: ON' : 'Inner Holes: OFF';
    state.cutoutCacheKey = '';
    renderStage();
  });

  const eraseSpotBtn = document.createElement('button');
  eraseSpotBtn.type = 'button';
  eraseSpotBtn.className = 'aig-set-btn';
  eraseSpotBtn.textContent = 'Click Spot to Erase';
  eraseSpotBtn.title = 'Click any stubborn background spot directly on the icon preview to erase it';
  const resetSpotsBtn = document.createElement('button');
  resetSpotsBtn.type = 'button';
  resetSpotsBtn.className = 'aig-set-btn';
  resetSpotsBtn.textContent = 'Reset';
  resetSpotsBtn.hidden = true;

  function updateSpotBtnLabel() {
    const n = state.cutoutExtraSeeds.length;
    eraseSpotBtn.classList.toggle('is-active', state.cutoutSpotMode);
    eraseSpotBtn.textContent = state.cutoutSpotMode ? 'Clicking Spots…' : n ? `Erase Spot (${n})` : 'Click Spot to Erase';
    resetSpotsBtn.hidden = n === 0;
    previewCanvas.style.cursor = state.removeBg && state.cutoutSpotMode ? 'crosshair' : '';
  }

  eraseSpotBtn.addEventListener('click', () => {
    state.cutoutSpotMode = !state.cutoutSpotMode;
    updateSpotBtnLabel();
  });

  resetSpotsBtn.addEventListener('click', () => {
    state.cutoutExtraSeeds = [];
    state.cutoutSpotMode = false;
    state.cutoutCacheKey = '';
    updateSpotBtnLabel();
    renderStage();
  });

  cutoutToolsRow.append(holesToggleBtn, eraseSpotBtn, resetSpotsBtn);

  function setRemoveBg(checked) {
    state.removeBg = Boolean(checked);
    cutoutCard.classList.toggle('ab-wb__card--emerald', state.removeBg);
    if (!state.removeBg) {
      state.cutoutSpotMode = false;
      updateSpotBtnLabel();
    }
    removeBgBtn.setAttribute('aria-pressed', String(state.removeBg));
    removeBgBtn.querySelector('.ab-studio-bg-cta__left span').textContent = state.removeBg
      ? 'BG Removed · Click to Restore'
      : 'Remove Background';
    removeBgBtn.querySelector('.ab-studio-bg-cta__tag').textContent = state.removeBg
      ? 'Using Alpha Cutout'
      : 'Alpha Cutout';
    stageRemoveBgBtn.setAttribute('aria-pressed', String(state.removeBg));
    stageRemoveBgBtn.querySelector('span').textContent = state.removeBg ? 'BG Removed' : 'Remove BG';
    cutoutStatusPill.hidden = !state.removeBg;
    cutoutTolSlider.el.hidden = !state.removeBg;
    cutoutToolsRow.hidden = !state.removeBg;
    if (state.removeBg) {
      setWbStep('cutout');
      if (state.config.gradientPreset === 'midnight' && state.config.gradientEnabled) {
        state.config.gradientPreset = 'transparent';
        state.config.gradientEnabled = false;
        gradientToggle.setChecked(false);
        gradientSelect.setValue('transparent');
        gradientSelect.el.disabled = true;
        state.stageBgIndex = 2; // Grid checkerboard
        stage.setBackground('grid');
        bgToggleBtn.querySelector('span').textContent = 'Grid';
      }
    }
    renderStage();
  }

  removeBgBtn.addEventListener('click', () => setRemoveBg(!state.removeBg));
  stageRemoveBgBtn.addEventListener('click', () => setRemoveBg(!state.removeBg));

  cutoutBody.append(removeBgBtn, cutoutStatusPill, cutoutTolSlider.el, cutoutToolsRow);

  // 1. Fisheye Lens & Backdrop Dropdowns
  const fisheyeSection = createStudioSection({ label: 'Fisheye Lens · Backdrop', spec: 'OPTICAL' });
  const fisheyeSelect = createSelectRow({
    id: 'aig-fisheye-select',
    ariaLabel: 'Fisheye Lens effect library',
    options: FISHEYE_PRESETS.map((p) => ({ id: p.id, label: p.label })),
    value: state.config.fisheye,
    onChange: (val) => {
      state.config.fisheye = val;
      fisheyeSection.setSpec(val === 'none' ? 'FLAT' : val.toUpperCase());
      renderStage();
    },
  });
  fisheyeSection.el.appendChild(fisheyeSelect.el);

  // 2. Shape & Corners
  const shapeSection = createStudioSection({ label: 'Shape & Corners', spec: '22.5% APPLE' });
  const shapeChips = createChipGroup({
    ariaLabel: 'Icon mask shape',
    options: SHAPE_OPTIONS,
    value: state.config.shape,
    onChange: (val) => {
      state.config.shape = val;
      if (val === 'squircle') {
        state.config.appleAutoSharpen = true;
        state.config.cornerRadius = 22.5;
        appleSharpenToggle.setChecked(true);
        cornerSlider.setValue(22.5);
      }
      updateShapeSpec();
      renderStage();
    },
  });

  const cornerSlider = createSliderRow({
    id: 'aig-corner-radius',
    label: 'Radius',
    min: 0,
    max: 50,
    step: 0.5,
    value: state.config.cornerRadius,
    formatValue: (v) => `${v}%`,
    onChange: (v) => {
      state.config.cornerRadius = v;
      if (Math.abs(v - 22.5) > 0.4 && state.config.appleAutoSharpen) {
        state.config.appleAutoSharpen = false;
        appleSharpenToggle.setChecked(false);
        if (state.config.shape === 'squircle') {
          state.config.shape = 'roundrect';
          shapeChips.setValue('roundrect');
        }
      }
      updateShapeSpec();
      renderStage();
    },
  });

  const appleSharpenToggle = createToggleRow({
    id: 'aig-apple-sharpen',
    label: 'Auto-sharpen Apple spec',
    hint: '22.5%',
    checked: state.config.appleAutoSharpen,
    onChange: (checked) => {
      state.config.appleAutoSharpen = checked;
      if (checked) {
        state.config.shape = 'squircle';
        state.config.cornerRadius = 22.5;
        shapeChips.setValue('squircle');
        cornerSlider.setValue(22.5);
      }
      updateShapeSpec();
      renderStage();
    },
  });

  shapeSection.el.append(shapeChips.el, cornerSlider.el, appleSharpenToggle.el);

  // 3. Compact 2-Column Effects Grid
  const effectsSection = createStudioSection({ label: 'Effects', spec: '6 CONTROLS' });

  const fxGrid = document.createElement('div');
  fxGrid.className = 'ab-studio-toggle-grid';

  const glowToggle = createToggleRow({
    id: 'aig-fx-glow',
    label: 'Glow',
    checked: state.config.glow,
    onChange: (checked) => {
      state.config.glow = checked;
      glowSlider.el.hidden = !checked;
      renderStage();
    },
  });

  const borderToggle = createToggleRow({
    id: 'aig-fx-border',
    label: 'Border',
    checked: state.config.border,
    onChange: (checked) => {
      state.config.border = checked;
      borderSlider.el.hidden = !checked;
      renderStage();
    },
  });

  const shadowToggle = createToggleRow({
    id: 'aig-fx-shadow',
    label: 'Shadow',
    checked: state.config.shadow,
    onChange: (checked) => {
      state.config.shadow = checked;
      renderStage();
    },
  });

  const bevelToggle = createToggleRow({
    id: 'aig-fx-bevel',
    label: 'Bevel',
    checked: state.config.bevel,
    onChange: (checked) => {
      state.config.bevel = checked;
      renderStage();
    },
  });

  const gradientToggle = createToggleRow({
    id: 'aig-fx-gradient',
    label: 'Gradient',
    checked: state.config.gradientEnabled,
    onChange: (checked) => {
      state.config.gradientEnabled = checked;
      gradientSelect.el.disabled = !checked;
      renderStage();
    },
  });

  const glossToggle = createToggleRow({
    id: 'aig-fx-gloss',
    label: 'Gloss',
    checked: state.config.gloss,
    onChange: (checked) => {
      state.config.gloss = checked;
      renderStage();
    },
  });

  fxGrid.append(
    glowToggle.el,
    borderToggle.el,
    shadowToggle.el,
    bevelToggle.el,
    gradientToggle.el,
    glossToggle.el
  );

  const glowSlider = createSliderRow({
    id: 'aig-fx-glow-int',
    label: 'Glow Amt',
    min: 15,
    max: 100,
    step: 5,
    value: state.config.glowIntensity,
    formatValue: (v) => `${v}%`,
    onChange: (v) => {
      state.config.glowIntensity = v;
      renderStage();
    },
  });
  glowSlider.el.hidden = !state.config.glow;

  const borderSlider = createSliderRow({
    id: 'aig-fx-border-w',
    label: 'Border Px',
    min: 6,
    max: 54,
    step: 2,
    value: state.config.borderWidth,
    formatValue: (v) => `${v}px`,
    onChange: (v) => {
      state.config.borderWidth = v;
      renderStage();
    },
  });
  borderSlider.el.hidden = !state.config.border;

  const gradientSelect = createSelectRow({
    id: 'aig-fx-gradient-preset',
    ariaLabel: 'Background gradient preset',
    options: GRADIENT_PRESETS.map((g) => ({ id: g.id, label: `Backdrop: ${g.label}` })),
    value: state.config.gradientPreset,
    onChange: (id) => {
      const preset = GRADIENT_PRESETS.find((g) => g.id === id) || GRADIENT_PRESETS[0];
      state.config.gradientPreset = preset.id;
      state.config.bg1 = preset.bg1;
      state.config.bg2 = preset.bg2;
      if (preset.id !== 'transparent') {
        bg1ColorPick.inp.value = preset.bg1;
        bg2ColorPick.inp.value = preset.bg2;
      }
      renderStage();
    },
  });

  const lensBackdropRow = document.createElement('div');
  lensBackdropRow.className = 'ab-studio-toggle-grid';
  lensBackdropRow.append(fisheyeSelect.el, gradientSelect.el);
  fisheyeSection.el.replaceChildren(fisheyeSection.el.firstElementChild, lensBackdropRow);

  // Clean 2-tab switch inside Right Inspector
  let rightTab = 'style';
  const rightSwitch = createSegmentedToggle({
    ariaLabel: 'Configure or Export options',
    value: rightTab,
    options: [
      { id: 'style', label: 'Style & FX' },
      { id: 'export', label: 'Export & SVG' },
    ],
    onChange: (val) => setRightTab(val),
  });

  const stylePane = document.createElement('div');
  stylePane.className = 'ab-studio-section';
  const exportPane = document.createElement('div');
  exportPane.className = 'ab-studio-section';
  exportPane.hidden = true;

  function setRightTab(tab) {
    rightTab = tab;
    rightSwitch.setValue(tab);
    stylePane.hidden = tab !== 'style';
    exportPane.hidden = tab !== 'export';
  }

  // Effect Colour Pickers Row: Glow, Border, BG 1, BG 2
  const colorRow = document.createElement('div');
  colorRow.className = 'ab-studio-color-row';
  const makeColorPill = (id, label, initial, onPick) => {
    const lbl = document.createElement('label');
    lbl.className = 'ab-studio-color-pill';
    lbl.htmlFor = id;
    const text = document.createElement('span');
    text.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'color';
    inp.id = id;
    inp.className = 'ab-studio-color';
    inp.value = initial;
    inp.addEventListener('input', () => onPick(inp.value));
    lbl.append(text, inp);
    return { lbl, inp };
  };

  const glowColorPick = makeColorPill('aig-col-glow', 'Glow', state.config.glowColor, (val) => {
    state.config.glowColor = val;
    if (!state.config.glow) {
      state.config.glow = true;
      glowToggle.setChecked(true);
      glowSlider.el.hidden = false;
    }
    renderStage();
  });
  const borderColorPick = makeColorPill('aig-col-border', 'Border', state.config.borderColor, (val) => {
    state.config.borderColor = val;
    if (!state.config.border) {
      state.config.border = true;
      borderToggle.setChecked(true);
      borderSlider.el.hidden = false;
    }
    renderStage();
  });
  const bg1ColorPick = makeColorPill('aig-col-bg1', 'BG 1', state.config.bg1, (val) => {
    state.config.bg1 = val;
    state.config.gradientEnabled = true;
    state.config.gradientPreset = 'midnight';
    gradientToggle.setChecked(true);
    gradientSelect.el.disabled = false;
    renderStage();
  });
  const bg2ColorPick = makeColorPill('aig-col-bg2', 'BG 2', state.config.bg2, (val) => {
    state.config.bg2 = val;
    state.config.gradientEnabled = true;
    state.config.gradientPreset = 'midnight';
    gradientToggle.setChecked(true);
    gradientSelect.el.disabled = false;
    renderStage();
  });

  colorRow.append(glowColorPick.lbl, borderColorPick.lbl, bg1ColorPick.lbl, bg2ColorPick.lbl);
  effectsSection.el.append(fxGrid, colorRow, glowSlider.el, borderSlider.el);

  // 4. Export Formats & Pixel Sizes
  const sizesSection = createStudioSection({ label: 'Export Formats & Pixel Size', spec: 'PNG · WEBP · ICO · SVG · ZIP' });

  const formatChips = createChipGroup({
    ariaLabel: 'Single export file format',
    mono: true,
    options: EXPORT_FORMATS.map((f) => ({ id: f.id, label: f.id === 'svg' ? '.SVG Vector' : f.label })),
    value: state.exportFormat,
    onChange: (id) => {
      state.exportFormat = id;
      if (state.exportPreset !== 'custom') {
        state.exportPreset = 'custom';
        packChips.setValue('__none__');
      }
      svgColorsSlider.el.hidden = id !== 'svg';
      svgEnginePill.hidden = id !== 'svg';
      modeSheetBtn.textContent = id === 'svg' ? '1 SVG' : '1 PNG';
      updateOutputKeyValue();
    },
  });

  const svgEnginePill = document.createElement('div');
  svgEnginePill.className = 'ab-studio-engine-pill';
  svgEnginePill.hidden = state.exportFormat !== 'svg';
  svgEnginePill.innerHTML = `
    <span class="ab-studio-engine-pill__left">
      <span class="ab-studio-engine-pill__dot" aria-hidden="true"></span>
      <span>Editable <strong>.SVG Vector</strong> · Hover to preview</span>
    </span>
    <a href="/image-to-vector" target="_blank" rel="noopener">Full Tool ↗</a>
  `;

  const svgColorsSlider = createSliderRow({
    id: 'aig-svg-colors',
    label: 'SVG Colours',
    min: 2,
    max: 32,
    step: 1,
    value: state.svgColors,
    formatValue: (v) => `${v} col`,
    onChange: (v) => {
      state.svgColors = v;
      updateOutputKeyValue();
      if (!svgHoverCard.hidden) scheduleSvgHoverPreview(svgColorsSlider.el);
    },
  });
  svgColorsSlider.el.hidden = state.exportFormat !== 'svg';

  // Floating Hover SVG Vector Preview Popover
  const svgHoverCard = document.createElement('div');
  svgHoverCard.className = 'aig-svg-hover-card';
  svgHoverCard.hidden = true;
  svgHoverCard.setAttribute('role', 'status');
  svgHoverCard.innerHTML = `
    <div class="aig-svg-hover-card__head">
      <span class="ab-studio-micro">SVG VECTOR PREVIEW</span>
      <span class="ab-studio-spec ab-studio-spec--accent" data-svg-badge>12 COL</span>
    </div>
    <div class="aig-svg-hover-card__canvas" data-svg-mount></div>
    <div class="aig-svg-hover-card__meta">
      <span data-svg-paths>Tracing paths…</span>
      <span data-svg-kb>—</span>
    </div>
  `;
  const svgHoverBadge = svgHoverCard.querySelector('[data-svg-badge]');
  const svgHoverMount = svgHoverCard.querySelector('[data-svg-mount]');
  const svgHoverPaths = svgHoverCard.querySelector('[data-svg-paths]');
  const svgHoverKb = svgHoverCard.querySelector('[data-svg-kb]');

  let svgHoverTimer = 0;

  function computeSvgPreviewData() {
    const key = `${state.renderVersion}:${state.svgColors}`;
    if (state.svgPreviewCache && state.svgPreviewCache.key === key) {
      return state.svgPreviewCache;
    }
    const master = document.createElement('canvas');
    master.width = 256;
    master.height = 256;
    renderStyledIcon(master, getActiveSourceCanvas(false), state.config, { includeMarginShadow: false });
    const svg = vectorizeCanvasToSvg(master, {
      colorCount: state.svgColors,
      outputSize: 256,
      workDim: 160,
      title: state.itemName,
    });
    const pathMatches = svg.match(/<path\b/g);
    const paths = pathMatches ? pathMatches.length : 0;
    const kb = `${Math.max(0.5, svg.length / 1024).toFixed(1)} KB`;
    state.svgPreviewCache = { key, svg, paths, kb, colors: state.svgColors };
    return state.svgPreviewCache;
  }

  function positionSvgHoverCard(anchor) {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const cardW = 228;
    const cardH = 278;
    const gap = 12;
    let left = rect.left - cardW - gap;
    if (left < 12) left = Math.min(window.innerWidth - cardW - 12, rect.right + gap);
    let top = rect.top + rect.height / 2 - cardH / 2;
    top = Math.max(72, Math.min(window.innerHeight - cardH - 12, top));
    svgHoverCard.style.left = `${Math.round(left)}px`;
    svgHoverCard.style.top = `${Math.round(top)}px`;
  }

  function showSvgHoverPreview(anchor) {
    svgHoverCard.hidden = false;
    positionSvgHoverCard(anchor);
    const data = computeSvgPreviewData();
    svgHoverBadge.textContent = `${data.colors} COL`;
    svgHoverMount.innerHTML = data.svg;
    svgHoverPaths.textContent = `${data.paths} vector paths`;
    svgHoverKb.textContent = data.kb;
  }

  function scheduleSvgHoverPreview(anchor) {
    window.clearTimeout(svgHoverTimer);
    svgHoverTimer = window.setTimeout(() => showSvgHoverPreview(anchor), 55);
  }

  function hideSvgHoverPreview() {
    window.clearTimeout(svgHoverTimer);
    svgHoverCard.hidden = true;
  }

  const svgChipBtn = [...formatChips.el.querySelectorAll('button')].find((b) =>
    b.textContent.includes('SVG')
  );
  for (const trigger of [svgChipBtn, svgEnginePill, svgColorsSlider.el].filter(Boolean)) {
    trigger.addEventListener('pointerenter', () => scheduleSvgHoverPreview(trigger));
    trigger.addEventListener('pointerleave', () => hideSvgHoverPreview());
  }

  heroWrap.addEventListener('pointerenter', () => {
    if (state.exportFormat !== 'svg' || !state.previewEnabled) return;
    state.stageSvgHovered = true;
    const data = computeSvgPreviewData();
    svgStageOverlay.innerHTML = data.svg;
    svgStageOverlay.classList.add('is-visible');
    previewCanvas.style.opacity = '0.08';
    stage.setBadge(`SVG PREVIEW · ${data.colors} COL`, true);
  });
  heroWrap.addEventListener('pointerleave', () => {
    if (!state.stageSvgHovered) return;
    state.stageSvgHovered = false;
    svgStageOverlay.classList.remove('is-visible');
    previewCanvas.style.opacity = '1';
    const activeView = VIEW_MODES.find((v) => v.id === state.viewMode) || VIEW_MODES[0];
    stage.setBadge(state.removeBg ? 'ALPHA CUTOUT · LIVE' : activeView.badge, true);
  });

  // Pixel Size Selector Dropdown + Direct Numeric px Input
  const pxRow = document.createElement('div');
  pxRow.className = 'ab-studio-px-row';

  const pixelSizeSelect = createSelectRow({
    id: 'aig-pixel-size',
    ariaLabel: 'Choose export icon size in pixels',
    options: PIXEL_SIZE_CHOICES.map((s) => ({ id: s.id, label: s.label })),
    value: String(state.customSize),
    onChange: (val) => {
      state.customSize = Number(val) || 180;
      customInput.value = String(state.customSize);
      state.exportPreset = 'custom';
      packChips.setValue('__none__');
      formatChips.el.hidden = false;
      updateOutputKeyValue();
    },
  });

  const pxInputWrap = document.createElement('div');
  pxInputWrap.className = 'ab-studio-px-wrap';
  const customInput = document.createElement('input');
  customInput.type = 'number';
  customInput.id = 'aig-custom-px';
  customInput.min = '16';
  customInput.max = '2048';
  customInput.step = '1';
  customInput.value = String(state.customSize);
  customInput.setAttribute('aria-label', 'Custom pixel dimension');
  customInput.addEventListener('input', () => {
    state.customSize = Math.max(16, Math.min(2048, Number(customInput.value) || 180));
    state.exportPreset = 'custom';
    packChips.setValue('__none__');
    formatChips.el.hidden = false;
    const match = PIXEL_SIZE_CHOICES.find((s) => s.px === state.customSize);
    if (match) pixelSizeSelect.setValue(match.id);
    updateOutputKeyValue();
  });
  const pxUnit = document.createElement('span');
  pxUnit.textContent = 'px';
  pxInputWrap.append(customInput, pxUnit);
  pxRow.append(pixelSizeSelect.el, pxInputWrap);

  const packChips = createChipGroup({
    ariaLabel: 'Multi-platform icon ZIP packs',
    mono: true,
    options: PACK_EXPORT_PRESETS.map((p) => ({ id: p.id, label: p.label, title: p.summary })),
    value: '__none__',
    onChange: (id) => {
      if (state.exportPreset === id) {
        state.exportPreset = 'custom';
        packChips.setValue('__none__');
      } else {
        state.exportPreset = id;
      }
      updateOutputKeyValue();
    },
  });

  sizesSection.el.append(formatChips.el, svgEnginePill, svgColorsSlider.el, pxRow, packChips.el);

  stylePane.append(fisheyeSection.el, shapeSection.el, effectsSection.el);
  exportPane.append(sizesSection.el);
  configBody.append(rightSwitch.el, stylePane, exportPane);

  // Multi-Icon 2-in-1 Set Strip + Key Value + Amber Primary Export Button
  const setBar = document.createElement('div');
  setBar.className = 'aig-set-bar';

  const setThumbs = document.createElement('div');
  setThumbs.className = 'aig-set-thumbs';

  const setActions = document.createElement('div');
  setActions.className = 'aig-set-actions';

  const addToSetBtn = document.createElement('button');
  addToSetBtn.type = 'button';
  addToSetBtn.id = 'aig-add-to-set';
  addToSetBtn.className = 'aig-set-btn';
  addToSetBtn.textContent = '+ Add to Set';
  addToSetBtn.title = 'Save current styled icon to your multi-icon set for 2-in-1 download';

  const modeZipBtn = document.createElement('button');
  modeZipBtn.type = 'button';
  modeZipBtn.className = 'aig-set-btn is-active';
  modeZipBtn.textContent = '1 ZIP';
  modeZipBtn.hidden = true;
  modeZipBtn.title = 'Download all icons in 1 ZIP file';

  const modeSheetBtn = document.createElement('button');
  modeSheetBtn.type = 'button';
  modeSheetBtn.className = 'aig-set-btn';
  modeSheetBtn.textContent = '1 PNG';
  modeSheetBtn.hidden = true;
  modeSheetBtn.title = 'Combine all icons side-by-side into 1 single image file';

  const clearSetBtn = document.createElement('button');
  clearSetBtn.type = 'button';
  clearSetBtn.className = 'aig-set-btn';
  clearSetBtn.textContent = 'Clear';
  clearSetBtn.hidden = true;

  addToSetBtn.addEventListener('click', () => addCurrentIconToSet());
  modeZipBtn.addEventListener('click', () => {
    state.combineMode = 'zip';
    modeZipBtn.classList.add('is-active');
    modeSheetBtn.classList.remove('is-active');
    updateOutputKeyValue();
  });
  modeSheetBtn.addEventListener('click', () => {
    state.combineMode = 'sheet';
    modeSheetBtn.classList.add('is-active');
    modeZipBtn.classList.remove('is-active');
    updateOutputKeyValue();
  });
  clearSetBtn.addEventListener('click', () => {
    state.iconSet = [];
    renderSetBar();
    updateOutputKeyValue();
    renderStage();
  });

  setActions.append(addToSetBtn, modeZipBtn, modeSheetBtn, clearSetBtn);
  setBar.append(setThumbs, setActions);

  const outputKv = createKeyValue({ label: 'Output', value: '180 × 180 px · PNG' });
  const exportBtn = createPrimaryButton({
    label: 'Export Icon',
    shortcut: 'Ctrl+S',
    onClick: () => handleExport(),
  });
  exportBtn.el.className = 'ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg aig-export-primary';

  exportBody.append(setBar, outputKv.el, exportBtn.el);

  // Wire header, bottom bar & pipeline steps
  headerExportBtn?.addEventListener('click', () => handleExport());
  bottomExportBtn?.addEventListener('click', () => handleExport());

  workbench.querySelectorAll('[data-bottom-pack]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.bottomPack;
      if (id === 'custom') {
        state.exportPreset = 'custom';
        packChips.setValue('__none__');
      } else {
        state.exportPreset = id;
        packChips.setValue(id);
      }
      setRightTab('export');
      setWbStep('export');
      updateOutputKeyValue();
    });
  });

  workbench.querySelectorAll('[data-wb-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset.wbStep;
      setWbStep(step);
      if (step === 'examples') {
        setInputTab('examples');
        if (window.innerWidth < 1120) railLeft.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (step === 'upload') {
        setInputTab('upload');
        if (window.innerWidth < 1120) railLeft.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (step === 'cutout') {
        if (!state.removeBg) setRemoveBg(true);
        if (window.innerWidth < 1120) railRight.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (step === 'effects') {
        setRightTab('style');
        if (window.innerWidth < 1120) railRight.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } else if (step === 'export') {
        setRightTab('export');
        if (window.innerWidth < 1120) railRight.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });

  // ==================== ALL SIZES OVERLAY MODAL (Esc closable) ====================
  const sheetModal = createStudioModal({ title: 'All Export Formats & Sizes Contact Sheet' });
  inspectAllBtn.addEventListener('click', () => {
    renderContactSheet();
    sheetModal.open();
  });

  // ==================== IN-TOOL TUTORIAL PROMPTS (SKIP ONE ONLY — NO SKIP ALL) ====================
  const tutorial = createStudioTutorial({
    storageKey: 'ab-icon-generator-tour-v1',
    steps: [
      {
        title: '1. Live Stage, iPhone Mockup & Drag-and-Drop',
        body: 'Drop any PNG, JPG, WebP, or SVG directly onto this Stage. Drag the icon to reposition, scroll to zoom, or use the Scale slider — the live iPhone Home Screen updates in real time.',
        getTarget: () => stage.el,
      },
      {
        title: '2. Fisheye Lens Browser & Upload',
        body: 'Scroll or swipe the circular Fisheye Lens orb to browse built-in icon examples (or switch to Grid). Click Upload to import your own graphic.',
        getTarget: () => workbench.querySelector('#aig-source-card'),
        beforeShow: () => setInputTab('examples'),
      },
      {
        title: '3. Auto-Analysed AI Prompt Crafter',
        body: 'Every uploaded image or example is automatically analysed into a tailored prompt for Midjourney v6, DALL-E 3, or Flux.1. Edit freely or click Regenerate.',
        getTarget: () => promptTextarea,
      },
      {
        title: '4. Live Background Removal (Alpha Cutout)',
        body: 'Click Remove Background (or Remove BG in the top Stage bar) to strip solid or gradient backgrounds live using AssetBench’s Alpha Cutout engine — then dial Cutout Tolerance in real time.',
        getTarget: () => removeBgBtn,
      },
      {
        title: '5. Choose Pixel Size, .SVG Vector & Packs',
        body: 'Pick any exact pixel size (16px to 2048px) in PNG, WebP, ICO, or editable .SVG Vector (with custom colour count 2–32) — or select a multi-platform ZIP pack.',
        getTarget: () => sizesSection.el,
        beforeShow: () => setRightTab('export'),
      },
      {
        title: '6. Export Your Icon (Ctrl+S)',
        body: 'Hit Export (or press Ctrl+S) to download your icon or full platform pack. Press Space anytime to compare raw artwork vs styled preview.',
        getTarget: () => exportBtn.el,
      },
    ],
  });

  tutorialBtn.addEventListener('click', () => tutorial.start(0));

  pageWrap.append(workbench, sheetModal.el, tutorial.el, svgHoverCard);
  container.replaceChildren(pageWrap);

  // ==================== WORKFLOW HANDLERS ====================
  function getActiveSourceCanvas(forExport = false) {
    if (!state.removeBg || !state.sourceCanvas) return state.sourceCanvas;
    if (forExport) {
      return applyAlphaCutoutCanvas(state.sourceCanvas, {
        tolerance: state.cutoutTolerance,
        maxDim: 1024,
        removeInteriorHoles: state.cutoutInteriorHoles,
        extraSeeds: state.cutoutExtraSeeds,
      });
    }
    const seedSig = state.cutoutExtraSeeds.map((s) => `${s.x.toFixed(2)},${s.y.toFixed(2)}`).join(';');
    const key = `${state.selectedExampleId || state.itemName}:${state.sourceMeta.width}x${state.sourceMeta.height}:${state.cutoutTolerance}:${state.cutoutInteriorHoles}:${seedSig}`;
    if (state.cutoutCacheKey !== key || !state.cutoutPreviewCanvas) {
      state.cutoutPreviewCanvas = applyAlphaCutoutCanvas(state.sourceCanvas, {
        tolerance: state.cutoutTolerance,
        maxDim: 512,
        removeInteriorHoles: state.cutoutInteriorHoles,
        extraSeeds: state.cutoutExtraSeeds,
      });
      state.cutoutCacheKey = key;
    }
    return state.cutoutPreviewCanvas;
  }

  function updateOrbCanvas() {
    if (state.selectedExampleId) {
      fisheyeOrb.setSelected(state.selectedExampleId);
    } else {
      fisheyeOrb.setSelected('__custom__', { name: state.itemName, canvas: state.sourceCanvas });
    }
  }

  function updateShapeSpec() {
    const label = state.config.appleAutoSharpen
      ? 'APPLE SPEC · 22.5%'
      : `${state.config.shape.toUpperCase()} · ${state.config.cornerRadius}%`;
    shapeSection.setSpec(label);
    if (statusSpec) statusSpec.textContent = label;
  }

  function updateMetaLine() {
    const { width, height, format, byteSize } = state.sourceMeta;
    const kb = byteSize > 0 ? ` · ${Math.max(1, Math.round(byteSize / 1024))} KB` : '';
    const zoomPct = Math.round((state.config.scale || 1) * 100);
    metaDims.textContent = `${width} × ${height} px`;
    metaFmt.textContent = `${format}${kb}`;
    stage.setTitle(state.itemName);
    stage.setSize(`${width} × ${height} px · ${zoomPct}%`);
  }

  function renderSetBar() {
    setThumbs.innerHTML = '';
    const count = state.iconSet.length;
    if (count === 0) {
      const hint = document.createElement('span');
      hint.className = 'ab-studio-spec';
      hint.textContent = '2-IN-1 SET · 0 SAVED';
      setThumbs.appendChild(hint);
    } else {
      state.iconSet.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aig-set-item';
        btn.title = `${item.name} — click to remove from set`;
        btn.innerHTML = `<img src="${item.thumbUrl}" alt="${item.name}"/><span class="aig-set-item__rm">×</span>`;
        btn.addEventListener('click', () => {
          state.iconSet.splice(idx, 1);
          renderSetBar();
          updateOutputKeyValue();
          renderStage();
        });
        setThumbs.appendChild(btn);
      });
    }
    const multi = count >= 2;
    modeZipBtn.hidden = !multi;
    modeSheetBtn.hidden = !multi;
    clearSetBtn.hidden = count === 0;
    addToSetBtn.textContent = count === 0 ? '+ Add to Set' : `+ Add (${count})`;
  }

  function addCurrentIconToSet() {
    const activeSrc = getActiveSourceCanvas(true);
    if (!activeSrc) return;
    const cloned = document.createElement('canvas');
    cloned.width = activeSrc.width;
    cloned.height = activeSrc.height;
    cloned.getContext('2d')?.drawImage(activeSrc, 0, 0);

    const thumb = document.createElement('canvas');
    thumb.width = 96;
    thumb.height = 96;
    renderStyledIcon(thumb, cloned, state.config, { includeMarginShadow: false });

    state.iconSet.push({
      id: `${Date.now()}-${state.iconSet.length}`,
      name: state.itemName,
      sourceCanvas: cloned,
      config: { ...state.config },
      thumbUrl: thumb.toDataURL('image/png'),
    });

    renderSetBar();
    updateOutputKeyValue();
    renderStage();
  }

  function syncExportButtonsUI(summaryText, btnLabel, disabled = state.exporting) {
    outputKv.setValue(summaryText);
    exportBtn.setLabel(btnLabel);
    exportBtn.setDisabled(disabled);
    if (bottomOutputEl) bottomOutputEl.textContent = summaryText;
    if (headerExportBtn) {
      headerExportBtn.textContent = btnLabel;
      headerExportBtn.disabled = disabled;
    }
    if (bottomExportBtn) bottomExportBtn.disabled = disabled;
    if (bottomExportLabel) bottomExportLabel.textContent = btnLabel;

    workbench.querySelectorAll('[data-bottom-pack]').forEach((btn) => {
      const id = btn.dataset.bottomPack;
      const active = state.exportPreset === id || (id === 'custom' && state.exportPreset === 'custom');
      btn.classList.toggle('is-active', active);
    });
  }

  function updateOutputKeyValue() {
    const fmtUpper = state.exportFormat.toUpperCase();
    const svgTag = state.exportFormat === 'svg' ? ` (${state.svgColors} col)` : '';
    if (state.iconSet.length >= 2) {
      const n = state.iconSet.length;
      if (state.combineMode === 'sheet') {
        const sheetFmt = state.exportFormat === 'svg' ? 'SVG' : state.exportFormat === 'webp' ? 'WEBP' : 'PNG';
        syncExportButtonsUI(
          `${n}-IN-1 ${sheetFmt} · ${state.customSize * n}×${state.customSize}${svgTag}`,
          `Export ${n}-in-1 ${sheetFmt}`
        );
      } else {
        syncExportButtonsUI(
          `${n}-IN-1 BUNDLE · ${state.customSize}px ${fmtUpper}${svgTag} · 1 ZIP`,
          `Export ${n}-in-1 File (ZIP)`
        );
      }
      return;
    }

    const preset = EXPORT_SIZE_PRESETS.find((p) => p.id === state.exportPreset) || EXPORT_SIZE_PRESETS[5];
    if (preset.kind === 'custom') {
      syncExportButtonsUI(
        `${state.customSize} × ${state.customSize} px · ${fmtUpper}${svgTag}`,
        state.exportFormat === 'svg' ? `Export .SVG (${state.svgColors} col)` : `Export ${state.customSize}px ${fmtUpper}`
      );
    } else if (preset.kind === 'single') {
      syncExportButtonsUI(
        `${preset.summary} · ${fmtUpper}${svgTag}`,
        `Export ${preset.px}px ${fmtUpper}`
      );
    } else {
      syncExportButtonsUI(preset.summary, `Export ${preset.label}`);
    }
  }

  function refreshPrompt() {
    state.analysis = analyzeImageSource(state.sourceCanvas, {
      width: state.sourceMeta.width,
      height: state.sourceMeta.height,
      format: state.sourceMeta.format,
      byteSize: state.sourceMeta.byteSize,
      name: state.itemName,
      subject: state.selectedExampleId
        ? EXAMPLES.find((e) => e.id === state.selectedExampleId)?.subject
        : undefined,
    });
    promptTextarea.value = generateIconPrompt({
      subject: state.analysis.subjectHint,
      engine: state.promptEngine,
      style: state.promptStyle,
      analysis: state.analysis,
      variant: state.promptVariant,
    });
    if (promptSpecEl) {
      promptSpecEl.textContent = state.analysis.dominantColors[0]?.toUpperCase() || 'READY';
    }
  }

  function setInputTab(tabId) {
    state.inputTab = tabId;
    inputSwitch.setValue(tabId);
    examplesBox.el.hidden = tabId !== 'examples';
    uploadBox.el.hidden = tabId !== 'upload';
    if (inputsSpecEl) {
      inputsSpecEl.textContent = tabId === 'examples' ? `${EXAMPLES.length} EXAMPLES` : 'UPLOAD + AI';
    }
    if (tabId === 'examples') updateOrbCanvas();
  }

  function selectExample(id) {
    const idx = EXAMPLES.findIndex((e) => e.id === id);
    const ex = EXAMPLES[idx >= 0 ? idx : 0];
    state.selectedExampleId = ex.id;
    state.itemName = ex.name;
    state.promptStyle = ex.style;
    styleSelect.setValue(ex.style);
    state.sourceMeta = { width: 1024, height: 1024, format: 'PNG', byteSize: 0 };
    state.sourceCanvas = createExampleCanvas(ex.id, 1024);
    state.cutoutExtraSeeds = [];
    state.cutoutSpotMode = false;
    updateSpotBtnLabel();
    state.cutoutCacheKey = '';
    state.cutoutPreviewCanvas = null;
    state.promptVariant = 0;

    for (const [exId, btn] of exampleButtons) {
      btn.classList.toggle('is-active', exId === ex.id);
    }
    examplesBox.setSpec(`${idx + 1}/${EXAMPLES.length}`);
    catReadout.textContent = `${ex.category} · ${ex.name}`;

    updateMetaLine();
    updateOrbCanvas();
    refreshPrompt();
    renderStage();
  }

  function handleImageFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 1024;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        state.selectedExampleId = null;
        state.itemName = file.name.replace(/\.[^.]+$/, '') || 'Custom Icon';
        state.sourceCanvas = c;
        state.cutoutExtraSeeds = [];
        state.cutoutSpotMode = false;
        updateSpotBtnLabel();
        state.cutoutCacheKey = '';
        state.cutoutPreviewCanvas = null;
        const fmt = (file.type.split('/')[1] || 'PNG').replace('svg+xml', 'SVG').toUpperCase();
        state.sourceMeta = { width: w, height: h, format: fmt, byteSize: file.size || 0 };
        state.promptVariant = 0;
        state.config.scale = 1;
        state.config.panX = 0;
        state.config.panY = 0;
        scaleInput.value = '100';
        scaleVal.textContent = '100%';

        for (const btn of exampleButtons.values()) btn.classList.remove('is-active');
        setInputTab('upload');
        setWbStep('upload');
        updateMetaLine();
        updateOrbCanvas();
        refreshPrompt();
        renderStage();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function renderStage() {
    if (!state.previewEnabled) {
      liveSplit.hidden = false;
      liveIphoneWrap.hidden = true;
      simWrap.hidden = true;
      renderRawSource(previewCanvas, state.sourceCanvas);
      stage.setBadge('PREVIEW OFF', false);
      return;
    }

    const activeSrc = getActiveSourceCanvas(false);
    renderStyledIcon(previewCanvas, activeSrc, state.config, { includeMarginShadow: true });
    state.renderVersion += 1;
    state.svgPreviewCache = null;
    if (state.stageSvgHovered && state.exportFormat === 'svg') {
      const data = computeSvgPreviewData();
      svgStageOverlay.innerHTML = data.svg;
    }
    fisheyeOrb.updateLivePreview(previewCanvas, state.itemName);

    const dataUrl = previewCanvas.toDataURL('image/png');
    const activeView = VIEW_MODES.find((v) => v.id === state.viewMode) || VIEW_MODES[0];
    stage.setBadge(state.removeBg ? 'ALPHA CUTOUT · LIVE' : activeView.badge, true);
    const secondSetIcon = state.iconSet.find((item) => item.name !== state.itemName) || state.iconSet[0] || null;

    if (state.viewMode === 'live') {
      liveSplit.hidden = false;
      liveIphoneWrap.hidden = false;
      simWrap.hidden = true;
      liveIphoneWrap.innerHTML = buildIphoneMockupHtml(dataUrl, state.itemName, false, secondSetIcon);
      return;
    }

    liveSplit.hidden = true;
    simWrap.hidden = false;

    if (state.viewMode === 'iphone') {
      simWrap.innerHTML = buildIphoneMockupHtml(dataUrl, state.itemName, true, secondSetIcon);
    } else if (state.viewMode === 'store') {
      simWrap.innerHTML = `
        <div class="aig-store-card">
          <div class="aig-store-row">
            <img class="aig-store-icon" src="${dataUrl}" alt="${state.itemName}"/>
            <div class="aig-store-meta">
              <span class="aig-store-title">${state.itemName}</span>
              <span class="aig-store-sub">iOS · iPadOS · macOS</span>
              <span class="aig-store-pill">GET</span>
            </div>
          </div>
          <div class="aig-store-sizes">
            ${[60, 44, 32, 20]
              .map(
                (px) => `
              <div class="aig-store-size-item">
                <img src="${dataUrl}" alt="" style="width:${px}px;height:${px}px;object-fit:contain;"/>
                <span>${px}px</span>
              </div>`
              )
              .join('')}
          </div>
        </div>`;
    } else {
      simWrap.innerHTML = `
        <div class="aig-game-hud">
          <span class="ab-studio-micro ab-studio-micro--muted">INVENTORY HOTBAR · 64px / 32px</span>
          <div class="aig-game-bar">
            ${[1, 2, 3, 4, 5]
              .map(
                (slot) => `
              <div class="aig-game-slot${slot === 1 ? ' aig-game-slot--active' : ''}">
                ${slot === 1 ? `<img src="${dataUrl}" alt="${state.itemName}"/>` : ''}
                <span class="aig-game-slot__key">${slot}</span>
              </div>`
              )
              .join('')}
          </div>
        </div>`;
    }
  }

  function renderContactSheet() {
    const master = document.createElement('canvas');
    master.width = 256;
    master.height = 256;
    renderStyledIcon(master, getActiveSourceCanvas(false), state.config, { includeMarginShadow: false });
    const url = master.toDataURL('image/png');
    const sizes = [
      { label: 'macOS 1024 · PNG/WebP', px: 64 },
      { label: 'Android 512 · Play Store', px: 58 },
      { label: 'iPhone 180 · @3x', px: 54 },
      { label: 'iPad Pro 167 · @2x', px: 50 },
      { label: 'Web 128 · PWA', px: 44 },
      { label: 'Web 64 · Favicon', px: 38 },
      { label: 'Web 32 · ICO/PNG', px: 30 },
      { label: 'Settings 58 · @2x', px: 34 },
      { label: 'Spotlight 80 · @2x', px: 40 },
      { label: 'Android 192 · xxxhdpi', px: 52 },
      { label: 'Game UI 256 · Sheet', px: 56 },
      { label: 'Favicon 16 · ICO', px: 22 },
    ];
    sheetModal.body.innerHTML = `
      <div class="aig-sheet-grid">
        ${sizes
          .map(
            (s) => `
          <div class="aig-sheet-cell">
            <img src="${url}" alt="${s.label}" style="width:${s.px}px;height:${s.px}px;"/>
            <span>${s.label}</span>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  async function handleSnapshot() {
    const snap = document.createElement('canvas');
    snap.width = 1024;
    snap.height = 1024;
    renderStyledIcon(snap, getActiveSourceCanvas(true), state.config, { includeMarginShadow: false });
    snap.toBlob((blob) => {
      if (blob) triggerDownload(blob, `${slugifyName(state.itemName)}-snapshot-1024.png`);
    }, 'image/png');
  }

  async function handleExport() {
    if (state.exporting || !state.sourceCanvas) return;
    state.exporting = true;
    syncExportButtonsUI(bottomOutputEl?.textContent || 'Exporting…', 'Exporting…', true);
    try {
      if (state.iconSet.length >= 2) {
        await exportMultiIconSet({
          items: state.iconSet,
          combineMode: state.combineMode,
          formatId: state.exportFormat,
          customSize: state.customSize,
          svgColors: state.svgColors,
        });
      } else {
        await exportIconSelection({
          sourceCanvas: getActiveSourceCanvas(true),
          config: state.config,
          presetId: state.exportPreset,
          formatId: state.exportFormat,
          customSize: state.customSize,
          svgColors: state.svgColors,
          itemName: state.itemName,
        });
      }
    } finally {
      state.exporting = false;
      updateOutputKeyValue();
    }
  }

  // Clipboard paste support anywhere on the tool page
  const onPaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type?.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleImageFile(file);
          break;
        }
      }
    }
  };
  window.addEventListener('paste', onPaste);

  // Shared keyboard shortcuts (Space = preview on/off, Ctrl+S = Export, Esc = close overlays)
  const unbindShortcuts = bindStudioShortcuts({
    onTogglePreview: () => {
      state.previewEnabled = !state.previewEnabled;
      renderStage();
    },
    onExport: () => handleExport(),
    onEscape: () => {
      if (sheetModal.isOpen()) sheetModal.close();
      if (tutorial.isOpen()) tutorial.close();
      hideSvgHoverPreview();
    },
  });

  // Initial render
  renderSetBar();
  updateShapeSpec();
  updateMetaLine();
  updateOutputKeyValue();
  updateOrbCanvas();
  refreshPrompt();
  renderStage();

  // Load our 0° Greenfolk Coin Vault generation as the initial artwork on mount (if the user hasn't picked another yet).
  let disposed = false;
  if (!navigator.connection?.saveData) {
    const initialImg = new Image();
    initialImg.crossOrigin = 'anonymous';
    initialImg.onload = () => {
      if (disposed || state.selectedExampleId !== EXAMPLES[0].id) return;
      const w = initialImg.naturalWidth || 1024;
      const h = initialImg.naturalHeight || 1024;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(initialImg, 0, 0, w, h);

      state.selectedExampleId = null;
      state.itemName = SAMPLE_2D_IMAGE_LABEL;
      state.sourceCanvas = c;
      state.cutoutExtraSeeds = [];
      state.cutoutSpotMode = false;
      updateSpotBtnLabel();
      state.cutoutCacheKey = '';
      state.cutoutPreviewCanvas = null;
      state.sourceMeta = { width: w, height: h, format: 'WEBP', byteSize: 0 };
      state.promptVariant = 0;

      for (const btn of exampleButtons.values()) btn.classList.remove('is-active');
      catReadout.textContent = `Vault 0° · ${SAMPLE_2D_IMAGE_LABEL}`;
      updateMetaLine();
      updateOrbCanvas();
      refreshPrompt();
      renderStage();
    };
    initialImg.src = SAMPLE_2D_IMAGE_URL;
  }

  // Auto-launch the guided in-tool prompts on first visit (can skip one step at a time, never skip all)
  const tourTimer = window.setTimeout(() => {
    if (!tutorial.hasCompleted()) tutorial.start(0);
  }, 450);

  return () => {
    disposed = true;
    window.clearTimeout(tourTimer);
    window.clearTimeout(svgHoverTimer);
    window.removeEventListener('paste', onPaste);
    unbindShortcuts();
    fisheyeOrb.destroy();
    tutorial.destroy();
    pageWrap.remove();
    workbenchLink.remove();
  };
}
