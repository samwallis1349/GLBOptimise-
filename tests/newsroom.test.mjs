import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handleNewsApi, handleNewsRss } from '../worker/newsroom.js';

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
    assert.equal(body.data.length, 9, 'Should return the 9 published seed stories and hide the draft');
    assert.ok(!body.data.some((a) => a.slug.includes('draft')));

    const abUrl = new URL('https://www.assetbench.co.uk/api/news?category=assetbench-updates');
    const abRes = await handleNewsApi(new Request(abUrl), env, abUrl);
    const abBody = await abRes.json();
    assert.equal(abBody.data.length, 3);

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
    assert.equal(listBody.data.length, 10);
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
  });
});
