/**
 * Interactive Colour Palette & Layer Manager UI (Merch Studio Swatch Card Aesthetic).
 *
 * Connects every colour group directly to real SVG geometry:
 * - Circular Merch-Studio swatch selection & highlight
 * - Live colour replacement (color picker + hex)
 * - Layer visibility toggle
 * - Layer rename
 * - Layer deletion
 * - Multi-layer merge
 * - Multi-shape layer split
 * - Individual layer SVG export
 */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createLayerManager(hostEl, callbacks) {
  let selectedIds = new Set();
  let highlightedId = null;

  hostEl.innerHTML = `
    <div class="ab-wb__card vf-palette-card">
      <div class="ab-wb__card-head vf-palette-head">
        <span class="ab-wb__card-title vf-palette-label">
          Colour Palette · <strong class="vf-palette-active">0 layers</strong>
        </span>
        <span class="ab-wb__val-badge vf-palette-hex vf-mono-amber">—</span>
      </div>

      <div class="vf-swatch-grid" role="radiogroup" aria-label="Vector colour palette swatches"></div>

      <div class="vf-layers-subhead">
        <span class="vf-layers-title">Vector Layers</span>
        <div class="vf-layer-bulk">
          <button type="button" class="vf-chip-mini vf-merge-btn" disabled title="Select 2+ layers to merge">Merge</button>
          <button type="button" class="vf-chip-mini vf-show-all-btn" title="Show all layers">Show All</button>
        </div>
      </div>

      <div class="vf-layer-list ab-wb__scroll studio-scroll" role="list"></div>
    </div>
  `;

  const paletteActive = hostEl.querySelector('.vf-palette-active');
  const paletteHex = hostEl.querySelector('.vf-palette-hex');
  const swatchGrid = hostEl.querySelector('.vf-swatch-grid');
  const layerList = hostEl.querySelector('.vf-layer-list');
  const mergeBtn = hostEl.querySelector('.vf-merge-btn');
  const showAllBtn = hostEl.querySelector('.vf-show-all-btn');

  mergeBtn.addEventListener('click', () => {
    if (selectedIds.size >= 2) {
      callbacks.onMergeLayers([...selectedIds]);
      selectedIds.clear();
    }
  });

  showAllBtn.addEventListener('click', () => {
    callbacks.onShowAllLayers();
  });

  function render(layers) {
    // Prune stale selections
    const validIds = new Set(layers.map((l) => l.id));
    for (const id of [...selectedIds]) {
      if (!validIds.has(id)) selectedIds.delete(id);
    }
    if (highlightedId && !validIds.has(highlightedId)) {
      highlightedId = null;
      callbacks.onHighlightLayer(null);
    }

    const activeLayer = layers.find((l) => l.id === highlightedId) || null;
    paletteActive.textContent = activeLayer
      ? activeLayer.name
      : `${layers.length} ${layers.length === 1 ? 'colour' : 'colours'}`;
    paletteHex.textContent = activeLayer ? activeLayer.color : `${layers.filter((l) => l.visible).length}/${layers.length}`;
    mergeBtn.disabled = selectedIds.size < 2;

    if (layers.length === 0) {
      swatchGrid.innerHTML = '<div class="vf-muted-note">Convert an image to inspect its colour palette.</div>';
      layerList.innerHTML = '<div class="vf-muted-note">No vector layers generated yet.</div>';
      return;
    }

    // 1. Render Merch-Studio circular colour swatches (click to isolate/highlight)
    swatchGrid.innerHTML = layers
      .map(
        (l) => `
      <button
        type="button"
        role="radio"
        aria-checked="${highlightedId === l.id ? 'true' : 'false'}"
        class="vf-swatch-dot ${highlightedId === l.id ? 'is-active' : ''} ${!l.visible ? 'is-hidden' : ''}"
        data-layer-id="${escapeHtml(l.id)}"
        aria-label="${escapeHtml(l.name)} ${escapeHtml(l.color)}"
        title="${escapeHtml(l.name)} (${escapeHtml(l.color)}) — click to isolate"
        style="background-color:${escapeHtml(l.color)}"
      ></button>`,
      )
      .join('');

    swatchGrid.querySelectorAll('.vf-swatch-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.layerId;
        highlightedId = highlightedId === id ? null : id;
        callbacks.onHighlightLayer(highlightedId);
        render(layers);
      });
    });

    // 2. Render interactive layer rows (top-most layer first in UI list)
    const displayLayers = [...layers].reverse();
    layerList.innerHTML = displayLayers
      .map((l) => {
        const isSelected = selectedIds.has(l.id);
        const isHl = highlightedId === l.id;
        return `
          <div class="vf-layer-row ${isHl ? 'is-highlighted' : ''} ${!l.visible ? 'is-hidden' : ''}" data-layer-id="${escapeHtml(l.id)}" role="listitem">
            <input type="checkbox" class="vf-layer-select" ${isSelected ? 'checked' : ''} aria-label="Select ${escapeHtml(l.name)} for merge" />
            <label class="vf-color-well" title="Change colour for ${escapeHtml(l.name)}">
              <input type="color" class="vf-color-input" value="${escapeHtml(l.color)}" aria-label="Colour for ${escapeHtml(l.name)}" />
              <span class="vf-color-dot" style="background:${escapeHtml(l.color)}"></span>
            </label>
            <div class="vf-layer-meta">
              <input type="text" class="vf-layer-name" value="${escapeHtml(l.name)}" aria-label="Rename layer" />
              <span class="vf-layer-sub">${l.pathCount} ${l.pathCount === 1 ? 'path' : 'paths'} · ${l.color}</span>
            </div>
            <div class="vf-layer-actions">
              <button type="button" class="vf-act-btn" data-act="toggle" title="${l.visible ? 'Hide layer' : 'Show layer'}">${l.visible ? '👁' : '🚫'}</button>
              ${l.shapes.length > 1 ? `<button type="button" class="vf-act-btn" data-act="split" title="Split layer into separate shapes">✂</button>` : ''}
              <button type="button" class="vf-act-btn" data-act="export" title="Export this colour layer as SVG">⬇</button>
              <button type="button" class="vf-act-btn vf-act-danger" data-act="delete" title="Delete layer">×</button>
            </div>
          </div>
        `;
      })
      .join('');

    layerList.querySelectorAll('.vf-layer-row').forEach((row) => {
      const id = row.dataset.layerId;

      row.querySelector('.vf-layer-select').addEventListener('change', (e) => {
        if (e.target.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        mergeBtn.disabled = selectedIds.size < 2;
      });

      const colorInput = row.querySelector('.vf-color-input');
      colorInput.addEventListener('input', (e) => {
        const hex = e.target.value.toUpperCase();
        row.querySelector('.vf-color-dot').style.background = hex;
        callbacks.onRecolorLayer(id, hex, false);
      });
      colorInput.addEventListener('change', (e) => {
        const hex = e.target.value.toUpperCase();
        callbacks.onRecolorLayer(id, hex, true);
      });

      const nameInput = row.querySelector('.vf-layer-name');
      nameInput.addEventListener('change', (e) => {
        const nextName = e.target.value.trim();
        if (nextName) callbacks.onRenameLayer(id, nextName);
      });

      row.querySelectorAll('.vf-act-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const act = btn.dataset.act;
          if (act === 'toggle') callbacks.onToggleLayer(id);
          else if (act === 'delete') callbacks.onDeleteLayer(id);
          else if (act === 'split') callbacks.onSplitLayer(id);
          else if (act === 'export') callbacks.onExportSingleLayer(id);
        });
      });

      row.addEventListener('mouseenter', () => {
        if (!highlightedId) callbacks.onHighlightLayer(id);
      });
      row.addEventListener('mouseleave', () => {
        if (!highlightedId) callbacks.onHighlightLayer(null);
      });
    });
  }

  return {
    render,
    clearSelection() {
      selectedIds.clear();
      highlightedId = null;
      callbacks.onHighlightLayer(null);
    },
  };
}
