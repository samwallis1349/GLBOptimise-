import './model-splitter.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * Model Splitter — standalone React/Three.js push-fit & model splitter app
 * built from ../splitfit/ and served as static files under /model-splitter/.
 * 22 Nov: it starts with the standard name strip and sits in the content column under the site header (it used to
 * be a fixed full-window layer over the header).
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column ms-page">
      <div class="ms-frame-wrap">
        <iframe
          class="ms-frame"
          src="/tools/model-splitter/index.html"
          title="Model Splitter"
          allow="fullscreen"
        ></iframe>
      </div>
    </section>
  `;
  container.querySelector('.ms-page').prepend(toolStrip('model-splitter'));
  return () => { container.innerHTML = ''; };
}
