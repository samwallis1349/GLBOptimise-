import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Grid2X2,
  Pause,
  Play,
  RotateCcw,
  Shirt,
  Upload,
} from 'lucide-react';
import { CutoutSettings, SpriteFrame, StageTool } from '../types/cutout';
import { SAMPLE_PRESETS } from '../utils/sampleAssets';

interface CenterLensPanelProps {
  activePresetId: string | null;
  assetName: string;
  onSelectPreset: (presetId: string) => void;
  onUploadFile: (file: File) => void;
  processedCanvas: HTMLCanvasElement | null;
  frames: SpriteFrame[];
  selectedFrameId: string | null;
  onSelectFrame: (id: string | null) => void;
  onToggleFrameIncluded: (id: string) => void;
  onDownloadSingleFrame: (frame: SpriteFrame) => void;
  onOpenInMerchTool: (preferredFrameId: string | null) => void;
  settings: CutoutSettings;
  onUpdateSettings: (patch: Partial<CutoutSettings>) => void;
  onResetKeying: () => void;
  activeTool: StageTool;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  pixelated: boolean;
}

export const CenterLensPanel: React.FC<CenterLensPanelProps> = ({
  activePresetId,
  assetName,
  onSelectPreset,
  onUploadFile,
  processedCanvas,
  frames,
  selectedFrameId,
  onSelectFrame,
  onToggleFrameIncluded,
  onDownloadSingleFrame,
  onOpenInMerchTool,
  settings,
  onUpdateSettings,
  onResetKeying,
  activeTool,
  brushSize,
  onBrushSizeChange,
  pixelated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [displayMode, setDisplayMode] = useState<'lens' | 'grid'>('lens');
  const [cursorIndex, setCursorIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const includedFrames = useMemo(() => frames.filter((f) => f.included), [frames]);

  // Keep cursor synced if user clicks a bounding box on the left stage
  useEffect(() => {
    if (!selectedFrameId) return;
    const idx = frames.findIndex((f) => f.id === selectedFrameId);
    if (idx >= 0) {
      setCursorIndex(idx);
      setIsPlaying(false);
    }
  }, [selectedFrameId, frames]);

  useEffect(() => {
    if (cursorIndex >= frames.length) {
      setCursorIndex(0);
    }
  }, [frames.length, cursorIndex]);

  // Optional animated loop inside the circular Lens
  useEffect(() => {
    if (!isPlaying || includedFrames.length <= 1) return;
    const timer = window.setInterval(() => {
      setCursorIndex((prev) => (prev + 1) % includedFrames.length);
    }, 125);
    return () => window.clearInterval(timer);
  }, [isPlaying, includedFrames.length]);

  const activeFrame = useMemo(() => {
    if (isPlaying && includedFrames.length > 0) {
      return includedFrames[cursorIndex % includedFrames.length];
    }
    if (frames.length > 0) {
      return frames[cursorIndex % frames.length];
    }
    return null;
  }, [isPlaying, includedFrames, frames, cursorIndex]);

  // Render active frame inside the Asset Bench circular obsidian Lens dome
  useEffect(() => {
    if (displayMode !== 'lens') return;
    const canvas = lensCanvasRef.current;
    if (!canvas || !processedCanvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 240;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = !pixelated;

    if (!activeFrame) return;

    const maxW = frames.reduce((m, f) => Math.max(m, f.width), activeFrame.width);
    const maxH = frames.reduce((m, f) => Math.max(m, f.height), activeFrame.height);
    const pad = 28;
    const scale = Math.min((size - pad * 2) / Math.max(1, maxW), (size - pad * 2) / Math.max(1, maxH));
    const drawW = Math.round(activeFrame.width * scale);
    const drawH = Math.round(activeFrame.height * scale);
    const dx = Math.floor((size - drawW) / 2);
    const dy = Math.floor((size - drawH) / 2);

    ctx.drawImage(
      processedCanvas,
      activeFrame.x,
      activeFrame.y,
      activeFrame.width,
      activeFrame.height,
      dx,
      dy,
      drawW,
      drawH
    );
  }, [displayMode, processedCanvas, activeFrame, frames, pixelated]);

  const stepFrame = (delta: number) => {
    if (frames.length === 0) return;
    setIsPlaying(false);
    const nextIdx = (cursorIndex + delta + frames.length) % frames.length;
    setCursorIndex(nextIdx);
    onSelectFrame(frames[nextIdx].id);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const handlePresetDropdown = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    if (val && val !== '__custom__') {
      onSelectPreset(val);
    }
  };

  return (
    <section
      aria-label="Frame lens inspector and keying controls"
      className="flex flex-col gap-3 min-h-0 h-full"
    >
      {/* Top Row: CUT FRAMES 1/4 | Preset Selector | Lens / Grid Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-white whitespace-nowrap">
            CUT FRAMES
          </h2>
          <span className="font-mono text-xs font-bold text-[#F5C14E] tabular-nums">
            {frames.length > 0 ? `${(cursorIndex % frames.length) + 1}/${frames.length}` : '0/0'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-1 justify-end min-w-0">
          <select
            aria-label="Choose sample sprite sheet"
            value={activePresetId ?? '__custom__'}
            onChange={handlePresetDropdown}
            className="max-w-[168px] truncate px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#273044] text-xs font-medium text-[#E2E8F0] focus:outline-none focus:border-[#D49B2A] cursor-pointer"
          >
            {!activePresetId && (
              <option value="__custom__">{assetName}</option>
            )}
            {SAMPLE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="flex items-center p-0.5 rounded-lg bg-[#090C12] border border-[#232B3C] shrink-0">
            <button
              type="button"
              onClick={() => setDisplayMode('lens')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border ${
                displayMode === 'lens'
                  ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                  : 'border-transparent text-[#8D99AE] hover:text-white'
              }`}
            >
              <Eye className="w-3 h-3" aria-hidden="true" />
              <span>Lens</span>
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('grid')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border ${
                displayMode === 'grid'
                  ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                  : 'border-transparent text-[#8D99AE] hover:text-white'
              }`}
            >
              <Grid2X2 className="w-3 h-3" aria-hidden="true" />
              <span>Grid</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Circular Lens or Thumbnail Grid Card */}
      <div className="flex-1 min-h-[260px] rounded-xl bg-[#0A0E16] border border-[#232B3C] p-4 flex flex-col justify-between relative overflow-hidden">
        {displayMode === 'lens' ? (
          <>
            <div className="flex-1 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => stepFrame(-1)}
                disabled={frames.length <= 1}
                aria-label="Previous cut frame"
                className="w-9 h-9 rounded-full bg-[#131823] border border-[#283145] hover:border-[#D49B2A] text-[#C8D1E2] hover:text-[#F5C14E] flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Signature Asset Bench Circular Dark Glass Lens */}
              <div className="relative w-[196px] h-[196px] sm:w-[216px] sm:h-[216px] rounded-full ab-lens-dome border border-white/12 flex items-center justify-center overflow-hidden shrink-0">
                {activeFrame ? (
                  <canvas
                    ref={lensCanvasRef}
                    className={`w-[176px] h-[176px] sm:w-[192px] sm:h-[192px] object-contain ${
                      pixelated ? 'pixelated' : ''
                    }`}
                  />
                ) : (
                  <span className="text-xs text-[#6B778F]">No frame</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => stepFrame(1)}
                disabled={frames.length <= 1}
                aria-label="Next cut frame"
                className="w-9 h-9 rounded-full bg-[#131823] border border-[#283145] hover:border-[#D49B2A] text-[#C8D1E2] hover:text-[#F5C14E] flex items-center justify-center transition-colors disabled:opacity-30 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom footer inside Lens Card */}
            <div className="pt-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-[#F5C14E] truncate">
                  {activeFrame ? activeFrame.name : 'No cutout'}
                </span>
                {activeFrame && (
                  <span className="font-mono text-[11px] text-[#7D89A0] tabular-nums">
                    {activeFrame.width}×{activeFrame.height}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {includedFrames.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#283145] hover:border-[#D49B2A] text-[11px] text-[#C8D1E2] hover:text-[#F5C14E] cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                )}
                {activeFrame && (
                  <button
                    type="button"
                    onClick={() => onDownloadSingleFrame(activeFrame)}
                    title="Download this frame as PNG"
                    className="inline-flex items-center gap-1 text-[11px] text-[#7D89A0] hover:text-[#F5C14E] cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>PNG</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Grid Mode: Compact Scrollable Frame Contact Cards */
          <div className="flex-1 overflow-y-auto studio-scroll pr-1">
            {frames.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#7D89A0]">
                No frames detected
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {frames.map((frame, i) => (
                  <MiniGridFrameCard
                    key={frame.id}
                    frame={frame}
                    processedCanvas={processedCanvas}
                    pixelated={pixelated}
                    isSelected={frame.id === selectedFrameId || i === cursorIndex}
                    onSelect={() => {
                      setCursorIndex(i);
                      onSelectFrame(frame.id);
                    }}
                    onToggle={() => onToggleFrameIncluded(frame.id)}
                    onDownload={() => onDownloadSingleFrame(frame)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Signature Asset Bench Gradient Sliders Card */}
      <div className="rounded-xl bg-[#0C111B] border border-[#232B3C] px-4 py-3 space-y-2.5 shrink-0">
        {/* Tolerance Row */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-[#9AA5B8] w-[72px] shrink-0">Tolerance</span>
          <input
            type="range"
            min={0}
            max={160}
            value={settings.tolerance}
            onChange={(e) => onUpdateSettings({ tolerance: Number(e.target.value) })}
            className="ab-slider flex-1"
            aria-label="Color tolerance"
          />
          <span className="font-mono text-xs font-bold text-[#F5C14E] tabular-nums w-8 text-right">
            {settings.tolerance}
          </span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ invertMask: !settings.invertMask })}
            className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
              settings.invertMask
                ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                : 'border-[#273044] text-[#9AA5B8] hover:text-white'
            }`}
          >
            Invert
          </button>
          <button
            type="button"
            onClick={onResetKeying}
            title="Reset keying sliders"
            className="p-1 rounded border border-[#273044] text-[#9AA5B8] hover:text-[#F5C14E] hover:border-[#D49B2A] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        {/* Softness + Spill Row */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8A96AC] w-14 shrink-0">Softness</span>
            <input
              type="range"
              min={0}
              max={50}
              value={settings.softness}
              onChange={(e) => onUpdateSettings({ softness: Number(e.target.value) })}
              className="ab-slider flex-1"
              aria-label="Edge softness"
            />
            <span className="font-mono text-[11px] text-[#F5C14E] tabular-nums w-6 text-right">
              {settings.softness}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8A96AC] w-10 shrink-0">Spill</span>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.decontaminate}
              onChange={(e) => onUpdateSettings({ decontaminate: Number(e.target.value) })}
              className="ab-slider flex-1"
              aria-label="Spill removal"
            />
            <span className="font-mono text-[11px] text-[#F5C14E] tabular-nums w-7 text-right">
              {settings.decontaminate}%
            </span>
          </div>
        </div>

        {/* Edge Choke + Brush Radius (when erasing/restoring) or Dust Cutoff */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8A96AC] w-14 shrink-0">Choke</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={1}
              value={settings.choke}
              onChange={(e) => onUpdateSettings({ choke: Number(e.target.value) })}
              className="ab-slider flex-1"
              aria-label="Edge choke"
            />
            <span className="font-mono text-[11px] text-[#F5C14E] tabular-nums w-6 text-right">
              {settings.choke > 0 ? `+${settings.choke}` : settings.choke}
            </span>
          </div>

          {activeTool === 'erase' || activeTool === 'restore' ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#F5C14E] w-10 shrink-0">Brush</span>
              <input
                type="range"
                min={2}
                max={64}
                value={brushSize}
                onChange={(e) => onBrushSizeChange(Number(e.target.value))}
                className="ab-slider flex-1"
                aria-label="Brush radius"
              />
              <span className="font-mono text-[11px] text-[#F5C14E] tabular-nums w-7 text-right">
                {brushSize}px
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#8A96AC] w-10 shrink-0">Dust</span>
              <input
                type="range"
                min={0}
                max={40}
                value={settings.alphaCutoff}
                onChange={(e) => onUpdateSettings({ alphaCutoff: Number(e.target.value) })}
                className="ab-slider flex-1"
                aria-label="Alpha dust cutoff"
              />
              <span className="font-mono text-[11px] text-[#F5C14E] tabular-nums w-7 text-right">
                {settings.alphaCutoff}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Upload Drop Strip (exact match to "Drop your own image... [Upload Image]") */}
      <div className="rounded-xl bg-[#0D111A] border border-dashed border-[#D49B2A]/45 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <p className="text-xs text-[#A3AFC4] truncate">
            Drop your own image (PNG / JPG / WebP)
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F44D4D] hover:bg-[#FF5F5F] text-white text-xs font-semibold shadow-[0_4px_14px_rgba(244,77,77,0.3)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Upload Image</span>
        </button>
      </div>

      {/* Subtle in-tool Merch Tool handoff bar */}
      <button
        type="button"
        onClick={() => onOpenInMerchTool(activeFrame?.id ?? selectedFrameId)}
        className="w-full group flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#090C13]/85 hover:bg-[#121722] border border-[#1E2535] hover:border-[#D49B2A]/55 text-[11px] transition-colors shrink-0 cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 text-[#9AA5B8] group-hover:text-[#F5C14E] transition-colors truncate">
          <Shirt className="w-3 h-3 text-[#D49B2A] shrink-0" aria-hidden="true" />
          <span className="truncate">Import individual graphics to Merch Tool</span>
        </span>
        <ArrowUpRight
          className="w-3 h-3 text-[#7D89A0] group-hover:text-[#F5C14E] transition-colors shrink-0"
          aria-hidden="true"
        />
      </button>
    </section>
  );
};

interface MiniGridFrameCardProps {
  frame: SpriteFrame;
  processedCanvas: HTMLCanvasElement | null;
  pixelated: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onDownload: () => void;
}

const MiniGridFrameCard: React.FC<MiniGridFrameCardProps> = ({
  frame,
  processedCanvas,
  pixelated,
  isSelected,
  onSelect,
  onToggle,
  onDownload,
}) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = thumbRef.current;
    if (!c || !processedCanvas) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const size = 84;
    c.width = size;
    c.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = !pixelated;

    const pad = 6;
    const scale = Math.min((size - pad * 2) / Math.max(1, frame.width), (size - pad * 2) / Math.max(1, frame.height));
    const dw = Math.max(1, Math.round(frame.width * scale));
    const dh = Math.max(1, Math.round(frame.height * scale));
    ctx.drawImage(
      processedCanvas,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      Math.floor((size - dw) / 2),
      Math.floor((size - dh) / 2),
      dw,
      dh
    );
  }, [processedCanvas, frame, pixelated]);

  return (
    <div
      className={`group rounded-lg border overflow-hidden transition-colors ${
        isSelected
          ? 'border-[#D49B2A] bg-[#1A150E]'
          : 'border-[#232B3C] bg-[#0D111A] hover:border-[#394561]'
      } ${!frame.included ? 'opacity-45' : ''}`}
    >
      <div
        onClick={onSelect}
        className="relative aspect-square bg-checker-sm-dark flex items-center justify-center cursor-pointer"
      >
        <canvas ref={thumbRef} className={`w-full h-full object-contain ${pixelated ? 'pixelated' : ''}`} />
        <input
          type="checkbox"
          checked={frame.included}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
          aria-label={`Include frame ${frame.index + 1}`}
          className="absolute top-1 left-1 w-3.5 h-3.5 accent-[#E5A93C] cursor-pointer"
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          title="Download PNG"
          className="absolute top-1 right-1 p-1 rounded bg-[#0B0F17]/90 text-[#F5C14E] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Download className="w-2.5 h-2.5" />
        </button>
      </div>
      <div className="px-1.5 py-1 flex items-center justify-between text-[10px] font-mono tabular-nums border-t border-[#1D2434]">
        <span className="text-[#F5C14E] font-bold">{String(frame.index + 1).padStart(2, '0')}</span>
        <span className="text-[#8A96AC]">
          {frame.width}×{frame.height}
        </span>
      </div>
    </div>
  );
};
