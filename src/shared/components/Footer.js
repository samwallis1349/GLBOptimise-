import { APP_NAME, APP_TAGLINE, OPERATOR_NAME } from '../config/app.js';
import { openPrivacyChoices } from './ConsentBanner.js';

/** Site-wide links: browsing first, then the trust/legal pages. Plain links, so they work without the router. */
const FOOTER_GROUPS = [
  { title: 'Make', links: [{ label: 'Tools', href: '/tools' }, { label: 'Desktop', href: '/desktop' }, { label: 'API', href: '/docs/' }] },
  { title: 'Browse', links: [{ label: 'Shop', href: '/shop' }, { label: 'Assets', href: '/free-assets' }, { label: 'Games', href: '/games' }, { label: 'Guides', href: '/guides' }, { label: 'News', href: '/news' }] },
  { title: 'Asset Bench', links: [{ label: 'About', href: '/about' }, { label: 'Pricing', href: '/pricing' }, { label: 'Your keys', href: '/keys' }, { label: 'Contact', href: '/contact' }] },
  { title: 'Legal', links: [{ label: 'Privacy', href: '/privacy' }, { label: 'Terms', href: '/terms' }, { label: 'Refunds', href: '/refunds' }] },
];

export function Footer() {
  const footer = document.createElement('footer');
  footer.className = 'ab-footer';

  footer.innerHTML = `
    <div class="container ab-footer__inner">
      <div class="ab-footer__meta"><a class="ab-footer__brand" href="/"><img src="/branding/asset-bench-logo.png" alt="" width="34" height="34" loading="lazy" />${APP_NAME}</a><p>${APP_TAGLINE}</p></div>
      <nav class="ab-footer__links" aria-label="Footer">
        ${FOOTER_GROUPS.map(({ title, links }) => `<div class="ab-footer__group"><h2>${title}</h2>${links.map(({ label, href }) => `<a href="${href}">${label}</a>`).join('')}${title === 'Legal' ? '<button type="button" class="ab-footer__choices">Privacy choices</button>' : ''}</div>`).join('')}
      </nav>
    </div>
    <div class="container ab-footer__legal">© ${new Date().getFullYear()} ${OPERATOR_NAME}. ${APP_NAME} is operated by ${OPERATOR_NAME}. Selected showcase models, artwork &amp; digital packs include <strong>AI generated content</strong>. <a href="/backroom" class="ab-footer__backroom" style="opacity:0.55;margin-left:10px;text-decoration:none;" title="Step into the indoor Backroom Orb telemetry chamber">· Backroom</a></div>
  `;

  footer.querySelector('.ab-footer__choices').addEventListener('click', openPrivacyChoices);

  return footer;
}
