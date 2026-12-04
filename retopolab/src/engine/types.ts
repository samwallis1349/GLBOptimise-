import type * as THREE from 'three';

export type ProcessingMode = 'organic' | 'hardSurface';

export type DisplayMode =
  | 'original-material'
  | 'original-wireframe'
  | 'retopo-shaded'
  | 'retopo-wireframe'
  | 'solid-clay'
  | 'comparison'
  | 'deviation-heatmap';

export type CameraPreset = 'perspective' | 'front' | 'side' | 'top' | 'fit' | 'reset';

export type QualityStatus = 'passed' | 'warning' | 'failed' | 'not-measured';

export type ProcessingStage =
  | 'idle'
  | 'analysing'
  | 'preparing'
  | 'initialising-engine'
  | 'generating-topology'
  | 'reconstructing'
  | 'validating'
  | 'ready';

export type TargetUnit = 'quads' | 'vertices';

export interface RetopoSettings {
  mode: ProcessingMode;
  targetUnit: TargetUnit;
  targetQuads: number;
  preserveSharpFeatures: boolean;
  sharpEdgeThreshold: number; // degrees, 20-90
  preserveSurfaceDetail: boolean; // enables BVH nearest-surface projection & higher pre-decimation cap
  adaptiveDistribution: boolean;
  adaptivity: number; // 0.0 - 1.0
  preserveMaterialBoundaries: boolean; // processes parts independently preserving material slots
  preserveUVs: boolean;
  allowOpenBoundaries: boolean; // allowHoles
  maxInputTriangles: number; // pre-decimation safety cap
  deviationTolerancePercent: number; // % of bbox diagonal for deviation check & heatmap
}

export interface MeshPartInfo {
  id: string;
  name: string;
  meshIndex: number;
  triangleCount: number;
  vertexCount: number;
  materialCount: number;
  materialNames: string[];
  hasUVs: boolean;
  hasNormals: boolean;
  hasVertexColors: boolean;
  isSkinned: boolean;
  hasMorphTargets: boolean;
  boundaryEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  connectedComponents: number;
  selected: boolean;
  eligible: boolean;
  worldMatrix: number[]; // 16-element Matrix4 array
}

export interface ModelAnalysis {
  fileName: string;
  fileFormat: 'glb' | 'gltf' | 'obj' | 'sample';
  fileSizeBytes: number;
  totalTriangles: number;
  totalVertices: number;
  meshCount: number;
  materialCount: number;
  textureCount: number;
  hasUVs: boolean;
  hasNormals: boolean;
  hasVertexColors: boolean;
  hasSkinnedMeshes: boolean;
  hasMorphTargets: boolean;
  animationCount: number;
  boundingBoxSize: [number, number, number];
  boundingBoxDiagonal: number;
  surfaceArea: number;
  totalBoundaryEdges: number;
  totalNonManifoldEdges: number;
  totalDegenerateTriangles: number;
  totalConnectedComponents: number;
  warnings: string[];
  recommendedTargetQuads: number;
  parts: MeshPartInfo[];
}

export interface LoadedModelAsset {
  id: string;
  fileName: string;
  baseName: string;
  fileFormat: 'glb' | 'gltf' | 'obj' | 'sample';
  fileSizeBytes: number;
  originalRoot: THREE.Group;
  originalMeshes: THREE.Mesh[];
  analysis: ModelAnalysis;
}

export interface RetopoPartResult {
  partId: string;
  partName: string;
  sourceMeshIndex: number;
  vertices: Float32Array;
  indices: Uint32Array;
  quads: Uint32Array;
  normals: Float32Array;
  uvs?: Float32Array;
  vertexColors?: Float32Array;
  quadCount: number;
  trueQuadCount: number;
  triangleFaceCount: number;
  watertight: boolean;
  quality: 'remeshed' | 'near-sealed';
  processingTimeMs: number;
  uvTransferred: boolean;
  surfaceProjected: boolean;
  projectedVertexCount: number;
  perVertexDeviations?: Float32Array;
}

export interface SurfaceDeviationMetrics {
  measured: boolean;
  sampleCount: number;
  averageDistance: number;
  maxDistance: number;
  averagePercentOfDiagonal: number;
  maxPercentOfDiagonal: number;
  toleranceDistance: number;
  tolerancePercent: number;
  withinTolerancePercent: number;
  methodDescription: string;
}

export interface QualityCheckItem {
  id: string;
  label: string;
  status: QualityStatus;
  summary: string;
  detail: string;
}

export interface RetopologyResult {
  parts: RetopoPartResult[];
  retopoRoot: THREE.Group;
  quadWireframeRoot: THREE.Group;
  boundaryWireframeRoot: THREE.Group;
  heatmapRoot: THREE.Group;
  totalQuads: number;
  totalTrueQuads: number;
  totalFallbackTris: number;
  totalTriangulatedTriangles: number;
  totalVertices: number;
  processedMeshCount: number;
  skippedMeshCount: number;
  estimatedGlbBytes: number;
  estimatedObjBytes: number;
  triangleReductionPercent: number;
  quadRatioPercent: number;
  totalProcessingTimeMs: number;
  deviation: SurfaceDeviationMetrics;
  qualityChecks: QualityCheckItem[];
  overallStatus: QualityStatus;
  settingsUsed: RetopoSettings;
  engineInfo: {
    name: string;
    version: string;
    threading: 'single-threaded';
    warnings: string[];
  };
  timestampIso: string;
}

export interface ProgressState {
  active: boolean;
  stage: ProcessingStage;
  stageIndex: number; // 1..7
  stageTotal: number; // 7
  message: string;
  partProgress: string;
  progress: number | null; // null = honest indeterminate
  startedAtMs: number;
  elapsedMs: number;
}

export interface SampleModelDescriptor {
  id: string;
  name: string;
  category: ProcessingMode;
  description: string;
  recommendedQuads: number;
  partCount: number;
}
