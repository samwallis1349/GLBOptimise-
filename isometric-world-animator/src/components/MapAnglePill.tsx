import React from 'react';
import { formatMapAngle } from '../../../src/shared/image/mapAngle.js';

export interface MapAngleState {
  degrees: number | null;
  turn: number; // 45 = an even diamond
  source: 'measured' | 'estimate' | 'manual' | 'unknown';
}

export const UNKNOWN_MAP_ANGLE: MapAngleState = { degrees: null, turn: 45, source: 'unknown' };

export function toMapAngleState(m: { degrees: number | null; confidence: string; turn: number }): MapAngleState {
  if (m.degrees == null) return UNKNOWN_MAP_ANGLE;
  return { degrees: m.degrees, turn: m.turn, source: m.confidence === 'high' ? 'measured' : 'estimate' };
}

const NOTES: Record<MapAngleState['source'], string> = {
  measured: 'Measured from the streets and walls in your map.',
  estimate: 'An estimate: the lines in this map are not very clear. Nudge it until the grid follows the streets.',
  manual: 'Set by you.',
  unknown: 'No clear streets or walls to measure. Set it by hand: slide until the grid follows the ground.',
};

interface MapAnglePillProps {
  angle: MapAngleState;
  open: boolean;
  onToggle: () => void;
  onChange: (deg: number) => void;
  onReset: () => void;
}

/** Pill in the viewport with the map's camera angle. Opens a grid over the map and a slider to correct it. */
export const MapAnglePill: React.FC<MapAnglePillProps> = ({ angle, open, onToggle, onChange, onReset }) => {
  const label = formatMapAngle({
    degrees: angle.degrees,
    confidence: angle.source === 'estimate' ? 'low' : 'high',
  });
  const value = angle.degrees ?? 30;
  const nudge = (d: number) => onChange(Math.max(12, Math.min(80, value + d)));
  return (
    <div data-viewport-interactive="true" className="absolute top-3 right-3 z-30 flex flex-col items-end gap-2 cursor-default">
      <button
        type="button"
        data-map-angle-pill
        onClick={onToggle}
        aria-expanded={open}
        aria-label={label ? `Map camera angle ${label}` : 'Map angle not found. Set it by hand.'}
        title="Camera angle of this map"
        className={`h-7 px-3 rounded-full border text-[12px] font-mono font-semibold tabular-nums cursor-pointer shadow-lg ${
          open
            ? 'bg-[#2A2110] border-[#F0B94B] text-[#F0B94B]'
            : 'bg-[#10100E]/90 border-[#D99B26]/60 text-[#F0B94B] hover:bg-[#2A2110]'
        }`}
      >
        <span aria-hidden="true">📐</span> {label || 'Set angle'}
      </button>
      {open && (
        <div className="w-60 p-3 space-y-2.5 bg-[#161613] border border-[#3B382D] shadow-2xl text-[11.5px] text-[#B8B5AA]">
          <div className="text-[12px] font-semibold text-[#F4F3EE]">Map camera angle</div>
          <p className="leading-snug">{NOTES[angle.source]}</p>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Lower angle by half a degree" onClick={() => nudge(-0.5)} className="w-7 h-7 shrink-0 bg-[#10100E] border border-[#2C2B25] text-[#F4F3EE] cursor-pointer">−</button>
            <input type="range" min={12} max={80} step={0.5} value={value} aria-label="Map camera angle" onChange={(e) => onChange(parseFloat(e.target.value))} className="ab-slider flex-1 min-w-0" />
            <button type="button" aria-label="Raise angle by half a degree" onClick={() => nudge(0.5)} className="w-7 h-7 shrink-0 bg-[#10100E] border border-[#2C2B25] text-[#F4F3EE] cursor-pointer">+</button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono tabular-nums text-[#F0B94B]">{value.toFixed(1)}°</span>
            <button type="button" onClick={onReset} className="text-[#F0B94B] hover:underline cursor-pointer">Measure again</button>
          </div>
          <p className="text-[10.5px] text-[#7A776D] leading-snug">30° is the usual 2:1 isometric grid. Measured on your device.</p>
        </div>
      )}
    </div>
  );
};
