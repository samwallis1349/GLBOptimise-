/**
 * AssetBench VectorForge — Merch-Studio-Styled 2-Viewport Before & After Studio.
 *
 * Layout:
 * - Rounded midnight-obsidian studio frame (matching AssetBench Merch Studio)
 * - Top bar: Brand + 1-click Preset pill tabs + Undo / Redo / Reset
 * - Main workspace:
 *     [ Left Viewport: BEFORE · ORIGINAL ]  [ Middle Viewport: AFTER · VECTOR SVG ]  [ Right: CONFIGURE & EXPORT ]
 * - Bottom info strip: Live vector stats & format summary
 */

import { DEFAULT_SETTINGS, PRESETS, applyPreset } from './modules/presets.js';
import { createBuiltInSample, loadImageFile } from './modules/image-loader.js';
import { buildSvg, computeVectorStats } from './modules/svg-builder.js';
import { validateSvg } from './modules/svg-validator.js';
import { mergeLayersByIds, splitLayerById } from './modules/path-generator.js';
import { createComparisonViewer } from './modules/comparison-viewer.js';
import { createLayerManager } from './modules/layer-manager.js';
import {
  exportLayersZip,
  exportPdfFile,
  exportPngFile,
  exportSingleLayerSvg,
  exportSvgFile,
} from './modules/export-manager.js';
import { runVectorizePipeline } from './modules/processing-worker.js';

function cloneLayers(layers) {
  return layers.map((l) => ({ ...l, shapes: l.shapes.map((s) => ({ ...s })) }));
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const SHORT_PRESET_LABELS = {
  'clean-illustration': 'Illustration',
  'faithful-vector': 'Faithful',
  'flat-colour': 'Flat',
  'bold-cartoon': 'Cartoon',
  'logo-simplification': 'Logo',
  'screen-printing': 'Screen Print',
  'detailed-illustration': 'Detailed',
};

export function mountVectorForge(container) {
  const root = document.createElement('section');
  root.className = 'vf-app';
  root.innerHTML = `
    <input id="vf-file-input" type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" hidden />

    <div class="vf-shell">
      <!-- TOP STUDIO HEADER (Merch Studio Style) -->
      <header class="vf-topbar">
        <div class="vf-brand">
          <span class="vf-brand-mark" aria-hidden="true">◈</span>
          <div class="vf-brand-text">
            <p class="vf-title">VECTORFORGE</p>
            <span class="vf-subtitle">ASSETBENCH.CO.UK · IMAGE TO VECTOR</span>
          </div>
        </div>

        <!-- Quick Preset Pills (Merch Studio product-pill style) -->
        <nav class="vf-preset-pills" aria-label="Vector style presets">
          ${PRESETS.map(
            (p) =>
              `<button type="button" class="vf-preset-pill ${p.id === 'clean-illustration' ? 'is-active' : ''}" data-preset-pill="${p.id}" title="${p.description}">${SHORT_PRESET_LABELS[p.id] || p.name}</button>`,
          ).join('')}
        </nav>

        <div class="vf-top-actions">
          <button type="button" class="vf-btn vf-btn-ghost" data-top="undo" disabled title="Undo layer edit (Ctrl+Z)">↶</button>
          <button type="button" class="vf-btn vf-btn-ghost" data-top="redo" disabled title="Redo layer edit (Ctrl+Y)">↷</button>
          <button type="button" class="vf-btn vf-btn-ghost" data-top="reset" title="Reset controls">↺</button>
        </div>
      </header>

      <!-- PROGRESS BAR -->
      <div class="vf-progress-bar" hidden>
        <div class="vf-progress-fill"></div>
      </div>

      <!-- MAIN WORKSPACE: 2 SIDE-BY-SIDE VIEWPORTS + RIGHT CONFIGURE & EXPORT PANEL -->
      <div class="vf-workspace">
        <!-- LEFT + MIDDLE: BEFORE & AFTER 2-VIEWPORT STAGE -->
        <main class="vf-center" aria-label="Before and after vector viewports"></main>

        <!-- RIGHT PANEL: CONFIGURE, PALETTE, LAYERS & EXPORT (Merch Studio Style) -->
        <aside class="vf-sidebar vf-sidebar-right" aria-label="Configure and export">
          <div class="vf-config-card">
            <div class="vf-section-head">
              <h4>Configure &amp; Convert</h4>
              <span class="vf-status-mini">Ready</span>
            </div>

            <!-- Simple Core Controls -->
            <div class="vf-core-box">
              <div class="vf-control-row">
                <label for="vf-preset-select">Style Preset</label>
                <span class="vf-preset-mini">Clean Illustration</span>
              </div>
              <select class="vf-select" id="vf-preset-select" aria-label="Conversion preset">
                ${PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
              </select>

              <div class="vf-control-row" style="margin-top:6px;">
                <label for="vf-colorCount">Colours</label>
                <output class="vf-val" data-for="colorCount">8</output>
              </div>
              <input id="vf-colorCount" type="range" min="2" max="64" step="1" value="8" class="vf-range" data-setting="colorCount" />
            </div>

            <!-- Big Merch-Studio Gradient CTA -->
            <div class="vf-convert-bar">
              <button type="button" class="vf-btn vf-btn-cta vf-convert-btn" disabled>Convert to Vector</button>
              <button type="button" class="vf-btn vf-btn-danger vf-cancel-btn" hidden>Cancel</button>
            </div>

            <!-- Collapsible Advanced Controls -->
            <details class="vf-advanced">
              <summary class="vf-advanced-summary">Advanced Controls</summary>
              <div class="vf-advanced-body">
                <div class="vf-control-row">
                  <label for="vf-shadeMerging">Shade Merging</label>
                  <output class="vf-val" data-for="shadeMerging">28%</output>
                </div>
                <input id="vf-shadeMerging" type="range" min="0" max="100" step="1" value="28" class="vf-range" data-setting="shadeMerging" />

                <div class="vf-control-row">
                  <label for="vf-colorSensitivity">Colour Sensitivity</label>
                  <output class="vf-val" data-for="colorSensitivity">55%</output>
                </div>
                <input id="vf-colorSensitivity" type="range" min="0" max="100" step="1" value="55" class="vf-range" data-setting="colorSensitivity" />

                <div class="vf-check-grid">
                  <label class="vf-check"><input type="checkbox" data-setting="autoPalette" /><span>Auto Palette</span></label>
                  <label class="vf-check"><input type="checkbox" data-setting="preserveOutlines" checked /><span>Outlines</span></label>
                  <label class="vf-check"><input type="checkbox" data-setting="preserveShadows" checked /><span>Shadows</span></label>
                  <label class="vf-check"><input type="checkbox" data-setting="preserveHighlights" checked /><span>Highlights</span></label>
                </div>

                <div class="vf-control-row">
                  <label for="vf-pathSmoothing">Path Smoothing</label>
                  <output class="vf-val" data-for="pathSmoothing">48%</output>
                </div>
                <input id="vf-pathSmoothing" type="range" min="0" max="100" step="1" value="48" class="vf-range" data-setting="pathSmoothing" />

                <div class="vf-control-row">
                  <label for="vf-detailPreservation">Detail Preservation</label>
                  <output class="vf-val" data-for="detailPreservation">62%</output>
                </div>
                <input id="vf-detailPreservation" type="range" min="0" max="100" step="1" value="62" class="vf-range" data-setting="detailPreservation" />

                <div class="vf-control-row">
                  <label for="vf-edgeAccuracy">Edge Accuracy</label>
                  <output class="vf-val" data-for="edgeAccuracy">72%</output>
                </div>
                <input id="vf-edgeAccuracy" type="range" min="0" max="100" step="1" value="72" class="vf-range" data-setting="edgeAccuracy" />

                <div class="vf-control-row">
                  <label for="vf-noiseRemoval">Noise Removal</label>
                  <output class="vf-val" data-for="noiseRemoval">36%</output>
                </div>
                <input id="vf-noiseRemoval" type="range" min="0" max="100" step="1" value="36" class="vf-range" data-setting="noiseRemoval" />

                <div class="vf-control-row">
                  <label for="vf-minShapeSize">Min Shape Size</label>
                  <output class="vf-val" data-for="minShapeSize">18 px</output>
                </div>
                <input id="vf-minShapeSize" type="range" min="2" max="120" step="1" value="18" class="vf-range" data-setting="minShapeSize" />

                <div class="vf-control-row">
                  <label for="vf-pathSimplification">Path Simplification</label>
                  <output class="vf-val" data-for="pathSimplification">30%</output>
                </div>
                <input id="vf-pathSimplification" type="range" min="0" max="100" step="1" value="30" class="vf-range" data-setting="pathSimplification" />

                <div class="vf-control-row" style="margin-top:4px;">
                  <label for="vf-bg-mode">Background</label>
                </div>
                <select class="vf-select" id="vf-bg-mode" data-setting="backgroundMode" aria-label="Background mode">
                  <option value="transparent">Preserve Transparency</option>
                  <option value="remove-white">Remove Backdrop (Auto)</option>
                  <option value="custom">Custom Solid Backdrop</option>
                </select>
                <div class="vf-bg-color-row" hidden>
                  <label for="vf-bg-color">Backdrop Colour</label>
                  <input id="vf-bg-color" type="color" value="#10100E" data-setting="backgroundColor" />
                </div>
              </div>
            </details>

            <!-- Interactive Colour Palette & Vector Layers -->
            <div class="vf-layer-host"></div>

            <!-- Export Actions -->
            <div class="vf-export-box">
              <button type="button" class="vf-btn vf-btn-export-main" data-export="svg" disabled>⬇ Download Editable SVG</button>
              <div class="vf-export-grid">
                <button type="button" class="vf-btn vf-btn-secondary" data-export="png" disabled>PNG (1×)</button>
                <div class="vf-hires-row">
                  <select class="vf-select vf-scale-select" aria-label="High-res PNG scale">
                    <option value="2">2×</option>
                    <option value="3">3×</option>
                    <option value="4">4×</option>
                  </select>
                  <button type="button" class="vf-btn vf-btn-secondary" data-export="png-hires" disabled>Hi-Res</button>
                </div>
                <button type="button" class="vf-btn vf-btn-secondary" data-export="pdf" disabled>Vector PDF</button>
                <button type="button" class="vf-btn vf-btn-secondary" data-export="zip" disabled>Layers .zip</button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <!-- BOTTOM INFO STRIP (Merch Studio Footer Bar Style) -->
      <footer class="vf-footer-bar">
        <div class="vf-status-pill" aria-live="polite">
          <span class="vf-status-dot"></span>
          <span class="vf-status-text">Ready — drop an image or pick Knight / Fox / Logo</span>
        </div>
        <div class="vf-footer-stats">
          <span>Layers: <strong data-stat="layers">—</strong></span>
          <span>Paths: <strong data-stat="paths">—</strong></span>
          <span>Nodes: <strong data-stat="nodes">—</strong></span>
          <span>Size: <strong data-stat="size">—</strong></span>
          <span>Time: <strong data-stat="time">—</strong></span>
          <span>Alpha: <strong data-stat="alpha">—</strong></span>
        </div>
      </footer>
    </div>
  `;

  container.replaceChildren(root);

  // ---- Application State ----
  let settings = applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration');
  let sourceImage = null;
  let layers = [];
  let currentSvg = '';
  let lastAnalysis = null;
  let lastElapsedMs = 0;
  let isProcessing = false;
  let activeJobId = 0;
  let worker = null;

  const history = { past: [], future: [] };

  // ---- Element refs ----
  const statusDot = root.querySelector('.vf-status-dot');
  const statusText = root.querySelector('.vf-status-text');
  const statusMini = root.querySelector('.vf-status-mini');
  const progressBar = root.querySelector('.vf-progress-bar');
  const progressFill = root.querySelector('.vf-progress-fill');
  const fileInput = root.querySelector('#vf-file-input');
  const presetSelect = root.querySelector('#vf-preset-select');
  const presetMini = root.querySelector('.vf-preset-mini');
  const convertBtn = root.querySelector('.vf-convert-btn');
  const cancelBtn = root.querySelector('.vf-cancel-btn');
  const bgColorRow = root.querySelector('.vf-bg-color-row');
  const scaleSelect = root.querySelector('.vf-scale-select');

  const undoBtn = root.querySelector('[data-top="undo"]');
  const redoBtn = root.querySelector('[data-top="redo"]');
  const resetBtn = root.querySelector('[data-top="reset"]');
  const exportButtons = [...root.querySelectorAll('[data-export]')];

  // ---- Sub-components ----
  const viewer = createComparisonViewer(root.querySelector('.vf-center'));
  const validBadge = root.querySelector('.vf-valid-badge');

  const layerManager = createLayerManager(root.querySelector('.vf-layer-host'), {
    onHighlightLayer(layerId) {
      viewer.setHighlightLayer(layerId);
    },
    onRecolorLayer(layerId, hex, commitHistory) {
      if (commitHistory) pushHistory();
      layers = layers.map((l) => (l.id === layerId ? { ...l, color: hex } : l));
      rebuildLiveSvg(commitHistory);
    },
    onToggleLayer(layerId) {
      pushHistory();
      layers = layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l));
      rebuildLiveSvg(true);
    },
    onRenameLayer(layerId, nextName) {
      pushHistory();
      layers = layers.map((l) => (l.id === layerId ? { ...l, name: nextName } : l));
      rebuildLiveSvg(true);
    },
    onDeleteLayer(layerId) {
      pushHistory();
      layers = layers.filter((l) => l.id !== layerId);
      rebuildLiveSvg(true);
    },
    onMergeLayers(ids) {
      pushHistory();
      layers = mergeLayersByIds(layers, ids);
      rebuildLiveSvg(true);
      setStatus(`Merged ${ids.length} colour layers.`, 'ok');
    },
    onSplitLayer(layerId) {
      pushHistory();
      layers = splitLayerById(layers, layerId);
      rebuildLiveSvg(true);
      setStatus('Split layer into separate shape layers.', 'ok');
    },
    onShowAllLayers() {
      pushHistory();
      layers = layers.map((l) => ({ ...l, visible: true }));
      rebuildLiveSvg(true);
    },
    onExportSingleLayer(layerId) {
      if (!sourceImage) return;
      try {
        const res = exportSingleLayerSvg({
          layers,
          layerId,
          width: sourceImage.outputWidth,
          height: sourceImage.outputHeight,
          strokeBleed: settings.strokeBleed,
          sourceName: sourceImage.name,
        });
        setStatus(`Exported layer SVG: ${res.filename}`, 'ok');
      } catch (err) {
        setStatus(err.message, 'error');
      }
    },
  });

  // ---- Helpers ----
  function setStatus(message, tone = 'idle') {
    statusText.textContent = message;
    statusDot.dataset.tone = tone;
    statusMini.textContent = tone === 'busy' ? 'Working…' : tone === 'ok' ? 'Ready' : tone === 'error' ? 'Error' : 'Idle';
  }

  function setProgress(percent, visible) {
    progressBar.hidden = !visible;
    progressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  }

  function updateHistoryButtons() {
    undoBtn.disabled = history.past.length === 0;
    redoBtn.disabled = history.future.length === 0;
  }

  function pushHistory() {
    history.past.push(cloneLayers(layers));
    if (history.past.length > 40) history.past.shift();
    history.future.length = 0;
    updateHistoryButtons();
  }

  function updateExportButtons(enabled) {
    exportButtons.forEach((btn) => {
      btn.disabled = !enabled;
    });
  }

  function updateStatsUi(validation) {
    const stats = computeVectorStats(layers, currentSvg);
    root.querySelector('[data-stat="layers"]').textContent = `${stats.visibleLayers}/${stats.totalLayers}`;
    root.querySelector('[data-stat="paths"]').textContent = stats.totalPaths.toLocaleString();
    root.querySelector('[data-stat="nodes"]').textContent = stats.totalNodes.toLocaleString();
    root.querySelector('[data-stat="size"]').textContent = formatBytes(stats.svgBytes);
    root.querySelector('[data-stat="time"]').textContent = lastElapsedMs ? `${lastElapsedMs} ms` : '—';
    root.querySelector('[data-stat="alpha"]').textContent = lastAnalysis?.hasTransparency ? 'Preserved' : 'Opaque';

    if (!currentSvg) {
      validBadge.textContent = 'Idle';
      validBadge.dataset.valid = 'idle';
      updateExportButtons(false);
    } else if (validation.valid) {
      validBadge.textContent = 'Valid SVG';
      validBadge.dataset.valid = 'ok';
      updateExportButtons(true);
    } else {
      validBadge.textContent = 'Invalid';
      validBadge.dataset.valid = 'error';
      updateExportButtons(false);
    }
  }

  function rebuildLiveSvg(rerenderList = false) {
    if (!sourceImage) return;
    currentSvg = buildSvg({
      layers,
      width: sourceImage.outputWidth,
      height: sourceImage.outputHeight,
      backgroundMode: settings.backgroundMode,
      backgroundColor: settings.backgroundColor,
      strokeBleed: settings.strokeBleed,
      title: sourceImage.name,
    });
    const validation = validateSvg(currentSvg);
    viewer.setSvg(currentSvg);
    if (rerenderList) layerManager.render(layers);
    updateStatsUi(validation);
  }

  function syncControlsFromSettings() {
    presetSelect.value = settings.presetId;
    const activePreset = PRESETS.find((p) => p.id === settings.presetId);
    presetMini.textContent = activePreset ? activePreset.name : 'Custom';

    root.querySelectorAll('[data-preset-pill]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.presetPill === settings.presetId);
    });

    root.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      if (!(key in settings)) return;
      if (el.type === 'checkbox') el.checked = Boolean(settings[key]);
      else el.value = String(settings[key]);
    });

    const formatters = {
      colorCount: (v) => (settings.autoPalette ? 'Auto' : String(v)),
      shadeMerging: (v) => `${v}%`,
      colorSensitivity: (v) => `${v}%`,
      pathSmoothing: (v) => `${v}%`,
      detailPreservation: (v) => `${v}%`,
      edgeAccuracy: (v) => `${v}%`,
      noiseRemoval: (v) => `${v}%`,
      minShapeSize: (v) => `${v} px`,
      pathSimplification: (v) => `${v}%`,
    };

    root.querySelectorAll('.vf-val[data-for]').forEach((out) => {
      const key = out.dataset.for;
      out.textContent = formatters[key] ? formatters[key](settings[key]) : String(settings[key]);
    });

    root.querySelector('#vf-colorCount').disabled = Boolean(settings.autoPalette);
    bgColorRow.hidden = settings.backgroundMode !== 'custom';
  }

  // ---- Web Worker management ----
  function terminateWorker() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  function ensureWorker() {
    if (worker) return worker;
    try {
      worker = new Worker(new URL('./modules/processing-worker.js', import.meta.url), {
        type: 'module',
      });
      return worker;
    } catch {
      return null;
    }
  }

  function setBusy(busy) {
    isProcessing = busy;
    convertBtn.disabled = busy || !sourceImage;
    convertBtn.textContent = busy ? 'Converting…' : 'Convert to Vector';
    cancelBtn.hidden = !busy;
  }

  function startConversion() {
    if (!sourceImage) return;
    if (isProcessing) terminateWorker();

    const jobId = ++activeJobId;
    setBusy(true);
    setProgress(5, true);
    setStatus('Vectorizing image…', 'busy');

    const w = ensureWorker();
    if (!w) {
      window.setTimeout(() => {
        try {
          const result = runVectorizePipeline(
            {
              rgba: sourceImage.rgba,
              workWidth: sourceImage.workWidth,
              workHeight: sourceImage.workHeight,
              outputWidth: sourceImage.outputWidth,
              outputHeight: sourceImage.outputHeight,
              settings: { ...settings },
              title: sourceImage.name,
            },
            (p) => {
              setProgress(p.percent, true);
              setStatus(p.message, 'busy');
            },
          );
          if (jobId === activeJobId) handlePipelineResult(result);
        } catch (err) {
          if (jobId === activeJobId) handlePipelineError(err.message);
        }
      }, 16);
      return;
    }

    w.onmessage = (event) => {
      const msg = event.data;
      if (!msg || msg.jobId !== activeJobId) return;
      if (msg.type === 'progress') {
        setProgress(msg.percent, true);
        setStatus(msg.message, 'busy');
      } else if (msg.type === 'result') {
        handlePipelineResult(msg.result);
      } else if (msg.type === 'error') {
        handlePipelineError(msg.error);
      }
    };

    w.onerror = (err) => handlePipelineError(err.message || 'Worker processing failed.');

    const copy = new Uint8ClampedArray(sourceImage.rgba);
    w.postMessage(
      {
        type: 'vectorize',
        jobId,
        buffer: copy.buffer,
        workWidth: sourceImage.workWidth,
        workHeight: sourceImage.workHeight,
        outputWidth: sourceImage.outputWidth,
        outputHeight: sourceImage.outputHeight,
        settings: { ...settings },
        title: sourceImage.name,
      },
      [copy.buffer],
    );
  }

  function handlePipelineResult(result) {
    setBusy(false);
    setProgress(100, false);

    layers = result.layers;
    currentSvg = result.svg;
    lastAnalysis = result.analysis;
    lastElapsedMs = result.stats.elapsedMs;

    history.past.length = 0;
    history.future.length = 0;
    updateHistoryButtons();
    layerManager.clearSelection();

    viewer.setSvg(currentSvg);
    layerManager.render(layers);
    updateStatsUi(result.validation);

    if (result.validation.valid) {
      setStatus(
        `Converted "${sourceImage.name}" → ${layers.length} layers, ${result.stats.totalPaths} paths (${lastElapsedMs} ms)`,
        'ok',
      );
    } else {
      setStatus(`Validation issue: ${result.validation.errors[0]}`, 'error');
    }
  }

  function handlePipelineError(msg) {
    setBusy(false);
    setProgress(0, false);
    setStatus(`Conversion error: ${msg}`, 'error');
  }

  function applyLoadedImage(payload, autoConvert = true) {
    sourceImage = payload;
    layers = [];
    currentSvg = '';
    convertBtn.disabled = false;
    viewer.setOriginal(payload.previewUrl, payload.outputWidth, payload.outputHeight);
    viewer.setSvg('');
    layerManager.render([]);
    updateStatsUi({ valid: false, errors: [] });
    setStatus(`Loaded "${payload.name}" (${payload.outputWidth}×${payload.outputHeight})`, 'ok');
    if (autoConvert) startConversion();
  }

  // ---- Event Wiring ----
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatus(`Loading "${file.name}"…`, 'busy');
      applyLoadedImage(await loadImageFile(file), true);
    } catch (err) {
      setStatus(err.message, 'error');
    } finally {
      fileInput.value = '';
    }
  });

  // Drag & drop anywhere on the studio card
  const beforeCard = root.querySelector('.vf-vp-before');
  ['dragenter', 'dragover'].forEach((evt) => {
    root.addEventListener(evt, (e) => {
      e.preventDefault();
      beforeCard.classList.add('is-dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    root.addEventListener(evt, (e) => {
      e.preventDefault();
      beforeCard.classList.remove('is-dragover');
    });
  });
  root.addEventListener('drop', async (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      setStatus(`Loading "${file.name}"…`, 'busy');
      applyLoadedImage(await loadImageFile(file), true);
    } catch (err) {
      setStatus(err.message, 'error');
    }
  });

  // Sample buttons inside the Before viewport header
  root.querySelectorAll('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyLoadedImage(createBuiltInSample(btn.dataset.sample), true);
    });
  });

  // Header preset pills + dropdown stay in sync
  const selectPreset = (presetId, autoRun = false) => {
    settings = applyPreset(settings, presetId);
    syncControlsFromSettings();
    if (sourceImage && autoRun) startConversion();
    else if (sourceImage) setStatus(`Preset "${presetMini.textContent}" selected — click Convert.`, 'idle');
  };

  root.querySelectorAll('[data-preset-pill]').forEach((btn) => {
    btn.addEventListener('click', () => selectPreset(btn.dataset.presetPill, true));
  });
  presetSelect.addEventListener('change', () => selectPreset(presetSelect.value, false));

  // Settings inputs
  root.querySelectorAll('[data-setting]').forEach((el) => {
    const evtName = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
    el.addEventListener(evtName, () => {
      const key = el.dataset.setting;
      if (el.type === 'checkbox') settings[key] = el.checked;
      else if (el.type === 'range') settings[key] = Number(el.value);
      else settings[key] = el.value;
      syncControlsFromSettings();

      if ((key === 'backgroundColor' || key === 'backgroundMode') && layers.length > 0 && settings.backgroundMode !== 'remove-white') {
        rebuildLiveSvg(false);
      }
    });
  });

  convertBtn.addEventListener('click', () => startConversion());

  cancelBtn.addEventListener('click', () => {
    activeJobId++;
    terminateWorker();
    setBusy(false);
    setProgress(0, false);
    setStatus('Conversion cancelled.', 'idle');
  });

  undoBtn.addEventListener('click', () => {
    if (history.past.length === 0) return;
    history.future.push(cloneLayers(layers));
    layers = history.past.pop();
    updateHistoryButtons();
    rebuildLiveSvg(true);
    setStatus('Undid last layer change.', 'idle');
  });

  redoBtn.addEventListener('click', () => {
    if (history.future.length === 0) return;
    history.past.push(cloneLayers(layers));
    layers = history.future.pop();
    updateHistoryButtons();
    rebuildLiveSvg(true);
    setStatus('Redid layer change.', 'idle');
  });

  resetBtn.addEventListener('click', () => {
    settings = applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration');
    syncControlsFromSettings();
    viewer.resetView();
    if (sourceImage) startConversion();
    else setStatus('Controls reset to Clean Illustration.', 'idle');
  });

  async function handleExport(type) {
    if (!sourceImage || !currentSvg) return;
    try {
      if (type === 'svg') {
        const res = exportSvgFile(currentSvg, sourceImage.name);
        setStatus(`Exported validated SVG: ${res.filename}`, 'ok');
      } else if (type === 'png') {
        const res = await exportPngFile(currentSvg, sourceImage.outputWidth, sourceImage.outputHeight, sourceImage.name, 1);
        setStatus(`Exported Transparent PNG: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'png-hires') {
        const scale = Number(scaleSelect.value) || 2;
        const res = await exportPngFile(currentSvg, sourceImage.outputWidth, sourceImage.outputHeight, sourceImage.name, scale);
        setStatus(`Exported ${scale}× Hi-Res PNG: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'pdf') {
        const res = exportPdfFile({
          layers,
          width: sourceImage.outputWidth,
          height: sourceImage.outputHeight,
          backgroundMode: settings.backgroundMode,
          backgroundColor: settings.backgroundColor,
          sourceName: sourceImage.name,
        });
        setStatus(`Exported Vector PDF: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'zip') {
        const res = await exportLayersZip({
          layers,
          fullSvg: currentSvg,
          width: sourceImage.outputWidth,
          height: sourceImage.outputHeight,
          strokeBleed: settings.strokeBleed,
          sourceName: sourceImage.name,
        });
        setStatus(`Exported ${res.layerFiles} separated layers in ${res.filename}`, 'ok');
      }
    } catch (err) {
      setStatus(`Export failed: ${err.message}`, 'error');
    }
  }

  root.querySelectorAll('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => handleExport(btn.dataset.export));
  });

  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      undoBtn.click();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      redoBtn.click();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  syncControlsFromSettings();
  updateHistoryButtons();
  updateExportButtons(false);

  // Auto-load Fantasy Knight sample on first open so both Before & After viewports are immediately alive!
  applyLoadedImage(createBuiltInSample('fantasy-knight'), true);

  return () => {
    activeJobId++;
    terminateWorker();
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
  };
}
