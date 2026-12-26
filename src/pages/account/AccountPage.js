import '../../shared/components/signIn.css';
import './account.css';
import { navigate } from '../../app/router.js';
import { openCommandPalette } from '../../shared/effects/CommandPalette.js';
import { openSignIn } from '../../shared/components/SignInModal.js';
import { enablePlanButtons, planChoicesHtml, wirePlanChoices } from '../../shared/components/planChoices.js';
import { APP_NAME } from '../../shared/config/app.js';
import { SALE } from '../../shared/config/pricing.js';
import { getOrderedTools, getToolById, isListed, listedTools } from '../../shared/config/tools.js';
import { iconSvg } from '../../shared/utils/icons.js';
import { toolIcon } from './toolIcons.js';
import { billingLink, buyPlan, claimKey, confirmPlan, currentUser, deleteAccount, getAccount, getAccountPart, loadUser, onAccountChange, plansOnSale, refundPro, revealKey, setMarketing, signOut, signOutEverywhere } from '../../services/AccountService.js';

/**
 * /account and its sections (redesigned 26 Dec 2026; server: worker/account.js, worker/accountSections.js). Every box
 * loads by itself: it holds its space while it waits, and offers Try again if its own part of the server fails.
 */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pounds = (pence) => `£${(pence / 100).toFixed(pence % 100 ? 2 : 0)}`;
const money = (pence, currency) => (pence === 0 ? 'Free' : currency === 'gbp' ? pounds(pence) : new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(pence / 100));
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const dayTime = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' at ', ', ');
const shortDay = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const when = (ms) => {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const time = new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${ms >= midnight ? 'Today' : ms >= new Date(midnight - 1).setHours(0, 0, 0, 0) ? 'Yesterday' : shortDay(ms)}, ${time}`;
};
const toolName = (id) => getToolById(id)?.name ?? id;
const licenceName = (l) => (l.tool ? `${l.name}: ${toolName(l.tool)}` : l.name);
const STATUS = { queued_for_habitat: 'Queued', in_production: 'Being made', quality_check: 'Being checked', delivered: 'Ready to download', failed: 'Delayed' };
const FILES_LINE = 'Your files stay on your device, so past exports can’t be downloaded from here.';

const NAV_ICON = {
  overview: '<path d="m4 11 8-7 8 7v9h-5.500v-6h-5v6H4z"/>',
  purchases: '<path d="M12 4v11m-5-5 5 5 5-5M4 20h16"/>',
  exports: '<path d="M4 6h16M4 12h11M4 18h16"/>',
  'licence-keys': '<circle cx="8" cy="12" r="4.500"/><circle cx="8" cy="12" r=".6"/><path d="M12.500 10.500H21V15h-2.500v-1.500H16V15h-3"/>',
  billing: '<path d="M3 5h18v14H3zM3 10h18M7 15h4"/>',
  settings: '<path d="M4 8h9m5 0h2M4 16h2m5 0h9"/><circle cx="15.500" cy="8" r="2.300"/><circle cx="8.500" cy="16" r="2.300"/>',
  out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M9 12h10"/>',
};
const navIcon = (id) => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="square" aria-hidden="true">${NAV_ICON[id]}</svg>`;
const SECTIONS = { overview: 'Overview', purchases: 'Purchases', exports: 'Exports', 'licence-keys': 'Licence keys', billing: 'Billing', settings: 'Settings' };
const pathOf = (id) => (id === 'overview' ? '/account' : `/account/${id}`);

// ── What the server said, kept a minute so moving between sections doesn't ask again. Emptied when the person changes. ──
const LOADERS = { account: getAccount, sale: plansOnSale };
const FRESH_MS = 60_000;
const cache = new Map();
let cacheFor = null;
const forget = (...parts) => (parts.length ? parts.forEach((p) => cache.delete(p)) : cache.clear());
const held = (part) => { const c = cache.get(part); return c && 'data' in c && Date.now() - c.at < FRESH_MS ? c.data : undefined; };
function need(part) {
  const ready = held(part);
  if (ready !== undefined) return Promise.resolve(ready);
  const waiting = cache.get(part);
  if (waiting && !('data' in waiting)) return waiting.promise;
  const entry = { at: Date.now() };
  entry.promise = (LOADERS[part] ?? (() => getAccountPart(part)))().then((data) => Object.assign(entry, { data, at: Date.now() }).data, (e) => { if (cache.get(part) === entry) cache.delete(part); throw e; });
  cache.set(part, entry);
  return entry.promise;
}

// ── Plans in words ──
/** { title, line, sub, button: { label, href } or { label, portal } } for the plan box. */
function planView(a, sale) {
  const p = a.plan;
  const unlocked = 'Every tool is unlocked, with unlimited exports.';
  if (p.id === 'pro') {
    const founder = p.term === 'founder';
    const title = founder ? 'Founder price' : p.term === 'year' ? 'Pro, yearly' : 'Pro, monthly';
    const price = p.pence ? pounds(p.pence) : founder ? SALE.founder : p.term === 'year' ? SALE.year : SALE.month;
    if (p.paymentProblem) return { title, bad: true, line: 'Your last payment didn’t go through.', sub: `Update your card by ${day(p.keepUntil ?? p.until)} to keep Pro.`, button: { label: 'Update card', portal: 'card' } };
    if (!p.renews) return { title, line: unlocked, sub: `Pro ends on ${day(p.until)}. You won’t be charged again.`, button: { label: 'Restart Pro', portal: '' } };
    return { title, line: unlocked, sub: founder ? `${price} a year. Renews ${day(p.until)}` : `Renews ${day(p.until)} for ${price}`, button: { label: 'Manage plan', href: '/account/billing' } };
  }
  if (p.id === 'pass') return { title: '7-day pass', line: unlocked, sub: `Ends ${dayTime(p.until)}. It doesn’t renew.`, button: sale.on ? { label: 'Add 7 days', href: '/account/billing#plans' } : { label: 'See your plan', href: '/account/billing' } };
  if (p.id === 'licence') return { title: p.name, line: unlocked, sub: 'Your licence unlocks every tool.', button: { label: 'See your keys', href: '/account/licence-keys' } };
  if (p.paymentProblem) return { title: 'Pro has stopped', bad: true, line: 'Your last payment didn’t go through, so Pro has stopped.', sub: sale.pro ? 'Update your card and pay the open invoice to start it again.' : 'The subscription is still open. Update your card or cancel it on Stripe’s billing page.', button: { label: 'Update card', portal: '' } };
  if (p.tools.length) return { title: 'Tool licence', line: `Unlimited exports from ${p.tools.map(toolName).join(', ')}.`, sub: sale.on ? `${a.exports.limit} exports a month across every other tool.` : 'Every other tool is free to try.', button: { label: 'See your keys', href: '/account/licence-keys' } };
  return { title: 'Free', line: `Every tool is open to you.${sale.on ? ' Upgrade when you need more exports.' : ''}`, sub: sale.on ? `${a.exports.limit} exports a month` : 'Free to try', button: { label: 'See plans', href: sale.on ? '/account/billing#plans' : '/pricing' } };
}
const planButton = ({ button: b }) => (!b ? '' : b.href ? `<a class="btn btn--primary" href="${b.href}">${b.label}</a>` : `<button type="button" class="btn btn--primary" data-billing="" data-to="${b.portal}">${b.label}</button>`);
const planBox = (v) => `<div class="acct-plan${v.bad ? ' is-bad' : ''}"><div class="acct-plan__text"><h2>${esc(v.title)}</h2><p>${esc(v.sub)}</p></div>${planButton(v)}</div>`;

// ── Pieces ──
const bar = (w, h = 14) => `<span class="acct-wait" style="width:${w};height:${h}px"></span>`;
const waitRows = (n) => `<div class="acct-rows" aria-hidden="true">${`<div class="acct-row">${bar('46%', 18)}${bar('90px', 18)}</div>`.repeat(n)}</div>`;
const waitPlan = `<div class="acct-plan" aria-hidden="true"><div class="acct-plan__text">${bar('150px', 22)}${bar('60%', 16)}</div>${bar('145px', 47)}</div>`;
const waitStat = `<div aria-hidden="true">${bar('60%', 16)}${bar('30%', 30)}${bar('50%', 16)}</div>`;

const BUTTON = { ready: 'Download', order: 'View order' };
function purchaseRow(p) {
  const facts = [p.pence === null ? '' : money(p.pence, p.currency), p.at ? `bought ${shortDay(p.at)}` : ''].filter(Boolean).join(', ');
  const status = p.state === 'refunded' ? 'Refunded' : p.state === 'order' && p.status ? STATUS[p.status] ?? 'Received' : '';
  const end = p.state === 'refunded' ? '<span class="acct-tag">Refunded</span>'
    : p.url ? `<a class="btn acct-outline" href="${esc(p.url)}" aria-label="${BUTTON[p.state]}: ${esc(p.name)}">${BUTTON[p.state]}</a>`
      : `<a class="acct-link" href="/contact" aria-label="Ask us for ${esc(p.name)}">Ask us for it</a>`;
  return `<li class="acct-row acct-row--buy"><div><strong>${esc(p.name)}</strong><span>${esc(facts)}${status && p.state !== 'refunded' ? `. ${esc(status)}` : ''}</span></div>${end}</li>`;
}
const purchaseList = (rows) => (rows.length ? `<ul class="acct-rows">${rows.map(purchaseRow).join('')}</ul>` : '<p class="acct-empty">Nothing bought yet. <a class="acct-link" href="/shop">Browse the shop</a>.</p>');
const exportList = (rows) => (rows.length ? `<ul class="acct-rows">${rows.map((e) => `<li class="acct-row"><span class="acct-row__name">${esc(toolName(e.tool))}</span><time datetime="${new Date(e.at).toISOString()}">${esc(when(e.at))}</time></li>`).join('')}</ul>` : '<p class="acct-empty">No exports yet. <a class="acct-link" href="/tools">Pick a tool</a> and save your first file.</p>');

function exportsStat({ plan, exports: e }, act, on) {
  if (on && !plan.unlimited) {
    return `<h2>Free exports left</h2><p class="acct-stat__n">${Number(e.left)} of ${Number(e.limit)}</p>
      <div class="acct-meter" role="progressbar" aria-label="Free exports left" aria-valuemin="0" aria-valuemax="${Number(e.limit)}" aria-valuenow="${Number(e.left)}"><span style="width:${Math.max(0, Math.min(100, (e.left / e.limit) * 100))}%"></span></div>
      <p>You get ${Number(e.limit)} again on ${esc(new Date(e.resets).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }))}</p>`;
  }
  const why = plan.unlimited ? `Unlimited with ${{ pro: 'Pro', pass: 'your pass' }[plan.id] ?? plan.name}` : 'Free to try';
  return `<h2>Exports this month</h2><p class="acct-stat__n">${Number(act.month)}</p><p>${esc(why)}</p>`;
}

const STARTERS = ['optimise-glb', 'reduce-polys', 'generate-lods'];
function yourTools(recent) {
  const ids = new Set([...recent, ...STARTERS, ...getOrderedTools().map((t) => t.id)]);
  return [...ids].map(getToolById).filter(isListed).slice(0, 8);
}

const firstNameOf = (name) => String(name ?? '').trim().split(/\s+/)[0];
let wasHere = false; // the last page was one of these too, so focus follows the move

export function render(container, { section = 'overview' } = {}) {
  let id = Object.hasOwn(SECTIONS, section) ? section : 'overview';
  if (id !== section) history.replaceState(history.state, '', '/account');
  const query = new URLSearchParams(location.search);
  if (query.get('plans')) { id = 'billing'; history.replaceState(history.state, '', '/account/billing#plans'); } // old checkout links end here
  document.title = `${id === 'overview' ? 'Your account' : SECTIONS[id]} | ${APP_NAME}`;

  const root = document.createElement('div');
  container.replaceChildren(root);
  const $ = (s) => root.querySelector(s);
  let alive = true;
  let deleted = false; // set while deleting, so the sign-out it causes says why
  let notice = '';
  let shownFor; // whose data is on the page

  const chrome = (on) => document.documentElement.classList.toggle('is-account', on);
  const signedOut = (note = '') => {
    chrome(false);
    forget();
    root.className = 'section container account';
    root.innerHTML = `<div class="tool-page__header"><div><h1 class="tool-page__title">Your account</h1></div></div><div class="panel info-page">${note ? `<p role="status">${esc(note)}</p>` : ''}<p>Sign in to see your plan, licence keys and orders.</p><p><button type="button" class="btn btn--primary" data-in>Sign in</button></p><p>Looking for a key you bought? <a href="/keys">Find your keys and orders</a>.</p></div>`;
    $('[data-in]').addEventListener('click', () => openSignIn({ reason: 'Use Google or a link sent to your email. No password needed.' }));
  };

  /** Fills one box from the parts it needs. Drawn at once when they're already here. */
  const fill = (selector, parts, draw) => {
    const el = $(selector);
    if (!el) return;
    const show = (data) => { el.removeAttribute('aria-busy'); el.classList.remove('is-waiting'); draw(el, ...data); };
    const ready = parts.map(held);
    if (ready.every((d) => d !== undefined)) { show(ready); return; }
    if (!el.dataset.wait) el.dataset.wait = el.innerHTML;
    el.classList.add('is-waiting');
    el.setAttribute('aria-busy', 'true');
    Promise.all(parts.map(need)).then((data) => { if (alive && el.isConnected) show(data); }, (e) => {
      if (!alive || !el.isConnected) return;
      if (e.status === 401) { signedOut(); return; }
      el.removeAttribute('aria-busy');
      el.classList.remove('is-waiting');
      el.innerHTML = '<div class="acct-failed" role="alert"><p>This part didn’t load.</p><button type="button" class="btn acct-outline">Try again</button></div>';
      el.querySelector('button').addEventListener('click', () => { el.innerHTML = el.dataset.wait; el.tabIndex = -1; el.focus({ preventScroll: true }); fill(selector, parts, draw); });
    });
  };
  const say = (text) => { const el = $('[data-say]'); if (el) el.textContent = text; };

  // ── The frame ──
  const shell = () => {
    chrome(true);
    const count = listedTools().length;
    root.className = 'acct';
    root.innerHTML = `
      <a class="acct-skip" href="#acct-main">Skip to content</a>
      <aside class="acct-side"><div class="acct-side__in">
        <a class="acct-brand" href="/"><img src="/branding/asset-bench-logo.png" alt="" width="34" height="34"><span>${APP_NAME}</span></a>
        <p class="acct-tag-line">Small tools. Bigger worlds.</p>
        <nav aria-label="Account"><ul>${Object.entries(SECTIONS).map(([k, label]) => `<li><a href="${pathOf(k)}"${k === id ? ' aria-current="page"' : ''}>${navIcon(k)}${label}</a></li>`).join('')}</ul>
        <button type="button" data-out>${navIcon('out')}Sign out</button></nav>
      </div></aside>
      <div class="acct-main" id="acct-main" tabindex="-1">
        <div class="acct-top"><button type="button" class="acct-search" data-search>${iconSvg('search')}<span>Search ${count} tools</span></button>
        <a class="acct-me" href="/account/settings" aria-label="Account settings"><b aria-hidden="true"></b><span>Account</span></a></div>
        <p class="acct-say" data-say role="status" aria-live="polite">${esc(notice)}</p>
        ${PAGES[id].html({ count })}
        <p class="acct-legal"><a href="/terms">Terms</a><a href="/refunds">Refunds</a><a href="/privacy">Privacy</a></p>
      </div>`;
    if (currentUser()) greet();
  };
  /** The name comes from Google; people who use an emailed link have none, so they see their address's first letter. */
  const greet = () => {
    const user = currentUser();
    const name = firstNameOf(user?.name);
    $('.acct-me').setAttribute('aria-label', name ? `${name}, account settings` : 'Account settings');
    $('.acct-me b').textContent = (name || user?.email || '').charAt(0).toUpperCase();
    $('.acct-me span').textContent = name || 'Account';
    if ($('#acct-h')) $('#acct-h').textContent = `Welcome back${name ? `, ${name}` : ''}`;
    if ($('[data-email]')) $('[data-email]').textContent = user?.email ?? '';
  };

  const drawKeys = (el, { licences: l }) => {
    el.innerHTML = l.length ? `<ul class="acct-rows">${l.map((k) => `<li class="acct-row acct-row--buy"><div><strong>${esc(licenceName(k))}</strong><span data-key>Key ending ${esc(k.last4)}${k.active ? '' : ' (not active)'}</span></div><button type="button" class="btn acct-outline" data-reveal="${esc(k.id)}" data-last4="${esc(k.last4)}" aria-label="Reveal key: ${esc(licenceName(k))}">Reveal</button></li>`).join('')}</ul>` : '<p class="acct-empty">No keys on this account. If you bought one before, add it below.</p>';
  };

  // ── Sections ──
  const PAGES = {
    overview: {
      html: ({ count }) => `
        <section class="acct-banner" aria-labelledby="acct-h">
          <div class="acct-banner__text"><h1 id="acct-h" tabindex="-1">Welcome back</h1><div data-plan><div class="acct-banner__line">${bar('80%', 18)}</div>${waitPlan}</div></div>
          <img src="/images/account-island.webp" width="982" height="979" alt="A small stone tower with glowing windows on a floating island of grass, trees and a wooden shelter" fetchpriority="high">
        </section>
        <div class="acct-stats"><section class="acct-card" data-stat="exports">${waitStat}</section><section class="acct-card" data-stat="shop">${waitStat}</section><section class="acct-card" data-stat="keys">${waitStat}</section></div>
        <section class="acct-tools" aria-labelledby="acct-t"><header><h2 id="acct-t">Your tools</h2><a class="acct-link" href="/tools">See all ${count}</a></header>
          <div data-tools><ul aria-hidden="true">${'<li><span class="acct-tool"></span></li>'.repeat(8)}</ul></div></section>
        <div class="acct-two"><section class="acct-card acct-panel"><h2>Your purchases</h2><div data-buys>${waitRows(3)}</div></section>
        <section class="acct-card acct-panel"><h2>Recent exports</h2><div data-recent>${waitRows(3)}</div><p class="acct-note">${FILES_LINE}</p></section></div>
        <section class="acct-card acct-help"><div><h2>Need a hand?</h2><p>Tell us what went wrong and which tool you were using.</p></div><a class="acct-link" href="/contact">Contact support</a></section>`,
      load: () => {
        fill('[data-plan]', ['account', 'sale'], (el, a, sale) => { const v = planView(a, sale); el.innerHTML = `<p class="acct-banner__line">${esc(v.line)}</p>${planBox(v)}`; });
        fill('[data-stat="exports"]', ['account', 'sale', 'activity'], (el, a, sale, act) => { el.innerHTML = exportsStat(a, act, sale.on); });
        fill('[data-stat="shop"]', ['purchases'], (el, { purchases: b }) => {
          el.innerHTML = `<h2>Shop purchases</h2><p class="acct-stat__n">${b.length || 'None'}</p><a class="acct-link" href="${b.length ? '/account/purchases' : '/shop'}">${!b.length ? 'Browse the shop' : b.some((x) => x.state === 'ready') ? 'Download them again' : 'See your orders'}</a>`;
        });
        fill('[data-stat="keys"]', ['licences'], (el, { licences: l }) => { el.innerHTML = `<h2>Licence keys</h2><p class="acct-stat__n">${l.length || 'None'}</p><a class="acct-link" href="/account/licence-keys">${l.length ? 'See your keys' : 'Add an older key'}</a>`; });
        fill('[data-tools]', ['activity'], (el, act) => { el.innerHTML = `<ul>${yourTools(act.tools).map((t) => `<li><a class="acct-tool" href="${t.route}">${toolIcon(t)}<span>${esc(t.name)}</span></a></li>`).join('')}</ul>`; });
        fill('[data-buys]', ['purchases'], (el, { purchases: b }) => { el.innerHTML = purchaseList(b.slice(0, 3)) + (b.length > 3 ? `<a class="acct-link" href="/account/purchases">See all ${b.length} purchases</a>` : ''); });
        fill('[data-recent]', ['activity'], (el, act) => { el.innerHTML = exportList(act.recent.slice(0, 3)); });
      },
    },
    purchases: {
      html: () => `<h1 tabindex="-1">Purchases</h1><section class="acct-card acct-panel"><div data-buys>${waitRows(4)}</div></section>
        <p class="acct-after">Bought with another email address? <a class="acct-link" href="/keys">Find your keys and orders</a></p>`,
      load: () => fill('[data-buys]', ['purchases'], (el, { purchases: b }) => { el.innerHTML = purchaseList(b); }),
    },
    exports: {
      html: () => `<h1 tabindex="-1">Exports</h1><div class="acct-stats acct-stats--one"><section class="acct-card" data-stat="exports">${waitStat}</section></div>
        <section class="acct-card acct-panel"><h2>Recent exports</h2><div data-recent>${waitRows(5)}</div><p class="acct-note">${FILES_LINE} We only record the tool and the time, for about three months.</p></section>`,
      load: () => {
        fill('[data-stat="exports"]', ['account', 'sale', 'activity'], (el, a, sale, act) => { el.innerHTML = exportsStat(a, act, sale.on); });
        fill('[data-recent]', ['activity'], (el, act) => { el.innerHTML = exportList(act.recent); });
      },
    },
    'licence-keys': {
      html: () => `<h1 tabindex="-1">Licence keys</h1><section class="acct-card acct-panel"><h2>Your keys</h2><div data-keys>${waitRows(2)}</div></section>
        <section class="acct-card acct-panel"><h2><label for="claim-key">Add a key you already have</label></h2>
        <form data-claim><input id="claim-key" name="key" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60" placeholder="Paste a licence key"><button type="submit" class="btn btn--primary">Add key</button></form>
        <p role="status" aria-live="polite" data-claim-msg></p><p class="acct-note">A key can belong to one account. It keeps working in the browsers that already use it.</p></section>
        <p class="acct-after">Lost a key? <a class="acct-link" href="/keys">Find your keys and orders</a></p>`,
      load: () => {
        fill('[data-keys]', ['licences'], drawKeys);
        $('[data-claim]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const msg = $('[data-claim-msg]');
          const go = e.target.querySelector('button');
          go.disabled = true;
          try {
            await claimKey(e.target.key.value);
            forget('licences', 'account');
            loadUser({ force: true }); // the tools it unlocks
            e.target.reset();
            msg.textContent = 'Key added to your account.';
            fill('[data-keys]', ['licences'], drawKeys);
          } catch (err) { msg.textContent = err.message; }
          go.disabled = false;
        });
      },
    },
    billing: {
      html: () => `<h1 tabindex="-1">Billing</h1><section class="acct-card acct-panel"><h2>Your plan</h2><div data-bill>${waitPlan}</div></section>
        <div data-older></div><div data-plans id="plans" tabindex="-1"></div>`,
      load: () => {
        fill('[data-bill]', ['account', 'sale'], (el, a, sale) => {
          const v = planView(a, sale);
          const p = a.plan;
          if (v.button.href === '/account/billing#plans') v.button = null; // they're just below
          else if (v.button.href === '/account/billing') v.button = { label: 'Manage billing', portal: '' };
          el.innerHTML = `<p class="acct-lead">${esc(v.line)}</p>
            ${planBox(v)}
            ${p.id === 'pro' && !p.renews ? '<p class="acct-note">Restart Pro opens Stripe’s billing page. Choose your plan there, then Reactivate plan.</p>' : ''}
            ${a.billing && v.button?.label !== 'Manage billing' ? '<p><button type="button" class="btn acct-outline" data-billing="">Manage billing</button></p><p class="acct-note">Invoices, card details and past plans.</p>' : ''}
            ${p.id === 'pro' && p.renews ? `<div class="acct-block"><h3>Cancel Pro</h3><p>Cancel any time, with no notice. ${p.paymentProblem ? 'You won’t be charged again.' : `Pro keeps working until ${day(p.until)} and you won’t be charged again.`}${p.term === 'founder' ? ' After that you can’t get the founder price back.' : ''}</p><button type="button" class="btn acct-outline" data-billing="" data-to="cancel">Cancel Pro</button></div>` : ''}
            ${a.refund ? `<div class="acct-block" data-refund><h3>Change your mind</h3><p>${a.refund.kind === 'first' ? `Changed your mind? Until ${esc(day(a.refund.until))} you can end Pro and have your first payment of ${pounds(a.refund.pence)} back in full.` : `Your year has just renewed. Until ${esc(day(a.refund.until))} you can end Pro and have ${pounds(a.refund.pence)} back: the renewal, less the days used.`}</p><button type="button" class="btn acct-outline" data-refund-ask>End Pro and get a refund</button></div>` : ''}`;
          const sell = sale.on && !p.paymentProblem && p.id !== 'pro' && p.id !== 'licence';
          $('[data-plans]').innerHTML = sell ? `<section class="acct-card acct-panel"><h2>${!sale.pro ? (p.id === 'pass' ? 'Add time' : 'Get more exports') : p.id === 'pass' ? 'Add time, or go Pro' : p.tools.length ? 'Other plans' : 'Plans'}</h2>${planChoicesHtml(sale, { hasPass: p.id === 'pass' })}</section>` : '';
          // Pro can be switched off on its own (sale.pro): then nothing here may mention it
          if (!sale.pro) $('[data-plans]').querySelectorAll('[data-buy^="pro-"]').forEach((b) => b.closest('.plan-choice').remove());
          if (sell && location.hash === '#plans') setTimeout(() => { if (alive) { $('[data-plans]')?.scrollIntoView(); $('[data-plans]')?.focus({ preventScroll: true }); } }, 60);
        });
        fill('[data-older]', ['licences'], (el, { licences }) => {
          const l = licences.filter((k) => k.billing);
          el.innerHTML = l.length ? `<section class="acct-card acct-panel"><h2>Older subscriptions</h2><ul class="acct-rows">${l.map((k) => `<li class="acct-row acct-row--buy"><div><strong>${esc(licenceName(k))}</strong><span>Key ending ${esc(k.last4)}${k.active ? '' : ' (not active)'}. Cancel it or change your card here.</span></div><button type="button" class="btn acct-outline" data-billing="${esc(k.id)}" aria-label="Manage billing: ${esc(licenceName(k))}">Manage billing</button></li>`).join('')}</ul></section>` : '';
        });
      },
    },
    settings: {
      html: () => `<h1 tabindex="-1">Settings</h1>
        <section class="acct-card acct-panel"><h2>Email</h2><p class="acct-lead" data-email></p><p class="acct-note">You sign in with this address. Receipts and order links go to the address you pay with.</p></section>
        <section class="acct-card acct-panel"><h2>News by email</h2><div data-news><span class="acct-check" aria-hidden="true">${bar('24px', 24)}${bar('60%', 18)}</span></div><p role="status" aria-live="polite" data-news-msg></p><p class="acct-note">Emails about your orders, plan and sign-in always come.</p></section>
        <section class="acct-card acct-panel"><h2>Sign out everywhere</h2><p>Signs you out on every phone and computer, including this one.</p><button type="button" class="btn acct-outline" data-everywhere>Sign out everywhere</button><p role="status" aria-live="polite" data-everywhere-msg></p></section>
        <section class="acct-card acct-panel"><h2>Download my data</h2><p>A file with everything we hold about your account: your details, plan, purchases and export history.</p><button type="button" class="btn acct-outline" data-mine>Download my data</button><p role="status" aria-live="polite" data-mine-msg></p></section>
        <section class="acct-card acct-panel"><h2>Delete account</h2><p>This removes your account, sign-ins and key links, and takes you off our email list. Your keys and shop orders stay valid. Time left on a pass is lost.<span data-has-pro></span> A subscription on a licence key carries on until you cancel it.</p>
        <form data-delete><label for="delete-word">Type DELETE to confirm</label><input id="delete-word" name="word" required autocomplete="off"><button type="submit" class="btn acct-outline">Delete account</button></form><p data-delete-msg role="status" aria-live="polite"></p></section>`,
      load: () => {
        need('account').then((a) => { const el = $('[data-has-pro]'); if (alive && el && a.plan.id === 'pro') el.textContent = ' You have Pro, so cancel it in Billing first.'; }, () => {});
        fill('[data-news]', ['marketing'], (el, { on }) => { el.innerHTML = `<label class="acct-check"><input type="checkbox" data-news-on${on ? ' checked' : ''}><span>Email me about new tools and offers</span></label>`; });
        $('[data-delete]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const out = $('[data-delete-msg]');
          if (e.target.word.value.trim() !== 'DELETE') { out.textContent = 'Type DELETE in capitals to confirm.'; return; }
          deleted = true;
          try { await deleteAccount(); } catch (err) { deleted = false; out.textContent = err.message; }
        });
      },
    },
  };

  // ── Buttons, wherever they are ──
  const buy = async (b) => {
    root.querySelectorAll('[data-buy]').forEach((x) => { x.disabled = true; });
    say('Opening the checkout…');
    try { location.href = (await buyPlan(b.dataset.buy, { expectFounder: 'founder' in b.dataset, consent: b.dataset.buy === 'pass' })).url; } catch (err) {
      if (err.founderGone) { forget('sale'); start(); say(err.message); return; }
      say(err.message);
      enablePlanButtons(root);
    }
  };
  const refund = async (b) => {
    const a = held('account') ?? await need('account');
    if (!b.dataset.sure) {
      b.dataset.sure = '1';
      b.textContent = `Yes, end Pro now and refund ${pounds(a.refund.pence)}`;
      b.insertAdjacentHTML('beforebegin', `<p role="status">Pro stops straight away.${a.plan.term === 'founder' ? ' You lose your founder place and can’t get it back.' : ''} The money goes back to the card you paid with.</p>`);
      return;
    }
    b.disabled = true;
    say('Refunding…');
    try {
      const r = await refundPro();
      forget();
      await loadUser({ force: true });
      notice = `Pro has ended and ${pounds(r.pence)} is on its way back to your card. It usually takes 5 to 10 days.`;
      start();
    } catch (err) { say(err.message); b.disabled = false; }
  };
  const reveal = async (b) => {
    const text = b.closest('li').querySelector('[data-key]');
    if (b.dataset.open) { delete b.dataset.open; text.textContent = `Key ending ${b.dataset.last4}`; b.textContent = 'Reveal'; b.setAttribute('aria-label', b.getAttribute('aria-label').replace('Hide', 'Reveal')); return; }
    b.disabled = true;
    try {
      const { key } = await revealKey(b.dataset.reveal);
      text.innerHTML = `<code>${esc(key)}</code>`;
      b.dataset.open = '1';
      b.textContent = 'Hide';
      b.setAttribute('aria-label', b.getAttribute('aria-label').replace('Reveal', 'Hide'));
      say('Key shown.');
    } catch (err) { text.textContent = err.message; }
    b.disabled = false;
  };
  const mine = async (b) => {
    const msg = $('[data-mine-msg]');
    b.disabled = true;
    msg.textContent = 'Getting your data…';
    try {
      const { data } = await getAccountPart('data');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'asset-bench-my-data.json', __abOwn: true }); // not a tool's export
      a.dispatchEvent(new MouseEvent('click', { cancelable: true }));
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      msg.textContent = 'Saved to your downloads.';
    } catch (err) { msg.textContent = err.message; }
    b.disabled = false;
  };
  const portal = async (b) => {
    b.disabled = true;
    say('Opening the billing page…');
    try { location.href = (await billingLink(b.dataset.billing, b.dataset.to)).url; } catch (err) { say(err.message); b.disabled = false; }
  };

  root.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (link) {
      if (link.classList.contains('acct-skip')) { e.preventDefault(); $('#acct-main').focus(); return; }
      const to = link.getAttribute('href');
      if (/^\/account(?:[/#]|$)/.test(to) && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button)) { e.preventDefault(); navigate(to); }
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if ('search' in d) { e.stopPropagation(); openCommandPalette(); }
    else if ('out' in d) signOut().catch((err) => say(err.message));
    else if ('everywhere' in d) { b.disabled = true; signOutEverywhere().catch((err) => { b.disabled = false; $('[data-everywhere-msg]').textContent = err.message; }); }
    else if ('buy' in d) buy(b);
    else if ('billing' in d) portal(b);
    else if ('refundAsk' in d) refund(b);
    else if ('reveal' in d) reveal(b);
    else if ('mine' in d) mine(b);
  });
  root.addEventListener('change', async (e) => {
    if (!('newsOn' in e.target.dataset)) return;
    const box = e.target;
    const msg = $('[data-news-msg]');
    box.disabled = true;
    try { await setMarketing(box.checked); forget('marketing'); msg.textContent = box.checked ? 'You’re on the list.' : 'You’re off the list.'; } catch (err) { box.checked = !box.checked; msg.textContent = err.message; }
    box.disabled = false;
    box.focus();
  });
  wirePlanChoices(root);

  const start = () => { shell(); PAGES[id].load(); };
  const signedInHint = () => /(?:^|; )ab_signed_in=1/.test(document.cookie);
  const begin = async () => {
    const back = query.get('checkout');
    const known = currentUser()?.email ?? null;
    if (known && !back) { // moving between sections
      shownFor = known;
      if (cacheFor !== known) { forget(); cacheFor = known; }
      start();
      return;
    }
    if (signedInHint()) shell(); // the frame at once; it's filled when we know who it is
    const user = await loadUser();
    if (!alive) return;
    shownFor = user?.email ?? null;
    if (!user && !signedInHint()) { signedOut(); return; }
    forget();
    cacheFor = shownFor;
    if (back) {
      history.replaceState(history.state, '', location.pathname);
      notice = (await confirmPlan(back).catch(() => ({}))).paid ? 'Thank you. Your plan is ready.' : 'We haven’t had the payment yet. If you’ve paid, refresh this page in a minute.';
      await loadUser({ force: true });
      if (!alive) return;
    }
    if (root.className !== 'acct') shell();
    greet();
    say(notice);
    PAGES[id].load();
  };
  const changed = () => {
    if (shownFor === undefined || (currentUser()?.email ?? null) === shownFor) return;
    shownFor = currentUser()?.email ?? null;
    cacheFor = shownFor;
    forget();
    if (shownFor) start();
    else { signedOut(deleted ? 'Your account has been deleted.' : ''); deleted = false; }
  };
  const stop = onAccountChange(changed);
  const focus = wasHere;
  wasHere = true;
  begin();
  if (focus && location.hash !== '#plans') setTimeout(() => $('h1')?.focus({ preventScroll: true }), 0);
  return () => {
    alive = false;
    stop();
    if (!/^\/account(?:\/|$)/.test(location.pathname)) { wasHere = false; chrome(false); }
  };
}
