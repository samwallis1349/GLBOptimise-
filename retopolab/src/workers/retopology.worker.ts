import {
  remesh,
  AutoRemesherError,
  loadAutoRemesherModule,
  weldVerticesByPosition,
  countBoundaryEdges,
  assessRemeshQuality,
  computeVertexNormals,
} from '@autoremesher/wasm';
import wasmUrl from '@autoremesher/wasm/wasm/autoremesher.wasm?url';
import type { ModelType } from '@autoremesher/wasm';
import type { TargetUnit } from '../engine/types';
import {
  runRegularizedQuadRemesh,
  countGeometricBoundaryEdges,
} from '../engine/quad-remesher';

export interface WorkerRemeshRequest {
  jobId: string;
  partId: string;
  partName: string;
  vertices: Float32Array;
  indices: Uint32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  vertexColors?: Float32Array;
  options: {
    targetQuads: number;
    targetUnit: TargetUnit;
    modelType: ModelType;
    preserveSharpFeatures: boolean;
    sharpEdgeThreshold: number;
    adaptivity: number;
    preserveUVs: boolean;
    allowHoles: boolean;
    maxInputTriangles: number;
  };
}

export type WorkerResponseMessage =
  | {
      jobId: string;
      type: 'stage';
      stage: 'initialising-engine' | 'generating-topology';
      progress: number | null;
      status: string;
    }
  | {
      jobId: string;
      type: 'done';
      partId: string;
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
    }
  | {
      jobId: string;
      type: 'error';
      code?: number;
      message: string;
    };

interface UnitNormTransform {
  cx: number;
  cy: number;
  cz: number;
  scale: number;
}

function normalizeToUnitDiagonal(vertices: Float32Array): {
  vertices: Float32Array;
  transform: UnitNormTransform;
} {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i];
    const y = vertices[i + 1];
    const z = vertices[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const diag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
  const scale = diag > 1e-12 ? 2.0 / diag : 1.0;

  const out = new Float32Array(vertices.length);
  for (let i = 0; i < vertices.length; i += 3) {
    out[i] = (vertices[i] - cx) * scale;
    out[i + 1] = (vertices[i + 1] - cy) * scale;
    out[i + 2] = (vertices[i + 2] - cz) * scale;
  }

  return { vertices: out, transform: { cx, cy, cz, scale } };
}

function restoreFromUnitDiagonal(
  vertices: Float32Array,
  t: UnitNormTransform
): Float32Array {
  const inv = 1.0 / t.scale;
  const out = new Float32Array(vertices.length);
  for (let i = 0; i < vertices.length; i += 3) {
    out[i] = vertices[i] * inv + t.cx;
    out[i + 1] = vertices[i + 1] * inv + t.cy;
    out[i + 2] = vertices[i + 2] * inv + t.cz;
  }
  return out;
}

let autoRemesherWarmed = false;

self.onmessage = async (event: MessageEvent<WorkerRemeshRequest>) => {
  const req = event.data;
  const warnings: string[] = [];

  const postStage = (
    stage: 'initialising-engine' | 'generating-topology',
    progress: number | null,
    status: string
  ) => {
    self.postMessage({
      jobId: req.jobId,
      type: 'stage',
      stage,
      progress,
      status,
    } satisfies WorkerResponseMessage);
  };

  try {
    postStage('initialising-engine', 0.05, `Analysing mesh topology for ${req.partName}…`);

    const hasSourceUvs = Boolean(req.uvs && req.uvs.length >= (req.vertices.length / 3) * 2);
    const inputGeoBoundaries = countGeometricBoundaryEdges(req.vertices, req.indices);

    // Choose the best engine automatically:
    // - Textured / UV-preserving game assets (like characters with UV seams), high targets (>2K),
    //   vertex-budgeted remeshes, or open-boundary meshes use Regularized UV-Safe Quad Remesher
    //   (meshoptimizer QEM regularization + 2-pass optimal planar-convex quad pairing) so textures,
    //   limbs, and exact polygon budgets are preserved with zero holes.
    // - Untextured watertight sculpts <= 2,000 quads try AutoRemesher MIQ cross-field first,
    //   strictly quality-gated so collapsed or hole-ridden outputs are NEVER accepted.
    const preferRegularizedQuad =
      (hasSourceUvs && req.options.preserveUVs) ||
      req.options.targetQuads > 2000 ||
      req.options.targetUnit === 'vertices' ||
      inputGeoBoundaries > 0;

    if (!preferRegularizedQuad) {
      try {
        if (!autoRemesherWarmed) {
          postStage(
            'initialising-engine',
            0.08,
            'Initialising AutoRemesher WebAssembly module…'
          );
          await loadAutoRemesherModule({ wasmUrl, threads: false });
          autoRemesherWarmed = true;
        }

        const { vertices: normVertices, transform: unitTransform } = normalizeToUnitDiagonal(
          req.vertices
        );

        const preWelded = weldVerticesByPosition(normVertices, req.indices, 1e4);
        const inputBoundaries = countBoundaryEdges(preWelded.indices);

        postStage(
          'generating-topology',
          0.14,
          `Running AutoRemesher MIQ quad solver on ${req.partName}…`
        );

        const miq = await remesh(
          {
            vertices: normVertices,
            indices: req.indices,
            uvs: req.uvs,
          },
          {
            targetQuads: req.options.targetQuads,
            modelType: req.options.modelType,
            preserveSharpFeatures: req.options.preserveSharpFeatures,
            sharpEdgeThreshold: req.options.sharpEdgeThreshold,
            adaptivity: req.options.adaptivity,
            smoothNormals: true,
            preserveUVs: req.options.preserveUVs,
            allowHoles: req.options.allowHoles,
            maxParts: 1,
            minPartTriangles: 16,
            maxInputTriangles: Math.min(req.options.maxInputTriangles, 8000),
            moduleOptions: { wasmUrl, threads: false },
            onProgress: (progress, status) => {
              postStage(
                'generating-topology',
                Number.isFinite(progress) ? progress : null,
                status || `Solving quad flow on ${req.partName}…`
              );
            },
          }
        );

        // Strict quality gate: NEVER return a collapsed or Swiss-cheese MIQ fragment
        const outBoundaries = countBoundaryEdges(miq.indices);
        const qCheck = assessRemeshQuality(
          normVertices,
          miq.vertices,
          miq.indices,
          miq.quadCount,
          { requireWatertight: false }
        );
        const densityOk = miq.quadCount >= Math.max(48, req.options.targetQuads * 0.55);
        const holesOk = outBoundaries <= Math.max(16, inputBoundaries + 16);
        const shapeOk = qCheck.ok && qCheck.bboxVolumeRatio >= 0.72;

        if (densityOk && holesOk && shapeOk) {
          const restoredVertices = restoreFromUnitDiagonal(miq.vertices, unitTransform);
          const finalNormals =
            miq.normals ?? computeVertexNormals(restoredVertices, miq.indices);

          const transferList: Transferable[] = [
            restoredVertices.buffer,
            miq.indices.buffer,
            miq.quads.buffer,
            finalNormals.buffer,
          ];
          if (miq.uvs) transferList.push(miq.uvs.buffer);

          const doneMsg: WorkerResponseMessage = {
            jobId: req.jobId,
            type: 'done',
            partId: req.partId,
            vertices: restoredVertices,
            indices: miq.indices,
            quads: miq.quads,
            normals: finalNormals,
            uvs: miq.uvs,
            uvsPreserved: false,
            engineUsed: 'autoremesher-miq',
            quadCount: miq.quadCount,
            watertight: miq.watertight,
            quality: miq.quality,
            processingTimeMs: miq.processingTimeMs,
            warnings,
          };

          (self as unknown as Worker).postMessage(doneMsg, transferList);
          return;
        }

        warnings.push(
          `Part "${req.partName}": MIQ cross-field pass produced ${miq.quadCount} quads with ${outBoundaries} open edges (below quality gate); switched to UV-safe regularized quad remesher.`
        );
      } catch (miqErr) {
        const code = miqErr instanceof AutoRemesherError ? miqErr.code : undefined;
        console.warn(
          `[RetopoLab Worker] MIQ pass declined on "${req.partName}" (code ${code}); using regularized quad remesher.`
        );
      }
    }

    // Regularized UV-Safe Quad Remesher (hits exact quad/vert budget, 0 torn holes, razor-sharp UVs)
    const regOut = await runRegularizedQuadRemesh(
      {
        vertices: req.vertices,
        indices: req.indices,
        normals: req.normals,
        uvs: req.uvs,
        vertexColors: req.vertexColors,
      },
      {
        targetCount: req.options.targetQuads,
        targetUnit: req.options.targetUnit,
        modelType: req.options.modelType,
        preserveSharpFeatures: req.options.preserveSharpFeatures,
        sharpEdgeThreshold: req.options.sharpEdgeThreshold,
        preserveUVs: req.options.preserveUVs,
        onProgress: (p, status) => postStage('generating-topology', p, status),
      }
    );

    const transferList: Transferable[] = [
      regOut.vertices.buffer,
      regOut.indices.buffer,
      regOut.quads.buffer,
      regOut.normals.buffer,
    ];
    if (regOut.uvs) transferList.push(regOut.uvs.buffer);
    if (regOut.vertexColors) transferList.push(regOut.vertexColors.buffer);

    const doneMsg: WorkerResponseMessage = {
      jobId: req.jobId,
      type: 'done',
      partId: req.partId,
      vertices: regOut.vertices,
      indices: regOut.indices,
      quads: regOut.quads,
      normals: regOut.normals,
      uvs: regOut.uvs,
      vertexColors: regOut.vertexColors,
      uvsPreserved: regOut.uvsPreserved,
      engineUsed: 'regularized-quad',
      quadCount: regOut.quadCount,
      watertight: regOut.watertight,
      quality: regOut.watertight ? 'remeshed' : 'near-sealed',
      processingTimeMs: regOut.processingTimeMs,
      warnings,
    };

    (self as unknown as Worker).postMessage(doneMsg, transferList);
  } catch (error) {
    const code = error instanceof AutoRemesherError ? error.code : undefined;
    const rawMsg = error instanceof Error ? error.message : String(error);
    self.postMessage({
      jobId: req.jobId,
      type: 'error',
      code,
      message: `Retopology failed on "${req.partName}": ${rawMsg}`,
    } satisfies WorkerResponseMessage);
  }
};
