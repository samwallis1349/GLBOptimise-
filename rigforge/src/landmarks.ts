export type Vec3 = [number, number, number];
export type Markers = Record<string, Vec3>;
export type Pose = 'T' | 'A';

/** Markers shown to the user. Sided ones are stored as name.L / name.R. */
export const CENTER_MARKERS = ['headTop', 'chin', 'neck', 'pelvis'];
export const SIDE_MARKERS = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'toe'];

/**
 * Expects vertices (xyz triples) with Y up, feet on y = 0, facing +Z, centred on x = 0.
 * The character's left is +X.
 */
export function detectPose(v: Float32Array): { pose: Pose; armAngle: number } {
  const m = autoMarkers(v, null);
  const s = m['shoulder.L'], w = m['wrist.L'];
  const armAngle = (Math.atan2(s[1] - w[1], w[0] - s[0]) * 180) / Math.PI;
  return { pose: armAngle < 22 ? 'T' : 'A', armAngle };
}

interface Box { min: Vec3; max: Vec3; n: number }
function bounds(v: Float32Array, keep: (x: number, y: number, z: number) => boolean): Box {
  const b: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0 };
  for (let i = 0; i < v.length; i += 3) {
    if (!keep(v[i], v[i + 1], v[i + 2])) continue;
    b.n++;
    for (let a = 0; a < 3; a++) {
      b.min[a] = Math.min(b.min[a], v[i + a]);
      b.max[a] = Math.max(b.max[a], v[i + a]);
    }
  }
  return b;
}
const mid = (b: Box, a: number) => (b.min[a] + b.max[a]) / 2;

/** Sample the triangle surfaces so that low-poly meshes still have points everywhere. */
export function densify(pos: Float32Array, index: Uint32Array, spacing: number): Float32Array {
  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const len = (i: number, j: number) => Math.hypot(pos[i] - pos[j], pos[i + 1] - pos[j + 1], pos[i + 2] - pos[j + 2]);
    const n = Math.min(64, Math.max(1, Math.ceil(Math.max(len(a, b), len(b, c), len(c, a)) / spacing)));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, w = j / n, q = 1 - u - w;
        for (let k = 0; k < 3; k++) out.push(pos[a + k] * q + pos[b + k] * u + pos[c + k] * w);
      }
    }
  }
  return new Float32Array(out);
}

export function autoMarkers(v: Float32Array, forced: Pose | null): Markers {
  const all = bounds(v, () => true);
  const H = all.max[1];
  const m: Markers = {};

  const centreZ = (y: number, halfWidth: number) => {
    const b = bounds(v, (x, py) => Math.abs(py - y) < H * 0.015 && Math.abs(x) < halfWidth);
    return b.n ? mid(b, 2) : 0;
  };
  m.headTop = [0, H, centreZ(H * 0.95, H * 0.1)];
  m.chin = [0, H * 0.865, centreZ(H * 0.875, H * 0.06)];
  m.neck = [0, H * 0.82, centreZ(H * 0.83, H * 0.06)];
  m.pelvis = [0, H * 0.53, centreZ(H * 0.53, H * 0.12)];

  for (const [s, sign] of [['L', 1], ['R', -1]] as const) {
    // fingertips are the farthest points from the centre line, above the knees
    let reach = 0;
    for (let i = 0; i < v.length; i += 3) if (v[i + 1] > H * 0.3) reach = Math.max(reach, v[i] * sign);
    const tipBox = bounds(v, (x, y) => y > H * 0.3 && x * sign > reach - H * 0.015);
    const tip: Vec3 = [reach * sign, mid(tipBox, 1), mid(tipBox, 2)];
    const shoulder: Vec3 = [sign * H * 0.105, H * 0.8, centreZ(H * 0.79, H * 0.1)];

    let dx = tip[0] - shoulder[0], dy = tip[1] - shoulder[1];
    const length = Math.hypot(dx, dy);
    if (forced) {
      const a = forced === 'T' ? 0 : Math.max(0.55, Math.atan2(-dy, Math.abs(dx)));
      dx = sign * Math.cos(a) * length;
      dy = -Math.sin(a) * length;
    }
    const ux = dx / length, uy = dy / length;

    // centre of the mesh cross-section at a fraction t along the arm
    const along = (t: number): Vec3 => {
      const cx = shoulder[0] + dx * t, cy = shoulder[1] + dy * t;
      const b = bounds(v, (x, y) => {
        const rx = x - cx, ry = y - cy;
        return x * sign > H * 0.11 && Math.abs(rx * ux + ry * uy) < H * 0.012 && Math.abs(-rx * uy + ry * ux) < H * 0.06;
      });
      return b.n ? [mid(b, 0), mid(b, 1), mid(b, 2)] : [cx, cy, tip[2]];
    };
    const wrist = along(0.74);
    const elbow = along(0.4);
    m[`shoulder.${s}`] = shoulder;
    m[`elbow.${s}`] = elbow;
    m[`wrist.${s}`] = wrist;
    placeFingers(v, m, s, wrist, tip, H);

    const leg = (y: number): Vec3 => {
      const b = bounds(v, (x, py) => Math.abs(py - y) < H * 0.012 && x * sign > 0.003 && x * sign < H * 0.17);
      return b.n ? [mid(b, 0), y, mid(b, 2)] : [sign * H * 0.055, y, 0];
    };
    const knee = leg(H * 0.285), ankle = leg(H * 0.055), thigh = leg(H * 0.43);
    m[`hip.${s}`] = [thigh[0] * 0.95, H * 0.515, (thigh[2] + m.pelvis[2]) / 2];
    m[`knee.${s}`] = knee;
    m[`ankle.${s}`] = ankle;
    const foot = bounds(v, (x, y) => y < H * 0.04 && x * sign > 0 && x * sign < H * 0.2);
    const front = foot.n ? foot.max[2] : ankle[2] + H * 0.1;
    m[`toe.${s}`] = [ankle[0], H * 0.015, ankle[2] + (front - ankle[2]) * 0.65];
  }
  return m;
}

/** First guess only: spreads the fingers across the width of the hand (palm down, thumb forward). */
function placeFingers(v: Float32Array, m: Markers, s: 'L' | 'R', wrist: Vec3, tip: Vec3, H: number) {
  const d: Vec3 = [tip[0] - wrist[0], tip[1] - wrist[1], tip[2] - wrist[2]];
  const len = Math.hypot(...d) || 1;
  const u: Vec3 = [d[0] / len, d[1] / len, d[2] / len];
  const along = (x: number, y: number, z: number) => ((x - wrist[0]) * u[0] + (y - wrist[1]) * u[1] + (z - wrist[2]) * u[2]) / len;
  const near = (x: number, y: number) => Math.hypot(x - tip[0], y - tip[1]) < H * 0.12;
  // measure the width near the fingertips only, so the thumb does not widen it
  const ends = bounds(v, (x, y, z) => near(x, y) && along(x, y, z) > 0.8 && along(x, y, z) < 1.1);
  const zMin = ends.n ? ends.min[2] : tip[2] - H * 0.02;
  const zMax = ends.n ? ends.max[2] : tip[2] + H * 0.02;
  const width = zMax - zMin;
  const at = (t: number, z: number): Vec3 => [wrist[0] + d[0] * t, wrist[1] + d[1] * t, z];
  const z = (f: number) => zMin + width * f;
  const layout: Record<string, [number, number, number, number]> = {
    // base fraction, tip fraction, base z, tip z (0 = back edge of the fingers, 1 = front edge)
    thumb: [0.15, 0.62, 0.95, 1.3],
    index: [0.5, 0.96, 0.87, 0.89],
    middle: [0.5, 1.0, 0.63, 0.63],
    ring: [0.5, 0.95, 0.37, 0.37],
    pinky: [0.48, 0.9, 0.12, 0.11],
  };
  // if the thumb sticks out to the front, aim its bones at its actual end
  let thumbZ = zMax;
  for (let i = 0; i < v.length; i += 3) {
    const t = along(v[i], v[i + 1], v[i + 2]);
    if (near(v[i], v[i + 1]) && t > 0.2 && t < 0.8 && v[i + 2] > thumbZ) {
      thumbZ = v[i + 2];
      layout.thumb[1] = t;
      layout.thumb[3] = (v[i + 2] - width * 0.08 - zMin) / width;
    }
  }
  for (const [name, [a, b, za, zb]] of Object.entries(layout)) {
    const from = at(a, z(za)), to = at(b, z(zb));
    ['Base', 'Mid', 'End', 'Tip'].forEach((point, i) => {
      m[`${name}${point}.${s}`] = [0, 1, 2].map((k) => from[k] + ((to[k] - from[k]) * i) / 3) as Vec3;
    });
  }
}

export const mirrorPoint = (p: Vec3): Vec3 => [-p[0], p[1], p[2]];
export const mirrorKey = (k: string) => (k.endsWith('.L') ? k.slice(0, -1) + 'R' : k.endsWith('.R') ? k.slice(0, -1) + 'L' : null);
