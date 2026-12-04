import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://www.assetbench.co.uk';
const INDEXNOW_KEY = 'a8f4c2e9b7d14e6a9c3b5f0d2e8a1c74';
const SITEMAP_PATH = path.resolve('dist/sitemap.xml');

if (!fs.existsSync(SITEMAP_PATH)) {
  console.error('dist/sitemap.xml not found — run `npm run build` first.');
  process.exit(1);
}

const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
console.log(`Found ${urls.length} URLs in dist/sitemap.xml`);

// 1. Verify live Google verification file, robots.txt, sitemap.xml & IndexNow key file
for (const checkPath of ['/robots.txt', '/sitemap.xml', '/google7a971f3a9505af03.html', `/${INDEXNOW_KEY}.txt`, '/shop']) {
  try {
    const r = await fetch(`${SITE}${checkPath}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(15000) });
    const text = await r.text();
    const extra = checkPath === '/sitemap.xml' ? ` (${(text.match(/<loc>/g) || []).length} live URLs)` : '';
    console.log(`CHECK ${r.status} ${SITE}${checkPath}${extra}`);
  } catch (e) {
    console.log(`CHECK ERR ${SITE}${checkPath}: ${e.message}`);
  }
}

// 2. Submit all URLs to IndexNow (Bing, Yandex, Seznam, Naver, Yep)
try {
  const res = await fetch('https://api.indexnow.org/indexnow', {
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
  console.log(`IndexNow response: HTTP ${res.status}${body ? ` — ${body.slice(0, 160)}` : ''}`);
} catch (e) {
  console.log(`IndexNow error: ${e.message}`);
}

console.log('\nGoogle Search Console (official re-submit):');
console.log(`  Sitemaps: https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(SITE + '/')}`);
console.log(`  Inspect:  https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(SITE + '/')}`);
