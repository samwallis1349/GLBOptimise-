import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { LoadedModelAsset, RetopologyResult } from '../engine/types';

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports a Three.js Group as a binary .glb file preserving materials, textures,
 * UVs, normals, and object transforms.
 */
async function exportGroupToGlbBlob(root: THREE.Object3D): Promise<Blob> {
  const exporter = new GLTFExporter();
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => {
        reject(new Error(`GLB export failed: ${err instanceof Error ? err.message : String(err)}`));
      },
      { binary: true }
    );
  });

  return new Blob([buffer], { type: 'model/gltf-binary' });
}

export async function exportRetopoGlb(
  asset: LoadedModelAsset,
  result: RetopologyResult
): Promise<string> {
  const fileName = `${asset.baseName}_retopologised.glb`;
  const blob = await exportGroupToGlbBlob(result.retopoRoot);
  triggerDownload(blob, fileName);
  return fileName;
}

export async function exportOriginalGlb(asset: LoadedModelAsset): Promise<string> {
  const fileName = `${asset.baseName}_original.glb`;
  const blob = await exportGroupToGlbBlob(asset.originalRoot);
  triggerDownload(blob, fileName);
  return fileName;
}

/**
 * Serialises the generated retopology to Wavefront OBJ preserving TRUE 4-vertex
 * quad faces (`f v1/vt1/vn1 v2/vt2/vn2 v3/vt3/vn3 v4/vt4/vn4`), world-space transforms,
 * normals, UVs, and per-part object groups (`o <partName>`).
 */
export function buildQuadObjText(asset: LoadedModelAsset, result: RetopologyResult): string {
  const lines: string[] = [
    '# AssetBench RetopoLab — True Quad Topology Export',
    `# Source: ${asset.fileName}`,
    `# Generated: ${result.timestampIso}`,
    `# Engine: ${result.engineInfo.name} ${result.engineInfo.version}`,
    `# Faces: ${result.totalTrueQuads} quads, ${result.totalFallbackTris} triangles`,
    '',
  ];

  let vOffset = 1;
  let vtOffset = 1;
  let vnOffset = 1;

  const pos = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const part of result.parts) {
    const srcMesh = asset.originalMeshes[part.sourceMeshIndex];
    const worldMatrix =
      part.partId === 'merged' || !srcMesh
        ? new THREE.Matrix4()
        : srcMesh.matrixWorld.clone();
    normalMatrix.getNormalMatrix(worldMatrix);

    const safeName = part.partName.replace(/\s+/g, '_');
    lines.push(`o ${safeName}`);

    const matName =
      srcMesh && srcMesh.material
        ? (Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material)?.name
        : '';
    if (matName) {
      lines.push(`usemtl ${matName.replace(/\s+/g, '_')}`);
    }

    const vertCount = Math.floor(part.vertices.length / 3);
    for (let i = 0; i < vertCount; i++) {
      pos
        .set(part.vertices[i * 3], part.vertices[i * 3 + 1], part.vertices[i * 3 + 2])
        .applyMatrix4(worldMatrix);
      lines.push(`v ${pos.x.toFixed(6)} ${pos.y.toFixed(6)} ${pos.z.toFixed(6)}`);
    }

    const hasUv = Boolean(part.uvs && part.uvs.length === vertCount * 2);
    if (hasUv && part.uvs) {
      for (let i = 0; i < vertCount; i++) {
        lines.push(`vt ${part.uvs[i * 2].toFixed(6)} ${part.uvs[i * 2 + 1].toFixed(6)}`);
      }
    }

    const hasNormals = Boolean(part.normals && part.normals.length === vertCount * 3);
    if (hasNormals && part.normals) {
      for (let i = 0; i < vertCount; i++) {
        norm
          .set(part.normals[i * 3], part.normals[i * 3 + 1], part.normals[i * 3 + 2])
          .applyMatrix3(normalMatrix)
          .normalize();
        lines.push(`vn ${norm.x.toFixed(6)} ${norm.y.toFixed(6)} ${norm.z.toFixed(6)}`);
      }
    }

    const fmtIdx = (localIdx: number): string => {
      const vi = vOffset + localIdx;
      if (hasUv && hasNormals) return `${vi}/${vtOffset + localIdx}/${vnOffset + localIdx}`;
      if (hasUv) return `${vi}/${vtOffset + localIdx}`;
      if (hasNormals) return `${vi}//${vnOffset + localIdx}`;
      return `${vi}`;
    };

    const q = part.quads;
    for (let i = 0; i < q.length; i += 4) {
      const a = q[i];
      const b = q[i + 1];
      const c = q[i + 2];
      const d = q[i + 3];
      if (c === d) {
        lines.push(`f ${fmtIdx(a)} ${fmtIdx(b)} ${fmtIdx(c)}`);
      } else {
        lines.push(`f ${fmtIdx(a)} ${fmtIdx(b)} ${fmtIdx(c)} ${fmtIdx(d)}`);
      }
    }

    lines.push('');
    vOffset += vertCount;
    if (hasUv) vtOffset += vertCount;
    if (hasNormals) vnOffset += vertCount;
  }

  return lines.join('\n');
}

export function exportQuadObj(asset: LoadedModelAsset, result: RetopologyResult): string {
  const fileName = `${asset.baseName}_retopologised_quads.obj`;
  const text = buildQuadObjText(asset, result);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, fileName);
  return fileName;
}

export function exportQualityReportJson(
  asset: LoadedModelAsset,
  result: RetopologyResult
): string {
  const fileName = `${asset.baseName}_retopology_report.json`;
  const payload = {
    application: 'AssetBench RetopoLab',
    generatedAt: result.timestampIso,
    engine: result.engineInfo,
    sourceModel: {
      fileName: asset.fileName,
      format: asset.fileFormat,
      fileSizeBytes: asset.fileSizeBytes,
      triangles: asset.analysis.totalTriangles,
      vertices: asset.analysis.totalVertices,
      meshes: asset.analysis.meshCount,
      materials: asset.analysis.materialCount,
      textures: asset.analysis.textureCount,
      boundingBoxSize: asset.analysis.boundingBoxSize,
      surfaceArea: asset.analysis.surfaceArea,
      hasUVs: asset.analysis.hasUVs,
      hasSkinnedMeshes: asset.analysis.hasSkinnedMeshes,
      hasMorphTargets: asset.analysis.hasMorphTargets,
      animationCount: asset.analysis.animationCount,
    },
    settings: result.settingsUsed,
    outputSummary: {
      totalFaces: result.totalQuads,
      trueQuads: result.totalTrueQuads,
      fallbackTriangles: result.totalFallbackTris,
      quadRatioPercent: Number(result.quadRatioPercent.toFixed(2)),
      triangulatedTriangles: result.totalTriangulatedTriangles,
      vertices: result.totalVertices,
      triangleReductionPercent: Number(result.triangleReductionPercent.toFixed(2)),
      processedMeshes: result.processedMeshCount,
      skippedMeshes: result.skippedMeshCount,
      estimatedGlbBytes: result.estimatedGlbBytes,
      estimatedObjBytes: result.estimatedObjBytes,
      processingTimeMs: Math.round(result.totalProcessingTimeMs),
    },
    surfaceDeviation: result.deviation,
    overallQualityStatus: result.overallStatus,
    qualityChecks: result.qualityChecks,
    parts: result.parts.map((p) => ({
      partId: p.partId,
      name: p.partName,
      quadCount: p.quadCount,
      trueQuadCount: p.trueQuadCount,
      triangleFaceCount: p.triangleFaceCount,
      vertices: Math.floor(p.vertices.length / 3),
      watertight: p.watertight,
      quality: p.quality,
      uvTransferred: p.uvTransferred,
      surfaceProjected: p.surfaceProjected,
      processingTimeMs: Math.round(p.processingTimeMs),
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, fileName);
  return fileName;
}
