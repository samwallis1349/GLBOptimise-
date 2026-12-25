import * as THREE from 'three';
import {
  DetectedRegion,
  EffectId,
  EffectInstance,
  EffectPatch,
  MaskChannelKey,
  MaskLayer,
  PatchKind,
} from '../types/animator';

const MASK_MAX_DIM = 1024;

const PATCH_KIND_TO_SLOT: Record<PatchKind, { atlas: number; comp: number }> = {
  water: { atlas: 0, comp: 0 },
  waterfall: { atlas: 0, comp: 1 },
  wind: { atlas: 0, comp: 3 },
  smoke: { atlas: 1, comp: 1 },
  steam: { atlas: 1, comp: 2 },
  fire: { atlas: 1, comp: 3 },
  window: { atlas: 2, comp: 0 },
  lantern: { atlas: 2, comp: 1 },
  torch: { atlas: 2, comp: 2 },
  magic: { atlas: 3, comp: 0 },
};

export class MaskManager {
  private width = 512;
  private height = 288;
  private canvases = new Map<string, HTMLCanvasElement>();
  private contexts = new Map<string, CanvasRenderingContext2D>();
  private undoStack = new Map<string, ImageData>();

  // 4 RGBA DataTextures packing up to 16 channels for the WebGL shader
  public atlasTextures: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];
  private atlasBuffers: [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  private dirty = true;

  constructor() {
    this.atlasBuffers = [
      new Uint8Array(this.width * this.height * 4),
      new Uint8Array(this.width * this.height * 4),
      new Uint8Array(this.width * this.height * 4),
      new Uint8Array(this.width * this.height * 4),
    ];
    this.atlasTextures = [
      this.createAtlasTexture(this.atlasBuffers[0]),
      this.createAtlasTexture(this.atlasBuffers[1]),
      this.createAtlasTexture(this.atlasBuffers[2]),
      this.createAtlasTexture(this.atlasBuffers[3]),
    ];
  }

  private createAtlasTexture(data: Uint8Array): THREE.DataTexture {
    const tex = new THREE.DataTexture(data, this.width, this.height, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = true;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  public resizeForAspect(imgWidth: number, imgHeight: number) {
    const aspect = Math.max(0.25, Math.min(4, imgWidth / Math.max(1, imgHeight)));
    const newW = aspect >= 1 ? MASK_MAX_DIM : Math.max(64, Math.round(MASK_MAX_DIM * aspect));
    const newH = aspect >= 1 ? Math.max(64, Math.round(MASK_MAX_DIM / aspect)) : MASK_MAX_DIM;

    if (newW === this.width && newH === this.height) return;

    const oldCanvases = new Map(this.canvases);
    this.width = newW;
    this.height = newH;
    this.canvases.clear();
    this.contexts.clear();
    this.undoStack.clear();

    for (const [id, oldCanvas] of oldCanvases.entries()) {
      const next = this.ensureMask(id);
      const ctx = this.contexts.get(id)!;
      ctx.drawImage(oldCanvas, 0, 0, newW, newH);
      this.canvases.set(id, next);
    }

    for (let i = 0; i < 4; i++) {
      this.atlasTextures[i].dispose();
      this.atlasBuffers[i] = new Uint8Array(this.width * this.height * 4);
      this.atlasTextures[i] = this.createAtlasTexture(this.atlasBuffers[i]);
    }
    this.dirty = true;
  }

  public getDimensions() {
    return { width: this.width, height: this.height };
  }

  public ensureMask(maskId: string): HTMLCanvasElement {
    let canvas = this.canvases.get(maskId);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = this.width;
      canvas.height = this.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.clearRect(0, 0, this.width, this.height);
      this.canvases.set(maskId, canvas);
      this.contexts.set(maskId, ctx);
    }
    return canvas;
  }

  public saveUndoPoint(maskId: string) {
    this.ensureMask(maskId);
    const ctx = this.contexts.get(maskId)!;
    this.undoStack.set(maskId, ctx.getImageData(0, 0, this.width, this.height));
  }

  public undoLastMaskEdit(maskId: string): boolean {
    const prev = this.undoStack.get(maskId);
    const ctx = this.contexts.get(maskId);
    if (!prev || !ctx) return false;
    ctx.putImageData(prev, 0, 0);
    this.undoStack.delete(maskId);
    this.dirty = true;
    return true;
  }

  public getMaskCanvas(maskId: string): HTMLCanvasElement | undefined {
    return this.canvases.get(maskId);
  }

  public clearMask(maskId: string) {
    this.ensureMask(maskId);
    this.saveUndoPoint(maskId);
    const ctx = this.contexts.get(maskId)!;
    ctx.clearRect(0, 0, this.width, this.height);
    this.dirty = true;
  }

  public clearAllMasks() {
    for (const ctx of this.contexts.values()) {
      ctx.clearRect(0, 0, this.width, this.height);
    }
    this.dirty = true;
  }

  public duplicateMask(sourceId: string, targetId: string) {
    const src = this.ensureMask(sourceId);
    this.ensureMask(targetId);
    const dstCtx = this.contexts.get(targetId)!;
    dstCtx.clearRect(0, 0, this.width, this.height);
    dstCtx.drawImage(src, 0, 0);
    this.dirty = true;
  }

  public deleteMask(maskId: string) {
    this.canvases.delete(maskId);
    this.contexts.delete(maskId);
    this.undoStack.delete(maskId);
    this.dirty = true;
  }

  public paintStroke(
    maskId: string,
    u: number,
    v: number,
    prevU: number | null,
    prevV: number | null,
    brushRadiusPx: number,
    softness: number,
    strength: number,
    erase: boolean
  ) {
    this.ensureMask(maskId);
    const ctx = this.contexts.get(maskId)!;

    const x1 = u * this.width;
    const y1 = v * this.height;
    const x0 = prevU !== null ? prevU * this.width : x1;
    const y0 = prevV !== null ? prevV * this.height : y1;

    const dist = Math.hypot(x1 - x0, y1 - y0);
    const radius = Math.max(2, (brushRadiusPx / 100) * Math.min(this.width, this.height) * 0.22);
    const step = Math.max(1.5, radius * 0.25);
    const steps = Math.max(1, Math.ceil(dist / step));

    ctx.save();
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';

    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 1 : i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;

      const innerStop = Math.max(0.01, 1 - softness * 0.92);
      const grad = ctx.createRadialGradient(cx, cy, radius * innerStop * 0.5, cx, cy, radius);
      const alpha = Math.min(1, Math.max(0.05, strength));
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(innerStop, `rgba(255,255,255,${alpha * 0.7})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    this.dirty = true;
  }

  public stampEllipse(
    maskId: string,
    cxNorm: number,
    cyNorm: number,
    rxNorm: number,
    ryNorm: number,
    softness = 0.45,
    alpha = 0.95
  ) {
    this.ensureMask(maskId);
    const ctx = this.contexts.get(maskId)!;
    const cx = cxNorm * this.width;
    const cy = cyNorm * this.height;
    const rx = Math.max(3, rxNorm * this.width);
    const ry = Math.max(3, ryNorm * this.height);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const inner = Math.max(0.05, 1 - softness);
    const grad = ctx.createRadialGradient(0, 0, rx * inner * 0.45, 0, 0, rx);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(inner, `rgba(255,255,255,${alpha * 0.75})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.dirty = true;
  }

  public stampPolygon(maskId: string, polygon: number[][], featherPx = 8, alpha = 0.92) {
    if (polygon.length < 3) return;
    this.ensureMask(maskId);
    const ctx = this.contexts.get(maskId)!;
    ctx.save();
    if (featherPx > 0) {
      ctx.filter = `blur(${featherPx}px)`;
    }
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(polygon[0][0] * this.width, polygon[0][1] * this.height);
    for (let i = 1; i < polygon.length; i++) {
      ctx.lineTo(polygon[i][0] * this.width, polygon[i][1] * this.height);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.dirty = true;
  }

  public writeAlphaArray(maskId: string, alphaMap: Uint8Array, srcW: number, srcH: number, blurPx = 2) {
    this.ensureMask(maskId);
    const tmp = document.createElement('canvas');
    tmp.width = srcW;
    tmp.height = srcH;
    const tCtx = tmp.getContext('2d')!;
    const imgData = tCtx.createImageData(srcW, srcH);
    const d = imgData.data;
    for (let i = 0; i < alphaMap.length; i++) {
      const a = alphaMap[i];
      const idx = i * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
    tCtx.putImageData(imgData, 0, 0);

    const ctx = this.contexts.get(maskId)!;
    ctx.save();
    ctx.clearRect(0, 0, this.width, this.height);
    if (blurPx > 0) {
      ctx.filter = `blur(${blurPx}px)`;
    }
    ctx.drawImage(tmp, 0, 0, this.width, this.height);
    ctx.restore();
    this.dirty = true;
  }

  /**
   * Additively merges a flood-filled region (e.g. a clicked pond or tree) onto an existing mask
   * while saving an undo point first.
   */
  public mergeAlphaArray(maskId: string, alphaMap: Uint8Array, srcW: number, srcH: number, blurPx = 2) {
    this.ensureMask(maskId);
    this.saveUndoPoint(maskId);

    const tmp = document.createElement('canvas');
    tmp.width = srcW;
    tmp.height = srcH;
    const tCtx = tmp.getContext('2d')!;
    const imgData = tCtx.createImageData(srcW, srcH);
    const d = imgData.data;
    for (let i = 0; i < alphaMap.length; i++) {
      const a = alphaMap[i];
      const idx = i * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
    tCtx.putImageData(imgData, 0, 0);

    const ctx = this.contexts.get(maskId)!;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    if (blurPx > 0) {
      ctx.filter = `blur(${blurPx}px)`;
    }
    ctx.drawImage(tmp, 0, 0, this.width, this.height);
    ctx.restore();
    this.dirty = true;
  }

  public applyDetectedRegions(regions: DetectedRegion[]) {
    // Broad area masks only; point hotspots (lanterns, torches, windows, fire, smoke)
    // are rendered crisply via HabitatGlowBuffer & interactive EffectPatches without coarse double-stamping.
    const categoryToMaskId: Record<string, string[]> = {
      water: ['mask-water', 'mask-river'],
      waterfall: ['mask-waterfall'],
      trees: ['mask-foliage'],
      vegetation: ['mask-grass', 'mask-foliage'],
      buildings: ['mask-buildings'],
      windows: [],
      lanterns: [],
      chimneys: [],
      sky: ['mask-sky'],
      ground: ['mask-grass'],
      roads: [],
    };

    for (const region of regions) {
      const targets = categoryToMaskId[region.category] ?? [];
      for (const maskId of targets) {
        if (region.polygon && region.polygon.length >= 3) {
          this.stampPolygon(maskId, region.polygon, 5, Math.min(1, region.confidence + 0.15));
        } else {
          this.stampEllipse(
            maskId,
            region.cx,
            region.cy,
            Math.max(0.02, region.rx),
            Math.max(0.02, region.ry),
            region.category === 'windows' || region.category === 'lanterns' ? 0.55 : 0.4,
            Math.min(1, region.confidence + 0.15)
          );
        }
      }
    }
    this.dirty = true;
  }

  public computeMaskBounds(maskId: string): { x: number; y: number; w: number; h: number } | null {
    const ctx = this.contexts.get(maskId);
    if (!ctx) return null;
    const data = ctx.getImageData(0, 0, this.width, this.height).data;
    let minX = this.width;
    let minY = this.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < this.height; y += 2) {
      for (let x = 0; x < this.width; x += 2) {
        const a = data[(y * this.width + x) * 4 + 3];
        if (a > 24) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    return {
      x: minX / this.width,
      y: minY / this.height,
      w: (maxX - minX) / this.width,
      h: (maxY - minY) / this.height,
    };
  }

  public markDirty() {
    this.dirty = true;
  }

  /**
   * Packs masks + live interactive EffectPatches into the 4 RGBA DataTextures consumed by the WebGL shader.
   */
  public syncAtlases(
    masks: MaskLayer[],
    effects: Record<EffectId, EffectInstance>,
    patches: EffectPatch[] = [],
    force = false
  ): boolean {
    if (!this.dirty && !force) return false;

    const channelToEffect: Array<{ atlas: number; comp: number; channel: MaskChannelKey; effectId?: EffectId }> = [
      { atlas: 0, comp: 0, channel: 'water', effectId: 'water-animation' },
      { atlas: 0, comp: 1, channel: 'waterfall', effectId: 'waterfalls' },
      { atlas: 0, comp: 2, channel: 'river', effectId: 'river-flow' },
      { atlas: 0, comp: 3, channel: 'foliage', effectId: 'trees-foliage' },

      { atlas: 1, comp: 0, channel: 'grass', effectId: 'grass-movement' },
      { atlas: 1, comp: 1, channel: 'smoke', effectId: 'smoke' },
      { atlas: 1, comp: 2, channel: 'steam', effectId: 'steam' },
      { atlas: 1, comp: 3, channel: 'fire', effectId: 'fire' },

      { atlas: 2, comp: 0, channel: 'windows', effectId: 'window-lights' },
      { atlas: 2, comp: 1, channel: 'lanterns', effectId: 'lanterns' },
      { atlas: 2, comp: 2, channel: 'torches', effectId: 'torches' },
      { atlas: 2, comp: 3, channel: 'streetLights', effectId: 'street-lights' },

      { atlas: 3, comp: 0, channel: 'magic', effectId: 'magical-glow' },
      { atlas: 3, comp: 1, channel: 'sky', effectId: 'sky-replacement' },
      { atlas: 3, comp: 2, channel: 'buildings' },
      { atlas: 3, comp: 3, channel: 'custom', effectId: 'flickering-lights' },
    ];

    const pixelCount = this.width * this.height;
    for (let i = 0; i < 4; i++) {
      this.atlasBuffers[i].fill(0);
    }

    const maskById = new Map(masks.map((m) => [m.id, m]));

    for (const slot of channelToEffect) {
      let targetMaskId: string | undefined;
      if (slot.effectId && effects[slot.effectId]) {
        targetMaskId = effects[slot.effectId].maskId;
      }
      if (!targetMaskId || !this.canvases.has(targetMaskId)) {
        targetMaskId = masks.find((m) => m.channel === slot.channel)?.id;
      }
      if (!targetMaskId) continue;

      const maskObj = maskById.get(targetMaskId);
      if (!maskObj) continue;

      const ctx = this.contexts.get(targetMaskId);
      if (!ctx) continue;

      const imgData = ctx.getImageData(0, 0, this.width, this.height).data;
      const dst = this.atlasBuffers[slot.atlas];
      const comp = slot.comp;
      for (let p = 0; p < pixelCount; p++) {
        dst[p * 4 + comp] = imgData[p * 4 + 3];
      }
    }

    // Composite live interactive EffectPatches cleanly on top (non-destructive!)
    // Point light patches (lantern, torch, window, magic) are rendered with Habitat's 2x 3-layer
    // additive glow + #night-relight buffer so they are never double-lit in the mask atlas.
    const aspect = this.width / Math.max(1, this.height);
    for (const patch of patches) {
      if (
        patch.kind === 'lantern' ||
        patch.kind === 'torch' ||
        patch.kind === 'window' ||
        patch.kind === 'magic'
      ) {
        continue;
      }
      const slot = PATCH_KIND_TO_SLOT[patch.kind];
      if (!slot) continue;
      const dst = this.atlasBuffers[slot.atlas];
      const comp = slot.comp;

      const cx = patch.u * this.width;
      const cy = patch.v * this.height;
      const rx = Math.max(4, patch.radius * this.width);
      const ry = Math.max(4, patch.radius * this.height * aspect * 0.72); // subtle isometric perspective ellipse!
      const minX = Math.max(0, Math.floor(cx - rx));
      const maxX = Math.min(this.width - 1, Math.ceil(cx + rx));
      const minY = Math.max(0, Math.floor(cy - ry));
      const maxY = Math.min(this.height - 1, Math.ceil(cy + ry));
      const soft = Math.max(0.15, Math.min(0.95, patch.softness));

      for (let y = minY; y <= maxY; y++) {
        const dy = (y - cy) / ry;
        const dy2 = dy * dy;
        for (let x = minX; x <= maxX; x++) {
          const dx = (x - cx) / rx;
          const dist = Math.sqrt(dx * dx + dy2);
          if (dist >= 1) continue;
          const inner = 1 - soft;
          const falloff =
            dist <= inner ? 1 : Math.max(0, 1 - (dist - inner) / Math.max(0.01, soft));
          const smooth = falloff * falloff * (3 - 2 * falloff);
          const val = Math.round(smooth * 255);
          const idx = (y * this.width + x) * 4 + comp;
          if (val > dst[idx]) dst[idx] = val;
        }
      }
    }

    for (let i = 0; i < 4; i++) {
      this.atlasTextures[i].needsUpdate = true;
    }

    this.dirty = false;
    return true;
  }

  /**
   * Renders colored mask regions & crisp dashed boundaries onto a 2D overlay canvas.
   */
  public renderVisualOverlay(
    targetCtx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    masks: MaskLayer[],
    activeMaskId: string,
    showAllMasks: boolean,
    highlightEditing: boolean
  ) {
    targetCtx.clearRect(0, 0, viewW, viewH);
    const masksToDraw = showAllMasks
      ? masks.filter((m) => m.visible)
      : highlightEditing
      ? masks.filter((m) => m.id === activeMaskId)
      : [];

    if (masksToDraw.length === 0) return;

    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = this.width;
    tintCanvas.height = this.height;
    const tCtx = tintCanvas.getContext('2d')!;

    for (const mask of masksToDraw) {
      const src = this.canvases.get(mask.id);
      if (!src) continue;
      const isSelected = mask.id === activeMaskId;

      tCtx.clearRect(0, 0, this.width, this.height);
      tCtx.globalCompositeOperation = 'source-over';
      tCtx.drawImage(src, 0, 0);
      tCtx.globalCompositeOperation = 'source-in';
      tCtx.fillStyle = mask.color;
      tCtx.fillRect(0, 0, this.width, this.height);

      targetCtx.save();
      targetCtx.globalAlpha = isSelected ? Math.min(0.45, mask.opacity + 0.12) : mask.opacity * 0.55;
      targetCtx.drawImage(tintCanvas, 0, 0, viewW, viewH);
      targetCtx.restore();

      // Draw crisp bounding outline when selected or editing
      if (isSelected) {
        const bounds = this.computeMaskBounds(mask.id);
        if (bounds && bounds.w > 0.005 && bounds.h > 0.005) {
          targetCtx.save();
          targetCtx.strokeStyle = mask.color;
          targetCtx.lineWidth = 1.5;
          targetCtx.setLineDash([5, 4]);
          targetCtx.strokeRect(
            bounds.x * viewW,
            bounds.y * viewH,
            bounds.w * viewW,
            bounds.h * viewH
          );
          targetCtx.setLineDash([]);
          targetCtx.fillStyle = '#10100ED9';
          const label = mask.name;
          targetCtx.font = '600 11px "Plus Jakarta Sans", sans-serif';
          const tw = targetCtx.measureText(label).width + 12;
          const lx = Math.max(4, bounds.x * viewW);
          const ly = Math.max(20, bounds.y * viewH - 6);
          targetCtx.fillRect(lx, ly - 14, tw, 18);
          targetCtx.fillStyle = mask.color;
          targetCtx.fillText(label, lx + 6, ly - 2);
          targetCtx.restore();
        }
      }
    }
  }

  public dispose() {
    for (const tex of this.atlasTextures) {
      tex.dispose();
    }
    this.canvases.clear();
    this.contexts.clear();
  }
}
