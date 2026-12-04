// BenchBot desk-agent sprites for Habitat's Build Workshop (4 Dec 2026, user: "change all agents to this guy, have
// him working": c:\Users\samwa\Downloads\benchbot-game-ready\benchbot-game-ready.glb).
//   node scripts/vault-models/benchbot-work-sprites.mjs --glb <benchbot.glb> --out <habitat>/public/sprites/benchbot
// Renders BenchBot at the room's camera (30 deg up, turned 45 deg, orthographic - the same projection as Habitat's
// interior pictures, so its px per metre carries straight over) facing floor +x, i.e. towards the desk on his right.
// Two looping strips, FRAMES frames each, side by side in one WebP:
//   work.webp - typing: his Idle clip underneath, arms raised forward onto the desk, forearms tapping in turn, head
//               tipped to the screen (the model has no typing clip, so it is posed on top of Idle);
//   idle.webp - his Idle clip.
// plus benchbot.json: { frame, frames, fps, pxPerMetre, foot: [fx, fy] } (foot = fraction of a frame on the floor point).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb', 'c:/Users/samwa/Downloads/benchbot-game-ready/benchbot-game-ready.glb'));
const out = path.resolve(arg('out', '../FSN/unix-habitat/public/sprites/benchbot'));
fs.mkdirSync(out, { recursive: true });
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://bot.render';
const N = 320; // frame px
const HALF = 1.4; // metres from the frame's centre to its edge
const CENTRE_Y = 0.95; // metres up the frame is centred on
const FRAMES = 12;
const FPS = 10;

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${N}" height="${N}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace;
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.2;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a3350, 1.8));
const key = new THREE.DirectionalLight(0xffe2b8, 2.4); key.position.set(3, 6, 5); scene.add(key); // warm, like the hall's amber lights
const rim = new THREE.DirectionalLight(0x7fc8ff, 1.8); rim.position.set(-4, 3, -3); scene.add(rim); // the hall's blue neon
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const bot = gltf.scene;
bot.rotation.y = ${'${'}YAW${'}'}; // default PI/2: faces floor +x (three +X), towards the desk on his right; --yaw 180 faces into the room (up-right on screen)
scene.add(bot);
bot.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(bot, true);
bot.position.y -= box.min.y; // feet on the floor
const bone = (n) => { let b = null; bot.traverse((o) => { if (!b && o.isBone && o.name === n) b = o; }); return b; };
const mixer = new THREE.AnimationMixer(bot);
const idle = gltf.animations.find((c) => c.name === 'Idle') ?? gltf.animations[0];
mixer.clipAction(idle).play();
// Typing frames start from one held Idle pose (its own arm moves would fight the typing); a snapshot, because the
// posing below turns bones Idle doesn't key, and re-running the mixer at the same time doesn't put them back.
mixer.setTime(0.5);
bot.updateMatrixWorld(true);
const held = []; bot.traverse((o) => { if (o.isBone) held.push([o, o.quaternion.clone()]); });
// iso camera: 30 deg up, floor (+x, +y) towards the viewer (three X, Z)
const e = (30 * Math.PI) / 180;
const cam = new THREE.OrthographicCamera(-${HALF}, ${HALF}, ${HALF}, -${HALF}, 0.01, 50);
const centre = new THREE.Vector3(0, ${CENTRE_Y}, 0);
cam.position.copy(centre).add(new THREE.Vector3(Math.cos(e) * Math.SQRT1_2, Math.sin(e), Math.cos(e) * Math.SQRT1_2).multiplyScalar(20));
cam.lookAt(centre);
cam.updateProjectionMatrix();
// turn a bone about a world axis
const q = new THREE.Quaternion(); const pq = new THREE.Quaternion(); const wq = new THREE.Quaternion();
const turn = (b, axis, angle) => {
  if (!b) return;
  b.parent.getWorldQuaternion(pq); b.getWorldQuaternion(wq);
  q.setFromAxisAngle(axis, angle).multiply(wq);
  b.quaternion.copy(pq.invert().multiply(q));
  b.updateMatrixWorld(true);
};
const side = new THREE.Vector3(Math.sin(bot.rotation.y), 0, Math.cos(bot.rotation.y)).cross(new THREE.Vector3(0, 1, 0)); // his left-right axis: facing x up
const up = new THREE.Vector3(0, 1, 0);
const shots = { work: [], idle: [] };
for (const mode of ['work', 'idle']) {
  for (let i = 0; i < ${FRAMES}; i++) {
    const t = i / ${FRAMES};
    for (const [o, wq0] of held) o.quaternion.copy(wq0); // start clean (typing: Idle held still underneath)
    if (mode === 'idle') mixer.setTime(0.001 + t * idle.duration);
    bot.updateMatrixWorld(true);
    if (mode === 'work') {
      const tapL = Math.sin(t * Math.PI * 4) * 0.12;
      const tapR = Math.sin(t * Math.PI * 4 + Math.PI) * 0.12;
      for (const [s, tap] of [['Left', tapL], ['Right', tapR]]) {
        turn(bone(s + 'UpperArm'), side, ${'${'}ARM${'}'} ); // arms forward onto the desk
        turn(bone(s + 'UpperArm'), up, s === 'Left' ? 0.18 : -0.18); // elbows in a little
        turn(bone(s + 'LowerArm'), side, ${'${'}FORE${'}'} + tap); // forearms level, tapping in turn
      }
      turn(bone('Head'), side, ${'${'}HEAD${'}'} + Math.sin(t * Math.PI * 2) * 0.03); // eyes on the screen
      turn(bone('Spine'), side, ${'${'}LEAN${'}'});
    }
    r.render(scene, cam);
    shots[mode].push(r.domElement.toDataURL('image/png'));
  }
}
window.result = shots;
</script></body></html>`;

// pose angles (radians about his side axis; positive = forward / down for this rig, checked by eye 4 Dec)
const POSE = { ARM: Number(arg('arm', 0.9)), FORE: Number(arg('fore', 0.65)), HEAD: Number(arg('head', 0.22)), LEAN: Number(arg('lean', 0.08)) };
const page = PAGE.replace(/\$\{YAW\}/g, (Number(arg('yaw', 90)) * Math.PI) / 180).replace(/\$\{ARM\}/g, POSE.ARM).replace(/\$\{FORE\}/g, POSE.FORE).replace(/\$\{HEAD\}/g, POSE.HEAD).replace(/\$\{LEAN\}/g, POSE.LEAN);

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: N, height: N } });
  await p.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/index.html') return route.fulfill({ contentType: 'text/html', body: page });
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
  await p.waitForFunction(() => window.result, null, { timeout: 300000 }).catch(() => { throw new Error(errs[0] || 'BenchBot did not render in time'); });
  const shots = await p.evaluate(() => window.result);
  for (const [mode, frames] of Object.entries(shots)) {
    const strip = sharp({ create: { width: N * frames.length, height: N, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(frames.map((u, i) => ({ input: Buffer.from(u.split(',')[1], 'base64'), left: i * N, top: 0 })));
    const file = path.join(out, `${mode}.webp`);
    await strip.webp({ quality: 88, alphaQuality: 90 }).toFile(file);
    console.log(file, fs.statSync(file).size);
  }
  // the floor point under him: the frame's centre is CENTRE_Y m up, which sits cos(30) * CENTRE_Y m higher on screen
  const pxPerMetre = N / (2 * HALF);
  const meta = { frame: N, frames: FRAMES, fps: FPS, pxPerMetre, foot: [0.5, +(0.5 + (CENTRE_Y * Math.cos(Math.PI / 6)) / (2 * HALF)).toFixed(4)], pose: POSE };
  fs.writeFileSync(path.join(out, 'benchbot.json'), JSON.stringify(meta, null, 2));
  console.log(meta);
} finally {
  await b.close();
}
