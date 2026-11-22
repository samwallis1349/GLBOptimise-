// 🧬 Character Factory - the model work, all on AssetBench's own tools (17 Nov 2026, user: "no blender"; "use
// assetbench api"): glTF-Transform (as the site's API, worker/api) for reading, repairs and exports, AssetBench's own
// FBX writer (src/shared/fbx) for every FBX, and three.js in headless Chromium (as the render script) to read FBX / OBJ.
// Habitat server/characterFactory.js runs it; each mode prints one JSON line.
//
//   node char-model.mjs import   --in <file> --out <glb>       GLB / GLTF (+ .bin, images) / FBX / OBJ (+ .mtl) -> GLB
//   node char-model.mjs inspect  --in <glb>                    geometry, materials, UVs, skeleton, clips, size, integrity
//   node char-model.mjs process  --in <glb> --dir <folder> [--slots <json>] [--strip-rig 1]
//        only what's broken is repaired; upright, real-world size, centred, feet on the ground ->
//        model-textured.glb/.fbx (static, rest pose) and, if rigged: character-rigged.glb/.fbx, animations/<clip>.glb/.fbx,
//        character-animated.glb/.fbx (every clip on the one rig)
//   node char-model.mjs combine  --in <rigged glb> --dir <folder>   animations/*.glb onto one rig -> character-animated.*
//   node char-model.mjs maps     --in <glb> --dir <folder>     textures/BaseColour|Normal|Roughness|Metallic|AmbientOcclusion|Emissive.png
//   node char-model.mjs ready    --in <animated glb> --out <glb> [--tris 30000] [--tex 1024]
//        the drop-in character (17 Nov, user: "works out of box ... the glb with all animations ... as a finished
//        character"): every clip, Idle first and named Idle / Walk / HitReaction ..., game-weight mesh and textures,
//        plain glTF (no compression extensions) so any engine or viewer opens it
// Nothing is invented: a map, clip or export that can't be made is reported, never faked.
import fs from 'node:fs';
import path from 'node:path';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, dedup, dequantize, normals, prune, simplify, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import { documentToFbx } from '../../src/shared/fbx/glbToFbx.js';
import { optimiseAnimations } from '../../src/tools/animation-optimiser/AnimationOptimiserEngine.js';
import { buildOptions } from '../../src/tools/animation-optimiser/config/presets.js';

const MODE = process.argv[2];
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const notes = [];
const checks = [];
const check = (area, level, title, detail = '', file = null) => checks.push({ area, level, title, detail, file });

const quiet = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS);
try { const { MeshoptDecoder, MeshoptEncoder } = await import('meshoptimizer'); await MeshoptDecoder.ready; await MeshoptEncoder.ready; io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder }); } catch { /* not installed */ }
try { const draco = (await import('draco3dgltf')).default; io.registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() }); } catch { /* not installed */ }
const read = async (p) => (await io.read(p)).setLogger(quiet);
const writeGlb = async (doc, p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, await io.writeBinary(doc)); return path.basename(p); };
const toPng = async (bytes) => new Uint8Array(await sharp(bytes).png().toBuffer());
async function writeFbx(doc, p) {
  try {
    const { bytes, notes: n } = await documentToFbx(doc, { toPng });
    fs.writeFileSync(p, bytes);
    for (const x of n ?? []) if (!notes.includes(`FBX: ${x}`)) notes.push(`FBX: ${x}`);
    return path.basename(p);
  } catch (e) { notes.push(`${path.basename(p)} not made: ${e.message}`); return null; }
}

// ── maths (glTF column-major 4x4) ──
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const pt = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const dir3 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
const quat = (axis, deg) => { const h = (deg * Math.PI) / 360, s = Math.sin(h); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)]; };
const qNorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
function qFromTo(u, v) {
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (dot > 0.999999) return [0, 0, 0, 1];
  if (dot < -0.999999) {
    const ax = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cx = [u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]];
    const l = Math.hypot(...cx) || 1;
    return [cx[0] / l, cx[1] / l, cx[2] / l, 0];
  }
  const cx = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return qNorm([cx[0], cx[1], cx[2], 1 + dot]);
}
function qFromMat(m) {
  const sx = Math.hypot(m[0], m[1], m[2]) || 1, sy = Math.hypot(m[4], m[5], m[6]) || 1, sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const r00 = m[0] / sx, r10 = m[1] / sx, r20 = m[2] / sx;
  const r01 = m[4] / sy, r11 = m[5] / sy, r21 = m[6] / sy;
  const r02 = m[8] / sz, r12 = m[9] / sz, r22 = m[10] / sz;
  const tr = r00 + r11 + r22;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return qNorm([(r21 - r12) / s, (r02 - r20) / s, (r10 - r01) / s, 0.25 * s]); }
  if (r00 > r11 && r00 > r22) { const s = Math.sqrt(1 + r00 - r11 - r22) * 2; return qNorm([0.25 * s, (r01 + r10) / s, (r02 + r20) / s, (r21 - r12) / s]); }
  if (r11 > r22) { const s = Math.sqrt(1 + r11 - r00 - r22) * 2; return qNorm([(r01 + r10) / s, 0.25 * s, (r12 + r21) / s, (r02 - r20) / s]); }
  const s = Math.sqrt(1 + r22 - r00 - r11) * 2;
  return qNorm([(r02 + r20) / s, (r12 + r21) / s, 0.25 * s, (r10 - r01) / s]);
}
function invertMat4(m) {
  const o = new Array(16);
  o[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  o[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  o[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  o[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  o[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  o[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  o[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  o[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  o[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  o[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  o[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  o[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  o[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  o[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  o[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  o[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  let det = m[0] * o[0] + m[1] * o[4] + m[2] * o[8] + m[3] * o[12];
  if (Math.abs(det) < 1e-12) return I4.slice();
  det = 1 / det;
  return o.map((x) => x * det);
}

const sceneOf = (doc) => doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
function meshNodes(doc) {
  const out = [];
  sceneOf(doc)?.traverse((n) => { if (n.getMesh()) out.push(n); });
  return out;
}
/** Each vertex where it really is: skinned meshes through their joints (world = Σ w · joint · inverseBind · v). */
function worldVerts(node, prim, withNormals = false) {
  const pos = prim.getAttribute('POSITION');
  if (!pos) return { p: new Float32Array(0) };
  const n = pos.getCount();
  const p = new Float32Array(n * 3);
  const nor = withNormals && prim.getAttribute('NORMAL');
  const q = nor ? new Float32Array(n * 3) : null;
  const skin = node.getSkin();
  const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
  const v = [0, 0, 0], nv = [0, 0, 0], j = [0, 0, 0, 0], w = [0, 0, 0, 0];
  if (skin && J && W) {
    const ibm = skin.getInverseBindMatrices()?.getArray();
    const mats = skin.listJoints().map((jn, i) => mul(jn.getWorldMatrix(), ibm ? Array.from(ibm.slice(i * 16, i * 16 + 16)) : I4));
    for (let i = 0; i < n; i++) {
      pos.getElement(i, v); J.getElement(i, j); W.getElement(i, w);
      const m = new Array(16).fill(0);
      let tw = 0;
      for (let k = 0; k < 4; k++) if (w[k] > 0 && mats[j[k]]) { tw += w[k]; for (let e = 0; e < 16; e++) m[e] += mats[j[k]][e] * w[k]; }
      const M = tw > 1e-6 ? m.map((x) => x / tw) : node.getWorldMatrix();
      const r = pt(M, v[0], v[1], v[2]); p.set(r, i * 3);
      if (q) { nor.getElement(i, nv); const d = dir3(M, nv[0], nv[1], nv[2]); const l = Math.hypot(...d) || 1; q.set([d[0] / l, d[1] / l, d[2] / l], i * 3); }
    }
  } else {
    const M = node.getWorldMatrix();
    for (let i = 0; i < n; i++) {
      pos.getElement(i, v); p.set(pt(M, v[0], v[1], v[2]), i * 3);
      if (q) { nor.getElement(i, nv); const d = dir3(M, nv[0], nv[1], nv[2]); const l = Math.hypot(...d) || 1; q.set([d[0] / l, d[1] / l, d[2] / l], i * 3); }
    }
  }
  return { p, q };
}
function bounds(doc) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const node of meshNodes(doc)) for (const prim of node.getMesh().listPrimitives()) {
    const { p } = worldVerts(node, prim);
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { if (p[i + k] < lo[k]) lo[k] = p[i + k]; if (p[i + k] > hi[k]) hi[k] = p[i + k]; }
  }
  return { lo, hi, size: hi.map((x, i) => x - lo[i]) };
}
const triCount = (prim) => (prim.getMode() === 4 ? (prim.getIndices()?.getCount() ?? prim.getAttribute('POSITION')?.getCount() ?? 0) / 3 : 0);

const HUMANOID = [/hips|pelvis/i, /spine/i, /head/i, /(left|_l\b|\.l\b|^l_).*(arm|shoulder)|(arm|shoulder).*(left|_l\b|\.l\b)/i, /(right|_r\b|\.r\b|^r_).*(arm|shoulder)|(arm|shoulder).*(right|_r\b|\.r\b)/i, /(up)?leg|thigh/i, /foot|ankle/i, /hand|wrist/i];
const jointsOf = (doc) => [...new Set(doc.getRoot().listSkins().flatMap((s) => s.listJoints()))];
const findJoint = (joints, re) => joints.find((j) => re.test(j.getName()));
const wpos = (n) => { const m = n.getWorldMatrix(); return [m[12], m[13], m[14]]; };

/** Which way the head points: joints when there are any, else a model clearly lying on its front/back. */
function upAxis(doc, size) {
  const joints = jointsOf(doc);
  const head = findJoint(joints, /head/i), hips = findJoint(joints, /hips|pelvis/i);
  if (head && hips) {
    const d = wpos(head).map((x, i) => x - wpos(hips)[i]);
    const i = [0, 1, 2].reduce((a, b) => (Math.abs(d[b]) > Math.abs(d[a]) ? b : a), 0);
    return { axis: i, sign: d[i] >= 0 ? 1 : -1, sure: true };
  }
  if (size[2] > 1.3 * size[1] && size[2] > size[0]) return { axis: 2, sign: 1, sure: false };
  return { axis: 1, sign: 1, sure: false };
}
function restPose(doc) {
  const joints = jointsOf(doc);
  const up = findJoint(joints, /(left|_l\b|\.l\b|^l_).*(upper_?arm|arm\b)|(upper_?arm|arm).*(left|_l\b|\.l\b)/i) ?? findJoint(joints, /upper_?arm|^arm/i);
  const low = up?.listChildren().find((c) => joints.includes(c));
  if (!up || !low) return null;
  const d = wpos(low).map((x, i) => x - wpos(up)[i]);
  const l = Math.hypot(...d);
  if (l < 1e-9) return null;
  const ang = (Math.asin(Math.max(-1, Math.min(1, -d[1] / l))) * 180) / Math.PI;
  return { pose: ang < 18 ? 'T-pose' : ang < 65 ? 'A-pose' : 'arms down', arm_angle: +ang.toFixed(1) };
}
/**
 * Converts a rigged humanoid character's rest/bind pose into a horizontal T-pose (0° arms)
 * by rotating upper-arm joints in local space, baking the skinned vertices into the new bind pose,
 * updating inverseBindMatrices, and compensating any animation rotation tracks on those joints.
 */
async function applyTPose(doc) {
  const joints = jointsOf(doc);
  if (!joints.length) return { changed: false, reason: 'No skeleton found' };
  await doc.transform(dequantize());
  const pairs = [
    findJoint(joints, /(left|_l\b|\.l\b|^l_).*(upper_?arm|arm\b)|(upper_?arm|arm).*(left|_l\b|\.l\b)/i),
    findJoint(joints, /(right|_r\b|\.r\b|^r_).*(upper_?arm|arm\b)|(upper_?arm|arm).*(right|_r\b|\.r\b)/i),
  ].filter(Boolean);
  if (!pairs.length) return { changed: false, reason: 'No left/right upper-arm joints found' };

  const localDeltas = new Map();
  for (const arm of pairs) {
    const child = arm.listChildren().find((c) => joints.includes(c));
    if (!child) continue;
    const d = wpos(child).map((x, i) => x - wpos(arm)[i]);
    const len = Math.hypot(...d);
    if (len < 1e-6) continue;
    const u = [d[0] / len, d[1] / len, d[2] / len];
    const target = [u[0] >= 0 ? 1 : -1, 0, 0];
    if (Math.abs(u[1]) < 0.03 && Math.abs(u[2]) < 0.05) continue;
    const qWorld = qFromTo(u, target);
    const parentMat = arm.getParentNode()?.getWorldMatrix() ?? I4;
    const qParent = qFromMat(parentMat);
    const qLocalDelta = qMul(qConj(qParent), qMul(qWorld, qParent));
    arm.setRotation(qNorm(qMul(qLocalDelta, arm.getRotation())));
    localDeltas.set(arm, qLocalDelta);
  }
  if (!localDeltas.size) return { changed: false, rest: restPose(doc), reason: 'Already in T-pose' };

  // Bake skinned vertices into the new T-pose bind positions & update inverseBindMatrices
  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  for (const node of meshNodes(doc)) {
    const skin = node.getSkin();
    if (!skin) continue;
    const invNode = invertMat4(node.getWorldMatrix());
    for (const prim of node.getMesh().listPrimitives()) {
      const { p, q } = worldVerts(node, prim, true);
      const posArr = new Float32Array(p.length);
      const normArr = q ? new Float32Array(q.length) : null;
      for (let i = 0; i < p.length; i += 3) {
        posArr.set(pt(invNode, p[i], p[i + 1], p[i + 2]), i);
        if (normArr) {
          const d = dir3(invNode, q[i], q[i + 1], q[i + 2]);
          const l = Math.hypot(...d) || 1;
          normArr.set([d[0] / l, d[1] / l, d[2] / l], i);
        }
      }
      prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf));
      if (normArr) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf));
    }
    const ibmAcc = skin.getInverseBindMatrices();
    const skinJoints = skin.listJoints();
    const ibmArr = new Float32Array(skinJoints.length * 16);
    for (let i = 0; i < skinJoints.length; i++) {
      const m = mul(invertMat4(skinJoints[i].getWorldMatrix()), node.getWorldMatrix());
      ibmArr.set(m, i * 16);
    }
    if (ibmAcc) ibmAcc.setArray(ibmArr);
    else skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibmArr).setBuffer(buf));
  }

  // Compensate animation rotation tracks on the rotated joints so clips keep their exact motion
  const adjustedSamplers = new Set();
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      const target = ch.getTargetNode();
      const qDelta = localDeltas.get(target);
      if (!qDelta || ch.getTargetPath() !== 'rotation') continue;
      const sampler = ch.getSampler();
      const out = sampler?.getOutput();
      if (!out || adjustedSamplers.has(sampler)) continue;
      adjustedSamplers.add(sampler);
      const invDelta = qConj(qDelta);
      const arr = out.getArray().slice();
      for (let i = 0; i < arr.length; i += 4) {
        const q = qNorm(qMul(invDelta, [arr[i], arr[i + 1], arr[i + 2], arr[i + 3]]));
        arr[i] = q[0]; arr[i + 1] = q[1]; arr[i + 2] = q[2]; arr[i + 3] = q[3];
      }
      out.setArray(arr);
    }
  }
  const rest = restPose(doc);
  notes.push(`T-pose applied (${localDeltas.size} upper-arm joints aligned; rest arm angle ${rest?.arm_angle ?? 0}°)`);
  return { changed: true, rest };
}
/** Edge checks per primitive, with vertices joined by position (UV seams split them). */
function integrity(doc) {
  const r = { degenerate: 0, flipped: 0, open_edges: 0, non_manifold: 0, unused_verts: 0, edges: 0 };
  for (const node of meshNodes(doc)) for (const prim of node.getMesh().listPrimitives()) {
    if (prim.getMode() !== 4) continue;
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: pos.getCount() }, (_, i) => i);
    const key = new Int32Array(pos.getCount());
    const map = new Map();
    const v = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); const k = `${Math.round(v[0] * 1e5)},${Math.round(v[1] * 1e5)},${Math.round(v[2] * 1e5)}`; if (!map.has(k)) map.set(k, map.size); key[i] = map.get(k); }
    const used = new Uint8Array(pos.getCount());
    const dirs = new Map();
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = key[idx[t]], b = key[idx[t + 1]], c = key[idx[t + 2]];
      used[idx[t]] = used[idx[t + 1]] = used[idx[t + 2]] = 1;
      if (a === b || b === c || a === c) { r.degenerate++; continue; }
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = `${x}>${y}`; dirs.set(k, (dirs.get(k) ?? 0) + 1); }
    }
    const und = new Map();
    for (const [k, n] of dirs) {
      if (n > 1) r.flipped += n - 1;
      const [x, y] = k.split('>').map(Number);
      const u = x < y ? `${x}-${y}` : `${y}-${x}`;
      und.set(u, (und.get(u) ?? 0) + n);
    }
    for (const n of und.values()) { r.edges++; if (n === 1) r.open_edges++; else if (n > 2) r.non_manifold++; }
    r.unused_verts += used.reduce((s, x) => s + (x ? 0 : 1), 0);
  }
  return r;
}
function unweighted(doc) {
  let n = 0, all = 0;
  for (const node of meshNodes(doc)) if (node.getSkin()) for (const prim of node.getMesh().listPrimitives()) {
    const W = prim.getAttribute('WEIGHTS_0');
    if (!W) { n += prim.getAttribute('POSITION')?.getCount() ?? 0; continue; }
    const w = [0, 0, 0, 0];
    for (let i = 0; i < W.getCount(); i++) { W.getElement(i, w); all++; if (w[0] + w[1] + w[2] + w[3] < 1e-4) n++; }
  }
  return { n, all };
}
const clipSeconds = (a) => Math.max(0, ...a.listSamplers().map((s) => { const t = s.getInput()?.getArray(); return t?.length ? t[t.length - 1] - t[0] : 0; }));
async function texInfo(t) {
  if (!t) return null;
  try { const m = await sharp(Buffer.from(t.getImage())).metadata(); return { size: [m.width, m.height], mime: t.getMimeType() }; } catch { return { size: null, mime: t.getMimeType() }; }
}

// ── import: anything to GLB ──
async function importModel() {
  let src = arg('in');
  const out = arg('out');
  if (/\.zip$/i.test(src)) { // a model with its textures zipped: unpacked flat beside it (names only, nothing outside the folder)
    const { unzipSync } = await import('fflate');
    const files = unzipSync(new Uint8Array(fs.readFileSync(src)));
    const dir = path.dirname(src);
    let model = null;
    for (const [name, bytes] of Object.entries(files)) {
      const base = path.basename(name);
      if (!base || name.endsWith('/') || /^(__MACOSX|\.)/.test(base)) continue;
      fs.writeFileSync(path.join(dir, base), bytes);
      if (/\.(glb|gltf|fbx|obj)$/i.test(base) && (!model || /\.(glb|fbx)$/i.test(base))) model = base;
    }
    if (!model) throw new Error('No GLB, GLTF, FBX or OBJ inside the ZIP');
    notes.push(`Unzipped: ${model} and ${Object.keys(files).length - 1} other file(s)`);
    src = path.join(dir, model);
  }
  const ext = path.extname(src).toLowerCase();
  if (ext === '.glb' || ext === '.gltf') {
    const doc = await read(src); // .gltf: its .bin and images are read from beside it
    await writeGlb(doc, out);
    return { ok: true, from: ext.slice(1).toUpperCase(), clips: doc.getRoot().listAnimations().length };
  }
  if (ext !== '.fbx' && ext !== '.obj') throw new Error(`${ext} isn't supported (GLB, GLTF, FBX or OBJ)`);
  // FBX / OBJ: three.js's loaders and glTF exporter in headless Chromium (Convert Files does the same in the browser).
  const { chromium } = await import('playwright');
  const THREE = path.resolve('node_modules/three');
  const ORIGIN = 'http://char.import';
  const dir = path.dirname(src);
  const mtl = ext === '.obj' ? fs.readdirSync(dir).find((f) => f.toLowerCase().endsWith('.mtl')) : null;
  const page = `<!doctype html><html><body><script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
try {
  const m = new THREE.LoadingManager();
  m.setURLModifier((u) => (/^(blob|data):/.test(u) ? u : '${ORIGIN}/f/' + encodeURIComponent(decodeURIComponent(u.split(/[\\\\/]/).pop()))));
  const url = '${ORIGIN}/f/' + encodeURIComponent(${JSON.stringify(path.basename(src))});
  let obj, clips = [];
  if (${JSON.stringify(ext)} === '.fbx') { obj = await new FBXLoader(m).loadAsync(url); clips = obj.animations ?? []; }
  else {
    const l = new OBJLoader(m);
    ${mtl ? `const mats = await new MTLLoader(m).loadAsync('${ORIGIN}/f/' + encodeURIComponent(${JSON.stringify(mtl)})); mats.preload(); l.setMaterials(mats);` : ''}
    obj = await l.loadAsync(url);
  }
  // Textures have to be decoded before the exporter can embed them.
  const maps = []; obj.traverse((o) => [].concat(o.material ?? []).forEach((mt) => ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((k) => mt[k] && maps.push(mt[k]))));
  await Promise.all(maps.map((t) => new Promise((ok) => { if (t.image?.complete !== false) return ok(); t.image.onload = ok; t.image.onerror = ok; setTimeout(ok, 15000); })));
  // A texture whose file wasn't uploaded has no pixels: taken off (and reported), never exported empty.
  const lost = new Set();
  obj.traverse((o) => [].concat(o.material ?? []).forEach((mt) => ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'specularMap', 'bumpMap', 'alphaMap', 'displacementMap', 'lightMap'].forEach((k) => {
    const t = mt[k]; if (!t) return;
    const im = t.image; const w = im?.naturalWidth ?? im?.width ?? 0;
    if (!im || !w) { lost.add((mt.name || 'material') + ' ' + k); mt[k] = null; mt.needsUpdate = true; }
  })));
  const glb = await new GLTFExporter().parseAsync(obj, { binary: true, animations: clips, onlyVisible: true, embedImages: true });
  window.lost = [...lost];
  await fetch('${ORIGIN}/out', { method: 'POST', body: glb });
  window.done = { ok: true, clips: clips.length, textures: maps.length };
} catch (e) { window.done = { ok: false, error: String(e?.message ?? e) }; }
</script></body></html>`;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage();
    const missing = new Set();
    await p.route(`${ORIGIN}/**`, async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: page });
      if (u.pathname === '/out') { fs.writeFileSync(out, route.request().postDataBuffer()); return route.fulfill({ status: 200, body: 'ok' }); }
      if (u.pathname.startsWith('/three/')) {
        const f = path.join(THREE, u.pathname.slice(7));
        if (f.startsWith(THREE) && fs.existsSync(f)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) });
      }
      if (u.pathname.startsWith('/f/')) {
        const name = path.basename(decodeURIComponent(u.pathname.slice(3)));
        const hit = fs.readdirSync(dir).find((f) => f.toLowerCase() === name.toLowerCase());
        if (hit) return route.fulfill({ body: fs.readFileSync(path.join(dir, hit)) });
        missing.add(name);
      }
      return route.fulfill({ status: 404, body: '' });
    });
    await p.goto(`${ORIGIN}/index.html`);
    await p.waitForFunction(() => window.done, null, { timeout: 600000 });
    const r = await p.evaluate(() => window.done);
    const lost = await p.evaluate(() => window.lost ?? []);
    if (lost.length) notes.push(`${lost.length} texture${lost.length === 1 ? '' : 's'} missing from the upload, so left off: ${lost.slice(0, 6).join(', ')}${lost.length > 6 ? '…' : ''}`);
    if (!r.ok) throw new Error(r.error);
    if (missing.size) notes.push(`Not found beside the model (upload them with it): ${[...missing].slice(0, 8).join(', ')}`);
    return { ok: true, from: ext.slice(1).toUpperCase(), clips: r.clips, notes };
  } finally { await b.close(); }
}

// ── inspect ──
async function inspect() {
  const src = arg('in');
  const doc = await read(src);
  const root = doc.getRoot();
  const nodes = meshNodes(doc);
  const prims = nodes.flatMap((n) => n.getMesh().listPrimitives());
  const { lo, hi, size } = bounds(doc);
  const mats = {};
  for (const m of root.listMaterials()) {
    const e = {};
    for (const [k, fn] of [['BaseColour', 'getBaseColorTexture'], ['Normal', 'getNormalTexture'], ['MetallicRoughness', 'getMetallicRoughnessTexture'], ['AmbientOcclusion', 'getOcclusionTexture'], ['Emissive', 'getEmissiveTexture']]) { const i = await texInfo(m[fn]()); if (i) e[k] = i; }
    mats[m.getName() || `material ${Object.keys(mats).length + 1}`] = e;
  }
  const joints = jointsOf(doc);
  const human = HUMANOID.filter((re) => joints.some((j) => re.test(j.getName()))).length;
  const uw = unweighted(doc);
  const up = upAxis(doc, size);
  const big = Math.max(...size);
  return {
    ok: true, file: path.basename(src), bytes: fs.statSync(src).size, meshes: nodes.length,
    triangles: Math.round(prims.reduce((s, p) => s + triCount(p), 0)), vertices: prims.reduce((s, p) => s + (p.getAttribute('POSITION')?.getCount() ?? 0), 0),
    materials: mats, textures: root.listTextures().length,
    no_uv: [...new Set(nodes.filter((n) => n.getMesh().listPrimitives().some((p) => !p.getAttribute('TEXCOORD_0'))).map((n) => n.getName() || n.getMesh().getName() || 'part'))],
    skeleton: joints.length ? { bones: joints.length, humanoid: human >= 6, humanoid_parts: human, skinned_meshes: nodes.filter((n) => n.getSkin()).length, rest: restPose(doc), unweighted: uw.n } : null,
    clips: root.listAnimations().map((a) => ({ name: a.getName() || 'clip', seconds: +clipSeconds(a).toFixed(2), channels: a.listChannels().length })),
    size: size.map((x) => +x.toFixed(3)), height: +size[1].toFixed(3),
    upright: up.axis === 1 && up.sign === 1, centred: Math.abs((lo[0] + hi[0]) / 2) < 0.05 * big && Math.abs((lo[2] + hi[2]) / 2) < 0.05 * big && Math.abs(lo[1]) < 0.02 * big,
    integrity: integrity(doc),
  };
}

// ── process ──
/** The mesh in its rest pose with no skeleton: skinned vertices baked where they stand, joints and clips removed. */
async function staticCopy(doc) {
  const s = cloneDocument(doc).setLogger(quiet);
  await s.transform(dequantize());
  const scene = sceneOf(s);
  for (const node of meshNodes(s)) {
    if (!node.getSkin()) continue;
    for (const prim of node.getMesh().listPrimitives()) {
      const { p, q } = worldVerts(node, prim, true);
      const buf = s.getRoot().listBuffers()[0];
      prim.setAttribute('POSITION', s.createAccessor().setType('VEC3').setArray(p).setBuffer(buf));
      if (q) prim.setAttribute('NORMAL', s.createAccessor().setType('VEC3').setArray(q).setBuffer(buf));
      for (const a of prim.listSemantics()) if (/^(JOINTS|WEIGHTS)_|^TANGENT$/.test(a)) prim.setAttribute(a, null);
    }
    node.setSkin(null);
    node.getParentNode()?.removeChild(node);
    scene.addChild(node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]));
  }
  for (const a of s.getRoot().listAnimations()) a.dispose();
  for (const k of s.getRoot().listSkins()) k.dispose();
  await s.transform(prune());
  return s;
}
async function onlyClip(doc, i) {
  const c = cloneDocument(doc).setLogger(quiet);
  c.getRoot().listAnimations().forEach((a, k) => { if (k !== i) a.dispose(); });
  await c.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.ANIMATION_SAMPLER] }));
  return c;
}
async function processModel() {
  const src = arg('in'), out = arg('dir');
  const slots = arg('slots') ? JSON.parse(fs.readFileSync(arg('slots'), 'utf8')).map(([k, re]) => [k, new RegExp(re, 'i')]) : [];
  fs.mkdirSync(path.join(out, 'animations'), { recursive: true });
  let doc = await read(src);
  const root = doc.getRoot();
  if (!meshNodes(doc).length) throw new Error('No meshes in the file');
  if (arg('strip-rig') === '1' && root.listSkins().length) { // re-rigged elsewhere (Meshy): keep only the mesh, in its rest pose
    doc = await staticCopy(doc);
    notes.push('Existing skeleton set aside for re-rigging (the original upload is kept untouched)');
  }
  const R = doc.getRoot();
  const rigged = R.listSkins().length > 0 && meshNodes(doc).some((n) => n.getSkin());
  // 1 Repairs - only what's broken; the look is left alone.
  const before = integrity(doc);
  await doc.transform(dedup());
  let degenerate = 0;
  for (const node of meshNodes(doc)) for (const prim of node.getMesh().listPrimitives()) {
    const ix = prim.getIndices();
    if (prim.getMode() !== 4 || !ix) continue;
    const a = ix.getArray(), pos = prim.getAttribute('POSITION');
    const keep = [];
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    for (let t = 0; t + 2 < a.length; t += 3) {
      pos.getElement(a[t], A); pos.getElement(a[t + 1], B); pos.getElement(a[t + 2], C);
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      if (a[t] === a[t + 1] || a[t + 1] === a[t + 2] || a[t] === a[t + 2] || area < 1e-12) { degenerate++; continue; }
      keep.push(a[t], a[t + 1], a[t + 2]);
    }
    if (keep.length !== a.length) ix.setArray(a.constructor === Uint16Array && Math.max(...keep) < 65536 ? Uint16Array.from(keep) : Uint32Array.from(keep));
  }
  if (degenerate) notes.push(`Removed ${degenerate} zero-area triangle${degenerate === 1 ? '' : 's'}`);
  const noNormals = meshNodes(doc).flatMap((n) => n.getMesh().listPrimitives()).filter((p) => !p.getAttribute('NORMAL')).length;
  if (noNormals) { await doc.transform(normals({ overwrite: false })); notes.push(`Added normals to ${noNormals} part${noNormals === 1 ? '' : 's'} that had none`); }
  const after = integrity(doc);
  const mixed = after.flipped > Math.max(3, after.edges * 0.002);
  check('geometry', mixed ? 'warn' : 'ok', mixed ? `${after.flipped} edges where neighbouring faces point opposite ways` : 'Normals and face directions consistent', mixed ? 'left as they are - some models (cloth, hair cards) rely on it; check it in your engine' : '');
  check('geometry', after.non_manifold ? 'warn' : 'ok', after.non_manifold ? `${after.non_manifold} edges shared by 3+ faces` : 'Mesh integrity: no edges shared by 3+ faces', after.open_edges ? `${after.open_edges} open edges (normal for clothes, eyes and hair)` : '');
  if (before.unused_verts) notes.push(`${before.unused_verts} vertices no triangle uses (harmless, left in)`);
  // 2 Upright, real-world size, centred, feet on the ground: one parent node over everything - no vertex is reshaped.
  let { size } = bounds(doc);
  const up = upAxis(doc, size);
  const scene = sceneOf(doc);
  const holder = doc.createNode('Character');
  for (const c of scene.listChildren()) { scene.removeChild(c); holder.addChild(c); }
  scene.addChild(holder);
  if (!(up.axis === 1 && up.sign === 1)) {
    const q = up.axis === 1 ? quat([1, 0, 0], 180) : up.axis === 2 ? quat([1, 0, 0], up.sign > 0 ? -90 : 90) : quat([0, 0, 1], up.sign > 0 ? 90 : -90);
    holder.setRotation(q);
    notes.push(`Stood upright: its head pointed along ${up.sign < 0 ? '-' : '+'}${'XYZ'[up.axis]}${up.sure ? '' : ' (no skeleton to tell head from feet - check it)'}`);
  }
  ({ size } = bounds(doc));
  if (size[1] > 50 || size[1] < 0.1) {
    const s = 1.8 / Math.max(size[1], 1e-9);
    holder.setScale([s, s, s]);
    notes.push(`Rescaled from ${+size[1].toPrecision(3)} to 1.8 units tall (the file's units looked wrong)`);
  }
  const b = bounds(doc);
  const d = [-(b.lo[0] + b.hi[0]) / 2, -b.lo[1], -(b.lo[2] + b.hi[2]) / 2];
  if (Math.hypot(...d) > 1e-4 * Math.max(1, ...b.size)) { holder.setTranslation(d); notes.push('Centred, feet on the ground'); }
  ({ size } = bounds(doc));
  const report = { ok: true, notes, checks, size: size.map((x) => +x.toFixed(3)), triangles: Math.round(meshNodes(doc).flatMap((n) => n.getMesh().listPrimitives()).reduce((s, p) => s + triCount(p), 0)), rigged, files: [] };
  if (rigged && arg('tpose') === '1') {
    await applyTPose(doc);
  }
  // 3 Static: rest pose, no skeleton.
  const stat = await staticCopy(doc);
  report.files.push(await writeGlb(stat, path.join(out, 'model-textured.glb')));
  const sf = await writeFbx(stat, path.join(out, 'model-textured.fbx'));
  if (sf) report.files.push(sf);
  if (!rigged) return report;
  // 4 The rig kept as it is: checked, exported alone, each clip alone, and every clip together.
  const joints = jointsOf(doc);
  const human = HUMANOID.filter((re) => joints.some((j) => re.test(j.getName()))).length;
  const uw = unweighted(doc);
  report.skeleton = { bones: joints.length, humanoid: human >= 6, rest: restPose(doc), unweighted: uw.n };
  check('skeleton', !uw.n ? 'ok' : uw.n < uw.all * 0.01 ? 'warn' : 'bad', !uw.n ? 'Every vertex is weighted to a bone' : `${uw.n} of ${uw.all} vertices follow no bone`, uw.n ? 'they would stay behind when the character moves' : '');
  if (report.skeleton.rest) notes.push(`Rest pose kept: ${report.skeleton.rest.pose} (upper arms ${report.skeleton.rest.arm_angle}° below level) - re-posing a skinned character changes its bind pose, so it isn't done automatically`);
  const bare = cloneDocument(doc).setLogger(quiet);
  for (const a of bare.getRoot().listAnimations()) a.dispose();
  await bare.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.ANIMATION_SAMPLER] }));
  report.files.push(await writeGlb(bare, path.join(out, 'character-rigged.glb')));
  const rf = await writeFbx(bare, path.join(out, 'character-rigged.fbx'));
  if (rf) report.files.push(rf);
  const used = new Set();
  report.clips = [];
  const anims = doc.getRoot().listAnimations();
  for (let i = 0; i < anims.length; i++) {
    const name = anims[i].getName() || `clip ${i + 1}`;
    if (clipSeconds(anims[i]) < 0.05) { notes.push(`“${name}” has no length - left out`); continue; }
    const slot = slots.find(([k, re]) => !used.has(k) && re.test(name))?.[0];
    let key = slot ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `clip-${i + 1}`);
    while (used.has(key)) key += '-2';
    used.add(key);
    const one = await onlyClip(doc, i);
    one.getRoot().listAnimations()[0]?.setName(key);
    const glb = await writeGlb(one, path.join(out, 'animations', `${key}.glb`));
    const fbx = await writeFbx(one, path.join(out, 'animations', `${key}.fbx`));
    report.clips.push({ slot: key, name, glb, fbx, seconds: +clipSeconds(anims[i]).toFixed(2) });
  }
  if (report.clips.length) {
    const all = cloneDocument(doc).setLogger(quiet);
    const byIndex = all.getRoot().listAnimations();
    for (const c of report.clips) { const a = byIndex.find((x) => x.getName() === c.name); a?.setName(c.slot); }
    report.files.push(await writeGlb(all, path.join(out, 'character-animated.glb')));
    const af = await writeFbx(all, path.join(out, 'character-animated.fbx'));
    if (af) report.files.push(af);
    report.animated = 'character-animated.glb';
  }
  return report;
}

// ── combine: separate clip files (Meshy) onto the one rig ──
async function combine() {
  const base = await read(arg('in'));
  const dir = arg('dir');
  const R = base.getRoot();
  for (const a of R.listAnimations()) a.dispose();
  const byName = new Map();
  sceneOf(base).traverse((n) => byName.set(n.getName(), n));
  const buf = R.listBuffers()[0];
  const copy = (a) => base.createAccessor().setType(a.getType()).setArray(a.getArray().slice()).setNormalized(a.getNormalized()).setBuffer(buf);
  const made = [];
  const ORDER = ['idle', 'walk', 'run', 'attack', 'jump', 'death', 'hit', 'special', 'victory', 'talking']; // Idle first: viewers play the first clip
  const rank = (f) => { const i = ORDER.indexOf(path.basename(f, '.glb')); return i < 0 ? 99 : i; };
  for (const f of fs.readdirSync(path.join(dir, 'animations')).filter((x) => x.endsWith('.glb')).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
    const clip = await read(path.join(dir, 'animations', f));
    await clip.transform(dequantize());
    const src = clip.getRoot().listAnimations()[0];
    if (!src) { notes.push(`${f}: no clip inside`); continue; }
    const anim = base.createAnimation(path.basename(f, '.glb'));
    let miss = 0;
    for (const ch of src.listChannels()) {
      const target = byName.get(ch.getTargetNode()?.getName());
      const s = ch.getSampler();
      if (!target || !s?.getInput() || !s.getOutput()) { miss++; continue; }
      const ns = base.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
      anim.addSampler(ns).addChannel(base.createAnimationChannel().setTargetNode(target).setTargetPath(ch.getTargetPath()).setSampler(ns));
    }
    if (!anim.listChannels().length) { anim.dispose(); notes.push(`${f}: its bones don't match the rig - left out`); continue; }
    if (miss) notes.push(`${f}: ${miss} channels had no matching bone`);
    made.push(anim.getName());
  }
  if (!made.length) throw new Error('No clips to combine');
  const files = [await writeGlb(base, path.join(dir, 'character-animated.glb'))];
  const f = await writeFbx(base, path.join(dir, 'character-animated.fbx'));
  if (f) files.push(f);
  return { ok: true, clips: made, files, notes };
}

// ── maps: the PBR set as separate files ──
async function maps() {
  const doc = await read(arg('in'));
  const out = path.join(arg('dir'), 'textures');
  fs.mkdirSync(out, { recursive: true });
  const mats = doc.getRoot().listMaterials().filter((m) => m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture());
  const many = mats.length > 1;
  const made = [], have = new Set();
  const save = async (img, name, channel) => {
    let s = sharp(Buffer.from(img));
    if (channel != null) s = s.extractChannel(channel).toColourspace('b-w');
    await s.png().toFile(path.join(out, name));
    made.push(name);
  };
  for (const m of mats) {
    const pre = many ? `${(m.getName() || 'Material').replace(/[^A-Za-z0-9]+/g, '_')}_` : '';
    const t = (fn) => m[fn]()?.getImage();
    if (t('getBaseColorTexture')) { await save(t('getBaseColorTexture'), `${pre}BaseColour.png`); have.add('BaseColour'); }
    if (t('getNormalTexture')) { await save(t('getNormalTexture'), `${pre}Normal.png`); have.add('Normal'); }
    if (t('getMetallicRoughnessTexture')) { // glTF packs roughness in green, metallic in blue
      await save(t('getMetallicRoughnessTexture'), `${pre}Roughness.png`, 1); await save(t('getMetallicRoughnessTexture'), `${pre}Metallic.png`, 2);
      have.add('Roughness'); have.add('Metallic');
    }
    if (t('getOcclusionTexture')) { await save(t('getOcclusionTexture'), `${pre}AmbientOcclusion.png`, 0); have.add('AmbientOcclusion'); }
    if (t('getEmissiveTexture')) { await save(t('getEmissiveTexture'), `${pre}Emissive.png`); have.add('Emissive'); }
  }
  const missing = ['BaseColour', 'Normal', 'Roughness', 'Metallic', 'AmbientOcclusion'].filter((k) => !have.has(k));
  if (missing.length) notes.push(`No ${missing.join(', ')} map in the model (it uses flat material values there) - not invented`);
  return { ok: true, made, missing, notes };
}

// ── ready: the drop-in finished character ──
const CLIP_NAMES = { idle: 'Idle', walk: 'Walk', walking: 'Walk', run: 'Run', running: 'Run', attack: 'Attack', jump: 'Jump', death: 'Death', hit: 'HitReaction', special: 'SpecialAbility', victory: 'Victory', talking: 'Talking' };
const ORDER = ['Idle', 'Walk', 'Run', 'Attack', 'Jump', 'Death', 'HitReaction', 'SpecialAbility', 'Victory', 'Talking'];
async function ready() {
  const src = arg('in'), out = arg('out');
  const maxTris = Number(arg('tris') || 30000), maxTex = Number(arg('tex') || 1024);
  const doc = await read(src);
  const R = doc.getRoot();
  await doc.transform(dequantize());
  if (arg('tpose') === '1') await applyTPose(doc);
  // Clip names engines show as they are, Idle first (glTF keeps them in file order; rebuilt in that order).
  const anims = R.listAnimations();
  if (!anims.length) throw new Error('No animations in the file');
  const pascal = (n) => String(n).split('|').filter((p) => !/^(armature|layer\d*|baselayer)$/i.test(p)).pop()?.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toUpperCase()) || 'Clip';
  const used = new Set();
  for (const a of anims) { let n = CLIP_NAMES[a.getName().toLowerCase()] ?? pascal(a.getName()); for (let i = 2; used.has(n); i++) n = `${n.replace(/\d+$/, '')}${i}`; used.add(n); a.setName(n); }
  const rank = (a) => { const i = ORDER.indexOf(a.getName()); return i < 0 ? 99 : i; };
  const sorted = [...anims].sort((a, b) => rank(a) - rank(b));
  for (const a of sorted) { // re-create in order (the old ones disposed)
    const b = doc.createAnimation(a.getName());
    for (const ch of a.listChannels()) { const s = ch.getSampler(); b.addSampler(s); b.addChannel(ch); }
  }
  for (const a of anims) a.dispose();
  // Compress keyframes across all Movement, Combat & Expressive clips (30 fps balanced Douglas-Peucker + constant collapse).
  const animReport = await optimiseAnimations(doc, buildOptions('balanced', { targetFps: 30, collapseConstant: true, removeEmptyClips: false, reduceKeyframes: true }));
  if (animReport.keyframesBefore > animReport.keyframesAfter) {
    notes.push(`Animations compressed: ${animReport.keyframesBefore.toLocaleString('en-GB')} → ${animReport.keyframesAfter.toLocaleString('en-GB')} keyframes`);
  }
  // Game weight: the mesh simplified to about maxTris (UV seams, skin weights and normals kept), textures to maxTex.
  const triangles = () => Math.round(meshNodes(doc).flatMap((n) => n.getMesh().listPrimitives()).reduce((s, p) => s + triCount(p), 0));
  const before = triangles();
  if (before > maxTris * 1.1) {
    const { MeshoptSimplifier } = await import('meshoptimizer');
    await MeshoptSimplifier.ready;
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: maxTris / before, error: 0.01, lockBorder: false }));
    notes.push(`Mesh ${before.toLocaleString('en-GB')} → ${triangles().toLocaleString('en-GB')} triangles`);
  }
  const textures = [];
  for (const t of R.listTextures()) {
    const img = t.getImage();
    if (!img) continue;
    const m = await sharp(Buffer.from(img)).metadata();
    const big = Math.max(m.width ?? 0, m.height ?? 0) > maxTex;
    const isBase = R.listMaterials().some((mt) => mt.getBaseColorTexture() === t || mt.getEmissiveTexture() === t);
    const opaque = !m.hasAlpha || (await sharp(Buffer.from(img)).stats()).channels[3]?.min === 255;
    let pipe = sharp(Buffer.from(img));
    if (big) pipe = pipe.resize(maxTex, maxTex, { fit: 'inside' });
    // Colour maps without transparency as JPEG (every glTF reader takes it); data maps (normal, roughness) stay PNG.
    if (isBase && opaque) { t.setImage(new Uint8Array(await pipe.jpeg({ quality: 90 }).toBuffer())).setMimeType('image/jpeg').setURI(''); }
    else if (big) { t.setImage(new Uint8Array(await pipe.png({ compressionLevel: 9 }).toBuffer())).setMimeType('image/png'); }
    textures.push(`${Math.min(maxTex, m.width)}px ${t.getMimeType().split('/')[1]}`);
  }
  await doc.transform(prune({ keepLeaves: true }), dedup());
  const after = triangles();
  await writeGlb(doc, out);
  const b = fs.readFileSync(out);
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  return { ok: true, file: path.basename(out), bytes: b.length, triangles: after, clips: R.listAnimations().map((a) => a.getName()), textures, extensions: j.extensionsUsed ?? [], notes };
}

async function tposeModel() {
  const src = arg('in'), out = arg('out') || src;
  const doc = await read(src);
  const res = await applyTPose(doc);
  await writeGlb(doc, out);
  return { ok: true, file: path.basename(out), ...res, notes };
}

try {
  const run = { import: importModel, inspect, process: processModel, combine, maps, ready, tpose: tposeModel }[MODE];
  if (!run) throw new Error('Mode: import | inspect | process | combine | maps | ready | tpose');
  const r = await run();
  console.log(JSON.stringify({ notes, checks, ...r }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message, notes }));
  // exit 0: the caller reads ok:false and the error from the JSON
}
