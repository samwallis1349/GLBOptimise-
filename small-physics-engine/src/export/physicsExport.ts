import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import * as WebGLTextureUtils from 'three/addons/utils/WebGLTextureUtils.js';
import { computeConvexHullGeometry } from '../physics/geometrySolvers';
import { EngineExportFormat } from '../types/workbench';

/** Vertex budget of a collider made from a "Model Clone" shape: engines need convex pieces, not a copy of the mesh. */
const CLONE_HULL_VERTICES = 32;

export const ENGINE_FILE_TAG: Record<EngineExportFormat, string> = {
  'unreal-ucx': 'unreal',
  'unity-collider': 'unity',
  'godot-colonly': 'godot',
  'gltf-khr': 'khr',
};

const clean = (s: string) => s.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'Model';

/**
 * Collider node name each engine's importer looks for.
 * Unreal: UCX_<render mesh>_NN. Godot: -convcolonly (convex) or -colonly (triangle mesh). Unity has no built-in
 * naming rule for glTF, so COL_ is a prefix to find them by. KHR: the name is only a label, the extension does the work.
 */
export function colliderName(
  format: EngineExportFormat,
  meshName: string,
  part: string,
  index: number,
  convex = true
): string {
  const mesh = clean(meshName);
  switch (format) {
    case 'unreal-ucx':
      return `UCX_${mesh}_${String(index + 1).padStart(2, '0')}`;
    case 'godot-colonly':
      return `${mesh}_${clean(part)}${convex ? '-convcolonly' : '-colonly'}`;
    case 'unity-collider':
      return `COL_${mesh}_${clean(part)}`;
    default:
      return `KHR_collider_${mesh}_${clean(part)}`;
  }
}

/** A position-only, welded copy of a collider shape; a duplicate of the model's own triangles becomes its convex hull. */
export function colliderGeometry(source: THREE.BufferGeometry, convexify: boolean): THREE.BufferGeometry {
  if (convexify) {
    const pos = source.attributes.position;
    const flat = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      flat[i * 3] = pos.getX(i);
      flat[i * 3 + 1] = pos.getY(i);
      flat[i * 3 + 2] = pos.getZ(i);
    }
    source = computeConvexHullGeometry(flat, CLONE_HULL_VERTICES).geometry;
  }
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', source.attributes.position.clone());
  if (source.index) bare.setIndex(source.index.clone());
  const size = new THREE.Vector3();
  bare.computeBoundingBox();
  bare.boundingBox!.getSize(size);
  const welded = mergeVertices(bare, Math.max(size.x, size.y, size.z, 1e-6) * 1e-5);
  welded.computeVertexNormals();
  return welded;
}

export function makeCollider(
  geometry: THREE.BufferGeometry,
  name: string,
  convex = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ name: 'Collider', color: 0x22c55e, transparent: true, opacity: 0.35 })
  );
  mesh.name = name;
  mesh.userData = { collider: convex ? 'convex' : 'trimesh' };
  return mesh;
}

/** Clones a model (skins stay bound) and says which clone each original node became. */
export function cloneWithMap(source: THREE.Object3D): {
  clone: THREE.Object3D;
  map: Map<THREE.Object3D, THREE.Object3D>;
} {
  const clone = SkeletonUtils.clone(source);
  const map = new Map<THREE.Object3D, THREE.Object3D>();
  const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
    map.set(a, b);
    a.children.forEach((child, i) => walk(child, b.children[i]));
  };
  walk(source, clone);
  return { clone, map };
}

/** Removes everything the workbench draws on top of the model: collider shells, wireframes, anchors. */
export function stripHelpers(root: THREE.Object3D): void {
  const helpers: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData?.isHelper) helpers.push(o);
  });
  helpers.forEach((o) => o.removeFromParent());
  root.traverse((o) => {
    for (const key of ['isHelper', 'isEquipment', 'boneId', 'hitboxZone']) delete o.userData[key];
  });
}

/** The name colliders are matched against: the first render mesh, named if the file left it blank. */
export function renderMeshName(root: THREE.Object3D, fallback: string): string {
  let first: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (!first && (o as THREE.Mesh).isMesh) first = o as THREE.Mesh;
  });
  if (!first) return clean(fallback);
  const mesh = first as THREE.Mesh;
  if (!mesh.name) mesh.name = clean(fallback);
  return mesh.name;
}

/** Drops keys that a straight line between their neighbours already gives. */
export function reduceTrack(track: THREE.KeyframeTrack, tolerance: number): THREE.KeyframeTrack {
  const { times, values } = track;
  const n = times.length;
  const size = values.length / n;
  const keep = [0];
  let from = 0;
  const fits = (to: number) => {
    for (let k = from + 1; k < to; k++) {
      const a = (times[k] - times[from]) / (times[to] - times[from]);
      for (let c = 0; c < size; c++) {
        const line = values[from * size + c] * (1 - a) + values[to * size + c] * a;
        if (Math.abs(line - values[k * size + c]) > tolerance) return false;
      }
    }
    return true;
  };
  for (let i = 2; i < n; i++) {
    if (!fits(i)) {
      keep.push(i - 1);
      from = i - 1;
    }
  }
  if (n > 1) keep.push(n - 1);
  const Track = track.constructor as new (name: string, t: number[], v: number[]) => THREE.KeyframeTrack;
  return new Track(
    track.name,
    keep.map((i) => times[i]),
    keep.flatMap((i) => Array.from(values.slice(i * size, i * size + size)))
  );
}

/** KHR_physics_rigid_bodies: the node becomes a collider that points at the mesh, and is no longer drawn. */
class KhrPhysicsPlugin {
  name = 'KHR_physics_rigid_bodies';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(private writer: any) {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  writeNode(object: THREE.Object3D, nodeDef: any) {
    if (!object.userData.collider || nodeDef.mesh === undefined) return;
    nodeDef.extensions = nodeDef.extensions ?? {};
    nodeDef.extensions[this.name] = {
      collider: { geometry: { mesh: nodeDef.mesh, convexHull: object.userData.collider === 'convex' } },
    };
    delete nodeDef.mesh;
    this.writer.extensionsUsed[this.name] = true;
  }
}

export async function writeGlb(
  scene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  format: EngineExportFormat
): Promise<ArrayBuffer> {
  // The exporter writes a wireframe material as lines, so the view setting must not reach the file
  const wired = new Set<THREE.Material & { wireframe: boolean }>();
  scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      if ((m as THREE.MeshStandardMaterial).wireframe) wired.add(m as THREE.MeshStandardMaterial);
    }
  });
  wired.forEach((m) => (m.wireframe = false));
  try {
    const exporter = new GLTFExporter();
    exporter.setTextureUtils(WebGLTextureUtils);
    if (format === 'gltf-khr') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      exporter.register((writer: any) => new KhrPhysicsPlugin(writer) as any);
    }
    return (await exporter.parseAsync(scene, { binary: true, animations })) as ArrayBuffer;
  } finally {
    wired.forEach((m) => (m.wireframe = true));
  }
}

/** True when a GLB's header lists a skin, i.e. the model has a skeleton. Null for anything that isn't a GLB. */
export function glbIsRigged(bytes: Uint8Array): boolean | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== 0x46546c67) return null;
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
    return (json.skins?.length ?? 0) > 0;
  } catch {
    return null;
  }
}
