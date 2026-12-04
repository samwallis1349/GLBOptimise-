// Draws the Robot Lair's geometry (src/pages/vault/workshop/lairGeometry.js) over the room picture, to check it by eye:
// walkable cells (green dots), the walkable outline, seat, work spots, screens, conveyor.
//   node scripts/vault-models/lair-geometry-debug.mjs [out.png]
import sharp from 'sharp';
import * as G from '../../src/pages/vault/workshop/lairGeometry.js';

const out = process.argv[2] || 'lair-geometry.png';
const dots = G.walkableCells().map(([u, v]) => { const [x, y] = G.cellToPx(u, v); return `<circle cx="${x}" cy="${y}" r="4" fill="#3f6"/>`; }).join('');
const poly = `<polygon points="${G.WALKABLE.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#ff0" stroke-width="3"/>`;
const quad = ([tl, tr, bl]) => { const br = [tr[0] + bl[0] - tl[0], tr[1] + bl[1] - tl[1]]; return `<polygon points="${[tl, tr, br, bl].map((p) => p.join(',')).join(' ')}" fill="rgba(0,200,255,.35)" stroke="#0ff" stroke-width="2"/>`; };
const pts = [G.SEAT, ...G.WORK_SPOTS].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#f0f"/>`).join('');
const conv = `<line x1="${G.CONVEYOR[0][0]}" y1="${G.CONVEYOR[0][1]}" x2="${G.CONVEYOR[1][0]}" y2="${G.CONVEYOR[1][1]}" stroke="#f80" stroke-width="5"/>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${G.ROOM.w}" height="${G.ROOM.h}">${poly}${dots}${Object.values(G.SCREENS).map(quad).join('')}${pts}${conv}</svg>`;
await sharp('public' + G.ROOM.src).composite([{ input: Buffer.from(svg) }]).png().toFile(out);
console.log(out, G.walkableCells().length, 'cells');
