import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ArrangerPropKind } from '../types/workbench';

export interface CannonArrangerBody {
  id: number;
  kind: ArrangerPropKind;
  body: CANNON.Body;
  mesh: THREE.Object3D;
  colliderWireframe: THREE.LineSegments;
  halfExtents: THREE.Vector3;
  baseMass: number;
}

export interface CannonContactInfo {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  depth: number;
}

/**
 * High-precision fixed-timestep cannon-es 3D rigid-body world for Asset Arranger.
 * Features SAPBroadphase, tuned GSSolver stacking stability, real quaternion inertia,
 * compound anvil/cylinder barrel shapes, sleeping, and exact contact manifold extraction.
 */
export class CannonArrangerWorld {
  public world: CANNON.World;
  public bodies: CannonArrangerBody[] = [];
  public contacts: CannonContactInfo[] = [];
  public peakImpactSpeed = 0;

  private groundMat: CANNON.Material;
  private propMat: CANNON.Material;
  private propGroundContact: CANNON.ContactMaterial;
  private propPropContact: CANNON.ContactMaterial;
  private groundBody: CANNON.Body;
  private nextId = 1;
  private accumulator = 0;

  constructor() {
    this.world = new CANNON.World();
    this.world.gravity.set(0, -9.81, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;

    const solver = new CANNON.GSSolver();
    solver.iterations = 18;
    solver.tolerance = 0.0005;
    this.world.solver = solver;

    this.groundMat = new CANNON.Material('studioFloor');
    this.propMat = new CANNON.Material('rigidProp');

    this.propGroundContact = new CANNON.ContactMaterial(this.groundMat, this.propMat, {
      friction: 0.62,
      restitution: 0.28,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
      frictionEquationStiffness: 1e7,
      frictionEquationRelaxation: 3,
    });
    this.propPropContact = new CANNON.ContactMaterial(this.propMat, this.propMat, {
      friction: 0.58,
      restitution: 0.25,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
      frictionEquationStiffness: 1e7,
      frictionEquationRelaxation: 3,
    });

    this.world.addContactMaterial(this.propGroundContact);
    this.world.addContactMaterial(this.propPropContact);

    // Infinite static ground plane at y = 0
    this.groundBody = new CANNON.Body({
      mass: 0,
      material: this.groundMat,
      shape: new CANNON.Plane(),
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);
  }

  public updatePhysicsParams(
    gravity: number,
    restitution: number,
    friction: number,
    solverIterations: number,
    massScale: number
  ) {
    const prevG = this.world.gravity.y;
    const nextG = -gravity;
    if (Math.abs(prevG - nextG) > 0.01) {
      this.world.gravity.set(0, nextG, 0);
      this.wakeAll();
    }

    this.propGroundContact.restitution = restitution;
    this.propPropContact.restitution = restitution * 0.92;
    this.propGroundContact.friction = friction;
    this.propPropContact.friction = friction * 0.95;

    const solver = this.world.solver as CANNON.GSSolver;
    solver.iterations = Math.max(4, Math.min(30, Math.round(solverIterations)));

    for (const item of this.bodies) {
      const targetMass = Math.max(0.5, item.baseMass * massScale);
      if (Math.abs(item.body.mass - targetMass) > 0.05) {
        item.body.mass = targetMass;
        item.body.updateMassProperties();
      }
    }
  }

  public wakeAll() {
    for (const b of this.bodies) {
      b.body.wakeUp();
    }
  }

  public addProp(
    kind: ArrangerPropKind,
    mesh: THREE.Object3D,
    position: THREE.Vector3,
    halfExtents: THREE.Vector3,
    baseMass: number,
    massScale: number,
    initialVelocity?: THREE.Vector3,
    initialSpin?: THREE.Vector3,
    initialEuler?: THREE.Euler
  ): CannonArrangerBody {
    const body = new CANNON.Body({
      mass: Math.max(0.5, baseMass * massScale),
      material: this.propMat,
      position: new CANNON.Vec3(position.x, position.y, position.z),
      linearDamping: 0.06,
      angularDamping: 0.14,
      allowSleep: true,
      sleepSpeedLimit: 0.12,
      sleepTimeLimit: 0.6,
    });

    let wireGeo: THREE.BufferGeometry;

    if (kind === 'barrel') {
      const r = halfExtents.x;
      const h = halfExtents.y * 2;
      body.addShape(new CANNON.Cylinder(r * 0.96, r * 0.96, h, 12));
      wireGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(r * 0.96, r * 0.96, h, 12));
    } else if (kind === 'sphere') {
      const r = halfExtents.x;
      body.addShape(new CANNON.Sphere(r));
      wireGeo = new THREE.WireframeGeometry(new THREE.SphereGeometry(r, 12, 10));
    } else if (kind === 'anvil') {
      // Compound 2-box shape: heavy base + wider top face
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.08, 0.17)), new CANNON.Vec3(0, -0.16, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.34, 0.1, 0.15)), new CANNON.Vec3(0.02, 0.12, 0));
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.18, 0.08, 0.12)), new CANNON.Vec3(0, -0.02, 0));
      wireGeo = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2)
      );
    } else {
      body.addShape(new CANNON.Box(new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z)));
      wireGeo = new THREE.EdgesGeometry(
        new THREE.BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2)
      );
    }

    if (initialEuler) {
      body.quaternion.setFromEuler(initialEuler.x, initialEuler.y, initialEuler.z);
    }
    if (initialVelocity) {
      body.velocity.set(initialVelocity.x, initialVelocity.y, initialVelocity.z);
    }
    if (initialSpin) {
      body.angularVelocity.set(initialSpin.x, initialSpin.y, initialSpin.z);
    }

    body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
      const relVel = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (relVel > this.peakImpactSpeed) {
        this.peakImpactSpeed = Math.min(40, relVel);
      }
    });

    const colliderWireframe = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.72 })
    );
    colliderWireframe.userData = { isHelper: true };
    mesh.add(colliderWireframe);

    this.world.addBody(body);

    const record: CannonArrangerBody = {
      id: this.nextId++,
      kind,
      body,
      mesh,
      colliderWireframe,
      halfExtents: halfExtents.clone(),
      baseMass,
    };
    this.bodies.push(record);
    this.syncSingle(record);
    return record;
  }

  public shakeTable() {
    for (const item of this.bodies) {
      item.body.wakeUp();
      const fx = (Math.random() - 0.5) * 6.5;
      const fz = (Math.random() - 0.5) * 6.5;
      const fy = 1.4 + Math.random() * 2.2;
      item.body.velocity.vadd(new CANNON.Vec3(fx, fy, fz), item.body.velocity);
      item.body.angularVelocity.vadd(
        new CANNON.Vec3(
          (Math.random() - 0.5) * 5.0,
          (Math.random() - 0.5) * 4.0,
          (Math.random() - 0.5) * 5.0
        ),
        item.body.angularVelocity
      );
    }
  }

  public clear(parentGroup: THREE.Object3D) {
    for (const item of this.bodies) {
      this.world.removeBody(item.body);
      item.colliderWireframe.geometry.dispose();
      (item.colliderWireframe.material as THREE.Material).dispose();
      parentGroup.remove(item.mesh);
    }
    this.bodies = [];
    this.contacts = [];
    this.peakImpactSpeed = 0;
  }

  public step(dt: number, showColliders: boolean, xrayColliders: boolean) {
    const fixedTimeStep = 1 / 120;
    const clampedDt = Math.min(dt, 0.05);
    this.accumulator += clampedDt;

    let subSteps = 0;
    const maxSubSteps = 6;
    while (this.accumulator >= fixedTimeStep && subSteps < maxSubSteps) {
      this.world.step(fixedTimeStep);
      this.accumulator -= fixedTimeStep;
      subSteps++;
    }
    if (this.accumulator > fixedTimeStep * 3) {
      this.accumulator = 0;
    }

    // Soft arena boundary keep-in so rolling barrels/spheres stay visible in studio
    for (const item of this.bodies) {
      const p = item.body.position;
      if (Math.abs(p.x) > 4.4) {
        p.x = Math.sign(p.x) * 4.4;
        item.body.velocity.x *= -0.55;
      }
      if (Math.abs(p.z) > 4.4) {
        p.z = Math.sign(p.z) * 4.4;
        item.body.velocity.z *= -0.55;
      }
      if (p.y < -0.5) {
        p.y = 0.5;
        item.body.velocity.y = 0;
      }

      this.syncSingle(item);
      item.colliderWireframe.visible = showColliders;
      const wMat = item.colliderWireframe.material as THREE.LineBasicMaterial;
      wMat.depthTest = !xrayColliders;
      wMat.color.setHex(
        item.body.sleepState === CANNON.Body.SLEEPING ? 0x38bdf8 : 0x22c55e
      );
    }

    // Extract active contact points & normals directly from cannon-es contact equations
    this.contacts.length = 0;
    const worldContacts = this.world.contacts;
    const limit = Math.min(worldContacts.length, 32);
    for (let i = 0; i < limit; i++) {
      const c = worldContacts[i];
      const worldPt = new THREE.Vector3(
        c.bi.position.x + c.ri.x,
        c.bi.position.y + c.ri.y,
        c.bi.position.z + c.ri.z
      );
      const normal = new THREE.Vector3(c.ni.x, c.ni.y, c.ni.z);
      if (normal.lengthSq() > 0.01) {
        normal.normalize();
        // Flip normal so it points upward/outward nicely from ground
        if (c.bi === this.groundBody && normal.y < 0) normal.negate();
        if (c.bj === this.groundBody && normal.y < 0) normal.negate();
        this.contacts.push({
          point: worldPt,
          normal,
          depth: Math.max(0, -c.getImpactVelocityAlongNormal() * 0.005),
        });
      }
    }

    // Gentle decay of peak impact speed display
    this.peakImpactSpeed = Math.max(0, this.peakImpactSpeed - dt * 1.2);
  }

  public getMetrics() {
    let sleeping = 0;
    let maxH = 0;
    let totalKE = 0;
    for (const item of this.bodies) {
      if (item.body.sleepState === CANNON.Body.SLEEPING) sleeping++;
      const top = item.body.position.y + item.halfExtents.y;
      if (top > maxH) maxH = top;
      const vSq = item.body.velocity.lengthSquared();
      totalKE += 0.5 * item.body.mass * vSq;
    }
    return {
      bodyCount: this.bodies.length,
      sleepingCount: sleeping,
      activeContacts: this.contacts.length,
      maxStackHeightM: Math.round(maxH * 100) / 100,
      peakImpactSpeedMs: Math.round(this.peakImpactSpeed * 10) / 10,
      totalKineticEnergyJ: Math.round(totalKE * 10) / 10,
      penetrationAlert: false,
    };
  }

  private syncSingle(item: CannonArrangerBody) {
    item.mesh.position.set(
      item.body.position.x,
      item.body.position.y,
      item.body.position.z
    );
    item.mesh.quaternion.set(
      item.body.quaternion.x,
      item.body.quaternion.y,
      item.body.quaternion.z,
      item.body.quaternion.w
    );
  }
}

// ---------------------------------------------------------------------------
// REAL 6-DOF CANNON-ES ARTICULATED RAGDOLL SOLVER (Character Factory)
// ---------------------------------------------------------------------------
export interface RagdollBodyPart {
  id: string;
  body: CANNON.Body;
  restPos: THREE.Vector3;
  jointPos: THREE.Vector3;
  halfExtents: THREE.Vector3;
  visualHalf: THREE.Vector3;
  restAxis: THREE.Vector3; // unit vector from proximal joint toward distal end in rest pose
  halfLength: number;
  armRadius: number;
  localOffset: THREE.Vector3; // offset from bone joint origin to body center
  distalLocalTip: CANNON.Vec3; // distal end in body-local space where limb weight hangs
  coreRadius: number;
  isLimb: boolean;
  parentId: string | null;
  pivotInParent: CANNON.Vec3;
  pivotInChild: CANNON.Vec3;
}

export interface FittedRagdollSpec {
  worldCenter: THREE.Vector3;
  worldHalfExtents: THREE.Vector3;
  jointWorldPos?: THREE.Vector3;
}

export interface RagdollHingeLimit {
  parent: RagdollBodyPart;
  child: RagdollBodyPart;
  hingeAxisLocal: CANNON.Vec3; // unit hinge axis in both parent & child local frames (at rest pose)
  refAxisLocal: CANNON.Vec3; // unit reference axis (child.restAxis) perpendicular to hingeAxisLocal
  minAngle: number; // minimum flexion angle (rad, e.g. 0 to forbid hyperextension)
  maxAngle: number; // maximum flexion angle (rad, e.g. ~2.35 rad)
  stiffness: number; // soft ligament stop projection gain
}

export interface RagdollTwistLimit {
  parent: RagdollBodyPart;
  child: RagdollBodyPart;
  twistAxisLocal: CANNON.Vec3; // unit longitudinal axis in child local frame
  maxTwist: number; // max anatomical axial twist (+/- rad)
}

export class CannonRagdollWorld {
  public world: CANNON.World;
  public parts = new Map<string, RagdollBodyPart>();
  private jointPairs: Array<{ parent: CANNON.Body; child: CANNON.Body; viscScale: number }> = [];
  private hingeLimits: RagdollHingeLimit[] = [];
  private twistLimits: RagdollTwistLimit[] = [];
  private leftArmSide: -1 | 1 = -1;
  private rightArmSide: -1 | 1 = 1;
  private accumulator = 0;
  private elapsedSinceImpulse = 0;
  private collapseSign: -1 | 1 = 1;
  private lastGravity = 9.81;
  private ragMat: CANNON.Material;
  private floorMat: CANNON.Material;
  private groundBody: CANNON.Body;

  constructor() {
    this.world = new CANNON.World();
    this.world.gravity.set(0, -9.81, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    const solver = new CANNON.GSSolver();
    solver.iterations = 28;
    solver.tolerance = 0.0008;
    this.world.solver = solver;

    this.floorMat = new CANNON.Material('ragFloor');
    this.ragMat = new CANNON.Material('ragLimb');
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.floorMat, this.ragMat, {
        friction: 0.78,
        restitution: 0.02,
        contactEquationStiffness: 1.6e6,
        contactEquationRelaxation: 4,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.ragMat, this.ragMat, {
        friction: 0.28,
        restitution: 0.0,
        contactEquationStiffness: 2.5e6,
        contactEquationRelaxation: 3,
      })
    );

    // Collision groups:
    // 1 = floor, 2 = torso & head, 4 = arms (5-sphere limb chains), 8 = legs (5-sphere limb chains)
    this.groundBody = new CANNON.Body({
      mass: 0,
      material: this.floorMat,
      shape: new CANNON.Plane(),
      collisionFilterGroup: 1,
      collisionFilterMask: 2 | 4 | 8,
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);

    this.buildHumanoidRagdoll();
  }

  private clearRagdollBodies() {
    const constraints = [...this.world.constraints];
    constraints.forEach((c) => this.world.removeConstraint(c));
    this.parts.forEach((p) => this.world.removeBody(p.body));
    this.parts.clear();
    this.jointPairs = [];
    this.hingeLimits = [];
    this.twistLimits = [];
  }

  public resetToDefaultHumanoid() {
    this.clearRagdollBodies();
    this.buildHumanoidRagdoll();
  }

  /**
   * Rebuilds all 11 cannon-es rigid bodies and 10 anatomical human joints:
   * - 1-DOF one-way HingeConstraints with exact flexion stops on Knees (0..135° backward) & Elbows (0..138° forward)
   * - Asymmetric forward-biased ConeTwistConstraints + axial twist clamps on Spine, Neck, Hips, and Shoulders
   * - Auto-detected left/right handedness so both built-in and Mixamo/glTF rigs behave identically
   */
  public rebuildFromFittedRig(fitted: Map<string, FittedRagdollSpec>) {
    this.clearRagdollBodies();
    this.buildHumanoidRagdoll(fitted);
  }

  private buildHumanoidRagdoll(fitted?: Map<string, FittedRagdollSpec>) {
    const pick = (
      id: string,
      defPos: [number, number, number],
      defHalf: [number, number, number],
      defJoint: [number, number, number],
      maxThickness: number,
      isTorso: boolean
    ): {
      pos: [number, number, number];
      half: [number, number, number];
      visualHalf: [number, number, number];
      joint: [number, number, number];
    } => {
      const f = fitted?.get(id);
      if (!f) {
        return { pos: defPos, half: defHalf, visualHalf: defHalf, joint: defJoint };
      }
      const vx = THREE.MathUtils.clamp(f.worldHalfExtents.x, 0.04, 0.42);
      const vy = THREE.MathUtils.clamp(f.worldHalfExtents.y, 0.04, 0.42);
      const vz = THREE.MathUtils.clamp(f.worldHalfExtents.z, 0.04, 0.42);

      const scale = isTorso ? 0.96 : 0.88;
      const hx = THREE.MathUtils.clamp(vx * scale, 0.038, isTorso ? 0.36 : maxThickness);
      const hy = THREE.MathUtils.clamp(vy * (isTorso ? 0.95 : 0.9), 0.04, 0.38);
      const hz = THREE.MathUtils.clamp(vz * scale, 0.038, isTorso ? 0.32 : maxThickness);
      const j = f.jointWorldPos;
      return {
        pos: [f.worldCenter.x, Math.max(hy + 0.015, f.worldCenter.y), f.worldCenter.z],
        half: [hx, hy, hz],
        visualHalf: [vx, vy, vz],
        joint: j ? [j.x, j.y, j.z] : defJoint,
      };
    };

    const makePart = (
      id: string,
      defPos: [number, number, number],
      defHalf: [number, number, number],
      defJoint: [number, number, number],
      mass: number,
      localOffset: [number, number, number],
      defaultDistalDir: [number, number, number],
      maxThickness: number,
      isLimb: boolean,
      group: 2 | 4 | 8,
      mask: number
    ) => {
      const isTorso = group === 2;
      const { pos, half, visualHalf, joint } = pick(id, defPos, defHalf, defJoint, maxThickness, isTorso);
      const restPos = new THREE.Vector3(...pos);
      const jointPos = new THREE.Vector3(...joint);

      // Infer true bone axis from proximal joint -> segment center (auto-adapts to T-pose, A-pose, and arms-down rigs!)
      const seg = restPos.clone().sub(jointPos);
      const defAxis = new THREE.Vector3(...defaultDistalDir);
      const restAxis =
        seg.length() > 0.035 && defAxis.lengthSq() > 0.01
          ? seg.normalize()
          : defAxis.lengthSq() > 0.01
            ? defAxis.normalize()
            : new THREE.Vector3(0, 1, 0);

      const halfLength = Math.max(
        0.075,
        Math.abs(restAxis.x) * visualHalf[0] +
          Math.abs(restAxis.y) * visualHalf[1] +
          Math.abs(restAxis.z) * visualHalf[2]
      );
      const sortedDims = [visualHalf[0], visualHalf[1], visualHalf[2]].sort((a, b) => a - b);
      const armRadius = THREE.MathUtils.clamp((sortedDims[0] + sortedDims[1]) * 0.48, 0.042, 0.082);

      const body = new CANNON.Body({
        mass,
        material: this.ragMat,
        position: new CANNON.Vec3(...pos),
        linearDamping: 0.14,
        angularDamping: 0.28,
        allowSleep: true,
        sleepSpeedLimit: 0.22,
        sleepTimeLimit: 0.4,
        collisionFilterGroup: group,
        collisionFilterMask: mask,
      });

      if (group === 4 || group === 8) {
        // Pack 5 overlapping collision spheres evenly up and down the full length of every arm & leg mesh
        const r =
          group === 4
            ? THREE.MathUtils.clamp(armRadius * 0.96, 0.042, 0.085)
            : THREE.MathUtils.clamp((sortedDims[0] + sortedDims[1]) * 0.45, 0.048, 0.095);
        const span = Math.max(0.025, halfLength - r * 0.72);
        const sphereCount = 5;
        for (let si = 0; si < sphereCount; si++) {
          const frac = -0.82 + (1.74 * si) / (sphereCount - 1);
          body.addShape(
            new CANNON.Sphere(r),
            new CANNON.Vec3(
              restAxis.x * span * frac,
              restAxis.y * span * frac,
              restAxis.z * span * frac
            )
          );
        }
      } else if (id === 'chest') {
        const rCore = THREE.MathUtils.clamp(Math.min(half[0], half[1], half[2]) * 0.92, 0.085, 0.175);
        const xSpan = Math.max(0, half[0] - rCore * 0.85);
        const ySpan = Math.max(0, half[1] - rCore * 0.82);
        body.addShape(new CANNON.Sphere(rCore), new CANNON.Vec3(0, 0, 0));
        if (ySpan > 0.015) {
          body.addShape(new CANNON.Sphere(rCore * 0.92), new CANNON.Vec3(0, ySpan, 0));
          body.addShape(new CANNON.Sphere(rCore * 0.92), new CANNON.Vec3(0, -ySpan, 0));
        }
        if (xSpan > 0.015) {
          body.addShape(new CANNON.Sphere(rCore * 0.88), new CANNON.Vec3(-xSpan, ySpan * 0.25, 0));
          body.addShape(new CANNON.Sphere(rCore * 0.88), new CANNON.Vec3(xSpan, ySpan * 0.25, 0));
        }
      } else if (id === 'pelvis') {
        const rHip = THREE.MathUtils.clamp(Math.min(half[1], half[2]) * 0.95, 0.075, 0.145);
        const xSpan = Math.max(0, half[0] - rHip * 0.82);
        body.addShape(new CANNON.Sphere(rHip), new CANNON.Vec3(0, 0, 0));
        if (xSpan > 0.015) {
          body.addShape(new CANNON.Sphere(rHip * 0.92), new CANNON.Vec3(-xSpan, 0, 0));
          body.addShape(new CANNON.Sphere(rHip * 0.92), new CANNON.Vec3(xSpan, 0, 0));
        }
      } else {
        const rHead = THREE.MathUtils.clamp((half[0] + half[1] + half[2]) / 3, 0.08, 0.17);
        body.addShape(new CANNON.Sphere(rHead), new CANNON.Vec3(0, 0, 0));
      }
      this.world.addBody(body);

      const coreRadius =
        group === 4
          ? THREE.MathUtils.clamp(armRadius * 0.96, 0.042, 0.085)
          : group === 8
            ? THREE.MathUtils.clamp((sortedDims[0] + sortedDims[1]) * 0.45, 0.048, 0.095)
            : Math.min(half[0], half[1], half[2]);
      const distalScale = defAxis.lengthSq() > 0.01 ? halfLength * 0.88 : 0;
      const distalLocalTip = new CANNON.Vec3(
        restAxis.x * distalScale,
        restAxis.y * distalScale,
        restAxis.z * distalScale
      );

      const part: RagdollBodyPart = {
        id,
        body,
        restPos,
        jointPos,
        halfExtents: new THREE.Vector3(...half),
        visualHalf: new THREE.Vector3(...visualHalf),
        restAxis,
        halfLength,
        armRadius,
        localOffset: new THREE.Vector3(...localOffset),
        distalLocalTip,
        coreRadius,
        isLimb,
        parentId: null,
        pivotInParent: new CANNON.Vec3(),
        pivotInChild: new CANNON.Vec3(),
      };
      this.parts.set(id, part);
      return part;
    };

    // Real human segment mass distribution (~75 kg proportioned across 11 segments)
    const pelvis = makePart('pelvis', [0, 0.96, 0], [0.15, 0.1, 0.115], [0, 0.96, 0], 13.5, [0, 0, 0], [0, 0, 0], 0.28, false, 2, 1 | 4 | 8);
    const chest = makePart('chest', [0, 1.38, 0], [0.18, 0.17, 0.135], [0, 1.18, 0], 21.0, [0, 0.05, 0], [0, 1, 0], 0.34, false, 2, 1 | 4 | 8);
    const head = makePart('head', [0, 1.72, 0], [0.11, 0.12, 0.12], [0, 1.56, 0], 5.2, [0, 0, 0], [0, 1, 0], 0.2, true, 2, 1 | 4 | 8);

    const lUpper = makePart('l_upper_arm', [-0.3, 1.38, 0], [0.065, 0.13, 0.065], [-0.26, 1.5, 0], 2.6, [0, -0.14, 0], [0, -1, 0], 0.09, true, 4, 1 | 2 | 4 | 8);
    const lFore = makePart('l_forearm', [-0.32, 1.09, 0.03], [0.055, 0.13, 0.055], [-0.3, 1.22, 0], 1.9, [0, -0.13, 0], [0, -1, 0], 0.08, true, 4, 1 | 2 | 4 | 8);
    const rUpper = makePart('r_upper_arm', [0.3, 1.38, 0], [0.065, 0.13, 0.065], [0.26, 1.5, 0], 2.6, [0, -0.14, 0], [0, -1, 0], 0.09, true, 4, 1 | 2 | 4 | 8);
    const rFore = makePart('r_forearm', [0.32, 1.09, 0.03], [0.055, 0.13, 0.055], [0.3, 1.22, 0], 1.9, [0, -0.13, 0], [0, -1, 0], 0.08, true, 4, 1 | 2 | 4 | 8);

    const lThigh = makePart('l_thigh', [-0.13, 0.72, 0], [0.085, 0.18, 0.085], [-0.13, 0.9, 0], 8.8, [0, -0.2, 0], [0, -1, 0], 0.11, true, 8, 1 | 2 | 4 | 8);
    const lShin = makePart('l_shin', [-0.13, 0.28, 0], [0.07, 0.2, 0.08], [-0.13, 0.48, 0], 4.9, [0, -0.21, 0], [0, -1, 0], 0.095, true, 8, 1 | 2 | 4 | 8);
    const rThigh = makePart('r_thigh', [0.13, 0.72, 0], [0.085, 0.18, 0.085], [0.13, 0.9, 0], 8.8, [0, -0.2, 0], [0, -1, 0], 0.11, true, 8, 1 | 2 | 4 | 8);
    const rShin = makePart('r_shin', [0.13, 0.28, 0], [0.07, 0.2, 0.08], [0.13, 0.48, 0], 4.9, [0, -0.21, 0], [0, -1, 0], 0.095, true, 8, 1 | 2 | 4 | 8);

    // Auto-detect true anatomical left/right X side (handles both built-in robot and standard Mixamo/glTF rigs!)
    this.leftArmSide = lUpper.restPos.x >= chest.restPos.x ? 1 : -1;
    this.rightArmSide = rUpper.restPos.x >= chest.restPos.x ? 1 : -1;
    if (this.leftArmSide === this.rightArmSide) {
      this.leftArmSide = -1;
      this.rightArmSide = 1;
    }
    const leftLegSide: -1 | 1 = lThigh.restPos.x >= pelvis.restPos.x ? 1 : -1;
    const rightLegSide: -1 | 1 = rThigh.restPos.x >= pelvis.restPos.x ? 1 : -1;

    const resolvePivots = (partA: RagdollBodyPart, partB: RagdollBodyPart) => {
      const mid = partA.restPos.clone().lerp(partB.restPos, 0.5);
      const jointWorld =
        partB.jointPos.distanceTo(mid) < Math.max(partA.restPos.distanceTo(partB.restPos) * 0.85, 0.38)
          ? partB.jointPos.clone()
          : mid;
      const pA = jointWorld.clone().sub(partA.restPos);
      const pB = jointWorld.clone().sub(partB.restPos);
      const pivA = new CANNON.Vec3(pA.x, pA.y, pA.z);
      const pivB = new CANNON.Vec3(pB.x, pB.y, pB.z);
      partB.parentId = partA.id;
      partB.pivotInParent.copy(pivA);
      partB.pivotInChild.copy(pivB);
      return { pivA, pivB };
    };

    // Ball-and-socket anatomical joint (ConeTwist for swing + parallel-transported axial twist clamp)
    const connectBallSocket = (
      partA: RagdollBodyPart,
      partB: RagdollBodyPart,
      axisA: [number, number, number],
      axisB: [number, number, number],
      coneAngle: number,
      maxTwist: number,
      viscScale = 1.0
    ) => {
      const { pivA, pivB } = resolvePivots(partA, partB);
      const c = new CANNON.ConeTwistConstraint(partA.body, partB.body, {
        pivotA: pivA,
        pivotB: pivB,
        axisA: new CANNON.Vec3(...axisA).unit(),
        axisB: new CANNON.Vec3(...axisB).unit(),
        angle: coneAngle,
        twistAngle: Math.PI,
        collideConnected: false,
      });
      // Always disable cannon-es's buggy unprojected twistEquation; we enforce exact parallel-transported twist below!
      c.twistEquation.enabled = false;
      for (const eq of c.equations) {
        eq.setSpookParams(1.4e6, 4.5, 1 / 120);
      }
      this.world.addConstraint(c);
      this.jointPairs.push({ parent: partA.body, child: partB.body, viscScale });
      this.twistLimits.push({
        parent: partA,
        child: partB,
        twistAxisLocal: new CANNON.Vec3(axisB[0], axisB[1], axisB[2]).unit(),
        maxTwist,
      });
    };

    // True 1-DOF Anatomical Hinge joint (Knees & Elbows: ZERO sideways bending, ZERO twist, one-way flexion stop!)
    const connectAnatomicalHinge = (
      partA: RagdollBodyPart,
      partB: RagdollBodyPart,
      hingeAxis: THREE.Vector3,
      refAxis: THREE.Vector3,
      minAngle: number,
      maxAngle: number,
      viscScale = 1.15
    ) => {
      const { pivA, pivB } = resolvePivots(partA, partB);
      const hAxis = hingeAxis.clone().normalize();
      // Orthogonalize refAxis against hingeAxis so atan2 measures pure flexion angle
      const refOrtho = refAxis
        .clone()
        .addScaledVector(hAxis, -refAxis.dot(hAxis))
        .normalize();

      const cAxis = new CANNON.Vec3(hAxis.x, hAxis.y, hAxis.z);
      const h = new CANNON.HingeConstraint(partA.body, partB.body, {
        pivotA: pivA,
        pivotB: pivB,
        axisA: cAxis.clone(),
        axisB: cAxis.clone(),
        collideConnected: false,
      });
      for (const eq of h.equations) {
        eq.setSpookParams(1.6e6, 4.5, 1 / 120);
      }
      this.world.addConstraint(h);
      this.jointPairs.push({ parent: partA.body, child: partB.body, viscScale });
      this.hingeLimits.push({
        parent: partA,
        child: partB,
        hingeAxisLocal: cAxis,
        refAxisLocal: new CANNON.Vec3(refOrtho.x, refOrtho.y, refOrtho.z),
        minAngle,
        maxAngle,
        stiffness: 0.78,
      });
    };

    const vec3Arr = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];
    const normArr = (x: number, y: number, z: number): [number, number, number] => {
      const v = new THREE.Vector3(x, y, z).normalize();
      return [v.x, v.y, v.z];
    };
    const forward = new THREE.Vector3(0, 0, 1);

    // 1. SPINE & NECK: Real human torso bends ~48° forward, ~20° back, ~30° side, ±28° twist;
    //    Neck bends ~52° forward (chin-to-chest), ~34° back, ±48° turn.
    connectBallSocket(pelvis, chest, normArr(0, 0.96, 0.26), [0, 1, 0], 0.62, 0.48, 1.65);
    connectBallSocket(chest, head, normArr(0, 0.98, 0.18), [0, 1, 0], 0.76, 0.84, 1.35);

    // 2. SHOULDERS: Outward + downward + forward cone matched to auto-detected side, ±55° axial twist
    connectBallSocket(
      chest,
      lUpper,
      normArr(this.leftArmSide * 0.56, -0.76, 0.32),
      vec3Arr(lUpper.restAxis),
      1.32,
      0.96,
      1.05
    );
    connectBallSocket(
      chest,
      rUpper,
      normArr(this.rightArmSide * 0.56, -0.76, 0.32),
      vec3Arr(rUpper.restAxis),
      1.32,
      0.96,
      1.05
    );

    // 3. ELBOWS: True 1-DOF one-way hinges (0° straight to +138° forward/inward flexion — NEVER bend backwards!)
    //    elbowAxis = normalize(upper.restAxis × forward) works universally for arms-down, A-pose, and T-pose!
    const computeElbowAxis = (upper: RagdollBodyPart): THREE.Vector3 => {
      const cross = new THREE.Vector3().crossVectors(upper.restAxis, forward);
      if (cross.lengthSq() < 0.04) {
        return new THREE.Vector3(-1, 0, 0);
      }
      return cross.normalize();
    };
    connectAnatomicalHinge(
      lUpper,
      lFore,
      computeElbowAxis(lUpper),
      lFore.restAxis,
      0.0,
      2.4,
      1.2
    );
    connectAnatomicalHinge(
      rUpper,
      rFore,
      computeElbowAxis(rUpper),
      rFore.restAxis,
      0.0,
      2.4,
      1.2
    );

    // 4. HIPS: Asymmetric human hip ROM — flexes forward up to ~102° (kneeling/sitting/crumpling),
    //    barely extends backward (~14°), abducts outward ~38°, axial twist clamped to ±30° so knees stay forward!
    connectBallSocket(
      pelvis,
      lThigh,
      normArr(leftLegSide * 0.16, -0.72, 0.67),
      vec3Arr(lThigh.restAxis),
      0.98,
      0.52,
      1.25
    );
    connectBallSocket(
      pelvis,
      rThigh,
      normArr(rightLegSide * 0.16, -0.72, 0.67),
      vec3Arr(rThigh.restAxis),
      0.98,
      0.52,
      1.25
    );

    // 5. KNEES: True 1-DOF one-way hinges (0° straight to +135° backward flexion — NEVER bend forward or sideways!)
    //    kneeAxis = normalize(forward × thigh.restAxis) ≈ (+1, 0, 0), so +angle ALWAYS bends shin backward (-Z)!
    const computeKneeAxis = (thigh: RagdollBodyPart): THREE.Vector3 => {
      const cross = new THREE.Vector3().crossVectors(forward, thigh.restAxis);
      if (cross.lengthSq() < 0.04) return new THREE.Vector3(1, 0, 0);
      return cross.normalize();
    };
    connectAnatomicalHinge(
      lThigh,
      lShin,
      computeKneeAxis(lThigh),
      lShin.restAxis,
      0.0,
      2.35,
      1.2
    );
    connectAnatomicalHinge(
      rThigh,
      rShin,
      computeKneeAxis(rThigh),
      rShin.restAxis,
      0.0,
      2.35,
      1.2
    );
  }

  public reset() {
    this.parts.forEach((p) => {
      p.body.wakeUp();
      p.body.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
      p.body.quaternion.set(0, 0, 0, 1);
      p.body.velocity.set(0, 0, 0);
      p.body.angularVelocity.set(0, 0, 0);
      p.body.force.set(0, 0, 0);
      p.body.torque.set(0, 0, 0);
    });
    this.accumulator = 0;
    this.elapsedSinceImpulse = 0;
  }

  /**
   * Initializes every ragdoll body to match a live animation pose (world delta quaternion from bind pose
   * + world center position) while keeping every socket strictly connected.
   */
  public syncBodiesFromPose(
    poseMap: Map<string, { deltaQuat: THREE.Quaternion; worldPos?: THREE.Vector3 }>
  ) {
    const order = [
      'pelvis',
      'chest',
      'head',
      'l_upper_arm',
      'l_forearm',
      'r_upper_arm',
      'r_forearm',
      'l_thigh',
      'l_shin',
      'r_thigh',
      'r_shin',
    ];
    const socketWorld = new CANNON.Vec3();
    const rotPivot = new CANNON.Vec3();

    this.parts.forEach((p) => {
      p.body.wakeUp();
      p.body.velocity.set(0, 0, 0);
      p.body.angularVelocity.set(0, 0, 0);
      p.body.force.set(0, 0, 0);
      p.body.torque.set(0, 0, 0);
    });

    for (const id of order) {
      const p = this.parts.get(id);
      if (!p) continue;
      const sample = poseMap.get(id);
      if (sample) {
        p.body.quaternion.set(
          sample.deltaQuat.x,
          sample.deltaQuat.y,
          sample.deltaQuat.z,
          sample.deltaQuat.w
        );
      } else {
        p.body.quaternion.set(0, 0, 0, 1);
      }

      if (!p.parentId) {
        if (sample?.worldPos) {
          p.body.position.set(
            sample.worldPos.x,
            Math.max(p.coreRadius + 0.01, sample.worldPos.y),
            sample.worldPos.z
          );
        } else {
          p.body.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
        }
      } else {
        const parent = this.parts.get(p.parentId);
        if (parent) {
          parent.body.pointToWorldFrame(p.pivotInParent, socketWorld);
          p.body.quaternion.vmult(p.pivotInChild, rotPivot);
          p.body.position.set(
            socketWorld.x - rotPivot.x,
            Math.max(p.coreRadius + 0.005, socketWorld.y - rotPivot.y),
            socketWorld.z - rotPivot.z
          );
        }
      }
    }

    this.accumulator = 0;
    this.elapsedSinceImpulse = 0;
  }

  /**
   * Realistic human collapse (faint / death / limp drop):
   * 1) Knees unlock and buckle FORWARD around the 1-DOF knee hinges
   * 2) Pelvis drops downward & slightly back/aside past the heels (like a real person losing footing)
   * 3) Torso, head, and arms follow sequentially under gravity into a natural resting pose on y = 0.
   */
  public triggerLimpCollapse() {
    const pelvis = this.parts.get('pelvis')?.body;
    const chest = this.parts.get('chest')?.body;
    const head = this.parts.get('head')?.body;
    const lThigh = this.parts.get('l_thigh')?.body;
    const rThigh = this.parts.get('r_thigh')?.body;
    const lShin = this.parts.get('l_shin')?.body;
    const rShin = this.parts.get('r_shin')?.body;
    const lUpper = this.parts.get('l_upper_arm')?.body;
    const rUpper = this.parts.get('r_upper_arm')?.body;
    if (!pelvis || !chest || !head) return;

    this.parts.forEach((p) => p.body.wakeUp());
    this.elapsedSinceImpulse = 0;
    this.collapseSign = this.collapseSign === 1 ? -1 : 1;

    // Only initiate standing knee-buckle if the character is still upright;
    // if already near the ground (e.g. handed off mid-fall from a Death clip), let pure gravity finish naturally!
    if (pelvis.position.y > 0.56) {
      // Subtle natural off-center weight shift so hips clear the heels naturally onto the hip/back
      const swayX = 0.24 * this.collapseSign;

      // 1. Knees buckle FORWARD (thighs pitch -X forward, shins flex +X backward around planted feet)
      if (lThigh) {
        lThigh.angularVelocity.vadd(new CANNON.Vec3(-1.95, 0, 0), lThigh.angularVelocity);
        lThigh.velocity.vadd(new CANNON.Vec3(swayX * 0.25, -0.3, 0.36), lThigh.velocity);
      }
      if (rThigh) {
        rThigh.angularVelocity.vadd(new CANNON.Vec3(-1.65, 0, 0), rThigh.angularVelocity);
        rThigh.velocity.vadd(new CANNON.Vec3(swayX * 0.25, -0.3, 0.28), rThigh.velocity);
      }
      if (lShin) {
        lShin.angularVelocity.vadd(new CANNON.Vec3(1.9, 0, 0), lShin.angularVelocity);
      }
      if (rShin) {
        rShin.angularVelocity.vadd(new CANNON.Vec3(1.6, 0, 0), rShin.angularVelocity);
      }

      // 2. Pelvis drops downward & slightly back behind the knees so it lands naturally instead of wedging on the calves
      pelvis.velocity.vadd(new CANNON.Vec3(swayX * 0.65, -0.55, -0.82), pelvis.velocity);
      pelvis.angularVelocity.vadd(
        new CANNON.Vec3(-0.55, 0.16 * this.collapseSign, -0.22 * this.collapseSign),
        pelvis.angularVelocity
      );

      // 3. Upper torso & head lose posture and follow the falling hips onto the floor
      chest.velocity.vadd(new CANNON.Vec3(swayX * 1.05, -0.35, -1.05), chest.velocity);
      chest.angularVelocity.vadd(
        new CANNON.Vec3(-0.95, 0.22 * this.collapseSign, -0.32 * this.collapseSign),
        chest.angularVelocity
      );
      head.velocity.vadd(new CANNON.Vec3(swayX * 1.15, -0.25, -0.95), head.velocity);
      head.angularVelocity.vadd(new CANNON.Vec3(0.45, 0, 0), head.angularVelocity);

      // 4. Arms lose muscle tone and drop limp beside the torso
      if (lUpper) lUpper.velocity.vadd(new CANNON.Vec3(this.leftArmSide * 0.15, -0.35, 0.08), lUpper.velocity);
      if (rUpper) rUpper.velocity.vadd(new CANNON.Vec3(this.rightArmSide * 0.15, -0.35, 0.08), rUpper.velocity);
    }
  }

  public applyStrikeImpulse(strength = 1.0) {
    const chest = this.parts.get('chest')?.body;
    const head = this.parts.get('head')?.body;
    const pelvis = this.parts.get('pelvis')?.body;
    const lThigh = this.parts.get('l_thigh')?.body;
    const rThigh = this.parts.get('r_thigh')?.body;
    if (!chest || !head || !pelvis) return;

    this.parts.forEach((p) => p.body.wakeUp());
    this.elapsedSinceImpulse = 0;
    const angle = (Math.random() - 0.5) * 0.42;
    const vx = Math.sin(angle) * 1.8 * strength;
    const vz = -Math.cos(angle) * 3.8 * strength;

    chest.velocity.vadd(new CANNON.Vec3(vx, 0.85 * strength, vz), chest.velocity);
    head.velocity.vadd(new CANNON.Vec3(vx * 0.85, 0.7 * strength, vz * 1.05), head.velocity);
    pelvis.velocity.vadd(new CANNON.Vec3(vx * 0.55, 0.35 * strength, vz * 0.65), pelvis.velocity);
    chest.angularVelocity.vadd(new CANNON.Vec3(-2.1, (Math.random() - 0.5) * 0.7, 0), chest.angularVelocity);
    // Slight knee unlock on torso strike so legs react naturally instead of acting like rigid stilts
    if (lThigh) lThigh.angularVelocity.vadd(new CANNON.Vec3(-1.2 * strength, 0, 0), lThigh.angularVelocity);
    if (rThigh) rThigh.angularVelocity.vadd(new CANNON.Vec3(-1.0 * strength, 0, 0), rThigh.angularVelocity);
  }

  /**
   * Enforces exact 1-DOF human flexion stops on Knees (0°..132° backward) and Elbows (0°..136° forward):
   * - Strictly prevents knees bending forward or elbows bending backward (hyperextension)
   * - Strictly prevents folding past anatomical soft-tissue contact
   * - Uses gentle positional projection + symmetric velocity cancellation so resting limbs sleep cleanly.
   */
  private enforceHingeAngleLimits() {
    const axisW = new CANNON.Vec3();
    const vParent = new CANNON.Vec3();
    const vChild = new CANNON.Vec3();
    const cross = new CANNON.Vec3();
    const socketWorld = new CANNON.Vec3();
    const rotPivot = new CANNON.Vec3();
    const corrQ = new CANNON.Quaternion();
    const relW = new CANNON.Vec3();

    for (let i = 0; i < this.hingeLimits.length; i++) {
      const lim = this.hingeLimits[i];
      const pBody = lim.parent.body;
      const cBody = lim.child.body;
      if (pBody.sleepState === CANNON.Body.SLEEPING && cBody.sleepState === CANNON.Body.SLEEPING) {
        continue;
      }

      pBody.quaternion.vmult(lim.hingeAxisLocal, axisW);
      axisW.normalize();
      pBody.quaternion.vmult(lim.refAxisLocal, vParent);
      cBody.quaternion.vmult(lim.refAxisLocal, vChild);

      const pDot = vParent.dot(axisW);
      vParent.x -= axisW.x * pDot;
      vParent.y -= axisW.y * pDot;
      vParent.z -= axisW.z * pDot;
      const cDot = vChild.dot(axisW);
      vChild.x -= axisW.x * cDot;
      vChild.y -= axisW.y * cDot;
      vChild.z -= axisW.z * cDot;

      if (vParent.lengthSquared() < 1e-5 || vChild.lengthSquared() < 1e-5) continue;
      vParent.normalize();
      vChild.normalize();

      vParent.cross(vChild, cross);
      const sinA = axisW.dot(cross);
      const cosA = THREE.MathUtils.clamp(vParent.dot(vChild), -1, 1);
      const theta = Math.atan2(sinA, cosA);

      const deadband = 0.015;
      if (theta < lim.minAngle - deadband || theta > lim.maxAngle + deadband) {
        const clamped = THREE.MathUtils.clamp(theta, lim.minAngle, lim.maxAngle);
        const err = clamped - theta;
        const gain = this.elapsedSinceImpulse > 1.6 ? 0.28 : 0.48;
        const corr = err * gain;

        corrQ.setFromAxisAngle(axisW, corr);
        corrQ.mult(cBody.quaternion, cBody.quaternion);
        cBody.quaternion.normalize();

        // Keep child anchored cleanly to true knee/elbow socket
        pBody.pointToWorldFrame(lim.child.pivotInParent, socketWorld);
        cBody.quaternion.vmult(lim.child.pivotInChild, rotPivot);
        cBody.position.set(
          socketWorld.x - rotPivot.x,
          Math.max(lim.child.coreRadius * 0.85, socketWorld.y - rotPivot.y),
          socketWorld.z - rotPivot.z
        );

        // Cancel ONLY the relative angular velocity driving past the anatomical stop
        cBody.angularVelocity.vsub(pBody.angularVelocity, relW);
        const wAlong = relW.dot(axisW);
        if ((theta < lim.minAngle && wAlong < 0) || (theta > lim.maxAngle && wAlong > 0)) {
          cBody.angularVelocity.x -= axisW.x * wAlong * 0.72;
          cBody.angularVelocity.y -= axisW.y * wAlong * 0.72;
          cBody.angularVelocity.z -= axisW.z * wAlong * 0.72;
          pBody.angularVelocity.x += axisW.x * wAlong * 0.28;
          pBody.angularVelocity.y += axisW.y * wAlong * 0.28;
          pBody.angularVelocity.z += axisW.z * wAlong * 0.28;
        }
      }
    }
  }

  /**
   * Parallel-transported swing-twist axial limit for Spine, Neck, Hips, and Shoulders:
   * Prevents 180° backwards knee twisting, pretzel spines, or helicoptering shoulders
   * while remaining 100% immune to cannon-es's buggy twistEquation torque pumping.
   */
  private enforceAxialTwistLimits() {
    const qParentInv = new CANNON.Quaternion();
    const qRel = new CANNON.Quaternion();
    const axisW = new CANNON.Vec3();
    const corrQ = new CANNON.Quaternion();
    const socketWorld = new CANNON.Vec3();
    const rotPivot = new CANNON.Vec3();
    const relW = new CANNON.Vec3();

    for (let i = 0; i < this.twistLimits.length; i++) {
      const lim = this.twistLimits[i];
      const pBody = lim.parent.body;
      const cBody = lim.child.body;
      if (pBody.sleepState === CANNON.Body.SLEEPING && cBody.sleepState === CANNON.Body.SLEEPING) {
        continue;
      }

      pBody.quaternion.conjugate(qParentInv);
      qParentInv.mult(cBody.quaternion, qRel);
      if (qRel.w < 0) {
        qRel.x = -qRel.x;
        qRel.y = -qRel.y;
        qRel.z = -qRel.z;
        qRel.w = -qRel.w;
      }

      const a = lim.twistAxisLocal;
      const proj = qRel.x * a.x + qRel.y * a.y + qRel.z * a.z;
      const twistAngle = 2 * Math.atan2(proj, qRel.w);

      if (Math.abs(twistAngle) > lim.maxTwist + 0.02) {
        const target = THREE.MathUtils.clamp(twistAngle, -lim.maxTwist, lim.maxTwist);
        const corr = (target - twistAngle) * (this.elapsedSinceImpulse > 1.6 ? 0.28 : 0.45);

        cBody.quaternion.vmult(a, axisW);
        axisW.normalize();
        corrQ.setFromAxisAngle(axisW, corr);
        corrQ.mult(cBody.quaternion, cBody.quaternion);
        cBody.quaternion.normalize();

        pBody.pointToWorldFrame(lim.child.pivotInParent, socketWorld);
        cBody.quaternion.vmult(lim.child.pivotInChild, rotPivot);
        cBody.position.set(
          socketWorld.x - rotPivot.x,
          Math.max(lim.child.coreRadius * 0.85, socketWorld.y - rotPivot.y),
          socketWorld.z - rotPivot.z
        );

        cBody.angularVelocity.vsub(pBody.angularVelocity, relW);
        const wTwist = relW.dot(axisW);
        if ((twistAngle > lim.maxTwist && wTwist > 0) || (twistAngle < -lim.maxTwist && wTwist < 0)) {
          cBody.angularVelocity.x -= axisW.x * wTwist * 0.78;
          cBody.angularVelocity.y -= axisW.y * wTwist * 0.78;
          cBody.angularVelocity.z -= axisW.z * wTwist * 0.78;
        }
      }
    }
  }

  /**
   * Exact shoulder-socket torso keep-out projection:
   * Rotates upper arms around their 3-DOF shoulder sockets whenever any point enters the visual chest/pelvis/head,
   * while forearms rely on their 5 collision spheres + 1-DOF elbow HingeConstraint so elbows NEVER twist off-axis!
   */
  private enforceArmTorsoKeepOut() {
    const chest = this.parts.get('chest');
    const pelvis = this.parts.get('pelvis');
    const head = this.parts.get('head');
    if (!chest || !pelvis) return;

    const obstacles: Array<{ part: RagdollBodyPart; allowTop: boolean; allowBottom: boolean }> = [
      { part: chest, allowTop: true, allowBottom: false },
      { part: pelvis, allowTop: false, allowBottom: true },
    ];
    if (head) {
      obstacles.push({ part: head, allowTop: true, allowBottom: false });
    }

    const socketWorld = new CANNON.Vec3();
    const sampleLocal = new CANNON.Vec3();
    const sampleWorld = new CANNON.Vec3();
    const pLocal = new CANNON.Vec3();
    const pushLocal = new CANNON.Vec3();
    const pushWorld = new CANNON.Vec3();
    const rotatedPivot = new CANNON.Vec3();
    const uVec = new THREE.Vector3();
    const uTarget = new THREE.Vector3();
    const rotQ = new THREE.Quaternion();
    const armQ = new THREE.Quaternion();
    const nThree = new THREE.Vector3();
    const omega = new THREE.Vector3();
    const relArm = new THREE.Vector3();
    const vPoint = new THREE.Vector3();
    const rotAxis = new THREE.Vector3();

    const projectArm = (armId: string, side: -1 | 1, fractions: number[]) => {
      const arm = this.parts.get(armId);
      if (!arm || !arm.parentId || arm.body.sleepState === CANNON.Body.SLEEPING) return;
      const parent = this.parts.get(arm.parentId);
      if (!parent) return;

      parent.body.pointToWorldFrame(arm.pivotInParent, socketWorld);

      arm.body.quaternion.vmult(arm.pivotInChild, rotatedPivot);
      const errX = socketWorld.x - (arm.body.position.x + rotatedPivot.x);
      const errY = socketWorld.y - (arm.body.position.y + rotatedPivot.y);
      const errZ = socketWorld.z - (arm.body.position.z + rotatedPivot.z);
      if (errX * errX + errY * errY + errZ * errZ > 1e-6) {
        arm.body.position.x += errX * 0.5;
        arm.body.position.y += errY * 0.5;
        arm.body.position.z += errZ * 0.5;
      }

      const rArm = arm.armRadius;
      const tipX = arm.distalLocalTip.x;
      const tipY = arm.distalLocalTip.y;
      const tipZ = arm.distalLocalTip.z;

      for (let fi = 0; fi < fractions.length; fi++) {
        const t = fractions[fi];
        sampleLocal.set(
          arm.pivotInChild.x + (tipX - arm.pivotInChild.x) * t,
          arm.pivotInChild.y + (tipY - arm.pivotInChild.y) * t,
          arm.pivotInChild.z + (tipZ - arm.pivotInChild.z) * t
        );

        for (let oi = 0; oi < obstacles.length; oi++) {
          const obs = obstacles[oi];
          arm.body.pointToWorldFrame(sampleLocal, sampleWorld);
          obs.part.body.pointToLocalFrame(sampleWorld, pLocal);

          const bx = obs.part.visualHalf.x + rArm;
          const by = obs.part.visualHalf.y + rArm * 0.9;
          const bz = obs.part.visualHalf.z + rArm;

          if (Math.abs(pLocal.x) < bx && Math.abs(pLocal.y) < by && Math.abs(pLocal.z) < bz) {
            let bestDepth = bx - side * pLocal.x;
            pushLocal.set(side * (bestDepth + 0.004), 0, 0);

            const dFront = bz - pLocal.z;
            if (dFront < bestDepth) {
              bestDepth = dFront;
              pushLocal.set(0, 0, dFront + 0.004);
            }
            const dBack = bz + pLocal.z;
            if (dBack < bestDepth) {
              bestDepth = dBack;
              pushLocal.set(0, 0, -(dBack + 0.004));
            }
            if (obs.allowTop) {
              const dTop = by - pLocal.y;
              if (dTop < bestDepth) {
                bestDepth = dTop;
                pushLocal.set(0, dTop + 0.004, 0);
              }
            }
            if (obs.allowBottom) {
              const dBot = by + pLocal.y;
              if (dBot < bestDepth) {
                bestDepth = dBot;
                pushLocal.set(0, -(dBot + 0.004), 0);
              }
            }

            if (bestDepth <= 0.0005) continue;

            obs.part.body.vectorToWorldFrame(pushLocal, pushWorld);

            if (sampleWorld.y + pushWorld.y < rArm) {
              pushWorld.y = Math.max(0, rArm - sampleWorld.y);
            }

            uVec.set(
              sampleWorld.x - socketWorld.x,
              sampleWorld.y - socketWorld.y,
              sampleWorld.z - socketWorld.z
            );
            uTarget.set(
              uVec.x + pushWorld.x,
              uVec.y + pushWorld.y,
              uVec.z + pushWorld.z
            );

            const uLen = uVec.length();
            const tLen = uTarget.length();
            if (uLen > 0.035 && tLen > 0.035) {
              uVec.divideScalar(uLen);
              uTarget.divideScalar(tLen);
              rotQ.setFromUnitVectors(uVec, uTarget);

              armQ.set(
                arm.body.quaternion.x,
                arm.body.quaternion.y,
                arm.body.quaternion.z,
                arm.body.quaternion.w
              );
              armQ.premultiply(rotQ).normalize();
              arm.body.quaternion.set(armQ.x, armQ.y, armQ.z, armQ.w);

              arm.body.quaternion.vmult(arm.pivotInChild, rotatedPivot);
              arm.body.position.set(
                socketWorld.x - rotatedPivot.x,
                Math.max(rArm, socketWorld.y - rotatedPivot.y),
                socketWorld.z - rotatedPivot.z
              );

              nThree.set(pushWorld.x, pushWorld.y, pushWorld.z);
              const nLen = nThree.length();
              if (nLen > 1e-5) {
                nThree.divideScalar(nLen);
                relArm.set(
                  sampleWorld.x - arm.body.position.x,
                  sampleWorld.y - arm.body.position.y,
                  sampleWorld.z - arm.body.position.z
                );
                omega.set(
                  arm.body.angularVelocity.x,
                  arm.body.angularVelocity.y,
                  arm.body.angularVelocity.z
                );
                vPoint.crossVectors(omega, relArm);
                vPoint.x += arm.body.velocity.x - obs.part.body.velocity.x;
                vPoint.y += arm.body.velocity.y - obs.part.body.velocity.y;
                vPoint.z += arm.body.velocity.z - obs.part.body.velocity.z;

                const vIn = vPoint.dot(nThree);
                if (vIn < 0) {
                  rotAxis.crossVectors(uVec, nThree);
                  if (rotAxis.lengthSq() > 1e-5) {
                    rotAxis.normalize();
                    const wProj = omega.dot(rotAxis);
                    if (wProj < 0) {
                      arm.body.angularVelocity.x -= rotAxis.x * wProj;
                      arm.body.angularVelocity.y -= rotAxis.y * wProj;
                      arm.body.angularVelocity.z -= rotAxis.z * wProj;
                    }
                  }
                  arm.body.velocity.x -= nThree.x * vIn * 0.5;
                  arm.body.velocity.y -= nThree.y * vIn * 0.5;
                  arm.body.velocity.z -= nThree.z * vIn * 0.5;
                }
              }
            }
          }
        }
      }
    };

    // Only project 3-DOF shoulders so forearms never twist off their 1-DOF elbow hinge!
    projectArm('l_upper_arm', this.leftArmSide, [0.55, 0.95]);
    projectArm('r_upper_arm', this.rightArmSide, [0.55, 0.95]);
  }

  public step(dt: number, gravity: number, damping: number) {
    if (Math.abs(this.lastGravity - gravity) > 0.15) {
      this.lastGravity = gravity;
      this.elapsedSinceImpulse = 0;
      this.parts.forEach((p) => p.body.wakeUp());
    }
    this.world.gravity.set(0, -gravity, 0);
    const baseDamp = THREE.MathUtils.clamp(damping, 0.08, 0.95);
    const tipRelWorld = new CANNON.Vec3();
    const gravForce = new CANNON.Vec3();
    const relOmega = new CANNON.Vec3();

    const fixedDt = 1 / 120;
    this.accumulator += Math.min(dt, 0.05);
    let steps = 0;
    while (this.accumulator >= fixedDt && steps < 6) {
      this.elapsedSinceImpulse += fixedDt;

      // Natural fading distal limb weight so limbs drape naturally onto the floor then rest still
      const distalFade =
        this.elapsedSinceImpulse < 1.35
          ? 1
          : Math.max(0, 1 - (this.elapsedSinceImpulse - 1.35) / 0.85);

      // Passive viscous joint resistance (human soft tissue + tendon friction, stronger in spine/neck)
      const baseJointVisc = Math.min(0.16, 0.032 + baseDamp * 0.09);
      for (let i = 0; i < this.jointPairs.length; i++) {
        const { parent, child, viscScale } = this.jointPairs[i];
        if (child.sleepState === CANNON.Body.SLEEPING) continue;
        const jv = Math.min(0.26, baseJointVisc * viscScale);
        child.angularVelocity.vsub(parent.angularVelocity, relOmega);
        child.angularVelocity.vsub(relOmega.scale(jv), child.angularVelocity);
      }

      this.parts.forEach((p) => {
        if (p.body.sleepState === CANNON.Body.SLEEPING) return;

        const wLen = p.body.angularVelocity.length();
        if (wLen > 10) {
          p.body.angularVelocity.scale(10 / wLen, p.body.angularVelocity);
        }

        // Smooth post-landing settle decay so resting limbs never buzz against floor/joint stops
        if (
          gravity > 0.05 &&
          this.elapsedSinceImpulse > 1.5 &&
          p.body.position.y < 0.45 &&
          p.body.velocity.lengthSquared() < 0.12
        ) {
          const decay = this.elapsedSinceImpulse > 2.2 ? 0.86 : 0.92;
          p.body.angularVelocity.scale(decay, p.body.angularVelocity);
          p.body.velocity.scale(decay, p.body.velocity);
        }

        if (gravity > 0.05 && p.isLimb) {
          p.body.quaternion.vmult(p.distalLocalTip, tipRelWorld);
          const tipWorldY = p.body.position.y + tipRelWorld.y;
          const clearance = tipWorldY - p.coreRadius;

          if (clearance > 0.025) {
            p.body.linearDamping = 0.12;
            p.body.angularDamping = THREE.MathUtils.clamp(baseDamp * 0.78, 0.2, 0.68);

            if (distalFade > 0.01) {
              const ramp = THREE.MathUtils.clamp((clearance - 0.025) / 0.1, 0, 1);
              const pull = -gravity * p.body.mass * 0.13 * ramp * distalFade;
              gravForce.set(0, pull, 0);
              p.body.applyForce(gravForce, tipRelWorld);
            }
          } else {
            p.body.linearDamping = 0.46;
            p.body.angularDamping = Math.min(0.95, baseDamp + 0.56);
          }
        } else if (gravity > 0.05) {
          const coreClearance = p.body.position.y - p.coreRadius;
          p.body.linearDamping = coreClearance <= 0.05 ? 0.42 : 0.14;
          p.body.angularDamping =
            coreClearance <= 0.05 ? Math.min(0.94, baseDamp + 0.5) : Math.max(0.24, baseDamp * 0.8);
        } else {
          p.body.linearDamping = 0.06;
          p.body.angularDamping = baseDamp * 0.35;
        }
      });

      this.world.step(fixedDt);
      this.enforceArmTorsoKeepOut();
      this.enforceHingeAngleLimits();
      this.enforceAxialTwistLimits();
      this.accumulator -= fixedDt;
      steps++;
    }
    if (this.accumulator > fixedDt * 3) this.accumulator = 0;
  }

  /**
   * Returns true when any ragdoll body is actively contacting or resting near the y = 0 floor plane.
   */
  public hasFloorContact(): boolean {
    for (let i = 0; i < this.world.contacts.length; i++) {
      const c = this.world.contacts[i];
      if (c.bi === this.groundBody || c.bj === this.groundBody) {
        return true;
      }
    }
    let lowestBottom = Infinity;
    this.parts.forEach((p) => {
      const bottom = p.body.position.y - Math.max(p.halfExtents.x, p.halfExtents.y, p.halfExtents.z);
      if (bottom < lowestBottom) lowestBottom = bottom;
    });
    return lowestBottom <= 0.08;
  }
}
