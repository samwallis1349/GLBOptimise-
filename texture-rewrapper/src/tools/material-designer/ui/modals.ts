import type { AppState } from '../state.ts';
import type {
  CameraPresetId,
  GeneratedTextureSet,
  LightingPresetId,
  MaterialRecipe,
  SavedProject,
  SavedVariationCollection,
  UserPreferences,
} from '../types.ts';
import { CAMERA_PRESETS, LIGHTING_PRESETS, type ViewportEngine } from '../core/viewport.ts';
import { generateTextureSetAsync } from '../core/texture-engine.ts';
import { generateVariationsAsync } from '../core/variation-engine.ts';
import {
  dataUrlToBlob,
  exportFullProjectZip,
  exportMaterialPackageZip,
  exportMaterialRecipeJSON,
  exportModelGLTF,
  exportModelOBJAndMTL,
  exportSingleTextureMap,
  exportTextureMapsZip,
  exportVariationBatchGLBs,
  sanitizeFilename,
  triggerDownload,
} from '../core/export-engine.ts';
import { projectManager, savePreferences } from '../core/project-manager.ts';
import { escapeHtml, refreshIcons, showToast } from './dom.ts';

function createModalShell(title: string, subtitle: string, maxWidth = 'max-w-4xl'): {
  overlay: HTMLDivElement;
  body: HTMLDivElement;
  close: () => void;
} {
  const overlay = document.createElement('div');
  overlay.className =
    'fixed inset-0 z-[80] bg-black/75 flex items-center justify-center p-4';
  overlay.innerHTML = `
    <div class="bg-[#181815] border border-[#34332D] rounded-md w-full ${maxWidth} max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
      <div class="px-4 py-3 border-b border-[#34332D] flex items-center justify-between gap-4 shrink-0">
        <div>
          <h2 class="text-sm font-semibold text-[#F2F0E9]">${escapeHtml(title)}</h2>
          <p class="text-[11px] text-[#9B9A91] mt-0.5">${escapeHtml(subtitle)}</p>
        </div>
        <button data-modal-close class="h-7 w-7 rounded hover:bg-[#20201C] flex items-center justify-center text-[#9B9A91] hover:text-[#F2F0E9] cursor-pointer shrink-0" aria-label="Close modal">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>
      <div data-modal-body class="p-4 overflow-y-auto ab-scroll flex-1"></div>
    </div>
  `;

  const close = () => {
    document.removeEventListener('keydown', onEsc);
    overlay.remove();
  };
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector('[data-modal-close]')?.addEventListener('click', close);

  document.body.appendChild(overlay);
  refreshIcons(overlay);

  return {
    overlay,
    body: overlay.querySelector('[data-modal-body]') as HTMLDivElement,
    close,
  };
}

/**
 * 1. PROCEDURAL PBR TEXTURE MAP GENERATOR MODAL (512 / 1024 / 2048 / 4096)
 */
export function openTextureMapGeneratorModal(recipe: MaterialRecipe): void {
  const { body } = createModalShell(
    'Procedural Texture Map Generator',
    `Synthesize real PBR image maps for "${recipe.name}" with tangent-space OpenGL normal maps and cavity AO.`,
    'max-w-5xl'
  );

  let resolution: 512 | 1024 | 2048 | 4096 = 1024;
  let format: 'png' | 'jpeg' = 'png';
  let currentSet: GeneratedTextureSet | null = null;
  let busy = false;
  let confirm4K = false;

  const renderModal = () => {
    const maps: { key: string; label: string; note: string; canvas: HTMLCanvasElement | null }[] = currentSet
      ? [
          { key: 'albedo', label: 'Base Colour (Albedo)', note: 'sRGB colour map', canvas: currentSet.albedo },
          { key: 'roughness', label: 'Roughness', note: 'Linear grayscale', canvas: currentSet.roughness },
          { key: 'metallic', label: 'Metallic', note: 'Linear grayscale', canvas: currentSet.metallic },
          { key: 'normal', label: 'Normal Map', note: 'Tangent-space (+Y OpenGL)', canvas: currentSet.normal },
          { key: 'ao', label: 'Ambient Occlusion', note: 'Local cavity occlusion', canvas: currentSet.ao },
          { key: 'height', label: 'Height / Displacement', note: 'Linear elevation', canvas: currentSet.height },
          ...(currentSet.emissive
            ? [{ key: 'emissive', label: 'Emissive Mask', note: 'sRGB self-illumination', canvas: currentSet.emissive }]
            : []),
        ]
      : [];

    body.innerHTML = `
      <div class="space-y-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-3 bg-[#20201C] border border-[#34332D] rounded p-3">
          <div class="flex flex-wrap items-center gap-3">
            <div class="flex items-center gap-1.5">
              <span class="text-[#9B9A91]">Resolution</span>
              <div class="flex items-center gap-1">
                ${([512, 1024, 2048, 4096] as const)
                  .map(
                    (res) => `
                  <button data-tm-res="${res}" class="h-7 px-2.5 rounded font-mono-num border cursor-pointer ${
                    resolution === res
                      ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                      : 'bg-[#181815] border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
                  }">${res}</button>
                `
                  )
                  .join('')}
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <span class="text-[#9B9A91]">Format</span>
              <select id="tm-format" class="h-7 bg-[#181815] border border-[#34332D] rounded px-2 text-[#F2F0E9]">
                <option value="png" ${format === 'png' ? 'selected' : ''}>PNG (Lossless)</option>
                <option value="jpeg" ${format === 'jpeg' ? 'selected' : ''}>JPEG (Normal stays PNG)</option>
              </select>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <button id="tm-generate" ${busy ? 'disabled' : ''} class="h-8 px-3 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              <i data-lucide="${busy ? 'loader-2' : 'cpu'}" class="w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}"></i>
              <span>${busy ? 'Generating Maps...' : `Generate ${resolution}px Maps`}</span>
            </button>
            <button id="tm-zip" ${!currentSet || busy ? 'disabled' : ''} class="h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-[#F2F0E9] flex items-center gap-1.5 cursor-pointer disabled:opacity-40">
              <i data-lucide="archive" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
              <span>Export All (ZIP)</span>
            </button>
          </div>
        </div>

        ${
          resolution === 4096 && !confirm4K && !busy
            ? `
          <div class="bg-[#262015] border border-[#E6A23A]/70 rounded p-3 flex items-center justify-between gap-3">
            <div class="text-[11px] text-[#F2F0E9]">
              <strong class="text-[#E6A23A]">4K Generation Notice:</strong> Synthesizing 6 full 4096×4096 procedural maps computes ~16.7 million pixels per channel and may take 5–12 seconds.
            </div>
            <button id="tm-confirm-4k" class="h-7 px-3 rounded bg-[#E6A23A] text-[#10100E] font-semibold whitespace-nowrap cursor-pointer">Proceed with 4K</button>
          </div>
        `
            : ''
        }

        ${
          busy
            ? `
          <div class="space-y-1.5 bg-[#20201C] border border-[#34332D] rounded p-3">
            <div class="flex justify-between text-[11px]">
              <span class="text-[#F2F0E9]">Synthesizing ${resolution}×${resolution} PBR channels (Albedo, Roughness, Metallic, Sobel Normal, Cavity AO, Height)...</span>
              <span id="tm-pct" class="font-mono-num text-[#E6A23A]">0%</span>
            </div>
            <div class="w-full h-2 bg-[#141411] rounded overflow-hidden">
              <div id="tm-bar" class="h-full bg-[#E6A23A] transition-all duration-100" style="width:0%"></div>
            </div>
          </div>
        `
            : ''
        }

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${maps
            .map(
              (m) => `
            <div class="bg-[#20201C] border border-[#34332D] rounded overflow-hidden flex flex-col">
              <div class="aspect-square bg-[#121210] relative">
                <img data-map-preview="${m.key}" class="w-full h-full object-cover" alt="${escapeHtml(m.label)}" />
              </div>
              <div class="p-2.5 flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-medium text-[#F2F0E9] truncate">${escapeHtml(m.label)}</div>
                  <div class="text-[10px] text-[#9B9A91] font-mono-num">${escapeHtml(m.note)} · ${currentSet?.resolution}px</div>
                </div>
                <button data-dl-map="${m.key}" class="h-7 px-2.5 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-[11px] text-[#F2F0E9] cursor-pointer shrink-0">
                  Download
                </button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;

    // Populate canvas previews as data URLs
    for (const m of maps) {
      const img = body.querySelector(`[data-map-preview="${m.key}"]`) as HTMLImageElement | null;
      if (img && m.canvas) {
        img.src = m.canvas.toDataURL('image/png');
      }
    }

    body.querySelectorAll<HTMLButtonElement>('[data-tm-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        resolution = Number(btn.dataset.tmRes) as 512 | 1024 | 2048 | 4096;
        confirm4K = false;
        renderModal();
      });
    });

    body.querySelector('#tm-format')?.addEventListener('change', (e) => {
      format = (e.target as HTMLSelectElement).value as 'png' | 'jpeg';
    });

    body.querySelector('#tm-confirm-4k')?.addEventListener('click', () => {
      confirm4K = true;
      void runGenerate();
    });

    body.querySelector('#tm-generate')?.addEventListener('click', () => {
      if (resolution === 4096 && !confirm4K) {
        showToast('Confirm 4K generation in the notice banner above.', 'warning');
        return;
      }
      void runGenerate();
    });

    body.querySelector('#tm-zip')?.addEventListener('click', async () => {
      if (!currentSet) return;
      await exportTextureMapsZip(recipe, currentSet, format);
      showToast(`Exported ${currentSet.resolution}px texture pack ZIP.`, 'success');
    });

    body.querySelectorAll<HTMLButtonElement>('[data-dl-map]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!currentSet) return;
        const key = btn.dataset.dlMap!;
        const found = maps.find((x) => x.key === key);
        if (!found?.canvas) return;
        const useFmt = key === 'normal' ? 'png' : format;
        await exportSingleTextureMap(found.canvas, recipe.name, key, useFmt);
        showToast(`Downloaded ${found.label} (${useFmt.toUpperCase()}).`, 'success');
      });
    });

    refreshIcons(body);
  };

  const runGenerate = async () => {
    busy = true;
    renderModal();
    try {
      currentSet = await generateTextureSetAsync(recipe, {
        resolution,
        onProgress: (pct) => {
          const bar = body.querySelector('#tm-bar') as HTMLElement | null;
          const lbl = body.querySelector('#tm-pct');
          if (bar) bar.style.width = `${pct}%`;
          if (lbl) lbl.textContent = `${pct}%`;
        },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Map synthesis failed.', 'error');
    } finally {
      busy = false;
      renderModal();
    }
  };

  // Auto-generate crisp 512px preview immediately when opening
  resolution = 512;
  void runGenerate();
}

/**
 * 2. PRESENTATION STUDIO MODAL (Lighting, Camera, Backdrop, Still Renders)
 */
export function openPresentationStudioModal(
  state: AppState,
  viewport: ViewportEngine,
  onMutateViewport: (mut: (vp: AppState['viewport']) => void) => void
): void {
  const { body } = createModalShell(
    'Lighting & Presentation Studio',
    'Stage marketplace-grade product renders with calibrated studio lighting, camera angles, and transparent PNG export.',
    'max-w-4xl'
  );

  let previewUrl = viewport.captureImage('png');

  const renderStudio = () => {
    const vp = state.viewport;
    const bgSwatches = ['#10100E', '#1B1E24', '#09090B', '#2A2622', '#E8E6DF', '#FFFFFF'];

    body.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        <div class="lg:col-span-7 space-y-2">
          <div class="ab-checker border border-[#34332D] rounded overflow-hidden aspect-[4/3] bg-[#10100E]">
            <img id="studio-preview-img" src="${previewUrl}" alt="Studio Render Preview" class="w-full h-full object-contain" />
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button id="st-dl-png" class="h-8 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold cursor-pointer">Render PNG</button>
            <button id="st-dl-jpg" class="h-8 rounded bg-[#20201C] hover:bg-[#2A2A24] border border-[#34332D] text-[#F2F0E9] cursor-pointer">Render JPEG</button>
            <button id="st-dl-trans" class="h-8 rounded bg-[#20201C] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-[#F2F0E9] cursor-pointer">Transparent PNG</button>
          </div>
        </div>

        <div class="lg:col-span-5 space-y-3.5">
          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-[#F2F0E9]">Lighting Presets</div>
            <div class="grid grid-cols-2 gap-1">
              ${LIGHTING_PRESETS.map(
                (lp) => `
                <button data-st-light="${lp.id}" class="h-7 px-2 rounded text-[11px] border text-left cursor-pointer ${
                  vp.lightingPreset === lp.id
                    ? 'bg-[#E6A23A]/15 border-[#E6A23A] text-[#E6A23A] font-medium'
                    : 'bg-[#20201C] border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">${escapeHtml(lp.label)}</button>
              `
              ).join('')}
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="text-[11px] font-semibold text-[#F2F0E9]">Camera Presets</div>
            <div class="grid grid-cols-2 gap-1">
              ${CAMERA_PRESETS.map(
                (cp) => `
                <button data-st-cam="${cp.id}" class="h-7 px-2 rounded text-[11px] border text-left cursor-pointer ${
                  vp.cameraPreset === cp.id
                    ? 'bg-[#E6A23A]/15 border-[#E6A23A] text-[#E6A23A] font-medium'
                    : 'bg-[#20201C] border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
                }">${escapeHtml(cp.label)}</button>
              `
              ).join('')}
            </div>
          </div>

          <div class="space-y-1.5">
            <div class="flex justify-between text-[11px]">
              <span class="text-[#9B9A91]">Camera Distance</span>
              <span class="font-mono-num text-[#F2F0E9]">${vp.cameraDistance.toFixed(1)}</span>
            </div>
            <input id="st-dist" type="range" min="1.6" max="9.5" step="0.1" value="${vp.cameraDistance}" class="ab-slider" />
          </div>

          <div class="space-y-1.5">
            <div class="text-[11px] text-[#9B9A91]">Backdrop Colour</div>
            <div class="flex items-center gap-1.5">
              ${bgSwatches
                .map(
                  (hex) => `
                <button data-st-bg="${hex}" class="w-6 h-6 rounded border cursor-pointer ${
                  vp.backgroundColor.toUpperCase() === hex ? 'border-[#E6A23A]' : 'border-[#46443C]'
                }" style="background:${hex}" title="${hex}"></button>
              `
                )
                .join('')}
              <input id="st-bg-custom" type="color" value="${escapeHtml(vp.backgroundColor)}" class="ab-color ml-1" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-1.5 pt-1">
            <label class="flex items-center gap-1.5 bg-[#20201C] border border-[#34332D] rounded px-2 py-1.5 cursor-pointer">
              <input id="st-shadow" type="checkbox" ${vp.groundShadow ? 'checked' : ''} class="accent-[#E6A23A]" />
              <span>Ground Shadow</span>
            </label>
            <label class="flex items-center gap-1.5 bg-[#20201C] border border-[#34332D] rounded px-2 py-1.5 cursor-pointer">
              <input id="st-rotate" type="checkbox" ${vp.autoRotate ? 'checked' : ''} class="accent-[#E6A23A]" />
              <span>Rotate Model</span>
            </label>
          </div>
        </div>
      </div>
    `;

    const refreshPreview = () => {
      window.setTimeout(() => {
        previewUrl = viewport.captureImage('png');
        const img = body.querySelector('#studio-preview-img') as HTMLImageElement | null;
        if (img) img.src = previewUrl;
      }, 60);
    };

    body.querySelectorAll<HTMLButtonElement>('[data-st-light]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.stLight as LightingPresetId;
        onMutateViewport((v) => (v.lightingPreset = id));
        renderStudio();
        refreshPreview();
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-st-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.stCam as CameraPresetId;
        onMutateViewport((v) => (v.cameraPreset = id));
        viewport.applyCameraPreset(id, state.viewport.cameraDistance, true);
        renderStudio();
        refreshPreview();
      });
    });

    body.querySelector('#st-dist')?.addEventListener('input', (e) => {
      const d = parseFloat((e.target as HTMLInputElement).value);
      onMutateViewport((v) => (v.cameraDistance = d));
      viewport.setCameraDistance(d);
      refreshPreview();
    });

    body.querySelectorAll<HTMLButtonElement>('[data-st-bg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.stBg!;
        onMutateViewport((v) => (v.backgroundColor = hex));
        renderStudio();
        refreshPreview();
      });
    });

    body.querySelector('#st-bg-custom')?.addEventListener('input', (e) => {
      const hex = (e.target as HTMLInputElement).value.toUpperCase();
      onMutateViewport((v) => (v.backgroundColor = hex));
      refreshPreview();
    });

    body.querySelector('#st-shadow')?.addEventListener('change', (e) => {
      const c = (e.target as HTMLInputElement).checked;
      onMutateViewport((v) => (v.groundShadow = c));
      refreshPreview();
    });

    body.querySelector('#st-rotate')?.addEventListener('change', (e) => {
      const c = (e.target as HTMLInputElement).checked;
      onMutateViewport((v) => (v.autoRotate = c));
    });

    const baseName = sanitizeFilename(state.projectName);
    body.querySelector('#st-dl-png')?.addEventListener('click', () => {
      const url = viewport.captureImage('png');
      triggerDownload(dataUrlToBlob(url), `${baseName}_studio.png`);
      showToast('Rendered PNG downloaded.', 'success');
    });
    body.querySelector('#st-dl-jpg')?.addEventListener('click', () => {
      const url = viewport.captureImage('jpeg');
      triggerDownload(dataUrlToBlob(url), `${baseName}_studio.jpg`);
      showToast('Rendered JPEG downloaded.', 'success');
    });
    body.querySelector('#st-dl-trans')?.addEventListener('click', () => {
      const url = viewport.captureImage('transparent-png');
      previewUrl = url;
      const img = body.querySelector('#studio-preview-img') as HTMLImageElement | null;
      if (img) img.src = url;
      triggerDownload(dataUrlToBlob(url), `${baseName}_transparent.png`);
      showToast('Transparent PNG downloaded.', 'success');
    });
  };

  renderStudio();
}

/**
 * 3. EXPORT PANEL MODAL (Materials, 3D Models, Images, Full Project ZIP)
 */
export function openExportModal(state: AppState, viewport: ViewportEngine): void {
  const activeMat =
    state.materials.find((m) => m.id === state.activeMaterialId) || state.materials[0];
  const { body } = createModalShell(
    'Export Assets & Packages',
    `Export "${activeMat.name}" and "${state.modelInfo.filename}" without destructive geometry modifications.`,
    'max-w-3xl'
  );

  let exportRes: 512 | 1024 | 2048 | 4096 = 1024;
  let batchGlbCount = Math.max(1, Math.min(100, Math.round(state.variationOptions.count || 6)));
  let batchDelivery: 'zip' | 'individual' = state.variationOptions.glbDelivery || 'zip';
  let busyMsg = '';

  const renderExport = () => {
    body.innerHTML = `
      <div class="space-y-4 text-xs">
        ${
          busyMsg
            ? `
          <div class="bg-[#262015] border border-[#E6A23A] rounded p-3 flex items-center justify-between">
            <span class="text-[#F2F0E9] font-medium">${escapeHtml(busyMsg)}</span>
            <span id="exp-pct" class="font-mono-num text-[#E6A23A]">Working...</span>
          </div>
        `
            : ''
        }

        <!-- Texture resolution setting for ZIP exports -->
        <div class="bg-[#20201C] border border-[#34332D] rounded p-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div class="font-medium text-[#F2F0E9]">Package Texture Map Resolution</div>
            <div class="text-[11px] text-[#9B9A91]">Applies to Material ZIP and Full Project ZIP exports.</div>
          </div>
          <div class="flex items-center gap-1">
            ${([512, 1024, 2048, 4096] as const)
              .map(
                (r) => `
              <button data-exp-res="${r}" class="h-7 px-2.5 rounded font-mono-num border cursor-pointer ${
                exportRes === r
                  ? 'bg-[#E6A23A] border-[#E6A23A] text-[#10100E] font-semibold'
                  : 'bg-[#181815] border-[#34332D] text-[#9B9A91] hover:text-[#F2F0E9]'
              }">${r}px</button>
            `
              )
              .join('')}
          </div>
        </div>

        <!-- Batch Export User-Defined Number of Colour-Randomised GLBs -->
        <div class="bg-[#232018] border border-[#E6A23A]/60 rounded-xl p-3.5 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="font-semibold text-[#E6A23A]">Batch Export Randomised Colourway GLBs</div>
              <div class="text-[11px] text-[#9B9A91] mt-0.5">
                Randomises colours across your ${state.zones.filter((z) => !z.locked).length} unlocked area${state.zones.filter((z) => !z.locked).length === 1 ? '' : 's'} and outputs your exact number of ready-to-use .glb models.
              </div>
            </div>
            <div class="flex items-center gap-2">
              <div class="flex items-center gap-1 bg-[#141411] border border-[#34332D] rounded-full px-2.5 h-8">
                <input id="exp-batch-count" type="number" min="1" max="100" value="${batchGlbCount}" class="w-12 bg-transparent font-mono-num text-xs font-semibold text-[#F2F0E9] text-center focus:outline-none" />
                <span class="text-[10px] text-[#9B9A91]">GLBs</span>
              </div>
              <select id="exp-batch-delivery" class="h-8 bg-[#141411] border border-[#34332D] rounded-full px-3 text-[11px] text-[#F2F0E9]">
                <option value="zip" ${batchDelivery === 'zip' ? 'selected' : ''}>ZIP of GLBs</option>
                <option value="individual" ${batchDelivery === 'individual' ? 'selected' : ''}>Separate .glb files</option>
              </select>
              <button id="exp-batch-glbs-btn" ${busyMsg ? 'disabled' : ''} class="h-8 px-4 rounded-full bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap">
                Export ${batchGlbCount} GLB${batchGlbCount === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <!-- MATERIALS -->
          <div class="bg-[#20201C] border border-[#34332D] rounded p-3 space-y-2">
            <div class="font-semibold text-[#F2F0E9]">Materials</div>
            <button id="exp-json" class="w-full h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-left flex items-center justify-between cursor-pointer">
              <span>JSON Material Recipe</span>
              <span class="font-mono-num text-[10px] text-[#9B9A91]">.json</span>
            </button>
            <button id="exp-mat-zip" class="w-full h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-left flex items-center justify-between cursor-pointer">
              <span>ZIP Material Package (Maps + Recipe + Preview)</span>
              <span class="font-mono-num text-[10px] text-[#E6A23A]">.zip</span>
            </button>
          </div>

          <!-- 3D MODELS -->
          <div class="bg-[#20201C] border border-[#34332D] rounded p-3 space-y-2">
            <div class="font-semibold text-[#F2F0E9]">3D Models (With Applied Materials)</div>
            <button id="exp-glb" class="w-full h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-left flex items-center justify-between cursor-pointer">
              <span>Binary glTF Model (Recommended)</span>
              <span class="font-mono-num text-[10px] text-[#E6A23A]">.glb</span>
            </button>
            <button id="exp-gltf" class="w-full h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-left flex items-center justify-between cursor-pointer">
              <span>JSON glTF Model</span>
              <span class="font-mono-num text-[10px] text-[#9B9A91]">.gltf</span>
            </button>
            <button id="exp-obj" class="w-full h-8 px-3 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] text-left flex items-center justify-between cursor-pointer">
              <span>Wavefront OBJ + MTL Material</span>
              <span class="font-mono-num text-[10px] text-[#9B9A91]">.obj / .mtl</span>
            </button>
          </div>

          <!-- IMAGES -->
          <div class="bg-[#20201C] border border-[#34332D] rounded p-3 space-y-2">
            <div class="font-semibold text-[#F2F0E9]">Studio Still Renders</div>
            <div class="grid grid-cols-3 gap-1.5">
              <button id="exp-img-png" class="h-8 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] cursor-pointer">PNG</button>
              <button id="exp-img-jpg" class="h-8 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] cursor-pointer">JPEG</button>
              <button id="exp-img-trans" class="h-8 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] hover:border-[#E6A23A] cursor-pointer">Alpha PNG</button>
            </div>
          </div>

          <!-- COMPLETE PROJECT ZIP -->
          <div class="bg-[#20201C] border border-[#E6A23A]/50 rounded p-3 space-y-2">
            <div class="font-semibold text-[#E6A23A]">Complete AssetBench Project Bundle</div>
            <p class="text-[11px] text-[#9B9A91] leading-snug">
              Includes exported GLB model, JSON material recipe, full PBR texture map folder, studio preview thumbnail, and project manifest.
            </p>
            <button id="exp-proj-zip" class="w-full h-9 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold cursor-pointer">
              Download Complete Project ZIP
            </button>
          </div>
        </div>

        <!-- Format Limitations Notice -->
        <div class="bg-[#141411] border border-[#34332D] rounded p-2.5 text-[11px] text-[#9B9A91] leading-relaxed">
          <strong class="text-[#F2F0E9]">Format Notes:</strong> GLB preserves full PBR metallic-roughness textures and normal maps across Blender, Unity, Unreal Engine, and web viewers. OBJ exports mesh geometry with a companion MTL scalar file. Proprietary binary FBX is supported on <em>import</em> via Three.js FBXLoader, while browser-side FBX <em>export</em> is not natively supported by Three.js — export GLB for full PBR fidelity.
        </div>
      </div>
    `;

    body.querySelectorAll<HTMLButtonElement>('[data-exp-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        exportRes = Number(btn.dataset.expRes) as 512 | 1024 | 2048 | 4096;
        renderExport();
      });
    });

    const baseName = sanitizeFilename(state.projectName || activeMat.name);

    body.querySelector('#exp-json')?.addEventListener('click', () => {
      exportMaterialRecipeJSON(activeMat);
      showToast('Exported JSON material recipe.', 'success');
    });

    body.querySelector('#exp-mat-zip')?.addEventListener('click', async () => {
      busyMsg = `Packaging ${exportRes}px material ZIP...`;
      renderExport();
      try {
        const preview = viewport.captureImage('png');
        await exportMaterialPackageZip(activeMat, preview, exportRes, 'png', (pct) => {
          const el = body.querySelector('#exp-pct');
          if (el) el.textContent = `${pct}%`;
        });
        showToast('Material ZIP package downloaded.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'ZIP export failed.', 'error');
      } finally {
        busyMsg = '';
        renderExport();
      }
    });

    body.querySelector('#exp-glb')?.addEventListener('click', async () => {
      busyMsg = 'Exporting binary GLB model...';
      renderExport();
      try {
        const blob = await exportModelGLTF(viewport.getModelGroup(), true);
        triggerDownload(blob, `${baseName}.glb`);
        showToast('Exported GLB model successfully.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'GLB export failed.', 'error');
      } finally {
        busyMsg = '';
        renderExport();
      }
    });

    body.querySelector('#exp-gltf')?.addEventListener('click', async () => {
      busyMsg = 'Exporting JSON GLTF model...';
      renderExport();
      try {
        const blob = await exportModelGLTF(viewport.getModelGroup(), false);
        triggerDownload(blob, `${baseName}.gltf`);
        showToast('Exported GLTF model successfully.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'GLTF export failed.', 'error');
      } finally {
        busyMsg = '';
        renderExport();
      }
    });

    body.querySelector('#exp-obj')?.addEventListener('click', () => {
      try {
        const { objBlob, mtlBlob } = exportModelOBJAndMTL(viewport.getModelGroup(), activeMat);
        triggerDownload(objBlob, `${baseName}.obj`);
        window.setTimeout(() => triggerDownload(mtlBlob, `${baseName}.mtl`), 250);
        showToast('Exported OBJ and companion MTL files.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'OBJ export failed.', 'error');
      }
    });

    body.querySelector('#exp-img-png')?.addEventListener('click', () => {
      triggerDownload(dataUrlToBlob(viewport.captureImage('png')), `${baseName}.png`);
      showToast('PNG image downloaded.', 'success');
    });
    body.querySelector('#exp-img-jpg')?.addEventListener('click', () => {
      triggerDownload(dataUrlToBlob(viewport.captureImage('jpeg')), `${baseName}.jpg`);
      showToast('JPEG image downloaded.', 'success');
    });
    body.querySelector('#exp-img-trans')?.addEventListener('click', () => {
      triggerDownload(
        dataUrlToBlob(viewport.captureImage('transparent-png')),
        `${baseName}_transparent.png`
      );
      showToast('Transparent PNG downloaded.', 'success');
    });

    body.querySelector('#exp-batch-count')?.addEventListener('change', (e) => {
      batchGlbCount = Math.max(1, Math.min(100, parseInt((e.target as HTMLInputElement).value, 10) || 6));
      renderExport();
    });

    body.querySelector('#exp-batch-delivery')?.addEventListener('change', (e) => {
      batchDelivery = (e.target as HTMLSelectElement).value === 'individual' ? 'individual' : 'zip';
    });

    body.querySelector('#exp-batch-glbs-btn')?.addEventListener('click', async () => {
      busyMsg = `Generating & exporting ${batchGlbCount} colour-randomised GLB files...`;
      renderExport();
      try {
        const items =
          state.variations.length === batchGlbCount
            ? state.variations
            : await generateVariationsAsync(
                {
                  baseMaterial: activeMat,
                  zones: state.zones,
                  materials: state.materials,
                  activeZoneId: state.activeZoneId,
                },
                {
                  ...state.variationOptions,
                  count: batchGlbCount,
                  scope: state.zones.filter((z) => !z.locked).length > 1 ? 'unlocked-zones' : state.variationOptions.scope,
                  seed: state.variationOptions.seed + Math.floor(Math.random() * 999),
                }
              );

        const res = await exportVariationBatchGLBs({
          projectName: state.projectName || activeMat.name,
          modelGroup: viewport.getModelGroup(),
          zones: state.zones,
          baseMaterials: state.materials,
          variations: items,
          delivery: batchDelivery,
          onProgress: (done, total) => {
            const el = body.querySelector('#exp-pct');
            if (el) el.textContent = `${done}/${total} GLBs`;
          },
        });
        showToast(`Exported ${res.exportedCount} GLB variations (${res.filename}).`, 'success', 4000);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Batch GLB export failed.', 'error');
      } finally {
        busyMsg = '';
        renderExport();
      }
    });

    body.querySelector('#exp-proj-zip')?.addEventListener('click', async () => {
      busyMsg = `Building complete project ZIP (${exportRes}px textures + GLB)...`;
      renderExport();
      try {
        await exportFullProjectZip({
          projectName: state.projectName,
          modelGroup: viewport.getModelGroup(),
          modelInfo: state.modelInfo,
          activeRecipe: activeMat,
          allMaterials: state.materials,
          meshAssignments: state.meshAssignments,
          previewDataUrl: viewport.captureImage('png'),
          textureResolution: exportRes,
          onProgress: (pct) => {
            const el = body.querySelector('#exp-pct');
            if (el) el.textContent = `${pct}%`;
          },
        });
        showToast('Complete project ZIP downloaded.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Project ZIP export failed.', 'error');
      } finally {
        busyMsg = '';
        renderExport();
      }
    });
  };

  renderExport();
}

/**
 * 4. PROJECT SAVE & LOAD MODAL (IndexedDB)
 */
export function openProjectsModal(
  state: AppState,
  callbacks: {
    onSaveProject: (name: string) => Promise<void>;
    onLoadProject: (proj: SavedProject) => Promise<void>;
    onLoadCollection: (col: SavedVariationCollection) => void;
    onImportRecipeJson: (file: File) => Promise<void>;
  }
): void {
  const { body, close } = createModalShell(
    'Local Projects & Collections',
    'Projects (including uploaded 3D models, material slots, and variations) are stored privately in your browser via IndexedDB.',
    'max-w-3xl'
  );

  let projects: SavedProject[] = [];
  let collections: SavedVariationCollection[] = [];

  const refresh = async () => {
    [projects, collections] = await Promise.all([
      projectManager.listProjects(),
      projectManager.listVariationCollections(),
    ]);
    render();
  };

  const render = () => {
    body.innerHTML = `
      <div class="space-y-4 text-xs">
        <!-- Save Current Project -->
        <div class="bg-[#20201C] border border-[#34332D] rounded p-3 space-y-2">
          <div class="font-semibold text-[#F2F0E9]">Save Current Workspace</div>
          <div class="flex gap-2">
            <input id="proj-name-input" type="text" value="${escapeHtml(state.projectName)}" placeholder="Project Name" class="flex-1 h-8 bg-[#141411] border border-[#34332D] focus:border-[#E6A23A] rounded px-2.5 text-[#F2F0E9]" />
            <button id="proj-save-btn" class="h-8 px-4 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold cursor-pointer whitespace-nowrap">Save Project</button>
          </div>
          <div class="flex items-center justify-between pt-1 border-t border-[#34332D]">
            <span class="text-[11px] text-[#9B9A91]">Or import a saved JSON material recipe file:</span>
            <label class="h-7 px-2.5 rounded bg-[#181815] hover:bg-[#2A2A24] border border-[#34332D] text-[11px] text-[#F2F0E9] flex items-center gap-1.5 cursor-pointer">
              <i data-lucide="file-json" class="w-3.5 h-3.5 text-[#E6A23A]"></i>
              <span>Import Recipe JSON</span>
              <input id="proj-import-json" type="file" accept=".json" class="hidden" />
            </label>
          </div>
        </div>

        <!-- Saved Projects List -->
        <div class="space-y-2">
          <div class="font-semibold text-[#F2F0E9]">Saved Projects (${projects.length})</div>
          ${
            projects.length === 0
              ? `<div class="border border-dashed border-[#34332D] rounded p-5 text-center text-[#9B9A91]">No saved projects yet. Save your current workspace above to reload it anytime.</div>`
              : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${projects
                .map(
                  (p) => `
                <div class="bg-[#20201C] border border-[#34332D] rounded overflow-hidden flex gap-2.5 p-2">
                  <img src="${p.thumbnail}" alt="${escapeHtml(p.name)}" class="w-16 h-16 rounded object-cover bg-[#10100E] border border-[#34332D] shrink-0" />
                  <div class="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div class="font-semibold text-[#F2F0E9] truncate">${escapeHtml(p.name)}</div>
                      <div class="text-[10px] text-[#9B9A91] truncate">${escapeHtml(p.modelFilename)} · ${p.materials.length} mats</div>
                      <div class="text-[10px] text-[#7D7C74] font-mono-num">${new Date(p.updatedAt).toLocaleString()}</div>
                    </div>
                    <div class="flex gap-1.5 pt-1">
                      <button data-load-proj="${escapeHtml(p.id)}" class="h-6 px-2.5 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold text-[11px] cursor-pointer">Load</button>
                      <button data-del-proj="${escapeHtml(p.id)}" class="h-6 px-2 rounded bg-[#181815] border border-[#34332D] hover:border-[#E05A4F] text-[#9B9A91] hover:text-[#E05A4F] text-[11px] cursor-pointer">Delete</button>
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

        <!-- Saved Variation Collections -->
        ${
          collections.length > 0
            ? `
          <div class="space-y-2 pt-2 border-t border-[#34332D]">
            <div class="font-semibold text-[#F2F0E9]">Saved Variation Collections (${collections.length})</div>
            <div class="space-y-1.5">
              ${collections
                .map(
                  (c) => `
                <div class="bg-[#20201C] border border-[#34332D] rounded p-2.5 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-medium text-[#F2F0E9] truncate">${escapeHtml(c.name)}</div>
                    <div class="text-[10px] text-[#9B9A91]">${c.items.length} variations · Base: ${escapeHtml(c.baseMaterialName)}</div>
                  </div>
                  <div class="flex gap-1.5 shrink-0">
                    <button data-load-col="${escapeHtml(c.id)}" class="h-6 px-2.5 rounded bg-[#181815] border border-[#34332D] hover:border-[#E6A23A] text-[#E6A23A] text-[11px] cursor-pointer">Load</button>
                    <button data-del-col="${escapeHtml(c.id)}" class="h-6 px-2 rounded bg-[#181815] border border-[#34332D] text-[#9B9A91] hover:text-[#E05A4F] text-[11px] cursor-pointer">Delete</button>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;

    body.querySelector('#proj-save-btn')?.addEventListener('click', async () => {
      const inp = body.querySelector('#proj-name-input') as HTMLInputElement;
      const name = inp.value.trim() || 'Untitled Project';
      await callbacks.onSaveProject(name);
      await refresh();
    });

    body.querySelector('#proj-import-json')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await callbacks.onImportRecipeJson(file);
      close();
    });

    body.querySelectorAll<HTMLButtonElement>('[data-load-proj]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const found = projects.find((p) => p.id === btn.dataset.loadProj);
        if (!found) return;
        await callbacks.onLoadProject(found);
        close();
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-del-proj]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await projectManager.deleteProject(btn.dataset.delProj!);
        showToast('Project deleted.', 'info');
        await refresh();
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-load-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = collections.find((c) => c.id === btn.dataset.loadCol);
        if (!found) return;
        callbacks.onLoadCollection(found);
        close();
      });
    });

    body.querySelectorAll<HTMLButtonElement>('[data-del-col]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await projectManager.deleteVariationCollection(btn.dataset.delCol!);
        showToast('Variation collection deleted.', 'info');
        await refresh();
      });
    });

    refreshIcons(body);
  };

  void refresh();
}

/**
 * 5. SETTINGS MODAL (Preferences persisted in localStorage)
 */
export function openSettingsModal(
  prefs: UserPreferences,
  isSoftwareGl: boolean,
  onSave: (next: UserPreferences) => void
): void {
  const { body, close } = createModalShell(
    'Workspace Settings',
    'Lightweight preferences are saved locally in your browser.',
    'max-w-lg'
  );

  const draft: UserPreferences = { ...prefs };

  body.innerHTML = `
    <div class="space-y-4 text-xs">
      <div class="space-y-1.5">
        <label class="text-[#F2F0E9] font-medium block">Real-Time Viewport Texture Resolution</label>
        <p class="text-[11px] text-[#9B9A91]">Lower resolution gives faster live procedural texture updates while editing sliders.</p>
        <select id="set-res" class="w-full h-8 bg-[#141411] border border-[#34332D] rounded px-2 text-[#F2F0E9]">
          <option value="256" ${draft.previewResolution === 256 ? 'selected' : ''}>256 × 256 (Fastest Live Editing)</option>
          <option value="512" ${draft.previewResolution === 512 ? 'selected' : ''}>512 × 512 (Balanced Studio Sharpness)</option>
        </select>
      </div>

      <div class="space-y-1.5">
        <div class="flex justify-between">
          <span class="text-[#F2F0E9] font-medium">Auto-Rotate Speed</span>
          <span id="set-rot-val" class="font-mono-num text-[#E6A23A]">${draft.autoRotateSpeed.toFixed(1)}x</span>
        </div>
        <input id="set-rot" type="range" min="0.2" max="2.5" step="0.1" value="${draft.autoRotateSpeed}" class="ab-slider" />
      </div>

      <div class="space-y-1.5">
        <label class="text-[#F2F0E9] font-medium block">AI Material Engine Mode</label>
        <select id="set-ai-mode" class="w-full h-8 bg-[#141411] border border-[#34332D] rounded px-2 text-[#F2F0E9]">
          <option value="auto" ${draft.aiModePreference === 'auto' ? 'selected' : ''}>Auto (Use Server AI if configured, otherwise Local Engine)</option>
          <option value="local" ${draft.aiModePreference === 'local' ? 'selected' : ''}>Local Procedural Generator Only (Offline)</option>
        </select>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <label class="flex items-center gap-2 bg-[#20201C] border border-[#34332D] rounded p-2 cursor-pointer">
          <input id="set-grid" type="checkbox" ${draft.defaultShowGrid ? 'checked' : ''} class="accent-[#E6A23A]" />
          <span>Show Grid on Startup</span>
        </label>
        <label class="flex items-center gap-2 bg-[#20201C] border border-[#34332D] rounded p-2 cursor-pointer">
          <input id="set-ground" type="checkbox" ${draft.defaultShowGround ? 'checked' : ''} class="accent-[#E6A23A]" />
          <span>Show Ground on Startup</span>
        </label>
      </div>

      <div class="bg-[#141411] border border-[#34332D] rounded p-2.5 text-[11px] text-[#9B9A91] space-y-1">
        <div><strong class="text-[#F2F0E9]">Renderer Mode:</strong> ${isSoftwareGl ? 'Software WebGL Guard Active (Optimized Shadows/DPR)' : 'Hardware Accelerated WebGL2'}</div>
        <div><strong class="text-[#F2F0E9]">Privacy:</strong> Uploaded 3D models and generated textures remain strictly in local browser memory and IndexedDB.</div>
      </div>

      <div class="flex justify-end gap-2 pt-2 border-t border-[#34332D]">
        <button id="set-cancel" class="h-8 px-3 rounded bg-[#20201C] border border-[#34332D] text-[#F2F0E9] cursor-pointer">Cancel</button>
        <button id="set-save" class="h-8 px-4 rounded bg-[#E6A23A] hover:bg-[#F0B454] text-[#10100E] font-semibold cursor-pointer">Save Settings</button>
      </div>
    </div>
  `;

  body.querySelector('#set-rot')?.addEventListener('input', (e) => {
    const v = parseFloat((e.target as HTMLInputElement).value);
    const lbl = body.querySelector('#set-rot-val');
    if (lbl) lbl.textContent = `${v.toFixed(1)}x`;
  });

  body.querySelector('#set-cancel')?.addEventListener('click', close);
  body.querySelector('#set-save')?.addEventListener('click', () => {
    const next: UserPreferences = {
      previewResolution: Number((body.querySelector('#set-res') as HTMLSelectElement).value) === 256 ? 256 : 512,
      autoRotateSpeed: parseFloat((body.querySelector('#set-rot') as HTMLInputElement).value),
      aiModePreference: (body.querySelector('#set-ai-mode') as HTMLSelectElement).value === 'local' ? 'local' : 'auto',
      defaultShowGrid: (body.querySelector('#set-grid') as HTMLInputElement).checked,
      defaultShowGround: (body.querySelector('#set-ground') as HTMLInputElement).checked,
    };
    savePreferences(next);
    onSave(next);
    showToast('Settings saved.', 'success');
    close();
  });
}
