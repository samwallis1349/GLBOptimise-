import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { exportModel, prepareExportRoot } from '../../convert-files/processing/exportModel.js';
import { ARRANGER_CONFIG } from '../config.js';
import { measureAnimationStride } from './walkTravel.js';
import { buildCharacterSceneClip } from './sceneTimeline.js';

/**
 * Builds an export root from scene instances and writes it out.
 *
 * Each instance is cloned (sharing geometry/materials, so this is cheap) with
 * its wrapper transform intact, which is what makes the reopened file match
 * the viewport arrangement. Animation tracks are rewritten to target the
 * cloned node's uuid — PropertyBinding.findNode matches uuids too — so two
 * copies of the same character each keep their own clips instead of every
 * clip resolving to the first "mixamorigHips" in the file.
 *
 * When multiple characters are animated (or any character uses Start Delay,
 * Walk Path, Chained Steps, or Hold Pose), a unified `Scene_Animation` clip is
 * baked first so opening the exported GLB in any viewer plays the whole scene
 * together in exact sync!
 */

function bindClipsTo(root, clips, prefix) {
  const byName = new Map();
  root.traverse((node) => { if (!byName.has(node.name)) byName.set(node.name, node); });
  return clips.map((clip) => {
    const tracks = [];
    for (const track of clip.tracks) {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      const node = byName.get(parsed.nodeName);
      if (!node) continue;
      const copy = track.clone();
      if (track.name.startsWith(parsed.nodeName)) copy.name = node.uuid + track.name.slice(parsed.nodeName.length);
      tracks.push(copy);
    }
    return new THREE.AnimationClip(prefix ? `${prefix}|${clip.name}` : clip.name, clip.duration, tracks);
  }).filter((clip) => clip.tracks.length);
}

function buildRoot(instances, { ground, sceneName, prefixClips }) {
  const root = new THREE.Group();
  const staged = [];
  let textureCount = 0;

  // Pass 1: clone every instance at its placed anchor transform and bind raw clips
  for (const instance of instances) {
    const copy = cloneSkinned(instance.object);
    if (instance.walkAnchor) {
      copy.position.copy(instance.walkAnchor.position);
      copy.quaternion.copy(instance.walkAnchor.quaternion);
    }
    copy.name = instance.name;
    copy.visible = true;
    copy.userData = { assetbenchSource: instance.source.filename };
    root.add(copy);

    const bound = bindClipsTo(copy, instance.source.clips, prefixClips ? instance.name : '');
    const activeIdx = Math.min(instance.clipIndex || 0, Math.max(0, bound.length - 1));
    const strideInfo = bound.length ? measureAnimationStride(copy, bound[activeIdx]) : null;
    const pre = bound.length
      ? buildCharacterSceneClip({
          clips: bound,
          primaryClipIndex: activeIdx,
          walk: instance.walk,
          sceneAnim: instance.sceneAnim,
          wrapperTargetName: copy.uuid,
          anchorPos: copy.position,
          anchorQuat: copy.quaternion,
          strideInfo,
          clipName: bound[activeIdx]?.name,
        })
      : null;

    staged.push({ instance, copy, bound, activeIdx, strideInfo, naturalEnd: pre?.naturalEnd || 0 });

    copy.traverse((node) => {
      for (const material of [node.material].flat().filter(Boolean)) {
        for (const value of Object.values(material)) if (value?.isTexture) textureCount += 1;
      }
    });
  }

  // Pass 2: compile each character's synced timeline padded to total scene duration
  const animatedCount = staged.filter((s) => s.bound.length).length;
  const sceneDuration = Math.max(0, ...staged.map((s) => s.naturalEnd));
  const clips = [];
  const masterTracks = [];
  let needsMasterClip = animatedCount > 1;

  for (const item of staged) {
    if (!item.bound.length) continue;
    const { instance, copy, bound, activeIdx, strideInfo } = item;
    const built = buildCharacterSceneClip({
      clips: bound,
      primaryClipIndex: activeIdx,
      walk: instance.walk,
      sceneAnim: instance.sceneAnim,
      wrapperTargetName: copy.uuid,
      anchorPos: copy.position,
      anchorQuat: copy.quaternion,
      strideInfo,
      padToDuration: animatedCount > 1 ? sceneDuration : 0,
      clipName: bound[activeIdx]?.name,
    });
    if (built?.clip) {
      bound[activeIdx] = built.clip;
      for (const tr of built.clip.tracks) masterTracks.push(tr.clone());
      if (
        (instance.sceneAnim?.startDelay || 0) > 0 ||
        (instance.sceneAnim?.steps?.length || 0) > 0 ||
        (instance.walk?.mode && instance.walk.mode !== 'off')
      ) {
        needsMasterClip = true;
      }
    }
    clips.push(...bound);
  }

  // Put the unified Scene_Animation clip FIRST so any 3D viewer plays all characters together immediately!
  if (needsMasterClip && masterTracks.length && sceneDuration > 0) {
    const masterClip = new THREE.AnimationClip('Scene_Animation', sceneDuration, masterTracks);
    clips.unshift(masterClip);
  }

  if (ground) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ground.size, ground.size), ground.material.clone());
    mesh.name = 'Ground';
    mesh.rotation.x = -Math.PI / 2;
    root.add(mesh);
  }
  prepareExportRoot(root, sceneName);
  return { root, clips, textureCount };
}

function safeBase(name) {
  return (name || 'scene').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'scene';
}

/**
 * @param {object[]} instances scene instances ({ object, name, source })
 * @param {{ format: 'glb'|'gltf'|'obj'|'fbx', ground?: { size: number, material: THREE.Material }, name: string, prefixClips?: boolean }} options
 * @returns {Promise<{ blob: Blob, filename: string, lost: string[] }>}
 */
export async function exportInstances(instances, { format, ground, name, prefixClips = false }) {
  const base = safeBase(name);
  const { root, clips, textureCount } = buildRoot(instances, { ground, sceneName: base, prefixClips });
  try {
    if (format === 'glb') {
      const buffer = await new GLTFExporter().parseAsync(root, {
        binary: true,
        animations: clips,
        onlyVisible: true,
        embedImages: true,
        maxTextureSize: ARRANGER_CONFIG.maxExportTextureSize,
      });
      return { blob: new Blob([buffer], { type: 'model/gltf-binary' }), filename: `${base}.glb`, lost: [] };
    }
    if (format === 'fbx') {
      // FBX via the GLB the builder would export (shared/fbx): meshes, textures, rigs and clips.
      const buffer = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips, onlyVisible: true, embedImages: true, maxTextureSize: ARRANGER_CONFIG.maxExportTextureSize });
      const { glbBytesToFbx } = await import('../../../shared/fbx/glbBytesToFbx.js');
      const { bytes, notes } = await glbBytesToFbx(buffer);
      const lost = notes.some((n) => /Morph/.test(n)) ? ['morph targets'] : [];
      return { blob: new Blob([bytes], { type: 'application/octet-stream' }), filename: `${base}.fbx`, lost };
    }
    return await exportModel(root, { format, base, clips, textureCount });
  } finally {
    root.traverse((node) => {
      if (node.name === 'Ground' && node.isMesh) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
  }
}
