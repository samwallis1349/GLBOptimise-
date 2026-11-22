// Verify: every tool card <img> + fisheye lens on the live site.
=const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
const failed = [];
page.on('requestfailed', r => failed.push(r.url()));
await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
await page.waitForTimeout(4000);
// scroll to trigger lazy content
await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 800) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } window.scrollTo(0, 0); });
await page.waitForTimeout(2500);
const result = await page.evaluate(() => {
    const cardImgs = [...document.querySelectorAll('img.tool-card__visual-img, .tool-card__visual img')].map(i => ({ src: i.getAttribute('src'), ok: !i.complete || i.naturalWidth > 0 }));
    const allImgs = [...document.querySelectorAll('img')];
    const broken = allImgs.filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src'));
    const lensCanvases = [...document.querySelectorAll('canvas')].map(c => ({ cls: String(c.className), w: c.width, h: c.height }));
    return {
        totalImgs: allImgs.length,
        cardImgCount: cardImgs.length,
        cardOk: cardImgs.filter(i => i.ok).length,
        cardSrcs: cardImgs.map(i => i.src),
        broken,
        lensCanvases,
    };
});
console.log(JSON.stringify(result, null, 1));
console.log('failed requests:', failed.filter(u => /thumbnail|clips/.test(u)));
await browser.close();
