/**
 * Builds prototypes/android-hero/bench-android.glb: node prototypes/android-hero/scripts/build-robot.mjs [--fast]
 * One material, one palette, one mesh per part; ambient occlusion is baked per vertex into _AO as
 * [part on its own, part in the assembled robot] so the hero can cross-fade it as the robot comes apart.
 */
import * as THREE from 'three';
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { PNG } from 'pngjs';
import { MeshBVH } from 'three-mesh-bvh';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { cloneDocument, weld, meshopt, prune, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { SWATCHES } from './kit.mjs';
import { parts } from './robot.mjs';

const fast = process.argv.includes('--fast');
const out = join(dirname(fileURLToPath(import.meta.url)), '../bench-android.glb');
const started = Date.now();

/* ---------- Ambient occlusion ---------- */
const RAYS = fast ? 12 : 40;
const dirs = Array.from({ length: RAYS }, (_, i) => { // cosine-weighted, on a golden spiral
  const u = (i + 0.5) / RAYS;
  const r = Math.sqrt(u);
  const a = i * 2.399963;
  return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u));
});
const worldTriangles = () => {
  let total = 0;
  parts.forEach((p) => { total += p.geometry.attributes.position.array.length; });
  const array = new Float32Array(total);
  let o = 0;
  const v = new THREE.Vector3();
  for (const p of parts) {
    const pos = p.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) { v.fromBufferAttribute(pos, i).applyMatrix4(p.matrix).toArray(array, o); o += 3; }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(array, 3));
};
const ray = new THREE.Ray();
const basis = new THREE.Matrix4();
const helper = new THREE.Vector3();
const X = new THREE.Vector3(); const Y = new THREE.Vector3();
function occlusion(bvh, p, n, reach) {
  helper.set(Math.abs(n.x) > 0.8 ? 0 : 1, Math.abs(n.x) > 0.8 ? 1 : 0, 0);
  X.crossVectors(helper, n).normalize(); Y.crossVectors(n, X); basis.makeBasis(X, Y, n);
  let sum = 0;
  for (const d of dirs) {
    ray.direction.copy(d).transformDirection(basis);
    ray.origin.copy(p).addScaledVector(n, 0.0004);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach);
    if (hit) sum += 1 - (hit.distance / reach) ** 1.0;
  }
  return 1 - sum / dirs.length;
}
const firstOf = new Map(); // parts that share a mesh (the screws) are baked once
parts.forEach((p, i) => { if (p.shared && !firstOf.has(p.shared)) firstOf.set(p.shared, i); p.meshFrom = p.shared; });
const bakes = (p, i) => !p.shared || firstOf.get(p.shared) === i;

function bake(part, whole) {
  const { position, normal } = part.geometry.attributes;
  const own = new MeshBVH(new THREE.BufferGeometry().setAttribute('position', position.clone()));
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(part.matrix);
  const ao = new Uint8Array(position.count * 4);
  const seen = new Map();
  const p = new THREE.Vector3(); const n = new THREE.Vector3(); const q = new THREE.Vector3(); const m = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i); n.fromBufferAttribute(normal, i);
    const key = [p.x, p.y, p.z].map((k) => Math.round(k * 2e4)).join() + [n.x, n.y, n.z].map((k) => Math.round(k * 12)).join();
    let value = seen.get(key);
    if (!value) {
      value = [occlusion(own, p, n, 0.05), occlusion(whole, q.copy(p).applyMatrix4(part.matrix), m.copy(n).applyMatrix3(normalMatrix).normalize(), 0.09)];
      seen.set(key, value);
    }
    ao[i * 4] = value[0] * 255; ao[i * 4 + 1] = value[1] * 255; ao[i * 4 + 3] = 255;
  }
  return ao;
}

if (!isMainThread) {
  const whole = new MeshBVH(worldTriangles());
  parts.forEach((p, i) => { if (i % workerData.of === workerData.id && bakes(p, i)) parentPort.postMessage({ i, ao: bake(p, whole) }); });
  process.exit(0);
}
const threads = Math.max(1, Math.min(8, availableParallelism() - 2));
await Promise.all(Array.from({ length: threads }, (_, id) => new Promise((resolve, reject) => {
  const w = new Worker(new URL(import.meta.url), { workerData: { id, of: threads }, argv: process.argv.slice(2) });
  w.on('message', ({ i, ao }) => { parts[i].ao = ao; }).on('error', reject).on('exit', resolve);
})));
if (parts.some((p, i) => bakes(p, i) && !p.ao)) throw new Error('A part came back without occlusion');
console.log(`occlusion ${((Date.now() - started) / 1000).toFixed(1)}s`);

/* ---------- glTF ---------- */
const png = (pick) => {
  const image = new PNG({ width: 16, height: 1 });
  Object.values(SWATCHES).forEach((s, i) => { const c = pick(s); for (let k = 0; k < 3; k += 1) image.data[i * 4 + k] = c[k]; image.data[i * 4 + 3] = 255; });
  return PNG.sync.write(image);
};
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const doc = new Document();
const buffer = doc.createBuffer();
const texture = (name, pick) => doc.createTexture(name).setImage(png(pick)).setMimeType('image/png');
const NEAREST = 9728;
const material = doc.createMaterial('bench-android')
  .setBaseColorTexture(texture('palette-colour', (s) => hex(s.color)))
  .setMetallicRoughnessTexture(texture('palette-surface', (s) => [0, s.rough * 255, s.metal * 255]))
  .setMetallicFactor(1).setRoughnessFactor(1)
  .setEmissiveTexture(texture('palette-glow', (s) => (s.glow ? hex(s.glow) : [0, 0, 0]))).setEmissiveFactor([1, 1, 1])
  .setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(4));
const coat = doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.16).setClearcoatTexture(texture('palette-coat', (s) => [s.coat * 255, 0, 0]));
material.setExtension('KHR_materials_clearcoat', coat);
for (const info of [material.getBaseColorTextureInfo(), material.getMetallicRoughnessTextureInfo(), material.getEmissiveTextureInfo(), coat.getClearcoatTextureInfo()]) info.setMinFilter(NEAREST).setMagFilter(NEAREST).setWrapS(33071).setWrapT(33071);

const scene = doc.createScene('bench-android');
const root = doc.createNode('bench_android');
scene.addChild(root);
const assemblies = new Map();
const meshes = new Map();
for (const part of parts) {
  if (!assemblies.has(part.assembly)) { const node = doc.createNode(`asm_${part.assembly}`); root.addChild(node); assemblies.set(part.assembly, node); }
  let mesh = part.meshFrom ? meshes.get(part.meshFrom) : null;
  if (!mesh) {
    const { position, normal, uv } = part.geometry.attributes;
    const accessor = (array, type, normalized = false) => doc.createAccessor().setBuffer(buffer).setArray(array).setType(type).setNormalized(normalized);
    mesh = doc.createMesh(part.name).addPrimitive(doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', accessor(position.array, 'VEC3')).setAttribute('NORMAL', accessor(normal.array, 'VEC3'))
      .setAttribute('TEXCOORD_0', accessor(uv.array, 'VEC2')).setAttribute('_AO', accessor(part.ao, 'VEC4', true)));
    if (part.meshFrom) meshes.set(part.meshFrom, mesh);
  }
  const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
  part.matrix.decompose(p, q, s);
  // the mesh sits in a child node: compression may move and scale that one, never the part's own pivot
  const node = doc.createNode(part.name).setTranslation(p.toArray()).setRotation(q.toArray());
  if (part.host) node.setExtras({ host: part.host });
  node.addChild(doc.createNode(`${part.name}_mesh`).setMesh(mesh));
  assemblies.get(part.assembly).addChild(node);
}
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
await doc.transform(weld(), prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }));
mkdirSync(dirname(out), { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const lite = cloneDocument(doc);
await lite.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.004 }));
for (const [d, file] of [[doc, out], [lite, out.replace('.glb', '-lite.glb')]]) {
  const drawn = d.getRoot().listNodes().reduce((n, node) => n + (node.getMesh()?.listPrimitives()[0].getIndices().getCount() ?? 0) / 3, 0);
  await d.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(file, d);
  console.log(`${file.split(/[\\/]/).at(-1)}: ${Math.round(drawn).toLocaleString('en-GB')} triangles, ${(statSync(file).size / 1048576).toFixed(2)} MB`);
}
console.log(`${parts.length} parts in ${assemblies.size} assemblies, ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(0);
