import { useRef } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  Grid3X3,
  Layers,
  Mail,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scissors,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { getFittingRadii } from '../three/meshSplitter';
import type {
  CutGizmoMode,
  CutterShape,
  ExportFormat,
  FittingStyle,
  GizmoTarget,
  ImportUnit,
  LightingPreset,
  ModelStats,
  PushFitFitting,
  SampleModelId,
  SplitPart,
  SplitterTab,
  ToleranceMode,
} from '../types/splitter';

interface BottomDockProps {
  activeTab: SplitterTab;
  collapsed: boolean;
  onToggleCollapse: () => void;

  // Model tab
  modelStats: ModelStats;
  selectedSample: SampleModelId | null;
  importUnit: ImportUnit;
  canChangeUnit: boolean;
  onChangeImportUnit: (unit: ImportUnit) => void;
  onSelectSample: (id: SampleModelId) => void;
  onUploadModelFile: (file: File) => void;
  parts: SplitPart[];
  selectedPartId: string | null;
  onSelectPart: (id: string) => void;
  onTogglePartVisibility: (id: string) => void;
  canUndo: boolean;
  onUndoSplit: () => void;
  onResetModel: () => void;
  onClearModel: () => void;
  onRemovePart: (id: string) => void;
  onCenterSelectedPart: () => void;
  onMakeSolidSelectedPart: () => void;
  gizmoTarget: GizmoTarget;
  onChangeGizmoTarget: (target: GizmoTarget) => void;

  // Cut Plane tab
  showCutPlane: boolean;
  onToggleShowCutPlane: () => void;
  cutPlanePoint: [number, number, number];
  cutPlaneNormal: [number, number, number];
  cutPlaneSizeMm: number;
  onChangeCutPlaneSizeMm: (val: number) => void;
  cutterShape: CutterShape;
  onChangeCutterShape: (shape: CutterShape) => void;
  boundedCut: boolean;
  onToggleBoundedCut: () => void;
  cutAllParts: boolean;
  onToggleCutAllParts: () => void;
  cutGizmoMode: CutGizmoMode;
  onChangeCutGizmoMode: (mode: CutGizmoMode) => void;
  onPresetCutAxis: (axis: 'y' | 'x' | 'z') => void;
  onChangeCutOffset: (val: number) => void;
  previewIslandCount: number;
  previewFittingCount: number;
  canSplitNow: boolean;
  onSplitNow: () => void;
  onStartAnotherCut: () => void;
  explodeMm: number;
  onChangeExplodeMm: (val: number) => void;

  // Push-Fits tab
  shrinkageMm: number;
  onChangeShrinkageMm: (val: number) => void;
  toleranceMode: ToleranceMode;
  onChangeToleranceMode: (mode: ToleranceMode) => void;
  fittingStyle: FittingStyle;
  onChangeFittingStyle: (style: FittingStyle) => void;
  fittingDiameterMm: number;
  onChangeFittingDiameterMm: (val: number) => void;
  fittingDepthMm: number;
  onChangeFittingDepthMm: (val: number) => void;
  autoCountPerIsland: number;
  onChangeAutoCountPerIsland: (count: number) => void;
  activeFittings: PushFitFitting[];
  selectedFittingId: string | null;
  onSelectFitting: (id: string) => void;
  clickToAddFitting: boolean;
  onToggleClickToAddFitting: () => void;
  onReAutoPlaceFittings: () => void;
  onFlipSelectedFitting: () => void;
  onFlipAllActiveFittings: () => void;
  onDeleteFitting: (id: string) => void;

  // Inspect tab
  wireframe: boolean;
  onToggleWireframe: () => void;
  xrayMode: boolean;
  onToggleXray: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  autoRotate: boolean;
  onToggleAutoRotate: () => void;
  exposure: number;
  onChangeExposure: (val: number) => void;
  lightingPreset: LightingPreset;
  onChangeLightingPreset: (preset: LightingPreset) => void;
  onReframeCamera: () => void;

  // Export tab
  exportFormat: ExportFormat;
  onChangeExportFormat: (fmt: ExportFormat) => void;
  onExportSinglePart: (partId: string) => void;
  onExportAllZip: () => void;
  onOpenEmailModal: () => void;
}

const SAMPLE_CARDS: { id: SampleModelId; label: string; desc: string }[] = [
  { id: 'guardian', label: 'Runestone Guardian', desc: '145 mm 3D character' },
  { id: 'helmet', label: 'Knight Helm', desc: '116 mm armored bust' },
  { id: 'bracket', label: 'Flanged Bracket', desc: '140 mm mechanical truss' },
  { id: 'obelisk', label: 'Hex Obelisk', desc: '148 mm faceted spire' },
];

const FITTING_STYLES: { id: FittingStyle; label: string }[] = [
  { id: 'ribbed', label: 'Ribbed Push-Fit' },
  { id: 'cylinder', label: 'Smooth Dowel' },
  { id: 'hex', label: 'Hex Keyed' },
  { id: 'd-pin', label: 'D-Pin' },
  { id: 'square', label: 'Square Tenon' },
  { id: 'dovetail', label: 'Dovetail Key' },
  { id: 'cross', label: 'Cross Pin' },
  { id: 'magnet', label: 'Magnet Recess' },
  { id: 'snap-tab', label: 'Snap-Fit Taper' },
];

const CUTTER_SHAPES: { id: CutterShape; label: string }[] = [
  { id: 'plane', label: 'Plane' },
  { id: 'circle', label: 'Circle' },
  { id: 'hex', label: 'Hex' },
  { id: 'blade', label: 'Blade' },
  { id: 'oval', label: 'Oval' },
];

const TOLERANCE_MODES: { id: ToleranceMode; label: string; hint: string }[] = [
  { id: 'expand-socket', label: 'Expand Socket', hint: 'Peg exact, socket +2×shrinkage' },
  { id: 'shrink-peg', label: 'Shrink Peg', hint: 'Socket exact, peg −2×shrinkage' },
  { id: 'split-both', label: 'Split Both', hint: 'Peg −1×, socket +1× shrinkage' },
];

export function BottomDock(props: BottomDockProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { activeTab, collapsed, onToggleCollapse } = props;

  // Compute live diameters for display in Push-Fits tab
  const selectedFitting =
    props.activeFittings.find((f) => f.id === props.selectedFittingId) ??
    props.activeFittings[0] ??
    null;

  const previewSampleFitting: PushFitFitting = selectedFitting ?? {
    id: 'preview',
    islandId: 'island-0',
    u: 0,
    v: 0,
    diameterMm: props.fittingDiameterMm,
    depthMm: props.fittingDepthMm,
    shrinkageMm: props.shrinkageMm,
    style: props.fittingStyle,
    toleranceMode: props.toleranceMode,
    maleOnPosSide: true,
  };
  const { pegRadius, socketRadius } = getFittingRadii(previewSampleFitting);
  const pegDia = (pegRadius * 2).toFixed(2);
  const socketDia = (socketRadius * 2).toFixed(2);

  // Determine active cut plane axis offset for numeric scrubber
  const absX = Math.abs(props.cutPlaneNormal[0]);
  const absY = Math.abs(props.cutPlaneNormal[1]);
  const absZ = Math.abs(props.cutPlaneNormal[2]);
  const primaryAxisIndex = absY >= absX && absY >= absZ ? 1 : absX >= absZ ? 0 : 2;
  const axisLabel = primaryAxisIndex === 1 ? 'Y Height' : primaryAxisIndex === 0 ? 'X Offset' : 'Z Offset';
  const currentAxisOffset = props.cutPlanePoint[primaryAxisIndex];

  return (
    <section
      aria-label="Workspace controls"
      className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(960px,95vw)] rounded-xl border border-[#1f283d] bg-[#111622]/95 shadow-2xl"
    >
      {/* Dock Header Bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#1c2334] bg-[#0c1019]/80">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-display font-semibold text-[#f1f5f9] uppercase tracking-wider text-[11px]">
            {activeTab === 'model' && 'Model & Parts'}
            {activeTab === 'cut' && 'Cut Plane & Split'}
            {activeTab === 'fittings' && 'Push-Fit Fittings & Shrinkage'}
            {activeTab === 'inspect' && 'Viewport & Inspection'}
            {activeTab === 'export' && 'Export & Delivery'}
          </span>
          <span className="hidden sm:inline text-[#64748b]">·</span>
          <span className="hidden sm:inline font-mono-tabular text-[#94a3b8]">
            Peg Ø {pegDia} mm / Socket Ø {socketDia} mm ({props.shrinkageMm.toFixed(2)} mm shrinkage)
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs text-[#94a3b8] hover:bg-[#151b29] hover:text-[#f1f5f9] cursor-pointer"
        >
          {collapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls (H)</span>
            </>
          )}
        </button>
      </div>

      {/* Collapsible Tab Body */}
      {!collapsed && (
        <div className="p-4">
          {/* TAB 1: MODEL */}
          {activeTab === 'model' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Upload + Units */}
              <div className="md:col-span-5 space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".glb,.gltf,.stl,.obj"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) props.onUploadModelFile(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload .GLB / .STL / .OBJ</span>
                  </button>

                  <div className="flex items-center gap-1 rounded-md border border-[#1f283d] bg-[#0c1019] p-1">
                    {(['mm', 'cm', 'm', 'in'] as ImportUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        disabled={!props.canChangeUnit}
                        onClick={() => props.onChangeImportUnit(u)}
                        title={
                          props.canChangeUnit
                            ? `Interpret file coordinates as ${u}`
                            : 'Reset splits to change import units'
                        }
                        className={`px-2 py-1 text-[11px] font-mono-tabular rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          props.importUnit === u
                            ? 'bg-[#f59e0b] text-[#0b0e15] font-semibold'
                            : 'text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Built-in Samples */}
                <div className="grid grid-cols-2 gap-1.5">
                  {SAMPLE_CARDS.map((sample) => {
                    const active = props.selectedSample === sample.id;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => props.onSelectSample(sample.id)}
                        className={`rounded-md border p-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                            : 'border-[#1f283d] bg-[#151b29] text-[#f1f5f9] hover:border-[#334155]'
                        }`}
                      >
                        <div className="text-xs font-medium truncate">{sample.label}</div>
                        <div className="text-[10px] text-[#94a3b8] font-mono-tabular mt-0.5 truncate">
                          {sample.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Split Parts List */}
              <div className="md:col-span-7 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94a3b8]">
                    Active Parts ({props.parts.length}) — select any part to split further
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={props.parts.length === 0}
                      onClick={() =>
                        props.onChangeGizmoTarget(props.gizmoTarget === 'model' ? 'cut' : 'model')
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        props.gizmoTarget === 'model'
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      <Move className="h-3 w-3" />
                      <span>{props.gizmoTarget === 'model' ? 'Moving Model' : 'Move Model'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={props.parts.length === 0}
                      onClick={props.onMakeSolidSelectedPart}
                      title="Seal open holes so hollow GLB/OBJ meshes become watertight & solid without altering original geometry"
                      className="inline-flex items-center gap-1 rounded border border-emerald-400/50 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Layers className="h-3 w-3" />
                      <span>Make Solid</span>
                    </button>
                    <button
                      type="button"
                      disabled={props.parts.length === 0}
                      onClick={props.onCenterSelectedPart}
                      title="Center on bed and drop bottom to Y = 0"
                      className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#151b29] px-2.5 py-1 text-[11px] text-[#94a3b8] hover:text-[#f1f5f9] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>Drop to Bed</span>
                    </button>
                    <button
                      type="button"
                      disabled={!props.canUndo}
                      onClick={props.onUndoSplit}
                      className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#151b29] px-2.5 py-1 text-[11px] text-[#94a3b8] hover:text-[#f1f5f9] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Undo2 className="h-3 w-3" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={props.parts.length <= 1}
                      onClick={props.onResetModel}
                      className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#151b29] px-2.5 py-1 text-[11px] text-[#94a3b8] hover:text-[#f1f5f9] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      disabled={props.parts.length === 0}
                      onClick={props.onClearModel}
                      title="Remove current model from the print bed"
                      className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Remove Model</span>
                    </button>
                  </div>
                </div>

                <div className="max-h-28 overflow-y-auto studio-scroll space-y-1.5 pr-1">
                  {props.parts.length === 0 && (
                    <div className="rounded-md border border-dashed border-[#222c42] bg-[#0c1019] px-3 py-4 text-center text-xs text-[#94a3b8]">
                      Print bed empty — upload a .GLB, .STL or .OBJ model or pick a sample on the left.
                    </div>
                  )}
                  {props.parts.map((part) => {
                    const isSel = part.id === props.selectedPartId;
                    return (
                      <div
                        key={part.id}
                        className={`flex items-center justify-between gap-3 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                          isSel
                            ? 'border-amber-500/70 bg-amber-500/10'
                            : 'border-[#1f283d] bg-[#151b29]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => props.onSelectPart(part.id)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            className="h-3 w-3 rounded-sm shrink-0 border border-white/20"
                            style={{ backgroundColor: part.colorHex }}
                          />
                          <span className="font-medium text-slate-100 truncate">
                            {part.name}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                            {part.dimensionsMm[0]}×{part.dimensionsMm[1]}×{part.dimensionsMm[2]} mm
                          </span>
                          <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-500 shrink-0">
                            {part.triangleCount.toLocaleString()} tris
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => props.onTogglePartVisibility(part.id)}
                          aria-label={part.visible ? `Hide ${part.name}` : `Show ${part.name}`}
                          className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          {part.visible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-600" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => props.onRemovePart(part.id)}
                          aria-label={`Remove ${part.name}`}
                          title={`Remove ${part.name}`}
                          className="rounded p-1 text-slate-500 hover:bg-red-500/15 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CUT PLANE */}
          {activeTab === 'cut' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Presets & Gizmo */}
              <div className="md:col-span-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">Plane Axis</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'y', label: 'Horizontal Y' },
                        { id: 'x', label: 'Sagittal X' },
                        { id: 'z', label: 'Coronal Z' },
                      ] as const
                    ).map((ax) => (
                      <button
                        key={ax.id}
                        type="button"
                        onClick={() => props.onPresetCutAxis(ax.id)}
                        className="rounded border border-[#222c42] bg-[#151b29] px-2.5 py-1 text-[11px] text-[#f1f5f9] hover:border-amber-500/60 hover:text-amber-300 cursor-pointer"
                      >
                        {ax.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#94a3b8]">3D Gizmo</span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        props.onChangeGizmoTarget(props.gizmoTarget === 'model' ? 'cut' : 'model')
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] cursor-pointer ${
                        props.gizmoTarget === 'model'
                          ? 'border-amber-500 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      <span>{props.gizmoTarget === 'model' ? 'Target: Model' : 'Target: Cutter'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onChangeCutGizmoMode('translate')}
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] cursor-pointer ${
                        props.cutGizmoMode === 'translate'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      <Move className="h-3 w-3" />
                      <span>Move (W)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onChangeCutGizmoMode('rotate')}
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] cursor-pointer ${
                        props.cutGizmoMode === 'rotate'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>Rotate (E)</span>
                    </button>
                    <button
                      type="button"
                      onClick={props.onToggleShowCutPlane}
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] cursor-pointer ${
                        props.showCutPlane
                          ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                          : 'border-[#222c42] bg-[#151b29] text-[#64748b]'
                      }`}
                    >
                      <span>{props.showCutPlane ? 'Plane On' : 'Plane Off'}</span>
                    </button>
                  </div>
                </div>

                {/* Cutter Shape & Bounded Cut */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#94a3b8]">Cutter Shape</span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {CUTTER_SHAPES.map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => props.onChangeCutterShape(cs.id)}
                        className={`rounded border px-2 py-1 text-[11px] cursor-pointer ${
                          props.cutterShape === cs.id
                            ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-medium'
                            : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {cs.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-[#94a3b8]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={props.cutAllParts}
                      onChange={props.onToggleCutAllParts}
                      className="accent-emerald-400 h-3.5 w-3.5"
                    />
                    <span>Cut all visible parts</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={props.boundedCut}
                      onChange={props.onToggleBoundedCut}
                      className="accent-emerald-400 h-3.5 w-3.5"
                    />
                    <span>Limit to shape</span>
                  </label>
                </div>
              </div>

              {/* Offset Scrubber, Plane Size & Exploded View */}
              <div className="md:col-span-4 space-y-2.5">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{axisLabel}</span>
                    <span className="font-mono-tabular text-amber-300">
                      {currentAxisOffset.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-140}
                    max={180}
                    step={0.5}
                    value={currentAxisOffset}
                    onChange={(e) => props.onChangeCutOffset(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Cutter Size</span>
                    <span className="font-mono-tabular text-amber-300">
                      {props.cutPlaneSizeMm.toFixed(0)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={400}
                    step={5}
                    value={props.cutPlaneSizeMm}
                    onChange={(e) => props.onChangeCutPlaneSizeMm(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Exploded View Separation</span>
                    <span className="font-mono-tabular text-slate-200">
                      {props.explodeMm.toFixed(0)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={props.explodeMm}
                    onChange={(e) => props.onChangeExplodeMm(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </label>
              </div>

              {/* Live Intersection Readout & Split CTA */}
              <div className="md:col-span-3 flex flex-col justify-between gap-2.5 rounded-lg border border-[#1f283d] bg-[#0c1019] p-3">
                <div className="space-y-0.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Cut Islands</span>
                    <span className="font-mono-tabular text-[#f1f5f9]">
                      {props.previewIslandCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Auto Push-Fits</span>
                    <span className="font-mono-tabular text-[#34d399]">
                      {props.previewFittingCount} pegs/sockets
                    </span>
                  </div>
                </div>

                {props.showCutPlane ? (
                  <button
                    type="button"
                    disabled={!props.canSplitNow}
                    onClick={props.onSplitNow}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#f59e0b] px-3.5 py-2 text-xs font-semibold text-[#0b0e15] hover:bg-[#fbbf24] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    <span>Split Model (Enter)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={props.parts.length === 0}
                    onClick={props.onStartAnotherCut}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#f59e0b] px-3.5 py-2 text-xs font-semibold text-[#0b0e15] hover:bg-[#fbbf24] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ Another Cut ({props.parts.length} parts)</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PUSH-FITS & SHRINKAGE */}
          {activeTab === 'fittings' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Column 1: Shrinkage Compensation (0.25mm default) & Tolerance Mode */}
              <div className="md:col-span-4 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">
                      Print Shrinkage Allowance
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={props.shrinkageMm}
                        onChange={(e) =>
                          props.onChangeShrinkageMm(
                            Math.max(0, Math.min(1.5, Number(e.target.value) || 0)),
                          )
                        }
                        className="w-16 rounded border border-[#222c42] bg-[#151b29] px-2 py-0.5 text-right text-xs font-mono-tabular text-amber-300 focus:border-amber-500 focus:outline-none"
                      />
                      <span className="text-[11px] text-[#94a3b8] font-mono-tabular">mm</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={props.shrinkageMm}
                    onChange={(e) => props.onChangeShrinkageMm(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {[0.15, 0.25, 0.4].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => props.onChangeShrinkageMm(preset)}
                        className={`rounded border px-2 py-0.5 text-[11px] font-mono-tabular cursor-pointer ${
                          Math.abs(props.shrinkageMm - preset) < 0.005
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {preset.toFixed(2)} mm
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tolerance Mode */}
                <div className="space-y-1">
                  <span className="text-[11px] text-[#94a3b8]">Clearance Allocation</span>
                  <div className="grid grid-cols-3 gap-1">
                    {TOLERANCE_MODES.map((tm) => (
                      <button
                        key={tm.id}
                        type="button"
                        title={tm.hint}
                        onClick={() => props.onChangeToleranceMode(tm.id)}
                        className={`rounded border px-1.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
                          props.toleranceMode === tm.id
                            ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                            : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {tm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Column 2: Fitting Profile Style & Dimensions */}
              <div className="md:col-span-4 space-y-2.5">
                <div className="grid grid-cols-3 gap-1">
                  {FITTING_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => props.onChangeFittingStyle(st.id)}
                      className={`rounded border px-2 py-1.5 text-[10.5px] text-left truncate transition-colors cursor-pointer ${
                        props.fittingStyle === st.id
                          ? 'border-amber-500/70 bg-amber-500/15 text-amber-300 font-medium'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Peg Ø</span>
                      <span className="font-mono-tabular text-white">
                        {props.fittingDiameterMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={24}
                      step={0.5}
                      value={props.fittingDiameterMm}
                      onChange={(e) => props.onChangeFittingDiameterMm(Number(e.target.value))}
                      className="studio-range w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-400">Pin Depth</span>
                      <span className="font-mono-tabular text-white">
                        {props.fittingDepthMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={24}
                      step={0.5}
                      value={props.fittingDepthMm}
                      onChange={(e) => props.onChangeFittingDepthMm(Number(e.target.value))}
                      className="studio-range w-full"
                    />
                  </label>
                </div>

                <div className="rounded border border-[#1f283d] bg-[#0c1019] px-2.5 py-1.5 flex items-center justify-between text-[11px] font-mono-tabular">
                  <span className="text-[#34d399]">Peg Ø {pegDia} mm</span>
                  <span className="text-[#64748b]">→</span>
                  <span className="text-amber-300">Socket Ø {socketDia} mm</span>
                </div>
              </div>

              {/* Column 3: Auto-Place Count + Per-Face Editing */}
              <div className="md:col-span-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#94a3b8]">Auto-Place / Face</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => props.onChangeAutoCountPerIsland(n)}
                        className={`rounded border px-2 py-0.5 text-[11px] font-mono-tabular cursor-pointer ${
                          props.autoCountPerIsland === n
                            ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                            : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        {n}×
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={props.parts.length <= 1}
                      onClick={props.onReAutoPlaceFittings}
                      title="Re-generate automatic fittings on active cut face"
                      className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#151b29] px-2 py-0.5 text-[11px] text-[#f1f5f9] hover:border-amber-500/60 disabled:opacity-40 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Re-Auto</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={props.activeFittings.length === 0}
                    onClick={props.onToggleClickToAddFitting}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      props.clickToAddFitting
                        ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300'
                        : 'border-[#222c42] bg-[#151b29] text-[#f1f5f9] hover:border-[#334155]'
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>
                      {props.clickToAddFitting ? 'Click Cut Face...' : 'Click Face to Add'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!selectedFitting}
                    onClick={
                      selectedFitting ? props.onFlipSelectedFitting : props.onFlipAllActiveFittings
                    }
                    title="Swap Male Peg and Female Socket sides"
                    className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#151b29] px-2.5 py-1.5 text-[11px] text-[#f1f5f9] hover:border-amber-500/60 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>Flip M/F</span>
                  </button>
                </div>

                {/* Active Fittings List */}
                <div className="max-h-20 overflow-y-auto studio-scroll space-y-1 pr-0.5">
                  {props.activeFittings.length === 0 ? (
                    <div className="rounded border border-[#1f283d] bg-[#0c1019] px-2.5 py-2 text-[11px] text-[#94a3b8]">
                      Split the model in Cut Plane to customize generated pins & sockets.
                    </div>
                  ) : (
                    props.activeFittings.map((fit, idx) => {
                      const isSel = fit.id === props.selectedFittingId;
                      return (
                        <div
                          key={fit.id}
                          className={`flex items-center justify-between gap-2 rounded border px-2 py-1 text-[11px] ${
                            isSel
                              ? 'border-amber-500/70 bg-amber-500/15'
                              : 'border-[#1f283d] bg-[#151b29]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => props.onSelectFitting(fit.id)}
                            className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                          >
                            <span className="font-mono-tabular text-amber-300">#{idx + 1}</span>
                            <span className="text-[#f1f5f9] truncate">{fit.style}</span>
                            <span className="font-mono-tabular text-[#94a3b8]">
                              {fit.diameterMm.toFixed(1)}×{fit.depthMm.toFixed(0)} mm
                            </span>
                            <span className="text-[10px] text-[#34d399]">
                              {fit.maleOnPosSide ? 'M→Pos' : 'F→Pos'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => props.onDeleteFitting(fit.id)}
                            aria-label={`Delete fitting ${idx + 1}`}
                            className="rounded p-0.5 text-[#94a3b8] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: INSPECT */}
          {activeTab === 'inspect' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-4 space-y-2">
                <label className="block space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Exploded Assembly Distance</span>
                    <span className="font-mono-tabular text-amber-300">
                      {props.explodeMm.toFixed(0)} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={props.explodeMm}
                    onChange={(e) => props.onChangeExplodeMm(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Studio Exposure</span>
                    <span className="font-mono-tabular text-slate-200">
                      {props.exposure.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.05}
                    value={props.exposure}
                    onChange={(e) => props.onChangeExposure(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </label>
              </div>

              <div className="md:col-span-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={props.onToggleXray}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs cursor-pointer ${
                    props.xrayMode
                      ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                      : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>X-Ray Socket Check</span>
                </button>
                <button
                  type="button"
                  onClick={props.onToggleWireframe}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs cursor-pointer ${
                    props.wireframe
                      ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                      : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>Wireframe</span>
                </button>
                <button
                  type="button"
                  onClick={props.onToggleGrid}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs cursor-pointer ${
                    props.showGrid
                      ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                      : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  <span>Print Bed Grid</span>
                </button>
                <button
                  type="button"
                  onClick={props.onToggleAutoRotate}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs cursor-pointer ${
                    props.autoRotate
                      ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                      : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Turntable</span>
                </button>
                <button
                  type="button"
                  onClick={props.onReframeCamera}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#222c42] bg-[#151b29] px-3 py-2 text-xs text-[#f1f5f9] hover:border-amber-500/60 cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>Reframe</span>
                </button>
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-[#94a3b8]">
                  <Sun className="h-3.5 w-3.5" />
                  <span>Lighting Rig</span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {(
                    [
                      { id: 'studio', label: 'Neutral Studio' },
                      { id: 'warm-rim', label: 'Warm Rim' },
                      { id: 'technical', label: 'Technical CAD' },
                    ] as const
                  ).map((lt) => (
                    <button
                      key={lt.id}
                      type="button"
                      onClick={() => props.onChangeLightingPreset(lt.id)}
                      className={`rounded border px-2.5 py-1 text-left text-xs cursor-pointer ${
                        props.lightingPreset === lt.id
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-[#222c42] bg-[#151b29] text-[#94a3b8] hover:text-[#f1f5f9]'
                      }`}
                    >
                      {lt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: EXPORT */}
          {activeTab === 'export' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Format & Individual Part Downloads */}
              <div className="md:col-span-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94a3b8]">3D Print Export Format</span>
                  <div className="flex items-center gap-1 rounded-md border border-[#1f283d] bg-[#0c1019] p-1">
                    {(['stl', 'obj'] as ExportFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => props.onChangeExportFormat(fmt)}
                        className={`px-3 py-1 text-xs font-mono-tabular uppercase rounded cursor-pointer ${
                          props.exportFormat === fmt
                            ? 'bg-[#f59e0b] text-[#0b0e15] font-semibold'
                            : 'text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        .{fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-24 overflow-y-auto studio-scroll space-y-1 pr-1">
                  {props.parts.map((part) => (
                    <div
                      key={part.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#1f283d] bg-[#151b29] px-3 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: part.colorHex }}
                        />
                        <span className="text-[#f1f5f9] truncate">{part.name}</span>
                        <span className="font-mono-tabular text-[11px] text-[#94a3b8]">
                          {part.triangleCount.toLocaleString()} tris
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => props.onExportSinglePart(part.id)}
                        className="inline-flex items-center gap-1 rounded border border-[#222c42] bg-[#0c1019] px-2.5 py-1 text-[11px] text-[#f1f5f9] hover:border-amber-500/60 hover:text-amber-300 cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        <span>.{props.exportFormat.toUpperCase()}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bundle ZIP, App ZIP & Gmail Send */}
              <div className="md:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={props.onExportAllZip}
                  className="flex flex-col items-start justify-between rounded-lg bg-[#f59e0b] p-3 text-left text-[#0b0e15] hover:bg-[#fbbf24] transition-colors cursor-pointer"
                >
                  <Archive className="h-4 w-4 mb-2" />
                  <div>
                    <div className="text-xs font-semibold">Export Parts .zip</div>
                    <div className="text-[11px] text-[#0b0e15]/75 font-mono-tabular mt-0.5">
                      {props.parts.length} {props.exportFormat.toUpperCase()} + manifest
                    </div>
                  </div>
                </button>

                <a
                  href="/splitfit-app.zip"
                  download="splitfit-app.zip"
                  className="flex flex-col items-start justify-between rounded-lg border border-[#222c42] bg-[#151b29] p-3 text-left text-[#f1f5f9] hover:border-amber-500/60 transition-colors"
                >
                  <FileArchive className="h-4 w-4 mb-2 text-amber-400" />
                  <div>
                    <div className="text-xs font-semibold">Download App .zip</div>
                    <div className="text-[11px] text-[#94a3b8] font-mono-tabular mt-0.5">
                      splitfit-app.zip
                    </div>
                  </div>
                </a>

                <button
                  type="button"
                  onClick={props.onOpenEmailModal}
                  className="flex flex-col items-start justify-between rounded-lg border border-[#222c42] bg-[#151b29] p-3 text-left text-[#f1f5f9] hover:border-emerald-400/60 transition-colors cursor-pointer"
                >
                  <Mail className="h-4 w-4 mb-2 text-[#34d399]" />
                  <div>
                    <div className="text-xs font-semibold">Email .zip</div>
                    <div className="text-[11px] text-[#94a3b8] mt-0.5">
                      Send via Gmail
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
