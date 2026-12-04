/**
 * Robot Lair (4 Dec 2026, user: "change the Robot lair to this isometric map ... change the coming soon to this map"):
 * the steampunk workshop room picture (public/vault/lair/robot-lair.webp, scripts/vault-models/robot-lair-room.mjs) in
 * the Shop's workshop frame, with BenchBot at work in it - one at the desk, one at the workbench - from the sprite strips
 * scripts/vault-models/benchbot-work-sprites.mjs renders (--yaw 180: facing into the room). They take turns typing and
 * idling. Clicking a BenchBot (or the caption's link) goes to the Studio paid orders.
 */
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, kids = []) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  for (const k of kids) e.append(k);
  return e;
};

const ROOM = { src: '/vault/lair/robot-lair.webp', w: 1933, h: 1103 };
const BOT = { dir: '/vault/lair/benchbot', frame: 320, frames: 12, fps: 10, foot: [0.5, 0.7938], spanPx: 340 }; // spanPx: a frame's side in room px
// where each BenchBot stands (room px, his feet) and what he's on
const BOTS = [
  { at: [1010, 560], job: 'Building a Studio order at the terminal' },
  { at: [1290, 690], job: 'Assembling parts at the workbench' },
];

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
    return { view, img: view.firstChild, phase: i * 5, working: i !== 0, until: 0 }; // flips on the first tick: the desk bot starts working
  });
  wrap.append(svg);
  wrap.insertAdjacentHTML('beforeend', `
    <div class="sws-lair__cap">
      <p class="sws-lair__eyebrow">🤖 Robot Lair</p>
      <p class="sws-lair__line">BenchBot builds every Studio order in here.</p>
      <button type="button" class="sws-lair__cta">Order from the Studio →</button>
    </div>`);
  wrap.querySelector('.sws-lair__cta').addEventListener('click', onOrder);
  host.append(wrap);

  // one clock for both: frames at 10 fps; each takes turns working (8-16 s) and idling (3-7 s)
  let frame = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = setInterval(() => {
    if (document.hidden) return;
    frame++;
    const now = performance.now();
    for (const b of bots) {
      if (now > b.until) {
        b.working = !b.working;
        b.until = now + (b.working ? 8000 + Math.random() * 8000 : 3000 + Math.random() * 4000);
        b.img.setAttribute('href', `${BOT.dir}/${b.working ? 'work' : 'idle'}.webp`);
      }
      if (!reduce) b.view.setAttribute('viewBox', `${((frame + b.phase) % BOT.frames) * BOT.frame} 0 ${BOT.frame} ${BOT.frame}`);
    }
  }, 1000 / BOT.fps);

  return () => { clearInterval(timer); wrap.remove(); };
}
