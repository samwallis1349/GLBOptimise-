export type ProceduralPattern =
  | 'none'
  | 'noise'
  | 'voronoi'
  | 'wave'
  | 'checker'
  | 'musgrave'
  | 'voronoi-distance';

export type MaterialFinish =
  | 'glossy'
  | 'matte'
  | 'satin'
  | 'brushed'
  | 'polished'
  | 'weathered';

export type EmissionPattern =
  | 'uniform'
  | 'procedural'
  | 'edges'
  | 'circuit'
  | 'energy';

export type LayerType =
  | 'base-paint'
  | 'metallic-coating'
  | 'dirt'
  | 'rust'
  | 'scratches'
  | 'emission'
  | 'surface-noise'
  | 'pattern-overlay';

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'add';

export type PresetCategory =
  | 'metal'
  | 'neon'
  | 'plastic'
  | 'organic'
  | 'glass'
  | 'stylised'
  | 'weathered';

export type AIStyle =
  | 'realistic'
  | 'sci-fi'
  | 'cyberpunk'
  | 'industrial'
  | 'fantasy'
  | 'luxury'
  | 'organic'
  | 'cartoon'
  | 'minimalist'
  | 'abstract';

export type LightingPresetId =
  | 'neutral-studio'
  | 'dark-studio'
  | 'softbox'
  | 'three-point'
  | 'dramatic-cinematic'
  | 'cyberpunk'
  | 'warm-luxury'
  | 'outdoor-daylight';

export type CameraPresetId =
  | 'product-hero'
  | 'three-quarter'
  | 'front'
  | 'side'
  | 'top'
  | 'isometric'
  | 'close-up';

export type PreviewMode = 'pbr' | 'albedo' | 'normal' | 'roughness' | 'metalness';

export type SampleModelId = 'calibration-orb' | 'torus-knot' | 'machined-visor' | 'studio-cube';

export type SplitStrategy =
  | 'parts'
  | 'geometry-analyzer'
  | 'ai-semantic'
  | 'surfaces'
  | 'uv-islands'
  | 'height-bands'
  | 'spatial-clusters';

export type GeometryComponentRole =
  | 'blade'
  | 'edge'
  | 'guard'
  | 'handle'
  | 'pommel'
  | 'finial'
  | 'wrap'
  | 'body'
  | 'panel'
  | 'trim'
  | 'base';

export type NormalDistributionKind =
  | 'planar-bilateral'
  | 'cylindrical'
  | 'axial-cap'
  | 'sharp-edge'
  | 'curved-shell';

export interface GeometryAnalyzerOptions {
  angleThresholdDeg: number;
  normalWeight: number; // 0..1 weight for normal-vector clustering
  detectConcaveSeams: boolean;
  targetComponents: number; // 0 = Auto
  showCreaseOverlay: boolean;
}

export interface AnalyzedComponentSummary {
  zoneId: string;
  name: string;
  role: GeometryComponentRole;
  normalProfile: NormalDistributionKind;
  areaPct: number;
  triangleCount: number;
}

export interface GeometryAnalysisSummary {
  totalEdges: number;
  sharpCreaseCount: number;
  concaveSeamCount: number;
  normalClustersCount: number;
  angleThresholdDeg: number;
  silhouetteKind: 'elongated-tool' | 'compact-object';
  components: AnalyzedComponentSummary[];
}

export type ZoneVariationScope = 'selected-zone' | 'unlocked-zones' | 'whole-model';

export type SelectMode = 'off' | 'mesh' | 'face';
export type FacePickMode = 'single' | 'coplanar' | 'brush';
export type GridStyle = 'studio' | 'fine' | 'polar' | 'blueprint' | 'none';

export interface ModelZone {
  id: string;
  name: string;
  meshUuid: string;
  meshName: string;
  groupIndex: number;
  triangleCount: number;
  percentArea: number;
  materialId: string;
  locked: boolean;
  guideColor: string;
}

export interface MaterialLayer {
  id: string;
  type: LayerType;
  name: string;
  enabled: boolean;
  opacity: number;
  color: string;
  blendMode: BlendMode;
  scale: number;
  intensity: number;
}

export interface MaterialTextureSettings {
  pattern: ProceduralPattern;
  noise: boolean;
  voronoi: boolean;
  bump: number;
  normalStrength: number;
  displacement: number;
  scale: number;
  surfaceNoise: number;
  detailFrequency: number;
  seed: number;
  contrast: number;
}

export interface MaterialRecipe {
  id: string;
  name: string;
  description: string;
  category?: PresetCategory | 'custom' | 'ai';
  baseColor: string;
  secondaryColor: string;
  metallic: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
  alphaTest: number;
  ior: number;
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  thickness: number;
  iridescence: number;
  anisotropy: number;
  flatShading: boolean;
  doubleSided: boolean;
  emissiveEnabled: boolean;
  emissiveColor: string;
  emissiveIntensity: number;
  emissionPattern: EmissionPattern;
  neonGlow: boolean;
  finish: MaterialFinish;
  textures: MaterialTextureSettings;
  layers: MaterialLayer[];
  source?: 'preset' | 'ai' | 'local-demo' | 'variation' | 'custom';
}

export interface ModelMeshInfo {
  uuid: string;
  name: string;
  groupName: string;
  triangles: number;
  materialSlotId: string;
}

export interface ModelInfo {
  filename: string;
  isDefault: boolean;
  sampleId?: SampleModelId;
  meshCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  dimensions: { x: number; y: number; z: number };
  meshes: ModelMeshInfo[];
}

export interface VariationItem {
  id: string;
  seed: number;
  scope: ZoneVariationScope;
  targetZoneId?: string;
  recipe: MaterialRecipe;
  /** When scope === 'unlocked-zones', maps zoneId -> MaterialRecipe */
  zoneRecipes?: Record<string, MaterialRecipe>;
  /** Preview color dots for multi-area variations */
  swatchColors?: string[];
  thumbnail: string;
  favorite: boolean;
  selectedForCompare: boolean;
}

export type VariationPaletteMode = 'harmonious' | 'vibrant' | 'studio' | 'random';

export interface VariationLocks {
  color: boolean;
  metallic: boolean;
  roughness: boolean;
  emission: boolean;
  scale: boolean;
  pattern: boolean;
  finish: boolean;
}

export interface VariationOptions {
  count: number;
  seed: number;
  scope: ZoneVariationScope;
  paletteMode: VariationPaletteMode;
  glbDelivery: 'zip' | 'individual';
  randomizeColor: boolean;
  randomizeMetallic: boolean;
  randomizeRoughness: boolean;
  randomizeEmission: boolean;
  randomizeScale: boolean;
  randomizePattern: boolean;
  randomizeFinish: boolean;
  locks: VariationLocks;
}

export interface ViewportSettings {
  showGrid: boolean;
  gridStyle: GridStyle;
  showGround: boolean;
  groundShadow: boolean;
  wireframe: boolean;
  autoRotate: boolean;
  autoRotateSpeed: number;
  backgroundColor: string;
  lightingPreset: LightingPresetId;
  cameraPreset: CameraPresetId;
  cameraDistance: number;
  previewMode: PreviewMode;
}

export interface UserPreferences {
  previewResolution: 256 | 512;
  autoRotateSpeed: number;
  defaultShowGrid: boolean;
  defaultShowGround: boolean;
  aiModePreference: 'auto' | 'local';
}

export interface SavedProject {
  id: string;
  name: string;
  updatedAt: number;
  thumbnail: string;
  modelFilename: string;
  isDefaultModel: boolean;
  sampleModelId?: SampleModelId;
  modelBinary?: ArrayBuffer;
  modelFormat?: string;
  splitStrategy?: SplitStrategy;
  targetZoneCount?: number;
  surfaceAngleDeg?: number;
  materials: MaterialRecipe[];
  activeMaterialId: string;
  meshAssignments: Record<string, string>;
  zones?: ModelZone[];
  viewport: ViewportSettings;
  variations: VariationItem[];
}

export interface SavedVariationCollection {
  id: string;
  name: string;
  createdAt: number;
  baseMaterialName: string;
  items: VariationItem[];
}

export interface GeneratedTextureSet {
  resolution: number;
  albedo: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
  metallic: HTMLCanvasElement;
  normal: HTMLCanvasElement;
  ao: HTMLCanvasElement;
  height: HTMLCanvasElement;
  emissive: HTMLCanvasElement | null;
}

export type PanelTab = 'look' | 'ai' | 'areas' | 'variations';
export type SidebarTab = PanelTab;
export type AssignmentScope = 'entire-model' | 'selected-mesh' | 'selected-group';
