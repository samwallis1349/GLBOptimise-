import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SecondaryMotionSimulator } from './physics.js';
import { buildCharacterBodyColliders, buildEquipmentProbes } from './collisions.js';
import { detectBoneChains } from './boneChains.js';
import { loadModelFromArrayBuffer } from './loaders.js';
import { StrapRecorder, playsOnce } from '../../shared/physics/straps/recorder.js';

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
function locateClonedEquipment(exportClone, sourceRig, socketName = 'AB_Equipment_Socket', rigName = 'AB_Equipment_Rig') {
  const socket = exportClone.getObjectByName(socketName);
  const rigContainer = socket?.getObjectByName(rigName) || exportClone.getObjectByName(rigName);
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

function isPhysicsBakeEnabled(motionParams) {
  if (!motionParams) return false;
  if (motionParams.enabled === false) return false;
  if ((motionParams.preset || 'static') === 'static') return false;
  const strength = Number(motionParams.strength) || 0;
  const gravity = Number(motionParams.gravity) || 0;
  const wind = Number(motionParams.windStrength) || 0;
  return strength > 0.5 || wind > 0.5 || (motionParams.preset === 'gravity' && gravity > 0.5);
}

/**
 * Normalizes single-equipment legacy args or multi-equipment pieces array into a unified list.
 */
function normalizeEquipmentInputs({ equipmentRig, motionParams, activeSlot = '', equipmentPieces = null }) {
  if (Array.isArray(equipmentPieces) && equipmentPieces.length > 0) {
    return equipmentPieces
      .filter((p) => p?.rig?.bones?.length)
      .map((p, i) => ({
        id: p.id || `piece_${i}`,
        label: p.label || `Equipment ${i + 1}`,
        socketName: p.socketGroup?.name || p.socketName || 'AB_Equipment_Socket',
        rigName: p.rig.container?.name || p.rigName || 'AB_Equipment_Rig',
        rig: p.rig,
        motionParams: { ...(p.motionParams || motionParams || {}), paused: false },
        activeSlot: p.activeSlot ?? activeSlot,
      }));
  }
  if (!equipmentRig?.bones?.length) return [];
  return [{
    id: 'primary',
    label: 'Equipment',
    socketName: equipmentRig.container?.parent?.name || 'AB_Equipment_Socket',
    rigName: equipmentRig.container?.name || 'AB_Equipment_Rig',
    rig: equipmentRig,
    motionParams: { ...(motionParams || {}), paused: false },
    activeSlot,
  }];
}

/**
 * Bakes secondary equipment motion for one or more attached equipment pieces into a single AnimationClip
 * on `exportClone`. Preserves all original character tracks and appends real position & quaternion
 * keyframe tracks for every animated equipment bone.
 */
export function bakeClipWithSecondaryMotion(
  exportClone,
  clonedEquipsOrSingle,
  clip,
  motionParams,
  baseSnapshot,
  activeSlot = '',
  options = {},
) {
  const originalTracks = clip.tracks.map((tr) => tr.clone());
  const duration = Math.max(0.05, clip.duration || 0);

  // Normalize single clonedEquip vs array of { clonedEquip, motionParams, activeSlot, label, id }
  const entries = Array.isArray(clonedEquipsOrSingle)
    ? clonedEquipsOrSingle
    : (clonedEquipsOrSingle
      ? [{ id: 'primary', label: 'Equipment', clonedEquip: clonedEquipsOrSingle, motionParams, activeSlot }]
      : []);

  const activeEntries = entries.filter(
    (e) => e.clonedEquip?.rig?.bones?.length > 0 && isPhysicsBakeEnabled(e.motionParams),
  );

  const straps = options.straps?.solvers.length ? options.straps : null;
  if (!activeEntries.length && !straps) {
    return {
      clip: new THREE.AnimationClip(clip.name, duration, originalTracks),
      bakedTrackCount: 0,
      fps: Number(options.fps || motionParams?.sampleRate || 30),
    };
  }

  const requestedFps = Number(options.fps || activeEntries[0]?.motionParams?.sampleRate || motionParams?.sampleRate || 30);
  const fps = Math.max(15, Math.min(60, requestedFps));
  const numSteps = Math.max(10, Math.round(duration * fps));
  const dt = duration / numSteps;

  restoreNodeTransforms(baseSnapshot);
  exportClone.updateMatrixWorld(true);

  const bodyColliders = buildCharacterBodyColliders(exportClone);

  // Build per-piece simulators & probes (plus peer probes for equipment-to-equipment collision)
  const simEntries = activeEntries.map((entry) => {
    const chainInfo = detectBoneChains(entry.clonedEquip.rig);
    const probes = buildEquipmentProbes(entry.clonedEquip.rig, {
      boneToChainId: chainInfo.boneToChainId,
      pieceId: entry.id,
    });
    return {
      ...entry,
      sim: new SecondaryMotionSimulator(),
      probes,
    };
  });

  const makeCollisionCtx = (idx) => {
    const self = simEntries[idx];
    const peerEquipProbes = [];
    for (let j = 0; j < simEntries.length; j++) {
      if (j === idx) continue;
      peerEquipProbes.push({
        rig: simEntries[j].clonedEquip.rig,
        probes: simEntries[j].probes,
        label: simEntries[j].label,
      });
    }
    return {
      bodyColliders,
      equipProbes: self.probes,
      activeSlot: self.activeSlot || '',
      peerEquipProbes,
    };
  };

  const mixer = new THREE.AnimationMixer(exportClone);
  const action = mixer.clipAction(clip);
  action.play();

  for (let i = 0; i < simEntries.length; i++) {
    simEntries[i].sim.reset(simEntries[i].clonedEquip.socket, simEntries[i].clonedEquip.rig, makeCollisionCtx(i));
  }

  // Warm-up pass so looping animations enter t=0 at steady-state momentum: 1 full cycle, more if straps have to settle
  const warmUps = straps ? Math.max(2, Math.ceil(2 / duration)) : 1;
  mixer.setTime(0);
  exportClone.updateMatrixWorld(true);
  straps?.reset();
  for (let s = 0; s <= numSteps * warmUps; s++) {
    const t = s <= numSteps ? Math.min(duration, s * dt) : ((s - 1) % numSteps + 1) * dt;
    mixer.setTime(t);
    exportClone.updateMatrixWorld(true);
    if (s > 0) straps?.step(dt);
    for (let i = 0; i < simEntries.length; i++) {
      simEntries[i].sim.step(dt, simEntries[i].clonedEquip.socket, simEntries[i].clonedEquip.rig, simEntries[i].motionParams, makeCollisionCtx(i));
    }
  }

  // A clip that plays once starts from rest instead, with the straps hanging as they would at its first frame
  const once = playsOnce(clip.name);
  if (straps && once) {
    mixer.setTime(0);
    exportClone.updateMatrixWorld(true);
    straps.reset();
    for (let s = 0; s < 90; s++) straps.step(1 / 60);
  }
  const recorder = straps ? new StrapRecorder(straps.solvers) : null;

  // Record pass
  const times = new Float32Array(numSteps + 1);
  const perEntryBuffers = simEntries.map((entry) => {
    const bones = entry.clonedEquip.rig.bones;
    return {
      bones,
      posBuffers: bones.map(() => new Float32Array((numSteps + 1) * 3)),
      quatBuffers: bones.map(() => new Float32Array((numSteps + 1) * 4)),
    };
  });

  for (let s = 0; s <= numSteps; s++) {
    const t = s === numSteps ? duration : s * dt;
    times[s] = t;
    // At exactly its end the mixer is back at the start, which would jerk the straps of a clip that doesn't loop
    mixer.setTime(straps && once && s === numSteps ? duration - 1e-4 : t);
    exportClone.updateMatrixWorld(true);
    if (s > 0) {
      for (let i = 0; i < simEntries.length; i++) {
        simEntries[i].sim.step(dt, simEntries[i].clonedEquip.socket, simEntries[i].clonedEquip.rig, simEntries[i].motionParams, makeCollisionCtx(i));
      }
    }

    if (s > 0) straps?.step(dt);
    else straps?.sync();
    recorder?.capture(t);

    for (let i = 0; i < perEntryBuffers.length; i++) {
      const { bones, posBuffers, quatBuffers } = perEntryBuffers[i];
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
  }

  // Ensure seamless loop closure for cyclic animations (Idle/Walk/Run)
  const isCyclic = !/death|jump|land|attack|hit|fall|stop/i.test(clip.name || '');
  if (isCyclic && numSteps >= 6) {
    const q0 = new THREE.Quaternion();
    const qCur = new THREE.Quaternion();
    for (let i = 0; i < perEntryBuffers.length; i++) {
      const { bones, posBuffers, quatBuffers } = perEntryBuffers[i];
      for (let b = 0; b < bones.length; b++) {
        const pb = posBuffers[b];
        const qb = quatBuffers[b];
        q0.set(qb[0], qb[1], qb[2], qb[3]);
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
  }

  mixer.stopAllAction();

  // Build tracks & deduplicate against original clip track names
  const equipTrackNames = new Set();
  const bakedTracks = [];

  for (let i = 0; i < perEntryBuffers.length; i++) {
    const { bones, posBuffers, quatBuffers } = perEntryBuffers[i];
    const entryParams = simEntries[i].motionParams;
    const isRigidOnly = entryParams?.mode === 'rigid';

    for (let b = 0; b < bones.length; b++) {
      if (isRigidOnly && b > 0) continue;
      const boneName = bones[b].name;
      const posTrackName = `${boneName}.position`;
      const quatTrackName = `${boneName}.quaternion`;
      equipTrackNames.add(posTrackName);
      equipTrackNames.add(quatTrackName);

      // Emit position track on root bone (which translates with bounce/sag/collision)
      if (b === 0) {
        bakedTracks.push(new THREE.VectorKeyframeTrack(posTrackName, times, posBuffers[b]));
      }
      bakedTracks.push(new THREE.QuaternionKeyframeTrack(quatTrackName, times, quatBuffers[b]));
    }
  }

  const strapTracks = recorder ? recorder.finish({ loop: !once }).tracks : [];
  const strapNames = new Set(strapTracks.map((tr) => tr.name));
  const mergedTracks = [
    ...originalTracks.filter((tr) => !equipTrackNames.has(tr.name) && !strapNames.has(tr.name)),
    ...bakedTracks.filter((tr) => !strapNames.has(tr.name)),
    ...strapTracks,
  ];

  return {
    clip: new THREE.AnimationClip(clip.name, duration, mergedTracks),
    bakedTrackCount: mergedTracks.length - originalTracks.filter((tr) => mergedTracks.includes(tr)).length,
    fps,
  };
}

/**
 * Clones the character hierarchy cleanly from bind pose without disturbing the live viewport.
 */
function createCleanBindClone(characterRoot, characterBindSnapshot, equipList, straps = null) {
  const liveSnapshot = snapshotNodeTransforms(characterRoot);

  if (characterBindSnapshot) {
    restoreNodeTransforms(characterBindSnapshot);
  }
  for (const item of equipList) {
    const rig = item.rig;
    if (rig?.bones && rig?.restTransforms) {
      for (let i = 0; i < rig.bones.length; i++) {
        const b = rig.bones[i];
        const r = rig.restTransforms[i];
        if (b && r) {
          b.position.copy(r.position);
          b.quaternion.copy(r.quaternion);
          b.scale.copy(r.scale);
        }
      }
    }
  }
  for (const h of straps?.hangers ?? []) h.relax();
  for (const s of straps?.straps ?? []) s.solver?.relax();
  characterRoot.updateMatrixWorld(true);

  const exportClone = SkeletonUtils.clone(characterRoot);
  exportClone.updateMatrixWorld(true);

  // The straps' bones, anchors and colliders on the copy
  const copyOf = new Map();
  const pairUp = (a, b) => {
    copyOf.set(a, b);
    a.children.forEach((c, i) => pairUp(c, b.children[i]));
  };
  if (straps) pairUp(characterRoot, exportClone);
  const clonedStraps = straps?.moving ? straps.fork(copyOf) : null;

  restoreNodeTransforms(liveSnapshot);
  characterRoot.updateMatrixWorld(true);

  const helpersToRemove = [];
  exportClone.traverse((o) => {
    if (o.userData?.isViewportHelper) helpersToRemove.push(o);
  });
  for (const h of helpersToRemove) h.parent?.remove(h);

  const cloneBaseSnapshot = snapshotNodeTransforms(exportClone);
  const clonedEntries = equipList
    .map((item) => {
      const clonedEquip = locateClonedEquipment(exportClone, item.rig, item.socketName, item.rigName);
      if (!clonedEquip) return null;
      return {
        id: item.id,
        label: item.label,
        clonedEquip,
        motionParams: item.motionParams,
        activeSlot: item.activeSlot,
      };
    })
    .filter(Boolean);

  return { exportClone, cloneBaseSnapshot, clonedEntries, clonedStraps };
}

/**
 * Standalone Animation Baking helper: bakes simulated secondary physics into real
 * THREE.AnimationClip keyframes for live in-viewport preview ("Preview Baked") AND
 * direct GLB export, without modifying original character clips or skeletons.
 */
export async function bakeEquipmentClips({
  characterRoot,
  characterBindSnapshot,
  equipmentRig,
  equipmentPieces = null,
  clips = [],
  motionParams,
  activeSlot = '',
  fps = null,
  straps = null,
  onProgress = null,
}) {
  if (!characterRoot) throw new Error('No character loaded.');
  const equipList = normalizeEquipmentInputs({ equipmentRig, motionParams, activeSlot, equipmentPieces });
  if (!equipList.length && !straps?.moving) throw new Error('No equipment rig loaded to bake.');

  const targetClips = clips.length > 0
    ? clips
    : [new THREE.AnimationClip('Physics_Idle', 2.0, [])];

  onProgress?.('Preparing clean bind pose for baking…');
  const { exportClone, cloneBaseSnapshot, clonedEntries, clonedStraps } = createCleanBindClone(
    characterRoot,
    characterBindSnapshot,
    equipList,
    straps,
  );

  const bakedClipsMap = new Map();
  let totalBakedTracks = 0;
  const effectiveFps = Math.max(15, Math.min(60, Number(fps || motionParams?.sampleRate || 30)));

  for (let i = 0; i < targetClips.length; i++) {
    const clip = targetClips[i];
    onProgress?.(`Baking "${clip.name || `Clip ${i + 1}`}" @ ${effectiveFps}fps (${i + 1}/${targetClips.length})…`);
    await new Promise((r) => setTimeout(r, 0));

    const { clip: bakedClip, bakedTrackCount } = bakeClipWithSecondaryMotion(
      exportClone,
      clonedEntries,
      clip,
      motionParams,
      cloneBaseSnapshot,
      activeSlot,
      { fps: effectiveFps, straps: clonedStraps },
    );

    bakedClipsMap.set(clip.name, {
      clip: bakedClip,
      bakedTrackCount,
      fps: effectiveFps,
      duration: bakedClip.duration,
      bakedAt: Date.now(),
    });
    totalBakedTracks += bakedTrackCount;
  }

  return {
    bakedClipsMap,
    totalBakedTracks,
    clipCount: bakedClipsMap.size,
    fps: effectiveFps,
  };
}

/**
 * Exports one combined, standalone animated GLB containing:
 *  - Character geometry, materials, textures & skeleton
 *  - Equipment geometry, materials, textures & equipment skeleton(s)
 *  - Socket attachment(s) preserved inside the character's bone hierarchy
 *  - Selected original animations with baked secondary equipment motion tracks
 *    (reuses user's pre-baked clips if provided, or bakes fresh on export)
 */
export async function exportCombinedAnimatedGlb({
  characterRoot,
  characterBindSnapshot,
  equipmentRig,
  equipmentPieces = null,
  selectedClips = [],
  prebakedClips = null,
  motionParams,
  activeSlot = '',
  fps = null,
  straps = null,
  onProgress = null,
}) {
  if (!characterRoot) throw new Error('No character loaded.');

  onProgress?.('Preparing bind pose…');
  const equipList = normalizeEquipmentInputs({ equipmentRig, motionParams, activeSlot, equipmentPieces });
  const { exportClone, cloneBaseSnapshot, clonedEntries, clonedStraps } = createCleanBindClone(
    characterRoot,
    characterBindSnapshot,
    equipList,
    straps,
  );

  const bakedClips = [];
  let totalBakedTracks = 0;

  for (let i = 0; i < selectedClips.length; i++) {
    const clip = selectedClips[i];
    const prebaked = prebakedClips instanceof Map ? prebakedClips.get(clip.name) : null;

    if (prebaked?.clip) {
      onProgress?.(`Using pre-baked "${clip.name || `Clip ${i + 1}`}" (${i + 1}/${selectedClips.length})…`);
      bakedClips.push(prebaked.clip.clone());
      totalBakedTracks += Number(prebaked.bakedTrackCount) || 0;
      continue;
    }

    onProgress?.(`Baking "${clip.name || `Clip ${i + 1}`}" (${i + 1}/${selectedClips.length})…`);
    await new Promise((r) => setTimeout(r, 0));

    const { clip: bakedClip, bakedTrackCount } = bakeClipWithSecondaryMotion(
      exportClone,
      clonedEntries,
      clip,
      motionParams,
      cloneBaseSnapshot,
      activeSlot,
      { fps, straps: clonedStraps },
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

  const totalEquipBones = clonedEntries.reduce((acc, e) => acc + (e.clonedEquip?.rig?.bones?.length || 0), 0);

  return {
    arrayBuffer,
    stats: {
      byteLength: arrayBuffer.byteLength,
      clipCount: bakedClips.length,
      bakedTrackCount: totalBakedTracks,
      equipmentBoneCount: totalEquipBones,
      equipmentPieceCount: clonedEntries.length,
    },
  };
}

/**
 * Checks whether a keyframe track has real non-constant animation motion across frames.
 */
function trackHasMotion(track, eps = 1e-4) {
  const vals = track?.values;
  if (!vals || vals.length < 2) return false;
  const stride = track.getValueSize ? track.getValueSize() : 3;
  for (let i = stride; i < vals.length; i++) {
    if (Math.abs(vals[i] - vals[i % stride]) > eps) return true;
  }
  return false;
}

/**
 * Round-trip verification: re-imports the exported GLB ArrayBuffer with GLTFLoader
 * and inspects meshes, materials, skeletons, equipment bones, and baked animation tracks.
 */
export async function verifyExportedGlb(arrayBuffer) {
  const { scene, animations } = await loadModelFromArrayBuffer(arrayBuffer, 'verified-export.glb');
  let meshCount = 0;
  let skinnedMeshCount = 0;
  let totalBones = 0;
  let equipBones = 0;
  let socketCount = 0;
  const materials = new Set();
  const equipBoneNames = new Set();

  scene.traverse((o) => {
    if (o.isMesh) {
      meshCount += 1;
      if (Array.isArray(o.material)) o.material.forEach((m) => m && materials.add(m));
      else if (o.material) materials.add(o.material);
    }
    if (o.isSkinnedMesh) skinnedMeshCount += 1;
    if (/^AB_Equipment_Socket/i.test(o.name || '')) socketCount += 1;

    const isEquipRigNode = /^AB_Equip_/i.test(o.name || '') && !/^AB_Equip_(RigidMeshes|Mesh|Skinned)/i.test(o.name || '');
    if (o.isBone || isEquipRigNode) {
      if (o.isBone) totalBones += 1;
      let inEquip = isEquipRigNode;
      let cur = o.parent;
      while (!inEquip && cur) {
        if (/^AB_Equipment_(Socket|Rig)/i.test(cur.name || '')) inEquip = true;
        cur = cur.parent;
      }
      if (inEquip) {
        equipBones += 1;
        if (o.name) equipBoneNames.add(o.name);
      }
    }
  });

  let equipTrackCount = 0;
  let animatedEquipTrackCount = 0;
  for (const clip of animations) {
    for (const tr of clip.tracks) {
      const nodeName = (tr.name || '').split('.')[0];
      if (/^AB_Equip/i.test(nodeName) || equipBoneNames.has(nodeName)) {
        equipTrackCount += 1;
        if (trackHasMotion(tr)) animatedEquipTrackCount += 1;
      }
    }
  }

  return {
    ok: meshCount > 0 && socketCount > 0,
    meshCount,
    skinnedMeshCount,
    materialCount: materials.size,
    totalBones,
    equipBones,
    socketCount,
    hasEquipSocket: socketCount > 0,
    clipCount: animations.length,
    equipTrackCount,
    animatedEquipTrackCount,
    hasNonZeroEquipMotion: animatedEquipTrackCount > 0,
    scene,
    animations,
  };
}
