/** Loads a job's GLBs, plays their real clips, and renders sprite sheets from them. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export const FRAMES = 8;

export interface Loaded { model: THREE.Object3D; clips: Record<string, THREE.AnimationClip> }

const CLIP_FILES: Record<string, string> = { walk: 'walking', run: 'running' };

/** The rigged model with one clip per animation the job has. */
export async function loadJob(id: string, files: string[]): Promise<Loaded> {
  const url = (f: string) => `/api/factory/${id}/file/${f}`;
  const base = files.includes('rigged.glb') ? 'rigged.glb' : 'model.glb';
  const gltf = await loader.loadAsync(url(base));
  return { model: gltf.scene, clips: {} };
}

/** Which of these animations the job has a file for. */
export const inFiles = (files: string[], animations: string[]) => animations.filter((name) => files.includes(`${CLIP_FILES[name] ?? name}.glb`));

/** Fetches the clips not already loaded, and adds them to `loaded`. */
export async function addClips(loaded: Loaded, id: string, names: string[]) {
  for (const name of names.filter((n) => !loaded.clips[n])) {
    const clip = (await loader.loadAsync(`/api/factory/${id}/file/${CLIP_FILES[name] ?? name}.glb`)).animations[0];
    if (clip) loaded.clips[name] = clip;
  }
}

/** The character shown before there is one of your own: one GLB holding every clip, each named for its button. */
export async function loadSample(url: string): Promise<Loaded> {
  const gltf = await loader.loadAsync(url);
  return { model: gltf.scene, clips: Object.fromEntries(gltf.animations.map((clip) => [clip.name, clip])) };
}

const boundsOf = (model: THREE.Object3D) => {
  model.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(model, true);
};

function lights(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  const key = new THREE.DirectionalLight('#fff2d2', 2.2);
  key.position.set(2.5, 4, 3);
  const rim = new THREE.DirectionalLight('#ffbe3c', 1.6);
  rim.position.set(-3, 2.5, -3);
  scene.add(key, rim);
}

/** The model on its gold pedestal. */
export function createStage(host: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  lights(scene, renderer);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.014, 12, 72), new THREE.MeshBasicMaterial({ color: '#ffcf5c' }));
  ring.rotation.x = Math.PI / 2;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 0.045, 48), new THREE.MeshStandardMaterial({ color: '#1f1c16', roughness: 0.6, metalness: 0.35 }));
  disc.position.y = -0.03;
  scene.add(ring, disc);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 1.45, 5.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.95, 0);
  controls.enablePan = false;
  controls.minDistance = 2.5;
  controls.maxDistance = 8;

  const holder = new THREE.Group();
  scene.add(holder);
  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let loaded: Loaded | null = null;
  let playing = true;
  let onTick: (phase: number) => void = () => {};
  const clock = new THREE.Clock();
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (mixer && action && playing) {
      mixer.update(dt);
      onTick((action.time % action.getClip().duration) / action.getClip().duration);
    } else if (loaded && !Object.keys(loaded.clips).length && playing) holder.rotation.y += dt * 0.5;
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    show(next: Loaded | null) {
      holder.clear();
      holder.rotation.y = 0;
      mixer = null;
      action = null;
      loaded = next;
      if (!next) return;
      // feet on the pedestal, about two units tall, whatever size it arrived at
      const fit = new THREE.Group();
      fit.add(next.model);
      const box = boundsOf(next.model);
      const size = box.getSize(new THREE.Vector3());
      const scale = 1.9 / Math.max(size.y, size.x * 0.9, size.z * 0.9, 0.001);
      fit.scale.setScalar(scale);
      const c = box.getCenter(new THREE.Vector3());
      fit.position.set(-c.x * scale, -box.min.y * scale, -c.z * scale);
      holder.add(fit);
      mixer = new THREE.AnimationMixer(next.model);
    },
    play(name: string) {
      if (!mixer || !loaded) return;
      mixer.stopAllAction();
      const clip = loaded.clips[name];
      action = clip ? mixer.clipAction(clip) : null;
      action?.play();
    },
    setPlaying(on: boolean) { playing = on; },
    seek(phase: number) {
      if (!mixer || !action) return;
      action.time = phase * action.getClip().duration;
      mixer.update(0);
    },
    onTick(fn: (phase: number) => void) { onTick = fn; },
    reset() {
      camera.position.set(0, 1.45, 5.2);
      holder.rotation.y = 0;
    },
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export interface Sheet { kind: 'pixel' | 'isometric'; animation: string; size: number; rows: HTMLCanvasElement[][]; canvas: HTMLCanvasElement; seconds: number }

/** A pixel (front-on, 64 px) and an isometric (256 px) sheet for every clip: 4 directions by 8 frames. */
export async function renderSheets(loaded: Loaded, onProgress: (done: number, total: number) => void): Promise<Sheet[]> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  lights(scene, renderer);
  const turn = new THREE.Group();
  const parent = loaded.model.parent;
  turn.add(loaded.model);
  scene.add(turn);
  const mixer = new THREE.AnimationMixer(loaded.model);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  const names = Object.keys(loaded.clips);
  const sheets: Sheet[] = [];
  let done = 0;
  try {
    for (const animation of names) {
      const clip = loaded.clips[animation];
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      // one frame for the whole clip, so the character doesn't jump about between pictures
      const box = new THREE.Box3();
      for (let i = 0; i < FRAMES; i++) { mixer.setTime((i / FRAMES) * clip.duration); box.union(boundsOf(turn)); }
      const centre = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      for (const kind of ['pixel', 'isometric'] as const) {
        const size = kind === 'pixel' ? 64 : 256;
        const tilt = kind === 'pixel' ? 0.14 : Math.PI / 6;
        renderer.setSize(size, size, false);
        camera.left = camera.bottom = -radius;
        camera.right = camera.top = radius;
        camera.far = radius * 10;
        camera.updateProjectionMatrix();
        const rows: HTMLCanvasElement[][] = [];
        for (let d = 0; d < 4; d++) {
          const angle = d * (Math.PI / 2) + (kind === 'isometric' ? Math.PI / 4 : 0);
          camera.position.set(Math.sin(angle) * Math.cos(tilt), Math.sin(tilt), Math.cos(angle) * Math.cos(tilt)).multiplyScalar(radius * 4).add(centre);
          camera.lookAt(centre);
          const row: HTMLCanvasElement[] = [];
          for (let i = 0; i < FRAMES; i++) {
            mixer.setTime((i / FRAMES) * clip.duration);
            renderer.render(scene, camera);
            const frame = document.createElement('canvas');
            frame.width = frame.height = size;
            frame.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
            row.push(frame);
          }
          rows.push(row);
        }
        const canvas = document.createElement('canvas');
        canvas.width = size * FRAMES;
        canvas.height = size * 4;
        const ctx = canvas.getContext('2d')!;
        rows.forEach((row, y) => row.forEach((frame, x) => ctx.drawImage(frame, x * size, y * size)));
        sheets.push({ kind, animation, size, rows, canvas, seconds: clip.duration });
        onProgress(++done, names.length * 2);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } finally {
    mixer.stopAllAction();
    mixer.setTime(0);
    turn.remove(loaded.model);
    parent?.add(loaded.model);
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return sheets;
}
