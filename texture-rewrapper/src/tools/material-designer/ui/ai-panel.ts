import type { AIStyle, MaterialRecipe } from '../types.ts';
import { AI_STYLES, EXAMPLE_PROMPTS, pickRandomPrompt } from '../ai/local-generator.ts';
import { aiAdapter, type AIGenerationResult, type AIProviderStatus } from '../ai/ai-adapter.ts';
import { escapeHtml, refreshIcons, showToast } from './dom.ts';

export interface AIPanelCallbacks {
  onApplyRecipe: (recipe: MaterialRecipe) => void;
  onSavePreset: (recipe: MaterialRecipe) => void;
  getAiModePreference: () => 'auto' | 'local';
  setAiModePreference: (mode: 'auto' | 'local') => void;
  getTargetLabel: () => string;
}

export class AIPanelController {
  private prompt = '';
  private style: AIStyle = 'realistic';
  private busy = false;
  private status: AIProviderStatus | null = null;
  private lastResult: AIGenerationResult | null = null;
  private container: HTMLElement | null = null;
  private callbacks: AIPanelCallbacks;

  constructor(callbacks: AIPanelCallbacks) {
    this.callbacks = callbacks;
    void this.loadStatus();
  }

  private async loadStatus(): Promise<void> {
    this.status = await aiAdapter.getStatus();
    if (this.container) this.render(this.container);
  }

  render(container: HTMLElement): void {
    this.container = container;
    const modePref = this.callbacks.getAiModePreference();
    const serverReady = Boolean(this.status?.configured);
    const targetLabel = this.callbacks.getTargetLabel();

    const engineHint =
      modePref === 'local'
        ? 'Offline procedural generator'
        : serverReady
          ? 'AI connected'
          : 'Offline procedural generator';

    container.innerHTML = `
      <div class="p-3.5 space-y-4 text-xs">
        <!-- Target indicator & engine switch -->
        <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-[#2E2D28]">
          <div class="min-w-0">
            <div class="text-[10px] text-[#9B9A91]">Applying to</div>
            <div class="text-xs font-medium text-[#F2F0E9] truncate">${escapeHtml(targetLabel)}</div>
          </div>
          <div class="flex items-center bg-[#141411] border border-[#34332D] rounded p-0.5 text-[10px] shrink-0" title="${escapeHtml(engineHint)}">
            <button id="ai-mode-auto" class="px-2 py-0.5 rounded cursor-pointer transition-colors ${modePref === 'auto' ? 'bg-[#E6A23A] text-[#10100E] font-semibold' : 'text-[#9B9A91] hover:text-[#F2F0E9]'}">Auto</button>
            <button id="ai-mode-local" class="px-2 py-0.5 rounded cursor-pointer transition-colors ${modePref === 'local' ? 'bg-[#E6A23A] text-[#10100E] font-semibold' : 'text-[#9B9A91] hover:text-[#F2F0E9]'}">Local</button>
          </div>
        </div>

        <!-- Prompt Input -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <label for="ai-prompt-input" class="text-[11px] font-medium text-[#F2F0E9]">Describe a material</label>
            <button id="ai-clear-btn" class="text-[11px] text-[#9B9A91] hover:text-[#F2F0E9] cursor-pointer">Clear</button>
          </div>
          <textarea
            id="ai-prompt-input"
            rows="4"
            placeholder="e.g. Brushed dark titanium with warm brass edge wear and subtle matte finish..."
            class="w-full bg-[#141411] border border-[#34332D] focus:border-[#E6A23A] rounded p-2.5 text-xs text-[#F2F0E9] placeholder-[#6F6E66] resize-none leading-relaxed"
          >${escapeHtml(this.prompt)}</textarea>

          <div class="grid grid-cols-2 gap-1.5">
            <button id="ai-improve-btn" ${this.busy ? 'disabled' : ''} class="h-8 px-2 rounded bg-[#20201C] hover:bg-[#2A2A24] border border-[#34332D] text-[11px] text-[#F2F0E9] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
              <i data-lucide="wand-2" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
              <span>Improve</span>
            </button>
            <button id="ai-random-btn" ${this.busy ? 'disabled' : ''} class="h-8 px-2 rounded bg-[#20201C] hover:bg-[#2A2A24] border border-[#34332D] text-[11px] text-[#F2F0E9] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
              <i data-lucide="shuffle" class="w-3.5 h-3.5 text-[#9B9A91]"></i>
              <span>Surprise Me</span>
            </button>
          </div>
        </div>

        <!-- Style Direction -->
        <div class="space-y-1.5">
          <div class="text-[11px] font-medium text-[#9B9A91]">Style</div>
          <div class="grid grid-cols-2 gap-1.5">
            ${AI_STYLES.map(
              (s) => `
              <button data-ai-style="${s.id}" class="h-7 px-2.5 rounded text-[11px] text-left border transition-colors cursor-pointer ${
                this.style === s.id
                  ? 'bg-[#E6A23A]/15 border-[#E6A23A] text-[#E6A23A] font-medium'
                  : 'bg-[#20201C] border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
              }">${escapeHtml(s.label)}</button>
            `
            ).join('')}
          </div>
        </div>

        <!-- Primary CTA -->
        <button id="ai-generate-btn" ${this.busy ? 'disabled' : ''} class="w-full h-9 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60">
          <i data-lucide="${this.busy ? 'loader-2' : 'sparkles'}" class="w-3.5 h-3.5 ${this.busy ? 'animate-spin' : ''}"></i>
          <span>${this.busy ? 'Creating Material...' : `Generate for ${targetLabel}`}</span>
        </button>

        <!-- Result Card -->
        ${
          this.lastResult
            ? `
          <div class="bg-[#20201C] border border-[#34332D] rounded p-3 space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-semibold text-[#F2F0E9] truncate">${escapeHtml(this.lastResult.recipe.name)}</div>
                <div class="text-[10px] text-[#9B9A91]">${escapeHtml(this.lastResult.providerLabel)}</div>
              </div>
              <div class="w-6 h-6 rounded border border-[#46443C] shrink-0" style="background:${escapeHtml(this.lastResult.recipe.baseColor)}"></div>
            </div>
            <p class="text-[11px] text-[#9B9A91] leading-snug">${escapeHtml(this.lastResult.recipe.description)}</p>
            <button id="ai-save-preset-btn" class="w-full h-7 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] text-[11px] text-[#F2F0E9] cursor-pointer">
              Save to Presets
            </button>
          </div>
        `
            : ''
        }

        <!-- Quick Starters -->
        <div class="space-y-1.5 pt-2 border-t border-[#2E2D28]">
          <div class="text-[11px] font-medium text-[#9B9A91]">Quick Ideas</div>
          <div class="space-y-1.5">
            ${EXAMPLE_PROMPTS.map(
              (ex, idx) => `
              <button data-ex-idx="${idx}" class="w-full text-left p-2 rounded bg-[#20201C] hover:bg-[#272721] border border-[#34332D] transition-colors cursor-pointer">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-medium text-[#F2F0E9]">${escapeHtml(ex.label)}</span>
                  <span class="text-[10px] text-[#9B9A91]">${escapeHtml(ex.style)}</span>
                </div>
                <p class="text-[10px] text-[#9B9A91] line-clamp-2 mt-0.5">${escapeHtml(ex.prompt)}</p>
              </button>
            `
            ).join('')}
          </div>
        </div>
      </div>
    `;

    const textarea = container.querySelector('#ai-prompt-input') as HTMLTextAreaElement | null;
    textarea?.addEventListener('input', () => {
      this.prompt = textarea.value;
    });

    container.querySelector('#ai-mode-auto')?.addEventListener('click', () => {
      this.callbacks.setAiModePreference('auto');
      this.render(container);
    });
    container.querySelector('#ai-mode-local')?.addEventListener('click', () => {
      this.callbacks.setAiModePreference('local');
      this.render(container);
    });

    container.querySelector('#ai-clear-btn')?.addEventListener('click', () => {
      this.prompt = '';
      if (textarea) textarea.value = '';
    });

    container.querySelector('#ai-random-btn')?.addEventListener('click', () => {
      const pick = pickRandomPrompt();
      this.prompt = pick.prompt;
      this.style = pick.style;
      this.render(container);
    });

    container.querySelector('#ai-improve-btn')?.addEventListener('click', async () => {
      if (!this.prompt.trim()) {
        const pick = pickRandomPrompt();
        this.prompt = pick.prompt;
        this.style = pick.style;
        this.render(container);
        return;
      }
      this.busy = true;
      this.render(container);
      try {
        const res = await aiAdapter.improvePrompt(
          this.prompt,
          this.style,
          this.callbacks.getAiModePreference()
        );
        this.prompt = res.prompt;
        showToast('Prompt refined.', 'info', 1600);
      } finally {
        this.busy = false;
        this.render(container);
      }
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ai-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.style = btn.dataset.aiStyle as AIStyle;
        this.render(container);
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-ex-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = EXAMPLE_PROMPTS[Number(btn.dataset.exIdx)];
        if (!ex) return;
        this.prompt = ex.prompt;
        this.style = ex.style;
        this.render(container);
      });
    });

    container.querySelector('#ai-generate-btn')?.addEventListener('click', async () => {
      if (!this.prompt.trim()) {
        showToast('Describe a material or click Surprise Me first.', 'warning');
        return;
      }
      this.busy = true;
      this.render(container);
      try {
        const result = await aiAdapter.generateMaterial(
          this.prompt,
          this.style,
          this.callbacks.getAiModePreference()
        );
        this.lastResult = result;
        this.callbacks.onApplyRecipe(result.recipe);
        showToast(`Applied "${result.recipe.name}" to ${this.callbacks.getTargetLabel()}.`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Material generation failed.', 'error');
      } finally {
        this.busy = false;
        this.render(container);
      }
    });

    container.querySelector('#ai-save-preset-btn')?.addEventListener('click', () => {
      if (this.lastResult) {
        this.callbacks.onSavePreset(this.lastResult.recipe);
      }
    });

    refreshIcons(container);
  }
}
