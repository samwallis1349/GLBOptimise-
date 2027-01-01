import type { Joint } from './presets';

export interface SkinInput {
  positions: Float32Array;
  index: Uint32Array;
  joints: Joint[];
  maxInfluences: 4 | 8;
  resolution?: number;
  /** vertex ranges bound rigidly to one joint (props, helmets) */
  rigid?: { start: number; count: number; joint: number }[];
}
export interface SkinResult { indices: Uint16Array; weights: Float32Array; influences: number }

/** Geodesic voxel binding: distance from each bone is measured through the volume of the mesh. */
export function computeSkin(input: SkinInput, progress: (f: number) => void = () => {}): SkinResult {
  const { positions: pos, index, joints, maxInfluences: N } = input;
  const res = input.resolution ?? 144;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], pos[i + a]);
      max[a] = Math.max(max[a], pos[i + a]);
    }
  }
  const h = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / res;
  const dim = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / h) + 5);
  const [X, Y, Z] = dim;
  const total = X * Y * Z;
  const cell = (x: number, y: number, z: number) => x + X * (y + Y * z);
  const coord = (v: number, a: number) => Math.min(dim[a] - 1, Math.max(0, Math.floor((v - min[a]) / h) + 2));
  const voxelOf = (x: number, y: number, z: number) => cell(coord(x, 0), coord(y, 1), coord(z, 2));

  // 1. voxelise the surface (1), flood the outside (2), everything not outside is solid
  const grid = new Uint8Array(total);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const len = (i: number, j: number) => Math.hypot(pos[i] - pos[j], pos[i + 1] - pos[j + 1], pos[i + 2] - pos[j + 2]);
    const n = Math.max(1, Math.ceil(Math.max(len(a, b), len(b, c), len(c, a)) / (h * 0.5)));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        grid[voxelOf(
          pos[a] * w + pos[b] * u + pos[c] * v,
          pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v,
          pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v,
        )] = 1;
      }
    }
  }
  const queue = [0];
  grid[0] = 2;
  const six = [1, -1, X, -X, X * Y, -X * Y];
  while (queue.length) {
    const i = queue.pop()!;
    for (const o of six) {
      const j = i + o;
      if (j >= 0 && j < total && grid[j] === 0) { grid[j] = 2; queue.push(j); }
    }
  }
  const solidId = new Int32Array(total).fill(-1);
  const solid: number[] = [];
  for (let i = 0; i < total; i++) if (grid[i] !== 2) { solidId[i] = solid.length; solid.push(i); }
  const S = solid.length;

  const nbr = new Int32Array(S * 26).fill(-1);
  const cost: number[] = [];
  const offs: number[] = [];
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    if (!x && !y && !z) continue;
    offs.push(x + X * (y + Y * z));
    cost.push(Math.hypot(x, y, z) * h);
  }
  for (let s = 0; s < S; s++) for (let k = 0; k < 26; k++) {
    const j = solid[s] + offs[k];
    if (j >= 0 && j < total) nbr[s * 26 + k] = solidId[j];
  }

  const bones = joints.map((j, i) => ({ j, i })).filter((b) => b.j.deform);
  if (!bones.length) throw new Error('The skeleton has no deforming bones.');
  const nv = pos.length / 3;
  const vVox = new Int32Array(nv);
  for (let v = 0; v < nv; v++) vVox[v] = solidId[voxelOf(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])];

  // keep the best N+2 (distance, bone) pairs per vertex
  const K = N + 2;
  const bestD = new Float32Array(nv * K).fill(Infinity);
  const bestB = new Int32Array(nv * K).fill(-1);
  const offer = (v: number, d: number, bone: number) => {
    let slot = K - 1;
    const o = v * K;
    if (d >= bestD[o + slot]) return;
    while (slot > 0 && bestD[o + slot - 1] > d) {
      bestD[o + slot] = bestD[o + slot - 1];
      bestB[o + slot] = bestB[o + slot - 1];
      slot--;
    }
    bestD[o + slot] = d;
    bestB[o + slot] = bone;
  };

  const dist = new Float32Array(S);
  const heapD: number[] = [], heapI: number[] = [];
  const push = (d: number, i: number) => {
    let c = heapD.length;
    heapD.push(d); heapI.push(i);
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heapD[p] <= d) break;
      heapD[c] = heapD[p]; heapI[c] = heapI[p]; c = p;
    }
    heapD[c] = d; heapI[c] = i;
  };
  const pop = () => {
    const top = heapI[0], d = heapD.pop()!, i = heapI.pop()!;
    const n = heapD.length;
    if (n) {
      let p = 0;
      for (;;) {
        let c = p * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && heapD[c + 1] < heapD[c]) c++;
        if (heapD[c] >= d) break;
        heapD[p] = heapD[c]; heapI[p] = heapI[c]; p = c;
      }
      heapD[p] = d; heapI[p] = i;
    }
    return top;
  };

  // 2. one geodesic distance field per bone, seeded along the bone segment
  bones.forEach(({ j, i }, n) => {
    dist.fill(Infinity);
    const len = Math.hypot(j.tail[0] - j.pos[0], j.tail[1] - j.pos[1], j.tail[2] - j.pos[2]);
    const steps = Math.max(1, Math.ceil(len / (h * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const id = solidId[voxelOf(
        j.pos[0] + (j.tail[0] - j.pos[0]) * t,
        j.pos[1] + (j.tail[1] - j.pos[1]) * t,
        j.pos[2] + (j.tail[2] - j.pos[2]) * t,
      )];
      if (id >= 0 && dist[id] !== 0) { dist[id] = 0; push(0, id); }
    }
    while (heapD.length) {
      const d0 = heapD[0];
      const u = pop();
      if (d0 > dist[u]) continue;
      for (let k = 0; k < 26; k++) {
        const w = nbr[u * 26 + k];
        if (w < 0) continue;
        const d = Math.fround(d0 + cost[k]); // compare at the precision it is stored
        if (d < dist[w]) { dist[w] = d; push(d, w); }
      }
    }
    for (let v = 0; v < nv; v++) offer(v, dist[vVox[v]], i);
    progress((0.85 * (n + 1)) / bones.length);
  });

  // 3. distances to weights
  let w: Map<number, number>[] = [];
  for (let v = 0; v < nv; v++) {
    const map = new Map<number, number>();
    const o = v * K;
    if (bestB[o] < 0) {
      // part not connected to any bone (floating accessory): follow the nearest bone
      let best = bones[0].i, bd = Infinity;
      for (const { j, i } of bones) {
        const d = segmentDistance(pos, v, j);
        if (d < bd) { bd = d; best = i; }
      }
      map.set(best, 1);
    } else {
      const d0 = bestD[o] + h;
      let sum = 0;
      for (let k = 0; k < N; k++) {
        if (bestB[o + k] < 0) break;
        const x = (d0 / (bestD[o + k] + h)) ** 6;
        if (x < 0.02) break;
        map.set(bestB[o + k], x);
        sum += x;
      }
      for (const [b, x] of map) map.set(b, x / sum);
    }
    w.push(map);
  }

  // 4. smooth over the mesh surface (vertices at the same position are welded)
  const weld = new Map<string, number>();
  const rep = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const key = `${Math.round(pos[v * 3] * 1e5)},${Math.round(pos[v * 3 + 1] * 1e5)},${Math.round(pos[v * 3 + 2] * 1e5)}`;
    if (!weld.has(key)) weld.set(key, v);
    rep[v] = weld.get(key)!;
  }
  const adj: Set<number>[] = Array.from({ length: nv }, () => new Set<number>());
  for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = rep[index[t + e]], b = rep[index[t + ((e + 1) % 3)]];
    if (a !== b) { adj[a].add(b); adj[b].add(a); }
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = w.slice();
    for (let v = 0; v < nv; v++) {
      if (rep[v] !== v || !adj[v].size) continue;
      const m = new Map<number, number>();
      for (const [b, x] of w[v]) m.set(b, x * 0.5);
      for (const u of adj[v]) for (const [b, x] of w[u]) m.set(b, (m.get(b) ?? 0) + (x * 0.5) / adj[v].size);
      next[v] = m;
    }
    w = next;
  }

  // 5. move part of a limb's weight to its twist bone, further along the limb
  joints.forEach((t, ti) => {
    if (!t.twistOf) return;
    const pi = joints.findIndex((j) => j.id === t.twistOf);
    const p = joints[pi];
    const d = [t.tail[0] - p.pos[0], t.tail[1] - p.pos[1], t.tail[2] - p.pos[2]];
    const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
    for (let v = 0; v < nv; v++) {
      if (rep[v] !== v) continue;
      const x = w[v].get(pi);
      if (!x) continue;
      const along = ((pos[v * 3] - p.pos[0]) * d[0] + (pos[v * 3 + 1] - p.pos[1]) * d[1] + (pos[v * 3 + 2] - p.pos[2]) * d[2]) / l2;
      const f = Math.min(1, Math.max(0, (along - 0.2) / 0.6));
      if (f > 0) { w[v].set(pi, x * (1 - f)); w[v].set(ti, x * f); }
    }
  });

  // 6. a vertex belongs to one finger only, so neighbouring fingers never pull on each other
  const finger = joints.map((j) => j.id.match(/^(thumb|index|middle|ring|pinky)\d\.([LR])$/)?.slice(1).join('.'));
  for (let v = 0; v < nv; v++) {
    if (rep[v] !== v) continue;
    let own: string | undefined, best = 0;
    for (const [b, x] of w[v]) if (finger[b] && x > best) { best = x; own = finger[b]; }
    if (own) for (const b of [...w[v].keys()]) if (finger[b] && finger[b] !== own) w[v].delete(b);
  }

  for (const r of input.rigid ?? []) for (let v = r.start; v < r.start + r.count; v++) { w[v] = new Map([[r.joint, 1]]); rep[v] = v; }

  const indices = new Uint16Array(nv * N);
  const weights = new Float32Array(nv * N);
  for (let v = 0; v < nv; v++) writeWeights(indices, weights, v, N, w[rep[v]]);
  progress(1);
  return { indices, weights, influences: N };
}

/** Keep the N strongest influences and normalise them to 1. */
export function writeWeights(indices: Uint16Array, weights: Float32Array, v: number, N: number, map: Map<number, number>) {
  const top = [...map].filter(([, x]) => x > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, N);
  const sum = top.reduce((s, [, x]) => s + x, 0) || 1;
  for (let k = 0; k < N; k++) {
    indices[v * N + k] = top[k]?.[0] ?? 0;
    weights[v * N + k] = top[k] ? top[k][1] / sum : 0;
  }
}

function segmentDistance(pos: Float32Array, v: number, j: Joint) {
  const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const d = [j.tail[0] - j.pos[0], j.tail[1] - j.pos[1], j.tail[2] - j.pos[2]];
  const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
  const t = Math.min(1, Math.max(0, ((p[0] - j.pos[0]) * d[0] + (p[1] - j.pos[1]) * d[1] + (p[2] - j.pos[2]) * d[2]) / l2));
  return Math.hypot(p[0] - j.pos[0] - d[0] * t, p[1] - j.pos[1] - d[1] * t, p[2] - j.pos[2] - d[2] * t);
}
