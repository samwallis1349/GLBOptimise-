// Thumbnails for library models: 1024 px, see-through background, three-quarter view, soft studio light (30 Dec 2026).
//   node scripts/library/render-thumbs.mjs --in <folder of .glb> --out <folder> [--part 0/2] [--check]
// --check: only loads each file and prints the errors, to prove it opens.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const dir = path.resolve(arg('in')), out = arg('out'), check = process.argv.includes('--check');
const [part, parts] = (arg('part') ?? '0/1').split('/').map(Number);
const O = 'http://library.render', T = path.resolve('node_modules/three');
const PAGE = `<!doctype html><canvas id="c" width="1024" height="1024"></canvas>
<script type="importmap">{"imports":{"three":"${O}/three/build/three.module.js","three/addons/":"${O}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.75;
const key = new THREE.DirectionalLight(0xfff4e6, 2.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.01; scene.add(key, key.target);
const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 200);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
let cur;
window.shoot = async (url, turn = 0.62) => {
  if (cur) { scene.remove(cur); cur.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const k in o.material) o.material[k]?.isTexture && o.material[k].dispose(); o.material.dispose(); } }); }
  cur = (await loader.loadAsync(url)).scene; scene.add(cur);
  let noTex = 0; cur.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = !o.material.transparent; if (!o.material.map) noTex++; } });
  const box = new THREE.Box3().setFromObject(cur, true), c = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() / 2;
  const view = new THREE.Vector3(Math.sin(turn) , 0.42, Math.cos(turn)).normalize();
  // fit the real corners, so tall and wide pieces both fill the picture
  cam.position.copy(c).addScaledVector(view, 10); cam.lookAt(c); cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse.clone(), t = Math.tan(12 * Math.PI / 180) * 0.86; let d = 0;
  for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv); d = Math.max(d, Math.max(Math.abs(p.x), Math.abs(p.y)) / t + p.z + 10); }
  cam.near = d / 50; cam.far = d * 5; cam.updateProjectionMatrix(); cam.position.copy(c).addScaledVector(view, d); cam.updateMatrixWorld();
  key.position.copy(c).add(new THREE.Vector3(-0.5, 1.5, 1.2).multiplyScalar(rad * 1.6)); key.target.position.copy(c);
  Object.assign(key.shadow.camera, { left: -rad, right: rad, top: rad, bottom: -rad, near: 0.01, far: rad * 6 }); key.shadow.camera.updateProjectionMatrix();
  r.render(scene, cam);
  return { noTex, png: r.domElement.toDataURL('image/png').split(',')[1] };
};
window.ready = true;
</script>`;
const b = await chromium.launch();
const page = await b.newPage();
const bad = [];
page.on('pageerror', (e) => bad.push(e.message)); page.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
await page.route(`${O}/**`, (route) => {
  const u = decodeURIComponent(new URL(route.request().url()).pathname);
  if (u === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
  const f = u.startsWith('/three/') ? path.join(T, u.slice(7)) : path.join(dir, u.slice(3));
  return fs.existsSync(f) ? route.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }) : route.fulfill({ status: 404 });
});
await page.goto(O + '/'); await page.waitForFunction(() => window.ready);
if (!check) fs.mkdirSync(out, { recursive: true });
const only = arg('only')?.split(',');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.glb') && (!only || only.includes(x.slice(0, -4)))).filter((_, i) => i % parts === part)) {
  bad.length = 0;
  const id = f.slice(0, -4);
  try {
    const { png, noTex } = await page.evaluate(([u, t]) => window.shoot(u, t), [`${O}/m/${f}`, arg('turn') ? Number(arg('turn')) : 0.62]);
    const buf = Buffer.from(png, 'base64');
    const { channels } = await sharp(buf).stats();
    if (channels[3].mean < 5) bad.push('empty picture');
    if (!check) { await sharp(buf).webp({ quality: 88 }).toFile(`${out}/${id}.webp`); await sharp(buf).resize(560).webp({ quality: 84 }).toFile(`${out}/${id}-sm.webp`); }
    if (bad.length || noTex) console.log(id, noTex ? `parts without a texture: ${noTex}` : '', bad.join(' | '));
  } catch (e) { console.log(id, 'FAILED', e.message.slice(0, 200)); process.exitCode = 1; }
}
await b.close();
