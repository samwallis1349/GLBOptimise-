import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Layers,
  Move,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Shirt,
  SkipBack,
  SkipForward,
  Square,
} from 'lucide-react';
import { GarmentPreviewTone, SpriteFrame } from '../types/cutout';
import {
  GARMENT_CATEGORIES,
  GARMENT_PRESETS,
  GarmentCategory,
  GarmentPresetKey,
  MERCH_COLOR_SWATCHES,
  MOCKUP_BACKDROPS,
  MockupBackdropId,
  MockupPlacement,
  PhotorealGarmentRenderer,
} from '../utils/garmentMockupEngine';
import { triggerBlobDownload } from '../utils/imageProcessor';

interface AnimateWorkspaceViewProps {
  processedCanvas: HTMLCanvasElement | null;
  frames: SpriteFrame[];
  selectedFrameId: string | null;
  assetName: string;
  activePresetId: string | null;
  pixelated: boolean;
  garmentTone: GarmentPreviewTone;
  onGarmentToneChange: (tone: GarmentPreviewTone) => void;
  onOpenInMerchTool: (preferredFrameId: string | null) => void;
}

const DEFAULT_PLACEMENT: MockupPlacement = {
  scale: 0.96,
  offsetX: 0,
  offsetY: 0,
};

export const AnimateWorkspaceView: React.FC<AnimateWorkspaceViewProps> = ({
  processedCanvas,
  frames,
  selectedFrameId,
  assetName,
  activePresetId,
  pixelated,
  garmentTone,
  onGarmentToneChange,
  onOpenInMerchTool,
}) => {
  const activeFrames = useMemo(() => frames.filter((f) => f.included), [frames]);

  // Separate canvases for WebGL photoreal garment stage & 2D Alpha Grid stage
  const mockupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PhotorealGarmentRenderer | null>(null);
  const artworkScratchRef = useRef<HTMLCanvasElement | null>(null);

  const isAnimationPreset = activePresetId === 'knight-run' || activePresetId === 'drone-hover';
  const [isPlaying, setIsPlaying] = useState<boolean>(isAnimationPreset);
  const [fps, setFps] = useState(10);
  const [pingPong, setPingPong] = useState(false);
  const [onionSkin, setOnionSkin] = useState(false);
  const [stageMode, setStageMode] = useState<'merch-tee' | 'checker'>('merch-tee');

  // Merch Studio photoreal garment controls
  const [garmentCategory, setGarmentCategory] = useState<GarmentCategory>('tshirt');
  const [presetKey, setPresetKey] = useState<GarmentPresetKey>('tshirt:ghost');
  const [backdropId, setBackdropId] = useState<MockupBackdropId>('obsidian');
  const [placement, setPlacement] = useState<MockupPlacement>(DEFAULT_PLACEMENT);
  const [movePrintMode, setMovePrintMode] = useState(false);
  const [presetReady, setPresetReady] = useState(false);
  const [isDownloadingMockup, setIsDownloadingMockup] = useState(false);
  const [lightShift, setLightShift] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);

  const [frameCursor, setFrameCursor] = useState(() => {
    if (!selectedFrameId) return 0;
    const idx = activeFrames.findIndex((f) => f.id === selectedFrameId);
    return idx >= 0 ? idx : 0;
  });
  const dirRef = useRef<1 | -1>(1);

  useEffect(() => {
    if (selectedFrameId) {
      const idx = activeFrames.findIndex((f) => f.id === selectedFrameId);
      if (idx >= 0) {
        setFrameCursor(idx);
        dirRef.current = 1;
        return;
      }
    }
    setFrameCursor((prev) => (activeFrames.length > 0 ? prev % activeFrames.length : 0));
    dirRef.current = 1;
  }, [activeFrames, selectedFrameId]);

  useEffect(() => {
    setIsPlaying(activePresetId === 'knight-run' || activePresetId === 'drone-hover');
  }, [activePresetId]);

  useEffect(() => {
    if (!isPlaying || activeFrames.length <= 1) return;
    const ms = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      setFrameCursor((prev) => {
        if (!pingPong) {
          return (prev + 1) % activeFrames.length;
        }
        const next = prev + dirRef.current;
        if (next >= activeFrames.length - 1) {
          dirRef.current = -1;
          return activeFrames.length - 1;
        }
        if (next <= 0) {
          dirRef.current = 1;
          return 0;
        }
        return next;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [isPlaying, fps, pingPong, activeFrames.length]);

  const currentFrame = activeFrames[frameCursor % Math.max(1, activeFrames.length)] ?? null;
  const prevFrame =
    activeFrames.length > 1
      ? activeFrames[(frameCursor - 1 + activeFrames.length) % activeFrames.length]
      : null;

  const activePreset = GARMENT_PRESETS[presetKey] ?? GARMENT_PRESETS['tshirt:ghost'];
  const activeSwatch =
    MERCH_COLOR_SWATCHES.find((s) => s.id === garmentTone) ?? MERCH_COLOR_SWATCHES[0];
  const activeBackdrop =
    MOCKUP_BACKDROPS.find((b) => b.id === backdropId) ?? MOCKUP_BACKDROPS[0];
  const categoryObj =
    GARMENT_CATEGORIES.find((c) => c.id === garmentCategory) ?? GARMENT_CATEGORIES[0];

  // Build square-padded artwork canvas for the currently active frame (prevents aspect distortion on garment)
  const buildArtworkCanvas = useCallback((): HTMLCanvasElement | null => {
    if (!processedCanvas || !currentFrame) return null;
    let scratch = artworkScratchRef.current;
    if (!scratch) {
      scratch = document.createElement('canvas');
      artworkScratchRef.current = scratch;
    }
    const artSize = 512;
    if (scratch.width !== artSize || scratch.height !== artSize) {
      scratch.width = artSize;
      scratch.height = artSize;
    }
    const ctx = scratch.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, artSize, artSize);
    ctx.imageSmoothingEnabled = !pixelated;

    const maxW = isPlaying
      ? activeFrames.reduce((m, f) => Math.max(m, f.width), currentFrame.width)
      : currentFrame.width;
    const maxH = isPlaying
      ? activeFrames.reduce((m, f) => Math.max(m, f.height), currentFrame.height)
      : currentFrame.height;

    const pad = 20;
    const fit = Math.min((artSize - pad * 2) / Math.max(1, maxW), (artSize - pad * 2) / Math.max(1, maxH));

    const drawOne = (f: SpriteFrame, alpha: number) => {
      const dw = Math.max(1, Math.round(f.width * fit));
      const dh = Math.max(1, Math.round(f.height * fit));
      const dx = Math.floor((artSize - dw) / 2);
      const dy = Math.floor((artSize - dh) / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(processedCanvas, f.x, f.y, f.width, f.height, dx, dy, dw, dh);
      ctx.restore();
    };

    if (onionSkin && isPlaying && prevFrame && prevFrame.id !== currentFrame.id) {
      drawOne(prevFrame, 0.24);
    }
    drawOne(currentFrame, 1);
    return scratch;
  }, [processedCanvas, currentFrame, prevFrame, activeFrames, isPlaying, onionSkin, pixelated]);

  // Mount PhotorealGarmentRenderer when in merch-tee mode
  useEffect(() => {
    if (stageMode !== 'merch-tee') return;
    const canvas = mockupCanvasRef.current;
    if (!canvas) return;
    canvas.width = 768;
    canvas.height = 768;
    const renderer = new PhotorealGarmentRenderer(canvas);
    rendererRef.current = renderer;
    setPresetReady(false);

    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [stageMode]);

  // Load selected studio garment photo & bake Pass 1 wrinkle map
  useEffect(() => {
    if (stageMode !== 'merch-tee') return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    let cancelled = false;
    renderer
      .ensurePresetLoaded(activePreset)
      .then((ok) => {
        if (!cancelled && ok) setPresetReady(true);
      })
      .catch(() => {
        // Ignore load errors gracefully
      });
    return () => {
      cancelled = true;
    };
  }, [stageMode, activePreset]);

  // Render live photorealistic garment + wrinkle-displaced artwork whenever inputs change
  useEffect(() => {
    if (stageMode !== 'merch-tee' || !presetReady) return;
    const renderer = rendererRef.current;
    if (!renderer) return;
    const artCanvas = buildArtworkCanvas();
    renderer.render({
      preset: activePreset,
      swatch: activeSwatch,
      placement,
      artworkCanvas: artCanvas,
      pixelated,
      lightShift,
    });
  }, [
    stageMode,
    presetReady,
    activePreset,
    activeSwatch,
    placement,
    buildArtworkCanvas,
    pixelated,
    lightShift,
  ]);

  // Render Alpha Grid sprite cycle stage
  useEffect(() => {
    if (stageMode !== 'checker') return;
    const c = gridCanvasRef.current;
    if (!c || !processedCanvas || !currentFrame) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const maxW = activeFrames.reduce((m, f) => Math.max(m, f.width), 1);
    const maxH = activeFrames.reduce((m, f) => Math.max(m, f.height), 1);
    const canvasSize = 360;
    c.width = canvasSize;
    c.height = canvasSize;
    ctx.clearRect(0, 0, canvasSize, canvasSize);
    ctx.imageSmoothingEnabled = !pixelated;

    const fitScale = Math.min((canvasSize - 48) / maxW, (canvasSize - 48) / maxH);
    const effectiveScale = Math.min(
      fitScale * placement.scale,
      (canvasSize - 16) / Math.max(maxW, maxH)
    );

    const drawFrame = (f: SpriteFrame, alpha: number) => {
      const dw = Math.round(f.width * effectiveScale);
      const dh = Math.round(f.height * effectiveScale);
      const dx = Math.floor((canvasSize - dw) / 2);
      const dy = Math.floor((canvasSize - dh) / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(processedCanvas, f.x, f.y, f.width, f.height, dx, dy, dw, dh);
      ctx.restore();
    };

    if (onionSkin && prevFrame && prevFrame.id !== currentFrame.id) {
      drawFrame(prevFrame, 0.25);
    }
    drawFrame(currentFrame, 1);
  }, [
    stageMode,
    processedCanvas,
    currentFrame,
    prevFrame,
    activeFrames,
    onionSkin,
    placement.scale,
    pixelated,
  ]);

  const handleSelectCategory = (cat: GarmentCategory) => {
    setGarmentCategory(cat);
    const found = GARMENT_CATEGORIES.find((c) => c.id === cat);
    if (found && !found.presets.includes(presetKey)) {
      setPresetKey(found.presets[0]);
    }
    setPlacement((p) => ({ ...p, offsetX: 0, offsetY: 0 }));
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!movePrintMode || stageMode !== 'merch-tee') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: placement.offsetX,
      startOffsetY: placement.offsetY,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stageMode !== 'merch-tee') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * -2;
      setLightShift({
        x: Math.max(-1, Math.min(1, nx * 0.75)),
        y: Math.max(-1, Math.min(1, ny * 0.75)),
      });
    }

    if (dragRef.current && movePrintMode) {
      const dx = (e.clientX - dragRef.current.startX) / Math.max(180, rect.width * 0.36);
      const dy = (e.clientY - dragRef.current.startY) / Math.max(180, rect.height * 0.36);
      setPlacement((prev) => ({
        ...prev,
        offsetX: Math.max(-0.45, Math.min(0.45, Number((dragRef.current!.startOffsetX + dx).toFixed(3)))),
        offsetY: Math.max(-0.45, Math.min(0.45, Number((dragRef.current!.startOffsetY + dy).toFixed(3)))),
      }));
    }
  };

  const handleStagePointerUp = () => {
    dragRef.current = null;
  };

  const handleDownloadMockup = async () => {
    const renderer = rendererRef.current;
    if (!renderer || isDownloadingMockup) return;
    setIsDownloadingMockup(true);
    try {
      const blob = await renderer.exportCompositeBlob(activeBackdrop);
      if (blob) {
        const cleanBase = assetName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'assetbench';
        const frameTag = currentFrame ? `_f${String(currentFrame.index + 1).padStart(2, '0')}` : '';
        triggerBlobDownload(blob, `${cleanBase}_${activePreset.category}_${activeSwatch.id}${frameTag}_mockup.png`);
      }
    } finally {
      setIsDownloadingMockup(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto lg:overflow-hidden">
      {/* Main Merch Studio Photorealistic Stage Viewport */}
      <div
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerLeave={() => {
          dragRef.current = null;
          setLightShift({ x: 0, y: 0 });
        }}
        style={
          stageMode === 'merch-tee' && activeBackdrop.src
            ? {
                backgroundImage: `url(${activeBackdrop.src})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
        className={`lg:col-span-8 rounded-xl border border-[#D49B2A]/35 flex flex-col items-center justify-center p-5 relative overflow-hidden min-h-[480px] select-none ${
          stageMode === 'merch-tee' && activeBackdrop.src ? '' : 'ab-stage-ambient'
        } ${movePrintMode && stageMode === 'merch-tee' ? 'cursor-move touch-none' : ''}`}
      >
        {/* Subtle dark vignette over photo backdrops for crisp HUD legibility */}
        {stageMode === 'merch-tee' && activeBackdrop.src && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/45"
          />
        )}

        {/* Top-Left Studio Spec Plate */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 z-20 rounded-lg bg-[#0B0F17]/90 border border-[#232A3B] px-3.5 py-2 backdrop-blur-xs">
          <div className="font-display text-sm font-bold text-white flex items-center gap-2">
            <span>
              {stageMode === 'merch-tee'
                ? `${activePreset.categoryLabel} · ${activePreset.sceneLabel}`
                : 'Sprite Cycle Stage'}
            </span>
          </div>
          <div className="text-[11px] font-mono text-[#F5C14E] tabular-nums">
            {stageMode === 'merch-tee'
              ? `${activeSwatch.label} · ${activePreset.materialSpec}`
              : `${fps} FPS · ${activeFrames.length}f`}
          </div>
        </div>

        {/* Top-Right Scene Style & Quick Studio Actions */}
        {stageMode === 'merch-tee' && (
          <div className="absolute top-3.5 right-3.5 z-20 flex flex-wrap items-center justify-end gap-1.5">
            {categoryObj.presets.length > 1 && (
              <div className="flex items-center p-0.5 rounded-lg bg-[#0B0F17]/90 border border-[#232B3C] backdrop-blur-xs">
                {categoryObj.presets.map((key) => {
                  const spec = GARMENT_PRESETS[key];
                  const active = key === presetKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPresetKey(key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border ${
                        active
                          ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                          : 'border-transparent text-[#9AA5B8] hover:text-white'
                      }`}
                    >
                      {spec.sceneLabel}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMovePrintMode((v) => !v)}
              title="Drag directly on garment to reposition graphic"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border backdrop-blur-xs transition-colors cursor-pointer ${
                movePrintMode
                  ? 'bg-[#241D11]/95 border-[#D49B2A] text-[#F5C14E]'
                  : 'bg-[#0B0F17]/90 border-[#232B3C] text-[#CBD5E1] hover:border-[#D49B2A] hover:text-[#F5C14E]'
              }`}
            >
              <Move className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{movePrintMode ? 'Dragging' : 'Move Print'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMockup}
              disabled={isDownloadingMockup || !presetReady}
              title="Download photorealistic studio mockup PNG"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B0F17]/90 border border-[#D49B2A]/65 text-[#F5C14E] hover:bg-[#241D11] text-[11px] font-semibold backdrop-blur-xs transition-colors cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>PNG</span>
            </button>
          </div>
        )}

        {/* Main Viewport Centerpiece */}
        {activeFrames.length === 0 ? (
          <div className="text-center space-y-1 z-10">
            <p className="font-display text-sm font-bold text-white">No included frames to preview</p>
            <p className="text-xs text-[#8A96AC]">Include at least one frame in Cutout or Frames mode.</p>
          </div>
        ) : stageMode === 'merch-tee' ? (
          <div className="relative z-10 w-full max-w-[490px] aspect-square flex items-center justify-center my-4">
            <canvas
              ref={mockupCanvasRef}
              aria-label={`${activeSwatch.label} ${activePreset.categoryLabel} photorealistic studio mockup`}
              className={`w-full h-full object-contain transition-opacity duration-200 ${
                presetReady ? 'opacity-100' : 'opacity-0'
              } ${
                activeBackdrop.isLight
                  ? 'drop-shadow-[0_20px_38px_rgba(15,23,42,0.34)]'
                  : 'drop-shadow-[0_24px_54px_rgba(0,0,0,0.78)]'
              }`}
            />
            {!presetReady && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-mono text-xs text-[#F5C14E]">Loading studio garment…</span>
              </div>
            )}
          </div>
        ) : (
          <div className="w-[340px] h-[340px] rounded-xl bg-checker-dark border border-[#252E40] flex items-center justify-center overflow-hidden shadow-xl z-10">
            <canvas ref={gridCanvasRef} className={`w-[320px] h-[320px] ${pixelated ? 'pixelated' : ''}`} />
          </div>
        )}

        {/* Bottom Floating Studio Dock: Garment Selector + Frame Scrubber */}
        <div className="z-20 mt-auto flex flex-wrap items-center justify-center gap-2 max-w-full">
          {stageMode === 'merch-tee' && (
            <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-[#0B0F17]/95 border border-[#D49B2A]/45 backdrop-blur-sm">
              {GARMENT_CATEGORIES.map((cat) => {
                const active = cat.id === garmentCategory;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer border ${
                      active
                        ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                        : 'border-transparent text-[#9AA5B8] hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          )}

          {activeFrames.length > 1 && (
            <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-[#0B0F17]/95 border border-[#232B3C] backdrop-blur-sm">
              {activeFrames.map((f, idx) => {
                const isCurrent = idx === frameCursor % activeFrames.length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setFrameCursor(idx);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors cursor-pointer border ${
                      isCurrent
                        ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E] font-bold'
                        : 'border-transparent text-[#8A96AC] hover:text-white'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Merch Studio Mockup & Motion Controls */}
      <aside className="lg:col-span-4 rounded-xl bg-[#0B0F17] border border-[#232B3C] p-5 flex flex-col justify-between gap-4 overflow-y-auto studio-scroll">
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
              STUDIO MOCKUP &amp; MOTION
            </h2>
            <p className="text-xs text-[#8A96AC]">
              Photorealistic fold-displaced garment proof powered by the Merch Studio engine.
            </p>
          </div>

          {/* Stage Mode */}
          <div className="space-y-1.5">
            <span className="text-xs text-[#8A96AC]">Stage View</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#080B12] border border-[#222A3A]">
              <button
                type="button"
                onClick={() => setStageMode('merch-tee')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  stageMode === 'merch-tee'
                    ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                    : 'border-transparent text-[#8A96AC] hover:text-white'
                }`}
              >
                <Shirt className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Merch Mockup</span>
              </button>
              <button
                type="button"
                onClick={() => setStageMode('checker')}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  stageMode === 'checker'
                    ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                    : 'border-transparent text-[#8A96AC] hover:text-white'
                }`}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Alpha Grid</span>
              </button>
            </div>
          </div>

          {/* Garment Swatch & Studio Backdrop Card */}
          {stageMode === 'merch-tee' && (
            <div className="rounded-xl bg-[#080B12] border border-[#1E2535] p-3.5 space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8A96AC]">
                  Garment · <strong className="text-white">{activeSwatch.label}</strong>
                </span>
                <span className="font-mono text-[#F5C14E]">{activeSwatch.hex}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {MERCH_COLOR_SWATCHES.map((swatch) => {
                  const active = swatch.id === activeSwatch.id;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      onClick={() => onGarmentToneChange(swatch.id as GarmentPreviewTone)}
                      title={swatch.label}
                      aria-label={`Garment color ${swatch.label}`}
                      style={{ backgroundColor: swatch.hex }}
                      className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                        active
                          ? 'border-[#F5C14E] ring-2 ring-[#E5A93C] ring-offset-2 ring-offset-[#080B12] scale-105'
                          : 'border-white/20 hover:scale-110'
                      }`}
                    />
                  );
                })}
              </div>

              {/* Studio Backdrop Pills */}
              <div className="pt-2.5 border-t border-[#181F2E] space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8A96AC]">Studio Backdrop</span>
                  <span className="text-[#CBD5E1] font-medium">{activeBackdrop.label}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MOCKUP_BACKDROPS.map((bg) => {
                    const active = bg.id === backdropId;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => setBackdropId(bg.id)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#241D11] border-[#D49B2A] text-[#F5C14E]'
                            : 'bg-[#0D121C] border-[#222A3A] text-[#9AA5B8] hover:text-white'
                        }`}
                      >
                        {bg.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Print Size & Placement */}
          <div className="space-y-2.5 pt-2 border-t border-[#1E2535]">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8A96AC]">Print Scale</span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-[#F5C14E] tabular-nums">
                  {Math.round(placement.scale * 100)}%
                </span>
                {(placement.offsetX !== 0 || placement.offsetY !== 0 || placement.scale !== DEFAULT_PLACEMENT.scale) && (
                  <button
                    type="button"
                    onClick={() => setPlacement(DEFAULT_PLACEMENT)}
                    title="Reset print position & scale"
                    className="p-0.5 text-[#8A96AC] hover:text-[#F5C14E] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={0.35}
              max={1.55}
              step={0.02}
              value={placement.scale}
              onChange={(e) =>
                setPlacement((prev) => ({ ...prev, scale: Number(e.target.value) }))
              }
              className="ab-slider"
              aria-label="Print scale"
            />
          </div>

          {/* Frame Playback Controls (for multi-frame sheets) */}
          <div className="space-y-3 pt-2 border-t border-[#1E2535]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeFrames.length <= 1}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameCursor((p) => (p - 1 + activeFrames.length) % activeFrames.length);
                }}
                className="p-2 rounded-lg bg-[#0E131D] border border-[#252E40] text-[#CBD5E1] hover:border-[#D49B2A] hover:text-[#F5C14E] disabled:opacity-35 cursor-pointer"
                aria-label="Previous frame"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={activeFrames.length <= 1}
                onClick={() => setIsPlaying((p) => !p)}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-full bg-[#F44D4D] hover:bg-[#FF5E5E] text-white text-xs font-display font-bold tracking-wider disabled:opacity-35 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'PAUSE LOOP' : 'PLAY LOOP'}</span>
              </button>

              <button
                type="button"
                disabled={activeFrames.length <= 1}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameCursor((p) => (p + 1) % activeFrames.length);
                }}
                className="p-2 rounded-lg bg-[#0E131D] border border-[#252E40] text-[#CBD5E1] hover:border-[#D49B2A] hover:text-[#F5C14E] disabled:opacity-35 cursor-pointer"
                aria-label="Next frame"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {activeFrames.length > 1 && (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#8A96AC]">Frame Rate</span>
                    <span className="font-mono font-bold text-[#F5C14E] tabular-nums">{fps} FPS</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={48}
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="ab-slider"
                    aria-label="Frame rate"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-[#CBD5E1]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={pingPong}
                      onChange={(e) => setPingPong(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#E5A93C] cursor-pointer"
                    />
                    <Repeat className="w-3 h-3 text-[#8A96AC]" aria-hidden="true" />
                    <span>Ping-pong</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onionSkin}
                      onChange={(e) => setOnionSkin(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#E5A93C] cursor-pointer"
                    />
                    <Layers className="w-3 h-3 text-[#8A96AC]" aria-hidden="true" />
                    <span>Onion skin</span>
                  </label>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Subtle In-Tool Handoff to Full Merch Studio */}
        <div className="pt-3 border-t border-[#1E2535]">
          <button
            type="button"
            onClick={() => onOpenInMerchTool(currentFrame?.id ?? null)}
            className="w-full group flex items-center justify-between gap-2.5 rounded-lg bg-[#080B12] hover:bg-[#131823] border border-[#232B3C] hover:border-[#D49B2A]/60 px-3 py-2.5 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[#CBD5E1] group-hover:text-[#F5C14E] transition-colors flex items-center gap-1.5">
                <Shirt className="w-3.5 h-3.5 text-[#D49B2A] shrink-0" aria-hidden="true" />
                <span className="truncate">Import individual graphics to Merch Tool</span>
              </div>
              <p className="text-[10px] text-[#7D89A0] mt-0.5 truncate">
                Opens Merch Studio with {activeFrames.length || 1} cut{' '}
                {(activeFrames.length || 1) === 1 ? 'graphic' : 'graphics'} ready for 3D, mugs &amp; posters
              </p>
            </div>
            <ArrowUpRight
              className="w-3.5 h-3.5 text-[#8A96AC] group-hover:text-[#F5C14E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </aside>
    </div>
  );
};
