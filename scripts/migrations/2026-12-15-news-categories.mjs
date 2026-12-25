#!/usr/bin/env node
/**
 * Reversible migration: 2026-12-15-news-categories
 *
 * Updates stored AssetBench Newsroom posts in Cloudflare KV (`TRIALS`, key `newsroom:articles`):
 *   - `game-development` -> `game-dev`
 *   - `indie-dev`        -> `game-dev`
 *   - `browser-threejs`  -> `web-games`
 *
 * Never modifies any post field other than `category`.
 * Persists a per-article rollback map (`id -> originalCategory`) in KV under
 * `newsroom:migration:2026-12-15-news-categories:rollback` so `--down` restores
 * merged `indie-dev` vs `game-development` posts losslessly.
 *
 * Usage:
 *   node scripts/migrations/2026-12-15-news-categories.mjs --dry-run
 *   node scripts/migrations/2026-12-15-news-categories.mjs --up
 *   node scripts/migrations/2026-12-15-news-categories.mjs --down
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRANGLER_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '../../node_modules/wrangler/bin/wrangler.js');

export const MIGRATION_ID = '2026-12-15-news-categories';
export const ARTICLES_KV_KEY = 'newsroom:articles';
export const ROLLBACK_KV_KEY = `newsroom:migration:${MIGRATION_ID}:rollback`;

export const CATEGORY_MIGRATION_MAP = Object.freeze({
  'game-development': 'game-dev',
  'indie-dev': 'game-dev',
  'browser-threejs': 'web-games',
});

/**
 * Pure forward transform: updates only `article.category` for matching legacy slugs.
 * Returns `{ articles, rollbackMap, moved, countsAfter }` without mutating input objects.
 */
export function migrateArticlesUp(articles) {
  const rollbackMap = {};
  const moved = {
    'game-development->game-dev': 0,
    'indie-dev->game-dev': 0,
    'browser-threejs->web-games': 0,
  };
  const countsBefore = {};
  const countsAfter = {};

  const nextArticles = articles.map((article) => {
    const prevCat = article?.category;
    if (prevCat) countsBefore[prevCat] = (countsBefore[prevCat] || 0) + 1;
    const nextCat = CATEGORY_MIGRATION_MAP[prevCat];
    if (nextCat && nextCat !== prevCat) {
      if (article?.id) rollbackMap[article.id] = prevCat;
      const moveKey = `${prevCat}->${nextCat}`;
      moved[moveKey] = (moved[moveKey] || 0) + 1;
      countsAfter[nextCat] = (countsAfter[nextCat] || 0) + 1;
      return { ...article, category: nextCat };
    }
    if (prevCat) countsAfter[prevCat] = (countsAfter[prevCat] || 0) + 1;
    return article;
  });

  return { articles: nextArticles, rollbackMap, moved, countsBefore, countsAfter };
}

/**
 * Pure reverse transform: restores each article's original `category` from `rollbackMap`.
 * Never modifies any post field other than `category`.
 */
export function migrateArticlesDown(articles, rollbackMap = {}) {
  const restored = {};
  const nextArticles = articles.map((article) => {
    const originalCat = article?.id ? rollbackMap[article.id] : undefined;
    if (originalCat && originalCat !== article.category) {
      const key = `${article.category}->${originalCat}`;
      restored[key] = (restored[key] || 0) + 1;
      return { ...article, category: originalCat };
    }
    return article;
  });
  return { articles: nextArticles, restored };
}

function runWrangler(args) {
  return execFileSync(process.execPath, [WRANGLER_BIN, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function kvGetJson(key, { remote = true } = {}) {
  const args = ['kv', 'key', 'get', '--binding=TRIALS', '--env='];
  if (remote) args.push('--remote');
  args.push(key);
  try {
    const raw = runWrangler(args);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    const msg = `${err?.stderr || ''} ${err?.stdout || ''} ${err?.message || ''}`;
    if (/key not found|404:\s*Not Found|code:\s*10009/i.test(msg)) return null;
    throw err;
  }
}

function kvPutJson(key, value, { remote = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-news-mig-'));
  const filePath = join(dir, 'payload.json');
  try {
    writeFileSync(filePath, JSON.stringify(value), 'utf8');
    const args = ['kv', 'key', 'put', '--binding=TRIALS', '--env='];
    if (remote) args.push('--remote');
    args.push(key, '--path', filePath);
    runWrangler(args);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function kvDelete(key, { remote = true } = {}) {
  const args = ['kv', 'key', 'delete', '--binding=TRIALS', '--env='];
  if (remote) args.push('--remote');
  args.push(key);
  runWrangler(args);
}

function summarizeByStatus(articles) {
  const published = {};
  const draft = {};
  for (const a of articles) {
    const target = a.status === 'published' ? published : draft;
    target[a.category] = (target[a.category] || 0) + 1;
  }
  return { total: articles.length, published, draft };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDown = args.has('--down');
  const isUp = args.has('--up');
  const dryRun = args.has('--dry-run') || (!isUp && !isDown);
  const remote = !args.has('--local');

  const current = kvGetJson(ARTICLES_KV_KEY, { remote });
  if (!Array.isArray(current)) {
    console.log(JSON.stringify({ migration: MIGRATION_ID, status: 'skipped', reason: 'No newsroom:articles array in KV yet.' }, null, 2));
    return;
  }

  if (isDown) {
    const rollbackPayload = kvGetJson(ROLLBACK_KV_KEY, { remote });
    const rollbackMap = rollbackPayload?.rollbackMap || rollbackPayload;
    if (!rollbackMap || typeof rollbackMap !== 'object' || !Object.keys(rollbackMap).length) {
      throw new Error(`Rollback map not found in KV at ${ROLLBACK_KV_KEY}.`);
    }
    const { articles: restoredArticles, restored } = migrateArticlesDown(current, rollbackMap);
    if (!dryRun) {
      kvPutJson(ARTICLES_KV_KEY, restoredArticles, { remote });
      kvDelete(ROLLBACK_KV_KEY, { remote });
    }
    console.log(JSON.stringify({
      migration: MIGRATION_ID,
      direction: 'down',
      dryRun,
      restored,
      after: summarizeByStatus(restoredArticles),
    }, null, 2));
    return;
  }

  const result = migrateArticlesUp(current);
  const movedTotal = Object.values(result.moved).reduce((s, n) => s + n, 0);

  if (!dryRun && movedTotal > 0) {
    // Preserve an earlier rollback map if one already exists (idempotent safety)
    const existingRollback = kvGetJson(ROLLBACK_KV_KEY, { remote });
    const mergedRollbackMap = {
      ...(existingRollback?.rollbackMap || {}),
      ...result.rollbackMap,
    };
    kvPutJson(
      ROLLBACK_KV_KEY,
      {
        migration: MIGRATION_ID,
        createdAt: existingRollback?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rollbackMap: mergedRollbackMap,
      },
      { remote }
    );
    kvPutJson(ARTICLES_KV_KEY, result.articles, { remote });
  }

  console.log(JSON.stringify({
    migration: MIGRATION_ID,
    direction: 'up',
    dryRun,
    movedTotal,
    moved: result.moved,
    before: summarizeByStatus(current),
    after: summarizeByStatus(result.articles),
  }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
