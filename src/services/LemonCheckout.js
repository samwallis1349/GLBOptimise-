/**
 * Lemon Squeezy checkouts open as Lemon Squeezy's own pop-up over the page instead of a new tab (14 Nov, user: the
 * `lemonsqueezy-button` + lemon.js embed snippet "looks good"). One click handler covers every checkout link on the
 * site (plan cards, the tool bar, anything else), including ones rendered later. lemon.js is only fetched on the first
 * checkout click, so visitors who never buy never load it. If it can't load, the link opens as before.
 */
const LEMON_JS = 'https://assets.lemonsqueezy.com/lemon.js';
const isCheckout = (url) => /^https:\/\/[a-z0-9-]+\.lemonsqueezy\.com\/checkout\/buy\//i.test(url);

let loading = null;
function loadLemon() {
  if (window.LemonSqueezy?.Url?.Open) return Promise.resolve(window.LemonSqueezy);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LEMON_JS;
    s.async = true;
    s.onload = () => {
      window.createLemonSqueezy?.();
      window.LemonSqueezy?.Url?.Open ? resolve(window.LemonSqueezy) : reject(new Error('lemon.js loaded without LemonSqueezy'));
    };
    s.onerror = () => reject(new Error('lemon.js failed to load'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('lemon.js timed out')), 8000);
  }).catch((err) => { loading = null; throw err; });
  return loading;
}

/** The checkout URL with `embed=1` (the pop-up form), keeping any query it already has (e.g. the tool tag). */
export function embedUrl(href) {
  const u = new URL(href);
  u.searchParams.set('embed', '1');
  return u.toString();
}

export function openCheckout(href) {
  return loadLemon()
    .then((ls) => ls.Url.Open(embedUrl(href)))
    .catch(() => {
      // No pop-up: the ordinary checkout page, in a new tab if the browser allows, else this one.
      if (!window.open(href, '_blank', 'noopener')) location.href = href;
    });
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // new-tab clicks behave as normal links
  const a = e.target.closest?.('a[href]');
  if (!a || !isCheckout(a.href)) return;
  e.preventDefault();
  openCheckout(a.href);
});
