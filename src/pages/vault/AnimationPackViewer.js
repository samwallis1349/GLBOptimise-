/**
 * Ultra-Low-Memory Humanoid Animation Pack Viewer
 *
 * Designed for Asset Bench animation pack product pages (/shop/<pack-id>):
 * - Single WebGL context registered with the global webglRegistry (at most 1 active site-wide)
 * - Procedural low-poly articulated humanoid mannequin (~620 triangles total, zero textures, zero shadow maps)
 * - Lazy loads ONLY 1 animation clip at a time and strictly disposes the previous mixer & nodes
 * - Auto-normalizes Mixamo (0.01 scale), RobotExpressive (100x scale), BenchBot, and biped rigs into a
 *   clean 1.78m studio humanoid standing squarely on a circular podium at y = 0
 * - Auto-cycles smoothly through every animation in the pack ("Play All" showcase) or loops any selected clip
 * - Pauses rendering automatically when scrolled offscreen (IntersectionObserver) or tab is hidden
 */

import {
  registerActiveViewer,
  unregisterActiveViewer,
  disposeObject3D,
} from '../../shared/utils/webglRegistry.js';
import './animationPackViewer.css';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SKIP_NODE_RE = /^(rootnode|armature|robotarmature|smartrigarmature|neonbotrig|targetcharacter|character|scene|root|bone|ik|pole|poletarget|camera|light|mesh|output|executive|neonbot|littlerobot|prop|righthandprop|lefthandprop)/i;
const FINGER_RE = /(thumb|index|middle|ring|pinky|finger|palm\d|eye|headfront|toeend|toesend|footend)/i;

function normBoneName(raw) {
  return String(raw || '')
    .replace(/^.*[:|]/, '')
    .toLowerCase()
    .replace(/^mixamorig\d*/, '')
    .replace(/[^a-z0-9]/g, '');
}

function isHelperNode(raw) {
  const n = normBoneName(raw);
  if (!n) return true;
  if (SKIP_NODE_RE.test(n)) return true;
  if (/(^ik|ikfoot|ikhand|pole|target|camera|light|prop|eye|headfront)/i.test(n)) return true;
  if (FINGER_RE.test(n)) return true;
  return false;
}

function classifyBone(raw) {
  const n = normBoneName(raw);
  if (!n) return 'other';
  if (/headtop|headend/.test(n)) return 'headTop';
  if (/^head/.test(n)) return 'head';
  if (/^neck/.test(n)) return 'neck';
  if (/upperchest|spine2|chest|torso/.test(n)) return 'chest';
  if (/spine1|abdomen|spine|body/.test(n)) return 'spine';
  if (/hips|pelvis/.test(n)) return 'hips';
  if (/shoulder|clavicle/.test(n)) return 'shoulder';
  if (/upperarm|leftarm|rightarm|^arm[lr]?$/.test(n) && !/forearm|lowerarm/.test(n)) return 'upperArm';
  if (/forearm|lowerarm/.test(n)) return 'foreArm';
  if (/hand|wrist/.test(n)) return 'hand';
  if (/upleg|upperleg|thigh/.test(n)) return 'thigh';
  if (/lowerleg|shin|calf|(?:^|left|right)leg\d*$/.test(n)) return 'shin';
  if (/toebase|toes|^toe/.test(n)) return 'toe';
  if (/foot|ankle/.test(n)) return 'foot';
  return 'other';
}

function segmentRadius(parentRole, childRole) {
  if (childRole === 'chest' || parentRole === 'chest' && childRole === 'neck') return { top: 0.088, bot: 0.112 };
  if (parentRole === 'hips' && (childRole === 'spine' || childRole === 'chest')) return { top: 0.095, bot: 0.088 };
  if (childRole === 'spine') return { top: 0.088, bot: 0.095 };
  if (childRole === 'neck' || parentRole === 'neck') return { top: 0.044, bot: 0.048 };
  if (childRole === 'head' || childRole === 'headTop') return { top: 0.052, bot: 0.044 };
  if (parentRole === 'shoulder' || childRole === 'shoulder') return { top: 0.046, bot: 0.056 };
  if (parentRole === 'upperArm' || childRole === 'foreArm') return { top: 0.042, bot: 0.052 };
  if (parentRole === 'foreArm' || childRole === 'hand') return { top: 0.032, bot: 0.041 };
  if (parentRole === 'hips' && childRole === 'thigh') return { top: 0.058, bot: 0.072 };
  if (parentRole === 'thigh' || childRole === 'shin') return { top: 0.052, bot: 0.068 };
  if (parentRole === 'shin' || childRole === 'foot') return { top: 0.038, bot: 0.052 };
  if (parentRole === 'foot' || childRole === 'toe') return { top: 0.034, bot: 0.04 };
  return { top: 0.034, bot: 0.038 };
}

function readThemeAccentHex() {
  try {
    const cs = getComputedStyle(document.documentElement);
    const val = (cs.getPropertyValue('--accent-primary') || cs.getPropertyValue('--gold') || '').trim();
    if (/^#[0-9a-f]{3,8}$/i.test(val)) return val;
  } catch { /* ignore */ }
  return '#f59e0b';
}

export function mountAnimationPackViewer(container, pack, opts = {}) {
  const clips = Array.isArray(pack?.clips) ? pack.clips : [];
  if (!container || !clips.length) return { selectClip: () => {}, destroy: () => {} };

  const onClipChange = typeof opts.onClipChange === 'function' ? opts.onClipChange : () => {};

  container.innerHTML = `
    <div class="apv" data-apv>
      <div class="apv__head">
        <div class="apv__title">
          <span class="apv__dot" aria-hidden="true"></span>
          <div>
            <strong>Live Humanoid Preview</strong>
            <span> · All ${clips.length} animations in action</span>
          </div>
        </div>
        <span class="apv__mem-badge" data-apv-mem title="Procedural low-poly humanoid rig (~620 tris, zero textures, 1 clip in memory at a time)">⚡ Low-Memory Humanoid · 1 clip in RAM</span>
      </div>

      <div class="apv__stage" data-apv-stage>
        <canvas class="apv__canvas" data-apv-canvas></canvas>
        <div class="apv__hud-top">
          <div class="apv__now">
            <span class="apv__now-idx" data-apv-idx>01 / ${String(clips.length).padStart(2, '0')}</span>
            <span class="apv__now-name" data-apv-name>${esc(clips[0].name)}</span>
            <span class="apv__now-group" data-apv-group>${esc(clips[0].group || 'Motion')}</span>
          </div>
          <span class="apv__orbit-hint">Drag to orbit · Scroll to zoom</span>
        </div>
        <div class="apv__loader" data-apv-loader>
          <span class="apv__spinner" aria-hidden="true"></span>
          <span data-apv-status>Loading humanoid rig…</span>
        </div>
        <div class="apv__progress"><div class="apv__progress-bar" data-apv-prog></div></div>
      </div>

      <div class="apv__controls">
        <div class="apv__ctrl-group">
          <button type="button" class="apv__btn" data-apv-prev title="Previous animation">◀ Prev</button>
          <button type="button" class="apv__btn is-active" data-apv-play title="Play / Pause">⏸ Pause</button>
          <button type="button" class="apv__btn" data-apv-next title="Next animation">Next ▶</button>
          <button type="button" class="apv__btn is-active" data-apv-cycle title="Automatically cycle through all animations in this pack">⟳ Play All (${clips.length})</button>
        </div>
        <div class="apv__ctrl-group">
          <button type="button" class="apv__btn" data-apv-speed title="Playback speed">1.0×</button>
          <button type="button" class="apv__btn" data-apv-bones title="Toggle skeleton overlay">🦴 Rig</button>
          <button type="button" class="apv__btn" data-apv-reset title="Reset camera">↺ View</button>
        </div>
      </div>

      <div class="apv__clips" data-apv-clips role="listbox" aria-label="Select animation clip">
        ${clips.map((c, i) => `
          <button type="button" class="apv__clip-pill${i === 0 ? ' is-active' : ''}" data-apv-clip="${i}" role="option" aria-selected="${i === 0 ? 'true' : 'false'}">
            <span>${esc(c.name)}</span>
            <small>${esc(c.group || '')}</small>
          </button>
        `).join('')}
      </div>
    </div>
  `;

  const stageEl = container.querySelector('[data-apv-stage]');
  const canvasEl = container.querySelector('[data-apv-canvas]');
  const loaderEl = container.querySelector('[data-apv-loader]');
  const statusEl = container.querySelector('[data-apv-status]');
  const idxEl = container.querySelector('[data-apv-idx]');
  const nameEl = container.querySelector('[data-apv-name]');
  const groupEl = container.querySelector('[data-apv-group]');
  const progEl = container.querySelector('[data-apv-prog]');
  const memEl = container.querySelector('[data-apv-mem]');
  const playBtn = container.querySelector('[data-apv-play]');
  const cycleBtn = container.querySelector('[data-apv-cycle]');
  const speedBtn = container.querySelector('[data-apv-speed]');
  const bonesBtn = container.querySelector('[data-apv-bones]');
  const clipsStrip = container.querySelector('[data-apv-clips]');
  const clipPills = Array.from(container.querySelectorAll('[data-apv-clip]'));

  let disposed = false;
  let playing = true;
  let autoCycle = true;
  let showBones = false;
  let speedIdx = 1;
  const SPEEDS = [0.5, 1.0, 1.5];
  let activeClipIdx = 0;
  let loadToken = 0;
  let clipElapsed = 0;
  let clipDuration = 2.5;
  let inView = true;
  let tabVisible = !document.hidden;
  let rafId = 0;
  let lastTs = 0;

  // Three.js runtime handles (populated asynchronously)
  let THREE = null;
  let gltfLoader = null;
  let fbxLoader = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let ro = null;
  let io = null;
  let themeObserver = null;

  // Shared ultra-low-memory geometries & materials (zero textures!)
  let sharedGeos = [];
  let sharedMats = [];
  let bodyMat = null;
  let jointMat = null;
  let accentMat = null;
  let boneLineMat = null;
  let podiumRingMat = null;

  // Per-clip active objects (strictly 1 clip in memory at a time!)
  let activeRigRoot = null;
  let activeMixer = null;
  let activeAction = null;
  let mannequinGroup = null;
  let boneOverlay = null;
  let boneBindings = [];
  let headRig = null;
  let torsoRig = null;
  let synthUpperRig = null;
  let rigNorm = { scale: 1, minY: 0, baseX: 0, baseZ: 0, lockRootXZ: false, hipsNode: null };

  // Scratch math objects (zero GC churn per frame!)
  let vA = null;
  let vB = null;
  let vDir = null;
  let vMid = null;
  let vUp = null;
  let vQ = null;
  let vHip = null;
  let vFwd = null;
  let vRight = null;
  let vOrthoX = null;
  let vShoulderL = null;
  let vShoulderR = null;
  let mBasis = null;

  function syncThemeAccent() {
    if (!THREE || !accentMat) return;
    const hex = readThemeAccentHex();
    try {
      accentMat.color.set(hex);
      accentMat.emissive.set(hex);
      if (podiumRingMat) podiumRingMat.color.set(hex);
    } catch { /* ignore invalid color */ }
  }

  function updateHud(i) {
    const c = clips[i];
    if (!c) return;
    idxEl.textContent = `${String(i + 1).padStart(2, '0')} / ${String(clips.length).padStart(2, '0')}`;
    nameEl.textContent = c.name;
    groupEl.textContent = c.group || 'Motion';
    clipPills.forEach((btn, idx) => {
      const active = idx === i;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const activeBtn = clipPills[i];
    if (activeBtn && clipsStrip) {
      const left = activeBtn.offsetLeft - clipsStrip.clientWidth / 2 + activeBtn.clientWidth / 2;
      clipsStrip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }
    onClipChange(i, c);
  }

  function clearActiveClip() {
    if (activeMixer) {
      try {
        activeMixer.stopAllAction();
        if (activeRigRoot) activeMixer.uncacheRoot(activeRigRoot);
      } catch { /* ignore */ }
      activeMixer = null;
      activeAction = null;
    }
    if (activeRigRoot && scene) {
      scene.remove(activeRigRoot);
      disposeObject3D(activeRigRoot);
      activeRigRoot = null;
    }
    if (mannequinGroup && scene) {
      scene.remove(mannequinGroup);
      mannequinGroup = null;
    }
    if (boneOverlay && scene) {
      scene.remove(boneOverlay);
      if (boneOverlay.geometry) boneOverlay.geometry.dispose();
      boneOverlay = null;
    }
    boneBindings = [];
    headRig = null;
    torsoRig = null;
    synthUpperRig = null;
  }

  function collectBodyBones(root) {
    const bodyNodes = [];
    const seen = new Set();
    root.traverse((obj) => {
      if (obj === root) return;
      if (obj.isMesh || obj.isSkinnedMesh) {
        obj.visible = false; // Strip heavy meshes — we render our ultra-low-poly humanoid mannequin instead!
        return;
      }
      if (isHelperNode(obj.name)) return;
      if (seen.has(obj)) return;
      seen.add(obj);
      bodyNodes.push(obj);
    });
    return bodyNodes;
  }

  function sampleRigNormalization(root, mixer, action, bodyNodes) {
    root.updateMatrixWorld(true);
    const dur = Math.max(action ? action.getClip().duration : 0, 0.01);
    const sampleFractions = [0, 0.25, 0.5, 0.75];
    let minY = Infinity;
    let maxY = -Infinity;
    let t0SumX = 0;
    let t0SumZ = 0;
    let t0Count = 0;
    let hipMinX = Infinity;
    let hipMaxX = -Infinity;
    let hipMinZ = Infinity;
    let hipMaxZ = -Infinity;

    const hipsNode =
      bodyNodes.find((n) => classifyBone(n.name) === 'hips') ||
      bodyNodes.find((n) => classifyBone(n.name) === 'spine') ||
      bodyNodes[0] ||
      null;

    let baseX = 0;
    let baseZ = 0;

    for (let s = 0; s < sampleFractions.length; s++) {
      if (action && mixer) {
        action.time = dur * sampleFractions[s];
        mixer.update(0);
      }
      root.updateMatrixWorld(true);
      for (const n of bodyNodes) {
        n.getWorldPosition(vA);
        if (!Number.isFinite(vA.x) || !Number.isFinite(vA.y) || !Number.isFinite(vA.z)) continue;
        if (vA.y < minY) minY = vA.y;
        if (vA.y > maxY) maxY = vA.y;
        if (s === 0) {
          t0SumX += vA.x;
          t0SumZ += vA.z;
          t0Count++;
        }
      }
      if (hipsNode) {
        hipsNode.getWorldPosition(vHip);
        if (s === 0) {
          baseX = vHip.x;
          baseZ = vHip.z;
        }
        if (vHip.x < hipMinX) hipMinX = vHip.x;
        if (vHip.x > hipMaxX) hipMaxX = vHip.x;
        if (vHip.z < hipMinZ) hipMinZ = vHip.z;
        if (vHip.z > hipMaxZ) hipMaxZ = vHip.z;
      }
    }

    if (action && mixer) {
      action.time = 0;
      mixer.update(0);
    }
    root.updateMatrixWorld(true);

    const rawHeight = Number.isFinite(maxY - minY) && maxY - minY > 1e-4 ? maxY - minY : 1.75;
    // Detect compact leg-only bipeds (like LittleRobot) so they scale to crisp humanoid leg height
    const hasHeadOrArms = bodyNodes.some((n) => {
      const r = classifyBone(n.name);
      return r === 'head' || r === 'upperArm' || r === 'foreArm';
    });
    const targetHeight = hasHeadOrArms ? 1.66 : 0.92;
    const scale = targetHeight / rawHeight;

    if (!hipsNode && t0Count > 0) {
      baseX = t0SumX / t0Count;
      baseZ = t0SumZ / t0Count;
    }

    const driftXZ = Math.hypot((hipMaxX - hipMinX) * scale, (hipMaxZ - hipMinZ) * scale);
    const lockRootXZ = Number.isFinite(driftXZ) && driftXZ > 0.65;

    return {
      scale,
      minY: Number.isFinite(minY) ? minY : 0,
      baseX,
      baseZ,
      lockRootXZ,
      hipsNode,
      hasHeadOrArms,
    };
  }

  function toStudioSpace(worldVec, outVec) {
    let ox = rigNorm.baseX;
    let oz = rigNorm.baseZ;
    if (rigNorm.lockRootXZ && rigNorm.hipsNode) {
      rigNorm.hipsNode.getWorldPosition(vHip);
      ox = vHip.x;
      oz = vHip.z;
    }
    outVec.set(
      (worldVec.x - ox) * rigNorm.scale,
      (worldVec.y - rigNorm.minY) * rigNorm.scale + 0.04,
      (worldVec.z - oz) * rigNorm.scale
    );
    return outVec;
  }

  function buildProceduralHumanoid(root, bodyNodes, norm) {
    const group = new THREE.Group();
    const unitSphere = sharedGeos[0];
    const unitLimb = sharedGeos[1];
    const unitBox = sharedGeos[2];

    const bodySet = new Set(bodyNodes);
    const bindings = [];
    const jointNodes = new Set();

    // Build anatomical parent->child pairs, skipping zero-length duplicate wrapper bones
    for (const child of bodyNodes) {
      let parent = child.parent;
      while (parent && parent !== root && !bodySet.has(parent)) {
        parent = parent.parent;
      }
      if (!parent || parent === root) continue;
      // Avoid linking duplicated same-name zero-offset bones (e.g. RobotExpressive Bone -> Foot.L -> Foot.L)
      parent.getWorldPosition(vA);
      child.getWorldPosition(vB);
      const segLen = vA.distanceTo(vB) * norm.scale;
      if (segLen < 0.025) continue;

      const pRole = classifyBone(parent.name);
      const cRole = classifyBone(child.name);
      // Skip only direct Hips->Foot IK shortcut links (never skip real Shin->Foot lower legs!)
      if (pRole === 'hips' && cRole === 'foot') continue;

      const rad = segmentRadius(pRole, cRole);
      const mesh = new THREE.Mesh(unitLimb, bodyMat);
      group.add(mesh);
      bindings.push({ parent, child, mesh, rTop: rad.top, rBot: rad.bot, pRole, cRole });
      jointNodes.add(parent);
      jointNodes.add(child);
    }

    // Add sleek articulated joints at key anatomical hubs (shoulders, elbows, knees, hips, ankles, hands)
    const jointMeshes = [];
    for (const node of jointNodes) {
      const role = classifyBone(node.name);
      if (role === 'head' || role === 'headTop' || role === 'toe') continue;
      let r = 0.036;
      if (role === 'shoulder' || role === 'upperArm') r = 0.056;
      else if (role === 'hips') r = 0.072;
      else if (role === 'thigh') r = 0.062;
      else if (role === 'shin') r = 0.048;
      else if (role === 'foreArm') r = 0.041;
      else if (role === 'hand') r = 0.038;
      else if (role === 'foot') r = 0.046;
      else if (role === 'chest') r = 0.068;
      const jm = new THREE.Mesh(unitSphere, role === 'hand' || role === 'foot' ? bodyMat : jointMat);
      jm.scale.setScalar(r);
      group.add(jm);
      jointMeshes.push({ node, mesh: jm, role });
    }

    // Sculpted Humanoid Head + Glowing Visor Strip
    const headNode = bodyNodes.find((n) => classifyBone(n.name) === 'head');
    const headTopNode = bodyNodes.find((n) => classifyBone(n.name) === 'headTop');
    const neckNode = bodyNodes.find((n) => classifyBone(n.name) === 'neck');
    const chestNode =
      bodyNodes.find((n) => classifyBone(n.name) === 'chest') ||
      bodyNodes.find((n) => classifyBone(n.name) === 'spine');
    const shoulderL = bodyNodes.find((n) => /left|[\._]l$/i.test(n.name) && (classifyBone(n.name) === 'upperArm' || classifyBone(n.name) === 'shoulder'));
    const shoulderR = bodyNodes.find((n) => /right|[\._]r$/i.test(n.name) && (classifyBone(n.name) === 'upperArm' || classifyBone(n.name) === 'shoulder'));

    let hRig = null;
    if (headNode) {
      const headHolder = new THREE.Group();
      const skull = new THREE.Mesh(unitSphere, bodyMat);
      skull.scale.set(0.095, 0.118, 0.106);
      skull.position.y = 0.095;
      headHolder.add(skull);

      const visor = new THREE.Mesh(unitBox, accentMat);
      visor.scale.set(0.135, 0.028, 0.045);
      visor.position.set(0, 0.105, 0.088);
      headHolder.add(visor);

      group.add(headHolder);
      hRig = { headHolder, headNode, headTopNode, neckNode, shoulderL, shoulderR };
    }

    // Sculpted Humanoid Chest Plate & Pelvis Core (gives instant athletic mannequin silhouette!)
    let tRig = null;
    if (chestNode && norm.hipsNode) {
      const chestHolder = new THREE.Group();
      const chestBox = new THREE.Mesh(unitSphere, bodyMat);
      chestBox.scale.set(0.165, 0.14, 0.105);
      chestHolder.add(chestBox);

      const coreBadge = new THREE.Mesh(unitBox, accentMat);
      coreBadge.scale.set(0.075, 0.022, 0.02);
      coreBadge.position.set(0, 0.03, 0.098);
      chestHolder.add(coreBadge);

      group.add(chestHolder);
      tRig = { chestHolder, chestNode, hipsNode: norm.hipsNode, shoulderL, shoulderR };
    }

    // If rig is a compact leg-only biped (e.g. bot-idle / bot-walk-forward), synthesize a lively humanoid upper body
    // anchored directly to the animated Body bone so the viewport ALWAYS presents a full humanoid in action!
    let sRig = null;
    if (!norm.hasHeadOrArms && norm.hipsNode) {
      const upper = new THREE.Group();
      const torso = new THREE.Mesh(unitLimb, bodyMat);
      torso.scale.set(0.125, 0.44, 0.095);
      torso.position.y = 0.28;
      upper.add(torso);

      const chest = new THREE.Mesh(unitSphere, bodyMat);
      chest.scale.set(0.165, 0.13, 0.105);
      chest.position.y = 0.45;
      upper.add(chest);

      const core = new THREE.Mesh(unitBox, accentMat);
      core.scale.set(0.075, 0.022, 0.02);
      core.position.set(0, 0.46, 0.098);
      upper.add(core);

      const head = new THREE.Mesh(unitSphere, bodyMat);
      head.scale.set(0.098, 0.118, 0.106);
      head.position.y = 0.68;
      upper.add(head);

      const visor = new THREE.Mesh(unitBox, accentMat);
      visor.scale.set(0.135, 0.028, 0.045);
      visor.position.set(0, 0.69, 0.088);
      upper.add(visor);

      // Articulated left/right arms that counter-swing with the animated legs!
      const makeArm = (side) => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.205, 0.48, 0);
        const sh = new THREE.Mesh(unitSphere, jointMat);
        sh.scale.setScalar(0.052);
        pivot.add(sh);
        const upperArm = new THREE.Mesh(unitLimb, bodyMat);
        upperArm.scale.set(0.042, 0.25, 0.042);
        upperArm.position.y = -0.13;
        pivot.add(upperArm);
        const elbow = new THREE.Mesh(unitSphere, jointMat);
        elbow.scale.setScalar(0.038);
        elbow.position.y = -0.26;
        pivot.add(elbow);
        const foreArm = new THREE.Mesh(unitLimb, bodyMat);
        foreArm.scale.set(0.034, 0.23, 0.034);
        foreArm.position.set(0, -0.37, 0.04);
        foreArm.rotation.x = -0.32;
        pivot.add(foreArm);
        upper.add(pivot);
        return pivot;
      };
      const armL = makeArm(1);
      const armR = makeArm(-1);
      const thighL = bodyNodes.find((n) => /l$/i.test(n.name) && classifyBone(n.name) === 'thigh');
      const thighR = bodyNodes.find((n) => /r$/i.test(n.name) && classifyBone(n.name) === 'thigh');

      group.add(upper);
      sRig = { upper, anchor: norm.hipsNode, armL, armR, thighL, thighR };
    }

    // Optional lightweight wireframe bone overlay (1 single LineSegments draw call!)
    let overlay = null;
    if (bindings.length > 0) {
      const posArr = new Float32Array(bindings.length * 6);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      overlay = new THREE.LineSegments(lineGeo, boneLineMat);
      overlay.visible = showBones;
      overlay.renderOrder = 10;
    }

    return { group, bindings, jointMeshes, headRig: hRig, torsoRig: tRig, synthUpperRig: sRig, overlay };
  }

  function updateMannequinPose() {
    if (!activeRigRoot || !mannequinGroup) return;
    activeRigRoot.updateMatrixWorld(true);

    const posAttr = boneOverlay ? boneOverlay.geometry.getAttribute('position') : null;
    let lineIdx = 0;

    for (let i = 0; i < boneBindings.length; i++) {
      const b = boneBindings[i];
      b.parent.getWorldPosition(vA);
      b.child.getWorldPosition(vB);
      toStudioSpace(vA, vA);
      toStudioSpace(vB, vB);

      if (posAttr) {
        posAttr.setXYZ(lineIdx++, vA.x, vA.y, vA.z);
        posAttr.setXYZ(lineIdx++, vB.x, vB.y, vB.z);
      }

      vDir.subVectors(vB, vA);
      const len = vDir.length();
      if (len < 0.005) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      vMid.addVectors(vA, vB).multiplyScalar(0.5);
      b.mesh.position.copy(vMid);
      vDir.divideScalar(len);
      vQ.setFromUnitVectors(vUp, vDir);
      b.mesh.quaternion.copy(vQ);
      const rAvg = (b.rTop + b.rBot) * 0.5;
      b.mesh.scale.set(rAvg, len, rAvg);
    }

    if (posAttr && boneOverlay.visible) {
      posAttr.needsUpdate = true;
    }

    if (mannequinGroup.userData.jointMeshes) {
      const jms = mannequinGroup.userData.jointMeshes;
      for (let i = 0; i < jms.length; i++) {
        jms[i].node.getWorldPosition(vA);
        toStudioSpace(vA, vA);
        jms[i].mesh.position.copy(vA);
      }
    }

    // Orient chest & head cleanly in full 3D (handles backflips, lying down, nodding, turns)
    // Right-hand basis: X = LeftShoulder - RightShoulder (+X when facing +Z), Y = spineUp (+Y), Z = X cross Y (+Z forward!)
    let hasShoulders = false;
    if (torsoRig && torsoRig.shoulderL && torsoRig.shoulderR) {
      torsoRig.shoulderL.getWorldPosition(vShoulderL);
      torsoRig.shoulderR.getWorldPosition(vShoulderR);
      toStudioSpace(vShoulderL, vShoulderL);
      toStudioSpace(vShoulderR, vShoulderR);
      vRight.subVectors(vShoulderL, vShoulderR);
      if (vRight.lengthSq() > 1e-4) {
        vRight.normalize();
        hasShoulders = true;
      }
    }

    if (torsoRig) {
      torsoRig.chestNode.getWorldPosition(vA);
      torsoRig.hipsNode.getWorldPosition(vB);
      toStudioSpace(vA, vA);
      toStudioSpace(vB, vB);
      torsoRig.chestHolder.position.copy(vA);
      vDir.subVectors(vA, vB);
      if (vDir.lengthSq() > 1e-4) {
        vDir.normalize();
        if (hasShoulders) {
          vFwd.crossVectors(vRight, vDir);
          if (vFwd.lengthSq() > 1e-4) {
            vFwd.normalize();
            vOrthoX.crossVectors(vDir, vFwd).normalize();
            mBasis.makeBasis(vOrthoX, vDir, vFwd);
            torsoRig.chestHolder.quaternion.setFromRotationMatrix(mBasis);
          }
        } else {
          vQ.setFromUnitVectors(vUp, vDir);
          torsoRig.chestHolder.quaternion.copy(vQ);
        }
      }
    }

    if (headRig) {
      headRig.headNode.getWorldPosition(vA);
      toStudioSpace(vA, vA);
      headRig.headHolder.position.copy(vA);
      if (hasShoulders) {
        if (headRig.headTopNode) {
          headRig.headTopNode.getWorldPosition(vB);
          toStudioSpace(vB, vB);
          vDir.subVectors(vB, vA);
        } else if (headRig.neckNode) {
          headRig.neckNode.getWorldPosition(vB);
          toStudioSpace(vB, vB);
          vDir.subVectors(vA, vB);
        } else {
          vDir.copy(vUp);
        }
        if (vDir.lengthSq() > 1e-4) vDir.normalize();
        else vDir.copy(vUp);
        vFwd.crossVectors(vRight, vDir);
        if (vFwd.lengthSq() > 1e-4) {
          vFwd.normalize();
          vOrthoX.crossVectors(vDir, vFwd).normalize();
          mBasis.makeBasis(vOrthoX, vDir, vFwd);
          headRig.headHolder.quaternion.setFromRotationMatrix(mBasis);
        }
      } else {
        headRig.headNode.getWorldQuaternion(vQ);
        headRig.headHolder.quaternion.copy(vQ);
      }
    }

    if (synthUpperRig) {
      synthUpperRig.anchor.getWorldPosition(vA);
      toStudioSpace(vA, vA);
      synthUpperRig.upper.position.copy(vA);
      // Natural arm counter-swing driven by the animated leg positions
      let swing = 0;
      if (synthUpperRig.thighL && synthUpperRig.thighR) {
        synthUpperRig.thighL.getWorldPosition(vShoulderL);
        synthUpperRig.thighR.getWorldPosition(vShoulderR);
        swing = Math.max(-0.6, Math.min(0.6, (vShoulderL.z - vShoulderR.z) * 2.4));
      }
      synthUpperRig.armL.rotation.x = -swing;
      synthUpperRig.armR.rotation.x = swing;
    }
  }

  async function loadClipByIndex(index) {
    if (disposed || !THREE || !scene) return;
    const safeIdx = ((index % clips.length) + clips.length) % clips.length;
    activeClipIdx = safeIdx;
    const clipMeta = clips[safeIdx];
    const token = ++loadToken;

    updateHud(safeIdx);
    loaderEl.hidden = false;
    statusEl.textContent = `Loading ${clipMeta.name}…`;
    progEl.style.width = '0%';

    try {
      let loadedRoot = null;
      let animClips = [];

      if (/\.fbx$/i.test(clipMeta.file)) {
        if (!fbxLoader) {
          const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
          if (disposed || token !== loadToken) return;
          fbxLoader = new FBXLoader();
        }
        const fbx = await fbxLoader.loadAsync(clipMeta.file);
        if (disposed || token !== loadToken) {
          disposeObject3D(fbx);
          return;
        }
        loadedRoot = fbx;
        animClips = fbx.animations || [];
      } else {
        const gltf = await gltfLoader.loadAsync(clipMeta.file);
        if (disposed || token !== loadToken) {
          disposeObject3D(gltf.scene);
          return;
        }
        loadedRoot = gltf.scene;
        animClips = gltf.animations || [];
      }

      clearActiveClip();

      activeRigRoot = loadedRoot;
      scene.add(activeRigRoot);

      const bodyNodes = collectBodyBones(activeRigRoot);

      let clip = animClips[0] || null;
      if (clip) {
        activeMixer = new THREE.AnimationMixer(activeRigRoot);
        activeAction = activeMixer.clipAction(clip);
        activeAction.setLoop(THREE.LoopRepeat, Infinity);
        activeAction.play();
        clipDuration = Math.max(clip.duration, 0.6);
      } else {
        clipDuration = 2.5;
      }
      clipElapsed = 0;

      rigNorm = sampleRigNormalization(activeRigRoot, activeMixer, activeAction, bodyNodes);

      const built = buildProceduralHumanoid(activeRigRoot, bodyNodes, rigNorm);
      mannequinGroup = built.group;
      mannequinGroup.userData.jointMeshes = built.jointMeshes;
      boneBindings = built.bindings;
      headRig = built.headRig;
      torsoRig = built.torsoRig;
      synthUpperRig = built.synthUpperRig;
      scene.add(mannequinGroup);

      if (built.overlay) {
        boneOverlay = built.overlay;
        scene.add(boneOverlay);
      }

      updateMannequinPose();

      if (memEl) {
        const triCount = (boneBindings.length * 20 + built.jointMeshes.length * 40 + 180);
        memEl.textContent = `⚡ Low-Memory Humanoid · ~${triCount} tris · 1 clip in RAM`;
      }
      loaderEl.hidden = true;
    } catch (err) {
      if (disposed || token !== loadToken) return;
      statusEl.textContent = `Could not load ${clipMeta.name} — trying next…`;
      if (autoCycle && clips.length > 1) {
        setTimeout(() => {
          if (!disposed && token === loadToken) loadClipByIndex(safeIdx + 1);
        }, 1200);
      }
    }
  }

  function tick(ts) {
    if (disposed) return;
    if (!inView || !tabVisible) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(tick);

    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
    lastTs = ts;

    const speed = SPEEDS[speedIdx] || 1.0;
    if (playing && activeMixer) {
      activeMixer.update(dt * speed);
      updateMannequinPose();

      // Advance showcase progress bar & auto-cycle cleanly through every clip in the pack
      const targetShowDur = Math.max(2.6, Math.min(clipDuration * 1.15, 5.2));
      clipElapsed += dt * speed;
      const pct = autoCycle
        ? Math.min(100, (clipElapsed / targetShowDur) * 100)
        : ((activeAction ? activeAction.time % clipDuration : 0) / clipDuration) * 100;
      progEl.style.width = `${pct.toFixed(1)}%`;

      if (autoCycle && clips.length > 1 && clipElapsed >= targetShowDur) {
        clipElapsed = 0;
        loadClipByIndex(activeClipIdx + 1);
      }
    }

    if (controls) controls.update();
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  function ensureLoop() {
    if (disposed || rafId || !inView || !tabVisible || !renderer) return;
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function resetCamera() {
    if (!camera || !controls) return;
    camera.position.set(0.35, 1.48, 3.15);
    controls.target.set(0, 0.92, 0);
    controls.update();
  }

  async function initEngine() {
    try {
      const [threeMod, gltfMod, orbitMod] = await Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/controls/OrbitControls.js'),
      ]);
      if (disposed) return;

      THREE = threeMod;
      const { GLTFLoader } = gltfMod;
      const { OrbitControls } = orbitMod;

      gltfLoader = new GLTFLoader();

      vA = new THREE.Vector3();
      vB = new THREE.Vector3();
      vDir = new THREE.Vector3();
      vMid = new THREE.Vector3();
      vUp = new THREE.Vector3(0, 1, 0);
      vQ = new THREE.Quaternion();
      vHip = new THREE.Vector3();
      vFwd = new THREE.Vector3();
      vRight = new THREE.Vector3();
      vOrthoX = new THREE.Vector3();
      vShoulderL = new THREE.Vector3();
      vShoulderR = new THREE.Vector3();
      mBasis = new THREE.Matrix4();

      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: true,
        alpha: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: false,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = false; // Zero shadow map VRAM!

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x080d18);

      camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.05, 40);
      controls = new OrbitControls(camera, canvasEl);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 1.6;
      controls.maxDistance = 6.5;
      controls.maxPolarAngle = Math.PI * 0.52;
      resetCamera();

      // Clean low-cost studio lighting (no shadows, no envMap textures)
      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 1.35);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xffffff, 1.65);
      key.position.set(2.4, 4.2, 3.2);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x38bdf8, 0.95);
      rim.position.set(-2.6, 2.5, -2.8);
      scene.add(rim);

      // Shared tiny unit geometries (allocated ONCE, reused by every clip!)
      const unitSphere = new THREE.SphereGeometry(1, 10, 8);
      const unitLimb = new THREE.CylinderGeometry(0.84, 1.0, 1, 8, 1);
      const unitBox = new THREE.BoxGeometry(1, 1, 1);
      const podiumGeo = new THREE.CylinderGeometry(1.12, 1.18, 0.07, 36);
      const ringGeo = new THREE.RingGeometry(1.06, 1.11, 48);
      sharedGeos = [unitSphere, unitLimb, unitBox, podiumGeo, ringGeo];

      // Shared materials (zero textures!)
      const accentHex = readThemeAccentHex();
      bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4356, roughness: 0.42, metalness: 0.34 });
      jointMat = new THREE.MeshStandardMaterial({ color: 0x1e2536, roughness: 0.32, metalness: 0.68 });
      accentMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.2,
      });
      const podiumMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.6 });
      podiumRingMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      boneLineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthTest: false });
      sharedMats = [bodyMat, jointMat, accentMat, podiumMat, podiumRingMat, boneLineMat];

      // Sleek circular brushed-metal studio podium + glowing accent ring
      const podium = new THREE.Mesh(podiumGeo, podiumMat);
      podium.position.y = -0.035;
      scene.add(podium);

      const ring = new THREE.Mesh(ringGeo, podiumRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.002;
      scene.add(ring);

      const grid = new THREE.GridHelper(3.4, 14, 0x26324d, 0x141c2f);
      grid.position.y = -0.001;
      scene.add(grid);

      const resize = () => {
        if (disposed || !stageEl || !renderer || !camera) return;
        const w = Math.max(stageEl.clientWidth, 1);
        const h = Math.max(stageEl.clientHeight, 1);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(stageEl);

      io = new IntersectionObserver(
        (entries) => {
          inView = Boolean(entries[0]?.isIntersecting);
          if (inView) ensureLoop();
        },
        { threshold: 0.05 }
      );
      io.observe(stageEl);

      // Keep accent synced if user switches the website colour scheme
      themeObserver = new MutationObserver(syncThemeAccent);
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });

      registerActiveViewer(destroy);
      ensureLoop();
      loadClipByIndex(0);
    } catch (err) {
      if (disposed) return;
      statusEl.textContent = 'WebGL preview unavailable on this device.';
    }
  }

  const onVisChange = () => {
    tabVisible = !document.hidden;
    if (tabVisible) ensureLoop();
  };
  document.addEventListener('visibilitychange', onVisChange);

  // Wire UI controls
  container.querySelector('[data-apv-prev]')?.addEventListener('click', () => {
    loadClipByIndex(activeClipIdx - 1);
  });
  container.querySelector('[data-apv-next]')?.addEventListener('click', () => {
    loadClipByIndex(activeClipIdx + 1);
  });
  playBtn?.addEventListener('click', () => {
    playing = !playing;
    playBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
    playBtn.classList.toggle('is-active', playing);
    if (playing) ensureLoop();
  });
  cycleBtn?.addEventListener('click', () => {
    autoCycle = !autoCycle;
    cycleBtn.classList.toggle('is-active', autoCycle);
    cycleBtn.textContent = autoCycle ? `⟳ Play All (${clips.length})` : '⟳ Play All';
    clipElapsed = 0;
  });
  speedBtn?.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `${SPEEDS[speedIdx].toFixed(1)}×`;
  });
  bonesBtn?.addEventListener('click', () => {
    showBones = !showBones;
    bonesBtn.classList.toggle('is-active', showBones);
    if (boneOverlay) boneOverlay.visible = showBones;
  });
  container.querySelector('[data-apv-reset]')?.addEventListener('click', resetCamera);

  clipPills.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      // Selecting a specific clip loops that clip cleanly (user can re-enable Play All anytime)
      autoCycle = false;
      cycleBtn.classList.remove('is-active');
      cycleBtn.textContent = '⟳ Play All';
      playing = true;
      playBtn.textContent = '⏸ Pause';
      playBtn.classList.add('is-active');
      loadClipByIndex(idx);
    });
  });

  function selectClip(index, { pauseAutoCycle = true } = {}) {
    if (disposed) return;
    if (pauseAutoCycle) {
      autoCycle = false;
      cycleBtn.classList.remove('is-active');
      cycleBtn.textContent = '⟳ Play All';
    }
    playing = true;
    playBtn.textContent = '⏸ Pause';
    playBtn.classList.add('is-active');
    loadClipByIndex(index);
    stageEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    loadToken++;
    unregisterActiveViewer(destroy);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    document.removeEventListener('visibilitychange', onVisChange);
    ro?.disconnect();
    io?.disconnect();
    themeObserver?.disconnect();
    clearActiveClip();
    for (const g of sharedGeos) {
      try { g.dispose(); } catch { /* ignore */ }
    }
    for (const m of sharedMats) {
      try { m.dispose(); } catch { /* ignore */ }
    }
    sharedGeos = [];
    sharedMats = [];
    controls?.dispose();
    if (renderer) {
      try {
        renderer.dispose();
        renderer.forceContextLoss?.();
      } catch { /* ignore */ }
      renderer = null;
    }
    scene = null;
    camera = null;
    controls = null;
  }

  initEngine();

  return { selectClip, destroy };
}
