import { chromium } from 'playwright';
const ORIGIN = process.argv[2] || 'http://localhost:4173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 2400 } });
await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
await page.waitForTimeout(4000);
const result = await page.evaluate(() => {
  const cards = document.querySelectorAll('[class*="tool-card"]');
  const cardSample = [...cards].slice(0, 3).map(c => c.outerHTML.slice(0, 400));
  const cardImgs = [...document.querySelectorAll('img')].filter(i => /tool-card/.test(i.className));
  // scroll to load lazy content
  window.scrollTo(0, document.body.scrollHeight);
  return {
    cardEls: cards.length,
    cardImgs: cardImgs.map(i => ({ src: i.getAttribute('src'), ok: i.naturalWidth > 0 })),
    lensImgs: [...document.querySelectorAll('img')].filter(i => /lens/i.test(i.className)).map(i => i.getAttribute('src')),
    htmlCards: document.body.innerHTML.match(/tool-card__visual/g)?.length,
    sample: cardSample,
  };
});
// after scroll, re-check
await page.waitForTimeout(2500);
const after = await page.evaluate(() => ({
  cardImgs: [...document.querySelectorAll('img')].filter(i => /tool-card/.test(i.className)).length,
  broken: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')),
}));
console.log(JSON.stringify({ ...result, after }, null, 1).slice(0, 6000));
await browser.close();
