// Robot Lair sprites of our robot, the AssetBench Robot (4 Dec 2026, user: "convert our new robot to isometric sprites
// have them walking around the lair, sit one at the computer").
//   node scripts/vault-models/benchbot-lair-sprites.mjs [--glb public/vault/models/benchbot.glb] [--out public/vault/lair/benchbot]
// Same orthographic room camera as benchbot-work-sprites.mjs (30 deg up, turned 45 deg; 320 px frames, 2.8 m across),
// one WebP strip of FRAMES frames per sprite:
//   walk-<yaw>.webp  his Walk clip in place, facing yaw 0 (down-left on screen), 90 (down-right), 180 (up-right), 270 (up-left)
//   idle-<yaw>.webp  his Idle clip, the same four facings
//   work.webp        standing at a bench, typing (yaw 180, up-right)
//   sit.webp         sat on a chair, typing at a desk (yaw 180): thighs level, shins down, hips SEAT m off the floor
// The floor point under him sits at `foot` (fraction of a frame) in every strip, so all sprites share one anchor.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb', 'public/vault/models/benchbot.glb'));
const out = path.resolve(arg('out', 'public/vault/lair/benchbot'));
fs.mkdirSync(out, { recursive: true });
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://bot.render';
const N = 320;
const HALF = 1.4;
const CENTRE_Y = 0.95;
const FRAMES = 12;
const FPS = 10;
const SEAT = Number(arg('seat', 0.5));
const THIGH = Number(arg('thigh', 1.5));

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${N}" height="${N}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a3350, 1.8));
const key = new THREE.DirectionalLight(0xffe2b8, 2.4); key.position.set(3, 6, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0x7fc8ff, 1.8); rim.position.set(-4, 3, -3); scene.add(rim);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const bot = gltf.scene; scene.add(bot);
bot.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(bot, true);
const floorY = -box.min.y; bot.position.y = floorY;
const bone = (n) => { let b = null; bot.traverse((o) => { if (!b && o.isBone && o.name === n) b = o; }); return b; };
const mixer = new THREE.AnimationMixer(bot);
const clip = (n) => gltf.animations.find((c) => c.name === n) ?? gltf.animations[0];
const e = (30 * Math.PI) / 180;
const cam = new THREE.OrthographicCamera(-${HALF}, ${HALF}, ${HALF}, -${HALF}, 0.01, 50);
const centre = new THREE.Vector3(0, ${CENTRE_Y}, 0);
cam.position.copy(centre).add(new THREE.Vector3(Math.cos(e) * Math.SQRT1_2, Math.sin(e), Math.cos(e) * Math.SQRT1_2).multiplyScalar(20));
cam.lookAt(centre); cam.updateProjectionMatrix();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), wq = new THREE.Quaternion();
const turn = (b, axis, angle) => {
  if (!b) return;
  b.parent.getWorldQuaternion(pq); b.getWorldQuaternion(wq);
  q.setFromAxisAngle(axis, angle).multiply(wq);
  b.quaternion.copy(pq.invert().multiply(q)); b.updateMatrixWorld(true);
};
const up = new THREE.Vector3(0, 1, 0);
const shots = {};
let action = null;
const play = (name) => { if (action) action.stop(); const c = clip(name); action = mixer.clipAction(c); action.reset().play(); return c; };
const snap = () => { r.render(scene, cam); return r.domElement.toDataURL('image/png'); };
// the hips' root-motion drift, so walking stays on the spot
const hipsBone = bone('Hips');
for (const yaw of [0, 90, 180, 270]) {
  bot.rotation.y = (yaw * Math.PI) / 180;
  for (const name of ['Walk', 'Idle']) {
    const c = play(name); const list = [];
    for (let i = 0; i < ${FRAMES}; i++) {
      bot.position.set(0, floorY, 0);
      mixer.setTime(0.001 + (i / ${FRAMES}) * c.duration);
      bot.updateMatrixWorld(true);
      if (name === 'Walk' && hipsBone) {
        const w = new THREE.Vector3(); hipsBone.getWorldPosition(w);
        bot.position.x -= w.x; bot.position.z -= w.z; bot.updateMatrixWorld(true);
      }
      list.push(snap());
    }
    shots[(name === 'Walk' ? 'walk-' : 'idle-') + yaw] = list;
  }
}
// typing poses, facing up-right (yaw 180), on one held Idle pose
bot.rotation.y = Math.PI; bot.position.set(0, floorY, 0);
play('Idle'); mixer.setTime(0.5); bot.updateMatrixWorld(true);
const held = []; bot.traverse((o) => { if (o.isBone) held.push([o, o.quaternion.clone()]); });
const side = new THREE.Vector3(Math.sin(bot.rotation.y), 0, Math.cos(bot.rotation.y)).cross(up);
const hp = new THREE.Vector3(); hipsBone.getWorldPosition(hp);
for (const mode of ['work', 'sit']) {
  const list = [];
  for (let i = 0; i < ${FRAMES}; i++) {
    const t = i / ${FRAMES};
    for (const [o, q0] of held) o.quaternion.copy(q0);
    bot.position.set(0, mode === 'sit' ? floorY - (hp.y - ${SEAT}) : floorY, 0);
    bot.updateMatrixWorld(true);
    if (mode === 'sit') {
      for (const s of ['Left', 'Right']) {
        turn(bone(s + 'UpperLeg'), side, ${THIGH}); // thighs forward, level
        turn(bone(s + 'LowerLeg'), side, -${THIGH}); // shins back down
      }
    }
    const tapL = Math.sin(t * Math.PI * 4) * 0.12, tapR = Math.sin(t * Math.PI * 4 + Math.PI) * 0.12;
    for (const [s, tap] of [['Left', tapL], ['Right', tapR]]) {
      turn(bone(s + 'UpperArm'), side, 0.9);
      turn(bone(s + 'UpperArm'), up, s === 'Left' ? 0.18 : -0.18);
      turn(bone(s + 'LowerArm'), side, 0.65 + tap);
    }
    turn(bone('Head'), side, 0.22 + Math.sin(t * Math.PI * 2) * 0.03);
    turn(bone('Spine'), side, 0.08);
    list.push(snap());
  }
  shots[mode] = list;
}
window.result = shots;
</script></body></html>`;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: N, height: N } });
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
  await p.waitForFunction(() => window.result, null, { timeout: 600000 }).catch(() => { throw new Error(errs[0] || 'did not render in time'); });
  const shots = await p.evaluate(() => window.result);
  for (const [name, frames] of Object.entries(shots)) {
    const strip = sharp({ create: { width: N * frames.length, height: N, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((u, i) => ({ input: Buffer.from(u.split(',')[1], 'base64'), left: i * N, top: 0 })));
    const file = path.join(out, `${name}.webp`);
    await strip.webp({ quality: 86, alphaQuality: 90 }).toFile(file);
    console.log(file, fs.statSync(file).size);
  }
  const meta = { frame: N, frames: FRAMES, fps: FPS, pxPerMetre: N / (2 * HALF), foot: [0.5, +(0.5 + (CENTRE_Y * Math.cos(Math.PI / 6)) / (2 * HALF)).toFixed(4)], seat: SEAT };
  fs.writeFileSync(path.join(out, 'benchbot.json'), JSON.stringify(meta, null, 2));
  console.log(meta);
} finally {
  await b.close();
}
