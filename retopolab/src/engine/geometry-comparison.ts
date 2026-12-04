import * as THREE from 'three';
import type { RetopoPartResult } from './types';

/**
 * Builds a pure quad/polygon edge wireframe LineSegments directly from `quads`
 * (4 indices per face, where i2 === i3 denotes a triangle).
 * Unlike Three.js `wireframe: true`, this displays TRUE quad topology without
 * diagonal triangulation clutter.
 */
export function buildQuadWireframeGeometry(
  vertices: Float32Array,
  quads: Uint32Array
): THREE.BufferGeometry {
  const edgeSet = new Set<string>();
  const linePositions: number[] = [];

  const addEdge = (a: number, b: number) => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = `${lo}_${hi}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    linePositions.push(
      vertices[lo * 3],
      vertices[lo * 3 + 1],
      vertices[lo * 3 + 2],
      vertices[hi * 3],
      vertices[hi * 3 + 1],
      vertices[hi * 3 + 2]
    );
  };

  for (let i = 0; i < quads.length; i += 4) {
    const a = quads[i];
    const b = quads[i + 1];
    const c = quads[i + 2];
    const d = quads[i + 3];
    if (c === d) {
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    } else {
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, d);
      addEdge(d, a);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  return geo;
}

/**
 * Builds a LineSegments highlighting open boundary edges (edges belonging to only 1 face)
 * so artists can immediately spot holes or open borders in Wireframe inspection mode.
 */
export function buildBoundaryWireframeGeometry(
  vertices: Float32Array,
  indices: Uint32Array
): THREE.BufferGeometry {
  const vertCount = Math.floor(vertices.length / 3);
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i],
      y = vertices[i + 1],
      z = vertices[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
  const invTol = diag > 1e-12 ? 1e4 / diag : 1e4;

  const posMap = new Map<string, number>();
  const posId = new Uint32Array(vertCount);
  const posRep: number[] = [];
  let nextPosId = 0;

  for (let i = 0; i < vertCount; i++) {
    const key = `${Math.round(vertices[i * 3] * invTol)},${Math.round(vertices[i * 3 + 1] * invTol)},${Math.round(vertices[i * 3 + 2] * invTol)}`;
    let id = posMap.get(key);
    if (id === undefined) {
      id = nextPosId++;
      posMap.set(key, id);
      posRep.push(i);
    }
    posId[i] = id;
  }

  const edgeCount = new Map<string, [number, number, number]>();

  const countEdge = (a: number, b: number) => {
    const pa = posId[a];
    const pb = posId[b];
    if (pa === pb) return;
    const lo = pa < pb ? pa : pb;
    const hi = pa < pb ? pb : pa;
    const key = `${lo}_${hi}`;
    const existing = edgeCount.get(key);
    if (existing) {
      existing[2]++;
    } else {
      edgeCount.set(key, [posRep[lo], posRep[hi], 1]);
    }
  };

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    countEdge(a, b);
    countEdge(b, c);
    countEdge(c, a);
  }

  const linePositions: number[] = [];
  for (const [lo, hi, count] of edgeCount.values()) {
    if (count === 1) {
      linePositions.push(
        vertices[lo * 3],
        vertices[lo * 3 + 1],
        vertices[lo * 3 + 2],
        vertices[hi * 3],
        vertices[hi * 3 + 1],
        vertices[hi * 3 + 2]
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  return geo;
}

/**
 * Maps normalized deviation t in [0, 1] to a calibrated perceptual engineering color ramp:
 * 0.00 -> Deep Blue (#1d4ed8)
 * 0.25 -> Cyan (#06b6d4)
 * 0.50 -> Emerald Green (#22c55e)
 * 0.75 -> Amber (#f59e0b)
 * 1.00 -> Crimson Red (#ef4444)
 */
const RAMP: Array<[number, number, number]> = [
  [0.11, 0.31, 0.85], // blue
  [0.02, 0.71, 0.83], // cyan
  [0.13, 0.77, 0.37], // green
  [0.96, 0.62, 0.04], // amber
  [0.94, 0.27, 0.27], // red
];

export function sampleDeviationColor(t: number, out: [number, number, number]): void {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (RAMP.length - 1);
  const idx = Math.min(RAMP.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = RAMP[idx];
  const c1 = RAMP[idx + 1];
  out[0] = c0[0] + (c1[0] - c0[0]) * frac;
  out[1] = c0[1] + (c1[1] - c0[1]) * frac;
  out[2] = c0[2] + (c1[2] - c0[2]) * frac;
}

/**
 * Updates vertex colors on a heatmap BufferGeometry for a given tolerance distance.
 * Deviation >= 2 * toleranceDistance maps to full crimson (1.0).
 */
export function applyDeviationHeatmapColors(
  geometry: THREE.BufferGeometry,
  perVertexDeviations: Float32Array,
  toleranceDistance: number
): void {
  const vertCount = perVertexDeviations.length;
  const colors = new Float32Array(vertCount * 3);
  const maxVisualDist = Math.max(toleranceDistance * 2.0, 1e-6);
  const rgb: [number, number, number] = [0, 0, 0];

  for (let i = 0; i < vertCount; i++) {
    const t = perVertexDeviations[i] / maxVisualDist;
    sampleDeviationColor(t, rgb);
    colors[i * 3] = rgb[0];
    colors[i * 3 + 1] = rgb[1];
    colors[i * 3 + 2] = rgb[2];
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.attributes.color.needsUpdate = true;
}

/**
 * Estimates binary GLB and ASCII quad OBJ file sizes from actual output geometry buffers.
 */
export function estimateOutputFileSizes(parts: RetopoPartResult[]): {
  estimatedGlbBytes: number;
  estimatedObjBytes: number;
} {
  let glbBytes = 2048; // glTF JSON header + scene descriptors
  let objBytes = 512; // header comments

  for (const part of parts) {
    const vertCount = part.vertices.length / 3;
    const indexCount = part.indices.length;
    const hasUv = Boolean(part.uvs && pHasData(part.uvs));

    // GLB binary buffer: position (12B) + normal (12B) + uv (8B) + indices (4B)
    glbBytes += vertCount * (12 + 12 + (hasUv ? 8 : 0)) + indexCount * 4 + 512;

    // OBJ ASCII estimate: ~34 bytes per v, ~22 per vt, ~28 per vn, ~34 per quad f
    objBytes +=
      vertCount * (34 + 28 + (hasUv ? 22 : 0)) +
      part.quadCount * 34;
  }

  return {
    estimatedGlbBytes: Math.round(glbBytes),
    estimatedObjBytes: Math.round(objBytes),
  };
}

function pHasData(arr?: Float32Array): boolean {
  return Boolean(arr && arr.length > 0);
}
