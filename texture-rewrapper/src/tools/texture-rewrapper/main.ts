import * as THREE from 'three';
import type { LightingPresetId, ModelZone, SampleModelId, ViewportSettings } from '../material-designer/types.ts';
import { ViewportEngine, type EnvironmentLightingState } from '../material-designer/core/viewport.ts';
import { buildSampleModel } from '../material-designer/core/default-model.ts';
import { disposeObject3D, loadModelFromFile } from '../material-designer/core/model-loader.ts';
import { resolveZoneFromHit, splitModelIntoZones } from '../material-designer/core/zone-splitter.ts';
import { analyzeAndSegmentMeshGeometry } from '../material-designer/core/mesh-geometry-analyzer.ts';
import { dataUrlToBlob, sanitizeFilename, triggerDownload } from '../material-designer/core/export-engine.ts';
import { escapeHtml, refreshIcons, showToast } from '../material-designer/ui/dom.ts';
import {
  createBuiltInTextureLibrary,
  loadUploadedTextureInputs,
  PBR_MATERIAL_CATEGORIES,
  persistCustomTextures,
  restorePersistedCustomTextures,
  type PBRMaterialGroup,
  type RewrapTextureItem,
} from './texture-library.ts';
import { renderFisheyeLensCanvas } from './fisheye-lens.ts';
import {
  applyUVProjectionToModel,
  downloadTextureBundleZip,
  downloadWrappedGlb,
  RewrapMaterialManager,
  type UVWrapProjection,
  type ZoneWrapConfig,
} from './rewrap-engine.ts';

interface TintSwatch {
  name: string;
  hex: string;
}

const TINT_SWATCHES: TintSwatch[] = [
  { name: 'Pure Natural', hex: '#FFFFFF' },
  { name: 'Jet Black', hex: '#1B1F2A' },
  { name: 'Slate Steel', hex: '#7A869B' },
  { name: 'Warm Silver', hex: '#D8DDE6' },
  { name: 'Crimson', hex: '#C9403C' },
  { name: 'Amber Gold', hex: '#E09E32' },
  { name: 'Deep Emerald', hex: '#2F7D5B' },
];

const MODEL_PRESETS: { id: SampleModelId; label: string; icon: string; title: string }[] = [
  { id: 'machined-visor', label: 'Helmet', icon: 'shield', title: 'Machined Helmet' },
  { id: 'calibration-orb', label: 'Orb', icon: 'orbit', title: 'Calibration Orb' },
  { id: 'torus-knot', label: 'Knot', icon: 'infinity', title: 'Studio Knot' },
  { id: 'studio-cube', label: 'Block', icon: 'box', title: 'Beveled Block' },
];

const STUDIO_SCENES: { name: string; bg: string; lighting: LightingPresetId }[] = [
  { name: 'Dark Studio', bg: '#07090F', lighting: 'three-point' },
  { name: 'Warm Luxury', bg: '#100E0C', lighting: 'warm-luxury' },
  { name: 'Dramatic Rim', bg: '#05070C', lighting: 'dramatic-cinematic' },
  { name: 'Softbox Slate', bg: '#141926', lighting: 'softbox' },
];

const PROJECTION_LABELS: Record<UVWrapProjection, string> = {
  original: 'UV Wrap',
  box: 'Triplanar',
  cylindrical: 'Cylinder',
};

export function initTextureRewrapper(root: HTMLElement): void {
  const textures: RewrapTextureItem[] = createBuiltInTextureLibrary();
  const textureMap = new Map<string, RewrapTextureItem>();
  textures.forEach((t) => textureMap.set(t.id, t));

  let activeModelPreset: SampleModelId | 'custom' = 'machined-visor';
  let activeModelTitle = 'Machined Helmet';
  let activeModelFilename = 'Machined_Helmet.glb';
  let currentModelObj: THREE.Object3D | null = null;
  let zones: ModelZone[] = [];
  let activeZoneId: string | 'all' = 'all';
  let wrapProjection: UVWrapProjection = 'original';
  let sceneIndex = 0;
  let showPartGuide = false;
  let gridModalOpen = false;
  let dropdownOpen = false;
  let autoSpin = false;
  let lightingPanelOpen = true;
  let envLighting: EnvironmentLightingState = {
    ambientIntensity: 1.0,
    lightAzimuthDeg: 45,
    lightElevationDeg: 48,
    keyIntensity: 1.0,
  };

  // Persistent PBR Material Library state + Drag-and-Drop assignment state
  const LIB_CATEGORY_KEY = 'assetbench_pbr_active_category_v1';
  let activeLibraryCategory: 'all' | PBRMaterialGroup = (() => {
    try {
      const saved = window.localStorage.getItem(LIB_CATEGORY_KEY);
      if (saved && PBR_MATERIAL_CATEGORIES.some((c) => c.id === saved)) {
        return saved as 'all' | PBRMaterialGroup;
      }
    } catch {
      // ignore storage errors
    }
    return 'all';
  })();
  let librarySearchQuery = '';
  let draggingTextureId: string | null = null;
  let dragHoverZoneId: string | null = null;
  let lastDragRaycastTime = 0;

  // Per-zone wrap configs + global default config
  let activeTextureIdx = 0;
  let globalConfig: ZoneWrapConfig = {
    textureId: textures[0].id,
    scale: 1.0,
    rotationDeg: 0,
    mirrored: false,
    tintHex: '#FFFFFF',
    roughness: textures[0].defaultRoughness,
    metallic: textures[0].defaultMetallic,
    bumpDepth: textures[0].defaultBump,
  };
  let zoneConfigs: Record<string, ZoneWrapConfig> = {};

  function getActiveConfig(): ZoneWrapConfig {
    if (activeZoneId !== 'all' && zoneConfigs[activeZoneId]) {
      return zoneConfigs[activeZoneId];
    }
    return globalConfig;
  }

  function getActiveTexture(): RewrapTextureItem {
    const cfg = getActiveConfig();
    const found = textureMap.get(cfg.textureId);
    if (found) return found;
    return textures[activeTextureIdx] || textures[0];
  }

  function mutateActiveConfig(mutator: (cfg: ZoneWrapConfig) => void): void {
    if (activeZoneId === 'all') {
      mutator(globalConfig);
      for (const z of zones) {
        if (!zoneConfigs[z.id]) zoneConfigs[z.id] = { ...globalConfig };
        else mutator(zoneConfigs[z.id]);
      }
    } else {
      if (!zoneConfigs[activeZoneId]) {
        zoneConfigs[activeZoneId] = { ...globalConfig };
      }
      mutator(zoneConfigs[activeZoneId]);
    }
  }

  // Render clean persistent outer shell with docked Persistent PBR Material Library + 3D Studio Workbench
  root.innerHTML = `
    <div class="min-h-screen lg:h-screen w-screen ab-rewrap-backdrop flex items-stretch justify-center p-1.5 sm:p-2 lg:overflow-hidden">
      <!-- Hidden File Inputs -->
      <input id="rw-model-input" type="file" accept=".glb,.gltf,.obj,.fbx" class="hidden" />
      <input id="rw-texture-input" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.zip,application/zip,application/x-zip-compressed" multiple class="hidden" />

      <!-- Main Compact Modern Studio Shell -->
      <div class="w-full h-full bg-[#0D1019] border border-[#242A3E] rounded-[12px] shadow-[0_24px_70px_rgba(0,0,0,0.72)] relative flex flex-col overflow-hidden">
        <!-- Signature Top-Left & Bottom-Right Gold/Coral Edge Glints -->
        <div class="pointer-events-none absolute top-0 left-8 h-[1.5px] w-40 bg-gradient-to-r from-[#F2B632] via-[#F0544F]/70 to-transparent"></div>
        <div class="pointer-events-none absolute bottom-0 right-10 h-[1.5px] w-44 bg-gradient-to-l from-[#F2B632]/85 via-[#F0544F]/45 to-transparent"></div>

        <!-- TOP HEADER BAR -->
        <header id="rw-header" class="h-[58px] shrink-0 px-3.5 sm:px-5 border-b border-[#1D2335] flex items-center justify-between gap-3 bg-[#0B0E16]"></header>

        <!-- 4-COLUMN STUDIO BODY (Persistent PBR Library + 3D Viewport + Fisheye Lens + Configure & Wrap) -->
        <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[240px_1.08fr_0.96fr_0.84fr] gap-2.5 p-2.5 sm:p-3 overflow-y-auto lg:overflow-hidden ab-scroll">
          <!-- COLUMN 0: PERSISTENT CATEGORIZED PBR MATERIAL LIBRARY -->
          <aside id="rw-library-col" class="rounded-xl border border-[#1E2436] bg-[#090C14] flex flex-col min-h-[300px] lg:min-h-0 lg:h-full overflow-hidden"></aside>

          <!-- COLUMN 1: 3D MODEL VIEWPORT -->
          <section class="relative rounded-xl border border-[#F2B632]/38 bg-[#07090F] min-h-[380px] lg:min-h-0 lg:h-full overflow-hidden flex flex-col">
            <div id="rw-canvas-wrap" class="w-full h-full relative overflow-hidden">
              <div id="rw-model-drop" class="hidden absolute inset-3 z-30 rounded-xl border-2 border-dashed border-[#F2B632] bg-[#07090F]/92 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                <i data-lucide="upload-cloud" class="w-7 h-7 text-[#F2B632]"></i>
                <div class="text-xs font-semibold text-[#F4F6FB]">Drop 3D Model (.GLB / .OBJ / .FBX) or PBR .ZIP</div>
              </div>
              <div id="rw-mat-drop-banner" class="hidden absolute top-14 left-1/2 -translate-x-1/2 z-30 rounded-xl border border-[#F2B632] bg-[#0A0D16]/95 px-3 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.85)] flex items-center gap-2 pointer-events-none max-w-[90%]">
                <img id="rw-mat-drop-thumb" src="" alt="" class="w-5 h-5 rounded object-cover border border-[#F2B632]/60 shrink-0" />
                <span id="rw-mat-drop-label" class="text-[11px] font-semibold text-[#F5C95F] whitespace-nowrap truncate">Drop on segment</span>
              </div>
              <div id="rw-loading" class="hidden absolute inset-0 z-30 bg-[#07090F]/80 flex items-center justify-center">
                <div class="bg-[#111522] border border-[#2C344D] rounded-full px-4 py-2 flex items-center gap-2 text-xs text-[#F4F6FB]">
                  <i data-lucide="loader-2" class="w-3.5 h-3.5 text-[#F2B632] animate-spin"></i>
                  <span id="rw-loading-text">Loading model...</span>
                </div>
              </div>
            </div>
            <!-- Viewport Floating HUD Overlays -->
            <div id="rw-vp-hud" class="pointer-events-none absolute inset-0 z-10"></div>
          </section>

          <!-- COLUMN 2: YOUR TEXTURES + FISHEYE LENS CHOOSER -->
          <section id="rw-middle-col" class="flex flex-col gap-2.5 lg:h-full min-h-0"></section>

          <!-- COLUMN 3: CONFIGURE & EXPORT -->
          <section id="rw-right-col" class="flex flex-col gap-2.5 lg:h-full min-h-0"></section>
        </div>
      </div>

      <!-- TEXTURE GRID POPUP MODAL -->
      <div id="rw-grid-modal" class="hidden fixed inset-0 z-50 bg-[#04060B]/82 flex items-center justify-center p-4"></div>
    </div>
  `;

  const headerEl = root.querySelector('#rw-header') as HTMLElement;
  const libraryColEl = root.querySelector('#rw-library-col') as HTMLElement;
  const canvasWrap = root.querySelector('#rw-canvas-wrap') as HTMLElement;
  const vpHudEl = root.querySelector('#rw-vp-hud') as HTMLElement;
  const middleColEl = root.querySelector('#rw-middle-col') as HTMLElement;
  const rightColEl = root.querySelector('#rw-right-col') as HTMLElement;
  const gridModalEl = root.querySelector('#rw-grid-modal') as HTMLElement;
  const modelDropOverlay = root.querySelector('#rw-model-drop') as HTMLElement;
  const matDropBanner = root.querySelector('#rw-mat-drop-banner') as HTMLElement;
  const matDropThumb = root.querySelector('#rw-mat-drop-thumb') as HTMLImageElement;
  const matDropLabel = root.querySelector('#rw-mat-drop-label') as HTMLElement;
  const loadingOverlay = root.querySelector('#rw-loading') as HTMLElement;
  const loadingText = root.querySelector('#rw-loading-text') as HTMLElement;
  const modelFileInput = root.querySelector('#rw-model-input') as HTMLInputElement;
  const textureFileInput = root.querySelector('#rw-texture-input') as HTMLInputElement;

  const initialVpSettings: ViewportSettings = {
    showGrid: false,
    gridStyle: 'none',
    showGround: false,
    groundShadow: true,
    wireframe: false,
    autoRotate: false,
    autoRotateSpeed: 0.9,
    backgroundColor: STUDIO_SCENES[0].bg,
    lightingPreset: STUDIO_SCENES[0].lighting,
    cameraPreset: 'product-hero',
    cameraDistance: 3.85,
    previewMode: 'pbr',
  };

  const viewport = new ViewportEngine(canvasWrap, initialVpSettings, {
    onSurfaceClick: (hit) => {
      if (!hit) return;
      const z = resolveZoneFromHit(hit.mesh, hit.faceIndex, zones);
      if (!z) return;
      activeZoneId = z.id;
      const cfg = getActiveConfig();
      const idx = textures.findIndex((t) => t.id === cfg.textureId);
      if (idx >= 0) activeTextureIdx = idx;
      if (showPartGuide) applyCurrentWrapToModel();
      renderAllUI();
      showToast(`Selected part: ${z.name}`, 'info', 1400);
    },
    onContextLost: (lost) => {
      if (lost) showToast('WebGL context lost — recovering...', 'warning');
      else showToast('WebGL restored.', 'success', 1500);
    },
  });

  const materialManager = new RewrapMaterialManager(viewport.getMaxAnisotropy());

  function setLoading(active: boolean, msg = 'Working...'): void {
    loadingText.textContent = msg;
    loadingOverlay.classList.toggle('hidden', !active);
  }

  function applyCurrentWrapToModel(): void {
    if (!currentModelObj) return;
    materialManager.applyToModel(
      currentModelObj,
      zones,
      zoneConfigs,
      globalConfig,
      textureMap,
      showPartGuide,
      activeZoneId
    );
    viewport.requestRender();
  }

  function syncFisheyeCanvasOnly(): void {
    const lensCanvas = middleColEl.querySelector('#rw-lens-canvas') as HTMLCanvasElement | null;
    if (!lensCanvas) return;
    const tex = getActiveTexture();
    const cfg = getActiveConfig();
    renderFisheyeLensCanvas(lensCanvas, tex.canvas, {
      scale: cfg.scale,
      rotationDeg: cfg.rotationDeg,
      tintHex: cfg.tintHex,
    });
  }

  function assignMaterialToSegment(textureId: string, targetZoneId: string | 'all'): void {
    const idx = textures.findIndex((t) => t.id === textureId);
    if (idx < 0) return;
    const chosen = textures[idx];
    activeTextureIdx = idx;
    activeZoneId = targetZoneId;

    const applyToCfg = (cfg: ZoneWrapConfig) => {
      cfg.textureId = chosen.id;
      cfg.roughness = chosen.defaultRoughness;
      cfg.metallic = chosen.defaultMetallic;
      cfg.bumpDepth = chosen.defaultBump;
    };

    if (targetZoneId === 'all') {
      applyToCfg(globalConfig);
      for (const z of zones) {
        if (!zoneConfigs[z.id]) zoneConfigs[z.id] = { ...globalConfig };
        else applyToCfg(zoneConfigs[z.id]);
      }
    } else {
      if (!zoneConfigs[targetZoneId]) {
        zoneConfigs[targetZoneId] = { ...globalConfig };
      }
      applyToCfg(zoneConfigs[targetZoneId]);
    }

    if (showPartGuide) showPartGuide = false;
    applyCurrentWrapToModel();
    renderAllUI();

    const zoneLabel =
      targetZoneId === 'all'
        ? `All Parts (${zones.length})`
        : zones.find((z) => z.id === targetZoneId)?.name || 'Selected Part';
    showToast(`Assigned "${chosen.name}" to ${zoneLabel}`, 'success', 1900);
  }

  function clearMaterialDragState(): void {
    draggingTextureId = null;
    dragHoverZoneId = null;
    matDropBanner.classList.add('hidden');
    viewport.highlightZoneOverlay(null);
    const lightPanel = vpHudEl.querySelector('#rw-env-light-panel') as HTMLElement | null;
    if (lightPanel) {
      lightPanel.classList.remove('pointer-events-none', 'opacity-20');
      lightPanel.classList.add('pointer-events-auto');
    }
    rightColEl.querySelectorAll<HTMLElement>('[data-zone-pick]').forEach((el) => {
      el.classList.remove(
        'border-dashed',
        'border-[#F2B632]',
        'bg-[#F2B632]/25',
        'text-[#F5C95F]',
        'ring-1',
        'ring-[#F2B632]'
      );
    });
  }

  function setMaterialDraggingVisuals(active: boolean): void {
    const lightPanel = vpHudEl.querySelector('#rw-env-light-panel') as HTMLElement | null;
    if (lightPanel) {
      lightPanel.classList.toggle('pointer-events-none', active);
      lightPanel.classList.toggle('opacity-20', active);
      lightPanel.classList.toggle('pointer-events-auto', !active);
    }
    rightColEl.querySelectorAll<HTMLElement>('[data-zone-pick]').forEach((el) => {
      el.classList.toggle('border-dashed', active);
      if (active) {
        el.classList.add('border-[#F2B632]/65');
      } else {
        el.classList.remove('border-[#F2B632]/65', 'bg-[#F2B632]/25', 'ring-1', 'ring-[#F2B632]');
      }
    });
  }

  function selectTextureByIndex(index: number, applyDefaults = true): void {
    if (textures.length === 0) return;
    const wrapped = ((index % textures.length) + textures.length) % textures.length;
    activeTextureIdx = wrapped;
    const chosen = textures[wrapped];
    mutateActiveConfig((cfg) => {
      cfg.textureId = chosen.id;
      if (applyDefaults) {
        cfg.roughness = chosen.defaultRoughness;
        cfg.metallic = chosen.defaultMetallic;
        cfg.bumpDepth = chosen.defaultBump;
      }
    });
    if (showPartGuide) showPartGuide = false;
    applyCurrentWrapToModel();
    renderAllUI();
  }

  function resetZoneConfigsForCurrentZones(): void {
    const next: Record<string, ZoneWrapConfig> = {};
    zones.forEach((z, idx) => {
      // Give secondary/accent zones a complementary built-in texture on initial load for immediate polish
      const tex = idx === 0 || textures.length < 2 ? textures[activeTextureIdx] : textures[(activeTextureIdx + idx) % textures.length];
      next[z.id] = {
        ...globalConfig,
        textureId: tex.id,
        roughness: tex.defaultRoughness,
        metallic: tex.defaultMetallic,
        bumpDepth: tex.defaultBump,
      };
    });
    zoneConfigs = next;
  }

  function mountBuiltInModel(sampleId: SampleModelId): void {
    if (currentModelObj) {
      disposeObject3D(currentModelObj);
    }
    const preset = MODEL_PRESETS.find((m) => m.id === sampleId) || MODEL_PRESETS[0];
    activeModelPreset = sampleId;
    activeModelTitle = preset.title;
    activeModelFilename = `${preset.title.replace(/\s+/g, '_')}.glb`;

    const group = buildSampleModel(sampleId);
    currentModelObj = group;
    viewport.setModel(group);

    zones = splitModelIntoZones(group, {
      strategy: sampleId === 'torus-knot' || sampleId === 'studio-cube' ? 'spatial-clusters' : 'parts',
      targetZones: 3,
      surfaceAngleDeg: 45,
      defaultMaterialId: 'mat_default',
    });

    activeZoneId = 'all';
    wrapProjection = 'original';
    showPartGuide = false;
    resetZoneConfigsForCurrentZones();
    applyCurrentWrapToModel();
    viewport.applyCameraPreset('product-hero', 3.85, true);
    renderAllUI();
  }

  async function handleModelUpload(file: File): Promise<void> {
    setLoading(true, `Importing ${file.name}...`);
    try {
      const loaded = await loadModelFromFile(file);
      if (currentModelObj) {
        disposeObject3D(currentModelObj);
      }
      currentModelObj = loaded.object;
      viewport.setModel(loaded.object);

      activeModelPreset = 'custom';
      activeModelFilename = file.name;
      activeModelTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 26);

      // Automatically run our salvaged Mesh Geometry Analyzer (90° creases + normal clustering)
      const analyzed = analyzeAndSegmentMeshGeometry(loaded.object, {
        angleThresholdDeg: 88,
        normalWeight: 0.65,
        detectConcaveSeams: true,
        targetComponents: 0,
        defaultMaterialId: 'mat_default',
      });
      zones = analyzed.zones;
      activeZoneId = 'all';
      wrapProjection = 'original';
      showPartGuide = false;
      resetZoneConfigsForCurrentZones();
      applyCurrentWrapToModel();
      viewport.applyCameraPreset('product-hero', 3.9, true);
      renderAllUI();
      showToast(
        `Loaded "${activeModelTitle}" (${zones.length} logical parts ready to rewrap).`,
        'success',
        3000
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not import 3D model.', 'error', 4200);
    } finally {
      setLoading(false);
      modelFileInput.value = '';
    }
  }

  async function handleTextureFilesUpload(fileList: FileList | File[]): Promise<void> {
    const files = Array.from(fileList).filter(
      (f) =>
        /\.(png|jpe?g|webp|svg|zip)$/i.test(f.name) ||
        f.type.startsWith('image/') ||
        f.type === 'application/zip' ||
        f.type === 'application/x-zip-compressed'
    );
    if (files.length === 0) {
      showToast('Drop PNG, JPG, WEBP, PBR map sets, or a .ZIP material pack.', 'warning', 2800);
      return;
    }

    const hasZipOrPbr = files.some((f) => /\.zip$/i.test(f.name)) || files.length >= 2;
    if (hasZipOrPbr) setLoading(true, 'Unpacking PBR / ZIP textures...');

    try {
      const loadedItems = await loadUploadedTextureInputs(files);
      for (const item of loadedItems) {
        textures.push(item);
        textureMap.set(item.id, item);
      }

      if (loadedItems.length > 0) {
        persistCustomTextures(textures);
        selectTextureByIndex(textures.length - 1, true);
        const last = loadedItems[loadedItems.length - 1];
        if (loadedItems.length === 1 && last.pbrMaps) {
          showToast(
            `Applied PBR pack "${last.name}" (${last.pbrMaps.channels.join(' · ')}) to Library & Model.`,
            'success',
            3200
          );
        } else if (loadedItems.length === 1) {
          showToast(`Added "${last.name}" to Material Library & Lens.`, 'success', 2400);
        } else {
          showToast(`Added ${loadedItems.length} custom PBR materials to Library.`, 'success', 2600);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load texture / PBR ZIP.', 'error', 3800);
    } finally {
      setLoading(false);
      textureFileInput.value = '';
    }
  }

  function getFilteredLibraryTextures(): RewrapTextureItem[] {
    const q = librarySearchQuery.trim().toLowerCase();
    return textures.filter((item) => {
      if (activeLibraryCategory !== 'all' && item.group !== activeLibraryCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    });
  }

  function renderLibrarySwatchesOnly(): void {
    const gridEl = libraryColEl.querySelector('#rw-lib-grid') as HTMLElement | null;
    if (!gridEl) return;
    const activeTex = getActiveTexture();
    const filtered = getFilteredLibraryTextures();

    if (filtered.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-2 py-8 px-3 text-center space-y-1.5">
          <div class="text-[11px] font-medium text-[#98A2BC]">No matching PBR materials</div>
          <button id="rw-lib-clear-filter" class="text-[10.5px] text-[#F2B632] hover:underline cursor-pointer">Show all materials</button>
        </div>
      `;
      gridEl.querySelector('#rw-lib-clear-filter')?.addEventListener('click', () => {
        librarySearchQuery = '';
        activeLibraryCategory = 'all';
        try {
          window.localStorage.setItem(LIB_CATEGORY_KEY, 'all');
        } catch {
          // ignore
        }
        renderLibraryColumn();
        refreshIcons(libraryColEl);
      });
      return;
    }

    gridEl.innerHTML = filtered
      .map((item) => {
        const active = item.id === activeTex.id;
        const mPct = Math.round(item.defaultMetallic * 100);
        const rPct = Math.round(item.defaultRoughness * 100);
        return `
          <div
            draggable="true"
            data-lib-tex-id="${escapeHtml(item.id)}"
            title="Click to apply or drag onto any 3D model segment"
            class="group relative rounded-xl border p-1.5 bg-[#0C101B] hover:bg-[#121728] cursor-grab active:cursor-grabbing select-none transition-colors ${
              active
                ? 'border-[#F2B632] bg-[#F2B632]/10'
                : 'border-[#1E2436] hover:border-[#49557A]'
            }"
          >
            <div class="relative aspect-square w-full rounded-lg overflow-hidden border border-[#1B2133] bg-[#07090F]">
              <img
                src="${item.previewDataUrl}"
                alt="${escapeHtml(item.name)}"
                draggable="false"
                class="w-full h-full object-cover pointer-events-none group-hover:scale-105 transition-transform duration-150"
              />
              <div class="absolute top-1 left-1 opacity-0 group-hover:opacity-100 transition-opacity bg-[#090C14]/88 rounded p-0.5 text-[#F2B632] pointer-events-none">
                <i data-lucide="grip-vertical" class="w-2.5 h-2.5"></i>
              </div>
              ${
                item.source === 'uploaded'
                  ? `<button data-lib-del="${escapeHtml(item.id)}" title="Remove custom material" class="absolute top-1 right-1 w-4 h-4 rounded bg-[#090C14]/90 hover:bg-[#F0544F] text-[#A8B2CC] hover:text-white flex items-center justify-center cursor-pointer transition-colors"><i data-lucide="x" class="w-2.5 h-2.5"></i></button>`
                  : ''
              }
            </div>
            <div class="mt-1.5 px-0.5">
              <div class="text-[10.5px] font-semibold leading-tight truncate ${
                active ? 'text-[#F5C95F]' : 'text-[#E6EBF7]'
              }">${escapeHtml(item.name)}</div>
              <div class="font-mono-num text-[9px] text-[#7A85A3] mt-0.5 truncate">M ${mPct}% · R ${rPct}%</div>
            </div>
          </div>
        `;
      })
      .join('');

    refreshIcons(gridEl);

    gridEl.querySelectorAll<HTMLElement>('[data-lib-tex-id]').forEach((card) => {
      const texId = card.dataset.libTexId || '';
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement)?.closest('[data-lib-del]')) return;
        const idx = textures.findIndex((t) => t.id === texId);
        if (idx >= 0) selectTextureByIndex(idx, true);
      });

      card.addEventListener('dragstart', (e) => {
        const tex = textureMap.get(texId);
        if (!tex) return;
        draggingTextureId = tex.id;
        dragHoverZoneId = null;
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData('application/x-assetbench-material', tex.id);
          e.dataTransfer.setData('text/plain', tex.name);
        }
        card.classList.add('opacity-55');
        setMaterialDraggingVisuals(true);
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('opacity-55');
        clearMaterialDragState();
      });
    });

    gridEl.querySelectorAll<HTMLButtonElement>('[data-lib-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const delId = btn.dataset.libDel;
        const idx = textures.findIndex((t) => t.id === delId);
        if (idx >= 0 && textures.length > 1) {
          textures.splice(idx, 1);
          if (delId) textureMap.delete(delId);
          persistCustomTextures(textures);
          activeTextureIdx = Math.min(activeTextureIdx, textures.length - 1);
          selectTextureByIndex(activeTextureIdx, false);
        }
      });
    });
  }

  function renderLibraryColumn(): void {
    const hasCustom = textures.some((t) => t.group === 'custom');
    const categories = PBR_MATERIAL_CATEGORIES.filter((c) => c.id !== 'custom' || hasCustom);
    if (activeLibraryCategory === 'custom' && !hasCustom) {
      activeLibraryCategory = 'all';
    }

    libraryColEl.innerHTML = `
      <!-- Library Header -->
      <div class="px-3 py-2.5 border-b border-[#1D2335] bg-[#0B0E16] flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-baseline gap-1.5 min-w-0">
          <span class="text-[11px] font-extrabold tracking-[0.07em] text-[#F4F6FB] whitespace-nowrap">PBR LIBRARY</span>
          <span class="font-mono-num text-[10.5px] font-semibold text-[#F2B632]">${textures.length}</span>
        </div>
        <button id="rw-lib-upload-btn" title="Add custom PBR image material" class="h-6 px-2 rounded-md border border-[#F2B632]/45 bg-[#F2B632]/12 hover:bg-[#F2B632]/22 text-[#F5C95F] text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors">
          <i data-lucide="plus" class="w-3 h-3"></i>
          <span>Add</span>
        </button>
      </div>

      <!-- Search + Category Filter Tabs -->
      <div class="p-2.5 pb-2 space-y-2 border-b border-[#181E2E] shrink-0">
        <div class="relative">
          <i data-lucide="search" class="w-3 h-3 text-[#6E7896] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
          <input
            id="rw-lib-search"
            type="text"
            value="${escapeHtml(librarySearchQuery)}"
            placeholder="Filter metals, woods, fabrics..."
            class="w-full h-7 pl-7 pr-2.5 rounded-lg bg-[#0D111C] border border-[#22293D] focus:border-[#F2B632] focus:outline-none text-[10.5px] text-[#E6EBF7] placeholder:text-[#646F8C]"
          />
        </div>

        <div class="flex flex-wrap gap-1">
          ${categories
            .map((cat) => {
              const active = activeLibraryCategory === cat.id;
              const count =
                cat.id === 'all'
                  ? textures.length
                  : textures.filter((t) => t.group === cat.id).length;
              return `
                <button data-lib-cat="${cat.id}" class="h-6 px-2 rounded-md border text-[10px] whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-[#F2B632] bg-[#F2B632]/16 text-[#F5C95F] font-semibold'
                    : 'border-[#1E2436] bg-[#0C101B] text-[#98A2BC] hover:text-[#F4F6FB] hover:border-[#394463]'
                }">${cat.label} <span class="font-mono-num text-[9px] opacity-75">${count}</span></button>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Scrollable 2-Column Draggable PBR Material Grid -->
      <div id="rw-lib-grid" class="flex-1 min-h-0 overflow-y-auto ab-scroll p-2.5 grid grid-cols-2 gap-2 content-start"></div>

      <!-- Persistent Drag-and-Drop Hint Footer -->
      <div class="px-3 py-2 border-t border-[#181E2E] bg-[#0B0E16] flex items-center justify-between text-[9.5px] font-mono-num text-[#7A85A3] shrink-0">
        <span class="truncate">Drag swatch onto 3D segment</span>
        <span class="text-[#F2B632] shrink-0">PBR</span>
      </div>
    `;

    renderLibrarySwatchesOnly();

    libraryColEl.querySelector('#rw-lib-upload-btn')?.addEventListener('click', () => {
      textureFileInput.click();
    });

    const searchInput = libraryColEl.querySelector('#rw-lib-search') as HTMLInputElement | null;
    searchInput?.addEventListener('input', () => {
      librarySearchQuery = searchInput.value;
      renderLibrarySwatchesOnly();
    });

    libraryColEl.querySelectorAll<HTMLButtonElement>('[data-lib-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextCat = (btn.dataset.libCat || 'all') as 'all' | PBRMaterialGroup;
        activeLibraryCategory = nextCat;
        try {
          window.localStorage.setItem(LIB_CATEGORY_KEY, nextCat);
        } catch {
          // ignore
        }
        renderLibraryColumn();
        refreshIcons(libraryColEl);
      });
    });
  }

  function renderHeader(): void {
    const isCustom = activeModelPreset === 'custom';
    headerEl.innerHTML = `
      <div class="flex items-center gap-3.5 min-w-0">
        <!-- Brand Mark (matching AssetBench hex icon + ASSET BENCH lockup) -->
        <div class="flex items-center gap-2.5 shrink-0">
          <div class="w-8 h-8 rounded-lg bg-[#141926] border border-[#F2B632]/40 flex items-center justify-center shadow-[0_0_16px_rgba(242,182,50,0.16)]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2.4L20.4 7.2V16.8L12 21.6L3.6 16.8V7.2L12 2.4Z" stroke="#F2B632" stroke-width="1.8" fill="rgba(242,182,50,0.12)" />
              <path d="M12 12L20.4 7.2M12 12L3.6 7.2M12 12V21.6" stroke="#F0544F" stroke-width="1.6" />
              <circle cx="12" cy="12" r="2.2" fill="#F2B632" />
            </svg>
          </div>
          <div class="text-[14px] font-extrabold tracking-[0.06em] whitespace-nowrap select-none">
            <span class="text-[#F4F6FB]">ASSET</span><span class="text-[#F0544F] ml-1">BENCH</span>
          </div>
        </div>

        <div class="h-6 w-px bg-[#22293D] shrink-0 hidden sm:block"></div>

        <div class="min-w-0 hidden sm:block">
          <div class="text-[16px] font-extrabold tracking-[0.05em] text-[#F4F6FB] leading-none truncate">MODEL TEXTURE REWRAPPER</div>
          <div class="font-mono-num text-[9px] tracking-[0.22em] text-[#F2B632] font-semibold mt-1 leading-none">ASSETBENCH.CO.UK</div>
        </div>
      </div>

      <!-- Right Segmented Model Selector Pill Bar -->
      <nav class="flex items-center gap-0.5 bg-[#080A11] border border-[#1E2436] rounded-xl p-1 overflow-x-auto max-w-full">
        ${MODEL_PRESETS.map((m) => {
          const active = activeModelPreset === m.id;
          return `
            <button data-model-preset="${m.id}" class="h-7 px-2.5 rounded-lg border text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              active
                ? 'border-[#F2B632] bg-[#F2B632]/14 text-[#F5C95F] font-semibold'
                : 'border-transparent text-[#98A2BC] hover:text-[#F4F6FB] hover:bg-[#141926]'
            }">
              <i data-lucide="${m.icon}" class="w-3.5 h-3.5"></i>
              <span>${m.label}</span>
            </button>
          `;
        }).join('')}
        <button id="rw-upload-model-btn" class="h-7 px-2.5 rounded-lg border text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          isCustom
            ? 'border-[#F2B632] bg-[#F2B632]/14 text-[#F5C95F] font-semibold'
            : 'border-transparent text-[#98A2BC] hover:text-[#F4F6FB] hover:bg-[#141926]'
        }" title="Import your own GLB, GLTF, OBJ, or FBX model">
          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
          <span>${isCustom ? escapeHtml(activeModelTitle.slice(0, 12)) : 'Import GLB'}</span>
        </button>
      </nav>
    `;

    headerEl.querySelectorAll<HTMLButtonElement>('[data-model-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.modelPreset as SampleModelId;
        mountBuiltInModel(id);
      });
    });

    headerEl.querySelector('#rw-upload-model-btn')?.addEventListener('click', () => {
      modelFileInput.click();
    });
  }

  function renderViewportHud(): void {
    const tex = getActiveTexture();
    const activeZone = activeZoneId === 'all' ? null : zones.find((z) => z.id === activeZoneId);
    const activePartLabel = activeZone ? activeZone.name : `All Parts (${zones.length})`;
    const ambPct = Math.round(envLighting.ambientIntensity * 100);
    const azDeg = Math.round(envLighting.lightAzimuthDeg);
    const elDeg = Math.round(envLighting.lightElevationDeg);
    const keyPct = Math.round(envLighting.keyIntensity * 100);
    const azRad = THREE.MathUtils.degToRad(azDeg - 90);
    const dotX = (10 + Math.cos(azRad) * 6.5).toFixed(2);
    const dotY = (10 + Math.sin(azRad) * 6.5).toFixed(2);

    vpHudEl.innerHTML = `
      <!-- Top-Left Model Badge (matches "Premium T-Shirt / £15.00 · L · Jet Black") -->
      <div class="absolute top-3 left-3 bg-[#0A0D16]/90 border border-[#242B3E] rounded-xl px-3 py-2 max-w-[205px] pointer-events-auto">
        <div class="text-[12.5px] font-bold text-[#F4F6FB] leading-tight truncate">${escapeHtml(activeModelTitle)}</div>
        <div class="text-[10.5px] font-mono-num mt-0.5 truncate">
          <span class="text-[#F2B632] font-semibold">${escapeHtml(activePartLabel)}</span>
          <span class="text-[#6F7996]"> · ${escapeHtml(tex.name)}</span>
        </div>
      </div>

      <!-- Top-Right Capsule + Floating Environment Lighting Toggle -->
      <div class="pointer-events-auto absolute top-3 right-3 flex items-center gap-1.5">
        <button id="rw-light-toggle-top" title="Toggle Environment Lighting Panel" class="h-6 px-2 rounded-lg border text-[10px] font-mono-num flex items-center gap-1.5 cursor-pointer transition-colors ${
          lightingPanelOpen
            ? 'bg-[#F2B632]/18 border-[#F2B632] text-[#F5C95F] font-semibold'
            : 'bg-[#0A0D16]/92 border-[#F2B632]/45 text-[#E8D090] hover:border-[#F2B632]'
        }">
          <i data-lucide="sun" class="w-3 h-3"></i>
          <span>Lighting</span>
        </button>
      </div>

      ${
        lightingPanelOpen
          ? `
        <!-- Floating Environment Lighting Panel (solid obsidian surface, zero blur over WebGL) -->
        <div id="rw-env-light-panel" class="pointer-events-auto absolute top-11 right-3 z-20 w-[214px] rounded-xl bg-[#0A0D16]/95 border border-[#F2B632]/45 p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.82)] space-y-2">
          <div class="flex items-center justify-between gap-1.5 pb-1.5 border-b border-[#1D2335]">
            <div class="flex items-center gap-1.5 min-w-0">
              <i data-lucide="sun" class="w-3.5 h-3.5 text-[#F2B632] shrink-0"></i>
              <span class="text-[10px] font-extrabold tracking-[0.07em] text-[#F4F6FB] uppercase truncate">Environment Lighting</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button id="rw-light-reset" title="Reset environment lighting" class="w-5 h-5 rounded bg-[#131826] border border-[#242B3E] hover:border-[#F2B632] text-[#8E98B3] hover:text-[#F2B632] flex items-center justify-center cursor-pointer transition-colors">
                <i data-lucide="rotate-ccw" class="w-2.5 h-2.5"></i>
              </button>
              <button id="rw-light-close" title="Close lighting panel" class="w-5 h-5 rounded bg-[#131826] border border-[#242B3E] hover:border-[#F0544F] text-[#8E98B3] hover:text-[#F4F6FB] flex items-center justify-center cursor-pointer transition-colors">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          </div>

          <!-- Ambient Intensity Slider -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#98A2BC]">Ambient Intensity</span>
              <span id="rw-env-amb-val" class="font-mono-num text-[#F2B632] font-semibold">${ambPct}%</span>
            </div>
            <input id="rw-env-amb" type="range" min="0" max="200" step="5" value="${ambPct}" class="ab-grad-slider" />
          </div>

          <!-- Global Light Direction (Azimuth) Slider + Mini Compass -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#98A2BC] flex items-center gap-1.5">
                <svg width="14" height="14" viewBox="0 0 20 20" class="shrink-0" aria-hidden="true">
                  <circle cx="10" cy="10" r="8" fill="#0F1422" stroke="#2D3652" stroke-width="1.3" />
                  <circle cx="10" cy="10" r="1.5" fill="#64708F" />
                  <line id="rw-env-compass-line" x1="10" y1="10" x2="${dotX}" y2="${dotY}" stroke="#F2B632" stroke-width="1.4" stroke-linecap="round" />
                  <circle id="rw-env-compass-dot" cx="${dotX}" cy="${dotY}" r="2.4" fill="#F2B632" />
                </svg>
                <span>Light Direction</span>
              </span>
              <span id="rw-env-az-val" class="font-mono-num text-[#E6EBF7] font-semibold">${azDeg}°</span>
            </div>
            <input id="rw-env-az" type="range" min="0" max="360" step="5" value="${azDeg}" class="ab-grad-slider" />
          </div>

          <!-- Global Light Elevation Slider -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#98A2BC]">Light Elevation</span>
              <span id="rw-env-el-val" class="font-mono-num text-[#E6EBF7] font-semibold">${elDeg}°</span>
            </div>
            <input id="rw-env-el" type="range" min="10" max="85" step="1" value="${elDeg}" class="ab-grad-slider" />
          </div>

          <!-- Key Light Strength Slider -->
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10px]">
              <span class="text-[#98A2BC]">Key Strength</span>
              <span id="rw-env-key-val" class="font-mono-num text-[#E6EBF7] font-semibold">${keyPct}%</span>
            </div>
            <input id="rw-env-key" type="range" min="25" max="200" step="5" value="${keyPct}" class="ab-grad-slider" />
          </div>
        </div>
      `
          : ''
      }

      <!-- Bottom 2-Row Floating Control Dock (matches Ghost/Hanger/Flat/360° + Scene/Move art/PNG) -->
      <div class="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#0A0D16]/94 border border-[#F2B632]/35 rounded-xl px-2.5 py-1.5 shadow-[0_12px_30px_rgba(0,0,0,0.7)] flex flex-col items-center gap-1.5 max-w-[94%]">
        <div class="flex items-center gap-1">
          ${(['original', 'box', 'cylindrical'] as UVWrapProjection[])
            .map((mode) => {
              const active = wrapProjection === mode;
              return `
                <button data-uv-proj="${mode}" class="h-6 px-2.5 rounded-md border text-[10.5px] whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-[#F2B632] bg-[#F2B632]/15 text-[#F5C95F] font-semibold'
                    : 'border-transparent text-[#A8B2CC] hover:text-[#F4F6FB]'
                }">${PROJECTION_LABELS[mode]}</button>
              `;
            })
            .join('')}
          <span class="h-3.5 w-px bg-[#262E44] mx-0.5"></span>
          <button id="rw-spin-btn" class="h-6 px-2.5 rounded-md border text-[10.5px] whitespace-nowrap cursor-pointer transition-colors ${
            autoSpin
              ? 'border-[#F2B632] bg-[#F2B632]/15 text-[#F5C95F] font-semibold'
              : 'border-transparent text-[#A8B2CC] hover:text-[#F4F6FB]'
          }">360° 3D</button>
        </div>
        <div class="flex items-center gap-3 text-[10px] text-[#98A2BC]">
          <button id="rw-scene-btn" class="flex items-center gap-1 hover:text-[#F4F6FB] cursor-pointer whitespace-nowrap">
            <i data-lucide="image" class="w-3 h-3"></i>
            <span>Scene</span>
          </button>
          <button id="rw-light-toggle-dock" class="flex items-center gap-1 hover:text-[#F4F6FB] cursor-pointer whitespace-nowrap ${
            lightingPanelOpen ? 'text-[#F2B632] font-semibold' : ''
          }">
            <i data-lucide="sun" class="w-3 h-3"></i>
            <span>Lights</span>
          </button>
          <button id="rw-guide-btn" class="flex items-center gap-1 hover:text-[#F4F6FB] cursor-pointer whitespace-nowrap ${
            showPartGuide ? 'text-[#F2B632] font-semibold' : ''
          }">
            <i data-lucide="layers" class="w-3 h-3"></i>
            <span>${showPartGuide ? 'Guide On' : 'Parts'}</span>
          </button>
          <button id="rw-png-btn" class="flex items-center gap-1 hover:text-[#F4F6FB] cursor-pointer whitespace-nowrap">
            <i data-lucide="camera" class="w-3 h-3"></i>
            <span>PNG</span>
          </button>
        </div>
      </div>
    `;

    const toggleLightingPanel = () => {
      lightingPanelOpen = !lightingPanelOpen;
      renderViewportHud();
      refreshIcons(vpHudEl);
    };

    vpHudEl.querySelector('#rw-light-toggle-top')?.addEventListener('click', toggleLightingPanel);
    vpHudEl.querySelector('#rw-light-toggle-dock')?.addEventListener('click', toggleLightingPanel);

    const lightPanelEl = vpHudEl.querySelector('#rw-env-light-panel') as HTMLElement | null;
    if (lightPanelEl) {
      // Prevent dragging sliders inside the floating panel from rotating/zooming the 3D viewport
      lightPanelEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      lightPanelEl.addEventListener('wheel', (e) => e.stopPropagation());

      lightPanelEl.querySelector('#rw-light-close')?.addEventListener('click', () => {
        lightingPanelOpen = false;
        renderViewportHud();
        refreshIcons(vpHudEl);
      });

      lightPanelEl.querySelector('#rw-light-reset')?.addEventListener('click', () => {
        envLighting = {
          ambientIntensity: 1.0,
          lightAzimuthDeg: 45,
          lightElevationDeg: 48,
          keyIntensity: 1.0,
        };
        viewport.setEnvironmentLighting(envLighting);
        renderViewportHud();
        refreshIcons(vpHudEl);
      });

      const ambInput = lightPanelEl.querySelector('#rw-env-amb') as HTMLInputElement | null;
      ambInput?.addEventListener('input', () => {
        const pct = Number(ambInput.value);
        envLighting.ambientIntensity = pct / 100;
        const lbl = lightPanelEl.querySelector('#rw-env-amb-val');
        if (lbl) lbl.textContent = `${pct}%`;
        viewport.setEnvironmentLighting({ ambientIntensity: envLighting.ambientIntensity });
      });

      const azInput = lightPanelEl.querySelector('#rw-env-az') as HTMLInputElement | null;
      azInput?.addEventListener('input', () => {
        const deg = Number(azInput.value);
        envLighting.lightAzimuthDeg = deg;
        const lbl = lightPanelEl.querySelector('#rw-env-az-val');
        if (lbl) lbl.textContent = `${deg}°`;
        const rad = THREE.MathUtils.degToRad(deg - 90);
        const nx = (10 + Math.cos(rad) * 6.5).toFixed(2);
        const ny = (10 + Math.sin(rad) * 6.5).toFixed(2);
        const line = lightPanelEl.querySelector('#rw-env-compass-line');
        const dot = lightPanelEl.querySelector('#rw-env-compass-dot');
        if (line) {
          line.setAttribute('x2', nx);
          line.setAttribute('y2', ny);
        }
        if (dot) {
          dot.setAttribute('cx', nx);
          dot.setAttribute('cy', ny);
        }
        viewport.setEnvironmentLighting({ lightAzimuthDeg: deg });
      });

      const elInput = lightPanelEl.querySelector('#rw-env-el') as HTMLInputElement | null;
      elInput?.addEventListener('input', () => {
        const deg = Number(elInput.value);
        envLighting.lightElevationDeg = deg;
        const lbl = lightPanelEl.querySelector('#rw-env-el-val');
        if (lbl) lbl.textContent = `${deg}°`;
        viewport.setEnvironmentLighting({ lightElevationDeg: deg });
      });

      const keyInput = lightPanelEl.querySelector('#rw-env-key') as HTMLInputElement | null;
      keyInput?.addEventListener('input', () => {
        const pct = Number(keyInput.value);
        envLighting.keyIntensity = pct / 100;
        const lbl = lightPanelEl.querySelector('#rw-env-key-val');
        if (lbl) lbl.textContent = `${pct}%`;
        viewport.setEnvironmentLighting({ keyIntensity: envLighting.keyIntensity });
      });
    }

    vpHudEl.querySelectorAll<HTMLButtonElement>('[data-uv-proj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.uvProj as UVWrapProjection;
        wrapProjection = mode;
        if (currentModelObj) {
          applyUVProjectionToModel(currentModelObj, mode);
          applyCurrentWrapToModel();
        }
        renderViewportHud();
        refreshIcons(vpHudEl);
      });
    });

    vpHudEl.querySelector('#rw-spin-btn')?.addEventListener('click', () => {
      autoSpin = !autoSpin;
      const sc = STUDIO_SCENES[sceneIndex];
      viewport.applyViewportSettings(
        {
          ...initialVpSettings,
          backgroundColor: sc.bg,
          lightingPreset: sc.lighting,
          autoRotate: autoSpin,
        },
        false
      );
      renderViewportHud();
      refreshIcons(vpHudEl);
    });

    vpHudEl.querySelector('#rw-scene-btn')?.addEventListener('click', () => {
      sceneIndex = (sceneIndex + 1) % STUDIO_SCENES.length;
      const sc = STUDIO_SCENES[sceneIndex];
      viewport.applyViewportSettings(
        {
          ...initialVpSettings,
          backgroundColor: sc.bg,
          lightingPreset: sc.lighting,
          autoRotate: autoSpin,
        },
        false
      );
      renderMiddleColumn();
      refreshIcons(middleColEl);
      showToast(`Studio backdrop: ${sc.name}`, 'info', 1300);
    });

    vpHudEl.querySelector('#rw-guide-btn')?.addEventListener('click', () => {
      showPartGuide = !showPartGuide;
      applyCurrentWrapToModel();
      renderViewportHud();
      refreshIcons(vpHudEl);
    });

    vpHudEl.querySelector('#rw-png-btn')?.addEventListener('click', () => {
      const dataUrl = viewport.captureImage('png');
      triggerDownload(dataUrlToBlob(dataUrl), `${sanitizeFilename(activeModelTitle)}-rewrap.png`);
      showToast('Downloaded viewport PNG snapshot.', 'success', 1800);
    });
  }

  function renderMiddleColumn(): void {
    const tex = getActiveTexture();
    const cfg = getActiveConfig();
    const scalePct = Math.round(cfg.scale * 100);
    const sc = STUDIO_SCENES[sceneIndex];

    middleColEl.innerHTML = `
      <!-- Header Row: YOUR TEXTURES 1/8 + Quick Dropdown + Lens/Grid Toggle -->
      <div class="flex items-center justify-between gap-2 shrink-0">
        <div class="flex items-baseline gap-2 min-w-0">
          <span class="text-[11.5px] font-extrabold tracking-[0.07em] text-[#F4F6FB] whitespace-nowrap">YOUR TEXTURES</span>
          <span class="font-mono-num text-[11px] font-semibold text-[#F2B632]">${activeTextureIdx + 1}/${textures.length}</span>
        </div>

        <div class="flex items-center gap-1.5 shrink-0 relative">
          <!-- Thumbnail Dropdown Selector -->
          <div class="relative">
            <button id="rw-tex-dd-btn" class="h-7 px-2 rounded-lg bg-[#090C14] border border-[#242B3E] hover:border-[#F2B632]/65 flex items-center gap-1.5 text-[10.5px] text-[#E6EBF7] cursor-pointer transition-colors">
              <img src="${tex.previewDataUrl}" alt="${escapeHtml(tex.name)}" class="w-4 h-4 rounded object-cover border border-[#2D354D]" />
              <span class="max-w-[74px] truncate font-medium">${escapeHtml(tex.name)}</span>
              <i data-lucide="chevron-down" class="w-3 h-3 text-[#8E98B3]"></i>
            </button>
            ${
              dropdownOpen
                ? `
              <div class="absolute right-0 top-8 z-30 w-52 max-h-60 overflow-y-auto ab-scroll bg-[#0E121E] border border-[#F2B632]/45 rounded-xl p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.85)] space-y-0.5">
                ${textures
                  .map((item, idx) => {
                    const active = item.id === tex.id;
                    return `
                      <button data-dd-tex="${idx}" class="w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left text-[11px] cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#F2B632]/16 text-[#F5C95F] font-semibold'
                          : 'text-[#C8D0E4] hover:bg-[#171D2E]'
                      }">
                        <img src="${item.previewDataUrl}" alt="${escapeHtml(item.name)}" class="w-5 h-5 rounded object-cover border border-[#2A3248] shrink-0" />
                        <span class="truncate flex-1">${escapeHtml(item.name)}</span>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
                : ''
            }
          </div>

          <!-- Lens | Grid Toggle -->
          <div class="flex items-center bg-[#090C14] border border-[#242B3E] rounded-lg p-0.5">
            <button id="rw-mode-lens" class="h-6 px-2 rounded-md text-[10.5px] flex items-center gap-1 cursor-pointer transition-colors ${
              !gridModalOpen
                ? 'bg-[#F2B632]/18 border border-[#F2B632]/75 text-[#F5C95F] font-semibold'
                : 'border border-transparent text-[#8E98B3] hover:text-[#F4F6FB]'
            }">
              <i data-lucide="eye" class="w-3 h-3"></i>
              <span>Lens</span>
            </button>
            <button id="rw-mode-grid" class="h-6 px-2 rounded-md text-[10.5px] flex items-center gap-1 cursor-pointer transition-colors ${
              gridModalOpen
                ? 'bg-[#F2B632]/18 border border-[#F2B632]/75 text-[#F5C95F] font-semibold'
                : 'border border-transparent text-[#8E98B3] hover:text-[#F4F6FB]'
            }">
              <i data-lucide="layout-grid" class="w-3 h-3"></i>
              <span>Grid</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Optical Fisheye Lens Chooser Card -->
      <div id="rw-lens-stage" class="flex-1 min-h-[260px] rounded-2xl border border-[#F2B632]/30 bg-gradient-to-b from-[#0E1322] via-[#0B0F1A] to-[#080B13] relative flex items-center justify-center px-3 overflow-hidden select-none">
        <!-- Left Arrow -->
        <button id="rw-prev-tex" title="Previous texture" class="w-8 h-8 rounded-full bg-[#121726] hover:bg-[#1C2338] border border-[#2A324A] hover:border-[#F2B632] text-[#D7DFEF] hover:text-[#F2B632] flex items-center justify-center shrink-0 cursor-pointer transition-colors z-10">
          <i data-lucide="chevron-left" class="w-4 h-4"></i>
        </button>

        <!-- Circular Optical Fisheye Lens Orb (Click opens Grid Popup; Scroll/Swipe cycles textures!) -->
        <div id="rw-lens-trigger" title="Click to open Texture Grid · Scroll or swipe to cycle" class="mx-4 sm:mx-6 w-[210px] h-[210px] sm:w-[228px] sm:h-[228px] rounded-full relative cursor-pointer group shrink-0 flex items-center justify-center">
          <div class="absolute -inset-1.5 rounded-full bg-gradient-to-br from-[#9DBCE8]/20 via-transparent to-[#F2B632]/15 pointer-events-none"></div>
          <canvas id="rw-lens-canvas" width="300" height="300" class="w-full h-full rounded-full shadow-[0_18px_46px_rgba(0,0,0,0.82),0_0_0_1px_rgba(165,190,230,0.28)] group-hover:shadow-[0_18px_46px_rgba(0,0,0,0.82),0_0_0_2px_rgba(242,182,50,0.75)] transition-transform duration-200 group-hover:scale-[1.02]"></canvas>
          <div class="pointer-events-none absolute inset-0 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            <span class="bg-[#090C14]/88 border border-[#F2B632]/65 text-[#F5C95F] text-[10px] font-semibold px-2.5 py-1 rounded-full">Open Grid</span>
          </div>
        </div>

        <!-- Right Arrow -->
        <button id="rw-next-tex" title="Next texture" class="w-8 h-8 rounded-full bg-[#121726] hover:bg-[#1C2338] border border-[#2A324A] hover:border-[#F2B632] text-[#D7DFEF] hover:text-[#F2B632] flex items-center justify-center shrink-0 cursor-pointer transition-colors z-10">
          <i data-lucide="chevron-right" class="w-4 h-4"></i>
        </button>

        <!-- Bottom-Left Texture Name + Bottom-Right Interaction Hint -->
        <div class="absolute bottom-2.5 left-3.5 text-[11px] font-bold text-[#F2B632] truncate max-w-[46%]">${escapeHtml(tex.name)}</div>
        <div class="absolute bottom-2.5 right-3.5 font-mono-num text-[10px] text-[#7A85A3]">Scroll / swipe lens</div>
      </div>

      <!-- Wrap Scale Slider Card (matches Print Scale bar) -->
      <div class="rounded-xl border border-[#1E2436] bg-[#090C14] px-3 py-2.5 space-y-1.5 shrink-0">
        <div class="flex items-center gap-2.5">
          <span class="text-[11px] text-[#98A2BC] whitespace-nowrap">Wrap Scale</span>
          <input id="rw-scale" type="range" min="35" max="400" step="5" value="${scalePct}" class="ab-grad-slider flex-1" />
          <span id="rw-scale-val" class="font-mono-num text-[11px] font-semibold text-[#F2B632] w-9 text-right">${scalePct}%</span>
          <button id="rw-mirror-btn" title="Toggle mirrored seamless tiling" class="h-6 px-2 rounded-md border text-[10px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
            cfg.mirrored
              ? 'border-[#F2B632] bg-[#F2B632]/15 text-[#F5C95F] font-semibold'
              : 'border-[#272F45] bg-[#0E121E] text-[#98A2BC] hover:text-[#F4F6FB]'
          }">
            <span class="w-2.5 h-2.5 rounded-[2px] border ${cfg.mirrored ? 'border-[#F2B632] bg-[#F2B632]' : 'border-[#646F8C]'} inline-block"></span>
            <span>Mirror</span>
          </button>
          <button id="rw-reset-wrap" title="Reset texture scale & rotation" class="h-6 w-6 rounded-md border border-[#272F45] bg-[#0E121E] hover:border-[#F2B632] text-[#98A2BC] hover:text-[#F2B632] flex items-center justify-center cursor-pointer transition-colors">
            <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
          </button>
        </div>
        <div class="flex items-center justify-between text-[10px] font-mono-num">
          <span class="text-[#727D9A] truncate">${escapeHtml(tex.category)} · ${tex.width} × ${tex.height} px</span>
          <span class="text-[#F2B632] shrink-0">${escapeHtml(sc.name)}</span>
        </div>
      </div>

      <!-- Dashed Texture Upload Bar (supports images, PBR map sets, and .ZIP packs) -->
      <div id="rw-tex-dropzone" class="rounded-xl border border-dashed border-[#F2B632]/45 hover:border-[#F2B632] bg-[#0A0D16] px-3 py-2 flex items-center justify-between gap-2 shrink-0 transition-colors">
        <span class="text-[11px] text-[#E6B84C] font-medium truncate">Drop texture, PBR maps, or .ZIP pack</span>
        <button id="rw-upload-tex-btn" class="h-7 px-3 rounded-lg bg-[#F0544F] hover:bg-[#FA635D] text-white text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors">
          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
          <span>Upload / ZIP</span>
        </button>
      </div>
    `;

    syncFisheyeCanvasOnly();

    // Dropdown toggle
    middleColEl.querySelector('#rw-tex-dd-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownOpen = !dropdownOpen;
      renderMiddleColumn();
      refreshIcons(middleColEl);
    });

    middleColEl.querySelectorAll<HTMLButtonElement>('[data-dd-tex]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownOpen = false;
        selectTextureByIndex(Number(btn.dataset.ddTex));
      });
    });

    middleColEl.querySelector('#rw-mode-lens')?.addEventListener('click', () => {
      gridModalOpen = false;
      renderGridModal();
      renderMiddleColumn();
      refreshIcons(middleColEl);
    });

    middleColEl.querySelector('#rw-mode-grid')?.addEventListener('click', () => {
      dropdownOpen = false;
      gridModalOpen = true;
      renderGridModal();
      renderMiddleColumn();
      refreshIcons(middleColEl);
    });

    middleColEl.querySelector('#rw-prev-tex')?.addEventListener('click', () => {
      selectTextureByIndex(activeTextureIdx - 1);
    });

    middleColEl.querySelector('#rw-next-tex')?.addEventListener('click', () => {
      selectTextureByIndex(activeTextureIdx + 1);
    });

    // Fisheye Lens Interactions: Click -> Grid Popup, Wheel -> Cycle, Drag Swipe -> Cycle
    const lensTrigger = middleColEl.querySelector('#rw-lens-trigger') as HTMLElement | null;
    if (lensTrigger) {
      let dragStartX = 0;
      let swiped = false;

      lensTrigger.addEventListener('pointerdown', (e) => {
        dragStartX = e.clientX;
        swiped = false;
      });
      lensTrigger.addEventListener('pointerup', (e) => {
        const dx = e.clientX - dragStartX;
        if (Math.abs(dx) > 28) {
          swiped = true;
          selectTextureByIndex(activeTextureIdx + (dx < 0 ? 1 : -1));
        }
      });
      lensTrigger.addEventListener('click', () => {
        if (swiped) return;
        dropdownOpen = false;
        gridModalOpen = true;
        renderGridModal();
        renderMiddleColumn();
        refreshIcons(middleColEl);
      });
      lensTrigger.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          if (Math.abs(e.deltaY) > 6 || Math.abs(e.deltaX) > 6) {
            const dir = e.deltaY + e.deltaX > 0 ? 1 : -1;
            selectTextureByIndex(activeTextureIdx + dir);
          }
        },
        { passive: false }
      );
    }

    const scaleInput = middleColEl.querySelector('#rw-scale') as HTMLInputElement | null;
    scaleInput?.addEventListener('input', () => {
      const pct = Number(scaleInput.value);
      const valEl = middleColEl.querySelector('#rw-scale-val');
      if (valEl) valEl.textContent = `${pct}%`;
      mutateActiveConfig((c) => {
        c.scale = pct / 100;
      });
      syncFisheyeCanvasOnly();
      applyCurrentWrapToModel();
    });

    middleColEl.querySelector('#rw-mirror-btn')?.addEventListener('click', () => {
      mutateActiveConfig((c) => {
        c.mirrored = !c.mirrored;
      });
      applyCurrentWrapToModel();
      renderMiddleColumn();
      refreshIcons(middleColEl);
    });

    middleColEl.querySelector('#rw-reset-wrap')?.addEventListener('click', () => {
      const t = getActiveTexture();
      mutateActiveConfig((c) => {
        c.scale = 1.0;
        c.rotationDeg = 0;
        c.mirrored = false;
        c.tintHex = '#FFFFFF';
        c.roughness = t.defaultRoughness;
        c.metallic = t.defaultMetallic;
        c.bumpDepth = t.defaultBump;
      });
      applyCurrentWrapToModel();
      renderAllUI();
    });

    middleColEl.querySelector('#rw-upload-tex-btn')?.addEventListener('click', () => {
      textureFileInput.click();
    });

    // Drag & drop texture images directly onto the upload bar OR lens stage
    const attachTexDrop = (el: HTMLElement | null) => {
      if (!el) return;
      el.addEventListener('dragover', (e) => {
        e.preventDefault();
        el.classList.add('border-[#F2B632]');
      });
      el.addEventListener('dragleave', () => {
        el.classList.remove('border-[#F2B632]');
      });
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('border-[#F2B632]');
        if (e.dataTransfer?.files?.length) {
          void handleTextureFilesUpload(e.dataTransfer.files);
        }
      });
    };
    attachTexDrop(middleColEl.querySelector('#rw-tex-dropzone'));
    attachTexDrop(middleColEl.querySelector('#rw-lens-stage'));
  }

  function renderRightColumn(): void {
    const cfg = getActiveConfig();
    const matchedTint =
      TINT_SWATCHES.find((s) => s.hex.toLowerCase() === cfg.tintHex.toLowerCase())?.name || 'Custom Tint';

    rightColEl.innerHTML = `
      <!-- Header Row: CONFIGURE & WRAP -->
      <div class="flex items-baseline justify-between border-b border-[#1D2335] pb-2 shrink-0">
        <span class="text-[11.5px] font-extrabold tracking-[0.07em] text-[#F4F6FB]">CONFIGURE &amp; WRAP</span>
        <span class="font-mono-num text-[11px] font-bold text-[#F2B632]">${zones.length} ${zones.length === 1 ? 'Part' : 'Parts'} <span class="text-[#727D9A] font-normal">/glb</span></span>
      </div>

      <!-- Target Part Selector (also live drop targets for Mesh Geometry Analyzer segments) -->
      <div class="space-y-1.5 shrink-0">
        <div class="flex items-center justify-between text-[10.5px]">
          <span class="text-[#8E98B3]">Target Segments · <span class="text-[#6F7996]">drop target</span></span>
          <button id="rw-auto-split-btn" title="Run 90° Mesh Geometry Analyzer to split parts automatically" class="text-[10px] font-mono-num text-[#F2B632] hover:underline cursor-pointer">
            Auto-Split 90°
          </button>
        </div>
        <div class="flex flex-wrap gap-1.5 max-h-[66px] overflow-y-auto ab-scroll">
          <button data-zone-pick="all" title="Click to select all parts, or drop a PBR material here" class="h-7 px-2.5 rounded-lg border text-[10.5px] cursor-pointer transition-colors ${
            activeZoneId === 'all'
              ? 'border-[#F2B632] bg-[#F2B632]/16 text-[#F5C95F] font-semibold'
              : 'border-[#242B3E] bg-[#0A0D16] text-[#B6C0D8] hover:text-[#F4F6FB] hover:border-[#394463]'
          }">All</button>
          ${zones
            .slice(0, 10)
            .map((z) => {
              const active = activeZoneId === z.id;
              return `
                <button data-zone-pick="${escapeHtml(z.id)}" title="Click to select ${escapeHtml(z.name)} or drop a PBR material onto this segment" class="h-7 px-2.5 rounded-lg border text-[10.5px] max-w-[118px] truncate cursor-pointer transition-colors ${
                  active
                    ? 'border-[#F2B632] bg-[#F2B632]/16 text-[#F5C95F] font-semibold'
                    : 'border-[#242B3E] bg-[#0A0D16] text-[#B6C0D8] hover:text-[#F4F6FB] hover:border-[#394463]'
                }">${escapeHtml(z.name)}</button>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Tint & PBR Finish Card (matches the Color · Jet Black swatch box!) -->
      <div class="flex-1 min-h-0 rounded-2xl border border-[#1E2436] bg-[#090C14] p-3.5 flex flex-col justify-between gap-2.5">
        <div class="space-y-3">
          <div class="flex items-center justify-between text-[11px]">
            <span class="text-[#8E98B3]">Tint · <strong class="text-[#F4F6FB] font-semibold">${escapeHtml(matchedTint)}</strong></span>
            <span id="rw-tint-hex" class="font-mono-num text-[10.5px] text-[#F2B632]">${escapeHtml(cfg.tintHex.toUpperCase())}</span>
          </div>

          <!-- Circular Swatch Dots -->
          <div class="flex items-center gap-2 flex-wrap">
            ${TINT_SWATCHES.map((sw) => {
              const active = sw.hex.toLowerCase() === cfg.tintHex.toLowerCase();
              return `
                <button data-tint-hex="${sw.hex}" title="${sw.name}" class="w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                  active
                    ? 'ring-2 ring-[#F2B632] ring-offset-2 ring-offset-[#090C14]'
                    : 'border border-[#2C354D]'
                }" style="background:${sw.hex}"></button>
              `;
            }).join('')}
            <label title="Custom tint colour" class="w-6 h-6 rounded-full border border-dashed border-[#4D5775] hover:border-[#F2B632] flex items-center justify-center cursor-pointer overflow-hidden relative">
              <input id="rw-tint-custom" type="color" value="${escapeHtml(cfg.tintHex)}" class="opacity-0 absolute inset-0 cursor-pointer" />
              <i data-lucide="pipette" class="w-3 h-3 text-[#98A2BC]"></i>
            </label>
          </div>
        </div>

        <!-- Compact PBR Surface Sliders -->
        <div class="space-y-2.5 pt-1">
          <div class="space-y-1">
            <div class="flex justify-between text-[10.5px]">
              <span class="text-[#8E98B3]">Roughness</span>
              <span id="rw-rough-val" class="font-mono-num text-[#E6EBF7]">${Math.round(cfg.roughness * 100)}%</span>
            </div>
            <input id="rw-rough" type="range" min="5" max="98" step="1" value="${Math.round(cfg.roughness * 100)}" class="ab-grad-slider" />
          </div>

          <div class="space-y-1">
            <div class="flex justify-between text-[10.5px]">
              <span class="text-[#8E98B3]">Metallic</span>
              <span id="rw-metal-val" class="font-mono-num text-[#E6EBF7]">${Math.round(cfg.metallic * 100)}%</span>
            </div>
            <input id="rw-metal" type="range" min="0" max="100" step="1" value="${Math.round(cfg.metallic * 100)}" class="ab-grad-slider" />
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <div class="space-y-1">
              <div class="flex justify-between text-[10px]">
                <span class="text-[#8E98B3]">Bump</span>
                <span id="rw-bump-val" class="font-mono-num text-[#E6EBF7]">${Math.round(cfg.bumpDepth * 100)}%</span>
              </div>
              <input id="rw-bump" type="range" min="0" max="150" step="5" value="${Math.round(cfg.bumpDepth * 100)}" class="ab-grad-slider" />
            </div>
            <div class="space-y-1">
              <div class="flex justify-between text-[10px]">
                <span class="text-[#8E98B3]">Rotate</span>
                <span id="rw-rot-val" class="font-mono-num text-[#E6EBF7]">${Math.round(cfg.rotationDeg)}°</span>
              </div>
              <input id="rw-rot" type="range" min="0" max="360" step="5" value="${Math.round(cfg.rotationDeg)}" class="ab-grad-slider" />
            </div>
          </div>
        </div>

        <!-- Bottom Spec Line (matches "240 GSM Combed Cotton   AB-TSH") -->
        <div class="pt-2 border-t border-[#181E2E] flex items-center justify-between text-[10px] font-mono-num text-[#727D9A]">
          <span>PBR UV + Auto Normal Map</span>
          <span>AB-WRP</span>
        </div>
      </div>

      <!-- Primary Coral Red CTA + Secondary Gold Outlined Export CTA -->
      <div class="space-y-2 shrink-0">
        <button id="rw-download-glb" class="w-full h-11 rounded-xl bg-[#F0544F] hover:bg-[#FA635D] text-white font-bold text-[12px] tracking-[0.06em] uppercase flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(240,84,79,0.28)] cursor-pointer transition-colors">
          <i data-lucide="download" class="w-4 h-4"></i>
          <span>DOWNLOAD WRAPPED GLB</span>
        </button>
        <button id="rw-export-zip" class="w-full h-10 rounded-xl bg-[#0B0E17] hover:bg-[#151A2A] border border-[#F2B632]/55 text-[#F2B632] font-semibold text-[11px] tracking-[0.06em] uppercase flex items-center justify-center gap-2 cursor-pointer transition-colors">
          <i data-lucide="folder-archive" class="w-3.5 h-3.5"></i>
          <span>EXPORT TEXTURE PACK (.ZIP)</span>
        </button>
      </div>
    `;

    rightColEl.querySelectorAll<HTMLButtonElement>('[data-zone-pick]').forEach((btn) => {
      const targetId = btn.dataset.zonePick || 'all';
      btn.addEventListener('click', () => {
        activeZoneId = targetId;
        const nextCfg = getActiveConfig();
        const idx = textures.findIndex((t) => t.id === nextCfg.textureId);
        if (idx >= 0) activeTextureIdx = idx;
        if (showPartGuide) applyCurrentWrapToModel();
        renderAllUI();
      });

      // Allow dropping any dragged PBR material directly onto a Mesh Geometry Analyzer segment button
      btn.addEventListener('dragover', (e) => {
        if (!draggingTextureId) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        btn.classList.add('bg-[#F2B632]/25', 'border-[#F2B632]', 'text-[#F5C95F]', 'ring-1', 'ring-[#F2B632]');
        if (targetId !== 'all') {
          const z = zones.find((item) => item.id === targetId);
          if (z && dragHoverZoneId !== z.id) {
            dragHoverZoneId = z.id;
            viewport.highlightZoneOverlay(z.meshUuid, z.groupIndex);
          }
        } else if (dragHoverZoneId !== null) {
          dragHoverZoneId = null;
          viewport.highlightZoneOverlay(null);
        }
      });

      btn.addEventListener('dragleave', () => {
        btn.classList.remove('bg-[#F2B632]/25', 'ring-1', 'ring-[#F2B632]');
        if (dragHoverZoneId === targetId) {
          dragHoverZoneId = null;
          viewport.highlightZoneOverlay(null);
        }
      });

      btn.addEventListener('drop', (e) => {
        const droppedId =
          e.dataTransfer?.getData('application/x-assetbench-material') || draggingTextureId;
        if (!droppedId) return;
        e.preventDefault();
        clearMaterialDragState();
        assignMaterialToSegment(droppedId, targetId);
      });
    });

    rightColEl.querySelector('#rw-auto-split-btn')?.addEventListener('click', () => {
      if (!currentModelObj) return;
      const analyzed = analyzeAndSegmentMeshGeometry(currentModelObj, {
        angleThresholdDeg: 88,
        normalWeight: 0.65,
        detectConcaveSeams: true,
        targetComponents: 0,
        defaultMaterialId: 'mat_default',
      });
      zones = analyzed.zones;
      activeZoneId = 'all';
      resetZoneConfigsForCurrentZones();
      applyCurrentWrapToModel();
      renderAllUI();
      showToast(
        `Segmented into ${zones.length} parts: ${zones.map((z) => z.name).join(', ')}`,
        'success',
        2800
      );
    });

    rightColEl.querySelectorAll<HTMLButtonElement>('[data-tint-hex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.tintHex || '#FFFFFF';
        mutateActiveConfig((c) => {
          c.tintHex = hex;
        });
        applyCurrentWrapToModel();
        renderMiddleColumn();
        renderRightColumn();
        refreshIcons(middleColEl);
        refreshIcons(rightColEl);
      });
    });

    const customTint = rightColEl.querySelector('#rw-tint-custom') as HTMLInputElement | null;
    customTint?.addEventListener('input', () => {
      mutateActiveConfig((c) => {
        c.tintHex = customTint.value;
      });
      const hexLbl = rightColEl.querySelector('#rw-tint-hex');
      if (hexLbl) hexLbl.textContent = customTint.value.toUpperCase();
      syncFisheyeCanvasOnly();
      applyCurrentWrapToModel();
    });

    const roughEl = rightColEl.querySelector('#rw-rough') as HTMLInputElement | null;
    roughEl?.addEventListener('input', () => {
      const v = Number(roughEl.value);
      const lbl = rightColEl.querySelector('#rw-rough-val');
      if (lbl) lbl.textContent = `${v}%`;
      mutateActiveConfig((c) => {
        c.roughness = v / 100;
      });
      applyCurrentWrapToModel();
    });

    const metalEl = rightColEl.querySelector('#rw-metal') as HTMLInputElement | null;
    metalEl?.addEventListener('input', () => {
      const v = Number(metalEl.value);
      const lbl = rightColEl.querySelector('#rw-metal-val');
      if (lbl) lbl.textContent = `${v}%`;
      mutateActiveConfig((c) => {
        c.metallic = v / 100;
      });
      applyCurrentWrapToModel();
    });

    const bumpEl = rightColEl.querySelector('#rw-bump') as HTMLInputElement | null;
    bumpEl?.addEventListener('input', () => {
      const v = Number(bumpEl.value);
      const lbl = rightColEl.querySelector('#rw-bump-val');
      if (lbl) lbl.textContent = `${v}%`;
      mutateActiveConfig((c) => {
        c.bumpDepth = v / 100;
      });
      applyCurrentWrapToModel();
    });

    const rotEl = rightColEl.querySelector('#rw-rot') as HTMLInputElement | null;
    rotEl?.addEventListener('input', () => {
      const v = Number(rotEl.value);
      const lbl = rightColEl.querySelector('#rw-rot-val');
      if (lbl) lbl.textContent = `${v}°`;
      mutateActiveConfig((c) => {
        c.rotationDeg = v;
      });
      syncFisheyeCanvasOnly();
      applyCurrentWrapToModel();
    });

    rightColEl.querySelector('#rw-download-glb')?.addEventListener('click', async () => {
      if (!currentModelObj) return;
      setLoading(true, 'Exporting wrapped GLB...');
      try {
        if (showPartGuide) {
          showPartGuide = false;
          applyCurrentWrapToModel();
        }
        const fname = await downloadWrappedGlb(viewport.getModelGroup(), activeModelTitle);
        showToast(`Downloaded ${fname}`, 'success', 2600);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'GLB export failed.', 'error');
      } finally {
        setLoading(false);
      }
    });

    rightColEl.querySelector('#rw-export-zip')?.addEventListener('click', async () => {
      if (!currentModelObj) return;
      setLoading(true, 'Packaging GLB + Textures ZIP...');
      try {
        if (showPartGuide) {
          showPartGuide = false;
          applyCurrentWrapToModel();
        }
        const tex = getActiveTexture();
        const normalCanvas = materialManager.getNormalCanvas(tex);
        const preview = viewport.captureImage('png');
        const fname = await downloadTextureBundleZip({
          modelGroup: viewport.getModelGroup(),
          modelName: activeModelTitle,
          activeTexture: tex,
          normalCanvas,
          previewDataUrl: preview,
        });
        showToast(`Exported ${fname}`, 'success', 2600);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'ZIP export failed.', 'error');
      } finally {
        setLoading(false);
      }
    });
  }

  function renderGridModal(): void {
    if (!gridModalOpen) {
      gridModalEl.classList.add('hidden');
      gridModalEl.innerHTML = '';
      return;
    }

    const activeTex = getActiveTexture();
    gridModalEl.classList.remove('hidden');
    gridModalEl.innerHTML = `
      <div id="rw-grid-dialog" class="w-full max-w-[700px] max-h-[84vh] bg-[#0D111C] border border-[#F2B632]/45 rounded-2xl shadow-[0_32px_90px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden">
        <div class="px-5 py-3.5 border-b border-[#1E2436] flex items-center justify-between gap-3 bg-[#0A0D16]">
          <div class="flex items-baseline gap-2">
            <span class="text-xs font-extrabold tracking-[0.07em] text-[#F4F6FB]">TEXTURE LIBRARY GRID</span>
            <span class="font-mono-num text-[11px] font-semibold text-[#F2B632]">${textures.length} textures</span>
          </div>
          <div class="flex items-center gap-2">
            <button id="rw-grid-add-btn" class="h-7 px-3 rounded-lg bg-[#F0544F] hover:bg-[#FA635D] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              <span>Add Textures</span>
            </button>
            <button id="rw-grid-close" class="w-7 h-7 rounded-lg bg-[#141926] border border-[#262E45] hover:border-[#F2B632] text-[#A8B2CC] hover:text-[#F4F6FB] flex items-center justify-center cursor-pointer">
              <i data-lucide="x" class="w-4 h-4"></i>
            </button>
          </div>
        </div>

        <div class="p-4 overflow-y-auto ab-scroll grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${textures
            .map((item, idx) => {
              const active = item.id === activeTex.id;
              return `
                <div class="group relative rounded-xl border p-2 bg-[#090C14] flex flex-col gap-2 transition-colors ${
                  active
                    ? 'border-[#F2B632] bg-[#F2B632]/10'
                    : 'border-[#1E2436] hover:border-[#49557A]'
                }">
                  <button data-grid-pick="${idx}" class="w-full aspect-square rounded-lg overflow-hidden border border-[#1E2436] cursor-pointer relative">
                    <img src="${item.previewDataUrl}" alt="${escapeHtml(item.name)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200" />
                    ${
                      active
                        ? '<span class="absolute top-1.5 right-1.5 bg-[#F2B632] text-[#090B12] text-[9px] font-bold px-1.5 py-0.5 rounded">ACTIVE</span>'
                        : ''
                    }
                  </button>
                  <div class="flex items-center justify-between gap-1 px-0.5">
                    <div class="min-w-0">
                      <div class="text-[11px] font-semibold text-[#F4F6FB] truncate">${escapeHtml(item.name)}</div>
                      <div class="font-mono-num text-[9.5px] text-[#7A85A3] truncate">${escapeHtml(item.category)}</div>
                    </div>
                    ${
                      item.source === 'uploaded'
                        ? `<button data-grid-del="${escapeHtml(item.id)}" title="Remove uploaded texture" class="w-5 h-5 rounded bg-[#161B2B] hover:bg-[#F0544F] text-[#8E98B3] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"><i data-lucide="trash-2" class="w-3 h-3"></i></button>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}

          <!-- Quick Add Texture Tile inside Grid -->
          <button id="rw-grid-add-tile" class="rounded-xl border border-dashed border-[#F2B632]/45 hover:border-[#F2B632] bg-[#090C14] p-2 flex flex-col items-center justify-center gap-2 min-h-[140px] text-[#E6B84C] hover:text-[#F5C95F] cursor-pointer transition-colors">
            <div class="w-9 h-9 rounded-full bg-[#F0544F]/18 border border-[#F0544F]/50 flex items-center justify-center text-[#F0544F]">
              <i data-lucide="upload" class="w-4 h-4"></i>
            </div>
            <span class="text-[11px] font-semibold">Add Texture / PBR</span>
            <span class="text-[9.5px] text-[#7A85A3] font-mono-num">PNG · JPG · WEBP · ZIP</span>
          </button>
        </div>
      </div>
    `;

    refreshIcons(gridModalEl);

    gridModalEl.addEventListener(
      'click',
      (e) => {
        if (e.target === gridModalEl) {
          gridModalOpen = false;
          renderGridModal();
          renderMiddleColumn();
          refreshIcons(middleColEl);
        }
      },
      { once: true }
    );

    gridModalEl.querySelector('#rw-grid-close')?.addEventListener('click', () => {
      gridModalOpen = false;
      renderGridModal();
      renderMiddleColumn();
      refreshIcons(middleColEl);
    });

    gridModalEl.querySelector('#rw-grid-add-btn')?.addEventListener('click', () => {
      textureFileInput.click();
    });
    gridModalEl.querySelector('#rw-grid-add-tile')?.addEventListener('click', () => {
      textureFileInput.click();
    });

    gridModalEl.querySelectorAll<HTMLButtonElement>('[data-grid-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.gridPick);
        gridModalOpen = false;
        selectTextureByIndex(idx);
      });
    });

    gridModalEl.querySelectorAll<HTMLButtonElement>('[data-grid-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const delId = btn.dataset.gridDel;
        const idx = textures.findIndex((t) => t.id === delId);
        if (idx >= 0 && textures.length > 1) {
          textures.splice(idx, 1);
          if (delId) textureMap.delete(delId);
          persistCustomTextures(textures);
          activeTextureIdx = Math.min(activeTextureIdx, textures.length - 1);
          selectTextureByIndex(activeTextureIdx, false);
        }
      });
    });
  }

  function renderAllUI(): void {
    renderHeader();
    renderLibraryColumn();
    renderViewportHud();
    renderMiddleColumn();
    renderRightColumn();
    renderGridModal();
    refreshIcons(root);
  }

  // Global file input listeners
  modelFileInput.addEventListener('change', () => {
    const file = modelFileInput.files?.[0];
    if (file) void handleModelUpload(file);
  });

  textureFileInput.addEventListener('change', () => {
    if (textureFileInput.files?.length) {
      void handleTextureFilesUpload(textureFileInput.files);
    }
  });

  // Drag & drop: supports BOTH internal PBR Library swatches (live 3D segment raycast!) AND OS model/image files
  let vpDragDepth = 0;
  canvasWrap.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (draggingTextureId) {
      const tex = textureMap.get(draggingTextureId);
      if (tex) {
        matDropThumb.src = tex.previewDataUrl;
        matDropLabel.textContent = `Drop "${tex.name}" on any 3D segment`;
        matDropBanner.classList.remove('hidden');
      }
      return;
    }
    vpDragDepth++;
    modelDropOverlay.classList.remove('hidden');
  });

  canvasWrap.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (draggingTextureId) {
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      const now = performance.now();
      if (now - lastDragRaycastTime >= 24) {
        lastDragRaycastTime = now;
        const tex = textureMap.get(draggingTextureId);
        const hit = viewport.pickAtClientPoint(e.clientX, e.clientY);
        const hoveredZone = hit ? resolveZoneFromHit(hit.mesh, hit.faceIndex, zones) : null;

        if (hoveredZone) {
          if (dragHoverZoneId !== hoveredZone.id) {
            dragHoverZoneId = hoveredZone.id;
            viewport.highlightZoneOverlay(hoveredZone.meshUuid, hoveredZone.groupIndex);
          }
          if (tex) {
            matDropThumb.src = tex.previewDataUrl;
            matDropLabel.textContent = `Drop "${tex.name}" → ${hoveredZone.name}`;
            matDropBanner.classList.remove('hidden');
          }
        } else {
          if (dragHoverZoneId !== null) {
            dragHoverZoneId = null;
            viewport.highlightZoneOverlay(null);
          }
          if (tex) {
            matDropThumb.src = tex.previewDataUrl;
            matDropLabel.textContent = `Drop "${tex.name}" → All Parts (${zones.length})`;
            matDropBanner.classList.remove('hidden');
          }
        }
      }
    }
  });

  canvasWrap.addEventListener('dragleave', (e) => {
    if (draggingTextureId) {
      const related = e.relatedTarget as Node | null;
      if (!related || !canvasWrap.contains(related)) {
        dragHoverZoneId = null;
        viewport.highlightZoneOverlay(null);
        matDropBanner.classList.add('hidden');
      }
      return;
    }
    vpDragDepth = Math.max(0, vpDragDepth - 1);
    if (vpDragDepth === 0) modelDropOverlay.classList.add('hidden');
  });

  canvasWrap.addEventListener('drop', (e) => {
    e.preventDefault();
    vpDragDepth = 0;
    modelDropOverlay.classList.add('hidden');

    const droppedMaterialId =
      e.dataTransfer?.getData('application/x-assetbench-material') || draggingTextureId;
    if (droppedMaterialId) {
      const hit = viewport.pickAtClientPoint(e.clientX, e.clientY);
      const targetZone = hit ? resolveZoneFromHit(hit.mesh, hit.faceIndex, zones) : null;
      clearMaterialDragState();
      assignMaterialToSegment(droppedMaterialId, targetZone ? targetZone.id : 'all');
      return;
    }

    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length === 0) return;
    const isModel = dropped.length === 1 && /\.(glb|gltf|obj|fbx)$/i.test(dropped[0].name);
    if (isModel) {
      void handleModelUpload(dropped[0]);
    } else {
      void handleTextureFilesUpload(dropped);
    }
  });

  // Safety cleanup when a drag ends anywhere
  window.addEventListener('dragend', () => {
    if (draggingTextureId) {
      clearMaterialDragState();
    }
  });

  // Close dropdown / modal on Escape or outside click
  window.addEventListener('click', () => {
    if (dropdownOpen) {
      dropdownOpen = false;
      renderMiddleColumn();
      refreshIcons(middleColEl);
    }
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (e.key === 'Escape') {
      if (gridModalOpen) {
        gridModalOpen = false;
        renderGridModal();
        renderMiddleColumn();
        refreshIcons(middleColEl);
      } else if (dropdownOpen) {
        dropdownOpen = false;
        renderMiddleColumn();
        refreshIcons(middleColEl);
      } else if (lightingPanelOpen) {
        lightingPanelOpen = false;
        renderViewportHud();
        refreshIcons(vpHudEl);
      }
    } else if (e.key === 'ArrowLeft') {
      selectTextureByIndex(activeTextureIdx - 1);
    } else if (e.key === 'ArrowRight') {
      selectTextureByIndex(activeTextureIdx + 1);
    }
  });

  // Mount default hero 3D model immediately
  mountBuiltInModel('machined-visor');

  // Restore any persisted custom uploaded PBR materials from localStorage
  void restorePersistedCustomTextures().then((restored) => {
    if (restored.length === 0) return;
    let added = 0;
    for (const item of restored) {
      if (!textureMap.has(item.id)) {
        textures.push(item);
        textureMap.set(item.id, item);
        added++;
      }
    }
    if (added > 0) {
      renderLibraryColumn();
      renderMiddleColumn();
      refreshIcons(root);
    }
  });
}
