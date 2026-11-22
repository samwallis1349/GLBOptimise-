import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { ProductId } from '../types';
import { CottonJerseyPBRMaps } from './proceduralTextures';
import {
  attachDynamicShadowOverlayMaterial,
  DynamicShadowShaderUniforms,
} from './dynamicShadowOverlay';

export interface ProductModelHandle {
  id: ProductId;
  group: THREE.Group;
  /** Materials whose base color responds to user color swatch selection */
  primaryMaterials: THREE.MeshPhysicalMaterial[];
  /** Dedicated curved/planar/decal artwork mesh */
  artworkMesh: THREE.Mesh;
  artworkMaterial: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  /** Live uniforms for the product-specific dynamic shadow overlay shader */
  shadowOverlayUniforms: DynamicShadowShaderUniforms;
  /** Default transform of artwork mesh so scale & X/Y offset apply cleanly */
  baseArtworkPos: THREE.Vector3;
  baseArtworkScale: THREE.Vector3;
  /** Offset sensitivity in world units */
  offsetRangeX: number;
  offsetRangeY: number;
  /** Suggested vertical lookAt center for camera framing */
  focusY: number;
  /** Optional custom handler for fold-conforming DecalGeometry placement updates */
  updateArtworkPlacement?: (scale: number, offsetX: number, offsetY: number) => void;
  /** Optional custom swatch color callback (e.g., adaptive cotton micro-fiber sheen) */
  onColorChange?: (color: THREE.Color) => void;
}

export interface StudioTurntableHandle {
  group: THREE.Group;
  contactShadowMesh: THREE.Mesh;
  contactShadowMaterial: THREE.MeshBasicMaterial;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  shape.lineTo(hw, hh - cr);
  shape.quadraticCurveTo(hw, hh, hw - cr, hh);
  shape.lineTo(-hw + cr, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  shape.lineTo(-hw, -hh + cr);
  shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return shape;
}

/**
 * Computes the exact 3D crew-neck collar contour point for angle theta.
 * Front (theta = PI/2, sinT = +1) dips naturally; back (sinT = -1) sits higher at the nape.
 */
function sampleCrewNeckPoint(theta: number, torsoHeight: number): THREE.Vector3 {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const frontness = Math.max(0, sinT);
  const backness = Math.max(0, -sinT);

  const neckRx = 0.235;
  const neckRz = 0.175;
  const x = neckRx * cosT;
  const z = neckRz * sinT + 0.025;
  const y =
    torsoHeight -
    0.155 * Math.pow(frontness, 1.55) +
    0.028 * Math.pow(backness, 1.75) -
    0.012 * Math.abs(cosT);
  return new THREE.Vector3(x, y, z);
}

/**
 * High-resolution (96 x 64) anatomically sculpted heavyweight cotton T-shirt torso:
 * - Flattened chest/back oval silhouette with natural pectoral & shoulder-blade contour
 * - Sloped shoulders tapering seamlessly into a front-dipped crew-neck opening
 * - Underarm diagonal tension folds + organic asymmetric hem gravity drape waves
 * - Subtle per-vertex cavity AO baked into fold troughs & hem/underarm shadow zones
 */
function createRealisticTShirtTorsoGeometry(): THREE.BufferGeometry {
  const radialSegs = 96;
  const heightSegs = 64;
  const torsoHeight = 1.62;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs; // 0 = bottom hem, 1 = crew-neck opening

    // Width profile (hem -> gentle waist -> broad chest -> shoulder cap -> neck opening)
    let rx: number;
    let rz: number;
    if (v < 0.36) {
      const t = v / 0.36;
      rx = THREE.MathUtils.lerp(0.585, 0.555, Math.sin(t * Math.PI * 0.5));
      rz = THREE.MathUtils.lerp(0.258, 0.246, t);
    } else if (v < 0.78) {
      const t = (v - 0.36) / 0.42;
      const ease = t * t * (3 - 2 * t);
      rx = THREE.MathUtils.lerp(0.555, 0.625, ease);
      rz = THREE.MathUtils.lerp(0.246, 0.285, Math.sin(t * Math.PI * 0.68));
    } else {
      // Smooth rounded shoulder slope into crew-neck opening
      const t = (v - 0.78) / 0.22;
      const dome = Math.pow(t, 1.55);
      rx = THREE.MathUtils.lerp(0.625, 0.235, dome);
      rz = THREE.MathUtils.lerp(0.282, 0.175, Math.pow(t, 1.25));
    }

    const shoulderBand = smooth(0.74, 1.0, v);
    const chestBand = smooth(0.42, 0.78, v) * (1 - smooth(0.84, 0.98, v));
    const hemWeight = Math.pow(1 - v, 1.35);

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const frontness = Math.max(0, sinT);
      const backness = Math.max(0, -sinT);
      const sideness = Math.abs(cosT);

      // Subtle anatomical chest fullness (+Z) & upper back shoulder blades (-Z)
      const chestBulge = 0.034 * Math.pow(frontness, 1.6) * chestBand;
      const backBlade = 0.022 * Math.pow(backness, 1.8) * chestBand;
      // Gentle center sternum & spine indentation so front/back read like real tailored drape
      const sternumSoft =
        -0.008 * Math.exp(-Math.pow(cosT * 3.8, 2)) * frontness * chestBand;
      const spineSoft =
        -0.012 * Math.exp(-Math.pow(cosT * 4.2, 2)) * backness * chestBand;

      // Natural shoulder slope + lower front crew-neck scoop
      const neckTarget = sampleCrewNeckPoint(theta, torsoHeight);
      const baseY = v * torsoHeight;
      const shoulderSlope =
        -0.062 * Math.pow(sideness, 2.2) * smooth(0.72, 0.92, v) * (1 - smooth(0.92, 1.0, v));
      const y = THREE.MathUtils.lerp(baseY + shoulderSlope, neckTarget.y, Math.pow(shoulderBand, 1.7));

      // Multi-frequency physics-inspired cloth drape folds
      // 1) Gravity pleats near bottom hem (softened across center chest print zone)
      const printCalm = 1 - 0.58 * Math.pow(frontness, 1.4) * smooth(0.38, 0.82, v);
      const hemFolds =
        hemWeight *
        printCalm *
        (0.015 * Math.sin(theta * 5 + 0.75 + v * 2.1) +
          0.009 * Math.sin(theta * 9 - 1.35 - v * 2.8) +
          0.0045 * Math.cos(theta * 14 + 0.5 + v * 1.4));

      // 2) Diagonal underarm tension creases radiating from left & right armpits
      const armDistX = Math.abs(Math.abs(cosT) - 0.86);
      const armDistV = v - 0.68;
      const underarmZone = Math.exp(-(armDistX * armDistX * 14 + armDistV * armDistV * 24));
      const tensionCrease =
        underarmZone *
        0.014 *
        Math.sin((Math.abs(cosT) * 14 - v * 16) * 1.15);

      // 3) Subtle vertical side-seam relaxation
      const sideDrape =
        0.006 * Math.pow(sideness, 2) * Math.sin(v * Math.PI * 3.5 + 0.5) * (1 - shoulderBand);

      const radialFold = hemFolds + tensionCrease + sideDrape;

      const x = (rx + radialFold) * cosT;
      const zShift = THREE.MathUtils.lerp(0.0, 0.025, shoulderBand);
      const z =
        (rz + chestBulge + backBlade + sternumSoft + spineSoft + radialFold) * sinT +
        zShift;

      positions.push(x, y, z);
      // Scale UVs cleanly so cotton jersey micro-knit stays isotropic across the garment
      uvs.push(u * 2.2, v * 1.65);

      // Baked subtle per-vertex cavity ambient occlusion (darkens fold valleys, underarms & hem shadow)
      const foldShadow = Math.max(-0.08, Math.min(0.04, radialFold * 4.2));
      const underarmAo = -0.09 * underarmZone * Math.pow(sideness, 1.5);
      const collarShadow = -0.05 * Math.pow(shoulderBand, 3);
      const hemShadow = -0.05 * Math.pow(1 - v, 4);
      const ao = Math.max(0.76, Math.min(1.03, 0.98 + foldShadow + underarmAo + collarShadow + hemShadow));
      colors.push(ao, ao, ao);
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * (radialSegs + 1) + ix;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically lofted set-in sleeve with rounded shoulder cap, organic elbow/underarm
 * gravity folds, and folded-inward hollow cuff thickness (zero flat cylinder caps).
 */
function createSculptedSleeveGeometry(side: -1 | 1): THREE.BufferGeometry {
  const radialSegs = 36;
  const lengthSegs = 24;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Curved anatomical sleeve centerline from inside upper shoulder out & down to mid-bicep
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.44, 1.36, -0.005),
    new THREE.Vector3(side * 0.62, 1.30, 0.005),
    new THREE.Vector3(side * 0.78, 1.15, 0.022),
    new THREE.Vector3(side * 0.90, 0.95, 0.036),
    // Slight inward return lip to give genuine hollow fabric cuff thickness!
    new THREE.Vector3(side * 0.84, 1.03, 0.030),
  ]);

  const points = curve.getSpacedPoints(lengthSegs);
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    tangents.push(curve.getTangent(t).normalize());
  }

  const worldZ = new THREE.Vector3(0, 0, 1);
  const binormal = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const isInnerCuff = t > 0.84;
    const outerT = isInnerCuff ? 1.0 : t / 0.84;

    const center = points[i];
    const tan = tangents[i];
    // Orthonormal cross-section frame
    binormal.crossVectors(tan, worldZ).normalize();
    if (binormal.lengthSq() < 0.01) binormal.set(0, 1, 0);
    normal.crossVectors(binormal, tan).normalize();

    // Realistic armhole-to-cuff oval tapering
    let rVert: number;
    let rDepth: number;
    if (isInnerCuff) {
      const innerT = (t - 0.84) / 0.16;
      rVert = THREE.MathUtils.lerp(0.185, 0.166, innerT);
      rDepth = THREE.MathUtils.lerp(0.158, 0.142, innerT);
    } else {
      // Wider teardrop at shoulder cap tapering softly toward sleeve hem
      const shoulderCap = Math.sin(Math.min(1, outerT * 1.45) * Math.PI * 0.5);
      rVert = THREE.MathUtils.lerp(0.245, 0.188, Math.pow(outerT, 0.85)) * (0.86 + 0.14 * shoulderCap);
      rDepth = THREE.MathUtils.lerp(0.205, 0.162, Math.pow(outerT, 0.85));
    }

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const angle = u * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Soft gravity underside drape folds along sleeve
      const underWeight = Math.max(0, -cosA * side);
      const sleeveFold = isInnerCuff
        ? 0
        : (0.008 * Math.sin(angle * 4 + outerT * 7.5) +
            0.006 * underWeight * Math.sin(outerT * Math.PI * 3.5)) *
          Math.sin(outerT * Math.PI);

      const lx = (rVert + sleeveFold) * cosA;
      const lz = (rDepth + sleeveFold) * sinA;

      const px = center.x + binormal.x * lx + normal.x * lz;
      const py = center.y + binormal.y * lx + normal.y * lz;
      const pz = center.z + binormal.z * lx + normal.z * lz;

      positions.push(px, py, pz);
      uvs.push(u * 1.1, outerT * 0.72);

      // Darken hollow interior cuff & armpit underside naturally
      const ao = isInnerCuff
        ? THREE.MathUtils.lerp(0.84, 0.34, (t - 0.84) / 0.16)
        : Math.max(0.82, Math.min(1.02, 0.98 + sleeveFold * 4.0 - 0.08 * underWeight * (1 - outerT)));
      colors.push(ao, ao, ao);
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      // (binormal, normal, tan) is right-handed on both sides -> (a, b, c) faces cleanly outward
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Inner back-neck lining wall curved directly beneath the rear crew-neck collar,
 * creating genuine ghost-mannequin interior depth without a solid cap.
 */
function createInnerNeckLiningGeometry(torsoHeight: number): THREE.BufferGeometry {
  const segs = 40;
  const rows = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= rows; iy++) {
    const v = iy / rows; // 0 = collar rim, 1 = inner depth down inside back
    for (let ix = 0; ix <= segs; ix++) {
      const u = ix / segs;
      const theta = u * Math.PI * 2;
      const rim = sampleCrewNeckPoint(theta, torsoHeight);
      const inset = 1 - 0.06 * (1 - v) + 0.12 * v;
      const drop = v * 0.24;
      positions.push(rim.x * inset, rim.y - drop, (rim.z - 0.025) * inset + 0.025);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      // Inward-facing normals so inner collar cavity catches front studio light naturally
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 1. PHOTOREALISTIC HEAVYWEIGHT 240GSM COTTON T-SHIRT
 * Ghost-mannequin studio drape, single-jersey PBR normal+roughness+sheen,
 * sculpted anatomy & drape folds, hollow sleeves, 1x1 rib-knit crew-neck,
 * woven AssetBench inner neck tag, and fold-conforming DecalGeometry chest print.
 */
export function buildTShirtModel(
  cottonPbr: CottonJerseyPBRMaps,
  ribNormalMap: THREE.CanvasTexture,
  neckLabelTex: THREE.CanvasTexture,
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();
  const torsoHeight = 1.62;

  const computeSheenColor = (base: THREE.Color) => {
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    // Soft velvety micro-fiber backscatter: subtle slate highlight on black tees, warm crisp highlight on light tees
    const liftedL = Math.min(0.92, hsl.l + (hsl.l < 0.25 ? 0.34 : 0.18));
    return new THREE.Color().setHSL(hsl.h, Math.min(0.28, hsl.s * 0.55), liftedL);
  };

  const baseColor = new THREE.Color(initialColorHex);

  const fabricMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    vertexColors: true,
    roughness: 0.92,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.68, 0.68),
    sheen: 0.95,
    sheenRoughness: 0.62,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const ribMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.95,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: ribNormalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    sheen: 0.8,
    sheenRoughness: 0.68,
    sheenColor: computeSheenColor(baseColor),
  });

  const innerCavityMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().multiplyScalar(0.32),
    roughness: 0.98,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    side: THREE.DoubleSide,
  });

  // Ghost-mannequin floating garment assembly hovering softly above turntable shadow
  const garment = new THREE.Group();
  garment.position.y = 0.24;
  group.add(garment);

  // 1) High-res anatomically sculpted heavyweight cotton torso
  const torsoGeo = createRealisticTShirtTorsoGeometry();
  const torso = new THREE.Mesh(torsoGeo, fabricMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  garment.add(torso);

  // 2) Contoured 3D 1x1 ribbed crew-neck collar swept along exact curved neckline
  const collarPoints: THREE.Vector3[] = [];
  const collarSegs = 48;
  for (let i = 0; i < collarSegs; i++) {
    const theta = (i / collarSegs) * Math.PI * 2;
    const p = sampleCrewNeckPoint(theta, torsoHeight);
    p.y += 0.012;
    collarPoints.push(p);
  }
  const collarCurve = new THREE.CatmullRomCurve3(collarPoints, true);
  const collarGeo = new THREE.TubeGeometry(collarCurve, 72, 0.028, 14, true);
  const collar = new THREE.Mesh(collarGeo, ribMat);
  collar.castShadow = true;
  collar.receiveShadow = true;
  garment.add(collar);

  // Subtle double-needle collar stitch seam just below the ribbed band
  const stitchPoints = collarPoints.map((p) => new THREE.Vector3(p.x * 1.07, p.y - 0.036, (p.z - 0.025) * 1.07 + 0.025));
  const stitchCurve = new THREE.CatmullRomCurve3(stitchPoints, true);
  const collarStitch = new THREE.Mesh(
    new THREE.TubeGeometry(stitchCurve, 64, 0.0045, 6, true),
    ribMat
  );
  garment.add(collarStitch);

  // 3) Inner ghost-mannequin neck shadow lining + woven AssetBench brand size label
  const innerNeck = new THREE.Mesh(createInnerNeckLiningGeometry(torsoHeight), innerCavityMat);
  garment.add(innerNeck);

  const labelCurve = new THREE.PlaneGeometry(0.145, 0.064, 10, 4);
  const lPos = labelCurve.attributes.position;
  for (let i = 0; i < lPos.count; i++) {
    const lx = lPos.getX(i);
    lPos.setZ(i, Math.pow(lx / 0.08, 2) * 0.016);
  }
  labelCurve.computeVertexNormals();
  const neckLabel = new THREE.Mesh(
    labelCurve,
    new THREE.MeshStandardMaterial({
      map: neckLabelTex,
      roughness: 0.65,
      metalness: 0.05,
    })
  );
  neckLabel.position.set(0, torsoHeight - 0.085, -0.142);
  garment.add(neckLabel);

  // 4 & 5) Left & Right seamless anatomically lofted hollow sleeves
  ([-1, 1] as const).forEach((side) => {
    const sleeve = new THREE.Mesh(createSculptedSleeveGeometry(side), fabricMat);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;
    garment.add(sleeve);
  });

  // 6) Rolled double-needle bottom hem lip
  const hemPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const theta = (i / 48) * Math.PI * 2;
    const wave =
      0.015 * Math.sin(theta * 5 + 0.75) +
      0.009 * Math.sin(theta * 9 - 1.35) +
      0.0045 * Math.cos(theta * 14 + 0.5);
    hemPoints.push(
      new THREE.Vector3((0.585 + wave) * Math.cos(theta), 0.01, (0.258 + wave) * Math.sin(theta))
    );
  }
  const hemCurve = new THREE.CatmullRomCurve3(hemPoints, true);
  const hem = new THREE.Mesh(new THREE.TubeGeometry(hemCurve, 64, 0.012, 8, true), ribMat);
  garment.add(hem);

  // 7) Fabric-Conforming DTG/Screen-Print Artwork via DecalGeometry + Dynamic Shadow Overlay System
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.46, 0.46),
    sheen: 0.36,
    sheenRoughness: 0.72,
    sheenColor: computeSheenColor(baseColor),
    transparent: true,
    alphaTest: 0.004,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'tshirt',
    shadowOverlayMap,
    baseColor
  );

  // Identity-matrix proxy sharing torsoGeo so DecalGeometry is ALWAYS built in clean garment local space
  const decalProxyMesh = new THREE.Mesh(torsoGeo);
  decalProxyMesh.updateMatrixWorld(true);

  const buildChestDecalGeometry = (scale: number, offsetX: number, offsetY: number) => {
    const decalWidth = 0.72 * scale;
    const decalHeight = 0.72 * scale;
    const decalPos = new THREE.Vector3(
      offsetX * 0.22,
      1.12 - offsetY * 0.24,
      0.30
    );
    const decalOrientation = new THREE.Euler(0, 0, 0);
    const decalSize = new THREE.Vector3(decalWidth, decalHeight, 0.42);
    return new DecalGeometry(decalProxyMesh, decalPos, decalOrientation, decalSize);
  };

  const artworkMesh = new THREE.Mesh(buildChestDecalGeometry(0.96, 0, 0), artworkMat);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  garment.add(artworkMesh);

  let lastDecalKey = '0.96|0|0';

  return {
    id: 'tshirt',
    group,
    primaryMaterials: [fabricMat, ribMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos: new THREE.Vector3(0, 1.12, 0.30),
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.22,
    offsetRangeY: 0.24,
    focusY: 1.08,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const key = `${scale.toFixed(3)}|${offsetX.toFixed(3)}|${offsetY.toFixed(3)}`;
      if (key === lastDecalKey) return;
      lastDecalKey = key;
      const oldGeo = artworkMesh.geometry;
      artworkMesh.geometry = buildChestDecalGeometry(scale, offsetX, offsetY);
      oldGeo.dispose();
    },
    onColorChange(color: THREE.Color) {
      fabricMat.color.copy(color);
      ribMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
      const sheenCol = computeSheenColor(color);
      fabricMat.sheenColor.copy(sheenCol);
      ribMat.sheenColor.copy(sheenCol);
      artworkMat.sheenColor.copy(sheenCol);
      innerCavityMat.color.copy(color).multiplyScalar(0.32);
    },
  };
}

/**
 * High-resolution (96 x 64) anatomically sculpted 420 GSM heavyweight pullover hoodie torso:
 * - Relaxed drop-shoulder streetwear silhouette with slightly fuller chest & waist drape
 * - Heavy fleece gravity waves & diagonal underarm creases
 * - Per-vertex cavity AO in fold troughs, pocket seam shadow, underarms & collar
 */
function createRealisticHoodieTorsoGeometry(): THREE.BufferGeometry {
  const radialSegs = 96;
  const heightSegs = 64;
  const torsoHeight = 1.66;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;

    let rx: number;
    let rz: number;
    if (v < 0.14) {
      // Snug ribbed hem cuff transitioning out into relaxed fleece blouson above waistband
      const t = v / 0.14;
      rx = THREE.MathUtils.lerp(0.565, 0.625, Math.sin(t * Math.PI * 0.5));
      rz = THREE.MathUtils.lerp(0.285, 0.325, Math.sin(t * Math.PI * 0.5));
    } else if (v < 0.78) {
      const t = (v - 0.14) / 0.64;
      const ease = t * t * (3 - 2 * t);
      rx = THREE.MathUtils.lerp(0.625, 0.675, ease);
      rz = THREE.MathUtils.lerp(0.325, 0.352, Math.sin(t * Math.PI * 0.7));
    } else {
      const t = (v - 0.78) / 0.22;
      const dome = Math.pow(t, 1.5);
      rx = THREE.MathUtils.lerp(0.675, 0.265, dome);
      rz = THREE.MathUtils.lerp(0.345, 0.215, Math.pow(t, 1.2));
    }

    const shoulderBand = smooth(0.75, 1.0, v);
    const chestBand = smooth(0.4, 0.78, v) * (1 - smooth(0.84, 0.98, v));
    const blousonWeight = smooth(0.08, 0.24, v) * (1 - smooth(0.45, 0.78, v));

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const frontness = Math.max(0, sinT);
      const backness = Math.max(0, -sinT);
      const sideness = Math.abs(cosT);

      const chestBulge = 0.036 * Math.pow(frontness, 1.55) * chestBand;
      const backBlade = 0.028 * Math.pow(backness, 1.7) * chestBand;
      const blousonBulge = 0.018 * blousonWeight;

      const neckTarget = sampleCrewNeckPoint(theta, torsoHeight);
      const baseY = v * torsoHeight;
      const shoulderSlope =
        -0.075 * Math.pow(sideness, 2.0) * smooth(0.72, 0.92, v) * (1 - smooth(0.92, 1.0, v));
      const y = THREE.MathUtils.lerp(
        baseY + shoulderSlope,
        neckTarget.y + 0.02,
        Math.pow(shoulderBand, 1.65)
      );

      // Calm chest print canvas while keeping authentic heavyweight fleece folds along sides & waist
      const printCalm = 1 - 0.62 * Math.pow(frontness, 1.4) * smooth(0.44, 0.82, v);
      const waistFolds =
        (1 - shoulderBand) *
        printCalm *
        (0.014 * Math.sin(theta * 5 + 0.4 + v * 2.4) +
          0.008 * Math.sin(theta * 8 - 1.1 - v * 3.0));

      const armDistX = Math.abs(Math.abs(cosT) - 0.85);
      const armDistV = v - 0.68;
      const underarmZone = Math.exp(-(armDistX * armDistX * 13 + armDistV * armDistV * 22));
      const tensionCrease =
        underarmZone * 0.016 * Math.sin((Math.abs(cosT) * 12 - v * 15) * 1.1);

      const radialFold = waistFolds + tensionCrease + blousonBulge;

      const x = (rx + radialFold) * cosT;
      const zShift = THREE.MathUtils.lerp(0.0, 0.02, shoulderBand);
      const z = (rz + chestBulge + backBlade + radialFold) * sinT + zShift;

      positions.push(x, y, z);
      uvs.push(u * 2.2, v * 1.7);

      const foldShadow = Math.max(-0.08, Math.min(0.04, (waistFolds + tensionCrease) * 4.0));
      const underarmAo = -0.1 * underarmZone * Math.pow(sideness, 1.5);
      const collarShadow = -0.07 * Math.pow(shoulderBand, 2.8);
      const hemShadow = -0.06 * Math.pow(1 - v, 4.5);
      const ao = Math.max(
        0.72,
        Math.min(1.03, 0.98 + foldShadow + underarmAo + collarShadow + hemShadow)
      );
      colors.push(ao, ao, ao);
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * (radialSegs + 1) + ix;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Full-length anatomically lofted drop-shoulder hoodie sleeve with relaxed elbow crease
 * folds and a snug 1x1 ribbed hollow wrist cuff.
 */
function createSculptedLongSleeveGeometry(side: -1 | 1): {
  sleeveGeo: THREE.BufferGeometry;
  cuffGeo: THREE.BufferGeometry;
} {
  const buildLoftedTube = (
    curve: THREE.CatmullRomCurve3,
    lengthSegs: number,
    radialSegs: number,
    radiusFn: (t: number) => [number, number],
    foldStrength: number,
    isCuff: boolean
  ) => {
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const points = curve.getSpacedPoints(lengthSegs);
    const tangents: THREE.Vector3[] = [];
    for (let i = 0; i <= lengthSegs; i++) {
      tangents.push(curve.getTangent(i / lengthSegs).normalize());
    }

    const worldZ = new THREE.Vector3(0, 0, 1);
    const binormal = new THREE.Vector3();
    const normal = new THREE.Vector3();

    for (let i = 0; i <= lengthSegs; i++) {
      const t = i / lengthSegs;
      const center = points[i];
      const tan = tangents[i];
      binormal.crossVectors(tan, worldZ).normalize();
      if (binormal.lengthSq() < 0.01) binormal.set(0, 1, 0);
      normal.crossVectors(binormal, tan).normalize();

      const [rA, rB] = radiusFn(t);
      const isInner = isCuff && t > 0.78;

      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const angle = u * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        // Relaxed fleece stacking creases near elbow & lower forearm
        const elbowCrease =
          foldStrength *
          (0.012 * Math.sin(t * Math.PI * 7.5 + angle * 2.0) * Math.sin(t * Math.PI) +
            0.007 * Math.sin(angle * 4 + t * 5.0));

        const lx = (rA + elbowCrease) * cosA;
        const lz = (rB + elbowCrease) * sinA;

        positions.push(
          center.x + binormal.x * lx + normal.x * lz,
          center.y + binormal.y * lx + normal.y * lz,
          center.z + binormal.z * lx + normal.z * lz
        );
        uvs.push(u * 1.2, t * (isCuff ? 0.35 : 1.55));

        const ao = isInner
          ? THREE.MathUtils.lerp(0.82, 0.3, (t - 0.78) / 0.22)
          : Math.max(0.8, Math.min(1.03, 0.98 + elbowCrease * 3.8));
        colors.push(ao, ao, ao);
      }
    }

    for (let i = 0; i < lengthSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * (radialSegs + 1) + j;
        const b = a + 1;
        const c = a + (radialSegs + 1);
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const sleeveCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.48, 1.37, -0.01),
    new THREE.Vector3(side * 0.72, 1.24, 0.01),
    new THREE.Vector3(side * 0.84, 0.86, 0.03),
    new THREE.Vector3(side * 0.88, 0.44, 0.055),
    new THREE.Vector3(side * 0.89, 0.17, 0.065),
  ]);

  const cuffCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.89, 0.20, 0.064),
    new THREE.Vector3(side * 0.90, 0.04, 0.072),
    // Hollow inward return lip
    new THREE.Vector3(side * 0.89, 0.11, 0.068),
  ]);

  const sleeveGeo = buildLoftedTube(
    sleeveCurve,
    34,
    34,
    (t) => {
      // Generous streetwear armhole tapering gently with soft forearm blouson before cuff
      const blouson = Math.sin(Math.pow(t, 1.8) * Math.PI) * 0.025;
      const rA = THREE.MathUtils.lerp(0.255, 0.155, Math.pow(t, 0.78)) + blouson;
      const rB = THREE.MathUtils.lerp(0.225, 0.145, Math.pow(t, 0.78)) + blouson;
      return [rA, rB];
    },
    1.0,
    false
  );

  const cuffGeo = buildLoftedTube(
    cuffCurve,
    12,
    28,
    (t) => {
      if (t > 0.78) {
        const inner = (t - 0.78) / 0.22;
        return [
          THREE.MathUtils.lerp(0.128, 0.112, inner),
          THREE.MathUtils.lerp(0.12, 0.106, inner),
        ];
      }
      const outer = t / 0.78;
      return [
        THREE.MathUtils.lerp(0.145, 0.128, outer),
        THREE.MathUtils.lerp(0.136, 0.12, outer),
      ];
    },
    0.0,
    true
  );

  return { sleeveGeo, cuffGeo };
}

/**
 * Contoured body-hugging kangaroo pouch pocket lofted cleanly onto the front belly ellipse.
 */
function createContouredKangarooPocketGeometry(): THREE.BufferGeometry {
  const segX = 28;
  const segY = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = bottom stitched onto waistband, 1 = top horizontal seam
    const y = THREE.MathUtils.lerp(0.18, 0.62, v);
    // Classic trapezoidal kangaroo pouch silhouette (wider at bottom, angled hand openings)
    const halfWidth = THREE.MathUtils.lerp(0.41, 0.275, Math.pow(v, 0.92));

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0..1 across pocket width
      const s = u * 2 - 1; // -1..1
      const x = s * halfWidth;

      // Follow the underlying elliptical torso front curvature + gentle double-layer fleece puff
      const theta = Math.asin(Math.max(-0.92, Math.min(0.92, x / 0.64)));
      const baseZ = Math.cos(theta) * 0.345;
      const edgeTaper = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85);
      const puff = 0.032 * Math.pow(Math.max(0, edgeTaper), 0.55) + 0.012;

      positions.push(x, y, baseZ + puff);
      uvs.push(u * 0.8, v * 0.55);
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Structured double-lined streetwear pullover hood sculpted with a natural rear cowl drape
 * and thick folded rim around the collar (no primitive sphere/torus look).
 */
function createSculptedHoodGeometry(torsoHeight: number): THREE.BufferGeometry {
  const segU = 48; // around neck/hood opening
  const segV = 20; // from base collar seam up over structured cowl rim & back into inner lining
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = shoulder base, 0.55 = outer hood crown, 1.0 = inner recessed lining
    const isInner = v > 0.62;
    const outerT = Math.min(1, v / 0.62);
    const innerT = isInner ? (v - 0.62) / 0.38 : 0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2; // PI/2 = front crossover, -PI/2 = rear hood crown
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const backness = Math.max(0, -sinT);
      const frontness = Math.max(0, sinT);

      // Hood rises higher in the back/sides and dips cleanly into a thick crossover collar in front
      const riseProfile = Math.sin(outerT * Math.PI * 0.52);
      const hoodHeight = THREE.MathUtils.lerp(0.11, 0.34, Math.pow(backness, 0.72)) * riseProfile;
      const frontDip = -0.11 * Math.pow(frontness, 1.5);

      const baseRx = THREE.MathUtils.lerp(0.32, 0.285, outerT);
      const baseRz = THREE.MathUtils.lerp(0.23, 0.265, outerT) + 0.085 * backness * riseProfile;

      // Natural thick double-lined fold roll at hood opening
      const rimScale = isInner ? THREE.MathUtils.lerp(0.95, 0.78, innerT) : 1.0;
      const rimDrop = isInner ? innerT * 0.22 : 0;
      const rearBackShift = -0.055 * riseProfile - 0.05 * backness * riseProfile;

      // Subtle organic cloth ripple along hood cowl
      const cowlFold = 0.01 * Math.sin(theta * 4 + outerT * 3.5) * (1 - frontness * 0.7);

      const x = (baseRx + cowlFold) * cosT * rimScale;
      const z = (baseRz + cowlFold) * sinT * rimScale + rearBackShift + 0.015;
      const y = torsoHeight - 0.05 + hoodHeight + frontDip - rimDrop;

      positions.push(x, y, z);
      uvs.push(u * 1.4, v * 0.9);

      const ao = isInner
        ? THREE.MathUtils.lerp(0.84, 0.36, innerT)
        : Math.max(0.78, Math.min(1.02, 0.96 + cowlFold * 3.0 - 0.08 * (1 - outerT)));
      colors.push(ao, ao, ao);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 2. PHOTOREALISTIC 3D 420GSM HEAVYWEIGHT PULLOVER HOODIE (Ghost-Mannequin Sculpted Assembly) */
export function buildHoodieModel(
  cottonPbr: CottonJerseyPBRMaps,
  ribNormalMap: THREE.CanvasTexture,
  fabricBump: THREE.CanvasTexture,
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();
  const torsoHeight = 1.66;

  const computeSheenColor = (base: THREE.Color) => {
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const liftedL = Math.min(0.92, hsl.l + (hsl.l < 0.25 ? 0.32 : 0.16));
    return new THREE.Color().setHSL(hsl.h, Math.min(0.26, hsl.s * 0.5), liftedL);
  };

  const baseColor = new THREE.Color(initialColorHex);

  const fleeceMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    vertexColors: true,
    roughness: 0.94,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    bumpMap: fabricBump,
    bumpScale: 0.012,
    sheen: 0.92,
    sheenRoughness: 0.68,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const pocketMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.94,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    sheen: 0.88,
    sheenRoughness: 0.7,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const ribMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.96,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: ribNormalMap,
    normalScale: new THREE.Vector2(0.92, 0.92),
    sheen: 0.78,
    sheenRoughness: 0.72,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const eyeletMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    metalness: 0.88,
    roughness: 0.26,
  });

  // Floating ghost-mannequin posture hovering cleanly above studio turntable shadow
  const hoodie = new THREE.Group();
  hoodie.position.y = 0.22;
  group.add(hoodie);

  // 1) High-res anatomically sculpted heavyweight fleece torso
  const torsoGeo = createRealisticHoodieTorsoGeometry();
  const torso = new THREE.Mesh(torsoGeo, fleeceMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  hoodie.add(torso);

  // 2) Thick 1x1 ribbed bottom waistband hugging the hem contour
  const waistGeo = new THREE.CylinderGeometry(0.585, 0.565, 0.16, 48, 1, true);
  waistGeo.scale(1, 1, 0.51);
  const waistband = new THREE.Mesh(waistGeo, ribMat);
  waistband.position.y = 0.08;
  waistband.castShadow = true;
  waistband.receiveShadow = true;
  hoodie.add(waistband);

  // 3) Sculpted double-lined streetwear hood cowl + subtle front metal eyelets
  const hoodMesh = new THREE.Mesh(createSculptedHoodGeometry(torsoHeight), fleeceMat);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  hoodie.add(hoodMesh);

  [-1, 1].forEach((side) => {
    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0055, 10, 20), eyeletMetalMat);
    eyelet.position.set(side * 0.085, torsoHeight - 0.125, 0.245);
    eyelet.rotation.y = side * 0.22;
    hoodie.add(eyelet);
  });

  // 4) Body-hugging contoured kangaroo pouch pocket + double-needle top seam lip
  const pocket = new THREE.Mesh(createContouredKangarooPocketGeometry(), pocketMat);
  pocket.castShadow = true;
  pocket.receiveShadow = true;
  hoodie.add(pocket);

  // 5 & 6) Anatomically lofted full-length drop-shoulder sleeves + ribbed hollow wrist cuffs
  ([-1, 1] as const).forEach((side) => {
    const { sleeveGeo, cuffGeo } = createSculptedLongSleeveGeometry(side);
    const sleeve = new THREE.Mesh(sleeveGeo, fleeceMat);
    sleeve.castShadow = true;
    sleeve.receiveShadow = true;
    hoodie.add(sleeve);

    const cuff = new THREE.Mesh(cuffGeo, ribMat);
    cuff.castShadow = true;
    cuff.receiveShadow = true;
    hoodie.add(cuff);
  });

  // 7) Fold-conforming DecalGeometry chest print with Dynamic Shadow Overlay System (hood overhang + fleece drape + pocket seam)
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.74,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.48, 0.48),
    sheen: 0.34,
    sheenRoughness: 0.76,
    sheenColor: computeSheenColor(baseColor),
    transparent: true,
    alphaTest: 0.004,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'hoodie',
    shadowOverlayMap,
    baseColor
  );

  const decalProxyMesh = new THREE.Mesh(torsoGeo);
  decalProxyMesh.updateMatrixWorld(true);

  const buildHoodieChestDecal = (scale: number, offsetX: number, offsetY: number) => {
    const decalW = 0.64 * scale;
    const decalH = 0.64 * scale;
    const decalPos = new THREE.Vector3(offsetX * 0.2, 1.14 - offsetY * 0.2, 0.36);
    const decalOri = new THREE.Euler(0, 0, 0);
    const decalSize = new THREE.Vector3(decalW, decalH, 0.46);
    return new DecalGeometry(decalProxyMesh, decalPos, decalOri, decalSize);
  };

  const artworkMesh = new THREE.Mesh(buildHoodieChestDecal(0.96, 0, 0), artworkMat);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  hoodie.add(artworkMesh);

  let lastDecalKey = '0.96|0|0';

  return {
    id: 'hoodie',
    group,
    primaryMaterials: [fleeceMat, pocketMat, ribMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos: new THREE.Vector3(0, 1.14, 0.36),
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.2,
    offsetRangeY: 0.2,
    focusY: 1.08,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const key = `${scale.toFixed(3)}|${offsetX.toFixed(3)}|${offsetY.toFixed(3)}`;
      if (key === lastDecalKey) return;
      lastDecalKey = key;
      const oldGeo = artworkMesh.geometry;
      artworkMesh.geometry = buildHoodieChestDecal(scale, offsetX, offsetY);
      oldGeo.dispose();
    },
    onColorChange(color: THREE.Color) {
      fleeceMat.color.copy(color);
      pocketMat.color.copy(color);
      ribMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
      const sheenCol = computeSheenColor(color);
      fleeceMat.sheenColor.copy(sheenCol);
      pocketMat.sheenColor.copy(sheenCol);
      ribMat.sheenColor.copy(sheenCol);
      artworkMat.sheenColor.copy(sheenCol);
    },
  };
}

/** 3. COMPOSITE 3D STUDIO CERAMIC MUG (7 distinct parts via LatheGeometry & TubeGeometry, pivoted bottom-center) */
export function buildMugModel(
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();
  const baseColor = new THREE.Color(initialColorHex);

  const ceramicGlazeMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.78,
    clearcoatRoughness: 0.16,
  });

  const stonewareFootMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c8bfb4'),
    roughness: 0.92,
    metalness: 0.02,
  });

  const interiorDarkMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#131922'),
    roughness: 0.2,
    metalness: 0.05,
    clearcoat: 0.85,
  });

  // 1) LatheGeometry precision ceramic cylinder with rounded rim lip & hollow cavity
  const lathePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.5, 0.04),
    new THREE.Vector2(0.56, 0.07),
    new THREE.Vector2(0.59, 0.14),
    new THREE.Vector2(0.6, 1.26),
    new THREE.Vector2(0.595, 1.32),
    new THREE.Vector2(0.565, 1.345),
    new THREE.Vector2(0.535, 1.32),
    new THREE.Vector2(0.525, 0.14),
    new THREE.Vector2(0.0, 0.13),
  ];
  const mugBodyGeo = new THREE.LatheGeometry(lathePoints, 56);
  const mugBody = new THREE.Mesh(mugBodyGeo, ceramicGlazeMat);
  mugBody.castShadow = true;
  mugBody.receiveShadow = true;
  group.add(mugBody);

  // 2) Unglazed ceramic bottom foot ring grounded flush at y = 0
  const footRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.51, 0.036, 14, 48),
    stonewareFootMat
  );
  footRing.rotation.x = Math.PI / 2;
  footRing.position.y = 0.036;
  footRing.receiveShadow = true;
  group.add(footRing);

  // 3) Smooth interior liner glaze wall
  const innerLiner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.51, 1.15, 42, 1, true),
    interiorDarkMat
  );
  innerLiner.position.y = 0.72;
  innerLiner.material.side = THREE.BackSide;
  group.add(innerLiner);

  // 4) Ergonomic sculpted C-handle via CatmullRomCurve3 + TubeGeometry
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.57, 1.06, 0),
    new THREE.Vector3(0.88, 1.04, 0),
    new THREE.Vector3(1.02, 0.72, 0),
    new THREE.Vector3(0.88, 0.36, 0),
    new THREE.Vector3(0.57, 0.32, 0),
  ]);
  const handleGeo = new THREE.TubeGeometry(handleCurve, 36, 0.072, 16, false);
  const handle = new THREE.Mesh(handleGeo, ceramicGlazeMat);
  handle.scale.set(1, 1, 0.78);
  handle.castShadow = true;
  handle.receiveShadow = true;
  group.add(handle);

  // 5 & 6) Handle attachment ceramic fillet collars
  [1.05, 0.33].forEach((yPos) => {
    const fillet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.115, 0.06, 20),
      ceramicGlazeMat
    );
    fillet.rotation.z = Math.PI / 2;
    fillet.position.set(0.59, yPos, 0);
    group.add(fillet);
  });

  // 7) Curvature-compensated kiln-glazed cylindrical artwork wrap sleeve (exact 1:1 arc-length to height!)
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.78,
    clearcoatRoughness: 0.16,
    transparent: true,
    alphaTest: 0.004,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'mug',
    shadowOverlayMap,
    baseColor
  );

  const MUG_WRAP_RADIUS = 0.605;
  const BASE_PRINT_HEIGHT = 0.78;
  const baseArtworkPos = new THREE.Vector3(0, 0.72, 0);
  shadowOverlayUniforms.uLocalTransform.value.set(0, baseArtworkPos.y, 1, 1);

  /**
   * Builds an isometric 1:1 cylindrical wrap where physical surface arc-width (R * arcAngle)
   * equals exact printHeight — eliminating the horizontal stretching caused by fixed wide arcs
   * and preventing elliptical distortion when scaling!
   */
  const buildMugWrapGeometry = (scale: number) => {
    const printHeight = Math.min(1.04, Math.max(0.32, BASE_PRINT_HEIGHT * scale));
    // Exact 1:1 arc-length ratio on the cylinder surface (arcLength = R * theta === printHeight)
    const arcAngle = Math.min(Math.PI * 1.15, printHeight / MUG_WRAP_RADIUS);
    return new THREE.CylinderGeometry(
      MUG_WRAP_RADIUS,
      MUG_WRAP_RADIUS,
      printHeight,
      56,
      1,
      true,
      -arcAngle / 2,
      arcAngle
    );
  };

  const artworkMesh = new THREE.Mesh(buildMugWrapGeometry(0.96), artworkMat);
  artworkMesh.position.copy(baseArtworkPos);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  group.add(artworkMesh);

  let lastScaleKey = '0.960';

  // Slight angle so both front wrap & handle read cinematically
  group.rotation.y = -0.18;

  return {
    id: 'mug',
    group,
    primaryMaterials: [ceramicGlazeMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos,
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.35, // maps to cylindrical rotation.y on mug
    offsetRangeY: 0.16,
    focusY: 0.72,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const scaleKey = scale.toFixed(3);
      if (scaleKey !== lastScaleKey) {
        lastScaleKey = scaleKey;
        const oldGeo = artworkMesh.geometry;
        artworkMesh.geometry = buildMugWrapGeometry(scale);
        oldGeo.dispose();
      }
      // Keep scale strictly (1,1,1) so cylinder radius stays flush at 0.605 everywhere
      artworkMesh.scale.set(1, 1, 1);
      // Wrap cleanly around cylinder surface while staying clear of the handle at +PI/2
      const rotY = Math.max(-1.05, Math.min(0.68, offsetX * 1.1));
      const clampedY = Math.max(0.56, Math.min(0.88, baseArtworkPos.y - offsetY * 0.16));
      artworkMesh.rotation.y = rotY;
      artworkMesh.position.set(0, clampedY, 0);
      shadowOverlayUniforms.uLocalTransform.value.set(rotY, clampedY, 1, 1);
    },
    onColorChange(color: THREE.Color) {
      ceramicGlazeMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
    },
  };
}

/** 4. COMPOSITE 3D ARMOR PHONE CASE (10 distinct parts with tri-lens optical array, pivoted bottom-center) */
export function buildPhoneCaseModel(
  matteGrain: THREE.CanvasTexture,
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();
  const baseColor = new THREE.Color(initialColorHex);

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.56,
    metalness: 0.08,
    clearcoat: 0.18,
    bumpMap: matteGrain,
    bumpScale: 0.008,
  });

  const bumperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#18202c'),
    metalness: 0.72,
    roughness: 0.3,
  });

  const titaniumRingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    metalness: 0.94,
    roughness: 0.18,
  });

  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#09131c'),
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  // 1) Sleek studio display easel foot so phone stands upright flush at y=0
  const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.34), bumperMat);
  cradle.position.set(0, 0.035, 0);
  cradle.castShadow = true;
  cradle.receiveShadow = true;
  group.add(cradle);

  const phoneBody = new THREE.Group();
  phoneBody.position.set(0, 0.96, 0);
  phoneBody.rotation.x = -0.07; // Subtle showcase tilt
  group.add(phoneBody);

  // 2) Beveled matte polycarbonate back shell
  const caseShape = createRoundedRectShape(0.92, 1.82, 0.16);
  const caseGeo = new THREE.ExtrudeGeometry(caseShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 4,
  });
  caseGeo.center();
  const caseMesh = new THREE.Mesh(caseGeo, shellMat);
  caseMesh.castShadow = true;
  caseMesh.receiveShadow = true;
  phoneBody.add(caseMesh);

  // 3) Dark anodized shock bumper side chassis
  const screenPlateShape = createRoundedRectShape(0.86, 1.76, 0.13);
  const screenGeo = new THREE.ExtrudeGeometry(screenPlateShape, {
    depth: 0.03,
    bevelEnabled: false,
  });
  screenGeo.center();
  const frontGlass = new THREE.Mesh(screenGeo, lensGlassMat);
  frontGlass.position.z = -0.068;
  phoneBody.add(frontGlass);

  // 4 & 5) Tactile machined side buttons (power + volume rockers)
  const powerBtn = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.2, 0.04), titaniumRingMat);
  powerBtn.position.set(-0.485, 0.18, 0);
  phoneBody.add(powerBtn);

  [0.28, 0.06].forEach((btnY) => {
    const volBtn = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.14, 0.04), titaniumRingMat);
    volBtn.position.set(0.485, btnY, 0);
    phoneBody.add(volBtn);
  });

  // 6) Raised precision camera island housing
  const islandShape = createRoundedRectShape(0.4, 0.42, 0.09);
  const islandGeo = new THREE.ExtrudeGeometry(islandShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  islandGeo.center();
  const cameraIsland = new THREE.Mesh(islandGeo, bumperMat);
  cameraIsland.position.set(-0.2, 0.62, 0.088);
  cameraIsland.castShadow = true;
  phoneBody.add(cameraIsland);

  // 7, 8 & 9) Three machined optical lens bezels + sapphire lens cores
  const lensPositions: Array<[number, number]> = [
    [-0.29, 0.71],
    [-0.29, 0.52],
    [-0.11, 0.615],
  ];
  lensPositions.forEach(([lx, ly]) => {
    const bezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.076, 0.045, 28),
      titaniumRingMat
    );
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, ly, 0.118);
    phoneBody.add(bezel);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.048, 24),
      lensGlassMat
    );
    glass.rotation.x = Math.PI / 2;
    glass.position.set(lx, ly, 0.12);
    phoneBody.add(glass);
  });

  // 10) LED flash + LiDAR accent dots
  const flash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.016, 16),
    new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: '#fbbf24',
      emissiveIntensity: 0.25,
      roughness: 0.2,
    })
  );
  flash.rotation.x = Math.PI / 2;
  flash.position.set(-0.11, 0.74, 0.114);
  phoneBody.add(flash);

  // Back-panel UV print artwork mesh with camera-island & edge-bevel Dynamic Shadow Overlay
  const artworkMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.48,
    metalness: 0.04,
    transparent: true,
    alphaTest: 0.004,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'phonecase',
    shadowOverlayMap,
    baseColor
  );

  const artworkMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.76), artworkMat);
  const baseArtworkPos = new THREE.Vector3(0, -0.18, 0.082);
  artworkMesh.position.copy(baseArtworkPos);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  phoneBody.add(artworkMesh);

  shadowOverlayUniforms.uLocalTransform.value.set(baseArtworkPos.x, baseArtworkPos.y, 1, 1);

  return {
    id: 'phonecase',
    group,
    primaryMaterials: [shellMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos,
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.14,
    offsetRangeY: 0.24,
    focusY: 0.98,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const px = baseArtworkPos.x + offsetX * 0.14;
      const py = baseArtworkPos.y - offsetY * 0.24;
      artworkMesh.scale.set(scale, scale, 1);
      artworkMesh.position.set(px, py, baseArtworkPos.z);
      shadowOverlayUniforms.uLocalTransform.value.set(px, py, scale, scale);
    },
    onColorChange(color: THREE.Color) {
      shellMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
    },
  };
}

/** 5. COMPOSITE 3D STRUCTURED 6-PANEL STUDIO TWILL CAP (7 distinct parts, DecalGeometry crown print) */
export function buildCapModel(
  cottonPbr: CottonJerseyPBRMaps,
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();

  const computeSheenColor = (base: THREE.Color) => {
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const liftedL = Math.min(0.9, hsl.l + (hsl.l < 0.25 ? 0.3 : 0.16));
    return new THREE.Color().setHSL(hsl.h, Math.min(0.25, hsl.s * 0.5), liftedL);
  };

  const baseColor = new THREE.Color(initialColorHex);

  const twillMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    vertexColors: true,
    roughness: 0.9,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    sheen: 0.82,
    sheenRoughness: 0.65,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const brimMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.88,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    sheen: 0.72,
    sheenRoughness: 0.68,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const sweatbandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#101520'),
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const claspMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    metalness: 0.9,
    roughness: 0.24,
  });

  const cap = new THREE.Group();
  cap.position.set(0, 0.14, -0.08);
  group.add(cap);

  // 1) Sculpted 6-panel structured crown dome with subtle panel seams & buckram front rise
  const crownGeo = (() => {
    const segU = 72;
    const segV = 36;
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = base sweatband rim, 1 = apex button
      const phi = v * (Math.PI * 0.5);
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const theta = u * Math.PI * 2; // PI/2 = front (+Z), -PI/2 = rear (-Z)
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Structured baseball crown: fuller upright front buckram panel, organic rounded back
        const frontness = Math.max(0, sinT);
        const buckramLift = 0.09 * Math.pow(frontness, 1.35) * Math.sin(v * Math.PI * 0.85);
        // Subtle 6-panel stitched seam indentations
        const panelSeam = -0.008 * Math.pow(Math.abs(Math.cos(theta * 3)), 14) * (1 - v * 0.4);

        const rx = (0.64 + panelSeam) * Math.pow(cosP, 0.82);
        const rz = (0.71 + buckramLift * 0.45 + panelSeam) * Math.pow(cosP, 0.82);
        const y = (0.72 + buckramLift) * Math.pow(sinP, 0.88);

        positions.push(rx * cosT, y, rz * sinT);
        uvs.push(u * 2.0, v * 1.4);

        const seamAo = panelSeam * 6.5;
        const rimAo = -0.08 * Math.pow(1 - v, 3.5);
        const ao = Math.max(0.76, Math.min(1.02, 0.98 + seamAo + rimAo));
        colors.push(ao, ao, ao);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  })();

  const crown = new THREE.Mesh(crownGeo, twillMat);
  crown.castShadow = true;
  crown.receiveShadow = true;
  cap.add(crown);

  // 2) Curved structured visor brim extending smoothly forward (+Z)
  const brimGeo = (() => {
    const segU = 44; // across left-to-right arc
    const segV = 16; // from crown root to visor tip
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = root seam, 1 = front visor lip
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU; // 0..1 across width
        const s = u * 2 - 1; // -1..1
        const arcTheta = Math.PI * 0.5 + s * 1.02;
        const rootX = 0.635 * Math.cos(arcTheta);
        const rootZ = 0.705 * Math.sin(arcTheta);

        // Taper brim extension forward (longest at center s=0, curving cleanly at sides)
        const forwardReach = 0.64 * Math.pow(Math.max(0, Math.cos(s * Math.PI * 0.48)), 0.72);
        const x = rootX * (1 + 0.05 * v);
        const z = rootZ + forwardReach * v;
        // Authentic arched baseball cap visor curve (drops down gently at edges & forward tip)
        const archDrop = -0.145 * Math.pow(Math.abs(s), 1.85) * v - 0.045 * v;
        const y = 0.012 + archDrop;

        positions.push(x, y, z);
        uvs.push(u * 1.3, v * 0.9);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  })();

  const brim = new THREE.Mesh(brimGeo, brimMat);
  brim.castShadow = true;
  brim.receiveShadow = true;
  cap.add(brim);

  // 3) Top crown squatchee button
  const topButton = new THREE.Mesh(new THREE.SphereGeometry(0.068, 22, 14), brimMat);
  topButton.scale.set(1.0, 0.45, 1.0);
  topButton.position.set(0, 0.725, 0);
  topButton.castShadow = true;
  cap.add(topButton);

  // 4) Stitched ventilation eyelets on upper panels
  [0.52, 2.62, -0.7, -2.44].forEach((ang) => {
    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16), brimMat);
    eyelet.position.set(Math.cos(ang) * 0.42, 0.56, Math.sin(ang) * 0.47);
    eyelet.lookAt(Math.cos(ang) * 1.2, 1.1, Math.sin(ang) * 1.2);
    cap.add(eyelet);
  });

  // 5) Dark interior sweatband liner rim
  const sweatband = new THREE.Mesh(
    new THREE.CylinderGeometry(0.615, 0.625, 0.14, 48, 1, true),
    sweatbandMat
  );
  sweatband.scale.set(1, 1, 1.1);
  sweatband.position.y = 0.07;
  cap.add(sweatband);

  // 6) Rear adjustable cotton strap & brushed metallic slider clasp
  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.06, -0.66),
    new THREE.Vector3(0, 0.055, -0.725),
    new THREE.Vector3(0.24, 0.06, -0.66),
  ]);
  const strap = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 20, 0.032, 10, false), brimMat);
  strap.scale.set(1, 0.65, 1);
  cap.add(strap);

  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.032), claspMetalMat);
  clasp.position.set(0.05, 0.055, -0.722);
  cap.add(clasp);

  // 7) Curved front-crown DecalGeometry artwork print with 6-panel center seam & brim Dynamic Shadow Overlay
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.74,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    sheen: 0.32,
    sheenRoughness: 0.72,
    sheenColor: computeSheenColor(baseColor),
    transparent: true,
    alphaTest: 0.004,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'cap',
    shadowOverlayMap,
    baseColor
  );

  const decalProxy = new THREE.Mesh(crownGeo);
  decalProxy.updateMatrixWorld(true);

  const buildCapDecal = (scale: number, offsetX: number, offsetY: number) => {
    const decalW = 0.56 * scale;
    const decalH = 0.56 * scale;
    const pos = new THREE.Vector3(offsetX * 0.16, 0.34 - offsetY * 0.14, 0.66);
    const ori = new THREE.Euler(-0.34, 0, 0);
    const size = new THREE.Vector3(decalW, decalH, 0.42);
    return new DecalGeometry(decalProxy, pos, ori, size);
  };

  const artworkMesh = new THREE.Mesh(buildCapDecal(0.96, 0, 0), artworkMat);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  cap.add(artworkMesh);

  let lastDecalKey = '0.96|0|0';

  return {
    id: 'cap',
    group,
    primaryMaterials: [twillMat, brimMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos: new THREE.Vector3(0, 0.34, 0.66),
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.16,
    offsetRangeY: 0.14,
    focusY: 0.54,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const key = `${scale.toFixed(3)}|${offsetX.toFixed(3)}|${offsetY.toFixed(3)}`;
      if (key === lastDecalKey) return;
      lastDecalKey = key;
      const oldGeo = artworkMesh.geometry;
      artworkMesh.geometry = buildCapDecal(scale, offsetX, offsetY);
      oldGeo.dispose();
    },
    onColorChange(color: THREE.Color) {
      twillMat.color.copy(color);
      brimMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
      const sheenCol = computeSheenColor(color);
      twillMat.sheenColor.copy(sheenCol);
      brimMat.sheenColor.copy(sheenCol);
      artworkMat.sheenColor.copy(sheenCol);
    },
  };
}

/** 6. COMPOSITE 3D HEAVYWEIGHT 340GSM COTTON CANVAS TOTE BAG (6 distinct parts, DecalGeometry print) */
export function buildToteModel(
  cottonPbr: CottonJerseyPBRMaps,
  fabricBump: THREE.CanvasTexture,
  shadowOverlayMap: THREE.Texture,
  initialColorHex: string
): ProductModelHandle {
  const group = new THREE.Group();

  const computeSheenColor = (base: THREE.Color) => {
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const liftedL = Math.min(0.9, hsl.l + (hsl.l < 0.25 ? 0.28 : 0.14));
    return new THREE.Color().setHSL(hsl.h, Math.min(0.24, hsl.s * 0.5), liftedL);
  };

  const baseColor = new THREE.Color(initialColorHex);

  const canvasMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    vertexColors: true,
    roughness: 0.94,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    bumpMap: fabricBump,
    bumpScale: 0.015,
    sheen: 0.74,
    sheenRoughness: 0.74,
    sheenColor: computeSheenColor(baseColor),
    side: THREE.DoubleSide,
  });

  const strapMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.92,
    roughnessMap: cottonPbr.roughnessMap,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    sheen: 0.68,
    sheenRoughness: 0.76,
    sheenColor: computeSheenColor(baseColor),
  });

  const innerCavityMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().multiplyScalar(0.32),
    roughness: 0.98,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const tote = new THREE.Group();
  tote.position.y = 0.03;
  group.add(tote);

  // 1) Sculpted gusseted heavyweight cotton canvas bag body (superellipse cross-section + drape ripples)
  const bagHeight = 1.38;
  const bagGeo = (() => {
    const segU = 84;
    const segV = 44;
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = bottom gusset floor, 1 = top hem opening
      const y = v * bagHeight;

      // Slight graceful taper wider toward top opening; fuller bottom gusset depth
      const halfW = THREE.MathUtils.lerp(0.61, 0.68, Math.pow(v, 0.85));
      const halfD = THREE.MathUtils.lerp(0.24, 0.165, Math.pow(v, 0.72));
      const cornerExp = THREE.MathUtils.lerp(0.42, 0.56, v);

      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const theta = u * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Superellipse rounded rectangle for crisp canvas bag walls
        const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), cornerExp);
        const sz = Math.sign(sinT) * Math.pow(Math.abs(sinT), cornerExp);

        // Subtle realistic canvas drape creases near lower corners (calm center print canvas)
        const frontCalm = 1 - 0.75 * Math.pow(Math.max(0, sinT), 2) * Math.sin(v * Math.PI);
        const crease =
          frontCalm *
          (1 - v * 0.65) *
          (0.013 * Math.sin(theta * 6 + v * 3.2) + 0.007 * Math.cos(theta * 10 - v * 2.1));

        // Slight inward gusset pinch along sides
        const sidePinch = -0.025 * Math.pow(Math.abs(cosT), 4) * Math.sin(v * Math.PI);

        const x = (halfW + sidePinch + crease) * sx;
        const z = (halfD + crease) * sz;

        positions.push(x, y, z);
        uvs.push(u * 2.4, v * 1.5);

        const bottomAo = -0.08 * Math.pow(1 - v, 4.0);
        const creaseAo = Math.max(-0.07, Math.min(0.04, crease * 4.2));
        const ao = Math.max(0.76, Math.min(1.03, 0.98 + bottomAo + creaseAo));
        colors.push(ao, ao, ao);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  })();

  const bagMesh = new THREE.Mesh(bagGeo, canvasMat);
  bagMesh.castShadow = true;
  bagMesh.receiveShadow = true;
  tote.add(bagMesh);

  // 2) Gusseted flat bottom base plate so bag rests flush on turntable
  const bottomShape = createRoundedRectShape(1.18, 0.44, 0.12);
  const bottomGeo = new THREE.ShapeGeometry(bottomShape, 16);
  const bottomMesh = new THREE.Mesh(bottomGeo, strapMat);
  bottomMesh.rotation.x = Math.PI / 2;
  bottomMesh.position.y = 0.005;
  tote.add(bottomMesh);

  // 3) Double-folded top hem rim + dark shadowed interior cavity liner
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const theta = (i / 48) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const sx = Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.56);
    const sz = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.56);
    rimPts.push(new THREE.Vector3(0.68 * sx, bagHeight, 0.165 * sz));
  }
  const topRim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 64, 0.017, 10, true),
    strapMat
  );
  tote.add(topRim);

  const innerWall = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.55, 0.28), innerCavityMat);
  innerWall.position.y = bagHeight - 0.3;
  tote.add(innerWall);

  // 4 & 5) Front & Rear stitched woven cotton webbing carry handles
  ([-1, 1] as const).forEach((zSide) => {
    const zPos = zSide * 0.168;
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.29, bagHeight - 0.04, zPos),
      new THREE.Vector3(-0.27, bagHeight + 0.34, zPos * 0.92),
      new THREE.Vector3(-0.14, bagHeight + 0.64, zPos * 0.72),
      new THREE.Vector3(0, bagHeight + 0.72, zPos * 0.66),
      new THREE.Vector3(0.14, bagHeight + 0.64, zPos * 0.72),
      new THREE.Vector3(0.27, bagHeight + 0.34, zPos * 0.92),
      new THREE.Vector3(0.29, bagHeight - 0.04, zPos),
    ]);
    const handle = new THREE.Mesh(
      new THREE.TubeGeometry(handleCurve, 44, 0.036, 12, false),
      strapMat
    );
    handle.scale.set(1, 1, 0.38);
    handle.castShadow = true;
    handle.receiveShadow = true;
    tote.add(handle);

    // X-box stitch reinforcement anchor tabs
    ([-1, 1] as const).forEach((xSide) => {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.018), strapMat);
      tab.position.set(xSide * 0.29, bagHeight - 0.075, zSide * 0.172);
      tote.add(tab);
    });
  });

  // 6) Fold-conforming DecalGeometry front canvas print with strap & gusset Dynamic Shadow Overlay
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.78,
    metalness: 0.0,
    normalMap: cottonPbr.normalMap,
    normalScale: new THREE.Vector2(0.52, 0.52),
    sheen: 0.3,
    sheenRoughness: 0.78,
    sheenColor: computeSheenColor(baseColor),
    transparent: true,
    alphaTest: 0.004,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'tote',
    shadowOverlayMap,
    baseColor
  );

  const decalProxy = new THREE.Mesh(bagGeo);
  decalProxy.updateMatrixWorld(true);

  const buildToteDecal = (scale: number, offsetX: number, offsetY: number) => {
    const decalW = 0.82 * scale;
    const decalH = 0.82 * scale;
    const pos = new THREE.Vector3(offsetX * 0.22, 0.68 - offsetY * 0.22, 0.22);
    const ori = new THREE.Euler(0, 0, 0);
    const size = new THREE.Vector3(decalW, decalH, 0.38);
    return new DecalGeometry(decalProxy, pos, ori, size);
  };

  const artworkMesh = new THREE.Mesh(buildToteDecal(0.96, 0, 0), artworkMat);
  artworkMesh.receiveShadow = true;
  artworkMesh.castShadow = false;
  tote.add(artworkMesh);

  let lastDecalKey = '0.96|0|0';

  return {
    id: 'tote',
    group,
    primaryMaterials: [canvasMat, strapMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos: new THREE.Vector3(0, 0.68, 0.22),
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX: 0.22,
    offsetRangeY: 0.22,
    focusY: 0.98,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const key = `${scale.toFixed(3)}|${offsetX.toFixed(3)}|${offsetY.toFixed(3)}`;
      if (key === lastDecalKey) return;
      lastDecalKey = key;
      const oldGeo = artworkMesh.geometry;
      artworkMesh.geometry = buildToteDecal(scale, offsetX, offsetY);
      oldGeo.dispose();
    },
    onColorChange(color: THREE.Color) {
      canvasMat.color.copy(color);
      strapMat.color.copy(color);
      shadowOverlayUniforms.uFabricColor.value.copy(color);
      const sheenCol = computeSheenColor(color);
      canvasMat.sheenColor.copy(sheenCol);
      strapMat.sheenColor.copy(sheenCol);
      artworkMat.sheenColor.copy(sheenCol);
      innerCavityMat.color.copy(color).multiplyScalar(0.32);
    },
  };
}

/**
 * 7) GALLERY-FRAMED ARCHIVAL POSTER (standing upright on studio plinth with subtle gallery tilt):
 * - Satin chamfered architectural outer gallery frame (top, bottom, left, right rails + recessed inner lip)
 * - Crisp off-white museum passe-partout mat mount with inner bevel aperture
 * - Recessed 240 GSM cotton rag archival poster sheet wired to color swatches & Dynamic Shadow Overlay
 * - Ultra-subtle museum glass reflection pane + archival kraft backing board, retention clips & hanging wire on reverse
 */
export function buildPosterModel(
  paperGrain: THREE.CanvasTexture,
  shadowOverlayMap: THREE.CanvasTexture,
  initialHex: string
): ProductModelHandle {
  const group = new THREE.Group();
  const baseColor = new THREE.Color(initialHex);

  const outerW = 1.44;
  const outerH = 1.92;
  const frameFace = 0.072;
  const frameDepth = 0.088;
  const innerW = outerW - frameFace * 2; // 1.296
  const innerH = outerH - frameFace * 2; // 1.776
  const matBorder = 0.115;
  const artW = innerW - matBorder * 2; // 1.066
  const artH = innerH - matBorder * 2; // 1.546

  // Pivot standing cleanly on turntable plinth at y = 0 with a subtle gallery lean
  const poster = new THREE.Group();
  poster.position.set(0, outerH * 0.5 + 0.012, 0);
  poster.rotation.x = -0.042;
  group.add(poster);

  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#131823'),
    roughness: 0.36,
    metalness: 0.18,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    bumpMap: paperGrain,
    bumpScale: 0.0025,
  });

  // 4 solid gallery frame rails forming a true recessed rabbet box
  const topRail = new THREE.Mesh(
    new THREE.BoxGeometry(outerW, frameFace, frameDepth),
    frameMat
  );
  topRail.position.set(0, outerH * 0.5 - frameFace * 0.5, 0);
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  poster.add(topRail);

  const bottomRail = new THREE.Mesh(
    new THREE.BoxGeometry(outerW, frameFace, frameDepth),
    frameMat
  );
  bottomRail.position.set(0, -outerH * 0.5 + frameFace * 0.5, 0);
  bottomRail.castShadow = true;
  bottomRail.receiveShadow = true;
  poster.add(bottomRail);

  const leftRail = new THREE.Mesh(
    new THREE.BoxGeometry(frameFace, innerH, frameDepth),
    frameMat
  );
  leftRail.position.set(-outerW * 0.5 + frameFace * 0.5, 0, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  poster.add(leftRail);

  const rightRail = new THREE.Mesh(
    new THREE.BoxGeometry(frameFace, innerH, frameDepth),
    frameMat
  );
  rightRail.position.set(outerW * 0.5 - frameFace * 0.5, 0, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  poster.add(rightRail);

  // Subtle metallic inner spacer accent lining inside the gallery frame
  const spacerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#273042'),
    roughness: 0.42,
    metalness: 0.55,
  });
  const spacerThickness = 0.008;
  const spacerZ = 0.012;
  const hSpacerGeo = new THREE.BoxGeometry(innerW, spacerThickness, 0.022);
  const vSpacerGeo = new THREE.BoxGeometry(spacerThickness, innerH, 0.022);
  const topSp = new THREE.Mesh(hSpacerGeo, spacerMat);
  topSp.position.set(0, innerH * 0.5 - spacerThickness * 0.5, spacerZ);
  const botSp = new THREE.Mesh(hSpacerGeo, spacerMat);
  botSp.position.set(0, -innerH * 0.5 + spacerThickness * 0.5, spacerZ);
  const leftSp = new THREE.Mesh(vSpacerGeo, spacerMat);
  leftSp.position.set(-innerW * 0.5 + spacerThickness * 0.5, 0, spacerZ);
  const rightSp = new THREE.Mesh(vSpacerGeo, spacerMat);
  rightSp.position.set(innerW * 0.5 - spacerThickness * 0.5, 0, spacerZ);
  poster.add(topSp, botSp, leftSp, rightSp);

  // Museum off-white passe-partout mat board with crisp rectangular aperture
  const matShape = new THREE.Shape();
  matShape.moveTo(-innerW * 0.5, -innerH * 0.5);
  matShape.lineTo(innerW * 0.5, -innerH * 0.5);
  matShape.lineTo(innerW * 0.5, innerH * 0.5);
  matShape.lineTo(-innerW * 0.5, innerH * 0.5);
  matShape.closePath();

  const aperture = new THREE.Path();
  aperture.moveTo(-artW * 0.5, -artH * 0.5);
  aperture.lineTo(-artW * 0.5, artH * 0.5);
  aperture.lineTo(artW * 0.5, artH * 0.5);
  aperture.lineTo(artW * 0.5, -artH * 0.5);
  aperture.closePath();
  matShape.holes.push(aperture);

  const matGeo = new THREE.ExtrudeGeometry(matShape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  const matBoardMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e6e3da'),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
    bumpMap: paperGrain,
    bumpScale: 0.002,
  });
  const matBoardMesh = new THREE.Mesh(matGeo, matBoardMaterial);
  matBoardMesh.position.set(0, 0, 0.004);
  matBoardMesh.receiveShadow = true;
  matBoardMesh.castShadow = true;
  poster.add(matBoardMesh);

  // Recessed 240 GSM archival cotton poster paper substrate (responds directly to Color Swatch)
  const posterPaperMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone(),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
    bumpMap: paperGrain,
    bumpScale: 0.0024,
  });
  const posterPaperMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(innerW - 0.01, innerH - 0.01),
    posterPaperMat
  );
  posterPaperMesh.position.set(0, 0, 0.002);
  posterPaperMesh.receiveShadow = true;
  poster.add(posterPaperMesh);

  // Artwork print plane inside the gallery aperture with Dynamic Shadow Overlay & zero-glare archival matte finish
  const artworkMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.05,
    bumpMap: paperGrain,
    bumpScale: 0.0014,
    transparent: true,
    alphaTest: 0.004,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const shadowOverlayUniforms = attachDynamicShadowOverlayMaterial(
    artworkMat,
    'poster',
    shadowOverlayMap,
    baseColor
  );

  const baseArtSize = Math.min(artW, artH) * 0.95;
  const artworkGeo = new THREE.PlaneGeometry(baseArtSize, baseArtSize, 16, 16);
  const artworkMesh = new THREE.Mesh(artworkGeo, artworkMat);
  const baseArtworkPos = new THREE.Vector3(0, 0.01, 0.005);
  artworkMesh.position.copy(baseArtworkPos);
  artworkMesh.receiveShadow = true;
  poster.add(artworkMesh);

  // Ultra-clear anti-reflective museum glazing pane (zero white veil head-on, hairline cue at steep angles)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#04060a'),
    roughness: 0.14,
    metalness: 0.04,
    clearcoat: 0.16,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.14,
    transparent: true,
    opacity: 0.014,
    depthWrite: false,
  });
  const glassMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(innerW - 0.006, innerH - 0.006),
    glassMat
  );
  glassMesh.position.set(0, 0, 0.029);
  poster.add(glassMesh);

  // Rear kraft backing board + brushed metal turn-buttons & hanging wire (visible in 360° Back view)
  const backingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1a1d24'),
    roughness: 0.9,
    metalness: 0.05,
  });
  const backingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(innerW + 0.01, innerH + 0.01, 0.018),
    backingMat
  );
  backingMesh.position.set(0, 0, -0.022);
  backingMesh.castShadow = true;
  backingMesh.receiveShadow = true;
  poster.add(backingMesh);

  const hardwareMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8c96a8'),
    roughness: 0.34,
    metalness: 0.82,
  });
  const clipGeo = new THREE.BoxGeometry(0.055, 0.02, 0.008);
  const clipCoords: Array<[number, number, number]> = [
    [-innerW * 0.32, innerH * 0.48, 0],
    [innerW * 0.32, innerH * 0.48, 0],
    [-innerW * 0.32, -innerH * 0.48, 0],
    [innerW * 0.32, -innerH * 0.48, 0],
    [-innerW * 0.48, 0, Math.PI / 2],
    [innerW * 0.48, 0, Math.PI / 2],
  ];
  clipCoords.forEach(([cx, cy, rz]) => {
    const clip = new THREE.Mesh(clipGeo, hardwareMat);
    clip.position.set(cx, cy, -0.035);
    clip.rotation.z = rz;
    poster.add(clip);
  });

  // Sawtooth gallery wall hanger on upper back rail
  const sawtooth = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.035, 0.012),
    hardwareMat
  );
  sawtooth.position.set(0, innerH * 0.36, -0.036);
  poster.add(sawtooth);

  // Keep subtle adaptive frame contrast for light vs dark swatches
  const applyPosterPalette = (color: THREE.Color) => {
    posterPaperMat.color.copy(color);
    shadowOverlayUniforms.uFabricColor.value.copy(color);
    const luma = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    if (luma > 0.72) {
      // Chalk White poster: warm charcoal gallery frame & crisp snow mat
      frameMat.color.set('#141924');
      matBoardMaterial.color.set('#faf9f6');
    } else if (luma < 0.08) {
      // Jet Black / Obsidian poster: sleek matte obsidian frame & warm museum cream mat
      frameMat.color.set('#0e121b');
      matBoardMaterial.color.set('#f1efe8');
    } else {
      // Colored poster: subtly harmonized dark-tinted architectural frame
      frameMat.color.copy(color).multiplyScalar(0.28).add(new THREE.Color('#0b0f18'));
      matBoardMaterial.color.set('#f4f2ec');
    }
  };
  applyPosterPalette(baseColor);

  const offsetRangeX = 0.16;
  const offsetRangeY = 0.24;

  return {
    id: 'poster',
    group,
    primaryMaterials: [posterPaperMat],
    artworkMesh,
    artworkMaterial: artworkMat,
    shadowOverlayUniforms,
    baseArtworkPos,
    baseArtworkScale: new THREE.Vector3(1, 1, 1),
    offsetRangeX,
    offsetRangeY,
    focusY: 0.98,
    updateArtworkPlacement(scale: number, offsetX: number, offsetY: number) {
      const clampedScale = Math.max(0.55, Math.min(1.22, scale));
      const px = baseArtworkPos.x + offsetX * offsetRangeX;
      const py = baseArtworkPos.y - offsetY * offsetRangeY;
      artworkMesh.scale.set(clampedScale, clampedScale, 1);
      artworkMesh.position.set(px, py, baseArtworkPos.z);
      shadowOverlayUniforms.uLocalTransform.value.set(px, py, clampedScale, clampedScale);
    },
    onColorChange(color: THREE.Color) {
      applyPosterPalette(color);
    },
  };
}

/** Composite multi-tier AssetBench.co.uk dark anodized studio turntable plinth (y <= 0) */
export function buildStudioTurntable(
  contactShadowTex: THREE.CanvasTexture
): StudioTurntableHandle {
  const plinth = new THREE.Group();

  const plinthMetalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0f1724'),
    metalness: 0.76,
    roughness: 0.3,
  });

  const innerDeckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0a101a'),
    metalness: 0.35,
    roughness: 0.65,
  });

  // Stepped chamfered turntable dais via LatheGeometry (top surface exactly at y = 0)
  const daisPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.22),
    new THREE.Vector2(1.48, -0.22),
    new THREE.Vector2(1.54, -0.18),
    new THREE.Vector2(1.42, -0.08),
    new THREE.Vector2(1.34, -0.06),
    new THREE.Vector2(1.26, 0.0),
    new THREE.Vector2(0.0, 0.0),
  ];
  const dais = new THREE.Mesh(new THREE.LatheGeometry(daisPoints, 64), plinthMetalMat);
  dais.receiveShadow = true;
  dais.castShadow = true;
  plinth.add(dais);

  // Subtle matte center turntable mat (offset by 0.004 to prevent z-fighting)
  const matDisc = new THREE.Mesh(new THREE.CircleGeometry(1.14, 56), innerDeckMat);
  matDisc.rotation.x = -Math.PI / 2;
  matDisc.position.y = 0.004;
  matDisc.receiveShadow = true;
  plinth.add(matDisc);

  // Dual glowing AssetBench signature neon bevel arcs (Molten Gold + Forge Red)
  const goldArc = new THREE.Mesh(
    new THREE.TorusGeometry(1.36, 0.015, 12, 48, Math.PI * 0.92),
    new THREE.MeshBasicMaterial({ color: '#ffb020' })
  );
  goldArc.rotation.x = Math.PI / 2;
  goldArc.rotation.z = Math.PI * 0.62;
  goldArc.position.y = -0.055;
  plinth.add(goldArc);

  const redArc = new THREE.Mesh(
    new THREE.TorusGeometry(1.36, 0.015, 12, 48, Math.PI * 0.92),
    new THREE.MeshBasicMaterial({ color: '#ee3e38' })
  );
  redArc.rotation.x = Math.PI / 2;
  redArc.rotation.z = -Math.PI * 0.38;
  redArc.position.y = -0.055;
  plinth.add(redArc);

  // Soft product-adaptive silhouette contact shadow plane directly beneath product at y = 0.009
  const contactShadowMaterial = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const contactShadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.0),
    contactShadowMaterial
  );
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.y = 0.009;
  contactShadowMesh.scale.set(1.9, 1.9, 1);
  plinth.add(contactShadowMesh);

  return {
    group: plinth,
    contactShadowMesh,
    contactShadowMaterial,
  };
}
