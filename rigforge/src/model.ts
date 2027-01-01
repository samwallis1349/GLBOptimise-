import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Markers, Pose, Vec3 } from './landmarks';
import { canonicalName } from './anim';

export interface Part { name: string; geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }
export interface Model {
  name: string;
  parts: Part[];
  warnings: string[];
  /** the file's own skeleton and animations, moved along with the meshes */
  source?: { root: THREE.Group; clips: THREE.AnimationClip[] };
}

const REQUIRED = ['hips', 'head', 'upperarm.L', 'forearm.L', 'hand.L', 'thigh.L', 'shin.L', 'foot.L', 'upperarm.R', 'forearm.R', 'hand.R', 'thigh.R', 'shin.R', 'foot.R'];

/** Joint markers taken from the skeleton that came with the file, if it has a usable one. */
export function skeletonMarkers(model: Model): { markers: Markers; fingers: 0 | 3 | 4 | 5; pose: Pose; armAngle: number } | null {
  if (!model.source) return null;
  model.source.root.updateMatrixWorld(true);
  const at: Record<string, Vec3> = {};
  model.source.root.traverse((o) => {
    const id = canonicalName(o.name);
    if (id && !at[id]) at[id] = o.getWorldPosition(new THREE.Vector3()).toArray() as Vec3;
  });
  if (REQUIRED.some((id) => !at[id])) return null;
  const top = new THREE.Box3();
  for (const p of model.parts) top.union(new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position as THREE.BufferAttribute));
  const chin = at.head;
  const neck = at.neck1 ?? [chin[0], chin[1] - top.max.y * 0.03, chin[2]];
  const m: Markers = { pelvis: at.hips, neck, chin, headTop: [0, top.max.y, chin[2]] };
  for (const id of ['spine1', 'spine2', 'spine3']) if (at[id]) m[id] = at[id];
  const names: [string, string][] = [['shoulder', 'upperarm'], ['elbow', 'forearm'], ['wrist', 'hand'], ['hip', 'thigh'], ['knee', 'shin'], ['ankle', 'foot']];
  let fingers = 0;
  for (const s of ['L', 'R']) {
    for (const [marker, bone] of names) m[`${marker}.${s}`] = at[`${bone}.${s}`];
    if (at[`clavicle.${s}`]) m[`clavicle.${s}`] = at[`clavicle.${s}`];
    const ankle = m[`ankle.${s}`];
    m[`toe.${s}`] = at[`toe.${s}`] ?? [ankle[0], ankle[1] * 0.3, ankle[2] + top.max.y * 0.07];
    let count = 0;
    for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
      const a = at[`${f}1.${s}`], b = at[`${f}2.${s}`], c = at[`${f}3.${s}`];
      const wrist = m[`wrist.${s}`];
      // markers for fingers the file does not have, in case the finger count is raised later
      const points: Vec3[] = a && b && c
        ? [a, b, c, [2 * c[0] - b[0], 2 * c[1] - b[1], 2 * c[2] - b[2]]]
        : [0, 1, 2, 3].map((i) => [wrist[0] * (1 + i * 0.04), wrist[1], wrist[2]]);
      ['Base', 'Mid', 'End', 'Tip'].forEach((point, i) => (m[`${f}${point}.${s}`] = points[i]));
      if (a && b && c) count++;
    }
    fingers = Math.max(fingers, count);
  }
  const sh = m['shoulder.L'], wr = m['wrist.L'];
  const armAngle = (Math.atan2(sh[1] - wr[1], wr[0] - sh[0]) * 180) / Math.PI;
  return { markers: m, fingers: (fingers >= 3 ? fingers : 0) as 0 | 3 | 4 | 5, pose: armAngle < 22 ? 'T' : 'A', armAngle };
}

/** Flatten any loaded scene into static, world-space meshes. Old skeletons are dropped. */
function flatten(root: THREE.Object3D, name: string, clips: THREE.AnimationClip[]): Model {
  root.updateMatrixWorld(true);
  const parts: Part[] = [];
  let hadSkeleton = false;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.geometry;
    const count = src.attributes.position.count;
    const g = new THREE.BufferGeometry();
    const position = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    hadSkeleton ||= skinned;
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      v.toArray(position, i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    for (const a of ['uv', 'color']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a].clone());
    const index = src.index ? Array.from(src.index.array) : Array.from({ length: count }, (_, i) => i);
    if (mesh.matrixWorld.determinant() < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    g.setIndex(index);
    for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.computeVertexNormals();
    parts.push({ name: mesh.name || `mesh_${parts.length + 1}`, geometry: g, material: mesh.material });
  });
  if (!parts.length) throw new Error('No meshes found in this file.');
  const warnings: string[] = [];
  if (hadSkeleton) warnings.push('The file already had a skeleton. It was removed and will be replaced.');
  if (parts.length > 1) warnings.push(`${parts.length} separate meshes. They are skinned together.`);
  let source: Model['source'];
  if (hadSkeleton) {
    const wrapper = new THREE.Group();
    wrapper.add(root);
    source = { root: wrapper, clips };
  }
  return { name, parts, warnings, source };
}

export async function loadFiles(files: File[]): Promise<Model> {
  const main = files.find((f) => /\.(glb|gltf|fbx|obj)$/i.test(f.name));
  if (!main) throw new Error('Drop an FBX, GLB, GLTF or OBJ file (textures can be dropped with it).');
  const urls = new Map(files.map((f) => [f.name.toLowerCase(), URL.createObjectURL(f)]));
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((u) => urls.get(decodeURIComponent(u).split(/[\\/]/).pop()!.toLowerCase()) ?? u);
  let pending = false;
  const done = new Promise<void>((resolve) => { manager.onLoad = () => resolve(); });
  manager.onStart = () => { pending = true; };
  const url = urls.get(main.name.toLowerCase())!;
  const ext = main.name.split('.').pop()!.toLowerCase();
  let root: THREE.Object3D;
  let clips: THREE.AnimationClip[] = [];
  if (ext === 'fbx') {
    root = await new FBXLoader(manager).loadAsync(url);
    clips = root.animations;
  }
  else if (ext === 'obj') {
    const loader = new OBJLoader(manager);
    const mtl = files.find((f) => /\.mtl$/i.test(f.name));
    if (mtl) {
      const materials = new MTLLoader(manager).parse(await mtl.text(), '');
      materials.preload();
      loader.setMaterials(materials);
    }
    root = loader.parse(await main.text());
  } else {
    const gltf = await new GLTFLoader(manager).loadAsync(url);
    root = gltf.scene;
    clips = gltf.animations;
  }
  // give textures a moment to finish, without hanging on missing ones
  if (pending) await Promise.race([done, new Promise((r) => setTimeout(r, 4000))]);
  const model = flatten(root, main.name.replace(/\.[^.]+$/, ''), clips);
  return model;
}

/** Rotate, ground, centre and scale the model so that it is `height` metres tall. */
export function orient(model: Model, up: 'y' | 'z', turn: number, height: number) {
  const m = new THREE.Matrix4();
  if (up === 'z') m.makeRotationX(-Math.PI / 2);
  m.premultiply(new THREE.Matrix4().makeRotationY((turn * Math.PI) / 180));
  for (const p of model.parts) p.geometry.applyMatrix4(m);
  model.source?.root.applyMatrix4(m);
  const box = new THREE.Box3();
  for (const p of model.parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox!); }
  const s = height / Math.max(1e-6, box.max.y - box.min.y);
  const c = box.getCenter(new THREE.Vector3());
  model.source?.root.applyMatrix4(new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z)));
  for (const p of model.parts) {
    p.geometry.translate(-c.x, -box.min.y, -c.z);
    p.geometry.scale(s, s, s);
    p.geometry.computeBoundingBox();
    p.geometry.computeBoundingSphere();
  }
}

export function mergedArrays(model: Model) {
  const stripped = model.parts.map((p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', p.geometry.attributes.position);
    g.setIndex(p.geometry.index);
    return g;
  });
  const merged = mergeGeometries(stripped)!;
  return { positions: merged.attributes.position.array as Float32Array, index: Uint32Array.from(merged.index!.array) };
}

export function stats(model: Model) {
  let triangles = 0, open = 0;
  const { positions: p, index } = mergedArrays(model);
  triangles = index.length / 3;
  const id = new Map<string, number>();
  const weld = (v: number) => {
    const k = `${p[v * 3].toFixed(5)},${p[v * 3 + 1].toFixed(5)},${p[v * 3 + 2].toFixed(5)}`;
    if (!id.has(k)) id.set(k, id.size);
    return id.get(k)!;
  };
  const edges = new Map<string, number>();
  for (let t = 0; t < index.length; t += 3) {
    const a = [weld(index[t]), weld(index[t + 1]), weld(index[t + 2])];
    if (a[0] === a[1] || a[1] === a[2] || a[0] === a[2]) continue; // zero-area triangle
    for (let e = 0; e < 3; e++) {
      const x = a[e], y = a[(e + 1) % 3];
      const k = x < y ? `${x}_${y}` : `${y}_${x}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  for (const n of edges.values()) if (n !== 2) open++;
  return { triangles, meshes: model.parts.length, nonManifoldEdges: open };
}

/** Test character built in code: a capsule mannequin in T-pose or A-pose, 1.8 m tall. */
export function sampleModel(pose: Pose): Model {
  const pieces: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const capsule = (a: number[], b: number[], r: number) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const g = new THREE.CapsuleGeometry(r, d.length(), 6, 16, 12);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    pieces.push(g);
  };
  capsule([0, 0.98, 0], [0, 1.34, 0], 0.13);
  capsule([-0.09, 0.96, 0], [0.09, 0.96, 0], 0.085);
  capsule([-0.12, 1.4, 0], [0.12, 1.4, 0], 0.09);
  capsule([0, 1.43, 0], [0, 1.58, 0], 0.045);
  capsule([0, 1.64, 0.005], [0, 1.69, 0.005], 0.11);
  const angle = pose === 'T' ? 0 : Math.PI / 4;
  for (const s of [1, -1]) {
    const at = (t: number, z = 0) => [s * (0.19 + Math.cos(angle) * t), 1.44 - Math.sin(angle) * t, z];
    capsule(at(0), at(0.27), 0.05);
    capsule(at(0.27), at(0.52), 0.038);
    capsule(at(0.53), at(0.6), 0.033);
    for (const z of [-0.027, -0.009, 0.009, 0.027]) capsule(at(0.61, z), at(0.69, z), 0.008);
    capsule(at(0.55, 0.035), at(0.62, 0.06), 0.01);
    capsule([s * 0.095, 0.93, 0], [s * 0.1, 0.52, 0], 0.072);
    capsule([s * 0.1, 0.5, 0], [s * 0.1, 0.11, 0], 0.052);
    capsule([s * 0.1, 0.045, -0.02], [s * 0.1, 0.035, 0.16], 0.042);
  }
  const geometry = mergeGeometries(pieces)!;
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.7 });
  return { name: `mannequin_${pose}pose`, parts: [{ name: 'mannequin', geometry, material }], warnings: [] };
}
