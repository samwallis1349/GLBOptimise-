import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handleNewsApi, handleNewsRss, serveNews } from '../worker/newsroom.js';
import { NEWS_CATEGORIES } from '../src/shared/news/seedNews.js';
import { pageSeo } from '../src/shared/config/seo.js';
import { renderSitemap } from '../scripts/seo-pages.mjs';
import { migrateArticlesDown, migrateArticlesUp } from '../scripts/migrations/2026-12-15-news-categories.mjs';

function makeMockKv() {
  const store = new Map();
  const metas = new Map();
  return {
    async get(key, type) {
      const val = store.get(key);
      if (val == null) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async getWithMetadata(key, type) {
      const val = store.get(key);
      if (val == null) return { value: null, metadata: null };
      const value = type === 'arrayBuffer' ? val : (type === 'json' ? JSON.parse(val) : val);
      return { value, metadata: metas.get(key) || null };
    },
    async put(key, val, opts) {
      if (val instanceof ArrayBuffer || ArrayBuffer.isView(val)) {
        const buf = val instanceof ArrayBuffer ? val : val.buffer.slice(val.byteOffset, val.byteOffset + val.byteLength);
        store.set(key, buf);
      } else {
        store.set(key, String(val));
      }
      if (opts?.metadata) metas.set(key, opts.metadata);
    },
  };
}

describe('AssetBench Newsroom Worker API & RSS', () => {
  it('serves published stories, excludes drafts, and supports category & search filters', async () => {
    const env = { TRIALS: makeMockKv() };
    const url = new URL('https://www.assetbench.co.uk/api/news?limit=20');
    const res = await handleNewsApi(new Request(url), env, url);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.length, 10, 'Should return the 10 published seed stories and hide the draft');
    assert.ok(!body.data.some((a) => a.slug.includes('draft')));

    const abUrl = new URL('https://www.assetbench.co.uk/api/news?category=assetbench-updates');
    const abRes = await handleNewsApi(new Request(abUrl), env, abUrl);
    const abBody = await abRes.json();
    assert.equal(abBody.data.length, 4);

    const qUrl = new URL('https://www.assetbench.co.uk/api/news?q=webgpu');
    const qRes = await handleNewsApi(new Request(qUrl), env, qUrl);
    const qBody = await qRes.json();
    assert.ok(qBody.data.length >= 1);
  });

  it('serves a full editorial article with blocks and related stories, plus valid RSS 2.0', async () => {
    const env = { TRIALS: makeMockKv() };
    const slugUrl = new URL('https://www.assetbench.co.uk/api/news/neural-material-shaders-redefine-real-time-raytracing');
    const res = await handleNewsApi(new Request(slugUrl), env, slugUrl);
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.ok(data.blocks.length >= 5);
    assert.equal(data.relatedArticles.length, 3);

    const rssUrl = new URL('https://www.assetbench.co.uk/news/rss.xml');
    const rssRes = await handleNewsRss(new Request(rssUrl), env, rssUrl);
    assert.equal(rssRes.status, 200);
    const xml = await rssRes.text();
    assert.ok(xml.includes('<rss version="2.0"'));
    assert.ok(xml.includes('AssetBench Newsroom'));
    assert.ok(xml.includes('neural-material-shaders-redefine-real-time-raytracing'));
  });

  it('gates Publishing Desk CRUD behind owner key and persists new stories in KV', async () => {
    const env = { TRIALS: makeMockKv(), NEWS_ADMIN_KEY: 'test-desk-secret' };
    const createUrl = new URL('https://www.assetbench.co.uk/api/news/admin/articles');

    // Unauthorized fails
    const unauth = await handleNewsApi(
      new Request(createUrl, { method: 'POST', body: JSON.stringify({ title: 'Nope' }) }),
      env,
      createUrl
    );
    assert.equal(unauth.status, 401);

    // Authorized succeeds and appears immediately in public feed
    const created = await handleNewsApi(
      new Request(createUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer test-desk-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Equipment Animator Adds Body Collision & Gravity',
          summary: 'Backpacks, swords, and shields now collide cleanly with character rigs.',
          category: 'assetbench-updates',
          status: 'published',
          featured: true,
          blocks: [{ type: 'paragraph', text: 'Full world-space gravity and body capsules are live.' }],
        }),
      }),
      env,
      createUrl
    );
    assert.equal(created.status, 201);
    const createdJson = await created.json();
    assert.equal(createdJson.data.slug, 'equipment-animator-adds-body-collision-gravity');

    const listUrl = new URL('https://www.assetbench.co.uk/api/news');
    const listRes = await handleNewsApi(new Request(listUrl), env, listUrl);
    const listBody = await listRes.json();
    assert.equal(listBody.data.length, 11);
    assert.equal(listBody.data[0].slug, 'equipment-animator-adds-body-collision-gravity');
  });

  it('accepts API_ADMIN_KEY, uploads generated art via /api/news/admin/media, and publishes verbatim news with sourceUrl', async () => {
    const env = { TRIALS: makeMockKv(), API_ADMIN_KEY: 'shared-habitat-secret' };

    // 1. Login verify with API_ADMIN_KEY (same secret as /api/banner)
    const loginUrl = new URL('https://www.assetbench.co.uk/api/news/admin/login');
    const loginRes = await handleNewsApi(
      new Request(loginUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'shared-habitat-secret' }),
      }),
      env,
      loginUrl
    );
    assert.equal(loginRes.status, 200);

    // 2. Upload generated PNG bytes
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const mediaUploadUrl = new URL('https://www.assetbench.co.uk/api/news/admin/media?name=habitat-art-1');
    const uploadRes = await handleNewsApi(
      new Request(mediaUploadUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer shared-habitat-secret', 'Content-Type': 'image/png' },
        body: pngBytes,
      }),
      env,
      mediaUploadUrl
    );
    assert.equal(uploadRes.status, 201);
    const uploadJson = await uploadRes.json();
    assert.ok(uploadJson.mediaUrl.startsWith('/api/news/media?name=habitat-art-1&v='));

    // 3. Publicly fetch uploaded media with immutable cache header
    const mediaGetUrl = new URL(`https://www.assetbench.co.uk${uploadJson.mediaUrl}`);
    const mediaGetRes = await handleNewsApi(new Request(mediaGetUrl), env, mediaGetUrl);
    assert.equal(mediaGetRes.status, 200);
    assert.equal(mediaGetRes.headers.get('Content-Type'), 'image/png');
    assert.match(mediaGetRes.headers.get('Cache-Control'), /immutable/);
    const servedBytes = new Uint8Array(await mediaGetRes.arrayBuffer());
    assert.deepEqual([...servedBytes], [...pngBytes]);

    // 4. Publish verbatim news referencing the uploaded generated art + sourceUrl
    const verbatimText = 'Godot 4.5 ships native meshlet culling and faster GLTF skinning.\n\nDevelopers report 35% lower draw-call overhead on mid-range GPUs.';
    const createUrl = new URL('https://www.assetbench.co.uk/api/news/admin/articles');
    const createRes = await handleNewsApi(
      new Request(createUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer shared-habitat-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Godot 4.5 Ships Native Meshlet Culling',
          text: verbatimText,
          verbatim: true,
          heroImage: uploadJson.mediaUrl,
          sourceUrl: 'https://godotengine.org/article/example',
          featured: true,
          breaking: true,
        }),
      }),
      env,
      createUrl
    );
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.data.heroImage, uploadJson.mediaUrl);
    assert.equal(created.data.sourceUrl, 'https://godotengine.org/article/example');
    assert.equal(created.data.verbatim, true);
    assert.equal(created.data.blocks.length, 2);
    assert.equal(created.data.blocks[0].text, 'Godot 4.5 ships native meshlet culling and faster GLTF skinning.');
    assert.equal(created.data.blocks[1].text, 'Developers report 35% lower draw-call overhead on mid-range GPUs.');
    assert.equal(created.data.category, 'game-dev');
  });

  it('exposes the updated category tabs in exact order, merges Indie Dev into Game Dev, and renames Web Games', async () => {
    const env = { TRIALS: makeMockKv() };
    const catsUrl = new URL('https://www.assetbench.co.uk/api/news/categories');
    const catsRes = await handleNewsApi(new Request(catsUrl), env, catsUrl);
    assert.equal(catsRes.status, 200);
    const { data: cats } = await catsRes.json();

    assert.deepEqual(
      cats.map((c) => c.shortName),
      ['Releases', 'Game Dev', 'AI & Generative', '3D & Animation', 'Web Games', 'Digital Art', 'AssetBench']
    );
    assert.deepEqual(
      cats.map((c) => c.slug),
      ['releases', 'game-dev', 'ai-generative', '3d-modelling', 'web-games', 'digital-art', 'assetbench-updates']
    );

    // Releases starts empty; Game Dev includes merged Indie Dev + Game Development; Web Games keeps Browser & Three.js
    const bySlug = Object.fromEntries(cats.map((c) => [c.slug, c.articleCount]));
    assert.equal(bySlug.releases, 0);
    assert.equal(bySlug['game-dev'], 2);
    assert.equal(bySlug['web-games'], 1);
    assert.equal(NEWS_CATEGORIES.some((c) => c.slug === 'indie-dev'), false);

    // Querying legacy category slug on API normalizes to new category cleanly
    const legacyRes = await handleNewsApi(
      new Request('https://www.assetbench.co.uk/api/news?category=browser-threejs'),
      env,
      new URL('https://www.assetbench.co.uk/api/news?category=browser-threejs')
    );
    const legacyBody = await legacyRes.json();
    assert.equal(legacyBody.data.length, 1);
    assert.equal(legacyBody.data[0].category.slug, 'web-games');
  });

  it('returns permanent 301 redirects from old news category URLs to the new slugs', async () => {
    const env = {
      TRIALS: makeMockKv(),
      ASSETS: { fetch: async () => new Response('ok', { status: 200 }) },
    };
    const cases = [
      ['https://www.assetbench.co.uk/news/category/game-development', 'https://www.assetbench.co.uk/news/category/game-dev'],
      ['https://www.assetbench.co.uk/news/category/indie-dev/', 'https://www.assetbench.co.uk/news/category/game-dev'],
      ['https://www.assetbench.co.uk/news/category/browser-threejs', 'https://www.assetbench.co.uk/news/category/web-games'],
      ['https://www.assetbench.co.uk/news/game-development', 'https://www.assetbench.co.uk/news/category/game-dev'],
      ['https://www.assetbench.co.uk/news/indie-dev', 'https://www.assetbench.co.uk/news/category/game-dev'],
      ['https://www.assetbench.co.uk/news/browser-threejs', 'https://www.assetbench.co.uk/news/category/web-games'],
      ['https://www.assetbench.co.uk/news?category=game-development', 'https://www.assetbench.co.uk/news?category=game-dev'],
      ['https://www.assetbench.co.uk/news?category=indie-dev', 'https://www.assetbench.co.uk/news?category=game-dev'],
      ['https://www.assetbench.co.uk/news?category=browser-threejs', 'https://www.assetbench.co.uk/news?category=web-games'],
    ];

    for (const [from, expected] of cases) {
      const url = new URL(from);
      const res = await serveNews(new Request(url), env, url);
      assert.equal(res.status, 301, `Expected 301 for ${from}`);
      assert.equal(res.headers.get('location'), expected, `Wrong redirect target for ${from}`);
    }
  });

  it('migrates legacy categories up and rolls them back losslessly without modifying post content', () => {
    const sample = [
      { id: 'a1', title: 'Engine Story', category: 'game-development', summary: 'Keep exact', blocks: [{ type: 'paragraph', text: 'Body 1' }] },
      { id: 'a2', title: 'Indie Story', category: 'indie-dev', summary: 'Keep exact', blocks: [{ type: 'paragraph', text: 'Body 2' }] },
      { id: 'a3', title: 'WebGPU Story', category: 'browser-threejs', summary: 'Keep exact', blocks: [{ type: 'paragraph', text: 'Body 3' }] },
      { id: 'a4', title: 'AI Story', category: 'ai-generative', summary: 'Keep exact', blocks: [{ type: 'paragraph', text: 'Body 4' }] },
    ];

    const up = migrateArticlesUp(sample);
    assert.deepEqual(up.moved, {
      'game-development->game-dev': 1,
      'indie-dev->game-dev': 1,
      'browser-threejs->web-games': 1,
    });
    assert.deepEqual(up.articles.map((a) => a.category), ['game-dev', 'game-dev', 'web-games', 'ai-generative']);
    // Ensure zero other fields changed
    for (let i = 0; i < sample.length; i += 1) {
      const { category: _c1, ...origRest } = sample[i];
      const { category: _c2, ...nextRest } = up.articles[i];
      assert.deepEqual(nextRest, origRest);
    }

    const down = migrateArticlesDown(up.articles, up.rollbackMap);
    assert.deepEqual(down.articles, sample);
  });

  it('generates SEO metadata and sitemap entries for new categories and excludes legacy category slugs', () => {
    const xml = renderSitemap({ lastmod: () => null });
    for (const cat of NEWS_CATEGORIES) {
      const catPath = `/news/category/${cat.slug}`;
      assert.ok(xml.includes(`<loc>https://www.assetbench.co.uk${catPath}</loc>`), `Sitemap missing ${catPath}`);
      const seo = pageSeo(catPath);
      assert.equal(seo.url, `https://www.assetbench.co.uk${catPath}`);
      assert.ok(seo.title.includes(cat.shortName));
    }
    assert.equal(xml.includes('/news/category/game-development'), false);
    assert.equal(xml.includes('/news/category/indie-dev'), false);
    assert.equal(xml.includes('/news/category/browser-threejs'), false);
  });
});
