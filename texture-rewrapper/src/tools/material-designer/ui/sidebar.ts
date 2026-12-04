import type { AppState } from '../state.ts';
import type {
  BlendMode,
  EmissionPattern,
  GeometryAnalyzerOptions,
  LayerType,
  MaterialFinish,
  MaterialRecipe,
  PanelTab,
  PresetCategory,
  ProceduralPattern,
  SelectMode,
  SplitStrategy,
  VariationItem,
} from '../types.ts';
import {
  FINISH_PROFILES,
  PRESET_CATEGORIES,
  PRESET_LIBRARY,
} from '../materials/preset-library.ts';
import { createLayer, LAYER_TEMPLATES } from '../materials/material-layers.ts';
import {
  getPastelColorForIndex,
  SPLIT_STRATEGIES,
  type SymmetryMode,
} from '../core/zone-splitter.ts';
import { renderMaterialThumbnail } from '../core/texture-engine.ts';
import { AIPanelController } from './ai-panel.ts';
import { VariationGridController } from './variation-grid.ts';
import { escapeHtml, refreshIcons, showToast } from './dom.ts';

export type AISplitProvider = 'gemini' | 'flux';

export interface UnifiedPanelCallbacks {
  onSelectTab: (tab: PanelTab) => void;
  onApplyPreset: (recipe: MaterialRecipe) => void;
  onUpdateMaterial: (
    mutator: (recipe: MaterialRecipe) => void,
    needsTextures: boolean,
    recordHistory?: boolean
  ) => void;
  onSaveCustomPreset: (recipe: MaterialRecipe) => void;
  onDeleteCustomPreset: (id: string) => void;
  onOpenTextureMaps: () => void;
  onResetMaterial: () => void;
  // Areas / Splitting & Manual Selection
  onRunSplit: (strategy: SplitStrategy, targetCount: number, angleDeg: number) => void;
  onRunGeometryAnalyzer: (options: Partial<GeometryAnalyzerOptions>) => void;
  onToggleCreaseOverlay: () => void;
  onRunAISplit: (provider: AISplitProvider, partHint: string, symmetryMode: SymmetryMode) => void;
  onMirrorZones: (mode: 'camera-to-back' | 'front-to-back' | 'right-to-left') => void;
  onSplitSingleZone: (zoneId: string) => void;
  onPreviewSlicePlane: (
    preview: { visible: boolean; axis: 'x' | 'y' | 'z'; normalizedPos: number } | null
  ) => void;
  onCommitSlicePlane: (
    axis: 'x' | 'y' | 'z',
    normalizedPos: number,
    scope: 'active' | 'all'
  ) => void;
  onSetSelectMode: (mode: SelectMode) => void;
  onToggleFisheye: () => void;
  onSelectZone: (zoneId: string | 'all', shiftKey?: boolean) => void;
  onToggleZoneLock: (zoneId: string) => void;
  onRenameZone: (zoneId: string, name: string) => void;
  onToggleZoneColors: () => void;
  onApplyLookToAllZones: () => void;
  onRestoreOriginalMaterials: () => void;
  hasOriginalMaterials: () => boolean;
  // Variations & AI
  onApplyVariation: (item: VariationItem) => void;
  onRandomizeAreaColors: () => void;
  onExportBatchGlbs: (
    items: VariationItem[],
    delivery: 'zip' | 'individual',
    onProgress: (done: number, total: number, filename: string) => void,
    signal: AbortSignal
  ) => Promise<{ exportedCount: number; filename: string }>;
  onExportSingleVariationGlb: (item: VariationItem, index: number) => Promise<void>;
  onSaveVariationCollection: (items: VariationItem[]) => void;
  onMutateState: (mutator: (s: AppState) => void, reason: string, recordHistory?: boolean) => void;
  getAiModePreference: () => 'auto' | 'local';
  setAiModePreference: (mode: 'auto' | 'local') => void;
}

const FINISH_META: Record<MaterialFinish, { cue: string; orbClass: string }> = {
  glossy: { cue: 'Mirror', orbClass: 'ab-orb-glossy' },
  matte: { cue: 'Velvet', orbClass: 'ab-orb-matte' },
  satin: { cue: 'Soft', orbClass: 'ab-orb-satin' },
  brushed: { cue: 'Grain', orbClass: 'ab-orb-brushed' },
  polished: { cue: 'Buffed', orbClass: 'ab-orb-polished' },
  weathered: { cue: 'Worn', orbClass: 'ab-orb-weathered' },
};

const QUICK_PALETTE: { name: string; hex: string }[] = [
  { name: 'Obsidian', hex: '#1E1F23' },
  { name: 'Titanium', hex: '#9AA1AA' },
  { name: 'Champagne', hex: '#D4B06A' },
  { name: 'Copper', hex: '#C27452' },
  { name: 'Ivory', hex: '#E9E4D8' },
  { name: 'Cobalt', hex: '#3468B8' },
  { name: 'Emerald', hex: '#2F8A64' },
  { name: 'Crimson', hex: '#B43A3A' },
];

const TEXTURE_PILLS: { id: ProceduralPattern; label: string }[] = [
  { id: 'none', label: 'Smooth' },
  { id: 'noise', label: 'Grain' },
  { id: 'wave', label: 'Brushed' },
  { id: 'voronoi', label: 'Organic' },
  { id: 'musgrave', label: 'Stone' },
  { id: 'checker', label: 'Tiles' },
  { id: 'voronoi-distance', label: 'Cracked' },
];

const EMISSION_PATTERNS: { id: EmissionPattern; label: string }[] = [
  { id: 'uniform', label: 'Uniform Glow' },
  { id: 'procedural', label: 'Noise Veins' },
  { id: 'edges', label: 'Edge Trim' },
  { id: 'circuit', label: 'Circuit Lines' },
  { id: 'energy', label: 'Energy Ripples' },
];

const BLEND_MODES: BlendMode[] = ['normal', 'multiply', 'screen', 'overlay', 'add'];

export class UnifiedPanelController {
  private callbacks: UnifiedPanelCallbacks;
  private aiPanel: AIPanelController;
  private variationGrid: VariationGridController;
  private presetSearch = '';
  private presetCategory: PresetCategory | 'all' | 'custom' = 'all';
  private showAdvanced = false;
  private showLayerStack = false;
  private aiSplitProvider: AISplitProvider = 'gemini';
  private aiPartHint = '';
  private aiSymmetryMode: SymmetryMode = 'auto';
  private slicePlaneEnabled = false;
  private sliceAxis: 'x' | 'y' | 'z' = 'y';
  private slicePos = 0.58;
  private sliceScope: 'active' | 'all' = 'active';
  private fluxConfigured = false;
  private thumbCache = new Map<string, string>();
  private currentTargetLabel = 'Whole Model';

  public clearSlicePlanePreview(): void {
    this.slicePlaneEnabled = false;
  }

  constructor(callbacks: UnifiedPanelCallbacks) {
    this.callbacks = callbacks;

    this.aiPanel = new AIPanelController({
      onApplyRecipe: (recipe) => callbacks.onApplyPreset(recipe),
      onSavePreset: (recipe) => callbacks.onSaveCustomPreset(recipe),
      getAiModePreference: callbacks.getAiModePreference,
      setAiModePreference: callbacks.setAiModePreference,
      getTargetLabel: () => this.currentTargetLabel,
    });

    this.variationGrid = new VariationGridController({
      onApplyVariation: (item) => callbacks.onApplyVariation(item),
      onRandomizeNow: () => callbacks.onRandomizeAreaColors(),
      onExportBatchGlbs: (items, delivery, onProgress, signal) =>
        callbacks.onExportBatchGlbs(items, delivery, onProgress, signal),
      onExportSingleGlb: (item, index) => callbacks.onExportSingleVariationGlb(item, index),
      onSavePreset: (recipe) => callbacks.onSaveCustomPreset(recipe),
      onSaveCollection: (items) => callbacks.onSaveVariationCollection(items),
      onUpdateState: (mut, reason) => callbacks.onMutateState(mut, reason, false),
      onOpenAreasTab: () => callbacks.onSelectTab('areas'),
    });

    // Check server capabilities (whether optional BFL_API_KEY is available for FLUX)
    void fetch('/api/ai/status')
      .then((r) => r.json())
      .then((data: { fluxConfigured?: boolean }) => {
        this.fluxConfigured = Boolean(data.fluxConfigured);
      })
      .catch(() => {
        this.fluxConfigured = false;
      });
  }

  getSelectedAISplitProvider(): AISplitProvider {
    return this.aiSplitProvider;
  }

  getAIPartHint(): string {
    return this.aiPartHint;
  }

  getAISymmetryMode(): SymmetryMode {
    return this.aiSymmetryMode;
  }

  private getPresetThumb(recipe: MaterialRecipe): string {
    const key = `${recipe.id}_${recipe.baseColor}_${recipe.metallic}_${recipe.roughness}_${recipe.emissiveEnabled}`;
    let url = this.thumbCache.get(key);
    if (!url) {
      url = renderMaterialThumbnail(recipe, 72);
      this.thumbCache.set(key, url);
    }
    return url;
  }

  private getActiveMaterial(state: AppState): MaterialRecipe {
    if (state.activeZoneId !== 'all') {
      const z = state.zones.find((item) => item.id === state.activeZoneId);
      if (z) {
        const found = state.materials.find((m) => m.id === z.materialId);
        if (found) return found;
      }
    }
    return (
      state.materials.find((m) => m.id === state.activeMaterialId) || state.materials[0]
    );
  }

  render(container: HTMLElement, state: AppState): void {
    const activeZone =
      state.activeZoneId === 'all'
        ? null
        : state.zones.find((z) => z.id === state.activeZoneId) || null;
    this.currentTargetLabel =
      state.selectedZoneIds.length > 1
        ? `${state.selectedZoneIds.length} Selected Parts`
        : activeZone
          ? activeZone.name
          : 'Whole Model';

    const tabs: { id: PanelTab; label: string; icon: string }[] = [
      { id: 'look', label: 'Look', icon: 'palette' },
      { id: 'ai', label: 'AI', icon: 'sparkles' },
      { id: 'areas', label: 'Areas', icon: 'scissors' },
      { id: 'variations', label: 'Vary', icon: 'grid-2x2' },
    ];

    container.innerHTML = `
      <div class="flex flex-col h-full min-h-0">
        <!-- Modern Segmented Pill Navigation -->
        <div class="px-3.5 pt-3.5 pb-2.5 shrink-0">
          <div class="grid grid-cols-4 gap-1 bg-[#121210] border border-[#2C2B26] rounded-full p-1">
            ${tabs
              .map((t) => {
                const active = state.activeTab === t.id;
                return `
                  <button data-panel-tab="${t.id}" class="h-8 rounded-full flex items-center justify-center gap-1.5 text-xs transition-all cursor-pointer ${
                    active
                      ? 'bg-[#24241F] text-[#F2F0E9] font-medium shadow-sm border border-[#3C3A33]'
                      : 'text-[#8F8D84] hover:text-[#F2F0E9]'
                  }">
                    <i data-lucide="${t.icon}" class="w-3.5 h-3.5 ${active ? 'text-[#E6A23A]' : ''}"></i>
                    <span>${t.label}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <div id="ab-panel-body" class="flex-1 overflow-y-auto ab-scroll min-h-0"></div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectTab(btn.dataset.panelTab as PanelTab);
      });
    });

    const body = container.querySelector('#ab-panel-body') as HTMLElement;
    const activeMat = this.getActiveMaterial(state);

    if (state.activeTab === 'look') {
      this.renderLookTab(body, state, activeMat, this.currentTargetLabel);
    } else if (state.activeTab === 'ai') {
      this.aiPanel.render(body);
    } else if (state.activeTab === 'areas') {
      this.renderAreasTab(body, state);
    } else if (state.activeTab === 'variations') {
      this.variationGrid.render(body, state, activeMat);
    }

    refreshIcons(container);
  }

  private renderLookTab(
    body: HTMLElement,
    state: AppState,
    mat: MaterialRecipe,
    targetLabel: string
  ): void {
    const q = this.presetSearch.trim().toLowerCase();
    const pool =
      this.presetCategory === 'custom'
        ? state.customPresets
        : this.presetCategory === 'all'
          ? [...state.customPresets, ...PRESET_LIBRARY]
          : PRESET_LIBRARY.filter((p) => p.category === this.presetCategory);

    const filteredPresets = q
      ? pool.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q) ||
            p.finish.toLowerCase().includes(q)
        )
      : pool;

    const finishes = Object.keys(FINISH_PROFILES) as MaterialFinish[];

    body.innerHTML = `
      <div class="px-4 pb-5 pt-1 space-y-5 text-xs">
        <!-- Active Target Material Header -->
        <div class="flex items-center justify-between gap-2.5 bg-[#1E1E1A] border border-[#2F2E29] rounded-2xl px-3 py-2.5">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-8 h-8 ab-swatch-orb ${FINISH_META[mat.finish].orbClass} shrink-0" style="background:${escapeHtml(mat.baseColor)}"></span>
            <div class="min-w-0">
              <div class="text-[10px] text-[#9B9A91] truncate">Styling <span class="text-[#E6A23A] font-medium">${escapeHtml(targetLabel)}</span></div>
              <input id="lk-mat-name" type="text" value="${escapeHtml(mat.name)}" class="bg-transparent text-xs font-semibold text-[#F2F0E9] focus:outline-none w-full truncate" />
            </div>
          </div>
          <button id="lk-save-preset" title="Save as Custom Preset" class="h-7 px-3 rounded-full bg-[#292924] hover:bg-[#33332C] border border-[#3A3932] hover:border-[#E6A23A] text-[11px] text-[#F2F0E9] shrink-0 cursor-pointer transition-colors">
            Save
          </button>
        </div>

        <!-- 1. Tactile Material Finish Pills (Hero Interactive Feel) -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Material Finish</span>
            <span class="text-[10px] text-[#8A887E]">${escapeHtml(FINISH_PROFILES[mat.finish].label)} · ${FINISH_META[mat.finish].cue}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            ${finishes
              .map((f) => {
                const isActive = mat.finish === f;
                const meta = FINISH_META[f];
                return `
                  <button data-lk-finish="${f}" class="group px-2.5 py-2 rounded-2xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#26231A] border-[#E6A23A] ab-active-glow'
                      : 'bg-[#1F1F1B] border-[#302F2A] hover:border-[#4D4B42] hover:bg-[#252520]'
                  }">
                    <span class="w-7 h-7 ab-swatch-orb ${meta.orbClass} shrink-0 transition-transform group-hover:scale-105" style="background:${escapeHtml(mat.baseColor)}"></span>
                    <div class="min-w-0">
                      <div class="text-xs font-medium leading-tight ${isActive ? 'text-[#F2F0E9]' : 'text-[#D8D6CC]'}">${escapeHtml(FINISH_PROFILES[f].label)}</div>
                      <div class="text-[10px] ${isActive ? 'text-[#E6A23A]' : 'text-[#87857B]'} mt-0.5">${meta.cue}</div>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- 2. Colour Swatch Pills + Custom Orb -->
        <div class="space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Colour</span>
            <span id="lk-color-hex" class="font-mono-num text-[11px] text-[#9B9A91]">${escapeHtml(mat.baseColor)}</span>
          </div>
          <div class="flex items-center justify-between gap-1.5 bg-[#1D1D19] border border-[#2E2D28] rounded-full px-2.5 py-2">
            ${QUICK_PALETTE.map((sw) => {
              const selected = mat.baseColor.toUpperCase() === sw.hex;
              return `
                <button data-lk-swatch="${sw.hex}" title="${sw.name}" class="w-6 h-6 ab-swatch-orb ab-orb-satin transition-transform hover:scale-110 cursor-pointer ${
                  selected ? 'ring-2 ring-[#E6A23A] ring-offset-2 ring-offset-[#1D1D19] scale-105' : ''
                }" style="background:${sw.hex}"></button>
              `;
            }).join('')}
            <span class="h-4 w-px bg-[#34332D]"></span>
            <input id="lk-base-color" type="color" value="${escapeHtml(mat.baseColor)}" title="Custom Colour" class="ab-color shrink-0" />
          </div>
        </div>

        <!-- 3. Tactile Surface Feel Pills (Replaces Dropdown!) -->
        <div class="space-y-2">
          <span class="text-[11px] font-medium text-[#C8C6BC] block">Surface Texture</span>
          <div class="flex flex-wrap gap-1.5">
            ${TEXTURE_PILLS.map((tp) => {
              const active = mat.textures.pattern === tp.id;
              return `
                <button data-lk-pattern="${tp.id}" class="h-7 px-3 rounded-full text-[11px] border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                    : 'bg-[#1F1F1B] border-[#31302A] text-[#B8B6AC] hover:text-[#F2F0E9] hover:border-[#4D4B42]'
                }">${tp.label}</button>
              `;
            }).join('')}
          </div>
          ${
            mat.textures.pattern !== 'none'
              ? `
            <div class="space-y-1 pt-1">
              <div class="flex justify-between text-[11px]">
                <span class="text-[#9B9A91]">Pattern Scale</span>
                <span id="lk-scale-val" class="font-mono-num text-[#F2F0E9]">${mat.textures.scale.toFixed(1)}x</span>
              </div>
              <input id="lk-scale" type="range" min="1" max="24" step="0.5" value="${mat.textures.scale}" class="ab-slider" />
            </div>
          `
              : ''
          }
        </div>

        <!-- 4. Calm Core Feel Sliders (Metallic, Roughness, Glow) -->
        <div class="bg-[#1D1D19] border border-[#2E2D28] rounded-2xl p-3.5 space-y-3.5">
          <div class="space-y-1.5">
            <div class="flex justify-between text-[11px]">
              <span class="text-[#C8C6BC]">Metallic</span>
              <span id="lk-metal-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.metallic * 100)}%</span>
            </div>
            <input id="lk-metal" type="range" min="0" max="1" step="0.01" value="${mat.metallic}" class="ab-slider" />
          </div>

          <div class="space-y-1.5">
            <div class="flex justify-between text-[11px]">
              <span class="text-[#C8C6BC]">Roughness</span>
              <span id="lk-rough-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.roughness * 100)}%</span>
            </div>
            <input id="lk-rough" type="range" min="0.03" max="1" step="0.01" value="${mat.roughness}" class="ab-slider" />
          </div>

          <div class="pt-1 border-t border-[#2C2B26] space-y-2">
            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-[11px] text-[#C8C6BC]">Glow / Neon Emission</span>
              <input id="lk-emit-on" type="checkbox" ${mat.emissiveEnabled ? 'checked' : ''} class="accent-[#E6A23A]" />
            </label>
            ${
              mat.emissiveEnabled
                ? `
              <div class="pt-1 space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-[11px] text-[#9B9A91]">Glow Colour</span>
                  <input id="lk-emit-color" type="color" value="${escapeHtml(mat.emissiveColor)}" class="ab-color" />
                </div>
                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Glow Strength</span>
                    <span id="lk-emit-val" class="font-mono-num text-[#F2F0E9]">${mat.emissiveIntensity.toFixed(2)}</span>
                  </div>
                  <input id="lk-emit-int" type="range" min="0" max="4" step="0.05" value="${mat.emissiveIntensity}" class="ab-slider" />
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] text-[#9B9A91]">Glow Style</span>
                  <select id="lk-emit-pat" class="h-7 bg-[#141411] border border-[#34332D] rounded-full px-2.5 text-[11px] text-[#F2F0E9]">
                    ${EMISSION_PATTERNS.map(
                      (ep) => `<option value="${ep.id}" ${mat.emissionPattern === ep.id ? 'selected' : ''}>${ep.label}</option>`
                    ).join('')}
                  </select>
                </div>
              </div>
            `
                : ''
            }
          </div>
        </div>

        <!-- 5. Studio Presets Library with Pill Filters & Orb Cards -->
        <div class="space-y-2.5 pt-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Material Presets</span>
            <span class="text-[10px] text-[#7D7C74]">${filteredPresets.length} looks</span>
          </div>

          <div class="relative">
            <i data-lucide="search" class="w-3.5 h-3.5 text-[#7D7C74] absolute left-3 top-2.5"></i>
            <input id="lk-preset-search" type="text" value="${escapeHtml(this.presetSearch)}" placeholder="Search gold, glass, wood, neon..." class="w-full h-8 bg-[#141411] border border-[#2F2E29] focus:border-[#E6A23A] rounded-full pl-9 pr-3 text-[11px] text-[#F2F0E9] placeholder-[#6F6E66]" />
          </div>

          <div class="flex gap-1.5 overflow-x-auto ab-scroll pb-1">
            ${[
              { id: 'all', label: 'All' },
              ...PRESET_CATEGORIES,
              ...(state.customPresets.length > 0 ? [{ id: 'custom', label: `Saved (${state.customPresets.length})` }] : []),
            ]
              .map(
                (cat) => `
              <button data-lk-cat="${cat.id}" class="h-7 px-3 rounded-full text-[11px] border whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                this.presetCategory === cat.id
                  ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                  : 'bg-[#1F1F1B] border-[#31302A] text-[#A8A69D] hover:text-[#F2F0E9]'
              }">${escapeHtml(cat.label)}</button>
            `
              )
              .join('')}
          </div>

          <div class="grid grid-cols-3 gap-2 max-h-[252px] overflow-y-auto ab-scroll pr-0.5">
            ${filteredPresets
              .map((p) => {
                const thumb = this.getPresetThumb(p);
                const isCustom = p.category === 'custom';
                return `
                  <div class="group bg-[#1D1D19] border border-[#2E2D28] hover:border-[#E6A23A] rounded-2xl p-1.5 transition-all flex flex-col items-center">
                    <button data-lk-preset="${escapeHtml(p.id)}" class="w-full aspect-square rounded-xl bg-[#121210] overflow-hidden cursor-pointer relative">
                      <img src="${thumb}" alt="${escapeHtml(p.name)}" class="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" loading="lazy" />
                    </button>
                    <div class="w-full pt-1.5 px-0.5 flex items-center justify-between gap-1">
                      <button data-lk-preset="${escapeHtml(p.id)}" class="text-[10px] font-medium text-[#D8D6CC] group-hover:text-[#F2F0E9] truncate text-center flex-1 cursor-pointer">${escapeHtml(p.name)}</button>
                      ${
                        isCustom
                          ? `<button data-lk-del-preset="${escapeHtml(p.id)}" class="text-[#7D7C74] hover:text-[#E05A4F] cursor-pointer" title="Delete">×</button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- 6. Progressive Disclosure: Advanced Optics, Layers & 4K Maps -->
        <div class="pt-1 space-y-2.5">
          <button id="lk-adv-toggle" class="w-full h-9 px-3.5 rounded-full bg-[#1F1F1B] hover:bg-[#262621] border border-[#31302A] flex items-center justify-between text-[11px] font-medium text-[#C8C6BC] hover:text-[#F2F0E9] cursor-pointer transition-colors">
            <span>Fine-Tune Optics &amp; Layers</span>
            <i data-lucide="${this.showAdvanced ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5 text-[#9B9A91]"></i>
          </button>

          ${
            this.showAdvanced
              ? `
            <div class="bg-[#1C1C18] border border-[#2F2E29] rounded-2xl p-3.5 space-y-3.5">
              <div class="space-y-2.5">
                <div class="text-[11px] font-medium text-[#E6A23A]">Depth &amp; Optics</div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Surface Depth</span>
                    <span id="lk-norm-val" class="font-mono-num text-[#F2F0E9]">${mat.textures.normalStrength.toFixed(2)}</span>
                  </div>
                  <input id="lk-norm" type="range" min="0" max="2" step="0.02" value="${mat.textures.normalStrength}" class="ab-slider" />
                </div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Surface Grain</span>
                    <span id="lk-snoise-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.textures.surfaceNoise * 100)}%</span>
                  </div>
                  <input id="lk-snoise" type="range" min="0" max="1" step="0.01" value="${mat.textures.surfaceNoise}" class="ab-slider" />
                </div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Opacity</span>
                    <span id="lk-opac-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.opacity * 100)}%</span>
                  </div>
                  <input id="lk-opac" type="range" min="0.05" max="1" step="0.01" value="${mat.opacity}" class="ab-slider" />
                </div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Glass Transmission</span>
                    <span id="lk-trans-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.transmission * 100)}%</span>
                  </div>
                  <input id="lk-trans" type="range" min="0" max="1" step="0.01" value="${mat.transmission}" class="ab-slider" />
                </div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Clearcoat Shine</span>
                    <span id="lk-coat-val" class="font-mono-num text-[#F2F0E9]">${Math.round(mat.clearcoat * 100)}%</span>
                  </div>
                  <input id="lk-coat" type="range" min="0" max="1" step="0.01" value="${mat.clearcoat}" class="ab-slider" />
                </div>

                <div class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="text-[#9B9A91]">Refraction (IOR)</span>
                    <span id="lk-ior-val" class="font-mono-num text-[#F2F0E9]">${mat.ior.toFixed(2)}</span>
                  </div>
                  <input id="lk-ior" type="range" min="1" max="2.4" step="0.02" value="${mat.ior}" class="ab-slider" />
                </div>

                <div class="grid grid-cols-2 gap-1.5 pt-1">
                  <label class="flex items-center gap-2 bg-[#23231E] border border-[#34332D] rounded-full px-3 py-1.5 cursor-pointer text-[11px]">
                    <input id="lk-dsided" type="checkbox" ${mat.doubleSided ? 'checked' : ''} class="accent-[#E6A23A]" />
                    <span>Double-Sided</span>
                  </label>
                  <label class="flex items-center gap-2 bg-[#23231E] border border-[#34332D] rounded-full px-3 py-1.5 cursor-pointer text-[11px]">
                    <input id="lk-flat" type="checkbox" ${mat.flatShading ? 'checked' : ''} class="accent-[#E6A23A]" />
                    <span>Faceted</span>
                  </label>
                </div>
              </div>

              <!-- Weathering & Paint Layers -->
              <div class="pt-2.5 border-t border-[#2E2D28] space-y-2">
                <button id="lk-layers-toggle" class="w-full flex items-center justify-between text-[11px] font-medium text-[#E6A23A] cursor-pointer">
                  <span>Surface Layers (${mat.layers.length})</span>
                  <i data-lucide="${this.showLayerStack ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5 text-[#9B9A91]"></i>
                </button>

                ${
                  this.showLayerStack
                    ? `
                  <div class="space-y-2">
                    <div class="flex gap-1.5">
                      <select id="lk-add-layer-type" class="flex-1 h-7 bg-[#141411] border border-[#34332D] rounded-full px-2.5 text-[11px] text-[#F2F0E9]">
                        ${LAYER_TEMPLATES.map((t) => `<option value="${t.type}">${escapeHtml(t.label)}</option>`).join('')}
                      </select>
                      <button id="lk-add-layer-btn" class="h-7 px-3 rounded-full bg-[#E6A23A] text-[#10100E] font-semibold text-[11px] cursor-pointer">Add</button>
                    </div>
                    ${
                      mat.layers.length === 0
                        ? `<div class="text-[11px] text-[#7D7C74] py-2 text-center">Add Dirt, Rust, Scratches, or Paint layers above.</div>`
                        : `
                      <div class="space-y-1.5">
                        ${mat.layers
                          .map(
                            (layer, idx) => `
                          <div class="bg-[#23231E] border border-[#34332D] rounded-xl p-2.5 space-y-1.5">
                            <div class="flex items-center justify-between gap-1.5">
                              <label class="flex items-center gap-1.5 min-w-0 cursor-pointer">
                                <input data-layer-en="${escapeHtml(layer.id)}" type="checkbox" ${layer.enabled ? 'checked' : ''} class="accent-[#E6A23A]" />
                                <span class="text-[11px] font-medium text-[#F2F0E9] truncate">${escapeHtml(layer.name)}</span>
                              </label>
                              <div class="flex items-center gap-1 shrink-0">
                                <button data-layer-up="${idx}" ${idx === 0 ? 'disabled' : ''} class="text-[#9B9A91] hover:text-[#F2F0E9] disabled:opacity-30 cursor-pointer">↑</button>
                                <button data-layer-dn="${idx}" ${idx === mat.layers.length - 1 ? 'disabled' : ''} class="text-[#9B9A91] hover:text-[#F2F0E9] disabled:opacity-30 cursor-pointer">↓</button>
                                <button data-layer-del="${escapeHtml(layer.id)}" class="text-[#9B9A91] hover:text-[#E05A4F] cursor-pointer">×</button>
                              </div>
                            </div>
                            <div class="flex items-center gap-2">
                              <input data-layer-col="${escapeHtml(layer.id)}" type="color" value="${escapeHtml(layer.color)}" class="ab-color" />
                              <select data-layer-blend="${escapeHtml(layer.id)}" class="flex-1 h-6 bg-[#141411] border border-[#34332D] rounded-full px-2 text-[10px] text-[#F2F0E9]">
                                ${BLEND_MODES.map((bm) => `<option value="${bm}" ${layer.blendMode === bm ? 'selected' : ''}>${bm}</option>`).join('')}
                              </select>
                              <input data-layer-op="${escapeHtml(layer.id)}" type="range" min="0" max="1" step="0.02" value="${layer.opacity}" class="ab-slider w-16" title="Opacity" />
                            </div>
                          </div>
                        `
                          )
                          .join('')}
                      </div>
                    `
                    }
                  </div>
                `
                    : ''
                }
              </div>

              <div class="pt-2.5 border-t border-[#2E2D28] grid grid-cols-2 gap-2">
                <button id="lk-open-maps" class="h-8 px-3 rounded-full bg-[#24241F] hover:bg-[#2E2E27] border border-[#36352E] hover:border-[#E6A23A] text-[11px] text-[#F2F0E9] cursor-pointer">
                  4K Texture Maps
                </button>
                <button id="lk-reset-mat" class="h-8 px-3 rounded-full bg-[#24241F] hover:bg-[#2E2E27] border border-[#36352E] text-[11px] text-[#9B9A91] hover:text-[#E05A4F] cursor-pointer">
                  Reset Look
                </button>
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;

    // Bind Look events
    body.querySelector('#lk-mat-name')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLInputElement).value.trim();
      if (!val) return;
      this.callbacks.onUpdateMaterial((r) => (r.name = val), false, true);
    });

    body.querySelector('#lk-save-preset')?.addEventListener('click', () => {
      this.callbacks.onSaveCustomPreset(mat);
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-swatch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.lkSwatch!.toUpperCase();
        this.callbacks.onUpdateMaterial((r) => (r.baseColor = hex), true, true);
      });
    });

    const colorInp = body.querySelector('#lk-base-color') as HTMLInputElement | null;
    colorInp?.addEventListener('input', () => {
      const hex = colorInp.value.toUpperCase();
      const lbl = body.querySelector('#lk-color-hex');
      if (lbl) lbl.textContent = hex;
      this.callbacks.onUpdateMaterial((r) => (r.baseColor = hex), true, false);
    });
    colorInp?.addEventListener('change', () => {
      this.callbacks.onUpdateMaterial((r) => (r.baseColor = colorInp.value.toUpperCase()), true, true);
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-finish]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.lkFinish as MaterialFinish;
        this.callbacks.onUpdateMaterial(
          (r) => {
            const patch = FINISH_PROFILES[f].apply(r);
            Object.assign(r, patch);
            if (patch.textures) r.textures = { ...r.textures, ...patch.textures };
          },
          true,
          true
        );
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-pattern]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.lkPattern as ProceduralPattern;
        this.callbacks.onUpdateMaterial(
          (r) => {
            r.textures.pattern = p;
            r.textures.noise = p === 'noise' || p === 'musgrave';
            r.textures.voronoi = p === 'voronoi' || p === 'voronoi-distance';
            if (p !== 'none' && r.textures.normalStrength < 0.25) {
              r.textures.normalStrength = 0.55;
            }
          },
          true,
          true
        );
      });
    });

    const bindSlider = (
      id: string,
      valId: string,
      fmt: (v: number) => string,
      apply: (r: MaterialRecipe, v: number) => void,
      needsTex: boolean
    ) => {
      const el = body.querySelector(`#${id}`) as HTMLInputElement | null;
      if (!el) return;
      el.addEventListener('input', () => {
        const v = parseFloat(el.value);
        const lbl = body.querySelector(`#${valId}`);
        if (lbl) lbl.textContent = fmt(v);
        this.callbacks.onUpdateMaterial((r) => apply(r, v), needsTex, false);
      });
      el.addEventListener('change', () => {
        const v = parseFloat(el.value);
        this.callbacks.onUpdateMaterial((r) => apply(r, v), needsTex, true);
      });
    };

    bindSlider('lk-metal', 'lk-metal-val', (v) => `${Math.round(v * 100)}%`, (r, v) => (r.metallic = v), true);
    bindSlider('lk-rough', 'lk-rough-val', (v) => `${Math.round(v * 100)}%`, (r, v) => (r.roughness = v), true);
    bindSlider('lk-scale', 'lk-scale-val', (v) => `${v.toFixed(1)}x`, (r, v) => (r.textures.scale = v), true);
    bindSlider('lk-emit-int', 'lk-emit-val', (v) => v.toFixed(2), (r, v) => {
      r.emissiveIntensity = v;
      r.neonGlow = v > 1.4;
    }, false);

    body.querySelector('#lk-emit-on')?.addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked;
      this.callbacks.onUpdateMaterial(
        (r) => {
          r.emissiveEnabled = on;
          if (on && r.emissiveIntensity < 0.4) r.emissiveIntensity = 1.4;
        },
        true,
        true
      );
    });

    body.querySelector('#lk-emit-color')?.addEventListener('input', (e) => {
      const hex = (e.target as HTMLInputElement).value.toUpperCase();
      this.callbacks.onUpdateMaterial((r) => (r.emissiveColor = hex), true, false);
    });

    body.querySelector('#lk-emit-pat')?.addEventListener('change', (e) => {
      const ep = (e.target as HTMLSelectElement).value as EmissionPattern;
      this.callbacks.onUpdateMaterial((r) => (r.emissionPattern = ep), true, true);
    });

    // Presets binding
    const searchEl = body.querySelector('#lk-preset-search') as HTMLInputElement | null;
    searchEl?.addEventListener('input', () => {
      this.presetSearch = searchEl.value;
      this.renderLookTab(body, state, mat, targetLabel);
      const refocused = body.querySelector('#lk-preset-search') as HTMLInputElement | null;
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(refocused.value.length, refocused.value.length);
      }
      refreshIcons(body);
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.presetCategory = btn.dataset.lkCat as PresetCategory | 'all' | 'custom';
        this.renderLookTab(body, state, mat, targetLabel);
        refreshIcons(body);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.lkPreset!;
        const found = [...state.customPresets, ...PRESET_LIBRARY].find((p) => p.id === id);
        if (found) {
          this.callbacks.onApplyPreset(found);
        }
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-lk-del-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onDeleteCustomPreset(btn.dataset.lkDelPreset!);
      });
    });

    // Advanced drawer toggle & controls
    body.querySelector('#lk-adv-toggle')?.addEventListener('click', () => {
      this.showAdvanced = !this.showAdvanced;
      this.renderLookTab(body, state, mat, targetLabel);
      refreshIcons(body);
    });

    if (this.showAdvanced) {
      bindSlider('lk-norm', 'lk-norm-val', (v) => v.toFixed(2), (r, v) => {
        r.textures.normalStrength = v;
        r.textures.bump = Math.min(1, v * 0.5);
      }, true);
      bindSlider('lk-snoise', 'lk-snoise-val', (v) => `${Math.round(v * 100)}%`, (r, v) => (r.textures.surfaceNoise = v), true);
      bindSlider('lk-opac', 'lk-opac-val', (v) => `${Math.round(v * 100)}%`, (r, v) => {
        r.opacity = v;
        r.transparent = v < 0.99 || r.transmission > 0.02;
      }, false);
      bindSlider('lk-trans', 'lk-trans-val', (v) => `${Math.round(v * 100)}%`, (r, v) => {
        r.transmission = v;
        r.transparent = v > 0.02 || r.opacity < 0.99;
      }, false);
      bindSlider('lk-coat', 'lk-coat-val', (v) => `${Math.round(v * 100)}%`, (r, v) => (r.clearcoat = v), false);
      bindSlider('lk-ior', 'lk-ior-val', (v) => v.toFixed(2), (r, v) => (r.ior = v), false);

      body.querySelector('#lk-dsided')?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.callbacks.onUpdateMaterial((r) => (r.doubleSided = checked), false, true);
      });
      body.querySelector('#lk-flat')?.addEventListener('change', (e) => {
        const checked = (e.target as HTMLInputElement).checked;
        this.callbacks.onUpdateMaterial((r) => (r.flatShading = checked), false, true);
      });

      body.querySelector('#lk-layers-toggle')?.addEventListener('click', () => {
        this.showLayerStack = !this.showLayerStack;
        this.renderLookTab(body, state, mat, targetLabel);
        refreshIcons(body);
      });

      body.querySelector('#lk-add-layer-btn')?.addEventListener('click', () => {
        const sel = body.querySelector('#lk-add-layer-type') as HTMLSelectElement | null;
        if (!sel) return;
        const layer = createLayer(sel.value as LayerType);
        this.callbacks.onUpdateMaterial((r) => r.layers.push(layer), true, true);
      });

      body.querySelectorAll<HTMLInputElement>('[data-layer-en]').forEach((inp) => {
        inp.addEventListener('change', () => {
          const id = inp.dataset.layerEn!;
          this.callbacks.onUpdateMaterial((r) => {
            const l = r.layers.find((x) => x.id === id);
            if (l) l.enabled = inp.checked;
          }, true, true);
        });
      });

      body.querySelectorAll<HTMLButtonElement>('[data-layer-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.layerDel!;
          this.callbacks.onUpdateMaterial((r) => {
            r.layers = r.layers.filter((x) => x.id !== id);
          }, true, true);
        });
      });

      body.querySelectorAll<HTMLButtonElement>('[data-layer-up]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.layerUp);
          this.callbacks.onUpdateMaterial((r) => {
            if (idx > 0) {
              const tmp = r.layers[idx - 1];
              r.layers[idx - 1] = r.layers[idx];
              r.layers[idx] = tmp;
            }
          }, true, true);
        });
      });

      body.querySelectorAll<HTMLButtonElement>('[data-layer-dn]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.layerDn);
          this.callbacks.onUpdateMaterial((r) => {
            if (idx < r.layers.length - 1) {
              const tmp = r.layers[idx + 1];
              r.layers[idx + 1] = r.layers[idx];
              r.layers[idx] = tmp;
            }
          }, true, true);
        });
      });

      body.querySelectorAll<HTMLInputElement>('[data-layer-col]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const id = inp.dataset.layerCol!;
          this.callbacks.onUpdateMaterial((r) => {
            const l = r.layers.find((x) => x.id === id);
            if (l) l.color = inp.value.toUpperCase();
          }, true, false);
        });
      });

      body.querySelectorAll<HTMLSelectElement>('[data-layer-blend]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const id = sel.dataset.layerBlend!;
          this.callbacks.onUpdateMaterial((r) => {
            const l = r.layers.find((x) => x.id === id);
            if (l) l.blendMode = sel.value as BlendMode;
          }, true, true);
        });
      });

      body.querySelectorAll<HTMLInputElement>('[data-layer-op]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const id = inp.dataset.layerOp!;
          this.callbacks.onUpdateMaterial((r) => {
            const l = r.layers.find((x) => x.id === id);
            if (l) l.opacity = parseFloat(inp.value);
          }, true, false);
        });
      });

      body.querySelector('#lk-open-maps')?.addEventListener('click', this.callbacks.onOpenTextureMaps);
      body.querySelector('#lk-reset-mat')?.addEventListener('click', this.callbacks.onResetMaterial);
    }
  }

  private renderAreasTab(body: HTMLElement, state: AppState): void {
    const matMap = new Map<string, MaterialRecipe>();
    for (const m of state.materials) matMap.set(m.id, m);
    const inSelect = state.selectMode !== 'off';
    const multiSet = new Set(state.selectedZoneIds);

    const ga = state.analyzerOptions;
    const analysis = state.lastGeometryAnalysis;
    const normalPct = Math.round(ga.normalWeight * 100);

    body.innerHTML = `
      <div class="px-4 pb-5 pt-1 space-y-4 text-xs">
        <!-- Mesh Geometry Analyzer Card (90-Degree Angle Detection + Normal Vector Clustering) -->
        <div class="bg-[#1F1E19] border ${state.splitStrategy === 'geometry-analyzer' ? 'border-[#E6A23A]/70' : 'border-[#3C382B]'} rounded-2xl p-3.5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <i data-lucide="compass" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
              <span class="text-xs font-semibold text-[#F2F0E9]">Mesh Geometry Analyzer</span>
            </div>
            <span class="text-[10px] font-mono-num text-[#9B9A91]">90° · Normals</span>
          </div>
          <p class="text-[11px] text-[#9B9A91] leading-relaxed">
            Detects ~90° dihedral angles and clusters normal vectors to auto-segment GLB models into logical components (blades, handles, guards) for independent styling.
          </p>

          <!-- Angle Threshold Slider + Quick Presets -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-[#C8C6BC]">Crease Angle</span>
              <div class="flex items-center gap-1">
                ${[60, 75, 90]
                  .map((deg) => {
                    const match = Math.abs(ga.angleThresholdDeg - deg) <= 3;
                    return `<button data-ga-angle="${deg}" class="h-5 px-2 rounded-full border text-[10px] font-mono-num cursor-pointer transition-colors ${
                      match
                        ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                        : 'bg-[#141411] border-[#31302A] text-[#9B9A91] hover:text-[#F2F0E9]'
                    }">${deg}°</button>`;
                  })
                  .join('')}
                <span id="ga-angle-val" class="font-mono-num text-[#F2F0E9] ml-1 w-7 text-right">${ga.angleThresholdDeg}°</span>
              </div>
            </div>
            <input id="ga-angle" type="range" min="45" max="105" step="1" value="${ga.angleThresholdDeg}" class="ab-slider" />
          </div>

          <!-- Normal Vector Clustering Weight -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-[#C8C6BC]">Normal Vector Clustering</span>
              <span id="ga-normal-val" class="font-mono-num text-[#E6A23A] font-medium">${normalPct}%</span>
            </div>
            <input id="ga-normal" type="range" min="0" max="100" step="5" value="${normalPct}" class="ab-slider" />
          </div>

          <!-- Target Component Count -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#C8C6BC] font-medium">Components</span>
              <span class="text-[#8F8D84]">Auto-runs on GLB import</span>
            </div>
            <div class="grid grid-cols-6 gap-1">
              ${[0, 2, 3, 4, 5, 6]
                .map((cnt) => {
                  const active = ga.targetComponents === cnt;
                  return `<button data-ga-count="${cnt}" class="h-6 rounded-full border text-[10px] font-mono-num cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#E6A23A]/20 border-[#E6A23A] text-[#E6A23A] font-semibold'
                      : 'bg-[#141411] border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9]'
                  }">${cnt === 0 ? 'Auto' : cnt}</button>`;
                })
                .join('')}
            </div>
          </div>

          <!-- Concave Seam + 3D Crease Overlay Toggles -->
          <div class="grid grid-cols-2 gap-1.5">
            <button id="ga-concave-toggle" class="h-7 rounded-full border text-[10px] px-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              ga.detectConcaveSeams
                ? 'bg-[#25241D] border-[#4EA8DE] text-[#E5E3DA] font-medium'
                : 'bg-[#141411] border-[#2E2D28] text-[#8F8D84] hover:text-[#F2F0E9]'
            }">
              <span>Concave Seams</span>
              <span class="font-mono-num text-[9px] ${ga.detectConcaveSeams ? 'text-[#4EA8DE]' : 'text-[#6F6E66]'}">${ga.detectConcaveSeams ? 'ON' : 'OFF'}</span>
            </button>
            <button id="ga-crease-toggle" class="h-7 rounded-full border text-[10px] px-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              ga.showCreaseOverlay
                ? 'bg-[#2C271B] border-[#E6A23A] text-[#F5C16C] font-medium'
                : 'bg-[#141411] border-[#2E2D28] text-[#8F8D84] hover:text-[#F2F0E9]'
            }">
              <i data-lucide="scan-line" class="w-3 h-3"></i>
              <span>${ga.showCreaseOverlay ? 'Hide Creases' : 'Show Creases'}</span>
            </button>
          </div>

          <button id="ga-run-cta" class="w-full h-9 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
            <i data-lucide="cpu" class="w-3.5 h-3.5"></i>
            <span>Analyze &amp; Segment Model</span>
          </button>

          ${
            analysis
              ? `
            <div class="pt-2.5 border-t border-[#323026] space-y-2">
              <div class="grid grid-cols-3 gap-1.5 text-center">
                <div class="bg-[#151512] border border-[#2B2A24] rounded-xl py-1.5 px-1">
                  <div class="font-mono-num text-[11px] font-semibold text-[#F5C16C]">${analysis.sharpCreaseCount.toLocaleString()}</div>
                  <div class="text-[9px] text-[#8F8D84]">${analysis.angleThresholdDeg}° Creases</div>
                </div>
                <div class="bg-[#151512] border border-[#2B2A24] rounded-xl py-1.5 px-1">
                  <div class="font-mono-num text-[11px] font-semibold text-[#4EA8DE]">${analysis.concaveSeamCount.toLocaleString()}</div>
                  <div class="text-[9px] text-[#8F8D84]">Concave Seams</div>
                </div>
                <div class="bg-[#151512] border border-[#2B2A24] rounded-xl py-1.5 px-1">
                  <div class="font-mono-num text-[11px] font-semibold text-[#F2F0E9]">${analysis.normalClustersCount}</div>
                  <div class="text-[9px] text-[#8F8D84]">Normal Clusters</div>
                </div>
              </div>
              ${
                analysis.components.length > 0
                  ? `
                <div class="flex flex-wrap gap-1">
                  ${analysis.components
                    .map((comp) => {
                      const isSel = state.activeZoneId === comp.zoneId;
                      return `
                        <button data-ga-pick-zone="${escapeHtml(comp.zoneId)}" title="Select ${escapeHtml(comp.name)} (${comp.normalProfile}) for independent material styling" class="h-6 px-2.5 rounded-full border text-[10px] cursor-pointer transition-colors flex items-center gap-1 ${
                          isSel
                            ? 'bg-[#2C271B] border-[#E6A23A] text-[#F2F0E9] font-medium'
                            : 'bg-[#151512] border-[#2E2D28] text-[#C8C6BC] hover:border-[#4D4B42] hover:text-[#F2F0E9]'
                        }">
                          <span>${escapeHtml(comp.name)}</span>
                          <span class="font-mono-num text-[9px] text-[#8F8D84]">${comp.areaPct}%</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              `
                  : ''
              }
            </div>
          `
              : ''
          }
        </div>

        <!-- Manual Mesh & Face Multi-Selector Card -->
        <div class="bg-[#1D1D19] border border-[#323029] rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-[#F2F0E9]">Mesh &amp; Face Selector</span>
            <span class="text-[10px] text-[#9B9A91]">Pastel Select Mode</span>
          </div>
          <p class="text-[11px] text-[#9B9A91] leading-relaxed">
            Pick multiple parts or paint individual faces directly on the 3D model in soft pastel colours, then merge or assign via the drop box.
          </p>
          <div class="grid grid-cols-3 gap-1.5">
            <button data-ar-selmode="mesh" class="h-8 rounded-full text-[11px] border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              state.selectMode === 'mesh'
                ? 'bg-[#F7B2BD] border-[#F7B2BD] text-[#10100E] font-semibold'
                : 'bg-[#171714] border-[#2E2D28] text-[#D8D6CC] hover:text-[#F2F0E9]'
            }">
              <span>Mesh</span>
            </button>
            <button data-ar-selmode="face" class="h-8 rounded-full text-[11px] border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              state.selectMode === 'face'
                ? 'bg-[#A8D8EA] border-[#A8D8EA] text-[#10100E] font-semibold'
                : 'bg-[#171714] border-[#2E2D28] text-[#D8D6CC] hover:text-[#F2F0E9]'
            }">
              <span>Face</span>
            </button>
            <button id="ar-fisheye-btn" class="h-8 rounded-full text-[11px] border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              state.fisheyeEnabled
                ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                : 'bg-[#171714] border-[#2E2D28] text-[#D8D6CC] hover:text-[#F2F0E9]'
            }">
              <i data-lucide="scan-eye" class="w-3.5 h-3.5"></i>
              <span>Fisheye</span>
            </button>
          </div>
        </div>

        <!-- AI Smart Split Hero Card -->
        <div class="bg-[#1F1E19] border border-[#3C382B] rounded-2xl p-3.5 space-y-3">
          <div class="space-y-1">
            <div class="text-xs font-semibold text-[#F2F0E9]">AI 360° Smart Split</div>
            <p class="text-[11px] text-[#9B9A91] leading-relaxed">
              Packs Front, Back, Right, Left, Top &amp; Back-3/4 into 1 single sheet ($0 extra calls) with occlusion-checked labels &amp; 3D symmetry.
            </p>
          </div>

          <!-- Engine Pill Toggle: Gemini 6-View 360° (Built-in Free) vs FLUX 4-View Mask -->
          <div class="grid grid-cols-2 gap-1 bg-[#131310] border border-[#2C2B26] rounded-full p-1">
            <button data-ai-eng="gemini" class="h-7 rounded-full text-[11px] transition-colors cursor-pointer ${
              this.aiSplitProvider === 'gemini'
                ? 'bg-[#262520] text-[#F2F0E9] font-medium border border-[#3E3C34]'
                : 'text-[#8F8D84] hover:text-[#F2F0E9]'
            }">Gemini 6-View</button>
            <button data-ai-eng="flux" class="h-7 rounded-full text-[11px] transition-colors cursor-pointer ${
              this.aiSplitProvider === 'flux'
                ? 'bg-[#262520] text-[#F2F0E9] font-medium border border-[#3E3C34]'
                : 'text-[#8F8D84] hover:text-[#F2F0E9]'
            }">FLUX 4-View</button>
          </div>

          <!-- Optional Guided Part Names Hint -->
          <div class="space-y-1.5">
            <input id="ar-part-hint" type="text" value="${escapeHtml(this.aiPartHint)}" placeholder="Optional parts hint: e.g. axe head, collar, handle" class="w-full h-8 bg-[#141411] border border-[#302F2A] focus:border-[#E6A23A] rounded-full px-3 text-[11px] text-[#F2F0E9] placeholder-[#6F6E66]" />
            <div class="flex flex-wrap gap-1">
              ${[
                { label: 'Auto', val: '' },
                { label: 'Blade + Handle', val: 'blade head, collar, handle, pommel' },
                { label: 'Helmet + Visor', val: 'helmet shell, visor, chin guard, trim' },
                { label: 'Top + Body + Base', val: 'top cap, main body, accent trim, base' },
              ]
                .map(
                  (h) => `
                <button data-ai-hint="${escapeHtml(h.val)}" class="h-6 px-2.5 rounded-full text-[10px] border transition-colors cursor-pointer ${
                  this.aiPartHint === h.val
                    ? 'bg-[#E6A23A]/20 border-[#E6A23A] text-[#E6A23A]'
                    : 'bg-[#171714] border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">${h.label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <!-- Mirror Symmetry Lock Pills -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#C8C6BC] font-medium">Mirror Symmetry</span>
              <span class="text-[#8F8D84]">Commits per-triangle 3D</span>
            </div>
            <div class="flex flex-wrap gap-1">
              ${(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'z', label: 'Front↔Back' },
                  { id: 'x', label: 'Left↔Right' },
                  { id: 'both', label: 'Both' },
                  { id: 'none', label: 'Off' },
                ] as { id: SymmetryMode; label: string }[]
              )
                .map(
                  (sym) => `
                <button data-ai-sym="${sym.id}" class="h-6 px-2.5 rounded-full text-[10px] border transition-colors cursor-pointer ${
                  this.aiSymmetryMode === sym.id
                    ? 'bg-[#E6A23A]/20 border-[#E6A23A] text-[#E6A23A] font-medium'
                    : 'bg-[#171714] border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">${sym.label}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <p class="text-[10px] text-[#8F8D84] leading-snug">
            ${
              this.aiSplitProvider === 'gemini'
                ? 'Built-in 6-view 360° sheet (Front, Back, Left, Right, Top, Back-3/4) + per-triangle 3D mirror sync.'
                : this.fluxConfigured
                  ? 'Sends a 2×2 Front/Back/Right/Left sheet in 1 single FLUX call and votes across all visible angles.'
                  : 'FLUX 4-View sends Front/Back/Right/Left in 1 call (requires BFL_API_KEY in Secrets).'
            }
          </p>

          <button id="ar-ai-split-cta" class="w-full h-9 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
            <span>${this.aiSplitProvider === 'flux' ? 'Split with FLUX 4-View' : 'Run 360° 6-View AI Split'}</span>
          </button>

          <!-- Free Local 3D Mirror Workaround (Zero API Calls!) -->
          <div class="pt-2 border-t border-[#323026] space-y-1.5">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#C8C6BC] font-medium">Free 3D Mirror Fix</span>
              <span class="text-[#8F8D84]">Instant · 0 AI calls</span>
            </div>
            <div class="grid grid-cols-3 gap-1">
              <button data-ar-mirror="camera-to-back" title="Copy the side currently facing your camera directly onto the opposite back side in 3D" class="h-7 rounded-full bg-[#171714] hover:bg-[#262520] border border-[#2E2D28] hover:border-[#E6A23A] text-[10px] text-[#E5E3DA] cursor-pointer transition-colors">
                View → Back
              </button>
              <button data-ar-mirror="front-to-back" title="Mirror +Z front part assignments onto -Z back side per triangle" class="h-7 rounded-full bg-[#171714] hover:bg-[#262520] border border-[#2E2D28] hover:border-[#E6A23A] text-[10px] text-[#E5E3DA] cursor-pointer transition-colors">
                Front → Back
              </button>
              <button data-ar-mirror="right-to-left" title="Mirror +X right part assignments onto -X left side per triangle" class="h-7 rounded-full bg-[#171714] hover:bg-[#262520] border border-[#2E2D28] hover:border-[#E6A23A] text-[10px] text-[#E5E3DA] cursor-pointer transition-colors">
                Right → Left
              </button>
            </div>
          </div>
        </div>

        <!-- Local Geometric Methods -->
        <div class="space-y-1.5">
          <div class="text-[11px] font-medium text-[#C8C6BC]">Local Geometry Splitters</div>
          <div class="flex flex-wrap gap-1.5">
            ${SPLIT_STRATEGIES.filter((st) => st.id !== 'ai-semantic')
              .map((st) => {
                const active = state.splitStrategy === st.id;
                return `
                  <button data-split-strat="${st.id}" title="${escapeHtml(st.shortDesc)}" class="h-8 px-3 rounded-full border text-[11px] transition-all cursor-pointer ${
                    active
                      ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                      : 'bg-[#1F1F1B] border-[#31302A] text-[#C8C6BC] hover:text-[#F2F0E9] hover:border-[#4D4B42]'
                  }">${escapeHtml(st.label)}</button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- Contextual Sliders -->
        ${
          state.splitStrategy !== 'parts' &&
          state.splitStrategy !== 'ai-semantic' &&
          state.splitStrategy !== 'geometry-analyzer'
            ? `
          <div class="bg-[#1D1D19] border border-[#2E2D28] rounded-2xl p-3.5 space-y-3">
            <div class="space-y-1">
              <div class="flex justify-between text-[11px]">
                <span class="text-[#9B9A91]">Target Areas</span>
                <span id="ar-count-val" class="font-mono-num text-[#E6A23A] font-medium">${state.targetZoneCount} areas</span>
              </div>
              <input id="ar-count" type="range" min="2" max="8" step="1" value="${state.targetZoneCount}" class="ab-slider" />
            </div>

            ${
              state.splitStrategy === 'surfaces'
                ? `
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-[#9B9A91]">Edge Sharpness</span>
                  <div class="flex items-center gap-1">
                    ${[45, 75, 90]
                      .map((deg) => {
                        const isMatch = Math.abs(state.surfaceAngleDeg - deg) <= 2;
                        return `<button data-angle-preset="${deg}" class="h-5 px-2 rounded-full border text-[10px] font-mono-num cursor-pointer transition-colors ${
                          isMatch
                            ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                            : 'bg-[#171714] border-[#31302A] text-[#9B9A91] hover:text-[#F2F0E9] hover:border-[#4D4B42]'
                        }">${deg}°</button>`;
                      })
                      .join('')}
                    <span id="ar-angle-val" class="font-mono-num text-[#F2F0E9] ml-1 w-7 text-right">${state.surfaceAngleDeg}°</span>
                  </div>
                </div>
                <input id="ar-angle" type="range" min="15" max="100" step="1" value="${state.surfaceAngleDeg}" class="ab-slider" />
                <div class="text-[10px] text-[#8F8D84]">Concave part seams cut early · 85–90° keeps curved blades fused.</div>
              </div>
            `
                : ''
            }
          </div>
        `
            : ''
        }

        <!-- Interactive 3D Plane Slicer (Zero AI Calls) -->
        <div class="bg-[#1D1D19] border ${this.slicePlaneEnabled ? 'border-[#E6A23A]/70' : 'border-[#2E2D28]'} rounded-2xl p-3 space-y-2.5 transition-colors">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[11px] font-medium text-[#F2F0E9] flex items-center gap-1.5">
                <i data-lucide="scissors" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
                <span>3D Plane Slicer</span>
              </div>
              <div class="text-[10px] text-[#8F8D84] truncate">Straight 90° cut at neck, collar, or edge</div>
            </div>
            <button id="ar-slice-toggle" class="h-7 px-3 rounded-full border text-[10px] font-medium shrink-0 cursor-pointer transition-colors ${
              this.slicePlaneEnabled
                ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                : 'bg-[#171714] border-[#34332D] text-[#E5E3DA] hover:border-[#E6A23A]'
            }">
              ${this.slicePlaneEnabled ? 'Hide Plane' : 'Show Plane'}
            </button>
          </div>

          ${
            this.slicePlaneEnabled
              ? `
            <div class="pt-2 border-t border-[#2E2D28] space-y-2.5">
              <div class="grid grid-cols-3 gap-1">
                ${(
                  [
                    { id: 'y', label: 'Y Horiz' },
                    { id: 'x', label: 'X Vert' },
                    { id: 'z', label: 'Z Depth' },
                  ] as const
                )
                  .map(
                    (ax) => `
                  <button data-slice-axis="${ax.id}" class="h-7 rounded-full border text-[10px] cursor-pointer transition-colors ${
                    this.sliceAxis === ax.id
                      ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                      : 'bg-[#171714] border-[#2E2D28] text-[#C8C6BC] hover:text-[#F2F0E9]'
                  }">${ax.label}</button>
                `
                  )
                  .join('')}
              </div>

              <div class="grid grid-cols-2 gap-1">
                <button data-slice-scope="active" class="h-7 rounded-full border text-[10px] cursor-pointer transition-colors truncate px-2 ${
                  this.sliceScope === 'active'
                    ? 'bg-[#2C271B] border-[#E6A23A] text-[#F2F0E9] font-medium'
                    : 'bg-[#171714] border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">Active Part</button>
                <button data-slice-scope="all" class="h-7 rounded-full border text-[10px] cursor-pointer transition-colors ${
                  this.sliceScope === 'all'
                    ? 'bg-[#2C271B] border-[#E6A23A] text-[#F2F0E9] font-medium'
                    : 'bg-[#171714] border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">Whole Model</button>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between text-[10px]">
                  <span class="text-[#9B9A91]">Cut Position</span>
                  <span id="ar-slice-pos-val" class="font-mono-num text-[#E6A23A] font-medium">${Math.round(this.slicePos * 100)}%</span>
                </div>
                <input id="ar-slice-pos" type="range" min="5" max="95" step="1" value="${Math.round(this.slicePos * 100)}" class="ab-slider" />
              </div>

              <button id="ar-slice-commit" class="w-full h-8 rounded-full bg-[#E6A23A] hover:bg-[#F0B352] text-[#10100E] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                <i data-lucide="scissors" class="w-3.5 h-3.5"></i>
                <span>Slice Here</span>
              </button>
            </div>
          `
              : ''
          }
        </div>

        <!-- Area Guide Toggle -->
        <label class="flex items-center justify-between bg-[#1D1D19] border border-[#2E2D28] rounded-2xl px-3.5 py-2.5 cursor-pointer">
          <div>
            <div class="text-[11px] font-medium text-[#F2F0E9]">Area Colour Guide</div>
            <div class="text-[10px] text-[#9B9A91]">Highlight split regions clearly on the model</div>
          </div>
          <input id="ar-show-guide" type="checkbox" ${state.showZoneColors ? 'checked' : ''} class="accent-[#E6A23A]" />
        </label>

        <!-- Active Areas List -->
        <div class="space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-medium text-[#C8C6BC]">Model Areas (${state.zones.length})</span>
            <button id="ar-match-all" class="text-[11px] text-[#E6A23A] hover:underline cursor-pointer">Sync Unlocked</button>
          </div>

          <div class="space-y-1.5">
            ${state.zones
              .map((z, idx) => {
                const isSelected = inSelect ? multiSet.has(z.id) : state.activeZoneId === z.id;
                const mat = matMap.get(z.materialId);
                const dotColor = inSelect
                  ? getPastelColorForIndex(idx)
                  : state.showZoneColors
                    ? z.guideColor
                    : mat?.baseColor || '#888888';
                const orbClass = inSelect || state.showZoneColors
                  ? 'ab-orb-satin'
                  : `ab-orb-${mat?.finish || 'satin'}`;
                return `
                  <div class="px-2.5 py-2 rounded-2xl border flex items-center gap-2.5 transition-all ${
                    isSelected
                      ? inSelect
                        ? 'bg-[#282224] border-[#F7B2BD]'
                        : 'bg-[#26231A] border-[#E6A23A] ab-active-glow'
                      : 'bg-[#1F1F1B] border-[#2F2E29] hover:border-[#4A4840]'
                  }">
                    <button data-ar-select="${escapeHtml(z.id)}" class="w-6 h-6 ab-swatch-orb ${orbClass} shrink-0 cursor-pointer flex items-center justify-center" style="background:${escapeHtml(dotColor)}" title="${inSelect ? 'Toggle multi-select' : 'Select Area'}">
                      ${inSelect && isSelected ? '<span class="w-2 h-2 rounded-full bg-[#10100E]"></span>' : ''}
                    </button>
                    <div class="flex-1 min-w-0">
                      <input data-ar-rename="${escapeHtml(z.id)}" type="text" value="${escapeHtml(z.name)}" class="w-full bg-transparent text-xs font-medium text-[#F2F0E9] focus:outline-none truncate" />
                      <div class="text-[10px] text-[#9B9A91] truncate">${escapeHtml(mat?.name || 'Material')} · ${z.percentArea}%</div>
                    </div>
                    <button data-ar-split-one="${escapeHtml(z.id)}" title="Split this single area into 2 parts (local 3D)" class="h-7 w-7 rounded-full border border-[#34332D] bg-[#181815] text-[#7D7C74] hover:text-[#E6A23A] hover:border-[#E6A23A] flex items-center justify-center shrink-0 cursor-pointer">
                      <i data-lucide="scissors" class="w-3.5 h-3.5"></i>
                    </button>
                    <button data-ar-lock="${escapeHtml(z.id)}" title="${z.locked ? 'Locked (protected from Variations)' : 'Unlocked (included in Variations)'}" class="h-7 w-7 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                      z.locked
                        ? 'bg-[#E6A23A]/15 border-[#E6A23A] text-[#E6A23A]'
                        : 'bg-[#181815] border-[#34332D] text-[#7D7C74] hover:text-[#F2F0E9]'
                    }">
                      <i data-lucide="${z.locked ? 'lock' : 'unlock'}" class="w-3.5 h-3.5"></i>
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        ${
          this.callbacks.hasOriginalMaterials()
            ? `
          <button id="ar-restore-orig" class="w-full h-8 rounded-full bg-[#1F1F1B] hover:bg-[#2A2A24] border border-[#34332D] text-[11px] text-[#9B9A91] hover:text-[#F2F0E9] cursor-pointer">
            Restore Original Uploaded Materials
          </button>
        `
            : ''
        }
      </div>
    `;

    const gaAngleEl = body.querySelector('#ga-angle') as HTMLInputElement | null;
    gaAngleEl?.addEventListener('input', () => {
      const val = Number(gaAngleEl.value);
      const lbl = body.querySelector('#ga-angle-val');
      if (lbl) lbl.textContent = `${val}°`;
    });
    gaAngleEl?.addEventListener('change', () => {
      this.callbacks.onRunGeometryAnalyzer({ angleThresholdDeg: Number(gaAngleEl.value) });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ga-angle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deg = Number(btn.dataset.gaAngle);
        if (!Number.isNaN(deg)) {
          this.callbacks.onRunGeometryAnalyzer({ angleThresholdDeg: deg });
        }
      });
    });

    const gaNormalEl = body.querySelector('#ga-normal') as HTMLInputElement | null;
    gaNormalEl?.addEventListener('input', () => {
      const val = Number(gaNormalEl.value);
      const lbl = body.querySelector('#ga-normal-val');
      if (lbl) lbl.textContent = `${val}%`;
    });
    gaNormalEl?.addEventListener('change', () => {
      this.callbacks.onRunGeometryAnalyzer({ normalWeight: Number(gaNormalEl.value) / 100 });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ga-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cnt = Number(btn.dataset.gaCount);
        if (!Number.isNaN(cnt)) {
          this.callbacks.onRunGeometryAnalyzer({ targetComponents: cnt });
        }
      });
    });

    body.querySelector('#ga-concave-toggle')?.addEventListener('click', () => {
      this.callbacks.onRunGeometryAnalyzer({
        detectConcaveSeams: !state.analyzerOptions.detectConcaveSeams,
      });
    });

    body.querySelector('#ga-crease-toggle')?.addEventListener('click', () => {
      this.callbacks.onToggleCreaseOverlay();
    });

    body.querySelector('#ga-run-cta')?.addEventListener('click', () => {
      this.callbacks.onRunGeometryAnalyzer({});
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ga-pick-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const zid = btn.dataset.gaPickZone;
        if (zid) this.callbacks.onSelectZone(zid);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ai-eng]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.aiSplitProvider = btn.dataset.aiEng as AISplitProvider;
        this.renderAreasTab(body, state);
        refreshIcons(body);
      });
    });

    const hintInput = body.querySelector('#ar-part-hint') as HTMLInputElement | null;
    hintInput?.addEventListener('input', () => {
      this.aiPartHint = hintInput.value;
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ai-hint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.aiPartHint = btn.dataset.aiHint || '';
        this.renderAreasTab(body, state);
        refreshIcons(body);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ai-sym]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.aiSymmetryMode = (btn.dataset.aiSym as SymmetryMode) || 'auto';
        this.renderAreasTab(body, state);
        refreshIcons(body);
      });
    });

    body.querySelector('#ar-ai-split-cta')?.addEventListener('click', () => {
      this.callbacks.onRunAISplit(
        this.aiSplitProvider,
        this.aiPartHint.trim(),
        this.aiSymmetryMode
      );
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ar-mirror]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.arMirror as 'camera-to-back' | 'front-to-back' | 'right-to-left';
        this.callbacks.onMirrorZones(mode);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-split-strat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const strat = btn.dataset.splitStrat as SplitStrategy;
        this.callbacks.onRunSplit(strat, state.targetZoneCount, state.surfaceAngleDeg);
      });
    });

    const countEl = body.querySelector('#ar-count') as HTMLInputElement | null;
    countEl?.addEventListener('input', () => {
      const val = Number(countEl.value);
      const lbl = body.querySelector('#ar-count-val');
      if (lbl) lbl.textContent = `${val} areas`;
    });
    countEl?.addEventListener('change', () => {
      this.callbacks.onRunSplit(state.splitStrategy, Number(countEl.value), state.surfaceAngleDeg);
    });

    const angleEl = body.querySelector('#ar-angle') as HTMLInputElement | null;
    angleEl?.addEventListener('input', () => {
      const val = Number(angleEl.value);
      const lbl = body.querySelector('#ar-angle-val');
      if (lbl) lbl.textContent = `${val}°`;
    });
    angleEl?.addEventListener('change', () => {
      this.callbacks.onRunSplit(state.splitStrategy, state.targetZoneCount, Number(angleEl.value));
    });

    body.querySelectorAll<HTMLButtonElement>('[data-angle-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deg = Number(btn.dataset.anglePreset);
        if (!Number.isNaN(deg)) {
          this.callbacks.onRunSplit(state.splitStrategy, state.targetZoneCount, deg);
        }
      });
    });

    body.querySelector('#ar-slice-toggle')?.addEventListener('click', () => {
      this.slicePlaneEnabled = !this.slicePlaneEnabled;
      this.callbacks.onPreviewSlicePlane(
        this.slicePlaneEnabled
          ? { visible: true, axis: this.sliceAxis, normalizedPos: this.slicePos }
          : null
      );
      this.renderAreasTab(body, state);
      refreshIcons(body);
    });

    body.querySelectorAll<HTMLButtonElement>('[data-slice-axis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sliceAxis = (btn.dataset.sliceAxis as 'x' | 'y' | 'z') || 'y';
        if (this.slicePlaneEnabled) {
          this.callbacks.onPreviewSlicePlane({
            visible: true,
            axis: this.sliceAxis,
            normalizedPos: this.slicePos,
          });
        }
        this.renderAreasTab(body, state);
        refreshIcons(body);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-slice-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sliceScope = (btn.dataset.sliceScope as 'active' | 'all') || 'active';
        this.renderAreasTab(body, state);
        refreshIcons(body);
      });
    });

    const slicePosEl = body.querySelector('#ar-slice-pos') as HTMLInputElement | null;
    slicePosEl?.addEventListener('input', () => {
      const pct = Number(slicePosEl.value);
      this.slicePos = pct / 100;
      const lbl = body.querySelector('#ar-slice-pos-val');
      if (lbl) lbl.textContent = `${pct}%`;
      if (this.slicePlaneEnabled) {
        this.callbacks.onPreviewSlicePlane({
          visible: true,
          axis: this.sliceAxis,
          normalizedPos: this.slicePos,
        });
      }
    });

    body.querySelector('#ar-slice-commit')?.addEventListener('click', () => {
      this.slicePlaneEnabled = false;
      this.callbacks.onCommitSlicePlane(this.sliceAxis, this.slicePos, this.sliceScope);
    });

    body.querySelector('#ar-show-guide')?.addEventListener('change', () => {
      this.callbacks.onToggleZoneColors();
    });

    body.querySelector('#ar-match-all')?.addEventListener('click', () => {
      this.callbacks.onApplyLookToAllZones();
      showToast('Applied current look to all unlocked areas.', 'success', 1800);
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ar-selmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.arSelmode as SelectMode;
        this.callbacks.onSetSelectMode(state.selectMode === target ? 'off' : target);
      });
    });

    body.querySelector('#ar-fisheye-btn')?.addEventListener('click', () => {
      this.callbacks.onToggleFisheye();
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ar-select]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        this.callbacks.onSelectZone(btn.dataset.arSelect!, e.shiftKey || e.ctrlKey || e.metaKey);
      });
    });

    body.querySelectorAll<HTMLInputElement>('[data-ar-rename]').forEach((inp) => {
      inp.addEventListener('focus', () => {
        this.callbacks.onSelectZone(inp.dataset.arRename!);
      });
      inp.addEventListener('change', () => {
        const val = inp.value.trim();
        if (val) this.callbacks.onRenameZone(inp.dataset.arRename!, val);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ar-split-one]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSplitSingleZone(btn.dataset.arSplitOne!);
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-ar-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onToggleZoneLock(btn.dataset.arLock!);
      });
    });

    body.querySelector('#ar-restore-orig')?.addEventListener('click', () => {
      this.callbacks.onRestoreOriginalMaterials();
    });
  }
}
