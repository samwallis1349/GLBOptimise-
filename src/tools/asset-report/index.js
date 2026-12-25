import stylesUrl from './asset-report.css?url';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import { AssetReportPage } from './AssetReportPage.js';
import { ASSET_REPORT_CONFIG } from './config.js';
import { collectAssets, analyseAsset } from '../../shared/glb/analyseGLB.js';
import { navigate } from '../../app/router.js';
import { downloadBlob } from '../../shared/utils/download.js';
import { filesFromDrop } from './processing/gatherFiles.js';
import { filterItems, sortItems, summarise } from './processing/library.js';
import { toCsv, toJson, toMarkdown } from './processing/exporters.js';
import { renderDetail, renderPrint, renderSummary, renderTable } from './ui/render.js';
import { escapeHtml, formatBytes, formatNumber } from './ui/format.js';

/**
 * Asset Report — batch audit of a GLB/glTF library. Assets are analysed one
 * at a time (yielding to the UI between files) with the shared analysis
 * engine; a single offscreen Viewer renders thumbnails.
 */

let el = {};
let state = null;

function freshState() {
  return {
    items: [],
    nextId: 1,
    target: ASSET_REPORT_CONFIG.defaultTarget,
    sort: { key: 'score', dir: 'asc' },
    filters: { query: '', grades: new Set(), budget: false, errors: false, failed: false },
    selectedId: null,
    run: null,
    thumbsTouched: false,
    viewer: null,
    viewerHost: null,
  };
}

export function mount(container) {
  const stylesheets = [stylesUrl, studioWorkbenchCssUrl].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return link;
  });

  state = freshState();
  container.innerHTML = '';
  container.appendChild(AssetReportPage());
  cacheElements();
  wireEvents();
  wireWorkbenchChrome();
  syncWorkbenchChrome(null);

  return () => {
    if (state.run) state.run.cancelled = true;
    state.viewer?.dispose();
    state.viewerHost?.remove();
    finishPrint();
    window.removeEventListener('afterprint', finishPrint);
    stylesheets.forEach((l) => l.remove());
    state = null;
  };
}

function cacheElements() {
  const id = (name) => document.getElementById(`ar-${name}`);
  el = {
    page: document.querySelector('.ar-page'),
    drop: id('drop'), pickFiles: id('pick-files'), pickFolder: id('pick-folder'), file: id('file'), folder: id('folder'),
    target: id('target'), thumbs: id('thumbs'), thumbsNote: id('thumbs-note'), clear: id('clear'),
    progress: id('progress'), progressText: id('progress-text'), progressFill: id('progress-fill'), cancel: id('cancel'),
    notice: id('notice'), results: id('results'), summary: id('summary'), summarySub: id('summary-sub'),
    tableSub: id('table-sub'), search: id('search'), table: id('table'), detail: id('detail'), print: id('print'),
    exportCsv: id('export-csv'), exportJson: id('export-json'), copy: id('copy'), printBtn: id('print-btn'),
  };
}

// ---------------------------------------------------------------- input

async function addFiles(fileList) {
  if (state.run) {
    showNotice('A batch is still being analysed — wait for it to finish or cancel it first.');
    return;
  }
  const files = [...fileList];
  if (!files.length) return;
  hideNotice();

  let assets;
  try {
    assets = await collectAssets(files);
  } catch (err) {
    showNotice(`Couldn’t read the dropped files: ${err.message}`);
    return;
  }
  if (!state) return;
  if (!assets.length) {
    showNotice('No .glb or .gltf files found in that selection.');
    return;
  }

  const known = new Set(state.items.map((i) => `${i.name}|${i.size}`));
  const fresh = assets.filter((a) => !known.has(`${a.name}|${a.main.size}`));
  const skipped = assets.length - fresh.length;
  const room = ASSET_REPORT_CONFIG.maxAssets - state.items.length;
  const batch = fresh.slice(0, Math.max(0, room));
  const notes = [];
  if (skipped) notes.push(`${skipped} already in the library were skipped`);
  if (fresh.length > batch.length) notes.push(`only the first ${batch.length} were added (limit ${ASSET_REPORT_CONFIG.maxAssets} assets)`);
  if (!batch.length) {
    showNotice(notes.length ? `Nothing new to add — ${notes.join('; ')}.` : 'Nothing new to add.');
    return;
  }

  if (!state.thumbsTouched) {
    el.thumbs.checked = batch.length <= ASSET_REPORT_CONFIG.autoThumbnailLimit;
    el.thumbsNote.textContent = el.thumbs.checked
      ? `On for batches up to ${ASSET_REPORT_CONFIG.autoThumbnailLimit} assets`
      : `Off for this batch of ${batch.length} to keep it fast — tick to include`;
  }
  if (notes.length) showNotice(`Adding ${batch.length} asset${batch.length === 1 ? '' : 's'} — ${notes.join('; ')}.`);
  await runBatch(batch);
}

async function runBatch(assets) {
  const run = { cancelled: false };
  state.run = run;
  el.progress.hidden = false;
  el.clear.disabled = true;
  setInputsBusy(true);
  const withThumbs = el.thumbs.checked;

  for (let i = 0; i < assets.length; i++) {
    if (run.cancelled || !state) break;
    const asset = assets[i];
    el.progressText.textContent = `Analysing ${i + 1} / ${assets.length} — ${asset.name}`;
    el.progressFill.style.width = `${(i / assets.length) * 100}%`;
    await yieldToUi();

    const item = { id: state.nextId++, name: asset.name, size: asset.main.size, status: 'ok', thumb: null };
    try {
      const analysis = await analyseAsset(asset);
      delete analysis.rawJson; // large and not needed for reporting
      item.analysis = analysis;
    } catch (err) {
      console.warn('[AssetReport] could not analyse', asset.name, err);
      item.status = 'error';
      item.error = err?.message || 'Unknown error';
    }
    if (!state || run.cancelled) break;
    if (item.status === 'ok' && withThumbs) item.thumb = await makeThumbnail(asset);
    if (!state) break;
    state.items.push(item);
    renderAll();
  }

  if (!state) return;
  const done = !run.cancelled;
  state.run = null;
  el.progressFill.style.width = '100%';
  el.progress.hidden = true;
  el.clear.disabled = !state.items.length;
  setInputsBusy(false);
  if (!done) showNotice('Batch cancelled — assets analysed so far are kept.');
  renderAll();
}

async function makeThumbnail(asset) {
  try {
    const [{ Viewer }, { loadModel }] = await Promise.all([
      import('../../shared/viewer/Viewer.js'),
      import('../../shared/viewer/loadModel.js'),
    ]);
    if (!state) return null;
    if (!state.viewer) {
      const host = document.createElement('div');
      host.className = 'ar-thumb-host';
      host.style.cssText = `position:fixed;left:-10000px;top:0;width:${ASSET_REPORT_CONFIG.thumbnail.width}px;height:${ASSET_REPORT_CONFIG.thumbnail.height}px;pointer-events:none;`;
      host.setAttribute('aria-hidden', 'true');
      document.body.appendChild(host);
      state.viewerHost = host;
      state.viewer = new Viewer(host, { grid: false });
    }
    const { scene, meshObjects } = await loadModel(asset);
    if (!state?.viewer) return null;
    state.viewer.setModel(scene, [], meshObjects);
    const { width, height } = ASSET_REPORT_CONFIG.thumbnail;
    const url = state.viewer.capture(width, height);
    state.viewer.clear();
    return url;
  } catch (err) {
    console.warn('[AssetReport] thumbnail failed', asset.name, err);
    return null;
  }
}

function yieldToUi() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function setInputsBusy(busy) {
  el.pickFiles.disabled = busy;
  el.pickFolder.disabled = busy;
  el.drop.classList.toggle('is-busy', busy);
}

// --------------------------------------------------------------- render

function visibleItems() {
  return sortItems(filterItems(state.items, state.filters, state.target), state.sort, state.target);
}

function renderAll() {
  if (!state) return;
  const has = state.items.length > 0;
  el.results.hidden = !has;
  el.clear.disabled = !has || Boolean(state.run);
  if (!has) {
    el.detail.hidden = true;
    syncWorkbenchChrome(null);
    return;
  }
  const summary = summarise(state.items, state.target);
  el.summary.innerHTML = renderSummary(summary, state.target);
  el.summarySub.textContent = `${summary.okCount} analysed${summary.failed ? ` · ${summary.failed} unreadable` : ''}`;
  const visible = visibleItems();
  el.table.innerHTML = renderTable(visible, state.sort, state.target, state.selectedId);
  el.tableSub.textContent = visible.length === state.items.length ? 'Click a row for the full report' : `Showing ${visible.length} of ${state.items.length} · click a row for the full report`;
  renderDetailPanel();
  syncWorkbenchChrome(summary);
}

function renderDetailPanel() {
  const item = state.items.find((i) => i.id === state.selectedId);
  const emptyNote = document.getElementById('ar-detail-empty');
  if (!item) {
    el.detail.hidden = true;
    el.detail.innerHTML = '';
    if (emptyNote) emptyNote.hidden = false;
    return;
  }
  let list = visibleItems();
  if (!list.includes(item)) list = sortItems(state.items, state.sort, state.target);
  el.detail.innerHTML = renderDetail(item, { index: list.indexOf(item), count: list.length });
  el.detail.hidden = false;
  if (emptyNote) emptyNote.hidden = true;
}

function select(id, scroll = true) {
  state.selectedId = id;
  el.table.querySelectorAll('.ar-row').forEach((row) => row.classList.toggle('is-selected', Number(row.dataset.id) === id));
  renderDetailPanel();
  setActiveStep('detail');
  if (scroll) el.detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function step(delta) {
  let list = visibleItems();
  const current = state.items.find((i) => i.id === state.selectedId);
  if (!list.includes(current)) list = sortItems(state.items, state.sort, state.target);
  const next = list[list.indexOf(current) + delta];
  if (next) select(next.id, false);
}

// -------------------------------------------------------------- exports

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

function exportCsv() {
  if (!state.items.length) return;
  const items = sortItems(state.items, { key: 'name', dir: 'asc' }, state.target);
  downloadBlob(new Blob([toCsv(items)], { type: 'text/csv;charset=utf-8' }), `asset-report-${stamp()}.csv`);
}

function exportJson() {
  if (!state.items.length) return;
  const items = sortItems(state.items, { key: 'name', dir: 'asc' }, state.target);
  downloadBlob(new Blob([toJson(items, state.target)], { type: 'application/json' }), `asset-report-${stamp()}.json`);
}

async function copySummary() {
  if (!state.items.length) return;
  const text = toMarkdown(sortItems(state.items, { key: 'name', dir: 'asc' }, state.target), state.target);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  showNotice('Summary copied to the clipboard as Markdown.');
}

function printReport() {
  if (!state.items.length) return;
  const items = sortItems(state.items, { key: 'name', dir: 'asc' }, state.target);
  el.print.innerHTML = renderPrint(items, summarise(state.items, state.target), state.target);
  document.body.classList.add('ar-printing');
  window.addEventListener('afterprint', finishPrint, { once: true });
  window.print();
}

function finishPrint() {
  document.body.classList.remove('ar-printing');
  if (el.print) el.print.innerHTML = '';
}

// --------------------------------------------------------------- events

function wireEvents() {
  el.pickFiles.addEventListener('click', (e) => {
    e.stopPropagation();
    el.file.click();
  });
  el.pickFolder.addEventListener('click', (e) => {
    e.stopPropagation();
    el.folder.click();
  });
  el.drop.addEventListener('click', () => {
    if (!state.run) el.file.click();
  });
  el.drop.addEventListener('keydown', (e) => {
    if (e.target === el.drop && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      el.file.click();
    }
  });
  for (const input of [el.file, el.folder]) {
    input.addEventListener('change', () => {
      const files = [...input.files];
      input.value = '';
      addFiles(files);
    });
  }
  el.drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.drop.classList.add('is-dragging');
  });
  el.drop.addEventListener('dragleave', (e) => {
    if (!el.drop.contains(e.relatedTarget)) el.drop.classList.remove('is-dragging');
  });
  el.drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    el.drop.classList.remove('is-dragging');
    addFiles(await filesFromDrop(e.dataTransfer));
  });

  el.target.addEventListener('change', () => {
    state.target = el.target.value;
    renderAll();
  });
  el.thumbs.addEventListener('change', () => {
    state.thumbsTouched = true;
    el.thumbsNote.textContent = el.thumbs.checked ? 'Rendered for each new asset' : 'Skipped for new assets';
  });
  el.clear.addEventListener('click', () => {
    state.items = [];
    state.selectedId = null;
    hideNotice();
    renderAll();
  });
  el.cancel.addEventListener('click', () => {
    if (state.run) state.run.cancelled = true;
    el.progressText.textContent = 'Cancelling after the current file…';
  });

  el.search.addEventListener('input', () => {
    state.filters.query = el.search.value;
    renderAll();
  });
  el.page.querySelectorAll('.ar-chip').forEach((chip) => chip.addEventListener('click', () => {
    const on = chip.getAttribute('aria-pressed') !== 'true';
    chip.setAttribute('aria-pressed', String(on));
    if (chip.dataset.grade) {
      if (on) state.filters.grades.add(chip.dataset.grade);
      else state.filters.grades.delete(chip.dataset.grade);
    } else {
      state.filters[chip.dataset.filter] = on;
    }
    renderAll();
  }));

  el.table.addEventListener('click', (e) => {
    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      const key = sortBtn.dataset.sort;
      state.sort = state.sort.key === key ? { key, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'score' ? 'asc' : 'desc' };
      renderAll();
      return;
    }
    const row = e.target.closest('.ar-row');
    if (row) select(Number(row.dataset.id));
  });
  el.table.addEventListener('keydown', (e) => {
    const row = e.target.closest('.ar-row');
    if (row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      select(Number(row.dataset.id));
    }
  });

  // Delegated: fix-tool links and "select asset" links in summary + detail.
  el.page.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      navigate(nav.dataset.nav);
      return;
    }
    const pick = e.target.closest('[data-select]');
    if (pick) select(Number(pick.dataset.select));
  });
  el.detail.addEventListener('click', (e) => {
    const stepBtn = e.target.closest('[data-step]');
    if (stepBtn) step(Number(stepBtn.dataset.step));
    if (e.target.closest('[data-close]')) {
      state.selectedId = null;
      renderAll();
    }
  });

  el.exportCsv.addEventListener('click', exportCsv);
  el.exportJson.addEventListener('click', exportJson);
  el.copy.addEventListener('click', copySummary);
  el.printBtn.addEventListener('click', printReport);
}

function showNotice(message) {
  el.notice.innerHTML = escapeHtml(message);
  el.notice.hidden = false;
}

function hideNotice() {
  el.notice.hidden = true;
}

function setActiveStep(stepId) {
  document.querySelectorAll('[data-ar-step]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.arStep === stepId);
  });
}

function setStageView(view) {
  const sumSec = document.getElementById('ar-summary-section');
  const tblSec = document.getElementById('ar-table-section');
  if (sumSec) sumSec.hidden = view === 'table';
  if (tblSec) tblSec.hidden = view === 'summary';
  document.querySelectorAll('[data-ar-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.arView === view);
  });
}

function syncWorkbenchChrome(summary) {
  const has = state.items.length > 0;

  const emptyStage = document.getElementById('ar-stage-empty');
  if (emptyStage) emptyStage.hidden = has;

  const fileCheck = document.getElementById('ar-file-check');
  if (fileCheck) fileCheck.hidden = !has;

  const headerExport = document.getElementById('ar-header-export');
  if (headerExport) headerExport.disabled = !has;

  const bottomExport = document.getElementById('ar-bottom-export');
  if (bottomExport) bottomExport.disabled = !has;

  [el.exportCsv, el.exportJson, el.copy, el.printBtn].forEach((btn) => {
    if (btn) btn.disabled = !has;
  });

  const stageBadge = document.getElementById('ar-stage-badge');
  if (stageBadge) stageBadge.textContent = `${state.items.length} asset${state.items.length === 1 ? '' : 's'}`;

  const expCount = document.getElementById('ar-export-count');
  if (expCount) expCount.textContent = `${state.items.length} file${state.items.length === 1 ? '' : 's'}`;

  const telemetry = document.getElementById('ar-telemetry-summary');
  if (telemetry) {
    if (has && summary) {
      telemetry.innerHTML = `
        <div class="ab-wb__grid-2">
          <div class="ab-wb__stat-box">
            <span class="ab-wb__stat-k">Avg Health</span>
            <span class="ab-wb__stat-v">${summary.avgScore}/100</span>
          </div>
          <div class="ab-wb__stat-box">
            <span class="ab-wb__stat-k">Total Size</span>
            <span class="ab-wb__stat-v ab-wb__stat-v--amber">${formatBytes(summary.bytes)}</span>
          </div>
        </div>
        <div class="ab-wb__kv-list">
          <div class="ab-wb__kv"><span class="ab-wb__kv-k">Audited</span><span class="ab-wb__kv-v">${formatNumber(summary.okCount)} / ${formatNumber(summary.total)}</span></div>
          <div class="ab-wb__kv"><span class="ab-wb__kv-k">Within Budget</span><span class="ab-wb__kv-v ab-wb__kv-v--emerald">${summary.budgets.pass}</span></div>
          <div class="ab-wb__kv"><span class="ab-wb__kv-k">Over Budget</span><span class="ab-wb__kv-v ${summary.budgets.fail ? 'ar-kv-danger' : ''}">${summary.budgets.fail}</span></div>
          <div class="ab-wb__kv"><span class="ab-wb__kv-k">Est. GPU Mem</span><span class="ab-wb__kv-v ab-wb__kv-v--amber">${formatBytes(summary.gpuBytes)}</span></div>
        </div>`;
    } else {
      telemetry.innerHTML = '<p class="ab-wb__note">Upload a batch of GLB, glTF, FBX or OBJ assets to compute average health, platform budgets &amp; GPU footprint.</p>';
    }
  }

  const withErrors = state.items.filter((i) => i.status === 'ok' && i.analysis.health.counts.error > 0).length;
  const setText = (id, text) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  setText('ar-strip-all', `${state.items.length} total`);
  setText('ar-strip-budget', `${summary ? summary.budgets.fail : 0} assets`);
  setText('ar-strip-errors', `${withErrors} assets`);
  setText('ar-strip-grade-a', `${summary ? summary.grades.A : 0} assets`);
  setText('ar-strip-grade-f', `${summary ? summary.grades.F : 0} assets`);
  setText('ar-strip-failed', `${summary ? summary.failed : 0} assets`);

  setText('ar-bottom-meta', has && summary ? `${summary.total} assets · ${formatBytes(summary.bytes)}` : 'Drop assets to audit');
  setText('ar-bottom-ready', has ? '✓ Ready to export report' : 'Load assets to audit');

  // Sync active state on bottom quick filter cards
  const noFilters = !state.filters.budget && !state.filters.errors && !state.filters.failed && state.filters.grades.size === 0;
  document.querySelectorAll('[data-ar-bottom-filter]').forEach((btn) => {
    const f = btn.dataset.arBottomFilter;
    btn.classList.toggle('is-active', f === 'all' ? noFilters : Boolean(state.filters[f]));
  });
  document.querySelectorAll('[data-ar-bottom-grade]').forEach((btn) => {
    btn.classList.toggle('is-active', state.filters.grades.has(btn.dataset.arBottomGrade));
  });
}

function wireWorkbenchChrome() {
  document.getElementById('ar-header-export')?.addEventListener('click', printReport);
  document.getElementById('ar-bottom-export')?.addEventListener('click', printReport);
  document.getElementById('ar-stage-add')?.addEventListener('click', () => {
    if (!state.run) el.file.click();
  });

  // Center stage empty dropzone mirrors the left-rail dropzone
  const emptyStage = document.getElementById('ar-stage-empty');
  if (emptyStage) {
    emptyStage.addEventListener('click', (e) => {
      if (state.run) return;
      const act = e.target.closest('[data-ar-empty-action]')?.dataset.arEmptyAction;
      if (act === 'folder') el.folder.click();
      else el.file.click();
    });
    emptyStage.addEventListener('keydown', (e) => {
      if (!state.run && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        el.file.click();
      }
    });
    emptyStage.addEventListener('dragover', (e) => {
      e.preventDefault();
      emptyStage.classList.add('drag-active');
    });
    emptyStage.addEventListener('dragleave', (e) => {
      if (!emptyStage.contains(e.relatedTarget)) emptyStage.classList.remove('drag-active');
    });
    emptyStage.addEventListener('drop', async (e) => {
      e.preventDefault();
      emptyStage.classList.remove('drag-active');
      addFiles(await filesFromDrop(e.dataTransfer));
    });
  }

  document.querySelectorAll('[data-ar-view]').forEach((btn) => {
    btn.addEventListener('click', () => setStageView(btn.dataset.arView));
  });

  document.querySelectorAll('[data-ar-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.dataset.arStep;
      setActiveStep(step);
      if (step === 'upload' && !state.run) el.file.click();
      else if (step === 'target') el.target?.focus();
      else if (step === 'summary') {
        setStageView('summary');
        document.getElementById('ar-summary-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (step === 'table') {
        setStageView('table');
        document.getElementById('ar-table-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (step === 'detail') {
        document.getElementById('ar-inspector-rail')?.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (step === 'export') {
        if (state.items.length) printReport();
        else showNotice('Upload at least one asset before exporting a report.');
      }
    });
  });

  const syncChipPressed = () => {
    el.page.querySelectorAll('.ar-chip').forEach((chip) => {
      if (chip.dataset.grade) chip.setAttribute('aria-pressed', String(state.filters.grades.has(chip.dataset.grade)));
      else if (chip.dataset.filter) chip.setAttribute('aria-pressed', String(Boolean(state.filters[chip.dataset.filter])));
    });
  };

  document.querySelectorAll('[data-ar-bottom-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = btn.dataset.arBottomFilter;
      if (f === 'all') {
        state.filters.grades.clear();
        state.filters.budget = false;
        state.filters.errors = false;
        state.filters.failed = false;
      } else {
        state.filters[f] = !state.filters[f];
      }
      syncChipPressed();
      renderAll();
    });
  });

  document.querySelectorAll('[data-ar-bottom-grade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.arBottomGrade;
      if (state.filters.grades.has(g)) state.filters.grades.delete(g);
      else state.filters.grades.add(g);
      syncChipPressed();
      renderAll();
    });
  });
}
