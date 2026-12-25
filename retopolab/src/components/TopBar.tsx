import React from 'react';
import {
  User,
  Orbit,
  Bot,
  Cog,
  Layers,
  ClipboardCheck,
  Download,
  FileBox,
} from 'lucide-react';
import type { LoadedModelAsset, RetopologyResult } from '../engine/types';
import { AssetBenchLogo } from './AssetBenchLogo';

interface TopBarProps {
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  activeSampleId: string | null;
  qualityDrawerOpen: boolean;
  isProcessing: boolean;
  onLoadSample: (sampleId: string) => void;
  onToggleQualityDrawer: () => void;
  onOpenExportModal: () => void;
}

const SAMPLE_TABS: Array<{
  id: string;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'organic-bust', label: 'Bust', Icon: User },
  { id: 'organic-creature', label: 'Relic', Icon: Orbit },
  { id: 'hardsurface-robot', label: 'Robot', Icon: Bot },
  { id: 'hardsurface-housing', label: 'Valve', Icon: Cog },
  { id: 'multipart-assembly', label: 'Kit', Icon: Layers },
];

export const TopBar: React.FC<TopBarProps> = ({
  asset,
  result,
  activeSampleId,
  qualityDrawerOpen,
  isProcessing,
  onLoadSample,
  onToggleQualityDrawer,
  onOpenExportModal,
}) => {
  const isCustomFile = Boolean(asset && asset.fileFormat !== 'sample');

  return (
    <header className="px-5 py-3.5 border-b border-[#94a3b8]/[0.16] bg-[#0f131d] flex flex-wrap items-center justify-between gap-4 select-none">
      {/* Left: Official Asset Bench Emblem + Wordmark + RETOPO LAB / ASSETBENCH.CO.UK */}
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <AssetBenchLogo size="md" />
          <div className="text-[16px] font-extrabold tracking-[0.02em] leading-none whitespace-nowrap">
            <span className="text-[#e6edf7]">ASSET</span>{' '}
            <span className="text-[#f43f5e]">BENCH</span>
          </div>
        </div>

        <div className="h-7 w-px bg-[#94a3b8]/20 shrink-0 hidden sm:block" />

        <div className="min-w-0">
          <div className="text-[17px] sm:text-[19px] font-extrabold tracking-[0.04em] leading-none uppercase truncate">
            <span className="text-[#e6edf7]">RETOPO</span>{' '}
            <span className="text-[#f59e0b]">LAB</span>
          </div>
          <div className="text-[10px] font-mono font-semibold tracking-[0.22em] text-[#38bdf8] mt-1 leading-none">
            ASSETBENCH.CO.UK
          </div>
        </div>
      </div>

      {/* Right: Technical Segmented Sample & Utility Bar */}
      <nav className="bg-[#0b0e15] border border-[#94a3b8]/[0.16] p-1 flex items-center gap-0.5 overflow-x-auto max-w-full">
        {isCustomFile && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 border border-[#38bdf8]/70 bg-[#38bdf8]/14 text-[#38bdf8] text-[12px] font-semibold whitespace-nowrap shrink-0">
            <FileBox className="w-3.5 h-3.5" />
            <span className="max-w-[110px] truncate">{asset?.baseName}</span>
          </div>
        )}

        {SAMPLE_TABS.map(({ id, label, Icon }) => {
          const active = !isCustomFile && activeSampleId === id;
          return (
            <button
              key={id}
              type="button"
              disabled={isProcessing}
              onClick={() => onLoadSample(id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 border ${
                active
                  ? 'border-[#f59e0b] bg-[#f59e0b]/18 text-white font-semibold shadow-[0_0_12px_rgba(245, 158, 11,0.22)]'
                  : 'border-transparent text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#151b29]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#f59e0b]' : 'opacity-80'}`} />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          disabled={!asset}
          onClick={onToggleQualityDrawer}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 border ${
            qualityDrawerOpen
              ? 'border-[#38bdf8] bg-[#38bdf8]/16 text-[#38bdf8] font-semibold'
              : 'border-transparent text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#151b29]'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5 opacity-85" />
          <span>Stats</span>
        </button>

        <button
          type="button"
          disabled={!asset || isProcessing}
          onClick={onOpenExportModal}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 border ${
            result
              ? 'border-[#34d399]/70 bg-[#34d399]/14 text-[#34d399] hover:border-[#34d399] hover:bg-[#34d399]/24 font-semibold'
              : 'border-transparent text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#151b29]'
          }`}
        >
          <Download className="w-3.5 h-3.5 opacity-85" />
          <span>Export</span>
        </button>
      </nav>
    </header>
  );
};
