import './rigforge.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * RigForge: auto-rigging for small humanoid characters (joint markers, rig presets, geodesic skinning,
 * weight painting, test animations, GLB export). Built from ./rigforge/ (`npm run build:rigforge`) and shipped as
 * static files under /tools/rigforge/.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column rf-page">
      <div class="rf-frame-wrap">
        <iframe
          class="rf-frame"
          src="/tools/rigforge/index.html"
          title="Asset Bench RigForge: rig a humanoid character"
          sandbox="allow-scripts allow-same-origin allow-downloads"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) {
    container.querySelector('.rf-page').prepend(toolStrip('rigforge'));
  }
  return () => {
    container.innerHTML = '';
  };
}
