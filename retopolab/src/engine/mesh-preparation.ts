import * as THREE from 'three';
import { sanitizeTriangleIndices } from '@autoremesher/wasm';

export interface PreparedMeshPart {
  partId: string;
  partName: string;
  sourceMeshIndex: number;
  vertices: Float32Array;
  indices: Uint32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  vertexColors?: Float32Array;
  removedDegenerates: number;
  originalTriangleCount: number;
  worldMatrix: THREE.Matrix4;
  inverseWorldMatrix: THREE.Matrix4;
}

/**
 * Extracts clean local-space buffers from a Three.js Mesh for WASM retopology,
 * preserving its object transform so reconstructed meshes slot directly back into
 * the original scene hierarchy with exact transforms and materials.
 */
export function prepareMeshPart(
  mesh: THREE.Mesh,
  partId: string,
  partName: string,
  sourceMeshIndex: number,
  bakeWorldTransform = false
): PreparedMeshPart {
  const geom = mesh.geometry;
  const posAttr = geom.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    throw new Error(`Mesh "${partName}" has no position attribute.`);
  }

  mesh.updateWorldMatrix(true, false);
  const worldMatrix = mesh.matrixWorld.clone();
  const inverseWorldMatrix = worldMatrix.clone().invert();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(worldMatrix);

  const vertCount = posAttr.count;
  const vertices = new Float32Array(vertCount * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < vertCount; i++) {
    v.fromBufferAttribute(posAttr, i);
    if (bakeWorldTransform) {
      v.applyMatrix4(worldMatrix);
    }
    // Guard against NaN/Infinity coordinates from corrupt exports
    vertices[i * 3] = Number.isFinite(v.x) ? v.x : 0;
    vertices[i * 3 + 1] = Number.isFinite(v.y) ? v.y : 0;
    vertices[i * 3 + 2] = Number.isFinite(v.z) ? v.z : 0;
  }

  let rawIndices: Uint32Array;
  if (geom.index) {
    rawIndices = Uint32Array.from(geom.index.array);
  } else {
    rawIndices = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      rawIndices[i] = i;
    }
  }

  const originalTriangleCount = Math.floor(rawIndices.length / 3);
  const sanitized = sanitizeTriangleIndices(vertices, rawIndices);

  if (sanitized.indices.length < 3) {
    throw new Error(`Mesh "${partName}" contains no valid non-degenerate triangles.`);
  }

  let normals: Float32Array | undefined;
  const normAttr = geom.getAttribute('normal');
  if (normAttr && normAttr.itemSize >= 3 && normAttr.count === vertCount) {
    normals = new Float32Array(vertCount * 3);
    const nVec = new THREE.Vector3();
    for (let i = 0; i < vertCount; i++) {
      nVec.fromBufferAttribute(normAttr, i);
      if (bakeWorldTransform) {
        nVec.applyMatrix3(normalMatrix).normalize();
      }
      normals[i * 3] = Number.isFinite(nVec.x) ? nVec.x : 0;
      normals[i * 3 + 1] = Number.isFinite(nVec.y) ? nVec.y : 1;
      normals[i * 3 + 2] = Number.isFinite(nVec.z) ? nVec.z : 0;
    }
  }

  let uvs: Float32Array | undefined;
  const uvAttr = geom.getAttribute('uv');
  if (uvAttr && uvAttr.itemSize >= 2 && uvAttr.count === vertCount) {
    uvs = new Float32Array(vertCount * 2);
    for (let i = 0; i < vertCount; i++) {
      const u = uvAttr.getX(i);
      const tv = uvAttr.getY(i);
      uvs[i * 2] = Number.isFinite(u) ? u : 0;
      uvs[i * 2 + 1] = Number.isFinite(tv) ? tv : 0;
    }
  }

  let vertexColors: Float32Array | undefined;
  const colorAttr = geom.getAttribute('color');
  if (colorAttr && colorAttr.itemSize >= 3 && colorAttr.count === vertCount) {
    vertexColors = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      vertexColors[i * 3] = colorAttr.getX(i);
      vertexColors[i * 3 + 1] = colorAttr.getY(i);
      vertexColors[i * 3 + 2] = colorAttr.getZ(i);
    }
  }

  return {
    partId,
    partName,
    sourceMeshIndex,
    vertices,
    indices: sanitized.indices,
    normals,
    uvs,
    vertexColors,
    removedDegenerates: sanitized.removed,
    originalTriangleCount,
    worldMatrix,
    inverseWorldMatrix,
  };
}

/**
 * Merges multiple selected meshes in world space when the user explicitly turns off
 * "Preserve material boundaries" and wants a unified single-shell retopology.
 */
export function prepareMergedParts(
  meshes: THREE.Mesh[],
  selectedIndices: number[]
): PreparedMeshPart {
  let totalVerts = 0;
  let totalIndices = 0;
  let allHaveNormals = selectedIndices.length > 0;
  let allHaveUV = selectedIndices.length > 0;
  let allHaveColor = selectedIndices.length > 0;

  const preparedEach: PreparedMeshPart[] = [];
  for (const idx of selectedIndices) {
    const mesh = meshes[idx];
    if (!mesh) continue;
    const part = prepareMeshPart(mesh, `part-${idx}`, mesh.name || `Mesh_${idx + 1}`, idx, true);
    preparedEach.push(part);
    totalVerts += part.vertices.length / 3;
    totalIndices += part.indices.length;
    if (!part.normals) allHaveNormals = false;
    if (!part.uvs) allHaveUV = false;
    if (!part.vertexColors) allHaveColor = false;
  }

  if (preparedEach.length === 0) {
    throw new Error('No eligible meshes selected for retopology.');
  }

  const vertices = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);
  const normals = allHaveNormals ? new Float32Array(totalVerts * 3) : undefined;
  const uvs = allHaveUV ? new Float32Array(totalVerts * 2) : undefined;
  const vertexColors = allHaveColor ? new Float32Array(totalVerts * 3) : undefined;

  let vOffset = 0;
  let iOffset = 0;
  let removedDegenerates = 0;
  let originalTriangleCount = 0;

  for (const p of preparedEach) {
    vertices.set(p.vertices, vOffset * 3);
    if (normals && p.normals) normals.set(p.normals, vOffset * 3);
    if (uvs && p.uvs) uvs.set(p.uvs, vOffset * 2);
    if (vertexColors && p.vertexColors) vertexColors.set(p.vertexColors, vOffset * 3);
    for (let i = 0; i < p.indices.length; i++) {
      indices[iOffset + i] = p.indices[i] + vOffset;
    }
    vOffset += p.vertices.length / 3;
    iOffset += p.indices.length;
    removedDegenerates += p.removedDegenerates;
    originalTriangleCount += p.originalTriangleCount;
  }

  return {
    partId: 'merged',
    partName: 'Merged_Asset',
    sourceMeshIndex: selectedIndices[0],
    vertices,
    indices,
    normals,
    uvs,
    vertexColors,
    removedDegenerates,
    originalTriangleCount,
    worldMatrix: new THREE.Matrix4(),
    inverseWorldMatrix: new THREE.Matrix4(),
  };
}
