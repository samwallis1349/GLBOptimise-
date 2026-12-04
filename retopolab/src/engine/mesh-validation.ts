import * as THREE from 'three';
import {
  assessTriangleTopology,
  extractConnectedShells,
} from '@autoremesher/wasm';
import { countGeometricBoundaryEdges } from './quad-remesher';
import type {
  ModelAnalysis,
  QualityCheckItem,
  QualityStatus,
  RetopoPartResult,
  RetopoSettings,
  SurfaceDeviationMetrics,
} from './types';

function computeQuadEdgeUniformity(vertices: Float32Array, quads: Uint32Array): {
  meanEdge: number;
  coeffOfVariation: number;
} {
  let count = 0;
  let sum = 0;
  let sumSq = 0;

  const edgeLen = (a: number, b: number): number => {
    const dx = vertices[a * 3] - vertices[b * 3];
    const dy = vertices[a * 3 + 1] - vertices[b * 3 + 1];
    const dz = vertices[a * 3 + 2] - vertices[b * 3 + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };

  for (let i = 0; i < quads.length; i += 4) {
    const a = quads[i];
    const b = quads[i + 1];
    const c = quads[i + 2];
    const d = quads[i + 3];
    const edges = c === d ? [edgeLen(a, b), edgeLen(b, c), edgeLen(c, a)] : [edgeLen(a, b), edgeLen(b, c), edgeLen(c, d), edgeLen(d, a)];
    for (const l of edges) {
      if (Number.isFinite(l) && l > 0) {
        sum += l;
        sumSq += l * l;
        count++;
      }
    }
  }

  if (count === 0) return { meanEdge: 0, coeffOfVariation: 0 };
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return {
    meanEdge: mean,
    coeffOfVariation: mean > 1e-8 ? Math.sqrt(variance) / mean : 0,
  };
}

function measureNormalConsistency(
  vertices: Float32Array,
  indices: Uint32Array,
  normals: Float32Array
): {
  invertedOrInvalidRatio: number;
  checkedFaces: number;
} {
  const faceCount = Math.floor(indices.length / 3);
  if (faceCount === 0 || normals.length < vertices.length) {
    return { invertedOrInvalidRatio: 1, checkedFaces: 0 };
  }

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();
  const vn = new THREE.Vector3();

  let inconsistent = 0;
  let checked = 0;

  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i];
    const i1 = indices[i + 1];
    const i2 = indices[i + 2];

    ab.set(
      vertices[i1 * 3] - vertices[i0 * 3],
      vertices[i1 * 3 + 1] - vertices[i0 * 3 + 1],
      vertices[i1 * 3 + 2] - vertices[i0 * 3 + 2]
    );
    ac.set(
      vertices[i2 * 3] - vertices[i0 * 3],
      vertices[i2 * 3 + 1] - vertices[i0 * 3 + 1],
      vertices[i2 * 3 + 2] - vertices[i0 * 3 + 2]
    );
    fn.crossVectors(ab, ac);
    if (fn.lengthSq() < 1e-14) continue;
    fn.normalize();

    vn.set(
      normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3],
      normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1],
      normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2]
    );

    checked++;
    if (vn.lengthSq() < 1e-10 || vn.normalize().dot(fn) < 0) {
      inconsistent++;
    }
  }

  return {
    invertedOrInvalidRatio: checked > 0 ? inconsistent / checked : 0,
    checkedFaces: checked,
  };
}

export function validateRetopologyResult(params: {
  originalAnalysis: ModelAnalysis;
  originalRoot: THREE.Group;
  retopoRoot: THREE.Group;
  parts: RetopoPartResult[];
  deviation: SurfaceDeviationMetrics;
  settings: RetopoSettings;
}): { checks: QualityCheckItem[]; overallStatus: QualityStatus } {
  const { originalAnalysis, originalRoot, retopoRoot, parts, deviation, settings } = params;
  const checks: QualityCheckItem[] = [];

  // 1. Surface deviation
  if (!deviation.measured) {
    checks.push({
      id: 'surface-deviation',
      label: 'Surface deviation',
      status: 'not-measured',
      summary: 'Not measured',
      detail: 'No retopologised vertices were available for nearest-surface sampling.',
    });
  } else {
    const status: QualityStatus =
      deviation.withinTolerancePercent >= 95 && deviation.averagePercentOfDiagonal <= settings.deviationTolerancePercent * 0.6
        ? 'passed'
        : deviation.withinTolerancePercent >= 80
          ? 'warning'
          : 'failed';
    checks.push({
      id: 'surface-deviation',
      label: 'Surface deviation',
      status,
      summary: `${deviation.withinTolerancePercent.toFixed(1)}% within ${settings.deviationTolerancePercent.toFixed(2)}% tol.`,
      detail: `Avg ${deviation.averagePercentOfDiagonal.toFixed(3)}% diag · Max ${deviation.maxPercentOfDiagonal.toFixed(3)}% diag (${deviation.sampleCount.toLocaleString('en-GB')} vertices sampled).`,
    });
  }

  // 2. Silhouette preservation (bounding box extents & volume retention)
  const origBox = new THREE.Box3().setFromObject(originalRoot);
  const newBox = new THREE.Box3().setFromObject(retopoRoot);
  if (origBox.isEmpty() || newBox.isEmpty()) {
    checks.push({
      id: 'silhouette',
      label: 'Silhouette preservation',
      status: 'not-measured',
      summary: 'Not measured',
      detail: 'Unable to compute bounding extents.',
    });
  } else {
    const oSize = origBox.getSize(new THREE.Vector3());
    const nSize = newBox.getSize(new THREE.Vector3());
    const oDiag = Math.max(oSize.length(), 1e-6);
    const nDiag = nSize.length();
    const diagRatio = nDiag / oDiag;
    const maxAxisDelta = Math.max(
      Math.abs(oSize.x - nSize.x) / oDiag,
      Math.abs(oSize.y - nSize.y) / oDiag,
      Math.abs(oSize.z - nSize.z) / oDiag
    );
    const status: QualityStatus =
      diagRatio >= 0.94 && diagRatio <= 1.06 && maxAxisDelta <= 0.05
        ? 'passed'
        : diagRatio >= 0.85 && diagRatio <= 1.15
          ? 'warning'
          : 'failed';
    checks.push({
      id: 'silhouette',
      label: 'Silhouette preservation',
      status,
      summary: `${(diagRatio * 100).toFixed(1)}% extent match`,
      detail: `Diagonal ratio ${diagRatio.toFixed(3)} · Max axis drift ${(maxAxisDelta * 100).toFixed(2)}% of model diagonal.`,
    });
  }

  // Aggregate per-part topology checks
  let totalBoundaryEdges = 0;
  let totalNonManifoldEdges = 0;
  let totalDegenerates = 0;
  let totalDuplicateTris = 0;
  let totalConnectedShells = 0;
  let totalQuads = 0;
  let totalTrueQuads = 0;
  let weightedNormalBad = 0;
  let totalFacesChecked = 0;
  let weightedCoV = 0;
  let covWeight = 0;

  for (const part of parts) {
    const topo = assessTriangleTopology(part.vertices, part.indices);
    totalBoundaryEdges += countGeometricBoundaryEdges(part.vertices, part.indices);
    totalNonManifoldEdges += topo.nonManifoldEdges;
    totalDegenerates += topo.degenerateTriangles;
    totalDuplicateTris += topo.duplicateTriangles;
    totalConnectedShells += extractConnectedShells(part.indices).length;
    totalQuads += part.quadCount;
    totalTrueQuads += part.trueQuadCount;

    const normCheck = measureNormalConsistency(part.vertices, part.indices, part.normals);
    weightedNormalBad += normCheck.invertedOrInvalidRatio * normCheck.checkedFaces;
    totalFacesChecked += normCheck.checkedFaces;

    const unif = computeQuadEdgeUniformity(part.vertices, part.quads);
    weightedCoV += unif.coeffOfVariation * part.quadCount;
    covWeight += part.quadCount;
  }

  // 3. Open boundaries
  const boundaryStatus: QualityStatus =
    totalBoundaryEdges === 0
      ? 'passed'
      : settings.allowOpenBoundaries
        ? 'warning'
        : totalBoundaryEdges <= 24
          ? 'warning'
          : 'failed';
  checks.push({
    id: 'open-boundaries',
    label: 'Open boundaries',
    status: boundaryStatus,
    summary: totalBoundaryEdges === 0 ? 'Watertight (0 open)' : `${totalBoundaryEdges} open edges`,
    detail:
      totalBoundaryEdges === 0
        ? 'All mesh parts are closed and watertight.'
        : `${totalBoundaryEdges} half-edges have no twin face${settings.allowOpenBoundaries ? ' (open boundaries allowed by configuration)' : ''}.`,
  });

  // 4. Non-manifold edges
  checks.push({
    id: 'non-manifold',
    label: 'Non-manifold edges',
    status: totalNonManifoldEdges === 0 ? 'passed' : 'failed',
    summary: totalNonManifoldEdges === 0 ? '0 non-manifold' : `${totalNonManifoldEdges} non-manifold`,
    detail:
      totalNonManifoldEdges === 0
        ? 'Every interior edge is shared by at most two faces.'
        : `${totalNonManifoldEdges} edges are shared by 3 or more triangles.`,
  });

  // 5. Degenerate faces
  const degenTotal = totalDegenerates + totalDuplicateTris;
  checks.push({
    id: 'degenerate-faces',
    label: 'Degenerate faces',
    status: degenTotal === 0 ? 'passed' : degenTotal <= 5 ? 'warning' : 'failed',
    summary: degenTotal === 0 ? '0 degenerate' : `${degenTotal} issues`,
    detail: `${totalDegenerates} zero-area/collapsed triangles · ${totalDuplicateTris} duplicate triangles.`,
  });

  // 6. Normal consistency
  const badNormalRatio = totalFacesChecked > 0 ? weightedNormalBad / totalFacesChecked : 0;
  checks.push({
    id: 'normal-consistency',
    label: 'Normal consistency',
    status:
      totalFacesChecked === 0
        ? 'not-measured'
        : badNormalRatio <= 0.01
          ? 'passed'
          : badNormalRatio <= 0.08
            ? 'warning'
            : 'failed',
    summary:
      totalFacesChecked === 0
        ? 'Not measured'
        : `${((1 - badNormalRatio) * 100).toFixed(1)}% aligned`,
    detail: `Checked ${totalFacesChecked.toLocaleString('en-GB')} triangulated faces against vertex normal orientation.`,
  });

  // 7. Quad distribution
  const quadRatio = totalQuads > 0 ? (totalTrueQuads / totalQuads) * 100 : 0;
  const meanCoV = covWeight > 0 ? weightedCoV / covWeight : 0;
  const quadDistStatus: QualityStatus =
    quadRatio >= 90 && meanCoV <= 0.45
      ? 'passed'
      : quadRatio >= 75
        ? 'warning'
        : 'failed';
  checks.push({
    id: 'quad-distribution',
    label: 'Quad distribution',
    status: quadDistStatus,
    summary: `${quadRatio.toFixed(1)}% true quads`,
    detail: `${totalTrueQuads.toLocaleString('en-GB')} quads, ${(totalQuads - totalTrueQuads).toLocaleString('en-GB')} fallback tris · Edge-length CoV ${meanCoV.toFixed(2)}.`,
  });

  // 8. UV validity
  if (!originalAnalysis.hasUVs || !settings.preserveUVs) {
    checks.push({
      id: 'uv-validity',
      label: 'UV validity',
      status: 'not-measured',
      summary: !originalAnalysis.hasUVs ? 'No source UVs' : 'UV transfer off',
      detail: !originalAnalysis.hasUVs
        ? 'The original asset contains no UV coordinates to transfer.'
        : 'UV preservation was disabled in processing settings.',
    });
  } else {
    let totalVerts = 0;
    let validFiniteUvs = 0;
    let partsWithUvs = 0;
    for (const p of parts) {
      const vCount = p.vertices.length / 3;
      totalVerts += vCount;
      if (p.uvs && p.uvs.length === vCount * 2) {
        partsWithUvs++;
        for (let i = 0; i < vCount; i++) {
          const u = p.uvs[i * 2];
          const v = p.uvs[i * 2 + 1];
          if (Number.isFinite(u) && Number.isFinite(v) && Math.abs(u) <= 10 && Math.abs(v) <= 10) {
            validFiniteUvs++;
          }
        }
      }
    }
    const ratio = totalVerts > 0 ? (validFiniteUvs / totalVerts) * 100 : 0;
    checks.push({
      id: 'uv-validity',
      label: 'UV validity',
      status:
        partsWithUvs === parts.length && ratio >= 99
          ? 'passed'
          : ratio >= 85
            ? 'warning'
            : 'failed',
      summary: `${ratio.toFixed(1)}% valid UVs`,
      detail: `Transferred via closest-point barycentric projection across ${partsWithUvs}/${parts.length} parts. Note: UV island seams may show minor stretching.`,
    });
  }

  // 9. Missing materials
  let missingMatMeshes = 0;
  let totalRetopoMeshes = 0;
  retopoRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      totalRetopoMeshes++;
      if (!obj.material) missingMatMeshes++;
    }
  });
  checks.push({
    id: 'missing-materials',
    label: 'Missing materials',
    status: missingMatMeshes === 0 ? 'passed' : 'warning',
    summary: missingMatMeshes === 0 ? 'All assigned' : `${missingMatMeshes} unassigned`,
    detail:
      missingMatMeshes === 0
        ? `Material assignments reconstructed on all ${totalRetopoMeshes} output mesh(es).`
        : `${missingMatMeshes} output mesh(es) lacked an explicit material and received a neutral fallback.`,
  });

  // 10. Disconnected components
  const expectedShells = Math.max(1, parts.length);
  const extraShells = totalConnectedShells - expectedShells;
  checks.push({
    id: 'disconnected-components',
    label: 'Disconnected components',
    status: extraShells <= 0 ? 'passed' : extraShells <= 2 ? 'warning' : 'failed',
    summary: `${totalConnectedShells} shell${totalConnectedShells === 1 ? '' : 's'}`,
    detail: `Detected ${totalConnectedShells} connected manifold component(s) across ${parts.length} processed mesh part(s).`,
  });

  // Compute overall status
  let overallStatus: QualityStatus = 'passed';
  if (checks.some((c) => c.status === 'failed')) {
    overallStatus = 'failed';
  } else if (checks.some((c) => c.status === 'warning')) {
    overallStatus = 'warning';
  }

  return { checks, overallStatus };
}
