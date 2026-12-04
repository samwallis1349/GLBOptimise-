import React from 'react';

interface AssetBenchLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AssetBenchLogoProps['size']>, string> = {
  sm: 'w-5 h-5',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

/**
 * Official Asset Bench 3D isometric AB hexagon emblem.
 * Uses a precision hexagon clip-path centered on the glowing amber rim
 * to cleanly isolate the emblem without any background artifacts.
 */
export const AssetBenchLogo: React.FC<AssetBenchLogoProps> = ({
  size = 'md',
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${SIZE_CLASSES[size]} ${className}`}
      style={{
        filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.32))',
      }}
    >
      <span
        className="relative block w-full h-full overflow-hidden bg-[#0a1120]"
        style={{
          clipPath: 'polygon(50% 2%, 95% 26.5%, 95% 73.5%, 50% 98%, 5% 73.5%, 5% 26.5%)',
        }}
      >
        <img
          src="/assets/aistudio/Gemini_Generated_Image_4q2rho4q2rho4q2r_c62faba4.jpg"
          alt="Asset Bench logo"
          referrerPolicy="no-referrer"
          draggable={false}
          className="w-full h-full object-cover pointer-events-none"
          style={{
            transform: 'scale(1.88) translateY(2%)',
            transformOrigin: '50% 48%',
          }}
        />
      </span>
    </span>
  );
};
