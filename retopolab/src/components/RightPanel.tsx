import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  MinusCircle,
  Download,
  ChevronDown,
  ChevronRight,
  Eye,
  X,
} from 'lucide-react';
import type {
  LoadedModelAsset,
  QualityStatus,
  RetopologyResult,
} from '../engine/types';
import { formatBytes, formatDuration, formatNumber } from '../engine/presets';
import { AssetBenchLogo } from './AssetBenchLogo';

interface RightPanelProps {
  open: boolean;
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  deviationTolerancePercent: number;
  isProcessing: boolean;
  onClose: () => void;
  onChangeDeviationTolerance: (tolerancePercent: number) => void;
  onShowHeatmap: () => void;
  onQuickExportObj: () => void;
  onQuickExportGlb: () => void;
  onQuickExportReport: () => void;
}

const STATUS_META: Record<
  QualityStatus,
  { label: string; textClass: string; Icon: React.FC<{ className?: string }> }
> = {
  passed: {
    label: 'Passed',
    textClass: 'text-[#5fce8f]',
    Icon: CheckCircle2,
  },
  warning: {
    label: 'Warning',
    textClass: 'text-[#fbbf24]',
    Icon: AlertTriangle,
  },
  failed: {
    label: 'Failed',
    textClass: 'text-[#ef4444]',
    Icon: XCircle,
  },
  'not-measured': {
    label: 'Not measured',
    textClass: 'text-[#6b7c94]',
    Icon: MinusCircle,
  },
};

export const RightPanel: React.FC<RightPanelProps> = ({
  open,
  asset,
  result,
  deviationTolerancePercent,
  isProcessing,
  onClose,
  onChangeDeviationTolerance,
  onShowHeatmap,
  onQuickExportObj,
  onQuickExportGlb,
  onQuickExportReport,
}) => {
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>(null);

  if (!open || !asset) return null;

  const analysis = asset.analysis;

  return (
    <div
      className="fixed inset-0 z-40 bg-[#060a13]/75 flex justify-end p-3"
      onClick={onClose}
    >
      <aside
        className="w-[min(350px,94vw)] h-full bg-[#0d1628] border border-[#94a3b8]/[0.2] shadow-2xl flex flex-col min-h-0 overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#94a3b8]/[0.14] bg-[#0a1120] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <AssetBenchLogo size="sm" />
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#ef4444]">
              {result ? 'Quality & Deviation' : 'Mesh Analysis'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#111c31] transition-colors cursor-pointer"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!result ? (
          <div className="flex-1 overflow-y-auto divide-y divide-[#94a3b8]/[0.12]">
            <section className="p-4 space-y-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">Bounds (W × H × D)</span>
                <span className="font-mono text-[#e6edf7] tabular-nums">
                  {analysis.boundingBoxSize.map((n) => n.toFixed(2)).join(' × ')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">Surface Area</span>
                <span className="font-mono text-[#e6edf7] tabular-nums">
                  {analysis.surfaceArea.toFixed(2)} u²
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">Connected Shells</span>
                <span className="font-mono text-[#e6edf7] tabular-nums">
                  {analysis.totalConnectedComponents}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">Open Edges</span>
                <span
                  className={`font-mono tabular-nums ${
                    analysis.totalBoundaryEdges > 0 ? 'text-[#fbbf24]' : 'text-[#5fce8f]'
                  }`}
                >
                  {formatNumber(analysis.totalBoundaryEdges)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">Non-Manifold</span>
                <span
                  className={`font-mono tabular-nums ${
                    analysis.totalNonManifoldEdges > 0 ? 'text-[#ef4444]' : 'text-[#5fce8f]'
                  }`}
                >
                  {formatNumber(analysis.totalNonManifoldEdges)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#a5b4c8]">UVs / Normals</span>
                <span className="font-mono text-[#e6edf7]">
                  {analysis.hasUVs ? 'Yes' : 'No'} / {analysis.hasNormals ? 'Yes' : 'Calc'}
                </span>
              </div>
            </section>

            {analysis.warnings.length > 0 && (
              <section className="p-4 space-y-2">
                <div className="text-[11px] font-semibold text-[#e6edf7]">Notes</div>
                {analysis.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 bg-[#fbbf24]/12 border border-[#fbbf24]/35 text-[11px] text-[#e6edf7] leading-snug"
                  >
                    {w}
                  </div>
                ))}
              </section>
            )}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto divide-y divide-[#94a3b8]/[0.12]">
              {/* Comparison Table */}
              <section className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#e6edf7]">
                    Previous vs Post
                  </span>
                  {(() => {
                    const overall = STATUS_META[result.overallStatus];
                    const OverallIcon = overall.Icon;
                    return (
                      <span
                        className={`flex items-center gap-1 text-[11px] font-medium ${overall.textClass}`}
                      >
                        <OverallIcon className="w-3.5 h-3.5" />
                        <span>{overall.label}</span>
                      </span>
                    );
                  })()}
                </div>

                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#94a3b8]/[0.16] text-[#6b7c94]">
                      <th className="text-left font-medium pb-1.5">Metric</th>
                      <th className="text-right font-medium pb-1.5 text-[#38bdf8]">Previous</th>
                      <th className="text-right font-medium pb-1.5 text-[#34d399]">Post</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#94a3b8]/[0.1] font-mono tabular-nums">
                    <tr>
                      <td className="py-1.5 font-sans text-[#a5b4c8]">Quads</td>
                      <td className="py-1.5 text-right text-[#6b7c94]">—</td>
                      <td className="py-1.5 text-right text-[#34d399] font-semibold">
                        {formatNumber(result.totalTrueQuads)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 font-sans text-[#a5b4c8]">Vertices</td>
                      <td className="py-1.5 text-right text-[#38bdf8]/90">
                        {formatNumber(analysis.totalVertices)}
                      </td>
                      <td className="py-1.5 text-right text-[#e6edf7]">
                        {formatNumber(result.totalVertices)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 font-sans text-[#a5b4c8]">Triangles</td>
                      <td className="py-1.5 text-right text-[#a5b4c8]">
                        {formatNumber(analysis.totalTriangles)}
                      </td>
                      <td className="py-1.5 text-right text-[#e6edf7]">
                        {formatNumber(result.totalTriangulatedTriangles)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 font-sans text-[#a5b4c8]">Est. Size</td>
                      <td className="py-1.5 text-right text-[#a5b4c8]">
                        {formatBytes(analysis.fileSizeBytes)}
                      </td>
                      <td className="py-1.5 text-right text-[#e6edf7]">
                        ~{formatBytes(result.estimatedGlbBytes)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="flex items-center justify-between text-[11px] font-mono text-[#a5b4c8] pt-1">
                  <span>Quad ratio: {result.quadRatioPercent.toFixed(1)}%</span>
                  <span>{formatDuration(result.totalProcessingTimeMs)}</span>
                </div>
              </section>

              {/* Surface Deviation */}
              <section className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#e6edf7]">
                    Surface Deviation
                  </span>
                  <button
                    type="button"
                    onClick={onShowHeatmap}
                    className="flex items-center gap-1 text-[11px] text-[#38bdf8] hover:text-[#ef4444] transition-colors cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Heatmap</span>
                  </button>
                </div>

                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#a5b4c8]">Average</span>
                    <span className="font-mono text-[#e6edf7] tabular-nums">
                      {result.deviation.averagePercentOfDiagonal.toFixed(2)}% diag
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#a5b4c8]">Maximum</span>
                    <span className="font-mono text-[#e6edf7] tabular-nums">
                      {result.deviation.maxPercentOfDiagonal.toFixed(2)}% diag
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#a5b4c8]">Within Tolerance</span>
                    <span className="font-mono text-[#34d399] font-semibold tabular-nums">
                      {result.deviation.withinTolerancePercent.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[#6b7c94]">Tolerance (% bbox diag)</span>
                    <span className="font-mono text-[#e6edf7] tabular-nums">
                      {deviationTolerancePercent.toFixed(2)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={5.0}
                    step={0.25}
                    value={deviationTolerancePercent}
                    onChange={(e) => onChangeDeviationTolerance(Number(e.target.value))}
                    className="ab-gradient-slider"
                  />
                </div>
              </section>

              {/* 10 Quality Checks */}
              <section className="p-4 space-y-2">
                <span className="text-[12px] font-semibold text-[#e6edf7] block">
                  10 Quality Checks
                </span>
                <div className="divide-y divide-[#94a3b8]/[0.1] border border-[#94a3b8]/[0.16] bg-[#060a13] overflow-hidden">
                  {result.qualityChecks.map((check) => {
                    const meta = STATUS_META[check.status];
                    const Icon = meta.Icon;
                    const expanded = expandedCheckId === check.id;

                    return (
                      <div key={check.id}>
                        <button
                          type="button"
                          onClick={() => setExpandedCheckId(expanded ? null : check.id)}
                          className="w-full px-3 py-2 text-left hover:bg-[#111c31] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {expanded ? (
                              <ChevronDown className="w-3 h-3 text-[#6b7c94] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-[#6b7c94] shrink-0" />
                            )}
                            <span className="text-[11px] text-[#e6edf7] truncate">
                              {check.label}
                            </span>
                          </span>
                          <span
                            className={`flex items-center gap-1 shrink-0 text-[10px] font-medium ${meta.textClass}`}
                          >
                            <Icon className="w-3 h-3" />
                            <span>{meta.label}</span>
                          </span>
                        </button>
                        {expanded && (
                          <div className="px-3 pb-2.5 pt-0.5 text-[10px] text-[#a5b4c8] space-y-0.5 bg-[#0a1120]">
                            <div className="font-mono text-[#e6edf7]">{check.summary}</div>
                            <div className="leading-snug">{check.detail}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            <div className="p-3.5 border-t border-[#94a3b8]/[0.14] bg-[#0a1120] space-y-2 shrink-0">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={onQuickExportObj}
                  className="py-2 px-3 bg-[#ef4444] hover:bg-[#f87171] text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>Quad OBJ</span>
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={onQuickExportGlb}
                  className="py-2 px-3 bg-[#0d1628] hover:border-[#38bdf8]/70 hover:text-[#38bdf8] text-[#e6edf7] border border-[#94a3b8]/[0.2] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>GLB</span>
                </button>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={onQuickExportReport}
                className="w-full py-1.5 px-3 bg-transparent hover:bg-[#111c31] text-[#a5b4c8] hover:text-[#e6edf7] border border-[#94a3b8]/[0.16] text-[11px] font-medium transition-colors cursor-pointer"
              >
                Download Report (.json)
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
