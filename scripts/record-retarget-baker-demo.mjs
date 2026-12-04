// Records BOTH:
//   1) public/media/clips/retarget-baker.mp4  & retarget-baker-ad.mp4 — crisp 7s silent looping promo/banner video (1280x720)
//   2) retarget-baker-usage-demo.mp4          — ~19s captioned usage walkthrough video in workspace root (1280x720)
// Also captures crisp 16:9 studio screenshots (hero, mixamo-library, bone-mapping) for the Showrunner pack & visual QC!
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-rb-video');
const OUT_CLIP = path.resolve('public/media/clips/retarget-baker.mp4');
const OUT_AD = path.resolve('retarget-baker-ad.mp4');
const OUT_DEMO = path.resolve('retarget-baker-usage-demo.mp4');
const SHOT_DIR = path.resolve('C:/Users/samwa/.gemini/antigravity-cli/brain/1796268d-23c5-4dbb-ad68-674f2707756b/scratch/rb-pack');
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  if (u.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
    return;
  }
  let fp = path.join(DIST, u === '/' ? 'index.html' : u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp) && !path.extname(fp) && fs.existsSync(`${fp}.html`)) fp = `${fp}.html`;
  if (!fs.existsSync(fp)) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const dismissPopupsScript = () => {
  try {
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab-tour-retarget-baker-v1', 'done');
  } catch {}
  const st = document.createElement('style');
  st.textContent = '.welcome-modal-overlay, .ab-promo-modal, .ab-tour-overlay, .ab-tour-popover { display: none !important; pointer-events: none !important; }';
  (document.head || document.documentElement).appendChild(st);
};

const orbit = async (page, dx, dy, steps = 20) => {
  const box = await page.locator('#rbViewport canvas').first().boundingBox();
  if (!box) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.52;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await page.waitForTimeout(28);
  }
  await page.mouse.up();
};

const waitForCharacterLoaded = async (page) => {
  await page.waitForFunction(() => {
    const meta = document.getElementById('rbCharMeta');
    const bones = document.getElementById('rbBoneCount');
    return meta && !meta.hidden && bones && Number(bones.textContent) > 0;
  }, { timeout: 25000 });
};

const hideHeaderAndScrollToTool = async (page) => {
  await page.evaluate(() => {
    // Suppress all floating site widgets/modals/banners during demo recording so the tool UI is 100% unobstructed
    const killOverlays = () => {
      document.querySelectorAll('.welcome-modal-overlay, .ext-launch-overlay, .ab-promo-modal, .ab-tour-overlay, .ab-tour-popover').forEach((n) => n.remove());
      for (const el of document.querySelectorAll('body > *')) {
        if (el.id === 'app' || el.id === 'ab-demo-caption' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
        const pos = getComputedStyle(el).position;
        if (pos === 'fixed' || pos === 'sticky') el.style.display = 'none';
      }
      document.querySelectorAll('[class*="cookie"], [class*="consent"], [class*="telemetry"], [class*="promo"], [class*="toast"], [class*="widget"], [class*="fab"], [class*="spotlight"], [class*="drawer"]').forEach((el) => {
        if (el.closest('.rb-page') || el.id === 'ab-demo-caption') return;
        const pos = getComputedStyle(el).position;
        if (pos === 'fixed') el.style.display = 'none';
      });
    };
    killOverlays();
    new MutationObserver(killOverlays).observe(document.body, { childList: true, subtree: true });
    const st = document.createElement('style');
    st.textContent = '.welcome-modal-overlay, .ext-launch-overlay, .ab-promo-modal, .ab-tour-overlay, .ab-tour-popover { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
    document.head.appendChild(st);
    // Keep the tool stage & 3-step workflow filling the 1280x720 frame cleanly
    const header = document.querySelector('header, .site-header, nav.ab-nav');
    if (header) header.style.display = 'none';
    const ad = document.querySelector('.ab-advert-slot, .advert-card');
    if (ad) ad.style.display = 'none';
    const ident = document.getElementById('rbIdentity');
    if (ident) ident.style.marginBottom = '6px';
    window.scrollTo(0, 0);
  });
};

let clipWebm = '';
let demoWebm = '';

try {
  // ── 1. Record 7s crisp silent looping promo / Showrunner ad video (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await page.addInitScript(dismissPopupsScript);
    const video = page.video();

    await page.goto(`${BASE}/retarget-baker`, { waitUntil: 'load' });
    await waitForCharacterLoaded(page);
    await hideHeaderAndScrollToTool(page);

    // Pre-load Samba Dance so the ad opens straight into smooth action!
    await page.locator('#rbLibraryTabs [data-lib-cat="emotes"]').click();
    await page.waitForTimeout(150);
    await page.locator('#rbLibraryGrid [data-lib-clip="samba-dance"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /samba/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await page.waitForTimeout(300);

    // Scroll right panel cleanly to show the Mixamo Motion Library
    await page.evaluate(() => {
      document.getElementById('rbMixamoLibrary')?.scrollIntoView({ behavior: 'instant', block: 'center' });
    });

    // Capture Hero Screenshot #1 (Samba Dance with amber source skeleton + target character)
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-hero-samba.png') });

    // Record ~7.5s of clean continuous motion & clip switching
    const t0 = Date.now();
    await orbit(page, 110, -8, 28);
    await page.waitForTimeout(700);

    // Switch to Combat -> Melee Attack
    await page.locator('#rbLibraryTabs [data-lib-cat="combat"]').click();
    await page.waitForTimeout(200);
    await page.locator('#rbLibraryGrid [data-lib-clip="attack"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /attack/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await orbit(page, -95, 6, 26);
    await page.waitForTimeout(750);

    // Capture Hero Screenshot #2 (Combat Attack + Mixamo Library)
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-combat-library.png') });

    // Switch to Combat -> Special Ability (stays centered in frame!)
    await page.locator('#rbLibraryGrid [data-lib-clip="special-ability"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /special/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await page.locator('#rbResetCamBtn').click();
    await orbit(page, 75, -8, 24);
    await page.waitForTimeout(850);

    // Capture Screenshot #3 (Clean character-only view without skeleton overlay, centered on stage)
    await page.locator('#rbSkelToggle').click();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOT_DIR, 'shot-clean-bake.png') });

    console.log(`AD_CLIP_ACTIVE_MS=${Date.now() - t0}`);
    await ctx.close();
    clipWebm = await video.path();
  }

  // ── 2. Record ~18s captioned usage walkthrough demo (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    await page.addInitScript(dismissPopupsScript);
    const video = page.video();

    await page.goto(`${BASE}/retarget-baker`, { waitUntil: 'load' });
    await waitForCharacterLoaded(page);
    await hideHeaderAndScrollToTool(page);
    await page.waitForTimeout(450);

    // Inject sleek AssetBench bottom-left caption bar
    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.id = 'ab-demo-caption';
      bar.style.cssText = [
        'position:fixed', 'left:22px', 'bottom:16px', 'z-index:999999',
        'display:flex', 'align-items:center', 'gap:11px',
        'padding:9px 16px', 'border-radius:10px',
        'background:rgba(7,9,15,0.92)', 'border:1px solid rgba(242,182,50,0.65)',
        'box-shadow:0 12px 32px rgba(0,0,0,0.65)', 'backdrop-filter:blur(8px)',
        'color:#f4f6fb', 'font:600 14px/1.35 "Plus Jakarta Sans",system-ui,sans-serif',
        'pointer-events:none', 'max-width:740px',
      ].join(';');
      bar.innerHTML = '<span style="padding:3px 9px;border-radius:6px;background:rgba(242,182,50,0.18);color:#F2B632;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;">AssetBench</span><span id="ab-demo-text">Retarget Baker — Browser Motion Retargeter</span>';
      document.body.appendChild(bar);
    });

    const setCaption = async (txt) => {
      await page.evaluate((t) => {
        const el = document.getElementById('ab-demo-text');
        if (el) el.textContent = t;
      }, txt);
    };

    const demoStart = Date.now();

    // Scene 1: Step 1 Character auto-detection + orbit
    await setCaption('1. Drop any rigged character (GLB, FBX, VRM) — humanoid bones auto-detected');
    await orbit(page, 120, -10, 24);
    await page.waitForTimeout(550);

    // Scene 2: Step 2 Mixamo Motion Library (25 clips) — Emotes -> Samba Dance
    await setCaption('2. Pick from 25 built-in Mixamo animations across Locomotion, Combat, Parkour & Emotes');
    await page.evaluate(() => {
      document.getElementById('rbMixamoLibrary')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    await page.waitForTimeout(450);
    await page.locator('#rbLibraryTabs [data-lib-cat="emotes"]').click();
    await page.waitForTimeout(350);
    await page.locator('#rbLibraryGrid [data-lib-clip="samba-dance"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /samba/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await page.waitForTimeout(1600);

    // Scene 3: Combat -> Melee Attack + live orbit
    await setCaption('3. Real-time retargeting: baked target character alongside amber source skeleton');
    await page.locator('#rbLibraryTabs [data-lib-cat="combat"]').click();
    await page.waitForTimeout(300);
    await page.locator('#rbLibraryGrid [data-lib-clip="attack"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /attack/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await orbit(page, -110, 8, 24);
    await page.waitForTimeout(1050);

    // Scene 4: One-click Starter Pack batch bake + Locomotion Run
    await setCaption('4. Batch-bake whole packs (+ Starter, + Combat, + Emotes) or drop your own FBX / BVH');
    await page.locator('[data-mixamo-pack="starter"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#rbAnimClipList .rb-clip-row').length >= 4, { timeout: 20000 });
    await page.waitForTimeout(950);
    await page.locator('#rbLibraryTabs [data-lib-cat="locomotion"]').click();
    await page.waitForTimeout(250);
    await page.locator('#rbLibraryGrid [data-lib-clip="run"]').click();
    await page.waitForFunction(() => {
      const b = document.getElementById('rbStageBadge');
      return b && /run/i.test(b.textContent || '');
    }, { timeout: 15000 });
    await page.locator('#rbResetCamBtn').click();
    await page.waitForTimeout(1400);

    // Scene 5: Toggle Skeletons + Bone Mapping & Foot IK / Mirror options
    await setCaption('5. Inspect auto-mapped bones, toggle Skeletons & fine-tune Foot IK or Mirror');
    await page.locator('#rbSkelToggle').click();
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const adv = document.getElementById('rbAdvancedDetails');
      if (adv) { adv.open = true; adv.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });
    await page.waitForTimeout(900);
    await page.locator('#rbOptLockFeet').check();
    await page.waitForTimeout(750);
    await page.locator('#rbSkelToggle').click();
    await page.waitForTimeout(450);

    // Scene 6: Step 3 Export GLB / FBX
    await setCaption('6. Export one baked GLB or FBX for Unity, Unreal & Godot — assetbench.co.uk/retarget-baker');
    await page.evaluate(() => {
      const btn = document.getElementById('rbDownloadGlbBtn') || document.getElementById('rbBakeBtn');
      btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    await orbit(page, 95, -6, 24);
    await page.waitForTimeout(1400);

    console.log(`DEMO_ACTIVE_MS=${Date.now() - demoStart}`);
    await ctx.close();
    demoWebm = await video.path();
  }
} finally {
  await browser.close();
  server.close();
}

// Probe durations using ffprobe so we trim initial load cleanly
const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

const clipDur = probeDur(clipWebm);
const demoDur = probeDur(demoWebm);
console.log(`RAW DURATIONS: clip=${clipDur.toFixed(2)}s, demo=${demoDur.toFixed(2)}s`);

// Trim initial setup from ad clip so it opens straight into Samba Dance action (~7.2s looping video)
const clipStart = Math.max(0.5, clipDur - 7.8);
execFileSync('ffmpeg', [
  '-y',
  '-ss', clipStart.toFixed(2),
  '-i', clipWebm,
  '-t', '7.2',
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '22',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_AD,
], { stdio: 'inherit' });

// Copy the same crisp 7.2s looping clip to public/media/clips/retarget-baker.mp4
fs.copyFileSync(OUT_AD, OUT_CLIP);

// Trim initial load settling from usage demo
const demoStartSec = Math.max(1.0, Math.min(3.0, demoDur - 19.5));
execFileSync('ffmpeg', [
  '-y',
  '-ss', demoStartSec.toFixed(2),
  '-i', demoWebm,
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '19',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_DEMO,
], { stdio: 'inherit' });

// Extract verification frames from both encoded MP4s for visual inspection
execFileSync('ffmpeg', ['-y', '-ss', '1.0', '-i', OUT_AD, '-vframes', '1', path.join(SHOT_DIR, 'verify-ad-1s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '4.2', '-i', OUT_AD, '-vframes', '1', path.join(SHOT_DIR, 'verify-ad-4s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '3.5', '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, 'verify-demo-3s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '11.0', '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, 'verify-demo-11s.png')], { stdio: 'ignore' });
execFileSync('ffmpeg', ['-y', '-ss', '17.0', '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, 'verify-demo-17s.png')], { stdio: 'ignore' });

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`AD_VIDEO:   ${OUT_AD} (${(fs.statSync(OUT_AD).size / 1048576).toFixed(2)} MB)`);
console.log(`SITE_CLIP:  ${OUT_CLIP} (${(fs.statSync(OUT_CLIP).size / 1048576).toFixed(2)} MB)`);
console.log(`USAGE_DEMO: ${OUT_DEMO} (${(fs.statSync(OUT_DEMO).size / 1048576).toFixed(2)} MB)`);
