import { APP_NAME, APP_TAGLINE, CONTACT_EMAIL, OPERATOR_NAME } from '../../shared/config/app.js';
import { CATEGORIES, TOOLS } from '../../shared/config/tools.js';
import { ALL_TOOLS_FREE, FREE_USES, FULL_ACCESS_PRICE_LABEL, PRICE_LABEL, LICENSE_MACHINE_LIMIT, DONATE_URL } from '../../shared/config/billing.js';
import { TOOL_PRICE_LABEL } from '../../shared/config/toolProducts.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

/** Live tools grouped by registry category, so this page never lists a tool that doesn't exist. */
function toolGroups() {
  return `<div class="about-tools-grid">${CATEGORIES.map((category) => {
    const tools = TOOLS.filter((t) => t.category === category.id && LIVE_STATUSES.has(t.status));
    if (!tools.length) return '';
    return `
      <div class="about-tools-card">
        <h3>${category.label}</h3>
        <ul class="info-page__tools">
          ${tools.map((t) => `<li><a href="${t.route}">${t.name}</a></li>`).join('')}
        </ul>
      </div>`;
  }).join('')}</div>`;
}

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">About ${APP_NAME}</h1>
        <p class="tool-page__description">${APP_TAGLINE} · Direct email: <a href="mailto:${CONTACT_EMAIL}" style="color:var(--accent-strong,#fbbf24);font-weight:700;text-decoration:none;">${CONTACT_EMAIL}</a></p>
      </div>
    </div>
    <div class="about-layout">
      <div class="panel info-page info-page--wide about-span-2">
        <h2>What is ${APP_NAME}?</h2>
        <p>
          ${APP_NAME} is a browser-based toolkit for working with 3D models,
          textures and 2D game art. Each tool does one job — optimising a GLB,
          reducing polygons, compressing or resizing textures, encoding KTX2,
          generating LODs, trimming animation data, converting between formats,
          splitting or merging models, inspecting assets, or making sprites and
          thumbnails.
        </p>
        ${toolGroups()}
      </div>

      <div class="panel info-page info-page--wide">
        <h2>Why it exists</h2>
        <p>
          Getting assets ready for games and realtime apps usually means a
          string of small, fiddly jobs spread across heavyweight desktop
          software and command-line tools. ${APP_NAME} puts those jobs in one
          place, so creators and developers can prepare, check and fix assets
          quickly, without installing anything.
        </p>

        <h2>How it works</h2>
        <p>
          The tools run in your web browser. The files you open are processed
          on your own device and are not uploaded to ${APP_NAME}. The site does
          talk to servers for a few things that aren't your files: keeping
          track of your free downloads, checking licence keys, counting which tools
          are used, and loading some tools' code libraries and fonts. The
          <a href="/privacy">privacy page</a> lists exactly what is sent.
        </p>

        <h2>Privacy</h2>
        <p>
          Your models and textures are your own business, which is why the
          tools work locally. Read the <a href="/privacy">privacy page</a> for
          the details.
        </p>
      </div>

      <div class="panel info-page info-page--wide">
        <h2>Free downloads and paid access</h2>
        <p>
          Try ${APP_NAME} before you pay: on Basic (free), every tool stays open and fully usable with ${FREE_USES} free
          downloads per tool, no card and no time limit. After
          that, unlock an Individual tool unlimited forever for ${TOOL_PRICE_LABEL} once, subscribe to Full Access
          (${FULL_ACCESS_PRICE_LABEL}, cancel any time), or pay once for Lifetime (${PRICE_LABEL}) — both unlocking
          every current and future browser tool on up to ${LICENSE_MACHINE_LIMIT}
          machines, every browser extension, and the <a href="/docs/">Cloud API</a> (1,000 operations/month using the same licence key), with no account needed.
          ${ALL_TOOLS_FREE ? 'At the moment, every tool is temporarily unlocked for everyone.' : ''}
          See <a href="/pricing">pricing</a> for details.
        </p>

        <h2>Who runs ${APP_NAME}</h2>
        <p>
          ${APP_NAME} is built and operated independently by <strong>Sam</strong> under
          <strong>${OPERATOR_NAME}</strong> in the <strong>United Kingdom</strong>. Every browser tool,
          optimisation guide, Cloud API endpoint and in-house Shop asset is developed and maintained directly
          by ${OPERATOR_NAME} for indie game developers, technical artists and web 3D creators.
        </p>
        <p>
          For support, bug reports or business enquiries, email
          <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> or visit the
          <a href="/contact">contact page</a>. If the free tools have helped you, you can also
          <a href="${DONATE_URL}" target="_blank" rel="noopener">support the project with a donation</a>.
        </p>
      </div>
    </div>
  `;

  container.appendChild(section);
}
