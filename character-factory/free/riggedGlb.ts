import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ANIMATION_LIBRARY, applyAnimationAtPhase, resetCharacterPose } from '../src/factory/animation/animationEngine';
import type { RiggedCharacterHandle } from '../src/factory/generation/characterBuilder';
import type { AnimationName } from '../src/factory/types';

/**
 * A quick character as a proper game file: the jointed parts become skinned meshes (one per material) on a real bone
 * skeleton, and each animation is baked to a clip.
 */
export async function exportQuickCharacter(handle: RiggedCharacterHandle, name: string, animations: AnimationName[]): Promise<ArrayBuffer> {
  resetCharacterPose(handle);
  handle.root.updateMatrixWorld(true);

  const bones: THREE.Bone[] = [];
  const joints: THREE.Object3D[] = []; // the source object of each bone, same order
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const visit = (object: THREE.Object3D, bone: THREE.Bone | null) => {
    if (object === handle.skeletonHelper || object.userData?.isSkeletonMarker) return;
    const mesh = object as THREE.Mesh;
    let own = bone;
    if (!mesh.isMesh) {
      own = new THREE.Bone();
      own.name = object === handle.root ? 'Root' : object.name;
      own.position.copy(object.position); own.quaternion.copy(object.quaternion); own.scale.copy(object.scale);
      bone?.add(own);
      bones.push(own); joints.push(object);
    } else if (bone) {
      const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      const geometry = new THREE.BufferGeometry();
      for (const key of ['position', 'normal', 'uv']) geometry.setAttribute(key, source.getAttribute(key));
      geometry.applyMatrix4(mesh.matrixWorld);
      const count = geometry.getAttribute('position').count, index = bones.indexOf(bone);
      const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { skinIndex[i * 4] = index; skinWeight[i * 4] = 1; }
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
      const material = mesh.material as THREE.Material;
      parts.set(material, [...(parts.get(material) ?? []), geometry]);
    }
    object.children.forEach((child) => visit(child, own));
  };
  visit(handle.root, null);

  const out = new THREE.Group();
  out.name = name;
  out.add(bones[0]);
  out.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const [material, geometries] of parts) {
    const mesh = new THREE.SkinnedMesh(mergeVertices(mergeGeometries(geometries)), material);
    mesh.name = `Body_${out.children.length}`;
    out.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
  }

  const clips = animations.map((id) => {
    const meta = ANIMATION_LIBRARY.find((a) => a.id === id)!;
    const times = Array.from({ length: meta.frames + 1 }, (_, i) => (i / meta.frames) * meta.durationSec);
    const turns = joints.map(() => [] as number[]), moves = joints.map(() => [] as number[]);
    times.forEach((_, i) => {
      applyAnimationAtPhase(handle, id, i / meta.frames);
      joints.forEach((joint, j) => { turns[j].push(...joint.quaternion.toArray()); moves[j].push(...joint.position.toArray()); });
    });
    const changes = (values: number[], size: number) => values.some((v, i) => Math.abs(v - values[i % size]) > 1e-5);
    const tracks: THREE.KeyframeTrack[] = [];
    bones.forEach((bone, j) => {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, turns[j]));
      if (changes(moves[j], 3)) tracks.push(new THREE.VectorKeyframeTrack(`${bone.name}.position`, times, moves[j]));
    });
    return new THREE.AnimationClip(meta.label, meta.durationSec, tracks);
  });
  resetCharacterPose(handle);

  const result = await new GLTFExporter().parseAsync(out, { binary: true, animations: clips });
  out.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
  return result as ArrayBuffer;
}
