/**
 * Minimal History API client-side router.
 *
 * Real paths are used so each page has a distinct, crawlable URL. The
 * production host falls back unknown paths to index.html via public/_redirects.
 */

let routes = [];
let notFoundHandler = () => {};
let currentPath = '/';
let container = null;
let currentCleanup = null;
const listeners = new Set();
let hasRendered = false;

/**
 * Registers the shared DOM node that page/tool handlers render into.
 * Called once by App.js after the Header is mounted.
 */
export function setRouteContainer(el) {
  container = el;
}

/**
 * @param {{path: string, handler: (params: Record<string,string>, container: HTMLElement) => (void|(() => void)|Promise<void|(() => void)>)}[]} routeList
 * Each handler renders into the shared container and may return a cleanup
 * function, which is called automatically before the next navigation.
 */
export function registerRoutes(routeList, { notFound } = {}) {
  routes = routeList;
  if (notFound) notFoundHandler = notFound;
}

export function getCurrentPath() {
  return currentPath;
}

/** Subscribe to path changes (e.g. so the header can highlight the active link). */
export function onRouteChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function navigate(path) {
  // A ?query or #hash stays in the address bar but isn't part of the route
  // (e.g. "/reduce-polys?model=…" from a Model Check hand-off).
  const routePath = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (`${location.pathname}${location.search}${location.hash}` !== path) history.pushState({}, '', path);
  resolveRoute(routePath);
}

function normalizePath() {
  const path = location.pathname.replace(/\/+$/, '');
  return path === '' ? '/' : path;
}

function matchRoute(path) {
  for (const route of routes) {
    const params = matchPattern(route.path, path);
    if (params) return { route, params };
  }
  return null;
}

/** Supports static segments and ":param" segments, no nested wildcards. */
function matchPattern(pattern, path) {
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = path.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;

  const params = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const p = patternParts[i];
    if (p.startsWith(':')) {
      params[p.slice(1)] = decodeURIComponent(pathParts[i]);
    } else if (p !== pathParts[i]) {
      return null;
    }
  }
  return params;
}

async function resolveRoute(path) {
  currentPath = path;

  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }

  const myPath = path;
  const match = matchRoute(path);
  document.documentElement.classList.add('is-routing');
  const settle = () => { if (myPath === currentPath) document.documentElement.classList.remove('is-routing'); };
  let result;
  try {
    result = match ? await match.route.handler(match.params, container) : await notFoundHandler(container);
  } finally {
    settle();
  }

  if (myPath !== currentPath) return; // a newer navigation already superseded this one

  if (typeof result === 'function') currentCleanup = result;

  // opacity only: a transform here would trap the tools' fixed panels inside <main>
  if (hasRendered && !matchMedia('(prefers-reduced-motion: reduce)').matches) container.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  hasRendered = true;

  listeners.forEach((listener) => listener(currentPath));
  window.scrollTo(0, 0);
}

export function startRouter() {
  window.addEventListener('popstate', () => resolveRoute(normalizePath()));

  // Preserve old bookmarked hash routes by upgrading them once.
  if (location.hash.startsWith('#/')) {
    history.replaceState({}, '', location.hash.slice(1));
  }

  resolveRoute(normalizePath());
}
