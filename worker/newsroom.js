/**
 * AssetBench Newsroom Cloudflare Worker API & RSS 2.0 feed.
 *
 * Persists articles in env.TRIALS KV under `newsroom:articles` (auto-seeding
 * from src/shared/news/seedNews.js on first read). Public read endpoints and
 * RSS require no auth; Publishing Desk write endpoints require the owner key
 * (NEWS_ADMIN_KEY, BANNER_KEY, or STATS_KEY).
 */

import {
  CATEGORY_MAP,
  LEGACY_CATEGORY_SLUGS,
  NEWS_CATEGORIES,
  SEED_NEWS_ARTICLES,
  isArticlePublished,
  normalizeNewsCategorySlug,
  sortArticlesDesc,
  toEditorialFull,
  toPublicSummary,
} from '../src/shared/news/seedNews.js';

const KV_KEY = 'newsroom:articles';
const MEDIA_PREFIX = 'newsroom:media:';
const MAX_MEDIA_BYTES = 24 * 1024 * 1024;
const ALLOWED_MEDIA_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, x-news-key, x-banner-key',
};

function json(body, status = 200, cache = 'no-store') {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
      ...CORS_HEADERS,
    },
  });
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
}

async function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [da, db] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < da.length; i += 1) diff |= da[i] ^ db[i];
  return diff === 0;
}

async function isAdminAuthorized(request, env, candidateOverride = null) {
  const secrets = [
    env.NEWS_ADMIN_KEY,
    env.API_ADMIN_KEY,
    env.BANNER_SECRET,
    env.BANNER_KEY,
    env.STATS_KEY,
  ].filter((v) => typeof v === 'string' && v.trim().length > 0);
  if (!secrets.length) return false;

  let provided = candidateOverride;
  if (!provided) {
    const auth = request.headers.get('Authorization') || '';
    const match = auth.match(/^Bearer\s+(.+)$/i);
    provided = match
      ? match[1].trim()
      : (
          request.headers.get('x-news-key') ||
          request.headers.get('x-api-key') ||
          request.headers.get('x-banner-key') ||
          ''
        ).trim();
  }
  if (!provided) return false;

  for (const secret of secrets) {
    if (await safeEq(provided, secret.trim())) return true;
  }
  return false;
}

function sanitizeMediaName(raw) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || `news-${Date.now().toString(36)}`;
}

function sanitizeSourceUrl(raw) {
  const s = String(raw || '').trim().slice(0, 600);
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : '';
}

function verbatimTextToBlocks(rawText) {
  const str = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!str) return [];
  const parts = str.includes('\n\n')
    ? str.split(/\n{2,}/)
    : str.split(/\n+/);
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((text) => ({ type: 'paragraph', text: text.slice(0, 6000) }));
}

function normalizeArticleCategory(article) {
  if (!article || typeof article !== 'object') return article;
  const next = normalizeNewsCategorySlug(article.category);
  if (!next || next === article.category) return article;
  return { ...article, category: next };
}

async function loadArticles(env) {
  if (env.TRIALS) {
    try {
      const stored = await env.TRIALS.get(KV_KEY, 'json');
      if (Array.isArray(stored) && stored.length > 0) return stored.map(normalizeArticleCategory);
    } catch {
      /* fall back to seed */
    }
  }
  return structuredClone(SEED_NEWS_ARTICLES);
}

async function saveArticles(env, articles) {
  if (!env.TRIALS) throw new Error('KV storage unavailable');
  await env.TRIALS.put(KV_KEY, JSON.stringify(articles));
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96) || `story-${Date.now()}`;
}

function estimateReadTime(blocks = [], summary = '') {
  const words = [
    summary,
    ...blocks.map((b) => b.text || b.code || b.caption || ''),
  ]
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.min(30, Math.round(words / 210)));
}

function sanitizeImageUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '/news/images/hero-neural-rendering.webp';
  if (s.startsWith('/') || /^https?:\/\//i.test(s)) return s;
  return '/news/images/hero-neural-rendering.webp';
}

function sanitizeBlocks(rawBlocks) {
  if (!Array.isArray(rawBlocks)) return [];
  const out = [];
  for (const b of rawBlocks.slice(0, 80)) {
    if (!b || typeof b !== 'object') continue;
    const type = String(b.type || 'paragraph');
    if (type === 'paragraph' && String(b.text || '').trim()) {
      out.push({ type: 'paragraph', text: String(b.text).trim().slice(0, 6000) });
    } else if (type === 'heading' && String(b.text || '').trim()) {
      out.push({ type: 'heading', level: Number(b.level) === 3 ? 3 : 2, text: String(b.text).trim().slice(0, 240) });
    } else if (type === 'quote' && String(b.text || '').trim()) {
      out.push({
        type: 'quote',
        text: String(b.text).trim().slice(0, 1200),
        attribution: String(b.attribution || '').trim().slice(0, 200),
      });
    } else if (type === 'callout' && String(b.text || '').trim()) {
      out.push({
        type: 'callout',
        title: String(b.title || 'AssetBench Note').trim().slice(0, 160),
        text: String(b.text).trim().slice(0, 2000),
      });
    } else if (type === 'code' && String(b.code || '').trim()) {
      out.push({
        type: 'code',
        language: String(b.language || 'js').trim().slice(0, 32),
        code: String(b.code).slice(0, 8000),
        caption: String(b.caption || '').trim().slice(0, 240),
      });
    } else if (type === 'image' && String(b.url || '').trim()) {
      out.push({
        type: 'image',
        url: sanitizeImageUrl(b.url),
        alt: String(b.alt || '').trim().slice(0, 240),
        caption: String(b.caption || '').trim().slice(0, 240),
      });
    } else if (type === 'video' && String(b.url || '').trim()) {
      out.push({
        type: 'video',
        url: String(b.url).trim().slice(0, 500),
        title: String(b.title || 'Video Feature').trim().slice(0, 200),
        caption: String(b.caption || '').trim().slice(0, 240),
      });
    }
  }
  return out;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function handleNewsRss(request, env, url) {
  const origin = `${url.protocol}//${url.host}`;
  const all = await loadArticles(env);
  const published = sortArticlesDesc(all.filter((a) => isArticlePublished(a))).slice(0, 30);

  const itemsXml = published
    .map((a) => {
      const s = toPublicSummary(a, origin);
      const pubDate = new Date(s.publishedAt).toUTCString();
      const imgAbs = s.image.url.startsWith('http') ? s.image.url : `${origin}${s.image.url}`;
      return `    <item>
      <title>${escapeXml(s.title)}</title>
      <link>${escapeXml(s.canonicalUrl)}</link>
      <guid isPermaLink="true">${escapeXml(s.canonicalUrl)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(s.category.name)}</category>
      <description>${escapeXml(s.summary || s.subtitle)}</description>
      <enclosure url="${escapeXml(imgAbs)}" type="image/webp" length="0" />
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>AssetBench Newsroom</title>
    <link>${escapeXml(origin)}/news</link>
    <description>Technology, creativity and the future of game development. Reporting and platform releases from AssetBench.co.uk.</description>
    <language>en-gb</language>
    <atom:link href="${escapeXml(origin)}/news/rss.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      ...CORS_HEADERS,
    },
  });
}

export async function handleNewsApi(request, env, url) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const pathname = url.pathname.replace(/\/+$/, '');
  const origin = `${url.protocol}//${url.host}`;

  // ---------------- Public Media serving (KV-backed generated art) ----------------
  if (pathname === '/api/news/media' && (request.method === 'GET' || request.method === 'HEAD')) {
    const name = sanitizeMediaName(url.searchParams.get('name') || '');
    if (!env.TRIALS) return json({ error: 'Storage unavailable' }, 503);
    const entry = await env.TRIALS.getWithMetadata(`${MEDIA_PREFIX}${name}`, 'arrayBuffer');
    if (!entry?.value) return new Response('Not found', { status: 404, headers: CORS_HEADERS });
    const contentType = entry.metadata?.contentType || 'image/png';
    const hasVersion = Boolean(url.searchParams.get('v'));
    const headers = {
      'Content-Type': contentType,
      'Content-Length': String(entry.value.byteLength),
      'Cache-Control': hasVersion ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      ...CORS_HEADERS,
    };
    return new Response(request.method === 'HEAD' ? null : entry.value, { status: 200, headers });
  }

  // ---------------- Admin Desk & Habitat API endpoints ----------------
  if (pathname === '/api/news/admin/login' && request.method === 'POST') {
    // SEC-06: IP lockout after 10 failed attempts/hour (matching /api/admin-unlock)
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const failDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${env.TRIAL_SALT || 'assetbench-news'}|${ip}`)));
    const failKey = `news-login-fail:${[...failDigest].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)}`;
    const fails = env.TRIALS ? Number(await env.TRIALS.get(failKey)) || 0 : 0;
    if (fails >= 10) return json({ ok: false, error: 'Too many login attempts. Try again in an hour.' }, 429);

    const body = await request.json().catch(() => ({}));
    const key = String(body?.key || body?.password || '').trim();
    const ok = await isAdminAuthorized(request, env, key);
    if (!ok) {
      if (env.TRIALS) await env.TRIALS.put(failKey, String(fails + 1), { expirationTtl: 3600 });
      return json({ ok: false, error: 'Invalid publishing desk key.' }, 401);
    }
    return json({ ok: true });
  }

  if (pathname === '/api/news/admin/media' && request.method === 'POST') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    if (!env.TRIALS) return json({ error: 'KV storage unavailable' }, 503);
    const rawType = (request.headers.get('Content-Type') || 'image/png').split(';')[0].trim().toLowerCase();
    const contentType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
    if (!ALLOWED_MEDIA_TYPES.has(contentType)) {
      return json({ error: `Unsupported image type: ${contentType}. Use PNG, JPEG, WebP or GIF.` }, 415);
    }
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return json({ error: 'Empty image payload.' }, 400);
    if (bytes.byteLength > MAX_MEDIA_BYTES) return json({ error: 'Image exceeds 24 MB limit.' }, 413);
    const name = sanitizeMediaName(url.searchParams.get('name') || `art-${Date.now().toString(36)}`);
    const updatedAt = Date.now();
    await env.TRIALS.put(`${MEDIA_PREFIX}${name}`, bytes, {
      metadata: { contentType, size: bytes.byteLength, updatedAt },
    });
    const mediaUrl = `/api/news/media?name=${encodeURIComponent(name)}&v=${updatedAt}`;
    return json({ ok: true, name, mediaUrl, contentType, size: bytes.byteLength }, 201);
  }

  if (pathname === '/api/news/admin/articles' && request.method === 'GET') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    const articles = sortArticlesDesc(await loadArticles(env));
    return json({ ok: true, count: articles.length, data: articles });
  }

  if (pathname === '/api/news/admin/articles' && request.method === 'POST') {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    const body = await request.json().catch(() => ({}));
    const rawText = String(body?.text ?? body?.body ?? '').trim();
    const title = String(body?.title || rawText.split(/\r?\n/)[0] || '').trim().slice(0, 220);
    if (!title) return json({ error: 'Title is required.' }, 400);

    const articles = await loadArticles(env);
    const replaceSlug = String(body?.replaceSlug || '').trim().toLowerCase();
    const replaceIdx = replaceSlug ? articles.findIndex((a) => a.slug.toLowerCase() === replaceSlug) : -1;

    let slug = replaceIdx !== -1 ? articles[replaceIdx].slug : slugify(body?.slug || title);
    if (replaceIdx === -1) {
      const baseSlug = slug;
      let n = 2;
      while (articles.some((a) => a.slug === slug)) {
        slug = `${baseSlug}-${n}`;
        n += 1;
      }
    }

    const nowIso = new Date().toISOString();
    const status = ['published', 'draft', 'scheduled', 'unpublished'].includes(body?.status)
      ? body.status
      : 'published';
    const parsedBlocks = sanitizeBlocks(body?.blocks);
    const blocks = parsedBlocks.length ? parsedBlocks : verbatimTextToBlocks(rawText);
    const rawSummary = String(body?.summary || body?.subtitle || '').trim();
    const summary = (rawSummary || rawText || title).slice(0, 600);
    const category = normalizeNewsCategorySlug(body?.category) || 'game-dev';
    const sourceUrl = sanitizeSourceUrl(body?.sourceUrl || body?.link);

    const record = {
      id: replaceIdx !== -1 ? articles[replaceIdx].id : `art-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      slug,
      title,
      subtitle: String(body?.subtitle || '').trim().slice(0, 400),
      summary,
      category,
      tags: Array.isArray(body?.tags)
        ? body.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
        : [],
      author: {
        name: String(body?.author?.name || 'Workbench Labs').trim().slice(0, 100),
        role: String(body?.author?.role || 'AssetBench.co.uk').trim().slice(0, 100),
        bio: String(body?.author?.bio || 'Editorial reporting from AssetBench Newsroom.').trim().slice(0, 400),
        handle: String(body?.author?.handle || '').trim().slice(0, 60),
      },
      heroImage: sanitizeImageUrl(body?.heroImage || body?.imageUrl),
      heroImageAlt: String(body?.heroImageAlt || title).trim().slice(0, 240),
      heroImageCaption: String(body?.heroImageCaption || '').trim().slice(0, 240),
      videoUrl: String(body?.videoUrl || '').trim().slice(0, 400),
      isVideoFeature: Boolean(body?.isVideoFeature || body?.videoUrl),
      sourceUrl,
      verbatim: Boolean(body?.verbatim || (!parsedBlocks.length && rawText)),
      featured: Boolean(body?.featured),
      breaking: Boolean(body?.breaking),
      status,
      publishedAt: status === 'published' ? (body?.publishedAt || nowIso) : null,
      scheduledAt: status === 'scheduled' ? (body?.scheduledAt || null) : null,
      updatedAt: nowIso,
      createdAt: replaceIdx !== -1 ? (articles[replaceIdx].createdAt || nowIso) : nowIso,
      readTimeMinutes: Number(body?.readTimeMinutes) || estimateReadTime(blocks, summary),
      blocks: blocks.length ? blocks : [{ type: 'paragraph', text: summary || title }],
      internalNotes: String(body?.internalNotes || '').trim().slice(0, 600),
    };

    if (replaceIdx !== -1) {
      articles[replaceIdx] = record;
    } else {
      articles.unshift(record);
      // 16 Dec 2026: was 100, which silently dropped the oldest stories (incl. editorial ones) as the wire posted; one KV value holds far more
      if (articles.length > 1000) articles.length = 1000;
    }
    await saveArticles(env, articles);
    return json({ ok: true, data: record, articleUrl: `${origin}/news/${record.slug}` }, replaceIdx !== -1 ? 200 : 201);
  }

  const adminIdMatch = pathname.match(/^\/api\/news\/admin\/articles\/([^/]+)$/);
  if (adminIdMatch) {
    if (!(await isAdminAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
    const id = decodeURIComponent(adminIdMatch[1]);
    const articles = await loadArticles(env);
    const idx = articles.findIndex((a) => a.id === id);
    if (idx === -1) return json({ error: 'Article not found.' }, 404);

    if (request.method === 'DELETE') {
      const [removed] = articles.splice(idx, 1);
      await saveArticles(env, articles);
      return json({ ok: true, deleted: removed.id });
    }

    if (request.method === 'PUT') {
      const body = await request.json().catch(() => ({}));
      const prev = articles[idx];
      const nowIso = new Date().toISOString();
      const nextStatus = ['published', 'draft', 'scheduled', 'unpublished'].includes(body?.status)
        ? body.status
        : prev.status;
      const nextBlocks =
        body?.blocks !== undefined
          ? sanitizeBlocks(body.blocks)
          : body?.text !== undefined
            ? verbatimTextToBlocks(body.text)
            : prev.blocks;
      const nextSummary = body?.summary !== undefined ? String(body.summary).trim().slice(0, 600) : prev.summary;

      const updated = {
        ...prev,
        title: body?.title !== undefined ? String(body.title).trim().slice(0, 220) || prev.title : prev.title,
        subtitle: body?.subtitle !== undefined ? String(body.subtitle).trim().slice(0, 400) : prev.subtitle,
        summary: nextSummary,
        category: normalizeNewsCategorySlug(body?.category) || prev.category,
        tags: Array.isArray(body?.tags)
          ? body.tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
          : prev.tags,
        heroImage: body?.heroImage !== undefined ? sanitizeImageUrl(body.heroImage) : prev.heroImage,
        heroImageAlt: body?.heroImageAlt !== undefined ? String(body.heroImageAlt).trim().slice(0, 240) : prev.heroImageAlt,
        heroImageCaption: body?.heroImageCaption !== undefined ? String(body.heroImageCaption).trim().slice(0, 240) : prev.heroImageCaption,
        videoUrl: body?.videoUrl !== undefined ? String(body.videoUrl).trim().slice(0, 400) : prev.videoUrl,
        isVideoFeature: body?.isVideoFeature !== undefined ? Boolean(body.isVideoFeature) : Boolean(prev.videoUrl),
        sourceUrl: body?.sourceUrl !== undefined || body?.link !== undefined
          ? sanitizeSourceUrl(body.sourceUrl ?? body.link)
          : (prev.sourceUrl || ''),
        featured: body?.featured !== undefined ? Boolean(body.featured) : prev.featured,
        breaking: body?.breaking !== undefined ? Boolean(body.breaking) : prev.breaking,
        status: nextStatus,
        publishedAt: nextStatus === 'published' ? (prev.publishedAt || nowIso) : prev.publishedAt,
        updatedAt: nowIso,
        blocks: nextBlocks.length ? nextBlocks : prev.blocks,
        readTimeMinutes: estimateReadTime(nextBlocks.length ? nextBlocks : prev.blocks, nextSummary),
      };

      articles[idx] = updated;
      await saveArticles(env, articles);
      return json({ ok: true, data: updated });
    }
  }

  // ---------------- Public Read endpoints ----------------
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const all = await loadArticles(env);
  const published = sortArticlesDesc(all.filter((a) => isArticlePublished(a)));

  if (pathname === '/api/news/categories') {
    const counts = {};
    for (const a of published) counts[a.category] = (counts[a.category] || 0) + 1;
    return json(
      {
        data: NEWS_CATEGORIES.map((c) => ({ ...c, articleCount: counts[c.slug] || 0 })),
      },
      200,
      'public, max-age=120'
    );
  }

  if (pathname === '/api/news/featured') {
    const limit = Math.max(1, Math.min(12, Number(url.searchParams.get('limit')) || 5));
    const list = published.filter((a) => a.featured);
    const chosen = (list.length ? list : published).slice(0, limit);
    return json({ data: chosen.map((a) => toPublicSummary(a, origin)) }, 200, 'public, max-age=60');
  }

  if (pathname === '/api/news/breaking') {
    const limit = Math.max(1, Math.min(20, Number(url.searchParams.get('limit')) || 12));
    const list = published.filter((a) => a.breaking);
    const chosen = (list.length ? list : published).slice(0, limit);
    return json({ data: chosen.map((a) => toPublicSummary(a, origin)) }, 200, 'public, max-age=60');
  }

  if (pathname === '/api/news') {
    const rawCategory = (url.searchParams.get('category') || '').trim();
    const category = normalizeNewsCategorySlug(rawCategory);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 24));

    let filtered = published;
    if (category && CATEGORY_MAP[category]) {
      filtered = filtered.filter((a) => a.category === category);
    }
    if (q) {
      filtered = filtered.filter((a) => {
        const hay = `${a.title} ${a.subtitle} ${a.summary} ${(a.tags || []).join(' ')} ${a.author?.name || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = filtered.slice((page - 1) * limit, page * limit);

    return json(
      {
        meta: {
          apiVersion: '1.0',
          publisher: 'AssetBench Newsroom',
          total,
          page,
          limit,
          totalPages,
          attributionRequired: true,
          republicationNotice: 'Headlines, summaries and links may be syndicated with attribution to AssetBench.co.uk.',
          rssUrl: `${origin}/news/rss.xml`,
        },
        data: slice.map((a) => toPublicSummary(a, origin)),
      },
      200,
      'public, max-age=60'
    );
  }

  const slugMatch = pathname.match(/^\/api\/news\/([a-z0-9-]+)$/i);
  if (slugMatch) {
    const slug = decodeURIComponent(slugMatch[1]).toLowerCase();
    const article = published.find((a) => a.slug.toLowerCase() === slug);
    if (!article) return json({ error: 'Article not found.' }, 404);
    return json({ data: toEditorialFull(article, published, origin) }, 200, 'public, max-age=60');
  }

  return json({ error: 'Not found' }, 404);
}

/**
 * Resolves legacy Newsroom category URLs to their permanent 301 redirect target.
 * Handles `/news/category/<old>`, `/news/<old>`, and `/news?category=<old>`.
 */
export function resolveNewsCategoryRedirect(url) {
  const cleanPath = url.pathname.replace(/\/+$/, '') || '/';
  const catPathMatch = cleanPath.match(/^\/news\/category\/([^/]+)$/i);
  if (catPathMatch) {
    const raw = decodeURIComponent(catPathMatch[1]).toLowerCase();
    const mapped = LEGACY_CATEGORY_SLUGS[raw];
    if (mapped) {
      const target = new URL(`/news/category/${mapped}`, url.origin);
      target.search = url.search;
      return target.toString();
    }
  }

  const directMatch = cleanPath.match(/^\/news\/([^/]+)$/i);
  if (directMatch) {
    const raw = decodeURIComponent(directMatch[1]).toLowerCase();
    const mapped = LEGACY_CATEGORY_SLUGS[raw];
    if (mapped) {
      const target = new URL(`/news/category/${mapped}`, url.origin);
      target.search = url.search;
      return target.toString();
    }
  }

  if (cleanPath === '/news') {
    const paramKey = url.searchParams.has('category') ? 'category' : (url.searchParams.has('cat') ? 'cat' : null);
    if (paramKey) {
      const raw = (url.searchParams.get(paramKey) || '').trim().toLowerCase();
      const mapped = LEGACY_CATEGORY_SLUGS[raw];
      if (mapped) {
        const target = new URL(url.toString());
        target.searchParams.set(paramKey, mapped);
        return target.toString();
      }
    }
  }

  return null;
}

/**
 * Serves static /news/* assets (images, prerendered SEO HTML) if present,
 * otherwise serves dist/news.html so newly published KV articles & Desk subviews
 * work on direct reload without a redeploy.
 */
export async function serveNews(request, env, url) {
  const pathname = url.pathname;
  if (pathname === '/news/rss.xml' || pathname === '/rss.xml') {
    return handleNewsRss(request, env, url);
  }
  const redirectTarget = resolveNewsCategoryRedirect(url);
  if (redirectTarget) {
    return Response.redirect(redirectTarget, 301);
  }
  const direct = await env.ASSETS.fetch(request);
  if (direct.status !== 404) return direct;
  // Serve SPA shell for /news/:slug, /news/category/:slug, /news/assetbench, /news/api-docs, /news/desk
  const fallbackUrl = new URL('/news.html', url.origin);
  return env.ASSETS.fetch(new Request(fallbackUrl, { method: 'GET', headers: request.headers }));
}
