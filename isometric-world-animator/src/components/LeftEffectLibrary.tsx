import React, { useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  Cloud,
  Copy,
  Droplets,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  FlipHorizontal2,
  Footprints,
  Lamp,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Route,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Waves,
  Wind,
} from 'lucide-react';
import { EFFECTS_CATALOG } from '../data/effectsCatalog';
import { WORLD_PRESETS } from '../data/presets';
import { evaluateIsoAngleMatch, ISO_ANGLE_TOLERANCE_DEG } from '../engine/isoAngleDetector';
import {
  DepthLayer,
  EffectCategory,
  EffectId,
  EffectInstance,
  EffectPatch,
  IsometricObject,
  MaskLayer,
  PatchKind,
  SpriteMotionMode,
  SpritePathLoop,
} from '../types/animator';
import { PATCH_KIND_META } from './MapViewport';

export type LeftPanelTab = 'effects' | 'objects' | 'patches' | 'masks' | 'presets';

interface LeftEffectLibraryProps {
  activeTab: LeftPanelTab;
  onTabChange: (tab: LeftPanelTab) => void;
  effects: Record<EffectId, EffectInstance>;
  selectedEffectId: EffectId;
  onSelectEffect: (id: EffectId) => void;
  onToggleEffect: (id: EffectId) => void;
  mapIsoAngle: number;
  onMapIsoAngleChange: (deg: number) => void;
  objects: IsometricObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onUpdateObject: (id: string, patch: Partial<IsometricObject>) => void;
  onDeleteObject: (id: string) => void;
  onTriggerAddObject: () => void;
  onAddDemoWalker: () => void;
  onDropObjectFiles: (files: FileList) => void;
  drawingPathObjectId: string | null;
  onSetDrawingPathObjectId: (id: string | null) => void;
  patches: EffectPatch[];
  selectedPatchId: string | null;
  onSelectPatch: (id: string | null) => void;
  onDeletePatch: (id: string) => void;
  onClearAllPatches: () => void;
  onStartPlacePatch: (kind: PatchKind) => void;
  masks: MaskLayer[];
  activeMaskId: string;
  onSelectMask: (id: string) => void;
  onToggleMaskVisibility: (id: string) => void;
  onRenameMask: (id: string, name: string) => void;
  onDuplicateMask: (id: string) => void;
  onClearMask: (id: string) => void;
  onDeleteMask: (id: string) => void;
  onCreateMask: () => void;
  onRunSmartAnalyze: () => void;
  isAnalyzing: boolean;
  activePresetId: string | null;
  onApplyPreset: (presetId: string) => void;
}

const CATEGORIES: Array<{ id: EffectCategory; label: string }> = [
  { id: 'environment', label: 'Env' },
  { id: 'lighting', label: 'Light' },
  { id: 'atmosphere', label: 'Atmo' },
  { id: 'world', label: 'World' },
];

const QUICK_ADD_PATCH_KINDS: PatchKind[] = [
  'fire',
  'torch',
  'lantern',
  'magic',
  'smoke',
  'wind',
  'water',
  'window',
];

function PatchRowIcon({ kind, className }: { kind: PatchKind; className?: string }) {
  switch (kind) {
    case 'fire':
    case 'torch':
      return <Flame className={className} />;
    case 'lantern':
    case 'window':
      return <Lamp className={className} />;
    case 'magic':
      return <Sparkles className={className} />;
    case 'smoke':
    case 'steam':
      return <Cloud className={className} />;
    case 'water':
      return <Waves className={className} />;
    case 'waterfall':
      return <Droplets className={className} />;
    case 'wind':
      return <Wind className={className} />;
  }
}

export const LeftEffectLibrary: React.FC<LeftEffectLibraryProps> = ({
  activeTab,
  onTabChange,
  effects,
  selectedEffectId,
  onSelectEffect,
  onToggleEffect,
  mapIsoAngle,
  onMapIsoAngleChange,
  objects,
  selectedObjectId,
  onSelectObject,
  onUpdateObject,
  onDeleteObject,
  onTriggerAddObject,
  onAddDemoWalker,
  onDropObjectFiles,
  drawingPathObjectId,
  onSetDrawingPathObjectId,
  patches,
  selectedPatchId,
  onSelectPatch,
  onDeletePatch,
  onClearAllPatches,
  onStartPlacePatch,
  masks,
  activeMaskId,
  onSelectMask,
  onToggleMaskVisibility,
  onRenameMask,
  onDuplicateMask,
  onClearMask,
  onDeleteMask,
  onCreateMask,
  onRunSmartAnalyze,
  isAnalyzing,
  activePresetId,
  onApplyPreset,
}) => {
  const [category, setCategory] = useState<EffectCategory>('environment');
  const [editingMaskId, setEditingMaskId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [isDraggingObj, setIsDraggingObj] = useState(false);

  const categoryEffects = EFFECTS_CATALOG.filter((e) => e.category === category);
  const enabledCount = Object.values(effects).filter((e) => e.enabled).length;

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameMask(id, trimmed);
    }
    setEditingMaskId(null);
  };

  return (
    <aside className="w-[292px] shrink-0 bg-[#161613] border-r border-[#272721] flex flex-col min-h-0 select-none">
      {/* Primary Dock Switcher */}
      <div className="h-9 shrink-0 grid grid-cols-5 border-b border-[#272721] bg-[#131310]">
        {(
          [
            { id: 'effects', label: 'Effects' },
            { id: 'objects', label: 'Objects', count: objects.length },
            { id: 'patches', label: 'Patches', count: patches.length },
            { id: 'masks', label: 'Masks' },
            { id: 'presets', label: 'Presets' },
          ] as Array<{ id: LeftPanelTab; label: string; count?: number }>
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`text-[11px] font-medium transition-colors border-b-2 cursor-pointer whitespace-nowrap flex items-center justify-center gap-0.5 px-1 ${
                isActive
                  ? 'text-[#F4F3EE] border-[#D99B26] bg-[#181814]'
                  : 'text-[#8C897E] border-transparent hover:text-[#D0CDC2]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className="font-mono tabular-nums text-[9.5px] text-[#D99B26]">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== EFFECTS TAB ==================== */}
      {activeTab === 'effects' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Category Tabs */}
          <div className="p-2 border-b border-[#24241E]">
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
              {CATEGORIES.map((cat) => {
                const isActive = category === cat.id;
                const activeInCat = EFFECTS_CATALOG.filter(
                  (d) => d.category === cat.id && effects[d.id]?.enabled
                ).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`h-7 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                      isActive
                        ? 'bg-[#25241E] text-[#F0B94B]'
                        : 'text-[#8C897E] hover:text-[#DFDDD4]'
                    }`}
                  >
                    <span>{cat.label}</span>
                    {activeInCat > 0 && (
                      <span className="font-mono tabular-nums text-[10px] text-[#D99B26]">
                        {activeInCat}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Effect Rows */}
          <div className="flex-1 overflow-y-auto py-1">
            {categoryEffects.map((def) => {
              const inst = effects[def.id];
              const isSelected = selectedEffectId === def.id;
              return (
                <div
                  key={def.id}
                  onClick={() => onSelectEffect(def.id)}
                  className={`group px-3 py-2 flex items-center justify-between gap-2 border-b border-[#1E1E19] transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#22211A] text-[#F4F3EE]'
                      : 'hover:bg-[#1B1B17] text-[#C9C6BC]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[12.5px] font-medium truncate ${
                          isSelected ? 'text-[#F0B94B]' : inst.enabled ? 'text-[#F4F3EE]' : 'text-[#A5A297]'
                        }`}
                      >
                        {def.name}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6D6A61] truncate mt-0.5">
                      {def.shortDesc}
                    </p>
                  </div>

                  {/* Clean Toggle Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inst.enabled}
                    aria-label={`Toggle ${def.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleEffect(def.id);
                      onSelectEffect(def.id);
                    }}
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer border ${
                      inst.enabled
                        ? 'bg-[#D99B26] border-[#F0B94B]/60'
                        : 'bg-[#11110E] border-[#33322B] hover:border-[#4B483D]'
                    }`}
                  >
                    <span
                      className={`block w-3 h-3 rounded-full transition-transform ${
                        inst.enabled
                          ? 'translate-x-3.5 bg-[#10100E]'
                          : 'translate-x-0 bg-[#6D6A61]'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="h-8 shrink-0 px-3 border-t border-[#24241E] bg-[#131310] flex items-center justify-between text-[11px] text-[#7D7A70]">
            <span className="font-mono tabular-nums">
              {enabledCount} active · {EFFECTS_CATALOG.length} total
            </span>
            <span>Select to edit</span>
          </div>
        </div>
      )}

      {/* ==================== ISOMETRIC OBJECTS TAB ==================== */}
      {activeTab === 'objects' && (
        <div
          className="flex-1 flex flex-col min-h-0"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingObj(true);
          }}
          onDragLeave={() => setIsDraggingObj(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingObj(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              onDropObjectFiles(e.dataTransfer.files);
            }
          }}
        >
          {/* Map Isometric Angle Calibration + Add Object Upload */}
          <div className="p-2.5 border-b border-[#24241E] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#A6A398]">Map Camera Angle</span>
              <div className="flex items-center gap-1">
                {[30, 35.3].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => onMapIsoAngleChange(deg)}
                    className={`h-5.5 px-1.5 rounded text-[10px] font-mono tabular-nums border transition-colors cursor-pointer ${
                      Math.abs(mapIsoAngle - deg) < 0.3
                        ? 'bg-[#252216] border-[#D99B26]/65 text-[#F0B94B]'
                        : 'bg-[#10100E] border-[#26251F] text-[#8C897E] hover:text-[#F4F3EE]'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
                <input
                  type="number"
                  min={12}
                  max={80}
                  step={0.5}
                  value={mapIsoAngle}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v)) onMapIsoAngleChange(Math.max(12, Math.min(80, v)));
                  }}
                  title="Camera angle of the map: 30° is a 2:1 grid, 35.3° is true isometric (tolerance ±5°)"
                  className="w-12 h-5.5 px-1 rounded bg-[#10100E] border border-[#2C2B25] font-mono tabular-nums text-[10.5px] text-[#F4F3EE] text-right outline-none focus:border-[#D99B26]"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTriggerAddObject}
                className={`flex-1 h-8 px-2 rounded border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isDraggingObj
                    ? 'bg-[#2E2716] border-[#F0B94B] text-[#F0B94B]'
                    : 'bg-[#232016] hover:bg-[#2C281A] border-[#D99B26]/50 text-[#F0B94B]'
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                Add Object / .GIF
              </button>
              <button
                type="button"
                onClick={onAddDemoWalker}
                title="Add an 8-frame sample walking sprite to test paths immediately"
                className="h-8 px-2 rounded bg-[#1B1B17] hover:bg-[#26251F] border border-[#2F2E26] hover:border-[#D99B26]/50 text-[11px] font-medium text-[#D6D3C8] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Footprints className="w-3.5 h-3.5 text-[#D99B26]" />
                Walker
              </button>
            </div>
            <p className="text-[10.5px] text-[#7A776D] leading-snug">
              Drop static PNG/WebP props or animated .GIF walk sprites. Checked vs {mapIsoAngle.toFixed(1)}° map (±{ISO_ANGLE_TOLERANCE_DEG}°).
            </p>
          </div>

          {/* Placed Isometric Objects & Animated Sprites List */}
          <div className="flex-1 overflow-y-auto py-1">
            {objects.length === 0 ? (
              <div className="px-4 py-7 text-center space-y-2">
                <Box className="w-5 h-5 text-[#6D6A61] mx-auto" />
                <p className="text-[12px] text-[#C9C6BC] font-medium">No objects or sprites yet</p>
                <p className="text-[11px] text-[#7D7A70] leading-relaxed">
                  Upload a .GIF walking sprite or static isometric prop—or click <strong className="text-[#D6D3C8]">Walker</strong> above to test custom walking paths right away.
                </p>
              </div>
            ) : (
              objects.map((obj) => {
                const isSelected = obj.id === selectedObjectId;
                const match = evaluateIsoAngleMatch(obj.detectedAngleDeg, mapIsoAngle);
                const motionMode: SpriteMotionMode = obj.motionMode || 'none';
                const pathCount = obj.pathPoints?.length ?? 0;
                const isDrawingThis = drawingPathObjectId === obj.id;

                return (
                  <div
                    key={obj.id}
                    onClick={() => onSelectObject(obj.id)}
                    className={`px-2.5 py-2 border-b border-[#1E1E19] transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#22211A]' : 'hover:bg-[#1B1B17]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {/* Crisp Object Thumbnail */}
                      <div className="w-9 h-9 rounded bg-[#10100E] border border-[#2B2A23] overflow-hidden shrink-0 flex items-center justify-center p-0.5 relative">
                        <img
                          src={obj.url}
                          alt={obj.name}
                          className="max-w-full max-h-full object-contain"
                        />
                        {obj.isAnimatedGif && (
                          <span className="absolute bottom-0 right-0 px-1 text-[8px] font-mono font-bold bg-[#D99B26] text-[#10100E] leading-tight">
                            GIF
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`text-[12px] truncate ${
                              isSelected ? 'text-[#F0B94B] font-medium' : 'text-[#E5E2D9]'
                            }`}
                          >
                            {obj.name}
                          </span>
                        </div>

                        {/* Animated GIF frames / Angle status row */}
                        {obj.isAnimatedGif ? (
                          <div className="text-[10.5px] text-[#B8B4A7] font-mono tabular-nums mt-0.5 truncate">
                            {obj.frameCount || 1}f · {motionMode === 'path' ? `Path (${pathCount} pts)` : motionMode === 'none' ? 'In-place' : motionMode}
                          </div>
                        ) : match.withinTolerance ? (
                          <div className="text-[10.5px] text-[#8E9E7A] font-mono tabular-nums mt-0.5">
                            ~{obj.detectedAngleDeg.toFixed(1)}° · matches (±{match.deltaDeg.toFixed(1)}°)
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-[10.5px] text-amber-400 mt-0.5">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="font-mono tabular-nums truncate">
                              ~{obj.detectedAngleDeg.toFixed(1)}° (Δ{match.deltaDeg.toFixed(1)}° &gt; 5°)
                            </span>
                          </div>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title={obj.visible ? 'Hide object' : 'Show object'}
                          onClick={() => onUpdateObject(obj.id, { visible: !obj.visible })}
                          className={`p-1 rounded cursor-pointer ${
                            obj.visible
                              ? 'text-[#D99B26] hover:bg-[#2A2922]'
                              : 'text-[#59574F] hover:text-[#A5A297] hover:bg-[#2A2922]'
                          }`}
                        >
                          {obj.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          title="Delete object"
                          onClick={() => onDeleteObject(obj.id)}
                          className="p-1 rounded text-[#7D7A70] hover:text-rose-400 hover:bg-[#2A2922] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Transform & Angle Controls when Selected */}
                    {isSelected && (
                      <div
                        className="mt-2.5 pt-2 border-t border-[#2E2D25] space-y-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!match.withinTolerance && (
                          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-amber-500/10 border border-amber-500/35 text-[10.5px] text-amber-300">
                            <span>Angle differs by {match.deltaDeg.toFixed(1)}°</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateObject(obj.id, {
                                  pitchCorrection: match.suggestedPitchCorrection,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-[#2A2416] hover:bg-[#3A311D] border border-[#D99B26] text-[#F0B94B] font-medium cursor-pointer whitespace-nowrap"
                            >
                              Match {mapIsoAngle.toFixed(0)}°
                            </button>
                          </div>
                        )}

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[#9E9B90]">Scale</span>
                            <span className="font-mono tabular-nums text-[#E6E4DC]">
                              {Math.round(obj.scale * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.04}
                            max={0.85}
                            step={0.01}
                            value={obj.scale}
                            onChange={(e) =>
                              onUpdateObject(obj.id, { scale: parseFloat(e.target.value) })
                            }
                            className="ab-slider w-full"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[#9E9B90]">Fine Tilt</span>
                            <span className="font-mono tabular-nums text-[#E6E4DC]">
                              {obj.rotationDeg > 0 ? `+${obj.rotationDeg}°` : `${obj.rotationDeg}°`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-15}
                            max={15}
                            step={0.5}
                            value={obj.rotationDeg}
                            onChange={(e) =>
                              onUpdateObject(obj.id, { rotationDeg: parseFloat(e.target.value) })
                            }
                            className="ab-slider w-full"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[#9E9B90]">Opacity</span>
                            <span className="font-mono tabular-nums text-[#E6E4DC]">
                              {Math.round(obj.opacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.02}
                            value={obj.opacity}
                            onChange={(e) =>
                              onUpdateObject(obj.id, { opacity: parseFloat(e.target.value) })
                            }
                            className="ab-slider w-full"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-0.5">
                          <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                            {(['behind', 'mid', 'front'] as DepthLayer[]).map((layer) => (
                              <button
                                key={layer}
                                type="button"
                                onClick={() => onUpdateObject(obj.id, { depthLayer: layer })}
                                className={`h-5.5 px-1.5 rounded-[2px] text-[10px] capitalize cursor-pointer ${
                                  obj.depthLayer === layer
                                    ? 'bg-[#26251E] text-[#F0B94B]'
                                    : 'text-[#8C897E] hover:text-[#DFDDD4]'
                                }`}
                              >
                                {layer}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => onUpdateObject(obj.id, { flipX: !obj.flipX })}
                            className={`h-6 px-2 rounded border text-[10.5px] flex items-center gap-1 cursor-pointer ${
                              obj.flipX
                                ? 'bg-[#252216] border-[#D99B26]/60 text-[#F0B94B]'
                                : 'bg-[#10100E] border-[#26251F] text-[#9E9B90] hover:text-[#F4F3EE]'
                            }`}
                          >
                            <FlipHorizontal2 className="w-3 h-3" />
                            Flip
                          </button>
                        </div>

                        {/* Walk Animation & Path Controls */}
                        <div className="p-2 rounded bg-[#141411] border border-[#272620] space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10.5px] font-medium text-[#C8C5BA] flex items-center gap-1">
                              <Route className="w-3 h-3 text-[#D99B26]" />
                              Animation / Walk Path
                            </span>
                            {obj.isAnimatedGif && (
                              <span className="text-[10px] font-mono text-[#F0B94B]">
                                {obj.frameCount || 1} frames
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-5 gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                            {(
                              [
                                { id: 'none', label: 'Static' },
                                { id: 'bob', label: 'Bob' },
                                { id: 'patrol', label: 'Patrol' },
                                { id: 'circle', label: 'Circle' },
                                { id: 'path', label: 'Path' },
                              ] as Array<{ id: SpriteMotionMode; label: string }>
                            ).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  const patch: Partial<IsometricObject> = { motionMode: m.id };
                                  if (m.id === 'path' && (!obj.pathPoints || obj.pathPoints.length === 0)) {
                                    patch.pathPoints = [{ u: obj.u, v: obj.v }];
                                  }
                                  onUpdateObject(obj.id, patch);
                                  if (m.id === 'path') {
                                    onSetDrawingPathObjectId(obj.id);
                                  } else if (isDrawingThis) {
                                    onSetDrawingPathObjectId(null);
                                  }
                                }}
                                className={`h-6 rounded-[2px] text-[10px] font-medium transition-colors cursor-pointer ${
                                  motionMode === m.id
                                    ? 'bg-[#29261B] text-[#F0B94B]'
                                    : 'text-[#8C897E] hover:text-[#E5E2D9]'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          {/* Custom Walking Path Builder */}
                          {motionMode === 'path' && (
                            <div className="space-y-1.5 pt-0.5">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetDrawingPathObjectId(isDrawingThis ? null : obj.id)
                                  }
                                  className={`flex-1 h-6.5 px-2 rounded border text-[10.5px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                    isDrawingThis
                                      ? 'bg-[#D99B26] border-[#F0B94B] text-[#10100E]'
                                      : 'bg-[#221F15] hover:bg-[#2C281A] border-[#D99B26]/50 text-[#F0B94B]'
                                  }`}
                                >
                                  <Route className="w-3 h-3" />
                                  {isDrawingThis ? 'Done Drawing Path' : 'Draw Path on Map'}
                                </button>

                                <button
                                  type="button"
                                  disabled={pathCount <= 1}
                                  onClick={() =>
                                    onUpdateObject(obj.id, {
                                      pathPoints: (obj.pathPoints || []).slice(0, -1),
                                    })
                                  }
                                  title="Undo last waypoint"
                                  className="h-6.5 px-1.5 rounded bg-[#10100E] border border-[#282721] text-[#A8A59B] hover:text-[#F4F3EE] disabled:opacity-35 cursor-pointer"
                                >
                                  <Undo2 className="w-3 h-3" />
                                </button>

                                <button
                                  type="button"
                                  disabled={pathCount === 0}
                                  onClick={() =>
                                    onUpdateObject(obj.id, {
                                      pathPoints: [{ u: obj.u, v: obj.v }],
                                    })
                                  }
                                  title="Clear path waypoints"
                                  className="h-6.5 px-1.5 rounded bg-[#10100E] border border-[#282721] text-[#A8A59B] hover:text-rose-400 disabled:opacity-35 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[10px] text-[#8B887D]">
                                  {pathCount < 2
                                    ? 'Click map to add walk points'
                                    : `${pathCount} waypoints · drag to adjust`}
                                </span>
                                <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
                                  {(
                                    [
                                      { id: 'ping-pong', label: 'Back & Forth' },
                                      { id: 'loop', label: 'Loop' },
                                    ] as Array<{ id: SpritePathLoop; label: string }>
                                  ).map((lt) => (
                                    <button
                                      key={lt.id}
                                      type="button"
                                      onClick={() => onUpdateObject(obj.id, { pathLoop: lt.id })}
                                      className={`h-5 px-1.5 rounded-[2px] text-[9.5px] cursor-pointer whitespace-nowrap ${
                                        (obj.pathLoop || 'ping-pong') === lt.id
                                          ? 'bg-[#26251E] text-[#F0B94B]'
                                          : 'text-[#858278] hover:text-[#DFDDD4]'
                                      }`}
                                    >
                                      {lt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Walk Speed (for Bob / Patrol / Circle / Path) */}
                          {motionMode !== 'none' && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="text-[#9E9B90]">Walk Speed</span>
                                <span className="font-mono tabular-nums text-[#E6E4DC]">
                                  {(obj.motionSpeed ?? 1.0).toFixed(2)}×
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={3}
                                step={0.05}
                                value={obj.motionSpeed ?? 1.0}
                                onChange={(e) =>
                                  onUpdateObject(obj.id, { motionSpeed: parseFloat(e.target.value) })
                                }
                                className="ab-slider w-full"
                              />
                              <p className="text-[10px] text-[#8A877C] mt-1">
                                In a seamless loop: {Math.max(1, Math.round(obj.motionSpeed ?? 1))} full{' '}
                                {Math.max(1, Math.round(obj.motionSpeed ?? 1)) === 1 ? 'trip' : 'trips'} per loop. For a
                                slower walk, make the loop longer.
                              </p>
                            </div>
                          )}

                          {/* Patrol / Circle Distance */}
                          {(motionMode === 'patrol' || motionMode === 'circle') && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="text-[#9E9B90]">
                                  {motionMode === 'patrol' ? 'Patrol Distance' : 'Loop Radius'}
                                </span>
                                <span className="font-mono tabular-nums text-[#E6E4DC]">
                                  {Math.round((obj.motionRadius ?? 0.11) * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.03}
                                max={0.35}
                                step={0.01}
                                value={obj.motionRadius ?? 0.11}
                                onChange={(e) =>
                                  onUpdateObject(obj.id, { motionRadius: parseFloat(e.target.value) })
                                }
                                className="ab-slider w-full"
                              />
                            </div>
                          )}

                          {/* Animated GIF Walk Frame Rate */}
                          {obj.isAnimatedGif && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="text-[#9E9B90]">Walk Frame Speed</span>
                                <span className="font-mono tabular-nums text-[#E6E4DC]">
                                  {(obj.frameRateScale ?? 1.0).toFixed(2)}×
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.25}
                                max={3}
                                step={0.05}
                                value={obj.frameRateScale ?? 1.0}
                                onChange={(e) =>
                                  onUpdateObject(obj.id, {
                                    frameRateScale: parseFloat(e.target.value),
                                  })
                                }
                                className="ab-slider w-full"
                              />
                            </div>
                          )}

                          {/* Auto-flip when turning left/right */}
                          {(motionMode === 'patrol' || motionMode === 'circle' || motionMode === 'path') && (
                            <label className="flex items-center justify-between gap-2 text-[10.5px] text-[#A8A59A] cursor-pointer">
                              <span>Auto-flip walk direction</span>
                              <input
                                type="checkbox"
                                checked={obj.autoFlipDirection !== false}
                                onChange={(e) =>
                                  onUpdateObject(obj.id, { autoFlipDirection: e.target.checked })
                                }
                                className="accent-[#D99B26] cursor-pointer"
                              />
                            </label>
                          )}
                        </div>

                        {!obj.hasAlpha && (
                          <label className="flex items-center justify-between gap-2 text-[10.5px] text-[#A8A59A] pt-0.5 cursor-pointer">
                            <span>Remove solid background</span>
                            <input
                              type="checkbox"
                              checked={obj.removeSolidBg}
                              onChange={(e) =>
                                onUpdateObject(obj.id, { removeSolidBg: e.target.checked })
                              }
                              className="accent-[#D99B26] cursor-pointer"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="h-8 shrink-0 px-3 border-t border-[#24241E] bg-[#131310] flex items-center justify-between text-[11px] text-[#7D7A70]">
            <span className="font-mono tabular-nums">{objects.length} objects / sprites</span>
            <span>Drag or draw path</span>
          </div>
        </div>
      )}

      {/* ==================== PATCHES TAB ==================== */}
      {activeTab === 'patches' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Quick Place Patch Grid */}
          <div className="p-2.5 border-b border-[#24241E] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#A6A398]">Drop Patch on Map</span>
              {patches.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllPatches}
                  className="text-[10.5px] text-[#8A877C] hover:text-rose-400 transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {QUICK_ADD_PATCH_KINDS.map((kind) => {
                const meta = PATCH_KIND_META[kind];
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => onStartPlacePatch(kind)}
                    title={`Click then tap anywhere on the map to add ${meta.label}`}
                    className="h-7 px-1 rounded bg-[#1B1B17] hover:bg-[#26251F] border border-[#2B2B24] hover:border-[#D99B26]/50 text-[10.5px] text-[#D8D5CB] flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span style={{ color: meta.color }}>
                      <PatchRowIcon kind={kind} className="w-3 h-3" />
                    </span>
                    <span>{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Placed Patches List */}
          <div className="flex-1 overflow-y-auto py-1">
            {patches.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-2">
                <MapPin className="w-5 h-5 text-[#6D6A61] mx-auto" />
                <p className="text-[12px] text-[#C9C6BC] font-medium">No effect patches placed</p>
                <p className="text-[11px] text-[#7D7A70] leading-relaxed">
                  Click any torch, lantern, or crystal with Smart Click — or choose a patch above to drop one anywhere on your map.
                </p>
              </div>
            ) : (
              patches.map((patch) => {
                const meta = PATCH_KIND_META[patch.kind];
                const isSelected = patch.id === selectedPatchId;
                const dotColor = patch.color || meta.color;
                return (
                  <div
                    key={patch.id}
                    onClick={() => onSelectPatch(patch.id)}
                    className={`group px-3 py-2 flex items-center justify-between gap-2 border-b border-[#1E1E19] transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#22211A]' : 'hover:bg-[#1B1B17]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-5 h-5 rounded flex items-center justify-center shrink-0 border border-white/10"
                        style={{ backgroundColor: `${dotColor}22`, color: dotColor }}
                      >
                        <PatchRowIcon kind={patch.kind} className="w-3 h-3" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[12px] truncate ${
                              isSelected ? 'text-[#F0B94B] font-medium' : 'text-[#DFDDD4]'
                            }`}
                          >
                            {patch.label}
                          </span>
                          {patch.aiSuggested && (
                            <span className="text-[10px] text-[#8D897D] shrink-0">· auto</span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[#757268] font-mono tabular-nums">
                          {meta.shortLabel} · r {Math.round(patch.radius * 100)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      title="Delete patch"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePatch(patch.id);
                      }}
                      className="p-1 rounded text-[#7D7A70] hover:text-rose-400 hover:bg-[#2A2922] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="h-8 shrink-0 px-3 border-t border-[#24241E] bg-[#131310] flex items-center justify-between text-[11px] text-[#7D7A70]">
            <span className="font-mono tabular-nums">{patches.length} patches</span>
            <span>Drag pins on map</span>
          </div>
        </div>
      )}

      {/* ==================== MASKS TAB ==================== */}
      {activeTab === 'masks' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b border-[#24241E] flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRunSmartAnalyze}
              disabled={isAnalyzing}
              className="flex-1 h-7 px-2.5 rounded bg-[#232016] hover:bg-[#2C281A] border border-[#D99B26]/45 text-[#F0B94B] text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isAnalyzing ? 'Analyzing...' : 'Auto-Detect Masks'}
            </button>
            <button
              type="button"
              onClick={onCreateMask}
              title="Create new custom mask"
              className="h-7 w-7 rounded bg-[#1C1C18] hover:bg-[#262620] border border-[#2E2D26] text-[#D4D1C7] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-1">
            {masks.map((mask) => {
              const isSelected = mask.id === activeMaskId;
              const isEditing = editingMaskId === mask.id;
              const isCustom = mask.id.startsWith('mask-custom-') || mask.id.includes('-copy-');

              return (
                <div
                  key={mask.id}
                  onClick={() => onSelectMask(mask.id)}
                  className={`group px-2.5 py-2 flex items-center gap-2 border-b border-[#1E1E19] transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#22211A]' : 'hover:bg-[#1B1B17]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] shrink-0 border border-black/40"
                    style={{ backgroundColor: mask.color }}
                  />

                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="text"
                          value={draftName}
                          autoFocus
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => commitRename(mask.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(mask.id);
                            if (e.key === 'Escape') setEditingMaskId(null);
                          }}
                          className="w-full bg-[#10100E] border border-[#D99B26] rounded px-1.5 py-0.5 text-[11.5px] text-[#F4F3EE] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(mask.id)}
                          className="text-[#D99B26] p-0.5 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[12px] truncate ${
                            isSelected ? 'text-[#F0B94B] font-medium' : 'text-[#D2CFC5]'
                          }`}
                        >
                          {mask.name}
                        </span>
                        {mask.aiGenerated && (
                          <span className="text-[10px] text-[#8D897D] shrink-0">· auto</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Quick Mask Actions */}
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Rename mask"
                      onClick={() => {
                        setEditingMaskId(mask.id);
                        setDraftName(mask.name);
                      }}
                      className="p-1 rounded text-[#7D7A70] hover:text-[#F4F3EE] hover:bg-[#2A2922] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate mask"
                      onClick={() => onDuplicateMask(mask.id)}
                      className="p-1 rounded text-[#7D7A70] hover:text-[#F4F3EE] hover:bg-[#2A2922] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Clear painted pixels"
                      onClick={() => onClearMask(mask.id)}
                      className="p-1 rounded text-[#7D7A70] hover:text-[#F0B94B] hover:bg-[#2A2922] cursor-pointer"
                    >
                      <Eraser className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title={mask.visible ? 'Hide mask overlay' : 'Show mask overlay'}
                      onClick={() => onToggleMaskVisibility(mask.id)}
                      className={`p-1 rounded cursor-pointer ${
                        mask.visible
                          ? 'text-[#D99B26] hover:bg-[#2A2922]'
                          : 'text-[#59574F] hover:text-[#A5A297] hover:bg-[#2A2922]'
                      }`}
                    >
                      {mask.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        title="Delete custom mask"
                        onClick={() => onDeleteMask(mask.id)}
                        className="p-1 rounded text-[#7D7A70] hover:text-rose-400 hover:bg-[#2A2922] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="h-8 shrink-0 px-3 border-t border-[#24241E] bg-[#131310] flex items-center justify-between text-[11px] text-[#7D7A70]">
            <span className="flex items-center gap-1.5">
              <Layers className="w-3 h-3" />
              <span className="font-mono tabular-nums">{masks.length} masks</span>
            </span>
            <span>Original art preserved</span>
          </div>
        </div>
      )}

      {/* ==================== PRESETS TAB ==================== */}
      {activeTab === 'presets' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 border-b border-[#24241E] text-[11px] text-[#8B887D]">
            Applies mood, lighting, and effects without altering the base map.
          </div>

          <div className="flex-1 overflow-y-auto py-1">
            {WORLD_PRESETS.map((preset) => {
              const isCurrent = activePresetId === preset.id;
              const effectCount = Object.values(preset.effects).filter((e) => e?.enabled).length;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className={`w-full text-left px-3 py-2.5 border-b border-[#1E1E19] transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#22211A]'
                      : 'hover:bg-[#1B1B17]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{ backgroundColor: preset.accentHex }}
                      />
                      <span
                        className={`text-[12.5px] font-medium truncate ${
                          isCurrent ? 'text-[#F0B94B]' : 'text-[#ECEAE2]'
                        }`}
                      >
                        {preset.name}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[10.5px] text-[#7D7A70] shrink-0">
                      {effectCount} fx
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7D7A70] mt-1 line-clamp-2 leading-relaxed">
                    {preset.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
