import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import cssUrl from './viewer.css?url';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';
import { mountFileViewer } from '../../pages/vault/fileViewer.js';

/**
 * 3D Model Viewer — Simple Physics 3-column Studio Workbench wrapper around
 * the shared lazy file viewer (src/pages/vault/fileViewer.js). All viewer
 * overrides are strictly scoped under `.ab-wb.mv-page` so homepage/shop
 * instances remain completely untouched.
 */
const FORMATS = ['GLB', 'glTF', 'FBX', 'OBJ + MTL', 'STL', 'ZIP'];

export function mount(container) {
  const stylesheets = [studioWorkbenchCssUrl, cssUrl].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return link;
  });

  container.innerHTML = '';
  const page = document.createElement('div');
  page.className = 'mv-page ab-wb';
  page.id = 'mv-workbench';

  page.innerHTML = `
    ${wbHeader({
      title: '3D MODEL VIEWER',
      subtitle: 'ASSETBENCH.CO.UK · GLB · FBX · OBJ · STL · RIGS · ANIMATIONS · GRAVITY',
      actionId: 'mv-header-open',
      actionLabel: 'Open 3D File',
      statusId: 'mv-header-status',
      statusText: '100% Browser-Only · No Upload',
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Load 3D File', active: true, attrs: 'data-mv-step="load"' },
        { num: 2, label: 'Orbit & Shade', attrs: 'data-mv-step="shade"' },
        { num: 3, label: 'Rig & Bones', attrs: 'data-mv-step="rig"' },
        { num: 4, label: 'Animations', attrs: 'data-mv-step="anim"' },
        { num: 5, label: 'Gravity Drop', attrs: 'data-mv-step="gravity"' },
      ],
      '3D Model Viewer workflow'
    )}

    <div class="ab-wb__notice mv-notice" id="mv-notice" role="status" hidden></div>

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll mv-rail-left">
        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Active 3D Model</span>
            <span class="ab-wb__check-badge" id="mv-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
          </div>
          <div class="ab-wb__file-row">
            <div class="ab-wb__file-thumb" id="mv-file-thumb">${wbIcon(WB_ICONS.box)}</div>
            <div class="ab-wb__file-meta">
              <span class="ab-wb__file-name" id="mv-file-name">AssetBench Bot · demo</span>
              <span class="ab-wb__file-sub" id="mv-file-sub">Click Load 3D or drop a file</span>
            </div>
          </div>
          <div class="ab-wb__btn-row">
            <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="mv-open-btn">
              ${wbIcon(WB_ICONS.upload)} Open File
            </button>
            <button type="button" class="ab-wb__btn" id="mv-demo-btn">
              ${wbIcon(WB_ICONS.play)} Load Demo
            </button>
          </div>
        </div>

        <div class="ab-wb__card ab-wb__card--amber">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Display &amp; Physics</span>
          </div>
          <div class="ab-wb__grid-2" role="group" aria-label="Viewport toggles">
            <button type="button" class="ab-wb__chip" id="mv-chip-wire" data-mv-toggle="wire" disabled>
              <span>Wireframe</span>
              <span class="ab-wb__chip-sub">Topology</span>
            </button>
            <button type="button" class="ab-wb__chip is-active" id="mv-chip-grid" data-mv-toggle="grid" disabled>
              <span>Ground Grid</span>
              <span class="ab-wb__chip-sub">Floor plane</span>
            </button>
            <button type="button" class="ab-wb__chip" id="mv-chip-spin" data-mv-toggle="spin" disabled>
              <span>Auto-Spin</span>
              <span class="ab-wb__chip-sub">Turntable</span>
            </button>
            <button type="button" class="ab-wb__chip" id="mv-chip-bones" data-mv-toggle="bones" disabled>
              <span>Rig Bones</span>
              <span class="ab-wb__chip-sub">Skeleton</span>
            </button>
            <button type="button" class="ab-wb__chip" id="mv-chip-gravity" data-mv-toggle="gravity" disabled>
              <span>Gravity Drop</span>
              <span class="ab-wb__chip-sub">Rapier sim</span>
            </button>
            <button type="button" class="ab-wb__chip" id="mv-chip-reset" data-mv-zoom="reset" disabled>
              <span>Reset View</span>
              <span class="ab-wb__chip-sub">Re-frame</span>
            </button>
          </div>
        </div>

        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Supported Formats</span>
          </div>
          <ul class="mv-formats" aria-label="Supported 3D formats">
            ${FORMATS.map((fmt) => `<li class="mv-fmt-tag">${fmt}</li>`).join('')}
          </ul>
          <p class="ab-wb__note">Open GLB, glTF, FBX, OBJ (+ .mtl &amp; textures), STL, or a ZIP archive directly in your browser. Files never leave your device.</p>
        </div>
      </aside>

      <!-- ======================== CENTER 3D STAGE ======================== -->
      <main class="ab-wb__stage mv-stage">
        <div class="ab-wb__vbar" id="mv-vbar" hidden>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-play" data-mv-toggle="play" hidden>▶ Play</button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-wire" data-mv-toggle="wire">Wireframe</button>
          <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald is-active" id="mv-vbar-grid" data-mv-toggle="grid" aria-pressed="true">
            ${wbIcon(WB_ICONS.grid)} Grid
          </button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-spin" data-mv-toggle="spin">Spin</button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-bones" data-mv-toggle="bones" hidden>Bones</button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-gravity" data-mv-toggle="gravity">⤓ Gravity</button>
          <span class="ab-wb__vsep"></span>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-zoom-in" data-mv-zoom="in" title="Zoom in">+</button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-zoom-out" data-mv-zoom="out" title="Zoom out">−</button>
          <button type="button" class="ab-wb__vbtn" id="mv-vbar-zoom-reset" data-mv-zoom="reset" title="Reset view">
            ${wbIcon(WB_ICONS.reset)} Reset
          </button>
        </div>

        <div class="mv-viewer-slot" data-viewer></div>

        <div class="ab-wb__vfoot" id="mv-vfoot" hidden>
          <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
          <span class="ab-wb__vfoot-hint">Drag to orbit · Scroll to zoom · Hover or click Play to animate</span>
          <span class="ab-wb__val-badge" id="mv-vfoot-model">Ready</span>
        </div>
      </main>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
        <div class="ab-wb__card ab-wb__card--amber">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.search)} Model Telemetry</span>
            <span class="ab-wb__val-badge" id="mv-mode-badge">Standby</span>
          </div>
          <div class="ab-wb__grid-2">
            <div class="ab-wb__stat-box">
              <span class="ab-wb__stat-k">Triangles</span>
              <span class="ab-wb__stat-v" id="mv-stat-tris">—</span>
            </div>
            <div class="ab-wb__stat-box">
              <span class="ab-wb__stat-k">Meshes</span>
              <span class="ab-wb__stat-v ab-wb__stat-v--amber" id="mv-stat-meshes">—</span>
            </div>
          </div>
          <div class="ab-wb__kv-list">
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Materials</span>
              <span class="ab-wb__kv-v" id="mv-stat-mats">—</span>
            </div>
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Dimensions (W×H×D)</span>
              <span class="ab-wb__kv-v" id="mv-stat-size">—</span>
            </div>
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Rig / Skeleton</span>
              <span class="ab-wb__kv-v ab-wb__kv-v--emerald" id="mv-stat-rig">—</span>
            </div>
            <div class="ab-wb__kv">
              <span class="ab-wb__kv-k">Animations</span>
              <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="mv-stat-anims">—</span>
            </div>
          </div>
        </div>

        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.play)} Animation Clips</span>
            <span class="ab-wb__val-badge" id="mv-clip-badge">0 clips</span>
          </div>
          <p class="ab-wb__note" id="mv-anim-empty">Load the rigged demo bot or drop an animated GLB / FBX to preview clips.</p>
          <div class="mv-anim-controls" id="mv-anim-controls" hidden>
            <select id="mv-clip-select" aria-label="Select animation clip"></select>
            <button type="button" class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="mv-play-btn">
              ${wbIcon(WB_ICONS.play)} Play Animation
            </button>
          </div>
        </div>

        <div class="ab-wb__card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.sparkles)} Next Studio Tools</span>
          </div>
          <div class="mv-links">
            <a class="ab-wb__btn ab-wb__btn--block" href="/inspect-glb">Deep GLB Inspector →</a>
            <a class="ab-wb__btn ab-wb__btn--block" href="/reduce-polys">Polygon Reducer &amp; LODs →</a>
            <a class="ab-wb__btn ab-wb__btn--block" href="/thumbnail-maker">Render Studio Thumbnail →</a>
          </div>
        </div>
      </aside>
    </div>

    <!-- ======================== BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom">
      <div class="ab-wb__bottom-left">
        <span class="ab-wb__bottom-label">Quick Inspection</span>
        <span class="ab-wb__bottom-sub" id="mv-bottom-meta">Drop GLB · FBX · OBJ · STL · ZIP</span>
      </div>

      <div class="ab-wb__strip ab-wb__scroll">
        <button type="button" class="ab-wb__strip-card is-active" data-mv-strip="demo">
          <span class="ab-wb__strip-title">Demo Bot</span>
          <span class="ab-wb__strip-meta">Rigged · Samba Dance</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-mv-strip="wire">
          <span class="ab-wb__strip-title">Wireframe</span>
          <span class="ab-wb__strip-meta">Inspect mesh edges</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-mv-strip="bones">
          <span class="ab-wb__strip-title">Skeleton Rig</span>
          <span class="ab-wb__strip-meta">Toggle bone overlay</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-mv-strip="gravity">
          <span class="ab-wb__strip-title">Gravity Drop</span>
          <span class="ab-wb__strip-meta">Test Rapier floor drop</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-mv-strip="spin">
          <span class="ab-wb__strip-title">Auto-Spin</span>
          <span class="ab-wb__strip-meta">360° turntable</span>
        </button>
        <button type="button" class="ab-wb__strip-card" data-mv-strip="reset">
          <span class="ab-wb__strip-title">Reset Camera</span>
          <span class="ab-wb__strip-meta">Re-center model</span>
        </button>
      </div>

      <div class="ab-wb__bottom-right">
        <div class="ab-wb__ready-stack">
          <button type="button" class="ab-wb__btn ab-wb__btn--amber" id="mv-bottom-open">
            ${wbIcon(WB_ICONS.upload)} Open 3D File
          </button>
          <span class="ab-wb__ready-tag" id="mv-bottom-ready">✓ Private browser viewer</span>
        </div>
      </div>
    </footer>
  `;

  container.appendChild(page);

  const viewerSlot = page.querySelector('[data-viewer]');
  const stopViewer = mountFileViewer(viewerSlot, {
    title: 'Drag & drop your own model, or click to choose',
    initialModel: {
      url: '/vault/models/opt/benchbot-viewer.glb?v=20261211',
      poster: '/vault/benchbot-mascot-sm.webp?v=20261211',
      name: 'AssetBench Bot · rigged',
      clip: 'Samba Dance',
    },
    spin: false,
    physics: true,
  });

  const vfv = viewerSlot.querySelector('.vfv');
  const byId = (id) => page.querySelector(`#${id}`);
  const el = {
    notice: byId('mv-notice'),
    fileCheck: byId('mv-file-check'),
    fileName: byId('mv-file-name'),
    fileSub: byId('mv-file-sub'),
    openBtn: byId('mv-open-btn'),
    demoBtn: byId('mv-demo-btn'),
    headerOpen: byId('mv-header-open'),
    bottomOpen: byId('mv-bottom-open'),
    bottomMeta: byId('mv-bottom-meta'),
    bottomReady: byId('mv-bottom-ready'),
    vbar: byId('mv-vbar'),
    vfoot: byId('mv-vfoot'),
    vfootModel: byId('mv-vfoot-model'),
    modeBadge: byId('mv-mode-badge'),
    statTris: byId('mv-stat-tris'),
    statMeshes: byId('mv-stat-meshes'),
    statMats: byId('mv-stat-mats'),
    statSize: byId('mv-stat-size'),
    statRig: byId('mv-stat-rig'),
    statAnims: byId('mv-stat-anims'),
    clipBadge: byId('mv-clip-badge'),
    animEmpty: byId('mv-anim-empty'),
    animControls: byId('mv-anim-controls'),
    clipSelect: byId('mv-clip-select'),
    playBtn: byId('mv-play-btn'),
  };

  function setStep(step) {
    page.querySelectorAll('[data-mv-step]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mvStep === step);
    });
  }

  function triggerOpenFile() {
    vfv?.querySelector('[data-file]')?.click();
  }

  function triggerToggle(name) {
    const target = vfv?.querySelector(`[data-toggle="${name}"]`);
    if (target && !target.hidden && !target.disabled) target.click();
  }

  function triggerZoom(kind) {
    const target = vfv?.querySelector(`[data-zoom="${kind}"]`);
    if (target) target.click();
  }

  function triggerDemo() {
    const launch = vfv?.querySelector('[data-launch-initial]');
    if (vfv?.dataset.mode === 'ready') {
      triggerZoom('reset');
    } else if (launch && !launch.disabled) {
      launch.click();
    }
  }

  function syncFromViewer() {
    if (!vfv) return;
    const mode = vfv.dataset.mode || 'empty';
    const ready = mode === 'ready';
    const loading = mode === 'loading';

    el.vbar.hidden = !ready;
    el.vfoot.hidden = !ready;
    el.fileCheck.hidden = !ready;
    el.modeBadge.textContent = loading ? 'Loading…' : ready ? 'Live WebGL' : 'Standby';

    const vfvName = vfv.querySelector('[data-name]')?.textContent?.trim();
    if (ready && vfvName) {
      el.fileName.textContent = vfvName;
      el.fileSub.textContent = 'Loaded locally · Interactive WebGL';
      el.vfootModel.textContent = vfvName;
      el.bottomMeta.textContent = vfvName;
      el.bottomReady.textContent = '✓ Model loaded in browser';
    } else if (loading) {
      el.fileSub.textContent = 'Decoding 3D geometry & textures…';
    } else {
      el.fileName.textContent = 'AssetBench Bot · demo';
      el.fileSub.textContent = 'Click Load 3D or drop a file';
      el.bottomMeta.textContent = 'Drop GLB · FBX · OBJ · STL · ZIP';
      el.bottomReady.textContent = '✓ Private browser viewer';
    }

    el.demoBtn.textContent = ready ? 'Reset View' : loading ? 'Loading…' : 'Load Demo';
    el.demoBtn.disabled = loading;

    // Sync note / error banner
    const vfvNote = vfv.querySelector('[data-note]');
    if (vfvNote && !vfvNote.hidden && vfvNote.textContent.trim()) {
      el.notice.hidden = false;
      el.notice.textContent = vfvNote.textContent.trim();
      el.notice.classList.toggle('is-error', vfvNote.classList.contains('is-bad'));
    } else {
      el.notice.hidden = true;
    }

    // Sync toggles (play, wire, grid, spin, bones, gravity)
    const toggleNames = ['play', 'wire', 'grid', 'spin', 'bones', 'gravity'];
    const states = {};
    for (const name of toggleNames) {
      const src = vfv.querySelector(`[data-toggle="${name}"]`);
      const on = Boolean(src?.classList.contains('is-on'));
      const hidden = !src || src.hidden;
      states[name] = { on, hidden, text: src?.textContent || '' };

      const vbtn = byId(`mv-vbar-${name}`);
      if (vbtn) {
        vbtn.hidden = hidden;
        vbtn.classList.toggle('is-active', on);
        vbtn.setAttribute('aria-pressed', String(on));
        if (name === 'play') vbtn.textContent = on ? '⏸ Pause' : '▶ Play';
        if (name === 'gravity') vbtn.textContent = src?.textContent || '⤓ Gravity';
      }
      const chip = byId(`mv-chip-${name}`);
      if (chip) {
        chip.disabled = !ready || hidden;
        chip.classList.toggle('is-active', ready && on);
        chip.setAttribute('aria-pressed', String(ready && on));
      }
      const strip = page.querySelector(`[data-mv-strip="${name}"]`);
      if (strip) strip.classList.toggle('is-active', ready && on);
    }

    const resetChip = byId('mv-chip-reset');
    if (resetChip) resetChip.disabled = !ready;
    const demoStrip = page.querySelector('[data-mv-strip="demo"]');
    if (demoStrip) demoStrip.classList.toggle('is-active', !ready);

    // Sync telemetry stats from [data-stats]
    const statMap = new Map();
    vfv.querySelectorAll('[data-stats] div').forEach((row) => {
      const k = row.querySelector('dt')?.textContent?.trim().toLowerCase();
      const v = row.querySelector('dd')?.textContent?.trim();
      if (k && v) statMap.set(k, v);
    });
    el.statTris.textContent = statMap.get('triangles') || '—';
    el.statMeshes.textContent = statMap.get('meshes') || '—';
    el.statMats.textContent = statMap.get('materials') || '—';
    el.statSize.textContent = statMap.get('size') || '—';
    el.statRig.textContent = statMap.get('rig') || '—';
    el.statAnims.textContent = statMap.get('animations') || '—';

    // Sync animation clips selector
    const vfvClips = vfv.querySelector('[data-clips]');
    const clipOptions = vfvClips ? [...vfvClips.options] : [];
    const hasClips = ready && !vfvClips?.hidden && clipOptions.length > 0;
    el.animEmpty.hidden = hasClips;
    el.animControls.hidden = !hasClips;
    el.clipBadge.textContent = `${hasClips ? clipOptions.length : 0} clip${clipOptions.length === 1 ? '' : 's'}`;

    if (hasClips) {
      const sig = clipOptions.map((o) => `${o.value}:${o.textContent}`).join('|');
      if (el.clipSelect.dataset.sig !== sig) {
        el.clipSelect.dataset.sig = sig;
        el.clipSelect.innerHTML = clipOptions
          .map((o) => `<option value="${o.value}">${o.textContent}</option>`)
          .join('');
      }
      if (el.clipSelect.value !== vfvClips.value) el.clipSelect.value = vfvClips.value;
      el.playBtn.textContent = states.play.on ? '⏸ Pause Animation' : '▶ Play Animation';
    }

    // Pipeline active step highlight
    if (!ready) setStep('load');
    else if (states.gravity.on) setStep('gravity');
    else if (states.play.on) setStep('anim');
    else if (states.bones.on) setStep('rig');
    else setStep('shade');
  }

  // Wire Workbench buttons -> underlying viewer controls
  el.headerOpen?.addEventListener('click', triggerOpenFile);
  el.openBtn?.addEventListener('click', triggerOpenFile);
  el.bottomOpen?.addEventListener('click', triggerOpenFile);
  el.demoBtn?.addEventListener('click', triggerDemo);
  el.playBtn?.addEventListener('click', () => triggerToggle('play'));

  el.clipSelect?.addEventListener('change', () => {
    const vfvClips = vfv?.querySelector('[data-clips]');
    if (!vfvClips) return;
    vfvClips.value = el.clipSelect.value;
    vfvClips.onchange?.();
    syncFromViewer();
  });

  page.querySelectorAll('[data-mv-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => triggerToggle(btn.dataset.mvToggle));
  });
  page.querySelectorAll('[data-mv-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => triggerZoom(btn.dataset.mvZoom));
  });
  page.querySelectorAll('[data-mv-strip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.mvStrip;
      if (action === 'demo') triggerDemo();
      else if (action === 'reset') triggerZoom('reset');
      else triggerToggle(action);
    });
  });
  page.querySelectorAll('[data-mv-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.mvStep;
      if (s === 'load') triggerOpenFile();
      else if (s === 'shade') triggerToggle('wire');
      else if (s === 'rig') triggerToggle('bones');
      else if (s === 'anim') triggerToggle('play');
      else if (s === 'gravity') triggerToggle('gravity');
    });
  });

  // Allow drag-and-drop anywhere on the workbench to forward cleanly to fileViewer
  page.addEventListener('dragover', (e) => {
    if (!viewerSlot.contains(e.target)) e.preventDefault();
  });
  page.addEventListener('drop', (e) => {
    if (viewerSlot.contains(e.target)) return;
    e.preventDefault();
    const files = e.dataTransfer?.files;
    const input = vfv?.querySelector('[data-file]');
    if (files?.length && input && typeof DataTransfer !== 'undefined') {
      const dt = new DataTransfer();
      [...files].forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  let observer = null;
  if (vfv && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => syncFromViewer());
    observer.observe(vfv, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'aria-pressed', 'data-mode', 'disabled'],
    });
  }
  syncFromViewer();

  return () => {
    observer?.disconnect();
    stopViewer?.();
    stylesheets.forEach((l) => l.remove());
  };
}
