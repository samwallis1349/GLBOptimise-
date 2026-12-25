import * as THREE from 'three';

/**
 * Procedural floor & surface decals for GLB Builder, Merger & Animator.
 * Each decal is generated on an offscreen 512x512 canvas with alpha transparency,
 * turned into a real 3D mesh asset (with embedded CanvasTexture + PBR roughness/metalness)
 * so it can be moved, rotated, scaled, duplicated, and exported cleanly to GLB/glTF/FBX/OBJ.
 */

const TEX_SIZE = 512;
const THUMB_SIZE = 160;
const posterCache = new Map();

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawCracked(ctx, S, rand) {
  const cx = S / 2;
  const cy = S / 2;
  // Soft dust halo
  const g = ctx.createRadialGradient(cx, cy, S * 0.04, cx, cy, S * 0.44);
  g.addColorStop(0, 'rgba(26, 22, 18, 0.58)');
  g.addColorStop(0.55, 'rgba(38, 34, 30, 0.24)');
  g.addColorStop(1, 'rgba(38, 34, 30, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Radial fracture branches
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const rays = 9;
  for (let i = 0; i < rays; i++) {
    let angle = (i / rays) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    let x = cx + (rand() - 0.5) * S * 0.04;
    let y = cy + (rand() - 0.5) * S * 0.04;
    const steps = 6 + Math.floor(rand() * 5);
    const pts = [[x, y]];
    for (let k = 0; k < steps; k++) {
      angle += (rand() - 0.5) * 0.55;
      const dist = S * (0.045 + rand() * 0.045);
      x += Math.cos(angle) * dist;
      y += Math.sin(angle) * dist;
      pts.push([x, y]);
    }
    // Light bevel edge
    ctx.strokeStyle = 'rgba(215, 205, 190, 0.35)';
    ctx.lineWidth = Math.max(2, S * 0.011);
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px + 2, py + 2) : ctx.moveTo(px + 2, py + 2)));
    ctx.stroke();

    // Dark crack core
    ctx.strokeStyle = 'rgba(14, 12, 10, 0.92)';
    ctx.lineWidth = Math.max(1.5, S * 0.0085);
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();

    // Secondary twigs
    if (pts.length > 3) {
      const [bx, by] = pts[2];
      const ba = angle + (rand() > 0.5 ? 0.7 : -0.7);
      ctx.lineWidth = Math.max(1, S * 0.0045);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(ba) * S * 0.08, by + Math.sin(ba) * S * 0.08);
      ctx.stroke();
    }
  }

  // Scattered chips
  for (let i = 0; i < 65; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * S * 0.38;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    const sz = S * (0.004 + rand() * 0.012);
    ctx.fillStyle = rand() > 0.4 ? 'rgba(30, 26, 22, 0.75)' : 'rgba(165, 154, 138, 0.45)';
    ctx.fillRect(px, py, sz, sz * 0.8);
  }
}

function drawHazard(ctx, S, rand) {
  const pad = S * 0.1;
  const w = S - pad * 2;
  const h = S - pad * 2;
  const border = S * 0.12;

  ctx.save();
  // Outer frame mask (hollow caution border)
  ctx.beginPath();
  ctx.rect(pad, pad, w, h);
  ctx.rect(pad + border, pad + border, w - border * 2, h - border * 2);
  ctx.clip('evenodd');

  // Amber yellow base
  ctx.fillStyle = '#eab308';
  ctx.fillRect(pad, pad, w, h);

  // Diagonal charcoal stripes
  ctx.fillStyle = '#18181b';
  const step = S * 0.095;
  for (let x = -S; x < S * 2; x += step * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + step, 0);
    ctx.lineTo(x + step - S, S);
    ctx.lineTo(x - S, S);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle scuffing
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(pad + rand() * w, pad + rand() * h, S * (0.005 + rand() * 0.02), S * 0.006);
  }
  ctx.restore();

  // Crisp inner & outer trim
  ctx.strokeStyle = 'rgba(24, 24, 27, 0.85)';
  ctx.lineWidth = Math.max(2, S * 0.01);
  ctx.strokeRect(pad, pad, w, h);
  ctx.strokeRect(pad + border, pad + border, w - border * 2, h - border * 2);
}

function drawScorch(ctx, S, rand) {
  const cx = S / 2;
  const cy = S / 2;
  // Irregular smoky streaks
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const len = S * (0.24 + rand() * 0.22);
    const g = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    g.addColorStop(0, 'rgba(12, 10, 9, 0.72)');
    g.addColorStop(0.55, 'rgba(28, 22, 18, 0.32)');
    g.addColorStop(1, 'rgba(28, 22, 18, 0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = S * (0.016 + rand() * 0.032);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }
  // Core soot blast
  const core = ctx.createRadialGradient(cx, cy, S * 0.02, cx, cy, S * 0.34);
  core.addColorStop(0, 'rgba(8, 7, 7, 0.96)');
  core.addColorStop(0.45, 'rgba(22, 18, 15, 0.8)');
  core.addColorStop(0.75, 'rgba(54, 38, 28, 0.26)');
  core.addColorStop(1, 'rgba(20, 16, 14, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.36, 0, Math.PI * 2);
  ctx.fill();

  // Warm ember flecks in center
  for (let i = 0; i < 24; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * S * 0.14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(249, 115, 22, 0.7)' : 'rgba(251, 191, 36, 0.55)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, S * (0.004 + rand() * 0.007), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRuneCircle(ctx, S) {
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.42;

  // Soft amber aura
  const glow = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.12);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
  glow.addColorStop(0.7, 'rgba(245, 158, 11, 0.12)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  ctx.strokeStyle = '#fbbf24';
  ctx.shadowColor = '#f59e0b';
  ctx.shadowBlur = S * 0.025;

  // Concentric magic rings
  for (const [r, lw] of [[R, 0.014], [R * 0.86, 0.008], [R * 0.54, 0.011], [R * 0.24, 0.008]]) {
    ctx.lineWidth = Math.max(1.5, S * lw);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Hexagram triangles
  ctx.lineWidth = Math.max(1.5, S * 0.01);
  for (const offset of [0, Math.PI / 3]) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = offset + (i * Math.PI * 2) / 3 - Math.PI / 2;
      const x = cx + Math.cos(a) * (R * 0.84);
      const y = cy + Math.sin(a) * (R * 0.84);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Geometric rune ticks around outer band
  ctx.lineWidth = Math.max(1.5, S * 0.009);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * (R * 0.88);
    const y1 = cy + Math.sin(a) * (R * 0.88);
    const x2 = cx + Math.cos(a) * (R * 0.98);
    const y2 = cy + Math.sin(a) * (R * 0.98);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Small diamond nodes
    const nx = cx + Math.cos(a + Math.PI / 12) * (R * 0.93);
    const ny = cy + Math.sin(a + Math.PI / 12) * (R * 0.93);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(nx, ny, S * 0.009, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function drawMoss(ctx, S, rand) {
  const cx = S / 2;
  const cy = S / 2;
  const greens = ['#2f5228', '#3f6b32', '#527f3b', '#6b9444', '#264220'];
  // Organic moss clusters
  for (let i = 0; i < 95; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.7) * S * 0.34;
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist;
    const r = S * (0.025 + rand() * 0.075);
    ctx.globalAlpha = 0.35 + rand() * 0.5;
    ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.65 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tiny moss speckles & fallen leaves
  const leaves = ['#84a94c', '#b48a3e', '#c97b36', '#4a7c34'];
  for (let i = 0; i < 48; i++) {
    const a = rand() * Math.PI * 2;
    const dist = rand() * S * 0.4;
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = leaves[Math.floor(rand() * leaves.length)];
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.018, S * 0.009, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawPuddle(ctx, S, rand) {
  const cx = S / 2;
  const cy = S / 2;
  // Irregular organic puddle silhouette
  const pts = [];
  const count = 18;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = S * (0.28 + Math.sin(a * 2 + 0.5) * 0.06 + (rand() - 0.5) * 0.09);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const trace = (scale = 1) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % pts.length];
      const x0 = cx + (p0[0] - cx) * scale;
      const y0 = cy + (p0[1] - cy) * scale;
      const x1 = cx + (p1[0] - cx) * scale;
      const y1 = cy + (p1[1] - cy) * scale;
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.quadraticCurveTo(x0, y0, mx, my);
    }
    ctx.closePath();
  };

  // Damp outer rim
  trace(1.08);
  ctx.fillStyle = 'rgba(18, 28, 38, 0.34)';
  ctx.fill();

  // Water body
  trace(1.0);
  const g = ctx.createLinearGradient(cx - S * 0.3, cy - S * 0.3, cx + S * 0.3, cy + S * 0.3);
  g.addColorStop(0, 'rgba(96, 165, 250, 0.72)');
  g.addColorStop(0.45, 'rgba(30, 58, 95, 0.82)');
  g.addColorStop(1, 'rgba(147, 197, 253, 0.65)');
  ctx.fillStyle = g;
  ctx.fill();

  // Specular sky reflection highlights
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(224, 242, 254, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx - S * 0.08, cy - S * 0.1, S * 0.14, S * 0.055, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(1.5, S * 0.008);
  ctx.beginPath();
  ctx.arc(cx + S * 0.05, cy + S * 0.04, S * 0.09, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawLandingPad(ctx, S) {
  const cx = S / 2;
  const cy = S / 2;
  const R = S * 0.42;

  // Dark metallic pad disc
  ctx.fillStyle = 'rgba(24, 30, 42, 0.88)';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed cyan/amber ring
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = Math.max(3, S * 0.022);
  ctx.setLineDash([S * 0.09, S * 0.04]);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inner ring
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
  ctx.lineWidth = Math.max(2, S * 0.012);
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.68, 0, Math.PI * 2);
  ctx.stroke();

  // Bold center H mark
  ctx.fillStyle = '#f8fafc';
  const barW = S * 0.055;
  const barH = S * 0.28;
  const gap = S * 0.08;
  ctx.fillRect(cx - gap - barW, cy - barH / 2, barW, barH);
  ctx.fillRect(cx + gap, cy - barH / 2, barW, barH);
  ctx.fillRect(cx - gap, cy - barW * 0.45, gap * 2, barW * 0.9);

  // 4 amber corner alignment chevrons
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = Math.max(2, S * 0.016);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const px = cx + Math.cos(a) * (R * 0.78);
    const py = cy + Math.sin(a) * (R * 0.78);
    ctx.beginPath();
    ctx.arc(px, py, S * 0.018, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawOilSpill(ctx, S, rand) {
  const cx = S / 2;
  const cy = S / 2;
  const blobs = 12;
  ctx.save();
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + rand() * 0.3;
    const d = i === 0 ? 0 : S * (0.08 + rand() * 0.22);
    const rx = S * (0.1 + rand() * 0.14);
    const ry = rx * (0.65 + rand() * 0.5);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    const g = ctx.createRadialGradient(x, y, rx * 0.1, x, y, rx);
    g.addColorStop(0, 'rgba(9, 10, 14, 0.96)');
    g.addColorStop(0.7, 'rgba(22, 18, 32, 0.85)');
    g.addColorStop(1, 'rgba(15, 15, 20, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle iridescent rainbow sheen
  const sheen = ctx.createLinearGradient(cx - S * 0.22, cy - S * 0.18, cx + S * 0.22, cy + S * 0.18);
  sheen.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  sheen.addColorStop(0.35, 'rgba(168, 85, 247, 0.24)');
  sheen.addColorStop(0.7, 'rgba(52, 211, 153, 0.22)');
  sheen.addColorStop(1, 'rgba(251, 191, 36, 0.18)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.ellipse(cx - S * 0.03, cy - S * 0.02, S * 0.2, S * 0.13, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const FLOOR_DECALS = [
  { id: 'cracked-stone', name: 'Cracked Floor', size: 2.6, roughness: 0.92, metalness: 0.0, seed: 101, draw: drawCracked },
  { id: 'hazard-zone', name: 'Hazard Stripes', size: 3.2, roughness: 0.72, metalness: 0.08, seed: 202, draw: drawHazard },
  { id: 'scorch-mark', name: 'Blast Scorch', size: 2.8, roughness: 0.96, metalness: 0.0, seed: 303, draw: drawScorch },
  { id: 'rune-circle', name: 'Rune Circle', size: 3.0, roughness: 0.35, metalness: 0.2, emissive: '#f59e0b', emissiveIntensity: 0.45, seed: 404, draw: drawRuneCircle },
  { id: 'moss-patch', name: 'Moss & Leaves', size: 2.8, roughness: 0.95, metalness: 0.0, seed: 505, draw: drawMoss },
  { id: 'puddle', name: 'Water Puddle', size: 2.6, roughness: 0.08, metalness: 0.35, seed: 606, draw: drawPuddle },
  { id: 'landing-pad', name: 'Landing Pad', size: 4.0, roughness: 0.65, metalness: 0.22, seed: 707, draw: drawLandingPad },
  { id: 'oil-spill', name: 'Oil Spill', size: 2.4, roughness: 0.12, metalness: 0.45, seed: 808, draw: drawOilSpill },
];

export function getDecalSpec(decalId) {
  return FLOOR_DECALS.find((d) => d.id === decalId) ?? null;
}

/** Renders a crisp preview data URL for the sidebar decal tile. */
export function getDecalPoster(decalId) {
  if (posterCache.has(decalId)) return posterCache.get(decalId);
  const spec = getDecalSpec(decalId);
  if (!spec) return '';
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext('2d');
  // Subtle dark slate backing so transparent decals read clearly in the card
  ctx.fillStyle = '#14171f';
  ctx.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let p = 32; p < THUMB_SIZE; p += 32) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, THUMB_SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(THUMB_SIZE, p); ctx.stroke();
  }
  spec.draw(ctx, THUMB_SIZE, rng(spec.seed));
  const url = canvas.toDataURL('image/png');
  posterCache.set(decalId, url);
  return url;
}

/**
 * Builds a real Three.js Group asset for a floor decal so it enters the
 * GLB Builder library, can be moved/rotated/scaled/duplicated, and exports cleanly.
 */
export function createDecalAsset(decalId, nextAssetId) {
  const spec = getDecalSpec(decalId);
  if (!spec) return null;

  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  spec.draw(ctx, TEX_SIZE, rng(spec.seed));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(spec.size, spec.size);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshStandardMaterial({
    name: `Decal_${spec.id}`,
    map: texture,
    transparent: true,
    depthWrite: false,
    roughness: spec.roughness,
    metalness: spec.metalness,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    ...(spec.emissive ? { emissive: new THREE.Color(spec.emissive), emissiveIntensity: spec.emissiveIntensity ?? 0.35 } : {}),
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${spec.name.replace(/\s+/g, '_')}_Decal`;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.renderOrder = 2;

  const template = new THREE.Group();
  template.name = `Decal_${spec.id}`;
  template.add(mesh);

  return {
    id: nextAssetId,
    filename: `decal-${spec.id}.glb`,
    name: `${spec.name} Decal`,
    size: 48 * 1024,
    template,
    clips: [],
    skinned: false,
    urls: [],
    notes: [],
    thumbnail: getDecalPoster(spec.id),
    isDecal: true,
    decalId: spec.id,
  };
}
