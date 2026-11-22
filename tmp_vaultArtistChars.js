// 🧬 The Vault Artist's Character Factory page (17 Nov 2026): one production workspace - the input (an idea, or your
// own 3D model), then the chosen character's inspection or artwork, 3D preview with an animation player, rig +
// animation status with a strip per clip, quality check, product art (yours or drawn), the Kling action video and the
// download. The pipeline runs on the server (server/characterFactory.js); this only shows it and sends the buttons.
// Mixed into VaultArtistPanel (charPage / charClick / charInput / mountCharViewer).
import { CharViewer } from './charViewer.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const mb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const MAKERS = [['openai', 'OpenAI (best for matching views)'], ['gemini', 'Gemini'], ['flux', 'FLUX (free)'], ['auto', 'Auto (free first)'], ['mine', 'Use my pictures as they are']];
const SOURCES = [['model', 'The finished model'], ['splash', 'The main image'], ['front', 'The concept art'], ['image', 'A picture I pick']];
const PURPOSES = [['image', 'An image'], ['video', 'A video']];
const DRAWERS = [['flux', 'FLUX (free)'], ['gemini', 'Gemini (matches the model)'], ['openai', 'OpenAI (matches the model)'], ['auto', 'Auto (free first)']];
const SHAPES = [['wide', 'Landscape 3:2'], ['square', 'Square'], ['tall', 'Portrait 2:3']];
const RIGS = [['auto', 'Keep its rig if it has one (recommended)'], ['meshy', 'Rig it with Meshy (adds library animations)']];
const LINKS = [['ChatGPT', 'https://chatgpt.com/'], ['Dola', 'https://www.dola.com/'], ['Gemini', 'https://gemini.google.com/']];
const ICON = { waiting: '○', running: '◌', review: '👁', approved: '✓', done: '✓', failed: '✕' };
const SLOT = { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Attack', jump: 'Jump', death: 'Death', hit: 'Hit reaction', special: 'Special ability', victory: 'Victory', talking: 'Talking', walking: 'Walk', running: 'Run' };
const clipLabel = (k) => SLOT[k] ?? String(k).replace(/[-_]+/g, ' ').replace(/^\w/, (x) => x.toUpperCase());
const readAll = (files) => Promise.all([...files].map((file) => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok({ name: file.name, size: file.size, data: r.result }); r.onerror = fail; r.readAsDataURL(file); })));

export const charMixin = {
  charPage(d) {
    const f = (this.form.char ??= { mode: 'idea', name: '', description: '', style: 'stylised', via: 'openai', images: [], model: null, extras: [], rigMode: 'auto' });
    f.extras ??= []; f.mode ??= 'idea'; f.rigMode ??= 'auto';
    f.pSource ??= 'model'; f.pPurpose ??= 'image'; f.prompt ??= ''; f.drawVia ??= 'flux'; f.drawShape ??= 'wide'; f.drawRef ??= true;
    const chars = d.chars ?? [];
    const c = chars.find((x) => x.id === this.charSel) ?? chars[0] ?? null;
    if (c) this.charSel = c.id;
    const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const keyBox = this.charKey ? `<div class="sr-fields">
        <div class="sr-row"><input type="password" data-form="char" data-key="meshyKey" placeholder="Meshy API key (msy_…)" autocomplete="off"><button class="sr-btn is-gold" data-act="char-key" data-which="meshy">Save Meshy</button>${d.meshy ? '<button class="sr-mini" data-act="char-key" data-which="meshy" data-clear="1">Remove</button>' : ''}</div>
        <div class="sr-row2"><input type="password" data-form="char" data-key="klingAccess" placeholder="Kling access key" autocomplete="off"><input type="password" data-form="char" data-key="klingSecret" placeholder="Kling secret key" autocomplete="off"></div>
        <div class="sr-row"><button class="sr-btn is-gold" data-act="char-key" data-which="kling">Save Kling</button>${d.kling ? '<button class="sr-mini" data-act="char-key" data-which="kling" data-clear="1">Remove</button>' : ''}<span class="sr-note">Kling makes the 5-second action video (klingai.com → API keys).</span></div>
        <p class="sr-note">Kept on this PC in data/secrets.json; they never come back to the browser.</p></div>` : '';
    const mode = `<div class="sr-seg char-mode">${[['idea', '✦ From an idea'], ['upload', '⬆ Upload my model']].map(([k, l]) => `<button data-act="char-mode" data-mode="${k}" class="${f.mode === k ? 'is-on' : ''}">${l}</button>`).join('')}</div>`;
    const ideaForm = `<div class="sr-row2">
        <label class="sr-field"><span>Name</span><input data-form="char" data-key="name" maxlength="60" placeholder="e.g. Brass Knight" value="${esc(f.name)}"></label>
        <label class="sr-field"><span>Style</span><select data-form="char" data-key="style">${opt((d.charStyles ?? []).map((s) => [s, s[0].toUpperCase() + s.slice(1)]), f.style)}</select></label>
      </div>
      <label class="sr-field"><span>Description</span><textarea rows="3" data-form="char" data-key="description" placeholder="Who they are, what they wear and carry, their build and colours">${esc(f.description)}</textarea></label>
      <div class="sr-row2">
        <label class="sr-field"><span>Artwork made by</span><select data-form="char" data-key="via">${opt(MAKERS, f.via)}</select></label>
        <label class="sr-field"><span>Reference picture + extra views (up to 4)</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple data-form="char" data-key="images"></label>
      </div>
      ${f.images.length ? `<div class="char-ups">${f.images.map((src, i) => `<span><img src="${src}" alt=""><button class="sr-mini" data-act="char-unup" data-i="${i}" title="Remove">✕</button></span>`).join('')}</div>` : ''}
      <div class="sr-row"><button class="sr-btn is-gold" data-act="char-go" ${f.name.trim() && (f.description.trim() || f.images.length) ? '' : 'disabled'}>✦ Generate character</button>
        <span class="char-links">More artwork: ${LINKS.map(([n, u]) => `<a class="sr-mini" href="${u}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join('')}</span></div>
      <p class="sr-note">Front, side and back artwork → you approve → Meshy 3D → rig → 5-10 animations → quality check → previews + splash → action video → ZIP. Only the artwork step waits for you.</p>`;
    const upForm = `<div class="sr-row2">
        <label class="sr-field"><span>Name</span><input data-form="char" data-key="name" maxlength="60" placeholder="e.g. Desert Ranger" value="${esc(f.name)}"></label>
        <label class="sr-field"><span>Rig</span><select data-form="char" data-key="rigMode">${opt(RIGS, f.rigMode)}</select></label>
      </div>
      <div class="sr-row2">
        <label class="sr-field"><span>Your model - GLB, GLTF, FBX, OBJ or a ZIP</span><input type="file" accept=".glb,.gltf,.fbx,.obj,.zip" data-form="char" data-key="model"></label>
        <label class="sr-field"><span>Its textures / .bin / .mtl (if not inside)</span><input type="file" multiple accept=".bin,.mtl,.png,.jpg,.jpeg,.webp,.tga,.bmp,.tif,.tiff" data-form="char" data-key="extras"></label>
      </div>
      ${f.model || f.extras.length ? `<div class="char-file">${[f.model, ...f.extras].filter(Boolean).map((x) => `<span>${esc(x.name)} · ${mb(x.size)}</span>`).join('')}${f.extras.length ? '<button class="sr-mini" data-act="char-unextras">Clear textures</button>' : ''}</div>` : ''}
      <label class="sr-field"><span>Description (for the listing - optional)</span><textarea rows="2" data-form="char" data-key="description" placeholder="Who they are, where they fit">${esc(f.description)}</textarea></label>
      <div class="sr-row"><button class="sr-btn is-gold" data-act="char-upload" ${f.model ? '' : 'disabled'}>⬆ Make the character pack</button></div>
      <p class="sr-note">Inspected → only what's broken is repaired, stood upright and centred → your rig kept (or Meshy rigs it) → animations → quality check → previews + splash → action video → ZIP. Your original file is kept untouched.</p>`;
    const input = `<section class="sr-card sr-edit" data-node="char-in"><header class="sr-head"><span>🧬 New character</span><small>${d.meshy ? 'Meshy ✓' : 'Meshy key needed for 3D'} · ${d.kling ? 'Kling ✓' : 'no Kling key'}</small><button class="sr-mini" data-act="char-keybox" title="API keys">⚙</button></header>
      ${keyBox}${mode}${f.mode === 'upload' ? upForm : ideaForm}</section>`;
    const list = chars.length ? `<div class="sr-chips char-list">${chars.map((x) => `<button class="sr-chip${x.id === c?.id ? ' is-on' : ''}" data-act="char-sel" data-id="${esc(x.id)}">${ICON[x.status === 'done' ? 'done' : x.status === 'review' ? 'review' : x.status === 'failed' ? 'failed' : 'running']} ${x.source === 'upload' ? '⬆ ' : ''}${esc(x.name)}</button>`).join('')}</div>` : '';
    return `<div class="vart-col">${input}${list}${c ? this.charWork(d, c) : '<p class="sr-empty">Characters you start show up here.</p>'}</div>`;
  },

  charWork(d, c) {
    const stages = c.stageList ?? d.charStages ?? [];
    const st = c.stages;
    const step = (k) => st[k] ?? { status: 'waiting' };
    const doneN = stages.filter(([k]) => ['done', 'approved'].includes(step(k).status)).length;
    const btns = (k, { approve = false } = {}) => {
      const s = step(k);
      if (s.status === 'running') return `<span class="sr-mini is-busy">${s.progress != null ? `${s.progress}%` : 'working…'}</span>`;
      return `${approve && s.status === 'review' ? `<button class="sr-btn is-gold" data-act="char-act" data-how="approve" data-stage="${k}">✓ Approve</button>` : ''}
        ${s.status === 'failed' ? `<button class="sr-btn" data-act="char-act" data-how="retry" data-stage="${k}">↻ Retry</button>` : ''}
        ${['review', 'approved', 'done', 'failed'].includes(s.status) ? `<button class="sr-mini" data-act="char-act" data-how="regenerate" data-stage="${k}" title="Make this step again (and every step after it)">Redo</button>` : ''}`;
    };
    const notes = (k) => [step(k).error ? `<p class="sr-note is-bad">✕ ${esc(step(k).error)}</p>` : '', ...(step(k).notes ?? []).map((n) => `<p class="sr-note char-note">• ${esc(n)}</p>`)].join('');
    const head = (k, title) => `<header class="sr-head"><span>${title}</span><small class="char-st is-${step(k).status}">${ICON[step(k).status] ?? ''} ${step(k).status}</small></header>`;
    const upload = c.source === 'upload';
    const progress = `<section class="sr-card char-prog"><header class="sr-head"><span>${upload ? '⬆ ' : ''}${esc(c.name)}</span><small>${doneN}/${stages.length}${upload ? ` · ${esc(c.original ?? '')}` : ` · ${esc(c.style)}`}</small><button class="sr-mini is-danger" data-act="char-act" data-how="delete" data-stage="" title="Delete this character and its files">🗑</button></header>
      <ol class="char-steps" style="--n:${stages.length}">${stages.map(([k, n]) => `<li class="is-${step(k).status}${c.stage === k && step(k).status === 'running' ? ' is-now' : ''}"><i>${ICON[step(k).status] ?? '○'}</i><small>${esc(n)}</small></li>`).join('')}</ol>
      <p class="sr-na-now" role="status">${esc(c.log?.[0]?.text ?? '')}${c.log?.[0] ? ` <small>${when(c.log[0].at)}</small>` : ''}</p></section>`;
    // Upload: what's in the file and what the clean-up did. Idea: the concept artwork.
    let first;
    if (upload) {
      const r = c.inspect;
      const fig = r ? [['Triangles', r.triangles?.toLocaleString('en-GB')], ['Vertices', r.vertices?.toLocaleString('en-GB')], ['Parts', r.meshes], ['Materials', Object.keys(r.materials ?? {}).length], ['Bones', r.skeleton?.bones ?? 'none'], ['Clips', r.clips?.length ?? 0], ['Size', r.size?.map((x) => +x.toFixed(2)).join(' × ')]] : [];
      first = `<section class="sr-card">${head('inspect', '🔎 Inspection')}
        ${r ? `<div class="char-figs">${fig.map(([k, v]) => `<span><small>${k}</small><b>${esc(v)}</b></span>`).join('')}</div>` : '<p class="sr-empty">Reading the file…</p>'}
        ${notes('inspect')}<div class="sr-row">${btns('inspect')}</div></section>
        <section class="sr-card">${head('process', '🧹 Clean-up')}
        ${notes('process') || '<p class="sr-empty">Repairs and exports show here.</p>'}<div class="sr-row">${btns('process')}</div></section>`;
    } else {
      first = `<section class="sr-card">${head('concept', '🎨 Artwork')}
        <div class="char-views">${['front', 'side', 'back'].map((v) => (c.concept?.[v] ? `<figure><img src="${esc(c.concept[v])}" alt="${v}"><figcaption>${v}</figcaption></figure>` : '')).join('') || '<p class="sr-empty">Drawing front, side and back…</p>'}</div>
        ${notes('concept')}<div class="sr-row">${btns('concept', { approve: true })}</div></section>`;
    }
    const glb = this.charClip ?? c.rigged ?? c.model ?? c.preview;
    const chips = [['', c.rigged ? 'Rest pose' : 'Model'], ...(c.animated ? [[c.animated, 'All clips']] : []), ...c.clips.map((x) => [x.glb, clipLabel(x.slot)])];
    const viewer = `<section class="sr-card">${head(upload ? 'process' : 'model', '🧊 3D preview')}
      ${glb ? '<div class="char-viewer" data-char-viewer></div>' : `<p class="sr-empty">The 3D model shows here once ${upload ? 'it has been read' : 'Meshy has made it'}.</p>`}
      ${c.clips.length ? `<div class="sr-chips">${chips.map(([u, n]) => `<button class="sr-chip${(this.charClip ?? '') === u ? ' is-on' : ''}" data-act="char-clip" data-url="${esc(u)}">${u ? '▶ ' : ''}${esc(n)}</button>`).join('')}</div>` : ''}
      ${upload ? '' : `${notes('model')}<div class="sr-row">${btns('model')}</div>`}</section>`;
    const strips = (c.animPreviews ?? []).length ? `<div class="char-strips">${c.animPreviews.map((p) => { const clip = c.clips.find((x) => x.glb.endsWith(`/${p.clip}.glb`)); return `<button class="${clip && this.charClip === clip.glb ? 'is-on' : ''}" data-act="char-clip" data-url="${esc(clip?.glb ?? '')}" title="Play it in the 3D preview"><b>▶ ${esc(clipLabel(p.clip))}</b><img src="${esc(p.src)}" alt="${esc(p.clip)} frames"></button>`; }).join('')}</div>` : '';
    const rigBtns = upload && ['done', 'failed'].includes(step('anim').status) ? (c.rigMode === 'meshy' ? '<button class="sr-mini" data-act="char-act" data-how="keeprig" data-stage="" title="Go back to the rig in your file">Use my own rig</button>' : c.ownRig ? '<button class="sr-mini" data-act="char-act" data-how="rerig" data-stage="" title="Re-rig a copy with Meshy and add its animation library (uses Meshy credits)">Rig with Meshy</button>' : '') : '';
    const rig = `<section class="sr-card">${head('anim', '🦴 Rig & animations')}
      <p class="sr-note">Rig: <b>${c.ownRig ? 'yours, kept' : esc(step('rig').status)}</b> · Animations: <b>${c.clips.length}</b>${c.clips.length ? ` (${c.clips.map((x) => esc(clipLabel(x.slot))).join(', ')})` : ''}</p>
      ${strips}${notes('rig')}${notes('anim')}<div class="sr-row">${btns('rig')}${btns('anim')}${rigBtns}</div></section>`;
    const checks = c.qc?.checks ?? [];
    const n = { ok: checks.filter((x) => x.level === 'ok').length, warn: checks.filter((x) => x.level === 'warn').length, bad: checks.filter((x) => x.level === 'bad').length };
    const shown = this.charAllChecks ? checks : checks.filter((x) => x.level !== 'ok');
    const qc = c.qc ? `<section class="sr-card">${head('qc', '🔍 Quality check')}
      <div class="char-counts"><span class="is-ok">✓ ${n.ok} passed</span><span class="is-warn">! ${n.warn} warnings</span><span class="is-bad">✕ ${n.bad} failed</span><button class="sr-mini" data-act="char-checks">${this.charAllChecks ? 'Problems only' : 'Show all'}</button></div>
      <div class="char-figs">${Object.entries(c.qc.figures ?? {}).map(([k, v]) => `<span><small>${esc(k)}</small><b>${esc(typeof v === 'number' ? v.toLocaleString('en-GB') : v)}</b></span>`).join('')}</div>
      <ul class="char-qc">${shown.slice(0, this.charAllChecks ? 400 : 40).map((x) => `<li class="is-${x.level}">${x.level === 'ok' ? '✓' : x.level === 'warn' ? '!' : '✕'} ${esc(x.title)}${x.detail ? ` <small>${esc(x.detail)}</small>` : ''}</li>`).join('') || '<li class="is-ok">✓ No problems</li>'}</ul>
      ${notes('qc')}<div class="sr-row">${btns('qc')}</div></section>` : '';
    const own = c.artwork ?? [];
    const product = `<section class="sr-card">${head('art', '🖼 Product art')}
      ${c.splash ? `<img class="char-splash" src="${esc(c.splash)}" alt="Main image">` : ''}
      ${c.previews.length ? `<div class="char-views is-4">${c.previews.map((p) => `<figure><img src="${esc(p.src)}" alt="${esc(p.view)}"><figcaption>${esc(p.view === 'back' ? 'rear' : p.view)}</figcaption></figure>`).join('')}</div>` : '<p class="sr-empty">Front, side, rear and three-quarter renders of the finished model show here.</p>'}
      ${c.copy ? `<p class="char-title">${esc(c.copy.title)}</p><p class="sr-note">${esc(c.copy.description)}</p><p class="sr-note">${(c.copy.tags ?? []).map((t) => `#${esc(t)}`).join(' ')}</p>` : ''}
      <header class="sr-head"><span>Your own artwork</span><small>${own.length ? `${own.length} picture${own.length === 1 ? '' : 's'} in the pack` : 'optional'}</small></header>
      ${own.length ? `<div class="char-own">${own.map((a) => `<figure><img src="${esc(a.src)}" alt="${esc(a.label)}"><button class="sr-mini" data-act="char-unart" data-file="${esc(a.file)}" title="Remove">✕</button><figcaption>${esc(a.label)}${a.main ? ' · <b>main image</b>' : ` · <button class="sr-mini" data-act="char-main" data-file="${esc(a.file)}">Make main</button>`}</figcaption></figure>`).join('')}</div>${own.some((a) => a.main) ? '<button class="sr-mini" data-act="char-main" data-file="">Use the drawn splash instead</button>' : ''}` : ''}
      ${this.charStudio(c)}
      <div class="sr-row2"><label class="sr-field"><span>Add pictures (PNG, JPG, WebP)</span><input type="file" multiple accept="image/png,image/jpeg,image/webp" data-form="char" data-key="artwork"></label>
        <label class="sr-field vart-check"><span>Main image</span><span><input type="checkbox" data-form="char" data-key="artMain" ${this.form.char.artMain ? 'checked' : ''}> The first one I add is the main image</span></label></div>
      ${notes('art')}<div class="sr-row">${btns('art')}</div></section>`;
    const fan = c.fantasy;
    const fantasy = `<section class="sr-card">${head('video', '📖 Fantasy description')}
      ${fan?.text ? `<p class="char-fantasy">${esc(fan.text).replace(/\n/g, '<br>')}</p><p class="sr-note">Written by ${esc(fan.by)} · ${new Date(fan.at).toLocaleString('en-GB')}</p>` : `<p class="sr-empty">A short in-world description of this character, with its key figures as data information - written by free AI from the main image.</p>`}
      <div class="sr-row"><button class="sr-btn" data-act="char-fantasy" ${this.charBusy ? 'disabled' : ''}>📖 ${fan?.text ? 'Write it again' : 'Write the fantasy description'}</button>${fan?.text ? '<button class="sr-mini" data-act="char-fancopy">⧉ Copy</button>' : ''}</div></section>`;
    const video = `<section class="sr-card">${head('video', '🎬 Action video')}
      ${c.video ? `<video class="char-video" src="${esc(c.video)}" controls loop playsinline preload="metadata"></video>` : `<p class="sr-empty">${d.kling ? 'A 5-second Kling video made from the main image, after the product art.' : 'Add your Kling keys (⚙ above) and a 5-second action video is made from the main image.'}</p>`}
      ${notes('video')}<div class="sr-row">${btns('video')}</div></section>`;
    const ready = c.zip && step('pack').status === 'done';
    const pack = `<section class="sr-card">${head('pack', '📦 Complete character pack')}
      ${ready ? `<a class="sr-btn is-gold is-wide" href="${esc(c.zip)}" download>⬇ Download Complete Character Pack${c.zipBytes ? ` · ${mb(c.zipBytes)}` : ''}</a>
        <p class="sr-note">Checked after packing: every file opened again from the ZIP. ${c.packed.length} files${c.counts ? ` · QC ${c.counts.passed} passed, ${c.counts.warnings} warnings, ${c.counts.failed} failed` : ''}.</p>
        <details class="vart-prompt"><summary>What's inside</summary><p>${c.packed.map((x) => esc(x)).join('<br>')}</p></details>` : '<p class="sr-empty">The download appears once every step above is done and the ZIP has been checked.</p>'}
      ${notes('pack')}<div class="sr-row">${btns('pack')}</div></section>`;
    return `${progress}${first}${viewer}${rig}${qc}${product}${fantasy}${video}${pack}`;
  },

  /** ✍ Prompt writer + 🎨 artwork maker, inside the Product art card. */
  charStudio(c) {
    const f = this.form.char;
    const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const busy = this.charBusy;
    return `<div class="char-studio">
      <header class="sr-head"><span>✍ Prompt writer · 🎨 Generate artwork</span><small>${busy ? esc(busy) : 'free AI first'}</small></header>
      <div class="sr-row2">
        <label class="sr-field"><span>Write it from</span><select data-form="char" data-key="pSource">${opt(SOURCES, f.pSource)}</select></label>
        <label class="sr-field"><span>For</span><select data-form="char" data-key="pPurpose">${opt(PURPOSES, f.pPurpose)}</select></label>
      </div>
      ${f.pSource === 'image' ? `<div class="sr-row"><input type="file" accept="image/png,image/jpeg,image/webp" data-form="char" data-key="pImage">${f.pImage ? `<img class="char-pthumb" src="${f.pImage}" alt="">` : ''}</div>` : ''}
      <div class="sr-row"><button class="sr-btn" data-act="char-write" ${busy || (f.pSource === 'image' && !f.pImage) ? 'disabled' : ''}>✍ Write the prompt</button><span class="sr-note">Looks at the picture and describes this exact character - Gemini, then Workers AI (free); OpenAI only if both can't.</span></div>
      <label class="sr-field"><span>Prompt${f.promptBy ? ` · written by ${esc(f.promptBy)}` : ''}</span><textarea rows="5" data-form="char" data-key="prompt" placeholder="Write your own, or press ✍ to have one written from the model">${esc(f.prompt)}</textarea></label>
      <div class="sr-row"><button class="sr-mini" data-act="char-copy" ${f.prompt.trim() ? '' : 'disabled'}>⧉ Copy</button><button class="sr-mini" data-act="char-vidprompt" ${f.prompt.trim() ? '' : 'disabled'} title="The Kling action video uses this prompt">🎬 Use for the action video</button>${c.videoPrompt ? '<span class="sr-note">The action video uses your prompt.</span><button class="sr-mini" data-act="char-vidreset">Standard prompt</button>' : ''}</div>
      <div class="sr-row2 is-3">
        <label class="sr-field"><span>Drawn by</span><select data-form="char" data-key="drawVia">${opt(DRAWERS, f.drawVia)}</select></label>
        <label class="sr-field"><span>Shape</span><select data-form="char" data-key="drawShape">${opt(SHAPES, f.drawShape)}</select></label>
        <label class="sr-field vart-check"><span>Options</span><span><input type="checkbox" data-form="char" data-key="drawMain" ${f.drawMain ? 'checked' : ''}> Make it the main image</span></label>
      </div>
      <div class="sr-row"><button class="sr-btn is-gold" data-act="char-draw" ${busy || f.prompt.trim().length < 10 ? 'disabled' : ''}>🎨 Generate artwork</button><span class="sr-note">${f.drawVia === 'flux' || f.drawVia === 'auto' ? 'FLUX is free but works from the words only.' : 'Sees the finished model, so it draws this exact character.'} The picture joins your artwork below.</span></div>
    </div>`;
  },

  /** After each redraw: the one 3D canvas back into its placeholder, showing what's picked (a picture until it loads). */
  mountCharViewer() {
    const host = this.body.querySelector('[data-char-viewer]');
    if (!host) return;
    this.charViewer ??= new CharViewer();
    this.charViewer.attach(host);
    const c = (this.data?.chars ?? []).find((x) => x.id === this.charSel);
    const url = this.charClip || c?.rigged || c?.model || c?.preview;
    const poster = c?.previews?.find((p) => p.view === 'three-quarter')?.src || c?.splash || c?.concept?.front || '';
    this.charViewer.setPoster(poster);
    const reframe = this.charViewerFor !== c?.id;
    this.charViewerFor = c?.id;
    this.charViewer.show(url, { reframe }).catch(() => {}); // the viewer says what went wrong, and tries again
  },

  /** File inputs: reference pictures, your model + its textures, your artwork (sent straight away). */
  charInput(t) {
    if (t.dataset.form !== 'char' || t.type !== 'file') return false;
    const f = this.form.char;
    const key = t.dataset.key;
    if (key === 'images') {
      readAll([...t.files].slice(0, 4 - f.images.length)).then((r) => { f.images.push(...r.map((x) => x.data)); this.draw(true); }).catch(() => this.say?.('Couldn\'t read that picture', false));
    } else if (key === 'model') {
      const file = t.files[0];
      if (!file) return true;
      if (file.size > 400 * 1024 * 1024) { this.say?.('That model is over 400 MB', false); return true; }
      readAll([file]).then(([x]) => { f.model = x; if (!f.name.trim()) f.name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60); this.draw(true); }).catch(() => this.say?.('Couldn\'t read that file', false));
    } else if (key === 'extras') {
      readAll([...t.files].slice(0, 40)).then((r) => { f.extras.push(...r); this.draw(true); }).catch(() => this.say?.('Couldn\'t read those files', false));
    } else if (key === 'pImage') {
      readAll([...t.files].slice(0, 1)).then(([x]) => { f.pImage = x?.data ?? null; this.draw(true); }).catch(() => this.say?.('Couldn\'t read that picture', false));
    } else if (key === 'artwork') {
      readAll([...t.files].slice(0, 12)).then(async (r) => {
        const j = await this.call(`char/${encodeURIComponent(this.charSel)}`, { action: 'artwork', images: r.map((x) => ({ name: x.name, data: x.data })), asSplash: !!f.artMain });
        this.say(j.ok ? `Artwork added${f.artMain ? ' - the first is the main image' : ''}` : j.error, j.ok);
        await this.load(); this.draw(true);
      }).catch(() => this.say?.('Couldn\'t read those pictures', false));
    } else return false;
    return true;
  },

  async charClick(btn) {
    const { act } = btn.dataset;
    if (!act?.startsWith('char-')) return false;
    const f = this.form.char;
    const id = encodeURIComponent(this.charSel);
    if (act === 'char-keybox') { this.charKey = !this.charKey; this.draw(true); return true; }
    if (act === 'char-mode') { f.mode = btn.dataset.mode; this.draw(true); return true; }
    if (act === 'char-sel') { this.charSel = btn.dataset.id; this.charClip = null; this.draw(true); return true; }
    if (act === 'char-clip') { this.charClip = btn.dataset.url || null; this.draw(true); this.mountCharViewer(); return true; }
    if (act === 'char-checks') { this.charAllChecks = !this.charAllChecks; this.draw(true); return true; }
    if (act === 'char-unup') { f.images.splice(Number(btn.dataset.i), 1); this.draw(true); return true; }
    if (act === 'char-unextras') { f.extras = []; this.draw(true); return true; }
    if (act === 'char-copy') { navigator.clipboard?.writeText(f.prompt).then(() => this.say('Prompt copied', true), () => this.say('Couldn\'t copy - select the text instead', false)); return true; }
    if (act === 'char-fancopy') { navigator.clipboard?.writeText(this.form.char.fantasyText ?? '').then(() => this.say('Fantasy description copied', true), () => this.say('Couldn\'t copy', false)); return true; }
    if (act === 'char-fantasy') {
      const sel = this.charSel;
      this.charBusy = 'Writing the fantasy description…';
      this.draw(true);
      try {
        const r = await this.call(`char/${encodeURIComponent(sel)}/fantasy`, { action: 'fantasy' });
        if (r.ok && r.fantasy) this.form.char.fantasyText = r.fantasy.text;
        this.say(r.ok ? `Fantasy description written by ${r.fantasy?.by}` : r.error, r.ok);
      } finally { this.charBusy = ''; }
      await this.load();
      this.draw(true);
      return true;
    }
    if (act === 'char-write' || act === 'char-draw') {
      const sel = this.charSel;
      this.charBusy = act === 'char-write' ? 'Writing the prompt…' : 'Drawing the artwork… (up to a minute)';
      this.draw(true);
      try {
        if (act === 'char-write') {
          const r = await this.call(`char/${encodeURIComponent(sel)}/prompt`, { source: f.pSource, purpose: f.pPurpose, image: f.pSource === 'image' ? f.pImage : undefined });
          if (r.ok) { f.prompt = r.prompt; f.promptBy = r.by; }
          this.say(r.ok ? `Prompt written by ${r.by}` : r.error, r.ok);
        } else {
          const r = await this.call(`char/${encodeURIComponent(sel)}/artwork`, { prompt: f.prompt, via: f.drawVia, shape: f.drawShape, ref: true, main: !!f.drawMain });
          this.say(r.ok ? `Artwork drawn by ${r.by}${r.note ? ` - ${r.note}` : ''}` : r.error, r.ok);
        }
      } finally { this.charBusy = ''; }
      await this.load();
      this.draw(true);
      return true;
    }
    let j;
    if (act === 'char-key') {
      const clear = !!btn.dataset.clear;
      j = btn.dataset.which === 'kling'
        ? await this.call('char-setup', clear ? { clear: 'kling' } : { klingAccessKey: f.klingAccess ?? '', klingSecretKey: f.klingSecret ?? '' })
        : await this.call('char-setup', clear ? { clear: 'meshy' } : { meshyKey: f.meshyKey ?? '' });
      Object.assign(f, { meshyKey: '', klingAccess: '', klingSecret: '' });
      this.say(j.ok ? `${btn.dataset.which === 'kling' ? 'Kling' : 'Meshy'} key ${clear ? 'removed' : 'saved'}` : j.error, j.ok);
    } else if (act === 'char-go') {
      if (f.via !== 'mine' && f.via !== 'flux' && !confirm('Make the front, side and back artwork now? It costs a few pence on OpenAI or Gemini; nothing goes to Meshy until you approve it.')) return true;
      j = await this.call('char', { name: f.name, description: f.description, style: f.style, via: f.via, images: f.images });
      if (j.ok) { this.charSel = j.char.id; this.charClip = null; Object.assign(f, { name: '', description: '', images: [] }); }
      this.say(j.ok ? 'Started - the artwork is being drawn' : j.error, j.ok);
    } else if (act === 'char-upload') {
      if (f.rigMode === 'meshy' && !confirm('Rig it with Meshy? That uses Meshy credits (rigging and each animation). Your own file is kept untouched.')) return true;
      this.say('Uploading…', true);
      j = await this.call('char', { name: f.name, description: f.description, style: f.style, rigMode: f.rigMode, model: { name: f.model.name, data: f.model.data }, extras: f.extras.map((x) => ({ name: x.name, data: x.data })) });
      if (j.ok) { this.charSel = j.char.id; this.charClip = null; Object.assign(f, { name: '', description: '', model: null, extras: [] }); }
      this.say(j.ok ? 'Uploaded - reading the model' : j.error, j.ok);
    } else if (act === 'char-vidprompt' || act === 'char-vidreset') {
      j = await this.call(`char/${id}`, { action: 'videoprompt', prompt: act === 'char-vidprompt' ? f.prompt : '' });
      this.say(j.ok ? (act === 'char-vidprompt' ? 'The action video will use this prompt (Redo the video step to make it again)' : 'Back to the standard video prompt') : j.error, j.ok);
    } else if (act === 'char-unart' || act === 'char-main') {
      j = await this.call(`char/${id}`, { action: act === 'char-unart' ? 'unartwork' : 'splash', file: btn.dataset.file || null });
      this.say(j.ok ? (act === 'char-unart' ? 'Removed' : btn.dataset.file ? 'That picture is now the main image' : 'Back to the drawn splash') : j.error, j.ok);
    } else if (act === 'char-act') {
      const how = btn.dataset.how;
      if (how === 'delete' && !confirm('Delete this character and all its files?')) return true;
      if (how === 'approve' && btn.dataset.stage === 'concept' && !confirm('Approve this artwork and build the 3D character with Meshy? That uses Meshy credits (3D, rigging and each animation).')) return true;
      if (how === 'rerig' && !confirm('Re-rig a copy with Meshy and add its animation library? That uses Meshy credits. Your own file stays untouched, and you can switch back.')) return true;
      j = await this.call(`char/${id}`, { action: how, stage: btn.dataset.stage || undefined });
      if (how === 'delete' && j.ok) this.charSel = null;
      this.say(j.ok ? { approve: 'Approved - building the 3D character', retry: 'Trying again', regenerate: 'Making it again', delete: 'Deleted', rerig: 'Rigging a copy with Meshy', keeprig: 'Back to your own rig' }[how] : j.error, j.ok);
    }
    await this.load();
    this.draw(true);
    return true;
  },
};
