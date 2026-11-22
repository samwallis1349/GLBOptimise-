import * as THREE from 'three';

export type TShirtPhotoStyle = 'ghost' | 'hanger' | 'flat';
export type HoodiePhotoStyle = 'ghost' | 'hanger';
export type SinglePhotoStyle = 'ghost';
export type EnvatoPhotoPresetKey =
  | `tshirt:${TShirtPhotoStyle}`
  | `hoodie:${HoodiePhotoStyle}`
  | `cap:${SinglePhotoStyle}`
  | `tote:${SinglePhotoStyle}`;

export interface EnvatoStylePreset {
  key: EnvatoPhotoPresetKey;
  label: string;
  src: string;
  /** Normalized chest print center & base size (x, y from bottom-left UV space 0..1) */
  printCenterX: number;
  printCenterY: number;
  printWidth: number;
  printHeight: number;
  /** Pixel displacement strength into real photographic fabric folds */
  displaceStrength: number;
  /** True on hanger scene so matte black wood hanger stays neutral charcoal */
  preserveHanger: boolean;
  /** Smart-object collar cutout Y threshold so prints clip cleanly beneath the neckline */
  collarClipY: number;
  /** Optional lower seam clip Y (e.g. hoodie kangaroo pocket / cap brim / tote bottom; 0 = disabled) */
  pocketClipY: number;
}

export const GARMENT_ENVATO_PRESETS: Record<EnvatoPhotoPresetKey, EnvatoStylePreset> = {
  'tshirt:ghost': {
    key: 'tshirt:ghost',
    label: 'Ghost',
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
    label: 'Hanger',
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
    label: 'Flat',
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
    label: 'Ghost',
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
    label: 'Hanger',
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
  'cap:ghost': {
    key: 'cap:ghost',
    label: 'Studio',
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
  'tote:ghost': {
    key: 'tote:ghost',
    label: 'Studio',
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
};

// ============================================================================
// PASS 1: OFFSCREEN MULTI-SCALE WRINKLE NORMAL, CAVITY AO & WEAVE PRE-PASS
// Baked once per studio garment photo into a WebGLRenderTarget:
//   R, G = Multi-scale Scharr wrinkle slope normals (encoded [-1..1] -> [0..1])
//   B    = Crease cavity ambient occlusion & ridge curvature [0..1]
//   A    = High-frequency cotton jersey micro-weave & seam relief [0..1]
// ============================================================================

const WRINKLE_ANALYSIS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const WRINKLE_ANALYSIS_FRAGMENT_SHADER = /* glsl */ `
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

  // Rotationally symmetric Scharr 3x3 gradient operator for crisp wrinkle normals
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

    // Combine medium fabric creases with broad drape slopes (silhouette edges damped cleanly)
    float innerMask = smoothstep(0.04, 0.16, broadL);
    vec2 gradMed = scharrGrad(vUv, 0.0045);
    vec2 gradBroad = scharrGrad(vUv, 0.0145);
    vec2 foldGrad = (gradMed * 0.62 + gradBroad * 0.38) * innerMask;

    // Difference-of-Gaussians wrinkle curvature: valleys < 0, raised ridges > 0
    float localCurvature = (medL - broadL);
    float broadNorm = clamp(broadL / 0.68, 0.0, 1.25);
    float cavityAo = clamp(0.54 + localCurvature * 2.85 + (broadNorm - 0.65) * 0.32, 0.04, 0.98);

    // High-frequency cotton jersey weave & double-needle stitch relief
    float microWeave = (rawL - medL) * innerMask;

    vec2 encGrad = clamp(foldGrad * 1.45, -1.0, 1.0) * 0.5 + 0.5;
    float encMicro = clamp(microWeave * 3.2, -1.0, 1.0) * 0.5 + 0.5;

    gl_FragColor = vec4(encGrad.x, encGrad.y, cavityAo, encMicro);
  }
`;

// ============================================================================
// SHARED DISPLACED 3D-RELIEF VERTEX SHADER (PASS 2 & PASS 3 SHARE EXACT DEPTH)
// ============================================================================

export const ENVATO_GARMENT_VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uGarmentMap;
  uniform float uReliefDepth;
  varying vec2 vUv;
  varying float vHeight;
  varying vec3 vViewPos;

  float sampleLuma(vec2 uv) {
    vec3 c = texture2D(uGarmentMap, clamp(uv, 0.0, 1.0)).rgb;
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    vUv = uv;
    // Smooth 5-tap macro luminance heightfield for physical 3D garment relief
    float c0 = sampleLuma(uv);
    float c1 = sampleLuma(uv + vec2(0.016, 0.0));
    float c2 = sampleLuma(uv - vec2(0.016, 0.0));
    float c3 = sampleLuma(uv + vec2(0.0, 0.016));
    float c4 = sampleLuma(uv - vec2(0.0, 0.016));
    float macroH = (c0 * 2.0 + c1 + c2 + c3 + c4) / 6.0;

    // Gentle convex chest volume envelope combined with real photographic fold height
    vec2 centered = (uv - 0.5) * 2.0;
    float dome = max(0.0, 1.0 - dot(centered * vec2(1.05, 0.92), centered * vec2(1.05, 0.92)));
    float mask = smoothstep(0.02, 0.12, macroH);
    float h = mask * (macroH * 0.65 + dome * 0.35);
    vHeight = h;

    vec3 displaced = position + normal * (h * uReliefDepth);
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

// ============================================================================
// PASS 2: LINEAR-SPACE DYED FABRIC + WRINKLE-DISPLACED TRANSPARENT INK PASS
// Respects underlying wrinkles via Pass 1 normals & cavity AO, blends artwork
// transparency physically (Beer-Lambert fiber transmission + zero dark fringes),
// and transfers photographic fold shadows cleanly onto the printed design.
// ============================================================================

export const ENVATO_BASE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uGarmentMap;
  uniform sampler2D uWrinkleMap;
  uniform float uHasWrinkleMap;
  uniform sampler2D uArtworkMap;
  uniform float uHasArtwork;
  uniform vec3 uGarmentColor; // Three.js linear RGB
  uniform vec4 uPrintRect;    // (centerX, centerY, width, height) in 0..1 UV
  uniform float uDisplaceStrength;
  uniform float uPreserveHanger;
  uniform float uCollarClipY;
  uniform float uPocketClipY;
  uniform vec2 uLightShift;

  varying vec2 vUv;
  varying float vHeight;
  varying vec3 vViewPos;

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  vec3 toSrgb(vec3 lin) {
    return pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
  }

  float getLuma(vec2 uv) {
    vec3 rgb = texture2D(uGarmentMap, clamp(uv, 0.001, 0.999)).rgb;
    return dot(rgb, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    vec3 rawPhoto = texture2D(uGarmentMap, vUv).rgb;
    float luma = dot(rawPhoto, vec3(0.299, 0.587, 0.114));

    // Clean silhouette separation from pitch-black studio photo void
    float mask = smoothstep(0.018, 0.068, luma);
    if (mask < 0.005) discard;

    // Decode Pass 1 pre-computed wrinkle analysis buffer (or graceful fallback)
    vec2 foldGrad = vec2(0.0);
    float cavityAo = clamp(luma / 0.68, 0.15, 0.95);
    float microWeave = 0.0;

    if (uHasWrinkleMap > 0.5) {
      vec4 w = texture2D(uWrinkleMap, vUv);
      foldGrad = (w.rg * 2.0 - 1.0) / 1.45;
      cavityAo = w.b;
      microWeave = (w.a * 2.0 - 1.0) / 3.2;
    }

    // Reconstruct physical tangent-space wrinkle normal from Pass 1 Scharr gradient + cotton weave
    vec3 N = normalize(vec3(
      -foldGrad.x * 8.2 - microWeave * 0.55,
      -foldGrad.y * 8.2 - microWeave * 0.55,
      1.0
    ));

    // Optional matte-black wood hanger mask (keeps hanger authentic charcoal regardless of garment color)
    float hangerZone = 0.0;
    if (uPreserveHanger > 0.5) {
      float yBand = smoothstep(0.80, 0.84, vUv.y);
      float xBand = 1.0 - smoothstep(0.09, 0.175, abs(vUv.x - 0.5));
      float darkWood = 1.0 - smoothstep(0.24, 0.42, luma);
      hangerZone = yBand * xBand * darkWood;
    }

    // Calibrated linear-space fabric shading (Jet Black keeps deep obsidian troughs; Chalk White stays crisp)
    vec3 swatchSrgb = toSrgb(max(uGarmentColor, vec3(0.0001)));
    float swatchLuma = dot(swatchSrgb, vec3(0.299, 0.587, 0.114));
    float darkRichness = smoothstep(0.0, 0.15, swatchLuma);

    float normL = clamp(luma / 0.68, 0.0, 1.45);
    float shadeCurve = pow(normL, mix(1.48, 0.92, swatchLuma));
    // Convert calibrated photographic base into true linear light space
    vec3 fabricBaseLin = toLinear(swatchSrgb * shadeCurve);

    // Multi-lobe studio diffuse illumination driven by Pass 1 wrinkle normal + interactive softbox
    vec3 keyDir = normalize(vec3(-0.34 + uLightShift.x * 0.58, 0.36 + uLightShift.y * 0.44, 0.85));
    vec3 fillDir = normalize(vec3(0.56 - uLightShift.x * 0.24, -0.18, 0.80));

    // Wrapped softbox Lambertian diffuse (models soft cloth subsurface scattering across cotton folds)
    float keyWrap = clamp((dot(N, keyDir) + 0.38) / 1.38, 0.0, 1.0);
    float fillWrap = clamp((dot(N, fillDir) + 0.55) / 1.55, 0.0, 1.0);

    // Crease cavity occlusion darkens deep fold valleys without crushing raised areas
    float valleyAo = mix(0.68, 1.08, smoothstep(0.14, 0.82, cavityAo));
    vec3 studioDiffuse =
      vec3(1.04, 1.01, 0.97) * mix(0.82, 1.18, keyWrap) * 0.78 +
      vec3(0.88, 0.93, 1.02) * mix(0.85, 1.12, fillWrap) * 0.22;

    vec3 fabricLin = fabricBaseLin * mix(vec3(1.0), studioDiffuse, 0.42) * mix(1.0, valleyAo, 0.34);

    // Inject high-frequency cotton jersey micro-weave texture in linear space
    float weaveMod = 1.0 + microWeave * mix(0.42, 0.72, swatchLuma);
    fabricLin *= max(0.55, weaveMod);
    fabricLin += toLinear(vec3(max(0.0, microWeave) * mix(0.06, 0.16, darkRichness)));

    // Preserve authentic charcoal wood tone on hanger if present
    vec3 hangerLin = toLinear(rawPhoto * 0.84);
    fabricLin = mix(fabricLin, hangerLin, hangerZone);

    // ==================== WRINKLE-DISPLACED TRANSPARENCY-AWARE DTG INK ====================
    vec3 finalLin = fabricLin;

    if (uHasArtwork > 0.5) {
      vec2 printMin = uPrintRect.xy - uPrintRect.zw * 0.5;
      vec2 artUv = (vUv - printMin) / uPrintRect.zw;

      // Multi-scale displacement: warp artwork along Pass 1 wrinkle slopes + cotton fiber micro-weave
      vec2 displacedUv = artUv - foldGrad * uDisplaceStrength - vec2(microWeave * 0.008);

      if (
        displacedUv.x >= 0.0 && displacedUv.x <= 1.0 &&
        displacedUv.y >= 0.0 && displacedUv.y <= 1.0
      ) {
        // uArtworkMap has SRGBColorSpace -> GPU decodes RGB directly to linear light, alpha stays linear
        vec4 art = texture2D(uArtworkMap, displacedUv);

        // Smooth anti-aliased print border + elliptical collar cutout + optional kangaroo pocket seam mask
        float edgeX = smoothstep(0.0, 0.012, displacedUv.x) * smoothstep(1.0, 0.988, displacedUv.x);
        float edgeY = smoothstep(0.0, 0.012, displacedUv.y) * smoothstep(1.0, 0.988, displacedUv.y);
        vec2 neckDelta = vec2((vUv.x - 0.5) / 0.145, (vUv.y - (uCollarClipY + 0.08)) / 0.115);
        float collarMask = smoothstep(0.88, 1.05, length(neckDelta));
        float pocketMask = uPocketClipY > 0.01
          ? smoothstep(uPocketClipY - 0.008, uPocketClipY + 0.008, vUv.y)
          : 1.0;

        float rawAlpha = clamp(art.a * edgeX * edgeY * collarMask * pocketMask * (1.0 - hangerZone), 0.0, 1.0);

        if (rawAlpha > 0.003) {
          // Photographic wrinkle shadow transfer (Photoshop Multiply layer calibrated in linear space)
          float photoFoldL = clamp(luma / 0.66, 0.16, 1.18);
          float wrinkleMultiply = mix(0.28, 1.12, smoothstep(0.08, 0.92, photoFoldL));
          float creaseDip = mix(0.72, 1.06, smoothstep(0.16, 0.80, cavityAo));
          float combinedFoldShade = clamp(wrinkleMultiply * creaseDip, 0.22, 1.16);

          // Apply matching studio key/fill wrap lighting & wrinkle shadow to the printed ink
          vec3 litInkLin = art.rgb * mix(1.0, combinedFoldShade, 0.86);
          litInkLin *= mix(vec3(1.0), studioDiffuse, 0.36);

          // Press subtle real cotton knit relief through ink (stronger where ink is thin/semi-transparent)
          float inkWeaveStrength = mix(0.48, 0.18, rawAlpha);
          litInkLin *= max(0.65, 1.0 + microWeave * inkWeaveStrength);

          // Beer-Lambert optical transparency (single linear composite — no alpha-squaring dimming):
          // - Semi-transparent pixels transmit dyed cotton underneath + softly tint cotton fibers
          // - Feathered edges catch individual cotton yarn crests cleanly with zero dark haloing
          float fiberAlpha = clamp(rawAlpha * (1.0 + microWeave * (1.0 - rawAlpha) * 0.22), 0.0, 1.0);
          vec3 dyeFilter = mix(vec3(1.0), clamp(art.rgb * 1.12 + 0.16, 0.0, 1.18), fiberAlpha * 0.35);
          vec3 substrateThrough = fabricLin * dyeFilter;
          float inkCoverage = fiberAlpha * 0.965;

          finalLin = mix(substrateThrough, litInkLin, inkCoverage);
        }
      }
    }

    // Gentle filmic shoulder roll-off before sRGB encoding (leaves headroom for Pass 3 specular & sheen)
    vec3 displaySrgb = toSrgb(finalLin / (vec3(1.0) + finalLin * 0.12));
    gl_FragColor = vec4(clamp(displaySrgb, 0.0, 1.0), mask);
  }
`;

// ============================================================================
// PASS 3: ADDITIVE PHOTOGRAPHIC SPECULAR, COTTON SHEEN & WRINKLE RIM PASS
// Second live GPU render pass (THREE.AdditiveBlending) directly over Pass 2:
//   - Softbox GGX/Blinn-Phong specular gliding across real wrinkle crests
//   - Charlie velvety cotton grazing sheen (attenuated organically over DTG ink)
//   - Micro-weave yarn catchlights
//   - Wrinkle-normal-modulated AssetBench Molten Gold & Forge Red studio rim bounce
// ============================================================================

export const ENVATO_LIGHTING_PASS_FRAGMENT_SHADER = /* glsl */ `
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
  varying float vHeight;
  varying vec3 vViewPos;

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

    // Reconstruct exact Pass 1 wrinkle normal + true view vector
    vec3 N = normalize(vec3(
      -foldGrad.x * 8.4 - microWeave * 0.6,
      -foldGrad.y * 8.4 - microWeave * 0.6,
      1.0
    ));
    vec3 V = normalize(vViewPos);

    // Evaluate design transparency at the exact displaced coordinate so lighting respects ink vs bare cotton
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
        float edgeX = smoothstep(0.0, 0.012, displacedUv.x) * smoothstep(1.0, 0.988, displacedUv.x);
        float edgeY = smoothstep(0.0, 0.012, displacedUv.y) * smoothstep(1.0, 0.988, displacedUv.y);
        vec2 neckDelta = vec2((vUv.x - 0.5) / 0.145, (vUv.y - (uCollarClipY + 0.08)) / 0.115);
        float collarMask = smoothstep(0.88, 1.05, length(neckDelta));
        float pocketMask = uPocketClipY > 0.01
          ? smoothstep(uPocketClipY - 0.008, uPocketClipY + 0.008, vUv.y)
          : 1.0;
        inkAlpha = clamp(art.a * edgeX * edgeY * collarMask * pocketMask * (1.0 - hangerZone), 0.0, 1.0);
        inkLuma = dot(art.rgb, vec3(0.299, 0.587, 0.114));
      }
    }

    vec3 swatchSrgb = pow(max(uGarmentColor, vec3(0.0001)), vec3(1.0 / 2.2));
    float swatchLuma = dot(swatchSrgb, vec3(0.299, 0.587, 0.114));
    float darkRichness = smoothstep(0.0, 0.16, swatchLuma);
    // Screen-like highlight headroom roll-off so Chalk White never clips harshly while Jet Black gleams cleanly
    float highlightHeadroom = mix(1.0, 0.42, swatchLuma);

    // Only elevated wrinkle crests catch direct studio highlights (deep crease valleys stay shadowed)
    float crestMask = smoothstep(0.26, 0.84, cavityAo) * smoothstep(0.14, 0.72, luma);

    // 1) Interactive Overhead Key Softbox Specular Lobe (smoother satin catchlight on ink, broad soft cotton on fabric)
    vec3 keyDir = normalize(vec3(-0.34 + uLightShift.x * 0.58, 0.36 + uLightShift.y * 0.44, 0.85));
    vec3 H = normalize(keyDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float NdotL = max(dot(N, keyDir), 0.0);

    float cottonSpec = pow(NdotH, 8.5) * 0.085 * mix(0.68, 1.0, darkRichness);
    float inkSatinSpec = pow(NdotH, 24.0) * 0.145 * mix(0.85, 1.15, smoothstep(0.0, 0.6, inkLuma));
    float softboxSpec = mix(cottonSpec, inkSatinSpec, inkAlpha) * crestMask * NdotL;
    vec3 softboxColor = vec3(1.0, 0.97, 0.93) * softboxSpec * highlightHeadroom;

    // 2) Charlie-Inspired Velvety Cotton Grazing Sheen across raised fold ridges
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float grazing = pow(1.0 - NdotV, 2.2);
    float ridgeLift = smoothstep(0.48, 0.90, cavityAo);
    float cottonSheen = (grazing * 0.65 + ridgeLift * 0.55) * mix(0.052, 0.092, darkRichness);
    // Ink gently damps fuzzy cotton fiber sheen proportionally to design opacity
    cottonSheen *= mix(1.0, 0.38, inkAlpha) * highlightHeadroom;
    vec3 sheenTint = mix(vec3(0.86, 0.90, 0.97), vec3(1.0), swatchLuma);
    vec3 sheenColor = sheenTint * cottonSheen * smoothstep(0.18, 0.75, luma);

    // 3) Micro-Weave Yarn Catchlight on key-lit cotton ridges
    float weaveSparkle = max(0.0, microWeave) * NdotL * crestMask * mix(0.16, 0.065, inkAlpha) * highlightHeadroom;
    vec3 weaveColor = vec3(0.95, 0.97, 1.0) * weaveSparkle;

    // 4) Wrinkle-Normal-Modulated AssetBench Dual Studio Rim Bounce (Molten Gold left, Forge Red right)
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

    // Keep matte wood hanger subtly lit without fabric sheen
    vec3 totalAdd = (softboxColor + sheenColor + weaveColor + rimColor) * (1.0 - hangerZone * 0.72);

    // AdditiveBlending adds (rgb * alpha) directly onto Pass 2 in the framebuffer
    gl_FragColor = vec4(clamp(totalAdd, 0.0, 0.65), mask);
  }
`;

export interface EnvatoGarmentUniforms {
  uGarmentMap: { value: THREE.Texture | null };
  uWrinkleMap: { value: THREE.Texture | null };
  uHasWrinkleMap: { value: number };
  uArtworkMap: { value: THREE.Texture | null };
  uHasArtwork: { value: number };
  uGarmentColor: { value: THREE.Color };
  uPrintRect: { value: THREE.Vector4 };
  uDisplaceStrength: { value: number };
  uPreserveHanger: { value: number };
  uCollarClipY: { value: number };
  uPocketClipY: { value: number };
  uReliefDepth: { value: number };
  uLightShift: { value: THREE.Vector2 };
}

export interface EnvatoGarmentRig {
  group: THREE.Group;
  /** Pass 2: Base dyed fabric + wrinkle-displaced transparency-aware ink mesh */
  mesh: THREE.Mesh;
  /** Pass 3: Additive photographic softbox specular, cotton sheen & wrinkle rim mesh */
  lightingMesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  lightingMaterial: THREE.ShaderMaterial;
  uniforms: EnvatoGarmentUniforms;
  /** Pass 1: Runs offscreen multi-scale Scharr wrinkle/cavity/weave analysis once per studio photo */
  bakeWrinkleMap: (
    renderer: THREE.WebGLRenderer,
    photoTexture: THREE.Texture,
    isSoftwareGl: boolean
  ) => THREE.WebGLRenderTarget;
  /** Syncs garment photo & Pass 1 wrinkle analysis texture across Pass 2 + Pass 3 */
  setGarmentTextures: (
    photoTexture: THREE.Texture | null,
    wrinkleTexture: THREE.Texture | null
  ) => void;
  /** Syncs artwork texture across Pass 2 + Pass 3 */
  setArtworkTexture: (artworkTexture: THREE.Texture | null) => void;
  /** Disposes internal Pass 1 helper resources */
  disposeHelpers: () => void;
}

/**
 * Builds the 3-pass photorealistic Envato garment studio rig:
 *   Pass 1 — Offscreen multi-scale Scharr wrinkle normal, cavity AO & weave analysis buffer
 *   Pass 2 — Linear-space dyed fabric + wrinkle-displaced transparency-aware DTG ink & shadow pass
 *   Pass 3 — Additive photographic softbox specular, cotton grazing sheen & wrinkle-aware rim pass
 */
export function buildEnvatoGarmentRig(initialColorHex: string): EnvatoGarmentRig {
  const group = new THREE.Group();

  // Shared uniform objects so Pass 2 and Pass 3 remain bit-identical in sync at zero extra cost
  const uniforms: EnvatoGarmentUniforms = {
    uGarmentMap: { value: null },
    uWrinkleMap: { value: null },
    uHasWrinkleMap: { value: 0 },
    uArtworkMap: { value: null },
    uHasArtwork: { value: 0 },
    uGarmentColor: { value: new THREE.Color(initialColorHex) },
    uPrintRect: { value: new THREE.Vector4(0.5, 0.505, 0.365, 0.365) },
    uDisplaceStrength: { value: 0.052 },
    uPreserveHanger: { value: 0 },
    uCollarClipY: { value: 0.835 },
    uPocketClipY: { value: 0.0 },
    uReliefDepth: { value: 0.22 },
    uLightShift: { value: new THREE.Vector2(0, 0) },
  };

  // High-subdivision 96x96 mesh shared by Pass 2 and Pass 3 for exact 3D relief depth alignment
  const geo = new THREE.PlaneGeometry(2.15, 2.15, 96, 96);

  // PASS 2: Base fabric + transparency-aware displaced artwork + fold shadow integration
  const baseMat = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: ENVATO_GARMENT_VERTEX_SHADER,
    fragmentShader: ENVATO_BASE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });

  const baseMesh = new THREE.Mesh(geo, baseMat);
  baseMesh.position.set(0, 1.06, 0);
  baseMesh.renderOrder = 1;
  group.add(baseMesh);

  // PASS 3: Additive photographic specular, cotton grazing sheen & wrinkle-aware rim glaze
  const lightingMat = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: ENVATO_GARMENT_VERTEX_SHADER,
    fragmentShader: ENVATO_LIGHTING_PASS_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.FrontSide,
  });

  const lightingMesh = new THREE.Mesh(geo, lightingMat);
  lightingMesh.position.set(0, 1.06, 0);
  lightingMesh.renderOrder = 2;
  group.add(lightingMesh);

  // PASS 1: Reusable offscreen fullscreen analysis scene (runs once per loaded garment photo)
  const analysisScene = new THREE.Scene();
  const analysisCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const analysisUniforms = {
    uGarmentMap: { value: null as THREE.Texture | null },
  };
  const analysisGeo = new THREE.PlaneGeometry(2, 2);
  const analysisMat = new THREE.ShaderMaterial({
    uniforms: analysisUniforms,
    vertexShader: WRINKLE_ANALYSIS_VERTEX_SHADER,
    fragmentShader: WRINKLE_ANALYSIS_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });
  const analysisQuad = new THREE.Mesh(analysisGeo, analysisMat);
  analysisScene.add(analysisQuad);

  const bakeWrinkleMap = (
    renderer: THREE.WebGLRenderer,
    photoTexture: THREE.Texture,
    isSoftwareGl: boolean
  ): THREE.WebGLRenderTarget => {
    const size = isSoftwareGl ? 512 : 1024;
    const target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    target.texture.colorSpace = THREE.NoColorSpace;
    target.texture.generateMipmaps = false;

    analysisUniforms.uGarmentMap.value = photoTexture;

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(analysisScene, analysisCamera);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;

    return target;
  };

  const setGarmentTextures = (
    photoTexture: THREE.Texture | null,
    wrinkleTexture: THREE.Texture | null
  ) => {
    uniforms.uGarmentMap.value = photoTexture;
    uniforms.uWrinkleMap.value = wrinkleTexture;
    uniforms.uHasWrinkleMap.value = wrinkleTexture ? 1 : 0;
  };

  const setArtworkTexture = (artworkTexture: THREE.Texture | null) => {
    uniforms.uArtworkMap.value = artworkTexture;
    uniforms.uHasArtwork.value = artworkTexture ? 1 : 0;
  };

  const disposeHelpers = () => {
    analysisGeo.dispose();
    analysisMat.dispose();
  };

  return {
    group,
    mesh: baseMesh,
    lightingMesh,
    material: baseMat,
    lightingMaterial: lightingMat,
    uniforms,
    bakeWrinkleMap,
    setGarmentTextures,
    setArtworkTexture,
    disposeHelpers,
  };
}
