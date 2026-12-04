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
  // Optional RCAS pre-sharpen before vectorization
  preSharpen: 0,
  // Image Sharpener & AMD FSR 1.0 Super-Resolution Upscaler mode
  enhanceMode: false,
  upscaleFactor: 2, // 1 | 2 | 3 | 4
  sharpenStrength: 65, // 0..100 (AMD RCAS)
  clarityStrength: 25, // 0..100
  denoiseStrength: 15, // 0..100
};

export const PRESETS = [
  {
    id: 'upscale-sharpen',
    name: 'Upscale & Sharpen',
    description: 'AMD FSR 1.0 Edge-Adaptive Super-Resolution (2×–4×) + RCAS Contrast-Adaptive Image Sharpener — 100% browser-local.',
    settings: {
      enhanceMode: true,
      upscaleFactor: 2,
      sharpenStrength: 65,
      clarityStrength: 25,
      denoiseStrength: 15,
    },
  },
  {
    id: 'clean-illustration',
    name: 'Clean Illustration',
    description: 'Balanced shading, crisp outlines and smooth editable vector shapes.',
    settings: {
      colorCount: 8,
      shadeMerging: 24,
      colorSensitivity: 68,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 52,
      detailPreservation: 60,
      edgeAccuracy: 74,
      noiseRemoval: 42,
      minShapeSize: 22,
      pathSimplification: 32,
      strokeBleed: 0.35,
    },
  },
  {
    id: 'faithful-vector',
    name: 'Faithful Vector',
    description: 'High colour fidelity and fine curves for complex digital art.',
    settings: {
      colorCount: 24,
      shadeMerging: 12,
      colorSensitivity: 76,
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
    id: 'flat-colour',
    name: 'Flat Colour',
    description: 'Flattens gradients into bold, vivid graphic colour blocks.',
    settings: {
      colorCount: 6,
      shadeMerging: 34,
      colorSensitivity: 72,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: false,
      preserveHighlights: true,
      pathSmoothing: 62,
      detailPreservation: 42,
      edgeAccuracy: 72,
      noiseRemoval: 66,
      minShapeSize: 44,
      pathSimplification: 46,
      strokeBleed: 0.4,
    },
  },
  {
    id: 'bold-cartoon',
    name: 'Bold Cartoon',
    description: 'Strong ink outlines with punchy cel-shaded colour zones.',
    settings: {
      colorCount: 10,
      shadeMerging: 30,
      colorSensitivity: 72,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: true,
      preserveHighlights: true,
      pathSmoothing: 56,
      detailPreservation: 56,
      edgeAccuracy: 78,
      noiseRemoval: 48,
      minShapeSize: 28,
      pathSimplification: 36,
      strokeBleed: 0.35,
    },
  },
  {
    id: 'logo-simplification',
    name: 'Logo Simplification',
    description: 'Ultra-clean bold block colours and simplified geometric curves for logos & posters.',
    settings: {
      colorCount: 4,
      shadeMerging: 28,
      colorSensitivity: 78,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: false,
      preserveHighlights: true,
      pathSmoothing: 64,
      detailPreservation: 36,
      edgeAccuracy: 84,
      noiseRemoval: 74,
      minShapeSize: 64,
      pathSimplification: 52,
      strokeBleed: 0.3,
    },
  },
  {
    id: 'screen-printing',
    name: 'Screen Printing',
    description: 'Vibrant spot-colour separation with clean traps and zero tiny specks.',
    settings: {
      colorCount: 5,
      shadeMerging: 32,
      colorSensitivity: 76,
      autoPalette: false,
      preserveOutlines: true,
      preserveShadows: false,
      preserveHighlights: true,
      pathSmoothing: 58,
      detailPreservation: 40,
      edgeAccuracy: 74,
      noiseRemoval: 68,
      minShapeSize: 54,
      pathSimplification: 48,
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
  return PRESETS.find((p) => p.id === id) || PRESETS.find((p) => p.id === 'clean-illustration') || PRESETS[0];
}

export function applyPreset(currentSettings, presetId) {
  const preset = getPresetById(presetId);
  return {
    ...currentSettings,
    enhanceMode: false,
    ...preset.settings,
    presetId: preset.id,
  };
}

