import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eraser,
  Grid3X3,
  Hand,
  Maximize2,
  Paintbrush,
  Pipette,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import {
  BackdropMode,
  LoadedAsset,
  ProcessStats,
  SpriteFrame,
  StageTool,
  ViewMode,
} from '../types/cutout';
import { rgbToHex } from '../utils/imageProcessor';

interface CutoutStagePanelProps {
  asset: LoadedAsset;
  processedCanvas: HTMLCanvasElement | null;
  alphaCanvas: HTMLCanvasElement | null;
  fringeCanvas: HTMLCanvasElement | null;
  frames: SpriteFrame[];
  selectedFrameId: string | null;
  onSelectFrame: (frameId: string | null) => void;
  stats: ProcessStats | null;
  activeTool: StageTool;
  onSelectTool: (tool: StageTool) => void;
  brushSize: number;
  onPickColor: (x: number, y: number, addMultiple: boolean) => void;
  onBrushStroke: (points: { x: number; y: number }[], mode: 'erase' | 'restore', commit: boolean) => void;
  onDropFile: (file: File) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  backdrop: BackdropMode;
  pixelated: boolean;
  onPixelatedChange: (val: boolean) => void;
  showFrameBoxes: boolean;
  onShowFrameBoxesChange: (val: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  hasManualEdits: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearManualEdits: () => void;
}

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'result', label: 'Cutout' },
  { id: 'split', label: 'Split' },
  { id: 'original', label: 'Original' },
  { id: 'alpha', label: 'Matte' },
  { id: 'fringe', label: 'Fringe' },
];

export const CutoutStagePanel: React.FC<CutoutStagePanelProps> = ({
  asset,
  processedCanvas,
  alphaCanvas,
  fringeCanvas,
  frames,
  selectedFrameId,
  onSelectFrame,
  stats,
  activeTool,
  onSelectTool,
  brushSize,
  onPickColor,
  onBrushStroke,
  onDropFile,
  viewMode,
  onViewModeChange,
  backdrop,
  pixelated,
  onPixelatedChange,
  showFrameBoxes,
  onShowFrameBoxesChange,
  canUndo,
  canRedo,
  hasManualEdits,
  onUndo,
  onRedo,
  onClearManualEdits,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [splitRatio, setSplitRatio] = useState<number>(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });
  const strokePointsRef = useRef<{ x: number; y: number }[]>([]);

  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    hex: string;
    alpha: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const fitToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const availW = Math.max(160, rect.width - 56);
    const availH = Math.max(160, rect.height - 156);
    const scale = Math.min(availW / asset.width, availH / asset.height, 4);
    const niceScale = scale >= 1 ? Math.max(1, Math.floor(scale * 2) / 2) : Number(scale.toFixed(2));
    setZoom(Math.max(0.15, Math.min(6, niceScale)));
    setPan({ x: 0, y: -12 });
  }, [asset.width, asset.height]);

  useEffect(() => {
    fitToViewport();
  }, [asset.id, fitToViewport]);

  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    canvas.width = asset.width;
    canvas.height = asset.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, asset.width, asset.height);
    ctx.imageSmoothingEnabled = !pixelated;

    const activeResult = processedCanvas ?? asset.sourceCanvas;

    if (viewMode === 'original') {
      ctx.drawImage(asset.sourceCanvas, 0, 0);
    } else if (viewMode === 'alpha' && alphaCanvas) {
      ctx.drawImage(alphaCanvas, 0, 0);
    } else if (viewMode === 'fringe' && fringeCanvas) {
      ctx.drawImage(fringeCanvas, 0, 0);
    } else if (viewMode === 'split') {
      const splitX = Math.round(asset.width * splitRatio);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, asset.height);
      ctx.clip();
      ctx.drawImage(asset.sourceCanvas, 0, 0);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, asset.width - splitX, asset.height);
      ctx.clip();
      ctx.drawImage(activeResult, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(activeResult, 0, 0);
    }
  }, [asset, processedCanvas, alphaCanvas, fringeCanvas, viewMode, splitRatio, pixelated]);

  const getImageCoords = (e: React.PointerEvent | React.MouseEvent): { x: number; y: number } | null => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * asset.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * asset.height);
    if (x < 0 || y < 0 || x >= asset.width || y >= asset.height) return null;
    return { x, y };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom((prev) => Math.max(0.15, Math.min(12, Number((prev * factor).toFixed(3)))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (isDraggingSplit) return;

    if (e.button === 1 || activeTool === 'pan' || e.altKey) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      return;
    }

    if (e.button !== 0) return;
    const pt = getImageCoords(e);
    if (!pt) return;

    if (activeTool === 'eyedropper') {
      onPickColor(pt.x, pt.y, e.shiftKey);
    } else if (activeTool === 'erase' || activeTool === 'restore') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDrawing(true);
      strokePointsRef.current = [pt];
      onBrushStroke([pt], activeTool, false);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isDraggingSplit) {
      const canvas = displayCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
        setSplitRatio(ratio);
      }
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
      return;
    }

    const pt = getImageCoords(e);
    if (pt) {
      const idx = (pt.y * asset.width + pt.x) * 4;
      const d = asset.sourceImageData.data;
      const hex = rgbToHex(d[idx], d[idx + 1], d[idx + 2]);
      const processedAlpha = processedCanvas
        ? processedCanvas.getContext('2d')?.getImageData(pt.x, pt.y, 1, 1).data[3] ?? d[idx + 3]
        : d[idx + 3];

      setHoverInfo({
        x: pt.x,
        y: pt.y,
        hex,
        alpha: processedAlpha,
        clientX: e.clientX,
        clientY: e.clientY,
      });

      if (isDrawing && (activeTool === 'erase' || activeTool === 'restore')) {
        const last = strokePointsRef.current[strokePointsRef.current.length - 1];
        if (!last || last.x !== pt.x || last.y !== pt.y) {
          const segment = last ? [last, pt] : [pt];
          strokePointsRef.current.push(pt);
          onBrushStroke(segment, activeTool, false);
        }
      }
    } else {
      setHoverInfo(null);
    }
  };

  const handlePointerUp = () => {
    if (isDraggingSplit) setIsDraggingSplit(false);
    if (isPanning) setIsPanning(false);
    if (isDrawing && (activeTool === 'erase' || activeTool === 'restore')) {
      setIsDrawing(false);
      onBrushStroke(strokePointsRef.current, activeTool, true);
      strokePointsRef.current = [];
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onDropFile(file);
    }
  };

  const backdropClass = (() => {
    switch (backdrop) {
      case 'checker-dark':
        return 'bg-checker-dark';
      case 'checker-light':
        return 'bg-checker-light';
      case 'white':
        return 'bg-[#F4F5F7]';
      case 'black':
        return 'bg-[#090A0D]';
      case 'heather':
        return 'bg-[#464F5E]';
      case 'chroma':
        return 'bg-[#1F513B]';
    }
  })();

  const cursorStyle =
    isPanning || activeTool === 'pan'
      ? isPanning
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : activeTool === 'eyedropper'
      ? 'cursor-crosshair'
      : 'cursor-none';

  const transparentPct = stats ? Math.round(stats.transparentRatio * 100) : 0;
  const cleanTitle = asset.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');

  return (
    <section
      aria-label="Cutout workbench stage"
      className="relative flex flex-col min-h-[540px] lg:min-h-0 h-full rounded-xl border border-[#D49B2A]/35 ab-stage-ambient overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Top-Left Info Plate (matching Asset Bench "Premium T-Shirt / £15.00 · L · Jet Black") */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-20 rounded-lg bg-[#0B0F17]/90 border border-[#232A3B] px-3.5 py-2 backdrop-blur-xs max-w-[60%]">
        <div className="font-display text-sm font-bold text-white capitalize truncate">
          {cleanTitle}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap">
          <span className="font-semibold text-[#F5C14E]">{transparentPct}% clear</span>
          <span className="text-[#566178]">·</span>
          <span className="text-[#9AA5B8]">
            {asset.width}×{asset.height}
          </span>
          <span className="text-[#566178]">·</span>
          <span className="text-[#9AA5B8]">{frames.length}f</span>
        </div>
      </div>

      {/* Top-Right Amber Status Plate (matching "Studio Photo · Scroll zoom") */}
      <div className="pointer-events-none absolute top-3.5 right-3.5 z-20 rounded-lg bg-[#0D111A]/90 border border-[#D49B2A]/50 px-3 py-1.5 backdrop-blur-xs">
        <span className="font-mono text-[11px] text-[#F5C14E] whitespace-nowrap">
          {hoverInfo ? `${hoverInfo.hex} · ${hoverInfo.x},${hoverInfo.y}` : 'Live Cutout · Scroll zoom'}
        </span>
      </div>

      {/* Interactive Canvas Viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverInfo(null);
          handlePointerUp();
        }}
        className={`flex-1 relative overflow-hidden flex items-center justify-center select-none touch-none ${cursorStyle}`}
      >
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            width: asset.width,
            height: asset.height,
          }}
          className={`relative shrink-0 shadow-[0_18px_48px_rgba(0,0,0,0.65)] ring-1 ring-white/15 ${backdropClass}`}
        >
          <canvas
            ref={displayCanvasRef}
            width={asset.width}
            height={asset.height}
            className={`block w-full h-full ${pixelated ? 'pixelated' : ''}`}
          />

          {/* Detected Sprite Frame Bounding Boxes */}
          {showFrameBoxes && viewMode !== 'original' && (
            <div className="absolute inset-0 pointer-events-none">
              {frames.map((frame) => {
                const isSelected = frame.id === selectedFrameId;
                const borderWidth = Math.max(1, 1.5 / zoom);
                return (
                  <div
                    key={frame.id}
                    style={{
                      left: frame.x,
                      top: frame.y,
                      width: frame.width,
                      height: frame.height,
                      borderWidth,
                    }}
                    className={`absolute transition-colors ${
                      !frame.included
                        ? 'border-dashed border-slate-500/70'
                        : isSelected
                        ? 'border-[#F44D4D] bg-[#F44D4D]/10'
                        : 'border-[#E5A93C]/85'
                    }`}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectFrame(isSelected ? null : frame.id);
                      }}
                      style={{
                        transform: `scale(${1 / zoom})`,
                        transformOrigin: 'top left',
                      }}
                      className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 text-[10px] font-mono font-bold leading-none cursor-pointer ${
                        !frame.included
                          ? 'bg-slate-600 text-white'
                          : isSelected
                          ? 'bg-[#F44D4D] text-white'
                          : 'bg-[#19150E]/90 text-[#F5C14E] border border-[#D49B2A]/60 hover:bg-[#F44D4D] hover:text-white'
                      }`}
                    >
                      {String(frame.index + 1).padStart(2, '0')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Split-Comparison Curtain */}
          {viewMode === 'split' && (
            <div
              style={{ left: `${splitRatio * 100}%` }}
              className="absolute top-0 bottom-0 -ml-px w-[2px] bg-[#E5A93C] pointer-events-none z-20"
            >
              <button
                type="button"
                aria-label="Drag comparison divider"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  setIsDraggingSplit(true);
                }}
                onPointerMove={(e) => {
                  if (!isDraggingSplit) return;
                  e.stopPropagation();
                  const canvas = displayCanvasRef.current;
                  if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    const ratio = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
                    setSplitRatio(ratio);
                  }
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setIsDraggingSplit(false);
                }}
                style={{ transform: `translate(-50%, -50%) scale(${1 / zoom})` }}
                className="pointer-events-auto absolute top-1/2 left-1/2 w-8 h-8 rounded-full bg-[#19150E] border-2 border-[#E5A93C] shadow-lg flex items-center justify-center cursor-ew-resize text-[#F5C14E] text-[10px] font-bold"
              >
                ‹›
              </button>
            </div>
          )}
        </div>

        {/* Custom Brush Cursor Ring */}
        {hoverInfo && (activeTool === 'erase' || activeTool === 'restore') && (
          <div
            style={{
              left: hoverInfo.clientX,
              top: hoverInfo.clientY,
              width: Math.max(8, brushSize * 2 * zoom),
              height: Math.max(8, brushSize * 2 * zoom),
              transform: 'translate(-50%, -50%)',
            }}
            className={`fixed pointer-events-none z-40 rounded-full border-2 ${
              activeTool === 'erase'
                ? 'border-[#F44D4D] bg-[#F44D4D]/15'
                : 'border-[#E5A93C] bg-[#E5A93C]/15'
            }`}
          />
        )}

        {/* Drag-and-drop overlay */}
        {isDragOver && (
          <div className="absolute inset-3 rounded-xl border-2 border-dashed border-[#E5A93C] bg-[#0B0F17]/90 flex items-center justify-center z-40 pointer-events-none">
            <div className="text-center space-y-1">
              <p className="font-display text-sm font-bold text-[#F5C14E]">
                Drop image into Asset Bench Cutout
              </p>
              <p className="text-xs text-[#9AA5B8]">
                PNG, JPG, WebP, or GIF · Processed locally
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Floating Bottom Control Dock (exact Asset Bench 2-row dark amber-bordered capsule) */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 max-w-[94%] rounded-xl bg-[#0B0F17]/95 border border-[#D49B2A]/45 px-2.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.75)] backdrop-blur-sm space-y-1.5">
        {/* Row 1: View Modes + Fit/Zoom */}
        <div className="flex items-center justify-center gap-1 flex-wrap">
          {VIEW_MODES.map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onViewModeChange(m.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer border ${
                  active
                    ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                    : 'border-transparent text-[#9AA5B8] hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}

          <span className="w-px h-3.5 bg-[#252D3F] mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={fitToViewport}
            title="Fit artwork to stage"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono tabular-nums text-[#A9B4C9] hover:text-[#F5C14E] cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            <span>{Math.round(zoom * 100)}%</span>
          </button>
        </div>

        {/* Row 2: Tools (Pick / Erase / Keep / Pan) + Bounds + Pixel + Undo/Redo */}
        <div className="flex items-center justify-center gap-1.5 pt-1 border-t border-[#1D2433] flex-wrap">
          {(
            [
              { id: 'eyedropper', label: 'Pick', icon: Pipette },
              { id: 'erase', label: 'Erase', icon: Eraser },
              { id: 'restore', label: 'Keep', icon: Paintbrush },
              { id: 'pan', label: 'Pan', icon: Hand },
            ] as const
          ).map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'text-[#F5C14E] bg-[#241D11]/80'
                    : 'text-[#8D99AE] hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" aria-hidden="true" />
                <span>{tool.label}</span>
              </button>
            );
          })}

          <span className="w-px h-3 bg-[#252D3F]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onShowFrameBoxesChange(!showFrameBoxes)}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
              showFrameBoxes ? 'text-[#F5C14E]' : 'text-[#7C879C] hover:text-white'
            }`}
          >
            <Grid3X3 className="w-3 h-3" aria-hidden="true" />
            <span>Bounds</span>
          </button>

          <button
            type="button"
            onClick={() => onPixelatedChange(!pixelated)}
            className={`px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
              pixelated ? 'text-[#F5C14E]' : 'text-[#7C879C] hover:text-white'
            }`}
          >
            Pixel
          </button>

          {(canUndo || canRedo || hasManualEdits) && (
            <>
              <span className="w-px h-3 bg-[#252D3F]" aria-hidden="true" />
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo brush stroke"
                className="p-0.5 text-[#9AA5B8] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo brush stroke"
                className="p-0.5 text-[#9AA5B8] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Redo2 className="w-3 h-3" />
              </button>
              {hasManualEdits && (
                <button
                  type="button"
                  onClick={onClearManualEdits}
                  title="Clear manual brush edits"
                  className="p-0.5 text-[#9AA5B8] hover:text-[#F44D4D] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
