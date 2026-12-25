/**
 * One-Button Character Pack Export (18 Dec 2026, user: "sequentially bakes all enabled animations into sheets, a
 * combined atlas, GIF previews, frames, and engine exports in one ZIP — with live progress, memory cleanup, and
 * per-animation retry if anything fails").
 *
 * Character_Pack.zip
 *   Character/        the original uploaded model (untouched) + rig_inspection.json
 *   Animations/       one metadata JSON per clip + the imported Mixamo FBX/GLB source files
 *   SpriteSheets/     a PNG sheet + JSON per animation
 *   TextureAtlas/     character_atlas.png + character_atlas.json (every animation, timings, loops, foot pivots)
 *   Frames/           every transparent PNG frame, by animation and direction
 *   GIF_Previews/     a transparent animated GIF per animation
 *   Metadata/         manifest.json, animations.json, rig_report.json
 *   Engine_Exports/   unity_sprites.json, godot_spriteframes.tres, phaser3_atlas.json, unreal_paper2d.paper2dsprites
 *   manifest.json, README.md
 */
import { makeSprites } from './export.js';
import { slug } from './frames.js';
import { encodeGif } from './gif.js';
import { populateChibiFolder } from './chibi.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_CANVAS = 16384;
const TRIES = 3;
const json = (o) => JSON.stringify(o, null, 2);

/** Decodes PNG blobs to ImageData (for the GIF), one at a time so memory stays flat. */
async function imageDataOf(blob, size) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const d = ctx.getImageData(0, 0, size, size);
  c.width = c.height = 0;
  return d;
}

/** Columns for the combined atlas: as narrow as possible while the height stays under the browser limit. */
function atlasGrid(count, cell) {
  for (const width of [4096, 8192, MAX_CANVAS]) {
    const cols = Math.max(1, Math.floor(width / cell));
    const rows = Math.ceil(count / cols);
    if (rows * cell <= MAX_CANVAS) return { cols, rows, width: cols * cell, height: rows * cell };
  }
  return null;
}

// ---------------------------------------------------------------- engine descriptors (from the combined atlas)
function texturePackerHash(atlas, extra = {}) {
  const frames = {};
  for (const [name, f] of Object.entries(atlas.frames)) {
    frames[name] = {
      frame: { ...f.frame }, rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: f.frame.w, h: f.frame.h },
      sourceSize: { w: f.frame.w, h: f.frame.h },
      pivot: { ...f.pivot },
      duration: f.duration,
    };
  }
  return {
    frames,
    meta: {
      app: 'https://www.codeandweb.com/texturepacker', generator: 'AssetBench Model to Iso Sprites (TexturePacker JSON hash layout)',
      version: '1.0', image: 'character_atlas.png', format: 'RGBA8888', size: { ...atlas.meta.size }, scale: '1', ...extra,
    },
  };
}

function clipKeys(atlas) {
  const out = [];
  for (const [anim, a] of Object.entries(atlas.animations)) {
    for (const [dir, names] of Object.entries(a.directions)) out.push({ key: `${anim}_${dir}`, anim, dir, names, fps: a.fps || 1, loop: a.loop });
  }
  return out;
}

function unityDescriptor(atlas, ppu, pixel) {
  const H = atlas.meta.size.h;
  return {
    format: 'assetbench-unity-sprites/1',
    note: 'Import character_atlas.png as Sprite (Multiple), then slice it with these rects (y is from the bottom, as Unity counts). Pivots are the feet.',
    texture: '../TextureAtlas/character_atlas.png',
    textureSize: { ...atlas.meta.size },
    pixelsPerUnit: +ppu.toFixed(3),
    filterMode: pixel ? 'Point' : 'Bilinear',
    sprites: Object.entries(atlas.frames).map(([name, f]) => ({
      name,
      rect: { x: f.frame.x, y: H - f.frame.y - f.frame.h, width: f.frame.w, height: f.frame.h },
      pivot: { x: f.pivot.x, y: +(1 - f.pivot.y).toFixed(4) },
      alignment: 'Custom',
    })),
    animations: clipKeys(atlas).map((c) => ({ name: c.key, animation: c.anim, direction: c.dir, frameRate: c.fps, loop: c.loop, frames: c.names })),
  };
}

function godotSpriteFrames(atlas) {
  const names = Object.keys(atlas.frames);
  const id = new Map(names.map((n, i) => [n, `AtlasTexture_${i + 1}`]));
  const lines = [`[gd_resource type="SpriteFrames" load_steps=${names.length + 2} format=3]`, '',
    '[ext_resource type="Texture2D" path="res://Character_Pack/TextureAtlas/character_atlas.png" id="1_atlas"]', ''];
  for (const n of names) {
    const f = atlas.frames[n].frame;
    lines.push(`[sub_resource type="AtlasTexture" id="${id.get(n)}"]`, 'atlas = ExtResource("1_atlas")', `region = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})`, '');
  }
  const anims = clipKeys(atlas).map((c) => `{\n"frames": [${c.names.map((n) => `{\n"duration": 1.0,\n"texture": SubResource("${id.get(n)}")\n}`).join(', ')}],\n"loop": ${c.loop ? 'true' : 'false'},\n"name": &"${c.key}",\n"speed": ${Number(c.fps).toFixed(1)}\n}`);
  lines.push('[resource]', `animations = [${anims.join(', ')}]`, '');
  return lines.join('\n');
}

function phaserAtlas(atlas) {
  const tp = texturePackerHash(atlas);
  tp.anims = clipKeys(atlas).map((c) => ({ key: c.key, type: 'frame', frames: c.names.map((n) => ({ key: 'character', frame: n })), frameRate: c.fps, repeat: c.loop ? -1 : 0 }));
  tp.meta.note = "Load with this.load.atlas('character', 'character_atlas.png', 'phaser3_atlas.json'). The anims array is in this.anims.fromJSON format (texture key 'character').";
  return tp;
}

// ---------------------------------------------------------------- the pack
/**
 * ctx: {
 *   stage, sprites, model (name), original: { name, blob } | null, rig (inspectRig report),
 *   anims: [{ clip, slot, cfg }]  (cfg: SlotLibrary settings), rowsFor(clip) -> planFrames rows for that clip,
 *   cfg: makeSprites cfg (cell, anchor, tileW, fps, loopSafe, inPlace, pixel..., elevation, angle, view, background),
 *   previewDir, ppm, onProgress(fraction, text), signal
 * }
 */
export async function exportCharacterPack(ctx) {
  if (!window.JSZip) throw new Error('The ZIP library did not load.');
  const { stage, sprites, model, original, rig, anims, rowsFor, cfg, previewDir, ppm, onProgress = () => {}, signal } = ctx;
  const zip = new window.JSZip();
  const say = (f, text) => onProgress(Math.max(0, Math.min(1, f)), text);
  const baked = [];
  const failed = [];
  const atlasFrames = [];
  const animMeta = {};
  const usedSlugs = new Set();
  const N = Math.max(1, anims.length);
  const bakeShare = 0.72;

  // 1. every enabled animation on its own: sheet, frames, GIF (retried up to 3 times)
  for (let i = 0; i < anims.length; i++) {
    const a = anims[i];
    const rows = rowsFor(a.clip);
    const animName = rows[0]?.anim ?? a.clip?.name ?? 'static';
    let s = slug(animName);
    while (usedSlugs.has(s)) s += '_2';
    usedSlugs.add(s);
    let res = null, lastError = null;
    for (let attempt = 1; attempt <= TRIES && !res; attempt++) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      try {
        res = await makeSprites({
          stage, sprites, rows, signal,
          cfg: { ...cfg, wantZip: false, keepFrames: true, base: s },
          onProgress: (p, t) => say((i + p * 0.85) / N * bakeShare, `${animName} (${i + 1}/${N})${attempt > 1 ? ` · try ${attempt}` : ''} · ${t}`),
        });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        lastError = error;
        console.warn(`Character Pack: ${animName} try ${attempt} failed`, error);
        await sleep(250 * attempt); // let the GPU and memory settle before trying again
      }
    }
    if (!res) { failed.push({ animation: animName, slot: a.slot + 1, error: lastError?.message || String(lastError) }); continue; }

    zip.file(`SpriteSheets/${s}.png`, res.sheetBlob);
    zip.file(`SpriteSheets/${s}.json`, res.json);
    const cell = res.atlas.meta.cell.w;
    for (const f of res.frames) {
      zip.file(`Frames/${s}/${f.dir}/${f.name}.png`, f.blob);
      atlasFrames.push({ ...f, anim: animName });
    }
    // GIF of the stage's direction (or the first one this view renders)
    say((i + 0.9) / N * bakeShare, `${animName} (${i + 1}/${N}) · GIF preview`);
    const dirs = rows.map((r) => r.dir);
    const gifDir = dirs.includes(previewDir) ? previewDir : dirs[0];
    const row = rows.find((r) => r.dir === gifDir);
    try {
      const imgs = [];
      for (const f of res.frames.filter((x) => x.dir === gifDir)) imgs.push(await imageDataOf(f.blob, cell));
      zip.file(`GIF_Previews/${s}.gif`, encodeGif(imgs, { delayMs: 1000 / (row?.fps || cfg.fps || 12) }));
    } catch (error) {
      console.warn('GIF preview failed', error);
    }
    const c = a.cfg;
    animMeta[animName] = {
      name: animName, file: s, slot: a.slot + 1, origin: c.origin, sourceFile: c.fileName || null,
      duration: a.clip ? +a.clip.duration.toFixed(3) : 0, speed: c.speed, loopMode: c.loop, loop: row?.loop ?? true,
      rootLock: rows[0]?.inPlace ?? cfg.inPlace, fps: row?.fps ?? cfg.fps,
      framesPerDirection: row?.frames.length ?? 0, directions: dirs,
      sheet: `SpriteSheets/${s}.png`, gif: `GIF_Previews/${s}.gif`,
      ...(c.report ? { retarget: { fastPath: !!c.report.fastPath, tracks: c.report.trackCount, warnings: c.report.warnings ?? [], notes: c.report.notes ?? [] } } : {}),
    };
    zip.file(`Animations/${s}.json`, json(animMeta[animName]));
    baked.push(animName);
    // memory: drop the sheet canvas and this animation's references before the next one
    res.sheet.width = res.sheet.height = 0;
    res = null;
    await nextFrame();
  }
  if (!baked.length) throw new Error(`No animation could be baked: ${failed.map((f) => `${f.animation}: ${f.error}`).join('; ')}`);

  // 2. the combined atlas
  const cell = cfg.cell;
  const grid = atlasGrid(atlasFrames.length, cell);
  let atlas = null;
  const warnings = [];
  if (!grid) {
    warnings.push(`The combined atlas would be over ${MAX_CANVAS} px, so it was left out; every per-animation sheet is still in SpriteSheets/. Use fewer frames, directions or a smaller cell for one atlas.`);
  } else {
    say(bakeShare, 'Building the combined atlas');
    const canvas = document.createElement('canvas');
    canvas.width = grid.width; canvas.height = grid.height;
    const actx = canvas.getContext('2d');
    if (cfg.background) { actx.fillStyle = cfg.background; actx.fillRect(0, 0, canvas.width, canvas.height); }
    const frames = {};
    const animations = {};
    for (let k = 0; k < atlasFrames.length; k++) {
      const f = atlasFrames[k];
      const x = (k % grid.cols) * cell, y = Math.floor(k / grid.cols) * cell;
      const bmp = await createImageBitmap(f.blob);
      actx.drawImage(bmp, x, y);
      bmp.close();
      const m = animMeta[f.anim];
      frames[f.name] = {
        frame: { x, y, w: cell, h: cell },
        duration: Math.round(1000 / (m.fps || 12)),
        anchor: { ...cfg.anchor },
        pivot: { x: +(cfg.anchor.x / cell).toFixed(4), y: +(cfg.anchor.y / cell).toFixed(4) },
        anim: f.anim, dir: f.dir, index: f.index,
      };
      const A = (animations[f.anim] ??= { fps: m.fps, speed: m.speed, loop: m.loop, mode: m.loopMode, slot: m.slot, frameDurationMs: Math.round(1000 / (m.fps || 12)), directions: {} });
      (A.directions[f.dir] ??= []).push(f.name);
      if (k % 24 === 23) { say(bakeShare + 0.12 * (k / atlasFrames.length), `Atlas: ${k + 1} of ${atlasFrames.length} frames`); await nextFrame(); }
    }
    atlas = {
      frames, animations,
      meta: {
        app: 'AssetBench Model to Iso Sprites · Character Pack',
        image: 'character_atlas.png', model,
        size: { w: grid.width, h: grid.height }, cell: { w: cell, h: cell },
        footPivot: { x: cfg.anchor.x, y: cfg.anchor.y, note: 'the pixel in every cell where the feet touch the ground (tile centre)' },
        view: cfg.view, cameraAngle: cfg.view === 'iso' ? cfg.angle : 0, tile: { w: cfg.tileW, metres: 1 },
      },
    };
    say(0.86, 'Encoding the atlas PNG');
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    canvas.width = canvas.height = 0;
    if (!blob) warnings.push('The browser could not encode the combined atlas PNG.');
    else {
      zip.file('TextureAtlas/character_atlas.png', blob);
      zip.file('TextureAtlas/character_atlas.json', json(atlas));
      zip.file('Engine_Exports/unity_sprites.json', json(unityDescriptor(atlas, ppm, cfg.pixel)));
      zip.file('Engine_Exports/godot_spriteframes.tres', godotSpriteFrames(atlas));
      zip.file('Engine_Exports/phaser3_atlas.json', json(phaserAtlas(atlas)));
      zip.file('Engine_Exports/unreal_paper2d.paper2dsprites', json(texturePackerHash(atlas, { target: 'Unreal Engine Paper2D (import with the Paper2D TexturePacker importer)' })));
    }
  }
  atlasFrames.length = 0;

  // 3. the character, untouched, and its rig report; imported source clips
  if (original?.blob) zip.file(`Character/${original.name}`, original.blob);
  if (rig) zip.file('Character/rig_inspection.json', json(rig));
  for (const f of ctx.sourceFiles ?? []) zip.file(`Animations/${f.name}`, f);

  // 3b. Chibi Isometric 5-animation RPG character pack (Idle, Walk, Run, Attack, Die)
  let chibiIncluded = null;
  if (ctx.chibi) {
    try {
      say(0.88, 'Adding Chibi Isometric pack (Idle, Walk, Run, Attack, Die)…');
      const chibiRoot = zip.folder('Chibi_Isometric');
      const built = await populateChibiFolder(chibiRoot, {
        stage,
        chibi: ctx.chibi,
        modelName: model,
        clips: ctx.allClips ?? anims.map((a) => a.clip).filter(Boolean),
        dir: previewDir || 'se',
        fit: ctx.fit ?? null,
        inPlace: cfg.inPlace ?? true,
        style: ctx.chibiStyle || 'hd',
        includeAiArt: false,
      });
      chibiIncluded = built.metadata.includedAnimations;
    } catch (error) {
      warnings.push(`Chibi Isometric extras skipped: ${error.message}`);
    }
  }

  // 4. metadata
  const manifest = {
    pack: 'Character_Pack', app: 'AssetBench Model to Iso Sprites', url: 'https://www.assetbench.co.uk/model-to-iso-sprites',
    createdAt: new Date().toISOString(), model, originalFile: original?.name ?? null,
    view: cfg.view, cameraAngle: cfg.view === 'iso' ? cfg.angle : 0, directions: [...new Set(Object.values(animMeta).flatMap((m) => m.directions))],
    cell: { w: cell, h: cell }, footPivot: { ...cfg.anchor }, background: cfg.background ? cfg.background : 'transparent',
    animations: baked, ...(chibiIncluded ? { chibiAnimations: chibiIncluded } : {}), failed, warnings,
    folders: ['Character', 'Animations', 'SpriteSheets', 'TextureAtlas', 'Frames', 'GIF_Previews', ...(chibiIncluded ? ['Chibi_Isometric'] : []), 'Metadata', 'Engine_Exports'],
  };
  zip.file('Metadata/manifest.json', json(manifest));
  zip.file('Metadata/animations.json', json(animMeta));
  zip.file('Metadata/rig_report.json', json({
    rig: rig ?? null,
    retargeted: Object.values(animMeta).filter((m) => m.origin === 'import').map((m) => ({ animation: m.name, sourceFile: m.sourceFile, ...(m.retarget ?? {}) })),
  }));
  zip.file('manifest.json', json(manifest));
  zip.file('README.md', readme(manifest, animMeta));

  // 5. the ZIP (PNGs are already compressed, so stored as they are)
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, (m) => say(0.9 + 0.1 * (m.percent / 100), `Writing Character_Pack.zip ${Math.round(m.percent)}%`));
  return { blob, manifest, baked, failed, warnings };
}

function readme(m, anims) {
  const rows = Object.values(anims).map((a) => `| ${a.slot} | ${a.name} | ${a.origin === 'import' ? `imported (${a.sourceFile})` : 'model'} | ${a.speed}× | ${a.loopMode} | ${a.rootLock ? 'yes' : 'no'} | ${a.framesPerDirection} × ${a.directions.length} |`);
  return `# Character Pack — ${m.model}

Made with AssetBench Model to Iso Sprites (${m.url}) on ${m.createdAt.slice(0, 10)}. Everything was rendered in the browser; the model was never uploaded.

## What's inside

| Folder | Contents |
|---|---|
| Character/ | ${m.originalFile ? `\`${m.originalFile}\` exactly as uploaded, ` : ''}plus \`rig_inspection.json\` (skeleton, skin weights, humanoid joints, animation readiness) |
| Animations/ | One metadata JSON per animation, plus any imported Mixamo FBX/GLB source files |
| SpriteSheets/ | A PNG sprite sheet and JSON for every animation |
| TextureAtlas/ | \`character_atlas.png\` + \`character_atlas.json\`: every animation, frame timings (ms), loop settings and foot pivots |
| Frames/ | Every transparent PNG frame, as \`Frames/<animation>/<direction>/\` |
| GIF_Previews/ | A transparent animated GIF per animation |
| Metadata/ | \`manifest.json\`, \`animations.json\`, \`rig_report.json\` |
| Engine_Exports/ | Unity (\`unity_sprites.json\`), Godot 4 (\`godot_spriteframes.tres\`), Phaser 3 (\`phaser3_atlas.json\`), Unreal Paper2D (\`unreal_paper2d.paper2dsprites\`) |

View: **${m.view}**${m.view === 'iso' ? ` · camera ${m.cameraAngle}°` : ''} · cell ${m.cell.w} × ${m.cell.h} px · foot pivot (${m.footPivot.x}, ${m.footPivot.y}) px · directions: ${m.directions.join(', ')}

## Animations

| Slot | Animation | From | Speed | Loop | Root lock | Frames |
|---|---|---|---|---|---|---|
${rows.join('\n')}
${m.failed.length ? `\n**Not baked:** ${m.failed.map((f) => `${f.animation} (${f.error})`).join('; ')}\n` : ''}${m.warnings.length ? `\n**Notes:** ${m.warnings.join(' ')}\n` : ''}
## Using it

- **Godot 4:** copy this folder into your project as \`res://Character_Pack/\`, then use \`Engine_Exports/godot_spriteframes.tres\` as an AnimatedSprite2D's Sprite Frames. Animations are named \`<animation>_<direction>\`.
- **Phaser 3:** \`this.load.atlas('character', 'TextureAtlas/character_atlas.png', 'Engine_Exports/phaser3_atlas.json')\`, then create the anims listed under \`anims\` in that file.
- **Unity:** import \`character_atlas.png\` as Sprite (Multiple) and slice it with the rects and pivots in \`unity_sprites.json\` (y counted from the bottom; pivots are the feet).
- **Unreal (Paper2D):** put \`character_atlas.png\` next to \`unreal_paper2d.paper2dsprites\` and import the .paper2dsprites file (TexturePacker JSON layout).
- **Anything else:** \`TextureAtlas/character_atlas.json\` lists every frame's rectangle, its time on screen in ms, its animation, direction and the foot pivot.
`;
}
