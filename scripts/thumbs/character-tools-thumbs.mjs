// Thumbnails for Character Factory and Character Equipment Animator (25 Dec 2026, user: "make better thumbnails, fit
// in with other tools"). Same family as the rest of the set: navy studio, dark plinth, teal + gold light, no UI and no
// text. Real site models (BenchBot, vault axe + shield, the tool's own backpack), headless three.js.
//   factory:   drawing on glass -> gold wireframe -> finished robot walking off the line
//   equipment: axe, shield and backpack flying onto glowing sockets on the robot
// Thumbnails are square with the robot centred: the home cards crop them anywhere from 4:3 to a tall 2:3. wide = tool banner.
//   node scripts/thumbs/character-tools-thumbs.mjs --scene factory|equipment --shape square|wide --out file.webp
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const scene = arg('scene', 'factory'), shape = arg('shape', 'square'), out = path.resolve(arg('out'));
const [W, H] = { square: [1024, 1024], wide: [1376, 768] }[shape];
const SS = 2, ORIGIN = 'http://thumb.render', THREE_DIR = path.resolve('node_modules/three');
const MODELS = {
  bot: process.env.BOT || 'public/vault/models/benchbot.glb',
  axe: 'public/vault/models/runic-battle-axe.glb',
  shield: 'public/vault/models/gilded-guardian-shield.glb',
  pack: 'public/tools/character-equipment-animator/sample-backpack.glb',
};

async function render({ scene: kind, square, W, H, clip, t }) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js');
  const { EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js');
  const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js');
  const { UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js');
  const { OutputPass } = await import('three/addons/postprocessing/OutputPass.js');
  const TEAL = 0x3fe0dc, GOLD = 0xffb545;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
  r.setSize(W, H, false);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const S = new THREE.Scene();

  // navy studio backdrop with a soft lift behind the subject
  { const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * H / W); const g = c.getContext('2d');
    const gr = g.createRadialGradient(512, c.height * 0.45, 0, 512, c.height * 0.5, 620);
    gr.addColorStop(0, '#2a3a52'); gr.addColorStop(0.5, '#172233'); gr.addColorStop(1, '#0c131f');
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; S.background = t; }
  // softbox reflections: cool key, teal and warm strips
  { const e = new THREE.Scene(); e.background = new THREE.Color(0x0a1322);
    const box = (col, i, p, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: 2 })); m.position.set(...p); m.lookAt(0, 0, 0); e.add(m); };
    box(0xffffff, 7, [3, 6, 5], 5, 3); box(0xdce8ff, 2.5, [-5, 2, 5], 2, 5); box(TEAL, 5, [-6, 1.5, -3], 1.5, 6); box(GOLD, 5, [6, 1, -3], 1.5, 6);
    S.environment = new THREE.PMREMGenerator(r).fromScene(e, 0.03).texture; S.environmentIntensity = 0.75; }
  const light = (l, p, t) => { l.position.set(...p); if (t) { l.target.position.set(...t); S.add(l.target); } S.add(l); return l; };
  const key = light(new THREE.SpotLight(0xfff4e6, 90, 20, 0.5, 0.7, 1.6), [2.8, 5.5, 5], [0, 0.8, 0]);
  key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  light(new THREE.DirectionalLight(TEAL, 2.6), [-4, 2.5, -3.5]);
  light(new THREE.DirectionalLight(GOLD, 2.2), [4, 2, -3.5]);

  const dark = new THREE.MeshStandardMaterial({ color: 0x131c2b, roughness: 0.32, metalness: 0.75 });
  const glow = (c, i = 1.6, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), transparent: o < 1, opacity: o, depthWrite: o === 1 });
  const add = (g, m, p = [0, 0, 0], parent = S) => { const o = new THREE.Mesh(g, m); o.position.set(...p); parent.add(o); return o; };
  const ringFlat = (rad, th, m, p) => { const o = add(new THREE.TorusGeometry(rad, th, 12, 200), m, p); o.rotation.x = Math.PI / 2; return o; };
  const tube = (pts, rad, m) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, rad, 10, false), m);

  const load = async (n) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/model/${n}.glb`);
  const shade = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; } });
  const bot = await load('bot');
  // the web model has split, faceted normals (it shows as squares in the visor): average the ones that nearly agree
  bot.scene.traverse((m) => {
    if (!m.isMesh) return;
    const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, at = new Map(), out = new Float32Array(P.count * 3), n = V(0, 0, 0), q = V(0, 0, 0), sum = V(0, 0, 0);
    const k = (i) => [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(4)).join();
    for (let i = 0; i < P.count; i++) { const id = k(i); at.has(id) ? at.get(id).push(i) : at.set(id, [i]); }
    for (let i = 0; i < P.count; i++) { n.fromBufferAttribute(N, i); sum.set(0, 0, 0); for (const j of at.get(k(i))) { q.fromBufferAttribute(N, j); if (q.dot(n) > 0.6) sum.add(q); } sum.normalize().toArray(out, i * 3); }
    m.geometry.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  });
  // a posed BenchBot, `h` tall, feet on y = 0, centred on x/z
  const pose = (clip, t, h) => {
    const m = clone(bot.scene), g = new THREE.Group(); g.add(m);
    const a = bot.animations.find((x) => x.name === clip); const mx = new THREE.AnimationMixer(m); mx.clipAction(a).play(); mx.setTime(t * a.duration);
    g.updateMatrixWorld(true);
    // a few triangles have one corner weighted to the wrong bone and stretch into a spike (hand to thigh): leave them out
    g.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const geo = o.geometry = o.geometry.clone(), ix = geo.index.array, P = geo.attributes.position, now = [], bind = [];
      for (let i = 0; i < P.count; i++) { now.push(o.getVertexPosition(i, V(0, 0, 0))); bind.push(V(0, 0, 0).fromBufferAttribute(P, i)); }
      const ratio = []; for (let i = 0; i < ix.length; i += 3) { let q = 0; for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) q = Math.max(q, now[ix[i + a]].distanceTo(now[ix[i + c]]) / (bind[ix[i + a]].distanceTo(bind[ix[i + c]]) || 1)); ratio.push(q); }
      const mid = [...ratio].sort((a, c) => a - c)[ratio.length >> 1], keep = []; ratio.forEach((q, i) => { if (q < mid * 3.5) keep.push(ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]); });
      geo.setIndex(keep);
    });
    const b = new THREE.Box3().setFromObject(g, true), s = h / (b.max.y - b.min.y);
    m.scale.multiplyScalar(s); m.position.sub(V((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2)).multiplyScalar(1);
    m.position.multiplyScalar(s); shade(g); g.updateMatrixWorld(true); return g;
  };
  // where a bone's skin really is (the rig binds the skin at another scale than the bones)
  const skinAt = (g, bone) => {
    const sum = V(0, 0, 0); let n = 0; g.updateMatrixWorld(true);
    g.traverse((m) => { if (!m.isSkinnedMesh) return; const k = m.skeleton.bones.findIndex((b) => b.name === bone); const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, v = V(0, 0, 0);
      for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === k && sw.getComponent(i, j) > 0.6) { m.getVertexPosition(i, v); sum.add(v.applyMatrix4(m.matrixWorld)); n++; } });
    return sum.divideScalar(n || 1);
  };
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 100);
  const view = (p, t) => { cam.position.set(...p); cam.lookAt(...t); };

  if (kind === 'factory') {
    const X = square ? [-0.95, -0.2, 0.62] : [-1.62, -0.4, 0.95], Z = square ? [-1.0, -0.35, 0.5] : [-0.55, -0.2, 0.3];
    // conveyor
    const len = 9, dir = V(X[2] - X[0], 0, Z[2] - Z[0]).normalize(), belt = new THREE.Group(); S.add(belt);
    belt.position.set(X[1], 0, Z[1]); belt.rotation.y = -Math.atan2(dir.z, dir.x);
    add(new RoundedBoxGeometry(len, 0.16, 1.25, 4, 0.05), dark, [0, -0.09, 0], belt).receiveShadow = true;
    for (let i = -26; i <= 26; i++) add(new THREE.BoxGeometry(0.012, 0.006, 1.0), new THREE.MeshStandardMaterial({ color: 0x2b3b52, metalness: 0.6, roughness: 0.4 }), [i * 0.17, -0.006, 0], belt);
    for (const z of [-0.6, 0.6]) add(new THREE.BoxGeometry(len, 0.02, 0.022), glow(TEAL, 1.5), [0, 0, z], belt);
    // 1. the drawing: BenchBot's outlines, traced from a render, on a glass sheet
    const drawing = (() => {
      const N = 1024, rt = new THREE.WebGLRenderTarget(N, N, { samples: 4 }), s = new THREE.Scene(), g = pose('Idle', 0.1, 1.5); s.add(g);
      g.traverse((m) => { if (m.isMesh) m.material = new THREE.MeshNormalMaterial(); });
      const oc = new THREE.OrthographicCamera(-0.85, 0.85, 1.62, -0.08, 0.1, 10); oc.position.set(0, 0, 4);
      const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.clear(); r.render(s, oc);
      const px = new Uint8Array(N * N * 4); r.readRenderTargetPixels(rt, 0, 0, N, N, px); r.setRenderTarget(null); r.toneMapping = tm;
      const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N);
      const at = (i, j, k) => px[(Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))) * 4 + k];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let e = 0; for (let k = 0; k < 3; k++) e += Math.abs(at(i + 2, j, k) - at(i - 2, j, k)) + Math.abs(at(i, j + 2, k) - at(i, j - 2, k));
        const a = Math.min(1, Math.max(0, (e - 60) / 130)), q = ((N - 1 - j) * N + i) * 4; im.data[q] = 190; im.data[q + 1] = 255; im.data[q + 2] = 250; im.data[q + 3] = a * 255; }
      x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
    })();
    const sheet = new THREE.Group(); sheet.position.set(X[0], 0.9, Z[0]); sheet.rotation.y = square ? 0.3 : 0.42; S.add(sheet);
    add(new RoundedBoxGeometry(1.24, 1.66, 0.035, 6, 0.017), new THREE.MeshPhysicalMaterial({ color: 0x1d5563, transparent: true, opacity: 0.42, roughness: 0.12, metalness: 0.1, clearcoat: 1 }), [0, 0, 0], sheet);
    add(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: drawing, transparent: true, depthWrite: false }), [0, -0.03, 0.024], sheet);
    for (const [w, h, x, y] of [[1.24, 0.014, 0, 0.83], [1.24, 0.014, 0, -0.83], [0.014, 1.66, 0.62, 0], [0.014, 1.66, -0.62, 0]]) add(new THREE.BoxGeometry(w, h, 0.04), glow(TEAL, 1.3), [x, y, 0], sheet);
    // 2. the build: gold wireframe
    const wire = pose('Idle', 0.5, 1.55); wire.position.set(X[1], 0, Z[1]); wire.rotation.y = 0.45; S.add(wire);
    wire.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.material = new THREE.MeshBasicMaterial({ color: 0x0b1626 }); } });
    const lines = pose('Idle', 0.5, 1.553); lines.position.copy(wire.position); lines.rotation.copy(wire.rotation); S.add(lines);
    lines.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(GOLD).multiplyScalar(1.1), wireframe: true, transparent: true, opacity: 0.4 }); } });
    // scanning arch over the build
    const arch = new THREE.Group(); arch.position.set(X[1] * 0.42 + X[2] * 0.58, 0, Z[1] * 0.42 + Z[2] * 0.58); arch.rotation.y = belt.rotation.y; S.add(arch);
    const path3 = [V(0, 0, -0.68), V(0, 1.2, -0.68), V(0, 1.72, -0.42), V(0, 1.85, 0), V(0, 1.72, 0.42), V(0, 1.2, 0.68), V(0, 0, 0.68)];
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path3), 160, 0.045, 14), dark, [0, 0, 0], arch);
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path3.map((p) => V(0.045, p.y * 0.985, p.z * 0.97))), 160, 0.013, 8), glow(TEAL, 2), [0, 0, 0], arch);
    // 3. finished
    const hero = pose(clip ?? 'Victory', t ?? 0.25, 1.78); hero.position.set(X[2], 0, Z[2]); hero.rotation.y = square ? 0.15 : 0.1; S.add(hero);
    ringFlat(0.62, 0.012, glow(GOLD, 1.7), [X[2], 0.012, Z[2]]);
    square ? view([2.3, 1.6, 6.1], [0.32, 0.84, 0]) : view([1.55, 1.5, 5.5], [-0.24, 0.83, 0]);
  } else {
    // plinth
    add(new THREE.CylinderGeometry(0.86, 0.91, 0.14, 128), dark, [0, -0.07, 0]).receiveShadow = true;
    add(new THREE.CylinderGeometry(1.04, 1.1, 0.1, 128), dark, [0, -0.19, 0]).receiveShadow = true;
    ringFlat(0.86, 0.009, glow(TEAL, 1.5), [0, 0.002, 0]); ringFlat(1.04, 0.007, glow(GOLD, 1.3), [0, -0.138, 0]);
    const hero = pose(clip ?? 'Victory', t ?? 0.75, 1.72); hero.rotation.y = 0.12; S.add(hero);
    const item = async (n, h, p, rot) => { const m = (await load(n)).scene, g = new THREE.Group(); const b = new THREE.Box3().setFromObject(m), c = b.getCenter(V(0, 0, 0)), s = h / (b.max.y - b.min.y); m.position.sub(c).multiplyScalar(s); m.scale.multiplyScalar(s); g.add(m); g.position.set(...p); g.rotation.set(...rot); shade(g); S.add(g); return g; };
    const k = square ? 0.84 : 1;
    const axe = await item('axe', 1.35, [square ? -1.0 : -1.3, 1.05, 0.3], [0, 0.35, 0.42]);
    const shield = await item('shield', 1.12, [1.36 * k, 0.72, 0.35], [0, -0.45, -0.08]);
    const pack = await item('pack', 0.6, [0.95 * k, square ? 1.52 : 1.62, -0.4], [0.1, Math.PI - 0.5, -0.18]);
    // gold thread from each item to its socket on the robot
    const face = (o) => { o.quaternion.copy(cam.quaternion); return o; };
    square ? view([0, 1.4, 6.9], [0, 0.73, 0]) : view([0, 1.35, 5.5], [0, 0.79, 0]); cam.updateMatrixWorld(true);
    const link = (from, to, lift) => {
      const mid = from.clone().lerp(to, 0.5).add(V(0, lift, 0.12)), cv = new THREE.QuadraticBezierCurve3(from, mid, to);
      add(new THREE.TubeGeometry(cv, 60, 0.0075, 8), glow(GOLD, 1.5));
      for (const u of [0.3, 0.55, 0.8]) add(new THREE.SphereGeometry(0.018, 16, 12), glow(GOLD, 2.2), cv.getPoint(u).toArray());
      const top = [to.x, to.y, to.z];
      for (const [rad, th, c] of [[0.07, 0.007, TEAL], [0.105, 0.0035, TEAL]]) { const o = face(add(new THREE.TorusGeometry(rad, th, 12, 80), glow(c, 1.4), top)); o.material.depthTest = false; o.renderOrder = 5; }
      const d = add(new THREE.SphereGeometry(0.02, 20, 16), glow(0xd8fffd, 1.2), top); d.material.depthTest = false; d.renderOrder = 6;
    };
    const hR = skinAt(hero, 'RightHand'), hL = skinAt(hero, 'LeftHand'), sh = skinAt(hero, 'LeftUpperArm');
    link(axe.position.clone().add(V(0.38, -0.32, 0.03)), hR.add(V(0, 0, 0.1)), -0.18);
    link(shield.position.clone().add(V(-0.3, 0.1, 0.05)), hL.add(V(0, 0, 0.1)), 0.15);
    link(pack.position.clone().add(V(-0.12, -0.2, 0)), sh.add(V(0.03, 0, 0.05)), 0.02);
  }

  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 8, type: THREE.HalfFloatType });
  const comp = new EffectComposer(r, rt); comp.addPass(new RenderPass(S, cam));
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.2, 0.4, 1.0)); comp.addPass(new OutputPass()); comp.render();
  return document.getElementById('c').toDataURL('image/png');
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('PAGEERR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
  await page.route(`${ORIGIN}/**`, (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><canvas id="c"></canvas><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>` });
    const f = p.startsWith('/three/') ? path.join(THREE_DIR, p.slice(7)) : MODELS[p.match(/^\/model\/(\w+)\.glb$/)?.[1]];
    return f && fs.existsSync(f) ? route.fulfill({ contentType: p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  const png = await page.evaluate(render, { scene, square: shape === 'square', W: W * SS, H: H * SS, clip: arg('clip'), t: arg('t') && Number(arg('t')) });
  await sharp(Buffer.from(png.split(',')[1], 'base64')).resize(W, H).webp({ quality: 90 }).toFile(out);
  console.log('made', out);
} finally { await browser.close(); }
