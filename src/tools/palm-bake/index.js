import './palm-bake.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * Weapon Bake (Asset Bench branded) — the standalone React/Three.js socket baker
 * app, built from ../palm-bake/ and shipped as static files under /palm-bake/.
 * The app manages its own WebGL viewport, dock and exports in a frame, so no state crosses the frame boundary.
 * 22 Nov: the standard name strip above it, both in the content column.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column pb-page">
      <div class="pb-frame-wrap">
        <iframe
          class="pb-frame"
          src="/tools/palm-bake/index.html"
          title="Asset Bench Weapon Attach & Bake — attach props to bone sockets and bake a GLB"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms"
          allow="fullscreen"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) container.querySelector('.pb-page').prepend(toolStrip('palm-bake'));
  return () => { container.innerHTML = ''; };
}
