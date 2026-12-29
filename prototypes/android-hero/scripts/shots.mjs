/**
 * Frames of the prototype at given scroll positions, for review:
 *   node prototypes/android-hero/scripts/shots.mjs <outDir> <WxH> <touch 0|1> <p,p,p...>   (p = 0..1 through the hero)
 * Needs the dev server on 5190.
 */
import { chromium } from 'playwright';
const [, , out, size = '1440x900', touch = '0', list = '0,0.5,1'] = process.argv;
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: touch === '1' ? 2 : 1, hasTouch: touch === '1', isMobile: touch === '1' });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 700)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://localhost:5190/prototypes/android-hero/index.html');
await page.waitForSelector('.cine.is-live, .cine.is-still', { timeout: 40000 });
await page.waitForTimeout(900);
for (const p of list.split(',').map(Number)) {
  await page.evaluate((f) => { const h = document.querySelector('.cine'); scrollTo(0, (h.offsetHeight - document.querySelector('.cine__stage').offsetHeight) * f); }, p);
  await page.waitForTimeout(1250); // the scrub settles in 0.9 s
  await page.screenshot({ path: `${out}/${size}-${String(Math.round(p * 1000)).padStart(4, '0')}.jpg`, quality: 86, type: 'jpeg' });
}
console.log(await page.evaluate(() => JSON.stringify({ calls: __hero.film?.info.render.calls, quality: __hero.film?.quality, cls: document.querySelector('.cine').className, gpu: (() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER); })() })));
await browser.close();
