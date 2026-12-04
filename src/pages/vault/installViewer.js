/**
 * 📲 "Add to home screen" for the Shop's free 3D viewer (30 Nov, user: "add a feature to add the website with the
 * viewer on to homescreen"). Links /viewer.webmanifest (opens /shop at the viewer, standalone) while the Shop is open.
 * Chrome/Edge/Android: uses the browser's install prompt. iPhone/iPad Safari has no prompt, so it shows the
 * Share -> Add to Home Screen steps. Already installed (standalone): the button hides.
 */
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { deferred = null; });

function ensureManifest() {
  if (document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = '/viewer.webmanifest';
  document.head.append(link);
  if (!document.querySelector('meta[name="theme-color"]')) {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.content = '#0b1220';
    document.head.append(m);
  }
  if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) {
    for (const [name, content] of [['apple-mobile-web-app-capable', 'yes'], ['mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-title', '3D Viewer']]) {
      const m = document.createElement('meta');
      m.name = name;
      m.content = content;
      document.head.append(m);
    }
  }
}

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function mountInstall(box) {
  ensureManifest();
  if (!box) return () => {};
  const btn = box.querySelector('[data-install-btn]');
  const hint = box.querySelector('[data-install-hint]');
  if (isStandalone()) { box.hidden = true; return () => {}; }
  const show = (text) => { hint.textContent = text; hint.hidden = false; };
  const onInstalled = () => { btn.hidden = true; show('Added. Open "3D Viewer" from your home screen.'); };
  window.addEventListener('appinstalled', onInstalled);
  btn.addEventListener('click', async () => {
    if (deferred) {
      const p = deferred;
      deferred = null;
      p.prompt();
      const { outcome } = await p.userChoice.catch(() => ({}));
      if (outcome === 'dismissed') show('No problem - you can add it any time from your browser menu.');
      return;
    }
    if (isIOS()) show('On iPhone or iPad: tap the Share button (square with an arrow), then "Add to Home Screen".');
    else show('Open your browser menu (⋮) and choose "Install app" or "Add to Home screen".');
  });
  return () => window.removeEventListener('appinstalled', onInstalled);
}
