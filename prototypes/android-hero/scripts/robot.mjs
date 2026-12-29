/**
 * The hero robot, about 1.85 m tall, facing +Z, feet on y = 0. Every entry becomes its own named node in the GLB:
 *   { name, assembly, geometry (local to the part), matrix (assembled pose) }
 * Limbs are modelled hanging down -Y in their own frame, right side (+X) first; the left side is a true mirror.
 */
import * as THREE from 'three';
import {
  RAD, form, shell, seat, cut, turned, rod, ring, ball, plate, block, chamferRect, polygon, circleHole, gear, tube, spring,
  cable, screw, piston, at, merge, mirrorX,
} from './kit.mjs';

const parts = [];
const S = new THREE.Matrix4().makeScale(-1, 1, 1);
const IDENTITY = new THREE.Matrix4();

function add(name, assembly, geos, { frame = IDENTITY, pivot } = {}) {
  const geometry = merge([geos]);
  geometry.computeBoundingBox();
  const c = pivot ? new THREE.Vector3(...pivot) : geometry.boundingBox.getCenter(new THREE.Vector3());
  geometry.translate(-c.x, -c.y, -c.z);
  parts.push({ name, assembly, geometry, matrix: frame.clone().multiply(new THREE.Matrix4().makeTranslation(c)) });
  return parts.at(-1);
}
/** Adds name_r and its mirror image name_l. */
function pair(name, assembly, geos, options = {}) {
  const r = add(`${name}_r`, `${assembly}_r`, geos, options);
  parts.push({ name: `${name}_l`, assembly: `${assembly}_l`, geometry: mirrorX(r.geometry), matrix: S.clone().multiply(r.matrix).multiply(S) });
}
/** The same, for mirrored parts of one shared assembly (the chest doors, for example). */
function twins(name, assembly, geos, options = {}) {
  pair(name, assembly, geos, options);
  parts.at(-1).assembly = assembly;
  parts.at(-2).assembly = assembly;
}
const frame = (p, r = [0, 0, 0], parent = IDENTITY) => parent.clone().multiply(new THREE.Matrix4().compose(
  new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * RAD, r[1] * RAD, r[2] * RAD)), new THREE.Vector3(1, 1, 1)));

let screwCount = 0;
/** Cap screws seated on a form. They back out along their own axis, and travel with the plate (host) they hold. */
function screws(body, places, { frame: f = IDENTITY, r = 0.0042, len = 0.016, off = 0.0004, sw = 'gold' } = {}, host) {
  for (const [deg, y] of places) {
    const m = f.clone().multiply(seat(body, deg, y, off));
    const n = String((screwCount += 1)).padStart(2, '0');
    parts.push({ name: `screw_${n}_r`, assembly: 'fasteners', geometry: screw(r, len, sw), matrix: m, shared: `screw-${r}-${len}-${sw}`, host: `${host}_r` });
    parts.push({ name: `screw_${n}_l`, assembly: 'fasteners', geometry: screw(r, len, sw), matrix: S.clone().multiply(m).multiply(S), shared: `screw-${r}-${len}-${sw}`, host: `${host}_l` });
  }
}

/* ================= HEAD ================= */
const H = form([
  { y: 1.578, rx: 0.030, rz: 0.066, rb: 0.030, cz: 0.012, n: 2.5 },
  { y: 1.595, rx: 0.046, rz: 0.083, rb: 0.048, cz: 0.012, n: 2.5 },
  { y: 1.625, rx: 0.061, rz: 0.092, rb: 0.070, cz: 0.010, n: 2.45 },
  { y: 1.665, rx: 0.071, rz: 0.096, rb: 0.085, cz: 0.008, n: 2.35 },
  { y: 1.710, rx: 0.0765, rz: 0.098, rb: 0.094, cz: 0.006, n: 2.25 },
  { y: 1.750, rx: 0.076, rz: 0.095, rb: 0.096, cz: 0.004, n: 2.15 },
  { y: 1.788, rx: 0.067, rz: 0.083, rb: 0.087, cz: 0.002, n: 2.1 },
  { y: 1.815, rx: 0.050, rz: 0.062, rb: 0.066, cz: 0, n: 2 },
  { y: 1.832, rx: 0.029, rz: 0.036, rb: 0.040, cz: 0, n: 2 },
  { y: 1.840, rx: 0.007, rz: 0.009, rb: 0.010, cz: 0, n: 2 },
]);

add('head_visor', 'head', [
  shell(H, 'glass', { a: [-70, 70], y: [1.668, 1.752], off: 0.0012, t: 0.006, b: 0.002, nu: 40, inner: 'black', bot: (s) => 0.012 * Math.abs(s - 0.5) * 2, top: cut(0.012, 0.12) , ks: [0.12, 0.5, 0.88] }),
]);
add('head_eyes', 'head', [
  ...[1, -1].map((k) => shell(H, 'amber', { a: k > 0 ? [13, 46] : [-46, -13], y: [1.7065, 1.7115], off: 0.0026, t: 0.002, b: 0.0006, nu: 14, nv: 2 })),
  shell(H, 'gold', { a: [-3, 3], y: [1.716, 1.748], off: 0.0024, t: 0.002, b: 0.0006, nv: 8 }),
]);
add('head_brow', 'head', shell(H, 'gold', { a: [-71, 71], y: [1.7535, 1.7575], off: 0.0025, t: 0.006, b: 0.0008, nu: 36, nv: 2 }));
add('head_mask', 'head', [
  shell(H, 'graphite', { a: [21, 70], y: [1.602, 1.676], off: 0.001, t: 0.007, top: (s) => 0.0115 - 0.0085 * s, bot: (s) => 0.034 * s * s, nu: 16, ks: [0.5] }),
  shell(H, 'graphite', { a: [-70, -21], y: [1.602, 1.676], off: 0.001, t: 0.007, top: (s) => 0.003 + 0.0085 * s, bot: (s) => 0.034 * (1 - s) ** 2, nu: 16, ks: [0.5] }),
]);
add('head_jaw', 'head', [
  shell(H, 'silver', { a: [-19, 19], y: [1.586, 1.661], off: 0.002, t: 0.009, top: cut(0.012, 0.3), bot: cut(0.01, 0.35), nu: 16, ks: [0.3, 0.35, 0.65, 0.7] }),
  ...[0, 1, 2].map((i) => shell(H, 'black', { a: [-11 + i * 1.4, 11 - i * 1.4], y: [1.6385 - i * 0.0085, 1.6425 - i * 0.0085], off: 0.0026, t: 0.002, b: 0.0004, nv: 2 })),
]);
twins('head_crown', 'head', [
  shell(H, 'graphite', { a: [7, 173], y: [1.7605, 1.8385], off: 0.0005, t: 0.007, nu: 34, nv: 16 }),
  shell(H, 'goldSatin', { a: [30, 150], y: [1.786, 1.7875], off: 0.0014, t: 0.0014, b: 0.0004, nu: 24, nv: 2 }),
]);
add('head_crest', 'head', [
  shell(H, 'gold', { a: [-5.5, 5.5], y: [1.7605, 1.8395], off: 0.004, t: 0.012, nv: 18, nu: 4 }),
  shell(H, 'gold', { a: [174.5, 185.5], y: [1.70, 1.8395], off: 0.004, t: 0.012, nv: 22, nu: 4 }),
]);
twins('head_side', 'head', [
  shell(H, 'graphiteHi', { a: [73, 116], y: [1.632, 1.7565], off: 0, t: 0.008, bot: (s) => 0.016 * (1 - s), top: cut(0.008, 0.2), ks: [0.2, 0.8] }),
]);
twins('head_ear', 'head', at([
  turned([[0, -0.006], [0.026, -0.006], [0.026, 0.004], [0.022, 0.0075], [0, 0.0075]], 'graphite'),
  at(ring(0.0225, 0.0265, 0.003, 'gold'), [0, 0.0062, 0]),
  at(at(gear({ teeth: 30, r: 0.0185, hole: 0.004, spokes: 6, hub: 0.007, rim: 0.0035, depth: 0.003 }), [0, 0, 0], [90, 0, 0]), [0, 0.0085, 0]),
  at(turned([[0, 0], [0.0055, 0], [0.0055, 0.004], [0, 0.004]], 'silver'), [0, 0.009, 0]),
], [0.0775, 1.702, 0.002], [0, 0, -90]));
add('head_back', 'head', [
  shell(H, 'graphite', { a: [120, 172], y: [1.612, 1.7565], off: 0.0005, t: 0.007, bot: (s) => 0.014 * (1 - s) }),
  shell(H, 'graphite', { a: [188, 240], y: [1.612, 1.7565], off: 0.0005, t: 0.007, bot: (s) => 0.014 * s }),
  ...[0, 1, 2, 3].flatMap((i) => [[130, 160], [200, 230]].map((a) => shell(H, 'black', { a, y: [1.648 + i * 0.011, 1.653 + i * 0.011], off: 0.0014, t: 0.0014, b: 0.0004, nv: 2 }))),
]);
const core = 0.014;
add('head_skull', 'head', [
  shell(H, 'steel', { a: [-180, 179.9], y: [1.622, 1.80], off: -core, t: 0.004, nu: 44, nv: 12 }),
  ...[1.64, 1.662, 1.755, 1.775, 1.793].map((y) => shell(H, 'graphiteHi', { a: [-180, 179.9], y: [y, y + 0.006], off: -core + 0.003, t: 0.004, nu: 40, nv: 2 })),
  shell(H, 'silver', { a: [112, 248], y: [1.68, 1.745], off: -core + 0.0025, t: 0.004, top: cut(0.012, 0.15), bot: cut(0.012, 0.15), ks: [0.15, 0.85] }),
]);
add('head_optics', 'head', [1, -1].map((k) => at([
  turned([[0, -0.012], [0.0135, -0.012], [0.0135, 0.001], [0.0155, 0.002], [0.0155, 0.006], [0.0125, 0.0085], [0.0105, 0.006], [0, 0.006]], 'silver'),
  at(ring(0.0137, 0.0163, 0.0026, 'gold'), [0, 0.0005, 0]),
  at(turned([[0, 0.0062], [0.0102, 0.0062], [0.007, 0.0092], [0, 0.0102]], 'glass', { chamfer: 0 }), [0, 0, 0]),
  at(rod(0.0036, 0.001, 'amber'), [0, 0.0103, 0]),
], [k * 0.027, 1.709, 0.082], [90, 0, 0])));
add('head_processor', 'head', [
  at(plate(polygon(6, 0.034, Math.PI / 6), 0.012, 'gold'), [0, 1.806, 0], [90, 0, 0]),
  at(plate(polygon(6, 0.024, Math.PI / 6), 0.006, 'graphite'), [0, 1.814, 0], [90, 0, 0]),
  at(rod(0.009, 0.003, 'amber'), [0, 1.8165, 0]),
  ...[0, 1, 2, 3, 4, 5].map((i) => at(rod(0.0022, 0.004, 'silver', { seg: 12 }), [Math.cos(i * 60 * RAD) * 0.0275, 1.813, Math.sin(i * 60 * RAD) * 0.0275])),
]);

/* ================= NECK ================= */
const vertebra = (r, h) => [
  turned([[0.010, -h / 2], [r * 0.8, -h / 2], [r, -h * 0.2], [r, h * 0.2], [r * 0.8, h / 2], [0.010, h / 2]], 'graphiteHi', { closed: true }),
  ring(r * 0.99, r * 1.035, h * 0.16, 'gold'),
];
[0, 1, 2, 3].forEach((i) => add(`neck_vertebra_${i + 1}`, 'neck', at(vertebra(0.033 - i * 0.0012, 0.0165), [0, 1.522 + i * 0.0195, -0.004])));
add('neck_core', 'neck', at(rod(0.0095, 0.12, 'silver'), [0, 1.555, -0.004]));
twins('neck_piston_front', 'neck', at(piston(0.088, 0.0062), [0.046, 1.512, 0.02], [-14, 0, 14]));
twins('neck_piston_back', 'neck', at(piston(0.086, 0.0056), [0.042, 1.512, -0.036], [6, 0, 12]));

/* ================= CHEST ================= */
const T = form([
  { y: 1.165, rx: 0.122, rz: 0.088, rb: 0.086, n: 2.4 },
  { y: 1.215, rx: 0.133, rz: 0.099, rb: 0.096, cz: 0.002, n: 2.5 },
  { y: 1.275, rx: 0.151, rz: 0.110, rb: 0.105, cz: 0.004, n: 2.7 },
  { y: 1.340, rx: 0.167, rz: 0.119, rb: 0.110, cz: 0.004, n: 2.85 },
  { y: 1.400, rx: 0.174, rz: 0.119, rb: 0.112, cz: 0.001, n: 2.8 },
  { y: 1.445, rx: 0.162, rz: 0.104, rb: 0.106, cz: -0.004, n: 2.6 },
  { y: 1.482, rx: 0.120, rz: 0.082, rb: 0.090, cz: -0.008, n: 2.2 },
  { y: 1.508, rx: 0.076, rz: 0.060, rb: 0.066, cz: -0.008, n: 2.1 },
  { y: 1.525, rx: 0.056, rz: 0.054, rb: 0.056, cz: -0.006, n: 2 },
]);
const CORE_Y = 1.352;
/** The chest doors keep clear of the hexagonal emblem. Edge offset in degrees at height t on the plate. */
const hexNotch = (y0, y1, base, r) => (t) => {
  const d = Math.abs(y0 + (y1 - y0) * t - CORE_Y);
  return d > r ? 0 : Math.min(1, (r - d) / (r * 0.5)) * base;
};
const doorY = [1.268, 1.472];
twins('chest_door', 'chest', [
  shell(T, 'graphite', { a: [0.7, 80], y: doorY, off: 0.006, t: 0.010, b: 0.0024, nu: 30, nv: 34, left: hexNotch(...doorY, 11.5, 0.064), bot: (s) => 0.034 * s * s, top: (s) => 0.004 + 0.02 * s, kt: [0.107, 0.259, 0.563, 0.715] }),
  shell(T, 'graphiteHi', { a: [9, 66], y: [1.412, 1.462], off: 0.0105, t: 0.005, b: 0.0018, nu: 20, bot: (s) => 0.012 * (1 - s) + 0.012 * s * s, top: (s) => 0.002 + 0.014 * s }),
  shell(T, 'gold', { a: [30, 74], y: [1.3035, 1.3065], off: 0.0075, t: 0.002, b: 0.0006, nu: 20, nv: 2, bot: (s) => 0.022 * s * s, top: (s) => -0.022 * s * s }),
  ...[0, 1, 2, 3].map((i) => shell(T, 'black', { a: [52 + i * 2, 72], y: [1.327 + i * 0.0105, 1.332 + i * 0.0105], off: 0.0068, t: 0.0015, b: 0.0004, nv: 2 })),
], { pivot: [0.168, 1.37, 0.03] });
twins('chest_rib_plate', 'chest', [
  shell(T, 'graphiteHi', { a: [1.2, 86], y: [1.204, 1.262], off: 0.002, t: 0.008, bot: (s) => 0.012 * (1 - s), top: (s) => -0.026 * s * s }),
]);
twins('chest_flank', 'chest', [
  shell(T, 'graphite', { a: [84, 118], y: [1.222, 1.40], off: 0.002, t: 0.008, top: cut(0.02, 0.3), bot: cut(0.014, 0.3), ks: [0.3, 0.7] }),
  shell(T, 'goldSatin', { a: [88, 114], y: [1.30, 1.303], off: 0.0032, t: 0.0016, b: 0.0005, nv: 2 }),
]);
twins('chest_clavicle', 'chest', [
  shell(T, 'silver', { a: [16, 96], y: [1.476, 1.513], off: 0.003, t: 0.007, nu: 20, top: (s) => 0.012 * s, bot: (s) => 0.004 * (1 - s) }),
]);
add('chest_collar', 'chest', [
  at(ring(0.043, 0.062, 0.012, 'graphite'), [0, 1.522, -0.006]),
  at(ring(0.0425, 0.0575, 0.005, 'gold'), [0, 1.5295, -0.006]),
]);
twins('back_plate', 'chest', [
  shell(T, 'graphite', { a: [122, 171], y: [1.225, 1.478], off: 0.005, t: 0.009, b: 0.002, bot: (s) => 0.03 * (1 - s), top: (s) => 0.022 * (1 - s) }),
  ...[0, 1, 2, 3, 4].map((i) => shell(T, 'black', { a: [134, 160], y: [1.29 + i * 0.013, 1.2965 + i * 0.013], off: 0.0058, t: 0.0015, b: 0.0004, nv: 2 })),
  shell(T, 'gold', { a: [130, 166], y: [1.374, 1.377], off: 0.0063, t: 0.0018, b: 0.0005, nv: 2 }),
]);
add('back_spine_cover', 'chest', [
  shell(T, 'silver', { a: [173.5, 186.5], y: [1.21, 1.49], off: 0.009, t: 0.012, top: cut(0.012, 0.3), bot: cut(0.012, 0.3), ks: [0.3, 0.7] }),
  ...[0, 1, 2, 3, 4, 5].map((i) => shell(T, 'gold', { a: [176, 184], y: [1.245 + i * 0.038, 1.249 + i * 0.038], off: 0.0105, t: 0.002, b: 0.0005, nv: 2 })),
]);

// the emblem: the Asset Bench cube, corner-on, in a gold hexagonal bezel
const hexFrame = (rOut, rIn, d, sw, bevel = 0.0016) => { const s = polygon(6, rOut, Math.PI / 6); s.holes.push(new THREE.Path(polygon(6, rIn, Math.PI / 6).getPoints().reverse())); return plate(s, d, sw, { bevel }); };
add('core_bezel', 'chest', [
  at(hexFrame(0.0465, 0.0385, 0.012, 'gold', 0.002), [0, CORE_Y, 0.128]),
  at(hexFrame(0.0395, 0.0365, 0.010, 'graphite'), [0, CORE_Y, 0.1275]),
  at(plate(polygon(6, 0.039, Math.PI / 6), 0.004, 'black'), [0, CORE_Y, 0.111]),
]);
{
  const e = 0.036; // cube edge
  const h = e / 2;
  const glyphA = () => { const s = new THREE.Shape([[-0.5, -0.5], [-0.24, -0.5], [-0.24, -0.16], [0.24, -0.16], [0.24, -0.5], [0.5, -0.5], [0.5, 0.36], [0.36, 0.5], [-0.36, 0.5], [-0.5, 0.36]].map(([x, y]) => new THREE.Vector2(x * 0.02, y * 0.024))); s.holes.push(new THREE.Path([[-0.24, 0.06], [-0.24, 0.27], [0.24, 0.27], [0.24, 0.06]].map(([x, y]) => new THREE.Vector2(x * 0.02, y * 0.024)))); return s; };
  const glyphB = () => { const s = new THREE.Shape([[-0.5, -0.5], [0.36, -0.5], [0.5, -0.36], [0.5, -0.1], [0.4, 0], [0.5, 0.1], [0.5, 0.36], [0.36, 0.5], [-0.5, 0.5]].map(([x, y]) => new THREE.Vector2(x * 0.02, y * 0.024))); for (const y of [-0.29, 0.09]) s.holes.push(new THREE.Path([[-0.24, y], [-0.24, y + 0.2], [0.24, y + 0.2], [0.24, y]].map(([x, q]) => new THREE.Vector2(x * 0.02, q * 0.024)))); return s; };
  const bars = [];
  for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const u of [-1, 1]) for (const v of [-1, 1]) {
    const p = [0, 0, 0]; p[j] = u * h; p[k] = v * h;
    const size = [0.0026, 0.0026, 0.0026]; size[i] = e + 0.0026;
    bars.push(at(block(size[0], size[1], size[2], 'amber', 0.0004, 0.0003), p));
  }
  const cube = [
    block(e, e, e, 'graphite', 0.001, 0.001),
    ...bars,
    at(plate(glyphA(), 0.0016, 'gold', { bevel: 0.0003 }), [0, 0, h + 0.0004]),
    at(plate(glyphB(), 0.0016, 'gold', { bevel: 0.0003 }), [h + 0.0004, 0, 0], [0, 90, 0]),
    at(rod(0.0055, 0.002, 'amber'), [0, h + 0.0004, 0]),
  ];
  // turn a corner to the viewer: yaw -45, then tip the top forward
  at(cube, [0, 0, 0], [0, -45, 0]);
  at(cube, [0, CORE_Y, 0.126], [35.264, 0, 0]);
  add('core_cube', 'chest', cube);
}

// the frame inside: seven ribs, sternum and spine
const inner = -0.012;
[1.225, 1.262, 1.299, 1.336, 1.373, 1.41, 1.445].forEach((y, i) => twins(`rib_${i + 1}`, 'frame', [
  shell(T, 'silver', { a: [27, 163], y: [y - 0.0045, y + 0.0045], off: inner, t: 0.006, b: 0.0012, nu: 28, nv: 2, inner: 'steel', bot: (s) => 0.012 * Math.sin(s * Math.PI) - 0.006, top: (s) => -0.012 * Math.sin(s * Math.PI) + 0.006 }),
  ...[31, 159].map((d) => { const g = rod(0.0042, 0.005, 'gold', { seg: 16 }); g.applyMatrix4(seat(T, d, y, inner + 0.001)); return g; }),
]));
twins('frame_rail_front', 'frame', shell(T, 'graphiteHi', { a: [23, 31], y: [1.205, 1.462], off: inner - 0.004, t: 0.007, inner: 'graphiteHi' }));
twins('frame_rail_back', 'frame', shell(T, 'graphiteHi', { a: [158, 167], y: [1.205, 1.462], off: inner - 0.004, t: 0.007, inner: 'graphiteHi' }));

// the movement: a watch calibre behind the emblem, stacked front to back
const CAL = 0.082;
{
  const main = new THREE.Shape(); main.absarc(0, 0, CAL, 0, Math.PI * 2, false);
  [[0.033, 0.03, 0.017], [-0.036, 0.026, 0.014], [-0.03, -0.034, 0.019], [0.036, -0.03, 0.013], [0, 0, 0.006], [0.004, 0.058, 0.008], [0.002, -0.062, 0.008]].forEach(([x, y, r]) => main.holes.push(circleHole(x, y, r)));
  add('calibre_mainplate', 'calibre', at([
    plate(main, 0.005, 'steel', { curveSegments: 40 }),
    at(ring(CAL - 0.001, CAL + 0.005, 0.008, 'gold', { seg: 72 }), [0, 0, 0], [90, 0, 0]),
    ...Array.from({ length: 60 }, (_, i) => at(block(i % 5 ? 0.0008 : 0.0018, i % 5 ? 0.003 : 0.0055, 0.001, i % 5 ? 'silver' : 'gold', 0.0002, 0.0002), [Math.sin(i * 6 * RAD) * (CAL - 0.006), Math.cos(i * 6 * RAD) * (CAL - 0.006), 0.0028], [0, 0, -i * 6])),
  ], [0, CORE_Y, 0.030]));
  const wheels = [
    ['calibre_wheel_1', 0, 0, 0.036, 48, 'gold', 0.041, 5], ['calibre_wheel_2', 0.043, 0.030, 0.0215, 30, 'silver', 0.041, 5],
    ['calibre_wheel_3', -0.045, 0.026, 0.0195, 28, 'gold', 0.041, 4], ['calibre_wheel_4', -0.033, -0.043, 0.0215, 30, 'copper', 0.041, 6],
    ['calibre_wheel_5', 0.040, -0.034, 0.020, 28, 'gold', 0.041, 5],
  ];
  for (const [name, x, y, r, teeth, sw, z, spokes] of wheels) {
    add(name, 'calibre', at([
      gear({ teeth, r, sw, spokes, hub: r * 0.3, rim: r * 0.16, tooth: r * 0.09, depth: 0.0045 }),
      at(gear({ teeth: 12, r: r * 0.36, sw: 'silver', spokes: 0, tooth: r * 0.07, depth: 0.005, hole: 0.002 }), [0, 0, 0.0045]),
      at(rod(0.0022, 0.02, 'silver', { seg: 16 }), [0, 0, 0], [90, 0, 0]),
      at(turned([[0, 0], [0.0036, 0], [0.0028, 0.0018], [0, 0.0022]], 'jewel', { seg: 18, chamfer: 0 }), [0, 0, 0.0072], [90, 0, 0]),
    ], [x, CORE_Y + y, z]));
  }
  const bridge = new THREE.Shape();
  bridge.moveTo(-0.066, 0.016); bridge.bezierCurveTo(-0.06, 0.05, -0.03, 0.064, 0.002, 0.066); bridge.bezierCurveTo(0.034, 0.066, 0.06, 0.05, 0.066, 0.02);
  bridge.lineTo(0.05, 0.013); bridge.bezierCurveTo(0.036, 0.024, 0.026, 0.017, 0.014, 0.012); bridge.lineTo(-0.012, 0.012); bridge.bezierCurveTo(-0.026, 0.02, -0.036, 0.016, -0.05, 0.008); bridge.closePath();
  [[0.043, 0.030, 0.0062], [-0.045, 0.026, 0.0062], [0, 0.044, 0.010]].forEach(([x, y, r]) => bridge.holes.push(circleHole(x, y, r)));
  add('calibre_bridge', 'calibre', at([
    plate(bridge, 0.005, 'silver', { bevel: 0.0014, curveSegments: 20, bevelSegments: 2 }),
    ...[[0.043, 0.030], [-0.045, 0.026]].flatMap(([x, y]) => [at(ring(0.0042, 0.0066, 0.0055, 'gold', { seg: 28 }), [x, y, 0.0006], [90, 0, 0]), at(turned([[0, -0.001], [0.0042, -0.001], [0.0036, 0.0015], [0, 0.0022]], 'jewel', { seg: 20, chamfer: 0 }), [x, y, 0.0004], [90, 0, 0])]),
  ], [0, CORE_Y, 0.057]));
  add('calibre_balance', 'calibre', at([
    at(ring(0.0225, 0.0262, 0.004, 'gold', { seg: 56 }), [0, 0, 0], [90, 0, 0]),
    ...[0, 60, 120].map((r) => at(block(0.046, 0.0026, 0.002, 'goldSatin', 0.0005, 0.0003), [0, 0, 0], [0, 0, r])),
    ...Array.from({ length: 12 }, (_, i) => at(rod(0.0016, 0.004, 'silver', { seg: 12 }), [Math.cos(i * 30 * RAD) * 0.0275, Math.sin(i * 30 * RAD) * 0.0275, 0], [0, 0, i * 30 - 90])),
    tube((t) => { const a = t * Math.PI * 2 * 6; const r = 0.004 + t * 0.013; return [Math.cos(a) * r, Math.sin(a) * r, 0.0036]; }, 0.0004, 'silver', 220, 5),
    at(rod(0.0022, 0.016, 'silver', { seg: 16 }), [0, 0, 0], [90, 0, 0]),
    at(turned([[0, 0], [0.0034, 0], [0.0026, 0.0018], [0, 0.0022]], 'jewel', { seg: 18, chamfer: 0 }), [0, 0, 0.0066], [90, 0, 0]),
  ], [0, CORE_Y - 0.018, 0.070]));
  add('calibre_cock', 'calibre', at([
    plate((() => { const s = new THREE.Shape(); s.moveTo(-0.034, -0.052); s.lineTo(0.034, -0.052); s.lineTo(0.03, -0.040); s.lineTo(0.012, -0.034); s.lineTo(0.0075, 0.004); s.absarc(0, 0.004, 0.0075, 0, Math.PI, false); s.lineTo(-0.012, -0.034); s.lineTo(-0.03, -0.040); s.closePath(); s.holes.push(circleHole(0, 0.004, 0.0035)); return s; })(), 0.004, 'silver', { bevel: 0.001 }),
    ...[-0.024, 0.024].map((x) => at(rod(0.0036, 0.0055, 'gold', { seg: 18 }), [x, -0.0465, 0.001], [90, 0, 0])),
  ], [0, CORE_Y - 0.022, 0.082]));
}
twins('power_cell', 'calibre', at([
  turned([[0, -0.062], [0.024, -0.062], [0.0265, -0.056], [0.0265, 0.056], [0.024, 0.062], [0, 0.062]], 'graphite'),
  ...[-0.05, 0.05].map((y) => at(ring(0.0262, 0.0288, 0.008, 'gold'), [0, y, 0])),
  ...[-0.03, -0.015, 0, 0.015, 0.03].map((y) => at(ring(0.0255, 0.0275, 0.005, 'steel'), [0, y, 0])),
  at(ring(0.0262, 0.0279, 0.0026, 'amber'), [0, 0.0405, 0]),
  at(turned([[0, 0], [0.011, 0], [0.011, 0.006], [0.006, 0.010], [0, 0.010]], 'silver'), [0, 0.062, 0]),
], [0.074, 1.335, -0.034]));
[0, 1, 2, 3, 4, 5].forEach((i) => add(`spine_${i + 1}`, 'frame', at([
  block(0.040, 0.030, 0.034, 'graphiteHi', 0.008, 0.0022),
  at(block(0.018, 0.022, 0.018, 'silver', 0.003), [0, 0, -0.018]),
  at(rod(0.0075, 0.066, 'steel'), [0, 0, 0.002], [0, 0, 90]),
  ...[-0.031, 0.031].map((x) => at(rod(0.0088, 0.006, 'gold', { seg: 24 }), [x, 0, 0.002], [0, 0, 90])),
], [0, 1.222 + i * 0.0435, -0.066 - Math.sin((i / 5) * Math.PI) * 0.006])));

/* ================= ABDOMEN ================= */
const A = form([
  { y: 1.020, rx: 0.110, rz: 0.080, rb: 0.076, n: 2.4 },
  { y: 1.060, rx: 0.104, rz: 0.078, rb: 0.072, n: 2.4 },
  { y: 1.110, rx: 0.106, rz: 0.081, rb: 0.074, n: 2.4 },
  { y: 1.160, rx: 0.118, rz: 0.088, rb: 0.080, n: 2.4 },
  { y: 1.215, rx: 0.132, rz: 0.098, rb: 0.090, n: 2.4 },
]);
[[1.052, 1.092, 38], [1.097, 1.139, 41], [1.144, 1.206, 44]].forEach(([y0, y1, a], i) => add(`abdomen_plate_${i + 1}`, 'abdomen', [1, -1].flatMap((k) => [
  shell(A, i === 1 ? 'graphiteHi' : 'graphite', { a: k > 0 ? [1.6, a] : [-a, -1.6], y: [y0, y1], off: 0.004, t: 0.008, b: 0.002, bot: cut(0.007, 0.2), top: k > 0 ? (s) => (i === 2 ? 0.008 * (1 - s) : 0) : (s) => (i === 2 ? 0.008 * s : 0), ks: [0.2, 0.8] }),
])));
twins('abdomen_flex', 'abdomen', [0, 1, 2, 3, 4, 5, 6].map((i) => shell(A, i % 2 ? 'steel' : 'graphiteHi', { a: [47 - i * 0.3, 104], y: [1.050 + i * 0.0205, 1.067 + i * 0.0205], off: -0.002, t: 0.006, b: 0.0025, nv: 3 })));
twins('abdomen_back', 'abdomen', shell(A, 'graphite', { a: [109, 160], y: [1.05, 1.19], off: 0.003, t: 0.008, bot: (s) => 0.02 * s, top: cut(0.014, 0.25), ks: [0.25, 0.75] }));
twins('abdomen_piston', 'abdomen', at(piston(0.145, 0.0088), [0.046, 1.045, 0.038], [0, 0, -8]));
[0, 1, 2, 3].forEach((i) => add(`lumbar_${i + 1}`, 'abdomen', at([
  turned([[0.008, -0.013], [0.028, -0.013], [0.033, -0.005], [0.033, 0.005], [0.028, 0.013], [0.008, 0.013]], 'graphiteHi', { closed: true }),
  ring(0.0325, 0.0346, 0.004, 'gold'),
  at(block(0.022, 0.02, 0.03, 'silver', 0.004), [0, 0, -0.036]),
], [0, 1.062 + i * 0.036, -0.018])));
add('waist_bearing', 'abdomen', at([
  ring(0.074, 0.092, 0.014, 'steel', { seg: 64 }),
  ring(0.0915, 0.0945, 0.005, 'gold', { seg: 64 }),
  ...Array.from({ length: 24 }, (_, i) => at(ball(0.0052, 'silver', 12), [Math.cos(i * 15 * RAD) * 0.083, 0.0082, Math.sin(i * 15 * RAD) * 0.083])),
], [0, 1.030, 0], [0, 0, 0]));

/* ================= PELVIS ================= */
const W = form([
  { y: 0.850, rx: 0.045, rz: 0.062, rb: 0.060, n: 2.3 },
  { y: 0.890, rx: 0.090, rz: 0.080, rb: 0.084, n: 2.4 },
  { y: 0.935, rx: 0.128, rz: 0.092, rb: 0.098, n: 2.5 },
  { y: 0.980, rx: 0.136, rz: 0.094, rb: 0.098, n: 2.5 },
  { y: 1.018, rx: 0.120, rz: 0.086, rb: 0.086, n: 2.4 },
  { y: 1.042, rx: 0.104, rz: 0.078, rb: 0.076, n: 2.4 },
]);
add('pelvis_front', 'pelvis', [
  shell(W, 'graphite', { a: [-46, 46], y: [0.872, 1.018], off: 0.005, t: 0.009, b: 0.0022, bot: (s) => 0.095 * Math.max(0, Math.abs(s - 0.5) * 2 - 0.22), nu: 26, ks: [0.39, 0.5, 0.61] }),
  shell(W, 'graphiteHi', { a: [-9, 9], y: [0.905, 0.99], off: 0.0068, t: 0.003, b: 0.0008, bot: (s) => 0.03 * Math.abs(s - 0.5) * 2, top: cut(0.01, 0.35), ks: [0.35, 0.5, 0.65] }),
]);
twins('pelvis_side', 'pelvis', shell(W, 'graphiteHi', { a: [50, 128], y: [0.968, 1.022], off: 0.006, t: 0.009, b: 0.002, bot: cut(0.018, 0.25), ks: [0.25, 0.75] }));
add('pelvis_back', 'pelvis', [
  shell(W, 'graphite', { a: [132, 228], y: [0.885, 1.02], off: 0.004, t: 0.009, b: 0.002, bot: (s) => 0.075 * Math.max(0, Math.abs(s - 0.5) * 2 - 0.25), nu: 26, ks: [0.375, 0.5, 0.625] }),
]);
add('pelvis_frame', 'pelvis', [
  at(block(0.10, 0.062, 0.07, 'steel', 0.014, 0.003), [0, 0.965, 0]),
  at(rod(0.021, 0.17, 'silver'), [0, 0.945, 0], [0, 0, 90]),
  ...[-0.062, 0.062].map((x) => at(ring(0.0205, 0.028, 0.012, 'gold'), [x, 0.945, 0], [0, 0, 90])),
  at(turned([[0, 0], [0.05, 0], [0.058, 0.012], [0.058, 0.026], [0, 0.026]], 'graphiteHi'), [0, 0.995, 0]),
]);

/* ================= ARMS ================= */
const SH = [0.236, 1.428, -0.006];
const FS = frame(SH, [0, 0, 5]);
const D = form([
  { y: -0.110, rx: 0.056, rz: 0.062, n: 2.3 }, { y: -0.075, rx: 0.066, rz: 0.071, n: 2.3 }, { y: -0.030, rx: 0.073, rz: 0.077, n: 2.25 },
  { y: 0.010, rx: 0.071, rz: 0.075, n: 2.2 }, { y: 0.042, rx: 0.057, rz: 0.061, n: 2.1 }, { y: 0.062, rx: 0.034, rz: 0.037, n: 2 }, { y: 0.070, rx: 0.008, rz: 0.009, n: 2 },
]);
pair('pauldron_cap', 'shoulder', [
  shell(D, 'graphite', { a: [-22, 202], y: [0.003, 0.0685], off: 0.004, t: 0.008, b: 0.0022, nu: 44, bot: (s) => 0.026 * Math.abs(s - 0.5) ** 1.6 * 2 }),
  shell(D, 'gold', { a: [18, 162], y: [0.0095, 0.0125], off: 0.0056, t: 0.002, b: 0.0006, nu: 34, nv: 2, bot: (s) => 0.026 * (Math.abs(s - 0.5) * 0.643) ** 1.6 * 2, top: (s) => -0.026 * (Math.abs(s - 0.5) * 0.643) ** 1.6 * 2 }),
], { frame: FS });
[[-0.036, 0.001, 'graphiteHi', 0.0015], [-0.071, -0.034, 'graphite', 0.0008], [-0.104, -0.069, 'graphiteHi', 0]].forEach(([y0, y1, sw, off], i) => pair(`pauldron_lame_${i + 1}`, 'shoulder',
  shell(D, sw, { a: [4 + i * 9, 176 - i * 9], y: [y0, y1], off, t: 0.006, b: 0.0016, nu: 34, bot: cut(0.010, 0.1), ks: [0.1, 0.9] }), { frame: FS }));
pair('shoulder_joint', 'shoulder', [
  ball(0.040, 'silver'),
  at(ring(0.0395, 0.0425, 0.010, 'gold', { seg: 48 }), [0, 0, 0], [0, 0, 90]),
  at(turned([[0, 0], [0.024, 0], [0.024, 0.016], [0.031, 0.02], [0.031, 0.030], [0, 0.030]], 'graphiteHi'), [-0.036, 0, 0], [0, 0, 90]),
], { frame: FS });
pair('shoulder_gear', 'shoulder', at([
  gear({ teeth: 40, r: 0.040, spokes: 6, hub: 0.013, rim: 0.006, tooth: 0.003, depth: 0.007 }),
  at(ring(0.010, 0.017, 0.011, 'silver'), [0, 0, 0], [90, 0, 0]),
], [-0.071, 0, 0], [0, 90, 0]), { frame: FS });

const FA = frame(SH, [2, 0, 9]);
const U = form([
  { y: -0.055, rx: 0.044, rz: 0.049 }, { y: -0.100, rx: 0.049, rz: 0.054 }, { y: -0.150, rx: 0.050, rz: 0.055 }, { y: -0.200, rx: 0.045, rz: 0.050 }, { y: -0.262, rx: 0.037, rz: 0.042 },
]);
pair('arm_humerus', 'arm', [
  turned([[0, -0.262], [0.013, -0.262], [0.013, -0.235], [0.018, -0.228], [0.018, -0.205], [0.012, -0.198], [0.012, -0.105], [0.022, -0.096], [0.022, -0.060], [0.016, -0.054], [0.016, -0.036], [0, -0.036]], 'silver'),
  ...[-0.217, -0.078].map((y) => at(ring(0.0175, y > -0.1 ? 0.0238 : 0.0198, 0.006, 'gold'), [0, y, 0])),
  at(spring(0.0165, 0.082, 7, 0.0017, 'goldSatin'), [0, -0.151, 0]),
], { frame: FA });
pair('arm_plate_outer', 'arm', [
  shell(U, 'graphite', { a: [28, 152], y: [-0.246, -0.100], off: 0.003, t: 0.007, b: 0.002, bot: cut(0.016, 0.22), top: cut(0.01, 0.2), ks: [0.22, 0.78, 0.2, 0.8] }),
  shell(U, 'gold', { a: [87.5, 92.5], y: [-0.228, -0.118], off: 0.0042, t: 0.002, b: 0.0006 }),
], { frame: FA });
pair('arm_plate_front', 'arm', shell(U, 'graphiteHi', { a: [-46, 23], y: [-0.225, -0.085], off: 0.001, t: 0.007, b: 0.002, bot: cut(0.014, 0.25), top: cut(0.014, 0.25), ks: [0.25, 0.75] }), { frame: FA });
pair('arm_plate_back', 'arm', shell(U, 'graphiteHi', { a: [157, 226], y: [-0.235, -0.085], off: 0.001, t: 0.007, b: 0.002, bot: cut(0.014, 0.25), top: cut(0.014, 0.25), ks: [0.25, 0.75] }), { frame: FA });
pair('arm_piston', 'arm', at(piston(0.175, 0.0072), [-0.034, -0.245, 0.004], [0, 0, 0]), { frame: FA });

const FE = frame([0, -0.290, 0], [-13, 0, 1], FA);
const elbowDisc = (r) => [
  turned([[0, -0.007], [r, -0.007], [r, 0.004], [r * 0.86, 0.007], [0, 0.007]], 'graphite'),
  at(ring(r * 0.84, r * 0.99, 0.003, 'gold'), [0, 0.0062, 0]),
  at(ring(r * 0.36, r * 0.62, 0.003, 'silver'), [0, 0.0078, 0]),
  ...[0, 1, 2, 3, 4, 5].map((i) => at(rod(r * 0.07, 0.003, 'gold', { seg: 12 }), [Math.cos(i * 60 * RAD) * r * 0.49, 0.0095, Math.sin(i * 60 * RAD) * r * 0.49])),
  at(rod(r * 0.2, 0.004, 'black'), [0, 0.0072, 0]),
];
pair('elbow_hub', 'forearm', [
  at(rod(0.026, 0.044, 'steel'), [0, 0, 0], [0, 0, 90]),
  ...[-0.012, 0, 0.012].map((x) => at(ring(0.0255, 0.0285, 0.005, x ? 'graphiteHi' : 'gold'), [x, 0, 0], [0, 0, 90])),
], { frame: FE });
pair('elbow_cap_outer', 'forearm', at(elbowDisc(0.031), [0.033, 0, 0], [0, 0, -90]), { frame: FE });
pair('elbow_cap_inner', 'forearm', at(elbowDisc(0.028), [-0.032, 0, 0], [0, 0, 90]), { frame: FE });
const R = form([
  { y: -0.026, rx: 0.036, rz: 0.040 }, { y: -0.060, rx: 0.045, rz: 0.049 }, { y: -0.100, rx: 0.046, rz: 0.050 }, { y: -0.160, rx: 0.039, rz: 0.043 }, { y: -0.235, rx: 0.029, rz: 0.034 },
]);
pair('forearm_radius', 'forearm', [
  ...[[0.013, 0.0085], [-0.013, 0.0075]].map(([z, r]) => at(turned([[0, -0.238], [r, -0.238], [r, -0.215], [r * 0.72, -0.208], [r * 0.72, -0.06], [r * 1.15, -0.052], [r * 1.15, -0.028], [0, -0.028]], 'silver', { seg: 24 }), [0, 0, z])),
  at(block(0.018, 0.012, 0.045, 'gold', 0.003), [0, -0.206, 0], [0, 0, 0]),
], { frame: FE });
pair('forearm_motor', 'forearm', at([
  rod(0.016, 0.07, 'graphiteHi'),
  ...Array.from({ length: 11 }, (_, i) => at(ring(0.0155, 0.0195, 0.0042, 'copper', { seg: 28, chamfer: 0.0012 }), [0, -0.0265 + i * 0.0053, 0])),
  ...[-0.034, 0.034].map((y) => at(ring(0.0155, 0.0215, 0.005, 'gold'), [0, y, 0])),
], [0.004, -0.105, 0]), { frame: FE });
pair('forearm_plate_outer', 'forearm', [
  shell(R, 'graphite', { a: [12, 168], y: [-0.226, -0.034], off: 0.003, t: 0.007, b: 0.002, nu: 28, top: (s) => 0.022 * (1 - (2 * s - 1) ** 2), bot: cut(0.018, 0.2), ks: [0.2, 0.8] }),
  shell(R, 'gold', { a: [86.5, 93.5], y: [-0.206, -0.092], off: 0.0044, t: 0.002, b: 0.0006 }),
  ...[0, 1, 2, 3].map((i) => shell(R, 'black', { a: [40, 66], y: [-0.14 + i * 0.012, -0.1345 + i * 0.012], off: 0.0036, t: 0.0014, b: 0.0004, nv: 2 })),
], { frame: FE });
pair('forearm_plate_inner', 'forearm', shell(R, 'graphiteHi', { a: [176, 364], y: [-0.215, -0.044], off: 0.001, t: 0.007, b: 0.002, nu: 30, bot: cut(0.02, 0.2), top: cut(0.014, 0.18), ks: [0.18, 0.2, 0.8, 0.82] }), { frame: FE });

const FH = frame([0, -0.258, 0], [-4, 0, -3], FE);
pair('wrist_ring', 'hand', [
  at(ring(0.018, 0.0315, 0.009, 'gold', { seg: 48 }), [0, 0.012, 0]),
  at(ring(0.014, 0.0285, 0.009, 'graphite', { seg: 48 }), [0, 0.0015, 0]),
  ball(0.0165, 'silver', 28),
], { frame: FH });
// the palm faces the thigh (-X); fingers spread along Z, thumb forward
pair('hand_palm', 'hand', [
  at(plate((() => { const s = new THREE.Shape(); s.moveTo(-0.024, 0.046); s.lineTo(0.024, 0.046); s.lineTo(0.040, 0.024); s.lineTo(0.040, -0.036); s.lineTo(0.034, -0.042); s.lineTo(-0.034, -0.042); s.lineTo(-0.039, -0.036); s.lineTo(-0.036, 0.022); s.closePath(); return s; })(), 0.020, 'charcoal', { bevel: 0.003 }), [-0.002, -0.058, 0], [0, -90, 0]),
  ...[-0.027, -0.009, 0.009, 0.027].map((z) => at(rod(0.0032, 0.062, 'silver', { seg: 12 }), [-0.011, -0.062, z * 0.9])),
], { frame: FH });
pair('hand_back', 'hand', [
  at(plate((() => { const s = new THREE.Shape(); s.moveTo(-0.020, 0.040); s.lineTo(0.020, 0.040); s.lineTo(0.035, 0.020); s.lineTo(0.035, -0.030); s.lineTo(0.028, -0.037); s.lineTo(-0.028, -0.037); s.lineTo(-0.034, -0.030); s.lineTo(-0.031, 0.018); s.closePath(); return s; })(), 0.007, 'graphite', { bevel: 0.0022 }), [0.0125, -0.058, 0], [0, -90, 0]),
  at(plate(polygon(6, 0.012, Math.PI / 6), 0.003, 'gold', { bevel: 0.0008 }), [0.0168, -0.055, 0], [0, 90, 0]),
], { frame: FH });
const phalanx = (len, w, tip) => [
  at(block(w * 0.78, len * 0.74, w * 0.84, tip ? 'graphiteHi' : 'graphite', w * 0.2, w * 0.13), [0.0006, -len * 0.54, 0]),
  at(rod(w * 0.40, w * 0.96, 'gold', { seg: 20, chamfer: 0.0006 }), [0, 0, 0], [90, 0, 0]),
  at(rod(w * 0.2, w * 1.06, 'silver', { seg: 14, chamfer: 0.0003 }), [0, 0, 0], [90, 0, 0]),
  at(block(w * 0.4, len * 0.4, w * 0.5, 'steel', w * 0.08, w * 0.05), [0, -len * 0.16, 0]),
  ...(tip ? [at(block(w * 0.3, len * 0.36, w * 0.6, 'charcoal', w * 0.1, w * 0.08), [-w * 0.32, -len * 0.62, 0])] : []),
];
[['index', 0.0285, 0.042, 0.0165, 3], ['middle', 0.0095, 0.046, 0.017, 1], ['ring', -0.0095, 0.043, 0.0165, -1], ['little', -0.0275, 0.034, 0.0148, -4]].forEach(([name, z, len, w, fan], i) => {
  let f = frame([0.001, -0.106, z], [fan, 0, -9 - i * 2], FH);
  [1, 0.72, 0.62].forEach((k, j) => {
    pair(`finger_${name}_${j + 1}`, 'hand', phalanx(len * k, w * (1 - j * 0.07), j === 2), { frame: f });
    f = frame([0, -len * k, 0], [0, 0, -17 - i * 2 - j * 3], f);
  });
});
{
  let f = frame([-0.006, -0.040, 0.036], [-42, 0, -14], FH);
  [0.036, 0.030].forEach((len, j) => {
    pair(`finger_thumb_${j + 1}`, 'hand', phalanx(len, 0.018 - j * 0.0012, j === 1), { frame: f });
    f = frame([0, -len, 0], [20, 0, -10], f);
  });
}

/* ================= LEGS ================= */
const FT = frame([0.098, 0.935, 0], [-1.5, 0, 2.6]);
pair('hip_joint', 'hip', [
  ball(0.043, 'silver'),
  at(ring(0.0425, 0.0455, 0.010, 'gold', { seg: 48 }), [0, 0, 0], [0, 0, 20]),
  at(turned([[0, -0.012], [0.036, -0.012], [0.036, 0.004], [0.030, 0.010], [0, 0.010]], 'graphite'), [0.040, 0, 0], [0, 0, -90]),
  at(ring(0.020, 0.028, 0.004, 'gold'), [0.051, 0, 0], [0, 0, -90]),
], { frame: FT });
const L = form([
  { y: -0.030, rx: 0.066, rz: 0.074, rb: 0.076 }, { y: -0.090, rx: 0.076, rz: 0.086, rb: 0.084 }, { y: -0.170, rx: 0.075, rz: 0.085, rb: 0.080 },
  { y: -0.260, rx: 0.065, rz: 0.074, rb: 0.068 }, { y: -0.340, rx: 0.054, rz: 0.061, rb: 0.056 }, { y: -0.390, rx: 0.050, rz: 0.056, rb: 0.052 },
]);
pair('thigh_femur', 'thigh', [
  turned([[0, -0.405], [0.020, -0.405], [0.020, -0.372], [0.027, -0.362], [0.027, -0.325], [0.017, -0.312], [0.017, -0.150], [0.030, -0.136], [0.030, -0.078], [0.022, -0.068], [0.022, -0.034], [0, -0.034]], 'silver'),
  ...[[-0.343, 0.0295], [-0.107, 0.0325]].map(([y, r]) => at(ring(r - 0.004, r, 0.009, 'gold'), [0, y, 0])),
  ...[0, 1, 2, 3, 4, 5].map((i) => at(ring(0.0165, 0.0215, 0.006, i % 2 ? 'steel' : 'graphiteHi'), [0, -0.190 - i * 0.018, 0])),
], { frame: FT });
pair('thigh_plate_front', 'thigh', [
  shell(L, 'graphite', { a: [-58, 58], y: [-0.352, -0.052], off: 0.004, t: 0.009, b: 0.0024, nu: 26, nv: 26, top: (s) => 0.05 * (1 - s), bot: (s) => 0.026 * (Math.abs(s - 0.5) * 2) ** 2 + cut(0.01, 0.1)(s), ks: [0.1, 0.9] }),
  shell(L, 'gold', { a: [34, 37.5], y: [-0.31, -0.105], off: 0.0055, t: 0.002, b: 0.0006, nu: 3 }),
], { frame: FT });
pair('thigh_plate_outer', 'thigh', [
  shell(L, 'graphiteHi', { a: [63, 117], y: [-0.318, -0.078], off: 0.002, t: 0.008, b: 0.002, top: cut(0.02, 0.35), bot: cut(0.024, 0.35), ks: [0.35, 0.65] }),
  ...[0, 1, 2, 3, 4].map((i) => shell(L, 'black', { a: [76, 104], y: [-0.232 + i * 0.014, -0.2255 + i * 0.014], off: 0.0028, t: 0.0014, b: 0.0004, nv: 2 })),
], { frame: FT });
pair('thigh_plate_back', 'thigh', shell(L, 'graphite', { a: [122, 236], y: [-0.332, -0.075], off: 0.003, t: 0.008, b: 0.002, nu: 24, top: cut(0.018, 0.2), bot: (s) => 0.03 * (1 - (2 * s - 1) ** 2), ks: [0.2, 0.8] }), { frame: FT });
pair('thigh_piston', 'thigh', at(piston(0.255, 0.0092), [-0.046, -0.345, 0.004], [0, 0, -2]), { frame: FT });

const FK = frame([0, -0.428, 0], [3.5, 0, -1.6], FT);
pair('knee_hub', 'shin', [
  at(rod(0.034, 0.058, 'steel'), [0, 0, 0], [0, 0, 90]),
  ...[-0.018, 0, 0.018].map((x) => at(ring(0.0335, 0.037, 0.007, x ? 'graphiteHi' : 'gold'), [x, 0, 0], [0, 0, 90])),
], { frame: FK });
pair('knee_disc_outer', 'shin', at(elbowDisc(0.040), [0.042, 0, 0], [0, 0, -90]), { frame: FK });
pair('knee_disc_inner', 'shin', at(elbowDisc(0.037), [-0.041, 0, 0], [0, 0, 90]), { frame: FK });
const KN = form([{ y: -0.060, rx: 0.036, rz: 0.054 }, { y: -0.02, rx: 0.044, rz: 0.062 }, { y: 0.02, rx: 0.045, rz: 0.062 }, { y: 0.056, rx: 0.036, rz: 0.056 }]);
pair('knee_cap', 'shin', [
  shell(KN, 'graphiteHi', { a: [-56, 56], y: [-0.050, 0.046], off: 0.002, t: 0.008, b: 0.0024, nu: 20, top: cut(0.022, 0.32), bot: cut(0.030, 0.36), ks: [0.32, 0.36, 0.64, 0.68] }),
  shell(KN, 'gold', { a: [-20, 20], y: [-0.004, 0], off: 0.0036, t: 0.002, b: 0.0006, nv: 2 }),
], { frame: FK });
const C = form([
  { y: -0.035, rx: 0.049, rz: 0.052, rb: 0.052 }, { y: -0.090, rx: 0.056, rz: 0.055, rb: 0.071 }, { y: -0.150, rx: 0.055, rz: 0.053, rb: 0.076 },
  { y: -0.240, rx: 0.045, rz: 0.046, rb: 0.056 }, { y: -0.330, rx: 0.035, rz: 0.039, rb: 0.040 }, { y: -0.385, rx: 0.034, rz: 0.038, rb: 0.038 },
]);
pair('shin_tibia', 'shin', [
  turned([[0, -0.392], [0.017, -0.392], [0.017, -0.362], [0.022, -0.352], [0.022, -0.322], [0.014, -0.312], [0.014, -0.105], [0.024, -0.094], [0.024, -0.036], [0, -0.036]], 'silver'),
  ...[[-0.337, 0.0245], [-0.066, 0.0265]].map(([y, r]) => at(ring(r - 0.004, r, 0.008, 'gold'), [0, y, 0])),
], { frame: FK });
pair('shin_spring', 'shin', [
  at(spring(0.022, 0.17, 9, 0.0026, 'goldSatin'), [0, -0.207, 0]),
  ...[-0.298, -0.116].map((y) => at(ring(0.0145, 0.026, 0.006, 'steel'), [0, y, 0])),
], { frame: FK });
pair('shin_plate', 'shin', [
  shell(C, 'graphite', { a: [-70, 70], y: [-0.362, -0.062], off: 0.004, t: 0.008, b: 0.0024, nu: 28, nv: 26, top: (s) => 0.026 * (1 - (2 * s - 1) ** 2) , bot: cut(0.022, 0.22), ks: [0.22, 0.78] }),
  shell(C, 'gold', { a: [-2.6, 2.6], y: [-0.335, -0.125], off: 0.0056, t: 0.002, b: 0.0006, nu: 2 }),
], { frame: FK });
pair('calf_plate', 'shin', [
  shell(C, 'graphiteHi', { a: [77, 283], y: [-0.282, -0.048], off: 0.002, t: 0.008, b: 0.0022, nu: 40, nv: 22, bot: (s) => 0.075 * (Math.abs(s - 0.5) * 2) ** 1.6, top: cut(0.016, 0.12), ks: [0.12, 0.88] }),
  ...[0, 1, 2, 3, 4].map((i) => shell(C, 'black', { a: [158, 202], y: [-0.165 + i * 0.014, -0.158 + i * 0.014], off: 0.0028, t: 0.0014, b: 0.0004, nv: 2 })),
], { frame: FK });
pair('calf_piston', 'shin', at(piston(0.155, 0.0078), [0, -0.382, -0.030], [-5, 0, 0]), { frame: FK });

const FF = frame([0, -0.418, 0], [-2, 7, -1], FK);
pair('ankle_joint', 'foot', [
  ball(0.0265, 'silver', 32),
  at(rod(0.013, 0.074, 'steel'), [0, 0, 0], [0, 0, 90]),
  ...[-0.036, 0.036].map((x) => at(turned([[0, -0.004], [0.021, -0.004], [0.021, 0.002], [0.017, 0.005], [0, 0.005]], 'graphite'), [x, 0, 0], [0, 0, x > 0 ? -90 : 90])),
  ...[-0.0405, 0.0405].map((x) => at(ring(0.009, 0.014, 0.003, 'gold'), [x, 0, 0], [0, 0, 90])),
], { frame: FF });
// foot form: authored with its length on Y, then laid forward (Y becomes Z, angle 180 faces up)
const B = form([
  { y: -0.078, rx: 0.026, rz: 0.020, rb: 0.030, n: 2.6 }, { y: -0.055, rx: 0.036, rz: 0.022, rb: 0.050, n: 2.6 }, { y: -0.010, rx: 0.040, rz: 0.022, rb: 0.062, n: 2.5 },
  { y: 0.045, rx: 0.043, rz: 0.022, rb: 0.046, n: 2.5 }, { y: 0.100, rx: 0.048, rz: 0.022, rb: 0.027, n: 2.5 }, { y: 0.150, rx: 0.045, rz: 0.021, rb: 0.016, n: 2.4 }, { y: 0.180, rx: 0.030, rz: 0.019, rb: 0.007, n: 2.2 },
]);
const lay = (g) => at(g, [0, -0.063, 0], [90, 0, 0]);
pair('foot_heel', 'foot', lay([shell(B, 'graphite', { a: [88, 272], y: [-0.076, -0.028], off: 0.001, t: 0.008, b: 0.002, nu: 30, top: (s) => 0.022 * Math.sin(s * Math.PI) })]), { frame: FF });
pair('foot_instep', 'foot', lay([
  shell(B, 'graphiteHi', { a: [96, 264], y: [0.026, 0.094], off: 0.002, t: 0.008, b: 0.002, nu: 30 }),
  shell(B, 'gold', { a: [110, 250], y: [0.0965, 0.0995], off: 0.002, t: 0.006, b: 0.0006, nu: 26, nv: 2 }),
]), { frame: FF });
pair('foot_toe', 'foot', lay(shell(B, 'graphite', { a: [90, 270], y: [0.102, 0.178], off: 0.001, t: 0.007, b: 0.002, nu: 30 })), { frame: FF });
const sole = (z0, z1, grow = 0) => {
  const outline = [];
  for (let i = 0; i <= 14; i += 1) { const y = z0 + ((z1 - z0) * i) / 14; outline.push([B.p(90, y).x + grow, y]); }
  return new THREE.Shape([...outline, ...outline.reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
};
pair('foot_sole', 'foot', [
  at(plate(sole(-0.077, 0.098, 0.002), 0.014, 'charcoal', { bevel: 0.003 }), [0, -0.0755, 0], [90, 0, 0]),
  at(plate(sole(0.103, 0.178, 0.002), 0.014, 'charcoal', { bevel: 0.003 }), [0, -0.0755, 0], [90, 0, 0]),
  at(plate(sole(-0.074, 0.096, -0.004), 0.006, 'gold', { bevel: 0.001 }), [0, -0.0665, 0], [90, 0, 0]),
], { frame: FF });
pair('foot_frame', 'foot', [
  at(block(0.040, 0.030, 0.130, 'steel', 0.006, 0.002), [0, -0.046, 0.028]),
  at(rod(0.0065, 0.074, 'silver'), [0, -0.055, 0.100], [0, 0, 90]),
  ...[-0.022, 0.022].map((x) => at(rod(0.0042, 0.07, 'gold', { seg: 16 }), [x, -0.036, 0.066], [62, 0, 0])),
], { frame: FF });

/* ================= FASTENERS ================= */
screws(T, [[40, 1.285], [70, 1.312], [20, 1.402], [74, 1.40]], { off: 0.0062, r: 0.0046, len: 0.02 }, 'chest_door');
screws(T, [[132, 1.262], [164, 1.262], [132, 1.436], [164, 1.445]], { off: 0.0052, r: 0.0046, len: 0.02 }, 'back_plate');
screws(D, [[40, 0.024], [140, 0.024]], { frame: FS, off: 0.0042 }, 'pauldron_cap');
screws(U, [[45, -0.118], [135, -0.118]], { frame: FA, off: 0.0032, r: 0.0036 }, 'arm_plate_outer');
screws(R, [[28, -0.186], [152, -0.186]], { frame: FE, off: 0.0032, r: 0.0036 }, 'forearm_plate_outer');
screws(L, [[-44, -0.29], [46, -0.29], [48, -0.095]], { frame: FT, off: 0.0042, r: 0.0044 }, 'thigh_plate_front');
screws(C, [[-44, -0.12], [44, -0.12], [-40, -0.31], [40, -0.31]], { frame: FK, off: 0.0042, r: 0.0038 }, 'shin_plate');


// the head reads better a touch larger than life
for (const p of parts) {
  if (p.assembly !== 'head') continue;
  const k = 1.09;
  p.geometry.scale(k, k, k);
  const e = p.matrix.elements;
  e[12] *= k; e[13] = 1.582 + (e[13] - 1.582) * k; e[14] *= k;
}

export { parts };
