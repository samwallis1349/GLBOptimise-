import { readGlb } from './createIO.js';
import { exportGlb } from './export.js';
import { validateOptimisedGlb } from './validate.js';
import { classifyModel } from './classify.js';
import { evaluatePerformance } from './performance.js';
import { buildOptimisationPlan } from '../processing/buildPlan.js';
import { runCleanup } from '../processing/cleanup.js';
import { runMaterials } from '../processing/materials.js';
import { runTextures } from '../processing/textures.js';
import { runGeometry } from '../processing/geometry.js';
import { generateLodChain } from '../processing/lods.js';
import { runCompression } from '../processing/compression.js';
import { buildOperationReport } from '../processing/operationReport.js';
import { compareAnalyses } from './statistics.js';

/**
 * Runs the full AssetBench Environment Pipeline for one GLB:
 *
 *   Original GLB assets
 *     ↓
 *   1. Geometry optimiser   (Cleanup, decimation, LOD generation)
 *   2. Material optimiser   (Shared materials, solid-colour atlas, draw-call merge)
 *   3. Texture optimiser    (Resizing, repacking, WebP / KTX2 Basis Universal)
 *   4. Performance checker  (Triangles, draw calls, GPU memory, file size + Three.js/Desktop/Mobile check)
 *     ↓
 *   Final output: Optimised modular GLB environment (+ LOD chain pack)
 */
export async function optimiseModel({
  originalBuffer,
  originalAnalysis,
  presetId,
  advancedOverrides = null,
  onlyWhenSmaller = false,
  onProgress = () => {},
  onStage = () => {},
}) {
  const filename = originalAnalysis.file.filename;
  const executed = [];
  const warnings = [];
  const stages = {
    geometry: { status: 'waiting', summary: 'Decimation, cleanup, LOD generation' },
    textures: { status: 'waiting', summary: 'Repacking, resizing, KTX2' },
    materials: { status: 'waiting', summary: 'Atlases and shared materials' },
    performance: { status: 'waiting', summary: 'Triangles, draw calls, memory and file size' },
    output: { status: 'waiting', summary: 'Ready for Three.js, desktop and mobile' },
  };
  const setStage = (id, status, summary) => {
    stages[id] = { status, summary };
    onStage(id, status, summary, { ...stages });
  };

  onProgress('Checking model…');
  const classification = classifyModel(originalAnalysis);
  const { plan, requested, skipped } = buildOptimisationPlan(presetId, classification, advancedOverrides);

  const document = await readGlb(originalBuffer);
  const performanceBefore = originalAnalysis.performance ?? evaluatePerformance(document, originalBuffer.byteLength);

  // Stage 1: Geometry optimiser (cleanup, weld, decimation, reorder)
  setStage('geometry', 'running', 'Cleaning & decimating geometry…');
  onProgress('Geometry optimiser…');
  await runCleanup(document, plan, executed, warnings);
  await runGeometry(document, plan, executed, warnings);

  // Stage 2: Material optimiser (shared materials, solid-colour atlas, static draw-call merge)
  // Run BEFORE texture encoding so any newly packed atlas texture is also resized/KTX2-encoded!
  setStage('materials', 'running', 'Consolidating shared materials & atlases…');
  onProgress('Material optimiser…');
  const materialReport = await runMaterials(document, plan, classification, executed, warnings);
  setStage(
    'materials',
    'done',
    materialReport.atlasedCount >= 2
      ? `${materialReport.materialsBefore} → ${materialReport.materialsAfter} materials (${materialReport.atlasedCount} atlased) · ${materialReport.drawCallsBefore} → ${materialReport.drawCallsAfter} draw calls`
      : `${materialReport.materialsBefore} → ${materialReport.materialsAfter} materials · ${materialReport.drawCallsBefore} → ${materialReport.drawCallsAfter} draw calls`
  );

  // Stage 3: Texture optimiser (repacking, resizing, WebP / KTX2)
  setStage('textures', 'running', plan.textures.toKtx2 ? 'Resizing, repacking & encoding KTX2…' : 'Resizing & compressing textures…');
  onProgress('Texture optimiser…');
  const textureReport = await runTextures(document, plan, executed, warnings);
  setStage(
    'textures',
    'done',
    textureReport.ktx2Encoded > 0
      ? `${textureReport.ktx2Encoded} KTX2 Basis texture${textureReport.ktx2Encoded === 1 ? '' : 's'} · max ${plan.textures.maxSize || 'orig'}px`
      : textureReport.webpCount > 0
        ? `${textureReport.webpCount} WebP texture${textureReport.webpCount === 1 ? '' : 's'} · max ${plan.textures.maxSize || 'orig'}px`
        : `${textureReport.processed} texture${textureReport.processed === 1 ? '' : 's'} verified`
  );

  // Finish Stage 1b: LOD generation (from the material + texture optimised LOD0 before meshopt compression)
  let lods = [];
  if (plan.geometry.generateLods) {
    setStage('geometry', 'running', 'Generating LOD1 (50%) & LOD2 (25%)…');
    onProgress('Generating LOD chain…');
    lods = await generateLodChain(document, filename, plan, executed, warnings);
  }

  // Optional physics collider proxy generation (Box / Sphere / Capsule / Convex Hull)
  let colliderReport = null;
  if (plan.colliders?.enabled) {
    onProgress('Generating colliders…');
    try {
      const { addCollidersToDocument } = await import('../../../shared/physics/colliders.js');
      colliderReport = addCollidersToDocument(document, plan.colliders);
      if (colliderReport.created > 0) {
        executed.push(
          `generated ${colliderReport.created} ${plan.colliders.shape} collider node${colliderReport.created === 1 ? '' : 's'} (${colliderReport.totalTriangles} tris)`
        );
      } else {
        warnings.push('Collider generation found no eligible visual meshes.');
      }
    } catch (err) {
      warnings.push(`Collider generation skipped: ${err?.message || 'unknown error'}`);
    }
  }

  onProgress('Compressing…');
  await runCompression(document, plan, executed, warnings);

  onProgress('Writing GLB…');
  const candidateBuffer = await exportGlb(document);

  // Stage 4: Performance checker + mandatory Three.js validation
  setStage('performance', 'running', 'Checking triangles, draw calls, VRAM & size…');
  onProgress('Performance checker…');
  const validation = await validateOptimisedGlb(
    candidateBuffer,
    originalAnalysis,
    classification,
    filename.replace(/\.glb$/i, '_optimised.glb')
  );

  if (validation.status === 'FAIL') {
    setStage('performance', 'failed', validation.checks.find((c) => c.status === 'FAIL')?.message || 'Validation failed');
    setStage('output', 'failed', 'Output failed integrity check');
    return {
      success: false,
      classification,
      report: buildOperationReport({
        modelName: filename,
        preset: presetId,
        requested,
        executed,
        skipped,
        warnings,
        validation,
      }),
      validation,
      buffer: null,
      analysis: null,
      comparison: null,
      lods: [],
      stages,
      performanceBefore,
      performanceAfter: null,
      materialReport,
      textureReport,
      usedOriginalFallback: false,
    };
  }

  let finalBuffer = candidateBuffer;
  let finalAnalysis = validation.analysis;
  let usedOriginalFallback = false;

  if (onlyWhenSmaller && candidateBuffer.byteLength >= originalBuffer.byteLength && !plan.textures.toKtx2 && !lods.length && !colliderReport?.created) {
    usedOriginalFallback = true;
    finalBuffer = originalBuffer;
    finalAnalysis = originalAnalysis;
    warnings.push(
      'Optimisation completed successfully, but the resulting file was larger than the original. The original file was kept instead.'
    );
  }

  const performanceAfter = finalAnalysis.performance ?? evaluatePerformance(await readGlb(finalBuffer), finalBuffer.byteLength);

  setStage(
    'geometry',
    'done',
    `${performanceBefore.triangles.toLocaleString()} → ${performanceAfter.triangles.toLocaleString()} tris${lods.length ? ` · +${lods.length} LODs` : ''}`
  );
  setStage(
    'performance',
    'done',
    `${performanceAfter.drawCalls} draw calls · ${performanceAfter.memoryMB} MB VRAM · ${performanceAfter.fileMB} MB`
  );
  setStage(
    'output',
    'done',
    `Three.js ${performanceAfter.readiness.threejs} · Desktop ${performanceAfter.readiness.desktop} · Mobile ${performanceAfter.readiness.mobile}`
  );

  onProgress('Complete');

  const comparison = compareAnalyses(originalAnalysis, finalAnalysis);

  return {
    success: true,
    classification,
    report: buildOperationReport({
      modelName: filename,
      preset: presetId,
      requested,
      executed,
      skipped,
      warnings,
      validation,
    }),
    validation,
    buffer: finalBuffer,
    analysis: finalAnalysis,
    comparison,
    lods,
    stages,
    performanceBefore,
    performanceAfter,
    materialReport,
    textureReport,
    colliderReport,
    usedOriginalFallback,
  };
}
