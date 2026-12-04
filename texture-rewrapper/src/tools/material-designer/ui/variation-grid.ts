import type { AppState } from '../state.ts';
import type {
  MaterialRecipe,
  VariationItem,
  VariationPaletteMode,
  ZoneVariationScope,
} from '../types.ts';
import { deduplicateVariations, generateVariationsAsync } from '../core/variation-engine.ts';
import { escapeHtml, refreshIcons, showToast } from './dom.ts';

export interface VariationGridCallbacks {
  onApplyVariation: (item: VariationItem) => void;
  onRandomizeNow: () => void;
  onExportBatchGlbs: (
    items: VariationItem[],
    delivery: 'zip' | 'individual',
    onProgress: (done: number, total: number, filename: string) => void,
    signal: AbortSignal
  ) => Promise<{ exportedCount: number; filename: string }>;
  onExportSingleGlb: (item: VariationItem, index: number) => Promise<void>;
  onSavePreset: (recipe: MaterialRecipe) => void;
  onSaveCollection: (items: VariationItem[]) => void;
  onUpdateState: (mutator: (s: AppState) => void, reason: string) => void;
  onOpenAreasTab: () => void;
}

const PALETTE_MODES: { id: VariationPaletteMode; label: string }[] = [
  { id: 'harmonious', label: 'Harmonious' },
  { id: 'vibrant', label: 'Vibrant' },
  { id: 'studio', label: 'Studio' },
  { id: 'random', label: 'Full Random' },
];

export class VariationGridController {
  private generating = false;
  private exporting = false;
  private progress = 0;
  private total = 0;
  private exportStatusText = '';
  private favoritesOnly = false;
  private showFineTuning = false;
  private abortCtrl: AbortController | null = null;
  private callbacks: VariationGridCallbacks;

  constructor(callbacks: VariationGridCallbacks) {
    this.callbacks = callbacks;
  }

  render(container: HTMLElement, state: AppState, activeMaterial: MaterialRecipe): void {
    const opts = state.variationOptions;
    const count = Math.max(1, Math.min(100, Math.round(opts.count || 6)));
    const activeZone =
      state.activeZoneId === 'all'
        ? null
        : state.zones.find((z) => z.id === state.activeZoneId) || null;
    const unlockedCount = state.zones.filter((z) => !z.locked).length;
    const lockedCount = state.zones.length - unlockedCount;
    const favItems = state.variations.filter((v) => v.favorite);

    const visibleItems = this.favoritesOnly ? favItems : state.variations;
    const compareItems = state.variations.filter((v) => v.selectedForCompare).slice(0, 4);

    const scopeChoices: { id: ZoneVariationScope; label: string; hint: string }[] = [
      {
        id: 'unlocked-zones',
        label: 'All Areas',
        hint: `${unlockedCount} unlocked`,
      },
      {
        id: 'selected-zone',
        label: 'One Area',
        hint: activeZone ? activeZone.name : 'Pick an area',
      },
      {
        id: 'whole-model',
        label: 'Whole Model',
        hint: 'Unified colour',
      },
    ];

    const toggles: {
      key:
        | 'randomizeColor'
        | 'randomizeFinish'
        | 'randomizeMetallic'
        | 'randomizeRoughness'
        | 'randomizePattern'
        | 'randomizeEmission';
      lockKey: keyof typeof opts.locks;
      label: string;
    }[] = [
      { key: 'randomizeColor', lockKey: 'color', label: 'Colours' },
      { key: 'randomizeFinish', lockKey: 'finish', label: 'Finish' },
      { key: 'randomizeMetallic', lockKey: 'metallic', label: 'Metallic' },
      { key: 'randomizeRoughness', lockKey: 'roughness', label: 'Roughness' },
      { key: 'randomizePattern', lockKey: 'pattern', label: 'Texture' },
      { key: 'randomizeEmission', lockKey: 'emission', label: 'Glow' },
    ];

    const busy = this.generating || this.exporting;
    const exportCountLabel =
      this.favoritesOnly && favItems.length > 0
        ? favItems.length
        : state.variations.length > 0 && state.variations.length === count
          ? state.variations.length
          : count;

    container.innerHTML = `
      <div class="px-4 pb-5 pt-1 space-y-4 text-xs">
        <!-- Quick Instant Shuffle CTA -->
        <button id="var-shuffle-now" ${busy ? 'disabled' : ''} class="w-full h-10 px-4 rounded-full bg-[#22221D] hover:bg-[#2B2A23] border border-[#3B392F] hover:border-[#E6A23A] text-[#F2F0E9] font-medium flex items-center justify-between transition-all cursor-pointer disabled:opacity-50">
          <span class="flex items-center gap-2">
            <i data-lucide="shuffle" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
            <span>Randomise Area Colours Now</span>
          </span>
          <span class="text-[10px] text-[#9B9A91]">${unlockedCount} ${unlockedCount === 1 ? 'area' : 'areas'}</span>
        </button>

        <!-- Target Scope & Palette -->
        <div class="space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Where to Randomise</span>
            ${
              state.zones.length <= 1
                ? `<button id="var-split-link" class="text-[11px] text-[#E6A23A] hover:underline cursor-pointer">Split areas first</button>`
                : `<span class="text-[10px] text-[#8A887E]">${lockedCount > 0 ? `${lockedCount} locked · ` : ''}${state.zones.length} areas</span>`
            }
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            ${scopeChoices
              .map(
                (sc) => `
              <button data-var-scope="${sc.id}" class="px-2.5 py-2 rounded-2xl border text-left transition-all cursor-pointer ${
                opts.scope === sc.id
                  ? 'bg-[#26231A] border-[#E6A23A] text-[#F2F0E9] ab-active-glow'
                  : 'bg-[#1E1E1A] border-[#302F2A] text-[#9B9A91] hover:text-[#F2F0E9] hover:border-[#4A4840]'
              }">
                <div class="text-[11px] font-medium leading-tight">${sc.label}</div>
                <div class="text-[10px] text-[#8A887E] truncate mt-0.5">${escapeHtml(sc.hint)}</div>
              </button>
            `
              )
              .join('')}
          </div>

          <!-- Palette Mood Pills -->
          <div class="flex flex-wrap gap-1.5 pt-0.5">
            ${PALETTE_MODES.map(
              (pm) => `
              <button data-var-palette="${pm.id}" class="h-7 px-3 rounded-full text-[11px] border transition-colors cursor-pointer ${
                (opts.paletteMode || 'harmonious') === pm.id
                  ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                  : 'bg-[#1F1F1B] border-[#31302A] text-[#A8A69D] hover:text-[#F2F0E9]'
              }">${pm.label}</button>
            `
            ).join('')}
          </div>
        </div>

        <!-- User-Defined GLB & Variation Count + Batch Export Card -->
        <div class="bg-[#1F1E19] border border-[#3C382B] rounded-2xl p-3.5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <div class="text-xs font-semibold text-[#F2F0E9]">Variations &amp; Batch GLBs</div>
              <div class="text-[10px] text-[#9B9A91] mt-0.5">Choose exact count to preview or output as .glb</div>
            </div>
            <div class="flex items-center gap-1 bg-[#141411] border border-[#34332D] focus-within:border-[#E6A23A] rounded-full px-2.5 h-8">
              <input id="var-count-input" type="number" min="1" max="100" value="${count}" class="w-11 bg-transparent font-mono-num text-xs font-semibold text-[#F2F0E9] text-center focus:outline-none" aria-label="Number of variations and GLB files" />
              <span class="text-[10px] text-[#8A887E]">GLBs</span>
            </div>
          </div>

          <!-- Quick Count Pills -->
          <div class="flex items-center justify-between gap-1.5">
            <div class="flex items-center gap-1">
              ${([3, 6, 12, 24] as const)
                .map(
                  (c) => `
                <button data-var-count="${c}" class="h-6 px-2.5 rounded-full font-mono-num text-[11px] border transition-colors cursor-pointer ${
                  count === c
                    ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                    : 'bg-[#161613] border-[#31302A] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">${c}</button>
              `
                )
                .join('')}
            </div>

            <!-- Delivery Mode Segmented Pill -->
            <div class="flex items-center bg-[#131310] border border-[#2C2B26] rounded-full p-0.5">
              <button data-var-delivery="zip" title="Download all GLBs neatly packaged in a single ZIP + colour manifest" class="h-6 px-2.5 rounded-full text-[10px] cursor-pointer transition-colors ${
                opts.glbDelivery !== 'individual'
                  ? 'bg-[#282721] text-[#F2F0E9] font-medium'
                  : 'text-[#8A887E] hover:text-[#F2F0E9]'
              }">ZIP</button>
              <button data-var-delivery="individual" title="Download each .glb file individually" class="h-6 px-2.5 rounded-full text-[10px] cursor-pointer transition-colors ${
                opts.glbDelivery === 'individual'
                  ? 'bg-[#282721] text-[#F2F0E9] font-medium'
                  : 'text-[#8A887E] hover:text-[#F2F0E9]'
              }">Separate</button>
            </div>
          </div>

          <!-- Action Buttons: Preview Grid + Direct Batch Export N GLBs -->
          <div class="grid grid-cols-2 gap-2 pt-0.5">
            <button id="var-generate-btn" ${busy ? 'disabled' : ''} class="h-9 px-3 rounded-full bg-[#262620] hover:bg-[#303028] border border-[#3E3D35] hover:border-[#E6A23A] text-[#F2F0E9] font-medium text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors">
              <i data-lucide="${this.generating ? 'loader-2' : 'sparkles'}" class="w-3.5 h-3.5 text-[#E6A23A] ${this.generating ? 'animate-spin' : ''}"></i>
              <span class="truncate">${this.generating ? `${this.progress}/${this.total}` : `Preview ${count}`}</span>
            </button>

            <button id="var-export-glbs-btn" ${busy ? 'disabled' : ''} class="h-9 px-3 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors">
              <i data-lucide="${this.exporting ? 'loader-2' : 'download'}" class="w-3.5 h-3.5 ${this.exporting ? 'animate-spin' : ''}"></i>
              <span class="truncate">${
                this.exporting
                  ? `${this.progress}/${this.total} GLBs`
                  : `Export ${exportCountLabel} GLB${exportCountLabel === 1 ? '' : 's'}`
              }</span>
            </button>
          </div>

          ${
            busy
              ? `
            <div class="space-y-1.5 pt-1">
              <div class="flex items-center justify-between text-[10px]">
                <span id="var-progress-label" class="text-[#C8C6BC] truncate">${escapeHtml(
                  this.exportStatusText || `Working ${this.progress}/${this.total}...`
                )}</span>
                <button id="var-cancel-btn" class="text-[#E05A4F] hover:underline font-medium cursor-pointer shrink-0 ml-2">Stop</button>
              </div>
              <div class="w-full h-1.5 bg-[#121210] rounded-full overflow-hidden">
                <div id="var-progress-bar" class="h-full bg-[#E6A23A] transition-all duration-150" style="width:${
                  this.total > 0 ? Math.round((this.progress / this.total) * 100) : 0
                }%"></div>
              </div>
            </div>
          `
              : ''
          }
        </div>

        <!-- Optional Property Variation Pills + Seed -->
        <div class="bg-[#1D1D19] border border-[#2E2D28] rounded-2xl p-3 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Properties to Vary</span>
            <button id="var-tune-toggle" class="text-[10px] text-[#9B9A91] hover:text-[#F2F0E9] flex items-center gap-1 cursor-pointer">
              <span>Seed #${opts.seed}</span>
              <i data-lucide="${this.showFineTuning ? 'chevron-up' : 'chevron-down'}" class="w-3 h-3"></i>
            </button>
          </div>

          <div class="flex flex-wrap gap-1.5">
            ${toggles
              .map((t) => {
                const enabled = opts[t.key] && !opts.locks[t.lockKey];
                return `
                  <button data-var-toggle="${t.key}" data-var-lock="${t.lockKey}" class="h-7 px-3 rounded-full border text-[11px] transition-colors cursor-pointer ${
                    enabled
                      ? 'bg-[#E6A23A]/18 border-[#E6A23A]/80 text-[#F2F0E9] font-medium'
                      : 'bg-[#171714] border-[#302F2A] text-[#7D7C74] hover:text-[#C8C6BC]'
                  }">${t.label}</button>
                `;
              })
              .join('')}
          </div>

          ${
            this.showFineTuning
              ? `
            <div class="pt-2 border-t border-[#2C2B26] space-y-2">
              <div class="flex items-center gap-1.5">
                <span class="text-[11px] text-[#9B9A91]">Seed</span>
                <input id="var-seed-input" type="number" value="${opts.seed}" class="flex-1 h-7 bg-[#141411] border border-[#34332D] rounded-full px-3 font-mono-num text-[11px] text-[#F2F0E9]" />
                <button id="var-seed-rand" class="h-7 w-7 rounded-full bg-[#24241F] border border-[#34332D] hover:border-[#E6A23A] text-[#9B9A91] hover:text-[#F2F0E9] flex items-center justify-center cursor-pointer" title="Randomize Seed">
                  <i data-lucide="dices" class="w-3.5 h-3.5"></i>
                </button>
              </div>
              <label class="flex items-center gap-2 text-[11px] text-[#C8C6BC] cursor-pointer">
                <input id="var-scale-chk" type="checkbox" ${opts.randomizeScale ? 'checked' : ''} class="accent-[#E6A23A]" />
                <span>Also vary texture pattern scale</span>
              </label>
            </div>
          `
              : ''
          }
        </div>

        <!-- Batch Utility Pills -->
        ${
          state.variations.length > 0
            ? `
          <div class="flex items-center justify-between gap-1 text-[11px]">
            <div class="flex items-center gap-1">
              <button id="var-fav-filter" class="h-7 px-2.5 rounded-full border cursor-pointer transition-colors ${
                this.favoritesOnly
                  ? 'bg-[#E6A23A]/18 border-[#E6A23A] text-[#E6A23A]'
                  : 'bg-[#1E1E1A] border-[#302F2A] text-[#9B9A91] hover:text-[#F2F0E9]'
              }">★ Saved (${favItems.length})</button>
              <button id="var-dedupe-btn" class="h-7 px-2.5 rounded-full bg-[#1E1E1A] border border-[#302F2A] text-[#9B9A91] hover:text-[#F2F0E9] cursor-pointer">Dedupe</button>
            </div>
            <div class="flex items-center gap-1">
              <button id="var-save-col-btn" class="h-7 px-2.5 rounded-full bg-[#1E1E1A] border border-[#302F2A] hover:border-[#E6A23A] text-[#F2F0E9] cursor-pointer">Save</button>
              <button id="var-clear-btn" class="h-7 px-2.5 rounded-full bg-[#1E1E1A] border border-[#302F2A] text-[#9B9A91] hover:text-[#E05A4F] cursor-pointer">Clear</button>
            </div>
          </div>
        `
            : ''
        }

        <!-- Side-by-Side Comparison Tray -->
        ${
          compareItems.length >= 2
            ? `
          <div class="bg-[#1F1E19] border border-[#E6A23A]/50 rounded-2xl p-2.5 space-y-2">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-medium text-[#E6A23A]">Comparing (${compareItems.length})</span>
              <button id="var-clear-cmp" class="text-[10px] text-[#9B9A91] hover:text-[#F2F0E9] cursor-pointer">Clear</button>
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              ${compareItems
                .map(
                  (item) => `
                <button data-var-apply="${escapeHtml(item.id)}" class="bg-[#161613] border border-[#302F2A] hover:border-[#E6A23A] rounded-xl p-1.5 text-left cursor-pointer">
                  <div class="flex items-center gap-1 mb-1.5">
                    ${(item.swatchColors || [item.recipe.baseColor])
                      .slice(0, 5)
                      .map(
                        (c) =>
                          `<span class="w-4 h-4 ab-swatch-orb ab-orb-satin" style="background:${escapeHtml(c)}"></span>`
                      )
                      .join('')}
                  </div>
                  <div class="text-[10px] text-[#F2F0E9] truncate">${escapeHtml(item.recipe.name)}</div>
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }

        <!-- Variation Cards Grid -->
        ${
          visibleItems.length === 0
            ? `
          <div class="border border-dashed border-[#34332D] rounded-2xl p-5 text-center space-y-1.5">
            <div class="text-xs font-medium text-[#F2F0E9]">Ready to generate colourways</div>
            <p class="text-[11px] text-[#9B9A91] leading-relaxed">
              Click <strong class="text-[#F2F0E9]">Preview ${count}</strong> to browse multi-area colour cards, or click <strong class="text-[#E6A23A]">Export ${count} GLBs</strong> to generate &amp; download them directly.
            </p>
          </div>
        `
            : `
          <div class="grid grid-cols-2 gap-2">
            ${visibleItems
              .map(
                (item, idx) => `
              <div class="bg-[#1E1E1A] border ${
                item.selectedForCompare ? 'border-[#E6A23A]' : 'border-[#302F2A]'
              } rounded-2xl overflow-hidden hover:border-[#E6A23A]/80 transition-all flex flex-col">
                <button data-var-apply="${escapeHtml(item.id)}" class="relative aspect-[5/4] bg-[#121210] w-full overflow-hidden cursor-pointer group">
                  <img src="${item.thumbnail}" alt="${escapeHtml(item.recipe.name)}" class="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                  ${
                    item.swatchColors && item.swatchColors.length > 0
                      ? `
                    <div class="absolute bottom-2 left-2 right-2 flex items-center justify-center gap-1 bg-[#141411]/90 border border-[#34332D] rounded-full px-2 py-1">
                      ${item.swatchColors
                        .slice(0, 6)
                        .map(
                          (c) =>
                            `<span class="w-3.5 h-3.5 ab-swatch-orb ab-orb-satin shrink-0" style="background:${escapeHtml(c)}"></span>`
                        )
                        .join('')}
                    </div>
                  `
                      : ''
                  }
                </button>
                <div class="p-2 space-y-1.5">
                  <div class="flex items-center justify-between gap-1">
                    <span class="text-[11px] font-medium text-[#F2F0E9] truncate">${escapeHtml(item.recipe.name)}</span>
                    <button data-var-fav="${escapeHtml(item.id)}" class="cursor-pointer text-[13px] leading-none ${
                      item.favorite ? 'text-[#E6A23A]' : 'text-[#6F6E66] hover:text-[#F2F0E9]'
                    }" title="Favorite">★</button>
                  </div>
                  <div class="flex items-center justify-between gap-1 text-[10px]">
                    <span class="text-[#8A887E] truncate">${
                      item.scope === 'unlocked-zones'
                        ? `${Object.keys(item.zoneRecipes || {}).length} areas`
                        : escapeHtml(item.recipe.finish)
                    }</span>
                    <div class="flex items-center gap-1 shrink-0">
                      <button data-var-dl-glb="${escapeHtml(item.id)}" data-var-idx="${idx}" class="h-5 px-2 rounded-full bg-[#262520] border border-[#3A3830] hover:border-[#E6A23A] text-[#E6A23A] font-medium cursor-pointer" title="Download this variation as .glb">.glb</button>
                      <button data-var-cmp="${escapeHtml(item.id)}" class="h-5 px-1.5 rounded-full border cursor-pointer ${
                        item.selectedForCompare
                          ? 'border-[#E6A23A] text-[#E6A23A]'
                          : 'border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
                      }" title="Compare">Cmp</button>
                    </div>
                  </div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }
      </div>
    `;

    // Bind events
    container.querySelector('#var-shuffle-now')?.addEventListener('click', () => {
      this.callbacks.onRandomizeNow();
    });

    container.querySelector('#var-split-link')?.addEventListener('click', () => {
      this.callbacks.onOpenAreasTab();
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.varScope as ZoneVariationScope;
        this.callbacks.onUpdateState((s) => {
          s.variationOptions.scope = sc;
          if (sc === 'selected-zone' && s.activeZoneId === 'all' && s.zones.length > 0) {
            s.activeZoneId = s.zones[0].id;
            s.activeMaterialId = s.zones[0].materialId;
          }
        }, 'var-opts');
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-palette]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pm = btn.dataset.varPalette as VariationPaletteMode;
        this.callbacks.onUpdateState((s) => {
          s.variationOptions.paletteMode = pm;
        }, 'var-opts');
      });
    });

    const countInput = container.querySelector('#var-count-input') as HTMLInputElement | null;
    countInput?.addEventListener('change', () => {
      const val = Math.max(1, Math.min(100, parseInt(countInput.value, 10) || 6));
      countInput.value = String(val);
      this.callbacks.onUpdateState((s) => {
        s.variationOptions.count = val;
      }, 'var-opts');
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Math.max(1, Math.min(100, Number(btn.dataset.varCount) || 6));
        this.callbacks.onUpdateState((s) => {
          s.variationOptions.count = val;
        }, 'var-opts');
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-delivery]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.varDelivery === 'individual' ? 'individual' : 'zip';
        this.callbacks.onUpdateState((s) => {
          s.variationOptions.glbDelivery = mode;
        }, 'var-opts');
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.varToggle as keyof AppState['variationOptions'];
        const lockKey = btn.dataset.varLock as keyof AppState['variationOptions']['locks'];
        this.callbacks.onUpdateState((s) => {
          const currentlyOn = Boolean(s.variationOptions[key]) && !s.variationOptions.locks[lockKey];
          (s.variationOptions as unknown as Record<string, boolean>)[key] = !currentlyOn;
          s.variationOptions.locks[lockKey] = currentlyOn;
        }, 'var-opts');
      });
    });

    container.querySelector('#var-tune-toggle')?.addEventListener('click', () => {
      this.showFineTuning = !this.showFineTuning;
      this.render(container, state, activeMaterial);
    });

    container.querySelector('#var-seed-input')?.addEventListener('change', (e) => {
      const val = parseInt((e.target as HTMLInputElement).value, 10) || 1000;
      this.callbacks.onUpdateState((s) => {
        s.variationOptions.seed = val;
      }, 'var-opts');
    });

    container.querySelector('#var-seed-rand')?.addEventListener('click', () => {
      this.callbacks.onUpdateState((s) => {
        s.variationOptions.seed = Math.floor(Math.random() * 89999) + 10000;
      }, 'var-opts');
    });

    container.querySelector('#var-scale-chk')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.callbacks.onUpdateState((s) => {
        s.variationOptions.randomizeScale = checked;
        s.variationOptions.locks.scale = !checked;
      }, 'var-opts');
    });

    // Generate preview cards
    container.querySelector('#var-generate-btn')?.addEventListener('click', async () => {
      const requestedCount = Math.max(1, Math.min(100, Math.round(state.variationOptions.count || 6)));
      this.generating = true;
      this.progress = 0;
      this.total = requestedCount;
      this.exportStatusText = `Generating ${requestedCount} colourway previews...`;
      this.abortCtrl = new AbortController();
      this.render(container, state, activeMaterial);

      try {
        const nextSeed = state.variationOptions.seed;
        const generated = await generateVariationsAsync(
          {
            baseMaterial: activeMaterial,
            zones: state.zones,
            materials: state.materials,
            activeZoneId: state.activeZoneId,
          },
          { ...state.variationOptions, count: requestedCount, seed: nextSeed },
          (done, total) => {
            this.progress = done;
            this.total = total;
            const lbl = container.querySelector('#var-progress-label');
            const bar = container.querySelector('#var-progress-bar') as HTMLElement | null;
            if (lbl) lbl.textContent = `Generating preview ${done} / ${total}...`;
            if (bar) bar.style.width = `${Math.round((done / total) * 100)}%`;
          },
          this.abortCtrl.signal
        );

        this.callbacks.onUpdateState((s) => {
          s.variations = generated;
          s.variationOptions.seed = nextSeed + 101;
        }, 'variations-generated');
        showToast(`Generated ${generated.length} area colourways. Click any card to inspect or Export GLBs.`, 'success');
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          showToast('Variation generation failed.', 'error');
        }
      } finally {
        this.generating = false;
        this.exportStatusText = '';
        this.abortCtrl = null;
        this.render(container, state, activeMaterial);
      }
    });

    // Direct Batch Export N GLBs
    container.querySelector('#var-export-glbs-btn')?.addEventListener('click', async () => {
      const requestedCount = Math.max(1, Math.min(100, Math.round(state.variationOptions.count || 6)));
      const delivery = state.variationOptions.glbDelivery || 'zip';
      this.exporting = true;
      this.progress = 0;
      this.total = requestedCount;
      this.exportStatusText = 'Preparing variations for GLB export...';
      this.abortCtrl = new AbortController();
      this.render(container, state, activeMaterial);

      try {
        let itemsToExport: VariationItem[] = [];
        if (this.favoritesOnly && favItems.length > 0) {
          itemsToExport = favItems;
        } else if (state.variations.length === requestedCount) {
          itemsToExport = state.variations;
        } else {
          // Automatically generate the exact user-defined number of variations before exporting GLBs
          const nextSeed = state.variationOptions.seed;
          itemsToExport = await generateVariationsAsync(
            {
              baseMaterial: activeMaterial,
              zones: state.zones,
              materials: state.materials,
              activeZoneId: state.activeZoneId,
            },
            { ...state.variationOptions, count: requestedCount, seed: nextSeed },
            (done, total) => {
              const lbl = container.querySelector('#var-progress-label');
              if (lbl) lbl.textContent = `Creating colourway ${done} / ${total}...`;
            },
            this.abortCtrl.signal
          );
          this.callbacks.onUpdateState((s) => {
            s.variations = itemsToExport;
            s.variationOptions.seed = nextSeed + 101;
          }, 'var-opts');
        }

        this.total = itemsToExport.length;
        const res = await this.callbacks.onExportBatchGlbs(
          itemsToExport,
          delivery,
          (done, total, filename) => {
            this.progress = done;
            this.total = total;
            this.exportStatusText = `Exporting ${done}/${total}: ${filename}`;
            const lbl = container.querySelector('#var-progress-label');
            const bar = container.querySelector('#var-progress-bar') as HTMLElement | null;
            const btn = container.querySelector('#var-export-glbs-btn span');
            if (lbl) lbl.textContent = this.exportStatusText;
            if (bar) bar.style.width = `${Math.round((done / total) * 100)}%`;
            if (btn) btn.textContent = `${done}/${total} GLBs`;
          },
          this.abortCtrl.signal
        );

        showToast(
          `Exported ${res.exportedCount} GLB variation${res.exportedCount === 1 ? '' : 's'} (${res.filename}).`,
          'success',
          4000
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          showToast(
            err instanceof Error ? err.message : 'Batch GLB export failed.',
            'error',
            4500
          );
        } else {
          showToast('Batch GLB export cancelled.', 'info');
        }
      } finally {
        this.exporting = false;
        this.exportStatusText = '';
        this.abortCtrl = null;
        this.render(container, state, activeMaterial);
      }
    });

    container.querySelector('#var-cancel-btn')?.addEventListener('click', () => {
      this.abortCtrl?.abort();
    });

    container.querySelector('#var-fav-filter')?.addEventListener('click', () => {
      this.favoritesOnly = !this.favoritesOnly;
      this.render(container, state, activeMaterial);
    });

    container.querySelector('#var-dedupe-btn')?.addEventListener('click', () => {
      const { kept, removedCount } = deduplicateVariations(state.variations);
      this.callbacks.onUpdateState((s) => {
        s.variations = kept;
      }, 'var-dedupe');
      showToast(
        removedCount > 0 ? `Removed ${removedCount} similar colourways.` : 'All colourways are distinct.',
        'info'
      );
    });

    container.querySelector('#var-save-col-btn')?.addEventListener('click', () => {
      this.callbacks.onSaveCollection(state.variations);
    });

    container.querySelector('#var-clear-btn')?.addEventListener('click', () => {
      this.callbacks.onUpdateState((s) => {
        s.variations = [];
      }, 'var-clear');
    });

    container.querySelector('#var-clear-cmp')?.addEventListener('click', () => {
      this.callbacks.onUpdateState((s) => {
        s.variations.forEach((v) => (v.selectedForCompare = false));
      }, 'var-cmp');
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = state.variations.find((v) => v.id === btn.dataset.varApply);
        if (found) {
          this.callbacks.onApplyVariation(found);
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-dl-glb]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const found = state.variations.find((v) => v.id === btn.dataset.varDlGlb);
        const idx = Number(btn.dataset.varIdx) || 0;
        if (found) {
          await this.callbacks.onExportSingleGlb(found, idx);
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.varFav!;
        this.callbacks.onUpdateState((s) => {
          const item = s.variations.find((v) => v.id === id);
          if (item) item.favorite = !item.favorite;
        }, 'var-fav');
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-var-cmp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.varCmp!;
        this.callbacks.onUpdateState((s) => {
          const item = s.variations.find((v) => v.id === id);
          if (!item) return;
          const cmpCount = s.variations.filter((v) => v.selectedForCompare).length;
          if (!item.selectedForCompare && cmpCount >= 4) {
            showToast('Compare up to 4 colourways at a time.', 'warning');
            return;
          }
          item.selectedForCompare = !item.selectedForCompare;
        }, 'var-cmp');
      });
    });

    refreshIcons(container);
  }
}
