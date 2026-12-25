import React from 'react';

interface GenerateButtonProps {
  title?: string;
  subtitle: string;
  disabled?: boolean;
  isLoading?: boolean;
  onClick: () => void;
  className?: string;
}

export const GenerateButton: React.FC<GenerateButtonProps> = ({
  title = 'GENERATE',
  subtitle,
  disabled = false,
  isLoading = false,
  onClick,
  className = '',
}) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`ab-gen-root group relative block w-full select-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-transform duration-150 active:scale-[0.985] focus-visible:outline-none ${className}`}
    >
      {/* Layer 1: Outer Chamfered Metallic Gold Bevel (uniform on all 8 edges) */}
      <span className="ab-gen-outer block w-full p-[2.5px]">
        {/* Layer 2: Recessed Dark Bronze Groove + Inner Gold Rim */}
        <span className="ab-gen-mid block w-full p-[1.5px]">
          {/* Layer 3: Luminous Amber Energy Plate */}
          <span className="ab-gen-core relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 min-h-[50px] overflow-hidden">
            {/* Subtle luminous energy glow & metallic top/bottom sheen */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 ab-gen-energy opacity-90 group-hover:opacity-100 transition-opacity duration-200"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[#fff6c8] to-transparent opacity-95"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 bottom-0 h-px bg-gradient-to-r from-transparent via-[#ffd466] to-transparent opacity-80"
            />

            {/* Left: Responsive Glowing Magic Wand */}
            <span className="relative z-10 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 36 36"
                className={`ab-gen-wand drop-shadow-[0_0_7px_rgba(255,212,92,0.85)] ${
                  isLoading ? 'animate-pulse' : 'group-hover:scale-105 transition-transform'
                }`}
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M7 29L23 13"
                  stroke="url(#abWandGrad)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M20.2 15.8L23 13"
                  stroke="#FFF7D6"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d="M24 5.5L25.3 10.7L30.5 12L25.3 13.3L24 18.5L22.7 13.3L17.5 12L22.7 10.7L24 5.5Z"
                  fill="#FFF4C2"
                />
                <circle cx="13.5" cy="14" r="1.3" fill="#FFD970" />
                <circle cx="28" cy="20" r="1.1" fill="#FFE8A3" />
                <circle cx="16.5" cy="26.5" r="1" fill="#F5B834" />
                <defs>
                  <linearGradient id="abWandGrad" x1="7" y1="29" x2="23" y2="13" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#C97E18" />
                    <stop offset="0.65" stopColor="#FFD25A" />
                    <stop offset="1" stopColor="#FFF7D6" />
                  </linearGradient>
                </defs>
              </svg>
            </span>

            {/* Center: Fluidly Scaled Sparkles + GENERATE + Subtitle */}
            <span className="relative z-10 flex flex-col items-center justify-center min-w-0 text-center leading-none">
              <span className="inline-flex items-center justify-center gap-1 max-w-full">
                <svg
                  viewBox="0 0 22 22"
                  className="ab-gen-spark shrink-0 drop-shadow-[0_0_5px_rgba(255,214,96,0.85)]"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12.5 2L14.2 8.3L20.5 10L14.2 11.7L12.5 18L10.8 11.7L4.5 10L10.8 8.3L12.5 2Z"
                    fill="#FFE89E"
                  />
                  <path
                    d="M5 14L5.9 16.6L8.5 17.5L5.9 18.4L5 21L4.1 18.4L1.5 17.5L4.1 16.6L5 14Z"
                    fill="#FFD25A"
                  />
                </svg>
                <span className="ab-gen-title font-display font-extrabold uppercase whitespace-nowrap bg-gradient-to-b from-[#FFFCEB] via-[#FFE28A] to-[#F4B432] bg-clip-text text-transparent drop-shadow-[0_2px_7px_rgba(245,168,28,0.55)]">
                  {isLoading ? 'GENERATING…' : title}
                </span>
              </span>
              <span className="ab-gen-subtitle mt-1 font-semibold uppercase text-[#FCE09B] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)] whitespace-nowrap truncate max-w-full">
                {subtitle}
              </span>
            </span>

            {/* Right: Responsive Glowing Double Chevrons >> */}
            <span className="relative z-10 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 28 28"
                className="ab-gen-chevrons drop-shadow-[0_0_7px_rgba(255,204,77,0.85)] group-hover:translate-x-0.5 transition-transform"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M7 7L14 14L7 21"
                  stroke="#FFD66B"
                  strokeWidth="3.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M15 7L22 14L15 21"
                  stroke="#FFF0B8"
                  strokeWidth="3.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </span>
        </span>
      </span>
    </button>
  );
};
