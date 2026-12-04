import './variant-forge.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * Variant Forge — 3D model colour & texture variation generator,
 * built from ./variant-forge/ and shipped as static files under
 * /tools/variant-forge/. Runs 100% locally in the browser in an isolated frame.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column vf-page">
      <div class="vf-frame-wrap">
        <iframe
          class="vf-frame"
          src="/tools/variant-forge/index.html"
          title="Asset Bench Variant Forge — 3D model variation generator"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) {
    container.querySelector('.vf-page').prepend(toolStrip('variant-forge'));
  }
  return () => {
    container.innerHTML = '';
  };
}
