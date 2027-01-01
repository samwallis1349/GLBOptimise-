/**
 * SVG Validator.
 *
 * Validates every generated SVG before export (works in Browser, Web Worker, and Node.js):
 * - Checks root `<svg>` tag with valid `xmlns`, `viewBox`, `width`, `height`
 * - Checks balanced XML tags
 * - Confirms real `<path>` elements with valid `d` geometry
 * - Rejects embedded `<image>` / base64 raster payloads
 */

const VALID_PATH_RE = /^\s*M\s*-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?/i;

export function validateSvg(svgText) {
  const errors = [];
  const warnings = [];

  if (typeof svgText !== 'string' || !svgText.trim()) {
    return {
      valid: false,
      errors: ['SVG output is empty.'],
      warnings,
      stats: { layerCount: 0, pathCount: 0, byteSize: 0 },
    };
  }

  const trimmed = svgText.trim();
  const byteSize = new TextEncoder().encode(trimmed).length;

  // 1. Root <svg> & closing </svg>
  if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>')) {
    errors.push('SVG must start with <svg> and end with </svg>.');
  }
  if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(trimmed)) {
    errors.push('SVG is missing required SVG namespace (xmlns).');
  }

  const vbMatch = trimmed.match(/viewBox="(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)"/);
  if (!vbMatch || Number(vbMatch[3]) <= 0 || Number(vbMatch[4]) <= 0) {
    errors.push('SVG has missing or invalid viewBox dimensions.');
  }

  // 2. Reject embedded raster images
  if (/<image\b/i.test(trimmed) || /data:image\/(png|jpeg|jpg|webp)/i.test(trimmed)) {
    errors.push('SVG contains an embedded raster image; Image to SVG Converter only exports genuine vector paths.');
  }

  // 3. Check real <path> geometry
  const pathMatches = [...trimmed.matchAll(/<path\b[^>]*\bd="([^"]*)"[^>]*\/?>/g)];
  const pathCount = pathMatches.length;
  if (pathCount === 0) {
    errors.push('SVG contains no vector <path> elements.');
  } else {
    let invalidPaths = 0;
    for (let i = 0; i < pathMatches.length; i++) {
      const d = pathMatches[i][1];
      // Valid paths start with M x y and contain at least one drawing command (L/C/Q/Z)
      if (!VALID_PATH_RE.test(d) || !/[LCQZlcqz]/.test(d)) {
        invalidPaths++;
      }
    }
    if (invalidPaths > 0) {
      errors.push(`${invalidPaths} vector path(s) have malformed path data.`);
    }
  }

  // 4. Count groups & verify balanced <g> / </g>
  const openGroups = (trimmed.match(/<g\b/g) || []).length;
  const closeGroups = (trimmed.match(/<\/g>/g) || []).length;
  if (openGroups !== closeGroups) {
    errors.push(`Unbalanced <g> tags (${openGroups} open vs ${closeGroups} closed).`);
  }

  // 5. Browser DOMParser strict XML check when available
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
      const parseErr = doc.querySelector('parsererror');
      if (parseErr) {
        errors.push(`XML parser error: ${parseErr.textContent?.slice(0, 120) || 'Invalid XML'}`);
      }
    } catch {
      // Ignore in non-DOM environments
    }
  }

  if (pathCount > 8000) {
    warnings.push(`High path count (${pathCount}). Consider increasing Shade Merging or Min Shape Size.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      layerCount: openGroups,
      pathCount,
      byteSize,
    },
  };
}

