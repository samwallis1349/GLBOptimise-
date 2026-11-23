import { CHECKOUT_URL, LICENSE_MACHINE_LIMIT, PRICE_LABEL, PRICE_HTML, MY_ORDERS_URL, FREE_USES, isUnlocked } from '../config/billing.js';
import { TOOL_DEVICE_LIMIT, TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { TOOLS } from '../config/tools.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { refundNoticeHtml } from './RefundNotice.js';
import { PlanCard, monthlyPriceHtml } from './PlanCard.js';
import { trackFunnel } from '../../services/FunnelService.js';
import { cachedUsageRuns } from '../../services/UsageService.js';

/**
 * The pricing block for a tool whose free downloads are used up (services/UsesService.js) and that has no key:
 * rendered instead of the tool when it's opened (app/routes.js, which then never imports the tool's module), or over
 * it when the last free download has gone (services/DownloadGate.js). Shows the same plan cards as the Pricing page:
 * All Access and, once the tool is on sale by itself (shared/config/toolProducts.js), just this tool.
 * `fromDownload`: it was opened by a download (the visitor's file is made and waiting), so the headline says so.
 * @param {{ tool: import('../config/tools.js').TOOLS[number], onUnlock: () => void, fromDownload?: boolean }} options
 */
export function Paywall({ tool, onUnlock, fromDownload = false }) {
  trackFunnel('paywall_shown');
  const single = toolProduct(tool.id);
  const wrap = document.createElement('div');
  wrap.className = 'container section';

  const head = document.createElement('div');
  head.className = 'pricing-page__header paywall__header';
  head.innerHTML = `
    <h1 class="pricing-page__title">${fromDownload
      ? 'Your file is ready. Unlock to download it now'
      : `You've used your ${FREE_USES} free downloads from ${tool.name}`}</h1>
    <p class="paywall__hook"><b>£15 once</b> · No subscription, ever · every tool + the Cloud API</p>
    <p class="pricing-page__sub">${fromDownload
      ? `Your work stays right here: unlock, enter the key below, then press download again. You've used your ${FREE_USES} free downloads from ${tool.name}.`
      : `Keep going with ${single ? `just ${tool.name}, or ` : ''}every tool on All Access. Other tools still have their own ${FREE_USES} free downloads.`} <a href="/pricing">Compare all plans</a></p>
  `;

  const grid = document.createElement('div');
  grid.className = 'plan-grid';
  if (single) {
    grid.appendChild(PlanCard({
      title: `Just ${tool.name}`,
      lede: 'Keep using this one tool, for good',
      head: `${tool.name}, unlocked`,
      lines: [`= on up to ${TOOL_DEVICE_LIMIT} devices, phone included`, '= no subscription'],
      price: `<b>${TOOL_PRICE_LABEL}</b> once`,
      cta: `Unlock ${tool.name}`,
      ctaHref: single.checkoutUrl,
      renews: 'Pay once. Yours to keep.',
      features: ['Unlimited use of this tool', 'Files stay on your device', { text: 'Every other tool', off: true }, { text: 'Cloud API operations', off: true }],
      tone: 'plain',
    }));
  }
  const all = PlanCard({
    title: 'All Access',
    badge: 'API',
    lede: 'Every Asset Bench tool plus the Cloud API',
    head: 'Every tool + 1,000 API operations/month',
    lines: [`= ${TOOLS.filter((t) => t.status !== 'paused').length} browser tools, unrestricted`, `= one key on ${LICENSE_MACHINE_LIMIT} machines`],
    price: PRICE_HTML,
    cta: 'Get All Access',
    ctaHref: CHECKOUT_URL,
    renews: 'Pay once. Yours forever.',
    features: [`Unlocks ${tool.name} and every other tool, for good`, '1,000 Cloud API operations/month', 'No subscription'],
    tone: 'amber',
  });
  all.querySelector('.plan-card__title').insertAdjacentHTML('beforeend', `<span class="plan-card__badge plan-card__badge--star">★ Best value${single ? ` · all ${TOOLS.filter((t) => t.status !== 'paused').length} tools` : ''}</span>`);
  // Trust strip under the button: how much the tools are used, and that the key comes at once.
  const runs = Object.values(cachedUsageRuns()).reduce((t, n) => t + (Number(n) || 0), 0);
  const cta = all.querySelector('.plan-card__renews, .plan-card__cta');
  const trust = document.createElement('p');
  trust.className = 'paywall__trust';
  trust.innerHTML = [
    runs >= 100 ? `<span><b>${runs.toLocaleString('en-GB')}</b> files run through Asset Bench</span>` : '',
    '<span>Key delivered instantly</span>',
    '<span>Secure Stripe checkout</span>',
  ].filter(Boolean).join('');
  if (cta) cta.after(trust); else all.append(trust);
  grid.appendChild(all);
  grid.style.setProperty('--plans', grid.children.length);

  const panel = document.createElement('div');
  panel.className = 'panel paywall paywall__keys';
  panel.innerHTML = `
    ${refundNoticeHtml()}
    <p class="paywall__divider text-secondary">Already bought? Enter the license key from your receipt email.</p>
  `;

  panel.appendChild(LicenseActivationForm({
    toolId: tool.id,
    onActivated: (result) => {
      if (isUnlocked(tool.id)) {
        onUnlock();
        return null;
      }
      // A single-tool key for some other tool: it's saved, but this page stays locked.
      const other = TOOLS.find((t) => t.id === result.toolId);
      return `That key unlocks ${other?.name ?? 'a different tool'}, not ${tool.name}.`;
    },
  }));

  const lost = document.createElement('p');
  lost.className = 'text-secondary';
  lost.style.cssText = 'margin-top: var(--space-4); font-size: 13px;';
  lost.innerHTML = `Lost your key? It's on your Stripe receipt - <a href="${MY_ORDERS_URL}">how to find it</a>.`;
  panel.appendChild(lost);
  wrap.classList.add('pricing-page');
  wrap.append(head, grid, panel);
  return wrap;
}
