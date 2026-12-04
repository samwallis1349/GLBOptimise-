import React, { useState } from 'react';
import { Layers } from 'lucide-react';

interface ServiceImageProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function ServiceImage({ src, alt, title, className = '', style }: ServiceImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#0B101B] text-[#64748B] ${className}`}
        style={style}
      >
        <Layers className="w-6 h-6 text-[#F59E0B]/70 mb-1.5" strokeWidth={1.6} />
        <span className="text-[11px] font-mono text-[#94A3B8] text-center px-2">
          {title ?? alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={className}
      style={style}
      loading="lazy"
    />
  );
}
