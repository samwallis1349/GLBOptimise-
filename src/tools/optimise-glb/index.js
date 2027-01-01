import variablesCssUrl from './styles/variables.css?url';
import layoutCssUrl from './styles/layout.css?url';
import componentsCssUrl from './styles/components.css?url';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';

import { store, nextModelId } from './app/state.js';
import { analyseGlb } from './glb/analyse.js';
import { classifyModel } from './glb/classify.js';
import { optimiseModel } from './glb/optimise.js';
import { downloadArrayBuffer } from './utils/download.js';
import { outputFilenameFor } from './utils/files.js';

import { OptimiseGLBPage } from './OptimiseGLBPage.js';
import { initUploadPanel } from './ui/UploadPanel.js';
import { initFileQueue } from './ui/FileQueue.js';
import { initPresetPanel } from './ui/PresetPanel.js';
import { initAdvancedPanel } from './ui/AdvancedPanel.js';
import { initPipelineView } from './ui/PipelineView.js';
import { initResultsPanel } from './ui/ResultsPanel.js';
import { initModelCheck } from './ui/ModelCheck.js';

/**
 * Mounts Optimise GLB into `container`, running the full AssetBench Environment
 * Pipeline (Geometry -> Material -> Texture/KTX2 -> LODs -> Performance Check).
 */
export function mount(container) {
  const stylesheets = [variablesCssUrl, layoutCssUrl, componentsCssUrl, studioWorkbenchCssUrl].map(injectStylesheet);

  container.innerHTML = '';
  container.appendChild(OptimiseGLBPage());

  const downloadGlb = () => {
    const state = store.get();
    const model = state.models.find((m) => m.id === state.selectedModelId);
    if (!model || !model.optimisedBuffer) return;
    downloadArrayBuffer(model.optimisedBuffer, outputFilenameFor(model.name));
  };

  const downloadModularPack = async () => {
    const state = store.get();
    const model = state.models.find((m) => m.id === state.selectedModelId);
    if (!model || !model.optimisedBuffer) return;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const base = model.name.replace(/\.glb$/i, '');
    zip.file(outputFilenameFor(model.name), model.optimisedBuffer);
    for (const lod of model.lods ?? []) {
      zip.file(lod.filename, lod.buffer);
    }
    zip.file(
      `${base}_performance-report.json`,
      JSON.stringify(
        {
          model: model.name,
          preset: model.presetOverride || state.globalPreset,
          performanceBefore: model.analysis?.performance ?? null,
          performanceAfter: model.optimisedAnalysis?.performance ?? model.performanceAfter ?? null,
          lods: (model.lods ?? []).map(({ level, ratio, triangles, bytes, filename }) => ({
            level,
            ratio,
            triangles,
            bytes,
            filename,
          })),
          colliders: model.colliderReport ?? null,
          report: model.operationReport ?? null,
        },
        null,
        2
      )
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const ab = await blob.arrayBuffer();
    downloadArrayBuffer(ab, `${base}_modular_pack.zip`);
  };

  const cleanupFns = [
    initFileQueue(),
    initPresetPanel(),
    initAdvancedPanel(),
    initPipelineView({ onDownloadGlb: downloadGlb, onDownloadPack: downloadModularPack }),
    initResultsPanel(),
    initModelCheck(),
    initOptimiseButton(),
    initDownloadButtons(downloadGlb, downloadModularPack),
    initWorkbenchChrome(downloadGlb),
  ].filter(Boolean);

  initUploadPanel({ onFilesSelected: addFiles, onValidationIssues: reportIssues });

  // 1-click demo from the Optimise GLB card (?demo=assetbench-robot). 4 Dec 2026 (user: "change the rusted colossus model
  // for our robot, call him assetbench robot"): the full-detail AssetBench Robot; the old ?demo=rusted-colossus links load him too.
  const demoParam = new URLSearchParams(window.location.search).get('demo');
  let demoCancelled = false;
  if (demoParam === 'assetbench-robot' || demoParam === 'rusted-colossus' || demoParam === 'highpoly') {
    const demoUrl = '/vault/models/opt/benchbot-viewer.glb?v=20261211';
    const demoName = 'assetbench-robot.glb';
    const progressPanel = document.getElementById('progress-panel');
    const progressStageText = document.getElementById('progress-stage-text');
    const progressPercentText = document.getElementById('progress-percent-text');
    const progressFill = document.getElementById('progress-fill');
    if (progressPanel) {
      progressPanel.classList.remove('hidden');
      if (progressStageText) progressStageText.textContent = 'Loading the AssetBench Robot (1.9 MB optimised, 33,730 tris, rigged)…';
      if (progressPercentText) progressPercentText.textContent = '10%';
      if (progressFill) progressFill.style.width = '10%';
    }
    fetch(demoUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (demoCancelled) return;
        const file = new File([blob], demoName, { type: 'model/gltf-binary' });
        addFiles([file], { autoOptimise: true });
      })
      .catch((err) => {
        console.warn('[GLB Compressor demo] Could not load sample:', err);
        if (progressPanel) progressPanel.classList.add('hidden');
      });
  }

  return () => {
    demoCancelled = true;
    cleanupFns.forEach((fn) => fn());
    stylesheets.forEach((link) => link.remove());
  };
}

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

// ---------------------------------------------------------------------------
// File intake -> analysis
// ---------------------------------------------------------------------------

function addFiles(files, { autoOptimise = false } = {}) {
  const newEntries = files.map((file) => ({
    id: nextModelId(),
    file,
    name: file.name,
    bytes: file.size,
    status: 'waiting',
    statusMessage: null,
    analysis: null,
    classification: null,
    originalBuffer: null,
    optimisedBuffer: null,
    optimisedAnalysis: null,
    comparison: null,
    operationReport: null,
    validation: null,
    lods: [],
    stages: null,
    performanceAfter: null,
    colliderReport: null,
    presetOverride: '',
  }));

  store.update((s) => {
    s.models = [...s.models, ...newEntries];
    if (!s.selectedModelId && newEntries[0]) s.selectedModelId = newEntries[0].id;
  });

  for (const entry of newEntries) {
    analyseEntry(entry.id, { autoOptimise });
  }
}

async function analyseEntry(id, { autoOptimise = false } = {}) {
  store.patchModel(id, { status: 'analysing', statusMessage: 'Reading file…' });
  const model = store.getModel(id);
  if (!model) return;

  try {
    const arrayBuffer = await model.file.arrayBuffer();
    const analysis = await analyseGlb(arrayBuffer, { filename: model.name, bytes: model.bytes });
    const classification = classifyModel(analysis);

    store.patchModel(id, {
      status: 'ready',
      statusMessage: classification.flags.join(', '),
      analysis,
      classification,
      originalBuffer: arrayBuffer,
    });

    if (!store.get().selectedModelId) {
      store.set({ selectedModelId: id });
    }
    if (autoOptimise) {
      store.set({ selectedModelId: id });
      requestAnimationFrame(() => {
        document.getElementById('optimise-btn')?.click();
      });
    }
  } catch (err) {
    store.patchModel(id, {
      status: 'failed',
      statusMessage: `Could not read this GLB: ${err?.message || 'unknown error'}`,
    });
  }
}

function reportIssues(issues) {
  for (const issue of issues) {
    console.warn('[AssetBench]', issue.message);
  }
  const errorIssues = issues.filter((i) => i.level !== 'warning');
  if (errorIssues.length) {
    window.alert(errorIssues.map((i) => i.message).join('\n'));
  }
}

// ---------------------------------------------------------------------------
// Optimise pipeline
// ---------------------------------------------------------------------------

function initOptimiseButton() {
  const btn = document.getElementById('optimise-btn');
  const label = document.getElementById('optimise-btn-label');
  const progressPanel = document.getElementById('progress-panel');
  const progressFill = document.getElementById('progress-fill');
  const progressStageText = document.getElementById('progress-stage-text');
  const progressPercentText = document.getElementById('progress-percent-text');

  const STAGES = [
    'Checking model…',
    'Geometry optimiser…',
    'Material optimiser…',
    'Texture optimiser…',
    'Generating LOD chain…',
    'Generating colliders…',
    'Compressing…',
    'Writing GLB…',
    'Performance checker…',
    'Complete',
  ];

  function onClick() {
    return handleOptimise();
  }
  btn.addEventListener('click', onClick);

  async function handleOptimise() {
    const state = store.get();
    const model = state.models.find((m) => m.id === state.selectedModelId);
    if (!model || !model.analysis || !model.originalBuffer) return;

    btn.disabled = true;
    label.textContent = 'Running Pipeline…';
    progressPanel.classList.remove('hidden');
    store.patchModel(model.id, { status: 'optimising', statusMessage: 'Running environment pipeline…' });

    try {
      const result = await optimiseModel({
        originalBuffer: model.originalBuffer,
        originalAnalysis: model.analysis,
        presetId: model.presetOverride || state.globalPreset,
        advancedOverrides: state.advanced,
        onlyWhenSmaller: state.advanced.onlyWhenSmaller,
        onProgress: (stage) => {
          const idx = STAGES.indexOf(stage);
          const pct = idx >= 0 ? Math.round(((idx + 1) / STAGES.length) * 100) : 50;
          progressStageText.textContent = stage;
          progressPercentText.textContent = `${pct}%`;
          progressFill.style.width = `${pct}%`;
        },
        onStage: (_id, _status, _summary, allStages) => {
          store.patchModel(model.id, { stages: allStages });
        },
      });

      if (!result.success) {
        store.patchModel(model.id, {
          status: 'failed',
          statusMessage: `Validation failed: ${result.validation.checks.find((c) => c.status === 'FAIL')?.message || 'unknown reason'}`,
          operationReport: result.report,
          validation: result.validation,
          stages: result.stages,
        });
      } else {
        const hasWarnings = result.validation.status === 'WARNING' || result.report.warnings.length > 0;
        store.patchModel(model.id, {
          status: hasWarnings ? 'warning' : 'complete',
          statusMessage: hasWarnings ? 'Completed with warnings' : 'Optimised successfully',
          optimisedBuffer: result.buffer,
          optimisedAnalysis: result.analysis,
          comparison: result.comparison,
          operationReport: result.report,
          validation: result.validation,
          lods: result.lods || [],
          stages: result.stages,
          performanceAfter: result.performanceAfter,
          colliderReport: result.colliderReport || null,
        });
      }
    } catch (err) {
      store.patchModel(model.id, {
        status: 'failed',
        statusMessage: `Optimisation failed: ${err?.message || 'unknown error'}`,
      });
      console.error('[AssetBench] optimisation error', err);
    } finally {
      btn.disabled = false;
      label.textContent = 'GLB Compressor';
      setTimeout(() => progressPanel.classList.add('hidden'), 1200);
    }
  }

  function updateOptimiseButtonState() {
    const state = store.get();
    const model = state.models.find((m) => m.id === state.selectedModelId);
    const ready = Boolean(model && model.analysis && !state.processing.active);
    btn.disabled = !ready;
  }

  const unsubscribe = store.subscribe(updateOptimiseButtonState);
  updateOptimiseButtonState();

  return () => {
    btn.removeEventListener('click', onClick);
    unsubscribe();
  };
}

function initDownloadButtons(downloadGlb, downloadModularPack) {
  const btn = document.getElementById('download-btn');
  const packBtn = document.getElementById('download-pack-btn');

  btn.addEventListener('click', downloadGlb);
  packBtn?.addEventListener('click', downloadModularPack);

  function render(state) {
    const model = state.models.find((m) => m.id === state.selectedModelId);
    const hasOut = Boolean(model && model.optimisedBuffer);
    btn.classList.toggle('hidden', !hasOut);
    if (packBtn) {
      const lodCount = model?.lods?.length ?? 0;
      packBtn.classList.toggle('hidden', !(hasOut && lodCount > 0));
      if (lodCount > 0) packBtn.textContent = `Download Modular Pack (.zip · LOD0–LOD${lodCount})`;
    }
  }

  const unsubscribe = store.subscribe(render);
  render(store.get());

  return () => {
    btn.removeEventListener('click', downloadGlb);
    packBtn?.removeEventListener('click', downloadModularPack);
    unsubscribe();
  };
}


function initWorkbenchChrome(downloadGlb) {
  const headerExport = document.getElementById('og-header-export');
  const bottomExport = document.getElementById('og-bottom-export');
  const bottomReady = document.getElementById('og-bottom-ready');
  const bottomMeta = document.getElementById('og-bottom-meta');
  const fileCheck = document.getElementById('og-file-check');

  headerExport?.addEventListener('click', downloadGlb);
  bottomExport?.addEventListener('click', downloadGlb);

  const bottomBtns = [...document.querySelectorAll('[data-og-bottom-preset]')];
  bottomBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.querySelector(`#preset-options [data-preset="${btn.dataset.ogBottomPreset}"]`);
      target?.click();
    });
  });

  const unsub = store.subscribe((state) => {
    const model = state.models.find((m) => m.id === state.selectedModelId) || null;
    const preset = model?.presetOverride || state.globalPreset || 'environment';
    const hasOut = Boolean(model?.optimisedBuffer);
    if (headerExport) headerExport.disabled = !hasOut;
    if (bottomExport) bottomExport.disabled = !hasOut;
    if (fileCheck) fileCheck.hidden = !model;
    if (bottomReady) {
      bottomReady.textContent = hasOut
        ? '✓ Ready to export!'
        : model
          ? 'Ready to optimise'
          : 'Load a model to begin';
    }
    if (bottomMeta) {
      bottomMeta.textContent = model ? `${model.name} · ${preset}` : `${preset} preset`;
    }
    bottomBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.ogBottomPreset === preset));
    document.querySelectorAll('#og-workbench [data-og-step]').forEach((b) => {
      const step = b.dataset.ogStep;
      const active = hasOut ? step === 'output' : model ? step === 'geometry' : step === 'source';
      b.classList.toggle('is-active', active);
    });
  });

  return () => {
    headerExport?.removeEventListener('click', downloadGlb);
    bottomExport?.removeEventListener('click', downloadGlb);
    unsub();
  };
}
