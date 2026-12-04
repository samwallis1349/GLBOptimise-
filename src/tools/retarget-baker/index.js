import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import variablesCssUrl from '../rig-inspector/styles/variables.css?url';
import retargetBakerCssUrl from './retarget-baker.css?url';
import toolIdentityCssUrl from '../../shared/components/toolIdentity.css?url';
import { renderToolIdentity } from '../../shared/components/ToolIdentity.js';

import {
  HUMANOID_SLOTS,
  autoFillChainMapping,
  buildBoneMapping,
  detectHumanoid,
  loadCharacterMappingFromStorage,
  parseMappingJson,
  restoreTransforms,
  saveCharacterMappingToStorage,
  serializeMappingJson,
  snapshotTransforms,
} from './skeleton.js';
import { retargetClip, sortClipsIdleFirst } from './retarget.js';
import {
  exportCombinedFbx,
  exportCombinedGlb,
  exportMotionOnlyGlb,
  loadRigOrAnimationFiles,
  saveBytes,
} from './loaders.js';
import { buildDemoPresetFiles } from './presets.js';
import {
  MIXAMO_CATEGORIES,
  MIXAMO_LIBRARY,
  MIXAMO_PACKS,
  fetchLibraryClipFile,
  getLibraryClipById,
} from './mixamoLibrary.js';

const METHOD_LABELS = {
  vrm: 'VRM humanoid labels',
  'shape+names': 'Skeleton shape, confirmed by bone names',
  shape: 'Skeleton shape (topology)',
  none: 'Non-humanoid (top-most bone carries motion)',
};

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function mount(container) {
  const stylesheets = [variablesCssUrl, retargetBakerCssUrl, toolIdentityCssUrl].map(injectStylesheet);

  container.innerHTML = `
    <div class="rb-page">
      <div class="rb-identity" id="rbIdentity"></div>

      <div class="rb-notice" id="rbNotice" hidden>
        <span id="rbNoticeText"></span>
        <button type="button" class="rb-btn rb-btn--sm" id="rbNoticeClose">Dismiss</button>
      </div>

      <div class="rb-shell">
        <!-- Left: 3D Preview Stage (Target Character + Amber Source Skeleton on Grid) -->
        <div class="rb-stage-card">
          <div class="rb-viewport" id="rbViewport">
            <div class="rb-hud-top">
              <span class="rb-badge" id="rbStageBadge">Drop a character &amp; animation, or try a preset</span>
              <div class="rb-hud-actions">
                <button type="button" class="rb-icon-btn is-active" id="rbSkelToggle">Skeletons</button>
                <!-- 3 Dec 2026 (user: "on each retarget tool make sure there is a snap to grid option obviously"): visible toggle, mirrors the Advanced option -->
                <button type="button" class="rb-icon-btn is-active" id="rbSnapToggle" aria-pressed="true" title="Snap to grid: moves the clip up or down so the lowest foot sits on the grid">Snap to grid</button>
                <button type="button" class="rb-icon-btn" id="rbResetCamBtn">Frame</button>
              </div>
            </div>
            <div class="rb-legend-bar">
              <span><i class="rb-dot rb-dot--target"></i>Target character (baked)</span>
              <span><i class="rb-dot rb-dot--source"></i>Source skeleton (amber)</span>
            </div>
          </div>

          <div class="rb-transport">
            <button type="button" class="rb-btn rb-btn--sm" id="rbPlayBtn">Pause</button>
            <input type="range" class="rb-scrub" id="rbScrub" min="0" max="1000" value="0" aria-label="Scrub timeline" />
            <span class="rb-time" id="rbTime">0.00 / 0.00s</span>
            <select class="rb-speed-select" id="rbSpeedSelect" aria-label="Playback speed">
              <option value="0.25">0.25×</option>
              <option value="0.5">0.5×</option>
              <option value="1" selected>1×</option>
              <option value="1.5">1.5×</option>
              <option value="2">2×</option>
            </select>
          </div>
        </div>

        <!-- Right: 3-Step Workflow -->
        <aside class="rb-panel">
          <!-- STEP 1: CHARACTER -->
          <section class="rb-step" id="rbStep1">
            <div class="rb-step-header">
              <h2 class="rb-step-title"><span class="rb-step-num">1</span> Character</h2>
              <span class="rb-clip-meta" id="rbCharFileLabel">GLB, glTF, FBX, VRM, Collada</span>
            </div>

            <label class="rb-drop" id="rbCharDrop">
              <input type="file" id="rbCharInput" accept=".glb,.gltf,.fbx,.vrm,.dae,.zip" />
              <strong>Drag &amp; drop your own rigged character</strong>
              <span>or click to choose (.glb, .gltf, .fbx, .vrm, .dae)</span>
            </label>

            <div class="rb-sample-bar">
              <span class="rb-clip-meta">Quick demos:</span>
              <button type="button" class="rb-btn rb-btn--sm" data-demo-preset="cc-mixamo">CC ← Mixamo Walk</button>
              <button type="button" class="rb-btn rb-btn--sm" data-demo-preset="generic-bvh">Generic Bone.### ← BVH</button>
              <button type="button" class="rb-btn rb-btn--sm" data-demo-preset="meshy-zip">Meshy A-Pose ← ZIP Pack</button>
              <button type="button" class="rb-btn rb-btn--sm" data-demo-preset="mixamo-fast">Mixamo ← Mixamo</button>
            </div>

            <div class="rb-meta-card" id="rbCharMeta" hidden>
              <div class="rb-meta-grid">
                <div class="rb-meta-item">
                  <span class="rb-meta-label">Bones</span>
                  <span class="rb-meta-value" id="rbBoneCount">0</span>
                </div>
                <div class="rb-meta-item">
                  <span class="rb-meta-label">Detected Hips</span>
                  <span class="rb-meta-value" id="rbHipsName">—</span>
                </div>
                <div class="rb-meta-item">
                  <span class="rb-meta-label">How Found</span>
                  <span class="rb-meta-value" id="rbDetectMethod">—</span>
                </div>
              </div>
              <div id="rbExistingClipsWrap" hidden style="margin-top:0.65rem;padding-top:0.6rem;border-top:1px solid rgba(148,163,184,0.12);">
                <div class="rb-meta-label" style="margin-bottom:0.35rem;">Clips already on character (keep ticked to include)</div>
                <div class="rb-clip-list" id="rbExistingClipsList"></div>
              </div>
            </div>
          </section>

          <!-- STEP 2: ANIMATIONS -->
          <section class="rb-step" id="rbStep2">
            <div class="rb-step-header">
              <h2 class="rb-step-title"><span class="rb-step-num">2</span> Animations</h2>
              <span class="rb-clip-meta" id="rbAnimCountLabel">FBX, GLB, BVH, VRMA, DAE, ZIP</span>
            </div>

            <label class="rb-drop" id="rbAnimDrop">
              <input type="file" id="rbAnimInput" accept=".fbx,.glb,.gltf,.bvh,.vrma,.dae,.zip" multiple />
              <strong>Drop one or many animation files or a .zip pack</strong>
              <span>Each clip is auto-named, mapped and previewed</span>
            </label>

            <div class="rb-library" id="rbMixamoLibrary">
              <div class="rb-library-head">
                <span class="rb-library-title">Mixamo Motion Library <span class="rb-library-badge">${MIXAMO_LIBRARY.length} clips</span></span>
                <div class="rb-library-packs">
                  ${Object.entries(MIXAMO_PACKS)
                    .map(([packId, pack]) => `<button type="button" class="rb-btn rb-btn--sm" data-mixamo-pack="${packId}">${escapeHtml(pack.label)}</button>`)
                    .join('')}
                </div>
              </div>
              <div class="rb-library-tabs" id="rbLibraryTabs" role="tablist" aria-label="Animation categories">
                ${MIXAMO_CATEGORIES.map((cat, idx) => {
                  const cnt = cat.id === 'all' ? MIXAMO_LIBRARY.length : MIXAMO_LIBRARY.filter((c) => c.category === cat.id).length;
                  return `<button type="button" class="rb-lib-tab${idx === 0 ? ' is-active' : ''}" data-lib-cat="${cat.id}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}">${escapeHtml(cat.label)} (${cnt})</button>`;
                }).join('')}
              </div>
              <div class="rb-library-grid" id="rbLibraryGrid"></div>
            </div>

            <div class="rb-clip-list" id="rbAnimClipList"></div>

            <!-- Auto-filled Bone Mapping Table + Manual Dropdowns -->
            <details class="rb-details" id="rbMappingDetails" hidden>
              <summary>
                <span>Bone Mapping (<span id="rbMappedCount">0</span> bones mapped)</span>
                <span class="rb-clip-meta">Auto-filled · Click to inspect or override</span>
              </summary>
              <div class="rb-details-body">
                <div class="rb-mapping-actions">
                  <span class="rb-clip-meta">Mapping the first bone of a tail/wing/ear chain auto-fills the rest.</span>
                  <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                    <button type="button" class="rb-btn rb-btn--sm" id="rbAiMapBtn" style="border-color:rgba(251,191,36,.5);color:#fbbf24;">✨ AI Auto-Map</button>
                    <button type="button" class="rb-btn rb-btn--sm" id="rbSaveMapBtn">Save JSON</button>
                    <label class="rb-btn rb-btn--sm" style="cursor:pointer;">
                      Load JSON
                      <input type="file" id="rbLoadMapInput" accept=".json,application/json" style="display:none;" />
                    </label>
                    <button type="button" class="rb-btn rb-btn--sm" id="rbResetMapBtn">Auto</button>
                  </div>
                </div>
                <div class="rb-mapping-table-wrap">
                  <table class="rb-mapping-table">
                    <thead>
                      <tr>
                        <th>Slot / Character Bone</th>
                        <th>Source Animation Bone</th>
                      </tr>
                    </thead>
                    <tbody id="rbMappingTableBody"></tbody>
                  </table>
                </div>
              </div>
            </details>

            <!-- Advanced Options -->
            <details class="rb-details" id="rbAdvancedDetails">
              <summary>
                <span>Advanced options</span>
                <span class="rb-clip-meta">Rest pose, root motion, snap to floor, IK, mirror, FPS &amp; trim</span>
              </summary>
              <div class="rb-details-body">
                <div class="rb-options-grid">
                  <label class="rb-check-label">
                    <input type="checkbox" id="rbOptAlignRest" checked />
                    <span>Line up rest poses (turns bones to match source rest direction — T-pose ↔ A-pose)</span>
                  </label>

                  <label class="rb-check-label">
                    <input type="checkbox" id="rbOptLockFeet" />
                    <span>Lock feet to the ground (two-bone leg IK during planted frames)</span>
                  </label>

                  <label class="rb-check-label">
                    <input type="checkbox" id="rbOptSnapFloor" checked /><!-- 2 Dec 2026 (user: "make sure snap to grid is on both retarget tools"): on by default -->
                    <span>Snap to grid / floor (moves the whole clip up or down so the lowest foot touches the ground - fixes floating or sinking)</span>
                  </label>

                  <label class="rb-check-label">
                    <input type="checkbox" id="rbOptKeepHands" />
                    <span>Keep hands on target (hands stay relative to chest, scaled by arm length)</span>
                  </label>

                  <label class="rb-check-label">
                    <input type="checkbox" id="rbOptMirror" />
                    <span>Mirror animation left ↔ right</span>
                  </label>

                  <label class="rb-field">
                    <span>Source rest pose</span>
                    <select id="rbOptRestMode">
                      <option value="auto" selected>Automatic (bind or scene)</option>
                      <option value="bind">Skin bind pose</option>
                      <option value="scene">File default pose</option>
                      <option value="first-frame">First frame of clip</option>
                      <option value="t-pose">Force T-pose</option>
                    </select>
                  </label>

                  <label class="rb-field">
                    <span>Root motion</span>
                    <select id="rbOptRootMotion">
                      <option value="keep" selected>Keep root motion</option>
                      <option value="in-place">In place (lock XZ)</option>
                      <option value="root-bone">Move onto root bone</option>
                    </select>
                  </label>

                  <label class="rb-field">
                    <span>Frame rate</span>
                    <select id="rbOptFps">
                      <option value="0" selected>Automatic (source keys)</option>
                      <option value="24">24 fps</option>
                      <option value="30">30 fps</option>
                      <option value="60">60 fps</option>
                    </select>
                  </label>

                  <div class="rb-field">
                    <span>Trim start / end (s)</span>
                    <div style="display:flex;gap:0.35rem;">
                      <input type="number" id="rbOptTrimStart" min="0" step="0.05" placeholder="Start 0.0" style="width:50%;" />
                      <input type="number" id="rbOptTrimEnd" min="0" step="0.05" placeholder="End (full)" style="width:50%;" />
                    </div>
                  </div>
                </div>
              </div>
            </details>
          </section>

          <!-- STEP 3: BAKE & DOWNLOAD -->
          <section class="rb-step" id="rbStep3">
            <div class="rb-step-header">
              <h2 class="rb-step-title"><span class="rb-step-num">3</span> Bake &amp; Download</h2>
              <button type="button" class="rb-btn rb-btn--sm rb-btn--amber" id="rbBakeBtn" disabled>Bake Ticked Clips</button>
            </div>

            <div class="rb-download-row">
              <button type="button" class="rb-btn rb-btn--primary" id="rbDownloadGlbBtn" disabled>Download GLB (all clips)</button>
              <button type="button" class="rb-btn" id="rbDownloadFbxBtn" disabled>Download FBX (all clips)</button>
            </div>

            <div class="rb-report-list" id="rbReportList"></div>
          </section>
        </aside>
      </div>
    </div>
  `;

  renderToolIdentity(container.querySelector('#rbIdentity'), {
    mark: 'rig-skeleton',
    eyebrow: 'Any animation onto any rigged character',
    title: 'Retarget',
    accentTitle: 'Baker',
    description: 'Retarget and bake animations from Mixamo, BVH, VRM, AccuRig or Unreal onto your own character — right in the browser.',
  });

  const el = {
    notice: container.querySelector('#rbNotice'),
    noticeText: container.querySelector('#rbNoticeText'),
    noticeClose: container.querySelector('#rbNoticeClose'),
    viewport: container.querySelector('#rbViewport'),
    stageBadge: container.querySelector('#rbStageBadge'),
    skelToggle: container.querySelector('#rbSkelToggle'),
    snapToggle: container.querySelector('#rbSnapToggle'),
    resetCamBtn: container.querySelector('#rbResetCamBtn'),
    playBtn: container.querySelector('#rbPlayBtn'),
    scrub: container.querySelector('#rbScrub'),
    time: container.querySelector('#rbTime'),
    speedSelect: container.querySelector('#rbSpeedSelect'),

    charDrop: container.querySelector('#rbCharDrop'),
    charInput: container.querySelector('#rbCharInput'),
    charFileLabel: container.querySelector('#rbCharFileLabel'),
    charMeta: container.querySelector('#rbCharMeta'),
    boneCount: container.querySelector('#rbBoneCount'),
    hipsName: container.querySelector('#rbHipsName'),
    detectMethod: container.querySelector('#rbDetectMethod'),
    existingClipsWrap: container.querySelector('#rbExistingClipsWrap'),
    existingClipsList: container.querySelector('#rbExistingClipsList'),

    animDrop: container.querySelector('#rbAnimDrop'),
    animInput: container.querySelector('#rbAnimInput'),
    animCountLabel: container.querySelector('#rbAnimCountLabel'),
    animClipList: container.querySelector('#rbAnimClipList'),
    mixamoLibrary: container.querySelector('#rbMixamoLibrary'),
    libraryTabs: container.querySelector('#rbLibraryTabs'),
    libraryGrid: container.querySelector('#rbLibraryGrid'),

    mappingDetails: container.querySelector('#rbMappingDetails'),
    mappedCount: container.querySelector('#rbMappedCount'),
    mappingTableBody: container.querySelector('#rbMappingTableBody'),
    aiMapBtn: container.querySelector('#rbAiMapBtn'),
    saveMapBtn: container.querySelector('#rbSaveMapBtn'),
    loadMapInput: container.querySelector('#rbLoadMapInput'),
    resetMapBtn: container.querySelector('#rbResetMapBtn'),

    optAlignRest: container.querySelector('#rbOptAlignRest'),
    optLockFeet: container.querySelector('#rbOptLockFeet'),
    optSnapFloor: container.querySelector('#rbOptSnapFloor'),
    optKeepHands: container.querySelector('#rbOptKeepHands'),
    optMirror: container.querySelector('#rbOptMirror'),
    optRestMode: container.querySelector('#rbOptRestMode'),
    optRootMotion: container.querySelector('#rbOptRootMotion'),
    optFps: container.querySelector('#rbOptFps'),
    optTrimStart: container.querySelector('#rbOptTrimStart'),
    optTrimEnd: container.querySelector('#rbOptTrimEnd'),

    bakeBtn: container.querySelector('#rbBakeBtn'),
    downloadGlbBtn: container.querySelector('#rbDownloadGlbBtn'),
    downloadFbxBtn: container.querySelector('#rbDownloadFbxBtn'),
    reportList: container.querySelector('#rbReportList'),
  };

  // Application State
  const state = {
    character: null, // { scene, baseSnap, detection, fileName, existingClips: [{ clip, enabled, name }] }
    animEntries: [], // [{ id, sourceScene, sourceBaseSnap, sourceClip, fileName, name, enabled, bakedClip, report, mapping }]
    customMapping: {}, // { [targetBoneName]: sourceBoneName }
    activePreviewEntryId: null,
    playing: true,
    scrubbing: false,
    speed: 1,
    showSkeletons: true,
  };

  function showNotice(msg) {
    el.noticeText.textContent = msg;
    el.notice.hidden = false;
  }
  el.noticeClose.addEventListener('click', () => {
    el.notice.hidden = true;
  });

  // --------------------------------------------------------- Three.js Stage
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camera.position.set(0, 1.35, 3.4);

  let renderer = null;
  let controls = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.viewport.appendChild(renderer.domElement);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.9, 0);
    controls.enableDamping = true;
    controls.update();
  } catch {
    /* Headless / no-WebGL fallback */
  }

  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.25));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
  dirLight.position.set(3, 6, 4);
  scene.add(dirLight);

  const grid = new THREE.GridHelper(8, 16, 0x38bdf8, 0x1e293b);
  grid.position.y = 0;
  scene.add(grid);

  const targetStageGroup = new THREE.Group();
  const sourceStageGroup = new THREE.Group();
  const helpersGroup = new THREE.Group();
  scene.add(targetStageGroup, sourceStageGroup, helpersGroup);

  let targetMixer = null;
  let sourceMixer = null;
  let targetAction = null;
  let sourceAction = null;
  let targetSkelHelper = null;
  let sourceSkelHelper = null;
  let sourceJointMeshes = [];

  function resizeViewport() {
    if (!renderer) return;
    const w = Math.max(1, el.viewport.clientWidth || 640);
    const h = Math.max(1, el.viewport.clientHeight || 500);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeViewport) : null;
  ro?.observe(el.viewport);
  resizeViewport();
  window.addEventListener('resize', resizeViewport);

  function rebuildSourceJointDisplay(sourceRoot, scaleFactor) {
    sourceJointMeshes = [];
    const bones = [];
    sourceRoot.traverse((o) => {
      if (o.isBone) bones.push(o);
    });
    const sphereGeom = new THREE.SphereGeometry(0.018, 8, 8);
    const sphereMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (const bone of bones) {
      const m = new THREE.Mesh(sphereGeom, sphereMat);
      helpersGroup.add(m);
      sourceJointMeshes.push({ bone, mesh: m, scaleFactor });
    }
  }

  function clearPreviewHelpers() {
    if (targetSkelHelper) {
      helpersGroup.remove(targetSkelHelper);
      targetSkelHelper.dispose?.();
      targetSkelHelper = null;
    }
    if (sourceSkelHelper) {
      helpersGroup.remove(sourceSkelHelper);
      sourceSkelHelper.dispose?.();
      sourceSkelHelper = null;
    }
    for (const jm of sourceJointMeshes) {
      helpersGroup.remove(jm.mesh);
    }
    sourceJointMeshes = [];
  }

  let stageCharHeight = 1.7;
  let stageHipsBone = null;
  const stageRestHipsPos = new THREE.Vector3();
  const prevFollowOffset = new THREE.Vector3();

  /**
   * Positions the character and the source skeleton side-by-side on the grid (y = 0)
   * and starts synced AnimationMixers for both.
   */
  function updateStagePreview(entry = null) {
    targetMixer?.stopAllAction();
    sourceMixer?.stopAllAction();
    targetMixer = null;
    sourceMixer = null;
    targetAction = null;
    sourceAction = null;
    stageHipsBone = null;
    prevFollowOffset.set(0, 0, 0);
    clearPreviewHelpers();
    targetStageGroup.clear();
    sourceStageGroup.clear();

    if (!state.character) return;

    const charScene = state.character.scene;
    restoreTransforms(charScene, state.character.baseSnap);
    charScene.updateMatrixWorld(true);

    // Measure character floor so its feet stand cleanly at y = 0 on the grid
    const charDet = state.character.detection;
    const charBox = new THREE.Box3().setFromObject(charScene);
    const charFloorY = !charBox.isEmpty() ? Math.min(charBox.min.y, charDet.floorY) : charDet.floorY;
    const charHeight = Math.max(0.4, (!charBox.isEmpty() ? charBox.max.y - charFloorY : charDet.hipHeight * 1.8));
    stageCharHeight = charHeight;

    const sideOffset = entry ? charHeight * 0.45 : 0;
    targetStageGroup.position.set(-sideOffset, -charFloorY, 0);
    targetStageGroup.add(charScene);
    targetStageGroup.updateMatrixWorld(true);

    stageHipsBone = (charDet.slots?.hips && charScene.getObjectByName(charDet.slots.hips)) || null;
    if (stageHipsBone) {
      stageHipsBone.getWorldPosition(stageRestHipsPos);
    } else {
      stageRestHipsPos.set(-sideOffset, charHeight * 0.52, 0);
    }

    targetSkelHelper = new THREE.SkeletonHelper(charScene);
    if (targetSkelHelper.material) {
      targetSkelHelper.material.color.setHex(0x38bdf8);
      targetSkelHelper.material.transparent = true;
      targetSkelHelper.material.opacity = 0.75;
    }
    targetSkelHelper.visible = state.showSkeletons;
    helpersGroup.add(targetSkelHelper);

    if (entry && entry.bakedClip) {
      targetMixer = new THREE.AnimationMixer(charScene);
      targetAction = targetMixer.clipAction(entry.bakedClip);
      targetAction.play();

      // Place source skeleton (amber) beside the character on the grid (y = 0)
      const srcScene = entry.sourceScene;
      restoreTransforms(srcScene, entry.sourceBaseSnap);

      // Hide any source meshes so the source displays cleanly as an amber skeleton
      srcScene.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) o.visible = false;
      });

      const srcDet = detectHumanoid(srcScene, {
        restMode: getOptions().sourceRestMode,
        firstFrameClip: entry.sourceClip,
      });

      // Evaluate frame 0 of source clip to find where the source feet stand on the grid
      const srcMixerTmp = new THREE.AnimationMixer(srcScene);
      const actTmp = srcMixerTmp.clipAction(entry.sourceClip);
      actTmp.play();
      srcMixerTmp.setTime(0);
      srcScene.updateMatrixWorld(true);

      let srcMinY = Infinity;
      for (const b of srcDet.restPose.bones) {
        const y = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).y;
        if (y < srcMinY) srcMinY = y;
      }
      if (!Number.isFinite(srcMinY)) srcMinY = srcDet.floorY;

      let srcMaxY = -Infinity;
      for (const b of srcDet.restPose.bones) {
        const y = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).y;
        if (y > srcMaxY) srcMaxY = y;
      }
      const srcSpan = Math.max(0.05, srcMaxY - srcMinY);
      const scaleToMatch = charHeight / srcSpan;

      restoreTransforms(srcScene, entry.sourceBaseSnap);
      sourceStageGroup.scale.setScalar(scaleToMatch);
      sourceStageGroup.position.set(sideOffset, -srcMinY * scaleToMatch, 0);
      sourceStageGroup.add(srcScene);
      sourceStageGroup.updateMatrixWorld(true);

      sourceSkelHelper = new THREE.SkeletonHelper(srcScene);
      if (sourceSkelHelper.material) {
        sourceSkelHelper.material.color.setHex(0xfbbf24);
      }
      sourceSkelHelper.visible = true;
      helpersGroup.add(sourceSkelHelper);
      rebuildSourceJointDisplay(srcScene, scaleToMatch);

      sourceMixer = new THREE.AnimationMixer(srcScene);
      sourceAction = sourceMixer.clipAction(entry.sourceClip);
      sourceAction.play();

      el.stageBadge.textContent = `Previewing: ${entry.name} (${entry.bakedClip.duration.toFixed(2)}s)`;
    } else if (state.character.existingClips.length > 0) {
      const firstExisting = state.character.existingClips[0].clip;
      targetMixer = new THREE.AnimationMixer(charScene);
      targetAction = targetMixer.clipAction(firstExisting);
      targetAction.play();
      el.stageBadge.textContent = `${state.character.fileName} · ${firstExisting.name}`;
    } else {
      el.stageBadge.textContent = `${state.character.fileName} (${charDet.boneCount} bones)`;
    }

    frameCamera(charHeight);
  }

  function frameCamera(charHeight = 1.7) {
    if (!controls) return;
    prevFollowOffset.set(0, 0, 0);
    controls.target.set(0, charHeight * 0.52, 0);
    camera.position.set(0, charHeight * 0.72, charHeight * 2.1);
    controls.update();
  }

  // Render loop
  let rafId = 0;
  let lastTime = performance.now();
  const tmpHipsPos = new THREE.Vector3();
  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    if (state.playing && !state.scrubbing) {
      targetMixer?.update(dt * state.speed);
      sourceMixer?.update(dt * state.speed);
    }

    targetStageGroup.updateMatrixWorld(true);
    sourceStageGroup.updateMatrixWorld(true);

    if (stageHipsBone && controls) {
      stageHipsBone.getWorldPosition(tmpHipsPos);
      const fx = tmpHipsPos.x - stageRestHipsPos.x;
      const fz = tmpHipsPos.z - stageRestHipsPos.z;
      const dx = fx - prevFollowOffset.x;
      const dz = fz - prevFollowOffset.z;
      if (Math.abs(dx) > 1e-5 || Math.abs(dz) > 1e-5) {
        controls.target.x += dx;
        controls.target.z += dz;
        camera.position.x += dx;
        camera.position.z += dz;
        prevFollowOffset.set(fx, 0, fz);
      }
    }

    for (const jm of sourceJointMeshes) {
      jm.mesh.visible = state.showSkeletons;
      jm.mesh.position.setFromMatrixPosition(jm.bone.matrixWorld);
    }

    if (targetAction) {
      const clip = targetAction.getClip();
      const dur = Math.max(0.001, clip.duration || 0.001);
      const cur = targetAction.time % dur;
      if (!state.scrubbing) {
        el.scrub.value = String(Math.round((cur / dur) * 1000));
      }
      el.time.textContent = `${cur.toFixed(2)} / ${clip.duration.toFixed(2)}s`;
    }

    controls?.update();
    renderer?.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  // --------------------------------------------------------- Transport Controls
  el.playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    el.playBtn.textContent = state.playing ? 'Pause' : 'Play';
  });

  el.scrub.addEventListener('input', () => {
    if (!targetAction) return;
    state.scrubbing = true;
    const dur = Math.max(0.001, targetAction.getClip().duration);
    const t = (Number(el.scrub.value) / 1000) * dur;
    targetAction.time = t;
    targetMixer?.update(0);
    if (sourceAction) {
      const sDur = Math.max(0.001, sourceAction.getClip().duration);
      sourceAction.time = Math.min(sDur, t + (Number(el.optTrimStart.value) || 0));
      sourceMixer?.update(0);
    }
    el.time.textContent = `${t.toFixed(2)} / ${dur.toFixed(2)}s`;
  });

  el.scrub.addEventListener('change', () => {
    state.scrubbing = false;
  });

  el.speedSelect.addEventListener('change', () => {
    state.speed = Number(el.speedSelect.value) || 1;
  });

  el.skelToggle.addEventListener('click', () => {
    state.showSkeletons = !state.showSkeletons;
    el.skelToggle.classList.toggle('is-active', state.showSkeletons);
    if (targetSkelHelper) targetSkelHelper.visible = state.showSkeletons;
    if (sourceSkelHelper) sourceSkelHelper.visible = state.showSkeletons;
  });

  el.resetCamBtn.addEventListener('click', () => frameCamera());

  // --------------------------------------------------------- Options Getter
  function getOptions() {
    const trimStart = el.optTrimStart.value !== '' ? Number(el.optTrimStart.value) : 0;
    const trimEnd = el.optTrimEnd.value !== '' ? Number(el.optTrimEnd.value) : null;
    return {
      alignRestPose: el.optAlignRest.checked,
      lockFeet: el.optLockFeet.checked,
      snapToFloor: el.optSnapFloor.checked,
      keepHands: el.optKeepHands.checked,
      mirror: el.optMirror.checked,
      sourceRestMode: el.optRestMode.value,
      rootMotion: el.optRootMotion.value,
      fps: Number(el.optFps.value) || 0,
      trimStart,
      trimEnd,
      customMapping: state.customMapping,
    };
  }

  // --------------------------------------------------------- Step 1: Load Character
  async function handleCharacterFiles(fileList) {
    try {
      el.notice.hidden = true;
      const loadedList = await loadRigOrAnimationFiles(fileList);
      const loaded = loadedList[0];
      const baseSnap = snapshotTransforms(loaded.scene);
      const detection = detectHumanoid(loaded.scene);

      if (detection.boneCount === 0) {
        showNotice('This model has no skeleton bones. Drop a rigged character (GLB, FBX, VRM or Collada).');
        return;
      }

      // Restore remembered mapping for this character if present in localStorage
      const savedMap = loadCharacterMappingFromStorage(detection);
      state.customMapping = savedMap && typeof savedMap === 'object' ? savedMap : {};

      state.character = {
        scene: loaded.scene,
        baseSnap,
        detection,
        fileName: loaded.fileName,
        existingClips: (loaded.clips || []).map((clip) => ({
          clip,
          name: clip.name,
          enabled: true,
        })),
      };

      el.charFileLabel.textContent = loaded.fileName;
      el.charMeta.hidden = false;
      el.boneCount.textContent = String(detection.boneCount);
      el.hipsName.textContent = detection.hips || 'Unplaced (pick in Bone Mapping)';
      el.detectMethod.textContent = METHOD_LABELS[detection.method] || detection.method;

      renderExistingCharacterClips();

      if (state.animEntries.length > 0) {
        bakeAllClips();
      } else {
        updateStagePreview(null);
        updateStep3Buttons();
      }
    } catch (err) {
      showNotice(`Could not load character: ${err?.message || err}`);
    }
  }

  function renderExistingCharacterClips() {
    const existing = state.character?.existingClips || [];
    if (existing.length === 0) {
      el.existingClipsWrap.hidden = true;
      el.existingClipsList.innerHTML = '';
      return;
    }
    el.existingClipsWrap.hidden = false;
    el.existingClipsList.innerHTML = existing
      .map(
        (item, idx) => `
        <div class="rb-clip-row">
          <input type="checkbox" data-existing-idx="${idx}" ${item.enabled ? 'checked' : ''} aria-label="Keep ${escapeHtml(item.name)}" />
          <span style="flex:1;font-weight:600;">${escapeHtml(item.name)}</span>
          <span class="rb-clip-meta">${item.clip.duration.toFixed(2)}s</span>
        </div>
      `
      )
      .join('');

    el.existingClipsList.querySelectorAll('[data-existing-idx]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.existingIdx);
        if (state.character?.existingClips[idx]) {
          state.character.existingClips[idx].enabled = cb.checked;
          updateStep3Buttons();
        }
      });
    });
  }

  // --------------------------------------------------------- Step 2: Load Animations
  let entryCounter = 1;
  async function handleAnimationFiles(fileList, { isDemo = false } = {}) {
    try {
      el.notice.hidden = true;
      const loadedList = await loadRigOrAnimationFiles(fileList);
      let added = 0;
      let firstAddedId = null;

      if (!isDemo && state.animEntries.length > 0 && state.animEntries.every((e) => e.isDemo)) {
        state.animEntries = [];
      }

      for (const loaded of loadedList) {
        const clips = loaded.clips || [];
        if (clips.length === 0) continue;
        for (const clip of clips) {
          const clonedScene = loaded.scene;
          const baseSnap = snapshotTransforms(clonedScene);
          const id = `anim_${entryCounter++}`;
          if (!firstAddedId) firstAddedId = id;
          state.animEntries.push({
            id,
            sourceScene: clonedScene,
            sourceBaseSnap: baseSnap,
            sourceClip: clip,
            fileName: loaded.fileName,
            name: clip.name,
            enabled: true,
            isDemo,
            bakedClip: null,
            report: null,
            mapping: null,
          });
          added++;
        }
      }

      if (added === 0) {
        showNotice('No animation clips were found in the dropped file(s).');
        return;
      }

      if (firstAddedId) {
        state.activePreviewEntryId = firstAddedId;
      }

      el.animCountLabel.textContent = `${state.animEntries.length} clip${state.animEntries.length === 1 ? '' : 's'} loaded`;
      renderAnimationClipList();

      if (state.character) {
        bakeAllClips();
      } else {
        showNotice('Animations loaded! Now drop a rigged character in Step 1 to retarget and preview.');
      }
    } catch (err) {
      showNotice(`Could not load animations: ${err?.message || err}`);
    }
  }

  function renderAnimationClipList() {
    el.animClipList.innerHTML = state.animEntries
      .map(
        (entry) => `
        <div class="rb-clip-row ${entry.id === state.activePreviewEntryId ? 'is-active' : ''}" data-entry-row="${entry.id}">
          <input type="checkbox" data-anim-check="${entry.id}" ${entry.enabled ? 'checked' : ''} aria-label="Include ${escapeHtml(entry.name)}" />
          <input type="text" class="rb-clip-name-input" data-anim-name="${entry.id}" value="${escapeHtml(entry.name)}" aria-label="Clip name" />
          <span class="rb-clip-meta">${entry.sourceClip.duration.toFixed(2)}s</span>
          <button type="button" class="rb-btn rb-btn--sm" data-preview-clip="${entry.id}">Preview</button>
        </div>
      `
      )
      .join('');

    el.animClipList.querySelectorAll('[data-anim-check]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const entry = state.animEntries.find((e) => e.id === cb.dataset.animCheck);
        if (entry) {
          entry.enabled = cb.checked;
          bakeAllClips();
        }
      });
    });

    el.animClipList.querySelectorAll('[data-anim-name]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const entry = state.animEntries.find((e) => e.id === inp.dataset.animName);
        if (entry) {
          entry.name = inp.value.trim() || entry.name;
          if (entry.bakedClip) entry.bakedClip.name = entry.name;
          if (entry.report) entry.report.clipName = entry.name;
          renderReports();
        }
      });
    });

    el.animClipList.querySelectorAll('[data-preview-clip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = state.animEntries.find((e) => e.id === btn.dataset.previewClip);
        if (!entry) return;
        state.activePreviewEntryId = entry.id;
        renderAnimationClipList();
        if (state.character) {
          if (!entry.bakedClip) bakeSingleEntry(entry);
          updateStagePreview(entry);
          renderMappingTable(entry);
        }
      });
    });

    renderMixamoLibrary();
  }

  // --------------------------------------------------------- Built-in Mixamo Motion Library
  let activeLibraryCat = 'all';
  const loadingLibraryIds = new Set();
  let disposed = false;

  function renderMixamoLibrary() {
    if (!el.libraryGrid) return;
    const loadedFiles = new Set(state.animEntries.map((e) => e.fileName));
    const visible = activeLibraryCat === 'all'
      ? MIXAMO_LIBRARY
      : MIXAMO_LIBRARY.filter((c) => c.category === activeLibraryCat);

    el.libraryGrid.innerHTML = visible
      .map((clip) => {
        const isLoaded = loadedFiles.has(clip.file);
        const isLoading = loadingLibraryIds.has(clip.id);
        return `
          <button
            type="button"
            class="rb-lib-chip${isLoaded ? ' is-loaded' : ''}"
            data-lib-clip="${clip.id}"
            title="${escapeHtml(clip.name)} (${escapeHtml(clip.rig)}) — click to ${isLoaded ? 'preview' : 'add & retarget'}"
            ${isLoading ? 'disabled' : ''}
          >
            <span>${escapeHtml(clip.name)}</span>
            <span class="rb-lib-chip__tag">${isLoading ? '…' : isLoaded ? '✓' : '+'}</span>
          </button>
        `;
      })
      .join('');
  }

  async function addLibraryClips(clipIds) {
    const clips = clipIds.map(getLibraryClipById).filter(Boolean);
    if (!clips.length) return;

    // If a single already-loaded clip is clicked, jump straight to previewing it.
    if (clips.length === 1) {
      const existing = state.animEntries.find((e) => e.fileName === clips[0].file);
      if (existing) {
        state.activePreviewEntryId = existing.id;
        renderAnimationClipList();
        if (state.character) {
          if (!existing.bakedClip) bakeSingleEntry(existing);
          updateStagePreview(existing);
          renderMappingTable(existing);
        }
        return;
      }
    }

    const loadedFiles = new Set(state.animEntries.map((e) => e.fileName));
    const toFetch = clips.filter((c) => !loadedFiles.has(c.file) && !loadingLibraryIds.has(c.id));
    if (!toFetch.length) return;

    for (const c of toFetch) loadingLibraryIds.add(c.id);
    renderMixamoLibrary();

    try {
      const files = await Promise.all(toFetch.map((c) => fetchLibraryClipFile(c)));
      if (disposed) return;
      await handleAnimationFiles(files, { isDemo: false });
    } catch (err) {
      if (!disposed) showNotice(`Could not load Mixamo clip: ${err?.message || err}`);
    } finally {
      for (const c of toFetch) loadingLibraryIds.delete(c.id);
      if (!disposed) renderMixamoLibrary();
    }
  }

  el.libraryTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lib-cat]');
    if (!btn) return;
    activeLibraryCat = btn.dataset.libCat || 'all';
    el.libraryTabs.querySelectorAll('[data-lib-cat]').forEach((tab) => {
      const active = tab.dataset.libCat === activeLibraryCat;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    renderMixamoLibrary();
  });

  el.libraryGrid?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lib-clip]');
    if (!btn || btn.disabled) return;
    addLibraryClips([btn.dataset.libClip]);
  });

  el.mixamoLibrary?.querySelectorAll('[data-mixamo-pack]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pack = MIXAMO_PACKS[btn.dataset.mixamoPack];
      if (!pack) return;
      btn.disabled = true;
      try {
        await addLibraryClips(pack.ids);
      } finally {
        if (!disposed) btn.disabled = false;
      }
    });
  });

  renderMixamoLibrary();

  // --------------------------------------------------------- Bone Mapping Table
  function renderMappingTable(entry) {
    if (!state.character || !entry) {
      el.mappingDetails.hidden = true;
      return;
    }

    const opts = getOptions();
    restoreTransforms(entry.sourceScene, entry.sourceBaseSnap);
    const sourceDet = detectHumanoid(entry.sourceScene, {
      restMode: opts.sourceRestMode,
      firstFrameClip: entry.sourceClip,
    });
    const targetDet = state.character.detection;
    const mapping = buildBoneMapping(sourceDet, targetDet, state.customMapping);

    const sourceBoneNames = sourceDet.restPose.bones.map((b) => b.name);
    const targetBones = targetDet.restPose.bones;
    const slotLabelByTargetBone = new Map();
    for (const slot of HUMANOID_SLOTS) {
      const tb = targetDet.slots?.[slot.id];
      if (tb) slotLabelByTargetBone.set(tb, slot.label);
    }

    const mappedCount = Object.keys(mapping.targetToSource).length;
    el.mappedCount.textContent = String(mappedCount);
    el.mappingDetails.hidden = false;

    el.mappingTableBody.innerHTML = targetBones
      .map((tb) => {
        const currentSource = mapping.targetToSource[tb.name] || '';
        const slotLabel = slotLabelByTargetBone.get(tb.name);
        const optionsHtml = [
          `<option value="">— Unmapped —</option>`,
          ...sourceBoneNames.map(
            (sb) => `<option value="${escapeHtml(sb)}" ${sb === currentSource ? 'selected' : ''}>${escapeHtml(sb)}</option>`
          ),
        ].join('');

        return `
          <tr>
            <td>
              <strong>${escapeHtml(tb.name)}</strong>
              ${slotLabel ? `<div class="rb-clip-meta">${escapeHtml(slotLabel)}</div>` : ''}
            </td>
            <td>
              <select class="rb-mapping-select" data-map-target="${escapeHtml(tb.name)}">
                ${optionsHtml}
              </select>
            </td>
          </tr>
        `;
      })
      .join('');

    el.mappingTableBody.querySelectorAll('[data-map-target]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const tBoneName = sel.dataset.mapTarget;
        const sBoneName = sel.value;
        if (!sBoneName) {
          state.customMapping[tBoneName] = '';
        } else {
          autoFillChainMapping(state.customMapping, sourceDet, targetDet, sBoneName, tBoneName);
        }
        saveCharacterMappingToStorage(targetDet, state.customMapping);
        bakeAllClips();
      });
    });
  }

  el.saveMapBtn.addEventListener('click', () => {
    if (!state.character) return;
    const activeEntry =
      state.animEntries.find((e) => e.id === state.activePreviewEntryId) || state.animEntries[0];
    const mapToSave = activeEntry?.mapping?.targetToSource || state.customMapping;
    const json = serializeMappingJson(mapToSave, { character: state.character.fileName });
    saveBytes(new TextEncoder().encode(json), `${state.character.fileName.replace(/\.[^.]+$/, '')}-mapping.json`, 'application/json');
  });

  el.loadMapInput.addEventListener('change', async () => {
    const file = el.loadMapInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loadedMap = parseMappingJson(text);
      state.customMapping = { ...loadedMap };
      if (state.character) {
        saveCharacterMappingToStorage(state.character.detection, state.customMapping);
        bakeAllClips();
      }
    } catch (err) {
      showNotice(`Invalid mapping JSON: ${err?.message || err}`);
    } finally {
      el.loadMapInput.value = '';
    }
  });

  el.resetMapBtn.addEventListener('click', () => {
    state.customMapping = {};
    if (state.character) {
      saveCharacterMappingToStorage(state.character.detection, {});
      bakeAllClips();
    }
  });

  // Free AI Bone Auto-Mapper (POST /api/ai/bone-map)
  el.aiMapBtn?.addEventListener('click', async () => {
    if (!state.character) return showNotice('Load a target character first.');
    const activeEntry = state.animEntries.find((e) => e.id === state.activePreviewEntryId) || state.animEntries[0];
    if (!activeEntry) return showNotice('Load at least one source animation clip first.');
    el.aiMapBtn.disabled = true;
    const origLabel = el.aiMapBtn.textContent;
    el.aiMapBtn.textContent = 'Mapping…';
    try {
      const bones = [];
      state.character.scene.traverse((o) => {
        if (o.isBone) bones.push({ name: o.name, parent: o.parent?.isBone ? o.parent.name : '' });
      });
      const slots = HUMANOID_SLOTS.map((s) => s.id);
      const res = await fetch('/api/ai/bone-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bones, slots }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const srcDetect = detectHumanoid(activeEntry.sourceScene);
      const nextMap = { ...state.customMapping };
      let applied = 0;
      for (const [slotId, targetBone] of Object.entries(data.mapping || {})) {
        const srcBone = srcDetect?.slotToBone?.[slotId];
        if (targetBone && srcBone) {
          nextMap[targetBone] = srcBone;
          applied++;
        }
      }
      state.customMapping = nextMap;
      saveCharacterMappingToStorage(state.character.detection, state.customMapping);
      bakeAllClips();
      showNotice(`✨ AI mapped ${applied} humanoid bones${data.notes ? ` — ${data.notes}` : ''}.`);
    } catch (err) {
      showNotice(`AI bone mapping failed: ${err?.message || err}`);
    } finally {
      el.aiMapBtn.disabled = false;
      el.aiMapBtn.textContent = origLabel;
    }
  });

  // --------------------------------------------------------- Step 3: Bake & Reports
  function bakeSingleEntry(entry) {
    if (!state.character) return;
    restoreTransforms(entry.sourceScene, entry.sourceBaseSnap);
    restoreTransforms(state.character.scene, state.character.baseSnap);

    const opts = getOptions();
    const res = retargetClip(entry.sourceScene, state.character.scene, entry.sourceClip, {
      ...opts,
      targetDetection: state.character.detection,
      clipName: entry.name,
      fileName: entry.fileName,
    });
    entry.bakedClip = res.clip;
    entry.report = res.report;
    entry.mapping = res.mapping;
  }

  function bakeAllClips() {
    if (!state.character) return;

    const ticked = state.animEntries.filter((e) => e.enabled);
    for (const entry of ticked) {
      bakeSingleEntry(entry);
    }

    const active =
      ticked.find((e) => e.id === state.activePreviewEntryId) ||
      ticked[0] ||
      null;
    state.activePreviewEntryId = active?.id || null;

    renderAnimationClipList();
    if (active) renderMappingTable(active);
    updateStagePreview(active);
    renderReports();
    updateStep3Buttons();
  }

  function updateStep3Buttons() {
    const hasChar = Boolean(state.character);
    const tickedAnims = state.animEntries.filter((e) => e.enabled && e.bakedClip);
    const keptExisting = (state.character?.existingClips || []).filter((e) => e.enabled);
    const canExport = hasChar && (tickedAnims.length > 0 || keptExisting.length > 0);

    el.bakeBtn.disabled = !hasChar || state.animEntries.length === 0;
    el.downloadGlbBtn.disabled = !canExport;
    el.downloadFbxBtn.disabled = !canExport;
  }

  function renderReports() {
    const ticked = state.animEntries.filter((e) => e.enabled && e.report);
    if (ticked.length === 0) {
      el.reportList.innerHTML = '';
      return;
    }

    const lockFeetOn = el.optLockFeet.checked;

    el.reportList.innerHTML = ticked
      .map((entry) => {
        const r = entry.report;
        const notesHtml = r.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
        const warnsHtml = r.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('');
        const showFixFootBtn = r.footSliding?.detected && !lockFeetOn;

        return `
          <div class="rb-report-card" data-report-card="${entry.id}">
            <div class="rb-report-head">
              <span class="rb-report-title">${escapeHtml(r.clipName)} <span class="rb-clip-meta">(${r.duration}s · ${r.trackCount} tracks)</span></span>
              <div style="display:flex;gap:0.35rem;">
                ${
                  showFixFootBtn
                    ? `<button type="button" class="rb-btn rb-btn--sm rb-btn--amber" data-fix-foot-lock="${entry.id}">Fix with foot locking</button>`
                    : ''
                }
                <button type="button" class="rb-btn rb-btn--sm" data-download-motion="${entry.id}">Motion-only GLB</button>
              </div>
            </div>
            ${notesHtml ? `<ul class="rb-report-notes">${notesHtml}</ul>` : ''}
            ${warnsHtml ? `<ul class="rb-report-warnings">${warnsHtml}</ul>` : ''}
          </div>
        `;
      })
      .join('');

    el.reportList.querySelectorAll('[data-fix-foot-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        el.optLockFeet.checked = true;
        bakeAllClips();
      });
    });

    el.reportList.querySelectorAll('[data-download-motion]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const entry = state.animEntries.find((e) => e.id === btn.dataset.downloadMotion);
        if (!entry?.bakedClip || !state.character) return;
        btn.disabled = true;
        try {
          restoreTransforms(state.character.scene, state.character.baseSnap);
          const bytes = await exportMotionOnlyGlb(state.character.scene, entry.bakedClip);
          const safeName = entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'motion';
          saveBytes(bytes, `${safeName}-motion.glb`, 'model/gltf-binary');
        } catch (err) {
          showNotice(`Motion GLB export failed: ${err?.message || err}`);
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  function collectAllFinalClips() {
    const keptExisting = (state.character?.existingClips || [])
      .filter((e) => e.enabled)
      .map((e) => e.clip);
    const baked = state.animEntries
      .filter((e) => e.enabled && e.bakedClip)
      .map((e) => e.bakedClip);
    return sortClipsIdleFirst([...keptExisting, ...baked]);
  }

  el.bakeBtn.addEventListener('click', () => bakeAllClips());

  el.downloadGlbBtn.addEventListener('click', async () => {
    if (!state.character) return;
    el.downloadGlbBtn.disabled = true;
    try {
      restoreTransforms(state.character.scene, state.character.baseSnap);
      const allClips = collectAllFinalClips();
      const bytes = await exportCombinedGlb(state.character.scene, allClips);
      const base = state.character.fileName.replace(/\.[^.]+$/, '') || 'character';
      saveBytes(bytes, `${base}-retargeted.glb`, 'model/gltf-binary');
    } catch (err) {
      showNotice(`GLB export failed: ${err?.message || err}`);
    } finally {
      el.downloadGlbBtn.disabled = false;
    }
  });

  el.downloadFbxBtn.addEventListener('click', async () => {
    if (!state.character) return;
    el.downloadFbxBtn.disabled = true;
    try {
      restoreTransforms(state.character.scene, state.character.baseSnap);
      const allClips = collectAllFinalClips();
      const bytes = await exportCombinedFbx(state.character.scene, allClips);
      const base = state.character.fileName.replace(/\.[^.]+$/, '') || 'character';
      saveBytes(bytes, `${base}-retargeted.fbx`, 'application/octet-stream');
    } catch (err) {
      showNotice(`FBX export failed: ${err?.message || err}`);
    } finally {
      el.downloadFbxBtn.disabled = false;
    }
  });

  // Snap to grid toggle in the viewport HUD drives the same checkbox as Advanced options
  const syncSnapToggle = () => {
    el.snapToggle.classList.toggle('is-active', el.optSnapFloor.checked);
    el.snapToggle.setAttribute('aria-pressed', String(el.optSnapFloor.checked));
  };
  el.snapToggle.addEventListener('click', () => {
    el.optSnapFloor.checked = !el.optSnapFloor.checked;
    el.optSnapFloor.dispatchEvent(new Event('change'));
  });
  el.optSnapFloor.addEventListener('change', syncSnapToggle);
  syncSnapToggle();

  // Re-bake automatically whenever an advanced option changes
  [
    el.optAlignRest,
    el.optLockFeet,
    el.optSnapFloor,
    el.optKeepHands,
    el.optMirror,
    el.optRestMode,
    el.optRootMotion,
    el.optFps,
    el.optTrimStart,
    el.optTrimEnd,
  ].forEach((ctrl) => {
    ctrl.addEventListener('change', () => {
      if (state.character && state.animEntries.length > 0) {
        bakeAllClips();
      }
    });
  });

  // --------------------------------------------------------- File Drop & Inputs
  function wireDropzone(dropEl, inputEl, onFiles) {
    inputEl.addEventListener('change', () => {
      if (inputEl.files?.length) {
        onFiles(inputEl.files);
        inputEl.value = '';
      }
    });
    dropEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropEl.classList.add('is-dragover');
    });
    dropEl.addEventListener('dragleave', () => {
      dropEl.classList.remove('is-dragover');
    });
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) {
        onFiles(e.dataTransfer.files);
      }
    });
  }

  wireDropzone(el.charDrop, el.charInput, handleCharacterFiles);
  wireDropzone(el.animDrop, el.animInput, handleAnimationFiles);

  // Wire Quick Demo Presets (also used by browser E2E checks)
  async function loadDemoPreset(presetId) {
    try {
      state.animEntries = [];
      state.customMapping = {};
      const { characterFile, animationFiles } = await buildDemoPresetFiles(presetId);
      await handleCharacterFiles([characterFile]);
      await handleAnimationFiles(animationFiles, { isDemo: true });
    } catch (err) {
      showNotice(`Preset load error: ${err?.message || err}`);
    }
  }

  // Deterministic preview frame stepper for automated video / screenshot capture
  if (typeof window !== 'undefined') {
    window.__rbSetPreviewTime = (timeSec, azimuthRad = null, distMultiplier = 1.95) => {
      state.playing = false;
      el.playBtn.textContent = 'PAUSE';
      if (targetAction && targetMixer) {
        const dur = Math.max(0.001, targetAction.getClip().duration || 0.001);
        const t = ((timeSec % dur) + dur) % dur;
        targetAction.paused = false;
        targetAction.time = t;
        targetMixer.update(0);
        el.scrub.value = String(Math.round((t / dur) * 1000));
        el.time.textContent = `${t.toFixed(2)} / ${dur.toFixed(2)}s`;
      }
      if (sourceAction && sourceMixer) {
        const dur = Math.max(0.001, sourceAction.getClip().duration || 0.001);
        const t = ((timeSec % dur) + dur) % dur;
        sourceAction.paused = false;
        sourceAction.time = t;
        sourceMixer.update(0);
      }
      targetStageGroup.updateMatrixWorld(true);
      sourceStageGroup.updateMatrixWorld(true);
      for (const jm of sourceJointMeshes) {
        jm.mesh.visible = state.showSkeletons;
        jm.mesh.position.setFromMatrixPosition(jm.bone.matrixWorld);
      }
      if (azimuthRad !== null && controls && state.character) {
        let fx = 0;
        let fz = 0;
        if (stageHipsBone) {
          stageHipsBone.getWorldPosition(tmpHipsPos);
          fx = tmpHipsPos.x - stageRestHipsPos.x;
          fz = tmpHipsPos.z - stageRestHipsPos.z;
          prevFollowOffset.set(fx, 0, fz);
        }
        const h = stageCharHeight || 1.7;
        const radius = h * distMultiplier;
        controls.target.set(fx, h * 0.52, fz);
        camera.position.set(
          fx + Math.sin(azimuthRad) * radius,
          h * 0.72,
          fz + Math.cos(azimuthRad) * radius
        );
      }
      controls?.update();
      renderer?.render(scene, camera);
    };
  }

  container.querySelectorAll('[data-demo-preset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const presetId = btn.dataset.demoPreset;
      btn.disabled = true;
      try {
        await loadDemoPreset(presetId);
      } finally {
        btn.disabled = false;
      }
    });
  });

  const STARTUP_ANIM_URL = '/animations/benchbot-dance02.fbx';
  // Load a default demo character + BenchBot Dance (else Tactical Run) animation on startup so the 3D viewport is immediately alive
  async function loadStartupDemo() {
    try {
      state.animEntries = [];
      state.customMapping = {};
      const { characterFile, animationFiles } = await buildDemoPresetFiles('cc-mixamo');
      if (disposed) return;
      await handleCharacterFiles([characterFile]);
      if (disposed) return;
      // 30 Nov (user: "put benchbot-dance02.fbx as an initial animation loaded in viewport next to model"): BenchBot's dance first
      try {
        const res = await fetch(STARTUP_ANIM_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const danceFile = new File([await res.arrayBuffer()], 'benchbot-dance02.fbx', { type: 'application/octet-stream' });
        if (disposed) return;
        await handleAnimationFiles([danceFile], { isDemo: true });
        return;
      } catch {
        // Fall back to Tactical Run, then the bundled synthetic walk
      }
      if (disposed) return;
      const tacticalRunClip = getLibraryClipById('tactical-run');
      if (tacticalRunClip) {
        try {
          const tacticalRunFile = await fetchLibraryClipFile(tacticalRunClip);
          if (disposed) return;
          await handleAnimationFiles([tacticalRunFile], { isDemo: true });
          return;
        } catch {
          // Fall back to the bundled synthetic walk clip if the library file cannot be fetched
        }
      }
      if (!disposed) {
        await handleAnimationFiles(animationFiles, { isDemo: true });
      }
    } catch (err) {
      if (!disposed) showNotice(`Preset load error: ${err?.message || err}`);
    }
  }
  loadStartupDemo();

  return () => {
    disposed = true;
    if (typeof window !== 'undefined') {
      delete window.__rbSetPreviewTime;
    }
    cancelAnimationFrame(rafId);
    ro?.disconnect();
    window.removeEventListener('resize', resizeViewport);
    targetMixer?.stopAllAction();
    sourceMixer?.stopAllAction();
    clearPreviewHelpers();
    controls?.dispose();
    renderer?.dispose();
    stylesheets.forEach((link) => link.remove());
  };
}
