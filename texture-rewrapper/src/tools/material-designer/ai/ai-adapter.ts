import type { AIStyle, MaterialRecipe } from '../types.ts';
import { generateLocalMaterialRecipe, improvePromptLocally } from './local-generator.ts';
import { validateMaterialRecipe } from './recipe-validator.ts';

export interface AIProviderStatus {
  configured: boolean;
  provider: string;
  model: string;
}

export interface AIGenerationResult {
  recipe: MaterialRecipe;
  source: 'ai' | 'local-demo';
  providerLabel: string;
  warnings: string[];
  fallbackReason?: string;
}

export class AIMaterialAdapter {
  private cachedStatus: AIProviderStatus | null = null;

  async getStatus(forceRefresh = false): Promise<AIProviderStatus> {
    if (this.cachedStatus && !forceRefresh) return this.cachedStatus;
    try {
      const res = await fetch('/api/ai/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Partial<AIProviderStatus>;
      this.cachedStatus = {
        configured: Boolean(data.configured),
        provider: typeof data.provider === 'string' ? data.provider : 'local',
        model: typeof data.model === 'string' ? data.model : 'local-procedural',
      };
      return this.cachedStatus;
    } catch {
      this.cachedStatus = {
        configured: false,
        provider: 'local',
        model: 'local-procedural',
      };
      return this.cachedStatus;
    }
  }

  async generateMaterial(
    prompt: string,
    style: AIStyle,
    mode: 'auto' | 'local' = 'auto'
  ): Promise<AIGenerationResult> {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      throw new Error('Please enter a material description before generating.');
    }

    if (mode === 'local') {
      const recipe = generateLocalMaterialRecipe(cleanPrompt, style);
      return {
        recipe,
        source: 'local-demo',
        providerLabel: 'Local Procedural Generator (Offline Mode)',
        warnings: [],
      };
    }

    const status = await this.getStatus();
    if (!status.configured) {
      const recipe = generateLocalMaterialRecipe(cleanPrompt, style);
      return {
        recipe,
        source: 'local-demo',
        providerLabel: 'Local Procedural Generator (No AI API Configured)',
        warnings: [],
        fallbackReason: 'Server AI API is not configured — generated transparently using the local procedural engine.',
      };
    }

    try {
      const res = await fetch('/api/ai/generate-material', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: cleanPrompt, style }),
      });

      const payload = (await res.json()) as {
        recipe?: unknown;
        provider?: string;
        error?: string;
        code?: string;
      };

      if (!res.ok || !payload.recipe) {
        throw new Error(payload.error || `AI request failed (${res.status})`);
      }

      const validated = validateMaterialRecipe(payload.recipe, 'ai');
      return {
        recipe: validated.recipe,
        source: 'ai',
        providerLabel: `Connected AI (${payload.provider || status.model})`,
        warnings: validated.warnings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI service unreachable';
      const recipe = generateLocalMaterialRecipe(cleanPrompt, style);
      return {
        recipe,
        source: 'local-demo',
        providerLabel: 'Local Procedural Generator (Fallback)',
        warnings: [],
        fallbackReason: `Server AI unavailable (${msg}). Generated using the local procedural engine instead.`,
      };
    }
  }

  async improvePrompt(prompt: string, style: AIStyle, mode: 'auto' | 'local' = 'auto'): Promise<{
    prompt: string;
    source: 'ai' | 'local-demo';
  }> {
    if (mode === 'local') {
      return { prompt: improvePromptLocally(prompt, style), source: 'local-demo' };
    }
    const status = await this.getStatus();
    if (!status.configured) {
      return { prompt: improvePromptLocally(prompt, style), source: 'local-demo' };
    }
    try {
      const res = await fetch('/api/ai/improve-prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, style }),
      });
      const data = (await res.json()) as { prompt?: string };
      if (!res.ok || !data.prompt) throw new Error('Improve failed');
      return { prompt: data.prompt, source: 'ai' };
    } catch {
      return { prompt: improvePromptLocally(prompt, style), source: 'local-demo' };
    }
  }
}

export const aiAdapter = new AIMaterialAdapter();
