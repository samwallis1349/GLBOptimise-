import { ASSETS, PACKS } from './vaultCatalog.js';
import { GRID_ANGLES, geom, inGrid, corners, drawGrid, gridSVG, download } from './isoGrid.js';
import { PROMPT_KINDS, PROMPT_STYLES, NEGATIVE, buildPrompt } from './isoPrompt.js';
import { trackApiEvent } from '../../shared/components/ApiLaunchModal.js';

/**
 * The Vault's free isometric tools (replaces the old AI card). Three tabs, all in
 * the browser, nothing sent anywhere:
 *   ▦ Grid Maker     an iso / top-down grid template as PNG or SVG, with the tile maths
 *   ◆ Map Mock-up    place Vault previews on an iso grid to sketch a level; save a PNG
 *   ✎ Prompt Builder the Vault Artist's house prompt, for any image generator
 *
 * @param {HTMLElement} slot  where the tools go
 */

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } },
};
const clamp = (n, lo, hi, d) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d);
const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const ANGLE_OPTS = GRID_ANGLES.map((a) => [a.id, a.label]);

const TABS = [
  { id: 'grid', icon: '▦', name: 'Grid Maker', blurb: 'Iso grid templates' },
  { id: 'mock', icon: '◆', name: 'Map Mock-up', blurb: 'Sketch a level' },
  { id: 'prompt', icon: '✎', name: 'Prompt Builder', blurb: 'Iso art prompts' },
];

// Mock-up: how many tiles wide each kind of sprite starts.
const FOOT = { buildings: 2.6, vehicles: 2, props: 1.1, characters: 0.8, nature: 1.2, icons: 0.6, vfx: 1 };
const PALETTE = ASSETS.filter((a) => (a.cat === 'graphics' && a.sub !== 'scenes') || (a.cat === 'ui' && (a.sub === 'icons' || a.sub === 'vfx')));
const PALETTE_PACKS = PACKS.filter((p) => PALETTE.some((a) => a.pack === p.id));

export function mountIsoTools(slot) {
  const startTab = TABS.some((t) => t.id === store.get('vlt-tool')) ? store.get('vlt-tool') : 'grid';
  const card = document.createElement('div');
  card.className = 'vlt-tools';
  card.innerHTML = `
    <div class="vlt-tools__tabs" role="tablist" aria-label="Free isometric tools">
      ${TABS.map((t) => `<button type="button" role="tab" class="vlt-tools__tab" id="vlt-tab-${t.id}" aria-controls="vlt-pane-${t.id}" aria-selected="${t.id === startTab}" tabindex="${t.id === startTab ? 0 : -1}" data-tab="${t.id}"><span aria-hidden="true">${t.icon}</span><span><strong>${t.name}</strong><small>${t.blurb}</small></span></button>`).join('')}
    </div>

    <div class="vlt-tools__pane" role="tabpanel" id="vlt-pane-grid" aria-labelledby="vlt-tab-grid" data-pane="grid"${startTab === 'grid' ? '' : ' hidden'}>
      <form class="vlt-tools__ctrl" data-grid-form>
        <label>Angle<select name="angle">${opts(ANGLE_OPTS, '26.6')}</select></label>
        <div class="vlt-tools__pair">
          <label>Tile width (px)<input name="w" type="number" min="8" max="512" value="64" inputmode="numeric" /></label>
          <label>Line<select name="lw">${opts([[1, '1 px'], [2, '2 px'], [3, '3 px']], 1)}</select></label>
        </div>
        <div class="vlt-tools__pair">
          <label>Columns<input name="cols" type="number" min="1" max="64" value="8" inputmode="numeric" /></label>
          <label>Rows<input name="rows" type="number" min="1" max="64" value="8" inputmode="numeric" /></label>
        </div>
        <div class="vlt-tools__pair">
          <label>Line colour<input name="line" type="color" value="#94a3b8" /></label>
          <label>Fill<select name="fill">${opts([['none', 'None'], ['checker', 'Checker'], ['all', 'Every tile']], 'checker')}</select></label>
        </div>
        <label class="vlt-tools__check"><input name="labels" type="checkbox" /> Number the tiles (col,row)</label>
        <dl class="vlt-tools__facts" data-grid-facts></dl>
        <div class="vlt-tools__btns">
          <button type="button" class="vlt-btn vlt-btn--gold" data-grid-png>Download PNG</button>
          <button type="button" class="vlt-btn vlt-btn--ghost" data-grid-svg>SVG</button>
        </div>
        <p class="vlt-tools__note" data-grid-note>Transparent background. Use it as a guide layer when you draw, or as a placeholder map in your engine.</p>
      </form>
      <div class="vlt-tools__stage vlt-tools__stage--checker"><canvas data-grid-canvas aria-label="Grid preview"></canvas></div>
    </div>

    <div class="vlt-tools__pane vlt-mock" role="tabpanel" id="vlt-pane-mock" aria-labelledby="vlt-tab-mock" data-pane="mock"${startTab === 'mock' ? '' : ' hidden'}>
      <div class="vlt-mock__side">
        <label>Angle<select data-mock-angle>${opts(ANGLE_OPTS, '26.6')}</select></label>
        <div class="vlt-tools__pair">
          <label>Grid<select data-mock-size>${opts([[6, '6 × 6'], [8, '8 × 8'], [10, '10 × 10'], [12, '12 × 12']], 10)}</select></label>
          <label>Library<select data-mock-pack>${opts([['all', 'All'], ...PALETTE_PACKS.map((p) => [p.id, p.name])], 'all')}</select></label>
        </div>
        <div class="vlt-mock__palette" data-mock-palette role="listbox" aria-label="Vault art to place"></div>
        <p class="vlt-tools__note">Pick a piece, then click the grid to place it, or drag it on. Drag placed pieces to move them.</p>
      </div>
      <div class="vlt-mock__main">
        <div class="vlt-mock__bar" role="toolbar" aria-label="Selected piece">
          <button type="button" class="vlt-chip" data-mock-act="smaller" title="Smaller">−</button>
          <button type="button" class="vlt-chip" data-mock-act="bigger" title="Bigger">+</button>
          <button type="button" class="vlt-chip" data-mock-act="flip" title="Mirror">⇋ Flip</button>
          <button type="button" class="vlt-chip" data-mock-act="remove" title="Remove (Delete key)">✕ Remove</button>
          <span class="vlt-mock__spacer"></span>
          <button type="button" class="vlt-chip" data-mock-act="clear">Clear all</button>
          <button type="button" class="vlt-btn vlt-btn--gold vlt-mock__save" data-mock-act="save">Save PNG</button>
        </div>
        <div class="vlt-mock__viewport" data-mock-view>
          <div class="vlt-mock__world" data-mock-world tabindex="0" aria-label="Mock-up grid. Arrow keys move the selected piece, Delete removes it.">
            <div class="vlt-mock__plane" data-mock-plane>
              <canvas data-mock-canvas></canvas>
              <svg class="vlt-mock__hl" data-mock-hl aria-hidden="true"><polygon data-hl-hover /><polygon data-hl-sel /></svg>
              <div class="vlt-mock__items" data-mock-items></div>
            </div>
          </div>
        </div>
        <p class="vlt-tools__note" data-mock-note>Uses the Vault's small previews. <a href="/pricing">Unlock Full Access or Lifetime</a> for the full-resolution files.</p>
      </div>
    </div>

    <div class="vlt-tools__pane" role="tabpanel" id="vlt-pane-prompt" aria-labelledby="vlt-tab-prompt" data-pane="prompt"${startTab === 'prompt' ? '' : ' hidden'}>
      <form class="vlt-tools__ctrl" data-prompt-form>
        <div class="vlt-tools__pair">
          <label>What is it<select name="kind">${opts(Object.entries(PROMPT_KINDS).map(([k, v]) => [k, v.label]), 'building')}</select></label>
          <label>Style<select name="style">${opts(Object.entries(PROMPT_STYLES).map(([k, v]) => [k, v.label]), 'painted')}</select></label>
        </div>
        <label>Describe it<input name="subject" type="text" maxlength="200" autocomplete="off" /></label>
        <div class="vlt-tools__chips" data-prompt-eg></div>
        <label>Angle<select name="angle">${opts([[30, '30° · true isometric'], [26.6, '26.6° · 2:1 pixel iso'], [25, '25° isometric'], [0, 'Front 0°'], [90, 'Top-down 90°']], 30)}</select></label>
        <label class="vlt-tools__check"><input name="arch" type="checkbox" /> Black doorways and blank signs (no garbled text)</label>
        <label class="vlt-tools__check"><input name="isolate" type="checkbox" /> Plain white background, easy to cut out</label>
      </form>
      <div class="vlt-tools__out">
        <label for="vlt-prompt-out">Your prompt</label>
        <textarea id="vlt-prompt-out" rows="7" readonly data-prompt-out></textarea>
        <div class="vlt-tools__btns">
          <button type="button" class="vlt-btn vlt-btn--gold" data-copy="out">Copy prompt</button>
          <button type="button" class="vlt-btn vlt-btn--ghost" data-prompt-grid>Check it on the grid →</button>
        </div>
        <label for="vlt-prompt-neg">Negative prompt <small>(for generators that take one)</small></label>
        <textarea id="vlt-prompt-neg" rows="2" readonly data-prompt-neg>${esc(NEGATIVE)}</textarea>
        <div class="vlt-tools__btns"><button type="button" class="vlt-btn vlt-btn--ghost" data-copy="neg">Copy negative</button></div>
        <p class="vlt-tools__note" data-prompt-note>Works in any image generator. It's the same house style the Vault's own art is made with, so what you make sits next to Vault packs.</p>
      </div>
    </div>`;
  slot.appendChild(card);

  const q = (s) => card.querySelector(s);
  const qa = (s) => [...card.querySelectorAll(s)];

  // ---------- tabs ----------
  const tabs = qa('[data-tab]');
  function showTab(id, focus = false) {
    tabs.forEach((t) => { const on = t.dataset.tab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    qa('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== id; });
    store.set('vlt-tool', id);
    if (id === 'grid') drawGridPane();
    if (id === 'mock') fitMock();
  }
  tabs.forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  q('[role="tablist"]').addEventListener('keydown', (e) => {
    const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step) { e.preventDefault(); showTab(tabs[(i + step + tabs.length) % tabs.length].dataset.tab, true); }
  });

  // ---------- ▦ Grid Maker ----------
  const gf = q('[data-grid-form]');
  const gc = q('[data-grid-canvas]');
  function gridOpts() {
    const v = Object.fromEntries(new FormData(gf));
    return {
      angle: v.angle, w: clamp(+v.w, 8, 512, 64), cols: clamp(+v.cols, 1, 64, 8), rows: clamp(+v.rows, 1, 64, 8),
      style: { line: v.line, lineWidth: +v.lw || 1, fill: v.fill, labels: !!v.labels },
    };
  }
  let gridTooBig = false;
  function drawGridPane() {
    const o = gridOpts();
    const g = geom(o.angle, o.w, o.cols, o.rows);
    const W = Math.ceil(g.W), H = Math.ceil(g.H);
    gridTooBig = W > 8192 || H > 8192;
    const ratio = g.square ? '1 : 1' : `1 : ${(g.h / g.w).toFixed(3)}`;
    q('[data-grid-facts]').innerHTML = `
      <div><dt>Tile</dt><dd>${g.w} × ${g.h} px</dd></div>
      <div><dt>Height : width</dt><dd>${ratio}${g.a.id === '26.6' ? ' (2:1)' : ''}</dd></div>
      <div><dt>Image</dt><dd>${W} × ${H} px</dd></div>`;
    q('[data-grid-png]').disabled = q('[data-grid-svg]').disabled = gridTooBig;
    const note = q('[data-grid-note]');
    note.classList.toggle('is-warn', gridTooBig);
    note.textContent = gridTooBig ? 'That is bigger than 8192 px. Use fewer tiles or a smaller tile width.' : !g.square && g.w * g.a.ratio !== g.h ? `Tile height rounded to ${g.h} px (exact: ${(g.w * g.a.ratio).toFixed(2)}) so it lines up on whole pixels.` : 'Transparent background. Use it as a guide layer when you draw, or as a placeholder map in your engine.';
    if (gridTooBig) return;
    gc.width = W; gc.height = H;
    const ctx = gc.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    drawGrid(ctx, g, o.style);
    return { g, o };
  }
  gf.addEventListener('input', drawGridPane);
  gf.addEventListener('submit', (e) => e.preventDefault());
  const gridName = () => { const o = gridOpts(); return `iso-grid-${o.angle.replace('.', '_')}deg-${o.w}px-${o.cols}x${o.rows}`; };
  q('[data-grid-png]').addEventListener('click', () => {
    if (!drawGridPane()) return;
    gc.toBlob((b) => b && download(b, `${gridName()}.png`), 'image/png');
    trackApiEvent('vault_grid_download');
  });
  q('[data-grid-svg]').addEventListener('click', () => {
    const o = gridOpts();
    download(new Blob([gridSVG(geom(o.angle, o.w, o.cols, o.rows), o.style)], { type: 'image/svg+xml' }), `${gridName()}.svg`);
    trackApiEvent('vault_grid_download');
  });

  // ---------- ◆ Map Mock-up ----------
  const saved = store.get('vlt-mock') ?? {};
  const known = new Set(PALETTE.map((a) => a.id));
  const mock = {
    angle: GRID_ANGLES.some((a) => a.id === saved.angle) ? saved.angle : '26.6',
    size: [6, 8, 10, 12].includes(saved.size) ? saved.size : 10,
    items: Array.isArray(saved.items) ? saved.items.filter((it) => known.has(it.id)).map((it, k) => ({ k, id: it.id, c: it.c | 0, r: it.r | 0, s: +it.s || 1, flip: !!it.flip })) : [],
    brush: null, sel: null, g: null, scale: 1, top: 0,
  };
  let uid = mock.items.length;
  q('[data-mock-angle]').value = mock.angle;
  q('[data-mock-size]').value = String(mock.size);

  const world = q('[data-mock-world]');
  const plane = q('[data-mock-plane]');
  const view = q('[data-mock-view]');
  const mc = q('[data-mock-canvas]');
  const layer = q('[data-mock-items]');
  const hl = q('[data-mock-hl]');
  const assetOf = (id) => ASSETS.find((a) => a.id === id);
  const save = () => store.set('vlt-mock', { angle: mock.angle, size: mock.size, items: mock.items.map(({ id, c, r, s, flip }) => ({ id, c, r, s, flip })) });

  // Only cut-out art works on the grid: leave out any preview whose corners aren't see-through.
  const solid = new Set();
  function checkCutouts() {
    return Promise.all(PALETTE.map((a) => new Promise((res) => {
      const im = new Image();
      im.onload = () => {
        try {
          const c = Object.assign(document.createElement('canvas'), { width: 8, height: 8 });
          const x = c.getContext('2d', { willReadFrequently: true });
          x.drawImage(im, 0, 0, 8, 8);
          const alpha = [[0, 0], [7, 0], [0, 7], [7, 7]].map(([u, v]) => x.getImageData(u, v, 1, 1).data[3]);
          if (alpha.filter((al) => al > 200).length >= 3) solid.add(a.id);
        } catch { /* can't read it: keep it */ }
        res();
      };
      im.onerror = () => { solid.add(a.id); res(); };
      im.src = `/vault/${a.id}-sm.webp`;
    }))).then(renderPalette);
  }

  function renderPalette() {
    const pack = q('[data-mock-pack]').value;
    q('[data-mock-palette]').innerHTML = PALETTE.filter((a) => !solid.has(a.id) && (pack === 'all' || a.pack === pack)).map((a) => `
      <button type="button" class="vlt-mock__piece${mock.brush === a.id ? ' is-active' : ''}" role="option" aria-selected="${mock.brush === a.id}" data-piece="${a.id}" title="${esc(a.name)}">
        <img src="/vault/${a.id}-sm.webp" alt="${esc(a.name)}" draggable="true" data-drag="${a.id}" loading="lazy" />
      </button>`).join('');
  }

  function regrid() {
    const w = mock.angle === '90' ? 64 : 96;
    mock.g = geom(mock.angle, w, mock.size, mock.size);
    const W = Math.ceil(mock.g.W), H = Math.ceil(mock.g.H);
    mock.top = Math.round(mock.g.w * 1.6); // headroom so tall sprites on the back row aren't cut off
    mc.width = W; mc.height = H;
    plane.style.cssText = `top:${mock.top}px;width:${W}px;height:${H}px`;
    world.style.width = `${W}px`; world.style.height = `${H + mock.top}px`;
    hl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const ctx = mc.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    drawGrid(ctx, mock.g, { line: 'rgba(148,163,184,0.45)', fill: 'checker', fillA: 'rgba(148,163,184,0.07)' });
    mock.items = mock.items.filter((it) => inGrid(mock.g, it.c, it.r));
    renderItems();
    fitMock();
  }

  function fitMock() {
    if (!mock.g || view.offsetParent === null) return;
    mock.scale = Math.min(1, view.clientWidth / mock.g.W);
    world.style.transform = `scale(${mock.scale})`;
    view.style.height = `${Math.ceil((mock.g.H + mock.top) * mock.scale)}px`;
  }

  function itemBox(it) {
    const a = assetOf(it.id);
    const [x, y] = mock.g.foot(it.c, it.r);
    return { x, y, w: Math.round((FOOT[a.sub] ?? 1) * mock.g.w * it.s) };
  }

  function renderItems() {
    const order = [...mock.items].sort((a, b) => a.c + a.r - (b.c + b.r) || a.k - b.k);
    layer.innerHTML = order.map((it) => {
      const b = itemBox(it);
      const a = assetOf(it.id);
      return `<img class="vlt-mock__item${mock.sel === it.k ? ' is-sel' : ''}" src="/vault/${it.id}-sm.webp" alt="${esc(a.name)}" draggable="false" data-item="${it.k}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;transform:translate(-50%,-100%)${it.flip ? ' scaleX(-1)' : ''}" />`;
    }).join('');
    setPoly('[data-hl-sel]', mock.items.find((x) => x.k === mock.sel));
    const has = mock.sel != null;
    qa('[data-mock-act="smaller"],[data-mock-act="bigger"],[data-mock-act="flip"],[data-mock-act="remove"]').forEach((b) => { b.disabled = !has; });
    q('[data-mock-act="clear"]').disabled = q('[data-mock-act="save"]').disabled = !mock.items.length;
  }

  function setPoly(sel, at) {
    const p = hl.querySelector(sel);
    if (!at || !inGrid(mock.g, at.c, at.r)) { p.setAttribute('points', ''); return; }
    p.setAttribute('points', corners(mock.g, at.c, at.r).map((pt) => pt.join(',')).join(' '));
  }

  const toWorld = (e) => { const r = plane.getBoundingClientRect(); return [(e.clientX - r.left) / mock.scale, (e.clientY - r.top) / mock.scale]; };
  const tileOf = (e) => { const [c, r] = mock.g.tileAt(...toWorld(e)); return { c, r }; };

  function place(id, at) {
    if (!inGrid(mock.g, at.c, at.r)) return;
    const it = { k: uid++, id, c: at.c, r: at.r, s: 1, flip: false };
    mock.items.push(it);
    mock.sel = it.k;
    renderItems(); save();
  }

  let drag = null;
  let skipClick = false;
  world.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-item]');
    skipClick = !!el;
    if (!el) return;
    e.preventDefault();
    mock.sel = +el.dataset.item;
    drag = { k: mock.sel, id: e.pointerId };
    world.setPointerCapture(e.pointerId);
    world.focus({ preventScroll: true });
    renderItems();
  });
  world.addEventListener('pointermove', (e) => {
    const at = tileOf(e);
    setPoly('[data-hl-hover]', drag || mock.brush ? at : null);
    if (!drag) return;
    const it = mock.items.find((x) => x.k === drag.k);
    if (it && inGrid(mock.g, at.c, at.r) && (it.c !== at.c || it.r !== at.r)) { it.c = at.c; it.r = at.r; renderItems(); }
  });
  const endDrag = () => { if (drag) { drag = null; save(); } };
  world.addEventListener('pointerup', endDrag);
  world.addEventListener('pointercancel', endDrag);
  world.addEventListener('pointerleave', () => { if (!drag) setPoly('[data-hl-hover]', null); });
  world.addEventListener('click', (e) => {
    if (skipClick) { skipClick = false; return; }
    if (mock.brush) place(mock.brush, tileOf(e));
    else { mock.sel = null; renderItems(); }
  });
  // Drag straight from the palette.
  card.addEventListener('dragstart', (e) => { const id = e.target.dataset?.drag; if (id) e.dataTransfer.setData('text/x-vault', id); });
  world.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-vault')) { e.preventDefault(); setPoly('[data-hl-hover]', tileOf(e)); } });
  world.addEventListener('drop', (e) => { const id = e.dataTransfer.getData('text/x-vault'); if (known.has(id)) { e.preventDefault(); place(id, tileOf(e)); setPoly('[data-hl-hover]', null); } });

  world.addEventListener('keydown', (e) => {
    const it = mock.items.find((x) => x.k === mock.sel);
    if (e.key === 'Escape') { mock.brush = null; mock.sel = null; renderPalette(); renderItems(); return; }
    if (!it) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); act('remove'); return; }
    const mv = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (mv && inGrid(mock.g, it.c + mv[0], it.r + mv[1])) { e.preventDefault(); it.c += mv[0]; it.r += mv[1]; renderItems(); save(); }
  });

  q('[data-mock-palette]').addEventListener('click', (e) => {
    const b = e.target.closest('[data-piece]');
    if (!b) return;
    mock.brush = mock.brush === b.dataset.piece ? null : b.dataset.piece;
    renderPalette();
    q('[data-mock-note]').innerHTML = mock.brush ? `Click a tile to place <strong>${esc(assetOf(mock.brush).name)}</strong>. Press Esc or click it again to stop.` : 'Uses the Vault\'s small previews. <a href="/pricing">Unlock Full Access or Lifetime</a> for the full-resolution files.';
  });
  q('[data-mock-pack]').addEventListener('change', renderPalette);
  q('[data-mock-angle]').addEventListener('change', (e) => { mock.angle = e.target.value; regrid(); save(); });
  q('[data-mock-size]').addEventListener('change', (e) => { mock.size = +e.target.value; regrid(); save(); });

  function act(what) {
    const it = mock.items.find((x) => x.k === mock.sel);
    if (what === 'clear') { mock.items = []; mock.sel = null; }
    else if (what === 'save') { savePng(); return; }
    else if (!it) return;
    else if (what === 'bigger') it.s = Math.min(4, +(it.s * 1.15).toFixed(3));
    else if (what === 'smaller') it.s = Math.max(0.25, +(it.s / 1.15).toFixed(3));
    else if (what === 'flip') it.flip = !it.flip;
    else if (what === 'remove') { mock.items = mock.items.filter((x) => x !== it); mock.sel = null; }
    renderItems(); save();
  }
  q('.vlt-mock__bar').addEventListener('click', (e) => { const b = e.target.closest('[data-mock-act]'); if (b && !b.disabled) act(b.dataset.mockAct); });

  async function savePng() {
    const g = mock.g;
    const T = mock.top;
    const W = Math.ceil(g.W), H = Math.ceil(g.H) + T + 28;
    const out = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#0a1120';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(mc, 0, T);
    const order = [...mock.items].sort((a, b) => a.c + a.r - (b.c + b.r) || a.k - b.k);
    const imgs = await Promise.all(order.map((it) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = `/vault/${it.id}-sm.webp`; })));
    order.forEach((it, i) => {
      const im = imgs[i];
      if (!im) return;
      const b = itemBox(it);
      const h = (b.w * im.naturalHeight) / im.naturalWidth;
      ctx.save();
      ctx.translate(b.x, b.y + T);
      if (it.flip) ctx.scale(-1, 1);
      ctx.drawImage(im, -b.w / 2, -h, b.w, h);
      ctx.restore();
    });
    ctx.fillStyle = 'rgba(230,237,247,0.55)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Mock-up made free at assetbench.co.uk/vault · preview art', W - 12, H - 10);
    out.toBlob((b) => b && download(b, 'vault-map-mockup.png'), 'image/png');
    trackApiEvent('vault_mockup_save');
  }

  new ResizeObserver(fitMock).observe(view);

  // ---------- ✎ Prompt Builder ----------
  const pf = q('[data-prompt-form]').elements;
  function syncKind() {
    const k = PROMPT_KINDS[pf.kind.value];
    pf.angle.value = String(k.angle);
    pf.arch.checked = !!k.arch;
    pf.isolate.checked = !!k.isolate;
    pf.isolate.disabled = !!(k.scene || k.tile);
    pf.subject.placeholder = `e.g. ${k.eg[0]}`;
    q('[data-prompt-eg]').innerHTML = k.eg.map((t) => `<button type="button" class="vlt-chip" data-eg="${esc(t)}">${esc(t)}</button>`).join('');
  }
  function renderPrompt() {
    q('[data-prompt-out]').value = buildPrompt({ kind: pf.kind.value, subject: pf.subject.value, angle: Number(pf.angle.value), style: pf.style.value, arch: pf.arch.checked, isolate: pf.isolate.checked });
    q('[data-prompt-grid]').hidden = !['30', '26.6', '25', '90'].includes(pf.angle.value);
  }
  q('[data-prompt-form]').addEventListener('input', (e) => { if (e.target.name === 'kind') syncKind(); renderPrompt(); });
  q('[data-prompt-form]').addEventListener('submit', (e) => e.preventDefault());
  q('[data-prompt-eg]').addEventListener('click', (e) => { const b = e.target.closest('[data-eg]'); if (b) { pf.subject.value = b.dataset.eg; renderPrompt(); } });
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const ta = q(b.dataset.copy === 'out' ? '[data-prompt-out]' : '[data-prompt-neg]');
    let ok = false;
    try { await navigator.clipboard.writeText(ta.value); ok = true; } catch { ta.select(); try { ok = document.execCommand('copy'); } catch { /* not allowed */ } }
    const label = b.textContent;
    b.textContent = ok ? 'Copied ✓' : 'Select and copy';
    setTimeout(() => { b.textContent = label; }, 1600);
    if (ok && b.dataset.copy === 'out') trackApiEvent('vault_prompt_copy');
  });
  q('[data-prompt-grid]').addEventListener('click', () => {
    const a = pf.angle.value === '90' ? '90' : pf.angle.value;
    gf.elements.angle.value = a;
    showTab('grid', true);
  });

  // ---------- start ----------
  syncKind();
  renderPrompt();
  renderPalette();
  checkCutouts();
  regrid();
  showTab(startTab);
}
