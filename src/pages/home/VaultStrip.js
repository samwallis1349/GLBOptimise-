import { ASSETS, PACKS, angleLabel } from '../vault/vaultCatalog.js';
import './vault-strip.css';

// 16 Nov (user: "slowdown the vault images"): the loop's time follows the number of tiles, so adding art (the Kenney
// sheets took it from 63 to 113) doesn't speed it up. About 3 s per tile: slower than the old 70 s for 63 (1.1 s each).
const SECONDS_PER_TILE = 3;

/**
 * Homepage hero band: the Vault's graphics scrolling past edge to edge, wider
 * than the content column. Two copies of the row make the loop seamless; it
 * pauses on hover or keyboard focus, and with reduced motion it's a plain
 * row you scroll by hand. Every tile goes to /vault.
 */
export function VaultStrip() {
  const tone = (packId) => PACKS.find((p) => p.id === packId)?.tone ?? 'var(--accent)';
  const tile = (a, copy) => `
    <a class="vstrip__tile" href="/vault" style="--tone:${tone(a.pack)}"${copy ? ' tabindex="-1" aria-hidden="true"' : ''}>
      <span class="vstrip__stage"><img src="/vault/${a.id}-sm.webp" alt="${copy ? '' : a.name}" loading="${copy ? 'lazy' : 'eager'}" decoding="async" /></span>
      <span class="vstrip__angle">${angleLabel(a.angle)}</span>
      <span class="vstrip__name">${a.name}</span>
    </a>`;

  const section = document.createElement('section');
  section.className = 'vstrip';
  section.setAttribute('aria-label', 'From the Vault');
  section.innerHTML = `
    <div class="container vstrip__head">
      <div>
        <p class="vstrip__eyebrow">From the Vault · premium libraries + free CC0 starter packs</p>
        <h2 class="vstrip__title">Buildings, props, VFX and tiles, drawn at 25–30°.</h2>
      </div>
      <a class="vstrip__cta" href="/vault">Explore the Vault <span aria-hidden="true">→</span></a>
    </div>
    <div class="vstrip__viewport">
      <div class="vstrip__track" style="animation-duration:${ASSETS.length * SECONDS_PER_TILE}s">${ASSETS.map((a) => tile(a, false)).join('')}${ASSETS.map((a) => tile(a, true)).join('')}</div>
    </div>`;
  return section;
}
