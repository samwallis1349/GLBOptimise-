import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] });
const out = process.argv[2];
await Promise.all([[1440,900],[1920,1080],[820,1180],[390,844]].map(async ([width,height]) => {
  const p = await b.newPage({ viewport: { width, height }, isMobile: width<900, hasTouch: width<900 });
  p.on('pageerror', e => console.log(width,'pageerror',e.message));
  await p.goto('http://localhost:5190/'); await p.waitForSelector('.bench-hero, .cine'); await p.waitForTimeout(5000);
  console.log(width, await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.bench-hero,.bench-hero__grid,.bench-hero__base,.cine,.cine__stage,.fisheye-band')].map(e => { const r=e.getBoundingClientRect(); return [e.className, Math.round(r.top+scrollY), Math.round(r.height)]; }))));
  await p.screenshot({ path: `${out}/home-${width}.jpg`, type:'jpeg', quality:85 });
}));
await b.close();
