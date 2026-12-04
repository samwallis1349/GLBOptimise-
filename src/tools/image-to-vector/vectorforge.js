/**
 * AssetBench VectorForge — Merch-Studio-Styled 3-Bay Panoramic Vector Studio.
 *
 * Layout mirrors AssetBench Merch Studio (StudioDockCard):
 * - Unified AssetBench obsidian bento card with molten-gold/forge-red radial blooms,
 *   4-corner tactical HUD reticles, and top/bottom glowing perimeter flares
 * - Top bar: AssetBench SVG brand lockup + VECTORFORGE / ASSETBENCH.CO.UK + 7 Preset tabs + Undo/Redo/Reset
 * - 3-Bay Panoramic Grid (1.18fr · 0.98fr · 0.84fr):
 *     [ Bay 1: Editable Vector SVG / Split Slider Hero Stage ]
 *     [ Bay 2: Source Artwork + Sample Picker + Colours Slider + Dashed Amber Upload Bar ]
 *     [ Bay 3: Configure & Export + Advanced Controls + Swatch Palette & Layers + Merch-Style Export CTAs ]
 * - Compact trust/stats footer strip
 */

import { DEFAULT_SETTINGS, PRESETS, applyPreset } from './modules/presets.js';
import { MAX_UPSCALE_DIM, UPSCALE_FACTORS, runImageEnhancePipeline } from './modules/image-enhancer.js';
import { createBuiltInSample, loadImageFile, loadImageUrl } from './modules/image-loader.js';
import { downloadBlob } from '../../shared/utils/download.js';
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

const INITIAL_SPLASH_URL = '/images/vectorforge-splash.png';
const INITIAL_SPLASH_NAME = 'splash.png';
const BRAND_LOGO_URL = '/tools/mockup-studio/assets/aistudio/asset-bench-logo-transparent-light-text_f684691a.svg';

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
  'upscale-sharpen': 'Upscale & Sharpen',
  'clean-illustration': 'Illustration',
  'faithful-vector': 'Faithful',
  'flat-colour': 'Flat',
  'bold-cartoon': 'Cartoon',
  'logo-simplification': 'Logo',
  'screen-printing': 'Screen Print',
  'detailed-illustration': 'Detailed',
};

const PRESET_ICONS = {
  'upscale-sharpen':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  'clean-illustration':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>',
  'faithful-vector':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>',
  'flat-colour':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="18" height="8" rx="1"/></svg>',
  'bold-cartoon':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  'logo-simplification':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>',
  'screen-printing':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
  'detailed-illustration':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-tab-ico" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>',
};

export function mountVectorForge(container) {
  const root = document.createElement('section');
  root.className = 'vf-app';
  root.innerHTML = `
    <input id="vf-file-input" type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" hidden />

    <div class="vf-shell">
      <!-- Vivid AssetBench Molten-Gold & Forge-Red Perimeter Flares (Merch Studio signature) -->
      <span class="vf-flare vf-flare-tl" aria-hidden="true"></span>
      <span class="vf-flare vf-flare-tr" aria-hidden="true"></span>
      <span class="vf-flare vf-flare-bl" aria-hidden="true"></span>
      <span class="vf-flare vf-flare-br" aria-hidden="true"></span>

      <!-- ==================== CARD TOP BAR: ASSETBENCH + VECTORFORGE + 7 PRESET TABS ==================== -->
      <header class="vf-topbar">
        <div class="vf-brand" title="AssetBench.co.uk — VectorForge">
          <img
            src="${BRAND_LOGO_URL}"
            alt="AssetBench"
            class="vf-brand-logo"
          />
          <span class="vf-brand-sep" aria-hidden="true"></span>
          <div class="vf-brand-text">
            <span class="vf-title">VectorForge</span>
            <span class="vf-subtitle">ASSETBENCH.CO.UK</span>
          </div>
        </div>

        <div class="vf-topbar-right">
          <!-- 7-Preset Selector Tabs (exact Merch Studio 7-Product tab rail) -->
          <nav class="vf-preset-rail" role="radiogroup" aria-label="Select vector style preset">
            ${PRESETS.map(
              (p) => `
              <button
                type="button"
                role="radio"
                aria-checked="${p.id === 'clean-illustration' ? 'true' : 'false'}"
                class="vf-preset-tab ${p.id === 'clean-illustration' ? 'is-active' : ''}"
                data-preset-pill="${p.id}"
                title="${p.description}"
              >
                <span class="vf-tab-ico-wrap">${PRESET_ICONS[p.id] || ''}</span>
                <span>${SHORT_PRESET_LABELS[p.id] || p.name}</span>
              </button>`,
            ).join('')}
          </nav>

          <div class="vf-history-rail">
            <button type="button" class="vf-icon-btn" data-top="undo" disabled title="Undo layer edit (Ctrl+Z)" aria-label="Undo">↶</button>
            <button type="button" class="vf-icon-btn" data-top="redo" disabled title="Redo layer edit (Ctrl+Y)" aria-label="Redo">↷</button>
            <button type="button" class="vf-icon-btn" data-top="reset" title="Reset controls and view" aria-label="Reset">↺</button>
          </div>
        </div>
      </header>

      <!-- SLIM PROGRESS BAR -->
      <div class="vf-progress-bar" hidden>
        <div class="vf-progress-fill"></div>
      </div>

      <!-- ==================== 3-BAY PANORAMIC BODY (1.18fr · 0.98fr · 0.84fr, 14px gap) ==================== -->
      <div class="vf-workspace">
        <!-- BAY 1 (Toolcard 1): HERO EDITABLE VECTOR SVG / SPLIT SLIDER VIEWPORT -->
        <main class="vf-bay-stage" aria-label="Vector SVG output viewport"></main>

        <!-- BAY 2 (Toolcard 2): SOURCE ARTWORK + SAMPLES + CORE SLIDER + UPLOAD BAR -->
        <section class="vf-bay-card vf-bay-source" aria-label="Source artwork and quick controls">
          <div class="vf-bay-head">
            <div class="vf-bay-head-left">
              <h2 class="vf-bay-heading">SOURCE ARTWORK</h2>
              <span class="vf-vp-dims">Loading…</span>
            </div>
            <div class="vf-sample-switch" role="group" aria-label="Built-in sample images">
              <button type="button" class="vf-sample-btn is-active" data-sample="splash">Splash</button>
              <button type="button" class="vf-sample-btn" data-sample="fantasy-knight">Knight</button>
              <button type="button" class="vf-sample-btn" data-sample="cartoon-fox">Fox</button>
              <button type="button" class="vf-sample-btn" data-sample="brand-logo">Logo</button>
            </div>
          </div>

          <!-- Synchronized Before / Original Preview Host -->
          <div class="vf-before-host"></div>

          <!-- Core Slider Box (Merch Studio Print Scale + Toggle + Reset card) -->
          <div class="vf-inner-card vf-core-slider-card">
            <div class="vf-slider-inline-row">
              <div class="vf-slider-group">
                <label for="vf-colorCount" class="vf-inline-label">Colours</label>
                <input id="vf-colorCount" type="range" min="2" max="64" step="1" value="8" class="studio-slider" data-setting="colorCount" />
                <output class="vf-val vf-val-fixed" data-for="colorCount">8</output>
              </div>
              <div class="vf-inline-actions">
                <button type="button" class="vf-chip-btn vf-auto-palette-btn" data-toggle="autoPalette" title="Toggle automatic optimal colour count">Auto</button>
                <button type="button" class="vf-square-btn" data-top="reset-inline" title="Reset settings and view" aria-label="Reset settings">↺</button>
              </div>
            </div>
            <div class="vf-inner-meta">
              <span class="vf-source-name-meta"><span class="vf-source-filename">splash.png</span> · <span class="vf-preset-mini">Clean Illustration</span></span>
              <span class="vf-mono-amber" data-meta="alpha-time">Alpha: —</span>
            </div>
          </div>

          <!-- Dashed Amber Upload Bar (Exact Merch Studio Tool Mode Upload Bar) -->
          <div class="vf-upload-dropbar">
            <span class="vf-upload-dropbar-text">Drop your own image (PNG / JPG / WebP)</span>
            <label class="vf-upload-cta" for="vf-file-input">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-xs" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span>Upload Image</span>
            </label>
          </div>
        </section>

        <!-- BAY 3 (Toolcard 3): CONFIGURE, PALETTE, LAYERS & EXPORT -->
        <aside class="vf-bay-card vf-bay-config" aria-label="Configure vector settings and export">
          <div class="vf-config-head">
            <span class="vf-bay-heading">CONFIGURE &amp; EXPORT</span>
            <span class="vf-status-mini">Ready</span>
          </div>

          <!-- Preset Select + Convert Trigger -->
          <div class="vf-preset-convert-row">
            <select class="vf-select" id="vf-preset-select" aria-label="Conversion preset">
              ${PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
            <button type="button" class="vf-convert-btn" disabled>Convert</button>
            <button type="button" class="vf-cancel-btn" hidden>Cancel</button>
          </div>

          <!-- AMD FSR 1.0 Super-Resolution Upscaler & RCAS Sharpener Card -->
          <div class="vf-enhance-card" hidden>
            <div class="vf-ai-card-head">
              <span class="vf-ai-card-title">FSR Upscaler &amp; Sharpener</span>
              <span class="vf-ai-free-badge" data-enhance-badge>2× FSR + RCAS</span>
            </div>

            <div class="vf-ai-style-row">
              <span class="vf-ai-mini-lbl">Upscale</span>
              <div class="vf-ai-chips" role="radiogroup" aria-label="FSR upscale factor">
                ${UPSCALE_FACTORS.map(
                  (f) =>
                    `<button type="button" role="radio" aria-checked="${f === 2 ? 'true' : 'false'}" class="vf-ai-chip ${f === 2 ? 'is-active' : ''}" data-upscale-factor="${f}">${f === 1 ? '1×' : `${f}× FSR`}</button>`,
                ).join('')}
              </div>
            </div>

            <div class="vf-control-row">
              <label for="vf-sharpenStrength">RCAS Sharpener</label>
              <output class="vf-val" data-for="sharpenStrength">65%</output>
            </div>
            <input id="vf-sharpenStrength" type="range" min="0" max="100" step="1" value="65" class="studio-slider" data-setting="sharpenStrength" />

            <div class="vf-control-row">
              <label for="vf-clarityStrength">Detail Clarity</label>
              <output class="vf-val" data-for="clarityStrength">25%</output>
            </div>
            <input id="vf-clarityStrength" type="range" min="0" max="100" step="1" value="25" class="studio-slider" data-setting="clarityStrength" />

            <div class="vf-control-row">
              <label for="vf-denoiseStrength">Noise Guard</label>
              <output class="vf-val" data-for="denoiseStrength">15%</output>
            </div>
            <input id="vf-denoiseStrength" type="range" min="0" max="100" step="1" value="15" class="studio-slider" data-setting="denoiseStrength" />

            <div class="vf-enhance-actions">
              <button type="button" class="vf-chip-btn vf-apply-enhanced-btn" disabled title="Use this sharpened &amp; upscaled image as the active input for SVG vectorization">↗ Use as Vector Source</button>
              <span class="vf-mono-amber vf-enhance-dims" data-enhance-dims>—</span>
            </div>
          </div>

          <!-- Collapsible Advanced Controls Accordion -->
          <details class="vf-advanced">
            <summary class="vf-advanced-summary">Advanced Controls</summary>
            <div class="vf-advanced-body studio-scroll">
              <div class="vf-control-row">
                <label for="vf-preSharpen">Pre-Sharpen (RCAS)</label>
                <output class="vf-val" data-for="preSharpen">0%</output>
              </div>
              <input id="vf-preSharpen" type="range" min="0" max="100" step="1" value="0" class="studio-slider" data-setting="preSharpen" />
              <div class="vf-control-row">
                <label for="vf-shadeMerging">Shade Merging</label>
                <output class="vf-val" data-for="shadeMerging">28%</output>
              </div>
              <input id="vf-shadeMerging" type="range" min="0" max="100" step="1" value="28" class="studio-slider" data-setting="shadeMerging" />

              <div class="vf-control-row">
                <label for="vf-colorSensitivity">Colour Sensitivity</label>
                <output class="vf-val" data-for="colorSensitivity">55%</output>
              </div>
              <input id="vf-colorSensitivity" type="range" min="0" max="100" step="1" value="55" class="studio-slider" data-setting="colorSensitivity" />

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
              <input id="vf-pathSmoothing" type="range" min="0" max="100" step="1" value="48" class="studio-slider" data-setting="pathSmoothing" />

              <div class="vf-control-row">
                <label for="vf-detailPreservation">Detail Preservation</label>
                <output class="vf-val" data-for="detailPreservation">62%</output>
              </div>
              <input id="vf-detailPreservation" type="range" min="0" max="100" step="1" value="62" class="studio-slider" data-setting="detailPreservation" />

              <div class="vf-control-row">
                <label for="vf-edgeAccuracy">Edge Accuracy</label>
                <output class="vf-val" data-for="edgeAccuracy">72%</output>
              </div>
              <input id="vf-edgeAccuracy" type="range" min="0" max="100" step="1" value="72" class="studio-slider" data-setting="edgeAccuracy" />

              <div class="vf-control-row">
                <label for="vf-noiseRemoval">Noise Removal</label>
                <output class="vf-val" data-for="noiseRemoval">36%</output>
              </div>
              <input id="vf-noiseRemoval" type="range" min="0" max="100" step="1" value="36" class="studio-slider" data-setting="noiseRemoval" />

              <div class="vf-control-row">
                <label for="vf-minShapeSize">Min Shape Size</label>
                <output class="vf-val" data-for="minShapeSize">18 px</output>
              </div>
              <input id="vf-minShapeSize" type="range" min="2" max="120" step="1" value="18" class="studio-slider" data-setting="minShapeSize" />

              <div class="vf-control-row">
                <label for="vf-pathSimplification">Path Simplification</label>
                <output class="vf-val" data-for="pathSimplification">30%</output>
              </div>
              <input id="vf-pathSimplification" type="range" min="0" max="100" step="1" value="30" class="studio-slider" data-setting="pathSimplification" />

              <div class="vf-control-row vf-mt-4">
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

          <!-- Interactive Colour Palette & Vector Layers (Merch Studio Color Choice Card) -->
          <div class="vf-layer-host"></div>

          <!-- Merch-Studio Export CTAs -->
          <div class="vf-export-box vf-export-vector">
            <button type="button" class="vf-cta-primary" data-export="svg" disabled>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-sm" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>DOWNLOAD EDITABLE SVG</span>
            </button>

            <button type="button" class="vf-cta-secondary" data-export="zip" disabled>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-sm" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><polyline points="9 14 12 17 15 14"/></svg>
              <span>EXPORT LAYERS (.ZIP)</span>
            </button>

            <div class="vf-export-chips">
              <button type="button" class="vf-format-chip" data-export="png" disabled>PNG 1×</button>
              <div class="vf-hires-chip-group">
                <select class="vf-scale-select" aria-label="High-res PNG scale">
                  <option value="2">2×</option>
                  <option value="3">3×</option>
                  <option value="4">4×</option>
                </select>
                <button type="button" class="vf-format-chip" data-export="png-hires" disabled>Hi-Res</button>
              </div>
              <button type="button" class="vf-format-chip" data-export="pdf" disabled>Vector PDF</button>
            </div>
          </div>

          <div class="vf-export-box vf-export-enhance" hidden>
            <button type="button" class="vf-cta-primary" data-enhance-export="png" disabled>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-sm" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>DOWNLOAD UPSCALED PNG</span>
            </button>

            <button type="button" class="vf-cta-secondary" data-enhance-export="webp" disabled>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="vf-ico-sm" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span>DOWNLOAD ENHANCED WEBP</span>
            </button>
          </div>
        </aside>
      </div>

      <!-- ==================== COMPACT TRUST & SPEC FOOTER (Merch Studio Footer Style) ==================== -->
      <footer class="vf-footer-bar">
        <div class="vf-status-pill" aria-live="polite">
          <span class="vf-status-dot"></span>
          <span class="vf-status-text">Loading splash.png…</span>
        </div>
        <div class="vf-footer-stats">
          <span>Layers: <strong data-stat="layers">—</strong></span>
          <span class="vf-foot-sep" aria-hidden="true">|</span>
          <span>Paths: <strong data-stat="paths">—</strong></span>
          <span class="vf-foot-sep" aria-hidden="true">|</span>
          <span>Nodes: <strong data-stat="nodes">—</strong></span>
          <span class="vf-foot-sep" aria-hidden="true">|</span>
          <span>Size: <strong data-stat="size">—</strong></span>
          <span class="vf-foot-sep" aria-hidden="true">|</span>
          <span>Time: <strong data-stat="time">—</strong></span>
          <span class="vf-foot-sep" aria-hidden="true">|</span>
          <span>Alpha: <strong data-stat="alpha">—</strong></span>
        </div>
      </footer>
    </div>
  `;

  container.replaceChildren(root);

  // ---- Application State ----
  let settings = applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration');
  let sourceImage = null;
  let activeSampleKey = 'splash';
  let layers = [];
  let currentSvg = '';
  let lastAnalysis = null;
  let lastElapsedMs = 0;
  let lastOutputWidth = 0;
  let lastOutputHeight = 0;
  let isProcessing = false;
  let activeJobId = 0;
  let worker = null;
  let enhancedResult = null; // { rgba, width, height, previewUrl, effectiveScale, elapsedMs }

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
  const vpDimsEl = root.querySelector('.vf-vp-dims');
  const sourceFilenameEl = root.querySelector('.vf-source-filename');
  const alphaTimeMeta = root.querySelector('[data-meta="alpha-time"]');
  const convertBtn = root.querySelector('.vf-convert-btn');
  const cancelBtn = root.querySelector('.vf-cancel-btn');
  const bgColorRow = root.querySelector('.vf-bg-color-row');
  const scaleSelect = root.querySelector('.vf-scale-select');
  const autoPaletteBtn = root.querySelector('.vf-auto-palette-btn');
  const uploadDropbar = root.querySelector('.vf-upload-dropbar');
  const enhanceCard = root.querySelector('.vf-enhance-card');
  const enhanceBadge = root.querySelector('[data-enhance-badge]');
  const enhanceDimsEl = root.querySelector('[data-enhance-dims]');
  const applyEnhancedBtn = root.querySelector('.vf-apply-enhanced-btn');
  const exportVectorBox = root.querySelector('.vf-export-vector');
  const exportEnhanceBox = root.querySelector('.vf-export-enhance');
  const enhanceExportButtons = [...root.querySelectorAll('[data-enhance-export]')];
  const advancedAccordion = root.querySelector('.vf-advanced');
  const layerHostEl = root.querySelector('.vf-layer-host');

  const undoBtn = root.querySelector('[data-top="undo"]');
  const redoBtn = root.querySelector('[data-top="redo"]');
  const resetBtns = [...root.querySelectorAll('[data-top="reset"], [data-top="reset-inline"]')];

  // ---- Sub-components ----
  const viewer = createComparisonViewer(
    root.querySelector('.vf-bay-stage'),
    root.querySelector('.vf-before-host'),
  );
  const validBadge = root.querySelector('.vf-valid-badge');
  const exportButtons = [...root.querySelectorAll('[data-export]')];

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
    statusMini.textContent =
      tone === 'busy' ? 'Working…' : tone === 'ok' ? 'Ready' : tone === 'error' ? 'Error' : 'Idle';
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

  function updateSampleButtons(activeKey) {
    activeSampleKey = activeKey;
    root.querySelectorAll('[data-sample]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.sample === activeKey);
    });
  }

  function updateStatsUi(validation) {
    const stats = computeVectorStats(layers, currentSvg);
    const alphaLabel = lastAnalysis ? (lastAnalysis.hasTransparency ? 'Preserved' : 'Opaque') : '—';
    const timeLabel = lastElapsedMs ? `${lastElapsedMs} ms` : '—';

    root.querySelector('[data-stat="layers"]').textContent = `${stats.visibleLayers}/${stats.totalLayers}`;
    root.querySelector('[data-stat="paths"]').textContent = stats.totalPaths.toLocaleString();
    root.querySelector('[data-stat="nodes"]').textContent = stats.totalNodes.toLocaleString();
    root.querySelector('[data-stat="size"]').textContent = formatBytes(stats.svgBytes);
    root.querySelector('[data-stat="time"]').textContent = timeLabel;
    root.querySelector('[data-stat="alpha"]').textContent = alphaLabel;

    // Update Hero Bay 1 HUD overlay
    const hudLayers = root.querySelector('[data-hud="layers"]');
    const hudPaths = root.querySelector('[data-hud="paths"]');
    const hudSize = root.querySelector('[data-hud="size"]');
    if (hudLayers) hudLayers.textContent = `${stats.visibleLayers} ${stats.visibleLayers === 1 ? 'layer' : 'layers'}`;
    if (hudPaths) hudPaths.textContent = `${stats.totalPaths.toLocaleString()} paths`;
    if (hudSize) hudSize.textContent = formatBytes(stats.svgBytes);

    if (alphaTimeMeta) {
      alphaTimeMeta.textContent = lastElapsedMs ? `${alphaLabel} · ${timeLabel}` : `Alpha: ${alphaLabel}`;
    }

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
    const outW = lastOutputWidth || sourceImage.outputWidth;
    const outH = lastOutputHeight || sourceImage.outputHeight;
    currentSvg = buildSvg({
      layers,
      width: outW,
      height: outH,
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
    const presetName = activePreset ? activePreset.name : 'Custom';
    presetMini.textContent = presetName;

    root.querySelectorAll('[data-preset-pill]').forEach((btn) => {
      const active = btn.dataset.presetPill === settings.presetId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });

    root.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      if (!(key in settings)) return;
      if (el.type === 'checkbox') el.checked = Boolean(settings[key]);
      else el.value = String(settings[key]);
    });

    const formatters = {
      colorCount: (v) => (settings.autoPalette ? 'Auto' : String(v)),
      preSharpen: (v) => `${v}%`,
      sharpenStrength: (v) => `${v}%`,
      clarityStrength: (v) => `${v}%`,
      denoiseStrength: (v) => `${v}%`,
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

    const isEnhance = Boolean(settings.enhanceMode);

    root.querySelector('#vf-colorCount').disabled = Boolean(settings.autoPalette || isEnhance);
    if (autoPaletteBtn) {
      autoPaletteBtn.classList.toggle('is-active', Boolean(settings.autoPalette));
      autoPaletteBtn.disabled = Boolean(isEnhance);
    }
    bgColorRow.hidden = settings.backgroundMode !== 'custom';

    // Sync FSR Upscaler & RCAS Sharpener panel
    if (enhanceCard) enhanceCard.hidden = !isEnhance;
    if (advancedAccordion) advancedAccordion.hidden = isEnhance;
    if (layerHostEl) layerHostEl.hidden = isEnhance;
    if (exportVectorBox) exportVectorBox.hidden = isEnhance;
    if (exportEnhanceBox) exportEnhanceBox.hidden = !isEnhance;

    if (isEnhance) {
      root.querySelectorAll('[data-upscale-factor]').forEach((btn) => {
        const active = Number(btn.dataset.upscaleFactor) === Number(settings.upscaleFactor);
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
      if (enhanceBadge) {
        enhanceBadge.textContent =
          Number(settings.upscaleFactor) === 1
            ? 'RCAS SHARPEN'
            : `${settings.upscaleFactor}× FSR + RCAS`;
      }
      if (enhanceDimsEl && sourceImage) {
        const factor = Number(settings.upscaleFactor) || 1;
        const cap = Math.min(1, MAX_UPSCALE_DIM / Math.max(sourceImage.workWidth * factor, sourceImage.workHeight * factor));
        const tw = Math.round(sourceImage.workWidth * factor * cap);
        const th = Math.round(sourceImage.workHeight * factor * cap);
        enhanceDimsEl.textContent = `→ ${tw} × ${th} px`;
      }
    }

    if (!isProcessing) {
      convertBtn.textContent = isEnhance ? '⚡ Enhance' : 'Convert';
    }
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
    convertBtn.textContent = busy
      ? settings.enhanceMode
        ? 'Enhancing…'
        : 'Working…'
      : settings.enhanceMode
        ? '⚡ Enhance'
        : 'Convert';
    cancelBtn.hidden = !busy;
    if (!busy) viewer.setBusyOverlay(false);
  }

  function rgbaToDataUrl(rgba, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
    return c.toDataURL('image/png');
  }

  function rgbaToBlob(rgba, w, h, mime = 'image/png', quality = 0.94) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
    return new Promise((resolve, reject) => {
      c.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(`Failed to encode ${mime}`))), mime, quality);
    });
  }

  function updateEnhanceExportButtons(enabled) {
    enhanceExportButtons.forEach((btn) => {
      btn.disabled = !enabled;
    });
    if (applyEnhancedBtn) applyEnhancedBtn.disabled = !enabled;
  }

  function handleEnhanceResult(res) {
    setBusy(false);
    setProgress(100, false);

    const previewUrl = rgbaToDataUrl(res.rgba, res.width, res.height);
    enhancedResult = {
      rgba: res.rgba,
      width: res.width,
      height: res.height,
      effectiveScale: res.effectiveScale,
      elapsedMs: res.elapsedMs,
      previewUrl,
    };

    if (autoLightForAi) {
      viewer.setChecker('dark');
      autoLightForAi = false;
    }

    const modeLabel =
      res.effectiveScale > 1.05
        ? `FSR ${res.effectiveScale}× Upscaled & Sharpened`
        : 'RCAS Sharpened Image';
    viewer.setHudTitle(modeLabel);
    viewer.setRasterOutput(
      previewUrl,
      res.effectiveScale > 1.05 ? `After · ${res.effectiveScale}× FSR` : 'After · Sharpened',
    );

    const hudLayers = root.querySelector('[data-hud="layers"]');
    const hudPaths = root.querySelector('[data-hud="paths"]');
    const hudSize = root.querySelector('[data-hud="size"]');
    if (hudLayers) hudLayers.textContent = `${res.width} × ${res.height} px`;
    if (hudPaths) hudPaths.textContent = `${res.effectiveScale}× FSR EASU`;
    if (hudSize) hudSize.textContent = `RCAS ${settings.sharpenStrength}%`;

    validBadge.textContent = `${res.effectiveScale}× Ready`;
    validBadge.dataset.valid = 'ok';
    updateEnhanceExportButtons(true);

    root.querySelector('[data-stat="time"]').textContent = `${res.elapsedMs} ms`;
    if (alphaTimeMeta) alphaTimeMeta.textContent = `${res.width}×${res.height} · ${res.elapsedMs} ms`;
    if (enhanceDimsEl) enhanceDimsEl.textContent = `${res.width} × ${res.height} px`;

    setStatus(
      `Enhanced "${sourceImage.name}" → ${res.width}×${res.height} (${res.effectiveScale}× FSR + RCAS ${settings.sharpenStrength}% in ${res.elapsedMs} ms)`,
      'ok',
    );
  }

  function startEnhanceConversion(jobId) {
    const scale = Number(settings.upscaleFactor) || 1;
    const msg =
      scale > 1
        ? `Upscaling ${scale}× with AMD FSR EASU + RCAS Sharpener…`
        : `Sharpening with AMD RCAS (${settings.sharpenStrength}%)…`;
    viewer.setBusyOverlay(true, msg);
    setStatus(msg, 'busy');
    setProgress(12, true);

    const w = ensureWorker();
    if (!w) {
      window.setTimeout(() => {
        try {
          const res = runImageEnhancePipeline(
            {
              rgba: sourceImage.rgba,
              width: sourceImage.workWidth,
              height: sourceImage.workHeight,
              scale,
              sharpen: settings.sharpenStrength,
              clarity: settings.clarityStrength,
              denoise: settings.denoiseStrength,
              maxOutputDim: MAX_UPSCALE_DIM,
            },
            (p) => {
              if (jobId === activeJobId) {
                setProgress(p.percent, true);
                setStatus(p.message, 'busy');
                viewer.setBusyOverlay(true, p.message);
              }
            },
          );
          if (jobId === activeJobId) handleEnhanceResult(res);
        } catch (err) {
          if (jobId === activeJobId) handlePipelineError(err.message);
        }
      }, 16);
      return;
    }

    w.onmessage = (event) => {
      const m = event.data;
      if (!m || m.jobId !== activeJobId) return;
      if (m.type === 'progress') {
        setProgress(m.percent, true);
        setStatus(m.message, 'busy');
        viewer.setBusyOverlay(true, m.message);
      } else if (m.type === 'enhance-result') {
        handleEnhanceResult({
          rgba: new Uint8ClampedArray(m.buffer),
          width: m.width,
          height: m.height,
          sourceWidth: m.sourceWidth,
          sourceHeight: m.sourceHeight,
          requestedScale: m.requestedScale,
          effectiveScale: m.effectiveScale,
          elapsedMs: m.elapsedMs,
        });
      } else if (m.type === 'error') {
        handlePipelineError(m.error);
      }
    };

    w.onerror = (err) => handlePipelineError(err.message || 'Enhancement worker failed.');

    const copy = new Uint8ClampedArray(sourceImage.rgba);
    w.postMessage(
      {
        type: 'enhance',
        jobId,
        buffer: copy.buffer,
        width: sourceImage.workWidth,
        height: sourceImage.workHeight,
        scale,
        sharpen: settings.sharpenStrength,
        clarity: settings.clarityStrength,
        denoise: settings.denoiseStrength,
        maxOutputDim: MAX_UPSCALE_DIM,
      },
      [copy.buffer],
    );
  }

  function dispatchVectorizePayload(jobId, payload, sourceIsAiLineArt = false) {
    const w = ensureWorker();
    if (!w) {
      window.setTimeout(() => {
        try {
          const result = runVectorizePipeline(
            {
              rgba: payload.rgba,
              workWidth: payload.workWidth,
              workHeight: payload.workHeight,
              outputWidth: payload.outputWidth,
              outputHeight: payload.outputHeight,
              settings: { ...settings },
              title: sourceImage.name,
              sourceIsAiLineArt,
            },
            (p) => {
              if (jobId === activeJobId) {
                setProgress(p.percent, true);
                setStatus(p.message, 'busy');
              }
            },
          );
          if (jobId === activeJobId) handlePipelineResult(result, sourceIsAiLineArt);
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
        handlePipelineResult(msg.result, sourceIsAiLineArt);
      } else if (msg.type === 'error') {
        handlePipelineError(msg.error);
      }
    };

    w.onerror = (err) => handlePipelineError(err.message || 'Worker processing failed.');

    const copy = new Uint8ClampedArray(payload.rgba);
    w.postMessage(
      {
        type: 'vectorize',
        jobId,
        buffer: copy.buffer,
        workWidth: payload.workWidth,
        workHeight: payload.workHeight,
        outputWidth: payload.outputWidth,
        outputHeight: payload.outputHeight,
        settings: { ...settings },
        title: sourceImage.name,
        sourceIsAiLineArt,
      },
      [copy.buffer],
    );
  }

  function startConversion() {
    if (!sourceImage) return;
    if (isProcessing) terminateWorker();

    const jobId = ++activeJobId;
    setBusy(true);
    setProgress(5, true);
    viewer.setErrorOverlay('');

    if (settings.enhanceMode) {
      startEnhanceConversion(jobId);
      return;
    }

    viewer.setHudTitle(null);
    setStatus('Vectorizing image…', 'busy');
    dispatchVectorizePayload(jobId, sourceImage);
  }

  function handlePipelineResult(result) {
    setBusy(false);
    setProgress(100, false);

    layers = result.layers;
    currentSvg = result.svg;
    lastAnalysis = result.analysis;
    lastElapsedMs = result.stats.elapsedMs;
    lastOutputWidth = result.outputWidth || sourceImage?.outputWidth || 0;
    lastOutputHeight = result.outputHeight || sourceImage?.outputHeight || 0;
    viewer.setHudTitle(null);

    history.past.length = 0;
    history.future.length = 0;
    updateHistoryButtons();
    layerManager.clearSelection();

    viewer.setSvg(currentSvg);
    layerManager.render(layers);
    updateStatsUi(result.validation);

    if (result.validation.valid) {
      setStatus(
        `Converted "${sourceImage.name}" → ${layers.length} ${layers.length === 1 ? 'layer' : 'layers'}, ${result.stats.totalPaths} paths (${lastElapsedMs} ms)`,
        'ok',
      );
    } else {
      setStatus(`Validation issue: ${result.validation.errors[0]}`, 'error');
    }
  }

  function handlePipelineError(msg) {
    setBusy(false);
    setProgress(0, false);
    viewer.setErrorOverlay(msg);
    setStatus(`Conversion error: ${msg}`, 'error');
  }

  function applyLoadedImage(payload, autoConvert = true, sampleKey = null) {
    sourceImage = payload;
    enhancedResult = null;
    updateEnhanceExportButtons(false);
    layers = [];
    currentSvg = '';
    lastElapsedMs = 0;
    lastAnalysis = null;
    convertBtn.disabled = false;
    updateSampleButtons(sampleKey);
    vpDimsEl.textContent = `${payload.outputWidth} × ${payload.outputHeight} px`;
    if (sourceFilenameEl) sourceFilenameEl.textContent = payload.name;
    viewer.setOriginal(payload.previewUrl, payload.outputWidth, payload.outputHeight);
    viewer.setSvg('');
    layerManager.render([]);
    updateStatsUi({ valid: false, errors: [] });
    setStatus(`Loaded "${payload.name}" (${payload.outputWidth}×${payload.outputHeight})`, 'ok');
    if (autoConvert) startConversion();
  }

  function loadSplashInitial(autoConvert = true) {
    setStatus('Loading splash.png…', 'busy');
    loadImageUrl(INITIAL_SPLASH_URL, INITIAL_SPLASH_NAME)
      .then((payload) => {
        if (!disposed) applyLoadedImage(payload, autoConvert, 'splash');
      })
      .catch(() => {
        if (!disposed) applyLoadedImage(createBuiltInSample('fantasy-knight'), autoConvert, 'fantasy-knight');
      });
  }

  // ---- Event Wiring ----
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatus(`Loading "${file.name}"…`, 'busy');
      applyLoadedImage(await loadImageFile(file), true, null);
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
      beforeCard?.classList.add('is-dragover');
      uploadDropbar?.classList.add('is-dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    root.addEventListener(evt, (e) => {
      e.preventDefault();
      beforeCard?.classList.remove('is-dragover');
      uploadDropbar?.classList.remove('is-dragover');
    });
  });
  root.addEventListener('drop', async (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      setStatus(`Loading "${file.name}"…`, 'busy');
      applyLoadedImage(await loadImageFile(file), true, null);
    } catch (err) {
      setStatus(err.message, 'error');
    }
  });

  // Sample switcher buttons in Bay 2 header
  root.querySelectorAll('[data-sample]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = btn.dataset.sample;
      if (sample === 'splash') {
        loadSplashInitial(true);
      } else {
        applyLoadedImage(createBuiltInSample(sample), true, sample);
      }
    });
  });

  // Header preset tabs + dropdown stay in sync
  const selectPreset = (presetId, autoRun = false) => {
    settings = applyPreset(settings, presetId);
    syncControlsFromSettings();
    const activePreset = PRESETS.find((p) => p.id === settings.presetId);
    if (sourceImage && autoRun) startConversion();
    else if (sourceImage) setStatus(`Preset "${activePreset?.name || presetId}" selected — click Convert.`, 'idle');
  };

  root.querySelectorAll('[data-preset-pill]').forEach((btn) => {
    btn.addEventListener('click', () => selectPreset(btn.dataset.presetPill, true));
  });
  presetSelect.addEventListener('change', () => selectPreset(presetSelect.value, false));

  // Inline Auto Palette toggle button in Bay 2
  autoPaletteBtn?.addEventListener('click', () => {
    settings.autoPalette = !settings.autoPalette;
    syncControlsFromSettings();
  });

  // FSR Upscaler factor chips + Apply Enhanced as Source + Enhanced Exports
  root.querySelectorAll('[data-upscale-factor]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.upscaleFactor = Number(btn.dataset.upscaleFactor) || 2;
      syncControlsFromSettings();
      if (sourceImage && settings.enhanceMode) startConversion();
    });
  });

  applyEnhancedBtn?.addEventListener('click', () => {
    if (!enhancedResult || !sourceImage) return;
    const base = sourceImage.name.replace(/\.[^.]+$/, '');
    const enhancedPayload = {
      name: `${base}-${enhancedResult.effectiveScale}x-sharp.png`,
      fileSize: 0,
      outputWidth: enhancedResult.width,
      outputHeight: enhancedResult.height,
      workWidth: enhancedResult.width,
      workHeight: enhancedResult.height,
      rgba: new Uint8ClampedArray(enhancedResult.rgba),
      previewUrl: enhancedResult.previewUrl,
    };
    settings = applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration');
    syncControlsFromSettings();
    applyLoadedImage(enhancedPayload, true, null);
  });

  enhanceExportButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!enhancedResult || !sourceImage) return;
      const fmt = btn.dataset.enhanceExport;
      const cleanBase = (sourceImage.name || 'artwork').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-');
      const tag = enhancedResult.effectiveScale > 1.05 ? `${enhancedResult.effectiveScale}x-fsr` : 'sharpened';
      try {
        const mime = fmt === 'webp' ? 'image/webp' : 'image/png';
        const ext = fmt === 'webp' ? 'webp' : 'png';
        const blob = await rgbaToBlob(enhancedResult.rgba, enhancedResult.width, enhancedResult.height, mime, 0.94);
        const filename = `${cleanBase}-${tag}.${ext}`;
        downloadBlob(blob, filename);
        setStatus(`Exported ${enhancedResult.width}×${enhancedResult.height} ${ext.toUpperCase()}: ${filename} (${formatBytes(blob.size)})`, 'ok');
      } catch (err) {
        setStatus(`Export failed: ${err.message}`, 'error');
      }
    });
  });

  // Settings inputs
  root.querySelectorAll('[data-setting]').forEach((el) => {
    const evtName = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
    el.addEventListener(evtName, () => {
      const key = el.dataset.setting;
      if (el.type === 'checkbox') settings[key] = el.checked;
      else if (el.type === 'range') settings[key] = Number(el.value);
      else settings[key] = el.value;
      syncControlsFromSettings();

      if (
        (key === 'backgroundColor' || key === 'backgroundMode') &&
        layers.length > 0 &&
        settings.backgroundMode !== 'remove-white'
      ) {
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

  const handleReset = () => {
    settings = applyPreset({ ...DEFAULT_SETTINGS }, 'clean-illustration');
    syncControlsFromSettings();
    viewer.resetView();
    if (sourceImage) startConversion();
    else setStatus('Controls reset to Clean Illustration.', 'idle');
  };
  resetBtns.forEach((btn) => btn.addEventListener('click', handleReset));

  async function handleExport(type) {
    if (!sourceImage || !currentSvg) return;
    const outW = lastOutputWidth || sourceImage.outputWidth;
    const outH = lastOutputHeight || sourceImage.outputHeight;
    try {
      if (type === 'svg') {
        const res = exportSvgFile(currentSvg, sourceImage.name);
        setStatus(`Exported validated SVG: ${res.filename}`, 'ok');
      } else if (type === 'png') {
        const res = await exportPngFile(currentSvg, outW, outH, sourceImage.name, 1);
        setStatus(`Exported Transparent PNG: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'png-hires') {
        const scale = Number(scaleSelect.value) || 2;
        const res = await exportPngFile(currentSvg, outW, outH, sourceImage.name, scale);
        setStatus(`Exported ${scale}× Hi-Res PNG: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'pdf') {
        const res = exportPdfFile({
          layers,
          width: outW,
          height: outH,
          backgroundMode: settings.backgroundMode,
          backgroundColor: settings.backgroundColor,
          sourceName: sourceImage.name,
        });
        setStatus(`Exported Vector PDF: ${res.filename} (${formatBytes(res.byteSize)})`, 'ok');
      } else if (type === 'zip') {
        const res = await exportLayersZip({
          layers,
          fullSvg: currentSvg,
          width: outW,
          height: outH,
          strokeBleed: settings.strokeBleed,
          sourceName: sourceImage.name,
        });
        setStatus(`Exported ${res.layerFiles} separated layers in ${res.filename}`, 'ok');
      }
    } catch (err) {
      setStatus(`Export failed: ${err.message}`, 'error');
    }
  }

  exportButtons.forEach((btn) => {
    btn.addEventListener('click', () => handleExport(btn.dataset.export));
  });

  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      undoBtn.click();
    } else if (
      (e.ctrlKey || e.metaKey) &&
      (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
    ) {
      e.preventDefault();
      redoBtn.click();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  syncControlsFromSettings();
  updateHistoryButtons();
  updateExportButtons(false);

  let disposed = false;
  // Auto-load splash.png immediately on open so both Hero Vector SVG & Source viewports are alive.
  loadSplashInitial(true);

  return () => {
    disposed = true;
    activeJobId++;
    terminateWorker();
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
  };
}
