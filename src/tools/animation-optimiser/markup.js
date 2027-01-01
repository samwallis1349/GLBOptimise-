import { PRESETS, FRAME_RATES, DEFAULT_PRESET } from './config/presets.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

const ICON = (paths, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${paths}</svg>`;

export function animationOptimiserMarkup() {
  const presets = Object.values(PRESETS);

  return `
    <div class="ao-page ab-wb" id="ao-workbench">
      ${wbHeader({
        title: 'ANIMATION COMPRESSOR',
        subtitle: 'ASSETBENCH.CO.UK · PRUNE · RESAMPLE · A/B COMPARE · EXPORT',
        actionId: 'ao-header-export',
        actionLabel: 'Export GLB',
        statusId: 'ao-header-status',
        statusText: 'Lossless & Tolerance · Browser-only',
        disabled: true,
      })}

      ${wbPipeline([
        { num: 1, label: 'Load GLB', active: true, attrs: 'data-wb-step="load"' },
        { num: 2, label: 'Preset & FPS', attrs: 'data-wb-step="settings"' },
        { num: 3, label: 'Optimise Keys', attrs: 'data-wb-step="run"' },
        { num: 4, label: 'A/B Compare', attrs: 'data-wb-step="compare"' },
        { num: 5, label: 'Export GLB', attrs: 'data-wb-step="export"' },
      ], 'Animation Compressor pipeline')}

      <div class="ab-wb__notice hidden" id="ao-notice" role="alert">
        ${wbIcon(WB_ICONS.alert)}
        <span id="ao-notice-text"></span>
        <button type="button" class="ab-wb__notice-close" id="ao-notice-close" aria-label="Dismiss">
          ${wbIcon(WB_ICONS.close)}
        </button>
      </div>

      <div class="ab-wb__body">
        <!-- ======================== LEFT RAIL ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll">
          <div class="ab-wb__card">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Source Asset GLB</span>
              <span class="ab-wb__check-badge" id="ao-file-check" hidden>${wbIcon(WB_ICONS.check)}</span>
            </div>
            <div class="ab-wb__file-row">
              <div class="ab-wb__file-thumb" id="ao-file-thumb">${wbIcon(WB_ICONS.box)}</div>
              <div class="ab-wb__file-meta">
                <span class="ab-wb__file-name" id="ao-file-name">No model loaded</span>
                <span class="ab-wb__file-sub" id="ao-file-sub">Drop animated GLB / glTF</span>
              </div>
            </div>
            <div class="ab-wb__btn-row">
              <button class="ab-wb__btn" id="ao-upload" type="button">${wbIcon(WB_ICONS.upload)} Load GLB</button>
              <button class="ab-wb__btn" id="ao-reset-top" type="button">${wbIcon(WB_ICONS.reset)} Reset</button>
            </div>
            <input type="file" id="ao-file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" class="visually-hidden" />
          </div>

          <div class="ab-wb__card ab-wb__card--amber" id="ao-tools-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sparkles)} Optimiser Tools</span>
            </div>

            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg ao-run-btn" id="ao-run" type="button" disabled>
              ${ICON('<path d="M3 15c3 0 3-8 6-8s3 8 6 8 3-8 6-8"/>')}
              <span id="ao-run-label">Optimise animations</span>
            </button>

            <div class="ab-wb__progress hidden" id="ao-progress">
              <div class="ab-wb__progress-track"><div class="ab-wb__progress-fill" id="ao-progress-fill" style="width:0%"></div></div>
              <div class="ab-wb__progress-label">
                <span id="ao-progress-stage">Working</span>
                <span id="ao-progress-pct">0%</span>
              </div>
            </div>

            <div class="ao-preset-group" role="radiogroup" aria-label="Reduction strength">
              ${presets
                .map(
                  (preset) => `
                <button class="ab-wb__chip ao-preset${preset.id === DEFAULT_PRESET ? ' is-active' : ''}"
                        type="button" data-preset="${preset.id}" role="radio"
                        aria-checked="${preset.id === DEFAULT_PRESET}">
                  <span class="ao-preset-label">${preset.label}</span>
                  <span class="ab-wb__chip-sub ao-preset-desc">${preset.description}</span>
                </button>`
                )
                .join('')}
            </div>

            <div class="ab-wb__kv-list">
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Original Keys</span>
                <span class="ab-wb__kv-v" id="ao-before-keys">—</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Clips</span>
                <span class="ab-wb__kv-v ab-wb__kv-v--amber" id="ao-before-clips">—</span>
              </div>
              <div class="ab-wb__kv">
                <span class="ab-wb__kv-k">Channels</span>
                <span class="ab-wb__kv-v" id="ao-before-channels">—</span>
              </div>
            </div>
          </div>

          <div class="ab-wb__card hidden" id="ao-check-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Model Check</span>
            </div>
            <ul class="ao-check-list" id="ao-check-list"></ul>
          </div>
        </aside>

        <!-- ======================== CENTER 3D VIEWPORT ======================== -->
        <main class="ab-wb__stage ao-stage-panel"
              data-layout-editable data-layout-lock-children
              data-layout-id="ao-stage-panel" data-layout-name="Animation Compressor Viewport">
          <div class="ab-wb__drop ao-dropzone" id="ao-dropzone" tabindex="0" role="button" aria-label="Upload an animated 3D model">
            ${wbIcon(WB_ICONS.upload)}
            <p class="ab-wb__drop-title">Drag &amp; drop your animated 3D model</p>
            <p class="ab-wb__drop-sub">Accepts GLB · glTF · Redundant keyframe pruning &amp; A/B playback · Max 500MB</p>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--lg" id="ao-choose" type="button">
              ${wbIcon(WB_ICONS.upload)} Choose 3D File
            </button>
          </div>

          <div class="ao-stage hidden" id="ao-stage">
            <!-- Top Floating Viewport Toolbar -->
            <div class="ab-wb__vbar">
              <div class="ao-ab" id="ao-ab" role="group" aria-label="Compare original and optimised">
                <button class="ab-wb__vbtn ao-ab-btn is-active" data-variant="original" type="button">Original</button>
                <button class="ab-wb__vbtn ao-ab-btn" data-variant="optimised" type="button" disabled>Optimised</button>
              </div>
              <span class="ab-wb__vsep"></span>
              <button class="ab-wb__vbtn ab-wb__vbtn--emerald" id="ao-grid" type="button" title="Toggle grid" aria-pressed="false">
                ${wbIcon(WB_ICONS.grid)} Grid
              </button>
              <button class="ab-wb__vbtn" id="ao-reset-cam" type="button" title="Reset camera">
                ${wbIcon(WB_ICONS.reset)} Reset View
              </button>
            </div>

            <!-- Compact Floating HUD -->
            <div class="ao-hud" id="ao-hud">
              <div class="ao-hud-title">KEYFRAMES</div>
              <dl class="ao-hud-stats" id="ao-hud-stats"></dl>
            </div>

            <!-- Live 3D Viewport -->
            <div class="ao-viewports">
              <div class="ao-viewport" id="ao-viewport"></div>
            </div>

            <!-- Bottom Floating Transport & A/B Bar -->
            <div class="ab-wb__vfoot ao-vfoot">
              <div class="ao-transport">
                <div class="ao-transport-buttons">
                  <button class="ab-wb__vbtn ao-icon-btn" id="ao-prev-clip" type="button" title="Previous clip">
                    ${ICON('<path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/>')}
                  </button>
                  <button class="ab-wb__vbtn ao-icon-btn ao-play-btn" id="ao-play" type="button" title="Play / pause" aria-pressed="false">
                    <span id="ao-play-icon">${ICON('<path d="M6 4v16l14-8L6 4Z"/>')}</span>
                  </button>
                  <button class="ab-wb__vbtn ao-icon-btn" id="ao-next-clip" type="button" title="Next clip">
                    ${ICON('<path d="m5 4 10 8-10 8V4Z"/><path d="M19 5v14"/>')}
                  </button>
                </div>

                <input type="range" class="ao-scrub" id="ao-scrub" min="0" max="1000" value="0" step="1" aria-label="Scrub animation" />

                <div class="ao-transport-readout">
                  <span class="ao-time" id="ao-time">0.00s</span>
                  <span class="ao-time-sep">/</span>
                  <span class="ao-time ao-time-total" id="ao-duration">0.00s</span>
                </div>

                <div class="ao-transport-options">
                  <label class="ao-clip-field">
                    <span>Clip</span>
                    <select class="select ao-select" id="ao-clip-select"></select>
                  </label>
                  <label class="ao-toggle">
                    <span class="switch"><input type="checkbox" id="ao-loop" checked /><span class="switch-track"></span></span>
                    <span>Loop</span>
                  </label>
                </div>
              </div>

              <p class="ao-ab-hint" id="ao-ab-hint">
                Optimise the model to unlock the A/B toggle — swaps original &amp; optimised in place at the exact playhead.
              </p>
            </div>
          </div>
        </main>

        <!-- ======================== RIGHT INSPECTOR ======================== -->
        <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll">
          <div class="ab-wb__card" id="ao-howitworks-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} How It Works</span>
            </div>
            <ol class="ao-steps">
              <li><span class="ao-step-num">1</span><span>Drop an animated GLB or glTF file in</span></li>
              <li><span class="ao-step-num">2</span><span>Pick tolerance strength &amp; target FPS</span></li>
              <li><span class="ao-step-num">3</span><span>A/B the motion in place, then export</span></li>
            </ol>
          </div>

          <div class="ab-wb__card" id="ao-info-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} What It Does</span>
            </div>
            <ul class="ao-info-list">
              <li>Drops keyframes surviving ones can reproduce</li>
              <li>Measures error in real metres &amp; degrees</li>
              <li>Resamples over-baked clips to a target FPS</li>
              <li>Collapses channels that never move</li>
              <li>Preserves clip names, lengths &amp; rig intact</li>
            </ul>
          </div>

          <div class="ab-wb__card hidden" id="ao-settings-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Precision &amp; Sampling</span>
            </div>

            <div class="ao-field-row">
              <label class="ao-field-label" for="ao-fps">Frame rate</label>
              <select class="select ao-select" id="ao-fps">
                ${FRAME_RATES.map(
                  (rate) => `<option value="${rate.value ?? ''}">${rate.label}</option>`
                ).join('')}
              </select>
            </div>

            <button class="ab-wb__fold-btn" id="ao-adv-toggle" type="button" aria-expanded="true" aria-controls="ao-adv-body">
              <span>Advanced Passes</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>

            <div class="ao-switch-row" id="ao-adv-body">
              <label class="ao-toggle">
                <span class="switch"><input type="checkbox" id="ao-reduce" checked /><span class="switch-track"></span></span>
                <span>Remove redundant keyframes</span>
              </label>
              <label class="ao-toggle">
                <span class="switch"><input type="checkbox" id="ao-collapse" checked /><span class="switch-track"></span></span>
                <span>Collapse unchanging channels</span>
              </label>
              <label class="ao-toggle">
                <span class="switch"><input type="checkbox" id="ao-remove-empty" /><span class="switch-track"></span></span>
                <span>Remove empty clips</span>
              </label>
            </div>
          </div>

          <div class="ab-wb__card ab-wb__card--emerald hidden" id="ao-results-panel">
            <div class="ab-wb__card-head">
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.check)} Optimisation Results</span>
              <span class="ab-wb__val-badge ab-wb__kv-v--emerald" id="ao-headline-pct">—</span>
            </div>
            <div class="ao-stat-grid" id="ao-stat-grid"></div>
            <button class="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ao-download-btn" id="ao-download" type="button">
              ${wbIcon(WB_ICONS.download)} Download Optimised GLB
            </button>
            <button class="ab-wb__btn ab-wb__btn--block" id="ao-download-report" type="button">
              ${ICON('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>')}
              Download Report (JSON)
            </button>
          </div>

          <div class="ab-wb__card hidden" id="ao-breakdown-panel">
            <button class="ab-wb__fold-btn" id="ao-breakdown-toggle" type="button" aria-expanded="true" aria-controls="ao-breakdown-body">
              <span>Clip Breakdown</span>
              ${wbIcon(WB_ICONS.chevron)}
            </button>
            <div id="ao-breakdown-body">
              <div class="ao-clip-table ab-wb__scroll" id="ao-clip-table"></div>
            </div>
          </div>

          <div class="ab-wb__card hidden" id="ao-restart-panel">
            <button class="ab-wb__btn ab-wb__btn--block" id="ao-restart" type="button">
              ${wbIcon(WB_ICONS.reset)} Start Again
            </button>
          </div>
        </aside>
      </div>

      <!-- ======================== BOTTOM BAR ======================== -->
      <footer class="ab-wb__bottom">
        <div class="ab-wb__bottom-left">
          <span class="ab-wb__bottom-label">Quick Presets</span>
          <span class="ab-wb__bottom-sub" id="ao-bottom-meta">Balanced · Load a model to begin</span>
        </div>

        <div class="ab-wb__strip ab-wb__scroll" id="ao-bottom-strip">
          ${presets
            .map(
              (preset) => `
            <button type="button" class="ab-wb__strip-card${preset.id === DEFAULT_PRESET ? ' is-active' : ''}" data-bottom-preset="${preset.id}">
              <span class="ab-wb__strip-title">${preset.label}</span>
              <span class="ab-wb__strip-meta">${preset.rotationDegrees}° rot · ${(preset.positionTolerance * 1000).toFixed(preset.positionTolerance < 0.0001 ? 2 : 1)}mm</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="ab-wb__bottom-right">
          <div class="ab-wb__ready-stack">
            <button class="ab-wb__btn ab-wb__btn--amber" id="ao-bottom-export" type="button" disabled>
              ${wbIcon(WB_ICONS.download)} Export GLB
            </button>
            <span class="ab-wb__ready-tag" id="ao-bottom-ready">Load a model to begin</span>
          </div>
        </div>
      </footer>
    </div>
  `;
}
