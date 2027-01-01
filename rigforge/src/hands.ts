import * as THREE from 'three';
import { BEND, curlAxes, nodeName } from './anim';
import type { Joint } from './presets';
import type { SkinResult } from './skinning';

export { BEND };

/** Largest bend each finger joint can reach, keyed by joint id. */
export type Limits = Map<string, number>;

const STEPS = 30;
const thin = <T>(list: T[], max: number) => list.filter((_, i) => i % Math.ceil(list.length / max) === 0);

/**
 * Close each finger a little at a time. When a segment touches the palm, that knuckle and the ones
 * below it stop, and the ones further out keep curling, the way a real hand wraps around itself.
 */
export function fingerLimits(joints: Joint[], positions: Float32Array, skin: SkinResult, height: number, collide = true): Limits {
  const limits: Limits = new Map();
  const { indices, weights, influences: N } = skin;
  const count = positions.length / 3;
  const margin = height * 0.003;
  const point = (a: Float32Array, v: number) => new THREE.Vector3(a[v * 3], a[v * 3 + 1], a[v * 3 + 2]);
  const dominant = (v: number) => {
    let best = 0;
    for (let k = 1; k < N; k++) if (weights[v * N + k] > weights[v * N + best]) best = k;
    return indices[v * N + best];
  };

  // thumbs go last, so they can come to rest on the closed fingers
  const order = [...curlAxes(joints)].sort(([a], [b]) => Number(a.startsWith('thumb')) - Number(b.startsWith('thumb')));
  const closed = new Map<string, THREE.Vector3[]>(); // finished fingers, posed, per side
  for (const [key, { axis, bend: full }] of order) {
    const [finger, side] = key.split('.');
    const chain = [1, 2, 3].map((n) => joints.findIndex((j) => j.id === `${finger}${n}.${side}`));
    const hand = joints.findIndex((j) => j.id === `hand.${side}`);
    const angle = [0, 0, 0];

    const palm: THREE.Vector3[] = [];
    const tips: { v: number; segment: number }[] = [];
    for (let v = 0; v < count; v++) {
      const d = dominant(v);
      if (d === hand) palm.push(point(positions, v));
      else if (d === chain[1]) tips.push({ v, segment: 1 });
      else if (d === chain[2]) tips.push({ v, segment: 2 });
    }
    const surface = thin(palm, 700);
    const others = closed.get(side) ?? [];
    // the thumb meets both closed fingers; a finger only its last finished neighbour
    const solid = finger === 'thumb' ? thin(others, 500) : others.slice(-160);

    const pose = () => {
      const out: THREE.Matrix4[] = [];
      let parent = new THREE.Matrix4();
      chain.forEach((j, i) => {
        const p = new THREE.Vector3(...joints[j].pos);
        const turn = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)
          .multiply(new THREE.Matrix4().makeRotationAxis(axis, angle[i]))
          .multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
        parent = out[i] = parent.clone().multiply(turn);
      });
      return out;
    };
    const place = (v: number, matrices: THREE.Matrix4[]) => {
      const rest = point(positions, v);
      const posed = new THREE.Vector3();
      for (let k = 0; k < N; k++) {
        const w = weights[v * N + k];
        if (!w) continue;
        const i = chain.indexOf(indices[v * N + k]);
        posed.addScaledVector(i < 0 ? rest : rest.clone().applyMatrix4(matrices[i]), w);
      }
      return posed;
    };
    const palmDistance = (p: THREE.Vector3) => {
      return Math.sqrt(surface.reduce((min, q) => Math.min(min, p.distanceToSquared(q)), Infinity));
    };
    const otherDistance = (p: THREE.Vector3) => Math.sqrt(solid.reduce((min, q) => Math.min(min, p.distanceToSquared(q)), Infinity));
    const touches = (v: number, matrices: THREE.Matrix4[]) => {
      const posed = place(v, matrices);
      // steps are smaller than the margin, so a finger cannot jump through a surface between checks
      return palmDistance(posed) < margin || otherDistance(posed) < margin;
    };

    // only points that start clear of everything can tell us about a new contact
    const free = thin(tips.filter((t) => {
      const p = point(positions, t.v);
      return palmDistance(p) > margin * 2 && otherDistance(p) > margin * 2;
    }), 160);
    let locked = 0; // knuckles below this index have stopped
    for (let step = 1; step <= STEPS && locked < 3; step++) {
      const before = angle.slice();
      for (let i = locked; i < 3; i++) angle[i] = (full[i] * step) / STEPS;
      if (!collide) continue;
      const matrices = pose();
      const hit = free.filter((t) => t.segment >= locked && touches(t.v, matrices));
      if (!hit.length) continue;
      const stop = Math.max(...hit.map((t) => t.segment)) + 1;
      for (let i = locked; i < stop; i++) angle[i] = before[i];
      locked = stop;
    }
    // a thumb rests close to the palm, so contact alone would freeze it: always let it fold most of the way
    if (finger === 'thumb') for (let i = 0; i < 3; i++) angle[i] = Math.max(angle[i], full[i] * 0.7);
    chain.forEach((j, i) => limits.set(joints[j].id, angle[i]));
    if (finger !== 'thumb') {
      const matrices = pose();
      closed.set(side, [...others, ...thin(tips, 160).map((t) => place(t.v, matrices))]);
    }
  }
  return limits;
}

/**
 * Apply the limits to any clip: no finger knuckle bends further than its limit.
 * `amount` (0 to 1) relaxes the hand further.
 */
export function limitFingers(clip: THREE.AnimationClip, joints: Joint[], limits: Limits, amount: number): THREE.AnimationClip {
  const byTrack = new Map<string, number>();
  for (const j of joints) {
    const max = limits.get(j.id);
    if (max !== undefined) byTrack.set(`${nodeName(j.name)}.quaternion`, max);
  }
  const out = clip.clone();
  const q = new THREE.Quaternion();
  for (const track of out.tracks) {
    const max = byTrack.get(track.name);
    if (max === undefined) continue;
    for (let i = 0; i < track.values.length; i += 4) {
      q.fromArray(track.values, i);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      const keep = angle > max ? max / angle : 1;
      new THREE.Quaternion().slerp(q, keep * amount).toArray(track.values, i);
    }
  }
  return out;
}
