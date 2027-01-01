/**
 * BenchBot in the home page film: his own mesh, textures, rig and Run clip. He is one skinned mesh, so coming apart happens in the vertex shader, limb by limb.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { studio, plinth, dust, packed, GOLD } from './stage.js';
import { LIMBS } from './benchbotLimbs.js';
import { createPost, PACK } from './post.js';
import { createSkeleton, createExportBox, retopoMaterials, pipelineFilm, STAGE } from './pipeline.js';

const RAD = Math.PI / 180;
const HEIGHT = 1.84;
const PIXELS = 900000;

const DRAWN = /^(Hips|Spine|Chest|UpperChest|Neck|Head|(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|MiddleProximal|MiddleDistal|IndexProximal|IndexDistal|ThumbProximal|ThumbDistal|UpperLeg|LowerLeg|Foot|Toes))$/;

export async function createBenchBotScene(host, { url, retopoUrl, phone = false, onLost = () => {} }) {
  await MeshoptDecoder.ready;
  const load = (u) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(u);
  const [gltf, low] = await Promise.all([load(url), load(retopoUrl)]);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, depth: false, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  const scene = new THREE.Scene();
  const environment = studio(renderer);
  scene.environment = environment.texture;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.08, 40);
  const post = createPost(renderer, { samples: 4, levels: 4, focus: false });
  post.uniforms.edge.value = 0.14;
  const key = new THREE.DirectionalLight(0xfff0dc, 1.5); key.position.set(-1.8, 3.6, 3.2);
  const rimL = new THREE.DirectionalLight(0xffa040, 0); rimL.position.set(-3, 2.4, -3.4);
  const rimR = new THREE.DirectionalLight(0xffb055, 0); rimR.position.set(3.2, 1.8, -3);
  scene.add(key, rimL, rimR);

  /* ---------- BenchBot ---------- */
  const root = gltf.scene;
  let mesh = null;
  root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  if (!mesh) throw new Error('BenchBot has no skinned mesh');
  // build-benchbot.mjs split him into solid parts with flat, capped joins; _limb says which part a point belongs to
  mesh.frustumCulled = false;

  const shared = { uFinish: { value: 9 }, uRaw: { value: 9 }, uSeam: { value: 0 }, uHush: { value: 1 }, uGold: { value: GOLD }, uAway: { value: LIMBS.map(() => new THREE.Vector3()) } };
  const material = mesh.material;
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float _limb; uniform vec3 uAway[${LIMBS.length}]; varying float vHigh;`)
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvHigh = (modelMatrix * vec4(transformed, 1.0)).y;\ntransformed += inverse(mat3(modelMatrix)) * uAway[int(_limb + 0.5)];');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHigh; uniform float uFinish, uRaw, uSeam, uHush; uniform vec3 uGold;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHigh > uFinish && vHigh < uRaw) discard; float raw = step(uFinish, vHigh);')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.325, 0.30), raw);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - raw; roughnessFactor = mix(roughnessFactor, 0.78, raw);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - raw;')
      .replace('#include <opaque_fragment>', `outgoingLight *= uHush;
        outgoingLight += uGold * uSeam * (exp(-abs(vHigh - uFinish) * 160.0) + exp(-abs(vHigh - uRaw) * 160.0)) * 2.2;
        #include <opaque_fragment>
        ${PACK}`);
  };

  // the retopologised mesh shares his skeleton
  const lowMaterials = retopoMaterials(shared, GOLD);
  const lowMeshes = [];
  let after = 0;
  low.scene.updateMatrixWorld(true);
  const found = [];
  low.scene.traverse((o) => { if (o.geometry) found.push(o); });
  for (const o of found) {
    const lines = o.isLineSegments;
    if (!lines) after = o.geometry.index.count / 3;
    const copy = new THREE.SkinnedMesh(o.geometry, lines ? lowMaterials.quads : lowMaterials.skin);
    if (lines) { copy.isMesh = false; copy.isLine = copy.isLineSegments = true; } // three draws a skinned object as lines when it says it is one
    copy.position.copy(mesh.position); copy.quaternion.copy(mesh.quaternion); copy.scale.copy(mesh.scale);
    copy.frustumCulled = false;
    mesh.parent.add(copy);
    copy.bind(mesh.skeleton, mesh.bindMatrix);
    lowMeshes.push(copy);
  }

  const mixer = new THREE.AnimationMixer(root);
  for (const clip of gltf.animations) { // on the spot
    const track = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
    if (track) for (let i = 0; i < track.values.length; i += 3) { track.values[i] = 0; track.values[i + 2] = 0; }
  }
  const action = (name) => { const a = mixer.clipAction(gltf.animations.find((c) => c.name === name) ?? gltf.animations[0]); a.play(); return a; };
  const idle = action('Idle');
  const run = action('Run');
  run.setEffectiveWeight(0);
  mixer.update(0.01);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(mesh, true);
  const size0 = bounds.getSize(new THREE.Vector3());
  const k = HEIGHT / size0.y;
  root.scale.multiplyScalar(k);
  root.position.set(-(bounds.min.x + bounds.max.x) * 0.5 * k, -bounds.min.y * k, -(bounds.min.z + bounds.max.z) * 0.5 * k);
  scene.add(root);

  const bones = new Map(mesh.skeleton.bones.map((b) => [b.name, b]));
  const drawnParent = (b) => { let p = b.parent; while (p && !(DRAWN.test(p.name) && bones.has(p.name))) p = p.parent; return p?.name; };
  const drawn = mesh.skeleton.bones.filter((b) => DRAWN.test(b.name));
  const joints = drawn.map((b) => ({ name: b.name, from: drawnParent(b), where: (out) => out.setFromMatrixPosition(b.matrixWorld) }));
  // the head bone has no tip of its own: draw it to the top of the helmet
  root.updateMatrixWorld(true);
  const headBone = bones.get('Head');
  const crown = new THREE.Vector3().setFromMatrixPosition(headBone.matrixWorld).setY(HEIGHT * 0.97).applyMatrix4(headBone.matrixWorld.clone().invert());
  joints.push({ name: 'crown', from: 'Head', where: (out) => out.copy(crown).applyMatrix4(headBone.matrixWorld) });
  const skeleton = createSkeleton(scene, packed, joints);
  const half = [size0.x * k * 0.5 + 0.06, size0.z * k * 0.5 + 0.06];
  const box = createExportBox(scene, packed, [-half[0], -0.002, -half[1]], [half[0], HEIGHT + 0.05, half[1]]);
  const base = plinth();
  const motes = dust(phone ? 90 : 240);
  scene.add(base.group, motes);

  // the glow on the wall, the rim lights and the dust take the theme's colour; with no theme picked they stay gold
  function tint() {
    const html = document.documentElement;
    const hex = html.dataset.scheme ? getComputedStyle(html).getPropertyValue('--sc-btn').trim() : '';
    const c = /^#[0-9a-f]{6}$/i.test(hex) ? [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
    post.uniforms.wall.value.set(...(c ? c.map((v) => v * 0.085) : [0.092, 0.068, 0.038]));
    rimL.color.set(c ? hex : '#ffa040'); rimR.color.set(c ? hex : '#ffb055');
    motes.material.uniforms.tint.value.set(...(c ?? [1.0, 0.68, 0.32]));
  }
  tint();
  const themes = new MutationObserver(tint);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });

  /* ---------- State and camera ---------- */
  const state = { az: 0, el: 0, dist: 5, x: 0, y: 1, z: 0, light: 0.8, rim: 0.8, sweep: 0, plinth: 1, hush: 1, finish: 3, raw: 3, seam: 0, bones: 0, bonesOn: 0, move: 0, box: 0, aperture: 0, lines: 0, unscrew: 0 };
  const limbs = LIMBS.map(() => ({ apart: 0 }));
  const frame = { y: 0, dist: 1 }; // lifts him over the rail, and how far back the camera stands for it
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const target = new THREE.Vector3();
  let time = 0;

  function apply(dt) {
    shared.uFinish.value = state.finish; shared.uRaw.value = state.raw; shared.uSeam.value = state.seam; shared.uHush.value = state.hush;
    idle.setEffectiveWeight(1 - state.move); run.setEffectiveWeight(state.move);
    mixer.update(dt);
    LIMBS.forEach((l, i) => {
      const { apart } = limbs[i];
      const side = l.s === 'Left' ? 1 : l.s === 'Right' ? -1 : 1; // he faces us, so his left is +X
      shared.uAway.value[i].set(l.away[0] * side * apart, l.away[1] * apart + Math.sin(time * 0.7 + i * 1.7) * 0.006 * apart, l.away[2] * apart);
    });
    const showLow = state.raw - state.finish > 0.001;
    lowMeshes.forEach((m) => { m.visible = showLow; });
    root.updateMatrixWorld(true);
    skeleton.update(state); box.update(state);
    base.group.position.y = -0.55 * (1 - state.plinth); base.fade(state.plinth ** 2);

    pointer.sx += (pointer.x - pointer.sx) * 0.05; pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const az = (state.az + pointer.sx * 3.2) * RAD; const el = (state.el - pointer.sy * 1.8) * RAD;
    target.set(state.x, state.y, state.z);
    camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(state.dist * frame.dist).add(target);
    camera.lookAt(target);
    camera.setViewOffset(size.w, size.h, 0, frame.y * size.h, size.w, size.h);
    post.uniforms.pool.value.set(0.5, 0.54 + frame.y);
    post.uniforms.backlight.value = 0.35 + 0.65 * state.light;
    scene.environmentRotation.y = state.sweep; scene.environmentIntensity = state.light;
    key.intensity = 1.5 * state.light; rimL.intensity = 2 * state.rim; rimR.intensity = 2.6 * state.rim;
  }

  function buildPipelineTimeline() {
    const tl = pipelineFilm(state, { dist: 3.0, y: 1.28 });
    limbs.forEach((l, i) => {
      l.apart = 0;
      const far = Math.hypot(...LIMBS[i].away);
      tl.to(l, { apart: 1, duration: 1.4, ease: 'power3.inOut' }, 1.5 - far * 0.6);
      tl.to(l, { apart: 0, duration: 1.2, ease: 'power3.inOut' }, STAGE + far * 0.25);
    });
    return tl;
  }

  const size = { w: 1, h: 1 };
  let quality = 1;
  function resize(w = size.w, h = size.h) {
    size.w = Math.max(1, w); size.h = Math.max(1, h);
    // memory goes with the pixel count, so that is what is capped: a big or dense screen gets the same budget
    const ratio = Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75, Math.sqrt(PIXELS / (size.w * size.h))) * quality;
    renderer.setPixelRatio(ratio); renderer.setSize(size.w, size.h, false);
    post.setSize(Math.floor(size.w * ratio), Math.floor(size.h * ratio));
    motes.material.uniforms.h.value = size.h * ratio;
    camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
  }
  let slow = 0; let counted = 0;
  function draw(dt) {
    time += dt;
    motes.material.uniforms.t.value = time; post.uniforms.time.value = time;
    apply(dt);
    post.render(scene, camera);
    slow += dt; counted += 1; // resolution gives way before smoothness does, as in heroScene.js
    if (counted === 50) { if (slow / counted > 0.0225 && quality > 0.56) { quality -= 0.15; resize(); } slow = 0; counted = 0; }
  }
  const lost = (event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener('webglcontextlost', lost);
  function dispose() {
    canvas.removeEventListener('webglcontextlost', lost);
    themes.disconnect();
    mixer.stopAllAction();
    scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap'].forEach((n) => material[n]?.dispose());
    mesh.skeleton.dispose(); environment.dispose(); post.dispose(); renderer.dispose();
    renderer.forceContextLoss(); // hand the memory back now, not when the browser gets round to it
    canvas.remove();
  }
  // once a mesh is on the graphics card its copy here is dead weight
  for (const m of [mesh, ...lowMeshes]) m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2); // or three goes back to the vertices for one
  for (const m of [mesh, ...lowMeshes]) for (const a of [m.geometry.index, ...Object.values(m.geometry.attributes)]) a?.onUpload?.(function free() { this.array = null; });
  await renderer.compileAsync(scene, camera);
  host.append(canvas);
  return { canvas, facts: { parts: LIMBS.length, before: gltf.parser.json.extras.triangles, after }, state, frame, pointer, buildPipelineTimeline, resize, draw, dispose, info: renderer.info, get quality() { return quality; } };
}
