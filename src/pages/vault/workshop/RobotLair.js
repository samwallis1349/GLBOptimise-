/**
 * Robot Lair (4 Dec 2026, user: "change the Robot lair to this isometric map ... change the coming soon to this map"):
 * the steampunk workshop room picture (public/vault/lair/robot-lair.webp, scripts/vault-models/robot-lair-room.mjs) on
 * the Shop page, with BenchBot at work in it - one at the desk, one at the workbench - from the sprite strips
 * scripts/vault-models/benchbot-work-sprites.mjs renders (--yaw 180: facing into the room).
 *
 * Jobs (user: "selling a product requires activity from the lair ... they must work and deliver the product even if
 * free, spins around as a ready object; a small selector at the bottom left"):
 *  - a real Studio order the order card is tracking (ShopGadget.js fires 'ab:lair-order' on every status poll) puts both
 *    BenchBots to work with the order's progress over the workbench; once it's delivered the product spins on the
 *    workbench as a ready object, and clicking it downloads the package;
 *  - the square selector at the bottom left builds any product for free as a preview: the bots work it through, then
 *    the product spins there ready; clicking it opens that product in the Studio order card.
 * With no job the bots take turns typing and idling. Clicking a BenchBot (or the caption's link) goes to the Studio.
 */
import { SHOP_PRODUCTS } from '../../../shared/config/shopProducts.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) e.append(k);
  return e;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ROOM = { src: '/vault/lair/robot-lair.webp', w: 1933, h: 1103 };
const BOT = { dir: '/vault/lair/benchbot', frame: 320, frames: 12, fps: 10, foot: [0.5, 0.7938], spanPx: 340 }; // spanPx: a frame's side in room px
// where each BenchBot stands (room px, his feet) and what he's on
const BOTS = [
  { at: [1010, 560], job: 'Building a Studio order at the terminal' },
  { at: [1290, 690], job: 'Assembling parts at the workbench' },
];
const BENCH = [1560, 250]; // where a finished product floats, over the workbench (room px)
const PREVIEW_MS = 12000; // a free preview build, start to ready

export function mountRobotLair(host, { onOrder = () => {} } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sws-lair';
  const svg = el('svg', { class: 'sws-lair__svg', viewBox: `0 0 ${ROOM.w} ${ROOM.h}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'Robot Lair: BenchBot at work in the AssetBench workshop' });
  svg.append(el('image', { href: ROOM.src, x: 0, y: 0, width: ROOM.w, height: ROOM.h }));
  const bots = BOTS.map((b, i) => {
    const S = BOT.spanPx;
    const view = el('svg', { x: b.at[0] - S * BOT.foot[0], y: b.at[1] - S * BOT.foot[1], width: S, height: S, viewBox: `0 0 ${BOT.frame} ${BOT.frame}`, overflow: 'hidden' },
      [el('image', { href: `${BOT.dir}/work.webp`, x: 0, y: 0, width: BOT.frame * BOT.frames, height: BOT.frame })]);
    const g = el('g', { class: 'sws-lair__bot', tabindex: 0, role: 'button' }, [
      el('ellipse', { class: 'sws-lair__glow', cx: b.at[0], cy: b.at[1] - 4, rx: 60, ry: 20 }),
      view,
      el('title', {}, [document.createTextNode(`BenchBot - ${b.job}. Click to order from the Studio.`)]),
    ]);
    g.addEventListener('click', onOrder);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter') onOrder(); });
    svg.append(g);
    return { view, img: view.firstChild, phase: i * 5, working: i !== 0, until: 0, shown: 'work' }; // flips on the first tick: the desk bot starts working
  });

  // the job readout over the workbench and the ready product
  const [bx, by] = BENCH;
  const jobG = el('g', { class: 'sws-lair__job', visibility: 'hidden' }, [
    el('rect', { class: 'sws-lair__job-bg', x: bx - 190, y: by - 40, width: 380, height: 64 }),
    el('text', { class: 'sws-lair__job-txt', x: bx, y: by - 10, 'text-anchor': 'middle' }),
    el('rect', { class: 'sws-lair__job-track', x: bx - 170, y: by + 4, width: 340, height: 9 }),
    el('rect', { class: 'sws-lair__job-bar', x: bx - 170, y: by + 4, width: 0, height: 9 }),
  ]);
  const R = 92; // half the ready object's side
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
      <p class="sws-lair__line">BenchBot builds every Studio order in here.</p>
      <button type="button" class="sws-lair__cta">Order from the Studio →</button>
    </div>
    <form class="sws-lair__pick" aria-label="Build a product in the Robot Lair">
      <select class="sws-lair__sel" aria-label="Product to build">
        ${SHOP_PRODUCTS.map((p) => `<option value="${esc(p.id)}">${esc(p.shortName || p.name)}</option>`).join('')}
      </select>
      <button type="submit" class="sws-lair__go" title="Watch BenchBot build it - free preview">▶ Build</button>
    </form>`);
  wrap.querySelector('.sws-lair__cta').addEventListener('click', onOrder);
  host.append(wrap);

  // --- jobs -------------------------------------------------------------------------------------------
  // job: { product, real, orderId, started, progress, status: 'building' | 'ready', downloadUrl }
  let job = null;
  const product = (id) => SHOP_PRODUCTS.find((p) => p.id === id);
  const showJob = () => {
    const building = job && job.status !== 'ready';
    jobG.setAttribute('visibility', building ? 'visible' : 'hidden');
    readyG.setAttribute('visibility', job?.status === 'ready' ? 'visible' : 'hidden');
    if (!job) return;
    const name = job.product.shortName || job.product.name;
    if (building) {
      const pct = Math.round(job.progress);
      jobG.querySelector('text').textContent = `🔧 Building ${name} · ${pct}%`;
      jobG.querySelector('.sws-lair__job-bar').setAttribute('width', (340 * pct) / 100);
    } else {
      readyG.querySelector('image').setAttribute('href', job.product.image);
      readyG.querySelector('text').textContent = `✓ ${name} ready · click to ${job.real ? 'download' : 'order'}`;
      readyG.querySelector('title').textContent = job.real ? `Your ${name} is delivered - click to download it.` : `${name}, built by BenchBot. Click to order the real thing from the Studio.`;
    }
  };
  const startPreview = (id) => {
    const p = product(id);
    if (!p || (job?.real && job.status !== 'ready')) return; // a real order in production keeps the bench
    job = { product: p, real: false, started: performance.now(), progress: 0, status: 'building' };
    showJob();
  };
  wrap.querySelector('.sws-lair__pick').addEventListener('submit', (e) => { e.preventDefault(); startPreview(wrap.querySelector('.sws-lair__sel').value); });
  const openReady = () => {
    if (!job || job.status !== 'ready') return;
    if (job.real && job.downloadUrl) { location.href = job.downloadUrl; return; }
    window.dispatchEvent(new CustomEvent('ab:studio-order', { detail: { productId: job.product.id } }));
  };
  readyG.addEventListener('click', openReady);
  readyG.addEventListener('keydown', (e) => { if (e.key === 'Enter') openReady(); });

  const STATUS_PCT = { queued_for_habitat: 8, in_production: 45, quality_check: 88 };
  const onOrderStatus = (e) => {
    const d = e.detail || {};
    const p = product(d.productId);
    if (!p || d.status === 'failed' || d.status === 'awaiting_payment') return; // nothing to build until it's paid
    const ready = d.status === 'delivered';
    job = {
      product: p, real: true, orderId: d.orderId, started: performance.now(), downloadUrl: d.downloadUrl,
      status: ready ? 'ready' : 'building', progress: ready ? 100 : Math.max(Number(d.progress) || 0, STATUS_PCT[d.status] ?? 10),
    };
    showJob();
  };
  window.addEventListener('ab:lair-order', onOrderStatus);

  // one clock for both bots: frames at 10 fps; on a job they both type, otherwise each takes turns working (8-16 s)
  // and idling (3-7 s)
  let frame = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = setInterval(() => {
    if (document.hidden) return;
    frame++;
    const now = performance.now();
    if (job && !job.real && job.status === 'building') {
      job.progress = Math.min(100, ((now - job.started) / PREVIEW_MS) * 100);
      if (job.progress >= 100) job.status = 'ready';
      if (frame % 3 === 0 || job.status === 'ready') showJob();
    }
    const busy = job && job.status === 'building';
    for (const b of bots) {
      if (now > b.until) {
        b.working = !b.working;
        b.until = now + (b.working ? 8000 + Math.random() * 8000 : 3000 + Math.random() * 4000);
      }
      const want = busy || b.working ? 'work' : 'idle';
      if (want !== b.shown) { b.shown = want; b.img.setAttribute('href', `${BOT.dir}/${want}.webp`); }
      if (!reduce) b.view.setAttribute('viewBox', `${((frame + b.phase) % BOT.frames) * BOT.frame} 0 ${BOT.frame} ${BOT.frame}`);
    }
  }, 1000 / BOT.fps);

  return () => { clearInterval(timer); window.removeEventListener('ab:lair-order', onOrderStatus); wrap.remove(); };
}
