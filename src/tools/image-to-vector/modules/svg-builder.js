/**
 * Editable SVG Builder.
 *
 * Generates clean, standards-compliant SVG XML with:
 * - Accurate viewBox and dimensions
 * - Preserved transparency (no forced backdrop unless backgroundMode === 'custom')
 * - Semantic `<g>` colour groups with `fill-rule="evenodd"` for hole preservation
 * - Real editable `<path d="..." />` vector geometry
 * - Optional subtle anti-seam stroke bleed (0.25–0.45px) to eliminate browser hairline gaps
 * - Zero embedded raster `<image>` elements
 */

function escapeXmlAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function slugId(str, fallback = 'layer') {
  const s = String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s ? `vf-${s}` : fallback;
}

/**
 * Build a complete SVG string from structured VectorForge layers.
 * @param {object} opts
 * @param {Array<object>} opts.layers
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {string} [opts.backgroundMode]
 * @param {string} [opts.backgroundColor]
 * @param {number} [opts.strokeBleed]
 * @param {string} [opts.title]
 * @param {string|null} [opts.onlyLayerId]
 */
export function buildSvg({
  layers,
  width,
  height,
  backgroundMode = 'transparent',
  backgroundColor = '#10100E',
  strokeBleed = 0.35,
  title = 'AssetBench Image to SVG Converter Artwork',
  onlyLayerId = null,
}) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const bleed = Number(strokeBleed) || 0;

  const activeLayers = onlyLayerId
    ? layers.filter((l) => l.id === onlyLayerId)
    : layers.filter((l) => l.visible);

  const lines = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="geometricPrecision">`,
  );
  lines.push(`  <title>${escapeXmlAttr(title)}</title>`);

  if (!onlyLayerId && backgroundMode === 'custom' && backgroundColor) {
    lines.push(
      `  <rect id="vf-background" x="0" y="0" width="${w}" height="${h}" fill="${escapeXmlAttr(backgroundColor)}" />`,
    );
  }

  for (let i = 0; i < activeLayers.length; i++) {
    const layer = activeLayers[i];
    if (!layer.shapes || layer.shapes.length === 0) continue;

    const groupId = `${slugId(layer.name, `layer-${i + 1}`)}-${i + 1}`;
    if (layer.strokeOnly) {
      const sw = Number(layer.strokeWidth) || 1.5;
      lines.push(
        `  <g id="${escapeXmlAttr(groupId)}" data-layer-id="${escapeXmlAttr(layer.id)}" data-layer-name="${escapeXmlAttr(layer.name)}" fill="none" stroke="${escapeXmlAttr(layer.color)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">`,
      );
    } else {
      const strokeAttrs =
        bleed > 0
          ? ` stroke="${escapeXmlAttr(layer.color)}" stroke-width="${bleed}" stroke-linejoin="round"`
          : '';
      lines.push(
        `  <g id="${escapeXmlAttr(groupId)}" data-layer-id="${escapeXmlAttr(layer.id)}" data-layer-name="${escapeXmlAttr(layer.name)}" fill="${escapeXmlAttr(layer.color)}" fill-rule="evenodd"${strokeAttrs}>`,
      );
    }

    for (let s = 0; s < layer.shapes.length; s++) {
      const shape = layer.shapes[s];
      lines.push(`    <path d="${shape.d}" />`);
    }

    lines.push('  </g>');
  }

  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Compute live statistics for a layer array + SVG string.
 */
export function computeVectorStats(layers, svgText) {
  let visibleLayers = 0;
  let totalPaths = 0;
  let totalNodes = 0;

  for (const l of layers) {
    if (!l.visible) continue;
    visibleLayers++;
    totalPaths += l.pathCount || l.shapes.length;
    totalNodes += l.nodeCount || 0;
  }

  return {
    totalLayers: layers.length,
    visibleLayers,
    totalPaths,
    totalNodes,
    svgBytes: svgText ? new TextEncoder().encode(svgText).length : 0,
  };
}

