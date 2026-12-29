import {
  Box,
  Check,
  Crosshair,
  Flame,
  Hammer,
  Layers,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ArrangerPropKind,
  LiveTelemetry,
  PropAssetId,
  ShieldType,
  ViewportCommands,
  WeaponType,
  WorkbenchConfig,
} from '../types/workbench';

interface StudioSidebarLeftProps {
  config: WorkbenchConfig;
  telemetry: LiveTelemetry;
  onPatchConfig: (patch: Partial<WorkbenchConfig>) => void;
  commandsRef: React.MutableRefObject<ViewportCommands | null>;
  onTriggerUpload: () => void;
  onAutoMapElements: () => void;
}

const PROP_ASSETS: { id: PropAssetId; label: string }[] = [
  { id: 'ornate_helm', label: 'Ornate Winged Helm' },
  { id: 'treasure_chest', label: 'Iron-Bound Chest' },
  { id: 'battle_axe', label: 'Bearded Battle Axe' },
  { id: 'gothic_pillar', label: 'Fluted Gothic Pillar' },
];

export function StudioSidebarLeft({
  config,
  telemetry,
  onPatchConfig,
  commandsRef,
  onTriggerUpload,
  onAutoMapElements,
}: StudioSidebarLeftProps) {
  const isCharacterTool =
    config.activeTool === 'character-factory' ||
    config.activeTool === 'equipment-animator' ||
    config.activeTool === 'animation-optimiser';

  const isPropTool =
    config.activeTool === 'glb-optimiser' ||
    config.activeTool === 'glb-inspector' ||
    config.activeTool === 'retopology';

  const activePropId: PropAssetId =
    config.activeTool === 'glb-optimiser'
      ? config.optimiserAsset
      : config.activeTool === 'glb-inspector'
        ? config.inspectorAsset
        : config.retopoAsset;

  const setActiveProp = (id: PropAssetId) => {
    if (config.activeTool === 'glb-optimiser') onPatchConfig({ optimiserAsset: id });
    else if (config.activeTool === 'glb-inspector') onPatchConfig({ inspectorAsset: id });
    else onPatchConfig({ retopoAsset: id });
  };

  return (
    <aside className="w-full lg:w-[264px] shrink-0 bg-[#111622] border-b lg:border-b-0 lg:border-r border-[#1e2638] flex flex-col gap-3 p-3 lg:overflow-y-auto ab-scroll">
      {/* Card 1: Primary Asset / Character GLB */}
      <div className="rounded-lg bg-[#151b29] border border-[#222c42] p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Box className="w-3.5 h-3.5 text-amber-400" />
            {isCharacterTool ? 'Character GLB' : 'Source Asset GLB'}
          </span>
          <span className="w-4 h-4 rounded bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <Check className="w-3 h-3" />
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Live 3D Character Portrait Thumbnail (or Mesh Icon on Prop tools) */}
          <div className="w-12 h-12 rounded-md bg-[#0d111a] border border-[#253047] flex items-center justify-center shrink-0 overflow-hidden">
            {isCharacterTool && telemetry.characterThumbnail ? (
              <img
                src={telemetry.characterThumbnail}
                alt="Character preview"
                className="w-full h-full object-cover"
                draggable={false}
              />
            ) : (
              <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
                {isCharacterTool ? (
                  <>
                    <circle cx="20" cy="10" r="5" fill="#eaf0f8" />
                    <rect x="16.5" y="8.5" width="7" height="3.2" rx="1.5" fill="#0b0f18" />
                    <circle cx="18.6" cy="10.1" r="0.8" fill="#38bdf8" />
                    <circle cx="21.4" cy="10.1" r="0.8" fill="#38bdf8" />
                    <rect x="14" y="16" width="12" height="10" rx="2.5" fill="#eaf0f8" />
                    <circle cx="20" cy="20.5" r="1.8" fill="#38bdf8" />
                    <rect x="9.5" y="16.5" width="3.5" height="9" rx="1.5" fill="#cbd5e1" />
                    <rect x="27" y="16.5" width="3.5" height="9" rx="1.5" fill="#cbd5e1" />
                    <rect x="15" y="27" width="4" height="9" rx="1.5" fill="#eaf0f8" />
                    <rect x="21" y="27" width="4" height="9" rx="1.5" fill="#eaf0f8" />
                  </>
                ) : (
                  <>
                    <polygon points="20,6 32,13 32,27 20,34 8,27 8,13" fill="none" stroke="#f59e0b" strokeWidth="2" />
                    <line x1="20" y1="6" x2="20" y2="34" stroke="#38bdf8" strokeWidth="1.2" opacity="0.7" />
                    <line x1="8" y1="13" x2="32" y2="27" stroke="#38bdf8" strokeWidth="1.2" opacity="0.7" />
                  </>
                )}
              </svg>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {isCharacterTool
                ? telemetry.customCharacterName ?? 'AssetBench-Robot.glb'
                : telemetry.customGlbName && activePropId === 'custom_glb'
                  ? telemetry.customGlbName
                  : config.activeTool === 'asset-arranger'
                    ? telemetry.customGlbName ?? 'Cannon Rigid Stage'
                    : PROP_ASSETS.find((p) => p.id === activePropId)?.label ?? 'Ornate Winged Helm'}
            </p>
            <p className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
              {isCharacterTool
                ? telemetry.characterBoneCount > 0
                  ? `Skeleton: ${telemetry.characterBoneCount} Bones`
                  : 'Skeleton: Static Mesh'
                : config.activeTool === 'asset-arranger'
                  ? `Bodies: ${telemetry.arranger.bodyCount}`
                  : `Tris: ${telemetry.diagnostics?.triangleCount.toLocaleString() ?? '—'}`}
            </p>
            <p className="text-[11px] text-slate-400 font-mono-tabular">
              {isCharacterTool
                ? telemetry.characterAnimNames.length > 0
                  ? `Animations: ${telemetry.characterAnimNames.length}`
                  : 'Physics: 6-DOF Rig'
                : config.activeTool === 'asset-arranger'
                  ? 'Engine: cannon-es'
                  : `Mass: ${telemetry.diagnostics?.massKg.toFixed(1) ?? '—'} kg`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-3">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="px-2.5 py-1.5 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            Load GLB
          </button>
          <button
            type="button"
            onClick={() => {
              if (isCharacterTool) {
                commandsRef.current?.clearCustomCharacter();
                onPatchConfig({ ragdollActive: false });
                commandsRef.current?.resetRagdoll();
              } else {
                commandsRef.current?.clearCustomGlb();
                if (isPropTool) setActiveProp('ornate_helm');
              }
            }}
            className="px-2.5 py-1.5 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-300 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Card 2: Context-Aware Asset / Equipment Selector */}
      {config.activeTool === 'equipment-animator' && (
        <div className="rounded-lg bg-[#151b29] border border-[#222c42] p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              Equipment GLB
            </span>
            <span className="text-[11px] font-mono-tabular text-emerald-400">Auto-Socket</span>
          </div>

          <p className="text-[11px] text-slate-400 mb-1.5">Right Hand Weapon</p>
          <div className="grid grid-cols-3 gap-1 mb-2.5">
            {(['longsword', 'warhammer', 'halberd'] as WeaponType[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onPatchConfig({ weaponType: w })}
                className={`py-1.5 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                  config.weaponType === w
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-[#101521] border-[#242e44] text-slate-300 hover:border-slate-500'
                }`}
              >
                {w === 'longsword' ? 'Sword' : w === 'warhammer' ? 'Hammer' : 'Halberd'}
              </button>
            ))}
          </div>

          <p className="text-[11px] text-slate-400 mb-1.5">Left Hand Shield</p>
          <div className="grid grid-cols-3 gap-1">
            {(['heater', 'tower', 'buckler'] as ShieldType[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onPatchConfig({ shieldType: s })}
                className={`py-1.5 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                  config.shieldType === s
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-[#101521] border-[#242e44] text-slate-300 hover:border-slate-500'
                }`}
              >
                {s === 'heater' ? 'Heater' : s === 'tower' ? 'Tower' : 'Buckler'}
              </button>
            ))}
          </div>
        </div>
      )}

      {isPropTool && (
        <div className="rounded-lg bg-[#151b29] border border-[#222c42] p-3">
          <p className="text-xs font-semibold text-slate-200 mb-2">Test Mesh Library</p>
          <div className="flex flex-col gap-1.5">
            {PROP_ASSETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActiveProp(p.id)}
                className={`px-2.5 py-1.5 text-left text-xs font-medium rounded border transition-colors cursor-pointer ${
                  activePropId === p.id
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-[#101521] border-[#232d42] text-slate-300 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
            {telemetry.customGlbName && (
              <button
                type="button"
                onClick={() => setActiveProp('custom_glb')}
                className={`px-2.5 py-1.5 text-left text-xs font-medium rounded border truncate cursor-pointer ${
                  activePropId === 'custom_glb'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                    : 'bg-[#101521] border-[#232d42] text-slate-300'
                }`}
              >
                {telemetry.customGlbName}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Card 3: Active Tool Primary Physics Actions (amber-bordered feature box matching screenshot) */}
      <div className="rounded-lg bg-[#151b29] border border-amber-500/45 p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
            <Hammer className="w-3.5 h-3.5" />
            Physics Tools
          </span>
        </div>

        {/* ASSET ARRANGER TOOLS */}
        {config.activeTool === 'asset-arranger' && (
          <>
            <button
              type="button"
              onClick={() => {
                if (!config.simPlaying) onPatchConfig({ simPlaying: true });
                commandsRef.current?.spawnArrangerProp('crate');
              }}
              className="w-full py-2.5 px-3 rounded-md bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-[#0b0e15] text-xs font-bold transition-all cursor-pointer"
            >
              + Drop Crate
            </button>
            <p className="text-[11px] text-slate-400 leading-snug">
              Click any prop in 3D to knock it, or spawn rigid bodies with full 3D inertia.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { kind: 'barrel', label: '+ Barrel' },
                  { kind: 'stone', label: '+ Stone' },
                  { kind: 'anvil', label: '+ Anvil' },
                  { kind: 'shield', label: '+ Shield' },
                ] as { kind: ArrangerPropKind; label: string }[]
              ).map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    if (!config.simPlaying) onPatchConfig({ simPlaying: true });
                    commandsRef.current?.spawnArrangerProp(item.kind);
                  }}
                  className="py-1.5 px-2 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-200 cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {telemetry.customGlbName && (
              <button
                type="button"
                onClick={() => {
                  if (!config.simPlaying) onPatchConfig({ simPlaying: true });
                  commandsRef.current?.spawnCustomGlbProp();
                }}
                className="w-full py-1.5 px-2.5 text-[11px] font-semibold rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 truncate cursor-pointer"
              >
                + Drop {telemetry.customGlbName}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!config.simPlaying) onPatchConfig({ simPlaying: true });
                commandsRef.current?.fireTestSphere();
              }}
              className="w-full py-2 px-3 rounded-md bg-[#222b40] hover:bg-[#2c3752] border border-amber-500/40 text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Fire Wrecking Sphere
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!config.simPlaying) onPatchConfig({ simPlaying: true });
                  commandsRef.current?.shakeArrangerTable();
                }}
                className="py-1.5 px-2 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-200 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Flame className="w-3 h-3 text-amber-400" />
                Shake
              </button>
              <button
                type="button"
                onClick={() => commandsRef.current?.clearArrangerStage()}
                className="py-1.5 px-2 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-rose-500/20 border border-[#2c3852] hover:border-rose-500/40 text-slate-300 hover:text-rose-300 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>

            <div className="pt-2 border-t border-[#222c42] text-[11px] font-mono-tabular text-slate-300 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Active / Resting</span>
                <span>
                  {telemetry.arranger.bodyCount - telemetry.arranger.sleepingCount} /{' '}
                  {telemetry.arranger.sleepingCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Contact Manifolds</span>
                <span className="text-amber-400">{telemetry.arranger.activeContacts}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Peak Impact</span>
                <span>{telemetry.arranger.peakImpactSpeedMs.toFixed(1)} m/s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kinetic Energy</span>
                <span>{telemetry.arranger.totalKineticEnergyJ.toFixed(1)} J</span>
              </div>
            </div>
          </>
        )}

        {/* CHARACTER FACTORY TOOLS */}
        {config.activeTool === 'character-factory' && (
          <>
            <button
              type="button"
              onClick={onAutoMapElements}
              className="w-full py-2.5 px-3 rounded-md bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-[#0b0e15] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Auto-Map Boxes &amp; Elements
            </button>
            <p className="text-[11px] text-slate-400 leading-snug">
              Fits collision boxes, ragdoll limbs, and equipment sockets directly onto the character mesh.
            </p>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'box', label: 'Box' },
                  { id: 'capsule', label: 'Capsule' },
                  { id: 'sphere', label: 'Sphere' },
                  { id: 'cylinder', label: 'Cylinder' },
                  { id: 'hull', label: 'Hull' },
                  { id: 'mesh', label: 'Model Clone' },
                ] as const
              ).map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  onClick={() => onPatchConfig({ colliderShape: shape.id, showBoneColliders: true })}
                  className={`py-1.5 px-1 text-[10.5px] font-semibold rounded border cursor-pointer transition-colors truncate ${
                    config.colliderShape === shape.id
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#101521] border-[#242e44] text-slate-300 hover:text-white'
                  }`}
                >
                  {shape.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (config.ragdollActive) {
                  commandsRef.current?.resetRagdoll();
                  commandsRef.current?.triggerRagdoll();
                } else {
                  onPatchConfig({ ragdollActive: true, simPlaying: true });
                }
              }}
              className="w-full py-2 px-3 rounded-md bg-[#222b40] hover:bg-[#2c3752] border border-amber-500/40 text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              Trigger 6-DOF Ragdoll
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!config.ragdollActive) {
                    onPatchConfig({ ragdollActive: true, simPlaying: true });
                  }
                  commandsRef.current?.applyRagdollImpulse();
                }}
                className="py-1.5 px-2 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-200 cursor-pointer"
              >
                Impulse Hit
              </button>
              <button
                type="button"
                onClick={() => {
                  onPatchConfig({ ragdollActive: false });
                  commandsRef.current?.resetRagdoll();
                }}
                className="py-1.5 px-2 text-[11px] font-medium rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-slate-200 cursor-pointer"
              >
                Stand Up
              </button>
            </div>
            <div className="pt-2 border-t border-[#222c42] text-[11px] space-y-1 text-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">
                  {config.colliderShape === 'box'
                    ? 'Collision Boxes'
                    : config.colliderShape === 'capsule'
                      ? 'Bone Capsules'
                      : config.colliderShape === 'sphere'
                        ? 'Collision Spheres'
                        : config.colliderShape === 'cylinder'
                          ? 'Collision Cylinders'
                          : config.colliderShape === 'hull'
                            ? 'Convex Hulls'
                            : 'Model Clones'}
                </span>
                <span className="font-mono-tabular text-emerald-400">
                  {telemetry.rigFit
                    ? `${telemetry.rigFit.mappedSlots}/${telemetry.rigFit.totalSlots} Mapped`
                    : '12 Mapped'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Mesh Fit</span>
                <span className="font-mono-tabular text-emerald-400">
                  {telemetry.rigFit ? `${telemetry.rigFit.meshCoveragePct.toFixed(1)}%` : '100%'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Constraint Joints</span>
                <span className="font-mono-tabular text-amber-400">10 ConeTwist</span>
              </div>
            </div>
          </>
        )}

        {/* EQUIPMENT ANIMATOR TOOLS */}
        {config.activeTool === 'equipment-animator' && (
          <>
            <button
              type="button"
              onClick={() => onPatchConfig({ simPlaying: !config.simPlaying })}
              className="w-full py-2.5 px-3 rounded-md bg-amber-500 hover:bg-amber-400 text-[#0b0e15] text-xs font-bold transition-colors cursor-pointer"
            >
              {config.simPlaying ? 'Pause Combat Swing' : 'Play Combat Swing'}
            </button>
            <div className="pt-2 border-t border-[#222c42] text-[11px] font-mono-tabular space-y-1 text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400">Collision State</span>
                <span className={telemetry.weaponCollision.isColliding ? 'text-rose-400 font-semibold' : 'text-emerald-400'}>
                  {telemetry.weaponCollision.isColliding ? 'IMPACT' : telemetry.weaponCollision.activeZone}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tip Velocity</span>
                <span>{telemetry.weaponCollision.tipSpeedMs.toFixed(1)} m/s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Peak Impulse</span>
                <span>{telemetry.weaponCollision.peakImpulseNs.toFixed(1)} N·s</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Recorded Strikes</span>
                <span className="text-amber-400">{telemetry.weaponCollision.hitCount}</span>
              </div>
            </div>
          </>
        )}

        {/* GLB OPTIMISER TOOLS */}
        {config.activeTool === 'glb-optimiser' && (
          <div className="text-[11px] font-mono-tabular space-y-1.5 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Source Triangles</span>
              <span>{telemetry.optimiser.sourceTriangles.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Collider Triangles</span>
              <span className="text-emerald-400">{telemetry.optimiser.colliderTriangles}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Reduction</span>
              <span className="text-amber-400">-{telemetry.optimiser.reductionPct}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Volume Overhead</span>
              <span>{telemetry.optimiser.volumeRatioPct}%</span>
            </div>
          </div>
        )}

        {/* GLB INSPECTOR TOOLS */}
        {config.activeTool === 'glb-inspector' && telemetry.diagnostics && (
          <div className="text-[11px] font-mono-tabular space-y-1.5 text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Open Edges</span>
              <span className={telemetry.diagnostics.openEdgeCount === 0 ? 'text-emerald-400' : 'text-amber-400'}>
                {telemetry.diagnostics.openEdgeCount}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Degenerate Tris</span>
              <span>{telemetry.diagnostics.degenerateTriCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Pivot Offset Y</span>
              <span>{telemetry.diagnostics.pivotGroundOffsetM.toFixed(3)} m</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Estimated Mass</span>
              <span className="text-amber-400">{telemetry.diagnostics.massKg.toFixed(1)} kg</span>
            </div>
          </div>
        )}

        {/* ANIMATION OPTIMISER (SPRING BONES) TOOLS */}
        {config.activeTool === 'animation-optimiser' && (
          <>
            <button
              type="button"
              onClick={() => commandsRef.current?.bakeSpringBones()}
              className="w-full py-2.5 px-3 rounded-md bg-amber-500 hover:bg-amber-400 text-[#0b0e15] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Bake Secondary Motion
            </button>
            <div className="pt-1 text-[11px] font-mono-tabular space-y-1 text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {config.secondaryMode === 'straps' ? 'Strap Bones' : 'Spring Bones'}
                </span>
                <span>{telemetry.springBake.chainBones} Active</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Body Collisions</span>
                <span className="text-emerald-400">{telemetry.springBake.activeCollisions}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Baked Keys</span>
                <span className="text-amber-400">
                  {telemetry.springBake.bakedFrames > 0
                    ? `${telemetry.springBake.prunedKeyframes} (-${telemetry.springBake.compressionPct}%)`
                    : 'Not baked'}
                </span>
              </div>
            </div>
          </>
        )}

        {/* RETOPOLOGY TOOLS */}
        {config.activeTool === 'retopology' && (
          <div className="text-[11px] font-mono-tabular space-y-1.5 text-slate-300">
            <div className="flex items-center gap-1.5 text-slate-200 font-sans font-medium mb-1">
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              Collision Cage Output
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Source Tris</span>
              <span>{telemetry.retopo.sourceTriangles.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Cage Tris</span>
              <span className="text-emerald-400">{telemetry.retopo.generatedTriangles}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Export Tag</span>
              <span className="text-amber-400">{telemetry.retopo.exportPrefix}</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
