import './line-studio.css';

export function mount(container) {
  const page=document.createElement('section');
  page.className='line-studio-page';
  page.innerHTML='<iframe class="line-studio-frame" src="/tools/line-studio/index.html" title="Colouring Page Maker — Turn your artwork into beautiful, print-ready colouring pages" sandbox="allow-scripts allow-same-origin allow-downloads allow-forms" loading="eager"></iframe>';
  container.replaceChildren(page);
  return ()=>page.remove();
}
