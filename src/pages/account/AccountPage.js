import '../../shared/components/signIn.css';
import { APP_NAME } from '../../shared/config/app.js';
import { getToolById } from '../../shared/config/tools.js';
import { enablePlanButtons, planChoicesHtml, wirePlanChoices } from '../../shared/components/planChoices.js';
import { openSignIn } from '../../shared/components/SignInModal.js';
import { billingLink, buyPlan, claimKey, confirmPlan, deleteAccount, getAccount, loadUser, onAccountChange, plansOnSale, refundPro, signOut } from '../../services/AccountService.js';

/** /account: plan, licence keys, billing, shop orders, delete (25 Dec 2026; server: worker/account.js). */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pounds = (pence) => `£${(pence / 100).toFixed(pence % 100 ? 2 : 0)}`;
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const licenceName = (l) => (l.tool ? `${l.name}: ${getToolById(l.tool)?.name ?? l.tool}` : l.name);
const STATUS = { queued_for_habitat: 'Queued', in_production: 'Being made', quality_check: 'Being checked', delivered: 'Ready to download', failed: 'Delayed' };

function planText(p) {
  if (p.id === 'free') return p.tools.length ? `Free, plus unlimited exports from ${p.tools.map((t) => getToolById(t)?.name ?? t).join(', ')}.` : 'Free.';
  if (p.id === 'pass') return `7-day pass: unlimited exports until ${new Date(p.until).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. It won’t renew.`;
  if (p.id === 'pro') return `${p.name}: unlimited exports. ${p.renews ? `Renews on ${day(p.until)}` : `Cancelled, and works until ${day(p.until)}`}.`;
  return `${p.name}: unlimited exports.`;
}
/** What this account can buy now. Pro members change their plan in Stripe's billing page instead. */
function planButtons(p, sale) {
  if (!sale.on || p.id === 'pro' || p.id === 'licence') return '';
  return planChoicesHtml(sale, { hasPass: p.id === 'pass' });
}

export function render(container) {
  container.innerHTML = '';
  document.title = `Your account | ${APP_NAME}`;
  const section = document.createElement('section');
  section.className = 'section container account';
  container.appendChild(section);
  wirePlanChoices(section);
  const head = '<div class="tool-page__header"><div><h1 class="tool-page__title">Your account</h1></div></div>';

  let deleted = false; // set while deleting, so the sign-out it causes says why
  const signedOut = (note = '') => {
    section.innerHTML = `${head}<div class="panel info-page">${note ? `<p role="status">${esc(note)}</p>` : ''}<p>Sign in to see your plan, licence keys and orders.</p><p><button type="button" class="btn btn--primary" data-in>Sign in</button></p><p>Looking for a key you bought? <a href="/keys">Find your keys and orders</a>.</p></div>`;
    section.querySelector('[data-in]').addEventListener('click', () => openSignIn({ reason: 'Use Google or a link sent to your email. No password needed.' }));
  };

  let sale = { on: false };
  let notice = '';
  const show = (a) => {
    section.innerHTML = `${head}<div class="panel info-page">
      <p>Signed in as <strong>${esc(a.email)}</strong></p>
      <p><button type="button" class="btn btn--secondary" data-out>Sign out</button></p>
      <h2>Plan</h2>
      <p data-plan-msg role="status" aria-live="polite">${esc(notice)}</p>
      <p>${esc(planText(a.plan))}</p>
      ${sale.on && !a.plan.unlimited ? `<p><strong>${Number(a.exports.left)} of ${Number(a.exports.limit)}</strong> free exports left this month. They start again on ${esc(new Date(a.exports.resets).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }))}.</p>` : ''}
      ${a.plan.paymentProblem ? '<p><strong>Your last Pro payment didn’t go through.</strong> Update your card in Manage billing to keep Pro.</p>' : ''}
      ${planButtons(a.plan, sale)}
      ${a.billing ? '<p><button type="button" class="btn btn--secondary" data-billing="">Manage billing</button></p>' : ''}
      ${a.refund ? `<div data-refund><p>${a.refund.kind === 'first' ? `Changed your mind? Until ${esc(day(a.refund.until))} you can end Pro and have your first payment of ${pounds(a.refund.pence)} back in full.` : `Your year has just renewed. Until ${esc(day(a.refund.until))} you can end Pro and have ${pounds(a.refund.pence)} back: the renewal, less the days used.`}</p><p><button type="button" class="btn btn--secondary" data-refund-ask>End Pro and get a refund</button></p></div>` : ''}
      <h2>Licence keys</h2>
      ${a.licences.length ? `<ul class="account__list">${a.licences.map((l) => `<li><span><strong>${esc(licenceName(l))}</strong><br>Key ending ${esc(l.last4)}${l.active ? '' : ' (not active)'}</span>${l.billing ? `<button type="button" class="btn btn--secondary" data-billing="${esc(l.id)}">Manage billing</button>` : ''}</li>`).join('')}</ul>` : '<p>No keys on this account yet.</p>'}
      <form data-claim><label class="visually-hidden" for="claim-key">Licence key</label><input id="claim-key" name="key" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60" placeholder="Paste a licence key"><button type="submit" class="btn btn--primary">Add key</button></form>
      <p class="text-secondary">A key can belong to one account. It keeps working in the browsers that already use it.</p>
      <p data-msg role="status" aria-live="polite"></p>
      <h2>Orders</h2>
      ${a.orders.length ? `<ul class="account__list">${a.orders.map((o) => `<li><span><strong>${esc(o.productName)}</strong><br>${esc(new Date(o.createdAt).toLocaleDateString('en-GB'))} · ${esc(STATUS[o.status] || 'Received')}</span><a class="btn btn--secondary" href="${esc(o.viewUrl)}">View order</a></li>`).join('')}</ul>` : `<p>No shop orders for this email. Bought with another address? <a href="/keys">Find your keys and orders</a>.</p>`}
      <h2>Delete account</h2>
      <p>This removes your account, sign-ins and key links. Your keys and shop orders stay valid. Time left on a pass is lost, and Pro must be cancelled first. A subscription on a licence key carries on until you cancel it.</p>
      <form data-delete><label class="visually-hidden" for="delete-word">Type DELETE to confirm</label><input id="delete-word" name="word" required autocomplete="off" placeholder="Type DELETE to confirm"><button type="submit" class="btn btn--secondary">Delete account</button></form>
      <p data-delete-msg role="status" aria-live="polite"></p>
    </div>`;
    const msg = section.querySelector('[data-msg]');
    const planMsg = section.querySelector('[data-plan-msg]');
    section.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', async () => {
      const all = section.querySelectorAll('[data-buy]');
      all.forEach((x) => { x.disabled = true; });
      planMsg.textContent = 'Opening the checkout…';
      try { location.href = (await buyPlan(b.dataset.buy, { expectFounder: 'founder' in b.dataset, consent: b.dataset.buy === 'pass' })).url; } catch (err) { if (err.founderGone) { notice = err.message; load(); return; } planMsg.textContent = err.message; enablePlanButtons(section); }
    }));
    const ask = section.querySelector('[data-refund-ask]');
    ask?.addEventListener('click', async () => {
      if (!ask.dataset.sure) {
        ask.dataset.sure = '1';
        ask.textContent = `Yes, end Pro now and refund ${pounds(a.refund.pence)}`;
        ask.closest('div').insertAdjacentHTML('beforeend', `<p>Pro stops straight away.${a.plan.term === 'founder' ? ' You lose your founder place and can’t get it back.' : ''} The money goes back to the card you paid with.</p>`);
        return;
      }
      ask.disabled = true;
      planMsg.textContent = 'Refunding…';
      try {
        const r = await refundPro();
        notice = `Pro has ended and ${pounds(r.pence)} is on its way back to your card. It usually takes 5 to 10 days.`;
        await loadUser({ force: true });
        load();
      } catch (err) { planMsg.textContent = err.message; ask.disabled = false; }
    });
    section.querySelector('[data-out]').addEventListener('click', () => signOut().catch((e) => { msg.textContent = e.message; }));
    section.querySelector('[data-claim]').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const { licences } = await claimKey(e.target.key.value);
        show({ ...a, licences });
        section.querySelector('[data-msg]').textContent = 'Key added to your account.';
      } catch (err) { msg.textContent = err.message; }
    });
    section.querySelectorAll('[data-billing]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { location.href = (await billingLink(b.dataset.billing)).url; } catch (err) { (b.dataset.billing ? msg : planMsg).textContent = err.message; b.disabled = false; }
    }));
    section.querySelector('[data-delete]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = section.querySelector('[data-delete-msg]');
      if (e.target.word.value.trim() !== 'DELETE') { out.textContent = 'Type DELETE in capitals to confirm.'; return; }
      deleted = true;
      try { await deleteAccount(); } catch (err) { deleted = false; out.textContent = err.message; }
    });
  };

  const load = async () => {
    if (deleted) { deleted = false; signedOut('Your account has been deleted.'); return; }
    try {
      const back = new URLSearchParams(location.search).get('checkout');
      if (back) {
        history.replaceState(history.state, '', location.pathname);
        notice = (await confirmPlan(back).catch(() => ({}))).paid ? 'Thank you. Your plan is ready.' : 'We haven’t had the payment yet. If you’ve paid, refresh this page in a minute.';
        loadUser({ force: true });
      }
      const [account, onSale] = await Promise.all([getAccount(), plansOnSale().catch(() => ({ on: false }))]);
      sale = onSale;
      show(account);
    } catch (e) {
      if (e.status === 401) signedOut(); else section.innerHTML = `${head}<div class="panel info-page"><p>Your account can’t be loaded right now. Please try again later.</p></div>`;
    }
  };
  const stop = onAccountChange(load);
  load();
  return stop;
}
