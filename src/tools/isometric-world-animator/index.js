import './isometric-world-animator.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * Isometric World Animator — browser-local WebGL shader & procedural particle workstation
 * for bringing static 30° isometric game maps to life with smart masking, day/night cycles,
 * animated water/waterfalls/foliage/lanterns, and GIF/WebP/PNG/WebM/ZIP exports.
 * Built from ./isometric-world-animator/ and shipped as static files under /tools/isometric-world-animator/.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column iwa-page">
      <div class="iwa-frame-wrap">
        <iframe
          class="iwa-frame"
          src="/tools/isometric-world-animator/index.html"
          title="Asset Bench Isometric World Animator — live WebGL procedural map animation workstation"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) {
    container.querySelector('.iwa-page').prepend(toolStrip('isometric-world-animator'));
  }
  return () => {
    container.innerHTML = '';
  };
}
