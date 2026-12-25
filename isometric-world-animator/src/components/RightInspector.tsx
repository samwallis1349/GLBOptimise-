import React from 'react';
import {
  Brush,
  CloudFog,
  Contrast,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Upload,
} from 'lucide-react';
import { EFFECTS_BY_ID } from '../data/effectsCatalog';
import {
  DayNightSettings,
  DepthLayer,
  EffectId,
  EffectInstance,
  MaskLayer,
  TimeOfDayStage,
} from '../types/animator';

export type RightPanelTab = 'effect' | 'daynight';

interface RightInspectorProps {
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  selectedEffectId: EffectId;
  effectInstance: EffectInstance;
  masks: MaskLayer[];
  onToggleEffect: (id: EffectId) => void;
  onUpdateParam: (id: EffectId, key: string, value: number | string | boolean) => void;
  onUpdateEffectMeta: (
    id: EffectId,
    patch: Partial<Pick<EffectInstance, 'maskId' | 'depthLayer' | 'startTime' | 'endTime' | 'syncWithLoop'>>
  ) => void;
  onResetEffect: (id: EffectId) => void;
  onPaintMaskForEffect: (maskId: string) => void;
  dayNight: DayNightSettings;
  onUpdateDayNight: (patch: Partial<DayNightSettings>) => void;
  onSelectTimeStage: (stage: TimeOfDayStage) => void;
  pairedLitMapName: string | null;
  onTriggerUploadLitMap: () => void;
  onClearLitMap: () => void;
}

function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  activeTab,
  onTabChange,
  selectedEffectId,
  effectInstance,
  masks,
  onToggleEffect,
  onUpdateParam,
  onUpdateEffectMeta,
  onResetEffect,
  onPaintMaskForEffect,
  dayNight,
  onUpdateDayNight,
  onSelectTimeStage,
  pairedLitMapName,
  onTriggerUploadLitMap,
  onClearLitMap,
}) => {
  const def = EFFECTS_BY_ID[selectedEffectId];

  return (
    <aside className="w-[292px] shrink-0 bg-[#161613] border-l border-[#272721] flex flex-col min-h-0 select-none">
      {/* Inspector Header Tabs */}
      <div className="h-9 shrink-0 grid grid-cols-2 border-b border-[#272721] bg-[#131310]">
        <button
          type="button"
          onClick={() => onTabChange('effect')}
          className={`text-[12px] font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'effect'
              ? 'text-[#F4F3EE] border-[#D99B26] bg-[#181814]'
              : 'text-[#8C897E] border-transparent hover:text-[#D0CDC2]'
          }`}
        >
          Effect Settings
        </button>
        <button
          type="button"
          onClick={() => onTabChange('daynight')}
          className={`text-[12px] font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'daynight'
              ? 'text-[#F4F3EE] border-[#D99B26] bg-[#181814]'
              : 'text-[#8C897E] border-transparent hover:text-[#D0CDC2]'
          }`}
        >
          Day &amp; Night
        </button>
      </div>

      {/* ==================== EFFECT SETTINGS TAB ==================== */}
      {activeTab === 'effect' && def && (
        <div className="flex-1 overflow-y-auto">
          {/* Effect Header */}
          <div className="px-3.5 py-3 border-b border-[#24241E]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[13.5px] font-semibold text-[#F4F3EE] truncate">
                {def.name}
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onResetEffect(def.id)}
                  title="Reset parameters to default"
                  className="p-1 rounded text-[#7D7A70] hover:text-[#F4F3EE] hover:bg-[#25241E] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectInstance.enabled}
                  onClick={() => onToggleEffect(def.id)}
                  className={`w-8 h-4.5 rounded-full p-0.5 transition-colors cursor-pointer border ${
                    effectInstance.enabled
                      ? 'bg-[#D99B26] border-[#F0B94B]/60'
                      : 'bg-[#11110E] border-[#33322B]'
                  }`}
                >
                  <span
                    className={`block w-3 h-3 rounded-full transition-transform ${
                      effectInstance.enabled
                        ? 'translate-x-3.5 bg-[#10100E]'
                        : 'translate-x-0 bg-[#6D6A61]'
                    }`}
                  />
                </button>
              </div>
            </div>
            <p className="text-[11.5px] text-[#8B887D] mt-1 leading-relaxed">
              {def.shortDesc}
            </p>
            {!effectInstance.enabled && (
              <button
                type="button"
                onClick={() => onToggleEffect(def.id)}
                className="mt-2.5 w-full h-7 rounded bg-[#232016] hover:bg-[#2E291B] border border-[#D99B26]/40 text-[#F0B94B] text-[11.5px] font-medium transition-colors cursor-pointer"
              >
                Enable {def.name}
              </button>
            )}
          </div>

          {/* Contextual Parameters */}
          <div className="px-3.5 py-3 space-y-3.5 border-b border-[#24241E]">
            {def.params.map((param) => {
              const rawValue = effectInstance.params[param.key] ?? param.defaultValue;

              if (param.type === 'slider' || param.type === 'angle') {
                const numVal = typeof rawValue === 'number' ? rawValue : Number(param.defaultValue);
                const min = param.min ?? 0;
                const max = param.max ?? 1;
                const step = param.step ?? 0.01;
                const displayVal =
                  param.type === 'angle'
                    ? `${Math.round(numVal)}${param.unit ?? '°'}`
                    : param.unit === '×'
                    ? `${numVal.toFixed(2)}×`
                    : max <= 2 && min >= -1
                    ? `${Math.round(numVal * 100)}%`
                    : numVal.toFixed(2);

                return (
                  <div key={param.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <label className="text-[#C8C5BA]">{param.label}</label>
                      <span className="font-mono tabular-nums text-[11px] text-[#F0B94B]">
                        {displayVal}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={numVal}
                      onChange={(e) => {
                        if (!effectInstance.enabled) onToggleEffect(def.id);
                        onUpdateParam(def.id, param.key, parseFloat(e.target.value));
                      }}
                      className="ab-slider w-full"
                    />
                  </div>
                );
              }

              if (param.type === 'color') {
                const strVal = typeof rawValue === 'string' ? rawValue : String(param.defaultValue);
                return (
                  <div key={param.key} className="flex items-center justify-between gap-2">
                    <label className="text-[11.5px] text-[#C8C5BA]">{param.label}</label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#9E9B90] uppercase">
                        {strVal}
                      </span>
                      <input
                        type="color"
                        value={strVal}
                        onChange={(e) => {
                          if (!effectInstance.enabled) onToggleEffect(def.id);
                          onUpdateParam(def.id, param.key, e.target.value);
                        }}
                        className="w-7 h-6 rounded bg-transparent border border-[#35342C] cursor-pointer p-0"
                      />
                    </div>
                  </div>
                );
              }

              if (param.type === 'select' && param.options) {
                const strVal = typeof rawValue === 'string' ? rawValue : String(param.defaultValue);
                return (
                  <div key={param.key} className="space-y-1.5">
                    <label className="text-[11.5px] text-[#C8C5BA] block">{param.label}</label>
                    <select
                      value={strVal}
                      onChange={(e) => {
                        if (!effectInstance.enabled) onToggleEffect(def.id);
                        onUpdateParam(def.id, param.key, e.target.value);
                      }}
                      className="w-full h-8 px-2.5 rounded bg-[#10100E] border border-[#2D2C25] hover:border-[#454337] text-[12px] text-[#F4F3EE] outline-none focus:border-[#D99B26] cursor-pointer"
                    >
                      {param.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              return null;
            })}
          </div>

          {/* Mask Assignment */}
          {def.usesMask && (
            <div className="px-3.5 py-3 space-y-2.5 border-b border-[#24241E]">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-[#C8C5BA]">Effect Mask</span>
                <button
                  type="button"
                  onClick={() => onPaintMaskForEffect(effectInstance.maskId)}
                  className="text-[11px] text-[#F0B94B] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Brush className="w-3 h-3" />
                  Paint Mask
                </button>
              </div>
              <select
                value={effectInstance.maskId}
                onChange={(e) => onUpdateEffectMeta(def.id, { maskId: e.target.value })}
                className="w-full h-8 px-2.5 rounded bg-[#10100E] border border-[#2D2C25] text-[12px] text-[#F4F3EE] outline-none focus:border-[#D99B26] cursor-pointer"
              >
                {masks.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Depth-Aware Layering */}
          {def.supportsDepthLayer && (
            <div className="px-3.5 py-3 space-y-2 border-b border-[#24241E]">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-[#C8C5BA]">Depth Layer</span>
                <span className="text-[10.5px] text-[#7D7A70]">Building occlusion</span>
              </div>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                {(
                  [
                    { id: 'behind', label: 'Behind' },
                    { id: 'mid', label: 'Mid' },
                    { id: 'front', label: 'Front' },
                  ] as Array<{ id: DepthLayer; label: string }>
                ).map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => onUpdateEffectMeta(def.id, { depthLayer: layer.id })}
                    className={`h-6.5 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer ${
                      effectInstance.depthLayer === layer.id
                        ? 'bg-[#25241E] text-[#F0B94B]'
                        : 'text-[#8C897E] hover:text-[#DFDDD4]'
                    }`}
                  >
                    {layer.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Individual Effect Timing */}
          <div className="px-3.5 py-3 space-y-2.5">
            <span className="text-[11.5px] font-medium text-[#C8C5BA] block">
              Timeline Window
            </span>
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#8B887D]">Start</span>
                  <span className="font-mono tabular-nums text-[#D4D1C7]">
                    {Math.round(effectInstance.startTime * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.01}
                  value={effectInstance.startTime}
                  onChange={(e) => {
                    const nextStart = parseFloat(e.target.value);
                    onUpdateEffectMeta(def.id, {
                      startTime: Math.min(nextStart, effectInstance.endTime - 0.05),
                    });
                  }}
                  className="ab-slider w-full"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#8B887D]">End</span>
                  <span className="font-mono tabular-nums text-[#D4D1C7]">
                    {Math.round(effectInstance.endTime * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={effectInstance.endTime}
                  onChange={(e) => {
                    const nextEnd = parseFloat(e.target.value);
                    onUpdateEffectMeta(def.id, {
                      endTime: Math.max(nextEnd, effectInstance.startTime + 0.05),
                    });
                  }}
                  className="ab-slider w-full"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DAY & NIGHT CONTROLLER TAB ==================== */}
      {activeTab === 'daynight' && (
        <div className="flex-1 overflow-y-auto">
          {/* 4-Stage Presets */}
          <div className="px-3.5 py-3 border-b border-[#24241E] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#F4F3EE]">Time of Day</span>
              <span className="font-mono tabular-nums text-[12px] text-[#F0B94B]">
                {formatHour(dayNight.timeOfDay)}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
              {(
                [
                  { id: 'morning', label: 'Morning', icon: Sunrise },
                  { id: 'day', label: 'Day', icon: Sun },
                  { id: 'sunset', label: 'Sunset', icon: Sunset },
                  { id: 'night', label: 'Night', icon: Moon },
                ] as Array<{ id: TimeOfDayStage; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map(({ id, label, icon: Icon }) => {
                const active = dayNight.stage === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTimeStage(id)}
                    className={`py-1.5 rounded-[3px] flex flex-col items-center gap-1 text-[10.5px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#25241E] text-[#F0B94B]'
                        : 'text-[#8C897E] hover:text-[#DFDDD4]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Continuous 24h Solar Arc Scrubber */}
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px] text-[#8B887D]">
                <span>Solar Position</span>
                <span className="font-mono tabular-nums">00:00 — 24:00</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={0.1}
                value={dayNight.timeOfDay}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  let stage: TimeOfDayStage = 'day';
                  if (val >= 5 && val < 9.5) stage = 'morning';
                  else if (val >= 9.5 && val < 17) stage = 'day';
                  else if (val >= 17 && val < 20.5) stage = 'sunset';
                  else stage = 'night';
                  onUpdateDayNight({ timeOfDay: val, stage });
                }}
                className="ab-slider w-full"
              />
            </div>
          </div>

          {/* Cycle & Transition Controls */}
          <div className="px-3.5 py-3 border-b border-[#24241E] space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[12px] text-[#D4D1C7]">Animate Day / Night Cycle</span>
              <input
                type="checkbox"
                checked={dayNight.autoCycle}
                onChange={(e) => onUpdateDayNight({ autoCycle: e.target.checked })}
                className="accent-[#D99B26] w-3.5 h-3.5 cursor-pointer"
              />
            </label>

            <div className="space-y-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-[#C8C5BA]">Transition Duration</span>
                <span className="font-mono tabular-nums text-[#F0B94B]">
                  {dayNight.transitionDuration}s
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={48}
                step={2}
                value={dayNight.transitionDuration}
                onChange={(e) =>
                  onUpdateDayNight({ transitionDuration: parseInt(e.target.value, 10) })
                }
                className="ab-slider w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-[#C8C5BA]">Global Lighting Shift</span>
                <span className="font-mono tabular-nums text-[#F0B94B]">
                  {Math.round(dayNight.globalLightingStrength * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={dayNight.globalLightingStrength}
                onChange={(e) =>
                  onUpdateDayNight({ globalLightingStrength: parseFloat(e.target.value) })
                }
                className="ab-slider w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-[#C8C5BA] flex items-center gap-1.5">
                  <CloudFog className="w-3.5 h-3.5 text-[#8B887D]" />
                  Atmospheric Fog
                </span>
                <span className="font-mono tabular-nums text-[#F0B94B]">
                  {Math.round(dayNight.atmosphericFog * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={dayNight.atmosphericFog}
                onChange={(e) =>
                  onUpdateDayNight({ atmosphericFog: parseFloat(e.target.value) })
                }
                className="ab-slider w-full"
              />
            </div>
          </div>

          {/* Habitat Night Relighting, Bloom & Paired Lit-Map Difference Glow */}
          <div className="px-3.5 py-3 border-b border-[#24241E] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-medium text-[#9E9B90] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D99B26]" />
                Relighting &amp; Glow Pipeline
              </span>
            </div>

            <label className="flex items-center justify-between text-[12px] text-[#CFCBC0] cursor-pointer">
              <span>Night ground relighting (punch-through)</span>
              <input
                type="checkbox"
                checked={dayNight.nightRelight !== false}
                onChange={(e) => onUpdateDayNight({ nightRelight: e.target.checked })}
                className="accent-[#D99B26] w-3.5 h-3.5 cursor-pointer"
              />
            </label>

            <div className="space-y-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-[#C8C5BA]">Additive Light Bloom</span>
                <span className="font-mono tabular-nums text-[#F0B94B]">
                  {Math.round((dayNight.lightBloom ?? 0.65) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={dayNight.lightBloom ?? 0.65}
                onChange={(e) =>
                  onUpdateDayNight({ lightBloom: parseFloat(e.target.value) })
                }
                className="ab-slider w-full"
              />
            </div>

            {/* Paired Lit/Unlit Map Difference Extractor */}
            <div className="p-2.5 rounded bg-[#12120F] border border-[#26251F] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#D6D3C8]">
                  Paired Lit Map (Lit − Unlit)
                </span>
                {pairedLitMapName && (
                  <button
                    type="button"
                    onClick={onClearLitMap}
                    title="Remove paired lit map"
                    className="p-0.5 rounded text-[#8C897E] hover:text-[#F87171] hover:bg-[#23221C] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {pairedLitMapName ? (
                <>
                  <div className="text-[10.5px] text-[#F0B94B] truncate">
                    Active: {pairedLitMapName}
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#9E9B90]">Extracted Glow Strength</span>
                      <span className="font-mono tabular-nums text-[#F0B94B]">
                        {Math.round((dayNight.pairedGlowIntensity ?? 1.0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={dayNight.pairedGlowIntensity ?? 1.0}
                      onChange={(e) =>
                        onUpdateDayNight({ pairedGlowIntensity: parseFloat(e.target.value) })
                      }
                      className="ab-slider w-full"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[10.5px] text-[#7D7A70] leading-snug">
                    Upload a lit version of your map to subtract pure painted light glow automatically.
                  </p>
                  <button
                    type="button"
                    onClick={onTriggerUploadLitMap}
                    className="w-full h-7 rounded bg-[#1D1C17] hover:bg-[#28261E] border border-[#35332A] hover:border-[#D99B26]/50 text-[11px] font-medium text-[#E5E2D8] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3 h-3 text-[#D99B26]" />
                    <span>Upload Lit Map Pair</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Synchronized World Behaviours */}
          <div className="px-3.5 py-3 space-y-2.5">
            <span className="text-[11.5px] font-medium text-[#9E9B90] block">
              Automatic Environment Behaviours
            </span>

            {(
              [
                { key: 'skyTransition', label: 'Sky colour transitions' },
                { key: 'windowLightsAutoOn', label: 'Window lights turn on at dusk' },
                { key: 'streetLampsAutoOn', label: 'Street lamps activate at night' },
                { key: 'starsAtNight', label: 'Stars appear in night sky' },
                { key: 'moonAndClouds', label: 'Moon & drifting sky clouds' },
              ] as Array<{ key: keyof DayNightSettings; label: string }>
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between text-[12px] text-[#CFCBC0] cursor-pointer py-0.5"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(dayNight[item.key])}
                  onChange={(e) => onUpdateDayNight({ [item.key]: e.target.checked })}
                  className="accent-[#D99B26] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* ==================== ALWAYS-ACCESSIBLE BRIGHTNESS & CONTRAST DOCK ==================== */}
      <div className="shrink-0 px-3.5 py-2.5 border-t border-[#272721] bg-[#131310] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wide text-[#B8B5AA] flex items-center gap-1.5">
            <Contrast className="w-3.5 h-3.5 text-[#D99B26]" />
            Brightness &amp; Contrast
          </span>
          {(Math.abs(dayNight.brightness ?? 0) > 0.005 || Math.abs(dayNight.contrast ?? 0) > 0.005) && (
            <button
              type="button"
              onClick={() => onUpdateDayNight({ brightness: 0, contrast: 0 })}
              title="Reset brightness and contrast"
              className="text-[10.5px] text-[#F0B94B] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Reset
            </button>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="text-[#A8A59B] flex items-center gap-1">
              <Sun className="w-3 h-3 text-[#8C897E]" />
              Brightness
            </label>
            <span className="font-mono tabular-nums text-[10.5px] text-[#F0B94B]">
              {(dayNight.brightness ?? 0) > 0 ? '+' : ''}
              {Math.round((dayNight.brightness ?? 0) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={0.5}
            step={0.01}
            value={dayNight.brightness ?? 0}
            onChange={(e) => onUpdateDayNight({ brightness: parseFloat(e.target.value) })}
            className="ab-slider w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="text-[#A8A59B] flex items-center gap-1">
              <Contrast className="w-3 h-3 text-[#8C897E]" />
              Contrast
            </label>
            <span className="font-mono tabular-nums text-[10.5px] text-[#F0B94B]">
              {(dayNight.contrast ?? 0) > 0 ? '+' : ''}
              {Math.round((dayNight.contrast ?? 0) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={0.5}
            step={0.01}
            value={dayNight.contrast ?? 0}
            onChange={(e) => onUpdateDayNight({ contrast: parseFloat(e.target.value) })}
            className="ab-slider w-full"
          />
        </div>
      </div>
    </aside>
  );
};
