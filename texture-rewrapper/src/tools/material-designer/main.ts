import * as THREE from 'three';
import type {
  FacePickMode,
  GeometryAnalyzerOptions,
  GridStyle,
  MaterialRecipe,
  SampleModelId,
  SavedProject,
  SelectMode,
  SplitStrategy,
} from './types.ts';
import { store, type AppState } from './state.ts';
import { ViewportEngine } from './core/viewport.ts';
import { MaterialEngine } from './core/material-engine.ts';
import { buildSampleModel } from './core/default-model.ts';
import {
  analyzeModel,
  disposeObject3D,
  loadModelFromBuffer,
  loadModelFromFile,
} from './core/model-loader.ts';
import {
  applyAISegregationToModel,
  applySelectedFacesToZone,
  collectCoplanarFaces,
  getPastelColorForIndex,
  groupPatchesFromMultiViewFluxMask,
  growFaceSelection,
  mergeSelectedZones,
  mirrorZonesAcrossPlane,
  paintSuperPatchesTemporarily,
  prepareSuperPatchesForAI,
  resolveZoneFromHit,
  sliceZoneWithPlane,
  splitModelIntoZones,
  splitZoneBySpatialCut,
  type AISemanticPartInput,
  type MirrorSideMode,
  type SymmetryMode,
} from './core/zone-splitter.ts';
import { analyzeAndSegmentMeshGeometry } from './core/mesh-geometry-analyzer.ts';
import { projectManager, savePreferences } from './core/project-manager.ts';
import { cloneRecipe, createBaseRecipe, uid, validateMaterialRecipe } from './ai/recipe-validator.ts';
import {
  renderBottomZoneBar,
  renderSelectionModeBar,
  renderTopBar,
  renderViewportTopBar,
} from './ui/toolbar.ts';
import { UnifiedPanelController, type AISplitProvider } from './ui/sidebar.ts';
import {
  openExportModal,
  openPresentationStudioModal,
  openProjectsModal,
  openSettingsModal,
  openTextureMapGeneratorModal,
} from './ui/modals.ts';
import {
  dataUrlToBlob,
  exportSingleVariationGLB,
  exportVariationBatchGLBs,
  sanitizeFilename,
  triggerDownload,
} from './core/export-engine.ts';
import { createQuickAreaColorway } from './core/variation-engine.ts';
import { refreshIcons, showToast } from './ui/dom.ts';

export function initMaterialDesigner(root: HTMLElement): void {
  root.innerHTML = `
    <div class="h-screen w-screen flex flex-col bg-[#10100E] text-[#F2F0E9] overflow-hidden">
      <!-- Hidden file input for model import -->
      <input id="ab-model-file-input" type="file" accept=".glb,.gltf,.obj,.fbx" class="hidden" />

      <!-- Calm Top Bar -->
      <header id="ab-topbar" class="shrink-0"></header>

      <!-- Spacious 2-Panel Studio Workspace: Edge-to-Edge 3D Stage + Tactile Material Panel -->
      <div class="flex-1 flex min-h-0 overflow-hidden relative">
        <!-- Full-Bleed 3D Viewport Stage with Floating Studio Capsules -->
        <main id="ab-viewport-shell" class="flex-1 min-w-0 relative bg-[#10100E] overflow-hidden">
          <div id="ab-vp-canvas-wrap" class="w-full h-full relative overflow-hidden">
            <!-- WebGL Canvas mounts here -->
            <div id="ab-drop-overlay" class="hidden absolute inset-4 z-30 rounded-2xl border-2 border-dashed border-[#E6A23A] bg-[#10100E]/90 flex flex-col items-center justify-center gap-2 pointer-events-none">
              <i data-lucide="upload-cloud" class="w-8 h-8 text-[#E6A23A]"></i>
              <div class="text-sm font-semibold text-[#F2F0E9]">Drop 3D Model to Import</div>
              <div class="text-xs text-[#9B9A91]">Supports GLB, GLTF, OBJ, and FBX</div>
            </div>
            <div id="ab-loading-overlay" class="hidden absolute inset-0 z-30 bg-[#10100E]/75 flex items-center justify-center">
              <div class="bg-[#181815] border border-[#34332D] rounded-full px-5 py-2.5 flex items-center gap-2.5 text-xs ab-float-shadow">
                <i data-lucide="loader-2" class="w-4 h-4 text-[#E6A23A] animate-spin"></i>
                <span id="ab-loading-text">Loading model...</span>
              </div>
            </div>
          </div>

          <!-- Floating Top Capsules -->
          <div id="ab-vp-top" class="absolute top-3.5 left-3.5 right-3.5 z-10 pointer-events-none"></div>

          <!-- Floating Selection Mode Action Bar (shown only when Mesh/Face Select Mode is active) -->
          <div id="ab-select-bar" class="absolute bottom-[74px] left-1/2 -translate-x-1/2 max-w-[calc(100%-28px)] z-10"></div>

          <!-- Floating Bottom Area Pill Dock -->
          <div id="ab-zone-bar" class="absolute bottom-4 left-1/2 -translate-x-1/2 max-w-[calc(100%-28px)] z-10"></div>
        </main>

        <!-- Single Unified Right Studio Panel -->
        <aside id="ab-right-panel" class="w-[348px] lg:w-[384px] shrink-0 border-l border-[#2B2A25] bg-[#171714] flex flex-col min-h-0 overflow-hidden"></aside>
      </div>
    </div>
  `;

  const topbarEl = root.querySelector('#ab-topbar') as HTMLElement;
  const rightPanelEl = root.querySelector('#ab-right-panel') as HTMLElement;
  const vpTopEl = root.querySelector('#ab-vp-top') as HTMLElement;
  const selectBarEl = root.querySelector('#ab-select-bar') as HTMLElement;
  const zoneBarEl = root.querySelector('#ab-zone-bar') as HTMLElement;
  const canvasWrap = root.querySelector('#ab-vp-canvas-wrap') as HTMLElement;
  const dropOverlay = root.querySelector('#ab-drop-overlay') as HTMLElement;
  const loadingOverlay = root.querySelector('#ab-loading-overlay') as HTMLElement;
  const loadingText = root.querySelector('#ab-loading-text') as HTMLElement;
  const fileInput = root.querySelector('#ab-model-file-input') as HTMLInputElement;

  let currentModelObj: THREE.Object3D | null = null;
  let originalModelMaterials = new Map<string, THREE.Material | THREE.Material[]>();
  let guideMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
  let lastSharpCreases: Float32Array | null = null;
  let lastConcaveSeams: Float32Array | null = null;
  let textureDebounceTimer: number | null = null;

  const viewport = new ViewportEngine(canvasWrap, store.getState().viewport, {
    onSurfaceClick: (hit) => {
      const state = store.getState();
      if (!hit) {
        if (state.selectMode !== 'off' && !state.fisheyeEnabled) return;
        return;
      }

      if (state.selectMode === 'face') {
        if (hit.faceIndex === undefined) return;
        const faces =
          state.facePickMode === 'coplanar' && !hit.shiftKey
            ? collectCoplanarFaces(hit.mesh, hit.faceIndex, 20)
            : [hit.faceIndex];
        store.updateSelectedFaces(hit.mesh.uuid, faces, hit.altKey ? 'remove' : 'toggle');
        viewport.updateFaceSelectionOverlay(store.getState().selectedFaces);
        return;
      }

      const zone = resolveZoneFromHit(hit.mesh, hit.faceIndex, state.zones);
      if (!zone) return;

      if (state.selectMode === 'mesh' || hit.shiftKey || hit.ctrlKey) {
        if (state.selectMode === 'off') {
          store.setSelectMode('mesh');
        }
        store.toggleZoneMultiSelect(zone.id);
        syncViewportSelectionState();
        void syncMaterialsToModel(true);
        return;
      }

      store.selectZone(zone.id);
      if (state.showZoneColors) {
        void syncMaterialsToModel(true);
      }
      showToast(`Selected area: ${zone.name}`, 'info', 1500);
    },
    onSurfaceHover: (hit) => {
      const state = store.getState();
      if (state.selectMode !== 'face' || !hit || hit.faceIndex === undefined) {
        viewport.updateHoverFaceOverlay(null, []);
        return;
      }
      const preview =
        state.facePickMode === 'coplanar'
          ? collectCoplanarFaces(hit.mesh, hit.faceIndex, 20, 600)
          : [hit.faceIndex];
      viewport.updateHoverFaceOverlay(hit.mesh, preview);
    },
    onBrushPaint: (hit) => {
      const state = store.getState();
      if (state.selectMode !== 'face' || hit.faceIndex === undefined) return;
      store.updateSelectedFaces(hit.mesh.uuid, [hit.faceIndex], hit.altKey ? 'remove' : 'add');
      viewport.updateFaceSelectionOverlay(store.getState().selectedFaces);
    },
    onContextLost: (lost) => {
      if (lost) showToast('WebGL context lost — attempting recovery...', 'warning');
      else showToast('WebGL context restored.', 'success');
    },
  });

  function syncViewportSelectionState(): void {
    const state = store.getState();
    viewport.setSelectionInteraction({
      hoverTracking: state.selectMode === 'face',
      brushMode: state.selectMode === 'face' && state.facePickMode === 'brush',
      fisheyeEnabled: state.fisheyeEnabled,
      fisheyeLabelResolver: (hit) => {
        if (!hit) return '';
        const s = store.getState();
        const zone = resolveZoneFromHit(hit.mesh, hit.faceIndex, s.zones);
        if (s.selectMode === 'face' && hit.faceIndex !== undefined) {
          return `${zone?.name || 'Face'} #${hit.faceIndex}`;
        }
        return zone?.name || hit.mesh.name || 'Model';
      },
    });
    viewport.updateFaceSelectionOverlay(state.selectMode === 'face' ? state.selectedFaces : {});
  }

  const materialEngine = new MaterialEngine(
    viewport.isSoftwareGl,
    viewport.getMaxAnisotropy()
  );

  function setLoading(active: boolean, message = 'Processing...'): void {
    loadingText.textContent = message;
    loadingOverlay.classList.toggle('hidden', !active);
  }

  function getZoneGuideMaterial(
    zoneId: string,
    hex: string,
    isActive: boolean,
    wireframe: boolean,
    pastelClay = false
  ): THREE.MeshStandardMaterial {
    const key = `${zoneId}_${hex}_${isActive ? '1' : '0'}_${wireframe ? 'w' : 's'}_${pastelClay ? 'p' : 'g'}`;
    let mat = guideMaterialCache.get(key);
    if (!mat) {
      if (pastelClay) {
        mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: isActive ? 0.34 : 0.58,
          metalness: 0.04,
          emissive: new THREE.Color(isActive ? hex : '#000000'),
          emissiveIntensity: isActive ? 0.32 : 0.02,
          wireframe,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: isActive ? 0.32 : 0.65,
          metalness: 0.08,
          emissive: isActive ? new THREE.Color(hex) : new THREE.Color('#000000'),
          emissiveIntensity: isActive ? 0.25 : 0,
          wireframe,
        });
      }
      guideMaterialCache.set(key, mat);
    }
    return mat;
  }

  function disposeGuideMaterials(): void {
    guideMaterialCache.forEach((m) => m.dispose());
    guideMaterialCache.clear();
  }

  /**
   * Synchronizes compiled Three.js PBR materials (or Pastel Select Mode / Area Guide colors) onto every mesh
   * and multi-group split sub-area on the current 3D model.
   */
  async function syncMaterialsToModel(immediateScalarsOnly = false): Promise<void> {
    const state = store.getState();
    if (!currentModelObj) return;

    const inSelect = state.selectMode !== 'off';
    const multiSet = new Set(state.selectedZoneIds);

    // Pastel Select Mode OR Area Colour Guide Mode
    if (inSelect || state.showZoneColors) {
      currentModelObj.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mesh = child as THREE.Mesh;
        const groups = mesh.geometry.groups;
        const bandGroups = mesh.userData.__bandGroups as
          | { bandIdx: number; groupIndex: number }[]
          | undefined;
        const semanticGroups = mesh.userData.__semanticGroups as
          | { partIdx: number; groupIndex: number }[]
          | undefined;

        const resolveZoneAndIndex = (matIdx: number) => {
          let zoneIdx = -1;
          if (bandGroups && bandGroups.length > 0) {
            const entry = bandGroups.find((b) => b.groupIndex === matIdx);
            if (entry) {
              zoneIdx = state.zones.findIndex(
                (z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx
              );
            }
          } else if (semanticGroups && semanticGroups.length > 0) {
            const entry = semanticGroups.find((s) => s.groupIndex === matIdx);
            if (entry) {
              zoneIdx = state.zones.findIndex(
                (z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx
              );
            }
          } else {
            zoneIdx = state.zones.findIndex(
              (z) => z.meshUuid === mesh.uuid && z.groupIndex === matIdx
            );
          }
          if (zoneIdx < 0) {
            zoneIdx = state.zones.findIndex((z) => z.meshUuid === mesh.uuid);
          }
          return {
            zone: zoneIdx >= 0 ? state.zones[zoneIdx] : null,
            zoneIdx: Math.max(0, zoneIdx),
          };
        };

        if (groups.length > 0) {
          const matArray: THREE.Material[] = [];
          for (let gi = 0; gi < groups.length; gi++) {
            const matIdx = groups[gi].materialIndex ?? gi;
            const { zone, zoneIdx } = resolveZoneAndIndex(matIdx);
            const isSel = inSelect
              ? Boolean(zone && state.selectMode === 'mesh' && multiSet.has(zone.id))
              : Boolean(zone && (state.activeZoneId === 'all' || state.activeZoneId === zone.id));
            const colorHex = inSelect
              ? getPastelColorForIndex(zoneIdx)
              : zone?.guideColor || '#888888';
            matArray[matIdx] = getZoneGuideMaterial(
              zone?.id || `${mesh.uuid}_${matIdx}`,
              colorHex,
              isSel,
              state.viewport.wireframe,
              inSelect
            );
          }
          mesh.material = matArray;
        } else {
          const { zone, zoneIdx } = resolveZoneAndIndex(0);
          const isSel = inSelect
            ? Boolean(zone && state.selectMode === 'mesh' && multiSet.has(zone.id))
            : Boolean(zone && (state.activeZoneId === 'all' || state.activeZoneId === zone.id));
          const colorHex = inSelect
            ? getPastelColorForIndex(zoneIdx)
            : zone?.guideColor || '#E6A23A';
          mesh.material = getZoneGuideMaterial(
            zone?.id || mesh.uuid,
            colorHex,
            isSel,
            state.viewport.wireframe,
            inSelect
          );
        }
      });
      viewport.requestRender();
      return;
    }

    const res = state.preferences.previewResolution;

    if (immediateScalarsOnly) {
      let allCompiled = true;
      for (const recipe of state.materials) {
        const entry = materialEngine.getEntry(recipe.id);
        if (entry) {
          materialEngine.applyScalarProperties(
            entry.material,
            recipe,
            state.viewport.wireframe,
            state.viewport.previewMode
          );
        } else {
          allCompiled = false;
        }
      }
      if (allCompiled) {
        viewport.requestRender();
        return;
      }
    }

    const compiledMap = new Map<string, THREE.MeshPhysicalMaterial>();
    for (const recipe of state.materials) {
      const mat = await materialEngine.compileMaterial(
        recipe,
        res,
        state.viewport.wireframe,
        state.viewport.previewMode
      );
      compiledMap.set(recipe.id, mat);
    }

    const fallbackMat =
      compiledMap.get(state.activeMaterialId) || compiledMap.values().next().value;
    if (!fallbackMat) return;

    currentModelObj.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const groups = mesh.geometry.groups;
      const bandGroups = mesh.userData.__bandGroups as
        | { bandIdx: number; groupIndex: number }[]
        | undefined;
      const semanticGroups = mesh.userData.__semanticGroups as
        | { partIdx: number; groupIndex: number }[]
        | undefined;

      if (groups.length > 0) {
        const matArray: THREE.Material[] = [];
        for (let gi = 0; gi < groups.length; gi++) {
          const matIdx = groups[gi].materialIndex ?? gi;
          let zone = null;
          if (bandGroups && bandGroups.length > 0) {
            const entry = bandGroups.find((b) => b.groupIndex === matIdx);
            if (entry) {
              zone = state.zones.find(
                (z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx
              );
            }
          } else if (semanticGroups && semanticGroups.length > 0) {
            const entry = semanticGroups.find((s) => s.groupIndex === matIdx);
            if (entry) {
              zone = state.zones.find(
                (z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx
              );
            }
          } else {
            zone = state.zones.find(
              (z) => z.meshUuid === mesh.uuid && z.groupIndex === matIdx
            );
          }
          const assignedMat = (zone && compiledMap.get(zone.materialId)) || fallbackMat;
          matArray[matIdx] = assignedMat;
        }
        mesh.material = matArray;
      } else {
        const zone = state.zones.find((z) => z.meshUuid === mesh.uuid);
        const assignedMat = (zone && compiledMap.get(zone.materialId)) || fallbackMat;
        mesh.material = assignedMat;
      }
    });

    // Clean up any orphaned materials no longer referenced by any zone
    const removedIds = store.pruneUnusedMaterials();
    for (const oldId of removedIds) {
      materialEngine.disposeMaterial(oldId);
    }

    viewport.requestRender();
  }

  function scheduleMaterialSync(needsTextures: boolean): void {
    void syncMaterialsToModel(true);
    if (!needsTextures) return;
    if (textureDebounceTimer !== null) {
      window.clearTimeout(textureDebounceTimer);
    }
    textureDebounceTimer = window.setTimeout(() => {
      textureDebounceTimer = null;
      void syncMaterialsToModel(false);
    }, 100);
  }

  /**
   * Splits the currently loaded 3D model into selectable areas using the chosen strategy.
   */
  function runZoneSplit(
    strategy: SplitStrategy,
    targetCount: number,
    angleDeg: number,
    silent = false
  ): void {
    if (!currentModelObj) return;
    const state = store.getState();
    const defaultMatId = state.materials[0]?.id || state.activeMaterialId;
    const accentMatId = state.materials[1]?.id;

    if (strategy === 'geometry-analyzer') {
      runGeometryAnalyzer({}, silent);
      return;
    }

    const effectiveStrategy = strategy === 'ai-semantic' ? 'surfaces' : strategy;
    const zones = splitModelIntoZones(currentModelObj, {
      strategy: effectiveStrategy,
      targetZones: targetCount,
      surfaceAngleDeg: angleDeg,
      defaultMaterialId: defaultMatId,
      accentMaterialId: accentMatId,
    });

    disposeGuideMaterials();

    store.update((s) => {
      s.splitStrategy = effectiveStrategy;
      s.targetZoneCount = targetCount;
      s.surfaceAngleDeg = angleDeg;
      s.zones = zones;
      s.activeZoneId = zones.length > 1 ? zones[0].id : 'all';
      s.activeMaterialId = zones[0]?.materialId || defaultMatId;
      store.syncMeshAssignmentsFromZones();
    }, 'zones-split', !silent);

    void syncMaterialsToModel(false);

    if (!silent) {
      showToast(
        `Model split into ${zones.length} ${zones.length === 1 ? 'area' : 'areas'}. Click any area on the model to style it.`,
        'success',
        2600
      );
    }
  }

  /**
   * Runs the local Mesh Geometry Analyzer (90-degree dihedral angle detection + normal vector clustering)
   * to automatically segment any loaded GLB model into logical named components (Blade, Handle, Guard, etc.).
   */
  function runGeometryAnalyzer(
    overrides: Partial<GeometryAnalyzerOptions> = {},
    silent = false,
    showGuideAfter = false
  ): void {
    if (!currentModelObj) return;
    const state = store.getState();
    const merged: GeometryAnalyzerOptions = {
      ...state.analyzerOptions,
      ...overrides,
    };
    const defaultMatId = state.materials[0]?.id || state.activeMaterialId;
    const accentMatId = state.materials[1]?.id;

    const result = analyzeAndSegmentMeshGeometry(currentModelObj, {
      angleThresholdDeg: merged.angleThresholdDeg,
      normalWeight: merged.normalWeight,
      detectConcaveSeams: merged.detectConcaveSeams,
      targetComponents: merged.targetComponents,
      defaultMaterialId: defaultMatId,
      accentMaterialId: accentMatId,
    });

    lastSharpCreases = result.sharpCreasePositions;
    lastConcaveSeams = result.concaveSeamPositions;

    disposeGuideMaterials();

    store.update(
      (s) => {
        s.splitStrategy = 'geometry-analyzer';
        s.analyzerOptions = merged;
        s.lastGeometryAnalysis = result.summary;
        s.zones = result.zones;
        s.activeZoneId = result.zones.length > 1 ? result.zones[0].id : 'all';
        s.activeMaterialId = result.zones[0]?.materialId || defaultMatId;
        s.selectedZoneIds = [];
        s.selectedFaces = {};
        if (showGuideAfter) {
          s.showZoneColors = true;
        }
        store.syncMeshAssignmentsFromZones();
      },
      'geometry-analyze',
      !silent
    );

    if (merged.showCreaseOverlay) {
      viewport.setCreaseOverlay(lastSharpCreases, lastConcaveSeams);
    } else {
      viewport.setCreaseOverlay(null, null);
    }

    syncViewportSelectionState();
    void syncMaterialsToModel(false);

    if (!silent) {
      const names = result.zones.map((z) => z.name).join(', ');
      showToast(
        `Geometry Analyzer found ${result.summary.sharpCreaseCount} sharp creases & segmented ${result.zones.length} components: ${names}`,
        'success',
        3600
      );
    }
  }

  /**
   * Uses a 4-angle 3D-colored turnaround sheet + high-reasoning Gemini Vision (or optional FLUX Kontext mask)
   * with optional user part hints to accurately separate real parts from ANY angle.
   */
  async function runAISemanticSplit(
    provider: AISplitProvider = 'gemini',
    partHint = '',
    symmetryMode: SymmetryMode = 'auto'
  ): Promise<void> {
    if (!currentModelObj) return;
    const state = store.getState();

    if (provider === 'gemini' && state.preferences.aiModePreference === 'local') {
      showToast('AI is set to Local Only mode. Switch AI mode to Auto in Settings or the AI tab.', 'warning', 3500);
      return;
    }

    setLoading(
      true,
      provider === 'flux'
        ? 'FLUX Kontext is painting a 4-view 360° mask...'
        : 'AI is inspecting 6-view 360° turnaround with symmetry...'
    );
    try {
      const prevGuide = state.showZoneColors;
      if (prevGuide) {
        state.showZoneColors = false;
        await syncMaterialsToModel(false);
      }

      const { patches, descriptors, symmetry } = prepareSuperPatchesForAI(
        currentModelObj,
        viewport.camera,
        symmetryMode
      );

      if (descriptors.length < 2) {
        throw new Error('Model geometry is too simple to subdivide further.');
      }

      let imageBase64 = '';
      let fluxCapture: ReturnType<ViewportEngine['capture4ViewFluxSheetForAI']> | null = null;
      if (provider === 'gemini') {
        // Paint vivid 3D-consistent debug colors onto each super-patch, render 6-view 360° sheet, then restore immediately
        const restoreMaterials = paintSuperPatchesTemporarily(patches);
        try {
          imageBase64 = viewport.captureMultiViewTurnaroundForAI(patches);
        } finally {
          restoreMaterials();
        }
      } else {
        fluxCapture = viewport.capture4ViewFluxSheetForAI();
        imageBase64 = fluxCapture.imageBase64;
      }

      const res = await fetch('/api/ai/segregate-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          filename: state.modelInfo.filename,
          patches: descriptors,
          provider,
          partHint,
          symmetryLabel: symmetry.label,
          multiView: true,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        objectType?: string;
        parts?: AISemanticPartInput[];
        maskImageDataUrl?: string;
      };

      let resolvedParts: AISemanticPartInput[] = [];
      if (!res.ok) {
        throw new Error(payload.error || 'AI Smart Split failed. Try rotating to a clearer side view.');
      }

      if (provider === 'flux' && payload.maskImageDataUrl && fluxCapture) {
        resolvedParts = await groupPatchesFromMultiViewFluxMask(
          patches,
          payload.maskImageDataUrl,
          fluxCapture.views,
          fluxCapture.invModelRot
        );
      } else if (Array.isArray(payload.parts)) {
        resolvedParts = payload.parts;
      }

      if (resolvedParts.length === 0) {
        throw new Error('Could not separate distinct parts from this angle. Try rotating to a clearer profile view.');
      }

      const defaultMatId = state.materials[0]?.id || state.activeMaterialId;
      const accentMatId = state.materials[1]?.id;
      const zones = applyAISegregationToModel(
        currentModelObj,
        patches,
        resolvedParts,
        defaultMatId,
        accentMatId,
        symmetry
      );

      disposeGuideMaterials();

      store.update(
        (s) => {
          s.splitStrategy = 'ai-semantic';
          s.zones = zones;
          s.activeZoneId = zones[0]?.id || 'all';
          s.activeMaterialId = zones[0]?.materialId || defaultMatId;
          s.selectedZoneIds = [];
          s.selectedFaces = {};
          s.showZoneColors = true;
          store.syncMeshAssignmentsFromZones();
        },
        'zones-split',
        true
      );
      syncViewportSelectionState();

      await syncMaterialsToModel(false);
      const names = zones.map((z) => z.name).join(', ');
      const symTag = symmetry.symX || symmetry.symZ ? ` (${symmetry.label} symmetry)` : '';
      showToast(
        `${provider === 'flux' ? 'FLUX 4-View' : 'AI 360°'} split ${payload.objectType || 'model'} into ${zones.length} parts${symTag}: ${names}`,
        'success',
        4500
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI Smart Split failed.', 'error', 4800);
      runZoneSplit(state.splitStrategy === 'ai-semantic' ? 'surfaces' : state.splitStrategy, state.targetZoneCount, state.surfaceAngleDeg, true);
    } finally {
      setLoading(false);
    }
  }

  function handleMirrorZones(mode: MirrorSideMode): void {
    if (!currentModelObj) return;
    const state = store.getState();
    if (state.zones.length < 2) {
      showToast('Split the model into at least 2 areas before mirroring.', 'info', 2200);
      return;
    }
    const mirrored = mirrorZonesAcrossPlane(currentModelObj, state.zones, mode, viewport.camera);
    disposeGuideMaterials();
    store.update(
      (s) => {
        s.zones = mirrored;
        s.selectedFaces = {};
        if (!mirrored.some((z) => z.id === s.activeZoneId)) {
          s.activeZoneId = mirrored[0]?.id || 'all';
        }
        store.syncMeshAssignmentsFromZones();
      },
      'zones-mirror',
      true
    );
    syncViewportSelectionState();
    void syncMaterialsToModel(false);
    const labelMap: Record<MirrorSideMode, string> = {
      'camera-to-back': 'Mirrored visible side onto the opposite back side (3D local).',
      'front-to-back': 'Mirrored Front (+Z) parts onto Back (-Z) side.',
      'back-to-front': 'Mirrored Back (-Z) parts onto Front (+Z) side.',
      'right-to-left': 'Mirrored Right (+X) parts onto Left (-X) side.',
      'left-to-right': 'Mirrored Left (-X) parts onto Right (+X) side.',
    };
    showToast(labelMap[mode], 'success', 2600);
  }

  function mountSampleModel(sampleId: SampleModelId): void {
    if (currentModelObj) {
      disposeObject3D(currentModelObj);
    }
    originalModelMaterials.clear();
    disposeGuideMaterials();
    lastSharpCreases = null;
    lastConcaveSeams = null;
    viewport.setCreaseOverlay(null, null);
    viewport.setSlicePlanePreview(null);
    panel.clearSlicePlanePreview();

    const group = buildSampleModel(sampleId);
    currentModelObj = group;
    viewport.setModel(group);

    const state = store.getState();
    const primaryId = state.materials[0].id;
    const accentId = state.materials[1]?.id || primaryId;

    const assignments: Record<string, string> = {};
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const grp = child.userData.groupName;
        assignments[child.uuid] = grp === 'Accents' ? accentId : primaryId;
      }
    });

    const sampleNames: Record<SampleModelId, string> = {
      'calibration-orb': 'Calibration_Orb_Default.glb',
      'torus-knot': 'Studio_TorusKnot_Default.glb',
      'machined-visor': 'Machined_Helmet_Default.glb',
      'studio-cube': 'Beveled_Block_Default.glb',
    };

    const info = analyzeModel(group, sampleNames[sampleId], true, assignments, primaryId);
    info.sampleId = sampleId;

    // For single-mesh built-in samples like Torus Knot or Studio Cube, automatically split into 3 clean regions so the user can test area variations immediately!
    const initialStrategy: SplitStrategy = info.meshCount <= 1 ? 'spatial-clusters' : 'parts';

    store.update((s) => {
      s.modelInfo = info;
      s.meshAssignments = assignments;
      s.uploadedModelBinary = undefined;
      s.uploadedModelFormat = undefined;
      s.showZoneColors = false;
      s.selectMode = 'off';
      s.selectedZoneIds = [];
      s.selectedFaces = {};
      s.lastGeometryAnalysis = null;
      s.analyzerOptions = { ...s.analyzerOptions, showCreaseOverlay: false };
    }, 'model-loaded');
    syncViewportSelectionState();

    runZoneSplit(initialStrategy, info.meshCount <= 1 ? 3 : 4, 32, true);
    viewport.applyCameraPreset(
      store.getState().viewport.cameraPreset,
      store.getState().viewport.cameraDistance,
      true
    );
  }

  async function handleModelFileUpload(file: File): Promise<void> {
    setLoading(true, `Importing ${file.name}...`);
    try {
      const loaded = await loadModelFromFile(file);
      if (currentModelObj) {
        disposeObject3D(currentModelObj);
      }
      disposeGuideMaterials();
      lastSharpCreases = null;
      lastConcaveSeams = null;
      viewport.setCreaseOverlay(null, null);
      viewport.setSlicePlanePreview(null);
      panel.clearSlicePlanePreview();
      currentModelObj = loaded.object;
      originalModelMaterials = loaded.originalMaterials;
      viewport.setModel(loaded.object);

      const state = store.getState();
      const activeId = state.activeMaterialId;
      const assignments: Record<string, string> = {};
      for (const m of loaded.info.meshes) {
        assignments[m.uuid] = activeId;
      }

      store.update((s) => {
        s.modelInfo = loaded.info;
        s.meshAssignments = assignments;
        s.uploadedModelBinary = loaded.rawBinary;
        s.uploadedModelFormat = loaded.format;
        s.projectName = file.name.replace(/\.[^.]+$/, '');
        s.showZoneColors = false;
        s.selectMode = 'off';
        s.selectedZoneIds = [];
        s.selectedFaces = {};
        s.lastGeometryAnalysis = null;
        s.analyzerOptions = { ...s.analyzerOptions, showCreaseOverlay: false };
      }, 'model-loaded');
      syncViewportSelectionState();

      // Automatically run the Mesh Geometry Analyzer (90° angle detection + normal vector clustering)
      // on imported GLB/3D models so distinct logical components (blades, handles, guards) are ready immediately!
      runGeometryAnalyzer({}, true, false);

      viewport.applyCameraPreset('product-hero', 4.1, true);
      const analyzed = store.getState().zones;
      const partNames = analyzed.map((z) => z.name).join(', ');
      showToast(
        `Imported "${file.name}" — Geometry Analyzer segmented ${analyzed.length} components: ${partNames}.`,
        'success',
        3800
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load 3D model.', 'error', 5000);
    } finally {
      setLoading(false);
      fileInput.value = '';
    }
  }

  // Drag & Drop 3D Model Import
  let dragDepth = 0;
  canvasWrap.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  });
  canvasWrap.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  canvasWrap.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.add('hidden');
  });
  canvasWrap.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.add('hidden');
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleModelFileUpload(file);
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void handleModelFileUpload(file);
  });

  async function saveAsCustomPreset(recipe: MaterialRecipe): Promise<void> {
    const copy = cloneRecipe(recipe);
    copy.id = uid('cpreset');
    copy.category = 'custom';
    copy.source = 'custom';
    await projectManager.saveCustomPreset(copy);
    const list = await projectManager.listCustomPresets();
    store.update((s) => {
      s.customPresets = list;
    }, 'custom-presets');
    showToast(`Saved "${copy.name}" to Presets.`, 'success');
  }

  // Unified Right Panel Controller
  const panel = new UnifiedPanelController({
    onSelectTab: (tab) => {
      if (tab !== 'areas') {
        panel.clearSlicePlanePreview();
        viewport.setSlicePlanePreview(null);
      }
      store.update((s) => (s.activeTab = tab), 'tab');
    },
    onApplyPreset: (recipe) => {
      store.applyRecipeToActiveTarget(recipe, 'apply-preset');
      const st = store.getState();
      if (st.showZoneColors || st.selectMode !== 'off') {
        store.update((s) => {
          s.showZoneColors = false;
          s.selectMode = 'off';
        }, 'guide-off');
        syncViewportSelectionState();
      }
      void syncMaterialsToModel(false);
    },
    onUpdateMaterial: (mutator, needsTextures, recordHistory = false) => {
      const st = store.getState();
      if (st.showZoneColors || st.selectMode !== 'off') {
        st.showZoneColors = false;
        st.selectMode = 'off';
        syncViewportSelectionState();
      }
      store.updateActiveMaterial(
        mutator,
        recordHistory ? 'material-commit' : 'material-drag',
        recordHistory
      );
      scheduleMaterialSync(needsTextures);
    },
    onSaveCustomPreset: (recipe) => void saveAsCustomPreset(recipe),
    onDeleteCustomPreset: async (id) => {
      await projectManager.deleteCustomPreset(id);
      const list = await projectManager.listCustomPresets();
      store.update((s) => (s.customPresets = list), 'custom-presets');
      showToast('Deleted custom preset.', 'info');
    },
    onOpenTextureMaps: () => openTextureMapGeneratorModal(store.getActiveMaterial()),
    onResetMaterial: () => {
      const fresh = createBaseRecipe({ name: store.getActiveMaterial().name });
      store.applyRecipeToActiveTarget(fresh, 'reset-material');
      void syncMaterialsToModel(false);
      showToast('Reset material to studio default.', 'info');
    },
    onRunSplit: (strategy, targetCount, angleDeg) => {
      runZoneSplit(strategy, targetCount, angleDeg, false);
    },
    onRunGeometryAnalyzer: (options) => {
      runGeometryAnalyzer(options, false, true);
    },
    onToggleCreaseOverlay: () => {
      const st = store.getState();
      const nextShow = !st.analyzerOptions.showCreaseOverlay;
      store.update((s) => {
        s.analyzerOptions = { ...s.analyzerOptions, showCreaseOverlay: nextShow };
      }, 'crease-overlay');
      if (nextShow) {
        if (!lastSharpCreases && currentModelObj) {
          runGeometryAnalyzer({ showCreaseOverlay: true }, true, false);
        } else {
          viewport.setCreaseOverlay(lastSharpCreases, lastConcaveSeams);
        }
      } else {
        viewport.setCreaseOverlay(null, null);
      }
    },
    onRunAISplit: (provider, partHint, symmetryMode) => {
      void runAISemanticSplit(provider, partHint, symmetryMode);
    },
    onMirrorZones: (mode) => {
      handleMirrorZones(mode);
    },
    onSplitSingleZone: (zoneId) => {
      if (!currentModelObj) return;
      const st = store.getState();
      const target = st.zones.find((z) => z.id === zoneId);
      if (!target) return;
      const defaultMatId = st.materials[0]?.id || st.activeMaterialId;
      const result = splitZoneBySpatialCut(currentModelObj, st.zones, zoneId, defaultMatId);
      disposeGuideMaterials();
      store.update(
        (s) => {
          s.zones = result.zones;
          s.activeZoneId = result.newZoneId;
          s.selectedFaces = {};
          store.syncMeshAssignmentsFromZones();
        },
        'zone-split-single',
        true
      );
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
      showToast(`Split "${target.name}" into 2 separate parts.`, 'success', 2200);
    },
    onPreviewSlicePlane: (preview) => {
      viewport.setSlicePlanePreview(preview);
    },
    onCommitSlicePlane: (axis, normalizedPos, scope) => {
      if (!currentModelObj) return;
      const st = store.getState();
      const defaultMatId = st.materials[0]?.id || st.activeMaterialId;
      const result = sliceZoneWithPlane(currentModelObj, st.zones, {
        axis,
        normalizedPos,
        scope,
        activeZoneId: st.activeZoneId,
        defaultMaterialId: defaultMatId,
      });
      viewport.setSlicePlanePreview(null);
      if (result.zones === st.zones) {
        showToast('Move the cutting plane so it intersects the target part.', 'info', 2400);
        return;
      }
      disposeGuideMaterials();
      store.update(
        (s) => {
          s.zones = result.zones;
          s.activeZoneId = result.newZoneId;
          s.selectedFaces = {};
          s.showZoneColors = true;
          store.syncMeshAssignmentsFromZones();
        },
        'zone-plane-slice',
        true
      );
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
      showToast(`Sliced cleanly along ${axis.toUpperCase()} plane into ${result.zones.length} areas.`, 'success', 2600);
    },
    onSetSelectMode: (mode: SelectMode) => {
      store.setSelectMode(mode);
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
    },
    onToggleFisheye: () => {
      store.update((s) => (s.fisheyeEnabled = !s.fisheyeEnabled), 'fisheye');
      syncViewportSelectionState();
    },
    onSelectZone: (zoneId, shiftKey = false) => {
      const st = store.getState();
      if (zoneId !== 'all' && (st.selectMode === 'mesh' || shiftKey)) {
        if (st.selectMode === 'off') store.setSelectMode('mesh');
        store.toggleZoneMultiSelect(zoneId);
        syncViewportSelectionState();
        void syncMaterialsToModel(true);
        return;
      }
      store.selectZone(zoneId);
      if (store.getState().showZoneColors || store.getState().selectMode !== 'off') {
        void syncMaterialsToModel(true);
      }
    },
    onToggleZoneLock: (zoneId) => {
      store.update(
        (s) => {
          const z = s.zones.find((item) => item.id === zoneId);
          if (z) z.locked = !z.locked;
        },
        'zone-lock',
        true
      );
    },
    onRenameZone: (zoneId, name) => {
      store.update(
        (s) => {
          const z = s.zones.find((item) => item.id === zoneId);
          if (z) z.name = name;
        },
        'zone-rename',
        true
      );
    },
    onToggleZoneColors: () => {
      store.update((s) => (s.showZoneColors = !s.showZoneColors), 'zone-guide');
      void syncMaterialsToModel(false);
    },
    onApplyLookToAllZones: () => {
      store.applyCurrentLookToAllZones();
      void syncMaterialsToModel(false);
    },
    onRestoreOriginalMaterials: () => {
      if (!currentModelObj || originalModelMaterials.size === 0) return;
      store.update((s) => (s.showZoneColors = false), 'restore-orig');
      currentModelObj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const orig = originalModelMaterials.get(child.uuid);
          if (orig) {
            (child as THREE.Mesh).material = Array.isArray(orig)
              ? orig.map((m) => m.clone())
              : orig.clone();
          }
        }
      });
      viewport.requestRender();
      showToast('Restored original uploaded materials.', 'info');
    },
    hasOriginalMaterials: () => originalModelMaterials.size > 0,
    onApplyVariation: (item) => {
      if (store.getState().showZoneColors) {
        store.getState().showZoneColors = false;
      }
      store.applyVariationItem(item);
      void syncMaterialsToModel(false);
    },
    onRandomizeAreaColors: () => {
      const s = store.getState();
      if (s.showZoneColors) {
        s.showZoneColors = false;
      }
      const nextSeed = Math.floor(Math.random() * 899999) + 10000;
      const quickItem = createQuickAreaColorway(
        {
          baseMaterial: store.getActiveMaterial(),
          zones: s.zones,
          materials: s.materials,
          activeZoneId: s.activeZoneId,
        },
        s.variationOptions,
        nextSeed
      );
      store.applyVariationItem(quickItem);
      void syncMaterialsToModel(false);
      const unlocked = s.zones.filter((z) => !z.locked).length;
      showToast(
        unlocked > 1
          ? `Randomised colours across ${unlocked} unlocked areas.`
          : 'Randomised model colour.',
        'info',
        1600
      );
    },
    onExportBatchGlbs: async (items, delivery, onProgress, signal) => {
      const s = store.getState();
      if (s.showZoneColors) {
        store.update((st) => (st.showZoneColors = false), 'guide-off');
        await syncMaterialsToModel(false);
      }
      const res = await exportVariationBatchGLBs({
        projectName: s.projectName || s.modelInfo.filename.replace(/\.[^.]+$/, ''),
        modelGroup: viewport.getModelGroup(),
        zones: s.zones,
        baseMaterials: s.materials,
        variations: items,
        delivery,
        onProgress,
        signal,
      });
      return { exportedCount: res.exportedCount, filename: res.filename };
    },
    onExportSingleVariationGlb: async (item, index) => {
      const s = store.getState();
      try {
        const filename = await exportSingleVariationGLB({
          projectName: s.projectName || s.modelInfo.filename.replace(/\.[^.]+$/, ''),
          modelGroup: viewport.getModelGroup(),
          zones: s.zones,
          baseMaterials: s.materials,
          variation: item,
          index,
        });
        showToast(`Downloaded ${filename}`, 'success', 2400);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'GLB export failed.', 'error');
      }
    },
    onSaveVariationCollection: async (items) => {
      const active = store.getActiveMaterial();
      await projectManager.saveVariationCollection({
        id: uid('vcol'),
        name: `${active.name} Batch (${items.length})`,
        createdAt: Date.now(),
        baseMaterialName: active.name,
        items,
      });
      showToast('Saved variation batch locally.', 'success');
    },
    onMutateState: (mut, reason, recordHistory = false) => {
      store.update(mut, reason, recordHistory);
    },
    getAiModePreference: () => store.getState().preferences.aiModePreference,
    setAiModePreference: (mode) => {
      store.update((s) => {
        s.preferences.aiModePreference = mode;
        savePreferences(s.preferences);
      }, 'prefs');
    },
  });

  const topBarCallbacks = {
    onImportModel: () => fileInput.click(),
    onSelectStepTab: (tab: 'areas' | 'look' | 'variations') => {
      if (tab !== 'areas') {
        panel.clearSlicePlanePreview();
        viewport.setSlicePlanePreview(null);
      }
      store.update((s) => (s.activeTab = tab), 'tab');
    },
    onUndo: () => {
      if (store.undo()) {
        void syncMaterialsToModel(false);
        showToast('Undone.', 'info', 1200);
      }
    },
    onRedo: () => {
      if (store.redo()) {
        void syncMaterialsToModel(false);
        showToast('Redone.', 'info', 1200);
      }
    },
    onOpenProjects: () =>
      openProjectsModal(store.getState(), {
        onSaveProject: async (name) => {
          const s = store.getState();
          const proj: SavedProject = {
            id: s.projectId,
            name,
            updatedAt: Date.now(),
            thumbnail: viewport.captureImage('png'),
            modelFilename: s.modelInfo.filename,
            isDefaultModel: s.modelInfo.isDefault,
            sampleModelId: s.modelInfo.sampleId,
            modelBinary: s.uploadedModelBinary,
            modelFormat: s.uploadedModelFormat,
            splitStrategy: s.splitStrategy,
            targetZoneCount: s.targetZoneCount,
            surfaceAngleDeg: s.surfaceAngleDeg,
            materials: s.materials.map(cloneRecipe),
            activeMaterialId: s.activeMaterialId,
            meshAssignments: { ...s.meshAssignments },
            zones: s.zones.map((z) => ({ ...z })),
            viewport: { ...s.viewport },
            variations: s.variations,
          };
          await projectManager.saveProject(proj);
          store.update((st) => (st.projectName = name), 'project-saved');
          showToast(`Saved project "${name}" locally.`, 'success');
        },
        onLoadProject: async (proj) => {
          setLoading(true, `Restoring "${proj.name}"...`);
          try {
            materialEngine.disposeAll();
            disposeGuideMaterials();
            store.update((s) => {
              s.projectId = proj.id;
              s.projectName = proj.name;
              s.materials = proj.materials.map(cloneRecipe);
              s.activeMaterialId = proj.activeMaterialId;
              s.viewport = { ...proj.viewport };
              s.variations = proj.variations || [];
              s.showZoneColors = false;
            }, 'project-load-init');

            viewport.applyViewportSettings(proj.viewport, true);

            if (!proj.isDefaultModel && proj.modelBinary && proj.modelFormat) {
              const loaded = await loadModelFromBuffer(
                proj.modelBinary,
                proj.modelFilename,
                proj.modelFormat
              );
              if (currentModelObj) disposeObject3D(currentModelObj);
              currentModelObj = loaded.object;
              originalModelMaterials = loaded.originalMaterials;
              viewport.setModel(loaded.object);

              store.update((s) => {
                s.modelInfo = loaded.info;
                s.uploadedModelBinary = proj.modelBinary;
                s.uploadedModelFormat = proj.modelFormat;
              }, 'project-loaded');

              runZoneSplit(
                proj.splitStrategy || (loaded.info.meshCount > 1 ? 'parts' : 'surfaces'),
                proj.targetZoneCount || 4,
                proj.surfaceAngleDeg || 32,
                true
              );
            } else {
              mountSampleModel(proj.sampleModelId || 'calibration-orb');
              if (proj.splitStrategy) {
                runZoneSplit(
                  proj.splitStrategy,
                  proj.targetZoneCount || 4,
                  proj.surfaceAngleDeg || 32,
                  true
                );
              }
            }

            // Re-apply saved zone materialIds/names/locks by index when matching
            if (proj.zones && proj.zones.length > 0) {
              store.update((s) => {
                s.zones.forEach((z, idx) => {
                  const saved = proj.zones?.[idx];
                  if (saved) {
                    z.name = saved.name;
                    z.locked = saved.locked;
                    if (s.materials.some((m) => m.id === saved.materialId)) {
                      z.materialId = saved.materialId;
                    }
                  }
                });
                store.syncMeshAssignmentsFromZones();
              }, 'project-zones-restored');
            }

            await syncMaterialsToModel(false);
            showToast(`Loaded project "${proj.name}".`, 'success');
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Could not load project.', 'error');
          } finally {
            setLoading(false);
          }
        },
        onLoadCollection: (col) => {
          store.update((s) => {
            s.variations = col.items;
            s.activeTab = 'variations';
          }, 'collection-loaded');
          showToast(`Loaded "${col.name}".`, 'success');
        },
        onImportRecipeJson: async (file) => {
          try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const validated = validateMaterialRecipe(parsed, 'custom');
            store.applyRecipeToActiveTarget(validated.recipe, 'import-json');
            await syncMaterialsToModel(false);
            showToast(`Imported "${validated.recipe.name}".`, 'success');
          } catch {
            showToast('Invalid JSON material recipe file.', 'error');
          }
        },
      }),
    onOpenExport: () => {
      // Ensure guide colors are off before exporting the real PBR model
      if (store.getState().showZoneColors) {
        store.update((s) => (s.showZoneColors = false), 'guide-off');
        void syncMaterialsToModel(false);
      }
      openExportModal(store.getState(), viewport);
    },
    onOpenSettings: () =>
      openSettingsModal(store.getState().preferences, viewport.isSoftwareGl, (nextPrefs) => {
        store.update((s) => {
          s.preferences = nextPrefs;
          s.viewport.autoRotateSpeed = nextPrefs.autoRotateSpeed;
        }, 'prefs');
        viewport.applyViewportSettings(store.getState().viewport, false);
        void syncMaterialsToModel(false);
      }),
  };

  const vpBarCallbacks = {
    onSelectSampleModel: (id: SampleModelId) => mountSampleModel(id),
    onResetCamera: () => {
      store.update((s) => {
        s.viewport.cameraPreset = 'product-hero';
        s.viewport.cameraDistance = 4.1;
      }, 'viewport');
      viewport.resetModelRotation();
      viewport.applyCameraPreset('product-hero', 4.1, false);
    },
    onToggleSelectMode: () => {
      const cur = store.getState().selectMode;
      store.setSelectMode(cur === 'off' ? 'mesh' : 'off');
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
    },
    onToggleFisheye: () => {
      store.update((s) => (s.fisheyeEnabled = !s.fisheyeEnabled), 'fisheye');
      syncViewportSelectionState();
    },
    onChangeGridStyle: (style: GridStyle) => {
      store.update((s) => {
        s.viewport.gridStyle = style;
        s.viewport.showGrid = style !== 'none';
      }, 'viewport');
      viewport.setGridStyle(style);
    },
    onToggleZoneColors: () => {
      store.update((s) => (s.showZoneColors = !s.showZoneColors), 'zone-guide');
      void syncMaterialsToModel(false);
    },
    onOpenStudio: () =>
      openPresentationStudioModal(store.getState(), viewport, (mut) => {
        store.update((s) => mut(s.viewport), 'viewport');
        viewport.applyViewportSettings(store.getState().viewport, false);
      }),
    onToggleWireframe: () => {
      store.update((s) => (s.viewport.wireframe = !s.viewport.wireframe), 'viewport');
      void syncMaterialsToModel(true);
    },
    onToggleAutoRotate: () => {
      store.update((s) => (s.viewport.autoRotate = !s.viewport.autoRotate), 'viewport');
      viewport.applyViewportSettings(store.getState().viewport);
    },
    onQuickSnapshot: () => {
      const url = viewport.captureImage('png');
      const name = sanitizeFilename(store.getState().projectName);
      triggerDownload(dataUrlToBlob(url), `${name}_preview.png`);
      showToast('PNG snapshot saved.', 'success');
    },
  };

  const selectionBarCallbacks = {
    onSetSelectMode: (mode: SelectMode) => {
      store.setSelectMode(mode);
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
    },
    onSetFacePickMode: (mode: FacePickMode) => {
      store.update((s) => (s.facePickMode = mode), 'face-pick-mode');
      syncViewportSelectionState();
    },
    onToggleFisheye: () => {
      store.update((s) => (s.fisheyeEnabled = !s.fisheyeEnabled), 'fisheye');
      syncViewportSelectionState();
    },
    onGrowFaces: () => {
      if (!currentModelObj) return;
      const st = store.getState();
      const grown = growFaceSelection(currentModelObj, st.selectedFaces);
      store.update((s) => (s.selectedFaces = grown), 'face-select');
      viewport.updateFaceSelectionOverlay(grown);
    },
    onApplyFacesToZone: (targetZoneId: string) => {
      if (!currentModelObj) return;
      const st = store.getState();
      if (store.getSelectedFaceCount() === 0) return;

      const defaultMatId = st.materials[0]?.id || st.activeMaterialId;
      const isNew = targetZoneId === '__new__';
      const newAreaName = `Custom Area ${st.zones.length + 1}`;
      const result = applySelectedFacesToZone(
        currentModelObj,
        st.selectedFaces,
        st.zones,
        targetZoneId,
        newAreaName,
        defaultMatId
      );

      disposeGuideMaterials();
      store.update(
        (s) => {
          s.zones = result.zones;
          s.activeZoneId = result.activeZoneId;
          s.selectedFaces = {};
          store.syncMeshAssignmentsFromZones();
        },
        'zones-faces-applied',
        true
      );
      syncViewportSelectionState();
      void syncMaterialsToModel(false);

      const dest = result.zones.find((z) => z.id === result.activeZoneId);
      showToast(
        isNew
          ? `Created "${dest?.name || newAreaName}" from selected faces.`
          : `Assigned selected faces to "${dest?.name || 'Area'}".`,
        'success',
        2400
      );
    },
    onMeshAction: (action: 'merge' | 'select-all' | 'invert' | 'lock' | 'unlock' | 'clear') => {
      const st = store.getState();
      if (action === 'select-all') {
        store.selectAllZones();
        void syncMaterialsToModel(true);
      } else if (action === 'invert') {
        store.invertZoneSelection();
        void syncMaterialsToModel(true);
      } else if (action === 'clear') {
        store.clearSelection();
        void syncMaterialsToModel(true);
      } else if (action === 'lock' || action === 'unlock') {
        const set = new Set(st.selectedZoneIds);
        if (set.size === 0) return;
        const lockVal = action === 'lock';
        store.update(
          (s) => {
            s.zones.forEach((z) => {
              if (set.has(z.id)) z.locked = lockVal;
            });
          },
          'zone-lock',
          true
        );
        showToast(`${lockVal ? 'Locked' : 'Unlocked'} ${set.size} selected parts.`, 'info', 1800);
      } else if (action === 'merge') {
        if (!currentModelObj || st.selectedZoneIds.length < 2) return;
        const count = st.selectedZoneIds.length;
        const { zones, mergedZoneId } = mergeSelectedZones(
          currentModelObj,
          st.zones,
          st.selectedZoneIds
        );
        disposeGuideMaterials();
        store.update(
          (s) => {
            s.zones = zones;
            s.activeZoneId = mergedZoneId;
            s.selectedZoneIds = [mergedZoneId];
            store.syncMeshAssignmentsFromZones();
          },
          'zones-merged',
          true
        );
        void syncMaterialsToModel(false);
        showToast(`Merged ${count} parts into one unified area.`, 'success', 2200);
      }
    },
    onClearSelection: () => {
      store.clearSelection();
      syncViewportSelectionState();
      void syncMaterialsToModel(true);
    },
    onExitSelectMode: () => {
      store.setSelectMode('off');
      syncViewportSelectionState();
      void syncMaterialsToModel(false);
    },
  };

  const zoneBarCallbacks = {
    onSelectZone: (zoneId: string | 'all', shiftKey = false) => {
      const st = store.getState();
      if (zoneId !== 'all' && (st.selectMode === 'mesh' || shiftKey)) {
        if (st.selectMode === 'off') store.setSelectMode('mesh');
        store.toggleZoneMultiSelect(zoneId);
        syncViewportSelectionState();
        void syncMaterialsToModel(true);
        return;
      }
      store.selectZone(zoneId);
      if (store.getState().showZoneColors || store.getState().selectMode !== 'off') {
        void syncMaterialsToModel(true);
      }
    },
    onToggleZoneLock: (zoneId: string) => {
      store.update(
        (s) => {
          const z = s.zones.find((item) => item.id === zoneId);
          if (z) z.locked = !z.locked;
        },
        'zone-lock',
        true
      );
    },
    onOpenAreasTab: () => {
      store.update((s) => (s.activeTab = 'areas'), 'tab');
    },
    onRunAISplit: () => {
      void runAISemanticSplit(
        panel.getSelectedAISplitProvider(),
        panel.getAIPartHint(),
        panel.getAISymmetryMode()
      );
    },
  };

  function renderAllUI(reason: string): void {
    const state = store.getState();

    // Fast-path face selection strokes so brush painting stays silky at 60fps
    if (reason === 'face-select') {
      renderSelectionModeBar(selectBarEl, state, selectionBarCallbacks);
      return;
    }

    // Avoid tearing down range inputs mid-drag
    if (reason === 'material-drag' || reason === 'viewport-bg') {
      renderBottomZoneBar(zoneBarEl, state, zoneBarCallbacks);
      return;
    }

    renderTopBar(
      topbarEl,
      store.canUndo(),
      store.canRedo(),
      state.activeTab,
      !state.modelInfo.isDefault,
      topBarCallbacks
    );
    renderViewportTopBar(vpTopEl, state, vpBarCallbacks);
    renderSelectionModeBar(selectBarEl, state, selectionBarCallbacks);
    renderBottomZoneBar(zoneBarEl, state, zoneBarCallbacks);
    panel.render(rightPanelEl, state);
  }

  store.subscribe((_state, reason) => {
    renderAllUI(reason);
  });

  // Keyboard shortcuts (Undo / Redo / Escape Select Mode)
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (e.key === 'Escape') {
      panel.clearSlicePlanePreview();
      viewport.setSlicePlanePreview(null);
      const st = store.getState();
      if (st.selectMode === 'face' && store.getSelectedFaceCount() > 0) {
        store.clearSelection();
        syncViewportSelectionState();
      } else if (st.selectMode !== 'off') {
        store.setSelectMode('off');
        syncViewportSelectionState();
        void syncMaterialsToModel(false);
      } else {
        renderAllUI('slice-cancel');
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      topBarCallbacks.onUndo();
    } else if (
      ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
      ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
    ) {
      e.preventDefault();
      topBarCallbacks.onRedo();
    }
  });

  // Load saved custom presets from IndexedDB
  void projectManager
    .listCustomPresets()
    .then((presets) => {
      if (presets.length > 0) {
        store.update((s) => (s.customPresets = presets), 'custom-presets');
      }
    })
    .catch(() => {
      // IndexedDB unavailable
    });

  mountSampleModel('calibration-orb');
  renderAllUI('init');
  refreshIcons(root);
}

export type { AppState } from './state.ts';
