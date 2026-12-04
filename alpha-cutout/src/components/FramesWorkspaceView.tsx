import React, { useEffect, useRef } from 'react';
import { ArrowUpRight, Download, FolderArchive, Shirt } from 'lucide-react';
import { GarmentPreviewTone, SpriteFrame } from '../types/cutout';

export const AB_GARMENT_TONES: {
  id: GarmentPreviewTone;
  label: string;
  bg: string;
  swatch: string;
}[] = [
  { id: 'charcoal', label: 'Jet Black', bg: '#090A0D', swatch: '#090A0D' },
  { id: 'obsidian', label: 'Obsidian', bg: '#161B26', swatch: '#161B26' },
  { id: 'heather', label: 'Gunmetal', bg: '#46505F', swatch: '#46505F' },
  { id: 'chalk', label: 'Chalk White', bg: '#E5E9EE', swatch: '#E5E9EE' },
  { id: 'navy', label: 'AssetBench Red', bg: '#B82825', swatch: '#B82825' },
  { id: 'gold', label: 'Molten Gold', bg: '#C4770E', swatch: '#C4770E' },
  { id: 'forest', label: 'Deep Pine', bg: '#244A3D', swatch: '#244A3D' },
];

interface FramesWorkspaceViewProps {
  processedCanvas: HTMLCanvasElement | null;
  frames: SpriteFrame[];
  onToggleFrameIncluded: (id: string) => void;
  onSetAllFramesIncluded: (included: boolean) => void;
  onDownloadSingleFrame: (frame: SpriteFrame) => void;
  onDownloadZip: () => void;
  onOpenInMerchTool: (preferredFrameId: string | null) => void;
  normalizeUniform: boolean;
  onNormalizeUniformChange: (val: boolean) => void;
  pixelated: boolean;
  garmentTone: GarmentPreviewTone | 'checker';
  onGarmentToneChange: (tone: GarmentPreviewTone | 'checker') => void;
  isExporting: boolean;
}

export const FramesWorkspaceView: React.FC<FramesWorkspaceViewProps> = ({
  processedCanvas,
  frames,
  onToggleFrameIncluded,
  onSetAllFramesIncluded,
  onDownloadSingleFrame,
  onDownloadZip,
  onOpenInMerchTool,
  normalizeUniform,
  onNormalizeUniformChange,
  pixelated,
  garmentTone,
  onGarmentToneChange,
  isExporting,
}) => {
  const includedCount = frames.filter((f) => f.included).length;
  const maxW = frames.reduce((m, f) => Math.max(m, f.width), 0);
  const maxH = frames.reduce((m, f) => Math.max(m, f.height), 0);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5">
      <div className="space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#1E2535]">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-base font-extrabold tracking-[0.06em] text-white">
                CUT FRAMES CONTACT SHEET
              </h1>
              <span className="font-mono text-xs font-bold text-[#F5C14E] tabular-nums">
                {includedCount}/{frames.length}
              </span>
            </div>
            <p className="text-xs text-[#8A96AC] flex flex-wrap items-center gap-2">
              <span className="font-mono tabular-nums">
                Max bounds {maxW} × {maxH} px
              </span>
              <span aria-hidden="true">·</span>
              <span>Click any card to include or exclude from ZIP bundle</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => onOpenInMerchTool(null)}
                className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-[#F5C14E] transition-colors cursor-pointer"
              >
                <Shirt className="w-3 h-3 text-[#D49B2A]" aria-hidden="true" />
                <span>Import individual graphics to Merch Tool</span>
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Backdrop swatches */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-[#232B3C]">
              <button
                type="button"
                title="Transparency checker"
                onClick={() => onGarmentToneChange('checker')}
                className={`w-4 h-4 rounded-full bg-checker-sm-dark border cursor-pointer ${
                  garmentTone === 'checker'
                    ? 'border-[#F5C14E] ring-2 ring-[#E5A93C]/40'
                    : 'border-white/20'
                }`}
              />
              {AB_GARMENT_TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  title={t.label}
                  onClick={() => onGarmentToneChange(t.id)}
                  style={{ backgroundColor: t.swatch }}
                  className={`w-4 h-4 rounded-full border cursor-pointer ${
                    garmentTone === t.id
                      ? 'border-[#F5C14E] ring-2 ring-[#E5A93C]/40'
                      : 'border-white/20'
                  }`}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-[#232B3C] text-xs font-medium text-[#CBD5E1] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={normalizeUniform}
                onChange={(e) => onNormalizeUniformChange(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#E5A93C] cursor-pointer"
              />
              <span className="whitespace-nowrap">Uniform cell</span>
            </label>

            <button
              type="button"
              onClick={() => onSetAllFramesIncluded(includedCount < frames.length)}
              className="px-3 py-1.5 rounded-lg border border-[#252E40] bg-[#0E131D] text-xs font-semibold text-[#C8D1E2] hover:border-[#D49B2A] hover:text-[#F5C14E] transition-colors whitespace-nowrap cursor-pointer"
            >
              {includedCount < frames.length ? 'Select All' : 'Deselect All'}
            </button>

            <button
              type="button"
              onClick={onDownloadZip}
              disabled={includedCount === 0 || isExporting}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#F44D4D] hover:bg-[#FF5E5E] text-white text-xs font-display font-bold tracking-wide transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer"
            >
              <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>EXPORT {includedCount} (.ZIP)</span>
            </button>
          </div>
        </div>

        {/* Contact Sheet Grid */}
        {frames.length === 0 ? (
          <div className="py-16 text-center rounded-xl bg-[#0A0E16] border border-[#232B3C] space-y-1.5">
            <p className="font-display text-sm font-bold text-white">No sprite frames detected</p>
            <p className="text-xs text-[#8A96AC]">
              Switch to Cutout mode and adjust Tolerance or Frame Slicing parameters.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {frames.map((frame) => (
              <ContactSheetCard
                key={frame.id}
                frame={frame}
                processedCanvas={processedCanvas}
                uniformBounds={normalizeUniform ? { width: maxW, height: maxH } : null}
                pixelated={pixelated}
                garmentTone={garmentTone}
                onToggle={() => onToggleFrameIncluded(frame.id)}
                onDownload={() => onDownloadSingleFrame(frame)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface ContactSheetCardProps {
  frame: SpriteFrame;
  processedCanvas: HTMLCanvasElement | null;
  uniformBounds: { width: number; height: number } | null;
  pixelated: boolean;
  garmentTone: GarmentPreviewTone | 'checker';
  onToggle: () => void;
  onDownload: () => void;
}

const ContactSheetCard: React.FC<ContactSheetCardProps> = ({
  frame,
  processedCanvas,
  uniformBounds,
  pixelated,
  garmentTone,
  onToggle,
  onDownload,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !processedCanvas) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const size = 200;
    c.width = size;
    c.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = !pixelated;

    const refW = uniformBounds ? uniformBounds.width : frame.width;
    const refH = uniformBounds ? uniformBounds.height : frame.height;
    const pad = 16;
    const scale = Math.min((size - pad * 2) / Math.max(1, refW), (size - pad * 2) / Math.max(1, refH));
    const dw = Math.max(1, Math.round(frame.width * scale));
    const dh = Math.max(1, Math.round(frame.height * scale));
    const dx = Math.floor((size - dw) / 2);
    const dy = Math.floor((size - dh) / 2);

    ctx.drawImage(processedCanvas, frame.x, frame.y, frame.width, frame.height, dx, dy, dw, dh);
  }, [processedCanvas, frame, uniformBounds, pixelated]);

  const toneObj = AB_GARMENT_TONES.find((g) => g.id === garmentTone);

  return (
    <div
      className={`group rounded-xl bg-[#0B0F17] border transition-colors overflow-hidden ${
        frame.included
          ? 'border-[#252E40] hover:border-[#D49B2A]'
          : 'border-[#1C2230] opacity-45'
      }`}
    >
      <div
        onClick={onToggle}
        style={toneObj ? { backgroundColor: toneObj.bg } : undefined}
        className={`relative aspect-square flex items-center justify-center cursor-pointer ${
          !toneObj ? 'bg-checker-dark' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          className={`w-full h-full object-contain ${pixelated ? 'pixelated' : ''}`}
        />
        <input
          type="checkbox"
          checked={frame.included}
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
          aria-label={`Select frame ${frame.index + 1}`}
          className="absolute top-2.5 left-2.5 w-4 h-4 accent-[#E5A93C] cursor-pointer"
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload();
          }}
          title={`Download frame ${frame.index + 1} PNG`}
          className="absolute top-2.5 right-2.5 p-1.5 rounded-md bg-[#0B0F17]/90 border border-[#D49B2A]/60 text-[#F5C14E] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-3 py-2 border-t border-[#1D2434] flex items-center justify-between text-xs font-mono tabular-nums">
        <span className="font-bold text-[#F5C14E]">
          {String(frame.index + 1).padStart(2, '0')}
        </span>
        <span className="text-[#8A96AC]">
          {frame.width}×{frame.height}
        </span>
      </div>
    </div>
  );
};
