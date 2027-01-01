import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { Model } from './model';
import type { Joint } from './presets';
import type { SkinResult } from './skinning';
import { nodeName, restDirection } from './anim';

export interface Rig {
  group: THREE.Group;
  meshes: THREE.SkinnedMesh[];
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  joints: Joint[];
  /** full weights (4 or 8 per vertex, all meshes concatenated); the viewport shows the top 4 */
  skin: SkinResult;
}

function makeBones(joints: Joint[]) {
  const bones = joints.map((j) => {
    const b = new THREE.Bone();
    b.name = nodeName(j.name);
    b.userData.name = j.name;
    return b;
  });
  joints.forEach((j, i) => {
    const p = j.parent < 0 ? [0, 0, 0] : joints[j.parent].pos;
    bones[i].position.set(j.pos[0] - p[0], j.pos[1] - p[1], j.pos[2] - p[2]);
    if (j.parent >= 0) bones[j.parent].add(bones[i]);
  });
  return bones;
}

export function buildRig(model: Model, joints: Joint[], skin: SkinResult): Rig {
  const group = new THREE.Group();
  group.name = model.name;
  const bones = makeBones(joints);
  group.add(bones[0]);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const meshes = model.parts.map((part) => {
    const g = part.geometry.clone();
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
    const mesh = new THREE.SkinnedMesh(g, part.material);
    mesh.name = part.name;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    return mesh;
  });
  const rig = { group, meshes, bones, skeleton, joints, skin };
  syncWeights(rig);
  return rig;
}

export function syncWeights(rig: Rig) {
  const { indices, weights, influences: N } = rig.skin;
  let offset = 0;
  for (const mesh of rig.meshes) {
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
    for (let v = 0; v < si.count; v++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += weights[(offset + v) * N + k];
      for (let k = 0; k < 4; k++) {
        si.setComponent(v, k, indices[(offset + v) * N + k]);
        sw.setComponent(v, k, weights[(offset + v) * N + k] / (sum || 1));
      }
    }
    si.needsUpdate = sw.needsUpdate = true;
    offset += si.count;
  }
}

export function resetPose(rig: Rig) {
  rig.skeleton.pose();
}

/** Re-pose the arms horizontally and make that the new rest pose. Returns new parts and joints. */
export function toTPose(model: Model, rig: Rig): { model: Model; joints: Joint[] } {
  resetPose(rig);
  const world: THREE.Quaternion[] = [];
  rig.joints.forEach((j, i) => {
    const parent = j.parent < 0 ? new THREE.Quaternion() : world[j.parent];
    const m = j.id.match(/^(upperarm|forearm|hand)\.([LR])$/);
    world[i] = m ? new THREE.Quaternion().setFromUnitVectors(restDirection(j), new THREE.Vector3(m[2] === 'L' ? 1 : -1, 0, 0)) : parent;
    rig.bones[i].quaternion.copy(parent.clone().invert().multiply(world[i]));
  });
  rig.group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const parts = model.parts.map((part, p) => {
    const geometry = part.geometry.clone();
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      rig.meshes[p].getVertexPosition(i, v);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geometry.computeVertexNormals();
    return { ...part, geometry };
  });
  const joints = rig.joints.map((j, i) => {
    const head = rig.bones[i].getWorldPosition(new THREE.Vector3());
    const tail = new THREE.Vector3(...j.tail).sub(new THREE.Vector3(...j.pos)).applyQuaternion(world[i]).add(head);
    return { ...j, pos: head.toArray() as Joint['pos'], tail: tail.toArray() as Joint['pos'] };
  });
  resetPose(rig);
  return { model: { ...model, parts }, joints };
}

export async function exportGLB(rig: Rig, clips: THREE.AnimationClip[]): Promise<ArrayBuffer> {
  resetPose(rig);
  rig.group.updateMatrixWorld(true);
  // write the original bone names (with ':' and similar) into the file
  for (const b of rig.bones) b.name = b.userData.name;
  const tracks = new Map(rig.joints.map((j, i) => [nodeName(j.name), rig.bones[i]]));
  const renamed = clips.map((c) => {
    const clip = c.clone();
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      t.name = tracks.get(t.name.slice(0, dot))!.uuid + t.name.slice(dot);
    }
    return clip;
  });
  try {
    return (await new GLTFExporter().parseAsync(rig.group, { binary: true, animations: renamed })) as ArrayBuffer;
  } finally {
    for (const b of rig.bones) b.name = nodeName(b.userData.name);
  }
}

export const blenderScript = (name: string) => `# Converts ${name}.glb (from RigForge) to FBX.
# Run:  blender --background --python ${name}_to_fbx.py
# Keep this script in the same folder as ${name}.glb
import bpy, os
here = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(here, ${JSON.stringify(name + '.glb')}))
bpy.ops.export_scene.fbx(
    filepath=os.path.join(here, ${JSON.stringify(name + '.fbx')}),
    object_types={'ARMATURE', 'MESH'},
    add_leaf_bones=False,
    bake_anim=True,
    path_mode='COPY',
    embed_textures=True,
)
print("FBX written")
`;
