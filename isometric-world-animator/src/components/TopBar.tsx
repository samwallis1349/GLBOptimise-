import React from 'react';
import { Flame } from 'lucide-react';

interface TopBarProps {
  onOpenSamples: () => void;
  onOpenPresetsTab: () => void;
  onTriggerUpload: () => void;
  onResetWorkspace: () => void;
  onOpenBakeModal: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenSamples,
  onOpenPresetsTab,
  onTriggerUpload,
  onResetWorkspace,
  onOpenBakeModal,
}) => {
  return (
    <header className="h-12 shrink-0 bg-[#141411] border-b border-[#272721] px-4 flex items-center justify-between gap-8 select-none">
      {/* Zone 1: Single-line AssetBench brand lockup */}
      <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z"
            stroke="#D99B26"
            strokeWidth="1.6"
            fill="#D99B26"
            fillOpacity="0.14"
          />
          <path
            d="M12 2.5V12M12 12L20.5 7.25M12 12L3.5 7.25M12 12V21.5"
            stroke="#D99B26"
            strokeWidth="1.4"
          />
        </svg>
        <span className="text-[14px] font-semibold tracking-tight text-[#F4F3EE]">
          AssetBench
        </span>
        <span className="text-[#4F4D44] text-sm" aria-hidden="true">
          /
        </span>
        <span className="text-[13px] font-medium text-[#B8B5AA]">
          Isometric World Animator
        </span>
      </div>

      {/* Zone 2: Clean single-line navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[#A8A59A]">
        <button
          type="button"
          onClick={onOpenSamples}
          className="hover:text-[#F4F3EE] hover:underline underline-offset-4 decoration-[#D99B26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Sample Maps
        </button>
        <button
          type="button"
          onClick={onOpenPresetsTab}
          className="hover:text-[#F4F3EE] hover:underline underline-offset-4 decoration-[#D99B26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Presets
        </button>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="hover:text-[#F4F3EE] hover:underline underline-offset-4 decoration-[#D99B26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Upload Map
        </button>
        <button
          type="button"
          onClick={onResetWorkspace}
          className="hover:text-[#F4F3EE] hover:underline underline-offset-4 decoration-[#D99B26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Reset Scene
        </button>
      </nav>

      {/* Zone 3: Single primary gold-accented CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenBakeModal}
          className="h-8 px-4 rounded bg-[#D99B26] hover:bg-[#E7AA34] active:bg-[#C68B1E] text-[#10100E] text-[12px] font-bold tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-[0_0_0_1px_rgba(240,185,75,0.35)]"
        >
          <Flame className="w-3.5 h-3.5 stroke-[2.2]" />
          BAKE MAP
        </button>
      </div>
    </header>
  );
};
