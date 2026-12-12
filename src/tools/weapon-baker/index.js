import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

import variablesCssUrl from '../rig-inspector/styles/variables.css?url';
import weaponBakerCssUrl from './weapon-baker.css?url';
import toolIdentityCssUrl from '../../shared/components/toolIdentity.css?url';
import { renderToolIdentity } from '../../shared/components/ToolIdentity.js';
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

function loadModelFromUrl(url, extHint = 'glb') {
  return new Promise((resolve, reject) => {
    const ext = (extHint || url.split('.').pop() || 'glb').toLowerCase().split('?')[0];
    if (ext === 'obj') {
      new OBJLoader().load(url, (obj) => resolve({ scene: obj, animations: [] }), undefined, reject);
    } else if (ext === 'fbx') {
      new FBXLoader().load(url, (fbx) => resolve({ scene: fbx, animations: fbx.animations || [] }), undefined, reject);
    } else {
      new GLTFLoader().load(url, (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }), undefined, reject);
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
  const stylesheets = [variablesCssUrl, weaponBakerCssUrl, toolIdentityCssUrl].map(injectStylesheet);

  container.innerHTML = `
    <div class="wb-page">
    <div class="wb-identity" id="wbIdentity"></div>
    <div class="wb-shell">
      <div class="wb-stage-card">
        <div class="wb-viewport" id="wbViewport">
          <div class="wb-hud-top">
            <span class="wb-badge" id="wbCharBadge">Loading character…</span>
            <div class="wb-hud-actions">
              <button type="button" class="wb-icon-btn" id="wbSkelBtn">Skeleton</button>
              <button type="button" class="wb-icon-btn" id="wbFrameBtn">Frame</button>
            </div>
          </div>
        </div>
        <div class="wb-anim-bar">
          <button type="button" class="wb-btn-ghost" id="wbPlayBtn">Pause</button>
          <select id="wbClipSelect" aria-label="Animation clip"></select>
          <span class="wb-status" id="wbStatus"></span>
        </div>
      </div>

      <aside class="wb-panel">
        <section class="wb-section">
          <h3 class="wb-section-title">1. Character (.glb, .gltf, .fbx)</h3>
          <label class="wb-drop" id="wbCharDrop">
            <input type="file" id="wbCharInput" accept=".glb,.gltf,.fbx" />
            <strong>Drag &amp; drop your own character</strong> or click to browse
          </label>
        </section>

        <section class="wb-section">
          <h3 class="wb-section-title">2. Active Socket</h3>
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

        <section class="wb-section">
          <h3 class="wb-section-title">3. Weapon (Stored or Upload)</h3>
          <div class="wb-weapon-grid" id="wbWeaponGrid"></div>
          <label class="wb-drop" id="wbWeaponDrop">
            <input type="file" id="wbWeaponInput" accept=".glb,.gltf,.obj,.fbx" />
            <strong>Upload custom weapon</strong> (.glb, .obj, .fbx)
          </label>
          <div class="wb-row">
            <button type="button" class="wb-btn-ghost" id="wbClearSlotBtn">Clear Socket</button>
            <button type="button" class="wb-btn-ghost" id="wbFlipBtn">Flip 180°</button>
            <button type="button" class="wb-btn-ghost" id="wbResetSocketBtn">Reset</button>
          </div>
        </section>

        <section class="wb-section">
          <h3 class="wb-section-title">4. Grip &amp; Transform</h3>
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

        <section class="wb-section">
          <button type="button" class="wb-btn-primary" id="wbExportBtn" disabled>Bake &amp; Export GLB</button>
        </section>
      </aside>
    </div>
    </div>
  `;

  renderToolIdentity(container.querySelector('#wbIdentity'), {
    mark: 'rig-skeleton',
    eyebrow: 'Arm your characters',
    title: 'Weapon',
    accentTitle: 'Baker',
    description: 'Put a weapon in each hand or on the back, line up the grip, and export one armed GLB with every animation kept.',
  });

  const vpEl = container.querySelector('#wbViewport');
  const charBadge = container.querySelector('#wbCharBadge');
  const statusEl = container.querySelector('#wbStatus');
  const clipSelect = container.querySelector('#wbClipSelect');
  const playBtn = container.querySelector('#wbPlayBtn');
  const skelBtn = container.querySelector('#wbSkelBtn');
  const frameBtn = container.querySelector('#wbFrameBtn');
  const boneSelect = container.querySelector('#wbBoneSelect');
  const weaponGrid = container.querySelector('#wbWeaponGrid');
  const exportBtn = container.querySelector('#wbExportBtn');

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
  }

  function getBoneWorldScale(bone) {
    if (!bone) return 1;
    bone.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    return Math.max(1e-4, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);
  }

  function clearSlot(slotKey) {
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
    exportBtn.disabled = state.bones.allBones.length === 0;
    syncBoneDropdown();
    syncTransformInputs();
    frameCharacter();
  }

  // Event wiring
  container.querySelectorAll('.wb-slot-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.activeSlot = tab.dataset.slot;
      container.querySelectorAll('.wb-slot-tab').forEach((t) => t.classList.toggle('is-active', t === tab));
      syncBoneDropdown();
      syncTransformInputs();
      refreshWeaponButtons();
    });
  });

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
    exportBtn.disabled = true;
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
      exportBtn.disabled = false;
    }
  });

  // Render loop
  const clock = new THREE.Clock();
  function tick() {
    if (state.disposed) return;
    state.raf = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (state.mixer && state.playing) state.mixer.update(dt);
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
    ro.disconnect();
    controls.dispose();
    renderer.dispose();
    stylesheets.forEach((s) => s.remove());
  };
}
