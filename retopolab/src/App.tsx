import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Cpu, ClipboardCheck } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ViewportPanel } from './components/ViewportPanel';
import { ModelSelectorPanel } from './components/ModelSelectorPanel';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { ExportModal } from './components/ExportModal';
import { GuideModal } from './components/GuideModal';
import { AssetBenchLogo } from './components/AssetBenchLogo';
import {
  AutoRemesherAdapter,
  updateDeviationTolerance,
} from './engine/autoremesher-adapter';
import {
  MODE_PRESETS,
  createDefaultSettings,
  formatDuration,
  formatNumber,
} from './engine/presets';
import type {
  DisplayMode,
  LoadedModelAsset,
  ProcessingMode,
  ProgressState,
  RetopoSettings,
  RetopologyResult,
} from './engine/types';
import { loadModelFromFile } from './loaders/model-loader';
import { buildSampleModel, SAMPLE_MODELS } from './samples/sample-models';
import {
  exportQuadObj,
  exportQualityReportJson,
  exportRetopoGlb,
} from './export/exporters';
import type { ViewportController } from './viewport/ViewportController';

const IDLE_PROGRESS: ProgressState = {
  active: false,
  stage: 'idle',
  stageIndex: 0,
  stageTotal: 7,
  message: '',
  partProgress: '',
  progress: null,
  startedAtMs: 0,
  elapsedMs: 0,
};

export default function App() {
  const viewportRef = useRef<ViewportController | null>(null);
  const adapterRef = useRef<AutoRemesherAdapter | null>(null);

  const [asset, setAsset] = useState<LoadedModelAsset | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(SAMPLE_MODELS[0].id);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<RetopoSettings>(() =>
    createDefaultSettings('organic')
  );
  const [result, setResult] = useState<RetopologyResult | null>(null);

  const [displayMode, setDisplayMode] = useState<DisplayMode>('original-material');
  const [showWireframe, setShowWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes] = useState(false);

  const [progress, setProgress] = useState<ProgressState>(IDLE_PROGRESS);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [qualityDrawerOpen, setQualityDrawerOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    const adapter = new AutoRemesherAdapter();
    adapterRef.current = adapter;
    return () => {
      adapter.dispose();
      adapterRef.current = null;
    };
  }, []);

  const mountLoadedRef = useRef(false);
  const applyLoadedAsset = useCallback(
    (
      loaded: LoadedModelAsset,
      sampleId: string | null,
      suggestedMode?: ProcessingMode,
      suggestedQuads?: number
    ) => {
      setResult(null);
      setErrorMessage(null);
      setAsset(loaded);
      setActiveSampleId(sampleId);
      setSelectedPartIds(
        loaded.analysis.parts.filter((p) => p.eligible).map((p) => p.id)
      );
      setDisplayMode('original-material');

      if (suggestedMode) {
        const preset = MODE_PRESETS[suggestedMode].settings;
        setSettings((prev) => ({
          ...prev,
          ...preset,
          targetQuads: suggestedQuads ?? loaded.analysis.recommendedTargetQuads,
          preserveUVs: loaded.analysis.hasUVs,
        }));
      } else {
        setSettings((prev) => ({
          ...prev,
          targetQuads: loaded.analysis.recommendedTargetQuads,
          preserveUVs: loaded.analysis.hasUVs,
        }));
      }

      requestAnimationFrame(() => {
        viewportRef.current?.setRetopologyResult(null, null, null, null);
        viewportRef.current?.setOriginalModel(loaded.originalRoot);
      });
    },
    []
  );

  useEffect(() => {
    if (mountLoadedRef.current) return;
    mountLoadedRef.current = true;
    const sample = SAMPLE_MODELS[0];
    const initialAsset = buildSampleModel(sample.id);
    applyLoadedAsset(initialAsset, sample.id, sample.category, sample.recommendedQuads);
    // AssetBench (4 Dec 2026, user: "use our robot for an initial model in every tool"): on the site, BenchBot replaces
    // the built-in bust as soon as he's downloaded (the bust shows meanwhile, and stays if he can't be fetched).
    fetch('/vault/models/benchbot.glb')
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => loadModelFromFile(new File([b], 'assetbench-robot.glb', { type: 'model/gltf-binary' })))
      .then((loaded) => applyLoadedAsset(loaded, null))
      .catch(() => { /* not on the site: keep the bust */ });
  }, [applyLoadedAsset]);

  useEffect(() => {
    if (!progress.active) return;
    const interval = window.setInterval(() => {
      setProgress((prev) =>
        prev.active ? { ...prev, elapsedMs: performance.now() - prev.startedAtMs } : prev
      );
    }, 100);
    return () => window.clearInterval(interval);
  }, [progress.active]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        setExportModalOpen(false);
        setGuideModalOpen(false);
        setQualityDrawerOpen(false);
        return;
      }

      if (e.key === 'w' || e.key === 'W') {
        setShowWireframe((v) => !v);
      } else if (e.key === 'g' || e.key === 'G') {
        setShowGrid((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        viewportRef.current?.setCameraPreset('fit', true);
      } else if (e.key === 'Tab' && result) {
        e.preventDefault();
        setDisplayMode((prev) =>
          prev === 'original-material' || prev === 'original-wireframe'
            ? 'retopo-shaded'
            : 'original-material'
        );
      } else if (e.key >= '1' && e.key <= '7') {
        const order: DisplayMode[] = [
          'original-material',
          'original-wireframe',
          'retopo-shaded',
          'retopo-wireframe',
          'solid-clay',
          'comparison',
          'deviation-heatmap',
        ];
        const next = order[Number(e.key) - 1];
        if (!next) return;
        const needsResult =
          next === 'retopo-shaded' ||
          next === 'retopo-wireframe' ||
          next === 'comparison' ||
          next === 'deviation-heatmap';
        if (!needsResult || result) {
          setDisplayMode(next);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [result]);

  const handleImportFile = async (file: File) => {
    if (progress.active) return;
    setErrorMessage(null);
    try {
      const loaded = await loadModelFromFile(file);
      applyLoadedAsset(loaded, null);
      showToast(`Imported ${loaded.fileName}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load 3D model.');
    }
  };

  const handleLoadSample = (sampleId: string) => {
    if (progress.active) return;
    const desc = SAMPLE_MODELS.find((s) => s.id === sampleId);
    const loaded = buildSampleModel(sampleId);
    applyLoadedAsset(loaded, sampleId, desc?.category, desc?.recommendedQuads);
    showToast(`Loaded ${desc?.name ?? sampleId}`);
  };

  const handleTogglePart = (partId: string) => {
    setSelectedPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  };

  const handleSelectAllParts = (selectAll: boolean) => {
    if (!asset) return;
    setSelectedPartIds(
      selectAll ? asset.analysis.parts.filter((p) => p.eligible).map((p) => p.id) : []
    );
  };

  const handleChangeMode = (mode: ProcessingMode) => {
    const preset = MODE_PRESETS[mode].settings;
    setSettings((prev) => ({
      ...prev,
      ...preset,
    }));
  };

  const handleChangeSettings = (patch: Partial<RetopoSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleResetSettings = () => {
    const defaults = createDefaultSettings('organic');
    if (asset) {
      defaults.targetQuads = asset.analysis.recommendedTargetQuads;
      defaults.preserveUVs = asset.analysis.hasUVs;
    }
    setSettings(defaults);
    showToast('Settings reset');
  };

  const handleGenerateRetopology = async () => {
    if (!asset || !adapterRef.current || adapterRef.current.isRunning()) return;
    setErrorMessage(null);

    const startedAt = performance.now();
    setProgress({
      active: true,
      stage: 'analysing',
      stageIndex: 1,
      stageTotal: 7,
      message: 'Starting remesh pipeline…',
      partProgress: '',
      progress: 0.02,
      startedAtMs: startedAt,
      elapsedMs: 0,
    });

    try {
      const retopoResult = await adapterRef.current.runRetopology(
        asset,
        selectedPartIds,
        settings,
        {
          onStage: (update) => {
            setProgress((prev) => ({
              ...prev,
              stage: update.stage,
              stageIndex: update.stageIndex,
              message: update.message,
              partProgress: update.partProgress,
              progress: update.progress,
              elapsedMs: performance.now() - startedAt,
            }));
          },
        }
      );

      setResult(retopoResult);
      viewportRef.current?.setRetopologyResult(
        retopoResult.retopoRoot,
        retopoResult.quadWireframeRoot,
        retopoResult.boundaryWireframeRoot,
        retopoResult.heatmapRoot
      );
      setDisplayMode('retopo-shaded');
      setShowWireframe(true);
      showToast(
        `Done — ${retopoResult.totalTrueQuads.toLocaleString('en-GB')} quads · ${retopoResult.totalVertices.toLocaleString('en-GB')} verts`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'CANCELLED_BY_USER') {
        showToast('Remesh cancelled');
      } else {
        setErrorMessage(msg);
      }
    } finally {
      setProgress(IDLE_PROGRESS);
    }
  };

  const handleCancelProcessing = () => {
    adapterRef.current?.cancel();
  };

  const handleChangeDeviationTolerance = (newTolerancePercent: number) => {
    setSettings((prev) => ({ ...prev, deviationTolerancePercent: newTolerancePercent }));
    if (result && asset) {
      const updated = updateDeviationTolerance(
        result,
        asset.analysis.boundingBoxDiagonal,
        newTolerancePercent
      );
      setResult(updated);
      viewportRef.current?.notifyHeatmapUpdated();
    }
  };

  const handleQuickExportObj = () => {
    if (!asset || !result) return;
    const name = exportQuadObj(asset, result);
    showToast(`Exported ${name}`);
  };

  const handleQuickExportGlb = async () => {
    if (!asset || !result) return;
    try {
      const name = await exportRetopoGlb(asset, result);
      showToast(`Exported ${name}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'GLB export failed.');
    }
  };

  const handleQuickExportReport = () => {
    if (!asset || !result) return;
    const name = exportQualityReportJson(asset, result);
    showToast(`Exported ${name}`);
  };

  return (
    <div className="min-h-screen w-full bg-[#0b0e15] text-[#e6edf7] p-2.5 sm:p-4 flex items-center justify-center">
      {/* Main Asset Bench Optimise GLB Container */}
      <div className="w-full max-w-[1440px] bg-[#0f131d] border border-[#94a3b8]/[0.18] shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden relative bg-[radial-gradient(ellipse_55%_24%_at_16%_0%,rgba(245, 158, 11,0.11),transparent_70%),radial-gradient(ellipse_48%_22%_at_84%_0%,rgba(56,189,248,0.08),transparent_70%)]">
        {/* Top Studio Bar */}
        <TopBar
          asset={asset}
          result={result}
          activeSampleId={activeSampleId}
          qualityDrawerOpen={qualityDrawerOpen}
          isProcessing={progress.active}
          onLoadSample={handleLoadSample}
          onToggleQualityDrawer={() => setQualityDrawerOpen((v) => !v)}
          onOpenExportModal={() => setExportModalOpen(true)}
        />

        {/* Core 3-Column Studio Workspace */}
        <div className="p-3.5 sm:p-4 space-y-3.5">
          <div className="grid grid-cols-1 lg:grid-cols-[1.18fr_1fr_0.92fr] gap-3.5 items-stretch">
            {/* Left Column: 3D Studio Viewport Card */}
            <ViewportPanel
              asset={asset}
              result={result}
              processingMode={settings.mode}
              displayMode={displayMode}
              showWireframe={showWireframe}
              showGrid={showGrid}
              showAxes={showAxes}
              progress={progress}
              deviationTolerancePercent={settings.deviationTolerancePercent}
              viewportRef={viewportRef}
              onChangeDisplayMode={setDisplayMode}
              onToggleWireframe={() => setShowWireframe((v) => !v)}
              onToggleGrid={() => setShowGrid((v) => !v)}
              onOpenGuideModal={() => setGuideModalOpen(true)}
              onCancelProcessing={handleCancelProcessing}
              onImportFile={handleImportFile}
            />

            {/* Middle Column: Faint Square Post/Previous Selector + Gradient Slider + Upload Dropzone */}
            <ModelSelectorPanel
              asset={asset}
              result={result}
              activeSampleId={activeSampleId}
              displayMode={displayMode}
              settings={settings}
              isProcessing={progress.active}
              onChangeDisplayMode={setDisplayMode}
              onChangeSettings={handleChangeSettings}
              onResetSettings={handleResetSettings}
              onLoadSample={handleLoadSample}
              onImportFile={handleImportFile}
            />

            {/* Right Column: Configure & Remesh Card */}
            <LeftPanel
              asset={asset}
              result={result}
              selectedPartIds={selectedPartIds}
              settings={settings}
              isProcessing={progress.active}
              errorMessage={errorMessage}
              onTogglePart={handleTogglePart}
              onSelectAllParts={handleSelectAllParts}
              onChangeMode={handleChangeMode}
              onChangeSettings={handleChangeSettings}
              onGenerateRetopology={handleGenerateRetopology}
              onCancelProcessing={handleCancelProcessing}
              onQuickExportObj={handleQuickExportObj}
              onQuickExportGlb={handleQuickExportGlb}
              onQuickExportReport={handleQuickExportReport}
            />
          </div>

          {/* Bottom Policy / Engine Metrics Strip */}
          <div className="ab-panel-reticle border border-[#94a3b8]/[0.16] bg-[#111622] px-4 py-3.5 grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-4 items-center">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] uppercase">
                <Cpu className="w-3.5 h-3.5 text-[#f59e0b]" />
                <span className="text-[#e6edf7]">
                  {result ? 'TOPOLOGY VALIDATION' : 'ASSET BENCH LOCAL ENGINE'}
                </span>
                <span className="text-[#6b7c94]">·</span>
                <span className={`font-mono ${result ? 'text-[#34d399]' : 'text-[#38bdf8]'}`}>
                  {result ? result.overallStatus.toUpperCase() : 'NOTHING UPLOADED'}
                </span>
              </div>
              <p className="text-[11px] text-[#a5b4c8] leading-relaxed">
                {result
                  ? `Reconstructed ${formatNumber(result.totalTrueQuads)} true quads (${formatNumber(result.totalVertices)} verts) in ${formatDuration(result.totalProcessingTimeMs)}. Average surface deviation ${result.deviation.averagePercentOfDiagonal.toFixed(2)}% diag (${result.deviation.withinTolerancePercent.toFixed(1)}% within tolerance).`
                  : 'Automatic quad retopology runs entirely inside your browser via WebAssembly with UV-seam-safe regularization and BVH projection. Nothing is uploaded.'}
              </p>
              {result && (
                <button
                  type="button"
                  onClick={() => setQualityDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#38bdf8] hover:text-[#f59e0b] transition-colors cursor-pointer pt-0.5"
                >
                  <ClipboardCheck className="w-3 h-3" />
                  <span>Open full 10-check quality report</span>
                </button>
              )}
            </div>

            {/* 2-Row Stage Diff Comparison Table (Cyan Previous vs Emerald Post) */}
            <div className="border border-[#94a3b8]/[0.16] bg-[#0b0e15] overflow-hidden">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-[#94a3b8]/[0.14] text-[10px] font-mono uppercase tracking-wider text-[#6b7c94] bg-[#0f131d]">
                    <th className="text-left font-medium px-3.5 py-2">MESH STAGE</th>
                    <th className="text-left font-medium px-3.5 py-2">QUADS / VERTICES</th>
                    <th className="text-right font-medium px-3.5 py-2">TRIANGLES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#94a3b8]/[0.1] tabular-nums">
                  <tr className="bg-[#38bdf8]/[0.03]">
                    <td className="px-3.5 py-2 font-semibold text-[#38bdf8]">Previous (Original)</td>
                    <td className="px-3.5 py-2 font-mono text-[#a5b4c8]">
                      {asset
                        ? `${formatNumber(asset.analysis.totalVertices)} verts · ${asset.analysis.meshCount} ${asset.analysis.meshCount === 1 ? 'part' : 'parts'}`
                        : '—'}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono font-semibold text-[#38bdf8]">
                      {asset ? `${formatNumber(asset.analysis.totalTriangles)} tris` : '—'}
                    </td>
                  </tr>
                  <tr className="bg-[#34d399]/[0.04]">
                    <td className="px-3.5 py-2 font-semibold text-[#34d399]">Post (Retopology)</td>
                    <td className="px-3.5 py-2 font-mono text-[#a5b4c8]">
                      {result
                        ? `${formatNumber(result.totalTrueQuads)} quads · ${formatNumber(result.totalVertices)} verts`
                        : `Target ~${formatNumber(settings.targetQuads)} ${settings.targetUnit === 'quads' ? 'quads' : 'verts'}`}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono font-semibold text-[#34d399]">
                      {result
                        ? `${formatNumber(result.totalTriangulatedTriangles)} tris`
                        : 'Ready'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Bottom Branded Footer Bar */}
        <footer className="px-5 py-2.5 border-t border-[#94a3b8]/[0.16] bg-[#0b0e15] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#a5b4c8] select-none">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-2 font-semibold text-[#e6edf7]">
              <AssetBenchLogo size="sm" />
              <span>
                Asset <span className="text-[#f59e0b]">Bench</span>
              </span>
            </span>
            <span className="text-[#334155]">|</span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3 h-3 text-[#34d399]" />
              <span>100% browser-local</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3 h-3 text-[#34d399]" />
              <span>True quad OBJ &amp; GLB</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3 h-3 text-[#34d399]" />
              <span>UV-seam safe</span>
            </span>
          </div>

          <div className="font-mono text-[10px] tracking-wider uppercase">
            <span className="text-[#38bdf8]">ASSETBENCH.CO.UK</span>
            <span className="text-[#475569] mx-1.5">·</span>
            <span className="text-[#f59e0b] font-semibold">RETOPO LAB</span>
          </div>
        </footer>
      </div>

      {/* On-Demand Slide-Over Quality & Deviation Inspector Drawer */}
      <RightPanel
        open={qualityDrawerOpen}
        asset={asset}
        result={result}
        deviationTolerancePercent={settings.deviationTolerancePercent}
        isProcessing={progress.active}
        onClose={() => setQualityDrawerOpen(false)}
        onChangeDeviationTolerance={handleChangeDeviationTolerance}
        onShowHeatmap={() => {
          setDisplayMode('deviation-heatmap');
          setQualityDrawerOpen(false);
        }}
        onQuickExportObj={handleQuickExportObj}
        onQuickExportGlb={handleQuickExportGlb}
        onQuickExportReport={handleQuickExportReport}
      />

      <ExportModal
        open={exportModalOpen}
        asset={asset}
        result={result}
        onClose={() => setExportModalOpen(false)}
        onExportSuccess={(name) => showToast(`Exported ${name}`)}
      />

      <GuideModal open={guideModalOpen} onClose={() => setGuideModalOpen(false)} />

      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2 bg-[#111622] border border-[#34d399]/75 text-[11px] font-medium text-[#e6edf7] shadow-[0_8px_28px_rgba(0,0,0,0.65)] pointer-events-none">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
