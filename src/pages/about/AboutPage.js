import { APP_NAME, APP_TAGLINE } from '../../shared/config/app.js';
import { CATEGORIES, TOOLS } from '../../shared/config/tools.js';
import { ALL_TOOLS_FREE, PRICE_LABEL, LICENSE_MACHINE_LIMIT, FREE_USES, DONATE_URL } from '../../shared/config/billing.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

/** Live tools grouped by registry category, so this page never lists a tool that doesn't exist. */
function toolGroups() {
  return CATEGORIES.map((category) => {
    const tools = TOOLS.filter((t) => t.category === category.id && LIVE_STATUSES.has(t.status));
    if (!tools.length) return '';
    return `
      <h3>${category.label}</h3>
      <ul class="info-page__tools">
        ${tools.map((t) => `<li><a href="${t.route}">${t.name}</a></li>`).join('')}
      </ul>`;
  }).join('');
}

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">About ${APP_NAME}</h1>
        <p class="tool-page__description">${APP_TAGLINE}</p>
      </div>
    </div>
    <div class="panel info-page">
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

      <h2>Free downloads and paid access</h2>
      <p>
        Every ${APP_NAME} tool can be tried before you pay: each one gives you
        ${FREE_USES} free downloads, with no card and no time limit. After
        that, All Access (${PRICE_LABEL}, no subscription) unlocks
        every current and future browser tool on up to ${LICENSE_MACHINE_LIMIT}
        machines plus the <a href="/docs/">Cloud API</a> (1,000 operations/month using the same licence key) for good, with no account.
        ${ALL_TOOLS_FREE ? 'At the moment, every tool is temporarily unlocked for everyone.' : ''}
        See <a href="/pricing">pricing</a> for details.
      </p>

      <h2>Contact</h2>
      <p>
        Questions, bug reports or feedback? See the
        <a href="/contact">contact page</a>.
      </p>

      <h2>Who makes it</h2>
      <p>
        ${APP_NAME} is made by Sam, who also takes on graphic design,
        identity and game art work: see
        <a href="https://illustrator.assetbench.co.uk" target="_blank" rel="noopener">Sam — Graphic Design</a>.
        If the free tools have helped you, you can also
        <a href="${DONATE_URL}" target="_blank" rel="noopener">support the project with a donation</a>.
      </p>
    </div>
  `;

  container.appendChild(section);
}
