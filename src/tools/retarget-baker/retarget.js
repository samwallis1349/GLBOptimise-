import * as THREE from 'three';
import {
  HUMANOID_SLOTS,
  MIRROR_SLOT_MAP,
  buildBoneMapping,
  collectSkeletonBones,
  detectHumanoid,
  parseTrackTargetName,
  restoreTransforms,
  snapshotTransforms,
} from './skeleton.js';
import { computeLockedFootTargets, detectPlantedFootFrames, solveTwoBoneIK } from './ik.js';
import { retargetBlendshapeTracks } from './blendshapes.js';
import { checkFootSliding, checkLoopPop, checkRotationSpikes, pruneRedundantKeys } from './report.js';

/**
 * Primary child slot lookup for computing each bone's rest direction vector along its limb/spine chain.
 */
const PRIMARY_CHILD_SLOT = {
  spine: 'chest',
  chest: 'upperChest',
  upperChest: 'neck',
  neck: 'head',

  leftShoulder: 'leftUpperArm',
  leftUpperArm: 'leftLowerArm',
  leftLowerArm: 'leftHand',

  rightShoulder: 'rightUpperArm',
  rightUpperArm: 'rightLowerArm',
  rightLowerArm: 'rightHand',

  leftUpperLeg: 'leftLowerLeg',
  leftLowerLeg: 'leftFoot',
  leftFoot: 'leftToes',

  rightUpperLeg: 'rightLowerLeg',
  rightLowerLeg: 'rightFoot',
  rightFoot: 'rightToes',

  leftThumb1: 'leftThumb2',
  leftThumb2: 'leftThumb3',
  leftIndex1: 'leftIndex2',
  leftIndex2: 'leftIndex3',
  leftMiddle1: 'leftMiddle2',
  leftMiddle2: 'leftMiddle3',
  leftRing1: 'leftRing2',
  leftRing2: 'leftRing3',
  leftLittle1: 'leftLittle2',
  leftLittle2: 'leftLittle3',

  rightThumb1: 'rightThumb2',
  rightThumb2: 'rightThumb3',
  rightIndex1: 'rightIndex2',
  rightIndex2: 'rightIndex3',
  rightMiddle1: 'rightMiddle2',
  rightMiddle2: 'rightMiddle3',
  rightRing1: 'rightRing2',
  rightRing2: 'rightRing3',
  rightLittle1: 'rightLittle2',
  rightLittle2: 'rightLittle3',
};

/**
 * Cleans up raw clip names from Mixamo / FBX / BVH / glTF files into sensible display names
 * (e.g. "Armature|mixamo.com|Layer0" on "Walking.fbx" -> "Walking").
 */
export function cleanClipName(rawClipName = '', fileName = '', index = 0) {
  const baseFromFile = fileName
    ? fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim()
    : '';

  let c = String(rawClipName || '').trim();
  if (c.includes('|')) {
    const parts = c
      .split('|')
      .map((p) => p.trim())
      .filter((p) => p && !/^(armature|root|mixamo\.com|baselayer|layer0|default|scene|take\s*0*\d+)$/i.test(p));
    c = parts[0] || '';
  }
  if (/^(mixamo\.com|take\s*0*\d+|default\s*take|anim(ation)?[_\s-]*0*\d*|clip[_\s-]*0*\d*|scene|armature)$/i.test(c)) {
    c = '';
  }

  let chosen = c || baseFromFile || `Clip ${index + 1}`;
  chosen = chosen.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Title-case if all lowercase
  if (chosen === chosen.toLowerCase()) {
    chosen = chosen.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  }
  return chosen;
}

/**
 * Sorts clips so that any "Idle" clip comes first, preserving relative order of all other clips.
 */
export function sortClipsIdleFirst(clips) {
  const isIdle = (c) => /(^|[^a-zA-Z0-9])idle([^a-zA-Z0-9]|$)/i.test(c?.name || '');
  const idles = clips.filter(isIdle);
  const rest = clips.filter((c) => !isIdle(c));
  return [...idles, ...rest];
}

/**
 * Checks whether the source and target skeletons share the exact same bone names and rest rotations,
 * allowing a lossless key-for-key track copy.
 */
export function canUseSameSkeletonFastPath(sourceDetection, targetDetection, clip, options = {}) {
  if (options.mirror || options.lockFeet || options.keepHands || options.snapToFloor) return false;
  if (options.rootMotion && options.rootMotion !== 'keep') return false;
  if (options.trimStart && options.trimStart > 1e-4) return false;
  if (options.trimEnd && options.trimEnd < clip.duration - 1e-4) return false;
  if (options.fps && options.fps > 0) return false;
  if (options.customMapping && Object.keys(options.customMapping).length > 0) return false;

  const sPose = sourceDetection.restPose;
  const tPose = targetDetection.restPose;

  // Facing frames and hip heights must match closely
  if (sourceDetection.facing.forward.dot(targetDetection.facing.forward) < 0.98) return false;
  const heightRatio = targetDetection.hipHeight / Math.max(0.05, sourceDetection.hipHeight);
  if (Math.abs(heightRatio - 1) > 0.03) return false;

  let checkedBones = 0;
  for (const track of clip.tracks || []) {
    if (track.name.includes('morphTargetInfluences')) continue;
    const { nodeName } = parseTrackTargetName(track.name);
    if (!sPose.boneByName.has(nodeName) || !tPose.boneByName.has(nodeName)) return false;

    const sq = sPose.localQuat.get(nodeName);
    const tq = tPose.localQuat.get(nodeName);
    if (!sq || !tq) return false;
    const dot = Math.min(1, Math.abs(sq.dot(tq)));
    const angleDeg = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
    if (angleDeg > 1.5) return false;

    const swq = sPose.worldQuat.get(nodeName);
    const twq = tPose.worldQuat.get(nodeName);
    if (swq && twq) {
      const wDot = Math.min(1, Math.abs(swq.dot(twq)));
      if (THREE.MathUtils.radToDeg(2 * Math.acos(wDot)) > 1.5) return false;
    }
    checkedBones++;
  }

  return checkedBones > 0;
}

/**
 * Determines which source bones actually have moving tracks in `clip`,
 * so partial clips (e.g. upper-body wave or face-only) emit tracks only for bones that move.
 */
export function findMovingSourceBones(clip, sourceRestPose, eps = 1e-4) {
  const movedRotationBones = new Set();
  const movedPositionBones = new Set();
  const trackPresenceBones = new Set();

  const qRest = new THREE.Quaternion();
  const qSample = new THREE.Quaternion();
  const pRest = new THREE.Vector3();
  const pSample = new THREE.Vector3();

  for (const track of clip.tracks || []) {
    if (track.name.includes('morphTargetInfluences')) continue;
    const { nodeName, property } = parseTrackTargetName(track.name);
    if (!nodeName || !track.times?.length) continue;
    trackPresenceBones.add(nodeName);

    if (property === 'quaternion' && track.values.length >= 4) {
      const restQ = sourceRestPose.localQuat.get(nodeName);
      if (restQ) qRest.copy(restQ);
      else qRest.fromArray(track.values, 0);

      let moves = false;
      for (let i = 0; i < track.times.length; i++) {
        qSample.fromArray(track.values, i * 4).normalize();
        const dot = Math.min(1, Math.abs(qRest.dot(qSample)));
        if (2 * Math.acos(dot) > eps) {
          moves = true;
          break;
        }
      }
      if (moves) movedRotationBones.add(nodeName);
    } else if (property === 'position' && track.values.length >= 3) {
      const restP = sourceRestPose.localPos.get(nodeName);
      if (restP) pRest.copy(restP);
      else pRest.fromArray(track.values, 0);

      let moves = false;
      for (let i = 0; i < track.times.length; i++) {
        pSample.fromArray(track.values, i * 3);
        if (pRest.distanceTo(pSample) > eps) {
          moves = true;
          break;
        }
      }
      if (moves) movedPositionBones.add(nodeName);
    }
  }

  return { movedRotationBones, movedPositionBones, trackPresenceBones };
}

/**
 * Resolves the next bone along a limb or spine chain for rest-pose direction alignment.
 */
function findChainChildPos(boneName, slotId, detection, targetToSourceOrRev) {
  const { slots, restPose } = detection;
  // 1. Check canonical child slot
  if (slotId) {
    let nextSlot = PRIMARY_CHILD_SLOT[slotId];
    if (nextSlot && !slots[nextSlot] && slotId === 'chest') nextSlot = 'neck';
    if (nextSlot && !slots[nextSlot] && slotId === 'spine') nextSlot = slots.chest ? 'chest' : 'neck';
    if (nextSlot && slots[nextSlot]) {
      const childPos = restPose.worldPos.get(slots[nextSlot]);
      if (childPos) return childPos;
    }
  }

  // 2. Fallback: look at structural bone children
  const bone = restPose.boneByName.get(boneName);
  if (!bone) return null;
  const boneSet = new Set(restPose.bones);
  const children = (bone.children || []).filter((c) => boneSet.has(c));
  if (children.length === 1) {
    return restPose.worldPos.get(children[0].name) || null;
  }
  if (children.length >= 3 && /Hand/i.test(slotId || boneName)) {
    // Average of middle finger bases gives the hand's forward/outward direction
    const avg = new THREE.Vector3();
    let count = 0;
    for (const c of children) {
      const cp = restPose.worldPos.get(c.name);
      if (cp) {
        avg.add(cp);
        count++;
      }
    }
    if (count > 0) return avg.divideScalar(count);
  }
  return null;
}

/**
 * Retargets an AnimationClip from `sourceRoot` onto `targetRoot` and returns
 * `{ clip, report, mapping }`.
 *
 * Never mutates the target mesh, skin weights, or bone names.
 */
export function retargetClip(sourceRoot, targetRoot, clip, options = {}) {
  const sourceRestMode = options.sourceRestMode || 'auto';
  const sourceDetection =
    options.sourceDetection ||
    detectHumanoid(sourceRoot, { restMode: sourceRestMode, firstFrameClip: clip });
  const targetDetection = options.targetDetection || detectHumanoid(targetRoot, { restMode: 'auto' });

  const outputName = options.clipName || cleanClipName(clip.name, options.fileName || '', options.clipIndex || 0);
  const alignRestPose = options.alignRestPose !== false; // true by default
  const rootMotion = options.rootMotion || 'keep'; // 'keep' | 'in-place' | 'root-bone'
  const mirror = Boolean(options.mirror);
  const lockFeet = Boolean(options.lockFeet);
  const keepHands = Boolean(options.keepHands);
  const snapToFloor = Boolean(options.snapToFloor); // 30 Nov (user: "add a snap to floor function on the retargeter")
  const pruneRedundant = options.pruneRedundant !== false;

  const mapping = buildBoneMapping(sourceDetection, targetDetection, options.customMapping || {});

  // 1. Check same-skeleton lossless fast path
  if (canUseSameSkeletonFastPath(sourceDetection, targetDetection, clip, options)) {
    const copiedTracks = [];
    for (const t of clip.tracks) {
      const { nodeName, property } = parseTrackTargetName(t.name);
      const cleanName = t.name.includes('.bones[') ? `${nodeName}.${property}` : t.name;
      const cloned = t.clone();
      cloned.name = cleanName;
      copiedTracks.push(cloned);
    }
    const fastClip = new THREE.AnimationClip(outputName, clip.duration, copiedTracks);
    const loopPop = checkLoopPop(fastClip, targetDetection.hipHeight);
    const rotationSpikes = checkRotationSpikes(fastClip);
    return {
      clip: fastClip,
      mapping,
      report: {
        clipName: outputName,
        duration: +fastClip.duration.toFixed(3),
        trackCount: copiedTracks.length,
        fastPath: true,
        partial: false,
        keysRemoved: 0,
        blendshapesMatched: 0,
        loopPop,
        rotationSpikes,
        footSliding: { detected: false, maxDriftMeters: 0, ratio: 0, message: 'Same-skeleton lossless copy.' },
        notes: ['Same skeleton detected: copied keyframe tracks key-for-key (lossless).'],
        warnings: [
          ...(loopPop.detected ? [loopPop.message] : []),
          ...(rotationSpikes.detected ? [rotationSpikes.message] : []),
        ],
      },
    };
  }

  const sPose = sourceDetection.restPose;
  const tPose = targetDetection.restPose;

  // Build effective targetBone -> { sourceBone, targetSlot, sourceSlot } considering mirror option
  const targetSlotByBone = new Map();
  for (const [slotId, bName] of Object.entries(targetDetection.slots || {})) {
    if (bName) targetSlotByBone.set(bName, slotId);
  }
  const sourceSlotByBone = new Map();
  for (const [slotId, bName] of Object.entries(sourceDetection.slots || {})) {
    if (bName) sourceSlotByBone.set(bName, slotId);
  }

  const effectiveTargetToSource = {};
  for (const [tBone, sBone] of Object.entries(mapping.targetToSource)) {
    if (!mirror) {
      effectiveTargetToSource[tBone] = sBone;
    } else {
      const tSlot = targetSlotByBone.get(tBone);
      const mirroredSlot = tSlot ? MIRROR_SLOT_MAP[tSlot] : null;
      const mirroredSourceBone = mirroredSlot ? sourceDetection.slots?.[mirroredSlot] : null;
      effectiveTargetToSource[tBone] = mirroredSourceBone || sBone;
    }
  }

  // Identify top-most mapped root/hips bone pair (carries translation)
  let targetRootBoneName = targetDetection.hips || Object.keys(effectiveTargetToSource)[0];
  if (!effectiveTargetToSource[targetRootBoneName]) {
    // Find top-most mapped bone in target hierarchy
    const depthOf = (bName) => {
      let d = 0;
      let cur = tPose.boneByName.get(bName)?.parent;
      while (cur) { d++; cur = cur.parent; }
      return d;
    };
    const mappedTargets = Object.keys(effectiveTargetToSource);
    mappedTargets.sort((a, b) => depthOf(a) - depthOf(b));
    targetRootBoneName = mappedTargets[0] || targetRootBoneName;
  }
  const sourceRootBoneName = effectiveTargetToSource[targetRootBoneName] || sourceDetection.hips;

  // Partial clip analysis: find which source bones actually move in this clip
  const { movedRotationBones, movedPositionBones } = findMovingSourceBones(clip, sPose);

  // Frame rotation R_{S -> T} turning vectors/rotations from source facing frame to target facing frame
  const qSourceFrame = sourceDetection.facing.frameQuat;
  const qTargetFrame = targetDetection.facing.frameQuat;
  const rStoT = qTargetFrame.clone().multiply(qSourceFrame.clone().invert()).normalize();
  const rStoTInv = rStoT.clone().invert();
  const targetLeftAxis = targetDetection.facing.left.clone().normalize();

  // Helper: transforms a vector from source world frame to target world frame (with optional sagittal mirror)
  const transformVecStoT = (v) => {
    const out = v.clone().applyQuaternion(rStoT);
    if (mirror) {
      const d = out.dot(targetLeftAxis);
      out.addScaledVector(targetLeftAxis, -2 * d);
    }
    return out;
  };

  // Helper: transforms a world rotation delta from source world frame to target world frame (with optional sagittal mirror)
  const transformDeltaQuatStoT = (deltaS) => {
    const deltaT = rStoT.clone().multiply(deltaS).multiply(rStoTInv).normalize();
    if (!mirror) return deltaT;
    // Reflect rotation across sagittal plane with normal n = targetLeftAxis:
    // Project axis onto n: component parallel to n stays, component perpendicular to n negates
    const axis = new THREE.Vector3(deltaT.x, deltaT.y, deltaT.z);
    const parallel = targetLeftAxis.clone().multiplyScalar(axis.dot(targetLeftAxis));
    const perp = axis.clone().sub(parallel);
    const reflectedAxis = parallel.sub(perp);
    return new THREE.Quaternion(reflectedAxis.x, reflectedAxis.y, reflectedAxis.z, deltaT.w).normalize();
  };

  // Precompute aligned rest world orientations W_{t,0}^{aligned} = A_t * W_{t,0}
  const alignedTargetRestWorldQuat = new Map();
  for (const tBone of tPose.bones) {
    const wqT0 = tPose.worldQuat.get(tBone.name) || new THREE.Quaternion();
    const sBoneName = effectiveTargetToSource[tBone.name];
    if (!alignRestPose || !sBoneName || tBone.name === targetRootBoneName) {
      alignedTargetRestWorldQuat.set(tBone.name, wqT0.clone());
      continue;
    }

    const tSlot = targetSlotByBone.get(tBone.name);
    const sSlot = sourceSlotByBone.get(sBoneName);

    // Do not pitch spine/neck/head by limb swing if they have no single child or keep spine natural
    const pT0 = tPose.worldPos.get(tBone.name);
    const pTChild = findChainChildPos(tBone.name, tSlot, targetDetection);
    const pS0 = sPose.worldPos.get(sBoneName);
    const pSChild = findChainChildPos(sBoneName, sSlot, sourceDetection);

    if (pT0 && pTChild && pS0 && pSChild) {
      const dirT = pTChild.clone().sub(pT0);
      const dirS = pSChild.clone().sub(pS0);
      if (dirT.lengthSq() > 1e-8 && dirS.lengthSq() > 1e-8) {
        dirT.normalize();
        dirS.normalize();
        const dirSinT = transformVecStoT(dirS).normalize();
        // Guard against 180 deg flip on spine/head
        if (dirT.dot(dirSinT) > -0.85) {
          const alignQ = new THREE.Quaternion().setFromUnitVectors(dirT, dirSinT);
          alignedTargetRestWorldQuat.set(tBone.name, alignQ.multiply(wqT0.clone()).normalize());
          continue;
        }
      }
    }
    alignedTargetRestWorldQuat.set(tBone.name, wqT0.clone());
  }

  // Determine sample times from [trimStart, trimEnd] and fps
  const rawDuration = Math.max(0, clip.duration || 0);
  const tStart = THREE.MathUtils.clamp(Number(options.trimStart) || 0, 0, rawDuration);
  const tEnd =
    options.trimEnd !== undefined && options.trimEnd !== null && Number(options.trimEnd) > tStart
      ? THREE.MathUtils.clamp(Number(options.trimEnd), tStart, rawDuration)
      : rawDuration;
  const trimmedDuration = Math.max(0, tEnd - tStart);

  // Determine effective sample timestamps
  const sampleTimes = buildSampleTimes(clip, tStart, tEnd, Number(options.fps) || 0);
  const numFrames = sampleTimes.length;

  // Save transforms on sourceRoot and targetRoot so we leave both untouched when done
  const savedSource = snapshotTransforms(sourceRoot);
  const savedTarget = snapshotTransforms(targetRoot);

  try {
    // Reset source to its extracted rest pose before playing clip
    for (const b of sPose.bones) {
      const lp = sPose.localPos.get(b.name);
      const lq = sPose.localQuat.get(b.name);
      const ls = sPose.localScale.get(b.name);
      if (lp) b.position.copy(lp);
      if (lq) b.quaternion.copy(lq);
      if (ls) b.scale.copy(ls);
    }
    sourceRoot.updateMatrixWorld(true);

    // Prepare source track evaluators (normalized to direct bone objects on sourceRoot)
    const evaluators = buildClipEvaluators(clip, sourceRoot, sPose);

    // Pass 1: Sample the source skeleton across all frames to measure:
    // - per-frame bone world quaternions
    // - source hip world positions
    // - source foot/toe world positions (to find where the animation's feet actually touch down!)
    // - source chest & hand world positions (for keepHands IK)
    const sourceWorldQuatsPerFrame = new Array(numFrames);
    const sourceHipWorldPos = new Array(numFrames);
    const sourceLeftFootPos = new Array(numFrames);
    const sourceRightFootPos = new Array(numFrames);
    const sourceFootMinYPerFrame = new Array(numFrames);
    const sourceChestPos = new Array(numFrames);
    const sourceLeftHandPos = new Array(numFrames);
    const sourceRightHandPos = new Array(numFrames);

    const sHipsBone = sPose.boneByName.get(sourceRootBoneName) || sPose.bones[0];
    const sLFootBone = sPose.boneByName.get(sourceDetection.slots?.leftFoot);
    const sRFootBone = sPose.boneByName.get(sourceDetection.slots?.rightFoot);
    const sLToeBone = sPose.boneByName.get(sourceDetection.slots?.leftToes);
    const sRToeBone = sPose.boneByName.get(sourceDetection.slots?.rightToes);
    const sChestBone =
      sPose.boneByName.get(sourceDetection.slots?.upperChest) ||
      sPose.boneByName.get(sourceDetection.slots?.chest) ||
      sPose.boneByName.get(sourceDetection.slots?.spine) ||
      sHipsBone;
    const sLHandBone = sPose.boneByName.get(sourceDetection.slots?.leftHand);
    const sRHandBone = sPose.boneByName.get(sourceDetection.slots?.rightHand);

    for (let f = 0; f < numFrames; f++) {
      const t = sampleTimes[f];
      // Reset to rest then apply evaluators at time t
      for (const b of sPose.bones) {
        b.position.copy(sPose.localPos.get(b.name));
        b.quaternion.copy(sPose.localQuat.get(b.name));
        b.scale.copy(sPose.localScale.get(b.name));
      }
      evaluateClipAtTime(evaluators, t);
      sourceRoot.updateMatrixWorld(true);

      const frameQuats = new Map();
      for (const b of sPose.bones) {
        const wq = new THREE.Quaternion();
        b.matrixWorld.decompose(new THREE.Vector3(), wq, new THREE.Vector3());
        frameQuats.set(b.name, wq.normalize());
      }
      sourceWorldQuatsPerFrame[f] = frameQuats;

      sourceHipWorldPos[f] = sHipsBone
        ? new THREE.Vector3().setFromMatrixPosition(sHipsBone.matrixWorld)
        : new THREE.Vector3();

      const lfp = sLFootBone ? new THREE.Vector3().setFromMatrixPosition(sLFootBone.matrixWorld) : null;
      const rfp = sRFootBone ? new THREE.Vector3().setFromMatrixPosition(sRFootBone.matrixWorld) : null;
      const ltp = sLToeBone ? new THREE.Vector3().setFromMatrixPosition(sLToeBone.matrixWorld) : null;
      const rtp = sRToeBone ? new THREE.Vector3().setFromMatrixPosition(sRToeBone.matrixWorld) : null;

      sourceLeftFootPos[f] = lfp || new THREE.Vector3();
      sourceRightFootPos[f] = rfp || new THREE.Vector3();

      const footYs = [lfp?.y, rfp?.y, ltp?.y, rtp?.y].filter((y) => Number.isFinite(y));
      sourceFootMinYPerFrame[f] = footYs.length ? Math.min(...footYs) : sourceDetection.floorY;

      sourceChestPos[f] = sChestBone
        ? new THREE.Vector3().setFromMatrixPosition(sChestBone.matrixWorld)
        : sourceHipWorldPos[f].clone();
      sourceLeftHandPos[f] = sLHandBone ? new THREE.Vector3().setFromMatrixPosition(sLHandBone.matrixWorld) : null;
      sourceRightHandPos[f] = sRHandBone ? new THREE.Vector3().setFromMatrixPosition(sRHandBone.matrixWorld) : null;
    }

    // Measure source hip height from where the animation's feet actually touch down
    // (because BVH files often stand on a different floor at rest!).
    const hasFootBones = Boolean(sLFootBone || sRFootBone);
    const animFloorY = hasFootBones ? Math.min(...sourceFootMinYPerFrame) : sourceDetection.floorY;
    const restFloorY = sourceDetection.floorY;
    const restHipPos0 = sPose.worldPos.get(sourceRootBoneName) || new THREE.Vector3(0, 1, 0);

    // Check if the animation's touchdown floor differs significantly from the rest floor
    // or if we can measure standing hip height directly at the frames where the feet touch down:
    let sourceStandingHipHeight = sourceDetection.hipHeight;
    let effectiveSourceFloorY = restFloorY;

    if (hasFootBones) {
      // Find frames where a foot is closest to animFloorY (touchdown frames)
      const minFootY = animFloorY;
      const maxFootY = Math.max(...sourceFootMinYPerFrame);
      const tol = Math.max(0.02 * sourceDetection.hipHeight, (maxFootY - minFootY) * 0.15 + 1e-4);
      const touchdownHipHeights = [];
      for (let f = 0; f < numFrames; f++) {
        if (sourceFootMinYPerFrame[f] <= minFootY + tol) {
          touchdownHipHeights.push(sourceHipWorldPos[f].y - animFloorY);
        }
      }
      if (touchdownHipHeights.length > 0) {
        touchdownHipHeights.sort((a, b) => a - b);
        const medianTouchdownHipH = touchdownHipHeights[Math.floor(touchdownHipHeights.length / 2)];
        // If the animation floor differs from rest floor (like BVH) OR legs move, use animFloorY & touchdown hip height
        const floorDiff = Math.abs(animFloorY - restFloorY);
        if (floorDiff > sourceDetection.hipHeight * 0.08 && medianTouchdownHipH > 0.05) {
          effectiveSourceFloorY = animFloorY;
          sourceStandingHipHeight = Math.max(0.05, medianTouchdownHipH);
        } else if (movedPositionBones.has(sourceRootBoneName)) {
          // Standard clip on same floor: rest hip height above rest floor
          effectiveSourceFloorY = restFloorY;
          sourceStandingHipHeight = Math.max(0.05, restHipPos0.y - restFloorY);
        }
      }
    }

    const targetStandingHipHeight = Math.max(0.05, targetDetection.hipHeight);
    const hipScaleRatio = targetStandingHipHeight / sourceStandingHipHeight;

    // Detect planted stance frames on source feet (used for foot-sliding report and optional foot-locking IK)
    const outTimes = sampleTimes.map((t) => +(t - tStart).toFixed(6));
    const srcLeftForTargetLeft = mirror ? sourceRightFootPos : sourceLeftFootPos;
    const srcRightForTargetRight = mirror ? sourceLeftFootPos : sourceRightFootPos;
    const leftPlanted = detectPlantedFootFrames(srcLeftForTargetLeft, outTimes, animFloorY, sourceStandingHipHeight);
    const rightPlanted = detectPlantedFootFrames(srcRightForTargetRight, outTimes, animFloorY, sourceStandingHipHeight);

    // Precompute arm lengths for keepHands IK
    const measureArmLength = (det, side) => {
      const pU = det.restPose.worldPos.get(det.slots?.[`${side}UpperArm`]);
      const pL = det.restPose.worldPos.get(det.slots?.[`${side}LowerArm`]);
      const pH = det.restPose.worldPos.get(det.slots?.[`${side}Hand`]);
      if (!pU || !pL || !pH) return 0;
      return pU.distanceTo(pL) + pL.distanceTo(pH);
    };
    const sLeftArmLen = measureArmLength(sourceDetection, mirror ? 'right' : 'left');
    const sRightArmLen = measureArmLength(sourceDetection, mirror ? 'left' : 'right');
    const tLeftArmLen = measureArmLength(targetDetection, 'left');
    const tRightArmLen = measureArmLength(targetDetection, 'right');

    // Depth-sort target bones top-down so parent world matrices are always up to date before children
    const depthOfNode = (node) => {
      let d = 0;
      let cur = node.parent;
      while (cur) { d++; cur = cur.parent; }
      return d;
    };
    const sortedTargetBones = [...tPose.bones].sort((a, b) => depthOfNode(a) - depthOfNode(b));

    const tHipsBone = tPose.boneByName.get(targetRootBoneName);
    const tHipsRestWorldPos = tPose.worldPos.get(targetRootBoneName) || new THREE.Vector3();
    const sHipStartXZ = sourceHipWorldPos[0] || restHipPos0;

    // Determine optional dedicated root bone above hips for rootMotion === 'root-bone'
    let dedicatedRootNode = null;
    if (rootMotion === 'root-bone' && tHipsBone?.parent && tHipsBone.parent !== targetRoot) {
      dedicatedRootNode = tHipsBone.parent;
    }

    // Pass 2: Compute FK retargeted poses across all frames (and record target foot positions for foot-lock anchor calculation)
    const fkTargetLeftFootPos = new Array(numFrames);
    const fkTargetRightFootPos = new Array(numFrames);

    const tLUppLeg = tPose.boneByName.get(targetDetection.slots?.leftUpperLeg);
    const tLLowLeg = tPose.boneByName.get(targetDetection.slots?.leftLowerLeg);
    const tLFoot = tPose.boneByName.get(targetDetection.slots?.leftFoot);
    const tRUppLeg = tPose.boneByName.get(targetDetection.slots?.rightUpperLeg);
    const tRLowLeg = tPose.boneByName.get(targetDetection.slots?.rightLowerLeg);
    const tRFoot = tPose.boneByName.get(targetDetection.slots?.rightFoot);

    const tLUppArm = tPose.boneByName.get(targetDetection.slots?.leftUpperArm);
    const tLLowArm = tPose.boneByName.get(targetDetection.slots?.leftLowerArm);
    const tLHand = tPose.boneByName.get(targetDetection.slots?.leftHand);
    const tRUppArm = tPose.boneByName.get(targetDetection.slots?.rightUpperArm);
    const tRLowArm = tPose.boneByName.get(targetDetection.slots?.rightLowerArm);
    const tRHand = tPose.boneByName.get(targetDetection.slots?.rightHand);
    const tChestBone =
      tPose.boneByName.get(targetDetection.slots?.upperChest) ||
      tPose.boneByName.get(targetDetection.slots?.chest) ||
      tPose.boneByName.get(targetDetection.slots?.spine) ||
      tHipsBone;

    const applyFkFrame = (f) => {
      // Reset target bones to rest local transforms
      for (const tb of sortedTargetBones) {
        tb.position.copy(tPose.localPos.get(tb.name));
        tb.quaternion.copy(tPose.localQuat.get(tb.name));
        tb.scale.copy(tPose.localScale.get(tb.name));
      }
      if (dedicatedRootNode) {
        const snap = savedTarget.get(dedicatedRootNode);
        if (snap) dedicatedRootNode.position.copy(snap.position);
      }
      targetRoot.updateMatrixWorld(true);

      // 1. Apply hips / root translation
      if (tHipsBone && (movedPositionBones.has(sourceRootBoneName) || effectiveSourceFloorY !== restFloorY)) {
        const sHipP = sourceHipWorldPos[f];
        const rawXZ = new THREE.Vector3(sHipP.x - sHipStartXZ.x, 0, sHipP.z - sHipStartXZ.z);
        const scaledXZ = transformVecStoT(rawXZ).multiplyScalar(hipScaleRatio);

        // Vertical height above source effective floor, scaled by hipScaleRatio
        const hSource = sHipP.y - effectiveSourceFloorY;
        const deltaY = (hSource - sourceStandingHipHeight) * hipScaleRatio;

        const desiredHipsWorld = tHipsRestWorldPos.clone();
        desiredHipsWorld.y += deltaY;

        if (rootMotion === 'keep') {
          desiredHipsWorld.x += scaledXZ.x;
          desiredHipsWorld.z += scaledXZ.z;
        } else if (rootMotion === 'root-bone' && dedicatedRootNode) {
          const rootSnap = savedTarget.get(dedicatedRootNode);
          const baseRootWorld = new THREE.Vector3().setFromMatrixPosition(dedicatedRootNode.matrixWorld);
          const desiredRootWorld = baseRootWorld.add(scaledXZ);
          if (dedicatedRootNode.parent) {
            dedicatedRootNode.parent.updateMatrixWorld(false);
            const invP = dedicatedRootNode.parent.matrixWorld.clone().invert();
            dedicatedRootNode.position.copy(desiredRootWorld.applyMatrix4(invP));
          } else if (rootSnap) {
            dedicatedRootNode.position.copy(rootSnap.position).add(scaledXZ);
          }
          dedicatedRootNode.updateMatrixWorld(true);
        }

        // Convert desiredHipsWorld into tHipsBone's parent local space using the full inverse parent world matrix!
        // This guarantees a Mixamo/Meshy Armature node with -90° rotation and 0.01 scale never drifts.
        if (tHipsBone.parent) {
          tHipsBone.parent.updateMatrixWorld(false);
          const invParentMat = tHipsBone.parent.matrixWorld.clone().invert();
          tHipsBone.position.copy(desiredHipsWorld.applyMatrix4(invParentMat));
        } else {
          tHipsBone.position.copy(desiredHipsWorld);
        }
        tHipsBone.updateMatrixWorld(true);
      }

      // 2. Apply rotations top-down
      const frameSourceQuats = sourceWorldQuatsPerFrame[f];
      const parentWorldQuat = new THREE.Quaternion();

      for (const tb of sortedTargetBones) {
        const sBoneName = effectiveTargetToSource[tb.name];
        if (!sBoneName || !movedRotationBones.has(sBoneName)) {
          tb.updateMatrixWorld(true);
          continue;
        }

        const wqS = frameSourceQuats.get(sBoneName);
        const wqS0 = sPose.worldQuat.get(sBoneName);
        const wqT0Aligned = alignedTargetRestWorldQuat.get(tb.name);
        if (!wqS || !wqS0 || !wqT0Aligned) {
          tb.updateMatrixWorld(true);
          continue;
        }

        // World rotation change from rest on the source: deltaS = wqS * wqS0^{-1}
        const deltaS = wqS.clone().multiply(wqS0.clone().invert()).normalize();
        // Turn into target's facing frame (and reflect if mirrored)
        const deltaT = transformDeltaQuatStoT(deltaS);
        // Apply on top of target's (aligned) rest world orientation
        const desiredWorldQuat = deltaT.multiply(wqT0Aligned.clone()).normalize();

        // Recover local rotation top-down from parent's current world orientation
        if (tb.parent) {
          tb.parent.updateMatrixWorld(false);
          tb.parent.matrixWorld.decompose(new THREE.Vector3(), parentWorldQuat, new THREE.Vector3());
          parentWorldQuat.normalize();
          tb.quaternion.copy(parentWorldQuat.invert().multiply(desiredWorldQuat)).normalize();
        } else {
          tb.quaternion.copy(desiredWorldQuat);
        }
        tb.updateMatrixWorld(true);
      }
    };

    for (let f = 0; f < numFrames; f++) {
      applyFkFrame(f);
      fkTargetLeftFootPos[f] = tLFoot ? new THREE.Vector3().setFromMatrixPosition(tLFoot.matrixWorld) : new THREE.Vector3();
      fkTargetRightFootPos[f] = tRFoot ? new THREE.Vector3().setFromMatrixPosition(tRFoot.matrixWorld) : new THREE.Vector3();
    }

    // Compute locked foot world targets if lockFeet is enabled
    const tLFootRestY = tLFoot ? (tPose.worldPos.get(tLFoot.name)?.y ?? targetDetection.floorY) : targetDetection.floorY;
    const tRFootRestY = tRFoot ? (tPose.worldPos.get(tRFoot.name)?.y ?? targetDetection.floorY) : targetDetection.floorY;
    const lockedLeftFootTargets = lockFeet ? computeLockedFootTargets(fkTargetLeftFootPos, leftPlanted, tLFootRestY) : null;
    const lockedRightFootTargets = lockFeet ? computeLockedFootTargets(fkTargetRightFootPos, rightPlanted, tRFootRestY) : null;

    // Pass 3: Re-evaluate frames (with optional Leg IK & Hand IK) and record baked local tracks
    const rotTrackData = new Map(); // boneName -> Float32Array(numFrames * 4)
    const posTrackData = new Map(); // boneName -> Float32Array(numFrames * 3)

    // Decide which target bones should emit rotation tracks
    const activeRotTargetBones = new Set();
    for (const tb of sortedTargetBones) {
      const sBoneName = effectiveTargetToSource[tb.name];
      if (sBoneName && movedRotationBones.has(sBoneName)) {
        activeRotTargetBones.add(tb.name);
      }
    }
    if (lockFeet) {
      for (const b of [tLUppLeg, tLLowLeg, tLFoot, tRUppLeg, tRLowLeg, tRFoot]) {
        if (b) activeRotTargetBones.add(b.name);
      }
    }
    if (keepHands) {
      for (const b of [tLUppArm, tLLowArm, tLHand, tRUppArm, tRLowArm, tRHand]) {
        if (b) activeRotTargetBones.add(b.name);
      }
    }

    for (const bName of activeRotTargetBones) {
      rotTrackData.set(bName, new Float32Array(numFrames * 4));
    }
    if (tHipsBone && (snapToFloor || movedPositionBones.has(sourceRootBoneName) || effectiveSourceFloorY !== restFloorY)) {
      posTrackData.set(tHipsBone.name, new Float32Array(numFrames * 3));
    }
    if (dedicatedRootNode && rootMotion === 'root-bone') {
      posTrackData.set(dedicatedRootNode.name, new Float32Array(numFrames * 3));
    }

    const finalLeftFootPos = new Array(numFrames);
    const finalRightFootPos = new Array(numFrames);
    const kneePole = targetDetection.facing.forward.clone();
    const elbowPole = targetDetection.facing.forward.clone().negate();

    for (let f = 0; f < numFrames; f++) {
      applyFkFrame(f);

      // Apply Two-Bone Leg IK for foot locking
      if (lockFeet) {
        if (tLUppLeg && tLLowLeg && tLFoot && lockedLeftFootTargets) {
          solveTwoBoneIK(tLUppLeg, tLLowLeg, tLFoot, lockedLeftFootTargets[f], kneePole);
        }
        if (tRUppLeg && tRLowLeg && tRFoot && lockedRightFootTargets) {
          solveTwoBoneIK(tRUppLeg, tRLowLeg, tRFoot, lockedRightFootTargets[f], kneePole);
        }
      }

      // Apply Two-Bone Arm IK for keeping hands on target relative to chest, scaled by arm length
      if (keepHands && tChestBone) {
        tChestBone.updateMatrixWorld(true);
        const tChestP = new THREE.Vector3().setFromMatrixPosition(tChestBone.matrixWorld);
        const sChestP = sourceChestPos[f];

        const srcLHandP = mirror ? sourceRightHandPos[f] : sourceLeftHandPos[f];
        if (tLUppArm && tLLowArm && tLHand && srcLHandP && sLeftArmLen > 1e-4 && tLeftArmLen > 1e-4) {
          const relS = srcLHandP.clone().sub(sChestP);
          const relT = transformVecStoT(relS).multiplyScalar(tLeftArmLen / sLeftArmLen);
          const targetHandWorld = tChestP.clone().add(relT);
          solveTwoBoneIK(tLUppArm, tLLowArm, tLHand, targetHandWorld, elbowPole);
        }

        const srcRHandP = mirror ? sourceLeftHandPos[f] : sourceRightHandPos[f];
        if (tRUppArm && tRLowArm && tRHand && srcRHandP && sRightArmLen > 1e-4 && tRightArmLen > 1e-4) {
          const relS = srcRHandP.clone().sub(sChestP);
          const relT = transformVecStoT(relS).multiplyScalar(tRightArmLen / sRightArmLen);
          const targetHandWorld = tChestP.clone().add(relT);
          solveTwoBoneIK(tRUppArm, tRLowArm, tRHand, targetHandWorld, elbowPole);
        }
      }

      targetRoot.updateMatrixWorld(true);
      finalLeftFootPos[f] = tLFoot ? new THREE.Vector3().setFromMatrixPosition(tLFoot.matrixWorld) : new THREE.Vector3();
      finalRightFootPos[f] = tRFoot ? new THREE.Vector3().setFromMatrixPosition(tRFoot.matrixWorld) : new THREE.Vector3();

      // Record local positions & hemisphere-aligned local quaternions
      for (const [bName, arr] of posTrackData.entries()) {
        const node = bName === dedicatedRootNode?.name ? dedicatedRootNode : tPose.boneByName.get(bName);
        if (!node) continue;
        arr[f * 3] = node.position.x;
        arr[f * 3 + 1] = node.position.y;
        arr[f * 3 + 2] = node.position.z;
      }

      for (const [bName, arr] of rotTrackData.entries()) {
        const node = tPose.boneByName.get(bName);
        if (!node) continue;
        let qx = node.quaternion.x;
        let qy = node.quaternion.y;
        let qz = node.quaternion.z;
        let qw = node.quaternion.w;
        // Hemisphere alignment with previous frame to prevent 360° slerp flips
        if (f > 0) {
          const dot =
            arr[(f - 1) * 4] * qx +
            arr[(f - 1) * 4 + 1] * qy +
            arr[(f - 1) * 4 + 2] * qz +
            arr[(f - 1) * 4 + 3] * qw;
          if (dot < 0) {
            qx = -qx;
            qy = -qy;
            qz = -qz;
            qw = -qw;
          }
        }
        arr[f * 4] = qx;
        arr[f * 4 + 1] = qy;
        arr[f * 4 + 2] = qz;
        arr[f * 4 + 3] = qw;
      }
    }

    // Snap to floor: shift the whole clip up/down (one constant offset, so jumps keep their air time) until the
    // lowest foot over the clip sits at the character's rest-pose foot height, i.e. standing on the ground.
    let snapShift = null;
    if (snapToFloor && tHipsBone && posTrackData.has(tHipsBone.name) && (tLFoot || tRFoot)) {
      let lowest = Infinity;
      for (let f = 0; f < numFrames; f++) {
        if (tLFoot) lowest = Math.min(lowest, finalLeftFootPos[f].y);
        if (tRFoot) lowest = Math.min(lowest, finalRightFootPos[f].y);
      }
      const restLowest = Math.min(tLFoot ? tLFootRestY : Infinity, tRFoot ? tRFootRestY : Infinity);
      const dy = restLowest - lowest;
      if (Number.isFinite(dy) && Math.abs(dy) > 1e-5) {
        // World-space up/down offset -> hips' local space (FBX armatures are often rotated/scaled)
        const parent = tHipsBone.parent;
        const hipsWorld = new THREE.Vector3().setFromMatrixPosition(tHipsBone.matrixWorld);
        const localDelta = new THREE.Vector3(0, dy, 0);
        if (parent) {
          parent.updateMatrixWorld(true);
          localDelta.copy(parent.worldToLocal(hipsWorld.clone().add(new THREE.Vector3(0, dy, 0)))).sub(parent.worldToLocal(hipsWorld.clone()));
        }
        const arr = posTrackData.get(tHipsBone.name);
        for (let f = 0; f < numFrames; f++) {
          arr[f * 3] += localDelta.x;
          arr[f * 3 + 1] += localDelta.y;
          arr[f * 3 + 2] += localDelta.z;
          finalLeftFootPos[f].y += dy;
          finalRightFootPos[f].y += dy;
        }
      }
      snapShift = Number.isFinite(dy) ? dy : 0;
    }

    // Build output keyframe tracks and losslessly remove redundant keys
    const timesArray = new Float32Array(outTimes);
    const rawTracks = [];

    for (const [bName, arr] of posTrackData.entries()) {
      rawTracks.push(new THREE.VectorKeyframeTrack(`${bName}.position`, timesArray, arr));
    }
    for (const [bName, arr] of rotTrackData.entries()) {
      rawTracks.push(new THREE.QuaternionKeyframeTrack(`${bName}.quaternion`, timesArray, arr));
    }

    // Retarget facial blendshape / morphTargetInfluences tracks by normalized name (ARKit 52)
    const timeTransform = (times, values, itemSize) => trimAndResampleTrackValues(times, values, itemSize, tStart, tEnd);
    const blendshapeResult = retargetBlendshapeTracks(clip, sourceRoot, targetRoot, timeTransform);
    rawTracks.push(...blendshapeResult.tracks);

    let keysRemoved = 0;
    const finalTracks = rawTracks.map((trk) => {
      if (!pruneRedundant) return trk;
      const res = pruneRedundantKeys(trk, 1e-4);
      keysRemoved += res.removed;
      return res.track;
    });

    const bakedClip = new THREE.AnimationClip(outputName, trimmedDuration, finalTracks);

    // Run quality checks for the per-clip report
    const loopPop = checkLoopPop(bakedClip, targetStandingHipHeight);
    const rotationSpikes = checkRotationSpikes(bakedClip);
    const footSliding = checkFootSliding(
      finalLeftFootPos,
      finalRightFootPos,
      leftPlanted,
      rightPlanted,
      targetStandingHipHeight
    );

    const totalMappedBones = Object.keys(effectiveTargetToSource).length;
    const isPartial = activeRotTargetBones.size < totalMappedBones && activeRotTargetBones.size > 0;

    const notes = [];
    const warnings = [];
    notes.push(
      `Mapped ${activeRotTargetBones.size} active bone${activeRotTargetBones.size === 1 ? '' : 's'} (hip scale ×${hipScaleRatio.toFixed(2)}).`
    );
    if (isPartial) {
      notes.push(
        `Partial clip: ${totalMappedBones - activeRotTargetBones.size} unmoving bone${
          totalMappedBones - activeRotTargetBones.size === 1 ? '' : 's'
        } left untracked for clean layering.`
      );
    }
    if (blendshapeResult.matchedShapes.length > 0) {
      notes.push(`Retargeted ${blendshapeResult.matchedShapes.length} face blendshape${blendshapeResult.matchedShapes.length === 1 ? '' : 's'}.`);
    }
    if (keysRemoved > 0) {
      notes.push(`Removed ${keysRemoved} redundant keyframe${keysRemoved === 1 ? '' : 's'} losslessly.`);
    }
    if (lockFeet) {
      notes.push('Two-bone leg IK foot locking applied during planted frames.');
    }
    if (snapToFloor) {
      if (snapShift === null) warnings.push('Snap to floor skipped: no hips or foot bones found on the character.');
      else if (Math.abs(snapShift) <= 1e-5) notes.push('Snap to floor: feet were already on the ground.');
      else {
        const pct = ((Math.abs(snapShift) / Math.max(targetStandingHipHeight, 1e-4)) * 100).toFixed(1);
        notes.push(`Snapped to floor: moved the clip ${snapShift > 0 ? 'up' : 'down'} ${pct}% of hip height so the lowest foot touches the ground.`);
      }
    }
    if (keepHands) {
      notes.push('Two-bone arm IK applied to keep hands on target relative to chest.');
    }

    if (footSliding.detected && !lockFeet) {
      warnings.push(footSliding.message);
    }
    if (loopPop.detected) {
      warnings.push(loopPop.message);
    }
    if (rotationSpikes.detected) {
      warnings.push(rotationSpikes.message);
    }

    return {
      clip: bakedClip,
      mapping,
      report: {
        clipName: outputName,
        duration: +bakedClip.duration.toFixed(3),
        trackCount: finalTracks.length,
        activeBones: activeRotTargetBones.size,
        totalMappedBones,
        fastPath: false,
        partial: isPartial,
        keysRemoved,
        hipScaleRatio: +hipScaleRatio.toFixed(4),
        blendshapesMatched: blendshapeResult.matchedShapes.length,
        loopPop,
        rotationSpikes,
        footSliding,
        notes,
        warnings,
      },
    };
  } finally {
    restoreTransforms(sourceRoot, savedSource);
    restoreTransforms(targetRoot, savedTarget);
  }
}

/**
 * Builds the sorted array of sample timestamps in [tStart, tEnd].
 */
function buildSampleTimes(clip, tStart, tEnd, requestedFps = 0) {
  if (tEnd <= tStart + 1e-6) return [tStart];

  if (requestedFps > 0) {
    const dt = 1 / requestedFps;
    const times = [];
    for (let t = tStart; t < tEnd - 1e-5; t += dt) {
      times.push(t);
    }
    times.push(tEnd);
    return times;
  }

  // Collect union of unique keyframe timestamps from clip within [tStart, tEnd]
  const set = new Set([tStart, tEnd]);
  for (const track of clip.tracks || []) {
    for (let i = 0; i < (track.times?.length || 0); i++) {
      const t = track.times[i];
      if (t >= tStart - 1e-6 && t <= tEnd + 1e-6) {
        set.add(THREE.MathUtils.clamp(t, tStart, tEnd));
      }
    }
  }
  const sorted = [...set].sort((a, b) => a - b);
  // Deduplicate timestamps closer than 1e-4s
  const deduped = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - deduped[deduped.length - 1] > 1e-4) {
      deduped.push(sorted[i]);
    }
  }
  // If the clip only had 2 sparse keys over a long span, ensure at least 30fps sampling when IK is used
  if (deduped.length < 3 && tEnd - tStart > 0.1) {
    const dt = 1 / 30;
    const dense = [];
    for (let t = tStart; t < tEnd - 1e-5; t += dt) dense.push(t);
    dense.push(tEnd);
    return dense;
  }
  return deduped;
}

/**
 * Prepares direct track interpolants bound to source bone objects.
 */
function buildClipEvaluators(clip, sourceRoot, sourceRestPose) {
  const evaluators = [];
  for (const track of clip.tracks || []) {
    if (track.name.includes('morphTargetInfluences')) continue;
    const { nodeName, property } = parseTrackTargetName(track.name);
    const node = sourceRestPose.boneByName.get(nodeName) || sourceRoot.getObjectByName(nodeName);
    if (!node || !track.times?.length) continue;
    if (property !== 'quaternion' && property !== 'position' && property !== 'scale') continue;

    const interpolant = track.createInterpolant();
    evaluators.push({ node, property, interpolant });
  }
  return evaluators;
}

function evaluateClipAtTime(evaluators, time) {
  for (const { node, property, interpolant } of evaluators) {
    const res = interpolant.evaluate(time);
    if (property === 'quaternion') {
      node.quaternion.set(res[0], res[1], res[2], res[3]).normalize();
    } else if (property === 'position') {
      node.position.set(res[0], res[1], res[2]);
    } else if (property === 'scale') {
      node.scale.set(res[0], res[1], res[2]);
    }
  }
}

function trimAndResampleTrackValues(times, values, itemSize, tStart, tEnd) {
  const outTimes = [];
  const outValues = [];
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t >= tStart - 1e-5 && t <= tEnd + 1e-5) {
      outTimes.push(Math.max(0, t - tStart));
      for (let c = 0; c < itemSize; c++) {
        outValues.push(values[i * itemSize + c]);
      }
    }
  }
  return {
    times: new Float32Array(outTimes),
    values: new Float32Array(outValues),
  };
}
