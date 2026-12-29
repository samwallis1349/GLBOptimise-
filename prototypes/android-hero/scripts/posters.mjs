/** Renders the hero's opening frame to the still pictures it falls back to. Needs the dev server on 5190. */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all([[1600, 900, 1, 'poster'], [430, 932, 2, 'poster-tall']].map(async ([width, height, deviceScaleFactor, name]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.goto('http://localhost:5190/prototypes/android-hero/index.html');
  await page.waitForSelector('.cine.is-live');
  await page.addStyleTag({ content: '.cine__copy,.cine__hint,.cine__shade,.cine__load,picture{display:none!important}' });
  await page.waitForTimeout(1500);
  const png = (await page.screenshot()).toString('base64');
  const webp = await page.evaluate(async (data) => {
    const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; c.getContext('2d').drawImage(image, 0, 0);
    return c.toDataURL('image/webp', 0.86).split(',')[1];
  }, png);
  writeFileSync(`prototypes/android-hero/${name}.webp`, Buffer.from(webp, 'base64'));
}));
await browser.close();
