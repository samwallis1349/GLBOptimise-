import { mountRobotLair } from './workshop/RobotLair.js';
import { navigate } from '../../app/router.js';
import './vault.css';
import './workshop/shopWorkshop.css';

/**
 * Standalone Robot Lair page (/robot-lair), moved off /shop so /shop stays fast
 * and focused while preserving the full interactive steampunk workshop room.
 */
export function render(container) {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'vlt shp-lair-page';
  root.innerHTML = `
    <section class="shp-subhero">
      <div class="container shp-subhero__inner">
        <div>
          <a class="shp-back" href="/shop">← Back to Shop</a>
          <p class="vlt-eyebrow vlt-eyebrow--free">🤖 Robot Lair · Interactive Workshop</p>
          <h1>Asset Bench Robot Lair</h1>
          <p class="shp-subhero__lead">Watch BenchBot and the 6-axis workshop arm build Studio orders, or drop an image / 3D model to generate a free 5-colour action colouring page.</p>
        </div>
        <div class="shp-subhero__acts">
          <a class="vlt-btn vlt-btn--gold" href="/shop?tab=studio">Browse Studio Orders →</a>
          <a class="vlt-btn vlt-btn--ghost" href="/merch-studio">Merch Mockup Generator</a>
        </div>
      </div>
    </section>
    <section class="vlt-workshop-band shp-lair-page__stage" aria-label="Robot Lair">
      <div class="container">
        <div class="vlt-lair" data-lair-slot></div>
      </div>
    </section>
  `;
  container.appendChild(root);

  const stop = mountRobotLair(root.querySelector('[data-lair-slot]'), {
    onOrder: () => navigate('/shop?tab=studio'),
  });

  return () => stop?.();
}
