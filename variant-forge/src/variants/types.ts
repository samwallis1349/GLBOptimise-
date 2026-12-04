import type * as THREE from 'three';

export interface ColorSwatch {
  id: string;
  hex: string;
  name: string;
  source: 'initial' | 'texture' | 'custom';
  sourceLabel: string;
  enabled: boolean;
}

export interface ImportedTexture {
  id: string;
  name: string;
  dataUrl: string;
  texture: THREE.Texture;
  extractedHexes: string[];
  enabled: boolean;
}

export interface DetectedPart {
  id: string;
  name: string;
  meshUuid: string;
  materialIndex: number | null;
  triangleCount: number;
  initialHex: string;
  initialColorName: string;
  hasInitialMap: boolean;
  roughness: number;
  metalness: number;
  locked: boolean;
  /** Optional pinned hex when locked or overridden */
  customHex?: string;
  /** Optional pinned texture ID kept across all batch colour variations for this part */
  pinnedTextureId?: string | null;
  /** Re-Texturer per-element material finish override (0.05..1.0) */
  customRoughness?: number;
  /** Re-Texturer per-element texture UV repeat scale (1..6) */
  textureScale?: number;
  /**
   * Non-destructive triangle mask on an unsplit mesh.
   * When present, recolouring paints ONLY these triangles into the mesh's texture/vertex colors
   * without ever splitting the GLB geometry.
   */
  triangleIndices?: number[];
  isSurfaceRegion?: boolean;
}

export interface PartAssignment {
  partId: string;
  partName: string;
  hex: string;
  colorName: string;
  textureId: string | null;
  textureName: string | null;
  locked: boolean;
}

export interface ModelVariation {
  id: string;
  index: number;
  label: string;
  slug: string;
  summary: string;
  assignments: Record<string, PartAssignment>;
  thumbnailUrl?: string;
}

export type VariationStrategy = 'balanced' | 'accent-focus' | 'full-shuffle';

export type ViewportToolMode = 'orbit' | 'select-grow' | 'brush-add' | 'brush-erase';

export interface SurfaceSelectionParams {
  /** Perceptual RGB tolerance (5..85) */
  colorTolerance: number;
  /** Dihedral normal/curvature crease threshold in degrees (8..80) */
  normalAngleDeg: number;
  /** World-space 3D brush radius for Add/Erase refinement (0.04..0.55) */
  brushRadius: number;
  /** Stop growth across material slot boundaries */
  respectMaterial: boolean;
}

export interface ActiveSurfaceSelection {
  meshUuid: string;
  meshName: string;
  seedTriIndex: number | null;
  seedWorldPoint: [number, number, number] | null;
  triangles: Set<number>;
  seedHex: string;
  avgHex: string;
  ambiguityScore: number;
  ambiguityReason: string | null;
  aiApplied: boolean;
  aiHintLabel: string | null;
  /** Optional existing region part ID when re-editing a saved region mask */
  editingPartId?: string | null;
}

export interface ExportFormats {
  multiVariantGlb: boolean;
  glb: boolean;
  gltf: boolean;
  objMtl: boolean;
  pngPreviews: boolean;
}

export interface ExportProgress {
  current: number;
  total: number;
  label: string;
}
