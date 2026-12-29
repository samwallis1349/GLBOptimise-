/**
 * Hard-surface modelling kit for the cinematic hero robot: small functions that return finished BufferGeometry with
 * bevelled edges, so every part catches a line of light. Units are metres. Colour is a swatch in a shared palette
 * texture, so the whole robot is one glTF material and each part is one draw call.
 */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const RAD = Math.PI / 180;
/** ROBOT_LOW=1 builds the same forms with the sparse, even quads of a retopologised mesh (build-retopo.mjs). */
const LOW = globalThis.process?.env.ROBOT_LOW === '1';

/** Palette: linear-ish metal/rough values, sRGB base colours. `coat` is the clearcoat weight. */
export const SWATCHES = {
  graphite: { color: '#5c5c60', metal: 1, rough: 0.36, coat: 0.35 },
  graphiteHi: { color: '#8b8b8e', metal: 1, rough: 0.32, coat: 0.2 },
  charcoal: { color: '#242427', metal: 0.2, rough: 0.62, coat: 0 },
  steel: { color: '#8d8c8a', metal: 1, rough: 0.32, coat: 0 },
  silver: { color: '#cfcdc8', metal: 1, rough: 0.2, coat: 0 },
  gold: { color: '#e0a94c', metal: 1, rough: 0.2, coat: 0 },
  goldSatin: { color: '#c08f42', metal: 1, rough: 0.36, coat: 0 },
  glass: { color: '#060607', metal: 0.1, rough: 0.05, coat: 1 },
  amber: { color: '#201004', metal: 0, rough: 0.4, coat: 0, glow: '#ff9a1f' },
  copper: { color: '#b8703f', metal: 1, rough: 0.3, coat: 0 },
  jewel: { color: '#6a1408', metal: 0.1, rough: 0.06, coat: 1, glow: '#3a0a02' },
  black: { color: '#070708', metal: 0.3, rough: 0.5, coat: 0 },
};
export const SWATCH_NAMES = Object.keys(SWATCHES);

/** Assigns a swatch and strips the geometry to position, normal and palette uv. */
export function paint(geometry, swatch) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const n = g.attributes.position.count;
  const index = SWATCH_NAMES.indexOf(swatch);
  if (index < 0) throw new Error(`Unknown swatch ${swatch}`);
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i += 1) { uv[i * 2] = (index + 0.5) / 16; uv[i * 2 + 1] = 0.5; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.attributes.position.array), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.normal.array), 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

export const merge = (list) => mergeGeometries(list.flat(9).filter(Boolean));

/** Moves (metres) then rotates (degrees, XYZ about its own origin) a geometry; returns it for chaining. */
export function at(geometry, p = [0, 0, 0], r = [0, 0, 0]) {
  const list = Array.isArray(geometry) ? geometry.flat(9) : [geometry];
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * RAD, r[1] * RAD, r[2] * RAD)),
    new THREE.Vector3(1, 1, 1),
  );
  list.forEach((g) => g.applyMatrix4(m));
  return geometry;
}

export function mirrorX(geometry) {
  const g = geometry.clone();
  for (const name of ['position', 'normal']) {
    const a = g.attributes[name].array;
    for (let i = 0; i < a.length; i += 3) a[i] = -a[i];
  }
  for (const attribute of Object.values(g.attributes)) {
    const { array, itemSize } = attribute;
    for (let t = 0; t < attribute.count; t += 3) {
      for (let k = 0; k < itemSize; k += 1) {
        const b = (t + 1) * itemSize + k;
        const c = (t + 2) * itemSize + k;
        [array[b], array[c]] = [array[c], array[b]];
      }
    }
  }
  return g;
}

/* ---------- Lofted armour ---------- */

/** Monotone cubic interpolation, so a form never bulges past the sections it was given. */
function curve(xs, ys) {
  const n = xs.length;
  const d = [];
  for (let i = 0; i < n - 1; i += 1) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = [d[0]];
  for (let i = 1; i < n - 1; i += 1) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i += 1;
    const h = xs[i + 1] - xs[i];
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/**
 * A body form: superellipse sections stacked along Y. Angle 0 faces +Z (front), 90 faces +X.
 * Section: { y, rx, rz, rb = rz (back depth), cx, cz, n (squareness) }.
 */
export function form(sections) {
  const s = [...sections].sort((a, b) => a.y - b.y);
  const ys = s.map((q) => q.y);
  const f = {};
  const field = (k, fallback) => { f[k] = curve(ys, s.map((q) => q[k] ?? fallback(q))); };
  field('rx', () => 0); field('rz', () => 0); field('rb', (q) => q.rz); field('cx', () => 0); field('cz', () => 0); field('n', () => 2.3);
  const p = (deg, y, target = new THREE.Vector3()) => {
    const a = deg * RAD;
    const e = 2 / f.n(y);
    const sin = Math.sin(a);
    const cos = Math.cos(a);
    return target.set(
      f.cx(y) + f.rx(y) * Math.sign(sin) * Math.abs(sin) ** e,
      y,
      f.cz(y) + (cos >= 0 ? f.rz(y) : f.rb(y)) * Math.sign(cos) * Math.abs(cos) ** e,
    );
  };
  const normal = (deg, y) => {
    const da = p(deg + 0.6, y).sub(p(deg - 0.6, y));
    const dy = p(deg, y + 0.0008).sub(p(deg, y - 0.0008));
    return da.cross(dy).normalize();
  };
  return { p, normal };
}

/** Matrix that seats something on a form with its own +Y along the surface normal. */
export function seat(body, deg, y, off = 0) {
  const n = body.normal(deg, y);
  const pos = body.p(deg, y).addScaledVector(n, off);
  const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const x = new THREE.Vector3().crossVectors(up, n).normalize();
  const z = new THREE.Vector3().crossVectors(x, n).normalize();
  return new THREE.Matrix4().makeBasis(x, n, z).setPosition(pos);
}

const samples = (n, extra = []) => {
  const set = new Set(extra.map((v) => Math.round(v * 1e4) / 1e4));
  for (let i = 0; i <= n; i += 1) set.add(Math.round((i / n) * 1e4) / 1e4);
  return [...set].sort((a, b) => a - b);
};

/** Cut corners: how far an edge pulls in at s, for a chamfer `depth` deep over the first and last `run` of the edge. */
export const cut = (depth, run = 0.14, sides = [1, 1]) => (s) => {
  const a = sides[0] ? Math.max(0, 1 - s / run) : 0;
  const b = sides[1] ? Math.max(0, 1 - (1 - s) / run) : 0;
  return depth * Math.max(a, b);
};

/**
 * One armour plate taken from a form: real thickness, a bevel all the way round, separate normals on each face.
 * a/y are the angular and vertical extents; top/bot (metres, by s) and left/right (degrees, by t) shape the edges.
 */
export function shell(body, sw, o) {
  const { a: [a0, a1], y: [y0, y1], t = 0.007, off = 0, b = 0.0016, top = () => 0, bot = () => 0, left = () => 0, right = () => 0, inner = 'charcoal', ks = [], kt = [] } = o;
  const spanA = Math.abs(a1 - a0);
  const nu = LOW ? Math.max(2, Math.ceil(spanA / 24)) : o.nu ?? Math.max(4, Math.ceil(spanA / 5.5));
  const nv = LOW ? Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.036)) : o.nv ?? Math.max(3, Math.min(22, Math.ceil(Math.abs(y1 - y0) / 0.009)));
  const mid = body.p((a0 + a1) / 2, (y0 + y1) / 2);
  const arc = (body.p(a0, (y0 + y1) / 2).distanceTo(mid) + body.p(a1, (y0 + y1) / 2).distanceTo(mid)) || 0.01;
  const bs = Math.min(0.2, b / arc);
  const bt = Math.min(0.2, b / Math.abs(y1 - y0));
  const S = samples(nu, LOW ? [] : ks);
  const T = samples(nv, LOW ? [] : kt);
  const point = (s, tt, depth) => {
    const ang = a0 + (a1 - a0) * s + left(tt) * (1 - s) - right(tt) * s;
    const y = y0 + bot(s) + (y1 - top(s) - y0 - bot(s)) * tt;
    return body.p(ang, y).addScaledVector(body.normal(ang, y), off - depth);
  };
  const inset = (v, k) => k + v * (1 - 2 * k);

  const position = [];
  const normal = [];
  const quad = (p, n) => { for (const i of [0, 1, 2, 0, 2, 3]) { position.push(p[i].x, p[i].y, p[i].z); normal.push(n[i].x, n[i].y, n[i].z); } };
  const flat = (p) => { const n = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0])).normalize(); return n; };

  const grid = (Sv, Tv, depth, flip, ks2, kt2) => {
    const P = Sv.map((s) => Tv.map((tt) => point(inset(s, ks2), inset(tt, kt2), depth)));
    const N = Sv.map((_, i) => Tv.map((__, j) => {
      const du = P[Math.min(i + 1, Sv.length - 1)][j].clone().sub(P[Math.max(i - 1, 0)][j]);
      const dv = P[i][Math.min(j + 1, Tv.length - 1)].clone().sub(P[i][Math.max(j - 1, 0)]);
      const n = du.cross(dv).normalize();
      return flip ? n.negate() : n;
    }));
    for (let i = 0; i < Sv.length - 1; i += 1) for (let j = 0; j < Tv.length - 1; j += 1) {
      const p = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]];
      const n = [N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1]];
      if (flip) { p.reverse(); n.reverse(); }
      quad(p, n);
    }
  };
  grid(S, T, 0, false, bs, bt);
  const outerCount = position.length / 3;

  // the edge: bevel, then wall, walked anticlockwise seen from outside
  const loop = [
    ...S.map((s) => [s, 0]), ...T.slice(1).map((v) => [1, v]),
    ...[...S].reverse().slice(1).map((s) => [s, 1]), ...[...T].reverse().slice(1).map((v) => [0, v]),
  ];
  const ring = (depth, ks2, kt2) => loop.map(([s, v]) => point(inset(s, ks2), inset(v, kt2), depth));
  const r0 = ring(0, bs, bt);
  const r1 = ring(b * 0.9, 0, 0);
  const r2 = ring(t, 0, 0);
  for (const [lo, hi] of [[r1, r0], [r2, r1]]) {
    for (let i = 0; i < loop.length - 1; i += 1) {
      const p = [lo[i], lo[i + 1], hi[i + 1], hi[i]];
      if (p[0].distanceToSquared(p[1]) < 1e-12) continue;
      const n = flat(p);
      quad(p, [n, n, n, n]);
    }
  }
  const edgeCount = position.length / 3 - outerCount;
  grid(samples(Math.ceil(nu / 2)), samples(Math.ceil(nv / 2)), t, true, 0, 0);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  const painted = paint(g, sw);
  // edges stay the plate's own metal unless told otherwise; the back face is dark
  const uv = painted.attributes.uv;
  const innerIndex = (SWATCH_NAMES.indexOf(inner) + 0.5) / 16;
  const edgeIndex = (SWATCH_NAMES.indexOf(o.edge ?? sw) + 0.5) / 16;
  for (let i = outerCount; i < uv.count; i += 1) uv.setX(i, i < outerCount + edgeCount ? edgeIndex : innerIndex);
  return painted;
}

/* ---------- Turned, milled and bent parts ---------- */

/** A lathe part along Y. profile: [r, y] from bottom to top, on the outside; corners get a small chamfer. */
export function turned(profile, sw, { seg = 32, chamfer = 0.0008, closed = false } = {}) {
  if (LOW) { seg = Math.max(6, Math.min(10, Math.round(seg / 4))); chamfer = 0; }
  let pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  if (chamfer > 0) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i += 1) {
      const p = pts[i];
      const prev = pts[i - 1] ?? (closed ? pts[n - 1] : null);
      const next = pts[i + 1] ?? (closed ? pts[0] : null);
      if (!prev || !next) { out.push(p); continue; }
      const u = prev.clone().sub(p);
      const v = next.clone().sub(p);
      const bend = Math.abs(Math.PI - u.angleTo(v));
      if (bend < 0.35 || p.x < 1e-5) { out.push(p); continue; }
      const c = Math.min(chamfer, u.length() * 0.4, v.length() * 0.4);
      out.push(p.clone().add(u.setLength(c)), p.clone().add(v.setLength(c)));
    }
    pts = out;
  }
  if (closed) pts.push(pts[0].clone());
  const position = [];
  const normal = [];
  const segN = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const d = pts[i + 1].clone().sub(pts[i]);
    segN.push(d.lengthSq() < 1e-14 ? null : new THREE.Vector2(d.y, -d.x).normalize());
  }
  const blend = (i, j) => { // smooth across shallow bends, hard across corners
    const a = segN[i];
    const b = segN[j];
    return a && b && a.dot(b) > 0.86 ? a.clone().add(b).normalize() : a;
  };
  for (let i = 0; i < pts.length - 1; i += 1) {
    if (!segN[i]) continue;
    const n0 = blend(i, i - 1);
    const n1 = blend(i, i + 1);
    for (let k = 0; k < seg; k += 1) {
      const a = (k / seg) * Math.PI * 2;
      const b = ((k + 1) / seg) * Math.PI * 2;
      const v = (p, n, t) => [[p.x * Math.sin(t), p.y, p.x * Math.cos(t)], [n.x * Math.sin(t), n.y, n.x * Math.cos(t)]];
      const A = v(pts[i], n0, a); const B = v(pts[i], n0, b); const C = v(pts[i + 1], n1, b); const D = v(pts[i + 1], n1, a);
      const tris = [];
      if (pts[i].x > 1e-6) tris.push(A, B, C);
      if (pts[i + 1].x > 1e-6) tris.push(A, C, D);
      for (const [p, n] of tris) { position.push(...p); normal.push(...n); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return paint(g, sw);
}

/** Solid cylinder and tube, along Y, centred. */
export const rod = (r, h, sw, o) => turned([[0, -h / 2], [r, -h / 2], [r, h / 2], [0, h / 2]], sw, o);
export const ring = (rIn, rOut, h, sw, o) => turned([[rIn, -h / 2], [rOut, -h / 2], [rOut, h / 2], [rIn, h / 2]], sw, { closed: true, ...o });
export function ball(r, sw, seg = 32) {
  const p = [];
  const rows = LOW ? 6 : 14;
  for (let i = 0; i <= rows; i += 1) { const a = -Math.PI / 2 + (i / rows) * Math.PI; p.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); }
  return turned(p, sw, { seg, chamfer: 0 });
}

/** A milled plate from a 2D outline, extruded along Z and centred on it. */
export function plate(shape, depth, sw, { bevel = 0.0012, curveSegments = 10, bevelSegments = 1 } = {}) {
  if (LOW) { bevel = 0; curveSegments = 3; }
  const d = Math.max(0.0002, depth - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, curveSegments });
  g.translate(0, 0, -d / 2);
  return paint(toCreasedNormals(g, 32 * RAD), sw);
}

/** Rectangle with cut corners (the site's button shape). */
export function chamferRect(w, h, c = 0.004) {
  const x = w / 2;
  const y = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + c, -y); s.lineTo(x - c, -y); s.lineTo(x, -y + c); s.lineTo(x, y - c); s.lineTo(x - c, y); s.lineTo(-x + c, y); s.lineTo(-x, y - c); s.lineTo(-x, -y + c);
  s.closePath();
  return s;
}
export const block = (w, h, d, sw, c = 0.004, bevel = 0.0012) => plate(chamferRect(w, h, c), d, sw, { bevel });

export function polygon(n, r, turn = 0) {
  const s = new THREE.Shape();
  for (let i = 0; i < n; i += 1) { const a = turn + (i / n) * Math.PI * 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath();
  return s;
}
export const circleHole = (x, y, r) => { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); return h; };

/** Spoked gear facing Z. */
export function gear({ teeth = 24, r = 0.03, tooth = 0.0028, hole = 0.004, spokes = 5, rim = 0.0055, hub = 0.0095, depth = 0.004, sw = 'gold', bevel = 0.0005 }) {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a = i * step;
    [[0, r - tooth], [0.28, r - tooth], [0.42, r], [0.7, r], [0.84, r - tooth]].forEach(([f, q], k) => {
      s[i || k ? 'lineTo' : 'moveTo'](Math.cos(a + f * step) * q, Math.sin(a + f * step) * q);
    });
  }
  s.closePath();
  s.holes.push(circleHole(0, 0, hole));
  const rOut = r - tooth - rim;
  if (spokes && rOut > hub + 0.002) {
    const arm = 0.0035;
    for (let i = 0; i < spokes; i += 1) {
      const a = (i / spokes) * Math.PI * 2;
      const b = ((i + 1) / spokes) * Math.PI * 2;
      const h = new THREE.Path();
      const outerPad = arm / rOut / 1.6;
      const innerPad = arm / hub / 1.6;
      const pts = [];
      for (let k = 0; k <= 7; k += 1) { const t = a + outerPad + ((b - a - outerPad * 2) * k) / 7; pts.push([Math.cos(t) * rOut, Math.sin(t) * rOut]); }
      for (let k = 0; k <= 3; k += 1) { const t = b - innerPad - ((b - a - innerPad * 2) * k) / 3; pts.push([Math.cos(t) * hub, Math.sin(t) * hub]); }
      pts.reverse().forEach(([x, y], k) => h[k ? 'lineTo' : 'moveTo'](x, y));
      h.closePath();
      s.holes.push(h);
    }
  }
  return plate(s, depth, sw, { bevel, curveSegments: 8 });
}

class Fn extends THREE.Curve {
  constructor(f) { super(); this.f = f; }
  getPoint(t, v = new THREE.Vector3()) { return v.set(...this.f(t)); }
}
export const tube = (f, r, sw, seg = 60, radial = 8) => paint(new THREE.TubeGeometry(new Fn(f), LOW ? Math.ceil(seg / 4) : seg, r, LOW ? 4 : radial, false), sw);
export const spring = (r, h, turns, wire, sw) => tube((t) => [Math.cos(t * turns * 6.2832) * r, (t - 0.5) * h, Math.sin(t * turns * 6.2832) * r], wire, sw, turns * 14, 6);
export function cable(points, r, sw, seg = 28) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return paint(new THREE.TubeGeometry(c, LOW ? 7 : seg, r, LOW ? 4 : 8, false), sw);
}

/** Slotted cap screw standing along +Y, head at the top. */
export function screw(r = 0.0045, len = 0.018, sw = 'gold') {
  const s = r * 0.52;
  return merge([
    turned([[0, -len], [s * 0.8, -len], [s, -len + s * 0.5], [s, 0], [r, 0], [r, r * 0.62], [0, r * 0.62]], sw, { seg: 16, chamfer: r * 0.16 }),
    ...[0.25, 0.42, 0.59, 0.76].map((f) => at(ring(s * 0.7, s * 1.22, len * 0.06, 'steel', { seg: 8, chamfer: 0 }), [0, -len * f, 0])),
    at(paint(new THREE.BoxGeometry(r * 1.7, r * 0.1, r * 0.28), 'black'), [0, r * 0.62, 0]),
  ]);
}

/** Telescoping piston along Y from y0 to y1: cylinder, chrome rod and two eyes. */
export function piston(len, r = 0.008, { body = 'graphiteHi', shaft = 'silver', trim = 'gold', split = 0.56 } = {}) {
  const c = len * split;
  return merge([
    at(turned([[0, 0], [r, 0], [r, c], [r * 0.62, c], [r * 0.62, c + r * 0.35], [0, c + r * 0.35]], body, { seg: 24 }), [0, 0, 0]),
    at(ring(r * 0.98, r * 1.14, r * 0.7, trim, { seg: 24, chamfer: 0.0004 }), [0, c - r * 0.7, 0]),
    at(ring(r * 0.98, r * 1.1, r * 0.5, 'steel', { seg: 24, chamfer: 0.0004 }), [0, r * 0.9, 0]),
    at(rod(r * 0.45, len - c, shaft, { seg: 18 }), [0, c + (len - c) / 2, 0]),
    at(rod(r * 0.8, r * 1.5, 'steel', { seg: 18 }), [0, len, 0], [0, 0, 90]),
    at(rod(r * 0.8, r * 1.5, 'steel', { seg: 18 }), [0, 0, 0], [0, 0, 90]),
  ]);
}
