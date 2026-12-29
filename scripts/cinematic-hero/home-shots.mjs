/** Frames of the home page hero for review: node scripts/cinematic-hero/home-shots.mjs <outDir> <WxH> <touch 0|1> <seconds,...> [scheme] */
import { chromium } from 'playwright';
const [, , out, size, touch = '0', list = '0', scheme = '', hero = 'benchbot'] = process.argv;
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, isMobile: touch === '1', hasTouch: touch === '1', deviceScaleFactor: touch === '1' ? 2 : 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (/hero|shader|webgl/i.test(m.text())) console.log(m.text().slice(0, 900)); });
await page.addInitScript((s) => { if (s) localStorage.setItem('ab-scheme', s); }, scheme);
await page.goto(`http://localhost:5190/`);
await page.waitForSelector('.cine-home__stage.is-live', { timeout: 12000 });
await page.waitForTimeout(1000);
for (const t of list.split(',')) {
  await page.evaluate((s) => __homeHero.seek(s), Number(t));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${hero}-${size}${scheme}-${t.padStart(4, '0')}.jpg`, type: 'jpeg', quality: 85, clip: touch === '1' ? undefined : { x: 0, y: 106, width, height: height - 106 } });
}
await browser.close();
