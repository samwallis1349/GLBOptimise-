import './small-physics-engine.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';
import { handOffToFrame } from '../../shared/storage/handoff.js';

/**
 * Simple Physics — interactive browser-local 3D physics workbench
 * (6-DOF ragdoll colliders, weapon collision sweep testing, collider simplification,
 * physics diagnostics, cannon-es rigid-body drop stacking, spring bones & UCX collision retopology).
 * Built from ./small-physics-engine/ and shipped as static files under /tools/small-physics-engine/.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column spe-page">
      <div class="spe-frame-wrap">
        <iframe
          class="spe-frame"
          src="/tools/small-physics-engine/index.html"
          title="Asset Bench Simple Physics — 3D ragdoll, collider & rigid-body physics workbench"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-forms"
          allow="fullscreen"
          loading="eager"
        ></iframe>
      </div>
    </section>
  `;
  if (!document.body.classList.contains('is-tool-widget')) {
    container.querySelector('.spe-page').prepend(toolStrip('small-physics-engine'));
  }
  const stopHandOff = handOffToFrame(container.querySelector('.spe-frame'), {
    readyType: 'assetbench:physics-ready',
    loadType: 'assetbench:load-physics-handoff',
  });
  return () => {
    stopHandOff();
    container.innerHTML = '';
  };
}
