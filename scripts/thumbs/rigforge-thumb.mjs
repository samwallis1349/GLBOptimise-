// Thumbnail for RigForge (1 Jan 2027): BenchBot in an A-pose with its skeleton and gold joint markers glowing through.
// Same family as character-tools-thumbs.mjs: navy studio, dark plinth, teal + gold light, no UI and no text. Square
// with the robot central, because the home cards crop from 4:3 to a tall 2:3.
//   node scripts/thumbs/rigforge-thumb.mjs --out public/thumbnails/rigforge.webp
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg('out', 'public/thumbnails/rigforge.webp'));
const S = 1024, SS = 2, ORIGIN = 'http://thumb.render', THREE_DIR = path.resolve('node_modules/three');
const BOT = process.env.BOT || 'public/hero/cinematic/benchbot-hero.glb';

async function render(size) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const { EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js');
  const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js');
  const { UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js');
  const { OutputPass } = await import('three/addons/postprocessing/OutputPass.js');
  const TEAL = 0x3fe0dc, GOLD = 0xffb545;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const S = new THREE.Scene();
  { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
    const gr = g.createRadialGradient(512, 460, 0, 512, 512, 620);
    gr.addColorStop(0, '#2a3a52'); gr.addColorStop(0.5, '#172233'); gr.addColorStop(1, '#0c131f');
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; S.background = t; }
  { const e = new THREE.Scene(); e.background = new THREE.Color(0x0a1322);
    const box = (col, i, p, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: 2 })); m.position.set(...p); m.lookAt(0, 0, 0); e.add(m); };
    box(0xffffff, 7, [3, 6, 5], 5, 3); box(0xdce8ff, 2.5, [-5, 2, 5], 2, 5); box(TEAL, 5, [-6, 1.5, -3], 1.5, 6); box(GOLD, 5, [6, 1, -3], 1.5, 6);
    S.environment = new THREE.PMREMGenerator(r).fromScene(e, 0.03).texture; S.environmentIntensity = 0.75; }
  const light = (l, p, t) => { l.position.set(...p); if (t) { l.target.position.set(...t); S.add(l.target); } S.add(l); return l; };
  const key = light(new THREE.SpotLight(0xfff4e6, 90, 20, 0.5, 0.7, 1.6), [2.8, 5.5, 5], [0, 0.8, 0]);
  key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  light(new THREE.DirectionalLight(TEAL, 2.6), [-4, 2.5, -3.5]);
  light(new THREE.DirectionalLight(GOLD, 2.2), [4, 2, -3.5]);

  // two-step plinth with a teal and a gold ring
  const dark = new THREE.MeshStandardMaterial({ color: 0x131c2b, roughness: 0.32, metalness: 0.75 });
  for (const [radius, y, col] of [[0.86, -0.07, TEAL], [1.06, -0.21, GOLD]]) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.03, 0.14, 96), dark); d.position.y = y; d.receiveShadow = true; S.add(d);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.008, 8, 160), new THREE.MeshBasicMaterial({ color: col }));
    ring.rotation.x = Math.PI / 2; ring.position.y = y + 0.07; S.add(ring);
  }

  const bot = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/bot.glb')).scene;
  S.add(bot);
  bot.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  const bone = (n) => bot.getObjectByName(n);
  bot.updateMatrixWorld(true);
  // A-pose: swing each upper arm so the arm points 40 degrees below level
  for (const side of ['Left', 'Right']) {
    const a = bone(side + 'UpperArm'), b = bone(side + 'Hand');
    const from = b.getWorldPosition(V()).sub(a.getWorldPosition(V())).normalize();
    const sign = Math.sign(from.x) || 1, down = THREE.MathUtils.degToRad(40);
    const swing = new THREE.Quaternion().setFromUnitVectors(from, V(sign * Math.cos(down), -Math.sin(down), 0));
    const world = a.getWorldQuaternion(new THREE.Quaternion()).premultiply(swing);
    a.quaternion.copy(a.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    bot.updateMatrixWorld(true);
  }
  const box = () => new THREE.Box3().setFromObject(bot, true);
  bot.scale.multiplyScalar(2.12 / (box().max.y - box().min.y)); bot.updateMatrixWorld(true);
  bot.position.y -= box().min.y; bot.updateMatrixWorld(true);

  const at = (n) => bone(n)?.getWorldPosition(V());
  const chains = [['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head']];
  for (const s of ['Left', 'Right']) {
    chains.push(['UpperChest', s + 'Shoulder', s + 'UpperArm', s + 'LowerArm', s + 'Hand']);
    chains.push(['Hips', s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', s + 'Toes']);
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring']) chains.push([s + 'Hand', s + f + (f === 'Thumb' ? 'Metacarpal' : 'Proximal'), s + f + (f === 'Thumb' ? 'Proximal' : 'Intermediate'), s + f + 'Distal']);
  }
  const overlay = (geometry, color, opacity = 1) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity }));
    m.renderOrder = 10; S.add(m); return m;
  };
  const seen = new Set();
  for (const chain of chains) {
    const points = chain.map((n) => [n, at(n)]).filter(([, p]) => p);
    const hand = /Hand$/.test(chain[0]);
    for (let i = 0; i < points.length; i++) {
      const [name, p] = points[i];
      if (i) { // bone as a thin diamond, like a rig viewport
        const a = points[i - 1][1], d = p.clone().sub(a), len = d.length(), w = hand ? 0.007 : Math.min(0.03, len * 0.14);
        const g = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(w, len * 0.22), new THREE.Vector2(0, len)], 4);
        const b = overlay(g, GOLD, 0.92); b.position.copy(a); b.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
      }
      if (seen.has(name)) continue;
      seen.add(name);
      overlay(new THREE.SphereGeometry(hand && i ? 0.01 : 0.022, 16, 12), 0xfff1cf).position.copy(p);
    }
  }
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  cam.position.set(0.55, 1.75, 6.1); cam.lookAt(0, 0.86, 0);
  cam.updateMatrixWorld();
  // joint markers the user drags: teal rings facing the camera
  for (const n of ['Head', 'Hips', 'LeftUpperArm', 'RightUpperArm', 'LeftLowerArm', 'RightLowerArm', 'LeftHand', 'RightHand', 'LeftLowerLeg', 'RightLowerLeg', 'LeftFoot', 'RightFoot']) {
    const p = at(n);
    if (!p) continue;
    const ring = overlay(new THREE.TorusGeometry(0.065, 0.006, 8, 48), TEAL, 0.95);
    ring.position.copy(p); ring.quaternion.copy(cam.quaternion);
  }

  const comp = new EffectComposer(r);
  comp.addPass(new RenderPass(S, cam));
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(size, size), 0.35, 0.4, 0.92));
  comp.addPass(new OutputPass());
  comp.render();
  window.__done = true;
}

const html = `<!doctype html><html><body style="margin:0"><canvas id="c" width="${S * SS}" height="${S * SS}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">(${render.toString()})(${S * SS});</script></body></html>`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: S, height: S } });
page.on('pageerror', (e) => console.error('PAGEERR', e.message));
await page.route(`${ORIGIN}/**`, async (route) => {
  const u = new URL(route.request().url()).pathname;
  if (u === '/') return route.fulfill({ contentType: 'text/html', body: html });
  if (u === '/bot.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(BOT) });
  const f = path.join(THREE_DIR, u.replace('/three/', ''));
  return u.startsWith('/three/') && fs.existsSync(f) ? route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' });
});
await page.goto(`${ORIGIN}/`);
await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
const png = await page.$eval('#c', (c) => c.toDataURL('image/png'));
await browser.close();
await sharp(Buffer.from(png.split(',')[1], 'base64')).resize(S, S).webp({ quality: 88 }).toFile(out);
console.log(out);
