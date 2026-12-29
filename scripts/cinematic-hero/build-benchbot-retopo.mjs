/**
 * Builds public/hero/cinematic/benchbot-retopo.glb: node scripts/cinematic-hero/build-benchbot-retopo.mjs [quads]
 * BenchBot put through RetopoLab's own quad remesher (retopolab/src/engine/quad-remesher.ts), then given back the skin
 * weights of the nearest point on the original so it moves on the same rig.
 */
import { statSync, writeFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { MeshoptDecoder } from 'meshoptimizer';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { lockHelmet } from './benchbot-weights.mjs';

const bundle = 'scripts/cinematic-hero/.quad-remesher.tmp.mjs';
const helpers = `
export function quadsToTriangles(q){ const o = new Uint32Array(q.length / 4 * 6); for (let i = 0, k = 0; i < q.length; i += 4) { const [a,b,c,d] = [q[i],q[i+1],q[i+2],q[i+3]]; o.set([a,b,c,a,c,d], k); k += 6; } return o; }
export function computeVertexNormals(p, idx){ const n = new Float32Array(p.length); for (let i = 0; i < idx.length; i += 3) { const [a,b,c] = [idx[i]*3, idx[i+1]*3, idx[i+2]*3]; const u = [0,1,2].map(k => p[b+k]-p[a+k]), v = [0,1,2].map(k => p[c+k]-p[a+k]); const x = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; for (const q of [a,b,c]) for (let k = 0; k < 3; k++) n[q+k] += x[k]; } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i+1], n[i+2]) || 1; n[i]/=l; n[i+1]/=l; n[i+2]/=l; } return n; }`;
await build({
  entryPoints: ['retopolab/src/engine/quad-remesher.ts'], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error', external: ['meshoptimizer'],
  plugins: [{ name: 'two-helpers', setup(b) { b.onResolve({ filter: /^@autoremesher\/wasm$/ }, () => ({ path: 'helpers', namespace: 'h' })); b.onLoad({ filter: /.*/, namespace: 'h' }, () => ({ contents: helpers })); } }],
});
let remesh;
try { ({ runRegularizedQuadRemesh: remesh } = await import(pathToFileURL(bundle))); } finally { rmSync(bundle, { force: true }); }

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const source = await io.read('public/vault/models/benchbot.glb');
lockHelmet(source);
const prim = source.getRoot().listMeshes()[0].listPrimitives()[0];
const read = (name, size) => { const a = prim.getAttribute(name); const out = new Float32Array(a.getCount() * size); const e = []; for (let i = 0; i < a.getCount(); i += 1) out.set(a.getElement(i, e).slice(0, size), i * size); return out; };
const vertices = read('POSITION', 3); const joints = read('JOINTS_0', 4); const weights = read('WEIGHTS_0', 4);
const indices = new Uint32Array(prim.getIndices().getArray());
const result = await remesh({ vertices, indices, normals: read('NORMAL', 3) }, { targetCount: Number(process.argv[2] ?? 3200), targetUnit: 'quads', modelType: 'organic', preserveSharpFeatures: true, sharpEdgeThreshold: 60, preserveUVs: false, onProgress() {} });

const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(vertices, 3)).setIndex(new THREE.BufferAttribute(indices.slice(), 1));
const bvh = new MeshBVH(geometry, { indirect: true });
const count = result.vertices.length / 3;
const J = new Uint8Array(count * 4); const W = new Float32Array(count * 4);
const p = new THREE.Vector3(); const v = [0, 1, 2].map(() => new THREE.Vector3()); const bary = new THREE.Vector3();
for (let i = 0; i < count; i += 1) {
  p.fromArray(result.vertices, i * 3);
  const hit = bvh.closestPointToPoint(p);
  const tri = [0, 1, 2].map((k) => indices[hit.faceIndex * 3 + k]);
  tri.forEach((t, k) => v[k].fromArray(vertices, t * 3));
  THREE.Triangle.getBarycoord(hit.point, ...v, bary);
  const sum = new Map();
  tri.forEach((t, k) => { for (let s = 0; s < 4; s += 1) { const w = weights[t * 4 + s] * bary.getComponent(k); if (w > 0) sum.set(joints[t * 4 + s], (sum.get(joints[t * 4 + s]) ?? 0) + w); } });
  const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = best.reduce((n, [, w]) => n + w, 0);
  best.forEach(([j, w], s) => { J[i * 4 + s] = j; W[i * 4 + s] = w / total; });
}
// quad edges only: a triangle left over by the remesher repeats its last corner
const lines = []; const seen = new Set();
for (let q = 0; q < result.quads.length; q += 4) for (let k = 0; k < 4; k += 1) {
  const a = result.quads[q + k]; const b = result.quads[q + ((k + 1) % 4)];
  const id = a < b ? `${a},${b}` : `${b},${a}`;
  if (a !== b && !seen.has(id)) { seen.add(id); lines.push(a, b); }
}
const doc = new Document(); const buffer = doc.createBuffer();
const acc = (array, type) => doc.createAccessor().setBuffer(buffer).setArray(array).setType(type);
const position = acc(result.vertices, 'VEC3'); const joint = acc(J, 'VEC4'); const weight = acc(W, 'VEC4');
const scene = doc.createScene('retopo');
for (const [name, mode, index] of [['retopo_surface', 4, result.indices], ['retopo_quads', 1, new Uint32Array(lines)]]) {
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(doc.createPrimitive().setMode(mode).setIndices(acc(count < 65536 ? new Uint16Array(index) : new Uint32Array(index), 'SCALAR')).setAttribute('POSITION', position).setAttribute('JOINTS_0', joint).setAttribute('WEIGHTS_0', weight))));
}
const out = 'public/hero/cinematic/benchbot-retopo.glb';
writeFileSync(out, await new NodeIO().writeBinary(doc));
console.log(`${indices.length / 3} -> ${result.indices.length / 3} triangles, ${result.quadCount} quads, ${lines.length / 2} edges, ${(statSync(out).size / 1024).toFixed(0)} KB`);
