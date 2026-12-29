/**
 * What the home page film needs beyond the robot itself: the low-poly look, drawn bones, the export box, and the film.
 * Everything is driven by numbers on the scene's state, like the rest of the film.
 */
import * as THREE from 'three';
import { gsap } from 'gsap';
import { PACK } from './post.js';

/** Seconds each stage of the pipeline lasts. */
export const STAGE = 4;

/** Draws bones as a rigger sees them. joints: { name, from, where(vector) }, parents first. */
export function createSkeleton(scene, packed, joints) {
  const seeThrough = { transparent: true, depthTest: false, depthWrite: false };
  const faceMaterial = packed(new THREE.MeshBasicMaterial({ color: 0xf0a63a, ...seeThrough, side: THREE.DoubleSide }));
  const edgeMaterial = packed(new THREE.LineBasicMaterial({ color: 0xffd08a, ...seeThrough }));
  const knobMaterial = packed(new THREE.MeshBasicMaterial({ color: 0xfff0d2, ...seeThrough }));
  // the usual bone: a long four-sided spindle, widest near its own joint
  const spindle = new THREE.BufferGeometry();
  const [A, B, C, D, E, F] = [[0, 0, 0], [0.075, 0.14, 0], [0, 0.14, 0.075], [-0.075, 0.14, 0], [0, 0.14, -0.075], [0, 1, 0]];
  spindle.setAttribute('position', new THREE.Float32BufferAttribute([[A, B, C], [A, C, D], [A, D, E], [A, E, B], [F, C, B], [F, D, C], [F, E, D], [F, B, E]].flat(2), 3));
  const spindleEdges = new THREE.EdgesGeometry(spindle, 1);
  const knob = new THREE.SphereGeometry(0.0135, 12, 8);
  const group = new THREE.Group();
  const byName = new Map(joints.map((j) => [j.name, j]));
  const depth = (j) => (j.from ? 1 + depth(byName.get(j.from)) : 0);
  const bones = joints.map((j) => {
    const ball = new THREE.Mesh(knob, knobMaterial); ball.renderOrder = 12; group.add(ball);
    if (!j.from) return { j, ball, order: 0 };
    const body = new THREE.Group();
    const face = new THREE.Mesh(spindle, faceMaterial); face.renderOrder = 10;
    const edge = new THREE.LineSegments(spindleEdges, edgeMaterial); edge.renderOrder = 11;
    body.add(face, edge); group.add(body);
    return { j, ball, body, parent: byName.get(j.from), order: depth(j) - 1 };
  });
  const last = Math.max(...bones.map((b) => b.order)) + 1;
  group.traverse((o) => { o.frustumCulled = false; });
  scene.add(group);
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); const v = new THREE.Vector3(); const up = new THREE.Vector3(0, 1, 0);
  return {
    /** bones 0..1 grows the chain outwards from the hips; bonesOn fades the lot. */
    update({ bones: progress, bonesOn }) {
      group.visible = bonesOn > 0.01;
      if (!group.visible) return;
      faceMaterial.opacity = 0.34 * bonesOn; edgeMaterial.opacity = bonesOn; knobMaterial.opacity = bonesOn;
      for (const { j, ball, body, parent, order } of bones) {
        const grown = Math.min(1, Math.max(0, progress * last - order));
        j.where(b);
        if (body) {
          parent.where(a);
          body.visible = grown > 0.01;
          body.position.copy(a);
          v.copy(b).sub(a);
          const length = v.length() * grown;
          body.quaternion.setFromUnitVectors(up, v.normalize());
          const girth = Math.min(length, 0.3) * 0.95;
          body.scale.set(girth, Math.max(length, 1e-4), girth);
          b.lerpVectors(a, b, grown);
        }
        ball.visible = body ? grown > 0.02 : progress > 0;
        ball.position.copy(b);
      }
    },
  };
}

/** Corner brackets round the finished asset, in metres. */
export function createExportBox(scene, packed, lo = [-0.43, -0.002, -0.24], hi = [0.43, 1.9, 0.26]) {
  const corners = [];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
    const p = [x ? hi[0] : lo[0], y ? hi[1] : lo[1], z ? hi[2] : lo[2]];
    [x, y, z].forEach((far, axis) => { const q = [...p]; q[axis] += (far ? -1 : 1) * 0.11; corners.push(...p, ...q); });
  }
  const material = packed(new THREE.LineBasicMaterial({ color: 0xffc46b, transparent: true, depthWrite: false }));
  const box = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)), material);
  scene.add(box);
  return { update(state) { box.visible = state.box > 0.01; material.opacity = state.box; box.scale.setScalar(1.12 - 0.12 * state.box); } };
}

/** Materials for the low-poly mesh: a dark skin that hides the far side, and its quads as lines. They skin if the mesh does. */
export function retopoMaterials(shared, gold) {
  const between = `if (vHigh < uFinish || vHigh > uRaw) discard;`;
  const wire = (body, extra = {}) => new THREE.ShaderMaterial({
    uniforms: { uFinish: shared.uFinish, uRaw: shared.uRaw, uSeam: shared.uSeam, uGold: { value: gold } },
    vertexShader: 'varying float vHigh; varying vec3 vE; \n#include <common>\n#include <skinning_pars_vertex>\nvoid main(){\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nvec4 w = modelMatrix * vec4(transformed, 1.0); vHigh = w.y; vec4 e = viewMatrix * w; vE = e.xyz; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying float vHigh; varying vec3 vE; uniform float uFinish, uRaw, uSeam; uniform vec3 uGold;
      void main(){ ${between} float seam = (exp(-abs(vHigh - uFinish) * 160.0) + exp(-abs(vHigh - uRaw) * 160.0)) * uSeam; ${body} ${PACK} }`,
    ...extra,
  });
  const skin = wire('float f = abs(dot(normalize(cross(dFdx(vE), dFdy(vE)) + 1e-12), normalize(vE))); gl_FragColor = vec4(vec3(0.022, 0.019, 0.015) * (0.35 + f) + uGold * (seam * 1.4 + 0.05 * pow(1.0 - f, 2.0)), 1.0);', { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const quads = wire('gl_FragColor = vec4(uGold * (0.32 + seam * 3.0), 1.0);');
  return { skin, quads };
}

/**
 * One character through the real production order, six equal stages. It opens and closes on the finished robot, so the
 * end runs straight into the beginning. The scene adds its own way of coming apart in stage 1.
 */
export function pipelineFilm(state, close = { dist: 2.9, y: 1.36 }) {
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'sine.inOut' } });
  const shot = (values, start, length, ease = 'sine.inOut') => tl.to(state, { ...values, duration: length, ease }, start);
  const at = (stage) => stage * STAGE;
  tl.set(state, { az: -24, el: 2, dist: 5, x: 0, y: 0.93, z: 0, light: 0.8, rim: 0.8, sweep: -0.5, aperture: 0, lines: 0, plinth: 1, unscrew: 0, hush: 1, finish: 3, raw: 3, seam: 0, bones: 0, bonesOn: 0, move: 0, box: 0 }, 0);

  // 1. Model: the finish drains away and the untextured mesh comes apart into its pieces
  shot({ seam: 1 }, 0.35, 0.2);
  shot({ finish: -2, raw: -2 }, 0.4, 1.3, 'none');
  shot({ seam: 0 }, 1.6, 0.2);
  shot({ az: 28, el: 7, dist: 6.9, y: 0.95 }, 0.5, 2.3);
  shot({ unscrew: 1 }, 0.6, 0.8); shot({ plinth: 0 }, 0.9, 1); shot({ lines: 1, light: 1, rim: 1 }, 1.4, 1);
  // 2. Retopo: back together, and clean low-poly quads climb the body
  shot({ az: -8, el: 3, dist: 4.95, y: 0.93, sweep: 0 }, at(1), 1.6);
  shot({ lines: 0 }, at(1), 0.7); shot({ unscrew: 0 }, at(1) + 0.8, 0.6); shot({ plinth: 1 }, at(1) + 0.7, 0.8);
  tl.set(state, { finish: -0.1, raw: -0.1 }, at(1) + 1.45);
  shot({ seam: 1 }, at(1) + 1.4, 0.2);
  shot({ raw: 1.95 }, at(1) + 1.5, 1.3);
  shot({ az: 14 }, at(1) + 1.6, 2.4);
  // 3. Texture: the materials follow the same way, then a closer look at them
  tl.set(state, { raw: 3 }, at(2));
  shot({ finish: 1.95 }, at(2) + 0.2, 1.5);
  shot({ seam: 0 }, at(2) + 1.6, 0.2);
  tl.set(state, { finish: 3 }, at(2) + 1.85);
  shot({ az: -26, el: 5, sweep: 0.4, ...close }, at(2) + 0.7, 2.2);
  // 4. Rig: the skeleton grows from the hips out
  shot({ az: 12, el: 3, dist: 4.95, y: 0.93, sweep: 0 }, at(3) - 0.3, 1.5);
  shot({ hush: 0.2 }, at(3) + 0.2, 0.7); shot({ bonesOn: 1 }, at(3) + 0.4, 0.3);
  shot({ bones: 1 }, at(3) + 0.5, 1.7, 'none');
  // 5. Animate: the bones carry the body, then step out of sight
  shot({ move: 1 }, at(4), 0.9); shot({ rim: 0.12 }, at(4) - 0.3, 0.5); shot({ rim: 1 }, at(4) + 1.2, 0.8); shot({ az: 66, dist: 5.2, sweep: 0.9 }, at(4), 1.8); // the studio turns with the camera, or its lights flare on the plinth
  shot({ hush: 1 }, at(4) + 0.6, 1); shot({ bonesOn: 0 }, at(4) + 1, 0.9);
  // 6. Export: standing to attention, measured and turned round once
  shot({ move: 0 }, at(5), 0.8);
  shot({ az: 336, el: 2, dist: 5, sweep: Math.PI * 2 - 0.5, light: 0.8, rim: 0.8 }, at(5) + 0.2, 3.5);
  shot({ box: 1 }, at(5) + 0.6, 0.9); shot({ box: 0 }, at(6) - 0.5, 0.45);
  tl.set({}, {}, at(6));
  return tl;
}
