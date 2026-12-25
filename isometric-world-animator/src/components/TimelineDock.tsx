import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Link2,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
} from 'lucide-react';
import { EFFECTS_BY_ID } from '../data/effectsCatalog';
import { EffectId, EffectInstance, TimelineState } from '../types/animator';

interface TimelineDockProps {
  timeline: TimelineState;
  onUpdateTimeline: (patch: Partial<TimelineState>) => void;
  onSeek: (timeSec: number) => void;
  effects: Record<EffectId, EffectInstance>;
  selectedEffectId: EffectId;
  onSelectEffect: (id: EffectId) => void;
  onUpdateEffectTiming: (id: EffectId, startTime: number, endTime: number) => void;
  onRandomizeLights: () => void;
}

const DURATIONS: Array<4 | 6 | 8 | 12 | 24> = [4, 6, 8, 12, 24];
const FPS_LIST: Array<12 | 24 | 30> = [12, 24, 30];
const BLEND_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: 'Off' },
  { value: 0.15, label: '15%' },
  { value: 0.25, label: '25%' },
  { value: 0.35, label: '35%' },
];

export const TimelineDock: React.FC<TimelineDockProps> = ({
  timeline,
  onUpdateTimeline,
  onSeek,
  effects,
  selectedEffectId,
  onSelectEffect,
  onUpdateEffectTiming,
  onRandomizeLights,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const activeEffects = Object.values(effects).filter((e) => e.enabled);

  const scrubFromClientX = (clientX: number) => {
    const el = trackAreaRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(frac * timeline.duration);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    scrubFromClientX(e.clientX);
  };

  const startHandleDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    effectId: EffectId,
    edge: 'start' | 'end'
  ) => {
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const inst = effects[effectId];

    const onMove = (moveEvent: PointerEvent) => {
      const el = trackAreaRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (moveEvent.clientX - rect.left) / Math.max(1, rect.width)));
      if (edge === 'start') {
        onUpdateEffectTiming(effectId, Math.min(frac, inst.endTime - 0.05), inst.endTime);
      } else {
        onUpdateEffectTiming(effectId, inst.startTime, Math.max(frac, inst.startTime + 0.05));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const playheadPct = (timeline.currentTime / Math.max(0.1, timeline.duration)) * 100;
  const tickCount = timeline.duration <= 6 ? timeline.duration : timeline.duration <= 12 ? 6 : 8;

  return (
    <section
      className={`shrink-0 bg-[#141411] border-t border-[#272721] flex flex-col select-none transition-[height] duration-150 ${
        collapsed ? 'h-10' : 'h-[164px]'
      }`}
    >
      {/* Transport & Loop Control Bar */}
      <div className="h-10 shrink-0 px-3 flex items-center justify-between gap-3 border-b border-[#22221C] overflow-x-auto">
        {/* Left: Playback Transport */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSeek(0)}
            title="Jump to start"
            className="h-7 w-7 rounded bg-[#1B1B17] hover:bg-[#26251E] border border-[#2B2A23] text-[#C8C5BA] flex items-center justify-center cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateTimeline({ playing: !timeline.playing })}
            title={timeline.playing ? 'Pause playback' : 'Play animation'}
            className="h-7 px-3 rounded bg-[#D99B26] hover:bg-[#E8AC38] text-[#10100E] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {timeline.playing ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {timeline.playing ? 'Pause' : 'Play'}
          </button>

          <div className="font-mono tabular-nums text-[11.5px] text-[#E6E4DC] px-2">
            <span>{timeline.currentTime.toFixed(2)}s</span>
            <span className="text-[#66645C] mx-1">/</span>
            <span className="text-[#9E9B90]">{timeline.duration.toFixed(2)}s</span>
          </div>
        </div>

        {/* Center: Duration & FPS */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-[#807D72] mr-1">Loop</span>
            <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    onUpdateTimeline({
                      duration: d,
                      currentTime: Math.min(timeline.currentTime, d),
                    })
                  }
                  className={`h-5.5 px-1.5 rounded-[2px] font-mono tabular-nums text-[10.5px] transition-colors cursor-pointer ${
                    timeline.duration === d
                      ? 'bg-[#26251E] text-[#F0B94B]'
                      : 'text-[#8C897E] hover:text-[#DFDDD4]'
                  }`}
                >
                  {d}s
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[11px] text-[#807D72] mr-1">FPS</span>
            <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
              {FPS_LIST.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onUpdateTimeline({ fps: f })}
                  className={`h-5.5 px-1.5 rounded-[2px] font-mono tabular-nums text-[10.5px] transition-colors cursor-pointer ${
                    timeline.fps === f
                      ? 'bg-[#26251E] text-[#F0B94B]'
                      : 'text-[#8C897E] hover:text-[#DFDDD4]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Seamless Loop, End->Start Blend, Test Seam, Sync, Randomize Lights, Collapse */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onUpdateTimeline({ seamlessLoop: !timeline.seamlessLoop })}
            title="Lock loop cycles and enable seamless end-to-start looping"
            className={`h-7 px-2.5 rounded border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              timeline.seamlessLoop
                ? 'bg-[#252216] border-[#D99B26]/55 text-[#F0B94B]'
                : 'bg-[#10100E] border-[#24241E] text-[#8C897E] hover:text-[#DFDDD4]'
            }`}
          >
            <Repeat className="w-3 h-3" />
            Seamless Loop
          </button>

          {timeline.seamlessLoop && (
            <>
              <div
                className="flex items-center gap-1"
                title="Smoothly crossfade the last frames into the start frames so the loop wrap is invisible"
              >
                <span className="text-[10.5px] text-[#807D72] whitespace-nowrap">End→Start Blend</span>
                <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                  {BLEND_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateTimeline({ loopCrossfade: opt.value })}
                      className={`h-5.5 px-1.5 rounded-[2px] font-mono tabular-nums text-[10px] transition-colors cursor-pointer whitespace-nowrap ${
                        Math.abs(timeline.loopCrossfade - opt.value) < 0.01
                          ? 'bg-[#26251E] text-[#F0B94B]'
                          : 'text-[#8C897E] hover:text-[#DFDDD4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const previewLead = Math.min(
                    timeline.duration * 0.45,
                    Math.max(1.4, timeline.duration * (timeline.loopCrossfade || 0.2) + 0.35)
                  );
                  onSeek(Math.max(0, timeline.duration - previewLead));
                  onUpdateTimeline({ playing: true });
                }}
                title="Jump near the end of the loop to watch the last frames blend into the start frames"
                className="h-7 px-2 rounded bg-[#1B1B17] hover:bg-[#26251E] border border-[#2F2E27] text-[#DFDDD4] hover:text-[#F0B94B] text-[11px] font-medium cursor-pointer whitespace-nowrap"
              >
                Test Seam
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onUpdateTimeline({ syncAllEffects: !timeline.syncAllEffects })}
            title="Keep all enabled effects synchronized to loop start and end"
            className={`h-7 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              timeline.syncAllEffects
                ? 'bg-[#252216] border-[#D99B26]/55 text-[#F0B94B]'
                : 'bg-[#10100E] border-[#24241E] text-[#8C897E] hover:text-[#DFDDD4]'
            }`}
          >
            <Link2 className="w-3 h-3" />
            Sync
          </button>

          <button
            type="button"
            onClick={onRandomizeLights}
            title="Generate a new randomized on/off schedule for windows and street lamps"
            className="h-7 px-2 rounded bg-[#10100E] hover:bg-[#1E1E19] border border-[#24241E] text-[#A8A59A] hover:text-[#F0B94B] text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3 h-3" />
            Lights
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand timeline tracks' : 'Collapse timeline'}
            className="h-7 w-7 rounded bg-[#10100E] hover:bg-[#1E1E19] border border-[#24241E] text-[#8C897E] hover:text-[#F4F3EE] flex items-center justify-center cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Multi-Track Interactive Timeline */}
      {!collapsed && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Track Labels */}
          <div className="w-[188px] shrink-0 border-r border-[#22221C] bg-[#131310] flex flex-col">
            <div className="h-6 shrink-0 px-3 border-b border-[#22221C] flex items-center justify-between text-[10.5px] text-[#7D7A70]">
              <span>Active Tracks</span>
              <span className="font-mono tabular-nums">{activeEffects.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto">
              {activeEffects.length === 0 ? (
                <div className="px-3 py-4 text-[11px] text-[#66645C]">
                  Enable effects to schedule clips.
                </div>
              ) : (
                activeEffects.map((inst) => {
                  const def = EFFECTS_BY_ID[inst.id];
                  const isSel = selectedEffectId === inst.id;
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={() => onSelectEffect(inst.id)}
                      className={`w-full h-6.5 px-3 text-left text-[11px] truncate border-b border-[#1C1C17] transition-colors cursor-pointer block ${
                        isSel
                          ? 'bg-[#222018] text-[#F0B94B] font-medium'
                          : 'text-[#B4B1A6] hover:bg-[#1A1A15]'
                      }`}
                    >
                      {def?.name ?? inst.id}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Track Bars + Playhead */}
          <div className="flex-1 min-w-0 flex flex-col relative bg-[#10100E]">
            {/* Scrubbable Ruler */}
            <div
              ref={trackAreaRef}
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              className="h-6 shrink-0 border-b border-[#22221C] relative cursor-ew-resize bg-[#131310]"
            >
              {Array.from({ length: tickCount + 1 }).map((_, idx) => {
                const pct = (idx / tickCount) * 100;
                const sec = (idx / tickCount) * timeline.duration;
                return (
                  <div
                    key={idx}
                    className="absolute top-0 bottom-0 flex flex-col justify-between"
                    style={{ left: `${pct}%` }}
                  >
                    <span className="font-mono tabular-nums text-[9.5px] text-[#757268] pl-1 pt-0.5">
                      {sec.toFixed(sec % 1 === 0 ? 0 : 1)}s
                    </span>
                    <span className="w-px h-1.5 bg-[#36352E]" />
                  </div>
                );
              })}
            </div>

            {/* Track Clip Bars */}
            <div className="flex-1 overflow-y-auto relative">
              {activeEffects.map((inst) => {
                const isSel = selectedEffectId === inst.id;
                const leftPct = inst.startTime * 100;
                const widthPct = Math.max(3, (inst.endTime - inst.startTime) * 100);
                return (
                  <div
                    key={inst.id}
                    onClick={() => onSelectEffect(inst.id)}
                    className={`h-6.5 border-b border-[#1A1A15] relative flex items-center cursor-pointer ${
                      isSel ? 'bg-[#171612]' : ''
                    }`}
                  >
                    <div
                      className={`absolute top-1 bottom-1 rounded-[2px] flex items-center justify-between border transition-colors ${
                        isSel
                          ? 'bg-[#D99B26]/30 border-[#F0B94B]'
                          : 'bg-[#2A261B] border-[#5E4A22] hover:border-[#9E7727]'
                      }`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    >
                      <div
                        onPointerDown={(e) => startHandleDrag(e, inst.id, 'start')}
                        title="Drag to adjust effect start time"
                        className="w-2 h-full cursor-ew-resize hover:bg-[#F0B94B]/60 rounded-l-[1px]"
                      />
                      <div
                        onPointerDown={(e) => startHandleDrag(e, inst.id, 'end')}
                        title="Drag to adjust effect end time"
                        className="w-2 h-full cursor-ew-resize hover:bg-[#F0B94B]/60 rounded-r-[1px]"
                      />
                    </div>
                  </div>
                );
              })}

              {/* End -> Start Seamless Crossfade Blend Zone */}
              {timeline.seamlessLoop && timeline.loopCrossfade > 0.01 && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 right-0 bg-[#D99B26]/10 border-l border-dashed border-[#D99B26]/45 flex items-end justify-end p-1"
                  style={{ width: `${Math.min(45, timeline.loopCrossfade * 100)}%` }}
                >
                  <span className="font-mono text-[9.5px] text-[#F0B94B]/80 bg-[#10100E]/75 px-1 rounded">
                    Blend → 0s ({(timeline.duration * timeline.loopCrossfade).toFixed(1)}s)
                  </span>
                </div>
              )}

              {/* Vertical Gold Playhead Needle */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#F0B94B] z-10"
                style={{ left: `${playheadPct}%` }}
              />
            </div>

            {/* Top Playhead Marker Triangle */}
            <div
              className="pointer-events-none absolute top-0 -translate-x-1/2 w-2.5 h-2.5 bg-[#F0B94B] z-20"
              style={{
                left: `${playheadPct}%`,
                clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
};
