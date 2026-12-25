import * as THREE from 'three';
import { EffectId, EffectInstance, EffectPatch, PatchKind } from '../types/animator';

const LIGHT_PATCH_KINDS = new Set<PatchKind>(['fire', 'torch', 'lantern', 'window', 'magic']);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 255,
      parseInt(clean[1] + clean[1], 16) || 180,
      parseInt(clean[2] + clean[2], 16) || 80,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 255,
      parseInt(clean.slice(2, 4), 16) || 180,
      parseInt(clean.slice(4, 6), 16) || 80,
    ];
  }
  return [255, 180, 80];
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${Math.max(0, Math.min(1, a)).toFixed(4)})`;
}

function patchKindToEffectId(kind: PatchKind): EffectId {
  switch (kind) {
    case 'fire':
      return 'fire';
    case 'torch':
      return 'torches';
    case 'lantern':
      return 'lanterns';
    case 'window':
      return 'window-lights';
    case 'magic':
      return 'magical-glow';
    default:
      return 'lanterns';
  }
}

function numParam(inst: EffectInstance | undefined, key: string, fallback: number): number {
  if (!inst) return fallback;
  const v = inst.params[key];
  return typeof v === 'number' ? v : fallback;
}

/**
 * Habitat buildGlow.js equivalent:
 * Subtracts unlit map from paired lit map per pixel (max(0, lit - unlit))
 * to extract a pure "light-only" glow texture (black where unlit, real painted glow where lit).
 * Alpha stores luminance for #night-relight punch-through.
 */
export function buildPairedGlowTexture(
  unlitImg: HTMLImageElement,
  litImg: HTMLImageElement
): { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement } {
  const w = Math.min(2048, unlitImg.naturalWidth || unlitImg.width || 1280);
  const h = Math.min(2048, unlitImg.naturalHeight || unlitImg.height || 720);

  const unlitCanvas = document.createElement('canvas');
  unlitCanvas.width = w;
  unlitCanvas.height = h;
  const unlitCtx = unlitCanvas.getContext('2d', { willReadFrequently: true })!;
  unlitCtx.drawImage(unlitImg, 0, 0, w, h);
  const unlitData = unlitCtx.getImageData(0, 0, w, h).data;

  const litCanvas = document.createElement('canvas');
  litCanvas.width = w;
  litCanvas.height = h;
  const litCtx = litCanvas.getContext('2d', { willReadFrequently: true })!;
  litCtx.drawImage(litImg, 0, 0, w, h);
  const litData = litCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImgData = outCtx.createImageData(w, h);
  const out = outImgData.data;

  // Noise threshold suppresses subtle JPG compression noise while keeping real painted light pools
  const noiseFloor = 7;

  for (let i = 0; i < out.length; i += 4) {
    const dr = Math.max(0, litData[i] - unlitData[i] - noiseFloor);
    const dg = Math.max(0, litData[i + 1] - unlitData[i + 1] - noiseFloor);
    const db = Math.max(0, litData[i + 2] - unlitData[i + 2] - noiseFloor);

    // Slight boost back to full dynamic range after subtracting noiseFloor
    const r = Math.min(255, Math.round(dr * 1.06));
    const g = Math.min(255, Math.round(dg * 1.06));
    const b = Math.min(255, Math.round(db * 1.06));
    const relight = Math.min(255, Math.round(Math.max(r, g, b) * 1.35));

    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = relight;
  }

  outCtx.putImageData(outImgData, 0, 0);

  const texture = new THREE.CanvasTexture(outCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return { texture, canvas: outCanvas };
}

/**
 * Habitat drawGlow.js + LightLayer.js + AmbientLayer.js (#night-relight) procedural renderer.
 * Paints 3-layer physical additive point lights at 2x resolution:
 *   1. Elliptical isometric floor pool (2:1 perspective ground puddle)
 *   2. Soft atmospheric halo around fixture
 *   3. Bright white-hot bulb core
 * Plus a dedicated #night-relight punch-through canvas so illuminated ground reveals its true colors at night!
 */
export class HabitatGlowBuffer {
  public readonly glowTexture: THREE.CanvasTexture;
  public readonly bloomTexture: THREE.CanvasTexture;
  public readonly relightTexture: THREE.CanvasTexture;

  private glowCanvas: HTMLCanvasElement;
  private glowCtx: CanvasRenderingContext2D;
  private bloomCanvas: HTMLCanvasElement;
  private bloomCtx: CanvasRenderingContext2D;
  private relightCanvas: HTMLCanvasElement;
  private relightCtx: CanvasRenderingContext2D;

  private width = 1024;
  private height = 576;
  private lastSignature = '';
  private lastRenderTime = -999;

  // Smooth per-light 0.35s fade envelopes (keyed by patch id)
  private fadeLevels = new Map<string, number>();

  constructor(isSoftwareGl: boolean) {
    this.width = isSoftwareGl ? 640 : 1280;
    this.height = isSoftwareGl ? 360 : 720;

    this.glowCanvas = document.createElement('canvas');
    this.glowCanvas.width = this.width;
    this.glowCanvas.height = this.height;
    this.glowCtx = this.glowCanvas.getContext('2d')!;

    // Half-res bloom buffer for silky SVG-like Gaussian bloom
    this.bloomCanvas = document.createElement('canvas');
    this.bloomCanvas.width = Math.max(256, Math.round(this.width * 0.5));
    this.bloomCanvas.height = Math.max(144, Math.round(this.height * 0.5));
    this.bloomCtx = this.bloomCanvas.getContext('2d')!;

    this.relightCanvas = document.createElement('canvas');
    this.relightCanvas.width = Math.max(256, Math.round(this.width * 0.5));
    this.relightCanvas.height = Math.max(144, Math.round(this.height * 0.5));
    this.relightCtx = this.relightCanvas.getContext('2d')!;

    // Always fill with opaque black (#000000, alpha=255) so WebGL never un-premultiplies low-alpha edge pixels
    this.fillOpaqueBlack();

    this.glowTexture = this.makeTex(this.glowCanvas, true);
    this.bloomTexture = this.makeTex(this.bloomCanvas, true);
    this.relightTexture = this.makeTex(this.relightCanvas, false);
  }

  private fillOpaqueBlack() {
    this.glowCtx.globalCompositeOperation = 'source-over';
    this.glowCtx.fillStyle = '#000000';
    this.glowCtx.fillRect(0, 0, this.glowCanvas.width, this.glowCanvas.height);

    this.bloomCtx.globalCompositeOperation = 'source-over';
    this.bloomCtx.filter = 'none';
    this.bloomCtx.fillStyle = '#000000';
    this.bloomCtx.fillRect(0, 0, this.bloomCanvas.width, this.bloomCanvas.height);

    this.relightCtx.globalCompositeOperation = 'source-over';
    this.relightCtx.fillStyle = '#000000';
    this.relightCtx.fillRect(0, 0, this.relightCanvas.width, this.relightCanvas.height);
  }

  private makeTex(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  public resizeForAspect(imgWidth: number, imgHeight: number, isSoftwareGl: boolean) {
    const maxDim = isSoftwareGl ? 640 : 1440;
    const aspect = Math.max(0.25, Math.min(4, imgWidth / Math.max(1, imgHeight)));
    const newW = aspect >= 1 ? maxDim : Math.max(256, Math.round(maxDim * aspect));
    const newH = aspect >= 1 ? Math.max(256, Math.round(maxDim / aspect)) : maxDim;

    if (newW === this.width && newH === this.height) return;
    this.width = newW;
    this.height = newH;

    this.glowCanvas.width = newW;
    this.glowCanvas.height = newH;
    this.bloomCanvas.width = Math.max(256, Math.round(newW * 0.5));
    this.bloomCanvas.height = Math.max(144, Math.round(newH * 0.5));
    this.relightCanvas.width = Math.max(256, Math.round(newW * 0.5));
    this.relightCanvas.height = Math.max(144, Math.round(newH * 0.5));
    this.fillOpaqueBlack();
    this.lastSignature = '';
  }

  /**
   * Re-renders procedural point-light pools, halos, white-hot cores, bloom, and #night-relight punch-through.
   */
  public update(
    patches: EffectPatch[],
    effects: Record<EffectId, EffectInstance>,
    timeSec: number,
    loopPhase: number,
    usePeriodic: boolean,
    darkness: number,
    autoNightBoost: boolean,
    lightScheduleSeed: number,
    bloomStrength: number
  ) {
    const lightPatches = patches.filter((p) => LIGHT_PATCH_KINDS.has(p.kind));

    // Skip work if there are no light patches and buffers are already cleared to opaque black
    if (lightPatches.length === 0) {
      if (this.lastSignature !== 'empty') {
        this.fillOpaqueBlack();
        this.glowTexture.needsUpdate = true;
        this.bloomTexture.needsUpdate = true;
        this.relightTexture.needsUpdate = true;
        this.lastSignature = 'empty';
      }
      return;
    }

    // Throttle tiny redundant redraws only if time hasn't moved (deterministic bake always passes distinct timeSec)
    const dt = Math.abs(timeSec - this.lastRenderTime);
    const sig = `${lightPatches.length}:${lightPatches.map((p) => `${p.id},${p.u.toFixed(3)},${p.v.toFixed(3)},${p.radius.toFixed(3)},${p.kind},${p.color}`).join('|')}:${bloomStrength.toFixed(2)}`;
    if (dt < 0.0005 && sig === this.lastSignature) {
      return;
    }
    const stepDt = Math.min(0.1, Math.max(0.016, dt));
    this.lastRenderTime = timeSec;
    this.lastSignature = sig;

    const gCtx = this.glowCtx;
    const rCtx = this.relightCtx;
    const w = this.width;
    const h = this.height;
    const rw = this.relightCanvas.width;
    const rh = this.relightCanvas.height;
    const minDim = Math.min(w, h);
    const rMinDim = Math.min(rw, rh);

    // Opaque black base (#000000, alpha=255) prevents Canvas2D->WebGL un-premultiplication color explosions!
    gCtx.globalCompositeOperation = 'source-over';
    gCtx.fillStyle = '#000000';
    gCtx.fillRect(0, 0, w, h);
    gCtx.globalCompositeOperation = 'lighter'; // plus-lighter physical additive light

    rCtx.globalCompositeOperation = 'source-over';
    rCtx.fillStyle = '#000000';
    rCtx.fillRect(0, 0, rw, rh);
    rCtx.globalCompositeOperation = 'lighter';

    // Habitat daylight dimming -> night brightening curve (subtle in daylight, luminous at sunset/night)
    const daylightGain = autoNightBoost ? 0.24 + darkness * 0.88 : 0.52 + darkness * 0.52;

    const activeIds = new Set<string>();

    for (let i = 0; i < lightPatches.length; i++) {
      const p = lightPatches[i];
      activeIds.add(p.id);
      const effId = patchKindToEffectId(p.kind);
      const inst = effects[effId];
      const enabled = inst ? inst.enabled : true;

      // Smooth 0.35s fade envelope per individual light (Habitat LightLayer.js)
      const targetFade = enabled ? 1 : 0;
      const prevFade = this.fadeLevels.get(p.id) ?? targetFade;
      const fadeRate = stepDt / 0.35;
      const fade =
        Math.abs(targetFade - prevFade) <= fadeRate
          ? targetFade
          : prevFade + Math.sign(targetFade - prevFade) * fadeRate;
      this.fadeLevels.set(p.id, fade);

      if (fade <= 0.005) continue;

      const intensity = numParam(inst, 'intensity', 1.15);
      const glowRadiusMul = numParam(inst, 'glowRadius', 0.6);
      const flickerSpeed = numParam(inst, 'flickerSpeed', p.kind === 'torch' || p.kind === 'fire' ? 1.8 : 0.65);
      const randomTiming = numParam(inst, 'randomTiming', 0.3);

      // Deterministic per-light phase from patch coordinates & seed
      const hash = Math.sin(p.u * 127.1 + p.v * 311.7 + lightScheduleSeed * 19.3) * 43758.5453;
      const seedPhase = (hash - Math.floor(hash)) * Math.PI * 2;
      const ang = usePeriodic
        ? loopPhase * Math.PI * 2 * Math.max(1, Math.round(flickerSpeed * 2))
        : timeSec * flickerSpeed * 2.6;

      let flicker = 1.0;
      if (p.kind === 'fire' || p.kind === 'torch') {
        flicker =
          0.84 +
          0.14 * Math.sin(ang * 2.0 + seedPhase) +
          0.08 * Math.cos(ang * 3.7 + seedPhase * 1.9);
      } else if (p.kind === 'magic') {
        flicker = 0.78 + 0.22 * Math.sin(ang + seedPhase);
      } else if (p.kind === 'window') {
        // Gentle per-window schedule with smooth fade
        const sched = 0.5 + 0.5 * Math.sin((usePeriodic ? loopPhase * Math.PI * 2 : timeSec * 0.45) + seedPhase);
        const onMix = randomTiming > 0.05 ? Math.min(1, Math.max(0, (sched - randomTiming * 0.32) * 5.0)) : 1;
        flicker = (0.35 + 0.65 * onMix) * (0.94 + 0.06 * Math.sin(ang + seedPhase));
      } else {
        flicker = 0.92 + 0.08 * Math.sin(ang + seedPhase);
      }

      const [r, g, b] = hexToRgb(p.color || '#FFBA52');
      const power = Math.min(1.4, fade * intensity * flicker * daylightGain);
      const cx = p.u * w;
      const cy = p.v * h;
      const baseR = Math.max(10, p.radius * minDim * (0.55 + glowRadiusMul * 0.72));

      // ---- 1. ELLIPTICAL ISOMETRIC FLOOR POOL (casts realistic light onto ground below fixture) ----
      const poolOffsetY = p.kind === 'window' ? baseR * 0.38 : baseR * 0.48;
      const poolRx = baseR * (p.kind === 'window' ? 1.4 : 1.72);
      const poolRy = poolRx * 0.52; // 2:1 isometric ellipse!

      gCtx.save();
      gCtx.translate(cx, cy + poolOffsetY);
      gCtx.scale(1, poolRy / Math.max(1, poolRx));
      const poolGrad = gCtx.createRadialGradient(0, 0, 0, 0, 0, poolRx);
      poolGrad.addColorStop(0, rgba(r, g, b, 0.28 * power));
      poolGrad.addColorStop(0.35, rgba(r, g, b, 0.14 * power));
      poolGrad.addColorStop(0.7, rgba(r, g, b, 0.04 * power));
      poolGrad.addColorStop(1, rgba(r, g, b, 0));
      gCtx.fillStyle = poolGrad;
      gCtx.beginPath();
      gCtx.arc(0, 0, poolRx, 0, Math.PI * 2);
      gCtx.fill();
      gCtx.restore();

      // ---- 2. SOFT ATMOSPHERIC HALO (around the lamp/torch/crystal itself) ----
      const haloR = baseR * 1.12;
      const haloGrad = gCtx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
      haloGrad.addColorStop(0, rgba(r, g, b, 0.44 * power));
      haloGrad.addColorStop(0.32, rgba(r, g, b, 0.2 * power));
      haloGrad.addColorStop(0.68, rgba(r, g, b, 0.05 * power));
      haloGrad.addColorStop(1, rgba(r, g, b, 0));
      gCtx.fillStyle = haloGrad;
      gCtx.beginPath();
      gCtx.arc(cx, cy, haloR, 0, Math.PI * 2);
      gCtx.fill();

      // ---- 3. BRIGHT WHITE-HOT BULB / FLAME CORE ----
      const coreR = Math.max(3.5, baseR * 0.24);
      const coreGrad = gCtx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
      coreGrad.addColorStop(0, rgba(255, 252, 244, 0.78 * power));
      coreGrad.addColorStop(0.42, rgba(Math.min(255, r + 65), Math.min(255, g + 60), Math.min(255, b + 55), 0.36 * power));
      coreGrad.addColorStop(1, rgba(r, g, b, 0));
      gCtx.fillStyle = coreGrad;
      gCtx.beginPath();
      gCtx.arc(cx, cy, coreR, 0, Math.PI * 2);
      gCtx.fill();

      // ---- 4. #night-relight PUNCH-THROUGH HOLE (reveals true ground colors under light at night!) ----
      const rcx = p.u * rw;
      const rcy = p.v * rh;
      const rBase = Math.max(8, p.radius * rMinDim * (0.75 + glowRadiusMul * 0.95));
      const rPoolRx = rBase * 2.15;
      const rPoolRy = rPoolRx * 0.55;

      // Ground elliptical punch-through
      rCtx.save();
      rCtx.translate(rcx, rcy + rBase * 0.48);
      rCtx.scale(1, rPoolRy / Math.max(1, rPoolRx));
      const relPool = rCtx.createRadialGradient(0, 0, 0, 0, 0, rPoolRx);
      relPool.addColorStop(0, `rgba(255,255,255,${Math.min(1, 0.92 * fade * intensity).toFixed(3)})`);
      relPool.addColorStop(0.5, `rgba(255,255,255,${Math.min(1, 0.48 * fade * intensity).toFixed(3)})`);
      relPool.addColorStop(1, 'rgba(255,255,255,0)');
      rCtx.fillStyle = relPool;
      rCtx.beginPath();
      rCtx.arc(0, 0, rPoolRx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();

      // Fixture halo punch-through
      const relHalo = rCtx.createRadialGradient(rcx, rcy, 0, rcx, rcy, rBase * 1.25);
      relHalo.addColorStop(0, `rgba(255,255,255,${Math.min(1, 0.95 * fade * intensity).toFixed(3)})`);
      relHalo.addColorStop(0.55, `rgba(255,255,255,${Math.min(1, 0.42 * fade * intensity).toFixed(3)})`);
      relHalo.addColorStop(1, 'rgba(255,255,255,0)');
      rCtx.fillStyle = relHalo;
      rCtx.beginPath();
      rCtx.arc(rcx, rcy, rBase * 1.25, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Prune deleted light ids
    for (const id of this.fadeLevels.keys()) {
      if (!activeIds.has(id)) this.fadeLevels.delete(id);
    }

    // ---- 5. SOFT GAUSSIAN BLOOM PASS (Habitat SVG feGaussianBlur + screen equivalent over opaque black) ----
    const bCtx = this.bloomCtx;
    const bw = this.bloomCanvas.width;
    const bh = this.bloomCanvas.height;
    bCtx.save();
    bCtx.globalCompositeOperation = 'source-over';
    bCtx.filter = 'none';
    bCtx.fillStyle = '#000000';
    bCtx.fillRect(0, 0, bw, bh);
    if (bloomStrength > 0.01) {
      bCtx.filter = `blur(${Math.round(5 + bloomStrength * 8)}px)`;
      bCtx.drawImage(this.glowCanvas, 0, 0, bw, bh);
    }
    bCtx.restore();

    this.glowTexture.needsUpdate = true;
    this.bloomTexture.needsUpdate = true;
    this.relightTexture.needsUpdate = true;
  }

  public dispose() {
    this.glowTexture.dispose();
    this.bloomTexture.dispose();
    this.relightTexture.dispose();
  }
}
