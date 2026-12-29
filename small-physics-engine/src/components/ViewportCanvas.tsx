import { useEffect, useRef, useState } from 'react';
import { ImportTargetRole, LiveTelemetry, ViewportCommands, WorkbenchConfig } from '../types/workbench';
import { PhysicsWorkbenchEngine } from '../three/PhysicsWorkbenchEngine';

interface ViewportCanvasProps {
  config: WorkbenchConfig;
  onTelemetry: (t: LiveTelemetry) => void;
  onBoneSelected: (boneId: string | null) => void;
  commandsRef: React.MutableRefObject<ViewportCommands | null>;
}

export function ViewportCanvas({
  config,
  onTelemetry,
  onBoneSelected,
  commandsRef,
}: ViewportCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PhysicsWorkbenchEngine | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  const onBoneSelectedRef = useRef(onBoneSelected);
  const [contextLost, setContextLost] = useState(false);

  onTelemetryRef.current = onTelemetry;
  onBoneSelectedRef.current = onBoneSelected;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new PhysicsWorkbenchEngine(
      el,
      config,
      (t) => onTelemetryRef.current(t),
      (boneId) => onBoneSelectedRef.current(boneId),
      (lost) => setContextLost(lost)
    );
    engineRef.current = engine;

    let cancelled = false;
    let userLoaded = false;

    commandsRef.current = {
      triggerRagdoll: () => engine.triggerRagdoll(),
      applyRagdollImpulse: () => engine.applyRagdollImpulse(),
      resetRagdoll: () => engine.resetRagdoll(),
      spawnArrangerProp: (kind) => engine.spawnArrangerProp(kind),
      spawnCustomGlbProp: () => engine.spawnCustomGlbProp(),
      fireTestSphere: () => engine.fireTestSphere(),
      resetArrangerStack: (preset) => engine.setupArrangerStack(preset),
      shakeArrangerTable: () => engine.shakeArrangerTable(),
      clearArrangerStage: () => engine.clearArrangerStage(),
      stepPhysicsOnce: () => engine.stepPhysicsOnce(),
      bakeSpringBones: () => engine.bakeSecondary(),
      openSecondaryMotion: () => engine.openSecondaryMotion(),
      loadGlbFile: (file, targetRole?: ImportTargetRole) => {
        userLoaded = true;
        return engine.loadGlbFile(file, targetRole);
      },
      playCharacterAnimClip: (index) => engine.playCharacterAnimClip(index),
      remapCharacterBone: (slotId, boneName) => engine.remapCharacterBone(slotId, boneName),
      refitMeshToRig: () => engine.refitMeshToRig(),
      autoMapAllElements: () => engine.autoMapAllElements(),
      autoFitEquipmentToBone: () => engine.autoFitEquipmentToBone(),
      clearCustomCharacter: () => {
        userLoaded = true;
        engine.clearCustomCharacter();
      },
      clearCustomGlb: () => engine.clearCustomGlb(),
      exportActiveGlb: () => engine.exportActiveGlb(),
      exportPhysicsJson: () => engine.exportPhysicsJson(),
      setCameraPreset: (preset) => engine.setCameraPreset(preset),
    };

    // Load our BenchBot robot as the initial model on startup
    (async () => {
      const urls = ['/tools/character-equipment-animator/sample-benchbot.glb', '/vault/models/opt/benchbot.glb?v=20261229', '/vault/models/benchbot.glb'];
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          if (cancelled || userLoaded) return;
          const file = new File([buf], 'BenchBot.glb', { type: 'model/gltf-binary' });
          await engine.loadGlbFile(file, 'character');
          return;
        } catch {
          /* fall back to next URL or procedural robot */
        }
      }
    })();

    return () => {
      cancelled = true;
      commandsRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
    // Mount renderer once; updates sync via updateConfig
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b0e15]/95 text-[#e6edf3] z-20">
          <div className="max-w-sm text-center p-6 rounded-lg border border-white/10 bg-[#121722]">
            <p className="text-base font-semibold">WebGL Context Suspended</p>
            <p className="mt-2 text-sm text-slate-400">
              Graphics context was interrupted. Waiting for automatic recovery.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
