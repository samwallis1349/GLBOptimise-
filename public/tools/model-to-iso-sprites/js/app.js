/**
 * Model → Isometric Sprites (Model to Iso Sprites; Model to Isometric merged in on 23 Nov): wires the page to the
 * stage, the live preview, the sprite renderer and the exporter. One state object; `refresh()` derives the rest.
 * Two modes share every setting: Animation Frames (sheet + JSON + ZIP of every frame) and Single Image (one PNG of
 * the frame and direction on the stage).
 */
import { Stage } from './stage.js';
import { Preview } from './preview.js';
import { SpriteRenderer } from './sprites.js';
import { makeSprites } from './export.js';
import { planFrames, countFrames, layoutSheet, clipTimes, frameName, slug } from './frames.js';
import { TILE_PRESETS, tilePreset, pxPerMetre, DIRECTION_SETS, STYLE_PRESETS, autoCell, DEFAULT_ANGLE, ANGLE_PRESETS, ANGLE_MIN, ANGLE_MAX, clampAngle, toRadians, tileHeight } from './presets.js';
import { loadFiles, ACCEPT, UserError } from '../../character-workshop/js/formats.js';
import { suggestCategories } from '../../character-workshop/js/animation.js';
import { disposeObject } from '../../character-workshop/js/dispose.js';

// 23 Nov 2026: the Runestone Guardian (rigged, ten clips) is the sample every tool opens with; units are auto-detected.
const SAMPLE = { url: '/vault/models/runestone-guardian.glb', name: 'runestone-guardian.glb' };
const CATALOG_MODELS = [
  { id: 'runestone-guardian', name: 'Runestone Guardian', file: 'runestone-guardian.glb', url: '/vault/models/runestone-guardian.glb', thumb: '/vault/runestone-guardian.webp', tag: 'Rigged · 10 clips', desc: 'Stone-and-rune guardian rigged for 8-direction walk, run, idle and attack sprite sheets.' },
  { id: 'benchbot-mascot', name: 'BenchBot (Our Robot)', file: 'benchbot-viewer.glb', url: '/vault/models/benchbot-viewer.glb?v=4', thumb: '/vault/benchbot-mascot.webp?v=4', tag: 'Rigged · 25 clips', desc: 'Our Neon Bot AssetBench mascot robot — rigged with Samba Dance, Idle, Walk, Run, Jump & Victory.' },
  { id: 'brass-knight', name: 'Brass Knight', file: 'brass-knight.glb', url: '/vault/models/brass-knight.glb', thumb: '/vault/brass-knight.webp', tag: 'Rigged · 10 clips', desc: 'Armoured clockwork paladin ready for crisp 8-direction combat and locomotion sprites.' },
  { id: 'robot-character', name: 'Robot Character', file: 'robot-character.glb', url: '/vault/models/robot-character.glb', thumb: '/vault/robot-character.webp', tag: 'Stylised Character', desc: 'Compact stylised workshop bot ideal for isometric town NPCs and tile-aligned renders.' },
  { id: 'futuristic-drone', name: 'Futuristic Drone', file: 'futuristic-drone.glb', url: '/vault/models/futuristic-drone.glb', thumb: '/vault/futuristic-drone.webp', tag: 'Sci-Fi Unit', desc: 'Hovering recon drone for isometric sci-fi tactics, base builders and HUD icons.' },
  { id: 'dual-payload-quadcopter', name: 'Dual Payload Quadcopter', file: 'dual-payload-quadcopter.glb', url: '/vault/models/dual-payload-quadcopter.glb', thumb: '/vault/dual-payload-quadcopter.webp', tag: 'Sci-Fi Vehicle', desc: 'Heavy tactical quadcopter with crisp hard-surface silhouette across all 8 angles.' },
  { id: 'gilded-guardian-shield', name: 'Gilded Guardian Shield', file: 'gilded-guardian-shield.glb', url: '/vault/models/gilded-guardian-shield.glb', thumb: '/vault/gilded-guardian-shield.webp', tag: 'Fantasy Prop', desc: 'Ornate metallic shield — ideal for single-image isometric inventory & loot icons.' },
  { id: 'runic-battle-axe', name: 'Runic Battle Axe', file: 'runic-battle-axe.glb', url: '/vault/models/runic-battle-axe.glb', thumb: '/vault/runic-battle-axe.webp', tag: 'Fantasy Weapon', desc: 'Engraved two-handed battle axe ready for crisp 2:1 pixel-aligned weapon sprites.' },
  { id: 'golden-rococo-chaise', name: 'Golden Rococo Chaise', file: 'golden-rococo-chaise.glb', url: '/vault/models/golden-rococo-chaise.glb', thumb: '/vault/golden-rococo-chaise.webp', tag: 'Environment Prop', desc: 'Detailed ornate lounge prop for isometric interiors and room tilesets.' },
];
const $ = (id) => document.getElementById(id);
const DIR_LABEL = { n: 'N', ne: 'NE', e: 'E', se: 'SE', s: 'S', sw: 'SW', w: 'W', nw: 'NW' };

const state = {
  loaded: null, modelName: '', clips: [], selected: new Set(), travel: new Map(),
  units: 'auto', heightM: 1.75, facing: 0, polys: 0,
  tile: 'standard', angle: DEFAULT_ANGLE, cellMode: 'auto', base: null, baseManual: false, fit: null,
  dirCount: 8, dir: 'se',
  fps: 12, frameCount: 10, loopSafe: true, inPlace: true,
  mode: 'anim', singleRes: 1024, background: 'transparent', bgColour: '#111827',
  stylePreset: 'clean', style: { ...STYLE_PRESETS.clean },
  maxWidth: 4096, wantZip: true, pattern: '{model}_iso_{anim}_{dir}_{num}',
  previewClip: null, frame: 0, playing: true, busy: false, result: null,
};

const stage = new Stage();
const preview = new Preview($('previewCanvas'), stage);
const sprites = new SpriteRenderer(stage);

// ---------------------------------------------------------------- helpers
function toast(text, detail = '', kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = text;
  if (detail) { const s = document.createElement('small'); s.textContent = detail; el.append(s); }
  $('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 9000 : 4000);
}
function setPressed(group, value) {
  group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(value))));
}
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
const selectedClips = () => state.clips.filter((c) => state.selected.has(c));
const pixelK = () => (state.style.pixel ? state.style.pixelScale : 1);
const timesFor = (clip) => clipTimes(clip.duration, { fps: state.fps, frameCount: state.frameCount, loopSafe: state.loopSafe });
const bgFill = () => (state.background === 'solid' ? state.bgColour : null);
const ANIM_SIZES = ['auto', '128', '256', '512'];
const SINGLE_SIZES = ['512', '1024', '2048', '4096'];

function unitScale() {
  const raw = stage.rawHeight || 1;
  if (state.units === 'm') return 1;
  if (state.units === 'cm') return 0.01;
  if (state.units === 'height') return state.heightM / raw;
  return raw > 20 ? 0.01 : 1;
}

/** Cell size and base point for the current settings. */
function geometry() {
  const { tileW } = tilePreset(state.tile);
  const ppm = pxPerMetre(tileW);
  const fit = state.fit ?? stage.metrics();
  const elev = toRadians(state.angle);
  const auto = autoCell({ height: fit.height, reach: fit.reach, tileW, margin: 1.08, elevation: elev });
  const k = pixelK();
  let cell = auto.cell;
  let anchor = { ...auto.anchor };
  if (state.cellMode !== 'auto') {
    cell = Number(state.cellMode);
    anchor = { x: cell / 2, y: Math.max(1, cell - (auto.cell - auto.anchor.y)) };
  }
  cell = Math.ceil(cell / k) * k;
  if (state.baseManual && state.base) anchor = { x: state.base.x, y: state.base.y };
  anchor = { x: Math.round(anchor.x / k) * k, y: Math.round(anchor.y / k) * k };
  anchor.x = Math.min(Math.max(0, anchor.x), cell); anchor.y = Math.min(Math.max(0, anchor.y), cell);
  return { tileW, ppm, cell, anchor, autoCell: auto.cell, elev, angle: state.angle };
}

function rows() {
  return planFrames({ model: state.modelName || 'model', clips: selectedClips(), dirs: DIRECTION_SETS[state.dirCount], fps: state.fps, frameCount: state.frameCount, loopSafe: state.loopSafe, pattern: state.pattern });
}

// ---------------------------------------------------------------- model loading
async function openFiles(files, opts = {}) {
  if (!files?.length || state.busy) return;
  state.busy = true;
  $('emptyMsg').textContent = 'Loading…'; $('emptyMsg').hidden = false;
  try {
    const loaded = await loadFiles(files);
    if (state.loaded) { stage.clearModel(); disposeObject(state.loaded.root); state.loaded.dispose?.(); }
    state.loaded = loaded;
    state.modelName = loaded.source.fileName.replace(/\.[^.]+$/, '');
    state.clips = (loaded.clips || []).filter((c) => c.duration > 0 && c.tracks.length);
    stage.setModel(loaded.root);
    state.units = opts.height ? 'height' : 'auto';
    if (opts.height) state.heightM = opts.height;
    $('units').value = state.units; $('heightM').value = state.heightM;
    state.facing = 0; $('rotation').value = '0';
    state.polys = 0;
    loaded.root.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; state.polys += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3; } });
    state.baseManual = false;
    stage.setUnits(unitScale(), state.facing);
    pickDefaultClips();
    state.frame = 0;
    showModel(loaded);
    remeasure();
    toast(`Loaded ${loaded.source.fileName}`, `${state.clips.length} animation${state.clips.length === 1 ? '' : 's'}`);
  } catch (error) {
    console.error(error);
    if (!state.loaded) $('emptyMsg').textContent = 'Drop a model, or try the Runestone Guardian.';
    toast(error instanceof UserError ? error.message : 'Could not open that file.', error.detail || error.message, 'error');
  } finally {
    state.busy = false;
    $('emptyMsg').hidden = !!state.loaded;
    refresh();
  }
}

async function loadCatalogModel(item) {
  if (!item) return;
  try {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = new File([await res.blob()], item.file, { type: 'model/gltf-binary' });
    await openFiles([file], { height: item.height });
    syncModelChooserLoaded(item.id);
  } catch (error) {
    toast(`${item.name} could not be loaded`, error.message, 'error');
  }
}

async function loadSample() {
  return loadCatalogModel(CATALOG_MODELS[0]);
}

let chooserIdx = 0;
let chooserLoadedId = CATALOG_MODELS[0].id;

function syncModelChooserLoaded(id) {
  chooserLoadedId = id;
  renderModelChooser(0);
}

function renderModelChooser(dir = 0) {
  const track = $('mcTrack');
  if (!track) return;
  const n = CATALOG_MODELS.length;
  const at = (i) => CATALOG_MODELS[((i % n) + n) % n];
  const cur = at(chooserIdx);
  const prev = at(chooserIdx - 1);
  const next = at(chooserIdx + 1);

  $('mcPrev').querySelector('img').src = prev.thumb;
  $('mcPrev').setAttribute('aria-label', `Previous model: ${prev.name}`);
  $('mcCurrentImg').src = cur.thumb;
  $('mcCurrentImg').alt = cur.name;
  $('mcNext').querySelector('img').src = next.thumb;
  $('mcNext').setAttribute('aria-label', `Next model: ${next.name}`);
  $('mcCount').textContent = `${String(chooserIdx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  $('mcTag').textContent = cur.tag;
  $('mcName').textContent = cur.name;
  $('mcDesc').textContent = cur.desc;

  const isLoaded = chooserLoadedId === cur.id;
  $('mcBadge').textContent = isLoaded ? 'LOADED ✓' : 'SELECT';
  $('mcLoadBtn').textContent = isLoaded ? 'Loaded on Stage ✓' : `Load ${cur.name} →`;
  const sel = $('mcSelect');
  if (sel && sel.value !== cur.id) sel.value = cur.id;

  if (dir !== 0) {
    track.classList.remove('is-from-right', 'is-from-left');
    void track.offsetWidth;
    track.classList.add(dir > 0 ? 'is-from-right' : 'is-from-left');
  }
}

function initModelChooser() {
  const track = $('mcTrack');
  if (!track) return;
  const sel = $('mcSelect');
  if (sel) {
    sel.innerHTML = CATALOG_MODELS.map((m, i) => `<option value="${m.id}">${String(i + 1).padStart(2, '0')} · ${m.name}</option>`).join('');
    sel.onchange = () => {
      const idx = CATALOG_MODELS.findIndex((m) => m.id === sel.value);
      if (idx >= 0) {
        const dir = idx >= chooserIdx ? 1 : -1;
        chooserIdx = idx;
        renderModelChooser(dir);
        loadCatalogModel(CATALOG_MODELS[chooserIdx]);
      }
    };
  }
  const step = (d) => {
    chooserIdx = (chooserIdx + d + CATALOG_MODELS.length) % CATALOG_MODELS.length;
    renderModelChooser(d);
    loadCatalogModel(CATALOG_MODELS[chooserIdx]);
  };
  $('mcPrevBtn').onclick = () => step(-1);
  $('mcNextBtn').onclick = () => step(1);
  $('mcPrev').onclick = () => step(-1);
  $('mcNext').onclick = () => step(1);
  $('mcCurrent').onclick = () => loadCatalogModel(CATALOG_MODELS[chooserIdx]);
  $('mcLoadBtn').onclick = () => loadCatalogModel(CATALOG_MODELS[chooserIdx]);
  $('mcUploadBtn').onclick = (e) => { e.stopPropagation(); $('fileInput').click(); };
  renderModelChooser(0);
}

function pickDefaultClips() {
  state.selected.clear();
  state.travel.clear();
  for (const c of state.clips) state.travel.set(c, stage.rootTravel(c));
  const s = suggestCategories(state.clips);
  for (const id of ['idle', 'walk', 'run']) if (s[id]) state.selected.add(s[id].clip);
  if (!state.selected.size && state.clips[0]) state.selected.add(state.clips[0]);
  state.previewClip = [...state.selected][0] ?? null;
}

function showModel(loaded) {
  $('dropEmpty').hidden = true; $('modelRow').hidden = false;
  $('modelName').textContent = loaded.source.fileName;
  let skinned = false;
  loaded.root.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
  $('modelInfo').textContent = `${skinned ? 'Rigged' : 'Not rigged'} · ${state.clips.length} clip${state.clips.length === 1 ? '' : 's'} · ${(loaded.source.fileSize / 1048576).toFixed(1)} MB`;
  renderClipList();
}

// ---------------------------------------------------------------- measuring (debounced: it skins every vertex)
const remeasure = debounce(() => {
  if (!stage.model) { state.fit = null; refresh(); return; }
  state.fit = stage.measure(selectedClips(), state.inPlace);
  refresh();
}, 120);

// ---------------------------------------------------------------- UI rendering
function renderClipList() {
  const box = $('clipList');
  box.textContent = '';
  if (!state.clips.length) {
    const p = document.createElement('p'); p.className = 'note';
    p.textContent = state.loaded ? 'This model has no animations, so you get one still frame per direction.' : 'No animations yet. A model without clips makes one still frame per direction.';
    box.append(p); return;
  }
  if (state.clips.length > 3) {
    const tools = document.createElement('div'); tools.className = 'clips-tools';
    for (const [label, fn] of [['Select all', () => state.clips.forEach((c) => state.selected.add(c))], ['None', () => state.selected.clear()]]) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.onclick = () => { fn(); onClipsChanged(); };
      tools.append(b);
    }
    box.append(tools);
  }
  for (const clip of state.clips) {
    const l = document.createElement('label');
    l.className = 'clip' + ((state.travel.get(clip) ?? 0) > 0.05 ? ' moves' : '');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = state.selected.has(clip);
    cb.onchange = () => { cb.checked ? state.selected.add(clip) : state.selected.delete(clip); if (cb.checked) state.previewClip = clip; onClipsChanged(); };
    const n = document.createElement('span'); n.className = 'name'; n.textContent = clip.name || 'Unnamed'; n.title = clip.name;
    const f = document.createElement('span'); f.className = 'n'; f.dataset.clipFrames = '';
    f.textContent = `${timesFor(clip).length} frames`;
    l.append(cb, n, f);
    box.append(l);
  }
}

function onClipsChanged() {
  if (!state.selected.has(state.previewClip)) state.previewClip = selectedClips()[0] ?? null;
  state.frame = 0;
  renderClipList();
  remeasure();
  refresh();
}

function renderPreviewClipSelect() {
  const sel = $('previewClip');
  sel.textContent = '';
  if (!state.clips.length) { const o = new Option(state.loaded ? 'No animations: still pose' : 'Load a model first', ''); sel.append(o); sel.disabled = true; return; }
  sel.disabled = false;
  const extra = selectedClips().length - 1;
  state.clips.forEach((c, i) => {
    const o = new Option(`${c.name || `Clip ${i + 1}`}${c === state.previewClip && extra > 0 ? ` (+${extra} more)` : ''}`, String(i));
    o.selected = c === state.previewClip; sel.append(o);
  });
}

function previewTimes() {
  return state.previewClip ? timesFor(state.previewClip) : [0];
}

function renderFrameStrip() {
  const strip = $('frameStrip');
  const times = previewTimes();
  if (strip.childElementCount !== times.length) {
    strip.textContent = '';
    times.forEach((_, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `Frame ${i + 1}`);
      b.onclick = () => { state.playing = false; state.frame = i; syncPlay(); drawPreview(true); };
      strip.append(b);
    });
  }
  [...strip.children].forEach((b, i) => b.classList.toggle('on', i === state.frame));
}

function syncPlay() {
  $('playBtn').classList.toggle('playing', state.playing);
  $('playBtn').setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
}

let lastGeom = null;
function refresh() {
  const g = geometry();
  lastGeom = g;
  const has = !!stage.model;
  const k = pixelK();
  stage.setStyle({ outline: state.style.outline, ppm: g.ppm / k, lighting: state.style.lighting, brightness: state.style.brightness ?? 1, shadow: state.style.shadow });
  preview.setElevation(g.elev);

  // mode (tabs + dock toggle); every setting persists across modes
  const single = state.mode === 'single';
  $('setupView').dataset.mode = state.mode;
  for (const t of [$('tabAnim'), $('tabSingle')]) t.setAttribute('aria-selected', String(t.dataset.mode === state.mode));
  setPressed($('dockMode'), state.mode);
  $('makeBtn').textContent = single ? 'Download PNG' : 'Download ZIP — All Frames';
  $('snapBtn').disabled = !has || state.busy;

  // stage chips
  $('chipModel').textContent = has ? state.loaded.source.fileName : 'No model';
  $('chipPolys').hidden = !has; $('chipPolys').textContent = `${Math.round(state.polys).toLocaleString()} tris`;
  $('chipFrame').hidden = !has || !state.previewClip;

  // size chips: frame size for animation (tile scale by default), image size for a single PNG
  const sizes = single ? SINGLE_SIZES : ANIM_SIZES;
  const current = single ? String(state.singleRes) : String(state.cellMode);
  const chips = $('resChips');
  if (chips.dataset.mode !== state.mode) {
    chips.dataset.mode = state.mode; chips.textContent = '';
    for (const v of [...sizes, 'custom']) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v;
      b.textContent = v === 'auto' ? 'Auto' : v === 'custom' ? 'Custom' : v; chips.append(b);
    }
  }
  const isCustom = !sizes.includes(current) || $('resCustom').dataset.on === '1';
  chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(isCustom ? b.dataset.v === 'custom' : b.dataset.v === current)));
  $('resCustom').hidden = !isCustom;
  $('resLabel').textContent = single ? 'Image size (px)' : 'Frame size (px) · Auto = tile scale';
  setPressed($('bgSeg'), state.background);
  $('bgColourWrap').hidden = state.background !== 'solid';
  $('dockBg').setAttribute('aria-pressed', String(state.background === 'solid'));
  $('dockBg').textContent = state.background === 'solid' ? 'Background: solid' : 'Background: clear';
  $('viewport').style.background = state.background === 'solid' ? state.bgColour : '';
  $('frameCount').value = state.frameCount; $('frameCountOut').textContent = String(state.frameCount);
  $('fthumbsLabel').textContent = single ? 'Pose · click a frame to render it' : 'Frames · click one to jump';

  // units note
  const scale = unitScale();
  const h = stage.rawHeight * scale;
  $('heightWrap').hidden = state.units !== 'height';
  const note = $('unitsNote');
  note.classList.remove('warn');
  if (!has) note.textContent = '';
  else {
    note.textContent = `Stands ${h.toFixed(2)} m tall in the game world.`;
    if (state.units === 'auto' && (h > 4 || h < 0.2)) { note.textContent += ' That looks off: use "Set height…" to fix it.'; note.classList.add('warn'); }
  }

  // rotation
  $('rotationOut').textContent = `${Math.round(state.facing)}°`;
  if (document.activeElement !== $('rotation')) $('rotation').value = String(Math.round(state.facing));

  // camera & scale
  $('ppmOut').textContent = `${g.ppm.toFixed(1)} px`;
  $('cellOut').textContent = `${g.cell} px`;
  const th = tileHeight(g.tileW, g.angle);
  $('tileTag').textContent = `tile ${g.tileW} × ${Math.abs(th - Math.round(th)) < 0.01 ? Math.round(th) : th.toFixed(1)}`;
  $('angleOut').textContent = `${+g.angle.toFixed(2)}°`;
  $('angleStat').textContent = `${+g.angle.toFixed(1)}°`;
  if (document.activeElement !== $('angleRange')) $('angleRange').value = g.angle;
  const anglePreset = ANGLE_PRESETS.find((p) => Math.abs(p.deg - g.angle) < 0.01);
  $('anglePreset').value = anglePreset ? String(anglePreset.deg) : 'custom';
  $('angleNote').textContent = Math.abs(g.angle - 30) < 0.01
    ? 'True 2:1: tiles come out exactly twice as wide as they are tall.'
    : `Tiles come out ${g.tileW} × ${th.toFixed(1)} px (${(g.tileW / th).toFixed(2)}:1). Use the same angle for every model in one game.`;

  // base point
  if (document.activeElement !== $('baseX')) $('baseX').value = g.anchor.x;
  if (document.activeElement !== $('baseY')) $('baseY').value = g.anchor.y;
  $('baseX').max = $('baseY').max = g.cell;
  $('baseState').textContent = state.baseManual ? 'Manual' : has ? 'Feet found' : 'Auto';
  $('baseState').classList.toggle('manual', state.baseManual);
  $('baseNote').textContent = `The pixel in each ${g.cell} px cell that lands on the tile centre.`;
  $('baseTag').textContent = `base ${g.anchor.x}, ${g.anchor.y}`;

  // directions
  const dirs = DIRECTION_SETS[state.dirCount];
  if (!dirs.includes(state.dir)) state.dir = dirs.includes('se') ? 'se' : dirs[0];
  document.querySelectorAll('#compass button').forEach((b) => {
    b.classList.toggle('on', dirs.includes(b.dataset.dir));
    b.disabled = !dirs.includes(b.dataset.dir);
    b.setAttribute('aria-pressed', String(b.dataset.dir === state.dir));
  });
  $('dirNote').textContent = state.dirCount === 1 ? 'One view, facing south-east.' : `All ${state.dirCount} render. Click one to preview it.`;
  setPressed($('dirCount'), state.dirCount);

  // animations + style controls
  setPressed($('fpsSeg'), state.fps);
  document.querySelectorAll('[data-clip-frames]').forEach((el, i) => { el.textContent = `${timesFor(state.clips[i]).length} frames`; });
  $('styleSel').value = state.stylePreset ?? $('styleSel').value;
  $('lighting').value = state.style.lighting;
  $('brightnessWrap').hidden = state.style.lighting !== 'custom';
  $('brightness').value = String(state.style.brightness ?? 1);
  $('brightnessOut').textContent = `${Math.round((state.style.brightness ?? 1) * 100)}%`;
  $('outline').value = state.style.outline;
  $('outlineOut').textContent = `${state.style.outline} px`;
  $('shadow').checked = state.style.shadow;
  $('pixel').checked = state.style.pixel;
  $('pixelOpts').hidden = !state.style.pixel;
  $('pixelScale').value = String(state.style.pixelScale);
  $('levels').value = String(state.style.levels);
  renderPreviewClipSelect();

  // export summary
  const r = rows();
  const total = countFrames(r);
  const layout = layoutSheet(r, g.cell, state.maxWidth);
  const clips = selectedClips();
  $('sumFrames').textContent = has ? `${total} frame${total === 1 ? '' : 's'} · ${state.dirCount} direction${state.dirCount === 1 ? '' : 's'}` : 'Load a model first';
  $('sumParts').textContent = has ? (clips.length ? '= ' + clips.map((c) => `${c.name} ${timesFor(c).length}`).join(' + ') + `, each from ${state.dirCount} side${state.dirCount === 1 ? '' : 's'}` : '= one still frame per direction') : '';
  $('sumSheet').textContent = has ? `= sheet ${layout.width} × ${layout.height} px, ${g.cell} px cells` : '';
  const ex = r[0]?.frames[Math.min(3, (r[0]?.frames.length ?? 1) - 1)];
  $('patternEx').textContent = (ex ? ex.name : frameName(state.pattern, { model: 'guard', anim: 'walk', dir: 'se', frame: 3 })) + '.png';
  const tooBig = layout.width > 16384 || layout.height > 16384;
  $('makeBtn').disabled = !has || state.busy || (!single && tooBig);
  $('makeBtn').title = !single && tooBig ? 'The sheet is too big for a browser. Pick fewer clips, directions or frames.' : '';

  renderFrameStrip();
  syncPlay();
  drawPreview(true);
  updateThumbs();
  updateFrameThumbs();
}

// ---------------------------------------------------------------- preview loop
let lastStep = 0;
let exactDirty = true;
function drawPreview(force = false) {
  const times = previewTimes();
  if (state.frame >= times.length) state.frame = 0;
  const g = lastGeom ?? geometry();
  stage.setDirection(state.dir);
  if (stage.model) stage.pose(state.previewClip, times[state.frame], state.inPlace);
  const fit = state.fit ?? stage.metrics();
  preview.zoom = state.zoom ?? 1;
  preview.resize(stage.model ? fit.height : 1.8);
  preview.setHelpers({ refs: $('showRefs').checked });
  const showExact = $('showSprite').checked && !!stage.model;
  // With "Exact sprite" on, the model is drawn by the sprite renderer and laid over the grid.
  stage.center.visible = !showExact; stage.shadow.visible = !showExact && !!state.style.shadow && !!stage.model;
  preview.render();
  stage.center.visible = true; stage.shadow.visible = !!state.style.shadow && !!stage.model;
  const box = preview.cellBox(g);
  const cb = $('cellBox');
  cb.hidden = !$('showCell').checked || !stage.model;
  Object.assign(cb.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.size}px`, height: `${box.size}px` });
  cb.firstElementChild.style.left = `${g.anchor.x * box.scale}px`;
  cb.firstElementChild.style.top = `${g.anchor.y * box.scale}px`;
  const img = $('exactImg');
  img.hidden = !showExact;
  if (showExact && (force || exactDirty)) {
    sprites.configure({ tileW: g.tileW, cell: g.cell, anchor: g.anchor, pixel: state.style.pixel, pixelScale: state.style.pixelScale, levels: state.style.levels, elevation: g.elev });
    img.src = sprites.render().toDataURL('image/png');
    Object.assign(img.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.size}px`, height: `${box.size}px` });
    exactDirty = false;
  }
  $('previewInfo').textContent = stage.model
    ? `${state.previewClip?.name ?? 'Still'} · ${DIR_LABEL[state.dir]} · frame ${state.frame + 1} of ${times.length}`
    : 'No model yet';
  $('timeOut').textContent = `${times[state.frame].toFixed(2)} / ${(state.previewClip?.duration ?? 0).toFixed(2)} s`;
  $('chipFrame').textContent = `frame ${state.frame + 1} / ${times.length}`;
  [...$('frameThumbs').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === state.frame)));
  [...$('frameStrip').children].forEach((b, i) => b.classList.toggle('on', i === state.frame));
}

function loop(t) {
  requestAnimationFrame(loop);
  if (document.hidden || $('setupView').hidden || state.busy) return;
  if (state.playing && state.mode === 'anim' && stage.model && state.previewClip) {
    if (t - lastStep >= 1000 / state.fps) {
      lastStep = t;
      state.frame = (state.frame + 1) % previewTimes().length;
      exactDirty = true;
      drawPreview();
    }
  } else if (resized) { resized = false; drawPreview(true); }
}
let resized = false;
new ResizeObserver(() => { resized = true; if (!state.playing) drawPreview(true); }).observe($('viewport'));

// ---------------------------------------------------------------- direction thumbnails (real sprite renders)
const updateThumbs = debounce(() => {
  const box = $('thumbs');
  box.textContent = '';
  if (!stage.model || state.busy) return;
  const g = lastGeom ?? geometry();
  sprites.configure({ tileW: g.tileW, cell: g.cell, anchor: g.anchor, pixel: state.style.pixel, pixelScale: state.style.pixelScale, levels: state.style.levels, elevation: g.elev });
  const t = previewTimes()[0];
  for (const dir of DIRECTION_SETS[state.dirCount]) {
    stage.setDirection(dir);
    stage.pose(state.previewClip, t, state.inPlace);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'thumb'; b.setAttribute('aria-pressed', String(dir === state.dir));
    b.setAttribute('aria-label', `Preview ${DIR_LABEL[dir]}`);
    const img = new Image(); img.alt = ''; img.src = sprites.render().toDataURL('image/png');
    if (state.style.pixel) img.style.imageRendering = 'pixelated';
    const s = document.createElement('span'); s.textContent = DIR_LABEL[dir];
    b.append(img, s);
    b.onclick = () => { state.dir = dir; refresh(); };
    box.append(b);
  }
  drawPreview(true);
}, 250);

// ---------------------------------------------------------------- frame thumbnails (every sampled frame, this direction)
const updateFrameThumbs = debounce(() => {
  const box = $('frameThumbs');
  box.textContent = '';
  if (!stage.model || state.busy) return;
  const g = lastGeom ?? geometry();
  sprites.configure({ tileW: g.tileW, cell: g.cell, anchor: g.anchor, pixel: state.style.pixel, pixelScale: state.style.pixelScale, levels: state.style.levels, elevation: g.elev });
  stage.setDirection(state.dir);
  previewTimes().forEach((t, i) => {
    stage.pose(state.previewClip, t, state.inPlace);
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-label', `Frame ${i + 1}`); b.setAttribute('aria-pressed', String(i === state.frame));
    const img = new Image(); img.alt = ''; img.src = sprites.render().toDataURL('image/png');
    if (state.style.pixel) img.style.imageRendering = 'pixelated';
    const n = document.createElement('span'); n.textContent = String(i + 1);
    b.append(img, n);
    b.onclick = () => { state.playing = false; state.frame = i; syncPlay(); drawPreview(true); };
    box.append(b);
  });
  drawPreview(true);
}, 300);

// ---------------------------------------------------------------- single image (one PNG of the stage's frame and direction)
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
async function downloadSingle() {
  if (!stage.model || state.busy) return;
  state.busy = true; refresh();
  try {
    await nextFrame();
    const g = geometry();
    const k = pixelK();
    // Same camera and framing as the sprites, scaled so the sprite cell fills the chosen image size.
    const res = Math.max(32, Math.min(4096, Math.round(Number(state.singleRes) || 1024)));
    const f = res / g.cell;
    sprites.configure({ tileW: g.tileW * f, cell: res, anchor: { x: g.anchor.x * f, y: g.anchor.y * f }, pixel: state.style.pixel, pixelScale: state.style.pixelScale, levels: state.style.levels, elevation: g.elev });
    stage.setStyle({ ppm: (g.ppm * f) / k });
    stage.setDirection(state.dir);
    stage.pose(state.previewClip, previewTimes()[state.frame], state.inPlace);
    const img = sprites.render();
    const out = document.createElement('canvas'); out.width = out.height = res;
    const ctx = out.getContext('2d');
    if (bgFill()) { ctx.fillStyle = bgFill(); ctx.fillRect(0, 0, res, res); }
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the PNG.');
    const name = frameName(state.pattern, { model: state.modelName || 'model', anim: state.previewClip?.name ?? 'still', dir: state.dir, frame: state.frame }) + '.png';
    saveBlob(blob, name);
    toast(`Saved ${name}`, `${res} × ${res} px`);
  } catch (error) {
    console.error(error);
    toast('Could not save the image', error.message, 'error');
  } finally {
    state.busy = false;
    refresh(); // back to the sprite framing
  }
}

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const primary = () => (state.mode === 'single' ? downloadSingle() : make());

function setMode(mode) {
  if (mode !== 'anim' && mode !== 'single') return;
  state.mode = mode;
  if (mode === 'single') state.playing = false;
  $('resCustom').dataset.on = '';
  refresh();
}

function resetView() { state.zoom = 1; drawPreview(true); }

// ---------------------------------------------------------------- export
let urls = [];
async function make() {
  if (!stage.model || state.busy) return;
  state.busy = true;
  $('makeBtn').disabled = true;
  $('progress').hidden = false;
  const setP = (p, text) => { $('progressBar').style.width = `${Math.round(p * 100)}%`; $('progressText').textContent = text; };
  setP(0, 'Starting');
  try {
    const g = geometry();
    const r = rows();
    const travel = {};
    for (const c of selectedClips()) travel[c.name] = state.travel.get(c) ?? 0;
    const result = await makeSprites({
      stage, sprites, rows: r, onProgress: setP,
      cfg: { cell: g.cell, anchor: g.anchor, tileW: g.tileW, fps: state.fps, loopSafe: state.loopSafe, inPlace: state.inPlace, maxWidth: state.maxWidth, model: state.modelName, pixel: state.style.pixel, pixelScale: state.style.pixelScale, levels: state.style.levels, wantZip: true, travel, elevation: g.elev, angle: g.angle, background: bgFill() },
    });
    state.result = result;
    showResult(result);
    if (result.zipBlob) saveBlob(result.zipBlob, slug(state.modelName) + '-iso-frames.zip'); // the primary button downloads the ZIP
  } catch (error) {
    console.error(error);
    toast('Could not make the sprites', error.message, 'error');
  } finally {
    state.busy = false;
    $('progress').hidden = true;
    refresh();
  }
}

function showResult(res) {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const png = url(res.sheetBlob);
  $('sheetImg').src = png;
  $('sheetImg').parentElement.classList.toggle('pixelated', state.style.pixel);
  $('sheetDims').textContent = `${res.layout.width} × ${res.layout.height} · ${res.atlas.meta.cell.w} px cells`;
  const set = (id, href, name, label) => { const a = $(id); a.href = href; a.download = name; a.firstChild.textContent = label ?? name; };
  set('dlPng', png, res.base + '.png');
  set('dlJson', url(new Blob([res.json], { type: 'application/json' })), res.base + '.json');
  $('dlZip').hidden = !res.zipBlob;
  if (res.zipBlob) { set('dlZip', url(res.zipBlob), slug(state.modelName) + '-frames.zip'); $('zipCount').textContent = `${res.total} PNGs`; }
  const anims = Object.keys(res.atlas.animations);
  $('resultLine').textContent = `${state.loaded.source.fileName} → ${res.total} frames, ${state.dirCount} direction${state.dirCount === 1 ? '' : 's'}, ${anims.join(' and ')}, all on the same base point.`;
  $('checks').textContent = '';
  for (const c of res.checks) {
    const d = document.createElement('div'); d.className = 'check';
    const b = document.createElement('span'); b.className = 'badge ' + c.level; b.textContent = c.level;
    const t = document.createElement('span'); t.textContent = c.text;
    d.append(b, t); $('checks').append(d);
  }
  const [name, frame] = Object.entries(res.atlas.frames)[Math.min(3, res.total - 1)];
  const inner = Object.entries(frame).map(([k, v]) => `  "${k}": ${JSON.stringify(v).replace(/([:,])/g, '$1 ').replace(/^\{/, '{ ').replace(/\}$/, ' }')}`);
  $('jsonSample').textContent = `"${name}": {\n${inner.join(',\n')}\n}`;
  $('setupView').hidden = true; $('resultView').hidden = false;
  window.scrollTo({ top: 0 });
}

// ---------------------------------------------------------------- events
$('tilePreset').append(...TILE_PRESETS.map((p) => new Option(p.label, p.id)));
// Camera angle (22 Nov): a preset, or any angle between ANGLE_MIN and ANGLE_MAX on the slider.
$('anglePreset').append(...ANGLE_PRESETS.map((p) => new Option(p.label, String(p.deg))), new Option('Custom (use the slider)', 'custom'));
Object.assign($('angleRange'), { min: ANGLE_MIN, max: ANGLE_MAX, step: 0.5, value: DEFAULT_ANGLE });
const setAngle = (deg) => { state.angle = clampAngle(deg); state.baseManual = false; refresh(); };
$('anglePreset').onchange = (e) => { if (e.target.value !== 'custom') setAngle(Number(e.target.value)); else $('angleRange').focus(); };
$('angleRange').oninput = (e) => setAngle(Number(e.target.value));
$('fileInput').accept = ACCEPT;
$('browseBtn').onclick = () => $('fileInput').click();
$('drop').onclick = () => $('fileInput').click();
$('drop').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } };
$('fileInput').onchange = (e) => { openFiles([...e.target.files]); e.target.value = ''; };
$('sampleBtn').onclick = loadSample;
for (const t of [$('drop'), $('viewport')]) {
  t.addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('over'); });
  t.addEventListener('dragleave', () => $('drop').classList.remove('over'));
  t.addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); openFiles([...e.dataTransfer.files]); });
}
$('units').onchange = (e) => { state.units = e.target.value; if (state.units === 'height' && stage.model) $('heightM').value = state.heightM = +(stage.rawHeight * unitScaleFor('auto')).toFixed(2) || 1.75; applyUnits(); };
function unitScaleFor(u) { const keep = state.units; state.units = u; const s = unitScale(); state.units = keep; return s; }
$('heightM').oninput = (e) => { const v = parseFloat(e.target.value); if (v > 0) { state.heightM = v; applyUnits(); } };
$('rotation').oninput = (e) => { state.facing = Number(e.target.value); applyUnits(); };
document.querySelectorAll('[data-rot]').forEach((b) => b.addEventListener('click', () => {
  state.facing = b.dataset.rot === 'reset' ? 0 : (((state.facing + Number(b.dataset.rot)) % 360) + 360) % 360;
  applyUnits();
}));
function applyUnits() { stage.setUnits(unitScale(), state.facing); state.baseManual = false; remeasure(); refresh(); }

$('tilePreset').onchange = (e) => { state.tile = e.target.value; state.baseManual = false; refresh(); };
const setSize = (v) => {
  if (state.mode === 'single') state.singleRes = Math.max(32, Math.min(4096, Number(v) || 1024));
  else { state.cellMode = v === 'auto' ? 'auto' : String(Math.max(32, Math.min(1024, Number(v) || 256))); state.baseManual = false; }
  refresh();
};
$('resChips').onclick = (e) => {
  const v = e.target.closest('button')?.dataset.v; if (!v) return;
  if (v === 'custom') { $('resCustom').dataset.on = '1'; $('resCustom').hidden = false; $('resCustom').focus(); refresh(); return; }
  $('resCustom').dataset.on = ''; setSize(v);
};
$('resCustom').onchange = (e) => { const n = Math.round(Number(e.target.value)); if (n > 0) setSize(String(n)); };
$('bgSeg').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { state.background = v; refresh(); } };
$('bgColour').oninput = (e) => { state.bgColour = e.target.value; refresh(); };
$('dockBg').onclick = () => { state.background = state.background === 'solid' ? 'transparent' : 'solid'; refresh(); };
$('frameCount').oninput = (e) => { state.frameCount = Number(e.target.value); state.frame = 0; renderClipList(); refresh(); };
for (const t of [$('tabAnim'), $('tabSingle')]) t.onclick = () => setMode(t.dataset.mode);
$('dockMode').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) setMode(v); };
$('snapBtn').onclick = downloadSingle;
$('resetView').onclick = resetView;
// Drop a model anywhere on the stage card, not just the drop zone.
for (const t of [document.querySelector('.stagecard')]) {
  t.addEventListener('dragover', (e) => { e.preventDefault(); t.classList.add('over'); });
  t.addEventListener('dragleave', () => t.classList.remove('over'));
  t.addEventListener('drop', (e) => { e.preventDefault(); t.classList.remove('over'); if (e.target.closest('#viewport')) return; openFiles([...e.dataTransfer.files]); });
}
// Keys: Space play/pause · ←/→ previous/next frame · Ctrl+S export · Esc reset view.
document.addEventListener('keydown', (e) => {
  const typing = e.target.closest?.('input, select, textarea, [contenteditable]');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!$('makeBtn').disabled) primary(); return; }
  if (typing || $('setupView').hidden) return;
  if (e.key === 'Escape') { resetView(); return; }
  if (!stage.model) return;
  if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); if (state.mode === 'anim') { state.playing = !state.playing; syncPlay(); } return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const n = previewTimes().length;
    state.playing = false; syncPlay();
    state.frame = (state.frame + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
    drawPreview(true);
  }
});
const setBase = (x, y) => { const g = geometry(); state.base = { x: Math.round(x), y: Math.round(y) }; state.baseManual = true; void g; refresh(); };
$('baseX').onchange = () => setBase(+$('baseX').value, +$('baseY').value);
$('baseY').onchange = () => setBase(+$('baseX').value, +$('baseY').value);
document.querySelectorAll('[data-nudge]').forEach((b) => b.addEventListener('click', () => {
  const [dx, dy] = b.dataset.nudge.split(',').map(Number);
  const g = geometry(); const k = pixelK();
  setBase(g.anchor.x + dx * k, g.anchor.y + dy * k);
}));
$('baseAuto').onclick = () => { state.baseManual = false; refresh(); };

$('dirCount').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { state.dirCount = Number(v); refresh(); } };
$('compass').onclick = (e) => { const d = e.target.closest('button')?.dataset.dir; if (d) { state.dir = d; refresh(); } };
$('fpsSeg').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { state.fps = Number(v); state.frame = 0; refresh(); } };
$('loopSafe').onchange = (e) => { state.loopSafe = e.target.checked; state.frame = 0; refresh(); };
$('inPlace').onchange = (e) => { state.inPlace = e.target.checked; remeasure(); refresh(); };
$('previewClip').onchange = (e) => {
  const clip = state.clips[Number(e.target.value)] ?? null;
  if (clip && !state.selected.has(clip)) { state.selected.clear(); state.selected.add(clip); } // one clip; "More clips" adds others
  state.previewClip = clip; state.frame = 0; renderClipList(); remeasure(); refresh();
};
$('playBtn').onclick = () => { state.playing = !state.playing; syncPlay(); };

$('styleSel').onchange = (e) => {
  const v = e.target.value; if (!STYLE_PRESETS[v]) return;
  const keepLight = state.style.lighting !== 'soft' && state.style.lighting !== 'flat' ? { lighting: state.style.lighting, brightness: state.style.brightness } : {};
  state.stylePreset = v; state.style = { ...STYLE_PRESETS[v], ...keepLight }; state.baseManual = false; refresh();
};
const custom = () => { state.stylePreset = null; };
$('outline').oninput = (e) => { state.style.outline = Number(e.target.value); custom(); refresh(); };
$('shadow').onchange = (e) => { state.style.shadow = e.target.checked; custom(); refresh(); };
$('lighting').onchange = (e) => { state.style.lighting = e.target.value; refresh(); };
$('brightness').oninput = (e) => { state.style.brightness = Number(e.target.value); refresh(); };
$('pixel').onchange = (e) => { state.style.pixel = e.target.checked; custom(); refresh(); };
$('pixelScale').onchange = (e) => { state.style.pixelScale = Number(e.target.value); custom(); refresh(); };
$('levels').onchange = (e) => { state.style.levels = Number(e.target.value); custom(); refresh(); };

$('maxWidth').onchange = (e) => { state.maxWidth = Number(e.target.value); refresh(); };
$('pattern').oninput = (e) => { state.pattern = e.target.value || '{model}_iso_{anim}_{dir}_{num}'; refresh(); };
$('makeBtn').onclick = primary;
$('backBtn').onclick = () => { $('resultView').hidden = true; $('setupView').hidden = false; state.result = null; refresh(); };
for (const id of ['showRefs', 'showCell', 'showSprite']) $(id).onchange = () => drawPreview(true);
$('zoomIn').onclick = () => { state.zoom = Math.min(4, (state.zoom ?? 1) * 1.25); drawPreview(true); };
$('zoomOut').onclick = () => { state.zoom = Math.max(0.4, (state.zoom ?? 1) / 1.25); drawPreview(true); };

// Tell the AssetBench wrapper how tall the page is.
if (window.parent !== window) {
  new ResizeObserver(() => window.parent.postMessage({ type: 'assetbench:height', height: Math.ceil(document.body.getBoundingClientRect().height) + 2 }, '*')).observe(document.body);
}

initModelChooser();
refresh();
requestAnimationFrame(loop);
// Open with the Guardian loaded, so the tool shows itself working (not on a data-saver connection).
if (!navigator.connection?.saveData) loadSample();

// Read-only hooks for automated tests.
window.__modelToIsoSprites = {
  state, stage, geometry, rows, loadSample, make, downloadSingle, setMode,
  openFiles,
  get result() { return state.result; },
};
