import type * as THREE from 'three';

export type PresetId = 'web' | 'mobile' | 'vr' | 'desktop' | 'ar' | 'custom';

export interface TargetPreset {
  id: PresetId;
  name: string;
  shortLabel: string;
  ctaLabel: string;
  subtitle: string;
  plainDescription: string;
  maxFileSizeMB: number;
  maxTriangles: number;
  maxTextureSize: number;
  maxMaterials?: number;
  maxDrawCalls: number;
  preferredTextureFormat: 'ktx2-webp' | 'webp' | 'ktx2';
  geometryCompression: 'meshopt' | 'draco' | 'none';
  defaultGenerateLods: boolean;
  minTriangleFloor: number;
  minQualityScore: number;
  arUsdzNote?: boolean;
}

export interface CustomLimits {
  maxFileSizeMB: number;
  maxTriangles: number;
  maxTextureSize: number;
  keepAnimations: boolean;
  keepRig: boolean;
  minQualityScore: number;
}

export interface TextureInfo {
  id: string;
  name: string;
  width: number;
  height: number;
  slot: 'color' | 'normal' | 'roughness' | 'metalness' | 'ao' | 'emissive' | 'other';
  estimatedBytes: number;
  uncompressedBytes: number;
  aiLabel?: string;
  thumbnailDataUrl?: string;
}

export interface SizeBreakdown {
  texturesBytes: number;
  geometryBytes: number;
  animationBytes: number;
  otherBytes: number;
}

export interface ModelStats {
  fileName: string;
  sourceFormat: string;
  fileSizeBytes: number;
  triangles: number;
  vertices: number;
  meshes: number;
  materials: number;
  textureCount: number;
  textureMemoryBytes: number;
  largestTextureDim: number;
  textures: TextureInfo[];
  animations: number;
  animationKeyframes: number;
  bones: number;
  isRigged: boolean;
  drawCalls: number;
  boundingBoxSize: [number, number, number];
  hasValidUVs: boolean;
  hasValidSkinWeights: boolean;
  breakdown: SizeBreakdown;
}

export interface LoadedAsset {
  id: string;
  fileName: string;
  sourceFormat: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  glbBytes: Uint8Array;
  stats: ModelStats;
}

export type StepKind =
  | 'cleanup'
  | 'animations'
  | 'textures'
  | 'geometry-compress'
  | 'simplify'
  | 'lods';

export type StepStatus =
  | 'queued'
  | 'running'
  | 'applied'
  | 'rolled-back'
  | 'skipped'
  | 'locked-off';

export interface OptimizationStepLog {
  id: string;
  kind: StepKind;
  label: string;
  detail: string;
  status: StepStatus;
  deltaBytes: number;
  qualityScore: number | null;
  reason?: string;
  simplifyRatio?: number;
  canLockOff: boolean;
}

export interface QualityCheckResult {
  score: number; // 0..100
  similarity: number; // 0..1
  boundingBoxDriftPct: number;
  uvsIntact: boolean;
  texturesIntact: boolean;
  skinWeightsIntact: boolean;
  animationsIntact: boolean;
  passed: boolean;
  failureReasons: string[];
}

export interface LodLevelAsset {
  level: number;
  name: string;
  triangles: number;
  ratio: number;
  glbBytes: Uint8Array;
}

export interface CandidateSnapshot {
  stepId: string;
  stepLabel: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  glbBytes: Uint8Array;
  stats: ModelStats;
  quality: QualityCheckResult;
  meetsAllTargets: boolean;
}

export interface PipelineRunResult {
  status: 'met' | 'closest' | 'cancelled';
  reason: string;
  iterations: number;
  bestCandidate: CandidateSnapshot;
  history: CandidateSnapshot[];
  steps: OptimizationStepLog[];
  lods: LodLevelAsset[];
  durationMs: number;
}

export interface AIAdviceResponse {
  source: 'gemini' | 'rule-based';
  cached: boolean;
  summary: string;
  recommendedOrder: StepKind[];
  polygonHint: string;
  textureLabels?: Array<{
    id: string;
    label: 'colour' | 'normal' | 'roughness' | 'ao' | 'emissive';
    compression: 'ETC1S' | 'UASTC' | 'WebP';
  }>;
  fallbackReason?: string;
}

export interface BatchItemResult {
  id: string;
  fileName: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  beforeBytes: number;
  afterBytes: number;
  beforeTris: number;
  afterTris: number;
  qualityScore: number;
  metTarget: boolean;
  glbBytes?: Uint8Array;
  error?: string;
}
