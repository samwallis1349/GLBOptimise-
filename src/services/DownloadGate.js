import { TOOLS } from '../shared/config/tools.js';
import { FULL_ACCESS_CHECKOUT_URL, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, isUnlocked, unlockedHere } from '../shared/config/billing.js';
import { TOOL_PRICE_LABEL } from '../shared/config/toolProducts.js';
import { freeUsesLeft, freeUsesLeftTotal, initUses, spendUse, usesLeft, usesSyncBlocked, onUsesChange } from './UsesService.js';
import { hasSitePackLicense, sitePackDownloadsLeft, spendSitePackDownload } from './LicenseService.js';
import { exportAllowance, exportId, exportsOn, finishExport, forgetExportId, loadExports, startExport } from './ExportService.js';
import { accountUnlocks, loadUser } from './AccountService.js';
import { FREE_ALLOWANCES } from '../shared/config/pricing.js';
import { trackFunnel, watchCheckoutClicks } from './FunnelService.js';
import { emitSitePulse } from './SitePulseBus.js';
import { recordItemDownload, recordStep, recordToolDownload } from './UsageService.js';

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
 *
 * With the new plans on (25 Dec 2026) an export is held instead: the file is kept in memory, the server is asked
 * (ExportService.js), and it's saved once allowed, after signing in or buying a plan if need be. Framed tools ask the
 * same way with 'assetbench:export' and get 'assetbench:export-answer'.
 */

const SAME_USE_MS = 1500;
let lastSpend = { toolId: null, at: 0 };
let installed = false;

const GATED = new Set(['available', 'beta']);
function currentTool() {
  if (typeof location === 'undefined') return null;
  const tool = TOOLS.find((t) => t.route === location.pathname);
  return tool && GATED.has(tool.status) ? tool : null;
}

function recordAnchorDownload(anchor) {
  const tool = currentTool();
  if (tool) {
    recordToolDownload(tool.id);
    return;
  }
  if (!anchor) return;
  const rawHref = anchor.getAttribute('href') || '';
  // Paid and free pack ZIPs are already counted server-side by worker/packs.js
  if (/\/api\/vault\/(?:pack-download|free-pack)\b/.test(rawHref)) return;
  const rawName = anchor.getAttribute('download') || '';
  const pathPart = rawHref.startsWith('blob:') || rawHref.startsWith('data:')
    ? ''
    : rawHref.split(/[?#]/)[0];
  const fileName = (rawName && rawName !== 'true' ? rawName : pathPart.split('/').pop() || '').trim();
  const pagePath = typeof location !== 'undefined' ? location.pathname : '';
  // made on the page, perhaps from the visitor's own file: count the page, never the file's name
  const base = pathPart ? fileName.replace(/\.[^.]+$/, '') || 'download' : `made on ${pagePath}`;
  let category = 'Site Download';
  let prefix = 'site';
  if (/^\/extensions\/|extension/i.test(pathPart)) { category = 'Browser Extension'; prefix = 'ext'; }
  else if (/^\/animations\//i.test(pathPart)) { category = 'Animation Pack'; prefix = 'anim'; }
  else if (/colouring/i.test(fileName) || /colouring/i.test(pagePath)) { category = 'Colouring Page'; prefix = 'colouring'; }
  else if (/^\/vault\//i.test(pathPart) || /^\/vault\b/i.test(pagePath)) { category = 'Vault Asset'; prefix = 'vault'; }
  else if (/^\/shop\b/i.test(pagePath)) { category = 'Shop Asset'; prefix = 'shop'; }
  const slug = base.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'file';
  const pretty = base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 100);
  recordItemDownload(`${prefix}:${slug}`, { name: pretty || slug, category });
}

// Steps towards a purchase (shared/config/steps.js). Files saved together are one export.
let batchClicked = null; // the press that opened the batch prompt was counted; its ZIP isn't another
function countClick(tool) {
  if (batchClicked === tool.id) { batchClicked = null; return; }
  recordStep('export_clicked');
}
let lastDirect = 0;
/** An export that needed no permission: a free tool, a licence key, or the old free downloads. */
function countDirect(tool) {
  const now = Date.now();
  const same = now - lastDirect < SAME_USE_MS;
  lastDirect = now;
  if (same) return;
  countClick(tool);
  recordStep('export_completed');
}

/** Decides one download from the tool on screen: true lets it through (spending a use), false shows the pricing block. */
function allow(anchor = null) {
  const tool = currentTool();
  if (anchor && asksServer(tool)) {
    hold(tool, anchor);
    return false;
  }
  return allowHere(tool, anchor);
}
/** The old rules: used while the new plans are off, and for free tools and licence keys at any time. */
function allowHere(tool, anchor = null, counted = false) {
  if (!tool) {
    recordAnchorDownload(anchor);
    return true;
  }
  if (isUnlocked(tool.id)) {
    if (!counted) countDirect(tool);
    recordToolDownload(tool.id);
    emitSitePulse({ type: 'download', label: `Saved from ${tool.name}`, toolId: tool.id, category: tool.category, intensity: 1.0 });
    return true;
  }
  const now = Date.now();
  if (lastSpend.toolId === tool.id && now - lastSpend.at < SAME_USE_MS) return true; // part of the same save
  if (usesLeft(tool.id) <= 0) {
    if (usesSyncBlocked()) initUses(true);
    if (!counted) countClick(tool);
    recordStep('limit_reached');
    showPricing(tool);
    return false;
  }
  lastSpend = { toolId: tool.id, at: now };
  if (!counted) countDirect(tool);
  spent(tool);
  return true;
}

/** One counted download let through: count it, and tell the visitor while they're pleased with the result. */
function spent(tool) {
  recordToolDownload(tool.id);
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
  const monthly = exportAllowance();
  if (monthly) { say(monthly.left ? `Saved. ${monthly.left} of ${monthly.limit} free exports left this month.` : 'Saved. That was your last free export this month.'); return; }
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

const asksServer = (tool) => Boolean(tool) && exportsOn() !== false && !unlockedHere(tool.id);

/** Takes the file before the tool lets go of its blob: link, then saves it if the export is allowed. */
async function hold(tool, a) {
  const file = { href: a.href, name: a.getAttribute('download') || '' };
  const blob = file.href.startsWith('blob:') ? fetch(file.href).then((r) => r.blob()).catch(() => null) : undefined;
  const answer = decide(tool, file.name, (async () => (await blob)?.size ?? 0)());
  const data = await blob;
  if (data === null) { say('That file couldn’t be read. Please export it again.'); return; }
  const go = await answer;
  if (!go) return;
  try {
    const link = document.createElement('a');
    link.href = data ? URL.createObjectURL(data) : file.href;
    link.download = file.name;
    link.style.display = 'none';
    link.__abAllowed = true;
    document.body.append(link);
    announce(link);
    nativeClick.call(link);
    link.remove();
    if (go.prompted) offerFile(link.href, file.name);
    else if (data) setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    go.saved(true);
  } catch (err) {
    console.error('[export] not saved:', err);
    go.saved(false);
    say('That file couldn’t be saved. It hasn’t used an export. Please try again.');
  }
}

let group = null; // files saved together are one export
/** Resolves { saved } if this export may be saved, or null. */
function decide(tool, name, size) {
  const now = Date.now();
  if (group && group.toolId === tool.id && ((now - group.last < SAME_USE_MS && now - group.first < 10_000) || (!group.settled && group.name === name))) {
    group.last = now;
    return group.answer;
  }
  const mine = { toolId: tool.id, name, first: now, last: now, settled: false };
  group = mine;
  countClick(tool);
  let done = false;
  const counting = (go) => go && { prompted: go.prompted, saved(ok) { if (ok && !done) { done = true; recordStep('export_completed'); } go.saved(ok); } };
  mine.answer = size.then((bytes) => permission(tool, `${tool.id}|${name}|${bytes}`)).catch((err) => { console.error('[export]', err); say('Something went wrong. Please try that export again.'); return null; })
    .then(counting).then((r) => { mine.settled = true; mine.last = Date.now(); if (!r && group === mine) group = null; return r; });
  return mine.answer;
}

async function permission(tool, key) {
  if (exportsOn() === null) await loadExports();
  if (exportsOn() === false || unlockedHere(tool.id)) return allowHere(tool, null, true) ? { saved() {} } : null;
  let prompted = false; // a sign-in or plan came first, so the browser may no longer link this to the visitor's click
  const passed = (r, id = null) => {
    recordToolDownload(tool.id);
    emitSitePulse({ type: 'download', label: `Saved from ${tool.name}`, toolId: tool.id, category: tool.category, intensity: 1.0 });
    if (r?.counted) { trackFunnel('free_download'); showSavedToast(tool); } else if (r?.repeat) say('Saved again. It didn’t use another export.');
    let told = false;
    return { prompted, saved(ok) { if (told || !id) return; told = true; if (!ok) forgetExportId(key); finishExport(id, ok); } };
  };
  const pack = () => (sitePackDownloadsLeft() > 0 && spendSitePackDownload() ? passed(null) : null); // an old Site Pack
  for (let tries = 0; tries < 6; tries++) {
    if (exportsOn() && !exportAllowance().signedIn) {
      const fromPack = pack();
      if (fromPack) return fromPack;
      const { openSignIn } = await import('../shared/components/SignInModal.js');
      if (!await openSignIn({ reason: `Your file is ready. Sign in free to export it. You get ${FREE_ALLOWANCES.exportsPerMonth} exports a month, no card needed.` })) return null;
      prompted = true;
      await loadExports({ force: true });
      if (unlockedHere(tool.id)) return passed(null);
    }
    const id = exportId(key);
    const r = await startExport(id, tool.id);
    if (r.ok) return passed(r, id);
    if (r.status === 401) { await loadUser({ force: true }); continue; }
    if (r.status === 409) { forgetExportId(key); continue; }
    if (r.status === 402) {
      const fromPack = pack();
      if (fromPack) return fromPack;
      await loadUser({ force: true }); // a pass that has just run out no longer counts as unlimited here either
      recordStep('limit_reached');
      const { askForPlan } = await import('../shared/components/ExportPrompt.js');
      if (!await askForPlan({ tool })) return null;
      prompted = true;
      if (unlockedHere(tool.id)) return passed(null);
      continue;
    }
    if (r.status === 429) { say(r.error); return null; }
    if (accountUnlocks(tool.id)) return passed(null); // our fault or a lost connection: never stop someone who has paid
    say('We couldn’t reach the site to save that. Check your connection and export it again. It won’t count twice.');
    return null;
  }
  say('That export couldn’t be saved. Please try again.');
  return null;
}

/** Saving several input files together needs the pass, Pro or a licence key. Call before building the ZIP. */
export async function allowBatch(files) {
  const tool = currentTool();
  if (files < 2 || !asksServer(tool)) return true;
  if (exportsOn() === null) await loadExports();
  if (!exportsOn() || isUnlocked(tool.id) || sitePackDownloadsLeft() > 0) return true;
  const { askForPlan } = await import('../shared/components/ExportPrompt.js');
  countClick(tool);
  const yes = await askForPlan({ tool, files });
  batchClicked = yes ? tool.id : null;
  return yes;
}

/**
 * After a sign-in or payment the file is saved without a fresh click, which some browsers block without telling us. So
 * the note also has a button for it. It's the same export, so it never counts again.
 */
function offerFile(href, name) {
  if (!toast?.isConnected) say('Your file is saved.');
  clearTimeout(toastTimer); // stays until it's closed or used
  const mine = toast;
  const link = document.createElement('a');
  link.className = 'uses-toast__cta';
  link.href = href;
  link.download = name;
  link.textContent = 'Download your file';
  link.__abOwn = true;
  link.addEventListener('click', () => setTimeout(() => mine.remove(), 1000));
  mine.lastChild.before(link);
}

/** A short note in the corner. */
function say(text) {
  if (typeof document === 'undefined') return;
  toast?.remove();
  clearTimeout(toastTimer);
  toast = document.createElement('div');
  toast.className = 'uses-toast';
  toast.setAttribute('role', 'status');
  toast.innerHTML = '<span class="uses-toast__text"></span><button type="button" class="uses-toast__close" aria-label="Close">×</button>';
  toast.firstChild.textContent = text;
  const mine = toast;
  toast.lastChild.addEventListener('click', () => mine.remove());
  document.body.append(toast);
  toastTimer = setTimeout(() => mine.remove(), 12_000);
}

const isDownloadLink = (a) => a instanceof HTMLAnchorElement && a.hasAttribute('download') && !a.__abOwn;

/** What an export button says beside its name: how many are left, or nothing when there's no limit. */
export function exportNote(tool) {
  const a = exportAllowance();
  if (!tool || !a || isUnlocked(tool.id) || sitePackDownloadsLeft() > 0) return '';
  return a.signedIn ? `${a.left} of ${a.limit} free left` : `${a.limit} free a month`;
}
// Tools name their own export buttons, so they're found by their words. The note is drawn with CSS from an attribute:
// nothing is added to the tool's page, and it's part of the button's name for screen readers. Framed tools: run-beacon.js.
const EXPORT_WORDS = /^\W*(export|download|save \w)|\band download$|\(zip\)$/i;
const NOT_EXPORT = /\b(sample|example|project|preset|settings|template|session|key|extension|app|windows|installer|layout|site)\b/i;
function labelExportButtons() {
  let due = 0;
  const run = () => {
    due = 0;
    const note = exportNote(currentTool());
    const root = document.querySelector('#app main') || document.querySelector('#app') || document.body;
    const seen = new Set();
    if (note) root.querySelectorAll('button, a[download]').forEach((b) => {
      const words = b.textContent.replace(/\s+/g, ' ').trim();
      if (words.length < 40 && EXPORT_WORDS.test(words) && !NOT_EXPORT.test(words) && !b.closest('.uses-toast, .modal')) { seen.add(b); if (b.dataset.abLeft !== note) b.dataset.abLeft = note; }
    });
    document.querySelectorAll('[data-ab-left]').forEach((b) => { if (!seen.has(b)) delete b.dataset.abLeft; });
  };
  const soon = () => { due ||= setTimeout(run, 200); };
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  onUsesChange(soon);
  soon();
}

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

/** Tells the page which file just left a tool, so "next tool" can carry it on (ToolChainCard.js). */
function announce(a) {
  window.dispatchEvent(new CustomEvent('assetbench:file-out', { detail: { url: a.href, name: a.download } }));
}

const nativeClick = typeof HTMLAnchorElement === 'undefined' ? null : HTMLAnchorElement.prototype.click;
export function installDownloadGate() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  watchCheckoutClicks();

  labelExportButtons();

  // Code-started downloads: link.click(), whether or not the link is on the page.
  HTMLAnchorElement.prototype.click = function gatedClick() {
    if (isDownloadLink(this)) {
      if (!allow(this)) return undefined;
      announce(this);
      this.__abAllowed = true; // the click event this fires is already decided
    }
    return nativeClick.call(this);
  };
  // Clicks on download links in the page.
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[download]');
    if (!a || a.__abOwn) return;
    if (a.__abAllowed) { a.__abAllowed = false; return; }
    if (!allow(a)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    announce(a);
  }, true);

  // Framed tools.
  const frames = () => [...document.querySelectorAll('iframe')];
  const tell = (win) => {
    const tool = currentTool();
    const left = !tool || isUnlocked(tool.id) ? -1 : usesLeft(tool.id); // -1: no limit
    win.postMessage({ type: 'assetbench:uses', left, ask: asksServer(tool), note: exportNote(tool) }, '*');
  };
  const held = new Map(); // framed exports being saved
  window.addEventListener('message', (e) => {
    const type = e.data?.type;
    if (!['assetbench:uses?', 'assetbench:spent', 'assetbench:locked', 'assetbench:download', 'assetbench:export', 'assetbench:export-saved', 'assetbench:batch'].includes(type)) return;
    if (!frames().some((f) => f.contentWindow === e.source)) return;
    const tool = currentTool();
    const answer = (ok, prompted = false) => e.source?.postMessage({ type: 'assetbench:export-answer', n: e.data.n, ok, prompted }, '*');
    if (type === 'assetbench:batch') { allowBatch(Number(e.data.files) || 0).then(answer, () => answer(false)); return; }
    if (type === 'assetbench:export') {
      if (!tool) { answer(true); return; }
      decide(tool, String(e.data.name ?? '').slice(0, 200), Promise.resolve(Number(e.data.size) || 0)).then((go) => { if (go) held.set(e.data.n, go); answer(Boolean(go), Boolean(go?.prompted)); });
      return;
    }
    if (type === 'assetbench:export-saved') { held.get(e.data.n)?.saved(e.data.ok === true); held.delete(e.data.n); return; }
    if (asksServer(tool) && exportsOn() && (type === 'assetbench:spent' || type === 'assetbench:locked')) {
      if (type === 'assetbench:locked') { import('../shared/components/ExportPrompt.js').then((m) => m.askForPlan({ tool })); return; } // its own "See plans" button
      // a framed tool asking the old way
      decide(tool, '', Promise.resolve(0)).then((go) => go?.saved(true));
      return;
    }
    if (type === 'assetbench:download' && tool) {
      countDirect(tool);
      recordToolDownload(tool.id);
      emitSitePulse({ type: 'download', label: `Saved from ${tool.name}`, toolId: tool.id, category: tool.category, intensity: 1.0 });
      return;
    }
    if (type === 'assetbench:spent' && tool && !isUnlocked(tool.id)) {
      const now = Date.now();
      if (!(lastSpend.toolId === tool.id && now - lastSpend.at < SAME_USE_MS)) {
        lastSpend = { toolId: tool.id, at: now };
        countDirect(tool);
        spent(tool);
      }
    }
    if (type === 'assetbench:locked' && tool) { countClick(tool); recordStep('limit_reached'); showPricing(tool); }
    tell(e.source);
  });
  // Keep frames up to date when counts change (fresh numbers from the Worker, a key entered).
  onUsesChange(() => frames().forEach((f) => f.contentWindow && tell(f.contentWindow)));
}
