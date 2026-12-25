import { Scissors, Box, Disc, Eye, Download } from 'lucide-react';
import type { ModelStats, SplitterTab } from '../types/splitter';

interface TopBarProps {
  activeTab: SplitterTab;
  onSelectTab: (tab: SplitterTab) => void;
  modelStats: ModelStats;
  partCount: number;
  fittingCount: number;
  shrinkageMm: number;
  onExportZip: () => void;
}

const TABS: { id: SplitterTab; label: string; icon: typeof Box }[] = [
  { id: 'model', label: 'Model', icon: Box },
  { id: 'cut', label: 'Cut Plane', icon: Scissors },
  { id: 'fittings', label: 'Push-Fits', icon: Disc },
  { id: 'inspect', label: 'Inspect', icon: Eye },
  { id: 'export', label: 'Export', icon: Download },
];

export function TopBar({
  activeTab,
  onSelectTab,
  modelStats,
  partCount,
  fittingCount,
  shrinkageMm,
  onExportZip,
}: TopBarProps) {
  const [dx, dy, dz] = modelStats.dimensionsMm;

  return (
    <header className="pointer-events-auto fixed top-0 left-0 right-0 z-20 h-14 border-b border-[#1c2334] bg-[#0f131d]/95 px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Brand + Active Model Readout */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="h-7 w-7 rounded-md bg-[#f59e0b] text-[#0b0e15] flex items-center justify-center font-display font-bold text-sm tracking-tight">
            MS
          </div>
          <span className="font-display font-semibold text-base tracking-tight text-[#f8fafc]">
            Model Splitter
          </span>
        </div>

        <div className="hidden lg:flex items-center gap-3 border-l border-[#1c2334] pl-4 text-xs text-[#94a3b8] truncate">
          <span className="text-[#f1f5f9] font-medium truncate max-w-[180px]">
            {modelStats.name}
          </span>
          <span className="font-mono-tabular text-[#94a3b8]">
            {dx} × {dy} × {dz} mm
          </span>
          <span className="font-mono-tabular text-[#34d399]">
            {partCount} {partCount === 1 ? 'part' : 'parts'} · {fittingCount} {fittingCount === 1 ? 'fit' : 'fits'} · {shrinkageMm.toFixed(2)} mm
          </span>
        </div>
      </div>

      {/* Zone 2: Primary 5-Tab Studio Switcher */}
      <nav aria-label="Studio workspace" className="flex items-center gap-1 shrink-0">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer rounded-md ${
                active
                  ? 'text-[#fbbf24] bg-[#f59e0b]/12'
                  : 'text-[#94a3b8] hover:text-[#f1f5f9] hover:bg-[#151b29]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-2 right-2 h-0.5 bg-[#f59e0b] rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary Export Action */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onExportZip}
          className="inline-flex items-center gap-2 rounded-md bg-[#f59e0b] px-3.5 py-2 text-xs font-semibold text-[#0b0e15] hover:bg-[#fbbf24] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Export Parts .zip</span>
        </button>
      </div>
    </header>
  );
}
