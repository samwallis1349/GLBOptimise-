import '../../shared/components/signIn.css';
import { APP_NAME } from '../../shared/config/app.js';
import { getToolById } from '../../shared/config/tools.js';
import { openSignIn } from '../../shared/components/SignInModal.js';
import { billingLink, claimKey, deleteAccount, getAccount, onAccountChange, signOut } from '../../services/AccountService.js';

/** /account: plan, licence keys, billing, shop orders, delete (25 Dec 2026; server: worker/account.js). */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const licenceName = (l) => (l.tool ? `${l.name}: ${getToolById(l.tool)?.name ?? l.tool}` : l.name);
const STATUS = { queued_for_habitat: 'Queued', in_production: 'Being made', quality_check: 'Being checked', delivered: 'Ready to download', failed: 'Delayed' };

export function render(container) {
  container.innerHTML = '';
  document.title = `Your account | ${APP_NAME}`;
  const section = document.createElement('section');
  section.className = 'section container account';
  container.appendChild(section);
  const head = '<div class="tool-page__header"><div><h1 class="tool-page__title">Your account</h1></div></div>';

  let deleted = false; // set while deleting, so the sign-out it causes says why
  const signedOut = (note = '') => {
    section.innerHTML = `${head}<div class="panel info-page">${note ? `<p role="status">${esc(note)}</p>` : ''}<p>Sign in to see your plan, licence keys and orders.</p><p><button type="button" class="btn btn--primary" data-in>Sign in</button></p><p>Looking for a key you bought? <a href="/keys">Find your keys and orders</a>.</p></div>`;
    section.querySelector('[data-in]').addEventListener('click', () => openSignIn({ reason: 'Use Google or a link sent to your email. No password needed.' }));
  };

  const show = (a) => {
    const active = a.licences.filter((l) => l.active);
    section.innerHTML = `${head}<div class="panel info-page">
      <p>Signed in as <strong>${esc(a.email)}</strong></p>
      <p><button type="button" class="btn btn--secondary" data-out>Sign out</button></p>
      <h2>Plan</h2>
      <p>${active.length ? esc([...new Set(active.map(licenceName))].join(', ')) : 'Free'}</p>
      <h2>Licence keys</h2>
      ${a.licences.length ? `<ul class="account__list">${a.licences.map((l) => `<li><span><strong>${esc(licenceName(l))}</strong><br>Key ending ${esc(l.last4)}${l.active ? '' : ' (not active)'}</span>${l.billing ? `<button type="button" class="btn btn--secondary" data-billing="${esc(l.id)}">Manage billing</button>` : ''}</li>`).join('')}</ul>` : '<p>No keys on this account yet.</p>'}
      <form data-claim><label class="visually-hidden" for="claim-key">Licence key</label><input id="claim-key" name="key" required autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="60" placeholder="Paste a licence key"><button type="submit" class="btn btn--primary">Add key</button></form>
      <p class="text-secondary">A key can belong to one account. It keeps working in the browsers that already use it.</p>
      <p data-msg role="status" aria-live="polite"></p>
      <h2>Orders</h2>
      ${a.orders.length ? `<ul class="account__list">${a.orders.map((o) => `<li><span><strong>${esc(o.productName)}</strong><br>${esc(new Date(o.createdAt).toLocaleDateString('en-GB'))} · ${esc(STATUS[o.status] || 'Received')}</span><a class="btn btn--secondary" href="${esc(o.viewUrl)}">View order</a></li>`).join('')}</ul>` : `<p>No shop orders for this email. Bought with another address? <a href="/keys">Find your keys and orders</a>.</p>`}
      <h2>Delete account</h2>
      <p>This removes your account, sign-ins and key links. Your keys and purchases stay valid, and any subscription carries on until you cancel it.</p>
      <form data-delete><label class="visually-hidden" for="delete-word">Type DELETE to confirm</label><input id="delete-word" name="word" required autocomplete="off" placeholder="Type DELETE to confirm"><button type="submit" class="btn btn--secondary">Delete account</button></form>
      <p data-delete-msg role="status" aria-live="polite"></p>
    </div>`;
    const msg = section.querySelector('[data-msg]');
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
      try { location.href = (await billingLink(b.dataset.billing)).url; } catch (err) { msg.textContent = err.message; b.disabled = false; }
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
    try { show(await getAccount()); } catch (e) {
      if (e.status === 401) signedOut(); else section.innerHTML = `${head}<div class="panel info-page"><p>Your account can’t be loaded right now. Please try again later.</p></div>`;
    }
  };
  const stop = onAccountChange(load);
  load();
  return stop;
}
