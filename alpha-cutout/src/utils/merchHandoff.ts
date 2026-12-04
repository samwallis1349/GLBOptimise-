import { SpriteFrame } from '../types/cutout';

export const MERCH_HANDOFF_STORAGE_KEY = 'ab_alpha_cutout_to_merch_v1';

export interface MerchHandoffItem {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface MerchHandoffPayload {
  version: 1;
  source: 'alpha-cutout';
  assetName: string;
  createdAt: number;
  selectedIndex: number;
  items: MerchHandoffItem[];
}

function frameToOptimizedPng(
  processedCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  maxDim = 960
): { dataUrl: string; width: number; height: number } {
  const scale = Math.min(1, maxDim / Math.max(1, sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(processedCanvas, sx, sy, sw, sh, 0, 0, dw, dh);
  return {
    dataUrl: out.toDataURL('image/png'),
    width: sw,
    height: sh,
  };
}

function cleanLabel(raw: string): string {
  return raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Exports individual cut graphics from Alpha Cutout into shared same-origin storage
 * and opens Asset Bench Merch Studio (/merch-studio?import=cutout) with them preloaded.
 */
export function openGraphicsInMerchTool(
  processedCanvas: HTMLCanvasElement | null,
  frames: SpriteFrame[],
  preferredFrameId: string | null,
  assetName: string
): number {
  const baseTitle = cleanLabel(assetName) || 'Cutout Graphic';
  const items: MerchHandoffItem[] = [];
  let selectedIndex = 0;

  if (processedCanvas) {
    const activeFrames = frames.filter((f) => f.included);
    const list = activeFrames.length > 0 ? activeFrames : frames;

    if (list.length > 0) {
      const capped = list.slice(0, 10);
      capped.forEach((f, idx) => {
        if (preferredFrameId && f.id === preferredFrameId) {
          selectedIndex = idx;
        }
        const rendered = frameToOptimizedPng(processedCanvas, f.x, f.y, f.width, f.height, 900);
        const label =
          capped.length === 1
            ? baseTitle
            : `${baseTitle} #${String(f.index + 1).padStart(2, '0')}`;
        items.push({
          id: `cutout-import-${Date.now()}-${idx}`,
          name: label.slice(0, 38),
          dataUrl: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
        });
      });
    } else {
      const rendered = frameToOptimizedPng(
        processedCanvas,
        0,
        0,
        processedCanvas.width,
        processedCanvas.height,
        960
      );
      items.push({
        id: `cutout-import-${Date.now()}-0`,
        name: baseTitle.slice(0, 38),
        dataUrl: rendered.dataUrl,
        width: rendered.width,
        height: rendered.height,
      });
    }
  }

  if (items.length > 0) {
    const payload: MerchHandoffPayload = {
      version: 1,
      source: 'alpha-cutout',
      assetName: baseTitle,
      createdAt: Date.now(),
      selectedIndex,
      items,
    };

    try {
      localStorage.setItem(MERCH_HANDOFF_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // If multi-frame payload exceeds storage quota, fall back cleanly to the selected graphic only
      const single = items[selectedIndex] ?? items[0];
      try {
        localStorage.setItem(
          MERCH_HANDOFF_STORAGE_KEY,
          JSON.stringify({
            ...payload,
            selectedIndex: 0,
            items: [single],
          })
        );
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  const targetUrl = items.length > 0 ? '/merch-studio?import=cutout' : '/merch-studio';

  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: 'assetbench:open-merch-tool', url: targetUrl },
        window.location.origin
      );
    } else {
      window.location.assign(targetUrl);
    }
  } catch {
    window.open(targetUrl, '_top');
  }

  return items.length;
}
