export type ProductId = 'tshirt' | 'hoodie' | 'cap' | 'tote' | 'mug' | 'phonecase' | 'poster';

export interface DesignAsset {
  id: string;
  name: string;
  src: string;
  dimensions: string;
  collection: string;
  isUploaded?: boolean;
  /** Default cutout mode for solid-background graphics vs native transparent PNGs */
  preferCutout?: boolean;
  /** Optional thumbnail backdrop contrast for dark-text transparent brand marks */
  thumbBg?: 'light' | 'dark';
  /** The image as uploaded, kept after Remove background so it can be undone (3 Dec 2026). */
  originalSrc?: string;
  /** How hard the background was removed (1 = normal, 2 = stronger); unset = not removed. */
  bgRemoved?: number;
}

export interface PrintZone {
  /** Normalized center X (0..1) on the 1:1 base mockup */
  cx: number;
  /** Normalized center Y (0..1) on the 1:1 base mockup */
  cy: number;
  /** Normalized print width (0..1) */
  width: number;
  /** Normalized print height (0..1) */
  height: number;
  /** Apply cylindrical mug curvature & gloss highlight */
  cylindrical?: boolean;
  /** Soft corner radius ratio for full-frame badges */
  borderRadiusRatio?: number;
}

export interface ProductSpec {
  id: ProductId;
  shortName: string;
  displayName: string;
  price: number;
  addonPrice: number;
  stripeBuyUrl: string;
  baseImage: string;
  /** Whether the source studio mockup was generated on pure black or pure white background */
  sourceBg: 'black' | 'white';
  sizes: string[];
  defaultSize: string;
  sizeLabel: string;
  skuPrefix: string;
  providerSkuMap: Record<string, string>;
  materialSpec: string;
  printAreaSpec: string;
  printZone: PrintZone;
  /** Optional normalized exclusion rect (e.g. phone camera bump) kept untinted */
  cameraMask?: {
    x: number;
    y: number;
    w: number;
    h: number;
    r: number;
  };
}

export interface ColorSwatch {
  id: string;
  name: string;
  hex: string;
  /** Target RGB multiplier/tint for photorealistic garment/product shading */
  tintRgb: [number, number, number];
  /** Slight brightness compensation for very dark vs bright colors */
  luminanceBoost: number;
  /** Contrast tuning so fabric folds stay crisp */
  contrast: number;
}

export interface PlacementConfig {
  scale: number; // 0.6 to 1.35
  offsetX: number; // -0.24 to 0.24 (fraction of print zone)
  offsetY: number; // -0.24 to 0.24 (fraction of print zone)
  cutout: boolean; // Auto remove solid background edges
}

export interface PodProvider {
  id: string;
  name: string;
  hub: string;
  turnaround: string;
  wholesaleUnitCost: number;
}

export interface AiPodListing {
  title: string;
  description: string;
  bulletPoints: string[];
  seoTags: string[];
  suggestedRetailGbp: number;
  printReadiness: {
    status: 'optimal' | 'caution';
    contrastLevel: 'High' | 'Medium' | 'Low';
    note: string;
    recommendedSwatchId: string;
    recommendedSwatchName: string;
  };
}
