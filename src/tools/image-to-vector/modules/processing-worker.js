/**
 * VectorForge Processing Pipeline & Web Worker.
 *
 * Exports `runVectorizePipeline` (usable directly in Node.js tests or main thread fallback)
 * AND runs as a dedicated ES Module Web Worker when instantiated via `new Worker(...)`.
 */

import { analyzeImage } from './image-analysis.js';
import { quantizeColors } from './colour-quantizer.js';
import { mergeShades } from './shade-merger.js';
import { segmentRegions } from './segmentation.js';
import { extractAllContours } from './contour-extractor.js';
import { generateVectorLayers } from './path-generator.js';
import { buildSvg, computeVectorStats } from './svg-builder.js';
import { validateSvg } from './svg-validator.js';
import { applyRcasSharpen, runImageEnhancePipeline } from './image-enhancer.js';

/**
 * Execute the complete image-to-vector pipeline on an RGBA buffer.
 *
 * @param {object} job
 * @param {Uint8ClampedArray|Uint8Array} job.rgba
 * @param {number} job.workWidth
 * @param {number} job.workHeight
 * @param {number} job.outputWidth
 * @param {number} job.outputHeight
 * @param {object} job.settings
 * @param {string} [job.title]
 * @param {(progress: { stage: string, percent: number, message: string }) => void} [onProgress]
 */
export function runVectorizePipeline(job, onProgress = () => {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { rgba, workWidth, workHeight, outputWidth, outputHeight, settings, title } = job;

  onProgress({ stage: 'analyze', percent: 8, message: 'Analyzing image colours, edges and transparency…' });
  const analysis = analyzeImage(rgba, workWidth, workHeight);

  const effectiveSettings = {
    ...settings,
    colorCount: settings.autoPalette
      ? analysis.recommendedColors
      : Math.max(2, Math.min(64, Math.round(settings.colorCount || 8))),
  };

  let workingRgba = rgba;
  const preSharpenAmt = Number(effectiveSettings.preSharpen) || 0;
  if (preSharpenAmt > 0) {
    onProgress({
      stage: 'sharpen',
      percent: 16,
      message: `Pre-sharpening edges with RCAS (${Math.round(preSharpenAmt)}%)…`,
    });
    workingRgba = applyRcasSharpen(rgba, workWidth, workHeight, {
      strength: preSharpenAmt / 100,
      clarity: (preSharpenAmt / 100) * 0.2,
      denoise: 0.15,
    });
  }

  onProgress({
    stage: 'quantize',
    percent: 24,
    message: `Clustering perceptual OKLab palette (${effectiveSettings.colorCount} colours)…`,
  });
  const quantized = quantizeColors(workingRgba, workWidth, workHeight, effectiveSettings);

  onProgress({ stage: 'merge', percent: 44, message: 'Merging similar shades and protecting outlines…' });
  const merged = mergeShades(quantized.labels, quantized.palette, effectiveSettings);

  onProgress({ stage: 'segment', percent: 60, message: 'Segmenting regions and removing micro-speckles…' });
  const segmented = segmentRegions(merged.labels, merged.palette, workWidth, workHeight, effectiveSettings);

  onProgress({ stage: 'contour', percent: 76, message: 'Extracting exact boundaries and interior holes…' });
  const contourGroups = extractAllContours(segmented.labels, segmented.palette, workWidth, workHeight);

  onProgress({ stage: 'optimize', percent: 88, message: 'Fitting Cubic Bézier curves and optimizing paths…' });
  const layers = generateVectorLayers(
    contourGroups,
    outputWidth,
    outputHeight,
    workWidth,
    workHeight,
    effectiveSettings,
  );

  onProgress({ stage: 'build', percent: 95, message: 'Building and validating editable SVG…' });
  const svg = buildSvg({
    layers,
    width: outputWidth,
    height: outputHeight,
    backgroundMode: effectiveSettings.backgroundMode,
    backgroundColor: effectiveSettings.backgroundColor,
    strokeBleed: effectiveSettings.strokeBleed,
    title: title || 'AssetBench Image to SVG Converter Artwork',
  });

  const validation = validateSvg(svg);
  const stats = computeVectorStats(layers, svg);
  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

  onProgress({ stage: 'done', percent: 100, message: `Vectorized in ${elapsedMs} ms` });

  return {
    analysis,
    layers,
    svg,
    validation,
    stats: {
      ...stats,
      regionCount: segmented.regionCount,
      removedRegions: segmented.removedRegions,
      elapsedMs,
      effectiveColors: layers.length,
    },
    outputWidth,
    outputHeight,
    workWidth,
    workHeight,
  };
}

// Web Worker message handler
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'enhance') {
      try {
        const rgba = new Uint8ClampedArray(msg.buffer);
        const res = runImageEnhancePipeline(
          {
            rgba,
            width: msg.width,
            height: msg.height,
            scale: msg.scale,
            sharpen: msg.sharpen,
            clarity: msg.clarity,
            denoise: msg.denoise,
            maxOutputDim: msg.maxOutputDim,
          },
          (progress) => {
            self.postMessage({ type: 'progress', jobId: msg.jobId, ...progress });
          },
        );
        const outBuf = res.rgba.buffer;
        self.postMessage(
          {
            type: 'enhance-result',
            jobId: msg.jobId,
            buffer: outBuf,
            width: res.width,
            height: res.height,
            sourceWidth: res.sourceWidth,
            sourceHeight: res.sourceHeight,
            requestedScale: res.requestedScale,
            effectiveScale: res.effectiveScale,
            elapsedMs: res.elapsedMs,
          },
          [outBuf],
        );
      } catch (err) {
        self.postMessage({
          type: 'error',
          jobId: msg.jobId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type !== 'vectorize') return;

    try {
      const rgba = new Uint8ClampedArray(msg.buffer);
      const result = runVectorizePipeline(
        {
          rgba,
          workWidth: msg.workWidth,
          workHeight: msg.workHeight,
          outputWidth: msg.outputWidth,
          outputHeight: msg.outputHeight,
          settings: msg.settings,
          title: msg.title,
          sourceIsAiLineArt: Boolean(msg.sourceIsAiLineArt),
        },
        (progress) => {
          self.postMessage({ type: 'progress', jobId: msg.jobId, ...progress });
        },
      );
      self.postMessage({ type: 'result', jobId: msg.jobId, result });
    } catch (err) {
      self.postMessage({
        type: 'error',
        jobId: msg.jobId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}

