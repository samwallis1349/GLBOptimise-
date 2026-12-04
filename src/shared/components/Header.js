import { APP_NAME } from '../config/app.js';
import { SchemeSwitch } from './SchemeSwitch.js';
import { getToolByRoute } from '../config/tools.js';
import { getCurrentPath, onRouteChange } from '../../app/router.js';
import { iconSvg } from '../utils/icons.js';
import { openCommandPalette } from '../effects/CommandPalette.js';
import { openApiPanel } from './ApiLaunchModal.js';

const NAV_LINKS = [
  { label: 'Tools', path: '/tools' },
  { label: 'Shop', path: '/shop' },
  { label: 'Guides', path: '/guides' },
  { label: 'About', path: '/about' },
  { label: 'Pricing', path: '/pricing' },
];

/** Renders the single shared Asset Bench header, kept in sync with the router. */
export function Header() {
  const header = document.createElement('header');
  header.className = 'ab-header';

  const inner = document.createElement('div');
  inner.className = 'container ab-header__inner';

  const brand = document.createElement('a');
  brand.className = 'ab-header__brand';
  brand.href = '/';
  brand.innerHTML = `<img src="/branding/asset-bench-logo.png" alt="" /><span>${APP_NAME}</span>`;

  const nav = document.createElement('nav');
  nav.className = 'ab-header__nav';
  nav.setAttribute('aria-label', 'Primary');

  const links = NAV_LINKS.map(({ label, path }) => {
    const a = document.createElement('a');
    a.href = path;
    a.textContent = label;
    a.dataset.path = path;
    nav.appendChild(a);
    return a;
  });

  const activeToolLabel = document.createElement('span');
  activeToolLabel.className = 'ab-header__active-tool text-secondary';
  nav.appendChild(activeToolLabel);

  const search = ToolSearch();

  const right = document.createElement('div');
  right.className = 'ab-header__right';


  // The ◐ theme button was removed (16 Nov review): it did nothing yet. Add it back with the theme switcher.

  const tryApi = document.createElement('button');
  tryApi.type = 'button';
  tryApi.className = 'ab-header__try-api';
  tryApi.innerHTML = 'Try API <span class="ab-header__try-api-tag">New · Free</span>';
  tryApi.addEventListener('click', () => openApiPanel());

  // Phones and tablets: the nav folds away under 900px, so a ☰ button opens it as a drop-down panel.
  const menuToggle = document.createElement('button');
  menuToggle.type = 'button';
  menuToggle.className = 'ab-header__menu-toggle';
  menuToggle.setAttribute('aria-label', 'Open menu');
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.setAttribute('aria-controls', 'ab-mobile-menu');
  menuToggle.innerHTML = '<span class="ab-header__menu-bars" aria-hidden="true"></span>';

  const menu = document.createElement('nav');
  menu.id = 'ab-mobile-menu';
  menu.className = 'ab-header__mobile-menu';
  menu.setAttribute('aria-label', 'Menu');
  menu.hidden = true;
  const menuLinks = NAV_LINKS.map(({ label, path }) => {
    const a = document.createElement('a');
    a.href = path;
    a.textContent = label;
    a.dataset.path = path;
    menu.appendChild(a);
    return a;
  });
  const menuSearch = document.createElement('button');
  menuSearch.type = 'button';
  menuSearch.className = 'ab-header__mobile-search';
  menuSearch.innerHTML = `${iconSvg('search', { class: 'ab-header__search-icon' })}<span>Search tools</span>`;
  menuSearch.addEventListener('click', () => { setMenu(false); openCommandPalette(); });
  menu.appendChild(menuSearch);

  function setMenu(open) {
    menu.hidden = !open;
    header.classList.toggle('is-menu-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
  menuToggle.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuToggle.focus(); } });
  document.addEventListener('click', (e) => { if (!menu.hidden && !header.contains(e.target)) setMenu(false); });
  window.matchMedia('(min-width: 900px)').addEventListener?.('change', (e) => { if (e.matches) setMenu(false); });

  right.append(SchemeSwitch(), tryApi, menuToggle);
  inner.append(brand, nav, search.el, right);
  header.append(inner, menu);

  function updateActiveState(path) {
    [...links, ...menuLinks].forEach((link) => {
      const target = link.dataset.path;
      const isMatch = path === target || (target === '/guides' && path.startsWith('/guides/')) || (target === '/shop' && (path === '/vault' || path.startsWith('/vault/')));
      link.classList.toggle('is-active', isMatch);
    });
    setMenu(false);

    const tool = getToolByRoute(path);
    activeToolLabel.textContent = tool ? `/ ${tool.name}` : '';
  }

  updateActiveState(getCurrentPath());
  onRouteChange(updateActiveState);

  return header;
}

/**
 * "Search tools" launcher: a search-styled button (not a live text field)
 * that opens the shared CommandPalette — the same Ctrl/Cmd+K tool finder
 * reachable from anywhere in the app. Kept as a real <button> rather than
 * an <input> so it can't be typed into directly; the palette's own search
 * field is where matching actually happens, so there's exactly one search
 * implementation instead of two that could drift apart.
 */
function ToolSearch() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ab-header__search';
  button.setAttribute('aria-label', 'Search AssetBench tools');

  button.innerHTML = iconSvg('search', { class: 'ab-header__search-icon' });

  const placeholder = document.createElement('span');
  placeholder.className = 'ab-header__search-placeholder';
  placeholder.textContent = 'Search tools...';
  button.appendChild(placeholder);

  const kbd = document.createElement('span');
  kbd.className = 'ab-header__search-kbd';
  kbd.textContent = navigator.platform?.includes('Mac') ? '⌘K' : 'Ctrl K';
  button.appendChild(kbd);

  button.addEventListener('click', () => openCommandPalette());

  return { el: button };
}
