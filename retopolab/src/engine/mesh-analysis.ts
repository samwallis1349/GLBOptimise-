import * as THREE from 'three';
import {
  assessTriangleTopology,
  extractConnectedShells,
  weldVerticesByPosition,
} from '@autoremesher/wasm';
import type { MeshPartInfo, ModelAnalysis } from './types';

function computeMeshSurfaceArea(vertices: Float32Array, indices: Uint32Array): number {
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const abx = vertices[b] - vertices[a];
    const aby = vertices[b + 1] - vertices[a + 1];
    const abz = vertices[b + 2] - vertices[a + 2];
    const acx = vertices[c] - vertices[a];
    const acy = vertices[c + 1] - vertices[a + 1];
    const acz = vertices[c + 2] - vertices[a + 2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
  }
  return area;
}

function extractWorldBuffers(mesh: THREE.Mesh): {
  vertices: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triangleCount: number;
} {
  const geom = mesh.geometry;
  const posAttr = geom.getAttribute('position');
  if (!posAttr) {
    return {
      vertices: new Float32Array(0),
      indices: new Uint32Array(0),
      vertexCount: 0,
      triangleCount: 0,
    };
  }

  mesh.updateWorldMatrix(true, false);
  const mat = mesh.matrixWorld;
  const v = new THREE.Vector3();
  const vertices = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
    vertices[i * 3] = v.x;
    vertices[i * 3 + 1] = v.y;
    vertices[i * 3 + 2] = v.z;
  }

  let indices: Uint32Array;
  if (geom.index) {
    indices = Uint32Array.from(geom.index.array);
  } else {
    indices = new Uint32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      indices[i] = i;
    }
  }

  return {
    vertices,
    indices,
    vertexCount: posAttr.count,
    triangleCount: Math.floor(indices.length / 3),
  };
}

function collectMaterialsAndTextures(root: THREE.Object3D): {
  materialCount: number;
  textureCount: number;
} {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  const textureKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'bumpMap',
    'alphaMap',
    'displacementMap',
    'clearcoatMap',
    'clearcoatNormalMap',
    'sheenColorMap',
    'specularMap',
  ] as const;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of matList) {
      if (!mat) continue;
      materials.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const key of textureKeys) {
        const tex = record[key];
        if (tex instanceof THREE.Texture) {
          textures.add(tex);
        }
      }
    }
  });

  return {
    materialCount: materials.size,
    textureCount: textures.size,
  };
}

export function analyseLoadedModel(params: {
  fileName: string;
  fileFormat: 'glb' | 'gltf' | 'obj' | 'sample';
  fileSizeBytes: number;
  root: THREE.Group;
  animations?: THREE.AnimationClip[];
}): { analysis: ModelAnalysis; meshes: THREE.Mesh[] } {
  const { fileName, fileFormat, fileSizeBytes, root, animations = [] } = params;
  root.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry?.getAttribute('position')) {
      meshes.push(obj);
    }
  });

  const { materialCount, textureCount } = collectMaterialsAndTextures(root);
  const parts: MeshPartInfo[] = [];

  let totalTriangles = 0;
  let totalVertices = 0;
  let totalSurfaceArea = 0;
  let totalBoundaryEdges = 0;
  let totalNonManifoldEdges = 0;
  let totalDegenerateTriangles = 0;
  let totalConnectedComponents = 0;
  let anyUVs = false;
  let anyNormals = false;
  let anyVertexColors = false;
  let hasSkinnedMeshes = false;
  let hasMorphTargets = false;

  meshes.forEach((mesh, idx) => {
    const geom = mesh.geometry;
    const buffers = extractWorldBuffers(mesh);
    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh === true;
    const hasMorph =
      Boolean(mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0) ||
      Boolean(geom.morphAttributes && Object.keys(geom.morphAttributes).length > 0);

    const hasUVs = Boolean(geom.getAttribute('uv'));
    const hasNormals = Boolean(geom.getAttribute('normal'));
    const hasVertexColors = Boolean(geom.getAttribute('color'));

    if (hasUVs) anyUVs = true;
    if (hasNormals) anyNormals = true;
    if (hasVertexColors) anyVertexColors = true;
    if (isSkinned) hasSkinnedMeshes = true;
    if (hasMorph) hasMorphTargets = true;

    const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materialNames = matList
      .filter(Boolean)
      .map((m, mi) => m.name || `Material ${mi + 1}`);

    // Weld vertices on a temporary copy for accurate topological boundary/manifold inspection
    // (otherwise UV seam splits report false boundary edges).
    let boundaryEdges = 0;
    let nonManifoldEdges = 0;
    let degenerateTriangles = 0;
    let connectedComponents = 0;

    if (buffers.triangleCount > 0) {
      totalSurfaceArea += computeMeshSurfaceArea(buffers.vertices, buffers.indices);

      // For very dense meshes (>120k tris), sample/weld safely without stalling the main thread
      if (buffers.triangleCount <= 120000) {
        const welded = weldVerticesByPosition(buffers.vertices, buffers.indices);
        const topo = assessTriangleTopology(welded.vertices, welded.indices);
        boundaryEdges = topo.boundaryEdges;
        nonManifoldEdges = topo.nonManifoldEdges;
        degenerateTriangles = topo.degenerateTriangles;
        connectedComponents = extractConnectedShells(welded.indices).length;
      } else {
        connectedComponents = 1;
      }
    }

    totalTriangles += buffers.triangleCount;
    totalVertices += buffers.vertexCount;
    totalBoundaryEdges += boundaryEdges;
    totalNonManifoldEdges += nonManifoldEdges;
    totalDegenerateTriangles += degenerateTriangles;
    totalConnectedComponents += connectedComponents;

    const eligible = buffers.triangleCount >= 12;

    parts.push({
      id: `part-${idx}`,
      name: mesh.name?.trim() || `Mesh_${idx + 1}`,
      meshIndex: idx,
      triangleCount: buffers.triangleCount,
      vertexCount: buffers.vertexCount,
      materialCount: Math.max(1, materialNames.length),
      materialNames,
      hasUVs,
      hasNormals,
      hasVertexColors,
      isSkinned,
      hasMorphTargets: hasMorph,
      boundaryEdges,
      nonManifoldEdges,
      degenerateTriangles,
      connectedComponents,
      selected: eligible,
      eligible,
      worldMatrix: mesh.matrixWorld.toArray(),
    });
  });

  const bbox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  if (!bbox.isEmpty()) {
    bbox.getSize(size);
  }
  const diagonal = size.length();

  const warnings: string[] = [];
  if (hasSkinnedMeshes || hasMorphTargets || animations.length > 0) {
    const items: string[] = [];
    if (hasSkinnedMeshes) items.push('skeleton skin weights');
    if (hasMorphTargets) items.push('morph targets');
    if (animations.length > 0) items.push(`${animations.length} animation clip(s)`);
    warnings.push(
      `Deformation data detected (${items.join(', ')}). Retopology operates on static geometry and will not preserve rigging or animation bindings. The original model remains untouched.`
    );
  }
  if (totalTriangles > 120000) {
    warnings.push(
      `High polygon density (${totalTriangles.toLocaleString('en-GB')} triangles). Pre-decimation via meshoptimizer will be applied before quad field extraction to stay within browser memory limits.`
    );
  }
  if (totalBoundaryEdges > 0) {
    warnings.push(
      `Open mesh boundaries detected (${totalBoundaryEdges.toLocaleString('en-GB')} open edges). Enable "Allow open boundaries" for intentionally open shells like garments or scans.`
    );
  }
  if (totalNonManifoldEdges > 0) {
    warnings.push(
      `Non-manifold geometry detected (${totalNonManifoldEdges.toLocaleString('en-GB')} edges shared by >2 faces). Topology cleaning will isolate the largest manifold shell(s).`
    );
  }
  if (!anyUVs) {
    warnings.push(
      'Source model has no UV coordinates. Retopologised output will not carry UV maps unless unwrapped in an external 3D package.'
    );
  }
  if (meshes.length === 0 || totalTriangles === 0) {
    warnings.push('No valid triangle geometry was found in this asset.');
  }

  // Recommend a practical target quad count grounded in actual triangle count
  let recommendedTargetQuads = 2500;
  if (totalTriangles <= 1200) recommendedTargetQuads = 500;
  else if (totalTriangles <= 3500) recommendedTargetQuads = 1000;
  else if (totalTriangles <= 12000) recommendedTargetQuads = 2500;
  else if (totalTriangles <= 40000) recommendedTargetQuads = 5000;
  else recommendedTargetQuads = 10000;

  return {
    meshes,
    analysis: {
      fileName,
      fileFormat,
      fileSizeBytes,
      totalTriangles,
      totalVertices,
      meshCount: meshes.length,
      materialCount,
      textureCount,
      hasUVs: anyUVs,
      hasNormals: anyNormals,
      hasVertexColors: anyVertexColors,
      hasSkinnedMeshes,
      hasMorphTargets,
      animationCount: animations.length,
      boundingBoxSize: [size.x, size.y, size.z],
      boundingBoxDiagonal: diagonal,
      surfaceArea: totalSurfaceArea,
      totalBoundaryEdges,
      totalNonManifoldEdges,
      totalDegenerateTriangles,
      totalConnectedComponents,
      warnings,
      recommendedTargetQuads,
      parts,
    },
  };
}
