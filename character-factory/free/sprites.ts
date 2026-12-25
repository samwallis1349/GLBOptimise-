import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ANIMATION_LIBRARY, applyAnimationAtPhase } from '../src/factory/animation/animationEngine';
import type { RiggedCharacterHandle } from '../src/factory/generation/characterBuilder';
import { FOUR_DIRECTIONS } from '../src/factory/isometric/isometricRenderer';
import { encodeCanvasesToGif, pixelateImageData } from '../src/factory/sprites/pixelArtProcessor';
import type { AnimationName } from '../src/factory/types';

export type PixelSize = 32 | 48 | 64 | 96;
export type SheetKind = 'pixel' | 'isometric';
export const FRAMES = 8;
const ISO_SIZE = 128;

export interface Sheet { kind: SheetKind; animation: AnimationName; size: number; rows: HTMLCanvasElement[][]; canvas: HTMLCanvasElement }

const HALF = 1.15; // half the height of the picture, in metres: a 1.8 m character with room to swing

/** Renders sheets of the character: one row per direction (front, left, back, right), one column per frame. */
export async function renderSheets(handle: RiggedCharacterHandle, jobs: Array<{ kind: SheetKind; animation: AnimationName }>, pixelSize: PixelSize, onProgress?: (done: number) => void): Promise<Sheet[]> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xf6f0e4, 0x2c2824, 1));
  // the lights turn with the camera, so every direction is lit the same way
  const rig = new THREE.Group();
  const key = new THREE.DirectionalLight(0xfff1d6, 2.2); key.position.set(4, 7, 5);
  const rim = new THREE.DirectionalLight(0xffb84d, 1.1); rim.position.set(-4, 4, -5);
  rig.add(key, key.target, rim, rim.target);
  scene.add(rig);
  const camera = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.1, 30);

  const sheets: Sheet[] = [];
  try {
    for (const [n, { kind, animation }] of jobs.entries()) {
      const size = kind === 'pixel' ? pixelSize : ISO_SIZE;
      renderer.setSize(kind === 'pixel' ? 192 : ISO_SIZE, kind === 'pixel' ? 192 : ISO_SIZE, false);
      const elevation = THREE.MathUtils.degToRad(kind === 'pixel' ? 12 : 35.264);
      // borrow the character from the live view for this one sheet, all in one go so the view never draws without it
      const { root } = handle;
      const home = root.parent, overlay = handle.skeletonHelper.visible;
      handle.skeletonHelper.visible = false;
      scene.add(root);
      const rows = FOUR_DIRECTIONS.map(({ yawRad }) => {
        const yaw = yawRad + (kind === 'isometric' ? Math.PI / 4 : 0);
        camera.position.set(Math.sin(yaw) * Math.cos(elevation) * 6, 0.92 + Math.sin(elevation) * 6, Math.cos(yaw) * Math.cos(elevation) * 6);
        camera.lookAt(0, 0.92, 0);
        rig.rotation.y = yaw;
        return Array.from({ length: FRAMES }, (_, i) => {
          applyAnimationAtPhase(handle, animation, i / FRAMES);
          renderer.render(scene, camera);
          const frame = document.createElement('canvas');
          frame.width = frame.height = renderer.domElement.width;
          frame.getContext('2d', { willReadFrequently: true })!.drawImage(renderer.domElement, 0, 0);
          return kind === 'pixel' ? pixelateImageData(frame, pixelSize, 24) : frame;
        });
      });
      home?.add(root);
      handle.skeletonHelper.visible = overlay;
      const canvas = document.createElement('canvas');
      canvas.width = size * FRAMES; canvas.height = size * rows.length;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      rows.forEach((row, y) => row.forEach((frame, x) => ctx.drawImage(frame, x * size, y * size, size, size)));
      sheets.push({ kind, animation, size, rows, canvas });
      onProgress?.(n + 1);
      await new Promise((resolve) => setTimeout(resolve));
    }
  } finally {
    environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return sheets;
}

export const canvasPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture could not be saved.'))), 'image/png'));

/** An animated GIF of one direction. Pixel art is doubled up to a size you can see. */
export function sheetGif(sheet: Sheet, row = 0): Blob {
  const zoom = sheet.kind === 'pixel' ? Math.max(1, Math.round(256 / sheet.size)) : 1;
  const frames = sheet.rows[row].map((frame) => {
    const c = document.createElement('canvas');
    c.width = c.height = sheet.size * zoom;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame, 0, 0, c.width, c.height);
    return c;
  });
  const seconds = ANIMATION_LIBRARY.find((a) => a.id === sheet.animation)?.durationSec ?? 1;
  const { blob, dataUrl } = encodeCanvasesToGif(frames, Math.round((seconds * 1000) / FRAMES));
  URL.revokeObjectURL(dataUrl);
  return blob;
}
