/** The set the hero's robot stands on: studio lighting, turntable, drifting dust. */
import * as THREE from 'three';
import { PACK } from './post.js';

export const GOLD = new THREE.Color(1, 0.62, 0.22);

/** A dark studio with softboxes: two tall cool strips that draw the silhouette, a top bank, and warm gold from behind. */
export function studio(renderer) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 p; void main(){ float up = smoothstep(-0.4, 1.0, p.y); gl_FragColor = vec4(mix(vec3(0.010, 0.009, 0.008), vec3(0.075, 0.072, 0.068), up), 1.0); }',
  })));
  const box = (w, h, x, y, z, colour, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, uniforms: { c: { value: new THREE.Color(colour).multiplyScalar(power) } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; uniform vec3 c; void main(){ vec2 e = smoothstep(vec2(0.0), vec2(0.16), u) * smoothstep(vec2(0.0), vec2(0.16), 1.0 - u); gl_FragColor = vec4(c, e.x * e.y); }',
    }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  box(3.4, 12, -8, 2, 3.6, '#fff6ea', 7);
  box(1.5, 12, 8.4, 1.5, 2.2, '#ffffff', 9);
  box(9, 3.4, 0, 9, 3, '#fffaf2', 6);
  box(2.6, 10, -5.8, 2, -6.6, '#ffd9a6', 7);
  box(3, 10, 6.4, 2, -6.2, '#ffa842', 10);
  box(2.2, 7, 3.6, 1.4, 8.6, '#fff1dd', 1.9);
  box(1.2, 7, -2.6, 0.6, 9, '#f2f4ff', 1.1);
  box(10, 2, 0, -7, 3, '#ffb765', 0.7);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.012, 0.1, 100);
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();
  return target;
}

/** Stock materials write the same packed colour as the robot. */
export const packed = (material) => { material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${PACK}`); }; return material; };

export function plinth() {
  const group = new THREE.Group();
  const metal = packed(new THREE.MeshStandardMaterial({ color: 0x232323, metalness: 1, roughness: 0.34, transparent: true }));
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.49, 0.035, 128), metal);
  disc.position.y = -0.0185; disc.receiveShadow = true;
  const gold = packed(new THREE.MeshStandardMaterial({ color: 0xe0a94c, metalness: 1, roughness: 0.22, transparent: true }));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.4705, 0.0032, 10, 160), gold);
  lip.rotation.x = Math.PI / 2;
  const marks = [];
  for (let i = 0; i < 120; i += 1) {
    const a = (i / 120) * Math.PI * 2;
    const inner = i % 10 === 0 ? 0.405 : i % 5 === 0 ? 0.425 : 0.438;
    marks.push(Math.cos(a) * inner, 0.001, Math.sin(a) * inner, Math.cos(a) * 0.455, 0.001, Math.sin(a) * 0.455);
  }
  const ticks = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(marks, 3)), new THREE.LineBasicMaterial({ color: 0xe0a94c, transparent: true, opacity: 0.6 }));
  group.add(disc, lip, ticks);
  return { group, fade(v) { metal.opacity = v; gold.opacity = v; ticks.material.opacity = v * 0.6; group.visible = v > 0.01; } };
}

export function dust(count) {
  const p = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) { p[i * 4] = (Math.random() - 0.5) * 6; p[i * 4 + 1] = Math.random() * 4.4 - 1.2; p[i * 4 + 2] = (Math.random() - 0.5) * 6; p[i * 4 + 3] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(p, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, h: { value: 900 }, tint: { value: new THREE.Vector3(1.0, 0.68, 0.32) } },
    vertexShader: `attribute vec4 seed; uniform float t; uniform float h; varying float a;
      void main(){ vec3 p = seed.xyz; p.y = mod(p.y + 1.2 + t * (0.012 + seed.w * 0.02), 4.4) - 1.2; p.x += sin(t * 0.13 + seed.w * 40.0) * 0.12; p.z += cos(t * 0.1 + seed.w * 70.0) * 0.12;
        vec4 v = modelViewMatrix * vec4(p, 1.0); float d = -v.z; gl_Position = projectionMatrix * v; gl_PointSize = clamp(h * (0.004 + seed.w * 0.006) / d, 1.0, 14.0);
        a = (0.1 + 0.3 * seed.w) * smoothstep(0.25, 1.2, d) * smoothstep(9.0, 4.0, d) * (0.6 + 0.4 * sin(t * 0.7 + seed.w * 90.0)); }`,
    fragmentShader: 'uniform vec3 tint; varying float a; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(tint * a * pow(max(0.0, 1.0 - d), 1.6), 0.0); }',
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  return points;
}
