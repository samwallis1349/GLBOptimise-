import './assets.css';
import { render as renderShop } from '../vault/VaultPage.js';
import { assetsShop } from './assetItems.js';

/**
 * /free-assets: the Shop's layout filled with free files and packs to buy (?tab=sounds, ?tab=packs), and the Python scripts (?tab=python).
 */
export async function render(container) {
  const scripts = await import('./PythonScripts.js');
  const params = new URLSearchParams(location.search);
  // A search or topic address is always the scripts
  if (params.has('q') || params.has('topic') || params.get('tab') === 'python') {
    return scripts.render(container, `<header class="assets-head"><h1>Python scripts</h1></header>
      <nav class="assets-tabs" aria-label="Asset categories"><a href="/free-assets">← All assets</a></nav>`);
  }
  return renderShop(container, assetsShop(scripts.scriptCount));
}
