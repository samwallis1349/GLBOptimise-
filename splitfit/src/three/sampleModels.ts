import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ImportUnit, SampleModelId } from '../types/splitter';

const stlLoader = new STLLoader();
const objLoader = new OBJLoader();
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
gltfLoader.setDRACOLoader(dracoLoader);

async function parseGlbBuffer(buffer: ArrayBuffer): Promise<THREE.BufferGeometry> {
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    gltfLoader.parse(buffer, '', resolve, reject);
  });
  gltf.scene.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  gltf.scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (!mesh.geometry?.attributes?.position) return;
      const g = normalizeToNonIndexedGeometry(mesh.geometry);
      g.applyMatrix4(mesh.matrixWorld);
      parts.push(g);
    }
  });
  if (parts.length === 0) {
    throw new Error('No mesh geometry found inside the GLB/GLTF file.');
  }
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export async function loadRunestoneGuardian(): Promise<THREE.BufferGeometry> {
  const res = await fetch('/vault/models/runestone-guardian.glb');
  if (!res.ok) throw new Error(`Could not load Runestone Guardian (${res.status})`);
  const buf = await res.arrayBuffer();
  const geo = await parseGlbBuffer(buf);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  // Scale to a comfortable 145 mm print-bed height
  const targetHeight = 145;
  const scale = targetHeight / maxDim;
  geo.scale(scale, scale, scale);
  geo.computeBoundingBox();
  const b2 = geo.boundingBox!;
  geo.translate(-(b2.min.x + b2.max.x) * 0.5, -b2.min.y, -(b2.min.z + b2.max.z) * 0.5);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export const UNIT_TO_MM: Record<ImportUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

function normalizeToNonIndexedGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIdx.attributes.position;
  if (!pos) {
    throw new Error('Geometry has no position attribute.');
  }
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', pos.clone());
  clean.computeVertexNormals();
  clean.computeBoundingBox();
  clean.computeBoundingSphere();
  return clean;
}

export async function parseModelFile(file: File): Promise<{
  geometry: THREE.BufferGeometry;
  suggestedUnit: ImportUnit;
}> {
  const lower = file.name.toLowerCase();
  let rawGeo: THREE.BufferGeometry;

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const buffer = await file.arrayBuffer();
    rawGeo = await parseGlbBuffer(buffer);
  } else if (lower.endsWith('.stl')) {
    const buffer = await file.arrayBuffer();
    const parsed = stlLoader.parse(buffer);
    rawGeo = normalizeToNonIndexedGeometry(parsed);
  } else if (lower.endsWith('.obj')) {
    const text = await file.text();
    const group = objLoader.parse(text);
    group.updateMatrixWorld(true);

    const parts: THREE.BufferGeometry[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const g = normalizeToNonIndexedGeometry(mesh.geometry);
        g.applyMatrix4(mesh.matrixWorld);
        parts.push(g);
      }
    });

    if (parts.length === 0) {
      throw new Error('No mesh geometry found inside the OBJ file.');
    }

    rawGeo = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    for (const p of parts) {
      if (p !== rawGeo) p.dispose();
    }
    rawGeo.computeVertexNormals();
    rawGeo.computeBoundingBox();
  } else {
    throw new Error('Unsupported file format. Please upload a .glb, .gltf, .stl, or .obj file.');
  }

  // Center X/Z at origin and place bottom on print bed Y = 0
  rawGeo.computeBoundingBox();
  const box = rawGeo.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);

  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  rawGeo.translate(-cx, -box.min.y, -cz);
  rawGeo.computeBoundingBox();
  rawGeo.computeBoundingSphere();

  // Heuristic: if max dimension < 2.5, model was likely exported in meters
  const suggestedUnit: ImportUnit = maxDim > 0 && maxDim < 2.5 ? 'm' : 'mm';

  return { geometry: rawGeo, suggestedUnit };
}

export function scaleGeometryFromRaw(
  rawGeo: THREE.BufferGeometry,
  unit: ImportUnit,
): THREE.BufferGeometry {
  const factor = UNIT_TO_MM[unit];
  const scaled = rawGeo.clone();
  if (factor !== 1) {
    scaled.scale(factor, factor, factor);
  }
  scaled.computeBoundingBox();
  const box = scaled.boundingBox!;
  const cx = (box.min.x + box.max.x) * 0.5;
  const cz = (box.min.z + box.max.z) * 0.5;
  scaled.translate(-cx, -box.min.y, -cz);
  scaled.computeVertexNormals();
  scaled.computeBoundingBox();
  scaled.computeBoundingSphere();
  return scaled;
}

export function createSampleModel(id: SampleModelId): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const pushPart = (
    geo: THREE.BufferGeometry,
    tx = 0,
    ty = 0,
    tz = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const g = normalizeToNonIndexedGeometry(geo);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(tx, ty, tz);
    parts.push(g);
    geo.dispose();
  };

  if (id === 'helmet') {
    // 116 mm tall armored display bust / helm (watertight closed volumes)
    pushPart(new THREE.CylinderGeometry(36, 42, 18, 32), 0, 9, 0);
    pushPart(new THREE.CylinderGeometry(24, 34, 24, 28), 0, 28, 0);
    pushPart(new THREE.CylinderGeometry(28, 26, 44, 32), 0, 60, 0);
    pushPart(new THREE.SphereGeometry(28, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.52), 0, 82, 0);
    // Visor brow & crest
    pushPart(new THREE.BoxGeometry(36, 12, 14), 0, 72, 23);
    pushPart(new THREE.BoxGeometry(10, 24, 52), 0, 96, -2);
  } else if (id === 'bracket') {
    // 140 mm wide mechanical flanged truss bracket
    pushPart(new THREE.BoxGeometry(140, 18, 42), 0, 9, 0);
    pushPart(new THREE.CylinderGeometry(22, 22, 34, 28), -48, 25, 0);
    pushPart(new THREE.CylinderGeometry(22, 22, 34, 28), 48, 25, 0);
    pushPart(new THREE.BoxGeometry(36, 68, 34), 0, 52, 0);
    pushPart(new THREE.CylinderGeometry(22, 22, 34, 28), 0, 86, 0, Math.PI / 2, 0, 0);
  } else {
    // 148 mm tall faceted crystal obelisk
    pushPart(new THREE.CylinderGeometry(32, 38, 16, 6), 0, 8, 0);
    pushPart(new THREE.CylinderGeometry(26, 30, 14, 6), 0, 22, 0);
    pushPart(new THREE.CylinderGeometry(18, 25, 86, 6), 0, 72, 0);
    pushPart(new THREE.ConeGeometry(18, 34, 6), 0, 132, 0);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  const box = merged.boundingBox!;
  merged.translate(
    -(box.min.x + box.max.x) * 0.5,
    -box.min.y,
    -(box.min.z + box.max.z) * 0.5,
  );
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
