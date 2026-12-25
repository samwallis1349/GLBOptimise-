import { build as buildInstaller } from 'electron-builder';
import sharp from 'sharp';
import crypto from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS } from '../src/shared/config/tools.js';
import { getDesktopEdition, desktopCheckoutUrl, DESKTOP_EDITIONS } from '../src/shared/config/desktopCatalog.js';
import { buildToolBundle, root } from '../scripts/lib/tool-bundle.mjs';

/**
 * AssetBench Reusable Windows Desktop Builder
 *
 * Usage:
 *   npm run build -- iso-scene-builder              # build Isometric World Animator installer
 *   npm run build -- iso-scene-builder --keep       # also keep win-unpacked/ for testing
 *   npm run build -- --all                          # build every edition listed in desktopCatalog.js
 *
 * Outputs:
 *   desktop/release/AssetBench-<Name>-Setup-<version>.exe
 *   desktop/release/manifest.json   (exact byte size + SHA-256 checksum for R2 upload & updater)
 */

const here = path.dirname(fileURLToPath(import.meta.url));
// Outside OneDrive so file sync never locks electron-builder mid-rename.
const staging = path.join(os.tmpdir(), 'assetbench-desktop-build');
const webStaging = path.join(root, '.tmp-desktop-web');
const release = path.join(here, 'release');
const SITE = 'https://www.assetbench.co.uk';

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const ids = args.includes('--all')
  ? DESKTOP_EDITIONS.map((e) => e.toolId)
  : args.filter((arg) => !arg.startsWith('--'));
if (!ids.length) throw new Error('Name the tool(s) to build (e.g. iso-scene-builder) or pass --all.');

const jobs = ids.map((id) => {
  const tool = TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`Unknown tool "${id}".`);
  const edition = getDesktopEdition(id);
  if (!edition) throw new Error(`Tool "${id}" is not eligible for Windows Desktop packaging.`);
  return { tool, edition };
});

for (const dir of [staging, webStaging]) if (existsSync(dir)) await fs.rm(dir, { recursive: true, force: true });
await fs.mkdir(release, { recursive: true });

const icon = path.join(staging, 'icon.png');
await fs.mkdir(staging, { recursive: true });
await fs.writeFile(path.join(staging, 'package.json'), '{ "private": true }\n');
await sharp(path.join(root, 'public', 'branding', 'asset-bench-logo-1024.png')).resize(512, 512).png().toFile(icon);

const manifestPath = path.join(release, 'manifest.json');
let manifest = {};
if (existsSync(manifestPath)) {
  try { manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { manifest = {}; }
}

const electronVersion = JSON.parse(await fs.readFile(path.join(here, 'node_modules', 'electron', 'package.json'), 'utf8')).version;

try {
  for (const [i, { tool, edition }] of jobs.entries()) {
    const version = edition.version || '1.0.0';
    const desktopName = edition.desktopName || tool.name;
    console.log(`[${i + 1}/${jobs.length}] Building ${desktopName} — Windows Edition v${version}`);
    const appDir = path.join(staging, tool.id, 'app');
    const dist = await buildToolBundle(tool, path.join(webStaging, tool.id), { desktop: true, desktopName });

    await fs.cp(path.join(here, 'app'), appDir, { recursive: true });
    await fs.cp(dist, path.join(appDir, 'tool'), { recursive: true });
    await fs.writeFile(path.join(appDir, 'tool.json'), JSON.stringify({
      id: tool.id,
      name: tool.name,
      desktopName,
      version,
      category: edition.category,
      buyUrl: `${SITE}${desktopCheckoutUrl(tool.id, tool.route)}`,
      recoveryUrl: `${SITE}/keys`,
      licenseApiBase: `${SITE}/api/licenses`,
      updateApi: `${SITE}/api/desktop/updates`,
    }, null, 2));
    await fs.writeFile(path.join(appDir, 'package.json'), JSON.stringify({
      name: `assetbench-${tool.id}-desktop`,
      productName: `AssetBench ${desktopName}`,
      version,
      description: edition.shortDesc || tool.description,
      author: 'AssetBench',
      main: 'main.cjs',
    }, null, 2));

    const fileName = edition.fileName || `AssetBench-${desktopName.replace(/[^A-Za-z0-9]+/g, '-')}-Setup-${version}.exe`;
    await buildInstaller({
      projectDir: appDir,
      win: ['nsis'],
      x64: true,
      publish: 'never',
      config: {
        appId: `uk.co.assetbench.desktop.${tool.id}`,
        productName: `AssetBench ${desktopName}`,
        directories: { output: path.join(staging, tool.id, 'out'), buildResources: staging },
        electronVersion,
        asar: true,
        icon,
        win: { icon, artifactName: fileName },
        nsis: {
          oneClick: false,
          perMachine: false,
          allowToChangeInstallationDirectory: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          shortcutName: `AssetBench ${desktopName}`,
        },
      },
    });

    const outInstaller = path.join(release, fileName);
    await fs.copyFile(path.join(staging, tool.id, 'out', fileName), outInstaller);
    const bytes = (await fs.stat(outInstaller)).size;
    const sha256 = crypto.createHash('sha256').update(await fs.readFile(outInstaller)).digest('hex');

    if (keep) {
      const unpackedDst = path.join(release, `${tool.id}-unpacked`);
      await fs.rm(unpackedDst, { recursive: true, force: true });
      await fs.cp(path.join(staging, tool.id, 'out', 'win-unpacked'), unpackedDst, { recursive: true });
    }

    manifest[tool.id] = {
      toolId: tool.id,
      desktopName,
      version,
      fileName,
      bytes,
      downloadSize: `${(bytes / (1024 * 1024)).toFixed(1)} MB`,
      sha256,
      builtAt: new Date().toISOString(),
      releaseNotes: edition.releaseNotes || `AssetBench ${desktopName} Windows Edition v${version}.`,
    };
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
    await fs.rm(path.join(staging, tool.id), { recursive: true, force: true });
    console.log(`    ✓ release/${fileName} (${manifest[tool.id].downloadSize} · sha256 ${sha256.slice(0, 12)}…)`);
  }
} finally {
  await fs.rm(staging, { recursive: true, force: true });
  await fs.rm(webStaging, { recursive: true, force: true });
}
