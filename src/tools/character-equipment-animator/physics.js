import * as THREE from 'three';
import { closestPointOnSegment, getCapsuleWorldEndpoints } from './collisions.js';

const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 12;

export const DEFAULT_MOTION_PARAMS = {
  preset: 'static',       // 'static' | 'sway' | 'bounce' | 'gravity'
  overdrive: false,       // "Go Too Far" mode: unlocks 400% strength/bounce/sway, floppy damping, extreme bend & bounce
  unclamped: false,       // Disables soft angle/bounce safety clamps in Overdrive mode
  strength: 60,           // 0..100% normal, up to 400% in Overdrive
  bounce: 40,             // 0..100% normal, up to 400% in Overdrive
  sway: 40,               // 0..100% normal, up to 400% in Overdrive
  gravity: 65,            // 0..100% normal (9.81 m/s² at 100%), up to 300% in Overdrive
  bodyCollision: true,    // Collide weapons, shields & backpacks against character torso, head, arms & legs
  floorCollision: true,   // Collide equipment against ground plane (Y = floorY)
  collisionPadding: 0.015,// Extra surface clearance in metres (15mm default)
  stiffness: 14,          // 4..32 normal, 1..60 in Overdrive
  damping: 0.36,          // 0.12..0.95 normal, 0.02..1.20 in Overdrive
  chainFlex: 1.0,         // 0..2.0 normal, up to 6.0 in Overdrive
  maxAngleDeg: 22,        // 5..45 normal, up to 160 in Overdrive
  sampleRate: 30,         // 30 | 60 (bake fps)
};

function softLimit(val, limit) {
  if (!Number.isFinite(val)) return 0;
  if (limit <= 1e-6) return 0;
  return limit * Math.tanh(val / limit);
}

/**
 * Stable, frame-rate-independent damped spring + world-gravity + body-collision
 * simulator for secondary equipment motion (backpacks, swords, shields, capes, pouches).
 * Supports normal game-ready bounded physics AND Overdrive ("Go Too Far") extreme mode.
 */
export class SecondaryMotionSimulator {
  constructor() {
    this._initialized = false;
    this._accumulator = 0;

    this._prevWorldPos = new THREE.Vector3();
    this._prevWorldVel = new THREE.Vector3();
    this._prevWorldQuat = new THREE.Quaternion();

    this._curWorldPos = new THREE.Vector3();
    this._curWorldVel = new THREE.Vector3();
    this._worldAccel = new THREE.Vector3();
    this._localAccel = new THREE.Vector3();
    this._localVel = new THREE.Vector3();
    this._curWorldQuat = new THREE.Quaternion();
    this._invCurWorldQuat = new THREE.Quaternion();
    this._deltaQuat = new THREE.Quaternion();
    this._angVelLocal = new THREE.Vector3();
    this._worldScale = new THREE.Vector3();
    this._tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    this._tmpQuat = new THREE.Quaternion();

    // World gravity scratch vectors
    this._worldDown = new THREE.Vector3(0, -1, 0);
    this._localDown = new THREE.Vector3(0, -1, 0);
    this._restLocalDown = new THREE.Vector3(0, -1, 0);
    this._gravDelta = new THREE.Vector3();

    // Collision scratch vectors
    this._capA = new THREE.Vector3();
    this._capB = new THREE.Vector3();
    this._closest = new THREE.Vector3();
    this._probeWorld = new THREE.Vector3();
    this._pushWorld = new THREE.Vector3();
    this._pushLocal = new THREE.Vector3();
    this._boneWorldScale = new THREE.Vector3();
    this._invParentMat = new THREE.Matrix4();
    this._parentQuat = new THREE.Quaternion();
    this._invParentQuat = new THREE.Quaternion();
    this._smoothedPush = new THREE.Vector3();
    this._restOverlapMap = new Map();

    /** Active world-space contact records from the most recent frame */
    this.lastContacts = [];

    this._state = {
      x: 0, vx: 0,
      y: 0, vy: 0,
      z: 0, vz: 0,
      pitch: 0, vPitch: 0,
      yaw: 0, vYaw: 0,
      roll: 0, vRoll: 0,
    };

    this._childStates = [];
  }

  _ensureChildStates(count) {
    while (this._childStates.length < count) {
      this._childStates.push({
        pitch: 0, vPitch: 0,
        yaw: 0, vYaw: 0,
        roll: 0, vRoll: 0,
      });
    }
    if (this._childStates.length > count) {
      this._childStates.length = count;
    }
  }

  reset(socketHolder = null, rig = null, collisionCtx = null) {
    this._initialized = false;
    this._accumulator = 0;
    this._prevWorldVel.set(0, 0, 0);
    this._smoothedPush.set(0, 0, 0);
    this.lastContacts = [];
    this._restOverlapMap.clear();

    Object.assign(this._state, {
      x: 0, vx: 0,
      y: 0, vy: 0,
      z: 0, vz: 0,
      pitch: 0, vPitch: 0,
      yaw: 0, vYaw: 0,
      roll: 0, vRoll: 0,
    });
    for (const cs of this._childStates) {
      cs.pitch = cs.vPitch = cs.yaw = cs.vYaw = cs.roll = cs.vRoll = 0;
    }

    if (socketHolder) {
      socketHolder.updateMatrixWorld(true);
      socketHolder.getWorldPosition(this._prevWorldPos);
      socketHolder.getWorldQuaternion(this._prevWorldQuat);
      this._invCurWorldQuat.copy(this._prevWorldQuat).invert();
      this._restLocalDown.copy(this._worldDown).applyQuaternion(this._invCurWorldQuat);
      this._initialized = true;
    }

    if (rig?.bones && rig?.restTransforms) {
      for (let i = 0; i < rig.bones.length; i++) {
        const bone = rig.bones[i];
        const rest = rig.restTransforms[i];
        if (bone && rest) {
          bone.position.copy(rest.position);
          bone.quaternion.copy(rest.quaternion);
          bone.scale.copy(rest.scale);
        }
      }
      rig.container?.updateMatrixWorld(true);
    }

    // Calibrate subtle rest overlap so gear intentionally placed snug against a back
    // doesn't violently jump away at rest, while still stopping deeper inward clipping.
    if (collisionCtx?.bodyColliders?.capsules?.length && collisionCtx?.equipProbes?.length && rig?.bones?.length) {
      this._calibrateRestOverlaps(rig, collisionCtx);
    }
  }

  _calibrateRestOverlaps(rig, collisionCtx) {
    this._restOverlapMap.clear();
    const { bodyColliders, equipProbes, activeSlot } = collisionCtx;
    for (let pi = 0; pi < equipProbes.length; pi++) {
      const probe = equipProbes[pi];
      const bone = rig.bones[probe.boneIndex];
      if (!bone) continue;
      bone.updateMatrixWorld(false);
      this._probeWorld.copy(probe.localOffset).applyMatrix4(bone.matrixWorld);
      bone.getWorldScale(this._boneWorldScale);
      const s = Math.max(0.01, (Math.abs(this._boneWorldScale.x) + Math.abs(this._boneWorldScale.y) + Math.abs(this._boneWorldScale.z)) / 3);
      const pRad = probe.radius * s;

      for (const cap of bodyColliders.capsules) {
        if (activeSlot && cap.skipSlots?.includes(activeSlot)) continue;
        getCapsuleWorldEndpoints(cap, this._capA, this._capB);
        closestPointOnSegment(this._probeWorld, this._capA, this._capB, this._closest);
        const dist = this._probeWorld.distanceTo(this._closest);
        const targetDist = pRad + cap.radius;
        if (dist < targetDist) {
          // Remember up to 65% of any initial intentional snugness so we never cause a sudden pop
          this._restOverlapMap.set(`${pi}:${cap.id}`, Math.min(targetDist - dist, pRad * 0.65));
        }
      }
    }
  }

  step(dt, socketHolder, rig, params = DEFAULT_MOTION_PARAMS, collisionCtx = null) {
    if (!socketHolder || !rig?.bones?.length || !rig?.restTransforms?.length) return;

    const preset = params.preset || 'static';
    const overdrive = !!params.overdrive;
    const unclamped = overdrive && !!params.unclamped;
    const maxFactor = overdrive ? 4.0 : 1.0;

    const strength = THREE.MathUtils.clamp((Number(params.strength) || 0) / 100, 0, maxFactor);
    const gravSlider = THREE.MathUtils.clamp((Number(params.gravity ?? 65)) / 100, 0, overdrive ? 3.0 : 1.0);
    const isGravityPreset = preset === 'gravity';

    if (preset === 'static' || (strength <= 0.001 && (!isGravityPreset || gravSlider <= 0.001))) {
      this.reset(socketHolder, rig, collisionCtx);
      return;
    }

    const clampedDt = Math.min(Math.max(dt || 0, 0), MAX_FRAME_DT);
    if (clampedDt <= 1e-6) return;

    socketHolder.updateMatrixWorld(true);
    socketHolder.getWorldPosition(this._curWorldPos);
    socketHolder.getWorldQuaternion(this._curWorldQuat);
    socketHolder.getWorldScale(this._worldScale);

    if (!this._initialized) {
      this._prevWorldPos.copy(this._curWorldPos);
      this._prevWorldQuat.copy(this._curWorldQuat);
      this._prevWorldVel.set(0, 0, 0);
      this._invCurWorldQuat.copy(this._curWorldQuat).invert();
      this._restLocalDown.copy(this._worldDown).applyQuaternion(this._invCurWorldQuat);
      this._initialized = true;
      if (collisionCtx) this._calibrateRestOverlaps(rig, collisionCtx);
      return;
    }

    this._curWorldVel.copy(this._curWorldPos).sub(this._prevWorldPos).divideScalar(clampedDt);

    const speedSq = this._curWorldVel.lengthSq();
    if (speedSq > 225) {
      this._curWorldVel.copy(this._prevWorldVel);
      this._worldAccel.set(0, 0, 0);
    } else {
      this._worldAccel.copy(this._curWorldVel).sub(this._prevWorldVel).divideScalar(clampedDt);
      const maxAcc = overdrive ? 90 : 40;
      if (this._worldAccel.lengthSq() > maxAcc * maxAcc) {
        this._worldAccel.setLength(maxAcc);
      }
    }

    this._invCurWorldQuat.copy(this._curWorldQuat).invert();
    this._deltaQuat.copy(this._invCurWorldQuat).multiply(this._prevWorldQuat).invert();
    if (this._deltaQuat.w < 0) {
      this._deltaQuat.set(-this._deltaQuat.x, -this._deltaQuat.y, -this._deltaQuat.z, -this._deltaQuat.w);
    }
    const sinHalf = Math.hypot(this._deltaQuat.x, this._deltaQuat.y, this._deltaQuat.z);
    if (sinHalf > 1e-5) {
      const angle = 2 * Math.atan2(sinHalf, this._deltaQuat.w);
      const omegaLim = overdrive ? 36 : 18;
      const omega = THREE.MathUtils.clamp(angle / clampedDt, -omegaLim, omegaLim);
      this._angVelLocal.set(
        (this._deltaQuat.x / sinHalf) * omega,
        (this._deltaQuat.y / sinHalf) * omega,
        (this._deltaQuat.z / sinHalf) * omega,
      );
    } else {
      this._angVelLocal.set(0, 0, 0);
    }

    this._localAccel.copy(this._worldAccel).applyQuaternion(this._invCurWorldQuat);
    this._localVel.copy(this._curWorldVel).applyQuaternion(this._invCurWorldQuat);

    // Real world-space gravity direction in the socket's live local frame
    this._localDown.copy(this._worldDown).applyQuaternion(this._invCurWorldQuat);
    this._gravDelta.subVectors(this._localDown, this._restLocalDown);

    this._prevWorldPos.copy(this._curWorldPos);
    this._prevWorldVel.copy(this._curWorldVel);
    this._prevWorldQuat.copy(this._curWorldQuat);

    const bounceSlider = THREE.MathUtils.clamp((Number(params.bounce) ?? 40) / 100, 0, maxFactor);
    const swaySlider = THREE.MathUtils.clamp((Number(params.sway) ?? 40) / 100, 0, maxFactor);

    const isBounce = preset === 'bounce';
    const isSway = preset === 'sway';

    const effStrength = isGravityPreset ? Math.max(0.45, strength) : strength;
    const bounceGain = effStrength * (isBounce ? (0.55 + bounceSlider * 1.45) : isGravityPreset ? (0.45 + bounceSlider * 1.05) : (0.18 + bounceSlider * 0.72));
    const swayGain = effStrength * (isSway ? (0.55 + swaySlider * 1.45) : isGravityPreset ? (0.42 + swaySlider * 0.95) : (0.25 + swaySlider * 0.85));

    // Gravity gain: strong & unmistakable on Gravity preset, natural weight pull on Bounce/Sway
    const gravityWeight = gravSlider * (isGravityPreset ? 1.45 : isBounce ? 0.85 : 0.65);

    const omega = THREE.MathUtils.clamp(Number(params.stiffness) || 14, overdrive ? 1 : 4, overdrive ? 60 : 32);
    const zeta = THREE.MathUtils.clamp(Number(params.damping) || 0.36, overdrive ? 0.02 : 0.12, overdrive ? 1.2 : 0.95);
    const k = omega * omega;
    const c = 2 * zeta * omega;

    const maxDegLimit = overdrive ? 160 : 45;
    const maxAngleRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(Number(params.maxAngleDeg) || 22, 5, maxDegLimit));
    const socketScaleAvg = Math.max(0.01, (Math.abs(this._worldScale.x) + Math.abs(this._worldScale.y) + Math.abs(this._worldScale.z)) / 3);
    const baseMaxBounce = overdrive ? 0.38 : 0.095;
    const maxBounceLocal = (baseMaxBounce / socketScaleAvg) * (0.45 + Math.min(Math.max(bounceGain, gravityWeight), 3.5) * 0.65);

    // World-space gravity force (9.81 m/s² scaled to spring sag in socket local space)
    const gravForceScale = (9.81 * 0.0042 * gravityWeight) / socketScaleAvg;
    const gFx = this._localDown.x * gravForceScale * k * 0.12;
    const gFy = this._localDown.y * gravForceScale * k * 0.18;
    const gFz = this._localDown.z * gravForceScale * k * 0.12;

    // Pendulum gravity torque: pulls heavy gear (backpack/pouch/lantern/shield) toward straight down
    // when the character leans forward/back (pitch) or sideways (roll) during animations!
    const gravTorqueGain = 9.81 * 0.38 * gravityWeight * (0.5 + 0.5 * effStrength);
    const gravPitch = (this._gravDelta.z * 1.15 - this._localDown.z * 0.32) * gravTorqueGain;
    const gravRoll = (-this._gravDelta.x * 1.15 + this._localDown.x * 0.32) * gravTorqueGain;

    const fX = gFx;
    const fY = ((-this._localAccel.y * 0.045 - this._localVel.y * 0.095) * bounceGain / socketScaleAvg) + gFy;
    const fZ = gFz;

    const fPitch = (
      (-this._localAccel.z * 0.38 + this._localAccel.y * 0.28 - this._localVel.z * 0.48) * (0.5 * bounceGain + 0.5 * swayGain)
      - this._angVelLocal.x * 0.70 * swayGain
      + gravPitch
    );
    const fRoll = (
      (this._localAccel.x * 0.46 + this._localVel.x * 0.58) * swayGain
      - this._angVelLocal.z * 0.76 * swayGain
      + this._angVelLocal.y * 0.38 * swayGain
      + gravRoll
    );
    const fYaw = (
      (-this._angVelLocal.y * 0.90 + this._localAccel.x * 0.24) * swayGain
    );

    const childCount = Math.max(0, rig.bones.length - 1);
    this._ensureChildStates(childCount);
    const chainFlex = THREE.MathUtils.clamp(Number(params.chainFlex) ?? 1.0, 0, overdrive ? 6.0 : 2.0);

    this._accumulator += clampedDt;
    let steps = 0;
    const st = this._state;
    const statePosCap = overdrive ? 6.0 : 1.5;
    const stateAngCap = overdrive ? 14.0 : 4.0;

    while (this._accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      const h = FIXED_DT;
      this._accumulator -= h;
      steps += 1;

      st.vx += (fX - k * st.x - c * st.vx) * h;
      st.x = THREE.MathUtils.clamp(st.x + st.vx * h, -statePosCap, statePosCap);

      st.vy += (fY - k * st.y - c * st.vy) * h;
      st.y = THREE.MathUtils.clamp(st.y + st.vy * h, -statePosCap, statePosCap);

      st.vz += (fZ - k * st.z - c * st.vz) * h;
      st.z = THREE.MathUtils.clamp(st.z + st.vz * h, -statePosCap, statePosCap);

      st.vPitch += (fPitch - k * st.pitch - c * st.vPitch) * h;
      st.pitch = THREE.MathUtils.clamp(st.pitch + st.vPitch * h, -stateAngCap, stateAngCap);

      st.vYaw += (fYaw - k * 0.85 * st.yaw - c * 0.9 * st.vYaw) * h;
      st.yaw = THREE.MathUtils.clamp(st.yaw + st.vYaw * h, -stateAngCap, stateAngCap);

      st.vRoll += (fRoll - k * 0.9 * st.roll - c * 0.92 * st.vRoll) * h;
      st.roll = THREE.MathUtils.clamp(st.roll + st.vRoll * h, -stateAngCap, stateAngCap);

      const childK = k * 0.72;
      const childC = c * 0.82;
      for (let i = 0; i < childCount; i++) {
        const cs = this._childStates[i];
        const depth = rig.boneDepths?.[i + 1] || 1;
        const depthMul = Math.min(overdrive ? 6.0 : 2.0, 0.55 * depth) * chainFlex;
        const gravChildPitch = this._gravDelta.z * 0.45 * gravityWeight * depthMul;
        const gravChildRoll = -this._gravDelta.x * 0.45 * gravityWeight * depthMul;
        const targetPitch = (st.pitch * 0.55 - st.vPitch * 0.045) * depthMul + gravChildPitch;
        const targetYaw = (st.yaw * 0.55 - st.vYaw * 0.045) * depthMul;
        const targetRoll = (st.roll * 0.55 - st.vRoll * 0.045) * depthMul + gravChildRoll;

        cs.vPitch += (childK * (targetPitch - cs.pitch) - childC * cs.vPitch) * h;
        cs.pitch = THREE.MathUtils.clamp(cs.pitch + cs.vPitch * h, -stateAngCap, stateAngCap);

        cs.vYaw += (childK * (targetYaw - cs.yaw) - childC * cs.vYaw) * h;
        cs.yaw = THREE.MathUtils.clamp(cs.yaw + cs.vYaw * h, -stateAngCap, stateAngCap);

        cs.vRoll += (childK * (targetRoll - cs.roll) - childC * cs.vRoll) * h;
        cs.roll = THREE.MathUtils.clamp(cs.roll + cs.vRoll * h, -stateAngCap, stateAngCap);
      }
    }
    if (this._accumulator > FIXED_DT * 2) this._accumulator = 0;

    const rootBone = rig.bones[0];
    const rootRest = rig.restTransforms[0];

    const outX = unclamped
      ? THREE.MathUtils.clamp(st.x, -maxBounceLocal * 2.0, maxBounceLocal * 2.0)
      : softLimit(st.x, maxBounceLocal * 0.75);
    const outY = unclamped
      ? THREE.MathUtils.clamp(st.y, -maxBounceLocal * 2.4, maxBounceLocal * 2.4)
      : softLimit(st.y, maxBounceLocal);
    const outZ = unclamped
      ? THREE.MathUtils.clamp(st.z, -maxBounceLocal * 2.0, maxBounceLocal * 2.0)
      : softLimit(st.z, maxBounceLocal * 0.75);
    const outPitch = unclamped
      ? THREE.MathUtils.clamp(st.pitch, -Math.PI * 0.92, Math.PI * 0.92)
      : softLimit(st.pitch, maxAngleRad);
    const outYaw = unclamped
      ? THREE.MathUtils.clamp(st.yaw, -Math.PI * 0.92, Math.PI * 0.92)
      : softLimit(st.yaw, maxAngleRad);
    const outRoll = unclamped
      ? THREE.MathUtils.clamp(st.roll, -Math.PI * 0.92, Math.PI * 0.92)
      : softLimit(st.roll, maxAngleRad);

    rootBone.position.set(
      rootRest.position.x + outX,
      rootRest.position.y + outY,
      rootRest.position.z + outZ,
    );
    this._tmpEuler.set(outPitch, outYaw, outRoll, 'XYZ');
    this._tmpQuat.setFromEuler(this._tmpEuler);
    rootBone.quaternion.copy(rootRest.quaternion).multiply(this._tmpQuat);

    const childMaxRad = unclamped ? Math.PI * 0.85 : maxAngleRad * (overdrive ? 0.9 : 0.65);
    for (let i = 1; i < rig.bones.length; i++) {
      const bone = rig.bones[i];
      const rest = rig.restTransforms[i];
      const cs = this._childStates[i - 1];
      if (!bone || !rest || !cs) continue;

      const offSignY = rest.position.y < -0.02 ? 1.2 : 0.8;
      const cPitch = unclamped
        ? THREE.MathUtils.clamp(cs.pitch * offSignY, -childMaxRad, childMaxRad)
        : softLimit(cs.pitch * offSignY, childMaxRad);
      const cYaw = unclamped
        ? THREE.MathUtils.clamp(cs.yaw, -childMaxRad, childMaxRad)
        : softLimit(cs.yaw, childMaxRad);
      const cRoll = unclamped
        ? THREE.MathUtils.clamp(cs.roll * offSignY, -childMaxRad, childMaxRad)
        : softLimit(cs.roll * offSignY, childMaxRad);

      bone.position.copy(rest.position);
      this._tmpEuler.set(cPitch, cYaw, cRoll, 'XYZ');
      this._tmpQuat.setFromEuler(this._tmpEuler);
      bone.quaternion.copy(rest.quaternion).multiply(this._tmpQuat);
    }

    // Resolve body & floor collisions in world space and project smooth push-out back onto rig bones
    this.lastContacts = [];
    const wantBody = params.bodyCollision !== false;
    const wantFloor = params.floorCollision !== false;
    if ((wantBody || wantFloor) && collisionCtx?.equipProbes?.length) {
      this._resolveCollisions(rig, params, collisionCtx, clampedDt, socketScaleAvg, maxAngleRad);
    } else {
      this._smoothedPush.multiplyScalar(0.8);
    }
  }

  _resolveCollisions(rig, params, collisionCtx, dt, socketScaleAvg, maxAngleRad) {
    const { bodyColliders, equipProbes, activeSlot } = collisionCtx;
    const wantBody = params.bodyCollision !== false && bodyColliders?.capsules?.length > 0;
    const wantFloor = params.floorCollision !== false;
    const padding = THREE.MathUtils.clamp(Number(params.collisionPadding) ?? 0.015, 0, 0.12);
    const floorY = bodyColliders?.floorY ?? 0;

    rig.container?.updateMatrixWorld(true);

    const rootBone = rig.bones[0];
    const parentObj = rootBone.parent || rig.container;
    parentObj.getWorldQuaternion(this._parentQuat);
    this._invParentQuat.copy(this._parentQuat).invert();

    const totalRootPush = new THREE.Vector3();
    let maxRootPen = 0;

    for (let pi = 0; pi < equipProbes.length; pi++) {
      const probe = equipProbes[pi];
      const bone = rig.bones[probe.boneIndex];
      if (!bone) continue;
      bone.updateMatrixWorld(false);
      this._probeWorld.copy(probe.localOffset).applyMatrix4(bone.matrixWorld);
      bone.getWorldScale(this._boneWorldScale);
      const bScale = Math.max(0.01, (Math.abs(this._boneWorldScale.x) + Math.abs(this._boneWorldScale.y) + Math.abs(this._boneWorldScale.z)) / 3);
      const pRad = probe.radius * bScale;

      const probePush = new THREE.Vector3();

      // 1. Character body capsules
      if (wantBody) {
        for (const cap of bodyColliders.capsules) {
          if (activeSlot && cap.skipSlots?.includes(activeSlot)) continue;
          getCapsuleWorldEndpoints(cap, this._capA, this._capB);
          closestPointOnSegment(this._probeWorld, this._capA, this._capB, this._closest);

          this._pushWorld.subVectors(this._probeWorld, this._closest);
          const dist = this._pushWorld.length();
          const restAllowance = this._restOverlapMap.get(`${pi}:${cap.id}`) || 0;
          const minAllowed = Math.max(0.01, pRad + cap.radius + padding - restAllowance);

          if (dist < minAllowed) {
            const pen = minAllowed - dist;
            if (dist > 1e-5) {
              this._pushWorld.divideScalar(dist);
            } else {
              // Fallback outward direction away from character spine
              this._pushWorld.set(0, 0.2, -1).normalize();
            }
            probePush.addScaledVector(this._pushWorld, pen);
            this.lastContacts.push({
              capsuleId: cap.id,
              partName: cap.label,
              depth: pen,
              worldPoint: this._closest.clone().addScaledVector(this._pushWorld, cap.radius),
            });
          }
        }
      }

      // 2. Ground floor plane (Y = floorY)
      if (wantFloor) {
        const minFloorY = floorY + pRad + padding * 0.5;
        if (this._probeWorld.y < minFloorY) {
          const pen = minFloorY - this._probeWorld.y;
          probePush.y += pen;
          this.lastContacts.push({
            capsuleId: 'floor',
            partName: 'Floor',
            depth: pen,
            worldPoint: new THREE.Vector3(this._probeWorld.x, floorY + 0.01, this._probeWorld.z),
          });
        }
      }

      const pushLen = probePush.length();
      if (pushLen > 1e-5) {
        if (probe.boneIndex === 0) {
          if (pushLen > maxRootPen) maxRootPen = pushLen;
          totalRootPush.add(probePush);
        } else {
          // Child bone collision: convert push into smooth local angular deflection away from body
          const childBone = rig.bones[probe.boneIndex];
          this._pushLocal.copy(probePush).applyQuaternion(this._invParentQuat);
          const deflectScale = Math.min(maxAngleRad * 1.4, (pushLen / Math.max(0.06, pRad * 2)) * 0.65);
          const dPitch = THREE.MathUtils.clamp(-this._pushLocal.z * deflectScale * 4.0, -0.75, 0.75);
          const dRoll = THREE.MathUtils.clamp(this._pushLocal.x * deflectScale * 4.0, -0.75, 0.75);
          this._tmpEuler.set(dPitch, 0, dRoll, 'XYZ');
          this._tmpQuat.setFromEuler(this._tmpEuler);
          childBone.quaternion.multiply(this._tmpQuat);
          // Also push root slightly if child deeply penetrates
          totalRootPush.addScaledVector(probePush, 0.35);
        }
      }
    }

    // Clamp & smooth root push-out to avoid jitter while keeping gear strictly outside the body
    const rawPushLen = totalRootPush.length();
    if (rawPushLen > 1e-5) {
      const capPush = Math.min(rawPushLen, Math.max(maxRootPen * 1.15, 0.25));
      totalRootPush.setLength(capPush);
      const blend = 1 - Math.exp(-32 * dt);
      this._smoothedPush.lerp(totalRootPush, blend);

      // Damp spring velocities when colliding so impact feels solid rather than bouncy-explosive
      this._state.vy *= 0.82;
      this._state.vPitch *= 0.85;
      this._state.vRoll *= 0.85;
    } else {
      const decay = 1 - Math.exp(-16 * dt);
      this._smoothedPush.lerp(new THREE.Vector3(0, 0, 0), decay);
    }

    if (this._smoothedPush.lengthSq() > 1e-8) {
      this._pushLocal.copy(this._smoothedPush).applyQuaternion(this._invParentQuat);
      const invS = 1 / Math.max(0.01, socketScaleAvg);
      rootBone.position.x += this._pushLocal.x * invS;
      rootBone.position.y += this._pushLocal.y * invS;
      rootBone.position.z += this._pushLocal.z * invS;

      // Subtle deflection rotation so a swinging weapon/shield/backpack deflects off the body naturally
      const pushMag = this._smoothedPush.length();
      const rotDeflect = Math.min(0.45, pushMag * 2.4);
      this._tmpEuler.set(
        THREE.MathUtils.clamp(-this._pushLocal.z * rotDeflect * 2.5, -0.5, 0.5),
        0,
        THREE.MathUtils.clamp(this._pushLocal.x * rotDeflect * 2.5, -0.5, 0.5),
        'XYZ',
      );
      this._tmpQuat.setFromEuler(this._tmpEuler);
      rootBone.quaternion.multiply(this._tmpQuat);
      rig.container?.updateMatrixWorld(true);
    }
  }
}
