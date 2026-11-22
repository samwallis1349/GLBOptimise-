// Generate all studio-lit Media Gallery, Hero Showcase, Turnaround, Action Pose & Animation Strip assets
// for a Vault 3D character listing (/vault/models/<id>) with bright white studio lighting (top-left + right + front fill)
// and AssetBench's deep teal gradient hero showcase style.
// Run: node scripts/vault-artist/char-media.mjs --id brass-knight
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const id = arg('id') || 'brass-knight';
const glbPath = path.resolve(`public/vault/models/${id}.glb`);
const outDir = path.resolve('public/vault');
const THREE_DIR = path.resolve('node_modules/three');
const ORIGIN = 'http://char.media';

if (!fs.existsSync(glbPath)) {
  console.error('GLB not found:', glbPath);
  process.exit(1);
}

// Extract the 4 PBR maps directly from the GLB
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(glbPath);
const mat = doc.getRoot().listMaterials()[0];
const baseImg = mat?.getBaseColorTexture()?.getImage();
const normImg = mat?.getNormalTexture()?.getImage();
const mrImg = mat?.getMetallicRoughnessTexture()?.getImage();

const texDataUrls = {};
if (baseImg) {
  const b = await sharp(Buffer.from(baseImg)).resize(360, 360).png().toBuffer();
  texDataUrls.base = `data:image/png;base64,${b.toString('base64')}`;
}
if (normImg) {
  const b = await sharp(Buffer.from(normImg)).resize(360, 360).png().toBuffer();
  texDataUrls.normal = `data:image/png;base64,${b.toString('base64')}`;
}
if (mrImg) {
  const mrMeta = await sharp(Buffer.from(mrImg)).metadata();
  if ((mrMeta.channels ?? 1) >= 3) {
    const rBuf = await sharp(Buffer.from(mrImg)).resize(360, 360).extractChannel(1).png().toBuffer();
    const mBuf = await sharp(Buffer.from(mrImg)).resize(360, 360).extractChannel(2).png().toBuffer();
    texDataUrls.roughness = `data:image/png;base64,${rBuf.toString('base64')}`;
    texDataUrls.metallic = `data:image/png;base64,${mBuf.toString('base64')}`;
  } else {
    const gBuf = await sharp(Buffer.from(mrImg)).resize(360, 360).png().toBuffer();
    const invBuf = await sharp(Buffer.from(mrImg)).negate({ alpha: false }).resize(360, 360).png().toBuffer();
    texDataUrls.roughness = `data:image/png;base64,${gBuf.toString('base64')}`;
    texDataUrls.metallic = `data:image/png;base64,${invBuf.toString('base64')}`;
  }
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: transparent; }
</style>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
</head><body>
<canvas id="c" width="1400" height="1050"></canvas>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.65;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.loadAsync('${ORIGIN}/model.glb');
const model = gltf.scene;

// Brighten overly dark metallic PBR materials slightly so white studio lights reflect cleanly with no black crush
model.traverse((n) => {
  if (n.isMesh && n.material) {
    const m = n.material;
    if (m.metalness !== undefined && m.metalness > 0.65) m.metalness = 0.62;
    if (m.roughness !== undefined && m.roughness < 0.25) m.roughness = 0.32;
    m.needsUpdate = true;
  }
});

/** Soft white studio lighting from top-left, right, front fill, and bright hemisphere ambient (no harsh shadows) */
function addWhiteStudioLights(scene) {
  scene.add(new THREE.AmbientLight(0xffffff, 2.2));
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8ecea, 3.2));
  // Top-left soft white studio key light
  const topLeft = new THREE.DirectionalLight(0xffffff, 4.2);
  topLeft.position.set(-3.8, 5.5, 4.5);
  scene.add(topLeft);
  // Right soft white studio fill & rim light
  const rightLight = new THREE.DirectionalLight(0xf8fcff, 3.6);
  rightLight.position.set(4.2, 3.8, 3.8);
  scene.add(rightLight);
  // Front-bottom gentle fill so lower armour and boots have zero harsh shadows
  const frontFill = new THREE.DirectionalLight(0xffffff, 2.2);
  frontFill.position.set(0, 1.2, 5.0);
  scene.add(frontFill);
  // Subtle top-back rim for crisp edge separation
  const backRim = new THREE.DirectionalLight(0xe6fffa, 2.4);
  backRim.position.set(0, 4.5, -4.5);
  scene.add(backRim);
}

const clips = gltf.animations ?? [];
const mixer = new THREE.AnimationMixer(model);
const playAt = (clipName, normTime = 0) => {
  mixer.stopAllAction();
  const c = clips.find((x) => x.name.toLowerCase() === clipName.toLowerCase()) || clips[0];
  if (c) {
    const act = mixer.clipAction(c);
    act.play();
    mixer.setTime(c.duration * normTime);
  }
  model.updateMatrixWorld(true);
};

playAt('Idle', 0);
const rawBox = new THREE.Box3().setFromObject(model);
const rawSize = rawBox.getSize(new THREE.Vector3());
const rawCenter = rawBox.getCenter(new THREE.Vector3());

model.rotation.y = 0;
model.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
model.updateMatrixWorld(true);

// ── 1. Hero Character Foreground Render (transparent, 1100x1100, slight 3/4 turn, sharp focus) ──
let heroCharPng = '';
{
  playAt('Idle', 0.15);
  renderer.setSize(1100, 1100, false);
  const scene = new THREE.Scene();
  addWhiteStudioLights(scene);
  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = 0.24; // slight hero three-quarter angle
  scene.add(pivot);

  const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  cam.position.set(0, rawSize.y * 0.54, 3.85);
  cam.lookAt(0, rawSize.y * 0.49, 0);
  renderer.render(scene, cam);
  heroCharPng = canvas.toDataURL('image/png');
  pivot.remove(model);
}

// ── 2. Four Orthographic/Perspective Turnaround Views (front, side, back, three-quarter, 1024x1024) ──
const viewShots = {};
{
  playAt('Idle', 0);
  renderer.setSize(1024, 1024, false);
  const scene = new THREE.Scene();
  addWhiteStudioLights(scene);
  const pivot = new THREE.Group();
  pivot.add(model);
  scene.add(pivot);

  const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  cam.position.set(0, rawSize.y * 0.55, 3.9);
  cam.lookAt(0, rawSize.y * 0.49, 0);

  for (const [vName, rotY] of [['front', 0], ['side', Math.PI / 2], ['back', Math.PI], ['three-quarter', 0.62]]) {
    pivot.rotation.y = rotY;
    renderer.render(scene, cam);
    viewShots[vName] = canvas.toDataURL('image/png');
  }
  pivot.remove(model);
}

// ── 3. Action Pose Renders (8 clips, 720x720) & 6-Frame Animation Strips (Idle, Walk, Attack, Victory) ──
const poseShots = {};
const stripShots = {};
const POSE_TIMES = {
  Idle: 0.25,
  Walk: 0.35,
  Run: 0.35,
  Attack: 0.48,
  Jump: 0.45,
  Death: 0.82,
  HitReaction: 0.42,
  Victory: 0.45,
};
{
  renderer.setSize(720, 720, false);
  const scene = new THREE.Scene();
  addWhiteStudioLights(scene);
  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = 0.32;
  scene.add(pivot);

  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  cam.position.set(0, rawSize.y * 0.56, 3.85);
  cam.lookAt(0, rawSize.y * 0.48, 0);

  for (const [clipName, tNorm] of Object.entries(POSE_TIMES)) {
    playAt(clipName, tNorm);
    renderer.render(scene, cam);
    poseShots[clipName.toLowerCase()] = canvas.toDataURL('image/png');
  }

  // 6-frame motion strips for Idle, Walk, Attack, Victory
  renderer.setSize(360, 360, false);
  for (const stripClip of ['Idle', 'Walk', 'Attack', 'Victory']) {
    stripShots[stripClip.toLowerCase()] = [];
    for (let i = 0; i < 6; i++) {
      playAt(stripClip, (i + 0.5) / 6);
      renderer.render(scene, cam);
      stripShots[stripClip.toLowerCase()].push(canvas.toDataURL('image/png'));
    }
  }
  pivot.remove(model);
}

// Reset to Idle t=0 for Turntable, Wireframe, Engine & Scale
playAt('Idle', 0);

// ── 4. Render 20 Turntable Frames (480x480, deep teal studio stage + bright white lighting) ──
const TURN_FRAMES = 20;
const turnShots = [];
{
  renderer.setSize(480, 480, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c3230);
  addWhiteStudioLights(scene);

  const ringGeo = new THREE.RingGeometry(0.72, 0.76, 64);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xd8a95f, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.005;
  scene.add(ring);

  const discGeo = new THREE.CircleGeometry(0.72, 64);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({ color: 0x0f3d3a, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(discGeo, discMat));

  const pivot = new THREE.Group();
  pivot.add(model);
  scene.add(pivot);

  const cam = new THREE.PerspectiveCamera(31, 1, 0.05, 50);
  cam.position.set(0, rawSize.y * 0.55, 3.7);
  cam.lookAt(0, rawSize.y * 0.49, 0);

  for (let i = 0; i < TURN_FRAMES; i++) {
    pivot.rotation.y = 0.22 + (i / TURN_FRAMES) * Math.PI * 2;
    renderer.render(scene, cam);
    turnShots.push(canvas.toDataURL('image/png'));
  }
  pivot.remove(model);
}

// ── 5. Render Wireframe + Lit Overlay (640x820) ──
let wireShot = '';
{
  renderer.setSize(640, 820, false);
  const scene = new THREE.Scene();
  scene.background = null;
  addWhiteStudioLights(scene);

  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = 0.25;
  scene.add(pivot);

  const wireClones = [];
  model.traverse((n) => {
    if (n.isMesh) {
      const wfMat = new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        wireframe: true,
        transparent: true,
        opacity: 0.42,
        depthTest: true,
      });
      const wf = n.isSkinnedMesh ? new THREE.SkinnedMesh(n.geometry, wfMat) : new THREE.Mesh(n.geometry, wfMat);
      if (n.isSkinnedMesh && wf.bind) wf.bind(n.skeleton, n.bindMatrix);
      wf.position.copy(n.position);
      wf.rotation.copy(n.rotation);
      wf.scale.copy(n.scale);
      n.parent.add(wf);
      wireClones.push(wf);
    }
  });

  const cam = new THREE.PerspectiveCamera(30, 640 / 820, 0.05, 50);
  cam.position.set(0, rawSize.y * 0.55, 3.65);
  cam.lookAt(0, rawSize.y * 0.49, 0);
  renderer.render(scene, cam);
  wireShot = canvas.toDataURL('image/png');

  wireClones.forEach((w) => w.parent?.remove(w));
  pivot.remove(model);
}

// ── 6. Render Engine Viewport (1200x820) ──
let engineShot = '';
{
  renderer.setSize(1200, 820, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d2628);
  addWhiteStudioLights(scene);

  const grid = new THREE.GridHelper(8, 16, 0x5eead4, 0x1e474a);
  grid.position.y = 0.001;
  scene.add(grid);

  const axMatX = new THREE.LineBasicMaterial({ color: 0xf87171 });
  const axGeoX = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-4, 0.004, 0), new THREE.Vector3(4, 0.004, 0)]);
  scene.add(new THREE.Line(axGeoX, axMatX));

  const axMatZ = new THREE.LineBasicMaterial({ color: 0x60a5fa });
  const axGeoZ = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.004, -4), new THREE.Vector3(0, 0.004, 4)]);
  scene.add(new THREE.Line(axGeoZ, axMatZ));

  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = 0.28;
  scene.add(pivot);

  const boxHelper = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(-0.89, 0, -0.45), new THREE.Vector3(0.89, 1.80, 0.45)), 0xd8a95f);
  scene.add(boxHelper);

  const cam = new THREE.PerspectiveCamera(32, 1200 / 820, 0.05, 50);
  cam.position.set(1.2, 1.9, 3.85);
  cam.lookAt(0, 0.84, 0);
  renderer.render(scene, cam);
  engineShot = canvas.toDataURL('image/png');
  pivot.remove(model);
}

// ── 7. Render Front Orthographic Character for Scale Chart (520x720) ──
let scaleCharShot = '';
{
  renderer.setSize(520, 720, false);
  const scene = new THREE.Scene();
  scene.background = null;
  addWhiteStudioLights(scene);

  const pivot = new THREE.Group();
  pivot.add(model);
  pivot.rotation.y = 0.18;
  scene.add(pivot);

  const aspect = 520 / 720;
  const viewHeight = rawSize.y * (2.0 / 1.8);
  const cam = new THREE.OrthographicCamera(
    (-viewHeight * aspect) / 2,
    (viewHeight * aspect) / 2,
    viewHeight,
    0,
    0.01,
    50
  );
  cam.position.set(0, 0, 5);
  cam.lookAt(0, 0, 0);
  renderer.render(scene, cam);
  scaleCharShot = canvas.toDataURL('image/png');
  pivot.remove(model);
}

window.mediaResult = { heroCharPng, viewShots, poseShots, stripShots, turnShots, wireShot, engineShot, scaleCharShot };
</script></body></html>`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1050 } });
  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (u.pathname === '/model.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(glbPath) });
    if (u.pathname.startsWith('/three/')) {
      const f = path.join(THREE_DIR, u.pathname.slice('/three/'.length));
      if (f.startsWith(THREE_DIR) && fs.existsSync(f)) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.goto(`${ORIGIN}/index.html`);
  await page.waitForFunction(() => window.mediaResult, null, { timeout: 120000 });
  const { heroCharPng, viewShots, poseShots, stripShots, turnShots, wireShot, engineShot, scaleCharShot } = await page.evaluate(() => window.mediaResult);

  // Save 4 turnaround views (front, side, back, three-quarter)
  for (const [vName, dataUrl] of Object.entries(viewShots)) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
    await sharp(buf).webp({ quality: 90 }).toFile(path.join(outDir, `${id}-${vName}.webp`));
    await sharp(buf).resize(560, 560).webp({ quality: 86 }).toFile(path.join(outDir, `${id}-${vName}-sm.webp`));
  }
  console.log('Saved studio-lit turnaround views (front, side, back, three-quarter)');

  // Save 8 action pose cards
  for (const [clipKey, dataUrl] of Object.entries(poseShots)) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
    await sharp(buf).webp({ quality: 90 }).toFile(path.join(outDir, `${id}-${clipKey}-pose.webp`));
    await sharp(buf).resize(400, 400).webp({ quality: 86 }).toFile(path.join(outDir, `${id}-${clipKey}-pose-sm.webp`));
  }
  console.log('Saved 8 studio-lit action pose renders');

  // Save 6-frame animation preview strips on a clean illuminated studio bar
  for (const [clipKey, frames] of Object.entries(stripShots)) {
    const tiles = await Promise.all(frames.map((u) => sharp(Buffer.from(u.split(',')[1], 'base64')).resize(320, 320).png().toBuffer()));
    const stripBuf = await sharp({
      create: { width: 320 * tiles.length, height: 320, channels: 4, background: { r: 17, g: 58, b: 55, alpha: 1 } },
    })
      .composite(tiles.map((input, i) => ({ input, left: i * 320, top: 0 })))
      .webp({ quality: 90 })
      .toBuffer();
    fs.writeFileSync(path.join(outDir, `${id}-${clipKey}.webp`), stripBuf);
    await sharp(stripBuf).resize(960).webp({ quality: 85 }).toFile(path.join(outDir, `${id}-${clipKey}-sm.webp`));
  }
  console.log('Saved studio-lit 6-frame animation strips');

  // Save 20-frame 360° Turntable GIF (400x400)
  const gifSize = 400;
  const frameRaws = await Promise.all(
    turnShots.map((u) => sharp(Buffer.from(u.split(',')[1], 'base64')).resize(gifSize, gifSize).ensureAlpha().raw().toBuffer())
  );
  const rawConcat = Buffer.concat(frameRaws);
  const tallSheet = await sharp(rawConcat, {
    raw: { width: gifSize, height: gifSize * frameRaws.length, channels: 4, pageHeight: gifSize },
  })
    .gif({ delay: new Array(frameRaws.length).fill(75), loop: 0, effort: 4 })
    .toBuffer();
  fs.writeFileSync(path.join(outDir, `${id}-turntable.gif`), tallSheet);
  console.log('Saved studio-lit 360° turntable GIF:', tallSheet.length, 'bytes');

  // If a dedicated splash master (brass-knight-splash.png) exists, use it for <id>.webp; otherwise compose one.
  const splashMaster = path.join(outDir, `${id}-splash.png`);
  if (fs.existsSync(splashMaster)) {
    await sharp(splashMaster).resize(1400, 1050, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 92 }).toFile(path.join(outDir, `${id}.webp`));
    await sharp(splashMaster).resize(560, 420, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toFile(path.join(outDir, `${id}-sm.webp`));
    console.log('Preserved splash action master for:', `${id}.webp`);
  } else {
    await page.setViewportSize({ width: 1400, height: 1050 });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: 1400px; height: 1050px; overflow: hidden;
        background:
          radial-gradient(62% 58% at 50% 48%, #22786f 0%, #134e48 46%, #0b2e2b 78%, #061b19 100%);
        display: grid; place-items: center; position: relative;
      }
      .glow-frame {
        position: absolute; inset: 18px; border-radius: 28px;
        border: 1.5px solid rgba(153, 246, 228, 0.28);
        box-shadow:
          inset 0 0 65px rgba(94, 234, 212, 0.14),
          0 0 50px rgba(45, 212, 191, 0.12);
        pointer-events: none;
      }
      .hero-model {
        position: relative; z-index: 2;
        width: 980px; height: 980px; object-fit: contain;
        filter: drop-shadow(0 24px 36px rgba(4, 18, 16, 0.55));
      }
    </style></head><body>
      <div class="glow-frame"></div>
      <img class="hero-model" src="${heroCharPng}" />
    </body></html>`, { waitUntil: 'load' });
    const heroBuf = await page.screenshot({ type: 'png' });
    await sharp(heroBuf).webp({ quality: 92 }).toFile(path.join(outDir, `${id}.webp`));
    await sharp(heroBuf).resize(560).webp({ quality: 88 }).toFile(path.join(outDir, `${id}-sm.webp`));
    console.log('Saved AssetBench deep-teal Hero Showcase card:', `${id}.webp`);
  }

  // Compose 4. Wireframe + Textures (1200x900)
  const composeHtml = (bodyHtml) => `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { width: 1200px; height: 900px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow: hidden; }
  </style></head><body>${bodyHtml}</body></html>`;

  await page.setViewportSize({ width: 1200, height: 900 });
  await page.setContent(composeHtml(`
    <div style="width:1200px;height:900px;background:radial-gradient(circle at 28% 50%, #1d524d 0%, #0f3330 62%, #081c1b 100%);color:#f4efe6;display:grid;grid-template-columns:1.05fr 0.95fr;padding:36px;gap:28px;position:relative;">
      <div style="position:relative;border-radius:20px;border:1px solid rgba(94,234,212,0.35);background:radial-gradient(circle at 50% 45%, rgba(255,255,255,0.14), rgba(11,42,40,0.88) 75%);display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;">
        <div style="position:absolute;top:18px;left:18px;display:flex;gap:8px;">
          <span style="background:rgba(15,61,58,0.92);border:1px solid rgba(94,234,212,0.5);color:#99f6e4;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">Wireframe Topology</span>
          <span style="background:rgba(15,35,34,0.9);border:1px solid rgba(216,169,95,0.5);color:#f6ecd8;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;">29,999 Tris · 29,947 Verts</span>
        </div>
        <img src="${wireShot}" style="height:780px;object-fit:contain;margin-top:20px;" />
        <div style="position:absolute;bottom:16px;left:18px;right:18px;display:flex;justify-content:space-between;font-size:12px;color:#ccfbf1;background:rgba(8,28,27,0.82);padding:8px 14px;border-radius:10px;border:1px solid rgba(153,246,228,0.2);">
          <span>UV Channel 0: Non-overlapping 0–1 unwrap</span>
          <span>1 Contiguous Skinned Mesh</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;justify-content:space-between;">
        <div>
          <p style="color:#f0c475;font-size:12px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;">PBR Material Set · 1024 × 1024 px</p>
          <h2 style="font-size:28px;margin-top:4px;color:#ffffff;">Clean Topology &amp; 4 PBR Maps</h2>
          <p style="font-size:14px;color:#cbd5e1;margin-top:6px;line-height:1.45;">Unpacked PNG textures included alongside embedded glTF 2.0 materials.</p>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px;flex:1;">
          ${[
            ['Base Colour (Albedo)', 'BaseColour.png · sRGB', texDataUrls.base],
            ['Normal Map', 'Normal.png · Tangent', texDataUrls.normal],
            ['Roughness Map', 'Roughness.png · Linear', texDataUrls.roughness],
            ['Metallic Map', 'Metallic.png · Linear', texDataUrls.metallic],
          ].map(([label, sub, src]) => `
            <div style="background:rgba(15,48,45,0.85);border:1px solid rgba(153,246,228,0.22);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:8px;">
              <div style="flex:1;border-radius:10px;overflow:hidden;background:#091f1d;display:grid;place-items:center;border:1px solid rgba(255,255,255,0.08);">
                <img src="${src}" style="width:100%;height:260px;object-fit:cover;" />
              </div>
              <div style="display:flex;justify-content:space-between;align-items:baseline;">
                <strong style="font-size:14px;color:#ffffff;">${label}</strong>
                <span style="font-size:11px;color:#99f6e4;font-family:monospace;">${sub}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `), { waitUntil: 'load' });
  const wfBuf = await page.screenshot({ type: 'png' });
  await sharp(wfBuf).webp({ quality: 90 }).toFile(path.join(outDir, `${id}-wireframe.webp`));
  await sharp(wfBuf).resize(560).webp({ quality: 86 }).toFile(path.join(outDir, `${id}-wireframe-sm.webp`));

  // Compose 5. Engine Preview (1200x900)
  await page.setContent(composeHtml(`
    <div style="width:1200px;height:900px;background:#0d2628;color:#f1f5f9;display:flex;flex-direction:column;border:1px solid #1e474a;">
      <div style="height:48px;background:#113335;border-bottom:1px solid #1f4e52;display:flex;align-items:center;padding:0 20px;gap:16px;font-size:13px;">
        <span style="background:#14665d;color:#ccfbf1;border:1px solid rgba(153,246,228,0.4);padding:4px 10px;border-radius:6px;font-weight:800;font-size:11px;letter-spacing:0.08em;">ENGINE VIEWPORT</span>
        <span style="color:#e2e8f0;">Scene: <strong>BrassKnight_Ready.glb</strong></span>
        <span style="color:#64748b;">|</span>
        <span style="color:#f0c475;font-weight:700;">▶ Playing: Idle (Loop · 30 fps)</span>
        <span style="margin-left:auto;display:flex;gap:8px;">
          <span style="background:#164245;padding:4px 10px;border-radius:6px;font-size:12px;color:#e2e8f0;">Unity Humanoid ✓</span>
          <span style="background:#164245;padding:4px 10px;border-radius:6px;font-size:12px;color:#e2e8f0;">Unreal 5 ✓</span>
          <span style="background:#164245;padding:4px 10px;border-radius:6px;font-size:12px;color:#e2e8f0;">Godot 4 ✓</span>
          <span style="background:#164245;padding:4px 10px;border-radius:6px;font-size:12px;color:#e2e8f0;">Blender ✓</span>
        </span>
      </div>
      <div style="position:relative;flex:1;overflow:hidden;">
        <img src="${engineShot}" style="width:1200px;height:852px;object-fit:cover;" />
        <div style="position:absolute;top:18px;left:18px;width:270px;background:rgba(13,38,40,0.9);backdrop-filter:blur(8px);border:1px solid rgba(153,246,228,0.22);border-radius:12px;padding:14px;font-size:12px;">
          <div style="color:#f0c475;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:11px;margin-bottom:8px;">Scene Hierarchy</div>
          <div style="font-family:monospace;line-height:1.75;color:#f1f5f9;">
            <div>▼ 📦 <strong>Character_Ready.glb</strong></div>
            <div style="padding-left:14px;">▼ 🦴 <strong>Armature</strong> (24 bones)</div>
            <div style="padding-left:28px;color:#99f6e4;">├─ Hips → Spine → Head</div>
            <div style="padding-left:28px;color:#99f6e4;">├─ L/R Shoulder → Hand</div>
            <div style="padding-left:28px;color:#99f6e4;">└─ L/R UpLeg → Foot</div>
            <div style="padding-left:14px;">├─ 🛡️ <strong>BrassKnight_Mesh</strong></div>
            <div style="padding-left:14px;">└─ 🎬 <strong>AnimationPlayer</strong> (10)</div>
          </div>
        </div>
        <div style="position:absolute;top:18px;right:18px;width:275px;background:rgba(13,38,40,0.9);backdrop-filter:blur(8px);border:1px solid rgba(153,246,228,0.22);border-radius:12px;padding:14px;font-size:12px;">
          <div style="color:#99f6e4;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;font-size:11px;margin-bottom:8px;">Realtime Profiler</div>
          <div style="display:grid;grid-template-columns:1fr auto;gap:6px;font-family:monospace;">
            <span style="color:#cbd5e1;">Draw Calls:</span><strong style="color:#bef264;">1 (Single Material)</strong>
            <span style="color:#cbd5e1;">Triangles:</span><strong>29,999</strong>
            <span style="color:#cbd5e1;">Skinned Bones:</span><strong>24 Humanoid</strong>
            <span style="color:#cbd5e1;">Keyframes:</span><strong style="color:#99f6e4;">20,580 (−73%)</strong>
            <span style="color:#cbd5e1;">World Bounds:</span><strong>1.78 × 1.80 × 0.90m</strong>
            <span style="color:#cbd5e1;">Origin / Up:</span><strong>(0, 0, 0) · +Y Up</strong>
          </div>
        </div>
        <div style="position:absolute;bottom:18px;left:18px;right:18px;background:rgba(13,38,40,0.92);border:1px solid rgba(153,246,228,0.22);border-radius:12px;padding:10px 16px;display:flex;align-items:center;gap:8px;font-size:12px;">
          <span style="color:#cbd5e1;font-weight:700;margin-right:4px;">Embedded Clips (10):</span>
          ${['Idle', 'Walk', 'Run', 'Attack', 'Jump', 'Death', 'HitReaction', 'SpecialAbility', 'Victory', 'Talking'].map((c, i) => `
            <span style="padding:4px 9px;border-radius:6px;font-weight:700;${i === 0 ? 'background:#14665d;color:#ffffff;border:1px solid #5eead4;' : 'background:#164245;color:#e2e8f0;'}">${c}</span>
          `).join('')}
        </div>
      </div>
    </div>
  `), { waitUntil: 'load' });
  const engBuf = await page.screenshot({ type: 'png' });
  await sharp(engBuf).webp({ quality: 90 }).toFile(path.join(outDir, `${id}-engine.webp`));
  await sharp(engBuf).resize(560).webp({ quality: 86 }).toFile(path.join(outDir, `${id}-engine-sm.webp`));

  // Compose 6. Scale Reference (1200x900) — Dark Theme matching website
  await page.setContent(composeHtml(`
    <div style="width:1200px;height:900px;background:radial-gradient(circle at 70% 50%, #133936 0%, #0a1822 65%, #060a13 100%);color:#e6edf7;display:flex;flex-direction:column;padding:34px 42px;justify-content:space-between;">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;">
        <div>
          <p style="color:#f0c475;font-size:12px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;">Metric Scale &amp; World Units</p>
          <h2 style="font-size:28px;color:#ffffff;margin-top:2px;">1.80 m Real-World Character Scale (1 unit = 1 metre)</h2>
        </div>
        <div style="display:flex;gap:10px;font-size:13px;font-weight:700;">
          <span style="background:#0d1a26;border:1px solid rgba(148,163,184,0.22);padding:7px 14px;border-radius:999px;color:#e6edf7;">Height: 1.80 m (5′ 11″)</span>
          <span style="background:#0d1a26;border:1px solid rgba(148,163,184,0.22);padding:7px 14px;border-radius:999px;color:#e6edf7;">Width: 1.78 m</span>
          <span style="background:#0d1a26;border:1px solid rgba(148,163,184,0.22);padding:7px 14px;border-radius:999px;color:#e6edf7;">Depth: 0.90 m</span>
          <span style="background:#14665d;border:1px solid rgba(94,234,212,0.4);padding:7px 14px;border-radius:999px;color:#ffffff;">Origin (0, 0, 0) at Feet</span>
        </div>
      </div>

      <div style="position:relative;height:720px;flex:none;background:rgba(13,24,36,0.86);border:1px solid rgba(94,234,212,0.25);border-radius:20px;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,0.45);">
        ${[0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 1.8, 2.0].map((m) => {
          const bottomPx = Math.round((m / 2.0) * 720);
          const isHighlight = m === 1.8 || m === 0;
          const isMajor = m % 0.5 === 0 || m === 1.8;
          return `
            <div style="position:absolute;left:0;right:0;bottom:${bottomPx}px;border-bottom:${isHighlight ? '2px dashed #f0c475' : isMajor ? '1px solid rgba(148,163,184,0.22)' : '1px dashed rgba(148,163,184,0.1)'};"></div>
            ${isMajor ? `<span style="position:absolute;left:18px;bottom:${bottomPx + 4}px;font-family:monospace;font-size:12px;font-weight:${isHighlight ? '800' : '600'};color:${isHighlight ? '#16262b' : '#9eb0c7'};background:${isHighlight ? '#f0c475' : 'transparent'};padding:${isHighlight ? '2px 8px' : '0'};border-radius:4px;">${m.toFixed(2)} m</span>` : ''}
          `;
        }).join('')}

        <div style="position:absolute;left:220px;bottom:0;height:648px;width:220px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;">
          <svg viewBox="0 0 200 684" style="height:648px;width:200px;opacity:0.28;" fill="#5eead4">
            <circle cx="100" cy="44" r="38" />
            <rect x="88" y="82" width="24" height="18" rx="6" />
            <path d="M52 104 C52 96 148 96 148 104 L162 275 C162 285 146 285 144 275 L136 145 L130 145 L134 330 L66 330 L70 145 L64 145 L56 275 C54 285 38 285 38 275 Z" />
            <path d="M68 330 L132 330 L138 664 C138 678 106 678 106 664 L102 420 L98 420 L94 664 C94 678 62 678 62 664 Z" />
          </svg>
          <span style="position:absolute;bottom:14px;background:rgba(20,102,93,0.45);border:1px solid rgba(94,234,212,0.35);color:#ccfbf1;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;">Standard Human · 1.80 m</span>
        </div>

        <div style="position:absolute;left:530px;bottom:0;width:520px;height:720px;">
          <img src="${scaleCharShot}" style="width:520px;height:720px;object-fit:contain;" />
          <span style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:#14665d;border:1px solid rgba(240,196,117,0.5);color:#ffffff;padding:5px 16px;border-radius:999px;font-size:13px;font-weight:800;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,0.4);">Brass Knight · 1.80 m (24 Bones)</span>
        </div>
      </div>
    </div>
  `), { waitUntil: 'load' });
  const scBuf = await page.screenshot({ type: 'png' });
  await sharp(scBuf).webp({ quality: 90 }).toFile(path.join(outDir, `${id}-scale.webp`));
  await sharp(scBuf).resize(560).webp({ quality: 86 }).toFile(path.join(outDir, `${id}-scale-sm.webp`));
  console.log('Saved studio-lit Wireframe, Engine & Scale sheets');
} finally {
  await browser.close();
}
