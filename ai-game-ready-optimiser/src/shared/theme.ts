import { useEffect, useState } from 'react';

export type AssetBenchScheme = '' | 'ember' | 'light' | 'royal' | 'ocean' | 'mono';

const VALID_SCHEMES = new Set<string>(['', 'ember', 'light', 'royal', 'ocean', 'mono']);

export interface ViewportPalette {
  bg: string;
  gridPrimary: number;
  gridSecondary: number;
  isLight: boolean;
}

export const VIEWPORT_PALETTES: Record<AssetBenchScheme, ViewportPalette> = {
  '': { bg: '#111114', gridPrimary: 0x3a3a41, gridSecondary: 0x222227, isLight: false },
  ember: { bg: '#150e0a', gridPrimary: 0x4a2c1d, gridSecondary: 0x291810, isLight: false },
  light: { bg: '#ebeef5', gridPrimary: 0xc5cedd, gridSecondary: 0xdbe1ec, isLight: true },
  royal: { bg: '#110d24', gridPrimary: 0x3b2c6b, gridSecondary: 0x201840, isLight: false },
  ocean: { bg: '#061a20', gridPrimary: 0x184c57, gridSecondary: 0x0d2d35, isLight: false },
  mono: { bg: '#050505', gridPrimary: 0x3a3a3a, gridSecondary: 0x1c1c1c, isLight: false },
};

export function normalizeScheme(value: unknown): AssetBenchScheme {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return VALID_SCHEMES.has(s) ? (s as AssetBenchScheme) : '';
}

export function readCurrentScheme(): AssetBenchScheme {
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      try {
        const parentScheme = window.parent.document.documentElement.dataset.scheme ?? '';
        return normalizeScheme(parentScheme);
      } catch {
        // Cross-origin parent fallback
      }
    }
    const domScheme = document.documentElement.dataset.scheme;
    if (domScheme !== undefined) return normalizeScheme(domScheme);
    return normalizeScheme(window.localStorage.getItem('ab-scheme') ?? '');
  } catch {
    return '';
  }
}

export function applySchemeToDom(scheme: AssetBenchScheme): void {
  if (scheme) {
    document.documentElement.dataset.scheme = scheme;
  } else {
    delete document.documentElement.dataset.scheme;
  }
}

export function useAssetBenchScheme(): AssetBenchScheme {
  const [scheme, setScheme] = useState<AssetBenchScheme>(() => readCurrentScheme());

  useEffect(() => {
    const sync = (next: AssetBenchScheme) => {
      applySchemeToDom(next);
      setScheme((prev) => (prev === next ? prev : next));
    };

    sync(readCurrentScheme());

    const onMessage = (e: MessageEvent) => {
      if (e.data && (e.data.type === 'assetbench:scheme' || e.data.type === 'ab-scheme-change')) {
        sync(normalizeScheme(e.data.scheme));
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'ab-scheme') {
        sync(normalizeScheme(e.newValue ?? ''));
      }
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);

    // Watch our own html[data-scheme] in case the parent wrapper sets it directly
    const selfObs = new MutationObserver(() => {
      const cur = normalizeScheme(document.documentElement.dataset.scheme ?? '');
      setScheme((prev) => (prev === cur ? prev : cur));
    });
    selfObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-scheme'],
    });

    // Also watch same-origin parent html[data-scheme] directly for zero-latency sync
    let parentObs: MutationObserver | null = null;
    try {
      if (window.parent && window.parent !== window) {
        const parentHtml = window.parent.document.documentElement;
        parentObs = new MutationObserver(() => {
          sync(normalizeScheme(parentHtml.dataset.scheme ?? ''));
        });
        parentObs.observe(parentHtml, {
          attributes: true,
          attributeFilter: ['data-scheme'],
        });
      }
    } catch {
      // Cross-origin: postMessage handles it
    }

    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
      selfObs.disconnect();
      parentObs?.disconnect();
    };
  }, []);

  return scheme;
}
