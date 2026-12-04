import './motion-forge.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';
import { convertFbxFiles, isObj, isZip, needsConversion } from '../../shared/fbx/fbxToGlb.js';

// MotionForge (GLB Spin): self-contained three.js app hosted in public/tools/motion-forge/index.html.
// Because it runs same-origin, we attach our local bundled OBJ (+ .mtl + textures / .zip) handler
// directly to the frame's document so .obj models load natively without any CDN dependency.
export function mount(container) {
  const page = document.createElement('section');
  page.className = 'tool-column motion-forge-page'; // 22 Nov: content column + name strip
  page.innerHTML = '<iframe class="motion-forge-frame" src="/tools/motion-forge/index.html" title="GLB Spin" sandbox="allow-scripts allow-same-origin allow-downloads allow-forms" loading="eager"></iframe>';
  page.prepend(toolStrip('motion-forge'));
  container.replaceChildren(page);

  const frame = page.querySelector('iframe');
  const onLoad = () => {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) return;
    const replaying = new WeakSet();
    const opts = { fbx: false, obj: true };

    const toTransfer = (files) => {
      const dt = new win.DataTransfer();
      for (const f of files) dt.items.add(f);
      return dt;
    };

    doc.addEventListener('change', async (event) => {
      const input = event.target;
      if (!(input instanceof win.HTMLInputElement) || input.type !== 'file' || replaying.has(event)) return;
      const files = [...(input.files || [])];
      if (!files.some((f) => isObj(f) || isZip(f))) return;
      event.stopImmediatePropagation();
      try {
        if (!(await needsConversion(files, opts))) return replay();
        const result = await convertFbxFiles(files, opts);
        input.files = toTransfer(result.files).files;
      } catch (err) {
        console.error('[GLB Spin] OBJ load failed:', err);
        return;
      }
      replay();
      function replay() {
        const again = new win.Event('change', { bubbles: true });
        replaying.add(again);
        input.dispatchEvent(again);
      }
    }, true);

    doc.addEventListener('drop', async (event) => {
      if (replaying.has(event) || !event.dataTransfer) return;
      const files = [...(event.dataTransfer.files || [])];
      if (!files.some((f) => isObj(f) || isZip(f))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const target = event.target;
      try {
        if (!(await needsConversion(files, opts))) return;
        const result = await convertFbxFiles(files, opts);
        const dt = toTransfer(result.files);
        const again = new win.DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: event.clientX, clientY: event.clientY });
        replaying.add(again);
        target.dispatchEvent(again);
      } catch (err) {
        console.error('[GLB Spin] OBJ drop failed:', err);
      }
    }, true);
  };
  frame.addEventListener('load', onLoad);

  return () => {
    frame.removeEventListener('load', onLoad);
    page.remove();
  };
}
