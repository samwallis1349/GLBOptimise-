import { ARRANGER_CONFIG, EXPORT_FORMATS, GROUND_TEXTURES, SNAP_OPTIONS } from './config.js';
import { FLOOR_DECALS, getDecalPoster } from './arranger/decals.js';
import { icon } from './arranger/icons.js';
import { wbHeader, wbPipeline, wbIcon, WB_ICONS } from '../../shared/components/StudioWorkbench.js';

const axisInputs = (group, step) => ['x', 'y', 'z'].map((axis) => `
  <label class="aa-axis aa-axis--${axis}"><span>${axis.toUpperCase()}</span><input type="number" step="${step}" data-field="${group}" data-axis="${axis}" inputmode="decimal" disabled></label>`).join('');

const toolButton = (label, iconName, attrs) => `
  <button class="aa-tool" type="button" ${attrs}>${icon(iconName)}<span>${label}</span></button>`;

const iconAction = (action, iconName, label) => `
  <button class="aa-icon-btn" type="button" data-action="${action}" title="${label}" aria-label="${label}" disabled>${icon(iconName)}</button>`;

/**
 * Asset Arranger / GLB Builder — Simple Physics 3-Column Studio Workbench (.ab-wb).
 * Preserves all Asset Arranger DOM IDs, data-* hooks, storyboard animation,
 * walk paths, decals, multi-format export, and Rapier3D physics simulation.
 */
export function GLBBuilderPage() {
  const page = document.createElement('section');
  page.className = 'aa-page ab-wb';
  page.id = 'aa-app';

  page.innerHTML = `
    ${wbHeader({
      title: '3D MODEL MERGER',
      subtitle: 'ASSETBENCH.CO.UK · GLB BUILDER · MERGER · ANIMATOR · RAPIER PHYSICS',
      actionId: 'aa-header-export',
      actionLabel: 'Export GLB',
      statusId: 'aa-header-status',
      statusText: '0 objects · 10m × 10m',
      disabled: true,
    })}

    ${wbPipeline(
      [
        { num: 1, label: 'Import', extraClass: 'aa-step', attrs: 'data-tab="import"' },
        { num: 2, label: 'Arrange', active: true, extraClass: 'aa-step', attrs: 'data-tab="arrange"' },
        { num: 3, label: 'Physics', extraClass: 'aa-step', attrs: 'data-tab="physics"' },
        { num: 4, label: 'Export', extraClass: 'aa-step', attrs: 'data-tab="export"' },
      ],
      'Arranger steps',
      'aa-steps'
    )}

    <div class="ab-wb__body">
      <!-- ======================== LEFT RAIL: ASSET LIBRARY ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--left ab-wb__scroll aa-library" id="aa-library">
        <div class="ab-wb__card aa-lib-card">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.box)} Assets <span id="aa-asset-count" class="aa-count">0 / ${ARRANGER_CONFIG.maxAssets}</span></span>
            <button id="aa-add-assets" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Add assets" aria-label="Add assets">${icon('plus')}</button>
          </div>
          <input id="aa-file" type="file" accept="${ARRANGER_CONFIG.accept}" multiple hidden>
          <button id="aa-drop" class="aa-drop" type="button">
            ${icon('cloud')}
            <strong>Add 3D models</strong>
            <small>Drop GLB, glTF, FBX or OBJ · up to ${ARRANGER_CONFIG.maxAssets}</small>
          </button>
          <label class="aa-ai-tidy" title="AI looks at each model you add: names it, and scales it to real-world size when it's far off (Undo on its card). Characters get a readiness check.">
            <input id="aa-ai-tidy" type="checkbox" checked>
            <span>${icon('selectAll')}AI names &amp; real-world sizes</span>
          </label>
          <div class="aa-lib-tools">
            <label class="aa-search">${icon('search')}<input id="aa-asset-search" type="search" placeholder="Search assets…" autocomplete="off"></label>
            <div class="aa-filters" role="tablist">
              <button class="aa-filter is-active" type="button" data-filter="all">All <span>0</span></button>
              <button class="aa-filter" type="button" data-filter="models">Models <span>0</span></button>
              <button class="aa-filter" type="button" data-filter="animated">Animated <span>0</span></button>
            </div>
          </div>
          <div id="aa-assets" class="aa-assets ab-wb__scroll"></div>
          <div id="aa-assets-empty" class="aa-empty">
            <div class="aa-empty-art" aria-hidden="true"><span></span><span></span><span></span></div>
            <p>Drop a 3D model here or on the canvas to place it. Press <b>+</b> on any card to add more copies.</p>
          </div>
        </div>

        <div class="ab-wb__card aa-decal-card">
          <details id="aa-decals" class="aa-decals" open>
            <summary>
              <span class="ab-wb__card-title">${wbIcon(WB_ICONS.image)} Floor Decals</span>
              <span class="aa-count">click to place</span>
            </summary>
            <div class="aa-decal-grid">
              ${FLOOR_DECALS.map((d) => `<button class="aa-decal" type="button" data-decal="${d.id}" title="Place ${d.name} decal on the floor">
                <img src="${getDecalPoster(d.id)}" alt="" width="80" height="80" loading="lazy" decoding="async">
                <span>${d.name}</span>
              </button>`).join('')}
            </div>
          </details>
        </div>
      </aside>

      <!-- ======================== CENTER 3D VIEWPORT ======================== -->
      <section class="ab-wb__stage aa-viewport" id="aa-viewport">
        <div id="aa-canvas" class="aa-canvas"></div>
        <div class="aa-vignette" aria-hidden="true"></div>

        <!-- Top Floating Viewport Toolbar -->
        <div class="ab-wb__vbar aa-vbar">
          <button class="ab-wb__vbtn aa-view is-active" type="button" data-view="perspective">Perspective</button>
          <button class="ab-wb__vbtn aa-view" type="button" data-view="top">Top</button>
          <button class="ab-wb__vbtn aa-view" type="button" data-view="front">Front</button>
          <button class="ab-wb__vbtn aa-view" type="button" data-view="right">Right</button>
          <span class="ab-wb__vsep"></span>
          <button id="aa-frame-selected" class="ab-wb__vbtn" type="button" title="Frame selected (F)" aria-label="Frame selected">${icon('target')}</button>
          <button id="aa-frame-all" class="ab-wb__vbtn" type="button" title="Frame all" aria-label="Frame all">${icon('frame')}</button>
          <button id="aa-grid-toggle" class="ab-wb__vbtn ab-wb__vbtn--emerald is-on" type="button" title="Toggle grid" aria-label="Toggle grid">${icon('grid')} Grid</button>
        </div>

        <div class="aa-top-stack">
          <div id="aa-scenebar" class="aa-scenebar aa-glass" hidden>
            <button id="aa-scene-play" class="aa-sc-btn aa-sc-btn--play" type="button" title="Play or pause all animations (Space)">${icon('play')}<span>Play Scene</span></button>
            <button id="aa-scene-reset" class="aa-sc-btn" type="button" title="Rewind scene to 0.0s">${icon('restart')}</button>
            <input id="aa-scene-scrub" class="aa-sc-scrub" type="range" min="0" max="5" step="0.05" value="0" aria-label="Scrub scene time">
            <output id="aa-scene-time" class="aa-sc-time">0.0s / 0.0s</output>
            <span class="aa-sc-sep" id="aa-sc-clip-sep" hidden></span>
            <select id="aa-sc-clip" class="aa-sc-select" aria-label="Quick switch clip" title="Switch selected character's main animation" hidden></select>
          </div>
          <div id="aa-walkbar" class="aa-walkbar aa-glass" hidden>
            <span class="aa-walkbar-dot" aria-hidden="true"></span>
            <strong id="aa-walkbar-label">Click floor to drop waypoints</strong>
            <span id="aa-walkbar-info" class="aa-walkbar-info">0 pts</span>
            <button id="aa-wb-undo" class="aa-btn aa-btn--xs" type="button" disabled>Undo</button>
            <button id="aa-wb-loop" class="aa-btn aa-btn--xs" type="button" aria-pressed="false">Loop: Off</button>
            <button id="aa-wb-clear" class="aa-btn aa-btn--xs" type="button" disabled>Clear</button>
            <button id="aa-wb-play" class="aa-btn aa-btn--primary aa-btn--xs" type="button" disabled>Play</button>
            <button id="aa-wb-done" class="aa-btn aa-btn--xs" type="button" title="Exit path drawing (Esc)">Done</button>
          </div>
          <div id="aa-busy" class="aa-busy" hidden><span class="aa-spinner"></span><span id="aa-busy-label">Loading…</span></div>
        </div>

        <div id="aa-drop-overlay" class="aa-drop-overlay" hidden><span id="aa-drop-label">Drop to place</span></div>
        <div id="aa-hint" class="aa-hint">${icon('mouse')}<span>Drop a 3D model onto the floor<br>or click <b>+</b> on a library card</span></div>

        <!-- Bottom Floating Viewport Toolbar & Multi-Select Arrange Pill -->
        <div class="aa-dock-float">
          <div class="aa-arrange aa-glass" id="aa-arrange" aria-label="Arrange selected">
            <span class="aa-arrange-label">${icon('distribute')}<span id="aa-arrange-meta">Arrange</span></span>
            <label class="aa-gap" title="Visible gap between objects"><span>Gap</span><input id="aa-gap" type="number" min="0" step="0.05" value="${ARRANGER_CONFIG.defaultGap.toFixed(2)}"><em>m</em></label>
            <div class="aa-seg aa-seg--axis" role="radiogroup" aria-label="Arrange axis">
              <button class="aa-axis-btn is-active" type="button" data-arrange-axis="x">X</button>
              <button class="aa-axis-btn" type="button" data-arrange-axis="z">Z</button>
            </div>
            <span class="aa-sep"></span>
            ${toolButton('Align X', 'alignX', 'data-action="align-x" title="Line selected up on the primary object\'s X"')}
            ${toolButton('Align Z', 'alignZ', 'data-action="align-z" title="Line selected up on the primary object\'s Z"')}
            ${toolButton('Distribute', 'distribute', 'data-action="distribute" title="Equal visible gaps between the outermost objects"')}
            <button class="aa-btn aa-btn--primary aa-btn--sm" type="button" data-action="arrange">Arrange</button>
          </div>
          <div class="aa-toolbar ab-wb__vfoot" role="toolbar" aria-label="Viewport tools">
            ${toolButton('Select', 'pointer', 'data-mode="select" title="Select (Q)"')}
            ${toolButton('Move', 'move', 'data-mode="move" title="Move (W)"')}
            ${toolButton('Rotate', 'rotate', 'data-mode="rotate" title="Rotate (E)"')}
            ${toolButton('Scale', 'scale', 'data-mode="scale" title="Scale (R)"')}
            ${toolButton('Walk Path', 'walk', 'data-mode="walkpath" title="Click floor to draw character walk path (P)"')}
            ${toolButton('Drop', 'drop', 'id="aa-drop-quick" title="Physics drop & collision test (Rapier)" disabled')}
            <span class="aa-sep"></span>
            ${toolButton('Duplicate', 'copy', 'data-action="duplicate" title="Duplicate (Ctrl+D)"')}
            ${toolButton('Dup + Gap', 'copyGap', 'data-action="duplicate-gap" title="Duplicate and repeat the last offset"')}
            ${toolButton('Delete', 'trash', 'data-action="delete" title="Delete (Del)"')}
          </div>
        </div>
      </section>

      <!-- ======================== RIGHT INSPECTOR ======================== -->
      <aside class="ab-wb__rail ab-wb__rail--right ab-wb__scroll aa-side">
        <section class="ab-wb__card aa-section aa-outliner">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title">${wbIcon(WB_ICONS.layers)} Scene <span id="aa-instance-count" class="aa-count">(0)</span></span>
            <div class="aa-head-actions">
              <button id="aa-select-all" class="aa-mini-btn" type="button" title="Select all objects (Ctrl+A)" disabled>Select all</button>
            </div>
          </div>
          <label class="aa-search">${icon('search')}<input id="aa-scene-search" type="search" placeholder="Filter scene…" autocomplete="off"></label>
          <ul id="aa-outliner" class="aa-tree ab-wb__scroll" role="tree"></ul>
        </section>

        <section class="ab-wb__card ab-wb__card--amber aa-section aa-transform" id="aa-transform">
          <div class="ab-wb__card-head">
            <span class="ab-wb__card-title ab-wb__card-title--amber">${wbIcon(WB_ICONS.sliders)} Transform</span>
            <span id="aa-transform-target" class="aa-count">Nothing selected</span>
          </div>
          <div class="aa-field-row">
            <div class="aa-field-label">Position <em>m</em></div>
            <button id="aa-snap-floor" class="aa-mini-btn aa-mini-btn--accent" type="button" title="Rest bottom of object on floor (Y = 0)" disabled>${icon('floor')}Snap to Floor</button>
          </div>
          <div class="aa-axes">${axisInputs('position', 0.1)}</div>
          <div class="aa-field-row">
            <div class="aa-field-label">Rotation <em>°</em></div>
            <div class="aa-quick-rot">
              <button class="aa-mini-btn" type="button" data-action="rot-y-ccw" title="Turn 90° left" disabled>-90°</button>
              <button class="aa-mini-btn" type="button" data-action="rot-y-cw" title="Turn 90° right" disabled>+90°</button>
            </div>
          </div>
          <div class="aa-axes">${axisInputs('rotation', 5)}</div>
          <div class="aa-field-label">Scale</div>
          <div class="aa-axes aa-axes--lock">${axisInputs('scale', 0.1)}
            <button id="aa-scale-lock" class="aa-icon-btn aa-icon-btn--sm is-on" type="button" title="Uniform scale lock" aria-pressed="true">${icon('link')}</button>
          </div>
          <div class="aa-action-row" role="group" aria-label="Object actions">
            ${iconAction('duplicate', 'copy', 'Duplicate (Ctrl+D)')}
            ${iconAction('duplicate-gap', 'copyGap', 'Duplicate + Gap')}
            ${iconAction('reset', 'reset', 'Reset rotation and scale')}
            ${iconAction('centre', 'centre', 'Centre on floor')}
            ${iconAction('delete', 'trash', 'Delete (Del)')}
          </div>
        </section>

        <section class="ab-wb__card aa-section aa-anim" id="aa-anim">
          <button id="aa-anim-toggle" class="aa-anim-head" type="button" aria-expanded="false" disabled>
            <h2>Animation <span id="aa-anim-count" class="aa-count">(0)</span></h2>
            <span id="aa-anim-summary" class="aa-anim-summary">No clips</span>
            ${icon('chevron', 'aa-chevron')}
          </button>
          <input id="aa-clip-file" type="file" accept=".glb,.gltf,.fbx" multiple hidden>
          <div id="aa-anim-body" class="aa-anim-body" hidden>
            <div class="aa-anim-bar">
              <button id="aa-anim-play" class="aa-btn aa-btn--sm aa-anim-playbtn" type="button" title="Preview this character">${icon('play')}<span>Preview</span></button>
              <button id="aa-anim-restart" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Restart" aria-label="Restart">${icon('restart')}</button>
              <select id="aa-anim-speed" class="aa-select aa-anim-speed" aria-label="Playback speed" title="Playback speed">${[0.25, 0.5, 1, 1.5, 2].map((v) => `<option value="${v}"${v === 1 ? ' selected' : ''}>${v}×</option>`).join('')}</select>
              <button id="aa-add-clip" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Add animation clip (.glb / .fbx)" aria-label="Add animation clip">${icon('plus')}</button>
            </div>

            <div class="aa-anim-tabs" role="tablist" aria-label="Animation workspace">
              <button class="aa-anim-tab is-active" type="button" role="tab" data-anim-tab="actions" aria-selected="true">
                <span>Actions</span><em id="aa-tab-actions-badge">1</em>
              </button>
              <button class="aa-anim-tab" type="button" role="tab" data-anim-tab="walk" aria-selected="false">
                <span>Walk Path</span><em id="aa-tab-walk-badge">Off</em>
              </button>
            </div>

            <!-- TAB 1: Storyboard Sequence -->
            <div id="aa-panel-actions" class="aa-anim-panel">
              <div class="aa-story">
                <div class="aa-story-card aa-story-card--main">
                  <div class="aa-story-top">
                    <span class="aa-story-badge">1</span>
                    <select id="aa-anim-clip" class="aa-select" aria-label="Step 1 animation clip"></select>
                  </div>
                  <div class="aa-story-sub">
                    <label class="aa-inline-num" title="Wait before this character starts">
                      <span>Start at</span>
                      <input id="aa-start-delay" type="number" min="0" max="60" step="0.1" value="0" aria-label="Start delay in seconds">
                      <em>s</em>
                    </label>
                    <button id="aa-delay-now" class="aa-mini-btn aa-mini-btn--accent" type="button" title="Match the Scene Bar playhead">Use 0.0s</button>
                  </div>
                  <button id="aa-story-walk-link" class="aa-story-walk-link" type="button">
                    ${icon('walk')}<span id="aa-story-walk-text">Standing in place · Add walk path</span>
                  </button>
                </div>

                <div id="aa-steps-list" class="aa-steps-list"></div>

                <button id="aa-add-step" class="aa-add-step-btn" type="button">${icon('plus')}<span>Then play another clip…</span></button>
              </div>

              <div class="aa-end-box">
                <span class="aa-mc-label">When finished</span>
                <div class="aa-seg-pills" id="aa-end-pills" role="radiogroup" aria-label="When animation ends">
                  <button type="button" class="aa-seg-pill is-active" data-end="hold" aria-pressed="true" title="Stay in final pose">Hold</button>
                  <button type="button" class="aa-seg-pill" data-end="loop" aria-pressed="false" title="Repeat continuously">Loop</button>
                  <button type="button" class="aa-seg-pill" data-end="reset" aria-pressed="false" title="Return to start">Reset</button>
                </div>
              </div>
            </div>

            <!-- TAB 2: Walk Path & Foot Sync -->
            <div id="aa-panel-walk" class="aa-anim-panel" hidden>
              <div class="aa-mc-target" id="aa-target-row" hidden>
                <span class="aa-mc-label">Walk toward object</span>
                <div class="aa-mc-target-bar">
                  <select id="aa-target-select" class="aa-select" aria-label="Target object in scene"></select>
                  <button id="aa-face-target" class="aa-mc-pill" type="button" title="Turn to face target">Face</button>
                  <button id="aa-walk-to-target" class="aa-mc-pill aa-mc-pill--amber" type="button" title="Walk straight up to target">Walk To</button>
                </div>
              </div>

              <div class="aa-walk-modes-wrap">
                <div class="aa-subcard-head">
                  <span class="aa-mc-label">Path style</span>
                  <span class="aa-walk-pill" id="aa-walk-pill">OFF</span>
                </div>
                <div class="aa-seg-pills aa-walk-modes" id="aa-walk-modes" role="radiogroup" aria-label="Walk path style">
                  <button type="button" class="aa-seg-pill is-active" data-walk-mode="off">Off</button>
                  <button type="button" class="aa-seg-pill" data-walk-mode="waypoints">Draw</button>
                  <button type="button" class="aa-seg-pill" data-walk-mode="straight">Line</button>
                  <button type="button" class="aa-seg-pill" data-walk-mode="patrol">Patrol</button>
                  <button type="button" class="aa-seg-pill" data-walk-mode="square">Square</button>
                </div>
              </div>

              <div id="aa-walk-opts" class="aa-walk-opts" hidden>
                <div id="aa-walk-wp-section" class="aa-walk-wp-section" hidden>
                  <button id="aa-walk-draw" class="aa-btn aa-btn--primary aa-btn--sm aa-walk-draw" type="button">${icon('walk')}Click Floor to Plot Points</button>
                  <div class="aa-walk-wp-bar">
                    <button id="aa-walk-wp-undo" class="aa-btn aa-btn--xs" type="button" disabled>Undo pt</button>
                    <button id="aa-walk-wp-clear" class="aa-btn aa-btn--xs" type="button" disabled>Clear</button>
                    <label class="aa-walk-loop-chk"><input id="aa-walk-loop" type="checkbox"> Close loop</label>
                  </div>
                </div>

                <div class="aa-walk-dist-box" id="aa-walk-dist-wrap">
                  <div class="aa-walk-pace-h">
                    <span>Distance</span>
                    <span class="aa-num-unit"><input id="aa-walk-dist" type="number" min="0.5" max="100" step="0.5" value="6" aria-label="Walk distance in metres"><em>m</em></span>
                  </div>
                  <input id="aa-walk-dist-slider" class="aa-walk-slider" type="range" min="1" max="25" step="0.5" value="6" aria-label="Walk distance slider">
                </div>

                <div class="aa-walk-pace">
                  <div class="aa-walk-pace-h">
                    <span>Foot sync</span>
                    <output id="aa-walk-pace-val">Auto</output>
                    <button id="aa-walk-pace-auto" class="aa-mini-btn" type="button" title="Reset to auto-measured speed" hidden>Auto</button>
                  </div>
                  <input id="aa-walk-pace" class="aa-walk-slider" type="range" min="0.25" max="2.5" step="0.05" value="1" aria-label="Match travel speed to walking steps">
                  <div class="aa-slider-scale"><span>Slower</span><span>Auto</span><span>Faster</span></div>
                </div>

                <div id="aa-walk-meta" class="aa-walk-meta"></div>

                <details class="aa-details">
                  <summary>More options</summary>
                  <div class="aa-details-body">
                    <div class="aa-mc-row">
                      <span class="aa-mc-label">Facing</span>
                      <div class="aa-seg-pills aa-fwd-pills" id="aa-walk-fwd-pills" role="radiogroup" aria-label="Model facing axis">
                        <button type="button" class="aa-seg-pill is-active" data-fwd="+z">+Z</button>
                        <button type="button" class="aa-seg-pill" data-fwd="-z">-Z</button>
                        <button type="button" class="aa-seg-pill" data-fwd="+x">+X</button>
                        <button type="button" class="aa-seg-pill" data-fwd="-x">-X</button>
                      </div>
                    </div>
                    <div class="aa-walk-chks">
                      <label><input id="aa-walk-drift" type="checkbox" checked> Remove built-in drift</label>
                      <label><input id="aa-walk-seam" type="checkbox" checked> Smooth loop seam</label>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          </div>
        </section>

        <!-- Rapier3D Rigid-Body Drop, Stack & Collision Testing -->
        <section class="ab-wb__card ab-wb__card--emerald aa-section aa-physics" id="aa-physics">
          <button id="aa-phys-toggle" class="aa-anim-head" type="button" aria-expanded="false" disabled>
            <h2>Physics <span id="aa-phys-count" class="aa-count">(0)</span></h2>
            <span id="aa-phys-summary" class="aa-anim-summary">Drop &amp; stack test</span>
            ${icon('chevron', 'aa-chevron')}
          </button>
          <div id="aa-phys-body" class="aa-anim-body" hidden>
            <div class="aa-phys-actions">
              <button id="aa-phys-drop" class="aa-btn aa-btn--primary aa-btn--sm" type="button" disabled>${icon('drop')}<span>Drop</span></button>
              <button id="aa-phys-stack" class="aa-btn aa-btn--sm" type="button" title="Stack visible objects vertically for a tumble test" disabled>${icon('stack')}<span>Stack</span></button>
              <button id="aa-phys-reset" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Reset objects to pre-drop positions" aria-label="Reset drop" disabled>${icon('restart')}</button>
            </div>
            <div id="aa-phys-keep-row" class="aa-phys-keep" hidden>
              <span id="aa-phys-status" class="aa-phys-status">Simulating…</span>
              <button id="aa-phys-keep" class="aa-mini-btn aa-mini-btn--accent" type="button" title="Keep settled positions for GLB export">Keep Pose</button>
            </div>
            <div class="aa-phys-grid">
              <label class="aa-mc-row">
                <span class="aa-mc-label">Collider</span>
                <select id="aa-phys-shape" class="aa-select aa-phys-select" aria-label="Collider shape">
                  <option value="convex">Convex Hull</option>
                  <option value="auto">Auto (best fit)</option>
                  <option value="box">Box</option>
                  <option value="sphere">Sphere</option>
                  <option value="capsule">Capsule</option>
                </select>
              </label>
              <label class="aa-mc-row aa-phys-check">
                <span class="aa-mc-label">Show colliders</span>
                <input id="aa-phys-wire" type="checkbox" class="aa-switch">
              </label>
              <div class="aa-walk-pace">
                <div class="aa-walk-pace-h">
                  <span>Bounce</span>
                  <output id="aa-phys-bounce-val">0.25</output>
                </div>
                <input id="aa-phys-bounce" class="aa-walk-slider" type="range" min="0" max="0.85" step="0.05" value="0.25" aria-label="Bounciness">
              </div>
              <div class="aa-walk-pace">
                <div class="aa-walk-pace-h">
                  <span>Gravity</span>
                  <output id="aa-phys-grav-val">-9.8 m/s²</output>
                </div>
                <input id="aa-phys-grav" class="aa-walk-slider" type="range" min="-20" max="-2" step="0.5" value="-9.8" aria-label="Gravity">
              </div>
            </div>
          </div>
        </section>
      </aside>
    </div>

    <!-- ======================== 76px BOTTOM BAR ======================== -->
    <footer class="ab-wb__bottom aa-dock">
      <div class="ab-wb__strip ab-wb__scroll aa-ground">
        <div class="aa-plane-card" aria-hidden="true"><div class="aa-plane" id="aa-plane-preview"></div></div>
        <select id="aa-ground-texture" class="aa-select aa-ground-select" aria-label="Ground texture">${GROUND_TEXTURES.map((t) => `<option value="${t.id}"${t.id === 'custom' ? ' disabled' : ''}${t.id === 'dust' ? ' selected' : ''}>${t.label}</option>`).join('')}</select>
        <button id="aa-upload-texture" class="aa-icon-btn" type="button" title="Upload your own texture" aria-label="Upload texture">${icon('cloud')}</button>
        <input id="aa-texture-file" type="file" accept="${ARRANGER_CONFIG.textureAccept}" hidden>
        <select id="aa-add-decal" class="aa-select aa-decal-select" aria-label="Place a floor decal">
          <option value="">+ Decal…</option>
          ${FLOOR_DECALS.map((d) => `<option value="${d.id}">${d.name} Decal</option>`).join('')}
        </select>
        <div class="aa-stepper" title="Floor size (up to 300m × 300m)">
          <button id="aa-plane-down" type="button" aria-label="Smaller floor">${icon('minus')}</button>
          <output id="aa-plane-size">10m × 10m</output>
          <button id="aa-plane-up" type="button" aria-label="Larger floor">${icon('plus')}</button>
        </div>
        <button id="aa-plane-plus5" class="aa-mini-btn aa-mini-btn--accent aa-plus5-btn" type="button" title="Increase floor by 5 more tiles (+5m)">+5m</button>
        <div class="aa-toggles">
          <label><input id="aa-grid-visible" type="checkbox" class="aa-switch"><span>Grid</span></label>
          <label><input id="aa-ground-visible" type="checkbox" class="aa-switch" checked><span>Ground</span></label>
        </div>
      </div>

      <div class="ab-wb__bottom-right aa-export" id="aa-export">
        <div class="aa-export-opts">
          <div class="aa-formats">${EXPORT_FORMATS.map((f) => `<button class="aa-format${f.id === 'glb' ? ' is-active' : ''}" type="button" data-format="${f.id}"${f.enabled ? '' : ' disabled'} title="${f.note || ''}">${f.label}</button>`).join('')}</div>
          <label class="aa-check"><input id="aa-include-ground" type="checkbox"><span>Include ground</span></label>
        </div>
        <div class="aa-export-actions">
          <button id="aa-download-selected" class="ab-wb__btn aa-btn--export" type="button" disabled>
            ${icon('download')}
            <span><strong>Selected</strong><small id="aa-selected-meta">None</small></span>
          </button>
          <button id="aa-export-scene" class="ab-wb__btn ab-wb__btn--amber aa-btn--export aa-btn--hero" type="button" disabled>
            ${icon('download')}
            <span><strong>Export Scene</strong><small id="aa-scene-meta">All visible</small></span>
          </button>
        </div>
      </div>
    </footer>

    <div id="aa-toasts" class="aa-toasts" aria-live="polite"></div>
  `;

  // Inject Undo / Redo / Settings controls into wbHeader's right action bar
  const headerRight = page.querySelector('.ab-wb__header-right');
  const headerExport = page.querySelector('#aa-header-export');
  if (headerRight && headerExport) {
    const toolsWrap = document.createElement('div');
    toolsWrap.className = 'aa-top-actions';
    toolsWrap.innerHTML = `
      <div class="aa-seg">
        <button id="aa-undo" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled>${icon('undo')}</button>
        <button id="aa-redo" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled>${icon('redo')}</button>
      </div>
      <div class="aa-settings-wrap">
        <button id="aa-settings-btn" class="aa-icon-btn aa-icon-btn--sm" type="button" title="Settings &amp; shortcuts" aria-label="Settings" aria-expanded="false">${icon('settings')}</button>
        <div id="aa-settings" class="aa-popover" hidden>
          <h3>Gizmo snapping</h3>
          <label class="aa-row"><span>Move snap</span><select id="aa-snap-move">${SNAP_OPTIONS.move.map((v) => `<option value="${v}">${v ? `${v} m` : 'Off'}</option>`).join('')}</select></label>
          <label class="aa-row"><span>Rotate snap</span><select id="aa-snap-rotate">${SNAP_OPTIONS.rotate.map((v) => `<option value="${v}">${v ? `${v}°` : 'Off'}</option>`).join('')}</select></label>
          <h3>Viewport</h3>
          <label class="aa-row"><span>Shadows</span><input id="aa-shadows" type="checkbox" class="aa-switch" checked></label>
          <h3>Shortcuts</h3>
          <dl class="aa-keys">
            <dt>W / E / R / Q</dt><dd>Move / Rotate / Scale / Select</dd>
            <dt>P · Space</dt><dd>Walk Path · Play / Pause</dd>
            <dt>Ctrl D · Ctrl A</dt><dd>Duplicate · Select all</dd>
            <dt>Ctrl Z / Y</dt><dd>Undo / Redo</dd>
            <dt>Del · Esc</dt><dd>Delete · Done / Deselect</dd>
            <dt>F · Shift click</dt><dd>Frame · Multi-select</dd>
          </dl>
          <div class="aa-pop-foot">
            <button id="aa-clear-scene" class="aa-btn aa-btn--sm aa-btn--danger" type="button" disabled>${icon('trash')}Clear Scene</button>
          </div>
        </div>
      </div>
    `;
    headerRight.insertBefore(toolsWrap, headerExport);
  }

  return page;
}
