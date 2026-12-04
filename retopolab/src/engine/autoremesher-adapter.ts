import * as THREE from 'three';
import { computeVertexNormals } from '@autoremesher/wasm';
import type {
  LoadedModelAsset,
  ProcessingStage,
  RetopoPartResult,
  RetopoSettings,
  RetopologyResult,
} from './types';
import { prepareMergedParts, prepareMeshPart, type PreparedMeshPart } from './mesh-preparation';
import {
  measurePartSurfaceDeviation,
  projectVerticesOntoSurface,
  summariseSurfaceDeviation,
} from './surface-projection';
import { transferMeshAttributes } from './attribute-transfer';
import {
  applyDeviationHeatmapColors,
  buildBoundaryWireframeGeometry,
  buildQuadWireframeGeometry,
  estimateOutputFileSizes,
} from './geometry-comparison';
import { validateRetopologyResult } from './mesh-validation';
import type { WorkerRemeshRequest, WorkerResponseMessage } from '../workers/retopology.worker';

export interface RetopoRunCallbacks {
  onStage: (update: {
    stage: ProcessingStage;
    stageIndex: number;
    message: string;
    partProgress: string;
    progress: number | null;
  }) => void;
}

export class AutoRemesherAdapter {
  private worker: Worker | null = null;
  private activeJobId: string | null = null;
  private activeReject: ((reason?: unknown) => void) | null = null;

  public isRunning(): boolean {
    return this.activeJobId !== null;
  }

  public cancel(): void {
    if (!this.activeJobId) return;
    this.activeJobId = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.activeReject) {
      const reject = this.activeReject;
      this.activeReject = null;
      reject(new Error('CANCELLED_BY_USER'));
    }
  }

  public dispose(): void {
    this.cancel();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private getOrCreateWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/retopology.worker.ts', import.meta.url),
        { type: 'module' }
      );
    }
    return this.worker;
  }

  private runPartInWorker(
    jobId: string,
    part: PreparedMeshPart,
    targetQuadsForPart: number,
    settings: RetopoSettings,
    partLabel: string,
    callbacks: RetopoRunCallbacks
  ): Promise<{
    vertices: Float32Array;
    indices: Uint32Array;
    quads: Uint32Array;
    normals?: Float32Array;
    uvs?: Float32Array;
    vertexColors?: Float32Array;
    uvsPreserved: boolean;
    engineUsed: 'regularized-quad' | 'autoremesher-miq';
    quadCount: number;
    watertight: boolean;
    quality: 'remeshed' | 'near-sealed';
    processingTimeMs: number;
    warnings: string[];
  }> {
    return new Promise((resolve, reject) => {
      const worker = this.getOrCreateWorker();
      this.activeReject = reject;

      const handleMessage = (ev: MessageEvent<WorkerResponseMessage>) => {
        const msg = ev.data;
        if (msg.jobId !== jobId) return;

        if (msg.type === 'stage') {
          callbacks.onStage({
            stage: msg.stage,
            stageIndex: msg.stage === 'initialising-engine' ? 3 : 4,
            message: msg.status,
            partProgress: partLabel,
            progress: msg.progress,
          });
          return;
        }

        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        this.activeReject = null;

        if (msg.type === 'error') {
          reject(new Error(msg.message));
          return;
        }

        if (msg.type === 'done') {
          resolve({
            vertices: msg.vertices,
            indices: msg.indices,
            quads: msg.quads,
            normals: msg.normals,
            uvs: msg.uvs,
            vertexColors: msg.vertexColors,
            uvsPreserved: msg.uvsPreserved,
            engineUsed: msg.engineUsed,
            quadCount: msg.quadCount,
            watertight: msg.watertight,
            quality: msg.quality,
            processingTimeMs: msg.processingTimeMs,
            warnings: msg.warnings,
          });
        }
      };

      const handleError = (err: ErrorEvent) => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        this.activeReject = null;
        // Recreate worker cleanly after an unhandled crash
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(err.message || 'WebAssembly worker encountered an unexpected error.'));
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);

      // Copy buffers for transfer so prepared buffers remain available on main thread for BVH projection/UV transfer
      const verticesCopy = new Float32Array(part.vertices);
      const indicesCopy = new Uint32Array(part.indices);
      const normalsCopy = part.normals ? new Float32Array(part.normals) : undefined;
      const uvsCopy = part.uvs ? new Float32Array(part.uvs) : undefined;
      const colorsCopy = part.vertexColors ? new Float32Array(part.vertexColors) : undefined;

      const transfer: Transferable[] = [verticesCopy.buffer, indicesCopy.buffer];
      if (normalsCopy) transfer.push(normalsCopy.buffer);
      if (uvsCopy) transfer.push(uvsCopy.buffer);
      if (colorsCopy) transfer.push(colorsCopy.buffer);

      const effectiveMaxInput = settings.preserveSurfaceDetail
        ? Math.min(settings.maxInputTriangles, 10000)
        : Math.min(settings.maxInputTriangles, 7500);

      const request: WorkerRemeshRequest = {
        jobId,
        partId: part.partId,
        partName: part.partName,
        vertices: verticesCopy,
        indices: indicesCopy,
        normals: normalsCopy,
        uvs: uvsCopy,
        vertexColors: colorsCopy,
        options: {
          targetQuads: targetQuadsForPart,
          targetUnit: settings.targetUnit,
          modelType: settings.mode,
          preserveSharpFeatures: settings.preserveSharpFeatures,
          sharpEdgeThreshold: settings.sharpEdgeThreshold,
          adaptivity: settings.adaptiveDistribution ? settings.adaptivity : 0.05,
          preserveUVs: settings.preserveUVs,
          allowHoles: settings.allowOpenBoundaries,
          maxInputTriangles: effectiveMaxInput,
        },
      };

      worker.postMessage(request, transfer);
    });
  }

  public async runRetopology(
    asset: LoadedModelAsset,
    selectedPartIds: string[],
    settings: RetopoSettings,
    callbacks: RetopoRunCallbacks
  ): Promise<RetopologyResult> {
    if (this.activeJobId) {
      throw new Error('A retopology job is already running. Cancel it before starting a new job.');
    }

    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.activeJobId = jobId;
    const totalStart = performance.now();
    const engineWarnings: string[] = [];

    try {
      // Stage 1: Analysing selection
      callbacks.onStage({
        stage: 'analysing',
        stageIndex: 1,
        message: 'Validating selected mesh parts and transforms…',
        partProgress: '',
        progress: 0.04,
      });

      const selectedPartsMeta = asset.analysis.parts.filter(
        (p) => p.eligible && selectedPartIds.includes(p.id)
      );
      if (selectedPartsMeta.length === 0) {
        throw new Error('Select at least one eligible mesh part before generating retopology.');
      }

      // Stage 2: Preparing geometry
      callbacks.onStage({
        stage: 'preparing',
        stageIndex: 2,
        message: `Preparing ${selectedPartsMeta.length} mesh part(s) for WASM solver…`,
        partProgress: '',
        progress: 0.08,
      });

      const preparedParts: PreparedMeshPart[] = [];
      if (settings.preserveMaterialBoundaries || selectedPartsMeta.length === 1) {
        for (const meta of selectedPartsMeta) {
          const mesh = asset.originalMeshes[meta.meshIndex];
          if (!mesh) continue;
          preparedParts.push(
            prepareMeshPart(mesh, meta.id, meta.name, meta.meshIndex, false)
          );
        }
      } else {
        const indices = selectedPartsMeta.map((p) => p.meshIndex);
        preparedParts.push(prepareMergedParts(asset.originalMeshes, indices));
      }

      // Allocate target quad counts proportionally across parts by triangle weight
      const totalSelectedTris = preparedParts.reduce(
        (acc, p) => acc + p.originalTriangleCount,
        0
      );
      const partQuadTargets = preparedParts.map((p) => {
        if (preparedParts.length === 1) return settings.targetQuads;
        const share = p.originalTriangleCount / Math.max(1, totalSelectedTris);
        return Math.max(120, Math.round(settings.targetQuads * share));
      });

      const retopoParts: RetopoPartResult[] = [];
      const retopoRoot = new THREE.Group();
      retopoRoot.name = `${asset.baseName}_RetopoLab`;

      const quadWireframeRoot = new THREE.Group();
      quadWireframeRoot.name = `${asset.baseName}_QuadWireframe`;

      const boundaryWireframeRoot = new THREE.Group();
      boundaryWireframeRoot.name = `${asset.baseName}_BoundaryWireframe`;

      const heatmapRoot = new THREE.Group();
      heatmapRoot.name = `${asset.baseName}_DeviationHeatmap`;

      const quadLineMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
      });
      const boundaryLineMat = new THREE.LineBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.95,
      });
      const heatmapMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });

      const allPartDistances: Float32Array[] = [];
      let totalQuads = 0;
      let totalTrueQuads = 0;
      let totalFallbackTris = 0;
      let totalTriangulatedTriangles = 0;
      let totalVertices = 0;

      // Stage 3 & 4: Run each part through AutoRemesher WASM Worker
      for (let i = 0; i < preparedParts.length; i++) {
        if (this.activeJobId !== jobId) {
          throw new Error('CANCELLED_BY_USER');
        }

        const prepared = preparedParts[i];
        const partLabel =
          preparedParts.length > 1
            ? `Part ${i + 1} / ${preparedParts.length}: ${prepared.partName}`
            : prepared.partName;

        const workerOut = await this.runPartInWorker(
          jobId,
          prepared,
          partQuadTargets[i],
          settings,
          partLabel,
          callbacks
        );

        engineWarnings.push(...workerOut.warnings);

        if (this.activeJobId !== jobId) {
          throw new Error('CANCELLED_BY_USER');
        }

        // Stage 5: Reconstruct surface, BVH projection, attribute transfer, normals
        callbacks.onStage({
          stage: 'reconstructing',
          stageIndex: 5,
          message: `Reconstructing surface, UVs & normals for ${prepared.partName}…`,
          partProgress: partLabel,
          progress: 0.75 + (i / preparedParts.length) * 0.15,
        });

        let finalVertices = workerOut.vertices;
        let surfaceProjected = false;
        let projectedVertexCount = 0;

        // Only run BVH surface projection on newly-synthesised MIQ vertices;
        // regularized UV-safe vertices already sit directly on the source surface with exact seam splits.
        if (settings.preserveSurfaceDetail && workerOut.engineUsed === 'autoremesher-miq') {
          const proj = projectVerticesOntoSurface(
            prepared.vertices,
            prepared.indices,
            finalVertices,
            settings.mode === 'hardSurface' ? 0.55 : 0.72
          );
          finalVertices = proj.vertices;
          surfaceProjected = proj.projectedCount > 0;
          projectedVertexCount = proj.projectedCount;
        }

        // Preserve exact UV/crease normals from regularized engine, or recompute smooth normals for MIQ
        const finalNormals =
          workerOut.engineUsed === 'regularized-quad' &&
          workerOut.normals &&
          workerOut.normals.length === finalVertices.length
            ? workerOut.normals
            : computeVertexNormals(finalVertices, workerOut.indices);

        // Keep exact UV-seam-preserved UVs & vertex colors directly when available (zero texture smearing!)
        let finalUvs: Float32Array | undefined;
        let finalVertexColors: Float32Array | undefined;
        let uvTransferred = false;

        if (workerOut.uvsPreserved && workerOut.uvs) {
          finalUvs = workerOut.uvs;
          finalVertexColors = workerOut.vertexColors;
          uvTransferred = settings.preserveUVs;
        } else {
          const transferred = transferMeshAttributes({
            sourceVertices: prepared.vertices,
            sourceIndices: prepared.indices,
            sourceUvs: prepared.uvs,
            sourceVertexColors: prepared.vertexColors,
            targetVertices: finalVertices,
            preserveUVs: settings.preserveUVs,
          });
          finalUvs = transferred.uvs ?? workerOut.uvs;
          finalVertexColors = transferred.vertexColors ?? workerOut.vertexColors;
          uvTransferred = Boolean(
            settings.preserveUVs && (transferred.uvTransferred || (finalUvs && finalUvs.length > 0))
          );
        }

        // Count true 4-sided quads vs encoded triangles (i2 === i3)
        let trueQuadCount = 0;
        let triangleFaceCount = 0;
        for (let q = 0; q < workerOut.quads.length; q += 4) {
          if (workerOut.quads[q + 2] === workerOut.quads[q + 3]) {
            triangleFaceCount++;
          } else {
            trueQuadCount++;
          }
        }

        // Measure true nearest-surface deviation for this part in world units
        const worldSourceVerts = transformPositions(prepared.vertices, prepared.worldMatrix);
        const worldRetopoVerts = transformPositions(finalVertices, prepared.worldMatrix);
        const dev = measurePartSurfaceDeviation(
          worldSourceVerts,
          prepared.indices,
          worldRetopoVerts
        );
        allPartDistances.push(dev.perVertexDistances);

        // Construct Three.js render geometry preserving original transform & material
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(finalVertices, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(finalNormals, 3));
        geo.setIndex(new THREE.BufferAttribute(workerOut.indices, 1));
        if (finalUvs && finalUvs.length === (finalVertices.length / 3) * 2) {
          geo.setAttribute('uv', new THREE.BufferAttribute(finalUvs, 2));
        }
        if (finalVertexColors && finalVertexColors.length === finalVertices.length) {
          geo.setAttribute('color', new THREE.BufferAttribute(finalVertexColors, 3));
        }
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const sourceMesh = asset.originalMeshes[prepared.sourceMeshIndex];
        let material: THREE.Material;
        if (sourceMesh && sourceMesh.material) {
          const srcMat = Array.isArray(sourceMesh.material)
            ? sourceMesh.material[0]
            : sourceMesh.material;
          material = srcMat.clone();
          if (finalVertexColors && 'vertexColors' in material) {
            (material as THREE.MeshStandardMaterial).vertexColors = true;
          }
        } else {
          material = new THREE.MeshStandardMaterial({
            color: 0xd4d4d8,
            roughness: 0.55,
            metalness: 0.1,
          });
        }

        const outMesh = new THREE.Mesh(geo, material);
        outMesh.name = prepared.partName;
        outMesh.castShadow = true;
        outMesh.receiveShadow = true;
        applyMatrixToObject(outMesh, prepared.worldMatrix);
        outMesh.userData.partId = prepared.partId;
        retopoRoot.add(outMesh);

        // Build true quad wireframe overlay
        const quadWireGeo = buildQuadWireframeGeometry(finalVertices, workerOut.quads);
        const quadLines = new THREE.LineSegments(quadWireGeo, quadLineMat);
        quadLines.name = `${prepared.partName}_quads`;
        applyMatrixToObject(quadLines, prepared.worldMatrix);
        quadWireframeRoot.add(quadLines);

        // Build open boundary wireframe highlight
        const boundaryGeo = buildBoundaryWireframeGeometry(finalVertices, workerOut.indices);
        const boundaryLines = new THREE.LineSegments(boundaryGeo, boundaryLineMat);
        boundaryLines.name = `${prepared.partName}_boundaries`;
        applyMatrixToObject(boundaryLines, prepared.worldMatrix);
        boundaryWireframeRoot.add(boundaryLines);

        // Build deviation heatmap mesh
        const heatGeo = geo.clone();
        const tolDist = Math.max(
          asset.analysis.boundingBoxDiagonal * (settings.deviationTolerancePercent / 100),
          1e-6
        );
        applyDeviationHeatmapColors(heatGeo, dev.perVertexDistances, tolDist);
        const heatMesh = new THREE.Mesh(heatGeo, heatmapMat);
        heatMesh.name = `${prepared.partName}_heatmap`;
        applyMatrixToObject(heatMesh, prepared.worldMatrix);
        heatMesh.userData.perVertexDeviations = dev.perVertexDistances;
        heatmapRoot.add(heatMesh);

        const partResult: RetopoPartResult = {
          partId: prepared.partId,
          partName: prepared.partName,
          sourceMeshIndex: prepared.sourceMeshIndex,
          vertices: finalVertices,
          indices: workerOut.indices,
          quads: workerOut.quads,
          normals: finalNormals,
          uvs: finalUvs,
          vertexColors: finalVertexColors,
          quadCount: workerOut.quadCount,
          trueQuadCount,
          triangleFaceCount,
          watertight: workerOut.watertight,
          quality: workerOut.quality,
          processingTimeMs: workerOut.processingTimeMs,
          uvTransferred,
          surfaceProjected,
          projectedVertexCount,
          perVertexDeviations: dev.perVertexDistances,
        };

        retopoParts.push(partResult);
        totalQuads += partResult.quadCount;
        totalTrueQuads += trueQuadCount;
        totalFallbackTris += triangleFaceCount;
        totalTriangulatedTriangles += Math.floor(partResult.indices.length / 3);
        totalVertices += Math.floor(partResult.vertices.length / 3);
      }

      // Stage 6: Validate geometry & summarise surface deviation
      callbacks.onStage({
        stage: 'validating',
        stageIndex: 6,
        message: 'Running topology, normal, UV, and surface deviation quality checks…',
        partProgress: '',
        progress: 0.94,
      });

      retopoRoot.updateMatrixWorld(true);
      const deviation = summariseSurfaceDeviation(
        allPartDistances,
        asset.analysis.boundingBoxDiagonal,
        settings.deviationTolerancePercent
      );

      const { checks, overallStatus } = validateRetopologyResult({
        originalAnalysis: asset.analysis,
        originalRoot: asset.originalRoot,
        retopoRoot,
        parts: retopoParts,
        deviation,
        settings,
      });

      const { estimatedGlbBytes, estimatedObjBytes } = estimateOutputFileSizes(retopoParts);
      const originalSelectedTris = preparedParts.reduce(
        (acc, p) => acc + p.originalTriangleCount,
        0
      );
      const triangleReductionPercent =
        originalSelectedTris > 0
          ? ((originalSelectedTris - totalTriangulatedTriangles) / originalSelectedTris) * 100
          : 0;
      const quadRatioPercent =
        totalQuads > 0 ? (totalTrueQuads / totalQuads) * 100 : 0;

      const totalProcessingTimeMs = performance.now() - totalStart;

      // Stage 7: Ready
      callbacks.onStage({
        stage: 'ready',
        stageIndex: 7,
        message: 'Retopology complete and ready for inspection and export.',
        partProgress: '',
        progress: 1,
      });

      return {
        parts: retopoParts,
        retopoRoot,
        quadWireframeRoot,
        boundaryWireframeRoot,
        heatmapRoot,
        totalQuads,
        totalTrueQuads,
        totalFallbackTris,
        totalTriangulatedTriangles,
        totalVertices,
        processedMeshCount: selectedPartsMeta.length,
        skippedMeshCount: asset.analysis.meshCount - selectedPartsMeta.length,
        estimatedGlbBytes,
        estimatedObjBytes,
        triangleReductionPercent,
        quadRatioPercent,
        totalProcessingTimeMs,
        deviation,
        qualityChecks: checks,
        overallStatus,
        settingsUsed: { ...settings },
        engineInfo: {
          name: '@autoremesher/wasm',
          version: '0.2.0',
          threading: 'single-threaded',
          warnings: engineWarnings,
        },
        timestampIso: new Date().toISOString(),
      };
    } finally {
      if (this.activeJobId === jobId) {
        this.activeJobId = null;
      }
    }
  }
}

function applyMatrixToObject(obj: THREE.Object3D, matrix: THREE.Matrix4): void {
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  matrix.decompose(pos, quat, scale);
  obj.position.copy(pos);
  obj.quaternion.copy(quat);
  obj.scale.copy(scale);
  obj.updateMatrix();
}

function transformPositions(vertices: Float32Array, matrix: THREE.Matrix4): Float32Array {
  const out = new Float32Array(vertices.length);
  const v = new THREE.Vector3();
  for (let i = 0; i < vertices.length; i += 3) {
    v.set(vertices[i], vertices[i + 1], vertices[i + 2]).applyMatrix4(matrix);
    out[i] = v.x;
    out[i + 1] = v.y;
    out[i + 2] = v.z;
  }
  return out;
}

/**
 * Re-evaluates surface deviation metrics and updates heatmap vertex colors in place
 * whenever the user drags the tolerance slider without re-running WASM!
 */
export function updateDeviationTolerance(
  result: RetopologyResult,
  modelDiagonal: number,
  newTolerancePercent: number
): RetopologyResult {
  const allDistances = result.parts
    .map((p) => p.perVertexDeviations)
    .filter((d): d is Float32Array => Boolean(d));

  const deviation = summariseSurfaceDeviation(
    allDistances,
    modelDiagonal,
    newTolerancePercent
  );

  const tolDist = Math.max(modelDiagonal * (newTolerancePercent / 100), 1e-6);
  result.heatmapRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.perVertexDeviations) {
      applyDeviationHeatmapColors(
        obj.geometry,
        obj.userData.perVertexDeviations as Float32Array,
        tolDist
      );
    }
  });

  // Update surface-deviation quality check item
  const updatedChecks = result.qualityChecks.map((check) => {
    if (check.id !== 'surface-deviation' || !deviation.measured) return check;
    const status: 'passed' | 'warning' | 'failed' =
      deviation.withinTolerancePercent >= 95 &&
      deviation.averagePercentOfDiagonal <= newTolerancePercent * 0.6
        ? 'passed'
        : deviation.withinTolerancePercent >= 80
          ? 'warning'
          : 'failed';
    return {
      ...check,
      status,
      summary: `${deviation.withinTolerancePercent.toFixed(1)}% within ${newTolerancePercent.toFixed(2)}% tol.`,
      detail: `Avg ${deviation.averagePercentOfDiagonal.toFixed(3)}% diag · Max ${deviation.maxPercentOfDiagonal.toFixed(3)}% diag (${deviation.sampleCount.toLocaleString('en-GB')} vertices sampled).`,
    };
  });

  const overallStatus: 'passed' | 'warning' | 'failed' = updatedChecks.some(
    (c) => c.status === 'failed'
  )
    ? 'failed'
    : updatedChecks.some((c) => c.status === 'warning')
      ? 'warning'
      : 'passed';

  return {
    ...result,
    deviation,
    qualityChecks: updatedChecks,
    overallStatus,
  };
}
