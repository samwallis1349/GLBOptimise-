import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

export function animationInspectorMarkup() {
  return `
    <div class="ai-page ab-wb" id="ai-workbench">
      ${wbHeader({
        title: 'GLB & FBX ANIMATION VIEWER',
        subtitle: 'ASSETBENCH.CO.UK · CLIPS · PLAYBACK · CURVES · LOOP CHECKS',
        actionId: 'ai-header-open',
        actionLabel: 'Load GLB',
        statusId: 'ai-header-status',
        statusText: 'Clips & Keyframe Curves · Browser-only',
      })}

      ${wbPipeline(
        [
          { num: 1, label: 'Load GLB', active: true, attrs: 'data-wb-step="load"' },
          { num: 2, label: 'Select Clip', attrs: 'data-wb-step="clips"' },
          { num: 3, label: 'Playback & Scrub', attrs: 'data-wb-step="playback"' },
          { num: 4, label: 'Curve Editor', attrs: 'data-wb-step="curves"' },
          { num: 5, label: 'Export Report', attrs: 'data-wb-step="export"' },
        ],
        'GLB & FBX Animation Viewer pipeline'
      )}

      <div class="ab-wb__notice hidden" id="ai-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="ai-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="ai-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Asset GLB</span>
              <span class="ab-wb__check-badge" id="ai-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="ai-file-thumb">${wbIcon(WB_ICONS.play)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="ai-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="ai-file-sub">Drop animated GLB / GLTF</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="ai-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="ai-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="ai-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="ai-howitworks-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} How It Works</span>
            </div>
            <ol class="ai-steps">
              <li><span class="ai-step-num">1</span><span>Drop an animated GLB or GLTF file in</span></li>
              <li><span class="ai-step-num">2</span><span>Pick a clip and play or scrub it live in 3D</span></li>
              <li><span class="ai-step-num">3</span><span>Inspect channel curves, clip telemetry &amp; loop checks</span></li>
            </ol>
          </div>

          <div class="ab-wb__card ab-wb__card--amber hidden" id="ai-clips-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.play)} Animation List</span>
              <span class="ab-wb__val-badge ai-panel-count" id="ai-clip-count">0 clips</span>
            </div>
            <div class="ai-clip-list ab-wb__scroll" id="ai-clip-list"></div>
          </div>

          <div class="ab-wb__card hidden" id="ai-actions-panel">
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block" id="ai-download-report" type="button">
              ${wbIcon(WB_ICONS.download)} Download Report (JSON)
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="ai-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage ai-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="ai-stage-panel" data-layout-name="GLB & FBX Animation Viewer Viewport">
          <div class="ab-wb__drop ai-dropzone" id="ai-dropzone" tabindex="0" role="button" aria-label="Upload an animated 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your animated 3D model</p>
            <p class="ab-wb__drop-sub">Accepts .glb · .gltf · Max 500MB · Runs locally in your browser</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="ai-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="ai-stage hidden" id="ai-stage">
            <!-- Top Floating Viewport Toolbar -->
            <div class="ab-wb__vbar">
              <label class="ai-toggle">
                <span class="switch"><input type="checkbox" id="ai-loop" checked /><span class="switch-track"></span></span>
                <span>Loop</span>
              </label>
              <span class="ab-wb__vsep"></span>
              <label class="ai-speed-field">
                <span>Speed</span>
                <select class="ai-select" id="ai-speed" aria-label="Playback speed">
                  <option value="0.1">0.1x</option>
                  <option value="0.25">0.25x</option>
                  <option value="0.5">0.5x</option>
                  <option value="1" selected>1x</option>
                  <option value="2">2x</option>
                </select>
              </label>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="ai-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="ai-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <!-- Live 3D Viewport + Corner Playback HUD -->
            <div class="ai-viewports">
              <div class="ai-viewport" id="ai-viewport">
                <div class="ai-viewport-tag" id="ai-viewport-tag">Animation preview</div>
              </div>
              <div class="ai-hud" id="ai-hud">
                <div class="ai-hud-title">PLAYBACK</div>
                <dl class="ai-hud-stats" id="ai-hud-stats"></dl>
              </div>
            </div>

            <!-- Bottom Floating Transport / Scrubber Bar -->
            <div class="ab-wb__vfoot ai-transport">
              <div class="ai-transport-buttons">
                <button class="ab-wb__vbtn ai-icon-btn" id="ai-prev-clip" type="button" title="Previous clip">
                  ${wbIcon('<path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/>')}
                </button>
                <button class="ab-wb__vbtn ai-icon-btn" id="ai-step-back" type="button" title="Step back one frame">
                  ${wbIcon('<path d="m15 18-6-6 6-6"/>')}
                </button>
                <button class="ab-wb__vbtn ab-wb__vbtn--amber ai-icon-btn ai-play-btn" id="ai-play" type="button" title="Play / pause" aria-pressed="false">
                  <span id="ai-play-icon">${wbIcon('<path d="M6 4v16l14-8L6 4Z"/>')}</span>
                </button>
                <button class="ab-wb__vbtn ai-icon-btn" id="ai-step-fwd" type="button" title="Step forward one frame">
                  ${wbIcon('<path d="m9 18 6-6-6-6"/>')}
                </button>
                <button class="ab-wb__vbtn ai-icon-btn" id="ai-next-clip" type="button" title="Next clip">
                  ${wbIcon('<path d="m5 4 10 8-10 8V4Z"/><path d="M19 5v14"/>')}
                </button>
              </div>

              <input type="range" class="ai-scrub" id="ai-scrub" min="0" max="1000" value="0" step="1" aria-label="Scrub animation" />

              <div class="ai-transport-readout">
                <span class="ai-time" id="ai-time">0.00s</span>
                <span class="ai-time-sep">/</span>
                <span class="ai-time ai-time-total" id="ai-duration">0.00s</span>
                <span class="ai-fps-tag" id="ai-fps">— fps</span>
              </div>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card" id="ai-info-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.check)} What Gets Checked</span>
            </div>
            <ul class="ai-info-list">
              <li>Keyframe times increase and never go negative</li>
              <li>Sampler outputs match their keyframe counts</li>
              <li>Rotation quaternions are normalised</li>
              <li>No two channels fight over the same target</li>
              <li>Clips return to frame one, so loops don't pop</li>
              <li>Dead channels and over-baked frame rates</li>
            </ul>
          </div>

          <div class="ab-wb__card ab-wb__card--amber hidden" id="ai-curve-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Curve Editor</span>
            </div>
            <label class="ai-node-field">
              <span class="visually-hidden">Animated node</span>
              <select class="ai-select ai-node-select" id="ai-node-select"></select>
            </label>
            <div class="ai-curve-legend" id="ai-curve-legend"></div>
            <div class="ai-curve-canvas-wrap">
              <canvas id="ai-curve-canvas" class="ai-curve-canvas"></canvas>
            </div>
            <p class="ab-wb__note ai-curve-hint">
              Each channel is normalised to its own range so position and rotation stay comparable; true ranges appear beside each swatch.
            </p>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="ai-clipinfo-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Clip Info</span>
            </div>
            <dl class="ai-info-grid" id="ai-clip-info"></dl>
          </div>

          <div class="ab-wb__card hidden" id="ai-model-check">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="ai-check-list ab-wb__scroll" id="ai-check-list"></ul>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Animation Clips</span>
          <span class="ab-wb__bottom-sub" id="ai-bottom-meta">Load an animated GLB to inspect</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll" id="ai-bottom-strip">
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">3D Playback</span>
            <span class="ab-wb__strip-meta">Frame-step &amp; scrub</span>
          </div>
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">Keyframe Curves</span>
            <span class="ab-wb__strip-meta">Per-node channels</span>
          </div>
          <div class="ab-wb__strip-card" aria-disabled="true">
            <span class="ab-wb__strip-title">Loop Validation</span>
            <span class="ab-wb__strip-meta">glTF spec checks</span>
          </div>
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="ai-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export JSON
            </button>
            <span class="ab-wb__ready-tag" id="ai-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
