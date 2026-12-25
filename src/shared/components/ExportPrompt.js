import './exportPrompt.css';
import { openModal } from './Modal.js';
import { LicenseActivationForm } from './LicenseActivationForm.js';
import { openSignIn } from './SignInModal.js';
import { isUnlocked } from '../config/billing.js';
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
      <div class="export-ask__plans">
        <div><button type="button" class="btn btn--secondary" data-buy="pass">Get 7 days</button><p><b>£4.99 once.</b> Unlimited exports and batch for 7 days. It doesn’t renew.</p></div>
        <div><button type="button" class="btn btn--primary" data-buy="pro-month">Go Pro monthly</button><p><b>£9 a month.</b> Unlimited exports and batch. Renews every month until you cancel.</p></div>
        <div><button type="button" class="btn btn--secondary" data-buy="pro-year">Go Pro yearly</button><p data-el="year"><b>£79 a year.</b> Unlimited exports and batch. Renews every year until you cancel.</p></div>
      </div>
      <p data-el="msg" role="status" aria-live="polite"></p>
      <details><summary>I have a licence key</summary></details>`;
    const $ = (n) => el.querySelector(`[data-el="${n}"]`);
    $('why').textContent = files
      ? `Saving ${files} files together needs the 7-day pass or Pro. You can still save them one at a time. Your work stays open.`
      : `They start again on ${new Date(a?.resets ?? Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}. Your work stays open, and this file saves as soon as you have a plan.`;
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'btn btn--secondary';
    shut.textContent = 'Not now';
    const close = openModal({ title: files ? 'Save them all at once' : `You’ve used your ${a?.limit ?? 10} free exports this month`, content: el, actions: [shut], className: 'modal--export' });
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

    el.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', async () => {
      const all = el.querySelectorAll('[data-buy]');
      const tab = currentUser() ? window.open('about:blank', '_blank') : null; // opened now, or the browser blocks it
      all.forEach((x) => { x.disabled = true; });
      $('msg').textContent = 'Opening the checkout…';
      try {
        if (!currentUser() && !await openSignIn({ reason: 'Sign in first, so the plan is added to your account.' })) { $('msg').textContent = ''; return; }
        if (!el.isConnected) return; // signing in was enough
        const { url } = await buyPlan(b.dataset.buy);
        if (tab) { tab.opener = null; tab.location.replace(url); $('msg').textContent = 'Finish paying in the other tab, then come back here.'; } else {
          const link = document.createElement('a');
          Object.assign(link, { href: url, target: '_blank', rel: 'noopener', textContent: 'Open the checkout', className: 'btn btn--primary' });
          $('msg').replaceChildren(link);
        }
      } catch (err) {
        tab?.close();
        $('msg').textContent = err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : err.message;
      } finally { all.forEach((x) => { x.disabled = false; }); }
    }));
    el.querySelector('details').append(LicenseActivationForm({ toolId: tool.id, onActivated: () => { if (isUnlocked(tool.id)) { done(true); return null; } return 'That key is for a different tool.'; } }));
    plansOnSale().then((s) => {
      const n = Number(s.founderLeft) || 0;
      if (n > 0) $('year').innerHTML = `<b>£59 a year, founder price.</b> ${n} of 50 places left. Unlimited exports and batch. Renews every year at £59 until you cancel.`;
    }).catch(() => {});
    el.querySelector('[data-buy="pro-month"]').focus();
  });
  return open;
}
