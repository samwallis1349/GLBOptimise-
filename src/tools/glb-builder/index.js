import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import stylesUrl from './glb-builder.css?url';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import { GLBBuilderPage } from './GLBBuilderPage.js';
import { ARRANGER_CONFIG, STARTER_SCENE } from './config.js';
import { createDecalAsset, getDecalSpec } from './arranger/decals.js';
import { ArrangerViewer } from './arranger/ArrangerViewer.js';
import { worldBox } from './arranger/bounds.js';
import { adaptClip, disposeAsset, groupFiles, loadAsset, loadClipsFromFiles, renderThumbnails } from './arranger/library.js';
import { disposeGroundTextures, getGroundTexture, loadCustomGroundTexture } from './arranger/groundTextures.js';
import { exportInstances } from './arranger/exportScene.js';
import { cloneWalkConfig, computeWalkPreviewPoints, measureAnimationStride, summarizeWalk } from './arranger/walkTravel.js';
import { buildCharacterSceneClip, cloneSceneAnim, computeFaceYaw, computeWalkToTargetPoint } from './arranger/sceneTimeline.js';
import { PhysicsSimulator } from './arranger/physicsSim.js';
import { checkCharacter, formatMetres, identifyAssets, openReadinessDialog, readinessBadge, suggestScale } from './arranger/aiAssist.js';
import { reposeCharacter } from '../../shared/glb/characterReadiness.ts';
import { icon } from './arranger/icons.js';
import { downloadBlob } from '../../shared/utils/download.js';

/**
 * GLB Builder, Merger & Animator — the Asset Arranger.
 *
 * Source assets (library) and scene instances are kept apart: an asset is
 * parsed once; every instance is a SkeletonUtils clone wrapped in its own
 * Group, whose transform is the one the UI edits and the exporter writes.
 */

const DRAG_TYPE = 'text/x-assetbench-asset';
const R2D = THREE.MathUtils.RAD2DEG;
const D2R = THREE.MathUtils.DEG2RAD;

let s; // session state
let el = {};
let viewer;
let physics;
let styleLinks = [];
let cleanupFns = [];

export function mount(container) {
  styleLinks = [studioWorkbenchCssUrl, stylesUrl].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return link;
  });
  container.innerHTML = '';
  container.appendChild(GLBBuilderPage());

  s = {
    assets: [],
    instances: [],
    selection: [], // instance ids, primary last
    nextInstanceId: 1,
    filter: 'all',
    assetSearch: '',
    sceneSearch: '',
    mode: 'move',
    scaleLock: true,
    arrangeAxis: 'x',
    format: 'glb',
    planeSize: ARRANGER_CONFIG.defaultPlaneSize,
    nextDecalAssetId: 10000,
    decalCount: 0,
    groundId: 'dust',
    customTexture: null,
    history: [],
    historyIndex: -1,
    dupMemory: null,
    lastOffset: null,
    gizmoStart: null,
    animExpanded: false,
    physExpanded: false,
    animTab: 'actions',
    renamingId: null,
    draggingAssetId: null,
    busy: 0,
    scenePlaying: false,
    sceneTime: 0,
    sceneDuration: 0,
  };

  cacheElements();
  viewer = new ArrangerViewer(el.canvas, {
    onPick: handlePick,
    onWalkPoint: handleWalkPoint,
    onFrame: handleSceneFrame,
    onGizmoStart: handleGizmoStart,
    onGizmoChange: handleGizmoChange,
    onGizmoEnd: () => { s.gizmoStart = null; commit(); },
  });
  physics = new PhysicsSimulator(viewer);
  applyGround();
  wireEvents();
  setMode('move');
  setPlaneSizeValue(s.planeSize);
  commit();
  renderAll();
  // Open with the starter scene (skip if arriving via ?model= handoff).
  if (!new URLSearchParams(location.search).get('model')) {
    const sessionRef = s;
    queueMicrotask(async () => {
      if (s !== sessionRef || s.instances.length) return;
      await placeStarterScene(sessionRef);
    });
  }
  return unmount;
}

function unmount() {
  cleanupFns.forEach((fn) => fn());
  cleanupFns = [];
  for (const instance of s.instances) stopMixer(instance);
  for (const asset of s.assets) disposeAsset(asset);
  s.customTexture?.dispose();
  physics?.dispose();
  physics = null;
  viewer?.dispose();
  disposeGroundTextures();
  styleLinks.forEach((l) => l.remove());
  styleLinks = [];
  viewer = null;
}

function cacheElements() {
  const app = document.getElementById('aa-app');
  const q = (selector) => app.querySelector(selector);
  const qa = (selector) => [...app.querySelectorAll(selector)];
  const id = (name) => document.getElementById(`aa-${name}`);
  el = {
    app, canvas: id('canvas'), viewport: id('viewport'), library: id('library'),
    file: id('file'), drop: id('drop'), aiTidy: id('ai-tidy'), decals: id('decals'), addAssets: id('add-assets'), assetCount: id('asset-count'),
    assetSearch: id('asset-search'), assets: id('assets'), assetsEmpty: id('assets-empty'),
    outliner: id('outliner'), instanceCount: id('instance-count'), sceneSearch: id('scene-search'),
    selectAll: id('select-all'), clearScene: id('clear-scene'),
    transformTarget: id('transform-target'), snapFloor: id('snap-floor'), scaleLockBtn: id('scale-lock'),
    anim: id('anim'), animToggle: id('anim-toggle'), animBody: id('anim-body'), animCount: id('anim-count'),
    animSummary: id('anim-summary'), animClip: id('anim-clip'), addClip: id('add-clip'), clipFile: id('clip-file'),
    animPlay: id('anim-play'), animRestart: id('anim-restart'), animSpeed: id('anim-speed'),
    panelActions: id('panel-actions'), panelWalk: id('panel-walk'),
    tabActionsBadge: id('tab-actions-badge'), tabWalkBadge: id('tab-walk-badge'),
    storyWalkLink: id('story-walk-link'), storyWalkText: id('story-walk-text'),
    scenebar: id('scenebar'), scenePlay: id('scene-play'), sceneReset: id('scene-reset'), sceneScrub: id('scene-scrub'), sceneTime: id('scene-time'),
    scClipSep: id('sc-clip-sep'), scClip: id('sc-clip'),
    endPills: id('end-pills'), startDelay: id('start-delay'), delayNow: id('delay-now'),
    targetRow: id('target-row'), targetSelect: id('target-select'), faceTarget: id('face-target'), walkToTarget: id('walk-to-target'),
    addStep: id('add-step'), stepsList: id('steps-list'),
    walkOpts: id('walk-opts'), walkModes: id('walk-modes'), walkDist: id('walk-dist'), walkDistSlider: id('walk-dist-slider'), walkDistWrap: id('walk-dist-wrap'),
    walkPace: id('walk-pace'), walkPaceVal: id('walk-pace-val'), walkPaceAuto: id('walk-pace-auto'),
    walkFwdPills: id('walk-fwd-pills'), walkDrift: id('walk-drift'), walkSeam: id('walk-seam'), walkMeta: id('walk-meta'),
    walkPill: id('walk-pill'), walkDraw: id('walk-draw'), walkWpSection: id('walk-wp-section'),
    walkWpUndo: id('walk-wp-undo'), walkWpClear: id('walk-wp-clear'), walkLoop: id('walk-loop'),
    walkbar: id('walkbar'), walkbarLabel: id('walkbar-label'), walkbarInfo: id('walkbar-info'),
    wbUndo: id('wb-undo'), wbLoop: id('wb-loop'), wbClear: id('wb-clear'), wbPlay: id('wb-play'), wbDone: id('wb-done'),
    groundTexture: id('ground-texture'), addDecal: id('add-decal'), uploadTexture: id('upload-texture'), textureFile: id('texture-file'),
    planeDown: id('plane-down'), planeUp: id('plane-up'), planePlus5: id('plane-plus5'), planeSize: id('plane-size'), planePreview: id('plane-preview'),
    gridVisible: id('grid-visible'), groundVisible: id('ground-visible'), gridToggle: id('grid-toggle'),
    gap: id('gap'), arrangeMeta: id('arrange-meta'), includeGround: id('include-ground'),
    downloadSelected: id('download-selected'), exportScene: id('export-scene'), selectedMeta: id('selected-meta'), sceneMeta: id('scene-meta'),
    headerExport: id('header-export'), headerStatus: id('header-status'),
    exportPanel: id('export'), undo: id('undo'), redo: id('redo'), settingsBtn: id('settings-btn'), settings: id('settings'),
    snapMove: id('snap-move'), snapRotate: id('snap-rotate'), shadows: id('shadows'),
    dropOverlay: id('drop-overlay'), dropLabel: id('drop-label'), hint: id('hint'), busy: id('busy'), busyLabel: id('busy-label'),
    toasts: id('toasts'),
    dropQuick: id('drop-quick'),
    physSection: id('physics'), physToggle: id('phys-toggle'), physBody: id('phys-body'),
    physCount: id('phys-count'), physSummary: id('phys-summary'),
    physDrop: id('phys-drop'), physStack: id('phys-stack'), physReset: id('phys-reset'),
    physKeepRow: id('phys-keep-row'), physKeep: id('phys-keep'), physStatus: id('phys-status'),
    physShape: id('phys-shape'), physWire: id('phys-wire'),
    physBounce: id('phys-bounce'), physBounceVal: id('phys-bounce-val'),
    physGrav: id('phys-grav'), physGravVal: id('phys-grav-val'),
    fields: qa('.aa-transform input[data-field]'),
    q,
    qa,
  };
}

function on(target, type, handler, options) {
  target.addEventListener(type, handler, options);
  cleanupFns.push(() => target.removeEventListener(type, handler, options));
}

// ---------------------------------------------------------------- events

function wireEvents() {
  const pick = () => el.file.click();
  on(el.drop, 'click', pick);
  try { el.aiTidy.checked = localStorage.getItem('aa_ai_tidy') !== 'off'; } catch { /* storage off */ }
  on(el.aiTidy, 'change', () => {
    try { localStorage.setItem('aa_ai_tidy', el.aiTidy.checked ? 'on' : 'off'); } catch { /* storage off */ }
  });
  on(el.addAssets, 'click', pick);
  // Newly uploaded models (including the Runestone Guardian sample) go straight onto the stage so visitors see them immediately.
  on(el.file, 'change', () => { importFiles([...el.file.files], { place: true, isSample: !!el.file.dataset.abSample }); el.file.value = ''; });

  // Library panel accepts file drops anywhere.
  on(el.library, 'dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    el.drop.classList.add('is-dragging');
  });
  on(el.library, 'dragleave', (event) => { if (!el.library.contains(event.relatedTarget)) el.drop.classList.remove('is-dragging'); });
  on(el.library, 'drop', (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    el.drop.classList.remove('is-dragging');
    importFiles([...event.dataTransfer.files], { place: true });
  });

  // Floor decals: click any decal card in the sidebar to drop it cleanly onto the floor.
  if (el.decals) {
    on(el.decals, 'click', (event) => {
      const button = event.target.closest('[data-decal]');
      if (button) placeFloorDecal(button.dataset.decal);
    });
  }
  on(el.assetSearch, 'input', () => { s.assetSearch = el.assetSearch.value.trim().toLowerCase(); renderLibrary(); });
  el.qa('.aa-filter').forEach((button) => on(button, 'click', () => {
    s.filter = button.dataset.filter;
    el.qa('.aa-filter').forEach((b) => b.classList.toggle('is-active', b === button));
    renderLibrary();
  }));

  on(el.assets, 'click', (event) => {
    const card = event.target.closest('[data-asset]');
    if (!card) return;
    const asset = s.assets.find((a) => a.id === Number(card.dataset.asset));
    if (!asset) return;
    if (event.target.closest('[data-add]')) addInstance(asset);
    else if (event.target.closest('[data-remove]')) removeAsset(asset);
    else if (event.target.closest('[data-ready]')) openReadiness(asset);
    else if (event.target.closest('[data-ai-undo]')) undoAssetAi(asset);
  });
  on(el.assets, 'dblclick', (event) => {
    const card = event.target.closest('[data-asset]');
    const asset = card && s.assets.find((a) => a.id === Number(card.dataset.asset));
    if (asset) addInstance(asset);
  });
  on(el.assets, 'dragstart', (event) => {
    const card = event.target.closest('[data-asset]');
    if (!card) return;
    s.draggingAssetId = Number(card.dataset.asset);
    event.dataTransfer.setData(DRAG_TYPE, card.dataset.asset);
    event.dataTransfer.effectAllowed = 'copy';
  });
  on(el.assets, 'dragend', () => { s.draggingAssetId = null; hideDropOverlay(); });

  // Viewport drops: library cards place instances; files add animations or import.
  on(el.viewport, 'dragover', (event) => {
    const types = event.dataTransfer.types;
    if (!types.includes(DRAG_TYPE) && !types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    showDropOverlay(types.includes(DRAG_TYPE) ? 'asset' : 'files');
  });
  on(el.viewport, 'dragleave', (event) => { if (!el.viewport.contains(event.relatedTarget)) hideDropOverlay(); });
  on(el.viewport, 'drop', (event) => {
    event.preventDefault();
    hideDropOverlay();
    const dropPoint = viewer.groundPoint(event.clientX, event.clientY);
    const assetId = Number(event.dataTransfer.getData(DRAG_TYPE));
    if (assetId) {
      const asset = s.assets.find((a) => a.id === assetId);
      if (asset) addInstance(asset, dropPoint);
    } else if (event.dataTransfer.files.length) {
      handleViewportFiles([...event.dataTransfer.files], dropPoint);
    }
  });

  el.qa('[data-mode]').forEach((button) => on(button, 'click', () => setMode(button.dataset.mode)));
  el.qa('[data-action]').forEach((button) => on(button, 'click', () => runAction(button.dataset.action)));
  el.qa('[data-view]').forEach((button) => on(button, 'click', () => {
    el.qa('[data-view]').forEach((b) => b.classList.toggle('is-active', b === button));
    viewer.setView(button.dataset.view);
  }));
  on(el.q('#aa-frame-selected'), 'click', frameSelected);
  on(el.q('#aa-frame-all'), 'click', () => viewer.frameObjects(s.instances.filter((i) => i.object.visible).map((i) => i.object)));
  on(el.gridToggle, 'click', () => setGridVisible(!viewer.gridVisible));

  // Numeric transform fields: live on input, one undo step on change.
  for (const field of el.fields) {
    on(field, 'input', () => applyField(field));
    on(field, 'change', () => { applyField(field); commit(); updateTransformPanel(); });
  }
  on(el.snapFloor, 'click', () => runAction('snap-floor'));
  on(el.scaleLockBtn, 'click', () => {
    s.scaleLock = !s.scaleLock;
    el.scaleLockBtn.classList.toggle('is-on', s.scaleLock);
    el.scaleLockBtn.setAttribute('aria-pressed', String(s.scaleLock));
    el.scaleLockBtn.innerHTML = icon(s.scaleLock ? 'link' : 'unlink');
  });

  // Outliner
  on(el.selectAll, 'click', selectAllVisible);
  on(el.clearScene, 'click', () => {
    if (!s.instances.length) return;
    el.settings.hidden = true;
    el.settingsBtn.setAttribute('aria-expanded', 'false');
    deleteInstances(s.instances.map((i) => i.id));
    toast('Scene cleared — press Ctrl+Z to undo.');
  });
  on(el.sceneSearch, 'input', () => { s.sceneSearch = el.sceneSearch.value.trim().toLowerCase(); renderOutliner(); });
  on(el.outliner, 'click', (event) => {
    const row = event.target.closest('[data-instance]');
    if (!row || event.target.closest('input')) return;
    const instance = getInstance(Number(row.dataset.instance));
    if (!instance) return;
    if (event.target.closest('[data-eye]')) { toggleVisibility(instance); return; }
    if (event.target.closest('[data-del]')) { deleteInstances([instance.id]); return; }
    if (event.target.closest('[data-rename]')) { startRename(instance.id); return; }
    selectInstance(instance.id, { additive: event.shiftKey || event.ctrlKey || event.metaKey });
  });
  on(el.outliner, 'dblclick', (event) => {
    const row = event.target.closest('[data-instance]');
    if (row && !event.target.closest('button')) startRename(Number(row.dataset.instance));
  });

  // Animations
  on(el.animToggle, 'click', () => { s.animExpanded = !s.animExpanded; updateAnimPanel(); });
  on(el.addClip, 'click', () => {
    const instance = primary();
    if (!instance) { toast('Select a rigged model first.'); return; }
    el.clipFile.click();
  });
  on(el.clipFile, 'change', () => {
    const files = [...el.clipFile.files];
    el.clipFile.value = '';
    if (files.length) attachClipsToSelected(files);
  });
  on(el.anim, 'dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    const instance = primary();
    if (!instance || !(instance.source.skinned || instance.source.clips.length)) return;
    event.preventDefault();
    el.anim.classList.add('is-clip-drop');
  });
  on(el.anim, 'dragleave', (event) => { if (!el.anim.contains(event.relatedTarget)) el.anim.classList.remove('is-clip-drop'); });
  on(el.anim, 'drop', (event) => {
    el.anim.classList.remove('is-clip-drop');
    if (!event.dataTransfer.files.length) return;
    const instance = primary();
    if (!instance || !(instance.source.skinned || instance.source.clips.length)) return;
    event.preventDefault();
    attachClipsToSelected([...event.dataTransfer.files]);
  });
  const selectMainClip = (clipIndex) => {
    const instance = primary();
    if (!instance) return;
    const wasPlaying = instance.playing;
    stopMixer(instance);
    instance.clipIndex = Number(clipIndex) || 0;
    if (wasPlaying) playAnimation(instance);
    commit();
    updateAnimPanel();
  };
  on(el.animClip, 'change', () => selectMainClip(el.animClip.value));
  on(el.scClip, 'change', () => selectMainClip(el.scClip.value));
  on(el.animPlay, 'click', () => {
    const inst = primary();
    if (!inst) return;
    if (inst.playing) pauseAnimation(inst);
    else playAnimation(inst);
  });
  on(el.animRestart, 'click', () => primary() && restartAnimation(primary()));
  el.qa('[data-anim-tab]').forEach((btn) => on(btn, 'click', () => setAnimTab(btn.dataset.animTab)));
  on(el.storyWalkLink, 'click', () => {
    setAnimTab('walk');
    const inst = primary();
    if (inst && inst.walk.mode === 'off') {
      setWalkMode('waypoints');
    }
  });
  on(el.animSpeed, 'change', () => {
    const instance = primary();
    if (!instance) return;
    instance.speed = Number(el.animSpeed.value);
    if (instance.action) instance.action.timeScale = instance.speed;
    commit();
    updateSceneBar();
  });

  // Scene Bar (Play All / Reset / Scrub) & Per-Character Scene Actions
  on(el.scenePlay, 'click', () => {
    if (s.scenePlaying) pauseScenePlayback();
    else playSceneAll();
  });
  on(el.sceneReset, 'click', () => resetScenePlayback());
  on(el.sceneScrub, 'input', () => scrubSceneTo(Number(el.sceneScrub.value) || 0));

  el.endPills?.querySelectorAll('[data-end]').forEach((btn) => on(btn, 'click', () => {
    const instance = primary();
    if (!instance) return;
    const wasPlaying = instance.playing;
    stopMixer(instance);
    instance.sceneAnim.endMode = btn.dataset.end;
    instance.loop = instance.sceneAnim.endMode === 'loop';
    if (wasPlaying) playAnimation(instance);
    commit();
    updateAnimPanel();
  }));
  on(el.startDelay, 'change', () => {
    const instance = primary();
    if (!instance) return;
    stopMixer(instance);
    instance.sceneAnim.startDelay = Math.max(0, Math.min(60, Number(el.startDelay.value) || 0));
    commit();
    updateAnimPanel();
  });
  on(el.delayNow, 'click', () => {
    const instance = primary();
    if (!instance) return;
    stopMixer(instance);
    instance.sceneAnim.startDelay = Number(s.sceneTime.toFixed(2));
    toast(`${instance.name} now starts at ${instance.sceneAnim.startDelay.toFixed(1)}s`);
    commit();
    updateAnimPanel();
  });
  on(el.faceTarget, 'click', () => {
    const instance = primary();
    const tgt = getInstance(Number(el.targetSelect.value));
    if (!instance || !tgt || tgt === instance) return;
    stopMixer(instance);
    const tgtPos = tgt.walkAnchor ? tgt.walkAnchor.position : tgt.object.position;
    const yaw = computeFaceYaw(instance.object.position, tgtPos, instance.walk?.forward || '+z');
    if (yaw != null) {
      instance.object.rotation.y = yaw;
      viewer.refreshSelectionBoxes();
      refreshWalkPath();
      updateTransformPanel();
      commit();
      toast(`${instance.name} is now facing ${tgt.name}`);
    }
  });
  on(el.walkToTarget, 'click', () => {
    const instance = primary();
    const tgt = getInstance(Number(el.targetSelect.value));
    if (!instance || !tgt || tgt === instance) return;
    stopMixer(instance);
    const tgtPos = tgt.walkAnchor ? tgt.walkAnchor.position : tgt.object.position;
    const yaw = computeFaceYaw(instance.object.position, tgtPos, instance.walk?.forward || '+z');
    if (yaw != null) instance.object.rotation.y = yaw;
    const moverSize = worldBox(instance.object, false).getSize(new THREE.Vector3());
    const tgtSize = worldBox(tgt.object, false).getSize(new THREE.Vector3());
    const stopGap = THREE.MathUtils.clamp((Math.max(moverSize.x, moverSize.z) + Math.max(tgtSize.x, tgtSize.z)) * 0.55, 0.45, 2.2);
    const stopPt = computeWalkToTargetPoint(instance.object.position, tgtPos, stopGap);
    if (!stopPt) {
      toast(`${instance.name} is already right next to ${tgt.name}.`);
      return;
    }
    instance.walk.mode = 'waypoints';
    instance.walk.closeLoop = false;
    instance.walk.waypoints = [stopPt];
    viewer.refreshSelectionBoxes();
    updateTransformPanel();
    updateAnimPanel();
    renderOutliner();
    commit();
    toast(`${instance.name} will walk up to ${tgt.name} — press Space or Play Scene to preview.`);
  });
  on(el.addStep, 'click', () => {
    const instance = primary();
    if (!instance || !instance.source.clips.length) return;
    stopMixer(instance);
    const clips = instance.source.clips;
    // Smart default: pick a different clip than Step 1 if one exists (e.g. Die / Attack / Idle)
    const nextIdx = clips.length > 1 ? (instance.clipIndex + instance.sceneAnim.steps.length + 1) % clips.length : instance.clipIndex;
    instance.sceneAnim.steps.push({ clipIndex: nextIdx, wait: 0 });
    commit();
    updateAnimPanel();
  });
  on(el.stepsList, 'change', (event) => {
    const instance = primary();
    if (!instance) return;
    const row = event.target.closest('[data-step-idx]');
    if (!row) return;
    const idx = Number(row.dataset.stepIdx);
    const st = instance.sceneAnim.steps[idx];
    if (!st) return;
    stopMixer(instance);
    if (event.target.matches('[data-step-clip]')) st.clipIndex = Number(event.target.value) || 0;
    else if (event.target.matches('[data-step-wait]')) st.wait = Math.max(0, Math.min(30, Number(event.target.value) || 0));
    commit();
    updateAnimPanel();
  });
  on(el.stepsList, 'click', (event) => {
    const del = event.target.closest('[data-step-del]');
    const instance = primary();
    if (!del || !instance) return;
    stopMixer(instance);
    instance.sceneAnim.steps.splice(Number(del.dataset.stepDel), 1);
    commit();
    updateAnimPanel();
  });

  // Walk Travel (extend any uploaded walk clip beyond its original frames; speed auto-matched to animation)
  const setWalkMode = (mode) => {
    const instance = primary();
    if (!instance || !instance.source.clips.length) return;
    const wasPlaying = instance.playing;
    stopMixer(instance);
    instance.walk.mode = mode;
    if (mode === 'waypoints' && !instance.walk.waypoints.length) setMode('walkpath');
    else if (mode !== 'waypoints' && s.mode === 'walkpath') setMode('move');
    if (wasPlaying && mode !== 'waypoints') playAnimation(instance);
    commit();
    renderOutliner();
    updateAnimPanel();
  };
  el.walkModes?.querySelectorAll('[data-walk-mode]').forEach((btn) => on(btn, 'click', () => setWalkMode(btn.dataset.walkMode)));
  el.walkFwdPills?.querySelectorAll('[data-fwd]').forEach((btn) => on(btn, 'click', () => {
    const instance = primary();
    if (!instance) return;
    const wasPlaying = instance.playing;
    stopMixer(instance);
    instance.walk.forward = btn.dataset.fwd;
    if (wasPlaying) playAnimation(instance);
    commit();
    updateAnimPanel();
  }));
  const onWalkOptToggle = () => {
    const instance = primary();
    if (!instance) return;
    const wasPlaying = instance.playing;
    stopMixer(instance);
    instance.walk.closeLoop = el.walkLoop.checked;
    instance.walk.stripDrift = el.walkDrift.checked;
    instance.walk.blendSeam = el.walkSeam.checked;
    if (wasPlaying) playAnimation(instance);
    commit();
    updateAnimPanel();
  };
  for (const ctrl of [el.walkLoop, el.walkDrift, el.walkSeam]) {
    on(ctrl, 'change', onWalkOptToggle);
  }
  const setWalkDist = (val, { commitChange = false } = {}) => {
    const instance = primary();
    if (!instance) return;
    const dist = Math.max(0.5, Math.min(100, Number(val) || 6));
    if (instance.walkAnchor) stopMixer(instance);
    instance.walk.distance = dist;
    if (el.walkDist) el.walkDist.value = String(dist);
    if (el.walkDistSlider) el.walkDistSlider.value = String(Math.min(25, dist));
    refreshWalkPath();
    updateWalkMeta(instance);
    updateSceneBar();
    if (commitChange) commit();
  };
  on(el.walkDist, 'input', () => setWalkDist(el.walkDist.value));
  on(el.walkDist, 'change', () => setWalkDist(el.walkDist.value, { commitChange: true }));
  on(el.walkDistSlider, 'input', () => setWalkDist(el.walkDistSlider.value));
  on(el.walkDistSlider, 'change', () => setWalkDist(el.walkDistSlider.value, { commitChange: true }));
  const applyWalkPace = (scale, { commitChange = false } = {}) => {
    const instance = primary();
    if (!instance) return;
    const clamped = THREE.MathUtils.clamp(Number(scale) || 1, 0.25, 2.5);
    instance.walk.strideScale = Number(clamped.toFixed(2));
    const wasPlaying = instance.playing;
    const progress = wasPlaying && instance.action && instance.walkClip?.duration
      ? (instance.action.time / instance.walkClip.duration) % 1
      : null;
    if (wasPlaying) {
      stopMixer(instance);
      playAnimation(instance);
      if (progress != null && instance.walkClip?.duration && instance.mixer) {
        instance.mixer.setTime(progress * instance.walkClip.duration);
      }
    } else if (instance.walkAnchor) {
      stopMixer(instance);
    }
    updateWalkMeta(instance);
    updateSceneBar();
    if (commitChange) commit();
  };
  on(el.walkPace, 'input', () => applyWalkPace(el.walkPace.value));
  on(el.walkPace, 'change', () => applyWalkPace(el.walkPace.value, { commitChange: true }));
  on(el.walkPaceAuto, 'click', () => {
    el.walkPace.value = '1';
    applyWalkPace(1, { commitChange: true });
  });
  const toggleWalkDraw = () => {
    if (s.mode === 'walkpath') {
      setMode('move');
    } else {
      setMode('walkpath');
    }
    updateAnimPanel();
  };
  on(el.walkDraw, 'click', toggleWalkDraw);
  const undoWaypoint = () => {
    const instance = primary();
    if (!instance || !instance.walk.waypoints.length) return;
    stopMixer(instance);
    instance.walk.waypoints.pop();
    commit();
    renderOutliner();
    updateAnimPanel();
  };
  const clearWaypoints = () => {
    const instance = primary();
    if (!instance) return;
    stopMixer(instance);
    instance.walk.waypoints = [];
    commit();
    renderOutliner();
    updateAnimPanel();
  };
  on(el.walkWpUndo, 'click', undoWaypoint);
  on(el.wbUndo, 'click', undoWaypoint);
  on(el.walkWpClear, 'click', clearWaypoints);
  on(el.wbClear, 'click', clearWaypoints);
  on(el.wbLoop, 'click', () => {
    const instance = primary();
    if (!instance) return;
    stopMixer(instance);
    instance.walk.closeLoop = !instance.walk.closeLoop;
    commit();
    updateAnimPanel();
  });
  on(el.wbPlay, 'click', () => {
    const instance = primary();
    if (!instance || !instance.walk.waypoints.length) return;
    setMode('move');
    playAnimation(instance);
  });
  on(el.wbDone, 'click', () => { setMode('move'); updateAnimPanel(); });

  // Ground
  on(el.groundTexture, 'change', () => {
    if (el.groundTexture.value === 'custom' && !s.customTexture) { el.textureFile.click(); return; }
    s.groundId = el.groundTexture.value;
    applyGround();
  });
  on(el.uploadTexture, 'click', () => el.textureFile.click());
  on(el.textureFile, 'change', async () => {
    const file = el.textureFile.files[0];
    el.textureFile.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast('Use a PNG, JPG or WebP texture.', 'error'); return; }
    try {
      const texture = await loadCustomGroundTexture(file);
      s.customTexture?.dispose();
      s.customTexture = texture;
      s.groundId = 'custom';
      el.groundTexture.querySelector('option[value="custom"]').disabled = false;
      applyGround();
      toast(`Ground texture set to ${file.name}`);
    } catch (error) {
      console.error('[Arranger] texture', error);
      toast('That image could not be read.', 'error');
    }
  });
  if (el.addDecal) {
    on(el.addDecal, 'change', () => {
      const decalId = el.addDecal.value;
      if (decalId) {
        placeFloorDecal(decalId);
        el.addDecal.value = '';
      }
    });
  }
  on(el.planeDown, 'click', () => stepPlane(-1));
  on(el.planeUp, 'click', () => stepPlane(1));
  if (el.planePlus5) on(el.planePlus5, 'click', () => addFloorTiles(ARRANGER_CONFIG.floorTileStep));
  on(el.gridVisible, 'change', () => setGridVisible(el.gridVisible.checked));
  on(el.groundVisible, 'change', () => viewer.setGroundVisible(el.groundVisible.checked));

  // Arrange
  el.qa('[data-arrange-axis]').forEach((button) => on(button, 'click', () => {
    s.arrangeAxis = button.dataset.arrangeAxis;
    el.qa('[data-arrange-axis]').forEach((b) => b.classList.toggle('is-active', b === button));
  }));

  // Export
  el.qa('[data-format]').forEach((button) => on(button, 'click', () => {
    if (button.disabled) return;
    s.format = button.dataset.format;
    el.qa('[data-format]').forEach((b) => b.classList.toggle('is-active', b === button));
  }));
  on(el.downloadSelected, 'click', () => exportSelection());
  on(el.exportScene, 'click', () => exportWholeScene());
  if (el.headerExport) on(el.headerExport, 'click', () => exportWholeScene());

  // Top bar
  on(el.undo, 'click', undo);
  on(el.redo, 'click', redo);
  el.qa('[data-tab]').forEach((button) => on(button, 'click', () => {
    if (button.dataset.tab === 'import') { el.file.click(); return; }
    if (button.dataset.tab === 'export') { flash(el.exportPanel); return; }
    if (button.dataset.tab === 'arrange') { flash(el.q('.aa-toolbar')); return; }
    if (button.dataset.tab === 'physics') {
      if (s.instances.some((i) => i.object.visible)) {
        s.physExpanded = true;
        updatePhysicsUi();
      }
      flash(el.physSection);
    }
  }));
  on(el.settingsBtn, 'click', (event) => {
    event.stopPropagation();
    el.settings.hidden = !el.settings.hidden;
    el.settingsBtn.setAttribute('aria-expanded', String(!el.settings.hidden));
  });
  on(document, 'click', (event) => {
    if (!el.settings.hidden && !el.settings.contains(event.target)) {
      el.settings.hidden = true;
      el.settingsBtn.setAttribute('aria-expanded', 'false');
    }
  });
  const applySnap = () => viewer.setSnap(Number(el.snapMove.value), Number(el.snapRotate.value));
  on(el.snapMove, 'change', applySnap);
  on(el.snapRotate, 'change', applySnap);
  on(el.shadows, 'change', () => {
    viewer.renderer.shadowMap.enabled = el.shadows.checked;
    viewer.scene.traverse((node) => { if (node.material) [node.material].flat().forEach((m) => { m.needsUpdate = true; }); });
    viewer.invalidate();
  });

  // Physics Drop, Stack & Collision Testing (Rapier WASM)
  on(el.physToggle, 'click', () => {
    if (el.physToggle.disabled) return;
    s.physExpanded = !s.physExpanded;
    updatePhysicsUi();
    if (s.physExpanded) el.physSection?.scrollIntoView({ block: 'nearest' });
  });
  on(el.dropQuick, 'click', () => {
    s.physExpanded = true;
    runPhysicsDrop();
    el.physSection?.scrollIntoView({ block: 'nearest' });
  });
  on(el.physDrop, 'click', runPhysicsDrop);
  on(el.physStack, 'click', stackVisibleObjects);
  on(el.physReset, 'click', resetPhysicsDrop);
  on(el.physKeep, 'click', keepPhysicsPose);
  on(el.physShape, 'change', () => {
    physics?.setOptions({ shape: el.physShape.value });
    if (physics?.options.showColliders && !physics.running) physics.refreshWireframes(s.instances);
    updatePhysicsUi();
  });
  on(el.physWire, 'change', () => {
    const show = el.physWire.checked;
    physics?.setOptions({ showColliders: show });
    if (show && !physics?.running) physics?.refreshWireframes(s.instances);
    updatePhysicsUi();
  });
  on(el.physBounce, 'input', () => {
    const v = Number(el.physBounce.value);
    el.physBounceVal.textContent = v.toFixed(2);
    physics?.setOptions({ restitution: v });
  });
  on(el.physGrav, 'input', () => {
    const v = Number(el.physGrav.value);
    el.physGravVal.textContent = `${v.toFixed(1)} m/s²`;
    physics?.setOptions({ gravity: v });
  });

  on(window, 'keydown', handleKey);
}

function handleKey(event) {
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))) return;
  if (!el.app?.isConnected) return;
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (mod && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
  if (mod && key === 'y') { event.preventDefault(); redo(); return; }
  if (mod && key === 'd') { event.preventDefault(); runAction('duplicate'); return; }
  if (mod && key === 'a') { event.preventDefault(); selectAllVisible(); return; }
  if (mod || event.altKey) return;
  if (event.code === 'Space') {
    const hasAnim = s.instances.some((i) => i.object.visible && i.source.clips.length);
    if (hasAnim) {
      event.preventDefault();
      if (s.scenePlaying) pauseScenePlayback();
      else playSceneAll();
    }
    return;
  }
  if (key === 'w') setMode('move');
  else if (key === 'e') setMode('rotate');
  else if (key === 'r') setMode('scale');
  else if (key === 'p') setMode(s.mode === 'walkpath' ? 'move' : 'walkpath');
  else if (key === 'q') setMode('select');
  else if (key === 'f') frameSelected();
  else if (key === 'escape') { if (s.mode === 'walkpath') setMode('move'); else setSelection([]); }
  else if (key === 'delete' || key === 'backspace') { if (s.selection.length) { event.preventDefault(); runAction('delete'); } }
  else return;
}

// ---------------------------------------------------------------- library

/** The flat floor would cut through the outpost's dunes: hide it while the outpost is there, bring it back after. */
function syncStarterFloor() {
  const standing = s.instances.some((i) => i.source.isGround && i.object.visible);
  if (standing === Boolean(s.starterFloor)) return;
  s.starterFloor = standing;
  viewer.setGroundVisible(!standing);
  el.groundVisible.checked = !standing;
}

async function placeStarterScene(sessionRef) {
  try {
    const response = await fetch(STARTER_SCENE.url);
    if (!response.ok || s !== sessionRef) return;
    const blob = await response.blob();
    if (s !== sessionRef || s.instances.length) return; // they started building while it downloaded
    const file = new File([blob], STARTER_SCENE.filename, { type: 'model/gltf-binary' });
    await importFiles([file], { place: true, dropPoint: new THREE.Vector3(0, 0, 0), isSample: true });
    if (s !== sessionRef) return;
    const scene = s.instances.find((i) => i.source?.filename === STARTER_SCENE.filename);
    if (!scene) return;
    scene.name = STARTER_SCENE.name;
    setPlaneSizeValue(Math.max(s.planeSize, STARTER_SCENE.planeSize));
    scene.source.isGround = true; // models stand on it, and Drop lands them on it
    scene.object.position.set(0, 0, 0); // its yard is at height 0, with the dunes dipping below
    scene.object.updateMatrixWorld(true);
    setSelection([]);
    s.history[s.historyIndex] = snapshot(); // Undo goes back to this, not to where the import first put it
    viewer?.frameObjects([scene.object], 0.8);
    renderAll();
  } catch (error) {
    console.warn('[Arranger] starter scene skipped:', error);
  }
}

function placeFloorDecal(decalId) {
  const spec = getDecalSpec(decalId);
  if (!spec) return;
  let asset = s.assets.find((a) => a.isDecal && a.decalId === decalId);
  if (!asset) {
    if (s.assets.length >= ARRANGER_CONFIG.maxAssets) {
      toast(`The library holds ${ARRANGER_CONFIG.maxAssets} assets per session.`, 'error');
      return;
    }
    asset = createDecalAsset(decalId, s.nextDecalAssetId++);
    if (!asset) return;
    asset.counter = 0;
    s.assets.push(asset);
  }
  const idx = s.decalCount++;
  const ring = idx === 0 ? 0 : 1.8 + Math.floor((idx - 1) / 6) * 2.2;
  const angle = idx === 0 ? 0 : ((idx - 1) % 6) * (Math.PI / 3);
  const pos = new THREE.Vector3(
    idx === 0 ? 0 : Math.cos(angle) * ring,
    0,
    idx === 0 ? 0 : Math.sin(angle) * ring,
  );
  const instance = addInstance(asset, pos);
  if (instance) {
    instance.object.position.y = 0.012 + (idx % 12) * 0.002;
    viewer?.invalidate();
    renderAll();
  }
  toast(`${spec.name} decal placed — move, rotate or scale it on the floor.`);
}

async function importFiles(files, { place = false, dropPoint = null, isSample = false } = {}) {
  const { jobs, skipped } = groupFiles(files);
  if (!jobs.length) {
    toast(skipped.length ? 'Drop a .glb, .gltf, .fbx or .obj file (.mtl and textures can come along with it).' : 'No files to import.', 'error');
    return;
  }
  const room = ARRANGER_CONFIG.maxAssets - s.assets.length;
  if (room <= 0) { toast(`The library holds ${ARRANGER_CONFIG.maxAssets} assets per session.`, 'error'); return; }
  if (jobs.length > room) toast(`Only ${room} more asset${room === 1 ? '' : 's'} fit — the library holds ${ARRANGER_CONFIG.maxAssets}.`, 'error');
  const loaded = [];
  const reused = [];
  const wasEmpty = s.instances.length === 0;
  setBusy(true, 'Loading assets…');
  try {
    for (const [index, job] of jobs.slice(0, room).entries()) {
      const main = job[0];
      const existing = s.assets.find((a) => a.filename === main.name && a.size === main.size);
      if (existing) {
        if (place) reused.push(existing);
        else toast(`${main.name} is already in the library.`);
        continue;
      }
      setBusy(true, `Loading ${main.name} (${index + 1}/${Math.min(jobs.length, room)})`);
      try {
        const asset = await loadAsset(job);
        asset.counter = 0;
        s.assets.push(asset);
        loaded.push(asset);
        asset.notes?.forEach((note) => toast(`${main.name}: ${note.text}`));
      } catch (error) {
        console.error('[Arranger] load', error);
        if (error.message === 'NO_MESH_WITH_CLIPS') {
          const target = primary();
          if (target && (target.source.skinned || target.source.clips.length)) {
            await attachClipsToSelected(job);
          } else {
            toast(`${main.name} only contains animation — select a rigged model and click + Add Clip in Animation.`, 'error');
          }
        } else {
          toast(`${main.name} could not be loaded: ${error.message || 'unknown error'}`, 'error');
        }
      }
    }
    renderLibrary();
    if (loaded.length) {
      setBusy(true, 'Rendering thumbnails…');
      await renderThumbnails(loaded, () => renderLibrary());
      // 6: is each character rigged and in a T-pose? (a badge on its card if not)
      loaded.forEach((asset) => { asset.readiness = checkCharacter(asset); });
    }
  } finally {
    setBusy(false);
  }
  // 4: AI names each new model and scales it to real-world size if it's far off (in the background)
  if (loaded.length && !isSample && el.aiTidy?.checked) aiTidyAssets(loaded);
  const toPlace = place ? [...loaded, ...reused].slice(0, 10) : [];
  if (toPlace.length) {
    const placedIds = [];
    for (let i = 0; i < toPlace.length; i += 1) {
      const pt = i === 0 && dropPoint ? dropPoint : null;
      const inst = addInstance(toPlace[i], pt, { silent: true });
      placedIds.push(inst.id);
    }
    setSelection(placedIds);
    commit();
    if (wasEmpty) {
      // the starter scene's bounding sphere is mostly flat sand, so it can fill the view more tightly
      const fit = isSample && files[0]?.name === STARTER_SCENE.filename ? 0.8 : undefined;
      const frame = () => viewer?.frameObjects(s.instances.filter((i) => i.object.visible).map((i) => i.object), fit);
      frame();
      requestAnimationFrame(frame);
    }
    if (!isSample) {
      toast(toPlace.length === 1
        ? `Placed ${toPlace[0].name} in scene`
        : `Placed ${toPlace.length} models in scene`);
    }
  } else if (loaded.length) {
    toast(`${loaded.length} asset${loaded.length === 1 ? '' : 's'} added to the library`);
  }
  renderAll();
}

// ---------------------------------------------------------------- AI: names, sizes, characters (aiAssist.js)

/** Puts an instance's feet back on the floor after its model changed size or pose. */
function regroundInstance(instance) {
  instance.object.updateMatrixWorld(true);
  const box = worldBox(instance.object, true);
  if (!box.isEmpty()) instance.object.position.y -= box.min.y;
}

/** Scales a library model, and every copy of it in the scene, by `factor` (about its feet). */
function scaleAsset(asset, factor) {
  asset.template.scale.multiplyScalar(factor);
  asset.template.updateMatrixWorld(true);
  for (const instance of s.instances.filter((i) => i.source === asset)) {
    const inner = instance.object.children[0];
    if (!inner) continue;
    inner.scale.multiplyScalar(factor);
    regroundInstance(instance);
  }
  viewer?.refreshSelectionBoxes();
  viewer?.invalidate();
}

function renameAsset(asset, from, to) {
  if (!from || !to || from === to) return;
  asset.name = to;
  for (const instance of s.instances.filter((i) => i.source === asset)) {
    if (instance.name === from || instance.name.startsWith(`${from} `)) {
      instance.name = to + instance.name.slice(from.length);
      instance.object.name = instance.name;
    }
  }
}

async function aiTidyAssets(assets) {
  assets.forEach((a) => { a.ai = { thinking: true }; });
  renderLibrary();
  const answers = await identifyAssets(assets);
  let named = 0;
  const scaled = [];
  for (const asset of assets) {
    if (!s.assets.includes(asset)) continue;
    const answer = answers.get(asset.id);
    asset.ai = { thinking: false };
    if (!answer) continue;
    const ai = { name: answer.name, oldName: asset.name, category: answer.category, humanoid: answer.humanoid, heightM: answer.heightM, factor: 0 };
    if (answer.name && answer.confidence >= 0.4) {
      renameAsset(asset, asset.name, answer.name);
      named += 1;
    } else {
      ai.name = null;
    }
    const factor = suggestScale(asset, answer);
    if (factor !== 1) {
      scaleAsset(asset, factor);
      ai.factor = factor;
      scaled.push(asset);
    }
    asset.ai = ai;
    // the AI saw a person: check it as a character even if the mesh alone didn't look like one
    if (answer.humanoid || factor !== 1) asset.readiness = checkCharacter(asset, answer.humanoid);
  }
  renderAll();
  if (scaled.length) {
    toast(scaled.length === 1
      ? `AI scaled ${scaled[0].name} to ${formatMetres(scaled[0].ai.heightM)} tall (undo on its card)`
      : `AI scaled ${scaled.length} models to real-world size (undo on their cards)`);
  } else if (named) {
    toast(`AI named ${named} model${named === 1 ? '' : 's'}`);
  }
}

function undoAssetAi(asset) {
  const ai = asset.ai;
  if (!ai || ai.undone) return;
  if (ai.factor) scaleAsset(asset, 1 / ai.factor);
  if (ai.name) renameAsset(asset, asset.name, ai.oldName);
  ai.undone = true;
  asset.readiness = checkCharacter(asset, ai.humanoid);
  renderAll();
  toast(`${asset.name}: back to its own name and size`);
}

/** Swaps every scene copy of `from` for a fresh copy of `to`'s model, keeping where it stands. */
function rebuildInstances(from, to = from) {
  for (const instance of s.instances.filter((i) => i.source === from)) {
    const wasPlaying = instance.playing;
    stopMixer(instance);
    const old = instance.object.children[0];
    if (old) instance.object.remove(old);
    instance.object.add(cloneSkinned(to.template));
    instance.source = to;
    instance.clipIndex = Math.min(instance.clipIndex, Math.max(0, to.clips.length - 1));
    regroundInstance(instance);
    if (wasPlaying && to.clips.length) playAnimation(instance);
  }
  viewer?.refreshSelectionBoxes();
  viewer?.invalidate();
}

function openReadiness(asset) {
  if (!asset.readiness) return;
  openReadinessDialog(asset, {
    container: document.getElementById('aa-app') || document.body,
    escape: escapeAttr,
    toast,
    onRepose: async (target) => {
      reposeCharacter(asset.template, { target, straightenLegs: false });
      rebuildInstances(asset);
      asset.readiness = checkCharacter(asset, asset.ai?.humanoid);
      await renderThumbnails([asset], () => renderLibrary());
      renderAll();
      toast(`${asset.name} is now in a ${target}-pose, bound there as its rest pose`);
    },
    onRigged: async (rigged, animations) => {
      const base = asset.filename.replace(/\.[^.]+$/, '');
      const fresh = await loadAsset([new File([rigged], `${base}_rigged.glb`)]);
      for (const anim of animations) {
        try {
          const extra = await loadAsset([new File([anim.bytes], `${base}_${anim.name}.glb`)]);
          for (const clip of extra.clips) {
            const fitted = adaptClip(clip, fresh.template);
            if (fitted) {
              fitted.name = extra.clips.length > 1 ? `${anim.label} ${fresh.clips.length + 1}` : anim.label;
              fresh.clips.push(fitted);
            }
          }
          disposeAsset(extra);
        } catch (error) {
          console.warn('[Arranger] Meshy animation', anim.name, error);
        }
      }
      fresh.name = asset.name;
      fresh.counter = asset.counter;
      fresh.ai = asset.ai ? { ...asset.ai, factor: 0 } : null;
      s.assets.splice(s.assets.indexOf(asset), 1, fresh);
      rebuildInstances(asset, fresh);
      disposeAsset(asset);
      // history snapshots point at the old model; start history fresh from here (as removing an asset does)
      s.history = [];
      s.historyIndex = -1;
      commit();
      fresh.readiness = checkCharacter(fresh, true);
      await renderThumbnails([fresh], () => renderLibrary());
      renderAll();
      toast(`${fresh.name} is rigged${fresh.clips.length ? ` with ${fresh.clips.map((c) => c.name).join(', ')}` : ''}: ready for walk paths`);
    },
  });
}

function removeAsset(asset) {
  if (s.instances.some((i) => i.source === asset)) return;
  s.assets = s.assets.filter((a) => a !== asset);
  disposeAsset(asset);
  // History snapshots may reference it; start history fresh from here.
  s.history = [];
  s.historyIndex = -1;
  commit();
  renderLibrary();
}

function renderLibrary() {
  const count = (fn) => s.assets.filter(fn).length;
  el.assetCount.textContent = `${s.assets.length} / ${ARRANGER_CONFIG.maxAssets}`;
  const counts = { all: s.assets.length, models: count((a) => !a.clips.length), animated: count((a) => a.clips.length) };
  el.qa('.aa-filter').forEach((b) => { b.querySelector('span').textContent = counts[b.dataset.filter]; });
  const visible = s.assets.filter((a) => {
    if (s.filter === 'models' && a.clips.length) return false;
    if (s.filter === 'animated' && !a.clips.length) return false;
    return !s.assetSearch || a.filename.toLowerCase().includes(s.assetSearch) || a.name.toLowerCase().includes(s.assetSearch);
  });
  el.assetsEmpty.hidden = s.assets.length > 0;
  el.drop.classList.toggle('is-compact', s.assets.length > 0);
  el.assets.innerHTML = visible.map((asset) => {
    const uses = s.instances.filter((i) => i.source === asset).length;
    return `
    <article class="aa-card${uses ? ' is-used' : ''}" draggable="true" data-asset="${asset.id}" title="Drag into the viewport, or press +">
      <div class="aa-thumb">${asset.thumbnail ? `<img src="${asset.thumbnail}" alt="" draggable="false">` : '<span class="aa-spinner"></span>'}
        ${asset.clips.length ? `<span class="aa-badge">${icon('film')}${asset.clips.length} ${asset.clips.length === 1 ? 'clip' : 'clips'}</span>` : ''}
        <div class="aa-thumb-tags${asset.clips.length ? ' has-clips' : ''}">
          ${readinessBadge(asset)}
          ${asset.ai?.thinking ? '<span class="aa-ai-chip is-thinking">AI…</span>' : ''}
          ${asset.ai?.factor && !asset.ai.undone ? `<button class="aa-ai-chip" type="button" data-ai-undo title="AI scaled this to ${escapeAttr(formatMetres(asset.ai.heightM))} tall (×${asset.ai.factor < 0.01 || asset.ai.factor > 100 ? asset.ai.factor.toExponential(1) : +asset.ai.factor.toFixed(3)}). Click to undo.">${icon('undo')}${formatMetres(asset.ai.heightM)}</button>` : ''}
        </div>
        ${uses ? '' : `<button class="aa-card-remove" type="button" data-remove aria-label="Remove ${escapeAttr(asset.filename)} from library">${icon('x')}</button>`}
      </div>
      <div class="aa-card-foot">
        <span class="aa-card-name" title="${escapeAttr(asset.filename)}">${escapeHtml(asset.ai?.name && !asset.ai.undone ? asset.ai.name : asset.filename)}</span>
        <span class="aa-uses">×${uses}</span>
        <button class="aa-add" type="button" data-add aria-label="Add ${escapeAttr(asset.filename)} to scene">${icon('plus')}</button>
      </div>
    </article>`;
  }).join('');
}

// ---------------------------------------------------------------- instances

const primary = () => getInstance(s.selection[s.selection.length - 1]);
const getInstance = (id) => s.instances.find((i) => i.id === id) || null;
const selectedInstances = () => s.selection.map(getInstance).filter(Boolean);

function nextName(asset) {
  asset.counter += 1;
  return asset.counter === 1 ? asset.name : `${asset.name} ${String(asset.counter).padStart(3, '0')}`;
}

function createInstance(asset, { id = s.nextInstanceId++, name = nextName(asset), position, quaternion, scale, visible = true } = {}) {
  const object = new THREE.Group();
  object.add(cloneSkinned(asset.template));
  object.name = name;
  object.userData.instanceId = id;
  if (position) object.position.copy(position);
  if (quaternion) object.quaternion.copy(quaternion);
  if (scale) object.scale.copy(scale);
  object.visible = visible;
  viewer.addObject(object);
  const instance = { id, source: asset, name, object, mixer: null, action: null, clipIndex: 0, loop: false, speed: 1, playing: false, walk: cloneWalkConfig(), sceneAnim: cloneSceneAnim(), walkAnchor: null, walkClip: null };
  s.instances.push(instance);
  s.nextInstanceId = Math.max(s.nextInstanceId, id + 1);
  return instance;
}

/** A free spot near the centre of the plane for + Add. */
function freeSpot(asset) {
  const size = worldBox(asset.template, false).getSize(new THREE.Vector3());
  const step = Math.max(size.x, size.z, 0.5) + 0.5;
  const boxes = s.instances.filter((i) => i.object.visible && !i.source.isGround).map((i) => worldBox(i.object, false));
  const start = s.instances.some((i) => i.source.isGround) ? STARTER_SCENE.openSpot : { x: 0, z: 0 };
  const half = viewer.planeSize / 2;
  for (let ring = 0; ring < 6; ring++) {
    for (let gx = -ring; gx <= ring; gx++) {
      for (let gz = -ring; gz <= ring; gz++) {
        if (Math.max(Math.abs(gx), Math.abs(gz)) !== ring) continue;
        const x = start.x + gx * step;
        const z = start.z + gz * step;
        if (Math.abs(x) > half || Math.abs(z) > half) continue;
        const candidate = new THREE.Box3(new THREE.Vector3(x - size.x / 2, -1e3, z - size.z / 2), new THREE.Vector3(x + size.x / 2, 1e3, z + size.z / 2));
        if (!boxes.some((box) => box.intersectsBox(candidate))) return new THREE.Vector3(x, 0, z);
      }
    }
  }
  return new THREE.Vector3(start.x, 0, start.z);
}

function addInstance(asset, point, { silent = false } = {}) {
  const instance = createInstance(asset, {});
  const target = point || freeSpot(asset);
  // Place so the model's visual centre lands on the target X/Z and its feet rest cleanly on the floor (Y = 0).
  const box = worldBox(instance.object, true);
  if (!box.isEmpty()) {
    const centre = box.getCenter(new THREE.Vector3());
    instance.object.position.x += target.x - centre.x;
    instance.object.position.z += target.z - centre.z;
    instance.object.position.y -= box.min.y;
    // 4 Dec 2026 (user: "fix the arranger robot sinking into the floor"): a rigged model's first measure can be taken
    // before its skeleton has its shown pose (the AssetBench Robot came in 0.951 m under the floor, though Snap to Floor
    // a moment later was right). Measure again once it has rendered, unless it's been moved since.
    const placedY = instance.object.position.y;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!s.instances.includes(instance) || Math.abs(instance.object.position.y - placedY) > 1e-6) return;
      const again = worldBox(instance.object, true);
      if (again.isEmpty() || Math.abs(again.min.y) < 1e-4) return;
      instance.object.position.y -= again.min.y;
      if (primary() === instance) renderAll();
    }));
  }
  if (!silent) {
    setSelection([instance.id]);
    commit();
    renderAll();
  }
  return instance;
}

function deleteInstances(ids) {
  if (physics?.running) physics.stop({ keepDroppedFlag: false });
  for (const id of ids) {
    const instance = getInstance(id);
    if (!instance) continue;
    stopMixer(instance);
    viewer.removeObject(instance.object);
    s.instances = s.instances.filter((i) => i !== instance);
  }
  s.selection = s.selection.filter((id) => !ids.includes(id));
  viewer.setSelection(selectedInstances().map((i) => i.object));
  commit();
  renderAll();
}

function duplicate(instances) {
  return instances.map((instance) => {
    const copy = createInstance(instance.source, {
      position: instance.object.position,
      quaternion: instance.object.quaternion,
      scale: instance.object.scale,
    });
    copy.loop = instance.loop;
    copy.speed = instance.speed;
    copy.clipIndex = instance.clipIndex;
    copy.walk = cloneWalkConfig(instance.walk);
    copy.sceneAnim = cloneSceneAnim(instance.sceneAnim);
    return copy;
  });
}

function toggleVisibility(instance) {
  instance.object.visible = !instance.object.visible;
  viewer.refreshSelectionBoxes();
  viewer.attachGizmo();
  viewer.invalidate();
  commit();
  renderOutliner();
}

// ---------------------------------------------------------------- selection

function handlePick(object, { additive }) {
  const id = object?.userData.instanceId;
  if (id == null) { if (!additive) setSelection([]); return; }
  selectInstance(id, { additive });
}

function selectInstance(id, { additive = false } = {}) {
  if (additive) {
    if (s.selection.includes(id)) setSelection(s.selection.filter((x) => x !== id));
    else setSelection([...s.selection, id]);
  } else setSelection([id]);
}

function selectAllVisible() {
  const visible = s.instances.filter((i) => i.object.visible).map((i) => i.id);
  if (!visible.length) return;
  setSelection(visible);
}

function setSelection(ids) {
  const before = primary();
  s.selection = ids.filter((id) => getInstance(id));
  viewer.setSelection(selectedInstances().map((i) => i.object));
  const now = primary();
  if (now !== before) {
    s.animExpanded = Boolean(now?.source?.clips?.length);
    if (s.mode === 'walkpath' && !now?.source?.clips?.length) setMode('move');
  }
  updateSelectionUi();
}

function setMode(mode) {
  if (mode === 'walkpath') {
    let inst = primary();
    if (!inst || !inst.source.clips.length) {
      const firstAnim = s.instances.find((i) => i.object.visible && i.source.clips.length);
      if (firstAnim) {
        setSelection([firstAnim.id]);
        inst = firstAnim;
      } else {
        toast('Add an animated character first to draw a walk path.');
        return;
      }
    }
    stopMixer(inst);
    inst.walk.mode = 'waypoints';
    s.animExpanded = true;
    s.animTab = 'walk';
    toast(`Click on the floor to plot waypoints for ${inst.name}. Press Esc or Done when finished.`);
  }
  s.mode = mode;
  viewer.setMode(mode);
  el.qa('[data-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === mode));
  updateWalkBar();
  updateAnimPanel();
}

function handleWalkPoint(point) {
  const inst = primary();
  if (!inst || !inst.source.clips.length) return;
  stopMixer(inst);
  inst.walk.mode = 'waypoints';
  inst.walk.waypoints.push({ x: Number(point.x.toFixed(2)), z: Number(point.z.toFixed(2)) });
  commit();
  renderOutliner();
  updateAnimPanel();
}

function frameSelected() {
  const objects = selectedInstances().map((i) => i.object);
  viewer.frameObjects(objects.length ? objects : s.instances.map((i) => i.object));
}

// ---------------------------------------------------------------- gizmo

function handleGizmoStart() {
  if (physics?.running) physics.stop({ keepDroppedFlag: true });
  for (const inst of selectedInstances()) {
    if (inst.walkAnchor) stopMixer(inst);
  }
  s.gizmoStart = new Map(selectedInstances().map((i) => [i.id, {
    position: i.object.position.clone(),
    scale: i.object.scale.clone(),
  }]));
}

function handleGizmoChange(mode) {
  const main = primary();
  if (!main || !s.gizmoStart) return;
  const start = s.gizmoStart.get(main.id);
  if (mode === 'translate' && s.selection.length > 1) {
    const delta = main.object.position.clone().sub(start.position);
    for (const instance of selectedInstances()) {
      if (instance === main) continue;
      instance.object.position.copy(s.gizmoStart.get(instance.id).position).add(delta);
    }
  }
  if (mode === 'scale' && s.scaleLock) {
    const ratios = ['x', 'y', 'z'].map((axis) => main.object.scale[axis] / (start.scale[axis] || 1));
    const ratio = ratios.reduce((best, r) => (Math.abs(r - 1) > Math.abs(best - 1) ? r : best), 1);
    main.object.scale.copy(start.scale).multiplyScalar(ratio);
  }
  viewer.refreshSelectionBoxes();
  refreshWalkPath();
  scheduleTransformPanel();
}

let panelFrame = 0;
function scheduleTransformPanel() {
  if (panelFrame) return;
  panelFrame = requestAnimationFrame(() => { panelFrame = 0; updateTransformPanel(); });
}

// ---------------------------------------------------------------- numeric transforms

function applyField(field) {
  const instance = primary();
  if (!instance) return;
  if (instance.walkAnchor) stopMixer(instance);
  const value = Number(field.value);
  if (field.value === '' || !Number.isFinite(value)) return;
  const { field: group, axis } = field.dataset;
  const object = instance.object;
  if (group === 'position') object.position[axis] = value;
  else if (group === 'rotation') object.rotation[axis] = value * D2R;
  else if (group === 'scale') {
    const v = Math.abs(value) < 1e-4 ? 1e-4 : value;
    if (s.scaleLock) {
      const ratio = v / (object.scale[axis] || 1);
      object.scale.multiplyScalar(ratio);
      object.scale[axis] = v;
      el.fields.filter((f) => f.dataset.field === 'scale' && f !== field).forEach((f) => { f.value = fmt(object.scale[f.dataset.axis]); });
    } else object.scale[axis] = v;
  }
  viewer.refreshSelectionBoxes();
  viewer.gizmoRadius = null;
}

function updateTransformPanel() {
  const instance = primary();
  const active = document.activeElement;
  for (const field of el.fields) {
    field.disabled = !instance;
    if (!instance) { field.value = ''; continue; }
    if (field === active) continue;
    const { field: group, axis } = field.dataset;
    const o = instance.object;
    field.value = group === 'position' ? fmt(o.position[axis]) : group === 'rotation' ? fmt(o.rotation[axis] * R2D) : fmt(o.scale[axis]);
  }
}

const fmt = (n) => {
  const v = Math.abs(n) < 5e-5 ? 0 : n;
  return String(Number(v.toFixed(3)));
};

// ---------------------------------------------------------------- actions

function runAction(action) {
  const selected = selectedInstances();
  const main = primary();
  if (!selected.length) { toast('Select an object first.'); return; }

  // Reset any active walk preview anchor before changing object transforms so edits persist cleanly.
  if (action !== 'delete') {
    for (const inst of selected) if (inst.walkAnchor) stopMixer(inst);
  }

  switch (action) {
    case 'duplicate': {
      const copies = duplicate(selected);
      s.dupMemory = copies.length === 1 ? { fromId: main.id, toId: copies[0].id } : null;
      setSelection(copies.map((c) => c.id));
      toast(copies.length === 1 ? 'Duplicated — move it, then Dup + Gap repeats the spacing.' : `Duplicated ${copies.length} objects`);
      break;
    }
    case 'duplicate-gap': {
      const offset = duplicateOffset(main);
      const [copy] = duplicate([main]);
      copy.object.position.add(offset);
      s.dupMemory = { fromId: main.id, toId: copy.id };
      s.lastOffset = offset.clone();
      setSelection([copy.id]);
      break;
    }
    case 'delete':
      deleteInstances(selected.map((i) => i.id));
      return;
    case 'snap-floor':
      for (const instance of selected) {
        const box = worldBox(instance.object, true);
        if (!box.isEmpty()) instance.object.position.y -= box.min.y;
      }
      break;
    case 'rot-y-ccw':
      for (const instance of selected) instance.object.rotation.y += Math.PI / 2;
      break;
    case 'rot-y-cw':
      for (const instance of selected) instance.object.rotation.y -= Math.PI / 2;
      break;
    case 'reset':
      for (const instance of selected) {
        instance.object.rotation.set(0, 0, 0);
        instance.object.scale.set(1, 1, 1);
      }
      break;
    case 'centre':
      for (const instance of selected) {
        const centre = worldBox(instance.object, true).getCenter(new THREE.Vector3());
        instance.object.position.x -= centre.x;
        instance.object.position.z -= centre.z;
      }
      break;
    case 'align-x':
    case 'align-z':
      if (!needMany(2)) return;
      align(action === 'align-x' ? 'x' : 'z');
      break;
    case 'arrange':
      if (!needMany(2)) return;
      arrange(s.arrangeAxis, readGap());
      break;
    case 'distribute':
      if (!needMany(3)) return;
      distribute(s.arrangeAxis);
      break;
    default:
      return;
  }
  viewer.refreshSelectionBoxes();
  commit();
  renderAll();
}

function needMany(n) {
  if (s.selection.length >= n) return true;
  toast(`Shift-click to select at least ${n} objects.`);
  return false;
}

function readGap() {
  const gap = Number(el.gap.value);
  return Number.isFinite(gap) && gap >= 0 ? gap : ARRANGER_CONFIG.defaultGap;
}

/** Offset for Duplicate + Gap: the last duplicate's move, else the model's width + gap. */
function duplicateOffset(main) {
  const memory = s.dupMemory;
  if (memory && memory.toId === main.id) {
    const from = getInstance(memory.fromId);
    if (from) {
      const offset = main.object.position.clone().sub(from.object.position);
      if (offset.lengthSq() > 1e-8) return offset;
    }
  }
  if (s.lastOffset) return s.lastOffset.clone();
  const size = worldBox(main.object, true).getSize(new THREE.Vector3());
  return new THREE.Vector3(size.x + readGap(), 0, 0);
}

function align(axis) {
  const main = primary();
  const target = worldBox(main.object, true).getCenter(new THREE.Vector3())[axis];
  for (const instance of selectedInstances()) {
    if (instance === main) continue;
    const centre = worldBox(instance.object, true).getCenter(new THREE.Vector3())[axis];
    instance.object.position[axis] += target - centre;
  }
}

function sortedWithBoxes(axis) {
  return selectedInstances()
    .map((instance) => ({ instance, box: worldBox(instance.object, true) }))
    .filter((entry) => !entry.box.isEmpty())
    .sort((a, b) => a.box.min[axis] - b.box.min[axis]);
}

/** Visible-surface gaps: each box starts `gap` metres after the previous box ends. */
function arrange(axis, gap) {
  const entries = sortedWithBoxes(axis);
  let cursor = entries[0].box.max[axis] + gap;
  for (const { instance, box } of entries.slice(1)) {
    const delta = cursor - box.min[axis];
    instance.object.position[axis] += delta;
    cursor = box.max[axis] + delta + gap;
  }
  toast(`Arranged ${entries.length} objects along ${axis.toUpperCase()} with ${fmt(gap)} m gaps`);
}

function distribute(axis) {
  const entries = sortedWithBoxes(axis);
  const first = entries[0].box.min[axis];
  const last = entries[entries.length - 1].box.max[axis];
  const widths = entries.reduce((sum, e) => sum + (e.box.max[axis] - e.box.min[axis]), 0);
  const gap = (last - first - widths) / (entries.length - 1);
  let cursor = first;
  for (const { instance, box } of entries) {
    instance.object.position[axis] += cursor - box.min[axis];
    cursor += box.max[axis] - box.min[axis] + gap;
  }
  toast(`Distributed with ${fmt(gap)} m gaps`);
}

// ---------------------------------------------------------------- history

function snapshot() {
  return {
    instances: s.instances.map((i) => ({
      id: i.id,
      sourceId: i.source.id,
      name: i.name,
      visible: i.object.visible,
      position: (i.walkAnchor ? i.walkAnchor.position : i.object.position).clone(),
      quaternion: (i.walkAnchor ? i.walkAnchor.quaternion : i.object.quaternion).clone(),
      scale: i.object.scale.clone(),
      clipIndex: i.clipIndex,
      speed: i.speed,
      loop: i.loop,
      walk: cloneWalkConfig(i.walk),
      sceneAnim: cloneSceneAnim(i.sceneAnim),
    })),
    selection: [...s.selection],
  };
}

function commit() {
  const state = snapshot();
  const current = s.history[s.historyIndex];
  if (current && sameState(current, state)) { updateHistoryButtons(); return; }
  s.history = s.history.slice(0, s.historyIndex + 1);
  s.history.push(state);
  if (s.history.length > ARRANGER_CONFIG.historyLimit) s.history.shift();
  s.historyIndex = s.history.length - 1;
  updateHistoryButtons();
}

function sameState(a, b) {
  if (a.instances.length !== b.instances.length) return false;
  return a.instances.every((x, k) => {
    const y = b.instances[k];
    return x.id === y.id && x.name === y.name && x.visible === y.visible
      && x.position.equals(y.position) && x.quaternion.equals(y.quaternion) && x.scale.equals(y.scale)
      && x.clipIndex === y.clipIndex && x.speed === y.speed && x.loop === y.loop
      && JSON.stringify(x.walk) === JSON.stringify(y.walk)
      && JSON.stringify(x.sceneAnim) === JSON.stringify(y.sceneAnim);
  });
}

function restore(state) {
  s.scenePlaying = false;
  const keep = new Set(state.instances.map((i) => i.id));
  for (const instance of [...s.instances]) {
    stopMixer(instance);
    if (!keep.has(instance.id)) {
      viewer.removeObject(instance.object);
      s.instances = s.instances.filter((i) => i !== instance);
    }
  }
  const ordered = [];
  for (const saved of state.instances) {
    let instance = getInstance(saved.id);
    const asset = s.assets.find((a) => a.id === saved.sourceId);
    if (!instance && asset) instance = createInstance(asset, { id: saved.id, name: saved.name });
    if (!instance) continue;
    instance.name = saved.name;
    instance.object.name = saved.name;
    instance.object.visible = saved.visible;
    instance.object.position.copy(saved.position);
    instance.object.quaternion.copy(saved.quaternion);
    instance.object.scale.copy(saved.scale);
    instance.clipIndex = saved.clipIndex ?? 0;
    instance.speed = saved.speed ?? 1;
    instance.loop = Boolean(saved.loop);
    instance.walk = cloneWalkConfig(saved.walk);
    instance.sceneAnim = cloneSceneAnim(saved.sceneAnim);
    ordered.push(instance);
  }
  s.instances = ordered;
  s.selection = [];
  setSelection(state.selection);
  viewer.refreshSelectionBoxes();
  renderAll();
}

function undo() {
  if (s.historyIndex <= 0) return;
  s.historyIndex -= 1;
  restore(s.history[s.historyIndex]);
  updateHistoryButtons();
}

function redo() {
  if (s.historyIndex >= s.history.length - 1) return;
  s.historyIndex += 1;
  restore(s.history[s.historyIndex]);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  el.undo.disabled = s.historyIndex <= 0;
  el.redo.disabled = s.historyIndex >= s.history.length - 1;
}

// ---------------------------------------------------------------- outliner

function renderOutliner() {
  el.instanceCount.textContent = `(${s.instances.length})`;
  const selected = new Set(s.selection);
  const main = primary();
  const rows = s.instances.filter((i) => !s.sceneSearch || i.name.toLowerCase().includes(s.sceneSearch));
  el.outliner.innerHTML = `
    <li class="aa-tree-root">${icon('folder')}<span>Scene</span></li>
    ${rows.map((i) => {
      const hasWalk = Boolean(i.source.clips.length && i.walk?.mode && i.walk.mode !== 'off' && (i.walk.mode !== 'waypoints' || i.walk.waypoints.length > 0));
      const tag = hasWalk ? '<span class="aa-tree-tag aa-tree-tag--walk">Walk</span>' : i.source.clips.length ? '<span class="aa-tree-tag">Anim</span>' : '';
      return `
    <li class="aa-tree-row${selected.has(i.id) ? ' is-selected' : ''}${i === main ? ' is-primary' : ''}${i.object.visible ? '' : ' is-hidden'}" data-instance="${i.id}" role="treeitem" aria-selected="${selected.has(i.id)}">
      <button class="aa-eye" type="button" data-eye aria-label="${i.object.visible ? 'Hide' : 'Show'} ${escapeAttr(i.name)}">${icon(i.object.visible ? 'eye' : 'eyeOff')}</button>
      ${icon(i.source.skinned ? 'person' : 'box', 'aa-tree-icon')}
      ${s.renamingId === i.id
        ? `<input class="aa-rename" type="text" value="${escapeAttr(i.name)}" maxlength="64" aria-label="Rename">`
        : `<span class="aa-tree-name">${escapeHtml(i.name)}</span>${tag}`}
      <span class="aa-tree-actions">
        <button type="button" data-rename title="Rename (Double-click)" aria-label="Rename ${escapeAttr(i.name)}">${icon('edit')}</button>
        <button type="button" data-del title="Delete" aria-label="Delete ${escapeAttr(i.name)}">${icon('trash')}</button>
      </span>
    </li>`;
    }).join('')}
    ${s.instances.length ? '' : '<li class="aa-tree-empty">No objects in the scene yet.</li>'}`;
  const input = el.outliner.querySelector('.aa-rename');
  if (input) {
    input.focus();
    input.select();
    const finish = (save) => {
      if (s.renamingId == null) return;
      const instance = getInstance(s.renamingId);
      s.renamingId = null;
      const value = input.value.trim();
      if (save && instance && value && value !== instance.name) {
        instance.name = value;
        instance.object.name = value;
        commit();
      }
      renderOutliner();
      updateSelectionUi();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') finish(true);
      if (event.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }
}

function startRename(id) {
  s.renamingId = id;
  renderOutliner();
}

// ---------------------------------------------------------------- animation

function clipOf(instance) {
  return instance.source.clips[instance.clipIndex] || instance.source.clips[0] || null;
}

function applyActionSettings(instance) {
  const action = instance.action;
  const endMode = instance.sceneAnim?.endMode || 'hold';
  if (endMode === 'loop') {
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
  } else if (endMode === 'reset') {
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = false;
  } else {
    // 'hold' — stays in final pose (e.g. fallen character stays on the floor!)
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
  }
  action.timeScale = instance.speed;
}

function getStrideInfo(instance) {
  const clip = clipOf(instance);
  if (!clip) return null;
  const scaleKey = `${instance.clipIndex}|${instance.object.scale.x.toFixed(3)},${instance.object.scale.y.toFixed(3)},${instance.object.scale.z.toFixed(3)}`;
  if (instance._strideCache && instance._strideCache.key === scaleKey) return instance._strideCache.info;
  const info = measureAnimationStride(instance.object, clip);
  instance._strideCache = { key: scaleKey, info };
  return info;
}

function ensureInstanceTimelineClip(instance, padToDuration = 0) {
  if (!instance.source.clips.length) return null;
  if (!instance.walkAnchor) {
    instance.walkAnchor = {
      position: instance.object.position.clone(),
      quaternion: instance.object.quaternion.clone(),
    };
  }
  const built = buildCharacterSceneClip({
    clips: instance.source.clips,
    primaryClipIndex: instance.clipIndex,
    walk: instance.walk,
    sceneAnim: instance.sceneAnim,
    wrapperTargetName: instance.object.uuid,
    anchorPos: instance.walkAnchor.position,
    anchorQuat: instance.walkAnchor.quaternion,
    strideInfo: getStrideInfo(instance),
    padToDuration,
  });
  instance.walkClip = built?.clip || null;
  return built;
}

function computeTotalSceneDuration() {
  let maxD = 0;
  for (const inst of s.instances) {
    if (!inst.object.visible || !inst.source.clips.length) continue;
    const anchorPos = inst.walkAnchor ? inst.walkAnchor.position : inst.object.position;
    const anchorQuat = inst.walkAnchor ? inst.walkAnchor.quaternion : inst.object.quaternion;
    const built = buildCharacterSceneClip({
      clips: inst.source.clips,
      primaryClipIndex: inst.clipIndex,
      walk: inst.walk,
      sceneAnim: inst.sceneAnim,
      wrapperTargetName: inst.object.uuid,
      anchorPos,
      anchorQuat,
      strideInfo: getStrideInfo(inst),
    });
    if (built) maxD = Math.max(maxD, built.naturalEnd / Math.max(0.1, inst.speed || 1));
  }
  return maxD;
}

function playAnimation(instance, { padToDuration = 0, syncStartTime = null } = {}) {
  if (!instance.source.clips.length) return;
  const built = ensureInstanceTimelineClip(instance, padToDuration);
  const playClip = built?.clip;
  if (!playClip) return;
  if (!instance.mixer) {
    instance.mixer = new THREE.AnimationMixer(instance.object);
    instance.mixer.addEventListener('finished', () => {
      instance.playing = false;
      viewer.mixers.delete(instance.mixer);
      if (instance.sceneAnim?.endMode === 'reset' && instance.walkAnchor) {
        instance.object.position.copy(instance.walkAnchor.position);
        instance.object.quaternion.copy(instance.walkAnchor.quaternion);
      }
      if (primary() === instance) updateAnimPanel();
    });
  }
  if (!instance.action || instance.action.getClip() !== playClip) {
    instance.action?.stop();
    instance.action = instance.mixer.clipAction(playClip);
  }
  applyActionSettings(instance);
  if (syncStartTime !== null) {
    instance.action.reset();
    instance.action.play();
    instance.mixer.setTime(syncStartTime * (instance.speed || 1));
  } else {
    if (!instance.action.isRunning() && instance.action.time >= playClip.duration - 1e-3) instance.action.reset();
    instance.action.paused = false;
    instance.action.play();
  }
  instance.playing = true;
  viewer.mixers.add(instance.mixer);
  if (syncStartTime === null) updateAnimPanel();
}

function playSceneAll() {
  const animated = s.instances.filter((i) => i.object.visible && i.source.clips.length);
  if (!animated.length) return;
  if (s.mode === 'walkpath') setMode('move');
  const totalDur = computeTotalSceneDuration();
  s.sceneDuration = totalDur;
  if (s.sceneTime >= totalDur - 0.05) s.sceneTime = 0;
  for (const inst of animated) {
    stopMixer(inst);
    playAnimation(inst, { padToDuration: totalDur, syncStartTime: s.sceneTime });
  }
  s.scenePlaying = true;
  updateSceneBar();
  updateAnimPanel();
}

function pauseScenePlayback() {
  s.scenePlaying = false;
  for (const inst of s.instances) {
    if (inst.playing) pauseAnimation(inst);
  }
  updateSceneBar();
}

function resetScenePlayback() {
  s.scenePlaying = false;
  s.sceneTime = 0;
  for (const inst of s.instances) stopMixer(inst);
  updateSceneBar();
  updateAnimPanel();
}

function scrubSceneTo(timeSec) {
  const animated = s.instances.filter((i) => i.object.visible && i.source.clips.length);
  if (!animated.length) return;
  s.scenePlaying = false;
  const totalDur = computeTotalSceneDuration();
  s.sceneDuration = totalDur;
  s.sceneTime = THREE.MathUtils.clamp(timeSec, 0, Math.max(0.05, totalDur));
  for (const inst of animated) {
    const built = ensureInstanceTimelineClip(inst, totalDur);
    if (!built?.clip) continue;
    if (!inst.mixer) inst.mixer = new THREE.AnimationMixer(inst.object);
    if (!inst.action || inst.action.getClip() !== built.clip) {
      inst.action?.stop();
      inst.action = inst.mixer.clipAction(built.clip);
    }
    applyActionSettings(inst);
    inst.action.reset();
    inst.action.play();
    inst.action.paused = false;
    inst.mixer.setTime(s.sceneTime * (inst.speed || 1));
    inst.action.paused = true;
    inst.playing = false;
    viewer.mixers.delete(inst.mixer);
  }
  viewer.refreshSelectionBoxes();
  viewer.invalidate();
  if (el.delayNow) el.delayNow.textContent = `Use ${s.sceneTime.toFixed(1)}s`;
  updateSceneBar();
}

function handleSceneFrame(delta) {
  let active = false;
  if (physics?.running) {
    const stillMoving = physics.step(delta);
    active = true;
    if (!stillMoving) {
      updateTransformPanel();
      updatePhysicsUi();
    }
  }
  if (!s.scenePlaying) return active;
  s.sceneTime = Math.min(s.sceneDuration, s.sceneTime + delta);
  el.sceneScrub.value = String(s.sceneTime.toFixed(2));
  el.sceneTime.textContent = `${s.sceneTime.toFixed(1)}s / ${s.sceneDuration.toFixed(1)}s`;
  if (el.delayNow) el.delayNow.textContent = `Use ${s.sceneTime.toFixed(1)}s`;
  if (s.sceneTime >= s.sceneDuration && s.sceneDuration > 0) {
    const anyLooping = s.instances.some((i) => i.playing && i.sceneAnim?.endMode === 'loop');
    if (!anyLooping) {
      s.scenePlaying = false;
      updateSceneBar();
    } else {
      s.sceneTime = 0;
    }
  }
  return true;
}

// ---------------------------------------------------------------- physics

async function runPhysicsDrop() {
  if (!physics) return;
  const visible = s.instances.filter((i) => i.object.visible);
  if (!visible.length) {
    toast('Place at least one model on the floor before dropping.', 'error');
    return;
  }
  if (s.mode === 'walkpath') setMode('move');
  if (s.scenePlaying) pauseScenePlayback();
  viewer.transform.detach();
  setBusy(true, 'Starting physics engine…');
  try {
    const res = await physics.startDrop(s.instances, { planeSize: s.planeSize });
    if (res.started) {
      toast(
        res.lifted
          ? `Dropped ${res.count} object${res.count === 1 ? '' : 's'} with ${physics.options.shape} colliders`
          : `Simulating ${res.count} object${res.count === 1 ? '' : 's'} — press Reset or Keep Pose`
      );
    } else if (s.instances.some((k) => k.source.isGround)) {
      toast('The outpost is the ground. Add a model, then Drop it in.');
    }
  } catch (err) {
    console.error('[Arranger] physics', err);
    toast(`Physics failed to start: ${err?.message || 'unknown error'}`, 'error');
  } finally {
    setBusy(false);
    updatePhysicsUi();
  }
}

function stackVisibleObjects() {
  const visible = s.instances.filter((i) => i.object.visible);
  if (!visible.length) return;
  if (physics?.running) physics.stop({ keepDroppedFlag: false });
  physics?.snapshots.clear();
  let yCursor = 0.25;
  visible.forEach((inst, idx) => {
    const box = worldBox(inst.object);
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(size.y, 0.25);
    const minLocalY = box.min.y - inst.object.position.y;
    const staggerX = idx === 0 ? 0 : ((idx % 2 === 0 ? 1 : -1) * Math.min(0.12, size.x * 0.14));
    const staggerZ = idx === 0 ? 0 : (((idx % 3) - 1) * Math.min(0.1, size.z * 0.12));
    inst.object.position.set(staggerX, yCursor - minLocalY, staggerZ);
    inst.object.rotation.set(0, idx * 0.35, 0);
    inst.object.updateMatrixWorld(true);
    yCursor += height + 0.18;
  });
  commit();
  if (physics?.options.showColliders) physics.refreshWireframes(s.instances);
  viewer.refreshSelectionBoxes();
  viewer.frameObjects(visible.map((i) => i.object));
  updateTransformPanel();
  updatePhysicsUi();
  toast(`Stacked ${visible.length} object${visible.length === 1 ? '' : 's'} — press Drop!`);
}

function resetPhysicsDrop() {
  if (!physics) return;
  physics.reset(s.instances);
  viewer.attachGizmo();
  updateTransformPanel();
  updatePhysicsUi();
  toast('Restored pre-drop positions.');
}

function keepPhysicsPose() {
  if (!physics) return;
  physics.keepSettled(s.instances);
  commit();
  viewer.attachGizmo();
  updateTransformPanel();
  updatePhysicsUi();
  toast('Kept settled physics positions — ready to Export Scene.');
}

function updatePhysicsUi() {
  if (!el.physSection || !physics) return;
  const visibleCount = s.instances.filter((i) => i.object.visible).length;
  const hasVisible = visibleCount > 0;
  el.physCount.textContent = `(${visibleCount})`;
  el.physToggle.disabled = !hasVisible;
  if (el.dropQuick) {
    el.dropQuick.disabled = !hasVisible;
    el.dropQuick.classList.toggle('is-active', physics.running);
  }
  const expanded = s.physExpanded && hasVisible;
  el.physBody.hidden = !expanded;
  el.physToggle.setAttribute('aria-expanded', String(expanded));
  el.physSummary.textContent = physics.running
    ? 'Simulating…'
    : physics.hasDropped
      ? 'Settled · Keep or Reset'
      : hasVisible
        ? `${physics.options.shape} colliders`
        : 'Add objects first';
  el.physDrop.disabled = !hasVisible;
  el.physStack.disabled = visibleCount < 2;
  el.physReset.disabled = !physics.hasDropped;
  el.physKeepRow.hidden = !physics.hasDropped;
  if (physics.hasDropped) {
    el.physStatus.textContent = physics.running ? 'Simulating…' : 'Settled';
    el.physStatus.classList.toggle('is-live', physics.running);
  }
}

function setAnimTab(tab) {
  s.animTab = tab === 'walk' ? 'walk' : 'actions';
  el.qa('[data-anim-tab]').forEach((b) => {
    const active = b.dataset.animTab === s.animTab;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  if (el.panelActions) el.panelActions.hidden = s.animTab !== 'actions';
  if (el.panelWalk) el.panelWalk.hidden = s.animTab !== 'walk';
}

function updateSceneBar() {
  if (!el.scenebar) return;
  const animated = s.instances.filter((i) => i.object.visible && i.source.clips.length);
  el.scenebar.hidden = animated.length === 0;
  if (!animated.length) return;
  const total = computeTotalSceneDuration();
  s.sceneDuration = total;
  el.sceneScrub.max = String(Math.max(0.1, total).toFixed(2));
  el.sceneScrub.value = String(Math.min(s.sceneTime, total).toFixed(2));
  el.sceneTime.textContent = `${Math.min(s.sceneTime, total).toFixed(1)}s / ${total.toFixed(1)}s`;
  el.scenePlay.classList.toggle('is-playing', s.scenePlaying);
  el.scenePlay.innerHTML = `${icon(s.scenePlaying ? 'pause' : 'play')}<span>${s.scenePlaying ? 'Pause' : 'Play Scene'}</span>`;

  // Sync ergonomic quick-clip selector in the viewport Scene Bar for the selected animated model
  const main = primary();
  const clips = main?.source?.clips || [];
  const showQuickClip = clips.length > 0;
  if (el.scClipSep) el.scClipSep.hidden = !showQuickClip;
  if (el.scClip) {
    el.scClip.hidden = !showQuickClip;
    if (showQuickClip) {
      const html = clips.map((c, k) => `<option value="${k}"${k === main.clipIndex ? ' selected' : ''}>${escapeHtml(c.name || `Clip ${k + 1}`)}</option>`).join('');
      if (el.scClip.innerHTML !== html) el.scClip.innerHTML = html;
      el.scClip.value = String(main.clipIndex);
    }
  }
}

function pauseAnimation(instance) {
  if (!instance.action) return;
  instance.action.paused = true;
  instance.playing = false;
  viewer.mixers.delete(instance.mixer);
  viewer.invalidate();
  updateAnimPanel();
}

function restartAnimation(instance) {
  if (!instance.action) { playAnimation(instance); return; }
  instance.action.reset();
  playAnimation(instance);
}

function stopMixer(instance) {
  if (instance.mixer) {
    instance.mixer.stopAllAction();
    instance.mixer.uncacheRoot(instance.object);
    viewer?.mixers.delete(instance.mixer);
    instance.mixer = null;
    instance.action = null;
    instance.playing = false;
  }
  if (instance.walkAnchor) {
    instance.object.position.copy(instance.walkAnchor.position);
    instance.object.quaternion.copy(instance.walkAnchor.quaternion);
    instance.walkAnchor = null;
  }
  instance.walkClip = null;
  viewer?.refreshSelectionBoxes();
  viewer?.invalidate();
}

function refreshWalkPath() {
  const instance = primary();
  if (!viewer) return;
  if (!instance || !instance.source.clips.length || !instance.walk || instance.walk.mode === 'off') {
    viewer.setWalkPath([]);
    return;
  }
  const anchorPos = instance.walkAnchor ? instance.walkAnchor.position : instance.object.position;
  const anchorQuat = instance.walkAnchor ? instance.walkAnchor.quaternion : instance.object.quaternion;
  viewer.setWalkPath(computeWalkPreviewPoints(anchorPos, anchorQuat, instance.walk));
}

function updateWalkBar() {
  if (!el.walkbar) return;
  const instance = primary();
  const active = s.mode === 'walkpath' && Boolean(instance?.source?.clips?.length);
  el.walkbar.hidden = !active;
  if (!active) return;
  const n = instance.walk.waypoints.length;
  const anchorPos = instance.walkAnchor ? instance.walkAnchor.position : instance.object.position;
  const anchorQuat = instance.walkAnchor ? instance.walkAnchor.quaternion : instance.object.quaternion;
  const info = summarizeWalk(clipOf(instance), instance.walk, anchorPos, anchorQuat, getStrideInfo(instance));
  el.walkbarLabel.textContent = n === 0 ? `Click floor to drop waypoints for ${instance.name}` : `Click floor to extend path (${instance.name})`;
  el.walkbarInfo.textContent = n === 0 ? '0 pts' : `${n} pt${n === 1 ? '' : 's'} · ${info.totalDistance.toFixed(1)}m · ${info.totalDuration.toFixed(1)}s`;
  el.wbUndo.disabled = n === 0;
  el.wbClear.disabled = n === 0;
  el.wbPlay.disabled = n === 0;
  el.wbLoop.setAttribute('aria-pressed', String(instance.walk.closeLoop));
  el.wbLoop.textContent = instance.walk.closeLoop ? 'Loop: ON' : 'Loop: Off';
}

function updateWalkMeta(instance) {
  const clip = clipOf(instance);
  if (!clip || !instance.walk || instance.walk.mode === 'off') {
    el.walkMeta.textContent = '';
    return;
  }
  const anchorPos = instance.walkAnchor ? instance.walkAnchor.position : instance.object.position;
  const anchorQuat = instance.walkAnchor ? instance.walkAnchor.quaternion : instance.object.quaternion;
  const info = summarizeWalk(clip, instance.walk, anchorPos, anchorQuat, getStrideInfo(instance));
  const scale = instance.walk.strideScale ?? 1;
  const isAuto = Math.abs(scale - 1) < 0.01;
  if (el.walkPace) el.walkPace.value = String(scale);
  if (el.walkPaceVal) el.walkPaceVal.textContent = `${info.speed.toFixed(2)} m/s${isAuto ? ' · Auto' : ` · ${scale.toFixed(2)}×`}`;
  if (el.walkPaceAuto) el.walkPaceAuto.hidden = isAuto;
  if (instance.walk.mode === 'waypoints' && !instance.walk.waypoints.length) {
    el.walkMeta.textContent = 'Click anywhere on the floor to add waypoints.';
    el.walkMeta.title = `Auto-measured from ${info.strideSource}: ${info.baseStride.toFixed(2)} m/cycle`;
    return;
  }
  el.walkMeta.textContent = `${info.totalDistance.toFixed(1)} m · ${info.totalDuration.toFixed(1)} s · ${info.exactCycles.toFixed(1)}× clip`;
  el.walkMeta.title = `Foot speed: ${info.speed.toFixed(2)} m/s (base ${info.baseStride.toFixed(2)} m/cycle via ${info.strideSource})`;
}

function updateAnimPanel() {
  const instance = primary();
  const clips = instance?.source.clips || [];
  const rigged = Boolean(instance && (instance.source.skinned || clips.length));
  el.animCount.textContent = `(${clips.length})`;
  el.animToggle.disabled = !rigged;
  el.anim.classList.toggle('has-clips', clips.length > 0);
  const walk = instance?.walk || cloneWalkConfig();
  const sAnim = instance?.sceneAnim || cloneSceneAnim();
  const walkActive = Boolean(instance && clips.length && walk.mode && walk.mode !== 'off' && (walk.mode !== 'waypoints' || walk.waypoints.length > 0));
  const activeClipName = clips[instance?.clipIndex || 0]?.name || 'Clip 1';
  const stepCount = 1 + (sAnim.steps?.length || 0);
  el.animSummary.textContent = !instance
    ? 'Select an object'
    : clips.length
      ? (stepCount > 1 ? `${stepCount} steps${walkActive ? ' · Walk' : ''}` : walkActive ? `${activeClipName} · Walk` : activeClipName)
      : rigged ? 'Rigged · + Add clip' : 'No animations';
  const expanded = s.animExpanded && rigged;
  el.animBody.hidden = !expanded;
  el.animToggle.setAttribute('aria-expanded', String(expanded));
  refreshWalkPath();
  updateWalkBar();
  updateSceneBar();
  if (!expanded) return;

  setAnimTab(s.animTab);
  if (el.tabActionsBadge) el.tabActionsBadge.textContent = String(clips.length ? stepCount : 0);
  if (el.tabWalkBadge) {
    const badgeLabel = { off: 'Off', straight: 'Line', patrol: 'Patrol', square: 'Square' }[walk.mode]
      || (walk.waypoints.length ? `${walk.waypoints.length} pts` : 'Draw');
    el.tabWalkBadge.textContent = badgeLabel;
    el.tabWalkBadge.classList.toggle('is-on', walkActive);
  }

  el.animClip.innerHTML = clips.length
    ? clips.map((clip, k) => `<option value="${k}"${k === instance.clipIndex ? ' selected' : ''}>${escapeHtml(clip.name || `Clip ${k + 1}`)} · ${clip.duration.toFixed(2)}s</option>`).join('')
    : '<option value="0">No clips yet — click + to add</option>';
  el.animClip.disabled = !clips.length;
  el.animPlay.disabled = !clips.length;
  el.animRestart.disabled = !clips.length;
  el.animSpeed.disabled = !clips.length;
  el.animPlay.classList.toggle('is-playing', instance.playing);
  el.animPlay.innerHTML = `${icon(instance.playing ? 'pause' : 'play')}<span>${instance.playing ? 'Pause' : 'Preview'}</span>`;
  el.animSpeed.value = String(instance.speed);

  // Storyboard walk link on Step 1 card
  if (el.storyWalkLink && el.storyWalkText) {
    el.storyWalkLink.classList.toggle('is-active', walkActive);
    if (walkActive) {
      const anchorPos = instance.walkAnchor ? instance.walkAnchor.position : instance.object.position;
      const anchorQuat = instance.walkAnchor ? instance.walkAnchor.quaternion : instance.object.quaternion;
      const info = summarizeWalk(clipOf(instance), walk, anchorPos, anchorQuat, getStrideInfo(instance));
      el.storyWalkText.textContent = `Walking ${info.totalDistance.toFixed(1)}m (${info.totalDuration.toFixed(1)}s) · Edit path`;
    } else {
      el.storyWalkText.textContent = 'Standing in place · Add walk path';
    }
  }

  // End behaviour pills (Hold / Loop / Reset)
  el.endPills?.querySelectorAll('[data-end]').forEach((b) => {
    const active = b.dataset.end === sAnim.endMode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  el.startDelay.value = String(sAnim.startDelay);
  el.delayNow.textContent = `Use ${s.sceneTime.toFixed(1)}s`;

  // Target character dropdown (for 1-click Face / Walk To!)
  const others = s.instances.filter((i) => i !== instance && i.object.visible);
  el.targetRow.hidden = others.length === 0 || !clips.length;
  if (others.length) {
    const prev = el.targetSelect.value;
    el.targetSelect.innerHTML = others.map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`).join('');
    if (others.some((o) => String(o.id) === prev)) el.targetSelect.value = prev;
  }

  // Chained action steps in clean 2-row storyboard cards with visual connectors
  el.stepsList.innerHTML = sAnim.steps.map((st, idx) => `
    <div class="aa-story-arrow" aria-hidden="true">↓</div>
    <div class="aa-story-card" data-step-idx="${idx}">
      <div class="aa-story-top">
        <span class="aa-story-badge">${idx + 2}</span>
        <select data-step-clip class="aa-select" aria-label="Step ${idx + 2} animation">${clips.map((c, k) => `<option value="${k}"${k === st.clipIndex ? ' selected' : ''}>${escapeHtml(c.name || `Clip ${k + 1}`)} · ${c.duration.toFixed(2)}s</option>`).join('')}</select>
        <button type="button" class="aa-step-del" data-step-del="${idx}" title="Remove step" aria-label="Remove step">${icon('x')}</button>
      </div>
      <div class="aa-story-sub">
        <label class="aa-inline-num" title="Pause before playing this step">
          <span>Wait</span>
          <input type="number" min="0" max="30" step="0.1" value="${st.wait}" data-step-wait>
          <em>s</em>
        </label>
        <span class="aa-story-hint">after step ${idx + 1}</span>
      </div>
    </div>`).join('');

  const isDrawing = s.mode === 'walkpath';
  el.walkPill.textContent = walk.mode === 'off' ? 'OFF' : walk.mode === 'waypoints' ? `${walk.waypoints.length} PTS` : walk.mode.toUpperCase();
  el.walkPill.classList.toggle('is-on', walk.mode !== 'off');
  el.walkModes?.querySelectorAll('[data-walk-mode]').forEach((b) => {
    const active = b.dataset.walkMode === walk.mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
    b.disabled = !clips.length;
  });
  el.walkFwdPills?.querySelectorAll('[data-fwd]').forEach((b) => {
    const active = b.dataset.fwd === walk.forward;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  el.walkDraw.classList.toggle('is-drawing', isDrawing);
  el.walkDraw.disabled = !clips.length;
  el.walkDraw.innerHTML = `${icon(isDrawing ? 'check' : 'walk')}${isDrawing ? 'Done Plotting Points' : 'Click Floor to Plot Points'}`;
  el.walkDist.value = String(walk.distance);
  if (el.walkDistSlider) el.walkDistSlider.value = String(Math.min(25, walk.distance));
  el.walkDistWrap.hidden = walk.mode === 'waypoints';
  if (el.walkWpSection) el.walkWpSection.hidden = walk.mode !== 'waypoints';
  el.walkWpUndo.disabled = !walk.waypoints.length;
  el.walkWpClear.disabled = !walk.waypoints.length;
  el.walkLoop.checked = Boolean(walk.closeLoop);
  el.walkDrift.checked = Boolean(walk.stripDrift);
  el.walkSeam.checked = Boolean(walk.blendSeam);
  el.walkOpts.hidden = walk.mode === 'off';
  updateWalkMeta(instance);
}

async function attachClipsToSelected(files) {
  const instance = primary();
  if (!instance || !(instance.source.skinned || instance.source.clips.length)) {
    toast('Select a rigged character first to add animation clips.', 'error');
    return;
  }
  const { jobs } = groupFiles(files);
  if (!jobs.length) { toast('Choose a .glb, .gltf or .fbx animation file.', 'error'); return; }
  let totalAdded = 0;
  setBusy(true, `Adding animation to ${instance.name}…`);
  try {
    for (const job of jobs) {
      let loaded;
      try {
        loaded = await loadClipsFromFiles(job);
      } catch (error) {
        toast(`Could not read ${job[0].name}: ${error.message}`, 'error');
        continue;
      }
      try {
        if (!loaded.clips.length) {
          toast(`${job[0].name} has no animation clips.`, 'error');
          continue;
        }
        const adapted = loaded.clips.map((clip) => adaptClip(clip, instance.source.template)).filter(Boolean);
        if (!adapted.length) {
          toast(`${job[0].name} rig does not match ${instance.name}.`, 'error');
          continue;
        }
        const names = new Set(instance.source.clips.map((c) => c.name));
        for (const clip of adapted) {
          let name = clip.name;
          for (let n = 2; names.has(name); n++) name = `${clip.name} ${n}`;
          clip.name = name;
          names.add(name);
          instance.source.clips.push(clip);
        }
        totalAdded += adapted.length;
      } finally {
        loaded.dispose();
      }
    }
  } finally {
    setBusy(false);
  }
  if (totalAdded > 0) {
    instance.clipIndex = instance.source.clips.length - totalAdded;
    s.animExpanded = true;
    stopMixer(instance);
    playAnimation(instance);
    commit();
    renderLibrary();
    renderOutliner();
    updateAnimPanel();
    toast(`Added ${totalAdded} clip${totalAdded === 1 ? '' : 's'} to ${instance.name}`);
  }
}

async function handleViewportFiles(files, dropPoint = null) {
  const instance = primary();
  const rigged = instance && (instance.source.skinned || instance.source.clips.length);
  const { jobs } = groupFiles(files);
  if (!jobs.length) { toast('Drop a .glb, .gltf, .fbx or .obj file.', 'error'); return; }

  // If a single animation-only file (0 meshes, has clips) is dropped while a rigged character is selected,
  // attach its clips directly to that character. Otherwise import & place the dropped model(s) on the floor!
  if (rigged && jobs.length === 1) {
    setBusy(true, `Inspecting ${jobs[0][0].name}…`);
    let hasMesh = true;
    let hasClips = false;
    try {
      const probe = await loadClipsFromFiles(jobs[0]);
      try {
        hasMesh = false;
        probe.model.traverse((n) => { if (n.isMesh) hasMesh = true; });
        hasClips = probe.clips.length > 0;
      } finally {
        probe.dispose();
      }
    } catch {
      // Let importFiles handle any error reporting cleanly
    } finally {
      setBusy(false);
    }
    if (!hasMesh && hasClips) {
      await attachClipsToSelected(jobs[0]);
      return;
    }
  }
  await importFiles(files, { place: true, dropPoint });
}

function showDropOverlay(kind) {
  let label = 'Drop to place on floor';
  if (kind === 'files') {
    label = 'Drop 3D models to place on floor';
  } else if (s.draggingAssetId) {
    const asset = s.assets.find((a) => a.id === s.draggingAssetId);
    if (asset) label = `Drop to place ${asset.name}`;
  }
  el.dropLabel.textContent = label;
  el.dropOverlay.hidden = false;
}

function hideDropOverlay() { el.dropOverlay.hidden = true; }

// ---------------------------------------------------------------- ground

function applyGround() {
  const texture = s.groundId === 'custom' ? s.customTexture : s.groundId === 'none' ? null : getGroundTexture(s.groundId);
  viewer.setGroundTexture(s.groundId, texture);
  el.groundTexture.value = s.groundId;
  const source = texture?.image;
  el.planePreview.style.backgroundImage = source?.toDataURL ? `url(${source.toDataURL('image/jpeg', 0.7)})` : '';
  el.planePreview.classList.toggle('is-textured', Boolean(texture));
}

function setPlaneSizeValue(size) {
  const min = ARRANGER_CONFIG.minPlaneSize ?? ARRANGER_CONFIG.planeSizes[0];
  const max = ARRANGER_CONFIG.maxPlaneSize ?? ARRANGER_CONFIG.planeSizes[ARRANGER_CONFIG.planeSizes.length - 1];
  s.planeSize = THREE.MathUtils.clamp(Math.round(size), min, max);
  viewer.setPlaneSize(s.planeSize);
  el.planeSize.textContent = `${s.planeSize}m × ${s.planeSize}m`;
  el.planeDown.disabled = s.planeSize <= min;
  el.planeUp.disabled = s.planeSize >= max;
  if (el.planePlus5) el.planePlus5.disabled = s.planeSize >= max;
  if (el.headerStatus) {
    const visibleCount = s.instances.filter((i) => i.object.visible).length;
    el.headerStatus.textContent = `${visibleCount} object${visibleCount === 1 ? '' : 's'} · ${s.planeSize}m × ${s.planeSize}m`;
  }
}

function stepPlane(direction) {
  const sizes = ARRANGER_CONFIG.planeSizes;
  let next = s.planeSize;
  if (direction > 0) {
    next = sizes.find((v) => v > s.planeSize) ?? sizes[sizes.length - 1];
  } else if (direction < 0) {
    for (let i = sizes.length - 1; i >= 0; i -= 1) {
      if (sizes[i] < s.planeSize) { next = sizes[i]; break; }
    }
  }
  setPlaneSizeValue(next);
}

function addFloorTiles(count = ARRANGER_CONFIG.floorTileStep || 5) {
  const before = s.planeSize;
  setPlaneSizeValue(s.planeSize + count);
  if (s.planeSize > before) {
    toast(`Floor expanded by +${s.planeSize - before} tiles (${s.planeSize}m × ${s.planeSize}m).`);
  }
}

function setGridVisible(visible) {
  viewer.setGridVisible(visible);
  el.gridVisible.checked = visible;
  el.gridToggle.classList.toggle('is-on', visible);
}

// ---------------------------------------------------------------- export

async function exportSelection() {
  const selected = selectedInstances();
  if (!selected.length) return;
  const name = selected.length === 1 ? selected[0].name : 'selection';
  await runExport(selected, { name, prefixClips: selected.length > 1 });
}

async function exportWholeScene() {
  const visible = s.instances.filter((i) => i.object.visible);
  if (!visible.length) { toast('Nothing visible to export.', 'error'); return; }
  const includeGround = el.includeGround.checked;
  const ground = includeGround
    ? { size: s.planeSize, material: viewer.groundMaterial.map ? viewer.groundMaterial : viewer.baseMaterial }
    : null;
  const animated = visible.filter((i) => i.source.clips.length).length;
  await runExport(visible, { name: 'assetbench_scene', ground, prefixClips: animated > 1 });
}

async function runExport(instances, options) {
  setBusy(true, `Exporting ${s.format.toUpperCase()}…`);
  try {
    const result = await exportInstances(instances, { ...options, format: s.format });
    downloadBlob(result.blob, result.filename);
    const lost = result.lost?.length ? ` (${result.lost.join(', ')} not supported in ${s.format.toUpperCase()})` : '';
    toast(`Exported ${result.filename}${lost}`);
  } catch (error) {
    console.error('[Arranger] export', error);
    toast(`Export failed: ${error.message || error}`, 'error');
  } finally {
    setBusy(false);
  }
}

// ---------------------------------------------------------------- ui

function renderAll() {
  syncStarterFloor();
  // Steps light up naturally as the workflow progresses.
  const hasAssets = s.assets.length > 0;
  const hasInstances = s.instances.length > 0;
  el.q('[data-tab="import"]').classList.toggle('is-done', hasAssets);
  el.q('[data-tab="import"]').classList.toggle('is-active', !hasAssets);
  el.q('[data-tab="arrange"]').classList.toggle('is-done', hasInstances);
  el.q('[data-tab="arrange"]').classList.toggle('is-active', hasAssets);
  el.q('[data-tab="export"]').classList.toggle('is-active', false);
  renderLibrary();
  renderOutliner();
  updateSelectionUi();
}

function updateSelectionUi() {
  const selected = selectedInstances();
  const main = primary();
  const has = selected.length > 0;
  el.transformTarget.textContent = main ? (selected.length > 1 ? `${main.name} +${selected.length - 1}` : main.name) : 'Nothing selected';
  el.snapFloor.disabled = !has;
  if (el.selectAll) el.selectAll.disabled = s.instances.filter((i) => i.object.visible).length === 0;
  if (el.clearScene) el.clearScene.disabled = s.instances.length === 0;
  el.qa('.aa-transform [data-action], .aa-toolbar [data-action], .aa-arrange [data-action]').forEach((button) => {
    const needs = { 'align-x': 2, 'align-z': 2, arrange: 2, distribute: 3 }[button.dataset.action] || 1;
    button.disabled = selected.length < needs;
  });
  el.arrangeMeta.textContent = `${selected.length} selected`;
  el.q('#aa-arrange').classList.toggle('is-open', selected.length > 1);
  el.downloadSelected.disabled = !has;
  el.selectedMeta.textContent = has ? `${selected.length} object${selected.length === 1 ? '' : 's'}` : 'Nothing selected';
  const visibleCount = s.instances.filter((i) => i.object.visible).length;
  el.exportScene.disabled = !visibleCount;
  if (el.headerExport) el.headerExport.disabled = !visibleCount;
  if (el.headerStatus) {
    el.headerStatus.textContent = `${visibleCount} object${visibleCount === 1 ? '' : 's'} · ${s.planeSize}m × ${s.planeSize}m`;
  }
  el.sceneMeta.textContent = visibleCount ? `${visibleCount} object${visibleCount === 1 ? '' : 's'} combined` : 'All visible objects combined';
  el.hint.hidden = s.instances.length > 0;
  updateTransformPanel();
  updateAnimPanel();
  updatePhysicsUi();
  renderOutlinerSelection();
}

/** Selection-only outliner refresh, without rebuilding rows. */
function renderOutlinerSelection() {
  const selected = new Set(s.selection);
  const main = primary();
  el.outliner.querySelectorAll('[data-instance]').forEach((row) => {
    const id = Number(row.dataset.instance);
    row.classList.toggle('is-selected', selected.has(id));
    row.classList.toggle('is-primary', main?.id === id);
    row.setAttribute('aria-selected', String(selected.has(id)));
  });
  el.outliner.querySelector('.is-primary')?.scrollIntoView({ block: 'nearest' });
}

function setBusy(busy, label = 'Working…') {
  s.busy = busy;
  el.busy.hidden = !busy;
  el.busyLabel.textContent = label;
}

function toast(message, kind = 'info') {
  const node = document.createElement('div');
  node.className = `aa-toast aa-toast--${kind}`;
  node.textContent = message;
  el.toasts.appendChild(node);
  while (el.toasts.children.length > 4) el.toasts.firstChild.remove();
  setTimeout(() => node.classList.add('is-leaving'), kind === 'error' ? 5200 : 3200);
  setTimeout(() => node.remove(), kind === 'error' ? 5600 : 3600);
}

function flash(node) {
  node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  node.classList.remove('is-flash');
  void node.offsetWidth;
  node.classList.add('is-flash');
}

function escapeHtml(value) { return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escapeAttr(value) { return escapeHtml(value).replace(/"/g, '&quot;'); }
