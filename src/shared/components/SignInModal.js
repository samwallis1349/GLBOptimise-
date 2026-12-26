import { openModal } from './Modal.js';
import { currentUser, emailLink, expectSignIn, googleUrl, onAccountChange, onSignInOutcome, signInOptions } from '../../services/AccountService.js';
import { recordStep } from '../../services/UsageService.js';

const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let turnstileReady = null;
function loadTurnstile() {
  turnstileReady ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TURNSTILE;
    s.onload = () => resolve(window.turnstile); // not turnstile.ready(): it throws for a script added this way
    s.onerror = () => { turnstileReady = null; s.remove(); reject(new Error('blocked')); };
    document.head.appendChild(s);
  });
  return turnstileReady;
}

const MESSAGES = {
  cancelled: 'Sign-in was cancelled. Try again whenever you like.',
  unverified: 'Google hasn’t verified that account’s email. Use an emailed link instead.',
  disposable: 'Temporary email addresses can’t be used for an account.',
  busy: 'Too many tries. Please wait a while and try again.',
  failed: 'We couldn’t sign you in. Please try again.',
};

let open = null;
/** Opens the sign-in box over the page. Resolves true once signed in, false if it's closed first. */
export function openSignIn({ reason = 'Your tool stays open while you sign in.' } = {}) {
  if (open) return open;
  open = new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'signin';
    el.innerHTML = `
      <p data-el="reason"></p>
      <a class="btn btn--primary" data-el="google" target="_blank" rel="opener" hidden>Continue with Google</a>
      <p data-el="google-off" hidden>Google sign-in isn’t available right now.</p>
      <div class="signin__or text-secondary" data-el="or" hidden>or</div>
      <form data-el="form" hidden>
        <label for="signin-email">Email address</label>
        <input id="signin-email" type="email" name="email" autocomplete="email" required maxlength="254" placeholder="you@example.com">
        <div class="signin__check" data-el="check"></div>
        <button type="submit" class="btn btn--secondary">Email me a sign-in link</button>
      </form>
      <p data-el="email-off" hidden>Email sign-in isn’t available right now.</p>
      <p data-el="msg" role="status" aria-live="polite">Loading…</p>`;
    const $ = (name) => el.querySelector(`[data-el="${name}"]`);
    $('reason').textContent = reason;
    const before = document.activeElement;
    const shut = document.createElement('button');
    shut.type = 'button';
    shut.className = 'btn btn--secondary';
    shut.textContent = 'Close';
    const close = openModal({ title: 'Sign in', content: el, actions: [shut] });
    shut.addEventListener('click', () => close());

    let widget = null;
    let token = '';
    recordStep('signin_shown');
    const done = (ok) => {
      stop();
      stopLate();
      if (!ok) recordStep('signin_closed');
      gone.disconnect();
      if (widget !== null) try { window.turnstile.remove(widget); } catch { /* already gone */ }
      open = null;
      if (el.isConnected) close();
      if (before?.isConnected) before.focus();
      resolve(ok);
    };
    const stop = onSignInOutcome((outcome) => { if (outcome === 'ok') done(true); else $('msg').textContent = MESSAGES[outcome] || MESSAGES.failed; });
    // a phone can miss that message while this tab sleeps; the account is noticed when the visitor comes back to it
    const stopLate = onAccountChange(() => { if (currentUser()) done(true); });
    const gone = new MutationObserver(() => { if (!el.isConnected) done(false); }); // closed with Escape or a click outside
    gone.observe(document.body, { childList: true });

    $('google').addEventListener('click', (e) => {
      expectSignIn();
      const w = Math.min(500, screen.availWidth);
      const h = Math.min(680, screen.availHeight);
      // a small window on a computer; if it's blocked, or on a phone, the link opens its own tab instead
      if (matchMedia('(pointer: fine)').matches && window.open($('google').href, 'ab-signin', `popup,width=${w},height=${h},left=${Math.round(screenX + (outerWidth - w) / 2)},top=${Math.round(screenY + (outerHeight - h) / 2)}`)) e.preventDefault();
      $('msg').textContent = 'Finish signing in with Google in the other window.';
    });

    const form = $('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!token) { $('msg').textContent = 'Please wait for the security check to finish.'; return; }
      const btn = form.querySelector('button');
      btn.disabled = true;
      $('msg').textContent = 'Sending…';
      try {
        const r = await emailLink(form.email.value, token);
        $('msg').textContent = r.message;
        if (r.note) { // only the local test site sends one (worker/dev.js)
          const a = Object.assign(document.createElement('a'), { href: r.note.href, textContent: r.note.text, target: '_blank', rel: 'opener' });
          $('msg').append(document.createElement('br'), a);
        }
      } catch (err) {
        $('msg').textContent = err instanceof TypeError ? 'Could not reach the site. Check your connection and try again.' : err.message;
      }
      token = ''; // each check can be used once
      try { window.turnstile.reset(widget); } catch { /* not loaded */ }
      btn.disabled = false;
    });

    signInOptions().then(async (o) => {
      if (!el.isConnected) return;
      $('google').href = googleUrl();
      $('google').hidden = !o.google;
      $('google-off').hidden = o.google;
      form.hidden = !o.email;
      $('email-off').hidden = o.email;
      $('or').hidden = !(o.google && o.email);
      $('msg').textContent = '';
      (o.google ? $('google') : o.email ? form.email : shut).focus();
      if (!o.email) return;
      try {
        const t = await loadTurnstile();
        if (el.isConnected) widget = t.render($('check'), { sitekey: o.turnstileSiteKey, theme: 'auto', size: 'flexible', callback: (v) => { token = v; }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; $('msg').textContent = 'The security check couldn’t load. Refresh or try another browser.'; return true; } });
      } catch { $('msg').textContent = 'The security check couldn’t load. An ad blocker may be stopping it.'; }
    }, () => { if (el.isConnected) $('msg').textContent = 'Sign-in isn’t available right now. Please try again later.'; });
  });
  return open;
}
