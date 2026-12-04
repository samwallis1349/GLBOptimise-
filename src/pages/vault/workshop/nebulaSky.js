import * as THREE from 'three';

/**
 * Infinite-resolution GPU procedural starry night & colourful cosmic nebula sky dome.
 * Evaluates domain-warped 3D FBM nebula clouds and multi-scale 3D pinpoint starfields
 * per-pixel in world direction space — zero seams, zero pole pinching, razor-sharp at any FOV/zoom.
 */
export function createNebulaSkyDome(radius = 800) {
  const uniforms = {
    uTime: { value: 0 },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = position;
      vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      // Pin cleanly to the far plane (z = w) so the sky dome never clips regardless of camera.far
      gl_Position = clipPos.xyww;
    }
  `;

  const fragmentShader = /* glsl */ `
    precision highp float;
    uniform float uTime;
    varying vec3 vDir;

    // Fast high-quality 3D hash (no texture lookups, infinite resolution)
    float hash31(vec3 p) {
      p = fract(p * vec3(443.8975, 397.2973, 491.1871));
      p += dot(p, p.yzx + 19.19);
      return fract((p.x + p.y) * p.z);
    }

    vec3 hash33(vec3 p) {
      p = fract(p * vec3(443.8975, 397.2973, 491.1871));
      p += dot(p, p.yxz + 19.19);
      return fract((p.xxy + p.yxx) * p.zyx);
    }

    float noise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float n000 = hash31(i + vec3(0,0,0));
      float n100 = hash31(i + vec3(1,0,0));
      float n010 = hash31(i + vec3(0,1,0));
      float n110 = hash31(i + vec3(1,1,0));
      float n001 = hash31(i + vec3(0,0,1));
      float n101 = hash31(i + vec3(1,0,1));
      float n011 = hash31(i + vec3(0,1,1));
      float n111 = hash31(i + vec3(1,1,1));
      float nx00 = mix(n000, n100, f.x);
      float nx10 = mix(n010, n110, f.x);
      float nx01 = mix(n001, n101, f.x);
      float nx11 = mix(n011, n111, f.x);
      return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
    }

    float fbm(vec3 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise3(p);
        p = p * 2.08 + vec3(13.1, 27.7, 9.3);
        a *= 0.5;
      }
      return v;
    }

    // Crisp 3D cellular pinpoint star layer (sharp at native display pixels)
    vec3 starLayer(vec3 dir, float scale, float density, float brightness, float twinkleAmt) {
      vec3 p = dir * scale;
      vec3 id = floor(p);
      vec3 f = fract(p) - 0.5;
      vec3 rnd = hash33(id);
      if (rnd.x > density) return vec3(0.0);

      vec3 offset = (rnd - 0.5) * 0.68;
      float d = length(f - offset);
      // Ultra-crisp pinpoint core + tiny subtle halo
      float core = exp(-d * d * 420.0);
      float glow = exp(-d * d * 36.0) * 0.22;
      float twinkle = 1.0 - twinkleAmt + twinkleAmt * (0.5 + 0.5 * sin(uTime * (1.2 + rnd.y * 2.8) + rnd.z * 62.83));

      // Natural star colour temperature (blue-white, crisp white, pale cyan, warm gold)
      vec3 sCol = mix(vec3(0.68, 0.85, 1.0), vec3(1.0, 0.96, 0.88), rnd.y);
      sCol = mix(sCol, vec3(1.0, 0.78, 0.45), step(0.82, rnd.z));
      sCol = mix(sCol, vec3(0.45, 0.92, 1.0), step(0.92, rnd.y));
      return sCol * (core + glow) * brightness * twinkle;
    }

    void main() {
      vec3 d = normalize(vDir);

      // Deep velvet midnight cosmic base
      float horizon = smoothstep(-0.25, 0.55, d.y);
      vec3 col = mix(vec3(0.025, 0.038, 0.095), vec3(0.012, 0.016, 0.048), horizon);

      // Tilted galactic band so vibrant nebula clouds sweep dramatically across the camera horizon!
      float band = exp(-pow((d.y * 0.82 - d.x * 0.38 + d.z * 0.25 - 0.14) * 3.1, 2.0));
      float bandBroad = exp(-pow((d.y * 0.75 + d.x * 0.22 - 0.16) * 1.9, 2.0));

      // Fast single-warped 3D FBM for wispy, crisp cosmic gas filaments (butter-smooth 60fps on any GPU)
      float w1 = fbm(d * 2.7 + vec3(1.2, 4.3, 2.1));
      float w2 = fbm(d * 2.9 + vec3(5.8, 1.7, 6.4));
      vec3 warp = vec3(w1, w2, (w1 - w2) * 0.8);
      float nMain = fbm(d * 4.4 + warp * 2.1);
      float nFine = noise3(d * 14.0 + warp * 3.2) * 0.65 + noise3(d * 28.0 + warp * 4.5) * 0.35;
      float dust = smoothstep(0.48, 0.78, w2 * 0.6 + nMain * 0.45);

      // Rich colourful cosmic nebula layers (cyan/teal, vibrant magenta, violet, golden dust pillars)
      float cyanMask = smoothstep(0.34, 0.74, nMain * 0.72 + w1 * 0.36) * (0.45 + 0.85 * band);
      float magMask  = smoothstep(0.38, 0.76, w2 * 0.70 + nMain * 0.38) * (0.38 + 0.90 * bandBroad);
      float vioMask  = smoothstep(0.30, 0.70, (1.0 - w1) * 0.55 + nMain * 0.45) * (0.50 + 0.50 * bandBroad);
      float goldMask = smoothstep(0.50, 0.82, nFine * 0.60 + nMain * 0.48) * (0.32 + 0.95 * band);

      vec3 neb = vec3(0.0);
      neb += vec3(0.10, 0.78, 0.98) * cyanMask * 0.85;   // electric turquoise / cyan
      neb += vec3(0.95, 0.24, 0.74) * magMask  * 0.80;   // vibrant magenta / pink
      neb += vec3(0.38, 0.22, 0.90) * vioMask  * 0.64;   // cosmic violet / indigo
      neb += vec3(1.00, 0.68, 0.24) * goldMask * 0.74;   // golden star-forming wisps

      // Fine bright filament ridges + dark cosmic dust lanes for crisp Hubble contrast
      float ridges = pow(smoothstep(0.44, 0.82, nFine), 2.0) * (0.4 + 0.6 * band);
      neb *= (1.0 - dust * 0.52);
      neb += mix(vec3(0.35, 0.92, 1.0), vec3(1.0, 0.55, 0.88), w1) * ridges * 0.46;

      col += neb;

      // 3 crisp native-pixel starfield scales (hundreds of hero stars + thousands of fine background stars)
      vec3 stars = vec3(0.0);
      stars += starLayer(d,  68.0, 0.16, 1.65, 0.22);
      stars += starLayer(d, 145.0, 0.26, 1.10, 0.16);
      stars += starLayer(d, 290.0, 0.36, 0.62, 0.10);
      col += stars;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), mat);
  mesh.name = 'nebulaSkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return { mesh, uniforms };
}
