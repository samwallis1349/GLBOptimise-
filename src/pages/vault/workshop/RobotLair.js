/**
 * Robot Lair (4 Dec 2026): the steampunk workshop room picture on the Shop page (public/vault/lair/robot-lair.webp,
 * scripts/vault-models/robot-lair-room.mjs) with the AssetBench Robot living in it.
 *
 * user: "put collision on the robot lair, convert our new robot to isometric sprites, have them walking around the lair,
 * sit one at the computer, animate computer with activity from website, and order visualise. put on the scrolling sign
 * the new order chosen. we'll offer a colouring page for free, add a stylish button for that. when pressed animate the
 * mail in screen on left with new mail, animate the screen and the conveyor storage will write 'colouring page'".
 *
 *  - Robots: two of our robot, from the iso frame export (scripts/vault-models/lair-iso-strips.mjs): both walk the
 *    floor, and stand at the conveyor's work spots while an order is built.
 *  - Arm: the 6-axis robot arm as isometric sprites (scripts/vault-models/arm-lair-sprites.mjs) by the conveyor's end:
 *    once an order is built it picks the parcel off the belt and puts it on the storage shelf (user: "have the arm put
 *    the completed package on the storage shelf").
 *  - Floor: Walking is on the room's isometric grid (lairGeometry.js): the floor outline is the collision,
 *    paths are A* over its cells, and a walker never steps into the cell the other one is standing in.
 *  - Monitors: left - a live log of what happens on the site (SitePulseBus: tool opens, runs, downloads, ...); centre -
 *    site-wide runs per tool from /api/usage, polled, with a flash when the total goes up (or, during a colouring page,
 *    the page drawing itself in); right - the order on the bench: its picture, status and progress.
 *  - Sign: the workbench plate scrolls the order chosen in the selector / being built.
 *  - Mail screen (the armchair machine, left): an envelope flies in for every new order.
 *  - Conveyor: a parcel rolls along the belt while an order is built, its name written onto it as it goes.
 *  - Jobs: a real Studio order the order card is tracking (ShopGadget.js fires 'ab:lair-order' on each status poll); a
 *    free preview build from the selector (bottom left); a free colouring page from the visitor's own picture (the drop
 *    box, bottom right): the lair agent takes it to ColouringStudio's free AI (/api/ai/colouring-page) and brings the
 *    page back to the bench. The walkers go to the conveyor and work; once built the product
 *    spins over the bench as a ready object - click: download (real order / colouring page) or order it (preview).
 */
import { SHOP_PRODUCTS } from '../../../shared/config/shopProducts.js';
import { TOOLS } from '../../../shared/config/tools.js';
import { fetchUsageCounts, cachedUsageRuns } from '../../../services/UsageService.js';
import { onSitePulse, getRecentPulses } from '../../../services/SitePulseBus.js';
import { ROOM, SCREENS, CONVEYOR, WORK_SPOTS, BENCH, SHELF, SHELF_SLOTS, ARM, cellToPx, pxToCell, walkableCells } from './lairGeometry.js';
import ARM_META from '../../../../public/vault/lair/arm/arm.json';
import { MODEL_EXT, modelToImage, lockTo8Colours, colouringToolConvert, buildActionPackZip } from './colourPage.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
};
// the robots: the iso frame export (user, 4 Dec 2026: "benchbot_viewer-iso-frames.zip <- change the robots in lair for
// these, remove 2 robots leave 2"), packed by scripts/vault-models/lair-iso-strips.mjs; frames drawn at the room scale (HD since 5 Dec 2026),
// so he stands as tall as before. Walk strips have 15 frames, the standing ones 1.
// Each walker has a character: its strips (scripts/vault-models/lair-iso-strips.mjs), frame size, foot point, drawn size,
// frames per strip, walking speed (room px/s) and how many 50 ms ticks each frame shows for.
const CHARS = {
  bot: { dir: '/vault/lair/benchbot2', frame: 320, foot: [0.5, 0.8242], span: 348, frames: { walk: 15, idle: 1 }, speed: 105, every: 1 },
};
const BOT = CHARS.bot;
// the painting robot (5 Dec 2026, user: "i need a robot painting on it when a colouring page is ordered, whilst painting
// animated heavily until product completed, run it through iso to sprite tool"): BenchBot's Paint clip
// (scripts/vault-models/benchbot-paint-clip.mjs) exported by the Model to Iso Sprites tool (iso-tool-export.mjs) and
// packed into paint-<yaw> strips; its own foot point, same scale as the walking robot
const PAINTER = { dir: '/vault/lair/painter', frame: 320, foot: [0.5, 0.8144], frames: 12, span: 359 };
// the Gilded Gallery easel (user: "Meshy_AI_Gilded_Gallery_of_Dreams ... optimise that and put in lair in empty space
// allow me to place it, build a small sandbox opened on M"): 73 MB -> 1.4 MB, one still per facing from the iso tool.
// canvas: its picture's corners (top-left, top-right, bottom-left) in frame px, for the two facings that show it
const GALLERY = {
  dir: '/vault/lair/gallery', frame: 448, foot: [0.5, 0.7996], span: 529,
  canvas: { 0: [[210.8, 196.8], [260.2, 177.1], [204.2, 284.1]], 90: [[187.8, 178.7], [247.1, 183.6], [184.5, 270.9]] },
  home: { x: 600, y: 690, yaw: 90 },
};
const GALLERY_KEY = 'ab-lair-gallery-v1';
// the Free Gift panel's vertical product chooser (user, 5 Dec 2026: "put above it a vertical chooser ... able to swipe
// through vertically some products the lair offers ... only one atm is the colouring page"): add products here
const LAIR_PRODUCTS = [
  { id: 'colouring', name: '5-Colour Action Page', image: '/vault/lair/products/colouring.webp', tag: 'FREE' },
];
const sheetOf = (b, sprite = b.sprite) => (sprite.startsWith('paint') ? PAINTER : b.ch);
const framesOf = (b, sprite = b.sprite) => (sprite.startsWith('paint') ? PAINTER.frames : b.ch.frames[sprite.startsWith('walk') ? 'walk' : 'idle']);
// the arm's drawn size: arm.json's span (the tool-made HD sprites, 5 Dec 2026) keeps it at the room's scale
const ARM_SPAN = ARM_META.span || 340;
const TICK = 50; // ms
const SPEED = 105; // room px per second along the floor
const PREVIEW_MS = 12000;
const COLOURING_MS = 16000; // a typical ColouringStudio round trip; progress holds at 75% until the page is back
const SCROLL_POP_MS = 650; // scroll pops up above the easel
const SCROLL_CAST_MS = 950; // scroll is cast in an arc from easel -> conveyor start
const BELT_RIDE_MS = 2200; // animated conveyor belt carries the scroll to the robot arm
const DRAW_MS = BELT_RIDE_MS; // the page drawing itself in on the centre monitor as the scroll rides the belt
const MAX_UPLOAD = 15 * 1024 * 1024;
const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

// a screen: a <g> mapped onto the picture's parallelogram, in local units of about one room px
const screen = ([tl, tr, bl]) => {
  const W = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
  const H = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
  const m = [(tr[0] - tl[0]) / W, (tr[1] - tl[1]) / W, (bl[0] - tl[0]) / H, (bl[1] - tl[1]) / H, tl[0], tl[1]];
  const id = uid('lair-scr');
  const g = el('g', { class: 'sws-lair__scr', transform: `matrix(${m.join(' ')})` });
  const body = el('g', { 'clip-path': `url(#${id})` }, [el('rect', { class: 'sws-lair__scr-bg', width: W, height: H })]);
  g.append(el('clipPath', { id }, [el('rect', { width: W, height: H })]), body, el('rect', { class: 'sws-lair__scr-glass', width: W, height: H }));
  return { g, body, W, H };
};

export function mountRobotLair(host, { onOrder = () => {} } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sws-lair';
  const svg = el('svg', { class: 'sws-lair__svg', viewBox: `0 0 ${ROOM.w} ${ROOM.h}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'Robot Lair: the AssetBench Robot at work in the AssetBench workshop' });
  svg.append(el('image', { href: ROOM.src, x: 0, y: 0, width: ROOM.w, height: ROOM.h }));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let job = null;

  // --- screens ----------------------------------------------------------------------------------------
  const mon = { left: screen(SCREENS.monLeft), centre: screen(SCREENS.monCentre), right: screen(SCREENS.monRight), mail: screen(SCREENS.mail), sign: screen(SCREENS.sign) };
  for (const s of Object.values(mon)) svg.append(s.g);

  // Admin check (owner unlocked with ab-admin- passcode) — gates the Site Log panel to admins only.
  const isOwner = () => {
    try { const m = JSON.parse(localStorage.getItem('assetbench_license_v1') || 'null'); return Boolean(m?.admin && m?.valid); } catch { return false; }
  };
  const isAdmin = isOwner();

  // left monitor: admin-only Site Log (public visitors see workshop status, never visitor sessions or funnel events)
  const logG = el('g', { class: 'sws-lair__log' });
  mon.left.body.append(el('text', { class: 'sws-lair__scr-head', x: 3, y: 8 }, [isAdmin ? '● SITE LOG' : '● WORKSHOP']), logG);
  const logLines = [];
  const logPush = (text, color = '#9fe8ff') => {
    logLines.push({ text: String(text).slice(0, 24), color });
    while (logLines.length > 6) logLines.shift();
    logG.replaceChildren(...logLines.map((l, i) => el('text', { class: `sws-lair__log-line${i === logLines.length - 1 ? ' is-new' : ''}`, x: 3, y: 16.5 + i * 7.2, fill: l.color }, [l.text])));
  };
  let offPulse = () => {};
  if (isAdmin) {
    for (const p of getRecentPulses().slice(-6)) logPush(p.label, p.color);
    if (!logLines.length) logPush('Lair online', '#34d399');
    offPulse = onSitePulse((p) => { if (p?.label) logPush(p.label, p.color); });
  } else {
    logPush('Lair online', '#34d399');
    logPush('2 robots active', '#9fe8ff');
    logPush('6-axis arm ready', '#c9973f');
  }

  // centre monitor: site-wide runs per tool (or a colouring page drawing itself in)
  const statsG = el('g');
  const drawG = el('g', { visibility: 'hidden' });
  mon.centre.body.append(statsG, drawG);
  const toolName = Object.fromEntries(TOOLS.map((t) => [t.id, t.shortName || t.name]));
  let lastTotal = null;
  const drawStats = (flash = 0) => {
    const runs = cachedUsageRuns() || {};
    const top = Object.entries(runs).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const total = Object.values(runs).reduce((a, n) => a + (Number(n) || 0), 0);
    const max = top[0]?.[1] || 1;
    const { W } = mon.centre;
    statsG.replaceChildren(
      el('text', { class: 'sws-lair__scr-head', x: 4, y: 10 }, [`▲ LIVE · ${total.toLocaleString('en-GB')} RUNS`]),
      ...top.flatMap(([id, n], i) => {
        const y = 15 + i * 13.5;
        return [
          el('text', { class: 'sws-lair__bar-lbl', x: 4, y: y + 6 }, [`${(toolName[id] || id).slice(0, 16)} ${n}`]),
          el('rect', { class: 'sws-lair__bar', x: 4, y: y + 8.5, height: 3.4, width: Math.max(3, ((W - 8) * n) / max), style: `animation-delay:${i * 90}ms` }),
        ];
      }),
      ...(flash ? [el('text', { class: 'sws-lair__flash', x: W - 4, y: 10, 'text-anchor': 'end' }, [`+${flash}`])] : []),
    );
  };
  const pollUsage = async () => {
    await fetchUsageCounts().catch(() => {});
    const runs = cachedUsageRuns() || {};
    const total = Object.values(runs).reduce((a, n) => a + (Number(n) || 0), 0);
    const gain = lastTotal == null ? 0 : total - lastTotal;
    if (isAdmin && gain > 0) logPush(`+${gain} run${gain === 1 ? '' : 's'} on the site`, '#ff4d4d');
    lastTotal = total;
    drawStats(gain > 0 ? gain : 0);
  };
  drawStats();
  pollUsage();
  const usageTimer = setInterval(() => { if (!document.hidden) pollUsage(); }, 45000);

  // right monitor: the order on the bench
  const orderG = el('g');
  mon.right.body.append(orderG);
  const drawOrder = () => {
    const { W, H } = mon.right;
    if (!job) {
      orderG.replaceChildren(
        el('text', { class: 'sws-lair__scr-head', x: 3, y: 9 }, ['ORDERS']),
        el('text', { class: 'sws-lair__scr-dim', x: W / 2, y: H / 2 + 4, 'text-anchor': 'middle' }, ['waiting…']),
      );
      return;
    }
    const pct = Math.round(job.progress);
    orderG.replaceChildren(
      el('text', { class: 'sws-lair__scr-head', x: 3, y: 9 }, [job.status === 'ready' ? '✓ READY' : `BUILD ${pct}%`]),
      el('image', { href: job.image, x: W / 2 - 18, y: 12, width: 36, height: 36, preserveAspectRatio: 'xMidYMid slice' }),
      el('rect', { class: 'sws-lair__bar-track', x: 4, y: H - 9, width: W - 8, height: 4 }),
      el('rect', { class: 'sws-lair__bar is-still', x: 4, y: H - 9, width: ((W - 8) * pct) / 100, height: 4 }),
    );
  };

  // mail screen: an envelope flies in for each new order
  const mailG = el('g');
  mon.mail.body.append(mailG);
  let mailCount = 0;
  const drawMail = (fresh = '') => {
    const { W, H } = mon.mail;
    const ex = W / 2 - 18;
    const ey = H / 2 - 12;
    mailG.replaceChildren(
      el('text', { class: 'sws-lair__scr-head', x: 3, y: 9 }, [`✉ MAIL ${mailCount}`]),
      el('g', { class: fresh ? 'sws-lair__env is-new' : 'sws-lair__env' }, [
        el('rect', { x: ex, y: ey, width: 36, height: 24, class: 'sws-lair__env-body' }),
        el('path', { d: `M${ex} ${ey} L${ex + 18} ${ey + 14} L${ex + 36} ${ey}`, class: 'sws-lair__env-flap' }),
      ]),
      ...(fresh ? [el('text', { class: 'sws-lair__mail-new', x: W / 2, y: H - 6, 'text-anchor': 'middle' }, ['NEW MAIL'])] : []),
    );
  };
  const newMail = (what) => { mailCount++; drawMail(what); logPush(`✉ New order: ${what}`, '#f59e0b'); };
  drawMail();

  // sign: the chosen / current order, scrolling
  const signTxt = el('text', { class: 'sws-lair__sign-txt', x: mon.sign.W, y: mon.sign.H / 2 + 7 });
  mon.sign.body.append(signTxt);
  let signX = mon.sign.W;
  const setSign = (t) => { signTxt.textContent = `${t}  ✦  `; signX = mon.sign.W; };
  setSign('ROBOT LAIR · OPEN FOR ORDERS');

  // conveyor: a parcel rolls along the belt while an order is built, the order's name written onto it
  const [c0, c1] = CONVEYOR;
  const ang = (Math.atan2(c1[1] - c0[1], c1[0] - c0[0]) * 180) / Math.PI;
  const belt = el('line', { class: 'sws-lair__belt', x1: c0[0], y1: c0[1], x2: c1[0], y2: c1[1] });
  const parcelTxt = el('text', { class: 'sws-lair__parcel-txt', x: 0, y: 3, 'text-anchor': 'middle' });
  const parcel = el('g', { class: 'sws-lair__parcel', visibility: 'hidden' }, [
    el('g', { transform: `rotate(${ang})` }, [el('rect', { class: 'sws-lair__parcel-box', x: -86, y: -20, width: 172, height: 30 }), parcelTxt]),
  ]);
  svg.append(belt, parcel);

  // the shelf: every finished order is stored on the workbench's lower shelf as a labelled box (kept between visits)
  const SHELF_KEY = 'ab-lair-shelf-v1';
  const shelfG = el('g', { class: 'sws-lair__shelf' });
  svg.append(shelfG);
  const [s0, s1] = SHELF;
  const shelfAng = (Math.atan2(s1[1] - s0[1], s1[0] - s0[0]) * 180) / Math.PI;
  let shelf = [];
  try { shelf = JSON.parse(localStorage.getItem(SHELF_KEY) || '[]').filter((b) => b && b.name).slice(-SHELF_SLOTS * 2); } catch { shelf = []; }
  const drawShelf = (fresh = -1) => {
    shelfG.replaceChildren(...shelf.map((b, i) => {
      const row = Math.floor(i / SHELF_SLOTS);
      const t = (i % SHELF_SLOTS) / (SHELF_SLOTS - 1);
      const x = s0[0] + (s1[0] - s0[0]) * t;
      const y = s0[1] + (s1[1] - s0[1]) * t - row * 30;
      const label = b.name.toUpperCase().slice(0, 11);
      return el('g', { transform: `translate(${x} ${y})` }, [
        el('g', { class: `sws-lair__box${i === fresh ? ' is-new' : ''}` }, [
          el('g', { transform: `rotate(${shelfAng})` }, [
            el('polygon', { class: 'sws-lair__box-top', points: '-21,-28 21,-28 27,-34 -15,-34' }),
            el('polygon', { class: 'sws-lair__box-side', points: '21,-28 27,-34 27,-6 21,0' }),
            el('rect', { class: 'sws-lair__box-face', x: -21, y: -28, width: 42, height: 28 }),
            el('rect', { class: 'sws-lair__box-tag', x: -18, y: -20, width: 36, height: 11 }),
            el('text', { class: 'sws-lair__box-txt', x: 0, y: -11.8, 'text-anchor': 'middle' }, [label]),
          ]),
          el('title', {}, [`${b.name} - built in the Robot Lair`]),
        ]),
      ]);
    }));
  };
  const toShelf = (name, id = '') => {
    if (id && shelf.some((b) => b.id === id)) return; // a delivered order seen again on a later visit
    shelf.push({ name, id, at: Date.now() });
    if (shelf.length > SHELF_SLOTS * 2) shelf = shelf.slice(-SHELF_SLOTS * 2);
    try { localStorage.setItem(SHELF_KEY, JSON.stringify(shelf)); } catch { /* private mode */ }
    drawShelf(shelf.length - 1);
    logPush(`📦 ${name} stored on the shelf`, '#c9973f');
  };
  drawShelf();

  // --- robots -----------------------------------------------------------------------------------------
  const botLayer = el('g');
  svg.append(botLayer);
  const place = (b) => {
    const sh = b.sheet || b.ch;
    b.view.setAttribute('x', b.pos[0] - sh.span * sh.foot[0]);
    b.view.setAttribute('y', b.pos[1] - sh.span * sh.foot[1]);
    b.glow.setAttribute('cx', b.pos[0]);
    b.glow.setAttribute('cy', b.pos[1] - 4);
  };
  const mkBot = (at, sprite, title, ch = BOT) => {
    const n = ch.frames[sprite.startsWith('walk') ? 'walk' : 'idle'];
    const view = el('svg', { width: ch.span, height: ch.span, viewBox: `0 0 ${ch.frame} ${ch.frame}`, overflow: 'hidden' },
      [el('image', { href: `${ch.dir}/${sprite}.webp`, x: 0, y: 0, width: ch.frame * n, height: ch.frame })]);
    const glow = el('ellipse', { class: 'sws-lair__glow', rx: 55, ry: 18 });
    const g = el('g', { class: 'sws-lair__bot', tabindex: 0, role: 'button' }, [glow, view, el('title', {}, [title])]);
    g.addEventListener('click', onOrder);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onOrder(); });
    botLayer.append(g);
    const b = { g, view, img: view.firstChild, glow, sprite, ch, sheet: ch, pos: [...at], phase: Math.floor(Math.random() * n) };
    place(b);
    return b;
  };
  const setSprite = (b, s) => {
    if (b.sprite === s) return;
    b.sprite = s;
    const sh = sheetOf(b, s);
    if (sh !== b.sheet) { // the painting strips are their own sheet
      b.sheet = sh;
      b.view.setAttribute('width', sh.span);
      b.view.setAttribute('height', sh.span);
      b.img.setAttribute('height', sh.frame);
      place(b);
    }
    b.img.setAttribute('href', `${sh.dir}/${s}.webp`);
    b.img.setAttribute('width', sh.frame * framesOf(b, s));
    b.phase %= framesOf(b, s);
    b.view.setAttribute('viewBox', `${b.phase * sh.frame} 0 ${sh.frame} ${sh.frame}`);
  };

  const cells = walkableCells();
  const key = (c) => `${c[0]},${c[1]}`;
  const free = new Set(cells.map(key));
  const nearestCell = (x, y) => {
    const c = pxToCell(x, y);
    if (free.has(key(c))) return c;
    let best = cells[0];
    let bd = Infinity;
    for (const k of cells) { const [px, py] = cellToPx(...k); const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = k; } }
    return best;
  };
  // two robots (user: "remove 2 robots leave 2"): both wander the floor, and go to the conveyor's two work spots while
  // an order is built
  const stations = [];
  const workCells = WORK_SPOTS.map(([x, y]) => nearestCell(x, y));
  const walkers = [cells[Math.floor(cells.length * 0.3)], cells[Math.floor(cells.length * 0.72)]].map((c, i) => Object.assign(
    mkBot(cellToPx(...c), 'idle-90', 'The AssetBench Robot. Click to order from the Studio.'),
    { idx: i, cell: c, path: [], yaw: 90, state: 'idle', until: performance.now() + 800 + i * 1800, wait: 0, goal: null },
  ));
  // robot-to-robot collision: the cells round the other walker (where he stands, its four neighbours, the one he's
  // stepping into, and three cells round each) are off limits, so they keep apart
  const NEAR = [];
  for (let du = -4; du <= 4; du++) for (let dv = -4; dv <= 4; dv++) if (Math.abs(du) + Math.abs(dv) <= 4) NEAR.push([du, dv]); // four cells round (the iso robots are wider)
  const around = (c) => NEAR.map(([du, dv]) => key([c[0] + du, c[1] + dv]));
  let fixedHeld = new Set();
  // --- the Gilded Gallery easel and its sandbox --------------------------------------------------------------------
  const EASEL_NEAR = NEAR.filter(([du, dv]) => Math.abs(du) + Math.abs(dv) <= 2);
  const FRONT = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }; // the grid step a facing looks along
  let gal = { ...GALLERY.home };
  try { const saved = JSON.parse(localStorage.getItem(GALLERY_KEY) || 'null'); if (saved && Number.isFinite(saved.x) && [0, 90, 180, 270].includes(saved.yaw)) gal = saved; } catch { /* private mode */ }
  const galView = el('svg', { width: GALLERY.span, height: GALLERY.span, viewBox: `0 0 ${GALLERY.frame} ${GALLERY.frame}`, overflow: 'hidden' },
    [el('image', { x: 0, y: 0, width: GALLERY.frame, height: GALLERY.frame })]);
  // the picture on its canvas: the order's image painted in, left to right, as the job goes
  const CANVAS_W = 100, CANVAS_H = 150;
  const canvasClipRect = el('rect', { x: 0, y: 0, width: 0, height: CANVAS_H });
  const canvasClipId = uid('lair-canvas');
  const canvasImg = el('image', { x: 0, y: 0, width: CANVAS_W, height: CANVAS_H, preserveAspectRatio: 'xMidYMid slice' });
  const canvasDab = el('circle', { class: 'sws-lair__dab', r: 6, cy: CANVAS_H / 2 });
  const canvasG = el('g', { class: 'sws-lair__canvas', visibility: 'hidden' }, [
    el('clipPath', { id: canvasClipId }, [canvasClipRect]),
    el('g', { 'clip-path': `url(#${canvasClipId})` }, [el('rect', { width: CANVAS_W, height: CANVAS_H, fill: '#f6efe2' }), canvasImg]),
    canvasDab,
  ]);
  const easelG = el('g', { class: 'sws-lair__easel', tabindex: -1 }, [galView, canvasG, el('title', {}, ['The Gilded Gallery: a robot paints here while a colouring page is made. Press M to move it.'])]);
  const easel = { g: easelG, pos: [gal.x, gal.y], cell: pxToCell(gal.x, gal.y) };
  const drawEasel = () => {
    easel.pos = [gal.x, gal.y];
    easel.cell = nearestCell(gal.x, gal.y);
    const k = GALLERY.span / GALLERY.frame;
    const ox = gal.x - GALLERY.span * GALLERY.foot[0], oy = gal.y - GALLERY.span * GALLERY.foot[1];
    galView.setAttribute('x', ox);
    galView.setAttribute('y', oy);
    galView.firstChild.setAttribute('href', `${GALLERY.dir}/static-${gal.yaw}.webp`);
    const q = GALLERY.canvas[gal.yaw];
    canvasG.style.display = q ? '' : 'none';
    if (q) {
      const [tl, tr, bl] = q.map(([fx, fy]) => [ox + fx * k, oy + fy * k]);
      const m = [(tr[0] - tl[0]) / CANVAS_W, (tr[1] - tl[1]) / CANVAS_W, (bl[0] - tl[0]) / CANVAS_H, (bl[1] - tl[1]) / CANVAS_H, tl[0], tl[1]];
      canvasG.setAttribute('transform', `matrix(${m.join(' ')})`);
    }
    // the painter stands three cells out in front of the canvas, facing it
    const [du, dv] = FRONT[gal.yaw];
    const want = [easel.cell[0] + du * 3, easel.cell[1] + dv * 3];
    easel.paintCell = free.has(key(want)) ? want : nearestCell(...cellToPx(...want));
    easel.paintYaw = (gal.yaw + 180) % 360;
    fixedHeld = new Set([...stations.flatMap((st) => around(st.cell)), ...around(nearestCell(...ARM)).slice(0, 13),
      ...EASEL_NEAR.map(([a, c]) => key([easel.cell[0] + a, easel.cell[1] + c]))]);
  };
  drawEasel();
  botLayer.append(easelG);
  const held = (me) => {
    const s = new Set(fixedHeld);
    for (const o of walkers) if (o !== me) { for (const k of around(o.cell)) s.add(k); if (o.path[0]) for (const k of around(o.path[0])) s.add(k); }
    return s;
  };
  // A* over the floor cells, 4-way, so every step runs along the room's isometric axes
  const plan = (from, to, blocked) => {
    const goal = key(to);
    if (!free.has(goal) || blocked.has(goal)) return null;
    const start = key(from);
    const open = [[from, 0]];
    const g = new Map([[start, 0]]);
    const prev = new Map();
    const h = (c) => Math.abs(c[0] - to[0]) + Math.abs(c[1] - to[1]);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][1] < open[bi][1]) bi = i;
      const [c] = open.splice(bi, 1)[0];
      const ck = key(c);
      if (ck === goal) {
        const path = [];
        for (let k = ck; k !== start; k = prev.get(k)) path.unshift(k.split(',').map(Number));
        return path;
      }
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = [c[0] + du, c[1] + dv];
        const nk = key(n);
        if (!free.has(nk) || blocked.has(nk)) continue;
        const ng = g.get(ck) + 1;
        if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); prev.set(nk, ck); open.push([n, ng + h(n)]); }
      }
    }
    return null;
  };
  const YAW = { '1,0': 90, '-1,0': 270, '0,1': 0, '0,-1': 180 }; // a step along the grid -> the way he faces
  const goTo = (b, cell, goal) => {
    if (key(cell) === key(b.cell)) { b.state = goal; b.path = []; return true; }
    const p = plan(b.cell, cell, held(b));
    if (!p) return false;
    b.path = p; b.goal = goal; b.state = 'walk'; b.wait = 0;
    return true;
  };

  // --- the job readout and the ready object over the bench ------------------------------------------
  const [bx, by] = BENCH;
  const jobG = el('g', { class: 'sws-lair__job', visibility: 'hidden' }, [
    el('rect', { class: 'sws-lair__job-bg', x: bx - 190, y: by - 40, width: 380, height: 64 }),
    el('text', { class: 'sws-lair__job-txt', x: bx, y: by - 10, 'text-anchor': 'middle' }),
    el('rect', { class: 'sws-lair__job-track', x: bx - 170, y: by + 4, width: 340, height: 9 }),
    el('rect', { class: 'sws-lair__job-bar', x: bx - 170, y: by + 4, width: 0, height: 9 }),
  ]);
  const R = 92;
  const readyG = el('g', { class: 'sws-lair__ready', visibility: 'hidden', tabindex: 0, role: 'button' }, [
    el('ellipse', { class: 'sws-lair__ready-pool', cx: bx, cy: by + R + 70, rx: R * 1.4, ry: R * 0.35 }),
    el('g', { class: 'sws-lair__ready-bob' }, [
      el('g', { class: 'sws-lair__ready-spin' }, [
        el('rect', { class: 'sws-lair__ready-frame', x: bx - R - 6, y: by - R - 6, width: 2 * R + 12, height: 2 * R + 12 }),
        el('image', { class: 'sws-lair__ready-img', x: bx - R, y: by - R, width: 2 * R, height: 2 * R, preserveAspectRatio: 'xMidYMid slice' }),
      ]),
      el('text', { class: 'sws-lair__ready-txt', x: bx, y: by + R + 44, 'text-anchor': 'middle' }),
    ]),
    el('title', {}),
  ]);
  svg.append(jobG, readyG);
  wrap.append(svg);
  wrap.insertAdjacentHTML('beforeend', `
    <div class="sws-lair__nav">
      <button type="button" class="sws-lair__knob" data-lair-nav="down" title="Go to the Studio" aria-label="Go to the Studio">↓</button>
      <button type="button" class="sws-lair__knob" data-lair-nav="top" title="Back to the top of the Shop" aria-label="Back to the top of the Shop">←</button>
    </div>
    <div class="sws-lair__free is-collapsed" data-free-colouring data-lair-panel="free">
      <span class="sws-lair__fg-rivet is-tl" aria-hidden="true"></span>
      <span class="sws-lair__fg-rivet is-tr" aria-hidden="true"></span>
      <span class="sws-lair__fg-rivet is-bl" aria-hidden="true"></span>
      <span class="sws-lair__fg-rivet is-br" aria-hidden="true"></span>
      <div class="sws-lair__fg-inner">
      <div class="sws-lair__menu-bar" data-lair-head="free">
        <span class="sws-lair__panel-title" data-text="FREE GIFT">FREE GIFT</span>
        <button type="button" class="sws-lair__collapse is-gold sws-lair__fg-close" data-lair-collapse="free" aria-expanded="false" title="Expand Free Gift" aria-label="Expand Free Gift">+</button>
      </div>
      <div class="sws-lair__vpick" role="group" tabindex="0" aria-label="Choose a free gift: swipe or use the arrows">
        <button type="button" class="sws-lair__arrow sws-lair__varrow" data-prod-step="-1" aria-label="Previous gift">
          <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M8.5 2.5L3 8l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <img class="sws-lair__ghost sws-lair__vghost" data-pghost="-1" alt="" aria-hidden="true">
        <div class="sws-lair__vtile" title="Click to upload an image or 3D model">
          <span class="sws-lair__vtile-card">
            <img class="sws-lair__vtile-img" alt="">
          </span>
          <svg class="sws-lair__fg-pencils" viewBox="0 0 64 44" aria-hidden="true">
            <g transform="rotate(-18 14 38)"><rect x="8" y="14" width="6.5" height="28" rx="1" fill="#dc2626" stroke="#1e1b2e" stroke-width="1.2"/><polygon points="8,14 14.5,14 11.25,6" fill="#fde68a" stroke="#1e1b2e" stroke-width="1"/><polygon points="10,9 12.5,9 11.25,6" fill="#dc2626"/></g>
            <g transform="rotate(-7 24 38)"><rect x="17" y="12" width="6.5" height="30" rx="1" fill="#facc15" stroke="#1e1b2e" stroke-width="1.2"/><polygon points="17,12 23.5,12 20.25,4" fill="#fde68a" stroke="#1e1b2e" stroke-width="1"/><polygon points="19,7 21.5,7 20.25,4" fill="#eab308"/></g>
            <g transform="rotate(4 33 38)"><rect x="26" y="13" width="6.5" height="29" rx="1" fill="#2563eb" stroke="#1e1b2e" stroke-width="1.2"/><polygon points="26,13 32.5,13 29.25,5" fill="#fde68a" stroke="#1e1b2e" stroke-width="1"/><polygon points="28,8 30.5,8 29.25,5" fill="#2563eb"/></g>
            <g transform="rotate(14 42 38)"><rect x="35" y="15" width="6.5" height="27" rx="1" fill="#9333ea" stroke="#1e1b2e" stroke-width="1.2"/><polygon points="35,15 41.5,15 38.25,7" fill="#fde68a" stroke="#1e1b2e" stroke-width="1"/><polygon points="37,10 39.5,10 38.25,7" fill="#9333ea"/></g>
            <g transform="rotate(24 50 38)"><rect x="44" y="17" width="6.5" height="25" rx="1" fill="#16a34a" stroke="#1e1b2e" stroke-width="1.2"/><polygon points="44,17 50.5,17 47.25,9" fill="#fde68a" stroke="#1e1b2e" stroke-width="1"/><polygon points="46,12 48.5,12 47.25,9" fill="#16a34a"/></g>
          </svg>
        </div>
        <div class="sws-lair__fg-titlewrap">
          <div class="sws-lair__fg-titlebox">
            <span class="sws-lair__tile-name sws-lair__vtile-name"></span>
          </div>
          <span class="sws-lair__free-tag sws-lair__vtile-tag">
            <svg class="sws-lair__fg-giftico" viewBox="0 0 20 20" aria-hidden="true">
              <rect x="2.5" y="8" width="15" height="9.5" rx="1.4" fill="#fbbf24" stroke="#451a03" stroke-width="1.4"/>
              <rect x="1.5" y="5" width="17" height="3.8" rx="1" fill="#fde047" stroke="#451a03" stroke-width="1.3"/>
              <rect x="8.6" y="5" width="2.8" height="12.5" fill="#b45309"/>
              <path d="M10 5C8.5 1.8 5 1.8 5.4 4.2 5.7 5.2 8.2 5.2 10 5zm0 0C11.5 1.8 15 1.8 14.6 4.2 14.3 5.2 11.8 5.2 10 5z" fill="#fef08a" stroke="#451a03" stroke-width="1.1"/>
            </svg>
            <span class="sws-lair__vtile-tag-txt">FREE</span>
          </span>
        </div>
        <img class="sws-lair__ghost sws-lair__vghost" data-pghost="1" alt="" aria-hidden="true">
        <button type="button" class="sws-lair__arrow sws-lair__varrow" data-prod-step="1" aria-label="Next gift">
          <svg viewBox="0 0 12 16" aria-hidden="true"><path d="M3.5 2.5L9 8l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
      <div class="sws-lair__free-body">
      <div class="sws-lair__engine" role="group" aria-label="Which AI makes the page" hidden>
        <button type="button" class="sws-lair__eng" data-engine="free" aria-pressed="true" title="ColouringStudio's free AI">Free AI</button>
        <button type="button" class="sws-lair__eng is-pro" data-engine="pro" aria-pressed="false" title="ColouringStudio's Pro AI (OpenAI) - free here in the lair">★ Pro AI · free</button>
        <button type="button" class="sws-lair__eng is-claude" data-engine="claude" aria-pressed="false" title="Claude looks at your picture and draws the colouring page as SVG line art - free here in the lair">✳ Claude</button>
        <a class="sws-lair__eng-link" href="/pricing" hidden>Get a licence →</a>
      </div>
      <label class="sws-lair__drop" data-free-drop>
        <input type="file" accept="image/png,image/jpeg,image/webp,.glb,.gltf,.fbx" class="sws-lair__drop-input">
        <img class="sws-lair__drop-thumb" alt="" hidden>
        <span class="sws-lair__drop-txt">Drop an image or 3D model for a <em>free</em> 5-colour action scene + colouring page (.zip)</span>
      </label>
      <div class="sws-lair__modes" role="group" aria-label="5-Colour Action + ColouringStudio">
        <button type="button" class="sws-lair__pipe-btn is-astra sws-lair__gold-btn sws-lair__fg-plaque" data-free-action aria-pressed="true" title="5-Colour Action Studio: Astra plans a 5-colour graphic-novel action scene, GPT Image 2.6 Sunburst draws it, locked to exact 5 colours + ColouringStudio ZIP">
          <i class="sws-lair__fg-bolt is-tl" aria-hidden="true"></i>
          <i class="sws-lair__fg-bolt is-tr" aria-hidden="true"></i>
          <i class="sws-lair__fg-bolt is-bl" aria-hidden="true"></i>
          <i class="sws-lair__fg-bolt is-br" aria-hidden="true"></i>
          <svg class="sws-lair__fg-star" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.1,8.6" fill="url(#fgStarGrad)" stroke="#78350f" stroke-width="1.3"/><defs><linearGradient id="fgStarGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fffbeb"/><stop offset="50%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient></defs></svg>
          <span class="sws-lair__fg-plaque-txt">5-Colour Action +<br>ColouringStudio</span>
          <svg class="sws-lair__fg-star" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2 14.9,8.6 22,9.3 16.6,14 18.2,21 12,17.3 5.8,21 7.4,14 2,9.3 9.1,8.6" fill="url(#fgStarGrad)" stroke="#78350f" stroke-width="1.3"/></svg>
        </button>
      </div>
      <div class="sws-lair__swatches" data-lair-swatches hidden></div>
      <div class="sws-lair__dl" hidden>
        <a class="sws-lair__dl-a is-main sws-lair__gold-btn sws-lair__fg-plaque" data-dl="zip">⬇ Download ZIP (Colour + Colouring Page)</a>
      </div>
      <ol class="sws-lair__pipe sws-lair__fg-steps" aria-label="Progress stages">
        <li class="sws-lair__fg-step is-done" data-st="choose">
          <span class="sws-lair__fg-num">1</span>
          <span class="sws-lair__fg-tick" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.2l3 3 6-6.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <svg class="sws-lair__fg-ico" viewBox="0 0 36 28" aria-hidden="true">
            <path d="M16 4C8.5 4 3 9.2 3 15.2c0 4.5 3.6 7.8 8.2 7.8 2 0 3.3-1 3.3-2.5 0-.8-.4-1.5-.4-2.1 0-1 .8-1.8 1.9-1.8h2.6c4.2 0 7.4-2.8 7.4-6.4C26 6.4 21.8 4 16 4z" fill="#fef3c7" stroke="#451a03" stroke-width="1.6"/>
            <circle cx="9.2" cy="14" r="2.2" fill="#ef4444"/><circle cx="13" cy="9.5" r="2.2" fill="#facc15"/><circle cx="18.6" cy="9.2" r="2.2" fill="#22c55e"/><circle cx="22.2" cy="12.6" r="2" fill="#3b82f6"/>
            <path d="M23.5 18.5l8.5-10.5c.8-1 2.2-.2 1.5.9l-7.2 11.4c-.7 1-1.9 1.6-3.1 1.4l-.8-.2.2-.8c.2-.9.5-1.6.9-2.2z" fill="#dc2626" stroke="#451a03" stroke-width="1.3"/>
            <path d="M21.2 21.8c-1.5.3-2.6-.3-3.1-1.4 1.1-.4 2-1.2 2.7-2.2l1.6 1.3c-.2 1.1-.5 2-1.2 2.3z" fill="#38bdf8" stroke="#1e3a8a" stroke-width="1.1"/>
          </svg>
          <span class="sws-lair__fg-lbl">Choose<br>Style</span>
        </li>
        <li class="sws-lair__fg-chev" aria-hidden="true"><svg viewBox="0 0 10 16"><path d="M2.5 2.5L8 8l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></li>
        <li class="sws-lair__fg-step is-active" data-st="customise" role="button" tabindex="0" title="Drop or pick an image or 3D model">
          <span class="sws-lair__fg-num">2</span>
          <span class="sws-lair__fg-tick" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.2l3 3 6-6.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <svg class="sws-lair__fg-ico" viewBox="0 0 32 28" aria-hidden="true">
            <g transform="rotate(-38 16 14)">
              <rect x="8" y="10" width="16" height="8" rx="1.2" fill="#facc15" stroke="#451a03" stroke-width="1.6"/>
              <rect x="8" y="13" width="16" height="2.4" fill="#f59e0b"/>
              <rect x="23" y="10" width="4.2" height="8" rx="1" fill="#fb7185" stroke="#451a03" stroke-width="1.4"/>
              <rect x="21.5" y="10" width="2.2" height="8" fill="#cbd5e1" stroke="#451a03" stroke-width="1.1"/>
              <polygon points="8,10 8,18 2,14" fill="#fde68a" stroke="#451a03" stroke-width="1.5" stroke-linejoin="round"/>
              <polygon points="4.3,12.5 4.3,15.5 2,14" fill="#1e293b"/>
            </g>
          </svg>
          <span class="sws-lair__fg-lbl">Customise</span>
        </li>
        <li class="sws-lair__fg-chev" aria-hidden="true"><svg viewBox="0 0 10 16"><path d="M2.5 2.5L8 8l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></li>
        <li class="sws-lair__fg-step is-locked" data-st="download" role="button" tabindex="0" title="Download your finished ZIP">
          <span class="sws-lair__fg-num">3</span>
          <span class="sws-lair__fg-tick" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.2l3 3 6-6.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <svg class="sws-lair__fg-ico" viewBox="0 0 32 28" aria-hidden="true">
            <path d="M16 4v12.5m0 0l-5.2-5.2M16 16.5l5.2-5.2" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M6.5 18.5v3.5a2 2 0 002 2h15a2 2 0 002-2v-3.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="sws-lair__fg-lbl">Download</span>
        </li>
      </ol>
      </div>
      </div>
    </div>`);
  wrap.querySelector('[data-lair-nav="down"]').addEventListener('click', onOrder);
  wrap.querySelector('[data-lair-nav="top"]').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  host.append(wrap);

  // --- collapsible Robot Lair overlay menu (free) — starts collapsed by default ---
  const LAIR_COLLAPSE_KEY = 'ab-lair-collapsed-v2';
  let lairCollapsed = {};
  try { lairCollapsed = JSON.parse(localStorage.getItem(LAIR_COLLAPSE_KEY) || '{}') || {}; } catch { lairCollapsed = {}; }
  const setLairCollapsed = (id, collapsed, save = true) => {
    const panel = wrap.querySelector(`[data-lair-panel="${id}"]`);
    const btn = wrap.querySelector(`[data-lair-collapse="${id}"]`);
    if (!panel || !btn) return;
    panel.classList.toggle('is-collapsed', collapsed);
    btn.setAttribute('aria-expanded', String(!collapsed));
    btn.textContent = id === 'free' ? (collapsed ? '+' : '✕') : (collapsed ? '▸' : '▾');
    const label = id === 'studio' ? 'ColouringStudio' : 'Free Gift';
    btn.title = collapsed ? `Expand ${label}` : `Collapse ${label}`;
    btn.setAttribute('aria-label', btn.title);
    lairCollapsed[id] = collapsed;
    if (save) {
      try { localStorage.setItem(LAIR_COLLAPSE_KEY, JSON.stringify(lairCollapsed)); } catch { /* ignore */ }
    }
  };
  for (const id of ['free']) {
    const initial = lairCollapsed[id] !== undefined ? Boolean(lairCollapsed[id]) : true;
    setLairCollapsed(id, initial, false);
    const btn = wrap.querySelector(`[data-lair-collapse="${id}"]`);
    const head = wrap.querySelector(`[data-lair-head="${id}"]`);
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      setLairCollapsed(id, !lairCollapsed[id]);
    });
    head?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      if (lairCollapsed[id]) setLairCollapsed(id, false);
    });
  }

  // Relay every generated lair image to /api/lair-inbox/submit -> Habitat Shop Agent Inbox (non-blocking)
  const titleFromFile = (rawName, fallback) => {
    const clean = String(rawName || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || /^(image|artwork|model|upload|file|photo|img)$/i.test(clean)) return fallback;
    return clean.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 64);
  };
  const sendToShopAgent = async ({ name, sourceName = '', source = 'lair-5colour', colouringBlob, masterBlob = null, zipBlob = null, palette = [], uniqueColorCount = 0, analysis = '', prompt = '' }) => {
    if (!colouringBlob) return;
    try {
      const fd = new FormData();
      fd.append('meta', JSON.stringify({
        name: name || 'Robot Lair Action Colouring Page',
        sourceName,
        source,
        palette,
        uniqueColorCount,
        analysis,
        prompt,
        formats: [...(masterBlob ? ['Master Coloured'] : []), 'PNG', 'JPG', 'SVG', 'WebP', ...(zipBlob ? ['ZIP'] : [])],
      }));
      fd.append('colouring', colouringBlob, 'colouring-page.png');
      if (masterBlob) fd.append('master', masterBlob, 'action-scene-5-colour.png');
      if (zipBlob) fd.append('zip', zipBlob, 'action-pack.zip');
      const res = await fetch('/api/lair-inbox/submit', { method: 'POST', body: fd });
      if (res.ok) logPush('🛍 Sent to Shop Agent Inbox', '#34d399');
    } catch { /* non-blocking: never disrupt visitor download */ }
  };

  // --- jobs -------------------------------------------------------------------------------------------
  // job: { kind: 'order' | 'preview' | 'colouring', name, image, productId, started, ms, progress, status, href, download }
  const product = (id) => SHOP_PRODUCTS.find((p) => p.id === id);

  // the colouring page drawing itself in on the centre monitor, a pen line sweeping across
  const { W: CW, H: CH } = mon.centre;
  const colourImg = el('image', { x: 0, y: 0, width: CW, height: CH, preserveAspectRatio: 'xMidYMid meet' });
  const drawClipId = uid('lair-draw');
  const drawClip = el('rect', { x: 0, y: 0, width: 0, height: CH });
  const pen = el('rect', { class: 'sws-lair__pen', x: 0, y: 0, width: 2, height: CH });
  const srcImg = el('image', { x: 0, y: 0, width: CW, height: CH, preserveAspectRatio: 'xMidYMid meet', class: 'sws-lair__draw-src' });
  const sendTxt = el('text', { class: 'sws-lair__draw-send', x: CW / 2, y: CH - 6, 'text-anchor': 'middle' }, ['→ COLOURINGSTUDIO']);
  drawG.append(
    el('rect', { width: CW, height: CH, fill: '#fff' }), srcImg,
    el('clipPath', { id: drawClipId }, [drawClip]),
    el('g', { 'clip-path': `url(#${drawClipId})` }, [el('rect', { width: CW, height: CH, fill: '#fff' }), colourImg]),
    pen, sendTxt,
  );
  // while it's away at ColouringStudio: the customer's picture, faded, a scan line going over it; once the page is
  // back: the page drawing itself in over the picture, left to right
  const drawColouring = (now = performance.now()) => {
    const on = job?.kind === 'colouring';
    drawG.setAttribute('visibility', on ? 'visible' : 'hidden');
    statsG.setAttribute('visibility', on ? 'hidden' : 'visible');
    if (!on) return;
    const sending = job.phase === 'sending' || job.phase === 'cast';
    const d = job.status === 'ready' ? 1 : job.phase === 'conveyor' ? Math.min(1, (now - (job.beltStart || now)) / BELT_RIDE_MS) : 0;
    drawClip.setAttribute('width', CW * d);
    pen.setAttribute('x', sending ? (CW - 2) * (0.5 + 0.5 * Math.sin(now / 350)) : CW * d - 1);
    pen.setAttribute('visibility', job.status === 'ready' ? 'hidden' : 'visible');
    sendTxt.setAttribute('visibility', sending ? 'visible' : 'hidden');
  };

  const isPageJob = (j) => !!j && (j.kind === 'colouring' || (j.kind === 'preview' && /colouring/.test(j.productId || '')));
  const showJob = () => {
    const building = job && job.status !== 'ready';
    jobG.setAttribute('visibility', building ? 'visible' : 'hidden');
    readyG.setAttribute('visibility', job?.status === 'ready' ? 'visible' : 'hidden');
    drawOrder();
    drawColouring();
    if (!job) return;
    const label = job.name.toUpperCase();
    const pageFlow = isPageJob(job);
    if (building) {
      const pct = Math.round(job.progress);
      if (job.kind === 'colouring') {
        const msg = job.phase === 'cast'
          ? `📜 Scroll cast to conveyor · ${pct}%`
          : job.phase === 'conveyor'
            ? `⚙ Belt delivering to arm · ${pct}%`
            : `🎨 Painting 5-colour scene · ${pct}%`;
        jobG.querySelector('text').textContent = msg;
      } else {
        jobG.querySelector('text').textContent = `🔧 Building ${job.name} · ${pct}%`;
      }
      jobG.querySelector('.sws-lair__job-bar').setAttribute('width', (340 * pct) / 100);
      if (pageFlow) {
        // Page production choreography: robot paints at easel -> scroll pops & casts -> animated belt carries scroll -> arm shelves it
        parcel.setAttribute('visibility', 'hidden');
        const onBelt = job.kind === 'colouring' ? job.phase === 'conveyor' : job.progress >= 78;
        belt.classList.toggle('is-moving', onBelt);
      } else {
        parcel.setAttribute('visibility', 'visible');
        const t = Math.min(1, job.progress / 100);
        parcel.setAttribute('transform', `translate(${c0[0] + (c1[0] - c0[0]) * t} ${c0[1] + (c1[1] - c0[1]) * t - 8})`);
        parcelTxt.textContent = label.slice(0, Math.max(1, Math.ceil(label.length * Math.min(1, t * 2.2)))); // written as it rolls
        belt.classList.add('is-moving');
      }
    } else {
      // done: the scroll/parcel leaves the belt and is stored as a box on the shelf by the robot arm
      parcel.setAttribute('visibility', 'hidden');
      scrollG.setAttribute('visibility', 'hidden');
      if (!job.shelved) { job.shelved = true; armPlace(job.name, job.orderId || ''); }
      belt.classList.remove('is-moving');
      readyG.querySelector('image').setAttribute('href', job.image);
      readyG.querySelector('text').textContent = `✓ ${job.name} ready · click to ${job.kind === 'preview' ? 'order' : 'download'}`;
      readyG.querySelector('title').textContent = job.kind === 'preview' ? `${job.name}, built by the robots. Click to order the real thing from the Studio.` : `Your ${job.name} is ready - click to download it.`;
    }
  };
  const begin = (j) => {
    job = { started: performance.now(), progress: 0, status: 'building', ...j };
    newMail(job.name);
    setSign(`NEW ORDER · ${job.name.toUpperCase()}`);
    showJob();
  };
  const startPreview = (id) => {
    const p = product(id);
    if (!p || (job && job.status !== 'ready')) return; // a job in production keeps the bench
    begin({ kind: 'preview', name: p.shortName || p.name, image: p.image, productId: p.id, ms: PREVIEW_MS });
  };

  // the colouring page (user: "user has to upload an image, the lair agent sends it to ColouringStudio, it makes
  // the colouring page then returns it to our lair"): the picture goes to ColouringStudio's own free AI engine
  // (POST /api/ai/colouring-page, provider 'cf' - never the paid OpenAI one) and the page comes back to the bench.
  // Clicking the finished page downloads it (user: "a click on the finished colouring page just downloads it").
  const freeEl = wrap.querySelector('[data-free-colouring]');
  // the product chooser: Build Selection turned upright (user, 5 Dec 2026: "make them like all our other selectors,
  // post/previous faint, with floor shadows"): the chosen product bright, the ones either side faint; arrows, the faint
  // tiles, the arrow keys, the wheel or a vertical swipe step through them
  const vpick = wrap.querySelector('.sws-lair__vpick');
  const prodArrows = [...vpick.querySelectorAll('[data-prod-step]')];
  const PN = LAIR_PRODUCTS.length;
  let prodAt = 0;
  const prodRel = (k) => LAIR_PRODUCTS[(((prodAt + k) % PN) + PN) % PN];
  const showProd = () => {
    const pr = prodRel(0);
    vpick.querySelector('.sws-lair__vtile-img').src = pr.image;
    vpick.querySelector('.sws-lair__vtile-name').textContent = pr.name;
    const tag = vpick.querySelector('.sws-lair__vtile-tag');
    const tagTxt = tag?.querySelector('.sws-lair__vtile-tag-txt');
    if (tagTxt) tagTxt.textContent = pr.tag || '';
    else if (tag) tag.textContent = pr.tag || '';
    if (tag) tag.hidden = !pr.tag;
    for (const g of vpick.querySelectorAll('[data-pghost]')) g.src = prodRel(Number(g.dataset.pghost)).image;
    for (const b of prodArrows) b.disabled = PN < 2;
    vpick.classList.toggle('is-single', PN < 2);
    freeEl.dataset.product = pr.id;
  };
  const stepProd = (d) => { if (PN < 2) return; prodAt = (prodAt + d + PN) % PN; showProd(); };
  prodArrows.forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); stepProd(Number(b.dataset.prodStep)); }));
  vpick.querySelectorAll('[data-pghost]').forEach((g) => g.addEventListener('click', () => stepProd(Number(g.dataset.pghost))));
  vpick.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault(); stepProd(e.key === 'ArrowDown' ? 1 : -1);
  });
  let wheelAt = 0;
  vpick.addEventListener('wheel', (e) => {
    if (PN < 2) return;
    e.preventDefault();
    if (performance.now() - wheelAt < 280) return;
    wheelAt = performance.now();
    stepProd(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  let swipeY = null;
  vpick.addEventListener('pointerdown', (e) => { swipeY = e.clientY; });
  vpick.addEventListener('pointerup', (e) => {
    if (swipeY === null) return;
    const dy = e.clientY - swipeY;
    swipeY = null;
    if (Math.abs(dy) > 24) stepProd(dy < 0 ? 1 : -1);
  });
  vpick.addEventListener('pointercancel', () => { swipeY = null; });
  showProd();
  const drop = wrap.querySelector('[data-free-drop]');
  const dropInput = drop.querySelector('input');
  const dropTxt = drop.querySelector('.sws-lair__drop-txt');
  const dropThumb = drop.querySelector('.sws-lair__drop-thumb');
  const freeActionBtn = wrap.querySelector('[data-free-action]');
  if (freeActionBtn) freeActionBtn.addEventListener('click', () => dropInput.click());
  const say = (t, bad = false) => {
    const str = String(t ?? '');
    dropTxt.replaceChildren();
    str.split(/(\bfree\b)/i).forEach((part) => {
      if (/^free$/i.test(part)) {
        const em = document.createElement('em');
        em.textContent = part;
        dropTxt.append(em);
      } else if (part) {
        dropTxt.append(document.createTextNode(part));
      }
    });
    drop.classList.toggle('is-bad', bad);
  };
  // the AI pipeline (user, 4 Dec 2026: "add a pipeline to the lair via button: image in - image analysis - prompt for
  // colouring page - generation"): POST /api/ai/colouring-pipeline streams one line per step; each step lights up
  // here, and what the AIs saw and wrote scrolls through the left monitor's log
  // ✨ Astra + Sunburst only (5 Dec 2026, user: "take the free option out of the lair"): Astra plans, GPT Image 2.6
  // Sunburst draws. The free AI is no longer a choice, only the automatic backup if OpenAI fails or runs out of credit.
  const pipeList = wrap.querySelector('.sws-lair__pipe');
  const usePipe = true;
  const STEP_MAP = { in: 'choose', analyse: 'customise', prompt: 'customise', generate: 'download' };
  const pipeStep = (st, state, tip = '') => {
    const key = STEP_MAP[st] || st;
    const li = pipeList.querySelector(`[data-st="${key}"]`);
    if (!li) return;
    li.classList.remove('is-done', 'is-run', 'is-active', 'is-bad', 'is-locked');
    if (state) li.classList.add(`is-${state}`);
    if (tip) li.title = tip;
  };
  const pipeReset = () => {
    pipeStep('choose', 'done');
    pipeStep('customise', 'active');
    pipeStep('download', 'locked');
  };
  pipeList.querySelector('[data-st="customise"]')?.addEventListener('click', () => dropInput.click());
  pipeList.querySelector('[data-st="download"]')?.addEventListener('click', () => {
    const a = dlRow.querySelector('[data-dl="zip"]');
    if (a && !a.hidden && a.href) a.click();
    else dropInput.click();
  });
  wrap.querySelector('.sws-lair__vtile')?.addEventListener('click', () => dropInput.click());
  const askPipe = async (img) => {
    const fd = new FormData();
    fd.append('image', img, 'artwork.jpg');
    // user, 5 Dec 2026: Astra plans the page, GPT Image 2.6 Sunburst draws it; the Worker falls back to the free AI
    fd.append('engine', 'astra');
    fd.append('look', 'colour8'); // 🎨 a full-colour 8-colour action scene, traced by ColouringStudio below
    const lk = licenceKey();
    if (lk) fd.append('license_key', lk);
    pipeStep('in', 'done');
    pipeStep('analyse', 'run');
    const res = await fetch('/api/ai/colouring-pipeline', { method: 'POST', body: fd });
    if (!res.ok || !res.body) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `The pipeline could not start (${res.status})`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let result = null;
    let analysisText = '';
    let promptText = '';
    const NEXT = { analyse: 'prompt', prompt: 'generate' };
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let o;
        try { o = JSON.parse(line); } catch { continue; }
        if (o.error) { pipeStep(o.step, 'bad', o.error); throw new Error(o.error); }
        if (o.step === 'fallback') { logPush(`⚠ ${o.text}`, '#f59e0b'); say(`${o.text}…`); continue; }
        pipeStep(o.step, 'done', o.text || '');
        if (o.engine && o.step !== 'generate') logPush(`🧠 ${o.engine}`, '#10b981');
        if (NEXT[o.step]) pipeStep(NEXT[o.step], 'run');
        if (o.step === 'analyse') { analysisText = String(o.text || ''); logPush('👁 Analysis:', '#38bdf8'); logPush(o.text.slice(0, 120), '#9ccfe8'); say('Analysed - writing the 5-colour action prompt…'); }
        if (o.step === 'prompt') { promptText = String(o.text || ''); logPush('✍ Prompt:', '#a855f7'); logPush(o.text.slice(0, 120), '#cdb3f0'); say('Prompt written - generating 5-colour action scene…'); }
        if (o.step === 'generate') {
          result = { ok: true, image: o.image, provider: o.provider || 'cf', look: o.look || '', format: /^data:image\/png/.test(o.image) ? 'png' : 'jpg', analysis: analysisText, prompt: promptText };
          if (o.engine) logPush(`🎨 Drawn by ${o.engine}`, '#10b981');
        }
      }
      if (done) break;
    }
    if (!result) throw new Error('The pipeline stopped before the page was made - please try again.');
    return result;
  };
  let srcUrl = '';
  let pageUrl = '';
  let easelUrl = '';
  // ★ Pro AI (user, 4 Dec 2026: "a button to use the paid AI ... licence only"): ColouringStudio's OpenAI converter,
  // the same request its own Pro AI button makes; the Worker checks the licence and counts the Pro credit, so it costs
  // the site nothing unless a paying customer runs it (GPT Image 2.6 Sunburst at medium quality)
  // user, 4 Dec 2026: "hide the choice of AI" then "use the free AI with that christmas prompt instead": every page is
  // made by the free AI (Workers AI FLUX.2) with the Christmas brief (style 'xmas'), as a 2:3 portrait
  let engine = 'free';
  const licenceKey = () => {
    try {
      const main = JSON.parse(localStorage.getItem('assetbench_license_v1') || 'null');
      if (main?.valid && main?.key) return String(main.key).trim();
      const tools = JSON.parse(localStorage.getItem('assetbench_tool_licenses_v1') || '{}');
      if (tools?.['line-studio']?.valid && tools['line-studio']?.key) return String(tools['line-studio'].key).trim();
    } catch { /* storage blocked */ }
    return '';
  };
  // isOwner is defined above for admin-only gating.
  const engLink = freeEl.querySelector('.sws-lair__eng-link');
  freeEl.querySelectorAll('[data-engine]').forEach((b) => b.addEventListener('click', () => {
    engine = b.dataset.engine;
    freeEl.querySelectorAll('[data-engine]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const needKey = false; // Pro is free in the lair now (the Worker allows source=lair)
    engLink.hidden = !needKey;
    freeEl.classList.toggle('is-pro', engine !== 'free');
    say(engine === 'pro'
      ? (isOwner() ? '★ Pro AI: free for you (owner) - drop a picture' : '★ Pro AI: free - drop a picture')
      : engine === 'claude' ? '✳ Claude draws it as line art (SVG) - drop a picture'
        : '⬆ Drop an image here, or click to choose', needKey);
  }));
  // ⬇ the finished ZIP (6 Dec 2026: colour copy + ColouringStudio colouring page copy) + verified 8-colour swatches
  const dlRow = freeEl.querySelector('.sws-lair__dl');
  const swatchRow = freeEl.querySelector('[data-lair-swatches]');
  const dlFiles = {};
  const setSwatches = (palette = null) => {
    if (!swatchRow) return;
    if (!palette?.length) { swatchRow.hidden = true; swatchRow.innerHTML = ''; return; }
    swatchRow.innerHTML = `<div class="sws-lair__sw-head"><span class="sws-lair__sw-cnt">${palette.length}/5</span></div>`
      + `<div class="sws-lair__sw-tray">${palette.map((hex) => `<span class="sws-lair__sw-cell" title="${hex}"><i class="sws-lair__sw-pip" style="background:${hex}"></i><i class="sws-lair__sw" style="background:${hex}"></i></span>`).join('')}</div>`;
    swatchRow.hidden = false;
  };
  const setDownloads = (files) => {
    for (const k of Object.keys(dlFiles)) { URL.revokeObjectURL(dlFiles[k]); delete dlFiles[k]; }
    for (const a of dlRow.querySelectorAll('[data-dl]')) {
      const f = files?.[a.dataset.dl];
      a.hidden = !f;
      if (!f) { a.removeAttribute('href'); continue; }
      dlFiles[a.dataset.dl] = URL.createObjectURL(f.blob);
      a.href = dlFiles[a.dataset.dl];
      a.download = f.name;
    }
    dlRow.hidden = true; // shown when the robots finish
  };
  const startColouring = async (file) => {
    if (!file) return;
    if (job && job.status !== 'ready') { say('The robots are busy - try again in a moment', true); return; }
    // 🧊 a 3D model (GLB / glTF / FBX): rendered front-on to a picture first, then the same as a photo
    if (MODEL_EXT.test(file.name || '')) {
      if (file.size > 60 * 1024 * 1024) { say('That model is over 60 MB', true); return; }
      say('Rendering your 3D model…');
      try {
        file = new File([await modelToImage(file)], 'model.png', { type: 'image/png' });
        logPush('🧊 Model rendered for the lair', '#38bdf8');
      } catch (e) { say(`Couldn't open that model: ${String(e.message || e).slice(0, 50)}`, true); return; }
    }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { say('Use a PNG, JPG or WebP picture, or a GLB / FBX model', true); return; }
    if (file.size > MAX_UPLOAD) { say('That picture is over 15 MB', true); return; }
    setDownloads(null);
    setSwatches(null);
    freeEl.classList.remove('is-ready');
    const pro = engine !== 'free'; // ★ Pro AI (OpenAI) or ✳ Claude
    const provider = engine === 'claude' ? 'claude' : pro ? 'openai' : 'cf';
    const key = pro ? licenceKey() : ''; // sent when there is one (the owner's runs are not counted)

    let bmp;
    try { bmp = await createImageBitmap(file); } catch { say('Could not read that picture', true); return; }
    // the same upload ColouringStudio makes: up to 1024 px, on white, as a JPEG; the size it asks for in 16s
    const sc = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const up = document.createElement('canvas');
    up.width = Math.max(1, Math.round(bmp.width * sc));
    up.height = Math.max(1, Math.round(bmp.height * sc));
    const g = up.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, up.width, up.height);
    g.drawImage(bmp, 0, 0, up.width, up.height);
    const blob = await new Promise((r) => up.toBlob(r, pro ? 'image/png' : 'image/jpeg', 0.92));
    const side = (n) => Math.max(512, Math.min(1024, Math.round(n / 16) * 16));
    if (srcUrl) URL.revokeObjectURL(srcUrl);
    srcUrl = URL.createObjectURL(blob);
    dropThumb.src = srcUrl;
    dropThumb.hidden = false;
    srcImg.setAttribute('href', srcUrl);
    colourImg.removeAttribute('href');
    freeEl.classList.add('is-busy');
    say(provider === 'claude' ? 'The lair agent is taking it to Claude to draw…' : pro ? 'The lair agent is taking it to ColouringStudio ★ Pro…' : 'The lair agent is taking it to ColouringStudio…');
    begin({ kind: 'colouring', name: '5-Colour Action Pack', image: srcUrl, ms: COLOURING_MS, phase: 'sending' });
    logPush('🤖 Agent → ColouringStudio', '#a855f7');
    const mine = job;
    try {
      // one trip to ColouringStudio; Pro goes to OpenAI (free in the lair, paid from the site's balance)
      // ✳ Claude draws it as SVG line art (it doesn't make pictures); the Worker needs ANTHROPIC_API_KEY for that
      const ask = async (via) => {
        const fd = new FormData();
        const paid = via !== 'cf';
        const img = paid ? blob : await new Promise((r) => up.toBlob(r, 'image/jpeg', 0.92));
        fd.append('image', img, paid ? 'artwork.png' : 'artwork.jpg');
        fd.append('width', '688');
        fd.append('height', '1024');
        fd.append('provider', via);
        fd.append('style', 'clean');
        if (paid) {
          fd.append('source', 'lair');
          if (key) fd.append('license_key', key);
        }
        if (via === 'openai') {
          fd.append('model', 'gpt-image-2.6-sunburst');
          fd.append('quality', 'medium');
        }
        const res = await fetch('/api/ai/colouring-page', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok || !data.image) throw new Error(data.error || `ColouringStudio could not make it (${res.status})`);
        return data;
      };
      let data;
      try {
        if (usePipe) {
          pipeReset();
          data = await askPipe(await new Promise((r) => up.toBlob(r, 'image/jpeg', 0.92)));
        } else data = await ask(provider);
      } catch (e) {
        if (!pro) throw e;
        // Pro unavailable (daily limit, or the OpenAI balance has run out): the free AI makes it instead
        if (job !== mine) return;
        const who = provider === 'claude' ? 'Claude' : 'Pro AI';
        logPush(`${provider === 'claude' ? '✳' : '★'} ${who} busy → free AI`, '#f59e0b');
        say(`${who} is unavailable right now - the free AI is making it…`);
        data = await ask('cf');
      }
      if (pro && data.provider === 'openai') logPush(data.credits?.admin ? '★ Pro page · owner, free' : '★ Pro page · free', '#f59e0b');
      if (data.provider === 'claude') logPush('✳ Claude drew it', '#d97757');
      if (job !== mine) return;
      let out = await (await fetch(data.image)).blob();
      // 🎨 5-Colour Action Scene -> lock & verify EXACTLY 5 distinct RGB colours (colour copy) ->
      // pass straight through the live ColouringStudio instance if available (local engine fallback) -> single .zip
      logPush('🎨 Action scene generated', '#f59e0b');
      say('Quantising to exactly 5 distinct colours…');
      const { canvas, pngBlob: colourCopyBlob, palette, uniqueColorCount } = await lockTo8Colours(out, 5);
      setSwatches(palette);
      logPush(`🎨 Verified ${uniqueColorCount}/5 colours: ${palette.join(' ')}`, '#f59e0b');
      if (job !== mine) return;

      // Show the actual 5-colour painting on the easel canvas as the robot finishes painting it
      if (easelUrl) URL.revokeObjectURL(easelUrl);
      easelUrl = URL.createObjectURL(colourCopyBlob);
      job.easelImage = easelUrl;

      say('Running colour scene through our ColouringStudio tool…');
      logPush('🖍 → ColouringStudio tool', '#a855f7');
      const { pngBlob: colouringPngBlob, svg: colouringSvg, via: colouringVia } = await colouringToolConvert(canvas, {
        title: 'AssetBench 5-Colour Action Colouring Page',
        style: 'scene',
        licenseKey: key || licenceKey(),
      });
      if (job !== mine) return;
      if (!colouringPngBlob) throw new Error('ColouringStudio could not render the colouring page');
      logPush(colouringVia === 'colouring-tool' ? '✓ ColouringStudio tool done' : '✓ ColouringStudio outlines done', '#34d399');

      say('Packaging ZIP (colour copy + colouring page)…');
      const zipBlob = await buildActionPackZip({ colourBlob: colourCopyBlob, colouringPngBlob, colouringSvg, colourCount: 5 });
      if (job !== mine) return;

      // Forward every generated lair pack (5-colour master + colouring page + ZIP) to Shop Agent Inbox
      const baseTitle = titleFromFile(file?.name, '5-Colour Action Scene');
      sendToShopAgent({
        name: `${baseTitle} — 5-Colour Action Page`,
        sourceName: file?.name || '',
        source: 'lair-5colour',
        colouringBlob: colouringPngBlob,
        masterBlob: colourCopyBlob,
        zipBlob,
        palette,
        uniqueColorCount,
        analysis: data?.analysis || '',
        prompt: data?.prompt || '',
      });

      const files = {
        zip: { blob: zipBlob, name: 'assetbench-5-colour-action-pack.zip' },
      };
      setDownloads(files);
      if (pageUrl) URL.revokeObjectURL(pageUrl);
      pageUrl = URL.createObjectURL(colouringPngBlob);
      colourImg.setAttribute('href', pageUrl);
      const nowCast = performance.now();
      Object.assign(job, {
        phase: reduce ? 'ready' : 'cast',
        castStart: nowCast,
        drawStart: nowCast,
        image: pageUrl,
        href: dlFiles.zip,
        download: files.zip.name,
      });
      if (reduce) {
        job.progress = 100;
        job.status = 'ready';
        dlRow.hidden = false;
        freeEl.classList.add('is-ready');
        showJob();
      }
      logPush('📜 Scroll cast: easel → belt → shelf', '#f59e0b');
      say('Scroll cast to conveyor belt — arm shelving…');
    } catch (err) {
      if (job !== mine) return;
      logPush('✗ ColouringStudio: try again', '#ff4d4d');
      say(String(err.message || err).slice(0, 80), true);
      job = null;
      parcel.setAttribute('visibility', 'hidden');
      belt.classList.remove('is-moving');
      showJob();
    } finally {
      freeEl.classList.remove('is-busy');
    }
  };
  dropInput.addEventListener('change', () => { startColouring(dropInput.files?.[0]); dropInput.value = ''; });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); startColouring(e.dataTransfer?.files?.[0]); });

  const openReady = () => {
    if (!job || job.status !== 'ready') return;
    if (job.kind === 'preview') { window.dispatchEvent(new CustomEvent('ab:studio-order', { detail: { productId: job.productId } })); return; }
    if (!job.href) return;
    const a = document.createElement('a');
    a.href = job.href;
    if (job.download) a.download = job.download;
    document.body.append(a);
    a.click();
    a.remove();
  };
  readyG.addEventListener('click', openReady);
  readyG.addEventListener('keydown', (e) => { if (e.key === 'Enter') openReady(); });

  const STATUS_PCT = { queued_for_habitat: 8, in_production: 45, quality_check: 88 };
  const onOrderStatus = (e) => {
    const d = e.detail || {};
    const p = product(d.productId);
    if (!p || d.status === 'failed' || d.status === 'awaiting_payment') return; // nothing to build until it's paid
    const ready = d.status === 'delivered';
    const next = {
      kind: 'order', name: p.shortName || p.name, image: p.image, productId: p.id, orderId: d.orderId, href: d.downloadUrl || '',
      status: ready ? 'ready' : 'building', progress: ready ? 100 : Math.max(Number(d.progress) || 0, STATUS_PCT[d.status] ?? 10),
    };
    if (job?.kind === 'order' && job.orderId === d.orderId) Object.assign(job, next);
    else { begin(next); Object.assign(job, { status: next.status, progress: next.progress }); }
    showJob();
  };
  window.addEventListener('ab:lair-order', onOrderStatus);

  // --- the arm -----------------------------------------------------------------------------------------
  // sprite strips from scripts/vault-models/arm-lair-sprites.mjs; arm.json has the claw's spot in every frame
  const ARM_DIR = '/vault/lair/arm';
  const AF = ARM_META.frame;
  const armView = el('svg', { width: ARM_SPAN, height: ARM_SPAN, viewBox: `0 0 ${AF} ${AF}`, overflow: 'hidden' },
    [el('image', { href: `${ARM_DIR}/idle.webp`, x: 0, y: 0, width: AF * ARM_META.frames.idle, height: AF })]);
  armView.setAttribute('x', ARM[0] - ARM_SPAN * ARM_META.foot[0]);
  armView.setAttribute('y', ARM[1] - ARM_SPAN * ARM_META.foot[1]);
  const armG = el('g', { class: 'sws-lair__arm' }, [armView, el('title', {}, ['The lair arm: it stores every finished order on the shelf'])]);
  const arm = { g: armG, pos: ARM, img: armView.firstChild, strip: 'idle', frame: 0, job: null };
  const armStrip = (name) => {
    if (arm.strip === name) return;
    arm.strip = name;
    arm.img.setAttribute('href', `${ARM_DIR}/${name}.webp`);
    arm.img.setAttribute('width', AF * ARM_META.frames[name]);
  };
  // the parcel in the claw: a box like the ones on the shelf, above everything
  const carriedTxt = el('text', { class: 'sws-lair__box-txt', x: 0, y: -11.8, 'text-anchor': 'middle' });
  const carried = el('g', { class: 'sws-lair__carried', visibility: 'hidden' }, [el('g', { class: 'sws-lair__box' }, [el('g', { transform: `rotate(${shelfAng})` }, [
    el('polygon', { class: 'sws-lair__box-top', points: '-21,-28 21,-28 27,-34 -15,-34' }),
    el('polygon', { class: 'sws-lair__box-side', points: '21,-28 27,-34 27,-6 21,0' }),
    el('rect', { class: 'sws-lair__box-face', x: -21, y: -28, width: 42, height: 28 }),
    el('rect', { class: 'sws-lair__box-tag', x: -18, y: -20, width: 36, height: 11 }),
    carriedTxt,
  ])])]);
  const claw = (i) => [ARM[0] + (ARM_META.tcp[i][0] - ARM_META.foot[0]) * ARM_SPAN, ARM[1] + (ARM_META.tcp[i][1] - ARM_META.foot[1]) * ARM_SPAN];
  const queue = []; // orders waiting for the arm
  const armPlace = (name, id) => {
    if (reduce) { toShelf(name, id); return; }
    queue.push({ name, id });
  };
  const stepArm = () => {
    if (!arm.job && queue.length) {
      arm.job = queue.shift();
      arm.frame = 0;
      armStrip('place');
      carriedTxt.textContent = arm.job.name.toUpperCase().slice(0, 11);
      logPush(`🦾 Arm: ${arm.job.name} → shelf`, '#c9973f');
    }
    if (!arm.job) { arm.frame = (arm.frame + 1) % ARM_META.frames.idle; armStrip('idle'); }
    else {
      arm.frame++;
      const f = arm.frame;
      if (f >= ARM_META.frames.place) { arm.job = null; arm.frame = 0; armStrip('idle'); }
      else {
        // waiting on the belt's end till the claw takes it, in the claw till it lets go, then it's on the shelf
        const at = f < ARM_META.grab ? [c1[0] - 6, c1[1] - 2] : claw(f);
        const hang = f < ARM_META.grab ? 0 : 26;
        carried.setAttribute('transform', `translate(${at[0]} ${at[1] + hang})`);
        carried.setAttribute('visibility', f < ARM_META.release ? 'visible' : 'hidden');
        if (f === ARM_META.release) toShelf(arm.job.name, arm.job.id);
      }
    }
    armView.setAttribute('viewBox', `${arm.frame * AF} 0 ${AF} ${AF}`);
  };
  botLayer.append(armG);
  // Rolled parchment scroll that pops up above the easel, casts in an arc onto the animated conveyor belt, and rides to the arm
  const scrollBurst = el('g', { class: 'sws-lair__scroll-burst' }, [
    el('circle', { r: 54, fill: 'none', stroke: '#fde68a', 'stroke-width': 3.5, 'stroke-dasharray': '10 12', opacity: 0.9 }),
    el('circle', { r: 34, fill: '#f5a524', opacity: 0.25 }),
  ]);
  const scrollG = el('g', { class: 'sws-lair__scroll', visibility: 'hidden' }, [
    scrollBurst,
    el('ellipse', { cx: 0, cy: 16, rx: 46, ry: 12, fill: '#000', opacity: 0.32 }),
    // wooden/gold scroll rods at both ends
    el('rect', { x: -54, y: -15, width: 12, height: 30, rx: 5, fill: '#b45309', stroke: '#3b2410', 'stroke-width': 2.5 }),
    el('rect', { x: 42, y: -15, width: 12, height: 30, rx: 5, fill: '#b45309', stroke: '#3b2410', 'stroke-width': 2.5 }),
    el('circle', { cx: -54, cy: 0, r: 5.5, fill: '#fbbf24', stroke: '#3b2410', 'stroke-width': 2 }),
    el('circle', { cx: 54, cy: 0, r: 5.5, fill: '#fbbf24', stroke: '#3b2410', 'stroke-width': 2 }),
    // rolled cream parchment body
    el('rect', { x: -44, y: -17, width: 88, height: 34, rx: 11, fill: '#fef3c7', stroke: '#5a3a10', 'stroke-width': 3 }),
    el('line', { x1: -36, y1: -8, x2: 36, y2: -8, stroke: '#f59e0b', 'stroke-width': 2, opacity: 0.45 }),
    el('line', { x1: -36, y1: 8, x2: 36, y2: 8, stroke: '#b45309', 'stroke-width': 2, opacity: 0.3 }),
    // crimson ribbon + gold wax seal
    el('rect', { x: -8, y: -18, width: 16, height: 36, rx: 2, fill: '#dc2626', stroke: '#5a1010', 'stroke-width': 2 }),
    el('circle', { cx: 0, cy: 0, r: 9, fill: '#f59e0b', stroke: '#5a1010', 'stroke-width': 2 }),
    el('circle', { cx: 0, cy: 0, r: 4, fill: '#fef3c7' }),
  ]);
  const easeOutBack = (t) => { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const updateScroll = (now) => {
    if (!job || job.status !== 'building' || reduce || !isPageJob(job)) {
      scrollG.setAttribute('visibility', 'hidden');
      return;
    }
    const sx = easel.pos[0];
    const sy = easel.pos[1] - 240;
    if (job.kind === 'colouring') {
      if (job.phase === 'cast') {
        const elap = Math.max(0, now - (job.castStart || now));
        scrollG.setAttribute('visibility', 'visible');
        if (elap < SCROLL_POP_MS) {
          const u = Math.min(1, elap / SCROLL_POP_MS);
          const pop = easeOutBack(u);
          const sc = 0.2 + 0.85 * pop;
          const py = sy + 64 * (1 - pop);
          scrollBurst.setAttribute('visibility', 'visible');
          scrollBurst.setAttribute('transform', `scale(${(0.5 + u * 0.9).toFixed(3)}) rotate(${(u * 60).toFixed(1)})`);
          scrollBurst.setAttribute('opacity', String(Math.max(0, 1 - u * 0.6)));
          scrollG.setAttribute('transform', `translate(${sx.toFixed(1)} ${py.toFixed(1)}) rotate(${(-14 + 14 * u).toFixed(1)}) scale(${sc.toFixed(3)})`);
        } else {
          const v = Math.min(1, (elap - SCROLL_POP_MS) / SCROLL_CAST_MS);
          const x = sx + (c0[0] - sx) * v;
          const y = sy + (c0[1] - 14 - sy) * v - 190 * Math.sin(Math.PI * v);
          const rot = ang * v + 360 * v;
          const sc = 1.05 - 0.17 * v;
          scrollBurst.setAttribute('visibility', 'hidden');
          scrollG.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${sc.toFixed(3)})`);
        }
        return;
      }
      if (job.phase === 'conveyor') {
        const w = Math.min(1, Math.max(0, (now - (job.beltStart || now)) / BELT_RIDE_MS));
        const x = c0[0] + (c1[0] - c0[0]) * w;
        const y = c0[1] + (c1[1] - c0[1]) * w - 14;
        scrollG.setAttribute('visibility', 'visible');
        scrollBurst.setAttribute('visibility', 'hidden');
        scrollG.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)}) scale(0.88)`);
        return;
      }
      scrollG.setAttribute('visibility', 'hidden');
      return;
    }
    // Preview colouring-page product: 0..62% paint -> 62..78% scroll pop & cast -> 78..100% animated belt
    const p = job.progress || 0;
    if (p < 62) { scrollG.setAttribute('visibility', 'hidden'); return; }
    scrollG.setAttribute('visibility', 'visible');
    if (p < 70) {
      const u = (p - 62) / 8;
      const pop = easeOutBack(u);
      scrollBurst.setAttribute('visibility', 'visible');
      scrollBurst.setAttribute('transform', `scale(${(0.5 + u * 0.9).toFixed(3)})`);
      scrollG.setAttribute('transform', `translate(${sx.toFixed(1)} ${(sy + 60 * (1 - pop)).toFixed(1)}) scale(${(0.2 + 0.85 * pop).toFixed(3)})`);
    } else if (p < 78) {
      const v = (p - 70) / 8;
      const x = sx + (c0[0] - sx) * v;
      const y = sy + (c0[1] - 14 - sy) * v - 185 * Math.sin(Math.PI * v);
      scrollBurst.setAttribute('visibility', 'hidden');
      scrollG.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(ang * v + 360 * v).toFixed(1)}) scale(${(1.05 - 0.17 * v).toFixed(3)})`);
    } else {
      const w = Math.min(1, (p - 78) / 22);
      const x = c0[0] + (c1[0] - c0[0]) * w;
      const y = c0[1] + (c1[1] - c0[1]) * w - 14;
      scrollBurst.setAttribute('visibility', 'hidden');
      scrollG.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)}) scale(0.88)`);
    }
  };
  svg.append(scrollG, carried);

  // --- one clock ---------------------------------------------------------------------------------------
  let tick = 0;
  let last = performance.now();
  const painting = () => !!job && job.status === 'building' && (
    job.kind === 'colouring'
      ? job.phase === 'sending'
      : (/colouring/.test(job.productId || '') && (job.progress || 0) < 62)
  );
  const workCell = (b) => (b.idx === 0 && painting() ? easel.paintCell : workCells[b.idx]);
  const stepWalker = (b, now, dt, busyAll) => {
    const busy = busyAll && !b.wanderOnly;
    if (busy) {
      const dest = workCell(b);
      // the job changed where he works (a colouring page came in, or the easel moved): go there instead
      if ((b.state === 'work' || b.goal === 'work') && b.destKey !== key(dest)) { b.state = 'idle'; b.goal = null; b.path = []; }
      if (b.state !== 'work' && b.goal !== 'work') { if (goTo(b, dest, 'work')) b.destKey = key(dest); else b.until = now + 400; }
    }
    if (!busy && (b.state === 'work' || b.goal === 'work')) { if (b.state === 'work') b.state = 'idle'; b.goal = b.goal === 'work' ? 'idle' : b.goal; b.until = now + 600; }
    if (b.state === 'walk') {
      const next = b.path[0];
      const [tx, ty] = cellToPx(...next);
      const [hx, hy] = cellToPx(...b.cell);
      const leaving = Math.hypot(hx - b.pos[0], hy - b.pos[1]) < 0.5;
      if (leaving && (fixedHeld.has(key(next)) || walkers.some((o) => o !== b && (around(o.cell).includes(key(next)) || (o.path[0] && around(o.path[0]).includes(key(next))))))) {
        // the other robot is standing in the way: wait a moment, then find another way round
        setSprite(b, `idle-${b.yaw}`);
        if (++b.wait > 20) { const goal = b.goal; b.state = 'idle'; b.path = []; b.goal = null; b.until = goal === 'work' ? now : now + 300; }
        return;
      }
      b.yaw = YAW[`${next[0] - b.cell[0]},${next[1] - b.cell[1]}`] ?? b.yaw;
      setSprite(b, `walk-${b.yaw}`);
      const d = Math.hypot(tx - b.pos[0], ty - b.pos[1]);
      const s = (b.ch.speed || SPEED) * dt;
      if (d <= s) {
        b.pos = [tx, ty];
        b.cell = next;
        b.path.shift();
        if (!b.path.length) { b.state = b.goal === 'work' ? 'work' : 'idle'; b.goal = null; b.until = now + 2000 + Math.random() * 4000; }
      } else {
        b.pos = [b.pos[0] + ((tx - b.pos[0]) / d) * s, b.pos[1] + ((ty - b.pos[1]) / d) * s];
      }
      place(b);
      return;
    }
    if (b.state === 'work') {
      if (b.destKey === key(easel.paintCell) && painting()) { b.yaw = easel.paintYaw; setSprite(b, `paint-${b.yaw}`); return; }
      b.yaw = 180; setSprite(b, 'idle-180'); return;
    }
    setSprite(b, `idle-${b.yaw}`);
    if (now > b.until && !busy) {
      // wander somewhere a few metres off
      for (let i = 0; i < 8 && b.state === 'idle'; i++) {
        const c = cells[Math.floor(Math.random() * cells.length)];
        const dd = Math.abs(c[0] - b.cell[0]) + Math.abs(c[1] - b.cell[1]);
        if (dd >= 4 && dd <= 18) goTo(b, c, 'idle');
      }
      if (b.state === 'idle') b.until = now + 800;
    }
  };
  let inView = true;
  const viewObs = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        inView = entries.some((e) => e.isIntersecting);
      }, { rootMargin: '120px' })
    : null;
  viewObs?.observe(wrap);

  const timer = setInterval(() => {
    if (document.hidden || (!inView && (!job || job.status !== 'building'))) { last = performance.now(); return; }
    const now = performance.now();
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    tick++;
    if (job && job.kind !== 'order' && job.status === 'building') {
      if (job.kind === 'colouring') {
        if (job.phase === 'sending') {
          job.progress = Math.min(75, ((now - job.started) / job.ms) * 75);
        } else if (job.phase === 'cast') {
          const castDur = SCROLL_POP_MS + SCROLL_CAST_MS;
          const elap = now - (job.castStart || now);
          job.progress = 75 + 10 * Math.min(1, elap / castDur);
          if (elap >= castDur) {
            job.phase = 'conveyor';
            job.beltStart = now;
            belt.classList.add('is-moving');
            showJob();
          }
        } else if (job.phase === 'conveyor') {
          const elap = now - (job.beltStart || now);
          job.progress = 85 + 15 * Math.min(1, elap / BELT_RIDE_MS);
        }
        drawColouring(now);
      } else job.progress = Math.min(100, ((now - job.started) / job.ms) * 100);
      if (job.progress >= 100) {
        job.status = 'ready';
        job.phase = 'ready';
        logPush(`✓ ${job.name} ready`, '#34d399');
        if (job.kind === 'colouring') {
          dlRow.hidden = false;
          freeEl.classList.add('is-ready');
          pipeStep('choose', 'done');
          pipeStep('customise', 'done');
          pipeStep('download', 'done');
          say('✓ Ready — download your ZIP (5-colour copy + colouring page)');
        }
      }
      if (tick % 4 === 0 || job.status === 'ready') showJob();
    }
    updateScroll(now);
    const busy = !!job && job.status === 'building';
    for (const b of walkers) {
      if (reduce) setSprite(b, busy && !b.wanderOnly ? 'idle-180' : `idle-${b.yaw}`);
      else stepWalker(b, now, dt, busy);
    }
    if (tick % 4 === 0 && !reduce) stepArm(); // 5 fps for 22-frame low-mem strip (same real-time duration)
    if (!reduce) { // each character's frames at its own pace (the robot's 15-frame walk at 20 fps: a 0.75 s stride)
      for (const b of walkers) {
        if (tick % b.ch.every) continue;
        b.phase = (b.phase + 1) % framesOf(b);
        const fr = (b.sheet || b.ch).frame;
        b.view.setAttribute('viewBox', `${b.phase * fr} 0 ${fr} ${fr}`);
      }
    }
    // back to front by where their feet are
    // the easel's canvas: the order's picture painted in as the job goes, a wet dab of paint at the brush edge
    const pOn = painting() && !!(job.easelImage || job.image) && !reduce;
    const easelVisible = pOn || (job && isPageJob(job) && (job.phase === 'cast' || job.phase === 'conveyor' || job.status === 'ready'));
    canvasG.setAttribute('visibility', easelVisible ? 'visible' : 'hidden');
    if (pOn) {
      const targetImg = job.easelImage || job.image;
      const d = Math.min(1, (job.progress || 0) / (job.kind === 'colouring' ? 75 : 62));
      if (canvasImg.getAttribute('href') !== targetImg) canvasImg.setAttribute('href', targetImg);
      canvasClipRect.setAttribute('width', CANVAS_W * d);
      canvasDab.setAttribute('visibility', 'visible');
      canvasDab.setAttribute('cx', CANVAS_W * d);
      canvasDab.setAttribute('cy', CANVAS_H * (0.5 + 0.4 * Math.sin(now / 160)));
      canvasDab.setAttribute('fill', ['#ef4444', '#3b82f6', '#facc15', '#22c55e', '#a855f7'][Math.floor(now / 400) % 5]);
    } else if (easelVisible) {
      const targetImg = job.easelImage || job.image;
      if (targetImg && canvasImg.getAttribute('href') !== targetImg) canvasImg.setAttribute('href', targetImg);
      canvasClipRect.setAttribute('width', CANVAS_W);
      canvasDab.setAttribute('visibility', 'hidden');
    }
    const order = [...walkers, arm, easel].sort((a, c) => a.pos[1] - c.pos[1]);
    if (order.some((b, i) => botLayer.children[i] !== b.g)) botLayer.append(...order.map((b) => b.g));
    if (!reduce) {
      const w = signTxt.getComputedTextLength?.() || 200;
      signX -= 40 * dt;
      if (signX < -w) signX = mon.sign.W;
      signTxt.setAttribute('x', signX);
    } else signTxt.setAttribute('x', 2);
  }, TICK);
  drawOrder();

  // --- sandbox (M): drag the easel round the floor, R turns it; saved in this browser ------------------------------
  const sandbox = document.createElement('div');
  sandbox.className = 'sws-lair__sandbox';
  sandbox.hidden = true;
  sandbox.innerHTML = `<b>🧪 Sandbox</b><span>Drag the Gilded Gallery to place it · <kbd>R</kbd> turn · <kbd>M</kbd> close</span>
    <button type="button" data-sb="turn">⟳ Turn</button><button type="button" data-sb="reset">Reset</button><button type="button" data-sb="done">Done</button>
    <code data-sb-pos></code>`;
  wrap.append(sandbox);
  const sbPos = sandbox.querySelector('[data-sb-pos]');
  const saveGal = () => {
    try { localStorage.setItem(GALLERY_KEY, JSON.stringify(gal)); } catch { /* private mode */ }
    sbPos.textContent = `x ${Math.round(gal.x)} · y ${Math.round(gal.y)} · facing ${gal.yaw}°`;
  };
  const setSandbox = (on) => {
    sandbox.hidden = !on;
    wrap.classList.toggle('is-sandbox', on);
    if (on) { saveGal(); logPush('🧪 Sandbox open: drag the easel', '#a855f7'); }
  };
  const turnGal = () => { gal.yaw = (gal.yaw + 90) % 360; drawEasel(); saveGal(); };
  sandbox.addEventListener('click', (e) => {
    const a = e.target.closest('[data-sb]')?.dataset.sb;
    if (a === 'turn') turnGal();
    if (a === 'reset') { gal = { ...GALLERY.home }; drawEasel(); saveGal(); }
    if (a === 'done') setSandbox(false);
  });
  const toRoom = (e) => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  };
  let dragging = false;
  easelG.addEventListener('pointerdown', (e) => {
    if (sandbox.hidden) return;
    dragging = true;
    easelG.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  easelG.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const { x, y } = toRoom(e);
    const c = nearestCell(x, y); // only onto the open floor
    [gal.x, gal.y] = cellToPx(...c);
    drawEasel();
    sbPos.textContent = `x ${Math.round(gal.x)} · y ${Math.round(gal.y)} · facing ${gal.yaw}°`;
  });
  const endDrag = () => { if (dragging) { dragging = false; saveGal(); } };
  easelG.addEventListener('pointerup', endDrag);
  easelG.addEventListener('pointercancel', endDrag);
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const r = wrap.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return; // only while the lair is on screen
    const k = e.key.toLowerCase();
    if (k === 'm') { setSandbox(sandbox.hidden); e.preventDefault(); }
    else if (k === 'r' && !sandbox.hidden) { turnGal(); e.preventDefault(); }
    else if (k === 'escape' && !sandbox.hidden) setSandbox(false);
  };
  window.addEventListener('keydown', onKey);

  return () => {
    viewObs?.disconnect();
    window.removeEventListener('keydown', onKey);
    clearInterval(timer);
    clearInterval(usageTimer);
    offPulse();
    window.removeEventListener('ab:lair-order', onOrderStatus);
    if (srcUrl) URL.revokeObjectURL(srcUrl);
    if (easelUrl) URL.revokeObjectURL(easelUrl);
    if (pageUrl) URL.revokeObjectURL(pageUrl);
    for (const k of Object.keys(dlFiles)) { URL.revokeObjectURL(dlFiles[k]); delete dlFiles[k]; }
    wrap.remove();
  };
}
