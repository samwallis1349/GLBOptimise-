import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ORIGIN = 'http://char.cutout';
const THREE_DIR = path.resolve('node_modules/three');
const GLB = path.resolve('public/vault/models/brass-knight.glb');
const MIME = { '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };

const html = `<!doctype html>
<html>
<body style="margin:0;background:transparent">
<canvas id="c" width="1000" height="1200"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.65;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(32, 1000 / 1200, 0.1, 100);
cam.position.set(0, 1.5, 6.1);
cam.lookAt(0, 1.25, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0xdbeafe, 2.2));
const k1 = new THREE.DirectionalLight(0xffffff, 2.8);
k1.position.set(-4, 6, 4);
scene.add(k1);
const k2 = new THREE.DirectionalLight(0xffffff, 2.2);
k2.position.set(4, 5, 3);
scene.add(k2);
const fill = new THREE.DirectionalLight(0xffffff, 1.4);
fill.position.set(0, 2, 6);
scene.add(fill);
const rim = new THREE.DirectionalLight(0xe0f2fe, 1.5);
rim.position.set(0, 4, -5);
scene.add(rim);

const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const model = gltf.scene;
model.traverse((n) => {
  if (n.isMesh && n.material) {
    if (n.material.metalness > 0.65) n.material.metalness = 0.62;
    if (n.material.roughness < 0.25) n.material.roughness = 0.32;
    n.material.needsUpdate = true;
  }
});
model.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(model);
const sz = box.getSize(new THREE.Vector3());
const ctr = box.getCenter(new THREE.Vector3());
const sc = 2.65 / Math.max(sz.x, sz.y, sz.z, 0.001);
model.scale.setScalar(sc);
model.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc);
model.rotation.y = 0.38;
scene.add(model);

if (gltf.animations?.length) {
  const mixer = new THREE.AnimationMixer(model);
  const clip = gltf.animations.find((a) => /idle/i.test(a.name)) || gltf.animations[0];
  mixer.clipAction(clip).play();
  mixer.update(0.4);
}

renderer.render(scene, cam);
window.__DONE = canvas.toDataURL('image/png');
</script>
</body>
</html>`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
await page.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url()).pathname;
  const fp = u === '/model.glb' ? GLB : u.startsWith('/three/') ? path.join(THREE_DIR, u.slice(7)) : null;
  if (fp && fs.existsSync(fp)) {
    await route.fulfill({ status: 200, contentType: MIME[path.extname(fp)] || 'application/octet-stream', body: fs.readFileSync(fp) });
  } else {
    await route.fulfill({ status: 404 });
  }
});

await page.setContent(html);
await page.waitForFunction(() => Boolean(window.__DONE), null, { timeout: 20000 });
const dataUrl = await page.evaluate(() => window.__DONE);
const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
await sharp(buf).webp({ quality: 94, alphaQuality: 96 }).toFile('public/vault/brass-knight-model-cutout.webp');
console.log('Saved public/vault/brass-knight-model-cutout.webp');
await browser.close();
