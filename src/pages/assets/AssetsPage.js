import './assets.css';
import { escapeHtml as esc } from '../../shared/components/ToolCard.js';
import { categories as list, listMarkup } from './LibraryPage.js';
import * as paid from './PaidPacks.js';

/**
 * /free-assets: free files to download, a tab per category (?tab=sounds), packs to buy (?tab=packs) and Python scripts (?tab=python).
 */
export async function render(container) {
  const scripts = await import('./PythonScripts.js');
  const params = new URLSearchParams(location.search);
  // A search or topic address is always the scripts
  const python = params.has('q') || params.has('topic') || params.get('tab') === 'python';
  const packs = !python && params.get('tab') === 'packs';
  const open = list.find((c) => c.id === params.get('tab')) ?? list[0];
  const tab = (id, name, count, on) => `<a href="/free-assets${id === 'models' ? '' : `?tab=${id}`}"${on ? ' aria-current="page"' : ''}>${esc(name)} <span>${count}</span></a>`;
  const tabs = [...list.map((c) => tab(c.id, c.name, c.items.length, !python && !packs && c === open)), tab('packs', 'Packs to buy', paid.packCount, packs), tab('python', 'Python scripts', scripts.scriptCount, python)];
  const head = `<header class="assets-head">
      <h1>Assets</h1>
      <p>Free files for your own projects, and sorted packs to buy.</p>
    </header>
    <nav class="assets-tabs" aria-label="Asset categories">${tabs.join('')}</nav>`;
  if (python) return scripts.render(container, head);
  container.innerHTML = `<div class="assets-page"><section class="section container">${head}${packs ? paid.listMarkup() : listMarkup(open)}</section></div>`;
  return undefined;
}
