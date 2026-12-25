import React, { useState } from 'react';
import {
  Play,
  Square,
  Minus,
  Plus,
  ChevronDown,
  ChevronRight,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import type {
  LoadedModelAsset,
  ProcessingMode,
  RetopoSettings,
  RetopologyResult,
  TargetUnit,
} from '../engine/types';
import {
  MAX_TARGET_QUADS,
  MIN_TARGET_QUADS,
  TARGET_QUAD_PRESETS,
  formatNumber,
} from '../engine/presets';

interface LeftPanelProps {
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  selectedPartIds: string[];
  settings: RetopoSettings;
  isProcessing: boolean;
  errorMessage: string | null;
  onTogglePart: (partId: string) => void;
  onSelectAllParts: (selectAll: boolean) => void;
  onChangeMode: (mode: ProcessingMode) => void;
  onChangeSettings: (patch: Partial<RetopoSettings>) => void;
  onGenerateRetopology: () => void;
  onCancelProcessing: () => void;
  onQuickExportObj: () => void;
  onQuickExportGlb: () => void;
  onQuickExportReport: () => void;
}

export const LeftPanel: React.FC<LeftPanelProps> = ({
  asset,
  result,
  selectedPartIds,
  settings,
  isProcessing,
  errorMessage,
  onTogglePart,
  onSelectAllParts,
  onChangeMode,
  onChangeSettings,
  onGenerateRetopology,
  onCancelProcessing,
  onQuickExportObj,
  onQuickExportGlb,
  onQuickExportReport,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const eligibleSelectedCount = asset
    ? asset.analysis.parts.filter((p) => p.eligible && selectedPartIds.includes(p.id)).length
    : 0;

  const canGenerate = Boolean(asset && eligibleSelectedCount > 0 && !isProcessing);
  const unitShort = settings.targetUnit === 'quads' ? 'quads' : 'verts';

  const stepTarget = (delta: number) => {
    const next = Math.max(
      MIN_TARGET_QUADS,
      Math.min(MAX_TARGET_QUADS, settings.targetQuads + delta)
    );
    onChangeSettings({ targetQuads: next });
  };

  return (
    <aside className="ab-panel-reticle bg-[#111622] border border-[#94a3b8]/[0.16] p-4 flex flex-col justify-between gap-3 select-none">
      {/* Header */}
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[#e6edf7]">
          CONFIGURE &amp; REMESH
        </h2>
        <div
          className={`font-mono text-[13px] font-bold tabular-nums shrink-0 ${
            settings.targetUnit === 'quads' ? 'text-[#34d399]' : 'text-[#38bdf8]'
          }`}
        >
          {formatNumber(settings.targetQuads)}{' '}
          <span className="text-[10px] font-normal text-[#6b7c94]">/{unitShort}</span>
        </div>
      </div>

      {/* Target Presets Row */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#a5b4c8]">
            Target {settings.targetUnit === 'quads' ? 'Quads' : 'Vertices'}
          </span>
          <div className="flex items-center gap-1">
            {(
              [
                ['quads', 'Quads'],
                ['vertices', 'Verts'],
              ] as Array<[TargetUnit, string]>
            ).map(([unit, label]) => {
              const active = settings.targetUnit === unit;
              return (
                <button
                  key={unit}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onChangeSettings({ targetUnit: unit })}
                  className={`px-2 py-0.5 text-[10px] font-mono transition-colors cursor-pointer border ${
                    active
                      ? unit === 'quads'
                        ? 'border-[#34d399] bg-[#34d399]/14 text-[#34d399] font-semibold'
                        : 'border-[#38bdf8] bg-[#38bdf8]/14 text-[#38bdf8] font-semibold'
                      : 'border-[#94a3b8]/[0.16] text-[#a5b4c8] hover:text-[#e6edf7]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {TARGET_QUAD_PRESETS.map((preset) => {
            const selected = settings.targetQuads === preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={isProcessing}
                onClick={() => onChangeSettings({ targetQuads: preset })}
                className={`py-1.5 text-[11px] font-mono border transition-colors tabular-nums cursor-pointer disabled:opacity-40 ${
                  selected
                    ? 'border-[#f59e0b] bg-[#f59e0b]/18 text-white font-bold'
                    : 'border-[#94a3b8]/[0.16] bg-[#0b0e15] text-[#a5b4c8] hover:border-[#f59e0b]/60 hover:text-[#e6edf7]'
                }`}
              >
                {preset >= 1000 ? `${preset / 1000}K` : preset}
              </button>
            );
          })}
        </div>
      </div>

      {/* Topology Inset Card */}
      <div className="border border-[#94a3b8]/[0.16] bg-[#0b0e15] p-3.5 space-y-3 flex-1 flex flex-col justify-between">
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px]">
            <div>
              <span className="text-[#a5b4c8]">Topology · </span>
              <span className="text-[#e6edf7] font-semibold">
                {settings.mode === 'organic' ? 'Organic' : 'Hard Surface'}
              </span>
            </div>
            <span
              className={`font-mono text-[10px] ${
                settings.targetUnit === 'quads' ? 'text-[#34d399]' : 'text-[#38bdf8]'
              }`}
            >
              {settings.targetUnit === 'quads' ? 'QUAD-FLOW' : 'VERT-BUDGET'}
            </span>
          </div>

          {/* Style Buttons: Organic vs Hard Surface */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['organic', 'Organic', 'Smooth loops'],
                ['hardSurface', 'Hard Surface', 'Sharp creases'],
              ] as Array<[ProcessingMode, string, string]>
            ).map(([modeKey, label, sub]) => {
              const active = settings.mode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onChangeMode(modeKey)}
                  className={`px-2.5 py-2 border text-left transition-colors cursor-pointer disabled:opacity-40 ${
                    active
                      ? 'border-[#f59e0b] bg-[#f59e0b]/16 text-white'
                      : 'border-[#94a3b8]/[0.16] bg-[#111622] text-[#e6edf7] hover:border-[#f59e0b]/55'
                  }`}
                >
                  <div className="text-[11px] font-semibold leading-tight">{label}</div>
                  <div className="text-[10px] text-[#a5b4c8] mt-0.5 leading-tight">{sub}</div>
                </button>
              );
            })}
          </div>

          {/* Compact 2x2 Essential Toggles */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <label className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-[#111622] border border-[#94a3b8]/[0.14] text-[10px] text-[#e6edf7] cursor-pointer">
              <span className="truncate">Sharp Edges</span>
              <input
                type="checkbox"
                disabled={isProcessing}
                checked={settings.preserveSharpFeatures}
                onChange={(e) =>
                  onChangeSettings({ preserveSharpFeatures: e.target.checked })
                }
                className="accent-[#f59e0b] w-3 h-3 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-[#111622] border border-[#94a3b8]/[0.14] text-[10px] text-[#e6edf7] cursor-pointer">
              <span className="truncate">Adaptive</span>
              <input
                type="checkbox"
                disabled={isProcessing}
                checked={settings.adaptiveDistribution}
                onChange={(e) =>
                  onChangeSettings({ adaptiveDistribution: e.target.checked })
                }
                className="accent-[#f59e0b] w-3 h-3 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-[#111622] border border-[#94a3b8]/[0.14] text-[10px] text-[#e6edf7] cursor-pointer">
              <span className="truncate">Surface Snap</span>
              <input
                type="checkbox"
                disabled={isProcessing}
                checked={settings.preserveSurfaceDetail}
                onChange={(e) =>
                  onChangeSettings({ preserveSurfaceDetail: e.target.checked })
                }
                className="accent-[#f59e0b] w-3 h-3 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-1.5 px-2 py-1.5 bg-[#111622] border border-[#94a3b8]/[0.14] text-[10px] text-[#e6edf7] cursor-pointer">
              <span className="truncate">Keep UVs</span>
              <input
                type="checkbox"
                disabled={isProcessing || Boolean(asset && !asset.analysis.hasUVs)}
                checked={settings.preserveUVs && (!asset || asset.analysis.hasUVs)}
                onChange={(e) => onChangeSettings({ preserveUVs: e.target.checked })}
                className="accent-[#f59e0b] w-3 h-3 shrink-0"
              />
            </label>
          </div>

          {/* Collapsible Advanced Drawer */}
          <div>
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex items-center justify-between w-full text-[10px] font-mono text-[#a5b4c8] hover:text-[#38bdf8] transition-colors cursor-pointer py-0.5"
            >
              <span className="flex items-center gap-1">
                {advancedOpen ? (
                  <ChevronDown className="w-3 h-3 text-[#38bdf8]" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span>Advanced Controls</span>
              </span>
              {asset && asset.analysis.parts.length > 1 && (
                <span>
                  {eligibleSelectedCount}/{asset.analysis.parts.length} parts
                </span>
              )}
            </button>

            {advancedOpen && (
              <div className="mt-2 pt-2 border-t border-[#94a3b8]/[0.14] space-y-2 text-[10px]">
                {asset && asset.analysis.parts.length > 1 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[#a5b4c8]">
                      <span>Mesh Parts</span>
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() =>
                          onSelectAllParts(eligibleSelectedCount < asset.analysis.parts.length)
                        }
                        className="text-[#38bdf8] hover:underline cursor-pointer"
                      >
                        {eligibleSelectedCount < asset.analysis.parts.length ? 'All' : 'None'}
                      </button>
                    </div>
                    <div className="max-h-24 overflow-y-auto space-y-0.5 bg-[#0f131d] p-1.5 border border-[#94a3b8]/[0.14]">
                      {asset.analysis.parts.map((part) => (
                        <label
                          key={part.id}
                          className="flex items-center justify-between gap-2 px-1 py-0.5 text-[#e6edf7] cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={selectedPartIds.includes(part.id)}
                              disabled={!part.eligible || isProcessing}
                              onChange={() => onTogglePart(part.id)}
                              className="accent-[#f59e0b] w-3 h-3 shrink-0"
                            />
                            <span className="truncate">{part.name}</span>
                          </span>
                          <span className="font-mono text-[#6b7c94] tabular-nums">
                            {formatNumber(part.triangleCount)}t
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {settings.preserveSharpFeatures && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[#a5b4c8]">
                      <span>Crease Angle</span>
                      <span className="font-mono text-[#e6edf7]">{settings.sharpEdgeThreshold}°</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={90}
                      step={5}
                      disabled={isProcessing}
                      value={settings.sharpEdgeThreshold}
                      onChange={(e) =>
                        onChangeSettings({ sharpEdgeThreshold: Number(e.target.value) })
                      }
                      className="studio-slider"
                    />
                  </div>
                )}

                <label className="flex items-center justify-between text-[#e6edf7] cursor-pointer">
                  <span>Separate material parts</span>
                  <input
                    type="checkbox"
                    disabled={isProcessing}
                    checked={settings.preserveMaterialBoundaries}
                    onChange={(e) =>
                      onChangeSettings({ preserveMaterialBoundaries: e.target.checked })
                    }
                    className="accent-[#f59e0b] w-3 h-3"
                  />
                </label>

                <label className="flex items-center justify-between text-[#e6edf7] cursor-pointer">
                  <span>Allow open boundaries</span>
                  <input
                    type="checkbox"
                    disabled={isProcessing}
                    checked={settings.allowOpenBoundaries}
                    onChange={(e) =>
                      onChangeSettings({ allowOpenBoundaries: e.target.checked })
                    }
                    className="accent-[#f59e0b] w-3 h-3"
                  />
                </label>

                <div className="flex items-center justify-between text-[#6b7c94] opacity-65">
                  <span className="flex items-center gap-1">
                    <span>Symmetry</span>
                    <Lock className="w-2.5 h-2.5" />
                    <span>(WASM N/A)</span>
                  </span>
                  <input type="checkbox" disabled checked={false} readOnly className="w-3 h-3" />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Spec Line */}
        <div className="pt-2.5 border-t border-[#94a3b8]/[0.14] flex items-center justify-between text-[10px] font-mono text-[#6b7c94]">
          <span>Asset Bench · Local WASM</span>
          <span className="text-[#f59e0b]">AB-RTP</span>
        </div>
      </div>

      {/* Error Notice */}
      {errorMessage && (
        <div className="px-3 py-2 bg-[#f59e0b]/12 border border-[#f59e0b]/45 text-[11px] text-[#fca5a5] flex items-start gap-2 leading-snug">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#f59e0b]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Stepper & Export Row */}
      <div className="border border-[#94a3b8]/[0.16] bg-[#0b0e15] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center bg-[#111622] border border-[#94a3b8]/[0.2] overflow-hidden">
            <button
              type="button"
              disabled={isProcessing || settings.targetQuads <= MIN_TARGET_QUADS}
              onClick={() => stepTarget(-500)}
              aria-label="Decrease target count"
              className="px-2 py-1.5 text-[#a5b4c8] hover:text-[#f59e0b] hover:bg-[#151b29] disabled:opacity-35 cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="number"
              min={MIN_TARGET_QUADS}
              max={MAX_TARGET_QUADS}
              step={100}
              disabled={isProcessing}
              value={settings.targetQuads}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!Number.isNaN(val)) {
                  onChangeSettings({
                    targetQuads: Math.max(MIN_TARGET_QUADS, Math.min(MAX_TARGET_QUADS, val)),
                  });
                }
              }}
              aria-label="Exact target count"
              className="w-16 bg-transparent text-center font-mono text-[12px] font-semibold text-[#e6edf7] tabular-nums outline-none"
            />
            <button
              type="button"
              disabled={isProcessing || settings.targetQuads >= MAX_TARGET_QUADS}
              onClick={() => stepTarget(500)}
              aria-label="Increase target count"
              className="px-2 py-1.5 text-[#a5b4c8] hover:text-[#f59e0b] hover:bg-[#151b29] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="text-[11px] font-semibold text-[#34d399] text-right tabular-nums">
            {result ? (
              <span>
                {result.triangleReductionPercent >= 0 ? '−' : '+'}
                {Math.abs(result.triangleReductionPercent).toFixed(0)}% tris ·{' '}
                {result.quadRatioPercent.toFixed(0)}% quads
              </span>
            ) : (
              <span className={settings.targetUnit === 'quads' ? 'text-[#34d399]' : 'text-[#38bdf8]'}>
                {settings.targetUnit === 'vertices' ? 'Vert-matched' : 'Quad-dominant'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#6b7c94] flex-wrap pt-1 border-t border-[#94a3b8]/[0.14]">
          <span>Export:</span>
          <button
            type="button"
            disabled={!result || isProcessing}
            onClick={onQuickExportObj}
            className="text-[#e6edf7] hover:text-[#34d399] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium transition-colors"
          >
            Quad <span className="text-[#34d399] font-mono">.obj</span>
          </button>
          <button
            type="button"
            disabled={!result || isProcessing}
            onClick={onQuickExportGlb}
            className="text-[#e6edf7] hover:text-[#38bdf8] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium transition-colors"
          >
            Mesh <span className="text-[#38bdf8] font-mono">.glb</span>
          </button>
          <button
            type="button"
            disabled={!result || isProcessing}
            onClick={onQuickExportReport}
            className="text-[#e6edf7] hover:text-[#f59e0b] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium transition-colors"
          >
            Report <span className="text-[#a5b4c8] font-mono">.json</span>
          </button>
        </div>
      </div>

      {/* Primary Asset Bench Crimson CTA */}
      {isProcessing ? (
        <button
          type="button"
          onClick={onCancelProcessing}
          className="w-full py-3.5 px-5 bg-[#334155] hover:bg-[#475569] text-[#e6edf7] font-mono text-[13px] font-bold tracking-[0.06em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span>CANCEL REMESH</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={!canGenerate}
          onClick={onGenerateRetopology}
          className="w-full py-3.5 px-5 bg-[#f59e0b] hover:bg-[#fbbf24] disabled:bg-[#151b29] disabled:text-[#6b7c94] text-white font-mono text-[13px] font-bold tracking-[0.06em] uppercase flex items-center justify-center gap-2 shadow-[0_6px_22px_rgba(245, 158, 11,0.34)] transition-all disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>
            REMESH — {formatNumber(settings.targetQuads)} {unitShort.toUpperCase()}
          </span>
        </button>
      )}
    </aside>
  );
};
