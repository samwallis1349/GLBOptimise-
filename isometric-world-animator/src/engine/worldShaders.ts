export const WORLD_COMPOSITE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const WORLD_COMPOSITE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uBaseMap;
  uniform sampler2D uMaskAtlas0; // R: water, G: waterfall, B: river, A: foliage
  uniform sampler2D uMaskAtlas1; // R: grass, G: smoke, B: steam, A: fire
  uniform sampler2D uMaskAtlas2; // R: windows, G: lanterns, B: torches, A: streetLights
  uniform sampler2D uMaskAtlas3; // R: magic, G: sky, B: buildings(depth), A: flickerMask

  // Habitat light-only glow sources + #night-relight punch-through mask
  uniform sampler2D uHabitatGlowMap;   // 2x procedural 3-layer point lights (floor pool + halo + bulb core)
  uniform sampler2D uHabitatBloomMap;  // Blurred bloom pass for screen/additive bloom
  uniform sampler2D uNightRelightMap;  // #night-relight punch-through holes so lit ground keeps true colors
  uniform sampler2D uPairedGlowMap;    // Optional paired (lit - unlit) extracted glow texture
  // uHabitatLight: x=hasPairedGlow, y=pairedGlowIntensity, z=bloomStrength, w=nightRelightEnabled
  uniform vec4 uHabitatLight;

  uniform vec2 uResolution;
  uniform vec2 uMapSize;         // Native map pixel dimensions for exact px wave & 16px shimmer spacing
  uniform float uIsoAngleRad;    // Isometric shimmer band angle (default -0.46 rad)
  uniform float uTime;
  uniform float uLoopPhase;      // 0..1 seamless loop phase
  uniform float uLoopDuration;
  uniform float uSeamless;       // 1.0 = exact periodic loop
  uniform float uCompareMode;    // 0: animated, 1: original, 2: split
  uniform float uSplitX;

  // Water: x=enabled, y=speed, z=flowStrength, w=rippleAmount
  uniform vec4 uWaterA;
  // WaterB: x=directionRad, y=transparency, z=reflectionIntensity, w=unused
  uniform vec4 uWaterB;

  // Waterfall: x=enabled, y=speed, z=foamIntensity, w=turbulence
  uniform vec4 uWaterfallA;
  // WaterfallB: x=mistSpray, y=angleRad, z=depthMode(0=behind,1=mid,2=front), w=unused
  uniform vec4 uWaterfallB;

  // River: x=enabled, y=speed, z=flowStrength, w=rippleAmount
  uniform vec4 uRiverA;
  // RiverB: x=directionRad, y=reflectionIntensity, z=unused, w=unused
  uniform vec4 uRiverB;

  // Wind & Foliage:
  // uWindA: x=windEnabled, y=directionRad, z=strength, w=speed
  uniform vec4 uWindA;
  // uWindB: x=randomness, y=affectedArea, z=treesStrength, w=treesSpeed
  uniform vec4 uWindB;
  // uGrass: x=grassEnabled, y=strength, z=speed, w=randomness
  uniform vec4 uGrass;

  // Smoke: x=enabled, y=density, z=riseSpeed, w=spread
  uniform vec4 uSmokeA;
  // SmokeB: x=opacity, y=turbulence, z=depthMode, w=unused
  uniform vec4 uSmokeB;
  uniform vec3 uSmokeColor;

  // Steam: x=enabled, y=density, z=riseSpeed, w=spread
  uniform vec4 uSteamA;
  // SteamB: x=opacity, y=turbulence, z=depthMode, w=unused
  uniform vec4 uSteamB;

  // Fire: x=enabled, y=intensity, z=speed, w=turbulence
  uniform vec4 uFireA;
  // FireB: x=glowRadius, y=depthMode, z=unused, w=unused
  uniform vec4 uFireB;
  uniform vec3 uFireColor;

  // Lighting:
  // Window: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uWindowA;
  uniform vec4 uWindowB; // x=randomTiming, y=seed, z=autoNightBoost, w=unused
  uniform vec3 uWindowColor;

  // Lanterns: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uLanternA;
  uniform vec4 uLanternB; // x=randomTiming, y=seed, z=unused, w=unused
  uniform vec3 uLanternColor;

  // Torches: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uTorchA;
  uniform vec4 uTorchB; // x=randomTiming, y=seed, z=unused, w=unused
  uniform vec3 uTorchColor;

  // Street lights: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uStreetA;
  uniform vec4 uStreetB; // x=randomTiming, y=seed, z=autoNightBoost, w=unused
  uniform vec3 uStreetColor;

  // Flickering lights: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uFlickerA;
  uniform vec4 uFlickerB; // x=randomTiming, y=seed, z=unused, w=unused
  uniform vec3 uFlickerColor;

  // Magical glow: x=enabled, y=intensity, z=glowRadius, w=flickerSpeed
  uniform vec4 uMagicA;
  uniform vec4 uMagicB; // x=randomTiming, y=depthMode, z=unused, w=unused
  uniform vec3 uMagicColor;

  // Light rays: x=enabled, y=intensity, z=angleRad, w=spread
  uniform vec4 uLightRaysA;
  uniform vec4 uLightRaysB; // x=speed, y=depthMode, z=unused, w=unused
  uniform vec3 uLightRaysColor;

  // Atmosphere (Clouds, Fog, Mist):
  uniform vec4 uClouds;     // x=enabled, y=density, z=speed, w=shadowStrength
  uniform vec4 uCloudsB;    // x=scale, y=depthMode, z=unused, w=unused
  uniform vec4 uFogA;       // x=enabled, y=density, z=speed, w=height
  uniform vec4 uFogB;       // x=depthMode, y=unused, z=unused, w=unused
  uniform vec3 uFogColor;
  uniform vec4 uMistA;      // x=enabled, y=density, z=speed, w=softness
  uniform vec4 uMistB;      // x=depthMode, y=unused, z=unused, w=unused
  uniform vec3 uMistColor;

  // World (Day/Night, Sunset, Sky, Background, Color Grading):
  // uDayNightA: x=timeOfDay(0..24), y=globalLightingStrength, z=nightDepth, w=warmth
  uniform vec4 uDayNightA;
  // uDayNightB: x=skyTransition, y=moonAndClouds, z=atmosphericFog, w=starsAtNight
  uniform vec4 uDayNightB;
  // uSunset: x=enabled, y=intensity, z=horizonGlow, w=unused
  uniform vec4 uSunset;
  uniform vec3 uSunsetColor;
  // uSky: x=enabled, y=skyType(0..4), z=blend, w=cloudDrift
  uniform vec4 uSky;
  // uBg: x=enabled, y=style(0..5), z=blend, w=unused
  uniform vec4 uBg;
  // uGradingA: x=enabled, y=exposure, z=contrast, w=saturation
  uniform vec4 uGradingA;
  // uGradingB: x=temperature, y=vignette, z=unused, w=unused
  uniform vec4 uGradingB;
  // Always-available basic image tone: x=brightness(-0.5..0.5), y=contrast(-0.5..0.5)
  uniform vec2 uToneAdjust;

  const float TAU = 6.28318530718;

  // Hash & smooth value noise
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.02 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  // Seamless periodic time helper: returns exact integer cycles when seamless is active
  float loopAngle(float speed, float baseCycles) {
    if (uSeamless > 0.5) {
      float cycles = max(1.0, floor(speed * baseCycles + 0.5));
      return uLoopPhase * TAU * cycles;
    }
    return uTime * speed * 1.4;
  }

  // Seamless cross-faded FBM scrolling along a direction vector
  float scrollingFbm(vec2 uv, vec2 dir, float scale, float speed) {
    if (uSeamless > 0.5) {
      float cycles = max(1.0, floor(speed * max(1.0, uLoopDuration * 0.25) + 0.5));
      float p1 = fract(uLoopPhase * cycles);
      float p2 = fract(p1 + 0.5);
      float w = abs(p1 * 2.0 - 1.0); // triangle blend 0->1->0
      float n1 = fbm(uv * scale - dir * p1 * 3.0);
      float n2 = fbm(uv * scale - dir * p2 * 3.0 + vec2(5.2, 1.3));
      return mix(n2, n1, w);
    } else {
      return fbm(uv * scale - dir * uTime * speed * 0.65);
    }
  }

  // Multi-tap soft radial glow around a mask channel
  float sampleMaskGlow(sampler2D atlas, int channel, vec2 uv, float radiusPx) {
    vec2 px = radiusPx / max(uResolution, vec2(256.0));
    float sum = 0.0;
    float wSum = 0.0;
    for (int i = 0; i < 12; i++) {
      float a1 = float(i) * (TAU / 12.0);
      float a2 = a1 + (TAU / 24.0);
      vec4 s1 = texture2D(atlas, clamp(uv + vec2(cos(a1), sin(a1)) * px * 0.42, 0.0, 1.0));
      vec4 s2 = texture2D(atlas, clamp(uv + vec2(cos(a2), sin(a2)) * px * 0.92, 0.0, 1.0));
      float v1 = (channel == 0) ? s1.r : (channel == 1 ? s1.g : (channel == 2 ? s1.b : s1.a));
      float v2 = (channel == 0) ? s2.r : (channel == 1 ? s2.g : (channel == 2 ? s2.b : s2.a));
      sum += v1 * 1.1 + v2 * 0.48;
      wSum += 1.58;
    }
    vec4 sc = texture2D(atlas, uv);
    float vc = (channel == 0) ? sc.r : (channel == 1 ? sc.g : (channel == 2 ? sc.b : sc.a));
    return (sum + vc * 2.6) / (wSum + 2.6);
  }

  // Depth occlusion helper: 0 = behind buildings, 1 = mid, 2 = front
  float depthAttenuation(float depthMode, float buildingMask) {
    if (depthMode < 0.5) {
      return 1.0 - buildingMask * 0.88;
    } else if (depthMode < 1.5) {
      return 1.0 - buildingMask * 0.35;
    }
    return 1.0;
  }

  void main() {
    vec2 uv = vUv;
    vec4 origSample = texture2D(uBaseMap, uv);

    // Compare mode: 1 = Original only, 2 = Split screen (left original, right animated)
    if (uCompareMode > 0.5 && uCompareMode < 1.5) {
      gl_FragColor = origSample;
      return;
    }
    if (uCompareMode > 1.5 && uv.x < uSplitX) {
      gl_FragColor = origSample;
      return;
    }

    vec4 m0 = texture2D(uMaskAtlas0, uv);
    vec4 m1 = texture2D(uMaskAtlas1, uv);
    vec4 m2 = texture2D(uMaskAtlas2, uv);
    vec4 m3 = texture2D(uMaskAtlas3, uv);

    float waterMask = m0.r;
    float waterfallMask = m0.g;
    float riverMask = m0.b;
    float foliageMask = m0.a;

    float grassMask = m1.r;
    float smokeMask = m1.g;
    float steamMask = m1.b;
    float fireMask = m1.a;

    float windowMask = m2.r;
    float lanternMask = m2.g;
    float torchMask = m2.b;
    float streetMask = m2.a;

    float magicMask = m3.r;
    float skyMask = m3.g;
    float buildingMask = m3.b;
    float flickerMask = m3.a;

    // ================== 1. HABITAT WATER LAYER & MASKED UV DISPLACEMENT ==================
    vec2 animUv = uv;
    vec2 mapPx = uv * max(uMapSize, vec2(256.0));
    float waterShimmer = 0.0;
    float waterfallFoam = 0.0;

    // Habitat WaterLayer.js:
    // - Razor-sharp masked water zone (zero white shoreline outline rings, zero land color bleed)
    // - Dual opposing slow sine-wave row displacement: sin(p.y * 0.11 + t * 2.1) + 0.6 * sin(p.y * 0.037 - t * 1.3)
    // - Soft pale-blue isometric shimmer bands spaced 16 px apart along -0.46 rad with pulsing brightness
    if (uWaterA.x > 0.5 && waterMask > 0.02) {
      float wt = (uSeamless > 0.5)
        ? (uLoopPhase * TAU * max(1.0, floor(uWaterA.y * max(1.0, uLoopDuration * 0.25) + 0.5)))
        : (uTime * uWaterA.y);

      float rowWave = sin(mapPx.y * 0.11 + wt * 2.1) + 0.6 * sin(mapPx.y * 0.037 - wt * 1.3);
      float ampPx = (0.9 + uWaterA.z * 2.6) * (0.45 + uWaterA.w * 0.78) * uWaterB.y;
      float dispPx = rowWave * ampPx;

      // Subtle vertical micro-swell combined with primary Habitat horizontal row roll
      float subSwell = sin(mapPx.x * 0.045 - wt * 1.15) * 0.18 * ampPx;
      vec2 deltaUv = vec2(dispPx / max(1.0, uMapSize.x), subSwell / max(1.0, uMapSize.y));

      // Strict shoreline protection: never pull cliff/dock/shore pixels into water!
      float waterAlpha = smoothstep(0.18, 0.78, waterMask);
      vec2 candUv = clamp(uv + deltaUv * waterAlpha, 0.001, 0.999);
      float candWater = texture2D(uMaskAtlas0, candUv).r;
      float safeBlend = waterAlpha * smoothstep(0.32, 0.82, candWater);
      animUv = mix(uv, candUv, safeBlend);

      // Soft, organic pale-blue isometric shimmer along -0.46 rad (broken up naturally so no rigid grid lines appear)
      float isoAng = uIsoAngleRad;
      float ca = cos(isoAng);
      float sa = sin(isoAng);
      float bandPerp = mapPx.x * sa + mapPx.y * ca;
      float bandAlong = mapPx.x * ca - mapPx.y * sa;

      // Smooth organic domain warp + pocket mask breaks straight lines into gentle drifting water glints
      float warp = vnoise(vec2(bandAlong * 0.018 - wt * 0.25, bandPerp * 0.022 + wt * 0.18)) * 5.2;
      float pocket = smoothstep(
        0.34,
        0.82,
        vnoise(vec2(bandAlong * 0.014 + wt * 0.22, bandPerp * 0.020 - wt * 0.16))
      );
      // Soft sinusoidal wave along isometric angle (16 px scale) modulated by organic pockets
      float shimmerWave = 0.5 + 0.5 * sin((bandPerp / 16.0) * TAU + warp + wt * 1.15);
      float softGlint = smoothstep(0.45, 0.98, shimmerWave) * pocket;
      float bandPulse = 0.6 + 0.4 * sin(bandAlong * 0.02 - wt * 0.85 + warp * 0.4);
      float shimmerVal = softGlint * bandPulse * uWaterB.z * 0.11 * waterAlpha * uWaterB.y;
      waterShimmer = max(waterShimmer, shimmerVal);
    }

    // River flow (clean directional Habitat wave roll strictly masked; never crosses a second stripe grid over water)
    if (uRiverA.x > 0.5 && riverMask > 0.02) {
      float rt = (uSeamless > 0.5)
        ? (uLoopPhase * TAU * max(1.0, floor(uRiverA.y * max(1.0, uLoopDuration * 0.25) + 0.5)))
        : (uTime * uRiverA.y);
      float rDirRad = uRiverB.x;
      vec2 rDir = vec2(cos(rDirRad), sin(rDirRad));
      vec2 rPerp = vec2(-rDir.y, rDir.x);
      float alongPx = dot(mapPx, rDir);
      float acrossPx = dot(mapPx, rPerp);

      // Gentle directional current wave (scaled down when water-animation is already active to keep motion silky)
      float blendScale = uWaterA.x > 0.5 ? 0.45 : 1.0;
      float rWave = sin(acrossPx * 0.085 + rt * 1.9) + 0.55 * sin(acrossPx * 0.033 - rt * 1.15);
      float rAmpPx = (0.7 + uRiverA.z * 2.1) * (0.45 + uRiverA.w * 0.65) * blendScale;
      vec2 rDeltaUv = rDir * (rWave * rAmpPx) / max(uMapSize, vec2(256.0));
      float rAlpha = smoothstep(0.18, 0.78, riverMask);
      vec2 rCandUv = clamp(animUv + rDeltaUv * rAlpha, 0.001, 0.999);
      float rCandMask = max(texture2D(uMaskAtlas0, rCandUv).b, texture2D(uMaskAtlas0, rCandUv).r);
      animUv = mix(animUv, rCandUv, rAlpha * smoothstep(0.32, 0.82, rCandMask));

      // Only add organic river glint if Water Animation shimmer isn't already active on this pixel
      if (uWaterA.x < 0.5) {
        float rWarp = vnoise(vec2(alongPx * 0.02 - rt * 0.35, acrossPx * 0.025)) * 4.8;
        float rPocket = smoothstep(0.38, 0.84, vnoise(vec2(alongPx * 0.015 - rt * 0.28, acrossPx * 0.02)));
        float rGlint = smoothstep(0.48, 0.98, 0.5 + 0.5 * sin((acrossPx / 16.0) * TAU + rWarp + rt * 1.2)) * rPocket;
        waterShimmer = max(waterShimmer, rGlint * uRiverB.y * 0.10 * rAlpha);
      }
    }

    // Waterfall cascade
    if (uWaterfallA.x > 0.5 && waterfallMask > 0.01) {
      float wfAngle = uWaterfallB.y;
      vec2 wfDir = vec2(cos(wfAngle), -abs(sin(wfAngle)));
      vec2 stretchUv = vec2(uv.x * 2.8, uv.y * 0.75);
      float wfN1 = scrollingFbm(stretchUv, wfDir, 14.0, uWaterfallA.y);
      float wfN2 = scrollingFbm(stretchUv + vec2(3.1, 1.7), wfDir * 1.35, 26.0, uWaterfallA.y * 1.3);
      animUv += wfDir * (wfN1 - 0.5) * 0.010 * (0.4 + uWaterfallA.w) * waterfallMask;
      float streaks = smoothstep(0.45, 0.84, wfN1 * 0.6 + wfN2 * 0.55);
      waterfallFoam = streaks * uWaterfallA.z * waterfallMask;
    }

    // Wind + Trees & Foliage (strictly gated away from buildings!)
    float buildingGuard = 1.0 - buildingMask * 0.92;
    float windActive = max(uWindA.x, step(0.001, uWindB.z));
    if (windActive > 0.5 && foliageMask > 0.01) {
      float wDirRad = uWindA.y;
      vec2 wDir = vec2(cos(wDirRad), sin(wDirRad) * 0.5);
      float baseStr = (uWindA.x > 0.5 ? uWindA.z * uWindB.y : 0.0) + uWindB.z;
      float baseSpd = max(uWindA.w, uWindB.w);
      float ang = loopAngle(baseSpd, 1.5);
      float gust = sin(uv.x * 26.0 + uv.y * 14.0 - ang) * 0.6 +
                   sin(uv.x * 48.0 - uv.y * 28.0 + ang * 2.0 + vnoise(uv * 18.0) * 4.0 * uWindB.x) * 0.4;
      animUv += wDir * gust * 0.0044 * baseStr * foliageMask * buildingGuard;
    }

    // Grass movement (higher frequency gentle meadow ripple)
    if (uGrass.x > 0.5 && grassMask > 0.01) {
      float gAng = loopAngle(uGrass.z, 2.0);
      float gWave = sin(uv.x * 58.0 + uv.y * 32.0 - gAng) * 0.55 +
                    cos(uv.x * 85.0 - uv.y * 44.0 + gAng * 2.0 + uGrass.w * 3.0) * 0.45;
      animUv.x += gWave * 0.0024 * uGrass.y * grassMask * buildingGuard;
    }

    // Sample base map with razor-sharp protected displaced UVs
    vec3 color = texture2D(uBaseMap, clamp(animUv, 0.001, 0.999)).rgb;

    // Habitat pale-blue isometric shimmer bands strictly over water (sits directly above base art, under night tint & lights!)
    if (waterShimmer > 0.001) {
      vec3 paleBlue = mix(vec3(0.68, 0.89, 1.0), vec3(1.0, 0.86, 0.68), smoothstep(16.5, 19.2, uDayNightA.x));
      color = min(vec3(1.0), color + paleBlue * waterShimmer);
    }
    if (waterfallFoam > 0.001) {
      float depthFactor = depthAttenuation(uWaterfallB.z, buildingMask);
      color = mix(color, vec3(0.92, 0.97, 1.0), clamp(waterfallFoam * 0.68 * depthFactor, 0.0, 0.84));
      float sprayMask = sampleMaskGlow(uMaskAtlas0, 1, uv + vec2(0.0, 0.025), 22.0) * (1.0 - waterfallMask * 0.35);
      float sprayNoise = scrollingFbm(uv * 2.0, vec2(0.0, 1.0), 10.0, uWaterfallA.y * 0.5);
      color = mix(color, vec3(0.88, 0.94, 0.98), clamp(sprayMask * sprayNoise * uWaterfallB.x * 0.60 * depthFactor, 0.0, 0.65));
    }

    // ================== 2. DAY / NIGHT LIGHTING CURVE & SKY REPLACEMENT ==================
    float tod = mod(uDayNightA.x, 24.0);
    // Compute smooth weights for Morning (5-9), Day (9-16.5), Sunset (16.5-20.5), Night (20.5-5)
    float wMorning = exp(-pow((tod - 6.8) / 2.2, 2.0));
    float wDay = exp(-pow((tod - 13.0) / 3.8, 2.0));
    float wSunset = exp(-pow((tod - 18.6) / 1.9, 2.0));
    float nightDist = min(abs(tod - 24.0), min(abs(tod), abs(tod - 0.5)));
    float wNight = smoothstep(5.5, 1.8, nightDist) + smoothstep(19.5, 22.0, tod);
    wNight = clamp(wNight, 0.0, 1.0);
    float normSum = max(0.001, wMorning + wDay + wSunset + wNight);
    wMorning /= normSum;
    wDay /= normSum;
    wSunset /= normSum;
    wNight /= normSum;

    // Sky / Background replacement in sky mask
    float effectiveSkyMask = skyMask;
    if ((uSky.x > 0.5 || uBg.x > 0.5 || uDayNightB.x > 0.5) && effectiveSkyMask > 0.01) {
      vec3 skyTop = vec3(0.18, 0.38, 0.68);
      vec3 skyBot = vec3(0.55, 0.76, 0.92);

      // Day/night driven sky palette
      vec3 mTop = vec3(0.28, 0.35, 0.58);
      vec3 mBot = vec3(0.95, 0.68, 0.52);
      vec3 dTop = vec3(0.18, 0.44, 0.78);
      vec3 dBot = vec3(0.62, 0.82, 0.95);
      vec3 sTop = vec3(0.22, 0.16, 0.42);
      vec3 sBot = vec3(0.96, 0.46, 0.28);
      vec3 nTop = vec3(0.03, 0.05, 0.14);
      vec3 nBot = vec3(0.09, 0.13, 0.26);

      skyTop = mTop * wMorning + dTop * wDay + sTop * wSunset + nTop * wNight;
      skyBot = mBot * wMorning + dBot * wDay + sBot * wSunset + nBot * wNight;

      // Explicit Sky Replacement overrides
      if (uSky.x > 0.5) {
        if (uSky.y > 0.5 && uSky.y < 1.5) { // sunset
          skyTop = vec3(0.20, 0.13, 0.36);
          skyBot = vec3(0.98, 0.45, 0.24);
        } else if (uSky.y >= 1.5 && uSky.y < 2.5) { // starry
          skyTop = vec3(0.02, 0.04, 0.12);
          skyBot = vec3(0.08, 0.12, 0.24);
        } else if (uSky.y >= 2.5 && uSky.y < 3.5) { // storm
          skyTop = vec3(0.11, 0.14, 0.18);
          skyBot = vec3(0.26, 0.30, 0.35);
        } else if (uSky.y >= 3.5) { // aurora
          skyTop = vec3(0.03, 0.09, 0.18);
          skyBot = vec3(0.08, 0.22, 0.26);
        }
      } else if (uBg.x > 0.5) {
        if (uBg.y > 0.5 && uBg.y < 1.5) { skyTop = vec3(0.09, 0.12, 0.25); skyBot = vec3(0.25, 0.22, 0.38); }
        else if (uBg.y >= 1.5 && uBg.y < 2.5) { skyTop = vec3(0.32, 0.22, 0.18); skyBot = vec3(0.92, 0.62, 0.32); }
        else if (uBg.y >= 2.5 && uBg.y < 3.5) { skyTop = vec3(0.02, 0.03, 0.06); skyBot = vec3(0.06, 0.08, 0.14); }
        else if (uBg.y >= 3.5 && uBg.y < 4.5) { skyTop = vec3(0.14, 0.04, 0.04); skyBot = vec3(0.55, 0.18, 0.09); }
        else if (uBg.y >= 4.5) { skyTop = vec3(0.03, 0.12, 0.18); skyBot = vec3(0.12, 0.38, 0.34); }
      }

      float skyGradT = clamp((uv.y - 0.55) / 0.45, 0.0, 1.0);
      vec3 skyCol = mix(skyBot, skyTop, skyGradT);

      // Aurora ribbon if aurora sky/bg selected
      if ((uSky.x > 0.5 && uSky.y >= 3.5) || (uBg.x > 0.5 && uBg.y >= 4.5)) {
        float aAng = loopAngle(0.7, 1.0);
        float ribbon = sin(uv.x * 10.0 + aAng + fbm(uv * 5.0) * 3.0) * 0.5 + 0.5;
        ribbon = pow(ribbon, 3.0) * smoothstep(0.65, 0.95, uv.y);
        skyCol += mix(vec3(0.1, 0.85, 0.55), vec3(0.45, 0.35, 0.95), uv.x) * ribbon * 0.65;
      }

      // Moon & subtle drifting clouds in sky
      if (uDayNightB.y > 0.5 || (uSky.x > 0.5 && uSky.y >= 1.5 && uSky.y < 2.5)) {
        float nightVis = max(wNight, (uSky.x > 0.5 && uSky.y >= 1.5 && uSky.y < 2.5) ? 1.0 : 0.0);
        vec2 moonPos = vec2(0.80, 0.91);
        vec2 aspectFix = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
        float dMoon = length((uv - moonPos) * aspectFix);
        float moonDisc = smoothstep(0.032, 0.024, dMoon);
        float moonHalo = exp(-dMoon * 16.0) * 0.45;
        skyCol += vec3(0.92, 0.95, 1.0) * (moonDisc * 1.15 + moonHalo) * nightVis;

        float skyCloud = scrollingFbm(uv * vec2(1.4, 2.2), vec2(1.0, 0.05), 5.0, max(0.4, uSky.w));
        skyCol = mix(skyCol, mix(vec3(0.95, 0.9, 0.85), vec3(0.24, 0.3, 0.45), wNight), smoothstep(0.52, 0.82, skyCloud) * 0.38);
      }

      float skyBlend = uSky.x > 0.5 ? uSky.z : (uBg.x > 0.5 ? uBg.z : (uDayNightB.x > 0.5 ? 0.55 * uDayNightA.y : 0.0));
      color = mix(color, skyCol, clamp(effectiveSkyMask * skyBlend, 0.0, 0.95));
    }

    // Sample Habitat Light & #night-relight buffers BEFORE applying night multiply tint!
    vec4 pairedGlowSample = uHabitatLight.x > 0.5 ? texture2D(uPairedGlowMap, uv) : vec4(0.0);
    float habitatRelight = texture2D(uNightRelightMap, uv).r;
    float darkness = clamp(wNight + wSunset * 0.55, 0.0, 1.0);

    // Combine procedural light pools, paired lit-unlit map glow, and painted light masks for #night-relight punch-through
    float maskLightPunch = 0.0;
    if (uWindowA.x > 0.5) maskLightPunch = max(maskLightPunch, sampleMaskGlow(uMaskAtlas2, 0, uv, 24.0) * 0.75);
    if (uLanternA.x > 0.5) maskLightPunch = max(maskLightPunch, sampleMaskGlow(uMaskAtlas2, 1, uv, 28.0) * 0.85);
    if (uTorchA.x > 0.5) maskLightPunch = max(maskLightPunch, sampleMaskGlow(uMaskAtlas2, 2, uv, 26.0) * 0.85);
    if (uStreetA.x > 0.5) maskLightPunch = max(maskLightPunch, sampleMaskGlow(uMaskAtlas2, 3, uv + vec2(0.0, 0.015), 34.0) * 0.90);
    if (uMagicA.x > 0.5) maskLightPunch = max(maskLightPunch, sampleMaskGlow(uMaskAtlas3, 0, uv, 30.0) * 0.85);

    float totalRelightPunch = clamp(
      max(max(habitatRelight, pairedGlowSample.a * uHabitatLight.y), maskLightPunch),
      0.0,
      1.0
    ) * uHabitatLight.w;

    // Apply Habitat Global Day/Night Multiply Tint with #night-relight punch-through holes!
    // Illuminated ground shows its true underlying painted colors instead of staying muddy blue-black.
    if (uDayNightA.y > 0.01) {
      float gradeAmt = uDayNightA.y;
      vec3 morningTint = vec3(1.04, 0.98, 0.92);
      vec3 dayTint = vec3(1.0, 1.0, 1.0);
      vec3 sunsetTint = mix(vec3(1.08, 0.90, 0.76), vec3(1.12, 0.86, 0.70), uDayNightA.w);
      float nDark = 1.0 - clamp(uDayNightA.z, 0.2, 0.92);
      vec3 nightTint = vec3(0.24, 0.36, 0.68) * (0.42 + nDark * 0.88);

      vec3 todTint = morningTint * wMorning + dayTint * wDay + sunsetTint * wSunset + nightTint * wNight;
      // Punch soft dark hole into night multiply mask wherever lights illuminate the scene!
      vec3 effectiveTodTint = mix(todTint, vec3(1.0), clamp(totalRelightPunch * darkness * 0.90, 0.0, 0.92));
      vec3 graded = color * effectiveTodTint;
      color = mix(color, graded, gradeAmt);
    }

    // Dedicated Sunset Transition effect (gentle golden-hour warmth without crushing blues into harsh red)
    if (uSunset.x > 0.5) {
      vec3 sWash = mix(color, color * (vec3(0.84) + uSunsetColor * 0.34), uSunset.y * 0.55);
      float horizon = smoothstep(0.22, 0.96, uv.y);
      sWash += uSunsetColor * horizon * uSunset.z * uSunset.y * 0.22;
      color = sWash;
    }

    // ================== 3. VOLUMETRIC SMOKE, STEAM & FIRE ==================
    // Smoke plume rising upward from smoke mask
    if (uSmokeA.x > 0.5) {
      float spread = 0.02 + uSmokeA.w * 0.08;
      // Sample smoke source below current pixel so plume rises upward!
      float plume = 0.0;
      for (int i = 0; i < 6; i++) {
        float fi = float(i) / 5.0;
        float riseY = fi * (0.06 + uSmokeA.w * 0.16);
        float driftX = sin(fi * 4.0 - loopAngle(uSmokeA.z, 1.0)) * spread * fi * (0.3 + uSmokeB.y);
        float sMask = texture2D(uMaskAtlas1, clamp(uv - vec2(driftX, riseY), 0.0, 1.0)).g;
        plume = max(plume, sMask * (1.0 - fi * 0.72));
      }
      if (plume > 0.01) {
        float sn = scrollingFbm(uv * vec2(1.4, 1.0), vec2(0.15, 1.0), 12.0 + uSmokeB.y * 10.0, uSmokeA.z);
        float puff = smoothstep(0.32 - uSmokeA.y * 0.2, 0.85, sn) * plume * uSmokeA.y * uSmokeB.x;
        float dAtt = depthAttenuation(uSmokeB.z, buildingMask);
        vec3 litSmoke = uSmokeColor * mix(vec3(1.0), vec3(0.45, 0.52, 0.68), wNight * uDayNightA.y);
        color = mix(color, litSmoke, clamp(puff * dAtt, 0.0, 0.88));
      }
    }

    // Steam vents rising briskly
    if (uSteamA.x > 0.5) {
      float sPlume = 0.0;
      for (int i = 0; i < 5; i++) {
        float fi = float(i) / 4.0;
        float riseY = fi * (0.05 + uSteamA.w * 0.12);
        float driftX = cos(fi * 5.0 - loopAngle(uSteamA.z, 2.0)) * 0.015 * fi;
        float stMask = texture2D(uMaskAtlas1, clamp(uv - vec2(driftX, riseY), 0.0, 1.0)).b;
        sPlume = max(sPlume, stMask * (1.0 - fi * 0.78));
      }
      if (sPlume > 0.01) {
        float stN = scrollingFbm(uv * vec2(1.8, 1.1), vec2(0.05, 1.0), 16.0, uSteamA.z);
        float wisp = smoothstep(0.36 - uSteamA.y * 0.18, 0.84, stN) * sPlume * uSteamA.y * uSteamB.x;
        float dAtt = depthAttenuation(uSteamB.z, buildingMask);
        color = mix(color, vec3(0.92, 0.96, 1.0), clamp(wisp * dAtt, 0.0, 0.78));
      }
    }

    // Fire & animated flames (organic rising flicker tongues, never a flat solid red disc)
    if (uFireA.x > 0.5) {
      float fLower = texture2D(uMaskAtlas1, clamp(uv - vec2(0.0, 0.016), 0.0, 1.0)).a;
      float fPlume = max(fireMask * 0.9, fLower * 0.72);
      float fGlow = sampleMaskGlow(uMaskAtlas1, 3, uv, 12.0 + uFireB.x * 22.0);
      if (fPlume > 0.01 || fGlow > 0.01) {
        float fn = scrollingFbm(uv * vec2(2.6, 1.5), vec2(0.0, 1.0), 20.0 + uFireA.w * 10.0, uFireA.z);
        float flicker = 0.82 + 0.22 * sin(loopAngle(uFireA.z * 2.0, 3.0) + uv.x * 30.0);
        float flame = smoothstep(0.38, 0.86, fn) * fPlume * uFireA.y * flicker;
        vec3 flameCol = mix(uFireColor, vec3(1.0, 0.96, 0.68), clamp(flame * 1.15, 0.0, 1.0));
        float dAtt = depthAttenuation(uFireB.y, buildingMask);
        color += uFireColor * fGlow * uFireB.x * 0.34 * flicker * dAtt;
        color = mix(color, flameCol, clamp(flame * 0.78 * dAtt, 0.0, 0.82));
      }
    }

    // ================== 4. EMISSIVE LIGHTING (WINDOWS, LANTERNS, TORCHES, STREET, FLICKER, MAGIC) ==================
    float autoNightFactor = mix(1.0, smoothstep(0.15, 0.72, wNight + wSunset * 0.75), 0.7);

    // Window lights with per-cell randomized schedule
    if (uWindowA.x > 0.5) {
      float wGlow = sampleMaskGlow(uMaskAtlas2, 0, uv, 10.0 + uWindowA.z * 32.0);
      if (windowMask > 0.01 || wGlow > 0.01) {
        vec2 cell = floor(uv * vec2(28.0, 20.0));
        float cellRand = hash21(cell + uWindowB.y * 13.7);
        float schedWave = sin(loopAngle(0.5, 1.0) + cellRand * TAU) * 0.5 + 0.5;
        float onMask = mix(1.0, step(0.32 * uWindowB.x, schedWave), uWindowB.x);
        float flicker = 1.0 - uWindowA.w * 0.15 * (0.5 + 0.5 * sin(loopAngle(2.2, 4.0) + cellRand * 19.0));
        float nightBoost = mix(1.0, 0.35 + autoNightFactor * 0.95, uWindowB.z);
        float power = uWindowA.y * onMask * flicker * nightBoost;
        color += uWindowColor * (windowMask * 0.72 + wGlow * 0.58 * uWindowA.z) * power;
      }
    }

    // Lanterns
    if (uLanternA.x > 0.5) {
      float lGlow = sampleMaskGlow(uMaskAtlas2, 1, uv, 12.0 + uLanternA.z * 36.0);
      if (lanternMask > 0.01 || lGlow > 0.01) {
        float lAng = loopAngle(max(0.5, uLanternA.w), 2.0);
        float lFlick = 0.85 + 0.15 * sin(lAng * 2.0 + uv.x * 20.0) + 0.1 * sin(lAng * 5.0 + uLanternB.y * 7.0) * uLanternB.x;
        color += uLanternColor * (lanternMask * 0.65 + lGlow * 0.72 * uLanternA.z) * uLanternA.y * lFlick;
      }
    }

    // Torches
    if (uTorchA.x > 0.5) {
      float tGlow = sampleMaskGlow(uMaskAtlas2, 2, uv, 10.0 + uTorchA.z * 34.0);
      if (torchMask > 0.01 || tGlow > 0.01) {
        float tAng = loopAngle(max(0.6, uTorchA.w), 3.0);
        float tFlick = 0.72 + 0.28 * sin(tAng * 3.0 + uv.x * 35.0) * cos(tAng * 2.0 + uv.y * 25.0 + uTorchB.y * 9.0);
        tFlick = mix(1.0, max(0.35, tFlick), 0.5 + uTorchB.x * 0.5);
        color += uTorchColor * (torchMask * 0.75 + tGlow * 0.78 * uTorchA.z) * uTorchA.y * tFlick;
      }
    }

    // Street lights (downward cone bias!)
    if (uStreetA.x > 0.5) {
      float sGlow = sampleMaskGlow(uMaskAtlas2, 3, uv + vec2(0.0, 0.015), 14.0 + uStreetA.z * 40.0);
      if (streetMask > 0.01 || sGlow > 0.01) {
        float sNight = mix(1.0, 0.25 + autoNightFactor * 1.05, uStreetB.z);
        float cellRand = hash21(floor(uv * 16.0) + uStreetB.y * 11.3);
        float buzz = 1.0 - uStreetA.w * 0.12 * step(0.85, fract(uLoopPhase * 6.0 + cellRand));
        color += uStreetColor * (streetMask * 0.55 + sGlow * 0.75 * uStreetA.z) * uStreetA.y * sNight * buzz;
      }
    }

    // Flickering lights (irregular neon/haunted drop-outs)
    if (uFlickerA.x > 0.5) {
      float flGlow = sampleMaskGlow(uMaskAtlas3, 3, uv, 12.0 + uFlickerA.z * 32.0);
      if (flickerMask > 0.01 || flGlow > 0.01) {
        float flAng = loopAngle(max(0.8, uFlickerA.w), 4.0);
        float pulse = sin(flAng * 3.0 + uFlickerB.y * 5.0) * sin(flAng * 7.0 + uv.x * 15.0);
        float drop = step(-0.2 + uFlickerB.x * 0.75, pulse * 0.5 + 0.5);
        float burst = mix(0.25, 1.15, drop);
        color += uFlickerColor * (flickerMask * 0.65 + flGlow * 0.7 * uFlickerA.z) * uFlickerA.y * burst;
      }
    }

    // Magical glow (breathing arcane luminescence)
    if (uMagicA.x > 0.5) {
      float mgGlow = sampleMaskGlow(uMaskAtlas3, 0, uv, 14.0 + uMagicA.z * 44.0);
      if (magicMask > 0.01 || mgGlow > 0.01) {
        float mAng = loopAngle(max(0.4, uMagicA.w), 1.5);
        float breathe = 0.68 + 0.35 * sin(mAng + uv.x * 6.0);
        float shimmer = 0.8 + 0.25 * fbm(uv * 18.0 + vec2(cos(mAng), sin(mAng))) * uMagicB.x;
        float dAtt = depthAttenuation(uMagicB.y, buildingMask);
        color += uMagicColor * (magicMask * 0.6 + mgGlow * 0.82 * uMagicA.z) * uMagicA.y * breathe * shimmer * dAtt;
      }
    }

    // ---- HABITAT LIGHT LAYER: plus-lighter additive glow + screen bloom ABOVE night multiply tint ----
    {
      // 1) Procedural 2x 3-layer point lights (elliptical floor pool + soft halo + bright bulb core)
      vec3 habGlow = texture2D(uHabitatGlowMap, uv).rgb;
      vec3 habBloom = texture2D(uHabitatBloomMap, uv).rgb * uHabitatLight.z;
      // 2) Optional Paired-Image Difference glow (lit - unlit pure light texture), auto-scaling with darkness
      float pairedGain = uHabitatLight.y * (0.35 + darkness * 0.95);
      vec3 pairedRgb = pairedGlowSample.rgb * pairedGain;

      // Additive (plus-lighter) direct illumination + soft screen bloom rolloff
      color = min(vec3(1.0), color + habGlow + pairedRgb);
      if (uHabitatLight.z > 0.01) {
        vec3 bloomTotal = habBloom + pairedRgb * (0.28 * uHabitatLight.z);
        // Screen blend (1 - (1 - a) * (1 - b)) gives silky luminous bloom without harsh clipping
        color = 1.0 - (1.0 - color) * (1.0 - clamp(bloomTotal, 0.0, 0.95));
      }
    }

    // ================== 5. ATMOSPHERE: CLOUDS, FOG, MIST & VOLUMETRIC LIGHT RAYS ==================
    // Passing overhead cloud shadows & highlights
    if (uClouds.x > 0.5) {
      float cn = scrollingFbm(uv * vec2(1.1, 1.5), vec2(1.0, 0.22), 3.6 / max(0.4, uCloudsB.x), uClouds.z);
      float cloudMask = smoothstep(0.75 - uClouds.y * 0.45, 0.92, cn);
      // Soft ground shadow
      color *= 1.0 - cloudMask * uClouds.w * 0.48;
      // Delicate airy cloud wisp near upper sky/top of map
      float highVis = smoothstep(0.45, 0.98, uv.y) * uClouds.y * 0.35;
      color = mix(color, mix(vec3(0.94, 0.96, 1.0), vec3(0.25, 0.3, 0.44), wNight * uDayNightA.y), cloudMask * highVis);
    }

    // Atmospheric Fog (both dedicated Fog effect + Day/Night fog slider)
    float totalFog = (uFogA.x > 0.5 ? uFogA.y : 0.0) + uDayNightB.z * 0.35;
    if (totalFog > 0.01) {
      float fSpeed = uFogA.x > 0.5 ? uFogA.z : 0.45;
      float fHeight = uFogA.x > 0.5 ? uFogA.w : 0.7;
      float fn1 = scrollingFbm(uv * vec2(1.0, 1.4), vec2(0.85, 0.1), 4.2, fSpeed);
      float fn2 = scrollingFbm(uv * vec2(1.6, 1.2) + vec2(3.4, 1.1), vec2(-0.4, 0.08), 7.5, fSpeed * 0.7);
      float vertical = smoothstep(1.0, 1.0 - fHeight, uv.y) * 0.55 + 0.45;
      float fogAmt = smoothstep(0.22, 0.85, fn1 * 0.65 + fn2 * 0.35) * totalFog * vertical * 0.62;
      float dAtt = uFogA.x > 0.5 ? depthAttenuation(uFogB.x, buildingMask) : 1.0;
      vec3 fogTint = mix(uFogColor, uFogColor * vec3(0.45, 0.55, 0.75), wNight * uDayNightA.y * 0.75);
      color = mix(color, fogTint, clamp(fogAmt * dAtt, 0.0, 0.78));
    }

    // Low-lying Valley & Shoreline Mist
    if (uMistA.x > 0.5) {
      float mn = scrollingFbm(uv * vec2(1.3, 1.8), vec2(0.7, 0.15), 6.0, uMistA.z);
      float lowBand = smoothstep(0.88, 0.12, uv.y);
      float mistAmt = smoothstep(0.28, 0.82, mn) * uMistA.y * (0.4 + lowBand * 0.6) * uMistA.w * 0.52;
      float dAtt = depthAttenuation(uMistB.x, buildingMask);
      color = mix(color, uMistColor, clamp(mistAmt * dAtt, 0.0, 0.65));
    }

    // Volumetric diagonal Light Rays
    if (uLightRaysA.x > 0.5) {
      float rayAngle = uLightRaysA.z;
      vec2 rAxis = vec2(cos(rayAngle), sin(rayAngle));
      float proj = dot(uv - vec2(0.5, 1.0), rAxis);
      float drift = loopAngle(uLightRaysB.x, 1.0);
      float beams = sin(proj * (16.0 - uLightRaysA.w * 8.0) + drift) * 0.5 + 0.5;
      beams *= sin(proj * 31.0 - drift * 2.0 + 1.4) * 0.4 + 0.6;
      beams = pow(clamp(beams, 0.0, 1.0), 2.2);
      float falloff = smoothstep(0.05, 0.95, uv.y);
      float dAtt = depthAttenuation(uLightRaysB.y, buildingMask);
      color += uLightRaysColor * beams * falloff * uLightRaysA.y * 0.52 * dAtt;
    }

    // ================== 6. GLOBAL COLOUR GRADING ==================
    if (uGradingA.x > 0.5) {
      // Exposure
      color *= pow(2.0, uGradingA.y);
      // Contrast
      color = (color - 0.5) * uGradingA.z + 0.5;
      // Saturation
      float gray = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(vec3(gray), color, uGradingA.w);
      // Temperature (-1 cool, +1 warm)
      float temp = uGradingB.x;
      color.r *= 1.0 + temp * 0.16;
      color.b *= 1.0 - temp * 0.16;
      // Vignette
      float vigDist = length((uv - 0.5) * vec2(1.18, 1.0));
      float vig = smoothstep(0.95, 0.28, vigDist);
      color *= mix(1.0, vig, uGradingB.y);
    }

    // Basic global Brightness & Contrast (always active)
    if (abs(uToneAdjust.x) > 0.001 || abs(uToneAdjust.y) > 0.001) {
      color = (color + uToneAdjust.x - 0.5) * (1.0 + uToneAdjust.y) + 0.5;
    }

    // Split screen divider line
    if (uCompareMode > 1.5 && abs(uv.x - uSplitX) < 0.0022) {
      color = vec3(0.89, 0.65, 0.18);
    }

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export const LOOP_CROSSFADE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform float uBlend;

  void main() {
    vec4 a = texture2D(uTexA, vUv);
    vec4 b = texture2D(uTexB, vUv);
    gl_FragColor = mix(a, b, clamp(uBlend, 0.0, 1.0));
  }
`;

export const ISO_OBJECT_VERTEX_SHADER = /* glsl */ `
  uniform vec2 uCenterNdc;
  uniform vec2 uHalfSizeHeightUnits;
  uniform float uMapAspect;
  uniform float uRotRad;
  uniform float uFlipX;
  uniform float uZDepth;

  varying vec2 vUv;
  varying vec2 vScreenUv;

  void main() {
    vUv = vec2(uFlipX > 0.5 ? 1.0 - uv.x : uv.x, uv.y);
    vec2 localPx = position.xy * uHalfSizeHeightUnits;
    float c = cos(uRotRad);
    float s = sin(uRotRad);
    vec2 rot = vec2(localPx.x * c - localPx.y * s, localPx.x * s + localPx.y * c);
    vec2 ndc = uCenterNdc + vec2(rot.x / max(0.1, uMapAspect), rot.y);
    vScreenUv = ndc * 0.5 + 0.5;
    gl_Position = vec4(ndc, uZDepth, 1.0);
  }
`;

export const ISO_OBJECT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uRemoveBg;
  uniform vec3 uBgKeyColor;
  uniform float uCompareMode;
  uniform float uSplitX;
  uniform vec4 uDayNightA;
  uniform vec2 uToneAdjust;

  varying vec2 vUv;
  varying vec2 vScreenUv;

  void main() {
    if (uCompareMode > 0.5 && uCompareMode < 1.5) discard;
    if (uCompareMode > 1.5 && vScreenUv.x < uSplitX) discard;

    vec4 tex = texture2D(uMap, vUv);
    float alpha = tex.a;

    // Optional solid-backdrop chroma removal for JPG / non-transparent isometric sprites
    if (uRemoveBg > 0.5) {
      float bgDist = length(tex.rgb - uBgKeyColor);
      alpha *= smoothstep(0.10, 0.24, bgDist);
    }

    alpha *= uOpacity;
    if (alpha < 0.015) discard;

    vec3 color = tex.rgb;

    // Match scene Day/Night ambient lighting so added objects sit naturally in the world
    if (uDayNightA.y > 0.01) {
      float tod = mod(uDayNightA.x, 24.0);
      float wMorning = exp(-pow((tod - 6.8) / 2.2, 2.0));
      float wDay = exp(-pow((tod - 13.0) / 3.8, 2.0));
      float wSunset = exp(-pow((tod - 18.6) / 1.9, 2.0));
      float nightDist = min(abs(tod - 24.0), min(abs(tod), abs(tod - 0.5)));
      float wNight = clamp(smoothstep(5.5, 1.8, nightDist) + smoothstep(19.5, 22.0, tod), 0.0, 1.0);
      float normSum = max(0.001, wMorning + wDay + wSunset + wNight);
      wMorning /= normSum; wDay /= normSum; wSunset /= normSum; wNight /= normSum;

      vec3 morningTint = vec3(1.04, 0.98, 0.92);
      vec3 dayTint = vec3(1.0, 1.0, 1.0);
      vec3 sunsetTint = mix(vec3(1.08, 0.90, 0.76), vec3(1.12, 0.86, 0.70), uDayNightA.w);
      float nDark = 1.0 - clamp(uDayNightA.z, 0.2, 0.92);
      vec3 nightTint = vec3(0.34, 0.46, 0.76) * (0.48 + nDark * 0.88);
      vec3 todTint = morningTint * wMorning + dayTint * wDay + sunsetTint * wSunset + nightTint * wNight;
      color = mix(color, color * todTint, uDayNightA.y);
    }

    if (abs(uToneAdjust.x) > 0.001 || abs(uToneAdjust.y) > 0.001) {
      color = (color + uToneAdjust.x - 0.5) * (1.0 + uToneAdjust.y) + 0.5;
    }

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), alpha);
  }
`;


