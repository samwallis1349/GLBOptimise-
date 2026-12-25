import { esc } from './render.js';
import { applyNames, isJunkName, listNames, replaceGlbJson, ruleNames, describeMaterial, textureName, tidy } from '../../shared/glb/assetNames.js';
import { askAi, smallJpeg } from '../../shared/utils/askAi.js';
import { downloadBlob } from '../../shared/utils/download.js';

/**
 * GLB Inspector's Names tab (23 Dec 2026): suggests names for meshes, materials, textures, clips and bones that only
 * have throwaway ones ("Cube.001"), and search tags for the whole asset. Nothing changes until the visitor has seen
 * the list and downloads it. Logic: shared/glb/assetNames.js. AI: worker/api/assetWriter.js, sent one picture sheet.
 */
const SHEET_PARTS = 15;
const MAX_SHEETS = 3;
const MAX_ROWS = 250;
const GROUPS = [
  ['parts', 'Parts', 'part'], ['materials', 'Materials', 'material'], ['textures', 'Textures', 'texture'],
  ['clips', 'Animation clips', 'clip'], ['bones', 'Bones', 'bone'],
];
const keyOf = (x) => `${x.kind}:${x.index}`;

export function namesState(rawJson, fileName) {
  const list = listNames(rawJson);
  const n = { g: rawJson, list, fileName, values: {}, on: {}, tags: '', title: '', touched: new Set(), showAll: false, busy: false, note: '', error: '', ran: false };
  fill(n, ruleNames(rawJson, list, fileName));
  return n;
}

export const junkCount = (n) => GROUPS.reduce((sum, [g]) => sum + n.list[g].filter((x) => x.junk).length, 0);

/** Takes suggestions for everything the visitor hasn't typed over, then renames textures after their materials. */
function fill(n, names) {
  for (const [key, name] of Object.entries(names)) if (!n.touched.has(key)) { n.values[key] = name; n.on[key] ??= !key.startsWith('bone:'); }
  retitleTextures(n);
}
function retitleTextures(n) {
  const names = chosen(n);
  for (const t of n.list.textures) if (t.junk && !n.touched.has(keyOf(t))) {
    const name = textureName(n.g, t, names);
    if (name) { n.values[keyOf(t)] = name; n.on[keyOf(t)] ??= true; } else delete n.values[keyOf(t)];
  }
}
const chosen = (n) => Object.fromEntries(Object.entries(n.values).filter(([k, v]) => n.on[k] && tidy(v)));

export function renderNames(n, playingClip = null) {
  const junk = junkCount(n);
  const count = Object.keys(chosen(n)).length;
  const tags = n.tags.split(',').map((t) => t.trim()).filter(Boolean);
  return `
    <div class="ig-names">
      <p class="ig-names__lead">${junk ? `<strong>${junk}</strong> ${junk === 1 ? 'thing has' : 'things have'} no useful name. Check the suggestions, then download.` : 'Everything here already has a real name. You can still add tags, or change any name.'}</p>
      <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" data-names="ai" ${n.busy ? 'disabled' : ''}>${n.busy ? '<span class="ig-spinner"></span> Looking at the model…' : n.ran ? 'Ask AI again' : 'Name and tag with AI'}</button>
      <p class="ab-wb__note">Sends a small picture of the model and its current names to the AI. The model file stays on this device.</p>
      <p class="ig-names__msg${n.error ? ' is-error' : ''}" role="status">${esc(n.error || n.note)}</p>
      <label class="ig-names__tags"><span>Tags</span><input type="text" data-names-tags value="${esc(n.tags)}" placeholder="sword, medieval, weapon" maxlength="400"></label>
      <label class="ig-names__check"><input type="checkbox" data-names-all ${n.showAll ? 'checked' : ''}> Show names that are already fine</label>
      ${GROUPS.map(([g, label]) => group(n, g, label, playingClip)).join('')}
      <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" data-names="download" ${count || tags.length ? '' : 'disabled'}>${downloadLabel(count, tags.length)}</button>
      <p class="ab-wb__note">Only the names${tags.length ? ' and tags' : ''} change. Shapes, textures and animation stay exactly the same. If a game project already looks things up by name, update it there too.</p>
    </div>`;
}
const downloadLabel = (count, tags) => (count ? `Download with ${count} new ${count === 1 ? 'name' : 'names'}` : tags ? 'Download with tags' : 'Nothing to change yet');

function group(n, g, label, playingClip) {
  const items = n.list[g];
  const rows = items.filter((x) => n.showAll || x.junk);
  if (!rows.length) return '';
  const help = g === 'bones'
    ? (rows.some((b) => n.values[keyOf(b)]) ? 'Off to start with: other animation files find bones by name, so only rename these if nothing else uses this skeleton.' : "Not named automatically: this skeleton isn't clearly a standing character.")
    : g === 'clips' && rows.some((c) => !c.clean) ? 'A clip’s movement can’t be named for you. Press play, then type what it is.' : '';
  const ticks = rows.filter((x) => n.values[keyOf(x)]);
  return `
    <section class="ig-names__group">
      <header><h4>${label}</h4>${ticks.length > 1 ? `<button type="button" class="ig-link" data-names-toggle="${g}">${ticks.every((x) => n.on[keyOf(x)]) ? 'Untick all' : 'Tick all'}</button>` : ''}</header>
      ${help ? `<p class="ab-wb__note">${help}</p>` : ''}
      ${rows.slice(0, MAX_ROWS).map((x) => row(n, x, playingClip)).join('')}
      ${rows.length > MAX_ROWS ? `<p class="ab-wb__note">${rows.length - MAX_ROWS} more aren’t shown, but suggested names for them are included.</p>` : ''}
    </section>`;
}

function row(n, x, playingClip) {
  const key = keyOf(x);
  const old = x.name || 'no name';
  return `
    <div class="ig-name-row" data-name-key="${key}">
      <input type="checkbox" data-name-on aria-label="Rename ${esc(old)}" ${n.on[key] ? 'checked' : ''} ${x.locked ? 'disabled' : ''}>
      <span class="ig-name-row__old" title="${esc(old)}">${esc(old)}</span>
      ${x.locked ? '<span class="ig-name-row__lock">Kept: an engine uses this name</span>'
        : `<input type="text" data-name-text aria-label="New name for ${esc(old)}" maxlength="63" placeholder="New name" value="${esc(n.values[key] ?? '')}">`}
      ${x.kind === 'clip' ? `<button type="button" class="ig-link" data-names-play="${x.index}">${playingClip === x.index ? 'Stop' : 'Play'}</button>` : ''}
    </div>`;
}

/** Typing and ticking: kept without redrawing, so the cursor stays put. */
export function onNamesInput(n, target, panel) {
  if (target.matches('[data-names-all]')) { n.showAll = target.checked; return true; }
  if (target.matches('[data-names-tags]')) n.tags = target.value;
  const rowEl = target.closest('[data-name-key]');
  if (rowEl) {
    const key = rowEl.dataset.nameKey;
    if (target.matches('[data-name-text]')) {
      n.values[key] = target.value;
      n.touched.add(key);
      n.on[key] = Boolean(tidy(target.value));
      rowEl.querySelector('[data-name-on]').checked = n.on[key];
    } else n.on[key] = target.checked;
    if (key.startsWith('material:')) {
      retitleTextures(n);
      for (const t of n.list.textures) { const input = panel.querySelector(`[data-name-key="${keyOf(t)}"] [data-name-text]`); if (input && !n.touched.has(keyOf(t))) input.value = n.values[keyOf(t)] ?? ''; }
    }
  }
  const button = panel.querySelector('[data-names="download"]');
  const count = Object.keys(chosen(n)).length, tags = n.tags.split(',').filter((t) => t.trim()).length;
  button.textContent = downloadLabel(count, tags);
  button.disabled = !count && !tags;
  return false;
}

export function toggleGroup(n, g) {
  const rows = n.list[g].filter((x) => n.values[keyOf(x)] && !x.locked && (n.showAll || x.junk));
  const on = !rows.every((x) => n.on[keyOf(x)]);
  rows.forEach((x) => { n.on[keyOf(x)] = on; });
}

const place = (b, all) => {
  const at = (axis, low, high) => { const span = all.max[axis] - all.min[axis] || 1; const c = ((b.min[axis] + b.max[axis]) / 2 - all.min[axis]) / span; return c < 0.34 ? low : c > 0.66 ? high : ''; };
  return [at('y', 'bottom', 'top'), at('z', 'back', 'front'), at('x', "object's right side", "object's left side")].filter(Boolean).join(', ') || 'middle';
};

/** Asks the AI, a sheet of parts at a time. Falls back to the names worked out from the file. */
export async function askForNames(n, viewer) {
  if (!viewer?.model) throw new Error('The preview has to load first.');
  const parts = n.list.parts.filter((p) => p.junk && viewer.meshObjects.get(p.index)?.length)
    .map((p) => ({ ...p, box: viewer.partBounds(p.index) }))
    .sort((a, b) => b.box.size - a.box.size);
  const all = viewer.partBounds(null);
  // a plain colour is exact in the file (the AI mixed them up); only a textured material needs looking at
  const materials = n.list.materials.filter((m) => m.junk && describeMaterial(n.g.materials[m.index]).startsWith('Textured')).slice(0, 24);
  const sheets = [];
  for (let i = 0; i < Math.min(parts.length, SHEET_PARTS * MAX_SHEETS); i += SHEET_PARTS) sheets.push(parts.slice(i, i + SHEET_PARTS));
  if (!sheets.length) sheets.push([]);
  const got = {};
  for (const [s, sheet] of sheets.entries()) {
    const image = await smallJpeg(viewer.partSheet(sheet.map((p) => p.index)), 1024);
    const j = await askAi('/api/ai/name-parts', {
      image, file: n.fileName,
      parts: sheet.map((p, i) => ({ n: i + 1, note: `${place(p.box, all)}; ${Math.max(1, Math.round((p.box.size / all.size) * 100))}% of the model's size; material ${p.materials.map((m) => n.g.materials[m].name && !isJunkName(n.g.materials[m].name) ? n.g.materials[m].name : describeMaterial(n.g.materials[m])).join(' + ') || 'none'}` })),
      materials: s ? [] : materials.map((m, i) => ({ n: i + 1, note: `${describeMaterial(n.g.materials[m.index])}; on ${sheet.map((p, k) => (p.materials.includes(m.index) ? `part ${k + 1}` : '')).filter(Boolean).join(', ') || 'the model'}` })),
    });
    sheet.forEach((p, i) => { if (j.parts[i + 1]) got[keyOf(p)] = j.parts[i + 1]; });
    if (!s) {
      materials.forEach((m, i) => { if (j.materials[i + 1]) got[keyOf(m)] = j.materials[i + 1]; });
      n.tags ||= j.tags.join(', ');
      n.title = j.subject;
    }
  }
  fill(n, got);
  n.ran = true;
  const missed = parts.filter((p) => !got[keyOf(p)]).length;
  n.note = `${n.title ? `Looks like: ${n.title}. ` : ''}Check the names: the AI can get parts wrong.${missed ? ` ${missed} small ${missed === 1 ? 'part keeps' : 'parts keep'} a numbered name.` : ''}`;
}

/** The renamed file: a GLB with only its names changed, or the .gltf on its own. */
export async function downloadNamed(n, asset) {
  const tags = [...new Set(n.tags.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 30);
  const { gltf } = applyNames(n.g, chosen(n), { tags, title: n.title });
  const base = asset.name.replace(/\.[^.]+$/, '');
  if (asset.kind === 'glb') {
    const bytes = replaceGlbJson(new Uint8Array(await asset.main.arrayBuffer()), gltf);
    downloadBlob(new Blob([bytes], { type: 'model/gltf-binary' }), `${base}-named.glb`);
    return '';
  }
  downloadBlob(new Blob([JSON.stringify(gltf, null, 2)], { type: 'model/gltf+json' }), `${base}-named.gltf`);
  return 'Put the new .gltf next to the original .bin and textures.';
}
