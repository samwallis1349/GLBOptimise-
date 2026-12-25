import { lineAngleFromTilt } from '../../../src/shared/image/mapAngle.js';
import { patrolAxis } from '../engine/gifSpriteDecoder';
import { MapAnglePill, MapAngleState } from './MapAnglePill';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Brush,
  Cloud,
  Columns2,
  Droplets,
  Eraser,
  Eye,
  Flame,
  FlipHorizontal2,
  Grid,
  Hand,
  Lamp,
  MapPin,
  Maximize2,
  MousePointerClick,
  PenTool,
  Play,
  PlusCircle,
  Route,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Waves,
  Wind,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { evaluateIsoAngleMatch } from '../engine/isoAngleDetector';
import { classifyPointOnMap, PixelSampler } from '../engine/smartSelection';
import { WorldRenderer } from '../engine/WorldRenderer';
import {
  BrushSettings,
  DetectedRegion,
  EffectPatch,
  HoverTargetInfo,
  IsometricObject,
  MaskLayer,
  PatchKind,
  PreviewQuality,
  ViewportMode,
  ViewportTool,
} from '../types/animator';

export interface EdgeFlashEffect {
  points: Array<{ u: number; v: number }>;
  color: string;
  createdAt: number;
}

export const PATCH_KIND_META: Record<
  PatchKind,
  { label: string; shortLabel: string; color: string }
> = {
  fire: { label: 'Fire Flame', shortLabel: 'Fire', color: '#F97316' },
  torch: { label: 'Torch Glow', shortLabel: 'Torch', color: '#FB923C' },
  lantern: { label: 'Lantern Glow', shortLabel: 'Lantern', color: '#F59E0B' },
  window: { label: 'Window Light', shortLabel: 'Window', color: '#FBBF24' },
  magic: { label: 'Magic Glow', shortLabel: 'Magic', color: '#38BDF8' },
  smoke: { label: 'Smoke Plume', shortLabel: 'Smoke', color: '#C6C3B8' },
  steam: { label: 'Steam Vent', shortLabel: 'Steam', color: '#E2E8F0' },
  water: { label: 'Water Ripples', shortLabel: 'Water', color: '#0EA5E9' },
  waterfall: { label: 'Waterfall', shortLabel: 'Waterfall', color: '#67E8F9' },
  wind: { label: 'Tree Wind', shortLabel: 'Wind', color: '#4ADE80' },
};

const QUICK_PATCH_CHOICES: PatchKind[] = [
  'fire',
  'torch',
  'lantern',
  'magic',
  'smoke',
  'wind',
  'water',
  'window',
];

function PatchIcon({ kind, className }: { kind: PatchKind; className?: string }) {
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

interface MapViewportProps {
  worldRendererRef: React.MutableRefObject<WorldRenderer | null>;
  pixelSamplerRef: React.MutableRefObject<PixelSampler | null>;
  mapDimensions: { width: number; height: number };
  mapName: string;
  viewportMode: ViewportMode;
  onViewportModeChange: (mode: ViewportMode) => void;
  mapIsoAngle: number;
  mapAngle: MapAngleState;
  onMapIsoAngleChange: (deg: number) => void;
  onResetMapAngle: () => void;
  objects: IsometricObject[];
  selectedObjectId: string | null;
  onSelectObject: (id: string | null) => void;
  onUpdateObject: (id: string, patch: Partial<IsometricObject>) => void;
  onDeleteObject: (id: string) => void;
  onTriggerAddObject: () => void;
  drawingPathObjectId: string | null;
  onSetDrawingPathObjectId: (id: string | null) => void;
  tool: ViewportTool;
  onToolChange: (tool: ViewportTool) => void;
  patchBrushKind: PatchKind;
  onPatchBrushKindChange: (kind: PatchKind) => void;
  brush: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  masks: MaskLayer[];
  activeMaskId: string;
  onSelectMask: (id: string) => void;
  patches: EffectPatch[];
  selectedPatchId: string | null;
  onSelectPatch: (id: string | null) => void;
  onAddPatchAt: (u: number, v: number, kind: PatchKind, color?: string) => void;
  onUpdatePatch: (id: string, patch: Partial<EffectPatch>) => void;
  onDeletePatch: (id: string) => void;
  onSmartClickAt: (u: number, v: number, hoverInfo: HoverTargetInfo | null) => void;
  edgeFlash: EdgeFlashEffect | null;
  canUndoSmartAction: boolean;
  onUndoSmartAction: () => void;
  compareMode: 0 | 1 | 2;
  onCompareModeChange: (mode: 0 | 1 | 2) => void;
  splitX: number;
  onSplitXChange: (x: number) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showEffectOverlay: boolean;
  onToggleEffectOverlay: () => void;
  showPatchPins: boolean;
  onTogglePatchPins: () => void;
  quality: PreviewQuality;
  onQualityChange: (q: PreviewQuality) => void;
  detectedRegions: DetectedRegion[];
  onMaskModified: () => void;
  onDropImageFile: (file: File) => void;
  onLivingMapClick: () => void;
  isAnalyzing: boolean;
  analysisBanner: string | null;
  onDismissAnalysisBanner: () => void;
}

export const MapViewport: React.FC<MapViewportProps> = ({
  worldRendererRef,
  pixelSamplerRef,
  mapDimensions,
  mapName,
  viewportMode,
  onViewportModeChange,
  mapIsoAngle,
  mapAngle,
  onMapIsoAngleChange,
  onResetMapAngle,
  objects,
  selectedObjectId,
  onSelectObject,
  onUpdateObject,
  onDeleteObject,
  onTriggerAddObject,
  drawingPathObjectId,
  onSetDrawingPathObjectId,
  tool,
  onToolChange,
  patchBrushKind,
  onPatchBrushKindChange,
  brush,
  onBrushChange,
  masks,
  activeMaskId,
  onSelectMask,
  patches,
  selectedPatchId,
  onSelectPatch,
  onAddPatchAt,
  onUpdatePatch,
  onDeletePatch,
  onSmartClickAt,
  edgeFlash,
  canUndoSmartAction,
  onUndoSmartAction,
  compareMode,
  onCompareModeChange,
  splitX,
  onSplitXChange,
  showGrid,
  onToggleGrid,
  showEffectOverlay,
  onToggleEffectOverlay,
  showPatchPins,
  onTogglePatchPins,
  quality,
  onQualityChange,
  detectedRegions,
  onMaskModified,
  onDropImageFile,
  onLivingMapClick,
  isAnalyzing,
  analysisBanner,
  onDismissAnalysisBanner,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const webglHostRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [angleOpen, setAngleOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [stageSize, setStageSize] = useState({ w: 960, h: 560 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cursorUv, setCursorUv] = useState<{ u: number; v: number } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverTargetInfo | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const isPointerDownRef = useRef(false);
  const dragModeRef = useRef<
    | 'pan'
    | 'paint'
    | 'erase'
    | 'split'
    | 'drag-patch'
    | 'drag-object'
    | 'resize-object'
    | 'drag-waypoint'
    | null
  >(null);
  const draggingPatchIdRef = useRef<string | null>(null);
  const draggingObjectIdRef = useRef<string | null>(null);
  const draggingWaypointRef = useRef<{ objId: string; index: number } | null>(null);
  const objectDragOffsetRef = useRef<{ du: number; dv: number }>({ du: 0, dv: 0 });
  const objectResizeStartRef = useRef<{ startDist: number; startScale: number }>({
    startDist: 0.1,
    startScale: 0.18,
  });
  const lastClientRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastUvRef = useRef<{ u: number; v: number } | null>(null);
  const lastHoverProbeRef = useRef<number>(0);

  const isPreviewMode = viewportMode === 'preview';

  // Space-bar momentary pan for comfortable workstation navigation
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        setSpaceHeld(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  // Measure available stage box cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 20 && height > 20) {
          setStageSize({ w: Math.round(width), h: Math.round(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const mapAspect = mapDimensions.width / Math.max(1, mapDimensions.height);
  const pad = 28;
  const availW = Math.max(160, stageSize.w - pad * 2);
  const availH = Math.max(120, stageSize.h - pad * 2);
  let fittedW = availW;
  let fittedH = availW / mapAspect;
  if (fittedH > availH) {
    fittedH = availH;
    fittedW = availH * mapAspect;
  }
  const displayW = Math.max(120, Math.round(fittedW));
  const displayH = Math.max(90, Math.round(fittedH));

  // Mount Three.js renderer canvas cleanly inside isolated container
  useEffect(() => {
    const host = webglHostRef.current;
    const wr = worldRendererRef.current;
    if (!host || !wr) return;
    const canvas = wr.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    if (canvas.parentElement !== host) {
      host.innerHTML = '';
      host.appendChild(canvas);
    }
  }, [worldRendererRef, mapDimensions]);

  useEffect(() => {
    const wr = worldRendererRef.current;
    if (!wr) return;
    wr.setRenderSize(displayW, displayH, quality, zoom);
  }, [worldRendererRef, displayW, displayH, quality, zoom]);

  const handleFitToScreen = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Redraw 2D overlay (masks, grid, shoreline edge-detection flash, selected patch radius, brush ring)
  const redrawOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    const wr = worldRendererRef.current;
    if (!canvas || !wr) return;
    if (canvas.width !== displayW || canvas.height !== displayH) {
      canvas.width = displayW;
      canvas.height = displayH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Preview mode hides all masks, grids, patch rings, and brush cursors cleanly
    if (isPreviewMode) {
      ctx.clearRect(0, 0, displayW, displayH);
      return;
    }

    const isEditingMask = tool === 'paint' || tool === 'erase';
    wr.maskManager.renderVisualOverlay(
      ctx,
      displayW,
      displayH,
      masks,
      activeMaskId,
      showEffectOverlay,
      isEditingMask
    );

    // Isometric 2:1 Diamond Grid Overlay
    if (showGrid || angleOpen) {
      ctx.save();
      ctx.strokeStyle = angleOpen ? 'rgba(255, 196, 77, 0.62)' : 'rgba(217, 155, 38, 0.24)';
      ctx.lineWidth = 1;
      const spacing = 44;
      // Ground lines at the map's own camera angle
      const sinTilt = Math.sin((mapIsoAngle * Math.PI) / 180);
      const tanTurn = Math.tan((mapAngle.turn * Math.PI) / 180);
      const slopeA = sinTilt * tanTurn;
      const slopeB = sinTilt / tanTurn;
      const reach = displayH / Math.min(slopeA, slopeB);
      for (let x = displayW / 2 - Math.ceil((displayW / 2 + reach) / spacing) * spacing; x < displayW + reach; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + displayH / slopeA, displayH);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x - displayH / slopeB, displayH);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Visual edge-trace outline right after Smart Clicking water or trees!
    if (edgeFlash && edgeFlash.points.length > 0) {
      const elapsed = performance.now() - edgeFlash.createdAt;
      const alpha = Math.max(0, 1 - elapsed / 2200);
      if (alpha > 0.02) {
        ctx.save();
        ctx.fillStyle = edgeFlash.color;
        ctx.globalAlpha = alpha * 0.9;
        for (let i = 0; i < edgeFlash.points.length; i++) {
          const pt = edgeFlash.points[i];
          ctx.fillRect(pt.u * displayW - 1, pt.v * displayH - 1, 2.5, 2.5);
        }
        ctx.restore();
      }
    }

    // Selected patch radius preview ellipse (isometric 0.72 vertical ratio matching MaskManager)
    const selectedPatch = patches.find((p) => p.id === selectedPatchId);
    if (selectedPatch && showPatchPins) {
      const meta = PATCH_KIND_META[selectedPatch.kind];
      const cx = selectedPatch.u * displayW;
      const cy = selectedPatch.v * displayH;
      const rx = Math.max(8, selectedPatch.radius * displayW);
      const ry = Math.max(8, selectedPatch.radius * displayW * 0.72);

      ctx.save();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.1;
      ctx.fill();
      ctx.restore();
    }

    // Brush cursor circle when painting / erasing
    if (isEditingMask && cursorUv) {
      const cx = cursorUv.u * displayW;
      const cy = cursorUv.v * displayH;
      const radiusPx = Math.max(3, (brush.size / 100) * Math.min(displayW, displayH) * 0.22);
      ctx.save();
      ctx.strokeStyle = tool === 'erase' ? '#F87171' : '#F0B94B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.stroke();

      if (brush.softness > 0.08) {
        ctx.strokeStyle = tool === 'erase' ? 'rgba(248,113,113,0.45)' : 'rgba(240,185,75,0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(cx, cy, radiusPx * Math.max(0.1, 1 - brush.softness * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [
    worldRendererRef,
    displayW,
    displayH,
    masks,
    activeMaskId,
    showEffectOverlay,
    showGrid,
    angleOpen,
    mapIsoAngle,
    mapAngle.turn,
    tool,
    edgeFlash,
    patches,
    selectedPatchId,
    showPatchPins,
    cursorUv,
    brush,
    isPreviewMode,
  ]);

  useEffect(() => {
    redrawOverlay();
  }, [redrawOverlay]);

  // Smooth fade-out animation for shoreline edge-trace flash
  useEffect(() => {
    if (!edgeFlash) return;
    let raf = 0;
    const step = () => {
      redrawOverlay();
      if (performance.now() - edgeFlash.createdAt < 2250) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [edgeFlash, redrawOverlay]);

  const getUvFromPointer = (clientX: number, clientY: number) => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    return { u, v };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Don't hijack clicks on floating popovers or pins (handled by their own handlers)
    if ((e.target as HTMLElement).closest('[data-viewport-interactive="true"]')) {
      return;
    }

    const uv = getUvFromPointer(e.clientX, e.clientY);

    if (compareMode === 2 && uv && Math.abs(uv.u - splitX) < 0.03) {
      isPointerDownRef.current = true;
      dragModeRef.current = 'split';
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 1 || isPreviewMode || tool === 'pan' || spaceHeld) {
      isPointerDownRef.current = true;
      dragModeRef.current = 'pan';
      lastClientRef.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (!uv || uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) {
      if (!drawingPathObjectId) {
        onSelectPatch(null);
        onSelectObject(null);
      }
      return;
    }

    // Interactive Walking Path Drawing Mode: click map to append waypoint
    if (!isPreviewMode && drawingPathObjectId && e.button === 0) {
      const targetObj = objects.find((o) => o.id === drawingPathObjectId);
      if (targetObj) {
        const clamped = {
          u: Math.max(0.02, Math.min(0.98, Number(uv.u.toFixed(4)))),
          v: Math.max(0.02, Math.min(0.98, Number(uv.v.toFixed(4)))),
        };
        const nextPts = [...(targetObj.pathPoints ?? []), clamped];
        onUpdateObject(targetObj.id, {
          motionMode: 'path',
          pathPoints: nextPts,
          ...(nextPts.length === 1 ? { u: clamped.u, v: clamped.v } : {}),
        });
        onSelectObject(targetObj.id);
        return;
      }
    }

    onSelectObject(null);

    if (tool === 'smart') {
      const sampler = pixelSamplerRef.current;
      const freshHover = sampler
        ? classifyPointOnMap(sampler, uv.u, uv.v, detectedRegions)
        : hoverInfo;
      onSmartClickAt(uv.u, uv.v, freshHover);
      return;
    }

    if (tool === 'patch') {
      onAddPatchAt(uv.u, uv.v, patchBrushKind);
      return;
    }

    if (tool === 'paint' || tool === 'erase') {
      const wr = worldRendererRef.current;
      if (!wr) return;
      wr.maskManager.saveUndoPoint(activeMaskId);
      isPointerDownRef.current = true;
      dragModeRef.current = tool;
      lastUvRef.current = uv;
      e.currentTarget.setPointerCapture(e.pointerId);

      wr.maskManager.paintStroke(
        activeMaskId,
        uv.u,
        uv.v,
        null,
        null,
        brush.size,
        brush.softness,
        brush.strength,
        tool === 'erase'
      );
      onMaskModified();
      redrawOverlay();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const uv = getUvFromPointer(e.clientX, e.clientY);
    const inside = Boolean(uv && uv.u >= 0 && uv.u <= 1 && uv.v >= 0 && uv.v <= 1);
    setCursorUv(inside ? uv : null);

    // Throttled live Smart Click hover classification (~20Hz — zero lag!)
    if (!isPreviewMode && tool === 'smart' && inside && uv && !isPointerDownRef.current) {
      const now = performance.now();
      if (now - lastHoverProbeRef.current > 45) {
        lastHoverProbeRef.current = now;
        const sampler = pixelSamplerRef.current;
        if (sampler) {
          setHoverInfo(classifyPointOnMap(sampler, uv.u, uv.v, detectedRegions));
        }
      }
    } else if (!inside || tool !== 'smart' || isPreviewMode) {
      if (hoverInfo !== null) setHoverInfo(null);
    }

    if (!isPointerDownRef.current) return;

    if (dragModeRef.current === 'drag-patch' && draggingPatchIdRef.current && uv) {
      onUpdatePatch(draggingPatchIdRef.current, {
        u: Math.max(0.02, Math.min(0.98, uv.u)),
        v: Math.max(0.02, Math.min(0.98, uv.v)),
      });
      return;
    }

    if (dragModeRef.current === 'drag-waypoint' && draggingWaypointRef.current && uv) {
      const { objId, index } = draggingWaypointRef.current;
      const obj = objects.find((o) => o.id === objId);
      if (obj && obj.pathPoints && obj.pathPoints[index]) {
        const nextPts = obj.pathPoints.map((pt, i) =>
          i === index
            ? {
                u: Math.max(0.02, Math.min(0.98, Number(uv.u.toFixed(4)))),
                v: Math.max(0.02, Math.min(0.98, Number(uv.v.toFixed(4)))),
              }
            : pt
        );
        onUpdateObject(objId, { pathPoints: nextPts });
      }
      return;
    }

    if (dragModeRef.current === 'drag-object' && draggingObjectIdRef.current && uv) {
      const obj = objects.find((o) => o.id === draggingObjectIdRef.current);
      const nextU = Math.max(0.02, Math.min(0.98, uv.u - objectDragOffsetRef.current.du));
      const nextV = Math.max(0.02, Math.min(0.98, uv.v - objectDragOffsetRef.current.dv));
      if (obj && obj.motionMode === 'path' && obj.pathPoints && obj.pathPoints.length > 0) {
        const du = nextU - obj.u;
        const dv = nextV - obj.v;
        const shiftedPts = obj.pathPoints.map((pt) => ({
          u: Math.max(0.02, Math.min(0.98, Number((pt.u + du).toFixed(4)))),
          v: Math.max(0.02, Math.min(0.98, Number((pt.v + dv).toFixed(4)))),
        }));
        onUpdateObject(draggingObjectIdRef.current, { u: nextU, v: nextV, pathPoints: shiftedPts });
      } else {
        onUpdateObject(draggingObjectIdRef.current, { u: nextU, v: nextV });
      }
      return;
    }

    if (dragModeRef.current === 'resize-object' && draggingObjectIdRef.current && uv) {
      const obj = objects.find((o) => o.id === draggingObjectIdRef.current);
      if (obj) {
        const dist = Math.max(0.02, Math.hypot(uv.u - obj.u, uv.v - obj.v));
        const ratio = dist / Math.max(0.02, objectResizeStartRef.current.startDist);
        const nextScale = Math.max(
          0.04,
          Math.min(0.85, Number((objectResizeStartRef.current.startScale * ratio).toFixed(3)))
        );
        onUpdateObject(obj.id, { scale: nextScale });
      }
      return;
    }

    if (dragModeRef.current === 'split' && uv) {
      onSplitXChange(Math.max(0.04, Math.min(0.96, uv.u)));
      return;
    }

    if (dragModeRef.current === 'pan') {
      const dx = e.clientX - lastClientRef.current.x;
      const dy = e.clientY - lastClientRef.current.y;
      lastClientRef.current = { x: e.clientX, y: e.clientY };
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      return;
    }

    if ((dragModeRef.current === 'paint' || dragModeRef.current === 'erase') && uv) {
      const wr = worldRendererRef.current;
      if (!wr) return;
      wr.maskManager.paintStroke(
        activeMaskId,
        uv.u,
        uv.v,
        lastUvRef.current?.u ?? null,
        lastUvRef.current?.v ?? null,
        brush.size,
        brush.softness,
        brush.strength,
        dragModeRef.current === 'erase'
      );
      lastUvRef.current = uv;
      onMaskModified();
      redrawOverlay();
    }
  };

  const handlePointerUp = () => {
    isPointerDownRef.current = false;
    dragModeRef.current = null;
    draggingPatchIdRef.current = null;
    draggingObjectIdRef.current = null;
    draggingWaypointRef.current = null;
    lastUvRef.current = null;
  };

  const handleWaypointPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    objId: string,
    index: number
  ) => {
    e.stopPropagation();
    if (e.button === 2) {
      // Right-click removes waypoint (keeping at least 1)
      const obj = objects.find((o) => o.id === objId);
      if (obj && obj.pathPoints && obj.pathPoints.length > 1) {
        onUpdateObject(objId, {
          pathPoints: obj.pathPoints.filter((_, i) => i !== index),
        });
      }
      return;
    }
    onSelectPatch(null);
    onSelectObject(objId);
    isPointerDownRef.current = true;
    dragModeRef.current = 'drag-waypoint';
    draggingWaypointRef.current = { objId, index };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePinPointerDown = (e: React.PointerEvent<HTMLButtonElement>, patch: EffectPatch) => {
    e.stopPropagation();
    onSelectObject(null);
    onSelectPatch(patch.id);
    isPointerDownRef.current = true;
    dragModeRef.current = 'drag-patch';
    draggingPatchIdRef.current = patch.id;
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const handleObjectPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    obj: IsometricObject
  ) => {
    e.stopPropagation();
    onSelectPatch(null);
    onSelectObject(obj.id);
    const uv = getUvFromPointer(e.clientX, e.clientY);
    isPointerDownRef.current = true;
    dragModeRef.current = 'drag-object';
    draggingObjectIdRef.current = obj.id;
    objectDragOffsetRef.current = uv ? { du: uv.u - obj.u, dv: uv.v - obj.v } : { du: 0, dv: 0 };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const handleObjectResizeDown = (
    e: React.PointerEvent<HTMLDivElement>,
    obj: IsometricObject
  ) => {
    e.stopPropagation();
    onSelectPatch(null);
    onSelectObject(obj.id);
    const uv = getUvFromPointer(e.clientX, e.clientY);
    isPointerDownRef.current = true;
    dragModeRef.current = 'resize-object';
    draggingObjectIdRef.current = obj.id;
    const dist = uv ? Math.max(0.02, Math.hypot(uv.u - obj.u, uv.v - obj.v)) : 0.1;
    objectResizeStartRef.current = { startDist: dist, startScale: obj.scale };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setZoom((z) => Math.max(0.35, Math.min(4.5, Number((z * factor).toFixed(3)))));
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (
      file &&
      (/^image\/(png|jpeg|webp|gif)$/i.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name))
    ) {
      onDropImageFile(file);
    }
  };

  const selectedPatch = patches.find((p) => p.id === selectedPatchId) ?? null;
  const activePathObject =
    objects.find((o) => o.id === (drawingPathObjectId || selectedObjectId)) ?? null;
  const isMaskTool = tool === 'paint' || tool === 'erase';

  return (
    <main className="flex-1 min-w-0 flex flex-col bg-[#0D0D0B] min-h-0 select-none">
      {/* ==================== VIEWPORT MODE TABS (EDIT | PREVIEW) ==================== */}
      <div className="h-9 shrink-0 px-3 bg-[#131310] border-b border-[#25251F] flex items-center justify-between gap-2">
        <div className="flex items-center h-full gap-1">
          <button
            type="button"
            onClick={() => onViewportModeChange('edit')}
            className={`h-full px-3 text-[12px] font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              viewportMode === 'edit'
                ? 'border-[#D99B26] text-[#F4F3EE] bg-[#181814]'
                : 'border-transparent text-[#8C897E] hover:text-[#DFDDD4]'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onViewportModeChange('preview')}
            title="Hide all element pins, thumbnails, and edit guides for a clean live preview"
            className={`h-full px-3 text-[12px] font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              viewportMode === 'preview'
                ? 'border-[#D99B26] text-[#F0B94B] bg-[#181814]'
                : 'border-transparent text-[#8C897E] hover:text-[#DFDDD4]'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            Preview
          </button>
        </div>

        {/* Right of Mode Tabs: Quick Add Iso Object + Clean Preview Indicator */}
        <div className="flex items-center gap-2 shrink-0">
          {!isPreviewMode ? (
            <button
              type="button"
              onClick={onTriggerAddObject}
              title={`Import an isometric object PNG/WebP or animated walking .GIF sprite (${mapIsoAngle.toFixed(1)}° map angle)`}
              className="h-6.5 px-2.5 rounded bg-[#1B1B17] hover:bg-[#26251F] border border-[#2F2E27] hover:border-[#D99B26]/55 text-[#DFDDD4] hover:text-[#F0B94B] text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-[#D99B26]" />
              Add Object / .GIF
              <span className="font-mono text-[10px] text-[#8A877C]">({mapIsoAngle.toFixed(0)}°)</span>
            </button>
          ) : (
            <span className="text-[11px] text-[#8C897E] whitespace-nowrap">
              Clean Preview — pins &amp; edit handles hidden · Drag to pan
            </span>
          )}
        </div>
      </div>

      {/* ==================== PRIMARY WORKFLOW TOOLBAR ==================== */}
      <div className="h-10 shrink-0 px-3 bg-[#141411] border-b border-[#272721] flex items-center justify-between gap-2 overflow-x-auto">
        {/* Left: Edit Tools (hidden in Preview mode for uncluttered viewing) */}
        {!isPreviewMode ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLivingMapClick}
              disabled={isAnalyzing}
              title="AI-detect torches, lights, water, waterfalls, trees & buildings automatically"
              className="h-7 px-2.5 rounded bg-[#242014] hover:bg-[#312B19] border border-[#D99B26]/70 text-[#F0B94B] text-[11.5px] font-semibold tracking-wide flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isAnalyzing ? 'AI SCANNING...' : 'LIVING MAP'}
            </button>

            <div className="h-4 w-px bg-[#2A2923]" aria-hidden="true" />

            <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
              {(
                [
                  { id: 'smart', label: 'Smart Click', icon: MousePointerClick, tip: 'Click water to find edges, trees for wind, torches/lights for fire & glow' },
                  { id: 'patch', label: 'Add Patch', icon: PlusCircle, tip: 'Drop a draggable Fire, Smoke, Water, Wind, or Light patch anywhere' },
                  { id: 'paint', label: 'Brush', icon: Brush, tip: 'Paint effect mask manually (B)' },
                  { id: 'erase', label: 'Erase', icon: Eraser, tip: 'Erase mask area (E)' },
                  { id: 'pan', label: 'Pan', icon: Hand, tip: 'Pan around map (or hold Space)' },
                ] as Array<{
                  id: ViewportTool;
                  label: string;
                  icon: React.ComponentType<{ className?: string }>;
                  tip: string;
                }>
              ).map(({ id, label, icon: Icon, tip }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onToolChange(id)}
                  title={tip}
                  className={`h-6 px-2.5 rounded-[3px] text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    tool === id
                      ? 'bg-[#D99B26] text-[#10100E] font-semibold'
                      : 'text-[#A09D92] hover:text-[#F4F3EE]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[11.5px] text-[#9E9B90] whitespace-nowrap">
            <span className="text-[#F4F3EE] font-medium">{mapName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[11px]">
              {mapDimensions.width}×{mapDimensions.height}
            </span>
          </div>
        )}

        {/* Right: View Compare, Overlays & Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#10100E] rounded border border-[#24241E]">
            {(
              [
                { id: 0, label: 'Live' },
                { id: 1, label: 'Original' },
                { id: 2, label: 'Split' },
              ] as Array<{ id: 0 | 1 | 2; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onCompareModeChange(mode.id)}
                className={`h-6 px-2 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  compareMode === mode.id
                    ? 'bg-[#26251E] text-[#F0B94B]'
                    : 'text-[#8C897E] hover:text-[#EAE8E0]'
                }`}
              >
                {mode.id === 2 && <Columns2 className="w-3 h-3" />}
                {mode.label}
              </button>
            ))}
          </div>

          {!isPreviewMode && (
            <>
              <button
                type="button"
                onClick={onTogglePatchPins}
                title="Show or hide interactive patch pins on the map"
                className={`h-7 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  showPatchPins
                    ? 'bg-[#252216] border-[#D99B26]/55 text-[#F0B94B]'
                    : 'bg-[#10100E] border-[#24241E] text-[#8C897E] hover:text-[#EAE8E0]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Pins</span>
              </button>

              <button
                type="button"
                onClick={onToggleEffectOverlay}
                title="Show painted mask regions"
                className={`h-7 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  showEffectOverlay
                    ? 'bg-[#252216] border-[#D99B26]/55 text-[#F0B94B]'
                    : 'bg-[#10100E] border-[#24241E] text-[#8C897E] hover:text-[#EAE8E0]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Masks</span>
              </button>

              <button
                type="button"
                onClick={onToggleGrid}
                title={`Toggle ground grid (${mapIsoAngle.toFixed(1)}°)`}
                className={`h-7 px-2 rounded border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  showGrid
                    ? 'bg-[#252216] border-[#D99B26]/55 text-[#F0B94B]'
                    : 'bg-[#10100E] border-[#24241E] text-[#8C897E] hover:text-[#EAE8E0]'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <div className="flex items-center bg-[#10100E] rounded border border-[#24241E] h-7">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.35, Number((z / 1.2).toFixed(2))))}
              title="Zoom out"
              className="h-full px-1.5 text-[#8C897E] hover:text-[#F4F3EE] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-[11px] text-[#D4D1C7] px-1 min-w-[40px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4.5, Number((z * 1.2).toFixed(2))))}
              title="Zoom in"
              className="h-full px-1.5 text-[#8C897E] hover:text-[#F4F3EE] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleFitToScreen}
            title="Fit map to screen"
            className="h-7 px-2 rounded bg-[#10100E] hover:bg-[#1E1E19] border border-[#24241E] text-[#A8A59A] hover:text-[#F4F3EE] text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => onQualityChange(quality === 'high' ? 'draft' : 'high')}
            title="Switch live preview quality"
            className="h-7 px-2 rounded bg-[#10100E] hover:bg-[#1E1E19] border border-[#24241E] text-[11px] font-mono text-[#A8A59A] hover:text-[#F0B94B] cursor-pointer whitespace-nowrap"
          >
            {quality === 'high' ? 'HQ' : 'Draft'}
          </button>
        </div>
      </div>

      {/* ==================== CONTEXTUAL SUB-BAR (EDIT MODE ONLY) ==================== */}
      {!isPreviewMode && (
        <div className="h-9 shrink-0 px-3 bg-[#11110E] border-b border-[#22221C] flex items-center justify-between gap-3 overflow-x-auto">
        {tool === 'smart' && (
          <div className="flex items-center gap-2.5 text-[11.5px] text-[#A9A69B] whitespace-nowrap">
            <span className="text-[#F0B94B] font-medium">Smart Click:</span>
            <span>Click water to find edges</span>
            <span aria-hidden="true" className="text-[#4F4D44]">·</span>
            <span>Click trees for wind</span>
            <span aria-hidden="true" className="text-[#4F4D44]">·</span>
            <span>Click torches, crystals &amp; lights to add fire or glow</span>
          </div>
        )}

        {tool === 'patch' && (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-[11.5px] text-[#F0B94B] font-medium mr-1">
              Click map to drop patch:
            </span>
            {QUICK_PATCH_CHOICES.map((k) => {
              const meta = PATCH_KIND_META[k];
              const active = patchBrushKind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => onPatchBrushKindChange(k)}
                  className={`h-6 px-2 rounded text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[#262216] border-[#D99B26] text-[#F4F3EE]'
                      : 'bg-[#161613] border-[#26251F] text-[#9E9B90] hover:text-[#F4F3EE]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {isMaskTool && (
          <div className="flex items-center gap-3 text-[11.5px] whitespace-nowrap">
            <span className="text-[#F0B94B] font-medium">
              {tool === 'erase' ? 'Erasing:' : 'Painting:'}
            </span>
            <select
              value={activeMaskId}
              onChange={(e) => onSelectMask(e.target.value)}
              className="h-6 px-2 rounded bg-[#161613] border border-[#2C2B25] text-[11.5px] text-[#F4F3EE] outline-none cursor-pointer"
            >
              {masks.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 text-[#9E9B90]">
              <span>Size</span>
              <input
                type="range"
                min={6}
                max={100}
                step={1}
                value={brush.size}
                onChange={(e) => onBrushChange({ size: parseInt(e.target.value, 10) })}
                className="ab-slider w-20"
              />
              <span className="font-mono tabular-nums text-[#E6E4DC] w-6 text-right">{brush.size}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[#9E9B90]">
              <span>Softness</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={brush.softness}
                onChange={(e) => onBrushChange({ softness: parseFloat(e.target.value) })}
                className="ab-slider w-16"
              />
              <span className="font-mono tabular-nums text-[#E6E4DC] w-8 text-right">
                {Math.round(brush.softness * 100)}%
              </span>
            </div>
          </div>
        )}

        {tool === 'pan' && (
          <div className="text-[11.5px] text-[#9E9B90] whitespace-nowrap">
            Drag to pan · Scroll wheel to zoom · Switch back to <button type="button" onClick={() => onToolChange('smart')} className="text-[#F0B94B] hover:underline cursor-pointer">Smart Click</button> to click map elements
          </div>
        )}

        {/* Right: Quick Undo if a smart click or mask stroke just ran */}
        <div className="flex items-center gap-2 shrink-0">
          {canUndoSmartAction && (
            <button
              type="button"
              onClick={onUndoSmartAction}
              className="h-6 px-2 rounded bg-[#1B1B17] hover:bg-[#27261F] border border-[#2F2E27] text-[11px] text-[#DFDDD4] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3 text-[#F0B94B]" />
              Undo Last Detection
            </button>
          )}
        </div>
      </div>
      )}

      {/* ==================== INTERACTIVE MAP STAGE ==================== */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setCursorUv(null);
          setHoverInfo(null);
          handlePointerUp();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={handleDrop}
        className={`relative flex-1 min-h-0 overflow-hidden flex items-center justify-center ${
          isPreviewMode || tool === 'pan' || spaceHeld
            ? 'cursor-grab active:cursor-grabbing'
            : drawingPathObjectId
            ? 'cursor-crosshair'
            : tool === 'smart'
            ? 'cursor-pointer'
            : 'cursor-crosshair'
        }`}
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.035) 1px, transparent 0)',
          backgroundSize: '20px 20px',
        }}
      >
        {/* Transformed Map Container */}
        <div
          className="relative shadow-[0_18px_60px_rgba(0,0,0,0.65)] border border-[#26251F]"
          style={{
            width: `${displayW}px`,
            height: `${displayH}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            willChange: 'transform',
          }}
        >
          {/* Isolated WebGL canvas mount */}
          <div ref={webglHostRef} className="w-full h-full" />

          {/* Pixel-aligned 2D overlay canvas */}
          <canvas
            ref={overlayCanvasRef}
            width={displayW}
            height={displayH}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Interactive Walking Path & Motion Guide Overlay (Edit Mode Only) */}
          {!isPreviewMode && activePathObject && activePathObject.visible && (
            <>
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-15"
              >
                {/* Custom Walking Path Polyline */}
                {activePathObject.motionMode === 'path' &&
                  (activePathObject.pathPoints?.length ?? 0) >= 2 && (
                    <>
                      <polyline
                        fill="none"
                        stroke="rgba(16, 16, 14, 0.85)"
                        strokeWidth="0.95"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={activePathObject.pathPoints!
                          .map((p) => `${p.u * 100},${p.v * 100}`)
                          .join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="#F0B94B"
                        strokeWidth="0.45"
                        strokeDasharray="1.4 1.0"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={activePathObject.pathPoints!
                          .map((p) => `${p.u * 100},${p.v * 100}`)
                          .join(' ')}
                      />
                      {activePathObject.pathLoop === 'loop' &&
                        activePathObject.pathPoints!.length >= 3 && (
                          <line
                            x1={
                              activePathObject.pathPoints![
                                activePathObject.pathPoints!.length - 1
                              ].u * 100
                            }
                            y1={
                              activePathObject.pathPoints![
                                activePathObject.pathPoints!.length - 1
                              ].v * 100
                            }
                            x2={activePathObject.pathPoints![0].u * 100}
                            y2={activePathObject.pathPoints![0].v * 100}
                            stroke="#F0B94B"
                            strokeOpacity="0.65"
                            strokeWidth="0.38"
                            strokeDasharray="1.1 1.1"
                          />
                        )}
                    </>
                  )}

                {/* Patrol Line Preview along Isometric Angle */}
                {activePathObject.motionMode === 'patrol' && (() => {
                  const line = Math.max(15, Math.min(40, lineAngleFromTilt(mapIsoAngle)));
                  const axis = patrolAxis(line, mapDimensions.width / Math.max(1, mapDimensions.height));
                  const dist = activePathObject.motionRadius ?? 0.12;
                  const dx = axis.du * dist * 100;
                  const dy = axis.dv * dist * 100;
                  const cx = activePathObject.u * 100;
                  const cy = activePathObject.v * 100;
                  return (
                    <line
                      x1={cx - dx}
                      y1={cy - dy}
                      x2={cx + dx}
                      y2={cy + dy}
                      stroke="#F0B94B"
                      strokeOpacity="0.8"
                      strokeWidth="0.42"
                      strokeDasharray="1.3 0.9"
                    />
                  );
                })()}

                {/* Isometric Oval Loop Preview */}
                {activePathObject.motionMode === 'circle' && (
                  <ellipse
                    cx={activePathObject.u * 100}
                    cy={activePathObject.v * 100}
                    rx={(activePathObject.motionRadius ?? 0.12) * 100}
                    ry={(activePathObject.motionRadius ?? 0.12) * 52}
                    fill="none"
                    stroke="#F0B94B"
                    strokeOpacity="0.8"
                    strokeWidth="0.4"
                    strokeDasharray="1.3 0.9"
                  />
                )}
              </svg>

              {/* Draggable Numbered Waypoint Nodes */}
              {activePathObject.motionMode === 'path' &&
                (activePathObject.pathPoints ?? []).map((pt, idx) => (
                  <button
                    key={`${activePathObject.id}-wp-${idx}`}
                    type="button"
                    data-viewport-interactive="true"
                    onPointerDown={(e) => handleWaypointPointerDown(e, activePathObject.id, idx)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    title={`Waypoint ${idx + 1} — Drag to move · Right-click to remove`}
                    style={{ left: `${pt.u * 100}%`, top: `${pt.v * 100}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#141411] border-2 border-[#F0B94B] text-[#F0B94B] text-[9.5px] font-mono font-bold flex items-center justify-center shadow-[0_0_10px_rgba(240,185,75,0.45)] hover:scale-115 transition-transform cursor-grab active:cursor-grabbing z-25"
                  >
                    {idx + 1}
                  </button>
                ))}
            </>
          )}

          {/* Interactive Placed Isometric Object Handles (Edit Mode Only) */}
          {!isPreviewMode &&
            objects.map((obj) => {
              if (!obj.visible) return null;
              const isSelected = obj.id === selectedObjectId;
              const widthPct = obj.scale * 100;
              const heightPct =
                obj.scale *
                (obj.naturalHeight / Math.max(1, obj.naturalWidth)) *
                mapAspect *
                obj.pitchCorrection *
                100;
              const match = evaluateIsoAngleMatch(obj.detectedAngleDeg, mapIsoAngle);

              return (
                <div
                  key={obj.id}
                  data-viewport-interactive="true"
                  onPointerDown={(e) => handleObjectPointerDown(e, obj)}
                  style={{
                    left: `${obj.u * 100}%`,
                    top: `${obj.v * 100}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    transform: `translate(-50%, -50%) rotate(${obj.rotationDeg}deg)`,
                  }}
                  title={`${obj.name} — Drag to move`}
                  className={`absolute cursor-move transition-colors ${
                    isSelected
                      ? 'border border-[#F0B94B] bg-[#F0B94B]/5 z-20'
                      : 'border border-transparent hover:border-[#F0B94B]/55 z-10'
                  }`}
                >
                  {isSelected && (
                    <>
                      {/* Floating Compact Header + Small Angle Warning */}
                      <div
                        data-viewport-interactive="true"
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{ transform: `rotate(${-obj.rotationDeg}deg)` }}
                        className="absolute -top-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141411]/95 border border-[#3B382D] shadow-lg whitespace-nowrap z-30"
                      >
                        <span className="text-[10.5px] font-medium text-[#F4F3EE] max-w-[110px] truncate">
                          {obj.name}
                        </span>
                        {!match.withinTolerance && (
                          <span
                            title={`Object detected at ~${obj.detectedAngleDeg.toFixed(1)}° vs ${mapIsoAngle.toFixed(1)}° map (more than 5° off)`}
                            className="flex items-center gap-1 text-[10px] text-amber-400 font-mono"
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Δ{match.deltaDeg.toFixed(1)}°
                          </span>
                        )}
                        {!match.withinTolerance && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateObject(obj.id, {
                                pitchCorrection: match.suggestedPitchCorrection,
                              })
                            }
                            className="px-1.5 py-0.5 rounded bg-[#2A2416] hover:bg-[#3A311D] border border-[#D99B26]/60 text-[9.5px] text-[#F0B94B] cursor-pointer"
                          >
                            Fit {mapIsoAngle.toFixed(0)}°
                          </button>
                        )}
                        <button
                          type="button"
                          title={
                            drawingPathObjectId === obj.id
                              ? 'Finish drawing walking path'
                              : 'Draw walking path on map'
                          }
                          onClick={() => {
                            if (drawingPathObjectId === obj.id) {
                              onSetDrawingPathObjectId(null);
                            } else {
                              onUpdateObject(obj.id, { motionMode: 'path' });
                              onSetDrawingPathObjectId(obj.id);
                            }
                          }}
                          className={`p-0.5 cursor-pointer ${
                            drawingPathObjectId === obj.id
                              ? 'text-[#F0B94B]'
                              : 'text-[#A8A59A] hover:text-[#F0B94B]'
                          }`}
                        >
                          <Route className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Flip horizontally"
                          onClick={() => onUpdateObject(obj.id, { flipX: !obj.flipX })}
                          className="p-0.5 text-[#A8A59A] hover:text-[#F0B94B] cursor-pointer"
                        >
                          <FlipHorizontal2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Delete object"
                          onClick={() => onDeleteObject(obj.id)}
                          className="p-0.5 text-[#A8A59A] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Bottom-right corner resize handle */}
                      <div
                        data-viewport-interactive="true"
                        onPointerDown={(e) => handleObjectResizeDown(e, obj)}
                        title="Drag corner to scale object"
                        className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-[2px] bg-[#F0B94B] border border-[#10100E] cursor-nwse-resize shadow"
                      />
                    </>
                  )}
                </div>
              );
            })}

          {/* Interactive Draggable Patch Pins directly on the Map (Hidden in Preview Mode) */}
          {!isPreviewMode &&
            showPatchPins &&
            patches.map((patch) => {
              const meta = PATCH_KIND_META[patch.kind];
              const isSelected = patch.id === selectedPatchId;
              return (
                <button
                  key={patch.id}
                  type="button"
                  data-viewport-interactive="true"
                  onPointerDown={(e) => handlePinPointerDown(e, patch)}
                  title={`${patch.label} — Drag to move, click to customize`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center transition-transform cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'w-7 h-7 bg-[#141411] border-2 border-[#F0B94B] scale-110 z-20 shadow-[0_0_16px_rgba(240,185,75,0.45)]'
                      : 'w-5.5 h-5.5 bg-[#12120F]/90 border border-white/30 hover:border-[#F0B94B] hover:scale-110 z-10'
                  }`}
                  style={{
                    left: `${patch.u * 100}%`,
                    top: `${patch.v * 100}%`,
                    color: meta.color,
                  }}
                >
                  <PatchIcon kind={patch.kind} className={isSelected ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                </button>
              );
            })}

          {/* Contextual On-Map Quick Action Popover for Selected Patch (Hidden in Preview Mode) */}
          {!isPreviewMode && showPatchPins && selectedPatch && (
            <div
              data-viewport-interactive="true"
              className="absolute z-30 w-[238px] bg-[#161613] border border-[#3B382D] rounded shadow-2xl p-2.5 space-y-2.5"
              style={
                selectedPatch.u > 0.52
                  ? {
                      right: `${Math.max(2, Math.min(68, (1 - selectedPatch.u) * 100 + 3.5))}%`,
                      top: `${
                        selectedPatch.v > 0.58
                          ? Math.max(3, selectedPatch.v * 100 - 34)
                          : Math.min(60, selectedPatch.v * 100 + 3.5)
                      }%`,
                    }
                  : {
                      left: `${Math.max(2, Math.min(66, selectedPatch.u * 100 + 3.5))}%`,
                      top: `${
                        selectedPatch.v > 0.58
                          ? Math.max(3, selectedPatch.v * 100 - 34)
                          : Math.min(60, selectedPatch.v * 100 + 3.5)
                      }%`,
                    }
              }
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#25241E]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: PATCH_KIND_META[selectedPatch.kind].color }}
                  />
                  <span className="text-[12px] font-semibold text-[#F4F3EE] truncate">
                    {selectedPatch.label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="Delete this patch"
                    onClick={() => onDeletePatch(selectedPatch.id)}
                    className="p-1 rounded text-[#8C897E] hover:text-rose-400 hover:bg-[#24231D] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Close quick menu"
                    onClick={() => onSelectPatch(null)}
                    className="p-1 rounded text-[#8C897E] hover:text-[#F4F3EE] hover:bg-[#24231D] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 1-Click Switch Patch Type (e.g., turn Lantern into Fire, or Smoke into Steam) */}
              <div className="grid grid-cols-4 gap-1">
                {QUICK_PATCH_CHOICES.map((k) => {
                  const m = PATCH_KIND_META[k];
                  const active = selectedPatch.kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() =>
                        onUpdatePatch(selectedPatch.id, { kind: k, label: m.label })
                      }
                      className={`py-1 rounded text-[10.5px] font-medium text-center transition-colors cursor-pointer border ${
                        active
                          ? 'bg-[#2A2416] border-[#D99B26] text-[#F0B94B]'
                          : 'bg-[#10100E] border-[#25241E] text-[#9E9B90] hover:text-[#F4F3EE]'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Patch Size & Softness */}
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#9E9B90]">Patch Size</span>
                  <span className="font-mono tabular-nums text-[#F0B94B]">
                    {Math.round(selectedPatch.radius * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.015}
                  max={0.22}
                  step={0.005}
                  value={selectedPatch.radius}
                  onChange={(e) =>
                    onUpdatePatch(selectedPatch.id, { radius: parseFloat(e.target.value) })
                  }
                  className="ab-slider w-full"
                />
              </div>
              <div className="text-[10.5px] text-[#7A776D]">
                Drag pin on map to reposition live
              </div>
            </div>
          )}

          {/* Live Smart Click Hover Tooltip right beside Cursor (Edit Mode Only) */}
          {!isPreviewMode &&
            !drawingPathObjectId &&
            tool === 'smart' &&
            hoverInfo &&
            cursorUv &&
            !selectedPatch &&
            !spaceHeld && (
            <div
              className="pointer-events-none absolute z-20 px-2.5 py-1.5 rounded bg-[#141411]/95 border border-[#3A372B] shadow-lg whitespace-nowrap"
              style={{
                left: `${Math.min(cursorUv.u * 100 + 2, 74)}%`,
                top: `${Math.max(2, cursorUv.v * 100 - 11)}%`,
              }}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F4F3EE]">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: hoverInfo.sampledHex }}
                />
                <span>{hoverInfo.label}</span>
              </div>
              <div className="text-[10.5px] text-[#D99B26] mt-0.5">
                {hoverInfo.actionHint}
              </div>
            </div>
          )}

          {/* Split-Screen Wipe Handle */}
          {compareMode === 2 && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#E5A932] pointer-events-none"
              style={{ left: `${splitX * 100}%` }}
            >
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-10 rounded bg-[#141411] border border-[#D99B26] flex items-center justify-center text-[#F0B94B] text-[10px] font-mono">
                ↔
              </div>
              <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-[#10100E]/85 text-[10px] text-[#C8C5BA] whitespace-nowrap">
                Original
              </span>
              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#10100E]/85 text-[10px] text-[#F0B94B] whitespace-nowrap">
                Animated
              </span>
            </div>
          )}
        </div>

        <MapAnglePill
          angle={mapAngle}
          open={angleOpen}
          onToggle={() => setAngleOpen((o) => !o)}
          onChange={onMapIsoAngleChange}
          onReset={onResetMapAngle}
        />

        {/* Bottom-Left Map Metadata (Hidden in Preview Mode for spotless presentation) */}
        {!isPreviewMode && (
          <div className="absolute bottom-2.5 left-3.5 pointer-events-none flex items-center gap-2 text-[11px] text-[#8A877C] bg-[#10100E]/85 px-2.5 py-1 rounded border border-[#24241E]">
            <span className="text-[#DFDDD4] font-medium">{mapName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {mapDimensions.width}×{mapDimensions.height}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{patches.length} patches</span>
            {objects.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{objects.length} objects</span>
              </>
            )}
          </div>
        )}

        {/* Active Walking Path Drawing Banner */}
        {!isPreviewMode && drawingPathObjectId && (
          <div
            data-viewport-interactive="true"
            className="absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-2 rounded bg-[#1E1A11] border border-[#D99B26] text-[12px] text-[#F4F3EE] flex items-center gap-3 shadow-xl z-40"
          >
            <Route className="w-3.5 h-3.5 text-[#F0B94B] shrink-0" />
            <span>
              Click map to plot walking waypoints · Drag numbers to adjust · Right-click node to remove
            </span>
            <button
              type="button"
              onClick={() => onSetDrawingPathObjectId(null)}
              className="px-2 py-0.5 rounded bg-[#D99B26] hover:bg-[#E5AA36] text-[#10100E] text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              Done
            </button>
          </div>
        )}

        {/* Non-blocking Smart Action / AI Feedback Banner */}
        {analysisBanner && !drawingPathObjectId && (
          <div
            data-viewport-interactive="true"
            className="absolute top-3 left-1/2 -translate-x-1/2 max-w-xl px-3.5 py-2 rounded bg-[#161613] border border-[#D99B26]/55 text-[12px] text-[#ECEAE2] flex items-center gap-3 shadow-lg z-30"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F0B94B] shrink-0" />
            <span className="truncate">{analysisBanner}</span>
            <button
              type="button"
              onClick={onDismissAnalysisBanner}
              className="text-[11px] text-[#9E9B90] hover:text-[#F4F3EE] shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Drag-and-Drop Overlay */}
        {isDraggingFile && (
          <div className="absolute inset-3 rounded border-2 border-dashed border-[#D99B26] bg-[#10100E]/90 flex flex-col items-center justify-center gap-2 pointer-events-none z-20">
            <Upload className="w-8 h-8 text-[#F0B94B]" />
            <p className="text-[14px] font-semibold text-[#F4F3EE]">
              Drop Isometric Map or Animated .GIF Sprite
            </p>
            <p className="text-[12px] text-[#9E9B90]">
              PNG, JPG, WebP load as map · Animated .GIF adds a walking sprite
            </p>
          </div>
        )}
      </div>
    </main>
  );
};
