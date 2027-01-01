import './character-factory.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';
import { CHARACTER_FACTORY_URL } from '../../shared/config/characterFactory.js';

/** Character Factory: the app framed full width (see shared/config/characterFactory.js). */
export function mount(container) {
  container.innerHTML = `
    <section class="tool-column character-factory-page">
      <iframe class="character-factory-frame" src="${CHARACTER_FACTORY_URL}"
        title="Asset Bench AI 3D Character Generator: AI game characters, rigged and animated"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox" allow="fullscreen; clipboard-read"></iframe>
    </section>`;
  if (!document.body.classList.contains('is-tool-widget')) container.querySelector('.character-factory-page').prepend(toolStrip('character-factory'));
  // the frame is as tall as what's in it, so the page scrolls and the tool never does
  const frame = container.querySelector('iframe');
  let observer;
  frame.addEventListener('load', () => {
    const root = frame.contentDocument?.getElementById('root');
    if (!root) return;
    observer?.disconnect();
    observer = new ResizeObserver(() => { if (root.offsetHeight > 200) frame.style.height = `${Math.ceil(root.offsetHeight)}px`; });
    observer.observe(root);
  });
  return () => { observer?.disconnect(); container.innerHTML = ''; };
}
