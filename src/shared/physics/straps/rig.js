/**
 * Finds a strap on a mesh and gives it its own bones.
 *
 * Everything works in the mesh's bind space, so the pose on screen doesn't matter and nothing about the original
 * skeleton changes: the strap's bones are added after the existing ones and only the strap's own vertices are reweighted.
 */
import * as THREE from 'three';

const _v = new THREE.Vector3();

const welded = new WeakMap();
const same = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-6 * (1 + Math.abs(v)));

/** Finding several straps on one mesh needs the same welded points each time. */
function weld(geometry, matrix) {
  const had = welded.get(geometry);
  if (had && same(had.matrix, matrix)) return had.net;
  const net = weldNow(geometry, matrix);
  welded.set(geometry, { matrix: matrix.clone(), net });
  return net;
}

/** The separate loose pieces inside one mesh: a vertex to start from, a centre and a size for each. */
export function islands(geometry, matrix) {
  const { points, near, spotOf } = weld(geometry, matrix);
  const of = new Int32Array(points.length).fill(-1);
  const list = [];
  for (let start = 0; start < points.length; start++) {
    if (of[start] >= 0) continue;
    const id = list.length;
    const box = new THREE.Box3();
    const todo = [start];
    of[start] = id;
    while (todo.length) {
      const a = todo.pop();
      box.expandByPoint(points[a]);
      for (const b of near[a]) {
        if (of[b] >= 0) continue;
        of[b] = id;
        todo.push(b);
      }
    }
    list.push({ seed: -1, centre: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()).length() });
  }
  const ofVertex = Int32Array.from(spotOf, (s) => of[s]);
  ofVertex.forEach((id, i) => { if (list[id].seed < 0) list[id].seed = i; });
  return { list, ofVertex };
}

/** Corners that share a position become one point, joined along triangle edges. */
function weldNow(geometry, matrix) {
  const pos = geometry.getAttribute('position');
  geometry.boundingBox ?? geometry.computeBoundingBox();
  const grid = Math.max(1e-9, geometry.boundingBox.getSize(_v).length() * 1e-5);
  const spots = new Map();
  const spotOf = new Uint32Array(pos.count);
  const points = [];
  for (let i = 0; i < pos.count; i++) {
    _v.fromBufferAttribute(pos, i);
    const key = `${Math.round(_v.x / grid)},${Math.round(_v.y / grid)},${Math.round(_v.z / grid)}`;
    let id = spots.get(key);
    if (id === undefined) {
      id = points.length;
      spots.set(key, id);
      points.push(_v.clone().applyMatrix4(matrix));
    }
    spotOf[i] = id;
  }
  const near = points.map(() => new Set());
  const index = geometry.index;
  const total = index ? index.count : pos.count;
  const at = (i) => spotOf[index ? index.getX(i) : i];
  for (let t = 0; t + 2 < total; t += 3) {
    const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
    near[a].add(b).add(c);
    near[b].add(a).add(c);
    near[c].add(a).add(b);
  }
  return { points, near, spotOf };
}

/** Distance along the surface from one point to all the others (Dijkstra). */
function walk({ points, near }, start) {
  const dist = new Float64Array(points.length).fill(Infinity);
  dist[start] = 0;
  const heap = [[0, start]];
  while (heap.length) {
    const [d, a] = heap[0];
    const tail = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c += 1;
        if (heap[c][0] >= tail[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = tail;
    }
    if (d > dist[a]) continue;
    for (const b of near[a]) {
      const e = d + points[a].distanceTo(points[b]);
      if (e < dist[b]) {
        dist[b] = e;
        let i = heap.length;
        heap.push(null);
        while (i > 0 && heap[(i - 1) >> 1][0] > e) {
          heap[i] = heap[(i - 1) >> 1];
          i = (i - 1) >> 1;
        }
        heap[i] = [e, b];
      }
    }
  }
  return dist;
}

const farthest = (dist) => dist.reduce((best, d, i) => (Number.isFinite(d) && d > dist[best] ? i : best), dist.findIndex((d) => d === 0));

/**
 * The strap a click landed on.
 *
 * One seed: the whole loose piece under the click, from one end to the other. Two seeds: the band between them, for
 * straps that are part of a bigger mesh; `reach` widens or narrows it.
 * Returns null with a `reason` if it isn't strap-shaped.
 */
export function findStrap(geometry, matrix, seeds, reach = 0.18) {
  const net = weld(geometry, matrix);
  const { points, spotOf } = net;
  const near = (i) => net.near[i];
  let a = spotOf[seeds[0]];
  let b = seeds.length > 1 ? spotOf[seeds[1]] : -1;
  const whole = b < 0;
  let fromA = walk(net, a);
  if (whole) {
    a = farthest(fromA);
    fromA = walk(net, a);
    b = farthest(fromA);
  }
  const span = fromA[b];
  if (!Number.isFinite(span)) return { reason: 'Those two points are on separate pieces. Click both ends of the same strap.' };
  if (span < 1e-6) return { reason: 'Click two different places on the strap.' };
  const fromB = walk(net, b);

  // How far along the strap each point is, 0 to 1
  const t = new Float32Array(points.length).fill(-1);
  let inside = 0;
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(fromA[i])) continue;
    const at = (fromA[i] - fromB[i] + span) / (2 * span);
    // Between the two clicks, and not past either of them
    if (!whole && (fromA[i] + fromB[i] > span * (1 + reach) || at < -0.03 || at > 1.03)) continue;
    t[i] = THREE.MathUtils.clamp(at, 0, 1);
    inside += 1;
  }
  if (inside < 6) return { reason: 'There are too few points there to bend. Click further apart.' };

  // An end is sewn on if the mesh carries on past it
  const sewn = [false, false];
  if (!whole) {
    t.forEach((at, i) => {
      if (at < 0 || (at > 0.12 && at < 0.88)) return;
      for (const j of near(i)) if (t[j] < 0) sewn[at > 0.5 ? 1 : 0] = true;
    });
  }

  // Centre line: the average point of each slice across the strap
  const SLICES = 32;
  const sum = Array.from({ length: SLICES + 1 }, () => ({ p: new THREE.Vector3(), n: 0 }));
  t.forEach((at, i) => {
    if (at < 0) return;
    const f = at * SLICES;
    const lo = Math.floor(f);
    for (const [s, w] of [[lo, 1 - (f - lo)], [lo + 1, f - lo]]) {
      if (s > SLICES || w <= 0) continue;
      sum[s].p.addScaledVector(points[i], w);
      sum[s].n += w;
    }
  });
  const known = sum.map((s, i) => (s.n > 1e-4 ? { at: i / SLICES, p: s.p.divideScalar(s.n) } : null)).filter(Boolean);
  if (known.length < 2) return { reason: 'That part has no length to bend along.' };
  // Uneven triangles make the slices wander from side to side
  for (let pass = 0; pass < 3; pass++) {
    const was = known.map((k) => k.p.clone());
    for (let i = 1; i < known.length - 1; i++) known[i].p.lerp(was[i - 1].add(was[i + 1]).multiplyScalar(0.5), 0.5);
  }
  const lineAt = (at) => {
    let i = known.findIndex((k) => k.at >= at);
    if (i < 0) return known[known.length - 1].p.clone();
    if (i === 0) return known[0].p.clone();
    const [p, q] = [known[i - 1], known[i]];
    return p.p.clone().lerp(q.p, (at - p.at) / (q.at - p.at));
  };
  const line = Array.from({ length: 65 }, (_, i) => lineAt(i / 64));
  const length = line.reduce((l, p, i) => l + (i ? p.distanceTo(line[i - 1]) : 0), 0);

  // Width: how far the strap's own points sit from that line
  const off = [];
  t.forEach((at, i) => { if (at > 0.05 && at < 0.95) off.push(points[i].distanceTo(lineAt(at))); });
  off.sort((x, y) => x - y);
  const width = (off[Math.floor(off.length * 0.8)] ?? length * 0.05) * 2;
  if (length < width * (whole ? 3 : 1.6) || length > span * 1.15) return { reason: whole ? 'That piece isn’t strap-shaped. Click both ends of the strap instead.' : 'That area is wider than it is long. Click the two ends of the strap.' };

  const perVertex = new Float32Array(spotOf.length);
  spotOf.forEach((s, i) => (perVertex[i] = t[s]));
  return { along: perVertex, line, length, width, thickness: off[Math.floor(off.length * 0.15)] * 2 || width * 0.2, sewn };
}

/** Evenly spaced points along a line of points. */
export function resample(line, n) {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + line[i].distanceTo(line[i - 1]));
  const total = cum[cum.length - 1] || 1;
  return Array.from({ length: n }, (_, k) => {
    const want = (k / (n - 1)) * total;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < want) i += 1;
    const gap = cum[i] - cum[i - 1] || 1;
    return line[i - 1].clone().lerp(line[i], THREE.MathUtils.clamp((want - cum[i - 1]) / gap, 0, 1));
  });
}

/** Mesh space -> bind space, and the skeleton that goes with it. A plain mesh is bound to the bone above it. */
export function bindSpace(mesh, carrier) {
  if (mesh.isSkinnedMesh) return { matrix: mesh.bindMatrix.clone(), bones: mesh.skeleton.bones, inverses: mesh.skeleton.boneInverses };
  let host = mesh.parent;
  while (host && !host.isBone) host = host.parent;
  host ??= carrier;
  host.updateWorldMatrix(true, false);
  mesh.updateWorldMatrix(true, false);
  return {
    matrix: host.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
    bones: [host],
    inverses: [new THREE.Matrix4()],
  };
}

/** The bone holding most of the vertices near one end of the strap. */
export function carrierBone(mesh, strap, fallback) {
  if (!mesh.isSkinnedMesh) return fallback;
  const J = mesh.geometry.getAttribute('skinIndex');
  const W = mesh.geometry.getAttribute('skinWeight');
  const total = new Map();
  strap.along.forEach((t, i) => {
    if (t < 0 || t > 0.15) return;
    for (let k = 0; k < 4; k++) total.set(J.getComponent(i, k), (total.get(J.getComponent(i, k)) ?? 0) + W.getComponent(i, k));
  });
  const best = [...total].sort((a, b) => b[1] - a[1])[0];
  return best ? mesh.skeleton.bones[best[0]] : fallback;
}

/** Bones along the centre line, children of `carrier`. Returns them with their modelled pose and inverse bind matrices. */
export function makeBones({ joints, carrierBind, names }) {
  const toCarrier = carrierBind.clone().invert();
  const bones = [];
  const inverses = [];
  let parent = carrierBind;
  for (let i = 0; i < joints.length - 1; i++) {
    const bone = new THREE.Bone();
    bone.name = names[i];
    // Same orientation as the carrier: rigs that expect clean axes keep them
    const bind = new THREE.Matrix4().extractRotation(carrierBind);
    const scale = new THREE.Vector3().setFromMatrixScale(carrierBind);
    bind.scale(scale).setPosition(joints[i]);
    const local = parent.clone().invert().multiply(bind);
    bone.position.setFromMatrixPosition(local);
    bones[i - 1]?.add(bone);
    bones.push(bone);
    inverses.push(bind.clone().invert());
    parent = bind;
  }
  const rest = bones.map((b) => ({ position: b.position.clone(), quaternion: b.quaternion.clone(), scale: b.scale.clone() }));
  const tip = joints[joints.length - 1].clone().applyMatrix4(inverses[inverses.length - 1]);
  return { bones, inverses, rest, tip, toCarrier };
}

/** A copy of `mesh` skinned to its old bones plus the strap's. `weightsFor(i)` gives [[strapBone, weight], ...], or null to leave a vertex alone. */
export function skinToStrap(mesh, space, strapBones, strapInverses, weightsFor) {
  const count = mesh.geometry.getAttribute('position').count;
  const geometry = mesh.geometry.clone();
  const oldJ = mesh.isSkinnedMesh ? geometry.getAttribute('skinIndex') : null;
  const oldW = mesh.isSkinnedMesh ? geometry.getAttribute('skinWeight') : null;
  const J = new Uint16Array(count * 4);
  const W = new Float32Array(count * 4);
  const first = space.bones.length;
  for (let i = 0; i < count; i++) {
    let mix = [];
    for (let k = 0; k < 4; k++) mix.push(oldJ ? [oldJ.getComponent(i, k), oldW.getComponent(i, k)] : [0, k ? 0 : 1]);
    const strap = weightsFor(i);
    if (strap) {
      const taken = strap.reduce((s, [, w]) => s + w, 0);
      mix = [...mix.map(([j, w]) => [j, w * (1 - taken)]), ...strap.map(([j, w]) => [first + j, w])];
      mix = mix.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    }
    const sum = mix.reduce((s, [, w]) => s + w, 0) || 1;
    mix.forEach(([j, w], k) => {
      J[i * 4 + k] = j;
      W[i * 4 + k] = w / sum;
    });
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));

  const skinned = new THREE.SkinnedMesh(geometry, mesh.material);
  skinned.name = mesh.name;
  skinned.castShadow = mesh.castShadow;
  skinned.receiveShadow = mesh.receiveShadow;
  skinned.frustumCulled = false;
  skinned.userData = { ...mesh.userData };
  skinned.position.copy(mesh.position);
  skinned.quaternion.copy(mesh.quaternion);
  skinned.scale.copy(mesh.scale);
  if (mesh.morphTargetInfluences) {
    skinned.morphTargetInfluences = mesh.morphTargetInfluences.slice();
    skinned.morphTargetDictionary = { ...mesh.morphTargetDictionary };
  }
  skinned.bind(new THREE.Skeleton([...space.bones, ...strapBones], [...space.inverses.map((m) => m.clone()), ...strapInverses.map((m) => m.clone())]), space.matrix.clone());
  return skinned;
}

/** Smooth two-bone blend for a point `t` along a strap of n bones; fades into the original weights at a sewn-on end. */
export function blendAt(t, n, rootBlend = 0.5) {
  const f = THREE.MathUtils.clamp(t, 0, 1) * n - 0.5; // bone i is strongest at the middle of its segment
  const lo = Math.floor(f);
  const w = f - lo;
  if (lo < 0) {
    // Before the middle of the first segment: share with whatever the strap is sewn to
    const own = THREE.MathUtils.clamp((f + 0.5) / 0.5, 0, 1);
    return [[0, 1 - (1 - own) * rootBlend]];
  }
  if (lo >= n - 1) return [[n - 1, 1]];
  return [[lo, 1 - w], [lo + 1, w]];
}

/** Direct parent-to-child runs of bones, at least two long, that aren't the body's own limbs. */
export function listChains(root, isOurs = () => true) {
  const chains = [];
  const boneKids = (o) => o.children.filter((c) => c.isBone);
  root.traverse((o) => {
    if (!o.isBone || !isOurs(o)) return;
    const parentRun = o.parent?.isBone && isOurs(o.parent) && boneKids(o.parent).length === 1;
    if (parentRun) return;
    const run = [o];
    while (boneKids(run[run.length - 1]).length === 1) run.push(boneKids(run[run.length - 1])[0]);
    if (run.length >= 2) chains.push(run);
  });
  return chains;
}

/** Bone names that say "I hang loose", used to tell a character's straps from its limbs. */
export const STRAP_NAMES = /strap|belt|tassel|rope|cord|sash|scarf|ribbon|webbing|harness|sling|lace|tether|dangl/i;
export const LOOSE_BONES = /strap|belt|tassel|rope|chain|cloth|cape|cloak|skirt|coat|tail|hair|braid|ribbon|sash|scarf|buckle|web|harness|cord|lace|flap|pouch|dangl|dynamic|jiggle|AB_Equip/i;
