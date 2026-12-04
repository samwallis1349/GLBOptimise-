// RetopoLab thumbnail (4 Dec 2026, user: "make a thumbnail for this tool, it's a retopology tool, alike other tools ...
// use our robot"). In the style of the Reduce Polys card: dark navy, the hero split down the middle by a glowing line.
// BenchBot: the original dense triangle mesh in gold wire on the left, the clean quad mesh RetopoLab made from him on
// the right (cyan quad edges over clay).
//   node scripts/thumbs/retopolab-thumb.mjs --obj <benchbot-quads.obj from RetopoLab's "Quad .obj" export>
//     -> public/thumbnails/retopolab.webp (1024 x 1024)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb', 'public/vault/models/benchbot.glb'));
const obj = path.resolve(arg('obj', 'benchbot-quads.obj'));
const out = path.resolve('public/thumbnails/retopolab.webp');
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://thumb.render';
const S = 1024;

const PAGE = `<!doctype html><html><body style="margin:0;background:#000">
<canvas id="c" width="${S}" height="${S}"></canvas><canvas id="o" width="${S}" height="${S}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const S = ${S};
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.setClearColor(0x000000, 0);
const lights = (scene) => {
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a2238, 1.5));
  const k = new THREE.DirectionalLight(0xffe2b8, 2.6); k.position.set(3, 5, 4); scene.add(k);
  const rim = new THREE.DirectionalLight(0x6fd8ff, 2.2); rim.position.set(-4, 2, -3); scene.add(rim);
};
// fit an object: feet on the floor, 2 m tall, centred on x/z
const fit = (o) => {
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o, true);
  const s = 2 / (b.max.y - b.min.y);
  const g = new THREE.Group(); g.add(o);
  o.scale.multiplyScalar(s);
  o.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(o, true);
  o.position.sub(new THREE.Vector3((b2.min.x + b2.max.x) / 2, b2.min.y, (b2.min.z + b2.max.z) / 2));
  return g;
};

// left: the original, gold clay + its dense triangle wire
const A = new THREE.Scene(); lights(A);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const orig = new THREE.Group();
gltf.scene.updateMatrixWorld(true);
gltf.scene.traverse((m) => {
  if (!m.isMesh) return;
  const geo = m.geometry.clone();
  if (geo.attributes.position.normalized || geo.attributes.position.array.constructor !== Float32Array) {
    const p = geo.attributes.position; const f = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { f[i * 3] = p.getX(i); f[i * 3 + 1] = p.getY(i); f[i * 3 + 2] = p.getZ(i); }
    geo.setAttribute('position', new THREE.BufferAttribute(f, 3));
  }
  geo.applyMatrix4(m.matrixWorld);
  geo.computeVertexNormals();
  orig.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x6b4a1c, metalness: 0.55, roughness: 0.45 })));
  orig.add(new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.85 })));
});
A.add(fit(orig));

// right: RetopoLab's quads, cool clay + cyan quad edges (each face's own outline, so quads read as quads)
const B = new THREE.Scene(); lights(B);
const txt = await (await fetch('${ORIGIN}/quads.obj')).text();
const V = []; const F = [];
for (const line of txt.split('\\n')) {
  if (line.startsWith('v ')) { const [, x, y, z] = line.trim().split(/\\s+/); V.push(+x, +y, +z); }
  else if (line.startsWith('f ')) F.push(line.trim().split(/\\s+/).slice(1).map((t) => parseInt(t, 10) - 1));
}
const tri = []; const edges = [];
for (const f of F) {
  for (let i = 1; i < f.length - 1; i++) tri.push(f[0], f[i], f[i + 1]);
  for (let i = 0; i < f.length; i++) edges.push(f[i], f[(i + 1) % f.length]);
}
const pos = new THREE.Float32BufferAttribute(V, 3);
const mg = new THREE.BufferGeometry(); mg.setAttribute('position', pos); mg.setIndex(tri); mg.computeVertexNormals();
const eg = new THREE.BufferGeometry(); eg.setAttribute('position', pos); eg.setIndex(edges);
const quad = new THREE.Group();
quad.add(new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: 0x1d3b52, metalness: 0.35, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
quad.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x5ff0ff })));
B.add(fit(quad));

// one camera for both, a 3/4 front view
const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
cam.position.set(1.6, 1.55, 5.6);
cam.lookAt(0, 0.98, 0);
r.setScissorTest(true);
r.setScissor(0, 0, S / 2, S); r.setViewport(0, 0, S, S); r.render(A, cam);
r.setScissor(S / 2, 0, S / 2, S); r.render(B, cam);

// compose: navy backdrop, faint stars, the render, the glowing seam
const o = document.getElementById('o'); const x = o.getContext('2d');
let g = x.createRadialGradient(512, 470, 40, 512, 512, 720); g.addColorStop(0, '#1c2a45'); g.addColorStop(0.55, '#0e1628'); g.addColorStop(1, '#060a13');
x.fillStyle = g; x.fillRect(0, 0, S, S);
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(170,200,255,' + (0.12 + rnd() * 0.4) + ')'; x.beginPath(); x.arc(rnd() * S, rnd() * S, rnd() * 1.6 + 0.4, 0, 7); x.fill(); }
// a faint floor grid under him
x.save(); x.globalAlpha = 0.18; x.strokeStyle = '#5ff0ff'; x.lineWidth = 1;
for (let i = -8; i <= 8; i++) { x.beginPath(); x.moveTo(512 + i * 70, 860); x.lineTo(512 + i * 140, 1024); x.stroke(); }
for (let j = 0; j < 4; j++) { const y = 860 + j * j * 14 + j * 10; x.beginPath(); x.moveTo(0, y); x.lineTo(S, y); x.stroke(); }
x.restore();
x.drawImage(document.getElementById('c'), 0, 0);
const seam = x.createLinearGradient(0, 40, 0, 980); seam.addColorStop(0, 'rgba(95,240,255,0)'); seam.addColorStop(0.5, 'rgba(95,240,255,1)'); seam.addColorStop(1, 'rgba(95,240,255,0)');
x.shadowColor = '#5ff0ff'; x.shadowBlur = 24; x.fillStyle = seam; x.fillRect(510, 40, 4, 940); x.shadowBlur = 0;
window.result = o.toDataURL('image/png');
</script></body></html>`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: S, height: S } });
  await p.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (u.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(glb) });
    if (u.pathname === '/quads.obj') return route.fulfill({ contentType: 'text/plain', body: fs.readFileSync(obj) });
    if (u.pathname.startsWith('/three/')) {
      const f = path.join(THREE, u.pathname.slice('/three/'.length));
      if (f.startsWith(THREE) && fs.existsSync(f)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${ORIGIN}/index.html`);
  await p.waitForFunction(() => window.result, null, { timeout: 300000 }).catch(() => { throw new Error(errs[0] || 'did not render in time'); });
  const url = await p.evaluate(() => window.result);
  await sharp(Buffer.from(url.split(',')[1], 'base64')).webp({ quality: 88 }).toFile(out);
  console.log(out, fs.statSync(out).size);
} finally {
  await b.close();
}
