import * as THREE from 'three';

const FIXED_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 12;

export const DEFAULT_MOTION_PARAMS = {
  preset: 'static',       // 'static' | 'sway' | 'bounce'
  overdrive: false,       // "Go Too Far" mode: unlocks 400% strength/bounce/sway, floppy damping, extreme bend & bounce
  unclamped: false,       // Disables soft angle/bounce safety clamps in Overdrive mode
  strength: 60,           // 0..100% normal, up to 400% in Overdrive
  bounce: 40,             // 0..100% normal, up to 400% in Overdrive
  sway: 40,               // 0..100% normal, up to 400% in Overdrive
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
 * Stable, frame-rate-independent damped spring simulator for secondary equipment motion.
 * Supports normal game-ready bounded physics AND Overdrive ("Go Too Far") extreme mode
 * with exaggerated bounce, wild pendulum sway, low-damping jelly wobble, and flexible chain whip.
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

    this._state = {
      y: 0, vy: 0,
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

  reset(socketHolder = null, rig = null) {
    this._initialized = false;
    this._accumulator = 0;
    this._prevWorldVel.set(0, 0, 0);
    Object.assign(this._state, {
      y: 0, vy: 0,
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
  }

  step(dt, socketHolder, rig, params = DEFAULT_MOTION_PARAMS) {
    if (!socketHolder || !rig?.bones?.length || !rig?.restTransforms?.length) return;

    const preset = params.preset || 'static';
    const overdrive = !!params.overdrive;
    const unclamped = overdrive && !!params.unclamped;
    const maxFactor = overdrive ? 4.0 : 1.0;

    const strength = THREE.MathUtils.clamp((Number(params.strength) || 0) / 100, 0, maxFactor);

    if (preset === 'static' || strength <= 0.001) {
      this.reset(socketHolder, rig);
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
      this._initialized = true;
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

    this._prevWorldPos.copy(this._curWorldPos);
    this._prevWorldVel.copy(this._curWorldVel);
    this._prevWorldQuat.copy(this._curWorldQuat);

    const bounceSlider = THREE.MathUtils.clamp((Number(params.bounce) ?? 40) / 100, 0, maxFactor);
    const swaySlider = THREE.MathUtils.clamp((Number(params.sway) ?? 40) / 100, 0, maxFactor);

    const isBounce = preset === 'bounce';
    const isSway = preset === 'sway';

    const bounceGain = strength * (isBounce ? (0.55 + bounceSlider * 1.45) : (0.18 + bounceSlider * 0.72));
    const swayGain = strength * (isSway ? (0.55 + swaySlider * 1.45) : (0.25 + swaySlider * 0.85));

    const omega = THREE.MathUtils.clamp(Number(params.stiffness) || 14, overdrive ? 1 : 4, overdrive ? 60 : 32);
    const zeta = THREE.MathUtils.clamp(Number(params.damping) || 0.36, overdrive ? 0.02 : 0.12, overdrive ? 1.2 : 0.95);
    const k = omega * omega;
    const c = 2 * zeta * omega;

    const maxDegLimit = overdrive ? 160 : 45;
    const maxAngleRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(Number(params.maxAngleDeg) || 22, 5, maxDegLimit));
    const socketScaleAvg = Math.max(0.01, (Math.abs(this._worldScale.x) + Math.abs(this._worldScale.y) + Math.abs(this._worldScale.z)) / 3);
    const baseMaxBounce = overdrive ? 0.38 : 0.075;
    const maxBounceLocal = (baseMaxBounce / socketScaleAvg) * (0.4 + Math.min(bounceGain, 3.5) * 0.65);

    const fY = (-this._localAccel.y * 0.045 - this._localVel.y * 0.095) * bounceGain / socketScaleAvg;
    const fPitch = (
      (-this._localAccel.z * 0.38 + this._localAccel.y * 0.28 - this._localVel.z * 0.48) * (0.5 * bounceGain + 0.5 * swayGain)
      - this._angVelLocal.x * 0.70 * swayGain
    );
    const fRoll = (
      (this._localAccel.x * 0.46 + this._localVel.x * 0.58) * swayGain
      - this._angVelLocal.z * 0.76 * swayGain
      + this._angVelLocal.y * 0.38 * swayGain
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

      st.vy += (fY - k * st.y - c * st.vy) * h;
      st.y = THREE.MathUtils.clamp(st.y + st.vy * h, -statePosCap, statePosCap);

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
        const targetPitch = (st.pitch * 0.55 - st.vPitch * 0.045) * depthMul;
        const targetYaw = (st.yaw * 0.55 - st.vYaw * 0.045) * depthMul;
        const targetRoll = (st.roll * 0.55 - st.vRoll * 0.045) * depthMul;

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

    const outY = unclamped
      ? THREE.MathUtils.clamp(st.y, -maxBounceLocal * 2.4, maxBounceLocal * 2.4)
      : softLimit(st.y, maxBounceLocal);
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
      rootRest.position.x,
      rootRest.position.y + outY,
      rootRest.position.z,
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
  }
}
