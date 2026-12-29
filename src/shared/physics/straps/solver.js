import * as THREE from 'three';
import { QUALITY } from './presets.js';

const G = 9.81;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _want = new THREE.Vector3();
const _cur = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();

/** Share of the way back to its target a spring of strength k takes a point in a step h. Never overshoots. */
const pull = (k, h) => (k * h * h) / (1 + k * h * h);

function closestOnSegment(p, a, b, out) {
  _w.subVectors(b, a);
  const len = _w.lengthSq();
  const t = len < 1e-12 ? 0 : THREE.MathUtils.clamp(_v.subVectors(p, a).dot(_w) / len, 0, 1);
  return out.copy(a).addScaledVector(_w, t);
}

/**
 * One strap as a chain of points in world space (position based dynamics), driving a chain of bones.
 *
 * bones      parent to child; bones[0] hangs off `carrier`
 * rest       each bone's local position and quaternion as modelled
 * tip        where the strap ends, in the last bone's space
 * root/end   { node, offset } the points the ends are tied to; root defaults to the carrier, end null = free
 * unit       world units per metre
 * hang       set when the bag swings from the body: the strap's middle then lies on the body, its ends go with the bag
 */
export class StrapSolver {
  constructor({ bones, carrier, rest, tip, root = null, end = null, hang = null, params, quality = 'standard', unit = 1 }) {
    Object.assign(this, { bones, carrier, rest, tip, root, end, hang, params, quality, unit });
    const n = bones.length + 1;
    this.count = n;
    const vecs = () => Array.from({ length: n }, () => new THREE.Vector3());
    this.x = vecs(); // now
    this.p = vecs(); // start of the substep
    this.v = vecs();
    this.goal = vecs(); // the modelled shape, carried along by the character
    this.goalFrom = vecs();
    this.goalTo = vecs();
    this.push = vecs();
    this.work = { n: vecs(), up: new Float64Array(n), pull: new Float64Array(n) };
    this.error = 0;
    this.allow = [];
    this.contacts = 0;
    this.time = 0;
    this.ready = false;
    this.carried = new THREE.Matrix4();

    // The modelled shape in the carrier's space
    const at = new THREE.Matrix4();
    this.shape = rest.map(({ position, quaternion, scale }) => {
      at.multiply(_m.compose(position, quaternion, scale ?? _s.set(1, 1, 1)));
      return new THREE.Vector3().setFromMatrixPosition(at);
    });
    this.shape.push(tip.clone().applyMatrix4(at));
    // Each segment's direction in its own bone's space
    this.dirs = bones.map((_, i) => (i + 1 < bones.length ? rest[i + 1].position : tip).clone().normalize());
    let total = 0;
    this.along = [0];
    for (let i = 1; i < n; i++) this.along.push((total += this.shape[i].distanceTo(this.shape[i - 1])));
    this.along = this.along.map((d) => d / (total || 1));
    this.lies = this.along.map((t) => Math.sin(Math.PI * t));
  }

  /** Where the modelled shape is now, stretched to meet its two attachment points. */
  _readGoal(out) {
    this.carrier.updateWorldMatrix(true, false);
    for (let i = 0; i < this.count; i++) out[i].copy(this.shape[i]).applyMatrix4(this.carrier.matrixWorld);
    this.lengths = out.slice(1).map((p, i) => Math.max(1e-6, p.distanceTo(out[i])));
    const shift = (anchor, i) => {
      if (!anchor) return null;
      anchor.node.updateWorldMatrix(true, false);
      return new THREE.Vector3().copy(anchor.offset).applyMatrix4(anchor.node.matrixWorld).sub(out[i]);
    };
    const a = shift(this.root, 0);
    const b = shift(this.end, this.count - 1);
    if (a || b) {
      for (let i = 0; i < this.count; i++) {
        const t = this.along[i];
        if (a) out[i].addScaledVector(a, b ? 1 - t : 1);
        if (b) out[i].addScaledVector(b, t);
      }
    }
    if (this.hang) for (let i = 0; i < this.count; i++) out[i].lerp(_v.copy(this.shape[i]).applyMatrix4(this.hang.steady), this.lies[i]);
    return out;
  }

  /** Back to the modelled shape, at rest. */
  reset(colliders = []) {
    this._readGoal(this.goalTo);
    this.carried.copy(this.carrier.matrixWorld);
    for (let i = 0; i < this.count; i++) {
      this.goalFrom[i].copy(this.goalTo[i]);
      this.x[i].copy(this.goalTo[i]);
      this.p[i].copy(this.goalTo[i]);
      this.v[i].set(0, 0, 0);
    }
    // A strap modelled partly inside the body or pack may stay that deep, never deeper: otherwise it pops out
    const r = this._radius();
    this.allow = colliders.map((c) => {
      const { a, b, radius } = c.read();
      const deep = (p) => THREE.MathUtils.clamp(radius + r - closestOnSegment(p, a, b, _cur).distanceTo(p), 0, radius + r);
      return {
        points: this.x.map(deep),
        middles: this.lengths.map((_, i) => deep(_axis.addVectors(this.x[i], this.x[i + 1]).multiplyScalar(0.5))),
      };
    });
    this.time = 0;
    this.contacts = 0;
    this.ready = true;
  }

  _radius() {
    return (this.params.radius ?? 0.01) * this.unit;
  }

  step(dt, colliders = [], floor = null) {
    if (!(dt > 0)) return;
    if (!this.ready || this.allow.length !== colliders.length) this.reset(colliders);
    dt = Math.min(dt, 0.1);
    this.goalTo.forEach((p, i) => this.goalFrom[i].copy(p));
    this._readGoal(this.goalTo);

    // A jump too big to be movement (new clip, a loop point, a teleport): take the strap along, don't whip it
    const far = Math.max(12 * this.unit * dt, 0.12 * this.unit);
    if (this.goalTo.some((p, i) => p.distanceTo(this.goalFrom[i]) > far)) {
      const by = this.carrier.matrixWorld.clone().multiply(this.carried.invert());
      const turn = new THREE.Matrix4().extractRotation(by);
      for (let i = 0; i < this.count; i++) {
        this.x[i].applyMatrix4(by);
        this.v[i].applyMatrix4(turn);
        this.goalFrom[i].copy(this.goalTo[i]);
      }
    }
    this.carried.copy(this.carrier.matrixWorld);

    const { hz, iterations } = QUALITY[this.quality] ?? QUALITY.standard;
    const h = 1 / hz;
    const shapes = colliders.map((c) => c.read());
    this.time += dt;
    const steps = Math.floor(this.time * hz + 1e-6);
    const before = this.time - dt;
    for (let s = 1; s <= steps; s++) {
      const t = THREE.MathUtils.clamp((s * h - before) / dt, 0, 1);
      for (let i = 0; i < this.count; i++) this.goal[i].lerpVectors(this.goalFrom[i], this.goalTo[i], t);
      this._substep(h, iterations, shapes, floor, dt);
    }
    this.time -= steps * h;
  }

  _substep(h, iterations, shapes, floor, dt) {
    const { params: k, unit, x, p, v, count, lengths, goal } = this;
    const mass = Math.max(0.02, k.mass);
    const last = count - 1;
    const held = (i) => i === 0 || (i === last && this.end);
    const inner = Math.exp(-(k.damping / 100) * 14 * h);
    const air = Math.exp(-((k.drag / 100) * 1.6 * h) / mass);
    const shapePull = pull(((k.spring / 100) ** 2 * 140) / mass, h);
    // More bones share the same bend, so each joint has to be stiffer for the strap to feel the same
    const bend = ((k.stiffness / 100) ** 2 * 9000 * (this.bones.length / 6) ** 3) / mass;
    const give = bend > 0 ? 1 / (bend * h * h) : Infinity;
    this.push.forEach((f) => f.set(0, 0, 0));
    const limit = THREE.MathUtils.degToRad(k.bend);
    const top = 14 * unit;

    for (let i = 0; i < count; i++) {
      p[i].copy(x[i]);
      if (held(i)) {
        x[i].copy(goal[i]);
        continue;
      }
      v[i].y -= G * unit * k.gravity * h;
      v[i].multiplyScalar(air);
      // Damping is measured against the moving character, so it calms the swing without dragging the strap behind
      _w.subVectors(this.goalTo[i], this.goalFrom[i]).divideScalar(dt);
      v[i].sub(_w).multiplyScalar(inner).add(_w);
      if (v[i].lengthSq() > top * top) v[i].setLength(top);
      x[i].addScaledVector(v[i], h);
      x[i].lerp(goal[i], this.hang ? Math.max(shapePull, pull(260 * this.lies[i], h)) : shapePull);
    }

    this.contacts = 0;
    for (let it = 0; it < iterations; it++) {
      this._bend(give, limit, held);
      this._lengths(held);
      if (shapes.length || floor !== null) this._collide(shapes, floor, held, it === iterations - 1);
    }
    for (let it = 0; it < 6 && this.error > 1e-4; it++) this._lengths(held);
    for (let i = 0; i < count; i++) v[i].subVectors(x[i], p[i]).divideScalar(h);
  }

  /**
   * Bending: each segment leans towards its modelled angle to the one before, and never past the limit.
   * The push on a joint is taken back from its two neighbours, as in a real strip, so nothing is driven from outside.
   */
  _bend(give, limit, held) {
    const { x, lengths, rest, dirs, bones, push } = this;
    _pq.setFromRotationMatrix(_m.extractRotation(this.carrier.matrixWorld));
    for (let i = 0; i < bones.length; i++) {
      _pq.multiply(rest[i].quaternion);
      _want.copy(dirs[i]).applyQuaternion(_pq);
      _cur.subVectors(x[i + 1], x[i]);
      if (_cur.lengthSq() < 1e-14) _cur.copy(_want);
      _cur.normalize();
      _r.setFromUnitVectors(_want, _cur);
      const angle = _want.angleTo(_cur);
      // The first joint is where the strap is sewn on: let it hinge further than the ones along it
      const max = i === 0 ? Math.min(Math.PI, limit * 1.6) : limit;
      const over = angle > max;
      const wA = i > 0 && !held(i - 1) ? 1 : 0;
      const wB = held(i) ? 0 : 1;
      const wC = held(i + 1) ? 0 : 1;
      const w = wA + 4 * wB + wC;
      if (w && angle > 1e-6 && (over || give !== Infinity)) {
        if (over) {
          _axis.crossVectors(_want, _cur);
          if (_axis.lengthSq() < 1e-12) _axis.set(1, 0, 0).cross(_want);
          _want.applyAxisAngle(_axis.normalize(), max);
        }
        _v.subVectors(_want, _cur).multiplyScalar(lengths[i]);
        if (over) _v.divideScalar(w);
        else {
          _v.addScaledVector(push[i], -give).divideScalar(w + give);
          push[i].add(_v);
        }
        if (wA) x[i - 1].add(_v);
        if (wB) x[i].addScaledVector(_v, -2);
        if (wC) x[i + 1].add(_v);
      }
      _pq.premultiply(_r);
    }
  }

  /** Puts every segment back to its length at once: one tridiagonal solve for the whole chain. */
  _lengths(held) {
    const { x, lengths, count } = this;
    const m = count - 1;
    const { n, up, pull: f } = this.work;
    this.error = 0;
    for (let i = 0; i < m; i++) {
      n[i].subVectors(x[i + 1], x[i]);
      const len = n[i].length() || 1e-9;
      n[i].divideScalar(len);
      f[i] = len - lengths[i];
      this.error = Math.max(this.error, Math.abs(f[i]) / lengths[i]);
    }
    const w = (i) => (held(i) ? 0 : 1);
    let below = 0;
    for (let i = 0; i < m; i++) {
      const diag = w(i) + w(i + 1) + 1e-3 - (i ? below * up[i - 1] : 0);
      const next = i + 1 < m ? -w(i + 1) * n[i].dot(n[i + 1]) : 0;
      f[i] = (f[i] - (i ? below * f[i - 1] : 0)) / diag;
      up[i] = next / diag;
      below = next;
    }
    for (let i = m - 2; i >= 0; i--) f[i] -= up[i] * f[i + 1];
    for (let i = 0; i < count; i++) {
      if (held(i)) continue;
      _v.set(0, 0, 0);
      if (i < m) _v.addScaledVector(n[i], f[i]);
      if (i > 0) _v.addScaledVector(n[i - 1], -f[i - 1]);
      x[i].add(_v.clampLength(0, lengths[Math.min(i, m - 1)] * 0.5));
    }
  }

  _collide(shapes, floor, held, count) {
    const r = this._radius();
    const { x, p } = this;
    const out = (point, shape, deep, apply) => {
      closestOnSegment(point, shape.a, shape.b, _cur);
      _axis.subVectors(point, _cur);
      const d = _axis.length();
      const need = shape.radius + r - deep - d;
      if (need <= 0 || d < 1e-9) return;
      apply(_axis.multiplyScalar(need / d));
      if (count) this.contacts += 1;
    };
    shapes.forEach((shape, c) => {
      const deep = this.allow[c];
      for (let i = 1; i < x.length; i++) {
        // The middle of a segment, so a strap can't pass through a limb between two joints
        out(_w.addVectors(x[i - 1], x[i]).multiplyScalar(0.5).clone(), shape, deep.middles[i - 1], (push) => {
          if (!held(i - 1)) x[i - 1].add(push);
          if (!held(i)) x[i].add(push);
        });
        if (held(i)) continue;
        out(x[i], shape, deep.points[i], (push) => {
          x[i].add(push);
          // Friction: a strap lying on something slides less
          p[i].lerp(x[i], 0.06);
        });
      }
    });
    if (floor !== null) for (let i = 1; i < x.length; i++) if (!held(i) && x[i].y < floor + r) x[i].y = floor + r;
  }

  /** Turns the points into bone rotations, with as little twist as the bend allows. */
  write() {
    const { bones, rest, dirs, x, carrier } = this;
    if (!this.ready) return;
    // The picture may be a few milliseconds past the last substep: close the gap so the ends sit exactly on their anchors
    carrier.updateWorldMatrix(true, false);
    const lag = _want.subVectors(this.goalTo[0], x[0]).clone();
    const lagEnd = this.end ? _want.subVectors(this.goalTo[this.count - 1], x[this.count - 1]).clone() : lag;
    const at = (i) => _w.copy(x[i]).addScaledVector(lag, 1 - this.along[i]).addScaledVector(lagEnd, this.along[i]);

    const parentQ = new THREE.Quaternion();
    carrier.matrixWorld.decompose(_v, parentQ, _s);
    let parentM = carrier.matrixWorld;
    const here = at(0).clone();
    const next = new THREE.Vector3();
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      next.copy(at(i + 1));
      _q.copy(parentQ).multiply(rest[i].quaternion);
      _want.copy(dirs[i]).applyQuaternion(_q);
      _cur.subVectors(next, here).normalize();
      _q.premultiply(_r.setFromUnitVectors(_want, _cur));
      bone.position.copy(here).applyMatrix4(_m.copy(parentM).invert());
      bone.quaternion.copy(parentQ).invert().multiply(_q).normalize();
      bone.updateMatrix();
      bone.matrixWorld.multiplyMatrices(parentM, bone.matrix);
      parentM = bone.matrixWorld;
      parentQ.copy(_q);
      here.copy(next);
    }
    bones[bones.length - 1].updateMatrixWorld(true);
  }

  /** Same strap shape, moved onto where the anchors are now; no time passes. */
  sync() {
    this._readGoal(this.goalTo);
    this.write();
  }

  /** Bones back to the modelled pose. */
  relax() {
    this.bones.forEach((b, i) => {
      b.position.copy(this.rest[i].position);
      b.quaternion.copy(this.rest[i].quaternion);
    });
    this.bones[0].updateMatrixWorld(true);
  }

  /** Longest a segment is over its modelled length: 0.02 = 2%. */
  get stretch() {
    return Math.max(...this.lengths.map((len, i) => this.x[i].distanceTo(this.x[i + 1]) / len - 1));
  }
}
