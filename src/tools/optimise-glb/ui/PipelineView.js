import { store } from '../app/state.js';
import { getPreset } from '../config/presets.js';
import { formatBytes, formatNumber } from '../utils/formatting.js';

const STAGE_LABELS = {
  waiting: 'Ready',
  running: 'Running…',
  done: 'Done',
  failed: 'Failed',
};

function readinessPill(label, grade) {
  const cls = grade === 'PASS' ? 'is-pass' : grade === 'WARN' ? 'is-warn' : 'is-over';
  const mark = grade === 'PASS' ? '✓' : grade === 'WARN' ? '!' : '×';
  return `<span class="ogp-pill ${cls}">${label} ${mark}</span>`;
}

export function initPipelineView({ onDownloadGlb, onDownloadPack } = {}) {
  const root = document.getElementById('env-pipeline');
  if (!root) return () => {};

  const onClick = (event) => {
    if (event.target.closest('[data-pipe-dl="glb"]')) {
      onDownloadGlb?.();
    } else if (event.target.closest('[data-pipe-dl="pack"]')) {
      onDownloadPack?.();
    }
  };
  root.addEventListener('click', onClick);

  function render(state) {
    const model = state.models.find((m) => m.id === state.selectedModelId) || null;
    const preset = getPreset(model?.presetOverride || state.globalPreset);
    const stages = model?.stages || {};
    const perfBefore = model?.analysis?.performance || null;
    const perfAfter = model?.optimisedAnalysis?.performance || model?.performanceAfter || null;
    const lods = model?.lods || [];

    // Header: Original GLB assets
    const srcEl = root.querySelector('[data-pipe-src]');
    if (srcEl) {
      if (model && model.analysis) {
        const dc = perfBefore ? `${formatNumber(perfBefore.drawCalls)} draw calls · ${perfBefore.memoryMB} MB VRAM` : '';
        srcEl.innerHTML = `<strong>${escapeHtml(model.name)}</strong><span>${formatNumber(model.analysis.geometry.triangleCount)} tris · ${model.analysis.file.formattedSize}${dc ? ` · ${dc}` : ''}</span>`;
      } else {
        srcEl.innerHTML = '<strong>Original GLB assets</strong><span>High-quality source models</span>';
      }
    }

    // 4 stage cards
    const defaults = {
      geometry: preset.geometry?.generateLods
        ? 'Decimation, cleanup, LOD generation (LOD0 / LOD1 / LOD2)'
        : preset.geometry?.simplify
          ? 'Decimation, weld & cleanup'
          : 'Cleanup, weld & vertex-cache reorder',
      textures: preset.textures?.toKtx2
        ? `Repacking, resizing (max ${preset.textures.maxSize}px), KTX2`
        : preset.textures?.toWebP
          ? `Repacking, resizing (max ${preset.textures.maxSize}px), WebP`
          : 'Lossless preservation (no resize)',
      materials: preset.materials?.atlas
        ? 'Atlases, shared materials & draw-call merge'
        : 'Shared material consolidation',
      performance: perfBefore
        ? `${formatNumber(perfBefore.triangles)} tris · ${perfBefore.drawCalls} draw calls · ${perfBefore.memoryMB} MB VRAM · ${perfBefore.fileMB} MB`
        : 'Triangles, draw calls, memory and file size',
    };

    for (const id of ['geometry', 'textures', 'materials', 'performance']) {
      const card = root.querySelector(`[data-pipe-stage="${id}"]`);
      if (!card) continue;
      const st = stages[id] || { status: 'waiting', summary: defaults[id] };
      card.dataset.status = st.status;
      const badge = card.querySelector('[data-pipe-badge]');
      if (badge) {
        badge.textContent = STAGE_LABELS[st.status] || 'Ready';
        badge.dataset.status = st.status;
      }
      const desc = card.querySelector('[data-pipe-desc]');
      if (desc) desc.textContent = st.summary || defaults[id];
    }

    // Performance checker 4-metric bar
    const perfBox = root.querySelector('[data-pipe-perf]');
    if (perfBox) {
      const p = perfAfter || perfBefore;
      if (p) {
        const before = perfBefore;
        const delta = (a, b, fmt) => (before && perfAfter && a !== b ? `${fmt(a)} → <b>${fmt(b)}</b>` : `<b>${fmt(p === perfAfter ? b : a)}</b>`);
        perfBox.hidden = false;
        perfBox.innerHTML = `
          <div class="ogp-metric"><span>Triangles</span>${delta(before.triangles, p.triangles, formatNumber)}</div>
          <div class="ogp-metric"><span>Draw calls</span>${delta(before.drawCalls, p.drawCalls, formatNumber)}</div>
          <div class="ogp-metric"><span>GPU VRAM</span>${delta(before.memoryMB, p.memoryMB, (v) => `${v} MB`)}</div>
          <div class="ogp-metric"><span>File size</span>${delta(before.fileBytes, p.fileBytes, formatBytes)}</div>
        `;
      } else {
        perfBox.hidden = true;
        perfBox.innerHTML = '';
      }
    }

    // Final output card
    const outCard = root.querySelector('[data-pipe-stage="output"]');
    const outSub = root.querySelector('[data-pipe-out-sub]');
    const outBadges = root.querySelector('[data-pipe-readiness]');
    const outActs = root.querySelector('[data-pipe-actions]');
    const packBtn = root.querySelector('[data-pipe-dl="pack"]');
    if (outCard) {
      const st = stages.output || { status: 'waiting' };
      outCard.dataset.status = st.status;
    }
    if (perfAfter && model?.optimisedBuffer) {
      if (outSub) {
        outSub.textContent = `Ready for Three.js, desktop and mobile · ${formatBytes(model.optimisedBuffer.byteLength)}${lods.length ? ` + ${lods.length} LODs` : ''}`;
      }
      if (outBadges) {
        outBadges.hidden = false;
        outBadges.innerHTML = [
          readinessPill('Three.js', perfAfter.readiness.threejs),
          readinessPill('Desktop', perfAfter.readiness.desktop),
          readinessPill('Mobile', perfAfter.readiness.mobile),
        ].join('');
      }
      if (outActs) outActs.hidden = false;
      if (packBtn) {
        packBtn.hidden = lods.length === 0;
        packBtn.textContent = `Download Modular Pack (.zip · LOD0–LOD${lods.length})`;
      }
    } else {
      if (outSub) outSub.textContent = 'Ready for Three.js, desktop and mobile';
      if (outBadges) { outBadges.hidden = true; outBadges.innerHTML = ''; }
      if (outActs) outActs.hidden = true;
    }
  }

  const unsubscribe = store.subscribe(render);
  render(store.get());
  return () => {
    root.removeEventListener('click', onClick);
    unsubscribe();
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
