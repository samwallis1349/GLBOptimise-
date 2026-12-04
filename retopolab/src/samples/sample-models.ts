import * as THREE from 'three';
import { analyseLoadedModel } from '../engine/mesh-analysis';
import { normaliseRootPlacement } from '../loaders/model-loader';
import type { LoadedModelAsset, SampleModelDescriptor } from '../engine/types';

export const SAMPLE_MODELS: SampleModelDescriptor[] = [
  {
    id: 'organic-bust',
    name: 'Sculpted Character Bust',
    category: 'organic',
    description: 'High-density organic head & shoulder sculpt on a chamfered plinth with procedural clay texture and UVs.',
    recommendedQuads: 1200,
    partCount: 2,
  },
  {
    id: 'organic-creature',
    name: 'Bio-Organic Torus Relic',
    category: 'organic',
    description: 'Curved organic creature-shell topology with ribbed surface detail and procedural organic sheen.',
    recommendedQuads: 1000,
    partCount: 1,
  },
  {
    id: 'hardsurface-robot',
    name: 'Autonomous Recon Unit',
    category: 'hardSurface',
    description: 'Multi-part hard-surface robot assembly: chamfered torso hull, visor head module, and dual shoulder pods.',
    recommendedQuads: 1800,
    partCount: 4,
  },
  {
    id: 'hardsurface-housing',
    name: 'Machined Valve Housing',
    category: 'hardSurface',
    description: 'Chamfered industrial housing block with stepped manifold collar and brushed alloy PBR finish.',
    recommendedQuads: 1200,
    partCount: 2,
  },
  {
    id: 'multipart-assembly',
    name: 'Multi-Material Studio Kit',
    category: 'hardSurface',
    description: 'Four-part multi-material prop cluster designed for testing selective mesh & material boundary preservation.',
    recommendedQuads: 2000,
    partCount: 4,
  },
];

/**
 * Generates a subtle procedural PBR surface texture on an offscreen HTML5 Canvas
 * so UV preservation and material fidelity are visibly verifiable without external files.
 */
function createProceduralSurfaceTexture(
  kind: 'clay' | 'metal' | 'bio' | 'ceramic',
  baseHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    if (kind === 'metal') {
      // Fine brushed directional grain + subtle machined panel seams
      for (let y = 0; y < size; y += 2) {
        const shade = ((y * 37) % 19) - 9;
        ctx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)';
        ctx.fillRect(0, y, size, 1);
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.28;
      ctx.strokeRect(24, 24, size - 48, size - 48);
      ctx.beginPath();
      ctx.moveTo(0, size / 2);
      ctx.lineTo(size, size / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (kind === 'clay') {
      // Subtle sculptural clay tooth and contour bands
      for (let i = 0; i < 1800; i++) {
        const x = (i * 197) % size;
        const y = (i * 313) % size;
        const r = 1 + (i % 3);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
        ctx.fillRect(x, y, r, r);
      }
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = 3;
      for (let y = 32; y < size; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (kind === 'bio') {
      // Organic striation pattern
      for (let y = 0; y < size; y += 16) {
        ctx.fillStyle = accentHex;
        ctx.globalAlpha = 0.12 + 0.08 * Math.sin((y / size) * Math.PI * 8);
        ctx.fillRect(0, y, size, 6);
      }
      ctx.globalAlpha = 1;
    } else {
      // Ceramic subtle grid for clear UV transfer verification
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.5;
      for (let p = 0; p < size; p += 64) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Evenly tessellated chamfered/rounded box (clean watertight manifold with uniform
 * triangles so AutoRemesher WASM extracts clean hard-surface quad flow reliably).
 */
function createChamferedBlock(
  w: number,
  h: number,
  d: number,
  radius: number,
  segments = 14
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, segments, segments, segments);
  const pos = geo.attributes.position;
  const hw = Math.max(0.01, w / 2 - radius);
  const hh = Math.max(0.01, h / 2 - radius);
  const hd = Math.max(0.01, d / 2 - radius);
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(
      Math.max(-hw, Math.min(hw, v.x)),
      Math.max(-hh, Math.min(hh, v.y)),
      Math.max(-hd, Math.min(hd, v.z))
    );
    const dir = v.clone().sub(c);
    if (dir.lengthSq() > 1e-8) {
      dir.normalize().multiplyScalar(radius);
      v.copy(c).add(dir);
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic sculpted bust head + neck + upper shoulders as a single closed
 * high-resolution displaced manifold sphere (no open poles or non-manifold seams).
 */
function createSculptedBustGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 12); // 3,380 tris, watertight manifold
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const x = v.x;
    const y = v.y;
    const z = v.z;

    // Cranium + jaw taper + neck pinch + broad shoulders silhouette
    let rx = x * 0.78;
    let ry = y * 1.12;
    let rz = z * 0.82;

    // Brow ridge, nose bridge, chin & cheekbones (front is +Z)
    const front = Math.max(0, z);
    const browBand = Math.exp(-Math.pow((y - 0.22) * 4.5, 2));
    const noseBand = Math.exp(-Math.pow(x * 6.0, 2)) * Math.exp(-Math.pow((y - 0.04) * 5.0, 2));
    const chinBand = Math.exp(-Math.pow(x * 3.8, 2)) * Math.exp(-Math.pow((y + 0.34) * 5.0, 2));
    const cheekBand =
      Math.exp(-Math.pow((Math.abs(x) - 0.44) * 4.5, 2)) *
      Math.exp(-Math.pow((y - 0.02) * 4.8, 2));

    // Neck pinch below jaw
    const neckPinch = Math.exp(-Math.pow((y + 0.52) * 4.5, 2));
    rx *= 1 - 0.22 * neckPinch;
    rz *= 1 - 0.2 * neckPinch;

    // Upper shoulder flare smoothly tapered toward bottom base so triangles stay isotropic
    const shoulderFlare = Math.max(0, -y - 0.58) * (1 - Math.max(0, -y - 0.85) * 3.0);
    rx *= 1 + Math.max(0, shoulderFlare) * 0.85;
    rz *= 1 + Math.max(0, shoulderFlare) * 0.35;

    // Cranial back dome
    const cranium = Math.max(0, y - 0.15) * 0.1;
    rz += front * (0.08 * browBand + 0.13 * noseBand + 0.06 * chinBand + 0.05 * cheekBand);
    rz -= Math.max(0, -z) * cranium * 0.25;
    ry += cranium * 0.35;

    // Subtle organic surface sculpting ripples
    const sculptDetail = 0.012 * Math.sin(x * 8.0 + y * 4.5) * Math.cos(z * 6.5);

    pos.setXYZ(i, rx + x * sculptDetail, ry + y * sculptDetail, rz + z * sculptDetail);

    // Spherical UVs
    uvs[i * 2] = 0.5 + Math.atan2(x, z) / (2 * Math.PI);
    uvs[i * 2 + 1] = 0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI;
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic bio-sculpted torus relic with smooth ribbed ridges.
 */
function createBioSculptGeometry(): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(0.95, 0.36, 36, 72);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const angle = Math.atan2(v.y, v.x);
    const majorCenter = new THREE.Vector3(Math.cos(angle) * 0.95, Math.sin(angle) * 0.95, 0);
    const radial = v.clone().sub(majorCenter);
    const wave = 1 + 0.14 * Math.sin(angle * 7) + 0.07 * Math.cos(v.z * 9 + angle * 3);
    radial.multiplyScalar(wave);
    v.copy(majorCenter).add(radial);
    v.z *= 1.15;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.rotateX(Math.PI * 0.28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a rounded organic-beveled capsule/pod for mechanical shoulder & dome parts.
 */
function createMechanicalPod(rx: number, ry: number, rz: number, detail = 10): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail); // detail 10 = 2,420 tris
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    // Superellipsoid-like mechanical shaping (power p = 0.78 creates crisp flat sides + smooth fillets)
    const sx = Math.sign(v.x) * Math.pow(Math.abs(v.x), 0.78) * rx;
    const sy = Math.sign(v.y) * Math.pow(Math.abs(v.y), 0.78) * ry;
    const sz = Math.sign(v.z) * Math.pow(Math.abs(v.z), 0.78) * rz;
    pos.setXYZ(i, sx, sy, sz);
    uvs[i * 2] = 0.5 + Math.atan2(v.x, v.z) / (2 * Math.PI);
    uvs[i * 2 + 1] = 0.5 - Math.asin(Math.max(-1, Math.min(1, v.y))) / Math.PI;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function buildSampleModel(sampleId: string): LoadedModelAsset {
  const descriptor = SAMPLE_MODELS.find((s) => s.id === sampleId) ?? SAMPLE_MODELS[0];
  const root = new THREE.Group();
  root.name = descriptor.id;

  if (descriptor.id === 'organic-bust') {
    const clayTex = createProceduralSurfaceTexture('clay', '#b8b4ad', '#6c6860');
    const plinthTex = createProceduralSurfaceTexture('metal', '#36383e', '#5a5d66');

    const bustMat = new THREE.MeshStandardMaterial({
      name: 'Sculpt_Clay_Mat',
      map: clayTex,
      roughness: 0.72,
      metalness: 0.04,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      name: 'Plinth_Slate_Mat',
      map: plinthTex,
      roughness: 0.42,
      metalness: 0.35,
    });

    const bustMesh = new THREE.Mesh(createSculptedBustGeometry(), bustMat);
    bustMesh.name = 'Character_Bust_Sculpt';
    bustMesh.position.set(0, 1.38, 0);
    bustMesh.castShadow = true;
    bustMesh.receiveShadow = true;
    root.add(bustMesh);

    const plinthMesh = new THREE.Mesh(createChamferedBlock(1.45, 0.34, 1.15, 0.07, 12), plinthMat);
    plinthMesh.name = 'Sculpt_Plinth';
    plinthMesh.position.set(0, 0.17, 0);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    root.add(plinthMesh);
  } else if (descriptor.id === 'organic-creature') {
    const bioTex = createProceduralSurfaceTexture('bio', '#9fa6a2', '#4a5450');
    const bioMat = new THREE.MeshStandardMaterial({
      name: 'BioShell_Mat',
      map: bioTex,
      roughness: 0.46,
      metalness: 0.12,
    });
    const shell = new THREE.Mesh(createBioSculptGeometry(), bioMat);
    shell.name = 'Bio_Relic_Shell';
    shell.castShadow = true;
    shell.receiveShadow = true;
    root.add(shell);
  } else if (descriptor.id === 'hardsurface-robot') {
    const armorTex = createProceduralSurfaceTexture('metal', '#c4c7cc', '#787e88');
    const darkChassisTex = createProceduralSurfaceTexture('metal', '#3c4048', '#686e78');
    const visorTex = createProceduralSurfaceTexture('ceramic', '#1f2937', '#9ca3af');

    const armorMat = new THREE.MeshStandardMaterial({
      name: 'Chassis_Armor_Alloy',
      map: armorTex,
      roughness: 0.32,
      metalness: 0.72,
    });
    const chassisMat = new THREE.MeshStandardMaterial({
      name: 'Subframe_Steel',
      map: darkChassisTex,
      roughness: 0.48,
      metalness: 0.65,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      name: 'Sensor_Optics_Mat',
      map: visorTex,
      roughness: 0.15,
      metalness: 0.85,
    });

    const torso = new THREE.Mesh(createChamferedBlock(1.3, 1.15, 0.92, 0.12, 14), armorMat);
    torso.name = 'Robot_Torso_Hull';
    torso.position.set(0, 0.72, 0);
    root.add(torso);

    const head = new THREE.Mesh(createMechanicalPod(0.46, 0.34, 0.44, 10), visorMat);
    head.name = 'Robot_Sensor_Head';
    head.position.set(0, 1.56, 0.04);
    root.add(head);

    const leftPod = new THREE.Mesh(createMechanicalPod(0.32, 0.44, 0.42, 10), chassisMat);
    leftPod.name = 'Shoulder_Pod_L';
    leftPod.position.set(-0.92, 0.96, 0);
    root.add(leftPod);

    const rightPod = new THREE.Mesh(createMechanicalPod(0.32, 0.44, 0.42, 10), chassisMat);
    rightPod.name = 'Shoulder_Pod_R';
    rightPod.position.set(0.92, 0.96, 0);
    root.add(rightPod);
  } else if (descriptor.id === 'hardsurface-housing') {
    const steelTex = createProceduralSurfaceTexture('metal', '#8e959e', '#4c525c');
    const brassTex = createProceduralSurfaceTexture('metal', '#b09b78', '#6c5c42');

    const housingMat = new THREE.MeshStandardMaterial({
      name: 'Cast_Alloy_Housing',
      map: steelTex,
      roughness: 0.38,
      metalness: 0.78,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      name: 'Machined_Brass_Collar',
      map: brassTex,
      roughness: 0.26,
      metalness: 0.88,
    });

    const body = new THREE.Mesh(createChamferedBlock(1.65, 0.95, 1.25, 0.12, 14), housingMat);
    body.name = 'Valve_Body_Block';
    body.position.set(0, 0.48, 0);
    root.add(body);

    const dome = new THREE.Mesh(createMechanicalPod(0.56, 0.44, 0.56, 10), collarMat);
    dome.name = 'Pressure_Dome_Cap';
    dome.position.set(0, 1.15, 0);
    root.add(dome);
  } else {
    // multipart-assembly
    const ceramicTex = createProceduralSurfaceTexture('ceramic', '#dcdcdc', '#8a8a8a');
    const metalTex = createProceduralSurfaceTexture('metal', '#545860', '#969ca8');
    const clayTex = createProceduralSurfaceTexture('clay', '#a69e94', '#635c54');
    const bioTex = createProceduralSurfaceTexture('bio', '#75827e', '#3c4542');

    const base = new THREE.Mesh(
      createChamferedBlock(2.2, 0.28, 1.5, 0.06, 12),
      new THREE.MeshStandardMaterial({
        name: 'Platform_Steel',
        map: metalTex,
        roughness: 0.42,
        metalness: 0.65,
      })
    );
    base.name = 'Base_Tray';
    base.position.set(0, 0.14, 0);
    root.add(base);

    const core = new THREE.Mesh(
      createChamferedBlock(0.76, 0.86, 0.76, 0.1, 12),
      new THREE.MeshStandardMaterial({
        name: 'Ceramic_Core_Mat',
        map: ceramicTex,
        roughness: 0.28,
        metalness: 0.12,
      })
    );
    core.name = 'Primary_Module';
    core.position.set(-0.52, 0.72, 0);
    root.add(core);

    const organicNode = new THREE.Mesh(
      createMechanicalPod(0.46, 0.46, 0.46, 10),
      new THREE.MeshStandardMaterial({
        name: 'Sculpt_Node_Mat',
        map: clayTex,
        roughness: 0.68,
        metalness: 0.06,
      })
    );
    organicNode.name = 'Curved_Canister';
    organicNode.position.set(0.56, 0.72, 0.12);
    root.add(organicNode);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.11, 20, 40),
      new THREE.MeshStandardMaterial({
        name: 'Coupling_Ring_Mat',
        map: bioTex,
        roughness: 0.35,
        metalness: 0.55,
      })
    );
    ring.name = 'Coupling_Ring';
    ring.position.set(0.56, 1.32, 0.12);
    ring.rotation.x = Math.PI * 0.35;
    root.add(ring);
  }

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  normaliseRootPlacement(root);

  // Estimate memory footprint accurately from geometry buffers
  let approxBytes = 4096;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const p = obj.geometry.getAttribute('position');
      if (p) approxBytes += p.count * 32;
      if (obj.geometry.index) approxBytes += obj.geometry.index.count * 4;
    }
  });

  const { analysis, meshes } = analyseLoadedModel({
    fileName: `${descriptor.id}.glb`,
    fileFormat: 'sample',
    fileSizeBytes: approxBytes,
    root,
  });

  return {
    id: `sample-${descriptor.id}-${Date.now()}`,
    fileName: `${descriptor.id}.glb`,
    baseName: descriptor.id,
    fileFormat: 'sample',
    fileSizeBytes: approxBytes,
    originalRoot: root,
    originalMeshes: meshes,
    analysis,
  };
}
