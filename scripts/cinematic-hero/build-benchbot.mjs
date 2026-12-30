/**
 * Builds public/hero/cinematic/benchbot-hero.glb: node scripts/cinematic-hero/build-benchbot.mjs
 * A copy of the shop's BenchBot for the home hero: smooth normals (the original is flat shaded face by face, which
 * tiles his reflections) with edges over 38 degrees kept crisp, only the clips the film plays, and split into solid parts
 * so he can come apart: _LIMB is the part a triangle moves with.
 */
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ShapeUtils, Vector2, Vector3 } from 'three';
import { lockHelmet } from './benchbot-weights.mjs';
import { LIMBS } from '../../src/pages/home/cinematic-hero/benchbotLimbs.js';

const CLIPS = ['Idle', 'Run'];
const RAD = Math.PI / 180;
const CREASE = Math.cos(38 * RAD);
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

/*
 * Coming apart. He is modelled as 34 closed pieces (helmet, forearms, boots...), so most limbs are whole pieces and lift
 * away as they were made. Only the chest shell and the hips shell run across joints: the shoulders
 * and thighs are taken off along the creases where they meet the body, the waist is sliced flat, and the holes are filled
 * on both sides, so every part is a solid with an even edge.
 */
const LIMB = Object.fromEntries(LIMBS.map((l, i) => [`${l.s ?? ''}${/Neck|UpperChest|Spine|Hips|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot/.exec(l.bones.source)[0]}`, i]));
const joints = doc.getRoot().listSkins()[0].listJoints().map((j) => Math.max(0, LIMBS.findIndex((l) => l.bones.test(j.getName()))));
const names = prim.listSemantics().filter((n) => n !== 'NORMAL');
const read = Object.fromEntries(names.map((n) => [n, prim.getAttribute(n)]));
const corner = (v) => Object.fromEntries(names.map((n) => [n, read[n].getElement(v, [])]));

const ids = new Map(); const id = spot.map((k) => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); });
const root = Array.from({ length: ids.size }, (_, i) => i);
const find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
for (let t = 0; t < whole.length; t += 3) for (const k of [1, 2]) root[find(id[whole[t]])] = find(id[whole[t + k]]);
const pieces = new Map();
for (let t = 0; t < whole.length; t += 3) { const r = find(id[whole[t]]); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push([0, 1, 2].map((k) => corner(whole[t + k]))); }

/** A point part of the way along an edge: everything blends, and the four strongest bones keep the weight. */
function between(a, b, u) {
  const out = {};
  for (const n of names) if (!/^(JOINTS|WEIGHTS)/.test(n)) out[n] = a[n].map((v, k) => v + (b[n][k] - v) * u);
  const pull = new Map();
  for (const [c, share] of [[a, 1 - u], [b, u]]) c.JOINTS_0.forEach((j, k) => pull.set(j, (pull.get(j) ?? 0) + c.WEIGHTS_0[k] * share));
  const top = [...pull].sort((x, y) => y[1] - x[1]).slice(0, 4); while (top.length < 4) top.push([0, 0]);
  const sum = top.reduce((t, x) => t + x[1], 0) || 1;
  out.JOINTS_0 = top.map((x) => x[0]); out.WEIGHTS_0 = top.map((x) => x[1] / sum);
  return out;
}
const off = (plane, c) => c.POSITION[0] * plane.n[0] + c.POSITION[1] * plane.n[1] + c.POSITION[2] * plane.n[2] - plane.d;

/** Splits triangles at a plane: [far side, near side, the cut's edges]. The same edge is always split the same way, so no cracks. */
function slice(triangles, plane) {
  const far = []; const near = []; const rim = []; const met = new Map();
  const meet = (p, q, dp, dq) => {
    const key = [p, q].map((c) => c.POSITION.map((v) => Math.round(v * 1e4)).join()).sort().join('|');
    if (!met.has(key)) met.set(key, between(p, q, dp / (dp - dq)).POSITION);
    return { ...between(p, q, dp / (dp - dq)), POSITION: met.get(key) };
  };
  for (const tri of triangles) {
    const d = tri.map((c) => { const v = off(plane, c); return Math.abs(v) < 1e-6 ? 1e-6 : v; });
    const up = d.filter((v) => v > 0).length;
    if (up === 3) { far.push(tri); continue; } if (up === 0) { near.push(tri); continue; }
    const lone = d.findIndex((v) => (v > 0) === (up === 1)); // the corner by itself on its side
    const [a, b, c] = [0, 1, 2].map((k) => tri[(lone + k) % 3]); const [da, db, dc] = [0, 1, 2].map((k) => d[(lone + k) % 3]);
    const ab = meet(a, b, da, db); const ac = meet(a, c, da, dc);
    (up === 1 ? far : near).push([a, ab, ac]);
    (up === 1 ? near : far).push([ab, b, c], [ab, c, ac]);
    rim.push(up === 1 ? [ab, ac] : [ac, ab]); // runs along the far side's edge
  }
  return [far, near, rim];
}
const length = (rim) => rim.reduce((t, [a, b]) => t + Math.hypot(...a.POSITION.map((v, k) => v - b.POSITION[k])), 0);

/** Fills the flat hole a cut leaves, for both sides. */
function caps(rim, plane) {
  const key = (c) => c.POSITION.map((v) => Math.round(v * 2e4)).join();
  const next = new Map(); for (const [a, b] of rim) if (key(a) !== key(b)) { if (!next.has(key(a))) next.set(key(a), []); next.get(key(a)).push([a, b]); }
  const n = new Vector3(...plane.n); const x = new Vector3(0, 0, 1).cross(n).normalize(); const y = n.clone().cross(x);
  const flat = (c) => { const v = new Vector3(...c.POSITION); return new Vector2(v.dot(x), v.dot(y)); };
  const loops = [];
  for (const list of next.values()) while (list.length) {
    const loop = []; let step = list.pop();
    while (step) { loop.push(step[0]); step = next.get(key(step[1]))?.pop(); }
    if (loop.length > 2) loops.push({ loop, at: loop.map(flat) });
  }
  const inside = (p, ring) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) if ((ring[i].y > p.y) !== (ring[j].y > p.y) && p.x < ((ring[j].x - ring[i].x) * (p.y - ring[i].y)) / (ring[j].y - ring[i].y) + ring[i].x) odd = !odd; return odd; };
  loops.forEach((l) => { l.within = loops.filter((o) => o !== l && inside(l.at[0], o.at)); });
  const near = []; const far = [];
  for (const l of loops.filter((o) => o.within.length % 2 === 0)) {
    const holes = loops.filter((o) => o.within.length === l.within.length + 1 && o.within.includes(l));
    const all = [l, ...holes].flatMap((o) => o.loop); const flatAll = [l, ...holes].flatMap((o) => o.at);
    for (const f of ShapeUtils.triangulateShape(l.at, holes.map((h) => h.at))) {
      const [a, b, c] = f.map((i) => flatAll[i]); const tri = f.map((i) => all[i]);
      const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (Math.abs(area) < 1e-10) continue;
      const out = area > 0 ? tri : [tri[0], tri[2], tri[1]]; // faces along +n
      near.push(out); far.push([out[0], out[2], out[1]]);
    }
  }
  return [far, near, loops.length];
}

/**
 * Parts a shell where two shapes meet: the cheapest closed line between `far` and `near` corners, creases being cheap and
 * flat surface dear (a minimum cut over the triangles). Returns the same as slice().
 */
function unfasten(triangles, far, near) {
  const key = (c) => c.POSITION.map((v) => Math.round(v * 1e4)).join();
  const normal = triangles.map(([a, b, c]) => { const v = (p, q) => new Vector3(...q.POSITION).sub(new Vector3(...p.POSITION)); return v(a, b).cross(v(a, c)).normalize(); });
  const S = triangles.length; const T = S + 1; const to = []; const room = []; const out = Array.from({ length: S + 2 }, () => []);
  const join = (p, q, c, back) => { out[p].push(to.length); to.push(q); room.push(c); out[q].push(to.length); to.push(p); room.push(back); };
  const sides = new Map();
  triangles.forEach((tri, t) => { for (const k of [0, 1, 2]) { const [a, b] = [tri[k], tri[(k + 1) % 3]]; const e = [key(a), key(b)].sort().join('|'); if (!sides.has(e)) sides.set(e, []); sides.get(e).push([t, a, b]); } });
  for (const list of sides.values()) for (let i = 1; i < list.length; i += 1) {
    const [[t, a, b], [o]] = [list[0], list[i]]; const flat = Math.max(0, normal[t].dot(normal[o]));
    const c = Math.hypot(...a.POSITION.map((v, k) => v - b.POSITION[k])) * (0.12 + flat ** 4) + 1e-5; join(t, o, c, c);
  }
  triangles.forEach((tri, t) => { if (tri.every((c) => far(c.POSITION))) join(S, t, 1e3, 0); else if (tri.every((c) => near(c.POSITION))) join(t, T, 1e3, 0); });
  let level;
  const reach = () => { level = new Int32Array(S + 2).fill(-1); level[S] = 0; const line = [S]; for (const p of line) for (const e of out[p]) if (room[e] > 1e-9 && level[to[e]] < 0) { level[to[e]] = level[p] + 1; line.push(to[e]); } return level[T] >= 0; };
  while (reach()) {
    const turn = new Int32Array(S + 2);
    for (;;) { // one path at a time, without recursion
      const path = []; let p = S;
      while (p !== T) {
        const e = out[p][turn[p]];
        if (e === undefined) { if (!path.length) break; p = to[path.pop() ^ 1]; turn[p] += 1; continue; }
        if (room[e] > 1e-9 && level[to[e]] === level[p] + 1) { path.push(e); p = to[e]; } else turn[p] += 1;
      }
      if (p !== T) break;
      const push = Math.min(...path.map((e) => room[e])); for (const e of path) { room[e] -= push; room[e ^ 1] += push; }
    }
  }
  const isFar = triangles.map((_, t) => level[t] >= 0);
  const rim = [];
  for (const list of sides.values()) for (const [t, a, b] of list) if (isFar[t] && list.some(([o]) => !isFar[o])) { rim.push([a, b]); break; }
  return [triangles.filter((_, t) => isFar[t]), triangles.filter((_, t) => !isFar[t]), rim];
}
/** The plane that lies best along a line of edges, for filling the hole it leaves. */
function facing(rim) {
  const mid = new Vector3(); for (const [a] of rim) mid.add(new Vector3(...a.POSITION)); mid.divideScalar(rim.length);
  const n = new Vector3(); for (const [a, b] of rim) n.add(new Vector3(...a.POSITION).sub(mid).cross(new Vector3(...b.POSITION).sub(mid)));
  n.normalize(); return { n: n.toArray(), d: n.dot(mid) };
}

const parts = []; // [limb, triangles]
const bySize = [...pieces.values()].sort((a, b) => b.length - a.length);
const span = (list, k) => { let lo = Infinity; let hi = -Infinity; for (const t of list) for (const c of t) { lo = Math.min(lo, c.POSITION[k]); hi = Math.max(hi, c.POSITION[k]); } return [lo, hi]; };
const crosses = (list, k) => { const [lo, hi] = span(list, k); return lo < -0.2 && hi > 0.2; };
const chest = bySize.find((l) => crosses(l, 0) && span(l, 1)[0] > -0.2 && span(l, 1)[1] < 0.3);
const hips = bySize.find((l) => crosses(l, 0) && span(l, 1)[0] < -0.6);
const cutOff = (list, how, limb, what) => {
  const [far, near, rim] = how.n ? slice(list, how) : unfasten(list, how.far, how.near); const [farCap, nearCap, loops] = caps(rim, how.n ? how : facing(rim));
  console.log(`${what}: cut ${length(rim).toFixed(2)} round, ${loops} loop(s), ${farCap.length} cap triangles`);
  parts.push([limb, [...far, ...farCap]]);
  return [...near, ...nearCap];
};
const shoulder = (side) => ({ far: ([x, y]) => x * side > 0.225 - y * 0.1 && y > 0.02, near: ([x]) => x * side < 0.17 }); // the lining behind the pad leaves with the arm
const hip = (side) => ({ far: ([x, y]) => x * side > 0.02 && y < -0.48, near: ([x, y]) => y > -0.19 || Math.abs(x) < 0.02 });
let rest = cutOff(chest, shoulder(1), LIMB.LeftUpperArm, 'left shoulder');
parts.push([LIMB.UpperChest, cutOff(rest, shoulder(-1), LIMB.RightUpperArm, 'right shoulder')]);
rest = cutOff(hips, hip(1), LIMB.LeftUpperLeg, 'left hip'); rest = cutOff(rest, hip(-1), LIMB.RightUpperLeg, 'right hip');
parts.push([LIMB.Hips, cutOff(rest, { n: [0, 1, 0], d: -0.2 }, LIMB.Spine, 'waist')]);
for (const list of bySize) {
  if (list === chest || list === hips) continue;
  const hold = LIMBS.map(() => 0); // a whole piece goes with the limb that holds most of it
  for (const t of list) for (const c of t) c.JOINTS_0.forEach((j, k) => { hold[joints[j]] += c.WEIGHTS_0[k]; });
  const [low, high] = span(list, 1); const ball = low > -0.5 && high < -0.2; // the left hip's ball is a piece of its own: it stays in the hips, as the right one does
  parts.push([ball ? LIMB.Hips : hold.indexOf(Math.max(...hold)), list]);
}

const corners3 = parts.flatMap(([, list]) => list.flat()); const limb = parts.flatMap(([l, list]) => list.flatMap(() => [l, l, l]));
const corners = corners3.length;
const where = corners3.map((c) => c.POSITION.map((v) => Math.round(v * 1e4)).join());
const faces = []; const around = new Map();
for (let t = 0; t < corners; t += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => corners3[t + k].POSITION);
  const u = b.map((v, k) => v - a[k]); const w = c.map((v, k) => v - a[k]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; // length = twice the area, so big faces lead
  const l = Math.hypot(...n) || 1;
  faces.push({ n, unit: n.map((v) => v / l) });
  for (let k = 0; k < 3; k += 1) { if (!around.has(where[t + k])) around.set(where[t + k], []); around.get(where[t + k]).push(t / 3); }
}
// one vertex per corner, then weld() puts the smooth ones back together
for (const name of names) {
  const size = read[name].getElementSize(); const attribute = read[name].clone().setArray(new (read[name].getArray().constructor)(corners * size));
  corners3.forEach((c, i) => attribute.setElement(i, c[name]));
  prim.setAttribute(name, attribute);
}
const normals = new Int16Array(corners * 3);
for (let i = 0; i < corners; i += 1) {
  const own = faces[Math.floor(i / 3)].unit;
  const sum = [0, 0, 0];
  for (const f of around.get(where[i])) { const { n, unit } = faces[f]; if (own[0] * unit[0] + own[1] * unit[1] + own[2] * unit[2] > CREASE) n.forEach((v, k) => { sum[k] += v; }); }
  const l = Math.hypot(...sum) || 1;
  sum.forEach((v, k) => { normals[i * 3 + k] = Math.round((v / l) * 32767); });
}
prim.setAttribute('NORMAL', prim.getAttribute('NORMAL').clone().setArray(normals).setNormalized(true));
const extra = (array, normalized) => prim.getAttribute('NORMAL').clone().setType('SCALAR').setArray(array).setNormalized(normalized);
prim.setAttribute('_LIMB', extra(new Uint8Array(limb), false));
doc.getRoot().setExtras({ triangles: whole.length / 3 });
prim.setIndices(null);
await doc.transform(weld(), prune({ keepLeaves: true, keepAttributes: true }));
const out = 'public/hero/cinematic/benchbot-hero.glb';
await io.write(out, doc);
console.log(`${prim.getIndices().getCount() / 3} triangles, ${prim.getAttribute('POSITION').getCount()} vertices, ${(statSync(out).size / 1048576).toFixed(2)} MB`);
