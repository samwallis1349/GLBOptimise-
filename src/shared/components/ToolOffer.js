import { TOOL_DEVICE_LIMIT, TOOL_PRICE_LABEL, toolProduct } from '../config/toolProducts.js';
import { exportAllowance } from '../../services/ExportService.js';
import { refundNoticeShortHtml } from './RefundNotice.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { FREE_USES_PER_TOOL, FULL_ACCESS_CHECKOUT_URL, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, SITE_PACK_DOWNLOADS_LIMIT, isUnlocked, payMethodsHtml } from '../config/billing.js';
import { freeUsesLeft, usesLeft, onUsesChange } from '../../services/UsesService.js';
import { hasSitePackLicense, sitePackDownloadsInfo } from '../../services/LicenseService.js';
import { TOOLS } from '../config/tools.js';

/**
 * Slim bar under a tool: how many downloads are left (Basic free downloads or an existing legacy Site Pack; counts
 * down live as files are saved) and the offer to unlock this tool unlimited for £4.99 once, subscribe to Full Access
 * (£7.99/month), or get Lifetime (£39.99 once). Renders nothing when the visitor already unlocked this tool.
 */
export function ToolOffer(tool) {
  if (tool.free || isUnlocked(tool.id)) return null;
  if (exportAllowance()) return monthlyBar(tool);
  const product = toolProduct(tool.id);

  const usesText = () => {
    const left = usesLeft(tool.id);
    const toolFree = freeUsesLeft(tool.id);
    const sitePack = sitePackDownloadsInfo();
    if (sitePack?.active) {
      return `<b>${left}</b> download${left === 1 ? '' : 's'} left (${sitePack.left} of ${sitePack.limit} on your Site Pack across all tools). ${product ? `Unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, ` : ''}go monthly with <a href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access (${FULL_ACCESS_PRICE_LABEL})</a>, or get <a href="/pricing">Lifetime (${PRICE_LABEL})</a>.`;
    }
    if (sitePack?.exhausted && left <= 0) {
      return `You've used all ${sitePack.limit} downloads on your Site Pack. ${product ? `Unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, ` : ''}subscribe to <a href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access (${FULL_ACCESS_PRICE_LABEL})</a>, or get <a href="/pricing">Lifetime (${PRICE_LABEL})</a>.`;
    }
    if (toolFree > 0) {
      return `<b>${toolFree} free download${toolFree === 1 ? '' : 's'}</b> left on ${tool.name} (${FREE_USES_PER_TOOL} free downloads per tool). Then ${product ? `unlock ${tool.name} unlimited for ${TOOL_PRICE_LABEL} once, ` : ''}<a href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access (${FULL_ACCESS_PRICE_LABEL})</a>, or <a href="/pricing">Lifetime (${PRICE_LABEL})</a>.`;
    }
    return `You've used your ${FREE_USES_PER_TOOL} free download${FREE_USES_PER_TOOL === 1 ? '' : 's'} on ${tool.name} (tools stay fully usable — unlock to download). ${product ? `Unlock ${tool.name} unlimited (${TOOL_PRICE_LABEL} once), ` : ''}<a href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access (${FULL_ACCESS_PRICE_LABEL})</a>, or <a href="/pricing">Lifetime (${PRICE_LABEL})</a>.`;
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
      ${product ? `<a class="btn btn--primary tool-offer__buy" href="${product.checkoutUrl}" target="_blank" rel="noopener">Unlock tool · ${TOOL_PRICE_LABEL}</a>` : `<a class="btn btn--primary tool-offer__buy" href="/pricing">See plans</a>`}
      <a class="btn btn--secondary tool-offer__buy" href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access · ${FULL_ACCESS_PRICE_LABEL}</a>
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

/** With the new plans on: the month's free exports, across every tool. */
function monthlyBar(tool) {
  const bar = document.createElement('aside');
  bar.className = 'tool-offer tool-offer--uses';
  bar.innerHTML = '<span class="tool-offer__text"><span class="tool-offer__trial"></span></span><div class="tool-offer__actions"><a class="btn btn--secondary" href="/pricing">See plans</a></div>';
  const render = () => {
    const a = exportAllowance();
    if (!a) return;
    bar.hidden = isUnlocked(tool.id);
    bar.querySelector('.tool-offer__trial').textContent = !a.signedIn ? `${a.limit} free exports a month across every tool. Sign in when you save your first file.` : `${a.left} of ${a.limit} free exports left this month, across every tool.`;
  };
  render();
  const stop = onUsesChange(() => { if (bar.isConnected) render(); else stop(); });
  return bar;
}
