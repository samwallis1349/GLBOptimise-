import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Grid2x2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type {
  DisplayMode,
  LoadedModelAsset,
  RetopoSettings,
  RetopologyResult,
} from '../engine/types';
import {
  MAX_TARGET_QUADS,
  MIN_TARGET_QUADS,
  POPULAR_GAME_BUDGETS,
  formatNumber,
} from '../engine/presets';
import { SAMPLE_MODELS } from '../samples/sample-models';

function formatCompactCount(n: number): string {
  if (n >= 1000) {
    const k = n / 1000;
    return `${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1)}K`;
  }
  return String(n);
}

interface ModelSelectorPanelProps {
  asset: LoadedModelAsset | null;
  result: RetopologyResult | null;
  activeSampleId: string | null;
  displayMode: DisplayMode;
  settings: RetopoSettings;
  isProcessing: boolean;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  onChangeSettings: (patch: Partial<RetopoSettings>) => void;
  onResetSettings: () => void;
  onLoadSample: (sampleId: string) => void;
  onImportFile: (file: File) => void;
}

export const ModelSelectorPanel: React.FC<ModelSelectorPanelProps> = ({
  asset,
  result,
  activeSampleId,
  displayMode,
  settings,
  isProcessing,
  onChangeDisplayMode,
  onChangeSettings,
  onResetSettings,
  onLoadSample,
  onImportFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const isPostSelected =
    Boolean(result) &&
    displayMode !== 'original-material' &&
    displayMode !== 'original-wireframe';

  const selectPrevious = () => {
    onChangeDisplayMode('original-material');
  };

  const selectPost = () => {
    if (result) {
      onChangeDisplayMode('retopo-shaded');
    }
  };

  const togglePrevPost = () => {
    if (!result) return;
    if (isPostSelected) {
      selectPrevious();
    } else {
      selectPost();
    }
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isProcessing) return;
    onImportFile(files[0]);
  };

  const shortTarget =
    settings.targetQuads >= 1000
      ? `${(settings.targetQuads / 1000).toFixed(settings.targetQuads % 1000 === 0 ? 0 : 1)}K`
      : String(settings.targetQuads);

  return (
    <section className="ab-panel-reticle bg-[#111622] border border-[#94a3b8]/[0.16] p-4 flex flex-col justify-between gap-3 select-none">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[12px] font-bold tracking-[0.08em] uppercase text-[#e6edf7] whitespace-nowrap">
            YOUR MESH
          </h2>
          <span
            className={`text-[11px] font-mono tabular-nums ${
              isPostSelected ? 'text-[#34d399]' : 'text-[#38bdf8]'
            }`}
          >
            {isPostSelected ? '2/2' : '1/2'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Compact Sample Model Dropdown */}
          <select
            aria-label="Select 3D model"
            disabled={isProcessing}
            value={activeSampleId ?? 'custom'}
            onChange={(e) => {
              if (e.target.value !== 'custom') {
                onLoadSample(e.target.value);
              }
            }}
            className="bg-[#0b0e15] border border-[#94a3b8]/[0.2] hover:border-[#f59e0b]/70 px-2 py-1 text-[11px] text-[#e6edf7] outline-none cursor-pointer max-w-[106px] truncate"
          >
            {!activeSampleId && asset && (
              <option value="custom" className="bg-[#111622] text-[#e6edf7]">
                {asset.baseName}
              </option>
            )}
            {SAMPLE_MODELS.map((s) => (
              <option key={s.id} value={s.id} className="bg-[#111622] text-[#e6edf7]">
                {s.name.split(' ')[0]}
              </option>
            ))}
          </select>

          {/* Segmented Diff Toggle: Prev (Cyan) | Post (Emerald) */}
          <div className="bg-[#0b0e15] border border-[#94a3b8]/[0.2] p-0.5 flex items-center">
            <button
              type="button"
              onClick={selectPrevious}
              className={`px-2 py-1 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                !isPostSelected
                  ? 'bg-[#38bdf8]/16 text-[#38bdf8] border border-[#38bdf8]/70'
                  : 'text-[#a5b4c8] hover:text-[#e6edf7] border border-transparent'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={!result}
              onClick={selectPost}
              className={`px-2 py-1 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                isPostSelected
                  ? 'bg-[#34d399]/16 text-[#34d399] border border-[#34d399]/70'
                  : 'text-[#a5b4c8] hover:text-[#e6edf7] border border-transparent'
              }`}
            >
              <Grid2x2 className="w-3 h-3" />
              <span>Post</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Selector Box — Faint Square Prev/Post Diff Chooser + Popular Game Quad & Vertex Picker */}
      <div className="border border-[#94a3b8]/[0.16] bg-[#0b0e15] p-3.5 flex-1 flex flex-col justify-between gap-2.5 min-h-[268px]">
        <div className="flex items-center justify-center gap-4 pt-0.5">
          {/* Previous (<) Arrow */}
          <button
            type="button"
            onClick={selectPrevious}
            title="Select Previous (Original Mesh)"
            aria-label="Select Previous mesh"
            className={`w-8 h-8 border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              !isPostSelected
                ? 'border-[#38bdf8]/60 bg-[#38bdf8]/12 text-[#38bdf8]'
                : 'border-[#94a3b8]/[0.2] bg-[#111622] text-[#a5b4c8] hover:border-[#38bdf8]/65 hover:text-[#38bdf8]'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Faint Square Post / Previous Diff Selector */}
          <button
            type="button"
            onClick={togglePrevPost}
            disabled={!result}
            title={
              result
                ? 'Click to toggle between Previous (Original) and Post (Retopo)'
                : 'Run Remesh to compare Previous and Post topology'
            }
            className={`group relative w-40 h-32 border transition-all flex flex-col items-center justify-center px-3 py-2.5 text-center ${
              isPostSelected
                ? 'border-[#34d399]/45 bg-[#34d399]/[0.06] hover:border-[#34d399]/80'
                : 'border-[#38bdf8]/30 bg-[#38bdf8]/[0.05] hover:border-[#38bdf8]/60'
            } ${result ? 'cursor-pointer' : 'cursor-default'}`}
          >
            {/* Subtle faint square corner reticles */}
            <span
              className={`absolute top-1.5 left-1.5 w-2 h-2 border-t border-l ${
                isPostSelected ? 'border-[#34d399]/50' : 'border-[#38bdf8]/40'
              }`}
            />
            <span
              className={`absolute top-1.5 right-1.5 w-2 h-2 border-t border-r ${
                isPostSelected ? 'border-[#34d399]/50' : 'border-[#38bdf8]/40'
              }`}
            />
            <span
              className={`absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l ${
                isPostSelected ? 'border-[#34d399]/50' : 'border-[#38bdf8]/40'
              }`}
            />
            <span
              className={`absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r ${
                isPostSelected ? 'border-[#34d399]/50' : 'border-[#38bdf8]/40'
              }`}
            />

            {/* Faint Mesh Wireframe Graphic: Cyan Triangulated (Previous) vs Emerald Clean Quads (Post) */}
            <div className="mb-1.5 opacity-85">
              {isPostSelected ? (
                <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
                  <rect
                    x="8"
                    y="8"
                    width="48"
                    height="48"
                    stroke="rgba(52, 211, 153, 0.65)"
                    strokeWidth="1.2"
                    fill="rgba(52, 211, 153, 0.06)"
                  />
                  <path
                    d="M24 8V56M40 8V56M8 24H56M8 40H56"
                    stroke="rgba(52, 211, 153, 0.42)"
                    strokeWidth="1"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
                  <rect
                    x="8"
                    y="8"
                    width="48"
                    height="48"
                    stroke="rgba(56, 189, 248, 0.5)"
                    strokeWidth="1.2"
                    fill="rgba(56, 189, 248, 0.05)"
                  />
                  <path
                    d="M24 8V56M40 8V56M8 24H56M8 40H56"
                    stroke="rgba(56, 189, 248, 0.28)"
                    strokeWidth="1"
                  />
                  <path
                    d="M8 24L24 8M8 40L40 8M8 56L56 8M24 56L56 24M40 56L56 40"
                    stroke="rgba(56, 189, 248, 0.3)"
                    strokeWidth="0.9"
                  />
                </svg>
              )}
            </div>

            <div
              className={`text-[9px] font-mono font-semibold tracking-[0.14em] uppercase ${
                isPostSelected ? 'text-[#34d399]' : 'text-[#38bdf8]'
              }`}
            >
              {isPostSelected ? 'POST · QUADS' : 'PREVIOUS · ORIG'}
            </div>

            <div className="text-[12px] font-mono font-bold text-[#e6edf7] mt-0.5 tabular-nums leading-tight">
              {isPostSelected && result
                ? `${formatNumber(result.totalTrueQuads)} quads`
                : asset
                  ? `${formatNumber(asset.analysis.totalTriangles)} tris`
                  : 'No mesh'}
            </div>

            <div className="text-[10px] font-mono text-[#a5b4c8] tabular-nums leading-tight">
              {isPostSelected && result
                ? `${formatNumber(result.totalVertices)} verts · ${result.quadRatioPercent.toFixed(0)}% quad`
                : asset
                  ? `${formatNumber(asset.analysis.totalVertices)} verts`
                  : 'Drop GLB / OBJ'}
            </div>
          </button>

          {/* Post (>) Arrow */}
          <button
            type="button"
            disabled={!result}
            onClick={selectPost}
            title={result ? 'Select Post (Retopologised Mesh)' : 'Run Remesh first to view Post'}
            aria-label="Select Post mesh"
            className={`w-8 h-8 border flex items-center justify-center transition-colors shrink-0 ${
              isPostSelected
                ? 'border-[#34d399]/60 bg-[#34d399]/12 text-[#34d399] cursor-pointer'
                : result
                  ? 'border-[#94a3b8]/[0.2] bg-[#111622] text-[#a5b4c8] hover:border-[#34d399]/65 hover:text-[#34d399] cursor-pointer'
                  : 'border-[#94a3b8]/[0.08] bg-[#111622]/40 text-[#475569] cursor-not-allowed'
            }`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Popular Game Quads & Vertices Picker Grid */}
        <div className="border-t border-[#94a3b8]/[0.14] pt-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.12em]">
            <span className="text-[#6b7c94]">Game Engine Budgets</span>
            <span className="text-[#a5b4c8]">
              <span className={settings.targetUnit === 'quads' ? 'text-[#34d399] font-semibold' : ''}>
                Q = Quads
              </span>
              <span className="mx-1 text-[#334155]">·</span>
              <span className={settings.targetUnit === 'vertices' ? 'text-[#38bdf8] font-semibold' : ''}>
                V = Verts
              </span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {POPULAR_GAME_BUDGETS.map((preset) => {
              const activeVal =
                settings.targetUnit === 'quads' ? preset.quads : preset.vertices;
              const isSelected = settings.targetQuads === activeVal;

              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onChangeSettings({ targetQuads: activeVal })}
                  title={`${preset.label} (${preset.platform}): ${formatNumber(preset.quads)} quads / ~${formatNumber(preset.vertices)} verts`}
                  className={`border px-2 py-1.5 text-left transition-all cursor-pointer disabled:opacity-40 ${
                    isSelected
                      ? 'border-[#f59e0b] bg-[#f59e0b]/16 shadow-[inset_0_0_0_1px_rgba(245, 158, 11,0.16)]'
                      : 'border-[#94a3b8]/[0.14] bg-[#111622]/80 hover:border-[#f59e0b]/55 hover:bg-[#151b29]'
                  }`}
                >
                  <div
                    className={`text-[10px] font-semibold leading-tight truncate ${
                      isSelected ? 'text-white' : 'text-[#e6edf7]'
                    }`}
                  >
                    {preset.label}
                  </div>
                  <div className="text-[9.5px] font-mono tabular-nums mt-0.5 leading-tight whitespace-nowrap">
                    <span
                      className={
                        settings.targetUnit === 'quads'
                          ? isSelected
                            ? 'text-[#34d399] font-bold'
                            : 'text-[#34d399]/85'
                          : 'text-[#6b7c94]'
                      }
                    >
                      {formatCompactCount(preset.quads)}Q
                    </span>
                    <span className="text-[#334155] mx-0.5">·</span>
                    <span
                      className={
                        settings.targetUnit === 'vertices'
                          ? isSelected
                            ? 'text-[#38bdf8] font-bold'
                            : 'text-[#38bdf8]/85'
                          : 'text-[#6b7c94]'
                      }
                    >
                      {formatCompactCount(preset.vertices)}V
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Caption Row */}
        <div className="flex items-center justify-between text-[11px] font-mono pt-1">
          <span className={`font-bold ${isPostSelected ? 'text-[#34d399]' : 'text-[#38bdf8]'}`}>
            {isPostSelected ? 'POST' : 'PREV'}
          </span>
          <span className="text-[#6b7c94]">
            {result ? 'Click square to swap · Pick game budget' : 'Pick a game target · Remesh to compare'}
          </span>
        </div>
      </div>

      {/* Gradient Slider Inset Card */}
      <div className="border border-[#94a3b8]/[0.16] bg-[#0b0e15] px-3.5 py-2.5 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] text-[#a5b4c8] whitespace-nowrap shrink-0">
            {settings.targetUnit === 'quads' ? 'Target Quads' : 'Target Verts'}
          </span>
          <input
            type="range"
            min={MIN_TARGET_QUADS}
            max={MAX_TARGET_QUADS}
            step={100}
            disabled={isProcessing}
            value={settings.targetQuads}
            onChange={(e) => onChangeSettings({ targetQuads: Number(e.target.value) })}
            className="ab-gradient-slider flex-1"
            aria-label="Target polygon count slider"
          />
          <span
            className={`text-[11px] font-mono font-semibold tabular-nums shrink-0 min-w-[34px] text-right ${
              settings.targetUnit === 'quads' ? 'text-[#34d399]' : 'text-[#38bdf8]'
            }`}
          >
            {shortTarget}
          </span>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() =>
              onChangeSettings({
                targetUnit: settings.targetUnit === 'quads' ? 'vertices' : 'quads',
              })
            }
            className={`px-2 py-0.5 border text-[10px] font-mono font-semibold transition-colors cursor-pointer shrink-0 ${
              settings.targetUnit === 'quads'
                ? 'border-[#34d399]/60 bg-[#34d399]/14 text-[#34d399] hover:bg-[#34d399]/24'
                : 'border-[#38bdf8]/60 bg-[#38bdf8]/14 text-[#38bdf8] hover:bg-[#38bdf8]/24'
            }`}
            title="Switch between Quads and Vertices target"
          >
            {settings.targetUnit === 'quads' ? 'Quads' : 'Verts'}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onResetSettings}
            title="Reset settings"
            aria-label="Reset settings"
            className="p-1 border border-[#94a3b8]/[0.2] text-[#a5b4c8] hover:text-[#f59e0b] hover:border-[#f59e0b]/65 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono pt-0.5">
          <span className="text-[#6b7c94] truncate pr-2">
            {asset
              ? `${asset.fileName} · ${formatNumber(asset.analysis.totalVertices)} verts`
              : 'No asset loaded'}
          </span>
          <span className="text-[#38bdf8] shrink-0">
            {settings.mode === 'organic' ? 'Organic Flow' : 'Hard Surface'}
          </span>
        </div>
      </div>

      {/* Dashed Upload Dropzone */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf,.obj"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isProcessing) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !isProcessing && fileInputRef.current?.click()}
        className={`border border-dashed px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          dragOver
            ? 'border-[#38bdf8] bg-[#38bdf8]/12'
            : 'border-[#38bdf8]/45 bg-[#0b0e15] hover:border-[#f59e0b]/80'
        } ${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
      >
        <span className="text-[11px] text-[#e6edf7] font-medium truncate">
          Drop your own model <span className="text-[#38bdf8] font-mono">(GLB / glTF / OBJ)</span>
        </span>
        <button
          type="button"
          disabled={isProcessing}
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          className="px-3 py-1.5 bg-[#f59e0b] hover:bg-[#fbbf24] text-white text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-[0_2px_12px_rgba(245, 158, 11,0.32)]"
        >
          <Upload className="w-3 h-3" />
          <span>Upload Model</span>
        </button>
      </div>
    </section>
  );
};
