import './retopolab.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * 🧊 RetopoLab (4 Dec 2026, user: "make a thumbnail for this tool, it's a retopology tool, alike other tools"): the
 * quad retopology app built from ../retopolab/ into public/tools/retopolab/ (npm run build in retopolab/), framed full
 * width like Merch Studio. It runs entirely in the browser (Autoremesher WebAssembly); nothing is uploaded.
 */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column retopolab-page">
      <iframe class="retopolab-frame" src="/tools/retopolab/index.html?embed=1"
        title="Asset Bench Auto Retopology - automatic quad retopology in your browser"
        allow="fullscreen" loading="eager"></iframe>
    </section>`;
  container.querySelector('.retopolab-page').prepend(toolStrip('retopolab'));
  return () => { container.innerHTML = ''; };
}
