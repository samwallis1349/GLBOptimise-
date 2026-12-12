/**
 * ActionColouringWidget (6 Dec 2026):
 * Standalone 2-card (--span-c: 8) homepage-scale widget encapsulating the Robot Lair's
 * Photo / 3D Model -> Action Scene + Print-Ready Colouring Page ZIP pipeline.
 *
 * Reuses colourPage.js (modelToImage, lockTo8Colours, colouringStudio, svgToPng, buildActionPackZip)
 * and streams POST /api/ai/colouring-pipeline (Astra + GPT Image 2.6 Sunburst / FLUX.2 fallback).
 */
import './action-colouring-widget.css';
import {
  MODEL_EXT,
  modelToImage,
  lockTo8Colours,
  colouringToolConvert,
  buildActionPackZip,
} from '../../pages/vault/workshop/colourPage.js';
import { emitSitePulse } from '../../services/SitePulseBus.js';

const MAX_UPLOAD = 15 * 1024 * 1024;
const DEMO_MASTER = '/vault/gamer-santa-hover-sleigh-master.webp';
const DEMO_LINES = '/vault/gamer-santa-hover-sleigh.webp';
const DEMO_PALETTE = ['#111827', '#ef4444', '#38bdf8', '#fbbf24', '#f8fafc'];

function readLicenceKey() {
  try {
    const main = JSON.parse(localStorage.getItem('assetbench_license_v1') || 'null');
    if (main?.valid && main?.key) return String(main.key).trim();
    const tools = JSON.parse(localStorage.getItem('assetbench_tool_licenses_v1') || '{}');
    if (tools?.['line-studio']?.valid && tools['line-studio']?.key) return String(tools['line-studio'].key).trim();
  } catch { /* storage unavailable */ }
  return '';
}

function titleFromFile(rawName, fallback) {
  const clean = String(rawName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || /^(image|artwork|model|upload|file|photo|img)$/i.test(clean)) return fallback;
  return clean.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 64);
}

async function relayToShopAgent({ name, sourceName, colourCount, colouringBlob, masterBlob, zipBlob, palette, uniqueColorCount, analysis, prompt }) {
  if (!colouringBlob) return;
  try {
    const fd = new FormData();
    fd.append('meta', JSON.stringify({
      name: name || 'Action Colouring Page',
      sourceName: sourceName || '',
      source: `widget-${colourCount}colour`,
      palette,
      uniqueColorCount,
      analysis,
      prompt,
      formats: [...(masterBlob ? ['Master Coloured'] : []), 'PNG', 'JPG', 'SVG', 'WebP', ...(zipBlob ? ['ZIP'] : [])],
    }));
    fd.append('colouring', colouringBlob, 'colouring-page.png');
    if (masterBlob) fd.append('master', masterBlob, `action-scene-${colourCount}-colour.png`);
    if (zipBlob) fd.append('zip', zipBlob, 'action-pack.zip');
    await fetch('/api/lair-inbox/submit', { method: 'POST', body: fd });
  } catch { /* non-blocking */ }
}

/**
 * Create a 2-card homepage-scale Action Colouring Page Widget.
 * Set `--span-c: 8; --span-r: 1;` in any 12-column `.bento` grid.
 */
export function ActionColouringWidget({ defaultColours = 5 } = {}) {
  const card = document.createElement('section');
  card.className = 'acw-card';
  card.style.setProperty('--span-c', '8');
  card.style.setProperty('--span-r', '1');
  card.setAttribute('aria-label', 'Action Colouring Page Generator');

  let colourCount = defaultColours === 8 ? 8 : defaultColours === 4 ? 4 : 5;
  let viewMode = 'split'; // 'split' | 'duo' | 'colour' | 'lines'
  let splitPct = 52;
  let busy = false;
  let runSeq = 0;

  const objectUrls = { src: '', master: '', lines: '', zip: '', svg: '' };
  const revokeAll = () => {
    for (const k of Object.keys(objectUrls)) {
      if (objectUrls[k]) {
        URL.revokeObjectURL(objectUrls[k]);
        objectUrls[k] = '';
      }
    }
  };

  card.innerHTML = `
    <div class="acw-card__glow" aria-hidden="true"></div>
    <div class="acw-card__grid-bg" aria-hidden="true"></div>

    <!-- LEFT: Interactive 2-Page Stage -->
    <div class="acw-stage" data-stage>
      <div class="acw-stage__topbar">
        <div class="acw-stage__pills" role="tablist" aria-label="Preview view">
          <button type="button" class="acw-pill is-active" data-view="split" role="tab" aria-selected="true">Split</button>
          <button type="button" class="acw-pill" data-view="duo" role="tab" aria-selected="false">2-Page</button>
          <button type="button" class="acw-pill" data-view="colour" role="tab" aria-selected="false">Colour</button>
          <button type="button" class="acw-pill" data-view="lines" role="tab" aria-selected="false">Lines</button>
        </div>
        <span class="acw-stage__badge" data-stage-badge>LIVE SAMPLE</span>
      </div>

      <div class="acw-viewport is-split" data-viewport style="--split:${splitPct}%">
        <!-- Split / Single view -->
        <div class="acw-compare" data-compare>
          <div class="acw-compare__layer acw-compare__lines">
            <img data-img-lines src="${DEMO_LINES}" alt="Print-ready colouring page" decoding="async" />
            <span class="acw-tag acw-tag--right">🖍 Colouring Page</span>
          </div>
          <div class="acw-compare__layer acw-compare__master">
            <img data-img-master src="${DEMO_MASTER}" alt="4-colour action scene poster" decoding="async" />
            <span class="acw-tag acw-tag--left" data-master-tag>🎨 ${colourCount}-Colour Action</span>
          </div>
          <div class="acw-divider" data-divider aria-hidden="true">
            <span class="acw-divider__knob" title="Drag to compare">⇄</span>
          </div>
          <input type="range" class="acw-slider" data-slider min="6" max="94" value="${splitPct}" aria-label="Compare colour poster and colouring page" />
        </div>

        <!-- 2-Page Side-by-Side view -->
        <div class="acw-duo" data-duo hidden>
          <figure class="acw-duo__sheet acw-duo__sheet--colour">
            <img data-duo-master src="${DEMO_MASTER}" alt="Colour action poster" />
            <figcaption data-duo-master-cap>🎨 ${colourCount}-Colour</figcaption>
          </figure>
          <figure class="acw-duo__sheet acw-duo__sheet--lines">
            <img data-duo-lines src="${DEMO_LINES}" alt="Colouring page" />
            <figcaption>🖍 Colouring</figcaption>
          </figure>
        </div>

        <!-- Live Scanner Overlay while generating -->
        <div class="acw-scan" data-scan hidden>
          <img class="acw-scan__bg" data-scan-img alt="" />
          <div class="acw-scan__beam" aria-hidden="true"></div>
          <div class="acw-scan__hud">
            <div class="acw-scan__ring" aria-hidden="true"><span></span></div>
            <strong class="acw-scan__title" data-scan-title>Analysing subject…</strong>
            <p class="acw-scan__note" data-scan-note>Astra is designing your dynamic action pose &amp; palette</p>
          </div>
        </div>

        <!-- Drag overlay -->
        <div class="acw-drag-veil" aria-hidden="true">
          <div class="acw-drag-veil__box">
            <span class="acw-drag-veil__icon">⚡</span>
            <strong>Drop photo or 3D model</strong>
            <small>PNG · JPG · WebP · GLB · FBX</small>
          </div>
        </div>
      </div>

      <div class="acw-stage__foot">
        <div class="acw-swatches" data-swatches>
          <span class="acw-swatches__label" data-sw-label>${colourCount}/${colourCount}</span>
          <div class="acw-swatches__list" data-sw-list></div>
        </div>
        <span class="acw-stage__hint" data-stage-hint>Drag handle to compare · or drop any image</span>
      </div>
    </div>

    <!-- RIGHT: Tactile Robot Lair Console -->
    <div class="acw-console">
      <header class="acw-head">
        <div class="acw-head__meta">
          <span class="acw-eyebrow"><i></i> ROBOT LAIR · FREE PACK</span>
          <div class="acw-count-toggle" role="group" aria-label="Colour lock count">
            <button type="button" class="acw-ct ${colourCount === 5 ? 'is-on' : ''}" data-colours="5" aria-pressed="${colourCount === 5}">5 Col</button>
            <button type="button" class="acw-ct ${colourCount === 4 ? 'is-on' : ''}" data-colours="4" aria-pressed="${colourCount === 4}">4 Col</button>
          </div>
        </div>
        <h3 class="acw-title">Action <span>Colouring</span> Studio</h3>
        <p class="acw-lede">Turn any photo, character or 3D GLB/FBX into an explosive <strong>${colourCount}-colour action poster</strong> + clean <strong>print-ready colouring page ZIP</strong>.</p>
      </header>

      <!-- Drop Chamber -->
      <label class="acw-drop" data-drop>
        <input type="file" accept="image/png,image/jpeg,image/webp,.glb,.gltf,.fbx" hidden data-input />
        <span class="acw-drop__thumb-wrap" data-thumb-wrap hidden>
          <img class="acw-drop__thumb" data-thumb alt="Uploaded subject" />
        </span>
        <span class="acw-drop__icon" data-drop-icon aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
        </span>
        <span class="acw-drop__copy">
          <strong class="acw-drop__title" data-status>Drop photo or 3D model here</strong>
          <small class="acw-drop__sub" data-sub>PNG, JPG, WebP, GLB or FBX · 2-page ZIP output</small>
        </span>
        <span class="acw-drop__cta">Browse</span>
      </label>

      <!-- 4-Step Pipeline LED Strip -->
      <ol class="acw-steps" data-steps aria-label="Generation pipeline">
        <li data-st="analyse"><span class="acw-steps__dot"></span><span>Analyse</span></li>
        <li data-st="prompt"><span class="acw-steps__dot"></span><span>Action</span></li>
        <li data-st="generate"><span class="acw-steps__dot"></span><span>Paint</span></li>
        <li data-st="trace"><span class="acw-steps__dot"></span><span>Trace &amp; ZIP</span></li>
      </ol>

      <!-- Pack Contents Spec Strip -->
      <div class="acw-specs" aria-label="Included in every free ZIP">
        <div class="acw-spec">
          <span class="acw-spec__icon" aria-hidden="true">🎨</span>
          <div>
            <strong data-spec-col>${colourCount}-Col Poster</strong>
            <small>Flat HD PNG</small>
          </div>
        </div>
        <div class="acw-spec">
          <span class="acw-spec__icon" aria-hidden="true">🖍</span>
          <div>
            <strong>Line Sheet</strong>
            <small>PNG + SVG</small>
          </div>
        </div>
        <div class="acw-spec">
          <span class="acw-spec__icon" aria-hidden="true">🧊</span>
          <div>
            <strong>2D or 3D In</strong>
            <small>GLB · FBX</small>
          </div>
        </div>
      </div>

      <!-- Live Action Footer -->
      <div class="acw-actions">
        <button type="button" class="acw-btn acw-btn--gold" data-primary-btn>
          <span class="acw-btn__spark" aria-hidden="true">✦</span>
          <span data-primary-label>Make Free Colouring Pack</span>
        </button>

        <div class="acw-ready-bar" data-ready-bar hidden>
          <a class="acw-btn acw-btn--gold acw-btn--dl" data-dl-zip download="assetbench-action-colouring-pack.zip">
            <span aria-hidden="true">⬇</span>
            <span>Download 2-Page ZIP</span>
          </a>
          <a class="acw-icon-btn" data-dl-png download="colouring-page.png" title="Download colouring page PNG">PNG</a>
          <a class="acw-icon-btn" data-dl-svg download="colouring-page.svg" title="Download vector colouring page SVG">SVG</a>
          <button type="button" class="acw-icon-btn acw-icon-btn--ghost" data-reset title="Make another">↺</button>
        </div>

        <div class="acw-meta-foot">
          <span class="acw-meta-chip">✦ 2 Pages: Colour + Lines</span>
          <a class="acw-lair-link" href="/shop#vlt-colouring">Open Robot Lair →</a>
        </div>
      </div>
    </div>
  `;

  // Refs
  const viewport = card.querySelector('[data-viewport]');
  const compareEl = card.querySelector('[data-compare]');
  const duoEl = card.querySelector('[data-duo]');
  const slider = card.querySelector('[data-slider]');
  const imgMaster = card.querySelector('[data-img-master]');
  const imgLines = card.querySelector('[data-img-lines]');
  const duoMaster = card.querySelector('[data-duo-master]');
  const duoLines = card.querySelector('[data-duo-lines]');
  const masterTag = card.querySelector('[data-master-tag]');
  const duoMasterCap = card.querySelector('[data-duo-master-cap]');
  const stageBadge = card.querySelector('[data-stage-badge]');
  const stageHint = card.querySelector('[data-stage-hint]');
  const scanEl = card.querySelector('[data-scan]');
  const scanImg = card.querySelector('[data-scan-img]');
  const scanTitle = card.querySelector('[data-scan-title]');
  const scanNote = card.querySelector('[data-scan-note]');
  const swLabel = card.querySelector('[data-sw-label]');
  const swList = card.querySelector('[data-sw-list]');
  const ledeEl = card.querySelector('.acw-lede');
  const dropEl = card.querySelector('[data-drop]');
  const inputEl = card.querySelector('[data-input]');
  const thumbWrap = card.querySelector('[data-thumb-wrap]');
  const thumbImg = card.querySelector('[data-thumb]');
  const dropIcon = card.querySelector('[data-drop-icon]');
  const statusEl = card.querySelector('[data-status]');
  const subEl = card.querySelector('[data-sub]');
  const stepsEl = card.querySelector('[data-steps]');
  const primaryBtn = card.querySelector('[data-primary-btn]');
  const primaryLabel = card.querySelector('[data-primary-label]');
  const readyBar = card.querySelector('[data-ready-bar]');
  const dlZip = card.querySelector('[data-dl-zip]');
  const dlPng = card.querySelector('[data-dl-png]');
  const dlSvg = card.querySelector('[data-dl-svg]');
  const resetBtn = card.querySelector('[data-reset]');

  const renderSwatches = (palette, target = colourCount) => {
    const list = palette?.length ? palette : DEMO_PALETTE;
    swLabel.textContent = `${list.length}/${target}`;
    swList.innerHTML = list
      .map((hex) => `<button type="button" class="acw-sw" style="--sw:${hex}" data-hex="${hex}" title="Copy ${hex}"><i style="background:${hex}"></i></button>`)
      .join('');
  };
  renderSwatches(DEMO_PALETTE, colourCount);

  swList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hex]');
    if (!btn) return;
    const hex = btn.dataset.hex;
    navigator.clipboard?.writeText(hex).catch(() => {});
    btn.classList.add('is-copied');
    const prev = stageHint.textContent;
    stageHint.textContent = `Copied ${hex}`;
    setTimeout(() => {
      btn.classList.remove('is-copied');
      if (stageHint.textContent === `Copied ${hex}`) stageHint.textContent = prev;
    }, 1100);
  });

  const setView = (mode) => {
    viewMode = mode;
    card.querySelectorAll('[data-view]').forEach((b) => {
      const on = b.dataset.view === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    viewport.classList.toggle('is-split', mode === 'split');
    viewport.classList.toggle('is-duo', mode === 'duo');
    viewport.classList.toggle('is-colour', mode === 'colour');
    viewport.classList.toggle('is-lines', mode === 'lines');
    compareEl.hidden = mode === 'duo';
    duoEl.hidden = mode !== 'duo';
    if (mode === 'colour') viewport.style.setProperty('--split', '100%');
    else if (mode === 'lines') viewport.style.setProperty('--split', '0%');
    else if (mode === 'split') viewport.style.setProperty('--split', `${splitPct}%`);
  };

  card.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => setView(b.dataset.view));
  });

  slider.addEventListener('input', () => {
    splitPct = Number(slider.value) || 50;
    if (viewMode !== 'split') setView('split');
    viewport.style.setProperty('--split', `${splitPct}%`);
  });

  // Colour count toggle (5 vs 4)
  card.querySelectorAll('[data-colours]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      colourCount = Number(btn.dataset.colours) === 4 ? 4 : 5;
      card.querySelectorAll('[data-colours]').forEach((b) => {
        const on = Number(b.dataset.colours) === colourCount;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      masterTag.textContent = `🎨 ${colourCount}-Colour Action`;
      duoMasterCap.textContent = `🎨 ${colourCount}-Colour`;
      const specCol = card.querySelector('[data-spec-col]');
      if (specCol) specCol.textContent = `${colourCount}-Col Poster`;
      ledeEl.innerHTML = `Turn any photo, character or 3D GLB/FBX into an explosive <strong>${colourCount}-colour action poster</strong> + clean <strong>print-ready colouring page ZIP</strong>.`;
      if (!card.classList.contains('is-ready')) {
        renderSwatches(DEMO_PALETTE.slice(0, Math.min(DEMO_PALETTE.length, colourCount)), colourCount);
      }
    });
  });

  const setStep = (name, state) => {
    const li = stepsEl.querySelector(`[data-st="${name}"]`);
    if (!li) return;
    li.className = state ? `is-${state}` : '';
  };
  const resetSteps = () => stepsEl.querySelectorAll('li').forEach((li) => { li.className = ''; });

  const setStatus = (title, sub = '', bad = false) => {
    statusEl.textContent = title;
    if (sub !== undefined) subEl.textContent = sub;
    dropEl.classList.toggle('is-bad', bad);
  };

  const setStageArt = (masterSrc, linesSrc) => {
    imgMaster.src = masterSrc;
    duoMaster.src = masterSrc;
    imgLines.src = linesSrc;
    duoLines.src = linesSrc;
  };

  async function runPipeline(uploadBlob) {
    const fd = new FormData();
    fd.append('image', uploadBlob, 'artwork.jpg');
    fd.append('engine', 'astra');
    fd.append('look', 'colour8');
    const lk = readLicenceKey();
    if (lk) fd.append('license_key', lk);

    setStep('analyse', 'run');
    scanTitle.textContent = 'Analysing your subject…';
    scanNote.textContent = 'Astra is studying likeness, silhouette & action potential';

    const res = await fetch('/api/ai/colouring-pipeline', { method: 'POST', body: fd });
    if (!res.ok || !res.body) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || `Pipeline could not start (${res.status})`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let result = null;
    let analysis = '';
    let prompt = '';
    const NEXT = { analyse: 'prompt', prompt: 'generate' };

    for (;;) {
      const { value, done } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let o;
        try { o = JSON.parse(line); } catch { continue; }
        if (o.error) {
          setStep(o.step || 'generate', 'bad');
          throw new Error(o.error);
        }
        if (o.step === 'fallback') {
          scanNote.textContent = o.text || 'Switching to backup generator…';
          continue;
        }
        setStep(o.step, 'done');
        if (NEXT[o.step]) setStep(NEXT[o.step], 'run');
        if (o.step === 'analyse') {
          analysis = String(o.text || '');
          setStatus('Writing action scene brief…', analysis.slice(0, 74) || 'Designing dynamic pose');
          scanTitle.textContent = `Writing ${colourCount}-colour action brief…`;
          scanNote.textContent = analysis.slice(0, 110) || 'Re-posing into a comic-cover action shot';
        }
        if (o.step === 'prompt') {
          prompt = String(o.text || '');
          setStatus(`Painting ${colourCount}-colour action scene…`, 'Generating crisp graphic-novel poster');
          scanTitle.textContent = `Painting ${colourCount}-colour action poster…`;
          scanNote.textContent = prompt.slice(0, 110) || 'Rendering sharp contours & clean colour regions';
        }
        if (o.step === 'generate' && o.image) {
          result = { image: o.image, analysis, prompt, engine: o.engine || o.provider || '' };
        }
      }
      if (done) break;
    }
    if (!result) throw new Error('Generation ended before an image was returned. Try again.');
    return result;
  }

  async function processFile(file) {
    if (!file || busy) return;
    const myRun = ++runSeq;
    busy = true;
    card.classList.add('is-busy');
    card.classList.remove('is-ready');
    readyBar.hidden = true;
    primaryBtn.hidden = false;
    primaryBtn.disabled = true;
    primaryLabel.textContent = 'Building 2-Page Pack…';
    resetSteps();

    try {
      let workFile = file;
      const origName = file.name || 'artwork.png';

      if (MODEL_EXT.test(origName)) {
        if (file.size > 60 * 1024 * 1024) throw new Error('3D model must be under 60 MB');
        setStatus('Rendering 3D model…', 'Capturing front-on studio render');
        scanEl.hidden = false;
        scanTitle.textContent = 'Rendering 3D model…';
        scanNote.textContent = 'Preparing clean camera angle for action scene';
        workFile = new File([await modelToImage(file)], 'model.png', { type: 'image/png' });
      }

      if (!/^image\/(png|jpeg|webp)$/.test(workFile.type)) {
        throw new Error('Drop a PNG, JPG, WebP image or GLB / FBX 3D model');
      }
      if (workFile.size > MAX_UPLOAD) {
        throw new Error('Image must be under 15 MB');
      }

      const bmp = await createImageBitmap(workFile);
      const sc = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
      const up = document.createElement('canvas');
      up.width = Math.max(1, Math.round(bmp.width * sc));
      up.height = Math.max(1, Math.round(bmp.height * sc));
      const g = up.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, up.width, up.height);
      g.drawImage(bmp, 0, 0, up.width, up.height);
      const uploadBlob = await new Promise((r) => up.toBlob(r, 'image/jpeg', 0.92));

      revokeAll();
      objectUrls.src = URL.createObjectURL(uploadBlob);
      thumbImg.src = objectUrls.src;
      thumbWrap.hidden = false;
      dropIcon.hidden = true;
      scanImg.src = objectUrls.src;
      scanEl.hidden = false;
      stageBadge.textContent = 'GENERATING';
      stageBadge.classList.add('is-live');

      setStatus('Sending to Robot Lair AI…', 'Astra vision analysis in progress');
      emitSitePulse({ type: 'ai', label: 'Action Colouring Widget run' });

      const data = await runPipeline(uploadBlob);
      if (myRun !== runSeq) return;

      const rawBlob = await (await fetch(data.image)).blob();
      setStep('trace', 'run');
      setStatus(`Locking exact ${colourCount}-colour palette…`, 'Verifying crisp flat regions');
      scanTitle.textContent = `Locking ${colourCount}-colour palette…`;
      scanNote.textContent = 'Quantising pixel-by-pixel for clean poster & trace edges';

      const { canvas, pngBlob: colourCopyBlob, palette, uniqueColorCount } = await lockTo8Colours(rawBlob, colourCount);
      if (myRun !== runSeq) return;
      renderSwatches(palette, colourCount);

      setStatus('Converting colouring page…', 'Running through ColouringStudio tool');
      scanTitle.textContent = 'Running ColouringStudio tool…';
      scanNote.textContent = 'Converting colour scene into crisp black-on-white colouring lines';

      const { pngBlob: colouringPngBlob, svg: colouringSvg } = await colouringToolConvert(canvas, {
        title: `AssetBench ${colourCount}-Colour Action Colouring Page`,
        style: 'scene',
        licenseKey: getLicenseKey(),
      });
      if (myRun !== runSeq) return;
      if (!colouringPngBlob) throw new Error('Could not render colouring page PNG');

      setStatus('Packaging 2-page ZIP…', 'Bundling colour poster + PNG & SVG lines');
      const zipBlob = await buildActionPackZip({
        colourBlob: colourCopyBlob,
        colouringPngBlob,
        colouringSvg,
        colourCount,
      });
      if (myRun !== runSeq) return;

      setStep('trace', 'done');

      objectUrls.master = URL.createObjectURL(colourCopyBlob);
      objectUrls.lines = URL.createObjectURL(colouringPngBlob);
      objectUrls.zip = URL.createObjectURL(zipBlob);
      objectUrls.svg = URL.createObjectURL(new Blob([colouringSvg], { type: 'image/svg+xml' }));

      const slug = titleFromFile(origName, 'action-pack').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      dlZip.href = objectUrls.zip;
      dlZip.download = `${slug}-${colourCount}col-colouring-pack.zip`;
      dlPng.href = objectUrls.lines;
      dlPng.download = `${slug}-colouring-page.png`;
      dlSvg.href = objectUrls.svg;
      dlSvg.download = `${slug}-colouring-page.svg`;

      setStageArt(objectUrls.master, objectUrls.lines);
      setView('duo');
      scanEl.hidden = true;
      stageBadge.textContent = '✓ YOUR PACK';
      stageHint.textContent = `${uniqueColorCount}/${colourCount} colours verified · ZIP ready`;
      setStatus('✓ 2-Page Action Pack Ready!', 'Colour poster + print-ready PNG & SVG inside ZIP');

      primaryBtn.hidden = true;
      readyBar.hidden = false;
      card.classList.add('is-ready');

      relayToShopAgent({
        name: `${titleFromFile(origName, 'Action Scene')} — ${colourCount}-Colour Page`,
        sourceName: origName,
        colourCount,
        colouringBlob: colouringPngBlob,
        masterBlob: colourCopyBlob,
        zipBlob,
        palette,
        uniqueColorCount,
        analysis: data.analysis,
        prompt: data.prompt,
      });
    } catch (err) {
      if (myRun !== runSeq) return;
      scanEl.hidden = true;
      stageBadge.textContent = 'TRY AGAIN';
      stageBadge.classList.remove('is-live');
      setStatus(String(err?.message || err || 'Could not generate pack').slice(0, 76), 'Drop another photo or click to retry', true);
    } finally {
      if (myRun === runSeq) {
        busy = false;
        card.classList.remove('is-busy');
        primaryBtn.disabled = false;
        primaryLabel.textContent = 'Make Free Colouring Pack';
      }
    }
  }

  // Events
  inputEl.addEventListener('change', () => {
    const f = inputEl.files?.[0];
    inputEl.value = '';
    if (f) processFile(f);
  });

  primaryBtn.addEventListener('click', () => {
    if (!busy) inputEl.click();
  });

  resetBtn.addEventListener('click', () => {
    if (busy) return;
    revokeAll();
    card.classList.remove('is-ready');
    readyBar.hidden = true;
    primaryBtn.hidden = false;
    thumbWrap.hidden = true;
    dropIcon.hidden = false;
    stageBadge.textContent = 'LIVE SAMPLE';
    stageBadge.classList.remove('is-live');
    stageHint.textContent = 'Drag handle to compare · or drop any image';
    setStageArt(DEMO_MASTER, DEMO_LINES);
    setView('split');
    renderSwatches(DEMO_PALETTE, colourCount);
    resetSteps();
    setStatus('Drop photo or 3D model here', 'PNG, JPG, WebP, GLB or FBX · 2-page ZIP output');
  });

  // Drag & drop across the entire 2-card widget
  let dragDepth = 0;
  card.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    card.classList.add('is-dragover');
  });
  card.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  card.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) card.classList.remove('is-dragover');
  });
  card.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    card.classList.remove('is-dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) processFile(f);
  });

  // Clean up object URLs if unmounted
  card.dispose = () => {
    runSeq++;
    revokeAll();
  };

  return card;
}
