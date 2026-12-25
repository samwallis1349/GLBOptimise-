/** Email rules for accounts: shape, disposable domains, and the form that makes one mailbox one account. */

// Providers where "+tag" is known to reach the same mailbox. Elsewhere a+b@ may be a different person, so it's kept.
const PLUS_TAG_DOMAINS = new Set(['gmail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'live.co.uk', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'pm.me', 'fastmail.com']);

// The common throwaway services. Subdomains are blocked too. Add to it as new ones turn up.
const DISPOSABLE = new Set(`0-mail.com 10minutemail.com 10minutemail.net 1secmail.com 1secmail.net 1secmail.org 20minutemail.com 33mail.com
anonaddy.me anonbox.net burnermail.io byom.de cock.li deadaddress.com discard.email discardmail.com discardmail.de dispostable.com dropmail.me
emailondeck.com emailfake.com emailtemporario.com.br emltmp.com fakeinbox.com fakemail.net fakemailgenerator.com filzmail.com getairmail.com
getnada.com grr.la guerrillamail.biz guerrillamail.com guerrillamail.de guerrillamail.info guerrillamail.net guerrillamail.org
guerrillamailblock.com harakirimail.com inboxbear.com inboxkitten.com incognitomail.org jetable.org linshiyouxiang.net luxusmail.org
mail-temp.com mail.tm mail7.io mailcatch.com maildrop.cc mailexpire.com mailinator.com mailinator.net mailinator2.com mailnesia.com mailnull.com
mailpoof.com mailsac.com mailtemp.net mailto.plus mintemail.com moakt.cc moakt.com mohmal.com mt2015.com mytemp.email mytrashmail.com nada.email
nwytg.net one-time.email pokemail.net rootfest.net sharklasers.com smailpro.com spam4.me spambog.com spambox.us spamgourmet.com spamex.com
temp-mail.io temp-mail.org temp-mail.ru tempail.com tempinbox.com tempmail.com tempmail.dev tempmail.io tempmail.net tempmail.plus tempmailo.com
tempmailaddress.com tempr.email tempomail.fr temporary-mail.net throwam.com throwawaymail.com tmail.ws tmailor.com tmpmail.net tmpmail.org
trash-mail.com trashmail.com trashmail.de trashmail.me trashmail.net trashmail.ws trbvm.com wegwerfmail.de wegwerfmail.net wegwerfmail.org
yopmail.com yopmail.fr yopmail.net zetmail.com`.split(/\s+/));

/** { email, norm, disposable } or null when it isn't an email address. */
export function parseEmail(raw) {
  const email = String(raw ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(email)) return null;
  let [local, domain] = email.split('@');
  const parts = domain.split('.');
  const disposable = parts.some((_, i) => DISPOSABLE.has(parts.slice(i).join('.')));
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (PLUS_TAG_DOMAINS.has(domain)) local = local.split('+')[0];
  if (domain === 'gmail.com') local = local.replaceAll('.', '');
  return local ? { email, norm: `${local}@${domain}`, disposable } : null;
}
