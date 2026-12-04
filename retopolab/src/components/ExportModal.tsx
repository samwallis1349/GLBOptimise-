import React, { useState } from 'react';
import { X, Download, FileCode, Box, FileJson, AlertTriangle, Check } from 'lucide-react';
import type { LoadedModelAsset, RetopologyResult } from '../engine/types';
import {
  exportOriginalGlb,
  exportQuadObj,
  exportQualityReportJson,
  exportRetopoGlb,
} from '../export/exporters';
import { formatBytes, formatNumber } from '../engine/presets';
import { AssetBenchLogo } from './AssetBenchLogo';

interface ExportModalProps {
  open: boolean;
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  onClose: () => void;
  onExportSuccess: (fileName: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  asset,
  result,
  onClose,
  onExportSuccess,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [lastExported, setLastExported] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open || !asset) return null;

  const hasRigWarning =
    asset.analysis.hasSkinnedMeshes ||
    asset.analysis.hasMorphTargets ||
    asset.analysis.animationCount > 0;

  const runExport = async (key: string, fn: () => Promise<string> | string) => {
    setBusyKey(key);
    setErrorMsg(null);
    try {
      const fileName = await fn();
      setLastExported(fileName);
      onExportSuccess(fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#060a13]/82 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#0d1628] border border-[#94a3b8]/[0.2] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[#94a3b8]/[0.14] bg-[#0a1120] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <AssetBenchLogo size="sm" />
            <div>
              <h2 className="text-[14px] font-bold uppercase tracking-wide text-[#e6edf7]">
                Export Mesh
              </h2>
              <p className="text-[11px] text-[#a5b4c8]">
                Generated locally in your browser — nothing is uploaded.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#a5b4c8] hover:text-[#e6edf7] hover:bg-[#111c31] transition-colors cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {hasRigWarning && result && (
            <div className="p-3 bg-[#fbbf24]/12 border border-[#fbbf24]/40 text-[11px] text-[#fbbf24] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                The original file had rigging, morph targets, or animations. Retopologised exports
                are static geometry only.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-[#ef4444]/12 border border-[#ef4444]/45 text-[11px] text-[#fca5a5]">
              {errorMsg}
            </div>
          )}

          {lastExported && (
            <div className="p-2.5 bg-[#5fce8f]/12 border border-[#5fce8f]/40 text-[11px] text-[#86efac] flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono truncate">Saved {lastExported}</span>
            </div>
          )}

          {/* True Quad OBJ */}
          <div className="p-3.5 bg-[#060a13] border border-[#94a3b8]/[0.14] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <FileCode className="w-4 h-4 text-[#34d399] shrink-0" />
                <span className="text-[12px] font-semibold text-[#e6edf7]">
                  True Quad Mesh (.obj)
                </span>
              </div>
              <p className="text-[11px] text-[#a5b4c8] mt-1">
                Preserves native 4-vertex quad faces, normals, UVs, and part groups for Blender or
                Maya.
              </p>
              {result && (
                <div className="text-[11px] font-mono text-[#34d399] mt-1 tabular-nums">
                  {formatNumber(result.totalTrueQuads)} quads · {formatNumber(result.totalVertices)}{' '}
                  verts · ~{formatBytes(result.estimatedObjBytes)}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!result || busyKey !== null}
              onClick={() => result && runExport('obj', () => exportQuadObj(asset, result))}
              className="px-4 py-2 bg-[#ef4444] hover:bg-[#f87171] text-white disabled:opacity-35 disabled:cursor-not-allowed text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyKey === 'obj' ? 'Saving…' : 'Quad OBJ'}</span>
            </button>
          </div>

          {/* Triangulated GLB */}
          <div className="p-3.5 bg-[#060a13] border border-[#94a3b8]/[0.14] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-[#38bdf8] shrink-0" />
                <span className="text-[12px] font-semibold text-[#e6edf7]">
                  Game-Ready Model (.glb)
                </span>
              </div>
              <p className="text-[11px] text-[#a5b4c8] mt-1">
                Binary glTF with PBR materials, textures, UVs, and normals (triangulated per glTF
                2.0 spec).
              </p>
              {result && (
                <div className="text-[11px] font-mono text-[#a5b4c8] mt-1 tabular-nums">
                  {formatNumber(result.totalTriangulatedTriangles)} tris · ~
                  {formatBytes(result.estimatedGlbBytes)}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!result || busyKey !== null}
              onClick={() => result && runExport('glb', () => exportRetopoGlb(asset, result))}
              className="px-4 py-2 border border-[#38bdf8] bg-[#38bdf8]/12 hover:bg-[#38bdf8]/22 text-[#38bdf8] disabled:opacity-35 disabled:cursor-not-allowed text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyKey === 'glb' ? 'Saving…' : 'GLB'}</span>
            </button>
          </div>

          {/* Quality Report JSON */}
          <div className="p-3 bg-[#060a13]/80 border border-[#94a3b8]/[0.12] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <FileJson className="w-4 h-4 text-[#a5b4c8] shrink-0" />
                <span className="text-[12px] font-medium text-[#e6edf7]">
                  Quality Report (.json)
                </span>
              </div>
              <p className="text-[11px] text-[#6b7c94] mt-0.5">
                Measured topology stats, surface deviation, and validation checks.
              </p>
            </div>
            <button
              type="button"
              disabled={!result || busyKey !== null}
              onClick={() =>
                result && runExport('json', () => exportQualityReportJson(asset, result))
              }
              className="px-3.5 py-1.5 bg-[#0d1628] text-[#e6edf7] border border-[#94a3b8]/[0.18] hover:border-[#38bdf8]/65 disabled:opacity-35 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              JSON
            </button>
          </div>

          {/* Original GLB */}
          <div className="p-3 bg-[#060a13]/80 border border-[#94a3b8]/[0.12] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[#38bdf8]">Previous Model (.glb)</div>
              <p className="text-[11px] text-[#6b7c94] mt-0.5 font-mono tabular-nums">
                {formatNumber(asset.analysis.totalTriangles)} tris ·{' '}
                {formatBytes(asset.fileSizeBytes)}
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => runExport('orig', () => exportOriginalGlb(asset))}
              className="px-3.5 py-1.5 bg-[#0d1628] text-[#a5b4c8] hover:text-[#38bdf8] border border-[#94a3b8]/[0.18] hover:border-[#38bdf8]/55 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {busyKey === 'orig' ? 'Saving…' : 'Original'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
