import type * as THREE from 'three';
import type { AIAdviceResponse, ModelStats, TargetPreset } from '../../types/optimiser';
import { extractTextureThumbnails } from '../glb/loaderAndAnalyser';
import { generateRuleBasedAdvice } from '../../tools/ai-optimiser/pipeline';

export async function fetchOptimiserAdvice(
  stats: ModelStats,
  preset: TargetPreset,
  options: {
    includeTextureCheck: boolean;
    scene?: THREE.Group;
    offlineMode?: boolean;
  },
): Promise<AIAdviceResponse> {
  if (options.offlineMode) {
    return {
      ...generateRuleBasedAdvice(stats, preset),
      fallbackReason: 'Offline mode enabled',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4200);

  try {
    // Only send compact stats JSON — NEVER the 3D model file
    const compactStats = {
      fileName: stats.fileName,
      sourceFormat: stats.sourceFormat,
      fileSizeBytes: stats.fileSizeBytes,
      triangles: stats.triangles,
      meshes: stats.meshes,
      materials: stats.materials,
      textureCount: stats.textureCount,
      textureMemoryBytes: stats.textureMemoryBytes,
      largestTextureDim: stats.largestTextureDim,
      animations: stats.animations,
      animationKeyframes: stats.animationKeyframes,
      bones: stats.bones,
      drawCalls: stats.drawCalls,
      breakdown: stats.breakdown,
    };

    const textureThumbnails =
      options.includeTextureCheck && options.scene
        ? extractTextureThumbnails(options.scene, 6)
        : undefined;

    const res = await fetch('/api/ai/optimiser-advice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        stats: compactStats,
        preset: {
          id: preset.id,
          name: preset.name,
          maxFileSizeMB: preset.maxFileSizeMB,
          maxTriangles: preset.maxTriangles,
          maxTextureSize: preset.maxTextureSize,
          maxDrawCalls: preset.maxDrawCalls,
          defaultGenerateLods: preset.defaultGenerateLods,
        },
        includeTextureCheck: options.includeTextureCheck,
        textureThumbnails,
      }),
    });

    if (!res.ok) {
      let errText = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) errText = errJson.error;
      } catch {
        // ignore parse failure
      }
      return {
        ...generateRuleBasedAdvice(stats, preset),
        fallbackReason: errText,
      };
    }

    const data = (await res.json()) as AIAdviceResponse;
    return data;
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'AI response exceeded 4 s timeout'
        : 'AI service unavailable';
    return {
      ...generateRuleBasedAdvice(stats, preset),
      fallbackReason: reason,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
