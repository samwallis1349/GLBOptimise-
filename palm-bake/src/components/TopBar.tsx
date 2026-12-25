import { CircleHelp, Download, Layers, Loader2, Undo2 } from 'lucide-react';
import type { DockTab } from '../types/baker';

interface TopBarProps {
  activeTab: DockTab;
  dockOpen: boolean;
  isExporting: boolean;
  isTempBaked: boolean;
  isTempBaking: boolean;
  onSelectTab: (tab: DockTab) => void;
  onToggleTempBake: () => void;
  onExportGLB: () => void;
  onOpenHelp: () => void;
}

const NAV_TABS: { id: DockTab; label: string }[] = [
  { id: 'files', label: 'Character' },
  { id: 'socket', label: 'Hand bone' },
  { id: 'transform', label: 'Position' },
  { id: 'fingers', label: 'Fingers' },
  { id: 'preview', label: 'Preview' },
  { id: 'export', label: 'Export' },
];

export function TopBar({
  activeTab,
  dockOpen,
  isExporting,
  isTempBaked,
  isTempBaking,
  onSelectTab,
  onToggleTempBake,
  onExportGLB,
  onOpenHelp,
}: TopBarProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-20 flex h-14 items-center justify-between gap-2 sm:gap-4 border-b border-white/[0.08] bg-[#0b0e15]/95 px-3 sm:px-5">
      {/* Zone 1: Brand wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('files');
        }}
        className="flex items-center gap-2 min-w-0 shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="font-display text-sm sm:text-base font-bold tracking-tight text-white truncate">
          <span className="hidden lg:inline text-slate-400 font-medium">Asset Bench · </span>
          Weapon Bake
        </span>
      </a>

      {/* Zone 2: Desktop segmented navigation */}
      <nav
        className="hidden md:flex items-center gap-1 rounded-lg bg-white/[0.03] border border-white/[0.06] p-1"
        aria-label="Workspace sections"
      >
        {NAV_TABS.map((tab) => {
          const isActive = dockOpen && activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isActive
                  ? 'bg-white/[0.10] text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Temp Bake + Export GLB actions */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenHelp}
          aria-label="How to use Weapon Bake"
          title="How to use Weapon Bake"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleTempBake}
          disabled={isTempBaking || isExporting}
          title={
            isTempBaked
              ? 'Return to Live Edit mode without losing socket transforms (B)'
              : 'Bake character + props into a temporary unified GLB in memory for clean animation previews (B)'
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 ${
            isTempBaked
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-400/20 hover:border-red-400/50'
          }`}
        >
          {isTempBaking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : isTempBaked ? (
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {isTempBaking
              ? 'Baking...'
              : isTempBaked
                ? 'Back to Edit'
                : 'Temp Bake'}
          </span>
        </button>

        <button
          type="button"
          onClick={onExportGLB}
          disabled={isExporting || isTempBaking}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 text-[#0b0e15] px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-amber-500/20 transition-colors hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{isExporting ? 'Baking GLB...' : 'Export GLB'}</span>
          <span className="sm:hidden">{isExporting ? 'Baking...' : 'GLB'}</span>
        </button>
      </div>
    </header>
  );
}
