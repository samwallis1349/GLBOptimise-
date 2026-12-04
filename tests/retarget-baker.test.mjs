import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';

import {
  autoFillChainMapping,
  buildBoneMapping,
  detectHumanoid,
  parseMappingJson,
  serializeMappingJson,
} from '../src/tools/retarget-baker/skeleton.js';
import {
  cleanClipName,
  retargetClip,
  sortClipsIdleFirst,
} from '../src/tools/retarget-baker/retarget.js';
import {
  attachVrmExtensionsFromGltfJson,
  exportCombinedGlb,
  exportMotionOnlyGlb,
  parseBvhText,
  unpackZipEntries,
} from '../src/tools/retarget-baker/loaders.js';
import { normalizeBlendshapeName } from '../src/tools/retarget-baker/blendshapes.js';
import { checkLoopPop, checkRotationSpikes, pruneRedundantKeys } from '../src/tools/retarget-baker/report.js';

/**
 * Helper: builds a synthetic rigged humanoid with configurable naming style,
 * T-pose or A-pose (45° downward arms), facing direction (+Z or -Z),
 * Armature transform (-90° X rotation & 0.01 scale), spine count, and fingers.
 */
function buildSyntheticHumanoid({
  style = 'mixamo', // 'mixamo' | 'cc' | 'unreal' | 'generic' | 'meshy'
  pose = 't-pose', // 't-pose' | 'a-pose'
  facingZ = 1, // +1 (+Z forward) or -1 (-Z forward)
  armatureScale = 1, // e.g. 0.01 with -90° X rotation
  scale = 1, // overall character height scale
  spineCount = 3,
  withFingers = false,
  withBlendshapes = false,
} = {}) {
  const root = new THREE.Group();
  root.name = `${style}_Character`;

  const armature = new THREE.Group();
  armature.name = 'Armature';
  root.add(armature);

  // When armatureScale === 0.01, mimic Mixamo/Meshy FBX-to-GLB Armature (-90° X rotation, 0.01 scale)
  // while placing bone local offsets in armature local space so world positions are still upright (+Y up).
  let invArmatureMat = new THREE.Matrix4();
  if (armatureScale !== 1) {
    armature.rotation.x = -Math.PI / 2;
    armature.scale.setScalar(armatureScale);
    armature.updateMatrixWorld(true);
    invArmatureMat.copy(armature.matrixWorld).invert();
  }

  let genericCounter = 1;
  const boneName = (slot) => {
    if (style === 'generic') {
      return `Bone.${String(genericCounter++).padStart(3, '0')}`;
    }
    const table = {
      mixamo: {
        hips: 'mixamorigHips',
        spine: 'mixamorigSpine',
        chest: 'mixamorigSpine1',
        upperChest: 'mixamorigSpine2',
        neck: 'mixamorigNeck',
        head: 'mixamorigHead',
        leftShoulder: 'mixamorigLeftShoulder',
        leftUpperArm: 'mixamorigLeftArm',
        leftLowerArm: 'mixamorigLeftForeArm',
        leftHand: 'mixamorigLeftHand',
        rightShoulder: 'mixamorigRightShoulder',
        rightUpperArm: 'mixamorigRightArm',
        rightLowerArm: 'mixamorigRightForeArm',
        rightHand: 'mixamorigRightHand',
        leftUpperLeg: 'mixamorigLeftUpLeg',
        leftLowerLeg: 'mixamorigLeftLeg',
        leftFoot: 'mixamorigLeftFoot',
        leftToes: 'mixamorigLeftToeBase',
        rightUpperLeg: 'mixamorigRightUpLeg',
        rightLowerLeg: 'mixamorigRightLeg',
        rightFoot: 'mixamorigRightFoot',
        rightToes: 'mixamorigRightToeBase',
      },
      cc: {
        hips: 'CC_Base_Hip',
        pelvis: 'CC_Base_Pelvis',
        spine: 'CC_Base_Waist',
        chest: 'CC_Base_Spine01',
        upperChest: 'CC_Base_Spine02',
        neck: 'CC_Base_NeckTwist01',
        head: 'CC_Base_Head',
        leftShoulder: 'CC_Base_L_Clavicle',
        leftUpperArm: 'CC_Base_L_Upperarm',
        leftLowerArm: 'CC_Base_L_Forearm',
        leftHand: 'CC_Base_L_Hand',
        rightShoulder: 'CC_Base_R_Clavicle',
        rightUpperArm: 'CC_Base_R_Upperarm',
        rightLowerArm: 'CC_Base_R_Forearm',
        rightHand: 'CC_Base_R_Hand',
        leftUpperLeg: 'CC_Base_L_Thigh',
        leftLowerLeg: 'CC_Base_L_Calf',
        leftFoot: 'CC_Base_L_Foot',
        leftToes: 'CC_Base_L_ToeBase',
        rightUpperLeg: 'CC_Base_R_Thigh',
        rightLowerLeg: 'CC_Base_R_Calf',
        rightFoot: 'CC_Base_R_Foot',
        rightToes: 'CC_Base_R_ToeBase',
      },
      unreal: {
        hips: 'pelvis',
        spine: 'spine_01',
        chest: 'spine_02',
        upperChest: 'spine_03',
        neck: 'neck_01',
        head: 'head',
        leftShoulder: 'clavicle_l',
        leftUpperArm: 'upperarm_l',
        leftLowerArm: 'lowerarm_l',
        leftHand: 'hand_l',
        rightShoulder: 'clavicle_r',
        rightUpperArm: 'upperarm_r',
        rightLowerArm: 'lowerarm_r',
        rightHand: 'hand_r',
        leftUpperLeg: 'thigh_l',
        leftLowerLeg: 'calf_l',
        leftFoot: 'foot_l',
        leftToes: 'ball_l',
        rightUpperLeg: 'thigh_r',
        rightLowerLeg: 'calf_r',
        rightFoot: 'foot_r',
        rightToes: 'ball_r',
      },
      meshy: {
        hips: 'Hips',
        spine: 'Spine',
        chest: 'Spine01',
        upperChest: 'Spine02',
        neck: 'Neck',
        head: 'Head',
        leftShoulder: 'LeftShoulder',
        leftUpperArm: 'LeftUpperArm',
        leftLowerArm: 'LeftLowerArm',
        leftHand: 'LeftHand',
        rightShoulder: 'RightShoulder',
        rightUpperArm: 'RightUpperArm',
        rightLowerArm: 'RightLowerArm',
        rightHand: 'RightHand',
        leftUpperLeg: 'LeftUpperLeg',
        leftLowerLeg: 'LeftLowerLeg',
        leftFoot: 'LeftFoot',
        leftToes: 'LeftToes',
        rightUpperLeg: 'RightUpperLeg',
        rightLowerLeg: 'RightLowerLeg',
        rightFoot: 'RightFoot',
        rightToes: 'RightToes',
      },
    };
    return (table[style] || table.mixamo)[slot] || slot;
  };

  // When facing +Z, anatomical Left is +X and Right is -X.
  // When facing -Z, anatomical Left is -X and Right is +X.
  const lx = facingZ >= 0 ? 1 : -1;
  const fz = facingZ >= 0 ? 1 : -1;

  const bones = [];
  const slotBones = {};

  // Helper to create a bone at desired world coordinates under `parent`
  const makeBone = (slot, parent, wx, wy, wz, customName = null) => {
    const b = new THREE.Bone();
    b.name = customName || boneName(slot);
    parent.add(b);
    parent.updateMatrixWorld(true);
    const desiredWorld = new THREE.Vector3(wx * scale, wy * scale, wz * scale);
    const invParent = parent.matrixWorld.clone().invert();
    b.position.copy(desiredWorld.applyMatrix4(invParent));
    b.updateMatrixWorld(true);
    bones.push(b);
    if (slot) slotBones[slot] = b;
    return b;
  };

  const hips = makeBone('hips', armature, 0, 1.0, 0);

  // Character Creator has CC_Base_Pelvis under CC_Base_Hip parenting the legs, while CC_Base_Waist parents the spine
  let legParent = hips;
  if (style === 'cc') {
    legParent = makeBone('pelvis', hips, 0, 0.98, 0);
  }

  // Spine chain (variable length)
  let topSpine = hips;
  if (spineCount === 1) {
    topSpine = makeBone('spine', hips, 0, 1.35, 0);
  } else if (spineCount === 2) {
    const s1 = makeBone('spine', hips, 0, 1.18, 0);
    topSpine = makeBone('chest', s1, 0, 1.42, 0);
  } else {
    const s1 = makeBone('spine', hips, 0, 1.14, 0);
    const s2 = makeBone('chest', s1, 0, 1.28, 0);
    topSpine = makeBone('upperChest', s2, 0, 1.44, 0);
  }

  const neck = makeBone('neck', topSpine, 0, 1.56, 0);
  makeBone('head', neck, 0, 1.72, 0);

  // Arms: T-pose extends horizontally at y=1.44; A-pose drops at 45°
  const armDrop = pose === 'a-pose' ? 0.18 : 0;
  const armOut = pose === 'a-pose' ? 0.18 : 0.26;

  // Left arm
  const lSh = makeBone('leftShoulder', topSpine, lx * 0.08, 1.44, 0);
  const lUA = makeBone('leftUpperArm', lSh, lx * 0.18, 1.44, 0);
  const lLA = makeBone('leftLowerArm', lUA, lx * (0.18 + armOut), 1.44 - armDrop, 0);
  const lHa = makeBone('leftHand', lLA, lx * (0.18 + armOut * 2), 1.44 - armDrop * 2, 0);

  // Right arm
  const rSh = makeBone('rightShoulder', topSpine, -lx * 0.08, 1.44, 0);
  const rUA = makeBone('rightUpperArm', rSh, -lx * 0.18, 1.44, 0);
  const rLA = makeBone('rightLowerArm', rUA, -lx * (0.18 + armOut), 1.44 - armDrop, 0);
  const rHa = makeBone('rightHand', rLA, -lx * (0.18 + armOut * 2), 1.44 - armDrop * 2, 0);

  if (withFingers) {
    for (const [handBone, sidePrefix, sideSign] of [
      [lHa, 'left', lx],
      [rHa, 'right', -lx],
    ]) {
      const handW = new THREE.Vector3().setFromMatrixPosition(handBone.matrixWorld).divideScalar(scale);
      ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].forEach((fName, idx) => {
        const zOff = fz * (0.04 - idx * 0.02);
        const f1 = makeBone(`${sidePrefix}${fName}1`, handBone, handW.x + sideSign * 0.04, handW.y, handW.z + zOff, style === 'generic' ? null : `${sidePrefix}${fName}1`);
        const f2 = makeBone(`${sidePrefix}${fName}2`, f1, handW.x + sideSign * 0.07, handW.y, handW.z + zOff, style === 'generic' ? null : `${sidePrefix}${fName}2`);
        makeBone(`${sidePrefix}${fName}3`, f2, handW.x + sideSign * 0.1, handW.y, handW.z + zOff, style === 'generic' ? null : `${sidePrefix}${fName}3`);
      });
    }
  }

  // Legs (with toes pointing along fz!)
  const lUL = makeBone('leftUpperLeg', legParent, lx * 0.1, 0.95, 0);
  const lLL = makeBone('leftLowerLeg', lUL, lx * 0.1, 0.5, fz * 0.02);
  const lFt = makeBone('leftFoot', lLL, lx * 0.1, 0.08, 0);
  makeBone('leftToes', lFt, lx * 0.1, 0.02, fz * 0.14);

  const rUL = makeBone('rightUpperLeg', legParent, -lx * 0.1, 0.95, 0);
  const rLL = makeBone('rightLowerLeg', rUL, -lx * 0.1, 0.5, fz * 0.02);
  const rFt = makeBone('rightFoot', rLL, -lx * 0.1, 0.08, 0);
  makeBone('rightToes', rFt, -lx * 0.1, 0.02, fz * 0.14);

  // Attach a simple SkinnedMesh bound to `bones`
  const geom = new THREE.BoxGeometry(0.4, 1.7, 0.25);
  const posAttr = geom.getAttribute('position');
  const skinIndex = new Uint16Array(posAttr.count * 4);
  const skinWeight = new Float32Array(posAttr.count * 4);
  for (let i = 0; i < posAttr.count; i++) {
    skinIndex[i * 4] = 0;
    skinWeight[i * 4] = 1;
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

  if (withBlendshapes) {
    const morphPos1 = posAttr.clone();
    const morphPos2 = posAttr.clone();
    for (let i = 0; i < morphPos1.count; i++) {
      morphPos1.setY(i, morphPos1.getY(i) + 0.05);
      morphPos2.setX(i, morphPos2.getX(i) + 0.05);
    }
    geom.morphAttributes.position = [morphPos1, morphPos2];
  }

  const skinnedMesh = new THREE.SkinnedMesh(geom, new THREE.MeshStandardMaterial());
  skinnedMesh.name = 'CharacterMesh';
  if (withBlendshapes) {
    skinnedMesh.morphTargetDictionary =
      style === 'cc'
        ? { EyeBlinkLeft: 0, JawOpen: 1 }
        : { eyeBlink_L: 0, mouthOpen: 1 };
    skinnedMesh.morphTargetInfluences = [0, 0];
  }

  root.add(skinnedMesh);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);
  root.updateMatrixWorld(true);

  return { root, bones, slotBones, skinnedMesh };
}

test('skeleton detection: CC_Base_Hip chosen over CC_Base_Pelvis, generic Bone.### mapped by shape, fingers detected at 3+ split', () => {
  // 1. Character Creator rig: CC_Base_Hip must be selected as hips, NOT CC_Base_Pelvis
  const cc = buildSyntheticHumanoid({ style: 'cc', pose: 'a-pose' });
  const ccDet = detectHumanoid(cc.root);
  assert.equal(ccDet.isHumanoid, true);
  assert.equal(ccDet.hips, 'CC_Base_Hip', 'Hips must be CC_Base_Hip where spine and legs meet, not CC_Base_Pelvis');
  assert.equal(ccDet.slots.leftUpperLeg, 'CC_Base_L_Thigh');
  assert.equal(ccDet.slots.rightFoot, 'CC_Base_R_Foot');

  // 2. Generic "Bone.###" rig with fingers: mapped purely by skeleton shape
  const gen = buildSyntheticHumanoid({ style: 'generic', pose: 't-pose', withFingers: true });
  const genDet = detectHumanoid(gen.root);
  assert.equal(genDet.isHumanoid, true);
  assert.equal(genDet.method, 'shape');
  assert.equal(genDet.slots.hips, gen.slotBones.hips.name);
  assert.equal(genDet.slots.head, gen.slotBones.head.name);
  assert.equal(genDet.slots.leftHand, gen.slotBones.leftHand.name, 'Hand detected where 5 finger chains split');
  assert.equal(genDet.slots.rightHand, gen.slotBones.rightHand.name);
  assert.equal(genDet.slots.leftFoot, gen.slotBones.leftFoot.name);
  assert.equal(genDet.slots.rightFoot, gen.slotBones.rightFoot.name);

  // 3. Misleading bone name in the wrong region is ignored
  gen.slotBones.rightFoot.name = 'LeftHand'; // sits at the bottom right foot, NOT left arm
  const genDetMisnamed = detectHumanoid(gen.root);
  assert.equal(genDetMisnamed.slots.leftHand, gen.slotBones.leftHand.name, 'Misnamed bone in wrong region does not override leftHand');
  assert.equal(genDetMisnamed.slots.rightFoot, 'LeftHand', 'Shape keeps the right foot bone in rightFoot slot');
});

test('retargeting: T-pose clip onto A-pose character and opposite-facing (-Z vs +Z) matches limb directions in each character frame', () => {
  // Source: Mixamo T-pose facing +Z
  const src = buildSyntheticHumanoid({ style: 'mixamo', pose: 't-pose', facingZ: 1 });
  // Target: Meshy A-pose facing -Z (rotated 180°, different rest pose)
  const tgt = buildSyntheticHumanoid({ style: 'meshy', pose: 'a-pose', facingZ: -1 });

  // Create a clip on Source where LeftUpperArm pitches forward (+45° around Left/X axis) and RightUpperLeg kicks forward (-40° around X)
  const lArm = src.slotBones.leftUpperArm;
  const rLeg = src.slotBones.rightUpperLeg;
  const q0Arm = lArm.quaternion.clone();
  const q1Arm = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 3).multiply(q0Arm);
  const q0Leg = rLeg.quaternion.clone();
  const q1Leg = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 4).multiply(q0Leg);

  const clip = new THREE.AnimationClip('Action', 1.0, [
    new THREE.QuaternionKeyframeTrack(`${lArm.name}.quaternion`, [0, 1], [...q0Arm.toArray(), ...q1Arm.toArray()]),
    new THREE.QuaternionKeyframeTrack(`${rLeg.name}.quaternion`, [0, 1], [...q0Leg.toArray(), ...q1Leg.toArray()]),
  ]);

  const { clip: baked } = retargetClip(src.root, tgt.root, clip, { alignRestPose: true });

  // Evaluate both characters at t = 1.0s and compare limb vectors in each character's own facing frame
  const srcDet = detectHumanoid(src.root);
  const tgtDet = detectHumanoid(tgt.root);

  // Pose source at t = 1
  lArm.quaternion.copy(q1Arm);
  rLeg.quaternion.copy(q1Leg);
  src.root.updateMatrixWorld(true);

  // Pose target at t = 1 from baked tracks
  for (const trk of baked.tracks) {
    const bName = trk.name.replace(/\.quaternion$/, '');
    const b = tgt.root.getObjectByName(bName);
    if (b && trk.name.endsWith('.quaternion')) {
      const n = trk.times.length - 1;
      b.quaternion.fromArray(trk.values, n * 4);
    }
  }
  tgt.root.updateMatrixWorld(true);

  // Measure upperArm -> lowerArm world direction on source and target, turned into each character's local facing frame
  const srcArmDirWorld = new THREE.Vector3()
    .setFromMatrixPosition(src.slotBones.leftLowerArm.matrixWorld)
    .sub(new THREE.Vector3().setFromMatrixPosition(src.slotBones.leftUpperArm.matrixWorld))
    .normalize();
  const tgtArmDirWorld = new THREE.Vector3()
    .setFromMatrixPosition(tgt.slotBones.leftLowerArm.matrixWorld)
    .sub(new THREE.Vector3().setFromMatrixPosition(tgt.slotBones.leftUpperArm.matrixWorld))
    .normalize();

  const srcArmInCharFrame = srcArmDirWorld.clone().applyQuaternion(srcDet.facing.frameQuat.clone().invert());
  const tgtArmInCharFrame = tgtArmDirWorld.clone().applyQuaternion(tgtDet.facing.frameQuat.clone().invert());

  assert.ok(
    srcArmInCharFrame.dot(tgtArmInCharFrame) > 0.99,
    `Left arm direction in character frame must match (dot=${srcArmInCharFrame.dot(tgtArmInCharFrame)})`
  );

  // Measure rightUpperLeg -> rightLowerLeg direction in each character's facing frame
  const srcLegDirWorld = new THREE.Vector3()
    .setFromMatrixPosition(src.slotBones.rightLowerLeg.matrixWorld)
    .sub(new THREE.Vector3().setFromMatrixPosition(src.slotBones.rightUpperLeg.matrixWorld))
    .normalize();
  const tgtLegDirWorld = new THREE.Vector3()
    .setFromMatrixPosition(tgt.slotBones.rightLowerLeg.matrixWorld)
    .sub(new THREE.Vector3().setFromMatrixPosition(tgt.slotBones.rightUpperLeg.matrixWorld))
    .normalize();

  const srcLegInCharFrame = srcLegDirWorld.clone().applyQuaternion(srcDet.facing.frameQuat.clone().invert());
  const tgtLegInCharFrame = tgtLegDirWorld.clone().applyQuaternion(tgtDet.facing.frameQuat.clone().invert());

  assert.ok(
    srcLegInCharFrame.dot(tgtLegInCharFrame) > 0.99,
    `Right leg direction in character frame must match (dot=${srcLegInCharFrame.dot(tgtLegInCharFrame)})`
  );
});

test('0.01 armature scale with -90° X rotation: hips stay grounded with zero drift after GLB save/load round trip', async () => {
  const src = buildSyntheticHumanoid({ style: 'mixamo', scale: 1.0 });
  const tgt = buildSyntheticHumanoid({ style: 'meshy', armatureScale: 0.01, scale: 1.5 });

  // Source walks forward 1.0m in Z and bounces 0.05m in Y
  const sHips = src.slotBones.hips;
  const p0 = sHips.position.clone();
  const p1 = p0.clone().add(new THREE.Vector3(0, 0.05, 0.5));
  const p2 = p0.clone().add(new THREE.Vector3(0, 0, 1.0));

  const walkClip = new THREE.AnimationClip('Walk', 1.0, [
    new THREE.VectorKeyframeTrack(
      `${sHips.name}.position`,
      [0, 0.5, 1.0],
      [...p0.toArray(), ...p1.toArray(), ...p2.toArray()]
    ),
  ]);

  const { clip: baked } = retargetClip(src.root, tgt.root, walkClip);
  const glbBytes = await exportCombinedGlb(tgt.root, [baked]);
  assert.ok(glbBytes.byteLength > 500, 'Exported valid GLB binary');

  // Parse the exported GLB back with GLTFLoader and verify the hips world position at t=0 and t=1
  const gltf = await new GLTFLoader().parseAsync(glbBytes.buffer, '');
  const loadedScene = gltf.scene;
  const loadedClip = gltf.animations[0];
  assert.equal(loadedClip.name, 'Walk');

  const loadedHips = loadedScene.getObjectByName('Hips');
  assert.ok(loadedHips, 'Hips bone preserved in round-tripped GLB');

  const posTrack = loadedClip.tracks.find((t) => t.name === 'Hips.position');
  assert.ok(posTrack, 'Hips.position track present');

  // Evaluate at frame 0
  loadedHips.position.fromArray(posTrack.values, 0);
  loadedScene.updateMatrixWorld(true);
  const worldAtStart = new THREE.Vector3().setFromMatrixPosition(loadedHips.matrixWorld);
  assert.ok(Math.abs(worldAtStart.x) < 1e-3, `No X drift at start (got ${worldAtStart.x})`);
  assert.ok(Math.abs(worldAtStart.y - 1.5) < 0.05, `Hips stay at target 1.5m standing height (got ${worldAtStart.y})`);
  assert.ok(Math.abs(worldAtStart.z) < 1e-3, `No Z drift at start (got ${worldAtStart.z})`);

  // Evaluate at last frame (t = 1.0s): scaled forward by 1.5x (target hip height / source hip height)
  const lastIdx = (posTrack.times.length - 1) * 3;
  loadedHips.position.fromArray(posTrack.values, lastIdx);
  loadedScene.updateMatrixWorld(true);
  const worldAtEnd = new THREE.Vector3().setFromMatrixPosition(loadedHips.matrixWorld);
  assert.ok(Math.abs(worldAtEnd.y - 1.5) < 0.05, `Hips stay grounded at end of walk (got ${worldAtEnd.y})`);
  assert.ok(Math.abs(worldAtEnd.z - 1.5) < 0.08, `Forward stride scaled by hip height ratio ~1.5m (got ${worldAtEnd.z})`);
});

test('BVH loading (standing on shifted floor at rest), ZIP unpacking, and VRM humanoid labels', () => {
  // 1. BVH with rest pose at Y=0 but animation frames standing on floor Y=10 with hips at Y=100 (hip height = 90)
  const sampleBvh = `HIERARCHY
ROOT Hips
{
  OFFSET 0.0 0.0 0.0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0.0 30.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Head
    {
      OFFSET 0.0 40.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site
      {
        OFFSET 0.0 15.0 0.0
      }
    }
    JOINT LeftArm
    {
      OFFSET 15.0 25.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftForeArm
      {
        OFFSET 25.0 0.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftHand
        {
          OFFSET 22.0 0.0 0.0
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET 10.0 0.0 0.0
          }
        }
      }
    }
    JOINT RightArm
    {
      OFFSET -15.0 25.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightForeArm
      {
        OFFSET -25.0 0.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT RightHand
        {
          OFFSET -22.0 0.0 0.0
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET -10.0 0.0 0.0
          }
        }
      }
    }
  }
  JOINT LeftUpLeg
  {
    OFFSET 10.0 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT LeftLeg
    {
      OFFSET 0.0 -45.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftFoot
      {
        OFFSET 0.0 -45.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0.0 0.0 12.0
        }
      }
    }
  }
  JOINT RightUpLeg
  {
    OFFSET -10.0 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT RightLeg
    {
      OFFSET 0.0 -45.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightFoot
      {
        OFFSET 0.0 -45.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0.0 0.0 12.0
        }
      }
    }
  }
}
MOTION
Frames: 2
Frame Time: 0.0333333
0.0 100.0 0.0 ${new Array(45).fill('0.0').join(' ')}
0.0 100.0 45.0 ${new Array(45).fill('0.0').join(' ')}
`;

  const bvhParsed = parseBvhText(sampleBvh, 'bvh_walk.bvh');
  assert.equal(bvhParsed.clips.length, 1);
  assert.equal(bvhParsed.clips[0].name, 'Bvh Walk');

  const tgt = buildSyntheticHumanoid({ style: 'unreal' });
  const { clip: bvhBaked } = retargetClip(bvhParsed.scene, tgt.root, bvhParsed.clips[0]);
  const pelvisPosTrack = bvhBaked.tracks.find((t) => t.name === 'pelvis.position');
  assert.ok(pelvisPosTrack, 'BVH hips retargeted onto Unreal pelvis');
  // At frame 0, BVH feet touch down at Y=10 and hips are at Y=100 (standing height 90).
  // Target standing hip height is ~0.98m, so pelvis Y must stay grounded at ~1.0m, NOT fly up to 100m!
  assert.ok(Math.abs(pelvisPosTrack.values[1] - 1.0) < 0.05, `Target hips grounded at ~1.0m (got ${pelvisPosTrack.values[1]})`);

  // 2. ZIP unpacking
  const zipped = zipSync({
    'anims/walk_cycle.bvh': strToU8(sampleBvh),
    '__MACOSX/._walk_cycle.bvh': strToU8('junk'),
  });
  const unpacked = unpackZipEntries(zipped);
  assert.equal(unpacked.length, 1);
  assert.equal(unpacked[0].name, 'walk_cycle.bvh');
  assert.equal(unpacked[0].ext, 'bvh');

  // 3. VRM humanoid labels used exactly
  const vrmChar = buildSyntheticHumanoid({ style: 'generic' });
  const fakeGltfJson = {
    nodes: vrmChar.bones.map((b) => ({ name: b.name })),
    extensions: {
      VRMC_vrm: {
        humanoid: {
          humanBones: {
            hips: { node: vrmChar.bones.indexOf(vrmChar.slotBones.hips) },
            spine: { node: vrmChar.bones.indexOf(vrmChar.slotBones.spine) },
            head: { node: vrmChar.bones.indexOf(vrmChar.slotBones.head) },
            leftUpperArm: { node: vrmChar.bones.indexOf(vrmChar.slotBones.leftUpperArm) },
            rightUpperArm: { node: vrmChar.bones.indexOf(vrmChar.slotBones.rightUpperArm) },
            leftUpperLeg: { node: vrmChar.bones.indexOf(vrmChar.slotBones.leftUpperLeg) },
            rightUpperLeg: { node: vrmChar.bones.indexOf(vrmChar.slotBones.rightUpperLeg) },
          },
        },
      },
    },
  };
  attachVrmExtensionsFromGltfJson(vrmChar.root, fakeGltfJson);
  const vrmDet = detectHumanoid(vrmChar.root);
  assert.equal(vrmDet.method, 'vrm');
  assert.equal(vrmDet.slots.hips, vrmChar.slotBones.hips.name);
  assert.equal(vrmDet.slots.head, vrmChar.slotBones.head.name);
});

test('foot lock IK, hand target IK, blendshape retargeting, same-skeleton fast path, and partial clips', () => {
  const src = buildSyntheticHumanoid({ style: 'mixamo', scale: 1.0, withBlendshapes: true });
  const tgt = buildSyntheticHumanoid({ style: 'cc', scale: 1.35, withBlendshapes: true });

  // Build a clip where hips drift slightly horizontally while feet are on the floor (triggering foot sliding),
  // arms reach in front of the chest, and facial blendshapes (eyeBlink_L & mouthOpen) animate.
  const sHips = src.slotBones.hips;
  const sLArm = src.slotBones.leftUpperArm;
  const p0 = sHips.position.clone();
  const p1 = p0.clone().add(new THREE.Vector3(0.06, 0, 0.08)); // 10cm horizontal slide while feet stay in rest pose (planted)

  const qArm0 = sLArm.quaternion.clone();
  const qArm1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 3).multiply(qArm0);

  const slideClip = new THREE.AnimationClip('SlideAndBlink', 1.0, [
    new THREE.VectorKeyframeTrack(`${sHips.name}.position`, [0, 0.5, 1.0], [...p0.toArray(), ...p1.toArray(), ...p1.toArray()]),
    new THREE.QuaternionKeyframeTrack(`${sLArm.name}.quaternion`, [0, 0.5, 1.0], [...qArm0.toArray(), ...qArm1.toArray(), ...qArm1.toArray()]),
    new THREE.NumberKeyframeTrack('CharacterMesh.morphTargetInfluences[eyeBlink_L]', [0, 0.5, 1.0], [0, 1, 0]),
    new THREE.NumberKeyframeTrack('CharacterMesh.morphTargetInfluences[mouthOpen]', [0, 0.5, 1.0], [0, 0.8, 0]),
  ]);

  // 1. Without lockFeet: foot sliding is detected, partial clip leaves unmoved right arm untracked, blendshapes map eyeBlink_L -> EyeBlinkLeft
  const unlockedRes = retargetClip(src.root, tgt.root, slideClip, { lockFeet: false, keepHands: false });
  assert.equal(unlockedRes.report.footSliding.detected, true, 'Foot sliding detected when hips slide while feet are planted');
  assert.equal(unlockedRes.report.blendshapesMatched, 2, 'Both eyeBlink_L -> EyeBlinkLeft and mouthOpen -> JawOpen retargeted');
  assert.ok(
    unlockedRes.clip.tracks.some((t) => t.name === 'CharacterMesh.morphTargetInfluences[EyeBlinkLeft]'),
    'eyeBlink_L normalized and mapped to EyeBlinkLeft'
  );
  assert.ok(
    unlockedRes.clip.tracks.some((t) => t.name === 'CharacterMesh.morphTargetInfluences[JawOpen]'),
    'mouthOpen normalized and mapped to JawOpen'
  );
  assert.equal(unlockedRes.report.partial, true, 'Partial clip flagged because only leftUpperArm rotated');
  assert.ok(
    !unlockedRes.clip.tracks.some((t) => t.name.startsWith('CC_Base_R_Upperarm.')),
    'Unmoved right upper arm has no track in partial clip'
  );

  // 2. With lockFeet: true and keepHands: true: foot sliding is eliminated by two-bone leg IK!
  const lockedRes = retargetClip(src.root, tgt.root, slideClip, { lockFeet: true, keepHands: true });
  assert.equal(lockedRes.report.footSliding.detected, false, 'Two-bone leg IK foot locking eliminates foot sliding');
  assert.ok(
    lockedRes.report.footSliding.maxDriftMeters < 0.01,
    `Foot drift under 1cm with foot locking (got ${lockedRes.report.footSliding.maxDriftMeters}m)`
  );

  // 3. Same-skeleton fast path (Mixamo -> Mixamo): lossless key-for-key copy
  const src2 = buildSyntheticHumanoid({ style: 'mixamo', scale: 1.0 });
  const fastRes = retargetClip(src.root, src2.root, slideClip);
  assert.equal(fastRes.report.fastPath, true, 'Mixamo -> Mixamo uses lossless same-skeleton fast path');
  assert.equal(fastRes.clip.tracks.length, slideClip.tracks.length);
});

test('spine chain length adaptation, creature tail chain auto-fill, mapping JSON, report checks, and Idle-first motion-only GLB export', async () => {
  // 1. Spine chains of different lengths (1-bone spine -> 3-bone spine)
  const src1Spine = buildSyntheticHumanoid({ style: 'mixamo', spineCount: 1 });
  const tgt3Spine = buildSyntheticHumanoid({ style: 'unreal', spineCount: 3 });
  const srcDet = detectHumanoid(src1Spine.root);
  const tgtDet = detectHumanoid(tgt3Spine.root);
  const mapping = buildBoneMapping(srcDet, tgtDet);
  assert.equal(mapping.spinePairs.length, 3, 'All 3 target spine bones mapped along the source spine chain');

  // 2. Creature extra chain (Tail_01 -> Tail_02 -> Tail_03) auto-fills when first bone is mapped
  const sTail1 = new THREE.Bone(); sTail1.name = 'Tail_01';
  const sTail2 = new THREE.Bone(); sTail2.name = 'Tail_02';
  const sTail3 = new THREE.Bone(); sTail3.name = 'Tail_03';
  src1Spine.slotBones.hips.add(sTail1); sTail1.add(sTail2); sTail2.add(sTail3);

  const tTail1 = new THREE.Bone(); tTail1.name = 'creature_tail_a';
  const tTail2 = new THREE.Bone(); tTail2.name = 'creature_tail_b';
  const tTail3 = new THREE.Bone(); tTail3.name = 'creature_tail_c';
  tgt3Spine.slotBones.hips.add(tTail1); tTail1.add(tTail2); tTail2.add(tTail3);

  const srcWithTailDet = detectHumanoid(src1Spine.root);
  const tgtWithTailDet = detectHumanoid(tgt3Spine.root);
  const customMap = {};
  autoFillChainMapping(customMap, srcWithTailDet, tgtWithTailDet, 'Tail_01', 'creature_tail_a');
  assert.equal(customMap.creature_tail_a, 'Tail_01');
  assert.equal(customMap.creature_tail_b, 'Tail_02');
  assert.equal(customMap.creature_tail_c, 'Tail_03');

  // 3. Mapping JSON serialize / parse round-trip
  const jsonText = serializeMappingJson(customMap, { character: 'Wolf' });
  const parsedMap = parseMappingJson(jsonText);
  assert.deepEqual(parsedMap, customMap);

  // 4. Report checks: one-frame rotation spike, loop pop, and lossless redundant key removal
  const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
  const qSpike = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); // 90° spike
  const qEnd = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3); // 60° loop pop
  const spikeTrack = new THREE.QuaternionKeyframeTrack(
    'Arm.quaternion',
    [0, 0.25, 0.5, 0.75, 1.0],
    [...q0.toArray(), ...q0.toArray(), ...qSpike.toArray(), ...q0.toArray(), ...qEnd.toArray()]
  );
  const testClip = new THREE.AnimationClip('SpikeTest', 1.0, [spikeTrack]);
  assert.equal(checkRotationSpikes(testClip).detected, true);
  assert.equal(checkLoopPop(testClip).detected, true);

  const linearTrack = new THREE.VectorKeyframeTrack('pelvis.position', [0, 0.25, 0.5, 0.75, 1.0], [
    0, 0, 0,
    0.25, 0, 0,
    0.5, 0, 0,
    0.75, 0, 0,
    1.0, 0, 0,
  ]);
  const pruned = pruneRedundantKeys(linearTrack);
  assert.equal(pruned.removed, 3, '3 redundant colinear interior keyframes removed losslessly');
  assert.equal(pruned.track.times.length, 2);

  // 5. Sort clips with Idle first & export motion-only GLB
  const sorted = sortClipsIdleFirst([
    new THREE.AnimationClip('Run', 1, [pruned.track]),
    new THREE.AnimationClip('Combat_Idle', 1, [pruned.track]),
    new THREE.AnimationClip('Walk', 1, [pruned.track]),
  ]);
  assert.equal(sorted[0].name, 'Combat_Idle');

  const motionBytes = await exportMotionOnlyGlb(tgt3Spine.root, sorted[0]);
  assert.ok(motionBytes.byteLength > 200);
});

test('blendshape normalizer and cleanClipName handle Mixamo, ARKit 52, VRM, and FACS names', () => {
  assert.equal(normalizeBlendshapeName('eyeBlink_L'), normalizeBlendshapeName('EyeBlinkLeft'));
  assert.equal(normalizeBlendshapeName('Fcl_EYE_Close_R'), normalizeBlendshapeName('CloseRight'));
  assert.equal(normalizeBlendshapeName('mouthSmile_L'), normalizeBlendshapeName('MouthSmileLeft'));
  assert.equal(cleanClipName('Armature|mixamo.com|Layer0', 'walking_in_place.fbx', 0), 'Walking In Place');
  assert.equal(cleanClipName('Armature|Run_Forward|BaseLayer', 'character.glb', 0), 'Run Forward');
});

test('snap to floor: a floating clip is moved so the lowest foot lands on the rest-pose floor (rotated 0.01 armature)', () => {
  const src = buildSyntheticHumanoid({ style: 'mixamo', scale: 1.0 });
  const tgt = buildSyntheticHumanoid({ style: 'meshy', armatureScale: 0.01, scale: 1.5 });
  // Knees bent with the hips left where they are (a crouch keyed on rotations only): the feet lift off the ground
  const bend = (bone, deg) => {
    const k = bone.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg)));
    return new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, [0, 0.5, 1], [...k.toArray(), ...k.toArray(), ...k.toArray()]);
  };
  const S = src.slotBones;
  const clip = new THREE.AnimationClip('Crouch', 1.0, [bend(S.leftUpperLeg, -40), bend(S.rightUpperLeg, -40), bend(S.leftLowerLeg, 80), bend(S.rightLowerLeg, 80)]);

  tgt.root.updateMatrixWorld(true);
  const lf = tgt.slotBones.leftFoot;
  const rf = tgt.slotBones.rightFoot;
  const footY = () => Math.min(new THREE.Vector3().setFromMatrixPosition(lf.matrixWorld).y, new THREE.Vector3().setFromMatrixPosition(rf.matrixWorld).y);
  const restY = footY();
  const lowestFoot = (baked) => {
    const mixer = new THREE.AnimationMixer(tgt.root);
    mixer.clipAction(baked).play();
    let lo = Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      mixer.setTime(t);
      tgt.root.updateMatrixWorld(true);
      lo = Math.min(lo, footY());
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(tgt.root);
    return lo;
  };

  const plainLo = lowestFoot(retargetClip(src.root, tgt.root, clip).clip);
  assert.ok(Math.abs(plainLo - restY) > 0.05, `Without snap the feet leave the floor (got ${plainLo}, floor ${restY})`);

  const snapped = retargetClip(src.root, tgt.root, clip, { snapToFloor: true });
  const lo = lowestFoot(snapped.clip);
  assert.ok(Math.abs(lo - restY) < 0.01, `With snap the lowest foot sits on the floor (got ${lo}, floor ${restY})`);
  assert.ok(snapped.report.notes.some((n) => n.startsWith('Snapped to floor: moved the clip down')), 'Report says it moved the clip down');
});
