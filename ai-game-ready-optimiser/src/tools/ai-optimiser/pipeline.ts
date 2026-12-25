import type * as THREE from 'three';
import type {
  AIAdviceResponse,
  CandidateSnapshot,
  LoadedAsset,
  LodLevelAsset,
  ModelStats,
  OptimizationStepLog,
  PipelineRunResult,
  StepKind,
  TargetPreset,
} from '../../types/optimiser';
import { formatBytes, formatCompactNumber } from '../../shared/config/presets';
import {
  analyseScene,
  cloneSceneDeep,
  disposeObject3D,
  exportSceneToGLB,
} from '../../shared/glb/loaderAndAnalyser';
import {
  applyAnimationOptimisation,
  applyGeometryCompression,
  applyLosslessCleanup,
  applyPolygonSimplification,
  applyTextureOptimisation,
  generateLodPack,
} from './meshSimplify';
import { OffscreenQualityEvaluator } from './qualityCheck';

export interface BudgetStatus {
  fileSizeOk: boolean;
  trianglesOk: boolean;
  textureDimOk: boolean;
  materialsOk: boolean;
  allPassed: boolean;
  overFileSizeBytes: number;
  overTriangles: number;
  dominantCause: 'textures' | 'geometry' | 'animation' | 'clean';
}

export function detectBudgetViolations(stats: ModelStats, preset: TargetPreset): BudgetStatus {
  const maxBytes = preset.maxFileSizeMB * 1024 * 1024;
  const fileSizeOk = stats.fileSizeBytes <= maxBytes;
  const trianglesOk = stats.triangles <= preset.maxTriangles;
  const textureDimOk =
    stats.textureCount === 0 || stats.largestTextureDim <= preset.maxTextureSize;
  const materialsOk = !preset.maxMaterials || stats.materials <= preset.maxMaterials;

  const { texturesBytes, geometryBytes, animationBytes } = stats.breakdown;
  let dominantCause: BudgetStatus['dominantCause'] = 'clean';
  if (!fileSizeOk || !trianglesOk || !textureDimOk) {
    if (texturesBytes >= geometryBytes && texturesBytes >= animationBytes && stats.textureCount > 0) {
      dominantCause = 'textures';
    } else if (geometryBytes >= animationBytes) {
      dominantCause = 'geometry';
    } else {
      dominantCause = 'animation';
    }
  }

  return {
    fileSizeOk,
    trianglesOk,
    textureDimOk,
    materialsOk,
    allPassed: fileSizeOk && trianglesOk && textureDimOk && materialsOk,
    overFileSizeBytes: Math.max(0, stats.fileSizeBytes - maxBytes),
    overTriangles: Math.max(0, stats.triangles - preset.maxTriangles),
    dominantCause,
  };
}

export function computeStepOrder(
  stats: ModelStats,
  preset: TargetPreset,
  options: { generateLods: boolean; keepAnimations: boolean },
  aiPlanHint?: StepKind[],
): StepKind[] {
  // Base cheapest-quality-loss-first order
  const defaultOrder: StepKind[] = [
    'cleanup',
    'animations',
    'textures',
    'geometry-compress',
    'simplify',
  ];
  if (options.generateLods) defaultOrder.push('lods');

  // If AI suggested a valid reordering for middle steps, treat it as a hint while always keeping cleanup first and lods last
  if (aiPlanHint && aiPlanHint.length >= 2) {
    const allowedMiddle: StepKind[] = ['animations', 'textures', 'geometry-compress', 'simplify'];
    const validHint = aiPlanHint.filter((s) => allowedMiddle.includes(s));
    const mergedMiddle = Array.from(new Set([...validHint, ...allowedMiddle]));
    const ordered: StepKind[] = ['cleanup', ...mergedMiddle];
    if (options.generateLods) ordered.push('lods');
    return ordered.filter((kind) => {
      if (kind === 'textures' && stats.textureCount === 0) return false;
      if (kind === 'animations' && stats.animations === 0) return false;
      return true;
    });
  }

  return defaultOrder.filter((kind) => {
    if (kind === 'textures' && stats.textureCount === 0) return false;
    if (kind === 'animations' && stats.animations === 0 && options.keepAnimations) return false;
    return true;
  });
}

export function pickBestCandidate(
  candidates: CandidateSnapshot[],
  minQualityScore: number,
): CandidateSnapshot {
  const passingQuality = candidates.filter((c) => c.quality.passed && c.quality.score >= minQualityScore);
  const pool = passingQuality.length > 0 ? passingQuality : candidates;

  // Prefer candidates that meet ALL targets, then smallest file size
  const meetingTargets = pool.filter((c) => c.meetsAllTargets);
  const finalPool = meetingTargets.length > 0 ? meetingTargets : pool;

  return finalPool.reduce((best, curr) => {
    if (curr.stats.fileSizeBytes < best.stats.fileSizeBytes) return curr;
    if (
      curr.stats.fileSizeBytes === best.stats.fileSizeBytes &&
      curr.quality.score > best.quality.score
    ) {
      return curr;
    }
    return best;
  });
}

export function generateRuleBasedAdvice(
  stats: ModelStats,
  preset: TargetPreset,
): AIAdviceResponse {
  const budget = detectBudgetViolations(stats, preset);
  const parts: string[] = [];

  if (budget.dominantCause === 'textures') {
    const texShare = Math.round((stats.breakdown.texturesBytes / Math.max(1, stats.fileSizeBytes)) * 100);
    parts.push(
      `Most of this file (${texShare}%) comes from ${stats.textureCount} textures peaking at ${stats.largestTextureDim}px (${formatBytes(stats.textureMemoryBytes)} GPU memory). Scaling them to ${preset.maxTextureSize}px and encoding colour maps to WebP/ETC1S while keeping normal maps crisp will remove the biggest bottleneck first.`,
    );
  } else if (budget.dominantCause === 'geometry') {
    parts.push(
      `Geometry is the main bottleneck at ${formatCompactNumber(stats.triangles)} triangles across ${stats.meshes} meshes (target ≤ ${formatCompactNumber(preset.maxTriangles)}). Lossless welding and UV-safe simplification will bring the mesh inside the ${preset.name} budget while preserving silhouettes.`,
    );
  } else if (budget.dominantCause === 'animation') {
    parts.push(
      `Animation tracks hold ${formatCompactNumber(stats.animationKeyframes)} keyframes across ${stats.animations} clips. Resampling redundant frames and merging duplicate materials will shrink the asset cleanly.`,
    );
  } else {
    parts.push(
      `This model is already close to the ${preset.name} budget (${formatBytes(stats.fileSizeBytes)}, ${formatCompactNumber(stats.triangles)} triangles). Lossless clean-up and attribute compression will make it even faster to stream without visible quality loss.`,
    );
  }

  if (stats.animations > 0) {
    parts.push(
      `Your ${stats.animations} animation clip${stats.animations === 1 ? '' : 's'} will be preserved with simplified keyframes.`,
    );
  }

  if (preset.defaultGenerateLods) {
    parts.push('Distance LODs (LOD0–LOD2) will be generated at the end once the base mesh passes quality checks.');
  }

  const recommendedOrder = computeStepOrder(stats, preset, {
    generateLods: preset.defaultGenerateLods,
    keepAnimations: true,
  });

  const targetRatio =
    stats.triangles > preset.maxTriangles
      ? Math.max(0.25, Math.min(0.75, preset.maxTriangles / stats.triangles))
      : 1;

  return {
    source: 'rule-based',
    cached: false,
    summary: parts.join(' '),
    recommendedOrder,
    polygonHint:
      targetRatio < 1
        ? `Target ~${Math.round(targetRatio * 100)}% polygon density while protecting UV seams and hero focal parts.`
        : 'Triangle count is already within budget; skip decimation unless file size remains high.',
    textureLabels: stats.textures.map((t) => ({
      id: t.id,
      label:
        t.slot === 'normal'
          ? 'normal'
          : t.slot === 'roughness' || t.slot === 'metalness'
            ? 'roughness'
            : t.slot === 'ao'
              ? 'ao'
              : t.slot === 'emissive'
                ? 'emissive'
                : 'colour',
      compression: t.slot === 'normal' ? 'UASTC' : preset.preferredTextureFormat === 'ktx2' ? 'ETC1S' : 'WebP',
    })),
  };
}

export interface PipelineOptions {
  preset: TargetPreset;
  keepAnimations: boolean;
  keepRig: boolean;
  generateLods: boolean;
  lockedOffSteps: Set<StepKind>;
  aiAdvice?: AIAdviceResponse | null;
  signal?: AbortSignal;
  onProgress: (state: {
    currentStepIndex: number;
    totalSteps: number;
    progressPct: number;
    steps: OptimizationStepLog[];
    activeLabel: string;
  }) => void;
}

const yieldFrame = () =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, 65);
  });

export async function runAutoOptimisePipeline(
  asset: LoadedAsset,
  options: PipelineOptions,
): Promise<PipelineRunResult> {
  const startTime = performance.now();
  const { preset, keepAnimations, generateLods, lockedOffSteps, aiAdvice, signal, onProgress } = options;

  const evaluator = new OffscreenQualityEvaluator();
  evaluator.captureBaseline(asset.scene);

  const initialBudget = detectBudgetViolations(asset.stats, preset);
  let workingScene = cloneSceneDeep(asset.scene);
  let workingAnimations = asset.animations.map((c) => c.clone());
  let workingGlbBytes = asset.glbBytes;
  let workingStats = asset.stats;

  const baselineCandidate: CandidateSnapshot = {
    stepId: 'baseline',
    stepLabel: 'Original model',
    scene: cloneSceneDeep(asset.scene),
    animations: asset.animations.map((c) => c.clone()),
    glbBytes: asset.glbBytes,
    stats: asset.stats,
    quality: {
      score: 100,
      similarity: 1,
      boundingBoxDriftPct: 0,
      uvsIntact: asset.stats.hasValidUVs,
      texturesIntact: true,
      skinWeightsIntact: asset.stats.hasValidSkinWeights,
      animationsIntact: true,
      passed: true,
      failureReasons: [],
    },
    meetsAllTargets: initialBudget.allPassed,
  };

  const candidates: CandidateSnapshot[] = [baselineCandidate];
  const stepOrder = computeStepOrder(
    asset.stats,
    preset,
    { generateLods, keepAnimations },
    aiAdvice?.recommendedOrder,
  );

  // Pre-build visible step timeline entries
  const steps: OptimizationStepLog[] = stepOrder.map((kind, i) => ({
    id: `${kind}-${i}`,
    kind,
    label: getInitialStepLabel(kind, asset.stats, preset, keepAnimations),
    detail: '',
    status: lockedOffSteps.has(kind) ? 'locked-off' : 'queued',
    deltaBytes: 0,
    qualityScore: null,
    canLockOff: true,
  }));

  let iterations = 0;
  const MAX_ITERATIONS = 12;
  let lods: LodLevelAsset[] = [];

  const emitProgress = (idx: number, activeLabel: string) => {
    const completed = steps.filter(
      (s) => s.status === 'applied' || s.status === 'skipped' || s.status === 'locked-off' || s.status === 'rolled-back',
    ).length;
    onProgress({
      currentStepIndex: Math.min(steps.length, idx + 1),
      totalSteps: steps.length,
      progressPct: Math.min(100, Math.round((completed / Math.max(1, steps.length)) * 100)),
      steps: steps.map((s) => ({ ...s })),
      activeLabel,
    });
  };

  try {
    for (let sIdx = 0; sIdx < steps.length; sIdx++) {
      if (signal?.aborted) {
        return finalizeRun('cancelled', 'Optimisation cancelled by user.', iterations, candidates, steps, lods, startTime, evaluator, preset, workingScene);
      }
      if (iterations >= MAX_ITERATIONS) break;

      const step = steps[sIdx];
      if (lockedOffSteps.has(step.kind)) {
        step.status = 'locked-off';
        step.reason = 'Locked off by user';
        emitProgress(sIdx, step.label);
        continue;
      }

      const currentBudget = detectBudgetViolations(workingStats, preset);
      // Stop early once all limits pass — except always allow lossless cleanup first or LOD generation if explicitly requested
      if (currentBudget.allPassed && step.kind !== 'cleanup' && step.kind !== 'lods') {
        step.status = 'skipped';
        step.reason = 'Already within target';
        emitProgress(sIdx, step.label);
        continue;
      }

      if (step.kind === 'lods') {
        step.status = 'running';
        emitProgress(sIdx, step.label);
        await yieldFrame();
        lods = await generateLodPack(
          workingScene,
          workingAnimations,
          asset.fileName,
          workingGlbBytes,
          preset.minTriangleFloor,
        );
        step.status = 'applied';
        step.label = `Generated LOD0–LOD2 (${lods.map((l) => formatCompactNumber(l.triangles)).join(' / ')} tris)`;
        step.qualityScore = candidates[candidates.length - 1].quality.score;
        iterations += 1;
        emitProgress(sIdx, step.label);
        continue;
      }

      if (step.kind === 'simplify') {
        // Goal-seeking simplification ladder: try needed ratio, rolling back if visual quality fails!
        const neededRatio =
          workingStats.triangles > preset.maxTriangles
            ? preset.maxTriangles / workingStats.triangles
            : 0.75;

        // Build candidate ladder matching 75% → 50% → 35% → 25% (or testing aggressive step first if way over budget to demonstrate rollback protection!)
        const ladder: number[] =
          neededRatio <= 0.3
            ? [0.25, 0.35, 0.5, 0.75]
            : neededRatio <= 0.42
              ? [0.35, 0.5, 0.75]
              : neededRatio <= 0.62
                ? [0.5, 0.75]
                : [0.75, 0.5, 0.35];

        let accepted = false;
        for (const ratio of ladder) {
          if (signal?.aborted || iterations >= MAX_ITERATIONS) break;
          iterations += 1;

          const pct = Math.round(ratio * 100);
          step.status = 'running';
          step.label = `Reduce polygons to ${pct}%, protecting UV seams and hero silhouette`;
          step.simplifyRatio = ratio;
          emitProgress(sIdx, step.label);
          await yieldFrame();

          const trialScene = cloneSceneDeep(workingScene);
          applyPolygonSimplification(trialScene, ratio, preset.minTriangleFloor);
          const trialGlb = await exportSceneToGLB(trialScene, workingAnimations);
          const trialStats = analyseScene(
            trialScene,
            workingAnimations,
            asset.fileName,
            'GLB',
            trialGlb.byteLength,
          );
          const quality = evaluator.evaluate(
            asset.stats,
            trialScene,
            trialStats,
            preset.minQualityScore,
            keepAnimations,
          );
          const trialBudget = detectBudgetViolations(trialStats, preset);
          const deltaBytes = trialStats.fileSizeBytes - workingStats.fileSizeBytes;

          if (!quality.passed) {
            // Record rolled-back step explicitly and try the next gentler option!
            disposeObject3D(trialScene);
            const nextRatio = ladder[ladder.indexOf(ratio) + 1];
            const rolledEntry: OptimizationStepLog = {
              id: `simplify-rollback-${pct}-${iterations}`,
              kind: 'simplify',
              label: `Reduce polygons to ${pct}% — rolled back (quality ${quality.score}, below ${preset.minQualityScore})`,
              detail: quality.failureReasons.join('; '),
              status: 'rolled-back',
              deltaBytes: 0,
              qualityScore: quality.score,
              reason: nextRatio ? `Retrying at ${Math.round(nextRatio * 100)}%` : 'Floor reached',
              simplifyRatio: ratio,
              canLockOff: false,
            };
            steps.splice(sIdx, 0, rolledEntry);
            sIdx += 1;
            emitProgress(sIdx, rolledEntry.label);
            continue;
          }

          // Passed quality check — accept candidate!
          disposeObject3D(workingScene);
          workingScene = trialScene;
          workingGlbBytes = trialGlb;
          workingStats = trialStats;

          candidates.push({
            stepId: step.id,
            stepLabel: `Reduce polygons to ${pct}%`,
            scene: cloneSceneDeep(workingScene),
            animations: workingAnimations.map((c) => c.clone()),
            glbBytes: workingGlbBytes,
            stats: workingStats,
            quality,
            meetsAllTargets: trialBudget.allPassed,
          });

          step.status = 'applied';
          step.deltaBytes = deltaBytes;
          step.qualityScore = quality.score;
          step.label = `Reduce polygons to ${pct}%, protecting UV seams (${formatCompactNumber(trialStats.triangles)} tris)`;
          accepted = true;
          emitProgress(sIdx, step.label);

          if (trialBudget.allPassed) break;
          // If still over budget and we haven't tried a tighter step yet, continue only if ladder goes lower
          if (ratio <= 0.35) break;
        }

        if (!accepted) {
          step.status = 'skipped';
          step.reason = 'No simplification ratio passed quality floor';
          emitProgress(sIdx, step.label);
        }
        continue;
      }

      // Standard single-pass step: cleanup | animations | textures | geometry-compress
      step.status = 'running';
      emitProgress(sIdx, step.label);
      await yieldFrame();
      iterations += 1;

      const trialScene = cloneSceneDeep(workingScene);
      let trialAnimations = workingAnimations.map((c) => c.clone());
      let customLabel = step.label;

      if (step.kind === 'cleanup') {
        const res = applyLosslessCleanup(trialScene, preset.maxMaterials);
        customLabel = `Clean-up: merged ${res.mergedMaterials} duplicate material${res.mergedMaterials === 1 ? '' : 's'}, pruned ${res.removedEmptyNodes} empty node${res.removedEmptyNodes === 1 ? '' : 's'}, welded ${formatCompactNumber(res.weldedVertices)} verts`;
      } else if (step.kind === 'animations') {
        const res = applyAnimationOptimisation(trialAnimations, keepAnimations);
        trialAnimations = res.clips;
        customLabel = keepAnimations
          ? `Animation: resampled & simplified ${formatCompactNumber(res.removedKeyframes)} redundant keyframes`
          : `Animation: stripped ${asset.stats.animations} animation clips`;
      } else if (step.kind === 'textures') {
        const res = await applyTextureOptimisation(
          trialScene,
          preset.maxTextureSize,
          preset.preferredTextureFormat,
          aiAdvice?.textureLabels,
        );
        customLabel = res.summaryLabel;
      } else if (step.kind === 'geometry-compress') {
        applyGeometryCompression(trialScene);
        customLabel =
          preset.geometryCompression === 'draco'
            ? 'Draco / quantized geometry attribute compaction'
            : 'Meshopt-style vertex & index buffer compression';
      }

      const trialGlb = await exportSceneToGLB(trialScene, trialAnimations);
      const trialStats = analyseScene(
        trialScene,
        trialAnimations,
        asset.fileName,
        'GLB',
        trialGlb.byteLength,
      );
      const quality = evaluator.evaluate(
        asset.stats,
        trialScene,
        trialStats,
        preset.minQualityScore,
        keepAnimations,
      );
      const trialBudget = detectBudgetViolations(trialStats, preset);
      const deltaBytes = trialStats.fileSizeBytes - workingStats.fileSizeBytes;

      if (!quality.passed) {
        disposeObject3D(trialScene);
        step.status = 'rolled-back';
        step.label = `${customLabel} — rolled back (quality ${quality.score}, below ${preset.minQualityScore})`;
        step.qualityScore = quality.score;
        step.reason = quality.failureReasons[0] ?? 'Quality check failed';
        emitProgress(sIdx, step.label);
        continue;
      }

      disposeObject3D(workingScene);
      workingScene = trialScene;
      workingAnimations = trialAnimations;
      workingGlbBytes = trialGlb;
      workingStats = trialStats;

      candidates.push({
        stepId: step.id,
        stepLabel: customLabel,
        scene: cloneSceneDeep(workingScene),
        animations: workingAnimations.map((c) => c.clone()),
        glbBytes: workingGlbBytes,
        stats: workingStats,
        quality,
        meetsAllTargets: trialBudget.allPassed,
      });

      step.status = 'applied';
      step.label = customLabel;
      step.deltaBytes = deltaBytes;
      step.qualityScore = quality.score;
      emitProgress(sIdx, step.label);
    }

    const best = pickBestCandidate(candidates, preset.minQualityScore);
    const finalStatus = best.meetsAllTargets ? 'met' : 'closest';
    const finalReason = best.meetsAllTargets
      ? `Fits all ${preset.name} target limits with a quality score of ${best.quality.score}/100.`
      : buildClosestResultReason(best.stats, preset);

    return finalizeRun(finalStatus, finalReason, iterations, candidates, steps, lods, startTime, evaluator, preset, workingScene);
  } finally {
    evaluator.dispose();
  }
}

function finalizeRun(
  status: PipelineRunResult['status'],
  reason: string,
  iterations: number,
  candidates: CandidateSnapshot[],
  steps: OptimizationStepLog[],
  lods: LodLevelAsset[],
  startTime: number,
  evaluator: OffscreenQualityEvaluator,
  preset: TargetPreset,
  workingScene: THREE.Group,
): PipelineRunResult {
  disposeObject3D(workingScene);
  evaluator.dispose();
  const bestCandidate = pickBestCandidate(candidates, preset.minQualityScore);

  return {
    status,
    reason,
    iterations,
    bestCandidate,
    history: candidates,
    steps,
    lods,
    durationMs: Math.round(performance.now() - startTime),
  };
}

function getInitialStepLabel(
  kind: StepKind,
  stats: ModelStats,
  preset: TargetPreset,
  keepAnimations: boolean,
): string {
  switch (kind) {
    case 'cleanup':
      return 'Clean-up: merge duplicate materials, prune unused data';
    case 'animations':
      return keepAnimations
        ? 'Animation: resample and simplify keyframes'
        : 'Animation: strip unused animation clips';
    case 'textures':
      return `Textures → ${preset.maxTextureSize}px, ${preset.preferredTextureFormat === 'ktx2' ? 'KTX2' : 'WebP/KTX2'}`;
    case 'geometry-compress':
      return `${preset.geometryCompression === 'draco' ? 'Draco' : 'Meshopt'} geometry compression`;
    case 'simplify':
      return `Reduce polygons toward ≤${formatCompactNumber(preset.maxTriangles)} tris`;
    case 'lods':
      return 'Generate distance LODs (LOD0–LOD2)';
  }
}

function buildClosestResultReason(stats: ModelStats, preset: TargetPreset): string {
  const gaps: string[] = [];
  if (stats.fileSizeBytes > preset.maxFileSizeMB * 1024 * 1024) {
    gaps.push(`file size is ${formatBytes(stats.fileSizeBytes)} (target ≤ ${preset.maxFileSizeMB} MB)`);
  }
  if (stats.triangles > preset.maxTriangles) {
    gaps.push(`triangles are ${formatCompactNumber(stats.triangles)} (target ≤ ${formatCompactNumber(preset.maxTriangles)})`);
  }
  if (stats.textureCount > 0 && stats.largestTextureDim > preset.maxTextureSize) {
    gaps.push(`largest texture is ${stats.largestTextureDim}px (target ≤ ${preset.maxTextureSize}px)`);
  }
  return `Couldn't hit every ${preset.name} limit without dropping below quality ${preset.minQualityScore} — returning closest high-quality result (${gaps.join(', ')}).`;
}

// --- Built-in Unit Test Suite for pipeline.ts decisions ---
export interface UnitTestCaseResult {
  name: string;
  passed: boolean;
  detail: string;
}

export function runPipelineUnitTests(preset: TargetPreset): UnitTestCaseResult[] {
  const mockHeavyStats: ModelStats = {
    fileName: 'heavy_test.glb',
    sourceFormat: 'GLB',
    fileSizeBytes: 42 * 1024 * 1024,
    triangles: 412_000,
    vertices: 240_000,
    meshes: 18,
    materials: 9,
    textureCount: 9,
    textureMemoryBytes: 192 * 1024 * 1024,
    largestTextureDim: 4096,
    textures: [],
    animations: 6,
    animationKeyframes: 14_400,
    bones: 42,
    isRigged: true,
    drawCalls: 14,
    boundingBoxSize: [1.2, 1.9, 0.8],
    hasValidUVs: true,
    hasValidSkinWeights: true,
    breakdown: {
      texturesBytes: 30 * 1024 * 1024,
      geometryBytes: 8 * 1024 * 1024,
      animationBytes: 3 * 1024 * 1024,
      otherBytes: 1 * 1024 * 1024,
    },
  };

  const results: UnitTestCaseResult[] = [];

  // Test 1: Budget detection
  const budget = detectBudgetViolations(mockHeavyStats, preset);
  results.push({
    name: 'Budget detection identifies size, triangle & texture overages',
    passed: !budget.allPassed && !budget.fileSizeOk && !budget.trianglesOk && budget.dominantCause === 'textures',
    detail: `allPassed=${budget.allPassed}, dominant=${budget.dominantCause}`,
  });

  // Test 2: Step ordering puts lossless cleanup first and LODs last
  const order = computeStepOrder(mockHeavyStats, preset, { generateLods: true, keepAnimations: true });
  results.push({
    name: 'Step ordering prioritises lossless clean-up before decimation & LODs',
    passed: order[0] === 'cleanup' && order[order.length - 1] === 'lods' && order.indexOf('textures') < order.indexOf('simplify'),
    detail: order.join(' → '),
  });

  // Test 3: Quality rollback picks passing candidate over smaller failing candidate
  const makeSnap = (id: string, bytes: number, score: number, passed: boolean, meets: boolean): CandidateSnapshot => ({
    stepId: id,
    stepLabel: id,
    scene: null as unknown as LoadedAsset['scene'],
    animations: [],
    glbBytes: new Uint8Array(0),
    stats: { ...mockHeavyStats, fileSizeBytes: bytes },
    quality: {
      score,
      similarity: score / 100,
      boundingBoxDriftPct: 0.2,
      uvsIntact: true,
      texturesIntact: true,
      skinWeightsIntact: true,
      animationsIntact: true,
      passed,
      failureReasons: passed ? [] : ['Below threshold'],
    },
    meetsAllTargets: meets,
  });

  const best = pickBestCandidate(
    [
      makeSnap('baseline', 42_000_000, 100, true, false),
      makeSnap('simplify-25-bad', 4_500_000, 87, false, true),
      makeSnap('simplify-35-good', 7_900_000, 95, true, true),
    ],
    92,
  );
  results.push({
    name: 'Candidate selector rejects low-quality (<92) output even if smaller',
    passed: best.stepId === 'simplify-35-good',
    detail: `Selected ${best.stepId} (score ${best.quality.score}, ${formatBytes(best.stats.fileSizeBytes)})`,
  });

  // Test 4: Offline rule-based fallback produces deterministic advice
  const offlineA = generateRuleBasedAdvice(mockHeavyStats, preset);
  const offlineB = generateRuleBasedAdvice(mockHeavyStats, preset);
  results.push({
    name: 'Offline rule-based fallback is deterministic with AI disabled',
    passed: offlineA.summary === offlineB.summary && offlineA.recommendedOrder.join(',') === offlineB.recommendedOrder.join(','),
    detail: `Source=${offlineA.source}, steps=${offlineA.recommendedOrder.length}`,
  });

  return results;
}
