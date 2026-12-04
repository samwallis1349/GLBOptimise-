import './texture-rewrapper.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * Texture Rewrapper — seamless 3D material changer and texture rewrapper,
 * built from ./texture-rewrapper/ and shipped as static files under
 * /tools/texture-rewrapper/. Runs 100% locally in the browser in an isolated frame.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column tr-page">
      <div class="tr-frame-wrap">
        <iframe
          class="tr-frame"
          src="/tools/texture-rewrapper/index.html"
          title="Asset Bench Texture Rewrapper — seamless 3D material changer"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) {
    container.querySelector('.tr-page').prepend(toolStrip('texture-rewrapper'));
  }
  return () => {
    container.innerHTML = '';
  };
}
