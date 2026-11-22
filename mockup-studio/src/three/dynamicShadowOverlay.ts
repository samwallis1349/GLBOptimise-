import * as THREE from 'three';
import { ProductId } from '../types';

export type ShadowDepthPreset = 'soft' | 'studio' | 'deep';

export const SHADOW_PRESET_MULTIPLIER: Record<ShadowDepthPreset, number> = {
  soft: 0.62,
  studio: 1.0,
  deep: 1.42,
};

export interface ProductShadowProfile {
  /** Maps 3D local artwork coordinates into [0..1] shadow-map UV space: [minX, maxX, minY, maxY] */
  garmentBounds: [number, number, number, number];
  /** Projection coordinate mode: 0 = planar garment XY, 1 = cylindrical mug angle+Y, 2 = phone local XY */
  coordMode: number;
  /** Primary cavity AO & structural fold shadow strength on the printed ink */
  shadowStrength: number;
  /** Directional relief shading strength driven by live rotating key light */
  directionalRelief: number;
  /** High-frequency fabric weave micro-shadow depth (0 on smooth ceramic/polycarbonate) */
  microWeaveDepth: number;
  /** Weave frequency multiplier in garment UV space */
  microWeaveFreq: number;
  /** Subtle highlight sheen lift along raised fold crests */
  crestHighlightLift: number;
  /** Minimum shadow luminance floor so ink shadows never crush to muddy black */
  shadowFloor: number;
  /** Ink roughness at transparent edge vs opaque ink center */
  edgeRoughness: number;
  inkRoughness: number;
  /** Optional Y-axis seam guard (e.g. hoodie kangaroo pocket top seam): [minY, fadeRange], 0 = disabled */
  seamClipY: [number, number];
  /** Adaptive 3D studio key-light position & tight shadow camera frustum per product */
  keyLightPos: [number, number, number];
  keyLightIntensity: number;
  shadowFrustumHalfSize: number;
  /** Adaptive turntable ground contact shadow transform per product */
  contactScale: [number, number];
  contactOffset: [number, number];
  contactOpacity: number;
}

export const PRODUCT_SHADOW_PROFILES: Record<ProductId, ProductShadowProfile> = {
  tshirt: {
    garmentBounds: [-0.62, 0.62, 0.05, 1.62],
    coordMode: 0,
    shadowStrength: 0.94,
    directionalRelief: 0.36,
    microWeaveDepth: 0.16,
    microWeaveFreq: 68,
    crestHighlightLift: 0.09,
    shadowFloor: 0.62,
    edgeRoughness: 0.92,
    inkRoughness: 0.66,
    seamClipY: [0, 0],
    keyLightPos: [-3.1, 4.5, 3.6],
    keyLightIntensity: 2.32,
    shadowFrustumHalfSize: 2.5,
    contactScale: [2.05, 1.35],
    contactOffset: [0, 0.02],
    contactOpacity: 0.52,
  },
  hoodie: {
    garmentBounds: [-0.67, 0.67, 0.14, 1.66],
    coordMode: 0,
    shadowStrength: 1.05,
    directionalRelief: 0.42,
    microWeaveDepth: 0.22,
    microWeaveFreq: 52,
    crestHighlightLift: 0.08,
    shadowFloor: 0.56,
    edgeRoughness: 0.94,
    inkRoughness: 0.7,
    seamClipY: [0.61, 0.032],
    keyLightPos: [-3.3, 4.7, 3.4],
    keyLightIntensity: 2.38,
    shadowFrustumHalfSize: 2.65,
    contactScale: [2.25, 1.48],
    contactOffset: [0, 0.03],
    contactOpacity: 0.58,
  },
  cap: {
    garmentBounds: [-0.58, 0.58, 0.02, 0.76],
    coordMode: 0,
    shadowStrength: 0.98,
    directionalRelief: 0.4,
    microWeaveDepth: 0.2,
    microWeaveFreq: 86,
    crestHighlightLift: 0.1,
    shadowFloor: 0.58,
    edgeRoughness: 0.9,
    inkRoughness: 0.64,
    seamClipY: [0, 0],
    keyLightPos: [-2.6, 4.1, 3.8],
    keyLightIntensity: 2.28,
    shadowFrustumHalfSize: 1.85,
    contactScale: [1.72, 2.08],
    contactOffset: [0, 0.24],
    contactOpacity: 0.6,
  },
  tote: {
    garmentBounds: [-0.68, 0.68, 0.0, 1.38],
    coordMode: 0,
    shadowStrength: 0.96,
    directionalRelief: 0.38,
    microWeaveDepth: 0.24,
    microWeaveFreq: 46,
    crestHighlightLift: 0.08,
    shadowFloor: 0.58,
    edgeRoughness: 0.94,
    inkRoughness: 0.72,
    seamClipY: [0, 0],
    keyLightPos: [-3.0, 4.6, 3.7],
    keyLightIntensity: 2.3,
    shadowFrustumHalfSize: 2.45,
    contactScale: [1.92, 1.12],
    contactOffset: [0, 0.0],
    contactOpacity: 0.64,
  },
  mug: {
    garmentBounds: [-Math.PI * 0.6, Math.PI * 0.6, 0.14, 1.32],
    coordMode: 1,
    shadowStrength: 0.54,
    directionalRelief: 0.24,
    microWeaveDepth: 0.0,
    microWeaveFreq: 1,
    crestHighlightLift: 0.12,
    shadowFloor: 0.74,
    edgeRoughness: 0.24,
    inkRoughness: 0.22,
    seamClipY: [0, 0],
    keyLightPos: [-2.8, 3.8, 3.9],
    keyLightIntensity: 2.22,
    shadowFrustumHalfSize: 1.75,
    contactScale: [1.68, 1.48],
    contactOffset: [0.14, 0.0],
    contactOpacity: 0.66,
  },
  phonecase: {
    garmentBounds: [-0.46, 0.46, -0.9, 0.9],
    coordMode: 2,
    shadowStrength: 0.66,
    directionalRelief: 0.26,
    microWeaveDepth: 0.05,
    microWeaveFreq: 110,
    crestHighlightLift: 0.1,
    shadowFloor: 0.72,
    edgeRoughness: 0.54,
    inkRoughness: 0.44,
    seamClipY: [0, 0],
    keyLightPos: [-2.7, 4.2, 4.1],
    keyLightIntensity: 2.24,
    shadowFrustumHalfSize: 1.9,
    contactScale: [1.28, 0.88],
    contactOffset: [0, 0.02],
    contactOpacity: 0.62,
  },
  poster: {
    garmentBounds: [-0.56, 0.56, -0.76, 0.76],
    coordMode: 2,
    shadowStrength: 0.52,
    directionalRelief: 0.12,
    microWeaveDepth: 0.03,
    microWeaveFreq: 135,
    crestHighlightLift: 0.0,
    shadowFloor: 0.8,
    edgeRoughness: 0.94,
    inkRoughness: 0.9,
    seamClipY: [0, 0],
    keyLightPos: [-3.8, 4.4, 2.1],
    keyLightIntensity: 1.32,
    shadowFrustumHalfSize: 2.25,
    contactScale: [1.72, 0.68],
    contactOffset: [0, 0.02],
    contactOpacity: 0.64,
  },
};

export interface DynamicShadowShaderUniforms {
  uShadowOverlayMap: { value: THREE.Texture };
  uFabricColor: { value: THREE.Color };
  uLocalKeyDir: { value: THREE.Vector3 };
  uGarmentBounds: { value: THREE.Vector4 };
  uShadowParams: { value: THREE.Vector4 }; // x: strength, y: directionalRelief, z: microWeaveDepth, w: microWeaveFreq
  uLightingParams: { value: THREE.Vector4 }; // x: crestHighlightLift, y: shadowFloor, z: coordMode, w: presetScale
  uRoughnessPair: { value: THREE.Vector2 }; // x: edgeRoughness, y: inkRoughness
  uSeamClip: { value: THREE.Vector2 }; // x: clipY, y: fadeRange
  uLocalTransform: { value: THREE.Vector4 }; // x: offsetX/rotY, y: offsetY, z: scaleX, w: scaleY
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a 512x512 linear-space RGB shadow & fold overlay texture customized to the exact
 * physical anatomy of each product:
 * - R channel: Structural cavity ambient occlusion & cast overhang shadows (0..1)
 * - G channel: Horizontal surface fold/seam slope dH/du encoded in 0..1 (0.5 = flat)
 * - B channel: Vertical surface fold/seam slope dH/dv encoded in 0..1 (0.5 = flat)
 */
export function createProductShadowOverlayMap(
  productId: ProductId,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const size = 512;
  const heightField = new Float32Array(size * size);
  const aoField = new Float32Array(size * size);

  for (let iy = 0; iy < size; iy++) {
    // Flip Y so v = 0 is bottom of garment, v = 1 is top of garment (matches Three.js CanvasTexture flipY = true)
    const v = 1 - iy / (size - 1);
    for (let ix = 0; ix < size; ix++) {
      const u = ix / (size - 1); // 0 = left edge, 1 = right edge
      const sx = u * 2 - 1; // -1..+1 centered horizontally
      const idx = iy * size + ix;

      let h = 0;
      let ao = 1.0;

      if (productId === 'tshirt') {
        // 1) Gravity drape folds radiating from lower hem & sides
        const hemWeight = Math.pow(1 - v, 1.35);
        const chestCalm = 1 - 0.52 * Math.exp(-sx * sx * 3.0) * smoothstep(0.36, 0.78, v);
        const drape =
          hemWeight *
          chestCalm *
          (0.48 * Math.sin(sx * 7.2 + 0.6 + v * 2.4) +
            0.28 * Math.sin(sx * 13.5 - 1.15 - v * 2.8) +
            0.14 * Math.cos(sx * 21.0 + v * 1.6));

        // 2) Diagonal underarm tension creases pulling inward from left/right armholes
        const leftArm = Math.exp(-((sx + 0.86) * (sx + 0.86) * 9.5 + (v - 0.68) * (v - 0.68) * 16.0));
        const rightArm = Math.exp(-((sx - 0.86) * (sx - 0.86) * 9.5 + (v - 0.68) * (v - 0.68) * 16.0));
        const armZone = leftArm + rightArm;
        const diagPull =
          leftArm * Math.sin((sx * 10.5 - v * 13.0) * 1.15) * 0.42 +
          rightArm * Math.sin((-sx * 10.5 - v * 13.0) * 1.15) * 0.42;

        // 3) Subtle pectoral fullness + gentle sternum valley + crew-neck collar shadow
        const sternum = -0.14 * Math.exp(-sx * sx * 14.0) * smoothstep(0.45, 0.84, v);
        const collarArcY = 0.91 - 0.085 * Math.exp(-sx * sx * 5.2);
        const collarShadow = 0.24 * smoothstep(collarArcY - 0.08, collarArcY + 0.03, v);
        const sideWrapShadow = 0.16 * Math.pow(Math.abs(sx), 2.6);
        const hemShadow = 0.14 * Math.pow(1 - v, 4.0);

        h = drape + diagPull + sternum;
        ao =
          1.0 +
          Math.max(-0.22, Math.min(0.08, h * 0.34)) -
          armZone * 0.14 -
          collarShadow -
          sideWrapShadow -
          hemShadow;
      } else if (productId === 'hoodie') {
        // 1) Heavyweight 420 GSM fleece broader, deeper gravity drape waves
        const waistWeight = smoothstep(0.05, 0.82, 1 - v);
        const chestCalm = 1 - 0.44 * Math.exp(-sx * sx * 2.6) * smoothstep(0.44, 0.82, v);
        const fleeceWave =
          waistWeight *
          chestCalm *
          (0.56 * Math.sin(sx * 6.0 + 0.35 + v * 2.6) +
            0.32 * Math.sin(sx * 11.2 - 1.0 - v * 3.1));

        // 2) Deep underarm drop-shoulder tension folds
        const leftArm = Math.exp(-((sx + 0.84) * (sx + 0.84) * 8.5 + (v - 0.67) * (v - 0.67) * 14.0));
        const rightArm = Math.exp(-((sx - 0.84) * (sx - 0.84) * 8.5 + (v - 0.67) * (v - 0.67) * 14.0));
        const armFold =
          leftArm * Math.sin((sx * 9.5 - v * 12.0) * 1.1) * 0.48 +
          rightArm * Math.sin((-sx * 9.5 - v * 12.0) * 1.1) * 0.48;

        // 3) Double-lined pullover hood cowl overhang cast shadow sweeping across upper chest
        const hoodEdgeY = 0.84 - 0.06 * Math.exp(-sx * sx * 3.8);
        const hoodOverhang = 0.34 * smoothstep(hoodEdgeY - 0.16, hoodEdgeY + 0.05, v);
        // Subtle vertical hood-collar / eyelet cord shadow trails
        const cordShadow =
          0.08 *
          (Math.exp(-Math.pow((sx + 0.15) * 16, 2)) + Math.exp(-Math.pow((sx - 0.15) * 16, 2))) *
          smoothstep(0.62, 0.88, v);

        // 4) Kangaroo pouch pocket top-seam shelf occlusion near lower print boundary (v ≈ 0.31)
        const pocketShelf = 0.22 * Math.exp(-Math.pow((v - 0.32) * 15, 2)) * (1 - 0.3 * Math.abs(sx));
        const sideWrapShadow = 0.18 * Math.pow(Math.abs(sx), 2.4);

        h = fleeceWave + armFold - pocketShelf * 0.55;
        ao =
          1.0 +
          Math.max(-0.24, Math.min(0.08, (fleeceWave + armFold) * 0.34)) -
          hoodOverhang -
          cordShadow -
          pocketShelf -
          (leftArm + rightArm) * 0.16 -
          sideWrapShadow;
      } else if (productId === 'cap') {
        // 1) Signature structured 6-panel center vertical stitched seam crease at sx = 0
        const centerSeam = -0.68 * Math.exp(-Math.pow(sx * 24.0, 2)) * (1 - v * 0.25);
        // Subtle raised double-needle stitch ridges flanking center seam
        const stitchRidges =
          0.16 *
          (Math.exp(-Math.pow((sx - 0.055) * 32.0, 2)) +
            Math.exp(-Math.pow((sx + 0.055) * 32.0, 2))) *
          (1 - v * 0.3);

        // 2) Left & right lateral 6-panel seams at sx = ±0.62
        const sideSeams =
          -0.44 *
          (Math.exp(-Math.pow((sx + 0.62) * 18.0, 2)) +
            Math.exp(-Math.pow((sx - 0.62) * 18.0, 2)));

        // 3) Visor-brim root seam crease & upward bounce occlusion along lower crown edge
        const brimRootShadow = 0.28 * Math.pow(1 - smoothstep(0.0, 0.28, v), 1.6);
        // 4) Upper dome apex curvature & top button drop falloff
        const apexFalloff = 0.18 * smoothstep(0.76, 1.0, v);
        // 5) Subtle buckram diagonal twill tension ripple
        const twillWave = 0.12 * Math.sin((u * 14 + v * 10) * Math.PI * 0.5);

        h = centerSeam + stitchRidges + sideSeams + twillWave;
        ao =
          1.0 +
          Math.max(-0.28, Math.min(0.08, h * 0.36)) -
          brimRootShadow -
          apexFalloff -
          0.14 * Math.pow(Math.abs(sx), 2.8);
      } else if (productId === 'tote') {
        // 1) Dual upper cotton webbing handle & X-box anchor tab drop shadows at sx = ±0.43
        const leftStrapShadow =
          0.26 *
          Math.exp(-Math.pow((sx + 0.43) * 9.5, 2)) *
          smoothstep(0.58, 0.96, v);
        const rightStrapShadow =
          0.26 *
          Math.exp(-Math.pow((sx - 0.43) * 9.5, 2)) *
          smoothstep(0.58, 0.96, v);
        const topHemRimShadow = 0.18 * smoothstep(0.86, 1.0, v);

        // 2) Side gusset pinch & lower-corner diagonal canvas creases
        const frontCalm = 1 - 0.58 * Math.exp(-sx * sx * 3.2) * Math.sin(v * Math.PI);
        const canvasFold =
          frontCalm *
          (1 - v * 0.5) *
          (0.46 * Math.sin(sx * 8.5 + v * 3.4) + 0.24 * Math.cos(sx * 14.0 - v * 2.2));
        const bottomCornerPinch =
          0.2 * Math.pow(1 - v, 2.8) * (0.4 + 0.6 * Math.pow(Math.abs(sx), 1.5));
        const gussetEdgeShadow = 0.22 * Math.pow(Math.abs(sx), 3.2);

        h = canvasFold - (leftStrapShadow + rightStrapShadow) * 0.4;
        ao =
          1.0 +
          Math.max(-0.2, Math.min(0.07, canvasFold * 0.32)) -
          leftStrapShadow -
          rightStrapShadow -
          topHemRimShadow -
          bottomCornerPinch -
          gussetEdgeShadow;
      } else if (productId === 'mug') {
        // 1) Smooth kiln-glazed cylindrical curvature terminator softness (wrap around X)
        const cylWrap = 0.22 * Math.pow(Math.abs(sx), 2.2);
        // 2) Subtle upper rim lip ambient occlusion & lower foot-taper shading
        const topRimAo = 0.14 * smoothstep(0.84, 1.0, v);
        const baseTaperAo = 0.18 * Math.pow(1 - smoothstep(0.0, 0.24, v), 1.6);
        // 3) Soft ambient shadow lobe approaching C-handle attachment side (+sx)
        const handleAo =
          0.16 * smoothstep(0.35, 1.0, sx) * (0.55 + 0.45 * Math.sin(v * Math.PI));

        h = 0.08 * Math.cos(sx * Math.PI * 0.5);
        ao = 1.0 - cylWrap - topRimAo - baseTaperAo - handleAo;
      } else if (productId === 'poster') {
        // Gallery-framed archival poster: recessed frame & mat rabbet drop shadow from upper-left key light
        const topRabbet = 0.34 * smoothstep(0.74, 1.0, v);
        const leftRabbet = 0.28 * smoothstep(-0.72, -1.0, sx);
        const rightRimAo = 0.12 * smoothstep(0.84, 1.0, sx);
        const bottomRimAo = 0.14 * smoothstep(0.16, 0.0, v);
        // Subtle archival cotton rag paper micro-undulation
        const paperWave = 0.05 * Math.sin(sx * 4.5 + v * 3.8);

        h = paperWave - topRabbet * 0.35 - leftRabbet * 0.3;
        ao = 1.0 - topRabbet - leftRabbet - rightRimAo - bottomRimAo;
      } else {
        // phonecase: precision cast shadow from raised upper-left tri-lens camera island + beveled edge vignette
        // Camera island occupies upper-left quadrant (sx in [-0.95..-0.02], v in [0.64..0.96])
        // Studio key light is upper-left, casting a soft directional drop shadow down-right from the island
        const dx = (sx + 0.34) / 0.46;
        const dy = (v - 0.77) / 0.24;
        const islandDist = Math.sqrt(dx * dx + dy * dy);
        const islandShadow =
          0.32 * (1 - smoothstep(0.72, 1.38, islandDist)) * smoothstep(0.45, 0.78, v);
        // Soft edge bevel falloff around the rounded polycarbonate perimeter
        const edgeBevel =
          0.16 * Math.pow(Math.max(Math.abs(sx), Math.abs(v * 2 - 1)), 4.0);

        h = -islandShadow * 0.4;
        ao = 1.0 - islandShadow - edgeBevel;
      }

      heightField[idx] = h;
      aoField[idx] = clamp01(ao);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;

  const slopeGain = 2.6;
  for (let iy = 0; iy < size; iy++) {
    const ym = Math.max(0, iy - 1);
    const yp = Math.min(size - 1, iy + 1);
    for (let ix = 0; ix < size; ix++) {
      const xm = Math.max(0, ix - 1);
      const xp = Math.min(size - 1, ix + 1);
      const idx = iy * size + ix;

      const dHdx = (heightField[iy * size + xp] - heightField[iy * size + xm]) * slopeGain;
      // Note iy increases downward, so +v is upward -> negate dH/diy
      const dHdy = (heightField[ym * size + ix] - heightField[yp * size + ix]) * slopeGain;

      const o = idx * 4;
      d[o] = Math.round(clamp01(aoField[idx]) * 255);
      d[o + 1] = Math.round(clamp01(0.5 + dHdx * 0.5) * 255);
      d[o + 2] = Math.round(clamp01(0.5 + dHdy * 0.5) * 255);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a product-silhouette ground contact shadow texture for the 3D turntable plinth
 * so each mockup casts an anatomically faithful base occlusion on the studio deck.
 */
export function createProductContactShadowMap(productId: ProductId): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);

  const drawSoftEllipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    alpha: number
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx / half, ry / half);
    const grad = ctx.createRadialGradient(0, 0, half * 0.08, 0, 0, half);
    grad.addColorStop(0, `rgba(0, 0, 0, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(0, 0, 0, ${(alpha * 0.52).toFixed(3)})`);
    grad.addColorStop(0.8, `rgba(0, 0, 0, ${(alpha * 0.14).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, half, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (productId === 'tshirt' || productId === 'hoodie') {
    // Central draped torso shadow + softer outward sleeve shadow wings
    drawSoftEllipse(half, half, half * 0.72, half * 0.56, productId === 'hoodie' ? 0.78 : 0.72);
    drawSoftEllipse(half * 0.42, half * 0.98, half * 0.36, half * 0.3, 0.34);
    drawSoftEllipse(half * 1.58, half * 0.98, half * 0.36, half * 0.3, 0.34);
  } else if (productId === 'cap') {
    // Round crown contact occlusion + forward-extending arched visor shadow lobe (+Y on rotated plane)
    drawSoftEllipse(half, half * 0.84, half * 0.62, half * 0.56, 0.82);
    drawSoftEllipse(half, half * 1.32, half * 0.48, half * 0.42, 0.48);
  } else if (productId === 'tote') {
    // Crisp gusseted rectangular base shadow with soft penumbra corners
    drawSoftEllipse(half, half, half * 0.88, half * 0.58, 0.52);
    drawSoftEllipse(half * 0.64, half, half * 0.46, half * 0.44, 0.58);
    drawSoftEllipse(half * 1.36, half, half * 0.46, half * 0.44, 0.58);
  } else if (productId === 'mug') {
    // Dense circular stoneware foot-ring shadow + projecting C-handle shadow lobe on +X
    drawSoftEllipse(half * 0.9, half, half * 0.58, half * 0.58, 0.86);
    drawSoftEllipse(half * 1.44, half, half * 0.32, half * 0.24, 0.42);
  } else if (productId === 'poster') {
    // Wide slim gallery frame resting edge shadow footprint
    drawSoftEllipse(half, half, half * 0.92, half * 0.34, 0.82);
  } else {
    // Phone case display easel slim rectangular shadow footprint
    drawSoftEllipse(half, half, half * 0.68, half * 0.44, 0.84);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects the product-specific Dynamic Shadow Overlay shader directly into a Three.js
 * MeshStandardMaterial or MeshPhysicalMaterial via onBeforeCompile, preserving full PBR
 * lighting, environment reflections, real-time shadow maps, sheen, and clearcoat while
 * anchoring fabric folds, seam occlusion, directional light relief, and weave micro-shadows
 * physically onto the printed artwork.
 */
export function attachDynamicShadowOverlayMaterial(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  productId: ProductId,
  shadowMap: THREE.Texture,
  initialFabricColor: THREE.Color
): DynamicShadowShaderUniforms {
  const profile = PRODUCT_SHADOW_PROFILES[productId];
  const initKeyDir = new THREE.Vector3(...profile.keyLightPos).normalize();

  const uniforms: DynamicShadowShaderUniforms = {
    uShadowOverlayMap: { value: shadowMap },
    uFabricColor: { value: initialFabricColor.clone() },
    uLocalKeyDir: { value: initKeyDir },
    uGarmentBounds: {
      value: new THREE.Vector4(
        profile.garmentBounds[0],
        profile.garmentBounds[1],
        profile.garmentBounds[2],
        profile.garmentBounds[3]
      ),
    },
    uShadowParams: {
      value: new THREE.Vector4(
        profile.shadowStrength,
        profile.directionalRelief,
        profile.microWeaveDepth,
        profile.microWeaveFreq
      ),
    },
    uLightingParams: {
      value: new THREE.Vector4(
        profile.crestHighlightLift,
        profile.shadowFloor,
        profile.coordMode,
        1.0
      ),
    },
    uRoughnessPair: {
      value: new THREE.Vector2(profile.edgeRoughness, profile.inkRoughness),
    },
    uSeamClip: {
      value: new THREE.Vector2(profile.seamClipY[0], profile.seamClipY[1]),
    },
    uLocalTransform: {
      value: new THREE.Vector4(0, 0, 1, 1),
    },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowOverlayMap = uniforms.uShadowOverlayMap;
    shader.uniforms.uFabricColor = uniforms.uFabricColor;
    shader.uniforms.uLocalKeyDir = uniforms.uLocalKeyDir;
    shader.uniforms.uGarmentBounds = uniforms.uGarmentBounds;
    shader.uniforms.uShadowParams = uniforms.uShadowParams;
    shader.uniforms.uLightingParams = uniforms.uLightingParams;
    shader.uniforms.uRoughnessPair = uniforms.uRoughnessPair;
    shader.uniforms.uSeamClip = uniforms.uSeamClip;
    shader.uniforms.uLocalTransform = uniforms.uLocalTransform;

    shader.vertexShader =
      `varying vec3 vShadowLocalPos;
      varying vec3 vShadowLocalNormal;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vShadowLocalPos = position;
        vShadowLocalNormal = normalize(normal);`
      );

    shader.fragmentShader =
      `uniform sampler2D uShadowOverlayMap;
      uniform vec3 uFabricColor;
      uniform vec3 uLocalKeyDir;
      uniform vec4 uGarmentBounds;
      uniform vec4 uShadowParams;
      uniform vec4 uLightingParams;
      uniform vec2 uRoughnessPair;
      uniform vec2 uSeamClip;
      uniform vec4 uLocalTransform;
      varying vec3 vShadowLocalPos;
      varying vec3 vShadowLocalNormal;\n` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          // 1) Optional structural seam clip (e.g. hoodie kangaroo pocket top seam)
          if (uSeamClip.y > 0.0001) {
            float seamGuard = smoothstep(uSeamClip.x, uSeamClip.x + uSeamClip.y, vShadowLocalPos.y);
            diffuseColor.a *= seamGuard;
          }

          // 2) Compute garment-anchored UV so shadows remain locked to physical folds/seams as artwork moves
          float coordMode = uLightingParams.z;
          float shadowU = 0.5;
          float shadowV = 0.5;
          if (coordMode > 0.5 && coordMode < 1.5) {
            // Cylindrical mug projection anchored to mug body (rotY + vertical posY)
            float cylAngle = atan(vShadowLocalPos.x, max(0.001, vShadowLocalPos.z)) + uLocalTransform.x;
            float mugY = vShadowLocalPos.y + uLocalTransform.y;
            shadowU = clamp((cylAngle - uGarmentBounds.x) / max(0.001, uGarmentBounds.y - uGarmentBounds.x), 0.0, 1.0);
            shadowV = clamp((mugY - uGarmentBounds.z) / max(0.001, uGarmentBounds.w - uGarmentBounds.z), 0.0, 1.0);
          } else if (coordMode >= 1.5) {
            // Phone case back-shell coordinates anchored to phoneBody (so camera island shadow stays fixed)
            float bodyX = vShadowLocalPos.x * uLocalTransform.z + uLocalTransform.x;
            float bodyY = vShadowLocalPos.y * uLocalTransform.w + uLocalTransform.y;
            shadowU = clamp((bodyX - uGarmentBounds.x) / max(0.001, uGarmentBounds.y - uGarmentBounds.x), 0.0, 1.0);
            shadowV = clamp((bodyY - uGarmentBounds.z) / max(0.001, uGarmentBounds.w - uGarmentBounds.z), 0.0, 1.0);
          } else {
            shadowU = clamp((vShadowLocalPos.x - uGarmentBounds.x) / max(0.001, uGarmentBounds.y - uGarmentBounds.x), 0.0, 1.0);
            shadowV = clamp((vShadowLocalPos.y - uGarmentBounds.z) / max(0.001, uGarmentBounds.w - uGarmentBounds.z), 0.0, 1.0);
          }

          vec3 shadowSample = texture2D(uShadowOverlayMap, vec2(shadowU, shadowV)).rgb;
          float bakedAo = shadowSample.r;
          vec2 foldSlope = (shadowSample.gb - 0.5) * 2.0;

          float presetScale = uLightingParams.w;
          float shadowStrength = uShadowParams.x * presetScale;
          float dirRelief = uShadowParams.y * presetScale;
          float weaveDepth = uShadowParams.z * (0.7 + 0.3 * presetScale);
          float weaveFreq = uShadowParams.w;
          float crestLift = uLightingParams.x * presetScale;
          float shadowFloor = max(0.38, uLightingParams.y - 0.08 * max(0.0, presetScale - 1.0));

          // 3) Live directional key-light self-shadowing & crest illumination across garment folds
          vec3 keyDir = normalize(uLocalKeyDir);
          float slopeLight = dot(foldSlope, keyDir.xy);
          float directionalMod = clamp(1.0 + slopeLight * dirRelief, 0.72, 1.14);

          // 4) Procedural fabric thread micro-shadow weave anchored to garment surface
          float weaveMod = 1.0;
          if (weaveDepth > 0.001) {
            float wX = sin(shadowU * weaveFreq * 6.28318);
            float wY = cos(shadowV * weaveFreq * 1.18 * 6.28318);
            float crossWeave = 0.5 * (wX * wY) + 0.5 * sin((shadowU + shadowV) * weaveFreq * 3.14159);
            // Deeper fiber valleys darken slightly more inside fold troughs than on lit crests
            float troughBoost = mix(1.25, 0.65, bakedAo);
            weaveMod = 1.0 + crossWeave * weaveDepth * 0.28 * troughBoost;
          }

          // 5) Combine baked anatomical cavity AO + live directional light relief + weave micro-shadow
          float aoOcclusion = mix(1.0, bakedAo, clamp(shadowStrength, 0.0, 1.45));
          float totalShadow = clamp(aoOcclusion * directionalMod * weaveMod, shadowFloor, 1.0 + crestLift);

          // 6) Transparency-aware ink-on-fabric absorption & physically shaded print tint
          float inkOpacity = clamp(diffuseColor.a, 0.0, 1.0);
          ${
            productId === 'poster'
              ? `// Super-vivid 12-color archival giclée pigment grade: rich ink blacks, boosted chroma, zero pale white lift
          vec3 rawPigment = clamp(diffuseColor.rgb, 0.0, 1.0);
          vec3 deepPigment = pow(max(rawPigment, vec3(0.0001)), vec3(1.18));
          float pigmentLuma = dot(deepPigment, vec3(0.2126, 0.7152, 0.0722));
          vec3 vividPigment = clamp(mix(vec3(pigmentLuma), deepPigment, 1.42), 0.0, 1.0);
          float rabbetShadow = mix(0.86, 1.0, totalShadow);
          diffuseColor.rgb = vividPigment * rabbetShadow;`
              : `vec3 fabricUnderTint = mix(uFabricColor * 1.14, vec3(1.0), smoothstep(0.0, 0.85, inkOpacity));
          vec3 blendedInk = mix(diffuseColor.rgb * fabricUnderTint, diffuseColor.rgb, inkOpacity * 0.88);
          // Cool-neutral studio shadow hue shift inside deep fabric creases for photographic depth
          vec3 shadowTint = mix(vec3(0.93, 0.95, 1.0), vec3(1.0), smoothstep(shadowFloor, 0.98, totalShadow));
          diffuseColor.rgb = blendedInk * totalShadow * shadowTint;`
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Smooth physical roughness transition: feathered semi-transparent edges match matte fabric,
          // while deep fold valleys subtly increase roughness and lit crests reveal satin ink sheen
          float dynInkAlpha = clamp(diffuseColor.a, 0.0, 1.0);
          float baseInkRough = mix(uRoughnessPair.x, uRoughnessPair.y, dynInkAlpha);
          roughnessFactor = clamp(baseInkRough + (1.0 - bakedAo) * 0.14, 0.14, 0.98);`
        );
  };

  material.customProgramCacheKey = () => `assetbench-dynamic-shadow-overlay-${productId}-v2`;
  return uniforms;
}
