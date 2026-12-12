import { ASSETS, PACKS, angleLabel, isModel } from '../vault/vaultCatalog.js';
import './vault-strip.css';

// 16 Nov (user: "slowdown the vault images"): the loop's time follows the number of tiles, so adding art (the Kenney
// sheets took it from 63 to 113) doesn't speed it up. About 3 s per tile: slower than the old 70 s for 63 (1.1 s each).
const SECONDS_PER_TILE = 3;

// 16 Nov review: the strip is dark cards, so pictures drawn on a white sheet looked like white boxes and the effects
// (a dark glow on its own) like empty squares. They stay in the Vault; the strip skips them. Measured from each
// picture's edges (over half bright and opaque = a white sheet).
const STRIP_SKIP = new Set(['futuristic-drone-concept-collection', 'sci-fi-habitat-modular-asset-sheet', 'botanical-asset-reference-sheet', 'four-seasonal-isometric-terrain-tiles', 'grass-dirt-and-gravel-terrain-tile-atlas', 'hand-painted-grass-and-gravel-terrain-edges', 'wet-ground-decals-sprite-sheet', 'desert-oasis-game-environment-concepts', 'desert-ruins-asset-portfolio', 'isometric-rocky-desert-path-tile', 'post-apocalyptic-fence-asset-sheet', 'rustic-survival-settlement-props', 'kenney-blocks-sample']);
const STRIP = ASSETS.filter((a) => a.sub !== 'vfx' && !STRIP_SKIP.has(a.id));
// 17 Nov: model listings lead. Animated 3D characters are what a buyer is here for, so they go before the 2D art.
const MODEL_FIRST = [...STRIP].sort((a, b) => (isModel(b) ? 1 : 0) - (isModel(a) ? 1 : 0));

/**
 * Homepage hero band: the Vault's graphics scrolling past edge to edge, wider
 * than the content column. Two copies of the row make the loop seamless; it
 * pauses on hover or keyboard focus, and with reduced motion it's a plain
 * row you scroll by hand. Every tile goes to /vault.
 */
export function VaultStrip() {
  const tone = (packId) => PACKS.find((p) => p.id === packId)?.tone ?? 'var(--accent)';
  const tile = (a, copy) => `
    <a class="vstrip__tile" href="${isModel(a) ? `/shop/${encodeURIComponent(a.id)}` : '/shop'}" style="--tone:${tone(a.pack)}"${copy ? ' tabindex="-1" aria-hidden="true"' : ''}>
      <span class="vstrip__stage"><img src="/vault/${a.id}-sm.webp?v=20261211" alt="${copy ? '' : a.name}" loading="lazy" decoding="async" width="240" height="240" /></span>
      <span class="vstrip__angle">${isModel(a) ? `3D · ${a.clips?.length ?? 0} clips` : angleLabel(a.angle)}</span>
      <span class="vstrip__name">${a.name}</span>
    </a>`;

  const section = document.createElement('section');
  section.className = 'vstrip';
  section.setAttribute('aria-label', 'From the Shop');
  section.innerHTML = `
    <div class="container vstrip__head">
      <div>
        <p class="vstrip__eyebrow">From the Shop · premium libraries + free CC0 starter packs</p>
        <h2 class="vstrip__title">Buildings, props, VFX and tiles, drawn at 25–30°.</h2>
      </div>
      <a class="vstrip__cta" href="/shop">Explore the Shop <span aria-hidden="true">→</span></a>
    </div>
    <div class="vstrip__viewport">
      <div class="vstrip__track" style="animation-duration:${STRIP.length * SECONDS_PER_TILE}s">${MODEL_FIRST.map((a) => tile(a, false)).join('')}${MODEL_FIRST.map((a) => tile(a, true)).join('')}</div>
    </div>`;
  return section;
}
