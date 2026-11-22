// Merch mockups, drawn in the browser (classic script: merch.mjs adds it to the Playwright page).
//   window.MOCKUP(product, colourHex, printCanvas, S = 1400) -> a canvas S × S
// Each is a studio shot: backdrop chosen for contrast (dark products on a light studio, light ones on navy), a soft
// contact shadow, the product's shape with seams and folds, the print laid UNDER the fabric shading (so folds run
// over it, as on a real garment), and a fabric / paper / ceramic texture on top.
(() => {
  const NAVY = '#0a1120', ROYAL = '#1d3b8b', GOLD = '#e8a917';
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const lum = (h) => { const [r, g, b] = hex(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const mix = (h, t, k) => { const a = hex(h), b = hex(t); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
  const shade = (h, k) => (k < 0 ? mix(h, '#000000', -k) : mix(h, '#ffffff', k));
  const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  let noiseTile = null;
  function noise() { // a 256 px grain tile, made once
    if (noiseTile) return noiseTile;
    noiseTile = cv(256, 256);
    const g = noiseTile.getContext('2d');
    const id = g.createImageData(256, 256);
    for (let i = 0; i < id.data.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 120; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
    g.putImageData(id, 0, 0);
    return noiseTile;
  }
  function grain(g, path, alpha, mode = 'overlay') {
    g.save(); g.clip(path); g.globalAlpha = alpha; g.globalCompositeOperation = mode;
    g.fillStyle = g.createPattern(noise(), 'repeat'); g.fillRect(0, 0, 1400, 1400); g.restore();
  }
  function weave(g, path, alpha) { // canvas cross-hatch for the tote
    g.save(); g.clip(path); g.globalAlpha = alpha; g.strokeStyle = '#000'; g.lineWidth = 1;
    for (let i = 0; i < 1400; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1400); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(1400, i); g.stroke(); }
    g.restore();
  }

  function backdrop(g, productColour) {
    const dark = lum(productColour) < 0.45;
    const rg = g.createRadialGradient(700, 560, 40, 700, 700, 1050);
    if (dark) { rg.addColorStop(0, '#f3f5f9'); rg.addColorStop(0.6, '#d9dfe9'); rg.addColorStop(1, '#a9b4c7'); }
    else { rg.addColorStop(0, ROYAL); rg.addColorStop(0.55, '#0f1c3a'); rg.addColorStop(1, '#050913'); }
    g.fillStyle = rg; g.fillRect(0, 0, 1400, 1400);
    // studio sweep: a faint horizon where wall meets floor
    const sw = g.createLinearGradient(0, 960, 0, 1400);
    sw.addColorStop(0, 'rgba(0,0,0,0)'); sw.addColorStop(1, dark ? 'rgba(20,30,60,.10)' : 'rgba(0,0,0,.35)');
    g.fillStyle = sw; g.fillRect(0, 960, 1400, 440);
    g.save(); g.globalAlpha = dark ? 0.035 : 0.05; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(noise(), 'repeat'); g.fillRect(0, 0, 1400, 1400); g.restore();
    // brand line
    g.save(); g.font = '800 22px Inter, "Segoe UI", sans-serif'; g.fillStyle = dark ? 'rgba(10,17,32,.55)' : 'rgba(255,211,107,.7)';
    g.letterSpacing = '6px'; g.fillText('THE VAULT · ASSET BENCH', 56, 1352);
    g.fillStyle = GOLD; g.fillRect(56, 1366, 70, 4); g.restore();
    return dark;
  }
  function shadowOf(g, path, { blur = 30, dx = 0, dy = 22, alpha = 0.45 } = {}) {
    g.save(); g.filter = `blur(${blur}px)`; g.globalAlpha = alpha; g.translate(dx, dy); g.fillStyle = '#000'; g.fill(path); g.restore();
  }
  function contact(g, cx, cy, rx, ry, alpha = 0.5) {
    g.save(); g.filter = 'blur(18px)'; g.globalAlpha = alpha; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  /** Folds: blurred strokes, dark and light, inside the garment, multiplied / screened over base and print. */
  function folds(g, path, list, light = false) {
    for (const [d, w, dark, a0] of list) {
      const a = light ? a0 * 0.5 : a0;
      g.save(); g.clip(path); g.filter = `blur(${w}px)`; g.globalCompositeOperation = dark ? 'multiply' : 'screen';
      g.strokeStyle = dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.lineWidth = w * 1.6; g.lineCap = 'round';
      g.stroke(new Path2D(d)); g.restore();
    }
  }
  function sideShade(g, path, x0, x1, a = 0.32) {
    const lg = g.createLinearGradient(x0, 0, x1, 0);
    lg.addColorStop(0, `rgba(0,0,0,${a})`); lg.addColorStop(0.16, 'rgba(0,0,0,0)'); lg.addColorStop(0.46, 'rgba(255,255,255,0.05)');
    lg.addColorStop(0.6, 'rgba(0,0,0,0)'); lg.addColorStop(0.86, 'rgba(0,0,0,0)'); lg.addColorStop(1, `rgba(0,0,0,${a})`);
    g.save(); g.clip(path); g.globalCompositeOperation = 'multiply'; g.fillStyle = lg; g.fillRect(0, 0, 1400, 1400);
    const tg = g.createLinearGradient(0, 250, 0, 1300); tg.addColorStop(0, 'rgba(255,255,255,.07)'); tg.addColorStop(1, 'rgba(0,0,0,.12)');
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = tg; g.fillRect(0, 0, 1400, 1400); g.restore();
  }
  function stitch(g, d, colour, w = 2.2, dash = [9, 7]) {
    g.save(); g.strokeStyle = colour; g.lineWidth = w; g.setLineDash(dash); g.stroke(new Path2D(d)); g.restore();
  }
  function placePrint(g, path, print, x, y, w, alpha = 0.97) {
    const h = w * (print.height / print.width);
    g.save(); g.clip(path); g.globalAlpha = alpha; g.imageSmoothingQuality = 'high'; g.drawImage(print, x - w / 2, y, w, h); g.restore();
  }

  /** The tee's light: across the whole width (sleeves included), darker in the armpits, brightest down the middle. */
  function teeShade(g, path, light) {
    const k = light ? 0.6 : 1;
    const lg = g.createLinearGradient(194, 0, 1206, 0);
    [[0, 0.22], [0.13, 0.04], [0.2, 0.2], [0.25, 0], [0.5, -0.05], [0.75, 0], [0.8, 0.2], [0.87, 0.04], [1, 0.22]]
      .forEach(([o, a]) => lg.addColorStop(o, a < 0 ? `rgba(255,255,255,${-a * k})` : `rgba(0,0,0,${a * k})`));
    g.save(); g.clip(path); g.globalCompositeOperation = 'multiply'; g.fillStyle = lg; g.fillRect(0, 0, 1400, 1400);
    const tg = g.createLinearGradient(0, 250, 0, 1300); tg.addColorStop(0, 'rgba(255,255,255,.07)'); tg.addColorStop(1, 'rgba(0,0,0,.12)');
    g.globalCompositeOperation = 'soft-light'; g.fillStyle = tg; g.fillRect(0, 0, 1400, 1400); g.restore();
  }

  // ── T-shirt: front flat-lay ──
  const TEE = 'M575 265 Q700 372 825 265 L1012 316 Q1122 384 1206 506 L1116 642 Q1060 616 1001 577 Q995 905 1012 1272 Q700 1296 388 1272 Q405 905 399 577 Q340 616 284 642 L194 506 Q278 384 388 316 Z';
  function tee(g, col, print) {
    const p = new Path2D(TEE);
    shadowOf(g, p, { blur: 26, dy: 20, alpha: 0.42 });
    g.fillStyle = col; g.fill(p);
    // inside of the back neck, then the rib collar
    const inner = new Path2D('M575 265 Q700 226 825 265 Q700 372 575 265 Z');
    g.fillStyle = shade(col, -0.38); g.fill(inner);
    g.save(); g.lineCap = 'round'; g.strokeStyle = shade(col, 0.05); g.lineWidth = 22; g.stroke(new Path2D('M578 268 Q700 368 822 268'));
    g.strokeStyle = shade(col, -0.12); g.lineWidth = 12; g.stroke(new Path2D('M580 262 Q700 232 820 262')); g.restore();
    placePrint(g, p, print, 703, 405, 360);
    teeShade(g, p, lum(col) >= 0.45);
    folds(g, p, [
      ['M410 600 Q520 760 560 980', 16, true, 0.22], ['M990 600 Q890 780 850 1000', 16, true, 0.22],
      ['M470 1180 Q600 1120 700 1210 Q800 1120 940 1190', 14, true, 0.16], ['M640 620 Q690 820 660 1060', 22, false, 0.10],
      ['M300 560 L370 610', 10, true, 0.25], ['M1100 560 L1030 610', 10, true, 0.25], ['M850 420 Q900 520 880 600', 18, false, 0.08],
    ], lum(col) >= 0.45);
    grain(g, p, 0.16);
    stitch(g, 'M288 618 L208 512', shade(col, lum(col) < 0.45 ? 0.22 : -0.25)); stitch(g, 'M1112 618 L1192 512', shade(col, lum(col) < 0.45 ? 0.22 : -0.25));
    stitch(g, 'M393 1250 Q700 1274 1007 1250', shade(col, lum(col) < 0.45 ? 0.22 : -0.25));
    stitch(g, 'M388 318 L398 575', 'rgba(0,0,0,.18)', 2, [4, 0]); stitch(g, 'M1012 318 L1002 575', 'rgba(0,0,0,.18)', 2, [4, 0]);
    g.save(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke(p); g.restore();
  }

  // ── Hoodie: front, hood up behind the neck, kangaroo pocket, cuffs and waistband ──
  const HOODIE = 'M380 336 Q260 410 222 700 L196 1112 Q250 1140 300 1128 L336 770 Q372 700 404 640 L404 1196 Q700 1222 996 1196 L996 640 Q1028 700 1064 770 L1100 1128 Q1150 1140 1204 1112 L1178 700 Q1140 410 1020 336 L860 300 Q700 250 540 300 Z';
  function hoodie(g, col, print) {
    const body = new Path2D(HOODIE);
    const hood = new Path2D('M512 330 Q500 150 700 128 Q900 150 888 330 Q800 300 700 300 Q600 300 512 330 Z');
    const band = new Path2D('M404 1186 Q700 1212 996 1186 L1000 1270 Q700 1296 400 1270 Z');
    const cuffs = [new Path2D('M196 1104 L300 1120 L294 1196 Q244 1204 190 1186 Z'), new Path2D('M1100 1120 L1204 1104 L1210 1186 Q1156 1204 1106 1196 Z')];
    const all = new Path2D(); [body, hood, band, ...cuffs].forEach((x) => all.addPath(x));
    shadowOf(g, all, { blur: 28, dy: 22, alpha: 0.42 });
    g.fillStyle = shade(col, -0.08); g.fill(hood);
    g.fillStyle = col; g.fill(body);
    g.fillStyle = shade(col, -0.06); g.fill(band); cuffs.forEach((c) => g.fill(c));
    // hood opening
    g.fillStyle = shade(col, -0.5); g.fill(new Path2D('M560 318 Q600 190 700 182 Q800 190 840 318 Q770 380 700 382 Q630 380 560 318 Z'));
    g.save(); g.strokeStyle = shade(col, 0.06); g.lineWidth = 18; g.lineCap = 'round'; g.stroke(new Path2D('M560 318 Q600 190 700 182 Q800 190 840 318')); g.restore();
    placePrint(g, body, print, 700, 440, 330);
    // pocket
    const pocket = new Path2D('M520 860 L880 860 L936 1150 L464 1150 Z');
    g.save(); g.fillStyle = shade(col, 0.03); g.fill(pocket); g.restore();
    g.save(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.stroke(new Path2D('M520 860 Q490 1000 464 1150 M880 860 Q910 1000 936 1150')); g.restore();
    stitch(g, 'M528 872 L872 872', shade(col, lum(col) < 0.45 ? 0.2 : -0.25));
    // drawstrings
    g.save(); g.lineCap = 'round'; g.lineWidth = 10; g.strokeStyle = '#f3f1ea';
    g.stroke(new Path2D('M650 372 Q640 470 646 560')); g.stroke(new Path2D('M750 372 Q762 470 754 560'));
    g.fillStyle = GOLD; [[646, 572], [754, 572]].forEach(([x, y]) => g.fillRect(x - 6, y - 12, 12, 26)); g.restore();
    sideShade(g, body, 380, 1020, 0.34);
    folds(g, body, [['M420 700 Q500 900 520 1150', 18, true, 0.2], ['M980 700 Q900 900 880 1150', 18, true, 0.2], ['M260 760 Q240 900 236 1060', 14, true, 0.22], ['M1140 760 Q1160 900 1164 1060', 14, true, 0.22], ['M640 640 Q700 760 660 840', 22, false, 0.09]]);
    for (const x of [body, hood, band, ...cuffs]) grain(g, x, 0.2);
    g.save(); g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 2; for (let x = 410; x < 1000; x += 9) { g.beginPath(); g.moveTo(x, 1196); g.lineTo(x, 1266); g.stroke(); } g.restore();
    g.save(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke(all); g.restore();
  }

  // ── Mug: 11 oz, handle right, the wrap curved round the body ──
  function mug(g, col, print) {
    const cx = 640, top = 400, H = 660, R = 290, ry = 62;
    contact(g, cx + 40, top + H + 30, R + 80, 46, 0.5);
    const body = new Path2D(`M${cx - R} ${top} L${cx - R} ${top + H} A${R} ${ry} 0 0 0 ${cx + R} ${top + H} L${cx + R} ${top} A${R} ${ry} 0 0 1 ${cx - R} ${top} Z`);
    // handle (behind the body's right edge)
    g.save(); g.lineCap = 'round'; g.lineWidth = 64; g.strokeStyle = shade(col, -0.12);
    const handle = new Path2D(`M${cx + R - 30} ${top + 140} C${cx + R + 230} ${top + 110} ${cx + R + 250} ${top + 470} ${cx + R - 30} ${top + 520}`);
    g.stroke(handle); g.lineWidth = 18; g.strokeStyle = shade(col, lum(col) < 0.45 ? 0.15 : 0.35); g.globalAlpha = 0.5;
    g.stroke(new Path2D(`M${cx + R + 10} ${top + 150} C${cx + R + 200} ${top + 140} ${cx + R + 215} ${top + 450} ${cx + R + 10} ${top + 500}`)); g.restore();
    g.fillStyle = col; g.fill(body);
    // the wrap: 1 px columns, each showing the slice of the print that faces it, dropped by the rim's curve
    const PW = print.width, PH = print.height, ph = H - 70;
    g.save(); g.clip(body);
    for (let px = 0; px < 2 * R; px++) {
      const x = -R + px + 0.5, th = Math.asin(x / R);
      const u = 0.5 + th / (2 * Math.PI);
      const sw = PW / (2 * Math.PI * R * Math.cos(th) + 1e-6);
      const dy = ry * Math.cos(th);
      g.drawImage(print, u * PW, 0, Math.max(1, sw), PH, cx + x - 0.5, top + 34 + dy * 0.98, 1.6, ph);
    }
    g.restore();
    // ceramic shading: dark edges, a bright highlight stripe, a soft reflection right
    const lg = g.createLinearGradient(cx - R, 0, cx + R, 0);
    lg.addColorStop(0, 'rgba(0,0,0,.55)'); lg.addColorStop(0.12, 'rgba(0,0,0,.12)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(0.88, 'rgba(0,0,0,.22)'); lg.addColorStop(1, 'rgba(0,0,0,.6)');
    g.save(); g.clip(body); g.globalCompositeOperation = 'multiply'; g.fillStyle = lg; g.fillRect(0, 0, 1400, 1400);
    g.globalCompositeOperation = 'screen'; g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(cx - R * 0.62, top + 20, 26, H - 20);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(cx + R * 0.55, top + 40, 40, H - 60); g.restore();
    // rim + inside
    g.fillStyle = shade(col, 0.1); g.beginPath(); g.ellipse(cx, top, R, ry, 0, 0, Math.PI * 2); g.fill();
    const ig = g.createLinearGradient(0, top - ry, 0, top + ry); ig.addColorStop(0, shade(col, -0.55)); ig.addColorStop(1, shade(col, -0.2));
    g.fillStyle = ig; g.beginPath(); g.ellipse(cx, top + 4, R - 16, ry - 12, 0, 0, Math.PI * 2); g.fill();
    g.save(); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; g.beginPath(); g.ellipse(cx, top, R - 2, ry - 2, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); g.restore();
    grain(g, body, 0.05);
  }

  // ── Art print: framed on a plaster wall, spotlit ──
  function poster(g, frameCol, print) {
    const wall = new Path2D('M0 0 H1400 V1400 H0 Z');
    const wg = g.createRadialGradient(700, 420, 60, 700, 700, 1000); wg.addColorStop(0, '#f1eee8'); wg.addColorStop(1, '#bdb7ad');
    g.fillStyle = wg; g.fill(wall); grain(g, wall, 0.08);
    g.save(); g.font = '800 22px Inter, "Segoe UI", sans-serif'; g.fillStyle = 'rgba(10,17,32,.5)'; g.letterSpacing = '6px'; g.fillText('THE VAULT · ASSET BENCH', 56, 1352); g.fillStyle = GOLD; g.fillRect(56, 1366, 70, 4); g.restore();
    const W = 720, H = 960, x = 700 - W / 2, y = 150, f = 44, mat = 64;
    const outer = new Path2D(`M${x} ${y} h${W} v${H} h${-W} Z`);
    shadowOf(g, outer, { blur: 30, dx: 16, dy: 30, alpha: 0.42 });
    // bevelled frame: lit top-left, shaded bottom-right
    const sides = [
      [`M${x} ${y} h${W} l${-f} ${f} h${-(W - 2 * f)} Z`, 0.22], [`M${x} ${y} l${f} ${f} v${H - 2 * f} l${-f} ${f} Z`, 0.1],
      [`M${x + W} ${y} v${H} l${-f} ${-f} v${-(H - 2 * f)} Z`, -0.22], [`M${x} ${y + H} h${W} l${-f} ${-f} h${-(W - 2 * f)} Z`, -0.32],
    ];
    for (const [d, k] of sides) { g.fillStyle = shade(frameCol, k); g.fill(new Path2D(d)); }
    const frameP = new Path2D(sides.map(([d]) => d).join(' ')); grain(g, frameP, frameCol === '#b88a57' ? 0.25 : 0.1);
    g.fillStyle = '#f7f6f2'; g.fillRect(x + f, y + f, W - 2 * f, H - 2 * f);
    g.save(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 3; g.strokeRect(x + f + mat - 2, y + f + mat - 2, W - 2 * (f + mat) + 4, H - 2 * (f + mat) + 4); g.restore();
    g.drawImage(print, x + f + mat, y + f + mat, W - 2 * (f + mat), H - 2 * (f + mat));
    // glass + spotlight
    const gl = g.createLinearGradient(x, y, x + W, y + H); gl.addColorStop(0, 'rgba(255,255,255,.16)'); gl.addColorStop(0.35, 'rgba(255,255,255,0)'); gl.addColorStop(0.62, 'rgba(255,255,255,0)'); gl.addColorStop(0.7, 'rgba(255,255,255,.07)'); gl.addColorStop(0.78, 'rgba(255,255,255,0)');
    g.fillStyle = gl; g.fillRect(x + f, y + f, W - 2 * f, H - 2 * f);
    const sp = g.createRadialGradient(700, 0, 20, 700, 300, 900); sp.addColorStop(0, 'rgba(255,240,210,.25)'); sp.addColorStop(1, 'rgba(255,240,210,0)');
    g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = sp; g.fillRect(0, 0, 1400, 1400); g.restore();
  }

  // ── Sticker sheet: kiss-cut sheet on navy, one sticker peeled off and lying loose ──
  function stickers(g, paper, print) {
    backdrop(g, '#f7f7f5');
    const W = 760, H = W * (11 / 8.5);
    g.save(); g.translate(660, 690); g.rotate(-0.06);
    const sheet = new Path2D(`M${-W / 2} ${-H / 2} h${W} v${H} h${-W} Z`);
    shadowOf(g, sheet, { blur: 22, dy: 18, alpha: 0.5 });
    g.fillStyle = '#f9f8f5'; g.fill(sheet);
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 6; g.shadowOffsetY = 3; g.drawImage(print, -W / 2, -H / 2, W, H); g.restore();
    if (paper !== '#f7f7f5') { // holographic: an iridescent sheen over the stickers only
      const t = cv(W, H); const tg = t.getContext('2d'); tg.drawImage(print, 0, 0, W, H); tg.globalCompositeOperation = 'source-in';
      const ir = tg.createLinearGradient(0, 0, W, H); ['#ff9ad5', '#9ae7ff', '#c9ff9a', '#ffe79a', '#b59aff'].forEach((c, i, l) => ir.addColorStop(i / (l.length - 1), c)); tg.fillStyle = ir; tg.fillRect(0, 0, W, H);
      g.save(); g.globalAlpha = 0.35; g.globalCompositeOperation = 'overlay'; g.drawImage(t, -W / 2, -H / 2); g.restore();
    }
    grain(g, sheet, 0.04);
    g.restore();
    // the loose sticker: the sheet's big art sticker, peeled and lying bottom right
    const sx = 0, sy = 0, sw = print.width, sh = print.height * 0.6;
    g.save(); g.translate(1070, 1090); g.rotate(0.22);
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 18; g.shadowOffsetY = 10;
    g.drawImage(print, sx, sy, sw, sh, -190, -140, 380, 380 * (sh / sw)); g.restore();
  }

  // ── Tote: natural canvas, long handles ──
  function tote(g, col, print) {
    const bag = new Path2D('M420 520 L980 520 L1004 1220 L396 1220 Z');
    const straps = [new Path2D('M520 528 C510 250 640 230 650 528'), new Path2D('M750 528 C760 230 890 250 880 528')];
    shadowOf(g, bag, { blur: 26, dy: 22, alpha: 0.4 });
    g.save(); g.lineCap = 'round'; g.lineWidth = 46; g.strokeStyle = shade(col, -0.1); straps.forEach((s) => g.stroke(s));
    g.lineWidth = 2; g.setLineDash([8, 6]); g.strokeStyle = 'rgba(0,0,0,.25)'; straps.forEach((s) => g.stroke(s)); g.restore();
    g.fillStyle = col; g.fill(bag);
    g.fillStyle = shade(col, -0.08); g.fillRect(420, 520, 560, 40);
    placePrint(g, bag, print, 700, 610, 400, 0.95);
    sideShade(g, bag, 396, 1004, 0.22);
    folds(g, bag, [['M470 560 Q500 900 450 1200', 18, true, 0.12], ['M930 560 Q900 900 960 1200', 18, true, 0.12], ['M700 1000 Q760 1100 720 1210', 16, false, 0.08]]);
    weave(g, bag, 0.05); grain(g, bag, 0.22);
    stitch(g, 'M424 560 L976 560', 'rgba(0,0,0,.3)');
    g.save(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke(bag); g.restore();
  }

  // ── Phone case: tough case, back view, slightly turned ──
  function phone(g, col, print) {
    const W = 560, H = 1120, r = 96;
    g.save(); g.translate(700, 690); g.rotate(-0.1);
    const rr = (x, y, w, h, q) => { const p = new Path2D(); p.roundRect(x, y, w, h, q); return p; };
    const outer = rr(-W / 2, -H / 2, W, H, r);
    shadowOf(g, outer, { blur: 28, dx: 12, dy: 26, alpha: 0.5 });
    g.fillStyle = shade(col, 0.08); g.fill(outer);
    const face = rr(-W / 2 + 14, -H / 2 + 14, W - 28, H - 28, r - 12);
    g.save(); g.clip(face); g.drawImage(print, -W / 2 + 14, -H / 2 + 14, W - 28, H - 28); g.restore();
    // camera island
    const cam = rr(-W / 2 + 40, -H / 2 + 40, 230, 230, 56);
    g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 14; g.fillStyle = 'rgba(8,10,16,.92)'; g.fill(cam); g.restore();
    for (const [x, y] of [[-W / 2 + 104, -H / 2 + 104], [-W / 2 + 104, -H / 2 + 206], [-W / 2 + 206, -H / 2 + 155]]) {
      const lg = g.createRadialGradient(x - 10, y - 10, 2, x, y, 44); lg.addColorStop(0, '#3a4a6a'); lg.addColorStop(0.5, '#05070c'); lg.addColorStop(1, '#1a1f2b');
      g.fillStyle = lg; g.beginPath(); g.arc(x, y, 40, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#6b7385'; g.lineWidth = 4; g.stroke();
    }
    // rim, buttons, gloss
    g.save(); g.lineWidth = 10; g.strokeStyle = shade(col, -0.2); g.stroke(outer); g.restore();
    g.fillStyle = shade(col, -0.1); g.fillRect(W / 2 - 3, -H / 2 + 240, 10, 120); g.fillRect(W / 2 - 3, -H / 2 + 390, 10, 70);
    const gl = g.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2); gl.addColorStop(0, `rgba(255,255,255,${col === '#0a1120' ? 0.22 : 0.08})`); gl.addColorStop(0.4, 'rgba(255,255,255,0)'); gl.addColorStop(0.75, 'rgba(255,255,255,0)'); gl.addColorStop(0.82, 'rgba(255,255,255,.06)'); gl.addColorStop(0.9, 'rgba(255,255,255,0)');
    g.save(); g.clip(outer); g.fillStyle = gl; g.fillRect(-W / 2, -H / 2, W, H); g.restore();
    if (col !== '#0a1120') grain(g, face, 0.06);
    g.restore();
  }

  // ── Cap: front, six panels, curved brim, embroidered patch ──
  function cap(g, col, print) {
    const crown = new Path2D('M352 800 C352 560 500 400 700 400 C900 400 1048 560 1048 800 Z');
    const brim = new Path2D('M362 788 Q700 752 1038 788 Q1092 838 1030 884 Q700 1004 370 884 Q308 838 362 788 Z');
    contact(g, 700, 960, 380, 44, 0.45);
    shadowOf(g, crown, { blur: 24, dy: 18, alpha: 0.35 });
    g.fillStyle = col; g.fill(crown);
    // panels + top button
    const seamCol = lum(col) < 0.45 ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.22)';
    for (const d of ['M700 404 C650 520 610 660 600 798', 'M700 404 C750 520 790 660 800 798', 'M700 404 C560 470 460 620 440 798', 'M700 404 C840 470 940 620 960 798']) {
      g.save(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; g.stroke(new Path2D(d)); g.restore();
      stitch(g, d.replace(/(\d+) (\d+)/g, (m, a, b) => `${+a + 8} ${b}`), seamCol, 2, [7, 6]);
    }
    const rg = g.createRadialGradient(560, 480, 30, 700, 640, 520); rg.addColorStop(0, 'rgba(255,255,255,.16)'); rg.addColorStop(0.5, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,.42)');
    g.save(); g.clip(crown); g.fillStyle = rg; g.fillRect(0, 0, 1400, 1400); g.restore();
    grain(g, crown, 0.2);
    // the patch, raised: a small shadow, then the print, then a stitched edge
    const pw = 380, ph = pw * (print.height / print.width), px = 700 - pw / 2, py = 560;
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 10; g.shadowOffsetY = 5; g.drawImage(print, px, py, pw, ph); g.restore();
    const pr = new Path2D(); pr.roundRect(px + 4, py + 4, pw - 8, ph - 8, 24);
    grain(g, pr, 0.18);
    g.fillStyle = shade(col, -0.12); g.beginPath(); g.arc(700, 404, 16, 0, Math.PI * 2); g.fill();
    // brim: top face lit, underside dark at the front edge
    g.fillStyle = shade(col, -0.05); g.fill(brim);
    const bg = g.createLinearGradient(0, 780, 0, 1000); bg.addColorStop(0, 'rgba(0,0,0,.35)'); bg.addColorStop(0.4, 'rgba(255,255,255,.06)'); bg.addColorStop(1, 'rgba(0,0,0,.4)');
    g.save(); g.clip(brim); g.fillStyle = bg; g.fillRect(0, 0, 1400, 1400); g.restore();
    grain(g, brim, 0.15);
    for (const k of [0, 1, 2, 3]) stitch(g, `M${376 + k * 6} ${866 - k * 12} Q700 ${972 - k * 18} ${1024 - k * 6} ${866 - k * 12}`, seamCol, 2, [7, 6]);
    g.save(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke(crown); g.stroke(brim); g.restore();
  }

  const DRAW = { tee, hoodie, mug, poster, stickers, tote, phone, cap };
  window.MOCKUP = (product, colour, print, S = 1400) => {
    const c = cv(1400, 1400);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    if (product !== 'poster' && product !== 'stickers') backdrop(g, colour);
    DRAW[product](g, colour, print);
    if (S === 1400) return c;
    const o = cv(S, S); const og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, S, S); return o;
  };
})();
