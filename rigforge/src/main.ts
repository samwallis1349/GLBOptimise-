import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { autoMarkers, densify, detectPose, mirrorKey, mirrorPoint, CENTER_MARKERS, SIDE_MARKERS, type Markers, type Pose } from './landmarks';
import { buildSkeleton, fingersFor, KNUCKLES, PRESETS, type FingerMode, type Joint, type PresetId } from './presets';
import { loadFiles, mergedArrays, orient, sampleModel, skeletonMarkers, stats, type Model } from './model';
import { buildRig, blenderScript, exportGLB, resetPose, syncWeights, toTPose, type Rig } from './rig';
import { loadAnimation, retarget, testClips } from './anim';
import { fingerLimits, limitFingers, type Limits } from './hands';
import { writeWeights, type SkinResult } from './skinning';

// ------------------------------------------------------------ state
const STEPS = ['1 · Upload', '2 · Pose', '3 · Joints', '4 · Rig preset', '5 · Skinning', '6 · Test & fix', '7 · Export'];
const state = {
  step: 0,
  model: null as Model | null,
  info: null as ReturnType<typeof stats> | null,
  samples: null as Float32Array | null,
  up: 'y' as 'y' | 'z', turn: 0, height: 1.8,
  detected: null as { pose: Pose; armAngle: number } | null,
  pose: 'T' as Pose,
  markers: null as Markers | null,
  symmetry: true,
  fingers: 5 as FingerMode,
  preset: 'ue5' as PresetId,
  names: {} as Record<string, string>,
  influences: 4 as 4 | 8,
  rigidParts: {} as Record<number, string>,
  rig: null as Rig | null,
  clips: [] as THREE.AnimationClip[],
  curl: 0.9,
  collide: true,
  limits: new Map() as Limits,
  clip: '' as string,
  heat: false, bone: 'hips', paint: 'off' as 'off' | 'add' | 'subtract' | 'smooth', radius: 0.07, strength: 0.25,
  show: { skeleton: true, wireframe: false, textures: true },
  busy: false,
};

// ------------------------------------------------------------ scene
const host = document.getElementById('view')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
host.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101013);
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3428, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(2, 3, 4);
scene.add(sun, new THREE.GridHelper(6, 24, 0x343442, 0x24242e));
const camera = new THREE.PerspectiveCamera(35, 1, 0.02, 100);
const controls = new OrbitControls(camera, renderer.domElement);
const content = new THREE.Group(), markerGroup = new THREE.Group();
scene.add(content, markerGroup);
let helper: THREE.SkeletonHelper | null = null;
let mixer: THREE.AnimationMixer | null = null;

function setView(v: string) {
  if (v === 'hand') {
    // look at the left hand from above and in front, so both finger spread and curl are visible
    if (!state.markers?.['middleTip.L']) return;
    const wrist = new THREE.Vector3(...state.markers['wrist.L']), tip = new THREE.Vector3(...state.markers['middleTip.L']);
    const along = tip.clone().sub(wrist).normalize();
    const normal = new THREE.Vector3(-along.y, along.x, 0).add(new THREE.Vector3(0, 0, 0.7)).normalize();
    controls.target.copy(wrist).lerp(tip, 0.55);
    camera.position.copy(controls.target).addScaledVector(normal, state.height * 0.32);
    controls.update();
    return;
  }
  const h = state.height, d = h * 2.3;
  controls.target.set(0, h * 0.52, 0);
  if (v === 'front') camera.position.set(0, h * 0.52, d);
  else if (v === 'side') camera.position.set(d, h * 0.52, 0);
  else camera.position.set(d * 0.55, h * 0.8, d * 0.8);
  controls.update();
}
document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) => (b.onclick = () => setView(b.dataset.view!)));
setView('persp');

new ResizeObserver(() => {
  renderer.setSize(host.clientWidth, host.clientHeight);
  camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
  camera.updateProjectionMatrix();
}).observe(host);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  mixer?.update(clock.getDelta());
  controls.update();
  renderer.render(scene, camera);
});

// ------------------------------------------------------------ messages
const statusBox = document.getElementById('status')!;
function status(text: string, progress?: number, error = false) {
  statusBox.style.display = text ? 'block' : 'none';
  statusBox.className = error ? 'error' : '';
  statusBox.textContent = text;
  if (progress !== undefined) {
    const p = document.createElement('progress');
    p.value = progress;
    statusBox.append(p);
  }
}
async function guard(fn: () => Promise<void> | void) {
  try {
    state.busy = true;
    await fn();
  } catch (e) {
    console.error(e);
    status(e instanceof Error ? e.message : String(e), undefined, true);
  } finally {
    state.busy = false;
    renderPanel();
  }
}

// ------------------------------------------------------------ content display
const originals = new WeakMap<THREE.Material, THREE.Texture | null>();
const heatMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });

function showModel() {
  stopAnimation();
  content.clear();
  if (helper) { scene.remove(helper); helper = null; }
  if (state.rig) {
    content.add(state.rig.group);
    helper = new THREE.SkeletonHelper(state.rig.group);
    scene.add(helper);
  } else if (state.model) {
    for (const p of state.model.parts) content.add(new THREE.Mesh(p.geometry, p.material));
  }
  applyDisplay();
  drawMarkers();
}

function applyDisplay() {
  if (helper) helper.visible = state.show.skeleton;
  const heat = !!state.rig && state.step === 5 && (state.heat || state.paint !== 'off');
  content.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.userData.material ??= mesh.material;
    const mats = [mesh.userData.material].flat() as THREE.MeshStandardMaterial[];
    for (const m of mats) {
      if (!originals.has(m)) originals.set(m, m.map ?? null);
      m.map = state.show.textures ? originals.get(m)! : null;
      m.wireframe = state.show.wireframe;
      m.needsUpdate = true;
    }
    heatMaterial.wireframe = state.show.wireframe;
    mesh.material = heat ? heatMaterial : mesh.userData.material;
    // the heatmap uses one material, so the per-material groups are set aside while it shows
    const groups = (mesh.userData.groups ??= mesh.geometry.groups.map((g) => ({ ...g })));
    mesh.geometry.clearGroups();
    if (!heat) for (const g of groups) mesh.geometry.addGroup(g.start, g.count, g.materialIndex);
  });
  if (heat) paintHeat();
}

function paintHeat() {
  const rig = state.rig!;
  const bone = rig.joints.findIndex((j) => j.id === state.bone);
  const { indices, weights, influences: N } = rig.skin;
  const c = new THREE.Color();
  let offset = 0;
  for (const mesh of rig.meshes) {
    const n = mesh.geometry.attributes.position.count;
    let color = mesh.geometry.attributes.color as THREE.BufferAttribute;
    if (!color || !mesh.userData.heat) {
      mesh.userData.vertexColors = color;
      color = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
      mesh.geometry.setAttribute('color', color);
      mesh.userData.heat = true;
    }
    for (let v = 0; v < n; v++) {
      let w = 0;
      for (let k = 0; k < N; k++) if (indices[(offset + v) * N + k] === bone) w += weights[(offset + v) * N + k];
      c.setHSL((1 - w) * 0.66, 0.9, w ? 0.5 : 0.18);
      color.setXYZ(v, c.r, c.g, c.b);
    }
    color.needsUpdate = true;
    offset += n;
  }
}

/** Put the model's own vertex colours back before export. */
function clearHeat() {
  for (const mesh of state.rig?.meshes ?? []) {
    if (!mesh.userData.heat) continue;
    if (mesh.userData.vertexColors) mesh.geometry.setAttribute('color', mesh.userData.vertexColors);
    else mesh.geometry.deleteAttribute('color');
    mesh.userData.heat = false;
  }
}

// ------------------------------------------------------------ markers
const sphere = new THREE.SphereGeometry(1, 12, 8);
function visibleMarkers() {
  const keys = [...CENTER_MARKERS];
  for (const s of ['L', 'R']) {
    for (const n of SIDE_MARKERS) keys.push(`${n}.${s}`);
    for (const f of fingersFor(state.fingers)) keys.push(...KNUCKLES.map((n) => `${f}${n}.${s}`));
  }
  return keys;
}
function drawMarkers() {
  markerGroup.clear();
  if (state.step !== 2 || !state.markers) return;
  for (const key of visibleMarkers()) {
    const finger = /(Base|Mid|End|Tip)\./.test(key);
    const color = key.endsWith('.L') ? 0x4cd97b : key.endsWith('.R') ? 0xff7a59 : 0xffd84c;
    const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
    m.scale.setScalar(state.height * (finger ? 0.004 : 0.011));
    m.position.set(...state.markers[key]);
    m.renderOrder = 2;
    m.name = key;
    markerGroup.add(m);
  }
  drawFingerLines();
}

/** Join each finger's knuckle points so the chain is easy to read. */
function drawFingerLines() {
  for (const old of markerGroup.children.filter((c) => c instanceof THREE.Line)) markerGroup.remove(old);
  for (const s of ['L', 'R']) for (const f of fingersFor(state.fingers)) {
    const points = KNUCKLES.map((n) => new THREE.Vector3(...state.markers![`${f}${n}.${s}`]));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: s === 'L' ? 0x4cd97b : 0xff7a59, depthTest: false, transparent: true }));
    line.renderOrder = 1;
    markerGroup.add(line);
  }
}

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane();
let dragging: THREE.Object3D | null = null;
let painting = false;
const undo: SkinResult[] = [], redo: SkinResult[] = [];
const copySkin = (s: SkinResult): SkinResult => ({ indices: s.indices.slice(), weights: s.weights.slice(), influences: s.influences });

function aim(e: PointerEvent) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(pointer, camera);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  aim(e);
  if (state.step === 2) {
    const hit = ray.intersectObjects(markerGroup.children.filter((c) => c instanceof THREE.Mesh))[0];
    if (!hit) return;
    dragging = hit.object;
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), dragging.position);
    controls.enabled = false;
  } else if (state.step === 5 && state.paint !== 'off' && state.rig && ray.intersectObjects(state.rig.meshes).length) {
    painting = true;
    controls.enabled = false;
    undo.push(copySkin(state.rig.skin));
    if (undo.length > 30) undo.shift();
    redo.length = 0;
    brush();
  }
}, { capture: true });

addEventListener('pointermove', (e) => {
  if (dragging) {
    aim(e);
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!p) return;
    const key = dragging.name;
    if (CENTER_MARKERS.includes(key) && state.symmetry) p.x = 0;
    dragging.position.copy(p);
    state.markers![key] = p.toArray() as [number, number, number];
    const other = mirrorKey(key);
    if (state.symmetry && other) {
      state.markers![other] = mirrorPoint(state.markers![key]);
      markerGroup.getObjectByName(other)?.position.set(...state.markers![other]);
    }
    invalidateRig();
    drawFingerLines();
  } else if (painting) {
    aim(e);
    brush();
  }
});
addEventListener('pointerup', () => {
  dragging = null;
  painting = false;
  controls.enabled = true;
});

function brush() {
  const rig = state.rig!;
  const hit = ray.intersectObjects(rig.meshes)[0];
  if (!hit) return;
  const bone = rig.joints.findIndex((j) => j.id === state.bone);
  const mirrorId = mirrorKey(state.bone) ?? state.bone;
  const centres: [THREE.Vector3, number][] = [[hit.point, bone]];
  if (state.symmetry) centres.push([hit.point.clone().setX(-hit.point.x), rig.joints.findIndex((j) => j.id === mirrorId)]);
  const { indices, weights, influences: N } = rig.skin;
  const v = new THREE.Vector3();
  let offset = 0;
  const read = (i: number) => {
    const m = new Map<number, number>();
    for (let k = 0; k < N; k++) if (weights[i * N + k]) m.set(indices[i * N + k], (m.get(indices[i * N + k]) ?? 0) + weights[i * N + k]);
    return m;
  };
  for (const mesh of rig.meshes) {
    const n = mesh.geometry.attributes.position.count;
    const near: { i: number; bone: number; f: number }[] = [];
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, v);
      for (const [c, b] of centres) {
        const d = v.distanceTo(c);
        if (d < state.radius) { near.push({ i: offset + i, bone: b, f: state.strength * (1 - d / state.radius) }); break; }
      }
    }
    // smoothing blends each vertex toward the average of the vertices under the brush
    const avg = new Map<number, number>();
    if (state.paint === 'smooth') for (const p of near) for (const [b, w] of read(p.i)) avg.set(b, (avg.get(b) ?? 0) + w / near.length);
    for (const p of near) {
      const m = read(p.i);
      if (state.paint === 'smooth') {
        for (const b of new Set([...m.keys(), ...avg.keys()])) m.set(b, (m.get(b) ?? 0) * (1 - p.f) + (avg.get(b) ?? 0) * p.f);
      } else {
        const old = m.get(p.bone) ?? 0;
        const next = Math.min(1, Math.max(0, old + (state.paint === 'add' ? p.f : -p.f)));
        const rest = 1 - old;
        if (rest < 1e-6) continue; // the only influence: there is nowhere to move weight to
        for (const [b, w] of m) if (b !== p.bone) m.set(b, (w * (1 - next)) / rest);
        m.set(p.bone, next);
      }
      writeWeights(indices, weights, p.i, N, m);
    }
    offset += n;
  }
  syncWeights(rig);
  paintHeat();
}

function swapSkin(from: SkinResult[], to: SkinResult[]) {
  const s = from.pop();
  if (!s || !state.rig) return;
  to.push(copySkin(state.rig.skin));
  state.rig.skin = s;
  syncWeights(state.rig);
  applyDisplay();
}

// ------------------------------------------------------------ actions
function invalidateRig() {
  if (!state.rig) return;
  state.rig = null;
  state.clips = [];
  showModel();
}

function setModel(model: Model, height: number) {
  state.model = model;
  state.height = height;
  state.up = 'y';
  state.turn = 0;
  state.rig = null;
  state.names = {};
  state.rigidParts = {};
  reorient();
  setView('persp');
  const bones: string[] = [];
  model.source?.root.traverse((o) => bones.push(o.name));
  if (bones.some((n) => n.startsWith('mixamorig'))) state.preset = 'mixamo';
  else if (bones.includes('LeftUpperArm')) state.preset = 'unity';
  status(skeletonMarkers(model) ? 'Joint positions were taken from the skeleton in the file.' : '');
}

/** The animations that came with the file, moved onto the new rig. */
function ownClips(joints: Joint[]) {
  const source = state.model!.source;
  const out: THREE.AnimationClip[] = [];
  const seen = new Map<string, number>();
  for (const clip of source?.clips ?? []) {
    const n = (seen.get(clip.name) ?? 0) + 1;
    seen.set(clip.name, n);
    try {
      // retarget works on a copy, so the stored rest pose stays untouched
      out.push(retarget(joints, cloneSkinned(source!.root), clip, n > 1 ? `${clip.name} ${n}` : clip.name));
    } catch (e) {
      console.warn(`Could not carry over "${clip.name}"`, e);
    }
  }
  return out;
}

function reorient() {
  const m = state.model!;
  orient(m, 'y', 0, state.height);
  state.info = stats(m);
  const { positions, index } = mergedArrays(m);
  state.samples = densify(positions, index, state.height * 0.008);
  const own = skeletonMarkers(m);
  state.detected = own ?? detectPose(state.samples);
  state.pose = state.detected.pose;
  state.markers = own?.markers ?? autoMarkers(state.samples, null);
  if (own) state.fingers = own.fingers;
  state.rig = null;
  state.clips = [];
  document.getElementById('title')!.textContent = `${m.name} · ${state.info.triangles.toLocaleString()} triangles`;
  showModel();
}

/** Apply a one-off rotation to the loaded geometry, then recompute everything. */
function rotate(up: 'y' | 'z', turn: number) {
  orient(state.model!, up, turn, state.height);
  reorient();
}

function currentJoints(): Joint[] {
  return buildSkeleton(state.markers!, state.preset, state.fingers, state.names);
}

function updateLimits() {
  const rig = state.rig!;
  const { positions } = mergedArrays(state.model!);
  state.limits = fingerLimits(rig.joints, positions, rig.skin, state.height, state.collide);
}
/** A clip as it is played and exported, with the hand limits applied. */
const finished = (clip: THREE.AnimationClip, joints = state.rig!.joints) => limitFingers(clip, joints, state.limits, state.curl);

function bind() {
  return guard(async () => {
    stopAnimation();
    const model = state.model!;
    const joints = currentJoints();
    const names = new Set(joints.map((j) => j.name));
    if (names.size !== joints.length) throw new Error('Two bones have the same name. Rename one in step 4.');
    const { positions, index } = mergedArrays(model);
    const rigid: { start: number; count: number; joint: number }[] = [];
    let start = 0;
    model.parts.forEach((p, i) => {
      const count = p.geometry.attributes.position.count;
      const joint = joints.findIndex((j) => j.id === state.rigidParts[i]);
      if (joint >= 0) rigid.push({ start, count, joint });
      start += count;
    });
    status('Computing skin weights…', 0);
    const skin = await new Promise<SkinResult>((resolve, reject) => {
      const worker = new Worker(new URL('./skin.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (e.data.progress !== undefined) status('Computing skin weights…', e.data.progress);
        else {
          worker.terminate();
          if (e.data.error) reject(new Error(e.data.error));
          else resolve(e.data.result);
        }
      };
      worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'Skinning failed.')); };
      worker.postMessage({ positions, index, joints, rigid, maxInfluences: state.influences });
    });
    state.rig = buildRig(model, joints, skin);
    state.clips = [...testClips(joints), ...ownClips(joints)];
    updateLimits();
    undo.length = redo.length = 0;
    showModel();
    status('Skinning done. Test it in step 6.');
  });
}

function play(name: string) {
  stopAnimation();
  state.clip = name;
  const clip = state.clips.find((c) => c.name === name);
  if (!clip || !state.rig) return;
  mixer = new THREE.AnimationMixer(state.rig.group);
  mixer.clipAction(finished(clip)).play();
  clock.getDelta();
}
function stopAnimation() {
  mixer?.stopAllAction();
  mixer = null;
  state.clip = '';
  if (state.rig) resetPose(state.rig);
}

function download(name: string, data: ArrayBuffer | string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function pickFile(accept: string, multiple: boolean, fn: (f: File[]) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => input.files?.length && fn([...input.files]);
  input.click();
}

const openFiles = (files: File[]) =>
  guard(async () => {
    status('Loading…');
    const model = await loadFiles(files);
    state.step = 0;
    setModel(model, 1.8);
  });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) openFiles([...e.dataTransfer.files]);
});

// ------------------------------------------------------------ panel
type Child = Node | string | null | false;
function el(tag: string, props: Record<string, unknown> = {}, ...children: Child[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...(children.filter((c) => c !== null && c !== false) as (Node | string)[]));
  return e;
}
const button = (text: string, onclick: () => void, props: Record<string, unknown> = {}) => el('button', { textContent: text, onclick, ...props });
const primary = (text: string, onclick: () => void, disabled = false) => button(text, onclick, { className: 'primary', disabled: disabled || state.busy });
const field = (text: string, input: Node) => el('label', {}, el('span', { textContent: text }), input);
function select(value: string, options: [string, string][], onchange: (v: string) => void) {
  const s = el('select', {}, ...options.map(([v, t]) => el('option', { value: v, textContent: t }))) as unknown as HTMLSelectElement;
  s.value = value;
  s.onchange = () => { onchange(s.value); renderPanel(); };
  return s;
}
function check(text: string, value: boolean, onchange: (v: boolean) => void) {
  const c = el('input', { type: 'checkbox', checked: value }) as unknown as HTMLInputElement;
  c.onchange = () => { onchange(c.checked); renderPanel(); };
  return field(text, c);
}
function range(value: number, min: number, max: number, step: number, onchange: (v: number) => void) {
  const r = el('input', { type: 'range', min, max, step }) as unknown as HTMLInputElement;
  r.value = String(value);
  r.oninput = () => onchange(+r.value);
  return r;
}
const p = (text: string, className = '') => el('p', { textContent: text, className });
const jointOptions = (joints: Joint[]): [string, string][] => joints.filter((j) => j.deform || j.twistOf).map((j) => [j.id, j.name]);

function tree(joints: Joint[]) {
  const depth: number[] = [];
  return el('div', { className: 'tree', textContent: joints.map((j, i) => '  '.repeat((depth[i] = j.parent < 0 ? 0 : depth[j.parent] + 1)) + j.name).join('\n') });
}

const panels: (() => Child[])[] = [
  () => {
    const i = state.info;
    return [
      el('h3', { textContent: 'Upload a character' }),
      el('div', { className: 'drop', textContent: 'Drop FBX, GLB, GLTF or OBJ here, with its textures. Or click to choose.', onclick: () => pickFile('', true, openFiles) }),
      el('div', { className: 'row' },
        button('Sample T-pose', () => guard(() => setModel(sampleModel('T'), 1.8))),
        button('Sample A-pose', () => guard(() => setModel(sampleModel('A'), 1.8)))),
      i && p(`${i.meshes} mesh(es), ${i.triangles.toLocaleString()} triangles, ${state.height.toFixed(2)} m tall`),
      i && i.nonManifoldEdges > 0 && p(`Warning: ${i.nonManifoldEdges} open or non-manifold edges. Check the weights after skinning.`, 'warn'),
      ...(state.model?.warnings.map((w) => p(w, 'warn')) ?? []),
      i && p('Fix the orientation so the character stands up and faces you in the Front view.'),
      i && el('div', { className: 'row' },
        button('Turn 90°', () => guard(() => rotate('y', 90))),
        button('Stand up (Z-up file)', () => guard(() => rotate('z', 0)))),
      i && field('Height (m)', el('input', { type: 'number', step: 0.05, min: 0.1, value: state.height, onchange: (e: Event) => guard(() => { state.height = Math.max(0.1, +(e.target as HTMLInputElement).value || 1.8); reorient(); }) })),
    ];
  },
  () => [
    el('h3', { textContent: 'Pose' }),
    p(`Detected: ${state.detected!.pose}-pose (arms ${Math.round(Math.max(0, state.detected!.armAngle))}° below horizontal).`),
    field('Use pose', select(state.pose, [['T', 'T-pose'], ['A', 'A-pose']], (v) => {
      state.pose = v as Pose;
      state.markers = autoMarkers(state.samples!, state.pose === state.detected!.pose ? null : state.pose);
      invalidateRig();
    })),
    p('Changing this places the joint markers again.'),
  ],
  () => [
    el('h3', { textContent: 'Joint markers' }),
    p('Drag the dots. Use Front to set height and width, and Side to set depth. Green is the character’s left, orange the right.'),
    check('Symmetry', state.symmetry, (v) => (state.symmetry = v)),
    field('Fingers', select(String(state.fingers), [['0', 'None'], ['3', '3 fingers'], ['4', '4 fingers'], ['5', '5 fingers']], (v) => {
      state.fingers = +v as FingerMode;
      invalidateRig();
      drawMarkers();
    })),
    state.fingers > 0 && p('Each finger has a point on every knuckle and one on the tip. Press Hand and drag each onto its joint.', 'warn'),
    !!skeletonMarkers(state.model!) && button('Use the file’s own joints', () => { state.markers = skeletonMarkers(state.model!)!.markers; invalidateRig(); drawMarkers(); }),
    button('Place automatically', () => { state.markers = autoMarkers(state.samples!, null); invalidateRig(); drawMarkers(); }),
  ],
  () => {
    const joints = currentJoints();
    let chosen = joints[1].id;
    const nameInput = el('input', { type: 'text', value: joints[1].name }) as unknown as HTMLInputElement;
    return [
      el('h3', { textContent: 'Rig preset' }),
      field('Preset', select(state.preset, Object.entries(PRESETS).map(([k, v]) => [k, v.label]), (v) => {
        state.preset = v as PresetId;
        state.names = {};
        invalidateRig();
      })),
      p(`${joints.length} bones.${state.preset === 'mobile' ? ' This preset has no fingers.' : ''}`),
      state.preset !== 'unity' && state.preset !== 'mobile' && p('Names and hierarchy match the target. Bone axes are world-aligned, so retarget in your engine rather than assigning its stock animations directly.', 'warn'),
      tree(joints),
      el('h3', { textContent: 'Rename a bone', style: 'margin-top:14px' }),
      field('Bone', select(chosen, joints.map((j) => [j.id, j.name]), () => {}).also((s) => (s.onchange = () => { chosen = s.value; nameInput.value = joints.find((j) => j.id === chosen)!.name; }))),
      field('New name', nameInput),
      el('div', { className: 'row' },
        button('Rename', () => { if (nameInput.value.trim()) { state.names[chosen] = nameInput.value.trim(); invalidateRig(); renderPanel(); } }),
        button('Save names', () => download('rig-preset.json', JSON.stringify({ preset: state.preset, fingers: state.fingers, names: state.names }, null, 2))),
        button('Load names', () => pickFile('.json', false, ([f]) => guard(async () => {
          const d = JSON.parse(await f.text());
          if (!(d.preset in PRESETS) || typeof d.names !== 'object') throw new Error('That is not a RigForge preset file.');
          state.preset = d.preset;
          state.fingers = [0, 3, 4, 5].includes(d.fingers) ? d.fingers : 5;
          state.names = d.names;
          invalidateRig();
        })))),
    ];
  },
  () => {
    const joints = currentJoints();
    const parts = state.model!.parts;
    return [
      el('h3', { textContent: 'Skinning' }),
      p('Geodesic voxel binding: weights follow the inside of the mesh, so they do not jump between legs or from arm to torso.'),
      field('Influences', select(String(state.influences), [['4', '4 per vertex'], ['8', '8 per vertex']], (v) => { state.influences = +v as 4 | 8; invalidateRig(); })),
      state.influences === 8 && p('The preview and GLB export use the strongest 4. 8 are kept only while painting.', 'warn'),
      parts.length > 1 && el('h3', { textContent: 'Rigid parts' }),
      ...(parts.length > 1 ? parts.map((part, i) => field(part.name.slice(0, 18), select(state.rigidParts[i] ?? '', [['', 'Deforms normally'], ...jointOptions(joints)], (v) => { state.rigidParts[i] = v; invalidateRig(); }))) : []),
      primary(state.rig ? 'Skin again' : 'Generate skeleton and skin', bind),
    ];
  },
  () => {
    if (!state.rig) return [el('h3', { textContent: 'Test & fix' }), p('Generate the skin in step 5 first.'), primary('Generate now', bind)];
    return [
      el('h3', { textContent: 'Test animations' }),
      el('div', { className: 'row' },
        ...state.clips.map((c) => button(c.name, () => { play(c.name); renderPanel(); }, { disabled: state.paint !== 'off', style: c.name === state.clip ? 'border-color:#f0a63a' : '' })),
        button('Stop', () => { stopAnimation(); renderPanel(); })),
      button('Import BVH or FBX animation', () => pickFile('.bvh,.fbx', false, ([f]) => guard(async () => {
        const { source, clip } = await loadAnimation(f);
        const name = f.name.replace(/\.[^.]+$/, '');
        const out = retarget(state.rig!.joints, source, clip, name);
        state.clips = [...state.clips.filter((c) => c.name !== name), out];
        play(name);
        status(`Retargeted “${name}”.`);
      }))),
      el('h3', { textContent: 'Hands', style: 'margin-top:14px' }),
      field('Finger curl', range(state.curl, 0.3, 1, 0.05, (v) => { state.curl = v; if (state.clip) play(state.clip); })),
      check('Stop fingers at the palm', state.collide, (v) => {
        state.collide = v;
        updateLimits();
        if (state.clip) play(state.clip);
      }),
      el('h3', { textContent: 'Weights', style: 'margin-top:14px' }),
      field('Bone', select(state.bone, jointOptions(state.rig.joints), (v) => { state.bone = v; applyDisplay(); })),
      check('Show heatmap', state.heat, (v) => { state.heat = v; if (!v) clearHeat(); applyDisplay(); }),
      field('Brush', select(state.paint, [['off', 'Off (orbit)'], ['add', 'Add'], ['subtract', 'Subtract'], ['smooth', 'Smooth']], (v) => {
        state.paint = v as typeof state.paint;
        if (v !== 'off') stopAnimation();
        else if (!state.heat) clearHeat();
        applyDisplay();
      })),
      field('Brush size', range(state.radius, 0.01, 0.25, 0.005, (v) => (state.radius = v))),
      field('Strength', range(state.strength, 0.05, 1, 0.05, (v) => (state.strength = v))),
      check('Mirror painting', state.symmetry, (v) => (state.symmetry = v)),
      el('div', { className: 'row' }, button('Undo', () => swapSkin(undo, redo)), button('Redo', () => swapSkin(redo, undo))),
    ];
  },
  () => {
    if (!state.rig) return [el('h3', { textContent: 'Export' }), p('Generate the skin in step 5 first.'), primary('Generate now', bind)];
    const chosen = new Set(state.clips.map((c) => c.name));
    let tpose = false;
    const save = async () => {
      stopAnimation();
      clearHeat();
      let rig = state.rig!;
      let clips = state.clips.filter((c) => chosen.has(c.name));
      if (tpose) {
        const converted = toTPose(state.model!, rig);
        rig = buildRig(converted.model, converted.joints, rig.skin);
        const imported = clips.length;
        clips = testClips(converted.joints).filter((c) => chosen.has(c.name));
        if (clips.length < imported) status('Imported animations are left out of T-pose exports.');
      }
      const name = state.model!.name.replace(/[^\w-]+/g, '_');
      download(`${name}.glb`, await exportGLB(rig, clips.map((c) => finished(c, rig.joints))));
      return name;
    };
    return [
      el('h3', { textContent: 'Export' }),
      p('Animations to include:'),
      ...state.clips.map((c) => check(c.name, true, () => {}).also((l) => {
        const box = l.querySelector('input')!;
        box.onchange = () => (box.checked ? chosen.add(c.name) : chosen.delete(c.name));
      })),
      check('Convert to T-pose', false, () => {}).also((l) => {
        const box = l.querySelector('input')!;
        box.onchange = () => (tpose = box.checked);
      }),
      primary('Download GLB', () => guard(async () => { await save(); status('GLB downloaded.'); })),
      primary('Download GLB + FBX script', () => guard(async () => {
        const name = await save();
        download(`${name}_to_fbx.py`, blenderScript(name));
      })),
      p('FBX is made by Blender, not by this app. Put both files in one folder and run the command written at the top of the script.'),
    ];
  },
];

declare global { interface HTMLElement { also(fn: (e: any) => void): HTMLElement } }
HTMLElement.prototype.also = function (this: HTMLElement, fn) { fn(this); return this; };

function goto(step: number) {
  state.step = step;
  if (step !== 5) {
    stopAnimation();
    state.paint = 'off';
    state.heat = false;
    clearHeat();
  }
  if (step === 2) setView('front');
  applyDisplay();
  drawMarkers();
  renderPanel();
}

function renderPanel() {
  document.getElementById('steps')!.replaceChildren(
    ...STEPS.map((t, i) => button(t, () => goto(i), { className: i === state.step ? 'on' : '', disabled: i > 0 && !state.model })),
  );
  const panel = document.getElementById('panel')!;
  const scroll = panel.scrollTop;
  const nav = el('div', { className: 'row', style: 'margin-top:16px' },
    state.step > 0 && button('Back', () => goto(state.step - 1)),
    state.step < STEPS.length - 1 && button('Next', () => goto(state.step + 1), { disabled: !state.model }));
  panel.replaceChildren(...(panels[state.step]().filter(Boolean) as Node[]), nav);
  panel.scrollTop = scroll;
}
renderPanel();
