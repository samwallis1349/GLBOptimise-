import * as THREE from 'three';

export interface ParticleLayerHandles {
  group: THREE.Group;
  stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  shootingStars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  rain: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  fireflies: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  leaves: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createParticleGeometry(count: number, seed: number): THREE.BufferGeometry {
  const rand = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4); // x=phase, y=speedMul, z=sizeMul, w=indexNorm

  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand();     // u in [0, 1]
    positions[i * 3 + 1] = rand(); // v in [0, 1]
    positions[i * 3 + 2] = 0;

    seeds[i * 4] = rand();
    seeds[i * 4 + 1] = 0.65 + rand() * 0.7;
    seeds[i * 4 + 2] = 0.55 + rand() * 0.9;
    seeds[i * 4 + 3] = i / Math.max(1, count - 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  return geo;
}

const SHARED_DEPTH_CHUNK = /* glsl */ `
  uniform sampler2D uMaskAtlas3;
  uniform float uDepthMode;
  uniform float uCompareMode;
  uniform float uSplitX;
  varying vec2 vWorldUv;

  float getParticleVisibility() {
    if (uCompareMode > 0.5 && uCompareMode < 1.5) return 0.0;
    if (uCompareMode > 1.5 && vWorldUv.x < uSplitX) return 0.0;
    float bMask = texture2D(uMaskAtlas3, clamp(vWorldUv, 0.0, 1.0)).b;
    if (uDepthMode < 0.5) return 1.0 - bMask * 0.92;
    if (uDepthMode < 1.5) return 1.0 - bMask * 0.35;
    return 1.0;
  }
`;

export function createParticleSystems(maskAtlas3: THREE.Texture): ParticleLayerHandles {
  const group = new THREE.Group();

  // 1. STARS (twinkling celestial points, masked to sky or top band)
  const starsMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.7 },
      uTwinkleSpeed: { value: 1.1 },
      uBrightness: { value: 1.0 },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 0 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uTwinkleSpeed;
      uniform float uBrightness;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;
      const float TAU = 6.28318530718;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        vec2 uv = vec2(position.x, 0.52 + position.y * 0.47);
        vWorldUv = uv;
        float cycles = max(1.0, floor(uTwinkleSpeed * 2.0 + 0.5));
        float seedMul = floor(1.0 + aSeed.y * 1.5);
        float ang = (uSeamless > 0.5 ? uLoopPhase * TAU * cycles * seedMul : uTime * uTwinkleSpeed * 2.4 * aSeed.y) + aSeed.x * TAU;
        float twinkle = 0.45 + 0.55 * sin(ang);
        vAlpha = isActive * twinkle * uBrightness;

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.05);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (2.2 + aSeed.z * 3.8) * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        float skyMask = texture2D(uMaskAtlas3, clamp(vWorldUv, 0.0, 1.0)).g;
        float horizonFalloff = smoothstep(0.62, 0.94, vWorldUv.y);
        float region = max(skyMask, horizonFalloff * 0.85);
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float core = exp(-d * 9.0);
        float crossFlare = exp(-abs(c.x) * 18.0) * exp(-abs(c.y) * 5.0) + exp(-abs(c.y) * 18.0) * exp(-abs(c.x) * 5.0);
        float glow = clamp(core + crossFlare * 0.35, 0.0, 1.0);
        vec3 col = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.95, 0.82), fract(vWorldUv.x * 13.7));
        gl_FragColor = vec4(col, glow * vAlpha * region * vis);
      }
    `,
  });
  const stars = new THREE.Points(createParticleGeometry(260, 101), starsMat);
  stars.visible = false;
  stars.renderOrder = 2;
  group.add(stars);

  // 2. SHOOTING STARS (streaking diagonal meteors)
  const shootingMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uFrequency: { value: 0.55 },
      uSpeed: { value: 1.4 },
      uBrightness: { value: 1.1 },
      uColor: { value: new THREE.Color('#E0F2FE') },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 0 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uFrequency;
      uniform float uSpeed;
      uniform float uBrightness;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;

      void main() {
        float isActive = step(aSeed.w, uFrequency);
        float cycles = max(1.0, floor(uSpeed + 0.5));
        float t = uSeamless > 0.5 ? fract(uLoopPhase * cycles + aSeed.x) : fract(uTime * uSpeed * 0.22 + aSeed.x);
        float windowT = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.14, 0.22, t));
        float progress = clamp(t / 0.22, 0.0, 1.0);

        vec2 startUv = vec2(0.18 + position.x * 0.72, 0.76 + position.y * 0.21);
        vec2 uv = startUv + vec2(-0.34, -0.18) * progress;
        vWorldUv = uv;
        vAlpha = isActive * windowT * uBrightness;

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.06);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (28.0 + aSeed.z * 26.0) * uPixelScale * step(0.01, vAlpha);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      varying float vAlpha;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        vec2 p = gl_PointCoord - 0.5;
        // Diagonal meteor trail oriented along (-0.88, -0.47)
        vec2 dir = normalize(vec2(0.88, -0.47));
        vec2 perp = vec2(-dir.y, dir.x);
        float along = dot(p, dir);
        float across = abs(dot(p, perp));
        float tail = smoothstep(-0.46, 0.15, along) * smoothstep(0.32, 0.15, along);
        float width = exp(-across * 30.0);
        float head = exp(-length(p - dir * 0.16) * 16.0);
        float alpha = clamp((tail * width * 0.85 + head * 1.1) * vAlpha * vis, 0.0, 1.0);
        gl_FragColor = vec4(mix(uColor, vec3(1.0), head), alpha);
      }
    `,
  });
  const shootingStars = new THREE.Points(createParticleGeometry(18, 202), shootingMat);
  shootingStars.visible = false;
  shootingStars.renderOrder = 3;
  group.add(shootingStars);

  // 3. RAIN (slanted isometric streaks)
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.65 },
      uSpeed: { value: 1.5 },
      uAngleRad: { value: -0.24 },
      uOpacity: { value: 0.68 },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 2 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uSpeed;
      uniform float uAngleRad;
      uniform float uOpacity;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;
      varying float vAngle;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        float cycles = max(2.0, floor(uSpeed * 4.0 + 0.5));
        float t = uSeamless > 0.5 ? fract(uLoopPhase * cycles + aSeed.x) : fract(uTime * uSpeed * 0.85 + aSeed.x);
        float slant = tan(uAngleRad);
        float xCycles = uSeamless > 0.5 ? floor(slant * 0.65 * cycles + 0.5) : slant * 0.65;
        vec2 uv;
        uv.y = fract(position.y - t);
        uv.x = uSeamless > 0.5
          ? fract(position.x + uLoopPhase * xCycles + aSeed.x * slant * 0.65)
          : fract(position.x + t * slant * 0.65);
        vWorldUv = uv;
        vAngle = uAngleRad;
        vAlpha = isActive * uOpacity * (0.45 + 0.55 * aSeed.z);

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.12);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (18.0 + aSeed.z * 16.0) * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      varying float vAngle;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(-vAngle);
        float s = sin(-vAngle);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        float line = exp(-abs(rp.x) * 34.0) * smoothstep(0.48, 0.05, abs(rp.y));
        float tip = smoothstep(-0.45, 0.35, rp.y);
        float alpha = line * (0.35 + tip * 0.65) * vAlpha * vis;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vec3(0.78, 0.88, 0.98), alpha);
      }
    `,
  });
  const rain = new THREE.Points(createParticleGeometry(680, 303), rainMat);
  rain.visible = false;
  rain.renderOrder = 6;
  group.add(rain);

  // 4. SNOW (drifting multi-depth soft flakes)
  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.62 },
      uSpeed: { value: 0.85 },
      uSway: { value: 0.55 },
      uSize: { value: 1.0 },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 2 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uSpeed;
      uniform float uSway;
      uniform float uSize;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;
      const float TAU = 6.28318530718;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        float cycles = max(1.0, floor(uSpeed * 1.5 + 0.5));
        float t = uSeamless > 0.5 ? fract(uLoopPhase * cycles + aSeed.x) : fract(uTime * uSpeed * 0.18 + aSeed.x);
        float ang = (uSeamless > 0.5 ? uLoopPhase * TAU * cycles : uTime * uSpeed * 1.2) + aSeed.x * TAU;
        vec2 uv;
        uv.y = fract(position.y - t);
        uv.x = fract(position.x + sin(ang * 2.0 + position.y * 8.0) * 0.035 * uSway);
        vWorldUv = uv;
        vAlpha = isActive * (0.45 + 0.5 * aSeed.z);

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.13);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (3.5 + aSeed.z * 5.2) * uSize * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        float d = length(gl_PointCoord - 0.5);
        float disc = smoothstep(0.5, 0.1, d);
        gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), disc * vAlpha * vis);
      }
    `,
  });
  const snow = new THREE.Points(createParticleGeometry(480, 404), snowMat);
  snow.visible = false;
  snow.renderOrder = 7;
  group.add(snow);

  // 5. FIREFLIES (warm pulsing orbs wandering organically in closed loops)
  const firefliesMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.58 },
      uSpeed: { value: 0.9 },
      uBrightness: { value: 1.25 },
      uColor: { value: new THREE.Color('#E6F56B') },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 2 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uSpeed;
      uniform float uBrightness;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;
      const float TAU = 6.28318530718;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        float cycles = max(1.0, floor(uSpeed + 0.5));
        float ang = (uSeamless > 0.5 ? uLoopPhase * TAU * cycles : uTime * uSpeed * 0.95) + aSeed.x * TAU;
        vec2 wander = vec2(
          sin(ang + aSeed.y * 4.0) * 0.045 + cos(ang * 2.0) * 0.02,
          cos(ang + aSeed.z * 5.0) * 0.035 + sin(ang * 2.0) * 0.015
        );
        vec2 uv = fract(position.xy + wander);
        vWorldUv = uv;
        float pulse = pow(0.5 + 0.5 * sin(ang * 2.0 + aSeed.x * 19.0), 2.2);
        vAlpha = isActive * (0.18 + 0.82 * pulse) * uBrightness;

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.14);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (8.0 + aSeed.z * 11.0) * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      varying float vAlpha;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        float d = length(gl_PointCoord - 0.5);
        float core = exp(-d * 11.0);
        float halo = exp(-d * 4.2) * 0.55;
        vec3 col = mix(uColor, vec3(1.0, 1.0, 0.9), core);
        gl_FragColor = vec4(col, clamp((core + halo) * vAlpha * vis, 0.0, 1.0));
      }
    `,
  });
  const fireflies = new THREE.Points(createParticleGeometry(160, 505), firefliesMat);
  fireflies.visible = false;
  fireflies.renderOrder = 8;
  group.add(fireflies);

  // 6. DRIFTING LEAVES (tumbling elliptical leaves along wind vector)
  const leavesMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.42 },
      uSpeed: { value: 1.0 },
      uSize: { value: 1.0 },
      uWindAngle: { value: 0.5 },
      uColor: { value: new THREE.Color('#D9822B') },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 2 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uSpeed;
      uniform float uSize;
      uniform float uWindAngle;
      uniform float uPixelScale;
      varying float vAlpha;
      varying float vRot;
      varying vec2 vWorldUv;
      const float TAU = 6.28318530718;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        float cycles = max(1.0, floor(uSpeed + 0.5));
        float t = uSeamless > 0.5 ? fract(uLoopPhase * cycles + aSeed.x) : fract(uTime * uSpeed * 0.16 + aSeed.x);
        float ang = (uSeamless > 0.5 ? uLoopPhase * TAU * cycles : uTime * uSpeed * 1.4) + aSeed.x * TAU;
        vec2 windDir = vec2(cos(uWindAngle), -0.35 + sin(uWindAngle) * 0.25);
        vec2 stepVec = uSeamless > 0.5
          ? vec2(sign(windDir.x) * max(1.0, floor(abs(windDir.x) * cycles + 0.5)), -cycles) * uLoopPhase
          : windDir * t;
        vec2 uv = fract(position.xy + stepVec + vec2(0.0, sin(ang * 2.0) * 0.025));
        vWorldUv = uv;
        vRot = ang * 2.0 + aSeed.y * 6.0;
        vAlpha = isActive * 0.92;

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.15);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (6.5 + aSeed.z * 6.0) * uSize * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      varying float vAlpha;
      varying float vRot;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        float leaf = length(vec2(rp.x * 1.15, rp.y * 2.35));
        float shape = smoothstep(0.46, 0.22, leaf);
        if (shape < 0.04) discard;
        vec3 col = mix(uColor * 0.72, uColor * 1.2, smoothstep(-0.3, 0.3, rp.x));
        gl_FragColor = vec4(col, shape * vAlpha * vis);
      }
    `,
  });
  const leaves = new THREE.Points(createParticleGeometry(140, 606), leavesMat);
  leaves.visible = false;
  leaves.renderOrder = 9;
  group.add(leaves);

  // 7. DUST MOTES (subtle sunlit drifting ambient particles)
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uLoopPhase: { value: 0 },
      uTime: { value: 0 },
      uSeamless: { value: 1 },
      uDensity: { value: 0.45 },
      uSpeed: { value: 0.65 },
      uBrightness: { value: 0.72 },
      uColor: { value: new THREE.Color('#F6E0B5') },
      uPixelScale: { value: 1.0 },
      uMaskAtlas3: { value: maskAtlas3 },
      uDepthMode: { value: 2 },
      uCompareMode: { value: 0 },
      uSplitX: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uLoopPhase;
      uniform float uTime;
      uniform float uSeamless;
      uniform float uDensity;
      uniform float uSpeed;
      uniform float uBrightness;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec2 vWorldUv;
      const float TAU = 6.28318530718;

      void main() {
        float isActive = step(aSeed.w, uDensity);
        float cycles = max(1.0, floor(uSpeed + 0.5));
        float ang = (uSeamless > 0.5 ? uLoopPhase * TAU * cycles : uTime * uSpeed * 0.7) + aSeed.x * TAU;
        vec2 uv = fract(position.xy + vec2(cos(ang) * 0.032, sin(ang) * 0.024 + (uSeamless > 0.5 ? 0.0 : uTime * 0.015)));
        vWorldUv = uv;
        vAlpha = isActive * (0.25 + 0.75 * (0.5 + 0.5 * sin(ang * 2.0))) * uBrightness * 0.55;

        vec3 clip = vec3(uv * 2.0 - 1.0, 0.11);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(clip, 1.0);
        gl_PointSize = (3.5 + aSeed.z * 5.0) * uPixelScale * isActive;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      varying float vAlpha;
      ${SHARED_DEPTH_CHUNK}
      void main() {
        if (vAlpha <= 0.01) discard;
        float vis = getParticleVisibility();
        float d = length(gl_PointCoord - 0.5);
        float glow = exp(-d * 6.0);
        gl_FragColor = vec4(uColor, glow * vAlpha * vis);
      }
    `,
  });
  const dust = new THREE.Points(createParticleGeometry(200, 707), dustMat);
  dust.visible = false;
  dust.renderOrder = 5;
  group.add(dust);

  const dispose = () => {
    for (const pts of [stars, shootingStars, rain, snow, fireflies, leaves, dust]) {
      pts.geometry.dispose();
      pts.material.dispose();
    }
  };

  return {
    group,
    stars,
    shootingStars,
    rain,
    snow,
    fireflies,
    leaves,
    dust,
    dispose,
  };
}
