import * as THREE from 'three';

/**
 * Character body collision proxy builder & equipment probe generator for
 * Character Equipment Animator.
 *
 * Builds live skeleton-tracked capsules (torso/back, head, arms, legs) + floor
 * plane and multi-sphere equipment probes so weapons, shields, backpacks, and
 * capes collide realistically against the character and ground without clipping.
 */

const BONE_MATCHERS = {
  hips: [/^mixamorig:?hips$/i, /^hips$/i, /pelvis/i, /root_?hips|hip$/i],
  spine: [/^mixamorig:?spine$/i, /^spine_?0?1$/i, /^spine$/i, /spine1/i],
  chest: [/^mixamorig:?spine2$/i, /^upper_?chest$/i, /^chest$/i, /spine_?0?2|spine_?0?3|thorax|torso/i],
  neck: [/^mixamorig:?neck$/i, /^neck$/i, /neck_?0?1/i],
  head: [/^mixamorig:?head$/i, /^head$/i, /head_?0?1|skull/i],
  leftUpperArm: [/^mixamorig:?leftarm$/i, /^left_?upper_?arm$/i, /left.*upper.?arm|upper.?arm.*l|arm[._-]?l$|l[._-]upperarm/i],
  leftForearm: [/^mixamorig:?leftforearm$/i, /^left_?(?:lower|fore)_?arm$/i, /left.*(?:fore|lower).?arm|(?:fore|lower).?arm.*l|forearm[._-]?l$|elbow[._-]?l/i],
  leftHand: [/^mixamorig:?lefthand$/i, /^left_?hand$/i, /left.*hand|hand[._-]?l$|wrist[._-]?l/i],
  rightUpperArm: [/^mixamorig:?rightarm$/i, /^right_?upper_?arm$/i, /right.*upper.?arm|upper.?arm.*r|arm[._-]?r$|r[._-]upperarm/i],
  rightForearm: [/^mixamorig:?rightforearm$/i, /^right_?(?:lower|fore)_?arm$/i, /right.*(?:fore|lower).?arm|(?:fore|lower).?arm.*r|forearm[._-]?r$|elbow[._-]?r/i],
  rightHand: [/^mixamorig:?righthand$/i, /^right_?hand$/i, /right.*hand|hand[._-]?r$|wrist[._-]?r/i],
  leftThigh: [/^mixamorig:?leftupleg$/i, /^left_?(?:upper_?leg|thigh)$/i, /left.*(?:thigh|upper.?leg|up.?leg)|(?:thigh|upper.?leg|upleg)[._-]?l$/i],
  leftShin: [/^mixamorig:?leftleg$/i, /^left_?(?:lower_?leg|shin|calf)$/i, /left.*(?:lower.?leg|shin|calf)|(?:lower.?leg|shin|calf)[._-]?l$|leg[._-]?l$/i],
  leftFoot: [/^mixamorig:?leftfoot$/i, /^left_?foot$/i, /left.*foot|foot[._-]?l$|ankle[._-]?l/i],
  rightThigh: [/^mixamorig:?rightupleg$/i, /^right_?(?:upper_?leg|thigh)$/i, /right.*(?:thigh|upper.?leg|up.?leg)|(?:thigh|upper.?leg|upleg)[._-]?r$/i],
  rightShin: [/^mixamorig:?rightleg$/i, /^right_?(?:lower_?leg|shin|calf)$/i, /right.*(?:lower.?leg|shin|calf)|(?:lower.?leg|shin|calf)[._-]?r$|leg[._-]?r$/i],
  rightFoot: [/^mixamorig:?rightfoot$/i, /^right_?foot$/i, /right.*foot|foot[._-]?r$|ankle[._-]?r/i],
};

const IGNORE_BONE_RE = /finger|thumb|index|middle|ring|pinky|toe|tip|end|ab_equip/i;

function findBone(bones, patterns) {
  for (const re of patterns) {
    const match = bones.find((b) => !IGNORE_BONE_RE.test(b.name || '') && re.test(b.name || ''));
    if (match) return match;
  }
  return null;
}

/**
 * Computes character bounding box ignoring attached equipment & viewport helpers.
 */
function computeCharacterMeshBounds(characterRoot) {
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  characterRoot.updateMatrixWorld(true);

  characterRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.visible) return;
    // Skip equipment meshes & viewport overlays
    let cur = obj;
    while (cur && cur !== characterRoot) {
      if (/^AB_Equipment_(Socket|Rig)/i.test(cur.name || '') || cur.userData?.isViewportHelper || cur.userData?.isHelper) {
        return;
      }
      cur = cur.parent;
    }
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (obj.geometry.boundingBox) {
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      box.union(tmpBox);
    }
  });

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-0.35, 0, -0.2), new THREE.Vector3(0.35, 1.75, 0.2));
  }
  return box;
}

/**
 * Builds skeleton-tracked body collision capsules for a character hierarchy.
 * Works on both live character roots and `SkeletonUtils.clone()` export clones.
 *
 * @param {THREE.Object3D} characterRoot
 * @returns {{
 *   capsules: Array<{
 *     id: string,
 *     label: string,
 *     boneA: THREE.Object3D,
 *     boneB: THREE.Object3D | null,
 *     offsetA: THREE.Vector3,
 *     offsetB: THREE.Vector3,
 *     radius: number,
 *     skipSlots: string[],
 *   }>,
 *   floorY: number,
 *   characterHeight: number,
 * }}
 */
export function buildCharacterBodyColliders(characterRoot) {
  if (!characterRoot) {
    return { capsules: [], floorY: 0, characterHeight: 1.75 };
  }

  characterRoot.updateMatrixWorld(true);
  const bounds = computeCharacterMeshBounds(characterRoot);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const H = Math.max(0.4, size.y || 1.75);
  const floorY = Number.isFinite(bounds.min.y) ? bounds.min.y : 0;

  // Gather character bones only (exclude AB_Equip bones)
  const bones = [];
  const seen = new Set();
  characterRoot.traverse((obj) => {
    if (obj.isBone && !seen.has(obj) && !/^AB_Equip/i.test(obj.name || '')) {
      // Also exclude bones that live inside any equipment rig container (e.g. preserved skeletons)
      let cur = obj.parent;
      while (cur && cur !== characterRoot) {
        if (/^AB_Equipment_(Socket|Rig)/i.test(cur.name || '')) return;
        cur = cur.parent;
      }
      seen.add(obj);
      bones.push(obj);
    }
  });

  const b = {};
  for (const [key, patterns] of Object.entries(BONE_MATCHERS)) {
    b[key] = findBone(bones, patterns);
  }

  // The limits below are for people-sized characters in metres; one modelled in centimetres needs them scaled up
  const k = H > 4 || H < 0.6 ? H / 1.75 : 1;

  const capsules = [];
  const addCapsule = (id, label, boneA, boneB, radius, skipSlots = [], offsetA = null, offsetB = null) => {
    if (!boneA) return;
    capsules.push({
      id,
      label,
      boneA,
      boneB: boneB || null,
      offsetA: offsetA ? offsetA.clone() : new THREE.Vector3(),
      offsetB: offsetB ? offsetB.clone() : new THREE.Vector3(),
      radius: Math.max(0.025 * k, radius),
      skipSlots,
    });
  };

  // Estimate torso radius conservatively from character depth/height so backpacks sit snug without clipping
  const torsoRadius = THREE.MathUtils.clamp(Math.min(H * 0.11, size.z * 0.34, size.x * 0.24), H * 0.065, H * 0.14);
  const armRadius = THREE.MathUtils.clamp(H * 0.044, 0.028 * k, 0.095 * k);
  const legRadius = THREE.MathUtils.clamp(H * 0.058, 0.035 * k, 0.125 * k);
  const headRadius = THREE.MathUtils.clamp(H * 0.088, 0.055 * k, 0.19 * k);

  // Torso (Hips -> Chest/Neck)
  const torsoBottom = b.hips || b.spine;
  const torsoTop = b.chest || b.neck || b.head || b.spine;
  if (torsoBottom && torsoTop && torsoBottom !== torsoTop) {
    addCapsule('torso', 'Torso / Back', torsoBottom, torsoTop, torsoRadius, []);
  } else if (torsoBottom) {
    addCapsule(
      'torso',
      'Torso / Back',
      torsoBottom,
      null,
      torsoRadius,
      [],
      new THREE.Vector3(0, -H * 0.12, 0),
      new THREE.Vector3(0, H * 0.16, 0),
    );
  }

  // Head
  if (b.head) {
    addCapsule(
      'head',
      'Head',
      b.head,
      null,
      headRadius,
      ['head'],
      new THREE.Vector3(0, H * 0.04, 0),
      new THREE.Vector3(0, H * 0.06, 0),
    );
  }

  // Arms
  if (b.leftUpperArm && b.leftForearm) {
    addCapsule('leftUpperArm', 'Left Arm', b.leftUpperArm, b.leftForearm, armRadius, ['leftShoulder']);
  }
  if (b.leftForearm && b.leftHand) {
    addCapsule('leftForearm', 'Left Forearm', b.leftForearm, b.leftHand, armRadius * 0.88, ['leftHand']);
  }
  if (b.rightUpperArm && b.rightForearm) {
    addCapsule('rightUpperArm', 'Right Arm', b.rightUpperArm, b.rightForearm, armRadius, ['rightShoulder']);
  }
  if (b.rightForearm && b.rightHand) {
    addCapsule('rightForearm', 'Right Forearm', b.rightForearm, b.rightHand, armRadius * 0.88, ['rightHand']);
  }

  // Legs
  if (b.leftThigh && b.leftShin) {
    addCapsule('leftThigh', 'Left Thigh', b.leftThigh, b.leftShin, legRadius, []);
  }
  if (b.leftShin && b.leftFoot) {
    addCapsule('leftShin', 'Left Leg', b.leftShin, b.leftFoot, legRadius * 0.82, []);
  }
  if (b.rightThigh && b.rightShin) {
    addCapsule('rightThigh', 'Right Thigh', b.rightThigh, b.rightShin, legRadius, []);
  }
  if (b.rightShin && b.rightFoot) {
    addCapsule('rightShin', 'Right Leg', b.rightShin, b.rightFoot, legRadius * 0.82, []);
  }

  // Fallback for non-humanoid or single-bone characters: single fitted body capsule
  if (capsules.length === 0) {
    const anchor = bones[0] || characterRoot;
    const invAnchor = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
    const pBot = new THREE.Vector3(center.x, bounds.min.y + H * 0.22, center.z).applyMatrix4(invAnchor);
    const pTop = new THREE.Vector3(center.x, bounds.max.y - H * 0.16, center.z).applyMatrix4(invAnchor);
    addCapsule('body', 'Character Body', anchor, null, torsoRadius, [], pBot, pTop);
  }

  return { capsules, floorY, characterHeight: H };
}

/**
 * Generates multi-sphere collision probes attached to the equipment rig's bones.
 * For single-bone rigid gear (swords, shields, rigid backpacks), distributes 3-5
 * spheres across the mesh's longest axis so blade tips, shield edges, and backpack
 * corners all collide cleanly.
 *
 * @param {object} rig - buildEquipmentRig() output
 * @returns {Array<{ boneIndex: number, localOffset: THREE.Vector3, radius: number, label: string }>}
 */
export function buildEquipmentProbes(rig, options = {}) {
  if (!rig?.bones?.length || !rig?.container) return [];
  const { boneToChainId = null, pieceId = 'primary' } = options;

  rig.container.updateMatrixWorld(true);
  const invContainer = new THREE.Matrix4().copy(rig.container.matrixWorld).invert();

  // Compute equipment local bounds inside rig.container
  const box = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  const toLocal = new THREE.Matrix4();

  rig.container.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || obj.userData?.isViewportHelper) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;
    toLocal.multiplyMatrices(invContainer, obj.matrixWorld);
    const stride = pos.count > 4000 ? Math.ceil(pos.count / 4000) : 1;
    for (let i = 0; i < pos.count; i += stride) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(toLocal);
      box.expandByPoint(tmpV);
    }
  });

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-0.1, -0.1, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
  }

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dimsSorted = [size.x, size.y, size.z].sort((a, b) => a - b);
  // Use thinner/medium cross-section so flat shields & swords don't get oversized spheres
  const baseRadius = Math.max(0.025, Math.min(dimsSorted[1] * 0.42, (dimsSorted[0] + dimsSorted[1]) * 0.28));

  const probes = [];
  const rootBone = rig.bones[0];
  const invRootBone = new THREE.Matrix4().copy(rootBone.matrixWorld).invert();

  if (rig.bones.length === 1) {
    // Distribute 3 to 5 spheres along longest axis (e.g. sword blade, shield span, backpack height)
    const longest = Math.max(size.x, size.y, size.z);
    const axis = size.y >= size.x && size.y >= size.z ? 'y' : size.x >= size.z ? 'x' : 'z';
    const count = longest > baseRadius * 4.5 ? 5 : longest > baseRadius * 2.2 ? 3 : 1;
    const span = Math.max(0, longest * 0.5 - baseRadius * 0.6);

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1..+1
      const pt = center.clone();
      pt[axis] += t * span;
      // Convert container-local point -> rootBone-local point
      pt.applyMatrix4(rig.container.matrixWorld).applyMatrix4(invRootBone);
      probes.push({
        boneIndex: 0,
        localOffset: pt,
        radius: baseRadius,
        label: count === 1 ? 'Equip' : `Equip #${i + 1}`,
        chainId: 'root',
        pieceId,
      });
    }
  } else {
    // Multi-bone flexible equipment: one probe per bone at the bone origin
    const boneRadius = Math.max(0.025, baseRadius * 0.82);
    for (let i = 0; i < rig.bones.length; i++) {
      probes.push({
        boneIndex: i,
        localOffset: new THREE.Vector3(0, 0, 0),
        radius: i === 0 ? boneRadius * 0.9 : boneRadius,
        label: rig.bones[i].name || `Bone ${i}`,
        chainId: i === 0 ? 'root' : (boneToChainId?.get(i) || `bone_${i}`),
        pieceId,
      });
    }
  }

  return probes;
}

/**
 * Evaluates a body capsule's live world endpoints (a, b).
 */
export function getCapsuleWorldEndpoints(cap, outA, outB) {
  cap.boneA.updateMatrixWorld(false);
  if (cap.boneB) {
    cap.boneB.updateMatrixWorld(false);
    outA.copy(cap.offsetA).applyMatrix4(cap.boneA.matrixWorld);
    outB.copy(cap.offsetB).applyMatrix4(cap.boneB.matrixWorld);
  } else {
    outA.copy(cap.offsetA).applyMatrix4(cap.boneA.matrixWorld);
    outB.copy(cap.offsetB).applyMatrix4(cap.boneA.matrixWorld);
  }
}

const _segAB = new THREE.Vector3();
const _segAP = new THREE.Vector3();

/**
 * Finds the closest point on segment [a, b] to point p.
 */
export function closestPointOnSegment(p, a, b, out) {
  _segAB.subVectors(b, a);
  const lenSq = _segAB.lengthSq();
  if (lenSq < 1e-10) {
    return out.copy(a);
  }
  _segAP.subVectors(p, a);
  const t = THREE.MathUtils.clamp(_segAP.dot(_segAB) / lenSq, 0, 1);
  return out.copy(a).addScaledVector(_segAB, t);
}

/**
 * Live 3D wireframe overlay displaying character body capsules (emerald),
 * equipment collision spheres (amber), and active collision contact rings (red/gold).
 */
export class CollisionDebugOverlay {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'AB_Collision_Overlay';
    this.group.userData.isViewportHelper = true;
    this.group.visible = false;

    this._bodyGroup = new THREE.Group();
    this._equipGroup = new THREE.Group();
    this._contactGroup = new THREE.Group();
    this.group.add(this._bodyGroup, this._equipGroup, this._contactGroup);

    this._bodyMeshes = [];
    this._equipMeshes = [];
    this._contactMeshes = [];

    this._bodyMat = new THREE.MeshBasicMaterial({
      color: 0x3ddc84,
      wireframe: true,
      transparent: true,
      opacity: 0.38,
      depthTest: true,
    });
    this._bodyHitMat = new THREE.MeshBasicMaterial({
      color: 0xff5a5f,
      wireframe: true,
      transparent: true,
      opacity: 0.78,
      depthTest: true,
    });
    this._equipMat = new THREE.MeshBasicMaterial({
      color: 0xffb82e,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
      depthTest: true,
    });
    this._contactMat = new THREE.MeshBasicMaterial({
      color: 0xff4d4f,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });

    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpMid = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpScale = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._tmpQuat = new THREE.Quaternion();
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible);
  }

  _clearGroup(grp) {
    while (grp.children.length) {
      const c = grp.children[0];
      grp.remove(c);
      c.geometry?.dispose?.();
    }
  }

  rebuild(bodyColliders, equipProbes) {
    this._clearGroup(this._bodyGroup);
    this._clearGroup(this._equipGroup);
    this._bodyMeshes = [];
    this._equipMeshes = [];

    if (bodyColliders?.capsules) {
      for (const cap of bodyColliders.capsules) {
        const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(1, 1, 4, 10), this._bodyMat);
        mesh.userData = { cap, isViewportHelper: true };
        this._bodyGroup.add(mesh);
        this._bodyMeshes.push(mesh);
      }
    }

    if (equipProbes?.length) {
      for (const probe of equipProbes) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), this._equipMat);
        mesh.userData = { probe, isViewportHelper: true };
        this._equipGroup.add(mesh);
        this._equipMeshes.push(mesh);
      }
    }
  }

  update(bodyColliders, rig, equipProbes, contacts = [], activeSlot = '') {
    if (!this.group.visible) return;

    const hitIds = new Set(contacts.map((c) => c.capsuleId));

    // Sync character body capsules
    for (const mesh of this._bodyMeshes) {
      const cap = mesh.userData.cap;
      const skipped = activeSlot && cap.skipSlots?.includes(activeSlot);
      mesh.visible = !skipped;
      if (skipped) continue;

      getCapsuleWorldEndpoints(cap, this._tmpA, this._tmpB);
      this._tmpMid.addVectors(this._tmpA, this._tmpB).multiplyScalar(0.5);
      this._tmpDir.subVectors(this._tmpB, this._tmpA);
      const segLen = this._tmpDir.length();

      // Unit CapsuleGeometry(1, 1) has total height = 3 (radius 1, cylinder length 1).
      // Approximate visually by scaling X/Z = radius, Y = (segLen + 2*radius) / 3.
      mesh.position.copy(this._tmpMid);
      if (segLen > 1e-4) {
        this._tmpDir.divideScalar(segLen);
        this._tmpQuat.setFromUnitVectors(this._up, this._tmpDir);
        mesh.quaternion.copy(this._tmpQuat);
      } else {
        mesh.quaternion.identity();
      }
      const totalH = segLen + cap.radius * 2;
      mesh.scale.set(cap.radius, Math.max(cap.radius * 0.67, totalH / 3), cap.radius);
      mesh.material = hitIds.has(cap.id) ? this._bodyHitMat : this._bodyMat;
    }

    // Sync equipment probe spheres
    for (const mesh of this._equipMeshes) {
      const probe = mesh.userData.probe;
      const bone = rig?.bones?.[probe.boneIndex];
      if (!bone) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      bone.updateMatrixWorld(false);
      this._tmpA.copy(probe.localOffset).applyMatrix4(bone.matrixWorld);
      bone.getWorldScale(this._tmpScale);
      const avgS = Math.max(0.01, (Math.abs(this._tmpScale.x) + Math.abs(this._tmpScale.y) + Math.abs(this._tmpScale.z)) / 3);
      mesh.position.copy(this._tmpA);
      mesh.scale.setScalar(probe.radius * avgS);
    }

    // Contact point markers
    while (this._contactMeshes.length < contacts.length) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), this._contactMat);
      m.renderOrder = 15;
      m.userData.isViewportHelper = true;
      this._contactGroup.add(m);
      this._contactMeshes.push(m);
    }
    for (let i = 0; i < this._contactMeshes.length; i++) {
      const m = this._contactMeshes[i];
      if (i < contacts.length) {
        m.visible = true;
        m.position.copy(contacts[i].worldPoint);
      } else {
        m.visible = false;
      }
    }
  }

  dispose() {
    this._clearGroup(this._bodyGroup);
    this._clearGroup(this._equipGroup);
    this._clearGroup(this._contactGroup);
    this._bodyMat.dispose();
    this._bodyHitMat.dispose();
    this._equipMat.dispose();
    this._contactMat.dispose();
  }
}
