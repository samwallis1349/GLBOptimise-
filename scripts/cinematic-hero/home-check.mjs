/** Behaviour checks for the home page hero: node scripts/cinematic-hero/home-check.mjs benchbot [behaviour|fallbacks|speed]. Dev server on 5190. */
import { chromium } from 'playwright';
const [, , hero = 'benchbot', part = 'behaviour'] = process.argv;
const URL = `http://localhost:5190/`;
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const say = (ok, name, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${hero}: ${name} ${extra}`); if (!ok) process.exitCode = 1; };
const open = async (options = {}, before = async () => {}, live = true) => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options }); const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await before(p); await p.goto(URL); if (live) await p.waitForSelector('.cine-home__stage.is-live', { timeout: 15000 }); return p; };
const at = (p) => p.evaluate(() => __homeHero.at);
if (part === 'behaviour') {
  const p = await open();
  await p.waitForTimeout(4200); const a = await at(p); say(a > 1 && a < 4, 'plays by itself', `(${a.toFixed(1)} s in)`);
  await p.click('[data-el=play]'); await p.waitForTimeout(400); const b = await at(p); await p.waitForTimeout(700); say(await at(p) === b && await p.getAttribute('[data-el=play]', 'aria-label') === 'Play', 'pause holds it');
  const names = [];
  for (let i = 0; i < 6; i += 1) {
    await p.click(`[data-view="${i}"]`); await p.waitForTimeout(1300);
    names.push(await p.evaluate(() => document.querySelector('[data-view][aria-pressed=true]').textContent));
    const links = await p.$$eval('.bench-hero__stats a', (l) => l.map((x) => `${x.textContent} ${x.getAttribute('href')}`));
    say(links.length === 2 && names[i] === await p.textContent(`[data-view="${i}"]`), `${names[i]}: ${await p.textContent('.bench-hero__stats span')}`, `| ${links.join(', ')}`);
  }
  say(names.join() === 'Model,Retopo,Texture,Rig,Animate,Export', 'stages in production order');
  await p.evaluate(() => { __homeHero.seek(4.2); }); await p.click('[data-el=play]'); await p.mouse.move(400, 500);
  const c = await at(p); await p.mouse.wheel(0, 300); await p.waitForTimeout(500); const d = await at(p); say(await p.evaluate(() => scrollY) === 300 && d > c + 1.5, 'scrolling down moves it on, page scrolls 1:1', `(+${(d - c).toFixed(1)} s)`);
  await p.mouse.wheel(0, -300); await p.waitForTimeout(500); const e = await at(p); say(e < d - 0.5, 'scrolling up runs it back', `(${(e - d).toFixed(1)} s)`);
  await p.evaluate(() => __homeHero.seek(23.9)); await p.click('[data-el=play]'); await p.waitForTimeout(2600); say(await at(p) < 2, 'runs round to the start');
  await p.evaluate(() => scrollTo(0, 2600)); await p.waitForTimeout(700);
  const x = await at(p); await p.waitForTimeout(500); say(await at(p) === x, 'stops off screen');
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(2600); const live = await p.$eval('.cine-home__stage', (s) => s.classList.contains('is-live')); const y1 = live ? await at(p) : -1; await p.waitForTimeout(2300); say(live && await at(p) !== y1, 'picks up again on return');
  const before = p.errors.length;
  await p.evaluate(() => { history.pushState({}, '', '/pricing'); dispatchEvent(new PopStateEvent('popstate')); }); await p.waitForTimeout(1200);
  say(await p.evaluate(() => !document.querySelector('.cine-home canvas')), 'leaving the page removes it');
  await p.goBack(); await p.waitForSelector('.cine-home__stage.is-live', { timeout: 15000 }); say(true, 'coming back brings it up again');
  say(!before && !p.errors.length, 'no page errors', p.errors.join('; '));
}
if (part === 'fallbacks') await Promise.all([
  ['reduced motion', { reducedMotion: 'reduce' }], ['failed model', {}, (p) => p.route('**/*.glb*', (r) => r.abort())], ['no WebGL', {}, (p) => p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function f(k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; })],
].map(async ([name, options, before]) => { const p = await open(options, before, false); await p.waitForTimeout(6000); const r = await p.evaluate(() => { const i = document.querySelector('.cine-home__poster'); return { live: !!document.querySelector('.cine-home__stage.is-live'), img: i.naturalWidth, shown: getComputedStyle(i).opacity, h: document.querySelector('.cine-home').offsetHeight }; }); say(!r.live && r.img > 0 && r.shown === '1' && r.h === 824, `${name} shows the still at full size`, JSON.stringify(r)); }));
if (part === 'speed') for (const [name, options] of [['desktop 1440x900', {}], ['phone size 390x844', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }]]) {
  const p = await open(options); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => new Promise((done) => { const t = []; let last = performance.now(); const start = last; __homeHero.seek(0.01); document.querySelector('[data-el=play]').click(); const f = (n) => { t.push(n - last); last = n; if (n - start < 12000) requestAnimationFrame(f); else { t.sort((a, b) => a - b); done({ fps: 1000 * t.length / t.reduce((a, b) => a + b), p99: t[Math.floor(t.length * 0.99)], q: __homeHero.film.quality }); } }; requestAnimationFrame(f); }));
  say(r.fps > 50, `${name}`, `${r.fps.toFixed(0)} fps, 99th percentile ${r.p99.toFixed(1)} ms, resolution scale ${r.q}`);
}
await browser.close();
