/**
 * Drag-and-drop anywhere on a tool page (1 Dec 2026, user: "add drag-and-drop upload support to tools that accept
 * files"). Every tool has its own drop zone, but most hide it once a model is loaded (the sample opens straight away),
 * and a file dropped anywhere else made the browser open it and leave the site. Mounted by app/routes.js mountTool:
 *  - while files are dragged over the tool, the page shows a "Drop to load" outline;
 *  - a drop the tool's own zone already handled (defaultPrevented) is left alone;
 *  - any other drop goes into the tool's first file input that accepts it, as if picked by hand (so FbxBridge,
 *    usage counting and the tool's own change handler all run as normal).
 */
const extOf = (name) => (name.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase();

function accepts(input, file) {
  const accept = (input.accept || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!accept.length) return true;
  const ext = extOf(file.name);
  const type = (file.type || '').toLowerCase();
  return accept.some((a) => (a.startsWith('.') ? a === ext : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : a === type));
}

/** Same-origin tool frames (public/tools/* apps are framed with allow-same-origin): their documents, if reachable. */
function frameDocs(container) {
  const docs = [];
  for (const f of container.querySelectorAll('iframe')) {
    try { if (f.contentDocument?.body) docs.push(f.contentDocument); } catch { /* cross-origin frame: not ours */ }
  }
  return docs;
}

/** The input a pasted file should go to: one that names its type first, then any that takes anything. */
function inputFor(roots, file) {
  const inputs = roots.flatMap((r) => [...r.querySelectorAll('input[type="file"]')]).filter((i) => !i.disabled);
  return inputs.find((i) => i.accept && accepts(i, file)) ?? inputs.find((i) => !i.accept) ?? null;
}

function feed(input, files) {
  const win = input.ownerDocument.defaultView || window;
  const transfer = new win.DataTransfer();
  for (const f of input.multiple ? files.filter((f) => accepts(input, f)) : [files[0]]) transfer.items.add(f);
  input.files = transfer.files;
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
}

const isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'file');

/** Clipboard images get a real name (browsers call every one "image.png"). */
function pastedFiles(e) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return [...(e.clipboardData?.files ?? [])].map((f, i) => {
    const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    return /^image\.\w+$/i.test(f.name) || !f.name ? new File([f], `pasted-image-${stamp}${i ? `-${i + 1}` : ''}.${ext}`, { type: f.type }) : f;
  });
}

export function ToolDropAnywhere(container) {
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  let depth = 0;
  const off = () => { depth = 0; container.classList.remove('is-file-over'); };
  const onEnter = (e) => { if (!hasFiles(e)) return; depth += 1; container.classList.add('is-file-over'); };
  const onLeave = (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) off(); };
  const onOver = (e) => { if (hasFiles(e)) e.preventDefault(); }; // allow the drop (else the browser opens the file)
  const onDrop = (e) => {
    off();
    if (e.defaultPrevented || !hasFiles(e)) return; // the tool's own drop zone took it
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (!files.length) return;
    const inputs = [...container.querySelectorAll('input[type="file"]')].filter((i) => !i.disabled);
    const input = inputs.find((i) => accepts(i, files[0])) ?? null;
    if (!input) return;
    const transfer = new DataTransfer();
    for (const f of input.multiple ? files.filter((f) => accepts(input, f)) : [files[0]]) transfer.items.add(f);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  // 1 Dec 2026 (user: "add the ability to press paste and the image appears to tools"): Ctrl+V / Cmd+V with an image
  // (or file) on the clipboard loads it into the tool, on the page or inside its framed app, like a drop would.
  // Pasting text into a text box is left alone.
  const onPaste = (e) => {
    if (e.defaultPrevented || !container.isConnected) return;
    const files = pastedFiles(e);
    if (!files.length) return;
    if (isEditable(e.target) && !e.clipboardData?.files?.length) return;
    const input = inputFor([container, ...frameDocs(container)], files[0]);
    if (!input) return;
    e.preventDefault();
    feed(input, files);
    container.classList.add('is-file-over');
    setTimeout(() => container.classList.remove('is-file-over'), 500);
  };
  // a framed tool's own window gets the paste when the visitor has clicked into it. Listening on that window (added
  // after the app's own listeners) means an app that handles paste itself and says so (preventDefault) goes first.
  const framed = new Set();
  const hookFrames = () => {
    for (const doc of frameDocs(container)) {
      const win = doc.defaultView;
      if (!win || framed.has(win)) continue;
      framed.add(win);
      win.addEventListener('paste', onPaste);
    }
  };
  const onFrameLoad = (e) => { if (e.target.tagName === 'IFRAME') hookFrames(); };
  hookFrames();
  container.addEventListener('load', onFrameLoad, true); // iframes (re)loading
  window.addEventListener('paste', onPaste);
  container.addEventListener('dragenter', onEnter);
  container.addEventListener('dragleave', onLeave);
  container.addEventListener('dragover', onOver);
  container.addEventListener('drop', onDrop); // bubble phase: runs after every drop zone inside the tool
  window.addEventListener('dragend', off);
  return () => {
    container.removeEventListener('dragenter', onEnter);
    container.removeEventListener('dragleave', onLeave);
    container.removeEventListener('dragover', onOver);
    container.removeEventListener('drop', onDrop);
    window.removeEventListener('dragend', off);
    window.removeEventListener('paste', onPaste);
    container.removeEventListener('load', onFrameLoad, true);
    for (const win of framed) { try { win.removeEventListener('paste', onPaste); } catch { /* frame gone */ } }
    framed.clear();
    off();
  };
}
