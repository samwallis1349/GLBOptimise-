import './exportPrompt.css';
import { openModal } from './Modal.js';
import { enablePlanButtons, planChoicesHtml, wirePlanChoices } from './planChoices.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { openSignIn } from './SignInModal.js';
import { isUnlocked } from '../config/billing.js';
import { FREE_ALLOWANCES, PRO_ON_SALE } from '../config/pricing.js';
import { buyPlan, currentUser, loadUser, plansOnSale } from '../../services/AccountService.js';
import { exportAllowance } from '../../services/ExportService.js';

/**
 * Shown over the tool when the free exports are used up, or several files are saved at once. The tool stays as it is
 * underneath: Stripe opens in its own tab, and this closes itself once the plan or key is on.
 * Resolves true when this tool is now unlimited, false when it's closed.
 */
let open = null;
export function askForPlan({ tool, files = 0 }) {
  open ??= new Promise((resolve) => {
    const a = exportAllowance();
    const el = document.createElement('div');
    el.className = 'export-ask';
    el.innerHTML = `
      <p data-el="why"></p>
      <div data-el="plans">${planChoicesHtml(null)}</div>
      <p data-el="msg" role="status" aria-live="polite"></p>
      <details><summary>I have a licence key</summary></details>`;
    const $ = (n) => el.querySelector(`[data-el="${n}"]`);
    const none = a?.signedIn && a.left === 0;
    $('why').textContent = files
      ? `Saving ${files} files together needs the 7-day pass${PRO_ON_SALE ? ' or Pro' : ''}. You can still save them one at a time. Your work stays open.`
      : !none ? 'The 7-day pass gives you unlimited exports and batch from every tool. Your work stays open.'
      : `They start again on ${new Date(a?.resets ?? Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}. Your work stays open, and this file saves as soon as you have ${PRO_ON_SALE ? 'a plan' : 'the pass'}.`;
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'btn btn--secondary';
    shut.textContent = 'Not now';
    const close = openModal({ title: files ? 'Save them all at once' : !none ? 'Get unlimited exports' : `You’ve used your ${a?.limit ?? FREE_ALLOWANCES.exportsPerMonth} free exports this month`, content: el, actions: [shut], className: 'modal--export' });
    shut.addEventListener('click', () => close());

    const done = (ok) => {
      window.removeEventListener('assetbench:uses', check);
      document.removeEventListener('visibilitychange', look);
      gone.disconnect();
      open = null;
      if (el.isConnected) close();
      resolve(ok);
    };
    const check = () => { if (isUnlocked(tool.id)) done(true); };
    const look = () => { if (!document.hidden && currentUser()) loadUser({ force: true }); }; // back from Stripe's tab
    const gone = new MutationObserver(() => { if (!el.isConnected) done(false); });
    gone.observe(document.body, { childList: true });
    window.addEventListener('assetbench:uses', check);
    document.addEventListener('visibilitychange', look);

    wirePlanChoices(el);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-buy]');
      if (!b) return;
      const all = el.querySelectorAll('[data-buy]');
      const tab = currentUser() ? window.open('about:blank', '_blank') : null; // opened now, or the browser blocks it
      all.forEach((x) => { x.disabled = true; });
      $('msg').textContent = 'Opening the checkout…';
      try {
        if (!currentUser() && !await openSignIn({ reason: 'Sign in first, so the plan is added to your account.' })) { $('msg').textContent = ''; return; }
        if (!el.isConnected) return; // signing in was enough
        const { url } = await buyPlan(b.dataset.buy, { expectFounder: 'founder' in b.dataset, consent: b.dataset.buy === 'pass' });
        if (tab) { tab.opener = null; tab.location.replace(url); $('msg').textContent = 'Finish paying in the other tab, then come back here.'; } else {
          const link = document.createElement('a');
          Object.assign(link, { href: url, target: '_blank', rel: 'noopener', textContent: 'Open the checkout', className: 'btn btn--primary' });
          $('msg').replaceChildren(link);
        }
      } catch (err) {
        tab?.close();
        if (err.founderGone) showPlans();
        $('msg').textContent = err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : err.message;
      } finally { enablePlanButtons(el); }
    });
    el.querySelector('details').append(LicenseActivationForm({ toolId: tool.id, onActivated: () => { if (isUnlocked(tool.id)) { done(true); return null; } return 'That key is for a different tool.'; } }));
    const showPlans = () => plansOnSale().then((sale) => { $('plans').innerHTML = planChoicesHtml(sale); }).catch(() => {});
    showPlans().then(() => { if (!el.contains(document.activeElement)) (el.querySelector('[data-buy="pro-month"]') ?? el.querySelector('[data-consent]'))?.focus(); });
  });
  return open;
}
