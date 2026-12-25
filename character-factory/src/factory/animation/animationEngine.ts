import * as THREE from 'three';
import type { AnimationName } from '../types';
import type { MappedExternalBones, RiggedCharacterHandle } from '../generation/characterBuilder';

export interface AnimationClipMeta {
  id: AnimationName;
  label: string;
  tier: 'starter' | 'game_ready';
  fps: number;
  frames: number;
  durationSec: number;
  description: string;
}

export const ANIMATION_LIBRARY: AnimationClipMeta[] = [
  { id: 'idle', label: 'Idle', tier: 'starter', fps: 30, frames: 30, durationSec: 1.0, description: 'Calm combat-ready breathing loop' },
  { id: 'walk', label: 'Walk', tier: 'starter', fps: 30, frames: 30, durationSec: 1.0, description: 'Balanced humanoid stride cycle' },
  { id: 'run', label: 'Run', tier: 'starter', fps: 30, frames: 30, durationSec: 0.72, description: 'Forward-leaning athletic sprint' },
  { id: 'attack', label: 'Attack', tier: 'game_ready', fps: 30, frames: 30, durationSec: 0.85, description: 'Dynamic slash & follow-through' },
  { id: 'hit', label: 'Hit', tier: 'game_ready', fps: 30, frames: 30, durationSec: 0.75, description: 'Impact recoil & recovery stance' },
  { id: 'jump', label: 'Jump', tier: 'game_ready', fps: 30, frames: 30, durationSec: 0.9, description: 'Crouch launch, apex tuck & landing' },
  { id: 'victory', label: 'Victory', tier: 'game_ready', fps: 30, frames: 30, durationSec: 1.1, description: 'Heroic fist-pump celebration' },
  { id: 'dodge', label: 'Dodge', tier: 'game_ready', fps: 30, frames: 30, durationSec: 0.7, description: 'Low evasive sidestep dash' },
];

function resetExternalTransform(handle: RiggedCharacterHandle): void {
  if (handle.externalPivot) {
    handle.externalPivot.position.set(0, 0, 0);
    handle.externalPivot.rotation.set(0, 0, 0);
    handle.externalPivot.scale.set(1, 1, 1);
  }
  if (handle.mappedBones) {
    for (const entry of Object.values(handle.mappedBones)) {
      if (!entry) continue;
      entry.bone.rotation.copy(entry.restRot);
      entry.bone.position.copy(entry.restPos);
    }
  }
}

export function resetCharacterPose(handle: RiggedCharacterHandle): void {
  if (handle.isExternalGlb) {
    resetExternalTransform(handle);
    return;
  }
  const b = handle.bones;
  const baseHipsY = b.hips.userData.baseY ?? b.hips.position.y;
  b.hips.userData.baseY = baseHipsY;
  b.hips.position.set(0, baseHipsY, 0);
  b.hips.rotation.set(0, 0, 0);
  b.spine.rotation.set(0, 0, 0);
  b.chest.rotation.set(0, 0, 0);
  b.neck.rotation.set(0, 0, 0);
  b.head.rotation.set(0, 0, 0);
  b.scarfTail.rotation.set(0, 0, 0);

  b.leftShoulder.rotation.set(0, 0, 0);
  b.rightShoulder.rotation.set(0, 0, 0);
  b.leftUpperArm.rotation.set(0, 0, 0.14);
  b.rightUpperArm.rotation.set(0, 0, -0.14);
  b.leftForearm.rotation.set(-0.18, 0, 0);
  b.rightForearm.rotation.set(-0.18, 0, 0);
  b.leftHand.rotation.set(0, 0, 0);
  b.rightHand.rotation.set(0, 0, 0);

  b.leftThigh.rotation.set(0, 0, 0.04);
  b.rightThigh.rotation.set(0, 0, -0.04);
  b.leftShin.rotation.set(0.05, 0, 0);
  b.rightShin.rotation.set(0.05, 0, 0);
  b.leftFoot.rotation.set(0, 0, 0);
  b.rightFoot.rotation.set(0, 0, 0);
}

function addBoneRot(
  mapped: MappedExternalBones | undefined,
  key: keyof MappedExternalBones,
  dx: number,
  dy: number,
  dz: number,
): void {
  const entry = mapped?.[key];
  if (!entry) return;
  entry.bone.rotation.set(
    entry.restRot.x + dx,
    entry.restRot.y + dy,
    entry.restRot.z + dz,
  );
}

/**
 * Drives expressive live animation previews on external Meshy GLBs even when
 * the base GLB has no embedded AnimationClips (and layers real skeletal bone
 * rotations whenever rigged humanoid bones exist in the GLB).
 */
function applyExternalProceduralAnimation(
  handle: RiggedCharacterHandle,
  animation: AnimationName,
  t: number,
  rad: number,
): void {
  resetExternalTransform(handle);
  const pivot = handle.externalPivot;
  const mb = handle.mappedBones;
  if (!pivot) return;

  switch (animation) {
    case 'idle': {
      const breath = Math.sin(rad);
      const sway = Math.sin(rad * 0.5);
      pivot.position.y = Math.max(0, breath * 0.015);
      pivot.rotation.y = sway * 0.09;
      pivot.rotation.z = Math.cos(rad) * 0.025;
      pivot.scale.set(1 - breath * 0.014, 1 + breath * 0.024, 1 - breath * 0.014);

      addBoneRot(mb, 'chest', breath * 0.05, 0, 0);
      addBoneRot(mb, 'head', -breath * 0.04, Math.sin(rad) * 0.1, 0);
      addBoneRot(mb, 'leftUpperArm', 0.05, 0, 0.08 + breath * 0.04);
      addBoneRot(mb, 'rightUpperArm', 0.05, 0, -0.08 - breath * 0.04);
      break;
    }

    case 'walk': {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const bounce = Math.abs(s) * 0.065;
      pivot.position.y = bounce;
      pivot.position.x = c * 0.022;
      pivot.rotation.x = 0.09 + Math.abs(s) * 0.03;
      pivot.rotation.y = s * 0.16;
      pivot.rotation.z = c * 0.065;
      pivot.scale.set(1 + (1 - Math.abs(s)) * 0.015, 1 - (1 - Math.abs(s)) * 0.02, 1 + (1 - Math.abs(s)) * 0.015);

      addBoneRot(mb, 'leftThigh', s * 0.55, 0, 0);
      addBoneRot(mb, 'rightThigh', -s * 0.55, 0, 0);
      addBoneRot(mb, 'leftShin', Math.max(0, -c * 0.45 + 0.2), 0, 0);
      addBoneRot(mb, 'rightShin', Math.max(0, c * 0.45 + 0.2), 0, 0);
      addBoneRot(mb, 'leftUpperArm', -s * 0.48, 0, 0);
      addBoneRot(mb, 'rightUpperArm', s * 0.48, 0, 0);
      addBoneRot(mb, 'chest', 0.06, -s * 0.14, 0);
      break;
    }

    case 'run': {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const bounce = Math.abs(s) * 0.13;
      pivot.position.y = bounce;
      pivot.position.z = 0.04 + Math.abs(s) * 0.04;
      pivot.rotation.x = 0.24 + Math.abs(s) * 0.06;
      pivot.rotation.y = s * 0.24;
      pivot.rotation.z = c * 0.095;
      const stretch = Math.abs(s) * 0.04;
      pivot.scale.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5);

      addBoneRot(mb, 'spine', 0.18, 0, 0);
      addBoneRot(mb, 'chest', 0.1, -s * 0.24, 0);
      addBoneRot(mb, 'leftThigh', s * 0.9 - 0.1, 0, 0);
      addBoneRot(mb, 'rightThigh', -s * 0.9 - 0.1, 0, 0);
      addBoneRot(mb, 'leftShin', Math.max(0.1, -c * 0.85 + 0.45), 0, 0);
      addBoneRot(mb, 'rightShin', Math.max(0.1, c * 0.85 + 0.45), 0, 0);
      addBoneRot(mb, 'leftUpperArm', -s * 0.85, 0, 0);
      addBoneRot(mb, 'rightUpperArm', s * 0.85, 0, 0);
      break;
    }

    case 'attack': {
      let wind = 0;
      let strike = 0;
      if (t < 0.3) {
        wind = Math.sin((t / 0.3) * Math.PI * 0.5);
      } else if (t < 0.6) {
        const p = (t - 0.3) / 0.3;
        wind = 1 - p;
        strike = Math.sin(p * Math.PI * 0.5);
      } else {
        const p = (t - 0.6) / 0.4;
        strike = 1 - p;
      }

      pivot.position.z = -0.14 * wind + 0.28 * strike;
      pivot.position.y = 0.05 * strike;
      pivot.rotation.y = -0.48 * wind + 0.62 * strike;
      pivot.rotation.x = -0.12 * wind + 0.24 * strike;
      pivot.rotation.z = 0.08 * wind - 0.12 * strike;
      pivot.scale.set(1 + wind * 0.03, 1 - wind * 0.05 + strike * 0.03, 1 + wind * 0.03);

      addBoneRot(mb, 'chest', 0.15 * strike - 0.08 * wind, -0.45 * wind + 0.55 * strike, 0);
      addBoneRot(mb, 'rightUpperArm', -1.8 * wind + 0.65 * strike, 0, -0.5 * wind);
      addBoneRot(mb, 'rightForearm', -0.8 * wind - 0.2 * strike, 0, 0);
      addBoneRot(mb, 'leftUpperArm', -0.35 * wind - 0.55 * strike, 0, 0.35);
      break;
    }

    case 'hit': {
      const impact = t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.35) / 0.65);
      const jitter = t < 0.35 ? Math.sin(t * 50) * 0.025 * impact : 0;
      pivot.position.z = -impact * 0.24;
      pivot.position.x = jitter;
      pivot.rotation.x = -impact * 0.34;
      pivot.rotation.y = impact * 0.22;
      pivot.rotation.z = impact * 0.14;
      pivot.scale.set(1 + impact * 0.04, 1 - impact * 0.06, 1 + impact * 0.04);

      addBoneRot(mb, 'spine', -impact * 0.3, 0, 0);
      addBoneRot(mb, 'head', -impact * 0.4, 0, impact * 0.18);
      addBoneRot(mb, 'leftUpperArm', -impact * 0.45, 0, impact * 0.45);
      addBoneRot(mb, 'rightUpperArm', -impact * 0.45, 0, -impact * 0.45);
      break;
    }

    case 'jump': {
      // Anticipation crouch (0-0.18), Airborne arc (0.18-0.82), Landing squash (0.82-1.0)
      if (t < 0.18) {
        const c = Math.sin((t / 0.18) * Math.PI);
        pivot.scale.set(1 + c * 0.08, 1 - c * 0.14, 1 + c * 0.08);
        pivot.rotation.x = c * 0.15;
      } else if (t < 0.82) {
        const air = Math.sin(((t - 0.18) / 0.64) * Math.PI);
        pivot.position.y = air * 0.46;
        pivot.rotation.x = 0.14 * air;
        pivot.scale.set(1 - air * 0.05, 1 + air * 0.08, 1 - air * 0.05);

        addBoneRot(mb, 'leftThigh', -0.7 * air, 0, 0);
        addBoneRot(mb, 'rightThigh', -0.45 * air, 0, 0);
        addBoneRot(mb, 'leftShin', 0.95 * air, 0, 0);
        addBoneRot(mb, 'rightShin', 0.7 * air, 0, 0);
        addBoneRot(mb, 'leftUpperArm', -1.2 * air, 0, 0.3 * air);
        addBoneRot(mb, 'rightUpperArm', -1.2 * air, 0, -0.3 * air);
      } else {
        const land = Math.sin(((t - 0.82) / 0.18) * Math.PI);
        pivot.scale.set(1 + land * 0.09, 1 - land * 0.15, 1 + land * 0.09);
        pivot.rotation.x = land * 0.12;
      }
      break;
    }

    case 'victory': {
      const hop = Math.abs(Math.sin(rad)) * 0.16;
      const sway = Math.sin(rad);
      pivot.position.y = hop;
      pivot.rotation.x = -0.1 - Math.abs(sway) * 0.05;
      pivot.rotation.y = sway * 0.26;
      pivot.rotation.z = sway * 0.07;
      pivot.scale.set(1 - hop * 0.18, 1 + hop * 0.3, 1 - hop * 0.18);

      addBoneRot(mb, 'chest', -0.12, 0, 0);
      addBoneRot(mb, 'rightUpperArm', -2.3 - Math.abs(sway) * 0.25, 0, -0.25);
      addBoneRot(mb, 'leftUpperArm', -1.8 - Math.abs(sway) * 0.2, 0, 0.25);
      break;
    }

    case 'dodge': {
      const dash = Math.sin(t * Math.PI);
      const side = Math.sin(rad);
      pivot.position.x = side * 0.34;
      pivot.position.y = dash * 0.04;
      pivot.rotation.z = -side * 0.28;
      pivot.rotation.x = dash * 0.26;
      pivot.rotation.y = -side * 0.24;
      pivot.scale.set(1 + dash * 0.08, 1 - dash * 0.14, 1 + dash * 0.08);

      addBoneRot(mb, 'spine', 0.3 * dash, 0, -side * 0.15);
      addBoneRot(mb, 'leftUpperArm', 0, 0, 0.55 * dash);
      addBoneRot(mb, 'rightUpperArm', 0, 0, -0.55 * dash);
      break;
    }
  }
}

/**
 * Deterministic pose evaluator at normalized cycle progress `t` in [0, 1).
 * Drives both live 3D viewport scrubbing AND offscreen sprite / isometric frame rendering
 * with zero drift or AI redraw artifacts.
 */
export function applyAnimationAtPhase(
  handle: RiggedCharacterHandle,
  animation: AnimationName,
  normalizedPhase: number,
): void {
  const t = ((normalizedPhase % 1) + 1) % 1;
  const rad = t * Math.PI * 2;

  if (handle.isExternalGlb) {
    const clips = handle.externalClips || [];
    const matchedClip =
      THREE.AnimationClip.findByName(clips, animation) ||
      clips.find((c) => c.name.toLowerCase().includes(animation));

    if (handle.mixer && matchedClip && matchedClip.duration > 0) {
      resetExternalTransform(handle);
      if (handle.activeClipName !== matchedClip.name) {
        handle.mixer.stopAllAction();
        const action = handle.mixer.clipAction(matchedClip);
        action.reset();
        action.play();
        handle.activeClipName = matchedClip.name;
      }
      handle.mixer.setTime(t * matchedClip.duration);
      handle.root.updateMatrixWorld(true);
      return;
    }

    if (handle.mixer && handle.activeClipName) {
      handle.mixer.stopAllAction();
      handle.activeClipName = undefined;
    }
    applyExternalProceduralAnimation(handle, animation, t, rad);
    handle.root.updateMatrixWorld(true);
    return;
  }

  resetCharacterPose(handle);
  const b = handle.bones;
  const baseY = b.hips.userData.baseY as number;

  switch (animation) {
    case 'idle': {
      const breath = Math.sin(rad);
      const sway = Math.sin(rad * 0.5);
      b.hips.position.y = baseY + breath * 0.014;
      b.hips.rotation.y = sway * 0.05;
      b.chest.rotation.x = breath * 0.035;
      b.head.rotation.x = -breath * 0.03;
      b.head.rotation.y = Math.sin(rad) * 0.07;
      b.leftUpperArm.rotation.z = 0.16 + breath * 0.03;
      b.rightUpperArm.rotation.z = -0.16 - breath * 0.03;
      b.leftUpperArm.rotation.x = 0.06 + Math.sin(rad) * 0.04;
      b.rightUpperArm.rotation.x = 0.06 - Math.sin(rad) * 0.04;
      b.leftForearm.rotation.x = -0.24 - breath * 0.04;
      b.rightForearm.rotation.x = -0.24 - breath * 0.04;
      b.scarfTail.rotation.x = 0.1 + Math.sin(rad + 0.6) * 0.12;
      b.scarfTail.rotation.z = Math.cos(rad) * 0.06;
      break;
    }

    case 'walk': {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const bounce = Math.abs(Math.sin(rad)) * 0.042;
      b.hips.position.y = baseY - 0.015 + bounce;
      b.hips.rotation.y = s * 0.14;
      b.hips.rotation.z = c * 0.035;
      b.spine.rotation.x = 0.08;
      b.chest.rotation.y = -s * 0.16;
      b.head.rotation.y = s * 0.05;

      // Legs stride
      b.leftThigh.rotation.x = s * 0.56;
      b.rightThigh.rotation.x = -s * 0.56;
      b.leftShin.rotation.x = Math.max(0.06, -c * 0.52 + 0.24);
      b.rightShin.rotation.x = Math.max(0.06, c * 0.52 + 0.24);
      b.leftFoot.rotation.x = -b.leftThigh.rotation.x * 0.28;
      b.rightFoot.rotation.x = -b.rightThigh.rotation.x * 0.28;

      // Counter-swinging arms
      b.leftUpperArm.rotation.x = -s * 0.48;
      b.rightUpperArm.rotation.x = s * 0.48;
      b.leftForearm.rotation.x = -0.35 - Math.max(0, -s) * 0.35;
      b.rightForearm.rotation.x = -0.35 - Math.max(0, s) * 0.35;
      b.scarfTail.rotation.x = 0.25 + Math.abs(s) * 0.18;
      break;
    }

    case 'run': {
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const bounce = Math.abs(Math.sin(rad)) * 0.085;
      b.hips.position.y = baseY - 0.055 + bounce;
      b.hips.rotation.y = s * 0.22;
      b.spine.rotation.x = 0.24;
      b.chest.rotation.x = 0.12;
      b.chest.rotation.y = -s * 0.28;
      b.head.rotation.x = -0.22;

      b.leftThigh.rotation.x = s * 0.92 - 0.12;
      b.rightThigh.rotation.x = -s * 0.92 - 0.12;
      b.leftShin.rotation.x = Math.max(0.15, -c * 0.95 + 0.58);
      b.rightShin.rotation.x = Math.max(0.15, c * 0.95 + 0.58);

      b.leftUpperArm.rotation.x = -s * 0.88 + 0.1;
      b.rightUpperArm.rotation.x = s * 0.88 + 0.1;
      b.leftForearm.rotation.x = -1.05;
      b.rightForearm.rotation.x = -1.05;
      b.scarfTail.rotation.x = 0.65 + Math.sin(rad * 2) * 0.18;
      break;
    }

    case 'attack': {
      let wind = 0;
      let strike = 0;
      if (t < 0.3) {
        wind = Math.sin((t / 0.3) * Math.PI * 0.5);
      } else if (t < 0.6) {
        const p = (t - 0.3) / 0.3;
        wind = 1 - p;
        strike = Math.sin(p * Math.PI * 0.5);
      } else {
        const p = (t - 0.6) / 0.4;
        strike = 1 - p;
      }

      b.hips.position.y = baseY - 0.05 * (wind + strike);
      b.hips.rotation.y = -0.35 * wind + 0.48 * strike;
      b.spine.rotation.x = 0.18 * strike - 0.08 * wind;
      b.chest.rotation.y = -0.45 * wind + 0.55 * strike;

      b.rightUpperArm.rotation.x = -1.95 * wind + 0.65 * strike;
      b.rightUpperArm.rotation.z = -0.65 * wind - 0.25 * strike;
      b.rightForearm.rotation.x = -0.95 * wind - 0.28 * strike;

      b.leftUpperArm.rotation.x = -0.45 * wind - 0.72 * strike;
      b.leftUpperArm.rotation.z = 0.48;
      b.leftForearm.rotation.x = -0.82;

      b.leftThigh.rotation.x = -0.38 * strike - 0.15 * wind;
      b.leftShin.rotation.x = 0.42 * strike + 0.2;
      b.rightThigh.rotation.x = 0.36 * strike + 0.18 * wind;
      b.rightShin.rotation.x = 0.25;
      b.scarfTail.rotation.x = 0.32 + strike * 0.45;
      b.scarfTail.rotation.y = -strike * 0.4;
      break;
    }

    case 'hit': {
      const impact = t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (t - 0.35) / 0.65);
      b.hips.position.y = baseY - impact * 0.07;
      b.hips.position.z = -impact * 0.12;
      b.spine.rotation.x = -impact * 0.36;
      b.chest.rotation.x = -impact * 0.28;
      b.chest.rotation.y = impact * 0.22;
      b.head.rotation.x = -impact * 0.42;
      b.head.rotation.z = impact * 0.18;

      b.leftUpperArm.rotation.x = -impact * 0.55;
      b.leftUpperArm.rotation.z = 0.2 + impact * 0.55;
      b.rightUpperArm.rotation.x = -impact * 0.45;
      b.rightUpperArm.rotation.z = -0.2 - impact * 0.55;
      b.leftForearm.rotation.x = -0.75 * impact - 0.2;
      b.rightForearm.rotation.x = -0.65 * impact - 0.2;

      b.leftThigh.rotation.x = -impact * 0.25;
      b.leftShin.rotation.x = impact * 0.45;
      b.rightThigh.rotation.x = impact * 0.22;
      b.rightShin.rotation.x = impact * 0.35;
      b.scarfTail.rotation.x = -0.25 * impact;
      break;
    }

    case 'jump': {
      const air = Math.sin(t * Math.PI);
      b.hips.position.y = baseY + air * 0.38 - (1 - air) * 0.06;
      b.spine.rotation.x = 0.15 * air;
      b.leftThigh.rotation.x = -0.72 * air - 0.12;
      b.rightThigh.rotation.x = -0.45 * air - 0.08;
      b.leftShin.rotation.x = 1.05 * air + 0.15;
      b.rightShin.rotation.x = 0.78 * air + 0.15;
      b.leftUpperArm.rotation.x = -1.4 * air;
      b.rightUpperArm.rotation.x = -1.4 * air;
      b.leftUpperArm.rotation.z = 0.38 * air + 0.15;
      b.rightUpperArm.rotation.z = -0.38 * air - 0.15;
      b.scarfTail.rotation.x = 0.55 * air;
      break;
    }

    case 'victory': {
      const cheer = Math.sin(rad) * 0.5 + 0.5;
      b.hips.position.y = baseY + Math.abs(Math.sin(rad)) * 0.06;
      b.chest.rotation.x = -0.12;
      b.head.rotation.x = -0.14;
      b.rightUpperArm.rotation.x = -2.45 - cheer * 0.28;
      b.rightUpperArm.rotation.z = -0.35;
      b.rightForearm.rotation.x = -0.45;
      b.leftUpperArm.rotation.x = -0.35;
      b.leftUpperArm.rotation.z = 0.52;
      b.leftForearm.rotation.x = -1.1;
      b.scarfTail.rotation.x = 0.22 + cheer * 0.2;
      break;
    }

    case 'dodge': {
      const dash = Math.sin(t * Math.PI);
      b.hips.position.x = Math.sin(rad) * 0.22;
      b.hips.position.y = baseY - dash * 0.18;
      b.spine.rotation.x = 0.38 * dash;
      b.hips.rotation.z = -Math.sin(rad) * 0.22;
      b.leftThigh.rotation.x = -0.58 * dash;
      b.rightThigh.rotation.x = -0.42 * dash;
      b.leftShin.rotation.x = 0.92 * dash;
      b.rightShin.rotation.x = 0.75 * dash;
      b.leftUpperArm.rotation.z = 0.65 * dash + 0.15;
      b.rightUpperArm.rotation.z = -0.65 * dash - 0.15;
      b.scarfTail.rotation.z = -Math.sin(rad) * 0.55;
      break;
    }
  }

  handle.root.updateMatrixWorld(true);
}
