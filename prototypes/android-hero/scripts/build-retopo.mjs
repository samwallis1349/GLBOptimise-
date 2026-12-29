/**
 * Builds prototypes/android-hero/bench-android-retopo.glb: node prototypes/android-hero/scripts/build-retopo.mjs
 * The same robot from the same forms, laid out in sparse quads: the "after" of the retopo stage. Two meshes: the
 * surface, and its quad edges as lines (triangle diagonals left out). Parts you cannot see from outside stay out.
 */
import { statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three';

process.env.ROBOT_LOW = '1';
const { parts } = await import('./robot.mjs');
const INSIDE = /^(calibre_|spine_|rib_|power_cell|frame_rail|head_skull|head_optics|head_processor|shoulder_gear)/;
const surface = [];
const edges = new Map();
const key = (p) => p.map((n) => Math.round(n * 2e4)).join();
for (const part of parts) {
  if (part.shared || part.assembly === 'fasteners' || INSIDE.test(part.name)) continue;
  const pos = part.geometry.attributes.position;
  const p = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(part.matrix).toArray());
  const keys = p.map(key);
  surface.push(...p.flat());
  const drop = new Set();
  const pairOf = (a, b) => (keys[a] < keys[b] ? `${keys[a]}|${keys[b]}` : `${keys[b]}|${keys[a]}`);
  for (let t = 0; t + 5 < p.length; t += 3) { // two triangles in a row that make one quad share its diagonal
    const first = [[t, t + 1], [t + 1, t + 2], [t + 2, t]].map(([a, b]) => pairOf(a, b));
    const second = [[t + 3, t + 4], [t + 4, t + 5], [t + 5, t + 3]].map(([a, b]) => pairOf(a, b));
    const shared = first.filter((e) => second.includes(e));
    if (shared.length === 1) { drop.add(shared[0]); t += 3; }
  }
  for (let t = 0; t < p.length; t += 3) for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
    const id = pairOf(a, b);
    if (keys[a] !== keys[b] && !drop.has(id)) edges.set(id, [...p[a], ...p[b]]);
  }
}
const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('retopo');
const mesh = (name, array, mode) => scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(doc.createPrimitive().setMode(mode).setAttribute('POSITION', doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array(array))))));
mesh('retopo_surface', surface, 4);
mesh('retopo_quads', [...edges.values()].flat(), 1);
await doc.transform(weld(), prune());
const triangles = doc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3;
await MeshoptEncoder.ready;
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
const out = 'prototypes/android-hero/bench-android-retopo.glb';
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
console.log(`${triangles.toLocaleString('en-GB')} triangles, ${edges.size.toLocaleString('en-GB')} edges, ${(statSync(out).size / 1024).toFixed(0)} KB`);
