import * as THREE from 'three';
import type { AnimationName, DirectionMode } from '../types';
import { applyAnimationAtPhase } from '../animation/animationEngine';
import type { RiggedCharacterHandle } from '../generation/characterBuilder';
import {
  assembleSpriteSheet,
  encodeCanvasesToGif,
  pixelateImageData,
  verifyCanvasTransparency,
  type RenderedAnimationFrames,
} from '../sprites/pixelArtProcessor';

export interface DirectionalSpec {
  id: string;
  label: string;
  yawRad: number;
}

export const FOUR_DIRECTIONS: DirectionalSpec[] = [
  { id: 'south', label: 'South', yawRad: 0 },
  { id: 'west', label: 'West', yawRad: -Math.PI / 2 },
  { id: 'north', label: 'North', yawRad: Math.PI },
  { id: 'east', label: 'East', yawRad: Math.PI / 2 },
];

export const EIGHT_DIRECTIONS: DirectionalSpec[] = [
  { id: 'south', label: 'South', yawRad: 0 },
  { id: 'south_west', label: 'South-West', yawRad: -Math.PI / 4 },
  { id: 'west', label: 'West', yawRad: -Math.PI / 2 },
  { id: 'north_west', label: 'North-West', yawRad: (-3 * Math.PI) / 4 },
  { id: 'north', label: 'North', yawRad: Math.PI },
  { id: 'north_east', label: 'North-East', yawRad: (3 * Math.PI) / 4 },
  { id: 'east', label: 'East', yawRad: Math.PI / 2 },
  { id: 'south_east', label: 'South-East', yawRad: Math.PI / 4 },
];

export interface CompleteSpriteBundle {
  pixelArt: Record<string, RenderedAnimationFrames>;
  isometric: Record<string, RenderedAnimationFrames>;
  directionalIsometric: Record<string, Record<string, RenderedAnimationFrames>>; // dirId -> anim -> pack
  highResIsometric: Record<string, RenderedAnimationFrames>;
  extraAnimations: Record<string, RenderedAnimationFrames>;
  previewThumbnail: string;
  animationThumbnails: Partial<Record<AnimationName, string>>;
}

function createOrthographicCaptureSetup(size: number) {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(size, size, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  // Consistent studio 3-point lighting with warm key & cool fill for stable frames
  const hemi = new THREE.HemisphereLight(0xf6f0e4, 0x2c2824, 1.35);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
  key.position.set(4, 7, 5);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xffb84d, 1.1);
  rim.position.set(-4, 4, -5);
  scene.add(rim);

  // True isometric orthographic projection (frustum covers full 1.85m character with generous margin)
  const frustum = 1.15;
  const camera = new THREE.OrthographicCamera(-frustum, frustum, frustum, -frustum, 0.1, 30);

  return { renderer, scene, camera };
}

function setIsometricCamera(camera: THREE.OrthographicCamera, yawOffset = 0, isometricElevation = true): void {
  const radius = 5.5;
  const elevRad = isometricElevation ? THREE.MathUtils.degToRad(35.264) : THREE.MathUtils.degToRad(10);
  const horiz = Math.cos(elevRad) * radius;
  const y = 0.88 + Math.sin(elevRad) * radius;
  const azimuth = yawOffset + (isometricElevation ? Math.PI / 4 : 0);
  camera.position.set(Math.sin(azimuth) * horiz, y, Math.cos(azimuth) * horiz);
  camera.lookAt(0, 0.88, 0);
  camera.updateProjectionMatrix();
}

function copyRendererToCanvas(renderer: THREE.WebGLRenderer, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(renderer.domElement, 0, 0, width, height);
  }
  return c;
}

/**
 * Captures crisp pose thumbnails for the 5 animation preview cards and character thumbnail
 * directly from the actual 3D character using a single short-lived WebGL context.
 */
export function renderAnimationCardThumbnails(
  handle: RiggedCharacterHandle,
  animations: AnimationName[] = ['idle', 'walk', 'run', 'attack', 'hit'],
): {
  heroThumb: string;
  cards: Partial<Record<AnimationName, string>>;
} {
  const { renderer, scene, camera } = createOrthographicCaptureSetup(160);
  const prevParent = handle.root.parent;
  const prevPos = handle.root.position.clone();
  const prevRot = handle.root.rotation.clone();

  scene.add(handle.root);
  handle.root.position.set(0, 0, 0);
  handle.root.rotation.set(0, 0, 0);

  // Front-three-quarter studio framing for clear thumbnail silhouettes
  setIsometricCamera(camera, -0.35, false);

  applyAnimationAtPhase(handle, 'idle', 0.1);
  renderer.render(scene, camera);
  const heroThumb = renderer.domElement.toDataURL('image/png');

  const phaseByAnim: Record<AnimationName, number> = {
    idle: 0.15,
    walk: 0.24,
    run: 0.25,
    attack: 0.45,
    hit: 0.3,
    jump: 0.5,
    victory: 0.45,
    dodge: 0.45,
  };

  const cards: Partial<Record<AnimationName, string>> = {};
  for (const anim of animations) {
    applyAnimationAtPhase(handle, anim, phaseByAnim[anim] ?? 0.25);
    renderer.render(scene, camera);
    cards[anim] = renderer.domElement.toDataURL('image/png');
  }

  scene.remove(handle.root);
  handle.root.position.copy(prevPos);
  handle.root.rotation.copy(prevRot);
  if (prevParent) prevParent.add(handle.root);

  renderer.dispose();
  renderer.forceContextLoss();

  return { heroThumb, cards };
}

/**
 * Renders complete AssetBench Pixel Art + Isometric Sprite Packs directly from the
 * rigged 3D character via Three.js OrthographicCamera (zero AI redraw between frames).
 */
export function renderCompleteSpritePacks(
  handle: RiggedCharacterHandle,
  options: {
    tier: 'starter' | 'game_ready';
    pixelSize: 32 | 48 | 64 | 96;
    directionMode: DirectionMode;
    frameCount?: number;
  },
): CompleteSpriteBundle {
  const frameCount = options.frameCount ?? 8;
  const isoSize = 128;
  const hiResSize = 256;

  const { renderer, scene, camera } = createOrthographicCaptureSetup(hiResSize);
  const prevParent = handle.root.parent;
  const prevPos = handle.root.position.clone();
  const prevRot = handle.root.rotation.clone();

  scene.add(handle.root);
  handle.root.position.set(0, 0, 0);
  handle.root.rotation.set(0, 0, 0);

  const pixelArt: Record<string, RenderedAnimationFrames> = {};
  const isometric: Record<string, RenderedAnimationFrames> = {};
  const directionalIsometric: Record<string, Record<string, RenderedAnimationFrames>> = {};
  const highResIsometric: Record<string, RenderedAnimationFrames> = {};
  const extraAnimations: Record<string, RenderedAnimationFrames> = {};
  const animationThumbnails: Partial<Record<AnimationName, string>> = {};

  // Preview thumbnail
  renderer.setSize(160, 160, false);
  setIsometricCamera(camera, -0.32, false);
  applyAnimationAtPhase(handle, 'idle', 0.15);
  renderer.render(scene, camera);
  const previewThumbnail = renderer.domElement.toDataURL('image/png');

  const cardAnims: AnimationName[] = ['idle', 'walk', 'run', 'attack', 'hit'];
  const cardPhases: Record<string, number> = { idle: 0.15, walk: 0.25, run: 0.25, attack: 0.45, hit: 0.3 };
  for (const anim of cardAnims) {
    applyAnimationAtPhase(handle, anim, cardPhases[anim]);
    renderer.render(scene, camera);
    animationThumbnails[anim] = renderer.domElement.toDataURL('image/png');
  }

  const captureClip = (
    anim: AnimationName,
    dirSpec: DirectionalSpec,
    renderPx: number,
    asPixelArt: boolean,
    isometricElev: boolean,
  ): RenderedAnimationFrames => {
    renderer.setSize(renderPx, renderPx, false);
    setIsometricCamera(camera, dirSpec.yawRad, isometricElev);

    const canvases: HTMLCanvasElement[] = [];
    for (let i = 0; i < frameCount; i++) {
      applyAnimationAtPhase(handle, anim, i / frameCount);
      renderer.render(scene, camera);
      const raw = copyRendererToCanvas(renderer, renderPx, renderPx);
      canvases.push(asPixelArt ? pixelateImageData(raw, options.pixelSize, 24) : raw);
    }

    const spriteSheetDataUrl = assembleSpriteSheet(canvases);
    const { blob: gifBlob, dataUrl: gifDataUrl } = encodeCanvasesToGif(
      canvases,
      anim === 'run' ? 80 : 110,
    );
    const transparentVerified = canvases.length > 0 && verifyCanvasTransparency(canvases[0]);

    return {
      animation: anim,
      direction: dirSpec.id,
      frameWidth: canvases[0].width,
      frameHeight: canvases[0].height,
      frames: canvases.map((c) => c.toDataURL('image/png')),
      spriteSheetDataUrl,
      gifBlob,
      gifDataUrl,
      transparentVerified,
    };
  };

  if (options.tier === 'game_ready') {
    const coreAnims: AnimationName[] = ['idle', 'walk', 'run', 'attack', 'hit'];
    const frontSpec: DirectionalSpec = { id: 'south_east', label: 'Isometric Front', yawRad: 0 };

    for (const anim of coreAnims) {
      pixelArt[anim] = captureClip(anim, { id: 'front', label: 'Front', yawRad: -0.2 }, 128, true, false);
      isometric[anim] = captureClip(anim, frontSpec, isoSize, false, true);
    }

    const dirs = options.directionMode === '8-direction' ? EIGHT_DIRECTIONS : FOUR_DIRECTIONS;
    for (const dir of dirs) {
      directionalIsometric[dir.id] = {};
      for (const anim of coreAnims) {
        directionalIsometric[dir.id][anim] = captureClip(anim, dir, 128, false, true);
      }
    }

    // High-resolution sprite outputs (256x256 per frame)
    for (const anim of coreAnims) {
      highResIsometric[anim] = captureClip(
        anim,
        { id: 'south_east', label: 'High-Res Isometric', yawRad: 0 },
        hiResSize,
        false,
        true,
      );
    }

    // Full Game Ready extra animations (Jump, Victory, Dodge)
    for (const extra of ['jump', 'victory', 'dodge'] as AnimationName[]) {
      extraAnimations[extra] = captureClip(
        extra,
        { id: 'south_east', label: 'Isometric Front', yawRad: 0 },
        isoSize,
        false,
        true,
      );
    }
  }

  // Restore character to live scene
  scene.remove(handle.root);
  handle.root.position.copy(prevPos);
  handle.root.rotation.copy(prevRot);
  if (prevParent) prevParent.add(handle.root);

  renderer.dispose();
  renderer.forceContextLoss();

  return {
    pixelArt,
    isometric,
    directionalIsometric,
    highResIsometric,
    extraAnimations,
    previewThumbnail,
    animationThumbnails,
  };
}
