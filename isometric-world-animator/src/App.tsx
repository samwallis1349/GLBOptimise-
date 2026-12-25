import { measureImageAngle } from '../../src/shared/image/mapAngle.js';
import { MapAngleState, UNKNOWN_MAP_ANGLE, toMapAngleState } from './components/MapAnglePill';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BakeModal } from './components/BakeModal';
import { LeftEffectLibrary, LeftPanelTab } from './components/LeftEffectLibrary';
import { EdgeFlashEffect, MapViewport, PATCH_KIND_META } from './components/MapViewport';
import { RightInspector, RightPanelTab } from './components/RightInspector';
import { SampleMapsModal } from './components/SampleMapsModal';
import { TimelineDock } from './components/TimelineDock';
import { TopBar } from './components/TopBar';
import {
  createInitialEffectsState,
  DEFAULT_MASK_LAYERS,
  EFFECTS_BY_ID,
  MASK_COLORS,
} from './data/effectsCatalog';
import { WORLD_PRESETS } from './data/presets';
import { SAMPLE_MAPS } from './data/sampleMaps';
import { createDemoWalkingSprite, decodeAnimatedGifFile } from './engine/gifSpriteDecoder';
import { detectIsometricAngle, evaluateIsoAngleMatch } from './engine/isoAngleDetector';
import { runLocalMapSegmentation } from './engine/localMapAnalyzer';
import {
  createPixelSampler,
  extractPointHotspots,
  PixelSampler,
  smartFloodFillRegion,
} from './engine/smartSelection';
import { RenderSnapshotState, WorldRenderer } from './engine/WorldRenderer';
import {
  BrushSettings,
  DayNightSettings,
  DetectedRegion,
  EffectId,
  EffectInstance,
  EffectPatch,
  HoverTargetInfo,
  IsometricObject,
  MapAnalysisResult,
  MaskLayer,
  PatchKind,
  PreviewQuality,
  SampleMapInfo,
  TimeOfDayStage,
  TimelineState,
  ViewportMode,
  ViewportTool,
} from './types/animator';

const DEFAULT_DAY_NIGHT: DayNightSettings = {
  stage: 'day',
  timeOfDay: 14.5,
  autoCycle: false,
  transitionDuration: 12,
  globalLightingStrength: 0.85,
  skyTransition: true,
  windowLightsAutoOn: true,
  streetLampsAutoOn: true,
  starsAtNight: true,
  moonAndClouds: true,
  atmosphericFog: 0.12,
  nightRelight: true,
  lightBloom: 0.65,
  pairedGlowIntensity: 1.0,
  brightness: 0,
  contrast: 0,
};

const DEFAULT_TIMELINE: TimelineState = {
  playing: true,
  currentTime: 0,
  duration: 8,
  fps: 24,
  seamlessLoop: true,
  loopCrossfade: 0.25,
  syncAllEffects: true,
  lightScheduleSeed: 1,
};

const STAGE_HOURS: Record<TimeOfDayStage, number> = {
  morning: 7.2,
  day: 13.8,
  sunset: 18.6,
  night: 23.2,
};

const DEFAULT_RADIUS_BY_KIND: Record<PatchKind, number> = {
  fire: 0.045,
  torch: 0.052,
  lantern: 0.052,
  window: 0.042,
  magic: 0.056,
  smoke: 0.068,
  steam: 0.064,
  water: 0.088,
  waterfall: 0.062,
  wind: 0.095,
};

type UndoEntry =
  | { type: 'mask'; maskId: string; label: string }
  | { type: 'patch-add'; patchId: string; label: string };

function imageToCompactBase64(img: HTMLImageElement): string {
  const maxDim = 768;
  const srcW = img.naturalWidth || img.width || 768;
  const srcH = img.naturalHeight || img.height || 432;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(64, Math.round(srcW * scale));
  const h = Math.max(64, Math.round(srcH * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.82);
}

function mergeDistinctPatches(existing: EffectPatch[], incoming: EffectPatch[]): EffectPatch[] {
  const merged = [...existing];
  for (const cand of incoming) {
    const duplicate = merged.some(
      (p) => Math.hypot(p.u - cand.u, p.v - cand.v) < 0.056
    );
    if (!duplicate) {
      merged.push(cand);
    }
  }
  return merged;
}

export default function App() {
  const worldRendererRef = useRef<WorldRenderer | null>(null);
  const pixelSamplerRef = useRef<PixelSampler | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectFileInputRef = useRef<HTMLInputElement | null>(null);
  const litMapFileInputRef = useRef<HTMLInputElement | null>(null);
  const currentTimeRef = useRef<number>(0);

  const [leftTab, setLeftTab] = useState<LeftPanelTab>('effects');
  const [rightTab, setRightTab] = useState<RightPanelTab>('effect');
  const [viewportMode, setViewportMode] = useState<ViewportMode>('edit');
  const [pairedLitMapName, setPairedLitMapName] = useState<string | null>(null);

  const [effects, setEffects] = useState<Record<EffectId, EffectInstance>>(() =>
    createInitialEffectsState()
  );
  const [selectedEffectId, setSelectedEffectId] = useState<EffectId>('water-animation');
  const [masks, setMasks] = useState<MaskLayer[]>(() =>
    DEFAULT_MASK_LAYERS.map((m) => ({ ...m }))
  );
  const [activeMaskId, setActiveMaskId] = useState<string>('mask-water');

  const [patches, setPatches] = useState<EffectPatch[]>([]);
  const [selectedPatchId, setSelectedPatchId] = useState<string | null>(null);
  const [patchBrushKind, setPatchBrushKind] = useState<PatchKind>('fire');
  const [showPatchPins, setShowPatchPins] = useState(true);
  const [edgeFlash, setEdgeFlash] = useState<EdgeFlashEffect | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);

  // Camera angle of the map: measured on load, or set by hand from the viewport pill / Objects tab
  const [mapAngle, setMapAngle] = useState<MapAngleState>(UNKNOWN_MAP_ANGLE);
  const mapIsoAngle = mapAngle.degrees ?? 30;
  const setMapIsoAngle = useCallback(
    (deg: number) => setMapAngle((prev) => ({ ...prev, degrees: Math.round(deg * 10) / 10, source: 'manual' })),
    []
  );
  const [objects, setObjects] = useState<IsometricObject[]>([]);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [drawingPathObjectId, setDrawingPathObjectId] = useState<string | null>(null);

  const [dayNight, setDayNight] = useState<DayNightSettings>(DEFAULT_DAY_NIGHT);
  const [timeline, setTimeline] = useState<TimelineState>(DEFAULT_TIMELINE);

  // Default to Smart Click so users can immediately click water, trees, or torches!
  const [tool, setTool] = useState<ViewportTool>('smart');
  const [brush, setBrush] = useState<BrushSettings>({
    size: 28,
    softness: 0.45,
    strength: 0.9,
  });

  const [compareMode, setCompareMode] = useState<0 | 1 | 2>(0);
  const [splitX, setSplitX] = useState(0.5);
  const [showGrid, setShowGrid] = useState(false);
  const [showEffectOverlay, setShowEffectOverlay] = useState(false);
  const [quality, setQuality] = useState<PreviewQuality>('high');

  const [mapUrl, setMapUrl] = useState<string>(SAMPLE_MAPS[0].url);
  const [mapName, setMapName] = useState<string>(SAMPLE_MAPS[0].name);
  const [mapDimensions, setMapDimensions] = useState({ width: 1408, height: 768 });
  const [activePresetId, setActivePresetId] = useState<string | null>(SAMPLE_MAPS[0].defaultPresetId);

  const [detectedRegions, setDetectedRegions] = useState<DetectedRegion[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisBanner, setAnalysisBanner] = useState<string | null>(null);

  const [bakeOpen, setBakeOpen] = useState(false);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [maskRevision, setMaskRevision] = useState(0);

  // Keep latest reactive state accessible inside the WebGL loop without recreating renderer
  const snapshotRef = useRef<RenderSnapshotState>({
    effects,
    masks,
    patches,
    objects,
    mapIsoAngle,
    dayNight,
    timeline,
    compareMode,
    splitX,
    quality,
  });

  useEffect(() => {
    snapshotRef.current = {
      effects,
      masks,
      patches,
      objects,
      mapIsoAngle,
      dayNight,
      timeline,
      compareMode,
      splitX,
      quality,
    };
  }, [effects, masks, patches, objects, mapIsoAngle, dayNight, timeline, compareMode, splitX, quality, maskRevision]);

  const markMasksDirty = useCallback(() => {
    worldRendererRef.current?.maskManager.markDirty();
    setMaskRevision((r) => r + 1);
  }, []);

  const enableEffectForPatchKind = useCallback(
    (kind: PatchKind, sampledColor?: string) => {
      const mapping: Record<
        PatchKind,
        { primary: EffectId; alsoEnable?: EffectId[]; maskId: string }
      > = {
        fire: { primary: 'fire', alsoEnable: ['torches'], maskId: 'mask-fire' },
        torch: { primary: 'torches', alsoEnable: ['fire'], maskId: 'mask-torches' },
        lantern: { primary: 'lanterns', maskId: 'mask-lanterns' },
        window: { primary: 'window-lights', maskId: 'mask-windows' },
        magic: { primary: 'magical-glow', maskId: 'mask-magic' },
        smoke: { primary: 'smoke', maskId: 'mask-smoke' },
        steam: { primary: 'steam', maskId: 'mask-steam' },
        water: { primary: 'water-animation', maskId: 'mask-water' },
        waterfall: { primary: 'waterfalls', maskId: 'mask-waterfall' },
        wind: { primary: 'trees-foliage', alsoEnable: ['wind'], maskId: 'mask-foliage' },
      };

      const target = mapping[kind];
      if (!target) return;

      setEffects((prev) => {
        const next = { ...prev };
        const enableIds = [target.primary, ...(target.alsoEnable || [])];
        for (const effId of enableIds) {
          const existing = next[effId];
          if (!existing) continue;
          const nextParams = { ...existing.params };
          if (
            sampledColor &&
            (effId === 'magical-glow' || effId === 'lanterns' || effId === 'torches')
          ) {
            if ('color' in nextParams) {
              nextParams.color = sampledColor;
            }
          }
          next[effId] = {
            ...existing,
            enabled: true,
            params: nextParams,
          };
        }
        return next;
      });

      setSelectedEffectId(target.primary);
      setActiveMaskId(target.maskId);
      setRightTab('effect');
      setTimeline((t) => (t.playing ? t : { ...t, playing: true }));
      setActivePresetId(null);
    },
    []
  );

  const applyPresetById = useCallback((presetId: string) => {
    const preset = WORLD_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    setEffects((prev) => {
      const next = createInitialEffectsState();
      for (const id of Object.keys(next) as EffectId[]) {
        if (prev[id]) {
          next[id].maskId = prev[id].maskId;
        }
        const override = preset.effects[id];
        if (override) {
          next[id].enabled = override.enabled;
          if (override.depthLayer) next[id].depthLayer = override.depthLayer;
          if (override.params) {
            next[id].params = { ...next[id].params, ...override.params };
          }
        }
      }
      return next;
    });

    if (preset.dayNight) {
      setDayNight((prev) => ({ ...prev, ...preset.dayNight }));
    }
    setActivePresetId(preset.id);
  }, []);

  // Load any image URL into the WebGL renderer + build pixel sampler + extract initial light hotspots
  const loadMapFromUrl = useCallback(
    (url: string, name: string, presetIdToApply?: string) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadedImageRef.current = img;
        const sampler = createPixelSampler(img, 384);
        pixelSamplerRef.current = sampler;

        const wr = worldRendererRef.current;
        const w = img.naturalWidth || img.width || 1280;
        const h = img.naturalHeight || img.height || 720;
        setMapDimensions({ width: w, height: h });
        setMapName(name);
        setMapUrl(url);
        setPairedLitMapName(null);
        setSelectedPatchId(null);
        setSelectedObjectId(null);
        setUndoStack([]);
        setEdgeFlash(null);

        // Measure the map's camera angle here in the browser (left unknown, not guessed, when there are no clear lines)
        setMapAngle(toMapAngleState(measureImageAngle(img)));

        if (wr) {
          wr.setBaseImage(img);
          const localRes = runLocalMapSegmentation(img, wr.maskManager);
          const initialHotspots = extractPointHotspots(sampler);
          setDetectedRegions(localRes.regions);
          setPatches(initialHotspots);
          setMasks((prev) =>
            prev.map((m) => ({
              ...m,
              aiGenerated: true,
            }))
          );
          wr.maskManager.markDirty();
          setMaskRevision((r) => r + 1);
          const targetPreset = presetIdToApply || localRes.recommendedPreset;
          applyPresetById(targetPreset);
        }
      };
      img.src = url;
    },
    [applyPresetById]
  );

  // Initialize Three.js WorldRenderer once and run software-WebGL-safe animation loop
  useEffect(() => {
    const wr = new WorldRenderer();
    worldRendererRef.current = wr;

    loadMapFromUrl(SAMPLE_MAPS[0].url, SAMPLE_MAPS[0].name, SAMPLE_MAPS[0].defaultPresetId);

    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let lastUiSync = lastNow;

    const scheduleSoftwareNext = (cb: () => void) => {
      const gl = wr.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastNow) / 1000);
      lastNow = now;

      const snap = snapshotRef.current;
      if (snap.timeline.playing) {
        currentTimeRef.current = (currentTimeRef.current + dt) % snap.timeline.duration;
        if (now - lastUiSync > 66) {
          lastUiSync = now;
          const tSnap = currentTimeRef.current;
          setTimeline((prev) =>
            prev.playing ? { ...prev, currentTime: tSnap } : prev
          );
        }
      }

      wr.applyStateAndRender(snap, currentTimeRef.current);

      if (wr.isSoftwareGl) {
        scheduleSoftwareNext(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      wr.dispose();
      worldRendererRef.current = null;
    };
  }, [loadMapFromUrl]);

  // Patch CRUD handlers
  const handleAddPatchAt = useCallback(
    (u: number, v: number, kind: PatchKind, color?: string) => {
      const meta = PATCH_KIND_META[kind];
      const id = `patch-${kind}-${Date.now()}-${Math.floor(Math.random() * 999)}`;
      const newPatch: EffectPatch = {
        id,
        kind,
        label: meta.label,
        u: Math.max(0.01, Math.min(0.99, u)),
        v: Math.max(0.01, Math.min(0.99, v)),
        radius: DEFAULT_RADIUS_BY_KIND[kind] ?? 0.055,
        softness: 0.68,
        color: color || meta.color,
        aiSuggested: false,
      };
      setPatches((prev) => [...prev, newPatch]);
      setSelectedPatchId(id);
      setShowPatchPins(true);
      setUndoStack((prev) => [...prev.slice(-15), { type: 'patch-add', patchId: id, label: meta.label }]);
      enableEffectForPatchKind(kind, color);
      markMasksDirty();
      setAnalysisBanner(`Added ${meta.label} patch — drag to move or switch type right on the map.`);
    },
    [enableEffectForPatchKind, markMasksDirty]
  );

  const handleUpdatePatch = useCallback(
    (id: string, patchUpdate: Partial<EffectPatch>) => {
      setPatches((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const next = { ...p, ...patchUpdate };
          if (patchUpdate.kind && !patchUpdate.label) {
            next.label = PATCH_KIND_META[patchUpdate.kind].label;
          }
          if (patchUpdate.kind && !patchUpdate.color) {
            next.color = PATCH_KIND_META[patchUpdate.kind].color;
          }
          return next;
        })
      );
      if (patchUpdate.kind) {
        enableEffectForPatchKind(patchUpdate.kind, patchUpdate.color);
      }
      markMasksDirty();
    },
    [enableEffectForPatchKind, markMasksDirty]
  );

  const handleDeletePatch = useCallback(
    (id: string) => {
      setPatches((prev) => prev.filter((p) => p.id !== id));
      setSelectedPatchId((prev) => (prev === id ? null : prev));
      markMasksDirty();
    },
    [markMasksDirty]
  );

  const handleClearAllPatches = useCallback(() => {
    setPatches([]);
    setSelectedPatchId(null);
    markMasksDirty();
  }, [markMasksDirty]);

  const handleUndoSmartAction = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      if (last.type === 'mask') {
        worldRendererRef.current?.maskManager.undoLastMaskEdit(last.maskId);
        setMaskRevision((r) => r + 1);
        setAnalysisBanner(`Undid ${last.label}.`);
      } else if (last.type === 'patch-add') {
        setPatches((curr) => curr.filter((p) => p.id !== last.patchId));
        setSelectedPatchId((curr) => (curr === last.patchId ? null : curr));
        worldRendererRef.current?.maskManager.markDirty();
        setMaskRevision((r) => r + 1);
        setAnalysisBanner(`Removed ${last.label} patch.`);
      }
      return prev.slice(0, -1);
    });
  }, []);

  // Smart Click: click water -> detect edges & animate, click tree -> canopy wind, click torch/light -> fire/glow patch
  const handleSmartClickAt = useCallback(
    (u: number, v: number, hoverInfo: HoverTargetInfo | null) => {
      const sampler = pixelSamplerRef.current;
      const wr = worldRendererRef.current;
      if (!sampler || !wr) return;

      const kind = hoverInfo?.detectedKind ?? 'ground';

      if (kind === 'water' || kind === 'waterfall') {
        const mode = kind === 'waterfall' ? 'waterfall' : 'water';
        const res = smartFloodFillRegion(sampler, u, v, mode);

        if (res.pixelCount >= 12) {
          const targetMaskId = mode === 'waterfall' ? 'mask-waterfall' : 'mask-water';
          wr.maskManager.saveUndoPoint(targetMaskId);
          // Tight 0.6px shoreline feather keeps cliffs, docks & banks razor-sharp!
          wr.maskManager.mergeAlphaArray(targetMaskId, res.alphaMask, res.width, res.height, 0.6);
          if (mode === 'water') {
            wr.maskManager.mergeAlphaArray('mask-river', res.alphaMask, res.width, res.height, 0.6);
          }

          setEdgeFlash({
            points: res.edgePoints,
            color: mode === 'waterfall' ? '#67E8F9' : '#38BDF8',
            createdAt: performance.now(),
          });
          setUndoStack((prev) => [
            ...prev.slice(-15),
            {
              type: 'mask',
              maskId: targetMaskId,
              label: mode === 'waterfall' ? 'waterfall edge detection' : 'water edge detection',
            },
          ]);
          enableEffectForPatchKind(mode);
          markMasksDirty();
          setAnalysisBanner(
            mode === 'waterfall'
              ? `Detected waterfall edges (${res.coveragePct.toFixed(1)}% of map) — Waterfall animation active.`
              : `Detected razor-sharp water mask (${res.coveragePct.toFixed(1)}% of map) — Rolling water & isometric shimmer active.`
          );
          return;
        }
        // Fallback: small water puddle -> drop a water patch
        handleAddPatchAt(u, v, mode);
        return;
      }

      if (kind === 'wind') {
        const res = smartFloodFillRegion(sampler, u, v, 'foliage');
        if (res.pixelCount >= 10) {
          wr.maskManager.saveUndoPoint('mask-foliage');
          wr.maskManager.mergeAlphaArray('mask-foliage', res.alphaMask, res.width, res.height, 2);
          setEdgeFlash({
            points: res.edgePoints,
            color: '#4ADE80',
            createdAt: performance.now(),
          });
          setUndoStack((prev) => [
            ...prev.slice(-15),
            { type: 'mask', maskId: 'mask-foliage', label: 'tree canopy wind detection' },
          ]);
          enableEffectForPatchKind('wind');
          markMasksDirty();
          setAnalysisBanner(
            `Detected tree canopy (${res.coveragePct.toFixed(1)}% of map) — Wind & foliage sway active.`
          );
          return;
        }
        handleAddPatchAt(u, v, 'wind');
        return;
      }

      if (kind === 'sky') {
        setEffects((prev) => ({
          ...prev,
          'sky-replacement': { ...prev['sky-replacement'], enabled: true },
          clouds: { ...prev.clouds, enabled: true },
        }));
        setSelectedEffectId('sky-replacement');
        setActiveMaskId('mask-sky');
        setRightTab('effect');
        setAnalysisBanner('Sky selected — animated Sky & Clouds enabled.');
        return;
      }

      // Clicking a torch, lantern, glowing crystal, window, chimney, or any point on ground/structure
      // drops an interactive draggable Effect Patch with the smartest effect immediately active!
      if (kind === 'torch' || kind === 'fire') {
        handleAddPatchAt(u, v, 'fire', '#F97316');
      } else if (kind === 'lantern') {
        handleAddPatchAt(u, v, 'fire', hoverInfo?.sampledHex || '#F59E0B');
      } else if (kind === 'magic') {
        handleAddPatchAt(u, v, 'magic', hoverInfo?.sampledHex || '#38BDF8');
      } else if (kind === 'window') {
        handleAddPatchAt(u, v, 'window', '#FBBF24');
      } else if (kind === 'smoke' || kind === 'steam') {
        handleAddPatchAt(u, v, kind);
      } else {
        // Ground or building click: drop the user's currently selected patch kind (default Fire)
        // and open the on-map quick switcher so they can pick Fire / Torch / Wind / Water / Smoke in 1 click!
        handleAddPatchAt(u, v, patchBrushKind);
      }
    },
    [enableEffectForPatchKind, handleAddPatchAt, markMasksDirty, patchBrushKind]
  );

  // Custom Isometric Object & Animated .GIF Walking Sprite CRUD
  const handleAddIsometricObjects = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).filter(
        (f) =>
          /^image\/(png|jpeg|jpg|webp|gif)$/i.test(f.type) ||
          /\.(png|jpe?g|webp|gif)$/i.test(f.name)
      );
      if (list.length === 0) return;

      list.forEach((file, idx) => {
        const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Iso Sprite';
        const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);

        if (isGif) {
          void (async () => {
            try {
              const decoded = await decodeAnimatedGifFile(file);
              const id = `iso-gif-${Date.now()}-${idx}-${Math.floor(Math.random() * 999)}`;
              const previewUrl = decoded.previewUrl || URL.createObjectURL(file);
              worldRendererRef.current?.registerAnimatedSprite(id, decoded, previewUrl);

              const offset = (idx % 4) * 0.04;
              const startU = Math.max(0.18, Math.min(0.68, 0.36 + offset));
              const startV = Math.max(0.24, Math.min(0.76, 0.6 + (idx % 3) * 0.03));
              const endU = Math.min(0.84, startU + 0.26);
              const endV = Math.max(0.2, startV - 0.1);

              const newObj: IsometricObject = {
                id,
                name: cleanName,
                url: previewUrl,
                naturalWidth: decoded.width,
                naturalHeight: decoded.height,
                u: startU,
                v: startV,
                scale: 0.13,
                pitchCorrection: 1,
                rotationDeg: 0,
                flipX: false,
                opacity: 1,
                depthLayer: 'mid',
                visible: true,
                removeSolidBg: !decoded.hasAlpha,
                hasAlpha: decoded.hasAlpha,
                detectedAngleDeg: mapIsoAngle,
                angleConfidence: 1,
                isAnimatedGif: decoded.frames.length > 1,
                frameCount: decoded.frames.length,
                frameRateScale: 1,
                motionMode: 'path',
                motionSpeed: 1,
                motionRadius: 0.12,
                pathPoints: [
                  { u: startU, v: startV },
                  { u: endU, v: endV },
                ],
                pathLoop: 'ping-pong',
                autoFlipDirection: true,
                facingLeftByDefault: false,
              };

              setObjects((prev) => [...prev, newObj]);
              setSelectedObjectId(id);
              setSelectedPatchId(null);
              setViewportMode('edit');
              setLeftTab('objects');
              setTimeline((t) => ({ ...t, playing: true }));
              setAnalysisBanner(
                `Added animated .GIF "${cleanName}" (${decoded.frames.length} walk frames) — click "Draw Path on Map" or choose Patrol / Circle / Bob in Objects.`
              );
            } catch (err) {
              console.warn('Animated GIF decode error:', err);
              setAnalysisBanner(
                `Could not decode "${cleanName}" as animated GIF. Try an uncompressed GIF or PNG sprite.`
              );
            }
          })();
          return;
        }

        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const id = `iso-obj-${Date.now()}-${idx}-${Math.floor(Math.random() * 999)}`;
          const angleRes = detectIsometricAngle(img, { isObject: true });
          const match = evaluateIsoAngleMatch(angleRes.angleDeg, mapIsoAngle);

          worldRendererRef.current?.registerObjectImage(id, img, objectUrl);

          const offset = (idx % 5) * 0.045;
          const newObj: IsometricObject = {
            id,
            name: cleanName,
            url: objectUrl,
            naturalWidth: img.naturalWidth || img.width || 256,
            naturalHeight: img.naturalHeight || img.height || 256,
            u: Math.min(0.82, 0.5 + offset),
            v: Math.min(0.82, 0.56 + (idx % 3) * 0.03),
            scale: 0.2,
            pitchCorrection: 1,
            rotationDeg: 0,
            flipX: false,
            opacity: 1,
            depthLayer: 'mid',
            visible: true,
            removeSolidBg: !angleRes.hasAlpha,
            hasAlpha: angleRes.hasAlpha,
            detectedAngleDeg: angleRes.angleDeg,
            angleConfidence: angleRes.confidence,
            motionMode: 'none',
            motionSpeed: 1,
            motionRadius: 0.12,
            pathPoints: [],
            pathLoop: 'ping-pong',
            autoFlipDirection: true,
          };

          setObjects((prev) => [...prev, newObj]);
          setSelectedObjectId(id);
          setSelectedPatchId(null);
          setViewportMode('edit');
          setLeftTab('objects');

          if (!match.withinTolerance) {
            setAnalysisBanner(
              `Added "${cleanName}" — angle warning: ~${angleRes.angleDeg.toFixed(1)}° vs ${mapIsoAngle.toFixed(1)}° map (Δ${match.deltaDeg.toFixed(1)}° > 5°). Use Fit ${mapIsoAngle.toFixed(0)}° to match.`
            );
          } else {
            setAnalysisBanner(
              `Added "${cleanName}" (~${angleRes.angleDeg.toFixed(1)}°, matches ${mapIsoAngle.toFixed(1)}° map within ±5°). Drag on map to place.`
            );
          }
        };
        img.src = objectUrl;
      });
    },
    [mapIsoAngle]
  );

  // 1-Click Demo 8-frame Animated Walking Sprite so users can test walk paths immediately
  const handleAddDemoWalker = useCallback(() => {
    const sprite = createDemoWalkingSprite();
    const id = `iso-walker-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    worldRendererRef.current?.registerAnimatedSprite(id, sprite, sprite.previewUrl);

    const newObj: IsometricObject = {
      id,
      name: 'Traveler Walker',
      url: sprite.previewUrl,
      naturalWidth: sprite.width,
      naturalHeight: sprite.height,
      u: 0.35,
      v: 0.62,
      scale: 0.1,
      pitchCorrection: 1,
      rotationDeg: 0,
      flipX: false,
      opacity: 1,
      depthLayer: 'mid',
      visible: true,
      removeSolidBg: false,
      hasAlpha: true,
      detectedAngleDeg: mapIsoAngle,
      angleConfidence: 1,
      isAnimatedGif: true,
      frameCount: sprite.frames.length,
      frameRateScale: 1,
      motionMode: 'path',
      motionSpeed: 1,
      motionRadius: 0.12,
      pathPoints: [
        { u: 0.34, v: 0.62 },
        { u: 0.5, v: 0.55 },
        { u: 0.66, v: 0.49 },
      ],
      pathLoop: 'ping-pong',
      autoFlipDirection: true,
      facingLeftByDefault: false,
    };

    setObjects((prev) => [...prev, newObj]);
    setSelectedObjectId(id);
    setSelectedPatchId(null);
    setViewportMode('edit');
    setLeftTab('objects');
    setTimeline((t) => ({ ...t, playing: true }));
    setAnalysisBanner(
      'Added 8-frame walking sprite on a custom path — drag waypoints 1–3, click "Draw Path on Map", or switch to Patrol / Circle / Bob.'
    );
  }, [mapIsoAngle]);

  const handleUpdateObject = useCallback(
    (id: string, patch: Partial<IsometricObject>) => {
      setObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    },
    []
  );

  const handleDeleteObject = useCallback((id: string) => {
    setObjects((prev) => prev.filter((o) => o.id !== id));
    setSelectedObjectId((prev) => (prev === id ? null : prev));
    setDrawingPathObjectId((prev) => (prev === id ? null : prev));
  }, []);

  // Keyboard shortcuts for workstation efficiency
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoSmartAction();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedObjectId) {
        e.preventDefault();
        handleDeleteObject(selectedObjectId);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPatchId) {
        e.preventDefault();
        handleDeletePatch(selectedPatchId);
        return;
      }

      if (e.key === 'Escape') {
        if (drawingPathObjectId) {
          setDrawingPathObjectId(null);
          return;
        }
        setSelectedPatchId(null);
        setSelectedObjectId(null);
        return;
      }

      if (e.key === 'k' || e.key === 'K') {
        setTimeline((t) => ({ ...t, playing: !t.playing }));
      } else if (e.key === 's' || e.key === 'S') {
        setTool('smart');
      } else if (e.key === 'p' || e.key === 'P') {
        setTool('patch');
      } else if (e.key === 'b' || e.key === 'B') {
        setTool('paint');
        setShowEffectOverlay(true);
      } else if (e.key === 'e' || e.key === 'E') {
        setTool('erase');
        setShowEffectOverlay(true);
      } else if (e.key === 'v' || e.key === 'V') {
        setTool('pan');
      } else if (e.key === '[') {
        setBrush((b) => ({ ...b, size: Math.max(6, b.size - 5) }));
      } else if (e.key === ']') {
        setBrush((b) => ({ ...b, size: Math.min(100, b.size + 5) }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    drawingPathObjectId,
    handleDeleteObject,
    handleDeletePatch,
    handleUndoSmartAction,
    selectedObjectId,
    selectedPatchId,
  ]);

  // Upload local PNG / JPG / WebP map file (or route dropped .GIF directly into animated walking sprites)
  const handleImageFile = useCallback(
    (file: File) => {
      if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) {
        handleAddIsometricObjects([file]);
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      loadMapFromUrl(objectUrl, cleanName);
      setAnalysisBanner(
        `Loaded "${cleanName}" — click water, trees, or lights on the map to animate them.`
      );
    },
    [handleAddIsometricObjects, loadMapFromUrl]
  );

  // Habitat buildGlow: upload paired Lit Map to extract (lit - unlit) pure glow texture
  const handleLitMapPairFile = useCallback((file: File) => {
    const objectUrl = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    const img = new Image();
    img.onload = () => {
      worldRendererRef.current?.setPairedLitImage(img);
      setPairedLitMapName(cleanName);
      setAnalysisBanner(
        `Extracted pure glow from "${cleanName}" (Lit − Unlit) with Night Ground Relighting active.`
      );
      URL.revokeObjectURL(objectUrl);
    };
    img.src = objectUrl;
  }, []);

  const handleClearLitMapPair = useCallback(() => {
    worldRendererRef.current?.setPairedLitImage(null);
    setPairedLitMapName(null);
  }, []);

  // AI-Assisted Smart Map Analysis (Gemini Interactions API + Local CV + Hotspot Patch Extraction)
  const runLivingMapAnalysis = useCallback(
    async (applyRecommendedEffects: boolean) => {
      const img = loadedImageRef.current;
      const wr = worldRendererRef.current;
      const sampler = pixelSamplerRef.current;
      if (!img || !wr || isAnalyzing) return;

      setIsAnalyzing(true);
      setAnalysisBanner(null);

      // Step 1: Always run crisp pixel-level segmentation first so exact coastlines/canopies are sharp
      const localResult = runLocalMapSegmentation(img, wr.maskManager);
      const localHotspots = sampler ? extractPointHotspots(sampler) : [];

      try {
        const dataUrl = imageToCompactBase64(img);
        const resp = await fetch('/api/analyze-map', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
          }),
        });

        if (resp.ok) {
          const aiData = (await resp.json()) as MapAnalysisResult;
          const aiRegions: DetectedRegion[] = (aiData.regions || []).map((r, idx) => ({
            ...r,
            id: `ai-reg-${idx}-${r.category}`,
          }));

          // Blend AI semantic polygons/regions into editable masks
          wr.maskManager.applyDetectedRegions(aiRegions);
          setDetectedRegions(aiRegions.length > 0 ? aiRegions : localResult.regions);

          // Convert granular AI point hotspots (torches, lanterns, crystals, windows, chimneys) into interactive Effect Patches
          // Reject any AI light hotspot sitting on blue/cyan open water (reflections/glints)
          const isPointOnWater = (u: number, v: number): boolean => {
            if (!sampler) return false;
            const px = Math.max(0, Math.min(sampler.width - 1, Math.round(u * sampler.width)));
            const py = Math.max(0, Math.min(sampler.height - 1, Math.round(v * sampler.height)));
            let waterSamples = 0;
            const offsets = [[-6, 0], [6, 0], [0, -6], [0, 6]];
            for (const [dx, dy] of offsets) {
              const nx = Math.max(0, Math.min(sampler.width - 1, px + dx));
              const ny = Math.max(0, Math.min(sampler.height - 1, py + dy));
              const idx = (ny * sampler.width + nx) * 4;
              const r = sampler.data[idx], g = sampler.data[idx + 1], b = sampler.data[idx + 2];
              if (b > r + 18 && g > r + 6) waterSamples++;
            }
            return waterSamples >= 3;
          };

          const aiPatches: EffectPatch[] = [];
          aiRegions.forEach((reg, idx) => {
            if (aiPatches.length >= 9) return;
            if (reg.confidence !== undefined && reg.confidence < 0.6) return;

            if (reg.category === 'lanterns') {
              if (isPointOnWater(reg.cx, reg.cy)) return;
              const hex = reg.sampledHex || '#F59E0B';
              const lowerLabel = (reg.label || '').toLowerCase();
              const isCyanMagic =
                lowerLabel.includes('crystal') ||
                lowerLabel.includes('magic') ||
                lowerLabel.includes('beacon') ||
                lowerLabel.includes('neon');
              const isTorchOrFire =
                lowerLabel.includes('torch') ||
                lowerLabel.includes('brazier') ||
                lowerLabel.includes('fire') ||
                lowerLabel.includes('flame');
              const kind: PatchKind = isCyanMagic
                ? 'magic'
                : isTorchOrFire
                ? 'fire'
                : 'lantern';
              aiPatches.push({
                id: `ai-patch-${idx}-${kind}`,
                kind,
                label: reg.label || PATCH_KIND_META[kind].label,
                u: reg.cx,
                v: reg.cy,
                radius: Math.max(0.02, Math.min(0.038, Math.max(reg.rx, reg.ry) * 0.85)),
                softness: 0.72,
                color: hex,
                aiSuggested: true,
              });
            } else if (reg.category === 'chimneys') {
              aiPatches.push({
                id: `ai-patch-${idx}-smoke`,
                kind: 'smoke',
                label: reg.label || 'Chimney Smoke',
                u: reg.cx,
                v: reg.cy,
                radius: Math.max(0.028, Math.min(0.055, Math.max(reg.rx, reg.ry) * 0.9)),
                softness: 0.75,
                color: '#C6C3B8',
                aiSuggested: true,
              });
            } else if (reg.category === 'windows') {
              aiPatches.push({
                id: `ai-patch-${idx}-window`,
                kind: 'window',
                label: reg.label || 'Window Light',
                u: reg.cx,
                v: reg.cy,
                radius: Math.max(0.018, Math.min(0.036, Math.max(reg.rx, reg.ry) * 0.85)),
                softness: 0.68,
                color: reg.sampledHex || '#FBBF24',
                aiSuggested: true,
              });
            }
          });

          // Prefer Gemini's semantic hotspots when found; only merge local hotspots if AI returned none
          const combinedPatches = (aiPatches.length > 0 ? aiPatches : localHotspots).slice(0, 9);
          setPatches((prev) => mergeDistinctPatches(prev.filter((p) => !p.aiSuggested), combinedPatches));
          setShowPatchPins(true);

          setMasks((prev) => prev.map((m) => ({ ...m, aiGenerated: true })));
          wr.maskManager.markDirty();
          setMaskRevision((r) => r + 1);

          if (applyRecommendedEffects) {
            // Preserve the original artwork's natural colors! Never slap a heavy red/sunset/volcanic wash
            // over the map automatically — activate ONLY the motion & lighting effects matching detected elements.
            const hasCat = (cat: string) =>
              aiRegions.some((r) => r.category === cat) ||
              localResult.regions.some((r) => r.category === cat);

            const isTrulyNight = aiData.suggestedTimeOfDay === 'night' && localResult.suggestedTimeOfDay === 'night';
            setDayNight((dn) => ({
              ...dn,
              stage: isTrulyNight ? 'night' : 'day',
              timeOfDay: isTrulyNight ? STAGE_HOURS.night : STAGE_HOURS.day,
              atmosphericFog: 0.08,
            }));

            setEffects((prev) => {
              const next = createInitialEffectsState();
              for (const id of Object.keys(next) as EffectId[]) {
                if (prev[id]) next[id].maskId = prev[id].maskId;
              }
              if (hasCat('water')) {
                next['water-animation'].enabled = true;
                next['river-flow'].enabled = true;
              }
              if (hasCat('waterfall')) {
                next.waterfalls.enabled = true;
              }
              if (hasCat('trees') || hasCat('vegetation')) {
                next['trees-foliage'].enabled = true;
                next.wind.enabled = true;
              }
              if (combinedPatches.some((p) => p.kind === 'smoke')) {
                next.smoke.enabled = true;
              }
              if (combinedPatches.some((p) => p.kind === 'fire')) {
                next.fire.enabled = true;
                next.torches.enabled = true;
              }
              if (combinedPatches.some((p) => p.kind === 'lantern')) {
                next.lanterns.enabled = true;
              }
              if (combinedPatches.some((p) => p.kind === 'window')) {
                next['window-lights'].enabled = true;
              }
              if (combinedPatches.some((p) => p.kind === 'magic')) {
                next['magical-glow'].enabled = true;
              }
              return next;
            });

            setActivePresetId(null);
            setTimeline((t) => ({ ...t, playing: true }));
          }

          setAnalysisBanner(
            `Living Map detected ${aiRegions.length} regions & ${combinedPatches.length} light hotspots (original colors preserved) · ${aiData.summary}`
          );
          setIsAnalyzing(false);
          return;
        }
      } catch {
        // Smooth local fallback below
      }

      // Manual/Local Computer Vision Fallback when AI service is unavailable
      setDetectedRegions(localResult.regions);
      setPatches((prev) => mergeDistinctPatches(prev.filter((p) => !p.aiSuggested), localHotspots));
      setShowPatchPins(true);
      setMasks((prev) => prev.map((m) => ({ ...m, aiGenerated: true })));
      wr.maskManager.markDirty();
      setMaskRevision((r) => r + 1);

      if (applyRecommendedEffects) {
        const hasLocal = (cat: string) => localResult.regions.some((r) => r.category === cat);
        setDayNight((dn) => ({
          ...dn,
          stage: 'day',
          timeOfDay: STAGE_HOURS.day,
          atmosphericFog: 0.08,
        }));
        setEffects((prev) => {
          const next = createInitialEffectsState();
          for (const id of Object.keys(next) as EffectId[]) {
            if (prev[id]) next[id].maskId = prev[id].maskId;
          }
          if (hasLocal('water')) next['water-animation'].enabled = true;
          if (hasLocal('waterfall')) next.waterfalls.enabled = true;
          if (hasLocal('trees') || hasLocal('vegetation')) {
            next['trees-foliage'].enabled = true;
            next.wind.enabled = true;
          }
          if (localHotspots.some((p) => p.kind === 'lantern')) next.lanterns.enabled = true;
          if (localHotspots.some((p) => p.kind === 'magic')) next['magical-glow'].enabled = true;
          return next;
        });
        setActivePresetId(null);
        setTimeline((t) => ({ ...t, playing: true }));
      }

      setAnalysisBanner(
        `Living Map animated ${localResult.regions.length} regions & ${localHotspots.length} light hotspots (original colors preserved).`
      );
      setIsAnalyzing(false);
    },
    [applyPresetById, isAnalyzing]
  );

  // Handlers
  const handleSelectEffect = (id: EffectId) => {
    setSelectedEffectId(id);
    setRightTab('effect');
    const inst = effects[id];
    if (inst?.maskId) {
      setActiveMaskId(inst.maskId);
    }
  };

  const handleToggleEffect = (id: EffectId) => {
    setEffects((prev) => ({
      ...prev,
      [id]: { ...prev[id], enabled: !prev[id].enabled },
    }));
    setActivePresetId(null);
  };

  const handleUpdateParam = (id: EffectId, key: string, value: number | string | boolean) => {
    setEffects((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        params: { ...prev[id].params, [key]: value },
      },
    }));
    setActivePresetId(null);
  };

  const handleUpdateEffectMeta = (
    id: EffectId,
    patch: Partial<Pick<EffectInstance, 'maskId' | 'depthLayer' | 'startTime' | 'endTime' | 'syncWithLoop'>>
  ) => {
    setEffects((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
    if (patch.maskId) {
      setActiveMaskId(patch.maskId);
      markMasksDirty();
    }
  };

  const handleResetEffect = (id: EffectId) => {
    const def = EFFECTS_BY_ID[id];
    if (!def) return;
    const defaults: Record<string, number | string | boolean> = {};
    for (const p of def.params) defaults[p.key] = p.defaultValue;
    setEffects((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        params: defaults,
        depthLayer: def.defaultDepthLayer,
        startTime: 0,
        endTime: 1,
      },
    }));
  };

  const handleSeek = (timeSec: number) => {
    const clamped = Math.max(0, Math.min(timeline.duration, timeSec));
    currentTimeRef.current = clamped;
    setTimeline((t) => ({ ...t, currentTime: clamped }));
  };

  const handleSelectTimeStage = (stage: TimeOfDayStage) => {
    setDayNight((prev) => ({
      ...prev,
      stage,
      timeOfDay: STAGE_HOURS[stage],
    }));
  };

  const handleCreateMask = () => {
    const id = `mask-custom-${Date.now()}`;
    const newMask: MaskLayer = {
      id,
      name: `Custom Mask ${masks.length + 1}`,
      channel: 'custom',
      color: MASK_COLORS.custom,
      visible: true,
      opacity: 0.48,
    };
    worldRendererRef.current?.maskManager.ensureMask(id);
    setMasks((prev) => [newMask, ...prev]);
    setActiveMaskId(id);
    setTool('paint');
    setShowEffectOverlay(true);
  };

  const handleDuplicateMask = (sourceId: string) => {
    const src = masks.find((m) => m.id === sourceId);
    if (!src) return;
    const newId = `${sourceId}-copy-${Date.now()}`;
    worldRendererRef.current?.maskManager.duplicateMask(sourceId, newId);
    const copy: MaskLayer = {
      ...src,
      id: newId,
      name: `${src.name} Copy`,
    };
    setMasks((prev) => {
      const idx = prev.findIndex((m) => m.id === sourceId);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setActiveMaskId(newId);
    setMaskRevision((r) => r + 1);
  };

  const handleClearMask = (id: string) => {
    worldRendererRef.current?.maskManager.saveUndoPoint(id);
    worldRendererRef.current?.maskManager.clearMask(id);
    setUndoStack((prev) => [...prev.slice(-15), { type: 'mask', maskId: id, label: 'clear mask' }]);
    setMaskRevision((r) => r + 1);
  };

  const handleDeleteMask = (id: string) => {
    worldRendererRef.current?.maskManager.deleteMask(id);
    setMasks((prev) => prev.filter((m) => m.id !== id));
    if (activeMaskId === id) {
      setActiveMaskId('mask-water');
    }
    setMaskRevision((r) => r + 1);
  };

  const handleResetWorkspace = () => {
    setEffects(createInitialEffectsState());
    setPatches([]);
    setSelectedPatchId(null);
    setObjects([]);
    setSelectedObjectId(null);
    setDrawingPathObjectId(null);
    handleClearLitMapPair();
    setDayNight(DEFAULT_DAY_NIGHT);
    setTimeline(DEFAULT_TIMELINE);
    setActivePresetId(null);
    setCompareMode(0);
    markMasksDirty();
    setAnalysisBanner('Scene reset — original artwork preserved.');
  };

  const handleSelectSample = (sample: SampleMapInfo) => {
    loadMapFromUrl(sample.url, sample.name, sample.defaultPresetId);
  };

  const getCurrentSnapshot = useCallback(
    (): RenderSnapshotState => ({
      effects,
      masks,
      patches,
      objects,
      mapIsoAngle,
      dayNight,
      timeline,
      compareMode,
      splitX,
      quality,
    }),
    [effects, masks, patches, objects, mapIsoAngle, dayNight, timeline, compareMode, splitX, quality]
  );

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#10100E] text-[#F4F3EE] flex flex-col">
      {/* Hidden File Input for Upload Map */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImageFile(file);
          e.target.value = '';
        }}
      />

      {/* Hidden File Input for Custom Isometric Objects & Animated .GIF Walking Sprites */}
      <input
        ref={objectFileInputRef}
        type="file"
        accept="image/gif,image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddIsometricObjects(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Hidden File Input for Paired Lit Map (Lit - Unlit Difference Glow) */}
      <input
        ref={litMapFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleLitMapPairFile(file);
          e.target.value = '';
        }}
      />

      {/* AssetBench Ecosystem Top Header */}
      <TopBar
        onOpenSamples={() => setSamplesOpen(true)}
        onOpenPresetsTab={() => setLeftTab('presets')}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onResetWorkspace={handleResetWorkspace}
        onOpenBakeModal={() => setBakeOpen(true)}
      />

      {/* 3-Column Creative Workstation */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Panel: Effect Library / Objects / Patches / Masks / Presets */}
        <LeftEffectLibrary
          activeTab={leftTab}
          onTabChange={setLeftTab}
          effects={effects}
          selectedEffectId={selectedEffectId}
          onSelectEffect={handleSelectEffect}
          onToggleEffect={handleToggleEffect}
          mapIsoAngle={mapIsoAngle}
          onMapIsoAngleChange={setMapIsoAngle}
          objects={objects}
          selectedObjectId={selectedObjectId}
          onSelectObject={(id) => {
            setSelectedObjectId(id);
            if (id) {
              setSelectedPatchId(null);
              setViewportMode('edit');
            }
          }}
          onUpdateObject={handleUpdateObject}
          onDeleteObject={handleDeleteObject}
          onTriggerAddObject={() => objectFileInputRef.current?.click()}
          onDropObjectFiles={handleAddIsometricObjects}
          onAddDemoWalker={handleAddDemoWalker}
          drawingPathObjectId={drawingPathObjectId}
          onSetDrawingPathObjectId={(id) => {
            setDrawingPathObjectId(id);
            if (id) {
              setSelectedObjectId(id);
              setSelectedPatchId(null);
              setViewportMode('edit');
            }
          }}
          patches={patches}
          selectedPatchId={selectedPatchId}
          onSelectPatch={(id) => {
            setSelectedPatchId(id);
            setSelectedObjectId(null);
            setShowPatchPins(true);
            const found = patches.find((p) => p.id === id);
            if (found) {
              enableEffectForPatchKind(found.kind, found.color);
            }
          }}
          onDeletePatch={handleDeletePatch}
          onClearAllPatches={handleClearAllPatches}
          onStartPlacePatch={(kind) => {
            setPatchBrushKind(kind);
            setTool('patch');
            setShowPatchPins(true);
            setViewportMode('edit');
            setAnalysisBanner(`Click anywhere on the map to drop a ${PATCH_KIND_META[kind].label} patch.`);
          }}
          masks={masks}
          activeMaskId={activeMaskId}
          onSelectMask={(id) => {
            setActiveMaskId(id);
            setShowEffectOverlay(true);
          }}
          onToggleMaskVisibility={(id) =>
            setMasks((prev) =>
              prev.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m))
            )
          }
          onRenameMask={(id, name) =>
            setMasks((prev) => prev.map((m) => (m.id === id ? { ...m, name } : m)))
          }
          onDuplicateMask={handleDuplicateMask}
          onClearMask={handleClearMask}
          onDeleteMask={handleDeleteMask}
          onCreateMask={handleCreateMask}
          onRunSmartAnalyze={() => runLivingMapAnalysis(false)}
          isAnalyzing={isAnalyzing}
          activePresetId={activePresetId}
          onApplyPreset={applyPresetById}
        />

        {/* Centre Panel: Map Viewport */}
        <MapViewport
          worldRendererRef={worldRendererRef}
          pixelSamplerRef={pixelSamplerRef}
          mapDimensions={mapDimensions}
          mapName={mapName}
          viewportMode={viewportMode}
          onViewportModeChange={(mode) => {
            setViewportMode(mode);
            if (mode === 'preview') {
              setSelectedPatchId(null);
              setSelectedObjectId(null);
              setDrawingPathObjectId(null);
            }
          }}
          mapIsoAngle={mapIsoAngle}
          mapAngle={mapAngle}
          onMapIsoAngleChange={setMapIsoAngle}
          onResetMapAngle={() => {
            if (loadedImageRef.current) setMapAngle(toMapAngleState(measureImageAngle(loadedImageRef.current)));
          }}
          objects={objects}
          selectedObjectId={selectedObjectId}
          onSelectObject={(id) => {
            setSelectedObjectId(id);
            if (id) setSelectedPatchId(null);
          }}
          onUpdateObject={handleUpdateObject}
          onDeleteObject={handleDeleteObject}
          onTriggerAddObject={() => objectFileInputRef.current?.click()}
          drawingPathObjectId={drawingPathObjectId}
          onSetDrawingPathObjectId={(id) => {
            setDrawingPathObjectId(id);
            if (id) {
              setSelectedObjectId(id);
              setSelectedPatchId(null);
              setViewportMode('edit');
            }
          }}
          tool={tool}
          onToolChange={(nextTool) => {
            setTool(nextTool);
            if (nextTool === 'paint' || nextTool === 'erase') {
              setShowEffectOverlay(true);
            }
            if (nextTool === 'patch') {
              setShowPatchPins(true);
            }
          }}
          patchBrushKind={patchBrushKind}
          onPatchBrushKindChange={setPatchBrushKind}
          brush={brush}
          onBrushChange={(patch) => setBrush((b) => ({ ...b, ...patch }))}
          masks={masks}
          activeMaskId={activeMaskId}
          onSelectMask={setActiveMaskId}
          patches={patches}
          selectedPatchId={selectedPatchId}
          onSelectPatch={(id) => {
            setSelectedPatchId(id);
            if (id) setSelectedObjectId(null);
            const found = patches.find((p) => p.id === id);
            if (found) {
              enableEffectForPatchKind(found.kind, found.color);
            }
          }}
          onAddPatchAt={handleAddPatchAt}
          onUpdatePatch={handleUpdatePatch}
          onDeletePatch={handleDeletePatch}
          onSmartClickAt={handleSmartClickAt}
          edgeFlash={edgeFlash}
          canUndoSmartAction={undoStack.length > 0}
          onUndoSmartAction={handleUndoSmartAction}
          compareMode={compareMode}
          onCompareModeChange={setCompareMode}
          splitX={splitX}
          onSplitXChange={setSplitX}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((g) => !g)}
          showEffectOverlay={showEffectOverlay}
          onToggleEffectOverlay={() => setShowEffectOverlay((v) => !v)}
          showPatchPins={showPatchPins}
          onTogglePatchPins={() => setShowPatchPins((v) => !v)}
          quality={quality}
          onQualityChange={setQuality}
          detectedRegions={detectedRegions}
          onMaskModified={() => setMaskRevision((r) => r + 1)}
          onDropImageFile={handleImageFile}
          onLivingMapClick={() => runLivingMapAnalysis(true)}
          isAnalyzing={isAnalyzing}
          analysisBanner={analysisBanner}
          onDismissAnalysisBanner={() => setAnalysisBanner(null)}
        />

        {/* Right Panel: Contextual Effect Settings & Day/Night Controller */}
        <RightInspector
          activeTab={rightTab}
          onTabChange={setRightTab}
          selectedEffectId={selectedEffectId}
          effectInstance={effects[selectedEffectId]}
          masks={masks}
          onToggleEffect={handleToggleEffect}
          onUpdateParam={handleUpdateParam}
          onUpdateEffectMeta={handleUpdateEffectMeta}
          onResetEffect={handleResetEffect}
          onPaintMaskForEffect={(maskId) => {
            setActiveMaskId(maskId);
            setTool('paint');
            setShowEffectOverlay(true);
          }}
          dayNight={dayNight}
          onUpdateDayNight={(patch) => setDayNight((prev) => ({ ...prev, ...patch }))}
          onSelectTimeStage={handleSelectTimeStage}
          pairedLitMapName={pairedLitMapName}
          onTriggerUploadLitMap={() => litMapFileInputRef.current?.click()}
          onClearLitMap={handleClearLitMapPair}
        />
      </div>

      {/* Bottom Timeline & Loop Dock */}
      <TimelineDock
        timeline={timeline}
        onUpdateTimeline={(patch) => {
          if (patch.syncAllEffects) {
            setEffects((prev) => {
              const next = { ...prev };
              for (const k of Object.keys(next) as EffectId[]) {
                next[k] = { ...next[k], startTime: 0, endTime: 1, syncWithLoop: true };
              }
              return next;
            });
          }
          setTimeline((prev) => ({ ...prev, ...patch }));
        }}
        onSeek={handleSeek}
        effects={effects}
        selectedEffectId={selectedEffectId}
        onSelectEffect={handleSelectEffect}
        onUpdateEffectTiming={(id, startTime, endTime) =>
          handleUpdateEffectMeta(id, { startTime, endTime, syncWithLoop: false })
        }
        onRandomizeLights={() =>
          setTimeline((prev) => ({
            ...prev,
            lightScheduleSeed: Math.floor(Math.random() * 9999) + 1,
          }))
        }
      />

      {/* Bake & Export Studio Modal */}
      <BakeModal
        open={bakeOpen}
        onClose={() => setBakeOpen(false)}
        worldRendererRef={worldRendererRef}
        getSnapshot={getCurrentSnapshot}
        mapName={mapName}
        mapDimensions={mapDimensions}
        defaultFps={timeline.fps}
      />

      {/* Sample Worlds & File Upload Modal */}
      <SampleMapsModal
        open={samplesOpen}
        onClose={() => setSamplesOpen(false)}
        currentMapUrl={mapUrl}
        onSelectSample={handleSelectSample}
        onTriggerFileUpload={() => fileInputRef.current?.click()}
      />
    </div>
  );
}
