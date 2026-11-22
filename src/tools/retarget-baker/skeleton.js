import * as THREE from 'three';

/**
 * Canonical humanoid slots in display order, grouped by body region.
 */
export const HUMANOID_SLOTS = [
  // Core & Spine
  { id: 'hips', label: 'Hips', group: 'Core', required: true },
  { id: 'spine', label: 'Spine', group: 'Core' },
  { id: 'chest', label: 'Chest', group: 'Core' },
  { id: 'upperChest', label: 'Upper Chest', group: 'Core' },
  { id: 'neck', label: 'Neck', group: 'Core' },
  { id: 'head', label: 'Head', group: 'Core' },

  // Left Leg
  { id: 'leftUpperLeg', label: 'Left Upper Leg', group: 'Left Leg', side: 'left' },
  { id: 'leftLowerLeg', label: 'Left Lower Leg', group: 'Left Leg', side: 'left' },
  { id: 'leftFoot', label: 'Left Foot', group: 'Left Leg', side: 'left' },
  { id: 'leftToes', label: 'Left Toes', group: 'Left Leg', side: 'left' },

  // Right Leg
  { id: 'rightUpperLeg', label: 'Right Upper Leg', group: 'Right Leg', side: 'right' },
  { id: 'rightLowerLeg', label: 'Right Lower Leg', group: 'Right Leg', side: 'right' },
  { id: 'rightFoot', label: 'Right Foot', group: 'Right Leg', side: 'right' },
  { id: 'rightToes', label: 'Right Toes', group: 'Right Leg', side: 'right' },

  // Left Arm
  { id: 'leftShoulder', label: 'Left Shoulder', group: 'Left Arm', side: 'left' },
  { id: 'leftUpperArm', label: 'Left Upper Arm', group: 'Left Arm', side: 'left' },
  { id: 'leftLowerArm', label: 'Left Lower Arm', group: 'Left Arm', side: 'left' },
  { id: 'leftHand', label: 'Left Hand', group: 'Left Arm', side: 'left' },

  // Right Arm
  { id: 'rightShoulder', label: 'Right Shoulder', group: 'Right Arm', side: 'right' },
  { id: 'rightUpperArm', label: 'Right Upper Arm', group: 'Right Arm', side: 'right' },
  { id: 'rightLowerArm', label: 'Right Lower Arm', group: 'Right Arm', side: 'right' },
  { id: 'rightHand', label: 'Right Hand', group: 'Right Arm', side: 'right' },

  // Left Fingers
  { id: 'leftThumb1', label: 'L Thumb 1', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftThumb2', label: 'L Thumb 2', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftThumb3', label: 'L Thumb 3', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftIndex1', label: 'L Index 1', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftIndex2', label: 'L Index 2', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftIndex3', label: 'L Index 3', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftMiddle1', label: 'L Middle 1', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftMiddle2', label: 'L Middle 2', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftMiddle3', label: 'L Middle 3', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftRing1', label: 'L Ring 1', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftRing2', label: 'L Ring 2', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftRing3', label: 'L Ring 3', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftLittle1', label: 'L Little 1', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftLittle2', label: 'L Little 2', group: 'Fingers', side: 'left', finger: true },
  { id: 'leftLittle3', label: 'L Little 3', group: 'Fingers', side: 'left', finger: true },

  // Right Fingers
  { id: 'rightThumb1', label: 'R Thumb 1', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightThumb2', label: 'R Thumb 2', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightThumb3', label: 'R Thumb 3', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightIndex1', label: 'R Index 1', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightIndex2', label: 'R Index 2', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightIndex3', label: 'R Index 3', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightMiddle1', label: 'R Middle 1', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightMiddle2', label: 'R Middle 2', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightMiddle3', label: 'R Middle 3', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightRing1', label: 'R Ring 1', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightRing2', label: 'R Ring 2', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightRing3', label: 'R Ring 3', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightLittle1', label: 'R Little 1', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightLittle2', label: 'R Little 2', group: 'Fingers', side: 'right', finger: true },
  { id: 'rightLittle3', label: 'R Little 3', group: 'Fingers', side: 'right', finger: true },
];

export const MIRROR_SLOT_MAP = Object.fromEntries(
  HUMANOID_SLOTS.map((s) => {
    if (s.id.startsWith('left')) return [s.id, 'right' + s.id.slice(4)];
    if (s.id.startsWith('right')) return [s.id, 'left' + s.id.slice(5)];
    return [s.id, s.id];
  })
);

const VRM_TO_CANONICAL = {
  hips: 'hips',
  spine: 'spine',
  chest: 'chest',
  upperChest: 'upperChest',
  neck: 'neck',
  head: 'head',
  leftUpperLeg: 'leftUpperLeg',
  leftLowerLeg: 'leftLowerLeg',
  leftFoot: 'leftFoot',
  leftToes: 'leftToes',
  rightUpperLeg: 'rightUpperLeg',
  rightLowerLeg: 'rightLowerLeg',
  rightFoot: 'rightFoot',
  rightToes: 'rightToes',
  leftShoulder: 'leftShoulder',
  leftUpperArm: 'leftUpperArm',
  leftLowerArm: 'leftLowerArm',
  leftHand: 'leftHand',
  rightShoulder: 'rightShoulder',
  rightUpperArm: 'rightUpperArm',
  rightLowerArm: 'rightLowerArm',
  rightHand: 'rightHand',
  leftThumbMetacarpal: 'leftThumb1',
  leftThumbProximal: 'leftThumb2',
  leftThumbDistal: 'leftThumb3',
  leftThumbIntermediate: 'leftThumb2',
  leftIndexProximal: 'leftIndex1',
  leftIndexIntermediate: 'leftIndex2',
  leftIndexDistal: 'leftIndex3',
  leftMiddleProximal: 'leftMiddle1',
  leftMiddleIntermediate: 'leftMiddle2',
  leftMiddleDistal: 'leftMiddle3',
  leftRingProximal: 'leftRing1',
  leftRingIntermediate: 'leftRing2',
  leftRingDistal: 'leftRing3',
  leftLittleProximal: 'leftLittle1',
  leftLittleIntermediate: 'leftLittle2',
  leftLittleDistal: 'leftLittle3',
  rightThumbMetacarpal: 'rightThumb1',
  rightThumbProximal: 'rightThumb2',
  rightThumbDistal: 'rightThumb3',
  rightThumbIntermediate: 'rightThumb2',
  rightIndexProximal: 'rightIndex1',
  rightIndexIntermediate: 'rightIndex2',
  rightIndexDistal: 'rightIndex3',
  rightMiddleProximal: 'rightMiddle1',
  rightMiddleIntermediate: 'rightMiddle2',
  rightMiddleDistal: 'rightMiddle3',
  rightRingProximal: 'rightRing1',
  rightRingIntermediate: 'rightRing2',
  rightRingDistal: 'rightRing3',
  rightLittleProximal: 'rightLittle1',
  rightLittleIntermediate: 'rightLittle2',
  rightLittleDistal: 'rightLittle3',
};

/**
 * Parses a Three.js track target bone/object name from a track name like
 * "mixamorigHips.quaternion", ".bones[Hips].position", or "Armature/Hips.position".
 */
export function parseTrackTargetName(trackName) {
  const propIdx = trackName.lastIndexOf('.');
  if (propIdx === -1) return { nodeName: trackName, property: '' };
  const property = trackName.slice(propIdx + 1);
  let raw = trackName.slice(0, propIdx);
  const bonesMatch = raw.match(/\.bones\[([^\]]+)\]$/);
  if (bonesMatch) return { nodeName: bonesMatch[1], property };
  if (raw.startsWith('.bones[')) {
    return { nodeName: raw.slice(7, -1), property };
  }
  if (raw.includes('/')) raw = raw.split('/').pop();
  return { nodeName: raw, property };
}

/**
 * Collects all skeleton bones from a root Object3D (from SkinnedMesh skeletons
 * and scene traversal, falling back to animated transform nodes for meshless clips).
 */
export function collectSkeletonBones(root, clips = []) {
  const seen = new Set();
  const bones = [];
  const add = (node) => {
    if (!node || seen.has(node)) return;
    seen.add(node);
    bones.push(node);
  };

  root.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.skeleton?.bones) {
      for (const b of obj.skeleton.bones) add(b);
    }
    if (obj.isBone) add(obj);
  });

  if (bones.length === 0 && clips.length > 0) {
    const byName = new Map();
    root.traverse((obj) => {
      if (obj !== root && !obj.isMesh && !obj.isLight && !obj.isCamera && obj.name) {
        byName.set(obj.name, obj);
      }
    });
    for (const clip of clips) {
      for (const track of clip.tracks || []) {
        const { nodeName } = parseTrackTargetName(track.name);
        const hit = byName.get(nodeName);
        if (hit) add(hit);
      }
    }
    // Also add ancestors/children between animated nodes
    if (bones.length > 0) {
      root.traverse((obj) => {
        if (obj !== root && !obj.isMesh && obj.children?.length > 0 && obj.name && !/^(Scene|RootNode|Armature)$/i.test(obj.name)) {
          add(obj);
        }
      });
    }
  }

  return bones;
}

/**
 * Helper: checks whether a bone is a twist, roll, IK, or corrective helper leaf/sub-bone
 * that should not be treated as a primary limb joint.
 */
export function isHelperOrTwistBone(name = '') {
  return /(twist|roll|corrective|ik_|_ik\b|pole|target|helper|end$|_end$|\bnub\b|share| bend)/i.test(name);
}

/**
 * Evaluates a clip at a specific time (default t = 0) onto the given root hierarchy.
 */
export function applyClipFrame(root, clip, time = 0) {
  if (!clip) return;
  const byName = new Map();
  root.traverse((o) => {
    if (o.name) byName.set(o.name, o);
  });

  for (const track of clip.tracks || []) {
    const { nodeName, property } = parseTrackTargetName(track.name);
    const node = byName.get(nodeName);
    if (!node || !track.times?.length) continue;

    // Find sample index at or before `time`
    let idx = 0;
    while (idx + 1 < track.times.length && track.times[idx + 1] <= time) idx++;

    if (property === 'quaternion' && track.values.length >= (idx + 1) * 4) {
      const o = idx * 4;
      node.quaternion.set(track.values[o], track.values[o + 1], track.values[o + 2], track.values[o + 3]).normalize();
    } else if (property === 'position' && track.values.length >= (idx + 1) * 3) {
      const o = idx * 3;
      node.position.set(track.values[o], track.values[o + 1], track.values[o + 2]);
    } else if (property === 'scale' && track.values.length >= (idx + 1) * 3) {
      const o = idx * 3;
      node.scale.set(track.values[o], track.values[o + 1], track.values[o + 2]);
    }
  }
  root.updateMatrixWorld(true);
}

/**
 * Snapshots current local transforms of all objects under `root`.
 */
export function snapshotTransforms(root) {
  const snap = new Map();
  root.traverse((obj) => {
    snap.set(obj, {
      position: obj.position.clone(),
      quaternion: obj.quaternion.clone(),
      scale: obj.scale.clone(),
    });
  });
  return snap;
}

/**
 * Restores local transforms previously saved by `snapshotTransforms(root)`.
 */
export function restoreTransforms(root, snap) {
  for (const [obj, t] of snap.entries()) {
    obj.position.copy(t.position);
    obj.quaternion.copy(t.quaternion);
    obj.scale.copy(t.scale);
  }
  root.updateMatrixWorld(true);
}

/**
 * Determines the bind-pose world matrices of bones from a SkinnedMesh, automatically
 * choosing between world-space bind matrices (FBX / three.js) and mesh-space bind
 * matrices (glTF: M_mesh * B_i) by comparing both against the loaded scene pose.
 */
function resolveSkinBindWorldMatrices(root, bones) {
  const skinnedMeshes = [];
  root.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.skeleton?.bones?.length && obj.skeleton?.boneInverses?.length) {
      skinnedMeshes.push(obj);
    }
  });
  if (!skinnedMeshes.length) return null;

  root.updateMatrixWorld(true);
  const boneSet = new Set(bones);

  let errWorldSpace = 0;
  let errMeshSpace = 0;
  let count = 0;

  const worldSpaceMatrices = new Map();
  const meshSpaceMatrices = new Map();

  const tmpPosBind = new THREE.Vector3();
  const tmpQuatBind = new THREE.Quaternion();
  const tmpScaleBind = new THREE.Vector3();
  const tmpPosScene = new THREE.Vector3();
  const tmpQuatScene = new THREE.Quaternion();
  const tmpScaleScene = new THREE.Vector3();

  for (const mesh of skinnedMeshes) {
    const skel = mesh.skeleton;
    for (let i = 0; i < skel.bones.length; i++) {
      const bone = skel.bones[i];
      const inv = skel.boneInverses[i];
      if (!bone || !inv || !boneSet.has(bone) || worldSpaceMatrices.has(bone)) continue;

      const bindWorld = inv.clone().invert();
      const bindMesh = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, bindWorld);

      // Guard against singular matrices
      bindWorld.decompose(tmpPosBind, tmpQuatBind, tmpScaleBind);
      if (!Number.isFinite(tmpPosBind.x) || tmpScaleBind.lengthSq() < 1e-12) continue;

      worldSpaceMatrices.set(bone, bindWorld);
      meshSpaceMatrices.set(bone, bindMesh);

      bone.matrixWorld.decompose(tmpPosScene, tmpQuatScene, tmpScaleScene);

      const posErrA = tmpPosBind.distanceTo(tmpPosScene);
      const rotErrA = 1 - Math.abs(tmpQuatBind.dot(tmpQuatScene));

      bindMesh.decompose(tmpPosBind, tmpQuatBind, tmpScaleBind);
      const posErrB = tmpPosBind.distanceTo(tmpPosScene);
      const rotErrB = 1 - Math.abs(tmpQuatBind.dot(tmpQuatScene));

      errWorldSpace += posErrA + rotErrA * 2;
      errMeshSpace += posErrB + rotErrB * 2;
      count++;
    }
  }

  if (count === 0) return null;
  const space = errMeshSpace + 1e-5 < errWorldSpace ? 'mesh' : 'world';
  const chosen = space === 'mesh' ? meshSpaceMatrices : worldSpaceMatrices;
  return { matrices: chosen, space, errWorldSpace, errMeshSpace };
}

/**
 * Applies a map of desired world matrices to `bones` top-down, updating their local
 * position/quaternion/scale and recomputing world matrices cleanly.
 */
function applyWorldMatricesTopDown(root, bones, worldMatrixMap) {
  root.updateMatrixWorld(true);
  const boneSet = new Set(bones);

  // Depth-sort bones top-down so parents are updated before children
  const depthOf = (node) => {
    let d = 0;
    let cur = node.parent;
    while (cur) { d++; cur = cur.parent; }
    return d;
  };
  const sorted = [...bones].sort((a, b) => depthOf(a) - depthOf(b));
  const invParent = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();

  for (const bone of sorted) {
    const targetWorld = worldMatrixMap.get(bone);
    if (!targetWorld) {
      bone.updateMatrixWorld(true);
      continue;
    }
    if (bone.parent) {
      bone.parent.updateMatrixWorld(false);
      invParent.copy(bone.parent.matrixWorld).invert();
      localMat.multiplyMatrices(invParent, targetWorld);
    } else {
      localMat.copy(targetWorld);
    }
    localMat.decompose(bone.position, bone.quaternion, bone.scale);
    bone.quaternion.normalize();
    bone.updateMatrixWorld(true);
  }
  root.updateMatrixWorld(true);
}

/**
 * Extracts the rest pose of a character or animation source skeleton.
 *
 * @param {THREE.Object3D} root
 * @param {'auto'|'bind'|'scene'|'first-frame'|'t-pose'} [mode='auto']
 * @param {THREE.AnimationClip|null} [firstFrameClip=null]
 */
export function extractRestPose(root, mode = 'auto', firstFrameClip = null) {
  const bones = collectSkeletonBones(root, firstFrameClip ? [firstFrameClip] : []);
  const saved = snapshotTransforms(root);

  try {
    root.updateMatrixWorld(true);
    const bindInfo = resolveSkinBindWorldMatrices(root, bones);

    if (mode === 'first-frame' && firstFrameClip) {
      applyClipFrame(root, firstFrameClip, 0);
    } else if (mode === 'bind' && bindInfo) {
      applyWorldMatricesTopDown(root, bones, bindInfo.matrices);
    } else if (mode === 'auto' && bindInfo) {
      // Pick bind matrices when they are well-formed; resolveSkinBindWorldMatrices already
      // picked between world-space (FBX/three.js) and mesh-space (glTF) to match the loaded pose.
      applyWorldMatricesTopDown(root, bones, bindInfo.matrices);
    }

    root.updateMatrixWorld(true);

    const worldPos = new Map();
    const worldQuat = new Map();
    const worldScale = new Map();
    const localPos = new Map();
    const localQuat = new Map();
    const localScale = new Map();
    const parentWorldQuat = new Map();
    const parentWorldMatrix = new Map();
    const boneByName = new Map();

    for (const bone of bones) {
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      bone.matrixWorld.decompose(wp, wq, ws);
      wq.normalize();

      worldPos.set(bone.name, wp);
      worldQuat.set(bone.name, wq);
      worldScale.set(bone.name, ws);

      localPos.set(bone.name, bone.position.clone());
      localQuat.set(bone.name, bone.quaternion.clone().normalize());
      localScale.set(bone.name, bone.scale.clone());

      const pwq = new THREE.Quaternion();
      const pwm = new THREE.Matrix4();
      if (bone.parent) {
        bone.parent.matrixWorld.decompose(new THREE.Vector3(), pwq, new THREE.Vector3());
        pwq.normalize();
        pwm.copy(bone.parent.matrixWorld);
      }
      parentWorldQuat.set(bone.name, pwq);
      parentWorldMatrix.set(bone.name, pwm);
      boneByName.set(bone.name, bone);
    }

    return {
      mode,
      bindSpace: bindInfo?.space ?? 'scene',
      bones,
      boneByName,
      worldPos,
      worldQuat,
      worldScale,
      localPos,
      localQuat,
      localScale,
      parentWorldQuat,
      parentWorldMatrix,
    };
  } finally {
    restoreTransforms(root, saved);
  }
}

/**
 * Forces a detected humanoid's rest pose into a clean T-pose (arms horizontal along
 * the character's left/right axes, legs straight down along -Y) and returns the new RestPose.
 */
export function forceTPoseRestPose(root, detection) {
  const saved = snapshotTransforms(root);
  try {
    const basePose = detection.restPose;
    // Start from the detected rest pose
    for (const bone of basePose.bones) {
      const lp = basePose.localPos.get(bone.name);
      const lq = basePose.localQuat.get(bone.name);
      const ls = basePose.localScale.get(bone.name);
      if (lp && lq && ls) {
        bone.position.copy(lp);
        bone.quaternion.copy(lq);
        bone.scale.copy(ls);
      }
    }
    root.updateMatrixWorld(true);

    const { slots, facing } = detection;
    const alignChain = (chainIds, desiredWorldDir) => {
      for (let i = 0; i < chainIds.length - 1; i++) {
        const boneName = slots[chainIds[i]];
        const childName = slots[chainIds[i + 1]];
        if (!boneName || !childName) continue;
        const bone = basePose.boneByName.get(boneName);
        const child = basePose.boneByName.get(childName);
        if (!bone || !child) continue;

        bone.updateMatrixWorld(true);
        child.updateMatrixWorld(true);
        const p0 = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
        const p1 = new THREE.Vector3().setFromMatrixPosition(child.matrixWorld);
        const curDir = p1.sub(p0);
        if (curDir.lengthSq() < 1e-10) continue;
        curDir.normalize();

        const swing = new THREE.Quaternion().setFromUnitVectors(curDir, desiredWorldDir);
        const wq = new THREE.Quaternion();
        bone.matrixWorld.decompose(new THREE.Vector3(), wq, new THREE.Vector3());
        const newWq = swing.multiply(wq).normalize();

        const pwq = new THREE.Quaternion();
        if (bone.parent) {
          bone.parent.matrixWorld.decompose(new THREE.Vector3(), pwq, new THREE.Vector3());
        }
        bone.quaternion.copy(pwq.invert().multiply(newWq)).normalize();
        bone.updateMatrixWorld(true);
      }
    };

    const down = new THREE.Vector3(0, -1, 0);
    alignChain(['leftUpperArm', 'leftLowerArm', 'leftHand'], facing.left);
    alignChain(['rightUpperArm', 'rightLowerArm', 'rightHand'], facing.right);
    alignChain(['leftUpperLeg', 'leftLowerLeg', 'leftFoot'], down);
    alignChain(['rightUpperLeg', 'rightLowerLeg', 'rightFoot'], down);

    return extractRestPose(root, 'scene');
  } finally {
    restoreTransforms(root, saved);
  }
}

/**
 * Matches bone names to canonical humanoid slots using common naming patterns
 * (Mixamo, Character Creator / AccuRig, Unreal, Blender/Rigify, Unity/VRM, Meshy/Tripo).
 */
export function matchSlotByName(rawName) {
  if (!rawName) return null;
  if (isHelperOrTwistBone(rawName)) return null;

  // Strip common namespaces/prefixes
  const clean = rawName
    .replace(/^.*[:|]/, '')
    .replace(/^(mixamorig\d*_?|CC_Base_|DEF-|ORG-|MCH-|Bip01_|Bip001_|ValveBiped\.Bip01_)/i, '')
    .trim();

  // Detect side from prefix or suffix
  let side = null;
  if (/(^|[_\s.-])(left|l)([_\s.-]|$)/i.test(clean) || /^l[A-Z]/.test(clean) || /[_\s.-]l$/i.test(clean)) {
    side = 'left';
  } else if (/(^|[_\s.-])(right|r)([_\s.-]|$)/i.test(clean) || /^r[A-Z]/.test(clean) || /[_\s.-]r$/i.test(clean)) {
    side = 'right';
  }

  const lower = clean.toLowerCase();

  // Fingers first so "HandThumb1" doesn't match "Hand"
  if (side) {
    const fingerPatterns = [
      ['Thumb', /thumb/i],
      ['Index', /index/i],
      ['Middle', /(middle|\bmid\b)/i],
      ['Ring', /ring/i],
      ['Little', /(little|pinky)/i],
    ];
    for (const [fName, re] of fingerPatterns) {
      if (re.test(clean)) {
        if (/4|end|tip/i.test(clean)) return null;
        if (/3|distal/i.test(clean)) return `${side}${fName}3`;
        if (/2|intermediate|mid/i.test(clean)) return `${side}${fName}2`;
        return `${side}${fName}1`;
      }
    }
  }

  // Core / Spine / Head (must be unsided)
  if (!side) {
    // CC_Base_Hip or Hips -> hips; note CC_Base_Pelvis is distinguished so shape can verify
    if (/^(hips?|b_hips)$/i.test(clean)) return 'hips';
    if (/^pelvis$/i.test(clean)) return 'hips_or_pelvis';
    if (/^(waist|spine|spine0?1|spine_01|abdomen)$/i.test(clean)) return 'spine';
    if (/^(spine1|spine0?2|spine_02|chest|thorax)$/i.test(clean)) return 'chest';
    if (/^(spine2|spine0?3|spine_03|upper[_\s.-]?chest)$/i.test(clean)) return 'upperChest';
    if (/^(neck|neck0?1|neck_01)$/i.test(clean)) return 'neck';
    if (/^(head)$/i.test(clean)) return 'head';
  }

  if (side) {
    if (/(upleg|upper[_\s.-]?leg|thigh)/i.test(lower)) return `${side}UpperLeg`;
    if (/(leg|lower[_\s.-]?leg|calf|shin|knee)/i.test(lower) && !/up|thigh/i.test(lower)) return `${side}LowerLeg`;
    if (/(foot|ankle)/i.test(lower) && !/toe|ball/i.test(lower)) return `${side}Foot`;
    if (/(toe|ball)/i.test(lower) && !/end|tip|nub/i.test(lower)) return `${side}Toes`;

    if (/(shoulder|clavicle|collar)/i.test(lower)) return `${side}Shoulder`;
    if (/(arm|upper[_\s.-]?arm)/i.test(lower) && !/(fore|lower|hand)/i.test(lower)) return `${side}UpperArm`;
    if (/(forearm|fore[_\s.-]?arm|lower[_\s.-]?arm|elbow)/i.test(lower)) return `${side}LowerArm`;
    if (/(hand|wrist)/i.test(lower)) return `${side}Hand`;
  }

  return null;
}

/**
 * Detects humanoid bones by skeleton shape, confirmed by names (or exact VRM labels).
 *
 * Rules enforced:
 * - VRM/VRMA humanoid labels are used exactly if present.
 * - Hips = where the two leg chains and the spine meet (so CC_Base_Hip, not CC_Base_Pelvis).
 * - Feet = lowest leaves on opposite sides. Head = highest leaf on the spine.
 * - Arms = leaves branching off the upper spine furthest to each side.
 * - Hand = where 3 or more finger chains split (or distal wrist bone).
 * - Upper vs lower limb = decided by where the bones sit along the chain.
 * - Left/right = which side of the character each chain is on, with the toes giving "forward".
 * - Names override a slot only if the named bone sits in the right region.
 */
export function detectHumanoid(root, options = {}) {
  const restMode = options.restMode || 'auto';
  const firstFrameClip = options.firstFrameClip || null;
  let restPose = extractRestPose(root, restMode === 't-pose' ? 'auto' : restMode, firstFrameClip);
  const { bones, boneByName, worldPos } = restPose;

  const emptyResult = (reason) => ({
    isHumanoid: false,
    method: 'none',
    reason,
    boneCount: bones.length,
    hips: null,
    slots: {},
    spineChain: [],
    extraChains: [],
    facing: {
      up: new THREE.Vector3(0, 1, 0),
      forward: new THREE.Vector3(0, 0, 1),
      left: new THREE.Vector3(1, 0, 0),
      right: new THREE.Vector3(-1, 0, 0),
      frameQuat: new THREE.Quaternion(),
    },
    hipHeight: 1,
    floorY: 0,
    restPose,
  });

  if (bones.length === 0) return emptyResult('No skeleton bones found.');

  // 1. Check for explicit VRM / VRMA humanoid bone labels
  const vrmMap = extractVrmHumanoidMap(root, boneByName);
  if (vrmMap && vrmMap.hips) {
    const geom = computeCharacterGeometry(vrmMap, restPose, root);
    const detection = {
      isHumanoid: true,
      method: 'vrm',
      boneCount: bones.length,
      hips: vrmMap.hips,
      slots: vrmMap,
      spineChain: [vrmMap.spine, vrmMap.chest, vrmMap.upperChest].filter(Boolean),
      extraChains: findExtraChains(bones, vrmMap),
      ...geom,
      restPose,
    };
    if (restMode === 't-pose') {
      restPose = forceTPoseRestPose(root, detection);
      detection.restPose = restPose;
    }
    return detection;
  }

  // 2. Build skeleton tree among collected bones
  const boneSet = new Set(bones);
  const childrenOf = new Map(bones.map((b) => [b, []]));
  const parentOf = new Map();
  for (const b of bones) {
    let p = b.parent;
    while (p && !boneSet.has(p)) p = p.parent;
    if (p) {
      parentOf.set(b, p);
      childrenOf.get(p).push(b);
    }
  }

  const posOf = (b) => worldPos.get(b.name) || new THREE.Vector3();

  // Bounding height of skeleton
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of bones) {
    const y = posOf(b).y;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const totalHeight = Math.max(0.01, maxY - minY);

  // Filter active structural children (ignore twist/roll leaf stubs)
  const structuralChildren = (b) => {
    const all = childrenOf.get(b) || [];
    const nonHelper = all.filter((c) => !isHelperOrTwistBone(c.name) || (childrenOf.get(c)?.length ?? 0) > 0);
    return nonHelper.length > 0 ? nonHelper : all;
  };

  // Subtree extreme helpers
  const getSubtreeLeaves = (start) => {
    const leaves = [];
    const walk = (node, path) => {
      const nextPath = [...path, node];
      const ch = structuralChildren(node);
      if (ch.length === 0) {
        leaves.push({ leaf: node, path: nextPath });
      } else {
        for (const c of ch) walk(c, nextPath);
      }
    };
    walk(start, []);
    return leaves;
  };

  // Find candidate Hips: where the two downward leg chains and the upward spine chain meet!
  let hipsBone = null;
  let leftLegBranch = null;
  let rightLegBranch = null;
  let spineBranch = null;

  // Evaluate every bone as a potential Hips hub
  let bestHipsScore = -Infinity;
  for (const candidate of bones) {
    const cy = posOf(candidate).y;
    const relY = (cy - minY) / totalHeight;
    if (relY < 0.2 || relY > 0.85) continue;

    const ch = structuralChildren(candidate);
    if (ch.length < 2) continue;

    // Collect upward branches (reaching near maxY) and downward branches (reaching near minY)
    // Note: in Character Creator, CC_Base_Hip has children [CC_Base_Waist (up), CC_Base_Pelvis (down -> L_Thigh, R_Thigh)]!
    const upBranches = [];
    const downLegChains = [];

    for (const c of ch) {
      const leaves = getSubtreeLeaves(c);
      const maxLeafY = Math.max(...leaves.map((l) => posOf(l.leaf).y));
      const minLeafY = Math.min(...leaves.map((l) => posOf(l.leaf).y));

      // Does this child branch upward toward the head/upper spine?
      if (maxLeafY > cy + totalHeight * 0.22) {
        upBranches.push({ start: c, maxLeafY, leaves });
      }

      // Does this child branch directly into a leg, OR is it a pelvis sub-hub that splits into two legs?
      const subCh = structuralChildren(c);
      const subPos = posOf(c);
      const isPelvisSubHub =
        subCh.length >= 2 &&
        Math.abs(subPos.y - cy) < totalHeight * 0.12 &&
        subCh.filter((sc) => {
          const sl = getSubtreeLeaves(sc);
          return Math.min(...sl.map((l) => posOf(l.leaf).y)) < cy - totalHeight * 0.25;
        }).length >= 2;

      if (isPelvisSubHub) {
        for (const sc of subCh) {
          const sl = getSubtreeLeaves(sc);
          const scMinY = Math.min(...sl.map((l) => posOf(l.leaf).y));
          if (scMinY < cy - totalHeight * 0.25) {
            downLegChains.push({ start: sc, viaPelvis: c, minLeafY: scMinY, leaves: sl });
          }
        }
      } else if (minLeafY < cy - totalHeight * 0.25) {
        downLegChains.push({ start: c, viaPelvis: null, minLeafY, leaves });
      }
    }

    if (upBranches.length >= 1 && downLegChains.length >= 2) {
      // Pick the highest-reaching upward branch as spine, and the two lowest-reaching opposite-side downward chains as legs
      upBranches.sort((a, b) => b.maxLeafY - a.maxLeafY);
      downLegChains.sort((a, b) => a.minLeafY - b.minLeafY);

      const legA = downLegChains[0];
      const legB = downLegChains[1];
      const spanUp = (upBranches[0].maxLeafY - cy) / totalHeight;
      const spanDown = (cy - 0.5 * (legA.minLeafY + legB.minLeafY)) / totalHeight;

      // Lateral separation of the two leg chains
      const pA = posOf(legA.start);
      const pB = posOf(legB.start);
      const latSep = Math.hypot(pA.x - pB.x, pA.z - pB.z) / totalHeight;

      let score = spanUp * 3 + spanDown * 3 + Math.min(latSep * 4, 1.2);
      // Prefer the true meeting point where spine and legs meet directly (not a pelvis below the spine fork)
      const nameSlot = matchSlotByName(candidate.name);
      if (nameSlot === 'hips') score += 1.5;
      if (nameSlot === 'hips_or_pelvis') score += 0.4;

      if (score > bestHipsScore) {
        bestHipsScore = score;
        hipsBone = candidate;
        spineBranch = upBranches[0].start;
        leftLegBranch = legA.start;
        rightLegBranch = legB.start;
      }
    }
  }

  // Fallback for non-standard or creature skeletons where no clear 3-way hip hub exists
  if (!hipsBone) {
    const namedHips = bones.find((b) => matchSlotByName(b.name) === 'hips') ||
      bones.find((b) => matchSlotByName(b.name) === 'hips_or_pelvis');
    if (namedHips) {
      hipsBone = namedHips;
    } else {
      // Top-most root bone in the skeleton
      const roots = bones.filter((b) => !parentOf.has(b));
      if (roots.length === 1 && structuralChildren(roots[0]).length === 1 && /^(root|armature|character|reference)$/i.test(roots[0].name)) {
        hipsBone = structuralChildren(roots[0])[0];
      } else {
        hipsBone = roots[0] || bones[0];
      }
      return {
        ...emptyResult('Non-humanoid skeleton: top-most bone mapped as root.'),
        hips: hipsBone.name,
        slots: { hips: hipsBone.name },
      };
    }
  }

  // Trace a single primary leg chain from `legStart` down to its lowest leaf
  const extractLegChain = (legStart) => {
    if (!legStart) return [];
    const leaves = getSubtreeLeaves(legStart);
    leaves.sort((a, b) => posOf(a.leaf).y - posOf(b.leaf).y);
    const rawPath = leaves[0]?.path || [legStart];
    return rawPath.filter((b, i) => i === 0 || !isHelperOrTwistBone(b.name));
  };

  const legChainA = extractLegChain(leftLegBranch);
  const legChainB = extractLegChain(rightLegBranch);

  // Assign [upperLeg, lowerLeg, foot, toes] along a leg chain by position along the chain
  const assignLegSlots = (chain) => {
    if (chain.length === 0) return {};
    if (chain.length === 1) return { upperLeg: chain[0] };
    if (chain.length === 2) return { upperLeg: chain[0], lowerLeg: chain[1] };
    if (chain.length === 3) return { upperLeg: chain[0], lowerLeg: chain[1], foot: chain[2] };
    // 4 or more bones: [upperLeg, lowerLeg, foot, toes, (optional toe-end)]
    // Identify the ankle (foot): the bone near the bottom where the vertical drop transitions to horizontal toe
    return {
      upperLeg: chain[0],
      lowerLeg: chain[1],
      foot: chain[2],
      toes: chain[3],
    };
  };

  const legSlotsA = assignLegSlots(legChainA);
  const legSlotsB = assignLegSlots(legChainB);

  // Determine character Forward vector from toes -> foot (or knee bend / lateral axis perpendicular)
  const up = new THREE.Vector3(0, 1, 0);
  const pLegA = posOf(legSlotsA.foot || legSlotsA.upperLeg || hipsBone);
  const pLegB = posOf(legSlotsB.foot || legSlotsB.upperLeg || hipsBone);
  const latVec = new THREE.Vector3(pLegB.x - pLegA.x, 0, pLegB.z - pLegA.z);
  if (latVec.lengthSq() < 1e-8) latVec.set(1, 0, 0);
  latVec.normalize();

  // Candidate forward axis is perpendicular to latVec in XZ plane
  const candFwd = new THREE.Vector3(-latVec.z, 0, latVec.x).normalize();
  const toeHint = new THREE.Vector3();

  for (const leg of [legSlotsA, legSlotsB]) {
    if (leg.foot && leg.toes) {
      const v = posOf(leg.toes).clone().sub(posOf(leg.foot));
      v.y = 0;
      if (v.lengthSq() > 1e-8) toeHint.add(v.normalize());
    } else if (leg.upperLeg && leg.lowerLeg && leg.foot) {
      // Knee bend points forward
      const mid = posOf(leg.upperLeg).clone().add(posOf(leg.foot)).multiplyScalar(0.5);
      const knee = posOf(leg.lowerLeg).clone().sub(mid);
      knee.y = 0;
      if (knee.lengthSq() > 1e-8) toeHint.add(knee.normalize());
    }
  }

  let forward = candFwd.clone();
  if (toeHint.lengthSq() > 1e-6) {
    toeHint.normalize();
    if (candFwd.dot(toeHint) < 0) forward.negate();
  } else if (Math.abs(candFwd.z) >= Math.abs(candFwd.x)) {
    if (candFwd.z < 0) forward.negate();
  }

  // Right-handed character frame: Up = +Y, Forward = forward, Left = Up x Forward, Right = -Left
  const left = new THREE.Vector3().crossVectors(up, forward).normalize();
  const right = left.clone().negate();

  // Decide which leg is Left and which is Right using the character's Left vector
  const hipsPos = posOf(hipsBone);
  const sideScoreA = posOf(legSlotsA.upperLeg || legSlotsA.foot || hipsBone).clone().sub(hipsPos).dot(left);
  const sideScoreB = posOf(legSlotsB.upperLeg || legSlotsB.foot || hipsBone).clone().sub(hipsPos).dot(left);

  const [leftLeg, rightLeg] = sideScoreA >= sideScoreB ? [legSlotsA, legSlotsB] : [legSlotsB, legSlotsA];

  const slots = {
    hips: hipsBone.name,
  };
  if (leftLeg.upperLeg) slots.leftUpperLeg = leftLeg.upperLeg.name;
  if (leftLeg.lowerLeg) slots.leftLowerLeg = leftLeg.lowerLeg.name;
  if (leftLeg.foot) slots.leftFoot = leftLeg.foot.name;
  if (leftLeg.toes) slots.leftToes = leftLeg.toes.name;

  if (rightLeg.upperLeg) slots.rightUpperLeg = rightLeg.upperLeg.name;
  if (rightLeg.lowerLeg) slots.rightLowerLeg = rightLeg.lowerLeg.name;
  if (rightLeg.foot) slots.rightFoot = rightLeg.foot.name;
  if (rightLeg.toes) slots.rightToes = rightLeg.toes.name;

  // 3. Walk up the spine from `spineBranch` to find the chest junction where arms & head split
  const spineNodes = [];
  let curSpine = spineBranch;
  let armJunction = null;

  while (curSpine) {
    spineNodes.push(curSpine);
    const ch = structuralChildren(curSpine);
    if (ch.length >= 3) {
      armJunction = curSpine;
      break;
    }
    if (ch.length === 2) {
      // Could be two arms (no head), or one arm + neck; check if they spread laterally
      armJunction = curSpine;
      break;
    }
    if (ch.length === 1) {
      curSpine = ch[0];
    } else {
      break;
    }
  }

  // Map spine bones along the chain between Hips and armJunction
  if (spineNodes.length === 1) {
    slots.spine = spineNodes[0].name;
  } else if (spineNodes.length === 2) {
    slots.spine = spineNodes[0].name;
    slots.chest = spineNodes[1].name;
  } else if (spineNodes.length >= 3) {
    slots.spine = spineNodes[0].name;
    slots.chest = spineNodes[Math.floor(spineNodes.length / 2)].name;
    slots.upperChest = spineNodes[spineNodes.length - 1].name;
  }

  // 4. At armJunction, classify branches into Head/Neck (highest central leaf) and Left/Right Arms (furthest to each side)
  if (armJunction) {
    const branches = structuralChildren(armJunction).map((b) => {
      const leaves = getSubtreeLeaves(b);
      let maxLatLeft = -Infinity;
      let maxLatRight = -Infinity;
      let maxBranchY = -Infinity;
      for (const { leaf } of leaves) {
        const rel = posOf(leaf).clone().sub(hipsPos);
        const lDot = rel.dot(left);
        const rDot = rel.dot(right);
        if (lDot > maxLatLeft) maxLatLeft = lDot;
        if (rDot > maxLatRight) maxLatRight = rDot;
        if (posOf(leaf).y > maxBranchY) maxBranchY = posOf(leaf).y;
      }
      return { start: b, leaves, maxLatLeft, maxLatRight, maxBranchY };
    });

    // Left Arm = branch reaching furthest to the left
    const leftArmCand = [...branches].sort((a, b) => b.maxLatLeft - a.maxLatLeft)[0];
    // Right Arm = branch reaching furthest to the right (distinct from leftArmCand)
    const rightArmCand = [...branches].filter((b) => b !== leftArmCand).sort((a, b) => b.maxLatRight - a.maxLatRight)[0];
    // Neck/Head = remaining branch reaching highest Y
    const headCand = [...branches]
      .filter((b) => b !== leftArmCand && b !== rightArmCand)
      .sort((a, b) => b.maxBranchY - a.maxBranchY)[0];

    if (headCand) {
      // Walk up central neck/head chain
      const headChain = [];
      let hc = headCand.start;
      while (hc) {
        headChain.push(hc);
        const ch = structuralChildren(hc).filter((c) => !/(eye|jaw|tongue|hair|ear|brow|lip|tooth|teeth)/i.test(c.name));
        if (ch.length === 1) {
          hc = ch[0];
        } else if (ch.length > 1) {
          // Pick central highest child
          ch.sort((a, b) => posOf(b).y - posOf(a).y);
          hc = ch[0];
          headChain.push(hc);
          break;
        } else {
          break;
        }
      }
      if (headChain.length === 1) {
        slots.head = headChain[0].name;
      } else if (headChain.length >= 2) {
        slots.neck = headChain[0].name;
        slots.head = headChain[1].name;
      }
    }

    const extractArmSlots = (armCand, side) => {
      if (!armCand) return;
      // Walk from armCand.start outward until we hit a hand (where >= 3 finger chains split) or leaf
      const armPath = [];
      let cur = armCand.start;
      let handBone = null;

      while (cur) {
        armPath.push(cur);
        const ch = structuralChildren(cur);
        if (ch.length >= 3) {
          handBone = cur;
          break;
        }
        if (ch.length === 0) {
          handBone = cur;
          break;
        }
        if (ch.length === 1) {
          cur = ch[0];
        } else {
          // 2 children: one might be a twist bone or thumb + main finger; check if one has >= 2 children or goes further laterally
          const sideVec = side === 'left' ? left : right;
          const sorted = [...ch].sort((a, b) => {
            const cA = structuralChildren(a).length;
            const cB = structuralChildren(b).length;
            if (cA >= 3 && cB < 3) return -1;
            if (cB >= 3 && cA < 3) return 1;
            return posOf(b).clone().sub(hipsPos).dot(sideVec) - posOf(a).clone().sub(hipsPos).dot(sideVec);
          });
          cur = sorted[0];
        }
      }

      const cleanArm = armPath.filter((b, idx) => idx === armPath.length - 1 || !isHelperOrTwistBone(b.name));
      if (cleanArm.length >= 4) {
        slots[`${side}Shoulder`] = cleanArm[0].name;
        slots[`${side}UpperArm`] = cleanArm[1].name;
        slots[`${side}LowerArm`] = cleanArm[2].name;
        slots[`${side}Hand`] = (handBone || cleanArm[3]).name;
      } else if (cleanArm.length === 3) {
        slots[`${side}UpperArm`] = cleanArm[0].name;
        slots[`${side}LowerArm`] = cleanArm[1].name;
        slots[`${side}Hand`] = (handBone || cleanArm[2]).name;
      } else if (cleanArm.length === 2) {
        slots[`${side}UpperArm`] = cleanArm[0].name;
        slots[`${side}Hand`] = (handBone || cleanArm[1]).name;
      }

      // If hand has >= 3 finger chains, map fingers too
      const finalHand = boneByName.get(slots[`${side}Hand`]);
      if (finalHand) {
        const fingerStarts = structuralChildren(finalHand);
        if (fingerStarts.length >= 3) {
          // Order finger chains from thumb (+forward) to little (-forward)
          const orderedFingers = [...fingerStarts].sort(
            (a, b) => posOf(b).clone().sub(posOf(finalHand)).dot(forward) - posOf(a).clone().sub(posOf(finalHand)).dot(forward)
          );
          const fingerNames =
            orderedFingers.length >= 5
              ? ['Thumb', 'Index', 'Middle', 'Ring', 'Little']
              : ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].slice(0, orderedFingers.length);

          orderedFingers.forEach((fStart, fIdx) => {
            const fLabel = fingerNames[fIdx];
            let fCur = fStart;
            for (let seg = 1; seg <= 3 && fCur; seg++) {
              slots[`${side}${fLabel}${seg}`] = fCur.name;
              const fCh = structuralChildren(fCur);
              fCur = fCh[0] || null;
            }
          });
        }
      }
    };

    extractArmSlots(leftArmCand, 'left');
    extractArmSlots(rightArmCand, 'right');
  }

  // 5. Name confirmation & region-validated override:
  // "Names override a slot only if the named bone sits in the right region."
  // Spine chains of different lengths map by position along the chain, so preserve topological order on spineNodes.
  const SPINE_SLOTS = new Set(['spine', 'chest', 'upperChest']);
  let nameMatches = 0;
  for (const bone of bones) {
    const namedSlot = matchSlotByName(bone.name);
    if (!namedSlot || namedSlot === 'hips_or_pelvis') continue;
    if (slots[namedSlot] === bone.name) {
      nameMatches++;
      continue;
    }
    if (SPINE_SLOTS.has(namedSlot) && spineNodes.length >= 2) {
      if (spineNodes.includes(bone)) nameMatches++;
      continue;
    }
    if (isBoneInValidRegionForSlot(bone, namedSlot, { hipsBone, hipsPos, minY, maxY, totalHeight, left, right, childrenOf, boneByName, slots })) {
      slots[namedSlot] = bone.name;
      nameMatches++;
    }
  }

  const method = nameMatches >= 4 ? 'shape+names' : 'shape';
  const geom = computeCharacterGeometry(slots, restPose, root, { up, forward, left, right });
  const detection = {
    isHumanoid: Boolean(slots.hips && (slots.leftUpperLeg || slots.rightUpperLeg || slots.spine)),
    method,
    boneCount: bones.length,
    hips: slots.hips,
    slots,
    spineChain: spineNodes.map((b) => b.name),
    extraChains: findExtraChains(bones, slots, childrenOf),
    ...geom,
    restPose,
  };

  if (restMode === 't-pose') {
    restPose = forceTPoseRestPose(root, detection);
    detection.restPose = restPose;
  }

  return detection;
}

/**
 * Verifies that a bone sits in the right anatomical region before allowing its name
 * to override a shape-detected humanoid slot.
 */
function isBoneInValidRegionForSlot(bone, slotId, ctx) {
  const { hipsBone, hipsPos, minY, totalHeight, left, right, childrenOf, boneByName } = ctx;
  const pos = boneByName.get(bone.name) ? new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld) : hipsPos;
  const rel = pos.clone().sub(hipsPos);

  if (slotId === 'hips') {
    // Must be an ancestor of both legs AND spine (prevents CC_Base_Pelvis from overriding CC_Base_Hip)
    const ch = childrenOf.get(bone) || [];
    if (ch.length < 2) return false;
    let hasUp = false;
    let hasDown = false;
    const walk = (n) => {
      const y = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld).y;
      if (y > pos.y + totalHeight * 0.2) hasUp = true;
      if (y < pos.y - totalHeight * 0.2) hasDown = true;
      for (const c of childrenOf.get(n) || []) walk(c);
    };
    walk(bone);
    if (!hasUp || !hasDown) return false;
    // If current hipsBone is the direct parent of this bone and also has the spine, keep parent (CC_Base_Hip)
    if (bone.parent === hipsBone) return false;
    return true;
  }

  // Side check
  if (slotId.startsWith('left')) {
    if (rel.dot(left) < -totalHeight * 0.03) return false;
  } else if (slotId.startsWith('right')) {
    if (rel.dot(right) < -totalHeight * 0.03) return false;
  }

  // Vertical region check
  if (/Leg|Foot|Toes/.test(slotId)) {
    if (pos.y > hipsPos.y + totalHeight * 0.06) return false;
    if (/Foot|Toes/.test(slotId) && pos.y > hipsPos.y - totalHeight * 0.15) return false;
  } else if (/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little|neck|head|chest|upperChest/i.test(slotId)) {
    if (pos.y < hipsPos.y - totalHeight * 0.05) return false;
  } else if (slotId === 'spine') {
    if (pos.y < hipsPos.y - totalHeight * 0.02 || pos.y > minY + totalHeight * 0.85) return false;
  }

  return true;
}

/**
 * Extracts explicit VRM 0.x / 1.0 or VRMA humanoid bone labels if attached to root.userData.
 */
function extractVrmHumanoidMap(root, boneByName) {
  const candidates = [
    root.userData?.vrmHumanoid?.humanBones,
    root.userData?.vrm?.humanoid?.humanBones,
    root.userData?.gltfExtensions?.VRMC_vrm?.humanoid?.humanBones,
    root.userData?.gltfExtensions?.VRMC_vrm_animation?.humanoid?.humanBones,
  ].filter(Boolean);

  const slots = {};
  for (const humanBones of candidates) {
    if (Array.isArray(humanBones)) {
      // VRM 0.x array: [{ bone: 'hips', node: 3, name: 'J_Bip_C_Hips' }]
      for (const entry of humanBones) {
        const canonical = VRM_TO_CANONICAL[entry.bone];
        if (canonical && entry.name && boneByName.has(entry.name)) {
          slots[canonical] = entry.name;
        }
      }
    } else if (typeof humanBones === 'object') {
      // VRM 1.0 / VRMA object: { hips: { nodeName: 'J_Bip_C_Hips' } or 'J_Bip_C_Hips' }
      for (const [vrmKey, val] of Object.entries(humanBones)) {
        const canonical = VRM_TO_CANONICAL[vrmKey];
        const bName = typeof val === 'string' ? val : val?.nodeName || val?.name;
        if (canonical && bName && boneByName.has(bName)) {
          slots[canonical] = bName;
        }
      }
    }
  }

  // Also check node.userData.vrmBoneName
  root.traverse((obj) => {
    const vrmKey = obj.userData?.vrmBoneName || obj.userData?.vrmHumanBone;
    if (vrmKey && VRM_TO_CANONICAL[vrmKey] && boneByName.has(obj.name)) {
      slots[VRM_TO_CANONICAL[vrmKey]] = obj.name;
    }
  });

  return Object.keys(slots).length >= 3 ? slots : null;
}

/**
 * Computes facing frame, floorY, and standing hipHeight from the detected slots and restPose.
 */
function computeCharacterGeometry(slots, restPose, root, knownAxes = null) {
  const { worldPos } = restPose;
  const getPos = (slotId) => (slots[slotId] ? worldPos.get(slots[slotId]) : null);

  const up = new THREE.Vector3(0, 1, 0);
  let forward = knownAxes?.forward ? knownAxes.forward.clone() : null;
  let left = knownAxes?.left ? knownAxes.left.clone() : null;
  let right = knownAxes?.right ? knownAxes.right.clone() : null;

  if (!forward) {
    const lLeg = getPos('leftFoot') || getPos('leftUpperLeg');
    const rLeg = getPos('rightFoot') || getPos('rightUpperLeg');
    if (lLeg && rLeg) {
      // Left-to-right vector is rLeg - lLeg
      const lToR = new THREE.Vector3(rLeg.x - lLeg.x, 0, rLeg.z - lLeg.z);
      if (lToR.lengthSq() > 1e-8) {
        lToR.normalize();
        // Since Left = Up x Forward and Right = -Left = Forward x Up:
        // Forward = Up x Right = (0,1,0) x lToR = (lToR.z, 0, -lToR.x)
        forward = new THREE.Vector3(lToR.z, 0, -lToR.x).normalize();
      }
    }
    if (!forward) forward = new THREE.Vector3(0, 0, 1);

    // Check toes if available to confirm forward sign
    const toeHint = new THREE.Vector3();
    for (const [fSlot, tSlot] of [['leftFoot', 'leftToes'], ['rightFoot', 'rightToes']]) {
      const fp = getPos(fSlot);
      const tp = getPos(tSlot);
      if (fp && tp) {
        const d = tp.clone().sub(fp);
        d.y = 0;
        if (d.lengthSq() > 1e-8) toeHint.add(d.normalize());
      }
    }
    if (toeHint.lengthSq() > 1e-6 && forward.dot(toeHint) < 0) {
      forward.negate();
    }
    left = new THREE.Vector3().crossVectors(up, forward).normalize();
    right = left.clone().negate();
  }

  // Construct frame quaternion whose columns are [left, up, forward]
  const frameMat = new THREE.Matrix4().makeBasis(left, up, forward);
  const frameQuat = new THREE.Quaternion().setFromRotationMatrix(frameMat).normalize();

  // Floor Y from lowest foot/toe bone (or lowest bone in skeleton)
  const footCandidates = ['leftToes', 'rightToes', 'leftFoot', 'rightFoot']
    .map(getPos)
    .filter(Boolean)
    .map((p) => p.y);

  let floorY = footCandidates.length ? Math.min(...footCandidates) : Infinity;
  if (!Number.isFinite(floorY)) {
    for (const p of worldPos.values()) {
      if (p.y < floorY) floorY = p.y;
    }
  }
  if (!Number.isFinite(floorY)) floorY = 0;

  const hipsP = getPos('hips') || new THREE.Vector3(0, 1, 0);
  const hipHeight = Math.max(0.05, hipsP.y - floorY);

  return {
    facing: { up, forward, left, right, frameQuat },
    floorY,
    hipHeight,
  };
}

/**
 * Finds extra non-humanoid chains (tails, wings, ears, capes) starting from bones not assigned
 * to humanoid slots.
 */
function findExtraChains(bones, slots, childrenOfMap = null) {
  const assigned = new Set(Object.values(slots).filter(Boolean));
  const boneSet = new Set(bones);
  const childrenOf = childrenOfMap || new Map(bones.map((b) => [b, (b.children || []).filter((c) => boneSet.has(c))]));

  const chains = [];
  for (const b of bones) {
    if (assigned.has(b.name) || isHelperOrTwistBone(b.name)) continue;
    const p = b.parent;
    if (!p || assigned.has(p.name) || !boneSet.has(p)) {
      // Start of an extra chain (e.g. Tail_01, Wing_L_01, Ear_L_01)
      const chain = [b.name];
      let cur = b;
      while (cur) {
        const ch = (childrenOf.get(cur) || []).filter((c) => !assigned.has(c.name) && !isHelperOrTwistBone(c.name));
        if (ch.length === 1) {
          chain.push(ch[0].name);
          cur = ch[0];
        } else {
          break;
        }
      }
      chains.push(chain);
    }
  }
  return chains;
}

/**
 * Builds an automatic bone mapping from `sourceDetection` onto `targetDetection`.
 *
 * Returns:
 * - `slotMap`: `{ [canonicalSlot]: { source: string, target: string } }`
 * - `targetToSource`: `{ [targetBoneName]: sourceBoneName }`
 * - `spinePairs`: `[{ source: string, target: string }]` (handles spine chains of different lengths)
 */
export function buildBoneMapping(sourceDetection, targetDetection, customTargetToSource = {}) {
  const slotMap = {};
  const targetToSource = {};

  // 1. Canonical humanoid slots
  for (const slot of HUMANOID_SLOTS) {
    const sBone = sourceDetection.slots?.[slot.id];
    const tBone = targetDetection.slots?.[slot.id];
    if (sBone && tBone) {
      slotMap[slot.id] = { source: sBone, target: tBone };
      targetToSource[tBone] = sBone;
    }
  }

  // 2. Spine chains of different lengths map by normalized position along the chain
  const sSpine = sourceDetection.spineChain || [];
  const tSpine = targetDetection.spineChain || [];
  const spinePairs = [];
  if (sSpine.length > 0 && tSpine.length > 0) {
    for (let j = 0; j < tSpine.length; j++) {
      const u = tSpine.length === 1 ? 0 : j / (tSpine.length - 1);
      const sIdx = Math.min(sSpine.length - 1, Math.round(u * (sSpine.length - 1)));
      const sBone = sSpine[sIdx];
      const tBone = tSpine[j];
      targetToSource[tBone] = sBone;
      spinePairs.push({ source: sBone, target: tBone });
    }
  }

  // 3. Auto-match extra creature chains (tail/wing/ear) if starting bone names match
  const sExtra = sourceDetection.extraChains || [];
  const tExtra = targetDetection.extraChains || [];
  for (const tChain of tExtra) {
    const tHead = tChain[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchS = sExtra.find((sChain) => sChain[0].toLowerCase().replace(/[^a-z0-9]/g, '') === tHead);
    if (matchS) {
      const len = Math.min(tChain.length, matchS.length);
      for (let k = 0; k < len; k++) {
        targetToSource[tChain[k]] = matchS[k];
      }
    }
  }

  // 4. Non-humanoid / same-name fallback: any unmapped target bone with an identical source bone name
  if (!sourceDetection.isHumanoid || !targetDetection.isHumanoid) {
    for (const tBone of targetDetection.restPose.bones) {
      if (!targetToSource[tBone.name] && sourceDetection.restPose.boneByName.has(tBone.name)) {
        targetToSource[tBone.name] = tBone.name;
      }
    }
  }

  // 5. Apply user manual overrides, auto-filling chains when the first bone of a chain is mapped
  for (const [tBone, sBone] of Object.entries(customTargetToSource)) {
    if (!sBone) {
      delete targetToSource[tBone];
    } else {
      autoFillChainMapping(targetToSource, sourceDetection, targetDetection, sBone, tBone);
    }
  }

  return { slotMap, targetToSource, spinePairs };
}

/**
 * Mapping the first bone of a tail/wing/ear chain auto-fills the rest of the chain.
 */
export function autoFillChainMapping(targetToSource, sourceDetection, targetDetection, sourceStartName, targetStartName) {
  targetToSource[targetStartName] = sourceStartName;

  const sHumanoid = new Set(Object.values(sourceDetection.slots || {}));
  const tHumanoid = new Set(Object.values(targetDetection.slots || {}));
  if (sHumanoid.has(sourceStartName) && tHumanoid.has(targetStartName)) return targetToSource;

  const sBoneSet = new Set(sourceDetection.restPose.bones);
  const tBoneSet = new Set(targetDetection.restPose.bones);

  let sCur = sourceDetection.restPose.boneByName.get(sourceStartName);
  let tCur = targetDetection.restPose.boneByName.get(targetStartName);

  while (sCur && tCur) {
    targetToSource[tCur.name] = sCur.name;
    const sCh = (sCur.children || []).filter((c) => sBoneSet.has(c) && !isHelperOrTwistBone(c.name));
    const tCh = (tCur.children || []).filter((c) => tBoneSet.has(c) && !isHelperOrTwistBone(c.name));
    if (sCh.length === 1 && tCh.length === 1) {
      sCur = sCh[0];
      tCur = tCh[0];
    } else {
      break;
    }
  }
  return targetToSource;
}

/**
 * Fingerprint key for saving/loading a character's mapping in localStorage.
 */
export function characterMappingStorageKey(detection) {
  const names = detection.restPose.bones.map((b) => b.name).slice(0, 16).join('|');
  return `ab_retarget_map_${detection.boneCount}_${names}`;
}

export function saveCharacterMappingToStorage(detection, mappingObj) {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = characterMappingStorageKey(detection);
    localStorage.setItem(key, JSON.stringify(mappingObj));
  } catch {
    /* ignore storage quota errors */
  }
}

export function loadCharacterMappingFromStorage(detection) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const key = characterMappingStorageKey(detection);
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function serializeMappingJson(mappingObj, meta = {}) {
  return JSON.stringify(
    {
      format: 'assetbench-retarget-mapping',
      version: 1,
      ...meta,
      mapping: mappingObj,
    },
    null,
    2
  );
}

export function parseMappingJson(jsonText) {
  const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid mapping JSON');
  const map = parsed.mapping && typeof parsed.mapping === 'object' ? parsed.mapping : parsed;
  return map;
}
