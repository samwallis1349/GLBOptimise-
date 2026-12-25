import * as THREE from 'three';
import { ArrangerPropKind, BoneColliderSpec } from '../types/workbench';

// Pre-allocated scratch vectors for zero-GC simulation steps
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _normal = new THREE.Vector3();

// ---------------------------------------------------------------------------
// 1. CHARACTER FACTORY: Verlet / XPBD Articulated Ragdoll Solver
// ---------------------------------------------------------------------------
export interface RagdollParticle {
  id: string;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  restPos: THREE.Vector3;
  radius: number;
  invMass: number;
}

export interface RagdollConstraint {
  a: number;
  b: number;
  restLen: number;
  stiffness: number;
}

export const VANGUARD_BONE_COLLIDERS: BoneColliderSpec[] = [
  { id: 'pelvis', name: 'Pelvis', zone: 'torso', damageMultiplier: 1.0, massKg: 14.5, radius: 0.16, length: 0.18, swingLimitDeg: 35, twistLimitDeg: 25 },
  { id: 'spine', name: 'Spine / Torso', zone: 'torso', damageMultiplier: 1.0, massKg: 18.2, radius: 0.18, length: 0.28, swingLimitDeg: 30, twistLimitDeg: 30 },
  { id: 'chest', name: 'Chest Cuirass', zone: 'torso', damageMultiplier: 1.0, massKg: 16.0, radius: 0.2, length: 0.24, swingLimitDeg: 25, twistLimitDeg: 20 },
  { id: 'head', name: 'Helmet / Head', zone: 'head', damageMultiplier: 2.0, massKg: 5.4, radius: 0.14, length: 0.16, swingLimitDeg: 45, twistLimitDeg: 55 },
  { id: 'l_upper_arm', name: 'Left Upper Arm', zone: 'limbs', damageMultiplier: 0.75, massKg: 3.1, radius: 0.085, length: 0.28, swingLimitDeg: 95, twistLimitDeg: 45 },
  { id: 'l_forearm', name: 'Left Forearm', zone: 'limbs', damageMultiplier: 0.75, massKg: 2.3, radius: 0.072, length: 0.26, swingLimitDeg: 115, twistLimitDeg: 20 },
  { id: 'r_upper_arm', name: 'Right Upper Arm', zone: 'limbs', damageMultiplier: 0.75, massKg: 3.1, radius: 0.085, length: 0.28, swingLimitDeg: 95, twistLimitDeg: 45 },
  { id: 'r_forearm', name: 'Right Forearm', zone: 'limbs', damageMultiplier: 0.75, massKg: 2.3, radius: 0.072, length: 0.26, swingLimitDeg: 115, twistLimitDeg: 20 },
  { id: 'l_thigh', name: 'Left Thigh', zone: 'limbs', damageMultiplier: 0.75, massKg: 8.6, radius: 0.105, length: 0.38, swingLimitDeg: 85, twistLimitDeg: 30 },
  { id: 'l_shin', name: 'Left Shin / Greave', zone: 'limbs', damageMultiplier: 0.75, massKg: 4.8, radius: 0.085, length: 0.38, swingLimitDeg: 110, twistLimitDeg: 10 },
  { id: 'r_thigh', name: 'Right Thigh', zone: 'limbs', damageMultiplier: 0.75, massKg: 8.6, radius: 0.105, length: 0.38, swingLimitDeg: 85, twistLimitDeg: 30 },
  { id: 'r_shin', name: 'Right Shin / Greave', zone: 'limbs', damageMultiplier: 0.75, massKg: 4.8, radius: 0.085, length: 0.38, swingLimitDeg: 110, twistLimitDeg: 10 },
];

export class RagdollSolver {
  particles: RagdollParticle[] = [];
  constraints: RagdollConstraint[] = [];
  indexById = new Map<string, number>();

  constructor() {
    this.initNodes();
  }

  private initNodes() {
    const defs: { id: string; pos: [number, number, number]; radius: number; mass: number }[] = [
      { id: 'pelvis', pos: [0, 0.96, 0], radius: 0.15, mass: 14.5 },
      { id: 'chest', pos: [0, 1.38, 0], radius: 0.19, mass: 18.0 },
      { id: 'head', pos: [0, 1.72, 0], radius: 0.14, mass: 5.4 },
      { id: 'l_shoulder', pos: [-0.26, 1.44, 0], radius: 0.1, mass: 4.0 },
      { id: 'l_elbow', pos: [-0.46, 1.18, 0.04], radius: 0.08, mass: 2.8 },
      { id: 'l_hand', pos: [-0.52, 0.9, 0.12], radius: 0.075, mass: 2.0 },
      { id: 'r_shoulder', pos: [0.26, 1.44, 0], radius: 0.1, mass: 4.0 },
      { id: 'r_elbow', pos: [0.46, 1.18, 0.04], radius: 0.08, mass: 2.8 },
      { id: 'r_hand', pos: [0.52, 0.9, 0.12], radius: 0.075, mass: 2.0 },
      { id: 'l_hip', pos: [-0.12, 0.92, 0], radius: 0.11, mass: 8.0 },
      { id: 'l_knee', pos: [-0.14, 0.5, 0.02], radius: 0.09, mass: 5.0 },
      { id: 'l_foot', pos: [-0.15, 0.08, 0.03], radius: 0.08, mass: 3.5 },
      { id: 'r_hip', pos: [0.12, 0.92, 0], radius: 0.11, mass: 8.0 },
      { id: 'r_knee', pos: [0.14, 0.5, 0.02], radius: 0.09, mass: 5.0 },
      { id: 'r_foot', pos: [0.15, 0.08, 0.03], radius: 0.08, mass: 3.5 },
    ];

    this.particles = defs.map((d, idx) => {
      this.indexById.set(d.id, idx);
      const p = new THREE.Vector3(...d.pos);
      return {
        id: d.id,
        pos: p.clone(),
        prev: p.clone(),
        restPos: p.clone(),
        radius: d.radius,
        invMass: 1 / d.mass,
      };
    });

    const link = (aId: string, bId: string, stiffness = 1.0) => {
      const a = this.indexById.get(aId)!;
      const b = this.indexById.get(bId)!;
      const restLen = this.particles[a].restPos.distanceTo(this.particles[b].restPos);
      this.constraints.push({ a, b, restLen, stiffness });
    };

    // Structural bone links
    link('pelvis', 'chest', 1.0);
    link('chest', 'head', 1.0);
    link('chest', 'l_shoulder', 1.0);
    link('l_shoulder', 'l_elbow', 1.0);
    link('l_elbow', 'l_hand', 1.0);
    link('chest', 'r_shoulder', 1.0);
    link('r_shoulder', 'r_elbow', 1.0);
    link('r_elbow', 'r_hand', 1.0);
    link('pelvis', 'l_hip', 1.0);
    link('l_hip', 'l_knee', 1.0);
    link('l_knee', 'l_foot', 1.0);
    link('pelvis', 'r_hip', 1.0);
    link('r_hip', 'r_knee', 1.0);
    link('r_knee', 'r_foot', 1.0);

    // Cross-bracing constraints for realistic torso & pelvis rigidity (anti-collapse)
    link('l_shoulder', 'r_shoulder', 0.95);
    link('l_shoulder', 'pelvis', 0.85);
    link('r_shoulder', 'pelvis', 0.85);
    link('l_hip', 'r_hip', 0.95);
    link('l_hip', 'chest', 0.75);
    link('r_hip', 'chest', 0.75);
    link('head', 'l_shoulder', 0.4);
    link('head', 'r_shoulder', 0.4);
  }

  reset() {
    for (const p of this.particles) {
      p.pos.copy(p.restPos);
      p.prev.copy(p.restPos);
    }
  }

  applyImpulse(targetId: string, impulse: THREE.Vector3) {
    const idx = this.indexById.get(targetId);
    if (idx === undefined) return;
    const p = this.particles[idx];
    p.prev.sub(impulse);
  }

  step(dt: number, gravity: number) {
    const clampedDt = Math.min(dt, 0.033);
    const dtSq = clampedDt * clampedDt;

    // Verlet integration
    for (const p of this.particles) {
      _vA.subVectors(p.pos, p.prev).multiplyScalar(0.992);
      p.prev.copy(p.pos);
      p.pos.add(_vA);
      p.pos.y -= gravity * dtSq;
    }

    // Solve distance constraints (8 XPBD iterations for crisp limb rigidity)
    for (let iter = 0; iter < 8; iter++) {
      for (const c of this.constraints) {
        const pA = this.particles[c.a];
        const pB = this.particles[c.b];
        _vA.subVectors(pB.pos, pA.pos);
        const dist = _vA.length();
        if (dist < 1e-5) continue;
        const diff = (dist - c.restLen) / dist;
        const wSum = pA.invMass + pB.invMass;
        const corr = diff * c.stiffness;
        pA.pos.addScaledVector(_vA, corr * (pA.invMass / wSum));
        pB.pos.addScaledVector(_vA, -corr * (pB.invMass / wSum));
      }

      // Ground plane collision + friction
      for (const p of this.particles) {
        if (p.pos.y < p.radius) {
          p.pos.y = p.radius;
          const vx = p.pos.x - p.prev.x;
          const vz = p.pos.z - p.prev.z;
          p.prev.x = p.pos.x - vx * 0.72;
          p.prev.z = p.pos.z - vz * 0.72;
        }
        // Keep inside studio arena bounds
        if (Math.abs(p.pos.x) > 3.5) p.pos.x = Math.sign(p.pos.x) * 3.5;
        if (Math.abs(p.pos.z) > 3.5) p.pos.z = Math.sign(p.pos.z) * 3.5;
      }
    }
  }

  getNode(id: string): THREE.Vector3 {
    const idx = this.indexById.get(id);
    return idx !== undefined ? this.particles[idx].pos : _vA.set(0, 1, 0);
  }
}

// ---------------------------------------------------------------------------
// 2. EQUIPMENT ANIMATOR: Segment-to-Segment Capsule Collision
// ---------------------------------------------------------------------------
export interface CapsuleHitResult {
  hit: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  penetration: number;
}

/**
 * Computes exact closest points and penetration between two 3D line segments (capsules).
 */
export function testCapsuleVsCapsule(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  r1: number,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  r2: number,
  outResult: CapsuleHitResult
): boolean {
  _vA.subVectors(q1, p1); // d1
  _vB.subVectors(q2, p2); // d2
  _vC.subVectors(p1, p2); // r

  const a = _vA.dot(_vA);
  const e = _vB.dot(_vB);
  const f = _vB.dot(_vC);

  let s = 0;
  let t = 0;

  if (a <= 1e-6 && e <= 1e-6) {
    s = 0;
    t = 0;
  } else if (a <= 1e-6) {
    s = 0;
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = _vA.dot(_vC);
    if (e <= 1e-6) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = _vA.dot(_vB);
      const denom = a * e - b * b;
      if (denom !== 0) {
        s = THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  // c1 = p1 + d1*s, c2 = p2 + d2*t
  const c1x = p1.x + _vA.x * s;
  const c1y = p1.y + _vA.y * s;
  const c1z = p1.z + _vA.z * s;

  const c2x = p2.x + _vB.x * t;
  const c2y = p2.y + _vB.y * t;
  const c2z = p2.z + _vB.z * t;

  _dir.set(c1x - c2x, c1y - c2y, c1z - c2z);
  const dist = _dir.length();
  const radiusSum = r1 + r2;

  if (dist < radiusSum) {
    if (dist > 1e-5) {
      _normal.copy(_dir).divideScalar(dist);
    } else {
      _normal.set(0, 0, 1);
    }
    outResult.hit = true;
    outResult.penetration = radiusSum - dist;
    outResult.normal.copy(_normal);
    outResult.point.set(
      c2x + _normal.x * r2,
      c2y + _normal.y * r2,
      c2z + _normal.z * r2
    );
    return true;
  }

  outResult.hit = false;
  outResult.penetration = 0;
  return false;
}

// ---------------------------------------------------------------------------
// 3. ASSET ARRANGER: 3D Rigid-Body Stacking & Drop Solver
// ---------------------------------------------------------------------------
export interface ArrangerBody {
  id: number;
  kind: ArrangerPropKind;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  angVel: THREE.Vector3;
  halfExtents: THREE.Vector3;
  mass: number;
  sleeping: boolean;
  mesh: THREE.Object3D;
}

export interface ContactPointRecord {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  depth: number;
}

export class RigidBodyArrangerSolver {
  bodies: ArrangerBody[] = [];
  contacts: ContactPointRecord[] = [];
  private nextId = 1;

  addBody(
    kind: ArrangerPropKind,
    mesh: THREE.Object3D,
    position: THREE.Vector3,
    halfExtents: THREE.Vector3,
    mass: number
  ): ArrangerBody {
    const body: ArrangerBody = {
      id: this.nextId++,
      kind,
      position: position.clone(),
      velocity: new THREE.Vector3((Math.random() - 0.5) * 0.12, 0, (Math.random() - 0.5) * 0.12),
      rotation: new THREE.Euler(0, (Math.random() - 0.5) * 0.35, 0),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3),
      halfExtents: halfExtents.clone(),
      mass,
      sleeping: false,
      mesh,
    };
    this.bodies.push(body);
    return body;
  }

  clear() {
    this.bodies = [];
    this.contacts = [];
  }

  shakeTable() {
    for (const b of this.bodies) {
      b.sleeping = false;
      b.velocity.x += (Math.random() - 0.5) * 3.4;
      b.velocity.z += (Math.random() - 0.5) * 3.4;
      b.velocity.y += Math.random() * 1.1;
      b.angVel.set(
        (Math.random() - 0.5) * 3.2,
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 3.2
      );
    }
  }

  step(dt: number, gravity: number, restitution: number, friction: number) {
    const subSteps = 3;
    const h = Math.min(dt, 0.033) / subSteps;
    this.contacts.length = 0;

    for (let s = 0; s < subSteps; s++) {
      // Integrate velocities & positions
      for (const b of this.bodies) {
        b.velocity.y -= gravity * h;
        b.position.addScaledVector(b.velocity, h);
        b.rotation.x += b.angVel.x * h;
        b.rotation.y += b.angVel.y * h;
        b.rotation.z += b.angVel.z * h;

        // Gentle upright damping when near resting orientation on flat surfaces
        b.angVel.multiplyScalar(0.96);
        b.velocity.multiplyScalar(0.996);

        // Floor collision (y = 0)
        const minY = b.halfExtents.y;
        if (b.position.y < minY) {
          const pen = minY - b.position.y;
          b.position.y = minY;
          if (b.velocity.y < -0.25) {
            b.velocity.y = -b.velocity.y * restitution;
          } else {
            b.velocity.y = 0;
          }
          // Floor friction
          const fricFactor = Math.max(0, 1 - friction * 10 * h);
          b.velocity.x *= fricFactor;
          b.velocity.z *= fricFactor;
          // Settle tilt on floor
          b.rotation.x *= 0.88;
          b.rotation.z *= 0.88;
          b.angVel.multiplyScalar(0.84);

          if (s === subSteps - 1) {
            this.contacts.push({
              point: new THREE.Vector3(b.position.x, 0.01, b.position.z),
              normal: new THREE.Vector3(0, 1, 0),
              depth: pen,
            });
          }
        }

        // Arena bounds
        if (Math.abs(b.position.x) > 3.2) {
          b.position.x = Math.sign(b.position.x) * 3.2;
          b.velocity.x *= -0.5;
        }
        if (Math.abs(b.position.z) > 3.2) {
          b.position.z = Math.sign(b.position.z) * 3.2;
          b.velocity.z *= -0.5;
        }
      }

      // Pairwise AABB/SAT impulse solver
      const n = this.bodies.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = this.bodies[i];
          const b = this.bodies[j];

          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const dz = b.position.z - a.position.z;

          const ox = a.halfExtents.x + b.halfExtents.x - Math.abs(dx);
          const oy = a.halfExtents.y + b.halfExtents.y - Math.abs(dy);
          const oz = a.halfExtents.z + b.halfExtents.z - Math.abs(dz);

          if (ox > 0 && oy > 0 && oz > 0) {
            // Minimum translation axis
            let nx = 0;
            let ny = 0;
            let nz = 0;
            let pen = 0;

            if (oy <= ox && oy <= oz) {
              ny = dy >= 0 ? 1 : -1;
              pen = oy;
            } else if (ox <= oz) {
              nx = dx >= 0 ? 1 : -1;
              pen = ox;
            } else {
              nz = dz >= 0 ? 1 : -1;
              pen = oz;
            }

            const invA = 1 / a.mass;
            const invB = 1 / b.mass;
            const invSum = invA + invB;

            // Position separation
            const corr = pen * 0.85;
            a.position.x -= nx * corr * (invA / invSum);
            a.position.y -= ny * corr * (invA / invSum);
            a.position.z -= nz * corr * (invA / invSum);
            b.position.x += nx * corr * (invB / invSum);
            b.position.y += ny * corr * (invB / invSum);
            b.position.z += nz * corr * (invB / invSum);

            // Relative velocity along normal
            const rvx = b.velocity.x - a.velocity.x;
            const rvy = b.velocity.y - a.velocity.y;
            const rvz = b.velocity.z - a.velocity.z;
            const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;

            if (velAlongNormal < 0) {
              const e = Math.abs(velAlongNormal) > 0.35 ? restitution : 0;
              const jImp = (-(1 + e) * velAlongNormal) / invSum;

              a.velocity.x -= jImp * nx * invA;
              a.velocity.y -= jImp * ny * invA;
              a.velocity.z -= jImp * nz * invA;
              b.velocity.x += jImp * nx * invB;
              b.velocity.y += jImp * ny * invB;
              b.velocity.z += jImp * nz * invB;

              // Tangential friction
              const tx = rvx - velAlongNormal * nx;
              const ty = rvy - velAlongNormal * ny;
              const tz = rvz - velAlongNormal * nz;
              const tLen = Math.hypot(tx, ty, tz);
              if (tLen > 1e-4) {
                const jt = Math.min(tLen / invSum, jImp * friction);
                a.velocity.x += (tx / tLen) * jt * invA;
                a.velocity.y += (ty / tLen) * jt * invA;
                a.velocity.z += (tz / tLen) * jt * invA;
                b.velocity.x -= (tx / tLen) * jt * invB;
                b.velocity.y -= (ty / tLen) * jt * invB;
                b.velocity.z -= (tz / tLen) * jt * invB;
              }

              // Subtle toppling torque when stacking off-center
              if (ny !== 0) {
                const leverX = dx * 0.45;
                const leverZ = dz * 0.45;
                b.angVel.z -= leverX * 0.12;
                b.angVel.x += leverZ * 0.12;
              }
            }

            if (s === subSteps - 1) {
              this.contacts.push({
                point: new THREE.Vector3(
                  (a.position.x + b.position.x) * 0.5,
                  (a.position.y + b.position.y) * 0.5,
                  (a.position.z + b.position.z) * 0.5
                ),
                normal: new THREE.Vector3(nx, ny, nz),
                depth: pen,
              });
            }
          }
        }
      }
    }

    // Update sleep states and sync Three.js transforms
    for (const b of this.bodies) {
      const speedSq = b.velocity.lengthSq() + b.angVel.lengthSq();
      b.sleeping = speedSq < 0.004 && b.position.y <= b.halfExtents.y + 0.04;
      b.mesh.position.copy(b.position);
      b.mesh.rotation.copy(b.rotation);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. ANIMATION OPTIMISER: Spring-Bone Chain & Body Collision Solver
// ---------------------------------------------------------------------------
export interface SpringNode {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  restLocalOffset: THREE.Vector3;
  segLen: number;
}

export class SpringBoneChain {
  nodes: SpringNode[] = [];
  lastCollisionCount = 0;
  maxTipVelocity = 0;

  constructor(segmentOffsets: THREE.Vector3[]) {
    let cursor = new THREE.Vector3();
    for (let i = 0; i < segmentOffsets.length; i++) {
      cursor = cursor.clone().add(segmentOffsets[i]);
      this.nodes.push({
        pos: cursor.clone(),
        prev: cursor.clone(),
        restLocalOffset: segmentOffsets[i].clone(),
        segLen: i === 0 ? 0 : segmentOffsets[i].length(),
      });
    }
  }

  reset(anchorWorld: THREE.Vector3, anchorQuat: THREE.Quaternion) {
    const cur = anchorWorld.clone();
    for (let i = 0; i < this.nodes.length; i++) {
      if (i > 0) {
        _vD.copy(this.nodes[i].restLocalOffset).applyQuaternion(anchorQuat);
        cur.add(_vD);
      }
      this.nodes[i].pos.copy(cur);
      this.nodes[i].prev.copy(cur);
    }
  }

  step(
    dt: number,
    anchorWorld: THREE.Vector3,
    anchorQuat: THREE.Quaternion,
    stiffness: number,
    damping: number,
    windForce: THREE.Vector3,
    bodySpheres: { center: THREE.Vector3; radius: number }[],
    collideBody: boolean
  ) {
    const h = Math.min(dt, 0.033);
    const hSq = h * h;
    this.lastCollisionCount = 0;

    // Pin root node to animated parent bone
    this.nodes[0].pos.copy(anchorWorld);
    this.nodes[0].prev.copy(anchorWorld);

    const dampFactor = Math.max(0.75, 1 - damping * 0.08);
    let maxVel = 0;

    for (let i = 1; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      const parent = this.nodes[i - 1];

      // Rest target in world space relative to parent
      _vB.copy(node.restLocalOffset).applyQuaternion(anchorQuat).add(parent.pos);

      // Velocity from Verlet
      _vA.subVectors(node.pos, node.prev);
      const vMag = _vA.length() / Math.max(h, 0.001);
      if (vMag > maxVel) maxVel = vMag;

      node.prev.copy(node.pos);
      node.pos.addScaledVector(_vA, dampFactor);

      // Gravity + Wind + Spring restoring force toward rest pose
      node.pos.y -= 9.81 * hSq * 0.85;
      node.pos.addScaledVector(windForce, hSq * (0.6 + i * 0.35));
      _vC.subVectors(_vB, node.pos);
      node.pos.addScaledVector(_vC, Math.min(0.65, stiffness * h * 0.16));

      // Length constraint relative to parent
      _dir.subVectors(node.pos, parent.pos);
      const len = _dir.length();
      if (len > 1e-5) {
        node.pos.copy(parent.pos).addScaledVector(_dir, node.segLen / len);
      }

      // Push out against character torso/leg collision spheres
      if (collideBody) {
        for (let s = 0; s < bodySpheres.length; s++) {
          const sph = bodySpheres[s];
          _dir.subVectors(node.pos, sph.center);
          const dist = _dir.length();
          const minDist = sph.radius + 0.05;
          if (dist < minDist) {
            this.lastCollisionCount++;
            if (dist > 1e-5) _dir.divideScalar(dist);
            else _dir.set(0, 0, -1);
            node.pos.copy(sph.center).addScaledVector(_dir, minDist);
            // Re-enforce bone length after collision push-out
            _dir.subVectors(node.pos, parent.pos);
            const newLen = _dir.length();
            if (newLen > 1e-5) {
              node.pos.copy(parent.pos).addScaledVector(_dir, node.segLen / newLen);
            }
          }
        }
      }

      // Floor guard
      if (node.pos.y < 0.04) node.pos.y = 0.04;
    }

    this.maxTipVelocity = maxVel;
  }
}
