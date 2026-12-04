import React from 'react';
import {
  Download,
  Grid2X2,
  HelpCircle,
  Scissors,
  Shirt,
} from 'lucide-react';
import { WorkspaceTab } from '../types/cutout';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onOpenGuide: () => void;
}

const NAV_MODES: { id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'cutout', label: 'Cutout', icon: Scissors },
  { id: 'frames', label: 'Frames', icon: Grid2X2 },
  { id: 'animate', label: 'Mockup', icon: Shirt },
  { id: 'export', label: 'Export', icon: Download },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  onOpenGuide,
}) => {
  return (
    <header className="shrink-0 px-5 sm:px-6 py-3.5 border-b border-[#1E2535] bg-[#0D111A]/90 flex flex-wrap items-center justify-between gap-4">
      {/* Left Brand Lockup: ASSET BENCH | ALPHA CUTOUT / ASSETBENCH.CO.UK */}
      <div className="flex items-center gap-4 min-w-0">
        <button
          type="button"
          onClick={() => onTabChange('cutout')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C] rounded-md"
        >
          {/* Asset Bench Hexagonal Glowing Cube Emblem */}
          <svg
            width="30"
            height="30"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0 drop-shadow-[0_0_10px_rgba(234,179,8,0.35)]"
          >
            <defs>
              <linearGradient id="ab-hex-stroke" x1="4" y1="2" x2="32" y2="34" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F8D070" />
                <stop offset="55%" stopColor="#E5A93C" />
                <stop offset="100%" stopColor="#F44D4D" />
              </linearGradient>
              <linearGradient id="ab-cube-top" x1="18" y1="9" x2="18" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="100%" stopColor="#D49B2A" />
              </linearGradient>
            </defs>
            <path
              d="M18 2.5L31.5 10.25V25.75L18 33.5L4.5 25.75V10.25L18 2.5Z"
              fill="#111622"
              stroke="url(#ab-hex-stroke)"
              strokeWidth="2"
            />
            <path
              d="M18 9.5L25.5 13.8V22.2L18 26.5L10.5 22.2V13.8L18 9.5Z"
              fill="#19150E"
              stroke="#E5A93C"
              strokeWidth="1.4"
            />
            <path d="M18 9.5L25.5 13.8L18 18.1L10.5 13.8L18 9.5Z" fill="url(#ab-cube-top)" fillOpacity="0.88" />
            <path d="M18 18.1V26.5" stroke="#F8D070" strokeWidth="1.4" />
          </svg>

          <span className="font-display text-[17px] font-extrabold tracking-[0.06em] whitespace-nowrap">
            <span className="text-white">ASSET</span>
            <span className="text-[#F44D4D] ml-1">BENCH</span>
          </span>
        </button>

        <span className="hidden sm:block w-px h-7 bg-[#242C3E] shrink-0" aria-hidden="true" />

        <div className="hidden sm:flex flex-col leading-tight min-w-0">
          <span className="font-display text-[18px] font-extrabold tracking-[0.05em] text-white whitespace-nowrap">
            SPRITESHEET FORGE
          </span>
          <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[#E5A93C] whitespace-nowrap">
            ASSETBENCH.CO.UK
          </span>
        </div>
      </div>

      {/* Right Recessed Mode Selector Bar */}
      <nav
        aria-label="Cutout workspace modes"
        className="flex items-center gap-1 p-1 rounded-xl bg-[#080B12] border border-[#222938] overflow-x-auto"
      >
        {NAV_MODES.map((mode) => {
          const Icon = mode.icon;
          const active = activeTab === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onTabChange(mode.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                active
                  ? 'bg-[#231D12] border-[#D49B2A] text-[#F5C14E] shadow-[0_0_12px_rgba(212,155,42,0.18)]'
                  : 'border-transparent text-[#A9B4C9] hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{mode.label}</span>
            </button>
          );
        })}

        <span className="w-px h-4 bg-[#232B3C] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenGuide}
          title="Quick 4-step workflow guide"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent text-[#8B97AD] hover:text-[#F5C14E] hover:bg-white/[0.04] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden md:inline">Guide</span>
        </button>
      </nav>
    </header>
  );
};
