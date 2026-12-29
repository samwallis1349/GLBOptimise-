import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export const ATTACHMENT_SLOTS = [
  { id: 'spine', label: 'Spine' },
  { id: 'chest', label: 'Chest' },
  { id: 'hips', label: 'Hips' },
  { id: 'leftHand', label: 'Left Hand' },
  { id: 'rightHand', label: 'Right Hand' },
  { id: 'head', label: 'Head' },
  { id: 'leftShoulder', label: 'Left Shoulder' },
  { id: 'rightShoulder', label: 'Right Shoulder' },
];

const FINGER_EXCLUDE = /finger|thumb|index|middle|ring|pinky|toe|tip|end|prop/i;

const SLOT_PATTERNS = {
  spine: [
    /^mixamorig:?spine1?$/i,
    /^spine_?0?1$/i,
    /^spine$/i,
    /spine_?0?2/i,
    /spine/i,
  ],
  chest: [
    /^mixamorig:?spine2$/i,
    /^upper_?chest$/i,
    /^chest$/i,
    /spine_?0?3/i,
    /spine_?0?2/i,
    /thorax|torso/i,
  ],
  hips: [
    /^mixamorig:?hips$/i,
    /^hips$/i,
    /pelvis/i,
    /root_?hips|hip$/i,
  ],
  leftHand: [
    /^mixamorig:?lefthand$/i,
    /^left_?hand$/i,
    /^hand[._-]?l$/i,
    /left.*hand|hand.*left|l[._-]hand|wrist[._-]?l/i,
  ],
  rightHand: [
    /^mixamorig:?righthand$/i,
    /^right_?hand$/i,
    /^hand[._-]?r$/i,
    /right.*hand|hand.*right|r[._-]hand|wrist[._-]?r/i,
  ],
  head: [
    /^mixamorig:?head$/i,
    /^head$/i,
    /head_?0?1|skull|cranium/i,
  ],
  leftShoulder: [
    /^mixamorig:?leftshoulder$/i,
    /^left_?shoulder$/i,
    /^shoulder[._-]?l$/i,
    /clavicle[._-]?l|left.*shoulder|left.*clavicle|l[._-]shoulder/i,
  ],
  rightShoulder: [
    /^mixamorig:?rightshoulder$/i,
    /^right_?shoulder$/i,
    /^shoulder[._-]?r$/i,
    /clavicle[._-]?r|right.*shoulder|right.*clavicle|r[._-]shoulder/i,
  ],
};

const CLIP_CATEGORY_ORDER = [
  { key: 'idle', label: 'Idle', re: /\bidle\b|stand|breath|wait|rest/i },
  { key: 'walk', label: 'Walk', re: /\bwalk/i },
  { key: 'run', label: 'Run', re: /\brun|sprint|jog/i },
  { key: 'jump', label: 'Jump', re: /\bjump|hop|leap/i },
  { key: 'fall', label: 'Fall', re: /\bfall|air|drop/i },
  { key: 'land', label: 'Land', re: /\bland|touchdown/i },
  { key: 'turnLeft', label: 'Turn Left', re: /turn.?l|left.?turn|strafe.?l/i },
  { key: 'turnRight', label: 'Turn Right', re: /turn.?r|right.?turn|strafe.?r/i },
];

let sharedLoaderPromise = null;

async function getGltfLoader() {
  if (!sharedLoaderPromise) {
    sharedLoaderPromise = (async () => {
      const loader = new GLTFLoader();
      const draco = new DRACOLoader();
      const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) ? import.meta.env.BASE_URL : '/';
      draco.setDecoderPath(`${base}draco/`);
      loader.setDRACOLoader(draco);
      try {
        const { MeshoptDecoder } = await import('meshoptimizer');
        await MeshoptDecoder.ready;
        loader.setMeshoptDecoder(MeshoptDecoder);
      } catch (err) {
        console.warn('[EquipmentAnimator] MeshoptDecoder unavailable:', err);
      }
      return loader;
    })();
  }
  return sharedLoaderPromise;
}

export async function loadModelFromArrayBuffer(arrayBuffer, filename = 'model.glb') {
  const ext = (filename.split('.').pop() || 'glb').toLowerCase();
  if (ext === 'fbx') {
    const loader = new FBXLoader();
    const fbx = loader.parse(arrayBuffer, '');
    return { scene: fbx, animations: fbx.animations || [] };
  }
  if (ext === 'obj') {
    const text = new TextDecoder().decode(arrayBuffer);
    const obj = new OBJLoader().parse(text);
    return { scene: obj, animations: [] };
  }
  const loader = await getGltfLoader();
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, '', resolve, (err) => {
      reject(err instanceof Error ? err : new Error('Could not parse GLB/glTF file.'));
    });
  });
  return { scene: gltf.scene, animations: gltf.animations || [] };
}

export async function loadModelFromFile(file) {
  const buf = await file.arrayBuffer();
  return loadModelFromArrayBuffer(buf, file.name);
}

export async function loadModelFromUrl(url, filename = '') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const buf = await res.arrayBuffer();
  const name = filename || url.split('/').pop()?.split('?')[0] || 'model.glb';
  return loadModelFromArrayBuffer(buf, name);
}

function countSceneStats(root) {
  let meshCount = 0;
  let skinnedMeshCount = 0;
  let triangles = 0;
  const bones = [];
  const seenBones = new Set();

  root.traverse((obj) => {
    if (obj.isBone && !seenBones.has(obj)) {
      seenBones.add(obj);
      bones.push(obj);
    }
    if (obj.isMesh) {
      meshCount += 1;
      if (obj.isSkinnedMesh) {
        skinnedMeshCount += 1;
        if (obj.skeleton?.bones) {
          for (const b of obj.skeleton.bones) {
            if (!seenBones.has(b)) {
              seenBones.add(b);
              bones.push(b);
            }
          }
        }
      }
      const geo = obj.geometry;
      if (geo) {
        if (geo.index) triangles += Math.floor(geo.index.count / 3);
        else if (geo.attributes?.position) triangles += Math.floor(geo.attributes.position.count / 3);
      }
    }
  });

  return { meshCount, skinnedMeshCount, triangles, bones };
}

function matchBoneForSlot(bones, slotId, charBox) {
  const patterns = SLOT_PATTERNS[slotId] || [];
  const candidates = bones.filter((b) => {
    const n = b.name || '';
    if (slotId !== 'leftHand' && slotId !== 'rightHand' && FINGER_EXCLUDE.test(n)) return false;
    if ((slotId === 'leftHand' || slotId === 'rightHand') && FINGER_EXCLUDE.test(n)) return false;
    return true;
  });

  for (const re of patterns) {
    const found = candidates.find((b) => re.test(b.name || ''));
    if (found) return found;
  }

  // Height/spatial fallback if names are generic (e.g. Bone_001)
  if (!bones.length || charBox.isEmpty()) return bones[0] || null;
  const size = charBox.getSize(new THREE.Vector3());
  const minY = charBox.min.y;
  const targetRatio = {
    hips: 0.50,
    spine: 0.62,
    chest: 0.74,
    leftShoulder: 0.80,
    rightShoulder: 0.80,
    head: 0.88,
    leftHand: 0.52,
    rightHand: 0.52,
  }[slotId] ?? 0.62;

  const targetY = minY + size.y * targetRatio;
  const wantSide = slotId.startsWith('left') ? 1 : slotId.startsWith('right') ? -1 : 0;

  let best = bones[0];
  let bestScore = Infinity;
  const p = new THREE.Vector3();
  for (const b of bones) {
    b.getWorldPosition(p);
    let score = Math.abs(p.y - targetY);
    if (wantSide !== 0) {
      if (Math.sign(p.x) !== wantSide) score += size.x * 0.8;
      score -= Math.abs(p.x) * 0.25;
    } else {
      score += Math.abs(p.x) * 0.5;
    }
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

export function categorizeClip(clip) {
  const name = clip?.name || 'Animation';
  for (let i = 0; i < CLIP_CATEGORY_ORDER.length; i++) {
    if (CLIP_CATEGORY_ORDER[i].re.test(name)) {
      return {
        category: CLIP_CATEGORY_ORDER[i].key,
        shortLabel: CLIP_CATEGORY_ORDER[i].label,
        sortOrder: i,
      };
    }
  }
  return {
    category: 'other',
    shortLabel: name.length > 14 ? `${name.slice(0, 12)}…` : name,
    sortOrder: 100,
  };
}

export function inspectCharacter(scene, animations = []) {
  scene.updateMatrixWorld(true);
  const stats = countSceneStats(scene);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.isEmpty() ? new THREE.Vector3(1, 1.8, 1) : box.getSize(new THREE.Vector3());
  const height = Math.max(0.2, size.y);

  const slotBones = {};
  for (const slot of ATTACHMENT_SLOTS) {
    slotBones[slot.id] = matchBoneForSlot(stats.bones, slot.id, box);
  }

  // Sort real clips into a natural preview order without ever inventing missing clips
  const clipEntries = animations.map((clip, originalIndex) => {
    const meta = categorizeClip(clip);
    return {
      clip,
      originalIndex,
      name: clip.name || `Clip ${originalIndex + 1}`,
      shortLabel: meta.shortLabel,
      category: meta.category,
      sortOrder: meta.sortOrder,
      duration: Math.max(0, clip.duration || 0),
    };
  });
  clipEntries.sort((a, b) => a.sortOrder - b.sortOrder || a.originalIndex - b.originalIndex);

  return {
    ...stats,
    hasSkeleton: stats.bones.length > 0,
    boneCount: stats.bones.length,
    box,
    size,
    height,
    slotBones,
    clipEntries,
  };
}

/** Where the sample pack sits on the sample BenchBot: it was fitted to him (scripts/build-sample-backpack-demo.mjs). */
export function samplePackFit(characterHeight) {
  const k = characterHeight / 1.9;
  return { posX: 0, posY: Number((0.115 * k).toFixed(3)), posZ: Number((-0.235 * k).toFixed(3)), rotX: 0, rotY: 0, rotZ: 0, scale: Number(k.toFixed(3)) };
}

/** Some downloaded models sit metres to the side of their own origin and would land far from the character. */
export function bringStrayHome(scene) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  if (box.isEmpty()) return false;
  const size = box.getSize(new THREE.Vector3());
  const off = box.getCenter(new THREE.Vector3()).setY(0);
  if (off.length() < 3 * Math.max(size.x, size.y, size.z)) return false;
  const origin = scene.worldToLocal(new THREE.Vector3());
  const move = scene.worldToLocal(off).sub(origin);
  for (const child of scene.children) child.position.sub(move);
  scene.updateMatrixWorld(true);
  return true;
}

export function inspectEquipment(scene) {
  scene.updateMatrixWorld(true);
  const stats = countSceneStats(scene);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.isEmpty() ? new THREE.Vector3(0.4, 0.4, 0.4) : box.getSize(new THREE.Vector3());
  const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());

  return {
    ...stats,
    hasExistingSkeleton: stats.bones.length > 0 || stats.skinnedMeshCount > 0,
    boneCount: stats.bones.length,
    box,
    size,
    center,
    maxDim: Math.max(size.x, size.y, size.z, 0.01),
  };
}

/**
 * Computes sensible attachment offset & scale in metres for each standard humanoid slot.
 */
export function defaultAttachmentTransform(slotId, characterHeight = 1.8, equipmentInfo = null, targetBone = null, characterSize = null) {
  const h = Math.max(0.4, characterHeight || 1.8);
  const charDepth = characterSize?.z || h * 0.28;
  const eqMax = equipmentInfo?.maxDim || 0.45;
  const targetSizeRatio = {
    spine: 0.34,
    chest: 0.30,
    hips: 0.20,
    leftHand: 0.36,
    rightHand: 0.36,
    head: 0.22,
    leftShoulder: 0.20,
    rightShoulder: 0.20,
  }[slotId] ?? 0.30;

  const autoScale = Number(THREE.MathUtils.clamp((h * targetSizeRatio) / eqMax, 0.1, 10).toFixed(2));

  // Position equipment cleanly outside the torso back surface (avoid clipping into chunky characters)
  const backOffsetZ = -Number(Math.max(h * 0.135, charDepth * 0.38).toFixed(3));

  const presets = {
    spine: { posX: 0, posY: Number((h * 0.06).toFixed(3)), posZ: backOffsetZ, rotX: 0, rotY: 0, rotZ: 0 },
    chest: { posX: 0, posY: Number((h * 0.03).toFixed(3)), posZ: backOffsetZ, rotX: 0, rotY: 0, rotZ: 0 },
    hips: { posX: Number((h * 0.11).toFixed(3)), posY: 0, posZ: 0, rotX: 0, rotY: 90, rotZ: 0 },
    leftHand: { posX: 0, posY: Number((h * 0.03).toFixed(3)), posZ: 0, rotX: 0, rotY: 90, rotZ: 0 },
    rightHand: { posX: 0, posY: Number((h * 0.03).toFixed(3)), posZ: 0, rotX: 90, rotY: 0, rotZ: 0 },
    head: { posX: 0, posY: Number((h * 0.08).toFixed(3)), posZ: 0, rotX: 0, rotY: 0, rotZ: 0 },
    leftShoulder: { posX: Number((h * 0.07).toFixed(3)), posY: Number((h * 0.03).toFixed(3)), posZ: 0, rotX: 0, rotY: 0, rotZ: 15 },
    rightShoulder: { posX: Number((-h * 0.07).toFixed(3)), posY: Number((h * 0.03).toFixed(3)), posZ: 0, rotX: 0, rotY: 0, rotZ: -15 },
  };

  // Compensate if the target bone's local +Y or +Z is flipped in world space
  const base = presets[slotId] || presets.spine;
  if (targetBone && (slotId === 'spine' || slotId === 'chest')) {
    targetBone.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    targetBone.getWorldQuaternion(q);
    const localBack = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    // If bone's -Z actually points forward (+Z world), flip Z offset so equipment sits on the back
    if (localBack.z > 0.35) {
      return { ...base, posZ: -base.posZ, rotY: 180, scale: autoScale };
    }
  }
  return { ...base, scale: autoScale };
}

/**
 * Computes the palm center offset from a hand/wrist bone in metre-equivalent units,
 * using child finger bones if available or extrapolating past the wrist.
 */
export function computeHandPalmOffset(handBone, characterHeight = 1.8) {
  if (!handBone) return { posX: 0, posY: 0.04, posZ: 0 };
  handBone.updateMatrixWorld(true);
  const boneScale = getBoneWorldScale(handBone);
  const handWorld = new THREE.Vector3();
  handBone.getWorldPosition(handWorld);

  const childFinger = handBone.children?.find((c) => c.isBone && /middle|index|palm|hand/i.test(c.name))
    || handBone.children?.find((c) => c.isBone);

  const palmWorld = new THREE.Vector3();
  if (childFinger) {
    const cWorld = new THREE.Vector3();
    childFinger.getWorldPosition(cWorld);
    palmWorld.lerpVectors(handWorld, cWorld, 0.42);
  } else if (handBone.parent?.isBone) {
    const parentWorld = new THREE.Vector3();
    handBone.parent.getWorldPosition(parentWorld);
    const dir = handWorld.clone().sub(parentWorld);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize();
      palmWorld.copy(handWorld).addScaledVector(dir, characterHeight * 0.032);
    } else {
      return { posX: 0, posY: 0.04, posZ: 0 };
    }
  } else {
    return { posX: 0, posY: 0.04, posZ: 0 };
  }

  const localPos = handBone.worldToLocal(palmWorld.clone()).multiplyScalar(boneScale);
  return {
    posX: Number(localPos.x.toFixed(3)),
    posY: Number(localPos.y.toFixed(3)),
    posZ: Number(localPos.z.toFixed(3)),
  };
}

/**
 * Hand & carry orientation presets for 1-click placement directly from the 3D viewport toolbar.
 */
export const HAND_ORIENTATION_PRESETS = [
  { id: 'right-upright', label: 'Right Hand · Upright Grip', slot: 'rightHand', rot: [90, 0, 0], sizeRatio: 0.34 },
  { id: 'right-forward', label: 'Right Hand · Forward Point', slot: 'rightHand', rot: [0, 0, 0], sizeRatio: 0.34 },
  { id: 'right-reverse', label: 'Right Hand · Reverse Grip', slot: 'rightHand', rot: [-90, 180, 0], sizeRatio: 0.34 },
  { id: 'right-side', label: 'Right Hand · Side / Tool', slot: 'rightHand', rot: [0, 90, 90], sizeRatio: 0.34 },
  { id: 'left-shield', label: 'Left Hand · Shield Guard', slot: 'leftHand', rot: [0, 90, 0], sizeRatio: 0.32 },
  { id: 'left-upright', label: 'Left Hand · Upright Grip', slot: 'leftHand', rot: [90, 0, 0], sizeRatio: 0.32 },
  { id: 'left-forward', label: 'Left Hand · Forward Point', slot: 'leftHand', rot: [0, 0, 0], sizeRatio: 0.32 },
  { id: 'back-spine', label: 'Back · Spine Carry', slot: 'spine', rot: [0, 0, 0], sizeRatio: 0.34 },
];

export function computeHandPresetTransform(presetId, characterInfo, equipmentInfo) {
  const preset = HAND_ORIENTATION_PRESETS.find((p) => p.id === presetId) || HAND_ORIENTATION_PRESETS[0];
  const h = Math.max(0.4, characterInfo?.height || 1.8);
  const targetBone = characterInfo?.slotBones?.[preset.slot] || null;
  const eqMax = equipmentInfo?.maxDim || 0.45;
  const autoScale = Number(THREE.MathUtils.clamp((h * preset.sizeRatio) / eqMax, 0.1, 8).toFixed(2));

  if (preset.slot === 'spine') {
    return {
      slot: preset.slot,
      transform: defaultAttachmentTransform('spine', h, equipmentInfo, targetBone, characterInfo?.size),
    };
  }

  const palm = computeHandPalmOffset(targetBone, h);
  return {
    slot: preset.slot,
    transform: {
      posX: palm.posX,
      posY: palm.posY,
      posZ: palm.posZ,
      rotX: preset.rot[0],
      rotY: preset.rot[1],
      rotZ: preset.rot[2],
      scale: autoScale,
    },
  };
}

/**
 * Returns the average world scale of a bone (e.g. 0.01 for Mixamo CM rigs, 1.0 for metre rigs).
 */
export function getBoneWorldScale(bone) {
  if (!bone) return 1;
  bone.updateMatrixWorld(true);
  const s = new THREE.Vector3();
  bone.getWorldScale(s);
  const avg = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3;
  return avg > 1e-4 ? avg : 1;
}

/**
 * Lightweight shared offscreen 3D thumbnail renderer (single WebGL context).
 */
export class ThumbnailRenderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 256;
    this.renderer = null;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.01, 200);

    const hemi = new THREE.HemisphereLight(0xdce7ff, 0x1b2030, 1.35);
    const key = new THREE.DirectionalLight(0xfff4e0, 2.3);
    key.position.set(2.5, 4, 3.2);
    const fill = new THREE.DirectionalLight(0x7ca2ff, 0.85);
    fill.position.set(-3, 2, -2);
    const rim = new THREE.DirectionalLight(0xffb838, 0.9);
    rim.position.set(-1.5, 3, -3.5);
    this.scene.add(hemi, key, fill, rim);
  }

  _ensureRenderer() {
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Renders a Three.js object (optionally posed with an AnimationClip) to a PNG data URL.
   */
  renderObject(sourceObject, {
    width = 160,
    height = 160,
    clip = null,
    clipTimeRatio = 0.35,
    cameraYaw = 0.45,
    cameraPitch = 0.16,
    zoom = 1.28,
    background = null,
    rigPoints = null,
  } = {}) {
    if (!sourceObject || !this._ensureRenderer()) return '';

    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    if (background) {
      this.renderer.setClearColor(new THREE.Color(background), 1);
    } else {
      this.renderer.setClearColor(0x000000, 0);
    }

    const holder = new THREE.Group();
    const clone = SkeletonUtils.clone(sourceObject);
    holder.add(clone);
    this.scene.add(holder);

    if (clip) {
      const mixer = new THREE.AnimationMixer(clone);
      const action = mixer.clipAction(clip);
      action.play();
      const t = Math.max(0.01, (clip.duration || 1) * clipTimeRatio);
      mixer.setTime(t);
      mixer.stopAllAction();
    }

    // Optional amber rig overlay for the mini rig preview thumbnail
    let overlayGroup = null;
    if (rigPoints && rigPoints.length > 0) {
      overlayGroup = new THREE.Group();
      const boxForScale = new THREE.Box3().setFromObject(clone);
      const sizeForScale = boxForScale.getSize(new THREE.Vector3());
      const r = Math.max(0.014, Math.max(sizeForScale.x, sizeForScale.y, sizeForScale.z) * 0.045);

      const sphereGeo = new THREE.SphereGeometry(r, 12, 12);
      const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffb82e, depthTest: false });
      const byId = new Map();

      for (const pt of rigPoints) {
        byId.set(pt.id, pt);
        const dot = new THREE.Mesh(sphereGeo, sphereMat);
        dot.position.copy(pt.position);
        dot.renderOrder = 10;
        overlayGroup.add(dot);
      }

      const linePositions = [];
      for (const pt of rigPoints) {
        if (pt.parentId && byId.has(pt.parentId)) {
          const parent = byId.get(pt.parentId);
          linePositions.push(parent.position.x, parent.position.y, parent.position.z);
          linePositions.push(pt.position.x, pt.position.y, pt.position.z);
        }
      }
      if (linePositions.length) {
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
        const lineMat = new THREE.LineBasicMaterial({ color: 0xffc84d, depthTest: false });
        const segs = new THREE.LineSegments(lineGeo, lineMat);
        segs.renderOrder = 9;
        overlayGroup.add(segs);
      }
      holder.add(overlayGroup);
    }

    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const center = box.isEmpty() ? new THREE.Vector3(0, 0.9, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(1, 1.8, 1) : box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * zoom;

    this.camera.position.set(
      center.x + Math.sin(cameraYaw) * Math.cos(cameraPitch) * dist,
      center.y + Math.sin(cameraPitch) * dist,
      center.z + Math.cos(cameraYaw) * Math.cos(cameraPitch) * dist,
    );
    this.camera.lookAt(center);

    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.canvas.toDataURL('image/png');

    // Clean up temporary clone & overlay
    this.scene.remove(holder);
    if (overlayGroup) {
      overlayGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    return dataUrl;
  }

  dispose() {
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
