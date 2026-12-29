import { AlertTriangle, CheckCircle2, Crosshair, RefreshCw, XCircle } from 'lucide-react';
import {
  BoneColliderOverride,
  ColliderShape,
  EngineExportFormat,
  EquipmentBehaviour,
  LiveTelemetry,
  MaterialDensityPreset,
  SimplificationMode,
  ViewportCommands,
  WorkbenchConfig,
} from '../types/workbench';
import { MATERIAL_DENSITIES } from '../physics/geometrySolvers';

import { SecondaryMotionPanel } from './SecondaryMotionPanel';

interface StudioInspectorRightProps {
  config: WorkbenchConfig;
  telemetry: LiveTelemetry;
  onPatchConfig: (patch: Partial<WorkbenchConfig>) => void;
  commandsRef: React.MutableRefObject<ViewportCommands | null>;
  onAutoMapElements: () => void;
}

function InspectorSlider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium">{label}</span>
        <span className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded bg-[#0d111a] border border-[#242f47] text-slate-200">
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="ab-slider w-full"
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-between py-1.5 px-2.5 rounded bg-[#161d2c] border border-[#242f47] hover:border-slate-500 text-xs cursor-pointer"
    >
      <span className="text-slate-200">{label}</span>
      <span
        className={`font-mono-tabular text-[11px] font-semibold ${
          checked ? 'text-emerald-400' : 'text-slate-500'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function StudioInspectorRight({
  config,
  telemetry,
  onPatchConfig,
  commandsRef,
  onAutoMapElements,
}: StudioInspectorRightProps) {
  const defaultBoneOverride: BoneColliderOverride = {
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  };

  const patchBoneOverride = (slotId: string, patch: Partial<BoneColliderOverride>) => {
    const cur = config.boneOverrides[slotId] ?? defaultBoneOverride;
    onPatchConfig({
      boneOverrides: {
        ...config.boneOverrides,
        [slotId]: { ...cur, ...patch },
      },
    });
  };

  const resetBoneOverride = (slotId: string) => {
    const next = { ...config.boneOverrides };
    delete next[slotId];
    onPatchConfig({ boneOverrides: next });
    commandsRef.current?.refitMeshToRig();
  };

  return (
    <aside className="w-full lg:w-[288px] shrink-0 bg-[#111622] lg:border-l border-[#1e2638] p-3.5 lg:overflow-y-auto ab-scroll flex flex-col gap-4">
      {/* 1. ASSET ARRANGER: Real cannon-es Gravity & Rigid-Body Tuning */}
      {config.activeTool === 'asset-arranger' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2.5">
              Gravity &amp; Solver Engine
            </h2>
            <div className="grid grid-cols-4 gap-1 mb-3">
              {[
                { label: 'Zero-G', g: 0 },
                { label: 'Moon', g: 1.62 },
                { label: 'Earth', g: 9.81 },
                { label: 'Heavy', g: 19.6 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onPatchConfig({ arrangerGravity: preset.g })}
                  className={`py-1.5 text-[11px] font-medium rounded border cursor-pointer transition-colors ${
                    Math.abs(config.arrangerGravity - preset.g) < 0.25
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#161d2c] border-[#242f47] text-slate-300 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <InspectorSlider
                label="Gravity"
                value={config.arrangerGravity}
                min={0}
                max={25}
                step={0.1}
                display={`${config.arrangerGravity.toFixed(2)} m/s²`}
                onChange={(v) => onPatchConfig({ arrangerGravity: v })}
              />
              <InspectorSlider
                label="Drop Height"
                value={config.arrangerDropHeight}
                min={1.4}
                max={5.0}
                step={0.1}
                display={`${config.arrangerDropHeight.toFixed(1)} m`}
                onChange={(v) => onPatchConfig({ arrangerDropHeight: v })}
              />
              <InspectorSlider
                label="Restitution (Bounce)"
                value={config.arrangerRestitution}
                min={0}
                max={0.9}
                step={0.05}
                display={`${Math.round(config.arrangerRestitution * 100)}%`}
                onChange={(v) => onPatchConfig({ arrangerRestitution: v })}
              />
              <InspectorSlider
                label="Surface Friction"
                value={config.arrangerFriction}
                min={0.05}
                max={1.0}
                step={0.05}
                display={`${Math.round(config.arrangerFriction * 100)}%`}
                onChange={(v) => onPatchConfig({ arrangerFriction: v })}
              />
              <InspectorSlider
                label="Mass Multiplier"
                value={config.arrangerMassScale}
                min={0.4}
                max={3.0}
                step={0.1}
                display={`${config.arrangerMassScale.toFixed(1)}×`}
                onChange={(v) => onPatchConfig({ arrangerMassScale: v })}
              />
              <InspectorSlider
                label="Solver Iterations"
                value={config.arrangerSolverIters}
                min={6}
                max={30}
                step={2}
                display={`${config.arrangerSolverIters}`}
                onChange={(v) => onPatchConfig({ arrangerSolverIters: v })}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#1e2638] space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Collision Visualizers</h3>
            <ToggleRow
              label="Rigid-Body Collider Bounds"
              checked={config.showColliders}
              onToggle={() => onPatchConfig({ showColliders: !config.showColliders })}
            />
            <ToggleRow
              label="Contact Normal Vectors"
              checked={config.showContactNormals}
              onToggle={() => onPatchConfig({ showContactNormals: !config.showContactNormals })}
            />
          </div>
        </>
      )}

      {/* 2. CHARACTER FACTORY INSPECTOR */}
      {config.activeTool === 'character-factory' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2">
              Collision Volume Shape
            </h2>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {(
                [
                  { id: 'box', label: 'Box' },
                  { id: 'capsule', label: 'Capsule' },
                  { id: 'sphere', label: 'Sphere' },
                  { id: 'cylinder', label: 'Cylinder' },
                  { id: 'hull', label: 'Convex Hull' },
                  { id: 'mesh', label: 'Model Clone' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onPatchConfig({ colliderShape: s.id, showBoneColliders: true })}
                  className={`py-1.5 px-1.5 rounded border text-[10.5px] font-semibold cursor-pointer transition-colors truncate ${
                    config.colliderShape === s.id
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#161d2c] border-[#242f47] text-slate-300 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              <InspectorSlider
                label="Ragdoll Gravity"
                value={config.ragdollGravity}
                min={0}
                max={20}
                step={0.1}
                display={`${config.ragdollGravity.toFixed(1)} m/s²`}
                onChange={(v) => onPatchConfig({ ragdollGravity: v })}
              />
              <InspectorSlider
                label="Joint Angular Damping"
                value={config.ragdollDamping}
                min={0.05}
                max={0.9}
                step={0.05}
                display={`${Math.round(config.ragdollDamping * 100)}%`}
                onChange={(v) => onPatchConfig({ ragdollDamping: v })}
              />
              <InspectorSlider
                label="Global Box Padding"
                value={config.colliderInflation}
                min={0.75}
                max={1.35}
                step={0.05}
                display={`${Math.round(config.colliderInflation * 100)}%`}
                onChange={(v) => onPatchConfig({ colliderInflation: v })}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#1e2638] space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Overlays</h3>
            <ToggleRow
              label="Snap to Floor (y = 0)"
              checked={config.snapToFloor}
              onToggle={() => onPatchConfig({ snapToFloor: !config.snapToFloor })}
            />
            <ToggleRow
              label="Bone Colliders"
              checked={config.showBoneColliders}
              onToggle={() => onPatchConfig({ showBoneColliders: !config.showBoneColliders })}
            />
            <ToggleRow
              label="Hitbox Damage Zones"
              checked={config.showHitboxes}
              onToggle={() => onPatchConfig({ showHitboxes: !config.showHitboxes })}
            />
            <ToggleRow
              label="Rig Skeleton Bones"
              checked={config.showSkeleton}
              onToggle={() => onPatchConfig({ showSkeleton: !config.showSkeleton })}
            />
          </div>

          {/* Exact Skinned Mesh-to-Rig Collider Mapper */}
          {telemetry.rigFit && (
            <div className="pt-3 border-t border-[#1e2638] space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-amber-400">Character Element Map</h3>
                <button
                  type="button"
                  onClick={onAutoMapElements}
                  className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-[10px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  Auto-Map All
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular">
                <div className="p-2 rounded bg-[#0d111a] border border-[#222c42]">
                  <span className="text-slate-400 block text-[10px]">Mapped Boxes</span>
                  <span className="text-emerald-400 font-semibold">
                    {telemetry.rigFit.mappedSlots}/{telemetry.rigFit.totalSlots}
                  </span>
                </div>
                <div className="p-2 rounded bg-[#0d111a] border border-[#222c42]">
                  <span className="text-slate-400 block text-[10px]">Mesh Bound</span>
                  <span className="text-amber-300 font-semibold">
                    {telemetry.rigFit.meshCoveragePct.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="max-h-44 overflow-y-auto ab-scroll space-y-1 pr-0.5">
                {telemetry.rigFit.entries.map((entry) => {
                  const methodLabel =
                    entry.fitMethod === 'skin-weights'
                      ? 'Skin'
                      : entry.fitMethod === 'bone-children'
                        ? 'Mesh'
                        : entry.fitMethod === 'spatial-zone'
                          ? 'Zone'
                          : 'Est';
                  return (
                    <div
                      key={entry.slotId}
                      onClick={() => onPatchConfig({ selectedBoneId: entry.slotId })}
                      className={`p-1.5 rounded border text-[11px] cursor-pointer transition-colors ${
                        config.selectedBoneId === entry.slotId
                          ? 'bg-amber-500/10 border-amber-500/60'
                          : 'bg-[#141a28] border-[#212b40] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-slate-200 truncate">{entry.slotLabel}</span>
                        <span className="font-mono-tabular text-[10px] text-emerald-400/90 shrink-0">
                          {methodLabel} · {entry.vertexCount > 0 ? `${entry.vertexCount}v` : 'est'}
                        </span>
                      </div>
                      {telemetry.customCharacterName && telemetry.rigFit!.allBoneNames.length > 0 ? (
                        <select
                          aria-label={`Map ${entry.slotLabel} bone`}
                          value={entry.boneName ?? ''}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            commandsRef.current?.remapCharacterBone(entry.slotId, e.target.value)
                          }
                          className="mt-1 w-full px-1.5 py-0.5 rounded bg-[#0d111a] border border-[#253047] text-[10px] font-mono-tabular text-slate-300 focus:outline-none focus:border-amber-500"
                        >
                          <option value="">(Spatial Zone Box)</option>
                          {telemetry.rigFit!.allBoneNames.map((bn) => (
                            <option key={bn} value={bn}>
                              {bn}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-[10px] font-mono-tabular text-slate-400 truncate mt-0.5">
                          {entry.boxSizeMm[0]}×{entry.boxSizeMm[1]}×{entry.boxSizeMm[2]} mm
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#1e2638]">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-200">Selected Box &amp; Bone</h3>
              {telemetry.selectedBone && (
                <button
                  type="button"
                  onClick={() => resetBoneOverride(telemetry.selectedBone!.id)}
                  className="px-2 py-0.5 rounded bg-[#1d2538] hover:bg-[#26314a] border border-[#2c3852] text-[10px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Crosshair className="w-2.5 h-2.5" />
                  Snap to Mesh
                </button>
              )}
            </div>
            {telemetry.selectedBone ? (
              (() => {
                const slotId = telemetry.selectedBone.id;
                const ov = config.boneOverrides[slotId] ?? defaultBoneOverride;
                return (
                  <div className="space-y-2.5">
                    <div className="p-2.5 rounded-md bg-[#161d2c] border border-[#242f47] text-xs space-y-1 font-mono-tabular">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Element</span>
                        <span className="text-amber-300 font-semibold">{telemetry.selectedBone.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Hitbox Mult</span>
                        <span>
                          {telemetry.selectedBone.damageMultiplier.toFixed(2)}× ({telemetry.selectedBone.zone})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Mass / Cone</span>
                        <span>
                          {telemetry.selectedBone.massKg}kg · ±{telemetry.selectedBone.swingLimitDeg}°
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Bone Shape Override
                      </label>
                      <select
                        aria-label="Bone collider shape override"
                        value={ov.shape ?? ''}
                        onChange={(e) =>
                          patchBoneOverride(slotId, {
                            shape: (e.target.value || undefined) as ColliderShape | undefined,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded bg-[#0d111a] border border-[#242f47] text-xs text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
                      >
                        <option value="">Use Global ({config.colliderShape})</option>
                        <option value="box">Box (OBB)</option>
                        <option value="capsule">Capsule</option>
                        <option value="sphere">Sphere / Ellipsoid</option>
                        <option value="cylinder">Cylinder</option>
                        <option value="hull">Convex Hull (Mesh Fit)</option>
                        <option value="mesh">Model Clone (Exact Mesh)</option>
                      </select>
                    </div>

                    <div>
                      <p className="text-[11px] text-slate-400 mb-1">Volume Offset (m)</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { axis: 'X', val: ov.offsetX, key: 'offsetX' },
                            { axis: 'Y', val: ov.offsetY, key: 'offsetY' },
                            { axis: 'Z', val: ov.offsetZ, key: 'offsetZ' },
                          ] as const
                        ).map((item) => (
                          <label
                            key={item.axis}
                            className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#0d111a] border border-[#242f47]"
                          >
                            <span className="text-[10px] font-bold text-slate-400">{item.axis}</span>
                            <input
                              type="number"
                              step={0.01}
                              min={-0.5}
                              max={0.5}
                              value={item.val}
                              onChange={(e) =>
                                patchBoneOverride(slotId, {
                                  [item.key]: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-full bg-transparent text-[11px] font-mono-tabular text-white focus:outline-none"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] text-slate-400 mb-1">Box Size Scale</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { axis: 'W', val: ov.scaleX, key: 'scaleX' },
                            { axis: 'H', val: ov.scaleY, key: 'scaleY' },
                            { axis: 'D', val: ov.scaleZ, key: 'scaleZ' },
                          ] as const
                        ).map((item) => (
                          <label
                            key={item.axis}
                            className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#0d111a] border border-[#242f47]"
                          >
                            <span className="text-[10px] font-bold text-slate-400">{item.axis}</span>
                            <input
                              type="number"
                              step={0.05}
                              min={0.3}
                              max={2.5}
                              value={item.val}
                              onChange={(e) =>
                                patchBoneOverride(slotId, {
                                  [item.key]: Math.max(0.2, parseFloat(e.target.value) || 1),
                                })
                              }
                              className="w-full bg-transparent text-[11px] font-mono-tabular text-white focus:outline-none"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <p className="text-xs text-slate-400">
                Click any collision box in the viewport to fine-tune its size and position.
              </p>
            )}
          </div>
        </>
      )}

      {/* 3. EQUIPMENT ANIMATOR INSPECTOR (Target Bone Picker + Surface Auto-Fit + Position X/Y/Z, Scale, Static/Sway/Bounce!) */}
      {config.activeTool === 'equipment-animator' && (
        <>
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold text-amber-400">Target Rig Bone</h2>
              <button
                type="button"
                onClick={() => {
                  const off = commandsRef.current?.autoFitEquipmentToBone();
                  if (off) {
                    onPatchConfig({
                      weaponOffsetX: off.x,
                      weaponOffsetY: off.y,
                      weaponOffsetZ: off.z,
                    });
                  }
                }}
                className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-[10px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Crosshair className="w-2.5 h-2.5" />
                Fit to Surface
              </button>
            </div>

            <select
              aria-label="Equipment target rig bone"
              value={config.weaponAttachBone}
              onChange={(e) => {
                onPatchConfig({ weaponAttachBone: e.target.value });
              }}
              className="w-full mb-3 px-2.5 py-2 rounded bg-[#0d111a] border border-[#242f47] text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              <optgroup label="Humanoid Rig Sockets">
                <option value="r_hand">Right Hand (Primary)</option>
                <option value="l_hand">Left Hand</option>
                <option value="back">Back / Spine Holster</option>
                <option value="chest">Chest / Torso</option>
                <option value="head">Head / Helmet Crest</option>
                <option value="pelvis">Pelvis / Belt Mount</option>
              </optgroup>
              {telemetry.customCharacterName &&
                telemetry.rigFit &&
                telemetry.rigFit.allBoneNames.length > 0 && (
                  <optgroup label={`Imported Rig (${telemetry.rigFit.allBoneNames.length} Bones)`}>
                    {telemetry.rigFit.allBoneNames.map((bn) => (
                      <option key={bn} value={bn}>
                        {bn}
                      </option>
                    ))}
                  </optgroup>
                )}
            </select>

            <p className="text-[11px] text-slate-400 mb-1.5">Socket Position Offset (m)</p>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {(
                [
                  { axis: 'X', val: config.weaponOffsetX, key: 'weaponOffsetX' },
                  { axis: 'Y', val: config.weaponOffsetY, key: 'weaponOffsetY' },
                  { axis: 'Z', val: config.weaponOffsetZ, key: 'weaponOffsetZ' },
                ] as const
              ).map((item) => (
                <label
                  key={item.axis}
                  className="flex items-center gap-1 px-2 py-1.5 rounded bg-[#0d111a] border border-[#242f47]"
                >
                  <span className="text-[11px] font-bold text-slate-400">{item.axis}</span>
                  <input
                    type="number"
                    step={0.02}
                    min={-0.6}
                    max={0.6}
                    value={item.val}
                    onChange={(e) =>
                      onPatchConfig({ [item.key]: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-transparent text-xs font-mono-tabular text-white focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <InspectorSlider
              label="Equipment Scale"
              value={config.equipmentScale}
              min={0.6}
              max={1.5}
              step={0.04}
              display={`${config.equipmentScale.toFixed(2)}×`}
              onChange={(v) => onPatchConfig({ equipmentScale: v })}
            />
          </div>

          <div className="pt-3 border-t border-[#1e2638]">
            <h3 className="text-xs font-semibold text-slate-200 mb-2">Movement Behaviour</h3>
            <div className="grid grid-cols-3 gap-1.5 mb-3">
              {(['static', 'sway', 'bounce'] as EquipmentBehaviour[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onPatchConfig({ equipmentBehaviour: mode })}
                  className={`py-2.5 px-2 rounded-md border text-xs font-semibold capitalize cursor-pointer transition-colors ${
                    config.equipmentBehaviour === mode
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#161d2c] border-[#242f47] text-slate-300 hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <InspectorSlider
              label="Movement Strength"
              value={config.equipmentStrength}
              min={0}
              max={1.5}
              step={0.05}
              display={`${Math.round(config.equipmentStrength * 100)}%`}
              onChange={(v) => onPatchConfig({ equipmentStrength: v })}
            />
          </div>

          <div className="pt-3 border-t border-[#1e2638] space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Collision Overlays</h3>
            <ToggleRow
              label="Swept Trail Ribbon"
              checked={config.showSweepTrail}
              onToggle={() => onPatchConfig({ showSweepTrail: !config.showSweepTrail })}
            />
            <ToggleRow
              label="Weapon & Shield Colliders"
              checked={config.showEquipmentColliders}
              onToggle={() =>
                onPatchConfig({ showEquipmentColliders: !config.showEquipmentColliders })
              }
            />
          </div>
        </>
      )}

      {/* 4. GLB OPTIMISER INSPECTOR */}
      {config.activeTool === 'glb-optimiser' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2.5">
              Collider Simplification
            </h2>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {(
                [
                  { id: 'convex-hull', label: 'Convex Hull' },
                  { id: 'compound-boxes', label: 'Compound Boxes' },
                  { id: 'capsule', label: 'Capsule' },
                  { id: 'aabb', label: 'Single AABB' },
                ] as { id: SimplificationMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPatchConfig({ simplificationMode: m.id })}
                  className={`py-2 px-2 rounded border text-xs font-medium cursor-pointer ${
                    config.simplificationMode === m.id
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#161d2c] border-[#242f47] text-slate-300 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {config.simplificationMode === 'convex-hull' && (
                <InspectorSlider
                  label="Hull Vertex Budget"
                  value={config.hullVertexBudget}
                  min={12}
                  max={64}
                  step={4}
                  display={`${config.hullVertexBudget} v`}
                  onChange={(v) => onPatchConfig({ hullVertexBudget: v })}
                />
              )}
              {config.simplificationMode === 'compound-boxes' && (
                <InspectorSlider
                  label="Compound Box Count"
                  value={config.compoundBoxCount}
                  min={2}
                  max={12}
                  step={1}
                  display={`${config.compoundBoxCount} boxes`}
                  onChange={(v) => onPatchConfig({ compoundBoxCount: v })}
                />
              )}
              <InspectorSlider
                label="Side-by-Side Split"
                value={config.explodePreviewOffset}
                min={0}
                max={2.0}
                step={0.05}
                display={`${config.explodePreviewOffset.toFixed(2)} m`}
                onChange={(v) => onPatchConfig({ explodePreviewOffset: v })}
              />
            </div>
          </div>
        </>
      )}

      {/* 5. GLB INSPECTOR DIAGNOSTICS */}
      {config.activeTool === 'glb-inspector' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2">Material Density</h2>
            <div className="grid grid-cols-2 gap-1.5 mb-3">
              {(['steel', 'oak', 'limestone', 'polymer'] as MaterialDensityPreset[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onPatchConfig({ densityPreset: d })}
                  className={`py-1.5 px-2 rounded border text-xs font-medium cursor-pointer ${
                    config.densityPreset === d
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-[#161d2c] border-[#242f47] text-slate-300'
                  }`}
                >
                  {MATERIAL_DENSITIES[d].label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <ToggleRow
                label="Center of Mass Gizmo"
                checked={config.showComGizmo}
                onToggle={() => onPatchConfig({ showComGizmo: !config.showComGizmo })}
              />
              <ToggleRow
                label="Highlight Open Edges"
                checked={config.showOpenEdges}
                onToggle={() => onPatchConfig({ showOpenEdges: !config.showOpenEdges })}
              />
              <ToggleRow
                label="Tight Bounds Box"
                checked={config.showBoundsBox}
                onToggle={() => onPatchConfig({ showBoundsBox: !config.showBoundsBox })}
              />
            </div>
          </div>

          {telemetry.diagnostics && (
            <div className="pt-3 border-t border-[#1e2638] space-y-2">
              <h3 className="text-xs font-semibold text-slate-200">Physics Readiness Audit</h3>
              {telemetry.diagnostics.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-2 rounded bg-[#161d2c] border border-[#242f47] text-[11px]"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                    {chk.status === 'pass' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    {chk.status === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    {chk.status === 'fail' && <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                    <span>{chk.label}</span>
                  </div>
                  <p className="text-slate-400 mt-0.5 leading-snug">{chk.detail}</p>
                </div>
              ))}
              <div className="p-2 rounded bg-[#0d111a] border border-[#222c42] text-[11px] font-mono-tabular text-slate-300 space-y-0.5">
                <div>
                  CoM: ({telemetry.diagnostics.centerOfMass.map((v) => v.toFixed(2)).join(', ')}) m
                </div>
                <div>
                  Ixx {telemetry.diagnostics.inertiaDiagonal[0].toFixed(2)} · Iyy{' '}
                  {telemetry.diagnostics.inertiaDiagonal[1].toFixed(2)} · Izz{' '}
                  {telemetry.diagnostics.inertiaDiagonal[2].toFixed(2)}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* 6. ANIMATION OPTIMISER (SPRING BONES) */}
      {config.activeTool === 'animation-optimiser' && (
        <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0f131d] border border-[#1e2638]" role="group" aria-label="Kind of secondary motion">
          {(
            [
              ['springs', 'Spring bones'],
              ['straps', 'Secondary Motion'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={config.secondaryMode === id}
              onClick={() =>
                onPatchConfig({
                  secondaryMode: id,
                  ...(id === 'straps' && config.secondaryAnim === 'wind' ? { secondaryAnim: 'run' as const } : {}),
                })
              }
              className={`py-1.5 px-1 rounded text-[11px] font-semibold cursor-pointer ${
                config.secondaryMode === id ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {config.activeTool === 'animation-optimiser' && config.secondaryMode === 'straps' && (
        <SecondaryMotionPanel commandsRef={commandsRef} />
      )}
      {config.activeTool === 'animation-optimiser' && config.secondaryMode === 'springs' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2.5">
              Spring-Bone Parameters
            </h2>
            <div className="space-y-3">
              <InspectorSlider
                label="Spring Stiffness"
                value={config.springStiffness}
                min={1}
                max={18}
                step={0.5}
                display={config.springStiffness.toFixed(1)}
                onChange={(v) => onPatchConfig({ springStiffness: v })}
              />
              <InspectorSlider
                label="Chain Damping"
                value={config.springDamping}
                min={0.5}
                max={9}
                step={0.5}
                display={config.springDamping.toFixed(1)}
                onChange={(v) => onPatchConfig({ springDamping: v })}
              />
              <InspectorSlider
                label="Wind Turbulence"
                value={config.springWind}
                min={0}
                max={3}
                step={0.2}
                display={`${config.springWind.toFixed(1)}×`}
                onChange={(v) => onPatchConfig({ springWind: v })}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#1e2638] space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Collision &amp; Rig Display</h3>
            <ToggleRow
              label="Robot Body Colliders"
              checked={config.springBodyCollision}
              onToggle={() =>
                onPatchConfig({ springBodyCollision: !config.springBodyCollision })
              }
            />
            <ToggleRow
              label="Spring Bone Skeleton"
              checked={config.showSpringRig}
              onToggle={() => onPatchConfig({ showSpringRig: !config.showSpringRig })}
            />
          </div>
        </>
      )}

      {/* 7. RETOPOLOGY INSPECTOR */}
      {config.activeTool === 'retopology' && (
        <>
          <div>
            <h2 className="text-xs font-semibold text-amber-400 mb-2.5">
              Collision Retopology
            </h2>
            <div className="space-y-3">
              <InspectorSlider
                label="Target Triangle Budget"
                value={config.retopoTargetTris}
                min={32}
                max={480}
                step={16}
                display={`${config.retopoTargetTris} tris`}
                onChange={(v) => onPatchConfig({ retopoTargetTris: v })}
              />
              <InspectorSlider
                label="Skin Offset Inflation"
                value={config.retopoSkinOffset}
                min={0}
                max={0.05}
                step={0.005}
                display={`${Math.round(config.retopoSkinOffset * 1000)} mm`}
                onChange={(v) => onPatchConfig({ retopoSkinOffset: v })}
              />
              <InspectorSlider
                label="Split Preview Offset"
                value={config.retopoSplitOffset}
                min={0}
                max={2.0}
                step={0.05}
                display={`${config.retopoSplitOffset.toFixed(2)} m`}
                onChange={(v) => onPatchConfig({ retopoSplitOffset: v })}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#1e2638] space-y-2.5">
            <ToggleRow
              label="Enforce Convex Hull"
              checked={config.retopoEnforceConvex}
              onToggle={() =>
                onPatchConfig({ retopoEnforceConvex: !config.retopoEnforceConvex })
              }
            />
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Engine Naming Convention
              </label>
              <select
                value={config.engineExportFormat}
                onChange={(e) =>
                  onPatchConfig({ engineExportFormat: e.target.value as EngineExportFormat })
                }
                className="w-full px-2.5 py-2 text-xs bg-[#161d2c] border border-[#242f47] rounded text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="unreal-ucx">Unreal Engine (UCX_)</option>
                <option value="unity-collider">Unity (COL_)</option>
                <option value="godot-colonly">Godot (-colonly)</option>
                <option value="gltf-khr">glTF KHR_physics_rigid_bodies</option>
              </select>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
