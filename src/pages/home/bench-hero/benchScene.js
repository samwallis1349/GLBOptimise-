/**
 * The home page's 3D bench: one real model on a turntable, cut by a vertical plane. Left of the plane you see its raw
 * wireframe, right of it the finished surface. Three.js is imported here only, and BenchHero.js imports this file only
 * once the page is idle, so the hero paints from its poster first.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { disposeObject3D } from '../../../shared/utils/webglRegistry.js';

const FLOOR = -1.2;
const HEIGHT = 2.42;
const TAU = Math.PI * 2;

/** The accent colours of the active scheme, so the bench follows the header's theme switch. */
function schemeColours() {
  const css = getComputedStyle(document.documentElement);
  const rgb = (name, fallback) => {
    const [r, g, b] = (css.getPropertyValue(name).trim() || fallback).split(',').map((n) => Number(n) / 255);
    return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  };
  return { accent: rgb('--accent-rgb', '240,166,58'), hi: rgb('--accent-strong-rgb', '236,214,168'), bg: rgb('--sc-bg-rgb', '9,9,10') };
}

/** Studio softboxes for the reflections: bright strips in a black room, baked once into an environment map. */
function studioEnvironment(renderer) {
  const room = new THREE.Scene();
  const strip = (w, h, x, y, z, colour, power) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0b0a09, side: THREE.BackSide })));
  strip(3, 9, -7, 2, 4, 0xffe2b0, 7);
  strip(1.4, 10, 7, 1, 2, 0xfff4e0, 9);
  strip(9, 2, 0, 8, 1, 0xffffff, 5);
  strip(5, 5, 4, 2, -8, 0xffb65c, 5);
  strip(8, 1, 0, -6, 5, 0xffc987, 0.8);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.03);
  disposeObject3D(room);
  pmrem.dispose();
  return target;
}

function turntable(colours) {
  const group = new THREE.Group();
  group.position.y = FLOOR;
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.42, 1.46, 0.09, 96),
    new THREE.MeshStandardMaterial({ color: 0x17161a, metalness: 0.92, roughness: 0.34 }),
  );
  disc.position.y = -0.047;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.43, 0.006, 6, 160), new THREE.MeshBasicMaterial({ color: colours.accent, toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  // graduations, like a machinist's rotary table: a long mark every 30 degrees
  const marks = [];
  for (let i = 0; i < 120; i += 1) {
    const a = (i / 120) * TAU;
    const inner = i % 10 === 0 ? 1.2 : i % 5 === 0 ? 1.28 : 1.32;
    marks.push(Math.cos(a) * inner, 0.002, Math.sin(a) * inner, Math.cos(a) * 1.37, 0.002, Math.sin(a) * 1.37);
  }
  const ticks = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(marks, 3)),
    new THREE.LineBasicMaterial({ color: colours.hi, transparent: true, opacity: 0.55 }),
  );
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,.85)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  group.add(disc, ring, ticks, shadow);
  return { group, ring, ticks };
}

/** The sheet of light standing on the cut. */
function cutSheet(colours) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { colour: { value: colours.accent.clone() }, power: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 colour; uniform float power;
      void main(){
        float d = abs(vUv.x - 0.5) * 2.0;
        float core = smoothstep(0.022, 0.0, d);
        float glow = pow(max(0.0, 1.0 - d), 4.0) * 0.2;
        float ends = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        gl_FragColor = vec4(mix(colour, vec3(1.0, 0.95, 0.85), core * 0.65), (core + glow) * ends * power);
        #include <colorspace_fragment>
      }`,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.1), material);
  sheet.position.y = FLOOR + 1.55;
  sheet.renderOrder = 5;
  return sheet;
}

/** Keeps a walk or idle on the spot. */
function pinHips(clip) {
  const track = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
  if (!track) return;
  for (let i = 0; i < track.values.length; i += 3) { track.values[i] = 0; track.values[i + 2] = 0; }
}

export async function createBenchScene(host, { reduceMotion = false, onSplit = () => {}, onLost = () => {} } = {}) {
  await MeshoptDecoder.ready;
  let colours = schemeColours();
  const phone = matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75);
  renderer.setPixelRatio(ratio);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.localClippingEnabled = true;
  const canvas = renderer.domElement;
  canvas.className = 'bench-hero__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new THREE.Scene();
  const env = studioEnvironment(renderer);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 40);

  const key = new THREE.DirectionalLight(0xffe3b8, 2.1);
  const rim = new THREE.DirectionalLight(0xffa640, 2.6);
  rim.position.set(3.2, 2.2, -3.4);
  scene.add(key, rim);

  const table = turntable(colours);
  const sheet = cutSheet(colours);
  const stage = new THREE.Group();
  stage.add(table.group);
  scene.add(stage, sheet);

  // finished surface shows where x > cut, wireframe where x < cut
  const finishedPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  const wirePlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  const cut = { value: 0 };
  const edgeColour = { value: colours.accent.clone() };
  const wireMaterial = new THREE.MeshBasicMaterial({ color: colours.accent, wireframe: true, toneMapped: false, transparent: true, opacity: 0.34, depthWrite: false, clippingPlanes: [wirePlane] });
  const hullMaterial = new THREE.MeshBasicMaterial({ color: colours.bg, toneMapped: false, clippingPlanes: [wirePlane], polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });

  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);

  /** Clips a finished material at the cut and lights the edge the cut leaves. */
  function finish(source) {
    const material = source.clone();
    material.clippingPlanes = [finishedPlane];
    material.onBeforeCompile = (shader) => {
      shader.uniforms.benchCut = cut;
      shader.uniforms.benchEdge = edgeColour;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vBenchX;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvBenchX = (modelMatrix * vec4(transformed, 1.0)).x;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBenchX; uniform float benchCut; uniform vec3 benchEdge;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float benchD = vBenchX - benchCut;
          totalEmissiveRadiance += benchEdge * (smoothstep(0.014, 0.0, benchD) * 3.0 + smoothstep(0.24, 0.0, benchD) * 0.22);`);
    };
    material.customProgramCacheKey = () => 'bench-cut';
    return material;
  }

  let model = null;
  let mixer = null;
  let reach = 1.2; // how far the cut travels either side
  let loadToken = 0;

  async function show({ url, clip: clipName, turn = 0 }) {
    const token = ++loadToken;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Model ${response.status}`);
    const bytes = await response.arrayBuffer();
    const gltf = await loader.parseAsync(bytes, '');
    if (disposed || token !== loadToken) { disposeObject3D(gltf.scene); return null; }

    const root = gltf.scene;
    const meshes = [];
    root.traverse((node) => { if (node.isMesh) meshes.push(node); });
    let triangles = 0;
    let vertices = 0;
    const materials = new Set();
    for (const mesh of meshes) {
      const { geometry } = mesh;
      triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
      vertices += geometry.attributes.position.count;
      const twin = (material, order) => {
        const copy = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(geometry, material) : new THREE.Mesh(geometry, material);
        if (mesh.isSkinnedMesh) copy.bind(mesh.skeleton, mesh.bindMatrix);
        copy.position.copy(mesh.position);
        copy.quaternion.copy(mesh.quaternion);
        copy.scale.copy(mesh.scale);
        copy.frustumCulled = false;
        copy.renderOrder = order;
        mesh.parent.add(copy);
      };
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach((m) => materials.add(m));
      mesh.material = Array.isArray(mesh.material) ? list.map(finish) : finish(mesh.material);
      mesh.frustumCulled = false;
      twin(hullMaterial, 1);
      twin(wireMaterial, 2);
    }

    const nextMixer = gltf.animations.length && !reduceMotion ? new THREE.AnimationMixer(root) : null;
    if (nextMixer) {
      gltf.animations.forEach(pinHips);
      const chosen = gltf.animations.find((a) => a.name === clipName) ?? gltf.animations[0];
      nextMixer.clipAction(chosen).play();
      nextMixer.update(0.01);
    }
    root.updateMatrixWorld(true); // not updateWorldMatrix: only this refreshes a skinned mesh's bind inverse
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const scale = Math.min(HEIGHT / size.y, 2.5 / Math.max(size.x, size.z));
    root.scale.multiplyScalar(scale);
    root.position.sub(centre).multiplyScalar(scale);
    // small pieces float above the plate, tall ones stand on it
    const tall = size.y * scale;
    root.position.y += tall < HEIGHT * 0.8 ? Math.max(-0.05, FLOOR + tall / 2) : FLOOR + tall / 2;

    const holder = new THREE.Group();
    holder.add(root);
    if (model) { stage.remove(model); disposeObject3D(model); }
    model = holder;
    mixer = nextMixer;
    stage.add(holder);
    stage.rotation.y = turn;
    spin = 0;
    reach = Math.max(0.75, (Math.max(size.x, size.z) * scale) / 2 + 0.12);
    // arrives as wireframe, then the finished surface sweeps across it
    arrive = reduceMotion ? 1 : 0;
    if (reduceMotion) setSplit(0.5, true);
    wake();
    return { triangles: Math.round(triangles), vertices, materials: materials.size, bytes: bytes.byteLength, animations: gltf.animations.length };
  }

  let split = 0.5; // 0 = all finished, 1 = all wireframe
  let target = 0.5;
  let arrive = 1;
  let heldUntil = 0;
  let spin = 0;
  let pointer = { x: 0, y: 0 };
  let drag = null;
  let disposed = false;
  let visible = true;
  let frame = 0;
  let last = 0;
  let time = 0;
  let slow = 0;

  function setSplit(value, instant = false) {
    target = Math.min(1, Math.max(0, value));
    heldUntil = performance.now() + 9000;
    arrive = 1; // a hand on the rail ends the arrival sweep
    if (instant) split = target;
    wake();
  }

  function draw(delta) {
    time += delta;
    if (arrive < 1) {
      arrive = Math.min(1, arrive + delta / 2.3);
      const e = 1 - (1 - arrive) ** 3;
      split = 1.06 - e * 0.56;
      target = 0.5;
      onSplit(Math.min(1, split));
    } else {
      if (!reduceMotion && performance.now() > heldUntil) { target = 0.5 + Math.sin(time * 0.42) * 0.17; }
      split += (target - split) * Math.min(1, delta * 7);
      if (performance.now() > heldUntil) onSplit(split);
    }
    cut.value = (split * 2 - 1) * reach;
    finishedPlane.constant = -cut.value;
    wirePlane.constant = cut.value;
    sheet.position.x = cut.value;
    sheet.material.uniforms.power.value = split <= 0.01 || split >= 0.995 ? 0 : 1;

    if (!drag) {
      spin *= 0.94;
      stage.rotation.y += spin + (reduceMotion ? 0 : delta * 0.16);
    }
    mixer?.update(delta);
    key.position.set(-2.6 + Math.sin(time * 0.5) * 1.6 + pointer.x * 1.6, 3.2 - pointer.y, 4.2);
    camera.position.x += (pointer.x * 0.28 - camera.position.x) * Math.min(1, delta * 3);
    camera.position.y += (0.5 - pointer.y * 0.16 - camera.position.y) * Math.min(1, delta * 3);
    camera.lookAt(0, -0.08, 0);
    renderer.render(scene, camera);
  }

  function tick(now) {
    frame = 0;
    if (disposed || !visible || document.hidden) { last = 0; return; }
    const raw = last ? (now - last) / 1000 : 0.016;
    last = now;
    draw(Math.min(raw, 0.05));
    // a machine that can't keep up drops to a lower resolution once, rather than stuttering
    slow = raw > 0.03 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 50 && ratio > 1) { ratio = 1; slow = 0; renderer.setPixelRatio(1); resize(); }
    if (!reduceMotion || Math.abs(target - split) > 0.001 || drag || Math.abs(spin) > 0.0005) frame = requestAnimationFrame(tick);
    else last = 0;
  }
  function wake() { if (!frame && !disposed) frame = requestAnimationFrame(tick); }

  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole plate in frame on narrow stages
    camera.position.z = Math.max(6.7, 7.1 / Math.min(1.06, camera.aspect));
    if (!camera.position.y) camera.position.y = 0.5;
    camera.updateProjectionMatrix();
    wake();
  }

  const onDown = (e) => { drag = { x: e.clientX }; canvas.setPointerCapture?.(e.pointerId); host.classList.add('is-dragging'); wake(); };
  const onMove = (e) => {
    if (drag) {
      const step = (e.clientX - drag.x) * 0.009;
      stage.rotation.y += step;
      spin = step;
      drag.x = e.clientX;
      wake();
    }
  };
  const onUp = () => { drag = null; host.classList.remove('is-dragging'); wake(); };
  const onLook = (e) => {
    if (e.pointerType === 'touch' || reduceMotion) return;
    pointer = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  addEventListener('pointermove', onLook, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); });

  const resizer = new ResizeObserver(resize);
  resizer.observe(host);
  const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
  watcher.observe(host);
  const onVisibility = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', onVisibility);
  const schemes = new MutationObserver(() => {
    colours = schemeColours();
    for (const c of [wireMaterial.color, table.ring.material.color, sheet.material.uniforms.colour.value, edgeColour.value]) c.copy(colours.accent);
    table.ticks.material.color.copy(colours.hi);
    hullMaterial.color.copy(colours.bg);
    wake();
  });
  schemes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-scheme'] });
  resize();

  return {
    canvas,
    show,
    setSplit,
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      resizer.disconnect();
      watcher.disconnect();
      schemes.disconnect();
      removeEventListener('pointermove', onLook);
      document.removeEventListener('visibilitychange', onVisibility);
      disposeObject3D(scene);
      wireMaterial.dispose();
      hullMaterial.dispose();
      env.dispose();
      draco.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
