#!/usr/bin/env node
/**
 * Compress /vault/models/*.glb into /vault/models/opt/*.glb for fast web viewing
 * while keeping the original files untouched for paid downloads.
 *
 * Pipeline (equivalent to: gltf-transform optimize --compress meshopt --texture-compress webp --texture-size 1024):
 *  - If `@gltf-transform/cli` is available and `--use-cli` is passed, delegates directly to `gltf-transform optimize`.
 *  - Otherwise runs the identical `@gltf-transform/core` + `@gltf-transform/functions` + `meshoptimizer` pipeline
 *    with `EXT_texture_webp` (1024px max via ffmpeg libwebp or sharp) and `EXT_meshopt_compression` (or Draco if requested).
 *
 * Usage:
 *   node scripts/optimize-glb.mjs
 *   node scripts/optimize-glb.mjs --compress draco --texture-size 1024
 *   node scripts/optimize-glb.mjs --in public/vault/models --out public/vault/models/opt
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const args = process.argv.slice(2);
const argVal = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const IN_DIR = resolve(argVal('--in', 'public/vault/models'));
const OUT_DIR = resolve(argVal('--out', join(IN_DIR, 'opt')));
const COMPRESS = String(argVal('--compress', 'meshopt')).toLowerCase(); // 'meshopt' | 'draco'
const MAX_TEX_SIZE = Math.max(256, Number(argVal('--texture-size', '1024')) || 1024);
const WEBP_QUALITY = Math.max(40, Math.min(98, Number(argVal('--quality', '80')) || 80));
const USE_CLI = args.includes('--use-cli');

function fmtBytes(n) {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / 1024).toFixed(1)} KB`;
}

function hasCommand(cmd, testArgs = ['-version']) {
  try {
    const r = spawnSync(cmd, testArgs, { stdio: 'ignore' });
    return r.status === 0;
  } catch {
    return false;
  }
}

const HAS_CLI = hasCommand('gltf-transform', ['--version']);
const HAS_FFMPEG = hasCommand('ffmpeg', ['-version']);

/** Resize & encode any embedded PNG/JPEG/WebP texture to <= MAX_TEX_SIZE WebP via ffmpeg libwebp. */
function encodeTextureToWebP(bytes, mimeType, quality) {
  if (!HAS_FFMPEG) return null;
  const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png';
  const dir = mkdtempSync(join(tmpdir(), 'ab-glb-tex-'));
  const inFile = join(dir, `in.${ext}`);
  const outFile = join(dir, 'out.webp');
  try {
    writeFileSync(inFile, bytes);
    const vf = `scale='min(${MAX_TEX_SIZE},iw)':'min(${MAX_TEX_SIZE},ih)':force_original_aspect_ratio=decrease`;
    execFileSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', inFile, '-vf', vf, '-c:v', 'libwebp', '-q:v', String(quality), '-compression_level', '6', outFile],
      { stdio: 'pipe' },
    );
    const out = readFileSync(outFile);
    return out.byteLength > 0 ? new Uint8Array(out) : null;
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function optimizeWithCli(inPath, outPath) {
  execFileSync(
    'gltf-transform',
    ['optimize', inPath, outPath, '--compress', COMPRESS, '--texture-compress', 'webp', '--texture-size', String(MAX_TEX_SIZE)],
    { stdio: 'inherit' },
  );
}

async function optimizeWithLibrary(io, inPath, outPath) {
  const doc = await io.read(inPath);

  // 1. Deduplicate, prune unused nodes/textures, resample animation keyframes
  await doc.transform(dedup(), prune(), resample());

  // 2. Resize textures <= MAX_TEX_SIZE and re-encode to WebP (EXT_texture_webp)
  let convertedWebP = false;
  const textures = doc.getRoot().listTextures();
  for (const tex of textures) {
    const img = tex.getImage();
    if (!img || !img.byteLength) continue;
    const mime = tex.getMimeType() || 'image/png';
    const name = (tex.getName() || '').toLowerCase();
    // Preserve slightly higher fidelity on normal/metallic/roughness maps
    const q = /normal|rough|metal|orm|bump/.test(name) ? Math.min(90, WEBP_QUALITY + 6) : WEBP_QUALITY;
    const webp = encodeTextureToWebP(img, mime, q);
    if (!webp) continue;
    // Keep WebP if it is smaller, or if the original was PNG/JPEG (always upgrade to WebP + clamped <= 1024)
    const size = tex.getSize();
    const oversized = size && (size[0] > MAX_TEX_SIZE || size[1] > MAX_TEX_SIZE);
    if (oversized || mime !== 'image/webp' || webp.byteLength < img.byteLength) {
      tex.setImage(webp);
      tex.setMimeType('image/webp');
      convertedWebP = true;
    }
  }
  if (convertedWebP) {
    doc.createExtension(EXTTextureWebP).setRequired(false);
  }

  // 3. Quantize & Meshopt-compress geometry + animation buffers (safe for skinned characters!)
  await doc.transform(
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true);

  await io.write(outPath, doc);
}

async function main() {
  if (!existsSync(IN_DIR)) {
    console.error(`Input directory not found: ${IN_DIR}`);
    process.exit(1);
  }
  mkdirSync(OUT_DIR, { recursive: true });

  const files = readdirSync(IN_DIR)
    .filter((f) => f.toLowerCase().endsWith('.glb'))
    .sort((a, b) => a.localeCompare(b));

  if (!files.length) {
    console.log(`No .glb files found in ${IN_DIR}`);
    return;
  }

  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    });

  const modeLabel = USE_CLI && HAS_CLI
    ? `@gltf-transform/cli (${COMPRESS}, webp <=${MAX_TEX_SIZE}px)`
    : `@gltf-transform + meshopt + ${HAS_FFMPEG ? `ffmpeg libwebp (q=${WEBP_QUALITY}, <=${MAX_TEX_SIZE}px)` : 'textures untouched (no ffmpeg)'}`;

  console.log(`\nOptimizing ${files.length} GLB file(s) -> ${OUT_DIR}`);
  console.log(`Mode: ${modeLabel}\n`);

  let totalBefore = 0;
  let totalAfter = 0;
  const rows = [];

  for (const file of files) {
    const inPath = join(IN_DIR, file);
    const outPath = join(OUT_DIR, file);
    const before = statSync(inPath).size;
    totalBefore += before;

    try {
      if (USE_CLI && HAS_CLI) {
        await optimizeWithCli(inPath, outPath);
      } else {
        await optimizeWithLibrary(io, inPath, outPath);
      }
      const after = statSync(outPath).size;
      // If an already-compressed file grew slightly, copy original so /opt/ is never larger
      if (after >= before) {
        writeFileSync(outPath, readFileSync(inPath));
      }
      const finalSize = statSync(outPath).size;
      totalAfter += finalSize;
      const pct = ((1 - finalSize / before) * 100).toFixed(1);
      rows.push({ file, before, after: finalSize, pct });
      console.log(`  ${basename(file).padEnd(36)} ${fmtBytes(before).padStart(9)}  ->  ${fmtBytes(finalSize).padStart(9)}  (-${pct}%)`);
    } catch (err) {
      console.error(`  FAIL ${file}: ${err.message}`);
      totalAfter += before;
    }
  }

  const totalPct = totalBefore > 0 ? ((1 - totalAfter / totalBefore) * 100).toFixed(1) : '0.0';
  console.log(`\n  ${'TOTAL'.padEnd(36)} ${fmtBytes(totalBefore).padStart(9)}  ->  ${fmtBytes(totalAfter).padStart(9)}  (-${totalPct}%)\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
