import React from 'react';

interface AssetBenchLogoProps {
  logoUrl?: string;
  size?: 'sm' | 'md';
  showTagline?: boolean;
  showWordmark?: boolean;
}

export const AssetBenchLogo: React.FC<AssetBenchLogoProps> = ({
  logoUrl,
  size = 'md',
  showTagline = true,
  showWordmark = true,
}) => {
  const boxCls =
    size === 'sm'
      ? 'w-9 h-9 rounded-[10px]'
      : 'w-11 h-11 rounded-[12px]';

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div
        className={`${boxCls} bg-[#090807] border border-amber-400/45 flex items-center justify-center overflow-hidden shadow-[0_0_20px_rgba(245,176,36,0.34)] shrink-0`}
      >
        {logoUrl ? (
          <img
            src={logoUrl}
            alt="AssetBench Business Logo"
            className="w-full h-full object-contain p-0.5"
            referrerPolicy="no-referrer"
          />
        ) : (
          <img
            src="/assetbench-logo.svg"
            alt="AssetBench Logo"
            className="w-full h-full object-cover"
          />
        )}
      </div>
      {showWordmark && (
        <div className="leading-tight">
          <div
            className={`font-display font-bold tracking-tight whitespace-nowrap ${
              size === 'sm' ? 'text-sm' : 'text-lg'
            }`}
          >
            <span className="text-stone-100">Asset</span>
            <span className="text-amber-400">Bench</span>
          </div>
          {showTagline && (
            <div className="text-[11px] text-stone-400 whitespace-nowrap">
              Small tools. Bigger worlds.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
