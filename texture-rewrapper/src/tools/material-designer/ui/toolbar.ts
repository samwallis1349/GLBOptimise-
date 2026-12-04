import type { AppState } from '../state.ts';
import type { FacePickMode, GridStyle, SampleModelId, SelectMode } from '../types.ts';
import { SAMPLE_MODELS } from '../core/default-model.ts';
import { getPastelColorForIndex } from '../core/zone-splitter.ts';
import { escapeHtml, refreshIcons } from './dom.ts';

export interface TopBarCallbacks {
  onImportModel: () => void;
  onSelectStepTab: (tab: 'areas' | 'look' | 'variations') => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenProjects: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
}

export interface ViewportBarCallbacks {
  onSelectSampleModel: (id: SampleModelId) => void;
  onResetCamera: () => void;
  onToggleSelectMode: () => void;
  onToggleFisheye: () => void;
  onChangeGridStyle: (style: GridStyle) => void;
  onToggleZoneColors: () => void;
  onOpenStudio: () => void;
  onToggleWireframe: () => void;
  onToggleAutoRotate: () => void;
  onQuickSnapshot: () => void;
}

export interface SelectionBarCallbacks {
  onSetSelectMode: (mode: SelectMode) => void;
  onSetFacePickMode: (mode: FacePickMode) => void;
  onToggleFisheye: () => void;
  onGrowFaces: () => void;
  onApplyFacesToZone: (targetZoneId: string) => void;
  onMeshAction: (action: 'merge' | 'select-all' | 'invert' | 'lock' | 'unlock' | 'clear') => void;
  onClearSelection: () => void;
  onExitSelectMode: () => void;
}

export interface ZoneBarCallbacks {
  onSelectZone: (zoneId: string | 'all', shiftKey?: boolean) => void;
  onToggleZoneLock: (zoneId: string) => void;
  onOpenAreasTab: () => void;
  onRunAISplit: () => void;
}

export function renderTopBar(
  container: HTMLElement,
  canUndo: boolean,
  canRedo: boolean,
  activeTab: string,
  hasUploadedModel: boolean,
  callbacks: TopBarCallbacks
): void {
  const stepPill = (id: string, num: string, label: string, active: boolean, done = false) => `
    <button data-flow-step="${id}" class="h-7 px-3 rounded-full text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#262520] text-[#F2F0E9] font-medium border border-[#3E3C34]'
        : 'text-[#8F8D84] hover:text-[#F2F0E9]'
    }">
      <span class="w-4 h-4 rounded-full text-[10px] font-mono-num flex items-center justify-center ${
        active
          ? 'bg-[#E6A23A] text-[#10100E] font-bold'
          : done
            ? 'bg-[#2A2923] text-[#E6A23A]'
            : 'bg-[#20201C] text-[#7D7C74]'
      }">${num}</span>
      <span>${label}</span>
    </button>
  `;

  container.innerHTML = `
    <div class="h-13 bg-[#141411] border-b border-[#2A2924] px-4 flex items-center justify-between gap-3 select-none">
      <!-- Brand Identity -->
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-7 h-7 rounded-full bg-[#E6A23A] flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" class="w-4 h-4 text-[#10100E]" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/>
            <path d="M12 12 4 7.5"/>
            <path d="M12 12l8-4.5"/>
            <path d="M12 12v9"/>
          </svg>
        </div>
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-sm font-semibold tracking-tight text-[#F2F0E9] whitespace-nowrap">AssetBench</span>
          <span class="text-[#45443C]">/</span>
          <span class="text-xs text-[#9B9A91] whitespace-nowrap truncate">Material Studio</span>
        </div>
      </div>

      <!-- Subtle 4-Step Pipeline Trail (Desktop) -->
      <div class="hidden xl:flex items-center gap-0.5 bg-[#11110E] border border-[#282722] rounded-full p-0.5">
        ${stepPill('import', '1', 'Import', false, hasUploadedModel)}
        ${stepPill('areas', '2', 'Split', activeTab === 'areas', false)}
        ${stepPill('look', '3', 'Recolour', activeTab === 'look' || activeTab === 'ai', false)}
        ${stepPill('variations', '4', 'Vary & GLBs', activeTab === 'variations', false)}
      </div>

      <!-- Serene Pill Actions -->
      <div class="flex items-center gap-2 shrink-0">
        <button id="tb-import" class="h-8 px-3.5 rounded-full bg-[#20201C] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-xs font-medium text-[#F2F0E9] flex items-center gap-1.5 transition-colors cursor-pointer">
          <i data-lucide="upload" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
          <span>Import 3D</span>
        </button>

        <div class="flex items-center bg-[#1C1C18] border border-[#2E2D28] rounded-full p-0.5">
          <button id="tb-undo" ${canUndo ? '' : 'disabled'} title="Undo (Ctrl+Z)" class="h-7 w-7 rounded-full hover:bg-[#2A2A24] text-[#F2F0E9] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer">
            <i data-lucide="undo-2" class="w-3.5 h-3.5"></i>
          </button>
          <button id="tb-redo" ${canRedo ? '' : 'disabled'} title="Redo (Ctrl+Y)" class="h-7 w-7 rounded-full hover:bg-[#2A2A24] text-[#F2F0E9] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer">
            <i data-lucide="redo-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>

        <button id="tb-projects" class="h-8 px-3 rounded-full bg-[#1C1C18] hover:bg-[#262621] border border-[#2E2D28] text-xs text-[#F2F0E9] flex items-center gap-1.5 transition-colors cursor-pointer">
          <i data-lucide="folder" class="w-3.5 h-3.5 text-[#9B9A91]"></i>
          <span class="hidden sm:inline">Projects</span>
        </button>

        <button id="tb-export" class="h-8 px-4 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          <span>Export</span>
        </button>

        <button id="tb-settings" title="Settings" class="h-8 w-8 rounded-full bg-[#1C1C18] hover:bg-[#262621] border border-[#2E2D28] text-[#9B9A91] hover:text-[#F2F0E9] flex items-center justify-center transition-colors cursor-pointer">
          <i data-lucide="settings" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-flow-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset.flowStep;
      if (step === 'import') callbacks.onImportModel();
      else if (step === 'areas' || step === 'look' || step === 'variations') {
        callbacks.onSelectStepTab(step);
      }
    });
  });

  container.querySelector('#tb-import')?.addEventListener('click', callbacks.onImportModel);
  container.querySelector('#tb-undo')?.addEventListener('click', callbacks.onUndo);
  container.querySelector('#tb-redo')?.addEventListener('click', callbacks.onRedo);
  container.querySelector('#tb-projects')?.addEventListener('click', callbacks.onOpenProjects);
  container.querySelector('#tb-export')?.addEventListener('click', callbacks.onOpenExport);
  container.querySelector('#tb-settings')?.addEventListener('click', callbacks.onOpenSettings);

  refreshIcons(container);
}

const GRID_CHOICES: { id: GridStyle; label: string }[] = [
  { id: 'studio', label: 'Grid: Studio' },
  { id: 'fine', label: 'Grid: Fine' },
  { id: 'polar', label: 'Grid: Polar' },
  { id: 'blueprint', label: 'Grid: Blueprint' },
  { id: 'none', label: 'Grid: Off' },
];

/**
 * Floating Viewport Capsules overlaid gracefully at the top of the edge-to-edge 3D canvas
 * (solid dark surfaces with soft elevation, Grid Choice drop box, Select Mode & Fisheye toggle).
 */
export function renderViewportTopBar(
  container: HTMLElement,
  state: AppState,
  callbacks: ViewportBarCallbacks
): void {
  const info = state.modelInfo;
  const vp = state.viewport;
  const inSelect = state.selectMode !== 'off';
  const currentGrid: GridStyle = vp.gridStyle || (vp.showGrid ? 'studio' : 'none');
  const trisLabel =
    info.triangleCount >= 1000
      ? `${(info.triangleCount / 1000).toFixed(1)}k tris`
      : `${info.triangleCount} tris`;

  container.innerHTML = `
    <div class="flex items-center justify-between gap-2 text-xs select-none pointer-events-none">
      <!-- Floating Left Capsule: Model Switcher -->
      <div class="pointer-events-auto flex items-center gap-2 bg-[#181815] border border-[#34332D] rounded-full px-3 py-1.5 ab-float-shadow min-w-0">
        ${
          info.isDefault
            ? `
          <select id="vp-sample-select" class="bg-transparent text-xs font-medium text-[#F2F0E9] focus:outline-none cursor-pointer pr-1">
            ${SAMPLE_MODELS.map(
              (s) =>
                `<option value="${s.id}" class="bg-[#181815] text-[#F2F0E9]" ${info.sampleId === s.id ? 'selected' : ''}>${escapeHtml(s.label)}</option>`
            ).join('')}
          </select>
        `
            : `
          <span class="font-medium text-[#F2F0E9] truncate max-w-[160px]" title="${escapeHtml(info.filename)}">${escapeHtml(info.filename)}</span>
        `
        }
        <span class="hidden lg:inline text-[11px] text-[#8B897F] font-mono-num whitespace-nowrap border-l border-[#34332D] pl-2">
          ${state.zones.length} ${state.zones.length === 1 ? 'area' : 'areas'} · ${trisLabel}
        </span>
      </div>

      <!-- Floating Right Capsule: Select Mode, Fisheye, Grid Drop Box & Studio Controls -->
      <div class="pointer-events-auto flex items-center gap-1 bg-[#181815] border border-[#34332D] rounded-full p-1 ab-float-shadow shrink-0">
        <button id="vp-select-mode" title="Toggle Mesh / Face Multi-Select mode (shades parts in soft pastels)" aria-pressed="${inSelect ? 'true' : 'false'}" class="h-7 px-3 rounded-full text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
          inSelect
            ? 'bg-[#F7B2BD] text-[#10100E] font-semibold'
            : 'text-[#C8C6BC] hover:bg-[#24241F] hover:text-[#F2F0E9]'
        }">
          <i data-lucide="mouse-pointer-click" class="w-3.5 h-3.5"></i>
          <span>${inSelect ? (state.selectMode === 'face' ? 'Face Select' : 'Mesh Select') : 'Select'}</span>
        </button>

        <button id="vp-fisheye" title="Toggle Fisheye Precision Loupe (2.5x optical zoom under cursor)" aria-pressed="${state.fisheyeEnabled ? 'true' : 'false'}" class="h-7 px-2.5 rounded-full text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
          state.fisheyeEnabled
            ? 'bg-[#E6A23A] text-[#10100E] font-semibold'
            : 'text-[#C8C6BC] hover:bg-[#24241F] hover:text-[#F2F0E9]'
        }">
          <i data-lucide="scan-eye" class="w-3.5 h-3.5"></i>
          <span class="hidden md:inline">Fisheye</span>
        </button>

        <span class="h-4 w-px bg-[#34332D] mx-0.5"></span>

        <!-- Grid Choice Drop Box -->
        <div class="relative flex items-center bg-[#22221D] border border-[#34332D] hover:border-[#4E4C43] rounded-full h-7 px-2 gap-1 transition-colors">
          <i data-lucide="grid-3x3" class="w-3 h-3 ${currentGrid !== 'none' ? 'text-[#E6A23A]' : 'text-[#8F8D84]'} shrink-0 pointer-events-none"></i>
          <select id="vp-grid-select" title="Choose floor grid style" class="bg-transparent text-[11px] font-medium text-[#E5E3DA] focus:outline-none cursor-pointer pr-1">
            ${GRID_CHOICES.map(
              (g) =>
                `<option value="${g.id}" class="bg-[#181815] text-[#F2F0E9]" ${currentGrid === g.id ? 'selected' : ''}>${g.label}</option>`
            ).join('')}
          </select>
        </div>

        <button id="vp-rot" title="Continuously rotate the 3D model to inspect reflections and highlights" aria-pressed="${vp.autoRotate ? 'true' : 'false'}" class="h-7 px-2.5 rounded-full text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
          vp.autoRotate
            ? 'bg-[#E6A23A] text-[#10100E] font-semibold'
            : 'text-[#C8C6BC] hover:bg-[#24241F] hover:text-[#F2F0E9]'
        }">
          <i data-lucide="rotate-3d" class="w-3.5 h-3.5"></i>
          <span class="hidden lg:inline">Auto-rotate</span>
        </button>

        <button id="vp-studio" title="Lighting, Camera & Studio Render" class="h-7 w-7 rounded-full text-[#C8C6BC] hover:bg-[#24241F] hover:text-[#F2F0E9] flex items-center justify-center transition-colors cursor-pointer">
          <i data-lucide="sun" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
        </button>

        <button id="vp-reset-cam" title="Reset Camera & Rotation" class="h-7 w-7 rounded-full text-[#9B9A91] hover:bg-[#24241F] hover:text-[#F2F0E9] flex items-center justify-center cursor-pointer">
          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
        </button>

        <button id="vp-wire" title="Toggle Wireframe" class="h-7 w-7 rounded-full flex items-center justify-center cursor-pointer ${
          vp.wireframe
            ? 'bg-[#E6A23A]/20 text-[#E6A23A]'
            : 'text-[#9B9A91] hover:bg-[#24241F] hover:text-[#F2F0E9]'
        }">
          <i data-lucide="box" class="w-3.5 h-3.5"></i>
        </button>

        <button id="vp-snap" title="Download PNG Snapshot" class="h-7 w-7 rounded-full text-[#9B9A91] hover:bg-[#24241F] hover:text-[#F2F0E9] flex items-center justify-center cursor-pointer">
          <i data-lucide="camera" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </div>
  `;

  container.querySelector('#vp-sample-select')?.addEventListener('change', (e) => {
    callbacks.onSelectSampleModel((e.target as HTMLSelectElement).value as SampleModelId);
  });
  container.querySelector('#vp-select-mode')?.addEventListener('click', callbacks.onToggleSelectMode);
  container.querySelector('#vp-fisheye')?.addEventListener('click', callbacks.onToggleFisheye);
  container.querySelector('#vp-grid-select')?.addEventListener('change', (e) => {
    callbacks.onChangeGridStyle((e.target as HTMLSelectElement).value as GridStyle);
  });
  container.querySelector('#vp-studio')?.addEventListener('click', callbacks.onOpenStudio);
  container.querySelector('#vp-reset-cam')?.addEventListener('click', callbacks.onResetCamera);
  container.querySelector('#vp-wire')?.addEventListener('click', callbacks.onToggleWireframe);
  container.querySelector('#vp-rot')?.addEventListener('click', callbacks.onToggleAutoRotate);
  container.querySelector('#vp-snap')?.addEventListener('click', callbacks.onQuickSnapshot);

  refreshIcons(container);
}

/**
 * Floating Selection Mode Bar positioned directly above the bottom Area Dock whenever
 * Mesh or Face Multi-Select mode is active. Houses mode switches, pick style, Fisheye toggle,
 * and the Selection Action Drop Box (assign faces to existing/new area, or batch mesh actions).
 */
export function renderSelectionModeBar(
  container: HTMLElement,
  state: AppState,
  callbacks: SelectionBarCallbacks
): void {
  if (state.selectMode === 'off') {
    container.innerHTML = '';
    return;
  }

  const isFace = state.selectMode === 'face';
  let faceCount = 0;
  for (const list of Object.values(state.selectedFaces)) faceCount += list.length;
  const meshCount = state.selectedZoneIds.length;

  container.innerHTML = `
    <div class="bg-[#181815] border border-[#3E3C34] rounded-full px-2.5 py-1.5 flex items-center gap-2 text-xs select-none ab-float-shadow max-w-full overflow-x-auto ab-scroll">
      <!-- Mesh / Face Mode Switch -->
      <div class="flex items-center bg-[#11110E] border border-[#2C2B26] rounded-full p-0.5 shrink-0">
        <button data-sel-mode="mesh" class="h-6 px-2.5 rounded-full text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
          !isFace
            ? 'bg-[#F7B2BD] text-[#10100E] font-semibold'
            : 'text-[#9B9A91] hover:text-[#F2F0E9]'
        }">Mesh</button>
        <button data-sel-mode="face" class="h-6 px-2.5 rounded-full text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
          isFace
            ? 'bg-[#A8D8EA] text-[#10100E] font-semibold'
            : 'text-[#9B9A91] hover:text-[#F2F0E9]'
        }">Face</button>
      </div>

      ${
        isFace
          ? `
        <!-- Face Pick Granularity -->
        <div class="flex items-center bg-[#11110E] border border-[#2C2B26] rounded-full p-0.5 shrink-0">
          ${(
            [
              { id: 'single', label: 'Single' },
              { id: 'coplanar', label: 'Flat Patch' },
              { id: 'brush', label: 'Brush' },
            ] as { id: FacePickMode; label: string }[]
          )
            .map(
              (m) => `
            <button data-face-pick="${m.id}" class="h-6 px-2 rounded-full text-[10px] transition-colors cursor-pointer whitespace-nowrap ${
              state.facePickMode === m.id
                ? 'bg-[#2A2923] text-[#F2F0E9] font-medium'
                : 'text-[#8F8D84] hover:text-[#F2F0E9]'
            }">${m.label}</button>
          `
            )
            .join('')}
        </div>

        <button id="sel-grow-faces" ${faceCount === 0 ? 'disabled' : ''} title="Expand selection to adjacent triangles" class="h-7 px-2.5 rounded-full bg-[#22221D] hover:bg-[#2C2C26] border border-[#34332D] text-[11px] text-[#E5E3DA] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0">
          + Grow
        </button>
      `
          : ''
      }

      <span class="text-[11px] font-mono-num text-[#C8C6BC] whitespace-nowrap shrink-0 px-0.5">
        ${isFace ? `${faceCount} ${faceCount === 1 ? 'face' : 'faces'}` : `${meshCount} ${meshCount === 1 ? 'part' : 'parts'}`}
      </span>

      <span class="h-4 w-px bg-[#34332D] shrink-0"></span>

      ${
        isFace
          ? `
        <!-- Drop Box: Assign Selected Faces to New or Existing Area -->
        <div class="flex items-center gap-1.5 shrink-0">
          <select id="sel-face-target-box" title="Choose destination area for selected faces" class="h-7 bg-[#22221D] border border-[#34332D] focus:border-[#E6A23A] rounded-full px-2.5 text-[11px] text-[#F2F0E9] focus:outline-none cursor-pointer max-w-[165px]">
            <option value="__new__" class="bg-[#181815] text-[#F2F0E9]">+ New Area from Faces</option>
            ${state.zones
              .map(
                (z) =>
                  `<option value="${escapeHtml(z.id)}" class="bg-[#181815] text-[#F2F0E9]">Assign to: ${escapeHtml(z.name)}</option>`
              )
              .join('')}
          </select>
          <button id="sel-apply-faces" ${faceCount === 0 ? 'disabled' : ''} class="h-7 px-3 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-[11px] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap">
            Apply
          </button>
        </div>
      `
          : `
        <!-- Drop Box: Batch Multi-Select Mesh Actions -->
        <div class="flex items-center gap-1.5 shrink-0">
          <select id="sel-mesh-action-box" title="Batch actions for selected parts" class="h-7 bg-[#22221D] border border-[#34332D] focus:border-[#E6A23A] rounded-full px-2.5 text-[11px] text-[#F2F0E9] focus:outline-none cursor-pointer">
            <option value="" class="bg-[#181815] text-[#9B9A91]">Actions ▾</option>
            <option value="merge" class="bg-[#181815] text-[#F2F0E9]" ${meshCount < 2 ? 'disabled' : ''}>Merge Selected (${meshCount})</option>
            <option value="select-all" class="bg-[#181815] text-[#F2F0E9]">Select All Parts</option>
            <option value="invert" class="bg-[#181815] text-[#F2F0E9]">Invert Selection</option>
            <option value="lock" class="bg-[#181815] text-[#F2F0E9]" ${meshCount === 0 ? 'disabled' : ''}>Lock Selected</option>
            <option value="unlock" class="bg-[#181815] text-[#F2F0E9]" ${meshCount === 0 ? 'disabled' : ''}>Unlock Selected</option>
            <option value="clear" class="bg-[#181815] text-[#F2F0E9]">Clear Selection</option>
          </select>
          ${
            meshCount >= 2
              ? `
            <button id="sel-merge-now" class="h-7 px-3 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-[11px] cursor-pointer whitespace-nowrap">
              Merge (${meshCount})
            </button>
          `
              : ''
          }
        </div>
      `
      }

      <button id="sel-clear-btn" title="Clear selection" class="h-7 px-2.5 rounded-full text-[11px] text-[#9B9A91] hover:text-[#F2F0E9] hover:bg-[#24241F] cursor-pointer whitespace-nowrap shrink-0">
        Clear
      </button>

      <button id="sel-done-btn" title="Exit Select Mode and return to PBR materials (Esc)" class="h-7 px-3 rounded-full bg-[#262520] hover:bg-[#32312A] border border-[#3E3C34] text-[11px] text-[#F2F0E9] font-medium cursor-pointer whitespace-nowrap shrink-0">
        Done
      </button>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-sel-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onSetSelectMode(btn.dataset.selMode as SelectMode);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-face-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onSetFacePickMode(btn.dataset.facePick as FacePickMode);
    });
  });

  container.querySelector('#sel-grow-faces')?.addEventListener('click', callbacks.onGrowFaces);

  container.querySelector('#sel-apply-faces')?.addEventListener('click', () => {
    const sel = container.querySelector('#sel-face-target-box') as HTMLSelectElement | null;
    callbacks.onApplyFacesToZone(sel?.value || '__new__');
  });

  container.querySelector('#sel-mesh-action-box')?.addEventListener('change', (e) => {
    const selectEl = e.target as HTMLSelectElement;
    const action = selectEl.value as
      | 'merge'
      | 'select-all'
      | 'invert'
      | 'lock'
      | 'unlock'
      | 'clear'
      | '';
    if (action) {
      callbacks.onMeshAction(action);
      selectEl.value = '';
    }
  });

  container.querySelector('#sel-merge-now')?.addEventListener('click', () => {
    callbacks.onMeshAction('merge');
  });

  container.querySelector('#sel-clear-btn')?.addEventListener('click', callbacks.onClearSelection);
  container.querySelector('#sel-done-btn')?.addEventListener('click', callbacks.onExitSelectMode);

  refreshIcons(container);
}

/**
 * Floating Bottom Area Pill Dock with smooth Fisheye hover magnification:
 * tactile rounded-full pills with 3D-lit material orb swatches (or soft pastels in Select Mode)
 * + multi-select checkboxes & AI Split CTA.
 */
export function renderBottomZoneBar(
  container: HTMLElement,
  state: AppState,
  callbacks: ZoneBarCallbacks
): void {
  const matById = new Map(state.materials.map((m) => [m.id, m]));
  const inSelect = state.selectMode !== 'off';
  const multiSet = new Set(state.selectedZoneIds);

  container.innerHTML = `
    <div class="bg-[#181815] border border-[#34332D] rounded-full px-2 py-1.5 flex items-center gap-1.5 text-xs select-none ab-float-shadow max-w-full">
      <div id="ab-fisheye-strip" class="flex items-center gap-1.5 overflow-x-auto ab-scroll min-w-0 px-1 py-0.5">
        <button data-zb-select="all" data-fisheye-item="1" class="h-8 px-3.5 rounded-full whitespace-nowrap text-[11px] transition-transform duration-150 ease-out cursor-pointer shrink-0 ${
          !inSelect && state.activeZoneId === 'all'
            ? 'bg-[#E6A23A] text-[#10100E] font-semibold'
            : 'bg-[#22221E] text-[#D8D6CC] hover:bg-[#2C2C26] hover:text-[#F2F0E9]'
        }">
          Whole Model
        </button>

        ${state.zones
          .map((z, idx) => {
            const isMulti = multiSet.has(z.id);
            const isSelected = inSelect ? isMulti : state.activeZoneId === z.id;
            const mat = matById.get(z.materialId);
            const swatch = inSelect
              ? getPastelColorForIndex(idx)
              : state.showZoneColors
                ? z.guideColor
                : mat?.baseColor || '#888888';
            const orbClass = inSelect || state.showZoneColors
              ? 'ab-orb-satin'
              : `ab-orb-${mat?.finish || 'satin'}`;
            return `
              <div data-fisheye-item="1" class="flex items-center rounded-full border shrink-0 transition-transform duration-150 ease-out ${
                isSelected
                  ? inSelect
                    ? 'bg-[#2B2527] border-[#F7B2BD] text-[#F2F0E9]'
                    : 'bg-[#26231B] border-[#E6A23A] text-[#F2F0E9] ab-active-glow'
                  : 'bg-[#20201C] border-[#302F2A] text-[#A8A69D] hover:text-[#F2F0E9] hover:border-[#4D4B42]'
              }">
                <button data-zb-select="${escapeHtml(z.id)}" class="h-8 pl-2 pr-2 flex items-center gap-2 text-[11px] whitespace-nowrap cursor-pointer">
                  <span class="w-4 h-4 ab-swatch-orb ${orbClass} shrink-0 flex items-center justify-center" style="background:${escapeHtml(swatch)}">
                    ${
                      inSelect && isMulti
                        ? '<span class="w-1.5 h-1.5 rounded-full bg-[#10100E]"></span>'
                        : ''
                    }
                  </span>
                  <span class="max-w-[116px] truncate ${isSelected ? 'font-medium text-[#F2F0E9]' : ''}">${escapeHtml(z.name)}</span>
                </button>
                <button data-zb-lock="${escapeHtml(z.id)}" title="${z.locked ? 'Unlock area' : 'Lock area so Variations keep it unchanged'}" class="h-8 pr-2.5 pl-1 flex items-center justify-center cursor-pointer ${
                  z.locked ? 'text-[#E6A23A]' : 'text-[#66655E] hover:text-[#F2F0E9]'
                }">
                  <i data-lucide="${z.locked ? 'lock' : 'unlock'}" class="w-3 h-3"></i>
                </button>
              </div>
            `;
          })
          .join('')}
      </div>

      <span class="h-5 w-px bg-[#34332D] shrink-0"></span>

      <div class="flex items-center gap-1 shrink-0">
        <button id="zb-ai-split-btn" title="Use AI vision on 4 views with mirror symmetry to separate parts" class="h-8 px-3 rounded-full bg-[#E6A23A]/15 hover:bg-[#E6A23A]/25 border border-[#E6A23A]/70 text-[11px] text-[#E6A23A] font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors">
          <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
          <span>AI Split</span>
        </button>
        <button id="zb-split-btn" title="Open Area Splitter" class="h-8 w-8 rounded-full bg-[#22221E] hover:bg-[#2C2C26] text-[#9B9A91] hover:text-[#F2F0E9] flex items-center justify-center cursor-pointer transition-colors">
          <i data-lucide="scissors" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    </div>
  `;

  // Smooth Fisheye Selector magnification across dock items (compositor transform only)
  const strip = container.querySelector('#ab-fisheye-strip') as HTMLElement | null;
  if (strip) {
    const items = Array.from(strip.querySelectorAll<HTMLElement>('[data-fisheye-item]'));
    strip.addEventListener('mousemove', (e) => {
      const mx = e.clientX;
      for (const el of items) {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const dist = Math.abs(mx - cx);
        const factor = Math.exp(-(dist * dist) / 7200);
        const scale = 1 + factor * 0.14;
        const lift = -factor * 2.5;
        el.style.transform = `translateY(${lift.toFixed(1)}px) scale(${scale.toFixed(3)})`;
      }
    });
    strip.addEventListener('mouseleave', () => {
      for (const el of items) {
        el.style.transform = '';
      }
    });
  }

  container.querySelectorAll<HTMLButtonElement>('[data-zb-select]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      callbacks.onSelectZone(btn.dataset.zbSelect as string | 'all', e.shiftKey || e.ctrlKey || e.metaKey);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-zb-lock]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onToggleZoneLock(btn.dataset.zbLock!);
    });
  });

  container.querySelector('#zb-ai-split-btn')?.addEventListener('click', callbacks.onRunAISplit);
  container.querySelector('#zb-split-btn')?.addEventListener('click', callbacks.onOpenAreasTab);

  refreshIcons(container);
}
