import { lineAngleFromTilt } from '../../../src/shared/image/mapAngle.js';
import * as THREE from 'three';
import {
  DayNightSettings,
  DepthLayer,
  EffectId,
  EffectInstance,
  EffectPatch,
  IsometricObject,
  MaskLayer,
  PreviewQuality,
  TimelineState,
} from '../types/animator';
import {
  DecodedGifSprite,
  DecodedSpriteFrame,
  evaluateSpritePose,
} from './gifSpriteDecoder';
import { buildPairedGlowTexture, HabitatGlowBuffer } from './habitatGlow';
import { MaskManager } from './MaskManager';
import { createParticleSystems, ParticleLayerHandles } from './particleSystems';
import {
  ISO_OBJECT_FRAGMENT_SHADER,
  ISO_OBJECT_VERTEX_SHADER,
  LOOP_CROSSFADE_FRAGMENT_SHADER,
  WORLD_COMPOSITE_FRAGMENT_SHADER,
  WORLD_COMPOSITE_VERTEX_SHADER,
} from './worldShaders';

export interface RenderSnapshotState {
  effects: Record<EffectId, EffectInstance>;
  masks: MaskLayer[];
  patches: EffectPatch[];
  objects: IsometricObject[];
  mapIsoAngle?: number;
  dayNight: DayNightSettings;
  timeline: TimelineState;
  compareMode: 0 | 1 | 2; // 0 animated, 1 original, 2 split
  splitX: number;
  quality: PreviewQuality;
}

function depthToFloat(layer: DepthLayer): number {
  if (layer === 'behind') return 0;
  if (layer === 'mid') return 1;
  return 2;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function numParam(inst: EffectInstance, key: string, fallback: number): number {
  const v = inst.params[key];
  return typeof v === 'number' ? v : fallback;
}

function strParam(inst: EffectInstance, key: string, fallback: string): string {
  const v = inst.params[key];
  return typeof v === 'string' ? v : fallback;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class WorldRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.OrthographicCamera;
  public readonly maskManager: MaskManager;
  public readonly isSoftwareGl: boolean;

  private compositeMaterial: THREE.ShaderMaterial;
  private compositeMesh: THREE.Mesh;
  private particles: ParticleLayerHandles;
  private baseTexture: THREE.Texture | null = null;
  private baseImage: HTMLImageElement | null = null;
  private imageWidth = 1280;
  private imageHeight = 720;

  // Habitat 2x procedural point-light glow + bloom + #night-relight buffer & optional paired lit-unlit diff texture
  private habitatGlow: HabitatGlowBuffer;
  private pairedGlowTexture: THREE.Texture | null = null;
  private emptyBlackTex: THREE.DataTexture;

  // Dual offscreen targets + blend pass for seamless End -> Start frame crossfading
  private rtA: THREE.WebGLRenderTarget | null = null;
  private rtB: THREE.WebGLRenderTarget | null = null;
  private crossfadeScene: THREE.Scene;
  private crossfadeMaterial: THREE.ShaderMaterial;
  private crossfadeMesh: THREE.Mesh;

  // User-placed isometric objects & animated GIF sprites rendered inside WebGL for lighting, depth & baked export
  private objectsGroup: THREE.Group;
  private sharedObjGeo: THREE.PlaneGeometry;
  private objectMeshes = new Map<
    string,
    {
      mesh: THREE.Mesh;
      mat: THREE.ShaderMaterial;
      tex: THREE.Texture;
      url: string;
      frames?: DecodedSpriteFrame[];
      totalDurationMs?: number;
      frameCanvas?: HTMLCanvasElement;
      frameCtx?: CanvasRenderingContext2D;
      lastFrameIdx?: number;
      /** Set once the scene has listed this object. Until then it is waiting for React, not deleted. */
      placed?: boolean;
    }
  >();

  // Reusable instances to prevent per-frame GC
  private readonly tmpColor = new THREE.Color();
  private readonly tmpBufferSize = new THREE.Vector2();

  constructor(canvas?: HTMLCanvasElement) {
    this.isSoftwareGl = detectSoftwareGl();
    this.maskManager = new MaskManager();
    this.habitatGlow = new HabitatGlowBuffer(this.isSoftwareGl);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x10100e, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
    this.camera.position.set(0, 0, 1);

    // 1x1 dark fallback texture until map loads
    const fallbackTex = new THREE.DataTexture(new Uint8Array([16, 16, 14, 255]), 1, 1);
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.needsUpdate = true;
    this.baseTexture = fallbackTex;

    this.emptyBlackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.emptyBlackTex.colorSpace = THREE.SRGBColorSpace;
    this.emptyBlackTex.needsUpdate = true;

    const uniforms: Record<string, THREE.IUniform> = {
      uBaseMap: { value: this.baseTexture },
      uMaskAtlas0: { value: this.maskManager.atlasTextures[0] },
      uMaskAtlas1: { value: this.maskManager.atlasTextures[1] },
      uMaskAtlas2: { value: this.maskManager.atlasTextures[2] },
      uMaskAtlas3: { value: this.maskManager.atlasTextures[3] },
      uHabitatGlowMap: { value: this.habitatGlow.glowTexture },
      uHabitatBloomMap: { value: this.habitatGlow.bloomTexture },
      uNightRelightMap: { value: this.habitatGlow.relightTexture },
      uPairedGlowMap: { value: this.emptyBlackTex },
      uHabitatLight: { value: new THREE.Vector4(0, 1.0, 0.65, 1.0) },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uMapSize: { value: new THREE.Vector2(1280, 720) },
      uIsoAngleRad: { value: -0.46 },
      uTime: { value: 0 },
      uLoopPhase: { value: 0 },
      uLoopDuration: { value: 8 },
      uSeamless: { value: 1 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },

      uWaterA: { value: new THREE.Vector4(0, 1, 0.5, 0.5) },
      uWaterB: { value: new THREE.Vector4(2.35, 0.8, 0.5, 0) },
      uWaterfallA: { value: new THREE.Vector4(0, 1.8, 0.75, 0.5) },
      uWaterfallB: { value: new THREE.Vector4(0.6, 1.57, 1, 0) },
      uRiverA: { value: new THREE.Vector4(0, 1.3, 0.6, 0.45) },
      uRiverB: { value: new THREE.Vector4(2.5, 0.5, 0, 0) },

      uWindA: { value: new THREE.Vector4(0, 0.6, 0.45, 1) },
      uWindB: { value: new THREE.Vector4(0.4, 0.85, 0, 1) },
      uGrass: { value: new THREE.Vector4(0, 0.45, 1.3, 0.5) },

      uSmokeA: { value: new THREE.Vector4(0, 0.65, 1.0, 0.5) },
      uSmokeB: { value: new THREE.Vector4(0.6, 0.55, 2, 0) },
      uSmokeColor: { value: new THREE.Color('#D6D4CC') },

      uSteamA: { value: new THREE.Vector4(0, 0.55, 1.4, 0.4) },
      uSteamB: { value: new THREE.Vector4(0.5, 0.45, 2, 0) },

      uFireA: { value: new THREE.Vector4(0, 0.9, 1.6, 0.7) },
      uFireB: { value: new THREE.Vector4(0.65, 2, 0, 0) },
      uFireColor: { value: new THREE.Color('#FF7B29') },

      uWindowA: { value: new THREE.Vector4(0, 1.15, 0.52, 0.3) },
      uWindowB: { value: new THREE.Vector4(0.45, 1, 1, 0) },
      uWindowColor: { value: new THREE.Color('#FFBA52') },

      uLanternA: { value: new THREE.Vector4(0, 1.25, 0.65, 0.75) },
      uLanternB: { value: new THREE.Vector4(0.2, 2, 0, 0) },
      uLanternColor: { value: new THREE.Color('#FFA63D') },

      uTorchA: { value: new THREE.Vector4(0, 1.3, 0.6, 1.85) },
      uTorchB: { value: new THREE.Vector4(0.55, 3, 0, 0) },
      uTorchColor: { value: new THREE.Color('#FF7D2E') },

      uStreetA: { value: new THREE.Vector4(0, 1.2, 0.7, 0.15) },
      uStreetB: { value: new THREE.Vector4(0.35, 4, 1, 0) },
      uStreetColor: { value: new THREE.Color('#FFD27A') },

      uFlickerA: { value: 0 ? new THREE.Vector4() : new THREE.Vector4(0, 1.1, 0.55, 2.6) },
      uFlickerB: { value: new THREE.Vector4(0.62, 5, 0, 0) },
      uFlickerColor: { value: new THREE.Color('#7CE8FF') },

      uMagicA: { value: new THREE.Vector4(0, 1.25, 0.72, 0.9) },
      uMagicB: { value: new THREE.Vector4(0.45, 2, 0, 0) },
      uMagicColor: { value: new THREE.Color('#5EEAD4') },

      uLightRaysA: { value: new THREE.Vector4(0, 0.42, 0.48, 0.55) },
      uLightRaysB: { value: new THREE.Vector4(0.6, 2, 0, 0) },
      uLightRaysColor: { value: new THREE.Color('#FFE09E') },

      uClouds: { value: new THREE.Vector4(0, 0.45, 0.7, 0.28) },
      uCloudsB: { value: new THREE.Vector4(1.15, 2, 0, 0) },
      uFogA: { value: new THREE.Vector4(0, 0.42, 0.6, 0.65) },
      uFogB: { value: new THREE.Vector4(0, 0, 0, 0) },
      uFogColor: { value: new THREE.Color('#B9C7D4') },
      uMistA: { value: new THREE.Vector4(0, 0.38, 0.55, 0.72) },
      uMistB: { value: new THREE.Vector4(1, 0, 0, 0) },
      uMistColor: { value: new THREE.Color('#DCE8F2') },

      uDayNightA: { value: new THREE.Vector4(14.5, 0.85, 0.62, 0.68) },
      uDayNightB: { value: new THREE.Vector4(1, 1, 0.12, 1) },
      uSunset: { value: new THREE.Vector4(0, 0.72, 0.65, 0) },
      uSunsetColor: { value: new THREE.Color('#F9733C') },
      uSky: { value: new THREE.Vector4(0, 0, 0.8, 0.8) },
      uBg: { value: new THREE.Vector4(0, 0, 0.75, 0) },
      uGradingA: { value: new THREE.Vector4(0, 0, 1.04, 1.05) },
      uGradingB: { value: new THREE.Vector4(0.05, 0.18, 0, 0) },
      uToneAdjust: { value: new THREE.Vector2(0, 0) },
    };

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: WORLD_COMPOSITE_VERTEX_SHADER,
      fragmentShader: WORLD_COMPOSITE_FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.compositeMesh = new THREE.Mesh(quadGeo, this.compositeMaterial);
    this.compositeMesh.renderOrder = 0;
    this.scene.add(this.compositeMesh);

    this.particles = createParticleSystems(this.maskManager.atlasTextures[3]);
    this.scene.add(this.particles.group);

    this.objectsGroup = new THREE.Group();
    this.sharedObjGeo = new THREE.PlaneGeometry(2, 2);
    this.scene.add(this.objectsGroup);

    // Fullscreen crossfade compositor for End -> Start seamless frame blending
    this.crossfadeScene = new THREE.Scene();
    this.crossfadeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTexA: { value: null },
        uTexB: { value: null },
        uBlend: { value: 0 },
      },
      vertexShader: WORLD_COMPOSITE_VERTEX_SHADER,
      fragmentShader: LOOP_CROSSFADE_FRAGMENT_SHADER,
      depthWrite: false,
      depthTest: false,
    });
    this.crossfadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.crossfadeMaterial);
    this.crossfadeScene.add(this.crossfadeMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private sampleCornerBgColor(img: CanvasImageSource): THREE.Color {
    try {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 4;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return new THREE.Color(1, 1, 1);
      ctx.drawImage(img, 0, 0, 4, 4);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return new THREE.Color(d[0] / 255, d[1] / 255, d[2] / 255);
    } catch {
      return new THREE.Color(1, 1, 1);
    }
  }

  private createObjectMeshEntry(
    tex: THREE.Texture,
    bgCol: THREE.Color
  ): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uMap: { value: tex },
        uCenterNdc: { value: new THREE.Vector2(0, 0) },
        uHalfSizeHeightUnits: { value: new THREE.Vector2(0.2, 0.2) },
        uMapAspect: { value: 1.77 },
        uRotRad: { value: 0 },
        uFlipX: { value: 0 },
        uZDepth: { value: 0.04 },
        uOpacity: { value: 1 },
        uRemoveBg: { value: 0 },
        uBgKeyColor: { value: bgCol },
        uCompareMode: { value: 0 },
        uSplitX: { value: 0.5 },
        uDayNightA: { value: new THREE.Vector4(14.5, 0.85, 0.62, 0.68) },
        uToneAdjust: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: ISO_OBJECT_VERTEX_SHADER,
      fragmentShader: ISO_OBJECT_FRAGMENT_SHADER,
    });

    const mesh = new THREE.Mesh(this.sharedObjGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.objectsGroup.add(mesh);
    return { mesh, mat };
  }

  public registerObjectImage(id: string, img: HTMLImageElement, url: string) {
    const existing = this.objectMeshes.get(id);
    if (existing) {
      this.objectsGroup.remove(existing.mesh);
      existing.mat.dispose();
      existing.tex.dispose();
      this.objectMeshes.delete(id);
    }

    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const bgCol = this.sampleCornerBgColor(img);
    const { mesh, mat } = this.createObjectMeshEntry(tex, bgCol);
    this.objectMeshes.set(id, { mesh, mat, tex, url });
  }

  /**
   * Registers an animated .gif sprite (or procedural multi-frame walking sprite) backed by
   * a single reusable CanvasTexture that switches walk frames deterministically with timeline time.
   */
  public registerAnimatedSprite(id: string, sprite: DecodedGifSprite, url: string) {
    const existing = this.objectMeshes.get(id);
    if (existing) {
      this.objectsGroup.remove(existing.mesh);
      existing.mat.dispose();
      existing.tex.dispose();
      this.objectMeshes.delete(id);
    }

    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = Math.max(1, sprite.width);
    frameCanvas.height = Math.max(1, sprite.height);
    const frameCtx = frameCanvas.getContext('2d')!;
    if (sprite.frames[0]) {
      frameCtx.drawImage(sprite.frames[0].canvas, 0, 0);
    }

    const tex = new THREE.CanvasTexture(frameCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const bgCol = sprite.frames[0]
      ? this.sampleCornerBgColor(sprite.frames[0].canvas)
      : new THREE.Color(1, 1, 1);
    const { mesh, mat } = this.createObjectMeshEntry(tex, bgCol);

    this.objectMeshes.set(id, {
      mesh,
      mat,
      tex,
      url,
      frames: sprite.frames,
      totalDurationMs: sprite.totalDurationMs,
      frameCanvas,
      frameCtx,
      lastFrameIdx: 0,
    });
  }

  private syncIsometricObjects(
    objects: IsometricObject[],
    compareMode: number,
    splitX: number,
    dayNightA: THREE.Vector4,
    toneAdjust: THREE.Vector2,
    timeSec: number,
    loopPhase: number,
    duration: number,
    usePeriodicMath: boolean,
    mapIsoAngleDeg: number
  ) {
    const activeIds = new Set(objects.map((o) => o.id));
    for (const [id, entry] of this.objectMeshes.entries()) {
      if (activeIds.has(id)) {
        entry.placed = true;
      } else if (!entry.placed) {
        entry.mesh.visible = false; // just registered: dropping it here would lose a GIF's frames
      } else {
        this.objectsGroup.remove(entry.mesh);
        entry.mat.dispose();
        entry.tex.dispose();
        this.objectMeshes.delete(id);
      }
    }

    const mapAspect = this.imageWidth / Math.max(1, this.imageHeight);

    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      const entry = this.objectMeshes.get(obj.id);
      if (!entry) {
        // Lazily load static texture if not pre-registered
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => this.registerObjectImage(obj.id, img, obj.url);
        img.src = obj.url;
        continue;
      }

      entry.mesh.visible = obj.visible;
      if (!obj.visible) continue;

      const pose = evaluateSpritePose(
        obj,
        timeSec,
        loopPhase,
        duration,
        usePeriodicMath,
        mapIsoAngleDeg,
        mapAspect,
        entry.frames,
        entry.totalDurationMs
      );

      // Update animated GIF sprite frame only when frame index changes
      if (
        entry.frames &&
        entry.frames.length > 1 &&
        entry.frameCanvas &&
        entry.frameCtx &&
        pose.frameIndex !== entry.lastFrameIdx
      ) {
        entry.frameCtx.clearRect(0, 0, entry.frameCanvas.width, entry.frameCanvas.height);
        entry.frameCtx.drawImage(entry.frames[pose.frameIndex].canvas, 0, 0);
        entry.tex.needsUpdate = true;
        entry.lastFrameIdx = pose.frameIndex;
      }

      const objHOverW = obj.naturalHeight / Math.max(1, obj.naturalWidth);
      const hw = obj.scale * mapAspect;
      const hh = hw * objHOverW * obj.pitchCorrection;

      const u = entry.mat.uniforms;
      u.uCenterNdc.value.set(pose.u * 2 - 1, 1 - pose.v * 2);
      u.uHalfSizeHeightUnits.value.set(hw, hh);
      u.uMapAspect.value = mapAspect;
      u.uRotRad.value = degToRad(-obj.rotationDeg);
      u.uFlipX.value = pose.flipX ? 1 : 0;
      u.uOpacity.value = obj.opacity;
      u.uRemoveBg.value = obj.removeSolidBg ? 1 : 0;
      u.uCompareMode.value = compareMode;
      u.uSplitX.value = splitX;
      u.uDayNightA.value.copy(dayNightA);
      u.uToneAdjust.value.copy(toneAdjust);

      // Depth ordering relative to particles + natural isometric Y-sorting within layer
      const baseOrder = obj.depthLayer === 'behind' ? 1 : obj.depthLayer === 'mid' ? 4 : 10;
      entry.mesh.renderOrder = baseOrder + pose.v * 0.5 + i * 0.001;
    }
  }

  private ensureCrossfadeTargets(width: number, height: number) {
    const safeW = Math.max(64, Math.round(width));
    const safeH = Math.max(64, Math.round(height));
    if (this.rtA && this.rtB && this.rtA.width === safeW && this.rtA.height === safeH) {
      return;
    }
    this.rtA?.dispose();
    this.rtB?.dispose();
    const opts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      colorSpace: THREE.NoColorSpace,
    };
    this.rtA = new THREE.WebGLRenderTarget(safeW, safeH, opts);
    this.rtB = new THREE.WebGLRenderTarget(safeW, safeH, opts);
  }

  public setBaseImage(img: HTMLImageElement) {
    this.baseImage = img;
    this.imageWidth = img.naturalWidth || img.width || 1280;
    this.imageHeight = img.naturalHeight || img.height || 720;

    if (this.baseTexture) {
      this.baseTexture.dispose();
    }

    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    this.baseTexture = tex;
    this.compositeMaterial.uniforms.uBaseMap.value = tex;
    this.compositeMaterial.uniforms.uMapSize.value.set(this.imageWidth, this.imageHeight);

    // Clear any paired lit-map diff texture from a previous base map
    this.setPairedLitImage(null);

    this.maskManager.resizeForAspect(this.imageWidth, this.imageHeight);
    this.habitatGlow.resizeForAspect(this.imageWidth, this.imageHeight, this.isSoftwareGl);
    this.rebindMaskAtlases();
  }

  /**
   * Habitat buildGlow.js: extracts a pure light-only glow texture by subtracting (lit - unlit).
   */
  public setPairedLitImage(litImg: HTMLImageElement | null) {
    if (this.pairedGlowTexture) {
      this.pairedGlowTexture.dispose();
      this.pairedGlowTexture = null;
    }
    if (litImg && this.baseImage) {
      const { texture } = buildPairedGlowTexture(this.baseImage, litImg);
      this.pairedGlowTexture = texture;
      this.compositeMaterial.uniforms.uPairedGlowMap.value = texture;
    } else {
      this.compositeMaterial.uniforms.uPairedGlowMap.value = this.emptyBlackTex;
    }
  }

  private rebindMaskAtlases() {
    this.compositeMaterial.uniforms.uMaskAtlas0.value = this.maskManager.atlasTextures[0];
    this.compositeMaterial.uniforms.uMaskAtlas1.value = this.maskManager.atlasTextures[1];
    this.compositeMaterial.uniforms.uMaskAtlas2.value = this.maskManager.atlasTextures[2];
    this.compositeMaterial.uniforms.uMaskAtlas3.value = this.maskManager.atlasTextures[3];
    for (const pts of [
      this.particles.stars,
      this.particles.shootingStars,
      this.particles.rain,
      this.particles.snow,
      this.particles.fireflies,
      this.particles.leaves,
      this.particles.dust,
    ]) {
      pts.material.uniforms.uMaskAtlas3.value = this.maskManager.atlasTextures[3];
    }
  }

  public getImageDimensions() {
    return { width: this.imageWidth, height: this.imageHeight };
  }

  public setRenderSize(width: number, height: number, quality: PreviewQuality, zoom = 1) {
    const safeW = Math.max(64, Math.round(width));
    const safeH = Math.max(64, Math.round(height));
    const baseDpr = this.isSoftwareGl
      ? 1
      : quality === 'draft'
      ? Math.min(window.devicePixelRatio || 1, 1)
      : Math.min(window.devicePixelRatio || 1, 2);

    // Habitat dynamic zoom fit: rescale WebGL drawing buffer up to 2x native map resolution as you zoom in
    const zoomScale = this.isSoftwareGl || quality === 'draft' ? 1 : Math.min(2, Math.max(1, zoom));
    const maxW = Math.min(4096, Math.max(safeW, this.imageWidth * 2));
    const maxH = Math.min(4096, Math.max(safeH, this.imageHeight * 2));
    const clampedRatio = Math.min(
      baseDpr * zoomScale,
      maxW / Math.max(1, safeW),
      maxH / Math.max(1, safeH)
    );
    const effectiveRatio = Math.max(1, clampedRatio);

    this.renderer.setPixelRatio(effectiveRatio);
    this.renderer.setSize(safeW, safeH, false);
    this.compositeMaterial.uniforms.uResolution.value.set(safeW * effectiveRatio, safeH * effectiveRatio);
  }

  private isEffectActiveAt(inst: EffectInstance, phase: number): number {
    if (!inst.enabled) return 0;
    const start = Math.min(inst.startTime, inst.endTime);
    const end = Math.max(inst.startTime, inst.endTime);
    if (start <= 0.001 && end >= 0.999) return 1;
    // Soft 4% fade in/out at clip edges
    const fade = 0.04;
    if (phase < start || phase > end) return 0;
    const fadeIn = start > 0.001 ? Math.min(1, (phase - start) / fade) : 1;
    const fadeOut = end < 0.999 ? Math.min(1, (end - phase) / fade) : 1;
    return Math.min(fadeIn, fadeOut);
  }

  public applyStateAndRender(state: RenderSnapshotState, timeSec: number, pixelScale = 1) {
    const { effects, masks, patches, timeline } = state;

    this.maskManager.syncAtlases(masks, effects, patches);
    this.rebindMaskAtlases();

    const duration = Math.max(1, timeline.duration);
    const wrappedTime = ((timeSec % duration) + duration) % duration;
    const loopPhase = wrappedTime / duration;
    const blendFrac =
      timeline.seamlessLoop && timeline.loopCrossfade > 0.01
        ? Math.min(0.45, Math.max(0.05, timeline.loopCrossfade))
        : 0;

    if (blendFrac > 0) {
      const tailStart = 1 - blendFrac;
      if (loopPhase < tailStart) {
        // Single pass at evalTime = wrappedTime + duration (strictly positive; Frame 0 = duration)
        this.renderScenePass(state, wrappedTime + duration, loopPhase, false, pixelScale, null);
      } else {
        // End -> Start seamless crossfade: dissolve outgoing tail (wrappedTime + duration)
        // smoothly into incoming pre-roll (wrappedTime -> approaches duration = Frame 0!)
        const u = Math.max(0, Math.min(1, (loopPhase - tailStart) / blendFrac));
        const smoothWeight = u * u * (3 - 2 * u);

        this.renderer.getDrawingBufferSize(this.tmpBufferSize);
        this.ensureCrossfadeTargets(this.tmpBufferSize.x, this.tmpBufferSize.y);

        this.renderScenePass(state, wrappedTime + duration, loopPhase, false, pixelScale, this.rtA);
        this.renderScenePass(state, wrappedTime, loopPhase, false, pixelScale, this.rtB);

        this.crossfadeMaterial.uniforms.uTexA.value = this.rtA!.texture;
        this.crossfadeMaterial.uniforms.uTexB.value = this.rtB!.texture;
        this.crossfadeMaterial.uniforms.uBlend.value = smoothWeight;

        this.renderer.setRenderTarget(null);
        this.renderer.render(this.crossfadeScene, this.camera);
      }
      return;
    }

    this.renderScenePass(state, timeSec, loopPhase, timeline.seamlessLoop, pixelScale, null);
  }

  private renderScenePass(
    state: RenderSnapshotState,
    timeSec: number,
    loopPhase: number,
    usePeriodicMath: boolean,
    pixelScale: number,
    target: THREE.WebGLRenderTarget | null
  ) {
    const { effects, dayNight, timeline, compareMode, splitX } = state;
    const duration = Math.max(1, timeline.duration);
    const seamlessVal = usePeriodicMath ? 1 : 0;

    const u = this.compositeMaterial.uniforms;
    u.uTime.value = timeSec;
    u.uLoopPhase.value = loopPhase;
    u.uLoopDuration.value = duration;
    u.uSeamless.value = seamlessVal;
    u.uCompareMode.value = compareMode;
    u.uSplitX.value = splitX;

    // Effective Time-of-Day (supports auto-cycling across loop or transitionDuration)
    const dnEffect = effects['day-night-cycle'];
    let effectiveTod = dayNight.timeOfDay;
    if (dayNight.autoCycle || dnEffect.enabled) {
      const cycleDur = Math.max(2, dayNight.transitionDuration);
      if (timeline.seamlessLoop) {
        effectiveTod = (dayNight.timeOfDay + loopPhase * 24) % 24;
      } else {
        effectiveTod = (dayNight.timeOfDay + (timeSec / cycleDur) * 24) % 24;
      }
    }

    // Compute smooth Habitat darkness factor (0 = bright midday, 1 = deep night) for automatic daylight dimming -> night brightening
    const todMod = ((effectiveTod % 24) + 24) % 24;
    const wMorning = Math.exp(-Math.pow((todMod - 6.8) / 2.2, 2));
    const wDay = Math.exp(-Math.pow((todMod - 13.0) / 3.8, 2));
    const wSunset = Math.exp(-Math.pow((todMod - 18.6) / 1.9, 2));
    const nightDist = Math.min(Math.abs(todMod - 24), Math.min(Math.abs(todMod), Math.abs(todMod - 0.5)));
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const rawNight = Math.min(1, smoothstep(5.5, 1.8, nightDist) + smoothstep(19.5, 22.0, todMod));
    const normTod = Math.max(0.001, wMorning + wDay + wSunset + rawNight);
    const darkness = Math.min(1, (rawNight + wSunset * 0.55) / normTod);

    // Sync Habitat isometric shimmer angle (defaults to Habitat's -0.46 rad, adapts cleanly to mapIsoAngle)
    const isoDeg = lineAngleFromTilt(state.mapIsoAngle ?? 29.8);
    u.uIsoAngleRad.value = -degToRad(Math.max(15, Math.min(40, isoDeg)));

    // Update Habitat 2x procedural glow (3-layer pools + halos + cores), bloom, and #night-relight buffer
    const bloomStrength = dayNight.lightBloom ?? 0.65;
    const nightRelightEnabled = dayNight.nightRelight !== false ? 1 : 0;
    const pairedGlowIntensity = dayNight.pairedGlowIntensity ?? 1.0;
    this.habitatGlow.update(
      state.patches,
      effects,
      timeSec,
      loopPhase,
      usePeriodicMath,
      darkness,
      dayNight.windowLightsAutoOn || dayNight.streetLampsAutoOn,
      timeline.lightScheduleSeed,
      bloomStrength
    );
    u.uHabitatLight.value.set(
      this.pairedGlowTexture ? 1 : 0,
      pairedGlowIntensity,
      bloomStrength,
      nightRelightEnabled
    );

    // Water
    const water = effects['water-animation'];
    const wVis = this.isEffectActiveAt(water, loopPhase);
    u.uWaterA.value.set(
      wVis > 0.01 ? 1 : 0,
      numParam(water, 'speed', 1),
      numParam(water, 'flowStrength', 0.48) * wVis,
      numParam(water, 'rippleAmount', 0.55) * wVis
    );
    u.uWaterB.value.set(
      degToRad(numParam(water, 'direction', 135)),
      numParam(water, 'transparency', 0.78) * wVis,
      numParam(water, 'reflectionIntensity', 0.58) * wVis,
      0
    );

    // Waterfall
    const wf = effects['waterfalls'];
    const wfVis = this.isEffectActiveAt(wf, loopPhase);
    u.uWaterfallA.value.set(
      wfVis > 0.01 ? 1 : 0,
      numParam(wf, 'speed', 1.8),
      numParam(wf, 'foamIntensity', 0.75) * wfVis,
      numParam(wf, 'turbulence', 0.52)
    );
    u.uWaterfallB.value.set(
      numParam(wf, 'mistSpray', 0.65) * wfVis,
      degToRad(numParam(wf, 'angle', 90)),
      depthToFloat(wf.depthLayer),
      0
    );

    // River
    const river = effects['river-flow'];
    const rVis = this.isEffectActiveAt(river, loopPhase);
    u.uRiverA.value.set(
      rVis > 0.01 ? 1 : 0,
      numParam(river, 'speed', 1.35),
      numParam(river, 'flowStrength', 0.62) * rVis,
      numParam(river, 'rippleAmount', 0.44) * rVis
    );
    u.uRiverB.value.set(
      degToRad(numParam(river, 'direction', 145)),
      numParam(river, 'reflectionIntensity', 0.5) * rVis,
      0,
      0
    );

    // Wind & Foliage
    const wind = effects['wind'];
    const trees = effects['trees-foliage'];
    const windVis = this.isEffectActiveAt(wind, loopPhase);
    const treesVis = this.isEffectActiveAt(trees, loopPhase);
    const windDirDeg = windVis > 0 ? numParam(wind, 'direction', 35) : numParam(trees, 'direction', 30);
    u.uWindA.value.set(
      windVis > 0.01 ? 1 : 0,
      degToRad(windDirDeg),
      numParam(wind, 'strength', 0.45) * windVis,
      numParam(wind, 'speed', 1.0)
    );
    u.uWindB.value.set(
      Math.max(numParam(wind, 'randomness', 0.42), numParam(trees, 'randomness', 0.55)),
      numParam(wind, 'affectedArea', 0.85),
      numParam(trees, 'strength', 0.48) * treesVis,
      numParam(trees, 'speed', 1.0)
    );

    // Grass
    const grass = effects['grass-movement'];
    const grVis = this.isEffectActiveAt(grass, loopPhase);
    u.uGrass.value.set(
      grVis > 0.01 ? 1 : 0,
      numParam(grass, 'strength', 0.45) * grVis,
      numParam(grass, 'speed', 1.3),
      numParam(grass, 'randomness', 0.5)
    );

    // Smoke
    const smoke = effects['smoke'];
    const smVis = this.isEffectActiveAt(smoke, loopPhase);
    u.uSmokeA.value.set(
      smVis > 0.01 ? 1 : 0,
      numParam(smoke, 'density', 0.65),
      numParam(smoke, 'riseSpeed', 1.0),
      numParam(smoke, 'spread', 0.52)
    );
    u.uSmokeB.value.set(
      numParam(smoke, 'opacity', 0.62) * smVis,
      numParam(smoke, 'turbulence', 0.58),
      depthToFloat(smoke.depthLayer),
      0
    );
    this.tmpColor.set(strParam(smoke, 'color', '#D6D4CC'));
    u.uSmokeColor.value.copy(this.tmpColor);

    // Steam
    const steam = effects['steam'];
    const stVis = this.isEffectActiveAt(steam, loopPhase);
    u.uSteamA.value.set(
      stVis > 0.01 ? 1 : 0,
      numParam(steam, 'density', 0.55),
      numParam(steam, 'riseSpeed', 1.4),
      numParam(steam, 'spread', 0.42)
    );
    u.uSteamB.value.set(
      numParam(steam, 'opacity', 0.48) * stVis,
      numParam(steam, 'turbulence', 0.45),
      depthToFloat(steam.depthLayer),
      0
    );

    // Fire
    const fire = effects['fire'];
    const fiVis = this.isEffectActiveAt(fire, loopPhase);
    u.uFireA.value.set(
      fiVis > 0.01 ? 1 : 0,
      numParam(fire, 'intensity', 0.9) * fiVis,
      numParam(fire, 'speed', 1.6),
      numParam(fire, 'turbulence', 0.7)
    );
    u.uFireB.value.set(numParam(fire, 'glowRadius', 0.65), depthToFloat(fire.depthLayer), 0, 0);
    u.uFireColor.value.set(strParam(fire, 'color', '#FF7B29'));

    // Lighting — Windows, Lanterns, Torches, Street Lights, Flickering Lights, Magical Glow
    const nightPresence =
      effectiveTod >= 18.0 || effectiveTod <= 6.2 ? 1.0 : 0.0;

    const win = effects['window-lights'];
    const winVis = this.isEffectActiveAt(win, loopPhase);
    const winEnabled = winVis > 0.01 || (dayNight.windowLightsAutoOn && nightPresence > 0.5);
    u.uWindowA.value.set(
      winEnabled ? 1 : 0,
      numParam(win, 'intensity', 1.15) * (winVis > 0.01 ? winVis : 0.85),
      numParam(win, 'glowRadius', 0.52),
      numParam(win, 'flickerSpeed', 0.3)
    );
    u.uWindowB.value.set(
      numParam(win, 'randomTiming', 0.45),
      timeline.lightScheduleSeed,
      dayNight.windowLightsAutoOn ? 1 : 0,
      0
    );
    u.uWindowColor.value.set(strParam(win, 'color', '#FFBA52'));

    const lantern = effects['lanterns'];
    const lanVis = this.isEffectActiveAt(lantern, loopPhase);
    u.uLanternA.value.set(
      lanVis > 0.01 ? 1 : 0,
      numParam(lantern, 'intensity', 1.25) * lanVis,
      numParam(lantern, 'glowRadius', 0.65),
      numParam(lantern, 'flickerSpeed', 0.75)
    );
    u.uLanternB.value.set(numParam(lantern, 'randomTiming', 0.2), timeline.lightScheduleSeed + 1, 0, 0);
    u.uLanternColor.value.set(strParam(lantern, 'color', '#FFA63D'));

    const torch = effects['torches'];
    const torVis = this.isEffectActiveAt(torch, loopPhase);
    u.uTorchA.value.set(
      torVis > 0.01 ? 1 : 0,
      numParam(torch, 'intensity', 1.3) * torVis,
      numParam(torch, 'glowRadius', 0.6),
      numParam(torch, 'flickerSpeed', 1.85)
    );
    u.uTorchB.value.set(numParam(torch, 'randomTiming', 0.55), timeline.lightScheduleSeed + 2, 0, 0);
    u.uTorchColor.value.set(strParam(torch, 'color', '#FF7D2E'));

    const street = effects['street-lights'];
    const strVis = this.isEffectActiveAt(street, loopPhase);
    const streetEnabled = strVis > 0.01 || (dayNight.streetLampsAutoOn && nightPresence > 0.5);
    u.uStreetA.value.set(
      streetEnabled ? 1 : 0,
      numParam(street, 'intensity', 1.2) * (strVis > 0.01 ? strVis : 0.8),
      numParam(street, 'glowRadius', 0.7),
      numParam(street, 'flickerSpeed', 0.15)
    );
    u.uStreetB.value.set(
      numParam(street, 'randomTiming', 0.35),
      timeline.lightScheduleSeed + 3,
      dayNight.streetLampsAutoOn ? 1 : 0,
      0
    );
    u.uStreetColor.value.set(strParam(street, 'color', '#FFD27A'));

    const flick = effects['flickering-lights'];
    const flVis = this.isEffectActiveAt(flick, loopPhase);
    u.uFlickerA.value.set(
      flVis > 0.01 ? 1 : 0,
      numParam(flick, 'intensity', 1.1) * flVis,
      numParam(flick, 'glowRadius', 0.55),
      numParam(flick, 'flickerSpeed', 2.6)
    );
    u.uFlickerB.value.set(numParam(flick, 'randomTiming', 0.62), timeline.lightScheduleSeed + 4, 0, 0);
    u.uFlickerColor.value.set(strParam(flick, 'color', '#7CE8FF'));

    const magic = effects['magical-glow'];
    const mgVis = this.isEffectActiveAt(magic, loopPhase);
    u.uMagicA.value.set(
      mgVis > 0.01 ? 1 : 0,
      numParam(magic, 'intensity', 1.25) * mgVis,
      numParam(magic, 'glowRadius', 0.72),
      numParam(magic, 'flickerSpeed', 0.9)
    );
    u.uMagicB.value.set(numParam(magic, 'randomTiming', 0.45), depthToFloat(magic.depthLayer), 0, 0);
    u.uMagicColor.value.set(strParam(magic, 'color', '#5EEAD4'));

    const rays = effects['light-rays'];
    const rayVis = this.isEffectActiveAt(rays, loopPhase);
    u.uLightRaysA.value.set(
      rayVis > 0.01 ? 1 : 0,
      numParam(rays, 'intensity', 0.42) * rayVis,
      degToRad(numParam(rays, 'angle', 28)),
      numParam(rays, 'spread', 0.55)
    );
    u.uLightRaysB.value.set(numParam(rays, 'speed', 0.6), depthToFloat(rays.depthLayer), 0, 0);
    u.uLightRaysColor.value.set(strParam(rays, 'color', '#FFE09E'));

    // Clouds, Fog, Mist
    const clouds = effects['clouds'];
    const clVis = this.isEffectActiveAt(clouds, loopPhase);
    u.uClouds.value.set(
      clVis > 0.01 ? 1 : 0,
      numParam(clouds, 'density', 0.45) * clVis,
      numParam(clouds, 'speed', 0.7),
      numParam(clouds, 'shadowStrength', 0.28)
    );
    u.uCloudsB.value.set(numParam(clouds, 'scale', 1.15), depthToFloat(clouds.depthLayer), 0, 0);

    const fog = effects['fog'];
    const fgVis = this.isEffectActiveAt(fog, loopPhase);
    u.uFogA.value.set(
      fgVis > 0.01 ? 1 : 0,
      numParam(fog, 'density', 0.42) * fgVis,
      numParam(fog, 'speed', 0.6),
      numParam(fog, 'height', 0.65)
    );
    u.uFogB.value.set(depthToFloat(fog.depthLayer), 0, 0, 0);
    u.uFogColor.value.set(strParam(fog, 'color', '#B9C7D4'));

    const mist = effects['mist'];
    const msVis = this.isEffectActiveAt(mist, loopPhase);
    u.uMistA.value.set(
      msVis > 0.01 ? 1 : 0,
      numParam(mist, 'density', 0.38) * msVis,
      numParam(mist, 'speed', 0.55),
      numParam(mist, 'softness', 0.72)
    );
    u.uMistB.value.set(depthToFloat(mist.depthLayer), 0, 0, 0);
    u.uMistColor.value.set(strParam(mist, 'color', '#DCE8F2'));

    // World — Day/Night, Sunset, Sky, Background, Global Grading
    const dnStrength =
      dnEffect.enabled
        ? numParam(dnEffect, 'intensity', 0.85) * dayNight.globalLightingStrength
        : dayNight.globalLightingStrength;
    u.uDayNightA.value.set(
      effectiveTod,
      dnStrength,
      numParam(dnEffect, 'nightDarkness', 0.62),
      numParam(dnEffect, 'warmth', 0.68)
    );
    u.uDayNightB.value.set(
      dayNight.skyTransition ? 1 : 0,
      dayNight.moonAndClouds ? 1 : 0,
      dayNight.atmosphericFog,
      dayNight.starsAtNight ? 1 : 0
    );

    const sunset = effects['sunset-transition'];
    const sunVis = this.isEffectActiveAt(sunset, loopPhase);
    u.uSunset.value.set(
      sunVis > 0.01 ? 1 : 0,
      numParam(sunset, 'intensity', 0.72) * sunVis,
      numParam(sunset, 'horizonGlow', 0.65),
      0
    );
    u.uSunsetColor.value.set(strParam(sunset, 'color', '#F9733C'));

    const sky = effects['sky-replacement'];
    const skyVis = this.isEffectActiveAt(sky, loopPhase);
    const skyTypeMap: Record<string, number> = { clear: 0, sunset: 1, starry: 2, storm: 3, aurora: 4 };
    u.uSky.value.set(
      skyVis > 0.01 ? 1 : 0,
      skyTypeMap[strParam(sky, 'skyType', 'clear')] ?? 0,
      numParam(sky, 'blend', 0.82) * skyVis,
      numParam(sky, 'cloudDrift', 0.8)
    );

    const bg = effects['background-changer'];
    const bgVis = this.isEffectActiveAt(bg, loopPhase);
    const bgStyleMap: Record<string, number> = {
      original: 0,
      twilight: 1,
      golden: 2,
      midnight: 3,
      volcanic: 4,
      aurora: 5,
    };
    u.uBg.value.set(
      bgVis > 0.01 && strParam(bg, 'style', 'twilight') !== 'original' ? 1 : 0,
      bgStyleMap[strParam(bg, 'style', 'twilight')] ?? 1,
      numParam(bg, 'blend', 0.75) * bgVis,
      0
    );

    const grade = effects['global-color-grading'];
    const grdVis = this.isEffectActiveAt(grade, loopPhase);
    u.uGradingA.value.set(
      grdVis > 0.01 ? 1 : 0,
      numParam(grade, 'exposure', 0) * grdVis,
      1 + (numParam(grade, 'contrast', 1.04) - 1) * grdVis,
      1 + (numParam(grade, 'saturation', 1.05) - 1) * grdVis
    );
    u.uGradingB.value.set(
      numParam(grade, 'temperature', 0.05) * grdVis,
      numParam(grade, 'vignette', 0.18) * grdVis,
      0,
      0
    );
    u.uToneAdjust.value.set(dayNight.brightness ?? 0, dayNight.contrast ?? 0);

    // ================== GPU PARTICLE SYSTEMS ==================
    const dpr = this.renderer.getPixelRatio() * pixelScale;
    const syncCommon = (mat: THREE.ShaderMaterial, depthMode: number) => {
      mat.uniforms.uLoopPhase.value = loopPhase;
      mat.uniforms.uTime.value = timeSec;
      mat.uniforms.uSeamless.value = seamlessVal;
      mat.uniforms.uPixelScale.value = dpr;
      mat.uniforms.uDepthMode.value = depthMode;
      mat.uniforms.uCompareMode.value = compareMode;
      mat.uniforms.uSplitX.value = splitX;
    };

    // Stars (explicit effect OR automatic at night)
    const starsEff = effects['stars'];
    const starsVis = this.isEffectActiveAt(starsEff, loopPhase);
    const autoStars = dayNight.starsAtNight && (effectiveTod >= 19.8 || effectiveTod <= 5.5) ? 0.8 : 0;
    const finalStarsVis = Math.max(starsVis, autoStars);
    this.particles.stars.visible = finalStarsVis > 0.01;
    if (this.particles.stars.visible) {
      syncCommon(this.particles.stars.material, 0);
      this.particles.stars.material.uniforms.uDensity.value = numParam(starsEff, 'density', 0.68);
      this.particles.stars.material.uniforms.uTwinkleSpeed.value = numParam(starsEff, 'twinkleSpeed', 1.1);
      this.particles.stars.material.uniforms.uBrightness.value = numParam(starsEff, 'brightness', 0.95) * finalStarsVis;
    }

    // Shooting stars (from shooting-stars effect OR stars.shootingStarFreq)
    const shootEff = effects['shooting-stars'];
    const shootVis = this.isEffectActiveAt(shootEff, loopPhase);
    const starsShootFreq = starsVis > 0.01 ? numParam(starsEff, 'shootingStarFreq', 0.35) : 0;
    const showShooting = shootVis > 0.01 || starsShootFreq > 0.05;
    this.particles.shootingStars.visible = showShooting;
    if (showShooting) {
      syncCommon(this.particles.shootingStars.material, 0);
      this.particles.shootingStars.material.uniforms.uFrequency.value =
        shootVis > 0.01 ? numParam(shootEff, 'frequency', 0.55) : starsShootFreq;
      this.particles.shootingStars.material.uniforms.uSpeed.value = numParam(shootEff, 'speed', 1.4);
      this.particles.shootingStars.material.uniforms.uBrightness.value =
        numParam(shootEff, 'brightness', 1.1) * Math.max(shootVis, starsVis);
      this.particles.shootingStars.material.uniforms.uColor.value.set(strParam(shootEff, 'color', '#E0F2FE'));
    }

    // Rain
    const rainEff = effects['rain'];
    const rainVis = this.isEffectActiveAt(rainEff, loopPhase);
    this.particles.rain.visible = rainVis > 0.01;
    if (this.particles.rain.visible) {
      syncCommon(this.particles.rain.material, depthToFloat(rainEff.depthLayer));
      this.particles.rain.material.uniforms.uDensity.value = numParam(rainEff, 'density', 0.65);
      this.particles.rain.material.uniforms.uSpeed.value = numParam(rainEff, 'speed', 1.5);
      this.particles.rain.material.uniforms.uAngleRad.value = degToRad(numParam(rainEff, 'angle', -14));
      this.particles.rain.material.uniforms.uOpacity.value = numParam(rainEff, 'opacity', 0.68) * rainVis;
    }

    // Snow
    const snowEff = effects['snow'];
    const snowVis = this.isEffectActiveAt(snowEff, loopPhase);
    this.particles.snow.visible = snowVis > 0.01;
    if (this.particles.snow.visible) {
      syncCommon(this.particles.snow.material, depthToFloat(snowEff.depthLayer));
      this.particles.snow.material.uniforms.uDensity.value = numParam(snowEff, 'density', 0.62) * snowVis;
      this.particles.snow.material.uniforms.uSpeed.value = numParam(snowEff, 'speed', 0.85);
      this.particles.snow.material.uniforms.uSway.value = numParam(snowEff, 'sway', 0.55);
      this.particles.snow.material.uniforms.uSize.value = numParam(snowEff, 'size', 1.0);
    }

    // Fireflies
    const ffEff = effects['fireflies'];
    const ffVis = this.isEffectActiveAt(ffEff, loopPhase);
    this.particles.fireflies.visible = ffVis > 0.01;
    if (this.particles.fireflies.visible) {
      syncCommon(this.particles.fireflies.material, depthToFloat(ffEff.depthLayer));
      this.particles.fireflies.material.uniforms.uDensity.value = numParam(ffEff, 'density', 0.58);
      this.particles.fireflies.material.uniforms.uSpeed.value = numParam(ffEff, 'speed', 0.9);
      this.particles.fireflies.material.uniforms.uBrightness.value = numParam(ffEff, 'brightness', 1.25) * ffVis;
      this.particles.fireflies.material.uniforms.uColor.value.set(strParam(ffEff, 'color', '#E6F56B'));
    }

    // Leaves
    const leavesEff = effects['leaves'];
    const lvVis = this.isEffectActiveAt(leavesEff, loopPhase);
    this.particles.leaves.visible = lvVis > 0.01;
    if (this.particles.leaves.visible) {
      syncCommon(this.particles.leaves.material, depthToFloat(leavesEff.depthLayer));
      this.particles.leaves.material.uniforms.uDensity.value = numParam(leavesEff, 'density', 0.42) * lvVis;
      this.particles.leaves.material.uniforms.uSpeed.value = numParam(leavesEff, 'speed', 1.0);
      this.particles.leaves.material.uniforms.uSize.value = numParam(leavesEff, 'size', 1.0);
      this.particles.leaves.material.uniforms.uWindAngle.value = degToRad(windDirDeg);
      this.particles.leaves.material.uniforms.uColor.value.set(strParam(leavesEff, 'color', '#D9822B'));
    }

    // Dust
    const dustEff = effects['dust'];
    const duVis = this.isEffectActiveAt(dustEff, loopPhase);
    this.particles.dust.visible = duVis > 0.01;
    if (this.particles.dust.visible) {
      syncCommon(this.particles.dust.material, depthToFloat(dustEff.depthLayer));
      this.particles.dust.material.uniforms.uDensity.value = numParam(dustEff, 'density', 0.45);
      this.particles.dust.material.uniforms.uSpeed.value = numParam(dustEff, 'speed', 0.65);
      this.particles.dust.material.uniforms.uBrightness.value = numParam(dustEff, 'brightness', 0.72) * duVis;
      this.particles.dust.material.uniforms.uColor.value.set(strParam(dustEff, 'color', '#F6E0B5'));
    }

    // Sync custom placed isometric objects & animated GIF sprites with scene lighting, depth & walk paths
    this.syncIsometricObjects(
      state.objects || [],
      compareMode,
      splitX,
      u.uDayNightA.value,
      u.uToneAdjust.value,
      timeSec,
      loopPhase,
      duration,
      timeline.seamlessLoop, // not usePeriodicMath: the crossfade draws two times at once, which would show a walker twice
      u.uIsoAngleRad.value * (-180 / Math.PI) // the same drawn line angle everything else on the map follows
    );

    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Renders a clean full-resolution frame directly onto an offscreen WebGL canvas for deterministic baking.
   */
  public renderDeterministicFrameToCanvas(
    state: RenderSnapshotState,
    timeSec: number,
    outWidth: number,
    outHeight: number,
    targetCanvas: HTMLCanvasElement
  ) {
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPr = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(outWidth, outHeight, false);
    this.compositeMaterial.uniforms.uResolution.value.set(outWidth, outHeight);

    const bakeState: RenderSnapshotState = {
      ...state,
      compareMode: 0, // Always bake animated output
    };
    const scaleFactor = Math.max(1, outWidth / Math.max(1, prevSize.x));
    this.applyStateAndRender(bakeState, timeSec, scaleFactor);

    const ctx = targetCanvas.getContext('2d')!;
    if (targetCanvas.width !== outWidth || targetCanvas.height !== outHeight) {
      targetCanvas.width = outWidth;
      targetCanvas.height = outHeight;
    }
    ctx.drawImage(this.renderer.domElement, 0, 0, outWidth, outHeight);

    // Restore live preview viewport dimensions
    this.renderer.setPixelRatio(prevPr);
    this.renderer.setSize(prevSize.x, prevSize.y, false);
    this.compositeMaterial.uniforms.uResolution.value.set(prevSize.x * prevPr, prevSize.y * prevPr);
  }

  public dispose() {
    this.compositeMesh.geometry.dispose();
    this.compositeMaterial.dispose();
    this.crossfadeMesh.geometry.dispose();
    this.crossfadeMaterial.dispose();
    this.sharedObjGeo.dispose();
    for (const entry of this.objectMeshes.values()) {
      entry.mat.dispose();
      entry.tex.dispose();
    }
    this.objectMeshes.clear();
    this.rtA?.dispose();
    this.rtB?.dispose();
    this.particles.dispose();
    this.maskManager.dispose();
    this.habitatGlow.dispose();
    if (this.pairedGlowTexture) {
      this.pairedGlowTexture.dispose();
    }
    this.emptyBlackTex.dispose();
    if (this.baseTexture) {
      this.baseTexture.dispose();
    }
    this.renderer.dispose();
  }
}
