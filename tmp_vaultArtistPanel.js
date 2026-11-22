// 🎨 The Vault Artist's panel (12 Nov). Opened by clicking his desk or board in the Website Office (logoGecko.js).
// The Showrunner's studio layout (showrunner.css) in the Vault's navy and gold (vaultAgent.css .sr.va) plus
// vaultArtist.css. Everything real happens in server/vaultArtist.js. The first version (effects + tees only) is in
// data/vaultArtistPanel.before-ai-2026-11-12.js.
//   ✨ Effects    particle presets -> sprite sheet + stills (+ banner clip)
//   🤖 AI Studio  characters, buildings, props, sprite sheets, isometric maps, tilesets… through the house prompt
//                 wrapper (30°, black doorways, blank signs, no text) and Habitat's image makers; 3D models via Tripo
//   🛍 Merch      8 products (tee, hoodie, mug, art print, stickers, tote, phone case, cap): print file + mockups
//   🗂 Templates  every product with its print spec, colours and latest mockup; make one or the full set
//   🕘 Activity   what he did, and the running / last job's output
// Nothing he makes goes live: Send to Keeper puts it in the Vault Keeper's inbox with its details pre-filled.
import './social.css';
import './outlet.css';
import './contentAgent.css';
import './showrunner.css';
import './vaultAgent.css';
import './vaultArtist.css';
import { charMixin } from './vaultArtistChars.js'; // 🧬 Character Factory (17 Nov)

export const VAULT_ARTIST = { name: 'The Vault Artist', colour: '#5b8cff' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const ago = (t) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  return !t ? '' : s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};
const nice = (id) => String(id).split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
const PAGES = [['fx', '✨', 'Effects'], ['ai', '🤖', 'AI Studio'], ['merch', '🛍', 'Merch'], ['templates', '🗂', 'Templates'], ['chars', '🧬', 'Characters'], ['auto', '⏱', 'Automation'], ['activity', '🕘', 'Activity']];
const AI_GROUPS = [['all', 'All'], ['graphics', 'Graphics'], ['maps', 'Maps & Tiles'], ['ui', 'UI & Effects'], ['models', 'Models']];
const TOUR = [
  ['ai', 'make', '1 · Make game art with AI', 'Pick what to make (character, building, sprite sheet, isometric map…), write a prompt in a few words and press ✦ Make. My prompt wrapper adds the rest: the 30° isometric camera, black doorways and windows, blank signs, no text, and a plain white background I cut away.'],
  ['ai', 'stage', '2 · Check it', 'The top shows it on a checkerboard so you can see the cut-out edges; sprite sheets play their frames. 🧊 Make 3D model turns any picture into a model with Tripo (add your Tripo key once with ⚙).'],
  ['merch', 'make', '3 · Make merch', 'Pick a product, a Vault graphic, a title, a layout and a colour, then 🛍 Make. You get the print file the shop needs (in AssetBench/vault-prints, never on the site) and a studio mockup.'],
  ['templates', 'lib', '4 · Templates', 'Every product with its print size, method and colours. Use opens it in Merch; ✦ Make the full set builds all 8 from one graphic.'],
  ['ai', 'lib', '5 · Send to the Keeper', 'Send to Keeper copies it into AssetBench/vault-inbox with a note of what it is, so the Vault Keeper fills in the category, type and angle for you. You approve it there; I never publish.'],
];

export class VaultArtistPanel {
  constructor(root, { fetchImpl = (...a) => globalThis.fetch(...a), onClose = () => {}, refresh = () => {} } = {}) {
    Object.assign(this, { root, fetch: fetchImpl, onClose, refresh });
    this.page = 'ai';
    try { const p = localStorage.getItem('vart-page'); if (PAGES.some(([k]) => k === p)) this.page = p; } catch { /* not remembered */ }
    this.sel = { fx: null, ai: null, merch: null };
    this.filter = { ai: 'all', merch: 'all' };
    this.bg = 'check';
    this.form = {
      fx: { preset: 'gold-dust', seed: 7, video: false, art: '', title: '' },
      ai: { kind: 'building', prompt: '', angle: '', style: 'painted', via: 'auto', cols: 4, rows: 2, wrapper: 'full' },
      model: { prompt: '', from: '', key: '' },
      merch: { product: 'tee', art: '', title: '', sub: '', layout: '', colour: '' },
      auto: { kind: 'building', prompt: '', angle: '', style: 'painted', wrapper: 'full' }, // ⏱ a prompt for the list
      autoset: null, // ⏱ unsaved settings
    };
    this.wrapped = '';
    this.data = null;
    this.busy = '';
    this.msg = null;
    this.tour = -1;
    this.drawn = '';

    this.el = document.createElement('div');
    this.el.className = 'so-panel op-panel ca-app sr-app va-app vart-app';
    this.el.style.setProperty('--c', VAULT_ARTIST.colour);
    this.el.innerHTML = `
      <i class="so-corner so-corner--tl"></i><i class="so-corner so-corner--tr"></i><i class="so-corner so-corner--bl"></i><i class="so-corner so-corner--br"></i>
      <div class="so-head">
        <span class="so-avatar op-icon">🎨</span>
        <div class="so-titles"><b class="so-title" data-text="THE VAULT ARTIST">THE VAULT ARTIST</b><small>AI ART · SPRITES · MAPS · 3D MODELS · EFFECTS · MERCH · FOR THE VAULT KEEPER</small></div>
        <button class="so-x" data-act="close" title="Close (Esc)">✕</button>
      </div>
      <div class="ca-body" data-r="body"></div>`;
    this.body = this.el.querySelector('[data-r="body"]');

    for (const ev of ['pointerdown', 'wheel', 'click', 'keydown', 'dblclick']) this.el.addEventListener(ev, (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('input', (e) => this.onInput(e));
    this.el.addEventListener('change', (e) => this.onInput(e, true));
    this.onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (this.tour >= 0) { this.tour = -1; this.draw(true); } else this.dispose();
    };
    window.addEventListener('keydown', this.onKey);

    root.append(this.el);
    this.load();
    this.timer = setInterval(() => this.load(), 3000);
  }

  onStatus() {} // the board polls /status itself

  async call(path, body) {
    try {
      const r = await this.fetch(`/api/artist/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) {
      return { ok: false, error: `The habitat server isn't answering (${e.message})` };
    }
  }

  say(text, ok = true) {
    this.msg = { text, ok };
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => { this.msg = null; this.draw(true); }, ok ? 7000 : 14000);
  }

  async load() {
    const j = await this.call('state');
    if (!j.ok) { this.loadError = j.error || 'Could not load'; this.draw(); return; }
    const was = this.data?.job;
    const first = !this.data;
    this.loadError = '';
    this.data = j;
    const m = this.form.merch;
    if (!m.art && j.art.length) m.art = j.art[0];
    if (!this.form.fx.art && j.art.length) this.form.fx.art = '';
    const finished = !j.job && (!!was || (this.madeAt && (j.lastJob?.at ?? 0) >= this.madeAt));
    if (finished) { // a job just finished (even one quicker than a poll): say how it went and show what he made
      this.madeAt = 0;
      const last = j.lastJob;
      if (last) this.say(last.ok ? `Done: ${last.label}` : `That failed: ${last.label}. The output is in 🕘 Activity.`, last.ok);
      if (last?.ok && last.kind === 'particles') this.sel.fx = this.form.fx.preset;
      if (last?.ok && (last.kind === 'ai' || last.kind === 'model')) this.sel.ai = j.ai[0]?.id ?? null;
      if (last?.ok && last.kind === 'merch') this.sel.merch = j.merch[0]?.id ?? null;
      this.refresh();
    }
    if (first) this.rewrap();
    this.draw();
  }

  /** The full prompt the image maker will get, shown live under the box. */
  rewrap() {
    clearTimeout(this.wrapTimer);
    this.wrapTimer = setTimeout(async () => {
      const f = this.form.ai;
      const q = new URLSearchParams({ kind: f.kind, prompt: f.prompt || '…', angle: f.angle, style: f.style, cols: f.cols, rows: f.rows, wrapper: f.wrapper, vivid: f.vivid ? '1' : '' });
      try { const r = await (await this.fetch(`/api/artist/wrap?${q}`)).json(); this.wrapped = r.prompt ?? ''; } catch { this.wrapped = ''; }
      const box = this.body.querySelector('[data-wrapped]');
      if (box) box.textContent = this.wrapped; else this.draw();
    }, 250);
  }

  // ── Drawing ──
  draw(force = false) {
    if (this.disposed) return;
    const html = this.html();
    if (!force && html === this.drawn) return;
    if (!force && this.body.contains(document.activeElement) && document.activeElement.matches('input, select, textarea')) return;
    this.drawn = html;
    const top = this.body.querySelector('.sr-main')?.scrollTop ?? 0;
    const focus = document.activeElement?.closest?.('.vart') && document.activeElement.dataset.key ? [document.activeElement.dataset.form, document.activeElement.dataset.key, document.activeElement.selectionStart] : null;
    this.body.innerHTML = html;
    this.mountCharViewer(); // 🧬 the 3D preview survives the redraw
    const main = this.body.querySelector('.sr-main');
    if (main) main.scrollTop = top;
    if (focus) { const el = this.body.querySelector(`[data-form="${focus[0]}"][data-key="${focus[1]}"]`); if (el) { el.focus(); try { el.setSelectionRange(focus[2], focus[2]); } catch { /* not text */ } } }
    const lit = this.tour >= 0 ? TOUR[this.tour][1] : null;
    for (const card of this.body.querySelectorAll('[data-node]')) card.classList.toggle('is-tour', card.dataset.node === lit);
    if (lit) this.body.querySelector(`[data-node="${lit}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  html() {
    if (!this.data) return `<div class="op-empty">${this.loadError ? esc(this.loadError) : 'Loading 🎨 The Vault Artist…'}</div>`;
    const d = this.data;
    const pages = {
      fx: () => `${this.fxStage(d)}<div class="sr-split">${this.fxLib(d)}${this.fxMake(d)}</div>`,
      ai: () => `${this.aiStage(d)}<div class="sr-split">${this.aiLib(d)}${this.aiMake(d)}</div>`,
      merch: () => `${this.merchStage(d)}<div class="sr-split">${this.merchLib(d)}${this.merchMake(d)}</div>`,
      templates: () => this.templates(d),
      chars: () => this.charPage(d),
      auto: () => this.autoPage(d),
      activity: () => this.activity(d),
    };
    const msg = this.msg ? `<button class="sr-msg${this.msg.ok ? '' : ' is-bad'}" data-act="msg" title="Dismiss">${esc(this.msg.text)} <span aria-hidden="true">✕</span></button>` : '';
    const tour = this.tour >= 0 ? `<div class="sr-tour"><div class="sr-tour-box" role="dialog" aria-label="How to use The Vault Artist"><div class="sr-tour-dots">${TOUR.map((_, i) => `<i class="${i === this.tour ? 'is-on' : ''}"></i>`).join('')}</div><h4>${esc(TOUR[this.tour][2])}</h4><p>${esc(TOUR[this.tour][3])}</p><div class="sr-row"><button class="sr-mini" data-act="tour" data-to="back" ${this.tour ? '' : 'disabled'}>◂ Back</button><button class="sr-btn is-gold" data-act="tour" data-to="next">${this.tour === TOUR.length - 1 ? 'Done' : 'Next ▸'}</button><button class="sr-mini" data-act="tour" data-to="close">Close</button></div></div></div>` : '';
    return `<div class="sr va vart" data-page="${this.page}">${this.nav(d)}<div class="sr-main">${msg}${pages[this.page]()}</div>${tour}</div>`;
  }

  unsent(d) {
    return d.effects.filter((e) => e.made && !e.sent).length + d.merch.filter((t) => !t.sent && !t.inVault).length + d.ai.filter((i) => i.status === 'made' && !i.sent).length;
  }

  nav(d) {
    const made = d.effects.filter((e) => e.made).length;
    const aiMade = d.ai.filter((i) => i.status === 'made').length;
    const unsent = this.unsent(d);
    const failed = d.lastJob && !d.lastJob.ok;
    const state = this.busy || d.job ? 'is-busy' : (this.msg && !this.msg.ok) || failed ? 'is-bad' : this.msg ? 'is-talk' : '';
    const count = { fx: `${made}/${d.effects.length}`, ai: aiMade || '', merch: d.merch.length || '', templates: Object.keys(d.products).length, activity: failed ? '1 ✕' : d.job ? '●' : '' };
    return `<nav class="sr-nav" aria-label="Vault Artist pages">
      <div class="sr-agent ${state}">
        <div class="sr-core" aria-hidden="true"><i class="r1"></i><i class="r2"></i><i class="r3"></i><span class="sr-orb"><span></span></span></div>
        <b class="sr-name">VAULT ARTIST</b>
        <p class="sr-voice" role="status" aria-live="polite">${esc(this.voice(d, unsent))}</p>
      </div>
      <ul>${PAGES.map(([k, icon, label]) => `<li><button class="sr-navbtn${this.page === k ? ' is-on' : ''}${k === 'activity' && failed ? ' is-warn' : ''}" data-act="page" data-page="${k}" ${this.page === k ? 'aria-current="page"' : ''}><i>${icon}</i><span>${label}</span>${count[k] ? `<small>${count[k]}</small>` : ''}</button></li>`).join('')}</ul>
      <div class="sr-navfoot">
        <div class="sr-stats"><span><b>${aiMade}</b>AI art</span><span><b>${d.merch.length}</b>merch</span><span><b>${unsent}</b>to send</span></div>
        <p class="sr-conn${d.ready ? ' is-ok' : ''}"><i></i>${d.job ? 'Working…' : d.ready ? `${d.makers.filter((m) => m.ready).length} image makers · Tripo ${d.tripo ? 'on' : 'off'}` : 'Scripts not found'}</p>
        <button class="sr-mini" data-act="tour" data-to="open">? How to use</button>
      </div>
    </nav>`;
  }

  voice(d, unsent) {
    if (d.job) return `Making ${d.job.label}… (${ago(d.job.at)})`;
    if (this.busy) return 'On it…';
    if (this.msg) return this.msg.text;
    if (!d.ready) return `I can't find my scripts in ${d.root.replace(/\\/g, '/')}/scripts/vault-artist.`;
    if (d.lastJob && !d.lastJob.ok) return 'My last job failed. The output is in 🕘 Activity.';
    const h = new Date().getHours();
    const hi = h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.';
    if (unsent) return `${hi} ${unsent} piece${unsent === 1 ? ' is' : 's are'} made but not sent to the Keeper yet.`;
    return `${hi} What shall I make? Game art, a map, a 3D model, an effect or merch.`;
  }

  sendBtn(kind, id, sent) {
    return `<button class="sr-btn${sent ? '' : ' is-gold'}" data-act="send" data-kind="${kind}" data-id="${esc(id)}" ${this.busy ? 'disabled' : ''} title="Copy it into AssetBench/vault-inbox for the Vault Keeper, with its details">${sent ? '↻ Send again' : '⇢ Send to Keeper'}</button>`;
  }
  bgSeg() {
    return `<span class="sr-seg">${[['check', 'Checker'], ['dark', 'Dark'], ['light', 'Light']].map(([k, l]) => `<button class="${this.bg === k ? 'is-on' : ''}" data-act="bg" data-bg="${k}">${l}</button>`).join('')}</span>`;
  }
  off() { return this.data.job || this.busy ? 'disabled' : ''; }

  // ── ✨ Effects ──
  fxStage(d) {
    const e = d.effects.find((x) => x.id === this.sel.fx) ?? d.effects.find((x) => x.made);
    if (!e?.made) return '<section class="sr-stagebar is-empty" data-node="stage"><p>No effects yet. Make one on the right.</p></section>';
    this.sel.fx = e.id;
    return `<section class="sr-stagebar" data-node="stage">
      <header><b>${esc(nice(e.id))}</b><span class="sr-pill is-${e.sent ? 'live' : 'scheduled'}">${e.sent ? 'Sent to Keeper' : 'Not sent'}</span><span class="sr-used">${esc(e.blurb)}</span><span class="vart-acts">${this.sendBtn('fx', e.id, e.sent)}</span></header>
      <div class="vart-stage">
        <figure><img src="${esc(e.still)}" alt="${esc(e.id)} still"><figcaption>Gallery still · 1400 px</figcaption></figure>
        <figure><span class="vart-sheet" style="background-image:url('${esc(e.sheet)}')" role="img" aria-label="${esc(e.id)} sprite sheet playing"></span><figcaption>Sprite sheet · 16 frames · transparent</figcaption></figure>
        ${e.video ? `<figure><video src="${esc(e.video)}" muted loop autoplay playsinline></video><figcaption>Banner clip · 1280 × 720</figcaption></figure>` : ''}
      </div>
    </section>`;
  }
  fxLib(d) {
    const tiles = d.effects.map((e) => `<li class="sr-tile${e.id === this.sel.fx ? ' is-sel' : ''}">
      <button class="sr-tile-btn" data-act="sel" data-page="fx" data-id="${esc(e.id)}" ${e.made ? '' : 'disabled'}><span class="va-thumb">${e.still ? `<img src="${esc(e.still)}" alt="" loading="lazy">` : '<i>✨</i>'}</span><span class="sr-tile-text"><b>${esc(nice(e.id))}</b><small>${e.made ? `Made ${ago(e.at)}${e.video ? ' · clip' : ''}` : 'Not made yet'}</small></span>
        <span class="sr-pill is-${e.sent ? 'live' : e.made ? 'scheduled' : ''}">${e.sent ? 'Sent' : e.made ? 'Made' : 'New'}</span></button></li>`).join('');
    return `<section class="sr-card sr-lib" data-node="lib"><header class="sr-head"><span>Effects</span><small>public/vault/fx</small></header><ul class="sr-tiles va-tiles">${tiles}</ul></section>`;
  }
  fxMake(d) {
    const f = this.form.fx;
    const p = d.effects.find((e) => e.id === f.preset);
    return `<section class="sr-card sr-edit" data-node="make"><header class="sr-head"><span>✨ Make an effect</span></header>
      <div class="sr-chips">${d.effects.map((e) => `<button class="sr-chip${f.preset === e.id ? ' is-on' : ''}" data-act="set" data-form="fx" data-key="preset" data-val="${esc(e.id)}">${esc(nice(e.id))}</button>`).join('')}</div>
      ${p ? `<p class="sr-note">${esc(p.blurb)}${p.made ? ' Making it again replaces the files.' : ''}</p>` : ''}
      <div class="sr-row2">
        <label class="sr-field"><span>Seed</span><input type="number" min="1" max="9999" data-form="fx" data-key="seed" value="${esc(f.seed)}"></label>
        <label class="sr-field vart-check"><span>Banner clip</span><span><input type="checkbox" data-form="fx" data-key="video" ${f.video ? 'checked' : ''}> 6 s WebM on navy</span></label>
      </div>
      ${f.video ? `<div class="sr-row2">
        <label class="sr-field"><span>Backdrop art</span><select data-form="fx" data-key="art"><option value="">None</option>${d.art.map((id) => `<option value="${esc(id)}"${f.art === id ? ' selected' : ''}>${esc(id)}</option>`).join('')}</select></label>
        <label class="sr-field"><span>Title</span><input data-form="fx" data-key="title" maxlength="40" placeholder="e.g. Sci-Fi Drone Port" value="${esc(f.title)}"></label>
      </div>` : ''}
      <button class="sr-btn is-gold is-wide" data-act="make" data-what="particles" ${this.off()}>${d.job?.kind === 'particles' ? 'Making…' : '✨ Make'}</button>
      <p class="sr-note">Writes to public/vault/fx/${esc(f.preset)}/: a 4 × 4 sprite sheet (256 px frames), 1400 + 560 px stills${f.video ? ' and a 1280 × 720 clip' : ''}.</p>
    </section>`;
  }

  // ── 🤖 AI Studio ──
  aiShown(d) {
    const g = this.filter.ai;
    return d.ai.filter((i) => g === 'all' || (i.kind === 'model' ? g === 'models' : d.kinds[i.kind]?.cat === g));
  }
  aiStage(d) {
    const i = d.ai.find((x) => x.id === this.sel.ai) ?? this.aiShown(d)[0];
    if (!i) return '<section class="sr-stagebar is-empty" data-node="stage"><p>Nothing made yet. Describe something on the right and press ✦ Make.</p></section>';
    this.sel.ai = i.id;
    const k = d.kinds[i.kind];
    const label = i.kind === 'model' ? '3D model' : k?.label ?? i.kind;
    const where = i.kind === 'model' ? 'Models › Game-ready models' : `${({ graphics: 'Graphics', maps: 'Maps & Tiles', ui: 'UI & Effects' })[k?.cat] ?? ''} › ${k?.sub ?? ''}${i.angle !== undefined && d.angles[i.angle] ? ` · ${d.angles[i.angle]}` : ''}`;
    const sheet = i.kind === 'sheet' && i.meta?.frames ? `<figure><span class="vart-frames" style="--cols:${i.meta.cols};--rows:${i.meta.rows};--f:${Math.min(200, i.meta.frame)}px;background-image:url('${esc(i.src)}');animation:vart-fx ${(i.meta.cols * 0.12).toFixed(2)}s steps(${i.meta.cols}) infinite,vart-fy ${(i.meta.cols * i.meta.rows * 0.12).toFixed(2)}s steps(${i.meta.rows}) infinite"></span><figcaption>Playing · ${i.meta.frames} frames · ${i.meta.frame} px</figcaption></figure>` : '';
    const body = i.status === 'making' ? '<span>Making…</span>' : i.status === 'failed' ? '<span>That one failed. See 🕘 Activity, then try again or delete it.</span>'
      : `<div class="vart-aistage">${sheet}<figure class="va-stage vart-big" data-bg="${this.bg}">${i.src ? `<img src="${esc(i.src)}" alt="${esc(i.prompt)}">` : ''}<em>${esc(i.id)}</em></figure></div>`;
    const canModel = d.tripo && i.status === 'made' && i.kind !== 'model' && !['map', 'tileset', 'sheet'].includes(i.kind);
    return `<section class="sr-stagebar" data-node="stage">
      <header><b>${esc(label)}: ${esc(i.prompt.slice(0, 60))}</b><span class="sr-pill is-${i.status === 'failed' ? 'failed' : i.status === 'making' ? 'scheduled' : i.sent ? 'live' : 'approved'}">${i.status === 'made' ? (i.sent ? 'Sent to Keeper' : 'Made') : i.status === 'making' ? 'Making' : 'Failed'}</span><span class="sr-used">${esc(where)}${i.by ? ` · ${esc(i.by)}` : ''}</span>
        ${this.bgSeg()}</header>
      ${body}
      <div class="sr-row">
        ${i.status === 'made' ? this.sendBtn('ai', i.id, i.sent) : ''}
        ${canModel ? `<button class="sr-btn" data-act="model-from" data-id="${esc(i.id)}" ${this.off()} title="Tripo turns this picture into a 3D model">🧊 Make 3D model</button>` : ''}
        ${i.glb ? `<a class="sr-btn" href="${esc(i.glb)}" download="${esc(i.id)}.glb">⤓ GLB</a>` : ''}
        ${i.src ? `<a class="sr-btn" href="${esc(i.src)}" download="${esc(i.id)}.png">⤓ PNG</a>` : ''}
        <button class="sr-btn is-ghost" data-act="ai-del" data-id="${esc(i.id)}" ${i.status === 'making' ? 'disabled' : ''}>Delete</button>
      </div>
      <details class="vart-prompt"><summary>Prompt sent</summary><p>${esc(i.wrapped)}</p></details>
    </section>`;
  }
  aiLib(d) {
    const list = this.aiShown(d);
    const chips = AI_GROUPS.map(([k, l]) => `<button class="sr-chip${this.filter.ai === k ? ' is-on' : ''}" data-act="filter" data-page="ai" data-f="${k}">${l}</button>`).join('');
    const tiles = list.map((i) => {
      const k = d.kinds[i.kind];
      return `<li class="sr-tile${i.id === this.sel.ai ? ' is-sel' : ''}">
        <button class="sr-tile-btn" data-act="sel" data-page="ai" data-id="${esc(i.id)}"><span class="va-thumb vart-checker">${i.small || i.src ? `<img src="${esc(i.small || i.src)}" alt="" loading="lazy">` : `<i>${i.status === 'making' ? '⏳' : i.status === 'failed' ? '✕' : k?.icon ?? '🧊'}</i>`}</span><span class="sr-tile-text"><b>${esc(i.prompt)}</b><small>${esc(i.kind === 'model' ? '3D model' : k?.label ?? i.kind)} · ${ago(i.at)}</small></span>
          <span class="sr-pill is-${i.status === 'failed' ? 'failed' : i.status === 'making' ? 'scheduled' : i.sent ? 'live' : 'approved'}">${i.status === 'made' ? (i.sent ? 'Sent' : 'Made') : i.status === 'making' ? 'Making' : 'Failed'}</span></button></li>`;
    }).join('');
    return `<section class="sr-card sr-lib" data-node="lib"><header class="sr-head"><span>AI Studio</span><small>${d.ai.length}</small></header>
      <div class="sr-chips">${chips}</div>
      <ul class="sr-tiles va-tiles">${tiles || '<li class="sr-empty">Nothing here yet.</li>'}</ul></section>`;
  }
  aiMake(d) {
    const f = this.form.ai;
    const k = d.kinds[f.kind];
    const ready = d.makers.filter((m) => m.ready);
    const angle = f.angle === '' ? k.angle : Number(f.angle);
    const groups = [['graphics', 'Graphics'], ['maps', 'Maps & Tiles'], ['ui', 'UI & Effects']];
    const m = this.form.model;
    const pictures = d.ai.filter((i) => i.status === 'made' && i.kind !== 'model' && !['map', 'tileset', 'sheet'].includes(i.kind));
    return `<div class="vart-col">
      <section class="sr-card sr-edit" data-node="make"><header class="sr-head"><span>✦ Make with AI</span><small>${ready.length ? ready.map((x) => x.name).join(' · ') : 'no image maker set up'}</small></header>
        ${groups.map(([g, l]) => `<div class="vart-kinds"><span>${l}</span><div class="sr-chips">${Object.entries(d.kinds).filter(([, v]) => v.cat === g).map(([id, v]) => `<button class="sr-chip${f.kind === id ? ' is-on' : ''}" data-act="set" data-form="ai" data-key="kind" data-val="${id}">${v.icon} ${esc(v.label)}</button>`).join('')}</div></div>`).join('')}
        <label class="sr-field"><span>Prompt:</span><textarea rows="3" data-form="ai" data-key="prompt" placeholder="${esc({ character: 'e.g. a gecko mechanic in blue overalls with a wrench', building: 'e.g. a small stone watchtower with a wooden roof', map: 'e.g. a tropical island town with a harbour, market square and lighthouse', sheet: 'e.g. a knight in gold armour walking', tileset: 'e.g. cracked desert sand and stone paths', icon: 'e.g. a gold coin with an emerald leaf' }[f.kind] ?? 'a few words is plenty')}">${esc(f.prompt)}</textarea></label>
        <div class="sr-row2">
          <label class="sr-field"><span>Camera</span><select data-form="ai" data-key="angle">${Object.entries(d.angles).sort((a, b) => b[0] - a[0]).map(([v, l]) => `<option value="${v}"${Number(v) === angle ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="sr-field"><span>Image maker</span><select data-form="ai" data-key="via"><option value="auto">Auto (free first)</option>${ready.map((x) => `<option value="${x.id}"${f.via === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        </div>
        <div class="sr-field"><span>Style</span><div class="sr-chips">${d.styles.map((s) => `<button class="sr-chip${f.style === s ? ' is-on' : ''}" data-act="set" data-form="ai" data-key="style" data-val="${s}">${esc(nice(s))}</button>`).join('')}<button class="sr-chip${f.vivid ? ' is-on' : ''}" data-act="set" data-form="ai" data-key="vivid" data-val="${f.vivid ? '' : '1'}" title="Boost saturation, contrast and bold Marvel-comic pop colour">⚡ Vivid colour boost</button></div></div>
        ${k.grid ? `<div class="sr-row2"><label class="sr-field"><span>Columns</span><input type="number" min="2" max="6" data-form="ai" data-key="cols" value="${esc(f.cols)}"></label><label class="sr-field"><span>Rows</span><input type="number" min="1" max="4" data-form="ai" data-key="rows" value="${esc(f.rows)}"></label></div>` : ''}
        <label class="sr-field"><span>Prompt wrapper</span><select data-form="ai" data-key="wrapper">${Object.entries(d.wrappers ?? { full: 'Full wrapper (recommended)' }).map(([v, l]) => `<option value="${v}"${f.wrapper === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${k.mode === 'cutout' && ['camera', 'none'].includes(f.wrapper) ? '<p class="sr-note">Without the white background the cut-out may leave bits of scenery behind. Ask for "on a plain white background" in your prompt to keep it clean.</p>' : ''}
        <details class="vart-prompt" open><summary>${f.wrapper === 'none' ? 'No wrapper · the maker gets your prompt exactly' : 'Prompt wrapper · what the maker gets'}</summary><p data-wrapped>${esc(this.wrapped)}</p></details>
        <button class="sr-btn is-gold is-wide" data-act="make" data-what="ai" ${this.off() || (f.prompt.trim().length < 3 ? 'disabled' : '')}>${d.job?.kind === 'ai' ? 'Making…' : `✦ Make ${esc(k.label.toLowerCase())}`}</button>
        <p class="sr-note">${k.mode === 'cutout' ? 'Drawn on white, then cut out to a transparent PNG and trimmed.' : k.mode === 'sheet' ? 'Drawn as a grid, cut out, then sliced into even, bottom-aligned frames.' : 'A full picture, kept as drawn.'} FLUX is free; Gemini and OpenAI cost a few pence. For an exact camera angle pick OpenAI or Gemini: they copy an angle guide picture, while FLUX only reads the words and can drift.</p>
      </section>
      <section class="sr-card" data-node="model"><header class="sr-head"><span>🧊 3D model · Tripo</span><small>${d.tripo ? 'key saved' : 'needs a key'}</small><button class="sr-mini" data-act="set" data-form="model" data-key="showKey" data-val="${m.showKey ? '' : '1'}">⚙</button></header>
        ${!d.tripo || m.showKey ? `<div class="sr-row"><input type="password" data-form="model" data-key="key" placeholder="Tripo API key (tsk_…)" autocomplete="off" value="${esc(m.key)}"><button class="sr-btn" data-act="tripo-key">Save</button>${d.tripo ? '<button class="sr-btn is-ghost" data-act="tripo-key" data-clear="1">Remove</button>' : ''}</div><p class="sr-note">From platform.tripo3d.ai → API keys. Stored in Habitat's secrets on this PC only.</p>` : ''}
        <label class="sr-field"><span>From a picture</span><select data-form="model" data-key="from"><option value="">— no, from words —</option>${pictures.map((i) => `<option value="${esc(i.id)}"${m.from === i.id ? ' selected' : ''}>${esc(i.prompt.slice(0, 50))}</option>`).join('')}</select></label>
        ${m.from ? '' : `<label class="sr-field"><span>Describe the model</span><input data-form="model" data-key="prompt" maxlength="500" placeholder="e.g. a low-poly treasure chest with gold trim" value="${esc(m.prompt)}"></label>`}
        <button class="sr-btn is-gold is-wide" data-act="make" data-what="model" ${this.off() || (!d.tripo ? 'disabled' : '')}>${d.job?.kind === 'model' ? 'Modelling…' : '🧊 Make 3D model'}</button>
        <p class="sr-note">A GLB with PBR textures plus a preview render. The model stays private; the preview can go in the Vault.</p>
      </section>
    </div>`;
  }

  // ── 🛍 Merch ──
  merchStage(d) {
    const t = d.merch.find((x) => x.id === this.sel.merch) ?? d.merch[0];
    if (!t) return '<section class="sr-stagebar is-empty" data-node="stage"><p>No merch yet. Make some on the right, or the full set from 🗂 Templates.</p></section>';
    this.sel.merch = t.id;
    const P = d.products[t.product];
    return `<section class="sr-stagebar" data-node="stage">
      <header><b>${esc(P?.icon ?? '')} ${esc(nice(t.art))} ${esc(P?.name ?? '')}</b><span class="sr-pill is-${t.inVault ? 'approved' : t.sent ? 'live' : 'scheduled'}">${t.inVault ? 'In the Vault' : t.sent ? 'Sent to Keeper' : 'Not sent'}</span><span class="sr-used">${t.print ? `Print file: vault-prints/${esc(t.id)}-print.png${P ? ` · ${P.print[0]} × ${P.print[1]} px` : ''}` : 'No print file'}</span>
        <span class="vart-acts">${t.inVault ? '' : this.sendBtn('merch', t.id, t.sent)}</span></header>
      <div class="va-stage vart-mock"><img src="${esc(t.mockup)}" alt="${esc(t.id)} mockup"><em>${esc(t.id)}</em></div>
    </section>`;
  }
  merchLib(d) {
    const f = this.filter.merch;
    const list = d.merch.filter((t) => f === 'all' || t.product === f);
    const chips = [['all', `All ${d.merch.length}`], ...Object.entries(d.products).filter(([k]) => d.merch.some((t) => t.product === k)).map(([k, p]) => [k, `${p.icon} ${p.name}`])]
      .map(([k, l]) => `<button class="sr-chip${f === k ? ' is-on' : ''}" data-act="filter" data-page="merch" data-f="${k}">${esc(l)}</button>`).join('');
    const tiles = list.map((t) => `<li class="sr-tile${t.id === this.sel.merch ? ' is-sel' : ''}">
      <button class="sr-tile-btn" data-act="sel" data-page="merch" data-id="${esc(t.id)}"><span class="va-thumb"><img src="${esc(t.mockup)}" alt="" loading="lazy"></span><span class="sr-tile-text"><b>${esc(nice(t.art))}</b><small>${esc(d.products[t.product]?.name ?? t.product)} · ${ago(t.at)}</small></span>
        <span class="sr-pill is-${t.inVault ? 'approved' : t.sent ? 'live' : 'scheduled'}">${t.inVault ? 'In Vault' : t.sent ? 'Sent' : 'Made'}</span></button></li>`).join('');
    return `<section class="sr-card sr-lib" data-node="lib"><header class="sr-head"><span>Merch</span><small>public/vault/merch</small></header><div class="sr-chips">${chips}</div><ul class="sr-tiles va-tiles">${tiles || '<li class="sr-empty">Nothing here yet.</li>'}</ul></section>`;
  }
  merchMake(d) {
    const f = this.form.merch;
    const P = d.products[f.product];
    const layout = P.layouts.includes(f.layout) ? f.layout : P.layouts[0];
    const colour = Object.hasOwn(P.colours, f.colour) ? f.colour : Object.keys(P.colours)[0];
    return `<section class="sr-card sr-edit" data-node="make"><header class="sr-head"><span>🛍 Make merch</span><small>${esc(P.method)}</small></header>
      <div class="sr-chips">${Object.entries(d.products).map(([k, p]) => `<button class="sr-chip${f.product === k ? ' is-on' : ''}" data-act="set" data-form="merch" data-key="product" data-val="${k}">${p.icon} ${esc(p.name)}</button>`).join('')}</div>
      <label class="sr-field"><span>Vault graphic</span><select data-form="merch" data-key="art">${d.art.map((id) => `<option value="${esc(id)}"${f.art === id ? ' selected' : ''}>${esc(id)}</option>`).join('')}</select></label>
      ${f.art ? `<div class="va-thumb vart-pick"><img src="/api/artist/file/art/${encodeURIComponent(f.art)}-sm.webp" alt="${esc(f.art)}"></div>` : ''}
      <div class="sr-row2">
        <label class="sr-field"><span>Title (1-3 words)</span><input data-form="merch" data-key="title" maxlength="24" placeholder="e.g. Drone Port" value="${esc(f.title)}"></label>
        <label class="sr-field"><span>Small line</span><input data-form="merch" data-key="sub" maxlength="40" placeholder="Asset Bench · The Vault" value="${esc(f.sub)}"></label>
      </div>
      <div class="sr-field"><span>Layout</span><div class="sr-chips">${P.layouts.map((l) => `<button class="sr-chip${layout === l ? ' is-on' : ''}" data-act="set" data-form="merch" data-key="layout" data-val="${l}">${esc(d.layouts[l] ?? l)}</button>`).join('')}</div></div>
      <div class="sr-field"><span>Colour</span><div class="sr-chips">${Object.entries(P.colours).map(([k, c]) => `<button class="sr-chip${colour === k ? ' is-on' : ''}" data-act="set" data-form="merch" data-key="colour" data-val="${esc(k)}"><i class="vart-swatch" style="background:${esc(c)}"></i>${esc(k)}</button>`).join('')}</div></div>
      <button class="sr-btn is-gold is-wide" data-act="make" data-what="merch" ${this.off() || (!f.title.trim() ? 'disabled' : '')}>${d.job?.kind === 'merch' ? 'Making…' : `🛍 Make ${esc(P.name.toLowerCase())}`}</button>
      <p class="sr-note">Print file ${P.print[0]} × ${P.print[1]} px (${esc(P.inches)}, 300 dpi) to vault-prints/ (never on the site), mockups to public/vault/merch/${esc(f.product)}-${esc(f.art)}.webp.</p>
    </section>`;
  }

  // ── 🗂 Templates: every product ──
  templates(d) {
    const f = this.form.merch;
    const cards = Object.entries(d.products).map(([k, p]) => {
      const last = d.merch.find((t) => t.product === k);
      return `<article class="sr-card vart-tpl">
        <div class="va-thumb vart-tplpic">${last ? `<img src="${esc(last.mockup)}" alt="${esc(p.name)} mockup" loading="lazy">` : `<i>${p.icon}</i>`}</div>
        <header class="sr-head"><span>${p.icon} ${esc(p.name)}</span><small>${esc(p.sub)}</small></header>
        <dl class="vart-spec"><div><dt>Print</dt><dd>${p.print[0]} × ${p.print[1]} px · ${esc(p.inches)}</dd></div><div><dt>Method</dt><dd>${esc(p.method)}</dd></div><div><dt>Layouts</dt><dd>${p.layouts.map((l) => esc((d.layouts[l] ?? l).split(' · ')[0])).join(', ')}</dd></div></dl>
        <div class="vart-swatches">${Object.entries(p.colours).map(([n, c]) => `<i class="vart-swatch" style="background:${esc(c)}" title="${esc(n)}"></i>`).join('')}</div>
        <div class="sr-row"><button class="sr-btn" data-act="use" data-product="${k}">Use ▸</button><button class="sr-btn is-ghost" data-act="sample" data-product="${k}" ${this.off()} title="Make it now from the graphic and title above">✦ Make</button>${last ? `<small class="vart-last">${ago(last.at)}</small>` : ''}</div>
      </article>`;
    }).join('');
    return `<section class="sr-card" data-node="set"><header class="sr-head"><span>🗂 Product templates</span><small>${Object.keys(d.products).length} products · blue &amp; gold</small></header>
        <div class="vart-setrow">
          <label class="sr-field"><span>Vault graphic</span><select data-form="merch" data-key="art">${d.art.map((id) => `<option value="${esc(id)}"${f.art === id ? ' selected' : ''}>${esc(id)}</option>`).join('')}</select></label>
          <label class="sr-field"><span>Title</span><input data-form="merch" data-key="title" maxlength="24" placeholder="e.g. Drone Port" value="${esc(f.title)}"></label>
          <button class="sr-btn is-gold" data-act="make-set" ${this.off() || (!f.title.trim() ? 'disabled' : '')}>${d.job?.kind === 'merch' ? 'Making…' : `✦ Make the full set (${Object.keys(d.products).length})`}</button>
        </div>
        <p class="sr-note">One graphic and title, every product: print files and mockups in about 15 seconds. Each product's default layout and first colour; change them one by one in 🛍 Merch.</p>
      </section>
      <div class="vart-tpls" data-node="lib">${cards}</div>`;
  }

  // ── ⏱ Automation page (16 Nov, user: "put automation tab on the vault artist" -> "make art from a prompt list") ──
  autoPage(d) {
    const a = d.auto ?? { on: false, everyHours: 6, via: 'auto', send: true, queue: [], history: [] };
    const set = { everyHours: a.everyHours, via: a.via, send: a.send, ...(this.form.autoset ?? {}) };
    const f = this.form.auto;
    const k = d.kinds[f.kind];
    const angle = f.angle === '' ? k.angle : Number(f.angle);
    const opt = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const ready = (d.makers ?? []).filter((m) => m.ready);
    const hours = [[1, 'Every hour'], [2, 'Every 2 hours'], [3, 'Every 3 hours'], [6, 'Every 6 hours'], [12, 'Every 12 hours'], [24, 'Once a day'], [48, 'Every 2 days'], [168, 'Once a week']];
    const label = (q) => `${d.kinds[q.kind]?.icon ?? ''} ${d.kinds[q.kind]?.label ?? q.kind} · ${d.angles[q.angle] ?? q.angle} · ${nice(q.style)}${q.wrapper && q.wrapper !== 'full' ? ` · ${esc((d.wrappers ?? {})[q.wrapper] ?? q.wrapper)}` : ''}`;
    const queue = a.queue.map((q, i) => `<li class="sr-na-item vart-q">
        <span class="vart-q-n">${i + 1}</span>
        <span class="sr-na-text"><b>${esc(q.prompt)}</b><small>${label(q)}</small></span>
        <button class="sr-mini" data-act="auto-q" data-how="up" data-id="${esc(q.id)}" ${i ? '' : 'disabled'} title="Move up">↑</button>
        <button class="sr-mini" data-act="auto-q" data-how="down" data-id="${esc(q.id)}" ${i < a.queue.length - 1 ? '' : 'disabled'} title="Move down">↓</button>
        <button class="sr-mini" data-act="auto-q" data-how="remove" data-id="${esc(q.id)}" title="Remove">✕</button></li>`).join('');
    const hist = (a.history ?? []).map((h) => {
      const item = h.id ? d.ai.find((x) => x.id === h.id) : null;
      return `<li class="sr-na-item${h.ok ? '' : ' is-bad'}">${item?.src ? `<img class="sr-thumb" src="${esc(item.small || item.src)}" alt="" loading="lazy">` : `<span class="sr-thumb is-empty">${h.ok ? '▦' : '✕'}</span>`}
        <span class="sr-na-text"><b>${esc(h.prompt)}</b><small>${when(h.at)} · ${h.ok ? (h.sent ? 'sent to the Keeper' : 'made, kept here') : esc(h.error ?? 'failed')}</small></span></li>`;
    }).join('');
    const now = a.current ? `Making “${esc(a.current.prompt.slice(0, 60))}” now` : !a.on ? 'Off - add prompts below, then ▶ Start.' : a.queue.length ? `Next: “${esc(a.queue[0].prompt.slice(0, 60))}” ${a.next ? when(a.next) : 'soon'}` : 'The list is empty.';
    return `<div class="vart-col">
      <section class="sr-card sr-na${a.on ? ' is-on' : ''}" data-node="auto"><header class="sr-head"><span>⏱ Make art on autopilot</span><span class="sr-pill is-${a.on ? 'live' : 'stopped'}">${a.on ? 'On' : 'Off'}</span></header>
        <p class="sr-note">I work down the list below on my own: every so often I make the next prompt exactly as AI Studio would, then send it to the Vault Keeper's inbox as a draft. Nothing reaches the Vault until it's approved there. When the list runs out I stop.</p>
        <p class="sr-na-now" role="status">${now}</p>
        <div class="sr-row2">
          <label class="sr-field"><span>How often</span><select data-form="autoset" data-key="everyHours">${opt(hours.some(([h]) => h === Number(set.everyHours)) ? hours : [...hours, [set.everyHours, `Every ${set.everyHours} h`]], set.everyHours)}</select></label>
          <label class="sr-field"><span>Image maker</span><select data-form="autoset" data-key="via"><option value="auto">Auto (free first)</option>${ready.map((m) => `<option value="${esc(m.id)}" ${set.via === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        </div>
        <label class="sr-lab"><input type="checkbox" data-form="autoset" data-key="send" ${set.send ? 'checked' : ''}> Send each one to the Keeper's inbox</label>
        <p class="sr-note">${set.via === 'auto' ? 'Auto tries free FLUX first, which can drift off the camera angle; OpenAI or Gemini follow it exactly for a few pence a picture.' : 'Each picture costs a few pence on this maker.'}</p>
        <div class="sr-row">${a.on
          ? `<button class="sr-btn" data-act="auto-set" data-on="1">Save</button><button class="sr-btn is-ghost is-danger" data-act="auto-set" data-on="0">■ Stop</button>`
          : `<button class="sr-btn is-gold" data-act="auto-set" data-on="1" ${a.queue.length ? '' : 'disabled'}>▶ Start</button>`}</div>
      </section>
      <section class="sr-card sr-edit" data-node="auto-add"><header class="sr-head"><span>＋ Add to the list</span></header>
        <div class="sr-row2">
          <label class="sr-field"><span>What</span><select data-form="auto" data-key="kind">${opt(Object.entries(d.kinds).filter(([, v]) => v.mode !== undefined).map(([id, v]) => [id, `${v.icon} ${v.label}`]), f.kind)}</select></label>
          <label class="sr-field"><span>Style</span><select data-form="auto" data-key="style">${opt(d.styles.map((x) => [x, nice(x)]), f.style)}</select></label>
          <label class="sr-field"><span>Camera</span><select data-form="auto" data-key="angle">${opt(Object.entries(d.angles).sort((x, y) => y[0] - x[0]), angle)}</select></label>
          <label class="sr-field"><span>Prompt wrapper</span><select data-form="auto" data-key="wrapper">${opt(Object.entries(d.wrappers ?? { full: 'Full wrapper (recommended)' }), f.wrapper)}</select></label>
        </div>
        <label class="sr-field"><span>Prompt:</span><textarea rows="3" data-form="auto" data-key="prompt" placeholder="e.g. a small stone watchtower with a wooden roof">${esc(f.prompt)}</textarea></label>
        <div class="sr-row"><button class="sr-btn is-gold" data-act="auto-add" ${f.prompt.trim().length >= 3 ? '' : 'disabled'}>＋ Add to the list</button><button class="sr-mini" data-act="auto-from-studio" title="Copy what's set up in AI Studio">Use AI Studio's prompt</button></div>
      </section>
      <section class="sr-card" data-node="auto-list"><header class="sr-head"><span>The list</span><small>${a.queue.length}</small>${a.queue.length ? '<button class="sr-mini" data-act="auto-q" data-how="clear">Clear</button>' : ''}</header>
        ${queue ? `<ul class="sr-na-list">${queue}</ul>` : '<p class="sr-empty">No prompts yet. Add some above - I make them top to bottom.</p>'}</section>
      <section class="sr-card" data-node="auto-hist"><header class="sr-head"><span>Made on autopilot</span><small>${(a.history ?? []).length}</small></header>
        ${hist ? `<ul class="sr-na-list">${hist}</ul>` : '<p class="sr-empty">What I make on my own shows up here.</p>'}</section>
    </div>`;
  }

  activity(d) {
    const out = d.job ? d.job.out || 'Starting…' : d.lastJob?.out;
    return `${out ? `<section class="sr-card"><header class="sr-head"><span>${d.job ? `Making ${esc(d.job.label)}…` : `Last job: ${esc(d.lastJob.label)}`}</span><small>${d.job ? '' : d.lastJob.ok ? 'OK' : 'failed'}</small></header><pre class="va-log">${esc(out)}</pre></section>` : ''}
      <section class="sr-card sr-act" data-node="act"><header class="sr-head"><span>Activity</span><small>${d.activity.length}</small></header>
      <ul class="sr-log">${d.activity.map((a) => `<li class="${a.ok ? '' : 'is-bad'}"><time>${when(a.at)}</time><span>${esc(a.text)}</span></li>`).join('') || '<li class="sr-empty">Nothing has happened yet.</li>'}</ul>
    </section>`;
  }

  // ── Actions ──
  onInput(e, changed = false) {
    const t = e.target.closest('[data-form]');
    if (!t || t.tagName === 'BUTTON') return;
    if (t.type === 'file') { if (e.type === 'change') this.charInput(t); return; } // 🧬 picture uploads
    const f = (this.form[t.dataset.form] ??= {}); // ⏱ 'autoset' starts empty
    f[t.dataset.key] = t.type === 'checkbox' ? t.checked : t.value;
    if (t.dataset.form === 'auto' && t.dataset.key === 'kind') f.angle = ''; // each kind has its own default camera
    if (t.dataset.form === 'ai') this.rewrap();
    // Lists and ticks change what the form shows: redraw. Typing keeps its focus; only the Make button follows it.
    if (changed && (t.type === 'checkbox' || t.tagName === 'SELECT')) this.draw(true);
    else this.syncButtons();
  }
  syncButtons() {
    const busy = !!(this.data?.job || this.busy);
    const set = (what, ok) => { const b = this.body.querySelector(`[data-what="${what}"]`); if (b) b.disabled = busy || !ok; };
    set('ai', this.form.ai.prompt.trim().length >= 3);
    set('merch', !!this.form.merch.title.trim());
    const add = this.body.querySelector('[data-act="auto-add"]'); if (add) add.disabled = this.form.auto.prompt.trim().length < 3; // ⏱
    const s = this.body.querySelector('[data-act="make-set"]'); if (s) s.disabled = busy || !this.form.merch.title.trim();
    const cf = this.form.char; const cg = this.body.querySelector('[data-act="char-go"]'); if (cg && cf) cg.disabled = !(cf.name.trim() && (cf.description.trim() || cf.images.length)); // 🧬
    if (cf) { const p = (cf.prompt ?? '').trim(); const d = this.body.querySelector('[data-act="char-draw"]'); if (d) d.disabled = !!this.charBusy || p.length < 10; for (const k of ['char-copy', 'char-vidprompt']) { const b = this.body.querySelector(`[data-act="${k}"]`); if (b) b.disabled = !p; } }
  }

  async onClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    const { act, id } = btn.dataset;
    if (act === 'close') return this.dispose();
    if (await this.charClick(btn)) return; // 🧬
    if (act === 'page') {
      this.page = btn.dataset.page;
      try { localStorage.setItem('vart-page', this.page); } catch { /* not remembered */ }
      this.draw(true);
      return;
    }
    if (act === 'sel') { this.sel[btn.dataset.page] = id; this.draw(true); return; }
    if (act === 'filter') { this.filter[btn.dataset.page] = btn.dataset.f; this.draw(true); return; }
    if (act === 'bg') { this.bg = btn.dataset.bg; this.draw(true); return; }
    if (act === 'set') {
      const f = this.form[btn.dataset.form];
      f[btn.dataset.key] = btn.dataset.val;
      if (btn.dataset.form === 'ai' && btn.dataset.key === 'kind') f.angle = ''; // each kind has its own default camera
      if (btn.dataset.form === 'merch' && btn.dataset.key === 'product') { f.layout = ''; f.colour = ''; }
      if (btn.dataset.form === 'ai') this.rewrap();
      this.draw(true);
      return;
    }
    if (act === 'use') { this.form.merch.product = btn.dataset.product; this.form.merch.layout = ''; this.form.merch.colour = ''; this.page = 'merch'; this.draw(true); return; }
    if (act === 'msg') { this.msg = null; this.draw(true); return; }
    if (act === 'tour') {
      const to = btn.dataset.to;
      this.tour = to === 'open' ? 0 : to === 'close' ? -1 : to === 'back' ? Math.max(0, this.tour - 1) : this.tour + 1 >= TOUR.length ? -1 : this.tour + 1;
      if (this.tour >= 0) this.page = TOUR[this.tour][0];
      this.draw(true);
      return;
    }
    if (act === 'auto-from-studio') { // ⏱ copy AI Studio's set-up into the list form
      const s = this.form.ai;
      Object.assign(this.form.auto, { kind: s.kind, prompt: s.prompt, angle: s.angle, style: s.style, wrapper: s.wrapper });
      this.draw(true);
      return;
    }
    if (act === 'auto-add' || act === 'auto-q' || act === 'auto-set') { // ⏱ the prompt list and automation settings
      let j;
      if (act === 'auto-add') {
        const f = this.form.auto;
        j = await this.call('auto/queue', { action: 'add', entry: { ...f, angle: f.angle === '' ? this.data.kinds[f.kind].angle : Number(f.angle) } });
        if (j.ok) { f.prompt = ''; this.say('Added to the list'); }
      } else if (act === 'auto-q') {
        if (btn.dataset.how === 'clear' && !confirm('Clear the whole list?')) return;
        j = await this.call('auto/queue', { action: btn.dataset.how, id });
      } else {
        const on = btn.dataset.on === '1';
        const set = { ...(this.form.autoset ?? {}) };
        if (set.everyHours !== undefined) set.everyHours = Number(set.everyHours);
        if (on && !this.data.auto?.on && !confirm(`Make the next prompt from the list every ${set.everyHours ?? this.data.auto?.everyHours ?? 6} h and send it to the Keeper? The first one starts now. Pictures from OpenAI or Gemini cost a few pence each.`)) return;
        j = await this.call('auto', { on, ...set });
        if (j.ok) { this.form.autoset = null; this.say(on ? (this.data.auto?.on ? 'Saved' : 'Automation on - the first one is starting') : 'Automation off'); }
      }
      if (!j.ok) this.say(j.error, false);
      await this.load();
      this.draw(true);
      return;
    }
    if (act === 'ai-del' && btn.dataset.sure !== '1') {
      btn.dataset.sure = '1'; btn.textContent = 'Sure? Delete';
      setTimeout(() => { if (btn.isConnected) { btn.dataset.sure = ''; btn.textContent = 'Delete'; } }, 4000);
      return;
    }
    this.busy = act;
    this.draw(true);
    let j;
    const started = (r) => { if (r.ok) this.madeAt = Date.now() - 1000; this.say(r.ok ? 'On it. I’ll show it here when it’s done.' : r.error, r.ok); };
    if (act === 'make') {
      const what = btn.dataset.what;
      if (what === 'particles') j = await this.call('make/particles', this.form.fx);
      else if (what === 'ai') { const f = this.form.ai; j = await this.call('make/ai', { ...f, angle: f.angle === '' ? this.data.kinds[f.kind].angle : Number(f.angle) }); }
      else if (what === 'model') j = await this.call('make/model', { prompt: this.form.model.prompt, from: this.form.model.from || undefined });
      else if (what === 'merch') j = await this.call('make/merch', this.form.merch);
      started(j);
    } else if (act === 'model-from') {
      j = await this.call('make/model', { from: id });
      started(j);
    } else if (act === 'make-set' || act === 'sample') {
      const f = this.form.merch;
      j = await this.call('make/merch', act === 'make-set' ? { all: true, art: f.art, title: f.title, sub: f.sub } : { product: btn.dataset.product, art: f.art, title: f.title || 'The Vault', sub: f.sub });
      started(j);
    } else if (act === 'send') {
      j = await this.call('send', { kind: btn.dataset.kind, id });
      this.say(j.ok ? `Sent ${j.sent} to the Vault Keeper. Approve it in his panel.` : j.error, j.ok);
    } else if (act === 'ai-del') {
      j = await this.call(`ai/${encodeURIComponent(id)}`, { action: 'delete' });
      this.say(j.ok ? 'Deleted' : j.error, j.ok);
      if (j.ok) this.sel.ai = null;
    } else if (act === 'tripo-key') {
      j = await this.call('setup', { tripoKey: btn.dataset.clear ? '' : this.form.model.key });
      this.form.model.key = '';
      this.form.model.showKey = '';
      this.say(j.ok ? (j.tripo ? 'Tripo key saved' : 'Tripo key removed') : j.error, j.ok);
    }
    this.busy = '';
    this.refresh();
    await this.load();
    this.draw(true);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.charViewer?.dispose();
    clearInterval(this.timer);
    clearTimeout(this.msgTimer);
    clearTimeout(this.wrapTimer);
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    this.onClose();
  }
}

Object.assign(VaultArtistPanel.prototype, charMixin); // 🧬 the Characters page
