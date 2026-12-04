// Thumbnail for 3D Model Viewer (1 Dec 2026): a rigged character on a viewer-style grid, its skeleton glowing through,
// with format labels (GLB · FBX · OBJ · STL) laid over by sharp. Headless three.js, same rig as fbx-retarget-thumb.mjs.
//   node scripts/thumbs/viewer-thumb.mjs --glb public/vault/models/runestone-guardian.glb --clip <name> --t 1 --out public/thumbnails/3d-model-viewer.webp
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb'));
const clip = arg('clip', 'Victory');
const t = Number(arg('t', 1));
const out = arg('out');
const W = 1280, H = 720, SS = 2;
const ORIGIN = 'http://thumb.render';
const THREE = path.resolve('node_modules/three');

const PAGE = `<!doctype html><html><body style="margin:0;background:#060a13">
<canvas id="c" width="${W * SS}" height="${H * SS}" style="width:${W}px;height:${H}px"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
const RED = 0xef4444;
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
r.setSize(${W * SS}, ${H * SS}, false);
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.0;
r.shadowMap.enabled = true;
const scene = new THREE.Scene();
// navy backdrop: a big dark sphere with a soft lift behind the subject
scene.background = new THREE.Color(0x060a13);
scene.fog = new THREE.Fog(0x060a13, 9, 18);
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(40,58,92,1)'); gr.addColorStop(1, 'rgba(6,10,19,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const back = new THREE.Mesh(new THREE.PlaneGeometry(16, 10), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, fog: false }));
back.position.set(0, 1.6, -4); scene.add(back);

scene.add(new THREE.HemisphereLight(0xc8d6f0, 0x0a1120, 0.9));
const key = new THREE.SpotLight(0xffffff, 60, 20, Math.PI / 6, 0.6, 1.5); key.position.set(2.5, 6, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); scene.add(key); key.target.position.set(0.3, 0.8, 0); scene.add(key.target);
const rim = new THREE.DirectionalLight(0x6fa8ff, 1.6); rim.position.set(-3, 3, -4); scene.add(rim);
const redFill = new THREE.PointLight(RED, 6, 6, 2); redFill.position.set(-1.2, 1.1, 0.8); scene.add(redFill);

// plinth
const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.2, 0.16, 96), new THREE.MeshStandardMaterial({ color: 0x141c2c, roughness: 0.35, metalness: 0.6 }));
plinth.position.y = -0.08; plinth.receiveShadow = true; scene.add(plinth);
const ring = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.012, 8, 160), new THREE.MeshBasicMaterial({ color: RED }));
ring.rotation.x = Math.PI / 2; ring.position.y = 0.002; scene.add(ring);

const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const anim = gltf.animations.find((a) => a.name === ${JSON.stringify(clip)}) ?? gltf.animations[0];
// character (right); the red skeleton (left) is drawn from the character's own bones, shifted - same pose, same size
const char = gltf.scene;
{ const box = new THREE.Box3().setFromObject(char); char.scale.setScalar(1.75 / (box.max.y - box.min.y)); }
char.position.x = 0.35; char.rotation.y = -0.55;
scene.add(char);
{ const m = new THREE.AnimationMixer(char); m.clipAction(anim).play(); m.setTime(${t}); }
char.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
scene.updateMatrixWorld(true);
{ const bb = new THREE.Box3().setFromObject(char); char.position.y -= bb.min.y; }
scene.updateMatrixWorld(true);
const FINGER = /thumb|index|middle|ring|pinky|little|finger|end$|toe/i;
const bones = []; char.traverse((o) => { if (o.isBone && !FINGER.test(o.name)) bones.push(o); });
// Meshy rigs bind the skin bigger than the bone positions: scale the drawn skeleton to the posed mesh's real height
const meshBox = new THREE.Box3().setFromObject(char, true); // precise = skinned vertices in this pose
const boneBox = new THREE.Box3(); for (const b of bones) boneBox.expandByPoint(b.getWorldPosition(new THREE.Vector3()));
const k = ((meshBox.max.y - meshBox.min.y) * 0.86) / (boneBox.max.y - boneBox.min.y); // head joint sits below the cap top
const base = new THREE.Vector3((boneBox.min.x + boneBox.max.x) / 2, boneBox.min.y, (boneBox.min.z + boneBox.max.z) / 2);
const SHIFT = new THREE.Vector3(0, meshBox.min.y + 0.03, 0);
const P = (b) => b.getWorldPosition(new THREE.Vector3()).sub(base).multiplyScalar(k).add(new THREE.Vector3(base.x, 0, base.z)).add(SHIFT);
// threads land on the mesh, not the small bone positions
const onMesh = (b) => b.getWorldPosition(new THREE.Vector3()).sub(base).multiplyScalar(k).add(new THREE.Vector3(base.x, meshBox.min.y + 0.03, base.z));
const jointMat = new THREE.MeshBasicMaterial({ color: 0xff8a8a, depthTest: false, transparent: true });
const boneMat = new THREE.MeshBasicMaterial({ color: RED, depthTest: false, transparent: true, opacity: 0.9 });
const up = new THREE.Vector3(0, 1, 0);
for (const b of bones) {
  const p = P(b);
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), jointMat); s.renderOrder = 10; s.position.copy(p); scene.add(s);
  if (b.parent?.isBone && bones.includes(b.parent)) {
    const a = P(b.parent); const d = p.clone().sub(a); const len = d.length();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, len, 10), boneMat); c.renderOrder = 10;
    c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(up, d.normalize()); scene.add(c);
  }
}
// viewer grid
const grid = new THREE.GridHelper(8, 32, 0x3b4b66, 0x1e293b); grid.position.y = 0.004; scene.add(grid);

const cam = new THREE.PerspectiveCamera(30, ${W / H}, 0.1, 100);
cam.position.set(-0.6, 2.0, 5.6); cam.lookAt(-0.35, 0.9, 0);
const comp = new EffectComposer(r);
comp.addPass(new RenderPass(scene, cam));
comp.addPass(new UnrealBloomPass(new THREE.Vector2(${W * SS}, ${H * SS}), 0.6, 0.5, 0.85));
comp.addPass(new OutputPass());
comp.render();
window.__done = true;
</script></body></html>`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', (e) => console.error('PAGEERR', e.message));
await page.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
  if (u.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(glb) });
  if (u.pathname.startsWith('/three/')) {
    const f = path.join(THREE, u.pathname.slice('/three/'.length));
    return fs.existsSync(f) ? route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' });
  }
  return route.fulfill({ status: 404, body: '' });
});
await page.goto(`${ORIGIN}/`);
await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
const png = await page.$eval('#c', (c) => c.toDataURL('image/png'));
await browser.close();
const raw = Buffer.from(png.split(',')[1], 'base64');
const pills = ['GLB', 'FBX', 'OBJ', 'STL'];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SS}" height="${H * SS}"><g transform="scale(${SS})" font-family="Segoe UI, Arial, sans-serif">
  <text x="70" y="250" fill="#ffffff" font-size="64" font-weight="800">3D Model</text>
  <text x="70" y="322" fill="#ef4444" font-size="64" font-weight="800">Viewer</text>
  ${pills.map((p, i) => `<g transform="translate(${70 + i * 104},370)"><rect width="92" height="42" rx="21" fill="rgba(239,68,68,0.14)" stroke="#ef4444" stroke-width="2"/><text x="46" y="29" text-anchor="middle" fill="#fff" font-size="20" font-weight="700">${p}</text></g>`).join('')}
  <text x="72" y="460" fill="#a5b4c8" font-size="24" font-weight="600">Rigs · Animations · Textures</text>
</g></svg>`;
const buf = await sharp(raw).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
await sharp(buf).resize(W, H).webp({ quality: 88 }).toFile(out);
await sharp(buf).resize(W, H).png().toFile(out.replace(/\.webp$/, '.preview.png'));
console.log(JSON.stringify({ ok: true, out }));
