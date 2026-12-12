import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SecondaryMotionSimulator } from './physics.js';
import { buildCharacterBodyColliders, buildEquipmentProbes } from './collisions.js';
import { loadModelFromArrayBuffer } from './loaders.js';

/**
 * Captures every node's local position/quaternion/scale under `root` so bind/rest
 * pose can be restored cleanly without drift before cloning or exporting.
 */
export function snapshotNodeTransforms(root) {
  const map = new Map();
  root.traverse((o) => {
    map.set(o, {
      position: o.position.clone(),
      quaternion: o.quaternion.clone(),
      scale: o.scale.clone(),
    });
  });
  return map;
}

export function restoreNodeTransforms(snapshot) {
  if (!snapshot) return;
  for (const [obj, t] of snapshot.entries()) {
    obj.position.copy(t.position);
    obj.quaternion.copy(t.quaternion);
    obj.scale.copy(t.scale);
  }
}

/**
 * Finds the cloned equipment socket & bone list inside a SkeletonUtils.clone() of the character.
 */
function locateClonedEquipment(exportClone, sourceRig) {
  const socket = exportClone.getObjectByName('AB_Equipment_Socket');
  const rigContainer = exportClone.getObjectByName('AB_Equipment_Rig');
  if (!socket || !rigContainer || !sourceRig?.bones?.length) return null;

  const bones = [];
  const restTransforms = [];
  const boneDepths = [];

  for (let i = 0; i < sourceRig.bones.length; i++) {
    const srcBone = sourceRig.bones[i];
    const clonedBone = rigContainer.getObjectByName(srcBone.name);
    if (clonedBone) {
      bones.push(clonedBone);
      restTransforms.push({
        position: sourceRig.restTransforms[i].position.clone(),
        quaternion: sourceRig.restTransforms[i].quaternion.clone(),
        scale: sourceRig.restTransforms[i].scale.clone(),
      });
      boneDepths.push(sourceRig.boneDepths?.[i] ?? 0);
    }
  }

  return {
    socket,
    rig: {
      container: rigContainer,
      rootBone: bones[0] || null,
      bones,
      boneDepths,
      restTransforms,
    },
  };
}

/**
 * Bakes secondary equipment motion into a single AnimationClip on `exportClone`.
 * Preserves all original character tracks and appends baked position & quaternion
 * keyframe tracks for every animated equipment bone.
 */
function bakeClipWithSecondaryMotion(exportClone, clonedEquip, clip, motionParams, baseSnapshot, activeSlot = '') {
  const originalTracks = clip.tracks.map((tr) => tr.clone());
  const duration = Math.max(0.05, clip.duration || 0);

  const shouldBakePhysics = clonedEquip
    && clonedEquip.rig.bones.length > 0
    && motionParams.preset !== 'static'
    && ((Number(motionParams.strength) || 0) > 0.5 || (motionParams.preset === 'gravity' && (Number(motionParams.gravity) || 0) > 0.5));

  if (!shouldBakePhysics) {
    return {
      clip: new THREE.AnimationClip(clip.name, duration, originalTracks),
      bakedTrackCount: 0,
    };
  }

  const fps = Math.max(15, Math.min(60, Number(motionParams.sampleRate) || 30));
  const numSteps = Math.max(10, Math.round(duration * fps));
  const dt = duration / numSteps;

  restoreNodeTransforms(baseSnapshot);
  exportClone.updateMatrixWorld(true);

  const cloneCollisionCtx = {
    bodyColliders: buildCharacterBodyColliders(exportClone),
    equipProbes: buildEquipmentProbes(clonedEquip.rig),
    activeSlot,
  };

  const mixer = new THREE.AnimationMixer(exportClone);
  const action = mixer.clipAction(clip);
  action.play();

  const sim = new SecondaryMotionSimulator();
  sim.reset(clonedEquip.socket, clonedEquip.rig, cloneCollisionCtx);

  // Warm-up pass (1 full cycle) so looping animations enter t=0 at steady-state momentum
  for (let s = 0; s <= numSteps; s++) {
    const t = Math.min(duration, s * dt);
    mixer.setTime(t);
    exportClone.updateMatrixWorld(true);
    sim.step(dt, clonedEquip.socket, clonedEquip.rig, motionParams, cloneCollisionCtx);
  }

  // Record pass
  const bones = clonedEquip.rig.bones;
  const times = new Float32Array(numSteps + 1);
  const posBuffers = bones.map(() => new Float32Array((numSteps + 1) * 3));
  const quatBuffers = bones.map(() => new Float32Array((numSteps + 1) * 4));

  for (let s = 0; s <= numSteps; s++) {
    const t = s === numSteps ? duration : s * dt;
    times[s] = t;
    mixer.setTime(t);
    exportClone.updateMatrixWorld(true);
    if (s > 0) {
      sim.step(dt, clonedEquip.socket, clonedEquip.rig, motionParams, cloneCollisionCtx);
    }

    for (let b = 0; b < bones.length; b++) {
      const bone = bones[b];
      const pb = posBuffers[b];
      const qb = quatBuffers[b];
      pb[s * 3] = bone.position.x;
      pb[s * 3 + 1] = bone.position.y;
      pb[s * 3 + 2] = bone.position.z;

      qb[s * 4] = bone.quaternion.x;
      qb[s * 4 + 1] = bone.quaternion.y;
      qb[s * 4 + 2] = bone.quaternion.z;
      qb[s * 4 + 3] = bone.quaternion.w;
    }
  }

  // Ensure seamless loop closure for cyclic animations (Idle/Walk/Run)
  const isCyclic = !/death|jump|land|attack|hit|fall/i.test(clip.name || '');
  if (isCyclic && numSteps >= 6) {
    const q0 = new THREE.Quaternion();
    const qCur = new THREE.Quaternion();
    for (let b = 0; b < bones.length; b++) {
      const pb = posBuffers[b];
      const qb = quatBuffers[b];
      q0.set(qb[0], qb[1], qb[2], qb[3]);
      // Blend last 2 frames smoothly toward frame 0
      for (const tailIdx of [numSteps - 1, numSteps]) {
        const alpha = tailIdx === numSteps ? 1.0 : 0.45;
        pb[tailIdx * 3] = THREE.MathUtils.lerp(pb[tailIdx * 3], pb[0], alpha);
        pb[tailIdx * 3 + 1] = THREE.MathUtils.lerp(pb[tailIdx * 3 + 1], pb[1], alpha);
        pb[tailIdx * 3 + 2] = THREE.MathUtils.lerp(pb[tailIdx * 3 + 2], pb[2], alpha);

        qCur.set(qb[tailIdx * 4], qb[tailIdx * 4 + 1], qb[tailIdx * 4 + 2], qb[tailIdx * 4 + 3]);
        qCur.slerp(q0, alpha);
        qb[tailIdx * 4] = qCur.x;
        qb[tailIdx * 4 + 1] = qCur.y;
        qb[tailIdx * 4 + 2] = qCur.z;
        qb[tailIdx * 4 + 3] = qCur.w;
      }
    }
  }

  mixer.stopAllAction();

  // Build tracks & deduplicate against original clip track names
  const equipTrackNames = new Set();
  const bakedTracks = [];

  for (let b = 0; b < bones.length; b++) {
    const boneName = bones[b].name;
    const posTrackName = `${boneName}.position`;
    const quatTrackName = `${boneName}.quaternion`;
    equipTrackNames.add(posTrackName);
    equipTrackNames.add(quatTrackName);

    // Only emit position track on root bone (or any bone that translates)
    if (b === 0) {
      bakedTracks.push(new THREE.VectorKeyframeTrack(posTrackName, times, posBuffers[b]));
    }
    bakedTracks.push(new THREE.QuaternionKeyframeTrack(quatTrackName, times, quatBuffers[b]));
  }

  const mergedTracks = [
    ...originalTracks.filter((tr) => !equipTrackNames.has(tr.name)),
    ...bakedTracks,
  ];

  return {
    clip: new THREE.AnimationClip(clip.name, duration, mergedTracks),
    bakedTrackCount: bakedTracks.length,
  };
}

/**
 * Exports one combined, standalone animated GLB containing:
 *  - Character geometry, materials, textures & skeleton
 *  - Equipment geometry, materials, textures & equipment skeleton
 *  - Socket attachment preserved inside the character's bone hierarchy
 *  - Selected original animations with baked secondary equipment motion tracks
 */
export async function exportCombinedAnimatedGlb({
  characterRoot,
  characterBindSnapshot,
  equipmentRig,
  selectedClips = [],
  motionParams,
  activeSlot = '',
  onProgress = null,
}) {
  if (!characterRoot) throw new Error('No character loaded.');

  onProgress?.('Preparing bind pose…');

  // Snapshot current live pose so we restore seamlessly after cloning
  const liveSnapshot = snapshotNodeTransforms(characterRoot);

  // Restore clean bind pose + equipment rest pose for cloning
  if (characterBindSnapshot) {
    restoreNodeTransforms(characterBindSnapshot);
  }
  if (equipmentRig?.bones && equipmentRig?.restTransforms) {
    for (let i = 0; i < equipmentRig.bones.length; i++) {
      const b = equipmentRig.bones[i];
      const r = equipmentRig.restTransforms[i];
      if (b && r) {
        b.position.copy(r.position);
        b.quaternion.copy(r.quaternion);
        b.scale.copy(r.scale);
      }
    }
  }
  characterRoot.updateMatrixWorld(true);

  // Clone entire combined hierarchy (including both character & equipment SkinnedMeshes/Skeletons)
  const exportClone = SkeletonUtils.clone(characterRoot);
  exportClone.updateMatrixWorld(true);

  // Immediately restore live scene so viewport never flickers
  restoreNodeTransforms(liveSnapshot);
  characterRoot.updateMatrixWorld(true);

  // Remove any viewport helper/overlay nodes that shouldn't be exported
  const helpersToRemove = [];
  exportClone.traverse((o) => {
    if (o.userData?.isViewportHelper) helpersToRemove.push(o);
  });
  for (const h of helpersToRemove) h.parent?.remove(h);

  const cloneBaseSnapshot = snapshotNodeTransforms(exportClone);
  const clonedEquip = locateClonedEquipment(exportClone, equipmentRig);

  const bakedClips = [];
  let totalBakedTracks = 0;

  for (let i = 0; i < selectedClips.length; i++) {
    const clip = selectedClips[i];
    onProgress?.(`Baking "${clip.name || `Clip ${i + 1}`}" (${i + 1}/${selectedClips.length})…`);
    // Yield a frame so UI progress stays responsive
    await new Promise((r) => setTimeout(r, 0));

    const { clip: bakedClip, bakedTrackCount } = bakeClipWithSecondaryMotion(
      exportClone,
      clonedEquip,
      clip,
      motionParams,
      cloneBaseSnapshot,
      activeSlot,
    );
    bakedClips.push(bakedClip);
    totalBakedTracks += bakedTrackCount;
  }

  // Restore clean bind/rest pose on exportClone before serialization
  restoreNodeTransforms(cloneBaseSnapshot);
  exportClone.updateMatrixWorld(true);

  onProgress?.('Serializing combined GLB…');
  const exporter = new GLTFExporter();
  const arrayBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      exportClone,
      (result) => {
        if (result instanceof ArrayBuffer) resolve(result);
        else reject(new Error('GLTFExporter did not return binary GLB output.'));
      },
      (err) => reject(err instanceof Error ? err : new Error('GLB export failed.')),
      {
        binary: true,
        animations: bakedClips,
        onlyVisible: true,
      },
    );
  });

  return {
    arrayBuffer,
    stats: {
      byteLength: arrayBuffer.byteLength,
      clipCount: bakedClips.length,
      bakedTrackCount: totalBakedTracks,
      equipmentBoneCount: clonedEquip?.rig?.bones?.length ?? 0,
    },
  };
}

/**
 * Round-trip verification: re-imports the exported GLB ArrayBuffer with GLTFLoader
 * and inspects meshes, skeletons, equipment bones, and baked animation tracks.
 */
export async function verifyExportedGlb(arrayBuffer) {
  const { scene, animations } = await loadModelFromArrayBuffer(arrayBuffer, 'verified-export.glb');
  let meshCount = 0;
  let skinnedMeshCount = 0;
  let totalBones = 0;
  let equipBones = 0;
  let hasEquipSocket = false;

  scene.traverse((o) => {
    if (o.isMesh) meshCount += 1;
    if (o.isSkinnedMesh) skinnedMeshCount += 1;
    if (o.isBone) {
      totalBones += 1;
      if (/^AB_Equip/i.test(o.name || '')) equipBones += 1;
    }
    if (o.name === 'AB_Equipment_Socket') hasEquipSocket = true;
  });

  let equipTrackCount = 0;
  for (const clip of animations) {
    for (const tr of clip.tracks) {
      if (/^AB_Equip/i.test(tr.name || '')) equipTrackCount += 1;
    }
  }

  return {
    ok: meshCount > 0 && hasEquipSocket,
    meshCount,
    skinnedMeshCount,
    totalBones,
    equipBones,
    hasEquipSocket,
    clipCount: animations.length,
    equipTrackCount,
    scene,
    animations,
  };
}
