/** The home hero's opening frame as transparent stills, for both layouts. Needs the dev server on 5190. */
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const jobs = [['benchbot', 'benchbot-poster']].flatMap(([hero, name]) => [[hero, name, 1440, 900], [hero, `${name}-small`, 390, 844]]);
await Promise.all(jobs.map(async ([hero, name, width, height]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: width < 900, hasTouch: width < 900 });
  await page.goto(`http://localhost:5190/`);
  await page.waitForSelector('.cine-home__stage.is-live', { timeout: 15000 });
  const data = await page.evaluate(() => {
    const { film, seek } = __homeHero; seek(0);
    for (let i = 0; i < 3; i += 1) film.draw(0.016);
    const c = film.canvas; const s = c.height; const out = document.createElement('canvas'); out.width = out.height = s;
    out.getContext('2d').drawImage(c, (c.width - s) / 2, 0, s, s, 0, 0, s, s); // same task as the draw, so the frame is still there
    // drop the wall glow and its film grain: noise in the alpha channel is what makes a WebP heavy
    const small = document.createElement('canvas'); small.width = small.height = Math.min(s, 1000);
    const g = small.getContext('2d'); g.drawImage(out, 0, 0, small.width, small.width);
    const image = g.getImageData(0, 0, small.width, small.width);
    for (let i = 3; i < image.data.length; i += 4) { const v = image.data[i]; image.data[i] = v < 70 ? 0 : v > 215 ? 255 : v; }
    g.putImageData(image, 0, 0);
    return small.toDataURL('image/webp', 0.8).split(',')[1];
  });
  writeFileSync(`public/hero/cinematic/${name}.webp`, Buffer.from(data, 'base64'));
}));
await browser.close();
