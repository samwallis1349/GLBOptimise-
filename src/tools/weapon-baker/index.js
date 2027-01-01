import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import weaponBakerCssUrl from './weapon-baker.css?url';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';
import { COLLIDER_SHAPES, buildColliderWireframe, computeColliderFromObject3D } from '../../shared/physics/colliders.js';
import {
  applySocketTransform,
  computeAutoWeaponScale,
  defaultSocketTransform,
  findSocketBones,
  normalizeWeaponGrip,
} from './sockets.js';

const DEFAULT_CHARACTER_URL = '/vault/models/opt/benchbot.glb?v=20261211'; // 4 Dec 2026: BenchBot (RightHand / RightHandProp bones)
const WEAPONS_MANIFEST_URL = '/tools/weapon-baker/weapons/manifest.json';

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

// The default BenchBot (/vault/models/opt/) is meshopt-compressed, so GLTFLoader needs the
// decoders set (same setup as pages/vault/modelViewer.js), otherwise startup fails with
// "setMeshoptDecoder must be called before loading compressed files".
let dracoLoader = null;
function createGltfLoader() {
  const loader = new GLTFLoader();
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
  }
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

function loadModelFromUrl(url, extHint = 'glb') {
  return new Promise((resolve, reject) => {
    const ext = (extHint || url.split('.').pop() || 'glb').toLowerCase().split('?')[0];
    if (ext === 'obj') {
      new OBJLoader().load(url, (obj) => resolve({ scene: obj, animations: [] }), undefined, reject);
    } else if (ext === 'fbx') {
      new FBXLoader().load(url, (fbx) => resolve({ scene: fbx, animations: fbx.animations || [] }), undefined, reject);
    } else {
      createGltfLoader().load(url, (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }), undefined, reject);
    }
  });
}

async function loadModelFromFile(file) {
  const url = URL.createObjectURL(file);
  const ext = file.name.split('.').pop()?.toLowerCase() || 'glb';
  try {
    return await loadModelFromUrl(url, ext);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function measureHeight(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return 1.8;
  return Math.max(0.2, box.getSize(new THREE.Vector3()).y);
}

export function mount(container) {
  const stylesheets = [studioWorkbenchCssUrl, weaponBakerCssUrl].map(injectStylesheet);

  container.innerHTML = `
    <div class="wb-page ab-wb" id="wb-workbench">
      ${wbHeader({
        title: 'WEAPON ATTACH & BAKE',
        subtitle: 'ASSETBENCH.CO.UK · SOCKETS · GRIP TRANSFORM · RAPIER PHYSICS · GLB EXPORT',
        actionId: 'wbHeaderExportBtn',
        actionLabel: 'Bake &amp; Export GLB',
        statusId: 'wbCharBadge',
        statusText: 'Loading character…',
        disabled: true,
      })}

      ${wbPipeline(
        [
          { num: 1, label: 'Character', attrs: 'data-wb-step="character"' },
          { num: 2, label: 'Socket', active: true, attrs: 'data-wb-step="socket"' },
          { num: 3, label: 'Weapon', attrs: 'data-wb-step="weapon"' },
          { num: 4, label: 'Grip', attrs: 'data-wb-step="grip"' },
          { num: 5, label: 'Physics', attrs: 'data-wb-step="physics"' },
          { num: 6, label: 'Export GLB', attrs: 'data-wb-step="export"' },
        ],
        'Weapon Baker workflow steps'
      )}

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <section class="ab-wb__card" id="wbCardCharacter">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} 1. Character</span>
              <span class="ab-wb__check-badge" id="wbCharCheck" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb">${wbIcon(WB_ICONS.box)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="wbCharName">Loading BenchBot…</span>
                <span class="ab-wb__file-sub" id="wbCharMeta">.glb · .gltf · .fbx</span>
              </div>
            </div>
            <label class="wb-drop" id="wbCharDrop">
              <input type="file" id="wbCharInput" accept=".glb,.gltf,.fbx" />
              <strong>Drop your own character</strong>
              <span>or click to browse (.glb, .gltf, .fbx)</span>
            </label>
          </section>

          <section class="ab-wb__card ab-wb__card--amber" id="wbCardSocket">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.layers)} 2. Active Socket</span>
            </div>
            <div class="wb-slot-tabs">
              <button type="button" class="wb-slot-tab is-active" data-slot="right">Right Hand</button>
              <button type="button" class="wb-slot-tab" data-slot="left">Left Hand</button>
              <button type="button" class="wb-slot-tab" data-slot="back">Back</button>
            </div>
            <label class="wb-field">
              <span>Target Bone</span>
              <select id="wbBoneSelect"></select>
            </label>
          </section>

          <section class="ab-wb__card" id="wbCardWeapon">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sparkles)} 3. Weapon Library</span>
            </div>
            <div class="wb-weapon-grid ab-wb__scroll" id="wbWeaponGrid"></div>
            <label class="wb-drop" id="wbWeaponDrop">
              <input type="file" id="wbWeaponInput" accept=".glb,.gltf,.obj,.fbx" />
              <strong>Upload custom weapon</strong>
              <span>.glb · .gltf · .obj · .fbx</span>
            </label>
            <div class="wb-row">
              <button type="button" class="ab-wb__btn" id="wbClearSlotBtn">Clear</button>
              <button type="button" class="ab-wb__btn" id="wbFlipBtn">Flip 180°</button>
              <button type="button" class="ab-wb__btn" id="wbResetSocketBtn">Reset</button>
            </div>
          </section>
        </aside>

        <!-- ======================== CENTER 3D STAGE ======================== -->
        <main class="ab-wb__stage wb-stage-card">
          <div class="ab-wb__vbar">
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald" id="wbSkelBtn">${wbIcon(WB_ICONS.layers)} Skeleton</button>
            <button type="button" class="ab-wb__vbtn" id="wbFrameBtn">${wbIcon(WB_ICONS.reset)} Frame</button>
            <span class="ab-wb__vsep"></span>
            <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber" id="wbPlayBtn">Pause</button>
            <select id="wbClipSelect" class="wb-clip-select" aria-label="Animation clip"></select>
          </div>

          <div class="wb-viewport" id="wbViewport"></div>

          <div class="ab-wb__vfoot">
            <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
            <span class="wb-status" id="wbStatus"></span>
            <span class="ab-wb__vfoot-hint">Drag to orbit · Scroll to zoom</span>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <section class="ab-wb__card ab-wb__card--amber" id="wbCardGrip">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} 4. Grip &amp; Transform</span>
            </div>
            <div class="wb-xyz">
              <label>Pos X <input type="number" step="0.01" id="wbPosX" value="0" /></label>
              <label>Pos Y <input type="number" step="0.01" id="wbPosY" value="0" /></label>
              <label>Pos Z <input type="number" step="0.01" id="wbPosZ" value="0" /></label>
            </div>
            <div class="wb-xyz">
              <label>Rot X° <input type="number" step="5" id="wbRotX" value="90" /></label>
              <label>Rot Y° <input type="number" step="5" id="wbRotY" value="0" /></label>
              <label>Rot Z° <input type="number" step="5" id="wbRotZ" value="0" /></label>
            </div>
            <label class="wb-field">
              <span>Scale</span>
              <input type="number" step="0.05" min="0.05" max="500" id="wbScale" value="1" />
            </label>
          </section>

          <section class="ab-wb__card ab-wb__card--emerald" id="wbCardPhysics">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.play)} 5. Physics</span>
              <span class="wb-phys-pill">Rapier3D</span>
            </div>
            <label class="wb-field">
              <span>Collider</span>
              <select id="wbPhysShape">
                ${COLLIDER_SHAPES.map((sh) => `<option value="${sh.id}" title="${sh.description}">${sh.label}</option>`).join('')}
              </select>
            </label>
            <div class="wb-row wb-row--2">
              <button type="button" class="ab-wb__btn ab-wb__btn--amber-outline" id="wbDropBtn">Drop Weapon</button>
              <button type="button" class="ab-wb__btn" id="wbPutBackBtn" disabled>Put Back</button>
            </div>
            <button type="button" class="ab-wb__btn ab-wb__btn--block" id="wbColliderBtn">Show Collider</button>
            <p class="ab-wb__note">Drops a world-space physics copy onto Y = 0 to test collider shape &amp; resting orientation without altering the socket.</p>
          </section>

          <section class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Equipped Loadout</span>
            </div>
            <div class="ab-wb__kv-list">
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Right Hand</span>
                <span class="ab-wb__kv-v" id="wbSummaryRight">Empty</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Left Hand</span>
                <span class="ab-wb__kv-v" id="wbSummaryLeft">Empty</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Back</span>
                <span class="ab-wb__kv-v" id="wbSummaryBack">Empty</span>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Character Sockets</span>
          <span class="ab-wb__bottom-sub" id="wbBottomSub">Right Hand · 0 armed</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll">
          <button type="button" class="ab-wb__strip-card is-active" data-wb-bottom-slot="right">
            <span class="ab-wb__strip-title">Right Hand</span>
            <span class="ab-wb__strip-meta" id="wbStripRight">Empty</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-wb-bottom-slot="left">
            <span class="ab-wb__strip-title">Left Hand</span>
            <span class="ab-wb__strip-meta" id="wbStripLeft">Empty</span>
          </button>
          <button type="button" class="ab-wb__strip-card" data-wb-bottom-slot="back">
            <span class="ab-wb__strip-title">Back</span>
            <span class="ab-wb__strip-meta" id="wbStripBack">Empty</span>
          </button>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="wbExportBtn" disabled>
              ${wbIcon(WB_ICONS.download)} Bake &amp; Export GLB
            </button>
            <span class="ab-wb__ready-tag">✓ All animations preserved · Single GLB</span>
          </div>
        </div>
      </footer>
    </div>
  `;

  const vpEl = container.querySelector('#wbViewport');
  const charBadge = container.querySelector('#wbCharBadge');
  const charNameEl = container.querySelector('#wbCharName');
  const charMetaEl = container.querySelector('#wbCharMeta');
  const charCheckEl = container.querySelector('#wbCharCheck');
  const statusEl = container.querySelector('#wbStatus');
  const clipSelect = container.querySelector('#wbClipSelect');
  const playBtn = container.querySelector('#wbPlayBtn');
  const skelBtn = container.querySelector('#wbSkelBtn');
  const frameBtn = container.querySelector('#wbFrameBtn');
  const boneSelect = container.querySelector('#wbBoneSelect');
  const weaponGrid = container.querySelector('#wbWeaponGrid');
  const exportBtn = container.querySelector('#wbExportBtn');
  const headerExportBtn = container.querySelector('#wbHeaderExportBtn');
  const physShape = container.querySelector('#wbPhysShape');
  const dropBtn = container.querySelector('#wbDropBtn');
  const putBackBtn = container.querySelector('#wbPutBackBtn');
  const colliderBtn = container.querySelector('#wbColliderBtn');
  const bottomSubEl = container.querySelector('#wbBottomSub');
  const slotSummaryEls = {
    right: [container.querySelector('#wbSummaryRight'), container.querySelector('#wbStripRight')],
    left: [container.querySelector('#wbSummaryLeft'), container.querySelector('#wbStripLeft')],
    back: [container.querySelector('#wbSummaryBack'), container.querySelector('#wbStripBack')],
  };

  const inputs = {
    posX: container.querySelector('#wbPosX'),
    posY: container.querySelector('#wbPosY'),
    posZ: container.querySelector('#wbPosZ'),
    rotX: container.querySelector('#wbRotX'),
    rotY: container.querySelector('#wbRotY'),
    rotZ: container.querySelector('#wbRotZ'),
    scale: container.querySelector('#wbScale'),
  };

  // Three.js scene setup
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  vpEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);
  camera.position.set(1.6, 1.35, 2.6);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.9, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.8);
  keyLight.position.set(3, 5, 4);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
  rimLight.position.set(-3, 3, -3);
  scene.add(rimLight);
  scene.add(new THREE.GridHelper(6, 12, 0x334155, 0x1e293b));

  const state = {
    characterName: 'assetbench-robot',
    characterRoot: null,
    characterHeight: 1.8,
    clips: [],
    mixer: null,
    action: null,
    playing: true,
    skelHelper: null,
    showSkel: false,
    bones: { rightHand: null, leftHand: null, back: null, allBones: [] },
    activeSlot: 'right',
    slots: {
      right: { bone: null, holder: null, weaponId: null, weaponName: null, transform: defaultSocketTransform('right') },
      left: { bone: null, holder: null, weaponId: null, weaponName: null, transform: defaultSocketTransform('left') },
      back: { bone: null, holder: null, weaponId: null, weaponName: null, transform: defaultSocketTransform('back') },
    },
    manifest: [],
    // 5. Physics: a copy of the active weapon dropped beside the character (the real socket is never moved).
    phys: { sim: null, copy: null, wire: null, hiddenHolder: null, showCollider: false, startedAt: 0, reported: false, busy: false },
    raf: 0,
    disposed: false,
  };

  function setStatus(msg, kind = '') {
    statusEl.textContent = msg;
    statusEl.className = `wb-status${kind ? ` is-${kind}` : ''}`;
  }

  function resize() {
    if (state.disposed) return;
    const w = Math.max(1, vpEl.clientWidth);
    const h = Math.max(1, vpEl.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(vpEl);
  resize();

  function frameCharacter() {
    if (!state.characterRoot) return;
    const box = new THREE.Box3().setFromObject(state.characterRoot);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    controls.target.copy(center);
    camera.position.set(center.x + maxDim * 0.9, center.y + maxDim * 0.25, center.z + maxDim * 1.65);
    controls.update();
  }

  function syncTransformInputs() {
    const t = state.slots[state.activeSlot].transform;
    inputs.posX.value = String(t.posX);
    inputs.posY.value = String(t.posY);
    inputs.posZ.value = String(t.posZ);
    inputs.rotX.value = String(t.rotX);
    inputs.rotY.value = String(t.rotY);
    inputs.rotZ.value = String(t.rotZ);
    inputs.scale.value = String(t.scale);
  }

  function syncBoneDropdown() {
    const slot = state.slots[state.activeSlot];
    boneSelect.innerHTML = '';
    for (const b of state.bones.allBones) {
      const opt = document.createElement('option');
      opt.value = b.name;
      opt.textContent = b.name || '(unnamed bone)';
      if (slot.bone === b) opt.selected = true;
      boneSelect.appendChild(opt);
    }
    boneSelect.disabled = state.bones.allBones.length === 0;
  }

  function refreshWeaponButtons() {
    const activeWeaponId = state.slots[state.activeSlot].weaponId;
    weaponGrid.querySelectorAll('.wb-weapon-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.weaponId === activeWeaponId);
    });
    syncLoadoutChrome();
  }

  function syncExportDisabled(disabled) {
    exportBtn.disabled = disabled;
    if (headerExportBtn) headerExportBtn.disabled = disabled;
  }

  function syncLoadoutChrome() {
    const labels = { right: 'Right Hand', left: 'Left Hand', back: 'Back' };
    let armedCount = 0;
    for (const key of ['right', 'left', 'back']) {
      const name = state.slots[key].weaponName || 'Empty';
      if (state.slots[key].weaponName) armedCount += 1;
      for (const el of slotSummaryEls[key]) {
        if (!el) continue;
        el.textContent = name;
        el.classList.toggle('ab-wb__kv-v--emerald', Boolean(state.slots[key].weaponName));
      }
    }
    if (bottomSubEl) {
      bottomSubEl.textContent = `${labels[state.activeSlot]} · ${armedCount} armed`;
    }
    container.querySelectorAll('[data-wb-bottom-slot]').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.wbBottomSlot === state.activeSlot);
    });
  }

  function getBoneWorldScale(bone) {
    if (!bone) return 1;
    bone.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    return Math.max(1e-4, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
  }

  // ---------------------------------------------------------------- 5. Physics
  // Uses the shared GravityDrop (src/shared/physics/gravityDrop.js), the same Rapier engine and
  // collider shapes as Asset Arranger. Rapier only downloads on the first Drop.

  function removeColliderWire() {
    const { wire } = state.phys;
    if (!wire) return;
    scene.remove(wire);
    wire.geometry?.dispose?.();
    wire.material?.dispose?.();
    state.phys.wire = null;
  }

  function syncColliderWire() {
    const { copy, wire } = state.phys;
    if (!copy || !wire) return;
    copy.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    copy.matrixWorld.decompose(p, q, new THREE.Vector3());
    wire.position.copy(p);
    wire.quaternion.copy(q);
  }

  function buildColliderWire() {
    removeColliderWire();
    const { copy } = state.phys;
    if (!copy) return;
    const desc = computeColliderFromObject3D(copy, physShape.value);
    const wire = desc ? buildColliderWireframe(desc, 0x3ddc84) : null;
    if (!wire) return;
    wire.visible = state.phys.showCollider;
    scene.add(wire);
    state.phys.wire = wire;
    syncColliderWire();
  }

  function putBackWeapon({ quiet = false } = {}) {
    const ph = state.phys;
    ph.sim?.reset();
    removeColliderWire();
    if (ph.copy) {
      scene.remove(ph.copy);
      ph.copy = null;
    }
    if (ph.hiddenHolder) {
      ph.hiddenHolder.visible = true;
      ph.hiddenHolder = null;
    }
    putBackBtn.disabled = true;
    if (!quiet) setStatus('Weapon back in its socket.');
  }

  async function dropWeapon() {
    const ph = state.phys;
    if (ph.busy) return;
    const slot = state.slots[state.activeSlot];
    if (!slot.holder) {
      setStatus('Equip a weapon in this socket first.', 'err');
      return;
    }
    ph.busy = true;
    dropBtn.disabled = true;
    putBackWeapon({ quiet: true });
    try {
      if (!ph.sim) {
        setStatus('Loading physics…');
        const { GravityDrop } = await import('../../shared/physics/gravityDrop.js');
        ph.sim = new GravityDrop({ floorY: 0 });
      }
      if (state.disposed || !slot.holder) return;

      // World-space copy of the weapon as it sits in the hand right now.
      slot.holder.updateMatrixWorld(true);
      const copy = SkeletonUtils.clone(slot.holder);
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();
      slot.holder.matrixWorld.decompose(p, q, sc);
      copy.position.copy(p);
      copy.quaternion.copy(q);
      copy.scale.copy(sc);
      copy.visible = true;
      copy.name = `PhysicsDrop_${slot.weaponName || 'weapon'}`;
      scene.add(copy);
      copy.updateMatrixWorld(true);

      // Move it out in front of the character (towards the camera) so it lands in view, not inside the legs.
      if (state.characterRoot) {
        const charBox = new THREE.Box3().setFromObject(state.characterRoot);
        const wBox = new THREE.Box3().setFromObject(copy);
        const charCentre = charBox.getCenter(new THREE.Vector3());
        const wCentre = wBox.getCenter(new THREE.Vector3());
        copy.position.x += charCentre.x - wCentre.x;
        copy.position.z += charBox.max.z + state.characterHeight * 0.12 - wBox.min.z;
        copy.updateMatrixWorld(true);
      }

      slot.holder.visible = false;
      ph.hiddenHolder = slot.holder;
      ph.copy = copy;

      const res = await ph.sim.drop([copy], { shape: physShape.value, lift: true, tumble: true });
      if (!res.started) {
        putBackWeapon({ quiet: true });
        setStatus("Couldn't build a collider for this weapon.", 'err');
        return;
      }
      buildColliderWire();
      ph.startedAt = performance.now();
      ph.reported = false;
      putBackBtn.disabled = false;
      setStatus(`Dropping ${slot.weaponName || 'weapon'}…`);
    } catch (err) {
      putBackWeapon({ quiet: true });
      setStatus(`Physics couldn't start: ${err.message}`, 'err');
    } finally {
      ph.busy = false;
      dropBtn.disabled = false;
    }
  }

  /** One line once it settles: how long it took and how it came to rest. */
  function reportSettled() {
    const { copy } = state.phys;
    if (!copy) return;
    const secs = ((performance.now() - state.phys.startedAt) / 1000).toFixed(1);
    const size = new THREE.Box3().setFromObject(copy).getSize(new THREE.Vector3());
    const flat = size.y < Math.max(size.x, size.z) * 0.5;
    setStatus(`Settled in ${secs}s · lying ${flat ? 'flat' : 'propped up'}, ${(size.y * 100).toFixed(1)} cm high`, 'ok');
  }

  dropBtn.addEventListener('click', dropWeapon);
  putBackBtn.addEventListener('click', () => putBackWeapon());
  colliderBtn.addEventListener('click', () => {
    state.phys.showCollider = !state.phys.showCollider;
    colliderBtn.textContent = state.phys.showCollider ? 'Hide Collider' : 'Show Collider';
    if (state.phys.wire) state.phys.wire.visible = state.phys.showCollider;
  });
  physShape.addEventListener('change', () => {
    if (state.phys.copy) dropWeapon();
  });

  function clearSlot(slotKey) {
    if (state.phys.hiddenHolder && state.phys.hiddenHolder === state.slots[slotKey].holder) putBackWeapon({ quiet: true });
    const slot = state.slots[slotKey];
    if (slot.holder && slot.holder.parent) slot.holder.parent.remove(slot.holder);
    slot.holder = null;
    slot.weaponId = null;
    slot.weaponName = null;
    refreshWeaponButtons();
  }

  function attachWeaponToSlot(slotKey, weaponScene, weaponId, weaponName) {
    const slot = state.slots[slotKey];
    if (!slot.bone) {
      setStatus('No skeleton bone available to attach weapon.', 'err');
      return;
    }
    clearSlot(slotKey);
    normalizeWeaponGrip(weaponScene);
    const holder = new THREE.Group();
    holder.name = `WeaponSocket_${slotKey}`;
    holder.add(weaponScene);

    const autoScale = computeAutoWeaponScale(weaponScene, state.characterHeight, slotKey, slot.bone);
    slot.transform = { ...defaultSocketTransform(slotKey, slot.bone, state.characterHeight), scale: autoScale };
    applySocketTransform(holder, slot.transform, getBoneWorldScale(slot.bone));
    slot.bone.add(holder);

    slot.holder = holder;
    slot.weaponId = weaponId;
    slot.weaponName = weaponName;

    if (slotKey === state.activeSlot) syncTransformInputs();
    refreshWeaponButtons();
    setStatus(`Equipped ${weaponName} to ${slot.bone.name}`, 'ok');
  }

  async function equipStoredWeapon(item, slotKey = state.activeSlot) {
    try {
      setStatus(`Loading ${item.name}…`);
      const { scene: wScene } = await loadModelFromUrl(`/tools/weapon-baker/weapons/${item.file}`, 'glb');
      attachWeaponToSlot(slotKey, wScene, item.id, item.name);
    } catch (err) {
      setStatus(`Failed to load ${item.name}: ${err.message}`, 'err');
    }
  }

  function playClipIndex(idx) {
    if (!state.mixer || !state.clips[idx]) return;
    if (state.action) state.action.stop();
    state.action = state.mixer.clipAction(state.clips[idx]);
    state.action.reset().play();
    state.action.paused = !state.playing;
  }

  function setCharacter(loaded, name) {
    putBackWeapon({ quiet: true });
    if (state.characterRoot) scene.remove(state.characterRoot);
    if (state.skelHelper) {
      scene.remove(state.skelHelper);
      state.skelHelper = null;
    }
    if (state.mixer) state.mixer.stopAllAction();

    const root = loaded.scene;
    state.characterName = name.replace(/\.[^.]+$/, '');
    state.characterRoot = root;
    state.characterHeight = measureHeight(root);
    state.clips = loaded.animations || [];

    scene.add(root);

    state.skelHelper = new THREE.SkeletonHelper(root);
    state.skelHelper.visible = state.showSkel;
    scene.add(state.skelHelper);

    state.bones = findSocketBones(root);
    state.slots.right.bone = state.bones.rightHand;
    state.slots.left.bone = state.bones.leftHand;
    state.slots.back.bone = state.bones.back;
    clearSlot('right');
    clearSlot('left');
    clearSlot('back');

    clipSelect.innerHTML = '';
    if (state.clips.length) {
      state.mixer = new THREE.AnimationMixer(root);
      state.clips.forEach((c, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = c.name || `Clip ${i + 1}`;
        clipSelect.appendChild(opt);
      });
      const prefer = state.clips.findIndex((c) => /idle|attack/i.test(c.name));
      const startIdx = prefer >= 0 ? prefer : 0;
      clipSelect.value = String(startIdx);
      playClipIndex(startIdx);
    } else {
      state.mixer = null;
      const opt = document.createElement('option');
      opt.textContent = 'No animations (static rest pose)';
      clipSelect.appendChild(opt);
    }

    charBadge.textContent = `${state.characterName} · ${state.bones.allBones.length} bones`;
    if (charNameEl) charNameEl.textContent = state.characterName;
    if (charMetaEl) charMetaEl.textContent = `${state.bones.allBones.length} bones · ${state.clips.length} clips · ${state.characterHeight.toFixed(2)}m`;
    if (charCheckEl) charCheckEl.hidden = false;
    syncExportDisabled(state.bones.allBones.length === 0);
    syncBoneDropdown();
    syncTransformInputs();
    syncLoadoutChrome();
    frameCharacter();
  }

  // Event wiring
  function activateSlot(slotKey) {
    state.activeSlot = slotKey;
    container.querySelectorAll('.wb-slot-tab').forEach((t) => t.classList.toggle('is-active', t.dataset.slot === slotKey));
    syncBoneDropdown();
    syncTransformInputs();
    refreshWeaponButtons();
  }

  container.querySelectorAll('.wb-slot-tab').forEach((tab) => {
    tab.addEventListener('click', () => activateSlot(tab.dataset.slot));
  });

  container.querySelectorAll('[data-wb-bottom-slot]').forEach((card) => {
    card.addEventListener('click', () => activateSlot(card.dataset.wbBottomSlot));
  });

  const stepCardMap = {
    character: '#wbCardCharacter',
    socket: '#wbCardSocket',
    weapon: '#wbCardWeapon',
    grip: '#wbCardGrip',
    physics: '#wbCardPhysics',
    export: '#wbExportBtn',
  };
  container.querySelectorAll('[data-wb-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset.wbStep;
      container.querySelectorAll('[data-wb-step]').forEach((b) => b.classList.toggle('is-active', b === btn));
      const target = container.querySelector(stepCardMap[step]);
      if (!target) return;
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (target.classList.contains('ab-wb__card')) {
        target.classList.remove('is-flash');
        void target.offsetWidth;
        target.classList.add('is-flash');
      }
    });
  });

  headerExportBtn?.addEventListener('click', () => exportBtn.click());

  boneSelect.addEventListener('change', () => {
    const bone = state.bones.allBones.find((b) => b.name === boneSelect.value);
    if (!bone) return;
    const slot = state.slots[state.activeSlot];
    slot.bone = bone;
    if (slot.holder) {
      bone.add(slot.holder);
      applySocketTransform(slot.holder, slot.transform, getBoneWorldScale(bone));
    }
  });

  for (const [key, input] of Object.entries(inputs)) {
    input.addEventListener('input', () => {
      const slot = state.slots[state.activeSlot];
      slot.transform[key] = Number(input.value) || 0;
      if (slot.holder) applySocketTransform(slot.holder, slot.transform, getBoneWorldScale(slot.bone));
    });
  }

  container.querySelector('#wbFlipBtn').addEventListener('click', () => {
    const slot = state.slots[state.activeSlot];
    slot.transform.flip = !slot.transform.flip;
    if (slot.holder) applySocketTransform(slot.holder, slot.transform, getBoneWorldScale(slot.bone));
  });

  container.querySelector('#wbResetSocketBtn').addEventListener('click', () => {
    const slot = state.slots[state.activeSlot];
    const keepScale = slot.holder ? computeAutoWeaponScale(slot.holder.children[0], state.characterHeight, state.activeSlot, slot.bone) : 1;
    slot.transform = { ...defaultSocketTransform(state.activeSlot, slot.bone, state.characterHeight), scale: keepScale };
    if (slot.holder) applySocketTransform(slot.holder, slot.transform, getBoneWorldScale(slot.bone));
    syncTransformInputs();
  });

  container.querySelector('#wbClearSlotBtn').addEventListener('click', () => {
    clearSlot(state.activeSlot);
    setStatus(`Cleared ${state.activeSlot} socket.`);
  });

  clipSelect.addEventListener('change', () => playClipIndex(Number(clipSelect.value)));
  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? 'Pause' : 'Play';
    if (state.action) state.action.paused = !state.playing;
  });

  skelBtn.addEventListener('click', () => {
    state.showSkel = !state.showSkel;
    skelBtn.classList.toggle('is-active', state.showSkel);
    if (state.skelHelper) state.skelHelper.visible = state.showSkel;
  });
  frameBtn.addEventListener('click', frameCharacter);

  function bindDrop(dropEl, inputEl, onFile) {
    dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('is-drag'); });
    dropEl.addEventListener('dragleave', () => dropEl.classList.remove('is-drag'));
    dropEl.addEventListener('drop', (e) => {
      e.preventDefault();
      dropEl.classList.remove('is-drag');
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
    inputEl.addEventListener('change', () => {
      const file = inputEl.files?.[0];
      if (file) onFile(file);
      inputEl.value = '';
    });
  }

  bindDrop(container.querySelector('#wbCharDrop'), container.querySelector('#wbCharInput'), async (file) => {
    try {
      setStatus(`Loading ${file.name}…`);
      const loaded = await loadModelFromFile(file);
      setCharacter(loaded, file.name);
      setStatus(`Loaded ${file.name}`, 'ok');
    } catch (err) {
      setStatus(`Could not load character: ${err.message}`, 'err');
    }
  });

  bindDrop(container.querySelector('#wbWeaponDrop'), container.querySelector('#wbWeaponInput'), async (file) => {
    try {
      setStatus(`Loading weapon ${file.name}…`);
      const loaded = await loadModelFromFile(file);
      attachWeaponToSlot(state.activeSlot, loaded.scene, `custom:${file.name}`, file.name);
    } catch (err) {
      setStatus(`Could not load weapon: ${err.message}`, 'err');
    }
  });

  exportBtn.addEventListener('click', async () => {
    if (!state.characterRoot) return;
    // A dropped weapon hides the real one, and hidden objects aren't exported, so put it back first.
    putBackWeapon({ quiet: true });
    syncExportDisabled(true);
    setStatus('Baking & exporting GLB…');
    try {
      // Reset mixer to bind pose cleanly so baked GLB rest pose is clean
      const wasPlaying = state.playing;
      if (state.action) state.action.stop();

      const exportClone = SkeletonUtils.clone(state.characterRoot);
      const exporter = new GLTFExporter();
      const buffer = await new Promise((resolve, reject) => {
        exporter.parse(
          exportClone,
          (res) => resolve(res),
          (err) => reject(err),
          { binary: true, animations: state.clips }
        );
      });

      if (state.action) {
        state.action.reset().play();
        state.action.paused = !wasPlaying;
      }

      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${state.characterName}-armed.glb`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`Exported ${state.characterName}-armed.glb (${(blob.size / 1024).toFixed(0)} KB)`, 'ok');
    } catch (err) {
      setStatus(`Export failed: ${err.message}`, 'err');
    } finally {
      syncExportDisabled(false);
    }
  });

  // Render loop
  const clock = new THREE.Clock();
  function tick() {
    if (state.disposed) return;
    state.raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (state.mixer && state.playing) state.mixer.update(dt);
    if (state.phys.sim?.running) {
      if (!state.phys.sim.step(dt) && !state.phys.reported) {
        state.phys.reported = true;
        reportSettled();
      }
      syncColliderWire();
    }
    controls.update();
    renderer.render(scene, camera);
  }
  tick();

  // Boot: load manifest + default character + equip shortsword
  (async () => {
    try {
      const [manifestRes, charLoaded] = await Promise.all([
        fetch(WEAPONS_MANIFEST_URL).then((r) => r.json()),
        loadModelFromUrl(DEFAULT_CHARACTER_URL, 'glb'),
      ]);
      if (state.disposed) return;
      state.manifest = manifestRes;
      weaponGrid.innerHTML = '';
      for (const item of manifestRes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wb-weapon-btn';
        btn.dataset.weaponId = item.id;
        btn.innerHTML = `<span>${item.name}</span><span class="wb-weapon-cat">${item.category}</span>`;
        btn.addEventListener('click', () => equipStoredWeapon(item, state.activeSlot));
        weaponGrid.appendChild(btn);
      }
      setCharacter(charLoaded, 'assetbench-robot.glb');
      if (manifestRes[0]) await equipStoredWeapon(manifestRes[0], 'right');
    } catch (err) {
      setStatus(`Startup error: ${err.message}`, 'err');
    }
  })();

  return () => {
    state.disposed = true;
    cancelAnimationFrame(state.raf);
    removeColliderWire();
    state.phys.sim?.dispose();
    ro.disconnect();
    controls.dispose();
    renderer.dispose();
    stylesheets.forEach((s) => s.remove());
  };
}
