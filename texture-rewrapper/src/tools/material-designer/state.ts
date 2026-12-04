import type {
  FacePickMode,
  GeometryAnalysisSummary,
  GeometryAnalyzerOptions,
  MaterialRecipe,
  ModelInfo,
  ModelZone,
  PanelTab,
  SelectMode,
  SplitStrategy,
  UserPreferences,
  VariationItem,
  VariationOptions,
  ViewportSettings,
} from './types.ts';
import { cloneRecipe, uid } from './ai/recipe-validator.ts';
import { PRESET_LIBRARY } from './materials/preset-library.ts';
import { loadPreferences } from './core/project-manager.ts';

export interface HistorySnapshot {
  materials: MaterialRecipe[];
  activeMaterialId: string;
  zones: ModelZone[];
  activeZoneId: string | 'all';
}

export interface AppState {
  projectId: string;
  projectName: string;
  activeTab: PanelTab;
  materials: MaterialRecipe[];
  activeMaterialId: string;
  zones: ModelZone[];
  activeZoneId: string | 'all';
  splitStrategy: SplitStrategy;
  targetZoneCount: number;
  surfaceAngleDeg: number;
  analyzerOptions: GeometryAnalyzerOptions;
  lastGeometryAnalysis: GeometryAnalysisSummary | null;
  showZoneColors: boolean;
  selectMode: SelectMode;
  facePickMode: FacePickMode;
  fisheyeEnabled: boolean;
  selectedZoneIds: string[];
  selectedFaces: Record<string, number[]>;
  meshAssignments: Record<string, string>;
  customPresets: MaterialRecipe[];
  modelInfo: ModelInfo;
  viewport: ViewportSettings;
  variations: VariationItem[];
  variationOptions: VariationOptions;
  preferences: UserPreferences;
  uploadedModelBinary?: ArrayBuffer;
  uploadedModelFormat?: string;
}

type StateListener = (state: AppState, reason: string) => void;

const MAX_HISTORY = 40;

export class DesignerStore {
  private state: AppState;
  private listeners = new Set<StateListener>();
  private undoStack: HistorySnapshot[] = [];
  private redoStack: HistorySnapshot[] = [];

  constructor() {
    const prefs = loadPreferences();
    const primaryMat = cloneRecipe(
      PRESET_LIBRARY.find((p) => p.id === 'preset_black_metal') || PRESET_LIBRARY[0]
    );
    primaryMat.id = uid('mat');
    primaryMat.name = 'Blackened Steel';

    const accentMat = cloneRecipe(
      PRESET_LIBRARY.find((p) => p.id === 'preset_gold') || PRESET_LIBRARY[2]
    );
    accentMat.id = uid('mat');
    accentMat.name = 'Gilded Brass Trim';

    this.state = {
      projectId: uid('proj'),
      projectName: 'Calibration Artifact Study',
      activeTab: 'look',
      materials: [primaryMat, accentMat],
      activeMaterialId: primaryMat.id,
      zones: [],
      activeZoneId: 'all',
      splitStrategy: 'parts',
      targetZoneCount: 4,
      surfaceAngleDeg: 32,
      analyzerOptions: {
        angleThresholdDeg: 88,
        normalWeight: 0.65,
        detectConcaveSeams: true,
        targetComponents: 0,
        showCreaseOverlay: false,
      },
      lastGeometryAnalysis: null,
      showZoneColors: false,
      selectMode: 'off',
      facePickMode: 'coplanar',
      fisheyeEnabled: false,
      selectedZoneIds: [],
      selectedFaces: {},
      meshAssignments: {},
      customPresets: [],
      modelInfo: {
        filename: 'Calibration_Orb_Default.glb',
        isDefault: true,
        sampleId: 'calibration-orb',
        meshCount: 0,
        triangleCount: 0,
        materialCount: 2,
        textureCount: 0,
        dimensions: { x: 0, y: 0, z: 0 },
        meshes: [],
      },
      viewport: {
        showGrid: prefs.defaultShowGrid,
        gridStyle: prefs.defaultShowGrid ? 'studio' : 'none',
        showGround: prefs.defaultShowGround,
        groundShadow: true,
        wireframe: false,
        autoRotate: false,
        autoRotateSpeed: prefs.autoRotateSpeed,
        backgroundColor: '#10100E',
        lightingPreset: 'three-point',
        cameraPreset: 'product-hero',
        cameraDistance: 4.1,
        previewMode: 'pbr',
      },
      variations: [],
      variationOptions: {
        count: 6,
        seed: 4208,
        scope: 'unlocked-zones',
        paletteMode: 'harmonious',
        glbDelivery: 'zip',
        randomizeColor: true,
        randomizeMetallic: false,
        randomizeRoughness: false,
        randomizeEmission: false,
        randomizeScale: false,
        randomizePattern: false,
        randomizeFinish: false,
        locks: {
          color: false,
          metallic: true,
          roughness: true,
          emission: true,
          scale: true,
          pattern: true,
          finish: true,
        },
      },
      preferences: prefs,
    };
  }

  getState(): AppState {
    return this.state;
  }

  getActiveZone(): ModelZone | null {
    if (this.state.activeZoneId === 'all') return null;
    return this.state.zones.find((z) => z.id === this.state.activeZoneId) || null;
  }

  getActiveMaterial(): MaterialRecipe {
    const activeZone = this.getActiveZone();
    if (activeZone) {
      const zoneMat = this.state.materials.find((m) => m.id === activeZone.materialId);
      if (zoneMat) return zoneMat;
    }
    return (
      this.state.materials.find((m) => m.id === this.state.activeMaterialId) ||
      this.state.materials[0]
    );
  }

  getMaterialForZone(zone: ModelZone): MaterialRecipe {
    return (
      this.state.materials.find((m) => m.id === zone.materialId) ||
      this.state.materials[0]
    );
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(reason: string): void {
    for (const l of this.listeners) {
      l(this.state, reason);
    }
  }

  private captureSnapshot(): HistorySnapshot {
    return {
      materials: this.state.materials.map(cloneRecipe),
      activeMaterialId: this.state.activeMaterialId,
      zones: this.state.zones.map((z) => ({ ...z })),
      activeZoneId: this.state.activeZoneId,
    };
  }

  pushHistory(): void {
    this.undoStack.push(this.captureSnapshot());
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.captureSnapshot());
    this.state.materials = prev.materials;
    this.state.activeMaterialId = prev.activeMaterialId;
    this.state.zones = prev.zones;
    this.state.activeZoneId = prev.activeZoneId;
    this.syncMeshAssignmentsFromZones();
    this.emit('history');
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.captureSnapshot());
    this.state.materials = next.materials;
    this.state.activeMaterialId = next.activeMaterialId;
    this.state.zones = next.zones;
    this.state.activeZoneId = next.activeZoneId;
    this.syncMeshAssignmentsFromZones();
    this.emit('history');
    return true;
  }

  syncMeshAssignmentsFromZones(): void {
    const nextMap: Record<string, string> = {};
    for (const z of this.state.zones) {
      if (z.meshUuid !== 'GLOBAL_BAND' && !nextMap[z.meshUuid]) {
        nextMap[z.meshUuid] = z.materialId;
      }
    }
    this.state.meshAssignments = nextMap;
  }

  /**
   * Ensures a single zone has its own unshared MaterialRecipe slot before editing so
   * changing one small area never accidentally modifies sibling areas.
   */
  private ensureDedicatedMaterialForZone(zone: ModelZone): MaterialRecipe {
    const sharedCount = this.state.zones.filter((z) => z.materialId === zone.materialId).length;
    const current = this.getMaterialForZone(zone);
    if (sharedCount <= 1) {
      this.state.activeMaterialId = current.id;
      return current;
    }
    const isolated = cloneRecipe(current);
    isolated.id = uid('mat');
    isolated.name = `${zone.name} Material`;
    this.state.materials.push(isolated);
    zone.materialId = isolated.id;
    this.state.activeMaterialId = isolated.id;
    this.syncMeshAssignmentsFromZones();
    return isolated;
  }

  update(mutator: (state: AppState) => void, reason: string, recordHistory = false): void {
    if (recordHistory) {
      this.pushHistory();
    }
    mutator(this.state);
    this.emit(reason);
  }

  selectZone(zoneId: string | 'all'): void {
    this.state.activeZoneId = zoneId;
    if (zoneId !== 'all') {
      const zone = this.state.zones.find((z) => z.id === zoneId);
      if (zone) {
        this.state.activeMaterialId = zone.materialId;
      }
      if (this.state.selectMode === 'off') {
        this.state.selectedZoneIds = [zoneId];
      }
    } else if (this.state.zones.length > 0) {
      this.state.activeMaterialId = this.state.zones[0].materialId;
      if (this.state.selectMode === 'off') {
        this.state.selectedZoneIds = [];
      }
    }
    this.emit('zone-select');
  }

  setSelectMode(mode: SelectMode): void {
    this.state.selectMode = mode;
    if (mode === 'mesh') {
      if (this.state.selectedZoneIds.length === 0 && this.state.activeZoneId !== 'all') {
        this.state.selectedZoneIds = [this.state.activeZoneId];
      }
      this.state.selectedFaces = {};
    } else if (mode === 'face') {
      this.state.selectedZoneIds = [];
    } else {
      this.state.selectedFaces = {};
      if (this.state.selectedZoneIds.length === 1) {
        this.state.activeZoneId = this.state.selectedZoneIds[0];
      }
    }
    this.emit('select-mode');
  }

  toggleZoneMultiSelect(zoneId: string): void {
    const idx = this.state.selectedZoneIds.indexOf(zoneId);
    if (idx >= 0) {
      this.state.selectedZoneIds = this.state.selectedZoneIds.filter((id) => id !== zoneId);
    } else {
      this.state.selectedZoneIds = [...this.state.selectedZoneIds, zoneId];
    }
    if (this.state.selectedZoneIds.length > 0) {
      const lastId = this.state.selectedZoneIds[this.state.selectedZoneIds.length - 1];
      this.state.activeZoneId = lastId;
      const z = this.state.zones.find((item) => item.id === lastId);
      if (z) this.state.activeMaterialId = z.materialId;
    } else {
      this.state.activeZoneId = 'all';
    }
    this.emit('multi-select');
  }

  selectAllZones(): void {
    this.state.selectedZoneIds = this.state.zones.map((z) => z.id);
    if (this.state.zones[0]) {
      this.state.activeZoneId = this.state.zones[0].id;
      this.state.activeMaterialId = this.state.zones[0].materialId;
    }
    this.emit('multi-select');
  }

  invertZoneSelection(): void {
    const current = new Set(this.state.selectedZoneIds);
    this.state.selectedZoneIds = this.state.zones
      .filter((z) => !current.has(z.id))
      .map((z) => z.id);
    if (this.state.selectedZoneIds.length > 0) {
      this.state.activeZoneId = this.state.selectedZoneIds[0];
    } else {
      this.state.activeZoneId = 'all';
    }
    this.emit('multi-select');
  }

  clearSelection(): void {
    this.state.selectedZoneIds = [];
    this.state.selectedFaces = {};
    this.emit('multi-select');
  }

  updateSelectedFaces(
    meshUuid: string,
    faceIndices: number[],
    mode: 'toggle' | 'add' | 'remove' = 'toggle'
  ): void {
    if (faceIndices.length === 0) return;
    const prev = this.state.selectedFaces[meshUuid] || [];
    const set = new Set<number>(prev);

    if (mode === 'add') {
      for (const fi of faceIndices) set.add(fi);
    } else if (mode === 'remove') {
      for (const fi of faceIndices) set.delete(fi);
    } else {
      // Toggle: if majority of incoming faces are already selected, remove them; otherwise add them
      let already = 0;
      for (const fi of faceIndices) {
        if (set.has(fi)) already++;
      }
      if (already > faceIndices.length * 0.5) {
        for (const fi of faceIndices) set.delete(fi);
      } else {
        for (const fi of faceIndices) set.add(fi);
      }
    }

    const next = { ...this.state.selectedFaces };
    if (set.size === 0) {
      delete next[meshUuid];
    } else {
      next[meshUuid] = Array.from(set).sort((a, b) => a - b);
    }
    this.state.selectedFaces = next;
    this.emit('face-select');
  }

  getSelectedFaceCount(): number {
    let total = 0;
    for (const list of Object.values(this.state.selectedFaces)) {
      total += list.length;
    }
    return total;
  }

  private getMultiSelectedZones(): ModelZone[] {
    if (this.state.selectedZoneIds.length <= 1) return [];
    const set = new Set(this.state.selectedZoneIds);
    return this.state.zones.filter((z) => set.has(z.id));
  }

  updateActiveMaterial(
    mutator: (recipe: MaterialRecipe) => void,
    reason = 'material-param',
    recordHistory = false
  ): void {
    if (recordHistory) {
      this.pushHistory();
    }

    const multiZones = this.getMultiSelectedZones();
    if (multiZones.length > 1) {
      const touched = new Set<string>();
      for (const z of multiZones) {
        const slot = this.ensureDedicatedMaterialForZone(z);
        if (!touched.has(slot.id)) {
          mutator(slot);
          touched.add(slot.id);
        }
      }
      this.emit(reason);
      return;
    }

    const activeZone = this.getActiveZone();
    if (activeZone) {
      const target = this.ensureDedicatedMaterialForZone(activeZone);
      mutator(target);
      this.emit(reason);
      return;
    }

    // Whole Model mode: apply mutation to active material and ensure unlocked zones share it when editing globally
    const active = this.getActiveMaterial();
    mutator(active);
    const unlockedZones = this.state.zones.filter((z) => !z.locked);
    if (unlockedZones.length > 0) {
      const distinctIds = new Set(unlockedZones.map((z) => z.materialId));
      // Also update other unlocked distinct materials on whole-model edits so the whole unlocked model responds consistently
      for (const matId of distinctIds) {
        if (matId === active.id) continue;
        const other = this.state.materials.find((m) => m.id === matId);
        if (other) mutator(other);
      }
    }
    this.emit(reason);
  }

  applyRecipeToActiveTarget(recipe: MaterialRecipe, reason = 'apply-recipe'): void {
    this.pushHistory();

    const multiZones = this.getMultiSelectedZones();
    if (multiZones.length > 1) {
      for (const z of multiZones) {
        const slot = this.ensureDedicatedMaterialForZone(z);
        const cloned = cloneRecipe(recipe);
        cloned.id = slot.id;
        const idx = this.state.materials.findIndex((m) => m.id === slot.id);
        if (idx >= 0) this.state.materials[idx] = cloned;
        this.state.activeMaterialId = slot.id;
      }
      this.syncMeshAssignmentsFromZones();
      this.emit(reason);
      return;
    }

    const activeZone = this.getActiveZone();

    if (activeZone) {
      const slot = this.ensureDedicatedMaterialForZone(activeZone);
      const cloned = cloneRecipe(recipe);
      cloned.id = slot.id;
      const idx = this.state.materials.findIndex((m) => m.id === slot.id);
      if (idx >= 0) this.state.materials[idx] = cloned;
      this.state.activeMaterialId = slot.id;
      this.syncMeshAssignmentsFromZones();
      this.emit(reason);
      return;
    }

    // Whole Model: create/reuse active material and assign to all unlocked zones (or all zones if all locked)
    const active = this.getActiveMaterial();
    const cloned = cloneRecipe(recipe);
    cloned.id = active.id;
    const idx = this.state.materials.findIndex((m) => m.id === active.id);
    if (idx >= 0) this.state.materials[idx] = cloned;

    const unlocked = this.state.zones.filter((z) => !z.locked);
    const targets = unlocked.length > 0 ? unlocked : this.state.zones;
    for (const z of targets) {
      z.materialId = cloned.id;
    }
    this.state.activeMaterialId = cloned.id;
    this.syncMeshAssignmentsFromZones();
    this.emit(reason);
  }

  applyCurrentLookToAllZones(): void {
    this.pushHistory();
    const active = this.getActiveMaterial();
    for (const z of this.state.zones) {
      if (!z.locked) {
        z.materialId = active.id;
      }
    }
    this.syncMeshAssignmentsFromZones();
    this.emit('apply-all-zones');
  }

  applyVariationItem(item: VariationItem): void {
    this.pushHistory();

    if (item.scope === 'unlocked-zones' && item.zoneRecipes) {
      for (const [zoneId, rec] of Object.entries(item.zoneRecipes)) {
        const zone = this.state.zones.find((z) => z.id === zoneId);
        if (!zone || zone.locked) continue;
        const slot = this.ensureDedicatedMaterialForZone(zone);
        const cloned = cloneRecipe(rec);
        cloned.id = slot.id;
        const idx = this.state.materials.findIndex((m) => m.id === slot.id);
        if (idx >= 0) this.state.materials[idx] = cloned;
      }
      const activeZone = this.getActiveZone();
      if (activeZone) {
        this.state.activeMaterialId = activeZone.materialId;
      } else if (this.state.zones[0]) {
        this.state.activeMaterialId = this.state.zones[0].materialId;
      }
      this.syncMeshAssignmentsFromZones();
      this.emit('apply-variation');
      return;
    }

    if (item.scope === 'selected-zone') {
      const targetZone =
        (item.targetZoneId && this.state.zones.find((z) => z.id === item.targetZoneId)) ||
        this.getActiveZone();
      if (targetZone) {
        const slot = this.ensureDedicatedMaterialForZone(targetZone);
        const cloned = cloneRecipe(item.recipe);
        cloned.id = slot.id;
        const idx = this.state.materials.findIndex((m) => m.id === slot.id);
        if (idx >= 0) this.state.materials[idx] = cloned;
        this.state.activeZoneId = targetZone.id;
        this.state.activeMaterialId = slot.id;
        this.syncMeshAssignmentsFromZones();
        this.emit('apply-variation');
        return;
      }
    }

    // Whole model fallback
    const active = this.getActiveMaterial();
    const cloned = cloneRecipe(item.recipe);
    cloned.id = active.id;
    const idx = this.state.materials.findIndex((m) => m.id === active.id);
    if (idx >= 0) this.state.materials[idx] = cloned;
    const unlocked = this.state.zones.filter((z) => !z.locked);
    const targets = unlocked.length > 0 ? unlocked : this.state.zones;
    for (const z of targets) {
      z.materialId = cloned.id;
    }
    this.state.activeMaterialId = cloned.id;
    this.syncMeshAssignmentsFromZones();
    this.emit('apply-variation');
  }

  /**
   * Garbage-collects unused material recipes (keeps active + any referenced by zones) to keep memory tidy.
   */
  pruneUnusedMaterials(): string[] {
    const usedIds = new Set<string>([this.state.activeMaterialId]);
    for (const z of this.state.zones) {
      usedIds.add(z.materialId);
    }
    const removed: string[] = [];
    this.state.materials = this.state.materials.filter((m) => {
      if (usedIds.has(m.id)) return true;
      removed.push(m.id);
      return false;
    });
    return removed;
  }
}

export const store = new DesignerStore();
