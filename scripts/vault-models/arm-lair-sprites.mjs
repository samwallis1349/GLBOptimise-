// Robot Lair arm sprites (4 Dec 2026, user: "turn the robotic arm we have into isometric models, have the arm put the
// completed package on the storage shelf"). Renders public/workshop/models/interiors/robot-arm-6axis.glb in the lair's
// room projection (same camera as benchbot-lair-sprites.mjs: ortho, 30 deg up, turned 45 deg, 2.8 m across a frame)
// and writes public/vault/lair/arm/{idle,place}.webp strips + arm.json, which holds the gripper tip's position in every
// frame (fraction of a frame), so the lair can carry the parcel in the claw.
//   node scripts/vault-models/arm-lair-sprites.mjs [--probe out.png] [--yaw deg] [--spec '{"pick":{...},"place":{...}}']
// The motion is built from the model's own poses (Pose_Home / Pose_PickFloor / Pose_Up / Pose_Reach), blended joint
// by joint, with the base (J1) swung round its hinge between the pick and the place.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve('public/workshop/models/interiors/robot-arm-6axis.glb');
const out = path.resolve(arg('out', 'public/vault/lair/arm'));
const probe = arg('probe', '');
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://arm.render';
const N = 320, HALF = 1.4, CENTRE_Y = 0.95;
const HEIGHT = Number(arg('height', 1.6)); // metres, Home pose
const YAW = Number(arg('yaw', 0));
const SPEC = JSON.parse(arg('spec', 'null'));

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${N}" height="${N}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffe6c8, 0x2a2030, 1.6));
const key = new THREE.DirectionalLight(0xffd29a, 2.6); key.position.set(3, 6, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fd0ff, 1.2); rim.position.set(-4, 3, -3); scene.add(rim);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const arm = gltf.scene; const holder = new THREE.Group(); holder.add(arm); scene.add(holder);
const J = (n) => arm.getObjectByName(n);
const joints = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6'];
const pose = {};
for (const c of gltf.animations) {
  const p = {};
  for (const t of c.tracks) {
    const [n, prop] = t.name.split('.');
    if (prop === 'quaternion') p[n] = new THREE.Quaternion().fromArray(t.values, 0);
  }
  pose[c.name] = p;
}
const demo = gltf.animations.find((c) => c.name === 'Demo_AllAxes');
const hingeOf = (n) => {
  const t = demo.tracks.find((x) => x.name === n + '.quaternion'); const q0 = pose.Pose_Home[n];
  let far = q0, best = -1;
  for (let i = 0; i < t.values.length; i += 4) { const k = new THREE.Quaternion().fromArray(t.values, i); const a = q0.angleTo(k); if (a > best) { best = a; far = k; } }
  const d = q0.clone().invert().multiply(far); return new THREE.Vector3(d.x, d.y, d.z).normalize();
};
const j1Axis = hingeOf('J1');
const jawKeys = (n) => { const t = demo.tracks.find((x) => x.name === n + '.position'); const ks = []; if (!t) return [J(n).position.clone()]; for (let i = 0; i < t.values.length; i += 3) ks.push(new THREE.Vector3().fromArray(t.values, i)); return ks; };
const jawL = jawKeys('GripperJawL'), jawR = jawKeys('GripperJawR');
let jawOpen = [jawL[0], jawR[0]], jawShut = [jawL[0], jawR[0]], gap = -1, gapMin = 1e9;
for (let i = 0; i < Math.min(jawL.length, jawR.length); i++) { const g = jawL[i].distanceTo(jawR[i]); if (g > gap) { gap = g; jawOpen = [jawL[i], jawR[i]]; } if (g < gapMin) { gapMin = g; jawShut = [jawL[i], jawR[i]]; } }
const set = (a, b, t, turn, grip) => {
  for (const n of joints) { const qa = pose[a][n], qb = pose[b][n]; if (qa && qb) J(n).quaternion.copy(qa).slerp(qb, t); }
  J('J1').quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(j1Axis, turn));
  J('GripperJawL').position.lerpVectors(jawOpen[0], jawShut[0], grip);
  J('GripperJawR').position.lerpVectors(jawOpen[1], jawShut[1], grip);
  arm.updateMatrixWorld(true);
};
set('Pose_Home', 'Pose_Home', 0, 0, 0);
let box = new THREE.Box3().setFromObject(arm, true);
const s = ${HEIGHT} / (box.max.y - box.min.y); holder.scale.setScalar(s); holder.updateMatrixWorld(true);
box = new THREE.Box3().setFromObject(holder, true);
const base = J('Base').getWorldPosition(new THREE.Vector3());
holder.position.set(-base.x, -box.min.y, -base.z); holder.updateMatrixWorld(true);
const pivot = new THREE.Group(); scene.add(pivot); pivot.add(holder); pivot.rotation.y = ${YAW} * Math.PI / 180; pivot.updateMatrixWorld(true);
const e = (30 * Math.PI) / 180;
const cam = new THREE.OrthographicCamera(-${HALF}, ${HALF}, ${HALF}, -${HALF}, 0.01, 50);
const centre = new THREE.Vector3(0, ${CENTRE_Y}, 0);
cam.position.copy(centre).add(new THREE.Vector3(Math.cos(e) * Math.SQRT1_2, Math.sin(e), Math.cos(e) * Math.SQRT1_2).multiplyScalar(20));
cam.lookAt(centre); cam.updateProjectionMatrix();
const tcp = () => { const v = J('TCP').getWorldPosition(new THREE.Vector3()); const h = v.y; v.project(cam); return { x: +((v.x + 1) / 2).toFixed(4), y: +((1 - v.y) / 2).toFixed(4), h: +h.toFixed(3) }; };
const snap = () => { r.render(scene, cam); return r.domElement.toDataURL('image/png'); };
window.go = (frames) => frames.map(([a, b, t, turn, grip]) => { set(a, b, t, turn, grip); return { png: snap(), tcp: tcp() }; });
// --glb: the same motion baked into clips (one key per frame at the given fps) for the Model to Iso Sprites tool, with
// the claw tip's world spot in every frame, the base's, and the Home-pose bounds the tool centres the model on
window.bake = async (clips, fps) => {
  const animations = []; const tcpW = {};
  const names = [...joints, 'GripperJawL', 'GripperJawR'];
  for (const [name, frames] of Object.entries(clips)) {
    const n = frames.length;
    const times = Float32Array.from({ length: n + 1 }, (_, i) => i / fps);
    const q = Object.fromEntries(joints.map((j) => [j, new Float32Array((n + 1) * 4)]));
    const jp = { GripperJawL: new Float32Array((n + 1) * 3), GripperJawR: new Float32Array((n + 1) * 3) };
    tcpW[name] = [];
    for (let i = 0; i <= n; i++) {
      const [a, b, t, turn, grip] = frames[Math.min(i, n - 1)];
      set(a, b, t, turn, grip);
      for (const j of joints) J(j).quaternion.toArray(q[j], i * 4);
      for (const j of ['GripperJawL', 'GripperJawR']) J(j).position.toArray(jp[j], i * 3);
      if (i < n) tcpW[name].push(J('TCP').getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(5)));
    }
    const tracks = [...joints.map((j) => new THREE.QuaternionKeyframeTrack(j + '.quaternion', times, q[j])),
      ...Object.entries(jp).map(([j, v]) => new THREE.VectorKeyframeTrack(j + '.position', times, v))];
    animations.push(new THREE.AnimationClip(name, n / fps, tracks));
  }
  set('Pose_Home', 'Pose_Home', 0, 0, 0);
  scene.updateMatrixWorld(true);
  const rest = new THREE.Box3().setFromObject(holder);
  const c = rest.getCenter(new THREE.Vector3());
  const base = J('Base').getWorldPosition(new THREE.Vector3()).toArray();
  const buf = await new GLTFExporter().parseAsync(holder, { binary: true, animations });
  return { glb: btoa(Array.from(new Uint8Array(buf), (x) => String.fromCharCode(x)).join('')), tcp: tcpW, base, rest: { cx: c.x, cz: c.z, minY: rest.min.y } };
};
window.ready = true;
</script></body></html>`;

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const rad = (d) => (d * Math.PI) / 180;
const FOOT_Y = +(0.5 + (CENTRE_Y * Math.cos(Math.PI / 6)) / (2 * HALF)).toFixed(4);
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
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${ORIGIN}/index.html`);
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 }).catch(() => { throw new Error(errs[0] || 'did not load'); });
  const shoot = (frames) => p.evaluate((f) => window.go(f), frames);
  const toStrip = (shots) => sharp({ create: { width: N * shots.length, height: N, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(shots.map((x, i) => ({ input: Buffer.from(x.png.split(',')[1], 'base64'), left: i * N, top: 0 })));

  if (probe) {
    const poses = ['Pose_Home', 'Pose_PickFloor', 'Pose_Up', 'Pose_Reach'];
    const turns = (arg('turns', '-120,-60,0,60,120')).split(',').map(Number);
    const frames = poses.flatMap((ps) => turns.map((t) => [ps, ps, 0, rad(t), 0]));
    const shots = await shoot(frames);
    const comps = []; const marks = [];
    shots.forEach((x, i) => {
      const cx = (i % turns.length) * N, cy = Math.floor(i / turns.length) * N;
      comps.push({ input: Buffer.from(x.png.split(',')[1], 'base64'), left: cx, top: cy });
      marks.push(`<circle cx="${cx + x.tcp.x * N}" cy="${cy + x.tcp.y * N}" r="5" fill="#f0f"/><text x="${cx + 6}" y="${cy + 16}" fill="#fff" font-size="13">${frames[i][0].slice(5)} ${turns[i % turns.length]} h${x.tcp.h} (${Math.round((x.tcp.x - 0.5) * 340)},${Math.round((x.tcp.y - FOOT_Y) * 340)})</text><line x1="${cx + N / 2 - 10}" y1="${cy + N * FOOT_Y}" x2="${cx + N / 2 + 10}" y2="${cy + N * FOOT_Y}" stroke="#0f0" stroke-width="2"/>`);
    });
    const W = N * turns.length, H = N * poses.length;
    await sharp({ create: { width: W, height: H, channels: 4, background: { r: 40, g: 30, b: 30, alpha: 1 } } })
      .composite([...comps, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${marks.join('')}</svg>`) }]).png().toFile(probe);
    console.log(probe);
  } else {
    // the pick-and-place, at 10 fps: [fromPose, toPose, t, J1 turn (rad), grip 0 open..1 shut] per frame
    const { pick, place } = SPEC || { pick: { pose: 'Pose_PickFloor', turn: 0 }, place: { pose: 'Pose_Reach', turn: 90 } };
    const seg = (n, f) => Array.from({ length: n }, (_, i) => f(ease((i + 1) / n)));
    const H = 'Pose_Home', U = 'Pose_Up';
    const GLB_OUT = arg('glb', '');
    const pt = rad(pick.turn), qt = rad(place.turn);
    const parts = [
      ['swing', 6, (t) => [H, H, 0, pt * t, 0]],
      ['reach', 6, (t) => [H, pick.pose, t, pt, 0]],
      ['grip', 3, (t) => [pick.pose, pick.pose, 0, pt, t]],
      ['lift', 5, (t) => [pick.pose, U, t, pt, 1]],
      ['carry', 8, (t) => [U, U, 0, pt + (qt - pt) * t, 1]],
      ['lower', 6, (t) => [U, place.pose, t, qt, 1]],
      ['release', 3, (t) => [place.pose, place.pose, 0, qt, 1 - t]],
      ['home', 7, (t) => [place.pose, H, t, qt * (1 - t), 0]],
    ];
    const frames = []; const at = {};
    for (const [name, n, f] of parts) { at[name] = frames.length; frames.push(...seg(n, f)); }
    if (GLB_OUT) {
      // two halves (the tool takes at most 30 frames a clip) and a 22-frame idle sway
      const half = Math.ceil(frames.length / 2);
      const idle22 = Array.from({ length: half }, (_, i) => [H, H, 0, rad(5 * Math.sin((i / half) * Math.PI * 2)), 0]);
      const res = await p.evaluate(([c, fps]) => window.bake(c, fps), [{ PlaceA: frames.slice(0, half), PlaceB: frames.slice(half), Idle: idle22 }, 10]);
      fs.writeFileSync(GLB_OUT, Buffer.from(res.glb, 'base64'));
      const info = { half, place: frames.length, grab: at.lift - 1, release: at.release + 1, tcp: [...res.tcp.PlaceA, ...res.tcp.PlaceB], idleTcp: res.tcp.Idle, base: res.base, rest: res.rest };
      fs.writeFileSync(GLB_OUT.replace(/\.glb$/, '.json'), JSON.stringify(info));
      console.log(GLB_OUT, fs.statSync(GLB_OUT).size, 'frames', frames.length, 'base', res.base, 'rest', res.rest);
      process.exit(0);
    }
    fs.mkdirSync(out, { recursive: true });
    const shots = await shoot(frames);
    await toStrip(shots).webp({ quality: 86, alphaQuality: 90 }).toFile(path.join(out, 'place.webp'));
    const idleF = Array.from({ length: 12 }, (_, i) => [H, H, 0, rad(5 * Math.sin((i / 12) * Math.PI * 2)), 0]);
    await toStrip(await shoot(idleF)).webp({ quality: 86, alphaQuality: 90 }).toFile(path.join(out, 'idle.webp'));
    const meta = {
      frame: N, fps: 10, foot: [0.5, FOOT_Y], frames: { place: frames.length, idle: idleF.length },
      grab: at.lift - 1, release: at.release + 1, // frames from which the parcel rides in the claw, and is let go
      tcp: shots.map((x) => [x.tcp.x, x.tcp.y]),
    };
    fs.writeFileSync(path.join(out, 'arm.json'), JSON.stringify(meta));
    const px = (i) => [Math.round((meta.tcp[i][0] - 0.5) * 340), Math.round((meta.tcp[i][1] - FOOT_Y) * 340)];
    console.log('frames', frames.length, 'pick at (span 340, from foot)', px(meta.grab), 'place at', px(meta.release - 1));
  }
  if (errs.length) console.log('page errors', errs.slice(0, 3));
} finally {
  await b.close();
}
