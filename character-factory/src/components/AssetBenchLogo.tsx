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
      ? 'w-8 h-8 rounded-lg'
      : 'w-10 h-10 rounded-xl';

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div
        className={`${boxCls} bg-gradient-to-br from-amber-400/25 to-amber-600/10 border border-amber-400/55 flex items-center justify-center overflow-hidden shadow-[0_0_18px_rgba(245,184,52,0.3)] shrink-0`}
      >
        {logoUrl ? (
          <img
            src={logoUrl}
            alt="AssetBench Business Logo"
            className="w-full h-full object-contain p-0.5"
            referrerPolicy="no-referrer"
          />
        ) : (
          <svg
            viewBox="0 0 32 32"
            className={size === 'sm' ? 'w-5 h-5' : 'w-6 h-6'}
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M16 3L27.5 9.6V22.4L16 29L4.5 22.4V9.6L16 3Z"
              stroke="#FFD15C"
              strokeWidth="2.2"
              fill="rgba(245,184,52,0.18)"
            />
            <path
              d="M16 3V16M16 16L27.5 9.6M16 16L4.5 9.6M16 16V29"
              stroke="#F5B834"
              strokeWidth="1.8"
            />
          </svg>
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
