/**
 * Rapier (WASM) rigid-body drop, stack & collision simulator for Asset Arranger.
 *
 * Reuses the shared collider generator (src/shared/physics/colliders.js) so
 * Box, Sphere, Capsule and Convex Hull shapes match GLB Optimiser 1:1.
 * Rapier WASM is dynamically imported on first Drop so initial page load pays 0 KB.
 * Engine loader + collider builder live in src/shared/physics/rapier.js (shared with gravityDrop.js).
 */

import * as THREE from 'three';
import { buildColliderWireframe, computeColliderFromObject3D } from '../../../shared/physics/colliders.js';
import { buildRapierColliderDesc, loadRapier } from '../../../shared/physics/rapier.js';
import { worldBox } from './bounds.js';

const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;

/** Every triangle of an object in world space, for a solid that never moves. */
function worldTriangles(object) {
  const vertices = [];
  const indices = [];
  const v = new THREE.Vector3();
  object.updateMatrixWorld(true);
  object.traverse((mesh) => {
    const position = mesh.isMesh && mesh.geometry?.attributes.position;
    if (!position) return;
    const base = vertices.length / 3;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      vertices.push(v.x, v.y, v.z);
    }
    const index = mesh.geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) indices.push(base + (index ? index.getX(i) : i));
  });
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

export class PhysicsSimulator {
  constructor(viewer) {
    this.viewer = viewer;
    this.RAPIER = null;
    this.world = null;
    this.running = false;
    this.hasDropped = false;
    this.accumulator = 0;
    this.elapsed = 0;

    /** @type {Array<{ instance: any, body: any, descriptor: any, wireframe: THREE.Object3D | null }>} */
    this.entries = [];
    /** @type {Map<number, { position: THREE.Vector3, quaternion: THREE.Quaternion }>} */
    this.snapshots = new Map();

    this.colliderGroup = new THREE.Group();
    this.colliderGroup.name = 'PhysicsColliders';
    this.colliderGroup.visible = false;
    this.viewer.scene.add(this.colliderGroup);

    this.options = {
      shape: 'convex',
      gravity: -9.81,
      restitution: 0.25,
      friction: 0.6,
      showColliders: false,
    };
  }

  setOptions(patch) {
    Object.assign(this.options, patch);
    if (this.world && patch.gravity != null) {
      this.world.gravity = { x: 0, y: Number(this.options.gravity), z: 0 };
    }
    if (patch.showColliders != null) {
      this.colliderGroup.visible = Boolean(this.options.showColliders);
      this.viewer.invalidate();
    }
  }

  /**
   * Previews collider wireframes for current visible instances without running physics.
   */
  refreshWireframes(instances) {
    this.clearWireframes();
    const visible = instances.filter((i) => i.object.visible && !i.source?.isGround);
    for (const inst of visible) {
      const desc = computeColliderFromObject3D(inst.object, this.options.shape);
      if (!desc) continue;
      const wire = buildColliderWireframe(desc, 0x3ddc84);
      if (!wire) continue;
      wire.position.copy(inst.object.position);
      wire.quaternion.copy(inst.object.quaternion);
      this.colliderGroup.add(wire);
    }
    this.colliderGroup.visible = Boolean(this.options.showColliders);
    this.viewer.invalidate();
  }

  clearWireframes() {
    while (this.colliderGroup.children.length > 0) {
      const child = this.colliderGroup.children[0];
      this.colliderGroup.remove(child);
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    }
  }

  /**
   * Starts a live Rapier rigid-body drop simulation for all visible instances.
   * Snapshots pre-drop transforms on the first drop so Reset restores cleanly.
   */
  async startDrop(instances, { planeSize = 10 } = {}) {
    // a set like the opening outpost stays still and is solid, triangle by triangle; everything else falls onto it
    const sets = instances.filter((i) => i.object.visible && i.source?.isGround);
    const visible = instances.filter((i) => i.object.visible && !i.source?.isGround);
    if (!visible.length) return { started: false, count: 0 };

    const RAPIER = await loadRapier();
    this.RAPIER = RAPIER;

    // Preserve the very first pre-drop snapshot so repeated Drop presses still Reset cleanly.
    if (!this.hasDropped) {
      this.snapshots.clear();
      for (const inst of visible) {
        this.snapshots.set(inst.id, {
          position: inst.object.position.clone(),
          quaternion: inst.object.quaternion.clone(),
        });
      }
    }

    // If every object is already resting flat on Y ≈ 0, lift them neatly so pressing
    // "Drop" always produces an immediate, visible drop & bounce!
    let highestBottom = -Infinity;
    const boxes = new Map();
    for (const inst of visible) {
      const box = worldBox(inst.object);
      boxes.set(inst.id, box);
      if (!box.isEmpty()) highestBottom = Math.max(highestBottom, box.min.y);
    }
    const allGrounded = Number.isFinite(highestBottom) && highestBottom < 0.2;
    if (allGrounded) {
      visible.forEach((inst, idx) => {
        const lift = 1.6 + idx * 0.12;
        inst.object.position.y += lift;
        // Tiny deterministic nudge so stacked or dropped items settle naturally.
        inst.object.rotation.x += ((idx % 3) - 1) * 0.04;
        inst.object.rotation.z += (((idx + 1) % 3) - 1) * 0.04;
        inst.object.updateMatrixWorld(true);
      });
    }

    this.freeWorld();
    this.clearWireframes();

    this.world = new RAPIER.World({ x: 0, y: Number(this.options.gravity), z: 0 });

    // Thick static ground slab with top surface exactly at Y = 0 (or under the lowest point of a set).
    const halfGround = Math.max(planeSize * 2, 40);
    const floorY = Math.min(0, ...sets.map((i) => worldBox(i.object).min.y));
    const groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, floorY - 0.5, 0));
    const groundCol = RAPIER.ColliderDesc.cuboid(halfGround, 0.5, halfGround)
      .setFriction(0.85)
      .setRestitution(Math.max(0, Math.min(0.9, Number(this.options.restitution))));
    this.world.createCollider(groundCol, groundBody);
    for (const set of sets) {
      const { vertices, indices } = worldTriangles(set.object);
      if (indices.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(0.85), this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
    }

    this.entries = [];
    const restitution = Math.max(0, Math.min(0.9, Number(this.options.restitution)));
    const friction = Math.max(0.05, Math.min(1.5, Number(this.options.friction)));

    for (const inst of visible) {
      const desc = computeColliderFromObject3D(inst.object, this.options.shape);
      if (!desc) continue;

      const pos = inst.object.position;
      const quat = inst.object.quaternion;

      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinearDamping(0.15)
        .setAngularDamping(0.25)
        .setCanSleep(true);

      const body = this.world.createRigidBody(bodyDesc);
      const colDesc = buildRapierColliderDesc(RAPIER, desc)
        .setRestitution(restitution)
        .setFriction(friction)
        .setDensity(1.2);
      this.world.createCollider(colDesc, body);

      const wireframe = buildColliderWireframe(desc, 0x3ddc84);
      if (wireframe) {
        wireframe.position.copy(pos);
        wireframe.quaternion.copy(quat);
        this.colliderGroup.add(wireframe);
      }

      this.entries.push({ instance: inst, body, descriptor: desc, wireframe });
    }

    this.colliderGroup.visible = Boolean(this.options.showColliders);
    this.accumulator = 0;
    this.elapsed = 0;
    this.running = this.entries.length > 0;
    this.hasDropped = this.entries.length > 0;
    this.viewer.invalidate();

    return { started: this.running, count: this.entries.length, lifted: allGrounded };
  }

  /**
   * Advances physics with a fixed 60 Hz timestep. Returns true while active so
   * ArrangerViewer continues rendering smoothly.
   */
  step(delta) {
    if (!this.running || !this.world) return false;

    this.accumulator += Math.min(delta, 0.06);
    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.world.timestep = FIXED_DT;
      this.world.step();
      this.accumulator -= FIXED_DT;
      this.elapsed += FIXED_DT;
      substeps += 1;
    }

    let awakeCount = 0;
    for (const entry of this.entries) {
      const t = entry.body.translation();
      const r = entry.body.rotation();
      // Safety floor guard in case a very tiny/fast object tunnels.
      const clampedY = Math.max(-20, t.y);
      entry.instance.object.position.set(t.x, clampedY, t.z);
      entry.instance.object.quaternion.set(r.x, r.y, r.z, r.w);
      entry.instance.object.updateMatrixWorld(true);
      if (entry.wireframe) {
        entry.wireframe.position.set(t.x, clampedY, t.z);
        entry.wireframe.quaternion.set(r.x, r.y, r.z, r.w);
      }
      if (!entry.body.isSleeping()) awakeCount += 1;
    }

    if (awakeCount === 0 && this.elapsed > 0.6) {
      this.running = false;
      return false;
    }
    return true;
  }

  /**
   * Stops simulation and restores every object to its pre-drop transform.
   */
  reset(instances) {
    this.stop({ keepDroppedFlag: false });
    for (const inst of instances) {
      const snap = this.snapshots.get(inst.id);
      if (!snap) continue;
      inst.object.position.copy(snap.position);
      inst.object.quaternion.copy(snap.quaternion);
      inst.object.updateMatrixWorld(true);
    }
    this.snapshots.clear();
    if (this.options.showColliders) this.refreshWireframes(instances);
    else this.clearWireframes();
    this.viewer.refreshSelectionBoxes();
    this.viewer.invalidate();
  }

  /**
   * Stops simulation, keeping the current settled transforms.
   */
  stop({ keepDroppedFlag = true } = {}) {
    this.running = false;
    if (!keepDroppedFlag) this.hasDropped = false;
    this.freeWorld();
  }

  /**
   * Commits current settled poses and clears the snapshot buffer.
   */
  keepSettled(instances) {
    this.stop({ keepDroppedFlag: false });
    this.snapshots.clear();
    if (this.options.showColliders) this.refreshWireframes(instances);
    else this.clearWireframes();
    this.viewer.refreshSelectionBoxes();
    this.viewer.invalidate();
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

  dispose() {
    this.stop({ keepDroppedFlag: false });
    this.clearWireframes();
    this.viewer.scene.remove(this.colliderGroup);
    this.snapshots.clear();
  }
}
