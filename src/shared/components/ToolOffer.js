import { TOOL_DEVICE_LIMIT, TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { refundNoticeShortHtml } from './RefundNotice.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { FREE_USES_PER_TOOL, PRICE_LABEL, SITE_PACK_CHECKOUT_URL, SITE_PACK_DOWNLOADS_LIMIT, SITE_PACK_PRICE_LABEL, isUnlocked, payMethodsHtml } from '../config/billing.js';
import { freeUsesLeft, usesLeft, onUsesChange } from '../../services/UsesService.js';
import { hasSitePackLicense, sitePackDownloadsInfo } from '../../services/LicenseService.js';
import { TOOLS } from '../config/tools.js';

/**
 * Slim bar under a tool: how many downloads are left (free download or an active £5 site-wide pack; counts down
 * live as files are saved) and the offer to unlock this tool unlimited for £3 once, grab the £5 Site Pack, or get
 * All Access forever. Renders nothing when the visitor already unlocked this tool (single-tool key, All Access, Team,
 * or free tool).
 */
export function ToolOffer(tool) {
  if (tool.free || isUnlocked(tool.id)) return null;
  const product = toolProduct(tool.id);

  const usesText = () => {
    const left = usesLeft(tool.id);
    const toolFree = freeUsesLeft(tool.id);
    const sitePack = sitePackDownloadsInfo();
    if (sitePack?.active) {
      return `<b>${left}</b> download${left === 1 ? '' : 's'} left (${sitePack.left} of ${sitePack.limit} on your Site Pack across all tools). ${product ? `Unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, top up` : 'Top up'} <a href="${SITE_PACK_CHECKOUT_URL}" target="_blank" rel="noopener">${SITE_PACK_DOWNLOADS_LIMIT} more for ${SITE_PACK_PRICE_LABEL}</a>, or get <a href="/pricing">every tool forever for ${PRICE_LABEL}</a>.`;
    }
    if (sitePack?.exhausted && left <= 0) {
      return `You've used all ${sitePack.limit} downloads on your Site Pack. ${product ? `Unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, top up` : 'Top up'} <a href="${SITE_PACK_CHECKOUT_URL}" target="_blank" rel="noopener">${SITE_PACK_DOWNLOADS_LIMIT} site-wide for ${SITE_PACK_PRICE_LABEL}</a>, or get <a href="/pricing">every tool forever for ${PRICE_LABEL}</a>.`;
    }
    if (toolFree > 0) {
      return `<b>${toolFree} free download${toolFree === 1 ? '' : 's'}</b> left on ${tool.name} (${FREE_USES_PER_TOOL} free downloads on every tool). Then ${product ? `unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, ` : ''}grab ${SITE_PACK_DOWNLOADS_LIMIT} site-wide for ${SITE_PACK_PRICE_LABEL}, or <a href="/pricing">every tool forever for ${PRICE_LABEL}</a>.`;
    }
    return `You've used your ${FREE_USES_PER_TOOL} free download${FREE_USES_PER_TOOL === 1 ? '' : 's'} on ${tool.name} (tools stay fully usable — unlock to download). ${product ? `Unlock ${tool.name} unlimited (${TOOL_PRICE_LABEL} once), ` : ''}grab ${SITE_PACK_DOWNLOADS_LIMIT} site-wide (${SITE_PACK_PRICE_LABEL}), or <a href="/pricing">every tool forever (${PRICE_LABEL})</a>.`;
  };
  const bar = document.createElement('aside');
  bar.className = `tool-offer${product ? '' : ' tool-offer--uses'}`;
  bar.innerHTML = `
    <span class="tool-offer__text">
      <span class="tool-offer__trial" data-uses>${usesText()}</span>
      ${product ? `<strong>Unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once</strong>
      <span class="text-secondary">Unlimited downloads forever · works in your browser on up to ${TOOL_DEVICE_LIMIT} devices, phone included · no subscription</span>
      <span class="tool-offer__refund">${refundNoticeShortHtml()}</span>` : ''}
    </span>
    <div class="tool-offer__actions">
      ${product ? `<a class="btn btn--primary tool-offer__buy" href="${product.checkoutUrl}" target="_blank" rel="noopener">Unlock unlimited · ${TOOL_PRICE_LABEL}</a>` : `<a class="btn btn--primary tool-offer__buy" href="/pricing">See plans</a>`}
      <a class="btn btn--secondary tool-offer__buy" href="${SITE_PACK_CHECKOUT_URL}" target="_blank" rel="noopener">${SITE_PACK_DOWNLOADS_LIMIT} site-wide · ${SITE_PACK_PRICE_LABEL}</a>
      <button type="button" class="btn btn--secondary tool-offer__key-toggle">Enter key</button>
      ${payMethodsHtml('pay-methods pay-methods--bar')}
    </div>
    <div class="tool-offer__form-wrap" style="display: none;"></div>
  `;
  const stop = onUsesChange(() => {
    if (!bar.isConnected) return stop();
    if (isUnlocked(tool.id)) { bar.remove(); return stop(); }
    bar.querySelector('[data-uses]').innerHTML = usesText();
  });

  const toggleBtn = bar.querySelector('.tool-offer__key-toggle');
  const formWrap = bar.querySelector('.tool-offer__form-wrap');
  let formAppended = false;

  toggleBtn.addEventListener('click', () => {
    const isHidden = formWrap.style.display === 'none';
    if (isHidden && !formAppended) {
      formWrap.appendChild(
        LicenseActivationForm({
          toolId: tool.id,
          onActivated: (result) => {
            if (isUnlocked(tool.id)) {
              bar.remove();
              return null;
            }
            if (result.sitePack || hasSitePackLicense()) {
              bar.querySelector('[data-uses]').innerHTML = usesText();
              return `${result.downloadsLimit ?? SITE_PACK_DOWNLOADS_LIMIT} site-wide downloads added across all tools.`;
            }
            const other = TOOLS.find((t) => t.id === result.toolId);
            return `That key is for ${other?.name ?? 'a different tool'}, not ${tool.name}.`;
          },
        }),
      );
      formAppended = true;
    }
    formWrap.style.display = isHidden ? 'block' : 'none';
    toggleBtn.textContent = isHidden ? 'Close' : 'Enter key';
  });

  return bar;
}
