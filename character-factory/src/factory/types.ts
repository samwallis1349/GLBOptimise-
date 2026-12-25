export type ProductTier = 'none' | 'starter' | 'game_ready';

export type PhysicsEngineId = 'physx' | 'chaos' | 'jolt' | 'havok' | 'bullet' | 'rapier';

export interface PhysicsConfig {
  enabled: boolean;
  engines: PhysicsEngineId[];
}

export type CharacterStyle =
  | 'Stylised 3D'
  | 'Realistic'
  | 'Cartoon'
  | 'Low-poly'
  | 'Fantasy'
  | 'Sci-fi';

export type CharacterType = 'Humanoid' | 'Quadruped';

export type InputMethod = 'image' | 'text';

export type CoreAnimationName = 'idle' | 'walk' | 'run' | 'attack' | 'hit';
export type ExtraAnimationName = 'jump' | 'victory' | 'dodge';
export type AnimationName = CoreAnimationName | ExtraAnimationName;

export type PipelineStageId =
  | 'generate'
  | 'validate'
  | 'remesh'
  | 'rig'
  | 'animate'
  | 'render_sprites'
  | 'package';

export type PipelineStageStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'skipped'
  | 'error';

export type DirectionMode = '4-direction' | '8-direction';

export type EngineMode = 'meshy_v2' | 'studio_local';

export type LightingPreset = 'studio_gold' | 'neutral_day' | 'dramatic_rim' | 'orthographic_flat';

export type ViewportMode = '3d' | 'isometric' | 'pixel' | 'wireframe';

export interface StageState {
  status: PipelineStageStatus;
  progress: number;
  message: string;
  updatedAt: string;
  taskId?: string;
  error?: string;
}

export interface ValidationReport {
  passed: boolean;
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  dimensions: { width: number; height: number; depth: number };
  normalsValid: boolean;
  orientationValid: boolean;
  uvsPresent: boolean;
  rigSuitable: boolean;
  issues: string[];
  checkedAt: string;
}

export interface RemeshReport {
  passed: boolean;
  originalTriangles: number;
  optimisedTriangles: number;
  reductionPercent: number;
  textureResolution: string;
  uvsValidated: boolean;
  materialsCount: number;
  toolUsed: string;
  completedAt: string;
}

export interface RigReport {
  passed: boolean;
  boneCount: number;
  boneNames: string[];
  poseType: 'T-Pose' | 'A-Pose';
  skinWeightsValid: boolean;
  deformationValidated: boolean;
  rigPreservedFromStarter: boolean;
  toolUsed: string;
  completedAt: string;
}

export interface QualityControlReport {
  passed: boolean;
  glbValid: boolean;
  fbxValid: boolean;
  texturesChecked: boolean;
  rigChecked: boolean;
  animationsChecked: boolean;
  spriteDimensionsValid: boolean;
  transparencyChecked: boolean;
  gifPlaybackValid: boolean;
  zipContentsValid: boolean;
  fileCount: number;
  warnings: string[];
  verifiedAt: string;
}

export interface CharacterPalette {
  skin: string;
  hair: string;
  primaryOutfit: string;
  secondaryOutfit: string;
  accent: string;
  metal: string;
  boots: string;
}

export interface CharacterProject {
  id: string;
  customerId: string;
  name: string;
  inputMethod: InputMethod;
  prompt: string;
  appearance: string;
  clothingDetails: string;
  referenceNotes: string;
  sourceImageUrl?: string;
  style: CharacterStyle;
  characterType: CharacterType;
  palette: CharacterPalette;
  seed: number;
  engineMode: EngineMode;
  purchasedTier: ProductTier;
  totalSpentGbp: number;
  directionMode: DirectionMode;
  spriteResolution: 32 | 48 | 64 | 96;
  physics?: PhysicsConfig;
  meshyRefs: {
    previewTaskId?: string;
    refineTaskId?: string;
    imageTaskId?: string;
    remeshTaskId?: string;
    rigTaskId?: string;
    animationTaskIds?: Partial<Record<AnimationName, string>>;
    glbUrl?: string;
    fbxUrl?: string;
    riggedGlbUrl?: string;
    riggedFbxUrl?: string;
    thumbnailUrl?: string;
  };
  stages: Record<PipelineStageId, StageState>;
  unlockedAnimations: AnimationName[];
  validationReport?: ValidationReport;
  remeshReport?: RemeshReport;
  rigReport?: RigReport;
  qcReport?: QualityControlReport;
  thumbnailDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationTask {
  taskId: string;
  customerId: string;
  characterId: string;
  stage: PipelineStageId;
  apiTaskRef: string;
  engineMode: EngineMode;
  creditExpenditure: number;
  status: 'queued' | 'in_progress' | 'succeeded' | 'failed';
  progress: number;
  errorState: string | null;
  downloadReferences: {
    glb?: string;
    fbx?: string;
    thumbnail?: string;
    textures?: string[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRecord {
  id: string;
  customerId: string;
  characterId: string;
  characterName: string;
  fromTier: ProductTier;
  toTier: Exclude<ProductTier, 'none'>;
  amountGbp: number;
  totalCharacterSpendGbp: number;
  paymentMethod: 'card_verified' | 'studio_credits';
  paymentReference: string;
  verified: boolean;
  createdAt: string;
}

export type StandardModelCategory =
  | 'Prop'
  | 'Building'
  | 'Furniture'
  | 'Weapon'
  | 'Rock'
  | 'Tree'
  | 'Vehicle'
  | 'Scenery';

export interface StandardModelProject {
  id: string;
  customerId: string;
  name: string;
  category: StandardModelCategory;
  inputMethod: InputMethod;
  prompt: string;
  sourceImageUrl?: string;
  seed: number;
  engineMode: EngineMode;
  options: {
    remesh: boolean;
    polygonReduction: boolean;
    textureOptimisation: boolean;
    targetPolyCount: number;
  };
  stats: {
    triangles: number;
    vertices: number;
    textureRes: string;
  };
  meshyTaskId?: string;
  glbUrl?: string;
  fbxUrl?: string;
  status: 'idle' | 'generating' | 'optimising' | 'ready' | 'error';
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAccount {
  id: string;
  name: string;
  email: string;
  credits?: number;
  planLabel: string;
  brandLogoUrl?: string;
}

export interface BootstrapPayload {
  customer: CustomerAccount;
  meshyConfigured: boolean;
  stripeConfigured: boolean;
  weaponBakerUrl: string;
  characters: CharacterProject[];
  standardModels: StandardModelProject[];
  purchases: PurchaseRecord[];
  tasks: GenerationTask[];
}
