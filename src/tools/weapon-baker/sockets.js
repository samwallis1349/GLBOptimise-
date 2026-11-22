import * as THREE from 'three';

const RIGHT_HAND_RE = /(?:right.?hand|hand.?r(?:ight)?|r.?hand|mixamorig:?righthand|wrist.?r)/i;
const LEFT_HAND_RE = /(?:left.?hand|hand.?l(?:eft)?|l.?hand|mixamorig:?lefthand|wrist.?l)/i;
const BACK_RE = /(?:spine2|upper.?chest|chest|spine.?02|mixamorig:?spine2)/i;

/**
 * Scans a Three.js scene/root for bones and identifies default humanoid sockets.
 * @param {THREE.Object3D} root
 */
export function findSocketBones(root) {
  const allBones = [];
  let rightHand = null;
  let leftHand = null;
  let back = null;

  root.traverse((o) => {
    if (!o.isBone) return;
    allBones.push(o);
    const name = o.name || '';
    if (!rightHand && RIGHT_HAND_RE.test(name) && !/finger|thumb|index|middle|ring|pinky|tip|end/i.test(name)) {
      rightHand = o;
    } else if (!leftHand && LEFT_HAND_RE.test(name) && !/finger|thumb|index|middle|ring|pinky|tip|end/i.test(name)) {
      leftHand = o;
    } else if (!back && BACK_RE.test(name)) {
      back = o;
    }
  });

  if (!rightHand && allBones.length) rightHand = allBones[0];
  if (!leftHand && allBones.length) leftHand = allBones[0];
  if (!back && allBones.length) back = allBones[0];

  return { rightHand, leftHand, back, allBones };
}

/**
 * Shifts a centered weapon (e.g. Meshy/Tripo exports) so its lower-third grip
 * sits near local (0, 0, 0) instead of the middle of the blade.
 * @param {THREE.Object3D} weaponRoot
 */
export function normalizeWeaponGrip(weaponRoot) {
  weaponRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(weaponRoot);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  // Only shift if the mesh is tall along Y and centered around Y=0.
  if (size.y > Math.max(size.x, size.z) * 1.5 && box.min.y < -0.22 * size.y && box.max.y > 0.22 * size.y) {
    const gripY = box.min.y + size.y * 0.12;
    weaponRoot.position.set(-center.x, -gripY, -center.z);
    weaponRoot.updateMatrixWorld(true);
  }
}

/**
 * Computes a sensible initial scale for a weapon relative to character height,
 * compensating for any non-1.0 parent bone world scale (e.g. 0.01 Mixamo Armature).
 * @param {THREE.Object3D} weaponRoot
 * @param {number} characterHeight
 * @param {'right'|'left'|'back'} slot
 * @param {THREE.Object3D | null} [targetBone]
 */
export function computeAutoWeaponScale(weaponRoot, characterHeight = 1.8, slot = 'right', targetBone = null) {
  weaponRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(weaponRoot);
  if (box.isEmpty()) return 1;
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetLen = slot === 'left' ? characterHeight * 0.36 : characterHeight * 0.48;
  let boneScale = 1;
  if (targetBone) {
    targetBone.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    targetBone.getWorldScale(ws);
    const avg = (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3;
    if (avg > 1e-4) boneScale = avg;
  }
  const raw = (targetLen / maxDim) / boneScale;
  return Number(Math.min(Math.max(raw, 0.05), 500).toFixed(3));
}

/**
 * Computes the palm offset from a wrist/hand bone in metre-equivalent local units
 * (i.e. already multiplied by `boneScale` so `posX/Y/Z` inputs stay in metres).
 * Uses a child finger bone midpoint if present, otherwise extends past the wrist
 * along the forearm-to-wrist direction.
 * @param {THREE.Object3D | null} handBone
 * @param {number} characterHeight
 * @param {'right'|'left'|'back'} slot
 */
export function computePalmOffset(handBone, characterHeight = 1.8, slot = 'right') {
  if (!handBone || slot === 'back') return { posX: 0, posY: 0, posZ: 0 };
  handBone.updateMatrixWorld(true);

  const ws = new THREE.Vector3();
  handBone.getWorldScale(ws);
  const boneScale = Math.max(1e-4, (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3);

  const handWorld = new THREE.Vector3();
  handBone.getWorldPosition(handWorld);

  const childFinger = handBone.children?.find((c) => c.isBone && /middle|index|palm|hand/i.test(c.name))
    || handBone.children?.find((c) => c.isBone);

  const palmWorld = new THREE.Vector3();
  if (childFinger) {
    const cWorld = new THREE.Vector3();
    childFinger.getWorldPosition(cWorld);
    palmWorld.lerpVectors(handWorld, cWorld, 0.3);
  } else if (handBone.parent?.isBone) {
    const parentWorld = new THREE.Vector3();
    handBone.parent.getWorldPosition(parentWorld);
    const dir = handWorld.clone().sub(parentWorld);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize();
      palmWorld.copy(handWorld).addScaledVector(dir, characterHeight * 0.028);
    } else {
      return { posX: 0, posY: 0.05, posZ: 0 };
    }
  } else {
    return { posX: 0, posY: 0.05, posZ: 0 };
  }

  const localPos = handBone.worldToLocal(palmWorld.clone()).multiplyScalar(boneScale);
  return {
    posX: Number(localPos.x.toFixed(3)),
    posY: Number(localPos.y.toFixed(3)),
    posZ: Number(localPos.z.toFixed(3)),
  };
}

/**
 * Default socket rotation (degrees) so +Y weapons align naturally with common hand bones.
 * @param {'right'|'left'|'back'} slot
 * @param {THREE.Object3D | null} [handBone]
 * @param {number} [characterHeight]
 */
export function defaultSocketTransform(slot = 'right', handBone = null, characterHeight = 1.8) {
  const palm = computePalmOffset(handBone, characterHeight, slot);
  if (slot === 'left') {
    return { ...palm, rotX: 0, rotY: 90, rotZ: 0, scale: 1, flip: false };
  }
  if (slot === 'back') {
    return { posX: 0, posY: 0.1, posZ: -0.16, rotX: 0, rotY: 0, rotZ: -35, scale: 1, flip: false };
  }
  return { ...palm, rotX: 90, rotY: 0, rotZ: 0, scale: 1, flip: false };
}

/**
 * Applies socket transform values to a weapon holder Group.
 * Position values are in metre-equivalent units, scaled by `1 / boneScale`
 * so `0.05` always means 5 cm even on 0.01-scaled Mixamo rigs.
 * @param {THREE.Group} holder
 * @param {object} t
 * @param {number} [boneScale]
 */
export function applySocketTransform(holder, t, boneScale = 1) {
  const inv = boneScale > 1e-4 ? 1 / boneScale : 1;
  holder.position.set(
    (Number(t.posX) || 0) * inv,
    (Number(t.posY) || 0) * inv,
    (Number(t.posZ) || 0) * inv,
  );
  const rx = THREE.MathUtils.degToRad((Number(t.rotX) || 0) + (t.flip ? 180 : 0));
  const ry = THREE.MathUtils.degToRad(Number(t.rotY) || 0);
  const rz = THREE.MathUtils.degToRad(Number(t.rotZ) || 0);
  holder.rotation.set(rx, ry, rz);
  const s = Math.max(0.01, Number(t.scale) || 1);
  holder.scale.setScalar(s);
  holder.updateMatrixWorld(true);
}
