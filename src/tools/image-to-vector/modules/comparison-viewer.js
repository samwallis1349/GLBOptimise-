/**
 * Merch-Studio-Style 2-Viewport Before & After Comparison Viewer.
 *
 * Default mode: TWO synchronized viewports side by side:
 *   Left viewport  -> BEFORE · ORIGINAL (raster)
 *   Right viewport -> AFTER  · VECTOR SVG (live editable paths)
 * Also supports 1-click switch to Split Slider mode, synchronized Zoom & Pan,
 * and Checkerboard transparency backdrop toggle.
 */

export function createComparisonViewer(hostEl) {
  let state = {
    mode: 'two-up', // 'two-up' (default 2 viewports) | 'split'
    splitPos: 50,
    zoom: 1,
    panX: 0,
    panY: 0,
    checker: 'dark', // 'dark' | 'light' | 'solid'
    originalUrl: null,
    svgText: null,
    width: 0,
    height: 0,
    highlightLayerId: null,
  };

  hostEl.innerHTML = `
    <div class="vf-viewports-wrap">
      <!-- 2-VIEWPORT BEFORE & AFTER MODE (DEFAULT) -->
      <div class="vf-two-up">
        <!-- LEFT VIEWPORT: BEFORE / ORIGINAL -->
        <div class="vf-vp-card vf-vp-before">
          <div class="vf-vp-head">
            <div class="vf-vp-title">
              <span class="vf-vp-label">BEFORE · ORIGINAL</span>
              <span class="vf-vp-dims">Drop or pick sample</span>
            </div>
            <div class="vf-vp-head-actions">
              <label class="vf-pill-btn vf-upload-pill" for="vf-file-input">Upload</label>
              <button type="button" class="vf-pill-btn" data-sample="fantasy-knight">Knight</button>
              <button type="button" class="vf-pill-btn" data-sample="cartoon-fox">Fox</button>
              <button type="button" class="vf-pill-btn" data-sample="brand-logo">Logo</button>
            </div>
          </div>
          <div class="vf-vp-stage vf-checker-dark" data-pan-stage="before" tabindex="0" aria-label="Before original image viewport">
            <div class="vf-vp-empty">
              <span class="vf-empty-badge">BEFORE</span>
              <p>Drop PNG, JPG or WebP here<br/>or pick a sample above</p>
            </div>
            <div class="vf-vp-canvas" hidden>
              <div class="vf-pan-layer">
                <img class="vf-before-img" alt="Original raster image" draggable="false" />
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT VIEWPORT: AFTER / VECTOR SVG -->
        <div class="vf-vp-card vf-vp-after">
          <div class="vf-vp-head">
            <div class="vf-vp-title">
              <span class="vf-vp-label vf-vp-label-amber">AFTER · VECTOR SVG</span>
              <span class="vf-valid-badge" data-valid="idle">Idle</span>
            </div>
            <div class="vf-vp-head-actions">
              <button type="button" class="vf-pill-btn is-active" data-mode="two-up">2 Viewports</button>
              <button type="button" class="vf-pill-btn" data-mode="split">Split Slider</button>
              <button type="button" class="vf-pill-btn" data-action="checker" title="Cycle transparency grid">Grid</button>
            </div>
          </div>
          <div class="vf-vp-stage vf-checker-dark" data-pan-stage="after" tabindex="0" aria-label="After vector SVG viewport">
            <div class="vf-vp-empty vf-after-empty">
              <span class="vf-empty-badge">AFTER · SVG</span>
              <p>Editable vector paths will appear here</p>
            </div>
            <div class="vf-vp-canvas vf-after-canvas" hidden>
              <div class="vf-pan-layer">
                <div class="vf-after-svg vf-vector-slot"></div>
              </div>
            </div>

            <!-- Floating Merch-Studio-style zoom pill bar -->
            <div class="vf-float-bar">
              <button type="button" class="vf-float-btn" data-action="zoom-out" title="Zoom out">−</button>
              <span class="vf-zoom-readout">100%</span>
              <button type="button" class="vf-float-btn" data-action="zoom-in" title="Zoom in">+</button>
              <button type="button" class="vf-float-btn" data-action="zoom-fit" title="Fit to viewport">Fit</button>
            </div>
          </div>
        </div>
      </div>

      <!-- SPLIT SLIDER MODE (OPTIONAL 1-CLICK TOGGLE) -->
      <div class="vf-split-card vf-vp-card" hidden>
        <div class="vf-vp-head">
          <div class="vf-vp-title">
            <span class="vf-vp-label vf-vp-label-amber">BEFORE / AFTER SPLIT SLIDER</span>
          </div>
          <div class="vf-vp-head-actions">
            <button type="button" class="vf-pill-btn" data-mode="two-up">2 Viewports</button>
            <button type="button" class="vf-pill-btn is-active" data-mode="split">Split Slider</button>
            <button type="button" class="vf-pill-btn" data-action="checker">Grid</button>
          </div>
        </div>
        <div class="vf-vp-stage vf-checker-dark" data-pan-stage="split" tabindex="0">
          <div class="vf-pan-layer">
            <div class="vf-art-frame">
              <img class="vf-original-img" alt="Original raster image" draggable="false" />
              <div class="vf-vector-clip">
                <div class="vf-split-svg"></div>
              </div>
              <div class="vf-split-handle" role="slider" aria-label="Before and after comparison slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" tabindex="0">
                <div class="vf-split-line"></div>
                <div class="vf-split-knob">⇆</div>
              </div>
              <span class="vf-corner-tag vf-tag-before">Before</span>
              <span class="vf-corner-tag vf-tag-after">After · SVG</span>
            </div>
          </div>
          <div class="vf-float-bar">
            <button type="button" class="vf-float-btn" data-action="zoom-out">−</button>
            <span class="vf-zoom-readout-split">100%</span>
            <button type="button" class="vf-float-btn" data-action="zoom-in">+</button>
            <button type="button" class="vf-float-btn" data-action="zoom-fit">Fit</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const twoUpEl = hostEl.querySelector('.vf-two-up');
  const splitCardEl = hostEl.querySelector('.vf-split-card');
  const vpDimsEl = hostEl.querySelector('.vf-vp-dims');

  const beforeEmpty = hostEl.querySelector('.vf-vp-before .vf-vp-empty');
  const beforeCanvas = hostEl.querySelector('.vf-vp-before .vf-vp-canvas');
  const beforeImg = hostEl.querySelector('.vf-before-img');

  const afterEmpty = hostEl.querySelector('.vf-after-empty');
  const afterCanvas = hostEl.querySelector('.vf-after-canvas');
  const afterSvgSlot = hostEl.querySelector('.vf-after-svg');

  const splitOrigImg = hostEl.querySelector('.vf-original-img');
  const splitVectorClip = hostEl.querySelector('.vf-vector-clip');
  const splitSvgSlot = hostEl.querySelector('.vf-split-svg');
  const splitHandle = hostEl.querySelector('.vf-split-handle');
  const artFrame = hostEl.querySelector('.vf-art-frame');

  const panLayers = [...hostEl.querySelectorAll('.vf-pan-layer')];
  const stages = [...hostEl.querySelectorAll('.vf-vp-stage')];
  const zoomReadouts = [
    hostEl.querySelector('.vf-zoom-readout'),
    hostEl.querySelector('.vf-zoom-readout-split'),
  ];

  function applyTransform() {
    const t = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    panLayers.forEach((el) => {
      el.style.transform = t;
    });
    const pct = `${Math.round(state.zoom * 100)}%`;
    zoomReadouts.forEach((el) => {
      if (el) el.textContent = pct;
    });
  }

  function applyModeAndSplit() {
    const isSplit = state.mode === 'split';
    twoUpEl.hidden = isSplit;
    splitCardEl.hidden = !isSplit;

    hostEl.querySelectorAll('[data-mode]').forEach((btn) => {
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

  function fitToStage() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    applyTransform();
  }

  // Mode buttons
  hostEl.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      applyModeAndSplit();
    });
  });

  // Zoom & checker actions
  hostEl.querySelectorAll('[data-action]').forEach((btn) => {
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
        state.checker = next;
        stages.forEach((st) => {
          st.classList.remove('vf-checker-dark', 'vf-checker-light', 'vf-checker-solid');
          st.classList.add(`vf-checker-${next}`);
        });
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
      if (!state.originalUrl || draggingSplit || e.target.closest('.vf-split-handle, .vf-float-bar')) return;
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
      vpDimsEl.textContent = `${width} × ${height} px`;
      beforeEmpty.hidden = true;
      beforeCanvas.hidden = false;
      beforeImg.src = previewUrl;
      splitOrigImg.src = previewUrl;
      fitToStage();
      applyModeAndSplit();
    },

    setSvg(svgText) {
      state.svgText = svgText;
      const hasSvg = Boolean(svgText && svgText.trim());
      afterEmpty.hidden = hasSvg;
      afterCanvas.hidden = !hasSvg;
      afterSvgSlot.innerHTML = svgText || '';
      splitSvgSlot.innerHTML = svgText || '';

      [afterSvgSlot, splitSvgSlot].forEach((slot) => {
        const svgEl = slot.querySelector('svg');
        if (svgEl) {
          svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
          svgEl.style.width = '100%';
          svgEl.style.height = '100%';
          svgEl.style.display = 'block';
        }
      });
      applyLayerHighlight();
      applyModeAndSplit();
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

    resetView: fitToStage,
  };
}
