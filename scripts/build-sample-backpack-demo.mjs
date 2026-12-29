/**
 * Builds the two sample files Character Equipment Animator and Simple Physics open with:
 *   node scripts/build-sample-backpack-demo.mjs
 *
 * sample-benchbot.glb    BenchBot without his jetpack (a separate loose piece), so a bag can sit on his back.
 * sample-soviet-pack.glb "Old Soviet Backpack" by TwilightFox, CC BY 4.0 (models/bags/CREDITS.md), changed here: scaled
 *                        and turned, its shoulder straps refitted to BenchBot, two loose webbing ends added, textures
 *                        made smaller.
 */
import * as THREE from 'three';
import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { compactPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { findStrap, resample } from '../src/shared/physics/straps/rig.js';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const DIR = 'public/tools/character-equipment-animator';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Which loose piece each point belongs to, joining points that share a position. */
function loosePieces(points, index, grid) {
  const spots = new Map();
  const spot = points.map((p) => { const k = p.map((c) => Math.round(c * grid)).join(); if (!spots.has(k)) spots.set(k, spots.size); return spots.get(k); });
  const up = Array.from({ length: spots.size }, (_, i) => i);
  const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) up[find(spot[index[t]])] = find(spot[index[t + k]]);
  return spot.map(find);
}

// ------------------------------------------------------------------ BenchBot
{
  const doc = await io.read('public/vault/models/opt/benchbot.glb');
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const joints = doc.getRoot().listSkins()[0].listJoints();
  const [P, J, W] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((n) => prim.getAttribute(n));
  const index = [...prim.getIndices().getArray()];
  const piece = loosePieces(Array.from({ length: P.getCount() }, (_, i) => P.getElement(i, [])), index, 1e4);
  const info = new Map();
  piece.forEach((id, i) => {
    if (!info.has(id)) info.set(id, { n: 0, chest: 0, z: 0 });
    const x = info.get(id);
    const w = W.getElement(i, []);
    const main = J.getElement(i, [])[w.indexOf(Math.max(...w))];
    x.n += 1;
    x.chest += joints[main].getName() === 'Chest' ? 1 : 0;
  });
  // The jetpack is the only big loose piece that is wholly Chest
  const jetpack = [...info].filter(([, x]) => x.n > 2000 && x.chest / x.n > 0.98).map(([id]) => id);
  if (jetpack.length !== 1) throw new Error(`Expected one jetpack, found ${jetpack.length}`);
  const keep = [];
  for (let t = 0; t < index.length; t += 3) if (piece[index[t]] !== jetpack[0]) keep.push(index[t], index[t + 1], index[t + 2]);
  prim.getIndices().setArray(new Uint32Array(keep));
  compactPrimitive(prim);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(`${DIR}/sample-benchbot.glb`, doc);
  console.log('BenchBot: removed', (index.length - keep.length) / 3, 'jetpack triangles');
}

// ------------------------------------------------------------------ the pack
// Everything below is in BenchBot's own metres; ORIGIN is where the file's zero sits on him.
const S = 0.1064;
const ORIGIN = new THREE.Vector3(0, 0.895, -0.205);
const place = (v) => new THREE.Vector3(-v.x * S, 0.72 + (v.y + 1.672) * S, -0.205 + (-v.z - 1.9) * S);

const source = await io.read('models/bags/old-soviet-backpack.glb');
const node = source.getRoot().listNodes().find((n) => n.getMesh());
const prim = node.getMesh().listPrimitives()[0];
const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
const turn = new THREE.Matrix4().makeRotationY(Math.PI).multiply(matrix);
const [P, N, U] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((n) => prim.getAttribute(n));
const points = []; const normals = []; const uvs = [];
for (let i = 0; i < P.getCount(); i++) {
  points.push(place(new THREE.Vector3(...P.getElement(i, [])).applyMatrix4(matrix)));
  normals.push(new THREE.Vector3(...N.getElement(i, [])).transformDirection(turn));
  uvs.push(U.getElement(i, []));
}
const index = prim.getIndices() ? [...prim.getIndices().getArray()] : points.map((_, i) => i);
const piece = loosePieces(points.map((p) => p.toArray()), index, 1e5);
const bounds = new Map();
points.forEach((p, i) => { if (!bounds.has(piece[i])) bounds.set(piece[i], { box: new THREE.Box3(), first: i }); bounds.get(piece[i]).box.expandByPoint(p); });
// The two shoulder straps: tall, narrow, either side, and reaching out from the back panel
const straps = [...bounds].filter(([, { box }]) => {
  const s = box.getSize(new THREE.Vector3());
  return s.y > 0.3 && s.x < 0.12 && box.max.z > ORIGIN.z + 0.08;
}).map(([id, { box, first }]) => ({ id, first, side: Math.sign(box.min.x + box.max.x) }));
if (straps.length !== 2) throw new Error(`Expected 2 shoulder straps, found ${straps.length}`);

/** Position, direction and width axis at any point along a line. */
function rail(line, widths) {
  const at = (list, t) => { const f = THREE.MathUtils.clamp(t, 0, 1) * (list.length - 1); const i = Math.min(list.length - 2, Math.floor(f)); return list[i].clone().lerp(list[i + 1], f - i); };
  return (t) => {
    const T = at(line, t + 0.02).sub(at(line, t - 0.02)).normalize();
    const W = at(widths, t);
    W.addScaledVector(T, -W.dot(T)).normalize();
    return { p: at(line, t), T, W, N: W.clone().cross(T) };
  };
}
const vec = (list) => list.map((p) => new THREE.Vector3(...p));
// Over the shoulder, down the chest, under the arm and back to the bottom of the pack, a little clear of the body
const WORN = resample(new THREE.CatmullRomCurve3(vec([
  [0.071, 1.09, -0.225], [0.083, 1.185, -0.18], [0.095, 1.235, -0.08], [0.1, 1.228, 0.03], [0.105, 1.17, 0.14], [0.115, 1.08, 0.208],
  [0.135, 0.98, 0.228], [0.175, 0.885, 0.205], [0.222, 0.815, 0.11], [0.225, 0.775, -0.02], [0.18, 0.765, -0.14], [0.12, 0.775, -0.225], [0.09, 0.785, -0.275],
])).getPoints(200), 81);
const [X, Y] = [[-1, 0, 0], [0, -1, 0]];
const WORN_WIDTH = vec([X, X, X, X, X, X, X, [-0.8, -0.6, 0], Y, Y, Y, Y, [-0.4, -0.9, 0]]);

const found = straps.map((s) => {
  // Work on his left side; the right one is mirrored there and back
  const mirror = (v) => v.clone().setX(v.x * s.side);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => mirror(p).toArray()), 3));
  geometry.setIndex(index);
  const f = findStrap(geometry, new THREE.Matrix4(), [s.first]);
  if (f.reason) throw new Error(f.reason);
  let { line, along } = f;
  if (line[0].y < line[line.length - 1].y) { line = [...line].reverse(); along = along.map((t) => (t < 0 ? t : 1 - t)); }
  // The last bit folds back through a buckle; follow the strap only as far as the fold
  let low = 0;
  line.forEach((p, i) => { if (p.y < line[low].y) low = i; });
  const end = low / (line.length - 1);
  const from = rail(line.slice(0, low + 1), vec([X, X]));
  return { ...s, mirror, along, end, from };
});

// The strap over the lid is a loose piece of its own
const lid = [...bounds].find(([id, { box }]) => {
  const s = box.getSize(new THREE.Vector3());
  return !straps.some((x) => x.id === id) && Math.abs(box.min.x + box.max.x) < 0.01 && s.x < 0.05 && s.y > 0.2;
})?.[0];

const parts = { Pack: { position: [], normal: [], uv: [], index: [] } };
const emit = (name, i, p, n, seen) => {
  const part = (parts[name] ??= { position: [], normal: [], uv: [], index: [] });
  if (!seen.has(i)) {
    seen.set(i, part.position.length / 3);
    part.position.push(...p.clone().sub(ORIGIN).toArray());
    part.normal.push(...n.toArray());
    part.uv.push(...uvs[i]);
  }
  part.index.push(seen.get(i));
};
/** Moves a point from its place along one line to the same place along another. */
const carry = (s, i, to, t, narrow = 1) => {
  const a = s.from(Math.min(1, s.along[i] / s.end));
  const b = to(t);
  const move = (v) => new THREE.Vector3().addScaledVector(b.T, v.dot(a.T)).addScaledVector(b.W, v.dot(a.W) * narrow).addScaledVector(b.N, v.dot(a.N));
  const off = s.mirror(points[i]).sub(a.p);
  // The line has been stretched, so distance along it is already in `t`
  off.addScaledVector(a.T, -off.dot(a.T));
  return [s.mirror(b.p.clone().add(move(off))), s.mirror(move(s.mirror(normals[i])).normalize())];
};

const packSeen = new Map();
const lidSeen = new Map();
const worn = rail(WORN, WORN_WIDTH);
for (const s of found) s.seen = new Map();
for (let t = 0; t < index.length; t += 3) {
  const ids = [index[t], index[t + 1], index[t + 2]];
  const s = found.find((x) => x.id === piece[ids[0]]);
  for (const i of ids) {
    if (piece[i] === lid) emit('LidStrap', i, points[i], normals[i], lidSeen);
    else if (!s) emit('Pack', i, points[i], normals[i], packSeen);
    else emit(`ShoulderStrap_${s.side > 0 ? 'L' : 'R'}`, i, ...carry(s, i, worn, Math.min(1, s.along[i] / s.end)), s.seen);
  }
}
// Loose webbing: the spare length left hanging from each lower strap anchor, cut from the strap itself
const [A, B] = [0.3, 0.75];
const TAIL = resample(vec([[0.15, 0.775, -0.225], [0.158, 0.7, -0.222], [0.165, 0.62, -0.225], [0.168, 0.5, -0.225]]), 40);
const tail = rail(TAIL, vec([X, X]));
for (const s of found) {
  const seen = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const ids = [index[t], index[t + 1], index[t + 2]];
    if (piece[ids[0]] !== s.id || ids.some((i) => s.along[i] / s.end < A || s.along[i] / s.end > B)) continue;
    for (const i of ids) emit(`LooseStrap_${s.side > 0 ? 'L' : 'R'}`, i, ...carry(s, i, tail, (s.along[i] / s.end - A) / (B - A), 0.6), seen);
  }
}

const doc = new Document();
doc.getRoot().getAsset().copyright = 'Old Soviet Backpack by TwilightFox (sketchfab.com/twilightfox), CC BY 4.0, modified by Asset Bench';
doc.createExtension(EXTTextureWebP).setRequired(true);
const buffer = doc.createBuffer();
const old = prim.getMaterial();
const shrink = async (texture, size, quality) => doc.createTexture(texture.getName()).setMimeType('image/webp')
  .setImage(new Uint8Array(await sharp(Buffer.from(texture.getImage())).resize(size, size).webp({ quality }).toBuffer()));
const orm = await shrink(old.getMetallicRoughnessTexture(), 512, 80);
const material = doc.createMaterial('Canvas').setDoubleSided(true)
  .setBaseColorTexture(await shrink(old.getBaseColorTexture(), 1024, 84))
  .setNormalTexture(await shrink(old.getNormalTexture(), 1024, 84)).setNormalScale(old.getNormalScale())
  .setMetallicRoughnessTexture(orm).setMetallicFactor(old.getMetallicFactor()).setRoughnessFactor(old.getRoughnessFactor());
if (old.getOcclusionTexture() === old.getMetallicRoughnessTexture()) material.setOcclusionTexture(orm);
const scene = doc.createScene('OldSovietBackpack');
for (const [name, part] of Object.entries(parts)) {
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const made = doc.createPrimitive().setMaterial(material).setIndices(accessor('SCALAR', new Uint16Array(part.index)))
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(part.position)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(part.normal)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(part.uv)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(made)));
  console.log(name, part.index.length / 3, 'triangles,', part.position.length / 3, 'points');
}
await io.write(`${DIR}/sample-soviet-pack.glb`, doc);
