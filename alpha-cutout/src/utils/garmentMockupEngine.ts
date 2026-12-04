export type GarmentCategory = 'tshirt' | 'hoodie' | 'tote' | 'cap';

export type GarmentPresetKey =
  | 'tshirt:ghost'
  | 'tshirt:hanger'
  | 'tshirt:flat'
  | 'hoodie:ghost'
  | 'hoodie:hanger'
  | 'tote:ghost'
  | 'cap:ghost';

export type MockupBackdropId = 'obsidian' | 'minimalist' | 'loft' | 'gallery' | 'urban';

export interface GarmentPresetSpec {
  key: GarmentPresetKey;
  category: GarmentCategory;
  categoryLabel: string;
  sceneLabel: string;
  materialSpec: string;
  src: string;
  printCenterX: number;
  printCenterY: number;
  printWidth: number;
  printHeight: number;
  displaceStrength: number;
  preserveHanger: boolean;
  collarClipY: number;
  pocketClipY: number;
}

export interface MerchColorSwatch {
  id: string;
  label: string;
  hex: string;
  rgb: [number, number, number];
}

export interface MockupBackdropSpec {
  id: MockupBackdropId;
  label: string;
  shortLabel: string;
  src: string | null;
  isLight: boolean;
}

export interface MockupPlacement {
  scale: number; // 0.35 - 1.55
  offsetX: number; // -0.45 - 0.45
  offsetY: number; // -0.45 - 0.45
}

export const GARMENT_PRESETS: Record<GarmentPresetKey, GarmentPresetSpec> = {
  'tshirt:ghost': {
    key: 'tshirt:ghost',
    category: 'tshirt',
    categoryLabel: 'T-Shirt',
    sceneLabel: 'Ghost',
    materialSpec: '240 GSM Combed Cotton',
    src: './src/assets/images/tshirt_envato_ghost_1795180567588.jpg',
    printCenterX: 0.5,
    printCenterY: 0.63,
    printWidth: 0.365,
    printHeight: 0.365,
    displaceStrength: 0.052,
    preserveHanger: false,
    collarClipY: 0.835,
    pocketClipY: 0.0,
  },
  'tshirt:hanger': {
    key: 'tshirt:hanger',
    category: 'tshirt',
    categoryLabel: 'T-Shirt',
    sceneLabel: 'Hanger',
    materialSpec: '240 GSM Combed Cotton',
    src: './src/assets/images/tshirt_envato_hanger_1795180567169.jpg',
    printCenterX: 0.5,
    printCenterY: 0.59,
    printWidth: 0.355,
    printHeight: 0.355,
    displaceStrength: 0.058,
    preserveHanger: true,
    collarClipY: 0.765,
    pocketClipY: 0.0,
  },
  'tshirt:flat': {
    key: 'tshirt:flat',
    category: 'tshirt',
    categoryLabel: 'T-Shirt',
    sceneLabel: 'Flat',
    materialSpec: '240 GSM Combed Cotton',
    src: './src/assets/images/mockup_tshirt_base_1795097404344.jpg',
    printCenterX: 0.495,
    printCenterY: 0.62,
    printWidth: 0.36,
    printHeight: 0.36,
    displaceStrength: 0.044,
    preserveHanger: false,
    collarClipY: 0.81,
    pocketClipY: 0.0,
  },
  'hoodie:ghost': {
    key: 'hoodie:ghost',
    category: 'hoodie',
    categoryLabel: 'Hoodie',
    sceneLabel: 'Ghost',
    materialSpec: '420 GSM Brushed Fleece',
    src: './src/assets/images/hoodie_envato_ghost_1795184092429.jpg',
    printCenterX: 0.5,
    printCenterY: 0.6,
    printWidth: 0.31,
    printHeight: 0.31,
    displaceStrength: 0.056,
    preserveHanger: false,
    collarClipY: 0.755,
    pocketClipY: 0.386,
  },
  'hoodie:hanger': {
    key: 'hoodie:hanger',
    category: 'hoodie',
    categoryLabel: 'Hoodie',
    sceneLabel: 'Hanger',
    materialSpec: '420 GSM Brushed Fleece',
    src: './src/assets/images/hoodie_envato_hanger_1795184091362.jpg',
    printCenterX: 0.5,
    printCenterY: 0.585,
    printWidth: 0.305,
    printHeight: 0.305,
    displaceStrength: 0.06,
    preserveHanger: true,
    collarClipY: 0.73,
    pocketClipY: 0.385,
  },
  'tote:ghost': {
    key: 'tote:ghost',
    category: 'tote',
    categoryLabel: 'Tote',
    sceneLabel: 'Studio',
    materialSpec: '340 GSM Woven Cotton Canvas',
    src: './src/assets/images/tote_envato_ghost_1795187192706.jpg',
    printCenterX: 0.5,
    printCenterY: 0.345,
    printWidth: 0.36,
    printHeight: 0.36,
    displaceStrength: 0.052,
    preserveHanger: false,
    collarClipY: 0.98,
    pocketClipY: 0.105,
  },
  'cap:ghost': {
    key: 'cap:ghost',
    category: 'cap',
    categoryLabel: 'Cap',
    sceneLabel: 'Studio',
    materialSpec: 'Brushed 6-Panel Cotton Twill',
    src: './src/assets/images/cap_envato_ghost_1795187193189.jpg',
    printCenterX: 0.5,
    printCenterY: 0.555,
    printWidth: 0.34,
    printHeight: 0.34,
    displaceStrength: 0.042,
    preserveHanger: false,
    collarClipY: 0.96,
    pocketClipY: 0.362,
  },
};

export const GARMENT_CATEGORIES: {
  id: GarmentCategory;
  label: string;
  presets: GarmentPresetKey[];
}[] = [
  { id: 'tshirt', label: 'T-Shirt', presets: ['tshirt:ghost', 'tshirt:hanger', 'tshirt:flat'] },
  { id: 'hoodie', label: 'Hoodie', presets: ['hoodie:ghost', 'hoodie:hanger'] },
  { id: 'tote', label: 'Tote', presets: ['tote:ghost'] },
  { id: 'cap', label: 'Cap', presets: ['cap:ghost'] },
];

export const MERCH_COLOR_SWATCHES: MerchColorSwatch[] = [
  { id: 'charcoal', label: 'Jet Black', hex: '#090A0D', rgb: [9, 10, 13] },
  { id: 'obsidian', label: 'Obsidian', hex: '#161B26', rgb: [22, 27, 38] },
  { id: 'heather', label: 'Gunmetal', hex: '#46505F', rgb: [70, 80, 95] },
  { id: 'chalk', label: 'Chalk White', hex: '#E5E9EE', rgb: [229, 233, 238] },
  { id: 'navy', label: 'AssetBench Red', hex: '#B82825', rgb: [184, 40, 37] },
  { id: 'gold', label: 'Molten Gold', hex: '#C4770E', rgb: [196, 119, 14] },
  { id: 'forest', label: 'Deep Pine', hex: '#244A3D', rgb: [36, 74, 61] },
];

export const MOCKUP_BACKDROPS: MockupBackdropSpec[] = [
  { id: 'obsidian', label: 'Dark Studio', shortLabel: 'Dark', src: null, isLight: false },
  {
    id: 'minimalist',
    label: 'Minimalist Studio',
    shortLabel: 'Minimalist',
    src: './src/assets/images/bg_minimalist_studio_1795195296199.jpg',
    isLight: true,
  },
  {
    id: 'loft',
    label: 'Creative Loft',
    shortLabel: 'Loft',
    src: './src/assets/images/bg_creative_loft_1795195296133.jpg',
    isLight: false,
  },
  {
    id: 'gallery',
    label: 'Gallery Hall',
    shortLabel: 'Gallery',
    src: './src/assets/images/bg_gallery_plinth_1795195295892.jpg',
    isLight: true,
  },
  {
    id: 'urban',
    label: 'Urban Street',
    shortLabel: 'Urban',
    src: './src/assets/images/bg_urban_street_1795195296468.jpg',
    isLight: false,
  },
];

// ============================================================================
// MERCH STUDIO 3-PASS PHOTOREALISTIC WRINKLE-DISPLACED GARMENT SHADERS
// Ported directly from mockup-studio/src/three/envatoGarmentShader.ts (zero deps)
// ============================================================================

const FULLSCREEN_VERTEX_SHADER = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

// PASS 1: Multi-scale Scharr 3x3 wrinkle slope normals, cavity AO & cotton micro-weave
const WRINKLE_ANALYSIS_FRAGMENT = `
  precision highp float;
  uniform sampler2D uGarmentMap;
  varying vec2 vUv;

  float sampleLuma(vec2 uv) {
    vec3 c = texture2D(uGarmentMap, clamp(uv, 0.001, 0.999)).rgb;
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  float sampleGaussian9(vec2 uv, float r) {
    float c = sampleLuma(uv) * 4.0;
    c += (sampleLuma(uv + vec2(r, 0.0)) + sampleLuma(uv - vec2(r, 0.0)) +
          sampleLuma(uv + vec2(0.0, r)) + sampleLuma(uv - vec2(0.0, r))) * 2.0;
    float d = r * 0.7071;
    c += sampleLuma(uv + vec2(d, d)) + sampleLuma(uv + vec2(-d, d)) +
         sampleLuma(uv + vec2(d, -d)) + sampleLuma(uv + vec2(-d, -d));
    return c / 16.0;
  }

  vec2 scharrGrad(vec2 uv, float r) {
    float tl = sampleLuma(uv + vec2(-r,  r));
    float tc = sampleLuma(uv + vec2(0.0, r));
    float tr = sampleLuma(uv + vec2( r,  r));
    float ml = sampleLuma(uv + vec2(-r, 0.0));
    float mr = sampleLuma(uv + vec2( r, 0.0));
    float bl = sampleLuma(uv + vec2(-r, -r));
    float bc = sampleLuma(uv + vec2(0.0, -r));
    float br = sampleLuma(uv + vec2( r, -r));

    float gx = (3.0 * tr + 10.0 * mr + 3.0 * br) - (3.0 * tl + 10.0 * ml + 3.0 * bl);
    float gy = (3.0 * tl + 10.0 * tc + 3.0 * tr) - (3.0 * bl + 10.0 * bc + 3.0 * br);
    return vec2(gx, gy) / 16.0;
  }

  void main() {
    float rawL = sampleLuma(vUv);
    float medL = sampleGaussian9(vUv, 0.0055);
    float broadL = sampleGaussian9(vUv, 0.0185);

    float innerMask = smoothstep(0.04, 0.16, broadL);
    vec2 gradMed = scharrGrad(vUv, 0.0045);
    vec2 gradBroad = scharrGrad(vUv, 0.0145);
    vec2 foldGrad = (gradMed * 0.62 + gradBroad * 0.38) * innerMask;

    float localCurvature = (medL - broadL);
    float broadNorm = clamp(broadL / 0.68, 0.0, 1.25);
    float cavityAo = clamp(0.54 + localCurvature * 2.85 + (broadNorm - 0.65) * 0.32, 0.04, 0.98);
    float microWeave = (rawL - medL) * innerMask;

    vec2 encGrad = clamp(foldGrad * 1.45, -1.0, 1.0) * 0.5 + 0.5;
    float encMicro = clamp(microWeave * 3.2, -1.0, 1.0) * 0.5 + 0.5;
    gl_FragColor = vec4(encGrad.x, encGrad.y, cavityAo, encMicro);
  }
`;

// PASS 2: Calibrated dyed fabric + wrinkle-displaced transparency-aware DTG ink
const GARMENT_BASE_FRAGMENT = `
  precision highp float;
  uniform sampler2D uGarmentMap;
  uniform sampler2D uWrinkleMap;
  uniform float uHasWrinkleMap;
  uniform sampler2D uArtworkMap;
  uniform float uHasArtwork;
  uniform vec3 uGarmentColor; // Linear RGB
  uniform vec4 uPrintRect;    // (centerX, centerY, width, height) in 0..1 UV
  uniform float uDisplaceStrength;
  uniform float uPreserveHanger;
  uniform float uCollarClipY;
  uniform float uPocketClipY;
  uniform vec2 uLightShift;
  varying vec2 vUv;

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  vec3 toSrgb(vec3 lin) {
    return pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
  }

  void main() {
    vec3 rawPhoto = texture2D(uGarmentMap, vUv).rgb;
    float luma = dot(rawPhoto, vec3(0.299, 0.587, 0.114));

    float mask = smoothstep(0.018, 0.068, luma);
    if (mask < 0.005) discard;

    vec2 foldGrad = vec2(0.0);
    float cavityAo = clamp(luma / 0.68, 0.15, 0.95);
    float microWeave = 0.0;

    if (uHasWrinkleMap > 0.5) {
      vec4 w = texture2D(uWrinkleMap, vUv);
      foldGrad = (w.rg * 2.0 - 1.0) / 1.45;
      cavityAo = w.b;
      microWeave = (w.a * 2.0 - 1.0) / 3.2;
    }

    vec3 N = normalize(vec3(
      -foldGrad.x * 8.2 - microWeave * 0.55,
      -foldGrad.y * 8.2 - microWeave * 0.55,
      1.0
    ));

    float hangerZone = 0.0;
    if (uPreserveHanger > 0.5) {
      float yBand = smoothstep(0.80, 0.84, vUv.y);
      float xBand = 1.0 - smoothstep(0.09, 0.175, abs(vUv.x - 0.5));
      float darkWood = 1.0 - smoothstep(0.24, 0.42, luma);
      hangerZone = yBand * xBand * darkWood;
    }

    vec3 swatchSrgb = toSrgb(max(uGarmentColor, vec3(0.0001)));
    float swatchLuma = dot(swatchSrgb, vec3(0.299, 0.587, 0.114));
    float darkRichness = smoothstep(0.0, 0.15, swatchLuma);

    float normL = clamp(luma / 0.68, 0.0, 1.45);
    float shadeCurve = pow(normL, mix(1.48, 0.92, swatchLuma));
    vec3 fabricBaseLin = toLinear(swatchSrgb * shadeCurve);

    vec3 keyDir = normalize(vec3(-0.34 + uLightShift.x * 0.58, 0.36 + uLightShift.y * 0.44, 0.85));
    vec3 fillDir = normalize(vec3(0.56 - uLightShift.x * 0.24, -0.18, 0.80));

    float keyWrap = clamp((dot(N, keyDir) + 0.38) / 1.38, 0.0, 1.0);
    float fillWrap = clamp((dot(N, fillDir) + 0.55) / 1.55, 0.0, 1.0);

    float valleyAo = mix(0.68, 1.08, smoothstep(0.14, 0.82, cavityAo));
    vec3 studioDiffuse =
      vec3(1.04, 1.01, 0.97) * mix(0.82, 1.18, keyWrap) * 0.78 +
      vec3(0.88, 0.93, 1.02) * mix(0.85, 1.12, fillWrap) * 0.22;

    vec3 fabricLin = fabricBaseLin * mix(vec3(1.0), studioDiffuse, 0.42) * mix(1.0, valleyAo, 0.34);

    float weaveMod = 1.0 + microWeave * mix(0.42, 0.72, swatchLuma);
    fabricLin *= max(0.55, weaveMod);
    fabricLin += toLinear(vec3(max(0.0, microWeave) * mix(0.06, 0.16, darkRichness)));

    vec3 hangerLin = toLinear(rawPhoto * 0.84);
    fabricLin = mix(fabricLin, hangerLin, hangerZone);

    vec3 finalLin = fabricLin;

    if (uHasArtwork > 0.5) {
      vec2 printMin = uPrintRect.xy - uPrintRect.zw * 0.5;
      vec2 artUv = (vUv - printMin) / uPrintRect.zw;
      vec2 displacedUv = artUv - foldGrad * uDisplaceStrength - vec2(microWeave * 0.008);

      if (
        displacedUv.x >= 0.0 && displacedUv.x <= 1.0 &&
        displacedUv.y >= 0.0 && displacedUv.y <= 1.0
      ) {
        vec4 art = texture2D(uArtworkMap, displacedUv);
        vec3 artLin = toLinear(art.rgb);

        float edgeX = smoothstep(0.0, 0.012, displacedUv.x) * smoothstep(1.0, 0.988, displacedUv.x);
        float edgeY = smoothstep(0.0, 0.012, displacedUv.y) * smoothstep(1.0, 0.988, displacedUv.y);
        vec2 neckDelta = vec2((vUv.x - 0.5) / 0.145, (vUv.y - (uCollarClipY + 0.08)) / 0.115);
        float collarMask = smoothstep(0.88, 1.05, length(neckDelta));
        float pocketMask = uPocketClipY > 0.01
          ? smoothstep(uPocketClipY - 0.008, uPocketClipY + 0.008, vUv.y)
          : 1.0;

        float rawAlpha = clamp(art.a * edgeX * edgeY * collarMask * pocketMask * (1.0 - hangerZone), 0.0, 1.0);

        if (rawAlpha > 0.003) {
          float photoFoldL = clamp(luma / 0.66, 0.16, 1.18);
          float wrinkleMultiply = mix(0.28, 1.12, smoothstep(0.08, 0.92, photoFoldL));
          float creaseDip = mix(0.72, 1.06, smoothstep(0.16, 0.80, cavityAo));
          float combinedFoldShade = clamp(wrinkleMultiply * creaseDip, 0.22, 1.16);

          vec3 litInkLin = artLin * mix(1.0, combinedFoldShade, 0.86);
          litInkLin *= mix(vec3(1.0), studioDiffuse, 0.36);

          float inkWeaveStrength = mix(0.48, 0.18, rawAlpha);
          litInkLin *= max(0.65, 1.0 + microWeave * inkWeaveStrength);

          float fiberAlpha = clamp(rawAlpha * (1.0 + microWeave * (1.0 - rawAlpha) * 0.22), 0.0, 1.0);
          vec3 dyeFilter = mix(vec3(1.0), clamp(artLin * 1.12 + 0.16, 0.0, 1.18), fiberAlpha * 0.35);
          vec3 substrateThrough = fabricLin * dyeFilter;
          float inkCoverage = fiberAlpha * 0.965;

          finalLin = mix(substrateThrough, litInkLin, inkCoverage);
        }
      }
    }

    vec3 displaySrgb = toSrgb(finalLin / (vec3(1.0) + finalLin * 0.12));
    gl_FragColor = vec4(clamp(displaySrgb, 0.0, 1.0), mask);
  }
`;

// PASS 3: Additive photographic softbox specular, cotton grazing sheen & Molten Gold / Forge Red rim bounce
const GARMENT_LIGHTING_FRAGMENT = `
  precision highp float;
  uniform sampler2D uGarmentMap;
  uniform sampler2D uWrinkleMap;
  uniform float uHasWrinkleMap;
  uniform sampler2D uArtworkMap;
  uniform float uHasArtwork;
  uniform vec3 uGarmentColor;
  uniform vec4 uPrintRect;
  uniform float uDisplaceStrength;
  uniform float uPreserveHanger;
  uniform float uCollarClipY;
  uniform float uPocketClipY;
  uniform vec2 uLightShift;
  varying vec2 vUv;

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  void main() {
    vec3 rawPhoto = texture2D(uGarmentMap, vUv).rgb;
    float luma = dot(rawPhoto, vec3(0.299, 0.587, 0.114));

    float mask = smoothstep(0.018, 0.068, luma);
    if (mask < 0.005) discard;

    vec2 foldGrad = vec2(0.0);
    float cavityAo = clamp(luma / 0.68, 0.15, 0.95);
    float microWeave = 0.0;

    if (uHasWrinkleMap > 0.5) {
      vec4 w = texture2D(uWrinkleMap, vUv);
      foldGrad = (w.rg * 2.0 - 1.0) / 1.45;
      cavityAo = w.b;
      microWeave = (w.a * 2.0 - 1.0) / 3.2;
    }

    float hangerZone = 0.0;
    if (uPreserveHanger > 0.5) {
      float yBand = smoothstep(0.80, 0.84, vUv.y);
      float xBand = 1.0 - smoothstep(0.09, 0.175, abs(vUv.x - 0.5));
      float darkWood = 1.0 - smoothstep(0.24, 0.42, luma);
      hangerZone = yBand * xBand * darkWood;
    }

    vec3 N = normalize(vec3(
      -foldGrad.x * 8.4 - microWeave * 0.6,
      -foldGrad.y * 8.4 - microWeave * 0.6,
      1.0
    ));
    vec3 V = normalize(vec3((0.5 - vUv.x) * 0.35, (0.5 - vUv.y) * 0.35, 1.0));

    float inkAlpha = 0.0;
    float inkLuma = 0.0;
    if (uHasArtwork > 0.5) {
      vec2 printMin = uPrintRect.xy - uPrintRect.zw * 0.5;
      vec2 artUv = (vUv - printMin) / uPrintRect.zw;
      vec2 displacedUv = artUv - foldGrad * uDisplaceStrength - vec2(microWeave * 0.008);

      if (
        displacedUv.x >= 0.0 && displacedUv.x <= 1.0 &&
        displacedUv.y >= 0.0 && displacedUv.y <= 1.0
      ) {
        vec4 art = texture2D(uArtworkMap, displacedUv);
        vec3 artLin = toLinear(art.rgb);
        float edgeX = smoothstep(0.0, 0.012, displacedUv.x) * smoothstep(1.0, 0.988, displacedUv.x);
        float edgeY = smoothstep(0.0, 0.012, displacedUv.y) * smoothstep(1.0, 0.988, displacedUv.y);
        vec2 neckDelta = vec2((vUv.x - 0.5) / 0.145, (vUv.y - (uCollarClipY + 0.08)) / 0.115);
        float collarMask = smoothstep(0.88, 1.05, length(neckDelta));
        float pocketMask = uPocketClipY > 0.01
          ? smoothstep(uPocketClipY - 0.008, uPocketClipY + 0.008, vUv.y)
          : 1.0;
        inkAlpha = clamp(art.a * edgeX * edgeY * collarMask * pocketMask * (1.0 - hangerZone), 0.0, 1.0);
        inkLuma = dot(artLin, vec3(0.299, 0.587, 0.114));
      }
    }

    vec3 swatchSrgb = pow(max(uGarmentColor, vec3(0.0001)), vec3(1.0 / 2.2));
    float swatchLuma = dot(swatchSrgb, vec3(0.299, 0.587, 0.114));
    float darkRichness = smoothstep(0.0, 0.16, swatchLuma);
    float highlightHeadroom = mix(1.0, 0.42, swatchLuma);

    float crestMask = smoothstep(0.26, 0.84, cavityAo) * smoothstep(0.14, 0.72, luma);

    vec3 keyDir = normalize(vec3(-0.34 + uLightShift.x * 0.58, 0.36 + uLightShift.y * 0.44, 0.85));
    vec3 H = normalize(keyDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float NdotL = max(dot(N, keyDir), 0.0);

    float cottonSpec = pow(NdotH, 8.5) * 0.085 * mix(0.68, 1.0, darkRichness);
    float inkSatinSpec = pow(NdotH, 24.0) * 0.145 * mix(0.85, 1.15, smoothstep(0.0, 0.6, inkLuma));
    float softboxSpec = mix(cottonSpec, inkSatinSpec, inkAlpha) * crestMask * NdotL;
    vec3 softboxColor = vec3(1.0, 0.97, 0.93) * softboxSpec * highlightHeadroom;

    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float grazing = pow(1.0 - NdotV, 2.2);
    float ridgeLift = smoothstep(0.48, 0.90, cavityAo);
    float cottonSheen = (grazing * 0.65 + ridgeLift * 0.55) * mix(0.052, 0.092, darkRichness);
    cottonSheen *= mix(1.0, 0.38, inkAlpha) * highlightHeadroom;
    vec3 sheenTint = mix(vec3(0.86, 0.90, 0.97), vec3(1.0), swatchLuma);
    vec3 sheenColor = sheenTint * cottonSheen * smoothstep(0.18, 0.75, luma);

    float weaveSparkle = max(0.0, microWeave) * NdotL * crestMask * mix(0.16, 0.065, inkAlpha) * highlightHeadroom;
    vec3 weaveColor = vec3(0.95, 0.97, 1.0) * weaveSparkle;

    vec3 leftRimDir = normalize(vec3(-0.88, 0.26, 0.40));
    vec3 rightRimDir = normalize(vec3(0.88, 0.22, 0.42));

    float leftSlope = clamp(dot(N, leftRimDir) * 0.85 + 0.25, 0.0, 1.0);
    float rightSlope = clamp(dot(N, rightRimDir) * 0.85 + 0.25, 0.0, 1.0);

    float rimGold =
      smoothstep(0.42, 0.02, vUv.x) *
      leftSlope *
      smoothstep(0.16, 0.78, luma) *
      mix(0.068, 0.085, darkRichness) *
      mix(1.0, 0.68, inkAlpha);

    float rimRed =
      smoothstep(0.58, 0.98, vUv.x) *
      rightSlope *
      smoothstep(0.16, 0.78, luma) *
      mix(0.054, 0.072, darkRichness) *
      mix(1.0, 0.68, inkAlpha);

    vec3 rimColor =
      (vec3(1.0, 0.68, 0.14) * rimGold + vec3(0.94, 0.25, 0.22) * rimRed) *
      highlightHeadroom;

    vec3 totalAdd = (softboxColor + sheenColor + weaveColor + rimColor) * (1.0 - hangerZone * 0.72);
    gl_FragColor = vec4(clamp(totalAdd, 0.0, 0.65), mask);
  }
`;

const imgPromiseCache = new Map<string, Promise<HTMLImageElement>>();

export function loadStudioImage(src: string): Promise<HTMLImageElement> {
  const cached = imgPromiseCache.get(src);
  if (cached) return cached;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => {
      imgPromiseCache.delete(src);
      reject(err);
    };
    img.src = src;
  });
  imgPromiseCache.set(src, p);
  return p;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

interface BakedGarmentGpu {
  photoTex: WebGLTexture;
  wrinkleTex: WebGLTexture;
  wrinkleFbo: WebGLFramebuffer;
  image: HTMLImageElement;
}

export interface RenderGarmentOptions {
  preset: GarmentPresetSpec;
  swatch: MerchColorSwatch;
  placement: MockupPlacement;
  artworkCanvas: HTMLCanvasElement | null;
  pixelated: boolean;
  lightShift?: { x: number; y: number };
}

/**
 * Zero-dependency WebGL 3-pass photorealistic garment mockup engine matching Merch Studio.
 * Automatically falls back to 2D Canvas compositing if WebGL is unavailable.
 */
export class PhotorealGarmentRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private quadBuf: WebGLBuffer | null = null;
  private analysisProg: WebGLProgram | null = null;
  private baseProg: WebGLProgram | null = null;
  private lightProg: WebGLProgram | null = null;
  private artworkTex: WebGLTexture | null = null;
  private garmentCache = new Map<GarmentPresetKey, BakedGarmentGpu>();
  private loadingKeys = new Set<GarmentPresetKey>();
  private fallback2d = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initWebGL();
  }

  private initWebGL() {
    try {
      const gl =
        (this.canvas.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
          preserveDrawingBuffer: true,
        }) as WebGLRenderingContext | null) ||
        (this.canvas.getContext('experimental-webgl', {
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
          preserveDrawingBuffer: true,
        }) as WebGLRenderingContext | null);

      if (!gl) {
        this.fallback2d = true;
        return;
      }

      const analysisProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, WRINKLE_ANALYSIS_FRAGMENT);
      const baseProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, GARMENT_BASE_FRAGMENT);
      const lightProg = createProgram(gl, FULLSCREEN_VERTEX_SHADER, GARMENT_LIGHTING_FRAGMENT);
      if (!analysisProg || !baseProg || !lightProg) {
        this.fallback2d = true;
        return;
      }

      const quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const artworkTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, artworkTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0])
      );

      this.gl = gl;
      this.quadBuf = quadBuf;
      this.analysisProg = analysisProg;
      this.baseProg = baseProg;
      this.lightProg = lightProg;
      this.artworkTex = artworkTex;
    } catch {
      this.fallback2d = true;
    }
  }

  private bindQuad(prog: WebGLProgram) {
    const gl = this.gl!;
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  private bakeGarment(key: GarmentPresetKey, img: HTMLImageElement): BakedGarmentGpu | null {
    const gl = this.gl;
    if (!gl || !this.analysisProg) return null;

    const photoTex = gl.createTexture();
    if (!photoTex) return null;
    gl.bindTexture(gl.TEXTURE_2D, photoTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

    // Pass 1: Offscreen wrinkle analysis FBO (512x512 gives crisp Scharr gradients on all GPUs)
    const bakeSize = 512;
    const wrinkleTex = gl.createTexture();
    const wrinkleFbo = gl.createFramebuffer();
    if (!wrinkleTex || !wrinkleFbo) return null;

    gl.bindTexture(gl.TEXTURE_2D, wrinkleTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bakeSize, bakeSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, wrinkleFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wrinkleTex, 0);
    gl.viewport(0, 0, bakeSize, bakeSize);
    gl.disable(gl.BLEND);

    gl.useProgram(this.analysisProg);
    this.bindQuad(this.analysisProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, photoTex);
    gl.uniform1i(gl.getUniformLocation(this.analysisProg, 'uGarmentMap'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const baked: BakedGarmentGpu = { photoTex, wrinkleTex, wrinkleFbo, image: img };
    this.garmentCache.set(key, baked);
    return baked;
  }

  public uploadArtwork(sourceCanvas: HTMLCanvasElement | null, pixelated: boolean) {
    const gl = this.gl;
    if (!gl || !this.artworkTex || !sourceCanvas) return;
    gl.bindTexture(gl.TEXTURE_2D, this.artworkTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    const filter = pixelated ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
  }

  public async ensurePresetLoaded(preset: GarmentPresetSpec): Promise<boolean> {
    if (this.disposed) return false;
    if (this.fallback2d) {
      await loadStudioImage(preset.src);
      return !this.disposed;
    }
    if (this.garmentCache.has(preset.key)) return true;
    if (this.loadingKeys.has(preset.key)) {
      await loadStudioImage(preset.src);
      return !this.disposed && this.garmentCache.has(preset.key);
    }
    this.loadingKeys.add(preset.key);
    try {
      const img = await loadStudioImage(preset.src);
      if (this.disposed) return false;
      if (!this.garmentCache.has(preset.key)) {
        this.bakeGarment(preset.key, img);
      }
      return true;
    } finally {
      this.loadingKeys.delete(preset.key);
    }
  }

  public render(opts: RenderGarmentOptions) {
    if (this.disposed) return;
    const { preset, swatch, placement, artworkCanvas, pixelated } = opts;
    const lightShift = opts.lightShift ?? { x: 0, y: 0 };

    if (this.fallback2d || !this.gl || !this.baseProg || !this.lightProg) {
      void this.render2dFallback(opts);
      return;
    }

    const baked = this.garmentCache.get(preset.key);
    if (!baked) return;

    if (artworkCanvas) {
      this.uploadArtwork(artworkCanvas, pixelated);
    }

    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const linR = Math.pow(Math.max(0.001, swatch.rgb[0] / 255), 2.2);
    const linG = Math.pow(Math.max(0.001, swatch.rgb[1] / 255), 2.2);
    const linB = Math.pow(Math.max(0.001, swatch.rgb[2] / 255), 2.2);

    const printW = preset.printWidth * placement.scale;
    const printH = preset.printHeight * placement.scale;
    const printCx = preset.printCenterX + placement.offsetX * preset.printWidth;
    const printCy = preset.printCenterY - placement.offsetY * preset.printHeight;

    const applyUniforms = (prog: WebGLProgram) => {
      gl.useProgram(prog);
      this.bindQuad(prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, baked.photoTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'uGarmentMap'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, baked.wrinkleTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'uWrinkleMap'), 1);
      gl.uniform1f(gl.getUniformLocation(prog, 'uHasWrinkleMap'), 1.0);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.artworkTex);
      gl.uniform1i(gl.getUniformLocation(prog, 'uArtworkMap'), 2);
      gl.uniform1f(gl.getUniformLocation(prog, 'uHasArtwork'), artworkCanvas ? 1.0 : 0.0);

      gl.uniform3f(gl.getUniformLocation(prog, 'uGarmentColor'), linR, linG, linB);
      gl.uniform4f(gl.getUniformLocation(prog, 'uPrintRect'), printCx, printCy, printW, printH);
      gl.uniform1f(gl.getUniformLocation(prog, 'uDisplaceStrength'), preset.displaceStrength);
      gl.uniform1f(gl.getUniformLocation(prog, 'uPreserveHanger'), preset.preserveHanger ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(prog, 'uCollarClipY'), preset.collarClipY);
      gl.uniform1f(gl.getUniformLocation(prog, 'uPocketClipY'), preset.pocketClipY);
      gl.uniform2f(gl.getUniformLocation(prog, 'uLightShift'), lightShift.x, lightShift.y);
    };

    // Pass 2: Base dyed fabric + wrinkle-displaced ink
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    applyUniforms(this.baseProg);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 3: Additive photographic specular, cotton sheen & AssetBench rim bounce
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
    applyUniforms(this.lightProg);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private async render2dFallback(opts: RenderGarmentOptions) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    try {
      const img = await loadStudioImage(opts.preset.src);
      if (this.disposed) return;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Draw photo & knock out pitch-black background + apply swatch tint
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const tctx = tmp.getContext('2d', { willReadFrequently: true })!;
      tctx.drawImage(img, 0, 0, w, h);
      const id = tctx.getImageData(0, 0, w, h);
      const d = id.data;
      const [tr, tg, tb] = opts.swatch.rgb;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum < 14) {
          d[i + 3] = 0;
          continue;
        }
        const a = Math.min(255, Math.round(((lum - 14) / 22) * 255));
        const norm = Math.max(0.08, Math.min(1.32, lum / 176));
        d[i] = Math.min(255, Math.round(tr * norm));
        d[i + 1] = Math.min(255, Math.round(tg * norm));
        d[i + 2] = Math.min(255, Math.round(tb * norm));
        d[i + 3] = a;
      }
      tctx.putImageData(id, 0, 0);
      ctx.drawImage(tmp, 0, 0);

      if (opts.artworkCanvas) {
        const pw = opts.preset.printWidth * opts.placement.scale * w;
        const ph = opts.preset.printHeight * opts.placement.scale * h;
        const cx = (opts.preset.printCenterX + opts.placement.offsetX * opts.preset.printWidth) * w;
        const cy = (1 - opts.preset.printCenterY + opts.placement.offsetY * opts.preset.printHeight) * h;
        ctx.save();
        ctx.imageSmoothingEnabled = !opts.pixelated;
        ctx.drawImage(opts.artworkCanvas, cx - pw / 2, cy - ph / 2, pw, ph);
        ctx.restore();
      }
    } catch {
      // Ignore load error
    }
  }

  public async exportCompositeBlob(backdrop: MockupBackdropSpec): Promise<Blob | null> {
    const out = document.createElement('canvas');
    const size = 1024;
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    if (backdrop.src) {
      try {
        const bgImg = await loadStudioImage(backdrop.src);
        const scale = Math.max(size / bgImg.naturalWidth, size / bgImg.naturalHeight);
        const dw = bgImg.naturalWidth * scale;
        const dh = bgImg.naturalHeight * scale;
        ctx.drawImage(bgImg, (size - dw) / 2, (size - dh) / 2, dw, dh);
      } catch {
        ctx.fillStyle = '#070A12';
        ctx.fillRect(0, 0, size, size);
      }
    } else {
      const grad = ctx.createRadialGradient(size * 0.5, size * 0.42, size * 0.06, size * 0.5, size * 0.5, size * 0.72);
      grad.addColorStop(0, '#161E2E');
      grad.addColorStop(0.55, '#0A0E18');
      grad.addColorStop(1, '#060910');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Subtle AssetBench dual studio glow behind garment
      const warm = ctx.createRadialGradient(size * 0.3, size * 0.34, 12, size * 0.3, size * 0.34, size * 0.44);
      warm.addColorStop(0, 'rgba(229, 169, 60, 0.16)');
      warm.addColorStop(1, 'rgba(229, 169, 60, 0)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, size, size);

      const coral = ctx.createRadialGradient(size * 0.72, size * 0.68, 12, size * 0.72, size * 0.68, size * 0.42);
      coral.addColorStop(0, 'rgba(244, 77, 77, 0.14)');
      coral.addColorStop(1, 'rgba(244, 77, 77, 0)');
      ctx.fillStyle = coral;
      ctx.fillRect(0, 0, size, size);
    }

    // Grounded soft studio shadow + garment layer
    ctx.save();
    ctx.shadowColor = backdrop.isLight ? 'rgba(15, 23, 42, 0.36)' : 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 22;
    const pad = 40;
    ctx.drawImage(this.canvas, pad, pad, size - pad * 2, size - pad * 2);
    ctx.restore();

    return new Promise((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'));
  }

  public dispose() {
    this.disposed = true;
    const gl = this.gl;
    if (!gl) return;
    for (const baked of this.garmentCache.values()) {
      gl.deleteTexture(baked.photoTex);
      gl.deleteTexture(baked.wrinkleTex);
      gl.deleteFramebuffer(baked.wrinkleFbo);
    }
    this.garmentCache.clear();
    if (this.artworkTex) gl.deleteTexture(this.artworkTex);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    if (this.analysisProg) gl.deleteProgram(this.analysisProg);
    if (this.baseProg) gl.deleteProgram(this.baseProg);
    if (this.lightProg) gl.deleteProgram(this.lightProg);
    this.gl = null;
  }
}
