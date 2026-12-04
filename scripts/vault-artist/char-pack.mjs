// 🧬 Character Factory package (17 Nov 2026; Habitat server/characterFactory.js runs it):
//   node scripts/vault-artist/char-pack.mjs --dir <character folder> --name <Character_Name or Character_Name_GameReady>
// One ZIP of everything that exists AND passed the quality check (pack.json, written by the factory, holds the QC
// report, the listing text and which layout). Anything QC marked bad is left out and named in the README.
// Two layouts (both the user's own specs, 17 Nov):
//   gameready (characters made here)   <Name>_GameReady/ 01_3D_Models 02_Animations 03_Textures 04_Product_Artwork
//                                      05_Documentation
//   premium   (your own model, uploaded) <Name>/ Models/GLB Models/FBX Animations Textures Artwork Documentation
// Documentation: README.pdf (drawn by headless Chromium) + Specifications.json + Licence.txt, and for gameready also
// Import_Instructions.md, Model_Specifications.md, Animation_List.md. The finished ZIP is opened again and checked.
import fs from 'node:fs';
import path from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { documentToFbx } from '../../src/shared/fbx/glbToFbx.js';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const dir = arg('dir');
const name = (arg('name') || 'Character').replace(/[^\w-]/g, '');
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'));
const premium = meta.layout === 'premium';
const qc = meta.qc?.files ?? {};
const copy = meta.copy ?? {};
const title = copy.title || meta.name;
const files = {}; // zip path -> Buffer
const left = [];
const F = premium
  ? { models: 'Models/GLB', fbx: 'Models/FBX', anims: 'Animations', tex: 'Textures', art: 'Artwork', docs: 'Documentation' }
  : { models: '01_3D_Models', fbx: '01_3D_Models', anims: '02_Animations', tex: '03_Textures', art: '04_Product_Artwork', docs: '05_Documentation' };
const has = (rel) => fs.existsSync(path.join(dir, rel));
const put = (rel, as) => {
  if (!rel || !has(rel)) return false;
  if (qc[rel] === 'bad') { left.push(`${rel} (failed the quality check)`); return false; }
  files[as] = fs.readFileSync(path.join(dir, rel));
  return true;
};
const words = (s) => String(s).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const fileName = (s) => words(s).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

// 01 / Models
put('character-rigged.glb', `${F.models}/Character_Rigged.glb`);
put('model-textured.glb', `${F.models}/Character_Static.glb`);
put('character-animated.glb', `${F.models}/Character_Animated.glb`);
put('character-ready.glb', `${F.models}/Character_Ready.glb`); // drop-in: all clips, Idle first, game weight
if (premium) {
  put('character-rigged.fbx', `${F.fbx}/Character_Rigged.fbx`);
  put('model-textured.fbx', `${F.fbx}/Character_Static.fbx`);
  put('character-animated.fbx', `${F.fbx}/Character_Animated.fbx`);
} else if (!put('character-rigged.fbx', `${F.fbx}/Character.fbx`)) put('model-textured.fbx', `${F.fbx}/Character.fbx`); // "Character.fbx (if validated)"

// 02 / Animations - named for what they are (Idle, Walk, Hit_Reaction ...). Motion only (17 Nov, user picked it over a
// 340 MB pack): each clip keeps the skeleton and its keyframes, not another copy of the mesh and textures - engines
// play it on Character_Rigged, and Character_Animated has every clip on the full model.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
try { const { MeshoptDecoder } = await import('meshoptimizer'); await MeshoptDecoder.ready; io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder }); } catch { /* not installed */ }
async function motionOnly(rel) {
  const doc = await io.read(path.join(dir, rel));
  const root = doc.getRoot();
  for (const n of root.listNodes()) if (n.getMesh()) { n.setSkin(null); n.setMesh(null); } // the skin itself stays: its joints are the bones
  for (const m of root.listMeshes()) m.dispose();
  await doc.transform(prune({ propertyTypes: ['Mesh', 'Primitive', 'Material', 'Texture', 'Accessor', 'Buffer'], keepLeaves: true }));
  const glb = Buffer.from(await io.writeBinary(doc));
  let fbx = null;
  try { fbx = Buffer.from((await documentToFbx(doc)).bytes); } catch (e) { left.push(`${rel} as FBX (${e.message})`); }
  return { glb, fbx };
}
const clipName = (slot, fallback) => fileName(meta.slotNames?.[slot] ?? fallback ?? slot);
const clips = [];
for (const c of meta.clips ?? []) {
  const base = clipName(c.slot, c.name);
  const rel = c.glb && `animations/${c.glb}`;
  if (!rel || !has(rel)) continue;
  if (qc[rel] === 'bad') { left.push(`${rel} (failed the quality check)`); continue; }
  let m;
  try { m = await motionOnly(rel); } catch (e) { left.push(`${rel} (${e.message})`); continue; }
  files[`${F.anims}/${base}.glb`] = m.glb;
  if (m.fbx) files[`${F.anims}/${base}.fbx`] = m.fbx;
  clips.push({ name: words(meta.slotNames?.[c.slot] ?? c.name ?? c.slot), file: base, slot: c.slot, glbRel: rel, source: c.name, formats: ['GLB', m.fbx && 'FBX'].filter(Boolean) });
}

// 03 / Textures - the standard map names (char-model.mjs maps), and their sizes for the specs
const TEX = /^(.+_)?(BaseColour|Normal|Roughness|Metallic|AmbientOcclusion|Emissive)\.png$/;
const textures = [];
for (const f of has('textures') ? fs.readdirSync(path.join(dir, 'textures')).filter((x) => TEX.test(x)).sort() : []) {
  if (!put(`textures/${f}`, `${F.tex}/${f}`)) continue;
  const m = await sharp(path.join(dir, 'textures', f)).metadata().catch(() => ({}));
  textures.push({ file: f, map: TEX.exec(f)[2], width: m.width ?? null, height: m.height ?? null });
}
const missingMaps = ['BaseColour', 'Normal', 'Roughness', 'Metallic', 'AmbientOcclusion'].filter((k) => !textures.some((t) => t.map === k));

// 04 / Artwork — Promotional renders, Character Art & Colouring Page (Line Studio)
const putUnique = (rel, folder, base, ext) => {
  if (!rel || !has(rel)) return null;
  let candidate = `${folder}/${base}${ext}`;
  for (let i = 2; files[candidate]; i++) candidate = `${folder}/${base}_${i}${ext}`;
  return put(rel, candidate) ? candidate : null;
};
if (meta.splash) put(meta.splash, `${F.art}/Main_Promotional_Render${path.extname(meta.splash)}`);
for (const [v, as] of [['front', 'Front'], ['side', 'Side'], ['back', 'Rear'], ['three-quarter', 'Three_Quarter']]) if ((meta.previews ?? []).includes(v)) put(`previews/${v}.png`, `${F.art}/${as}.png`);
for (const a of (meta.animPreviews ?? []).filter((k) => clips.some((c) => c.slot === k))) put(`previews/anim-${a}.png`, `${F.art}/Animation_Previews/${clipName(a, (meta.clips ?? []).find((c) => c.slot === a)?.name)}.png`);

const characterArtFiles = [];
const colouringPageFiles = [];
const seenArtSrc = new Set();
// Concept / reference character art
for (const [view, rel] of Object.entries(meta.concept ?? {})) {
  if (!rel || seenArtSrc.has(rel)) continue;
  const as = putUnique(rel, `${F.art}/Character_Art`, `Concept_${fileName(view)}`, path.extname(rel));
  if (as) { seenArtSrc.add(rel); characterArtFiles.push(as); }
}
// Character artwork + Line Studio colouring pages
for (const u of meta.artwork ?? []) {
  if (!u?.file || seenArtSrc.has(u.file)) continue;
  const isColouring = u.kind === 'colouring' || /colou?ring/i.test(`${u.label ?? ''} ${u.file}`);
  const base = fileName(u.label || path.parse(u.file).name) || (isColouring ? 'Colouring_Page' : 'Character_Art');
  if (isColouring) {
    const as = putUnique(u.file, `${F.art}/Colouring_Page`, `${base}_Print`, path.extname(u.file) || '.png');
    if (as) { seenArtSrc.add(u.file); colouringPageFiles.push(as); }
    if (u.transparentFile && has(u.transparentFile)) {
      const asT = putUnique(u.transparentFile, `${F.art}/Colouring_Page`, `${base}_Transparent`, path.extname(u.transparentFile) || '.png');
      if (asT) colouringPageFiles.push(asT);
    }
    if (u.svgFile && has(u.svgFile)) {
      const asS = putUnique(u.svgFile, `${F.art}/Colouring_Page`, base, '.svg');
      if (asS) colouringPageFiles.push(asS);
    }
  } else {
    const as = putUnique(u.file, `${F.art}/Character_Art`, base, path.extname(u.file));
    if (as) { seenArtSrc.add(u.file); characterArtFiles.push(as); }
  }
}
if (meta.splash && !seenArtSrc.has(meta.splash) && has(meta.splash)) {
  const as = putUnique(meta.splash, `${F.art}/Character_Art`, 'Character_Key_Art', path.extname(meta.splash));
  if (as) characterArtFiles.push(as);
}
if (meta.video) put(meta.video, `${F.art}/Action_Video.mp4`);

// Figures for the documents
for (const c of clips) { // seconds from the file itself
  try {
    const d = await io.read(path.join(dir, c.glbRel));
    const a = d.getRoot().listAnimations()[0];
    c.seconds = +Math.max(0, ...a.listSamplers().map((s) => { const t = s.getInput().getArray(); return t[t.length - 1] - t[0]; })).toFixed(2);
  } catch { c.seconds = null; }
}
const fig = meta.qc?.figures ?? {};
const sk = meta.process?.skeleton ?? meta.inspect?.skeleton ?? null;
const checks = meta.qc?.checks ?? [];
const counts = { passed: checks.filter((c) => c.level === 'ok').length, warnings: checks.filter((c) => c.level === 'warn').length, failed: checks.filter((c) => c.level === 'bad').length };
const formats = [...new Set(Object.keys(files).map((k) => path.extname(k).slice(1).toUpperCase()))].filter((x) => ['GLB', 'FBX', 'PNG', 'JPG', 'WEBP', 'SVG', 'MP4'].includes(x));
const size = meta.process?.size ?? null;
const specs = {
  name: title, character: meta.name, made: meta.made, source: premium ? `Your model (${meta.original})` : 'Made in Asset Bench (concept art → Meshy 3D)',
  polygons: { triangles: fig.triangles ?? meta.process?.triangles ?? null, remeshed: !!meta.remeshed },
  dimensions_m: size ? { width: size[0], height: size[1], depth: size[2] } : fig.height ? { height: fig.height } : null,
  up_axis: '+Y (glTF); FBX exported Y-up', units: 'metres',
  materials: fig.materials ?? null,
  textures: textures.map((t) => ({ file: t.file, map: t.map, resolution: t.width ? `${t.width}x${t.height}` : null })), textures_missing: missingMaps,
  rig: fig.joints || sk ? { bones: fig.joints ?? sk?.bones ?? null, humanoid: sk?.humanoid ?? null, rest_pose: sk?.rest?.pose ?? null, rigged_by: meta.rigBy === 'original' ? 'original rig, kept' : 'Meshy auto-rigging' } : null,
  animations: clips.map((c) => ({ name: c.name, file: c.file, seconds: c.seconds, formats: c.formats })),
  character_art: characterArtFiles,
  colouring_pages: colouringPageFiles,
  formats, quality_check: counts,
  files: Object.keys(files).sort(),
};
const animList = clips.length ? clips.map((c) => `| ${c.name} | ${c.file} | ${c.seconds ?? '-'} s | ${c.formats.join(', ')} |`).join('\n') : '| - | none | | |';
const importMd = `# Importing ${title}

The models are glTF 2.0 (GLB) and FBX, in metres, Y-up. **Character_Rigged** has the skeleton and skin, **Character_Animated** has every clip on that one skeleton, **Character_Static** is the mesh alone. **Character_Ready** is the quickest start: one file with every clip (Idle first, named Idle, Walk, Run ...), about 30,000 triangles and 1024 px textures, plain glTF that any engine or viewer opens. Each clip in ${F.anims}/ is also on its own, as motion only (the skeleton and its keyframes, no mesh) - apply it to Character_Rigged.

## Unity
1. Drag the FBX (or GLB with the glTFast package) into your Assets folder.
2. Rig tab: Animation Type **Humanoid** (or Generic for creatures), Avatar from this model, Apply. For each clip FBX, set the same type and choose **Copy From Other Avatar** (the character's).
3. Animation tab: tick Loop Time on Idle, Walk and Run.
4. Materials: Extract Materials, then assign the maps from ${F.tex}/ (Base Colour → Albedo, Normal → Normal Map, Metallic/Roughness → the Metallic and Smoothness slots; Smoothness is 1 - Roughness).

## Unreal Engine
1. Import the FBX: Skeletal Mesh, Import Animations on, Use T0 as Reference Pose off.
2. Import each clip FBX with the character's Skeleton selected.
3. Materials: Base Colour, Normal, and Roughness/Metallic textures (set them to Linear Color / no sRGB).

## Godot 4
Drop the GLB into the project: the scene imports with its AnimationPlayer and every clip. Set loop mode on Idle/Walk/Run in the import dock.

## Blender
File → Import → glTF 2.0 (.glb). Clips appear in the Action Editor / NLA.

## Web (three.js, Babylon.js)
Load the GLB with GLTFLoader; \`gltf.animations\` holds the clips.
`;
const modelMd = `# ${title} - model specifications

| | |
|---|---|
| Triangles | ${specs.polygons.triangles?.toLocaleString?.('en-GB') ?? 'n/a'}${meta.remeshed ? ' (remeshed by Meshy for rigging)' : ''} |
| Size | ${size ? `${size[0]} × ${size[1]} × ${size[2]} m (W × H × D)` : fig.height ? `${fig.height} m tall` : 'n/a'} |
| Materials | ${fig.materials ?? 'n/a'} (PBR, metallic-roughness) |
| Textures | ${textures.map((t) => `${t.map} ${t.width}×${t.height}`).join(', ') || 'none - flat material colours'} |
| Skeleton | ${specs.rig ? `${specs.rig.bones} bones${specs.rig.humanoid ? ', humanoid' : ''}${specs.rig.rest_pose ? `, ${specs.rig.rest_pose}` : ''} - ${specs.rig.rigged_by}` : 'none'} |
| Animations | ${clips.length} |
| Formats | ${formats.join(', ')} |

## Quality check - ${counts.passed} passed, ${counts.warnings} warnings, ${counts.failed} failed
${checks.map((c) => `- ${c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✕'} ${c.title}${c.detail ? ` - ${c.detail}` : ''}`).join('\n')}
`;
const animMd = `# ${title} - animations\n\n| Clip | File | Length | Formats |\n|---|---|---|---|\n${animList}\n`;
const licence = premium
  ? `LICENCE - ${title}

This pack was prepared from a 3D model supplied by its owner, with Asset Bench (assetbench.co.uk). The owner of the
original model sets the licence. If you are that owner, replace this file with your own terms before you sell or
share the pack. If the original came with its own licence, those terms still apply to everything made from it.

Default terms the owner may keep:
You may use this character in any number of commercial and non-commercial games, apps, films and renders, modified
or not, with no royalties. You may not resell, share or give away the files themselves, on their own or in an
asset pack.
`
  : `COMMERCIAL LICENCE - ${title}

You may use this character in any number of commercial and non-commercial games, apps, films, renders and
other projects, modified or not, with no royalties and no credit required.

You may not resell, share or give away the files themselves (on their own or in an asset pack), or claim them as
your own creation in an asset store or marketplace.

Made with Asset Bench (assetbench.co.uk). Generated with the help of AI tools (image generation, Meshy${meta.video ? ', Kling' : ''}).
`;
const notesAll = Object.entries(meta.notes ?? {}).flatMap(([k, n]) => n.map((x) => `${k}: ${x}`));
const readmeTxt = `${title}\n${'='.repeat(title.length)}\n\n${copy.description || meta.description || ''}\n\nContents\n${Object.keys(files).sort().map((k) => `  ${k}`).join('\n')}\n${left.length ? `\nNot included (did not pass the quality check)\n${left.map((x) => `  ${x}`).join('\n')}\n` : ''}${missingMaps.length ? `\nTexture maps not in the model (not invented): ${missingMaps.join(', ')}\n` : ''}\nTags: ${(copy.tags ?? []).join(', ')}\n`;

// README.pdf - the splash, what's inside, specs, clips, how to import, the checks. Headless Chromium prints it.
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hero = meta.splash && has(meta.splash) ? `data:image/jpeg;base64,${(await sharp(path.join(dir, meta.splash)).resize(1400, 700, { fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer()).toString('base64')}` : null;
const views = [];
for (const v of ['front', 'side', 'back', 'three-quarter']) if (has(`previews/${v}.png`)) views.push(`data:image/png;base64,${(await sharp(path.join(dir, 'previews', `${v}.png`)).resize(300, 300).png().toBuffer()).toString('base64')}`);
const colouringRel = (meta.artwork ?? []).find((a) => a?.file && has(a.file) && (a.kind === 'colouring' || /colou?ring/i.test(`${a.label ?? ''} ${a.file}`)))?.file ?? null;
const colouringPreview = colouringRel ? `data:image/png;base64,${(await sharp(path.join(dir, colouringRel)).resize(700, 700, { fit: 'inside' }).flatten({ background: '#ffffff' }).png().toBuffer()).toString('base64')}` : null;
const md2html = (md) => md.split('\n').map((l) => (l.startsWith('## ') ? `<h3>${esc(l.slice(3))}</h3>` : l.startsWith('# ') ? '' : /^\d+\. /.test(l) ? `<p class="li">${esc(l)}</p>` : l.trim() ? `<p>${esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')}</p>` : '')).join('');
const pdfHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 16mm 14mm; }
body { font: 10.5pt/1.5 "Segoe UI", Arial, sans-serif; color: #1d2330; }
h1 { font-size: 24pt; margin: 0 0 4px; } h2 { font-size: 14pt; margin: 22px 0 8px; border-bottom: 2px solid #e8a33d; padding-bottom: 4px; } h3 { font-size: 11pt; margin: 12px 0 4px; }
.sub { color: #5a6475; margin: 0 0 12px; } img.hero { width: 100%; border-radius: 8px; margin: 8px 0; }
.views { display: flex; gap: 8px; } .views img { width: 24%; background: #f3f4f7; border-radius: 6px; }
table { border-collapse: collapse; width: 100%; } td, th { border-bottom: 1px solid #e3e6ec; padding: 4px 6px; text-align: left; vertical-align: top; } th { background: #f6f2ea; }
ul { padding-left: 18px; margin: 4px 0; } li.ok::marker { color: #2e8b57; } .bad { color: #b3261e; } .warn { color: #9a6700; } code { background: #f1f3f6; padding: 0 3px; }
.tree { columns: 2; font: 9pt Consolas, monospace; } p { margin: 3px 0; } .li { margin-left: 8px; }
</style></head><body>
<h1>${esc(title)}</h1><p class="sub">${esc(premium ? 'Complete character pack' : 'Game-ready character pack')} · ${esc(new Date(meta.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
${hero ? `<img class="hero" src="${hero}">` : ''}
<p>${esc(copy.description || meta.description || '')}</p>
${views.length ? `<div class="views">${views.map((v) => `<img src="${v}">`).join('')}</div>` : ''}
<h2>Specifications</h2><table>
<tr><th>Triangles</th><td>${esc(specs.polygons.triangles?.toLocaleString('en-GB') ?? 'n/a')}${meta.remeshed ? ' (remeshed for rigging)' : ''}</td></tr>
<tr><th>Size</th><td>${esc(size ? `${size[0]} × ${size[1]} × ${size[2]} m` : fig.height ? `${fig.height} m tall` : 'n/a')}</td></tr>
<tr><th>Textures</th><td>${esc(textures.map((t) => `${t.map} ${t.width}×${t.height}`).join(', ') || 'none (flat material colours)')}${missingMaps.length ? ` - not in the model: ${esc(missingMaps.join(', '))}` : ''}</td></tr>
<tr><th>Skeleton</th><td>${esc(specs.rig ? `${specs.rig.bones} bones${specs.rig.humanoid ? ', humanoid' : ''}${specs.rig.rest_pose ? `, ${specs.rig.rest_pose}` : ''} (${specs.rig.rigged_by})` : 'none')}</td></tr>
<tr><th>Formats</th><td>${esc(formats.join(', '))}</td></tr></table>
<h2>Animations (${clips.length})</h2><table><tr><th>Clip</th><th>File</th><th>Length</th><th>Formats</th></tr>${clips.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.file)}</td><td>${c.seconds ?? '-'} s</td><td>${esc(c.formats.join(', '))}</td></tr>`).join('') || '<tr><td colspan="4">None</td></tr>'}</table>
${colouringPreview ? `<h2>Character Art &amp; Colouring Page</h2><p>Includes character artwork (${characterArtFiles.length} file${characterArtFiles.length === 1 ? '' : 's'}) and printable Line Studio colouring page (${colouringPageFiles.length} file${colouringPageFiles.length === 1 ? '' : 's'}) in <code>${esc(F.art)}/</code>.</p><img class="hero" style="max-height:360px;object-fit:contain;border:1px solid #e3e6ec" src="${colouringPreview}">` : ''}
<h2>What's inside</h2><div class="tree">${Object.keys(files).sort().map((k) => `${esc(k)}<br>`).join('')}</div>
${left.length ? `<p class="bad">Left out (failed the quality check): ${esc(left.join(', '))}</p>` : ''}
<h2>Importing</h2>${md2html(importMd)}
<h2>Quality check - ${counts.passed} passed, ${counts.warnings} warnings, ${counts.failed} failed</h2>
<ul>${checks.map((c) => `<li class="${c.level === 'ok' ? 'ok' : c.level}">${c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✕'} ${esc(c.title)}${c.detail ? ` <span style="color:#5a6475">- ${esc(c.detail)}</span>` : ''}</li>`).join('')}</ul>
${notesAll.length ? `<h2>Notes</h2><ul>${notesAll.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
<h2>Licence</h2>${licence.split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}
</body></html>`;
let pdf = null;
try {
  const { chromium } = await import('playwright');
  const b = await chromium.launch();
  try { const p = await b.newPage(); await p.setContent(pdfHtml, { waitUntil: 'load' }); pdf = await p.pdf({ format: 'A4', printBackground: true }); } finally { await b.close(); }
} catch (e) { left.push(`README.pdf (could not be drawn: ${e.message})`); }

if (pdf) files[`${F.docs}/README.pdf`] = Buffer.from(pdf);
files[`${F.docs}/Specifications.json`] = Buffer.from(JSON.stringify(specs, null, 2));
files[`${F.docs}/Licence.txt`] = Buffer.from(licence);
files[`${F.docs}/README.txt`] = Buffer.from(readmeTxt);
if (!premium) {
  files[`${F.docs}/Import_Instructions.md`] = Buffer.from(importMd);
  files[`${F.docs}/Model_Specifications.md`] = Buffer.from(modelMd);
  files[`${F.docs}/Animation_List.md`] = Buffer.from(animMd);
}
specs.files = Object.keys(files).sort();
files[`${F.docs}/Specifications.json`] = Buffer.from(JSON.stringify(specs, null, 2));

const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`${name}/${k}`, new Uint8Array(v)])), { level: 6 });
const zipName = `${name}.zip`;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.zip'))) fs.rmSync(path.join(dir, f)); // one current ZIP
fs.writeFileSync(path.join(dir, zipName), zip);

// The ZIP opened again: every file there, none empty, and the essentials present.
const problems = [];
try {
  const back = unzipSync(new Uint8Array(fs.readFileSync(path.join(dir, zipName))));
  for (const [k, v] of Object.entries(files)) {
    const got = back[`${name}/${k}`];
    if (!got) problems.push(`${k} missing from the ZIP`);
    else if (got.length !== v.length || !got.length) problems.push(`${k} damaged in the ZIP`);
  }
  if (!Object.keys(files).some((k) => /Character_(Rigged|Static)\.glb$/.test(k))) problems.push('no model passed the quality check');
  if (!pdf) problems.push('README.pdf missing');
} catch (e) { problems.push(`the ZIP doesn't open: ${e.message}`); }
console.log(JSON.stringify({ zip: zipName, bytes: zip.length, files: Object.keys(files).sort(), left, verified: !problems.length, problems, counts }));
