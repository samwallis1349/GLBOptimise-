import { authorised } from './vault.js';
import { sha256, stripe, licenceForSession } from './stripe.js';
import { DESKTOP_EDITIONS, getDesktopEdition } from '../src/shared/config/desktopCatalog.js';

/**
 * AssetBench Windows Desktop Editions — Release, Update & Verified Installer API
 *
 *   GET  /api/desktop/catalog                        -> merged desktop catalog with live built releases
 *   GET  /api/desktop/updates?tool=<id>&version=<v>  -> central update check + SHA-256 + changelog
 *   GET  /api/desktop/download?tool=<id>&session_id= -> verified installer download (after Stripe checkout)
 *   POST /api/desktop/download { tool, license_key } -> verified installer download / re-download for key holders
 *   PUT  /api/desktop/release?tool=<id>&version=<v>&sha256=<h>&filename=<f> (Admin Bearer) -> upload installer to R2
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-AssetBench-License',
};

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS, ...extra },
  });

const ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
const RELEASE_KEY = (toolId) => `desktop_release:${toolId}`;
const R2_KEY = (toolId, fileName) => `desktop/${toolId}/${fileName}`;

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function getRelease(env, toolId) {
  if (!env.TRIALS) return null;
  try {
    return await env.TRIALS.get(RELEASE_KEY(toolId), 'json');
  } catch {
    return null;
  }
}

async function verifyDesktopAccess(env, { toolId, licenseKey, sessionId }) {
  if (!env.TRIALS) return { ok: false, error: 'Licence store unavailable.' };

  if (licenseKey) {
    const cleanKey = String(licenseKey).trim().toUpperCase();
    const hash = await sha256(cleanKey);
    const rec = await env.TRIALS.get(`lic:${hash}`, 'json');
    if (!rec) return { ok: false, error: 'Licence key not recognised.' };
    if (rec.status !== 'active') return { ok: false, error: 'This licence key is no longer active.' };
    if (rec.plan !== 'desktop') return { ok: false, error: 'This key is not a Windows Desktop Edition licence.' };
    if (rec.tool !== toolId) return { ok: false, error: `This licence key is for ${rec.tool}, not ${toolId}.` };
    return { ok: true, key: cleanKey, record: rec };
  }

  if (sessionId && SESSION_RE.test(sessionId)) {
    const kept = await env.TRIALS.get(`licsession:${sessionId}`, 'json');
    if (kept?.key) {
      return verifyDesktopAccess(env, { toolId, licenseKey: kept.key });
    }
    if (env.STRIPE_SECRET_KEY) {
      try {
        const session = await stripe(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
        if (session?.payment_status === 'paid' || session?.payment_status === 'no_payment_required') {
          const { key, record } = await licenceForSession(env, session);
          if (record.plan === 'desktop' && record.tool === toolId && record.status === 'active') {
            return { ok: true, key, record };
          }
        }
      } catch { /* fall through */ }
    }
  }

  return { ok: false, error: 'A valid Windows Edition licence key for this tool is required to download the installer.' };
}

export async function handleDesktopApi(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const path = url.pathname;

  // ── 1. Public Catalog with live release metadata ──
  if (path === '/api/desktop/catalog' && request.method === 'GET') {
    const items = await Promise.all(
      DESKTOP_EDITIONS.map(async (ed) => {
        const rel = await getRelease(env, ed.toolId);
        if (rel?.r2Key && ed.status !== 'withdrawn') {
          return {
            ...ed,
            status: 'available',
            version: rel.version || ed.version,
            downloadSize: rel.downloadSize || ed.downloadSize,
            fileName: rel.fileName || ed.fileName,
            sha256: rel.sha256 || ed.sha256 || null,
            releaseNotes: rel.releaseNotes || ed.releaseNotes || '',
            publishedAt: rel.publishedAt || null,
            installerReady: true,
          };
        }
        return { ...ed, installerReady: ed.status === 'available' };
      })
    );
    return json({ ok: true, editions: items });
  }

  // ── 2. Central Desktop Update Server ──
  if (path === '/api/desktop/updates' && request.method === 'GET') {
    const toolId = String(url.searchParams.get('tool') || '').trim();
    const currentVersion = String(url.searchParams.get('version') || '0.0.0').trim();
    if (!ID_RE.test(toolId)) return json({ ok: false, error: 'Invalid tool id.' }, 400);

    const ed = getDesktopEdition(toolId);
    const rel = await getRelease(env, toolId);
    const latestVersion = rel?.version || ed?.version || '1.0.0';
    const available = Boolean(rel?.r2Key && compareSemver(latestVersion, currentVersion) > 0);
    const origin = env.SITE_URL || 'https://www.assetbench.co.uk';

    return json({
      ok: true,
      toolId,
      currentVersion,
      latestVersion,
      available,
      releaseNotes: rel?.releaseNotes || ed?.releaseNotes || '',
      sha256: rel?.sha256 || null,
      bytes: rel?.bytes || null,
      fileName: rel?.fileName || ed?.fileName || null,
      publishedAt: rel?.publishedAt || null,
      downloadUrl: rel?.r2Key ? `${origin}/api/desktop/download?tool=${encodeURIComponent(toolId)}` : null,
    });
  }

  // ── 3. Verified Windows Installer Download (Buyer or Updater) ──
  if (path === '/api/desktop/download' && (request.method === 'GET' || request.method === 'POST')) {
    let toolId = String(url.searchParams.get('tool') || '').trim();
    let sessionId = String(url.searchParams.get('session_id') || '').trim();
    let licenseKey = request.headers.get('X-AssetBench-License') || String(url.searchParams.get('license_key') || '').trim();

    if (request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      toolId = String(body.tool || toolId || '').trim();
      licenseKey = String(body.license_key || licenseKey || '').trim();
      sessionId = String(body.session_id || sessionId || '').trim();
    }

    if (!ID_RE.test(toolId)) return json({ ok: false, error: 'Invalid tool id.' }, 400);
    const auth = await verifyDesktopAccess(env, { toolId, licenseKey, sessionId });
    if (!auth.ok) return json({ ok: false, error: auth.error }, 403);

    const rel = await getRelease(env, toolId);
    if (!rel?.r2Key || !env.PACKS) {
      return json({ ok: false, error: 'The Windows installer package is not uploaded yet.' }, 404);
    }

    const obj = await env.PACKS.get(rel.r2Key);
    if (!obj) return json({ ok: false, error: 'Installer binary not found in storage.' }, 404);

    const fileName = String(rel.fileName || `AssetBench-${toolId}-Setup.exe`).replace(/[^a-zA-Z0-9._-]/g, '-');
    return new Response(obj.body, {
      status: 200,
      headers: {
        ...CORS,
        'Content-Type': 'application/vnd.microsoft.portable-executable',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(obj.size),
        'Cache-Control': 'private, no-store',
        ...(rel.sha256 ? { 'X-Content-SHA256': rel.sha256 } : {}),
      },
    });
  }

  // ── 4. Admin Release Publisher (PUT installer binary to R2 + publish update metadata to KV) ──
  if (path === '/api/desktop/release' && request.method === 'PUT') {
    if (!(await authorised(request, env))) return json({ ok: false, error: 'Unauthorized' }, 401);
    if (!env.PACKS || !env.TRIALS) return json({ ok: false, error: 'PACKS or TRIALS binding missing.' }, 503);

    const toolId = String(url.searchParams.get('tool') || '').trim();
    const version = String(url.searchParams.get('version') || '1.0.0').trim();
    const sha256Hex = String(url.searchParams.get('sha256') || '').trim().toLowerCase();
    const fileName = String(url.searchParams.get('filename') || `AssetBench-${toolId}-Setup-${version}.exe`).replace(/[^a-zA-Z0-9._-]/g, '-');
    const releaseNotes = String(url.searchParams.get('notes') || '').trim();

    if (!ID_RE.test(toolId)) return json({ ok: false, error: 'Invalid tool id.' }, 400);
    if (!/^[a-f0-9]{64}$/.test(sha256Hex)) return json({ ok: false, error: 'Valid 64-char sha256 query parameter is required.' }, 400);

    const r2Key = R2_KEY(toolId, fileName);
    const obj = await env.PACKS.put(r2Key, request.body, {
      httpMetadata: { contentType: 'application/vnd.microsoft.portable-executable' },
      customMetadata: { toolId, version, sha256: sha256Hex },
    });
    const bytes = obj?.size ?? Number(request.headers.get('Content-Length') || 0);
    const meta = {
      toolId,
      version,
      fileName,
      r2Key,
      bytes,
      downloadSize: `${(bytes / (1024 * 1024)).toFixed(1)} MB`,
      sha256: sha256Hex,
      releaseNotes: releaseNotes || `AssetBench ${toolId} Windows Edition v${version}.`,
      publishedAt: new Date().toISOString(),
    };
    await env.TRIALS.put(RELEASE_KEY(toolId), JSON.stringify(meta));
    return json({ ok: true, release: meta });
  }

  return json({ ok: false, error: 'Unknown desktop endpoint.' }, 404);
}
