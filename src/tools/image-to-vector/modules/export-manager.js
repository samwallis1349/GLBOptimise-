/**
 * VectorForge Export Manager.
 *
 * Implements all 6 real, validated exports:
 * 1. SVG (clean editable vector XML)
 * 2. Transparent PNG (1x rasterized from vector SVG)
 * 3. High-Resolution PNG (2x / 3x / 4x scale)
 * 4. Genuine Vector PDF 1.4 (direct PDF vector path operators m/l/c/h/f*, zero rasterization!)
 * 5. Individual Colour-Layer SVG
 * 6. ZIP bundle containing full SVG, every separated layer SVG, and palette.json (via JSZip)
 */

import JSZip from 'jszip';
import { downloadBlob } from '../../../shared/utils/download.js';
import { buildSvg } from './svg-builder.js';
import { validateSvg } from './svg-validator.js';

function cleanBaseName(name) {
  return (name || 'vectorforge-artwork')
    .replace(/\.(png|jpe?g|webp|svg|pdf|zip)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'vectorforge-artwork';
}

function hexToRgb01(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [r.toFixed(4), g.toFixed(4), b.toFixed(4)];
}

/**
 * Convert an SVG path `d` string (with M, L, C, Z commands) into PDF 1.4 vector operators.
 * Flips Y coordinate into PDF bottom-left origin.
 */
function svgPathToPdfOps(d, pageHeight, strokeOnly = false) {
  const tokens = d.match(/[MLCZmlcz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return '';

  const ops = [];
  let i = 0;
  let cmd = '';

  const f = (n) => Number(n).toFixed(2).replace(/\.00$/, '');
  const fy = (y) => f(pageHeight - Number(y));

  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[MLCZmlcz]$/.test(tk)) {
      cmd = tk.toUpperCase();
      i++;
      if (cmd === 'Z') {
        ops.push('h');
      }
      continue;
    }

    if (cmd === 'M' && i + 1 < tokens.length) {
      ops.push(`${f(tokens[i])} ${fy(tokens[i + 1])} m`);
      i += 2;
      cmd = 'L';
    } else if (cmd === 'L' && i + 1 < tokens.length) {
      ops.push(`${f(tokens[i])} ${fy(tokens[i + 1])} l`);
      i += 2;
    } else if (cmd === 'C' && i + 5 < tokens.length) {
      ops.push(
        `${f(tokens[i])} ${fy(tokens[i + 1])} ${f(tokens[i + 2])} ${fy(tokens[i + 3])} ${f(tokens[i + 4])} ${fy(tokens[i + 5])} c`,
      );
      i += 6;
    } else {
      i++;
    }
  }

  // Stroke (`S`) for stroke-only paths, even-odd fill (`f*`) for solid colour layers
  ops.push(strokeOnly ? 'S' : 'f*');
  return ops.join('\n');
}

/**
 * Build a genuine, standards-compliant PDF 1.4 document containing pure vector paths.
 * Works in both Browser and Node.js (zero external dependencies).
 */
export function buildVectorPdfBytes({ layers, width, height, backgroundMode = 'transparent', backgroundColor = '#10100E' }) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));

  const streamLines = [];
  streamLines.push('q');

  if (backgroundMode === 'custom' && backgroundColor) {
    const [r, g, b] = hexToRgb01(backgroundColor);
    streamLines.push(`${r} ${g} ${b} rg`);
    streamLines.push(`0 0 ${w} ${h} re f`);
  }

  for (const layer of layers) {
    if (!layer.visible || !layer.shapes || layer.shapes.length === 0) continue;
    const [r, g, b] = hexToRgb01(layer.color);
    if (layer.strokeOnly) {
      const sw = Number(layer.strokeWidth) || 1.5;
      streamLines.push(`${r} ${g} ${b} RG`);
      streamLines.push(`${sw} w 1 J 1 j`);
    } else {
      streamLines.push(`${r} ${g} ${b} rg`);
    }
    for (const shape of layer.shapes) {
      const ops = svgPathToPdfOps(shape.d, h, Boolean(layer.strokeOnly));
      if (ops) streamLines.push(ops);
    }
  }

  streamLines.push('Q');
  const contentStream = streamLines.join('\n') + '\n';
  const enc = new TextEncoder();
  const streamByteLen = enc.encode(contentStream).length;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 4 0 R /Resources << >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  let body = header;
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(enc.encode(body).length);
    body += obj;
  }

  const xrefOffset = enc.encode(body).length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return enc.encode(body + xref + trailer);
}

/**
 * Render an SVG string to a transparent PNG Blob at the requested scale factor.
 */
export async function renderSvgToPngBlob(svgText, width, height, scale = 1) {
  const validation = validateSvg(svgText);
  if (!validation.valid) {
    throw new Error(`Cannot export PNG — invalid SVG: ${validation.errors[0]}`);
  }

  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to rasterize SVG to PNG.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas failed to encode PNG blob.'));
      }, 'image/png');
    });

    return pngBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Export validated full SVG.
 */
export function exportSvgFile(svgText, sourceName) {
  const validation = validateSvg(svgText);
  if (!validation.valid) {
    throw new Error(`SVG validation failed: ${validation.errors.join(' ')}`);
  }
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const filename = `${cleanBaseName(sourceName)}.svg`;
  downloadBlob(blob, filename);
  return { filename, validation };
}

/**
 * Export Transparent or High-Resolution PNG from the live vector SVG.
 */
export async function exportPngFile(svgText, width, height, sourceName, scale = 1) {
  const blob = await renderSvgToPngBlob(svgText, width, height, scale);
  const suffix = scale > 1 ? `-${scale}x` : '';
  const filename = `${cleanBaseName(sourceName)}${suffix}.png`;
  downloadBlob(blob, filename);
  return { filename, byteSize: blob.size };
}

/**
 * Export Genuine Vector PDF.
 */
export function exportPdfFile({ layers, width, height, backgroundMode, backgroundColor, sourceName }) {
  const svgCheck = buildSvg({ layers, width, height, backgroundMode, backgroundColor });
  const validation = validateSvg(svgCheck);
  if (!validation.valid) {
    throw new Error(`PDF export blocked — invalid vector artwork: ${validation.errors[0]}`);
  }
  const pdfBytes = buildVectorPdfBytes({ layers, width, height, backgroundMode, backgroundColor });
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const filename = `${cleanBaseName(sourceName)}.pdf`;
  downloadBlob(blob, filename);
  return { filename, byteSize: pdfBytes.byteLength };
}

/**
 * Export a single colour layer as a standalone validated SVG.
 */
export function exportSingleLayerSvg({ layers, layerId, width, height, strokeBleed, sourceName }) {
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) throw new Error('Layer not found.');

  const layerSvg = buildSvg({
    layers,
    width,
    height,
    backgroundMode: 'transparent',
    strokeBleed,
    title: `${layer.name} (${layer.color})`,
    onlyLayerId: layerId,
  });

  const validation = validateSvg(layerSvg);
  if (!validation.valid) {
    throw new Error(`Layer SVG invalid: ${validation.errors[0]}`);
  }

  const safeLayer = cleanBaseName(layer.name);
  const filename = `${cleanBaseName(sourceName)}-${safeLayer}.svg`;
  const blob = new Blob([layerSvg], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, filename);
  return { filename, validation };
}

/**
 * Export a ZIP archive containing the full SVG, every separated colour-layer SVG, and palette.json.
 */
export async function exportLayersZip({
  layers,
  fullSvg,
  width,
  height,
  strokeBleed,
  sourceName,
}) {
  const validation = validateSvg(fullSvg);
  if (!validation.valid) {
    throw new Error(`ZIP export blocked — invalid SVG: ${validation.errors[0]}`);
  }

  const base = cleanBaseName(sourceName);
  const zip = new JSZip();
  zip.file(`${base}-full.svg`, fullSvg);

  const layersFolder = zip.folder('layers');
  const manifest = [];

  layers.forEach((layer, idx) => {
    if (!layer.shapes || layer.shapes.length === 0) return;
    const layerSvg = buildSvg({
      layers,
      width,
      height,
      backgroundMode: 'transparent',
      strokeBleed,
      title: `${layer.name} (${layer.color})`,
      onlyLayerId: layer.id,
    });
    const num = String(idx + 1).padStart(2, '0');
    const file = `${num}-${cleanBaseName(layer.name)}.svg`;
    layersFolder.file(file, layerSvg);
    manifest.push({
      index: idx + 1,
      id: layer.id,
      name: layer.name,
      color: layer.color,
      visible: layer.visible,
      pathCount: layer.pathCount,
      file: `layers/${file}`,
    });
  });

  zip.file('palette.json', JSON.stringify({ width, height, layers: manifest }, null, 2));

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${base}-vector-layers.zip`;
  downloadBlob(blob, filename);
  return { filename, byteSize: blob.size, layerFiles: manifest.length };
}

