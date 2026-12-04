import type * as THREE from 'three';

export type DockTab = 'files' | 'socket' | 'transform' | 'fingers' | 'preview' | 'export';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export type GizmoSpace = 'local' | 'world';

export type LightingPreset = 'studio' | 'warm-rim' | 'technical';

export type CharacterPresetId = 'assetbench-robot' | 'brass-knight' | 'runestone' | 'sentinel' | 'vanguard';

export type ItemPresetId =
  | 'runic-battle-axe'
  | 'ornate-handaxe'
  | 'gilded-guardian-shield'
  | 'longsword'
  | 'staff'
  | 'torch'
  | 'lantern'
  | 'buckler';

export type GripPresetId = 'palm-center' | 'sword-grip' | 'staff-grip' | 'tool-grip' | 'shield-mount';

export interface SocketTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  uniformScale: boolean;
}

export interface BoneInfo {
  uuid: string;
  name: string;
  depth: number;
  isBone: boolean;
  matchScore: number;
  leftMatchScore: number;
  isRightPalmCandidate: boolean;
  isLeftPalmCandidate: boolean;
}

export interface SocketItemEntry {
  id: string;
  name: string;
  source: 'preset' | 'upload';
  presetId?: ItemPresetId;
  object3D: THREE.Object3D;
  boneUuid?: string;
  handSide?: 'right' | 'left' | 'custom';
  visible: boolean;
  transform: SocketTransform;
  meshCount: number;
  triangleCount: number;
}

export interface AnimationClipInfo {
  index: number;
  name: string;
  duration: number;
}

export interface CharacterStats {
  name: string;
  source: 'preset' | 'upload';
  meshCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  triangleCount: number;
  height: number;
}

export interface VerificationReport {
  valid: boolean;
  byteSize: number;
  meshCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  animationCount: number;
  socketFound: boolean;
  socketName: string;
  attachedItemCount: number;
  timestamp: number;
  error?: string;
}

export type FingerId = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

/** Curl per finger, 0 = as rigged/animated, 1 = full fist. */
export type FingerCurls = Record<FingerId, number>;

/** A hand that holds a prop and the finger joints found on it (joint count per finger, 0 = missing). */
export interface HandFingerInfo {
  handUuid: string;
  handName: string;
  side: 'right' | 'left' | 'custom';
  counts: Record<FingerId, number>;
}

/** What a click in the viewport landed on (2 Dec 2026, user: "select the elements in viewport"). */
export type ViewportPick =
  | { kind: 'item'; itemId: string }
  | { kind: 'bone'; boneUuid: string; boneName: string };
