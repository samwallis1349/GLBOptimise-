import JSZip from 'jszip';
import { allowBatch } from '../../services/DownloadGate.js';
import stylesUrl from './texture-resizer.css?url';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import { TextureResizerPage } from './TextureResizerPage.js';
import { FORMAT_OPTIONS, TEXTURE_RESIZER_CONFIG } from './config.js';
import { fetchSample2DImageFile } from '../../shared/config/sampleImage.js';

let items = [];
let nextId = 1;
let activeSize = 2048;
let selectedItemId = null;
let styleLinks = [];
let el = {};
let mountToken = 0;

export function mount(container) {
  resetState();
  const token = ++mountToken;
  styleLinks = [stylesUrl, studioWorkbenchCssUrl].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return link;
  });
  container.innerHTML = '';
  container.appendChild(TextureResizerPage());
  cacheElements();
  wireEvents();
  updateUi();
  fetchSample2DImageFile()
    .then((file) => {
      if (token === mountToken && file && !items.length) addFiles([file]);
    })
    .catch(() => {});
  return () => {
    mountToken++;
    revokeAll();
    styleLinks.forEach((link) => link.remove());
    styleLinks = [];
  };
}

function resetState() {
  revokeAll();
  items = [];
  nextId = 1;
  activeSize = 2048;
  selectedItemId = null;
}

function cacheElements() {
  const id = (name) => document.getElementById(name);
  el = {
    file: id('tr-file'),
    drop: id('tr-drop'),
    choose: id('tr-choose'),
    workspace: id('tr-workspace'),
    add: id('tr-add'),
    clear: id('tr-clear'),
    queue: id('tr-queue'),
    queueMeta: id('tr-queue-meta'),
    fit: id('tr-fit'),
    noUpscale: id('tr-no-upscale'),
    pot: id('tr-pot'),
    format: id('tr-format'),
    quality: id('tr-quality'),
    qualityValue: id('tr-quality-value'),
    qualityField: id('tr-quality-field'),
    suffix: id('tr-suffix'),
    customSize: id('tr-custom-size'),
    process: id('tr-process'),
    processCount: id('tr-process-count'),
    resultsPanel: id('tr-results-panel'),
    results: id('tr-results'),
    savings: id('tr-savings'),
    downloadAll: id('tr-download-all'),
    notice: id('tr-notice'),
    noticeText: id('tr-notice-text'),
    noticeClose: id('tr-notice-close'),
    fileName: id('tr-file-name'),
    fileCheck: id('tr-file-check'),
    fileThumb: id('tr-file-thumb'),
    headerExport: id('tr-header-export'),
    bottomExport: id('tr-bottom-export'),
    bottomReady: id('tr-bottom-ready'),
    bottomMeta: id('tr-bottom-meta'),
    hudTarget: id('tr-hud-target'),
    hudStats: id('tr-hud-stats'),
    kvEdge: id('tr-kv-edge'),
    kvFormat: id('tr-kv-format'),
    kvPot: id('tr-kv-pot'),
    vbarAdd: id('tr-vbar-add'),
    vbarRun: id('tr-vbar-run'),
    previewCard: id('tr-preview-card'),
    previewImg: id('tr-preview-img'),
    previewName: id('tr-preview-name'),
    previewSrc: id('tr-preview-src'),
    previewDst: id('tr-preview-dst'),
    previewNote: id('tr-preview-note'),
  };
}

function wireEvents() {
  const openPicker = (event) => {
    event?.stopPropagation();
    el.file.click();
  };
  el.choose.addEventListener('click', openPicker);
  el.add.addEventListener('click', openPicker);
  el.vbarAdd?.addEventListener('click', openPicker);
  el.drop.addEventListener('click', openPicker);
  el.drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker(event);
    }
  });
  el.file.addEventListener('change', () => {
    addFiles([...el.file.files]);
    el.file.value = '';
  });
  for (const type of ['dragenter', 'dragover']) {
    el.drop.addEventListener(type, (event) => {
      event.preventDefault();
      el.drop.classList.add('is-dragging', 'drag-active');
    });
  }
  for (const type of ['dragleave', 'dragend']) {
    el.drop.addEventListener(type, () => el.drop.classList.remove('is-dragging', 'drag-active'));
  }
  el.drop.addEventListener('drop', (event) => {
    event.preventDefault();
    el.drop.classList.remove('is-dragging', 'drag-active');
    addFiles([...event.dataTransfer.files]);
  });
  for (const type of ['dragenter', 'dragover']) {
    el.workspace.addEventListener(type, (event) => {
      event.preventDefault();
    });
  }
  el.workspace.addEventListener('drop', (event) => {
    event.preventDefault();
    if (event.dataTransfer?.files?.length) addFiles([...event.dataTransfer.files]);
  });

  document.querySelectorAll('.tr-size').forEach((button) =>
    button.addEventListener('click', () => selectSizePreset(Number(button.dataset.size)))
  );
  document.querySelectorAll('[data-tr-bottom-size]').forEach((button) =>
    button.addEventListener('click', () => selectSizePreset(Number(button.dataset.trBottomSize)))
  );

  el.customSize.addEventListener('input', () => {
    const value = Math.round(Number(el.customSize.value));
    if (!Number.isFinite(value) || value < 16 || value > TEXTURE_RESIZER_CONFIG.maxDimension) return;
    activeSize = value;
    document.querySelectorAll('.tr-size').forEach((button) => button.classList.remove('is-active'));
    document.querySelectorAll('[data-tr-bottom-size]').forEach((button) => button.classList.remove('is-active'));
    el.suffix.value = `_${value}px`;
    invalidateResults();
    updateUi();
  });

  [el.fit, el.noUpscale, el.pot, el.format, el.quality, el.suffix].forEach((control) =>
    control.addEventListener('input', () => {
      el.qualityValue.value = `${el.quality.value}%`;
      el.qualityField.hidden = el.format.value === 'png';
      invalidateResults();
      updateUi();
    })
  );

  document.querySelectorAll('[data-tr-view]').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-tr-view]').forEach((b) => b.classList.toggle('is-active', b === btn));
      el.workspace.dataset.view = btn.dataset.trView;
    })
  );

  document.querySelectorAll('[data-tr-step]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const s = btn.dataset.trStep;
      if (s === 'load') el.file.click();
      else if (s === 'run' && items.length) processAll();
      else if (s === 'export' && items.some((i) => i.output)) downloadZip();
    })
  );

  el.clear.addEventListener('click', clearAll);
  el.process.addEventListener('click', processAll);
  el.vbarRun?.addEventListener('click', processAll);
  el.downloadAll.addEventListener('click', downloadZip);
  el.headerExport?.addEventListener('click', downloadZip);
  el.bottomExport?.addEventListener('click', downloadZip);
  el.noticeClose?.addEventListener('click', hideNotice);
}

function selectSizePreset(size) {
  activeSize = size;
  document.querySelectorAll('.tr-size').forEach((candidate) =>
    candidate.classList.toggle('is-active', Number(candidate.dataset.size) === size)
  );
  document.querySelectorAll('[data-tr-bottom-size]').forEach((candidate) =>
    candidate.classList.toggle('is-active', Number(candidate.dataset.trBottomSize) === size)
  );
  el.customSize.value = '';
  el.suffix.value = `_${activeSize >= 1024 ? `${activeSize / 1024}k` : activeSize}`;
  invalidateResults();
  updateUi();
}

function setStep(step) {
  document.querySelectorAll('#tr-workbench [data-tr-step]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.trStep === step);
  });
}

async function addFiles(files) {
  const remaining = TEXTURE_RESIZER_CONFIG.maxFiles - items.length;
  const selected = files.slice(0, Math.max(0, remaining));
  const rejected = [];
  for (const file of selected) {
    if (!TEXTURE_RESIZER_CONFIG.acceptedTypes.includes(file.type)) {
      rejected.push(`${file.name}: unsupported format`);
      continue;
    }
    if (file.size > TEXTURE_RESIZER_CONFIG.maxFileBytes) {
      rejected.push(`${file.name}: larger than 32 MB`);
      continue;
    }
    if (items.some((item) => item.file.name === file.name && item.file.size === file.size)) continue;
    try {
      const dimensions = await readDimensions(file);
      const item = {
        id: nextId++,
        file,
        ...dimensions,
        sourceUrl: URL.createObjectURL(file),
        status: 'queued',
        output: null,
      };
      items.push(item);
      if (selectedItemId === null) selectedItemId = item.id;
    } catch {
      rejected.push(`${file.name}: could not read image`);
    }
  }
  if (files.length > remaining) rejected.push(`Only the first ${TEXTURE_RESIZER_CONFIG.maxFiles} files were added`);
  if (rejected.length) showNotice(rejected.join(' · '));
  invalidateResults();
  renderQueue();
  updateUi();
}

function readDimensions(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      reject(new Error('Unreadable image'));
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });
}

function renderQueue() {
  if (selectedItemId !== null && !items.some((i) => i.id === selectedItemId)) {
    selectedItemId = items[0]?.id ?? null;
  }
  el.queue.innerHTML = items
    .map((item) => {
      const dst = outputDimensions(item.width, item.height);
      const selected = item.id === selectedItemId;
      return `
      <article class="tr-queue-item${selected ? ' is-selected' : ''}" data-select="${item.id}">
        <img src="${item.output?.url || item.sourceUrl}" alt="" loading="lazy">
        <div class="tr-file-copy">
          <strong title="${escapeAttr(item.file.name)}">${escapeHtml(item.file.name)}</strong>
          <span>${item.width}×${item.height} → ${dst.width}×${dst.height} · ${formatBytes(item.file.size)}</span>
        </div>
        <span class="tr-status tr-status--${item.status}">${statusLabel(item.status)}</span>
        <button class="tr-remove" type="button" data-remove="${item.id}" aria-label="Remove ${escapeAttr(item.file.name)}">×</button>
      </article>`;
    })
    .join('');

  el.queue.querySelectorAll('[data-select]').forEach((row) =>
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-remove]')) return;
      selectedItemId = Number(row.dataset.select);
      el.queue.querySelectorAll('[data-select]').forEach((r) =>
        r.classList.toggle('is-selected', Number(r.dataset.select) === selectedItemId)
      );
      renderPreview();
    })
  );

  el.queue.querySelectorAll('[data-remove]').forEach((button) =>
    button.addEventListener('click', () => removeItem(Number(button.dataset.remove)))
  );
  renderPreview();
}

function renderPreview() {
  if (!el.previewCard) return;
  const active = items.find((i) => i.id === selectedItemId) || items[0];
  if (!active) {
    el.previewCard.hidden = true;
    return;
  }
  el.previewCard.hidden = false;
  const dst = outputDimensions(active.width, active.height);
  const fmt = FORMAT_OPTIONS[el.format.value];
  el.previewImg.src = active.output?.url || active.sourceUrl;
  el.previewName.textContent = active.output?.name || active.file.name;
  el.previewSrc.textContent = `${active.width}×${active.height} · ${formatBytes(active.file.size)}`;
  el.previewDst.textContent = active.output
    ? `${active.output.width}×${active.output.height} · ${formatBytes(active.output.blob.size)}`
    : `${dst.width}×${dst.height} · ${fmt.label}`;
  el.previewNote.textContent = active.output
    ? `Resized (${sizeChange(active.file.size, active.output.blob.size)}) — ready to download`
    : 'Previewing target dimensions · click Resize to encode';
}

function removeItem(id) {
  const item = items.find((candidate) => candidate.id === id);
  revokeItem(item);
  items = items.filter((candidate) => candidate.id !== id);
  if (selectedItemId === id) selectedItemId = items[0]?.id ?? null;
  renderQueue();
  renderResults();
  updateUi();
}

function clearAll() {
  revokeAll();
  items = [];
  selectedItemId = null;
  renderQueue();
  renderResults();
  updateUi();
}

function invalidateResults() {
  for (const item of items) {
    if (item.output?.url) URL.revokeObjectURL(item.output.url);
    item.output = null;
    item.status = 'queued';
  }
  renderResults();
  renderQueue();
}

async function processAll() {
  if (!items.length) return;
  el.process.disabled = true;
  if (el.vbarRun) el.vbarRun.disabled = true;
  setStep('run');
  hideNotice();
  for (const item of items) {
    item.status = 'working';
    renderQueue();
    try {
      item.output = await resizeTexture(item);
      item.status = 'ready';
    } catch (error) {
      item.status = 'error';
      console.error('[TextureResizer]', error);
    }
    renderQueue();
  }
  el.process.disabled = false;
  if (el.vbarRun) el.vbarRun.disabled = false;
  renderResults();
  updateUi();
}

async function resizeTexture(item) {
  const image = await createImageBitmap(item.file);
  const { width, height } = outputDimensions(item.width, item.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: true });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  if (el.format.value === 'jpeg') {
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(image, 0, 0, width, height);
  image.close?.();
  const format = FORMAT_OPTIONS[el.format.value];
  const quality = Number(el.quality.value) / 100;
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('Encoding failed'))), format.mime, quality)
  );
  return { blob, url: URL.createObjectURL(blob), width, height, name: outputName(item.file.name, format.extension) };
}

function outputDimensions(width, height) {
  let targetWidth;
  let targetHeight;
  if (el.fit.value === 'square') {
    const edge = el.noUpscale.checked ? Math.min(activeSize, width, height) : activeSize;
    targetWidth = edge;
    targetHeight = edge;
  } else {
    const scale = Math.min(activeSize / width, activeSize / height, el.noUpscale.checked ? 1 : Infinity);
    targetWidth = Math.max(1, Math.round(width * scale));
    targetHeight = Math.max(1, Math.round(height * scale));
  }
  if (el.pot.checked) {
    targetWidth = powerOfTwoFloor(targetWidth);
    targetHeight = powerOfTwoFloor(targetHeight);
  }
  return { width: targetWidth, height: targetHeight };
}

function powerOfTwoFloor(value) {
  return Math.max(1, 2 ** Math.floor(Math.log2(value)));
}

function outputName(name, extension) {
  const base = name.replace(/\.[^.]+$/, '');
  const suffix = el.suffix.value.trim().replace(/[\\/:*?"<>|]/g, '-');
  return `${base}${suffix}.${extension}`;
}

function renderResults() {
  const ready = items.filter((item) => item.status === 'ready' && item.output);
  el.resultsPanel.hidden = !ready.length;
  el.results.innerHTML = ready
    .map(
      (item) => `
    <article class="tr-result">
      <img src="${item.output.url}" alt="Preview of ${escapeAttr(item.output.name)}">
      <div><strong>${escapeHtml(item.output.name)}</strong><span>${item.output.width} × ${item.output.height}</span></div>
      <div class="tr-result-size"><strong>${formatBytes(item.output.blob.size)}</strong><span>${sizeChange(
        item.file.size,
        item.output.blob.size
      )}</span></div>
      <button class="tr-download" type="button" data-download="${item.id}">Download</button>
    </article>`
    )
    .join('');
  el.results.querySelectorAll('[data-download]').forEach((button) =>
    button.addEventListener('click', () => downloadOne(Number(button.dataset.download)))
  );
  if (ready.length) {
    const before = ready.reduce((sum, item) => sum + item.file.size, 0);
    const after = ready.reduce((sum, item) => sum + item.output.blob.size, 0);
    el.savings.textContent =
      after < before ? `${Math.round((1 - after / before) * 100)}% smaller` : `${formatBytes(after)}`;
  }
}

function downloadOne(id) {
  const output = items.find((item) => item.id === id)?.output;
  if (output) triggerDownload(output.url, output.name);
}

async function downloadZip() {
  const ready = items.filter((item) => item.output);
  if (!ready.length || !await allowBatch(ready.length) || !el.downloadAll) return;
  el.downloadAll.disabled = true;
  el.downloadAll.textContent = 'Packaging…';
  if (el.headerExport) el.headerExport.disabled = true;
  if (el.bottomExport) el.bottomExport.disabled = true;
  try {
    const zip = new JSZip();
    ready.forEach((item) => zip.file(item.output.name, item.output.blob));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `assetbench_textures_${activeSize}px.zip`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally {
    el.downloadAll.disabled = false;
    el.downloadAll.textContent = 'Download ZIP';
    if (el.headerExport) el.headerExport.disabled = false;
    if (el.bottomExport) el.bottomExport.disabled = false;
  }
}

function triggerDownload(url, name) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
}

function updateUi() {
  const hasItems = items.length > 0;
  const ready = items.filter((item) => item.status === 'ready' && item.output);
  const hasReady = ready.length > 0;
  el.drop.hidden = hasItems;
  el.workspace.hidden = !hasItems;
  el.process.disabled = !hasItems;
  if (el.vbarRun) el.vbarRun.disabled = !hasItems;

  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  el.queueMeta.textContent = hasItems
    ? `${items.length} file${items.length === 1 ? '' : 's'} · ${formatBytes(total)}`
    : `PNG, JPEG, WebP · max ${TEXTURE_RESIZER_CONFIG.maxFiles}`;
  el.processCount.textContent = `${items.length} texture${items.length === 1 ? '' : 's'}`;

  if (el.fileName) {
    el.fileName.textContent = hasItems
      ? items.length === 1
        ? items[0].file.name
        : `${items.length} textures queued`
      : 'No textures loaded';
  }
  if (el.fileCheck) el.fileCheck.hidden = !hasItems;
  if (el.fileThumb) {
    el.fileThumb.innerHTML = hasItems
      ? `<img src="${items[0].sourceUrl}" alt="">`
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';
  }

  const fmt = FORMAT_OPTIONS[el.format.value];
  const qualSuffix = el.format.value === 'png' ? 'Lossless' : `Q${el.quality.value}`;
  const targetStr = `${activeSize}px · ${fmt.label.toUpperCase()} · ${qualSuffix}`;
  if (el.hudTarget) el.hudTarget.textContent = targetStr;
  if (el.hudStats) el.hudStats.textContent = hasItems ? `${items.length} file${items.length === 1 ? '' : 's'} · ${formatBytes(total)}` : '0 files';
  if (el.bottomMeta) el.bottomMeta.textContent = targetStr;
  if (el.kvEdge) el.kvEdge.textContent = `${activeSize} px (${el.fit.value === 'square' ? 'Square' : 'Contain'})`;
  if (el.kvFormat) el.kvFormat.textContent = el.format.value === 'png' ? 'PNG (Lossless)' : `${fmt.label} (${el.quality.value}%)`;
  if (el.kvPot) el.kvPot.textContent = el.pot.checked ? 'On (floor POT)' : 'Off';

  if (el.headerExport) el.headerExport.disabled = !hasReady;
  if (el.bottomExport) el.bottomExport.disabled = !hasReady;
  if (el.bottomReady) {
    el.bottomReady.textContent = hasReady
      ? `✓ ${ready.length} file${ready.length === 1 ? '' : 's'} ready!`
      : hasItems
        ? 'Click Resize to process'
        : 'Load textures to begin';
  }

  if (hasReady) setStep('export');
  else if (hasItems) setStep('size');
  else setStep('load');
}

function showNotice(message) {
  if (el.noticeText) el.noticeText.textContent = message;
  else el.notice.textContent = message;
  el.notice.hidden = false;
}
function hideNotice() {
  el.notice.hidden = true;
}
function statusLabel(status) {
  return { queued: 'Queued', working: 'Resizing…', ready: 'Ready', error: 'Failed' }[status];
}
function sizeChange(before, after) {
  if (after < before) return `${Math.round((1 - after / before) * 100)}% smaller`;
  if (after > before) return `${Math.round((after / before - 1) * 100)}% larger`;
  return 'same size';
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}
function revokeItem(item) {
  if (item?.sourceUrl) URL.revokeObjectURL(item.sourceUrl);
  if (item?.output?.url) URL.revokeObjectURL(item.output.url);
}
function revokeAll() {
  items.forEach(revokeItem);
}
function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, '&quot;');
}
