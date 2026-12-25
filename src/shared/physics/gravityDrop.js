/**
 * GravityDrop — the shared "apply gravity to this GLB" simulator.
 *
 * Built on the same Rapier engine and collider shapes as Asset Arranger's Drop
 * (src/shared/physics/rapier.js + colliders.js), but with no dependency on any
 * one viewer, so any tool with a three.js scene can use it:
 *
 *   const sim = new GravityDrop({ floorY: 0 });
 *   await sim.drop([model]);          // lifts, tilts and lets it fall
 *   // in your render loop:
 *   const moving = sim.step(dt);      // false once everything has settled
 *   sim.reset();                      // puts every object back exactly as it was
 *   sim.dispose();
 *
 * Objects can sit anywhere in the scene graph: bodies live in world space and
 * the result is written back into each object's parent space.
 *
 * Preview only: nothing is written into the model file.
 */

import * as THREE from 'three';
import { computeColliderFromObject3D } from './colliders.js';
import { buildRapierColliderDesc, loadRapier } from './rapier.js';

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;
const MAX_SECONDS = 12;
const EARTH_G = 9.81;

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _parentInv = new THREE.Matrix4();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();

export const DEFAULT_GRAVITY_OPTIONS = {
  shape: 'convex', // 'convex' | 'box' | 'sphere' | 'capsule' (same names as colliders.js)
  restitution: 0.3,
  friction: 0.6,
  lift: true, // raise objects resting on the floor so the drop is visible
  tumble: true, // small tilt so the object lands and rolls instead of dropping flat
};

export class GravityDrop {
  constructor({ floorY = 0 } = {}) {
    this.floorY = floorY;
    this.world = null;
    this.entries = [];
    /** @type {Map<THREE.Object3D, { position: THREE.Vector3, quaternion: THREE.Quaternion, scale: THREE.Vector3 }>} */
    this.snapshots = new Map();
    this.running = false;
    this.elapsed = 0;
    this.accumulator = 0;
    this._disposed = false;
  }

  /** True between drop() and reset(): the objects are not in their original pose. */
  get active() {
    return this.snapshots.size > 0;
  }

  /**
   * Starts a drop for the given objects. Resolves once the simulation is running.
   * @param {THREE.Object3D[]} objects
   * @param {Partial<typeof DEFAULT_GRAVITY_OPTIONS>} [options]
   */
  async drop(objects, options = {}) {
    const opts = { ...DEFAULT_GRAVITY_OPTIONS, ...options };
    const list = objects.filter((o) => o && o.visible !== false);
    if (!list.length) return { started: false, count: 0 };

    const RAPIER = await loadRapier();
    if (this._disposed) return { started: false, count: 0 };

    // Restart from the original pose if it was already dropped.
    if (this.active) this._restore();
    this.freeWorld();

    for (const obj of list) {
      this.snapshots.set(obj, {
        position: obj.position.clone(),
        quaternion: obj.quaternion.clone(),
        scale: obj.scale.clone(),
      });
    }

    // Size of the whole group, used to scale lift, ground and gravity so a 2 cm prop
    // and a 180-unit FBX (centimetres) both fall at a speed that looks right.
    _box.makeEmpty();
    for (const obj of list) _box.expandByObject(obj);
    _box.getSize(_size);
    const height = Math.max(_size.y, 1e-3);
    const span = Math.max(_size.x, _size.y, _size.z, 1e-3);
    const unitScale = Math.max(1, height / 2);

    if (opts.lift || opts.tumble) {
      list.forEach((obj, i) => {
        const bottom = new THREE.Box3().setFromObject(obj).min.y;
        if (opts.lift && bottom < this.floorY + height * 0.05) {
          setWorldY(obj, height * 0.6 + i * height * 0.1);
        }
        if (opts.tumble) {
          obj.rotateX(0.32 * (i % 2 ? -1 : 1));
          obj.rotateZ(0.18);
          obj.updateMatrixWorld(true);
        }
      });
    }

    this.world = new RAPIER.World({ x: 0, y: -EARTH_G * unitScale, z: 0 });

    // Thick static slab with its top exactly at floorY.
    const half = Math.max(40, span * 50);
    const thick = Math.max(0.5, span);
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, this.floorY - thick, 0));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half, thick, half).setFriction(0.85).setRestitution(clamp(opts.restitution, 0, 0.9)),
      ground,
    );

    this.entries = [];
    for (const obj of list) {
      const desc = computeColliderFromObject3D(obj, opts.shape);
      if (!desc) continue;
      obj.updateMatrixWorld(true);
      obj.matrixWorld.decompose(_pos, _quat, _scale);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(_pos.x, _pos.y, _pos.z)
          .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w })
          .setLinearDamping(0.15)
          .setAngularDamping(0.25)
          .setCcdEnabled(true)
          .setCanSleep(true),
      );
      this.world.createCollider(
        buildRapierColliderDesc(RAPIER, desc)
          .setRestitution(clamp(opts.restitution, 0, 0.9))
          .setFriction(clamp(opts.friction, 0.05, 1.5))
          .setDensity(1.2),
        body,
      );
      this.entries.push({ object: obj, body, worldScale: _scale.clone() });
    }

    this.elapsed = 0;
    this.accumulator = 0;
    this.running = this.entries.length > 0;
    return { started: this.running, count: this.entries.length };
  }

  /**
   * Advances the simulation and writes the result onto the objects.
   * Returns true while anything is still moving, so callers keep rendering.
   */
  step(delta) {
    if (!this.running || !this.world) return false;

    this.accumulator += Math.min(delta, 0.06);
    let n = 0;
    while (this.accumulator >= FIXED_DT && n < MAX_SUBSTEPS) {
      this.world.timestep = FIXED_DT;
      this.world.step();
      this.accumulator -= FIXED_DT;
      this.elapsed += FIXED_DT;
      n += 1;
    }

    let awake = 0;
    for (const e of this.entries) {
      const t = e.body.translation();
      const r = e.body.rotation();
      _pos.set(t.x, t.y, t.z);
      _quat.set(r.x, r.y, r.z, r.w);
      setWorldTransform(e.object, _pos, _quat, e.worldScale);
      if (!e.body.isSleeping()) awake += 1;
    }

    if ((awake === 0 && this.elapsed > 0.6) || this.elapsed > MAX_SECONDS) {
      this.running = false;
      this.freeWorld();
      return false;
    }
    return true;
  }

  /** Stops and puts every object back exactly where it was before drop(). */
  reset() {
    this.running = false;
    this.freeWorld();
    this._restore();
  }

  _restore() {
    for (const [obj, snap] of this.snapshots) {
      obj.position.copy(snap.position);
      obj.quaternion.copy(snap.quaternion);
      obj.scale.copy(snap.scale);
      obj.updateMatrixWorld(true);
    }
    this.snapshots.clear();
  }

  freeWorld() {
    if (this.world) {
      try {
        this.world.free();
      } catch {
        /* ignore double-free */
      }
      this.world = null;
    }
    this.entries = [];
  }

  /** Frees the engine. Leaves objects where they are (call reset() first to restore). */
  dispose() {
    this._disposed = true;
    this.running = false;
    this.freeWorld();
    this.snapshots.clear();
  }
}

function clamp(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
}

function setWorldTransform(obj, pos, quat, scale) {
  _m.compose(pos, quat, scale);
  if (obj.parent) {
    obj.parent.updateMatrixWorld(true);
    _parentInv.copy(obj.parent.matrixWorld).invert();
    _m.premultiply(_parentInv);
  }
  _m.decompose(obj.position, obj.quaternion, obj.scale);
  obj.updateMatrixWorld(true);
}

function setWorldY(obj, dy) {
  obj.updateMatrixWorld(true);
  obj.matrixWorld.decompose(_pos, _quat, _scale);
  _pos.y += dy;
  setWorldTransform(obj, _pos, _quat, _scale);
}
