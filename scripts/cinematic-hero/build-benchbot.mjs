/**
 * Builds public/hero/cinematic/benchbot-hero.glb: node scripts/cinematic-hero/build-benchbot.mjs
 * A copy of the shop's BenchBot for the home hero: smooth normals (the original is flat shaded face by face, which
 * tiles his reflections) with edges over 38 degrees kept crisp, only the clips the film plays, and cut between limbs so he
 * can come apart: _LIMB is the limb a triangle moves with, _OWN is above zero on that limb's side of the cut.
 */
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { lockHelmet } from './benchbot-weights.mjs';
import { LIMBS } from '../../src/pages/home/cinematic-hero/benchbotLimbs.js';

const CLIPS = ['Idle', 'Run'];
const CREASE = Math.cos((38 * Math.PI) / 180);
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read('public/vault/models/benchbot.glb');
console.log(`helmet: ${lockHelmet(doc)} vertices given back to the head`);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
for (const clip of doc.getRoot().listAnimations()) if (!CLIPS.includes(clip.getName())) clip.dispose();

const whole = [...prim.getIndices().getArray()];
const P = prim.getAttribute('POSITION');
const at = Array.from({ length: P.getCount() }, (_, i) => P.getElement(i, []));
const spot = at.map((p) => p.map((v) => Math.round(v * 1e4)).join());

// how strongly each limb holds each point: skin weights, smoothed over the surface so the borders run clean
const N = LIMBS.length;
const joints = doc.getRoot().listSkins()[0].listJoints().map((j) => Math.max(0, LIMBS.findIndex((l) => l.bones.test(j.getName()))));
const ids = new Map(); const id = spot.map((k) => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
let hold = new Float32Array(ids.size * N);
const J = prim.getAttribute('JOINTS_0'); const W = prim.getAttribute('WEIGHTS_0'); const done = new Set();
for (let v = 0; v < id.length; v += 1) { if (done.has(id[v])) continue; done.add(id[v]); const j = J.getElement(v, []); W.getElement(v, []).forEach((w, k) => { hold[id[v] * N + joints[j[k]]] += w; }); }
const near = Array.from({ length: ids.size }, () => new Set());
for (let t = 0; t < whole.length; t += 3) { const c = [0, 1, 2].map((k) => id[whole[t + k]]); c.forEach((a) => c.forEach((b) => { if (a !== b) near[a].add(b); })); }
for (let pass = 0; pass < 14; pass += 1) {
  const next = new Float32Array(hold.length);
  near.forEach((list, v) => { for (let l = 0; l < N; l += 1) { let sum = 0; for (const o of list) sum += hold[o * N + l]; next[v * N + l] = hold[v * N + l] * 0.4 + (list.size ? sum / list.size : hold[v * N + l]) * 0.6; } });
  hold = next;
}
const lead = (v, l) => { let rival = 0; for (let o = 0; o < N; o += 1) if (o !== l) rival = Math.max(rival, hold[v * N + o]); return hold[v * N + l] - rival; };
const index = []; const limb = []; const own = [];
for (let t = 0; t < whole.length; t += 3) for (let l = 0; l < N; l += 1) {
  const leads = [0, 1, 2].map((k) => lead(id[whole[t + k]], l));
  if (Math.max(...leads) <= 0) continue;
  for (let k = 0; k < 3; k += 1) { index.push(whole[t + k]); limb.push(l); own.push(leads[k]); }
}

const faces = []; const around = new Map();
for (let t = 0; t < index.length; t += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => at[index[t + k]]);
  const u = b.map((v, k) => v - a[k]); const w = c.map((v, k) => v - a[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; // length = twice the area, so big faces lead
  const l = Math.hypot(...n) || 1;
  faces.push({ n, unit: n.map((v) => v / l) });
  for (let k = 0; k < 3; k += 1) { const key = spot[index[t + k]]; if (!around.has(key)) around.set(key, []); if (!t || limb[t] === limb[t - 3] || index[t] !== index[t - 3]) around.get(key).push(t / 3); }
}
// one vertex per corner, then weld() puts the smooth ones back together
const corners = index.length;
for (const name of prim.listSemantics()) {
  const from = prim.getAttribute(name);
  const size = from.getElementSize();
  if (name === 'NORMAL') continue;
  const array = new (from.getArray().constructor)(corners * size);
  for (let i = 0; i < corners; i += 1) for (let k = 0; k < size; k += 1) array[i * size + k] = from.getArray()[index[i] * size + k];
  prim.setAttribute(name, from.clone().setArray(array));
}
const normals = new Int16Array(corners * 3);
for (let i = 0; i < corners; i += 1) {
  const own = faces[Math.floor(i / 3)].unit;
  const sum = [0, 0, 0];
  for (const f of around.get(spot[index[i]])) { const { n, unit } = faces[f]; if (own[0] * unit[0] + own[1] * unit[1] + own[2] * unit[2] > CREASE) n.forEach((v, k) => { sum[k] += v; }); }
  const l = Math.hypot(...sum) || 1;
  sum.forEach((v, k) => { normals[i * 3 + k] = Math.round((v / l) * 32767); });
}
prim.setAttribute('NORMAL', prim.getAttribute('NORMAL').clone().setArray(normals).setNormalized(true));
const extra = (array, normalized) => prim.getAttribute('NORMAL').clone().setType('SCALAR').setArray(array).setNormalized(normalized);
prim.setAttribute('_LIMB', extra(new Uint8Array(limb), false));
prim.setAttribute('_OWN', extra(new Int16Array(own.map((v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767))), true));
doc.getRoot().setExtras({ triangles: whole.length / 3 });
prim.setIndices(null);
await doc.transform(weld(), prune({ keepLeaves: true, keepAttributes: true }));
const out = 'public/hero/cinematic/benchbot-hero.glb';
await io.write(out, doc);
console.log(`${prim.getIndices().getCount() / 3} triangles, ${prim.getAttribute('POSITION').getCount()} vertices, ${(statSync(out).size / 1048576).toFixed(2)} MB`);
