import React from 'react';

interface AssetBenchLogoProps {
  className?: string;
  showStudioTag?: boolean;
}

export function AssetBenchLogo({ className = '', showStudioTag = true }: AssetBenchLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Official Asset Bench isometric cube emblem */}
        <path
          d="M16 3L27.5 9.6V22.4L16 29L4.5 22.4V9.6L16 3Z"
          fill="#0B101B"
          stroke="#F59E0B"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M16 16L27.2 9.7M16 16L4.8 9.7M16 16V28.6"
          stroke="#F59E0B"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <circle cx="16" cy="16" r="2.2" fill="#EF4444" />
      </svg>
      <span className="inline-flex items-baseline gap-1.5">
        <span className="font-display text-[15px] font-bold tracking-[0.06em] uppercase text-[#F1F5F9]">
          ASSET <span className="text-[#EF4444]">BENCH</span>
        </span>
        {showStudioTag && (
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold uppercase tracking-[0.12em] bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/35">
            STUDIO BENCH
          </span>
        )}
      </span>
    </span>
  );
}
