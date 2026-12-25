/**
 * Side-View Pixel Sprite → True 30° Isometric Converter + Dedicated Pixel Art Generator
 *
 * Pure browser-local pixel-art pipeline:
 * - Zero blurring / zero anti-aliasing (binary alpha, nearest-neighbour integer scaling only)
 * - Exact original palette preservation + consistent top-left shading across all 4 angles
 * - True 30° / 2:1 ground-diamond isometric projection for 4 cardinal directions (N, S, E, W)
 * - Idle & Walk animation cycles, Transparent or Solid Black (#000000) background
 * - PNG, 4-Direction Sprite Sheet PNG, Animated GIF, and full ZIP + JSON atlas exports
 */
import { encodeGif } from './gif.js';
import { slug } from './frames.js';

export const PIXEL_DIRS = ['s', 'w', 'n', 'e'];
export const PIXEL_DIR_LABELS = { s: 'S', w: 'W', n: 'N', e: 'E' };
export const PIXEL_ANIMS = ['idle', 'walk'];
export const PIXEL_SIZES = [32, 48, 64, 96, 128, 192, 256, 512];

const HEX_CACHE = new Map();

export function hexToRgba(hex) {
  if (HEX_CACHE.has(hex)) return HEX_CACHE.get(hex);
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  const res = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  HEX_CACHE.set(hex, res);
  return res;
}

export function rgbaToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function colorDistSq(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr * 2 + dg * dg * 4 + db * db * 3;
}

function luma(c) {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

/** Deterministic PRNG (Mulberry32) for repeatable pixel art generation. */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

// ============================================================================
// Pixel Grid helpers (pure, works in both Browser and Node unit tests!)
// ============================================================================

export function createGrid(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function getPixel(grid, x, y) {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return [0, 0, 0, 0];
  const i = (y * grid.width + x) * 4;
  return [grid.data[i], grid.data[i + 1], grid.data[i + 2], grid.data[i + 3]];
}

export function setPixel(grid, x, y, rgba) {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return;
  const i = (y * grid.width + x) * 4;
  grid.data[i] = rgba[0];
  grid.data[i + 1] = rgba[1];
  grid.data[i + 2] = rgba[2];
  grid.data[i + 3] = rgba[3];
}

/** Parse a compact ASCII art sprite + hex palette map into a crisp PixelGrid. */
export function parseAsciiSprite(rows, paletteMap) {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const grid = createGrid(width, height);
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const hex = paletteMap[ch];
      if (!hex) continue;
      setPixel(grid, x, y, hexToRgba(hex));
    }
  }
  return grid;
}

/** Auto-strip solid corner background if the image has opaque corners, returning crisp binary alpha. */
export function normalizeSideSprite(grid, { autoKeyBg = true, maxDim = 32 } = {}) {
  const { width: sw, height: sh, data } = grid;
  const clean = createGrid(sw, sh);

  // Detect corner background colour if all 4 corners are opaque and near-identical
  let keyBg = null;
  if (autoKeyBg && sw >= 4 && sh >= 4) {
    const corners = [
      getPixel(grid, 0, 0),
      getPixel(grid, sw - 1, 0),
      getPixel(grid, 0, sh - 1),
      getPixel(grid, sw - 1, sh - 1),
    ];
    const opaqueCorners = corners.filter((c) => c[3] >= 128);
    if (opaqueCorners.length >= 3) {
      const base = opaqueCorners[0];
      const match = opaqueCorners.every((c) => colorDistSq(c, base) <= 900);
      if (match) keyBg = base;
    }
  }

  // Copy pixels with binary alpha (zero anti-aliasing halo)
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const p = getPixel(grid, x, y);
      if (p[3] < 128) continue;
      if (keyBg && colorDistSq(p, keyBg) <= 600) continue;
      setPixel(clean, x, y, [p[0], p[1], p[2], 255]);
    }
  }

  // If image is a horizontal sprite strip (width > 1.8 * height), crop first clean non-empty cell
  let cropX0 = 0, cropX1 = sw - 1;
  if (sw >= sh * 1.8) {
    // Find first empty vertical column after first non-empty pixels
    let seenInk = false;
    let firstInkX = 0;
    for (let x = 0; x < sw; x++) {
      let colHasInk = false;
      for (let y = 0; y < sh; y++) {
        if (clean.data[(y * sw + x) * 4 + 3] >= 128) { colHasInk = true; break; }
      }
      if (colHasInk && !seenInk) { seenInk = true; firstInkX = x; }
      else if (!colHasInk && seenInk && x - firstInkX >= Math.floor(sh * 0.35)) {
        cropX0 = firstInkX;
        cropX1 = x - 1;
        break;
      }
    }
  }

  // Tight bounding box around opaque pixels
  let minX = cropX1, maxX = cropX0, minY = sh - 1, maxY = 0;
  let any = false;
  for (let y = 0; y < sh; y++) {
    for (let x = cropX0; x <= cropX1; x++) {
      if (clean.data[(y * sw + x) * 4 + 3] >= 128) {
        any = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!any) return createGrid(16, 16);

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const scale = Math.max(bw, bh) > maxDim ? maxDim / Math.max(bw, bh) : 1;
  const dw = Math.max(4, Math.round(bw * scale));
  const dh = Math.max(4, Math.round(bh * scale));
  const out = createGrid(dw, dh);

  // Strict nearest-neighbour sampling — zero interpolation or colour blending!
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(maxY, minY + Math.floor((y + 0.5) / scale));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(maxX, minX + Math.floor((x + 0.5) / scale));
      const p = getPixel(clean, sx, sy);
      if (p[3] >= 128) setPixel(out, x, y, [p[0], p[1], p[2], 255]);
    }
  }
  return out;
}

/** Extract exact unique opaque palette from a PixelGrid. */
export function extractPalette(grid) {
  const map = new Map();
  const d = grid.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    const entry = map.get(key);
    if (entry) entry.count++;
    else map.set(key, { rgba: [d[i], d[i + 1], d[i + 2], 255], hex: rgbaToHex(d[i], d[i + 1], d[i + 2]), count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Find the darkest outline colour from the palette (preserving original aesthetic). */
function pickOutlineColor(palette) {
  if (!palette.length) return [18, 16, 24, 255];
  let darkest = palette[0].rgba;
  let minL = luma(darkest);
  for (const p of palette) {
    const l = luma(p.rgba);
    if (l < minL) { minL = l; darkest = p.rgba; }
  }
  // If sprite already has a dark outline tone (luma < 68), reuse it verbatim!
  if (minL < 68) return darkest;
  // Otherwise darken the darkest palette colour cleanly so hue harmony is kept
  return [
    Math.max(10, Math.round(darkest[0] * 0.35)),
    Math.max(10, Math.round(darkest[1] * 0.35)),
    Math.max(14, Math.round(darkest[2] * 0.38)),
    255,
  ];
}

/**
 * Shade a pixel cleanly for top-left 30° isometric lighting while respecting original palette!
 * - `mode`: 'lit' (top/left-facing), 'base' (neutral), 'shade' (right/shadowed face)
 * When preserveExactPalette is true, snaps to the closest matching darker/lighter tone already in
 * the sprite's own palette whenever a harmonious shade exists — otherwise applies clean discrete shading.
 */
function shadeForFace(rgba, mode, palette, preserveExactPalette = true) {
  if (mode === 'base') return rgba;
  const origL = luma(rgba);
  // Keep very dark outlines unchanged so outlines stay crisp everywhere
  if (origL < 42) return rgba;

  const mult = mode === 'lit' ? 1.12 : 0.80;
  const target = [
    Math.min(255, Math.round(rgba[0] * mult)),
    Math.min(255, Math.round(rgba[1] * mult)),
    Math.min(255, Math.round(rgba[2] * mult)),
    255,
  ];

  if (!preserveExactPalette || palette.length < 3) return target;

  // Snap to an existing palette colour if it moves in the right luminance direction & stays hue-close
  let best = null;
  let bestScore = Infinity;
  for (const entry of palette) {
    const c = entry.rgba;
    const cl = luma(c);
    if (mode === 'lit' && cl <= origL + 4) continue;
    if (mode === 'shade' && cl >= origL - 4) continue;
    const d = colorDistSq(c, target);
    if (d < bestScore) { bestScore = d; best = c; }
  }
  // Only adopt palette match if it is genuinely within the same colour ramp (no wild colour clash!)
  if (best && bestScore < 6500) return best;
  return preserveExactPalette ? rgba : target;
}

// ============================================================================
// 2.5D Voxel Builder + True 30° Isometric Projector (4 dirs + Idle/Walk)
// ============================================================================

/**
 * Converts a normalized side-view pixel sprite into a symmetric 3D pixel voxel volume.
 * Voxels store { x, y, z, rgba, part } in sprite-pixel units:
 *  - x: forward/back (positive = facing right in original side-view)
 *  - y: height up from feet (0 = ground)
 *  - z: left/right depth across character thickness (0 = centerline)
 */
export function buildVoxelVolumeFromSideSprite(sideGrid) {
  const { width: w, height: h } = sideGrid;

  // Detect outer-edge dark 2D outline pixels (luma < 58 and adjacent to transparency).
  // Extruding a 2D silhouette's outer black border into 3D creates a black curtain across the
  // character's front/back when rotated in isometric space; we strip outer 2D border pixels
  // before 3D extrusion and let the 30° iso renderer draw a crisp 1px silhouette outline instead!
  const isOuterOutline = (x, y, rgba) => {
    if (rgba[3] < 128) return false;
    if (luma(rgba) >= 58) return false;
    const touchesEmpty =
      getPixel(sideGrid, x - 1, y)[3] < 128 ||
      getPixel(sideGrid, x + 1, y)[3] < 128 ||
      getPixel(sideGrid, x, y - 1)[3] < 128 ||
      getPixel(sideGrid, x, y + 1)[3] < 128;
    return touchesEmpty;
  };

  // Build interior-only grid (still preserves inner dark details like eyes & visor slits!)
  const interior = createGrid(w, h);
  let interiorCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = getPixel(sideGrid, x, y);
      if (p[3] < 128) continue;
      if (isOuterOutline(x, y, p)) continue;
      setPixel(interior, x, y, p);
      interiorCount++;
    }
  }
  const src = interiorCount >= 12 ? interior : sideGrid;

  // Find horizontal torso centre (median x of opaque interior pixels across middle rows)
  const xs = [];
  for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.72); y++) {
    for (let x = 0; x < w; x++) {
      if (getPixel(src, x, y)[3] >= 128) xs.push(x);
    }
  }
  xs.sort((a, b) => a - b);
  const centerX = xs.length ? xs[Math.floor(xs.length / 2)] : (w - 1) / 2;

  // Estimate body half-width per row
  const rowSpan = new Array(h).fill(null);
  for (let y = 0; y < h; y++) {
    let minX = w, maxX = -1;
    for (let x = 0; x < w; x++) {
      if (getPixel(src, x, y)[3] >= 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    if (maxX >= minX) rowSpan[y] = { minX, maxX, span: maxX - minX + 1 };
  }

  const bodyHalfWidth = Math.max(2, Math.round(w * 0.24));
  const voxels = [];

  for (let sy = 0; sy < h; sy++) {
    const info = rowSpan[sy];
    if (!info) continue;
    const ny = sy / Math.max(1, h - 1); // 0 = top of head, 1 = bottom of feet
    const vy = (h - 1) - sy; // 0 = feet, h-1 = top

    for (let sx = info.minX; sx <= info.maxX; sx++) {
      const rgba = getPixel(src, sx, sy);
      if (rgba[3] < 128) continue;

      const rx = sx - centerX;
      const absRx = Math.abs(rx);
      const isProtruding = absRx > bodyHalfWidth + 1;

      let part = 'torso';
      let zSlots = [];

      if (ny < 0.36) {
        part = 'head';
        if (isProtruding) {
          zSlots = [0];
        } else {
          const r = Math.max(1, Math.round(bodyHalfWidth * 0.85));
          const halfZ = Math.max(1, Math.round(Math.sqrt(Math.max(0, r * r - rx * rx * 0.55))));
          const capped = Math.min(halfZ, Math.max(2, Math.round(h * 0.12)));
          for (let z = -capped; z <= capped; z++) zSlots.push(z);
        }
      } else if (ny < 0.72) {
        part = isProtruding ? 'weapon' : 'torso';
        if (isProtruding) {
          const sideZ = rx > 0 ? Math.max(2, Math.round(bodyHalfWidth * 0.65)) : -Math.max(1, Math.round(bodyHalfWidth * 0.45));
          zSlots = [sideZ, sideZ + (rx > 0 ? 1 : -1)];
        } else {
          const halfZ = Math.min(Math.max(2, Math.round(h * 0.14)), Math.max(1, Math.round((info.span * 0.42) * Math.max(0.5, 1 - (absRx / (bodyHalfWidth + 2)) * 0.45))));
          for (let z = -halfZ; z <= halfZ; z++) zSlots.push(z);
        }
      } else {
        const legOffset = Math.max(1, Math.round(h * 0.08));
        const legThick = Math.max(1, Math.round(h * 0.05));
        if (isProtruding) {
          part = 'weapon';
          zSlots = [legOffset + 1];
        } else {
          for (let dz = 0; dz < legThick; dz++) {
            voxels.push({ x: rx, y: vy, z: -(legOffset + dz), rgba, part: 'legL', nx: rx, ny });
            voxels.push({ x: rx, y: vy, z: +(legOffset + dz), rgba, part: 'legR', nx: rx, ny });
          }
          continue;
        }
      }

      for (const z of zSlots) {
        voxels.push({ x: rx, y: vy, z, rgba, part, nx: rx, ny });
      }
    }
  }

  return { voxels, width: w, height: h };
}

/**
 * Render one crisp 30° true isometric frame for a given direction ('s'|'w'|'n'|'e'),
 * animation ('idle'|'walk'), and frameIndex (0..3).
 *
 * Output is a PixelGrid of exact `size × size` pixels with:
 * - Zero blurring / zero anti-aliasing
 * - Binary alpha (0 or 255)
 * - True 2:1 isometric ground projection aligned to tile bottom-center
 * - Optional crisp 2:1 diamond ground shadow
 * - Transparent or Solid Black (#000000) background
 */
export function renderIsoPixelFrame(sideGrid, options = {}) {
  const {
    dir = 's',
    anim = 'idle',
    frameIndex = 0,
    size = 64,
    background = 'transparent', // 'transparent' | 'black'
    shadow = true,
    outline = true,
    preservePalette = true,
    volume: prebuiltVolume = null,
    palette: prebuiltPalette = null,
  } = options;

  const palette = prebuiltPalette || extractPalette(sideGrid);
  const volume = prebuiltVolume || buildVoxelVolumeFromSideSprite(sideGrid);
  const outlineCol = pickOutlineColor(palette);

  // Determine logical pixel working resolution (crisp integer upscale factor into `size`)
  const targetLogical = Math.max(24, Math.min(40, Math.round(Math.max(sideGrid.width, sideGrid.height) * 1.45)));
  const upscale = Math.max(1, Math.floor(size / targetLogical));
  const lw = Math.floor(size / upscale);
  const lh = Math.floor(size / upscale);

  const work = createGrid(lw, lh);
  const depthBuf = new Float32Array(lw * lh).fill(-1e9);

  // Direction yaw around Y axis (aligned to 30° isometric tile axes!):
  // S = front-right (+X forward facing viewer-right, +Z facing viewer-left)
  // W = front-left, N = back-left, E = back-right
  const dirRot = {
    s: { xx: 1, xz: 0, zx: 0, zz: 1 },
    w: { xx: 0, xz: -1, zx: 1, zz: 0 },
    n: { xx: -1, xz: 0, zx: 0, zz: -1 },
    e: { xx: 0, xz: 1, zx: -1, zz: 0 },
  }[dir] || { xx: 1, xz: 0, zx: 0, zz: 1 };

  // Animation offsets (4-frame loop for both Idle and Walk)
  const f = ((frameIndex % 4) + 4) % 4;
  let bodyBob = 0;
  let legLShift = 0;
  let legRShift = 0;
  let legLLift = 0;
  let legRLift = 0;
  let weaponBob = 0;

  if (anim === 'idle') {
    bodyBob = (f === 1 || f === 2) ? 1 : 0;
    weaponBob = f === 2 ? 1 : 0;
  } else if (anim === 'walk') {
    // Classic 4-frame RPG walk cycle: contact L, passing, contact R, passing
    if (f === 0) { legLShift = 1.6; legRShift = -1.4; legLLift = 1; bodyBob = 0; weaponBob = -0.6; }
    if (f === 1) { legLShift = 0.2; legRShift = -0.2; bodyBob = 1; weaponBob = 0; }
    if (f === 2) { legLShift = -1.4; legRShift = 1.6; legRLift = 1; bodyBob = 0; weaponBob = 0.6; }
    if (f === 3) { legLShift = -0.2; legRShift = 0.2; bodyBob = 1; weaponBob = 0; }
  }

  // Fit scale from voxel space into logical pixel buffer with generous padding for 1px outline & shadow
  const isoHeightUnits = volume.height * 1.12 + volume.width * 0.45;
  const isoWidthUnits = volume.width * 1.35 + 4;
  const availH = lh - 6;
  const availW = lw - 6;
  const vScale = Math.min(availH / Math.max(1, isoHeightUnits), availW / Math.max(1, isoWidthUnits));

  const footY = lh - 4;
  const centerX = Math.floor(lw / 2);

  // 1. Optional crisp 2:1 isometric ground shadow diamond at character feet
  const shadowMask = new Uint8Array(lw * lh);
  if (shadow) {
    const radX = Math.max(3, Math.round(volume.width * 0.42 * vScale));
    const radY = Math.max(2, Math.round(radX * 0.5)); // exact 2:1 diamond!
    for (let dy = -radY; dy <= radY; dy++) {
      for (let dx = -radX; dx <= radX; dx++) {
        if ((dx * dx) / (radX * radX) + (dy * dy) / (radY * radY) <= 1.0) {
          const px = centerX + dx;
          const py = footY + dy;
          if (px >= 0 && px < lw && py >= 0 && py < lh) {
            shadowMask[py * lw + px] = 1;
          }
        }
      }
    }
  }

  // 2. Project voxels with true 30° isometric (2:1 ground plane) + painter/Z-buffer
  for (const v of volume.voxels) {
    let lx = v.x;
    let ly = v.y;
    const lz = v.z;

    if (v.part === 'legL') {
      lx += legLShift;
      ly += legLLift;
    } else if (v.part === 'legR') {
      lx += legRShift;
      ly += legRLift;
    } else if (v.part === 'weapon') {
      lx += weaponBob;
      ly += bodyBob;
    } else {
      ly += bodyBob;
    }

    // Rotate around Y for direction N/S/E/W
    const rx = lx * dirRot.xx + lz * dirRot.xz;
    const rz = lx * dirRot.zx + lz * dirRot.zz;

    // True 30° / 2:1 isometric orthographic projection:
    // +rx goes down-right, +rz goes down-left, +ly goes straight up
    const sx = Math.round(centerX + (rx - rz) * 0.866 * vScale);
    const sy = Math.round(footY - ly * 1.04 * vScale + (rx + rz) * 0.433 * vScale);

    // Depth towards camera (larger = closer to viewer)
    const camDepth = (rx + rz) * 10 + ly * 0.15;

    // Consistent top-left lighting across all 4 angles:
    // Screen-left pixels (rx - rz < 0) & upper head/shoulder rim get 'lit',
    // Screen-right side (rx - rz > 1.2) gets 'shade'.
    const screenXRel = rx - rz;
    let lightMode = 'base';
    if (screenXRel < -1.0 || v.y >= volume.height - 2) lightMode = 'lit';
    else if (screenXRel > 1.2) lightMode = 'shade';

    const col = shadeForFace(v.rgba, lightMode, palette, preservePalette);

    // Stamp voxel (with 1px vertical coverage if vScale >= 1.15 to avoid pinhole gaps)
    const stamps = vScale >= 1.15 ? [[0, 0], [0, -1]] : [[0, 0]];
    for (const [ox, oy] of stamps) {
      const px = sx + ox;
      const py = sy + oy;
      if (px < 1 || px >= lw - 1 || py < 1 || py >= lh - 1) continue;
      const idx = py * lw + px;
      if (camDepth >= depthBuf[idx]) {
        depthBuf[idx] = camDepth;
        setPixel(work, px, py, col);
      }
    }
  }

  // 3. Optional crisp 1px pixel-art silhouette outline (4-neighbour, zero AA)
  if (outline) {
    const toOutline = [];
    for (let y = 1; y < lh - 1; y++) {
      for (let x = 1; x < lw - 1; x++) {
        if (work.data[(y * lw + x) * 4 + 3] >= 128) continue;
        const n = work.data[((y - 1) * lw + x) * 4 + 3] >= 128;
        const s = work.data[((y + 1) * lw + x) * 4 + 3] >= 128;
        const w = work.data[(y * lw + (x - 1)) * 4 + 3] >= 128;
        const e = work.data[(y * lw + (x + 1)) * 4 + 3] >= 128;
        if (n || s || w || e) toOutline.push([x, y]);
      }
    }
    for (const [x, y] of toOutline) {
      setPixel(work, x, y, outlineCol);
    }
  }

  // 4. Composite onto final `size × size` output with exact integer nearest-neighbour upscale
  const out = createGrid(size, size);
  const bgBlack = background === 'black';
  const shadowRgba = bgBlack ? [12, 12, 16, 255] : [10, 12, 18, 255];

  if (bgBlack) {
    for (let i = 0; i < out.data.length; i += 4) {
      out.data[i] = 0; out.data[i + 1] = 0; out.data[i + 2] = 0; out.data[i + 3] = 255;
    }
  }

  const offX = Math.floor((size - lw * upscale) / 2);
  const offY = Math.floor((size - lh * upscale) / 2);

  for (let y = 0; y < lh; y++) {
    for (let x = 0; x < lw; x++) {
      const p = getPixel(work, x, y);
      let drawCol = null;
      if (p[3] >= 128) {
        drawCol = p;
      } else if (shadow && shadowMask[y * lw + x]) {
        // Crisp 50% Bayer checkerboard dither shadow when transparent so alpha stays 100% binary (no semi-transparent blur!)
        if ((x + y) % 2 === 0) drawCol = shadowRgba;
      }
      if (!drawCol) continue;

      for (let uy = 0; uy < upscale; uy++) {
        for (let ux = 0; ux < upscale; ux++) {
          setPixel(out, offX + x * upscale + ux, offY + y * upscale + uy, drawCol);
        }
      }
    }
  }

  return out;
}

// ============================================================================
// Built-in Crisp Side-View Starter Sprites (24×24 exact pixel art)
// ============================================================================

export const SAMPLE_SIDE_SPRITES = [
  {
    id: 'knight',
    name: 'Gilded Knight',
    grid: parseAsciiSprite([
      '........oooo............',
      '.......oGGGGoo..........',
      '......oGGgggGGo.........',
      '......oGSSSSSGo.........',
      '.....oSSssssSSo.........',
      '.....oSskkkkSSo.........',
      '.....oSSssssSSo...o.....',
      '......oSGGGGSo...oWo....',
      '.....ooBBBBBBoo..oWo....',
      '....oBBoBBBBooBo.oWo....',
      '....oBoBGGGGBoBo.oWo....',
      '...oRRoBBBBBBooBo.oWo...',
      '...oRRoBBBBBBooGo.oWo...',
      '...oRo.oGGGGoo.oGooGo...',
      '...oRo.oBBBBBo..ooGo....',
      '....oo.oBbbBBo...oo.....',
      '.......oBbbBBo..........',
      '.......oSSoSSo..........',
      '.......oSSoSSo..........',
      '......oSSo.oSSo.........',
      '......oGGoo.oGGo........',
      '......oooo..oooo........',
    ], {
      o: '#12101a',
      G: '#e8bd5a',
      g: '#a67b24',
      S: '#cfd6e3',
      s: '#8a95aa',
      k: '#1f2636',
      B: '#384664',
      b: '#242e45',
      R: '#b83232',
      W: '#f1f5ff',
    }),
  },
  {
    id: 'cyberbot',
    name: 'BenchBot Pixel',
    grid: parseAsciiSprite([
      '.........oo.............',
      '........oCCo............',
      '.......oSSSSo...........',
      '......oSSssSSo..........',
      '.....oSSkkkkSSo.........',
      '.....oSkCCcCkSo.........',
      '.....oSSkkkkSSo.........',
      '......oSssssSo..........',
      '.....ooDDDDDDoo.........',
      '....oDDoSSSSooDo..oo....',
      '....oDoSCccCSoDo.oCCo...',
      '....oDoSSSSSSoDo.oDDo...',
      '....oDDoDDDDooDoooDo....',
      '.....ooDDDDDDoo.ooo.....',
      '.......oGGGGGo..........',
      '.......oDDDDDo..........',
      '.......oDD.DDo..........',
      '.......oSS.SSo..........',
      '......oDDo.oDDo.........',
      '......oCCo.oCCo.........',
      '......oooo.oooo.........',
    ], {
      o: '#0e1017',
      S: '#e4eaf5',
      s: '#9aa5ba',
      k: '#171c29',
      C: '#45e6ff',
      c: '#188ba8',
      D: '#353b4c',
      G: '#e8bd5a',
    }),
  },
  {
    id: 'ranger',
    name: 'Forest Ranger',
    grid: parseAsciiSprite([
      '.......ooooo............',
      '......oEEEEEoo..........',
      '.....oEEeeeEEEo.........',
      '.....oEeFFFFeEo.........',
      '.....oEeFkkFeEo.........',
      '.....oEeFFFFeEo..o......',
      '......ooLLLLoo...oBo....',
      '....oooEEEEEEo....oBo...',
      '...oCCoEEeeEEoo...oBo...',
      '...oCCoEGGGGEEo...oBo...',
      '...oCo.oEEeeEEo..ooBo...',
      '...oCo.oLLLLLLo.oFBo....',
      '....oo.oEEeeEEo...oBo...',
      '.......oLLLLLo....oBo...',
      '.......oLL.LLo...oBo....',
      '.......oBB.BBo...o......',
      '......oBBo.oBBo.........',
      '......oooo.oooo.........',
    ], {
      o: '#121512',
      E: '#3c9952',
      e: '#256135',
      F: '#f0c095',
      k: '#1d1f24',
      L: '#7a5230',
      B: '#4f321c',
      C: '#2b5e38',
      G: '#e8bd5a',
    }),
  },
];

// ============================================================================
// Standalone Procedural Pixel Art Generator (Prompt + Presets + Palettes)
// ============================================================================

export const PIXEL_PALETTES = {
  auto: null,
  carbonGold: {
    name: 'Carbon Gold',
    outline: '#100e14',
    primary: '#303442',
    primaryDark: '#1c1f29',
    accent: '#e8bd5a',
    accentDark: '#a67b24',
    highlight: '#f7e3a8',
    skin: '#f0c49a',
    trim: '#cfd6e3',
  },
  classicRpg: {
    name: 'Classic RPG',
    outline: '#141220',
    primary: '#3b67b5',
    primaryDark: '#233f75',
    accent: '#e0a93a',
    accentDark: '#9c6c1c',
    highlight: '#eef4ff',
    skin: '#f2c396',
    trim: '#c9413b',
  },
  cyberNeon: {
    name: 'Cyber Neon',
    outline: '#0d0f18',
    primary: '#2c334a',
    primaryDark: '#191d2b',
    accent: '#3be8ff',
    accentDark: '#1685a3',
    highlight: '#d6fbff',
    skin: '#cfd8eb',
    trim: '#ff4fd8',
  },
  forestEmerald: {
    name: 'Forest Emerald',
    outline: '#101712',
    primary: '#3b8c52',
    primaryDark: '#225732',
    accent: '#e2b548',
    accentDark: '#99711f',
    highlight: '#d4f5c4',
    skin: '#edc095',
    trim: '#7d5232',
  },
  crimsonEmber: {
    name: 'Crimson Ember',
    outline: '#170d10',
    primary: '#a62e34',
    primaryDark: '#63191e',
    accent: '#ff9d3b',
    accentDark: '#b35714',
    highlight: '#ffe4a8',
    skin: '#ebbf98',
    trim: '#403842',
  },
  frostSteel: {
    name: 'Frost Steel',
    outline: '#101521',
    primary: '#648ab5',
    primaryDark: '#3b5778',
    accent: '#9ee8ff',
    accentDark: '#4da3c4',
    highlight: '#f2fbff',
    skin: '#f2cbb0',
    trim: '#c5d2e3',
  },
};

export const GENERATOR_PRESETS = [
  { id: 'knight', label: 'Knight', prompt: 'armored gold knight with sword and crest helmet' },
  { id: 'cyber', label: 'Cyber Bot', prompt: 'cyber neon robot with glowing visor and blaster' },
  { id: 'mage', label: 'Mage', prompt: 'arcane wizard mage with pointed hat and glowing staff' },
  { id: 'ranger', label: 'Ranger', prompt: 'emerald forest ranger with hood cape and bow' },
  { id: 'goblin', label: 'Goblin', prompt: 'goblin rogue with pointed ears and dagger' },
  { id: 'chest', label: 'Chest', prompt: 'gold bound wooden treasure chest prop' },
];

function inferPaletteFromPrompt(prompt, selectedPaletteId) {
  if (selectedPaletteId && selectedPaletteId !== 'auto' && PIXEL_PALETTES[selectedPaletteId]) {
    return PIXEL_PALETTES[selectedPaletteId];
  }
  const p = prompt.toLowerCase();
  if (/cyber|neon|bot|robot|mech|sci-?fi|droid|laser/.test(p)) return PIXEL_PALETTES.cyberNeon;
  if (/forest|emerald|elf|ranger|goblin|orc|nature|green|leaf/.test(p)) return PIXEL_PALETTES.forestEmerald;
  if (/fire|flame|crimson|red|demon|ember|lava|warrior|barbarian/.test(p)) return PIXEL_PALETTES.crimsonEmber;
  if (/ice|frost|snow|arctic|blue|knight|paladin|wizard|mage|arcane/.test(p)) return PIXEL_PALETTES.classicRpg;
  return PIXEL_PALETTES.carbonGold;
}

function inferArchetype(prompt) {
  const p = prompt.toLowerCase();
  if (/chest|crate|box|barrel|prop|pillar|crystal|shrine/.test(p)) return 'prop';
  if (/mage|wizard|witch|sorcerer|necromancer|cleric/.test(p)) return 'mage';
  if (/bot|robot|cyber|mech|droid|android/.test(p)) return 'cyber';
  if (/goblin|orc|imp|rogue|thief|assassin/.test(p)) return 'goblin';
  if (/ranger|archer|hunter|elf|scout|hood/.test(p)) return 'ranger';
  return 'knight';
}

/**
 * Procedurally generates a crisp 24×24 side-view pixel sprite (zero AA, 1px dark outline)
 * from a text prompt, palette choice, and numeric seed.
 */
export function generatePixelArtSprite({ prompt = 'gold knight with sword', paletteId = 'auto', seed = 42 } = {}) {
  const rand = mulberry32((seed >>> 0) ^ hashString(prompt + ':' + paletteId));
  const pal = inferPaletteFromPrompt(prompt, paletteId);
  const arch = inferArchetype(prompt);
  const p = prompt.toLowerCase();

  const O = hexToRgba(pal.outline);
  const P = hexToRgba(pal.primary);
  const PD = hexToRgba(pal.primaryDark);
  const A = hexToRgba(pal.accent);
  const AD = hexToRgba(pal.accentDark);
  const H = hexToRgba(pal.highlight);
  const S = hexToRgba(pal.skin);
  const T = hexToRgba(pal.trim);

  const g = createGrid(24, 24);
  const plot = (x, y, c) => setPixel(g, Math.round(x), Math.round(y), c);
  const rect = (x0, y0, w, h, c) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) plot(x, y, c);
    }
  };

  if (arch === 'prop') {
    // Crisp wooden/metal chest or crystal pedestal prop
    const isCrystal = /crystal|gem|shrine|pillar/.test(p);
    if (isCrystal) {
      rect(8, 15, 8, 5, PD);
      rect(9, 15, 6, 4, P);
      rect(10, 6, 4, 9, A);
      rect(11, 5, 2, 9, H);
      plot(11, 4, H);
      rect(9, 10, 1, 5, AD);
      rect(14, 10, 1, 5, AD);
    } else {
      // Treasure chest
      rect(6, 10, 12, 9, T);
      rect(7, 11, 10, 3, P);
      rect(7, 14, 10, 4, PD);
      rect(6, 13, 12, 1, A);
      rect(7, 10, 2, 9, A);
      rect(15, 10, 2, 9, A);
      rect(11, 12, 2, 3, H);
      rect(8, 11, 7, 1, H);
    }
  } else {
    // Humanoid / creature character
    const isShort = arch === 'goblin';
    const headY = isShort ? 7 : 4;
    const torsoY = headY + 6;
    const legY = torsoY + (isShort ? 5 : 6);
    const hasCape = /cape|cloak|robe|mage|ranger/.test(p) || rand() > 0.55;
    const hasStaff = arch === 'mage' || /staff|wand|spear|halberd/.test(p);
    const hasBow = arch === 'ranger' || /bow/.test(p);
    const hasBlaster = arch === 'cyber' || /blaster|gun|laser|rifle/.test(p);
    const hasShield = /shield|buckler|defender/.test(p);

    // Optional cape behind back (left side in side-view)
    if (hasCape) {
      rect(5, torsoY, 3, 8, T);
      rect(4, torsoY + 2, 2, 7, PD);
      plot(5, torsoY + 1, A);
    }

    // Head
    if (arch === 'mage') {
      // Pointed wizard hat
      rect(10, headY - 3, 2, 2, P);
      rect(9, headY - 1, 4, 2, P);
      rect(7, headY + 1, 9, 1, A);
      rect(8, headY + 2, 6, 4, S);
      plot(12, headY + 3, O); // eye
      rect(9, headY + 5, 5, 2, H); // beard
    } else if (arch === 'cyber') {
      // Antenna + boxy visor head
      plot(11, headY - 2, A);
      plot(11, headY - 1, T);
      rect(8, headY, 7, 6, T);
      rect(8, headY, 7, 2, H);
      rect(10, headY + 2, 5, 2, O);
      rect(11, headY + 2, 4, 2, A); // glowing visor
      plot(13, headY + 2, H);
    } else if (arch === 'goblin') {
      // Pointed ears + green/primary goblin head
      rect(8, headY, 6, 5, P);
      rect(6, headY + 1, 2, 2, P); // ear
      plot(5, headY + 1, H);
      plot(12, headY + 2, A); // glowing eye
      rect(9, headY + 4, 4, 1, PD);
    } else if (arch === 'ranger') {
      // Hooded head
      rect(8, headY, 6, 6, P);
      rect(7, headY + 1, 2, 5, PD);
      rect(10, headY + 2, 4, 3, S);
      plot(12, headY + 3, O);
    } else {
      // Knight helmet + plume crest
      rect(9, headY - 2, 4, 2, A);
      plot(8, headY - 1, AD);
      rect(8, headY, 6, 6, T);
      rect(9, headY + 1, 5, 1, H);
      rect(10, headY + 2, 4, 2, O); // visor slit
      plot(12, headY + 2, A);
    }

    // Torso & armour details
    const torsoH = isShort ? 5 : 6;
    rect(8, torsoY, 6, torsoH, P);
    rect(8, torsoY, 2, torsoH, PD); // back shading
    rect(10, torsoY + 1, 3, 2, A); // chest emblem / plate
    rect(8, torsoY + torsoH - 2, 6, 1, AD); // belt
    plot(11, torsoY + torsoH - 2, H); // buckle

    // Shoulder pauldron
    rect(9, torsoY, 4, 2, arch === 'knight' || arch === 'cyber' ? H : P);

    // Legs & boots
    const legH = 22 - legY;
    rect(8, legY, 2, Math.max(3, legH - 1), PD);
    rect(11, legY, 2, Math.max(3, legH - 1), P);
    rect(8, 20, 3, 2, AD);
    rect(11, 20, 3, 2, A);

    // Weapon / hand item (on character front/right side x = 15..19)
    if (hasStaff) {
      rect(16, headY, 1, 16, AD);
      rect(15, headY - 1, 3, 3, A);
      plot(16, headY, H);
      rect(13, torsoY + 2, 3, 1, S); // hand holding staff
    } else if (hasBow) {
      rect(16, headY + 2, 1, 10, T);
      plot(17, headY + 3, T);
      plot(17, headY + 10, T);
      rect(13, torsoY + 2, 3, 1, S);
    } else if (hasBlaster) {
      rect(14, torsoY + 2, 5, 2, PD);
      rect(15, torsoY + 2, 3, 1, T);
      plot(19, torsoY + 2, A); // muzzle glow
    } else {
      // Sword or dagger
      const bladeLen = arch === 'goblin' ? 5 : 9;
      rect(14, torsoY + 2, 3, 1, A); // crossguard
      rect(16, torsoY + 2 - bladeLen, 2, bladeLen, T);
      rect(16, torsoY + 2 - bladeLen, 1, bladeLen, H);
    }

    if (hasShield) {
      rect(13, torsoY + 1, 4, 6, A);
      rect(14, torsoY + 2, 2, 4, P);
    }
  }

  // Crisp 1px dark outline pass (4-neighbour, zero AA)
  const outlinePts = [];
  for (let y = 1; y < g.height - 1; y++) {
    for (let x = 1; x < g.width - 1; x++) {
      if (getPixel(g, x, y)[3] >= 128) continue;
      if (
        getPixel(g, x - 1, y)[3] >= 128 ||
        getPixel(g, x + 1, y)[3] >= 128 ||
        getPixel(g, x, y - 1)[3] >= 128 ||
        getPixel(g, x, y + 1)[3] >= 128
      ) {
        outlinePts.push([x, y]);
      }
    }
  }
  for (const [x, y] of outlinePts) setPixel(g, x, y, O);

  return {
    grid: normalizeSideSprite(g, { autoKeyBg: false, maxDim: 24 }),
    archetype: arch,
    palette: pal,
  };
}

// ============================================================================
// 3D Model Scan → Close 30° Isometric Pixel Art Sprite Engine
// ============================================================================

/**
 * Deterministic K-Means++ palette extractor across an array of raw RGBA grids.
 * Returns up to `maxColors` vibrant, well-separated pixel-art RGBA colours + a dark outline tone.
 */
export function buildUnifiedPixelPalette(rawGrids, maxColors = 12) {
  // Sample foreground opaque pixels into a compact bucket map (5-bit RGB = 32768 buckets)
  const buckets = new Map();
  for (const g of rawGrids) {
    if (!g?.data) continue;
    const d = g.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 160) continue;
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      const key = ((r >> 3) << 10) | ((gr >> 3) << 5) | (b >> 3);
      const cur = buckets.get(key);
      if (cur) {
        cur.r += r; cur.g += gr; cur.b += b; cur.n++;
      } else {
        buckets.set(key, { r, g: gr, b, n: 1 });
      }
    }
  }
  const pts = [...buckets.values()].map((c) => ({
    r: c.r / c.n, g: c.g / c.n, b: c.b / c.n, w: c.n,
  })).sort((a, b) => b.w - a.w);

  if (!pts.length) {
    return {
      colors: [[232, 189, 90, 255], [48, 52, 66, 255]],
      outline: [16, 14, 22, 255],
    };
  }

  const k = Math.min(Math.max(4, maxColors), pts.length);
  // Deterministic farthest-point seeding starting from most dominant bucket
  const centroids = [[pts[0].r, pts[0].g, pts[0].b]];
  while (centroids.length < k) {
    let bestPt = null;
    let bestScore = -1;
    for (let i = 0; i < Math.min(pts.length, 400); i++) {
      const p = pts[i];
      let minD = Infinity;
      for (const c of centroids) {
        const d = colorDistSq([p.r, p.g, p.b], c);
        if (d < minD) minD = d;
      }
      // Weight distance by log(weight) so distinctive accents (eyes, visors, gold trim) always win a slot
      const score = minD * (1 + Math.log2(p.w + 1) * 0.35);
      if (score > bestScore) { bestScore = score; bestPt = p; }
    }
    if (!bestPt) break;
    centroids.push([bestPt.r, bestPt.g, bestPt.b]);
  }

  // 8 iterations of weighted K-Means
  for (let iter = 0; iter < 8; iter++) {
    const acc = centroids.map(() => ({ r: 0, g: 0, b: 0, w: 0 }));
    for (const p of pts) {
      let best = 0, bestD = Infinity;
      for (let ci = 0; ci < centroids.length; ci++) {
        const d = colorDistSq([p.r, p.g, p.b], centroids[ci]);
        if (d < bestD) { bestD = d; best = ci; }
      }
      acc[best].r += p.r * p.w;
      acc[best].g += p.g * p.w;
      acc[best].b += p.b * p.w;
      acc[best].w += p.w;
    }
    for (let ci = 0; ci < centroids.length; ci++) {
      if (acc[ci].w > 0) {
        centroids[ci] = [acc[ci].r / acc[ci].w, acc[ci].g / acc[ci].w, acc[ci].b / acc[ci].w];
      }
    }
  }

  // Slight pixel-art vibrancy boost so 3D PBR lighting pops crisply as 16-bit/32-bit pixel art
  const colors = centroids.map(([r, g, b]) => {
    const avg = (r + g + b) / 3;
    const sat = 1.12;
    const cr = Math.max(0, Math.min(255, Math.round(avg + (r - avg) * sat)));
    const cg = Math.max(0, Math.min(255, Math.round(avg + (g - avg) * sat)));
    const cb = Math.max(0, Math.min(255, Math.round(avg + (b - avg) * sat)));
    return [cr, cg, cb, 255];
  });

  // Derive crisp hue-matched dark silhouette outline colour from darkest centroid
  let darkest = colors[0];
  let minL = luma(darkest);
  for (const c of colors) {
    const l = luma(c);
    if (l < minL) { minL = l; darkest = c; }
  }
  const outline = minL < 42
    ? darkest
    : [
      Math.max(10, Math.round(darkest[0] * 0.28)),
      Math.max(10, Math.round(darkest[1] * 0.28)),
      Math.max(15, Math.round(darkest[2] * 0.34)),
      255,
    ];

  return { colors, outline };
}

/** Computes shared tight foreground bounding box across a set of raw 3D render grids so frames never jitter. */
export function computeSharedCropBounds(rawGrids) {
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  let w = 0, h = 0;
  for (const g of rawGrids) {
    if (!g?.data) continue;
    w = g.width; h = g.height;
    const d = g.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] >= 140) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: Math.max(1, w), h: Math.max(1, h) };
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Pixel-art-safe Fine Sharpener pre-pass on the high-res 3D raw scan (opaque foreground only —
 * never bleeds into transparent background, preventing any anti-aliased fringe or halo).
 */
export function fineSharpenRawGrid(rawGrid, strength = 0.65) {
  if (!rawGrid?.data || strength <= 0) return rawGrid;
  const { width: w, height: h, data: src } = rawGrid;
  const out = createGrid(w, h);
  const dst = out.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = src[idx + 3];
      if (a < 140) continue;

      let sr = 0, sg = 0, sb = 0, n = 0;
      const y0 = Math.max(0, y - 1), y1 = Math.min(h - 1, y + 1);
      const x0 = Math.max(0, x - 1), x1 = Math.min(w - 1, x + 1);
      for (let ny = y0; ny <= y1; ny++) {
        for (let nx = x0; nx <= x1; nx++) {
          if (nx === x && ny === y) continue;
          const ni = (ny * w + nx) * 4;
          if (src[ni + 3] < 140) continue;
          sr += src[ni]; sg += src[ni + 1]; sb += src[ni + 2]; n++;
        }
      }

      if (n === 0) {
        dst[idx] = src[idx]; dst[idx + 1] = src[idx + 1]; dst[idx + 2] = src[idx + 2]; dst[idx + 3] = a;
        continue;
      }
      const mr = sr / n, mg = sg / n, mb = sb / n;
      dst[idx] = Math.max(0, Math.min(255, Math.round(src[idx] + (src[idx] - mr) * strength)));
      dst[idx + 1] = Math.max(0, Math.min(255, Math.round(src[idx + 1] + (src[idx + 1] - mg) * strength)));
      dst[idx + 2] = Math.max(0, Math.min(255, Math.round(src[idx + 2] + (src[idx + 2] - mb) * strength)));
      dst[idx + 3] = a;
    }
  }
  return out;
}

/**
 * Converts a raw 3D orthographic render (`rawGrid`) of the user's loaded model into a crisp,
 * zero-anti-aliasing 30° isometric pixel art sprite matching `sharedPalette`.
 *
 * Uses pixel-art-safe Fine Sharpener + contrast-weighted mode sampling + orphan-pixel cleanup
 * + interior crease accent + selective hue-tinted 1px outline + optional 2:1 dithered ground shadow.
 */
export function stylizeScannedRenderToPixelGrid(rawGrid, sharedPalette, options = {}) {
  const {
    cropBounds = null,
    pixelGridSize = 32, // 16 | 24 | 32 | 48 | 64 | 96 logical pixels
    size = 64,          // 32 .. 512 output pixels
    background = 'transparent',
    shadow = true,
    outline = true,
    sharpener = 'crisp', // 'off' | 'fine' | 'crisp'
  } = options;

  const colors = sharedPalette?.colors || [[232, 189, 90, 255]];
  const outlineCol = sharedPalette?.outline || [16, 14, 22, 255];
  const bounds = cropBounds || computeSharedCropBounds([rawGrid]);

  // Pre-sharpen high-res 3D scan (foreground-only unsharp mask, zero alpha bleed)
  const sharpStrength = sharpener === 'crisp' ? 0.85 : (sharpener === 'fine' ? 0.45 : 0);
  const srcGrid = sharpStrength > 0 ? fineSharpenRawGrid(rawGrid, sharpStrength) : rawGrid;

  // Fit inside logical grid leaving room for crisp 1px outline & 2:1 ground shadow
  const lw = Math.min(size, Math.max(16, pixelGridSize));
  const lh = lw;
  const padTop = outline ? 2 : 1;
  const padBottom = shadow ? 3 : (outline ? 2 : 1);
  const padSide = outline ? 2 : 1;
  const availW = Math.max(8, lw - padSide * 2);
  const availH = Math.max(8, lh - padTop - padBottom);

  const scale = Math.min(availW / bounds.w, availH / bounds.h);
  const destW = Math.max(4, Math.round(bounds.w * scale));
  const destH = Math.max(4, Math.round(bounds.h * scale));
  const destX0 = Math.floor((lw - destW) / 2);
  const destY0 = lh - padBottom - destH; // foot-anchored to tile base!

  const idxGrid = new Int16Array(lw * lh).fill(-1);
  const nearestColorIdx = (r, g, b) => {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < colors.length; i++) {
      const d = colorDistSq([r, g, b], colors[i]);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  };

  // Step A: Contrast-weighted mode-voted block sampling (preserves crisp micro-features like eyes, seams & rims)
  const votes = new Float32Array(colors.length);
  const colorLumas = colors.map((c) => luma(c));
  const meanPaletteLuma = colorLumas.reduce((a, b) => a + b, 0) / Math.max(1, colorLumas.length);
  const boostMicroFeatures = sharpener !== 'off';

  for (let py = 0; py < destH; py++) {
    const sy0 = Math.max(0, Math.floor(bounds.y + (py / destH) * bounds.h));
    const sy1 = Math.min(srcGrid.height, Math.max(sy0 + 1, Math.ceil(bounds.y + ((py + 1) / destH) * bounds.h)));
    for (let px = 0; px < destW; px++) {
      const sx0 = Math.max(0, Math.floor(bounds.x + (px / destW) * bounds.w));
      const sx1 = Math.min(srcGrid.width, Math.max(sx0 + 1, Math.ceil(bounds.x + ((px + 1) / destW) * bounds.w)));

      votes.fill(0);
      let opaque = 0;
      let total = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          total++;
          const i = (sy * srcGrid.width + sx) * 4;
          if (srcGrid.data[i + 3] < 145) continue;
          opaque++;
          const ci = nearestColorIdx(srcGrid.data[i], srcGrid.data[i + 1], srcGrid.data[i + 2]);
          // High-contrast highlights/dark features get subtle extra weight so tiny details stay sharp
          const wgt = boostMicroFeatures
            ? 1 + (Math.abs(colorLumas[ci] - meanPaletteLuma) / 255) * (sharpener === 'crisp' ? 0.55 : 0.30)
            : 1;
          votes[ci] += wgt;
        }
      }
      if (opaque / Math.max(1, total) < 0.38) continue;

      let win = 0, winScore = -1;
      for (let ci = 0; ci < colors.length; ci++) {
        if (votes[ci] > winScore) { winScore = votes[ci]; win = ci; }
      }
      const tx = destX0 + px;
      const ty = destY0 + py;
      if (tx >= 0 && tx < lw && ty >= 0 && ty < lh) idxGrid[ty * lw + tx] = win;
    }
  }

  // Step B: Clean isolated 1px noise specks outside body silhouette
  const cleaned = new Int16Array(idxGrid);
  for (let y = 1; y < lh - 1; y++) {
    for (let x = 1; x < lw - 1; x++) {
      const pos = y * lw + x;
      if (idxGrid[pos] < 0) continue;
      let nCount = 0;
      if (idxGrid[pos - 1] >= 0) nCount++;
      if (idxGrid[pos + 1] >= 0) nCount++;
      if (idxGrid[pos - lw] >= 0) nCount++;
      if (idxGrid[pos + lw] >= 0) nCount++;
      if (nCount === 0) cleaned[pos] = -1;
    }
  }

  // Build logical pixel work grid + optional pixel-art Crisp Rim & Interior Crease accent
  const work = createGrid(lw, lh);
  let footMinX = lw, footMaxX = -1, footMaxY = 0;
  for (let y = 0; y < lh; y++) {
    for (let x = 0; x < lw; x++) {
      const pos = y * lw + x;
      const ci = cleaned[pos];
      if (ci < 0) continue;
      let col = colors[ci];

      if (sharpener !== 'off') {
        const curL = colorLumas[ci];
        const topEmpty = y === 0 || cleaned[pos - lw] < 0;
        const leftEmpty = x === 0 || cleaned[pos - 1] < 0;
        // 1px Top-Left rim light accent on lit upper edges (crisp studio highlight)
        if ((topEmpty || leftEmpty) && curL >= 42) {
          const boost = sharpener === 'crisp' ? 1.15 : 1.08;
          col = [
            Math.min(255, Math.round(col[0] * boost + 4)),
            Math.min(255, Math.round(col[1] * boost + 4)),
            Math.min(255, Math.round(col[2] * boost + 2)),
            255,
          ];
        } else if (sharpener === 'crisp' && x < lw - 1 && y < lh - 1) {
          // Subtle interior crease darkening where an adjacent material boundary drops sharply
          const rIdx = cleaned[pos + 1];
          const dIdx = cleaned[pos + lw];
          const maxJump = Math.max(
            rIdx >= 0 ? Math.abs(colorLumas[rIdx] - curL) : 0,
            dIdx >= 0 ? Math.abs(colorLumas[dIdx] - curL) : 0
          );
          if (maxJump >= 48 && curL < 145) {
            col = [
              Math.max(8, Math.round(col[0] * 0.84)),
              Math.max(8, Math.round(col[1] * 0.84)),
              Math.max(10, Math.round(col[2] * 0.86)),
              255,
            ];
          }
        }
      }

      setPixel(work, x, y, col);
      if (y > footMaxY) footMaxY = y;
    }
  }
  for (let y = Math.max(0, footMaxY - 3); y <= footMaxY; y++) {
    for (let x = 0; x < lw; x++) {
      if (cleaned[y * lw + x] >= 0) {
        if (x < footMinX) footMinX = x;
        if (x > footMaxX) footMaxX = x;
      }
    }
  }

  // Step C: Crisp 1px 4-neighbour silhouette outline (selective hue-tinted "sel-out" when sharpener active!)
  if (outline) {
    const pts = [];
    for (let y = 1; y < lh - 1; y++) {
      for (let x = 1; x < lw - 1; x++) {
        if (cleaned[y * lw + x] >= 0) continue;
        const nIdx = cleaned[(y - 1) * lw + x];
        const sIdx = cleaned[(y + 1) * lw + x];
        const wIdx = cleaned[y * lw + (x - 1)];
        const eIdx = cleaned[y * lw + (x + 1)];
        const adj = nIdx >= 0 ? nIdx : (wIdx >= 0 ? wIdx : (eIdx >= 0 ? eIdx : sIdx));
        if (adj >= 0) {
          if (sharpener !== 'off') {
            // Selective outline: deep hue-matched tone derived from adjacent pixel (refined high-res edge)
            const ac = colors[adj];
            const mult = sharpener === 'crisp' ? 0.24 : 0.28;
            pts.push([x, y, [
              Math.max(8, Math.round(ac[0] * mult)),
              Math.max(8, Math.round(ac[1] * mult)),
              Math.max(12, Math.round(ac[2] * (mult + 0.04))),
              255,
            ]]);
          } else {
            pts.push([x, y, outlineCol]);
          }
        }
      }
    }
    for (const [x, y, c] of pts) setPixel(work, x, y, c);
  }

  // Step D: Optional crisp 2:1 isometric ground shadow (binary Bayer dither — zero semi-transparent AA!)
  const shadowMask = new Uint8Array(lw * lh);
  if (shadow && footMaxX >= footMinX) {
    const cx = Math.round((footMinX + footMaxX) / 2);
    const cy = Math.min(lh - 2, footMaxY + 1);
    const rx = Math.max(3, Math.round((footMaxX - footMinX + 4) * 0.58));
    const ry = Math.max(2, Math.round(rx * 0.5)); // exact 2:1 isometric ground diamond!
    for (let dy = -ry; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) {
          const px = cx + dx;
          const py = cy + dy;
          if (px >= 0 && px < lw && py >= 0 && py < lh) shadowMask[py * lw + px] = 1;
        }
      }
    }
  }

  // Step E: Exact integer nearest-neighbour upscale into `size × size`
  const out = createGrid(size, size);
  const bgBlack = background === 'black';
  const shadowRgba = bgBlack ? [12, 12, 16, 255] : [10, 12, 18, 255];
  if (bgBlack) {
    for (let i = 0; i < out.data.length; i += 4) {
      out.data[i] = 0; out.data[i + 1] = 0; out.data[i + 2] = 0; out.data[i + 3] = 255;
    }
  }

  const scaleUp = size / lw;
  for (let y = 0; y < size; y++) {
    const ly = Math.min(lh - 1, Math.floor(y / scaleUp));
    for (let x = 0; x < size; x++) {
      const lx = Math.min(lw - 1, Math.floor(x / scaleUp));
      const p = getPixel(work, lx, ly);
      if (p[3] >= 128) {
        setPixel(out, x, y, p);
      } else if (shadow && shadowMask[ly * lw + lx] && ((lx + ly) % 2 === 0)) {
        setPixel(out, x, y, shadowRgba);
      }
    }
  }

  return out;
}

// ============================================================================
// Canvas / Export Helpers (Browser DOM)
// ============================================================================

function gridToCanvas(grid) {
  const c = document.createElement('canvas');
  c.width = grid.width;
  c.height = grid.height;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(grid.data), grid.width, grid.height), 0, 0);
  return c;
}

function drawGridCrisp(canvas, grid, bgMode = 'transparent') {
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (bgMode === 'black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tmp = gridToCanvas(grid);
  // Compute crisp integer scaling to fit display canvas
  const scale = Math.max(1, Math.floor(Math.min(canvas.width / grid.width, canvas.height / grid.height)));
  const dw = grid.width * scale;
  const dh = grid.height * scale;
  const dx = Math.floor((canvas.width - dw) / 2);
  const dy = Math.floor((canvas.height - dh) / 2);
  ctx.drawImage(tmp, 0, 0, grid.width, grid.height, dx, dy, dw, dh);
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}

/** Build a 4-direction × 4-frame crisp sprite sheet canvas (rows = S, W, N, E; cols = frames 0..3). */
export function buildFourDirSheet(sideGrid, opts) {
  const { size = 64, anim = 'walk', background = 'transparent', shadow = true, outline = true, preservePalette = true } = opts;
  const cols = 4;
  const rows = PIXEL_DIRS.length;
  const sheet = createGrid(cols * size, rows * size);
  const palette = extractPalette(sideGrid);
  const volume = buildVoxelVolumeFromSideSprite(sideGrid);

  PIXEL_DIRS.forEach((dir, rIdx) => {
    for (let f = 0; f < cols; f++) {
      const frame = renderIsoPixelFrame(sideGrid, {
        dir, anim, frameIndex: f, size, background, shadow, outline, preservePalette, volume, palette,
      });
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          setPixel(sheet, f * size + x, rIdx * size + y, getPixel(frame, x, y));
        }
      }
    }
  });
  return { sheet, palette };
}

async function exportIsoPixelZip(sideGrid, baseName, opts) {
  const JSZip = window.JSZip;
  if (!JSZip) throw new Error('JSZip not loaded');
  const zip = new JSZip();
  const safe = slug(baseName || 'pixel_iso');
  const palette = extractPalette(sideGrid);
  const volume = buildVoxelVolumeFromSideSprite(sideGrid);
  const { size = 64, background = 'transparent', shadow = true, outline = true, preservePalette = true } = opts;

  const meta = {
    name: safe,
    generator: 'AssetBench Side-View to 30° True Isometric Pixel Sprite Engine',
    projection: '30deg-true-isometric',
    tileRatio: '2:1',
    frameSize: size,
    anchor: { x: Math.floor(size / 2), y: size - Math.max(4, Math.floor(size * 0.08)) },
    background,
    antiAliasing: false,
    palette: palette.map((p) => p.hex),
    directions: PIXEL_DIRS,
    animations: {},
  };

  // Source side-view PNG
  const srcBlob = await canvasToBlob(gridToCanvas(sideGrid));
  zip.file(`source/${safe}_side_source.png`, srcBlob);

  for (const anim of PIXEL_ANIMS) {
    meta.animations[anim] = { frames: 4, fps: anim === 'walk' ? 8 : 4, files: [] };
    const { sheet } = buildFourDirSheet(sideGrid, { size, anim, background, shadow, outline, preservePalette });
    zip.file(`sheets/${safe}_iso30_${anim}_4dir_sheet.png`, await canvasToBlob(gridToCanvas(sheet)));

    for (const dir of PIXEL_DIRS) {
      const gifFrames = [];
      for (let f = 0; f < 4; f++) {
        const frame = renderIsoPixelFrame(sideGrid, {
          dir, anim, frameIndex: f, size, background, shadow, outline, preservePalette, volume, palette,
        });
        const fileName = `frames/${anim}/${safe}_iso30_${anim}_${dir}_${String(f + 1).padStart(2, '0')}.png`;
        zip.file(fileName, await canvasToBlob(gridToCanvas(frame)));
        meta.animations[anim].files.push({ dir, frame: f, file: fileName });
        gifFrames.push(new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height));
      }
      const gifBlob = encodeGif(gifFrames, { delayMs: anim === 'walk' ? 125 : 220 });
      zip.file(`gifs/${safe}_iso30_${anim}_${dir}.gif`, gifBlob);
    }
  }

  zip.file('metadata.json', JSON.stringify(meta, null, 2));
  return zip.generateAsync({ type: 'blob' });
}

// ============================================================================
// UI Wiring: Side-View → 30° Iso Converter + Pixel Art Generator Viewports
// ============================================================================

async function fileToPixelGrid(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    return { width: c.width, height: c.height, data: id.data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function initPixelIsoStudio({ toast = () => {} } = {}) {
  const $ = (id) => document.getElementById(id);
  const sideCard = $('sideIsoCard');
  const genCard = $('pixGenCard');
  if (!sideCard && !genCard) return null;

  // ---------------- State: Side-View → 30° Iso Converter ----------------
  const sideState = {
    name: SAMPLE_SIDE_SPRITES[0].name,
    rawGrid: SAMPLE_SIDE_SPRITES[0].grid,
    normGrid: null,
    volume: null,
    palette: [],
    dir: 's',
    anim: 'walk',
    size: 64,
    background: 'transparent', // 'transparent' | 'black'
    shadow: true,
    outline: true,
    autoKeyBg: true,
    preservePalette: true,
    playing: true,
    frame: 0,
  };

  function rebuildSideSource() {
    sideState.normGrid = normalizeSideSprite(sideState.rawGrid, { autoKeyBg: sideState.autoKeyBg, maxDim: 32 });
    sideState.palette = extractPalette(sideState.normGrid);
    sideState.volume = buildVoxelVolumeFromSideSprite(sideState.normGrid);
    renderSideSourceThumb();
    renderSidePaletteSwatches();
    renderSideDirThumbs();
    renderSideViewport();
  }

  function renderSideSourceThumb() {
    const c = $('sideSrcCanvas');
    if (!c || !sideState.normGrid) return;
    drawGridCrisp(c, sideState.normGrid, 'transparent');
    const lbl = $('sideSrcInfo');
    if (lbl) lbl.textContent = `${sideState.name} · ${sideState.normGrid.width}×${sideState.normGrid.height}px · ${sideState.palette.length} colours`;
  }

  function renderSidePaletteSwatches() {
    const wrap = $('sidePaletteSwatches');
    if (!wrap) return;
    wrap.innerHTML = '';
    sideState.palette.slice(0, 14).forEach((p) => {
      const sw = document.createElement('span');
      sw.className = 'pix-swatch';
      sw.style.background = p.hex;
      sw.title = p.hex;
      wrap.append(sw);
    });
  }

  function renderSideDirThumbs() {
    const wrap = $('sideDirStrip');
    if (!wrap || !sideState.normGrid) return;
    wrap.querySelectorAll('button[data-dir]').forEach((btn) => {
      const d = btn.dataset.dir;
      btn.setAttribute('aria-pressed', String(d === sideState.dir));
      const cv = btn.querySelector('canvas');
      if (cv) {
        const fr = renderIsoPixelFrame(sideState.normGrid, {
          dir: d, anim: sideState.anim, frameIndex: sideState.frame,
          size: 48, background: sideState.background,
          shadow: sideState.shadow, outline: sideState.outline,
          preservePalette: sideState.preservePalette,
          volume: sideState.volume, palette: sideState.palette,
        });
        drawGridCrisp(cv, fr, sideState.background);
      }
    });
  }

  function renderSideViewport() {
    const c = $('sideIsoCanvas');
    if (!c || !sideState.normGrid) return;
    const stage = $('sideIsoStage');
    if (stage) stage.classList.toggle('bg-black', sideState.background === 'black');
    const frame = renderIsoPixelFrame(sideState.normGrid, {
      dir: sideState.dir, anim: sideState.anim, frameIndex: sideState.frame,
      size: sideState.size, background: sideState.background,
      shadow: sideState.shadow, outline: sideState.outline,
      preservePalette: sideState.preservePalette,
      volume: sideState.volume, palette: sideState.palette,
    });
    drawGridCrisp(c, frame, sideState.background);
    const chip = $('sideIsoInfo');
    if (chip) {
      chip.textContent = `30° Iso · ${PIXEL_DIR_LABELS[sideState.dir]} · ${sideState.anim.toUpperCase()} F${sideState.frame + 1}/4 · ${sideState.size}px`;
    }
  }

  // ---------------- State: Dedicated Pixel Art Generator ----------------
  const DEFAULT_MODEL_ANIMS = [
    { id: 'idle', label: 'Idle', source: 'procedural', loop: true },
    { id: 'walk', label: 'Walk', source: 'procedural', loop: true },
    { id: 'run', label: 'Run', source: 'procedural', loop: true },
    { id: 'attack', label: 'Attack', source: 'procedural', loop: false },
    { id: 'jump', label: 'Jump', source: 'procedural', loop: false },
    { id: 'die', label: 'Die', source: 'procedural', loop: false },
  ];

  const genState = {
    sourceMode: 'prompt', // 'scan' (loaded 3D model) | 'prompt'
    prompt: GENERATOR_PRESETS[0].prompt,
    paletteId: 'auto',
    seed: 1042,
    view: 'iso', // 'iso' | 'side'
    dir: 's',
    anim: 'walk',
    size: 64,
    background: 'transparent',
    shadow: true,
    outline: true,
    playing: true,
    frame: 0,
    generatedGrid: null,
    volume: null,
    palette: [],
    archetype: 'knight',
    // 3D Model Multi-Animation Generator state
    scanPixelGrid: 32, // 16 | 24 | 32 | 48 | 64 | 96
    scanColors: 12,    // 8 | 12 | 16 | 24
    scanFrames: 6,     // 4 | 6 | 8 frames per generated animation
    scanFps: 8,        // 6 | 8 | 12 fps playback & GIF speed
    sharpener: 'crisp', // 'off' | 'fine' | 'crisp' — pixel-art-safe fine sharpener
    availableAnims: [...DEFAULT_MODEL_ANIMS],
    selectedAnims: new Set(['idle', 'walk', 'run', 'attack', 'jump', 'die']),
    generating: false,
    scanned: null,     // { modelName, frames: { [animId]: { s:[], w:[], n:[], e:[] } }, animMeta: { [animId]: { label, source, loop, frames } }, sideRaw, bounds, paletteObj, sidePixelGrid }
  };
  let modelScannerFn = null;

  function activeAnimFrameCount() {
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    if (!isScan) return 4;
    const list = genState.scanned.frames[genState.anim]?.[genState.dir];
    if (list?.length) return list.length;
    const firstKey = Object.keys(genState.scanned.frames)[0];
    return genState.scanned.frames[firstKey]?.[genState.dir]?.length || 4;
  }

  function rebuildScannedPalette() {
    if (!genState.scanned) return;
    const allRaw = [];
    for (const animKey of Object.keys(genState.scanned.frames)) {
      for (const dir of PIXEL_DIRS) {
        const list = genState.scanned.frames[animKey]?.[dir] || [];
        for (const g of list) allRaw.push(g);
      }
    }
    if (genState.scanned.sideRaw) allRaw.push(genState.scanned.sideRaw);
    genState.scanned.bounds = computeSharedCropBounds(allRaw);
    genState.scanned.paletteObj = buildUnifiedPixelPalette(allRaw, genState.scanColors);
    genState.scanned.sidePixelGrid = genState.scanned.sideRaw
      ? stylizeScannedRenderToPixelGrid(genState.scanned.sideRaw, genState.scanned.paletteObj, {
        cropBounds: computeSharedCropBounds([genState.scanned.sideRaw]),
        pixelGridSize: genState.scanPixelGrid,
        size: genState.scanPixelGrid,
        background: 'transparent',
        shadow: false,
        outline: true,
        sharpener: genState.sharpener,
      })
      : null;
    if (genState.sourceMode === 'scan') {
      genState.palette = genState.scanned.paletteObj.colors.map((rgba) => ({
        rgba,
        hex: rgbaToHex(rgba[0], rgba[1], rgba[2]),
        count: 1,
      }));
    }
  }

  function renderScannedFrame(anim, dir, frameIndex, outSize) {
    const sc = genState.scanned;
    if (!sc) return null;
    const animBucket = sc.frames[anim] || sc.frames[Object.keys(sc.frames)[0]];
    const list = animBucket?.[dir] || [];
    if (!list.length) return null;
    const raw = list[((frameIndex % list.length) + list.length) % list.length];
    if (!raw) return null;
    return stylizeScannedRenderToPixelGrid(raw, sc.paletteObj, {
      cropBounds: sc.bounds,
      pixelGridSize: genState.scanPixelGrid,
      size: outSize,
      background: genState.background,
      shadow: genState.shadow,
      outline: genState.outline,
      sharpener: genState.sharpener,
    });
  }

  function renderGenAnimChips() {
    const wrap = $('pixGenAnimChips');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const spec of genState.availableAnims) {
      const ready = !!genState.scanned?.frames?.[spec.id];
      const active = genState.sourceMode === 'scan' && genState.anim === spec.id && ready;
      const chip = document.createElement('div');
      chip.className = `pix-anim-chip${ready ? ' is-ready' : ''}${active ? ' is-active' : ''}`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = genState.selectedAnims.has(spec.id);
      cb.title = `Include ${spec.label} when generating animations`;
      cb.onchange = () => {
        if (cb.checked) genState.selectedAnims.add(spec.id);
        else genState.selectedAnims.delete(spec.id);
        syncGenSourceUI();
      };

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.anim = spec.id;
      btn.title = ready
        ? `Preview generated ${spec.label} animation`
        : `${spec.label} (${spec.source === 'clip' ? 'model clip' : 'procedural'}) — click Generate to bake`;
      const dot = document.createElement('i');
      dot.className = 'pix-dot';
      const lbl = document.createElement('span');
      lbl.textContent = spec.label;
      const tag = document.createElement('span');
      tag.className = 'pix-src-tag';
      tag.textContent = spec.source === 'clip' ? 'clip' : 'proc';
      btn.append(dot, lbl, tag);
      btn.onclick = () => {
        if (ready) {
          genState.anim = spec.id;
          genState.frame = 0;
          genState.sourceMode = 'scan';
          genState.view = 'iso';
          setSegPressed($('pixGenViewSeg'), 'iso');
          renderGenAnimChips();
          renderGenDirThumbs();
          renderGenFrameStrip();
          renderGenViewport();
        } else {
          genState.selectedAnims.add(spec.id);
          cb.checked = true;
          runModelAnimScan([spec.id]);
        }
      };

      chip.append(cb, btn);
      wrap.append(chip);
    }
  }

  function renderGenFrameStrip() {
    const strip = $('pixGenFrameStrip');
    const out = $('pixGenFrameOut');
    const n = activeAnimFrameCount();
    if (out) out.textContent = `${(genState.frame % n) + 1}/${n}`;
    if (!strip) return;
    if (strip.childElementCount !== n) {
      strip.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `Pixel frame ${i + 1}`);
        b.onclick = () => {
          genState.playing = false;
          genState.frame = i;
          if ($('pixGenPlayBtn')) $('pixGenPlayBtn').textContent = '▶';
          renderGenFrameStrip();
          renderGenViewport();
        };
        strip.append(b);
      }
    }
    [...strip.children].forEach((b, i) => b.classList.toggle('on', i === (genState.frame % n)));
  }

  function syncGenSourceUI() {
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    setSegPressed($('pixGenSourceSeg'), isScan ? 'scan' : 'prompt');
    const promptWrap = $('pixGenPromptWrap');
    const scanWrap = $('pixGenScanWrap');
    if (promptWrap) promptWrap.hidden = isScan;
    if (scanWrap) scanWrap.hidden = !isScan;
    const status = $('pixGenScanStatus');
    if (status) {
      if (genState.scanned) {
        const animCount = Object.keys(genState.scanned.frames).length;
        status.textContent = `${genState.scanned.modelName} · ${animCount} anim${animCount === 1 ? '' : 's'} baked · ${genState.scanPixelGrid}px · ${genState.scanned.paletteObj.colors.length}c`;
      } else {
        status.textContent = 'Upload or pick a 3D model on stage…';
      }
    }
    const genBtn = $('pixGenScanModelBtn');
    if (genBtn && !genState.generating) {
      const selCount = Math.max(1, genState.selectedAnims.size);
      genBtn.textContent = `⚡ GENERATE ${selCount} PIXEL ANIMATION${selCount === 1 ? '' : 'S'} (${genState.scanFrames}F × 4 DIRS)`;
    }
    const zipBtn = $('pixGenDlZip');
    if (zipBtn) {
      const bakedCount = isScan ? Object.keys(genState.scanned.frames).length : 2;
      zipBtn.textContent = `⬇ ALL ANIMS ZIP (${bakedCount})`;
    }
    const seedEl = $('pixGenSeedOut');
    if (seedEl) {
      seedEl.textContent = isScan ? `${genState.scanned.modelName}` : `#${genState.seed}`;
    }
    renderGenAnimChips();
    renderGenFrameStrip();
  }

  async function runModelAnimScan(explicitIds = null) {
    if (!modelScannerFn) {
      toast('Load a 3D model first', 'Drop a GLB, FBX or OBJ onto the main 3D stage, then generate animations.');
      return;
    }
    if (genState.generating) return;
    const ids = explicitIds?.length
      ? explicitIds
      : [...genState.selectedAnims];
    if (!ids.length) {
      toast('Select at least one animation', 'Tick one or more animation chips first.');
      return;
    }
    genState.generating = true;
    const prog = $('pixGenProgress');
    const bar = $('pixGenProgressBar');
    const txt = $('pixGenProgressText');
    const btn = $('pixGenScanModelBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Generating pixel animations…'; }
    if (prog) prog.hidden = false;
    try {
      await modelScannerFn({
        animIds: ids,
        frameCount: genState.scanFrames,
        silent: false,
        onProgress: (done, total, label) => {
          const pct = Math.round((done / Math.max(1, total)) * 100);
          if (bar) bar.style.width = `${pct}%`;
          if (txt) txt.textContent = `Baking ${label} (${done}/${total})…`;
        },
      });
    } finally {
      genState.generating = false;
      if (btn) btn.disabled = false;
      if (prog) prog.hidden = true;
      syncGenSourceUI();
    }
  }

  function setAvailableModelAnims(specs) {
    if (!Array.isArray(specs) || !specs.length) return;
    genState.availableAnims = specs;
    // Keep previously selected core anims (default Core 6)
    const validIds = new Set(specs.map((s) => s.id));
    for (const id of [...genState.selectedAnims]) {
      if (!validIds.has(id)) genState.selectedAnims.delete(id);
    }
    if (!genState.selectedAnims.size) {
      specs.slice(0, 6).forEach((s) => genState.selectedAnims.add(s.id));
    }
    syncGenSourceUI();
  }

  function applyModelScan(scanData) {
    if (!scanData?.frames) return;
    const mergeIntoExisting = scanData.merge && genState.scanned && genState.scanned.modelName === scanData.modelName;
    const mergedFrames = mergeIntoExisting
      ? { ...genState.scanned.frames, ...scanData.frames }
      : { ...scanData.frames };
    const mergedMeta = mergeIntoExisting
      ? { ...(genState.scanned.animMeta || {}), ...(scanData.animMeta || {}) }
      : { ...(scanData.animMeta || {}) };

    genState.scanned = {
      modelName: scanData.modelName || '3d_model',
      frames: mergedFrames,
      animMeta: mergedMeta,
      sideRaw: scanData.sideRaw || genState.scanned?.sideRaw || null,
      bounds: null,
      paletteObj: null,
      sidePixelGrid: null,
    };
    genState.sourceMode = 'scan';
    const keys = Object.keys(mergedFrames);
    if (scanData.focusAnim && mergedFrames[scanData.focusAnim]) {
      genState.anim = scanData.focusAnim;
    } else if (!mergedFrames[genState.anim] && keys.length) {
      genState.anim = mergedFrames.walk ? 'walk' : keys[0];
    }
    genState.frame = 0;
    rebuildScannedPalette();
    syncGenSourceUI();
    renderGenPaletteSwatches();
    renderGenDirThumbs();
    renderGenViewport();
  }

  function regeneratePixelArt() {
    const res = generatePixelArtSprite({
      prompt: genState.prompt,
      paletteId: genState.paletteId,
      seed: genState.seed,
    });
    genState.generatedGrid = res.grid;
    genState.archetype = res.archetype;
    if (genState.sourceMode !== 'scan') {
      genState.palette = extractPalette(res.grid);
    }
    genState.volume = buildVoxelVolumeFromSideSprite(res.grid);
    syncGenSourceUI();
    renderGenPaletteSwatches();
    renderGenDirThumbs();
    renderGenViewport();
  }

  function renderGenPaletteSwatches() {
    const wrap = $('pixGenSwatches');
    if (!wrap) return;
    wrap.innerHTML = '';
    const list = (genState.sourceMode === 'scan' && genState.scanned?.paletteObj)
      ? genState.scanned.paletteObj.colors.map((c) => ({ hex: rgbaToHex(c[0], c[1], c[2]) }))
      : genState.palette;
    list.slice(0, 16).forEach((p) => {
      const sw = document.createElement('span');
      sw.className = 'pix-swatch';
      sw.style.background = p.hex;
      sw.title = p.hex;
      wrap.append(sw);
    });
  }

  function renderGenDirThumbs() {
    const wrap = $('pixGenDirStrip');
    if (!wrap) return;
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    if (!isScan && !genState.generatedGrid) return;
    wrap.querySelectorAll('button[data-dir]').forEach((btn) => {
      const d = btn.dataset.dir;
      btn.setAttribute('aria-pressed', String(d === genState.dir));
      const cv = btn.querySelector('canvas');
      if (cv) {
        const fr = isScan
          ? renderScannedFrame(genState.anim, d, genState.frame, 48)
          : renderIsoPixelFrame(genState.generatedGrid, {
            dir: d, anim: genState.anim === 'idle' ? 'idle' : 'walk', frameIndex: genState.frame,
            size: 48, background: genState.background,
            shadow: genState.shadow, outline: genState.outline,
            preservePalette: true,
            volume: genState.volume, palette: genState.palette,
          });
        if (fr) drawGridCrisp(cv, fr, genState.background);
      }
    });
  }

  function renderGenViewport() {
    const c = $('pixGenCanvas');
    if (!c) return;
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    if (!isScan && !genState.generatedGrid) return;
    const stage = $('pixGenStage');
    if (stage) stage.classList.toggle('bg-black', genState.background === 'black');

    if (genState.view === 'side') {
      const sideG = isScan ? (genState.scanned.sidePixelGrid || renderScannedFrame('idle', 'e', 0, genState.size)) : genState.generatedGrid;
      if (sideG) drawGridCrisp(c, sideG, genState.background);
      const chip = $('pixGenInfo');
      if (chip) {
        chip.textContent = isScan
          ? `Model Side · ${genState.scanPixelGrid}px · ${genState.scanned.modelName}`
          : `Side-View · ${genState.generatedGrid.width}×${genState.generatedGrid.height}px · ${genState.archetype}`;
      }
      return;
    }

    const nFrames = activeAnimFrameCount();
    const fIdx = ((genState.frame % nFrames) + nFrames) % nFrames;
    const frame = isScan
      ? renderScannedFrame(genState.anim, genState.dir, fIdx, genState.size)
      : renderIsoPixelFrame(genState.generatedGrid, {
        dir: genState.dir, anim: genState.anim === 'idle' ? 'idle' : 'walk', frameIndex: fIdx,
        size: genState.size, background: genState.background,
        shadow: genState.shadow, outline: genState.outline,
        preservePalette: true,
        volume: genState.volume, palette: genState.palette,
      });
    if (frame) drawGridCrisp(c, frame, genState.background);
    const chip = $('pixGenInfo');
    if (chip) {
      const animLabel = isScan
        ? (genState.scanned.animMeta?.[genState.anim]?.label || genState.anim).toUpperCase()
        : genState.anim.toUpperCase();
      chip.textContent = `30° Iso · ${PIXEL_DIR_LABELS[genState.dir]} · ${animLabel} F${fIdx + 1}/${nFrames} · ${genState.size}px`;
    }
    renderGenFrameStrip();
  }

  // ---------------- Wire Side-View Converter DOM Events ----------------
  function setSegPressed(group, val) {
    if (!group) return;
    group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(val))));
  }

  async function handleSideUpload(file) {
    if (!file) return;
    try {
      const grid = await fileToPixelGrid(file);
      sideState.rawGrid = grid;
      sideState.name = file.name.replace(/\.[^.]+$/, '');
      rebuildSideSource();
      toast('Side-view sprite converted', `${sideState.name} → 30° True Isometric (${sideState.palette.length} palette colours preserved)`);
    } catch (err) {
      toast('Could not load pixel sprite', err.message || String(err), 'error');
    }
  }

  const sideFileInput = $('sideFileInput');
  const sideDrop = $('sideDropZone');
  if (sideDrop && sideFileInput) {
    sideDrop.onclick = () => sideFileInput.click();
    sideFileInput.onchange = (e) => {
      const f = e.target.files?.[0];
      e.target.value = '';
      handleSideUpload(f);
    };
    ['dragenter', 'dragover'].forEach((ev) => sideDrop.addEventListener(ev, (e) => { e.preventDefault(); sideDrop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => sideDrop.addEventListener(ev, (e) => { e.preventDefault(); sideDrop.classList.remove('over'); }));
    sideDrop.addEventListener('drop', (e) => {
      const f = e.dataTransfer?.files?.[0];
      if (f) handleSideUpload(f);
    });
  }

  if ($('sideSampleSeg')) {
    $('sideSampleSeg').onclick = (e) => {
      const id = e.target.closest('button')?.dataset.sample;
      const sample = SAMPLE_SIDE_SPRITES.find((s) => s.id === id);
      if (!sample) return;
      sideState.rawGrid = sample.grid;
      sideState.name = sample.name;
      $('sideSampleSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sample === id)));
      rebuildSideSource();
    };
  }

  if ($('sideDirStrip')) {
    $('sideDirStrip').onclick = (e) => {
      const d = e.target.closest('button[data-dir]')?.dataset.dir;
      if (!d) return;
      sideState.dir = d;
      renderSideDirThumbs();
      renderSideViewport();
    };
  }

  if ($('sideAnimSeg')) {
    $('sideAnimSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      sideState.anim = v;
      sideState.frame = 0;
      setSegPressed($('sideAnimSeg'), v);
      renderSideDirThumbs();
      renderSideViewport();
    };
  }

  if ($('sideSizeSeg')) {
    $('sideSizeSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      sideState.size = v;
      setSegPressed($('sideSizeSeg'), v);
      renderSideViewport();
    };
  }

  if ($('sideBgSeg')) {
    $('sideBgSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      sideState.background = v;
      setSegPressed($('sideBgSeg'), v);
      renderSideDirThumbs();
      renderSideViewport();
    };
  }

  if ($('sideShadowChk')) $('sideShadowChk').onchange = (e) => { sideState.shadow = e.target.checked; renderSideDirThumbs(); renderSideViewport(); };
  if ($('sideOutlineChk')) $('sideOutlineChk').onchange = (e) => { sideState.outline = e.target.checked; renderSideDirThumbs(); renderSideViewport(); };
  if ($('sideAutoKeyChk')) $('sideAutoKeyChk').onchange = (e) => { sideState.autoKeyBg = e.target.checked; rebuildSideSource(); };
  if ($('sidePlayBtn')) {
    $('sidePlayBtn').onclick = () => {
      sideState.playing = !sideState.playing;
      $('sidePlayBtn').textContent = sideState.playing ? '❚❚ Pause' : '▶ Play';
    };
  }

  if ($('sideDlPng')) {
    $('sideDlPng').onclick = async () => {
      const frame = renderIsoPixelFrame(sideState.normGrid, {
        dir: sideState.dir, anim: sideState.anim, frameIndex: sideState.frame,
        size: sideState.size, background: sideState.background,
        shadow: sideState.shadow, outline: sideState.outline,
        preservePalette: sideState.preservePalette,
        volume: sideState.volume, palette: sideState.palette,
      });
      const blob = await canvasToBlob(gridToCanvas(frame));
      triggerDownload(blob, `${slug(sideState.name)}_iso30_${sideState.anim}_${sideState.dir}_${sideState.size}px.png`);
      toast('Saved 30° Iso PNG', `${sideState.size}×${sideState.size}px crisp pixel sprite`);
    };
  }

  if ($('sideDlSheet')) {
    $('sideDlSheet').onclick = async () => {
      const { sheet } = buildFourDirSheet(sideState.normGrid, {
        size: sideState.size, anim: sideState.anim, background: sideState.background,
        shadow: sideState.shadow, outline: sideState.outline, preservePalette: sideState.preservePalette,
      });
      const blob = await canvasToBlob(gridToCanvas(sheet));
      triggerDownload(blob, `${slug(sideState.name)}_iso30_${sideState.anim}_4dir_sheet_${sideState.size}px.png`);
      toast('Saved 4-Direction Sprite Sheet', `N, S, E, W × 4 frames (${sheet.width}×${sheet.height}px)`);
    };
  }

  if ($('sideDlGif')) {
    $('sideDlGif').onclick = () => {
      const frames = [];
      for (let f = 0; f < 4; f++) {
        const g = renderIsoPixelFrame(sideState.normGrid, {
          dir: sideState.dir, anim: sideState.anim, frameIndex: f,
          size: sideState.size, background: sideState.background,
          shadow: sideState.shadow, outline: sideState.outline,
          preservePalette: sideState.preservePalette,
          volume: sideState.volume, palette: sideState.palette,
        });
        frames.push(new ImageData(new Uint8ClampedArray(g.data), g.width, g.height));
      }
      const blob = encodeGif(frames, { delayMs: sideState.anim === 'walk' ? 125 : 220 });
      triggerDownload(blob, `${slug(sideState.name)}_iso30_${sideState.anim}_${sideState.dir}.gif`);
      toast('Saved Animated GIF', `${PIXEL_DIR_LABELS[sideState.dir]} · ${sideState.anim}`);
    };
  }

  if ($('sideDlZip')) {
    $('sideDlZip').onclick = async () => {
      try {
        const blob = await exportIsoPixelZip(sideState.normGrid, sideState.name, {
          size: sideState.size, background: sideState.background,
          shadow: sideState.shadow, outline: sideState.outline, preservePalette: sideState.preservePalette,
        });
        triggerDownload(blob, `${slug(sideState.name)}_iso30_pixel_pack.zip`);
        toast('Downloaded 30° Iso Pixel Pack', '4 directions (N/S/E/W) · Idle + Walk PNGs, sheets, GIFs & JSON');
      } catch (err) {
        toast('ZIP export failed', err.message || String(err), 'error');
      }
    };
  }

  // ---------------- Wire Pixel Art Generator DOM Events ----------------
  if ($('pixGenSourceSeg')) {
    $('pixGenSourceSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      if (v === 'scan' && !genState.scanned) {
        runModelAnimScan(['idle', 'walk']);
        return;
      }
      genState.sourceMode = v;
      if (v === 'scan' && genState.scanned) rebuildScannedPalette();
      else genState.palette = extractPalette(genState.generatedGrid);
      syncGenSourceUI();
      renderGenPaletteSwatches();
      renderGenDirThumbs();
      renderGenViewport();
    };
  }

  if ($('pixGenScanModelBtn')) {
    $('pixGenScanModelBtn').onclick = () => runModelAnimScan();
  }

  if ($('pixGenSelectCoreBtn')) {
    $('pixGenSelectCoreBtn').onclick = () => {
      genState.selectedAnims = new Set(['idle', 'walk', 'run', 'attack', 'jump', 'die']);
      syncGenSourceUI();
    };
  }

  if ($('pixGenSelectAllBtn')) {
    $('pixGenSelectAllBtn').onclick = () => {
      genState.selectedAnims = new Set(genState.availableAnims.map((a) => a.id));
      syncGenSourceUI();
    };
  }

  if ($('pixGenFramesSeg')) {
    $('pixGenFramesSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      genState.scanFrames = v;
      setSegPressed($('pixGenFramesSeg'), v);
      syncGenSourceUI();
    };
  }

  if ($('pixGenFpsSeg')) {
    $('pixGenFpsSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      genState.scanFps = v;
      setSegPressed($('pixGenFpsSeg'), v);
    };
  }

  if ($('pixGenPlayBtn')) {
    $('pixGenPlayBtn').onclick = () => {
      genState.playing = !genState.playing;
      $('pixGenPlayBtn').textContent = genState.playing ? '❚❚' : '▶';
    };
  }

  if ($('pixGenGridSeg')) {
    $('pixGenGridSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      genState.scanPixelGrid = v;
      setSegPressed($('pixGenGridSeg'), v);
      if (genState.size < v) {
        genState.size = v;
        setSegPressed($('pixGenSizeSeg'), v);
      }
      if (genState.scanned) {
        rebuildScannedPalette();
        syncGenSourceUI();
        renderGenDirThumbs();
        renderGenViewport();
      }
    };
  }

  if ($('pixGenColorSeg')) {
    $('pixGenColorSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      genState.scanColors = v;
      setSegPressed($('pixGenColorSeg'), v);
      if (genState.scanned) {
        rebuildScannedPalette();
        syncGenSourceUI();
        renderGenPaletteSwatches();
        renderGenDirThumbs();
        renderGenViewport();
      }
    };
  }

  if ($('pixGenSharpSeg')) {
    $('pixGenSharpSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      genState.sharpener = v;
      setSegPressed($('pixGenSharpSeg'), v);
      if (genState.scanned) {
        rebuildScannedPalette();
        renderGenDirThumbs();
        renderGenViewport();
      }
    };
  }

  if ($('pixGenPrompt')) {
    $('pixGenPrompt').value = genState.prompt;
    $('pixGenPrompt').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        genState.sourceMode = 'prompt';
        genState.prompt = e.target.value.trim() || 'gold knight with sword';
        regeneratePixelArt();
      }
    });
  }

  if ($('pixGenBtn')) {
    $('pixGenBtn').onclick = () => {
      genState.sourceMode = 'prompt';
      genState.prompt = $('pixGenPrompt')?.value.trim() || 'gold knight with sword';
      genState.seed = (genState.seed + 137) % 99999;
      regeneratePixelArt();
    };
  }

  if ($('pixGenRandBtn')) {
    $('pixGenRandBtn').onclick = () => {
      genState.sourceMode = 'prompt';
      genState.seed = Math.floor(Math.random() * 99999) + 1;
      genState.prompt = $('pixGenPrompt')?.value.trim() || genState.prompt;
      regeneratePixelArt();
    };
  }

  if ($('pixGenPresets')) {
    $('pixGenPresets').onclick = (e) => {
      const id = e.target.closest('button')?.dataset.preset;
      const preset = GENERATOR_PRESETS.find((pr) => pr.id === id);
      if (!preset) return;
      genState.sourceMode = 'prompt';
      genState.prompt = preset.prompt;
      if ($('pixGenPrompt')) $('pixGenPrompt').value = preset.prompt;
      $('pixGenPresets').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === id)));
      regeneratePixelArt();
    };
  }

  if ($('pixGenPalette')) {
    $('pixGenPalette').onchange = (e) => {
      genState.sourceMode = 'prompt';
      genState.paletteId = e.target.value;
      regeneratePixelArt();
    };
  }

  if ($('pixGenViewSeg')) {
    $('pixGenViewSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      genState.view = v;
      setSegPressed($('pixGenViewSeg'), v);
      renderGenViewport();
    };
  }

  if ($('pixGenDirStrip')) {
    $('pixGenDirStrip').onclick = (e) => {
      const d = e.target.closest('button[data-dir]')?.dataset.dir;
      if (!d) return;
      genState.dir = d;
      genState.view = 'iso';
      setSegPressed($('pixGenViewSeg'), 'iso');
      renderGenDirThumbs();
      renderGenViewport();
    };
  }

  if ($('pixGenAnimSeg')) {
    $('pixGenAnimSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      genState.anim = v;
      genState.frame = 0;
      setSegPressed($('pixGenAnimSeg'), v);
      renderGenDirThumbs();
      renderGenViewport();
    };
  }

  if ($('pixGenSizeSeg')) {
    $('pixGenSizeSeg').onclick = (e) => {
      const v = Number(e.target.closest('button')?.dataset.v);
      if (!v) return;
      genState.size = v;
      setSegPressed($('pixGenSizeSeg'), v);
      renderGenViewport();
    };
  }

  if ($('pixGenBgSeg')) {
    $('pixGenBgSeg').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      genState.background = v;
      setSegPressed($('pixGenBgSeg'), v);
      renderGenDirThumbs();
      renderGenViewport();
    };
  }

  if ($('pixGenSendToIso')) {
    $('pixGenSendToIso').onclick = () => {
      const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
      const srcGrid = isScan ? (genState.scanned.sidePixelGrid || renderScannedFrame('idle', 'e', 0, genState.scanPixelGrid)) : genState.generatedGrid;
      if (!srcGrid) return;
      sideState.rawGrid = srcGrid;
      sideState.name = isScan ? `${genState.scanned.modelName}_pixel` : `${genState.archetype}_${genState.seed}`;
      rebuildSideSource();
      sideCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      sideCard?.classList.add('chibi-pulse');
      setTimeout(() => sideCard?.classList.remove('chibi-pulse'), 1200);
      toast('Sent to Side-View → 30° Iso Converter', `Loaded ${sideState.name}`);
    };
  }

  function buildActiveGenSheet(anim) {
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    if (!isScan) {
      return buildFourDirSheet(genState.generatedGrid, {
        size: genState.size, anim: anim === 'idle' ? 'idle' : 'walk', background: genState.background,
        shadow: genState.shadow, outline: genState.outline, preservePalette: true,
      }).sheet;
    }
    const dirList = genState.scanned.frames[anim] || genState.scanned.frames[Object.keys(genState.scanned.frames)[0]];
    const cols = Math.max(1, dirList?.s?.length || genState.scanFrames);
    const rows = PIXEL_DIRS.length;
    const sheet = createGrid(cols * genState.size, rows * genState.size);
    PIXEL_DIRS.forEach((dir, rIdx) => {
      for (let f = 0; f < cols; f++) {
        const frame = renderScannedFrame(anim, dir, f, genState.size);
        if (!frame) continue;
        for (let y = 0; y < genState.size; y++) {
          for (let x = 0; x < genState.size; x++) {
            setPixel(sheet, f * genState.size + x, rIdx * genState.size + y, getPixel(frame, x, y));
          }
        }
      }
    });
    return sheet;
  }

  async function exportActiveGenZip() {
    const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
    if (!isScan) {
      return exportIsoPixelZip(genState.generatedGrid, `${genState.archetype}_${genState.seed}`, {
        size: genState.size, background: genState.background,
        shadow: genState.shadow, outline: genState.outline, preservePalette: true,
      });
    }
    const JSZip = window.JSZip;
    if (!JSZip) throw new Error('JSZip not loaded');
    const zip = new JSZip();
    const safe = slug(genState.scanned.modelName || 'scanned_model');
    const paletteHex = genState.scanned.paletteObj.colors.map((c) => rgbaToHex(c[0], c[1], c[2]));
    const animKeys = Object.keys(genState.scanned.frames);
    const delayMs = Math.max(40, Math.round(1000 / Math.max(2, genState.scanFps)));
    const meta = {
      name: safe,
      generator: 'AssetBench 3D Model → 30° True Isometric Pixel Art Animation Generator',
      projection: '30deg-true-isometric',
      tileRatio: '2:1',
      pixelGrid: genState.scanPixelGrid,
      frameSize: genState.size,
      fps: genState.scanFps,
      background: genState.background,
      antiAliasing: false,
      palette: paletteHex,
      directions: PIXEL_DIRS,
      animations: {},
    };
    if (genState.scanned.sidePixelGrid) {
      zip.file(`source/${safe}_side_pixel.png`, await canvasToBlob(gridToCanvas(genState.scanned.sidePixelGrid)));
    }

    // Build combined multi-animation atlas + per-animation sheets, frames & GIFs
    let maxCols = 1;
    let totalRows = 0;
    const perAnimSheets = [];
    for (const animKey of animKeys) {
      const sheet = buildActiveGenSheet(animKey);
      const cols = Math.round(sheet.width / genState.size);
      if (cols > maxCols) maxCols = cols;
      totalRows += PIXEL_DIRS.length;
      perAnimSheets.push({ animKey, sheet, cols });
      zip.file(`sheets/${safe}_iso30_pixel_${slug(animKey)}_4dir_sheet.png`, await canvasToBlob(gridToCanvas(sheet)));

      meta.animations[animKey] = {
        label: genState.scanned.animMeta?.[animKey]?.label || animKey,
        frames: cols,
        fps: genState.scanFps,
        files: [],
      };
      for (const dir of PIXEL_DIRS) {
        const gifFrames = [];
        for (let f = 0; f < cols; f++) {
          const frame = renderScannedFrame(animKey, dir, f, genState.size);
          if (!frame) continue;
          const fileName = `frames/${slug(animKey)}/${safe}_iso30_pixel_${slug(animKey)}_${dir}_${String(f + 1).padStart(2, '0')}.png`;
          zip.file(fileName, await canvasToBlob(gridToCanvas(frame)));
          meta.animations[animKey].files.push({ dir, frame: f, file: fileName });
          gifFrames.push(new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height));
        }
        if (gifFrames.length) {
          zip.file(`gifs/${safe}_iso30_pixel_${slug(animKey)}_${dir}.gif`, encodeGif(gifFrames, { delayMs }));
        }
      }
    }

    if (perAnimSheets.length) {
      const atlas = createGrid(maxCols * genState.size, totalRows * genState.size);
      let rowOffset = 0;
      for (const { sheet } of perAnimSheets) {
        for (let y = 0; y < sheet.height; y++) {
          for (let x = 0; x < sheet.width; x++) {
            setPixel(atlas, x, rowOffset * genState.size + y, getPixel(sheet, x, y));
          }
        }
        rowOffset += PIXEL_DIRS.length;
      }
      zip.file(`sheets/${safe}_iso30_pixel_combined_atlas.png`, await canvasToBlob(gridToCanvas(atlas)));
    }

    zip.file('metadata.json', JSON.stringify(meta, null, 2));
    return zip.generateAsync({ type: 'blob' });
  }

  if ($('pixGenDlPng')) {
    $('pixGenDlPng').onclick = async () => {
      const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
      const grid = genState.view === 'side'
        ? (isScan ? genState.scanned.sidePixelGrid : genState.generatedGrid)
        : (isScan
          ? renderScannedFrame(genState.anim, genState.dir, genState.frame, genState.size)
          : renderIsoPixelFrame(genState.generatedGrid, {
            dir: genState.dir, anim: genState.anim, frameIndex: genState.frame,
            size: genState.size, background: genState.background,
            shadow: genState.shadow, outline: genState.outline,
            preservePalette: true, volume: genState.volume, palette: genState.palette,
          }));
      if (!grid) return;
      const base = isScan ? slug(genState.scanned.modelName) : `pixel_${genState.archetype}_${genState.seed}`;
      const blob = await canvasToBlob(gridToCanvas(grid));
      triggerDownload(blob, `${base}_${genState.view === 'side' ? 'side' : `iso30_${genState.dir}`}_${genState.size}px.png`);
      toast('Saved Pixel Art PNG');
    };
  }

  if ($('pixGenDlSheet')) {
    $('pixGenDlSheet').onclick = async () => {
      const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
      const sheet = buildActiveGenSheet(genState.anim);
      const base = isScan ? slug(genState.scanned.modelName) : `pixel_${genState.archetype}_${genState.seed}`;
      const blob = await canvasToBlob(gridToCanvas(sheet));
      triggerDownload(blob, `${base}_iso30_pixel_${genState.anim}_4dir_sheet.png`);
      toast('Saved 4-Direction Pixel Sheet');
    };
  }

  if ($('pixGenDlGif')) {
    $('pixGenDlGif').onclick = () => {
      const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
      const nFrames = activeAnimFrameCount();
      const frames = [];
      for (let f = 0; f < nFrames; f++) {
        const g = isScan
          ? renderScannedFrame(genState.anim, genState.dir, f, genState.size)
          : renderIsoPixelFrame(genState.generatedGrid, {
            dir: genState.dir, anim: genState.anim === 'idle' ? 'idle' : 'walk', frameIndex: f,
            size: genState.size, background: genState.background,
            shadow: genState.shadow, outline: genState.outline,
            preservePalette: true, volume: genState.volume, palette: genState.palette,
          });
        if (g) frames.push(new ImageData(new Uint8ClampedArray(g.data), g.width, g.height));
      }
      if (!frames.length) return;
      const base = isScan ? slug(genState.scanned.modelName) : `pixel_${genState.archetype}_${genState.seed}`;
      const delayMs = isScan ? Math.max(40, Math.round(1000 / Math.max(2, genState.scanFps))) : (genState.anim === 'walk' ? 125 : 220);
      const blob = encodeGif(frames, { delayMs });
      triggerDownload(blob, `${base}_iso30_${slug(genState.anim)}_${genState.dir}.gif`);
      toast('Saved Animated Pixel GIF', `${PIXEL_DIR_LABELS[genState.dir]} · ${genState.anim} (${nFrames} frames)`);
    };
  }

  if ($('pixGenDlZip')) {
    $('pixGenDlZip').onclick = async () => {
      try {
        const isScan = genState.sourceMode === 'scan' && !!genState.scanned;
        const base = isScan ? slug(genState.scanned.modelName) : `pixel_${genState.archetype}_${genState.seed}`;
        const blob = await exportActiveGenZip();
        triggerDownload(blob, `${base}_iso30_pixel_pack.zip`);
        toast('Downloaded 30° Iso Pixel Pack', '4 directions (N/S/E/W) · Idle & Walk PNGs, sheets, GIFs & JSON');
      } catch (err) {
        toast('ZIP export failed', err.message || String(err), 'error');
      }
    };
  }

  // Top-bar jump pills
  if ($('sideIsoJumpBtn')) {
    $('sideIsoJumpBtn').onclick = () => {
      sideCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      sideCard?.classList.add('chibi-pulse');
      setTimeout(() => sideCard?.classList.remove('chibi-pulse'), 1400);
    };
  }
  if ($('pixGenJumpBtn')) {
    $('pixGenJumpBtn').onclick = () => {
      genCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      genCard?.classList.add('chibi-pulse');
      setTimeout(() => genCard?.classList.remove('chibi-pulse'), 1400);
    };
  }

  // Initial render
  rebuildSideSource();
  regeneratePixelArt();

  // Lightweight live animation ticker respecting selected FPS
  let lastGenStep = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    if (genState.playing && genState.view === 'iso' && !genState.generating) {
      const intervalMs = genState.sourceMode === 'scan'
        ? Math.max(60, Math.round(1000 / Math.max(2, genState.scanFps)))
        : (genState.anim === 'walk' ? 165 : 330);
      if (now - lastGenStep >= intervalMs) {
        lastGenStep = now;
        const n = activeAnimFrameCount();
        genState.frame = (genState.frame + 1) % Math.max(1, n);
        renderGenViewport();
      }
    }
  }, 40);

  return {
    sideState,
    genState,
    rebuildSideSource,
    regeneratePixelArt,
    setAvailableModelAnims,
    applyModelScan,
    runModelAnimScan,
    setModelScanner: (fn) => { modelScannerFn = fn; },
    destroy: () => clearInterval(timer),
  };
}
