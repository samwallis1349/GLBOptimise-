import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import { inspectCharacter, inspectEquipment } from '../src/tools/character-equipment-animator/loaders.js';
import {
  buildEquipmentRig,
  createAutoRigPoints,
  makeRigPointId,
  validateRigWeights,
} from '../src/tools/character-equipment-animator/rigger.js';
import {
  DEFAULT_MOTION_PARAMS,
  SecondaryMotionSimulator,
} from '../src/tools/character-equipment-animator/physics.js';
import {
  buildCharacterBodyColliders,
  buildEquipmentProbes,
} from '../src/tools/character-equipment-animator/collisions.js';
import {
  EQUIPMENT_PHYSICS_PRESETS,
  PreviewMotionDriver,
  detectBoneChains,
  getEquipmentPresetById,
} from '../src/tools/character-equipment-animator/boneChains.js';
import {
  bakeEquipmentClips,
  exportCombinedAnimatedGlb,
  snapshotNodeTransforms,
  verifyExportedGlb,
} from '../src/tools/character-equipment-animator/exporter.js';

// Minimal FileReader polyfill for Three.js GLTFExporter in Node
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReaderPolyfill {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        this.onloadend?.({ target: this });
      });
    }
  };
}

function makeCharacterWithClips() {
  const root = new THREE.Group();
  root.name = 'HeroRoot';

  const hips = new THREE.Bone(); hips.name = 'Hips'; hips.position.set(0, 0.95, 0);
  const spine = new THREE.Bone(); spine.name = 'Spine'; spine.position.set(0, 0.18, 0);
  const chest = new THREE.Bone(); chest.name = 'Chest'; chest.position.set(0, 0.22, 0);
  const head = new THREE.Bone(); head.name = 'Head'; head.position.set(0, 0.24, 0);
  const lArm = new THREE.Bone(); lArm.name = 'LeftArm'; lArm.position.set(0.18, 0.14, 0);
  const lFore = new THREE.Bone(); lFore.name = 'LeftForeArm'; lFore.position.set(0.24, -0.04, 0);
  const lHand = new THREE.Bone(); lHand.name = 'LeftHand'; lHand.position.set(0.22, -0.02, 0);
  const rArm = new THREE.Bone(); rArm.name = 'RightArm'; rArm.position.set(-0.18, 0.14, 0);
  const rFore = new THREE.Bone(); rFore.name = 'RightForeArm'; rFore.position.set(-0.24, -0.04, 0);
  const rHand = new THREE.Bone(); rHand.name = 'RightHand'; rHand.position.set(-0.22, -0.02, 0);

  hips.add(spine);
  spine.add(chest);
  chest.add(head, lArm, rArm);
  lArm.add(lFore); lFore.add(lHand);
  rArm.add(rFore); rFore.add(rHand);
  root.add(hips);

  const geo = new THREE.BoxGeometry(0.38, 1.72, 0.24, 2, 6, 2);
  geo.translate(0, 0.86, 0);
  const vCount = geo.attributes.position.count;
  const idx = new Uint16Array(vCount * 4);
  const w = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) {
    idx[i * 4] = 1;
    w[i * 4] = 1.0;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));

  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x3b82f6 }));
  skinned.name = 'HeroBody';
  root.add(skinned);
  root.updateMatrixWorld(true);

  const bones = [hips, spine, chest, head, lArm, lFore, lHand, rArm, rFore, rHand];
  skinned.bind(new THREE.Skeleton(bones));

  // Run clip (bouncy + torso twist + arm swing)
  const times = [0, 0.25, 0.5, 0.75, 1.0];
  const hipPos = new THREE.VectorKeyframeTrack('Hips.position', times, [
    0, 0.95, 0,
    0, 1.08, 0.05,
    0, 0.90, 0,
    0, 1.08, -0.05,
    0, 0.95, 0,
  ]);
  const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, 0.22, 0.09));
  const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, -0.22, -0.09));
  const spineRot = new THREE.QuaternionKeyframeTrack('Spine.quaternion', times, [
    qA.x, qA.y, qA.z, qA.w,
    qB.x, qB.y, qB.z, qB.w,
    qA.x, qA.y, qA.z, qA.w,
    qB.x, qB.y, qB.z, qB.w,
    qA.x, qA.y, qA.z, qA.w,
  ]);
  const qArmA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, 0, 0.12));
  const qArmB = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0, -0.12));
  const lArmRot = new THREE.QuaternionKeyframeTrack('LeftArm.quaternion', times, [
    qArmA.x, qArmA.y, qArmA.z, qArmA.w,
    qArmB.x, qArmB.y, qArmB.z, qArmB.w,
    qArmA.x, qArmA.y, qArmA.z, qArmA.w,
    qArmB.x, qArmB.y, qArmB.z, qArmB.w,
    qArmA.x, qArmA.y, qArmA.z, qArmA.w,
  ]);
  const runClip = new THREE.AnimationClip('Run', 1.0, [hipPos, spineRot, lArmRot]);

  // Idle clip
  const idleHipPos = new THREE.VectorKeyframeTrack('Hips.position', [0, 0.5, 1.0], [
    0, 0.95, 0,
    0, 0.97, 0,
    0, 0.95, 0,
  ]);
  const idleClip = new THREE.AnimationClip('Idle', 1.0, [idleHipPos]);

  return { root, animations: [runClip, idleClip], bones, map: { hips, spine, chest, lArm, lFore, lHand, rArm, rHand } };
}

function makeBoxProp(name, w, h, d, color = 0xf59e0b) {
  const grp = new THREE.Group();
  grp.name = `${name}_Scene`;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d, 3, 5, 3),
    new THREE.MeshStandardMaterial({ color }),
  );
  mesh.name = name;
  grp.add(mesh);
  grp.updateMatrixWorld(true);
  return grp;
}

/**
 * Builds a realistic equipment GLB scene with an existing skeleton containing
 * named multi-bone chains (e.g. backpack with left/right flexible straps, or belt with 2 dangling pouches).
 */
function makeRiggedEquipmentWithChains(name, chainsSpec, color = 0x22c55e) {
  const grp = new THREE.Group();
  grp.name = `${name}_Scene`;

  const root = new THREE.Bone();
  root.name = `${name}_Root`;
  grp.add(root);

  const allBones = [root];
  for (const ch of chainsSpec) {
    let parent = root;
    for (let i = 0; i < ch.positions.length; i++) {
      const b = new THREE.Bone();
      b.name = `${ch.prefix}_${i + 1}`;
      b.position.copy(ch.positions[i]);
      parent.add(b);
      allBones.push(b);
      parent = b;
    }
  }

  const geo = new THREE.BoxGeometry(0.32, 0.44, 0.16, 4, 6, 2);
  const vCount = geo.attributes.position.count;
  const idx = new Uint16Array(vCount * 4);
  const w = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) {
    idx[i * 4] = i % allBones.length;
    w[i * 4] = 1.0;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));

  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color }));
  skinned.name = `${name}_Skinned`;
  grp.add(skinned);
  grp.updateMatrixWorld(true);
  skinned.bind(new THREE.Skeleton(allBones));

  return grp;
}

function attachRigToBone(parentBone, rig, offset, socketName = 'AB_Equipment_Socket') {
  const socket = new THREE.Group();
  socket.name = socketName;
  socket.position.copy(offset);
  socket.add(rig.container);
  parentBone.add(socket);
  return socket;
}

// =========================================================================
// TEST 1: RIGID BACKPACK (bounce, sway, maxDisplacement, Stop settling, GLB round-trip)
// =========================================================================
test('Scenario 1: Rigid backpack moves naturally, obeys displacement & swing limits, settles on Stop, and survives GLB round-trip', async () => {
  const { root, animations, map } = makeCharacterWithClips();
  const bpScene = makeBoxProp('RigidBackpack', 0.30, 0.40, 0.16, 0xd97706);
  const pts = createAutoRigPoints(inspectEquipment(bpScene).box, 1);
  const rig = buildEquipmentRig(bpScene, pts, { hasExistingSkeleton: false, rigMode: 'rigid' });
  assert.equal(rig.mode, 'rigid');
  assert.equal(rig.bones.length, 1);

  const socket = attachRigToBone(map.spine, rig, new THREE.Vector3(0, 0.05, -0.18));
  root.updateMatrixWorld(true);
  const bindSnap = snapshotNodeTransforms(root);

  const preset = getEquipmentPresetById('backpack');
  assert.ok(preset, 'Backpack preset should exist');
  const params = { ...DEFAULT_MOTION_PARAMS, ...preset.params, sampleRate: 30 };

  const bodyColliders = buildCharacterBodyColliders(root);
  const equipProbes = buildEquipmentProbes(rig);
  const colCtx = { bodyColliders, equipProbes, activeSlot: 'spine' };

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();
  const sim = new SecondaryMotionSimulator();
  sim.reset(socket, rig, colCtx);

  let maxDisp = 0;
  let maxAngleDeg = 0;
  for (let i = 0; i < 120; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, params, colCtx);
    const disp = rig.rootBone.position.distanceTo(rig.restTransforms[0].position);
    const ang = THREE.MathUtils.radToDeg(rig.rootBone.quaternion.angleTo(rig.restTransforms[0].quaternion));
    if (disp > maxDisp) maxDisp = disp;
    if (ang > maxAngleDeg) maxAngleDeg = ang;
  }

  assert.ok(maxDisp > 0.002, `Rigid backpack should visibly bounce, got ${maxDisp}`);
  assert.ok(maxDisp < 0.12, `Rigid backpack displacement should obey limits, got ${maxDisp}`);
  assert.ok(maxAngleDeg > 0.5, `Rigid backpack should visibly sway, got ${maxAngleDeg}°`);
  assert.ok(maxAngleDeg <= 24, `Rigid backpack swing should stay bounded, got ${maxAngleDeg}°`);

  // Verify clean settling when character stops (no endless oscillation)
  const energyMoving = sim.getKineticEnergy();
  for (let i = 0; i < 240; i++) {
    // Character holds completely still
    sim.step(1 / 60, socket, rig, params, colCtx);
  }
  const energySettled = sim.getKineticEnergy();
  assert.ok(energySettled < Math.max(0.001, energyMoving * 0.05), `Expected settled energy (${energySettled}) << moving (${energyMoving})`);

  // Bake & Export GLB + Re-import verification
  const { arrayBuffer, stats } = await exportCombinedAnimatedGlb({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentRig: rig,
    selectedClips: animations,
    motionParams: params,
    activeSlot: 'spine',
  });
  assert.equal(stats.clipCount, 2);
  assert.ok(stats.bakedTrackCount >= 2);

  const verified = await verifyExportedGlb(arrayBuffer);
  assert.equal(verified.ok, true);
  assert.ok(verified.meshCount >= 2, 'Character + backpack meshes preserved');
  assert.ok(verified.materialCount >= 2, 'Materials preserved');
  assert.ok(verified.equipBones >= 1, 'Equipment bone preserved');
  assert.ok(verified.clipCount === 2, 'Both original animations preserved');
  assert.ok(verified.hasNonZeroEquipMotion, 'Baked rigid backpack keyframes animate after GLB re-import');
});

// =========================================================================
// TEST 2: BACKPACK WITH FLEXIBLE STRAPS (auto bone-chain detection, progressive bending, per-bone limits)
// =========================================================================
test('Scenario 2: Backpack with flexible straps auto-detects strap chains, bends progressively, respects per-bone limits, and bakes cleanly', async () => {
  const { root, animations, map } = makeCharacterWithClips();
  const bpStraps = makeRiggedEquipmentWithChains('BackpackStraps', [
    { prefix: 'Strap_L', positions: [new THREE.Vector3(-0.12, -0.05, 0), new THREE.Vector3(0, -0.14, 0), new THREE.Vector3(0, -0.14, 0)] },
    { prefix: 'Strap_R', positions: [new THREE.Vector3(0.12, -0.05, 0), new THREE.Vector3(0, -0.14, 0), new THREE.Vector3(0, -0.14, 0)] },
  ], 0x10b981);

  const eqInfo = inspectEquipment(bpStraps);
  assert.equal(eqInfo.hasExistingSkeleton, true);
  const rig = buildEquipmentRig(bpStraps, [], { hasExistingSkeleton: true });
  assert.equal(rig.mode, 'preserved');
  assert.ok(rig.bones.length >= 8, `Expected root + preserved root + 6 strap bones, got ${rig.bones.length}`);

  const chainInfo = detectBoneChains(rig);
  assert.ok(chainInfo.chains.length >= 2, `Should auto-detect 2+ strap chains, got ${chainInfo.chains.length}`);
  assert.ok(chainInfo.chains.some((c) => c.autoFlexible), 'Strap chains should auto-classify as flexible');

  const socket = attachRigToBone(map.spine, rig, new THREE.Vector3(0, 0.04, -0.18));
  root.updateMatrixWorld(true);
  const bindSnap = snapshotNodeTransforms(root);

  const preset = getEquipmentPresetById('backpack-straps');
  // Also test per-bone constraint locking one specific strap bone
  const lockedBoneName = rig.bones[rig.bones.length - 1].name;
  const params = {
    ...DEFAULT_MOTION_PARAMS,
    ...preset.params,
    windStrength: 35,
    windAngleDeg: 45,
    boneConstraints: {
      [lockedBoneName]: { enabled: false, maxAngleDeg: 5, stiffnessScale: 1.0, flexibility: 1.0 },
    },
    sampleRate: 24,
  };

  const colCtx = {
    bodyColliders: buildCharacterBodyColliders(root),
    equipProbes: buildEquipmentProbes(rig, { boneToChainId: chainInfo.boneToChainId }),
    activeSlot: 'spine',
  };

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();
  const sim = new SecondaryMotionSimulator();
  sim.reset(socket, rig, colCtx);

  let strapMaxBend = 0;
  let lockedBoneMaxBend = 0;
  const activeStrapBoneIdx = rig.bones.findIndex((b) => /Strap_L_2/i.test(b.name));
  const lockedBoneIdx = rig.bones.findIndex((b) => b.name === lockedBoneName);
  assert.ok(activeStrapBoneIdx > 0, 'Should locate active strap bone');

  for (let i = 0; i < 120; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, params, colCtx);
    const bend = rig.bones[activeStrapBoneIdx].quaternion.angleTo(rig.restTransforms[activeStrapBoneIdx].quaternion);
    const lockBend = rig.bones[lockedBoneIdx].quaternion.angleTo(rig.restTransforms[lockedBoneIdx].quaternion);
    if (bend > strapMaxBend) strapMaxBend = bend;
    if (lockBend > lockedBoneMaxBend) lockedBoneMaxBend = lockBend;
  }

  assert.ok(strapMaxBend > 0.02, `Flexible strap bone should visibly bend, got ${strapMaxBend} rad`);
  assert.ok(lockedBoneMaxBend < 0.15, `Locked bone should resist bending (${lockedBoneMaxBend} rad)`);

  // Standalone bake at 24fps + export pre-baked clips + GLB round-trip
  const bakeResult = await bakeEquipmentClips({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentRig: rig,
    clips: [animations[0]],
    motionParams: params,
    activeSlot: 'spine',
    fps: 24,
  });
  assert.equal(bakeResult.fps, 24);
  assert.ok(bakeResult.totalBakedTracks >= 8, `Expected root + strap bone tracks, got ${bakeResult.totalBakedTracks}`);

  const { arrayBuffer } = await exportCombinedAnimatedGlb({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentRig: rig,
    selectedClips: [animations[0]],
    prebakedClips: bakeResult.bakedClipsMap,
    motionParams: params,
    activeSlot: 'spine',
  });
  const verified = await verifyExportedGlb(arrayBuffer);
  assert.equal(verified.ok, true);
  assert.ok(verified.equipBones >= 8, 'Preserved strap skeleton bones retained');
  assert.ok(verified.hasNonZeroEquipMotion, 'Baked strap keyframes present after re-import');
});

// =========================================================================
// TEST 3: HANGING WEAPON SLING (gravity pendulum + PreviewMotionDriver Turn + body collision)
// =========================================================================
test('Scenario 3: Hanging weapon sling swings under gravity & Turn preview action while respecting swing limit', async () => {
  const { root, animations, map } = makeCharacterWithClips();
  const slingScene = makeBoxProp('WeaponSling', 0.10, 0.72, 0.08, 0x94a3b8);
  const rootId = makeRigPointId();
  const midId = makeRigPointId();
  const tipId = makeRigPointId();
  const pts = [
    { id: rootId, name: 'AB_Equip_Root', position: new THREE.Vector3(0, 0.25, 0), parentId: null },
    { id: midId, name: 'AB_Equip_SlingMid', position: new THREE.Vector3(0, 0.0, 0), parentId: rootId },
    { id: tipId, name: 'AB_Equip_SlingTip', position: new THREE.Vector3(0, -0.28, 0), parentId: midId },
  ];
  const rig = buildEquipmentRig(slingScene, pts, { hasExistingSkeleton: false, rigMode: 'flexible' });
  const weightCheck = validateRigWeights(rig.container);
  assert.equal(weightCheck.ok, true, 'Weapon sling skin weights must be normalized');

  const socket = attachRigToBone(map.spine, rig, new THREE.Vector3(0.20, -0.05, -0.10));
  root.updateMatrixWorld(true);

  const preset = getEquipmentPresetById('weapon-sling');
  const params = { ...DEFAULT_MOTION_PARAMS, ...preset.params };
  const colCtx = {
    bodyColliders: buildCharacterBodyColliders(root),
    equipProbes: buildEquipmentProbes(rig),
    activeSlot: 'spine',
  };

  const driver = new PreviewMotionDriver();
  driver.start('turn', root);
  const sim = new SecondaryMotionSimulator();
  sim.reset(socket, rig, colCtx);

  let maxSwingDeg = 0;
  for (let i = 0; i < 120; i++) {
    driver.step(1 / 60, root);
    sim.step(1 / 60, socket, rig, params, colCtx);
    const ang = THREE.MathUtils.radToDeg(rig.rootBone.quaternion.angleTo(rig.restTransforms[0].quaternion));
    if (ang > maxSwingDeg) maxSwingDeg = ang;
  }
  assert.ok(maxSwingDeg > 1.5, `Weapon sling should swing visibly during Turn preview, got ${maxSwingDeg}°`);
  assert.ok(maxSwingDeg <= 45, `Weapon sling swing should remain constrained, got ${maxSwingDeg}°`);

  // Verify PreviewMotionDriver cleanly restores character root transform
  driver.clear(root);
  assert.ok(root.position.length() < 1e-6, 'PreviewMotionDriver.clear() restores root position');
  assert.ok(root.quaternion.angleTo(new THREE.Quaternion()) < 1e-6, 'PreviewMotionDriver.clear() restores root rotation');

  // Verify Pause freezes simulation state
  const frozenPos = rig.rootBone.position.clone();
  sim.step(1 / 60, socket, rig, { ...params, paused: true }, colCtx);
  assert.ok(rig.rootBone.position.distanceTo(frozenPos) < 1e-8, 'Paused simulation must not advance bone transforms');
});

// =========================================================================
// TEST 4: BELT WITH DANGLING POUCHES (multiple sibling chains + chain-to-chain collision)
// =========================================================================
test('Scenario 4: Belt with dangling pouches simulates sibling chains with body & chain collision and exports cleanly', async () => {
  const { root, animations, map } = makeCharacterWithClips();
  const belt = makeRiggedEquipmentWithChains('UtilityBelt', [
    { prefix: 'Pouch_L', positions: [new THREE.Vector3(-0.18, -0.06, 0.04), new THREE.Vector3(0, -0.10, 0)] },
    { prefix: 'Pouch_R', positions: [new THREE.Vector3(0.18, -0.06, 0.04), new THREE.Vector3(0, -0.10, 0)] },
    { prefix: 'Pouch_Back', positions: [new THREE.Vector3(0, -0.06, -0.16), new THREE.Vector3(0, -0.10, 0)] },
  ], 0x92400e);

  const rig = buildEquipmentRig(belt, [], { hasExistingSkeleton: true });
  const chains = detectBoneChains(rig);
  assert.ok(chains.chains.length >= 3, `Expected 3 dangling pouch chains, got ${chains.chains.length}`);

  const socket = attachRigToBone(map.hips, rig, new THREE.Vector3(0, -0.02, 0));
  root.updateMatrixWorld(true);
  const bindSnap = snapshotNodeTransforms(root);

  const preset = getEquipmentPresetById('belt-pouches');
  // Test disabling one chain via activeChains
  const activeTwo = chains.chains.slice(0, 2).map((c) => c.id);
  const disabledChainBoneIdx = chains.chains[2].boneIndices[0];
  const enabledChainBoneIdx = chains.chains[0].boneIndices[0];

  const params = {
    ...DEFAULT_MOTION_PARAMS,
    ...preset.params,
    activeChains: activeTwo,
    equipCollision: true,
    quality: 'high',
    substeps: 8,
  };
  const colCtx = {
    bodyColliders: buildCharacterBodyColliders(root),
    equipProbes: buildEquipmentProbes(rig, { boneToChainId: chains.boneToChainId }),
    activeSlot: 'hips',
  };

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();
  const sim = new SecondaryMotionSimulator();
  sim.reset(socket, rig, colCtx);

  let enabledMotion = 0;
  for (let i = 0; i < 90; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, params, colCtx);
    const diff = rig.bones[enabledChainBoneIdx].quaternion.angleTo(rig.restTransforms[enabledChainBoneIdx].quaternion);
    if (diff > enabledMotion) enabledMotion = diff;
  }
  assert.ok(enabledMotion > 0.015, `Active pouch chain should bounce/swing, got ${enabledMotion}`);

  // Disabled chain stays locked near rest
  const disabledDiff = rig.bones[disabledChainBoneIdx].quaternion.angleTo(rig.restTransforms[disabledChainBoneIdx].quaternion);
  assert.ok(disabledDiff < 0.25, `Disabled pouch chain should remain constrained, got ${disabledDiff}`);

  const { arrayBuffer } = await exportCombinedAnimatedGlb({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentRig: rig,
    selectedClips: [animations[0]],
    motionParams: params,
    activeSlot: 'hips',
  });
  const verified = await verifyExportedGlb(arrayBuffer);
  assert.equal(verified.ok, true);
  assert.ok(verified.hasNonZeroEquipMotion, 'Baked belt pouch tracks animate after re-import');
});

// =========================================================================
// TEST 5: SHIELD ON ARM + MULTI-EQUIPMENT INDEPENDENT PHYSICS & PEER COLLISION
// =========================================================================
test('Scenario 5: Shield attached to arm + simultaneous backpack with independent physics & multi-piece GLB export', async () => {
  const { root, animations, map } = makeCharacterWithClips();

  // Piece 1: Arm Shield (rigid, tight damping)
  const shieldScene = makeBoxProp('ArmShield', 0.08, 0.50, 0.36, 0x64748b);
  const shieldRig = buildEquipmentRig(shieldScene, createAutoRigPoints(inspectEquipment(shieldScene).box, 1), {
    hasExistingSkeleton: false,
    rigMode: 'rigid',
  });
  const shieldSocket = attachRigToBone(map.lFore, shieldRig, new THREE.Vector3(0, 0.02, 0.08), 'AB_Equipment_Socket');

  // Piece 2: Rigid Backpack on Spine (unique bone/socket names, independent physics settings)
  const packScene = makeBoxProp('BackPack2', 0.28, 0.36, 0.14, 0xf59e0b);
  const packRig = buildEquipmentRig(packScene, createAutoRigPoints(inspectEquipment(packScene).box, 1), {
    hasExistingSkeleton: false,
    rigMode: 'rigid',
  });
  packRig.container.name = 'AB_Equipment_Rig_2';
  packRig.bones[0].name = 'AB_Equip_P2_Root';
  const packSocket = attachRigToBone(map.spine, packRig, new THREE.Vector3(0, 0.04, -0.18), 'AB_Equipment_Socket_2');

  root.updateMatrixWorld(true);
  const bindSnap = snapshotNodeTransforms(root);

  const shieldParams = { ...DEFAULT_MOTION_PARAMS, ...getEquipmentPresetById('shield').params };
  const packParams = { ...DEFAULT_MOTION_PARAMS, ...getEquipmentPresetById('backpack').params, bounce: 80, strength: 80 };

  const bodyColliders = buildCharacterBodyColliders(root);
  const shieldProbes = buildEquipmentProbes(shieldRig, { pieceId: 'shield' });
  const packProbes = buildEquipmentProbes(packRig, { pieceId: 'pack' });

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();

  const shieldSim = new SecondaryMotionSimulator();
  const packSim = new SecondaryMotionSimulator();
  shieldSim.reset(shieldSocket, shieldRig, { bodyColliders, equipProbes: shieldProbes, activeSlot: 'leftHand' });
  packSim.reset(packSocket, packRig, { bodyColliders, equipProbes: packProbes, activeSlot: 'spine' });

  let shieldMaxAng = 0;
  let packMaxDisp = 0;
  for (let i = 0; i < 100; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    shieldSim.step(1 / 60, shieldSocket, shieldRig, shieldParams, {
      bodyColliders,
      equipProbes: shieldProbes,
      activeSlot: 'leftHand',
      peerEquipProbes: [{ rig: packRig, probes: packProbes, label: 'Backpack' }],
    });
    packSim.step(1 / 60, packSocket, packRig, packParams, {
      bodyColliders,
      equipProbes: packProbes,
      activeSlot: 'spine',
      peerEquipProbes: [{ rig: shieldRig, probes: shieldProbes, label: 'Shield' }],
    });
    const sAng = THREE.MathUtils.radToDeg(shieldRig.rootBone.quaternion.angleTo(shieldRig.restTransforms[0].quaternion));
    const pDisp = packRig.rootBone.position.distanceTo(packRig.restTransforms[0].position);
    if (sAng > shieldMaxAng) shieldMaxAng = sAng;
    if (pDisp > packMaxDisp) packMaxDisp = pDisp;
  }

  assert.ok(shieldMaxAng > 0.3, `Arm shield should show subtle rotational inertia, got ${shieldMaxAng}°`);
  assert.ok(shieldMaxAng <= 18, `Arm shield must stay tightly constrained, got ${shieldMaxAng}°`);
  assert.ok(packMaxDisp > 0.002, `Simultaneous backpack should move independently, got ${packMaxDisp}`);

  // Export multi-piece combined GLB with independent physics settings baked for both pieces
  const { arrayBuffer, stats } = await exportCombinedAnimatedGlb({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentPieces: [
      { id: 'shield', label: 'Shield', socketGroup: shieldSocket, rig: shieldRig, motionParams: shieldParams, activeSlot: 'leftHand' },
      { id: 'pack', label: 'Backpack', socketGroup: packSocket, rig: packRig, motionParams: packParams, activeSlot: 'spine' },
    ],
    selectedClips: [animations[0]],
    motionParams: shieldParams,
  });

  assert.equal(stats.equipmentPieceCount, 2);
  assert.ok(stats.bakedTrackCount >= 4, `Expected baked tracks for both Shield & Backpack, got ${stats.bakedTrackCount}`);

  const verified = await verifyExportedGlb(arrayBuffer);
  assert.equal(verified.ok, true);
  assert.equal(verified.socketCount, 2, 'Both equipment sockets preserved in exported GLB');
  assert.ok(verified.equipBones >= 2, 'Both equipment root bones preserved');
  assert.ok(verified.hasNonZeroEquipMotion, 'Both pieces have live baked animation tracks after re-import');
  assert.ok(EQUIPMENT_PHYSICS_PRESETS.length >= 7, 'All equipment physics presets registered');
});
