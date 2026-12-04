/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { CutoutStagePanel } from './components/CutoutStagePanel';
import { CenterLensPanel } from './components/CenterLensPanel';
import { RightConfigurePanel } from './components/RightConfigurePanel';
import { FramesWorkspaceView } from './components/FramesWorkspaceView';
import { AnimateWorkspaceView } from './components/AnimateWorkspaceView';
import { ExportWorkspaceView } from './components/ExportWorkspaceView';
import { GuideModal } from './components/GuideModal';
import {
  AutoSliceSettings,
  BackdropMode,
  CutoutSettings,
  ExportOptions,
  GarmentPreviewTone,
  GridSettings,
  LoadedAsset,
  ProcessStats,
  SliceMode,
  SpriteFrame,
  StageTool,
  ViewMode,
  WorkspaceTab,
} from './types/cutout';
import {
  buildDiagnosticImageData,
  canvasToBlob,
  createKeyColor,
  detectDominantBorderColor,
  detectSpriteFrames,
  downloadFramesAsZip,
  processCutout,
  renderFrameCanvas,
  triggerBlobDownload,
} from './utils/imageProcessor';
import {
  loadImageFileToAsset,
  loadSamplePreset,
  SAMPLE_PRESETS,
} from './utils/sampleAssets';
import { openGraphicsInMerchTool } from './utils/merchHandoff';

function createDefaultCutoutSettings(asset: LoadedAsset): CutoutSettings {
  const autoKey = detectDominantBorderColor(asset.sourceImageData);
  return {
    mode: 'auto-corners',
    keyColors: [autoKey],
    tolerance: asset.isPixelArt ? 24 : 34,
    softness: asset.isPixelArt ? 0 : 12,
    choke: 0,
    decontaminate: asset.isPixelArt ? 0 : 45,
    invertMask: false,
    alphaCutoff: 4,
  };
}

function getBasePrefix(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'assetbench_cutout';
}

export default function App() {
  const initialAsset = useMemo(() => loadSamplePreset('merch-patches'), []);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('cutout');
  const [activePresetId, setActivePresetId] = useState<string | null>('merch-patches');
  const [asset, setAsset] = useState<LoadedAsset>(initialAsset);
  const [showGuide, setShowGuide] = useState(false);

  const [settings, setSettings] = useState<CutoutSettings>(() =>
    createDefaultCutoutSettings(initialAsset)
  );
  const [sliceMode, setSliceMode] = useState<SliceMode>('auto-islands');
  const [gridSettings, setGridSettings] = useState<GridSettings>({
    cols: 4,
    rows: 1,
    marginX: 0,
    marginY: 0,
    spacingX: 0,
    spacingY: 0,
    trimCells: true,
    skipEmpty: true,
  });
  const [autoSliceSettings, setAutoSliceSettings] = useState<AutoSliceSettings>({
    minArea: 48,
    mergeGap: 14,
    padding: 4,
    alphaThreshold: 20,
  });

  const [activeTool, setActiveTool] = useState<StageTool>('eyedropper');
  const [brushSize, setBrushSize] = useState<number>(14);
  const [viewMode, setViewMode] = useState<ViewMode>('result');
  const [backdrop, setBackdrop] = useState<BackdropMode>('checker-dark');
  const [pixelated, setPixelated] = useState<boolean>(initialAsset.isPixelArt);
  const [showFrameBoxes, setShowFrameBoxes] = useState<boolean>(true);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [garmentTone, setGarmentTone] = useState<GarmentPreviewTone>('charcoal');
  const [framesBackdrop, setFramesBackdrop] = useState<GarmentPreviewTone | 'checker'>('checker');

  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    prefix: getBasePrefix(initialAsset.name),
    normalizeUniformSize: true,
    padSize: 4,
    includeSheetInZip: true,
    includeAtlasInZip: true,
    packColumns: 4,
    packSpacing: 4,
  });

  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual brush mask & undo/redo history refs
  const manualMaskRef = useRef<Int8Array>(new Int8Array(initialAsset.width * initialAsset.height));
  const historyRef = useRef<Int8Array[]>([new Int8Array(initialAsset.width * initialAsset.height)]);
  const historyIdxRef = useRef<number>(0);
  const [maskVersion, setMaskVersion] = useState(0);
  const [hasManualEdits, setHasManualEdits] = useState(false);

  const includedMapRef = useRef<Map<string, boolean>>(new Map());
  const [includedVersion, setIncludedVersion] = useState(0);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const applyNewAsset = useCallback((newAsset: LoadedAsset, presetId: string | null) => {
    setAsset(newAsset);
    setActivePresetId(presetId);
    setSettings(createDefaultCutoutSettings(newAsset));
    setPixelated(newAsset.isPixelArt);
    setSelectedFrameId(null);

    const blank = new Int8Array(newAsset.width * newAsset.height);
    manualMaskRef.current = blank;
    historyRef.current = [new Int8Array(blank)];
    historyIdxRef.current = 0;
    setHasManualEdits(false);
    setMaskVersion((v) => v + 1);
    includedMapRef.current = new Map();
    setIncludedVersion((v) => v + 1);

    const presetMeta = presetId ? SAMPLE_PRESETS.find((p) => p.id === presetId) : null;
    if (presetMeta) {
      setSliceMode(presetMeta.recommendedSliceMode);
      if (presetMeta.recommendedCols && presetMeta.recommendedRows) {
        setGridSettings((g) => ({
          ...g,
          cols: presetMeta.recommendedCols!,
          rows: presetMeta.recommendedRows!,
        }));
      }
      if (typeof presetMeta.recommendedMergeGap === 'number') {
        setAutoSliceSettings((a) => ({
          ...a,
          mergeGap: presetMeta.recommendedMergeGap!,
        }));
      }
      setExportOptions((opt) => ({
        ...opt,
        prefix: getBasePrefix(newAsset.name),
        packColumns: presetMeta.recommendedCols ?? 4,
      }));
    } else {
      setSliceMode('auto-islands');
      setExportOptions((opt) => ({
        ...opt,
        prefix: getBasePrefix(newAsset.name),
      }));
    }
  }, []);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const loaded = loadSamplePreset(presetId);
      applyNewAsset(loaded, presetId);
    },
    [applyNewAsset]
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      try {
        const loaded = await loadImageFileToAsset(file);
        applyNewAsset(loaded, null);
        showNotice(`Loaded ${loaded.name} (${loaded.width}×${loaded.height})`);
      } catch {
        showNotice('Could not read that image file.');
      }
    },
    [applyNewAsset, showNotice]
  );

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    manualMaskRef.current = new Int8Array(historyRef.current[historyIdxRef.current]);
    setHasManualEdits(historyIdxRef.current > 0);
    setMaskVersion((v) => v + 1);
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    manualMaskRef.current = new Int8Array(historyRef.current[historyIdxRef.current]);
    setHasManualEdits(historyIdxRef.current > 0);
    setMaskVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleUploadFile(file);
            break;
          }
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleUploadFile, handleUndo, handleRedo]);

  // Core local pixel cutout processing
  const processedResult = useMemo(() => {
    const mask = hasManualEdits ? manualMaskRef.current : null;
    const { output, stats } = processCutout(asset.sourceImageData, settings, mask);

    const canvas = document.createElement('canvas');
    canvas.width = output.width;
    canvas.height = output.height;
    const ctx = canvas.getContext('2d')!;
    ctx.putImageData(output, 0, 0);

    return { output, canvas, stats };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset, settings, maskVersion, hasManualEdits]);

  const alphaCanvas = useMemo(() => {
    if (viewMode !== 'alpha') return null;
    const diag = buildDiagnosticImageData(processedResult.output, 'alpha');
    const c = document.createElement('canvas');
    c.width = diag.width;
    c.height = diag.height;
    c.getContext('2d')!.putImageData(diag, 0, 0);
    return c;
  }, [processedResult.output, viewMode]);

  const fringeCanvas = useMemo(() => {
    if (viewMode !== 'fringe') return null;
    const diag = buildDiagnosticImageData(processedResult.output, 'fringe');
    const c = document.createElement('canvas');
    c.width = diag.width;
    c.height = diag.height;
    c.getContext('2d')!.putImageData(diag, 0, 0);
    return c;
  }, [processedResult.output, viewMode]);

  const frames: SpriteFrame[] = useMemo(() => {
    return detectSpriteFrames(
      processedResult.output,
      sliceMode,
      gridSettings,
      autoSliceSettings,
      includedMapRef.current
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processedResult.output, sliceMode, gridSettings, autoSliceSettings, includedVersion]);

  const stats: ProcessStats = processedResult.stats;

  const handlePickColor = useCallback(
    (x: number, y: number, addMultiple: boolean) => {
      const idx = (y * asset.width + x) * 4;
      const d = asset.sourceImageData.data;
      const sampled = createKeyColor(d[idx], d[idx + 1], d[idx + 2], x, y);

      setSettings((prev) => {
        if (addMultiple) {
          const exists = prev.keyColors.some(
            (kc) =>
              Math.abs(kc.r - sampled.r) + Math.abs(kc.g - sampled.g) + Math.abs(kc.b - sampled.b) < 6
          );
          if (exists) return prev;
          return { ...prev, keyColors: [...prev.keyColors, sampled] };
        }
        const rest = prev.keyColors.slice(1);
        return {
          ...prev,
          mode: prev.mode === 'auto-corners' ? 'contiguous' : prev.mode,
          keyColors: [sampled, ...rest],
        };
      });
      showNotice(`Sampled ${sampled.hex}`);
    },
    [asset, showNotice]
  );

  const handleBrushStroke = useCallback(
    (points: { x: number; y: number }[], mode: 'erase' | 'restore', commit: boolean) => {
      const mask = manualMaskRef.current;
      const w = asset.width;
      const h = asset.height;
      if (mask.length !== w * h) return;

      const val = mode === 'erase' ? -1 : 1;
      const r = Math.max(1, brushSize);
      const r2 = r * r;

      const stampCircle = (cx: number, cy: number) => {
        const x0 = Math.max(0, Math.floor(cx - r));
        const x1 = Math.min(w - 1, Math.ceil(cx + r));
        const y0 = Math.max(0, Math.floor(cy - r));
        const y1 = Math.min(h - 1, Math.ceil(cy + r));
        for (let py = y0; py <= y1; py++) {
          const dy = py - cy;
          const row = py * w;
          for (let px = x0; px <= x1; px++) {
            const dx = px - cx;
            if (dx * dx + dy * dy <= r2) {
              mask[row + px] = val;
            }
          }
        }
      };

      if (points.length === 1) {
        stampCircle(points[0].x, points[0].y);
      } else if (points.length >= 2) {
        const a = points[points.length - 2];
        const b = points[points.length - 1];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.35)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          stampCircle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        }
      }

      if (commit) {
        const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
        nextHistory.push(new Int8Array(mask));
        if (nextHistory.length > 20) nextHistory.shift();
        historyRef.current = nextHistory;
        historyIdxRef.current = nextHistory.length - 1;
      }

      setHasManualEdits(true);
      setMaskVersion((v) => v + 1);
    },
    [asset.width, asset.height, brushSize]
  );

  const handleClearManualEdits = useCallback(() => {
    const blank = new Int8Array(asset.width * asset.height);
    manualMaskRef.current = blank;
    historyRef.current = [new Int8Array(blank)];
    historyIdxRef.current = 0;
    setHasManualEdits(false);
    setMaskVersion((v) => v + 1);
  }, [asset.width, asset.height]);

  const handleAutoDetectColor = useCallback(() => {
    const autoKey = detectDominantBorderColor(asset.sourceImageData);
    setSettings((prev) => ({
      ...prev,
      mode: 'auto-corners',
      keyColors: [autoKey],
    }));
    showNotice(`Auto-keyed ${autoKey.hex}`);
  }, [asset.sourceImageData, showNotice]);

  const handleResetKeying = useCallback(() => {
    setSettings(createDefaultCutoutSettings(asset));
    handleClearManualEdits();
  }, [asset, handleClearManualEdits]);

  const handleToggleFrameIncluded = useCallback(
    (id: string) => {
      const target = frames.find((f) => f.id === id);
      if (!target) return;
      includedMapRef.current.set(id, !target.included);
      setIncludedVersion((v) => v + 1);
    },
    [frames]
  );

  const handleSetAllFramesIncluded = useCallback(
    (included: boolean) => {
      for (const f of frames) {
        includedMapRef.current.set(f.id, included);
      }
      setIncludedVersion((v) => v + 1);
    },
    [frames]
  );

  const handleDownloadFullSheet = useCallback(async () => {
    setIsExporting(true);
    try {
      const blob = await canvasToBlob(processedResult.canvas);
      const prefix = (exportOptions.prefix || 'assetbench_cutout').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${prefix}_cutout.png`);
      showNotice(`Saved ${prefix}_cutout.png`);
    } finally {
      setIsExporting(false);
    }
  }, [processedResult.canvas, exportOptions.prefix, showNotice]);

  const handleDownloadSingleFrame = useCallback(
    async (frame: SpriteFrame) => {
      const active = frames.filter((f) => f.included);
      const maxW = active.reduce((m, f) => Math.max(m, f.width), frame.width);
      const maxH = active.reduce((m, f) => Math.max(m, f.height), frame.height);
      const uniform = exportOptions.normalizeUniformSize ? { width: maxW, height: maxH } : null;
      const fc = renderFrameCanvas(processedResult.canvas, frame, uniform, exportOptions.padSize);
      const blob = await canvasToBlob(fc);
      const prefix = (exportOptions.prefix || 'frame').replace(/[^a-zA-Z0-9_-]/g, '_');
      triggerBlobDownload(blob, `${prefix}_${String(frame.index + 1).padStart(2, '0')}.png`);
    },
    [
      frames,
      processedResult.canvas,
      exportOptions.normalizeUniformSize,
      exportOptions.padSize,
      exportOptions.prefix,
    ]
  );

  const handleDownloadZip = useCallback(async () => {
    setIsExporting(true);
    try {
      const count = await downloadFramesAsZip(processedResult.canvas, frames, exportOptions);
      if (count > 0) {
        showNotice(`Exported ${count} ${count === 1 ? 'frame' : 'frames'} (.ZIP)`);
      }
    } finally {
      setIsExporting(false);
    }
  }, [processedResult.canvas, frames, exportOptions, showNotice]);

  const handleOpenInMerchTool = useCallback(
    (preferredFrameId: string | null) => {
      const sent = openGraphicsInMerchTool(
        processedResult.canvas,
        frames,
        preferredFrameId ?? selectedFrameId,
        asset.name
      );
      if (sent > 0) {
        showNotice(`Opening Merch Tool with ${sent} ${sent === 1 ? 'graphic' : 'graphics'}…`);
      }
    },
    [processedResult.canvas, frames, selectedFrameId, asset.name, showNotice]
  );

  return (
    <div className="min-h-screen lg:h-screen w-screen ab-outer-canvas flex flex-col items-center justify-center p-2.5 sm:p-4 lg:p-6 overflow-x-hidden lg:overflow-hidden">
      {/* Main Framed Asset Bench Workbench Shell */}
      <div className="ab-shell-frame w-full max-w-[1440px] lg:h-full lg:max-h-[860px] rounded-2xl border border-[#232B3C] flex flex-col overflow-hidden">
        {/* Delicate signature Asset Bench 4 corner L-brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l border-[#D49B2A]/65 z-30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t border-r border-[#F44D4D]/65 z-30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b border-l border-[#F44D4D]/65 z-30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b border-r border-[#D49B2A]/65 z-30"
        />

        {/* Bottom signature gold/red edge sheen */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-[10%] w-[18%] h-[1.5px] bg-gradient-to-r from-transparent via-[#F44D4D]/80 to-transparent z-30"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-[12%] w-[20%] h-[1.5px] bg-gradient-to-r from-transparent via-[#E5A93C]/85 to-transparent z-30"
        />

        <TopBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOpenGuide={() => setShowGuide(true)}
        />

        {activeTab === 'cutout' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto lg:overflow-hidden">
            {/* Column 1 (5 cols): Interactive Cutout Stage */}
            <div className="lg:col-span-5 min-h-0 h-full">
              <CutoutStagePanel
                asset={asset}
                processedCanvas={processedResult.canvas}
                alphaCanvas={alphaCanvas}
                fringeCanvas={fringeCanvas}
                frames={frames}
                selectedFrameId={selectedFrameId}
                onSelectFrame={setSelectedFrameId}
                stats={stats}
                activeTool={activeTool}
                onSelectTool={setActiveTool}
                brushSize={brushSize}
                onPickColor={handlePickColor}
                onBrushStroke={handleBrushStroke}
                onDropFile={handleUploadFile}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                backdrop={backdrop}
                pixelated={pixelated}
                onPixelatedChange={setPixelated}
                showFrameBoxes={showFrameBoxes}
                onShowFrameBoxesChange={setShowFrameBoxes}
                canUndo={historyIdxRef.current > 0}
                canRedo={historyIdxRef.current < historyRef.current.length - 1}
                hasManualEdits={hasManualEdits}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onClearManualEdits={handleClearManualEdits}
              />
            </div>

            {/* Column 2 (4 cols): Circular Lens / Grid + Gradient Sliders + Upload Strip */}
            <div className="lg:col-span-4 min-h-0 h-full">
              <CenterLensPanel
                activePresetId={activePresetId}
                assetName={asset.name}
                onSelectPreset={handleSelectPreset}
                onUploadFile={handleUploadFile}
                processedCanvas={processedResult.canvas}
                frames={frames}
                selectedFrameId={selectedFrameId}
                onSelectFrame={setSelectedFrameId}
                onToggleFrameIncluded={handleToggleFrameIncluded}
                onDownloadSingleFrame={handleDownloadSingleFrame}
                onOpenInMerchTool={handleOpenInMerchTool}
                settings={settings}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onResetKeying={handleResetKeying}
                activeTool={activeTool}
                brushSize={brushSize}
                onBrushSizeChange={setBrushSize}
                pixelated={pixelated}
              />
            </div>

            {/* Column 3 (3 cols): Configure & Cut + Swatch Card + Coral/Gold Pill CTAs */}
            <div className="lg:col-span-3 min-h-0 h-full">
              <RightConfigurePanel
                settings={settings}
                onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                onAutoDetectColor={handleAutoDetectColor}
                onSelectTool={setActiveTool}
                sliceMode={sliceMode}
                onSliceModeChange={setSliceMode}
                gridSettings={gridSettings}
                onUpdateGrid={(patch) => setGridSettings((prev) => ({ ...prev, ...patch }))}
                autoSliceSettings={autoSliceSettings}
                onUpdateAutoSlice={(patch) => setAutoSliceSettings((prev) => ({ ...prev, ...patch }))}
                backdrop={backdrop}
                onBackdropChange={setBackdrop}
                frames={frames}
                onDownloadFullSheet={handleDownloadFullSheet}
                onDownloadZip={handleDownloadZip}
                isExporting={isExporting}
              />
            </div>
          </div>
        )}

        {activeTab === 'frames' && (
          <FramesWorkspaceView
            processedCanvas={processedResult.canvas}
            frames={frames}
            onToggleFrameIncluded={handleToggleFrameIncluded}
            onSetAllFramesIncluded={handleSetAllFramesIncluded}
            onDownloadSingleFrame={handleDownloadSingleFrame}
            onDownloadZip={handleDownloadZip}
            onOpenInMerchTool={handleOpenInMerchTool}
            normalizeUniform={exportOptions.normalizeUniformSize}
            onNormalizeUniformChange={(val) =>
              setExportOptions((prev) => ({ ...prev, normalizeUniformSize: val }))
            }
            pixelated={pixelated}
            garmentTone={framesBackdrop}
            onGarmentToneChange={setFramesBackdrop}
            isExporting={isExporting}
          />
        )}

        {activeTab === 'animate' && (
          <AnimateWorkspaceView
            processedCanvas={processedResult.canvas}
            frames={frames}
            selectedFrameId={selectedFrameId}
            assetName={asset.name}
            activePresetId={activePresetId}
            pixelated={pixelated}
            garmentTone={garmentTone}
            onGarmentToneChange={setGarmentTone}
            onOpenInMerchTool={handleOpenInMerchTool}
          />
        )}

        {activeTab === 'export' && (
          <ExportWorkspaceView
            processedCanvas={processedResult.canvas}
            frames={frames}
            exportOptions={exportOptions}
            onUpdateExportOptions={(patch) => setExportOptions((prev) => ({ ...prev, ...patch }))}
            onDownloadZip={handleDownloadZip}
            onDownloadFullSheet={handleDownloadFullSheet}
            pixelated={pixelated}
            isExporting={isExporting}
          />
        )}
      </div>

      {/* On-demand 4-step Asset Bench Guide Modal */}
      {showGuide && <GuideModal onClose={() => setShowGuide(false)} />}

      {/* Subtle transient feedback toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#0B0F17] border border-[#D49B2A]/75 text-[#F5C14E] text-xs font-mono font-semibold shadow-[0_10px_30px_rgba(0,0,0,0.75)] pointer-events-none"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
