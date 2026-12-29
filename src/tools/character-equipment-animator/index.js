import * as THREE from 'three';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import cssUrl from './character-equipment-animator.css?url';
import { wbHeader, wbPipeline } from '../../shared/components/StudioWorkbench.js';
import {
  ATTACHMENT_SLOTS,
  HAND_ORIENTATION_PRESETS,
  ThumbnailRenderer,
  computeHandPresetTransform,
  defaultAttachmentTransform,
  getBoneWorldScale,
  inspectCharacter,
  inspectEquipment,
  bringStrayHome,
  samplePackFit,
  loadModelFromFile,
  loadModelFromUrl,
} from './loaders.js';
import {
  buildEquipmentRig,
  createAutoRigPoints,
  extractRigPointsFromSkeleton,
  makeRigPointId,
  validateRigWeights,
} from './rigger.js';
import { DEFAULT_MOTION_PARAMS, SecondaryMotionSimulator } from './physics.js';
import { buildCharacterBodyColliders, buildEquipmentProbes } from './collisions.js';
import {
  EQUIPMENT_PHYSICS_PRESETS,
  PreviewMotionDriver,
  detectBoneChains,
  getEquipmentPresetById,
  loadSavedPhysicsPresets,
  saveCustomPhysicsPreset,
} from './boneChains.js';
import {
  bakeEquipmentClips,
  exportCombinedAnimatedGlb,
  restoreNodeTransforms,
  snapshotNodeTransforms,
  verifyExportedGlb,
} from './exporter.js';
import { EquipmentViewport } from './viewport.js';
import strapsCssUrl from '../../shared/physics/straps/straps.css?url';
import { StrapSystem } from '../../shared/physics/straps/StrapSystem.js';
import { StrapOverlay } from '../../shared/physics/straps/overlay.js';
import { StrapPicker } from '../../shared/physics/straps/picker.js';
import { createStrapPanel } from '../../shared/physics/straps/panel.js';
import { LOOSE_BONES } from '../../shared/physics/straps/rig.js';

const SAMPLE_CHARACTER_URL = '/tools/character-equipment-animator/sample-benchbot.glb';
const SAMPLE_CHARACTER_NAME = 'AssetBench-Robot.glb';
const SAMPLE_EQUIPMENT_URL = '/tools/character-equipment-animator/sample-soviet-pack.glb';
const SAMPLE_EQUIPMENT_NAME = 'Backpack.glb';

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setSliderFill(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--pct', `${Math.max(0, Math.min(100, pct))}%`);
}

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const ICONS = {
  cubeLogo: `<img class="cea-logo__cube" src="/branding/asset-bench-logo.png" alt="AssetBench logo" width="32" height="32" decoding="async" />`,
  person: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2H4z"/></svg>`,
  pack: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="7" width="14" height="14" rx="3"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/><path d="M9 14h6"/></svg>`,
  wrench: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  attachCube: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2L21 7v10l-9 5-9-5V7l9-5z"/></svg>`,
  folder: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>`,
  trash: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`,
  wand: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/></svg>`,
  bone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5z"/></svg>`,
  link: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
  staticBox: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`,
  swayWaves: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8c3-2.5 6 2.5 9 0s6 2.5 9 0"/><path d="M3 13c3-2.5 6 2.5 9 0s6 2.5 9 0"/><path d="M3 18c3-2.5 6 2.5 9 0s6 2.5 9 0"/></svg>`,
  bounceArrows: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M8 8l4-4 4 4"/><path d="M8 16l4 4 4-4"/></svg>`,
  gravityDrop: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11"/><path d="M8 10l4 4 4-4"/><circle cx="12" cy="18.5" r="2.5"/></svg>`,
  fullscreen: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>`,
  camera: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
  gear: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  play: `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
  restart: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  loop: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
  download: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>`,
  mouse: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="3" width="12" height="18" rx="6"/><line x1="12" y1="7" x2="12" y2="11"/></svg>`,
  move: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>`,
  rotate: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>`,
  scale: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  rigNode: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><line x1="14.2" y1="9.8" x2="17.5" y2="6.5"/><line x1="9.8" y1="14.2" x2="6.5" y2="17.5"/></svg>`,
  selectObj: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4l7.2 16 2.6-6.2L20 11.2 4 4z"/></svg>`,
  eye: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  hand: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-4 0v4"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.8-5.9-2.2L3.3 16a2 2 0 0 1 2.8-2.8L8 15"/></svg>`,
};

export function mount(container) {
  const stylesheets = [studioWorkbenchCssUrl, strapsCssUrl, cssUrl].map(injectStylesheet);

  const state = {
    disposed: false,
    activeStep: 2, // Step 2 (Rig & Attach) active on first open per spec
    posStep: 0.005, // 5mm fine increment default (toggleable 5mm / 10mm)

    // Character
    characterRoot: null,
    characterInfo: null,
    characterFilename: '',
    characterThumb: '',
    characterBindSnapshot: null,

    // Equipment (supports 1 or more independently attached pieces)
    pieces: [],
    activePieceIndex: -1,
    addingExtraPiece: false,
    equipmentSource: null, // pristine loaded scene for re-rigging (active piece)
    equipmentInfo: null,
    equipmentFilename: '',
    equipmentThumb: '',
    rigPoints: [],
    selectedPointId: null,
    rigDirty: false,
    rigMode: 'auto', // 'auto' | 'flexible' | 'rigid'
    equipmentRig: null, // output of buildEquipmentRig()
    rigPreviewThumb: '',
    boneChains: null, // detectBoneChains() output for active piece

    // Attachment
    socketGroup: null,
    selectedSlot: 'spine',
    selectedBoneName: '',
    attachmentTransform: { posX: 0, posY: 0.05, posZ: -0.14, rotX: 0, rotY: 0, rotZ: 0, scale: 1.0 },
    inspectorTab: 'attachment', // 'attachment' | 'physics'

    // Animation & Live Preview
    mixer: null,
    activeClipIndex: -1,
    activeAction: null,
    playing: true,
    loop: true,
    playbackSpeed: 1.0,
    clipThumbs: new Map(),
    exportClipSelection: new Set(),
    previewDriver: new PreviewMotionDriver(),
    activePreviewAction: null, // null | 'idle' | 'walk' | 'run' | 'jump' | 'turn' | 'stop'

    // Baking & Preview Baked
    bakedClips: new Map(), // clipName -> { clip, bakedTrackCount, fps, duration, bakedAt }
    bakeDirty: false,
    baking: false,
    previewBaked: false,

    // Motion & Collisions
    motion: { ...DEFAULT_MOTION_PARAMS },
    simulator: new SecondaryMotionSimulator(),
    bodyColliders: null,
    equipProbes: [],
    showCollisions: false,
    lastContactText: 'Clear',
    selectedConstraintBone: '',

    // Export
    exporting: false,
    lastExportedBuffer: null,
    lastExportFilename: '',
    lastExportVerify: null,
    combinedThumb: '',
    addPointMode: false,
    gizmoMode: 'rig', // 'rig' | 'move' | 'rotate' | 'scale'
    objectSelected: false,
  };

  const thumbRenderer = new ThumbnailRenderer();

  container.innerHTML = `
    <div class="cea-page ab-wb cea-studio" id="cea-workbench">
      <!-- A. TOP HEADER (48px) -->
      ${wbHeader({
        title: 'CHARACTER EQUIPMENT ANIMATOR',
        subtitle: 'ASSETBENCH.CO.UK · ATTACH · RIG · ANIMATE · EXPORT',
        statusId: 'ceaHeaderStatus',
        statusText: 'Attach. Rig. Animate. Export.',
        actionId: 'ceaAboutBtn',
        actionLabel: 'ⓘ About',
      })}

      <!-- B. FOUR-STEP PIPELINE BAR (40px) -->
      ${wbPipeline(
        [
          { num: 1, label: 'Import', extraClass: 'cea-step', attrs: 'data-step="1"', countAttr: 'data-check="1" hidden' },
          { num: 2, label: 'Rig &amp; Attach', active: true, extraClass: 'cea-step', attrs: 'data-step="2"', countAttr: 'data-check="2" hidden' },
          { num: 3, label: 'Animate', extraClass: 'cea-step', attrs: 'data-step="3"', countAttr: 'data-check="3" hidden' },
          { num: 4, label: 'Export', extraClass: 'cea-step', attrs: 'data-step="4"', countAttr: 'data-check="4" hidden' },
        ],
        'Workflow steps',
        'cea-steps'
      )}

      <div class="cea-pipeline" id="ceaPipeline" aria-label="Production pipeline">
        <span class="cea-pipe-node" data-pipe="char"><span class="cea-pipe-dot"></span>Character GLB</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="equip"><span class="cea-pipe-dot"></span>Equipment GLB</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="rig"><span class="cea-pipe-dot"></span>Equipment Rig</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="socket"><span class="cea-pipe-dot"></span>Socket Attachment</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="anim"><span class="cea-pipe-dot"></span>Animation</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="combined"><span class="cea-pipe-dot"></span>Combined Character</span>
        <span class="cea-pipe-sep">→</span>
        <span class="cea-pipe-node" data-pipe="export"><span class="cea-pipe-dot"></span>Export</span>
      </div>

      <!-- MAIN 3-COLUMN WORKSPACE -->
      <div class="ab-wb__body cea-workspace">
        <!-- C. LEFT RAIL: ASSETS & RIGGING -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll cea-col-left">
          <!-- Character GLB Card -->
          <section class="ab-wb__card cea-card" id="ceaCharCard">
            <div class="ab-wb__card-head cea-card-head">
              <h2 class="ab-wb__card-title cea-card-title">${ICONS.person} Character GLB</h2>
            </div>
            <input type="file" id="ceaCharInput" accept=".glb,.gltf,.fbx" hidden />
            <div id="ceaCharBody"></div>
          </section>

          <!-- Equipment GLB Card -->
          <section class="ab-wb__card cea-card" id="ceaEquipCard">
            <div class="ab-wb__card-head cea-card-head">
              <h2 class="ab-wb__card-title cea-card-title">${ICONS.pack} Equipment GLB</h2>
            </div>
            <input type="file" id="ceaEquipInput" accept=".glb,.gltf,.fbx,.obj" hidden />
            <div id="ceaEquipBody"></div>
          </section>

          <!-- Rigging Tools Card -->
          <section class="ab-wb__card ab-wb__card--amber cea-card" id="ceaRigCard">
            <div class="ab-wb__card-head cea-card-head">
              <h2 class="ab-wb__card-title ab-wb__card-title--amber cea-card-title">${ICONS.wrench} Rigging Tools</h2>
            </div>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block cea-btn-amber" id="ceaAddPointBtn">+ Add Rig Point</button>
            <p class="cea-rig-hint" id="ceaRigHint">Drag points on the mesh to build the rig</p>
            <div class="cea-rig-preview-row">
              <div class="cea-rig-thumb" id="ceaRigThumb">
                <span class="cea-asset-thumb__empty">Rig preview</span>
              </div>
              <div class="cea-rig-stats" id="ceaRigStats">
                <div class="cea-rig-stat"><span class="cea-rig-stat-badge">✓</span><span>0 Points</span></div>
                <div class="cea-rig-stat"><span class="cea-rig-stat-badge">✓</span><span>Bones: 0</span></div>
                <div class="cea-rig-stat"><span class="cea-rig-stat-badge">✓</span><span>Weights: —</span></div>
              </div>
            </div>
            <div class="cea-rig-subactions">
              <button type="button" class="cea-btn-mini" id="ceaAutoPtsBtn" title="Auto-place starter rig points">Auto Pts</button>
              <button type="button" class="cea-btn-mini" id="ceaDelPtBtn" title="Remove selected rig point">Del Point</button>
              <button type="button" class="cea-btn-mini" id="ceaClearPtsBtn" title="Reset to single root point">Clear</button>
            </div>
            <button type="button" class="ab-wb__btn ab-wb__btn--block cea-btn-generate" id="ceaGenRigBtn">${ICONS.wand} Generate Rig</button>
          </section>
        </aside>

        <!-- D. CENTRAL 3D STAGE -->
        <main class="ab-wb__stage cea-viewport-shell" id="ceaViewportShell">
          <div class="cea-viewport-host" id="ceaViewportHost"></div>
          <div class="cea-poster-overlay" id="ceaPosterOverlay">
            <img src="/vault/benchbot-mascot-sm.webp?v=20261211" alt="BenchBot character preview" width="200" height="200" decoding="async" class="cea-poster-img" />
            <div class="cea-poster-copy">
              <p class="ab-wb__drop-title">Load a character &amp; equipment to start rigging</p>
              <p class="ab-wb__drop-sub">Drop your own GLBs on the left, or load our rigged BenchBot &amp; Backpack demo in one click.</p>
              <p class="sm-credit">Backpack: <a href="https://sketchfab.com/3d-models/old-soviet-backpack-bb89dfa7ec13478e85645497dfeafdcd" target="_blank" rel="noopener nofollow">Old Soviet Backpack</a> by TwilightFox, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener nofollow">CC BY 4.0</a>, modified</p>
            </div>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg cea-btn-amber" id="ceaLoadDemoBtn">▶ Load Demo Robot &amp; Backpack</button>
          </div>
          <canvas class="cea-axis-cube" id="ceaAxisCanvas" width="96" height="96" title="Click to reset camera view"></canvas>

          <div class="cea-vp-toast" id="ceaToast"></div>

          <!-- Top Floating Viewport Toolbar (.ab-wb__vbar) -->
          <div class="ab-wb__vbar cea-vp-transform-bar" role="toolbar" aria-label="Viewport object transform controls">
            <button type="button" class="ab-wb__vbtn cea-tbar-btn cea-tbar-btn--select" id="ceaSelectObjBtn" title="Select ONLY the equipment object to drag & reposition it cleanly (Q)">${ICONS.selectObj} Select Object</button>
            <span class="ab-wb__vsep cea-tbar-sep" aria-hidden="true"></span>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn" data-gizmo="move" title="Move equipment in 3D viewport (W)">${ICONS.move} Move</button>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn" data-gizmo="rotate" title="Rotate equipment in 3D viewport (E)">${ICONS.rotate} Rotate</button>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn" data-gizmo="scale" title="Scale equipment in 3D viewport (R)">${ICONS.scale} Scale</button>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn is-active" data-gizmo="rig" title="Drag amber rig points on mesh (G)">${ICONS.rigNode} Rig Pts</button>
            <span class="ab-wb__vsep cea-tbar-sep" aria-hidden="true"></span>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn cea-tbar-btn--hand" id="ceaHandMenuBtn" title="Snap equipment into character's hand in chosen orientation">${ICONS.hand} Place in Hand ▾</button>
            <span class="ab-wb__vsep cea-tbar-sep" aria-hidden="true"></span>
            <button type="button" class="ab-wb__vbtn cea-tbar-btn" id="ceaCleanBtn" aria-pressed="false" title="Hide every rig overlay and just watch the animation (H)">${ICONS.eye} Clean view</button>
          </div>

          <div class="cea-hand-popover" id="ceaHandPopover" hidden>
            <div class="cea-hand-pop-head">
              <span>Place Object in Hand</span>
              <button type="button" class="cea-reset-link" id="ceaCloseHandPop">✕</button>
            </div>
            <div id="ceaHandPresetList"></div>
            <div class="cea-hand-pop-foot">
              <button type="button" class="cea-btn-mini" id="ceaFlip180Btn" title="Flip equipment orientation 180°">↻ Flip 180°</button>
              <button type="button" class="cea-btn-mini" id="ceaTurn90Btn" title="Rotate equipment 90° around Y">⟳ Turn 90°</button>
            </div>
          </div>

          <div class="cea-vp-actions">
            <button type="button" class="cea-vp-icon-btn" id="ceaFullscreenBtn" title="Toggle fullscreen">${ICONS.fullscreen}</button>
            <button type="button" class="cea-vp-icon-btn" id="ceaScreenshotBtn" title="Capture viewport screenshot (PNG)">${ICONS.camera}</button>
            <button type="button" class="cea-vp-icon-btn" id="ceaSettingsBtn" title="Viewport display settings">${ICONS.gear}</button>
          </div>

          <div class="cea-vp-popover" id="ceaVpPopover" hidden>
            <div class="cea-vp-popover-title">Viewport Overlays</div>
            <label class="cea-check-row"><span>Show Rig Points &amp; Gizmo</span><input type="checkbox" id="ceaOptRig" checked /></label>
            <label class="cea-check-row"><span>Attachment Marker</span><input type="checkbox" id="ceaOptMarker" checked /></label>
            <label class="cea-check-row"><span>Character Skeleton</span><input type="checkbox" id="ceaOptSkel" /></label>
            <label class="cea-check-row"><span>Collision Hulls</span><input type="checkbox" id="ceaOptCollisions" /></label>
            <label class="cea-check-row"><span>Ground Grid</span><input type="checkbox" id="ceaOptGrid" checked /></label>
            <div class="cea-vp-pop-btns">
              <button type="button" class="cea-btn-mini" id="ceaFrameCharBtn">Frame Hero</button>
              <button type="button" class="cea-btn-mini" id="ceaFocusEquipBtn">Zoom Gear</button>
            </div>
          </div>

          <!-- Bottom Floating Viewport Dock (.ab-wb__vfoot) -->
          <div class="ab-wb__vfoot cea-vp-dock">
            <span class="ab-wb__vfoot-brand cea-vp-brand" aria-label="AssetBench"><img src="/branding/asset-bench-logo.png" alt="" width="16" height="16" decoding="async" /><span>ASSETBENCH</span></span>
            <span class="ab-wb__vsep cea-vp-dock-sep" aria-hidden="true"></span>
            <div class="ab-wb__vfoot-hint cea-vp-hint" id="ceaVpHint">${ICONS.mouse} <span>Drag to adjust rig points</span></div>
            <span class="ab-wb__vsep cea-vp-dock-sep" aria-hidden="true"></span>
            <button type="button" class="ab-wb__vbtn cea-dock-btn is-active" data-cam-view="hero" title="3/4 Hero profile view">3/4 Hero</button>
            <button type="button" class="ab-wb__vbtn cea-dock-btn" data-cam-view="back" title="Back view for backpacks &amp; capes">Back</button>
            <button type="button" class="ab-wb__vbtn cea-dock-btn" data-cam-view="gear" title="Close-up on equipment rig">Gear</button>
          </div>

          <!-- Contextual Step 4 Export Drawer -->
          <div class="cea-export-drawer" id="ceaExportDrawer" hidden>
            <h4>
              <span>Export &amp; Bake Options</span>
              <button type="button" class="cea-reset-link" id="ceaCloseExportDrawer">✕</button>
            </h4>
            <div class="cea-field-label">
              <span>Include Animations</span>
              <button type="button" class="cea-reset-link" id="ceaToggleAllClips">All / None</button>
            </div>
            <div class="cea-clip-checklist ab-wb__scroll" id="ceaExportClipList"></div>
            <div class="cea-asset-actions">
              <button type="button" class="cea-btn-mini" id="ceaVerifyReimportBtn" disabled>Re-import Verify</button>
              <button type="button" class="cea-btn-mini" id="ceaPreviewExportedBtn" disabled>Load Exported</button>
            </div>
            <div class="cea-verify-box" id="ceaVerifyBox" hidden></div>
          </div>
        </main>

        <!-- E. RIGHT INSPECTOR: SOCKET ATTACHMENT & COMPACT PHYSICS TAB -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll cea-col-right">
          <section class="ab-wb__card cea-card" id="ceaAttachCard">
            <div class="cea-inspector-tabs" role="tablist" aria-label="Inspector sections">
              <button type="button" class="cea-tab-btn is-active" id="ceaTabAttach" role="tab" aria-selected="true" data-inspector-tab="attachment">
                ${ICONS.attachCube} Attachment
              </button>
              <button type="button" class="cea-tab-btn" id="ceaTabPhysics" role="tab" aria-selected="false" data-inspector-tab="physics">
                <span class="cea-tab-dot" id="ceaPhysTabDot"></span> Physics
              </button>
            </div>

            <!-- TAB 1: ATTACHMENT SETTINGS (PRESERVED WORKFLOW) -->
            <div class="cea-tab-panel" id="ceaPanelAttachment" role="tabpanel">
              <label class="cea-field-label" for="ceaBoneSelect"><span>Attach To Bone</span></label>
              <div class="cea-select-wrap">
                <span class="cea-select-icon">${ICONS.bone}</span>
                <select class="cea-select" id="ceaBoneSelect"></select>
              </div>

              <div class="cea-field-label">
                <span>Position</span>
                <span class="cea-step-toggle" title="Fine position increment">
                  <button type="button" class="is-active" data-step-mm="0.005">5mm</button>
                  <button type="button" data-step-mm="0.01">10mm</button>
                </span>
              </div>
              <div class="cea-vec3-row">
                <label class="cea-num-box"><span class="cea-num-axis">X</span><input type="number" id="ceaPosX" step="0.005" value="0.00" /></label>
                <label class="cea-num-box"><span class="cea-num-axis">Y</span><input type="number" id="ceaPosY" step="0.005" value="0.05" /></label>
                <label class="cea-num-box"><span class="cea-num-axis">Z</span><input type="number" id="ceaPosZ" step="0.005" value="-0.14" /></label>
              </div>

              <div class="cea-field-label"><span>Rotation</span></div>
              <div class="cea-vec3-row">
                <label class="cea-num-box"><span class="cea-num-axis">X</span><input type="number" id="ceaRotX" step="1" value="0.0" /></label>
                <label class="cea-num-box"><span class="cea-num-axis">Y</span><input type="number" id="ceaRotY" step="1" value="0.0" /></label>
                <label class="cea-num-box"><span class="cea-num-axis">Z</span><input type="number" id="ceaRotZ" step="1" value="0.0" /></label>
              </div>

              <div class="cea-field-label">
                <span>Scale</span>
                <button type="button" class="cea-reset-link" id="ceaResetAttachBtn">Reset</button>
              </div>
              <div class="cea-scale-row">
                ${ICONS.link}
                <span class="ab-wb__val-badge cea-scale-val" id="ceaScaleVal">1.00</span>
                <input type="range" class="cea-slider" id="ceaScaleSlider" min="0.1" max="3.0" step="0.01" value="1.00" />
              </div>

              <button type="button" class="cea-btn-mini" id="ceaJumpPhysicsBtn" style="margin-top:4px;width:100%;">Open Physics &amp; Secondary Motion →</button>
            </div>

            <!-- TAB 2: COMPACT PHYSICS & SECONDARY MOTION TAB -->
            <div class="cea-tab-panel" id="ceaPanelPhysics" role="tabpanel" hidden>
              <!-- Master Physics On/Off + Rigid / Flexible mode -->
              <div class="cea-phys-top-row" id="ceaMotionSection">
                <label class="cea-switch-wrap" title="Enable or disable secondary motion physics on this equipment piece">
                  <input type="checkbox" id="ceaPhysEnabledChk" checked />
                  <span>Physics</span>
                </label>
                <div class="cea-seg-toggle" role="group" aria-label="Physics simulation type">
                  <button type="button" id="ceaPhysModeRigid" data-phys-mode="rigid" title="Rigid equipment bounce, sway &amp; gravity (backpacks, shields, armour)">Rigid</button>
                  <button type="button" id="ceaPhysModeFlex" class="is-active" data-phys-mode="flexible" title="Secondary bone chain bending (straps, ropes, belts, loose fabric)">Flexible</button>
                </div>
              </div>

              <!-- Equipment Physics Preset + Save -->
              <div class="cea-preset-bar">
                <select class="cea-compact-select" id="ceaEquipPresetSelect" aria-label="Equipment physics preset"></select>
                <button type="button" class="cea-btn-mini" id="ceaSavePresetBtn" title="Save current physics settings as a reusable preset">Save</button>
              </div>

              <!-- Motion Style Quick Cards -->
              <div class="cea-presets" role="radiogroup" aria-label="Movement preset">
                <button type="button" class="cea-preset-card is-active" data-preset="static">
                  ${ICONS.staticBox}
                  <span>Static</span>
                </button>
                <button type="button" class="cea-preset-card" data-preset="sway">
                  ${ICONS.swayWaves}
                  <span>Sway</span>
                </button>
                <button type="button" class="cea-preset-card" data-preset="bounce">
                  ${ICONS.bounceArrows}
                  <span>Bounce</span>
                </button>
                <button type="button" class="cea-preset-card" data-preset="gravity" title="World gravity sag, pendulum hang &amp; body collision">
                  ${ICONS.gravityDrop}
                  <span>Gravity</span>
                </button>
              </div>

              <!-- Basic Sliders (Live Adjustable) -->
              <div class="cea-slider-group">
                <div class="cea-slider-item">
                  <div class="cea-field-label"><span>Movement Strength</span><span class="cea-slider-mini-val" id="ceaStrengthVal">60%</span></div>
                  <input type="range" class="cea-slider" id="ceaStrengthSlider" min="0" max="100" step="1" value="60" />
                </div>

                <div class="cea-slider-grid-2">
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Stiffness</span><span class="cea-slider-mini-val" id="ceaStiffVal">14 Hz</span></div>
                    <input type="range" class="cea-slider" id="ceaStiffSlider" min="4" max="32" step="1" value="14" />
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Damping</span><span class="cea-slider-mini-val" id="ceaDampVal">0.36</span></div>
                    <input type="range" class="cea-slider" id="ceaDampSlider" min="0.12" max="0.95" step="0.02" value="0.36" />
                  </div>
                </div>

                <div class="cea-slider-grid-2">
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Gravity</span><span class="cea-slider-mini-val" id="ceaGravityVal">65%</span></div>
                    <input type="range" class="cea-slider" id="ceaGravitySlider" min="0" max="100" step="1" value="65" />
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Swing Limit</span><span class="cea-slider-mini-val" id="ceaMaxAngVal">22°</span></div>
                    <input type="range" class="cea-slider" id="ceaMaxAngSlider" min="5" max="45" step="1" value="22" />
                  </div>
                </div>

                <div class="cea-slider-grid-2">
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Bounce</span><span class="cea-slider-mini-val" id="ceaBounceVal">40%</span></div>
                    <input type="range" class="cea-slider" id="ceaBounceSlider" min="0" max="100" step="1" value="40" />
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Side Sway</span><span class="cea-slider-mini-val" id="ceaSwayVal">40%</span></div>
                    <input type="range" class="cea-slider" id="ceaSwaySlider" min="0" max="100" step="1" value="40" />
                  </div>
                </div>

                <div class="cea-slider-item">
                  <div class="cea-field-label"><span>Max Displacement</span><span class="cea-slider-mini-val" id="ceaMaxDispVal">9.5 cm</span></div>
                  <input type="range" class="cea-slider" id="ceaMaxDispSlider" min="1" max="25" step="0.5" value="9.5" />
                </div>
              </div>

              <!-- Master Collision Row -->
              <div class="cea-collision-box" id="ceaCollisionBox">
                <div class="cea-collision-head">
                  <label class="cea-col-chk" title="Master toggle for character body, floor &amp; equipment collisions">
                    <input type="checkbox" id="ceaColMasterChk" checked />
                    <span class="cea-collision-title">Collision</span>
                  </label>
                  <span class="cea-contact-badge" id="ceaContactBadge">Clear</span>
                </div>
              </div>

              <!-- Straps, belts and harnesses with their own bones -->
              <div id="ceaStrapsHost"></div>

              <!-- Live Preview Movement Actions -->
              <div class="cea-phys-box">
                <div class="cea-phys-box-head">
                  <span class="cea-phys-box-title">Preview Movement</span>
                  <button type="button" class="cea-reset-link" id="ceaPauseSimBtn" title="Pause or resume physics simulation">Pause Sim</button>
                </div>
                <div class="cea-action-grid" role="group" aria-label="Preview character actions">
                  <button type="button" class="cea-action-pill" data-preview-action="idle">Idle</button>
                  <button type="button" class="cea-action-pill" data-preview-action="walk">Walk</button>
                  <button type="button" class="cea-action-pill" data-preview-action="run">Run</button>
                  <button type="button" class="cea-action-pill" data-preview-action="jump">Jump</button>
                  <button type="button" class="cea-action-pill" data-preview-action="turn">Turn</button>
                  <button type="button" class="cea-action-pill" data-preview-action="stop">Stop</button>
                </div>
                <div class="cea-phys-util-row">
                  <button type="button" class="cea-phys-util-btn" id="ceaComparePhysBtn" title="Quickly toggle physics ON/OFF to compare movement">Compare: ON</button>
                  <button type="button" class="cea-phys-util-btn" id="ceaResetSimBtn" title="Zero velocities &amp; settle equipment back to rest">Reset Sim</button>
                </div>
                <button type="button" class="cea-phys-util-btn" id="ceaResetPhysBtn" title="Restore default physics settings for this equipment piece">Reset Settings</button>
              </div>

              <!-- Animation Baking (Keyframes -> GLB) -->
              <div class="cea-phys-box cea-phys-box--bake">
                <div class="cea-phys-box-head">
                  <span class="cea-phys-box-title">Animation Baking</span>
                  <span class="cea-bake-badge" id="ceaBakeStatus">Live Sim</span>
                </div>
                <div class="cea-bake-row">
                  <button type="button" class="ab-wb__btn ab-wb__btn--amber cea-btn-amber" id="ceaBakeBtn" style="padding:6px 10px;font-size:11.5px;">Bake Physics</button>
                  <select class="cea-speed-select" id="ceaFpsSelect" aria-label="Bake frame rate" title="Keyframes per second">
                    <option value="24">24 fps</option>
                    <option value="30" selected>30 fps</option>
                    <option value="60">60 fps</option>
                  </select>
                </div>
                <div class="cea-phys-util-row">
                  <button type="button" class="cea-phys-util-btn" id="ceaPreviewBakedBtn" disabled title="Play actual baked keyframe tracks with live physics bypassed">Preview Baked</button>
                  <button type="button" class="cea-phys-util-btn" id="ceaClearBakeBtn" disabled title="Undo and clear generated physics keyframes">Undo / Clear</button>
                </div>
              </div>

              <!-- Collapsible Advanced Settings -->
              <div class="cea-advanced">
                <button type="button" class="ab-wb__fold-btn cea-advanced-toggle" id="ceaAdvToggle" aria-expanded="false">
                  <span>Advanced Physics</span>
                  <span id="ceaAdvArrow">⌄</span>
                </button>
                <div class="cea-advanced-body" id="ceaAdvBody" hidden>
                  <div class="cea-adv-subhead">Secondary Bone Chains</div>
                  <div class="cea-chain-list ab-wb__scroll" id="ceaChainList">
                    <div class="cea-chain-empty">Load equipment with 2+ bones to configure chains.</div>
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Chain Flexibility</span><span class="cea-slider-mini-val" id="ceaFlexVal">1.0x</span></div>
                    <input type="range" class="cea-slider" id="ceaFlexSlider" min="0" max="2" step="0.1" value="1.0" />
                  </div>

                  <div class="cea-adv-subhead">Individual Bone Constraints</div>
                  <div class="cea-bone-constraint-box" id="ceaBoneConstraintBox">
                    <select class="cea-compact-select" id="ceaBoneConstraintSelect" aria-label="Select bone for constraints"></select>
                    <label class="cea-check-row">
                      <span>Simulate This Bone</span>
                      <input type="checkbox" id="ceaBoneEnabledChk" checked />
                    </label>
                    <div class="cea-slider-item">
                      <div class="cea-field-label"><span>Bone Max Angle</span><span class="cea-slider-mini-val" id="ceaBoneMaxAngVal">Auto</span></div>
                      <input type="range" class="cea-slider" id="ceaBoneMaxAngSlider" min="0" max="60" step="1" value="0" title="0 = inherit global Swing Limit" />
                    </div>
                    <div class="cea-slider-grid-2">
                      <div class="cea-slider-item">
                        <div class="cea-field-label"><span>Stiffness</span><span class="cea-slider-mini-val" id="ceaBoneStiffVal">100%</span></div>
                        <input type="range" class="cea-slider" id="ceaBoneStiffSlider" min="25" max="250" step="5" value="100" />
                      </div>
                      <div class="cea-slider-item">
                        <div class="cea-field-label"><span>Flex</span><span class="cea-slider-mini-val" id="ceaBoneFlexVal">100%</span></div>
                        <input type="range" class="cea-slider" id="ceaBoneFlexSlider" min="0" max="250" step="5" value="100" />
                      </div>
                    </div>
                  </div>

                  <div class="cea-adv-subhead">Collision Geometry</div>
                  <div class="cea-collision-row">
                    <label class="cea-col-chk" title="Character torso, head, arm &amp; leg capsules">
                      <input type="checkbox" id="ceaBodyColChk" checked />
                      <span>Body</span>
                    </label>
                    <label class="cea-col-chk" title="Ground floor plane collision">
                      <input type="checkbox" id="ceaFloorColChk" checked />
                      <span>Floor</span>
                    </label>
                    <label class="cea-col-chk" title="Peer equipment &amp; sibling chain collision">
                      <input type="checkbox" id="ceaEquipColChk" checked />
                      <span>Equip</span>
                    </label>
                    <button type="button" class="cea-hulls-btn" id="ceaShowHullsBtn" title="Visualize character body capsules &amp; equipment collision spheres">Show Hulls</button>
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Collision Clearance</span><span class="cea-slider-mini-val" id="ceaPadVal">15 mm</span></div>
                    <input type="range" class="cea-slider" id="ceaPadSlider" min="0" max="60" step="2" value="15" />
                  </div>

                  <div class="cea-adv-subhead">Wind &amp; Solver</div>
                  <div class="cea-slider-grid-2">
                    <div class="cea-slider-item">
                      <div class="cea-field-label"><span>Wind</span><span class="cea-slider-mini-val" id="ceaWindVal">0%</span></div>
                      <input type="range" class="cea-slider" id="ceaWindSlider" min="0" max="100" step="1" value="0" />
                    </div>
                    <div class="cea-slider-item">
                      <div class="cea-field-label"><span>Direction</span><span class="cea-slider-mini-val" id="ceaWindDirVal">0°</span></div>
                      <input type="range" class="cea-slider" id="ceaWindDirSlider" min="0" max="360" step="15" value="0" />
                    </div>
                  </div>
                  <div class="cea-field-label">
                    <span>Simulation Quality</span>
                    <select class="cea-speed-select" id="ceaQualitySelect">
                      <option value="low">Low (60 Hz)</option>
                      <option value="medium" selected>Medium (120 Hz)</option>
                      <option value="high">High (180 Hz)</option>
                    </select>
                  </div>
                  <div class="cea-slider-item">
                    <div class="cea-field-label"><span>Simulation Substeps</span><span class="cea-slider-mini-val" id="ceaSubstepsVal">6</span></div>
                    <input type="range" class="cea-slider" id="ceaSubstepsSlider" min="1" max="12" step="1" value="6" />
                  </div>
                  <div class="cea-field-label">
                    <span>Rigging Mode</span>
                    <select class="cea-speed-select" id="ceaRigModeSelect">
                      <option value="auto" selected>Auto</option>
                      <option value="flexible">Flexible</option>
                      <option value="rigid">Rigid</option>
                    </select>
                  </div>

                  <div class="cea-section-sub-row">
                    <span class="cea-section-sub" style="font-size:11px;">Extreme Limits</span>
                    <div class="cea-overdrive-controls">
                      <button type="button" class="cea-overdrive-btn" id="ceaOverdriveBtn" title="Unlock extreme parameter limits">🔥 Go Too Far</button>
                      <button type="button" class="cea-chaos-btn" id="ceaChaosBtn" hidden title="Push parameters to extreme cartoon overdrive">⚡ Max</button>
                    </div>
                  </div>
                  <div class="cea-overdrive-banner" id="ceaOverdriveBanner" hidden>
                    <span>Limits unlocked: <strong>400%</strong> · <strong>8×</strong> scale</span>
                    <label title="Bypass soft angle and bounce clamps"><input type="checkbox" id="ceaUnclampedChk" /> Unclamped</label>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <!-- 3 & 4. BOTTOM ANIMATION PREVIEW & EXPORT BAR (76px) -->
      <footer class="ab-wb__bottom cea-bottom-bar">
        <div class="ab-wb__bottom-left cea-anim-controls-wrap">
          <div class="ab-wb__bottom-label cea-anim-title">Animation Preview</div>
          <div class="cea-transport">
            <button type="button" class="cea-play-btn" id="ceaPlayBtn" title="Play animation">${ICONS.play}</button>
            <button type="button" class="cea-ctrl-btn" id="ceaPauseBtn" title="Pause animation">${ICONS.pause}</button>
            <button type="button" class="cea-ctrl-btn" id="ceaRestartBtn" title="Restart animation">${ICONS.restart}</button>
            <button type="button" class="cea-ctrl-btn is-active" id="ceaLoopBtn" title="Toggle loop">${ICONS.loop}</button>
            <select class="cea-speed-select" id="ceaSpeedSelect" aria-label="Playback speed">
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1" selected>1.0x</option>
              <option value="1.5">1.5x</option>
              <option value="2">2.0x</option>
            </select>
          </div>
        </div>

        <div class="ab-wb__strip ab-wb__scroll cea-clips-strip" id="ceaClipsStrip" role="list" aria-label="Detected character animations"></div>

        <div class="ab-wb__bottom-right cea-export-card" id="ceaExportCard">
          <div class="cea-export-preview" id="ceaExportPreview">
            <span class="cea-asset-thumb__empty">Preview</span>
          </div>
          <div class="ab-wb__ready-stack cea-export-cta-col">
            <button type="button" class="ab-wb__btn ab-wb__btn--amber cea-export-btn" id="ceaExportBtn">${ICONS.download} Export GLB</button>
            <div class="cea-export-status" id="ceaExportStatus">
              <span class="cea-export-status__icon is-warn">•</span>
              <span>Loading assets…</span>
            </div>
          </div>
        </div>
      </footer>

      <!-- About Modal -->
      <div class="cea-modal-backdrop" id="ceaAboutModal" hidden>
        <div class="cea-modal" role="dialog" aria-modal="true" aria-label="About Character Equipment Animator">
          <h3>Character Equipment Animator</h3>
          <p>Combine any rigged character GLB with separate wearable or handheld equipment — backpacks, swords, shields, helmets, shoulder armour, pouches, or capes — and export one standalone animated GLB.</p>
          <ol>
            <li><strong>Import:</strong> Drop your Character GLB and Equipment GLB (or try the built-in samples).</li>
            <li><strong>Rig &amp; Attach:</strong> Place rig points directly on unrigged equipment, click <em>Generate Rig</em> for automatic bone weights, and attach to any character bone with 5mm–10mm precision.</li>
            <li><strong>Animate:</strong> Choose <em>Static</em>, <em>Sway</em>, or <em>Bounce</em> and preview live against every animation clip detected in your character.</li>
            <li><strong>Export:</strong> Bake secondary spring motion directly into standard glTF animation tracks and download one game-ready combined GLB.</li>
          </ol>
          <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block cea-btn-amber" id="ceaCloseAboutBtn">Got it</button>
        </div>
      </div>
    </div>
  `;

  // Element references
  const el = {
    charCard: container.querySelector('#ceaCharCard'),
    charInput: container.querySelector('#ceaCharInput'),
    charBody: container.querySelector('#ceaCharBody'),
    equipCard: container.querySelector('#ceaEquipCard'),
    equipInput: container.querySelector('#ceaEquipInput'),
    equipBody: container.querySelector('#ceaEquipBody'),
    rigCard: container.querySelector('#ceaRigCard'),
    addPointBtn: container.querySelector('#ceaAddPointBtn'),
    rigHint: container.querySelector('#ceaRigHint'),
    rigThumb: container.querySelector('#ceaRigThumb'),
    rigStats: container.querySelector('#ceaRigStats'),
    autoPtsBtn: container.querySelector('#ceaAutoPtsBtn'),
    delPtBtn: container.querySelector('#ceaDelPtBtn'),
    clearPtsBtn: container.querySelector('#ceaClearPtsBtn'),
    genRigBtn: container.querySelector('#ceaGenRigBtn'),

    viewportShell: container.querySelector('#ceaViewportShell'),
    viewportHost: container.querySelector('#ceaViewportHost'),
    axisCanvas: container.querySelector('#ceaAxisCanvas'),
    toast: container.querySelector('#ceaToast'),
    fullscreenBtn: container.querySelector('#ceaFullscreenBtn'),
    screenshotBtn: container.querySelector('#ceaScreenshotBtn'),
    settingsBtn: container.querySelector('#ceaSettingsBtn'),
    vpPopover: container.querySelector('#ceaVpPopover'),
    optRig: container.querySelector('#ceaOptRig'),
    optMarker: container.querySelector('#ceaOptMarker'),
    optSkel: container.querySelector('#ceaOptSkel'),
    optCollisions: container.querySelector('#ceaOptCollisions'),
    optGrid: container.querySelector('#ceaOptGrid'),
    frameCharBtn: container.querySelector('#ceaFrameCharBtn'),
    focusEquipBtn: container.querySelector('#ceaFocusEquipBtn'),
    vpHint: container.querySelector('#ceaVpHint'),
    selectObjBtn: container.querySelector('#ceaSelectObjBtn'),
    handMenuBtn: container.querySelector('#ceaHandMenuBtn'),
    handPopover: container.querySelector('#ceaHandPopover'),
    handPresetList: container.querySelector('#ceaHandPresetList'),
    closeHandPop: container.querySelector('#ceaCloseHandPop'),
    flip180Btn: container.querySelector('#ceaFlip180Btn'),
    turn90Btn: container.querySelector('#ceaTurn90Btn'),

    exportDrawer: container.querySelector('#ceaExportDrawer'),
    closeExportDrawer: container.querySelector('#ceaCloseExportDrawer'),
    toggleAllClips: container.querySelector('#ceaToggleAllClips'),
    exportClipList: container.querySelector('#ceaExportClipList'),
    verifyReimportBtn: container.querySelector('#ceaVerifyReimportBtn'),
    previewExportedBtn: container.querySelector('#ceaPreviewExportedBtn'),
    verifyBox: container.querySelector('#ceaVerifyBox'),

    attachCard: container.querySelector('#ceaAttachCard'),
    tabAttach: container.querySelector('#ceaTabAttach'),
    tabPhysics: container.querySelector('#ceaTabPhysics'),
    physTabDot: container.querySelector('#ceaPhysTabDot'),
    panelAttachment: container.querySelector('#ceaPanelAttachment'),
    panelPhysics: container.querySelector('#ceaPanelPhysics'),
    jumpPhysicsBtn: container.querySelector('#ceaJumpPhysicsBtn'),

    boneSelect: container.querySelector('#ceaBoneSelect'),
    posX: container.querySelector('#ceaPosX'),
    posY: container.querySelector('#ceaPosY'),
    posZ: container.querySelector('#ceaPosZ'),
    rotX: container.querySelector('#ceaRotX'),
    rotY: container.querySelector('#ceaRotY'),
    rotZ: container.querySelector('#ceaRotZ'),
    scaleSlider: container.querySelector('#ceaScaleSlider'),
    scaleVal: container.querySelector('#ceaScaleVal'),
    resetAttachBtn: container.querySelector('#ceaResetAttachBtn'),

    physEnabledChk: container.querySelector('#ceaPhysEnabledChk'),
    physModeRigid: container.querySelector('#ceaPhysModeRigid'),
    physModeFlex: container.querySelector('#ceaPhysModeFlex'),
    equipPresetSelect: container.querySelector('#ceaEquipPresetSelect'),
    savePresetBtn: container.querySelector('#ceaSavePresetBtn'),

    strengthSlider: container.querySelector('#ceaStrengthSlider'),
    strengthVal: container.querySelector('#ceaStrengthVal'),
    bounceSlider: container.querySelector('#ceaBounceSlider'),
    bounceVal: container.querySelector('#ceaBounceVal'),
    swaySlider: container.querySelector('#ceaSwaySlider'),
    swayVal: container.querySelector('#ceaSwayVal'),
    gravitySlider: container.querySelector('#ceaGravitySlider'),
    gravityVal: container.querySelector('#ceaGravityVal'),
    maxDispSlider: container.querySelector('#ceaMaxDispSlider'),
    maxDispVal: container.querySelector('#ceaMaxDispVal'),

    colMasterChk: container.querySelector('#ceaColMasterChk'),
    bodyColChk: container.querySelector('#ceaBodyColChk'),
    floorColChk: container.querySelector('#ceaFloorColChk'),
    equipColChk: container.querySelector('#ceaEquipColChk'),
    showHullsBtn: container.querySelector('#ceaShowHullsBtn'),
    contactBadge: container.querySelector('#ceaContactBadge'),
    padSlider: container.querySelector('#ceaPadSlider'),
    padVal: container.querySelector('#ceaPadVal'),

    pauseSimBtn: container.querySelector('#ceaPauseSimBtn'),
    comparePhysBtn: container.querySelector('#ceaComparePhysBtn'),
    resetSimBtn: container.querySelector('#ceaResetSimBtn'),
    resetPhysBtn: container.querySelector('#ceaResetPhysBtn'),

    bakeStatus: container.querySelector('#ceaBakeStatus'),
    bakeBtn: container.querySelector('#ceaBakeBtn'),
    previewBakedBtn: container.querySelector('#ceaPreviewBakedBtn'),
    clearBakeBtn: container.querySelector('#ceaClearBakeBtn'),

    chainList: container.querySelector('#ceaChainList'),
    boneConstraintSelect: container.querySelector('#ceaBoneConstraintSelect'),
    boneEnabledChk: container.querySelector('#ceaBoneEnabledChk'),
    boneMaxAngSlider: container.querySelector('#ceaBoneMaxAngSlider'),
    boneMaxAngVal: container.querySelector('#ceaBoneMaxAngVal'),
    boneStiffSlider: container.querySelector('#ceaBoneStiffSlider'),
    boneStiffVal: container.querySelector('#ceaBoneStiffVal'),
    boneFlexSlider: container.querySelector('#ceaBoneFlexSlider'),
    boneFlexVal: container.querySelector('#ceaBoneFlexVal'),

    windSlider: container.querySelector('#ceaWindSlider'),
    windVal: container.querySelector('#ceaWindVal'),
    windDirSlider: container.querySelector('#ceaWindDirSlider'),
    windDirVal: container.querySelector('#ceaWindDirVal'),
    qualitySelect: container.querySelector('#ceaQualitySelect'),
    substepsSlider: container.querySelector('#ceaSubstepsSlider'),
    substepsVal: container.querySelector('#ceaSubstepsVal'),

    advToggle: container.querySelector('#ceaAdvToggle'),
    advArrow: container.querySelector('#ceaAdvArrow'),
    advBody: container.querySelector('#ceaAdvBody'),
    studioFrame: container.querySelector('.cea-studio'),
    overdriveBtn: container.querySelector('#ceaOverdriveBtn'),
    chaosBtn: container.querySelector('#ceaChaosBtn'),
    overdriveBanner: container.querySelector('#ceaOverdriveBanner'),
    unclampedChk: container.querySelector('#ceaUnclampedChk'),
    stiffSlider: container.querySelector('#ceaStiffSlider'),
    stiffVal: container.querySelector('#ceaStiffVal'),
    dampSlider: container.querySelector('#ceaDampSlider'),
    dampVal: container.querySelector('#ceaDampVal'),
    flexSlider: container.querySelector('#ceaFlexSlider'),
    flexVal: container.querySelector('#ceaFlexVal'),
    maxAngSlider: container.querySelector('#ceaMaxAngSlider'),
    maxAngVal: container.querySelector('#ceaMaxAngVal'),
    rigModeSelect: container.querySelector('#ceaRigModeSelect'),
    fpsSelect: container.querySelector('#ceaFpsSelect'),

    playBtn: container.querySelector('#ceaPlayBtn'),
    pauseBtn: container.querySelector('#ceaPauseBtn'),
    restartBtn: container.querySelector('#ceaRestartBtn'),
    loopBtn: container.querySelector('#ceaLoopBtn'),
    speedSelect: container.querySelector('#ceaSpeedSelect'),
    clipsStrip: container.querySelector('#ceaClipsStrip'),

    exportCard: container.querySelector('#ceaExportCard'),
    exportPreview: container.querySelector('#ceaExportPreview'),
    exportBtn: container.querySelector('#ceaExportBtn'),
    exportStatus: container.querySelector('#ceaExportStatus'),

    aboutBtn: container.querySelector('#ceaAboutBtn'),
    aboutModal: container.querySelector('#ceaAboutModal'),
    closeAboutBtn: container.querySelector('#ceaCloseAboutBtn'),
  };

  let toastTimer = 0;
  function showToast(msg, ms = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), ms);
  }

  let pieceIdSeq = 1;

  // Secondary Motion: extra bones for straps, on top of the equipment rig and its own physics
  const straps = new StrapSystem();
  straps.atRest = (fn) => {
    if (!state.characterRoot || !state.characterBindSnapshot) return fn();
    const live = snapshotNodeTransforms(state.characterRoot);
    restoreNodeTransforms(state.characterBindSnapshot);
    for (const rig of new Set([state.equipmentRig, ...state.pieces.map((p) => p.equipmentRig)])) {
      rig?.bones.forEach((b, i) => {
        b.position.copy(rig.restTransforms[i].position);
        b.quaternion.copy(rig.restTransforms[i].quaternion);
      });
    }
    state.characterRoot.updateMatrixWorld(true);
    try {
      return fn();
    } finally {
      restoreNodeTransforms(live);
      state.characterRoot.updateMatrixWorld(true);
    }
  };
  const strapOverlay = new StrapOverlay(straps);
  const strapPicker = new StrapPicker(straps, strapOverlay);
  let strapPanel = null;

  /** Baked clips point at bones that no longer exist once a strap's rig changes. */
  function dropStaleBakes(kind) {
    if (kind === 'straps' && state.bakedClips.size) {
      const baked = [...state.bakedClips.values()];
      state.bakedClips.clear();
      state.bakeDirty = false;
      if (state.previewBaked) setPreviewBaked(false, { silent: true });
      for (const { clip } of baked) state.mixer?.uncacheClip(clip);
    } else markBakeDirty();
    refreshBakeUI();
  }

  function makeEquipmentPieceRecord(partial = {}) {
    const seq = pieceIdSeq++;
    const isPrimary = state.pieces.length === 0;
    return {
      id: `piece_${seq}`,
      seq,
      socketName: isPrimary ? 'AB_Equipment_Socket' : `AB_Equipment_Socket_${seq}`,
      rigName: isPrimary ? 'AB_Equipment_Rig' : `AB_Equipment_Rig_${seq}`,
      bonePrefix: isPrimary ? '' : `P${seq}_`,
      equipmentSource: null,
      equipmentInfo: null,
      equipmentFilename: '',
      equipmentThumb: '',
      rigPoints: [],
      selectedPointId: null,
      rigDirty: false,
      rigMode: 'auto',
      equipmentRig: null,
      rigPreviewThumb: '',
      boneChains: null,
      socketGroup: null,
      selectedSlot: 'spine',
      selectedBoneValue: 'slot:spine',
      attachmentTransform: { posX: 0, posY: 0.05, posZ: -0.14, rotX: 0, rotY: 0, rotZ: 0, scale: 1.0 },
      motion: { ...DEFAULT_MOTION_PARAMS },
      simulator: new SecondaryMotionSimulator(),
      equipProbes: [],
      ...partial,
    };
  }

  function commitActivePiece() {
    const p = state.pieces[state.activePieceIndex];
    if (!p) return;
    p.equipmentSource = state.equipmentSource;
    p.equipmentInfo = state.equipmentInfo;
    p.equipmentFilename = state.equipmentFilename;
    p.equipmentThumb = state.equipmentThumb;
    p.rigPoints = state.rigPoints;
    p.selectedPointId = state.selectedPointId;
    p.rigDirty = state.rigDirty;
    p.rigMode = state.rigMode;
    p.equipmentRig = state.equipmentRig;
    p.rigPreviewThumb = state.rigPreviewThumb;
    p.boneChains = state.boneChains;
    p.socketGroup = state.socketGroup;
    p.selectedSlot = state.selectedSlot;
    p.selectedBoneValue = el.boneSelect?.value || `slot:${state.selectedSlot}`;
    p.attachmentTransform = state.attachmentTransform;
    p.motion = state.motion;
    p.simulator = state.simulator;
    p.equipProbes = state.equipProbes;
  }

  function loadPieceIntoState(index) {
    commitActivePiece();
    if (index < 0 || index >= state.pieces.length) {
      state.activePieceIndex = -1;
      state.equipmentSource = null;
      state.equipmentInfo = null;
      state.equipmentFilename = '';
      state.equipmentThumb = '';
      state.rigPoints = [];
      state.selectedPointId = null;
      state.rigDirty = false;
      state.rigMode = 'auto';
      state.equipmentRig = null;
      state.rigPreviewThumb = '';
      state.boneChains = null;
      state.socketGroup = null;
      state.selectedSlot = 'spine';
      state.attachmentTransform = { posX: 0, posY: 0.05, posZ: -0.14, rotX: 0, rotY: 0, rotZ: 0, scale: 1.0 };
      state.motion = { ...DEFAULT_MOTION_PARAMS };
      state.simulator = new SecondaryMotionSimulator();
      state.equipProbes = [];
      viewport.setEquipmentAttachment(null, null, false);
      renderEquipmentCard();
      refreshRigUI();
      syncPhysicsUI();
      return;
    }

    state.activePieceIndex = index;
    const p = state.pieces[index];
    state.equipmentSource = p.equipmentSource;
    state.equipmentInfo = p.equipmentInfo;
    state.equipmentFilename = p.equipmentFilename;
    state.equipmentThumb = p.equipmentThumb;
    state.rigPoints = p.rigPoints;
    state.selectedPointId = p.selectedPointId;
    state.rigDirty = p.rigDirty;
    state.rigMode = p.rigMode;
    state.equipmentRig = p.equipmentRig;
    state.rigPreviewThumb = p.rigPreviewThumb;
    state.boneChains = p.boneChains;
    state.socketGroup = p.socketGroup;
    state.selectedSlot = p.selectedSlot;
    state.attachmentTransform = p.attachmentTransform;
    state.motion = p.motion;
    state.simulator = p.simulator;
    state.equipProbes = p.equipProbes;

    if (el.boneSelect && p.selectedBoneValue && el.boneSelect.querySelector(`option[value="${CSS.escape(p.selectedBoneValue)}"]`)) {
      el.boneSelect.value = p.selectedBoneValue;
    } else if (el.boneSelect && el.boneSelect.querySelector(`option[value="slot:${p.selectedSlot}"]`)) {
      el.boneSelect.value = `slot:${p.selectedSlot}`;
    }

    if (p.socketGroup && p.equipmentRig) {
      viewport.setEquipmentAttachment(
        state.characterRoot ? p.socketGroup : null,
        state.characterRoot ? p.equipmentRig.container : p.socketGroup,
        !state.characterRoot,
      );
      viewport.syncRigPoints(p.rigPoints, p.selectedPointId);
      viewport.rebuildCollisionOverlay(state.bodyColliders, p.equipProbes);
    }

    syncTransformInputsFromState();
    applyOverdriveRanges();
    renderEquipmentCard();
    refreshRigUI();
    syncPhysicsUI();
  }

  function applyUniqueRigNames(rig, piece) {
    if (!rig || !piece) return;
    if (rig.container) rig.container.name = piece.rigName;
    if (piece.bonePrefix && rig.bones?.length) {
      for (const bone of rig.bones) {
        if (bone.name && !bone.name.startsWith(`AB_Equip_${piece.bonePrefix}`)) {
          if (/^AB_Equip_/i.test(bone.name)) {
            bone.name = bone.name.replace(/^AB_Equip_/i, `AB_Equip_${piece.bonePrefix}`);
          } else {
            bone.name = `AB_Equip_${piece.bonePrefix}${bone.name}`;
          }
        }
      }
    }
  }

  function getCollisionContext(pieceOverride = null) {
    const activePiece = pieceOverride || state.pieces[state.activePieceIndex] || null;
    const peerEquipProbes = [];
    for (const other of state.pieces) {
      if (!other || other === activePiece || !other.equipmentRig?.bones?.length || !other.equipProbes?.length) continue;
      peerEquipProbes.push({
        rig: other.equipmentRig,
        probes: other.equipProbes,
        label: other.equipmentFilename.replace(/\.[^.]+$/, '') || 'Equipment',
      });
    }
    return {
      bodyColliders: state.bodyColliders,
      equipProbes: activePiece ? activePiece.equipProbes : state.equipProbes,
      activeSlot: activePiece ? activePiece.selectedSlot : state.selectedSlot,
      peerEquipProbes,
    };
  }

  function rebuildCollisions() {
    state.bodyColliders = state.characterRoot ? buildCharacterBodyColliders(state.characterRoot) : null;
    for (const p of state.pieces) {
      if (p.equipmentRig) {
        p.boneChains = detectBoneChains(p.equipmentRig);
        p.equipProbes = buildEquipmentProbes(p.equipmentRig, {
          boneToChainId: p.boneChains.boneToChainId,
          pieceId: p.id,
        });
      } else {
        p.equipProbes = [];
      }
    }
    const cur = state.pieces[state.activePieceIndex];
    state.equipProbes = cur ? cur.equipProbes : (state.equipmentRig ? buildEquipmentProbes(state.equipmentRig) : []);
    viewport.rebuildCollisionOverlay(state.bodyColliders, state.equipProbes);
    straps.setBody(state.bodyColliders ?? {}, state.characterRoot, state.characterInfo?.slotBones);
  }

  function setShowCollisions(show) {
    state.showCollisions = Boolean(show);
    el.showHullsBtn.classList.toggle('is-active', state.showCollisions);
    el.showHullsBtn.textContent = state.showCollisions ? 'Hulls: ON' : 'Show Hulls';
    el.optCollisions.checked = state.showCollisions;
    viewport.setVisibilityOptions({ showCollisions: state.showCollisions });
  }

  function clearPreviewDriver() {
    if (state.characterRoot) {
      state.previewDriver.clear(state.characterRoot);
    }
    state.activePreviewAction = null;
    container.querySelectorAll('[data-preview-action]').forEach((b) => b.classList.remove('is-active'));
  }

  function markBakeDirty() {
    if (state.bakedClips.size > 0) {
      state.bakeDirty = true;
      if (state.previewBaked) {
        setPreviewBaked(false, { silent: true });
      }
      refreshBakeUI();
    }
  }

  // Initialize 3D Viewport
  const viewport = new EquipmentViewport(el.viewportHost, el.axisCanvas, {
    onFrame(dt, vp) {
      const draggingObj = vp ? vp.isDraggingEquipment() : false;
      const effDt = dt * state.playbackSpeed;
      // Hold character pose steady while user is actively dragging/repositioning the object
      if (state.mixer && state.playing && state.activeAction && !draggingObj) {
        state.mixer.update(effDt);
      }
      if (state.characterRoot && state.playing && state.previewDriver.activeAction && !draggingObj && !state.previewBaked) {
        state.previewDriver.step(effDt, state.characterRoot);
      }

      // Live physics simulation (bypassed when Preview Baked is active so exact baked keyframes play)
      if (state.characterRoot && !draggingObj && !state.previewBaked) {
        commitActivePiece();
        if (state.pieces.length > 0) {
          for (const piece of state.pieces) {
            if (!piece.socketGroup || !piece.equipmentRig) continue;
            piece.simulator.step(effDt, piece.socketGroup, piece.equipmentRig, piece.motion, getCollisionContext(piece));
          }
        } else if (state.socketGroup && state.equipmentRig) {
          state.simulator.step(effDt, state.socketGroup, state.equipmentRig, state.motion, getCollisionContext());
        }
      }

      if (!draggingObj && !state.previewBaked && !state.motion.paused) straps.step(effDt);

      const contacts = state.simulator.lastContacts || [];
      if (state.showCollisions) {
        vp?.updateCollisionOverlay(state.bodyColliders, state.equipmentRig, state.equipProbes, contacts, state.selectedSlot);
      }
      // Update live contact badge only when text changes (0 DOM churn)
      const colAny = state.motion.bodyCollision || state.motion.floorCollision || state.motion.equipCollision;
      const nextText = state.previewBaked
        ? 'Baked'
        : contacts.length
          ? `Hit: ${contacts[0].partName}`
          : (colAny ? 'Clear' : 'Off');
      if (nextText !== state.lastContactText && el.contactBadge) {
        state.lastContactText = nextText;
        el.contactBadge.textContent = nextText;
        el.contactBadge.classList.toggle('is-hit', contacts.length > 0 && !state.previewBaked);
      }
    },
    onAfterFrame: (camera) => strapOverlay.update(camera),
    onStrapClick: (raycaster) => strapPicker.click(raycaster),
    onObjectSelectionChanged(selected) {
      setObjectSelected(selected, 'move');
    },
    onEquipmentGizmoChange(socketGroup) {
      if (!socketGroup) return;
      const targetBone = getSelectedTargetBone();
      const boneScale = getBoneWorldScale(targetBone);
      const maxScale = state.motion.overdrive ? 8.0 : 3.0;
      const minScale = state.motion.overdrive ? 0.05 : 0.1;

      const avgScale = (Math.abs(socketGroup.scale.x) + Math.abs(socketGroup.scale.y) + Math.abs(socketGroup.scale.z)) / 3;
      const clampedScale = THREE.MathUtils.clamp(avgScale * boneScale, minScale, maxScale);

      state.attachmentTransform = {
        posX: Number((socketGroup.position.x * boneScale).toFixed(3)),
        posY: Number((socketGroup.position.y * boneScale).toFixed(3)),
        posZ: Number((socketGroup.position.z * boneScale).toFixed(3)),
        rotX: Number(THREE.MathUtils.radToDeg(socketGroup.rotation.x).toFixed(1)),
        rotY: Number(THREE.MathUtils.radToDeg(socketGroup.rotation.y).toFixed(1)),
        rotZ: Number(THREE.MathUtils.radToDeg(socketGroup.rotation.z).toFixed(1)),
        scale: Number(clampedScale.toFixed(2)),
      };
      syncTransformInputsFromState();
    },
    onEquipmentGizmoEnd() {
      state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
      straps.moved(state.pieces[state.activePieceIndex]?.id);
      scheduleCombinedThumbRefresh();
    },
    onRigPointAdded(localPos) {
      if (state.equipmentInfo?.hasExistingSkeleton) {
        showToast('Existing equipment skeleton is preserved.');
        return;
      }
      // Parent to selected point or nearest existing point (or root if first)
      let parentId = null;
      if (state.rigPoints.length > 0) {
        if (state.selectedPointId && state.rigPoints.some((p) => p.id === state.selectedPointId)) {
          parentId = state.selectedPointId;
        } else {
          let bestDist = Infinity;
          for (const p of state.rigPoints) {
            const d = p.position.distanceTo(localPos);
            if (d < bestDist) {
              bestDist = d;
              parentId = p.id;
            }
          }
        }
      }
      const idx = state.rigPoints.length;
      const newPt = {
        id: makeRigPointId(),
        name: idx === 0 ? 'AB_Equip_Root' : `AB_Equip_Bone_${idx}`,
        position: localPos,
        parentId,
      };
      state.rigPoints.push(newPt);
      state.selectedPointId = newPt.id;
      state.rigDirty = true;
      viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
      refreshRigUI();
      refreshPipelineAndSteps();
      showToast(`Added rig point #${state.rigPoints.length} — click Generate Rig to apply`);
    },
    onRigPointSelected(id) {
      state.selectedPointId = id;
      viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
      refreshRigUI();
    },
    onRigPointMoved() {
      state.rigDirty = true;
      el.genRigBtn.classList.add('is-dirty');
    },
    onRigPointDragEnd() {
      refreshRigPreviewThumb();
      // Auto-rebuild rig smoothly if a rig was already generated so movement reflects immediately
      if (state.equipmentRig && !state.equipmentInfo?.hasExistingSkeleton) {
        generateRig(false);
      }
    },
  });

  // ------------------------------------------------------------------ UI SYNC

  function setInspectorTab(tab) {
    const next = tab === 'physics' ? 'physics' : 'attachment';
    state.inspectorTab = next;
    el.tabAttach.classList.toggle('is-active', next === 'attachment');
    el.tabAttach.setAttribute('aria-selected', String(next === 'attachment'));
    el.tabPhysics.classList.toggle('is-active', next === 'physics');
    el.tabPhysics.setAttribute('aria-selected', String(next === 'physics'));
    el.panelAttachment.hidden = next !== 'attachment';
    el.panelPhysics.hidden = next !== 'physics';
    if (next === 'physics') {
      syncPhysicsUI();
    }
  }

  function setStep(stepNum) {
    state.activeStep = stepNum;
    container.querySelectorAll('.cea-step').forEach((btn) => {
      const s = Number(btn.dataset.step);
      btn.classList.toggle('is-active', s === stepNum);
    });

    el.charCard.classList.toggle('is-step-focus', stepNum === 1);
    el.equipCard.classList.toggle('is-step-focus', stepNum === 1);
    el.rigCard.classList.toggle('is-step-focus', stepNum === 2);
    el.attachCard.classList.toggle('is-step-focus', stepNum === 2 || stepNum === 3);
    el.exportCard.classList.toggle('is-step-focus', stepNum === 4);
    el.exportDrawer.hidden = stepNum !== 4;

    if (stepNum === 3) {
      setInspectorTab('physics');
    } else if (stepNum === 2) {
      setInspectorTab('attachment');
    }

    if (stepNum !== 2 && state.addPointMode) {
      setAddPointMode(false);
    }
    refreshPipelineAndSteps();
  }

  function refreshPipelineAndSteps() {
    const hasChar = !!state.characterRoot;
    const hasEquip = !!state.equipmentSource;
    const hasRig = !!state.equipmentRig;
    const hasSocket = !!state.socketGroup && !!state.characterRoot;
    const hasAnim = (state.characterInfo?.clipEntries?.length || 0) > 0;
    const isCombined = hasChar && hasEquip && hasRig && hasSocket;
    const hasExported = !!state.lastExportedBuffer;

    const pipeFlags = {
      char: hasChar,
      equip: hasEquip,
      rig: hasRig && !state.rigDirty,
      socket: hasSocket,
      anim: hasAnim && state.activeClipIndex >= 0,
      combined: isCombined,
      export: hasExported,
    };

    container.querySelectorAll('.cea-pipe-node').forEach((node) => {
      const k = node.dataset.pipe;
      const done = !!pipeFlags[k];
      node.classList.toggle('is-complete', done);
      node.classList.toggle('is-active', !done && ((k === 'rig' && state.rigDirty) || (k === 'export' && isCombined)));
    });

    // Step completion checkmarks
    const stepDone = {
      1: hasChar && hasEquip,
      2: hasRig && !state.rigDirty && hasSocket,
      3: isCombined && (state.motion.preset !== 'static' || state.activeStep > 3),
      4: hasExported,
    };

    container.querySelectorAll('.cea-step').forEach((btn) => {
      const s = Number(btn.dataset.step);
      const isDone = !!stepDone[s] && s < state.activeStep;
      btn.classList.toggle('is-done', isDone || (s === 1 && stepDone[1] && state.activeStep !== 1));
      const checkEl = btn.querySelector(`[data-check="${s}"]`);
      if (checkEl) checkEl.hidden = !(stepDone[s] && s !== state.activeStep);
    });

    // Export readiness status
    el.exportBtn.disabled = state.exporting || !hasChar;
    if (state.exporting) {
      el.exportStatus.innerHTML = `<span class="cea-export-status__icon is-busy">…</span><span>Baking &amp; exporting…</span>`;
    } else if (hasChar && hasEquip && hasRig) {
      el.exportStatus.innerHTML = `<span class="cea-export-status__icon">✓</span><span>Ready to export!</span>`;
    } else if (hasChar && !hasEquip) {
      el.exportStatus.innerHTML = `<span class="cea-export-status__icon is-warn">!</span><span>Add equipment GLB</span>`;
    } else if (!hasChar) {
      el.exportStatus.innerHTML = `<span class="cea-export-status__icon is-warn">!</span><span>Upload character GLB</span>`;
    } else {
      el.exportStatus.innerHTML = `<span class="cea-export-status__icon is-busy">•</span><span>Click Generate Rig</span>`;
    }
  }

  function renderCharacterCard() {
    if (!state.characterRoot || !state.characterInfo) {
      el.charBody.innerHTML = `
        <div class="cea-drop-empty" id="ceaCharEmptyDrop">
          <strong>Drop Character GLB</strong>
          <span>or click to browse (.glb, .gltf, .fbx)</span>
        </div>`;
      el.charBody.querySelector('#ceaCharEmptyDrop')?.addEventListener('click', () => el.charInput.click());
      return;
    }

    const info = state.characterInfo;
    el.charBody.innerHTML = `
      <div class="cea-asset-row">
        <div class="cea-asset-thumb">
          ${state.characterThumb ? `<img src="${state.characterThumb}" alt="${escapeHtml(state.characterFilename)}" />` : `<span class="cea-asset-thumb__empty">3D</span>`}
        </div>
        <div class="cea-asset-meta">
          <div class="cea-asset-name-row">
            <span class="cea-asset-filename" title="${escapeHtml(state.characterFilename)}">${escapeHtml(state.characterFilename)}</span>
            <span class="cea-status-dot" title="Loaded">✓</span>
          </div>
          <div class="cea-asset-specs">
            <span>Skeleton: ${info.hasSkeleton ? `<span class="cea-spec-ok">✓</span> (${info.boneCount})` : `<span class="cea-spec-amber">No</span>`}</span>
            <span>Animations: <strong>${info.clipEntries.length}</strong></span>
          </div>
          <div class="cea-asset-actions">
            <button type="button" class="cea-btn-mini" id="ceaCharChangeBtn">${ICONS.folder} Change</button>
            <button type="button" class="cea-btn-mini" id="ceaCharRemoveBtn">${ICONS.trash} Remove</button>
          </div>
        </div>
      </div>`;

    el.charBody.querySelector('#ceaCharChangeBtn').addEventListener('click', () => el.charInput.click());
    el.charBody.querySelector('#ceaCharRemoveBtn').addEventListener('click', removeCharacter);
  }

  function renderEquipmentCard() {
    if (!state.equipmentSource || !state.equipmentInfo) {
      el.equipBody.innerHTML = `
        <div class="cea-drop-empty" id="ceaEquipEmptyDrop">
          <strong>Drop Equipment GLB</strong>
          <span>Backpack, sword, shield, helmet, cape…</span>
        </div>`;
      el.equipBody.querySelector('#ceaEquipEmptyDrop')?.addEventListener('click', () => {
        state.addingExtraPiece = false;
        el.equipInput.click();
      });
      return;
    }

    const info = state.equipmentInfo;
    const rigLabel = state.equipmentRig
      ? (state.equipmentRig.mode === 'preserved' ? 'Preserved' : state.equipmentRig.mode === 'rigid' ? 'Rigid' : 'Auto')
      : 'Pending';

    const piecePillsHtml = state.pieces.length > 1
      ? `<div class="cea-piece-strip" role="tablist" aria-label="Attached equipment pieces">
          ${state.pieces.map((p, idx) => `
            <button type="button" class="cea-piece-pill ${idx === state.activePieceIndex ? 'is-active' : ''}" data-piece-idx="${idx}" title="${escapeHtml(p.equipmentFilename)}">${escapeHtml(p.equipmentFilename.replace(/\.[^.]+$/, ''))}</button>
          `).join('')}
        </div>`
      : '';

    el.equipBody.innerHTML = `
      <div class="cea-asset-row">
        <div class="cea-asset-thumb">
          ${state.equipmentThumb ? `<img src="${state.equipmentThumb}" alt="${escapeHtml(state.equipmentFilename)}" />` : `<span class="cea-asset-thumb__empty">3D</span>`}
        </div>
        <div class="cea-asset-meta">
          <div class="cea-asset-name-row">
            <span class="cea-asset-filename" title="${escapeHtml(state.equipmentFilename)}">${escapeHtml(state.equipmentFilename)}</span>
            <span class="cea-status-dot" title="Loaded">✓</span>
          </div>
          <div class="cea-asset-specs">
            <span>Skeleton: ${info.hasExistingSkeleton ? `<span class="cea-spec-ok">Yes (${info.boneCount})</span>` : 'No'}</span>
            <span>Rig: <span class="cea-spec-amber">${rigLabel}</span>${state.pieces.length > 1 ? ` · #${state.activePieceIndex + 1}/${state.pieces.length}` : ''}</span>
          </div>
          <div class="cea-asset-actions cea-asset-actions--3">
            <button type="button" class="cea-btn-mini" id="ceaEquipChangeBtn" title="Replace this equipment piece">${ICONS.folder} Swap</button>
            <button type="button" class="cea-btn-mini" id="ceaEquipAddBtn" title="Attach an additional equipment piece with independent physics">+ Add</button>
            <button type="button" class="cea-btn-mini" id="ceaEquipRemoveBtn" title="Remove this equipment piece">${ICONS.trash} Del</button>
          </div>
        </div>
      </div>${piecePillsHtml}`;

    el.equipBody.querySelector('#ceaEquipChangeBtn').addEventListener('click', () => {
      state.addingExtraPiece = false;
      el.equipInput.click();
    });
    el.equipBody.querySelector('#ceaEquipAddBtn').addEventListener('click', () => {
      state.addingExtraPiece = true;
      el.equipInput.click();
    });
    el.equipBody.querySelector('#ceaEquipRemoveBtn').addEventListener('click', removeEquipment);
    el.equipBody.querySelectorAll('[data-piece-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        loadPieceIntoState(Number(btn.dataset.pieceIdx));
        showToast(`Editing ${state.equipmentFilename} (independent physics & socket)`);
      });
    });
  }

  function refreshRigUI() {
    const hasEquip = !!state.equipmentSource;
    const existingSkel = !!state.equipmentInfo?.hasExistingSkeleton;
    const ptCount = state.rigPoints.length;
    const boneCount = state.equipmentRig ? state.equipmentRig.bones.length : ptCount;
    const weightText = !hasEquip
      ? '—'
      : state.rigDirty
        ? 'Pending'
        : (state.equipmentRig?.weightStatus || 'Pending');
    const weightsOk = !!state.equipmentRig && !state.rigDirty;

    el.addPointBtn.disabled = !hasEquip || existingSkel;
    el.autoPtsBtn.disabled = !hasEquip || existingSkel;
    el.delPtBtn.disabled = !hasEquip || existingSkel || !state.selectedPointId || ptCount <= 1;
    el.clearPtsBtn.disabled = !hasEquip || existingSkel || ptCount === 0;
    el.genRigBtn.disabled = !hasEquip;
    el.genRigBtn.classList.toggle('is-dirty', hasEquip && (state.rigDirty || !state.equipmentRig));

    el.rigHint.textContent = existingSkel
      ? 'Existing equipment skeleton detected & preserved'
      : state.addPointMode
        ? 'Click directly on the equipment mesh to place a point'
        : 'Drag points on the mesh to build the rig';

    el.rigStats.innerHTML = `
      <div class="cea-rig-stat"><span class="cea-rig-stat-badge ${ptCount ? '' : 'is-pending'}">✓</span><span>${ptCount} ${ptCount === 1 ? 'Point' : 'Points'}</span></div>
      <div class="cea-rig-stat"><span class="cea-rig-stat-badge ${boneCount ? '' : 'is-pending'}">✓</span><span>Bones: ${boneCount}</span></div>
      <div class="cea-rig-stat"><span class="cea-rig-stat-badge ${weightsOk ? '' : 'is-pending'}">✓</span><span>Weights: ${escapeHtml(weightText)}</span></div>
    `;

    if (state.rigPreviewThumb) {
      el.rigThumb.innerHTML = `<img src="${state.rigPreviewThumb}" alt="Equipment rig preview" />`;
    } else {
      el.rigThumb.innerHTML = `<span class="cea-asset-thumb__empty">No gear</span>`;
    }
  }

  function refreshRigPreviewThumb() {
    if (!state.equipmentSource) {
      state.rigPreviewThumb = '';
      refreshRigUI();
      return;
    }
    state.rigPreviewThumb = thumbRenderer.renderObject(state.equipmentSource, {
      width: 140,
      height: 132,
      cameraYaw: -2.45,
      cameraPitch: 0.22,
      zoom: 1.35,
      rigPoints: state.rigPoints,
    });
    refreshRigUI();
  }

  function refreshCombinedPreviewThumb() {
    if (!state.characterRoot) {
      el.exportPreview.innerHTML = `<span class="cea-asset-thumb__empty">Preview</span>`;
      return;
    }
    const activeEntry = state.characterInfo?.clipEntries?.[state.activeClipIndex] || null;
    state.combinedThumb = thumbRenderer.renderObject(state.characterRoot, {
      width: 180,
      height: 124,
      clip: activeEntry?.clip || null,
      clipTimeRatio: 0.35,
      cameraYaw: -1.16,
      cameraPitch: 0.13,
      zoom: 1.26,
    });
    if (state.combinedThumb) {
      el.exportPreview.innerHTML = `<img src="${state.combinedThumb}" alt="Combined character preview" />`;
    }
  }

  function syncObjectSelectionUI() {
    el.selectObjBtn.classList.toggle('is-active', state.objectSelected);
    el.selectObjBtn.innerHTML = state.objectSelected
      ? `${ICONS.selectObj} Object Selected`
      : `${ICONS.selectObj} Select Object`;
    container.querySelectorAll('[data-gizmo]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gizmo === state.gizmoMode);
    });
    const hints = {
      rig: 'Click object to select it, or drag amber rig points',
      move: 'Object selected — drag mesh directly or RGB arrows (W) · Esc to deselect',
      rotate: 'Object selected — drag RGB rings to rotate (E) · Esc to deselect',
      scale: 'Object selected — drag handles to scale (R) · Esc to deselect',
    };
    if (!state.addPointMode) {
      el.vpHint.innerHTML = `${ICONS.mouse} <span>${hints[state.gizmoMode]}</span>`;
    }
  }

  function setObjectSelected(selected, preferredMode = 'move') {
    if (selected && !state.socketGroup) {
      showToast('Load equipment first to select & move it');
      return;
    }
    const next = !!selected;
    if (next) setCleanView(false);
    state.objectSelected = next;
    if (next) {
      if (state.addPointMode) setAddPointMode(false);
      state.gizmoMode = ['move', 'rotate', 'scale'].includes(preferredMode) ? preferredMode : 'move';
    } else {
      state.gizmoMode = 'rig';
    }
    viewport.setObjectSelected(next, state.gizmoMode);
    syncObjectSelectionUI();
    if (next) {
      showToast('Object selected — drag directly on the object or use Move / Rotate / Scale');
    }
  }

  /** Hides every overlay to watch the result. Starting to edit anything brings them back. */
  function setCleanView(on) {
    if (viewport.cleanView === on) return;
    if (on) {
      strapPicker.cancel();
      if (state.addPointMode) setAddPointMode(false);
      if (state.objectSelected) setObjectSelected(false);
    }
    viewport.setCleanView(on);
    const btn = container.querySelector('#ceaCleanBtn');
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.parentElement.classList.toggle('is-clean', on);
    if (on) el.vpHint.innerHTML = `${ICONS.mouse} <span>Clean view: drag to look around</span>`;
    else syncObjectSelectionUI();
  }

  function showRigMarkers(on) {
    el.optRig.checked = on;
    el.optMarker.checked = on;
    viewport.setVisibilityOptions({ showRigOverlay: on, showAttachmentMarker: on });
  }

  function setGizmoMode(mode) {
    setCleanView(false);
    const valid = ['rig', 'move', 'rotate', 'scale'].includes(mode) ? mode : 'rig';
    state.gizmoMode = valid;
    state.objectSelected = valid !== 'rig' && !!state.socketGroup;
    if (valid !== 'rig' && state.addPointMode) {
      setAddPointMode(false);
    }
    viewport.setGizmoMode(valid);
    syncObjectSelectionUI();
  }

  function setAddPointMode(enabled) {
    if (enabled) setCleanView(false);
    state.addPointMode = !!enabled;
    el.addPointBtn.classList.toggle('is-active', state.addPointMode);
    el.addPointBtn.textContent = state.addPointMode ? '✓ Placing Rig Points (Done)' : '+ Add Rig Point';
    el.vpHint.classList.toggle('is-adding', state.addPointMode);
    if (state.addPointMode && (state.gizmoMode !== 'rig' || state.objectSelected)) {
      state.objectSelected = false;
      state.gizmoMode = 'rig';
      container.querySelectorAll('[data-gizmo]').forEach((b) => b.classList.toggle('is-active', b.dataset.gizmo === 'rig'));
      el.selectObjBtn.classList.remove('is-active');
      el.selectObjBtn.innerHTML = `${ICONS.selectObj} Select Object`;
    }
    el.vpHint.innerHTML = state.addPointMode
      ? `${ICONS.mouse} <span>Click on the equipment mesh to add a rig point (Esc to finish)</span>`
      : `${ICONS.mouse} <span>Click object to select it, or drag amber rig points</span>`;
    viewport.setAddPointMode(state.addPointMode);
    refreshRigUI();
  }

  function populateBoneDropdown() {
    const info = state.characterInfo;
    el.boneSelect.innerHTML = '';

    if (!info || !info.hasSkeleton) {
      const opt = document.createElement('option');
      opt.value = '__root__';
      opt.textContent = 'Character Root (No Skeleton)';
      el.boneSelect.appendChild(opt);
      state.selectedBoneName = '__root__';
      return;
    }

    const presetGroup = document.createElement('optgroup');
    presetGroup.label = 'Standard Attachment Slots';
    for (const slot of ATTACHMENT_SLOTS) {
      const mapped = info.slotBones[slot.id];
      const opt = document.createElement('option');
      opt.value = `slot:${slot.id}`;
      opt.textContent = mapped ? `${slot.label}` : `${slot.label} (Fallback)`;
      presetGroup.appendChild(opt);
    }
    el.boneSelect.appendChild(presetGroup);

    const allGroup = document.createElement('optgroup');
    allGroup.label = `All Skeleton Bones (${info.bones.length})`;
    for (const b of info.bones) {
      const opt = document.createElement('option');
      opt.value = `bone:${b.name}`;
      opt.textContent = b.name;
      allGroup.appendChild(opt);
    }
    el.boneSelect.appendChild(allGroup);

    el.boneSelect.value = `slot:${state.selectedSlot}`;
  }

  function getSelectedTargetBone() {
    if (!state.characterInfo || !state.characterInfo.hasSkeleton) return null;
    const val = el.boneSelect.value || `slot:${state.selectedSlot}`;
    if (val.startsWith('slot:')) {
      const slotId = val.slice(5);
      return state.characterInfo.slotBones[slotId] || state.characterInfo.bones[0] || null;
    }
    if (val.startsWith('bone:')) {
      const name = val.slice(5);
      return state.characterInfo.bones.find((b) => b.name === name) || state.characterInfo.bones[0] || null;
    }
    return state.characterInfo.slotBones.spine || state.characterInfo.bones[0] || null;
  }

  function syncTransformInputsFromState() {
    const t = state.attachmentTransform;
    el.posX.value = Number(t.posX).toFixed(3);
    el.posY.value = Number(t.posY).toFixed(3);
    el.posZ.value = Number(t.posZ).toFixed(3);
    el.rotX.value = Number(t.rotX).toFixed(1);
    el.rotY.value = Number(t.rotY).toFixed(1);
    el.rotZ.value = Number(t.rotZ).toFixed(1);
    el.scaleSlider.value = Number(t.scale).toFixed(2);
    el.scaleVal.textContent = Number(t.scale).toFixed(2);
    setSliderFill(el.scaleSlider);
  }

  let combinedThumbTimer = 0;
  function scheduleCombinedThumbRefresh() {
    clearTimeout(combinedThumbTimer);
    combinedThumbTimer = setTimeout(() => {
      if (!state.disposed) refreshCombinedPreviewThumb();
    }, 180);
  }

  function applyOverdriveRanges() {
    const od = !!state.motion.overdrive;
    el.studioFrame.classList.toggle('is-overdrive', od);
    el.overdriveBtn.classList.toggle('is-active', od);
    el.overdriveBtn.textContent = od ? '🔥 Overdrive ON' : '🔥 Go Too Far';
    el.chaosBtn.hidden = !od;
    el.overdriveBanner.hidden = !od;

    // Unlock / restore slider ranges
    el.scaleSlider.min = od ? '0.05' : '0.1';
    el.scaleSlider.max = od ? '8.0' : '3.0';
    el.strengthSlider.max = od ? '400' : '100';
    el.bounceSlider.max = od ? '400' : '100';
    el.swaySlider.max = od ? '400' : '100';
    el.gravitySlider.max = od ? '300' : '100';
    el.stiffSlider.min = od ? '1' : '4';
    el.stiffSlider.max = od ? '60' : '32';
    el.dampSlider.min = od ? '0.02' : '0.12';
    el.dampSlider.max = od ? '1.2' : '0.95';
    el.flexSlider.max = od ? '6.0' : '2.0';
    el.maxAngSlider.max = od ? '160' : '45';

    // When returning to normal mode, gently clamp values back into safe bounds
    if (!od) {
      state.motion.unclamped = false;
      el.unclampedChk.checked = false;
      state.motion.strength = Math.min(100, state.motion.strength);
      state.motion.bounce = Math.min(100, state.motion.bounce);
      state.motion.sway = Math.min(100, state.motion.sway);
      state.motion.gravity = Math.min(100, state.motion.gravity);
      state.motion.stiffness = THREE.MathUtils.clamp(state.motion.stiffness, 4, 32);
      state.motion.damping = THREE.MathUtils.clamp(state.motion.damping, 0.12, 0.95);
      state.motion.chainFlex = Math.min(2.0, state.motion.chainFlex);
      state.motion.maxAngleDeg = Math.min(45, state.motion.maxAngleDeg);
      state.attachmentTransform.scale = THREE.MathUtils.clamp(state.attachmentTransform.scale, 0.1, 3.0);
      applyAttachmentTransform();
    }

    syncMotionSlidersUI();
    syncTransformInputsFromState();
  }

  function populateEquipmentPresetDropdown() {
    if (!el.equipPresetSelect) return;
    const curVal = state.motion.equipmentPreset || 'custom';
    el.equipPresetSelect.innerHTML = '';

    const customOpt = document.createElement('option');
    customOpt.value = 'custom';
    customOpt.textContent = 'Preset: Custom';
    el.equipPresetSelect.appendChild(customOpt);

    const builtInGrp = document.createElement('optgroup');
    builtInGrp.label = 'Equipment Presets';
    for (const p of EQUIPMENT_PHYSICS_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      builtInGrp.appendChild(opt);
    }
    el.equipPresetSelect.appendChild(builtInGrp);

    const saved = loadSavedPhysicsPresets();
    if (saved.length) {
      const savedGrp = document.createElement('optgroup');
      savedGrp.label = 'Saved Presets';
      for (const s of saved) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `★ ${s.name}`;
        savedGrp.appendChild(opt);
      }
      el.equipPresetSelect.appendChild(savedGrp);
    }

    if (el.equipPresetSelect.querySelector(`option[value="${CSS.escape(curVal)}"]`)) {
      el.equipPresetSelect.value = curVal;
    } else {
      el.equipPresetSelect.value = 'custom';
    }
  }

  function renderBoneChainsUI() {
    if (!el.chainList || !el.boneConstraintSelect) return;
    const rig = state.equipmentRig;
    if (!rig?.bones?.length) {
      el.chainList.innerHTML = `<div class="cea-chain-empty">Load &amp; rig equipment to configure bone chains.</div>`;
      el.boneConstraintSelect.innerHTML = `<option value="">No bones</option>`;
      return;
    }

    state.boneChains = detectBoneChains(rig);
    const { chains } = state.boneChains;

    if (!chains.length) {
      el.chainList.innerHTML = `
        <div class="cea-chain-empty">
          Single-bone rigid rig (${rig.bones[0]?.name || 'Root'}). Add rig points or switch Rigging Mode to Flexible for secondary bone chains.
        </div>`;
    } else {
      const activeSet = Array.isArray(state.motion.activeChains)
        ? new Set(state.motion.activeChains)
        : new Set(chains.map((c) => c.id));
      el.chainList.innerHTML = '';
      for (const ch of chains) {
        const row = document.createElement('label');
        row.className = 'cea-check-row';
        const checked = activeSet.has(ch.id);
        row.innerHTML = `<span>${escapeHtml(ch.name)} ${ch.autoFlexible ? '<small style="color:#34d399">flex</small>' : ''}</span><input type="checkbox" data-chain-id="${escapeHtml(ch.id)}" ${checked ? 'checked' : ''} />`;
        row.querySelector('input').addEventListener('change', () => {
          const enabledIds = [];
          el.chainList.querySelectorAll('input[data-chain-id]').forEach((inp) => {
            if (inp.checked) enabledIds.push(inp.dataset.chainId);
          });
          state.motion.activeChains = enabledIds;
          markBakeDirty();
        });
        el.chainList.appendChild(row);
      }
    }

    // Populate individual bone selector
    const prevBone = state.selectedConstraintBone;
    el.boneConstraintSelect.innerHTML = '';
    rig.bones.forEach((b, idx) => {
      const opt = document.createElement('option');
      opt.value = b.name;
      opt.textContent = idx === 0 ? `${b.name} (Root)` : b.name;
      el.boneConstraintSelect.appendChild(opt);
    });
    if (prevBone && rig.bones.some((b) => b.name === prevBone)) {
      el.boneConstraintSelect.value = prevBone;
    } else {
      state.selectedConstraintBone = rig.bones[Math.min(1, rig.bones.length - 1)]?.name || rig.bones[0]?.name || '';
      el.boneConstraintSelect.value = state.selectedConstraintBone;
    }
    syncBoneConstraintUI();
  }

  function syncBoneConstraintUI() {
    const boneName = el.boneConstraintSelect?.value || '';
    state.selectedConstraintBone = boneName;
    const bc = (state.motion.boneConstraints && state.motion.boneConstraints[boneName]) || {
      enabled: true,
      maxAngleDeg: null,
      stiffnessScale: 1.0,
      flexibility: 1.0,
    };
    const disabled = !boneName;
    el.boneEnabledChk.disabled = disabled;
    el.boneMaxAngSlider.disabled = disabled;
    el.boneStiffSlider.disabled = disabled;
    el.boneFlexSlider.disabled = disabled;

    el.boneEnabledChk.checked = bc.enabled !== false;
    const angVal = Number.isFinite(bc.maxAngleDeg) ? bc.maxAngleDeg : 0;
    el.boneMaxAngSlider.value = String(angVal);
    el.boneMaxAngVal.textContent = angVal > 0 ? `${angVal}°` : 'Auto';
    setSliderFill(el.boneMaxAngSlider);

    const stiffPct = Math.round((Number.isFinite(bc.stiffnessScale) ? bc.stiffnessScale : 1.0) * 100);
    el.boneStiffSlider.value = String(stiffPct);
    el.boneStiffVal.textContent = `${stiffPct}%`;
    setSliderFill(el.boneStiffSlider);

    const flexPct = Math.round((Number.isFinite(bc.flexibility) ? bc.flexibility : 1.0) * 100);
    el.boneFlexSlider.value = String(flexPct);
    el.boneFlexVal.textContent = `${flexPct}%`;
    setSliderFill(el.boneFlexSlider);
  }

  function refreshBakeUI() {
    const hasBaked = state.bakedClips.size > 0;
    const totalTracks = [...state.bakedClips.values()].reduce((acc, b) => acc + (b.bakedTrackCount || 0), 0);
    const fps = [...state.bakedClips.values()][0]?.fps || state.motion.sampleRate || 30;

    el.bakeBtn.disabled = state.baking || !state.characterRoot || (!state.equipmentRig && !straps.moving);
    el.bakeBtn.textContent = state.baking ? 'Baking…' : (hasBaked && state.bakeDirty ? 'Re-Bake Physics' : 'Bake Physics');
    el.previewBakedBtn.disabled = !hasBaked || state.baking;
    el.clearBakeBtn.disabled = !hasBaked || state.baking;

    el.previewBakedBtn.classList.toggle('is-active', state.previewBaked);
    el.previewBakedBtn.textContent = state.previewBaked ? '✓ Previewing Bake' : 'Preview Baked';

    el.bakeStatus.classList.remove('is-baked', 'is-preview');
    if (state.baking) {
      el.bakeStatus.textContent = 'Baking…';
    } else if (state.previewBaked) {
      el.bakeStatus.textContent = `Baked @ ${fps}fps`;
      el.bakeStatus.classList.add('is-preview');
    } else if (hasBaked) {
      el.bakeStatus.textContent = state.bakeDirty ? `Outdated (${totalTracks} trk)` : `Baked · ${totalTracks} trk`;
      el.bakeStatus.classList.add('is-baked');
    } else {
      el.bakeStatus.textContent = 'Live Sim';
    }
  }

  function syncPhysicsUI() {
    const m = state.motion;
    const activePhysics = m.enabled !== false && m.preset !== 'static';

    if (el.physEnabledChk) el.physEnabledChk.checked = m.enabled !== false;
    if (el.physTabDot) el.physTabDot.classList.toggle('is-on', activePhysics);

    const effMode = m.mode === 'rigid' ? 'rigid' : 'flexible';
    el.physModeRigid?.classList.toggle('is-active', effMode === 'rigid');
    el.physModeFlex?.classList.toggle('is-active', effMode === 'flexible');

    container.querySelectorAll('.cea-preset-card').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.preset === m.preset);
    });

    if (el.colMasterChk) el.colMasterChk.checked = !!(m.bodyCollision || m.floorCollision || m.equipCollision);
    if (el.bodyColChk) el.bodyColChk.checked = m.bodyCollision !== false;
    if (el.floorColChk) el.floorColChk.checked = m.floorCollision !== false;
    if (el.equipColChk) el.equipColChk.checked = m.equipCollision !== false;

    if (el.comparePhysBtn) {
      el.comparePhysBtn.textContent = activePhysics ? 'Compare: Phys ON' : 'Compare: Phys OFF';
      el.comparePhysBtn.classList.toggle('is-active', activePhysics);
      el.comparePhysBtn.classList.toggle('is-warn', !activePhysics);
    }
    if (el.pauseSimBtn) {
      el.pauseSimBtn.textContent = m.paused ? 'Resume Sim' : 'Pause Sim';
    }

    populateEquipmentPresetDropdown();
    syncMotionSlidersUI();
    renderBoneChainsUI();
    refreshBakeUI();
  }

  function syncMotionSlidersUI() {
    el.strengthSlider.value = String(state.motion.strength);
    el.strengthVal.textContent = `${state.motion.strength}%`;
    el.strengthVal.classList.toggle('is-extreme', state.motion.strength > 100);
    el.strengthSlider.classList.toggle('is-extreme', state.motion.strength > 100);
    setSliderFill(el.strengthSlider);

    el.bounceSlider.value = String(state.motion.bounce);
    el.bounceVal.textContent = `${state.motion.bounce}%`;
    el.bounceVal.classList.toggle('is-extreme', state.motion.bounce > 100);
    el.bounceSlider.classList.toggle('is-extreme', state.motion.bounce > 100);
    setSliderFill(el.bounceSlider);

    el.swaySlider.value = String(state.motion.sway);
    el.swayVal.textContent = `${state.motion.sway}%`;
    el.swayVal.classList.toggle('is-extreme', state.motion.sway > 100);
    el.swaySlider.classList.toggle('is-extreme', state.motion.sway > 100);
    setSliderFill(el.swaySlider);

    el.gravitySlider.value = String(state.motion.gravity);
    el.gravityVal.textContent = `${state.motion.gravity}%`;
    el.gravityVal.classList.toggle('is-extreme', state.motion.gravity > 100);
    el.gravitySlider.classList.toggle('is-extreme', state.motion.gravity > 100);
    setSliderFill(el.gravitySlider);

    el.stiffSlider.value = String(state.motion.stiffness);
    el.stiffVal.textContent = `${state.motion.stiffness} Hz`;
    setSliderFill(el.stiffSlider);

    el.dampSlider.value = String(state.motion.damping);
    el.dampVal.textContent = Number(state.motion.damping).toFixed(2);
    setSliderFill(el.dampSlider);

    el.flexSlider.value = String(state.motion.chainFlex);
    el.flexVal.textContent = `${Number(state.motion.chainFlex).toFixed(1)}x`;
    setSliderFill(el.flexSlider);

    el.maxAngSlider.value = String(state.motion.maxAngleDeg);
    el.maxAngVal.textContent = `${state.motion.maxAngleDeg}°`;
    setSliderFill(el.maxAngSlider);

    if (el.maxDispSlider) {
      const cm = Number(((Number(state.motion.maxDisplacement) || 0.095) * 100).toFixed(1));
      el.maxDispSlider.value = String(cm);
      el.maxDispVal.textContent = `${cm.toFixed(1)} cm`;
      setSliderFill(el.maxDispSlider);
    }

    if (el.padSlider) {
      const mm = Math.round((Number(state.motion.collisionPadding) || 0.015) * 1000);
      el.padSlider.value = String(mm);
      el.padVal.textContent = `${mm} mm`;
      setSliderFill(el.padSlider);
    }

    if (el.windSlider) {
      const w = Math.round(Number(state.motion.windStrength) || 0);
      el.windSlider.value = String(w);
      el.windVal.textContent = `${w}%`;
      setSliderFill(el.windSlider);
    }

    if (el.windDirSlider) {
      const deg = Math.round(Number(state.motion.windAngleDeg) || 0);
      el.windDirSlider.value = String(deg);
      el.windDirVal.textContent = `${deg}°`;
      setSliderFill(el.windDirSlider);
    }

    if (el.qualitySelect) {
      el.qualitySelect.value = state.motion.quality || 'medium';
    }

    if (el.substepsSlider) {
      const sub = Math.round(Number(state.motion.substeps) || 6);
      el.substepsSlider.value = String(sub);
      el.substepsVal.textContent = String(sub);
      setSliderFill(el.substepsSlider);
    }

    if (el.fpsSelect) {
      el.fpsSelect.value = String(state.motion.sampleRate || 30);
    }
  }

  function applyAttachmentTransform() {
    if (!state.socketGroup) return;
    const targetBone = getSelectedTargetBone();
    const boneScale = getBoneWorldScale(targetBone);
    const invScale = boneScale > 1e-4 ? 1 / boneScale : 1;
    const t = state.attachmentTransform;

    state.socketGroup.position.set(
      (Number(t.posX) || 0) * invScale,
      (Number(t.posY) || 0) * invScale,
      (Number(t.posZ) || 0) * invScale,
    );
    state.socketGroup.rotation.set(
      THREE.MathUtils.degToRad(Number(t.rotX) || 0),
      THREE.MathUtils.degToRad(Number(t.rotY) || 0),
      THREE.MathUtils.degToRad(Number(t.rotZ) || 0),
    );
    const s = Math.max(0.02, Number(t.scale) || 1) * invScale;
    state.socketGroup.scale.setScalar(s);
    state.socketGroup.updateMatrixWorld(true);
    state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    straps.moved(state.pieces[state.activePieceIndex]?.id);
    scheduleCombinedThumbRefresh();
  }

  function attachEquipmentToCharacter(resetDefaults = false) {
    // Detach previous socket cleanly
    if (state.socketGroup) {
      state.socketGroup.parent?.remove(state.socketGroup);
    }

    if (!state.equipmentRig) {
      state.socketGroup = null;
      viewport.setEquipmentAttachment(null, null, false);
      refreshPipelineAndSteps();
      return;
    }

    const curPiece = state.pieces[state.activePieceIndex];
    const socket = new THREE.Group();
    socket.name = curPiece ? curPiece.socketName : 'AB_Equipment_Socket';
    socket.add(state.equipmentRig.container);
    state.socketGroup = socket;

    if (state.characterRoot) {
      const targetBone = getSelectedTargetBone();
      const parentObj = targetBone || state.characterRoot;
      parentObj.add(socket);

      if (resetDefaults) {
        const slotId = el.boneSelect.value.startsWith('slot:') ? el.boneSelect.value.slice(5) : state.selectedSlot;
        state.attachmentTransform = defaultAttachmentTransform(
          slotId,
          state.characterInfo?.height || 1.8,
          state.equipmentInfo,
          targetBone,
          state.characterInfo?.size,
        );
        syncTransformInputsFromState();
      }
      applyAttachmentTransform();
      viewport.setEquipmentAttachment(socket, state.equipmentRig.container, false);
    } else {
      // No character loaded yet: show equipment cleanly standalone in viewport
      socket.position.set(0, 0.5, 0);
      viewport.setEquipmentAttachment(null, socket, true);
      viewport.frameTarget(socket, -2.5, 0.16, 1.8);
    }

    viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
    state.boneChains = detectBoneChains(state.equipmentRig);
    state.equipProbes = buildEquipmentProbes(state.equipmentRig, {
      boneToChainId: state.boneChains.boneToChainId,
      pieceId: curPiece?.id || 'primary',
    });
    commitActivePiece();
    straps.setOwner({
      id: curPiece?.id || 'primary',
      container: state.equipmentRig.container,
      carrier: state.equipmentRig.bones[0],
      prefix: curPiece?.bonePrefix ?? '',
      equipment: true,
    });
    strapPanel?.refresh();
    viewport.rebuildCollisionOverlay(state.bodyColliders, state.equipProbes);
    state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    markBakeDirty();
    syncPhysicsUI();
    refreshCombinedPreviewThumb();
    refreshPipelineAndSteps();
  }

  function generateRig(announce = true) {
    if (!state.equipmentSource) return;

    // Dispose old rig cleanly
    straps.detach(state.pieces[state.activePieceIndex]?.id);
    if (state.equipmentRig?.container) {
      state.equipmentRig.container.parent?.remove(state.equipmentRig.container);
      disposeObject3D(state.equipmentRig.container);
    }

    const rig = buildEquipmentRig(state.equipmentSource, state.rigPoints, {
      hasExistingSkeleton: !!state.equipmentInfo?.hasExistingSkeleton,
      rigMode: state.rigMode,
    });

    if (rig.mode === 'flexible') {
      const check = validateRigWeights(rig.container);
      rig.weightStatus = check.ok ? 'OK' : `Warn (${check.invalid})`;
    }

    applyUniqueRigNames(rig, state.pieces[state.activePieceIndex]);
    state.equipmentRig = rig;
    state.rigDirty = false;
    state.motion.mode = rig.bones.length > 1 ? (state.motion.mode === 'rigid' ? 'rigid' : 'flexible') : 'rigid';

    attachEquipmentToCharacter(false);
    renderEquipmentCard();
    refreshRigPreviewThumb();
    refreshPipelineAndSteps();

    if (announce) {
      showToast(`Generated ${rig.mode} equipment rig (${rig.bones.length} ${rig.bones.length === 1 ? 'bone' : 'bones'})`);
    }
  }

  // ------------------------------------------------------------------ ANIMATION CLIPS

  function renderAnimationStrip() {
    const entries = state.characterInfo?.clipEntries || [];
    el.clipsStrip.innerHTML = '';
    el.exportClipList.innerHTML = '';

    if (!entries.length) {
      el.clipsStrip.innerHTML = `<div class="cea-clips-empty">No animation clips detected in this character GLB — static pose preview active.</div>`;
      el.exportClipList.innerHTML = `<div style="font-size:11.5px;color:#8e9ab2;">No animation clips in character GLB. Combined static mesh + rig will export.</div>`;
      return;
    }

    entries.forEach((entry, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `cea-clip-card ${idx === state.activeClipIndex ? 'is-active' : ''}`;
      card.setAttribute('role', 'listitem');
      card.title = `${entry.name} (${entry.duration.toFixed(2)}s)`;
      const thumbUrl = state.clipThumbs.get(entry.name) || state.characterThumb || '';
      card.innerHTML = `
        <span class="cea-clip-card__check">✓</span>
        <div class="cea-clip-thumb">${thumbUrl ? `<img src="${thumbUrl}" alt="" />` : ''}</div>
        <span class="cea-clip-name">${escapeHtml(entry.shortLabel)}</span>
      `;
      card.addEventListener('click', () => playClip(idx, true));
      el.clipsStrip.appendChild(card);

      // Export clip selection checkbox
      const row = document.createElement('label');
      row.className = 'cea-check-row';
      const checked = state.exportClipSelection.has(entry.name);
      row.innerHTML = `<span>${escapeHtml(entry.name)} <small style="color:#6c7890">(${entry.duration.toFixed(1)}s)</small></span><input type="checkbox" ${checked ? 'checked' : ''} />`;
      row.querySelector('input').addEventListener('change', (e) => {
        if (e.target.checked) state.exportClipSelection.add(entry.name);
        else state.exportClipSelection.delete(entry.name);
      });
      el.exportClipList.appendChild(row);
    });
  }

  function playClip(idx, forcePlay = true, { keepPreviewDriver = false } = {}) {
    const entries = state.characterInfo?.clipEntries || [];
    if (!state.mixer || !entries.length || idx < 0 || idx >= entries.length) return;

    if (!keepPreviewDriver) {
      clearPreviewDriver();
    }

    state.activeClipIndex = idx;
    const entry = entries[idx];
    const bakedRecord = state.previewBaked ? state.bakedClips.get(entry.name) : null;
    const clipToPlay = bakedRecord?.clip || entry.clip;

    state.mixer.stopAllAction();
    const action = state.mixer.clipAction(clipToPlay);
    action.reset();
    action.setLoop(state.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !state.loop;
    action.play();
    state.activeAction = action;

    if (forcePlay) {
      state.playing = true;
      action.paused = false;
    } else {
      action.paused = !state.playing;
    }

    // Advance slightly so pose is immediately visible even if paused
    state.mixer.update(0.016);
    if (!state.previewBaked) {
      for (const piece of state.pieces) {
        if (piece.socketGroup && piece.equipmentRig) {
          piece.simulator.reset(piece.socketGroup, piece.equipmentRig, getCollisionContext(piece));
        }
      }
      if (!state.pieces.length) {
        state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
      }
      state.characterRoot?.updateMatrixWorld(true);
      straps.reset();
    }

    el.clipsStrip.querySelectorAll('.cea-clip-card').forEach((c, i) => {
      c.classList.toggle('is-active', i === idx);
    });
    updateTransportButtons();
    refreshCombinedPreviewThumb();
    refreshPipelineAndSteps();
  }

  function updateTransportButtons() {
    el.playBtn.classList.toggle('is-active', state.playing);
    el.pauseBtn.classList.toggle('is-active', !state.playing);
    el.loopBtn.classList.toggle('is-active', state.loop);
  }

  function generateClipThumbnailsAsync() {
    const entries = state.characterInfo?.clipEntries || [];
    if (!state.characterRoot || !entries.length) return;
    // Render thumbnails incrementally across animation frames so UI stays silky smooth
    const charRef = state.characterRoot;
    let i = 0;
    const step = () => {
      if (state.disposed || state.characterRoot !== charRef || i >= entries.length) return;
      const entry = entries[i++];
      const url = thumbRenderer.renderObject(charRef, {
        width: 112,
        height: 108,
        clip: entry.clip,
        clipTimeRatio: entry.category === 'idle' ? 0.15 : 0.38,
        cameraYaw: 0.42,
        cameraPitch: 0.12,
        zoom: 1.28,
      });
      if (url) {
        state.clipThumbs.set(entry.name, url);
        const imgWrap = el.clipsStrip.children[i - 1]?.querySelector('.cea-clip-thumb');
        if (imgWrap) imgWrap.innerHTML = `<img src="${url}" alt="" />`;
      }
      if (i < entries.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ LOADERS

  function setCharacter(loaded, filename) {
    clearPreviewDriver();
    state.bakedClips.clear();
    state.bakeDirty = false;
    state.previewBaked = false;

    // Detach all equipment sockets first so they survive character replacement
    commitActivePiece();
    for (const p of state.pieces) {
      if (p.socketGroup) p.socketGroup.parent?.remove(p.socketGroup);
    }
    if (state.socketGroup) state.socketGroup.parent?.remove(state.socketGroup);

    if (state.mixer) {
      state.mixer.stopAllAction();
      state.mixer = null;
    }
    straps.removeOwner('character');
    if (state.characterRoot) {
      disposeObject3D(state.characterRoot);
    }

    const root = loaded.scene;
    root.updateMatrixWorld(true);

    // Seat character feet cleanly on Y = 0
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      root.position.set(-center.x, -box.min.y, -center.z);
      root.updateMatrixWorld(true);
    }

    state.characterRoot = root;
    state.characterFilename = filename;
    state.characterInfo = inspectCharacter(root, loaded.animations || []);
    state.characterBindSnapshot = snapshotNodeTransforms(root);
    state.clipThumbs.clear();
    state.exportClipSelection = new Set(state.characterInfo.clipEntries.map((c) => c.name));
    state.lastExportedBuffer = null;
    state.lastExportVerify = null;
    el.verifyBox.hidden = true;
    el.verifyReimportBtn.disabled = true;
    el.previewExportedBtn.disabled = true;

    viewport.setCharacter(root);
    viewport.frameTarget(root, -1.16, 0.13, 1.44);
    rebuildCollisions();
    // Straps can also be part of the character itself
    let hips = null;
    root.traverse((o) => { if (!hips && o.isBone) hips = o; });
    straps.setOwner({ id: 'character', container: root, carrier: hips ?? root, prefix: 'Body_' });
    strapPanel?.refresh();

    // Character card thumbnail
    state.characterThumb = thumbRenderer.renderObject(root, {
      width: 136,
      height: 152,
      cameraYaw: 0.35,
      cameraPitch: 0.12,
      zoom: 1.25,
    });

    populateBoneDropdown();

    // Dismiss initial poster overlay once a real character is loaded
    const posterOv = container.querySelector('#ceaPosterOverlay');
    if (posterOv) { posterOv.hidden = true; posterOv.style.display = 'none'; }

    // AnimationMixer + auto-select Run (or Idle / first clip); start paused under prefers-reduced-motion
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (state.characterInfo.clipEntries.length > 0) {
      state.mixer = new THREE.AnimationMixer(root);
      const runIdx = state.characterInfo.clipEntries.findIndex((c) => c.category === 'run');
      const idleIdx = state.characterInfo.clipEntries.findIndex((c) => c.category === 'idle');
      const startIdx = runIdx >= 0 ? runIdx : (idleIdx >= 0 ? idleIdx : 0);
      renderAnimationStrip();
      playClip(startIdx, !prefersReduced);
      generateClipThumbnailsAsync();
    } else {
      state.activeClipIndex = -1;
      state.activeAction = null;
      renderAnimationStrip();
    }

    // Re-attach all equipment pieces if already loaded
    if (state.pieces.length > 0) {
      const savedIdx = state.activePieceIndex;
      for (let i = 0; i < state.pieces.length; i++) {
        loadPieceIntoState(i);
        if (state.equipmentRig) attachEquipmentToCharacter(true);
      }
      if (savedIdx >= 0 && savedIdx < state.pieces.length) loadPieceIntoState(savedIdx);
    } else if (state.equipmentRig) {
      attachEquipmentToCharacter(true);
    }

    renderCharacterCard();
    refreshCombinedPreviewThumb();
    refreshBakeUI();
    refreshPipelineAndSteps();
  }

  function removeCharacter() {
    clearPreviewDriver();
    state.bakedClips.clear();
    state.bakeDirty = false;
    state.previewBaked = false;
    commitActivePiece();
    for (const p of state.pieces) {
      if (p.socketGroup) p.socketGroup.parent?.remove(p.socketGroup);
    }
    if (state.socketGroup) state.socketGroup.parent?.remove(state.socketGroup);
    if (state.mixer) {
      state.mixer.stopAllAction();
      state.mixer = null;
    }
    straps.removeOwner('character');
    straps.setBody();
    if (state.characterRoot) {
      viewport.setCharacter(null);
      disposeObject3D(state.characterRoot);
      state.characterRoot = null;
    }
    state.characterInfo = null;
    state.characterFilename = '';
    state.characterThumb = '';
    state.characterBindSnapshot = null;
    state.activeClipIndex = -1;
    state.activeAction = null;

    populateBoneDropdown();
    renderCharacterCard();
    renderAnimationStrip();
    if (state.equipmentRig) attachEquipmentToCharacter(false);
    refreshCombinedPreviewThumb();
    refreshBakeUI();
    refreshPipelineAndSteps();
    showToast('Character removed');
  }

  function setEquipment(loaded, filename, { autoGenerate = true, addNew = false } = {}) {
    commitActivePiece();
    const shouldAdd = addNew || state.pieces.length === 0;

    if (!shouldAdd) {
      // Replace currently active piece cleanly
      if (state.socketGroup) state.socketGroup.parent?.remove(state.socketGroup);
      if (state.equipmentSource) disposeObject3D(state.equipmentSource);
      if (state.equipmentRig?.container) {
        state.equipmentRig.container.parent?.remove(state.equipmentRig.container);
        disposeObject3D(state.equipmentRig.container);
        state.equipmentRig = null;
      }
    } else {
      // Create a brand new independent equipment piece
      const newPiece = makeEquipmentPieceRecord({
        selectedSlot: state.pieces.length === 0 ? 'spine' : 'leftHand',
        selectedBoneValue: state.pieces.length === 0 ? 'slot:spine' : 'slot:leftHand',
      });
      state.pieces.push(newPiece);
      state.activePieceIndex = state.pieces.length - 1;
      state.equipmentSource = null;
      state.equipmentRig = null;
      state.socketGroup = null;
      state.selectedSlot = newPiece.selectedSlot;
      state.motion = newPiece.motion;
      state.simulator = newPiece.simulator;
      if (el.boneSelect && el.boneSelect.querySelector(`option[value="${newPiece.selectedBoneValue}"]`)) {
        el.boneSelect.value = newPiece.selectedBoneValue;
      }
    }

    const eqScene = loaded.scene;
    bringStrayHome(eqScene);
    eqScene.updateMatrixWorld(true);

    // Center equipment cleanly around origin so attachment offsets feel intuitive
    const box = new THREE.Box3().setFromObject(eqScene);
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3());
      eqScene.position.sub(center);
      eqScene.updateMatrixWorld(true);
    }

    state.equipmentSource = eqScene;
    state.equipmentFilename = filename;
    state.equipmentInfo = inspectEquipment(eqScene);
    state.lastExportedBuffer = null;

    if (state.equipmentInfo.hasExistingSkeleton) {
      state.rigPoints = extractRigPointsFromSkeleton(eqScene);
      state.selectedPointId = state.rigPoints[0]?.id || null;
    } else {
      state.rigPoints = createAutoRigPoints(state.equipmentInfo.box, 5);
      state.selectedPointId = state.rigPoints[0]?.id || null;
    }

    state.equipmentThumb = thumbRenderer.renderObject(eqScene, {
      width: 136,
      height: 152,
      cameraYaw: -2.4,
      cameraPitch: 0.22,
      zoom: 1.32,
    });

    if (autoGenerate) {
      state.equipmentRig = buildEquipmentRig(eqScene, state.rigPoints, {
        hasExistingSkeleton: state.equipmentInfo.hasExistingSkeleton,
        rigMode: state.rigMode,
      });
      applyUniqueRigNames(state.equipmentRig, state.pieces[state.activePieceIndex]);
      state.motion.mode = state.equipmentRig.bones.length > 1 ? 'flexible' : 'rigid';
      state.rigDirty = false;
      attachEquipmentToCharacter(true);
    } else {
      state.rigDirty = true;
      commitActivePiece();
      viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
    }

    renderEquipmentCard();
    refreshRigPreviewThumb();
    syncPhysicsUI();
    refreshPipelineAndSteps();
  }

  function removeEquipment({ removeAll = false } = {}) {
    if (state.addPointMode) setAddPointMode(false);
    commitActivePiece();

    const disposePiece = (p) => {
      if (!p) return;
      straps.removeOwner(p.id);
      if (p.socketGroup) p.socketGroup.parent?.remove(p.socketGroup);
      if (p.equipmentRig?.container) disposeObject3D(p.equipmentRig.container);
      if (p.equipmentSource) disposeObject3D(p.equipmentSource);
    };

    if (removeAll) {
      for (const p of state.pieces) disposePiece(p);
      state.pieces = [];
      state.activePieceIndex = -1;
    } else if (state.activePieceIndex >= 0 && state.activePieceIndex < state.pieces.length) {
      disposePiece(state.pieces[state.activePieceIndex]);
      state.pieces.splice(state.activePieceIndex, 1);
      state.activePieceIndex = state.pieces.length > 0 ? Math.min(state.activePieceIndex, state.pieces.length - 1) : -1;
    } else {
      if (state.socketGroup) state.socketGroup.parent?.remove(state.socketGroup);
      if (state.equipmentRig?.container) disposeObject3D(state.equipmentRig.container);
      if (state.equipmentSource) disposeObject3D(state.equipmentSource);
    }

    loadPieceIntoState(state.activePieceIndex);
    markBakeDirty();
    refreshCombinedPreviewThumb();
    refreshPipelineAndSteps();
    showToast(removeAll ? 'All equipment removed' : 'Equipment removed');
  }

  // ------------------------------------------------------------------ EVENTS

  // Step navigation
  container.querySelectorAll('.cea-step').forEach((btn) => {
    btn.addEventListener('click', () => setStep(Number(btn.dataset.step)));
  });

  // File input & drag-and-drop wiring for Character & Equipment cards
  function bindAssetDrop(cardEl, inputEl, onFile) {
    cardEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cardEl.classList.add('is-drag-over');
    });
    cardEl.addEventListener('dragleave', (e) => {
      if (!cardEl.contains(e.relatedTarget)) cardEl.classList.remove('is-drag-over');
    });
    cardEl.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cardEl.classList.remove('is-drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
    inputEl.addEventListener('change', () => {
      const file = inputEl.files?.[0];
      if (file) onFile(file);
      inputEl.value = '';
    });
  }

  bindAssetDrop(el.charCard, el.charInput, async (file) => {
    try {
      showToast(`Loading character ${file.name}…`);
      const loaded = await loadModelFromFile(file);
      if (state.disposed) return;
      setCharacter(loaded, file.name);
      showToast(`Loaded ${file.name} (${state.characterInfo.boneCount} bones, ${state.characterInfo.clipEntries.length} clips)`);
    } catch (err) {
      showToast(`Character load failed: ${err.message}`, 4000);
    }
  });

  bindAssetDrop(el.equipCard, el.equipInput, async (file) => {
    try {
      const addNew = state.addingExtraPiece;
      state.addingExtraPiece = false;
      showToast(`Loading equipment ${file.name}…`);
      const loaded = await loadModelFromFile(file);
      if (state.disposed) return;
      showRigMarkers(true);
      setEquipment(loaded, file.name, { autoGenerate: true, addNew });
      showToast(`${addNew ? 'Added' : 'Loaded'} ${file.name} (${state.equipmentInfo.hasExistingSkeleton ? 'existing skeleton preserved' : 'ready to rig'})`);
    } catch (err) {
      state.addingExtraPiece = false;
      showToast(`Equipment load failed: ${err.message}`, 4000);
    }
  });

  // Rigging Tools buttons
  el.addPointBtn.addEventListener('click', () => {
    if (!state.equipmentSource) return;
    setAddPointMode(!state.addPointMode);
  });

  el.autoPtsBtn.addEventListener('click', () => {
    if (!state.equipmentSource || state.equipmentInfo?.hasExistingSkeleton) return;
    state.rigPoints = createAutoRigPoints(state.equipmentInfo.box, 5);
    state.selectedPointId = state.rigPoints[0]?.id || null;
    state.rigDirty = true;
    viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
    generateRig(true);
  });

  el.delPtBtn.addEventListener('click', () => {
    if (!state.selectedPointId || state.rigPoints.length <= 1) return;
    const idx = state.rigPoints.findIndex((p) => p.id === state.selectedPointId);
    if (idx <= 0) {
      showToast('Root rig point cannot be deleted (use Clear to reset)');
      return;
    }
    const removed = state.rigPoints[idx];
    // Reparent children of removed point to removed.parentId
    for (const p of state.rigPoints) {
      if (p.parentId === removed.id) p.parentId = removed.parentId;
    }
    state.rigPoints.splice(idx, 1);
    state.selectedPointId = state.rigPoints[Math.max(0, idx - 1)]?.id || null;
    state.rigDirty = true;
    viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
    refreshRigPreviewThumb();
    refreshPipelineAndSteps();
  });

  el.clearPtsBtn.addEventListener('click', () => {
    if (!state.equipmentSource || state.equipmentInfo?.hasExistingSkeleton) return;
    state.rigPoints = createAutoRigPoints(state.equipmentInfo.box, 1);
    state.selectedPointId = state.rigPoints[0]?.id || null;
    state.rigDirty = true;
    viewport.syncRigPoints(state.rigPoints, state.selectedPointId);
    refreshRigPreviewThumb();
    refreshPipelineAndSteps();
    showToast('Reset to single rigid root point — click Generate Rig or add points');
  });

  el.genRigBtn.addEventListener('click', () => {
    if (state.addPointMode) setAddPointMode(false);
    generateRig(true);
  });

  // Viewport HUD buttons
  el.axisCanvas.addEventListener('click', () => viewport.frameTarget(state.characterRoot || state.socketGroup, -1.16, 0.13, 1.44));

  el.fullscreenBtn.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await el.viewportShell.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      showToast('Fullscreen unavailable in this browser context');
    }
  });

  el.screenshotBtn.addEventListener('click', () => {
    const dataUrl = viewport.captureScreenshotPng();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(state.characterFilename || 'character').replace(/\.[^.]+$/, '')}-equipment-preview.png`;
    a.click();
    showToast('Saved viewport screenshot PNG');
  });

  el.settingsBtn.addEventListener('click', () => {
    const open = el.vpPopover.hidden;
    el.vpPopover.hidden = !open;
    el.settingsBtn.classList.toggle('is-active', open);
  });

  el.optRig.addEventListener('change', () => viewport.setVisibilityOptions({ showRigOverlay: el.optRig.checked }));
  el.optMarker.addEventListener('change', () => viewport.setVisibilityOptions({ showAttachmentMarker: el.optMarker.checked }));
  el.optSkel.addEventListener('change', () => viewport.setVisibilityOptions({ showCharacterSkeleton: el.optSkel.checked }));
  el.optCollisions.addEventListener('change', () => setShowCollisions(el.optCollisions.checked));
  el.optGrid.addEventListener('change', () => viewport.setVisibilityOptions({ showGrid: el.optGrid.checked }));
  el.frameCharBtn.addEventListener('click', () => viewport.frameTarget(state.characterRoot, -1.16, 0.13, 1.44));
  el.focusEquipBtn.addEventListener('click', () => viewport.focusEquipment());

  // Select ONLY the equipment object toggle button
  el.selectObjBtn.addEventListener('click', () => {
    setObjectSelected(!state.objectSelected, state.objectSelected ? 'rig' : 'move');
  });

  // Viewport object transform buttons (Move / Rotate / Scale / Rig Points)
  container.querySelectorAll('[data-gizmo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.gizmo;
      if (mode !== 'rig' && !state.socketGroup) {
        showToast('Load equipment first to move, rotate, or scale it');
        return;
      }
      setGizmoMode(mode);
    });
  });

  // Populate Place in Hand orientation presets popover
  el.handPresetList.innerHTML = '';
  for (const preset of HAND_ORIENTATION_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cea-hand-preset-btn';
    btn.dataset.handPreset = preset.id;
    const tag = preset.slot === 'rightHand' ? 'R Hand' : preset.slot === 'leftHand' ? 'L Hand' : 'Spine';
    btn.innerHTML = `<span>${escapeHtml(preset.label)}</span><span>${tag}</span>`;
    btn.addEventListener('click', () => {
      if (!state.characterRoot || !state.equipmentRig) {
        showToast('Load both Character and Equipment GLBs first');
        return;
      }
      const { slot, transform } = computeHandPresetTransform(preset.id, state.characterInfo, state.equipmentInfo);
      state.selectedSlot = slot;
      if (el.boneSelect.querySelector(`option[value="slot:${slot}"]`)) {
        el.boneSelect.value = `slot:${slot}`;
      }
      state.attachmentTransform = transform;
      attachEquipmentToCharacter(false);
      syncTransformInputsFromState();
      applyAttachmentTransform();
      setGizmoMode('rotate');
      el.handPopover.hidden = true;
      el.handMenuBtn.classList.remove('is-active');
      showToast(`Placed in ${preset.label} — drag rings to fine-tune`);
    });
    el.handPresetList.appendChild(btn);
  }

  el.handMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = el.handPopover.hidden;
    el.handPopover.hidden = !opening;
    el.handMenuBtn.classList.toggle('is-active', opening);
    if (opening) {
      el.vpPopover.hidden = true;
      el.settingsBtn.classList.remove('is-active');
    }
  });

  el.closeHandPop.addEventListener('click', () => {
    el.handPopover.hidden = true;
    el.handMenuBtn.classList.remove('is-active');
  });

  el.flip180Btn.addEventListener('click', () => {
    if (!state.socketGroup) return;
    state.attachmentTransform.rotX = Number((((state.attachmentTransform.rotX + 180) + 180) % 360 - 180).toFixed(1));
    syncTransformInputsFromState();
    applyAttachmentTransform();
    showToast('Flipped object 180°');
  });

  el.turn90Btn.addEventListener('click', () => {
    if (!state.socketGroup) return;
    state.attachmentTransform.rotY = Number((((state.attachmentTransform.rotY + 90) + 180) % 360 - 180).toFixed(1));
    syncTransformInputsFromState();
    applyAttachmentTransform();
    showToast('Rotated object +90°');
  });

  // Merch-Studio-inspired quick camera dock buttons
  container.querySelectorAll('[data-cam-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('[data-cam-view]').forEach((b) => b.classList.toggle('is-active', b === btn));
      const mode = btn.dataset.camView;
      if (mode === 'hero') viewport.frameTarget(state.characterRoot || state.socketGroup, -1.16, 0.13, 1.44);
      else if (mode === 'back') viewport.frameTarget(state.characterRoot || state.socketGroup, -2.75, 0.15, 1.44);
      else if (mode === 'gear') viewport.focusEquipment();
    });
  });

  // Go Too Far (Overdrive) toggle & Max Chaos button
  el.overdriveBtn.addEventListener('click', () => {
    state.motion.overdrive = !state.motion.overdrive;
    if (state.motion.overdrive && state.motion.preset === 'static') {
      state.motion.preset = 'bounce';
      container.querySelectorAll('.cea-preset-card').forEach((c) => {
        c.classList.toggle('is-active', c.dataset.preset === 'bounce');
      });
    }
    applyOverdriveRanges();
    showToast(
      state.motion.overdrive
        ? '🔥 Overdrive ON — push sliders up to 400%, scale to 8× & unclamp physics!'
        : 'Returned to standard safe parameter limits',
    );
  });

  el.chaosBtn.addEventListener('click', () => {
    state.motion.overdrive = true;
    state.motion.unclamped = true;
    el.unclampedChk.checked = true;
    state.motion.preset = 'bounce';
    state.motion.strength = 340;
    state.motion.bounce = 320;
    state.motion.sway = 300;
    state.motion.stiffness = 7;
    state.motion.damping = 0.06;
    state.motion.chainFlex = 4.5;
    state.motion.maxAngleDeg = 135;
    container.querySelectorAll('.cea-preset-card').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.preset === 'bounce');
    });
    applyOverdriveRanges();
    showToast('⚡ MAX OVERDRIVE — extreme cartoon bounce, whip & bend active!');
  });

  el.unclampedChk.addEventListener('change', () => {
    state.motion.unclamped = el.unclampedChk.checked;
    showToast(state.motion.unclamped ? 'Safety clamps disabled — full physics unleash!' : 'Soft safety clamps re-enabled');
  });

  // Attachment settings
  el.boneSelect.addEventListener('change', () => {
    if (el.boneSelect.value.startsWith('slot:')) {
      state.selectedSlot = el.boneSelect.value.slice(5);
    }
    attachEquipmentToCharacter(true);
    showToast(`Attached equipment to ${el.boneSelect.selectedOptions[0]?.textContent || 'bone'}`);
  });

  // 5mm / 10mm precision step toggle
  container.querySelectorAll('[data-step-mm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.posStep = Number(btn.dataset.stepMm) || 0.005;
      container.querySelectorAll('[data-step-mm]').forEach((b) => b.classList.toggle('is-active', b === btn));
      el.posX.step = String(state.posStep);
      el.posY.step = String(state.posStep);
      el.posZ.step = String(state.posStep);
    });
  });

  const bindTransformInput = (input, key) => {
    input.addEventListener('input', () => {
      state.attachmentTransform[key] = Number(input.value) || 0;
      applyAttachmentTransform();
    });
  };
  bindTransformInput(el.posX, 'posX');
  bindTransformInput(el.posY, 'posY');
  bindTransformInput(el.posZ, 'posZ');
  bindTransformInput(el.rotX, 'rotX');
  bindTransformInput(el.rotY, 'rotY');
  bindTransformInput(el.rotZ, 'rotZ');

  el.scaleSlider.addEventListener('input', () => {
    const val = Number(el.scaleSlider.value) || 1;
    state.attachmentTransform.scale = val;
    el.scaleVal.textContent = val.toFixed(2);
    setSliderFill(el.scaleSlider);
    applyAttachmentTransform();
  });

  el.resetAttachBtn.addEventListener('click', () => {
    const targetBone = getSelectedTargetBone();
    const slotId = el.boneSelect.value.startsWith('slot:') ? el.boneSelect.value.slice(5) : state.selectedSlot;
    state.attachmentTransform = defaultAttachmentTransform(
      slotId,
      state.characterInfo?.height || 1.8,
      state.equipmentInfo,
      targetBone,
      state.characterInfo?.size,
    );
    syncTransformInputsFromState();
    applyAttachmentTransform();
    showToast('Reset attachment transform');
  });

  // Inspector Tab switching (Attachment | Physics)
  container.querySelectorAll('[data-inspector-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setInspectorTab(btn.dataset.inspectorTab));
  });
  el.jumpPhysicsBtn?.addEventListener('click', () => setInspectorTab('physics'));

  // Physics On/Off master switch & Rigid / Flexible mode toggle
  el.physEnabledChk?.addEventListener('change', () => {
    state.motion.enabled = el.physEnabledChk.checked;
    if (state.motion.enabled && state.motion.preset === 'static') {
      state.motion.preset = 'gravity';
    }
    if (!state.motion.enabled) {
      state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    }
    markBakeDirty();
    syncPhysicsUI();
    refreshPipelineAndSteps();
    showToast(state.motion.enabled ? 'Physics enabled for active equipment' : 'Physics disabled (locked to rest pose)');
  });

  container.querySelectorAll('[data-phys-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.physMode === 'rigid' ? 'rigid' : 'flexible';
      state.motion.mode = mode;
      if (state.motion.enabled && state.motion.preset === 'static') {
        state.motion.preset = 'gravity';
      }
      if (mode === 'flexible' && state.equipmentRig && state.equipmentRig.bones.length <= 1 && !state.equipmentInfo?.hasExistingSkeleton && state.equipmentSource) {
        // Automatically offer multi-bone rig so flexible secondary bone chains bend right away
        if (state.rigPoints.length <= 1) {
          state.rigPoints = createAutoRigPoints(state.equipmentInfo.box, 5);
          state.selectedPointId = state.rigPoints[0]?.id || null;
        }
        state.rigMode = 'flexible';
        el.rigModeSelect.value = 'flexible';
        generateRig(false);
      }
      markBakeDirty();
      syncPhysicsUI();
      showToast(mode === 'rigid' ? 'Rigid equipment physics active (single-body bounce & sway)' : 'Flexible secondary-bone chain physics active');
    });
  });

  // Equipment Physics Preset dropdown & Save Preset button
  el.equipPresetSelect?.addEventListener('change', () => {
    const id = el.equipPresetSelect.value;
    if (!id || id === 'custom') {
      state.motion.equipmentPreset = 'custom';
      return;
    }
    let chosen = getEquipmentPresetById(id);
    if (!chosen && id.startsWith('custom:')) {
      const saved = loadSavedPhysicsPresets().find((s) => s.id === id);
      if (saved) chosen = { id: saved.id, label: saved.name, params: saved.params };
    }
    if (!chosen) return;
    Object.assign(state.motion, chosen.params, { equipmentPreset: chosen.id, paused: false });
    if (state.motion.mode === 'flexible' && state.equipmentRig && state.equipmentRig.bones.length <= 1 && !state.equipmentInfo?.hasExistingSkeleton && state.equipmentSource) {
      if (state.rigPoints.length <= 1) {
        state.rigPoints = createAutoRigPoints(state.equipmentInfo.box, 5);
        state.selectedPointId = state.rigPoints[0]?.id || null;
      }
      state.rigMode = 'flexible';
      el.rigModeSelect.value = 'flexible';
      generateRig(false);
    }
    state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    markBakeDirty();
    syncPhysicsUI();
    refreshPipelineAndSteps();
    showToast(`Applied physics preset: ${chosen.label}`);
  });

  el.savePresetBtn?.addEventListener('click', () => {
    const defaultName = (state.equipmentFilename || 'Equipment').replace(/\.[^.]+$/, '') + ' Physics';
    const name = typeof window !== 'undefined' && typeof window.prompt === 'function'
      ? window.prompt('Save current physics settings as preset:', defaultName)
      : defaultName;
    if (!name || !name.trim()) return;
    const saved = saveCustomPhysicsPreset(name, {
      enabled: state.motion.enabled,
      mode: state.motion.mode,
      preset: state.motion.preset,
      strength: state.motion.strength,
      bounce: state.motion.bounce,
      sway: state.motion.sway,
      gravity: state.motion.gravity,
      stiffness: state.motion.stiffness,
      damping: state.motion.damping,
      chainFlex: state.motion.chainFlex,
      maxAngleDeg: state.motion.maxAngleDeg,
      maxDisplacement: state.motion.maxDisplacement,
      bodyCollision: state.motion.bodyCollision,
      floorCollision: state.motion.floorCollision,
      equipCollision: state.motion.equipCollision,
      collisionPadding: state.motion.collisionPadding,
      windStrength: state.motion.windStrength,
      windAngleDeg: state.motion.windAngleDeg,
      quality: state.motion.quality,
      substeps: state.motion.substeps,
    });
    if (saved) {
      state.motion.equipmentPreset = saved.id;
      populateEquipmentPresetDropdown();
      showToast(`Saved physics preset "${saved.name}"`);
    }
  });

  // Movement behaviour presets
  container.querySelectorAll('.cea-preset-card').forEach((card) => {
    card.addEventListener('click', () => {
      const preset = card.dataset.preset;
      state.motion.preset = preset;
      state.motion.equipmentPreset = 'custom';
      if (preset !== 'static') state.motion.enabled = true;
      container.querySelectorAll('.cea-preset-card').forEach((c) => c.classList.toggle('is-active', c === card));
      if (preset === 'static') {
        state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
      } else if (preset === 'gravity' && state.motion.gravity < 50) {
        state.motion.gravity = 85;
      }
      markBakeDirty();
      syncPhysicsUI();
      refreshPipelineAndSteps();
      showToast(`Movement preset: ${preset.toUpperCase()}`);
    });
  });

  // Movement sliders
  const bindPctSlider = (slider, labelEl, key) => {
    setSliderFill(slider);
    slider.addEventListener('input', () => {
      const v = Number(slider.value) || 0;
      state.motion[key] = v;
      state.motion.equipmentPreset = 'custom';
      labelEl.textContent = `${v}%`;
      labelEl.classList.toggle('is-extreme', v > 100);
      slider.classList.toggle('is-extreme', v > 100);
      setSliderFill(slider);
      markBakeDirty();
    });
  };
  bindPctSlider(el.strengthSlider, el.strengthVal, 'strength');
  bindPctSlider(el.bounceSlider, el.bounceVal, 'bounce');
  bindPctSlider(el.swaySlider, el.swayVal, 'sway');
  bindPctSlider(el.gravitySlider, el.gravityVal, 'gravity');

  // Max Displacement slider (cm -> metres)
  if (el.maxDispSlider) {
    setSliderFill(el.maxDispSlider);
    el.maxDispSlider.addEventListener('input', () => {
      const cm = Number(el.maxDispSlider.value) || 1;
      state.motion.maxDisplacement = cm / 100;
      state.motion.equipmentPreset = 'custom';
      el.maxDispVal.textContent = `${cm.toFixed(1)} cm`;
      setSliderFill(el.maxDispSlider);
      markBakeDirty();
    });
  }

  // Equipment collision toggles & debug hulls visualizer
  el.colMasterChk?.addEventListener('change', () => {
    const on = el.colMasterChk.checked;
    state.motion.bodyCollision = on;
    state.motion.floorCollision = on;
    state.motion.equipCollision = on;
    el.bodyColChk.checked = on;
    el.floorColChk.checked = on;
    if (el.equipColChk) el.equipColChk.checked = on;
    markBakeDirty();
    showToast(on ? 'Collisions ON (Body + Floor + Equipment)' : 'All collisions OFF');
  });
  el.bodyColChk.addEventListener('change', () => {
    state.motion.bodyCollision = el.bodyColChk.checked;
    if (el.colMasterChk) el.colMasterChk.checked = !!(state.motion.bodyCollision || state.motion.floorCollision || state.motion.equipCollision);
    markBakeDirty();
    showToast(state.motion.bodyCollision ? 'Body collision ON — gear bounces off torso, arms & legs' : 'Body collision OFF');
  });
  el.floorColChk.addEventListener('change', () => {
    state.motion.floorCollision = el.floorColChk.checked;
    if (el.colMasterChk) el.colMasterChk.checked = !!(state.motion.bodyCollision || state.motion.floorCollision || state.motion.equipCollision);
    markBakeDirty();
    showToast(state.motion.floorCollision ? 'Floor collision ON — gear stays above ground' : 'Floor collision OFF');
  });
  el.equipColChk?.addEventListener('change', () => {
    state.motion.equipCollision = el.equipColChk.checked;
    if (el.colMasterChk) el.colMasterChk.checked = !!(state.motion.bodyCollision || state.motion.floorCollision || state.motion.equipCollision);
    markBakeDirty();
    showToast(state.motion.equipCollision ? 'Equipment-to-equipment & chain collision ON' : 'Equipment collision OFF');
  });
  el.showHullsBtn.addEventListener('click', () => {
    setShowCollisions(!state.showCollisions);
    showToast(state.showCollisions ? 'Showing body capsules (green) & equipment colliders (amber)' : 'Collision hulls hidden');
  });

  // Live Preview Movement Actions (Idle, Walk, Run, Jump, Turn, Stop)
  function triggerPreviewAction(actionType) {
    if (!state.characterRoot) {
      showToast('Load a character GLB (or click Load Demo) to preview movement');
      return;
    }
    if (state.previewBaked) {
      setPreviewBaked(false, { silent: true });
    }
    state.activePreviewAction = actionType;
    state.playing = true;
    state.motion.paused = false;
    updateTransportButtons();

    container.querySelectorAll('[data-preview-action]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.previewAction === actionType);
    });

    const entries = state.characterInfo?.clipEntries || [];
    const matchClipIdx = (cat) => entries.findIndex(
      (c) => c.category === cat || new RegExp(`\\b${cat}`, 'i').test(c.name || ''),
    );

    if (actionType === 'turn' || actionType === 'stop') {
      // Combine with idle/walk clip if present, plus snappy procedural turn/stop driver
      const baseIdx = actionType === 'stop'
        ? (matchClipIdx('run') >= 0 ? matchClipIdx('run') : matchClipIdx('walk'))
        : matchClipIdx('idle');
      if (baseIdx >= 0 && state.mixer) {
        playClip(baseIdx, true, { keepPreviewDriver: true });
      }
      state.previewDriver.start(actionType, state.characterRoot, { proceduralFallback: true });
      showToast(actionType === 'turn' ? 'Previewing Turn — watch lateral swing & strap lag' : 'Previewing Stop — watch momentum overshoot & clean settle');
    } else {
      const idx = matchClipIdx(actionType);
      if (idx >= 0 && state.mixer) {
        state.previewDriver.clear(state.characterRoot);
        playClip(idx, true, { keepPreviewDriver: true });
        showToast(`Previewing ${entries[idx].shortLabel} clip`);
      } else {
        // Procedural motion fallback so Idle / Walk / Run / Jump always animate even without matching clip
        state.previewDriver.start(actionType, state.characterRoot, { proceduralFallback: true });
        showToast(`Previewing procedural ${actionType.toUpperCase()} motion`);
      }
    }
    syncPhysicsUI();
  }

  container.querySelectorAll('[data-preview-action]').forEach((btn) => {
    btn.addEventListener('click', () => triggerPreviewAction(btn.dataset.previewAction));
  });

  el.pauseSimBtn?.addEventListener('click', () => {
    state.motion.paused = !state.motion.paused;
    syncPhysicsUI();
    showToast(state.motion.paused ? 'Physics simulation paused' : 'Physics simulation resumed');
  });

  el.comparePhysBtn?.addEventListener('click', () => {
    const currentlyActive = state.motion.enabled !== false && state.motion.preset !== 'static';
    if (currentlyActive) {
      state.motion.enabled = false;
      state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
      showToast('Comparison: Physics OFF (original static attachment)');
    } else {
      state.motion.enabled = true;
      if (state.motion.preset === 'static') state.motion.preset = 'gravity';
      showToast('Comparison: Physics ON (live secondary motion)');
    }
    syncPhysicsUI();
    refreshPipelineAndSteps();
  });

  el.resetSimBtn?.addEventListener('click', () => {
    state.motion.paused = false;
    for (const piece of state.pieces) {
      if (piece.socketGroup && piece.equipmentRig) {
        piece.simulator.reset(piece.socketGroup, piece.equipmentRig, getCollisionContext(piece));
      }
    }
    if (!state.pieces.length) {
      state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    }
    straps.reset();
    syncPhysicsUI();
    showToast('Simulation reset to rest pose');
  });

  el.resetPhysBtn?.addEventListener('click', () => {
    const keepFps = state.motion.sampleRate || 30;
    const defaultMode = state.equipmentRig?.bones?.length > 1 ? 'flexible' : 'rigid';
    Object.assign(state.motion, {
      ...DEFAULT_MOTION_PARAMS,
      enabled: true,
      mode: defaultMode,
      preset: 'gravity',
      sampleRate: keepFps,
      boneConstraints: {},
      activeChains: null,
    });
    state.simulator.reset(state.socketGroup, state.equipmentRig, getCollisionContext());
    markBakeDirty();
    applyOverdriveRanges();
    syncPhysicsUI();
    showToast('Physics settings reset to defaults');
  });

  // Animation Baking: Bake Physics, Preview Baked, Undo / Clear Bake
  function buildPiecesExportPayload() {
    commitActivePiece();
    if (state.pieces.length > 0) {
      return state.pieces
        .filter((p) => p.equipmentRig?.bones?.length)
        .map((p) => ({
          id: p.id,
          label: p.equipmentFilename.replace(/\.[^.]+$/, '') || 'Equipment',
          socketGroup: p.socketGroup,
          socketName: p.socketName,
          rigName: p.rigName,
          rig: p.equipmentRig,
          motionParams: p.motion,
          activeSlot: p.selectedSlot,
        }));
    }
    return null;
  }

  function setPreviewBaked(enabled, { silent = false } = {}) {
    const next = Boolean(enabled) && state.bakedClips.size > 0;
    state.previewBaked = next;
    if (next) {
      clearPreviewDriver();
    }
    if (state.characterInfo?.clipEntries?.length && state.activeClipIndex >= 0) {
      playClip(state.activeClipIndex, state.playing);
    }
    refreshBakeUI();
    if (!silent) {
      showToast(next ? 'Previewing BAKED keyframes (runtime physics bypassed)' : 'Returned to live physics simulation');
    }
  }

  function clearBakedPhysics() {
    state.bakedClips.clear();
    state.bakeDirty = false;
    if (state.previewBaked) {
      setPreviewBaked(false, { silent: true });
    }
    refreshBakeUI();
    showToast('Cleared baked physics keyframes (original animations restored)');
  }

  el.bakeBtn?.addEventListener('click', async () => {
    if (!state.characterRoot || (!state.equipmentRig && !straps.moving) || state.baking) return;
    if (state.equipmentSource && state.rigDirty) {
      generateRig(false);
    }
    clearPreviewDriver();
    state.baking = true;
    refreshBakeUI();

    try {
      const entries = state.characterInfo?.clipEntries || [];
      const selectedClips = entries
        .filter((e) => state.exportClipSelection.has(e.name))
        .map((e) => e.clip);
      const clipsToBake = selectedClips.length > 0 ? selectedClips : entries.map((e) => e.clip);
      const fps = Number(el.fpsSelect?.value || state.motion.sampleRate || 30);

      const { bakedClipsMap, totalBakedTracks, clipCount } = await bakeEquipmentClips({
        characterRoot: state.characterRoot,
        characterBindSnapshot: state.characterBindSnapshot,
        equipmentRig: state.equipmentRig,
        equipmentPieces: buildPiecesExportPayload(),
        clips: clipsToBake,
        motionParams: state.motion,
        activeSlot: state.selectedSlot,
        fps,
        straps,
        onProgress: (msg) => {
          el.bakeStatus.textContent = msg.slice(0, 22);
        },
      });

      state.bakedClips = bakedClipsMap;
      state.bakeDirty = false;
      state.baking = false;
      refreshBakeUI();
      if (totalBakedTracks > 0) {
        setPreviewBaked(true, { silent: true });
        showToast(`Baked ${totalBakedTracks} physics tracks across ${clipCount} clip${clipCount === 1 ? '' : 's'} @ ${fps}fps — previewing baked keyframes!`);
      } else {
        showToast('Baked with Physics OFF / Static — enable physics to record secondary motion');
      }
    } catch (err) {
      console.error('[EquipmentAnimator] Bake failed:', err);
      state.baking = false;
      refreshBakeUI();
      showToast(`Bake failed: ${err.message}`, 4000);
    }
  });

  el.previewBakedBtn?.addEventListener('click', () => {
    if (!state.bakedClips.size) return;
    setPreviewBaked(!state.previewBaked);
  });

  el.clearBakeBtn?.addEventListener('click', clearBakedPhysics);

  // Collapsible Advanced Settings
  el.advToggle.addEventListener('click', () => {
    const opening = el.advBody.hidden;
    el.advBody.hidden = !opening;
    el.advToggle.setAttribute('aria-expanded', String(opening));
    el.advArrow.textContent = opening ? '⌃' : '⌄';
  });

  const bindAdvSlider = (slider, labelEl, key, fmt) => {
    setSliderFill(slider);
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      state.motion[key] = v;
      state.motion.equipmentPreset = 'custom';
      labelEl.textContent = fmt(v);
      setSliderFill(slider);
      markBakeDirty();
    });
  };
  bindAdvSlider(el.stiffSlider, el.stiffVal, 'stiffness', (v) => `${v} Hz`);
  bindAdvSlider(el.dampSlider, el.dampVal, 'damping', (v) => v.toFixed(2));
  bindAdvSlider(el.flexSlider, el.flexVal, 'chainFlex', (v) => `${v.toFixed(1)}x`);
  bindAdvSlider(el.maxAngSlider, el.maxAngVal, 'maxAngleDeg', (v) => `${v}°`);
  setSliderFill(el.padSlider);
  el.padSlider.addEventListener('input', () => {
    const mm = Number(el.padSlider.value) || 0;
    state.motion.collisionPadding = mm / 1000;
    el.padVal.textContent = `${mm} mm`;
    setSliderFill(el.padSlider);
    markBakeDirty();
  });

  // Wind, Quality & Substeps controls
  bindAdvSlider(el.windSlider, el.windVal, 'windStrength', (v) => `${v}%`);
  bindAdvSlider(el.windDirSlider, el.windDirVal, 'windAngleDeg', (v) => `${v}°`);
  el.qualitySelect?.addEventListener('change', () => {
    state.motion.quality = el.qualitySelect.value || 'medium';
    markBakeDirty();
  });
  bindAdvSlider(el.substepsSlider, el.substepsVal, 'substeps', (v) => String(v));

  // Individual Bone Constraints controls
  const ensureBoneConstraint = (boneName) => {
    if (!state.motion.boneConstraints) state.motion.boneConstraints = {};
    if (!state.motion.boneConstraints[boneName]) {
      state.motion.boneConstraints[boneName] = { enabled: true, maxAngleDeg: null, stiffnessScale: 1.0, flexibility: 1.0 };
    }
    return state.motion.boneConstraints[boneName];
  };
  el.boneConstraintSelect?.addEventListener('change', syncBoneConstraintUI);
  el.boneEnabledChk?.addEventListener('change', () => {
    const bn = el.boneConstraintSelect.value;
    if (!bn) return;
    ensureBoneConstraint(bn).enabled = el.boneEnabledChk.checked;
    markBakeDirty();
  });
  el.boneMaxAngSlider?.addEventListener('input', () => {
    const bn = el.boneConstraintSelect.value;
    if (!bn) return;
    const deg = Number(el.boneMaxAngSlider.value) || 0;
    ensureBoneConstraint(bn).maxAngleDeg = deg > 0 ? deg : null;
    el.boneMaxAngVal.textContent = deg > 0 ? `${deg}°` : 'Auto';
    setSliderFill(el.boneMaxAngSlider);
    markBakeDirty();
  });
  el.boneStiffSlider?.addEventListener('input', () => {
    const bn = el.boneConstraintSelect.value;
    if (!bn) return;
    const pct = Number(el.boneStiffSlider.value) || 100;
    ensureBoneConstraint(bn).stiffnessScale = pct / 100;
    el.boneStiffVal.textContent = `${pct}%`;
    setSliderFill(el.boneStiffSlider);
    markBakeDirty();
  });
  el.boneFlexSlider?.addEventListener('input', () => {
    const bn = el.boneConstraintSelect.value;
    if (!bn) return;
    const pct = Number(el.boneFlexSlider.value) || 100;
    ensureBoneConstraint(bn).flexibility = pct / 100;
    el.boneFlexVal.textContent = `${pct}%`;
    setSliderFill(el.boneFlexSlider);
    markBakeDirty();
  });

  el.rigModeSelect.addEventListener('change', () => {
    state.rigMode = el.rigModeSelect.value;
    if (state.equipmentSource && !state.equipmentInfo?.hasExistingSkeleton) {
      generateRig(true);
    }
  });

  el.fpsSelect.addEventListener('change', () => {
    state.motion.sampleRate = Number(el.fpsSelect.value) || 30;
    markBakeDirty();
  });

  // Animation transport controls
  el.playBtn.addEventListener('click', () => {
    state.playing = true;
    if (state.activeAction) {
      state.activeAction.paused = false;
      state.activeAction.play();
    } else if (state.characterInfo?.clipEntries?.length) {
      playClip(Math.max(0, state.activeClipIndex), true);
    }
    updateTransportButtons();
  });

  el.pauseBtn.addEventListener('click', () => {
    state.playing = false;
    if (state.activeAction) state.activeAction.paused = true;
    updateTransportButtons();
  });

  el.restartBtn.addEventListener('click', () => {
    if (state.activeAction) {
      state.activeAction.reset();
      state.activeAction.play();
      state.activeAction.paused = !state.playing;
      state.simulator.reset(state.socketGroup, state.equipmentRig);
      state.mixer?.update(0);
      state.characterRoot?.updateMatrixWorld(true);
      if (!state.previewBaked) straps.reset();
    }
  });

  el.loopBtn.addEventListener('click', () => {
    state.loop = !state.loop;
    if (state.activeAction) {
      state.activeAction.setLoop(state.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      state.activeAction.clampWhenFinished = !state.loop;
    }
    updateTransportButtons();
  });

  el.speedSelect.addEventListener('change', () => {
    state.playbackSpeed = Number(el.speedSelect.value) || 1;
  });

  // Export Drawer & Export GLB
  el.closeExportDrawer.addEventListener('click', () => {
    el.exportDrawer.hidden = true;
  });

  el.toggleAllClips.addEventListener('click', () => {
    const entries = state.characterInfo?.clipEntries || [];
    const allSelected = entries.every((e) => state.exportClipSelection.has(e.name));
    state.exportClipSelection.clear();
    if (!allSelected) entries.forEach((e) => state.exportClipSelection.add(e.name));
    renderAnimationStrip();
  });

  el.exportBtn.addEventListener('click', async () => {
    if (!state.characterRoot || state.exporting) return;
    if (state.equipmentSource && (!state.equipmentRig || state.rigDirty)) {
      generateRig(false);
    }
    clearPreviewDriver();

    state.exporting = true;
    refreshPipelineAndSteps();

    try {
      const selectedClips = (state.characterInfo?.clipEntries || [])
        .filter((e) => state.exportClipSelection.has(e.name))
        .map((e) => e.clip);

      const usePrebaked = !state.bakeDirty && state.bakedClips.size > 0 ? state.bakedClips : null;
      const { arrayBuffer, stats } = await exportCombinedAnimatedGlb({
        characterRoot: state.characterRoot,
        characterBindSnapshot: state.characterBindSnapshot,
        equipmentRig: state.equipmentRig,
        equipmentPieces: buildPiecesExportPayload(),
        selectedClips,
        prebakedClips: usePrebaked,
        motionParams: state.motion,
        activeSlot: state.selectedSlot,
        fps: Number(el.fpsSelect?.value) || 30,
        straps,
        onProgress: (msg) => {
          el.exportStatus.innerHTML = `<span class="cea-export-status__icon is-busy">…</span><span>${escapeHtml(msg)}</span>`;
        },
      });

      const baseChar = (state.characterFilename || 'character').replace(/\.[^.]+$/, '');
      const baseEquip = (state.equipmentFilename || 'equipped').replace(/\.[^.]+$/, '');
      const outName = `${baseChar}-${baseEquip}-animated.glb`;

      state.lastExportedBuffer = arrayBuffer;
      state.lastExportFilename = outName;
      el.verifyReimportBtn.disabled = false;
      el.previewExportedBtn.disabled = false;

      const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
      downloadBlob(blob, outName);

      // Run silent round-trip sanity check automatically
      const verified = await verifyExportedGlb(arrayBuffer);
      state.lastExportVerify = verified;

      el.verifyBox.hidden = false;
      el.verifyBox.innerHTML = `
        <strong>✓ Verified Combined GLB (${(stats.byteLength / 1024).toFixed(0)} KB)</strong><br/>
        Meshes: ${verified.meshCount} · Materials: ${verified.materialCount} · Bones: ${verified.totalBones} (${verified.equipBones} equip)<br/>
        Clips: ${verified.clipCount} · Baked Equip Tracks: ${verified.equipTrackCount} (${verified.animatedEquipTrackCount} active)
      `;

      showToast(`Exported ${outName} (${(stats.byteLength / 1024).toFixed(0)} KB)`);
    } catch (err) {
      console.error('[EquipmentAnimator] Export failed:', err);
      showToast(`Export failed: ${err.message}`, 4500);
    } finally {
      state.exporting = false;
      refreshPipelineAndSteps();
    }
  });

  el.verifyReimportBtn.addEventListener('click', async () => {
    if (!state.lastExportedBuffer) return;
    try {
      const verified = await verifyExportedGlb(state.lastExportedBuffer);
      state.lastExportVerify = verified;
      el.verifyBox.hidden = false;
      el.verifyBox.innerHTML = `
        <strong>✓ Round-Trip GLTFLoader Verified</strong><br/>
        Meshes: ${verified.meshCount} (${verified.skinnedMeshCount} skinned)<br/>
        Total Bones: ${verified.totalBones} (${verified.equipBones} equip)<br/>
        Animations: ${verified.clipCount} · Baked Tracks: ${verified.equipTrackCount}
      `;
      showToast('Round-trip GLB verification passed!');
    } catch (err) {
      showToast(`Verify failed: ${err.message}`, 4000);
    }
  });

  el.previewExportedBtn.addEventListener('click', async () => {
    if (!state.lastExportedBuffer) return;
    try {
      const verified = await verifyExportedGlb(state.lastExportedBuffer);
      removeEquipment({ removeAll: true });
      setCharacter({ scene: verified.scene, animations: verified.animations }, state.lastExportFilename || 'exported-combined.glb');
      showToast('Re-imported exported GLB into viewport! Play clips to inspect baked motion.');
    } catch (err) {
      showToast(`Re-import preview failed: ${err.message}`, 4000);
    }
  });

  // About Modal & Keyboard Shortcuts
  el.aboutBtn.addEventListener('click', () => { el.aboutModal.hidden = false; });
  el.closeAboutBtn.addEventListener('click', () => { el.aboutModal.hidden = true; });
  el.aboutModal.addEventListener('click', (e) => { if (e.target === el.aboutModal) el.aboutModal.hidden = true; });

  const onKeyDown = (e) => {
    const tag = (e.target?.tagName || '').toUpperCase();
    const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (e.key === 'Escape') {
      if (!el.aboutModal.hidden) el.aboutModal.hidden = true;
      else if (strapPicker.cancel()) return;
      else if (state.addPointMode) setAddPointMode(false);
      else if (state.objectSelected) setObjectSelected(false);
      else if (viewport.cleanView) setCleanView(false);
      else if (!el.handPopover.hidden) {
        el.handPopover.hidden = true;
        el.handMenuBtn.classList.remove('is-active');
      } else if (!el.vpPopover.hidden) {
        el.vpPopover.hidden = true;
        el.settingsBtn.classList.remove('is-active');
      }
      return;
    }
    if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'q' && state.socketGroup) setObjectSelected(!state.objectSelected, 'move');
    else if (k === 'w' && state.socketGroup) setGizmoMode('move');
    else if (k === 'e' && state.socketGroup) setGizmoMode('rotate');
    else if (k === 'r' && state.socketGroup) setGizmoMode('scale');
    else if (k === 'g') setGizmoMode('rig');
    else if (k === 'h') setCleanView(!viewport.cleanView);
  };
  window.addEventListener('keydown', onKeyDown);

  // Close viewport settings / hand popovers when clicking outside
  const onDocClick = (e) => {
    if (!el.vpPopover.hidden && !el.vpPopover.contains(e.target) && !el.settingsBtn.contains(e.target)) {
      el.vpPopover.hidden = true;
      el.settingsBtn.classList.remove('is-active');
    }
    if (!el.handPopover.hidden && !el.handPopover.contains(e.target) && !el.handMenuBtn.contains(e.target)) {
      el.handPopover.hidden = true;
      el.handMenuBtn.classList.remove('is-active');
    }
  };
  document.addEventListener('click', onDocClick);

  // Initial empty state render before async sample boot
  renderCharacterCard();
  renderEquipmentCard();
  refreshRigUI();
  syncPhysicsUI();
  setStep(2);

  // Load demo character (AssetBench Robot) + sample backpack GLB on user click (0 GLBs on initial page load)
  const posterOverlay = container.querySelector('#ceaPosterOverlay');
  const loadDemoBtn = container.querySelector('#ceaLoadDemoBtn');
  loadDemoBtn?.addEventListener('click', async () => {
    if (loadDemoBtn.disabled) return;
    loadDemoBtn.disabled = true;
    loadDemoBtn.textContent = 'Loading demo models…';
    try {
      const [charLoaded, equipLoaded] = await Promise.all([
        loadModelFromUrl(SAMPLE_CHARACTER_URL, SAMPLE_CHARACTER_NAME),
        loadModelFromUrl(SAMPLE_EQUIPMENT_URL, SAMPLE_EQUIPMENT_NAME),
      ]);
      if (state.disposed) return;
      if (posterOverlay) { posterOverlay.hidden = true; posterOverlay.style.display = 'none'; }
      setCharacter(charLoaded, SAMPLE_CHARACTER_NAME);
      state.rigMode = 'rigid'; // the bag keeps its shape; its straps get bones of their own below
      if (el.rigModeSelect) el.rigModeSelect.value = 'rigid';
      setEquipment(equipLoaded, SAMPLE_EQUIPMENT_NAME, { autoGenerate: true });
      state.attachmentTransform = samplePackFit(state.characterInfo.height);
      syncTransformInputsFromState();
      applyAttachmentTransform();
      // Default demo to Backpack + Straps physics with Body Collision ON so secondary motion is immediately visible
      state.motion.enabled = true;
      state.motion.mode = 'rigid';
      state.motion.equipmentPreset = 'backpack-straps';
      state.motion.preset = 'gravity';
      state.motion.gravity = 80;
      syncPhysicsUI();
      setStep(2);
      straps.autoRig();
      showRigMarkers(false); // the straps are the thing to look at here
      viewport.frameTarget(state.characterRoot, 2.35, 0.1, 1.3);
    } catch (err) {
      console.warn('[EquipmentAnimator] Could not load default samples:', err);
      loadDemoBtn.disabled = false;
      loadDemoBtn.textContent = '▶ Load Demo Robot & Backpack';
      refreshPipelineAndSteps();
    }
  });

  // Secondary Motion section
  viewport.scene.add(strapOverlay.group);
  viewport.extraOverlays.push(strapOverlay.group);
  container.querySelector('#ceaCleanBtn').addEventListener('click', () => setCleanView(!viewport.cleanView));
  strapPanel = createStrapPanel({
    system: straps,
    picker: strapPicker,
    overlay: strapOverlay,
    // Every chain in a piece of equipment may be a strap; on the character only bones named like one
    looksLoose: (b) => straps.ownerOf(b)?.equipment || LOOSE_BONES.test(b.name),
    onEdit: dropStaleBakes,
    onExportSettings(settings) {
      const base = (state.equipmentFilename || state.characterFilename || 'straps').replace(/\.[^.]+$/, '');
      downloadBlob(new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' }), `${base}-secondary-motion.json`);
    },
  });
  strapPanel.root.addEventListener('pickmode', (e) => {
    viewport.strapPicking = Boolean(e.detail);
    if (e.detail) {
      setCleanView(false);
      if (state.addPointMode) setAddPointMode(false);
      if (state.objectSelected) setObjectSelected(false);
    }
    viewport.renderer.domElement.style.cursor = e.detail ? 'crosshair' : 'grab';
  });
  container.querySelector('#ceaStrapsHost').replaceWith(strapPanel.root);

  // Expose lightweight debug/test hook for Playwright verification
  container.__ceaDebug = {
    straps,
    viewport,
    getState: () => ({
      activeStep: state.activeStep,
      inspectorTab: state.inspectorTab,
      characterFilename: state.characterFilename,
      equipmentFilename: state.equipmentFilename,
      pieceCount: state.pieces.length,
      activePieceIndex: state.activePieceIndex,
      boneCount: state.characterInfo?.boneCount ?? 0,
      clipCount: state.characterInfo?.clipEntries?.length ?? 0,
      rigPointsCount: state.rigPoints.length,
      equipBoneCount: state.equipmentRig?.bones?.length ?? 0,
      detectedChainCount: state.boneChains?.chains?.length ?? 0,
      rigMode: state.equipmentRig?.mode ?? null,
      gizmoMode: state.gizmoMode,
      objectSelected: state.objectSelected,
      selectedSlot: state.selectedSlot,
      attachmentTransform: { ...state.attachmentTransform },
      physicsEnabled: state.motion.enabled,
      physicsMode: state.motion.mode,
      equipmentPreset: state.motion.equipmentPreset,
      preset: state.motion.preset,
      gravity: state.motion.gravity,
      windStrength: state.motion.windStrength,
      maxDisplacement: state.motion.maxDisplacement,
      quality: state.motion.quality,
      substeps: state.motion.substeps,
      paused: state.motion.paused,
      activePreviewAction: state.activePreviewAction,
      bakedClipCount: state.bakedClips.size,
      previewBaked: state.previewBaked,
      bakeDirty: state.bakeDirty,
      bodyCollision: state.motion.bodyCollision,
      floorCollision: state.motion.floorCollision,
      equipCollision: state.motion.equipCollision,
      bodyCapsuleCount: state.bodyColliders?.capsules?.length ?? 0,
      equipProbeCount: state.equipProbes?.length ?? 0,
      contactsCount: state.simulator.lastContacts?.length ?? 0,
      lastExportVerify: state.lastExportVerify
        ? {
            ok: state.lastExportVerify.ok,
            meshCount: state.lastExportVerify.meshCount,
            skinnedMeshCount: state.lastExportVerify.skinnedMeshCount,
            materialCount: state.lastExportVerify.materialCount,
            totalBones: state.lastExportVerify.totalBones,
            equipBones: state.lastExportVerify.equipBones,
            clipCount: state.lastExportVerify.clipCount,
            equipTrackCount: state.lastExportVerify.equipTrackCount,
            animatedEquipTrackCount: state.lastExportVerify.animatedEquipTrackCount,
            hasNonZeroEquipMotion: state.lastExportVerify.hasNonZeroEquipMotion,
          }
        : null,
    }),
    addRigPointAt: (x, y, z) => {
      viewport.callbacks.onRigPointAdded?.(new THREE.Vector3(x, y, z));
    },
    getEquipmentScreenPos: () => {
      if (!state.equipmentRig?.container) return null;
      state.equipmentRig.container.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(state.equipmentRig.container);
      const c = box.getCenter(new THREE.Vector3());
      const ndc = c.clone().project(viewport.camera);
      const rect = viewport.renderer.domElement.getBoundingClientRect();
      return {
        x: rect.left + (ndc.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-ndc.y * 0.5 + 0.5) * rect.height,
        axis: viewport.transformControls.axis,
      };
    },
  };

  return () => {
    state.disposed = true;
    clearTimeout(toastTimer);
    clearTimeout(combinedThumbTimer);
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('click', onDocClick);
    if (state.mixer) state.mixer.stopAllAction();
    if (state.characterRoot) disposeObject3D(state.characterRoot);
    for (const p of state.pieces) {
      if (p.equipmentSource) disposeObject3D(p.equipmentSource);
      if (p.equipmentRig?.container) disposeObject3D(p.equipmentRig.container);
    }
    if (!state.pieces.length) {
      if (state.equipmentSource) disposeObject3D(state.equipmentSource);
      if (state.equipmentRig?.container) disposeObject3D(state.equipmentRig.container);
    }
    strapOverlay.dispose();
    viewport.dispose();
    thumbRenderer.dispose();
    stylesheets.forEach((link) => link.remove());
  };
}
