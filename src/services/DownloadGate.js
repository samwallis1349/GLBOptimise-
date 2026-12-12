import { TOOLS } from '../shared/config/tools.js';
import { FULL_ACCESS_CHECKOUT_URL, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, isUnlocked } from '../shared/config/billing.js';
import { TOOL_PRICE_LABEL } from '../shared/config/toolProducts.js';
import { freeUsesLeft, freeUsesLeftTotal, spendUse, usesLeft, onUsesChange } from './UsesService.js';
import { hasSitePackLicense } from './LicenseService.js';
import { trackFunnel, watchCheckoutClicks } from './FunnelService.js';
import { emitSitePulse } from './SitePulseBus.js';

/**
 * Every download from a tool spends one of its free uses (services/UsesService.js; 14 Nov 2026). Rather than edit
 * each tool's export code, downloads are caught where they all end up:
 *  - tools on the page: a download link being clicked, by the visitor or by code (HTMLAnchorElement#click, which is
 *    how downloadBlob() and the tools' own save buttons start a download);
 *  - tools in a sandboxed frame (public/tools/*): public/tools/run-beacon.js asks this page before each download
 *    ('assetbench:uses?'), is told how many are left ('assetbench:uses'), and reports one it let through
 *    ('assetbench:spent') or one it stopped ('assetbench:locked').
 * A tool with none left gets the pricing block over it instead of the file. Several files saved together (a ZIP and
 * its PNGs, a set of texture maps) count as one use.
 */

const SAME_USE_MS = 4000;
let lastSpend = { toolId: null, at: 0 };
let installed = false;

const GATED = new Set(['available', 'beta']);
function currentTool() {
  if (typeof location === 'undefined') return null;
  const tool = TOOLS.find((t) => t.route === location.pathname);
  return tool && GATED.has(tool.status) ? tool : null;
}

/** Decides one download from the tool on screen: true lets it through (spending a use), false shows the pricing block. */
function allow() {
  const tool = currentTool();
  if (!tool || isUnlocked(tool.id)) return true;
  const now = Date.now();
  if (lastSpend.toolId === tool.id && now - lastSpend.at < SAME_USE_MS) return true; // part of the same save
  if (usesLeft(tool.id) <= 0) {
    showPricing(tool);
    return false;
  }
  lastSpend = { toolId: tool.id, at: now };
  spent(tool);
  return true;
}

/** One counted download let through: count it, and tell the visitor while they're pleased with the result. */
function spent(tool) {
  emitSitePulse({ type: 'download', label: `Saved from ${tool.name}`, toolId: tool.id, category: tool.category, intensity: 1.0 });
  const usingSitePack = freeUsesLeft(tool.id) <= 0 && hasSitePackLicense();
  spendUse(tool.id);
  if (!usingSitePack) trackFunnel('free_download');
  showSavedToast(tool, usingSitePack ? 'sitepack' : null);
}

/**
 * 20 Nov (sales review: "people convert better at peak satisfaction than only when blocked"): a small bar, bottom
 * right, the moment a counted download goes through. It never blocks the tool and goes away by itself.
 */
let toast = null;
let toastTimer = 0;
function showSavedToast(tool, packKind = null) {
  if (typeof document === 'undefined') return;
  const left = usesLeft(tool.id);
  const tools = TOOLS.filter((t) => GATED.has(t.status)).length;
  toast?.remove();
  clearTimeout(toastTimer);
  toast = document.createElement('div');
  toast.className = 'uses-toast';
  toast.setAttribute('role', 'status');
  const status = packKind === 'sitepack'
    ? (left > 0
      ? `<b>${left}</b> download${left === 1 ? '' : 's'} left on your Site Pack`
      : `That was your last download on your Site Pack`)
    : (left > 0
      ? `<b>${left}</b> free download${left === 1 ? '' : 's'} left on ${tool.name}`
      : `Free downloads used on ${tool.name} · ${TOOL_PRICE_LABEL} unlocks ${tool.name} unlimited, or Lifetime for ${PRICE_LABEL}`);
  toast.innerHTML = `
    <span class="uses-toast__text"><strong>Saved!</strong> ${status}.</span>
    <a class="uses-toast__cta" href="${FULL_ACCESS_CHECKOUT_URL}" target="_blank" rel="noopener">Full Access (${tools} tools + API), ${FULL_ACCESS_PRICE_LABEL} →</a>
    <button type="button" class="uses-toast__close" aria-label="Close">×</button>`;
  const hide = () => { toast?.remove(); toast = null; clearTimeout(toastTimer); };
  toast.querySelector('.uses-toast__close').addEventListener('click', hide);
  toast.addEventListener('mouseenter', () => clearTimeout(toastTimer));
  toast.addEventListener('mouseleave', () => { toastTimer = setTimeout(hide, 6000); });
  document.body.append(toast);
  toastTimer = setTimeout(hide, 12000);
}

const isDownloadLink = (a) => a instanceof HTMLAnchorElement && a.hasAttribute('download');

let open = null;
/** The pricing block (the same plans as the locked tool page) over the tool, without losing the visitor's work. */
async function showPricing(tool) {
  if (open) return;
  const { Paywall } = await import('../shared/components/Paywall.js');
  const overlay = document.createElement('div');
  overlay.className = 'uses-paywall';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `${tool.name}: downloads used`);
  const box = document.createElement('div');
  box.className = 'uses-paywall__box';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'uses-paywall__close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  const done = () => {
    overlay.remove();
    open = null;
    document.removeEventListener('keydown', onKey);
    // Refresh embedded tool frames immediately after a key is activated in the pricing popup
    const activeTool = currentTool();
    const left = !activeTool || isUnlocked(activeTool.id) ? -1 : usesLeft(activeTool.id);
    document.querySelectorAll('iframe').forEach((f) => f.contentWindow?.postMessage({ type: 'assetbench:uses', left }, '*'));
  };
  const onKey = (e) => { if (e.key === 'Escape') done(); };
  close.addEventListener('click', done);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) done(); });
  document.addEventListener('keydown', onKey);
  box.append(close, Paywall({ tool, onUnlock: done, fromDownload: true }));
  overlay.append(box);
  document.querySelector('.ab-alltools-pop')?.remove();
  document.body.append(overlay);
  open = overlay;
  close.focus();
}

export function installDownloadGate() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  watchCheckoutClicks();

  // Code-started downloads: link.click(), whether or not the link is on the page.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function gatedClick() {
    if (isDownloadLink(this)) {
      if (!allow()) return undefined;
      this.__abAllowed = true; // the click event this fires is already decided
    }
    return click.call(this);
  };
  // Clicks on download links in the page.
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[download]');
    if (!a) return;
    if (a.__abAllowed) { a.__abAllowed = false; return; }
    if (!allow()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // Framed tools.
  const frames = () => [...document.querySelectorAll('iframe')];
  const tell = (win) => {
    const tool = currentTool();
    const left = !tool || isUnlocked(tool.id) ? -1 : usesLeft(tool.id); // -1: no limit
    win.postMessage({ type: 'assetbench:uses', left }, '*');
  };
  window.addEventListener('message', (e) => {
    const type = e.data?.type;
    if (!['assetbench:uses?', 'assetbench:spent', 'assetbench:locked'].includes(type)) return;
    if (!frames().some((f) => f.contentWindow === e.source)) return;
    const tool = currentTool();
    if (type === 'assetbench:spent' && tool && !isUnlocked(tool.id)) {
      const now = Date.now();
      if (!(lastSpend.toolId === tool.id && now - lastSpend.at < SAME_USE_MS)) {
        lastSpend = { toolId: tool.id, at: now };
        spent(tool);
      }
    }
    if (type === 'assetbench:locked' && tool) showPricing(tool);
    tell(e.source);
  });
  // Keep frames up to date when counts change (fresh numbers from the Worker, a key entered).
  onUsesChange(() => frames().forEach((f) => f.contentWindow && tell(f.contentWindow)));
}
