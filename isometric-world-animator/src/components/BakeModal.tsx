import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  Flame,
  X,
} from 'lucide-react';
import {
  BakeProgress,
  BakeResult,
  bakeWorldAnimation,
  detectSupportedVideoMime,
} from '../engine/BakeExporter';
import { RenderSnapshotState, WorldRenderer } from '../engine/WorldRenderer';
import { BakeSettings, ExportFormat } from '../types/animator';

interface BakeModalProps {
  open: boolean;
  onClose: () => void;
  worldRendererRef: React.MutableRefObject<WorldRenderer | null>;
  getSnapshot: () => RenderSnapshotState;
  mapName: string;
  mapDimensions: { width: number; height: number };
  defaultFps: 12 | 24 | 30;
}

const FORMAT_OPTIONS: Array<{
  id: ExportFormat;
  label: string;
  ext: string;
  desc: string;
}> = [
  { id: 'webp', label: 'Animated WebP', ext: '.webp', desc: 'High-fidelity looping web & UI sprite animation' },
  { id: 'gif', label: 'Animated GIF', ext: '.gif', desc: 'Universal looping preview with dithering' },
  { id: 'webm', label: 'WebM Video', ext: '.webm', desc: 'Hardware-friendly VP9/VP8 video loop' },
  { id: 'mp4', label: 'MP4 Video', ext: '.mp4', desc: 'H.264 video where supported by browser' },
  { id: 'png-sequence', label: 'PNG Frame Sequence', ext: '.zip', desc: 'Lossless numbered PNG frames' },
  { id: 'sprite-sheet', label: 'Sprite Sheet', ext: '.png + .json', desc: 'Packed atlas grid + frame descriptor' },
  { id: 'game-package', label: 'Game-Ready Package', ext: '.zip', desc: 'Animated WebP + PNG frames + Sprite Sheet + JSON' },
];

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BakeModal: React.FC<BakeModalProps> = ({
  open,
  onClose,
  worldRendererRef,
  getSnapshot,
  mapName,
  mapDimensions,
  defaultFps,
}) => {
  const [settings, setSettings] = useState<BakeSettings>({
    format: 'webp',
    fps: defaultFps,
    scale: 1,
    quality: 'balanced',
    includeFramesInZip: false,
    includeSpriteSheetInZip: true,
    includeSettingsJson: true,
  });

  const [isBaking, setIsBaking] = useState(false);
  const [progress, setProgress] = useState<BakeProgress | null>(null);
  const [result, setResult] = useState<BakeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const mp4Supported = useMemo(() => Boolean(detectSupportedVideoMime(true)), []);
  const webmSupported = useMemo(() => Boolean(detectSupportedVideoMime(false)), []);

  useEffect(() => {
    setSettings((s) => ({ ...s, fps: defaultFps }));
  }, [defaultFps]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const snapshot = getSnapshot();
  const duration = snapshot.timeline.duration;
  const totalFrames = Math.round(duration * settings.fps);

  const maxDim = 4096;
  const rawW = mapDimensions.width * settings.scale;
  const rawH = mapDimensions.height * settings.scale;
  const ratio = Math.min(1, maxDim / Math.max(rawW, rawH));
  const outW = Math.floor((rawW * ratio) / 2) * 2;
  const outH = Math.floor((rawH * ratio) / 2) * 2;

  const handleStartBake = async () => {
    const wr = worldRendererRef.current;
    if (!wr) return;

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    setErrorMsg(null);
    setResult(null);
    setIsBaking(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const baked = await bakeWorldAnimation(
        wr,
        getSnapshot(),
        settings,
        mapName,
        (p) => setProgress(p),
        controller.signal
      );
      setResult(baked);
      if (baked.primaryBlob.type.startsWith('image/') || baked.primaryBlob.type.startsWith('video/')) {
        setPreviewUrl(URL.createObjectURL(baked.primaryBlob));
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Bake cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Baking failed.');
      }
    } finally {
      setIsBaking(false);
      abortRef.current = null;
    }
  };

  const handleCancelBake = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-[660px] bg-[#161613] border border-[#2F2E27] rounded shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="h-12 px-5 border-b border-[#272721] bg-[#131310] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#F0B94B]" />
            <h2 className="text-[14px] font-semibold text-[#F4F3EE]">
              Bake &amp; Export World Animation
            </h2>
          </div>
          <button
            type="button"
            disabled={isBaking}
            onClick={onClose}
            className="p-1 rounded text-[#8C897E] hover:text-[#F4F3EE] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Output Summary Strip */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#9E9B90] pb-3 border-b border-[#24241E]">
            <span>
              Output: <strong className="font-mono tabular-nums text-[#F4F3EE]">{outW}×{outH}px</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Frames: <strong className="font-mono tabular-nums text-[#F4F3EE]">{totalFrames}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Loop: <strong className="font-mono tabular-nums text-[#F4F3EE]">{duration}s @ {settings.fps} FPS</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>{snapshot.timeline.seamlessLoop ? 'Seamless Loop' : 'Free Run'}</span>
          </div>

          {/* Export Format Grid */}
          <div className="space-y-2">
            <label className="text-[12px] font-medium text-[#C8C5BA] block">Export Format</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {FORMAT_OPTIONS.map((opt) => {
                const disabled =
                  (opt.id === 'mp4' && !mp4Supported) || (opt.id === 'webm' && !webmSupported);
                const selected = settings.format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled || isBaking}
                    onClick={() => setSettings((s) => ({ ...s, format: opt.id }))}
                    className={`text-left p-2.5 rounded border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? 'bg-[#242116] border-[#D99B26]'
                        : 'bg-[#12120F] border-[#26251F] hover:border-[#3E3C31]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[12px] font-semibold ${
                          selected ? 'text-[#F0B94B]' : 'text-[#ECEAE2]'
                        }`}
                      >
                        {opt.label}
                      </span>
                      <span className="font-mono text-[10px] text-[#7D7A70]">{opt.ext}</span>
                    </div>
                    <p className="text-[10.5px] text-[#807D72] mt-1 leading-snug">
                      {disabled ? 'Not supported in this browser' : opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* FPS, Resolution Scale, Quality */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <span className="text-[11.5px] font-medium text-[#C8C5BA] block">Frame Rate</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                {([12, 24, 30] as Array<12 | 24 | 30>).map((f) => (
                  <button
                    key={f}
                    type="button"
                    disabled={isBaking}
                    onClick={() => setSettings((s) => ({ ...s, fps: f }))}
                    className={`h-7 rounded-[3px] font-mono tabular-nums text-[11.5px] cursor-pointer ${
                      settings.fps === f
                        ? 'bg-[#26251E] text-[#F0B94B] font-semibold'
                        : 'text-[#8C897E] hover:text-[#EAE8E0]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11.5px] font-medium text-[#C8C5BA] block">Resolution</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                {(
                  [
                    { s: 1, label: '1× Orig' },
                    { s: 2, label: '2×' },
                    { s: 4, label: '4×' },
                  ] as Array<{ s: 1 | 2 | 4; label: string }>
                ).map((item) => (
                  <button
                    key={item.s}
                    type="button"
                    disabled={isBaking}
                    onClick={() => setSettings((prev) => ({ ...prev, scale: item.s }))}
                    className={`h-7 rounded-[3px] font-mono text-[11px] cursor-pointer whitespace-nowrap ${
                      settings.scale === item.s
                        ? 'bg-[#26251E] text-[#F0B94B] font-semibold'
                        : 'text-[#8C897E] hover:text-[#EAE8E0]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11.5px] font-medium text-[#C8C5BA] block">Bake Quality</span>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                {(
                  [
                    { q: 'draft', label: 'Draft' },
                    { q: 'balanced', label: 'Med' },
                    { q: 'production', label: 'Max' },
                  ] as Array<{ q: 'draft' | 'balanced' | 'production'; label: string }>
                ).map((item) => (
                  <button
                    key={item.q}
                    type="button"
                    disabled={isBaking}
                    onClick={() => setSettings((prev) => ({ ...prev, quality: item.q }))}
                    className={`h-7 rounded-[3px] text-[11px] cursor-pointer ${
                      settings.quality === item.q
                        ? 'bg-[#26251E] text-[#F0B94B] font-semibold'
                        : 'text-[#8C897E] hover:text-[#EAE8E0]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ZIP Package Options */}
          <div className="space-y-2 pt-1 border-t border-[#24241E]">
            <span className="text-[11.5px] font-medium text-[#C8C5BA] block">
              ZIP Package Contents
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px] text-[#C8C5BA]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isBaking}
                  checked={settings.includeFramesInZip || settings.format === 'png-sequence' || settings.format === 'game-package'}
                  onChange={(e) => setSettings((s) => ({ ...s, includeFramesInZip: e.target.checked }))}
                  className="accent-[#D99B26]"
                />
                <span>PNG frames folder</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isBaking}
                  checked={settings.includeSpriteSheetInZip || settings.format === 'sprite-sheet' || settings.format === 'game-package'}
                  onChange={(e) => setSettings((s) => ({ ...s, includeSpriteSheetInZip: e.target.checked }))}
                  className="accent-[#D99B26]"
                />
                <span>Sprite sheet + atlas</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isBaking}
                  checked={settings.includeSettingsJson || settings.format === 'game-package'}
                  onChange={(e) => setSettings((s) => ({ ...s, includeSettingsJson: e.target.checked }))}
                  className="accent-[#D99B26]"
                />
                <span>animation-settings.json</span>
              </label>
            </div>
          </div>

          {/* Real Progress Indicator */}
          {(isBaking || progress) && !result && (
            <div className="p-3.5 rounded bg-[#10100E] border border-[#272721] space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-[#EAE8E0]">{progress?.message ?? 'Initializing bake...'}</span>
                <span className="font-mono tabular-nums text-[#F0B94B]">
                  {progress?.percent ?? 0}%
                </span>
              </div>
              <div className="h-2 w-full bg-[#1E1E19] rounded overflow-hidden">
                <div
                  className="h-full bg-[#D99B26] transition-[width] duration-100"
                  style={{ width: `${progress?.percent ?? 0}%` }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded bg-rose-950/40 border border-rose-500/40 text-[12px] text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Completed Export Downloads & Real Preview */}
          {result && (
            <div className="p-4 rounded bg-[#11110E] border border-[#D99B26]/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#F0B94B] text-[12.5px] font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Render &amp; Package Complete</span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-[#9E9B90]">
                  {result.frameCount} frames · {result.width}×{result.height}
                </span>
              </div>

              {previewUrl && (
                <div className="rounded overflow-hidden border border-[#26251F] bg-black max-h-44 flex items-center justify-center">
                  {result.primaryBlob.type.startsWith('video/') ? (
                    <video
                      src={previewUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="max-h-44 object-contain"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Baked animation preview"
                      className="max-h-44 object-contain"
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {settings.format !== 'png-sequence' && settings.format !== 'game-package' && (
                  <button
                    type="button"
                    onClick={() => triggerDownload(result.primaryBlob, result.primaryFilename)}
                    className="h-8 px-3.5 rounded bg-[#D99B26] hover:bg-[#E7AA34] text-[#10100E] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {result.primaryFilename} ({formatBytes(result.primaryBlob.size)})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => triggerDownload(result.zipBlob, result.zipFilename)}
                  className="h-8 px-3.5 rounded bg-[#232016] hover:bg-[#2F2B1D] border border-[#D99B26]/60 text-[#F0B94B] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  Download ZIP Package ({formatBytes(result.zipBlob.size)})
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#272721] bg-[#131310] flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#7D7A70]">
            Real GPU frame rendering — original artwork is never overwritten.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {isBaking ? (
              <button
                type="button"
                onClick={handleCancelBake}
                className="h-8 px-4 rounded bg-[#261A1A] hover:bg-[#352020] border border-rose-500/40 text-rose-200 text-[12px] font-medium cursor-pointer"
              >
                Cancel Bake
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3.5 rounded bg-[#1C1C18] hover:bg-[#25251F] border border-[#2D2C25] text-[#C8C5BA] text-[12px] font-medium cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleStartBake}
                  className="h-8 px-4 rounded bg-[#D99B26] hover:bg-[#E7AA34] text-[#10100E] text-[12px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5" />
                  {result ? 'Re-Bake Map' : 'Start Bake'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
