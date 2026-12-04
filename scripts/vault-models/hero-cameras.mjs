// Shop hero "Pick your camera" stills (3 Dec 2026, user: "change the hero for this" - the Pick your camera design):
//   node scripts/vault-models/hero-cameras.mjs [--glb public/vault/models/benchbot.glb] [--name benchbot]
// Renders one model, posed (its Idle clip if it has one), through the four game cameras the hero offers -
// isometric, top-down, side-on and 3/4 view - as transparent 900 px WebPs in public/vault/hero/<name>-<camera>.webp.
// Headless Chromium + three.js from node_modules, like scripts/vault-artist/char-render.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb', 'public/vault/models/benchbot.glb'));
const name = arg('name', 'benchbot');
const out = path.resolve('public/vault/hero');
fs.mkdirSync(out, { recursive: true });
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://hero.render';
const SIZE = 1200;

// [camera, direction from the model to the camera, orthographic?]
const CAMERAS = [
  ['iso', [1, Math.tan((30 * Math.PI) / 180) * Math.SQRT2, 1], true], // 30° elevation, 45° round: the usual game iso
  ['top', [0.0001, 1, 0.35], true], // looking almost straight down, a touch of tilt so it reads as a character
  ['side', [1, 0.02, 0], true], // side-scroller: straight from the side
  ['threeq', [0.75, 0.32, 1], false], // 3/4 view, perspective
];

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${SIZE}" height="${SIZE}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4260, 1.7));
const key = new THREE.DirectionalLight(0xfff1dc, 2.4); key.position.set(3, 5, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0x9ec5ff, 1.6); rim.position.set(-3, 3, -4); scene.add(rim);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const g = gltf.scene;
scene.add(g);
const idle = gltf.animations.find((c) => /idle/i.test(c.name)) ?? gltf.animations[0];
if (idle) { const m = new THREE.AnimationMixer(g); m.clipAction(idle).play(); m.setTime(Math.min(0.6, idle.duration / 2)); }
g.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(g, true);
const sphere = box.getBoundingSphere(new THREE.Sphere());
const shots = {};
for (const [id, v, ortho] of ${JSON.stringify(CAMERAS)}) {
  const dir = new THREE.Vector3(...v).normalize();
  let cam;
  if (ortho) {
    const s = sphere.radius * 1.08;
    cam = new THREE.OrthographicCamera(-s, s, s, -s, 0.01, sphere.radius * 20);
  } else {
    cam = new THREE.PerspectiveCamera(28, 1, 0.01, 200);
  }
  const dist = ortho ? sphere.radius * 6 : (sphere.radius / Math.sin((28 * Math.PI) / 360)) * 1.08;
  cam.position.copy(sphere.center).addScaledVector(dir, dist);
  cam.up.set(0, 1, 0);
  if (id === 'top') cam.up.set(0, 0, -1);
  cam.lookAt(sphere.center);
  cam.updateProjectionMatrix();
  r.render(scene, cam);
  shots[id] = r.domElement.toDataURL('image/png');
}
window.result = shots;
</script></body></html>`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: SIZE, height: SIZE } });
  await p.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (u.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(glb) });
    if (u.pathname.startsWith('/three/')) {
      const f = path.join(THREE, u.pathname.slice('/three/'.length));
      if (f.startsWith(THREE) && fs.existsSync(f)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${ORIGIN}/index.html`);
  await p.waitForFunction(() => window.result, null, { timeout: 300000 }).catch(() => { throw new Error(errs[0] || 'the model did not render in time'); });
  const shots = await p.evaluate(() => window.result);
  for (const [id, url] of Object.entries(shots)) {
    const file = path.join(out, `${name}-${id}.webp`);
    await sharp(Buffer.from(url.split(',')[1], 'base64')).trim({ threshold: 1 }).resize(900, 900, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 90 }).toFile(file);
    console.log(file, fs.statSync(file).size);
  }
} finally {
  await b.close();
}
