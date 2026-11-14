import './motion-forge.css';

// MotionForge (14 Nov): a standalone three.js app (its own source lives outside this repo, in the
// MotionForge folder's motionforge-source.zip; `node build.js` there makes dist/index.html). Its built,
// self-contained page is copied to public/tools/motion-forge/index.html and shown here in a frame,
// like Line Studio, so its full-screen layout and styles never touch the site's.
export function mount(container) {
  const page = document.createElement('section');
  page.className = 'motion-forge-page';
  page.innerHTML = '<iframe class="motion-forge-frame" src="/tools/motion-forge/index.html" title="MotionForge GLB animator" sandbox="allow-scripts allow-downloads allow-forms" loading="eager"></iframe>';
  container.replaceChildren(page);
  return () => page.remove();
}
