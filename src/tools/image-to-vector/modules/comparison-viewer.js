/**
 * Merch-Studio-Styled Comparison Viewer for VectorForge.
 *
 * Mounts across Bay 1 (Hero Vector SVG / Enhanced Image / Split Slider stage) and Bay 2 (Source Artwork stage):
 * - Default mode ('two-up'): Bay 1 displays AFTER output (Vector SVG or Enhanced/AI Raster),
 *   Bay 2 displays BEFORE · ORIGINAL with synchronized pan & wheel zoom.
 * - Split Slider mode ('split'): Bay 1 switches to an interactive Before / After drag slider.
 * - Includes in-viewport busy spinner overlay (for AI generation & FSR upscaling) and error banner.
 */

export function createComparisonViewer(stageHostEl, beforeHostEl) {
  let state = {
    mode: 'two-up', // 'two-up' | 'split'
    splitPos: 50,
    zoom: 1,
    panX: 0,
    panY: 0,
    checker: 'dark', // 'dark' | 'light' | 'solid'
    originalUrl: null,
    svgText: null,
    rasterUrl: null,
    afterTag: 'After · SVG',
    customTitle: null,
    width: 0,
    height: 0,
    highlightLayerId: null,
  };

  // CENTER STAGE: Hero Vector SVG / Enhanced Output + Split Slider Stage
  stageHostEl.innerHTML = `
    <div class="vf-hero-stage-shell">
      <!-- Top-Center Floating Viewport Toolbar (.ab-wb__vbar) -->
      <div class="ab-wb__vbar vf-stage-dock" role="toolbar" aria-label="Viewport display and zoom controls">
        <button type="button" class="ab-wb__vbtn vf-dock-btn is-active" data-mode="two-up" title="Side-by-side Before and After viewports">2-Up</button>
        <button type="button" class="ab-wb__vbtn vf-dock-btn" data-mode="split" title="Interactive Before / After split slider">Split</button>
        <span class="ab-wb__vsep vf-dock-sep" aria-hidden="true"></span>
        <button type="button" class="ab-wb__vbtn ab-wb__vbtn--emerald vf-dock-btn" data-action="checker" title="Cycle transparency grid (Dark / Light / Solid)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-xs" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          <span class="vf-grid-label">Grid</span>
        </button>
        <span class="ab-wb__vsep vf-dock-sep" aria-hidden="true"></span>
        <button type="button" class="ab-wb__vbtn vf-dock-btn vf-dock-icon" data-action="zoom-out" title="Zoom out">−</button>
        <span class="ab-wb__val-badge vf-zoom-readout">100%</span>
        <button type="button" class="ab-wb__vbtn vf-dock-btn vf-dock-icon" data-action="zoom-in" title="Zoom in">+</button>
        <button type="button" class="ab-wb__vbtn vf-dock-btn" data-action="zoom-fit" title="Fit to viewport">Fit</button>
        <span class="ab-wb__vsep vf-dock-sep" aria-hidden="true"></span>
        <button type="button" class="ab-wb__vbtn ab-wb__vbtn--amber vf-dock-btn vf-dock-svg" data-export="svg" disabled title="Download validated editable SVG">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-xs" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span>SVG</span>
        </button>
      </div>

      <!-- In-Viewport Busy Overlay (shown during FSR Upscaling & heavy passes) -->
      <div class="vf-vp-busy" hidden aria-live="polite">
        <div class="vf-busy-card">
          <span class="vf-spinner" aria-hidden="true"></span>
          <span class="vf-busy-label">Processing…</span>
        </div>
      </div>

      <!-- In-Viewport Error Notice -->
      <div class="vf-vp-error" hidden role="alert">
        <div class="vf-error-card">
          <span class="vf-error-title">Conversion Notice</span>
          <p class="vf-error-msg"></p>
        </div>
      </div>

      <!-- 2-UP OUTPUT VIEW -->
      <div class="vf-vp-stage vf-hero-stage vf-checker-dark" data-pan-stage="after" tabindex="0" aria-label="After output viewport">
        <div class="vf-vp-empty vf-after-empty">
          <span class="vf-empty-badge">AFTER · OUTPUT</span>
          <p>Editable vector paths or enhanced artwork will appear here</p>
        </div>
        <div class="vf-vp-canvas vf-after-canvas" hidden>
          <div class="vf-pan-layer">
            <div class="vf-after-svg vf-vector-slot"></div>
            <img class="vf-after-img" alt="Processed output image" draggable="false" hidden />
          </div>
        </div>
      </div>

      <!-- SPLIT SLIDER VIEW (in-place inside center stage) -->
      <div class="vf-vp-stage vf-hero-stage vf-split-stage vf-checker-dark" data-pan-stage="split" tabindex="0" hidden aria-label="Before and after split comparison viewport">
        <div class="vf-vp-canvas vf-split-canvas">
          <div class="vf-pan-layer">
            <div class="vf-art-frame">
              <img class="vf-original-img" alt="Original raster image" draggable="false" />
              <div class="vf-vector-clip">
                <div class="vf-split-svg"></div>
                <img class="vf-split-after-img" alt="Processed after image" draggable="false" hidden />
              </div>
              <div
                class="vf-split-handle"
                role="slider"
                aria-label="Before and after comparison slider"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow="50"
                tabindex="0"
              >
                <div class="vf-split-line"></div>
                <div class="vf-split-knob">⇆</div>
              </div>
              <span class="vf-corner-tag vf-tag-before">Before</span>
              <span class="vf-corner-tag vf-tag-after">After · SVG</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom-Center Floating Telemetry Pill (.ab-wb__vfoot) -->
      <div class="ab-wb__vfoot vf-hud-foot">
        <span class="ab-wb__vfoot-brand">ASSETBENCH</span>
        <span class="ab-wb__val-badge vf-hud-title">Editable Vector SVG</span>
        <span class="vf-hud-meta">
          <span class="vf-hud-amber" data-hud="layers">—</span>
          <span class="vf-hud-sep">·</span>
          <span data-hud="paths">— paths</span>
          <span class="vf-hud-sep">·</span>
          <span data-hud="size">—</span>
        </span>
        <span class="ab-wb__vfoot-hint vf-hud-hint">Drag pan · Scroll zoom</span>
        <span class="vf-valid-badge" data-valid="idle">Idle</span>
      </div>
    </div>
  `;

  // BAY 2: Source / Before Viewport
  beforeHostEl.innerHTML = `
    <div class="vf-before-frame vf-vp-before">
      <div class="vf-vp-stage vf-before-stage vf-checker-dark" data-pan-stage="before" tabindex="0" aria-label="Before original image viewport">
        <span class="vf-corner-tag vf-tag-before">Before · Original</span>
        <div class="vf-vp-empty vf-before-empty">
          <span class="vf-empty-badge">BEFORE</span>
          <p>Drop PNG, JPG or WebP here<br/>or pick a sample above</p>
        </div>
        <div class="vf-vp-canvas vf-before-canvas" hidden>
          <div class="vf-pan-layer">
            <img class="vf-before-img" alt="Original raster image" draggable="false" />
          </div>
        </div>
      </div>
    </div>
  `;

  const hudTitle = stageHostEl.querySelector('.vf-hud-title');
  const hudHint = stageHostEl.querySelector('.vf-hud-hint');
  const gridLabel = stageHostEl.querySelector('.vf-grid-label');
  const busyEl = stageHostEl.querySelector('.vf-vp-busy');
  const busyLabel = stageHostEl.querySelector('.vf-busy-label');
  const errorEl = stageHostEl.querySelector('.vf-vp-error');
  const errorMsg = stageHostEl.querySelector('.vf-error-msg');
  const afterTagEl = stageHostEl.querySelector('.vf-tag-after');

  const afterStageEl = stageHostEl.querySelector('[data-pan-stage="after"]');
  const splitStageEl = stageHostEl.querySelector('[data-pan-stage="split"]');
  const afterEmpty = stageHostEl.querySelector('.vf-after-empty');
  const afterCanvas = stageHostEl.querySelector('.vf-after-canvas');
  const afterSvgSlot = stageHostEl.querySelector('.vf-after-svg');
  const afterImgEl = stageHostEl.querySelector('.vf-after-img');

  const splitOrigImg = stageHostEl.querySelector('.vf-original-img');
  const splitVectorClip = stageHostEl.querySelector('.vf-vector-clip');
  const splitSvgSlot = stageHostEl.querySelector('.vf-split-svg');
  const splitAfterImg = stageHostEl.querySelector('.vf-split-after-img');
  const splitHandle = stageHostEl.querySelector('.vf-split-handle');
  const artFrame = stageHostEl.querySelector('.vf-art-frame');

  const beforeEmpty = beforeHostEl.querySelector('.vf-before-empty');
  const beforeCanvas = beforeHostEl.querySelector('.vf-before-canvas');
  const beforeImg = beforeHostEl.querySelector('.vf-before-img');

  const panLayers = [
    ...stageHostEl.querySelectorAll('.vf-pan-layer'),
    ...beforeHostEl.querySelectorAll('.vf-pan-layer'),
  ];
  const stages = [
    ...stageHostEl.querySelectorAll('.vf-vp-stage'),
    ...beforeHostEl.querySelectorAll('.vf-vp-stage'),
  ];
  const zoomReadout = stageHostEl.querySelector('.vf-zoom-readout');

  function applyTransform() {
    const t = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    panLayers.forEach((el) => {
      el.style.transform = t;
    });
    if (zoomReadout) zoomReadout.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function applyModeAndSplit() {
    const isSplit = state.mode === 'split';
    afterStageEl.hidden = isSplit;
    splitStageEl.hidden = !isSplit;

    hudTitle.textContent = state.customTitle || (isSplit ? 'Before / After Split' : 'Editable Vector SVG');
    hudHint.textContent = isSplit ? 'Drag divider · Scroll zoom' : 'Drag pan · Scroll zoom';
    if (afterTagEl) afterTagEl.textContent = state.afterTag;

    stageHostEl.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
    });

    splitVectorClip.style.clipPath = `inset(0 0 0 ${state.splitPos}%)`;
    splitHandle.style.left = `${state.splitPos}%`;
    splitHandle.setAttribute('aria-valuenow', String(Math.round(state.splitPos)));
  }

  function applyLayerHighlight() {
    for (const slot of [afterSvgSlot, splitSvgSlot]) {
      slot.querySelectorAll('g[data-layer-id]').forEach((g) => {
        if (!state.highlightLayerId) {
          g.style.opacity = '';
        } else {
          g.style.opacity = g.getAttribute('data-layer-id') === state.highlightLayerId ? '1' : '0.16';
        }
      });
    }
  }

  function applyChecker(mode) {
    state.checker = mode;
    stages.forEach((st) => {
      st.classList.remove('vf-checker-dark', 'vf-checker-light', 'vf-checker-solid');
      st.classList.add(`vf-checker-${mode}`);
    });
    if (gridLabel) {
      gridLabel.textContent = mode === 'dark' ? 'Grid' : mode === 'light' ? 'Light' : 'Solid';
    }
  }

  function fitToStage() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    applyTransform();
  }

  // Mode buttons
  stageHostEl.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      applyModeAndSplit();
    });
  });

  // Zoom & checker actions
  stageHostEl.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'zoom-in') {
        state.zoom = Math.min(8, state.zoom * 1.25);
        applyTransform();
      } else if (action === 'zoom-out') {
        state.zoom = Math.max(0.25, state.zoom / 1.25);
        applyTransform();
      } else if (action === 'zoom-fit') {
        fitToStage();
      } else if (action === 'checker') {
        const order = ['dark', 'light', 'solid'];
        const next = order[(order.indexOf(state.checker) + 1) % order.length];
        applyChecker(next);
      }
    });
  });

  // Synchronized wheel zoom & drag pan across BOTH Before & After viewports
  let panning = false;
  let panStartX = 0;
  let panStartY = 0;
  let origPanX = 0;
  let origPanY = 0;
  let draggingSplit = false;

  stages.forEach((stage) => {
    stage.addEventListener(
      'wheel',
      (e) => {
        if (!state.originalUrl) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        state.zoom = Math.max(0.25, Math.min(10, state.zoom * factor));
        applyTransform();
      },
      { passive: false },
    );

    stage.addEventListener('pointerdown', (e) => {
      if (!state.originalUrl || draggingSplit || e.target.closest('.vf-split-handle, .vf-stage-dock, .vf-hud-foot')) return;
      panning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      origPanX = state.panX;
      origPanY = state.panY;
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('is-panning');
    });

    stage.addEventListener('pointermove', (e) => {
      if (!panning) return;
      state.panX = origPanX + (e.clientX - panStartX);
      state.panY = origPanY + (e.clientY - panStartY);
      applyTransform();
    });

    stage.addEventListener('pointerup', () => {
      panning = false;
      stage.classList.remove('is-panning');
    });

    stage.addEventListener('pointercancel', () => {
      panning = false;
      stage.classList.remove('is-panning');
    });
  });

  // Split handle drag
  function updateSplitFromClientX(clientX) {
    const rect = artFrame.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    state.splitPos = Math.max(0, Math.min(100, pct));
    applyModeAndSplit();
  }

  splitHandle.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    draggingSplit = true;
    splitHandle.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  });
  splitHandle.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    updateSplitFromClientX(e.clientX);
  });
  splitHandle.addEventListener('pointerup', () => {
    draggingSplit = false;
  });
  splitHandle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      state.splitPos = Math.max(0, state.splitPos - 5);
      applyModeAndSplit();
    } else if (e.key === 'ArrowRight') {
      state.splitPos = Math.min(100, state.splitPos + 5);
      applyModeAndSplit();
    }
  });

  return {
    setOriginal(previewUrl, width, height) {
      state.originalUrl = previewUrl;
      state.width = width;
      state.height = height;
      beforeEmpty.hidden = true;
      beforeCanvas.hidden = false;
      beforeImg.src = previewUrl;
      splitOrigImg.src = previewUrl;
      fitToStage();
      applyModeAndSplit();
    },

    setSvg(svgText) {
      state.svgText = svgText;
      state.rasterUrl = null;
      state.afterTag = 'After · SVG';
      const hasSvg = Boolean(svgText && svgText.trim());
      afterEmpty.hidden = hasSvg;
      afterCanvas.hidden = !hasSvg;

      afterImgEl.hidden = true;
      afterImgEl.removeAttribute('src');
      splitAfterImg.hidden = true;
      splitAfterImg.removeAttribute('src');

      afterSvgSlot.hidden = false;
      splitSvgSlot.hidden = false;
      afterSvgSlot.innerHTML = svgText || '';
      splitSvgSlot.innerHTML = svgText || '';

      [afterSvgSlot, splitSvgSlot].forEach((slot) => {
        const svgEl = slot.querySelector('svg');
        if (svgEl) {
          svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
          svgEl.style.width = '100%';
          svgEl.style.height = '100%';
          svgEl.style.maxWidth = '100%';
          svgEl.style.maxHeight = '100%';
          svgEl.style.display = 'block';
        }
      });
      if (hasSvg) errorEl.hidden = true;
      applyLayerHighlight();
      applyModeAndSplit();
    },

    setRasterOutput(dataUrl, tag = 'After · Enhanced') {
      state.rasterUrl = dataUrl;
      state.svgText = null;
      state.afterTag = tag;
      const hasImg = Boolean(dataUrl);
      afterEmpty.hidden = hasImg;
      afterCanvas.hidden = !hasImg;

      afterSvgSlot.hidden = true;
      afterSvgSlot.innerHTML = '';
      splitSvgSlot.hidden = true;
      splitSvgSlot.innerHTML = '';

      afterImgEl.hidden = !hasImg;
      splitAfterImg.hidden = !hasImg;
      if (hasImg) {
        afterImgEl.src = dataUrl;
        splitAfterImg.src = dataUrl;
        errorEl.hidden = true;
      } else {
        afterImgEl.removeAttribute('src');
        splitAfterImg.removeAttribute('src');
      }
      applyModeAndSplit();
    },

    setHudTitle(title) {
      state.customTitle = title || null;
      hudTitle.textContent = state.customTitle || (state.mode === 'split' ? 'Before / After Split' : 'Editable Vector SVG');
    },

    setBusyOverlay(visible, message = 'Processing…') {
      busyEl.hidden = !visible;
      if (busyLabel) busyLabel.textContent = message;
      if (visible) errorEl.hidden = true;
    },

    setErrorOverlay(message) {
      if (!message) {
        errorEl.hidden = true;
        return;
      }
      busyEl.hidden = true;
      errorEl.hidden = false;
      if (errorMsg) errorMsg.textContent = message;
    },

    setHighlightLayer(layerId) {
      state.highlightLayerId = layerId;
      applyLayerHighlight();
    },

    setMode(mode) {
      state.mode = mode;
      applyModeAndSplit();
    },

    setSplitPos(pct) {
      state.splitPos = Math.max(0, Math.min(100, pct));
      applyModeAndSplit();
    },

    setChecker(mode) {
      if (!['dark', 'light', 'solid'].includes(mode)) return;
      applyChecker(mode);
    },

    resetView: fitToStage,
  };
}
