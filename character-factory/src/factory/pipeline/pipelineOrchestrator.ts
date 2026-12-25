import type {
  CharacterProject,
  PipelineStageId,
  ProductTier,
  StageState,
} from '../types';
import type { RiggedCharacterHandle } from '../generation/characterBuilder';
import { validateCharacterMesh } from '../validation/meshValidator';
import { runAssetBenchGlbOptimiser } from '../remesh/glbOptimiser';
import { validateAndInspectRig } from '../rigging/rigEngine';
import {
  renderAnimationCardThumbnails,
  renderCompleteSpritePacks,
  type CompleteSpriteBundle,
} from '../isometric/isometricRenderer';

export interface PipelineCallbacks {
  onStageUpdate: (stages: Record<PipelineStageId, StageState>, patch?: Partial<CharacterProject>) => void;
  onSpritesReady: (bundle: CompleteSpriteBundle) => void;
}

const delay = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

async function persistCharacterPatch(characterId: string, patch: Partial<CharacterProject>): Promise<CharacterProject | null> {
  try {
    const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.character as CharacterProject;
  } catch {
    return null;
  }
}

async function pollMeshyTaskUntilDone(
  taskId: string,
  onProgress: (pct: number) => void,
): Promise<CharacterProject['meshyRefs'] | undefined> {
  let consecutiveErrors = 0;
  let lastError = 'Failed to poll Meshy API task.';

  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/poll`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastError = typeof data?.error === 'string' ? data.error : `Polling error (${res.status}).`;
        consecutiveErrors++;
        if (consecutiveErrors >= 3) {
          throw new Error(lastError);
        }
        await delay(2500);
        continue;
      }

      consecutiveErrors = 0;
      const task = data.task;
      const updatedChar = data.character as CharacterProject | undefined;
      onProgress(task?.progress ?? 20);
      if (task?.status === 'succeeded') {
        return updatedChar?.meshyRefs;
      }
      if (task?.status === 'failed') {
        throw new Error(task.errorState || 'Meshy API task failed.');
      }
    } catch (err) {
      if (err instanceof Error && (err.message === lastError || err.message.includes('Meshy'))) {
        throw err;
      }
      consecutiveErrors++;
      if (consecutiveErrors >= 3) {
        throw new Error(err instanceof Error ? err.message : lastError);
      }
    }
    await delay(3000);
  }
  throw new Error('Meshy generation timed out. You can resume or retry from this stage.');
}

/**
 * Runs only the incremental stages required for the target tier.
 * Never regenerates already-completed stages unnecessarily!
 */
export async function runIncrementalPipeline(
  project: CharacterProject,
  handle: RiggedCharacterHandle,
  targetTier: Exclude<ProductTier, 'none'>,
  callbacks: PipelineCallbacks,
): Promise<CompleteSpriteBundle | null> {
  const stages: Record<PipelineStageId, StageState> = { ...project.stages };
  const updateStage = async (
    id: PipelineStageId,
    status: StageState['status'],
    progress: number,
    message: string,
    extraPatch?: Partial<CharacterProject>,
  ) => {
    stages[id] = {
      ...stages[id],
      status,
      progress,
      message,
      updatedAt: new Date().toISOString(),
    };
    callbacks.onStageUpdate({ ...stages }, extraPatch);
    await persistCharacterPatch(project.id, { stages: { ...stages }, ...(extraPatch || {}) });
  };

  // STAGE 1: GENERATE (never re-run if already completed!)
  if (stages.generate.status !== 'completed') {
    await updateStage('generate', 'running', 25, project.engineMode === 'meshy_v2' ? 'Generating via Meshy API v2…' : 'Synthesising 3D humanoid mesh…');
    let syncedMeshyRefs: CharacterProject['meshyRefs'] | undefined;
    if (project.engineMode === 'meshy_v2' && stages.generate.taskId) {
      syncedMeshyRefs = await pollMeshyTaskUntilDone(stages.generate.taskId, (pct) => {
        stages.generate = { ...stages.generate, status: 'running', progress: pct, updatedAt: new Date().toISOString() };
        callbacks.onStageUpdate({ ...stages });
      });
    } else {
      await delay(320);
    }
    await updateStage(
      'generate',
      'completed',
      100,
      'Base 3D character mesh saved',
      syncedMeshyRefs ? { meshyRefs: syncedMeshyRefs } : undefined,
    );
  }

  // STAGE 2: VALIDATE (never re-run if already completed!)
  if (stages.validate.status !== 'completed') {
    await updateStage('validate', 'running', 45, 'Validating mesh topology, normals & orientation…');
    await delay(240);
    const validationReport = validateCharacterMesh(handle.root);
    if (!validationReport.passed) {
      await updateStage('validate', 'error', 100, validationReport.issues[0] || 'Geometry validation failed', { validationReport });
      throw new Error(validationReport.issues[0] || 'Geometry validation failed.');
    }
    await updateStage('validate', 'completed', 100, `${validationReport.triangleCount.toLocaleString()} tris · Rig-ready`, {
      validationReport,
    });
  }

  // STAGE 3: REMESH & OPTIMISE (Game Ready only)
  if (targetTier === 'game_ready' && stages.remesh.status !== 'completed') {
    await updateStage('remesh', 'running', 35, 'Running AssetBench GLB Optimiser & PBR Texture Optimisation…');
    await fetch('/api/meshy/stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId: project.id, stage: 'remesh' }),
    });
    await delay(320);
    const remeshReport = runAssetBenchGlbOptimiser(handle.root);
    await updateStage(
      'remesh',
      'completed',
      100,
      `Optimised to ${remeshReport.optimisedTriangles.toLocaleString()} tris (-${remeshReport.reductionPercent}%)`,
      { remeshReport },
    );
  }

  // STAGE 4: RIGGING (Preserves Starter rig on Game Ready upgrade)
  const rigAlreadyDone = stages.rig.status === 'completed';
  if (!rigAlreadyDone || targetTier === 'game_ready') {
    await updateStage(
      'rig',
      'running',
      50,
      rigAlreadyDone ? 'Validating skin weights & preserving Starter rig…' : 'Auto-rigging 18-bone humanoid skeleton…',
    );
    await fetch('/api/meshy/stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ characterId: project.id, stage: 'rig' }),
    });
    await delay(260);
    const rigReport = validateAndInspectRig(handle, rigAlreadyDone);
    await updateStage(
      'rig',
      'completed',
      100,
      rigAlreadyDone ? `${rigReport.boneCount} bones validated (Starter rig preserved)` : `${rigReport.boneCount}-bone humanoid rig bound`,
      { rigReport },
    );
  }

  // STAGE 5: ANIMATION
  const clipCountLabel =
    targetTier === 'game_ready'
      ? 'Full 8 clips ready (Idle, Walk, Run, Attack, Hit, Jump, Victory, Dodge)'
      : '3 Starter clips ready (Idle, Walk, Run)';

  await updateStage(
    'animate',
    'running',
    60,
    targetTier === 'starter'
      ? 'Generating Idle, Walk & Run clips…'
      : 'Generating Attack, Hit, Jump, Victory & Dodge (retaining Starter clips)…',
  );
  await delay(260);
  await updateStage('animate', 'completed', 100, clipCountLabel);

  // STAGE 6: RENDER SPRITES & ISOMETRIC (Game Ready)
  let spriteBundle: CompleteSpriteBundle | null = null;
  if (targetTier === 'starter') {
    const thumbs = renderAnimationCardThumbnails(handle);
    await persistCharacterPatch(project.id, { thumbnailDataUrl: thumbs.heroThumb });
    callbacks.onStageUpdate({ ...stages }, { thumbnailDataUrl: thumbs.heroThumb });
  } else {
    await updateStage(
      'render_sprites',
      'running',
      45,
      `Rendering ${project.directionMode} isometric, 256px sheets, pixel (${project.spriteResolution}px) & 8 GIFs…`,
    );
    await delay(120);
    spriteBundle = renderCompleteSpritePacks(handle, {
      tier: targetTier,
      pixelSize: project.spriteResolution,
      directionMode: project.directionMode,
      frameCount: 8,
    });
    callbacks.onSpritesReady(spriteBundle);
    await updateStage(
      'render_sprites',
      'completed',
      100,
      `${project.directionMode} isometric, 256px & ${project.spriteResolution}px pixel packs ready`,
      { thumbnailDataUrl: spriteBundle.previewThumbnail },
    );
  }

  // STAGE 7: PACKAGE READY
  await updateStage(
    'package',
    'completed',
    100,
    targetTier === 'game_ready' ? 'Game Ready Studio ZIP ready' : 'Starter GLB pack ready',
  );

  return spriteBundle;
}
