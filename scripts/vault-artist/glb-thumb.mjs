// Batch studio 3/4 thumbnailer + inspector for GLB files (used by The Vault Keeper's Bulk Import):
//   node scripts/vault-artist/glb-thumb.mjs --list <json-file-of-glb-paths>
// Renders a clean 1024x1024 transparent PNG right beside each GLB (<name>.png) using one shared
// headless Chromium + Three.js session, with exact bounding-sphere framing so every model stays in bounds.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const listFile = arg('list');
const singleGlb = arg('glb');
let files = [];
if (listFile && fs.existsSync(listFile)) {
  files = JSON.parse(fs.readFileSync(listFile, 'utf8')).filter((f) => typeof f === 'string' && fs.existsSync(f));
} else if (singleGlb && fs.existsSync(singleGlb)) {
  files = [singleGlb];
}
if (!files.length) {
  console.log(JSON.stringify({ ok: true, results: [] }));
  process.exit(0);
}

const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://glb.thumb';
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
r.toneMappingExposure = 1.08;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x3b4459, 1.7));
const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(2.8, 4.2, 3.2); scene.add(key);
const rim = new THREE.DirectionalLight(0xbcd4ff, 1.3); rim.position.set(-3.2, 2.5, -3); scene.add(rim);
const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 200);
const HALF_FOV = (28 * Math.PI) / 360;

window.renderOne = async (idx) => {
  const gltf = await loader.loadAsync('${ORIGIN}/m/' + idx + '.glb');
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);

  let triangles = 0;
  let rigged = false;
  root.traverse((n) => {
    if (n.isSkinnedMesh) rigged = true;
    if (n.isMesh && n.geometry) {
      const idxAttr = n.geometry.index;
      const posAttr = n.geometry.attributes?.position;
      if (idxAttr) triangles += Math.round(idxAttr.count / 3);
      else if (posAttr) triangles += Math.round(posAttr.count / 3);
    }
  });
  const clips = (gltf.animations ?? []).map((a) => a.name).filter(Boolean).slice(0, 20);
  if (gltf.animations?.[0]) {
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(gltf.animations[0]).play();
    mixer.setTime(0);
    root.updateMatrixWorld(true);
  }

  const box = new THREE.Box3().setFromObject(root, true);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const c = sphere.center;
  const rad = Math.max(sphere.radius, 0.01);
  const dist = (rad / Math.sin(HALF_FOV)) * 1.15;
  cam.near = Math.max(0.01, dist - rad * 3);
  cam.far = Math.max(100, dist + rad * 4);
  cam.updateProjectionMatrix();
  cam.position.copy(c).add(new THREE.Vector3(0.72, 0.34, 0.95).normalize().multiplyScalar(dist));
  cam.lookAt(c);
  r.render(scene, cam);
  const dataUrl = r.domElement.toDataURL('image/png');
  scene.remove(root);
  return { dataUrl, triangles, rigged, clips };
};
window.ready = true;
</script></body></html>`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: PAGE });
    const m = /^\/m\/(\d+)\.glb$/.exec(u.pathname);
    if (m) {
      const f = files[Number(m[1])];
      if (f && fs.existsSync(f)) return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(f) });
    }
    if (u.pathname.startsWith('/three/')) {
      const f = path.join(THREE, u.pathname.slice('/three/'.length));
      if (f.startsWith(THREE) && fs.existsSync(f)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await p.goto(`${ORIGIN}/index.html`);
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 });

  const results = [];
  for (let i = 0; i < files.length; i++) {
    const glbPath = files[i];
    try {
      const res = await p.evaluate((idx) => window.renderOne(idx), i);
      const pngPath = glbPath.replace(/\.glb$/i, '.png');
      fs.writeFileSync(pngPath, Buffer.from(res.dataUrl.split(',')[1], 'base64'));
      results.push({ ok: true, file: glbPath, png: pngPath, triangles: res.triangles, rigged: res.rigged, clips: res.clips });
    } catch (e) {
      results.push({ ok: false, file: glbPath, error: e.message });
    }
  }
  console.log(JSON.stringify({ ok: true, results }));
} finally {
  await b.close();
}
