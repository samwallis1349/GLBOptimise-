import './motion-forge.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

// MotionForge (14 Nov): a standalone three.js app (its own source lives outside this repo, in the
// MotionForge folder's motionforge-source.zip; `node build.js` there makes dist/index.html). Its built,
// self-contained page is copied to public/tools/motion-forge/index.html and shown here in a frame,
// like Line Studio, so its full-screen layout and styles never touch the site's.
export function mount(container) {
  const page = document.createElement('section');
  page.className = 'tool-column motion-forge-page'; // 22 Nov: content column + name strip
  page.innerHTML = '<iframe class="motion-forge-frame" src="/tools/motion-forge/index.html" title="GLB Spin" sandbox="allow-scripts allow-same-origin allow-downloads allow-forms" loading="eager"></iframe>';
  page.prepend(toolStrip('motion-forge'));
  container.replaceChildren(page);
  return () => page.remove();
}
