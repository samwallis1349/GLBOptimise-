/**
 * Robot Lair (4 Dec 2026): the steampunk workshop room picture on the Shop page (public/vault/lair/robot-lair.webp,
 * scripts/vault-models/robot-lair-room.mjs) with the AssetBench Robot living in it.
 *
 * user: "put collision on the robot lair, convert our new robot to isometric sprites, have them walking around the lair,
 * sit one at the computer, animate computer with activity from website, and order visualise. put on the scrolling sign
 * the new order chosen. we'll offer a colouring page for free, add a stylish button for that. when pressed animate the
 * mail in screen on left with new mail, animate the screen and the conveyor storage will write 'colouring page'".
 *
 *  - Robots: sprite strips of our robot (scripts/vault-models/benchbot-lair-sprites.mjs): one sits at the desk typing,
 *    two walk the floor. Walking is on the room's isometric grid (lairGeometry.js): the floor outline is the collision,
 *    paths are A* over its cells, and a walker never steps into the cell the other one is standing in.
 *  - Monitors: left - a live log of what happens on the site (SitePulseBus: tool opens, runs, downloads, ...); centre -
 *    site-wide runs per tool from /api/usage, polled, with a flash when the total goes up (or, during a colouring page,
 *    the page drawing itself in); right - the order on the bench: its picture, status and progress.
 *  - Sign: the workbench plate scrolls the order chosen in the selector / being built.
 *  - Mail screen (the armchair machine, left): an envelope flies in for every new order.
 *  - Conveyor: a parcel rolls along the belt while an order is built, its name written onto it as it goes.
 *  - Jobs: a real Studio order the order card is tracking (ShopGadget.js fires 'ab:lair-order' on each status poll); a
 *    free preview build from the selector (bottom left); a free colouring page (the button, bottom right), picked from
 *    the ColouringStudio gallery (/api/colouring/pages). The walkers go to the conveyor and work; once built the product
 *    spins over the bench as a ready object - click: download (real order / colouring page) or order it (preview).
 */
import { SHOP_PRODUCTS } from '../../../shared/config/shopProducts.js';
import { TOOLS } from '../../../shared/config/tools.js';
import { fetchUsageCounts, cachedUsageRuns } from '../../../services/UsageService.js';
import { onSitePulse, getRecentPulses } from '../../../services/SitePulseBus.js';
import { ROOM, SCREENS, CONVEYOR, SEAT, WORK_SPOTS, BENCH, cellToPx, pxToCell, walkableCells } from './lairGeometry.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) e.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
};
const BOT = { dir: '/vault/lair/benchbot', frame: 320, frames: 12, foot: [0.5, 0.7938], span: 340 };
const TICK = 50; // ms
const SPEED = 105; // room px per second along the floor
const PREVIEW_MS = 12000;
const COLOURING_MS = 11000;
const COLOURING_FALLBACK = { image: '/thumbnails/line-studio.webp', href: '/colouring-studio' };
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

  // left monitor: the site's live log
  const logG = el('g', { class: 'sws-lair__log' });
  mon.left.body.append(el('text', { class: 'sws-lair__scr-head', x: 3, y: 8 }, ['● SITE LOG']), logG);
  const logLines = [];
  const logPush = (text, color = '#9fe8ff') => {
    logLines.push({ text: String(text).slice(0, 24), color });
    while (logLines.length > 6) logLines.shift();
    logG.replaceChildren(...logLines.map((l, i) => el('text', { class: `sws-lair__log-line${i === logLines.length - 1 ? ' is-new' : ''}`, x: 3, y: 16.5 + i * 7.2, fill: l.color }, [l.text])));
  };
  for (const p of getRecentPulses().slice(-6)) logPush(p.label, p.color);
  if (!logLines.length) logPush('Lair online', '#34d399');
  const offPulse = onSitePulse((p) => { if (p?.label) logPush(p.label, p.color); });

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
    if (gain > 0) logPush(`+${gain} run${gain === 1 ? '' : 's'} on the site`, '#ff4d4d');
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

  // --- robots -----------------------------------------------------------------------------------------
  const botLayer = el('g');
  svg.append(botLayer);
  const place = (b) => {
    b.view.setAttribute('x', b.pos[0] - BOT.span * BOT.foot[0]);
    b.view.setAttribute('y', b.pos[1] - BOT.span * BOT.foot[1]);
    b.glow.setAttribute('cx', b.pos[0]);
    b.glow.setAttribute('cy', b.pos[1] - 4);
  };
  const mkBot = (at, sprite, title) => {
    const view = el('svg', { width: BOT.span, height: BOT.span, viewBox: `0 0 ${BOT.frame} ${BOT.frame}`, overflow: 'hidden' },
      [el('image', { href: `${BOT.dir}/${sprite}.webp`, x: 0, y: 0, width: BOT.frame * BOT.frames, height: BOT.frame })]);
    const glow = el('ellipse', { class: 'sws-lair__glow', rx: 55, ry: 18 });
    const g = el('g', { class: 'sws-lair__bot', tabindex: 0, role: 'button' }, [glow, view, el('title', {}, [title])]);
    g.addEventListener('click', onOrder);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onOrder(); });
    botLayer.append(g);
    const b = { g, view, img: view.firstChild, glow, sprite, pos: [...at], phase: Math.floor(Math.random() * BOT.frames) };
    place(b);
    return b;
  };
  const setSprite = (b, s) => { if (b.sprite !== s) { b.sprite = s; b.img.setAttribute('href', `${BOT.dir}/${s}.webp`); } };

  const sitter = mkBot(SEAT, 'sit', 'The AssetBench Robot at the computer, watching the site. Click to order from the Studio.');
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
  const workCells = WORK_SPOTS.map(([x, y]) => nearestCell(x, y));
  const walkers = [cells[Math.floor(cells.length * 0.3)], cells[Math.floor(cells.length * 0.72)]].map((c, i) => Object.assign(
    mkBot(cellToPx(...c), 'idle-90', 'The AssetBench Robot. Click to order from the Studio.'),
    { idx: i, cell: c, path: [], yaw: 90, state: 'idle', until: performance.now() + 800 + i * 1800, wait: 0, goal: null },
  ));
  // robot-to-robot collision: the cells round the other walker (where he stands, its four neighbours, the one he's
  // stepping into) are off limits, so they keep a body's width apart
  const NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const around = (c) => NEAR.map(([du, dv]) => key([c[0] + du, c[1] + dv]));
  const held = (me) => {
    const s = new Set();
    for (const o of walkers) if (o !== me) { for (const k of around(o.cell)) s.add(k); if (o.path[0]) s.add(key(o.path[0])); }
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
    <div class="sws-lair__cap">
      <p class="sws-lair__eyebrow">🤖 Robot Lair</p>
      <p class="sws-lair__line">The AssetBench Robot builds every Studio order in here.</p>
      <button type="button" class="sws-lair__cta">Order from the Studio →</button>
    </div>
    <div class="sws-lair__pick" role="group" aria-label="Pick a product for the robots to build">
      <button type="button" class="sws-lair__arrow" data-pick="-1" aria-label="Previous product">‹</button>
      <div class="sws-lair__strip">
        <img class="sws-lair__ghost" data-ghost="-1" alt="" aria-hidden="true">
        <button type="button" class="sws-lair__tile" title="Watch the robots build it - free preview">
          <img class="sws-lair__tile-img" alt="">
          <span class="sws-lair__tile-name"></span>
          <span class="sws-lair__tile-go">▶ Build</span>
        </button>
        <img class="sws-lair__ghost" data-ghost="1" alt="" aria-hidden="true">
      </div>
      <button type="button" class="sws-lair__arrow" data-pick="1" aria-label="Next product">›</button>
    </div>
    <button type="button" class="sws-lair__free" data-free-colouring>
      <span class="sws-lair__free-ico" aria-hidden="true">🎨</span>
      <span class="sws-lair__free-txt"><b>Free colouring page</b><small>The robots make you one to download</small></span>
      <span class="sws-lair__free-tag">FREE</span>
    </button>`);
  wrap.querySelector('.sws-lair__cta').addEventListener('click', onOrder);
  host.append(wrap);

  // --- jobs -------------------------------------------------------------------------------------------
  // job: { kind: 'order' | 'preview' | 'colouring', name, image, productId, started, ms, progress, status, href, download }
  const product = (id) => SHOP_PRODUCTS.find((p) => p.id === id);

  // the colouring page drawing itself in on the centre monitor, a pen line sweeping across
  const { W: CW, H: CH } = mon.centre;
  const colourImg = el('image', { x: 0, y: 0, width: CW, height: CH, preserveAspectRatio: 'xMidYMid meet' });
  const drawClipId = uid('lair-draw');
  const drawClip = el('rect', { x: 0, y: 0, width: 0, height: CH });
  const pen = el('rect', { class: 'sws-lair__pen', x: 0, y: 0, width: 2, height: CH });
  drawG.append(el('rect', { width: CW, height: CH, fill: '#fff' }), el('clipPath', { id: drawClipId }, [drawClip]), el('g', { 'clip-path': `url(#${drawClipId})` }, [colourImg]), pen);
  const drawColouring = () => {
    const on = job?.kind === 'colouring';
    drawG.setAttribute('visibility', on ? 'visible' : 'hidden');
    statsG.setAttribute('visibility', on ? 'hidden' : 'visible');
    if (!on) return;
    const w = (CW * Math.min(100, job.progress)) / 100;
    drawClip.setAttribute('width', w);
    pen.setAttribute('x', w - 1);
    pen.setAttribute('visibility', job.status === 'ready' ? 'hidden' : 'visible');
  };

  const showJob = () => {
    const building = job && job.status !== 'ready';
    jobG.setAttribute('visibility', building ? 'visible' : 'hidden');
    readyG.setAttribute('visibility', job?.status === 'ready' ? 'visible' : 'hidden');
    drawOrder();
    drawColouring();
    if (!job) return;
    const label = job.name.toUpperCase();
    parcel.setAttribute('visibility', 'visible');
    if (building) {
      const pct = Math.round(job.progress);
      jobG.querySelector('text').textContent = `🔧 ${job.kind === 'colouring' ? 'Drawing' : 'Building'} ${job.name} · ${pct}%`;
      jobG.querySelector('.sws-lair__job-bar').setAttribute('width', (340 * pct) / 100);
      const t = Math.min(1, job.progress / 100);
      parcel.setAttribute('transform', `translate(${c0[0] + (c1[0] - c0[0]) * t} ${c0[1] + (c1[1] - c0[1]) * t - 8})`);
      parcelTxt.textContent = label.slice(0, Math.max(1, Math.ceil(label.length * Math.min(1, t * 2.2)))); // written as it rolls
      belt.classList.add('is-moving');
    } else {
      parcel.setAttribute('transform', `translate(${c1[0]} ${c1[1] - 8})`);
      parcelTxt.textContent = label;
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

  // the free colouring page: one from the ColouringStudio gallery, made "to order" by the robots
  const freeBtn = wrap.querySelector('[data-free-colouring]');
  const startColouring = async () => {
    if (job && job.status !== 'ready') return;
    freeBtn.disabled = true;
    let page = null;
    try {
      const r = await fetch('/api/colouring/pages');
      const d = r.ok && /json/.test(r.headers.get('content-type') || '') ? await r.json() : null;
      const pages = Array.isArray(d?.pages) ? d.pages.filter((p) => p?.src) : [];
      if (pages.length) page = pages[Math.floor(Math.random() * pages.length)];
    } catch { /* offline, or vite dev (no Worker): the fallback below */ }
    const image = page?.src || COLOURING_FALLBACK.image;
    colourImg.setAttribute('href', image);
    begin({
      kind: 'colouring', name: 'Colouring page', image, ms: COLOURING_MS,
      href: page ? page.src : COLOURING_FALLBACK.href,
      download: page ? `${page.id}.png` : '',
    });
    freeBtn.disabled = false;
  };
  freeBtn.addEventListener('click', startColouring);

  // the selector: a square of the chosen product, the ones either side faint, arrows to step through them
  let pick = 0;
  const N = SHOP_PRODUCTS.length;
  const at = (k) => SHOP_PRODUCTS[(((pick + k) % N) + N) % N];
  const showPick = (announce) => {
    const p = at(0);
    wrap.querySelector('.sws-lair__tile-img').src = p.image;
    wrap.querySelector('.sws-lair__tile-name').textContent = p.shortName || p.name;
    wrap.querySelector('.sws-lair__tile').setAttribute('aria-label', `Build ${p.shortName || p.name} (free preview)`);
    for (const g of wrap.querySelectorAll('[data-ghost]')) g.src = at(Number(g.dataset.ghost)).image;
    if (announce && !(job && job.status !== 'ready')) setSign(`CHOSEN · ${(p.shortName || p.name).toUpperCase()}`);
  };
  const step = (d) => { pick = (pick + d + N) % N; showPick(true); };
  wrap.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.pick))));
  wrap.querySelectorAll('[data-ghost]').forEach((g) => g.addEventListener('click', () => step(Number(g.dataset.ghost))));
  wrap.querySelector('.sws-lair__pick').addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  wrap.querySelector('.sws-lair__tile').addEventListener('click', () => startPreview(at(0).id));
  showPick(false);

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

  // --- one clock ---------------------------------------------------------------------------------------
  let tick = 0;
  let last = performance.now();
  const stepWalker = (b, now, dt, busy) => {
    if (busy && b.state !== 'work' && b.goal !== 'work' && !goTo(b, workCells[b.idx], 'work')) b.until = now + 400;
    if (!busy && (b.state === 'work' || b.goal === 'work')) { if (b.state === 'work') b.state = 'idle'; b.goal = b.goal === 'work' ? 'idle' : b.goal; b.until = now + 600; }
    if (b.state === 'walk') {
      const next = b.path[0];
      const [tx, ty] = cellToPx(...next);
      const [hx, hy] = cellToPx(...b.cell);
      const leaving = Math.hypot(hx - b.pos[0], hy - b.pos[1]) < 0.5;
      if (leaving && walkers.some((o) => o !== b && (around(o.cell).includes(key(next)) || (o.path[0] && key(o.path[0]) === key(next))))) {
        // the other robot is standing in the way: wait a moment, then find another way round
        setSprite(b, `idle-${b.yaw}`);
        if (++b.wait > 20) { const goal = b.goal; b.state = 'idle'; b.path = []; b.goal = null; b.until = goal === 'work' ? now : now + 300; }
        return;
      }
      b.yaw = YAW[`${next[0] - b.cell[0]},${next[1] - b.cell[1]}`] ?? b.yaw;
      setSprite(b, `walk-${b.yaw}`);
      const d = Math.hypot(tx - b.pos[0], ty - b.pos[1]);
      const s = SPEED * dt;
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
    if (b.state === 'work') { setSprite(b, 'work'); return; }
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
  const timer = setInterval(() => {
    if (document.hidden) { last = performance.now(); return; }
    const now = performance.now();
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    tick++;
    if (job && job.kind !== 'order' && job.status === 'building') {
      job.progress = Math.min(100, ((now - job.started) / job.ms) * 100);
      if (job.progress >= 100) { job.status = 'ready'; logPush(`✓ ${job.name} ready`, '#34d399'); }
      if (tick % 4 === 0 || job.status === 'ready') showJob();
    }
    const busy = !!job && job.status === 'building';
    for (const b of walkers) {
      if (reduce) setSprite(b, busy ? 'work' : `idle-${b.yaw}`);
      else stepWalker(b, now, dt, busy);
    }
    if (tick % 2 === 0 && !reduce) { // sprites at 10 fps
      for (const b of [sitter, ...walkers]) {
        b.phase = (b.phase + 1) % BOT.frames;
        b.view.setAttribute('viewBox', `${b.phase * BOT.frame} 0 ${BOT.frame} ${BOT.frame}`);
      }
    }
    // back to front by where their feet are
    const order = [sitter, ...walkers].sort((a, c) => a.pos[1] - c.pos[1]);
    if (order.some((b, i) => botLayer.children[i] !== b.g)) botLayer.append(...order.map((b) => b.g));
    if (!reduce) {
      const w = signTxt.getComputedTextLength?.() || 200;
      signX -= 40 * dt;
      if (signX < -w) signX = mon.sign.W;
      signTxt.setAttribute('x', signX);
    } else signTxt.setAttribute('x', 2);
  }, TICK);
  drawOrder();

  return () => {
    clearInterval(timer);
    clearInterval(usageTimer);
    offPulse();
    window.removeEventListener('ab:lair-order', onOrderStatus);
    wrap.remove();
  };
}
