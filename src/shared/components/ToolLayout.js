import '../../styles/tool-tokens.css';
import { exportAllowance } from '../../services/ExportService.js';
import './toolLayout.css';
import { CATEGORIES } from '../config/tools.js';
import { FREE_ALLOWANCES } from '../config/pricing.js';
import { FULL_ACCESS_CHECKOUT_URL, isUnlocked } from '../config/billing.js';
import { TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { onUsesChange, usesLeft } from '../../services/UsesService.js';

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The shared tool page (16 Dec 2026 design; Texture Resizer is the pilot). Top to bottom:
 *   header bar (breadcrumb, All tools, Full Access) · hero (trust chips, H1, one line, free-downloads meter)
 *   · the tool itself (`toolArea`: the tool's mount() draws its "1 · Add files" and "2 · Choose output" cards there)
 *   · tips · What next? · How it works + Questions · More from this tool · unlock panel.
 * The site header and footer stay as they are, around it. routes.js mountToolV2() fills the slots with the shared
 * components (ToolNextSteps, ToolGuide, ToolOffer...), whose wording and logic don't change here.
 *
 * A tool opts in with `layout: 'v2'` in config/tools.js and may export from its index.js:
 *   export const layout = { trust: ['Runs in your browser', ...], tips: [{ title, text }, ...] };
 *
 * @returns {{ el: HTMLElement, toolArea: HTMLElement, slot: (name: string) => HTMLElement, destroy: () => void }}
 */
export function ToolLayout(tool, { trust = [], tips = [] } = {}) {
  const category = CATEGORIES.find((c) => c.id === tool.category);
  const el = document.createElement('div');
  el.className = 'tl';
  el.innerHTML = `
    <nav class="tl-bar" aria-label="Breadcrumb">
      <ol class="tl-crumbs">
        <li><a href="/tools">Tools</a></li>
        ${category ? `<li><a href="/tools#bento-group-${esc(category.id)}">${esc(category.label)}</a></li>` : ''}
        <li aria-current="page">${esc(tool.name)}</li>
      </ol>
      <div class="tl-bar__links">
        <a class="tl-link" href="/tools">All tools</a>
        <a class="tl-link tl-link--accent" href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access £7.99/mo</a>
      </div>
    </nav>

    <header class="tl-hero">
      <div class="tl-hero__main">
        ${trust.length ? `<ul class="tl-chips" aria-label="About this tool">${trust.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        <h1 class="tl-title">${esc(tool.name)}</h1>
        <p class="tl-lede">${esc(tool.description)}</p>
        <div class="tl-helpers" data-slot="helpers"></div>
      </div>
      <div class="tl-meter" data-slot="meter" hidden></div>
    </header>

    <div class="tl-tool" data-slot="tool"></div>

    ${tips.length ? `<section class="tl-tips" aria-label="Tips">${tips.map((t) => `<article class="tl-tip"><h2>${esc(t.title)}</h2><p>${esc(t.text)}</p></article>`).join('')}</section>` : ''}
    <div data-slot="next"></div>
    <div data-slot="guide"></div>
    <details class="tl-more" data-slot="more-wrap" hidden>
      <summary>More from ${esc(tool.name)}</summary>
      <div class="tl-more__body" data-slot="more"></div>
    </details>
    <section class="tl-unlock" data-slot="unlock" aria-label="Unlock ${esc(tool.name)}" hidden></section>
    <div data-slot="after"></div>
  `;
  const slot = (name) => el.querySelector(`[data-slot="${name}"]`);
  const stopMeter = mountMeter(tool, slot('meter'));
  document.body.classList.add('ab-v2');
  return {
    el,
    toolArea: slot('tool'),
    slot,
    destroy() {
      stopMeter?.();
      document.body.classList.remove('ab-v2');
    },
  };
}

/** Free-downloads meter in the hero, on the same counter as the paywall (UsesService). Hidden when free or unlocked. */
function mountMeter(tool, box) {
  if (tool.free) return null;
  const product = toolProduct(tool.id);
  const render = () => {
    if (isUnlocked(tool.id)) { box.hidden = true; return; }
    const left = Math.max(0, usesLeft(tool.id));
    const monthly = exportAllowance();
    const total = monthly?.limit ?? FREE_ALLOWANCES.toolDownloads;
    const pct = total ? Math.min(100, Math.round((left / total) * 100)) : 0;
    box.hidden = false;
    box.innerHTML = `
      <p class="tl-meter__label" id="tl-meter-label">${monthly ? 'Free exports this month' : 'Free downloads'}</p>
      <p class="tl-meter__count"><strong>${left}</strong> of ${total} left</p>
      <div class="tl-meter__track" role="meter" aria-labelledby="tl-meter-label" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${Math.min(left, total)}"><span style="width:${pct}%"></span></div>
      ${product && !monthly
        ? `<a class="tl-meter__link" href="${esc(product.checkoutUrl)}" target="_blank" rel="noopener">Unlimited for ${esc(TOOL_PRICE_LABEL)} once</a>`
        : '<a class="tl-meter__link" href="/pricing">See unlimited plans</a>'}
    `;
  };
  render();
  return onUsesChange(render);
}
