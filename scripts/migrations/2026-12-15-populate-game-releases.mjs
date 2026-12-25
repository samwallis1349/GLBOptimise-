#!/usr/bin/env node
/**
 * Reversible data script: 2026-12-15-populate-game-releases
 *
 * Populates the AssetBench Newsroom `releases` category in Cloudflare KV
 * (`TRIALS`, key `newsroom:articles`) with editorial release dispatches for all
 * 12 verified free & open-source games published on `/games`.
 *
 * Idempotent & reversible:
 *   - Uses deterministic IDs (`art-release-<game.slug>`) so re-running `--up`
 *     updates in place without duplicating entries.
 *   - `--down` removes only `art-release-*` entries, leaving all other newsroom
 *     articles completely untouched.
 *
 * Usage:
 *   node scripts/migrations/2026-12-15-populate-game-releases.mjs --dry-run
 *   node scripts/migrations/2026-12-15-populate-game-releases.mjs --up
 *   node scripts/migrations/2026-12-15-populate-game-releases.mjs --down
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURATED_GAMES } from '../../src/pages/games/royaltyFreeCatalog.js';

const WRANGLER_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '../../node_modules/wrangler/bin/wrangler.js');
const ARTICLES_KV_KEY = 'newsroom:articles';
const SITE_ORIGIN = 'https://www.assetbench.co.uk';

const PLATFORM_LABELS = {
  WINDOWS: 'Windows',
  MACOS: 'macOS',
  LINUX: 'Linux',
  ANDROID: 'Android',
  WEB: 'Web',
};

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (!n) return 'External build';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.round(n / 1e3)} KB`;
}

function descriptionToBlocks(game, platformsText, gameUrl) {
  const blocks = [];
  const lines = String(game.description || '').split(/\r?\n/);
  const bullets = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      blocks.push({ type: 'heading', level: 2, text: line.slice(3).trim() });
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      bullets.push(line.slice(2).replace(/\*\*/g, '').trim());
    } else {
      blocks.push({ type: 'paragraph', text: line.replace(/\*\*/g, '').trim() });
    }
  }

  if (bullets.length) {
    blocks.push({ type: 'heading', level: 2, text: 'Release Highlights' });
    for (const b of bullets) {
      blocks.push({ type: 'paragraph', text: `• ${b}` });
    }
  }

  blocks.push({
    type: 'callout',
    title: `Free Download · v${game.version} (${game.license || 'Open Source'})`,
    text: `Available now for ${platformsText} (${fmtSize(game.sizeBytes)}) — built with ${game.engine}. System requirements: ${game.sysReqs} Visit ${gameUrl} to download verified builds with zero account required.`,
  });

  return blocks;
}

export function buildGameReleaseArticles(games = CURATED_GAMES, baseIso = '2026-12-15T15:00:00.000Z') {
  const baseMs = Date.parse(baseIso);
  return games.map((g, idx) => {
    const studioSlug = g.studio?.studioSlug || 'studio';
    const studioName = g.studio?.studioName || 'Indie Studio';
    const platformsText = (g.platforms || []).map((p) => PLATFORM_LABELS[p] || p).join(', ');
    const gameUrl = `${SITE_ORIGIN}/games/${studioSlug}/${g.slug}`;
    // Space timestamps smoothly across recent days so flagship featured titles lead the Releases tab
    const pubIso = new Date(baseMs - idx * 6 * 3600 * 1000).toISOString();
    const tags = [...new Set([g.genre, ...(g.tags || []).slice(0, 4), 'Free Game'])].filter(Boolean).slice(0, 8);

    return {
      id: `art-release-${g.slug}`,
      slug: `release-${g.slug}`,
      title: `${g.title} v${g.version} — Free ${g.genre} Release on AssetBench Games`,
      subtitle: g.pitch,
      summary: `${g.pitch} Free verified ${platformsText} release (${g.license || 'Open Source'}) from ${studioName}.`,
      category: 'releases',
      tags,
      author: {
        name: studioName,
        role: 'AssetBench Games · Verified Studio',
        bio: `${studioName} publishes verified free & open-source game builds on AssetBench Games.`,
        handle: '',
      },
      heroImage: g.coverUrl,
      heroImageAlt: `${g.title} cover art`,
      heroImageCaption: `${g.title} v${g.version} (${g.engine}) — Free ${platformsText} release on AssetBench Games.`,
      videoUrl: '',
      isVideoFeature: false,
      sourceUrl: gameUrl,
      verbatim: false,
      featured: false,
      breaking: false,
      status: 'published',
      publishedAt: pubIso,
      scheduledAt: null,
      updatedAt: pubIso,
      createdAt: pubIso,
      readTimeMinutes: 2,
      blocks: descriptionToBlocks(g, platformsText, gameUrl),
      internalNotes: `Auto-seeded from CURATED_GAMES (${g.id}).`,
    };
  });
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
  const raw = runWrangler(args);
  return raw ? JSON.parse(raw) : [];
}

function kvPutJson(key, value, { remote = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-rel-seed-'));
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

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDown = args.has('--down');
  const isUp = args.has('--up');
  const dryRun = args.has('--dry-run') || (!isUp && !isDown);
  const remote = !args.has('--local');

  const current = kvGetJson(ARTICLES_KV_KEY, { remote });
  if (!Array.isArray(current)) throw new Error('newsroom:articles is not an array');

  if (isDown) {
    const kept = current.filter((a) => !String(a?.id || '').startsWith('art-release-'));
    const removed = current.length - kept.length;
    if (!dryRun && removed > 0) kvPutJson(ARTICLES_KV_KEY, kept, { remote });
    console.log(JSON.stringify({ direction: 'down', dryRun, removed, totalAfter: kept.length }, null, 2));
    return;
  }

  const releaseArticles = buildGameReleaseArticles(CURATED_GAMES);
  const releaseIds = new Set(releaseArticles.map((a) => a.id));
  const nonRelease = current.filter((a) => !releaseIds.has(a?.id));
  const next = [...releaseArticles, ...nonRelease];
  if (next.length > 100) next.length = 100;

  if (!dryRun) kvPutJson(ARTICLES_KV_KEY, next, { remote });

  console.log(JSON.stringify({
    direction: 'up',
    dryRun,
    addedOrUpdated: releaseArticles.length,
    totalBefore: current.length,
    totalAfter: next.length,
    releases: releaseArticles.map((a) => ({ slug: a.slug, title: a.title, sourceUrl: a.sourceUrl })),
  }, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
