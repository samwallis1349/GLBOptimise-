import { Check, Download, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import {
  ArrangerPreset,
  CharacterPreviewAnim,
  CombatAnim,
  LiveTelemetry,
  SecondaryMotionAnim,
  ViewportCommands,
  WorkbenchConfig,
} from '../types/workbench';

interface StudioBottomBarProps {
  config: WorkbenchConfig;
  telemetry: LiveTelemetry;
  onPatchConfig: (patch: Partial<WorkbenchConfig>) => void;
  commandsRef: React.MutableRefObject<ViewportCommands | null>;
  onExportGlb: () => void;
  exporting: boolean;
}

interface PresetCard {
  id: string;
  label: string;
  active: boolean;
  thumbKey?: string;
  onClick: () => void;
}

export function StudioBottomBar({
  config,
  telemetry,
  onPatchConfig,
  commandsRef,
  onExportGlb,
  exporting,
}: StudioBottomBarProps) {
  let cards: PresetCard[] = [];
  const hasCustomClips =
    Boolean(telemetry.customCharacterName) && telemetry.characterAnimNames.length > 0;

  if (config.activeTool === 'asset-arranger') {
    const presets: { id: ArrangerPreset; label: string }[] = [
      { id: 'pyramid', label: 'Pyramid' },
      { id: 'tower', label: 'Tower' },
      { id: 'wall', label: 'Brick Wall' },
      { id: 'dominoes', label: 'Dominoes' },
      { id: 'cluster', label: 'Chaos Drop' },
    ];
    cards = [
      ...presets.map((p) => ({
        id: p.id,
        label: p.label,
        active: config.arrangerPreset === p.id,
        onClick: () => {
          onPatchConfig({ arrangerPreset: p.id, simPlaying: true });
          commandsRef.current?.resetArrangerStack(p.id);
        },
      })),
      {
        id: 'drop-crate',
        label: '+ Crate',
        active: false,
        onClick: () => {
          if (!config.simPlaying) onPatchConfig({ simPlaying: true });
          commandsRef.current?.spawnArrangerProp('crate');
        },
      },
      {
        id: 'drop-barrel',
        label: '+ Barrel',
        active: false,
        onClick: () => {
          if (!config.simPlaying) onPatchConfig({ simPlaying: true });
          commandsRef.current?.spawnArrangerProp('barrel');
        },
      },
      {
        id: 'fire-sphere',
        label: 'Fire Ball',
        active: false,
        onClick: () => {
          if (!config.simPlaying) onPatchConfig({ simPlaying: true });
          commandsRef.current?.fireTestSphere();
        },
      },
    ];
  } else if (config.activeTool === 'character-factory') {
    const builtInClips: { id: CharacterPreviewAnim; label: string }[] = [
      { id: 'idle', label: 'Idle' },
      { id: 'walk', label: 'Walk' },
      { id: 'run', label: 'Run' },
      { id: 'jump', label: 'Jump' },
      { id: 'melee', label: 'Melee Attack' },
      { id: 'victory', label: 'Victory' },
    ];

    const clipCards: PresetCard[] = hasCustomClips
      ? telemetry.characterAnimNames.map((clipName, idx) => ({
          id: `clip-${idx}`,
          label: clipName.length > 12 ? `${clipName.slice(0, 11)}…` : clipName,
          active: !config.ragdollActive && telemetry.activeCharacterAnimIndex === idx,
          onClick: () => {
            onPatchConfig({ ragdollActive: false, simPlaying: true });
            commandsRef.current?.resetRagdoll();
            commandsRef.current?.playCharacterAnimClip(idx);
          },
        }))
      : builtInClips.map((c) => ({
          id: c.id,
          label: c.label,
          active: !config.ragdollActive && config.characterAnim === c.id,
          onClick: () => {
            onPatchConfig({ ragdollActive: false, characterAnim: c.id, simPlaying: true });
            commandsRef.current?.resetRagdoll();
          },
        }));

    cards = [
      ...clipCards,
      {
        id: 'hit',
        label: 'Hit Reaction',
        active: false,
        onClick: () => {
          if (!config.ragdollActive) {
            onPatchConfig({ ragdollActive: true, simPlaying: true });
            commandsRef.current?.applyRagdollImpulse();
          } else {
            commandsRef.current?.applyRagdollImpulse();
          }
        },
      },
      {
        id: 'ragdoll',
        label: 'Death / Ragdoll',
        active: config.ragdollActive,
        onClick: () => {
          if (config.ragdollActive) {
            commandsRef.current?.resetRagdoll();
            commandsRef.current?.triggerRagdoll();
          } else {
            onPatchConfig({ ragdollActive: true, simPlaying: true });
          }
        },
      },
    ];
  } else if (config.activeTool === 'equipment-animator') {
    if (hasCustomClips) {
      cards = telemetry.characterAnimNames.map((clipName, idx) => ({
        id: `eq-clip-${idx}`,
        label: clipName.length > 14 ? `${clipName.slice(0, 13)}…` : clipName,
        active: telemetry.activeCharacterAnimIndex === idx,
        onClick: () => {
          onPatchConfig({ simPlaying: true });
          commandsRef.current?.playCharacterAnimClip(idx);
        },
      }));
    } else {
      const anims: { id: CombatAnim; label: string }[] = [
        { id: 'idle', label: 'Idle' },
        { id: 'overhead', label: 'Overhead' },
        { id: 'cleave', label: 'Melee Cleave' },
        { id: 'shield-bash', label: 'Shield Bash' },
        { id: 'guard', label: 'Guard' },
      ];
      cards = anims.map((a) => ({
        id: a.id,
        label: a.label,
        thumbKey: `eq-${a.id}`,
        active: config.combatAnim === a.id,
        onClick: () => onPatchConfig({ combatAnim: a.id, simPlaying: true }),
      }));
    }
  } else if (config.activeTool === 'animation-optimiser') {
    const anims: { id: SecondaryMotionAnim; label: string }[] = [
      { id: 'run', label: 'Run Cycle' },
      { id: 'turn', label: 'Hero Turn' },
      { id: 'jump', label: 'Jump & Land' },
      { id: 'wind', label: 'Wind Gust' },
    ];
    cards = [
      // Wind belongs to the spring bones
      ...anims.filter((a) => a.id !== 'wind' || config.secondaryMode === 'springs').map((a) => ({
        id: a.id,
        label: a.label,
        thumbKey: `spr-${a.id}`,
        active: config.secondaryAnim === a.id,
        onClick: () => onPatchConfig({ secondaryAnim: a.id, simPlaying: true }),
      })),
      ...(hasCustomClips
        ? telemetry.characterAnimNames.slice(0, 5).map((clipName, idx) => ({
            id: `spr-clip-${idx}`,
            label: clipName.length > 14 ? `${clipName.slice(0, 13)}…` : clipName,
            active: telemetry.activeCharacterAnimIndex === idx,
            onClick: () => {
              onPatchConfig({ simPlaying: true });
              commandsRef.current?.playCharacterAnimClip(idx);
            },
          }))
        : []),
      {
        id: 'bake',
        label: 'Bake Keys',
        active: false,
        onClick: () => commandsRef.current?.bakeSpringBones(),
      },
    ];
  } else if (config.activeTool === 'glb-optimiser') {
    cards = [
      {
        id: 'hull',
        label: 'Convex Hull',
        active: config.simplificationMode === 'convex-hull',
        onClick: () => onPatchConfig({ simplificationMode: 'convex-hull' }),
      },
      {
        id: 'boxes',
        label: 'Compound Boxes',
        active: config.simplificationMode === 'compound-boxes',
        onClick: () => onPatchConfig({ simplificationMode: 'compound-boxes' }),
      },
      {
        id: 'capsule',
        label: 'Capsule',
        active: config.simplificationMode === 'capsule',
        onClick: () => onPatchConfig({ simplificationMode: 'capsule' }),
      },
      {
        id: 'aabb',
        label: 'Single AABB',
        active: config.simplificationMode === 'aabb',
        onClick: () => onPatchConfig({ simplificationMode: 'aabb' }),
      },
    ];
  } else if (config.activeTool === 'glb-inspector') {
    cards = [
      {
        id: 'com',
        label: 'Center of Mass',
        active: config.showComGizmo,
        onClick: () => onPatchConfig({ showComGizmo: !config.showComGizmo }),
      },
      {
        id: 'open',
        label: 'Open Edges',
        active: config.showOpenEdges,
        onClick: () => onPatchConfig({ showOpenEdges: !config.showOpenEdges }),
      },
      {
        id: 'bounds',
        label: 'Bounds Box',
        active: config.showBoundsBox,
        onClick: () => onPatchConfig({ showBoundsBox: !config.showBoundsBox }),
      },
    ];
  } else {
    cards = [
      {
        id: 'low',
        label: '64 Tris',
        active: config.retopoTargetTris <= 64,
        onClick: () => onPatchConfig({ retopoTargetTris: 64 }),
      },
      {
        id: 'med',
        label: '144 Tris',
        active: config.retopoTargetTris > 64 && config.retopoTargetTris <= 192,
        onClick: () => onPatchConfig({ retopoTargetTris: 144 }),
      },
      {
        id: 'high',
        label: '320 Tris',
        active: config.retopoTargetTris > 192,
        onClick: () => onPatchConfig({ retopoTargetTris: 320 }),
      },
      {
        id: 'convex',
        label: 'Convexify',
        active: config.retopoEnforceConvex,
        onClick: () => onPatchConfig({ retopoEnforceConvex: !config.retopoEnforceConvex }),
      },
    ];
  }

  const isCharacterTool =
    config.activeTool === 'character-factory' ||
    config.activeTool === 'equipment-animator' ||
    config.activeTool === 'animation-optimiser';

  return (
    <footer className="lg:h-[92px] shrink-0 bg-[#0f131d] border-t border-[#1e2638] px-3 lg:px-4 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4">
      {/* Left: Animation & Physics Simulation Playback Controls */}
      <div className="shrink-0">
        <p className="text-[11px] font-semibold text-slate-300 mb-1.5">
          {isCharacterTool ? 'Animation Preview' : 'Physics Simulation'}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPatchConfig({ simPlaying: !config.simPlaying })}
            title={config.simPlaying ? 'Pause simulation' : 'Play simulation'}
            className={`w-8 h-8 rounded flex items-center justify-center cursor-pointer transition-colors ${
              config.simPlaying
                ? 'bg-amber-500 text-[#0b0e15] hover:bg-amber-400'
                : 'bg-[#1a2234] text-slate-200 border border-[#2a3650] hover:bg-[#242f47]'
            }`}
          >
            {config.simPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onPatchConfig({ simPlaying: false });
              commandsRef.current?.stepPhysicsOnce();
            }}
            title="Step physics 1 frame"
            className="w-8 h-8 rounded bg-[#1a2234] hover:bg-[#242f47] border border-[#2a3650] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (config.activeTool === 'asset-arranger') {
                commandsRef.current?.resetArrangerStack(config.arrangerPreset);
              } else if (config.activeTool === 'character-factory') {
                onPatchConfig({ ragdollActive: false, characterAnim: 'idle' });
                commandsRef.current?.resetRagdoll();
              }
            }}
            title="Reset simulation"
            className="w-8 h-8 rounded bg-[#1a2234] hover:bg-[#242f47] border border-[#2a3650] text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <select
            aria-label="Simulation speed"
            value={config.simSpeed}
            onChange={(e) => onPatchConfig({ simSpeed: parseFloat(e.target.value) })}
            className="h-8 px-2 rounded bg-[#161c2b] border border-[#2a3650] text-xs font-mono-tabular text-slate-200 cursor-pointer focus:outline-none focus:border-amber-500"
          >
            <option value={0.25}>0.25x</option>
            <option value={0.5}>0.5x</option>
            <option value={1.0}>1.0x</option>
            <option value={1.5}>1.5x</option>
            <option value={2.0}>2.0x</option>
          </select>
        </div>
      </div>

      {/* Center: Clickable Animation Preview Cards with Real Action-Frame Thumbnails */}
      <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto ab-scroll py-1">
        {cards.map((card) => {
          const thumbSrc =
            telemetry.animThumbnails[card.thumbKey ?? card.id] || telemetry.characterThumbnail;
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className={`relative h-[70px] min-w-[78px] px-2 rounded-md border flex flex-col items-center justify-center gap-1 transition-all shrink-0 cursor-pointer ${
                card.active
                  ? 'bg-[#1a2236] border-amber-500 text-amber-300 shadow-[0_0_0_1px_rgba(245,158,11,0.3)]'
                  : 'bg-[#141a28] border-[#232e46] text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              {card.active && (
                <span className="absolute top-1 right-1 w-3.5 h-3.5 rounded-sm bg-amber-500 text-[#0b0e15] flex items-center justify-center z-10">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
              {isCharacterTool && thumbSrc && (
                <img
                  src={thumbSrc}
                  alt={card.label}
                  className="w-11 h-11 rounded object-cover bg-[#0b0e15]"
                  draggable={false}
                />
              )}
              <span className="text-[10px] font-semibold whitespace-nowrap leading-none">
                {card.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Right: AssetBench Live Preview Tile + Gold Export GLB Box */}
      <div className="shrink-0 flex items-center gap-2.5 pl-3 border-l border-[#1e2638]">
        {(() => {
          const activeCard = cards.find((c) => c.active);
          const previewSrc =
            (activeCard && telemetry.animThumbnails[activeCard.thumbKey ?? activeCard.id]) ||
            telemetry.characterThumbnail;
          if (!previewSrc) return null;
          return (
            <div className="hidden xl:flex w-[64px] h-[64px] rounded-md overflow-hidden border border-amber-500/45 bg-[#0b0e15] shrink-0">
              <img
                src={previewSrc}
                alt="Active character preview"
                className="w-full h-full object-cover"
                draggable={false}
              />
            </div>
          );
        })()}
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={onExportGlb}
            disabled={exporting}
            className="px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60 text-[#0b0e15] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export GLB'}
          </button>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-emerald-400 inline-flex items-center gap-1 font-medium">
              <Check className="w-3 h-3" />
              Ready to export!
            </span>
            <button
              type="button"
              onClick={() => commandsRef.current?.exportPhysicsJson()}
              className="text-slate-400 hover:text-amber-300 underline underline-offset-2 cursor-pointer"
            >
              JSON
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
