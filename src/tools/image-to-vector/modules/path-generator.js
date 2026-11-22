/**
 * Path & Layer Generator.
 *
 * Converts optimized contours into structured, editable VectorForge colour layers,
 * orders layers cleanly (painter's order: largest base fills first, outlines & highlights on top),
 * and provides pure immutable layer operations (rename, recolor, toggle, delete, merge, split).
 */

import { optimizeLayerContours } from './path-optimizer.js';

/**
 * Generate a human-readable colour name from RGB values.
 */
export function describeColorName(r, g, b, isOutline, isHighlight) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 510;
  const d = max - min;
  const s = d === 0 ? 0 : d / (255 - Math.abs(max + min - 255));

  if (isOutline && l < 0.18) return 'Ink Outline';
  if (l < 0.12) return 'Deep Black';
  if (l > 0.92 && s < 0.15) return isHighlight ? 'Pure Highlight' : 'Pure White';
  if (s < 0.12) {
    if (l < 0.35) return 'Charcoal Grey';
    if (l < 0.65) return 'Mid Grey';
    return 'Silver Grey';
  }

  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }

  const tone = l < 0.32 ? 'Dark ' : l > 0.72 ? 'Light ' : '';
  if (h < 18 || h >= 342) return `${tone}Crimson`;
  if (h < 42) return `${tone}Amber`;
  if (h < 68) return `${tone}Gold`;
  if (h < 150) return `${tone}Emerald`;
  if (h < 195) return `${tone}Teal`;
  if (h < 250) return `${tone}Cobalt`;
  if (h < 292) return `${tone}Violet`;
  return `${tone}Magenta`;
}

/**
 * Generate structured colour layers from extracted contours.
 */
export function generateVectorLayers(contourGroups, outputWidth, outputHeight, workWidth, workHeight, settings) {
  const scaleX = outputWidth / Math.max(1, workWidth);
  const scaleY = outputHeight / Math.max(1, workHeight);
  const totalPixels = Math.max(1, workWidth * workHeight);

  const layers = [];
  const nameCounts = new Map();

  for (let i = 0; i < contourGroups.length; i++) {
    const group = contourGroups[i];
    const pal = group.paletteEntry;
    const shapes = optimizeLayerContours(group.loops, scaleX, scaleY, settings);
    if (shapes.length === 0) continue;

    const baseName = describeColorName(pal.r, pal.g, pal.b, pal.isOutline, pal.isHighlight);
    const seen = (nameCounts.get(baseName) || 0) + 1;
    nameCounts.set(baseName, seen);
    const name = seen === 1 ? baseName : `${baseName} ${seen}`;

    let nodeCount = 0;
    let totalArea = 0;
    for (let s = 0; s < shapes.length; s++) {
      nodeCount += shapes[s].nodeCount;
      totalArea += shapes[s].area;
    }

    layers.push({
      id: `vf-layer-${i + 1}`,
      name,
      color: pal.hex,
      originalColor: pal.hex,
      visible: true,
      isOutline: Boolean(pal.isOutline),
      isHighlight: Boolean(pal.isHighlight),
      pixelCount: pal.count,
      areaRatio: pal.count / totalPixels,
      totalArea,
      pathCount: shapes.length,
      nodeCount,
      shapes,
    });
  }

  // Painter's order: large background/base fills first, highlights above midtones, dark ink outlines on top
  layers.sort((a, b) => {
    if (a.isOutline !== b.isOutline) return a.isOutline ? 1 : -1;
    if (a.isHighlight !== b.isHighlight) return a.isHighlight ? 1 : -1;
    return b.pixelCount - a.pixelCount;
  });

  // Assign clean sequential IDs after sorting
  layers.forEach((layer, idx) => {
    layer.id = `layer-${idx + 1}`;
  });

  return layers;
}

/**
 * Merge multiple layers by ID into a single colour layer (retaining the first selected layer's colour/name).
 */
export function mergeLayersByIds(layers, idsToMerge) {
  const idSet = new Set(idsToMerge);
  if (idSet.size < 2) return layers;

  const targets = layers.filter((l) => idSet.has(l.id));
  if (targets.length < 2) return layers;

  const primary = targets[0];
  const mergedShapes = targets.flatMap((l) => l.shapes);
  const merged = {
    ...primary,
    name: `${primary.name} (Merged)`,
    pixelCount: targets.reduce((s, l) => s + l.pixelCount, 0),
    areaRatio: targets.reduce((s, l) => s + l.areaRatio, 0),
    totalArea: targets.reduce((s, l) => s + l.totalArea, 0),
    pathCount: mergedShapes.length,
    nodeCount: mergedShapes.reduce((s, sh) => s + sh.nodeCount, 0),
    shapes: mergedShapes,
  };

  let inserted = false;
  const next = [];
  for (const l of layers) {
    if (idSet.has(l.id)) {
      if (!inserted) {
        next.push(merged);
        inserted = true;
      }
    } else {
      next.push(l);
    }
  }
  return next;
}

/**
 * Split a multi-shape layer into individual shape layers (capped to top 8 largest sub-shapes
 * so splitting a busy layer stays manageable).
 */
export function splitLayerById(layers, layerId) {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return layers;
  const target = layers[idx];
  if (target.shapes.length < 2) return layers;

  const sorted = [...target.shapes].sort((a, b) => b.area - a.area);
  const maxSplits = 8;
  const groups = [];
  for (let i = 0; i < Math.min(sorted.length, maxSplits - 1); i++) {
    groups.push([sorted[i]]);
  }
  if (sorted.length >= maxSplits) {
    groups.push(sorted.slice(maxSplits - 1));
  } else if (sorted.length > groups.length) {
    groups.push([sorted[sorted.length - 1]]);
  }

  const splitLayers = groups.map((shapes, gIdx) => ({
    ...target,
    id: `${target.id}-part-${gIdx + 1}-${Date.now().toString(36).slice(-3)}`,
    name: `${target.name} · Part ${gIdx + 1}`,
    pathCount: shapes.length,
    nodeCount: shapes.reduce((s, sh) => s + sh.nodeCount, 0),
    totalArea: shapes.reduce((s, sh) => s + sh.area, 0),
    shapes,
  }));

  const next = [...layers];
  next.splice(idx, 1, ...splitLayers);
  return next;
}

