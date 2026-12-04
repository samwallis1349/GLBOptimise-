import React, { useRef } from 'react';
import {
  Download,
  FolderArchive,
  Pipette,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AutoSliceSettings,
  BackdropMode,
  CutoutSettings,
  GridSettings,
  RemovalMode,
  SliceMode,
  SpriteFrame,
  StageTool,
} from '../types/cutout';
import { createKeyColor, hexToRgb } from '../utils/imageProcessor';

interface RightConfigurePanelProps {
  settings: CutoutSettings;
  onUpdateSettings: (patch: Partial<CutoutSettings>) => void;
  onAutoDetectColor: () => void;
  onSelectTool: (tool: StageTool) => void;
  sliceMode: SliceMode;
  onSliceModeChange: (mode: SliceMode) => void;
  gridSettings: GridSettings;
  onUpdateGrid: (patch: Partial<GridSettings>) => void;
  autoSliceSettings: AutoSliceSettings;
  onUpdateAutoSlice: (patch: Partial<AutoSliceSettings>) => void;
  backdrop: BackdropMode;
  onBackdropChange: (mode: BackdropMode) => void;
  frames: SpriteFrame[];
  onDownloadFullSheet: () => void;
  onDownloadZip: () => void;
  isExporting: boolean;
}

const KEY_MODES: { id: RemovalMode; label: string }[] = [
  { id: 'auto-corners', label: 'Auto' },
  { id: 'contiguous', label: 'Flood' },
  { id: 'global', label: 'Global' },
  { id: 'chroma-matte', label: 'Matte' },
];

const SLICE_MODES: { id: SliceMode; label: string }[] = [
  { id: 'auto-islands', label: 'Islands' },
  { id: 'grid', label: 'Grid' },
  { id: 'single', label: 'Single' },
];

const STAGE_BACKDROPS: { id: BackdropMode; label: string; color: string; isChecker?: boolean }[] = [
  { id: 'checker-dark', label: 'Dark Grid', color: '#171E2C', isChecker: true },
  { id: 'black', label: 'Jet Black', color: '#090A0D' },
  { id: 'heather', label: 'Slate', color: '#464F5E' },
  { id: 'white', label: 'Chalk White', color: '#ECEEF2' },
  { id: 'checker-light', label: 'Light Grid', color: '#D8DCE3', isChecker: true },
  { id: 'chroma', label: 'Studio Green', color: '#1F513B' },
];

export const RightConfigurePanel: React.FC<RightConfigurePanelProps> = ({
  settings,
  onUpdateSettings,
  onAutoDetectColor,
  onSelectTool,
  sliceMode,
  onSliceModeChange,
  gridSettings,
  onUpdateGrid,
  autoSliceSettings,
  onUpdateAutoSlice,
  backdrop,
  onBackdropChange,
  frames,
  onDownloadFullSheet,
  onDownloadZip,
  isExporting,
}) => {
  const colorPickerRef = useRef<HTMLInputElement | null>(null);
  const includedCount = frames.filter((f) => f.included).length;
  const primaryKey = settings.keyColors[0];
  const activeBackdrop = STAGE_BACKDROPS.find((b) => b.id === backdrop) ?? STAGE_BACKDROPS[0];

  const handlePrimaryColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { r, g, b } = hexToRgb(e.target.value);
    const nextColor = createKeyColor(r, g, b);
    if (settings.keyColors.length === 0) {
      onUpdateSettings({ keyColors: [nextColor] });
    } else {
      const updated = [...settings.keyColors];
      updated[0] = { ...updated[0], r, g, b, hex: nextColor.hex };
      onUpdateSettings({ keyColors: updated });
    }
  };

  const handleRemoveKeyColor = (id: string) => {
    if (settings.keyColors.length <= 1) return;
    onUpdateSettings({
      keyColors: settings.keyColors.filter((c) => c.id !== id),
    });
  };

  return (
    <aside className="rounded-xl bg-[#0B0F17] border border-[#232B3C] p-5 flex flex-col justify-between gap-4 min-h-0 h-full overflow-y-auto studio-scroll">
      <div className="space-y-4">
        {/* Header: CONFIGURE & CUT   4 frames */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
            CONFIGURE &amp; CUT
          </h2>
          <div className="font-mono text-xs tabular-nums">
            <span className="font-bold text-[#F5C14E]">{includedCount}</span>
            <span className="text-[#7E8AA2] ml-1">
              {includedCount === 1 ? 'frame' : 'frames'}
            </span>
          </div>
        </div>

        {/* Keying Mode Button Row (exact Asset Bench S / M / L / XL / XXL button aesthetic) */}
        <div className="space-y-2">
          <span className="text-xs text-[#8A96AC]">Keying Mode</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {KEY_MODES.map((m) => {
              const active = settings.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateSettings({ mode: m.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#251E12] border-[#D49B2A] text-[#F5C14E]'
                      : 'bg-[#0E131D] border-[#252E40] text-[#B8C2D6] hover:border-[#3A4763] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Frame Slicing Row + Compact Parameters */}
        <div className="space-y-2.5">
          <span className="text-xs text-[#8A96AC]">Frame Slicing</span>
          <div className="flex items-center gap-1.5">
            {SLICE_MODES.map((m) => {
              const active = sliceMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSliceModeChange(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#251E12] border-[#D49B2A] text-[#F5C14E]'
                      : 'bg-[#0E131D] border-[#252E40] text-[#B8C2D6] hover:border-[#3A4763] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {sliceMode === 'grid' && (
            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <CompactNumber
                label="Cols"
                value={gridSettings.cols}
                min={1}
                max={24}
                onChange={(v) => onUpdateGrid({ cols: v })}
              />
              <CompactNumber
                label="Rows"
                value={gridSettings.rows}
                min={1}
                max={24}
                onChange={(v) => onUpdateGrid({ rows: v })}
              />
              <CompactNumber
                label="Gap"
                value={gridSettings.spacingX}
                min={0}
                max={64}
                onChange={(v) => onUpdateGrid({ spacingX: v, spacingY: v })}
              />
            </div>
          )}

          {sliceMode === 'auto-islands' && (
            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <CompactNumber
                label="Min px²"
                value={autoSliceSettings.minArea}
                min={4}
                max={500}
                onChange={(v) => onUpdateAutoSlice({ minArea: v })}
              />
              <CompactNumber
                label="Merge"
                value={autoSliceSettings.mergeGap}
                min={0}
                max={48}
                onChange={(v) => onUpdateAutoSlice({ mergeGap: v })}
              />
              <CompactNumber
                label="Pad"
                value={autoSliceSettings.padding}
                min={0}
                max={32}
                onChange={(v) => onUpdateAutoSlice({ padding: v })}
              />
            </div>
          )}

          {sliceMode === 'single' && (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <CompactNumber
                label="Trim Pad"
                value={autoSliceSettings.padding}
                min={0}
                max={48}
                onChange={(v) => onUpdateAutoSlice({ padding: v })}
              />
              <div className="flex items-end">
                <label className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#090C12] border border-[#222A3A] text-[11px] text-[#A9B4C9] cursor-pointer">
                  <span>Trim</span>
                  <input
                    type="checkbox"
                    checked={gridSettings.trimCells}
                    onChange={(e) => onUpdateGrid({ trimCells: e.target.checked })}
                    className="accent-[#E5A93C]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Recessed Color & Surface Card (matching "Color · Jet Black #090A0D" + circular swatches + footer) */}
        <div className="rounded-xl bg-[#080B12] border border-[#1E2535] p-3.5 space-y-3.5">
          {/* Top Key Color Header */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#8A96AC] truncate">
              Key ·{' '}
              <strong className="text-white font-semibold">
                {primaryKey ? primaryKey.hex : 'Auto'}
              </strong>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onAutoDetectColor}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5C14E] hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Auto</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTool('eyedropper')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9AA5B8] hover:text-white cursor-pointer"
              >
                <Pipette className="w-3 h-3" aria-hidden="true" />
                <span>Pick</span>
              </button>
            </div>
          </div>

          {/* Sampled Key Color Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {settings.keyColors.map((kc, idx) => (
              <div
                key={kc.id}
                className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-md bg-[#111622] border border-[#273044]"
              >
                <button
                  type="button"
                  onClick={() => idx === 0 && colorPickerRef.current?.click()}
                  title="Edit key color"
                  style={{ backgroundColor: kc.hex }}
                  className="w-4 h-4 rounded-full border border-white/25 cursor-pointer"
                />
                <span className="font-mono text-[10px] text-[#E2E8F0]">{kc.hex}</span>
                {settings.keyColors.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveKeyColor(kc.id)}
                    aria-label={`Remove ${kc.hex}`}
                    className="text-[#7D89A0] hover:text-[#F44D4D] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => onSelectTool('eyedropper')}
              title="Shift+Click canvas to add extra background color"
              className="w-6 h-6 rounded-md border border-dashed border-[#343F57] text-[#8A96AC] hover:text-[#F5C14E] hover:border-[#D49B2A] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
            <input
              ref={colorPickerRef}
              type="color"
              value={primaryKey?.hex ?? '#FFFFFF'}
              onChange={handlePrimaryColorChange}
              className="sr-only"
              aria-label="Key color input"
            />
          </div>

          {/* Circular Backdrop Swatches Row (exact Asset Bench swatch ring aesthetic) */}
          <div className="space-y-2 pt-1 border-t border-[#181F2E]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8A96AC]">
                Stage · <span className="text-white font-medium">{activeBackdrop.label}</span>
              </span>
              <span className="font-mono text-[#F5C14E]">{activeBackdrop.color}</span>
            </div>

            <div className="flex items-center gap-2.5 py-0.5">
              {STAGE_BACKDROPS.map((b) => {
                const active = b.id === backdrop;
                return (
                  <button
                    key={b.id}
                    type="button"
                    title={b.label}
                    aria-label={`Stage backdrop ${b.label}`}
                    onClick={() => onBackdropChange(b.id)}
                    style={!b.isChecker ? { backgroundColor: b.color } : undefined}
                    className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                      b.isChecker
                        ? b.id === 'checker-dark'
                          ? 'bg-checker-sm-dark'
                          : 'bg-checker-light'
                        : ''
                    } ${
                      active
                        ? 'border-[#F5C14E] ring-2 ring-[#E5A93C] ring-offset-2 ring-offset-[#080B12] scale-105'
                        : 'border-white/20 hover:scale-110'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Bottom Spec Footer inside Swatch Box (matching "240 GSM Combed Cotton   AB-TSH") */}
          <div className="pt-2 border-t border-[#181F2E] flex items-center justify-between text-[11px] font-mono text-[#7C879C]">
            <span>Local Canvas RGBA8888</span>
            <span className="text-[#94A1B8]">AB-CUT</span>
          </div>
        </div>
      </div>

      {/* Signature Asset Bench Dual Pill Action Buttons */}
      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          onClick={onDownloadFullSheet}
          disabled={isExporting}
          className="w-full rounded-full bg-[#F44D4D] hover:bg-[#FF5E5E] active:scale-[0.99] text-white font-display font-extrabold tracking-[0.06em] text-xs py-3.5 px-5 shadow-[0_8px_26px_rgba(244,77,77,0.34)] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{isExporting ? 'EXPORTING…' : 'DOWNLOAD CUTOUT PNG'}</span>
        </button>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={includedCount === 0 || isExporting}
          className="w-full rounded-full bg-[#19150E] hover:bg-[#241D11] active:scale-[0.99] border border-[#D49B2A]/80 text-[#F5C14E] font-display font-extrabold tracking-[0.06em] text-xs py-3 px-5 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <FolderArchive className="w-4 h-4" aria-hidden="true" />
          <span>
            EXPORT ALL {includedCount} {includedCount === 1 ? 'FRAME' : 'FRAMES'} (.ZIP)
          </span>
        </button>
      </div>
    </aside>
  );
};

interface CompactNumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
}

const CompactNumber: React.FC<CompactNumberProps> = ({ label, value, min, max, onChange }) => (
  <label className="block space-y-1">
    <span className="text-[10px] font-medium text-[#7D89A0]">{label}</span>
    <input
      type="number"
      min={min}
      max={max}
      value={value}
      onChange={(e) => {
        const parsed = parseInt(e.target.value, 10);
        if (!Number.isNaN(parsed)) {
          onChange(Math.max(min, Math.min(max, parsed)));
        }
      }}
      className="w-full px-2 py-1 rounded-lg bg-[#090C12] border border-[#222A3A] text-xs font-mono tabular-nums text-[#F5C14E] focus:outline-none focus:border-[#D49B2A]"
    />
  </label>
);
