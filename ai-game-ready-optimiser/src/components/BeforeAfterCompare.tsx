import { useCallback, useState } from 'react';
import type * as THREE from 'three';
import { formatBytes, formatCompactNumber } from '../shared/config/presets';
import type { ViewportPalette } from '../shared/theme';
import { Viewport3D, type CameraPose } from './Viewport3D';

interface BeforeAfterCompareProps {
  beforeScene: THREE.Group;
  afterScene: THREE.Group;
  beforeAnimations: THREE.AnimationClip[];
  afterAnimations: THREE.AnimationClip[];
  beforeBytes: number;
  afterBytes: number;
  beforeTris: number;
  afterTris: number;
  viewportPalette: ViewportPalette;
  viewMode: 'textured' | 'wireframe';
  playAnimation: boolean;
}

export function BeforeAfterCompare({
  beforeScene,
  afterScene,
  beforeAnimations,
  afterAnimations,
  beforeBytes,
  afterBytes,
  beforeTris,
  afterTris,
  viewportPalette,
  viewMode,
  playAnimation,
}: BeforeAfterCompareProps) {
  const [sharedPose, setSharedPose] = useState<CameraPose | null>(null);

  const handleCameraMove = useCallback((pose: CameraPose) => {
    setSharedPose(pose);
  }, []);

  return (
    <div className="agro-compare">
        <div className="agro-compare__side">
          <Viewport3D
            modelScene={beforeScene}
            animations={beforeAnimations}
            viewMode={viewMode}
            playAnimation={playAnimation}
            heightClass="h-full"
            backgroundHex={viewportPalette.bg}
            gridPrimary={viewportPalette.gridPrimary}
            gridSecondary={viewportPalette.gridSecondary}
            syncedCameraPose={sharedPose}
            onCameraMove={handleCameraMove}
            ariaLabel="Original model before optimisation"
          />
          <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-medium text-[var(--ab-ink-2)]">
            <span className="bg-[var(--ab-overlay)] px-2 py-0.5 rounded border border-[var(--ab-border)] tabular-nums">
              Before · {formatBytes(beforeBytes)} · {formatCompactNumber(beforeTris)} tris
            </span>
          </div>
        </div>

        <div className="agro-compare__side agro-compare__side--after">
          <Viewport3D
            modelScene={afterScene}
            animations={afterAnimations}
            viewMode={viewMode}
            playAnimation={playAnimation}
            heightClass="h-full"
            backgroundHex={viewportPalette.bg}
            gridPrimary={viewportPalette.gridPrimary}
            gridSecondary={viewportPalette.gridSecondary}
            syncedCameraPose={sharedPose}
            onCameraMove={handleCameraMove}
            ariaLabel="Optimised model after optimisation"
          />
          <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-medium text-[var(--ab-ink)]">
            <span className="bg-[var(--ab-overlay)] px-2 py-0.5 rounded border border-[var(--ab-accent-border)] tabular-nums">
              After · {formatBytes(afterBytes)} · synced camera
            </span>
          </div>
        </div>
    </div>
  );
}
