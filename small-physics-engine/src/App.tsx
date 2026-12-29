import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Box,
  Check,
  Crosshair,
  Eye,
  Grid3X3,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  ASSETBENCH_TOOLS,
  CameraPreset,
  EngineExportFormat,
  ImportTargetRole,
  LiveTelemetry,
  ToolId,
  ViewportCommands,
  WorkbenchConfig,
} from './types/workbench';
import { ViewportCanvas } from './components/ViewportCanvas';
import { StudioSidebarLeft } from './components/StudioSidebarLeft';
import { StudioInspectorRight } from './components/StudioInspectorRight';
import { StudioBottomBar } from './components/StudioBottomBar';
import { glbIsRigged } from './export/physicsExport';

const ENGINE_OPTIONS: { id: EngineExportFormat; label: string }[] = [
  { id: 'unreal-ucx', label: 'Unreal' },
  { id: 'unity-collider', label: 'Unity' },
  { id: 'godot-colonly', label: 'Godot' },
  { id: 'gltf-khr', label: 'glTF physics' },
];

const INITIAL_CONFIG: WorkbenchConfig = {
  activeTool: 'character-factory',
  simPlaying: true,
  simSpeed: 1.0,
  showGrid: true,
  snapToFloor: true,
  showWireframe: false,
  xrayColliders: false,
  showColliders: true,
  cleanView: false,
  cameraPreset: 'hero',
  // 1. Character Factory (AssetBench-Robot + 6-DOF Ragdoll)
  characterAnim: 'idle',
  ragdollActive: false,
  ragdollGravity: 9.81,
  ragdollDamping: 0.22,
  colliderShape: 'box',
  showBoneColliders: true,
  showHitboxes: true,
  showSkeleton: false,
  colliderInflation: 1.0,
  selectedBoneId: 'chest',
  boneOverrides: {},
  // 2. Equipment Animator
  weaponType: 'longsword',
  shieldType: 'heater',
  weaponAttachBone: 'r_hand',
  combatAnim: 'overhead',
  equipmentBehaviour: 'static',
  equipmentScale: 1.0,
  equipmentStrength: 0.6,
  showSweepTrail: true,
  showEquipmentColliders: true,
  weaponOffsetX: 0,
  weaponOffsetY: 0,
  weaponOffsetZ: 0.04,
  // 3. GLB Optimiser
  optimiserAsset: 'ornate_helm',
  simplificationMode: 'convex-hull',
  hullVertexBudget: 28,
  compoundBoxCount: 6,
  explodePreviewOffset: 0.0,
  // 4. GLB Inspector
  inspectorAsset: 'ornate_helm',
  densityPreset: 'steel',
  showComGizmo: true,
  showOpenEdges: true,
  showBoundsBox: true,
  // 5. Asset Arranger (Real cannon-es gravity & rigid-body solver)
  arrangerPreset: 'pyramid',
  arrangerGravity: 9.81,
  arrangerRestitution: 0.28,
  arrangerFriction: 0.62,
  arrangerSolverIters: 18,
  arrangerDropHeight: 2.8,
  arrangerMassScale: 1.0,
  showContactNormals: true,
  // 6. Animation Optimiser (Spring Bones)
  secondaryMode: 'springs',
  secondaryAnim: 'run',
  springStiffness: 7.5,
  springDamping: 2.5,
  springWind: 1.0,
  springBodyCollision: true,
  showSpringRig: true,
  // 7. Retopology
  retopoAsset: 'treasure_chest',
  retopoTargetTris: 144,
  retopoSkinOffset: 0.015,
  retopoEnforceConvex: false,
  retopoSplitOffset: 0.0,
  engineExportFormat: 'unreal-ucx',
};

const INITIAL_TELEMETRY: LiveTelemetry = {
  diagnostics: null,
  weaponCollision: {
    isColliding: false,
    shieldBlocking: false,
    activeZone: 'Clear',
    tipSpeedMs: 0,
    peakImpulseNs: 0,
    penetrationMm: 0,
    hitCount: 0,
  },
  optimiser: {
    sourceTriangles: 0,
    colliderTriangles: 0,
    primitiveCount: 1,
    reductionPct: 0,
    volumeRatioPct: 100,
  },
  arranger: {
    bodyCount: 0,
    sleepingCount: 0,
    activeContacts: 0,
    maxStackHeightM: 0,
    peakImpactSpeedMs: 0,
    totalKineticEnergyJ: 0,
    penetrationAlert: false,
  },
  springBake: {
    chainBones: 10,
    activeCollisions: 0,
    maxTipVelocityMs: 0,
    bakedFrames: 0,
    prunedKeyframes: 0,
    compressionPct: 0,
  },
  retopo: {
    sourceTriangles: 0,
    generatedTriangles: 0,
    generatedVertices: 0,
    exportPrefix: 'UCX_',
    reductionPct: 0,
  },
  customGlbName: null,
  customCharacterName: null,
  characterBoneCount: 12,
  characterAnimNames: [],
  activeCharacterAnimIndex: 0,
  rigFit: null,
  characterThumbnail: null,
  animThumbnails: {},
  selectedBone: null,
};

export default function App() {
  const [config, setConfig] = useState<WorkbenchConfig>(INITIAL_CONFIG);
  const [telemetry, setTelemetry] = useState<LiveTelemetry>(INITIAL_TELEMETRY);
  const [draggingFile, setDraggingFile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const commandsRef = useRef<ViewportCommands | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeToolRef = useRef<ToolId>(INITIAL_CONFIG.activeTool);
  activeToolRef.current = config.activeTool;

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const handlePatchConfig = useCallback((patch: Partial<WorkbenchConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectTool = useCallback((tool: ToolId) => {
    setConfig((prev) => ({ ...prev, activeTool: tool }));
  }, []);

  const handleBoneSelected = useCallback((boneId: string | null) => {
    setConfig((prev) => ({ ...prev, selectedBoneId: boneId }));
  }, []);

  const handleAutoMapElements = useCallback(() => {
    const res = commandsRef.current?.autoMapAllElements();
    if (!res) return;
    setConfig((prev) => ({
      ...prev,
      boneOverrides: {},
      colliderInflation: 1.0,
      showBoneColliders: true,
      weaponOffsetX: res.weaponOffset.x,
      weaponOffsetY: res.weaponOffset.y,
      weaponOffsetZ: res.weaponOffset.z,
    }));
    showNotice(
      `Mapped ${res.mappedSlots}/${res.totalSlots} collision boxes & elements (${res.coveragePct.toFixed(1)}% mesh fit)`
    );
  }, [showNotice]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!/\.(glb|gltf)$/i.test(file.name)) {
        showNotice('Simple Physics opens GLB and glTF. Use Convert Files for FBX, OBJ or STL.');
        return;
      }
      let currentTool = activeToolRef.current;
      // A model without a skeleton can't be a ragdoll: open it where its collider is made
      const onCharacterStep =
        currentTool === 'character-factory' ||
        currentTool === 'equipment-animator' ||
        currentTool === 'animation-optimiser';
      const noRig = onCharacterStep && glbIsRigged(new Uint8Array(await file.arrayBuffer())) === false;
      if (noRig) {
        currentTool = 'glb-optimiser';
        setConfig((prev) => ({ ...prev, activeTool: 'glb-optimiser' }));
      }
      const targetRole: ImportTargetRole =
        currentTool === 'character-factory' ||
        currentTool === 'equipment-animator' ||
        currentTool === 'animation-optimiser'
          ? 'character'
          : currentTool === 'asset-arranger'
            ? 'arranger'
            : 'prop';
      try {
        await commandsRef.current?.loadGlbFile(file, targetRole);
        setConfig((prev) => ({
          ...prev,
          optimiserAsset: 'custom_glb',
          inspectorAsset: 'custom_glb',
          retopoAsset: 'custom_glb',
          ...(targetRole === 'character'
            ? { ragdollActive: false, simPlaying: true, boneOverrides: {}, showBoneColliders: true }
            : {}),
          ...(targetRole === 'arranger' ? { simPlaying: true } : {}),
        }));
        showNotice(noRig ? `${file.name} has no skeleton, so it opened in Optimiser` : `Loaded ${file.name}`);
      } catch {
        showNotice(
          /\.gltf$/i.test(file.name)
            ? `${file.name} needs its .bin and texture files. Convert it to GLB first.`
            : `Could not open ${file.name}.`
        );
      }
    },
    [showNotice]
  );

  const handleExportGlb = useCallback(async () => {
    if (!commandsRef.current) return;
    setExporting(true);
    try {
      const { fileName, bytes } = await commandsRef.current.exportActiveGlb();
      showNotice(`Exported ${fileName}`);
      // Lets the page hand this file to the next tool
      window.parent?.postMessage(
        {
          type: 'assetbench:chain-offer',
          fileName,
          glbBytes: bytes,
          isRigged: glbIsRigged(new Uint8Array(bytes)) ?? false,
        },
        '*'
      );
    } catch (err) {
      console.error('[simple-physics] export failed', err);
      showNotice('GLB export failed.');
    } finally {
      setExporting(false);
    }
  }, [showNotice]);

  // 1-Click Handoff intake from AI Game-Ready Optimiser / Next Tool Workspace Card
  useEffect(() => {
    const VALID_ENGINES = new Set<EngineExportFormat>([
      'unreal-ucx',
      'unity-collider',
      'godot-colonly',
      'gltf-khr',
    ]);
    const ENGINE_LABELS: Record<EngineExportFormat, string> = {
      'unreal-ucx': 'Unreal (UCX_)',
      'unity-collider': 'Unity',
      'godot-colonly': 'Godot',
      'gltf-khr': 'glTF KHR',
    };

    const qEngine = new URLSearchParams(window.location.search).get('engine') as EngineExportFormat | null;
    if (qEngine && VALID_ENGINES.has(qEngine)) {
      setConfig((prev) => ({ ...prev, engineExportFormat: qEngine }));
    }

    const waitForCommands = async (maxMs = 6000): Promise<ViewportCommands | null> => {
      const start = Date.now();
      while (!commandsRef.current && Date.now() - start < maxMs) {
        await new Promise((r) => window.setTimeout(r, 60));
      }
      return commandsRef.current;
    };

    const onMessage = async (e: MessageEvent) => {
      if (!e.data || e.data.type !== 'assetbench:load-physics-handoff') return;
      const { fileName, glbBytes, isRigged, engines, autoFitPhysics } = e.data as {
        fileName?: string;
        glbBytes?: ArrayBuffer | Uint8Array;
        isRigged?: boolean;
        engines?: string[];
        autoFitPhysics?: boolean;
      };
      if (!glbBytes) return;

      const cmds = await waitForCommands();
      if (!cmds) return;

      const validList = (Array.isArray(engines) ? engines : []).filter((x): x is EngineExportFormat =>
        VALID_ENGINES.has(x as EngineExportFormat)
      );
      const primaryEngine: EngineExportFormat = validList[0] || 'unreal-ucx';
      const bytes = new Uint8Array(glbBytes);
      const rigged = glbIsRigged(bytes) ?? Boolean(isRigged);
      const targetTool: ToolId = rigged ? 'character-factory' : 'glb-optimiser';
      const targetRole: ImportTargetRole = rigged ? 'character' : 'prop';
      const safeName = (fileName || 'optimised-model.glb').replace(/\.[^/.]+$/, '') + '.glb';
      const file = new File([bytes], safeName, { type: 'model/gltf-binary' });

      setConfig((prev) => ({
        ...prev,
        activeTool: targetTool,
        engineExportFormat: primaryEngine,
        showColliders: true,
        cleanView: false,
        showBoneColliders: true,
        optimiserAsset: 'custom_glb',
        inspectorAsset: 'custom_glb',
        retopoAsset: 'custom_glb',
      }));

      try {
        await cmds.loadGlbFile(file, targetRole);
        let fitMsg = '';
        if (autoFitPhysics && targetRole === 'character') {
          await new Promise((r) => window.setTimeout(r, 120));
          const res = cmds.autoMapAllElements();
          if (res) {
            setConfig((prev) => ({
              ...prev,
              activeTool: 'character-factory',
              engineExportFormat: primaryEngine,
              boneOverrides: {},
              colliderInflation: 1.0,
              showColliders: true,
              cleanView: false,
              showBoneColliders: true,
              ragdollActive: false,
              simPlaying: true,
              weaponOffsetX: res.weaponOffset.x,
              weaponOffsetY: res.weaponOffset.y,
              weaponOffsetZ: res.weaponOffset.z,
            }));
            fitMsg = ` · Auto-mapped ${res.mappedSlots}/${res.totalSlots} colliders`;
          }
        }
        const others = validList.slice(1).map((id) => ENGINE_LABELS[id]);
        showNotice(
          `Loaded ${safeName} · ${ENGINE_LABELS[primaryEngine]}${fitMsg}${others.length ? ` · then switch engine for ${others.join(', ')}` : ''}`
        );
      } catch {
        showNotice(`Could not auto-load ${safeName} into Simple Physics.`);
      }
    };

    window.addEventListener('message', onMessage);
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'assetbench:physics-ready' }, '*');
      } catch {
        // ignore
      }
    }
    return () => window.removeEventListener('message', onMessage);
  }, [showNotice]);

  const handleCameraPreset = (preset: CameraPreset) => {
    handlePatchConfig({ cameraPreset: preset });
    commandsRef.current?.setCameraPreset(preset);
  };

  return (
    <div
      className="w-screen h-screen flex flex-col overflow-hidden bg-[#0b0e15] text-[#e6edf3] select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleUploadFile(file);
      }}
    >
      {/* Hidden local GLB file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadFile(f);
          e.target.value = '';
        }}
      />

      {/* AssetBench Studio Top Header */}
      <header className="h-12 shrink-0 px-4 bg-[#0f131d] border-b border-[#1e2638] flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-7 h-7 rounded bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Box className="w-4 h-4" />
            </span>
            <span className="hidden sm:inline text-sm font-extrabold tracking-wide whitespace-nowrap">
              <span className="text-white">ASSET</span>{' '}
              <span className="text-rose-500">BENCH</span>
            </span>
          </div>
          <span className="h-5 w-px bg-[#253047] shrink-0" aria-hidden="true" />
          <div className="hidden sm:flex flex-col leading-tight min-w-0">
            <span className="text-xs font-bold tracking-wide text-slate-100 truncate">
              SIMPLE PHYSICS
            </span>
            <span className="text-[10px] font-medium tracking-wider text-amber-400/90 truncate">
              ASSETBENCH.CO.UK · RIG · COLLIDE · SIMULATE · EXPORT
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {notice && (
            <span
              role="status"
              className="fixed lg:static bottom-3 inset-x-3 z-50 lg:z-auto px-3 py-2 lg:p-0 bg-[#111622] lg:bg-transparent border lg:border-0 border-amber-500/50 text-xs text-amber-300 font-medium lg:whitespace-nowrap"
            >
              {notice}
            </span>
          )}
          <select
            aria-label="Game engine for the exported colliders"
            title="Names the colliders the way this engine's importer expects"
            value={config.engineExportFormat}
            onChange={(e) => handlePatchConfig({ engineExportFormat: e.target.value as EngineExportFormat })}
            className="h-[30px] px-2 text-xs font-semibold bg-[#161d2c] border border-[#242f47] rounded text-slate-100 cursor-pointer"
          >
            {ENGINE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportGlb}
            disabled={exporting}
            className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-[#0b0e15] text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            {exporting ? 'Exporting...' : 'Export GLB'}
          </button>
        </div>
      </header>

      {/* AssetBench 7-Tool Physics Pipeline Strip — all 7 steps always visible and clickable */}
      <nav
        aria-label="AssetBench physics pipeline"
        className="min-h-10 shrink-0 px-3 py-1.5 bg-[#0c1019] border-b border-[#1e2638] flex flex-wrap items-center justify-center gap-1.5"
      >
        {ASSETBENCH_TOOLS.map((tool, idx) => {
          const isActive = config.activeTool === tool.id;
          return (
            <div key={tool.id} className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                title={`${tool.stepNum}. ${tool.name} — ${tool.physicsFeature}`}
                onClick={() => handleSelectTool(tool.id)}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#1a2236] border-amber-500 text-amber-300'
                    : 'bg-[#121724] border-[#212b40] text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded text-[10px] font-bold flex items-center justify-center ${
                    isActive
                      ? 'bg-amber-500 text-[#0b0e15]'
                      : 'bg-[#212b40] text-slate-300'
                  }`}
                >
                  {tool.stepNum}
                </span>
                <span>{tool.shortName}</span>
                {!isActive && <Check className="w-3 h-3 text-emerald-500/75" />}
              </button>
              {idx < ASSETBENCH_TOOLS.length - 1 && (
                <span className="text-slate-600 text-[10px]" aria-hidden="true">
                  →
                </span>
              )}
            </div>
          );
        })}
      </nav>

      {/* 3-Column Studio Body (Left Assets/Tools · Center 3D Viewport · Right Precision Inspector) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <StudioSidebarLeft
          config={config}
          telemetry={telemetry}
          onPatchConfig={handlePatchConfig}
          commandsRef={commandsRef}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onAutoMapElements={handleAutoMapElements}
        />

        {/* Center 3D Studio Viewport */}
        <main className="order-first lg:order-none h-[420px] lg:h-auto shrink-0 lg:shrink lg:flex-1 min-w-0 relative bg-[#0b0e15] overflow-hidden">
          <ViewportCanvas
            config={config}
            onTelemetry={setTelemetry}
            onBoneSelected={handleBoneSelected}
            commandsRef={commandsRef}
          />

          {/* Top Floating Viewport Toolbar (Matches screenshot Select / Rig / Wire / Grid bar) */}
          <div className="absolute top-2 lg:top-3 inset-x-2 lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 z-20 flex items-center gap-1 p-1 overflow-x-auto rounded-md bg-[#111622]/95 border border-[#253047] shadow-lg">
            <button
              type="button"
              aria-pressed={config.cleanView}
              onClick={() => handlePatchConfig({ cleanView: !config.cleanView })}
              title="Hide every rig, collider and strap overlay and just watch the animation"
              className={`px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                config.cleanView
                  ? 'bg-amber-500 text-[#0b0e15] font-bold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              Clean view
            </button>
            {config.activeTool === 'character-factory' && (
              <button
                type="button"
                onClick={handleAutoMapElements}
                title="Auto-map all collision boxes, ragdoll bodies, and equipment sockets to character geometry"
                className="px-2.5 py-1 text-[11px] font-bold rounded bg-amber-500 hover:bg-amber-400 text-[#0b0e15] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Crosshair className="w-3 h-3" />
                Map Boxes
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePatchConfig({ showColliders: config.cleanView || !config.showColliders, cleanView: false })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                config.showColliders
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3 h-3" />
              Colliders
            </button>
            <button
              type="button"
              onClick={() => handlePatchConfig({ xrayColliders: config.cleanView || !config.xrayColliders, cleanView: false })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                config.xrayColliders
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" />
              X-Ray
            </button>
            {(config.activeTool === 'character-factory' ||
              config.activeTool === 'equipment-animator' ||
              config.activeTool === 'animation-optimiser') && (
              <button
                type="button"
                onClick={() => handlePatchConfig({ showSkeleton: config.cleanView || !config.showSkeleton, cleanView: false })}
                className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer ${
                  config.showSkeleton
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Rig Bones
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePatchConfig({ showWireframe: !config.showWireframe })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer ${
                config.showWireframe
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Wireframe
            </button>
            <button
              type="button"
              onClick={() => handlePatchConfig({ snapToFloor: !config.snapToFloor })}
              title="Snap character mesh surface flush onto y = 0 floor"
              className={`px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                config.snapToFloor
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownToLine className="w-3 h-3" />
              Snap Floor
            </button>
            <button
              type="button"
              onClick={() => handlePatchConfig({ showGrid: !config.showGrid })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                config.showGrid
                  ? 'bg-[#1f293f] text-slate-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Grid3X3 className="w-3 h-3" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => handleCameraPreset('hero')}
              title="Reset camera view"
              className="px-2 py-1 text-[11px] font-medium rounded text-slate-300 hover:text-white hover:bg-[#1f293f] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset View
            </button>
          </div>

          {/* Bottom Floating Viewport Camera Preset Bar (Matches screenshot ASSETBENCH | 3/4 Hero | Back | Gear) */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-full flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#111622]/95 border border-[#253047] shadow-lg">
            <span className="hidden sm:inline text-[11px] font-bold tracking-wide text-slate-200 whitespace-nowrap">
              ASSETBENCH
            </span>
            <span className="text-[11px] text-slate-400 hidden lg:inline whitespace-nowrap">
              {config.activeTool === 'asset-arranger'
                ? 'Click any prop to knock it'
                : config.activeTool === 'character-factory'
                  ? 'Click hitbox to inspect bone'
                  : 'Drag to orbit · Scroll to zoom'}
            </span>
            <span className="h-3.5 w-px bg-[#28344d]" aria-hidden="true" />
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'hero', label: '3/4 Hero' },
                  { id: 'front', label: 'Front' },
                  { id: 'side', label: 'Side' },
                  { id: 'back', label: 'Back' },
                  { id: 'top', label: 'Top' },
                ] as { id: CameraPreset; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleCameraPreset(cam.id)}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded whitespace-nowrap cursor-pointer transition-colors ${
                    config.cameraPreset === cam.id
                      ? 'bg-amber-500 text-[#0b0e15]'
                      : 'text-slate-300 hover:text-white hover:bg-[#1f293f]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        </main>

        <StudioInspectorRight
          config={config}
          telemetry={telemetry}
          onPatchConfig={handlePatchConfig}
          commandsRef={commandsRef}
          onAutoMapElements={handleAutoMapElements}
        />
      </div>

      {/* Bottom Simulation Controls, Presets & Export Bar */}
      <StudioBottomBar
        config={config}
        telemetry={telemetry}
        onPatchConfig={handlePatchConfig}
        commandsRef={commandsRef}
        onExportGlb={handleExportGlb}
        exporting={exporting}
      />

      {/* Drag-and-Drop GLB Overlay */}
      {draggingFile && (
        <div className="fixed inset-0 z-50 bg-[#0b0e15]/90 border-2 border-dashed border-amber-500 flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <p className="text-lg font-bold text-white">Drop GLB or glTF Model</p>
            <p className="mt-1 text-xs text-slate-300">
              Loads locally into AssetBench Simple Physics
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
