import * as THREE from 'three';
import { QUALITY } from './presets.js';

const G = 9.81;
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Where a bag can hang from. `parts` are the body parts it needs; `lean` = it rests against the body on one side. */
export const HANG_FROM = {
  shoulders: { label: 'Both shoulders', parts: ['leftShoulder', 'rightShoulder'], lean: true },
  leftShoulder: { label: 'Left shoulder', parts: ['leftShoulder'], lean: true },
  rightShoulder: { label: 'Right shoulder', parts: ['rightShoulder'], lean: true },
  hips: { label: 'Hips', parts: ['hips'], lean: true },
  head: { label: 'Head', parts: ['head'] },
  leftHand: { label: 'Left hand', parts: ['leftHand'] },
  rightHand: { label: 'Right hand', parts: ['rightHand'] },
};

export const HANG_DEFAULTS = { swing: 40, bounce: 40, damping: 40 };

/**
 * A bag hanging from parts of the body: it goes where they go, swings and bounces behind them, and rests against the
 * body instead of passing through it. Has the same methods as StrapSolver, so it is baked the same way.
 *
 * target   the equipment's root bone, which is what moves
 * at       the bones it hangs from (their middle is the point it swings around)
 * turn     the bone whose turning it follows; with two bones in `at`, the line between them counts too
 * centre   the middle of the bag, in target's space
 */
export class BagHang {
  constructor({ target, at, turn, centre, lean, params, quality = 'standard', unit = 1, from = null }) {
    Object.assign(this, { at, turn, lean, params, quality, unit });
    this.bones = [target];
    this.rest = [{ position: target.position.clone(), quaternion: target.quaternion.clone() }];
    this.always = true; // the recorder keeps its position keys: another rig may have some for the same bone
    this.tip = centre.clone();
    this.x = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.goalFrom = new THREE.Vector3();
    this.goalTo = new THREE.Vector3();
    this.steady = new THREE.Matrix4(); // where the bag would be if it didn't swing
    this.frame = new THREE.Matrix4();
    this.time = 0;
    this.ready = false;
    if (from) Object.assign(this, from);
    else this._measure(target, centre);
  }

  /** Taken once, with the character in the pose it was modelled in. */
  _measure(target, centre) {
    target.updateWorldMatrix(true, false);
    const frame = this._readFrame(new THREE.Matrix4());
    const back = frame.clone().invert();
    const pivot = _p.setFromMatrixPosition(frame).clone();
    const middle = centre.clone().applyMatrix4(target.matrixWorld);
    // It has to hang below what it hangs from, however it was placed
    middle.y = Math.min(middle.y, pivot.y - 0.16 * this.unit);
    const away = new THREE.Vector3(middle.x - pivot.x, 0, middle.z - pivot.z);
    if (away.lengthSq() < 1e-8) away.set(0, 0, -1);
    const turnBack = new THREE.Quaternion().setFromRotationMatrix(back);
    const local = (v) => v.clone().applyQuaternion(turnBack);
    this.offset = back.clone().multiply(target.matrixWorld); // the bag, seen from the frame
    this.middle = middle.applyMatrix4(back);
    this.up = local(new THREE.Vector3(0, 1, 0));
    this.away = local(away.normalize());
    this.side = new THREE.Vector3().crossVectors(this.up, this.away).normalize();
    // It turns about the top of the bag, where the straps are sewn on, not about the middle of the neck
    this.pivot = this.away.clone().multiplyScalar(Math.max(0, this.middle.dot(this.away)) * 0.6);
    this.reach = this.middle.distanceTo(this.pivot);
  }

  /** The rigid frame the bag is carried by: where the parts are, turned as the body is. */
  _readFrame(out) {
    const mid = new THREE.Vector3();
    const points = this.at.map((n) => {
      n.updateWorldMatrix(true, false);
      return new THREE.Vector3().setFromMatrixPosition(n.matrixWorld);
    });
    points.forEach((p) => mid.addScaledVector(p, 1 / points.length));
    this.turn.updateWorldMatrix(true, false);
    this.turn.matrixWorld.decompose(_p, _q, _s);
    if (points.length === 2) {
      // Dropping one shoulder tips the bag with it
      const line = points[0].clone().sub(points[1]).normalize();
      this.line ??= line.clone().applyQuaternion(_q.clone().invert());
      _q.premultiply(new THREE.Quaternion().setFromUnitVectors(this.line.clone().applyQuaternion(_q), line));
    }
    return out.compose(mid, _q, _s.set(1, 1, 1));
  }

  _readGoal() {
    this._readFrame(this.frame);
    this.steady.multiplyMatrices(this.frame, this.offset);
    this.goalTo.copy(this.middle).applyMatrix4(this.frame);
  }

  reset() {
    this._readGoal();
    this.goalFrom.copy(this.goalTo);
    this.x.copy(this.goalTo);
    this.v.set(0, 0, 0);
    this.time = 0;
    this.ready = true;
  }

  step(dt) {
    if (!(dt > 0)) return;
    if (!this.ready) this.reset();
    dt = Math.min(dt, 0.1);
    const { unit, x, v } = this;
    this.goalFrom.copy(this.goalTo);
    const was = this.frame.clone();
    this._readGoal();
    if (this.goalTo.distanceTo(this.goalFrom) > Math.max(12 * unit * dt, 0.12 * unit)) {
      // A new clip or a loop point, not movement
      const by = this.frame.clone().multiply(was.invert());
      x.applyMatrix4(by);
      v.applyMatrix4(_m.extractRotation(by));
      this.goalFrom.copy(this.goalTo);
    }
    const turn = new THREE.Quaternion().setFromRotationMatrix(this.frame);
    const axes = [this.away, this.side, this.up].map((a) => a.clone().applyQuaternion(turn));
    const [away, side, up] = axes;
    const speed = this.goalTo.clone().sub(this.goalFrom).divideScalar(dt);
    const { swing, bounce, damping } = this.params;
    // Tight straps hold the bag at 5 swings a second, loose ones at 1.4
    const wide = (2 * Math.PI * THREE.MathUtils.lerp(5, 1.4, Math.sqrt(swing / 100))) ** 2;
    const tall = (2 * Math.PI * THREE.MathUtils.lerp(6, 2, Math.sqrt(bounce / 100))) ** 2;
    const calm = THREE.MathUtils.lerp(0.06, 0.9, damping / 100) * 2;
    const limits = [
      [this.lean ? -0.012 * unit : -this.reach * 0.6, this.reach * (this.lean ? 0.4 : 0.6)],
      [-this.reach * (this.lean ? 0.25 : 0.6), this.reach * (this.lean ? 0.25 : 0.6)],
      [-0.03 * unit * (bounce / 50), 0.045 * unit * (bounce / 50)],
    ];
    // Leaning the body changes which way is down for the bag
    const lean = new THREE.Vector3(0, -1, 0).add(up).multiplyScalar(G * unit * 0.5 * (swing / 50));

    const h = 1 / (QUALITY[this.quality] ?? QUALITY.standard).hz;
    this.time += dt;
    const steps = Math.floor(this.time / h + 1e-6);
    const before = this.time - dt;
    const goal = new THREE.Vector3();
    const off = new THREE.Vector3();
    const rel = new THREE.Vector3();
    for (let s = 1; s <= steps; s++) {
      goal.lerpVectors(this.goalFrom, this.goalTo, THREE.MathUtils.clamp((s * h - before) / dt, 0, 1));
      off.subVectors(x, goal);
      rel.subVectors(v, speed);
      axes.forEach((axis, i) => {
        const k = i === 2 ? tall : wide;
        const push = i === 2 ? 0 : lean.dot(axis);
        // Implicit, so it holds at any frame rate
        const c = calm * Math.sqrt(k);
        const d = off.dot(axis);
        const r = rel.dot(axis);
        const next = (r + h * (push - k * d)) / (1 + h * c + h * h * k);
        v.addScaledVector(axis, next - r);
      });
      x.addScaledVector(v, h);
      off.subVectors(x, goal);
      axes.forEach((axis, i) => {
        const d = off.dot(axis);
        const to = THREE.MathUtils.clamp(d, ...limits[i]);
        if (to === d) return;
        x.addScaledVector(axis, to - d);
        const r = v.dot(axis) - speed.dot(axis);
        if (r * (d - to) > 0) v.addScaledVector(axis, -r);
      });
    }
    this.time -= steps * h;
    this.now = { away, side, up };
  }

  /** Swings the bag around the point it hangs from. */
  write() {
    if (!this.ready) return;
    const [bone] = this.bones;
    const pivot = this.pivot.clone().applyMatrix4(this.frame);
    const turn = new THREE.Quaternion().setFromRotationMatrix(this.frame);
    const up = this.up.clone().applyQuaternion(turn);
    const off = this.x.clone().sub(this.goalTo);
    const lift = off.dot(up);
    const from = this.goalTo.clone().sub(pivot);
    const to = from.clone().add(off).addScaledVector(up, -lift);
    const swing = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
    const world = new THREE.Matrix4().makeTranslation(pivot.clone().addScaledVector(up, lift))
      .multiply(_m.makeRotationFromQuaternion(swing)).multiply(new THREE.Matrix4().makeTranslation(pivot.negate())).multiply(this.steady);
    this._put(bone, world);
  }

  _put(bone, world) {
    bone.parent.updateWorldMatrix(true, false);
    _m.copy(bone.parent.matrixWorld).invert().multiply(world).decompose(bone.position, bone.quaternion, _s);
    bone.updateMatrixWorld(true);
  }

  sync() {
    const off = this.x.clone().sub(this.goalTo);
    this._readGoal();
    this.x.copy(this.goalTo).add(off);
    this.write();
  }

  relax() {
    const [bone] = this.bones;
    bone.position.copy(this.rest[0].position);
    bone.quaternion.copy(this.rest[0].quaternion);
    bone.updateMatrixWorld(true);
  }

  /** The same bag on a copy of the scene. */
  fork(map, quality) {
    const { offset, middle, pivot, up, away, side, reach, line, rest } = this;
    return new BagHang({
      target: map(this.bones[0]), at: this.at.map(map), turn: map(this.turn), centre: this.tip, lean: this.lean,
      params: { ...this.params }, quality, unit: this.unit, from: { offset, middle, pivot, up, away, side, reach, line, rest },
    });
  }
}
