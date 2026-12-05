// BenchBot painting clip (5 Dec 2026, user: "i need a robot painting on it [the Gilded Gallery easel] when a colouring
// page is ordered, whilst painting animated heavily until product completed, run it through iso to sprite tool").
// The rig has no painting clip, so this builds one in a headless three.js page: it starts from the robot's own
// "Pose PenGrip" (fingers closed on a handle) and layers big brush strokes on top - the right arm sweeping up, across
// and down at the canvas, the wrist flicking, the body leaning and twisting into each stroke, the head following the
// brush, a knee bob - with a brush in the RightHandProp slot and a palette in the left hand. Motions are given in the
// robot's own space (x right, y up, z forward) and turned into each bone's local rotation.
//   node scripts/vault-models/benchbot-paint-clip.mjs --probe out.png      (a contact sheet of the stroke, 3 views)
//   node scripts/vault-models/benchbot-paint-clip.mjs --out file.glb       (the robot + brush + palette + "Paint" clip)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const glb = path.resolve(arg('glb', 'public/vault/models/benchbot-viewer.glb'));
const probe = arg('probe', '');
const outFile = arg('out', '');
const THREE = path.resolve('node_modules/three');
const ORIGIN = 'http://paint.render';
const N = 360;

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="c" width="${N}" height="${N}"></canvas>
<script type="importmap">{"imports":{"three":"${ORIGIN}/three/build/three.module.js","three/addons/":"${ORIGIN}/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, alpha: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2));
const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(3, 6, 5); scene.add(key);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('${ORIGIN}/model.glb');
const root = gltf.scene; scene.add(root);
const B = (n) => root.getObjectByName(n);
const clip = (n) => gltf.animations.find((c) => c.name === n);
const bones = []; root.traverse((o) => { if (o.isBone) bones.push(o); });

// the base pose: PenGrip at its first key (fingers round a handle)
const mixer = new THREE.AnimationMixer(root);
const basePose = () => { mixer.stopAllAction(); const a = mixer.clipAction(clip('Pose PenGrip')); a.reset().play(); mixer.setTime(0); root.updateMatrixWorld(true); };
basePose();
const base = new Map(bones.map((b) => [b.name, { q: b.quaternion.clone(), p: b.position.clone() }]));
mixer.stopAllAction();

// props: a long brush in the right hand's prop slot, a palette in the left hand
let box = new THREE.Box3().setFromObject(root, true);
const H = box.max.y - box.min.y; // robot height in its own units
const mat = (c, m = 0.2, ro = 0.6) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: ro });
const brush = new THREE.Group(); brush.name = 'PaintBrush';
const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * H, 0.016 * H, 0.26 * H, 10), mat(0xb5651d, 0.1, 0.5));
const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.019 * H, 0.016 * H, 0.05 * H, 10), mat(0xd4af37, 0.9, 0.3));
const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024 * H, 0.08 * H, 10), mat(0xe11d48, 0, 0.8));
ferrule.position.y = 0.155 * H; tip.position.y = 0.215 * H; tip.rotation.x = Math.PI; tip.position.y = 0.21 * H;
const tipCone = new THREE.Mesh(new THREE.ConeGeometry(0.022 * H, 0.07 * H, 10), mat(0xe11d48, 0, 0.8)); tipCone.position.y = 0.215 * H;
brush.add(handle, ferrule, tipCone);
const palette = new THREE.Group(); palette.name = 'Palette';
const board = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * H, 0.11 * H, 0.012 * H, 24), mat(0xc8935a, 0.05, 0.6));
board.scale.set(1, 1, 0.72); palette.add(board);
[0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xa855f7].forEach((c, i) => {
  const blob = new THREE.Mesh(new THREE.SphereGeometry(0.018 * H, 10, 8), mat(c, 0, 0.4));
  const a = -1.9 + i * 0.75; blob.position.set(Math.cos(a) * 0.075 * H, 0.008 * H, Math.sin(a) * 0.05 * H); blob.scale.y = 0.5; palette.add(blob);
});
const prop = B('RightHandProp');
const attach = (obj, bone, pos, rot) => {
  // place in world (relative to the bone's world frame at bind), then parent so it follows the bone
  bone.add(obj); obj.position.set(...pos); obj.rotation.set(...rot);
};
window.props = (p) => {
  attach(brush, prop, p.brushPos.map((v) => v * H / bone2world(prop)), p.brushRot);
  attach(palette, B('LeftHand'), p.palPos.map((v) => v * H / bone2world(B('LeftHand'))), p.palRot);
};
const bone2world = (b) => { const s = new THREE.Vector3(); b.getWorldScale(s); return s.x; };

// offset a bone by a rotation given in the robot's own space
const qWorld = new THREE.Quaternion(), qParent = new THREE.Quaternion(), qOff = new THREE.Quaternion(), e = new THREE.Euler();
const turn = (name, rx, ry, rz) => {
  const b = B(name); if (!b) return;
  b.parent.updateMatrixWorld(true);
  b.parent.getWorldQuaternion(qParent);
  qOff.setFromEuler(e.set(rx, ry, rz, 'YXZ'));
  // local' = parent^-1 * off * parent * local
  const q = qParent.clone().invert().multiply(qOff).multiply(qParent).multiply(b.quaternion);
  b.quaternion.copy(q);
  b.updateMatrixWorld(true);
};
const deg = Math.PI / 180;
const setBase = () => { for (const b of bones) { const s = base.get(b.name); b.quaternion.copy(s.q); b.position.copy(s.p); } root.updateMatrixWorld(true); };
// one stroke cycle, u in 0..1: P = the knobs (degrees)
const pose = (u, P) => {
  setBase();
  const w = 2 * Math.PI * u;
  const s1 = Math.sin(w), c1 = Math.cos(w), s2 = Math.sin(2 * w), c2 = Math.cos(2 * w);
  // a figure-of-eight stroke: up/down twice per cycle, across once
  const lift = P.armLift + P.armSwingV * s2;
  const across = P.armAcross + P.armSwingH * s1;
  const hips = B('Hips'); hips.position.y = base.get('Hips').p.y + P.bob * (0.5 - 0.5 * c2) * -1;
  turn('Hips', 0, P.twist * 0.4 * s1 * deg, 0);
  turn('Spine', P.lean * deg + P.leanV * s2 * deg, P.twist * s1 * deg, P.tilt * c1 * deg);
  turn('Chest', P.leanV * 0.5 * s2 * deg, P.twist * 0.6 * s1 * deg, 0);
  turn('Head', P.nod * s2 * deg, P.look * s1 * deg, 0);
  turn('RightShoulder', 0, 0, P.shrug * (0.5 + 0.5 * s2) * deg);
  turn('RightUpperArm', -lift * deg, across * deg, P.armOut * deg);
  turn('RightLowerArm', -(P.elbow + P.elbowSwing * c2) * deg, P.foreTwist * deg, 0);
  turn('RightHand', (P.wrist + P.flick * Math.sin(2 * w + 0.9)) * deg, P.wristY * deg, P.wristZ * deg);
  turn('LeftUpperArm', -P.palLift * deg, -P.palIn * deg, -P.palOut * deg);
  turn('LeftLowerArm', -P.palElbow * deg, 0, 0);
  turn('LeftHand', P.palWrist * deg, 0, 0);
  turn('LeftUpperLeg', -P.knee * (0.5 - 0.5 * c2) * deg, 0, 0); turn('LeftLowerLeg', P.knee * 2 * (0.5 - 0.5 * c2) * deg, 0, 0);
  turn('RightUpperLeg', -P.knee * (0.5 - 0.5 * c2) * deg, 0, 0); turn('RightLowerLeg', P.knee * 2 * (0.5 - 0.5 * c2) * deg, 0, 0);
  root.updateMatrixWorld(true);
};

box = new THREE.Box3().setFromObject(root, true);
const ctr = box.getCenter(new THREE.Vector3());
const half = H * 0.75;
const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 100 * H);
const view = (yawDeg, elev = 30) => {
  const a = yawDeg * deg, el = elev * deg;
  cam.position.copy(ctr).add(new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)).multiplyScalar(20 * H));
  cam.lookAt(ctr); cam.updateProjectionMatrix();
};
window.sheet = (P, yaws, steps) => {
  const out = [];
  for (const y of yaws) for (let i = 0; i < steps; i++) { pose(i / steps, P); view(y); r.render(scene, cam); out.push(r.domElement.toDataURL('image/png')); }
  return out;
};
window.exportGlb = async (P, fps, secs) => {
  const n = Math.round(fps * secs);
  const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * secs);
  const qv = new Map(bones.map((b) => [b.name, new Float32Array((n + 1) * 4)]));
  const hp = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    pose((i % n) / n, P);
    for (const b of bones) b.quaternion.toArray(qv.get(b.name), i * 4);
    B('Hips').position.toArray(hp, i * 3);
  }
  const tracks = bones.map((b) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv.get(b.name)));
  tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hp));
  const paint = new THREE.AnimationClip('Paint', secs, tracks);
  const idle = clip('Idle');
  setBase();
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, animations: [paint, idle] });
  return btoa(Array.from(new Uint8Array(buf), (c) => String.fromCharCode(c)).join(''));
};
window.H = H;
window.ready = true;
</script></body></html>`;

// the knobs (degrees; bob in robot heights)
export const PAINT = {
  armLift: 78, armSwingV: 28, armAcross: 18, armSwingH: 30, armOut: 8,
  elbow: 40, elbowSwing: 28, foreTwist: 0, wrist: 10, flick: 30, wristY: 0, wristZ: 0, shrug: 10,
  lean: 10, leanV: 5, twist: 16, tilt: 5, nod: 8, look: 14, bob: 0.018, knee: 9,
  palLift: 45, palIn: 20, palOut: 0, palElbow: 70, palWrist: 0,
};
const P = { ...PAINT, ...JSON.parse(arg('knobs', '{}')) };
const PROPS = {
  brushPos: [0, 0, 0], brushRot: [0, 0, Math.PI / 2], palPos: [0, 0.03, 0.06], palRot: [0, 0, 0],
  ...JSON.parse(arg('props', '{}')),
};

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
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`${ORIGIN}/index.html`);
  await p.waitForFunction(() => window.ready, null, { timeout: 180000 }).catch(() => { throw new Error(errs[0] || 'did not load'); });
  await p.evaluate((pp) => window.props(pp), PROPS);
  if (probe) {
    const yaws = (arg('yaws', '0,60,300')).split(',').map(Number);
    const steps = Number(arg('steps', 6));
    const shots = await p.evaluate(([pp, y, s]) => window.sheet(pp, y, s), [P, yaws, steps]);
    await sharp({ create: { width: N * steps, height: N * yaws.length, channels: 4, background: { r: 40, g: 34, b: 44, alpha: 1 } } })
      .composite(shots.map((x, i) => ({ input: Buffer.from(x.split(',')[1], 'base64'), left: (i % steps) * N, top: Math.floor(i / steps) * N })))
      .png().toFile(probe);
    console.log(probe, errs);
  } else if (outFile) {
    const b64 = await p.evaluate(([pp]) => window.exportGlb(pp, 24, 1.5), [P]);
    fs.writeFileSync(outFile, Buffer.from(b64, 'base64'));
    console.log(outFile, fs.statSync(outFile).size, errs);
  }
} finally { await b.close(); }
