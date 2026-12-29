/**
 * The cinematic hero's 3D: loads the separated robot, poses every part from a handful of tweened numbers, lights it
 * and films it. Nothing here listens to scroll; CinematicHero.js drives the timeline this file builds.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { gsap } from 'gsap';
import { moveFor, STOPS, TIME } from './choreography.js';
import { createPost, PACK } from '../../src/pages/home/cinematic-hero/post.js';
import { pipelineFilm, STAGE } from '../../src/pages/home/cinematic-hero/pipeline.js';
import { studio, plinth, dust, packed, GOLD } from '../../src/pages/home/cinematic-hero/stage.js';
import { createPipeline } from './skeletonWalk.js';

const RAD = Math.PI / 180;

const NECK = new THREE.Vector3(0, 1.56, 0);

/** Tileable value noise for the machining marks. */
function grainTexture() {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n * n; i += 1) { const v = random() * 255; data.set([v, random() * 255, random() * 255, 255], i * 4); }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** One material per part, all sharing a program: baked occlusion that cross-fades, machining marks, a gold highlight. */
function partMaterial(source, shared) {
  const m = source.clone();
  m.envMapIntensity = 1;
  const own = { uJoined: { value: 1 }, uGlow: { value: 0 }, uFit: { value: new THREE.Vector4(1, 0, 0, 0) } };
  m.userData.uniforms = own;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 _ao; varying vec2 vBaked; varying vec3 vLocal; varying float vHigh; uniform vec4 uFit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBaked = _ao.xy; vLocal = position * uFit.x + uFit.yzw; vHigh = (modelMatrix * vec4(position, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBaked; varying vec3 vLocal; uniform float uJoined; uniform float uGlow; uniform float uHush; uniform vec3 uGold; uniform sampler2D uGrain; varying float vHigh; uniform float uFinish; uniform float uRaw; uniform float uSeam;')
      // three bands up the body: finished below uFinish, untextured above uRaw, and the low-poly mesh shows in between
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHigh > uFinish && vHigh < uRaw) discard; float raw = step(uFinish, vHigh);')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.325, 0.30), raw);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - raw; roughnessFactor = mix(roughnessFactor, 0.78, raw);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - raw;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - raw;\n#endif')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float lines = texture2D(uGrain, vec2((vLocal.x + vLocal.z) * 1.6, vLocal.y * 21.0)).r;
        float cloud = texture2D(uGrain, vLocal.xy * 0.55 + vLocal.zy * 0.35).g;
        roughnessFactor = clamp(roughnessFactor * (0.86 + 0.26 * lines + 0.16 * cloud), 0.03, 1.0);`)
      .replace('#include <aomap_fragment>', `
        float baked = mix(vBaked.x, min(vBaked.x, vBaked.y), uJoined);
        float open = baked * baked * (3.0 - 2.0 * baked);
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= mix(0.06, 1.0, open);
        reflectedLight.directDiffuse *= mix(0.35, 1.0, open);
        reflectedLight.directSpecular *= mix(0.25, 1.0, open);
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= open; clearcoatSpecularDirect *= mix(0.25, 1.0, open);
        #endif`)
      .replace('#include <opaque_fragment>', `
        float graze = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.2);
        outgoingLight *= mix(uHush, 1.0, saturate(uGlow));
        outgoingLight += uGold * uGlow * (graze * 1.5 + 0.035);
        outgoingLight += uGold * uSeam * (exp(-abs(vHigh - uFinish) * 160.0) + exp(-abs(vHigh - uRaw) * 160.0)) * 2.2;
        #include <opaque_fragment>
        ${PACK}`);
  };
  m.customProgramCacheKey = () => 'bench-android';
  return m;
}

export async function createHeroScene(host, { url, retopoUrl = '', phone = false, onProgress = () => {}, onLost = () => {} }) {
  await MeshoptDecoder.ready;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = !phone;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  let gltf;
  let low = null;
  try {
    const other = retopoUrl ? new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(retopoUrl) : null;
    other?.catch(() => {});
    gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url, (e) => onProgress(e.total ? e.loaded / e.total : 0));
    low = await other;
  } catch (error) { renderer.dispose(); throw error; }

  const scene = new THREE.Scene();
  const environment = studio(renderer);
  scene.environment = environment.texture;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.08, 40);
  const post = createPost(renderer, { samples: 4, levels: phone ? 4 : 5 });

  const key = new THREE.DirectionalLight(0xfff0dc, 1.5);
  key.position.set(-1.8, 3.6, 3.2);
  key.castShadow = !phone;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 1.9, bottom: -1.9, near: 0.5, far: 9 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006; key.shadow.radius = 3;
  key.target.position.set(0, 1, 0);
  const rimL = new THREE.DirectionalLight(0xffa040, 0); rimL.position.set(-3, 2.4, -3.4);
  const rimR = new THREE.DirectionalLight(0xffb055, 0); rimR.position.set(3.2, 1.8, -3);
  scene.add(key, key.target, rimL, rimR);

  /* ---------- Parts ---------- */
  const shared = { uHush: { value: 1 }, uGold: { value: GOLD }, uGrain: { value: grainTexture() }, uFinish: { value: 9 }, uRaw: { value: 9 }, uSeam: { value: 0 } };
  const robot = gltf.scene;
  scene.add(robot);
  const parts = [];
  const byName = new Map();
  const meshes = [];
  robot.updateMatrixWorld(true);
  const android = robot.getObjectByName('bench_android');
  if (!android) throw new Error('The robot file has no bench_android node');
  for (const assembly of android.children) {
    const group = assembly.name.replace(/^asm_/, '');
    for (const node of assembly.children) {
      const mesh = node.isMesh ? node : node.children.find((c) => c.isMesh);
      if (!mesh) continue;
      const part = { name: node.name, assembly: group, node, mesh, home: node.position.clone(), rest: node.quaternion.clone(), host: node.userData.host, a: 0, b: 0, glow: 0, hover: 0, phase: Math.random() * 6.28, ...moveFor(node.name, group) };
      mesh.material = partMaterial(mesh.material, shared);
      part.uniforms = mesh.material.userData.uniforms;
      if (mesh !== node) part.uniforms.uFit.value.set(mesh.scale.x, mesh.position.x, mesh.position.y, mesh.position.z);
      mesh.castShadow = mesh.receiveShadow = !phone;
      mesh.userData.part = part;
      mesh.geometry.computeBoundingSphere();
      parts.push(part); byName.set(part.name, part); meshes.push(mesh);
    }
  }
  for (const part of parts) {
    if (!part.host) continue;
    const hostPart = byName.get(part.host);
    if (!hostPart) { part.host = null; continue; }
    part.host = hostPart;
    const back = hostPart.rest.clone().invert();
    part.seat = part.home.clone().sub(hostPart.home).applyQuaternion(back);
    part.seatTurn = back.multiply(part.rest);
  }
  const head = android.children.find((c) => c.name === 'asm_head');

  const pipeline = low ? createPipeline({ scene, low: low.scene, shared, packed, gold: GOLD }) : null;
  const base = plinth();
  const motes = dust(phone ? 90 : 240);
  scene.add(base.group, motes);

  // centre lines, as on an exploded drawing: from where a part belongs to where it is now
  const guided = parts.filter((p) => !p.host && !/^finger|^rib|^lumbar|^neck_v/.test(p.name) && Math.hypot(...p.at) > 0.09);
  const linePositions = new Float32Array(guided.length * 6);
  const lineGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(linePositions, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0xd9a04a, transparent: true, opacity: 0, depthWrite: false }));
  lines.frustumCulled = false;
  scene.add(lines);

  /* ---------- State the timeline moves ---------- */
  const state = {
    az: 0, el: 0, dist: 5, x: 0, y: 1, z: 0, shiftX: 0, shiftY: 0,
    finish: 9, raw: 9, seam: 0, bones: 0, bonesOn: 0, move: 0, box: 0,
    light: 0.25, rim: 0, sweep: -0.7, aperture: 0, lines: 0, plinth: 1, unscrew: 0, hush: 1, stops: STOPS.map(() => ({ on: 0 })),
  };
  const spread = { x: 1, y: 1, z: 1 };
  // where the robot stands when it shares the stage with the page's copy: offsets are fractions of the frame
  const frame = { on: false, x: 0, y: 0, dist: 1 };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let time = 0;

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  function pose(part, a, b, float, outP, outQ) {
    const drift = float * b * 0.0045;
    outP.set(
      part.home.x + (part.group[0] * a + part.at[0] * b) * spread.x + Math.sin(time * 0.41 + part.phase) * drift * 0.5,
      part.home.y + (part.group[1] * a + part.at[1] * b) * spread.y + Math.sin(time * 0.62 + part.phase * 2) * drift,
      part.home.z + (part.at[2] * b) * spread.z + Math.cos(time * 0.5 + part.phase) * drift,
    );
    e.set(part.turn[0] * b * RAD, part.turn[1] * b * RAD, part.turn[2] * b * RAD);
    outQ.setFromEuler(e).multiply(part.rest);
  }

  function applyPose() {
    pipeline?.update(state, time);
    for (const part of parts) {
      if (part.host) continue;
      pose(part, part.a, part.b, 1, part.node.position, part.node.quaternion);
      if (pipeline && state.move > 0.001) pipeline.carry(part);
      part.uniforms.uJoined.value = 1 - Math.min(1, Math.max(part.b, part.a * 0.7) * 1.6);
      part.uniforms.uGlow.value = Math.max(part.glow, part.hover);
    }
    for (const part of parts) {
      if (!part.host) continue;
      const { node, host: h } = part;
      const out = state.unscrew;
      q.setFromAxisAngle(v.set(0, 1, 0), out * Math.PI * 7);
      node.quaternion.copy(h.node.quaternion).multiply(part.seatTurn).multiply(q);
      node.position.copy(part.seat).applyQuaternion(h.node.quaternion).add(h.node.position);
      node.position.add(v.set(0, out * (0.045 + h.b * 0.03), 0).applyQuaternion(node.quaternion));
      part.uniforms.uJoined.value = 1 - Math.min(1, out * 2);
      part.uniforms.uGlow.value = Math.max(h.glow, h.hover) * 0.7;
    }
    if (head) { // it follows the pointer a little while it is still attached
      const free = (1 - (byName.get('head_skull')?.a ?? 0)) * (state.raw - state.finish > 0.01 || state.bonesOn > 0.01 || state.move > 0.01 ? 0 : 1);
      head.rotation.set(pointer.sy * 0.1 * free, pointer.sx * 0.24 * free, 0);
      head.position.copy(NECK).sub(v.copy(NECK).applyEuler(head.rotation));
    }
    lines.visible = state.lines > 0.01;
    if (lines.visible) {
      guided.forEach((part, i) => {
        const p = part.node.position;
        linePositions[i * 6] = part.home.x + part.group[0] * part.a * spread.x;
        linePositions[i * 6 + 1] = part.home.y + part.group[1] * part.a * spread.y;
        linePositions[i * 6 + 2] = part.home.z;
        linePositions[i * 6 + 3] = p.x; linePositions[i * 6 + 4] = p.y; linePositions[i * 6 + 5] = p.z;
      });
      lineGeometry.attributes.position.needsUpdate = true;
      lines.material.opacity = state.lines * 0.3;
    }
    base.group.position.y = -0.55 * (1 - state.plinth);
    base.fade(state.plinth ** 2);
  }

  const target = new THREE.Vector3();
  function applyCamera() {
    pointer.sx += (pointer.x - pointer.sx) * 0.05;
    pointer.sy += (pointer.y - pointer.sy) * 0.05;
    const az = (state.az + pointer.sx * 3.2) * RAD;
    const el = (state.el - pointer.sy * 1.8) * RAD;
    target.set(state.x, state.y, state.z);
    camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(state.dist * frame.dist).add(target);
    camera.lookAt(target);
    // slides the picture inside the frame (for the copy) without changing the perspective
    const w = size.w; const h = size.h;
    camera.setViewOffset(w, h, -(frame.on ? frame.x : state.shiftX) * w, (frame.on ? frame.y : state.shiftY) * h, w, h);
    if (frame.on) post.uniforms.pool.value.set(0.5 + frame.x, 0.54 + frame.y);
    post.uniforms.focus.value = state.dist * frame.dist;
    post.uniforms.aperture.value = state.aperture;
    scene.environmentRotation.y = state.sweep;
    scene.environmentIntensity = state.light;
    key.intensity = 1.5 * state.light;
    rimL.intensity = 2 * state.rim; rimR.intensity = 2.6 * state.rim;
    post.uniforms.backlight.value = 0.35 + 0.65 * Math.min(1, state.light);
    shared.uHush.value = state.hush;
  }

  /* ---------- The film ---------- */
  function buildTimeline(portrait) {
    spread.x = portrait ? 0.5 : 1; spread.y = portrait ? 1.06 : 1; spread.z = portrait ? 0.8 : 1;
    if (frame.on) spread.x = 0.8;
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'sine.inOut' } });
    const shot = (values, start, end, ease = 'sine.inOut') => tl.to(state, { ...values, duration: end - start, ease }, start);
    const near = portrait ? 1.24 : 1;
    const T = TIME;

    // 1. assembled: the lights come up as the camera walks in
    tl.set(state, portrait
      ? { az: -24, el: 2, dist: 6.6, x: 0, y: 0.94, z: 0, shiftX: 0, shiftY: 0.14, light: 0.62, rim: 0.45, sweep: -0.75, aperture: 0, lines: 0, plinth: 1, unscrew: 0, hush: 1 }
      : { az: -24, el: 2, dist: 5.0, x: 0, y: 0.93, z: 0, shiftX: 0.075, shiftY: 0, light: 0.62, rim: 0.45, sweep: -0.75, aperture: 0, lines: 0, plinth: 1, unscrew: 0, hush: 1 }, 0);
    shot({ az: 6, el: 3, dist: portrait ? 5.6 : 3.7, y: portrait ? 1.0 : 1.18, shiftX: 0, shiftY: portrait ? 0.05 : 0 }, T.approach, T.separate);
    shot({ light: 1, rim: 1, sweep: 0 }, T.approach, T.separate * 0.8, 'sine.out');

    // 2. fasteners back out, doors open, head and arms begin to leave
    shot({ unscrew: 1 }, T.separate - 0.35, T.separate + 0.65, 'power1.inOut');
    shot({ az: 26, el: 5, dist: portrait ? 6.6 : 4.9, y: 1.08 }, T.separate, T.explode);
    shot({ plinth: 0 }, T.separate + 0.6, T.explode + 0.5, 'sine.in');
    const FIRST = { head: 0.42, neck: 0.3, shoulder: 0.42, arm: 0.36, forearm: 0.34, hand: 0.33 };
    // 3. everything else, skin first, skeleton last
    shot({ az: 31, el: 8, dist: portrait ? 7.9 : 6.9, x: 0, y: 0.95, shiftY: 0 }, T.explode, T.explore - 0.25);
    shot({ lines: 1 }, T.explode + 0.4, T.explore - 0.3);
    shot({ sweep: 0.18 }, T.separate, T.explore);

    for (const part of parts) {
      if (part.host) continue;
      part.a = part.b = part.glow = 0;
      const group = part.assembly.replace(/_[rl]$/, '');
      const first = FIRST[group] ?? 0;
      const late = part.rank;
      if (first) tl.to(part, { a: first, duration: 1.25, ease: 'power2.inOut' }, T.separate + 0.2 + ({ head: 0, neck: 0.05, shoulder: 0.1, arm: 0.16, forearm: 0.2, hand: 0.24 })[group]);
      if (Math.hypot(...part.group)) tl.to(part, { a: 1, duration: 1.25, ease: 'power2.inOut' }, T.explode);
      if (part.open) tl.to(part, { b: part.open, duration: 1.1, ease: 'power2.inOut' }, T.separate + 0.35 + late * 0.8);
      tl.to(part, { b: 1, duration: 1.05, ease: 'power3.inOut' }, T.explode + 0.1 + late * 0.7);
      // 5. home again in reverse order: skeleton first, skin last
      tl.to(part, { b: 0, duration: 0.95, ease: 'power3.inOut' }, T.reassemble + 0.1 + (1 - late) * 0.75);
      if (Math.hypot(...part.group)) tl.to(part, { a: 0, duration: 1.15, ease: 'power2.inOut' }, T.reassemble + 0.45);
    }

    // 4. a visit to each stop: glide in, then keep drifting while the label is up
    const span = (T.reassemble - T.explore) / STOPS.length;
    shot({ lines: 0.45 }, T.explore, T.explore + span * 0.5);
    shot({ aperture: portrait ? 0.8 : 1.05 }, T.explore - 0.1, T.explore + span * 0.6);
    const spot = new THREE.Vector3();
    STOPS.forEach((stop, i) => {
      const part = byName.get(stop.part);
      if (!part) return;
      pose(part, 1, 1, 0, spot, q);
      const [az, el, dist] = stop.view;
      const start = T.explore + i * span;
      const there = start + span * 0.56;
      const aim = portrait ? 0 : -stop.side * 0.1;
      shot({ az: az - 5, el, dist: dist * near, x: spot.x, y: spot.y, z: spot.z, shiftX: aim, shiftY: portrait ? 0.07 : 0 }, start, there, 'sine.inOut');
      shot({ az: az + 3, dist: dist * near * 0.95 }, there, start + span, 'none');
      tl.to(state.stops[i], { on: 1, duration: span * 0.24, ease: 'sine.out' }, start + span * 0.44);
      tl.to(state, { hush: 0.26, duration: span * 0.3 }, start + span * 0.4);
      for (const p of parts) if (!p.host && stop.glow.test(p.name)) {
        tl.to(p, { glow: 0.55, duration: span * 0.28 }, start + span * 0.4);
        tl.to(p, { glow: 0, duration: span * 0.2 }, start + span * 0.9);
      }
      tl.to(state.stops[i], { on: 0, duration: span * 0.14, ease: 'sine.in' }, start + span * 0.9);
      tl.to(state, { hush: 1, duration: span * 0.2 }, start + span * 0.88 + (i === STOPS.length - 1 ? 0 : span * 0.02));
    });

    shot({ aperture: 0 }, T.reassemble, T.reassemble + 0.5);
    shot({ az: -30, el: 7, dist: portrait ? 7.4 : 5.2, x: 0, y: 0.95, z: 0, shiftX: 0, shiftY: 0 }, T.reassemble, T.reassemble + 0.9);
    shot({ lines: 0 }, T.reassemble + 0.2, T.reassemble + 1);
    shot({ sweep: -0.5 }, T.reassemble, T.reveal);
    shot({ unscrew: 0 }, T.reveal - 0.45, T.reveal + 0.3, 'power1.inOut');
    shot({ plinth: 1 }, T.reveal - 0.6, T.reveal + 0.1, 'sine.out');
    // the camera steps back and the name is behind him
    shot({ az: 0, el: 2.5, dist: portrait ? 7.2 : 5.5, y: 0.93 }, T.reassemble + 0.9, T.end - 0.25);
    shot({ sweep: 0.1, rim: 1.25 }, T.reveal, T.end - 0.1);
    tl.to({}, { duration: 0.01 }, T.end - 0.01);
    return tl;
  }

  /** The home page film (pipeline.js), with this robot's 247 parts coming apart in the first stage. */
  function buildPipelineTimeline() {
    spread.x = 0.8; spread.y = 1; spread.z = 1;
    const tl = pipelineFilm(state);
    for (const part of parts) {
      if (part.host) continue;
      part.a = part.b = part.glow = 0;
      const moved = Math.hypot(...part.group) > 0;
      if (moved) tl.to(part, { a: 1, duration: 1.3, ease: 'power2.inOut' }, 1);
      tl.to(part, { b: 1, duration: 1.1, ease: 'power3.inOut' }, 1 + part.rank * 0.7);
      tl.to(part, { b: 0, duration: 0.9, ease: 'power3.inOut' }, STAGE + (1 - part.rank) * 0.5);
      if (moved) tl.to(part, { a: 0, duration: 1.1, ease: 'power2.inOut' }, STAGE + 0.2);
    }
    return tl;
  }

  /* ---------- Size, picking, drawing ---------- */
  const size = { w: 1, h: 1, ratio: 1 };
  const cap = phone ? 1.5 : 1.75;
  let quality = 1;
  function resize(w = size.w, h = size.h) {
    size.w = Math.max(1, w); size.h = Math.max(1, h);
    size.ratio = Math.min(devicePixelRatio || 1, cap) * quality;
    renderer.setPixelRatio(size.ratio);
    renderer.setSize(size.w, size.h, false);
    post.setSize(Math.floor(size.w * size.ratio), Math.floor(size.h * size.ratio));
    motes.material.uniforms.h.value = size.h * size.ratio;
    camera.aspect = size.w / size.h;
    camera.updateProjectionMatrix();
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(x, y) {
    raycaster.setFromCamera(ndc.set((x / size.w) * 2 - 1, 1 - (y / size.h) * 2), camera);
    const part = raycaster.intersectObjects(meshes, false)[0]?.object.userData.part;
    return part ? part.host || part : null;
  }
  /** Where a part is on screen, in CSS pixels. */
  function project(name, out) {
    const part = byName.get(name);
    if (!part) return null;
    v.copy(part.node.position).project(camera);
    out.x = (v.x * 0.5 + 0.5) * size.w; out.y = (0.5 - v.y * 0.5) * size.h;
    return out;
  }

  let slow = 0; let counted = 0;
  function draw(dt) {
    time += dt;
    motes.material.uniforms.t.value = time;
    post.uniforms.time.value = time;
    applyPose();
    applyCamera();
    post.render(scene, camera);
    // drop resolution, never smoothness: three steps down if the last 50 frames averaged under about 45 fps
    slow += dt; counted += 1;
    if (counted === 50) { if (slow / counted > 0.0225 && quality > 0.56) { quality -= 0.15; resize(); } slow = 0; counted = 0; }
  }

  function dispose() {
    canvas.removeEventListener('webglcontextlost', lost);
    scene.traverse((o) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m?.dispose?.()); });
    const source = meshes[0]?.material;
    ['map', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'clearcoatMap'].forEach((k) => source?.[k]?.dispose());
    shared.uGrain.value.dispose(); environment.dispose(); key.shadow.dispose?.(); post.dispose(); renderer.dispose(); canvas.remove();
  }
  const drawn = parts.reduce((sum, p) => sum + (p.mesh.geometry.index?.count ?? p.mesh.geometry.attributes.position.count) / 3, 0);
  const facts = { parts: parts.length, before: drawn, after: pipeline?.triangles ?? 0 };
  const lost = (event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener('webglcontextlost', lost);

  await renderer.compileAsync(scene, camera);
  host.append(canvas);
  return { canvas, facts, state, frame, parts, pointer, buildTimeline, buildPipelineTimeline, resize, pick, project, draw, dispose, info: renderer.info, get quality() { return quality; } };
}
