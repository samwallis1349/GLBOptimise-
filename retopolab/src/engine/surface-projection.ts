import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { SurfaceDeviationMetrics } from './types';

export interface ProjectionResult {
  vertices: Float32Array;
  projectedCount: number;
}

/**
 * Builds a spatial BVH over a triangle buffer for fast nearest-surface queries.
 */
export function buildSourceBVH(
  sourceVertices: Float32Array,
  sourceIndices: Uint32Array
): { geometry: THREE.BufferGeometry; bvh: MeshBVH } {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(sourceVertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(sourceIndices, 1));
  const bvh = new MeshBVH(geometry);
  return { geometry, bvh };
}

/**
 * Projects retopologised vertices softly onto the original high-res surface using BVH
 * closest-point queries, clamped by a safety radius so folded/thin features do not collapse.
 */
export function projectVerticesOntoSurface(
  sourceVertices: Float32Array,
  sourceIndices: Uint32Array,
  targetVertices: Float32Array,
  strength = 0.72
): ProjectionResult {
  const { geometry, bvh } = buildSourceBVH(sourceVertices, sourceIndices);
  geometry.computeBoundingBox();
  const diag = geometry.boundingBox
    ? geometry.boundingBox.getSize(new THREE.Vector3()).length()
    : 1;
  const maxSnapDist = diag * 0.04; // prevent snapping across opposite thin walls

  const out = new Float32Array(targetVertices);
  const query = new THREE.Vector3();
  const hit: { point: THREE.Vector3; distance: number; faceIndex: number } = {
    point: new THREE.Vector3(),
    distance: Infinity,
    faceIndex: -1,
  };

  let projectedCount = 0;
  const count = targetVertices.length / 3;

  for (let i = 0; i < count; i++) {
    query.set(targetVertices[i * 3], targetVertices[i * 3 + 1], targetVertices[i * 3 + 2]);
    const found = bvh.closestPointToPoint(query, hit, 0, maxSnapDist);
    if (found && Number.isFinite(hit.distance) && hit.distance <= maxSnapDist) {
      out[i * 3] = THREE.MathUtils.lerp(query.x, hit.point.x, strength);
      out[i * 3 + 1] = THREE.MathUtils.lerp(query.y, hit.point.y, strength);
      out[i * 3 + 2] = THREE.MathUtils.lerp(query.z, hit.point.z, strength);
      projectedCount++;
    }
  }

  geometry.dispose();
  return { vertices: out, projectedCount };
}

/**
 * Computes true nearest-surface distances between retopologised vertices and the original
 * source triangle surface using three-mesh-bvh spatial acceleration.
 */
export function measurePartSurfaceDeviation(
  sourceVertices: Float32Array,
  sourceIndices: Uint32Array,
  retopoVertices: Float32Array
): {
  perVertexDistances: Float32Array;
  sumDistance: number;
  maxDistance: number;
} {
  const { geometry, bvh } = buildSourceBVH(sourceVertices, sourceIndices);
  const count = retopoVertices.length / 3;
  const perVertexDistances = new Float32Array(count);

  const query = new THREE.Vector3();
  const hit: { point: THREE.Vector3; distance: number; faceIndex: number } = {
    point: new THREE.Vector3(),
    distance: Infinity,
    faceIndex: -1,
  };

  let sumDistance = 0;
  let maxDistance = 0;

  for (let i = 0; i < count; i++) {
    query.set(retopoVertices[i * 3], retopoVertices[i * 3 + 1], retopoVertices[i * 3 + 2]);
    const found = bvh.closestPointToPoint(query, hit);
    const dist = found && Number.isFinite(hit.distance) ? hit.distance : 0;
    perVertexDistances[i] = dist;
    sumDistance += dist;
    if (dist > maxDistance) maxDistance = dist;
  }

  geometry.dispose();
  return { perVertexDistances, sumDistance, maxDistance };
}

/**
 * Aggregates per-vertex deviation arrays across all processed parts into summary metrics
 * for the configurable tolerance threshold (% of model bounding box diagonal).
 */
export function summariseSurfaceDeviation(
  allPartDistances: Float32Array[],
  modelDiagonal: number,
  tolerancePercent: number
): SurfaceDeviationMetrics {
  const safeDiag = Math.max(modelDiagonal, 1e-6);
  const toleranceDistance = safeDiag * (tolerancePercent / 100);

  let sampleCount = 0;
  let sum = 0;
  let max = 0;
  let within = 0;

  for (const arr of allPartDistances) {
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i];
      sampleCount++;
      sum += d;
      if (d > max) max = d;
      if (d <= toleranceDistance) within++;
    }
  }

  if (sampleCount === 0) {
    return {
      measured: false,
      sampleCount: 0,
      averageDistance: 0,
      maxDistance: 0,
      averagePercentOfDiagonal: 0,
      maxPercentOfDiagonal: 0,
      toleranceDistance,
      tolerancePercent,
      withinTolerancePercent: 0,
      methodDescription: 'No vertices sampled.',
    };
  }

  const averageDistance = sum / sampleCount;

  return {
    measured: true,
    sampleCount,
    averageDistance,
    maxDistance: max,
    averagePercentOfDiagonal: (averageDistance / safeDiag) * 100,
    maxPercentOfDiagonal: (max / safeDiag) * 100,
    toleranceDistance,
    tolerancePercent,
    withinTolerancePercent: (within / sampleCount) * 100,
    methodDescription:
      'Measured via BVH nearest-surface Euclidean distance from every retopologised vertex to the original triangle surface.',
  };
}
