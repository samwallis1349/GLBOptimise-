/**
 * AssetBench Backroom — 3D Indoor Chamber & Living Orb Data Model (Three.js).
 *
 * Renders an enclosed atmospheric industrial studio backroom indoors:
 * - Architectural dark concrete walls, recessed dado light strips, industrial steel ceiling beams,
 *   glowing ceiling light panels, backroom control desk with live telemetry monitors, 4 corner
 *   server racks with reactive LED arrays, brushed-steel exit door, and a stepped obsidian pedestal.
 * - Hovering above the pedestal: the Living Orb Data Model — custom GLSL plasma data sphere with
 *   directional impact shockwaves, counter-rotating geodesic data lattice, 3 holographic gyroscope
 *   telemetry rings, and every AssetBench tool orbiting as an interactive 3D satellite node scaled
 *   by real live opens & runs.
 */

import * as THREE from 'three';

const CATEGORY_COLORS = {
  build: '#38BDF8',
  animation: '#A855F7',
  optimise: '#FFB020',
  inspect: '#F472B6',
};

const CAMERA_PRESETS = {
  pedestal: { theta: 0.44, phi: 1.28, radius: 6.55, targetY: 2.65 },
  closeup: { theta: 0.18, phi: 1.38, radius: 3.75, targetY: 2.85 },
  desk: { theta: -0.92, phi: 1.3, radius: 6.65, targetY: 2.55 },
  overhead: { theta: 0.65, phi: 0.84, radius: 6.95, targetY: 2.2 },
};

function makeWallTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Architectural studio concrete panels (lit enough to read clearly indoors)
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#1f2533');
  bg.addColorStop(0.35, '#191e2a');
  bg.addColorStop(0.75, '#151922');
  bg.addColorStop(1, '#10131b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural concrete texture
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 24 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.32)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp concrete panel seams
  ctx.strokeStyle = 'rgba(255,255,255,0.11)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Subtle riveted corner bolts
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let x = 12; x < 512; x += 128) {
    for (let y = 12; y < 512; y += 128) {
      ctx.fillRect(x, y, 3, 3);
      ctx.fillRect(x + 104, y, 3, 3);
    }
  }

  // Upper cornice cyan wall-wash glow & lower warm amber dado strip
  const topWash = ctx.createLinearGradient(0, 0, 0, 64);
  topWash.addColorStop(0, 'rgba(147,197,253,0.22)');
  topWash.addColorStop(1, 'rgba(147,197,253,0)');
  ctx.fillStyle = topWash;
  ctx.fillRect(0, 0, 512, 64);

  const g = ctx.createLinearGradient(0, 344, 0, 374);
  g.addColorStop(0, 'rgba(255,176,32,0)');
  g.addColorStop(0.5, 'rgba(255,176,32,0.26)');
  g.addColorStop(1, 'rgba(255,176,32,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 344, 512, 30);

  // Dark steel baseboard skirting
  ctx.fillStyle = '#0d1017';
  ctx.fillRect(0, 476, 512, 36);
  ctx.fillStyle = 'rgba(255,176,32,0.35)';
  ctx.fillRect(0, 475, 512, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Polished dark-slate industrial studio floor
  ctx.fillStyle = '#131722';
  ctx.fillRect(0, 0, 1024, 1024);

  // Crisp perspective floor tile grid
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1.8;
  for (let i = 0; i <= 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // Subtle floor micro-speckle
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const v = 22 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Concentric telemetry rings centered on pedestal
  const cx = 512;
  const cy = 512;
  [140, 225, 320, 420].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(255,176,32,0.42)' : 'rgba(56,189,248,0.28)';
    ctx.lineWidth = idx === 0 ? 3.5 : 2;
    ctx.stroke();
  });

  // 4 diagonal power/data conduits leading from corners to center pedestal
  const corners = [
    [90, 90],
    [934, 90],
    [90, 934],
    [934, 934],
  ];
  for (const [x, y] of corners) {
    const grad = ctx.createLinearGradient(x, y, cx, cy);
    grad.addColorStop(0, 'rgba(56,189,248,0.38)');
    grad.addColorStop(0.6, 'rgba(255,176,32,0.48)');
    grad.addColorStop(1, 'rgba(255,77,77,0.68)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(cx, cy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBackWallSignTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 220;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0C0E13';
  ctx.fillRect(0, 0, 1024, 220);

  ctx.strokeStyle = 'rgba(255,176,32,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 1004, 200);

  // Corner reticles
  ctx.fillStyle = '#FFB020';
  const corners = [
    [10, 10],
    [998, 10],
    [10, 194],
    [998, 194],
  ];
  for (const [x, y] of corners) ctx.fillRect(x, y, 16, 16);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 48px "Space Grotesk", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ASSET BENCH // BACKROOM', 512, 98);

  ctx.fillStyle = '#FFB020';
  ctx.font = '600 22px "JetBrains Mono", Consolas, monospace';
  ctx.fillText('ORB DATA MODEL · LIVE WEBSITE TELEMETRY CORE 01', 512, 154);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDoorTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#151820';
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#2B313E';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 496);

  // Recessed industrial panels
  ctx.fillStyle = '#101319';
  ctx.fillRect(34, 48, 188, 170);
  ctx.fillRect(34, 254, 188, 206);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 48, 188, 170);
  ctx.strokeRect(34, 254, 188, 206);

  // Glowing horizontal security bar & handle
  ctx.fillStyle = '#FFB020';
  ctx.fillRect(190, 266, 14, 46);
  ctx.fillStyle = 'rgba(255,176,32,0.55)';
  ctx.font = '700 16px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('STAFF · FRONT SITE', 128, 138);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,190,90,0.65)');
  g.addColorStop(0.55, 'rgba(255,95,45,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createServerLedCanvas() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const update = (time, energy, accentHex) => {
    ctx.fillStyle = '#080A0E';
    ctx.fillRect(0, 0, 128, 512);
    // Server blade slots
    for (let row = 0; row < 28; row++) {
      const y = 10 + row * 17.5;
      ctx.fillStyle = '#121620';
      ctx.fillRect(8, y, 112, 12);

      // Blinking status LEDs per blade
      for (let col = 0; col < 6; col++) {
        const phase = Math.sin(time * (2.2 + energy * 4.5) + row * 0.73 + col * 1.41);
        const lit = phase > 0.15 - energy * 0.45;
        if (lit) {
          ctx.fillStyle =
            col === 0
              ? accentHex || '#FFB020'
              : col % 3 === 0
                ? '#38BDF8'
                : col % 2 === 0
                  ? '#34D399'
                  : '#FFB020';
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
        }
        ctx.fillRect(14 + col * 16, y + 3, 10, 6);
      }
    }
    tex.needsUpdate = true;
  };
  update(0, 0.2, '#FFB020');
  return { tex, update };
}

function createDeskMonitorCanvas() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const history = new Array(48).fill(0.25);

  const update = (time, energy, totalOpens, totalRuns, accentHex) => {
    history.shift();
    history.push(Math.min(1, 0.16 + energy * 0.72 + Math.sin(time * 2.4) * 0.08 + Math.random() * 0.06));

    ctx.fillStyle = '#070A10';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = 'rgba(56,189,248,0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#FFB020';
    ctx.font = '700 18px Consolas, monospace';
    ctx.fillText('LIVE TELEMETRY // BACKROOM DESK', 18, 30);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 14px Consolas, monospace';
    ctx.fillText(`OPENS ${totalOpens.toLocaleString('en-GB')}   RUNS ${totalRuns.toLocaleString('en-GB')}`, 18, 56);

    // Live waveform trace
    ctx.strokeStyle = accentHex || '#38BDF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    history.forEach((val, idx) => {
      const x = 18 + (idx / (history.length - 1)) * 476;
      const y = 224 - val * 140;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Filled area under curve
    ctx.lineTo(494, 226);
    ctx.lineTo(18, 226);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,176,32,0.12)';
    ctx.fill();

    tex.needsUpdate = true;
  };
  update(0, 0.25, 0, 0, '#FFB020');
  return { tex, update };
}

const ORB_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uShock;
  uniform vec3 uShockDir;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisp;
  varying float vWave;

  // Compact organic 3D trig-noise field
  float field(vec3 p, float t) {
    float n = sin(p.x * 3.1 + t * 1.35) * cos(p.y * 2.9 - t * 1.1) * sin(p.z * 3.3 + t * 0.9);
    n += 0.52 * sin(p.x * 6.4 - t * 2.1 + p.y * 4.7) * cos(p.z * 5.8 + t * 1.7);
    n += 0.24 * cos(p.x * 11.2 + p.z * 9.6 - t * 2.8);
    return n;
  }

  void main() {
    vec3 dir = normalize(position);
    float f = field(dir * 1.15, uTime * (0.9 + uEnergy * 0.95));

    // Directional shockwave rippling from impact point around the sphere
    float ang = acos(clamp(dot(dir, normalize(uShockDir)), -1.0, 1.0));
    float front = (1.0 - uShock) * 3.14159;
    float wave = exp(-pow((ang - front) * 4.5, 2.0)) * uShock;

    float disp = f * (0.045 + uEnergy * 0.085) + wave * 0.14;
    vec3 displaced = position + normal * disp;

    vDisp = f;
    vWave = wave;
    vLocalPos = dir;
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ORB_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uShock;
  uniform vec3 uAccentColor;
  uniform vec3 uShockColor;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying float vDisp;
  varying float vWave;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.35);

    // Latitude / longitude holographic data bands
    float lat = smoothstep(0.94, 0.995, abs(sin(vLocalPos.y * 22.0 - uTime * 1.4)));
    float lon = smoothstep(0.96, 0.998, abs(sin(atan(vLocalPos.z, vLocalPos.x) * 14.0 + uTime * 0.6)));
    float grid = max(lat, lon) * (0.35 + uEnergy * 0.45);

    // Core obsidian -> molten amber -> forge crimson veins (tamed so it stays rich & never clips to flat white)
    vec3 deepCore = vec3(0.05, 0.06, 0.11);
    vec3 goldVein = vec3(0.95, 0.60, 0.10);
    vec3 forgeRed = vec3(0.86, 0.18, 0.14);
    vec3 rimCyan = vec3(0.18, 0.68, 0.94);

    float vein = smoothstep(-0.35, 0.85, vDisp);
    vec3 col = mix(deepCore, mix(forgeRed, goldVein, vein), 0.30 + vein * 0.50);

    // Blend gently toward the latest website event accent colour
    col = mix(col, uAccentColor * 0.85, 0.18 + uEnergy * 0.18);

    // Glowing data lattice lines & crisp Fresnel halo
    col += mix(goldVein, rimCyan, 0.55) * grid * 0.48;
    col += mix(uAccentColor, rimCyan, 0.45) * fresnel * (0.85 + uEnergy * 0.45);

    // Directional impact shockwave flash
    col += uShockColor * vWave * 1.15;

    // Soft shoulder compression to keep plasma veins crisp at peak traffic
    col = col / (vec3(1.0) + col * 0.45);

    gl_FragColor = vec4(col, 0.97);
  }
`;

/**
 * Mounts the 3D Indoor Backroom & Orb Data Model inside `hostEl`.
 */
export function createBackroomOrbScene(hostEl, { tools = [], onSelectTool, onHoverTool, onOrbClick } = {}) {
  const width = hostEl.clientWidth || 1200;
  const height = hostEl.clientHeight || 680;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch (err) {
    throw new Error(`WebGL unavailable: ${err?.message || err}`);
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  hostEl.innerHTML = '';
  hostEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0B0E15');
  scene.fog = new THREE.FogExp2('#0B0E15', 0.017);

  const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 60);

  // Camera spherical orbit state (strictly clamped inside the 16x16x7.4 room)
  const camState = { ...CAMERA_PRESETS.pedestal };
  const camTarget = { ...CAMERA_PRESETS.pedestal };
  let autoOrbit = true;
  let dragging = false;
  let pointerMoved = false;
  let lastX = 0;
  let lastY = 0;

  // =========================================================================
  // 1. INDOORS BACKROOM ARCHITECTURE
  // =========================================================================
  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  const wallTex = makeWallTexture();
  const floorTex = makeFloorTexture();
  const signTex = makeBackWallSignTexture();
  const doorTex = makeDoorTexture();
  const glowTex = makeGlowSpriteTexture();
  const serverLeds = createServerLedCanvas();
  const deskMonitor = createDeskMonitorCanvas();

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.86,
    metalness: 0.16,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.36,
    metalness: 0.42,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#0A0C11',
    roughness: 0.9,
    metalness: 0.15,
  });
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#171B24',
    roughness: 0.55,
    metalness: 0.65,
  });

  // Floor & Ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  roomGroup.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 7.4;
  roomGroup.add(ceiling);

  // 4 Enclosed Room Walls (back, front, left, right)
  const wallDefs = [
    { pos: [0, 3.7, -8], rotY: 0 },
    { pos: [0, 3.7, 8], rotY: Math.PI },
    { pos: [-8, 3.7, 0], rotY: Math.PI / 2 },
    { pos: [8, 3.7, 0], rotY: -Math.PI / 2 },
  ];
  for (const w of wallDefs) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 7.4), wallMat);
    mesh.position.set(...w.pos);
    mesh.rotation.y = w.rotY;
    mesh.receiveShadow = true;
    roomGroup.add(mesh);
  }

  // Structural wall pilasters & ceiling steel I-beams (gives strong indoor depth)
  for (let x = -6; x <= 6; x += 4) {
    const beamZ = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 16), beamMat);
    beamZ.position.set(x, 7.22, 0);
    roomGroup.add(beamZ);

    const beamX = new THREE.Mesh(new THREE.BoxGeometry(16, 0.36, 0.28), beamMat);
    beamX.position.set(0, 7.22, x);
    roomGroup.add(beamX);

    // Wall ribs on north & south walls
    const ribN = new THREE.Mesh(new THREE.BoxGeometry(0.26, 7.4, 0.24), beamMat);
    ribN.position.set(x, 3.7, -7.88);
    roomGroup.add(ribN);
    const ribS = new THREE.Mesh(new THREE.BoxGeometry(0.26, 7.4, 0.24), beamMat);
    ribS.position.set(x, 3.7, 7.88);
    roomGroup.add(ribS);
  }

  // Glowing ceiling studio light troughs
  const ceilingLightMat = new THREE.MeshBasicMaterial({ color: '#DDE8FF' });
  const ceilingLightPositions = [
    [-3.6, 7.36, -3.6],
    [3.6, 7.36, -3.6],
    [-3.6, 7.36, 3.6],
    [3.6, 7.36, 3.6],
  ];
  for (const pos of ceilingLightPositions) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.55), ceilingLightMat);
    panel.position.set(...pos);
    roomGroup.add(panel);
  }

  // North back wall illuminated signboard ("ASSET BENCH // BACKROOM")
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.2),
    new THREE.MeshBasicMaterial({ map: signTex }),
  );
  signMesh.position.set(0, 5.15, -7.86);
  roomGroup.add(signMesh);

  // Backroom Exit Door on the back-left wall
  const doorGroup = new THREE.Group();
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 3.35, 0.18), beamMat);
  doorFrame.position.set(0, 1.675, 0);
  const doorLeaf = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 3.15),
    new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.5, metalness: 0.55 }),
  );
  doorLeaf.position.set(0, 1.62, 0.1);
  const exitBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.12, 0.08),
    new THREE.MeshBasicMaterial({ color: '#FFB020' }),
  );
  exitBar.position.set(0, 3.52, 0.08);
  doorGroup.add(doorFrame, doorLeaf, exitBar);
  doorGroup.position.set(-5.2, 0, -7.85);
  roomGroup.add(doorGroup);

  // 4 Corner Indoor Telemetry Server Racks (comets also launch from these racks!)
  const rackMat = new THREE.MeshStandardMaterial({ color: '#141821', roughness: 0.45, metalness: 0.72 });
  const rackLedMat = new THREE.MeshBasicMaterial({ map: serverLeds.tex });
  const rackAnchorPoints = [];
  const rackSpecs = [
    { pos: [-6.5, 0, -6.5], rotY: Math.PI / 4 },
    { pos: [6.5, 0, -6.5], rotY: -Math.PI / 4 },
    { pos: [-6.5, 0, 6.5], rotY: (3 * Math.PI) / 4 },
    { pos: [6.5, 0, 6.5], rotY: (-3 * Math.PI) / 4 },
  ];
  for (const r of rackSpecs) {
    const rack = new THREE.Group();
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.25, 4.4, 0.95), rackMat);
    cabinet.position.y = 2.2;
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    const ledFace = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 3.85), rackLedMat);
    ledFace.position.set(0, 2.2, 0.485);
    const capGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.08, 0.98),
      new THREE.MeshBasicMaterial({ color: '#FFB020' }),
    );
    capGlow.position.y = 4.44;
    rack.add(cabinet, ledFace, capGlow);
    rack.position.set(...r.pos);
    rack.rotation.y = r.rotY;
    roomGroup.add(rack);
    rackAnchorPoints.push(new THREE.Vector3(r.pos[0] * 0.85, 2.6, r.pos[2] * 0.85));
  }

  // Backroom Industrial Control Desk (on the east wall) with live telemetry monitors
  const deskGroup = new THREE.Group();
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 1.15), beamMat);
  deskTop.position.set(0, 1.05, 0);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 1.0), rackMat);
  legL.position.set(-1.5, 0.525, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 1.0), rackMat);
  legR.position.set(1.5, 0.525, 0);
  const monMat = new THREE.MeshBasicMaterial({ map: deskMonitor.tex });
  const mon1 = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.72, 0.06), rackMat);
  mon1.position.set(-0.78, 1.56, -0.18);
  mon1.rotation.y = 0.16;
  const mon1Screen = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.62), monMat);
  mon1Screen.position.set(0, 0, 0.035);
  mon1.add(mon1Screen);

  const mon2 = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.72, 0.06), rackMat);
  mon2.position.set(0.78, 1.56, -0.18);
  mon2.rotation.y = -0.16;
  const mon2Screen = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.62), monMat);
  mon2Screen.position.set(0, 0, 0.035);
  mon2.add(mon2Screen);

  deskGroup.add(deskTop, legL, legR, mon1, mon2);
  deskGroup.position.set(6.75, 0, 0.2);
  deskGroup.rotation.y = -Math.PI / 2;
  roomGroup.add(deskGroup);

  // =========================================================================
  // 2. CENTRAL OBSIDIAN PEDESTAL & CONTAINMENT RING
  // =========================================================================
  const pedestalGroup = new THREE.Group();
  const pedMat = new THREE.MeshStandardMaterial({ color: '#11141B', roughness: 0.34, metalness: 0.78 });
  const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.45, 0.22, 48), pedMat);
  baseDisc.position.y = 0.11;
  baseDisc.receiveShadow = true;
  const midDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.38, 48), pedMat);
  midDisc.position.y = 0.41;
  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.38, 0.24, 48), pedMat);
  topCap.position.y = 0.72;

  const pedRingMat = new THREE.MeshBasicMaterial({ color: '#FFB020' });
  const pedRing = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.035, 16, 64), pedRingMat);
  pedRing.rotation.x = Math.PI / 2;
  pedRing.position.y = 0.85;

  const floorRingMat = new THREE.MeshBasicMaterial({
    color: '#38BDF8',
    transparent: true,
    opacity: 0.45,
  });
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(2.58, 0.025, 12, 72), floorRingMat);
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.y = 0.025;

  // Overhead ceiling containment emitter directly above Orb
  const ceilingRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.04, 16, 64), pedRingMat);
  ceilingRing.rotation.x = Math.PI / 2;
  ceilingRing.position.y = 7.12;

  // Subtle translucent volumetric containment beam connecting ceiling & pedestal
  const beamCone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.38, 1.15, 6.25, 36, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#FFB020',
      transparent: true,
      opacity: 0.045,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  beamCone.position.y = 3.98;

  pedestalGroup.add(baseDisc, midDisc, topCap, pedRing, floorRing, ceilingRing, beamCone);
  scene.add(pedestalGroup);

  // =========================================================================
  // 3. ROOM LIGHTING
  // =========================================================================
  const ambientLight = new THREE.AmbientLight('#A8BDD8', 1.15);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight('#DCE9FF', '#281F16', 1.1);
  scene.add(hemiLight);

  const ceilingSpot = new THREE.SpotLight('#FFF4DF', 38, 22, Math.PI / 2.6, 0.65, 1.15);
  ceilingSpot.position.set(0, 7.1, 0);
  ceilingSpot.target.position.set(0, 1.8, 0);
  ceilingSpot.castShadow = true;
  scene.add(ceilingSpot, ceilingSpot.target);

  // Reactive core point light (tints the indoor room walls & floor with every website event!)
  const orbPointLight = new THREE.PointLight('#FFB020', 11, 18, 1.3);
  orbPointLight.position.set(0, 2.85, 0);
  scene.add(orbPointLight);

  const rimCyanLight = new THREE.PointLight('#60A5FA', 8.5, 18, 1.35);
  rimCyanLight.position.set(-5.2, 5.2, -4.8);
  scene.add(rimCyanLight);

  const deskWarmLight = new THREE.PointLight('#FFB020', 7.5, 14, 1.4);
  deskWarmLight.position.set(5.4, 3.2, 0.2);
  scene.add(deskWarmLight);

  // =========================================================================
  // 4. THE LIVING ORB DATA MODEL
  // =========================================================================
  const orbCenter = new THREE.Vector3(0, 2.85, 0);
  const orbGroup = new THREE.Group();
  orbGroup.position.copy(orbCenter);
  scene.add(orbGroup);

  const accentColor = new THREE.Color('#FFB020');
  const targetAccentColor = new THREE.Color('#FFB020');
  const shockColor = new THREE.Color('#FF4D4D');
  const shockDir = new THREE.Vector3(0.4, 0.7, 0.5).normalize();

  const orbUniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0.22 },
    uShock: { value: 0 },
    uShockDir: { value: shockDir },
    uAccentColor: { value: accentColor },
    uShockColor: { value: shockColor },
  };

  const orbCore = new THREE.Mesh(
    new THREE.SphereGeometry(1.06, 72, 72),
    new THREE.ShaderMaterial({
      uniforms: orbUniforms,
      vertexShader: ORB_VERTEX_SHADER,
      fragmentShader: ORB_FRAGMENT_SHADER,
      transparent: true,
    }),
  );
  orbCore.name = 'orb-core';
  orbGroup.add(orbCore);

  // Outer geodesic wireframe data lattice
  const latticeMat = new THREE.MeshBasicMaterial({
    color: '#FFB020',
    wireframe: true,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const orbLattice = new THREE.Mesh(new THREE.IcosahedronGeometry(1.27, 2), latticeMat);
  orbGroup.add(orbLattice);

  // Soft additive halo sprite behind the Orb
  const haloSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: '#FFB020',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  haloSprite.scale.set(4.5, 4.5, 1);
  orbGroup.add(haloSprite);

  // 3 Counter-rotating Holographic Gyroscope Data Rings
  const rings = [
    { radius: 1.56, tube: 0.014, color: '#FF4D4D', tiltX: 0.65, tiltZ: 0.25, speedY: 0.36, speedX: 0.14 },
    { radius: 1.84, tube: 0.012, color: '#FFB020', tiltX: -0.48, tiltZ: 0.52, speedY: -0.25, speedX: -0.08 },
    { radius: 2.12, tube: 0.01, color: '#38BDF8', tiltX: 1.12, tiltZ: -0.35, speedY: 0.18, speedX: 0.06 },
  ].map((spec) => {
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(spec.radius, spec.tube, 12, 96), mat);
    mesh.rotation.x = spec.tiltX;
    mesh.rotation.z = spec.tiltZ;
    orbGroup.add(mesh);
    return { mesh, spec };
  });

  // =========================================================================
  // 5. ORBITING TOOL CONSTELLATION NODES (ONE NODE PER ASSETBENCH TOOL)
  // =========================================================================
  const constellationGroup = new THREE.Group();
  orbGroup.add(constellationGroup);

  const activeTools = tools.filter((t) => t.status !== 'paused');
  const nodeGeo = new THREE.IcosahedronGeometry(0.052, 1);
  const ringGeo = new THREE.RingGeometry(0.072, 0.095, 24);
  const toolNodes = [];
  const toolNodeMap = new Map();
  const pickTargets = [orbCore];

  const categories = ['build', 'animation', 'optimise', 'inspect'];
  activeTools.forEach((tool, idx) => {
    const catIdx = Math.max(0, categories.indexOf(tool.category));
    const colorHex = CATEGORY_COLORS[tool.category] || '#FFB020';
    const orbitRadius = 1.72 + catIdx * 0.32 + (idx % 3) * 0.14;
    const baseAngle = (idx / Math.max(1, activeTools.length)) * Math.PI * 2;
    const inclination = ((catIdx - 1.5) * 0.38) + ((idx % 5) - 2) * 0.09;
    const speed = (0.12 + (3 - catIdx) * 0.035) * (catIdx % 2 === 0 ? 1 : -1);

    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.5,
    });
    const mesh = new THREE.Mesh(nodeGeo, mat);
    mesh.userData = { toolId: tool.id };

    const haloMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(ringGeo, haloMat);
    mesh.add(halo);

    // Subtle tether filament to Orb core
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
    const lineMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const filament = new THREE.Line(lineGeo, lineMat);
    constellationGroup.add(mesh, filament);

    const entry = {
      tool,
      mesh,
      halo,
      filament,
      orbitRadius,
      angle: baseAngle,
      inclination,
      speed,
      colorHex,
      opens: 0,
      runs: 0,
      weightScale: 1,
      pulseBoost: 0,
    };
    toolNodes.push(entry);
    toolNodeMap.set(tool.id, entry);
    pickTargets.push(mesh);
  });

  // =========================================================================
  // 6. FLOATING INDOOR DUST MOTES
  // =========================================================================
  const dustCount = 340;
  const dustPos = new Float32Array(dustCount * 3);
  const dustPhase = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 14.2;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 6.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 14.2;
    dustPhase[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: '#FDE68A',
      size: 0.055,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  scene.add(dustPoints);

  // =========================================================================
  // 7. LIVE EVENT COMETS & EXPANDING SHOCKWAVE RINGS
  // =========================================================================
  const comets = [];
  const shockRings = [];
  const cometGeo = new THREE.SphereGeometry(0.068, 12, 12);
  const shockRingGeo = new THREE.TorusGeometry(1.15, 0.022, 12, 64);

  let energy = 0.24;
  let totalOpens = 0;
  let totalRuns = 0;
  let selectedToolId = null;
  let hoveredToolId = null;
  let lastAccentHex = '#FFB020';

  function spawnShockRing(colorHex, intensity = 0.8) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(shockRingGeo, mat);
    mesh.position.copy(orbCenter);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    scene.add(mesh);
    shockRings.push({ mesh, mat, age: 0, maxAge: 1.15, maxScale: 2.2 + intensity * 1.1 });
  }

  function triggerEvent(event = {}) {
    const colorHex = event.color || '#FFB020';
    const intensity = Math.max(0.2, Math.min(1.5, Number(event.intensity) || 0.65));
    lastAccentHex = colorHex;
    targetAccentColor.set(colorHex);
    energy = Math.min(1.0, energy + intensity * 0.28);

    // Choose launch origin: matching orbiting Tool Node, or one of the 4 indoor server racks
    const node = event.toolId ? toolNodeMap.get(event.toolId) : null;
    const start = new THREE.Vector3();
    if (node) {
      node.mesh.getWorldPosition(start);
      node.pulseBoost = 1.0;
    } else {
      const rack = rackAnchorPoints[Math.floor(Math.random() * rackAnchorPoints.length)];
      start.copy(rack);
    }

    // Arc control point arching gracefully across the indoor chamber
    const mid = start.clone().lerp(orbCenter, 0.5);
    mid.y += 0.9 + Math.random() * 0.7;

    const curve = new THREE.QuadraticBezierCurve3(start, mid, orbCenter.clone());
    const trailPts = curve.getPoints(28);
    const trailGeo = new THREE.BufferGeometry().setFromPoints(trailPts);
    const trailMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const trail = new THREE.Line(trailGeo, trailMat);

    const headMat = new THREE.MeshBasicMaterial({ color: colorHex });
    const head = new THREE.Mesh(cometGeo, headMat);
    head.position.copy(start);

    scene.add(trail, head);
    comets.push({
      curve,
      trail,
      trailGeo,
      trailMat,
      head,
      headMat,
      progress: 0,
      speed: 1.45 + intensity * 0.65,
      colorHex,
      intensity,
      impacted: false,
      startDir: start.clone().sub(orbCenter).normalize(),
    });
  }

  function setUsageData({ opens = {}, runs = {} } = {}) {
    let oSum = 0;
    let rSum = 0;
    let maxWeight = 1;

    for (const node of toolNodes) {
      node.opens = Number(opens[node.tool.id]) || 0;
      node.runs = Number(runs[node.tool.id]) || 0;
      oSum += node.opens;
      rSum += node.runs;
      const w = node.opens + node.runs * 3;
      if (w > maxWeight) maxWeight = w;
    }

    totalOpens = oSum;
    totalRuns = rSum;

    for (const node of toolNodes) {
      const w = node.opens + node.runs * 3;
      const norm = Math.log10(w + 1) / Math.log10(maxWeight + 1);
      node.weightScale = 0.78 + norm * 1.15;
    }
  }

  function setCameraPreset(presetId) {
    const p = CAMERA_PRESETS[presetId];
    if (!p) return;
    Object.assign(camTarget, p);
  }

  function setAutoOrbit(enabled) {
    autoOrbit = Boolean(enabled);
  }

  function selectTool(toolId) {
    selectedToolId = toolId || null;
    const node = toolId ? toolNodeMap.get(toolId) : null;
    if (node) {
      node.pulseBoost = 1.0;
      triggerEvent({
        type: 'tool_open',
        toolId: node.tool.id,
        color: node.colorHex,
        intensity: 0.75,
      });
    }
  }

  // =========================================================================
  // 8. POINTER ORBIT, ZOOM & 3D RAYCAST INTERACTION
  // =========================================================================
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(-9, -9);

  function updatePointer(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function onPointerDown(e) {
    dragging = true;
    pointerMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.domElement.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    updatePointer(e);
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) pointerMoved = true;
      lastX = e.clientX;
      lastY = e.clientY;
      camTarget.theta -= dx * 0.0065;
      camTarget.phi = Math.max(0.62, Math.min(1.52, camTarget.phi - dy * 0.0055));
      return;
    }

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    const hitTool = hits.find((h) => h.object.userData?.toolId)?.object.userData.toolId || null;
    if (hitTool !== hoveredToolId) {
      hoveredToolId = hitTool;
      renderer.domElement.style.cursor = hitTool || hits[0]?.object === orbCore ? 'pointer' : 'grab';
      const node = hitTool ? toolNodeMap.get(hitTool) : null;
      onHoverTool?.(
        node
          ? {
              tool: node.tool,
              opens: node.opens,
              runs: node.runs,
              colorHex: node.colorHex,
              x: e.clientX,
              y: e.clientY,
            }
          : null,
      );
    } else if (hitTool && onHoverTool) {
      const node = toolNodeMap.get(hitTool);
      if (node) {
        onHoverTool({
          tool: node.tool,
          opens: node.opens,
          runs: node.runs,
          colorHex: node.colorHex,
          x: e.clientX,
          y: e.clientY,
        });
      }
    }
  }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false;
    renderer.domElement.releasePointerCapture?.(e.pointerId);
    if (pointerMoved) return;

    updatePointer(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    if (!hits.length) return;
    const hit = hits[0].object;
    if (hit.userData?.toolId) {
      const id = hit.userData.toolId;
      selectTool(id);
      const node = toolNodeMap.get(id);
      onSelectTool?.(node ? { tool: node.tool, opens: node.opens, runs: node.runs, colorHex: node.colorHex } : null);
    } else if (hit === orbCore) {
      triggerEvent({ color: '#FFB020', intensity: 1.0 });
      onOrbClick?.();
    }
  }

  function onWheel(e) {
    e.preventDefault();
    camTarget.radius = Math.max(3.15, Math.min(7.45, camTarget.radius + e.deltaY * 0.0038));
  }

  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  function onResize() {
    const w = hostEl.clientWidth || 1200;
    const h = hostEl.clientHeight || 680;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  const resizeObs = new ResizeObserver(onResize);
  resizeObs.observe(hostEl);

  // =========================================================================
  // 9. ANIMATION LOOP
  // =========================================================================
  let rafId = 0;
  let destroyed = false;
  let lastTime = performance.now();
  let elapsed = 0;
  let ledClock = 0;
  let monitorClock = 0;

  function tick(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(tick);

    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += dt;

    // Energy smoothly decays toward an alive baseline
    energy = Math.max(0.18, energy - dt * 0.14);
    orbUniforms.uTime.value = elapsed;
    orbUniforms.uEnergy.value = energy;
    orbUniforms.uShock.value = Math.max(0, orbUniforms.uShock.value - dt * 1.15);
    accentColor.lerp(targetAccentColor, dt * 2.8);

    // Gentle hover breathing of the Orb above the pedestal
    orbGroup.position.y = 2.85 + Math.sin(elapsed * 1.35) * 0.085;
    orbCore.rotation.y += dt * (0.22 + energy * 0.55);
    orbLattice.rotation.y -= dt * (0.16 + energy * 0.42);
    orbLattice.rotation.x += dt * 0.08;
    const latticeScale = 1 + energy * 0.065 + orbUniforms.uShock.value * 0.09;
    orbLattice.scale.setScalar(latticeScale);
    latticeMat.color.copy(accentColor);
    latticeMat.opacity = 0.18 + energy * 0.28;

    // Halo, pedestal ring & room core point light respond dynamically
    haloSprite.material.color.copy(accentColor);
    haloSprite.material.opacity = 0.32 + energy * 0.36;
    const haloSize = 4.2 + energy * 1.45;
    haloSprite.scale.set(haloSize, haloSize, 1);

    pedRingMat.color.copy(accentColor);
    orbPointLight.color.copy(accentColor);
    orbPointLight.intensity = 6.8 + energy * 9.5 + orbUniforms.uShock.value * 6;
    floorRingMat.opacity = 0.34 + energy * 0.48;

    // Counter-rotating telemetry gyroscope rings
    for (const r of rings) {
      r.mesh.rotation.y += dt * r.spec.speedY * (1 + energy * 2.1);
      r.mesh.rotation.x += dt * r.spec.speedX * (1 + energy * 1.4);
    }

    // Orbiting Tool Constellation Nodes
    const posArr = new Float32Array(6);
    for (const node of toolNodes) {
      node.angle += dt * node.speed * (1 + energy * 1.35);
      node.pulseBoost = Math.max(0, node.pulseBoost - dt * 1.4);

      const x = Math.cos(node.angle) * node.orbitRadius;
      const z = Math.sin(node.angle) * node.orbitRadius;
      const y = Math.sin(node.angle * 1.3 + node.inclination * 4) * node.orbitRadius * Math.sin(node.inclination);

      node.mesh.position.set(x, y, z);
      node.mesh.rotation.y += dt * 1.2;
      node.halo.lookAt(camera.position);

      const isSelected = node.tool.id === selectedToolId;
      const isHovered = node.tool.id === hoveredToolId;
      const s = node.weightScale * (isSelected ? 1.55 : isHovered ? 1.35 : 1.0) * (1 + node.pulseBoost * 0.55);
      node.mesh.scale.setScalar(s);
      node.mesh.material.emissiveIntensity = 0.75 + node.pulseBoost * 2.2 + (isSelected || isHovered ? 1.1 : 0);
      node.halo.material.opacity = isSelected ? 0.85 : isHovered ? 0.65 : 0.25 + node.pulseBoost * 0.55;

      // Update tether line from Orb core (0,0,0) to node position
      posArr[0] = 0;
      posArr[1] = 0;
      posArr[2] = 0;
      posArr[3] = x;
      posArr[4] = y;
      posArr[5] = z;
      node.filament.geometry.setAttribute('position', new THREE.BufferAttribute(posArr.slice(), 3));
      node.filament.material.opacity = isSelected || node.pulseBoost > 0.1 ? 0.55 : 0.11;
    }

    // Animate indoor dust motes gently rising
    const dAttr = dustGeo.getAttribute('position');
    for (let i = 0; i < dustCount; i++) {
      let y = dAttr.getY(i) + dt * (0.06 + energy * 0.12);
      if (y > 6.9) y = 0.45;
      dAttr.setY(i, y);
      dAttr.setX(i, dAttr.getX(i) + Math.sin(elapsed * 0.5 + dustPhase[i]) * dt * 0.04);
    }
    dAttr.needsUpdate = true;

    // Animate live event comets flying into the Orb core
    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      c.progress += dt * c.speed;
      if (c.progress < 1) {
        c.head.position.copy(c.curve.getPoint(c.progress));
        c.trailMat.opacity = Math.max(0, 0.78 * (1 - c.progress * 0.6));
      } else {
        if (!c.impacted) {
          c.impacted = true;
          shockDir.copy(c.startDir);
          shockColor.set(c.colorHex);
          orbUniforms.uShock.value = Math.min(1.0, 0.72 + c.intensity * 0.28);
          spawnShockRing(c.colorHex, c.intensity);
        }
        c.head.visible = false;
        c.trailMat.opacity -= dt * 2.2;
        if (c.trailMat.opacity <= 0.01) {
          scene.remove(c.trail, c.head);
          c.trailGeo.dispose();
          c.trailMat.dispose();
          c.headMat.dispose();
          comets.splice(i, 1);
        }
      }
    }

    // Animate expanding 3D shockwave rings around the Orb
    for (let i = shockRings.length - 1; i >= 0; i--) {
      const sr = shockRings[i];
      sr.age += dt;
      const p = sr.age / sr.maxAge;
      if (p >= 1) {
        scene.remove(sr.mesh);
        sr.mat.dispose();
        shockRings.splice(i, 1);
      } else {
        const ease = 1 - Math.pow(1 - p, 3);
        sr.mesh.scale.setScalar(1 + ease * (sr.maxScale - 1));
        sr.mat.opacity = (1 - p) * 0.78;
      }
    }

    // Update indoor server rack LED arrays & control desk telemetry monitors
    ledClock += dt;
    if (ledClock > 0.12) {
      ledClock = 0;
      serverLeds.update(elapsed, energy, lastAccentHex);
    }
    monitorClock += dt;
    if (monitorClock > 0.25) {
      monitorClock = 0;
      deskMonitor.update(elapsed, energy, totalOpens, totalRuns, lastAccentHex);
    }

    // Smooth camera orbit inside the room
    if (autoOrbit && !dragging) {
      camTarget.theta += dt * (0.09 + energy * 0.06);
    }
    camState.theta += (camTarget.theta - camState.theta) * Math.min(1, dt * 6);
    camState.phi += (camTarget.phi - camState.phi) * Math.min(1, dt * 6);
    camState.radius += (camTarget.radius - camState.radius) * Math.min(1, dt * 6);
    camState.targetY += (camTarget.targetY - camState.targetY) * Math.min(1, dt * 6);

    const sinPhi = Math.sin(camState.phi);
    const camX = Math.max(-7.1, Math.min(7.1, camState.radius * sinPhi * Math.sin(camState.theta)));
    const camY = Math.max(0.95, Math.min(6.7, camState.targetY + camState.radius * Math.cos(camState.phi)));
    const camZ = Math.max(-7.1, Math.min(7.1, camState.radius * sinPhi * Math.cos(camState.theta)));
    camera.position.set(camX, camY, camZ);
    camera.lookAt(0, camState.targetY, 0);

    renderer.render(scene, camera);
  }

  rafId = requestAnimationFrame(tick);

  return {
    triggerEvent,
    setUsageData,
    setCameraPreset,
    setAutoOrbit,
    selectTool,
    getEnergy: () => energy,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      for (const c of comets) {
        c.trailGeo.dispose();
        c.trailMat.dispose();
        c.headMat.dispose();
      }
      for (const sr of shockRings) sr.mat.dispose();
      wallTex.dispose();
      floorTex.dispose();
      signTex.dispose();
      doorTex.dispose();
      glowTex.dispose();
      serverLeds.tex.dispose();
      deskMonitor.tex.dispose();
      nodeGeo.dispose();
      ringGeo.dispose();
      cometGeo.dispose();
      shockRingGeo.dispose();
      dustGeo.dispose();
      renderer.dispose();
    },
  };
}
