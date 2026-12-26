/**
 * LOCAL ONLY: the site's Worker with stand-ins for Google, Resend and Turnstile (wrangler.local.jsonc runs it).
 * wrangler.jsonc, which production is deployed from, points at worker/index.js, and nothing there imports this file,
 * so the stand-ins aren't in the production Worker at all. As a second lock it refuses to answer for a public address.
 *
 * Real keys put in .dev.vars are used instead of the matching stand-in.
 *   /dev/google  a pretend Google: pick any email. It signs real ID tokens with its own key, so sign-in runs the same
 *                checks as with Google.
 *   /dev/mail    the emails that would have been sent: sign-in links, orders and plans. Kept over a restart.
 */
import worker from './index.js';
import { useStandIns } from './auth.js';

export * from './index.js';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)$/;
const b64url = (v) => btoa(typeof v === 'string' ? unescape(encodeURIComponent(v)) : String.fromCharCode(...new Uint8Array(v))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (title, body) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>body{font:16px/1.5 system-ui;max-width:640px;margin:30px auto;padding:0 18px}input,button{font:inherit;padding:10px;margin:4px 0;width:100%;box-sizing:border-box}label{display:block;margin:10px 0}label input[type=checkbox]{width:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#eee;padding:14px}</style><p><b>Local stand-in. Not a real service.</b></p>${body}`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

const MAILS = 'dev:mails';
const readMails = async (env) => (await env.TRIALS.get(MAILS, 'json')) ?? [];
async function keepMail(env, mail) {
  await env.TRIALS.put(MAILS, JSON.stringify([{ ...mail, at: new Date().toLocaleString('en-GB') }, ...await readMails(env)].slice(0, 20)));
  console.log(`[local mail] ${mail.subject}: open /dev/mail`);
}
/** Order and plan emails go to /dev/mail too, unless a real Resend key is in .dev.vars. */
const withMailbox = (env) => (env.AUTH_RESEND_API_KEY || env.RESEND_API_KEY ? env : {
  ...env,
  AUTH_RESEND_API_KEY: 'local', // no AUTH_MAIL_FROM, so sign-in still uses the stand-in below
  fetch: async (to, init) => {
    if (!String(to).startsWith('https://api.resend.com/')) return fetch(to, init);
    await keepMail(env, JSON.parse(init.body));
    return Response.json({ id: 'local' });
  },
});
const codes = new Map();
let keys = null;
const signingKeys = async () => (keys ??= await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']));

async function pretendGoogle(path, request) {
  if (path === '/certs') return Response.json({ keys: [{ ...await crypto.subtle.exportKey('jwk', (await signingKeys()).publicKey), kid: 'local' }] });
  if (path === '/token') {
    const form = new URLSearchParams(await request.text());
    const code = codes.get(form.get('code'));
    codes.delete(form.get('code'));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(form.get('code_verifier') || '')));
    if (!code || code.redirect !== form.get('redirect_uri') || code.challenge !== challenge) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', kid: 'local', typ: 'JWT' }));
    const claims = b64url(JSON.stringify({ iss: code.issuer, aud: 'local-google', sub: `local-${code.email}`, email: code.email, email_verified: code.verified, name: code.name, nonce: code.nonce, iat: now, exp: now + 3600 }));
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', (await signingKeys()).privateKey, new TextEncoder().encode(`${head}.${claims}`));
    return Response.json({ id_token: `${head}.${claims}.${b64url(sig)}`, token_type: 'Bearer', expires_in: 3600 });
  }
  const q = new URL(request.url).searchParams;
  if (request.method === 'POST') {
    const f = new URLSearchParams(await request.text());
    const back = new URL(q.get('redirect_uri'));
    back.searchParams.set('state', q.get('state'));
    if (f.get('do') === 'cancel') back.searchParams.set('error', 'access_denied');
    else {
      const code = crypto.randomUUID();
      codes.set(code, { email: f.get('email'), name: f.get('name'), verified: f.get('verified') === 'on', nonce: q.get('nonce'), challenge: q.get('code_challenge'), redirect: q.get('redirect_uri'), issuer: `${new URL(request.url).origin}/dev/google` });
      back.searchParams.set('code', code);
    }
    return Response.redirect(back.href, 303);
  }
  return html('Pretend Google', `<h1>Pretend Google</h1><form method="post"><label>Email <input name="email" type="email" value="sample.person@gmail.com"></label><label>Name <input name="name" value="Sample Person"></label><label><input type="checkbox" name="verified" checked> Email is verified</label><button name="do" value="go">Continue</button><button name="do" value="cancel" formnovalidate>Cancel</button></form>`);
}

export default {
  ...worker,
  scheduled: (event, env, ctx) => worker.scheduled(event, withMailbox(env), ctx),
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!LOCAL.test(url.hostname)) return new Response('This is the local test version and only runs on this PC.', { status: 403 });
    const google = `${url.origin}/dev/google`;
    useStandIns({
      secret: 'local-only-secret-for-this-pc-0123456789',
      google: { authorize: google, token: `${google}/token`, jwks: `${google}/certs`, issuers: [google], clientId: 'local-google', clientSecret: 'local' },
      // Cloudflare's published test keys: always pass. (Failing pair: 2x00000000000000000000AB / 2x0000000000000000000000000000000AA)
      turnstile: { siteKey: '1x00000000000000000000AA', secret: '1x0000000000000000000000000000000AA' },
      sendEmail: (_env, mail) => keepMail(env, mail),
      sentNote: { text: 'Test mode: open your email here', href: '/dev/mail' },
      fetch: (to, init) => (String(to).startsWith(google) ? pretendGoogle(String(to).slice(google.length), new Request(to, init)) : fetch(to, init)),
    });
    if (url.pathname.startsWith('/dev/google')) return pretendGoogle(url.pathname.slice('/dev/google'.length), request);
    if (url.pathname === '/dev/mail') {
      const mails = await readMails(env);
      return html('Emails', `<h1>Emails (${mails.length})</h1>${mails.map((m) => `<h2>${esc(m.subject)}</h2><p>To ${esc(m.to)} at ${esc(m.at)}</p>${(m.text.match(/https?:\S+/g) || []).map((l) => `<p><a href="${esc(l)}">Open the link</a></p>`).join('')}<pre>${esc(m.text)}</pre>`).join('') || '<p>Nothing sent yet.</p>'}`);
    }
    return worker.fetch(request, withMailbox(env), ctx);
  },
};
