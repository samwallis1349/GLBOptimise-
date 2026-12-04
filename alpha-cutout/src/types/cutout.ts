export interface KeyColor {
  id: string;
  r: number;
  g: number;
  b: number;
  hex: string;
  seedX?: number;
  seedY?: number;
}

export type RemovalMode = 'auto-corners' | 'contiguous' | 'global' | 'chroma-matte';

export type SliceMode = 'auto-islands' | 'grid' | 'single';

export type StageTool = 'eyedropper' | 'erase' | 'restore' | 'pan';

export type ViewMode = 'result' | 'split' | 'original' | 'alpha' | 'fringe';

export type BackdropMode =
  | 'checker-light'
  | 'checker-dark'
  | 'white'
  | 'black'
  | 'heather'
  | 'chroma';

export type WorkspaceTab = 'cutout' | 'frames' | 'animate' | 'export';

export type GarmentPreviewTone =
  | 'charcoal'
  | 'obsidian'
  | 'heather'
  | 'chalk'
  | 'navy'
  | 'gold'
  | 'forest';

export interface CutoutSettings {
  mode: RemovalMode;
  keyColors: KeyColor[];
  tolerance: number; // 0 - 160
  softness: number; // 0 - 50
  choke: number; // -3 to +3 px
  decontaminate: number; // 0 - 100 %
  invertMask: boolean;
  alphaCutoff: number; // 0 - 40 (clips near-zero stray alpha dust)
}

export interface GridSettings {
  cols: number;
  rows: number;
  marginX: number;
  marginY: number;
  spacingX: number;
  spacingY: number;
  trimCells: boolean;
  skipEmpty: boolean;
}

export interface AutoSliceSettings {
  minArea: number; // minimum opaque pixels to count as a sprite
  mergeGap: number; // merge bounding boxes within this pixel gap
  padding: number; // extra transparent padding around detected box
  alphaThreshold: number; // 1 - 128
}

export interface SpriteFrame {
  id: string;
  index: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pixelCount: number;
  included: boolean;
}

export interface ExportOptions {
  prefix: string;
  normalizeUniformSize: boolean;
  padSize: number;
  includeSheetInZip: boolean;
  includeAtlasInZip: boolean;
  packColumns: number;
  packSpacing: number;
}

export interface LoadedAsset {
  id: string;
  name: string;
  width: number;
  height: number;
  sourceCanvas: HTMLCanvasElement;
  sourceImageData: ImageData;
  isPixelArt: boolean;
}

export interface ProcessStats {
  totalPixels: number;
  transparentPixels: number;
  opaquePixels: number;
  semiTransparentPixels: number;
  transparentRatio: number;
  processTimeMs: number;
}

export interface SamplePresetMeta {
  id: string;
  name: string;
  subtitle: string;
  isPixelArt: boolean;
  recommendedSliceMode: SliceMode;
  recommendedCols?: number;
  recommendedRows?: number;
  recommendedMergeGap?: number;
}
