/**
 * VectorForge conversion presets.
 * Every preset maps to real parameters consumed by the colour quantizer,
 * shade merger, segmentation engine, contour extractor, and path optimizer.
 */

export const DEFAULT_SETTINGS = {
  presetId: 'clean-illustration',
  // Colour controls
  colorCount: 8,
  shadeMerging: 28,
  colorSensitivity: 55,
  autoPalette: false,
  preserveOutlines: true,
  preserveShadows: true,
  preserveHighlights: true,
  // Detail controls
  pathSmoothing: 45,
  detailPreservation: 60,
  edgeAccuracy: 70,
  noiseRemoval: 35,
  minShapeSize: 18,
  pathSimplification: 32,
  // Background controls
  backgroundMode: 'transparent', // 'transparent' | 'keep' | 'remove-white' | 'custom'
  backgroundColor: '#10100E',
  removeBackgroundThreshold: 24,
  // Rendering seam control
  strokeBleed: 0.35,
};

export const PRESETS = [
  {
    id: 'faithful-vector',
    name: 'Faithful Vector',
    description: 'High colour fidelity and fine curves for complex digital art.',
    settings: {
      colorCount: 24,
      shadeMerging: 12,
      colorSensitivity: 72,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 35,
      detailPreservation: 82,
      edgeAccuracy: 85,
      noiseRemoval: 18,
      minShapeSize: 8,
      pathSimplification: 18,
      strokeBleed: 0.3,
    },
  },
  {
    id: 'clean-illustration',
    name: 'Clean Illustration',
    description: 'Balanced shading, crisp outlines and smooth editable vector shapes.',
    settings: {
      colorCount: 8,
      shadeMerging: 28,
      colorSensitivity: 55,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 48,
      detailPreservation: 62,
      edgeAccuracy: 72,
      noiseRemoval: 36,
      minShapeSize: 18,
      pathSimplification: 30,
      strokeBleed: 0.35,
    },
  },
  {
    id: 'flat-colour',
    name: 'Flat Colour',
    description: 'Flattens gradients into bold, uniform colour blocks.',
    settings: {
      colorCount: 6,
      shadeMerging: 52,
      colorSensitivity: 42,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: false,
      preserveHighlights: false,
      pathSmoothing: 55,
      detailPreservation: 48,
      edgeAccuracy: 65,
      noiseRemoval: 50,
      minShapeSize: 28,
      pathSimplification: 42,
      strokeBleed: 0.4,
    },
  },
  {
    id: 'bold-cartoon',
    name: 'Bold Cartoon',
    description: 'Strong ink outlines with punchy cel-shaded colour zones.',
    settings: {
      colorCount: 10,
      shadeMerging: 38,
      colorSensitivity: 60,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 52,
      detailPreservation: 58,
      edgeAccuracy: 78,
      noiseRemoval: 42,
      minShapeSize: 22,
      pathSimplification: 34,
      strokeBleed: 0.35,
    },
  },
  {
    id: 'logo-simplification',
    name: 'Logo Simplification',
    description: 'Ultra-clean geometric curves and minimal spot colours for logos.',
    settings: {
      colorCount: 4,
      shadeMerging: 60,
      colorSensitivity: 45,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: false,
      preserveHighlights: false,
      pathSmoothing: 42,
      detailPreservation: 45,
      edgeAccuracy: 88,
      noiseRemoval: 60,
      minShapeSize: 32,
      pathSimplification: 48,
      strokeBleed: 0.25,
    },
  },
  {
    id: 'screen-printing',
    name: 'Screen Printing',
    description: 'Spot-colour separation with clean traps and zero tiny specks.',
    settings: {
      colorCount: 5,
      shadeMerging: 58,
      colorSensitivity: 50,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: false,
      pathSmoothing: 50,
      detailPreservation: 45,
      edgeAccuracy: 70,
      noiseRemoval: 55,
      minShapeSize: 40,
      pathSimplification: 45,
      strokeBleed: 0.45,
    },
  },
  {
    id: 'detailed-illustration',
    name: 'Detailed Illustration',
    description: 'Rich multi-tone shading and fine highlight preservation.',
    settings: {
      colorCount: 16,
      shadeMerging: 18,
      colorSensitivity: 68,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 40,
      detailPreservation: 76,
      edgeAccuracy: 80,
      noiseRemoval: 24,
      minShapeSize: 12,
      pathSimplification: 22,
      strokeBleed: 0.3,
    },
  },
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[1];
}

export function applyPreset(currentSettings, presetId) {
  const preset = getPresetById(presetId);
  return {
    ...currentSettings,
    ...preset.settings,
    presetId: preset.id,
  };
}

