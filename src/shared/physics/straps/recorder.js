import * as THREE from 'three';

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _turn = new THREE.Quaternion();

/** Clips that play once; anything else is treated as a loop and its last frame made to meet its first. */
export const playsOnce = (name = '') => /death|die|jump|land|attack|hit|fall|stop/i.test(name);

/** Drops keys that a straight line between their neighbours already gives. */
export function reduceKeys(times, values, size, tolerance) {
  const n = times.length;
  const keep = [0];
  let from = 0;
  const fits = (to) => {
    for (let k = from + 1; k < to; k++) {
      const a = (times[k] - times[from]) / (times[to] - times[from]);
      for (let c = 0; c < size; c++) {
        const line = values[from * size + c] * (1 - a) + values[to * size + c] * a;
        if (Math.abs(line - values[k * size + c]) > tolerance) return false;
      }
    }
    return true;
  };
  for (let i = 2; i < n; i++) {
    if (!fits(i)) {
      from = i - 1;
      keep.push(from);
    }
  }
  if (n > 1) keep.push(n - 1);
  return {
    times: Float32Array.from(keep, (i) => times[i]),
    values: Float32Array.from(keep.flatMap((i) => Array.from(values.slice(i * size, (i + 1) * size)))),
  };
}

/** Records strap bones frame by frame and turns them into keyframe tracks. */
export class StrapRecorder {
  constructor(solvers) {
    this.rows = solvers.flatMap((s) => s.bones.map((bone, i) => ({
      bone,
      always: s.always,
      rest: s.rest[i].position,
      reach: s.rest.reduce((m, r) => Math.max(m, r.position.length()), s.tip.length()),
      pos: [],
      quat: [],
    })));
    this.times = [];
  }

  capture(time) {
    this.times.push(time);
    for (const { bone, pos, quat } of this.rows) {
      _a.copy(bone.quaternion);
      // Stay on the same side as the last key, or players spin the long way round
      const n = quat.length;
      if (n && _a.dot(_b.fromArray(quat, n - 4)) < 0) _a.set(-_a.x, -_a.y, -_a.z, -_a.w);
      pos.push(...bone.position.toArray());
      quat.push(..._a.toArray());
    }
  }

  /** Spreads the gap between the last frame and the first over the end of the clip, so a loop has no jump. */
  _close({ pos, quat }) {
    const n = this.times.length;
    const from = Math.floor(n * 0.7);
    const last = n - 1;
    const gap = [0, 1, 2].map((c) => pos[c] - pos[last * 3 + c]);
    _turn.fromArray(quat, 0).multiply(_a.fromArray(quat, last * 4).invert());
    for (let i = from; i < n; i++) {
      const x = (i - from) / (last - from);
      const w = x * x * (3 - 2 * x);
      for (let c = 0; c < 3; c++) pos[i * 3 + c] += gap[c] * w;
      _a.fromArray(quat, i * 4);
      _b.copy(_turn).multiply(_a);
      if (_a.dot(_b) < 0) _b.set(-_b.x, -_b.y, -_b.z, -_b.w);
      _a.slerp(_b, w).toArray(quat, i * 4);
    }
  }

  finish({ loop }) {
    let before = 0;
    let after = 0;
    const tracks = [];
    for (const row of this.rows) {
      if (loop && this.times.length > 6) this._close(row);
      const quat = reduceKeys(this.times, row.quat, 4, 0.0012);
      tracks.push(new THREE.QuaternionKeyframeTrack(`${row.bone.name}.quaternion`, quat.times, quat.values));
      before += this.times.length * 2;
      after += quat.times.length;
      // Bones only need position keys where the strap gave a little or its end is tied elsewhere
      const slack = row.reach * 0.002;
      const moved = row.always || row.pos.some((v, i) => Math.abs(v - row.rest.getComponent(i % 3)) > slack);
      if (moved) {
        const pos = reduceKeys(this.times, row.pos, 3, slack);
        tracks.push(new THREE.VectorKeyframeTrack(`${row.bone.name}.position`, pos.times, pos.values));
        after += pos.times.length;
      }
    }
    return { tracks, before, after };
  }
}
