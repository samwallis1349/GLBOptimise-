import type * as THREE from 'three';

export type SplitterTab = 'model' | 'cut' | 'fittings' | 'inspect' | 'export';

export type ImportUnit = 'mm' | 'cm' | 'm' | 'in';

export type FittingStyle =
  | 'ribbed'
  | 'cylinder'
  | 'hex'
  | 'd-pin'
  | 'square'
  | 'dovetail'
  | 'cross'
  | 'magnet'
  | 'snap-tab';

export type CutterShape = 'plane' | 'circle' | 'hex' | 'blade' | 'oval';

export interface CutterConfig {
  shape: CutterShape;
  sizeMm: number;
  bounded: boolean;
}

export type ToleranceMode = 'expand-socket' | 'shrink-peg' | 'split-both';

export type ExportFormat = 'stl' | 'obj';

export type CutGizmoMode = 'translate' | 'rotate';

export type GizmoTarget = 'cut' | 'model';

export type LightingPreset = 'studio' | 'warm-rim' | 'technical';

export type SampleModelId = 'guardian' | 'helmet' | 'bracket' | 'obelisk';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CutIsland {
  id: string;
  outer: Vec2[];
  holes: Vec2[][];
  center: Vec2;
  maxInscribedRadius: number;
  principalAngle: number;
  spanLength: number;
  area: number;
}

export interface PushFitFitting {
  id: string;
  islandId: string;
  u: number;
  v: number;
  diameterMm: number;
  depthMm: number;
  shrinkageMm: number;
  style: FittingStyle;
  toleranceMode: ToleranceMode;
  maleOnPosSide: boolean;
  wallWarning?: boolean;
}

export interface CutOperation {
  id: string;
  planePoint: [number, number, number];
  planeNormal: [number, number, number];
  uAxis: [number, number, number];
  vAxis: [number, number, number];
  fittings: PushFitFitting[];
}

export interface SplitPart {
  id: string;
  name: string;
  colorHex: string;
  visible: boolean;
  geometry: THREE.BufferGeometry;
  triangleCount: number;
  dimensionsMm: [number, number, number];
  explodeOffsetDir: [number, number, number];
  // Metadata if this part owns an editable cut face
  cutRecord?: {
    cutId: string;
    side: 'pos' | 'neg';
    baseTris: Float32Array;
    islands: CutIsland[];
    planePoint: THREE.Vector3;
    planeNormal: THREE.Vector3;
    uAxis: THREE.Vector3;
    vAxis: THREE.Vector3;
  };
}

export interface ModelStats {
  name: string;
  source: 'sample' | 'upload';
  rawUnit: ImportUnit;
  triangleCount: number;
  dimensionsMm: [number, number, number];
}
