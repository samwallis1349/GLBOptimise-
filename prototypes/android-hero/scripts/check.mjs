/** Behaviour checks for the hero prototype. Needs the dev server on 5190. */
import { chromium } from 'playwright';
const URL = 'http://localhost:5190/prototypes/android-hero/index.html';
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const say = (ok, name, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) process.exitCode = 1; };
const open = async (options = {}, before = async () => {}) => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options }); const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await before(p); await p.goto(URL); await p.waitForSelector('.cine.is-live, .cine.is-still', { timeout: 30000 }); return p; };
const go = async (p, f, wait = 1600) => { await p.evaluate((k) => { const h = document.querySelector('.cine'); scrollTo(0, (h.offsetHeight - innerHeight) * k); }, f); await p.waitForTimeout(wait); };
const far = (p) => p.evaluate(() => { const parts = __hero.film.parts.filter((x) => !x.host); return { apart: parts.filter((x) => x.b > 0.99).length, total: parts.length, home: Math.max(...parts.map((x) => x.node.position.distanceTo(x.home))) }; });

const film = async () => {
  const p = await open();
  const a = await far(p); say(a.home < 1e-3, 'starts assembled', `(furthest part ${(a.home * 1000).toFixed(2)} mm from home)`);
  await go(p, 0.4); const b = await far(p); say(b.apart === b.total, 'fully exploded', `(${b.apart}/${b.total} parts moved)`);
  await go(p, 1); const c = await far(p); say(c.home < 1e-3, 'reassembled at the end', `(${(c.home * 1000).toFixed(2)} mm)`);
  await go(p, 0.4); const d = await far(p); say(d.apart === d.total, 'explodes again scrolling up');
  await go(p, 0); const e = await far(p); say(e.home < 1e-3, 'reassembled scrolling back to the top', `(${(e.home * 1000).toFixed(2)} mm)`);
  const y = await p.evaluate(() => scrollY); await p.mouse.move(700, 450); await p.mouse.wheel(0, 500); await p.waitForTimeout(700);
  say(await p.evaluate(() => scrollY) - y === 500, 'wheel scrolls the page 1:1 (no hijack)');
  await p.evaluate(() => { document.body.append(Object.assign(document.createElement('div'), { style: 'height:200vh' })); scrollTo(0, document.body.scrollHeight); }); await p.waitForTimeout(1500);
  const drawn = () => p.evaluate(() => __hero.film.info.render.frame); const f0 = await drawn(); await p.waitForTimeout(500);
  const out = await p.evaluate(() => document.querySelector('.cine').getBoundingClientRect().bottom <= 0);
  say(out && (await drawn()) === f0, 'rendering pauses off screen');
  await go(p, 0.5, 600); const f1 = await drawn(); await p.waitForTimeout(400); say((await drawn()) > f1, 'rendering resumes on return');
  const left = await p.evaluate(async () => { __stop(); await new Promise((r) => setTimeout(r, 300)); const { ScrollTrigger } = await import('/node_modules/.vite/deps/gsap_ScrollTrigger.js').catch(() => ({})); return { canvas: document.querySelectorAll('.cine canvas').length, triggers: ScrollTrigger?.getAll().length ?? 0 }; });
  say(!left.canvas && !left.triggers, 'leaving the page frees the canvas and scroll trigger', JSON.stringify(left));
  say(!p.errors.length, 'no page errors', p.errors.join('; '));
};
const speed = async (name, options) => {
  const p = await open(options);
  const r = await p.evaluate(async () => { const h = document.querySelector('.cine'); const end = h.offsetHeight - innerHeight; const t = []; let last = performance.now(); const start = last; await new Promise((done) => { const f = (n) => { t.push(n - last); last = n; const k = (n - start) / 12000; scrollTo(0, end * Math.min(1, k)); if (k < 1) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); }); t.sort((x, y) => x - y); return { fps: 1000 / (t.reduce((x, y) => x + y) / t.length), p99: t[Math.floor(t.length * 0.99)], q: __hero.film.quality }; });
  say(r.fps > 50, `${name} full scroll`, `${r.fps.toFixed(0)} fps average, 99th percentile frame ${r.p99.toFixed(1)} ms, resolution scale ${r.q}`);
};
const fallbacks = async () => {
  const still = async (name, options, before) => { const p = await open(options, before); const r = await p.evaluate(() => { const i = document.querySelector('.cine__poster'); return { still: document.querySelector('.cine').classList.contains('is-still'), canvas: !!document.querySelector('.cine canvas'), img: i.naturalWidth, h: document.querySelector('.cine').offsetHeight }; }); say(r.still && !r.canvas && r.img > 0 && r.h <= 900, name, JSON.stringify(r)); };
  await still('reduced motion shows the still', { reducedMotion: 'reduce' });
  await still('failed model shows the still', {}, (p) => p.route('**/*.glb*', (r) => r.abort()));
  await still('no WebGL shows the still', {}, (p) => p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }));
};
await Promise.all([film(), fallbacks()]);
// timed on their own, so nothing else competes for the GPU
await speed('desktop 1440x900');
await speed('phone 390x844', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await browser.close();
