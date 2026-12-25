import React, { useEffect, useRef, useState } from 'react';
import {
  Grid3x3,
  Focus,
  Square,
  Upload,
  Columns2,
  Network,
  Flame,
  BookOpen,
} from 'lucide-react';
import { ViewportController } from '../viewport/ViewportController';
import type {
  DisplayMode,
  LoadedModelAsset,
  ProcessingMode,
  ProgressState,
  RetopologyResult,
} from '../engine/types';
import { formatDuration, formatNumber } from '../engine/presets';

interface ViewportPanelProps {
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  processingMode: ProcessingMode;
  displayMode: DisplayMode;
  showWireframe: boolean;
  showGrid: boolean;
  showAxes: boolean;
  progress: ProgressState;
  deviationTolerancePercent: number;
  viewportRef: React.MutableRefObject<ViewportController | null>;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  onToggleWireframe: () => void;
  onToggleGrid: () => void;
  onOpenGuideModal: () => void;
  onCancelProcessing: () => void;
  onImportFile: (file: File) => void;
}

const PRIMARY_MODES: Array<{
  id: DisplayMode;
  label: string;
  requiresResult?: boolean;
}> = [
  { id: 'original-material', label: 'Original' },
  { id: 'retopo-shaded', label: 'Retopo', requiresResult: true },
  { id: 'retopo-wireframe', label: 'Quad Wire', requiresResult: true },
  { id: 'comparison', label: 'Split', requiresResult: true },
  { id: 'solid-clay', label: 'Clay' },
];

export const ViewportPanel: React.FC<ViewportPanelProps> = ({
  asset,
  result,
  processingMode,
  displayMode,
  showWireframe,
  showGrid,
  showAxes,
  progress,
  deviationTolerancePercent,
  viewportRef,
  onChangeDisplayMode,
  onToggleWireframe,
  onToggleGrid,
  onOpenGuideModal,
  onCancelProcessing,
  onImportFile,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const ctrl = new ViewportController(host, {
      onContextLost: (lost) => setContextLost(lost),
    });
    viewportRef.current = ctrl;

    return () => {
      ctrl.dispose();
      viewportRef.current = null;
    };
  }, [viewportRef]);

  useEffect(() => {
    viewportRef.current?.setDisplayMode(displayMode);
  }, [displayMode, viewportRef]);

  useEffect(() => {
    viewportRef.current?.setWireframeOverlay(showWireframe);
  }, [showWireframe, viewportRef]);

  useEffect(() => {
    viewportRef.current?.setGridVisible(showGrid);
  }, [showGrid, viewportRef]);

  useEffect(() => {
    viewportRef.current?.setAxesVisible(showAxes);
  }, [showAxes, viewportRef]);

  useEffect(() => {
    viewportRef.current?.setSplitRatio(splitRatio);
  }, [splitRatio, viewportRef]);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
      setSplitRatio(ratio);
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit]);

  const isShowingOriginal =
    displayMode === 'original-material' || displayMode === 'original-wireframe';

  const displayName = asset
    ? asset.baseName.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : 'No Model Loaded';

  return (
    <section
      ref={wrapperRef}
      onDragOver={(e) => {
        e.preventDefault();
        if (!progress.active) setDropActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropActive(false);
        if (!progress.active && e.dataTransfer.files?.length > 0) {
          onImportFile(e.dataTransfer.files[0]);
        }
      }}
      className="relative bg-[#0b0e15] border border-[#f59e0b]/40 shadow-[inset_0_0_0_1px_rgba(245, 158, 11,0.10),0_0_32px_rgba(245, 158, 11,0.08)] overflow-hidden min-h-[420px] lg:min-h-[470px] h-full select-none"
    >
      {/* Isolated WebGL Canvas Mount */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full overflow-hidden" />

      {/* Drag-and-drop viewport overlay */}
      {dropActive && (
        <div className="absolute inset-3 z-30 border-2 border-dashed border-[#38bdf8] bg-[#0b0e15]/92 flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-6 h-6 text-[#38bdf8]" />
          <div className="text-[13px] font-semibold text-[#e6edf7]">
            Drop GLB, glTF, or OBJ to import
          </div>
        </div>
      )}

      {/* Empty Viewport State */}
      {!asset && !dropActive && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-4 bg-[#111622]/95 border border-[#94a3b8]/[0.18] text-center max-w-xs">
            <div className="text-[13px] font-semibold text-[#e6edf7]">No 3D Model Loaded</div>
            <p className="text-[11px] text-[#a5b4c8] mt-1">
              Drop a GLB, glTF, or OBJ file here or select a built-in model from the top bar.
            </p>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 bg-[#0b0e15]/95 flex items-center justify-center p-6">
          <div className="max-w-xs bg-[#111622] border border-[#94a3b8]/20 p-4 text-center space-y-1.5">
            <div className="text-[13px] font-semibold text-[#e6edf7]">WebGL Context Paused</div>
            <p className="text-[11px] text-[#a5b4c8]">Recovering GPU context…</p>
          </div>
        </div>
      )}

      {/* Top-Left Floating Model Badge (Cyan Previous vs Emerald Post) */}
      {asset && (
        <div className="absolute top-3 left-3 z-20 bg-[#0f131d]/94 border border-[#94a3b8]/[0.18] px-3.5 py-2 shadow-xl pointer-events-none max-w-[60%]">
          <div className="text-[13px] font-bold text-[#e6edf7] leading-tight truncate">
            {displayName}
          </div>
          <div className="text-[11px] font-mono mt-0.5 flex items-center gap-1.5 flex-wrap tabular-nums">
            {result && !isShowingOriginal ? (
              <>
                <span className="text-[#34d399] font-semibold">
                  {formatNumber(result.totalTrueQuads)} Quads
                </span>
                <span className="text-[#6b7c94]">·</span>
                <span className="text-[#a5b4c8]">{formatNumber(result.totalVertices)} Verts</span>
                <span className="text-[#6b7c94]">·</span>
                <span className="text-[#34d399]">Post</span>
              </>
            ) : (
              <>
                <span className="text-[#38bdf8] font-semibold">
                  {formatNumber(asset.analysis.totalTriangles)} Tris
                </span>
                <span className="text-[#6b7c94]">·</span>
                <span className="text-[#a5b4c8]">
                  {processingMode === 'organic' ? 'Organic' : 'Hard'}
                </span>
                <span className="text-[#6b7c94]">·</span>
                <span className="text-[#38bdf8]">Previous</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Studio Pill */}
      <button
        type="button"
        onClick={() => viewportRef.current?.setCameraPreset('fit', true)}
        title="Click to re-center camera (F)"
        className="absolute top-3 right-3 z-20 bg-[#0f131d]/94 border border-[#38bdf8]/45 hover:border-[#38bdf8] px-2.5 py-1 text-[10px] font-mono text-[#38bdf8] shadow-lg transition-colors cursor-pointer"
      >
        3D Studio · Scroll zoom
      </button>

      {/* Split Comparison Divider Handle (Cyan Previous vs Emerald Post) */}
      {displayMode === 'comparison' && result && (
        <>
          <div
            className="absolute top-0 bottom-0 z-10 w-px bg-[#f59e0b] pointer-events-none"
            style={{ left: `${splitRatio * 100}%` }}
          />
          <div
            role="slider"
            aria-label="Split comparison divider"
            aria-valuemin={6}
            aria-valuemax={94}
            aria-valuenow={Math.round(splitRatio * 100)}
            tabIndex={0}
            onPointerDown={() => setIsDraggingSplit(true)}
            style={{ left: `${splitRatio * 100}%` }}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-7 h-10 bg-[#111622] border border-[#f59e0b] flex items-center justify-center cursor-ew-resize shadow-lg"
          >
            <Columns2 className="w-3.5 h-3.5 text-[#f59e0b]" />
          </div>
          <div className="absolute top-16 left-3 z-10 px-2 py-0.5 bg-[#0f131d]/92 border border-[#38bdf8]/55 text-[10px] font-mono text-[#38bdf8] pointer-events-none">
            Previous
          </div>
          <div className="absolute top-16 right-3 z-10 px-2 py-0.5 bg-[#0f131d]/92 border border-[#34d399]/55 text-[10px] font-mono text-[#34d399] pointer-events-none">
            Post
          </div>
        </>
      )}

      {/* Deviation Heatmap Scale Legend */}
      {displayMode === 'deviation-heatmap' && result && (
        <div className="absolute top-12 right-3 z-20 bg-[#0f131d]/95 border border-[#94a3b8]/[0.18] px-3 py-2 text-[10px] w-48 shadow-lg">
          <div className="flex items-center justify-between text-[#e6edf7] font-medium mb-1">
            <span>Deviation</span>
            <span className="font-mono text-[#38bdf8] tabular-nums">
              Tol {deviationTolerancePercent.toFixed(2)}%
            </span>
          </div>
          <div
            className="h-1.5 w-full"
            style={{
              background:
                'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 25%, #34d399 50%, #f59e0b 75%, #f59e0b 100%)',
            }}
          />
          <div className="flex items-center justify-between font-mono text-[9px] text-[#a5b4c8] mt-1 tabular-nums">
            <span>0.00%</span>
            <span>{deviationTolerancePercent.toFixed(2)}%</span>
            <span>{(deviationTolerancePercent * 2).toFixed(2)}%+</span>
          </div>
        </div>
      )}

      {/* Bottom-Center Floating Control Dock */}
      {!progress.active && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[95%] bg-[#0b0e15]/94 border border-[#94a3b8]/[0.24] px-2.5 py-2 shadow-2xl flex flex-col items-center gap-1.5">
          {/* Row 1: Display Modes */}
          <div className="flex items-center gap-1 flex-wrap justify-center">
            {PRIMARY_MODES.map((m) => {
              const disabled = Boolean(m.requiresResult && !result);
              const active = displayMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChangeDisplayMode(m.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed border ${
                    active
                      ? 'border-[#f59e0b] bg-[#f59e0b]/18 text-white font-semibold'
                      : 'border-transparent text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#151b29]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Row 2: Utility Toggles */}
          <div className="flex items-center gap-3 text-[11px] text-[#a5b4c8] pt-1 border-t border-[#94a3b8]/[0.14] w-full justify-center">
            <button
              type="button"
              onClick={onToggleWireframe}
              className={`flex items-center gap-1 transition-colors cursor-pointer ${
                showWireframe ? 'text-[#38bdf8] font-medium' : 'hover:text-[#e6edf7]'
              }`}
              title="Toggle Wireframe Overlay (W)"
            >
              <Network className="w-3 h-3" />
              <span>Wire</span>
            </button>

            <button
              type="button"
              onClick={onToggleGrid}
              className={`flex items-center gap-1 transition-colors cursor-pointer ${
                showGrid ? 'text-[#38bdf8] font-medium' : 'hover:text-[#e6edf7]'
              }`}
              title="Toggle Studio Grid (G)"
            >
              <Grid3x3 className="w-3 h-3" />
              <span>Grid</span>
            </button>

            <button
              type="button"
              disabled={!result}
              onClick={() =>
                onChangeDisplayMode(
                  displayMode === 'deviation-heatmap' ? 'retopo-shaded' : 'deviation-heatmap'
                )
              }
              className={`flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                displayMode === 'deviation-heatmap'
                  ? 'text-[#f59e0b] font-medium'
                  : 'hover:text-[#e6edf7]'
              }`}
              title="Toggle Surface Deviation Heatmap"
            >
              <Flame className="w-3 h-3" />
              <span>Heatmap</span>
            </button>

            <button
              type="button"
              onClick={() => viewportRef.current?.setCameraPreset('fit', true)}
              className="flex items-center gap-1 hover:text-[#e6edf7] transition-colors cursor-pointer"
              title="Frame Model (F)"
            >
              <Focus className="w-3 h-3" />
              <span>Fit</span>
            </button>

            <button
              type="button"
              onClick={onOpenGuideModal}
              className="flex items-center gap-1 hover:text-[#e6edf7] transition-colors cursor-pointer"
              title="Engine Info & Keyboard Shortcuts"
            >
              <BookOpen className="w-3 h-3" />
              <span>Guide</span>
            </button>
          </div>
        </div>
      )}

      {/* Non-Blocking Worker Progress Overlay */}
      {progress.active && (
        <div className="absolute bottom-3 left-3 right-3 z-30 bg-[#111622]/96 border border-[#f59e0b]/60 p-3.5 shadow-2xl space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[#e6edf7] flex items-center gap-2">
                <span className="text-[#38bdf8] font-mono">
                  Stage {progress.stageIndex}/{progress.stageTotal}
                </span>
                {progress.partProgress && (
                  <span className="text-[11px] font-normal text-[#a5b4c8] truncate">
                    {progress.partProgress}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#a5b4c8] truncate mt-0.5">{progress.message}</div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] text-[#e6edf7] tabular-nums">
                {formatDuration(progress.elapsedMs)}
              </span>
              <button
                type="button"
                onClick={onCancelProcessing}
                className="px-2.5 py-1 bg-[#f59e0b]/15 hover:bg-[#f59e0b]/25 text-[#fca5a5] border border-[#f59e0b]/55 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Cancel</span>
              </button>
            </div>
          </div>

          <div className="h-1.5 w-full bg-[#151b29] overflow-hidden">
            {progress.progress !== null ? (
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${Math.max(4, Math.min(100, Math.round(progress.progress * 100)))}%`,
                  background: 'linear-gradient(90deg, #38bdf8 0%, #34d399 50%, #f59e0b 100%)',
                }}
              />
            ) : (
              <div className="h-full w-1/3 bg-[#38bdf8] animate-pulse" />
            )}
          </div>
        </div>
      )}
    </section>
  );
};
