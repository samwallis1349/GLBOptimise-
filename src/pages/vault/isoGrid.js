/**
 * Isometric grid maths shared by the Vault's free tools (Grid Maker and Map Mock-up).
 *
 * The angle is the slope of the tile edges from horizontal, the way game artists name it:
 * 26.6° is 2:1 pixel iso (tile height = width / 2), 30° is true isometric
 * (height = width × tan 30° ≈ 0.577), 90° is a plain top-down square grid.
 */

export const GRID_ANGLES = [
  { id: '26.6', label: '26.6° · 2:1 pixel iso', ratio: 0.5 },
  { id: '30', label: '30° · true isometric', ratio: Math.tan(Math.PI / 6) },
  { id: '25', label: '25° isometric', ratio: Math.tan((25 * Math.PI) / 180) },
  { id: '90', label: 'Top-down 90° · square', ratio: 1, square: true },
];

const PAD = 1; // keeps the outer lines inside the canvas

/**
 * Everything about one grid: tile size, canvas size, tile corners and centres, and
 * which tile a point falls in.
 */
export function geom(angleId, w, cols, rows) {
  const a = GRID_ANGLES.find((x) => x.id === String(angleId)) ?? GRID_ANGLES[0];
  const h = a.square ? w : Math.max(2, Math.round(w * a.ratio));
  if (a.square) {
    return {
      a, w, h, cols, rows, square: true,
      W: cols * w + PAD * 2, H: rows * h + PAD * 2,
      point: (c, r) => [PAD + c * w, PAD + r * h],
      centre: (c, r) => [PAD + (c + 0.5) * w, PAD + (r + 0.5) * h],
      foot: (c, r) => [PAD + (c + 0.5) * w, PAD + (r + 1) * h],
      tileAt: (x, y) => [Math.floor((x - PAD) / w), Math.floor((y - PAD) / h)],
    };
  }
  // Iso: tile (c, r) has its top corner at point(c, r); c runs down-right, r down-left.
  const point = (c, r) => [PAD + ((rows + c - r) * w) / 2, PAD + ((c + r) * h) / 2];
  return {
    a, w, h, cols, rows, square: false,
    W: ((cols + rows) * w) / 2 + PAD * 2, H: ((cols + rows) * h) / 2 + PAD * 2,
    point,
    centre: (c, r) => point(c + 0.5, r + 0.5),
    foot: (c, r) => point(c + 1, r + 1), // the tile's bottom corner, where a sprite stands
    tileAt: (x, y) => {
      const u = (x - PAD - (rows * w) / 2) / (w / 2);
      const v = (y - PAD) / (h / 2);
      return [Math.floor((u + v) / 2), Math.floor((v - u) / 2)];
    },
  };
}

export const inGrid = (g, c, r) => c >= 0 && r >= 0 && c < g.cols && r < g.rows;

/** Tile corners in drawing order. */
export function corners(g, c, r) {
  return [g.point(c, r), g.point(c + 1, r), g.point(c + 1, r + 1), g.point(c, r + 1)];
}

/** Draw the grid on a 2D canvas context sized g.W × g.H. */
export function drawGrid(ctx, g, { line = '#94a3b8', lineWidth = 1, fill = 'none', fillA = 'rgba(148,163,184,0.10)', fillB = 'rgba(148,163,184,0.04)', labels = false } = {}) {
  if (fill !== 'none') {
    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        if (fill === 'checker' && (c + r) % 2) continue;
        ctx.beginPath();
        corners(g, c, r).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = fill === 'checker' ? fillA : fillB;
        ctx.fill();
      }
    }
  }
  ctx.strokeStyle = line;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  for (let r = 0; r <= g.rows; r++) { const [x1, y1] = g.point(0, r); const [x2, y2] = g.point(g.cols, r); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
  for (let c = 0; c <= g.cols; c++) { const [x1, y1] = g.point(c, 0); const [x2, y2] = g.point(c, g.rows); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
  ctx.stroke();
  if (labels) {
    ctx.fillStyle = line;
    ctx.font = `${Math.max(8, Math.round(g.h / 3.2))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const [x, y] = g.centre(c, r); ctx.fillText(`${c},${r}`, x, y); }
  }
}

/** The same grid as an SVG file. */
export function gridSVG(g, { line = '#94a3b8', lineWidth = 1, fill = 'none', fillA = 'rgba(148,163,184,0.10)', fillB = 'rgba(148,163,184,0.04)', labels = false } = {}) {
  const f = (n) => +n.toFixed(2);
  const out = [];
  if (fill !== 'none') {
    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        if (fill === 'checker' && (c + r) % 2) continue;
        out.push(`<polygon points="${corners(g, c, r).map(([x, y]) => `${f(x)},${f(y)}`).join(' ')}" fill="${fill === 'checker' ? fillA : fillB}"/>`);
      }
    }
  }
  const d = [];
  for (let r = 0; r <= g.rows; r++) { const [x1, y1] = g.point(0, r); const [x2, y2] = g.point(g.cols, r); d.push(`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`); }
  for (let c = 0; c <= g.cols; c++) { const [x1, y1] = g.point(c, 0); const [x2, y2] = g.point(c, g.rows); d.push(`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`); }
  out.push(`<path d="${d.join('')}" fill="none" stroke="${line}" stroke-width="${lineWidth}"/>`);
  if (labels) {
    const size = Math.max(8, Math.round(g.h / 3.2));
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) { const [x, y] = g.centre(c, r); out.push(`<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-family="system-ui,sans-serif" fill="${line}" text-anchor="middle" dominant-baseline="middle">${c},${r}</text>`); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(g.W)}" height="${Math.ceil(g.H)}" viewBox="0 0 ${Math.ceil(g.W)} ${Math.ceil(g.H)}">${out.join('')}</svg>`;
}

/** Save a Blob as a file. */
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
