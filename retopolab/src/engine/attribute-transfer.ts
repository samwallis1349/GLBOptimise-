import * as THREE from 'three';
import { buildSourceBVH } from './surface-projection';

export interface AttributeTransferResult {
  uvs?: Float32Array;
  vertexColors?: Float32Array;
  uvTransferred: boolean;
  uvValidRatio: number;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _bary = new THREE.Vector3();
const _query = new THREE.Vector3();
const _tri = new THREE.Triangle();

/**
 * Transfers per-vertex UVs and vertex colors from the original triangle mesh onto
 * the retopologised vertex positions using exact BVH closest-triangle barycentric
 * interpolation. Validates every transferred coordinate so invalid/NaN UVs are never claimed valid.
 */
export function transferMeshAttributes(params: {
  sourceVertices: Float32Array;
  sourceIndices: Uint32Array;
  sourceUvs?: Float32Array;
  sourceVertexColors?: Float32Array;
  targetVertices: Float32Array;
  preserveUVs: boolean;
}): AttributeTransferResult {
  const {
    sourceVertices,
    sourceIndices,
    sourceUvs,
    sourceVertexColors,
    targetVertices,
    preserveUVs,
  } = params;

  const shouldTransferUV = Boolean(preserveUVs && sourceUvs && sourceUvs.length >= 6);
  const shouldTransferColor = Boolean(sourceVertexColors && sourceVertexColors.length >= 9);

  if (!shouldTransferUV && !shouldTransferColor) {
    return {
      uvTransferred: false,
      uvValidRatio: 0,
    };
  }

  const { geometry, bvh } = buildSourceBVH(sourceVertices, sourceIndices);
  const targetCount = targetVertices.length / 3;
  const outUvs = shouldTransferUV ? new Float32Array(targetCount * 2) : undefined;
  const outColors = shouldTransferColor ? new Float32Array(targetCount * 3) : undefined;

  const hit: { point: THREE.Vector3; distance: number; faceIndex: number } = {
    point: new THREE.Vector3(),
    distance: Infinity,
    faceIndex: -1,
  };

  let validUvCount = 0;

  for (let i = 0; i < targetCount; i++) {
    _query.set(targetVertices[i * 3], targetVertices[i * 3 + 1], targetVertices[i * 3 + 2]);
    const found = bvh.closestPointToPoint(_query, hit);

    if (!found || hit.faceIndex < 0) {
      if (outColors) {
        outColors[i * 3] = 1;
        outColors[i * 3 + 1] = 1;
        outColors[i * 3 + 2] = 1;
      }
      continue;
    }

    const triStart = hit.faceIndex * 3;
    const i0 = sourceIndices[triStart];
    const i1 = sourceIndices[triStart + 1];
    const i2 = sourceIndices[triStart + 2];

    _vA.set(sourceVertices[i0 * 3], sourceVertices[i0 * 3 + 1], sourceVertices[i0 * 3 + 2]);
    _vB.set(sourceVertices[i1 * 3], sourceVertices[i1 * 3 + 1], sourceVertices[i1 * 3 + 2]);
    _vC.set(sourceVertices[i2 * 3], sourceVertices[i2 * 3 + 1], sourceVertices[i2 * 3 + 2]);
    _tri.set(_vA, _vB, _vC);
    _tri.getBarycoord(hit.point, _bary);

    const w0 = Number.isFinite(_bary.x) ? _bary.x : 1 / 3;
    const w1 = Number.isFinite(_bary.y) ? _bary.y : 1 / 3;
    const w2 = Number.isFinite(_bary.z) ? _bary.z : 1 / 3;

    if (outUvs && sourceUvs) {
      const u = sourceUvs[i0 * 2] * w0 + sourceUvs[i1 * 2] * w1 + sourceUvs[i2 * 2] * w2;
      const v = sourceUvs[i0 * 2 + 1] * w0 + sourceUvs[i1 * 2 + 1] * w1 + sourceUvs[i2 * 2 + 1] * w2;
      if (Number.isFinite(u) && Number.isFinite(v)) {
        outUvs[i * 2] = u;
        outUvs[i * 2 + 1] = v;
        validUvCount++;
      }
    }

    if (outColors && sourceVertexColors) {
      outColors[i * 3] =
        sourceVertexColors[i0 * 3] * w0 +
        sourceVertexColors[i1 * 3] * w1 +
        sourceVertexColors[i2 * 3] * w2;
      outColors[i * 3 + 1] =
        sourceVertexColors[i0 * 3 + 1] * w0 +
        sourceVertexColors[i1 * 3 + 1] * w1 +
        sourceVertexColors[i2 * 3 + 1] * w2;
      outColors[i * 3 + 2] =
        sourceVertexColors[i0 * 3 + 2] * w0 +
        sourceVertexColors[i1 * 3 + 2] * w1 +
        sourceVertexColors[i2 * 3 + 2] * w2;
    }
  }

  geometry.dispose();

  const uvValidRatio = targetCount > 0 ? validUvCount / targetCount : 0;
  return {
    uvs: outUvs,
    vertexColors: outColors,
    uvTransferred: Boolean(outUvs && uvValidRatio > 0.9),
    uvValidRatio,
  };
}
