import type * as THREE from 'three';

export type DockTab = 'files' | 'socket' | 'transform' | 'preview' | 'export';

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export type GizmoSpace = 'local' | 'world';

export type LightingPreset = 'studio' | 'warm-rim' | 'technical';

export type CharacterPresetId = 'runestone' | 'sentinel' | 'vanguard';

export type ItemPresetId = 'longsword' | 'staff' | 'torch' | 'lantern' | 'buckler';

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
  isRightPalmCandidate: boolean;
}

export interface SocketItemEntry {
  id: string;
  name: string;
  source: 'preset' | 'upload';
  presetId?: ItemPresetId;
  object3D: THREE.Object3D;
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
