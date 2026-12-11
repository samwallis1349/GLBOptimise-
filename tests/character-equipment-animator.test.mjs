import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  ATTACHMENT_SLOTS,
  HAND_ORIENTATION_PRESETS,
  computeHandPresetTransform,
  defaultAttachmentTransform,
  inspectCharacter,
  inspectEquipment,
} from '../src/tools/character-equipment-animator/loaders.js';
import {
  buildEquipmentRig,
  createAutoRigPoints,
  validateRigWeights,
} from '../src/tools/character-equipment-animator/rigger.js';
import {
  DEFAULT_MOTION_PARAMS,
  SecondaryMotionSimulator,
} from '../src/tools/character-equipment-animator/physics.js';
import {
  exportCombinedAnimatedGlb,
  snapshotNodeTransforms,
} from '../src/tools/character-equipment-animator/exporter.js';

function makeSyntheticCharacter() {
  const root = new THREE.Group();
  root.name = 'HeroRoot';

  const hips = new THREE.Bone(); hips.name = 'Hips'; hips.position.set(0, 0.95, 0);
  const spine = new THREE.Bone(); spine.name = 'Spine'; spine.position.set(0, 0.18, 0);
  const chest = new THREE.Bone(); chest.name = 'Chest'; chest.position.set(0, 0.22, 0);
  const head = new THREE.Bone(); head.name = 'Head'; head.position.set(0, 0.24, 0);
  const lShoulder = new THREE.Bone(); lShoulder.name = 'LeftShoulder'; lShoulder.position.set(0.14, 0.16, 0);
  const lHand = new THREE.Bone(); lHand.name = 'LeftHand'; lHand.position.set(0.35, -0.30, 0);
  const rShoulder = new THREE.Bone(); rShoulder.name = 'RightShoulder'; rShoulder.position.set(-0.14, 0.16, 0);
  const rHand = new THREE.Bone(); rHand.name = 'RightHand'; rHand.position.set(-0.35, -0.30, 0);

  hips.add(spine);
  spine.add(chest);
  chest.add(head, lShoulder, rShoulder);
  lShoulder.add(lHand);
  rShoulder.add(rHand);
  root.add(hips);

  const geo = new THREE.BoxGeometry(0.4, 1.7, 0.25, 2, 6, 2);
  geo.translate(0, 0.85, 0);
  const vCount = geo.attributes.position.count;
  const idx = new Uint16Array(vCount * 4);
  const w = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) {
    idx[i * 4] = 1; // Spine
    w[i * 4] = 1.0;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));

  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x4488cc }));
  skinned.name = 'HeroBody';
  root.add(skinned);
  root.updateMatrixWorld(true);

  const bones = [hips, spine, chest, head, lShoulder, lHand, rShoulder, rHand];
  const skeleton = new THREE.Skeleton(bones);
  skinned.bind(skeleton);

  // Create a lively Run animation clip with vertical bounce and torso twist
  const times = [0, 0.25, 0.5, 0.75, 1.0];
  const hipPosTrack = new THREE.VectorKeyframeTrack('Hips.position', times, [
    0, 0.95, 0,
    0, 1.06, 0.04,
    0, 0.92, 0,
    0, 1.06, -0.04,
    0, 0.95, 0,
  ]);
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.18, 0.06));
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, -0.18, -0.06));
  const spineRotTrack = new THREE.QuaternionKeyframeTrack('Spine.quaternion', times, [
    q0.x, q0.y, q0.z, q0.w,
    q1.x, q1.y, q1.z, q1.w,
    q0.x, q0.y, q0.z, q0.w,
    q1.x, q1.y, q1.z, q1.w,
    q0.x, q0.y, q0.z, q0.w,
  ]);
  const runClip = new THREE.AnimationClip('Run', 1.0, [hipPosTrack, spineRotTrack]);

  return { root, animations: [runClip], bones };
}

function makeUnriggedBackpack() {
  const grp = new THREE.Group();
  grp.name = 'BackpackScene';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.18, 4, 6, 3),
    new THREE.MeshStandardMaterial({ color: 0xee7722 }),
  );
  body.name = 'BackpackMain';
  grp.add(body);
  grp.updateMatrixWorld(true);
  return grp;
}

test('character inspection detects all 8 humanoid attachment slots and real clips', () => {
  const { root, animations } = makeSyntheticCharacter();
  const info = inspectCharacter(root, animations);
  assert.equal(info.hasSkeleton, true);
  assert.equal(info.boneCount, 8);
  assert.equal(info.clipEntries.length, 1);
  assert.equal(info.clipEntries[0].category, 'run');

  for (const slot of ATTACHMENT_SLOTS) {
    assert.ok(info.slotBones[slot.id], `Slot ${slot.id} should map to a bone`);
  }
  assert.equal(info.slotBones.spine.name, 'Spine');
  assert.equal(info.slotBones.head.name, 'Head');
  assert.equal(info.slotBones.rightHand.name, 'RightHand');

  const t = defaultAttachmentTransform('spine', info.height, inspectEquipment(makeUnriggedBackpack()), info.slotBones.spine);
  assert.ok(Number.isFinite(t.scale) && t.scale > 0);

  // Verify Place in Hand orientation presets map cleanly to leftHand / rightHand / spine
  assert.ok(HAND_ORIENTATION_PRESETS.length >= 6);
  const rh = computeHandPresetTransform('right-upright', info, inspectEquipment(makeUnriggedBackpack()));
  assert.equal(rh.slot, 'rightHand');
  assert.equal(rh.transform.rotX, 90);
  const lh = computeHandPresetTransform('left-shield', info, inspectEquipment(makeUnriggedBackpack()));
  assert.equal(lh.slot, 'leftHand');
  assert.equal(lh.transform.rotY, 90);
});

test('auto-rigging builds flexible 5-bone SkinnedMesh with valid normalized weights', () => {
  const bp = makeUnriggedBackpack();
  const eqInfo = inspectEquipment(bp);
  assert.equal(eqInfo.hasExistingSkeleton, false);

  const pts = createAutoRigPoints(eqInfo.box, 5);
  assert.equal(pts.length, 5);

  const rig = buildEquipmentRig(bp, pts, { hasExistingSkeleton: false, rigMode: 'auto' });
  assert.equal(rig.mode, 'flexible');
  assert.equal(rig.bones.length, 5);
  assert.equal(rig.skinnedCount, 1);
  assert.equal(rig.rootBone.name, 'AB_Equip_Root');

  const weightCheck = validateRigWeights(rig.container);
  assert.equal(weightCheck.ok, true, `Expected valid weights, got ${weightCheck.invalid} invalid`);
  assert.ok(weightCheck.vertices > 20);
});

test('rigid mode attaches unrigged equipment without skin deformation', () => {
  const bp = makeUnriggedBackpack();
  const eqInfo = inspectEquipment(bp);
  const pts = createAutoRigPoints(eqInfo.box, 1);

  const rig = buildEquipmentRig(bp, pts, { hasExistingSkeleton: false, rigMode: 'auto' });
  assert.equal(rig.mode, 'rigid');
  assert.equal(rig.bones.length, 1);
  assert.equal(rig.skinnedCount, 0);
  assert.equal(rig.meshCount, 1);
});

test('secondary motion simulator stays locked in Static and oscillates boundedly in Bounce/Sway without drifting', () => {
  const { root, animations } = makeSyntheticCharacter();
  const info = inspectCharacter(root, animations);
  const bp = makeUnriggedBackpack();
  const pts = createAutoRigPoints(inspectEquipment(bp).box, 5);
  const rig = buildEquipmentRig(bp, pts, { hasExistingSkeleton: false, rigMode: 'flexible' });

  const socket = new THREE.Group();
  socket.name = 'AB_Equipment_Socket';
  socket.position.set(0, 0.05, -0.15);
  socket.add(rig.container);
  info.slotBones.spine.add(socket);

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(animations[0]).play();
  const sim = new SecondaryMotionSimulator();

  // Static preset: zero deviation from rest pose
  sim.reset(socket, rig);
  for (let i = 0; i < 30; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, { ...DEFAULT_MOTION_PARAMS, preset: 'static' });
  }
  assert.ok(rig.rootBone.position.distanceTo(rig.restTransforms[0].position) < 1e-6);

  // Bounce preset: visibly moves while staying tightly bounded (zero drift)
  sim.reset(socket, rig);
  let maxDisp = 0;
  let maxRotDiff = 0;
  for (let i = 0; i < 120; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, { ...DEFAULT_MOTION_PARAMS, preset: 'bounce', strength: 85, bounce: 80, sway: 60 });
    const disp = rig.rootBone.position.distanceTo(rig.restTransforms[0].position);
    const rotDiff = rig.rootBone.quaternion.angleTo(rig.restTransforms[0].quaternion);
    if (disp > maxDisp) maxDisp = disp;
    if (rotDiff > maxRotDiff) maxRotDiff = rotDiff;
  }
  assert.ok(maxDisp > 0.001, `Expected visible bounce displacement, got ${maxDisp}`);
  assert.ok(maxDisp < 0.15, `Bounce displacement must stay bounded (no drift), got ${maxDisp}`);
  assert.ok(maxRotDiff > 0.01, `Expected visible sway rotation, got ${maxRotDiff}`);
  assert.ok(maxRotDiff < 0.75, `Rotation must stay clamped (no detach/explode), got ${maxRotDiff}`);

  // Overdrive ("Go Too Far") mode: produces dramatically bigger extreme motion while remaining finite
  sim.reset(socket, rig);
  let odMaxDisp = 0;
  let odMaxRot = 0;
  for (let i = 0; i < 120; i++) {
    mixer.update(1 / 60);
    root.updateMatrixWorld(true);
    sim.step(1 / 60, socket, rig, {
      ...DEFAULT_MOTION_PARAMS,
      preset: 'bounce',
      overdrive: true,
      unclamped: true,
      strength: 350,
      bounce: 320,
      sway: 300,
      stiffness: 7,
      damping: 0.06,
      chainFlex: 4.5,
      maxAngleDeg: 140,
    });
    const p = rig.rootBone.position;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), 'Overdrive position must stay finite');
    const disp = p.distanceTo(rig.restTransforms[0].position);
    const rotDiff = rig.rootBone.quaternion.angleTo(rig.restTransforms[0].quaternion);
    if (disp > odMaxDisp) odMaxDisp = disp;
    if (rotDiff > odMaxRot) odMaxRot = rotDiff;
  }
  assert.ok(odMaxDisp > maxDisp * 1.5, `Expected Overdrive bounce (${odMaxDisp}) to exceed normal (${maxDisp})`);
  assert.ok(odMaxRot > maxRotDiff * 1.3, `Expected Overdrive sway (${odMaxRot}) to exceed normal (${maxRotDiff})`);
});

test('exportCombinedAnimatedGlb bakes secondary motion tracks into a valid binary GLB', async () => {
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

  const { root, animations } = makeSyntheticCharacter();
  const info = inspectCharacter(root, animations);
  const bp = makeUnriggedBackpack();
  const pts = createAutoRigPoints(inspectEquipment(bp).box, 5);
  const rig = buildEquipmentRig(bp, pts, { hasExistingSkeleton: false, rigMode: 'flexible' });

  const socket = new THREE.Group();
  socket.name = 'AB_Equipment_Socket';
  socket.position.set(0, 0.05, -0.15);
  socket.add(rig.container);
  info.slotBones.spine.add(socket);
  root.updateMatrixWorld(true);

  const bindSnap = snapshotNodeTransforms(root);
  const { arrayBuffer, stats } = await exportCombinedAnimatedGlb({
    characterRoot: root,
    characterBindSnapshot: bindSnap,
    equipmentRig: rig,
    selectedClips: animations,
    motionParams: { ...DEFAULT_MOTION_PARAMS, preset: 'bounce', strength: 75, bounce: 70, sway: 55, sampleRate: 30 },
  });

  assert.ok(arrayBuffer instanceof ArrayBuffer);
  assert.ok(arrayBuffer.byteLength > 2000, 'GLB should contain full geometry, rigs & animations');
  assert.equal(stats.clipCount, 1);
  assert.equal(stats.equipmentBoneCount, 5);
  assert.ok(stats.bakedTrackCount >= 6, `Expected root pos + 5 bone quat tracks (>=6), got ${stats.bakedTrackCount}`);

  // Check valid GLB magic header ('glTF')
  const magic = new TextDecoder().decode(new Uint8Array(arrayBuffer, 0, 4));
  assert.equal(magic, 'glTF');

  // Parse the GLB JSON chunk directly to verify preserved nodes, skins, and baked equipment animation channels
  const dv = new DataView(arrayBuffer);
  const jsonLen = dv.getUint32(12, true);
  const jsonStr = new TextDecoder().decode(new Uint8Array(arrayBuffer, 20, jsonLen));
  const gltf = JSON.parse(jsonStr);

  assert.ok(gltf.meshes.length >= 2, 'Combined GLB should retain both character and equipment meshes');
  assert.ok(gltf.skins.length >= 2, 'Combined GLB should retain both character and equipment skeletons');
  assert.ok(gltf.nodes.some((n) => n.name === 'AB_Equipment_Socket'), 'Equipment socket node preserved');
  assert.ok(gltf.nodes.some((n) => n.name === 'AB_Equip_Root'), 'Equipment root bone preserved');
  assert.equal(gltf.animations.length, 1);
  assert.ok(gltf.animations[0].channels.length >= 8, 'Original character channels + baked equipment channels preserved');
});
