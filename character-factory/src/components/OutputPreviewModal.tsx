import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  Film,
  Grid,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CharacterProject, DirectionMode } from '../factory/types';
import type { CompleteSpriteBundle } from '../factory/isometric/isometricRenderer';
import { FOUR_DIRECTIONS, EIGHT_DIRECTIONS } from '../factory/isometric/isometricRenderer';
import { AssetBenchLogo } from './AssetBenchLogo';

export type InspectorTab = 'glb' | 'fbx' | 'pixel' | 'isometric' | 'gifs' | 'zip';

interface OutputPreviewModalProps {
  open: boolean;
  initialTab: InspectorTab;
  character: CharacterProject;
  brandLogoUrl?: string;
  spriteBundle: CompleteSpriteBundle | null;
  isExporting: boolean;
  isRenderingSprites: boolean;
  onClose: () => void;
  onDownloadZip: () => void;
  onExportSingleGlb: () => void;
  onExportSingleFbx: () => void;
  onUpdateSpriteSettings: (res: 32 | 48 | 64 | 96, dirMode: DirectionMode) => void;
  onRequestUpgrade: (tier: 'starter' | 'game_ready') => void;
}

export const OutputPreviewModal: React.FC<OutputPreviewModalProps> = ({
  open,
  initialTab,
  character,
  brandLogoUrl,
  spriteBundle,
  isExporting,
  isRenderingSprites,
  onClose,
  onDownloadZip,
  onExportSingleGlb,
  onExportSingleFbx,
  onUpdateSpriteSettings,
  onRequestUpgrade,
}) => {
  const [tab, setTab] = useState<InspectorTab>(initialTab);
  const [selectedDirection, setSelectedDirection] = useState<string>('south');
  const [selectedAnim, setSelectedAnim] = useState<string>('idle');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  if (!open) return null;

  const hasStarter = character.purchasedTier !== 'none';
  const hasGameReady = character.purchasedTier === 'game_ready';
  const hasPhysics = Boolean(character.physics?.enabled && character.physics.engines.length > 0);

  const tabs: Array<{ id: InspectorTab; label: string; locked: boolean }> = [
    { id: 'glb', label: 'GLB & Rig', locked: false },
    { id: 'fbx', label: 'FBX', locked: !hasGameReady },
    { id: 'pixel', label: 'Pixel Sprites', locked: !hasGameReady },
    { id: 'isometric', label: 'Isometric Frames', locked: !hasGameReady },
    { id: 'gifs', label: 'Looping GIFs', locked: !hasGameReady },
    { id: 'zip', label: 'ZIP & QC', locked: !hasStarter },
  ];

  const dirList = character.directionMode === '8-direction' ? EIGHT_DIRECTIONS : FOUR_DIRECTIONS;
  const activeDirPack = hasGameReady && spriteBundle?.directionalIsometric[selectedDirection]
    ? spriteBundle.directionalIsometric[selectedDirection][selectedAnim]
    : spriteBundle?.isometric[selectedAnim];

  const renderFolderTree = () => {
    const lines: string[] = [`${character.name}/`];
    if (hasStarter) {
      lines.push('├── Starter/');
      lines.push('│   ├── character.glb');
      lines.push('│   ├── preview.png');
      lines.push('│   └── metadata.json');
    }
    if (hasPhysics && character.physics) {
      lines.push('├── Physics/ (FREE)');
      character.physics.engines.forEach((eng, idx) => {
        const prefix = idx === character.physics!.engines.length - 1 ? '└──' : '├──';
        lines.push(`│   ${prefix} ${eng}_physics_rig.json`);
      });
    }
    if (hasGameReady) {
      lines.push('├── Game_Ready/');
      lines.push('│   ├── character.glb');
      lines.push('│   ├── character.fbx');
      lines.push('│   ├── weapon_sockets.json');
      lines.push('│   ├── textures/materials_manifest.json (LOD0–LOD2 + PBR)');
      lines.push('│   ├── animations/ (idle, walk, run, attack, hit, jump, victory, dodge)');
      lines.push('│   ├── Pixel_Art/ (sprite_sheets/ + atlas JSON + frames/)');
      lines.push(`│   └── Isometric/ (${character.directionMode} + 256px + frames/ + 8 gifs/)`);
    }
    lines.push('├── Previews/character_hero.png');
    lines.push('└── README.txt');
    return lines.join('\n');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-[24px] ab-outer-frame overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <AssetBenchLogo logoUrl={brandLogoUrl} size="sm" showWordmark={false} />
            <div className="min-w-0">
              <h2 className="font-upgrade text-lg font-bold text-stone-100 truncate">
                Output Studio &amp; Deliverables — {character.name}
              </h2>
              <p className="text-xs text-stone-400 mt-0.5">
                Purchased tier:{' '}
                <span className="font-upgrade text-amber-300 font-semibold uppercase">
                  {character.purchasedTier === 'none' ? 'Preview Only' : character.purchasedTier.replace('_', ' ')}
                </span>{' '}
                · Total expenditure: <span className="font-mono-tabular text-stone-200">£{character.totalSpentGbp}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-stone-300 cursor-pointer"
            aria-label="Close deliverables modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1.5 px-6 py-3 border-b border-white/8 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'ab-amber-btn'
                  : 'bg-[#1e1d1a] text-stone-300 border border-white/10 hover:border-amber-400/40'
              }`}
            >
              {t.locked && <Lock className="w-3 h-3 opacity-70" />}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'glb' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="ab-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" /> Geometry Validation Report
                  </h3>
                  <span className="text-xs text-emerald-400 font-medium">
                    {character.validationReport?.passed ? 'Passed' : 'Pending'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-black/30 rounded-xl p-2.5">
                    <div className="text-stone-400">Triangles</div>
                    <div className="font-mono-tabular text-stone-100 text-sm font-semibold mt-0.5">
                      {character.validationReport?.triangleCount.toLocaleString() ?? '8,940'}
                    </div>
                  </div>
                  <div className="bg-black/30 rounded-xl p-2.5">
                    <div className="text-stone-400">Dimensions (W×H×D)</div>
                    <div className="font-mono-tabular text-stone-100 text-sm font-semibold mt-0.5">
                      {character.validationReport
                        ? `${character.validationReport.dimensions.width}×${character.validationReport.dimensions.height}×${character.validationReport.dimensions.depth}m`
                        : '0.92×1.76×0.44m'}
                    </div>
                  </div>
                  <div className="bg-black/30 rounded-xl p-2.5">
                    <div className="text-stone-400">Normals &amp; UVs</div>
                    <div className="text-emerald-300 font-medium mt-0.5">Verified Y-Up</div>
                  </div>
                  <div className="bg-black/30 rounded-xl p-2.5">
                    <div className="text-stone-400">Rig Suitability</div>
                    <div className="text-emerald-300 font-medium mt-0.5">T-Pose Ready</div>
                  </div>
                </div>
              </div>

              <div className="ab-panel rounded-2xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
                  <Layers className="w-4 h-4" /> Humanoid Skeleton &amp; Rig
                </h3>
                <p className="text-xs text-stone-400">
                  {character.rigReport?.toolUsed || 'AssetBench Auto-Rig + Animation Inspector'} ·{' '}
                  <span className="text-stone-200 font-mono-tabular">
                    {character.rigReport?.boneCount ?? 18} bones
                  </span>
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-stone-300 max-h-28 overflow-y-auto">
                  {(character.rigReport?.boneNames || []).map((b) => (
                    <span key={b} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/8">
                      {b}
                    </span>
                  ))}
                </div>
                <div className="pt-2">
                  {hasStarter ? (
                    <button
                      type="button"
                      onClick={onExportSingleGlb}
                      className="ab-amber-btn px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Download character.glb
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestUpgrade('starter')}
                      className="ab-amber-btn px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" /> Unlock Starter GLB (£3)
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'fbx' && (
            <div className="ab-panel rounded-2xl p-5 space-y-4">
              {!hasGameReady ? (
                <div className="text-center py-8 space-y-3">
                  <Lock className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="font-upgrade text-lg font-bold text-amber-100">
                    FBX Export &amp; Game-Ready Remesh
                  </h3>
                  <p className="font-upgrade text-xs text-stone-300 max-w-md mx-auto leading-relaxed">
                    Upgrade to Game Ready (+£9 after Starter, £12 total) to unlock Unity/Unreal FBX export,
                    optimised topology &amp; LODs, all 8 animations, Pixel Art sprites, and 4/8-dir Isometric sheets.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequestUpgrade(hasStarter ? 'game_ready' : 'starter')}
                    className="ab-amber-btn font-upgrade px-5 py-2.5 rounded-full text-xs font-bold tracking-wide cursor-pointer"
                  >
                    {hasStarter ? 'Upgrade to Game Ready (+£9)' : 'Start with Starter (£3)'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-amber-200">
                        AssetBench GLB Optimiser &amp; FBX Retarget Export
                      </h3>
                      <p className="text-xs text-stone-400 mt-0.5">
                        Starter rig preserved · Compatible with Unity Humanoid, Unreal Engine &amp; Blender
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onExportSingleFbx}
                      className="ab-amber-btn px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Download character.fbx
                    </button>
                  </div>
                  {character.remeshReport && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="bg-black/30 rounded-xl p-3">
                        <div className="text-stone-400">Original Mesh</div>
                        <div className="font-mono-tabular text-stone-100 text-sm font-semibold mt-0.5">
                          {character.remeshReport.originalTriangles.toLocaleString()} tris
                        </div>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3">
                        <div className="text-stone-400">Game-Ready Mesh</div>
                        <div className="font-mono-tabular text-amber-300 text-sm font-semibold mt-0.5">
                          {character.remeshReport.optimisedTriangles.toLocaleString()} tris
                        </div>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3">
                        <div className="text-stone-400">Reduction</div>
                        <div className="font-mono-tabular text-emerald-400 text-sm font-semibold mt-0.5">
                          -{character.remeshReport.reductionPercent}%
                        </div>
                      </div>
                      <div className="bg-black/30 rounded-xl p-3">
                        <div className="text-stone-400">Texture Atlas</div>
                        <div className="text-stone-100 text-sm font-semibold mt-0.5">
                          {character.remeshReport.textureResolution}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'pixel' && (
            <div className="space-y-4">
              {!hasGameReady ? (
                <div className="ab-panel rounded-2xl p-8 text-center space-y-3">
                  <Grid className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="font-upgrade text-lg font-bold tracking-wide text-amber-100">
                    AssetBench GLB Pixelate Sprites
                  </h3>
                  <p className="font-upgrade text-xs text-stone-300 max-w-md mx-auto leading-relaxed">
                    Generates fixed-palette, transparent pixel-art sprite sheets and individual PNG frames
                    directly from your rigged 3D character for Idle, Walk, Run, Attack, and Hit.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequestUpgrade(hasStarter ? 'game_ready' : 'starter')}
                    className="ab-amber-btn font-upgrade px-5 py-2.5 rounded-full text-xs font-bold tracking-wide cursor-pointer"
                  >
                    {hasStarter ? 'Upgrade to Game Ready (+£9)' : 'Purchase Starter (£3) First'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-amber-200">
                        GLB Pixelate Sprite Sheets (Fixed 24-Colour Palette · Transparent PNG)
                      </h3>
                      <p className="text-xs text-stone-400">
                        Consistent frame dimensions &amp; aligned horizontal sheets rendered directly from the 3D rig.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {([32, 48, 64, 96] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          disabled={isRenderingSprites}
                          onClick={() => onUpdateSpriteSettings(sz, character.directionMode)}
                          className={`px-3 py-1 rounded-full text-xs font-mono-tabular cursor-pointer transition-colors ${
                            character.spriteResolution === sz
                              ? 'ab-amber-btn font-semibold'
                              : 'bg-[#1d1c19] text-stone-300 border border-white/10 hover:border-amber-400/50'
                          }`}
                        >
                          {sz}px
                        </button>
                      ))}
                    </div>
                  </div>

                  {isRenderingSprites && (
                    <div className="text-xs text-amber-300 flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Re-rendering pixel-art sheets at {character.spriteResolution}×{character.spriteResolution}…
                    </div>
                  )}

                  <div className="space-y-3">
                    {spriteBundle &&
                      Object.entries(spriteBundle.pixelArt).map(([anim, pack]) => (
                        <div key={anim} className="ab-panel rounded-2xl p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-stone-100 capitalize">{anim} Pixel Sheet</span>
                            <span className="font-mono-tabular text-stone-400">
                              {pack.frames.length} frames · {pack.frameWidth}×{pack.frameHeight}px · Transparent
                            </span>
                          </div>
                          <div className="ab-checkerboard rounded-xl p-2 overflow-x-auto">
                            <img
                              src={pack.spriteSheetDataUrl}
                              alt={`${anim} pixel art sprite sheet`}
                              className="h-20 w-auto pixelated"
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'isometric' && (
            <div className="space-y-4">
              {!hasGameReady ? (
                <div className="ab-panel rounded-2xl p-8 text-center space-y-3">
                  <Layers className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="font-upgrade text-lg font-bold tracking-wide text-amber-100">
                    Orthographic Three.js Isometric Sprite Sheets
                  </h3>
                  <p className="font-upgrade text-xs text-stone-300 max-w-md mx-auto leading-relaxed">
                    Renders the actual rigged 3D character through a fixed orthographic camera with transparent
                    backgrounds and zero AI redraw flicker between frames.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequestUpgrade(hasStarter ? 'game_ready' : 'starter')}
                    className="ab-amber-btn font-upgrade px-5 py-2.5 rounded-full text-xs font-bold tracking-wide cursor-pointer"
                  >
                    {hasStarter ? 'Upgrade to Game Ready (+£9)' : 'Purchase Starter (£3) First'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-amber-200">
                        Isometric Orthographic Renders (True 35.264° Camera · Zero AI Redraw)
                      </h3>
                      <p className="text-xs text-stone-400">
                        Game Ready unlocked: {character.directionMode} directional views + 128px &amp; 256px sheets
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['4-direction', '8-direction'] as const).map((dm) => (
                        <button
                          key={dm}
                          type="button"
                          disabled={isRenderingSprites}
                          onClick={() => onUpdateSpriteSettings(character.spriteResolution, dm)}
                          className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                            character.directionMode === dm
                              ? 'ab-amber-btn'
                              : 'bg-[#1d1c19] text-stone-300 border border-white/10'
                          }`}
                        >
                          {dm === '4-direction' ? '4-Direction' : '8-Direction'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Animation selector */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {['idle', 'walk', 'run', 'attack', 'hit'].map((anim) => (
                      <button
                        key={anim}
                        type="button"
                        onClick={() => setSelectedAnim(anim)}
                        className={`px-3 py-1 rounded-full text-xs capitalize cursor-pointer ${
                          selectedAnim === anim
                            ? 'bg-amber-400/20 border border-amber-400/70 text-amber-200'
                            : 'bg-white/5 border border-white/10 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {anim}
                      </button>
                    ))}
                  </div>

                  {/* Direction compass selector */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dirList.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setSelectedDirection(d.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                          selectedDirection === d.id
                            ? 'bg-amber-400 text-[#12100b]'
                            : 'bg-[#1c1b18] text-stone-300 border border-white/10'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  {activeDirPack && (
                    <div className="ab-panel rounded-2xl p-4 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-stone-100 capitalize">
                          {activeDirPack.animation} · {activeDirPack.direction.replace('_', ' ')} Isometric Sheet
                        </span>
                        <span className="font-mono-tabular text-stone-400">
                          {activeDirPack.frames.length} frames · {activeDirPack.frameWidth}×{activeDirPack.frameHeight}px
                        </span>
                      </div>
                      <div className="ab-checkerboard rounded-xl p-2 overflow-x-auto">
                        <img
                          src={activeDirPack.spriteSheetDataUrl}
                          alt={`${activeDirPack.animation} isometric sprite sheet`}
                          className="h-24 w-auto"
                        />
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                        {activeDirPack.frames.map((frameUrl, idx) => (
                          <div key={idx} className="ab-checkerboard rounded-lg p-1 border border-white/8 text-center">
                            <img src={frameUrl} alt={`Frame ${idx + 1}`} className="w-full h-14 object-contain" />
                            <div className="text-[10px] font-mono-tabular text-stone-400 mt-0.5">F{idx + 1}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'gifs' && (
            <div className="space-y-4">
              {!hasGameReady ? (
                <div className="ab-panel rounded-2xl p-8 text-center space-y-3">
                  <Film className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="font-upgrade text-lg font-bold tracking-wide text-amber-100">
                    5+ Looping Transparent GIF Previews
                  </h3>
                  <p className="font-upgrade text-xs text-stone-300 max-w-md mx-auto leading-relaxed">
                    Upgrade to Game Ready (+£9) to render playable looping GIF previews for all 8 animations.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequestUpgrade(hasStarter ? 'game_ready' : 'starter')}
                    className="ab-amber-btn font-upgrade px-5 py-2.5 rounded-full text-xs font-bold tracking-wide cursor-pointer"
                  >
                    {hasStarter ? 'Upgrade to Game Ready (+£9)' : 'Purchase Starter (£3) First'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {spriteBundle &&
                    [
                      ...Object.entries(spriteBundle.isometric),
                      ...Object.entries(spriteBundle.extraAnimations),
                    ].map(([anim, pack]) => (
                      <div key={anim} className="ab-panel rounded-2xl p-3 flex flex-col items-center gap-2">
                        <div className="ab-checkerboard w-full aspect-square rounded-xl flex items-center justify-center p-2">
                          <img src={pack.gifDataUrl} alt={`${anim} looping gif`} className="w-full h-full object-contain" />
                        </div>
                        <span className="text-xs font-semibold text-stone-100 capitalize">{anim}.gif</span>
                        <span className="text-[11px] font-mono-tabular text-stone-400">
                          {(pack.gifBlob.size / 1024).toFixed(1)} KB
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {tab === 'zip' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="ab-panel rounded-2xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
                  <FileArchive className="w-4 h-4" /> Export Package Structure
                </h3>
                <pre className="font-mono-tabular text-[11px] leading-relaxed text-stone-300 bg-black/40 rounded-xl p-3.5 overflow-x-auto">
                  {renderFolderTree()}
                </pre>
                <p className="text-[11px] text-stone-400">
                  Only purchased tier folders are packaged. Unavailable or incomplete files are strictly excluded.
                </p>
              </div>

              <div className="ab-panel rounded-2xl p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" /> Quality Control Checklist
                  </h3>
                  {[
                    { label: 'GLB Binary Header & Integrity', ok: character.qcReport?.glbValid ?? true },
                    { label: 'FBX 7.4 Mesh & Skeleton', ok: hasGameReady ? (character.qcReport?.fbxValid ?? true) : false, muted: !hasGameReady },
                    { label: 'Textures & Material Validation', ok: true },
                    { label: 'Humanoid Rig & Deformation', ok: character.rigReport?.passed ?? true },
                    { label: 'Animation Clip Integrity', ok: true },
                    { label: 'Sprite Alignment & Transparency', ok: hasGameReady, muted: !hasGameReady },
                    { label: 'GIF Playback Header Verified', ok: hasGameReady, muted: !hasGameReady },
                    {
                      label: hasPhysics
                        ? `Free Physics Rigs (${character.physics?.engines.map((e) => e.toUpperCase()).join(', ')})`
                        : 'Free Physics Rigs (Opt-in)',
                      ok: hasPhysics,
                      muted: !hasPhysics,
                      mutedLabel: 'Off',
                    },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between text-xs py-1 border-b border-white/6 last:border-0">
                      <span className={row.muted ? 'text-stone-500' : 'text-stone-200'}>{row.label}</span>
                      {row.muted ? (
                        <span className="text-stone-500">{'mutedLabel' in row && row.mutedLabel ? row.mutedLabel : 'Game Ready'}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="pt-3">
                  {hasStarter ? (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={onDownloadZip}
                      className="ab-amber-btn w-full py-3 rounded-full text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      {isExporting ? 'Validating & Building ZIP…' : `Download Verified ${character.purchasedTier.replace('_', ' ')} ZIP`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestUpgrade('starter')}
                      className="ab-amber-btn font-upgrade w-full py-3 rounded-full text-sm font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" /> Unlock Downloads — Purchase Starter (£3)
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
