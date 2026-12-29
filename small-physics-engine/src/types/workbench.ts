export type ToolId =
  | 'character-factory'
  | 'equipment-animator'
  | 'glb-optimiser'
  | 'glb-inspector'
  | 'asset-arranger'
  | 'animation-optimiser'
  | 'retopology';

export interface ToolMeta {
  id: ToolId;
  stepNum: number;
  name: string;
  shortName: string;
  physicsFeature: string;
}

export const ASSETBENCH_TOOLS: ToolMeta[] = [
  {
    id: 'character-factory',
    stepNum: 1,
    name: 'Character Factory',
    shortName: 'Character',
    physicsFeature: 'Ragdoll, bone colliders & hitboxes',
  },
  {
    id: 'equipment-animator',
    stepNum: 2,
    name: 'Equipment Animator',
    shortName: 'Equipment',
    physicsFeature: 'Weapon, shield & equipment collision',
  },
  {
    id: 'asset-arranger',
    stepNum: 3,
    name: 'Asset Arranger',
    shortName: 'Arranger',
    physicsFeature: 'Drop, stack & rigid-body collision',
  },
  {
    id: 'glb-optimiser',
    stepNum: 4,
    name: 'GLB Optimiser',
    shortName: 'Optimiser',
    physicsFeature: 'Collider simplification',
  },
  {
    id: 'glb-inspector',
    stepNum: 5,
    name: 'GLB Inspector',
    shortName: 'Inspector',
    physicsFeature: 'Physics diagnostics',
  },
  {
    id: 'animation-optimiser',
    stepNum: 6,
    name: 'Animation Optimiser',
    shortName: 'Spring Bones',
    physicsFeature: 'Spring bones & secondary motion',
  },
  {
    id: 'retopology',
    stepNum: 7,
    name: 'Retopology',
    shortName: 'Retopology',
    physicsFeature: 'Collision mesh generation',
  },
];

export type HitboxZone = 'head' | 'torso' | 'limbs';

export interface BoneColliderSpec {
  id: string;
  name: string;
  zone: HitboxZone;
  damageMultiplier: number;
  massKg: number;
  radius: number;
  length: number;
  swingLimitDeg: number;
  twistLimitDeg: number;
}

export type WeaponType = 'longsword' | 'warhammer' | 'halberd';
export type ShieldType = 'heater' | 'tower' | 'buckler';
export type CombatAnim = 'idle' | 'overhead' | 'cleave' | 'shield-bash' | 'guard';
export type CharacterPreviewAnim = 'idle' | 'walk' | 'run' | 'jump' | 'melee' | 'victory';
export type EquipmentBehaviour = 'static' | 'sway' | 'bounce';
export type EquipmentAttachTarget = 'r_hand' | 'l_hand' | 'chest' | 'back' | 'head' | 'pelvis' | string;

export type PropAssetId = 'ornate_helm' | 'treasure_chest' | 'battle_axe' | 'gothic_pillar' | 'custom_glb';
export type SimplificationMode = 'convex-hull' | 'compound-boxes' | 'capsule' | 'aabb';
export type MaterialDensityPreset = 'steel' | 'oak' | 'limestone' | 'polymer';
export type ArrangerPreset = 'pyramid' | 'tower' | 'wall' | 'dominoes' | 'cluster';
export type ArrangerPropKind = 'crate' | 'barrel' | 'stone' | 'anvil' | 'shield' | 'sphere';
export type SecondaryMotionAnim = 'run' | 'turn' | 'jump' | 'wind';
export type EngineExportFormat = 'unreal-ucx' | 'unity-collider' | 'godot-colonly' | 'gltf-khr';
export type CameraPreset = 'hero' | 'front' | 'side' | 'back' | 'top';
export type ColliderShape = 'box' | 'capsule' | 'sphere' | 'cylinder' | 'hull' | 'mesh';

export interface BoneColliderOverride {
  shape?: ColliderShape;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export interface WorkbenchConfig {
  activeTool: ToolId;
  // Shared viewport & simulation playback
  simPlaying: boolean;
  simSpeed: number;
  showGrid: boolean;
  snapToFloor: boolean;
  showWireframe: boolean;
  xrayColliders: boolean;
  showColliders: boolean;
  /** Hides every rig, collider and strap overlay while drawing; their own switches stay as they are. */
  cleanView: boolean;
  cameraPreset: CameraPreset;
  // 1. Character Factory
  characterAnim: CharacterPreviewAnim;
  ragdollActive: boolean;
  ragdollGravity: number;
  ragdollDamping: number;
  colliderShape: ColliderShape;
  showBoneColliders: boolean;
  showHitboxes: boolean;
  showSkeleton: boolean;
  colliderInflation: number;
  selectedBoneId: string | null;
  boneOverrides: Record<string, BoneColliderOverride>;
  // 2. Equipment Animator
  weaponType: WeaponType;
  shieldType: ShieldType;
  weaponAttachBone: EquipmentAttachTarget;
  combatAnim: CombatAnim;
  equipmentBehaviour: EquipmentBehaviour;
  equipmentScale: number;
  equipmentStrength: number;
  showSweepTrail: boolean;
  showEquipmentColliders: boolean;
  weaponOffsetX: number;
  weaponOffsetY: number;
  weaponOffsetZ: number;
  // 3. GLB Optimiser
  optimiserAsset: PropAssetId;
  simplificationMode: SimplificationMode;
  hullVertexBudget: number;
  compoundBoxCount: number;
  explodePreviewOffset: number;
  // 4. GLB Inspector
  inspectorAsset: PropAssetId;
  densityPreset: MaterialDensityPreset;
  showComGizmo: boolean;
  showOpenEdges: boolean;
  showBoundsBox: boolean;
  // 5. Asset Arranger (cannon-es rigid body engine)
  arrangerPreset: ArrangerPreset;
  arrangerGravity: number;
  arrangerRestitution: number;
  arrangerFriction: number;
  arrangerSolverIters: number;
  arrangerDropHeight: number;
  arrangerMassScale: number;
  showContactNormals: boolean;
  // 6. Animation Optimiser (Spring Bones)
  secondaryMode: 'springs' | 'straps';
  secondaryAnim: SecondaryMotionAnim;
  springStiffness: number;
  springDamping: number;
  springWind: number;
  springBodyCollision: boolean;
  showSpringRig: boolean;
  // 7. Retopology
  retopoAsset: PropAssetId;
  retopoTargetTris: number;
  retopoSkinOffset: number;
  retopoEnforceConvex: boolean;
  retopoSplitOffset: number;
  engineExportFormat: EngineExportFormat;
}

export interface DiagnosticCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface PhysicsDiagnosticsReport {
  assetName: string;
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  openEdgeCount: number;
  nonManifoldEdgeCount: number;
  degenerateTriCount: number;
  pivotGroundOffsetM: number;
  volumeM3: number;
  massKg: number;
  centerOfMass: [number, number, number];
  inertiaDiagonal: [number, number, number];
  boundsSize: [number, number, number];
  checks: DiagnosticCheckItem[];
}

export interface WeaponCollisionMetrics {
  isColliding: boolean;
  shieldBlocking: boolean;
  activeZone: string;
  tipSpeedMs: number;
  peakImpulseNs: number;
  penetrationMm: number;
  hitCount: number;
}

export interface OptimiserMetrics {
  sourceTriangles: number;
  colliderTriangles: number;
  primitiveCount: number;
  reductionPct: number;
  volumeRatioPct: number;
}

export interface ArrangerMetrics {
  bodyCount: number;
  sleepingCount: number;
  activeContacts: number;
  maxStackHeightM: number;
  peakImpactSpeedMs: number;
  totalKineticEnergyJ: number;
  penetrationAlert: boolean;
}

export interface SpringBakeMetrics {
  chainBones: number;
  activeCollisions: number;
  maxTipVelocityMs: number;
  bakedFrames: number;
  prunedKeyframes: number;
  compressionPct: number;
}

export interface RetopoMetrics {
  sourceTriangles: number;
  generatedTriangles: number;
  generatedVertices: number;
  exportPrefix: string;
  reductionPct: number;
}

export type ImportTargetRole = 'character' | 'prop' | 'arranger';

export interface BoneFitEntry {
  slotId: string;
  slotLabel: string;
  boneName: string | null;
  vertexCount: number;
  radiusM: number;
  lengthM: number;
  boxSizeMm: [number, number, number];
  fitMethod: 'skin-weights' | 'bone-children' | 'spatial-zone' | 'estimated';
  autoFitted: boolean;
}

export interface RigMeshFitSummary {
  mappedSlots: number;
  totalSlots: number;
  totalBones: number;
  meshCoveragePct: number;
  boundVertices: number;
  totalVertices: number;
  entries: BoneFitEntry[];
  allBoneNames: string[];
}

export interface LiveTelemetry {
  diagnostics: PhysicsDiagnosticsReport | null;
  weaponCollision: WeaponCollisionMetrics;
  optimiser: OptimiserMetrics;
  arranger: ArrangerMetrics;
  springBake: SpringBakeMetrics;
  retopo: RetopoMetrics;
  customGlbName: string | null;
  customCharacterName: string | null;
  characterBoneCount: number;
  characterAnimNames: string[];
  activeCharacterAnimIndex: number;
  rigFit: RigMeshFitSummary | null;
  characterThumbnail: string | null;
  animThumbnails: Record<string, string>;
  selectedBone: BoneColliderSpec | null;
}

export interface AutoMapResult {
  mappedSlots: number;
  totalSlots: number;
  coveragePct: number;
  weaponOffset: { x: number; y: number; z: number };
}

export interface ViewportCommands {
  triggerRagdoll: () => void;
  applyRagdollImpulse: () => void;
  resetRagdoll: () => void;
  spawnArrangerProp: (kind: ArrangerPropKind) => void;
  spawnCustomGlbProp: () => void;
  fireTestSphere: () => void;
  resetArrangerStack: (preset: ArrangerPreset) => void;
  shakeArrangerTable: () => void;
  clearArrangerStage: () => void;
  stepPhysicsOnce: () => void;
  bakeSpringBones: () => void;
  openSecondaryMotion: () => Promise<HTMLElement>;
  loadGlbFile: (file: File, targetRole: ImportTargetRole) => Promise<void>;
  playCharacterAnimClip: (index: number) => void;
  remapCharacterBone: (slotId: string, boneName: string) => void;
  refitMeshToRig: () => void;
  autoMapAllElements: () => AutoMapResult;
  autoFitEquipmentToBone: () => { x: number; y: number; z: number };
  clearCustomCharacter: () => void;
  clearCustomGlb: () => void;
  exportActiveGlb: () => Promise<{ fileName: string; bytes: ArrayBuffer }>;
  exportPhysicsJson: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
}
