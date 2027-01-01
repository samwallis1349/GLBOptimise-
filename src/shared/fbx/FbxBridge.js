import { convertFbxFiles, isFbx, isObj, isZip, needsConversion } from './fbxToGlb.js';

/**
 * Native FBX & OBJ format bridge for GLB/glTF tools:
 * - Extends file inputs to accept `.fbx` and/or `.obj,.mtl` (plus `.zip` bundles)
 * - Intercepts picker & drag-drop files in capture phase, converts FBX/OBJ
 *   (with .mtl & textures) to binary GLB in-browser, and replays them into the tool
 * - Displays an explicit Accepted Formats bar above the tool
 * - Optionally offers one-click `.fbx` and/or `.obj (+ .mtl) ZIP` downloads
 *   straight after the tool exports a `.glb`.
 *
 * Tools opt in via `fbxInput`, `fbxOutput`, `objInput`, `objOutput` in shared/config/tools.js.
 *
 * @returns {HTMLElement|null} the note, for the caller to place
 */
export function FbxBridge(tool, container) {
  const fbx = Boolean(tool.fbxInput);
  const obj = Boolean(tool.objInput);
  if (!fbx && !obj) return null;

  const inputs = [...container.querySelectorAll('input[type="file"]')].filter((el) => /\.glb|\.gltf|gltf/i.test(el.accept));
  if (!inputs.length) return null;

  for (const input of inputs) {
    const parts = input.accept.split(',').map((s) => s.trim()).filter(Boolean);
    const add = (ext) => { if (!parts.some((p) => p.toLowerCase() === ext)) parts.push(ext); };
    if (fbx) add('.fbx');
    if (obj) {
      add('.obj');
      add('.mtl');
      // Allow picking .obj + .mtl + textures together even on single-model tools;
      // convertFbxFiles merges them into one .glb before the tool receives them.
      if (!input.multiple) input.multiple = true;
    }
    add('.zip');
    input.accept = parts.join(',');
  }

  const inFormats = ['GLB', 'glTF', ...(fbx ? ['FBX'] : []), ...(obj ? ['OBJ'] : [])];
  const outFormats = ['GLB', ...(tool.fbxOutput ? ['FBX'] : []), ...(tool.objOutput ? ['OBJ'] : [])];
  const tagLabel = tool.fbxOutput || tool.objOutput
    ? `${inFormats.join(' · ')} in → ${outFormats.join(' · ')} out`
    : `Accepts ${inFormats.join(' · ')}`;

  const extraIn = [fbx && 'FBX', obj && 'OBJ (+ .mtl & textures)'].filter(Boolean).join(' or ');
  const extraOut = [
    tool.fbxOutput && 'FBX (with rig & animations)',
    tool.objOutput && 'OBJ + MTL (.zip)',
  ].filter(Boolean).join(' or ');

  const note = document.createElement('aside');
  note.className = 'fbx-bridge';
  note.innerHTML = `
    <span class="fbx-bridge__tag">${tagLabel}</span>
    <span class="fbx-bridge__text">Drop ${extraIn} here (with textures or zipped) — converted to GLB in your browser automatically.${extraOut ? ` After downloading a GLB, grab it as ${extraOut} too.` : ''}</span>
    <button type="button" class="btn btn--secondary fbx-bridge__out fbx-bridge__out--fbx" hidden></button>
    <button type="button" class="btn btn--secondary fbx-bridge__out fbx-bridge__out--obj" hidden></button>`;
  const text = note.querySelector('.fbx-bridge__text');
  if (tool.fbxOutput || tool.objOutput) offerAltExports(note, container, { fbx: Boolean(tool.fbxOutput), obj: Boolean(tool.objOutput) });

  const say = (message, kind = '') => {
    text.textContent = message;
    note.dataset.state = kind;
  };

  const opts = { fbx, obj };
  const isCandidate = (f) => (fbx && isFbx(f)) || (obj && isObj(f)) || isZip(f);
  const replaying = new WeakSet();

  async function convert(files) {
    const names = files.filter(isCandidate).map((f) => f.name).join(', ');
    say(`Converting ${names} to GLB…`, 'busy');
    const result = await convertFbxFiles(files, opts);
    const done = result.converted.map((c) => `${c.from} → ${c.to}${c.clips ? ` (${c.clips} clip${c.clips === 1 ? '' : 's'})` : ''}`).join(', ');
    say(`Converted ${done}. ${tool.name} is now working on the GLB.${result.notes.length ? ` ${result.notes.join(' ')}` : ''}`, result.notes.length ? 'warn' : 'ok');
    const transfer = new DataTransfer();
    for (const file of result.files) transfer.items.add(file);
    return transfer;
  }

  const fail = (err) => say(`Couldn't convert that model: ${err?.message || err}. Try 3D Model Converter, or export it as GLB from your 3D app.`, 'bad');

  // Picker: hold the change event, swap the files, replay it.
  container.addEventListener('change', async (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file' || replaying.has(event)) return;
    const files = [...(input.files || [])];
    if (!files.some(isCandidate)) return;
    event.stopImmediatePropagation();
    try {
      if (!(await needsConversion(files, opts))) return replay();
      input.files = (await convert(files)).files;
    } catch (err) {
      fail(err);
      return;
    }
    replay();
    function replay() {
      const again = new Event('change', { bubbles: true });
      replaying.add(again);
      input.dispatchEvent(again);
    }
  }, true);

  // Drop: grab the entries now (the browser empties them after we yield),
  // walk folders, convert, then replay the drop with plain files.
  container.addEventListener('drop', async (event) => {
    if (replaying.has(event) || !event.dataTransfer) return;
    const items = [...(event.dataTransfer.items || [])];
    const entries = items.map((item) => (item.kind === 'file' && item.webkitGetAsEntry ? item.webkitGetAsEntry() : null)).filter(Boolean);
    const direct = [...(event.dataTransfer.files || [])];
    const hasFolder = entries.some((e) => e.isDirectory);
    if (!hasFolder && !direct.some(isCandidate)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const target = event.target;
    try {
      const files = hasFolder ? await flatten(entries) : direct;
      const transfer = (await needsConversion(files, opts)) ? await convert(files) : toTransfer(files);
      const again = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: event.clientX, clientY: event.clientY });
      replaying.add(again);
      target.dispatchEvent(again);
    } catch (err) {
      fail(err);
    }
  }, true);

  return note;
}

/**
 * FBX / OBJ out: when the tool downloads a .glb (via a temporary <a download>),
 * keep a copy of the GLB bytes and offer one-click .fbx and/or .obj (+ .mtl) ZIP copies.
 */
function offerAltExports(note, container, { fbx = false, obj = false } = {}) {
  const fbxBtn = note.querySelector('.fbx-bridge__out--fbx');
  const objBtn = note.querySelector('.fbx-bridge__out--obj');
  let last = null;

  const onClick = (event) => {
    if (!container.isConnected) return document.removeEventListener('click', onClick, true);
    const link = event.target instanceof Element ? event.target.closest('a[download]') : null;
    if (!link || !/\.glb$/i.test(link.download) || !link.href.startsWith('blob:')) return;
    const base = link.download.replace(/\.glb$/i, '');
    // Started now, before the tool revokes the blob URL straight after its click.
    const bytes = fetch(link.href).then((r) => r.arrayBuffer());
    last = { base, fbxName: `${base}.fbx`, objName: `${base}-obj.zip`, bytes };
    if (fbx && fbxBtn) {
      fbxBtn.hidden = false;
      fbxBtn.disabled = false;
      fbxBtn.textContent = `Download ${last.fbxName}`;
    }
    if (obj && objBtn) {
      objBtn.hidden = false;
      objBtn.disabled = false;
      objBtn.textContent = `Download ${last.objName}`;
    }
  };
  document.addEventListener('click', onClick, true);

  if (fbx && fbxBtn) {
    fbxBtn.addEventListener('click', async () => {
      if (!last) return;
      const { fbxName, bytes } = last;
      fbxBtn.disabled = true;
      fbxBtn.textContent = 'Writing FBX…';
      try {
        const { glbBytesToFbx } = await import('./glbBytesToFbx.js');
        const { downloadBlob } = await import('../utils/download.js');
        const result = await glbBytesToFbx(await bytes);
        downloadBlob(new Blob([result.bytes], { type: 'application/octet-stream' }), fbxName);
        fbxBtn.textContent = `Downloaded ${fbxName}`;
        const { meshes, triangles, textures, bones, animations } = result.stats;
        const parts = [`${meshes} mesh${meshes === 1 ? '' : 'es'}`, `${triangles.toLocaleString('en-GB')} triangles`, `${textures} texture${textures === 1 ? '' : 's'}`];
        if (bones) parts.push(`${bones} bones`);
        if (animations) parts.push(`${animations} animation${animations === 1 ? '' : 's'}`);
        note.querySelector('.fbx-bridge__text').textContent = `Saved ${fbxName}: ${parts.join(', ')}.${result.notes.length ? ` ${result.notes.join(' ')}` : ''}`;
        note.dataset.state = result.notes.length ? 'warn' : 'ok';
      } catch (err) {
        fbxBtn.textContent = `Download ${fbxName}`;
        note.querySelector('.fbx-bridge__text').textContent = `Couldn't write the FBX: ${err?.message || err}`;
        note.dataset.state = 'bad';
      } finally {
        fbxBtn.disabled = false;
      }
    });
  }

  if (obj && objBtn) {
    objBtn.addEventListener('click', async () => {
      if (!last) return;
      const { base, objName, bytes } = last;
      objBtn.disabled = true;
      objBtn.textContent = 'Writing OBJ + MTL…';
      try {
        const { glbBytesToObj } = await import('./glbBytesToObj.js');
        const { downloadBlob } = await import('../utils/download.js');
        const result = await glbBytesToObj(await bytes, base);
        downloadBlob(result.blob, result.filename || objName);
        objBtn.textContent = `Downloaded ${result.filename || objName}`;
        const { meshes, triangles, textures } = result.stats;
        const parts = [`${meshes} mesh${meshes === 1 ? '' : 'es'}`, `${triangles.toLocaleString('en-GB')} triangles`, `${textures} texture${textures === 1 ? '' : 's'}`];
        note.querySelector('.fbx-bridge__text').textContent = `Saved ${result.filename || objName}: ${parts.join(', ')}.${result.notes.length ? ` ${result.notes.join(' ')}` : ''}`;
        note.dataset.state = result.notes.length ? 'warn' : 'ok';
      } catch (err) {
        objBtn.textContent = `Download ${objName}`;
        note.querySelector('.fbx-bridge__text').textContent = `Couldn't write the OBJ: ${err?.message || err}`;
        note.dataset.state = 'bad';
      } finally {
        objBtn.disabled = false;
      }
    });
  }
}

function toTransfer(files) {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  return transfer;
}

async function flatten(entries) {
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) {
      out.push(await new Promise((resolve, reject) => entry.file(resolve, reject)));
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      for (;;) {
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await walk(child);
      }
    }
  };
  for (const entry of entries) await walk(entry);
  return out;
}
