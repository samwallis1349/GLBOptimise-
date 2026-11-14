import { TOOL_DEVICE_LIMIT, TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { refundNoticeShortHtml } from './RefundNotice.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { FREE_USES, PRICE_LABEL, isUnlocked, payMethodsHtml } from '../config/billing.js';
import { usesLeft, onUsesChange } from '../../services/UsesService.js';
import { TOOLS } from '../config/tools.js';

/**
 * Slim bar above a tool: how many of its free downloads are left (services/UsesService.js; counts down live as files
 * are saved) and, once the tool is on sale by itself (shared/config/toolProducts.js), just that tool for 99p - the
 * key from the receipt email unlocks it in the browser on the buyer's phone and computer. Renders nothing when the
 * visitor already has a key for it, or All Access.
 */
export function ToolOffer(tool) {
  if (tool.free || isUnlocked(tool.id)) return null;
  const product = toolProduct(tool.id);

  const usesText = () => {
    const left = usesLeft(tool.id);
    return left
      ? `<b>${left} of ${FREE_USES}</b> free downloads left from ${tool.name}. Then ${product ? `keep it for ${TOOL_PRICE_LABEL}, or ` : ''}get <a href="/pricing">every tool for ${PRICE_LABEL}</a>.`
      : `You've used your ${FREE_USES} free downloads from ${tool.name}. ${product ? `Keep it for ${TOOL_PRICE_LABEL}, or get` : 'Get'} <a href="/pricing">every tool for ${PRICE_LABEL}</a>.`;
  };
  const bar = document.createElement('aside');
  bar.className = `tool-offer${product ? '' : ' tool-offer--uses'}`;
  bar.innerHTML = `
    <span class="tool-offer__text">
      <span class="tool-offer__trial" data-uses>${usesText()}</span>
      ${product ? `<strong>Keep ${tool.name} for ${TOOL_PRICE_LABEL}</strong>
      <span class="text-secondary">One-time · works in your browser on up to ${TOOL_DEVICE_LIMIT} devices, phone included · nothing to install</span>
      <span class="tool-offer__refund">${refundNoticeShortHtml()}</span>` : ''}
    </span>
    <div class="tool-offer__actions">
      ${product ? `<a class="btn btn--primary tool-offer__buy" href="${product.checkoutUrl}" target="_blank" rel="noopener">Unlock for ${TOOL_PRICE_LABEL}</a>` : `<a class="btn btn--primary tool-offer__buy" href="/pricing">See plans</a>`}
      <button type="button" class="btn btn--secondary tool-offer__key-toggle">Enter key</button>
      ${payMethodsHtml('pay-methods pay-methods--bar')}
    </div>
    <div class="tool-offer__form-wrap" style="display: none;"></div>
  `;
  const stop = onUsesChange(() => {
    if (!bar.isConnected) return stop();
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
            const other = TOOLS.find((t) => t.id === result.toolId);
            return `That key unlocks ${other?.name ?? 'a different tool'}, not ${tool.name}.`;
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
