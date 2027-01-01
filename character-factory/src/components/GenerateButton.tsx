import React from 'react';
import { ChevronRight, Loader2, Sparkles } from 'lucide-react';

interface GenerateButtonProps {
  title?: string;
  subtitle?: string;
  disabled?: boolean;
  isLoading?: boolean;
  onClick: () => void;
  className?: string;
}

function toCleanTitleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export const GenerateButton: React.FC<GenerateButtonProps> = ({
  title,
  subtitle,
  disabled = false,
  isLoading = false,
  onClick,
  className = '',
}) => {
  const rawLabel = subtitle?.trim() ? subtitle : title || 'Create Starter – £3';
  const label = isLoading ? 'Generating…' : toCleanTitleCase(rawLabel);

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`ab-generate-btn group relative flex items-center justify-center gap-2.5 w-full py-3.5 px-5 rounded-full overflow-hidden select-none cursor-pointer transition-all duration-200 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80 ${className}`}
    >
      {/* Silky diagonal satin sheen on hover */}
      <span
        aria-hidden="true"
        className="ab-generate-sheen pointer-events-none absolute inset-0"
      />

      <span className="relative z-10 inline-flex items-center justify-center gap-2.5 text-[#11100C]">
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <Sparkles className="w-4 h-4 fill-current shrink-0" />
        )}
        <span className="font-display text-[15px] font-bold tracking-tight whitespace-nowrap">
          {label}
        </span>
        <ChevronRight className="w-4 h-4 stroke-[2.5] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
      </span>
    </button>
  );
};
