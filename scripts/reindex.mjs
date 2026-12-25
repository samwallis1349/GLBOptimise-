import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://www.assetbench.co.uk';
const INDEXNOW_KEY = 'a8f4c2e9b7d14e6a9c3b5f0d2e8a1c74';
const SITEMAP_PATH = path.resolve('dist/sitemap.xml');

// Prefer the LIVE dynamic /sitemap.xml (which merges all live KV isometric map packs) with local dist/sitemap.xml fallback.
let xml = '';
try {
  const liveRes = await fetch(`${SITE}/sitemap.xml`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
  if (liveRes.ok) xml = await liveRes.text();
} catch {}
if (!xml || !xml.includes('<loc>')) {
  if (!fs.existsSync(SITEMAP_PATH)) {
    console.error('dist/sitemap.xml not found — run `npm run build` first.');
    process.exit(1);
  }
  xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
}

const urls = [...new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()))];
const mapUrls = urls.filter((u) => u.includes('/shop/') && /map/i.test(u));
console.log(`Found ${urls.length} URLs in live sitemap.xml (${mapUrls.length} isometric map pack URLs)`);

// 1. Verify live Google verification file, robots.txt, sitemap.xml, IndexNow key file, /shop, and sample map page SEO
const sampleMapPath = mapUrls[0] ? new URL(mapUrls[0]).pathname : '/shop';
for (const checkPath of ['/robots.txt', '/sitemap.xml', '/google7a971f3a9505af03.html', `/${INDEXNOW_KEY}.txt`, '/shop', sampleMapPath]) {
  try {
    const r = await fetch(`${SITE}${checkPath}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(15000) });
    const text = await r.text();
    let extra = '';
    if (checkPath === '/sitemap.xml') extra = ` (${(text.match(/<loc>/g) || []).length} live URLs)`;
    if (checkPath === sampleMapPath && checkPath !== '/shop') {
      const hasIndex = /content="index,\s*follow"/i.test(text);
      const hasProductLd = /"@type"\s*:\s*"Product"/i.test(text);
      const title = text.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
      extra = ` [index=${hasIndex}, ProductLD=${hasProductLd}, title="${title.slice(0, 60)}"]`;
    }
    console.log(`CHECK ${r.status} ${SITE}${checkPath}${extra}`);
  } catch (e) {
    console.log(`CHECK ERR ${SITE}${checkPath}: ${e.message}`);
  }
}

// 2. Submit all URLs (including every live isometric map pack) to IndexNow (Bing, Yandex, Seznam, Naver, Yep)
for (const endpoint of ['https://api.indexnow.org/indexnow', 'https://www.bing.com/indexnow']) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: 'www.assetbench.co.uk',
        key: INDEXNOW_KEY,
        keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.text().catch(() => '');
    console.log(`IndexNow (${new URL(endpoint).hostname}): HTTP ${res.status}${body ? ` — ${body.slice(0, 160)}` : ''}`);
  } catch (e) {
    console.log(`IndexNow (${endpoint}) error: ${e.message}`);
  }
}

console.log('\nGoogle Search Console (official re-submit):');
console.log(`  Sitemaps: https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(SITE + '/')}`);
console.log(`  Inspect:  https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(SITE + '/')}`);
