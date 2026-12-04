import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileJson, FolderArchive, Image as ImageIcon } from 'lucide-react';
import { ExportOptions, SpriteFrame } from '../types/cutout';
import {
  buildPackedSpriteSheet,
  canvasToBlob,
  triggerBlobDownload,
} from '../utils/imageProcessor';

interface ExportWorkspaceViewProps {
  processedCanvas: HTMLCanvasElement | null;
  frames: SpriteFrame[];
  exportOptions: ExportOptions;
  onUpdateExportOptions: (patch: Partial<ExportOptions>) => void;
  onDownloadZip: () => void;
  onDownloadFullSheet: () => void;
  pixelated: boolean;
  isExporting: boolean;
}

export const ExportWorkspaceView: React.FC<ExportWorkspaceViewProps> = ({
  processedCanvas,
  frames,
  exportOptions,
  onUpdateExportOptions,
  onDownloadZip,
  onDownloadFullSheet,
  pixelated,
  isExporting,
}) => {
  const activeFrames = useMemo(() => frames.filter((f) => f.included), [frames]);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const [copiedAtlas, setCopiedAtlas] = useState(false);

  const packed = useMemo(() => {
    if (!processedCanvas || activeFrames.length === 0) return null;
    return buildPackedSpriteSheet(processedCanvas, activeFrames, exportOptions);
  }, [processedCanvas, activeFrames, exportOptions]);

  useEffect(() => {
    const dest = previewRef.current;
    if (!dest || !packed) return;
    dest.width = packed.canvas.width;
    dest.height = packed.canvas.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.imageSmoothingEnabled = !pixelated;
    ctx.drawImage(packed.canvas, 0, 0);
  }, [packed, pixelated]);

  const handleDownloadPackedSheet = async () => {
    if (!packed) return;
    const blob = await canvasToBlob(packed.canvas);
    const prefix = (exportOptions.prefix || 'sprite').replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerBlobDownload(blob, `${prefix}_packed_sheet.png`);
  };

  const handleDownloadAtlas = () => {
    if (!packed) return;
    const blob = new Blob([packed.atlasJson], { type: 'application/json' });
    const prefix = (exportOptions.prefix || 'sprite').replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerBlobDownload(blob, `${prefix}_atlas.json`);
  };

  const handleCopyAtlas = async () => {
    if (!packed) return;
    try {
      await navigator.clipboard.writeText(packed.atlasJson);
      setCopiedAtlas(true);
      setTimeout(() => setCopiedAtlas(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Columns: Packed Sheet Preview & JSON Atlas */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl bg-[#0B0F17] border border-[#232B3C] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2535] flex items-center justify-between">
              <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
                RE-PACKED SPRITE SHEET
              </h2>
              <span className="font-mono text-xs text-[#F5C14E] tabular-nums">
                {packed ? `${packed.canvas.width} × ${packed.canvas.height} px` : 'Empty'}
              </span>
            </div>
            <div className="p-6 min-h-[240px] bg-checker-dark flex items-center justify-center overflow-auto">
              {packed ? (
                <canvas
                  ref={previewRef}
                  className={`max-w-full max-h-[300px] object-contain ring-1 ring-white/15 ${
                    pixelated ? 'pixelated' : ''
                  }`}
                />
              ) : (
                <p className="text-xs text-[#8A96AC]">No active frames to pack.</p>
              )}
            </div>
          </div>

          {/* JSON Atlas Preview */}
          <div className="rounded-xl bg-[#0B0F17] border border-[#232B3C] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2535] flex items-center justify-between">
              <span className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
                JSON SPRITE ATLAS
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleCopyAtlas}
                  disabled={!packed}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9AA5B8] hover:text-white cursor-pointer"
                >
                  {copiedAtlas ? <Check className="w-3.5 h-3.5 text-[#F5C14E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAtlas ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAtlas}
                  disabled={!packed}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5C14E] hover:underline cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  <span>Download JSON</span>
                </button>
              </div>
            </div>
            <pre className="p-4 text-[11px] leading-relaxed font-mono text-[#9AA5B8] max-h-[200px] overflow-auto studio-scroll bg-[#080B12]">
              {packed ? packed.atlasJson : '{}'}
            </pre>
          </div>
        </div>

        {/* Right 5 Columns: Configuration & Asset Bench Export CTAs */}
        <div className="lg:col-span-5 rounded-xl bg-[#0B0F17] border border-[#232B3C] p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
              EXPORT BUNDLE
            </h2>
            <span className="font-mono text-xs text-[#F5C14E] tabular-nums">
              {activeFrames.length} {activeFrames.length === 1 ? 'frame' : 'frames'}
            </span>
          </div>

          <div className="space-y-3.5">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8A96AC]">Filename Prefix</span>
              <input
                type="text"
                value={exportOptions.prefix}
                onChange={(e) => onUpdateExportOptions({ prefix: e.target.value })}
                placeholder="assetbench_cutout"
                className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-[#222A3A] text-xs font-mono text-white focus:outline-none focus:border-[#D49B2A]"
              />
            </label>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8A96AC]">Pack Cols</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={exportOptions.packColumns}
                  onChange={(e) =>
                    onUpdateExportOptions({
                      packColumns: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-[#222A3A] text-xs font-mono tabular-nums text-[#F5C14E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8A96AC]">Cell Pad</span>
                <input
                  type="number"
                  min={0}
                  max={64}
                  value={exportOptions.padSize}
                  onChange={(e) =>
                    onUpdateExportOptions({
                      padSize: Math.max(0, Math.min(64, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-[#222A3A] text-xs font-mono tabular-nums text-[#F5C14E]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8A96AC]">Spacing</span>
                <input
                  type="number"
                  min={0}
                  max={64}
                  value={exportOptions.packSpacing}
                  onChange={(e) =>
                    onUpdateExportOptions({
                      packSpacing: Math.max(0, Math.min(64, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-[#222A3A] text-xs font-mono tabular-nums text-[#F5C14E]"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#1E2535]">
              <label className="flex items-center justify-between cursor-pointer select-none">
                <span className="text-xs text-[#CBD5E1]">Normalize frames to uniform size</span>
                <input
                  type="checkbox"
                  checked={exportOptions.normalizeUniformSize}
                  onChange={(e) => onUpdateExportOptions({ normalizeUniformSize: e.target.checked })}
                  className="w-4 h-4 accent-[#E5A93C] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer select-none">
                <span className="text-xs text-[#CBD5E1]">Include packed sheet in ZIP</span>
                <input
                  type="checkbox"
                  checked={exportOptions.includeSheetInZip}
                  onChange={(e) => onUpdateExportOptions({ includeSheetInZip: e.target.checked })}
                  className="w-4 h-4 accent-[#E5A93C] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer select-none">
                <span className="text-xs text-[#CBD5E1]">Include JSON atlas in ZIP</span>
                <input
                  type="checkbox"
                  checked={exportOptions.includeAtlasInZip}
                  onChange={(e) => onUpdateExportOptions({ includeAtlasInZip: e.target.checked })}
                  className="w-4 h-4 accent-[#E5A93C] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={activeFrames.length === 0 || isExporting}
              className="w-full rounded-full bg-[#F44D4D] hover:bg-[#FF5E5E] text-white font-display font-extrabold tracking-[0.06em] text-xs py-3.5 px-5 shadow-[0_8px_26px_rgba(244,77,77,0.34)] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <FolderArchive className="w-4 h-4" aria-hidden="true" />
              <span>
                EXPORT ALL {activeFrames.length} {activeFrames.length === 1 ? 'FRAME' : 'FRAMES'} (.ZIP)
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPackedSheet}
              disabled={!packed}
              className="w-full rounded-full bg-[#19150E] hover:bg-[#241D11] border border-[#D49B2A]/80 text-[#F5C14E] font-display font-extrabold tracking-[0.06em] text-xs py-3 px-5 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <ImageIcon className="w-4 h-4" aria-hidden="true" />
              <span>DOWNLOAD PACKED SHEET PNG</span>
            </button>

            <button
              type="button"
              onClick={onDownloadFullSheet}
              disabled={!processedCanvas}
              className="w-full rounded-full bg-[#0E131D] hover:bg-[#151C2B] border border-[#273044] text-[#CBD5E1] font-display font-bold tracking-[0.05em] text-xs py-2.5 px-5 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>DOWNLOAD ORIGINAL-LAYOUT PNG</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
