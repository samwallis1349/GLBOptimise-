/**
 * Studio-Grade Chibi Isometric 2D RPG Sprite Engine for Model → Isometric Sprites.
 *
 * Solves colour clashes & low-res pixel muddiness using 5 real 2D-from-3D sprite techniques:
 *   1. Non-destructive MeshToonMaterial swap with 3-band NearestFilter cel gradientMap + smoothed
 *      albedo textures (strips noisy PBR normal/bump/roughness/metalness maps before rendering).
 *   2. Balanced chibi rig deformation (oversized proud head, slightly tucked shoulders, chunky
 *      shorter limbs) + automatic 2D chibi head/body warp for unrigged GLBs.
 *   3. Perceptual Hue-Shifted Palette Harmonizer (K-means material colour clustering in perceptual
 *      space -> builds warm-highlight / clean-midtone / cool-shadow 3-tone RPG ramps per material
 *      cluster, eliminating RGB posterization colour clashes completely).
 *   4. Crisp interior feature ink lines (colour-boundary edge ink) + smooth tinted outer silhouette
 *      outline — renders in Crisp HD Chibi (256px modern Pokémon/RPG 2D art) or clean Pixel RPG
 *      (64px / 96px hue-harmonized pixel sprites).
 *   5. Compact ZIP exporter: chibi_isometric.png, transparent PNG, animation sprite sheet + JSON,
 *      individual PNG frames, looping GIF89a preview, JSON metadata, and optional unbranded AI art.
 *
 * Leaves the main Stage, Preview, SpriteRenderer, and existing export pipelines completely untouched.
 */
import * as THREE from 'three';
import { ELEVATION, viewCamera } from './presets.js';
import { encodeGif } from './gif.js';
import { slug } from './frames.js';

export const CHIBI_EXPORT_SIZE = 256;

/** Guaranteed 5-animation RPG character set bundled into every Chibi Sprite Pack & Character Pack. */
export const CHIBI_PACK_ANIMS = [
  { id: 'idle', label: 'Idle', loop: true, fps: 8, frames: 8, pattern: /\b(idle|breath(ing)?|stand(ing)?)\b|idle/i },
  { id: 'walk', label: 'Walk', loop: true, fps: 10, frames: 8, pattern: /walk|stroll|march/i },
  { id: 'run', label: 'Run', loop: true, fps: 12, frames: 8, pattern: /\b(run|running|jog|jogging|sprint|dash)\b|run/i, exclude: /walk/i },
  { id: 'attack', label: 'Attack', loop: false, fps: 12, frames: 8, pattern: /attack|slash|strike|swing|punch|melee|combat|cast|kick|shoot|sword|axe/i },
  { id: 'die', label: 'Die', loop: false, fps: 10, frames: 8, pattern: /\b(die|dying|death|dead|ko|defeat|collapse|ragdoll)\b|death|die/i },
];

/**
 * Resolves the 5 guaranteed Chibi Character Pack animations (`idle`, `walk`, `run`, `attack`, `die`).
 * Uses real GLB clips when present and marks any missing animation as `source: 'procedural'` so every pack
 * ALWAYS ships with Idle, Walk, Run, Attack, and Die.
 */
export function resolveChibiAnimations(clips = []) {
  const used = new Set();
  return CHIBI_PACK_ANIMS.map((spec) => {
    const match = (clips || []).find((c) => {
      if (!c || used.has(c)) return false;
      const n = String(c.name || '');
      if (!spec.pattern.test(n)) return false;
      if (spec.exclude && spec.exclude.test(n)) return false;
      return true;
    }) || null;
    if (match) used.add(match);
    return {
      ...spec,
      clip: match,
      source: match ? 'clip' : 'procedural',
    };
  });
}

const LEFT_RE = /(left|[\._-]l\b|\bl[\._-])/i;
const RIGHT_RE = /(right|[\._-]r\b|\br[\._-])/i;

/**
 * Applies a clean, non-destructive procedural RPG animation pose at normalized progress `u` in [0, 1]
 * when a model doesn't ship with a native clip for `idle`, `walk`, `run`, `attack`, or `die`.
 * Always returns `{ slashArc, flash, restore() }` — calling `restore()` puts every bone & transform back verbatim.
 */
export function applyProceduralChibiPose(stage, animId, u) {
  const savedBones = [];
  const root = stage?.model;
  const unitPos = stage?.units ? stage.units.position.clone() : null;
  const unitRot = stage?.units ? stage.units.rotation.clone() : null;
  const unitScale = stage?.units ? stage.units.scale.clone() : null;

  const rotBone = (b, rx, ry, rz) => {
    savedBones.push([b, b.rotation.clone()]);
    b.rotation.x += rx;
    b.rotation.y += ry;
    b.rotation.z += rz;
  };

  let slashArc = 0; // >0 draws crisp anime-RPG weapon slash VFX on attack impact frames
  let flash = 0;    // >0 adds brief white hit-flash on death frame 1

  const tau = Math.PI * 2;
  const s = Math.sin(u * tau);
  const c = Math.cos(u * tau);
  const absS = Math.abs(s);

  if (stage?.units) {
    if (animId === 'idle') {
      const breath = Math.sin(u * tau);
      stage.units.scale.y *= 1 + breath * 0.032;
      stage.units.scale.x *= 1 - breath * 0.015;
      stage.units.scale.z *= 1 - breath * 0.015;
    } else if (animId === 'walk') {
      stage.units.position.y += absS * 0.08;
      stage.units.rotation.z += s * 0.07;
    } else if (animId === 'run') {
      stage.units.position.y += absS * 0.13;
      stage.units.rotation.x += 0.18;
      stage.units.rotation.z += s * 0.10;
    } else if (animId === 'jump') {
      // Crouch anticipate (0..0.2) -> arc jump (0.2..0.8) -> landing squash (0.8..1)
      if (u < 0.2) {
        const k = u / 0.2;
        stage.units.scale.y *= 1 - k * 0.14;
        stage.units.scale.x *= 1 + k * 0.08;
        stage.units.scale.z *= 1 + k * 0.08;
      } else if (u < 0.8) {
        const k = (u - 0.2) / 0.6;
        const arc = Math.sin(k * Math.PI);
        stage.units.position.y += arc * 0.42;
        stage.units.rotation.x -= arc * 0.12;
      } else {
        const k = 1 - (u - 0.8) / 0.2;
        stage.units.scale.y *= 1 - k * 0.12;
        stage.units.scale.x *= 1 + k * 0.07;
        stage.units.scale.z *= 1 + k * 0.07;
      }
    } else if (animId === 'attack') {
      // Wind-up (0..0.3) -> explosive lunge & slash (0.3..0.65) -> recovery (0.65..1)
      if (u < 0.3) {
        const k = u / 0.3;
        stage.units.rotation.y -= k * 0.42;
        stage.units.position.z -= k * 0.08;
      } else if (u < 0.65) {
        const k = (u - 0.3) / 0.35;
        stage.units.rotation.y += -0.42 + k * 1.05;
        stage.units.rotation.x += Math.sin(k * Math.PI) * 0.24;
        stage.units.position.z += -0.08 + Math.sin(k * Math.PI) * 0.26;
        stage.units.position.y += Math.sin(k * Math.PI) * 0.08;
        slashArc = Math.sin(k * Math.PI);
      } else {
        const k = (u - 0.65) / 0.35;
        stage.units.rotation.y += (1 - k) * 0.63;
      }
    } else if (animId === 'die') {
      // Hit recoil (0..0.22) -> tipping back & collapsing flat to ground (0.22..0.82) -> resting fallen (0.82..1)
      if (u < 0.22) {
        const k = u / 0.22;
        stage.units.rotation.x -= k * 0.32;
        stage.units.position.y += Math.sin(k * Math.PI) * 0.12;
        flash = 1 - k * 0.6;
      } else {
        const k = Math.min(1, (u - 0.22) / 0.60);
        const ease = 1 - (1 - k) * (1 - k);
        stage.units.rotation.x -= 0.32 + ease * 1.18; // falls cleanly backwards onto the ground (~86°)
        stage.units.rotation.z += ease * 0.22;
        stage.units.position.y -= ease * 0.16;
      }
    }
  }

  // Also drive humanoid skeleton limbs when rigged so procedural Walk / Run / Attack / Die look natural
  if (root) {
    root.traverse((o) => {
      if (!o.isBone) return;
      const n = String(o.name || '');
      if (FINGER_RE.test(n)) return;
      const isLeft = LEFT_RE.test(n);
      const isRight = RIGHT_RE.test(n);
      const side = isLeft ? 1 : (isRight ? -1 : 0);

      if (animId === 'walk' || animId === 'run') {
        const amp = animId === 'run' ? 0.65 : 0.42;
        if (LEG_RE.test(n) && side !== 0) rotBone(o, s * amp * side, 0, 0);
        else if (ARM_RE.test(n) && side !== 0) rotBone(o, -s * amp * 0.85 * side, 0, 0);
        else if (HEAD_RE.test(n)) rotBone(o, Math.abs(c) * 0.08, 0, 0);
      } else if (animId === 'idle') {
        if (HEAD_RE.test(n)) rotBone(o, s * 0.05, 0, 0);
        else if (ARM_RE.test(n) && side !== 0) rotBone(o, 0, 0, side * s * 0.04);
      } else if (animId === 'jump') {
        const arc = u >= 0.2 && u <= 0.8 ? Math.sin(((u - 0.2) / 0.6) * Math.PI) : 0;
        if (ARM_RE.test(n) && side !== 0) rotBone(o, -arc * 0.9, 0, side * arc * 0.35);
        else if (LEG_RE.test(n) && side !== 0) rotBone(o, arc * 0.45, 0, 0);
      } else if (animId === 'attack') {
        const swing = u < 0.3 ? -(u / 0.3) * 1.1 : (u < 0.65 ? -1.1 + ((u - 0.3) / 0.35) * 2.4 : (1 - (u - 0.65) / 0.35) * 1.3);
        if (ARM_RE.test(n) && isRight) rotBone(o, swing, 0, -0.35);
        else if (ARM_RE.test(n) && isLeft) rotBone(o, -swing * 0.35, 0, 0.25);
        else if (SPINE_RE.test(n)) rotBone(o, 0, swing * 0.25, 0);
      } else if (animId === 'die') {
        const k = Math.min(1, u / 0.75);
        if (ARM_RE.test(n) && side !== 0) rotBone(o, -k * 0.5, 0, side * k * 0.85);
        else if (HEAD_RE.test(n)) rotBone(o, -k * 0.45, 0, 0);
      }
    });
    root.updateMatrixWorld(true);
  }

  return {
    slashArc,
    flash,
    restore() {
      for (const [b, r] of savedBones) b.rotation.copy(r);
      if (stage?.units && unitPos && unitRot && unitScale) {
        stage.units.position.copy(unitPos);
        stage.units.rotation.copy(unitRot);
        stage.units.scale.copy(unitScale);
      }
      stage?.scene?.updateMatrixWorld(true);
    },
  };
}

/** Draws a crisp classic RPG crescent attack slash or brief death-hit flash onto a finished Chibi canvas. */
function drawChibiActionFx(canvas, { slashArc = 0, flash = 0 } = {}) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  if (flash > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255, 250, 235, ${(flash * 0.48).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (slashArc > 0.12) {
    ctx.save();
    ctx.translate(W * 0.56, H * 0.52);
    ctx.rotate(-0.35 + (1 - slashArc) * 0.5);
    const r = W * 0.34;
    ctx.beginPath();
    ctx.arc(0, 0, r, -1.15, 0.95);
    ctx.strokeStyle = `rgba(255, 214, 92, ${(slashArc * 0.85).toFixed(2)})`;
    ctx.lineWidth = Math.max(4, W * 0.042);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.94, -0.95, 0.80);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(slashArc * 0.95).toFixed(2)})`;
    ctx.lineWidth = Math.max(2, W * 0.018);
    ctx.stroke();
    ctx.restore();
  }
}

const HEAD_RE = /(^|[^a-z])(head|skull|cranium|helmet)([^a-z]|$)/i;
const NECK_RE = /(^|[^a-z])neck([^a-z]|$)/i;
const SPINE_RE = /(^|[^a-z])(spine|chest|upperchest|torso|ribcage)([^a-z]|$)/i;
const HIPS_RE = /(^|[^a-z])(hips|pelvis|root_hips)([^a-z]|$)/i;
const SHOULDER_RE = /(^|[^a-z])(shoulder|clavicle)([^a-z]|$)/i;
const ARM_RE = /(^|[^a-z])(upperarm|arm|forearm|elbow|bicep)([^a-z]|$)/i;
const HAND_RE = /(^|[^a-z])(hand|wrist)([^a-z]|$)/i;
const LEG_RE = /(^|[^a-z])(upleg|thigh|leg|shin|calf|knee)([^a-z]|$)/i;
const FOOT_RE = /(^|[^a-z])(foot|ankle|toe)([^a-z]|$)/i;
const FINGER_RE = /(thumb|index|middle|ring|pinky|finger)/i;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const toBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode PNG.'))), 'image/png'));

// ------------------------------------------------------------------ 3-band Cel Gradient Map
let toonGradientTex = null;
function getToonGradientMap() {
  if (toonGradientTex) return toonGradientTex;
  // 3 clean RPG cel bands: shadow (158), midtone (216), highlight (255) — never muddy black
  const data = new Uint8Array([
    158, 158, 158, 255,
    216, 216, 216, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  toonGradientTex = tex;
  return tex;
}

// ------------------------------------------------------------------ Simplified Albedo Texture Cache
const simplifiedTexCache = new WeakMap();
/**
 * Builds a softened, detail-simplified albedo texture (strips high-frequency PBR grain/scratches
 * while keeping crisp colour regions, eyes, emblems, and clothing colours intact).
 */
function getSimplifiedAlbedo(srcTex) {
  if (!srcTex || !srcTex.image) return srcTex;
  if (simplifiedTexCache.has(srcTex)) return simplifiedTexCache.get(srcTex);
  try {
    const img = srcTex.image;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w < 8 || h < 8) return srcTex;

    // Downsample gently to 256px max to remove noisy PBR micro-grain while preserving shapes & eyes
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const sw = Math.max(16, Math.round(w * scale));
    const sh = Math.max(16, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, sw, sh);

    // Gentle edge-preserving smoothing so fabric/stone noise turns into flat painted RPG colour blocks
    const id = ctx.getImageData(0, 0, sw, sh);
    const d = id.data;
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const i = (y * sw + x) * 4;
        if (copy[i + 3] < 20) continue;
        let r = copy[i] * 2, g = copy[i + 1] * 2, b = copy[i + 2] * 2, wt = 2;
        const nbs = [i - 4, i + 4, i - sw * 4, i + sw * 4];
        for (const ni of nbs) {
          if (copy[ni + 3] < 20) continue;
          const diff = Math.abs(copy[ni] - copy[i]) + Math.abs(copy[ni + 1] - copy[i + 1]) + Math.abs(copy[ni + 2] - copy[i + 2]);
          if (diff < 85) { r += copy[ni]; g += copy[ni + 1]; b += copy[ni + 2]; wt += 1; }
        }
        d[i] = r / wt;
        d[i + 1] = g / wt;
        d[i + 2] = b / wt;
      }
    }
    ctx.putImageData(id, 0, 0);

    const out = new THREE.CanvasTexture(c);
    out.flipY = srcTex.flipY;
    out.wrapS = srcTex.wrapS;
    out.wrapT = srcTex.wrapT;
    out.repeat.copy(srcTex.repeat);
    out.offset.copy(srcTex.offset);
    out.colorSpace = THREE.SRGBColorSpace;
    out.needsUpdate = true;
    simplifiedTexCache.set(srcTex, out);
    return out;
  } catch {
    return srcTex;
  }
}

// Cached toon material swapper (non-destructive: original materials restored immediately after render)
const toonMatCache = new WeakMap();
function toChibiToonMaterial(srcMat) {
  if (!srcMat) return srcMat;
  if (toonMatCache.has(srcMat)) return toonMatCache.get(srcMat);

  const baseColor = srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff);
  // Gently lift very dark metallic materials so they read cleanly in 2D cel art instead of muddy charcoal
  const hsl = { h: 0, s: 0, l: 0 };
  baseColor.getHSL(hsl);
  if (srcMat.metalness > 0.45 && hsl.l < 0.35) hsl.l = Math.min(0.45, hsl.l + 0.14);
  if (!srcMat.map) hsl.s = Math.min(1, hsl.s * 1.15);
  baseColor.setHSL(hsl.h, hsl.s, hsl.l);

  const toon = new THREE.MeshToonMaterial({
    color: baseColor,
    map: srcMat.map ? getSimplifiedAlbedo(srcMat.map) : null,
    gradientMap: getToonGradientMap(),
    transparent: Boolean(srcMat.transparent),
    opacity: srcMat.opacity ?? 1,
    alphaTest: srcMat.alphaTest > 0 ? srcMat.alphaTest : (srcMat.transparent ? 0.35 : 0),
    side: srcMat.side ?? THREE.FrontSide,
    emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: srcMat.emissiveMap || null,
    emissiveIntensity: srcMat.emissiveIntensity ?? 1,
    vertexColors: Boolean(srcMat.vertexColors),
  });
  toonMatCache.set(srcMat, toon);
  return toon;
}

function swapToChibiMaterials(root) {
  const saved = [];
  if (!root) return () => {};
  root.traverse((o) => {
    if (!o.isMesh || o.userData?.isOutline) return;
    saved.push([o, o.material]);
    o.material = Array.isArray(o.material)
      ? o.material.map(toChibiToonMaterial)
      : toChibiToonMaterial(o.material);
  });
  return () => {
    for (const [mesh, orig] of saved) mesh.material = orig;
  };
}

// ------------------------------------------------------------------ Non-Destructive Chibi Rig Scale
/**
 * Temporarily applies balanced Pokémon/chibi RPG proportions to humanoid bones on `root`.
 * Enlarges the head cleanly, slightly tucks bulky shoulders, and shortens/chunkifies limbs.
 */
export function applyChibiBoneScale(root) {
  const saved = [];
  let hasHeadBone = false;
  if (!root) return { appliedCount: 0, hasHeadBone: false, restore: () => {} };

  const bump = (bone, sx, sy, sz) => {
    saved.push([bone, bone.scale.clone()]);
    bone.scale.set(bone.scale.x * sx, bone.scale.y * sy, bone.scale.z * sz);
  };

  let headDone = false;
  root.traverse((o) => {
    if (!o.isBone) return;
    const name = String(o.name || '');
    if (FINGER_RE.test(name)) return;

    if (!headDone && HEAD_RE.test(name) && !/end|top|tip/i.test(name)) {
      bump(o, 1.72, 1.66, 1.72);
      hasHeadBone = true;
      headDone = true;
    } else if (NECK_RE.test(name)) {
      bump(o, 1.0, 1.06, 1.0);
    } else if (SHOULDER_RE.test(name)) {
      // Gently tuck oversized shoulders so the chibi head stands out cleanly
      bump(o, 0.92, 0.92, 0.92);
    } else if (HIPS_RE.test(name)) {
      bump(o, 1.04, 0.86, 1.04);
    } else if (SPINE_RE.test(name)) {
      bump(o, 0.98, 0.84, 0.98);
    } else if (HAND_RE.test(name)) {
      bump(o, 1.18, 1.14, 1.18);
    } else if (ARM_RE.test(name)) {
      bump(o, 1.08, 0.80, 1.08);
    } else if (FOOT_RE.test(name)) {
      bump(o, 1.16, 1.06, 1.18);
    } else if (LEG_RE.test(name)) {
      bump(o, 1.12, 0.74, 1.12);
    }
  });

  if (saved.length) root.updateMatrixWorld(true);
  return {
    appliedCount: saved.length,
    hasHeadBone,
    restore() {
      for (const [bone, scale] of saved) bone.scale.copy(scale);
      if (saved.length) root.updateMatrixWorld(true);
    },
  };
}

/**
 * 2D chibi proportion warp fallback for unrigged GLBs (enlarges upper head silhouette & compacts body cleanly).
 */
export function warpChibi2D(srcCanvas) {
  const W = srcCanvas.width;
  const H = srcCanvas.height;
  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const data = sctx.getImageData(0, 0, W, H).data;

  let minX = W, maxX = -1, minY = H, maxY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxY <= minY + 8) return srcCanvas;

  const boxH = maxY - minY + 1;
  const cx = (minX + maxX) * 0.5;
  const footY = maxY;
  const neckY = minY + boxH * 0.34;

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';

  const bodySrcH = footY - neckY + 2;
  const bodyDstH = bodySrcH * 0.78;
  const bodyDstW = W * 1.08;
  const bodyDstY = footY - bodyDstH;
  const bodyDstX = cx - cx * 1.08;
  octx.drawImage(srcCanvas, 0, Math.max(0, neckY - 2), W, bodySrcH, bodyDstX, bodyDstY, bodyDstW, bodyDstH);

  const headSrcH = Math.max(4, neckY - minY + boxH * 0.06);
  const headScale = 1.32;
  const headDstH = headSrcH * headScale;
  const headDstW = W * headScale;
  const headDstY = Math.max(2, bodyDstY - headDstH * 0.82);
  const headDstX = cx - cx * headScale;
  octx.drawImage(srcCanvas, 0, Math.max(0, minY - 2), W, headSrcH + 2, headDstX, headDstY, headDstW, headDstH);
  return out;
}

// ------------------------------------------------------------------ Perceptual Hue-Shifted Colour Harmonizer
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d > 1e-5) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  h = ((h % 1) + 1) % 1;
  s = Math.max(0, Math.min(1, s));
  l = Math.max(0, Math.min(1, l));
  if (s < 1e-5) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
}

/**
 * Extracts K cohesive colour clusters via perceptual weighted K-means (replaces crude RGB posterization!),
 * then generates a harmonious 3-tone RPG ramp (cool shadow / vibrant midtone / warm highlight) per cluster.
 * This completely eliminates muddy olive/green/grey RGB colour clashes!
 */
export function buildHarmonizedRamps(src, alphaThreshold = 112, maxClusters = 7) {
  const samples = [];
  const totalPx = src.length / 4;
  const stride = Math.max(1, Math.floor(totalPx / 900));
  for (let p = 0; p < totalPx; p += stride) {
    const i = p * 4;
    if (src[i + 3] < alphaThreshold) continue;
    samples.push([src[i], src[i + 1], src[i + 2]]);
  }
  if (!samples.length) return [];

  // Farthest-point seeding so accent colours (gold trim, glowing runes, plumes, eyes) are ALWAYS preserved!
  const k = Math.min(maxClusters, Math.max(2, samples.length));
  const centroids = [samples[Math.floor(samples.length * 0.35)].slice()];
  while (centroids.length < k) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let s = 0; s < samples.length; s++) {
      const [r, g, b] = samples[s];
      let minD = Infinity;
      for (const c of centroids) {
        const dr = r - c[0], dg = g - c[1], db = b - c[2];
        const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) { bestDist = minD; bestIdx = s; }
    }
    if (bestDist < 420) break; // remaining colours are already close to existing clusters
    centroids.push(samples[bestIdx].slice());
  }

  // 6 quick K-means refinement iterations
  for (let iter = 0; iter < 6; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (const [r, g, b] of samples) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const dr = r - centroids[c][0], dg = g - centroids[c][1], db = b - centroids[c][2];
        const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (d < bestD) { bestD = d; best = c; }
      }
      sums[best][0] += r; sums[best][1] += g; sums[best][2] += b; sums[best][3] += 1;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c][3] > 0) {
        centroids[c][0] = sums[c][0] / sums[c][3];
        centroids[c][1] = sums[c][1] / sums[c][3];
        centroids[c][2] = sums[c][2] / sums[c][3];
      }
    }
  }

  // Build a classic hue-shifted 3-tone RPG cel ramp for each material cluster
  return centroids.map(([r, g, b]) => {
    const [h, s, l] = rgbToHsl(r, g, b);
    const isNeutral = s < 0.14;
    const cleanS = isNeutral ? Math.min(0.05, s * 0.6) : Math.min(0.88, s * 1.18 + 0.04);
    const midL = Math.max(0.24, Math.min(0.84, l * 1.05 + 0.03));
    // Warm highlight (slight shift toward yellow 0.14) & cool shadow (slight shift toward slate-blue 0.62)
    const shiftHue = (baseH, targetH, amt) => {
      let diff = targetH - baseH;
      if (diff > 0.5) diff -= 1;
      if (diff < -0.5) diff += 1;
      return baseH + diff * amt;
    };
    const hiH = isNeutral ? h : shiftHue(h, 0.14, 0.07);
    const shH = isNeutral ? 0.60 : shiftHue(h, 0.62, 0.08);

    return {
      center: [r, g, b],
      baseL: l,
      shadow: hslToRgb(shH, isNeutral ? 0.07 : Math.min(0.9, cleanS + 0.05), Math.max(0.14, midL - 0.16)),
      mid: hslToRgb(h, cleanS, midL),
      highlight: hslToRgb(hiH, isNeutral ? 0.02 : Math.max(0.06, cleanS - 0.04), Math.min(0.96, midL + 0.14)),
    };
  });
}

/**
 * Studio-grade Chibi RPG 2D Sprite Post-Processor:
 *   - Perceptual hue-harmonized palette mapping (eliminates RGB posterization colour clashes)
 *   - Clean 3-tone hue-shifted cel shading
 *   - Subtle internal feature ink lines (separates head, eyes, armor & limbs cleanly)
 *   - Crisp dark-tinted RPG outer silhouette outline (1 px for pixel mode, clean 1.5-2 px for HD Chibi)
 *   - Clean 2:1 isometric ground shadow beneath feet
 */
export function stylizeChibiPixels(imgData, {
  mode = 'hd', // 'hd' (crisp 256px modern Pokémon/RPG 2D) | 'pixel' (clean 64/96px pixel RPG)
  clusters = 7,
  outline = true,
  groundShadow = false,
} = {}) {
  const W = imgData.width;
  const H = imgData.height;
  const src = imgData.data;
  const alphaCut = 112;
  const isHd = mode === 'hd' && W >= 160;

  // Step 1: Build perceptual hue-harmonized colour ramps from this frame's actual materials
  const ramps = buildHarmonizedRamps(src, alphaCut, isHd ? Math.max(8, clusters) : clusters);
  const buf = new Uint8ClampedArray(src.length);
  const clusterMap = new Int8Array(W * H).fill(-1);

  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (src[i + 3] < alphaCut) continue;
    const r = src[i], g = src[i + 1], b = src[i + 2];
    const [, , l] = rgbToHsl(r, g, b);

    // Find nearest perceptual material cluster
    let best = 0, bestD = Infinity;
    for (let c = 0; c < ramps.length; c++) {
      const cr = ramps[c].center;
      const dr = r - cr[0], dg = g - cr[1], db = b - cr[2];
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bestD) { bestD = d; best = c; }
    }
    clusterMap[p] = best;

    const ramp = ramps[best];
    // Pick clean cel tone based on relative luminance inside this material cluster
    const dl = l - ramp.baseL;
    const col = dl < -0.06 ? ramp.shadow : (dl > 0.06 ? ramp.highlight : ramp.mid);

    // In HD mode, blend 78% harmonized cel tone + 22% smoothed source for ultra-clean modern RPG richness
    if (isHd) {
      buf[i] = Math.round(col[0] * 0.78 + r * 0.22);
      buf[i + 1] = Math.round(col[1] * 0.78 + g * 0.22);
      buf[i + 2] = Math.round(col[2] * 0.78 + b * 0.22);
    } else {
      buf[i] = col[0];
      buf[i + 1] = col[1];
      buf[i + 2] = col[2];
    }
    buf[i + 3] = 255;
  }

  // Step 2: Single majority-filter despeckle pass — removes stray 1px noise dots so colour zones stay ultra-clean
  const clean = new Uint8ClampedArray(buf);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      const c0 = clusterMap[p];
      if (c0 < 0) continue;
      const nbs = [clusterMap[p - 1], clusterMap[p + 1], clusterMap[p - W], clusterMap[p + W]];
      let same = 0;
      for (const n of nbs) if (n === c0) same++;
      if (same === 0) {
        // Isolated 1px speckle: adopt dominant valid neighbour colour
        const valid = nbs.find((n) => n >= 0);
        if (valid !== undefined) {
          const ni = (nbs[0] === valid ? p - 1 : nbs[1] === valid ? p + 1 : nbs[2] === valid ? p - W : p + W) * 4;
          clean[p * 4] = buf[ni];
          clean[p * 4 + 1] = buf[ni + 1];
          clean[p * 4 + 2] = buf[ni + 2];
          clusterMap[p] = valid;
        }
      }
    }
  }

  // Step 3: Subtle interior feature ink lines (clean darkened ink along strong colour/silhouette seams in HD mode)
  const out = new Uint8ClampedArray(clean);
  if (outline && isHd) {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        const i = p * 4;
        if (clean[i + 3] === 0) continue;
        // Compare luminance + hue jump with right & bottom neighbour for crisp thin RPG linework
        const r1 = clean[i + 4], g1 = clean[i + 5], b1 = clean[i + 6], a1 = clean[i + 7];
        const r2 = clean[i + W * 4], g2 = clean[i + W * 4 + 1], b2 = clean[i + W * 4 + 2], a2 = clean[i + W * 4 + 3];
        const dRight = a1 > 0 ? Math.abs(clean[i] - r1) + Math.abs(clean[i + 1] - g1) + Math.abs(clean[i + 2] - b1) : 0;
        const dDown = a2 > 0 ? Math.abs(clean[i] - r2) + Math.abs(clean[i + 1] - g2) + Math.abs(clean[i + 2] - b2) : 0;
        if (Math.max(dRight, dDown) > 95) {
          out[i] = Math.round(clean[i] * 0.42);
          out[i + 1] = Math.round(clean[i + 1] * 0.40);
          out[i + 2] = Math.round(clean[i + 2] * 0.46);
        }
      }
    }
  }

  // Step 4: Crisp dark-tinted outer silhouette outline (1px in pixel mode, crisp 2px in HD mode)
  let footY = -1, minX = W, maxX = -1;
  const rad = isHd ? 2 : 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (clean[i + 3] > 0) {
        if (y > footY) footY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        continue;
      }
      if (!outline) continue;
      let nr = 0, ng = 0, nb = 0, hits = 0, minDistSq = 99;
      for (let dy = -rad; dy <= rad; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -rad; dx <= rad; dx++) {
          const dsq = dx * dx + dy * dy;
          if (dsq === 0 || dsq > rad * rad + (isHd ? 1 : 0)) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          const ni = (ny * W + nx) * 4;
          if (clean[ni + 3] > 0) {
            nr += clean[ni]; ng += clean[ni + 1]; nb += clean[ni + 2];
            hits++;
            if (dsq < minDistSq) minDistSq = dsq;
          }
        }
      }
      if (hits > 0) {
        // Rich dark indigo-plum RPG ink tinted with local character colour
        out[i] = Math.round((nr / hits) * 0.20 + 22);
        out[i + 1] = Math.round((ng / hits) * 0.18 + 18);
        out[i + 2] = Math.round((nb / hits) * 0.24 + 32);
        out[i + 3] = isHd && minDistSq > 2 ? 195 : 255;
      }
    }
  }

  // Step 5: Subtle clean 2:1 isometric elliptical contact shadow under feet
  if (groundShadow && footY > 0 && maxX > minX) {
    const cx = (minX + maxX) * 0.5;
    const rx = Math.max(isHd ? 20 : 5, Math.min(W * 0.28, (maxX - minX) * 0.38));
    const ry = Math.max(isHd ? 9 : 2.5, rx * 0.42);
    const cy = Math.min(H - ry - 2, footY - (isHd ? 2 : 0));
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(H - 1, Math.ceil(cy + ry)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, Math.ceil(cx + rx)); x++) {
        const i = (y * W + x) * 4;
        if (out[i + 3] > 0) continue;
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d <= 1.0) {
          out[i] = 18;
          out[i + 1] = 22;
          out[i + 2] = 36;
          out[i + 3] = isHd ? Math.round((1 - d * 0.72) * 92) : (d <= 0.62 ? 84 : 44);
        }
      }
    }
  }

  imgData.data.set(out);
  return imgData;
}

// ------------------------------------------------------------------ ChibiRenderer
export class ChibiRenderer {
  constructor(stage) {
    this.stage = stage;
    this.hiSize = 256;
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.width = this.glCanvas.height = this.hiSize;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.hiSize, this.hiSize, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Strictly 30° true isometric camera (2:1 projection)
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 200);
    this.camera.position.set(...viewCamera('iso', ELEVATION));
    this.camera.lookAt(0, 0, 0);
    this.camera.layers.set(0);
    this.camera.updateMatrixWorld();

    this.hiCopy = document.createElement('canvas');
    this.hiCopy.width = this.hiCopy.height = this.hiSize;
    this.gridCanvas = document.createElement('canvas');
    this.outCanvas = document.createElement('canvas');
    this.lastMeta = { riggedChibi: false, bonesScaled: 0, style: 'hd', gridSize: 256 };
  }

  /**
   * Renders one Chibi Isometric 2D RPG sprite frame.
   * `style`: 'hd' (crisp 256px classic Pokémon/RPG cel-shaded 2D art) | 'pixel96' (96px pixel RPG) | 'pixel64' (64px pixel RPG)
   */
  render({ fit, style = 'hd', gridSize, outSize = CHIBI_EXPORT_SIZE, groundShadow = true, outline = true, fx = null } = {}) {
    if (!this.stage.model) return null;

    // Backwards-compatible support if caller passes numeric gridSize (48 / 64 / 96 / 256)
    let mode = 'hd';
    let targetGrid = outSize;
    if (style === 'pixel64' || gridSize === 64) { mode = 'pixel'; targetGrid = 64; }
    else if (style === 'pixel96' || gridSize === 96) { mode = 'pixel'; targetGrid = 96; }
    else if (style === 'pixel48' || gridSize === 48) { mode = 'pixel'; targetGrid = 48; }
    else { mode = 'hd'; targetGrid = outSize; }

    const m = fit ?? this.stage.metrics();
    const modelH = Math.max(0.4, m.height || 1.7);
    const modelR = Math.max(0.25, m.reach || 0.55);

    const span = Math.max(modelH * 1.24, modelR * 2.42, 1.25);
    const half = span * 0.5;
    Object.assign(this.camera, { left: -half, right: half, top: half, bottom: -half });
    const footWorldY = modelH * 0.48;
    this.camera.position.set(...viewCamera('iso', ELEVATION));
    this.camera.position.y += footWorldY;
    this.camera.lookAt(0, footWorldY, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // Non-destructively switch to clean 3-band Toon shading + bright RPG daylight + chibi bone proportions
    const prevHemi = this.stage.hemi.intensity;
    const prevHemiSky = this.stage.hemi.color.clone();
    const prevHemiGround = this.stage.hemi.groundColor.clone();
    const prevSun = this.stage.sun.intensity;
    const prevRim = this.stage.rim.intensity;
    const prevShadow = this.stage.shadow.visible;
    const prevOutlines = this.stage.outlines.map((o) => [o.shell, o.shell.visible]);

    const restoreMaterials = swapToChibiMaterials(this.stage.model);
    const boneDeform = applyChibiBoneScale(this.stage.model);
    try {
      this.stage.hemi.intensity = 1.9;
      this.stage.hemi.color.setHex(0xffffff);
      this.stage.hemi.groundColor.setHex(0x9fb4d4);
      this.stage.sun.intensity = 1.65;
      this.stage.rim.intensity = 0.45;
      this.stage.shadow.visible = false;
      for (const [shell] of prevOutlines) shell.visible = false;

      this.stage.scene.updateMatrixWorld(true);
      this.renderer.render(this.stage.scene, this.camera);
    } finally {
      boneDeform.restore();
      restoreMaterials();
      this.stage.hemi.intensity = prevHemi;
      this.stage.hemi.color.copy(prevHemiSky);
      this.stage.hemi.groundColor.copy(prevHemiGround);
      this.stage.sun.intensity = prevSun;
      this.stage.rim.intensity = prevRim;
      this.stage.shadow.visible = prevShadow;
      for (const [shell, vis] of prevOutlines) shell.visible = vis;
      this.stage.scene.updateMatrixWorld(true);
    }

    const hctx = this.hiCopy.getContext('2d');
    hctx.clearRect(0, 0, this.hiSize, this.hiSize);
    hctx.drawImage(this.glCanvas, 0, 0, this.hiSize, this.hiSize);

    const shaped = boneDeform.hasHeadBone ? this.hiCopy : warpChibi2D(this.hiCopy);

    this.gridCanvas.width = this.gridCanvas.height = targetGrid;
    const gctx = this.gridCanvas.getContext('2d', { willReadFrequently: true });
    gctx.clearRect(0, 0, targetGrid, targetGrid);
    gctx.imageSmoothingEnabled = true;
    gctx.imageSmoothingQuality = 'high';
    gctx.drawImage(shaped, 0, 0, targetGrid, targetGrid);

    const px = gctx.getImageData(0, 0, targetGrid, targetGrid);
    stylizeChibiPixels(px, { mode, clusters: mode === 'hd' ? 8 : 7, outline, groundShadow });
    gctx.putImageData(px, 0, 0);

    this.outCanvas.width = this.outCanvas.height = outSize;
    const octx = this.outCanvas.getContext('2d');
    octx.clearRect(0, 0, outSize, outSize);
    octx.imageSmoothingEnabled = mode === 'hd';
    octx.drawImage(this.gridCanvas, 0, 0, outSize, outSize);
    if (fx) drawChibiActionFx(this.outCanvas, fx);

    this.lastMeta = {
      riggedChibi: boneDeform.hasHeadBone,
      bonesScaled: boneDeform.appliedCount,
      style: mode === 'hd' ? 'hd' : `pixel${targetGrid}`,
      gridSize: targetGrid,
      outSize,
    };

    return this.outCanvas;
  }

  /** Renders a crisp cel-shaded character reference snapshot (for optional unbranded AI promotional art). */
  renderReferencePng(fit) {
    if (!this.stage.model) return null;
    const m = fit ?? this.stage.metrics();
    const modelH = Math.max(0.4, m.height || 1.7);
    const modelR = Math.max(0.25, m.reach || 0.55);
    const span = Math.max(modelH * 1.30, modelR * 2.5, 1.3);
    const half = span * 0.5;
    Object.assign(this.camera, { left: -half, right: half, top: half, bottom: -half });
    const footWorldY = modelH * 0.48;
    this.camera.position.set(...viewCamera('iso', ELEVATION));
    this.camera.position.y += footWorldY;
    this.camera.lookAt(0, footWorldY, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    const restoreMaterials = swapToChibiMaterials(this.stage.model);
    const boneDeform = applyChibiBoneScale(this.stage.model);
    try {
      this.stage.scene.updateMatrixWorld(true);
      this.renderer.render(this.stage.scene, this.camera);
    } finally {
      boneDeform.restore();
      restoreMaterials();
      this.stage.scene.updateMatrixWorld(true);
    }
    const c = document.createElement('canvas');
    c.width = c.height = this.hiSize;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(this.glCanvas, 0, 0);
    return toBlob(c);
  }

  dispose() {
    this.renderer.dispose();
  }
}

async function fetchOptionalPromoArt(refBlob, modelName, onProgress) {
  if (!refBlob) return [];
  const variants = [
    { id: 'promo_key_art', style: 'keyart', label: 'AI promo key art' },
    { id: 'promo_character_card', style: 'portrait', label: 'AI character card' },
  ];
  const extras = [];
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    onProgress?.(0.78 + i * 0.08, `Generating optional ${v.label}…`);
    try {
      const fd = new FormData();
      fd.append('image', refBlob, `${slug(modelName)}.png`);
      fd.append('style', v.style);
      fd.append('name', modelName);
      const res = await fetch('/api/ai/chibi-promo', { method: 'POST', body: fd });
      if (!res.ok) break;
      const data = await res.json();
      if (!data?.ok || !data.image) break;
      const imgRes = await fetch(data.image);
      const blob = await imgRes.blob();
      const ext = blob.type.includes('png') ? 'png' : 'jpg';
      extras.push({ name: `${v.id}.${ext}`, blob });
    } catch {
      break;
    }
  }
  return extras;
}

/**
 * Renders all 5 guaranteed Chibi Character Pack animations (`idle`, `walk`, `run`, `attack`, `die`)
 * into a target JSZip folder (`rootFolder`). Used by both `exportChibiPack()` and the main `Character Pack (ZIP)`.
 */
export async function populateChibiFolder(root, {
  stage,
  chibi,
  modelName = 'character',
  clips = [],
  dir = 'se',
  fit = null,
  inPlace = true,
  style = 'hd',
  outSize = CHIBI_EXPORT_SIZE,
  includeAiArt = false,
  onProgress = () => {},
}) {
  const base = slug(modelName || 'character');
  const animSpecs = resolveChibiAnimations(clips);
  const totalFrames = animSpecs.reduce((sum, a) => sum + a.frames, 0);

  // Featured hero Chibi Isometric PNG (with RPG contact shadow) + pure transparent PNG
  onProgress(0.04, 'Rendering Chibi Isometric PNG…');
  stage.setDirection(dir);
  const idleSpec = animSpecs[0];
  stage.pose(idleSpec.clip, 0, inPlace);
  const heroShadowCanvas = chibi.render({ fit, style, outSize, groundShadow: true });
  const heroShadowBlob = await toBlob(heroShadowCanvas);
  root.file('chibi_isometric.png', heroShadowBlob);

  const heroTransparentCanvas = chibi.render({ fit, style, outSize, groundShadow: false });
  const heroTransparentBlob = await toBlob(heroTransparentCanvas);
  root.file(`transparent/${base}_chibi_transparent.png`, heroTransparentBlob);

  // Master combined 5-animation sprite sheet (1 row per animation: Idle, Walk, Run, Attack, Die)
  const maxCols = Math.max(...animSpecs.map((a) => a.frames));
  const masterCanvas = document.createElement('canvas');
  masterCanvas.width = maxCols * outSize;
  masterCanvas.height = animSpecs.length * outSize;
  const mctx = masterCanvas.getContext('2d');
  mctx.imageSmoothingEnabled = style === 'hd';
  const masterFramesMeta = {};
  const animSummary = {};

  let done = 0;
  for (let rowIdx = 0; rowIdx < animSpecs.length; rowIdx++) {
    const a = animSpecs[rowIdx];
    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = a.frames * outSize;
    sheetCanvas.height = outSize;
    const sctx = sheetCanvas.getContext('2d');
    sctx.imageSmoothingEnabled = style === 'hd';

    const framesMeta = {};
    const frameFiles = [];
    const gifFrames = [];
    const delayMs = Math.round(1000 / a.fps);

    for (let f = 0; f < a.frames; f++) {
      const u = a.loop ? (f / a.frames) : (a.frames > 1 ? f / (a.frames - 1) : 0);
      done++;
      onProgress(0.08 + (done / totalFrames) * 0.68, `Chibi ${a.label} (${f + 1}/${a.frames})…`);

      stage.setDirection(dir);
      let fx = null;
      let restoreProc = null;
      if (a.clip) {
        stage.pose(a.clip, Math.min(a.clip.duration, u * a.clip.duration), inPlace);
      } else {
        stage.pose(null);
        const proc = applyProceduralChibiPose(stage, a.id, u);
        fx = { slashArc: proc.slashArc, flash: proc.flash };
        restoreProc = proc.restore;
      }

      let frameCanvas;
      try {
        frameCanvas = chibi.render({ fit, style, outSize, groundShadow: false, fx });
      } finally {
        restoreProc?.();
      }

      const name = `${base}_chibi_${a.id}_${dir}_${String(f + 1).padStart(2, '0')}`;
      const blob = await toBlob(frameCanvas);
      root.file(`frames/${a.id}/${name}.png`, blob);
      frameFiles.push(`frames/${a.id}/${name}.png`);

      sctx.drawImage(frameCanvas, f * outSize, 0);
      mctx.drawImage(frameCanvas, f * outSize, rowIdx * outSize);

      framesMeta[name] = {
        frame: { x: f * outSize, y: 0, w: outSize, h: outSize },
        pivot: { x: 0.5, y: 0.86 },
        direction: dir,
        index: f,
        durationMs: delayMs,
      };
      masterFramesMeta[name] = {
        frame: { x: f * outSize, y: rowIdx * outSize, w: outSize, h: outSize },
        pivot: { x: 0.5, y: 0.86 },
        animation: a.id,
        direction: dir,
        index: f,
        durationMs: delayMs,
      };

      const gifC = document.createElement('canvas');
      gifC.width = gifC.height = 144;
      const gctx = gifC.getContext('2d', { willReadFrequently: true });
      gctx.imageSmoothingEnabled = style === 'hd';
      gctx.drawImage(frameCanvas, 0, 0, 144, 144);
      gifFrames.push(gctx.getImageData(0, 0, 144, 144));
      gifC.width = gifC.height = 0;

      if (done % 4 === 0) await nextFrame();
    }

    const sheetBlob = await toBlob(sheetCanvas);
    sheetCanvas.width = sheetCanvas.height = 0;
    root.file(`spritesheet/${base}_chibi_${a.id}.png`, sheetBlob);
    root.file(`spritesheet/${base}_chibi_${a.id}.json`, JSON.stringify({
      meta: {
        generator: 'Chibi Isometric Sprite Exporter',
        image: `${base}_chibi_${a.id}.png`,
        animation: a.id,
        source: a.source,
        sourceClip: a.clip?.name ?? null,
        loop: a.loop,
        fps: a.fps,
        size: { w: a.frames * outSize, h: outSize },
        cell: { w: outSize, h: outSize },
        camera: '30-degree isometric orthographic',
      },
      frames: framesMeta,
    }, null, 2));

    const gifBlob = encodeGif(gifFrames, { delayMs });
    root.file(`preview/${base}_chibi_${a.id}.gif`, gifBlob);

    animSummary[a.id] = {
      label: a.label,
      source: a.source,
      sourceClip: a.clip?.name ?? null,
      loop: a.loop,
      fps: a.fps,
      frameCount: a.frames,
      spriteSheet: `spritesheet/${base}_chibi_${a.id}.png`,
      spriteSheetJson: `spritesheet/${base}_chibi_${a.id}.json`,
      animatedGif: `preview/${base}_chibi_${a.id}.gif`,
      frames: frameFiles,
    };
  }

  onProgress(0.78, 'Packing combined 5-animation Chibi atlas…');
  const masterBlob = await toBlob(masterCanvas);
  masterCanvas.width = masterCanvas.height = 0;
  root.file(`spritesheet/${base}_chibi_all_atlas.png`, masterBlob);
  root.file(`spritesheet/${base}_chibi_all_atlas.json`, JSON.stringify({
    meta: {
      generator: 'Chibi Isometric Sprite Exporter',
      image: `${base}_chibi_all_atlas.png`,
      animations: animSpecs.map((a) => a.id),
      size: { w: maxCols * outSize, h: animSpecs.length * outSize },
      cell: { w: outSize, h: outSize },
      camera: '30-degree isometric orthographic',
    },
    frames: masterFramesMeta,
  }, null, 2));

  let extras = [];
  if (includeAiArt) {
    stage.setDirection(dir);
    stage.pose(idleSpec.clip, 0, inPlace);
    const refBlob = await chibi.renderReferencePng(fit);
    extras = await fetchOptionalPromoArt(refBlob, modelName, onProgress);
    for (const ex of extras) root.file(`extras/${ex.name}`, ex.blob);
  }

  const metadata = {
    packType: 'chibi-isometric-character-pack',
    character: modelName,
    createdAt: new Date().toISOString(),
    style: {
      preset: 'classic-rpg-chibi',
      renderStyle: style,
      cameraAngleDegrees: 30,
      projection: 'orthographic-isometric-2to1',
      pixelGrid: chibi.lastMeta.gridSize,
      outputSizePx: outSize,
      riggedBoneChibi: chibi.lastMeta.riggedChibi,
    },
    includedAnimations: animSpecs.map((a) => a.id),
    animations: animSummary,
    files: {
      featured: 'chibi_isometric.png',
      transparent: `transparent/${base}_chibi_transparent.png`,
      combinedAtlas: `spritesheet/${base}_chibi_all_atlas.png`,
      combinedAtlasJson: `spritesheet/${base}_chibi_all_atlas.json`,
      ...(extras.length ? { optionalPromoArtwork: extras.map((e) => `extras/${e.name}`) } : {}),
    },
  };
  root.file('metadata/metadata.json', JSON.stringify(metadata, null, 2));

  return {
    heroBlob: heroShadowBlob,
    transparentBlob: heroTransparentBlob,
    masterBlob,
    metadata,
    extrasCount: extras.length,
    frameCount: totalFrames,
    animCount: animSpecs.length,
  };
}

export async function exportChibiPack(opts) {
  if (!window.JSZip) throw new Error('ZIP library did not load.');
  if (!opts.stage?.model) throw new Error('Load a 3D model first.');
  const base = slug(opts.modelName || 'character');
  const zip = new window.JSZip();
  const root = zip.folder(`${base}_chibi_pack`);
  const built = await populateChibiFolder(root, opts);
  opts.onProgress?.(0.95, 'Writing Chibi Character Pack ZIP…');
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  opts.onProgress?.(1, 'Ready');
  return {
    ...built,
    zipBlob,
    fileName: `${base}_chibi_isometric_pack.zip`,
  };
}
