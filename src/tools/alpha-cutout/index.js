import './alpha-cutout.css';

export function mount(container) {
  const page = document.createElement('section');
  page.className = 'alpha-cutout-page';
  page.innerHTML =
    '<iframe class="alpha-cutout-frame" src="/tools/alpha-cutout/index.html" title="Asset Bench Sprite Sheet Splitter — sprite sheet splitter and background remover" sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-popups allow-top-navigation-by-user-activation" loading="eager"></iframe>';
  container.replaceChildren(page);

  const onMessage = (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'assetbench:open-merch-tool') return;
    const rawUrl = typeof event.data.url === 'string' ? event.data.url : '/merch-studio';
    const targetUrl = rawUrl.startsWith('/merch-studio') ? rawUrl : '/merch-studio';
    window.location.assign(targetUrl);
  };
  window.addEventListener('message', onMessage);

  return () => {
    window.removeEventListener('message', onMessage);
    page.remove();
  };
}
