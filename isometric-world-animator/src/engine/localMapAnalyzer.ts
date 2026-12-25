import { DetectedRegion, MapAnalysisResult, SemanticCategory, TimeOfDayStage } from '../types/animator';
import { MaskManager } from './MaskManager';

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

/**
 * Local client-side pixel segmentation & region extraction engine.
 * Runs in <100ms with zero API dependencies, producing crisp editable masks
 * directly from the uploaded map's actual pixel color/luminance/spatial features.
 */
export function runLocalMapSegmentation(
  img: HTMLImageElement,
  maskManager: MaskManager
): MapAnalysisResult {
  const w = 384;
  const aspect = (img.naturalWidth || img.width || 16) / Math.max(1, img.naturalHeight || img.height || 9);
  const h = Math.max(64, Math.round(w / aspect));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const total = w * h;
  const waterArr = new Uint8Array(total);
  const waterfallArr = new Uint8Array(total);
  const foliageArr = new Uint8Array(total);
  const grassArr = new Uint8Array(total);
  const windowArr = new Uint8Array(total);
  const lanternArr = new Uint8Array(total);
  const magicArr = new Uint8Array(total);
  const skyArr = new Uint8Array(total);
  const buildingArr = new Uint8Array(total);
  const smokeArr = new Uint8Array(total);

  let avgLuma = 0;
  let blueWaterPixels = 0;
  let greenFoliagePixels = 0;
  let darkPixels = 0;
  let warmGlowPixels = 0;
  let cyanNeonPixels = 0;

  for (let y = 0; y < h; y++) {
    const yn = y / h;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const idx = i * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const [hue, sat, val] = rgbToHsv(r, g, b);
      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      avgLuma += luma;
      if (luma < 0.25) darkPixels++;

      // Sky detection: upper 24% band with smooth sky-like hues or low local texture
      if (yn < 0.24) {
        const isSkyHue = (hue >= 180 && hue <= 265) || (hue <= 45 && sat > 0.15) || (val < 0.35 && hue >= 190 && hue <= 255);
        if (isSkyHue) {
          const fade = Math.max(0, 1 - yn / 0.24);
          skyArr[i] = Math.round(fade * 240);
        }
      }

      // Water detection: blue/teal/cyan hues below the sky horizon
      if (yn > 0.12 && hue >= 170 && hue <= 232 && sat >= 0.2 && val >= 0.18) {
        // Distinguish bright white-cyan vertical waterfall foam vs deeper blue pond/river
        if (val > 0.72 && sat < 0.52 && yn < 0.7) {
          waterfallArr[i] = 235;
          waterArr[i] = 160;
        } else {
          waterArr[i] = Math.min(255, Math.round((sat * 1.4 + 0.35) * 230));
          blueWaterPixels++;
        }
        if (hue >= 172 && hue <= 202 && sat > 0.45 && val > 0.74) {
          cyanNeonPixels++;
          magicArr[i] = 240;
        }
      }

      // Trees & foliage vs bright grass meadows
      if (yn > 0.04 && hue >= 68 && hue <= 156 && sat >= 0.22 && val >= 0.12 && val <= 0.78) {
        if (val > 0.44 && hue < 105) {
          grassArr[i] = 215;
          foliageArr[i] = 110;
        } else {
          foliageArr[i] = 225;
        }
        greenFoliagePixels++;
      }

      // Warm glowing windows / lanterns / torches (high luminance warm amber/yellow/orange spots)
      if (yn > 0.1 && hue >= 16 && hue <= 56 && sat >= 0.45 && val >= 0.68) {
        windowArr[i] = 240;
        lanternArr[i] = 200;
        warmGlowPixels++;
      } else if (yn > 0.12 && hue >= 174 && hue <= 204 && sat >= 0.48 && val >= 0.78) {
        // Glowing cyan bollards / neon signs
        lanternArr[i] = 210;
        magicArr[i] = 245;
        cyanNeonPixels++;
      }

      // Structural buildings (warm wood/roof/stone mid-low saturation masonry) as depth occluder
      if (yn > 0.15 && waterArr[i] < 40 && foliageArr[i] < 40 && skyArr[i] < 40) {
        if ((hue >= 12 && hue <= 48 && sat >= 0.15 && sat <= 0.65 && val >= 0.25 && val <= 0.8) || (sat < 0.22 && val >= 0.22 && val <= 0.68)) {
          buildingArr[i] = 195;
        }
      }

      // Pale grey vertical wisps or dark chimney caps for smoke/steam hints
      if (yn > 0.08 && yn < 0.72 && sat < 0.16 && val > 0.62 && val < 0.88 && waterArr[i] < 30 && skyArr[i] < 30) {
        smokeArr[i] = 160;
      }
    }
  }

  // Write pixel-accurate masks straight into MaskManager (razor-sharp shorelines for water!)
  maskManager.writeAlphaArray('mask-water', waterArr, w, h, 0.6);
  maskManager.writeAlphaArray('mask-river', waterArr, w, h, 0.6);
  maskManager.writeAlphaArray('mask-waterfall', waterfallArr, w, h, 1);
  maskManager.writeAlphaArray('mask-foliage', foliageArr, w, h, 2);
  maskManager.writeAlphaArray('mask-grass', grassArr, w, h, 2);
  maskManager.writeAlphaArray('mask-windows', windowArr, w, h, 3);
  maskManager.writeAlphaArray('mask-lanterns', lanternArr, w, h, 3);
  maskManager.writeAlphaArray('mask-streetlights', lanternArr, w, h, 3);
  maskManager.writeAlphaArray('mask-torches', lanternArr, w, h, 2);
  maskManager.writeAlphaArray('mask-magic', magicArr, w, h, 3);
  maskManager.writeAlphaArray('mask-sky', skyArr, w, h, 3);
  maskManager.writeAlphaArray('mask-buildings', buildingArr, w, h, 2);
  maskManager.writeAlphaArray('mask-smoke', smokeArr, w, h, 3);
  maskManager.writeAlphaArray('mask-steam', smokeArr, w, h, 3);

  // Extract representative bounding regions for UI selection / inspection
  const regions: DetectedRegion[] = [];
  const extractRegion = (arr: Uint8Array, category: SemanticCategory, label: string) => {
    let minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (arr[y * w + x] > 80) {
          count++;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (count > total * 0.0025 && maxX > minX && maxY > minY) {
      regions.push({
        id: `reg-${category}-${regions.length}`,
        category,
        label,
        cx: ((minX + maxX) / 2) / w,
        cy: ((minY + maxY) / 2) / h,
        rx: Math.max(0.04, ((maxX - minX) / 2) / w),
        ry: Math.max(0.04, ((maxY - minY) / 2) / h),
        confidence: Math.min(0.96, 0.65 + (count / total) * 2.5),
      });
    }
  };

  extractRegion(waterArr, 'water', 'Water & River Basin');
  extractRegion(waterfallArr, 'waterfall', 'Waterfall Cascade');
  extractRegion(foliageArr, 'trees', 'Trees & Canopy');
  extractRegion(grassArr, 'vegetation', 'Grass & Meadows');
  extractRegion(windowArr, 'windows', 'Lit Windows');
  extractRegion(lanternArr, 'lanterns', 'Lanterns & Lamps');
  extractRegion(smokeArr, 'chimneys', 'Chimneys & Steam Vents');
  extractRegion(skyArr, 'sky', 'Upper Sky Horizon');
  extractRegion(buildingArr, 'buildings', 'Structures (Depth Layer)');

  avgLuma /= total;
  const darkRatio = darkPixels / total;

  let recommendedPreset = 'peaceful-village';
  let suggestedTimeOfDay: TimeOfDayStage = 'day';
  let summary = 'Detected isometric water, foliage canopy, structures, and lighting hotspots.';

  if (darkRatio > 0.52 && cyanNeonPixels > total * 0.006) {
    recommendedPreset = 'cyberpunk-city';
    suggestedTimeOfDay = 'night';
    summary = 'Dark urban isometric district with illuminated windows, neon reflections, and steam vents.';
  } else if (darkRatio > 0.35 && greenFoliagePixels > total * 0.14 && blueWaterPixels > total * 0.03) {
    recommendedPreset = 'enchanted-forest';
    suggestedTimeOfDay = 'sunset';
    summary = 'Twilight woodland sanctuary with glowing water, mossy ruins, lanterns, and dense foliage.';
  } else if (avgLuma < 0.34) {
    recommendedPreset = 'magical-night';
    suggestedTimeOfDay = 'night';
    summary = 'Nocturnal isometric scene suited for warm window lights, fireflies, and starry sky.';
  } else if (blueWaterPixels > total * 0.04 && warmGlowPixels > total * 0.004) {
    recommendedPreset = 'peaceful-village';
    suggestedTimeOfDay = 'day';
    summary = 'Daylight isometric settlement with flowing river, waterfall, lush trees, and village cottages.';
  }

  return {
    source: 'local',
    summary,
    recommendedPreset,
    suggestedTimeOfDay,
    regions,
  };
}
