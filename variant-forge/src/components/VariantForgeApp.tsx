import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  AlertTriangle,
  Armchair,
  BedDouble,
  Brush,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  FileArchive,
  Grid2x2,
  HelpCircle,
  ImagePlus,
  Loader2,
  Lock,
  Minus,
  MousePointerClick,
  Move3d,
  PaintBucket,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Sparkles,
  Target,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { buildDefaultBedModel, buildDefaultChairModel } from '../variants/defaultModels';
import {
  analyzeModelAndDetectParts,
  getNearestColorName,
  loadModelFromFile,
  type SplitMode,
} from '../variants/modelAnalyzer';
import {
  requestAiMultiViewSegmentation,
  type AiDetectedPartSpec,
  type CapturedView,
} from '../variants/aiMultiViewSegmenter';
import {
  applyAiRegionHintToSelection,
  applyBrushToSelection,
  growSurfaceSelection,
  morphologicalSelectionStep,
  suggestRegionName,
} from '../variants/surfaceSelectionEngine';
import {
  createBuiltInStarterTextures,
  STARTER_STUDIO_SWATCHES,
} from '../variants/starterTextures';
import {
  applyVariationToModel,
  disposeLuminanceCache,
  generateVariations,
  loadImportedTextureFile,
  type BaselineMaterialInfo,
} from '../variants/variationEngine';
import {
  exportMultiVariantGlb,
  exportSingleVariationGlb,
  exportVariationsZip,
} from '../variants/exportBatch';
import type {
  ActiveSurfaceSelection,
  ColorSwatch,
  DetectedPart,
  ExportFormats,
  ExportProgress,
  ImportedTexture,
  ModelVariation,
  SurfaceSelectionParams,
  VariationStrategy,
  ViewportToolMode,
} from '../variants/types';
import {
  VariantViewport3D,
  type SurfaceHitPayload,
  type VariantViewportHandle,
} from './VariantViewport3D';

type StarterPreset = 'bed' | 'chair';
type InspectorView = 'lens' | 'grid';

const BATCH_SIZE_PRESETS = [5, 10, 20, 30, 50] as const;

const STRATEGY_TABS: { id: VariationStrategy; label: string; hint: string }[] = [
  { id: 'balanced', label: 'Balanced', hint: 'Cycles evenly through all active colours' },
  { id: 'accent-focus', label: 'Accents', hint: 'Keeps main body steady and varies accent parts' },
  { id: 'full-shuffle', label: 'Random', hint: 'Randomly mixes colours & textures on every part' },
];

const SPLIT_MODE_OPTIONS: { id: SplitMode; label: string; hint: string }[] = [
  { id: 'none', label: 'No Split', hint: 'Keep GLB intact — select parts by clicking or with AI' },
  { id: 'color-4', label: '4 Colours', hint: 'Split model into 4 main colour zones' },
  { id: 'color-6', label: '6 Colours', hint: 'Split model into 6 colour zones' },
  { id: 'color-8', label: '8 Colours', hint: 'Split model into 8 colour zones' },
  { id: 'uv-islands', label: 'UV Parts', hint: 'Split by separate UV texture islands' },
  { id: 'height-zones', label: 'By Height', hint: 'Slice top-to-bottom (best for plain sculpts)' },
];

const GUIDE_STEPS = [
  {
    title: '1. Upload Your .GLB or .OBJ Model',
    body: 'Click Upload .GLB / .OBJ along the top bar — or drag and drop your 3D file straight onto the viewport. Auto-Split separates merged meshes into individual recolourable objects.',
  },
  {
    title: '2. Target Specific Parts (e.g. Pillows Only)',
    body: 'Click any object in the 3D view or center list to lock/unlock it. Use "Only Selected" to lock the rest of the model so you can generate 10 beds with 10 different pillow colours.',
  },
  {
    title: '3. Mix Built-In & Uploaded Textures',
    body: 'Toggle our built-in Woven Linen, Quilted Velvet, Corduroy, and Wood textures — or upload your own PNG/JPG/WEBP texture maps to extract their colours and apply them onto unlocked parts.',
  },
  {
    title: '4. Batch Export Multi-Format ZIP',
    body: 'Choose 5, 10, 20, 30, or 50 variations, pick GLB, GLTF, OBJ + MTL, and PNG renders, then click Export All Variants (.ZIP).',
  },
];

function AssetBenchMark() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="abCubeStroke"
          x1="4"
          y1="3"
          x2="32"
          y2="33"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#F05252" />
        </linearGradient>
        <radialGradient id="abCoreGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.95" />
          <stop offset="65%" stopColor="#F59E0B" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
        </radialGradient>
      </defs>
      <polygon
        points="18,3 31,10.5 31,25.5 18,33 5,25.5 5,10.5"
        fill="#0B0F1A"
        stroke="url(#abCubeStroke)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M5.5 10.8L18 18L30.5 10.8M18 18V32.5"
        stroke="url(#abCubeStroke)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="18" r="6" fill="url(#abCoreGlow)" />
      <polygon
        points="18,12.5 23,15.4 23,21.1 18,24 13,21.1 13,15.4"
        fill="#F59E0B"
        fillOpacity="0.22"
        stroke="#FBBF24"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function disposeObjectResources(
  root: THREE.Object3D | null,
  disposeTextures = false
): void {
  if (!root) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (disposeTextures) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
      }
      mat.dispose();
    }
  });
}

function cloneObjectWithFreshGeometries(source: THREE.Object3D): THREE.Object3D {
  const cloned = source.clone(true);
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry = obj.geometry.clone();
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => m.clone())
        : obj.material.clone();
    }
  });
  return cloned;
}

function mergeDistinctSwatches(
  primary: ColorSwatch[],
  extras: ColorSwatch[]
): ColorSwatch[] {
  const seen = new Set<string>();
  const merged: ColorSwatch[] = [];
  for (const s of [...primary, ...extras]) {
    const key = s.hex.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(s);
  }
  return merged;
}

function getShortTextureLabel(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('linen')) return 'Linen';
  if (lower.includes('velvet')) return 'Velvet';
  if (lower.includes('ribbed') || lower.includes('corduroy')) return 'Ribbed';
  if (lower.includes('walnut') || lower.includes('wood')) return 'Walnut';
  if (lower.includes('knit') || lower.includes('herringbone')) return 'Knit';
  if (lower.includes('stone') || lower.includes('speckled')) return 'Stone';
  return name.split(/\s+/)[0].slice(0, 8);
}

export function VariantForgeApp() {
  const viewportRef = useRef<VariantViewportHandle | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const customColorRef = useRef<HTMLInputElement | null>(null);
  const partsScrollRef = useRef<HTMLDivElement | null>(null);

  const [starterPreset, setStarterPreset] = useState<StarterPreset | 'custom'>('bed');
  const [modelName, setModelName] = useState<string>('Studio Bed');
  const [splitMode, setSplitMode] = useState<SplitMode>('auto');
  const [appliedSplitLabel, setAppliedSplitLabel] = useState<string>('Native Meshes');
  const [modelError, setModelError] = useState<string | null>(null);
  const [loadingModel, setLoadingModel] = useState<boolean>(false);
  const [isDraggingModel, setIsDraggingModel] = useState<boolean>(false);

  const [modelRoot, setModelRoot] = useState<THREE.Group | null>(null);
  const [parts, setParts] = useState<DetectedPart[]>([]);
  const [baselineMaterials, setBaselineMaterials] = useState<
    Map<string, BaselineMaterialInfo>
  >(() => new Map());

  const [swatches, setSwatches] = useState<ColorSwatch[]>(STARTER_STUDIO_SWATCHES);
  const [hoveredSwatchId, setHoveredSwatchId] = useState<string | null>(null);
  const [importedTextures, setImportedTextures] = useState<ImportedTexture[]>([]);
  const [applyImportedTextures, setApplyImportedTextures] = useState<boolean>(true);

  const [inspectorView, setInspectorView] = useState<InspectorView>('lens');
  const [variationCount, setVariationCount] = useState<number>(10);
  const [strategy, setStrategy] = useState<VariationStrategy>('balanced');
  const [seed, setSeed] = useState<number>(1);
  const [variations, setVariations] = useState<ModelVariation[]>([]);
  const [activeVarIndex, setActiveVarIndex] = useState<number>(0);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [swatchClickMode, setSwatchClickMode] = useState<'pool' | 'paint'>('pool');
  const [renderTrigger, setRenderTrigger] = useState<number>(0);

  const [formats, setFormats] = useState<ExportFormats>({
    multiVariantGlb: true,
    glb: true,
    gltf: false,
    objMtl: true,
    pngPreviews: true,
  });
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [guideStep, setGuideStep] = useState<number>(0);
  const [showSplitOptions, setShowSplitOptions] = useState<boolean>(false);
  const [resetFeedback, setResetFeedback] = useState<boolean>(false);

  // 6-Step Non-Destructive Surface Selection Pipeline state
  const [toolMode, setToolMode] = useState<ViewportToolMode>('orbit');
  const [selectionParams, setSelectionParams] = useState<SurfaceSelectionParams>({
    colorTolerance: 34,
    normalAngleDeg: 38,
    brushRadius: 0.16,
    respectMaterial: true,
  });
  const [activeSelection, setActiveSelection] = useState<ActiveSurfaceSelection | null>(null);
  const [selectionRevision, setSelectionRevision] = useState<number>(0);
  const [regionNameInput, setRegionNameInput] = useState<string>('');
  const [regionColorHex, setRegionColorHex] = useState<string>('#10B981');

  // 4-View AI Region Hint / Correction state
  const [aiPartQuery, setAiPartQuery] = useState<string>('');
  const [aiScanning, setAiScanning] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiViews, setAiViews] = useState<CapturedView[]>([]);
  const [aiDetectedSpecs, setAiDetectedSpecs] = useState<AiDetectedPartSpec[]>([]);
  const [showAiViews, setShowAiViews] = useState<boolean>(false);

  const modelRootRef = useRef<THREE.Group | null>(null);
  modelRootRef.current = modelRoot;
  const rawSourceRef = useRef<THREE.Object3D | null>(null);
  const importedTexturesRef = useRef<ImportedTexture[]>([]);
  importedTexturesRef.current = importedTextures;

  const analyzeFreshFromSource = useCallback(
    (
      rawObject: THREE.Object3D,
      name: string,
      presetKind: StarterPreset | 'custom',
      modeToUse: SplitMode,
      isNewModel: boolean
    ) => {
      disposeLuminanceCache();
      disposeObjectResources(modelRootRef.current, false);

      if (isNewModel) {
        disposeObjectResources(rawSourceRef.current, true);
        rawSourceRef.current = cloneObjectWithFreshGeometries(rawObject);
      }

      const workingClone = cloneObjectWithFreshGeometries(
        isNewModel ? rawObject : (rawSourceRef.current ?? rawObject)
      );

      const analyzed = analyzeModelAndDetectParts(workingClone, modeToUse);
      setModelRoot(analyzed.root);
      setParts(analyzed.parts);
      setBaselineMaterials(analyzed.baselineMaterials);
      setAppliedSplitLabel(
        modeToUse === 'none' ? 'Intact GLB' : analyzed.appliedSplitMethod
      );
      setModelName(name);
      setStarterPreset(presetKind);
      setSelectedPartIds([]);
      setActiveSelection(null);
      setSelectionRevision((n) => n + 1);
      setModelError(null);

      // Automatically activate Click-Grow mode when uploading a single-mesh custom GLB!
      if (isNewModel && presetKind === 'custom' && analyzed.parts.length <= 2) {
        setToolMode('select-grow');
      } else if (isNewModel) {
        setToolMode('orbit');
      }

      setSwatches((prev) => {
        const userKept = prev.filter(
          (s) => s.source === 'texture' || s.source === 'custom'
        );
        return mergeDistinctSwatches(
          [...analyzed.initialSwatches, ...userKept],
          STARTER_STUDIO_SWATCHES
        );
      });
    },
    []
  );

  // Initialize Demo Bed (10 separate objects) + 6 built-in PBR starter textures + 10-colour studio pool
  useEffect(() => {
    const starterTex = createBuiltInStarterTextures();
    setImportedTextures(starterTex);

    const bed = buildDefaultBedModel();
    rawSourceRef.current = cloneObjectWithFreshGeometries(bed);
    const analyzed = analyzeModelAndDetectParts(
      cloneObjectWithFreshGeometries(bed),
      'auto'
    );
    setModelRoot(analyzed.root);
    setParts(analyzed.parts);
    setBaselineMaterials(analyzed.baselineMaterials);
    setAppliedSplitLabel(analyzed.appliedSplitMethod);
    setSwatches(mergeDistinctSwatches(analyzed.initialSwatches, STARTER_STUDIO_SWATCHES));
    setModelName('Studio Bed');
    setStarterPreset('bed');

    return () => {
      disposeLuminanceCache();
      disposeObjectResources(modelRootRef.current, false);
      disposeObjectResources(rawSourceRef.current, true);
      importedTexturesRef.current.forEach((t) => t.texture.dispose());
    };
  }, []);

  useEffect(() => {
    if (parts.length === 0) return;
    const generated = generateVariations({
      modelName,
      parts,
      swatches,
      importedTextures,
      count: variationCount,
      strategy,
      seed,
      applyImportedTextures,
    });
    setVariations(generated);
    setActiveVarIndex((prev) => Math.min(prev, Math.max(0, generated.length - 1)));
  }, [
    modelName,
    parts,
    swatches,
    importedTextures,
    variationCount,
    strategy,
    seed,
    applyImportedTextures,
  ]);

  const activeVariation = variations[activeVarIndex] ?? null;

  useEffect(() => {
    if (!modelRoot || parts.length === 0) return;
    applyVariationToModel(
      modelRoot,
      parts,
      activeVariation,
      baselineMaterials,
      importedTextures,
      { selectedPartIds }
    );
    setRenderTrigger((n) => n + 1);
  }, [modelRoot, parts, activeVariation, baselineMaterials, importedTextures, selectedPartIds]);

  const handleToggleSelectPart = useCallback((partId: string | null) => {
    if (partId === null) {
      setSelectedPartIds([]);
      return;
    }
    setSelectedPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  }, []);

  const handleSelectStarter = (preset: StarterPreset) => {
    const obj = preset === 'bed' ? buildDefaultBedModel() : buildDefaultChairModel();
    setSplitMode('none');
    analyzeFreshFromSource(
      obj,
      preset === 'bed' ? 'Studio Bed' : 'Lounge Chair',
      preset,
      'none',
      true
    );
  };

  const handleChangeSplitMode = (nextMode: SplitMode) => {
    setSplitMode(nextMode);
    if (!rawSourceRef.current) return;
    analyzeFreshFromSource(rawSourceRef.current, modelName, starterPreset, nextMode, false);
  };

  /** Restores the currently loaded model (custom upload or demo) to its original untouched state */
  const handleResetModel = () => {
    const source =
      rawSourceRef.current ??
      (starterPreset === 'chair' ? buildDefaultChairModel() : buildDefaultBedModel());
    setSplitMode('none');
    setStrategy('balanced');
    setSeed(1);
    setActiveVarIndex(0);
    setSelectedPartIds([]);
    setSwatchClickMode('pool');
    setToolMode('orbit');
    setActiveSelection(null);
    setAiPartQuery('');
    setAiError(null);
    setAiViews([]);
    setAiDetectedSpecs([]);
    setShowAiViews(false);
    setShowSplitOptions(false);
    analyzeFreshFromSource(source, modelName, starterPreset, 'none', false);
    viewportRef.current?.resetCamera();
    if (partsScrollRef.current) partsScrollRef.current.scrollTop = 0;
    setResetFeedback(true);
    window.setTimeout(() => setResetFeedback(false), 1800);
  };

  const handleModelFileUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setLoadingModel(true);
    setModelError(null);
    setAiError(null);
    setAiViews([]);
    setAiDetectedSpecs([]);
    setShowAiViews(false);
    try {
      const loaded = await loadModelFromFile(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      // Keep uploaded GLB 100% intact (unsplit) so the 6-step Surface Selection Pipeline works non-destructively!
      setSplitMode('none');
      analyzeFreshFromSource(loaded, cleanName, 'custom', 'none', true);
    } catch (err) {
      setModelError(err instanceof Error ? err.message : 'Unable to parse 3D model file.');
    } finally {
      setLoadingModel(false);
      if (modelInputRef.current) modelInputRef.current.value = '';
    }
  };

  // Helper to find a THREE.Mesh and its pristine baseline texture map by meshUuid
  const findMeshAndBaselineMap = useCallback(
    (meshUuid: string): { mesh: THREE.Mesh; baselineMap: THREE.Texture | null } | null => {
      if (!modelRoot) return null;
      let found: THREE.Mesh | null = null;
      modelRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.uuid === meshUuid) {
          found = obj;
        }
      });
      if (!found) return null;
      const basePart = parts.find((p) => !p.isSurfaceRegion && p.meshUuid === meshUuid);
      const baseline = basePart ? baselineMaterials.get(basePart.id) : undefined;
      return { mesh: found, baselineMap: baseline?.map ?? null };
    },
    [modelRoot, parts, baselineMaterials]
  );

  /** STEPS 1 -> 2 -> 3: Click Surface -> Grow Neighbouring Triangles -> Check Curvature/Normals/Colour/Material Boundaries */
  const handleSurfaceClick = useCallback(
    (hit: SurfaceHitPayload) => {
      const info = findMeshAndBaselineMap(hit.mesh.uuid);
      const baselineMap = info?.baselineMap ?? null;

      const grown = growSurfaceSelection(
        hit.mesh,
        hit.faceIndex,
        baselineMap,
        selectionParams
      );

      setActiveSelection({
        meshUuid: hit.mesh.uuid,
        meshName: hit.mesh.name || modelName,
        seedTriIndex: hit.faceIndex,
        seedWorldPoint: [hit.point.x, hit.point.y, hit.point.z],
        triangles: grown.triangles,
        seedHex: grown.seedHex,
        avgHex: grown.avgHex,
        ambiguityScore: grown.ambiguityScore,
        ambiguityReason: grown.ambiguityReason,
        aiApplied: false,
        aiHintLabel: null,
        editingPartId: null,
      });
      setSelectionRevision((n) => n + 1);
      setRegionNameInput(suggestRegionName(aiPartQuery.trim() || null, grown.avgHex, parts));
      setAiError(null);
      if (partsScrollRef.current) partsScrollRef.current.scrollTop = 0;
    },
    [findMeshAndBaselineMap, selectionParams, modelName, aiPartQuery, parts]
  );

  useEffect(() => {
    if (partsScrollRef.current) {
      partsScrollRef.current.scrollTop = 0;
    }
  }, [modelRoot, toolMode]);

  /** Live boundary parameter adjustment -> instantaneously re-grows from clicked seed triangle */
  const handleUpdateSelectionParam = <K extends keyof SurfaceSelectionParams>(
    key: K,
    value: SurfaceSelectionParams[K]
  ) => {
    const nextParams = { ...selectionParams, [key]: value };
    setSelectionParams(nextParams);

    if (
      (key === 'colorTolerance' || key === 'normalAngleDeg' || key === 'respectMaterial') &&
      activeSelection &&
      activeSelection.seedTriIndex !== null &&
      !activeSelection.aiApplied
    ) {
      const info = findMeshAndBaselineMap(activeSelection.meshUuid);
      if (!info) return;
      const grown = growSurfaceSelection(
        info.mesh,
        activeSelection.seedTriIndex,
        info.baselineMap,
        nextParams
      );
      setActiveSelection((prev) =>
        prev
          ? {
              ...prev,
              triangles: grown.triangles,
              avgHex: grown.avgHex,
              ambiguityScore: grown.ambiguityScore,
              ambiguityReason: grown.ambiguityReason,
            }
          : null
      );
      setSelectionRevision((n) => n + 1);
    }
  };

  /** STEP 5: Refine — 3D Brush Add / Erase triangles directly on the mesh surface */
  const handleSurfaceBrush = useCallback(
    (hit: SurfaceHitPayload, mode: 'add' | 'erase') => {
      const info = findMeshAndBaselineMap(hit.mesh.uuid);
      const baselineMap = info?.baselineMap ?? null;

      setActiveSelection((prev) => {
        // Start a fresh selection on this mesh if painting with Add Brush when nothing is selected yet
        const sameMesh = prev && prev.meshUuid === hit.mesh.uuid;
        if (!sameMesh && mode === 'erase') return prev;

        const baseTris = sameMesh ? prev.triangles : new Set<number>();
        const res = applyBrushToSelection(
          hit.mesh,
          hit.point,
          hit.normal,
          selectionParams.brushRadius,
          mode,
          baseTris,
          baselineMap
        );
        if (!res.changed && sameMesh) return prev;

        if (!sameMesh) {
          setRegionNameInput(suggestRegionName(aiPartQuery.trim() || null, res.avgHex, parts));
        }

        setSelectionRevision((n) => n + 1);
        return {
          meshUuid: hit.mesh.uuid,
          meshName: hit.mesh.name || modelName,
          seedTriIndex: sameMesh ? prev.seedTriIndex : hit.faceIndex,
          seedWorldPoint: sameMesh
            ? prev.seedWorldPoint
            : [hit.point.x, hit.point.y, hit.point.z],
          triangles: res.triangles,
          seedHex: sameMesh ? prev.seedHex : res.avgHex,
          avgHex: res.avgHex,
          ambiguityScore: 0,
          ambiguityReason: null,
          aiApplied: sameMesh ? prev.aiApplied : false,
          aiHintLabel: sameMesh ? prev.aiHintLabel : null,
          editingPartId: sameMesh ? prev.editingPartId : null,
        };
      });
    },
    [findMeshAndBaselineMap, selectionParams.brushRadius, aiPartQuery, parts, modelName]
  );

  /** STEP 5 Helper: 1-ring topological Grow (+) or Shrink (-) */
  const handleMorphSelection = (mode: 'grow' | 'shrink') => {
    if (!activeSelection || activeSelection.triangles.size === 0) return;
    const info = findMeshAndBaselineMap(activeSelection.meshUuid);
    if (!info) return;
    const res = morphologicalSelectionStep(
      info.mesh,
      activeSelection.triangles,
      mode,
      info.baselineMap
    );
    setActiveSelection((prev) =>
      prev
        ? {
            ...prev,
            triangles: res.triangles,
            avgHex: res.avgHex,
            ambiguityScore: 0,
            ambiguityReason: null,
          }
        : null
    );
    setSelectionRevision((n) => n + 1);
  };

  /**
   * STEP 4: AI Correction — uses 4-view orthographic Gemini vision hints
   * to snap ambiguous boundaries onto the exact semantic part WITHOUT splitting the GLB!
   */
  const handleRunAiSegmentation = async (mode: 'single' | 'all') => {
    if (!modelRoot || !viewportRef.current || aiScanning) return;
    const query =
      mode === 'single'
        ? (aiPartQuery.trim() || regionNameInput.trim())
        : '';
    if (mode === 'single' && !query) {
      setAiError('Type a part hint first (e.g. hat, beard, coat, boots) for AI Correction.');
      return;
    }

    setAiScanning(true);
    setAiError(null);

    try {
      // 1. Temporarily restore true unmodified base appearance so vision AI sees real colours
      applyVariationToModel(modelRoot, parts, null, baselineMaterials, importedTextures, {
        selectedPartIds: [],
      });

      const capturedViews = viewportRef.current.captureFourViews();
      if (capturedViews.length !== 4) {
        throw new Error('Unable to capture 4 orthographic studio views from the viewport.');
      }

      // 2. Call server-side Gemini Vision (/api/ai-segment) with all 4 views
      const aiResult = await requestAiMultiViewSegmentation(
        capturedViews,
        modelName,
        mode === 'single' ? query : undefined
      );

      setAiViews(capturedViews);
      setAiDetectedSpecs(aiResult.parts);
      setShowAiViews(true);

      // Find target mesh (either currently selected surface mesh or largest mesh on modelRoot)
      let targetMesh: THREE.Mesh | null = null;
      if (activeSelection) {
        const info = findMeshAndBaselineMap(activeSelection.meshUuid);
        targetMesh = info?.mesh ?? null;
      }
      if (!targetMesh) {
        let bestTris = -1;
        modelRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const g = obj.geometry;
            const c = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
            if (c > bestTris) {
              bestTris = c;
              targetMesh = obj;
            }
          }
        });
      }

      if (!targetMesh) {
        throw new Error('No 3D mesh found to apply AI region hints.');
      }

      const mesh = targetMesh as THREE.Mesh;
      const baseInfo = findMeshAndBaselineMap(mesh.uuid);
      const baselineMap = baseInfo?.baselineMap ?? null;

      if (mode === 'single') {
        // Snap triangle selection to AI 4-view hint WITHOUT splitting the GLB!
        const corrected = applyAiRegionHintToSelection(
          mesh,
          capturedViews,
          aiResult.parts,
          activeSelection && activeSelection.meshUuid === mesh.uuid
            ? activeSelection.seedTriIndex
            : null,
          baselineMap
        );

        if (corrected.triangles.size === 0) {
          throw new Error(
            `AI located "${query}" in the 4 views, but no connected triangles matched its 3D hull. Click directly on the part first or try a clearer name.`
          );
        }

        const aiName = aiResult.parts[0]?.name || query;
        setActiveSelection({
          meshUuid: mesh.uuid,
          meshName: mesh.name || modelName,
          seedTriIndex:
            activeSelection && activeSelection.meshUuid === mesh.uuid
              ? activeSelection.seedTriIndex
              : null,
          seedWorldPoint:
            activeSelection && activeSelection.meshUuid === mesh.uuid
              ? activeSelection.seedWorldPoint
              : null,
          triangles: corrected.triangles,
          seedHex: corrected.seedHex,
          avgHex: corrected.avgHex,
          ambiguityScore: 0,
          ambiguityReason: null,
          aiApplied: true,
          aiHintLabel: aiName,
          editingPartId: activeSelection?.editingPartId ?? null,
        });
        setSelectionRevision((n) => n + 1);
        setRegionNameInput(suggestRegionName(aiName, corrected.avgHex, parts));
        setAppliedSplitLabel('Intact GLB · AI Region');
      } else {
        // AI All Parts (No Split): register non-destructive surface regions for every AI-found part!
        const basePart = parts.find((p) => !p.isSurfaceRegion && p.meshUuid === mesh.uuid);
        const newRegions: DetectedPart[] = [];
        const existingNames = [...parts];

        for (const spec of aiResult.parts) {
          const regionRes = applyAiRegionHintToSelection(
            mesh,
            capturedViews,
            [spec],
            null,
            baselineMap
          );
          if (regionRes.triangles.size < 4) continue;
          const cleanLabel = suggestRegionName(spec.name, regionRes.avgHex, existingNames);
          const regPart: DetectedPart = {
            id: `region-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: cleanLabel,
            meshUuid: mesh.uuid,
            materialIndex: null,
            triangleCount: regionRes.triangles.size,
            initialHex: regionRes.avgHex,
            initialColorName: getNearestColorName(regionRes.avgHex),
            hasInitialMap: Boolean(baselineMap),
            roughness: basePart?.roughness ?? 0.65,
            metalness: basePart?.metalness ?? 0.05,
            locked: false,
            triangleIndices: Array.from(regionRes.triangles),
            isSurfaceRegion: true,
          };
          newRegions.push(regPart);
          existingNames.push(regPart);
        }

        if (newRegions.length === 0) {
          throw new Error('AI did not find clean non-overlapping 3D surface regions on this mesh.');
        }

        // Keep base mesh locked (untouched backdrop) while all AI regions vary non-destructively!
        setParts((prev) => [
          ...newRegions,
          ...prev.map((p) =>
            !p.isSurfaceRegion && p.meshUuid === mesh.uuid
              ? { ...p, locked: true, customHex: p.initialHex }
              : p
          ),
        ]);
        setSelectedPartIds(newRegions.map((r) => r.id));
        setActiveSelection(null);
        setSelectionRevision((n) => n + 1);
        setAppliedSplitLabel(`Intact GLB · ${newRegions.length} AI Masks`);
      }

      // Restore live preview
      applyVariationToModel(
        modelRoot,
        parts,
        activeVariation,
        baselineMaterials,
        importedTextures,
        { selectedPartIds }
      );
      setRenderTrigger((n) => n + 1);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI region correction failed.');
      applyVariationToModel(
        modelRoot,
        parts,
        activeVariation,
        baselineMaterials,
        importedTextures,
        { selectedPartIds }
      );
      setRenderTrigger((n) => n + 1);
    } finally {
      setAiScanning(false);
    }
  };

  /**
   * STEP 6: Apply Colour WITHOUT Splitting the GLB!
   * Commits the selected triangles as a non-destructive mask region on the intact mesh,
   * paints the chosen colour immediately, and updates all N batch variations.
   */
  const handleApplySelectionNoSplit = () => {
    if (!activeSelection || activeSelection.triangles.size === 0) return;

    const triArray = Array.from(activeSelection.triangles);
    const chosenHex = regionColorHex.toUpperCase();
    const basePart = parts.find(
      (p) => !p.isSurfaceRegion && p.meshUuid === activeSelection.meshUuid
    );

    // Ensure chosen colour exists in swatches so batch variations include it
    handleAddCustomColor(chosenHex);

    if (activeSelection.editingPartId) {
      const editId = activeSelection.editingPartId;
      const finalName = regionNameInput.trim() || 'Selected Region';
      setParts((prev) =>
        prev.map((p) =>
          p.id === editId
            ? {
                ...p,
                name: finalName,
                triangleCount: triArray.length,
                triangleIndices: triArray,
                initialHex: activeSelection.avgHex,
                initialColorName: getNearestColorName(activeSelection.avgHex),
                customHex: chosenHex,
              }
            : p
        )
      );
      setSelectedPartIds([editId]);
    } else {
      const finalName =
        regionNameInput.trim() ||
        suggestRegionName(activeSelection.aiHintLabel, activeSelection.avgHex, parts);

      const newRegionPart: DetectedPart = {
        id: `region-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: finalName,
        meshUuid: activeSelection.meshUuid,
        materialIndex: null,
        triangleCount: triArray.length,
        initialHex: activeSelection.avgHex,
        initialColorName: getNearestColorName(activeSelection.avgHex),
        hasInitialMap: Boolean(basePart?.hasInitialMap),
        roughness: basePart?.roughness ?? 0.65,
        metalness: basePart?.metalness ?? 0.05,
        locked: false,
        customHex: chosenHex,
        triangleIndices: triArray,
        isSurfaceRegion: true,
      };

      // Lock the untouched intact base mesh so all N variants immediately recolour ONLY the selected region(s)!
      setParts((prev) => [
        newRegionPart,
        ...prev.map((p) =>
          !p.isSurfaceRegion && p.meshUuid === activeSelection.meshUuid
            ? { ...p, locked: true, customHex: p.initialHex }
            : p
        ),
      ]);
      setSelectedPartIds([newRegionPart.id]);
    }

    setAppliedSplitLabel('Intact GLB · Masked');
    setActiveSelection(null);
    setSelectionRevision((n) => n + 1);
    setActiveVarIndex(0);
    setToolMode('orbit');
    setAiPartQuery('');
  };

  /** Re-open a saved non-destructive region mask in Brush Refine mode */
  const handleEditRegionMask = (part: DetectedPart) => {
    if (!part.isSurfaceRegion || !part.triangleIndices) return;
    setActiveSelection({
      meshUuid: part.meshUuid,
      meshName: part.name,
      seedTriIndex: part.triangleIndices[0] ?? null,
      seedWorldPoint: null,
      triangles: new Set(part.triangleIndices),
      seedHex: part.initialHex,
      avgHex: part.initialHex,
      ambiguityScore: 0,
      ambiguityReason: null,
      aiApplied: false,
      aiHintLabel: part.name,
      editingPartId: part.id,
    });
    setRegionNameInput(part.name);
    setRegionColorHex(
      activeVariation?.assignments[part.id]?.hex || part.customHex || part.initialHex
    );
    setSelectionRevision((n) => n + 1);
    setToolMode('brush-add');
  };

  /** Delete a non-destructive surface region mask and restore original base pixels cleanly */
  const handleDeleteRegionMask = (partId: string) => {
    setParts((prev) => {
      const remaining = prev.filter((p) => p.id !== partId);
      const stillHasRegions = remaining.some((p) => p.isSurfaceRegion);
      if (!stillHasRegions) {
        return remaining.map((p) => ({ ...p, locked: false, customHex: undefined }));
      }
      return remaining;
    });
    setSelectedPartIds((prev) => prev.filter((id) => id !== partId));
    if (activeSelection?.editingPartId === partId) {
      setActiveSelection(null);
      setSelectionRevision((n) => n + 1);
    }
  };

  const handleTextureUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const loadedTextures: ImportedTexture[] = [];
    const newSwatches: ColorSwatch[] = [];

    for (const file of Array.from(files)) {
      try {
        const tex = await loadImportedTextureFile(file);
        loadedTextures.push(tex);
        tex.extractedHexes.forEach((hex, idx) => {
          newSwatches.push({
            id: `texswatch-${tex.id}-${idx}`,
            hex,
            name: getNearestColorName(hex),
            source: 'texture',
            sourceLabel: tex.name,
            enabled: true,
          });
        });
      } catch {
        // Ignore invalid image files
      }
    }

    if (loadedTextures.length > 0) {
      setImportedTextures((prev) => [...loadedTextures, ...prev]);
      setApplyImportedTextures(true);
      setSwatches((prev) => mergeDistinctSwatches(newSwatches, prev));
      // If one or more parts are selected, immediately apply the uploaded texture to ALL of them across the batch
      if (selectedPartIds.length > 0) {
        const firstTexId = loadedTextures[0].id;
        const selectedSet = new Set(selectedPartIds);
        setParts((prev) =>
          prev.map((p) =>
            selectedSet.has(p.id) ? { ...p, pinnedTextureId: firstTexId } : p
          )
        );
      }
    }
    if (textureInputRef.current) textureInputRef.current.value = '';
  };

  const handleApplyTextureToSelectedParts = (
    textureId: string | null,
    pinAcrossBatch = true
  ) => {
    if (selectedPartIds.length === 0) return;
    if (textureId && textureId !== '__original__') {
      setImportedTextures((prev) =>
        prev.map((t) => (t.id === textureId ? { ...t, enabled: true } : t))
      );
      setApplyImportedTextures(true);
    }
    if (pinAcrossBatch) {
      const selectedSet = new Set(selectedPartIds);
      setParts((prev) =>
        prev.map((p) =>
          selectedSet.has(p.id) ? { ...p, pinnedTextureId: textureId } : p
        )
      );
    } else {
      handleOverridePartsOnActiveVariation(selectedPartIds, { textureId });
    }
  };

  const handleRemoveTexture = (texId: string) => {
    setImportedTextures((prev) => {
      const target = prev.find((t) => t.id === texId);
      if (target) target.texture.dispose();
      return prev.filter((t) => t.id !== texId);
    });
    setParts((prev) =>
      prev.map((p) => (p.pinnedTextureId === texId ? { ...p, pinnedTextureId: null } : p))
    );
    setSwatches((prev) => prev.filter((s) => !s.id.startsWith(`texswatch-${texId}`)));
  };

  const handleToggleTexture = (texId: string) => {
    setImportedTextures((prev) =>
      prev.map((t) => (t.id === texId ? { ...t, enabled: !t.enabled } : t))
    );
  };

  const handleToggleSwatch = (swatchId: string) => {
    setSwatches((prev) => {
      const enabledCount = prev.filter((s) => s.enabled).length;
      return prev.map((s) => {
        if (s.id !== swatchId) return s;
        if (s.enabled && enabledCount <= 1) return s;
        return { ...s, enabled: !s.enabled };
      });
    });
  };

  const handleSwatchCircleClick = (swatch: ColorSwatch) => {
    if (selectedPartIds.length > 0 && swatchClickMode === 'paint') {
      handleOverridePartsOnActiveVariation(selectedPartIds, { hex: swatch.hex });
      if (!swatch.enabled) {
        setSwatches((prev) =>
          prev.map((s) => (s.id === swatch.id ? { ...s, enabled: true } : s))
        );
      }
      return;
    }
    handleToggleSwatch(swatch.id);
  };

  const handleAddCustomColor = (rawHex: string) => {
    const hex = rawHex.toUpperCase();
    setSwatches((prev) => {
      if (prev.some((s) => s.hex.toUpperCase() === hex)) return prev;
      return [
        {
          id: `custom-${Date.now()}-${hex.slice(1)}`,
          hex,
          name: getNearestColorName(hex),
          source: 'custom',
          sourceLabel: 'Custom',
          enabled: true,
        },
        ...prev,
      ];
    });
  };

  const handleTogglePartLock = (partId: string) => {
    setParts((prev) =>
      prev.map((p) => {
        if (p.id !== partId) return p;
        const currentHex = activeVariation?.assignments[partId]?.hex || p.initialHex;
        return {
          ...p,
          locked: !p.locked,
          customHex: !p.locked ? currentHex : undefined,
        };
      })
    );
  };

  const handleSetSelectedPartsLocked = (locked: boolean) => {
    if (selectedPartIds.length === 0) return;
    const selectedSet = new Set(selectedPartIds);
    setParts((prev) =>
      prev.map((p) => {
        if (!selectedSet.has(p.id)) return p;
        const currentHex = activeVariation?.assignments[p.id]?.hex || p.initialHex;
        return {
          ...p,
          locked,
          customHex: locked ? currentHex : undefined,
        };
      })
    );
  };

  /** Locks every other part so ONLY the selected part(s) (or pillows) vary across all N variants */
  const handleVaryOnlyTarget = (mode: 'selected' | 'pillows' | 'all') => {
    if (mode === 'all') {
      setParts((prev) => prev.map((p) => ({ ...p, locked: false, customHex: undefined })));
      return;
    }

    if (mode === 'selected' && selectedPartIds.length > 0) {
      const selectedSet = new Set(selectedPartIds);
      setParts((prev) =>
        prev.map((p) => {
          const keepUnlocked = selectedSet.has(p.id);
          return {
            ...p,
            locked: !keepUnlocked,
            customHex: !keepUnlocked ? p.initialHex : undefined,
          };
        })
      );
      return;
    }

    if (mode === 'pillows') {
      const hasPillowLike = parts.some((p) => /pillow|cushion/i.test(p.name));
      setParts((prev) =>
        prev.map((p, idx) => {
          const keepUnlocked = hasPillowLike
            ? /pillow|cushion/i.test(p.name)
            : idx === 0;
          return {
            ...p,
            locked: !keepUnlocked,
            customHex: !keepUnlocked ? p.initialHex : undefined,
          };
        })
      );
      const pillowIds = parts
        .filter((p, idx) => (hasPillowLike ? /pillow|cushion/i.test(p.name) : idx === 0))
        .map((p) => p.id);
      if (pillowIds.length > 0) setSelectedPartIds(pillowIds);
    }
  };

  const handleOverridePartsOnActiveVariation = (
    partIds: string[],
    updates: { hex?: string; textureId?: string | null }
  ) => {
    if (partIds.length === 0) return;
    setVariations((prev) =>
      prev.map((v, idx) => {
        if (idx !== activeVarIndex) return v;
        const nextAssignments = { ...v.assignments };
        let changed = false;
        for (const partId of partIds) {
          const existing = nextAssignments[partId];
          if (!existing) continue;
          const nextHex = (updates.hex ?? existing.hex).toUpperCase();
          const nextTexId =
            updates.textureId !== undefined ? updates.textureId : existing.textureId;
          const matchedTex = nextTexId
            ? importedTextures.find((t) => t.id === nextTexId) ?? null
            : null;
          nextAssignments[partId] = {
            ...existing,
            hex: nextHex,
            colorName: getNearestColorName(nextHex),
            textureId: matchedTex?.id ?? null,
            textureName: matchedTex?.name ?? null,
          };
          changed = true;
        }
        return changed ? { ...v, assignments: nextAssignments } : v;
      })
    );
  };

  const handleStageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingModel(false);
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const first = files[0];
    const ext = first.name.split('.').pop()?.toLowerCase() ?? '';
    if (['glb', 'gltf', 'obj', 'fbx'].includes(ext)) {
      handleModelFileUpload(files);
    } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      handleTextureUpload(files);
    } else {
      setModelError(
        `Unsupported file ".${ext}". Drop a .glb, .obj, .gltf, .fbx 3D model or .png/.jpg texture.`
      );
    }
  };

  const handleDownloadSnapshotPng = () => {
    const dataUrl = viewportRef.current?.captureSnapshot();
    if (!dataUrl || !activeVariation) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${activeVariation.slug}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleUpdateSelectedMaterialFinish = (updates: {
    customRoughness?: number;
    textureScale?: number;
  }) => {
    if (selectedPartIds.length === 0) return;
    const selectedSet = new Set(selectedPartIds);
    setParts((prev) =>
      prev.map((p) => (selectedSet.has(p.id) ? { ...p, ...updates } : p))
    );
  };

  const handleExportMultiVariantGlb = async () => {
    if (!modelRoot || variations.length === 0 || exportProgress) return;
    setExportSuccess(null);
    try {
      await exportMultiVariantGlb({
        modelName,
        root: modelRoot,
        parts,
        variations,
        activeVariation,
        selectedPartIds,
        baselineMaterials,
        importedTextures,
        onProgress: (p) => setExportProgress(p),
      });
      setExportSuccess(`Exported 1 GLB (${variations.length} variants)`);
      window.setTimeout(() => setExportSuccess(null), 3200);
    } finally {
      setExportProgress(null);
      setRenderTrigger((n) => n + 1);
    }
  };

  const handleExportSingleGlb = async () => {
    if (!modelRoot || !activeVariation) return;
    await exportSingleVariationGlb(
      modelRoot,
      parts,
      activeVariation,
      activeVariation,
      selectedPartIds,
      baselineMaterials,
      importedTextures
    );
    setRenderTrigger((n) => n + 1);
  };

  const anyFormatSelected =
    formats.multiVariantGlb ||
    formats.glb ||
    formats.gltf ||
    formats.objMtl ||
    formats.pngPreviews;

  const handleExportBatch = async () => {
    if (!modelRoot || variations.length === 0 || !anyFormatSelected || exportProgress) return;
    setExportSuccess(null);
    try {
      await exportVariationsZip({
        modelName,
        root: modelRoot,
        parts,
        variations,
        activeVariation,
        selectedPartIds,
        baselineMaterials,
        importedTextures,
        formats,
        capturePreview: () => viewportRef.current?.captureSnapshot() ?? null,
        onProgress: (p) => setExportProgress(p),
      });
      setExportSuccess(`Exported ${variations.length} variants (.zip)`);
      window.setTimeout(() => setExportSuccess(null), 3200);
    } finally {
      setExportProgress(null);
      setRenderTrigger((n) => n + 1);
    }
  };

  const selectedParts = useMemo(() => {
    if (selectedPartIds.length === 0) return [];
    const selectedSet = new Set(selectedPartIds);
    return parts.filter((p) => selectedSet.has(p.id));
  }, [parts, selectedPartIds]);

  const primarySelectedPart = selectedParts[0] ?? null;
  const primarySelectedAssignment =
    primarySelectedPart && activeVariation
      ? activeVariation.assignments[primarySelectedPart.id] ?? null
      : null;

  const displayedSwatch = useMemo(() => {
    if (hoveredSwatchId) {
      const found = swatches.find((s) => s.id === hoveredSwatchId);
      if (found) return found;
    }
    if (selectedParts.length > 1 && primarySelectedAssignment) {
      return {
        id: 'selected-parts',
        hex: primarySelectedAssignment.hex,
        name: `${selectedParts.length} parts selected`,
        source: 'initial' as const,
        sourceLabel: `${selectedParts.length} parts`,
        enabled: true,
      };
    }
    if (primarySelectedPart && primarySelectedAssignment) {
      return {
        id: 'selected-part',
        hex: primarySelectedAssignment.hex,
        name: `${primarySelectedAssignment.partName} · ${primarySelectedAssignment.colorName}`,
        source: 'initial' as const,
        sourceLabel: primarySelectedAssignment.partName,
        enabled: true,
      };
    }
    return swatches.find((s) => s.enabled) ?? swatches[0] ?? null;
  }, [hoveredSwatchId, swatches, selectedParts.length, primarySelectedPart, primarySelectedAssignment]);

  const activeSwatchCount = useMemo(
    () => swatches.filter((s) => s.enabled).length,
    [swatches]
  );

  const activeTextureCount = useMemo(
    () => importedTextures.filter((t) => t.enabled).length,
    [importedTextures]
  );

  const lockedCount = useMemo(() => parts.filter((p) => p.locked).length, [parts]);
  const hasPillowParts = useMemo(
    () => parts.some((p) => /pillow|cushion/i.test(p.name)),
    [parts]
  );

  return (
    <div
      className="min-h-screen w-full bg-[#06080E] text-[#F1F5F9] flex flex-col justify-center px-3 py-4 sm:px-5 sm:py-6 relative overflow-x-hidden"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 68% 36% at 50% 0%, rgba(245, 158, 11, 0.14) 0%, rgba(240, 82, 82, 0.05) 38%, rgba(6, 8, 14, 0) 74%), repeating-linear-gradient(90deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 1px, transparent 1px, transparent 36px)',
      }}
    >
      {/* Hidden File Inputs */}
      <input
        ref={modelInputRef}
        type="file"
        accept=".glb,.gltf,.fbx,.obj"
        onChange={(e) => handleModelFileUpload(e.target.files)}
        className="hidden"
      />
      <input
        ref={textureInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        onChange={(e) => handleTextureUpload(e.target.files)}
        className="hidden"
      />
      <input
        ref={customColorRef}
        type="color"
        defaultValue="#10B981"
        onChange={(e) => handleAddCustomColor(e.target.value)}
        className="hidden"
      />

      {/* ASSET BENCH MASTER CHASSIS FRAME */}
      <div className="relative w-full max-w-[1440px] mx-auto rounded-2xl bg-[#0D111C] border border-white/[0.1] shadow-[0_32px_90px_-12px_rgba(0,0,0,0.9)] overflow-hidden">
        {/* Signature Luminous Top & Bottom Edge Glow Strips */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-8 w-36 h-[2px] bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent opacity-90"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-14 w-44 h-[2px] bg-gradient-to-r from-transparent via-[#F05252] to-transparent opacity-85"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-16 w-40 h-[2px] bg-gradient-to-r from-transparent via-[#F05252] to-transparent opacity-80"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-16 w-44 h-[2px] bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent opacity-90"
        />

        {/* Subtle Corner Hairline Brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 w-3 h-3 border-t border-l border-white/25 rounded-tl-sm"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 w-3 h-3 border-t border-r border-white/25 rounded-tr-sm"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-1.5 w-3 h-3 border-b border-l border-white/25 rounded-bl-sm"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 w-3 h-3 border-b border-r border-white/25 rounded-br-sm"
        />

        {/* HEADER BAR — Pure ASSET BENCH · VARIANT FORGE */}
        <header className="px-5 py-3.5 border-b border-white/[0.08] bg-gradient-to-b from-[#131928] to-[#0D111C] flex flex-wrap items-center justify-between gap-4">
          {/* Left: ASSET BENCH Logo + Divider + VARIANT FORGE / ASSETBENCH.CO.UK */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <AssetBenchMark />
              <div className="font-display font-bold text-[15px] tracking-[0.06em] uppercase leading-none whitespace-nowrap">
                <span className="text-white">ASSET</span>{' '}
                <span className="text-[#F05252]">BENCH</span>
              </div>
            </div>

            <div className="w-px h-7 bg-white/[0.14] shrink-0" aria-hidden="true" />

            <div className="min-w-0">
              <h1 className="font-display font-bold text-lg sm:text-[21px] tracking-[0.04em] text-white uppercase leading-none whitespace-nowrap">
                VARIANT FORGE
              </h1>
              <p className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#F59E0B] uppercase mt-1 whitespace-nowrap">
                ASSETBENCH.CO.UK
              </p>
            </div>
          </div>

          {/* Right: Recessed Model & Upload Pill Strip */}
          <nav
            aria-label="3D model upload and starter presets"
            className="bg-[#070A12] border border-white/[0.09] rounded-xl p-1 flex items-center gap-1 overflow-x-auto max-w-full"
          >
            <button
              type="button"
              onClick={() => modelInputRef.current?.click()}
              disabled={loadingModel}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                starterPreset === 'custom'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/75 text-[#FBBF24]'
                  : 'bg-[#F05252]/15 border-[#F05252]/65 text-white hover:bg-[#F05252]/25'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
              <span>{loadingModel ? 'Parsing 3D…' : 'Upload .GLB / .OBJ'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectStarter('bed')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                starterPreset === 'bed'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/70 text-[#FBBF24]'
                  : 'border-transparent text-neutral-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <BedDouble className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Demo Bed (10)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectStarter('chair')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                starterPreset === 'chair'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/70 text-[#FBBF24]'
                  : 'border-transparent text-neutral-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Armchair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Demo Chair (7)</span>
            </button>

            <button
              type="button"
              onClick={() => textureInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-transparent text-neutral-300 hover:text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload Textures</span>
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={handleResetModel}
              disabled={loadingModel || !modelRoot}
              title="Reset the current model back to its original colours, textures, parts, and view"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border disabled:opacity-45 ${
                resetFeedback
                  ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300'
                  : 'border-transparent text-neutral-300 hover:text-[#FBBF24] hover:bg-white/[0.05]'
              }`}
            >
              {resetFeedback ? (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{resetFeedback ? 'Reset!' : 'Reset Model'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                showGuide
                  ? 'bg-[#F05252]/15 border-[#F05252]/60 text-[#FCA5A5]'
                  : 'border-transparent text-neutral-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Guide</span>
            </button>
          </nav>
        </header>

        {/* MAIN 3-COLUMN ASSET BENCH BENTO WORKSPACE */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 p-3.5">
          {/* =========================================================
              COLUMN 1 (Left ~42%): LIVE 3D STUDIO STAGE + DRAG & DROP
             ========================================================= */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              if (!isDraggingModel) setIsDraggingModel(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDraggingModel(false);
              }
            }}
            onDrop={handleStageDrop}
            className={`lg:col-span-5 relative rounded-xl bg-[#080B12] border overflow-hidden min-h-[510px] lg:h-[620px] flex flex-col transition-colors ${
              isDraggingModel ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/40' : 'border-[#F59E0B]/30'
            }`}
          >
            {/* Live Interactive Three.js Viewport */}
            <div className="absolute inset-0">
              <VariantViewport3D
                ref={viewportRef}
                modelRoot={modelRoot}
                parts={parts}
                renderTrigger={renderTrigger}
                toolMode={toolMode}
                brushRadius={selectionParams.brushRadius}
                activeSelection={activeSelection}
                selectionRevision={selectionRevision}
                onSelectPart={handleToggleSelectPart}
                onSurfaceClick={handleSurfaceClick}
                onSurfaceBrush={handleSurfaceBrush}
              />
            </div>

            {/* Drag-and-Drop Overlay for User .GLB / .OBJ / Texture Uploads */}
            {isDraggingModel && (
              <div className="absolute inset-0 z-30 bg-[#080B12]/90 flex items-center justify-center p-6 pointer-events-none">
                <div className="rounded-xl border-2 border-dashed border-[#F59E0B] bg-[#0D111C] px-8 py-6 text-center space-y-2">
                  <Upload className="w-8 h-8 text-[#F59E0B] mx-auto" />
                  <p className="font-display font-bold text-base text-white">
                    Drop Your .GLB, .OBJ, or Texture
                  </p>
                  <p className="text-xs text-neutral-300">
                    Instantly detects separate objects &amp; generates {variationCount} colour
                    variations
                  </p>
                </div>
              </div>
            )}

            {/* Top-Left Plaque */}
            <div className="relative z-10 p-3 flex items-start justify-between gap-2 pointer-events-none">
              <div className="bg-[#080B12]/95 border border-white/[0.12] rounded-lg px-3 py-2 pointer-events-auto max-w-[56%]">
                <div className="text-[13px] font-bold text-white leading-tight truncate">
                  {modelName}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono truncate">
                  <span className="text-[#F59E0B] font-semibold tabular-nums shrink-0">
                    {parts.length} Objects
                  </span>
                  <span className="text-neutral-500">·</span>
                  <span className="text-neutral-300 truncate">
                    Var #{String(activeVariation?.index ?? 1).padStart(2, '0')}
                    {activeVariation ? ` · ${activeVariation.summary}` : ''}
                  </span>
                </div>
              </div>

              {/* Top-Right Contextual Helper */}
              <div className="bg-[#080B12]/95 border border-[#F59E0B]/40 rounded-md px-2.5 py-1 text-[11px] font-medium text-[#FBBF24] whitespace-nowrap shrink-0 pointer-events-auto">
                {toolMode === 'select-grow'
                  ? 'Click model to pick a part'
                  : toolMode === 'brush-add'
                    ? 'Drag to add · Right-drag rotates'
                    : toolMode === 'brush-erase'
                      ? 'Drag to erase · Right-drag rotates'
                      : 'Click part · Drag to rotate'}
              </div>
            </div>

            {modelError && (
              <div className="relative z-10 mx-3 px-3 py-2 rounded-lg bg-[#2A0E12] border border-[#F05252]/50 text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{modelError}</span>
                <button
                  type="button"
                  onClick={() => setModelError(null)}
                  className="text-red-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Bottom-Center Recessed Floating Stage Dock */}
            <div className="relative z-10 mt-auto p-3 flex justify-center pointer-events-none">
              <div className="bg-[#080B12]/95 border border-[#F59E0B]/40 rounded-xl px-2.5 py-2 shadow-[0_14px_34px_rgba(0,0,0,0.8)] pointer-events-auto flex flex-col items-center gap-1.5">
                {/* Row 1: Primary 3D Viewport Tools */}
                <div className="flex items-center gap-1 flex-wrap justify-center">
                  {(
                    [
                      { id: 'orbit', label: 'Rotate', icon: Move3d, hint: 'Rotate view & click existing parts' },
                      {
                        id: 'select-grow',
                        label: 'Pick Part',
                        icon: MousePointerClick,
                        hint: 'Click any surface on a single-mesh model to select just that part',
                      },
                      {
                        id: 'brush-add',
                        label: '+ Add Brush',
                        icon: Brush,
                        hint: 'Paint over the model to expand your selection',
                      },
                      {
                        id: 'brush-erase',
                        label: '− Erase',
                        icon: Eraser,
                        hint: 'Brush away unwanted triangles from your selection',
                      },
                    ] as const
                  ).map((tool) => {
                    const Icon = tool.icon;
                    const active = toolMode === tool.id;
                    const isErase = tool.id === 'brush-erase';
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => {
                          setToolMode(tool.id);
                          if (tool.id !== 'orbit') setInspectorView('lens');
                        }}
                        title={tool.hint}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                          active
                            ? isErase
                              ? 'bg-[#F05252]/20 border-[#F05252]/80 text-[#FCA5A5]'
                              : 'bg-[#F59E0B]/18 border-[#F59E0B]/80 text-[#FBBF24]'
                            : 'border-transparent text-neutral-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}

                  <div className="w-px h-3.5 bg-white/[0.15] mx-0.5" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() => viewportRef.current?.resetCamera()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-neutral-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
                    title="Reset 3D camera angle"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset View</span>
                  </button>
                </div>

                {/* Row 2: Colour Mixing Style, Prev/Next & PNG Shot */}
                <div className="flex items-center gap-2 text-[11px] text-neutral-300 pt-1 border-t border-white/[0.07] w-full justify-center flex-wrap">
                  <div className="flex items-center gap-0.5">
                    <span className="text-[10px] text-neutral-500 mr-1">Mix:</span>
                    {STRATEGY_TABS.map((tab) => {
                      const active = strategy === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStrategy(tab.id)}
                          title={tab.hint}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                            active
                              ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FBBF24]'
                              : 'border-transparent text-neutral-400 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="w-px h-3 bg-white/[0.12]" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() =>
                      setActiveVarIndex((i) =>
                        i > 0 ? i - 1 : Math.max(0, variations.length - 1)
                      )
                    }
                    className="inline-flex items-center gap-0.5 hover:text-[#FBBF24] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveVarIndex((i) => (i < variations.length - 1 ? i + 1 : 0))
                    }
                    className="inline-flex items-center gap-0.5 hover:text-[#FBBF24] transition-colors cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <div className="w-px h-3 bg-white/[0.12]" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={handleDownloadSnapshotPng}
                    className="inline-flex items-center gap-1 hover:text-[#FBBF24] transition-colors cursor-pointer"
                    title="Save a PNG screenshot of the current variation"
                  >
                    <Camera className="w-3 h-3 text-[#F59E0B]" />
                    <span>Save PNG</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* =========================================================
              COLUMN 2 (Middle ~33%): YOUR VARIANTS, PARTS & TEXTURES
             ========================================================= */}
          <section className="lg:col-span-4 rounded-xl bg-[#0B0F1A] border border-white/[0.08] p-3.5 flex flex-col gap-3 min-h-[510px] lg:h-[620px]">
            {/* Top Bar — Plain-English View Switcher */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display font-bold text-xs tracking-[0.09em] text-white uppercase whitespace-nowrap">
                  YOUR VARIANTS
                </h2>
                <span className="font-mono text-xs font-semibold text-[#F59E0B] tabular-nums">
                  {variations.length > 0 ? activeVarIndex + 1 : 0}/{variations.length}
                </span>
              </div>

              <div className="flex items-center bg-[#070A12] border border-white/[0.1] rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setInspectorView('lens')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    inspectorView === 'lens'
                      ? 'bg-[#F59E0B]/15 border border-[#F59E0B]/60 text-[#FBBF24]'
                      : 'border border-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  <Eye className="w-3 h-3" aria-hidden="true" />
                  <span>Edit Parts</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorView('grid')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    inspectorView === 'grid'
                      ? 'bg-[#F59E0B]/15 border border-[#F59E0B]/60 text-[#FBBF24]'
                      : 'border border-transparent text-neutral-400 hover:text-white'
                  }`}
                >
                  <Grid2x2 className="w-3 h-3" aria-hidden="true" />
                  <span>All Variants ({variations.length})</span>
                </button>
              </div>
            </div>

            {/* Main Recessed Editor / Variants Grid Box */}
            <div className="flex-1 min-h-0 rounded-xl bg-[#070A12] border border-[#F59E0B]/25 p-3 flex flex-col">
              {inspectorView === 'lens' ? (
                <>
                  {/* Variation Stepper + Colour Spectrum Bar */}
                  <div className="flex items-center gap-2 pb-2 border-b border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveVarIndex((i) =>
                          i > 0 ? i - 1 : Math.max(0, variations.length - 1)
                        )
                      }
                      aria-label="Previous variation"
                      className="w-7 h-7 rounded-full bg-[#111624] border border-white/[0.14] hover:border-[#F59E0B]/60 text-neutral-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-semibold text-white truncate">
                          {activeVariation?.label ?? 'Variation 01'}
                        </span>
                        <span className="text-[10px] text-[#F59E0B] tabular-nums">
                          {parts.length - lockedCount} of {parts.length} parts varying
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full overflow-hidden flex border border-white/15">
                        {parts.map((p) => {
                          const hex =
                            activeVariation?.assignments[p.id]?.hex || p.initialHex;
                          return (
                            <span
                              key={p.id}
                              className="flex-1 h-full"
                              style={{ backgroundColor: hex }}
                              title={`${p.name}: ${
                                activeVariation?.assignments[p.id]?.colorName ||
                                p.initialColorName
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveVarIndex((i) => (i < variations.length - 1 ? i + 1 : 0))
                      }
                      aria-label="Next variation"
                      className="w-7 h-7 rounded-full bg-[#111624] border border-white/[0.14] hover:border-[#F59E0B]/60 text-neutral-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Plain-English Live Contextual Hint */}
                  <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-[#0D1322] border border-white/[0.08] text-[11px] text-neutral-300 leading-snug shrink-0">
                    {activeSelection && activeSelection.triangles.size > 0 ? (
                      <span>
                        <strong className="text-[#FBBF24]">Area selected:</strong> Refine with{' '}
                        <strong className="text-white">+ Add / − Erase</strong> or{' '}
                        <strong className="text-white">AI Fix</strong>, then click{' '}
                        <strong className="text-white">Save Part</strong>.
                      </span>
                    ) : toolMode === 'select-grow' ? (
                      <span>
                        <strong className="text-[#FBBF24]">Click on the 3D model</strong> to select
                        a specific area (like a hat, coat, or pillow) without splitting your file.
                      </span>
                    ) : selectedParts.length > 1 ? (
                      <span>
                        Editing <strong className="text-[#FBBF24]">{selectedParts.length} parts</strong>{' '}
                        together — click any texture or colour to update all {selectedParts.length} at
                        once, or click more parts to add them.
                      </span>
                    ) : primarySelectedPart ? (
                      <span>
                        Editing <strong className="text-[#FBBF24]">{primarySelectedPart.name}</strong>{' '}
                        — click more parts to edit several at once, or pick a texture below.
                      </span>
                    ) : parts.length <= 1 ? (
                      <span>
                        This model is one solid mesh — click{' '}
                        <strong className="text-[#FBBF24]">Pick Part</strong> or use{' '}
                        <strong className="text-white">AI Find</strong> below to isolate any part.
                      </span>
                    ) : (
                      <span>
                        Click one or multiple parts on the 3D model or tick them below to change
                        their texture &amp; colour together.
                      </span>
                    )}
                  </div>

                  {/* 1-CLICK MULTI-PART QUICK TEXTURE & VARIATION BAR */}
                  {selectedParts.length > 0 && activeVariation && toolMode === 'orbit' && !activeSelection && (
                    <div className="mt-2 rounded-lg bg-[#111726] border border-[#F59E0B]/55 p-2 space-y-1.5 shrink-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="color"
                            value={
                              primarySelectedAssignment?.hex ||
                              primarySelectedPart?.initialHex ||
                              '#F59E0B'
                            }
                            onChange={(e) =>
                              handleOverridePartsOnActiveVariation(selectedPartIds, {
                                hex: e.target.value,
                              })
                            }
                            title={
                              selectedParts.length > 1
                                ? `Paint all ${selectedParts.length} selected parts this colour`
                                : `Pick a colour for ${primarySelectedPart?.name}`
                            }
                            className="w-5 h-5 rounded bg-transparent border border-white/25 cursor-pointer shrink-0"
                          />
                          <span
                            className="text-xs font-semibold text-[#FBBF24] truncate"
                            title={selectedParts.map((p) => p.name).join(', ')}
                          >
                            {selectedParts.length === 1
                              ? primarySelectedPart?.name
                              : `${selectedParts.length} parts selected`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {selectedParts.some((p) => Boolean(p.pinnedTextureId)) && (
                            <button
                              type="button"
                              onClick={() => {
                                const selectedSet = new Set(selectedPartIds);
                                setParts((prev) =>
                                  prev.map((p) =>
                                    selectedSet.has(p.id) ? { ...p, pinnedTextureId: null } : p
                                  )
                                );
                              }}
                              title="Let variations cycle through all active textures automatically"
                              className="px-1.5 py-0.5 rounded bg-[#070A12] border border-white/[0.14] hover:border-[#F59E0B]/60 text-[10px] font-medium text-neutral-300 hover:text-[#FBBF24] whitespace-nowrap cursor-pointer"
                            >
                              Auto Mix
                            </button>
                          )}
                          {selectedParts.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSetSelectedPartsLocked(
                                  !selectedParts.every((p) => p.locked)
                                )
                              }
                              title={
                                selectedParts.every((p) => p.locked)
                                  ? `Unlock all ${selectedParts.length} selected parts so they vary`
                                  : `Lock all ${selectedParts.length} selected parts so they stay fixed`
                              }
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#070A12] border border-white/[0.14] hover:border-[#F59E0B]/60 text-[10px] font-medium text-neutral-300 hover:text-[#FBBF24] whitespace-nowrap cursor-pointer"
                            >
                              {selectedParts.every((p) => p.locked) ? (
                                <>
                                  <Unlock className="w-2.5 h-2.5" />
                                  <span>Unlock</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Lock</span>
                                </>
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleVaryOnlyTarget('selected')}
                            title={`Keep every other part fixed so all ${variationCount} variations change ONLY ${
                              selectedParts.length === 1
                                ? primarySelectedPart?.name
                                : `these ${selectedParts.length} selected parts`
                            }`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F05252] hover:bg-[#F56565] text-white text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Target className="w-2.5 h-2.5" />
                            <span>
                              {selectedParts.length === 1
                                ? `Vary Only This (${variationCount}x)`
                                : `Vary These ${selectedParts.length} (${variationCount}x)`}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPartIds([])}
                            aria-label="Clear selection"
                            title="Clear selection"
                            className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 1-Click Visual Texture Strip for ALL Selected Parts */}
                      <div className="flex items-center gap-1 overflow-x-auto ab-scroll py-0.5">
                        <button
                          type="button"
                          onClick={() => handleApplyTextureToSelectedParts('__original__', true)}
                          title="Use the model's original surface on all selected parts"
                          className={`h-8 px-2 rounded-md border text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
                            selectedParts.every(
                              (p) =>
                                p.pinnedTextureId === '__original__' ||
                                (!activeVariation.assignments[p.id]?.textureId && !p.pinnedTextureId)
                            )
                              ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                              : 'bg-[#070A12] border-white/[0.14] text-neutral-300 hover:border-white/30 hover:text-white'
                          }`}
                        >
                          Original
                        </button>

                        {importedTextures.map((tex) => {
                          const allPinned = selectedParts.every(
                            (p) => p.pinnedTextureId === tex.id
                          );
                          const anyCurrent = selectedParts.some(
                            (p) =>
                              p.pinnedTextureId === tex.id ||
                              activeVariation.assignments[p.id]?.textureId === tex.id
                          );
                          return (
                            <button
                              key={tex.id}
                              type="button"
                              onClick={() => handleApplyTextureToSelectedParts(tex.id, true)}
                              title={`Apply "${tex.name}" onto ${
                                selectedParts.length === 1
                                  ? primarySelectedPart?.name
                                  : `all ${selectedParts.length} selected parts`
                              } across all ${variationCount} variations`}
                              className={`relative w-8 h-8 rounded-md border overflow-hidden shrink-0 cursor-pointer transition-all ${
                                allPinned || anyCurrent
                                  ? 'border-[#F59E0B] ring-1 ring-[#F59E0B]'
                                  : 'border-white/15 opacity-75 hover:opacity-100 hover:border-white/40'
                              }`}
                            >
                              <img
                                src={tex.dataUrl}
                                alt={tex.name}
                                className="w-full h-full object-cover"
                              />
                              {allPinned && (
                                <span className="absolute bottom-0 inset-x-0 bg-[#F59E0B]/95 text-[#09090B] text-[7px] font-bold text-center leading-tight">
                                  SET
                                </span>
                              )}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => textureInputRef.current?.click()}
                          title={`Upload your own texture image onto ${
                            selectedParts.length === 1
                              ? primarySelectedPart?.name
                              : `all ${selectedParts.length} selected parts`
                          }`}
                          className="h-8 px-2 rounded-md border border-dashed border-[#F05252]/70 bg-[#F05252]/10 hover:bg-[#F05252]/20 text-[#FCA5A5] text-[10px] font-semibold shrink-0 inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Upload</span>
                        </button>
                      </div>

                      {/* Re-Texturer Material Finish Row (Roughness & Texture Scale) */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-white/[0.07]">
                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-neutral-400">
                            <span>Roughness</span>
                            <span className="font-mono text-[#FBBF24]">
                              {(
                                primarySelectedPart?.customRoughness ??
                                primarySelectedPart?.roughness ??
                                0.65
                              ).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={Math.round(
                              (primarySelectedPart?.customRoughness ??
                                primarySelectedPart?.roughness ??
                                0.65) * 100
                            )}
                            onChange={(e) =>
                              handleUpdateSelectedMaterialFinish({
                                customRoughness: Number(e.target.value) / 100,
                              })
                            }
                            className="ab-slider w-full"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <div className="flex justify-between text-[10px] text-neutral-400">
                            <span>Texture Scale</span>
                            <span className="font-mono text-[#FBBF24]">
                              {(primarySelectedPart?.textureScale ?? 2).toFixed(1)}x
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={60}
                            step={5}
                            value={Math.round((primarySelectedPart?.textureScale ?? 2) * 10)}
                            onChange={(e) =>
                              handleUpdateSelectedMaterialFinish({
                                textureScale: Number(e.target.value) / 10,
                              })
                            }
                            className="ab-slider w-full"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div ref={partsScrollRef} className="flex-1 min-h-0 overflow-y-auto ab-scroll pr-0.5">
                    {/* ISOLATE A PART (NON-DESTRUCTIVE SELECTION PIPELINE) */}
                    <div className="py-2.5 border-b border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold text-neutral-200 flex items-center gap-1.5">
                          <Wand2 className="w-3.5 h-3.5 text-[#F59E0B]" />
                          <span>Isolate a Part</span>
                          <span className="text-[10px] font-normal text-neutral-500">
                            · keeps GLB intact
                          </span>
                        </span>
                        <div className="flex items-center gap-1">
                          {aiViews.length === 4 && (
                            <button
                              type="button"
                              onClick={() => setShowAiViews((v) => !v)}
                              className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] text-neutral-300 cursor-pointer"
                            >
                              {showAiViews ? 'Hide Views' : '4 Views'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setToolMode(toolMode === 'select-grow' ? 'orbit' : 'select-grow')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                              toolMode === 'select-grow'
                                ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                                : 'bg-white/[0.06] border-white/[0.14] text-white hover:border-[#F59E0B]/60'
                            }`}
                          >
                            <MousePointerClick className="w-3 h-3" />
                            <span>{toolMode === 'select-grow' ? 'Picking…' : 'Pick Part'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Active Selection Refine & Save Box — Placed FIRST so Save Part is immediately visible with zero scrolling */}
                      {activeSelection && activeSelection.triangles.size > 0 && (
                        <div className="rounded-lg bg-[#0E1424] border border-[#F59E0B]/55 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-1 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                                style={{ backgroundColor: activeSelection.avgHex }}
                              />
                              <span className="font-semibold text-[#FBBF24] tabular-nums">
                                {activeSelection.triangles.size.toLocaleString()} faces selected
                              </span>
                              {activeSelection.aiApplied && (
                                <span className="text-[10px] text-emerald-400 font-medium">
                                  · AI refined
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSelection(null);
                                setSelectionRevision((n) => n + 1);
                              }}
                              className="text-neutral-400 hover:text-white cursor-pointer"
                              title="Cancel selection"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Refine Tools */}
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                setToolMode(toolMode === 'brush-add' ? 'orbit' : 'brush-add')
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                                toolMode === 'brush-add'
                                  ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FBBF24]'
                                  : 'bg-[#070A12] border-white/[0.12] text-neutral-300 hover:text-white'
                              }`}
                            >
                              <Brush className="w-3 h-3" />
                              <span>+ Add</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setToolMode(toolMode === 'brush-erase' ? 'orbit' : 'brush-erase')
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                                toolMode === 'brush-erase'
                                  ? 'bg-[#F05252]/20 border-[#F05252] text-[#FCA5A5]'
                                  : 'bg-[#070A12] border-white/[0.12] text-neutral-300 hover:text-white'
                              }`}
                            >
                              <Eraser className="w-3 h-3" />
                              <span>− Erase</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMorphSelection('grow')}
                              title="Expand selection outward"
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded text-[10px] bg-[#070A12] border border-white/[0.12] text-neutral-300 hover:text-[#FBBF24] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Expand</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMorphSelection('shrink')}
                              title="Shrink selection inward"
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded text-[10px] bg-[#070A12] border border-white/[0.12] text-neutral-300 hover:text-[#FCA5A5] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                              <span>Shrink</span>
                            </button>

                            {(toolMode === 'brush-add' || toolMode === 'brush-erase') && (
                              <div className="flex items-center gap-1.5 ml-auto">
                                <span className="text-[10px] text-neutral-400">Brush</span>
                                <input
                                  type="range"
                                  min={4}
                                  max={55}
                                  value={Math.round(selectionParams.brushRadius * 100)}
                                  onChange={(e) =>
                                    handleUpdateSelectionParam(
                                      'brushRadius',
                                      Number(e.target.value) / 100
                                    )
                                  }
                                  className="ab-slider w-16"
                                />
                              </div>
                            )}
                          </div>

                          {/* Step 6: Save Part Colour (No Split) */}
                          <div className="flex items-center gap-1.5 pt-1.5 border-t border-white/[0.08]">
                            <input
                              type="color"
                              value={regionColorHex}
                              onChange={(e) => setRegionColorHex(e.target.value.toUpperCase())}
                              title="Choose starting colour for this part"
                              className="w-6 h-6 rounded bg-transparent border border-white/25 cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={regionNameInput}
                              onChange={(e) => setRegionNameInput(e.target.value)}
                              placeholder="Name this part (e.g. Hat)"
                              className="flex-1 min-w-0 px-2 py-1 rounded bg-[#070A12] border border-white/[0.14] focus:border-[#F59E0B] focus:outline-none text-[11px] text-white"
                            />
                            <button
                              type="button"
                              onClick={handleApplySelectionNoSplit}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F05252] hover:bg-[#F56565] text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            >
                              <PaintBucket className="w-3 h-3" />
                              <span>
                                {activeSelection.editingPartId ? 'Update Part' : 'Save Part'}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Step 4: AI Part Finder / Boundary Correction */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRunAiSegmentation('single');
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={aiPartQuery}
                          onChange={(e) => setAiPartQuery(e.target.value)}
                          placeholder="Or type part name for AI (e.g. hat, coat, pillow)…"
                          disabled={aiScanning}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#0B0F1A] border border-white/[0.12] focus:border-[#F59E0B] focus:outline-none text-[11px] text-white placeholder:text-neutral-500"
                        />
                        <button
                          type="submit"
                          disabled={aiScanning || (!aiPartQuery.trim() && !regionNameInput.trim())}
                          title="Use AI across 4 angles to snap selection to that exact part"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/70 disabled:opacity-45 text-[#FBBF24] text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          {aiScanning ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>{activeSelection ? 'AI Fix' : 'AI Find'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunAiSegmentation('all')}
                          disabled={aiScanning || !modelRoot}
                          title="Automatically detect all major parts using AI"
                          className="px-2 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] disabled:opacity-45 text-neutral-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Find All
                        </button>
                      </form>

                      {/* Boundary Controls appear when Pick Part or a selection is active */}
                      {(toolMode === 'select-grow' || Boolean(activeSelection)) && (
                        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                          <label className="space-y-0.5">
                            <div className="flex justify-between text-[10px] text-neutral-400">
                              <span>Colour Match</span>
                              <span className="font-mono text-[#FBBF24]">
                                {selectionParams.colorTolerance}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={85}
                              value={selectionParams.colorTolerance}
                              onChange={(e) =>
                                handleUpdateSelectionParam('colorTolerance', Number(e.target.value))
                              }
                              className="ab-slider w-full"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <div className="flex justify-between text-[10px] text-neutral-400">
                              <span>Edge Sharpness</span>
                              <span className="font-mono text-[#FBBF24]">
                                {selectionParams.normalAngleDeg}°
                              </span>
                            </div>
                            <input
                              type="range"
                              min={8}
                              max={80}
                              value={selectionParams.normalAngleDeg}
                              onChange={(e) =>
                                handleUpdateSelectionParam('normalAngleDeg', Number(e.target.value))
                              }
                              className="ab-slider w-full"
                            />
                          </label>
                        </div>
                      )}

                      {/* Ambiguous Boundary Alert */}
                      {activeSelection?.ambiguityReason && activeSelection.ambiguityScore >= 0.45 && (
                        <div className="px-2.5 py-1.5 rounded bg-[#241B0B] border border-[#F59E0B]/45 text-[10px] text-[#FDE68A] flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                          <span className="leading-tight">{activeSelection.ambiguityReason}</span>
                        </div>
                      )}

                      {aiError && (
                        <div className="px-2.5 py-1.5 rounded bg-[#2A0E12] border border-[#F05252]/40 text-[10px] text-red-200 flex items-center justify-between gap-2">
                          <span>{aiError}</span>
                          <button
                            type="button"
                            onClick={() => setAiError(null)}
                            className="text-red-300 hover:text-white cursor-pointer shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      {/* Collapsible 4-View Orthographic Preview with Overlaid AI Bounding Boxes */}
                      {showAiViews && aiViews.length === 4 && (
                        <div className="grid grid-cols-4 gap-1 pt-0.5">
                          {aiViews.map((v) => (
                            <div
                              key={v.view}
                              className="relative aspect-square rounded overflow-hidden border border-white/[0.12] bg-[#0B0F1A]"
                            >
                              <img
                                src={v.dataUrl}
                                alt={`${v.view} view`}
                                className="w-full h-full object-cover"
                              />
                              {aiDetectedSpecs.map((spec, sIdx) => {
                                const b = spec.views[v.view];
                                if (!b || !b.visible) return null;
                                const top = `${Math.max(0, Math.min(100, b.ymin / 10))}%`;
                                const left = `${Math.max(0, Math.min(100, b.xmin / 10))}%`;
                                const height = `${Math.max(2, Math.min(100, (b.ymax - b.ymin) / 10))}%`;
                                const width = `${Math.max(2, Math.min(100, (b.xmax - b.xmin) / 10))}%`;
                                return (
                                  <div
                                    key={`${spec.name}-${sIdx}`}
                                    title={spec.name}
                                    className="absolute border border-[#F59E0B] bg-[#F59E0B]/15 pointer-events-none"
                                    style={{ top, left, width, height }}
                                  />
                                );
                              })}
                              <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[8px] font-mono uppercase text-center text-neutral-200 py-0.5">
                                {v.view}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* MODEL PARTS HEADER + MULTI-SELECT & QUICK LOCK PRESETS */}
                    <div className="pt-2.5 pb-1 flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-neutral-200">
                          Model Parts ({parts.length})
                        </span>
                        {parts.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedPartIds(
                                selectedPartIds.length === parts.length
                                  ? []
                                  : parts.map((p) => p.id)
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-medium text-neutral-300 hover:text-[#FBBF24] cursor-pointer"
                          >
                            {selectedPartIds.length === parts.length
                              ? 'Clear All'
                              : selectedPartIds.length > 0
                                ? `All (${selectedPartIds.length})`
                                : 'Select All'}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-wrap">
                        {hasPillowParts && (
                          <button
                            type="button"
                            onClick={() => handleVaryOnlyTarget('pillows')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/45 text-[10px] font-semibold text-[#FBBF24] hover:bg-[#F59E0B]/25 cursor-pointer"
                          >
                            <Target className="w-2.5 h-2.5" />
                            <span>Pillows Only</span>
                          </button>
                        )}
                        {lockedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleVaryOnlyTarget('all')}
                            className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-[10px] font-medium text-neutral-300 cursor-pointer"
                          >
                            Unlock All
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowSplitOptions((v) => !v)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[10px] text-neutral-400 hover:text-white cursor-pointer"
                          title="Advanced: physically split a single mesh by colour, UV, or height"
                        >
                          <Scissors className="w-2.5 h-2.5" />
                          <span>{showSplitOptions ? 'Hide Split' : 'Split Tools'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Optional Collapsible Advanced Mesh Split Tools */}
                    {showSplitOptions && (
                      <div className="mb-2 p-2 rounded-lg bg-[#0B0F1A] border border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] text-neutral-400">
                          <span>Optional auto-split by surface colour or UV</span>
                          <span className="font-mono text-[#FBBF24]">{appliedSplitLabel}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {SPLIT_MODE_OPTIONS.map((opt) => {
                            const active = splitMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleChangeSplitMode(opt.id)}
                                title={opt.hint}
                                className={`py-1 rounded text-[10px] font-medium border transition-colors cursor-pointer truncate px-1.5 ${
                                  active
                                    ? 'bg-[#F59E0B]/18 border-[#F59E0B]/70 text-[#FBBF24]'
                                    : 'bg-[#070A12] border-white/[0.08] text-neutral-300 hover:text-white hover:border-white/[0.2]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Detected Parts List (Multi-Select Checkboxes!) */}
                    <div className="pb-2 space-y-1.5">
                      {parts.map((part) => {
                        const assignment = activeVariation?.assignments[part.id];
                        const hex = assignment?.hex || part.initialHex;
                        const colorName = assignment?.colorName || part.initialColorName;
                        const isSelected = selectedPartIds.includes(part.id);

                        return (
                          <div
                            key={part.id}
                            className={`rounded-lg border transition-colors ${
                              isSelected
                                ? 'bg-[#151A28] border-[#F59E0B]/70'
                                : 'bg-[#0B0F1A]/85 border-white/[0.06] hover:border-white/[0.16]'
                            }`}
                          >
                            <div
                              onClick={() => handleToggleSelectPart(part.id)}
                              className="px-2.5 py-2 flex items-center gap-2 cursor-pointer"
                            >
                              <span
                                aria-hidden="true"
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  isSelected
                                    ? 'bg-[#F59E0B] border-[#F59E0B] text-[#09090B]'
                                    : 'bg-[#070A12] border-white/25 text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                                style={{ backgroundColor: hex }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`text-xs font-semibold truncate ${
                                      isSelected ? 'text-[#FBBF24]' : 'text-neutral-100'
                                    }`}
                                  >
                                    {part.name}
                                  </span>
                                  {part.isSurfaceRegion && (
                                    <span className="text-[10px] text-[#FBBF24] shrink-0">
                                      · Selected Area
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-neutral-400 truncate">
                                  {colorName}
                                  {assignment?.textureName
                                    ? ` · ${assignment.textureName}`
                                    : ' · Original texture'}
                                </div>
                              </div>

                              {part.isSurfaceRegion && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleEditRegionMask(part);
                                    }}
                                    title="Edit this selected area with + Add / − Erase brush"
                                    className="p-1 rounded-md text-neutral-400 hover:text-[#FBBF24] hover:bg-white/[0.06] cursor-pointer"
                                  >
                                    <Brush className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteRegionMask(part.id);
                                    }}
                                    title="Delete this selected area"
                                    className="p-1 rounded-md text-neutral-500 hover:text-[#F05252] hover:bg-white/[0.06] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTogglePartLock(part.id);
                                }}
                                title={
                                  part.locked
                                    ? 'Locked — stays the same across every variation. Click to let it vary.'
                                    : 'Varies — changes colour/texture across variations. Click to lock.'
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer shrink-0 border ${
                                  part.locked
                                    ? 'text-[#FBBF24] bg-[#F59E0B]/15 border-[#F59E0B]/40'
                                    : 'text-neutral-300 bg-white/[0.04] border-white/[0.08] hover:border-white/[0.2] hover:text-white'
                                }`}
                              >
                                {part.locked ? (
                                  <>
                                    <Lock className="w-3 h-3" aria-hidden="true" />
                                    <span>Locked</span>
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="w-3 h-3" aria-hidden="true" />
                                    <span>Varies</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                /* ALL VARIANTS GRID: Clear visual cards of every generated variation */
                <div className="flex-1 min-h-0 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07] text-[11px]">
                    <span className="text-neutral-400">
                      Click any variant to preview in 3D
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectorView('lens');
                        if (parts.length <= 1) setToolMode('select-grow');
                      }}
                      className="text-[#FBBF24] hover:text-white font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {parts.length <= 1 ? 'Isolate a Part →' : 'Edit Parts →'}
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto ab-scroll grid grid-cols-2 gap-2 pr-0.5">
                    {variations.map((v, idx) => {
                      const isActive = idx === activeVarIndex;
                      const firstTexName =
                        parts
                          .map((p) => v.assignments[p.id]?.textureName)
                          .find((n): n is string => Boolean(n)) ?? null;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setActiveVarIndex(idx)}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                            isActive
                              ? 'bg-[#151A28] border-[#F59E0B]'
                              : 'bg-[#0B0F1A] border-white/[0.07] hover:border-white/[0.22]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                isActive ? 'text-[#FBBF24]' : 'text-white'
                              }`}
                            >
                              Variant #{String(v.index).padStart(2, '0')}
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              {v.index === 1 ? 'Original' : firstTexName || 'Colour'}
                            </span>
                          </div>

                          <div className="h-3.5 w-full rounded overflow-hidden flex border border-white/10">
                            {parts.map((p) => (
                              <span
                                key={p.id}
                                className="flex-1 h-full"
                                style={{
                                  backgroundColor:
                                    v.assignments[p.id]?.hex || p.initialHex,
                                }}
                              />
                            ))}
                          </div>

                          <p className="text-[11px] text-neutral-300 line-clamp-2 leading-snug">
                            {v.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Variation Count Slider + Plain Shuffle Control */}
            <div className="rounded-xl bg-[#070A12] border border-white/[0.08] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-medium text-neutral-200 whitespace-nowrap">
                  Variants
                </span>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={variationCount}
                  onChange={(e) => setVariationCount(Number(e.target.value))}
                  aria-label="Number of variations"
                  className="ab-slider flex-1"
                />
                <span className="font-mono text-xs font-bold text-[#F59E0B] tabular-nums w-8 text-right">
                  {variationCount}x
                </span>
                <button
                  type="button"
                  onClick={() => setSeed((s) => s + 1)}
                  title="Generate a fresh random set of colour & texture combinations"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[11px] font-semibold text-neutral-200 hover:text-[#FBBF24] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Shuffle</span>
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-neutral-400">
                <span>
                  Using {activeTextureCount} texture{activeTextureCount === 1 ? '' : 's'} &amp;{' '}
                  {activeSwatchCount} colour{activeSwatchCount === 1 ? '' : 's'}
                </span>
                <span className="text-[#F59E0B] font-medium">
                  {parts.length - lockedCount === 1 ? '1 part varying' : `${parts.length - lockedCount} parts varying`}
                </span>
              </div>
            </div>

            {/* Named Built-In + Uploaded Texture Library Bar */}
            <div className="rounded-xl bg-[#070A12] border border-[#F59E0B]/30 px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#FBBF24] truncate">
                  {selectedParts.length > 1
                    ? `Textures for ${selectedParts.length} Selected Parts`
                    : primarySelectedPart
                      ? `Textures for ${primarySelectedPart.name}`
                      : 'Textures Used in Batch'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedParts.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleApplyTextureToSelectedParts('__original__', true)}
                      className="text-[10px] text-neutral-300 hover:text-white underline cursor-pointer"
                    >
                      Reset
                    </button>
                  ) : (
                    <span className="text-[10px] text-neutral-400">
                      Click to turn on / off
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-start gap-1 overflow-x-auto ab-scroll min-w-0 flex-1 py-0.5">
                  {importedTextures.map((tex) => {
                    const isBuiltIn = tex.id.startsWith('builtin-');
                    const isAppliedToSelected =
                      selectedParts.length > 0 &&
                      selectedParts.some(
                        (p) =>
                          p.pinnedTextureId === tex.id ||
                          activeVariation?.assignments[p.id]?.textureId === tex.id
                      );
                    const shortLabel = getShortTextureLabel(tex.name);
                    return (
                      <div key={tex.id} className="relative shrink-0 w-10 flex flex-col items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedParts.length > 0) {
                              handleApplyTextureToSelectedParts(tex.id, true);
                            } else {
                              handleToggleTexture(tex.id);
                            }
                          }}
                          title={
                            selectedParts.length > 1
                              ? `Apply "${tex.name}" to all ${selectedParts.length} selected parts`
                              : primarySelectedPart
                                ? `Apply "${tex.name}" to ${primarySelectedPart.name}`
                                : `${tex.name} — ${
                                    tex.enabled
                                      ? 'Included in batch (click to exclude)'
                                      : 'Excluded from batch (click to include)'
                                  }`
                          }
                          className={`relative w-9 h-9 rounded-md border overflow-hidden transition-all cursor-pointer ${
                            isAppliedToSelected
                              ? 'border-[#F59E0B] ring-1 ring-[#F59E0B] opacity-100'
                              : tex.enabled
                                ? 'border-[#F59E0B]/70 opacity-100'
                                : 'border-white/15 opacity-40 hover:opacity-80'
                          }`}
                        >
                          <img
                            src={tex.dataUrl}
                            alt={tex.name}
                            className="w-full h-full object-cover"
                          />
                          {selectedParts.length === 0 && tex.enabled && (
                            <span className="absolute bottom-0 inset-x-0 bg-[#F59E0B]/90 text-[#09090B] text-[7px] font-bold text-center leading-tight">
                              ON
                            </span>
                          )}
                        </button>
                        <span className="text-[9px] text-neutral-400 truncate w-full text-center leading-tight">
                          {shortLabel}
                        </span>
                        {!isBuiltIn && (
                          <button
                            type="button"
                            onClick={() => handleRemoveTexture(tex.id)}
                            aria-label={`Remove ${tex.name}`}
                            className="absolute -top-0.5 right-0 w-3.5 h-3.5 bg-[#070A12] text-neutral-300 hover:text-[#F05252] flex items-center justify-center rounded-bl cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => textureInputRef.current?.click()}
                  className="px-2.5 py-2 rounded-lg bg-[#F05252] hover:bg-[#F56565] text-white font-semibold text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer self-center inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Upload</span>
                </button>
              </div>
            </div>
          </section>

          {/* =========================================================
              COLUMN 3 (Right ~25%): CONFIGURE & EXPORT PANEL
             ========================================================= */}
          <section className="lg:col-span-3 rounded-xl bg-[#0B0F1A] border border-white/[0.08] p-3.5 flex flex-col gap-3 min-h-[510px] lg:h-[620px]">
            {/* Header Row */}
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display font-bold text-xs tracking-[0.09em] text-white uppercase">
                EXPORT SETTINGS
              </h2>
              <div className="font-mono text-xs tabular-nums">
                <span className="text-[#F59E0B] font-bold text-sm">{variationCount}</span>{' '}
                <span className="text-neutral-400 text-[11px]">variants</span>
              </div>
            </div>

            {/* Batch Count Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-neutral-300 block">
                Number of Variations
              </span>
              <div className="flex items-center gap-1.5">
                {BATCH_SIZE_PRESETS.map((preset) => {
                  const active = variationCount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setVariationCount(preset)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer tabular-nums ${
                        active
                          ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#FBBF24]'
                          : 'bg-[#070A12] border-white/[0.1] text-neutral-300 hover:border-white/[0.25] hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Colours + Formats Dark Recessed Card */}
            <div className="flex-1 min-h-0 rounded-xl bg-[#070A12] border border-white/[0.08] p-3.5 flex flex-col justify-between gap-3">
              {/* Top Color Info Readout */}
              <div className="space-y-2.5 overflow-y-auto ab-scroll pr-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-xs text-neutral-300 truncate">
                    <span className="font-semibold text-white">
                      {displayedSwatch?.name ?? 'Batch Colours'}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#F59E0B] shrink-0">
                    {displayedSwatch?.hex ?? '#F59E0B'}
                  </span>
                </div>

                {/* Clear Plain-English Mode Selector for Colour Circles */}
                {selectedParts.length > 0 ? (
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] text-neutral-400 truncate">
                      Clicking colours:
                    </span>
                    <div className="flex items-center bg-[#0B0F1A] border border-white/[0.1] rounded-md p-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSwatchClickMode('pool')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                          swatchClickMode === 'pool'
                            ? 'bg-[#F59E0B]/20 text-[#FBBF24]'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        Batch Colours
                      </button>
                      <button
                        type="button"
                        onClick={() => setSwatchClickMode('paint')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                          swatchClickMode === 'paint'
                            ? 'bg-[#F05252]/25 text-[#FCA5A5]'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {selectedParts.length > 1
                          ? `Paint ${selectedParts.length} Parts`
                          : 'Paint Part'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-neutral-400 leading-snug">
                    Click circles to include or remove colours from your batch.
                  </p>
                )}

                {/* Circular Colour Swatches with Gold Active Ring */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {swatches.map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => handleSwatchCircleClick(swatch)}
                      onMouseEnter={() => setHoveredSwatchId(swatch.id)}
                      onMouseLeave={() => setHoveredSwatchId(null)}
                      title={
                        selectedParts.length > 0 && swatchClickMode === 'paint'
                          ? `Paint ${
                              selectedParts.length === 1
                                ? primarySelectedPart?.name
                                : `all ${selectedParts.length} selected parts`
                            } ${swatch.name} right now`
                          : `${swatch.name} — ${
                              swatch.enabled
                                ? 'Included in variations (click to remove)'
                                : 'Excluded (click to include)'
                            }`
                      }
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer shrink-0 ${
                        swatch.enabled
                          ? 'ring-2 ring-[#F59E0B] ring-offset-2 ring-offset-[#070A12]'
                          : 'ring-1 ring-white/20 opacity-30 hover:opacity-70'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ))}

                  {/* Add Custom Swatch Circle */}
                  <button
                    type="button"
                    onClick={() => customColorRef.current?.click()}
                    title="Add your own custom colour"
                    className="w-6 h-6 rounded-full border border-dashed border-white/30 hover:border-[#F59E0B] text-neutral-300 hover:text-[#FBBF24] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-neutral-300 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyImportedTextures}
                    onChange={(e) => setApplyImportedTextures(e.target.checked)}
                    className="accent-[#F59E0B]"
                  />
                  <span>Apply active textures to variations</span>
                </label>
              </div>

              {/* Export File Types Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-neutral-300">Export Formats</span>
                  <span className="text-[10px] text-neutral-500">Pick 1 or more</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      {
                        key: 'multiVariantGlb',
                        label: 'Multi-Var GLB',
                        hint: '1 single .glb file with all N colour variants embedded (KHR_materials_variants)',
                      },
                      {
                        key: 'glb',
                        label: 'Separate GLBs',
                        hint: 'N individual .glb files (one per colour variant)',
                      },
                      {
                        key: 'objMtl',
                        label: 'OBJ + MTL',
                        hint: 'OBJ geometry + MTL colour libraries',
                      },
                      {
                        key: 'pngPreviews',
                        label: 'PNG Previews',
                        hint: 'Rendered studio preview shots for every variant',
                      },
                    ] as const
                  ).map((item) => {
                    const active = formats[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        title={item.hint}
                        onClick={() =>
                          setFormats((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-mono font-semibold border transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                          active
                            ? 'bg-[#F59E0B]/12 border-[#F59E0B]/65 text-[#FBBF24]'
                            : 'bg-[#0B0F1A] border-white/[0.08] text-neutral-400 hover:border-white/[0.2] hover:text-neutral-200'
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        {active && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Plain-English Ready Summary */}
              <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-neutral-400">
                <span>1 model · all elements mapped</span>
                <span className="font-mono text-[#F59E0B] tabular-nums">
                  {variations.length} variants
                </span>
              </div>
            </div>

            {/* Export Progress Bar */}
            {exportProgress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-neutral-300 truncate">{exportProgress.label}</span>
                  <span className="text-[#F59E0B] tabular-nums">
                    {Math.round((exportProgress.current / exportProgress.total) * 100)}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#070A12] overflow-hidden border border-white/[0.08]">
                  <div
                    className="h-full bg-gradient-to-r from-[#F59E0B] to-[#F05252] transition-all duration-150"
                    style={{
                      width: `${Math.round(
                        (exportProgress.current / exportProgress.total) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Primary Multi-Variant GLB + Full Batch ZIP CTAs */}
            <div className="space-y-2 pt-0.5">
              <button
                type="button"
                onClick={handleExportMultiVariantGlb}
                disabled={variations.length === 0 || Boolean(exportProgress)}
                title={`Export ONE .glb model containing all ${variations.length} colour & texture variants across every element (glTF KHR_materials_variants)`}
                className="w-full py-2.5 rounded-full bg-[#F05252] hover:bg-[#F56565] disabled:opacity-50 text-white font-display font-bold text-[11px] tracking-[0.06em] uppercase flex items-center justify-center gap-1.5 shadow-[0_8px_24px_-6px_rgba(240,82,82,0.5)] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {exportProgress
                    ? `PACKING ${exportProgress.current}/${exportProgress.total}…`
                    : `EXPORT MODEL + ${variations.length} VARIANTS (.GLB)`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportBatch}
                disabled={
                  Boolean(exportProgress) || variations.length === 0 || !anyFormatSelected
                }
                className="w-full py-2.5 rounded-full bg-[#19140B] hover:bg-[#261D0E] disabled:opacity-50 border border-[#F59E0B]/70 text-[#FBBF24] font-display font-bold text-[11px] tracking-[0.06em] uppercase flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {exportSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{exportSuccess}</span>
                  </>
                ) : (
                  <>
                    <FileArchive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">
                      EXPORT ALL {variations.length} FILES (.ZIP)
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportSingleGlb}
                disabled={!activeVariation || Boolean(exportProgress)}
                className="w-full text-center text-[10px] text-neutral-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
              >
                Or download Variant #{String(activeVariation?.index ?? 1).padStart(2, '0')} only
                (.glb)
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Optional Dismissible Asset Bench Guide Card */}
      {showGuide && (
        <aside
          aria-label="Variant Forge quick guide"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-[390px] rounded-xl bg-[#0D111C] border border-[#F05252]/70 shadow-[0_24px_60px_rgba(0,0,0,0.9)] p-4"
        >
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <span className="font-mono text-[10px] font-bold tracking-[0.14em] text-[#F05252] uppercase">
              GUIDE · STEP {guideStep + 1} / {GUIDE_STEPS.length}
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                {GUIDE_STEPS.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setGuideStep(idx)}
                    aria-label={`Step ${idx + 1}`}
                    className={`w-2 h-2 rounded-full cursor-pointer transition-colors ${
                      idx === guideStep ? 'bg-[#F05252]' : 'bg-white/25 hover:bg-white/50'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close guide"
                className="p-1 rounded border border-white/15 text-neutral-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <h3 className="font-display font-bold text-sm text-white">
            {GUIDE_STEPS[guideStep].title}
          </h3>
          <p className="text-xs text-neutral-300 leading-relaxed mt-1.5">
            {GUIDE_STEPS[guideStep].body}
          </p>

          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setGuideStep((s) => Math.max(0, s - 1))}
              disabled={guideStep === 0}
              className="text-xs font-medium text-neutral-400 hover:text-white disabled:opacity-35 cursor-pointer"
            >
              Previous
            </button>
            {guideStep < GUIDE_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setGuideStep((s) => s + 1)}
                className="px-3 py-1 rounded-md bg-[#F05252] hover:bg-[#F56565] text-white text-xs font-semibold cursor-pointer"
              >
                Next Step
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-3 py-1 rounded-md bg-[#F59E0B] hover:bg-[#FBBF24] text-[#09090B] text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
