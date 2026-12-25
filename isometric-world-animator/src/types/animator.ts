export type EffectCategory = 'environment' | 'lighting' | 'atmosphere' | 'world';

export type EffectId =
  // ENVIRONMENT (10)
  | 'water-animation'
  | 'waterfalls'
  | 'river-flow'
  | 'smoke'
  | 'steam'
  | 'fire'
  | 'wind'
  | 'trees-foliage'
  | 'grass-movement'
  | 'leaves'
  // LIGHTING (7)
  | 'window-lights'
  | 'lanterns'
  | 'torches'
  | 'street-lights'
  | 'flickering-lights'
  | 'magical-glow'
  | 'light-rays'
  // ATMOSPHERE (9)
  | 'stars'
  | 'shooting-stars'
  | 'clouds'
  | 'fog'
  | 'mist'
  | 'rain'
  | 'snow'
  | 'dust'
  | 'fireflies'
  // WORLD (5)
  | 'day-night-cycle'
  | 'sunset-transition'
  | 'background-changer'
  | 'sky-replacement'
  | 'global-color-grading';

export type DepthLayer = 'behind' | 'mid' | 'front';

export type TimeOfDayStage = 'morning' | 'day' | 'sunset' | 'night';

export type SemanticCategory =
  | 'water'
  | 'waterfall'
  | 'trees'
  | 'buildings'
  | 'windows'
  | 'lanterns'
  | 'chimneys'
  | 'sky'
  | 'ground'
  | 'roads'
  | 'vegetation';

export type MaskChannelKey =
  | 'water'
  | 'waterfall'
  | 'river'
  | 'smoke'
  | 'steam'
  | 'fire'
  | 'foliage'
  | 'grass'
  | 'windows'
  | 'lanterns'
  | 'torches'
  | 'streetLights'
  | 'magic'
  | 'sky'
  | 'buildings'
  | 'custom';

export interface EffectParamOption {
  label: string;
  value: string;
}

export interface EffectParamDef {
  key: string;
  label: string;
  type: 'slider' | 'angle' | 'color' | 'select' | 'toggle';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: EffectParamOption[];
  defaultValue: number | string | boolean;
}

export interface EffectDefinition {
  id: EffectId;
  name: string;
  category: EffectCategory;
  shortDesc: string;
  defaultMaskChannel: MaskChannelKey;
  usesMask: boolean;
  supportsDepthLayer: boolean;
  defaultDepthLayer: DepthLayer;
  params: EffectParamDef[];
}

export interface EffectInstance {
  id: EffectId;
  enabled: boolean;
  maskId: string;
  depthLayer: DepthLayer;
  startTime: number; // normalized 0..1 of loop duration
  endTime: number;   // normalized 0..1 of loop duration
  syncWithLoop: boolean;
  params: Record<string, number | string | boolean>;
}

export interface MaskLayer {
  id: string;
  name: string;
  channel: MaskChannelKey;
  color: string;
  visible: boolean;
  opacity: number;
  aiGenerated?: boolean;
  bounds?: { x: number; y: number; w: number; h: number } | null;
}

export interface DayNightSettings {
  stage: TimeOfDayStage;
  timeOfDay: number; // 0..24 hours (6=morning, 12=day, 18.5=sunset, 23=night)
  autoCycle: boolean;
  transitionDuration: number; // seconds
  globalLightingStrength: number; // 0..1
  skyTransition: boolean;
  windowLightsAutoOn: boolean;
  streetLampsAutoOn: boolean;
  starsAtNight: boolean;
  moonAndClouds: boolean;
  atmosphericFog: number; // 0..1
  nightRelight?: boolean; // Habitat #night-relight punch-through on ground under lights
  lightBloom?: number; // 0..1 soft Gaussian bloom strength above night tint
  pairedGlowIntensity?: number; // 0..2 intensity multiplier for paired Lit-Unlit difference glow
  brightness?: number; // -0.5..0.5 global image brightness offset
  contrast?: number; // -0.5..0.5 global image contrast adjustment
}

export interface TimelineState {
  playing: boolean;
  currentTime: number; // seconds 0..duration
  duration: 4 | 6 | 8 | 12 | 24;
  fps: 12 | 24 | 30;
  seamlessLoop: boolean;
  loopCrossfade: number; // 0 = off, 0.15..0.40 = fraction of loop duration blending end frames into start frames
  syncAllEffects: boolean;
  lightScheduleSeed: number;
}

export type ViewportTool = 'smart' | 'patch' | 'paint' | 'erase' | 'pan' | 'region';

export type PreviewQuality = 'draft' | 'high';

export type PatchKind =
  | 'fire'
  | 'torch'
  | 'lantern'
  | 'window'
  | 'magic'
  | 'smoke'
  | 'steam'
  | 'water'
  | 'waterfall'
  | 'wind';

export interface EffectPatch {
  id: string;
  kind: PatchKind;
  label: string;
  u: number;       // normalized 0..1 X
  v: number;       // normalized 0..1 Y
  radius: number;  // normalized 0.015..0.22
  softness: number;// 0.1..0.95
  color?: string;
  aiSuggested?: boolean;
}

export type ViewportMode = 'edit' | 'preview';

export type SpriteMotionMode = 'none' | 'bob' | 'patrol' | 'circle' | 'path';
export type SpritePathLoop = 'ping-pong' | 'loop';

export interface SpriteWaypoint {
  u: number;
  v: number;
}

export interface IsometricObject {
  id: string;
  name: string;
  url: string;
  naturalWidth: number;
  naturalHeight: number;
  u: number;               // normalized center X (0..1)
  v: number;               // normalized center Y (0..1)
  scale: number;           // normalized width fraction of map width (0.04..0.85)
  pitchCorrection: number; // vertical projection scale multiplier (0.6..1.5)
  rotationDeg: number;     // fine rotation adjustment (-15..15)
  flipX: boolean;
  opacity: number;         // 0.1..1
  depthLayer: DepthLayer;
  visible: boolean;
  removeSolidBg: boolean;
  hasAlpha: boolean;
  detectedAngleDeg: number;
  angleConfidence: number;
  // Animated .gif sprite & walking path properties
  isAnimatedGif?: boolean;
  frameCount?: number;
  frameRateScale?: number;     // 0.25..3.0 playback multiplier for walk frames
  motionMode?: SpriteMotionMode;
  motionSpeed?: number;        // 0.2..3.0 movement speed multiplier
  motionRadius?: number;       // 0.03..0.35 patrol distance / circle radius
  pathPoints?: SpriteWaypoint[];
  pathLoop?: SpritePathLoop;
  autoFlipDirection?: boolean;
  facingLeftByDefault?: boolean;
}

export interface HoverTargetInfo {
  u: number;
  v: number;
  detectedKind: PatchKind | 'sky' | 'ground';
  label: string;
  actionHint: string;
  sampledHex: string;
}

export interface BrushSettings {
  size: number;     // px in map-mask space (4..120)
  softness: number; // 0..1
  strength: number; // 0.1..1
}

export interface DetectedRegion {
  id: string;
  category: SemanticCategory;
  label: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  confidence: number;
  polygon?: number[][];
  sampledHex?: string;
}

export interface MapAnalysisResult {
  source: 'gemini' | 'local';
  summary: string;
  recommendedPreset: string;
  suggestedTimeOfDay: TimeOfDayStage;
  regions: DetectedRegion[];
}

export interface PresetConfig {
  id: string;
  name: string;
  subtitle: string;
  accentHex: string;
  dayNight: Partial<DayNightSettings>;
  effects: Partial<Record<EffectId, { enabled: boolean; params?: Record<string, number | string | boolean>; depthLayer?: DepthLayer }>>;
}

export type ExportFormat =
  | 'webp'
  | 'gif'
  | 'webm'
  | 'mp4'
  | 'png-sequence'
  | 'sprite-sheet'
  | 'game-package';

export interface BakeSettings {
  format: ExportFormat;
  fps: 12 | 24 | 30;
  scale: 1 | 2 | 4;
  quality: 'draft' | 'balanced' | 'production';
  includeFramesInZip: boolean;
  includeSpriteSheetInZip: boolean;
  includeSettingsJson: boolean;
}

export interface SampleMapInfo {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  defaultPresetId: string;
}
