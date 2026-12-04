// 🧬 Character Factory product previews (17 Nov 2026; Habitat server/characterFactory.js runs it):
//   node scripts/vault-artist/char-render.mjs --glb <model.glb> --out <folder> [--anims <animations folder>]
// Renders the finished character - the real model, not a drawing - front, side, back and three-quarter (1024 px,
// transparent, soft studio light), and with --anims a preview strip per clip: six moments of it side by side
// (anim-<clip>.png). Headless Chromium with three.js from AssetBench's node_modules.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const glb = arg('glb');
const out = arg('out');
const animDir = arg('anims');
if (!glb || !fs.existsSync(glb) || !out) { console.error('--glb and --out needed'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const anims = animDir && fs.existsSync(animDir) ? fs.readdirSync(animDir).filter((f) => f.endsWith('.glb')) : [];
const FRAMES = 6;
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://char.render';
const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="1024" height="1024"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2.5, 4, 3); scene.add(key);
const rim = new THREE.DirectionalLight(0xbcd4ff, 1.2); rim.position.set(-3, 2.5, -3); scene.add(rim);
const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 200);
const HALF_FOV = (28 * Math.PI) / 360;
const frameBox = (box, v, pad = 1.14) => {
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const c = sphere.center;
  const r = Math.max(sphere.radius, 0.01);
  // Bounding-sphere distance guarantees 100% of the character stays inside the perspective frustum from every angle.
  const dist = (r / Math.sin(HALF_FOV)) * pad;
  cam.near = Math.max(0.01, dist - r * 3);
  cam.far = Math.max(100, dist + r * 4);
  cam.updateProjectionMatrix();
  cam.position.copy(c).add(new THREE.Vector3(...v).normalize().multiplyScalar(dist));
  cam.lookAt(c);
};
const frame = (obj, v, pad = 1.14) => {
  obj.updateMatrixWorld(true);
  frameBox(new THREE.Box3().setFromObject(obj, true), v, pad);
};
const shots = {};
// Product views in the idle pose when there is one (a rig's bind pose can look odd), else the model as it is.
const idle = ${JSON.stringify(anims.find((f) => /^idle/i.test(f)) ?? null)};
let g;
if (idle) {
  const gi = await loader.loadAsync('${ORIGIN}/anim/' + idle);
  g = gi.scene;
  if (gi.animations[0]) { const m = new THREE.AnimationMixer(g); m.clipAction(gi.animations[0]).play(); m.setTime(0); g.updateMatrixWorld(true); }
} else g = (await loader.loadAsync('${ORIGIN}/model.glb')).scene;
scene.add(g);
const views = { front: [0, 0.08, 1], side: [1, 0.08, 0], back: [0, 0.08, -1], 'three-quarter': [0.75, 0.22, 0.95] };
for (const [name, v] of Object.entries(views)) { frame(g, v); r.render(scene, cam); shots[name] = r.domElement.toDataURL('image/png'); }
// Animation strips: each clip at ${FRAMES} moments, the camera fixed on the clip's whole movement.
const strips = {};
const stretch = {};
for (const file of ${JSON.stringify(anims)}) {
  const gl = await loader.loadAsync('${ORIGIN}/anim/' + file);
  scene.remove(g); g = gl.scene; scene.add(g);
  const clip = gl.animations[0];
  if (!clip) continue;
  const mixer = new THREE.AnimationMixer(g);
  mixer.clipAction(clip).play();
  // Frame the whole movement: the union of its skinned poses.
  const all = new THREE.Box3();
  for (let i = 0; i <= 8; i++) { mixer.setTime((clip.duration * i) / 8); g.updateMatrixWorld(true); all.union(new THREE.Box3().setFromObject(g, true)); }
  frameBox(all, [0.75, 0.22, 0.95], 1.14);
  strips[file] = [];
  // Does the mesh hold together? Its skinned size at each frame against the first (precise: through the bones).
  mixer.setTime(0); g.updateMatrixWorld(true);
  const base = new THREE.Box3().setFromObject(g, true).getSize(new THREE.Vector3()).length() || 1;
  let worstSize = 1;
  for (let i = 0; i < ${FRAMES}; i++) {
    mixer.setTime((clip.duration * (i + 0.5)) / ${FRAMES});
    g.updateMatrixWorld(true);
    const sz = new THREE.Box3().setFromObject(g, true).getSize(new THREE.Vector3()).length();
    worstSize = Math.max(worstSize, Number.isFinite(sz) ? sz / base : 99);
    r.render(scene, cam);
    strips[file].push(r.domElement.toDataURL('image/png'));
  }
  stretch[file] = worstSize;
}
window.result = { shots, strips, stretch };
</script></body></html>`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (u.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(glb) });
    if (u.pathname.startsWith('/anim/')) {
      const f = path.join(animDir, path.basename(decodeURIComponent(u.pathname.slice(6))));
      if (fs.existsSync(f)) return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(f) });
    }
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
  const { shots, strips, stretch } = await p.evaluate(() => window.result);
  const checks = [];
  // Each view: is the character actually there, and lit (not a blank or black render - broken materials show up here)?
  for (const [name, url] of Object.entries(shots)) {
    const buf = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(out, `${name}.png`), buf);
    const { data, info } = await sharp(buf).resize(256, 256).raw().toBuffer({ resolveWithObject: true });
    let cover = 0, light = 0;
    for (let i = 0; i < data.length; i += info.channels) if (data[i + 3] > 20) { cover++; light += (data[i] + data[i + 1] + data[i + 2]) / 3; }
    const share = cover / (256 * 256), mean = cover ? light / cover : 0;
    const lvl = share < 0.005 ? 'bad' : mean < 12 ? 'bad' : mean < 30 ? 'warn' : 'ok';
    checks.push({ level: lvl, title: `${name} render: ${lvl === 'ok' ? 'character visible, materials lit' : share < 0.005 ? 'nothing rendered' : 'renders almost black'}`, detail: `${(share * 100).toFixed(0)}% of the frame, brightness ${mean.toFixed(0)}/255`, file: `previews/${name}.png` });
  }
  const made = [];
  for (const [file, frames] of Object.entries(strips)) {
    const tiles = await Promise.all(frames.map((u) => sharp(Buffer.from(u.split(',')[1], 'base64')).resize(320, 320).png().toBuffer()));
    // Does it move? Compare each frame with the first, pixel by pixel.
    const raws = await Promise.all(tiles.map((t) => sharp(t).resize(96, 96).raw().toBuffer()));
    const diff = Math.max(...raws.slice(1).map((r) => { let d = 0; for (let i = 0; i < r.length; i++) d += Math.abs(r[i] - raws[0][i]); return d / r.length; }));
    const blown = (stretch[file] ?? 1) > 3;
    checks.push({ level: diff > 0.4 && !blown ? 'ok' : 'bad', title: `animations/${file}: ${blown ? 'the mesh stretches out of shape' : diff > 0.4 ? 'plays on the character and holds its shape' : 'looks frozen in the preview'}`, detail: `frame-to-frame change ${diff.toFixed(1)}, largest size ${(stretch[file] ?? 1).toFixed(2)}× its first frame`, file: `animations/${file}` });
    await sharp({ create: { width: 320 * tiles.length, height: 320, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(tiles.map((input, i) => ({ input, left: i * 320, top: 0 }))).png().toFile(path.join(out, `anim-${path.basename(file, '.glb')}.png`));
    made.push(path.basename(file, '.glb'));
  }
  console.log(JSON.stringify({ ok: true, views: Object.keys(shots), anims: made, checks }));
} finally {
  await b.close();
}
