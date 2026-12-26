import { APP_NAME, OPERATOR_NAME, CONTACT_EMAIL } from '../../shared/config/app.js';
import { ADSENSE_ENABLED } from '../../shared/config/ads.js';
import { MY_ORDERS_URL } from '../../shared/config/billing.js';
import { FREE_ALLOWANCES } from '../../shared/config/pricing.js';
import { SESSION_EXPIRY_MS } from '../../shared/config/limits.js';
import { openPrivacyChoices } from '../../shared/components/ConsentBanner.js';

/**
 * Privacy Policy. Every statement here is tied to the code it describes, so
 * keep them in step when the code changes:
 *
 *   New visitors ......... services/VisitService.js + worker/index.js (/api/visit)
 *   Usage counter ........ services/UsageService.js + worker/index.js (/api/usage)
 *   Licence keys ......... services/LicenseService.js -> worker/stripe.js (our own licence API)
 *   Checkout / donations . shared/config/billing.js (Stripe Checkout, PayPal donation link)
 *   Browser storage ...... the STORAGE table below
 *   Advertising .......... shared/config/ads.js + shared/components/AdSenseAd.js
 *   Consent .............. services/ConsentService.js + shared/components/ConsentBanner.js
 *   Analytics ............ Cloudflare Web Analytics, loaded by services/AnalyticsService.js
 *                          unless the visitor opts out (automatic setup must be off in Cloudflare)
 *   Third-party code ..... Google Fonts + jsDelivr, loaded by some tool pages
 *
 * The Advertising section switches itself to the "ads are live" wording when
 * ADSENSE_ENABLED is true. Before turning that on for UK/EEA visitors, set up
 * Google's consent message (AdSense → Privacy & messaging) — the policy then
 * describes it.
 */

const UPDATED = '26 December 2026'; // First-visit records and Robot Lair saving stopped, ads off, cookies listed
const SITE = 'www.assetbench.co.uk';

const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const sessionHours = Math.round(SESSION_EXPIRY_MS / 3_600_000);

/** Everything Asset Bench's own code keeps in your browser. [name, kind, purpose, how long] */
const STORAGE = [
  ['assetbench_uses_v1', 'Local storage', 'How many free downloads each tool had used, before the monthly allowance.', 'Until you clear it'],
  ['assetbench_visited_v1', 'Local storage', 'While Analytics is on: that this browser has been counted as a visitor, so it is only counted once.', 'Until you switch Analytics off or clear it'],
  ['assetbench_license_v1', 'Local storage', 'Your Full Access, Lifetime (or earlier All Access / Team) licence key, its activation ID and whether it was valid when last checked. Only set if you activate a key.', 'Until you remove the key or clear it'],
  ['assetbench_tool_licenses_v1', 'Local storage', 'Individual tool licence keys, as above. Only set if you activate one.', 'Until you remove the key or clear it'],
  ['assetbench_consent_v1', 'Local storage', 'Your privacy choices (Analytics and Advertising on or off), the version of this notice and the date you chose.', 'Until you change it or clear it'],
  ['assetbench_usage_v1', 'Local storage', 'While Analytics is on: how many times this browser has opened each tool, used to order the tool lists when our server can’t be reached.', 'Until you clear it'],
  ['assetbench_usage_sent_v1', 'Local storage', 'While Analytics is on: the date each tool was last counted, so a tool is counted at most once a day.', 'Until you clear it'],
  ['assetbench_usage_cache_v1', 'Local storage', 'The last site-wide tool popularity figures, so lists appear in order straight away.', 'Until you clear it'],
  ['assetbench.commandPalette.recents', 'Local storage', 'Tools you recently opened from the search box (Ctrl/Cmd + K).', 'Until you clear it'],
  ['assetbench.thumbnail-presets.v1', 'Local storage', 'Presets you save in Thumbnail Maker.', 'Until you delete them or clear it'],
  ['assetbench.isometric.scale', 'Local storage', 'Your scale setting in Model to Isometric.', 'Until you clear it'],
  ['assetbench:layout-editor:v1', 'Local storage', 'Layout changes made with the built-in page layout editor. Only set if you use it.', 'Until you reset it or clear it'],
  ['assetbench_trial_banner_dismissed', 'Session storage', 'That you closed the trial banner.', 'Until you close the tab'],
  ['assetbench.promoBot.nudged', 'Session storage', 'That the Bench Bot helper has already shown its prompt.', 'Until you close the tab'],
  ['asset-bench', 'IndexedDB', 'Models passed from one tool to another (for example from Optimise GLB to Compress Textures), so you don’t have to choose the file again.', `Removed the next time you open ${APP_NAME} once it is ${sessionHours} hours old`],
  ['assetbench-thumbnails-…', 'IndexedDB', 'Images made during a Thumbnail Maker batch, held while you download them.', 'Deleted when the batch is closed'],
];

function storageTable() {
  const rows = STORAGE.map(
    ([name, kind, purpose, kept]) =>
      `<tr><th scope="row"><code>${name}</code></th><td data-label="Type">${kind}</td><td data-label="What it’s for">${purpose}</td><td data-label="How long">${kept}</td></tr>`,
  ).join('');
  return `
    <div class="privacy-page__table-wrap" role="region" aria-label="Browser storage used by ${APP_NAME}" tabindex="0">
      <table class="privacy-page__table">
        <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">What it’s for</th><th scope="col">How long</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function advertisingSection() {
  const googleLinks = `
    <p>
      You can read ${ext('https://policies.google.com/technologies/ads', 'how Google uses cookies and information in advertising')},
      review ${ext('https://policies.google.com/technologies/partner-sites', 'how Google uses information from sites that use its services')},
      and manage personalised advertising at any time in ${ext('https://adssettings.google.com', 'Google’s Ad Settings')}.
      You can also opt out of some third-party vendors’ use of cookies for personalised advertising at
      ${ext('https://www.aboutads.info/choices/', 'aboutads.info')}.
    </p>`;

  if (!ADSENSE_ENABLED) {
    return `
      <h2 id="advertising">Advertising</h2>
      <p>${APP_NAME} doesn’t show ads at the moment, and doesn’t load Google’s advertising code.</p>`;
  }

  return `
    <h2 id="advertising">Advertising (Google AdSense)</h2>
    <p>
      ${APP_NAME} shows advertising provided by <strong>Google AdSense</strong>. Ads are labelled “Advertisement” and
      are not shown to licence holders.
    </p>
    <p>
      Third-party vendors, including Google, use cookies to show and measure ads based on your prior visits to this
      website or other websites. Google’s use of advertising cookies enables it and its partners to serve ads to you,
      measure ad performance and limit how often you see an ad.
    </p>
    <p>
      <strong>Ads are only personalised with your consent.</strong> Visitors in the UK, the European Economic Area
      and Switzerland are asked for consent through Google’s consent message before advertising cookies or
      personalised ads are used. You can change your choice at any time.
    </p>
    <p><button type="button" class="btn btn--secondary" data-privacy-choices>Change privacy and cookie choices</button></p>
    ${googleLinks}`;
}

function contactSection() {
  const who = OPERATOR_NAME ? `${APP_NAME} is run by ${OPERATOR_NAME}, and ${OPERATOR_NAME} is responsible for the information described here.` : '';
  const how = CONTACT_EMAIL
    ? `For any privacy question or request, email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>, or see our <a href="/contact">Contact page</a>.`
    : 'We have not yet published an email address for privacy requests. It will be listed here and on our <a href="/contact">Contact page</a> as soon as it is available.';
  return `
    <h2 id="contact">Contact</h2>
    <p>${[who, how].filter(Boolean).join(' ')}</p>
    <p>
      For anything about an order or a lost licence key, you can also use
      <a href="${MY_ORDERS_URL}">Your keys and orders</a>, or reply to your key email.
    </p>`;
}

export function render(container) {
  container.innerHTML = '';

  const section = document.createElement('section');
  section.className = 'section container';
  section.innerHTML = `
    <div class="tool-page__header">
      <div>
        <h1 class="tool-page__title">Privacy Policy</h1>
        <p class="tool-page__description">Last updated ${UPDATED}</p>
      </div>
    </div>

    <article class="panel info-page privacy-page">
      <p class="privacy-page__lead">
        This policy explains what information the ${APP_NAME} website at ${SITE} (“${APP_NAME}”, “we”) handles,
        why, and the choices you have.
      </p>

      <section class="privacy-page__summary" aria-labelledby="privacy-summary">
        <h2 id="privacy-summary">In short</h2>
        <ul>
          <li>Core browser tools process your files locally on your device. Optional AI features and the Cloud API send the submitted file or prompt to our server and AI sub-processors solely to produce your result.</li>
          <li>To run the free downloads, our server keeps a one-way hashed form of your IP address with your download counts.</li>
          <li>While Analytics is on, we count how often each tool is opened, without storing who opened it.</li>
          <li>Payments go through Stripe, and donations through PayPal.</li>
          <li>We use Cloudflare to host the site and provide privacy-focused visitor statistics, which you can switch off at any time.</li>
          <li>You can change your choices at any time from “Privacy choices” at the bottom of every page.</li>
          <li>${ADSENSE_ENABLED ? 'We use Google AdSense for advertising; Google uses cookies to show and measure ads, and personalised ads are only shown with your consent.' : 'We don’t show ads at the moment.'}</li>
        </ul>
      </section>

      <h2 id="files">Your files</h2>
      <p>
        ${APP_NAME}’s core browser tools run inside your web browser. The models, textures and images you open in those
        tools are read and processed on your own device. Some tools keep a temporary copy of a model in your browser’s
        own storage so you can pass it to another tool (see <a href="#storage">Browser storage</a>).
      </p>
      <p>
        <strong>Optional AI features and the Cloud API:</strong> if you choose to use an AI feature (such as
        ColouringStudio AI generation, VectorForge AI, Pack PBR AI, Icon Generator AI, the Shop Listing Writer, AI naming in GLB Inspector, the Robot Lair, or the AI fix
        plan / search) or call the AssetBench Cloud API (<code>/api/v1/*</code>), the submitted file, prompt or check
        summary is sent over HTTPS to our Cloudflare Worker and, where you choose a third-party AI model, to the
        relevant AI provider (Cloudflare Workers AI, OpenAI or Anthropic) solely to generate your output. Submitted
        files are not retained by our code after the response is returned.
      </p>
      <p>
        <strong>Premium pipeline (Meshy):</strong> if you press “Send to Meshy” in the AI Game-Ready Optimiser, your
        model, or pictures of it if you choose Remake, is sent through our Cloudflare Worker to Meshy, which rigs and
        animates it. We keep the run’s progress for up to 3 days and the payment pass for up to 30 days, but not your
        model. Meshy handles the files it receives under its own privacy policy. Nothing is sent unless you press that
        button.
      </p>
      <p>
        Your browser still talks to servers to load the site itself, to run the free downloads and licence checks, and,
        for some tools, to download code libraries and fonts. Those are described below.
      </p>

      <h2 id="information">Information we handle</h2>

      <h3>Free downloads</h3>
      <p>
        Each account gets ${FREE_ALLOWANCES.exportsPerMonth} free exports a month. Your browser counts the downloads you use and
        sends those counts to our server. To recognise returning visitors
        fairly, the server turns your IP address (for IPv6, its /64 network prefix) into a one-way cryptographic hash.
        It stores that hash with your download counts. Our code does not store your raw IP address. Your browser also keeps its own copy of the counts, in its storage and in a cookie.
      </p>
      <p>
        A hashed IP address can still count as personal information, because it relates to your connection. We use
        it solely to run the free downloads fairly, so that switching networks or clearing browser storage cannot unfairly reset them. We used
        to keep the time of a first visit against the same hash. We’ve stopped doing that, and nothing is added to those
        older records.
      </p>

      <h3>Tool usage counts</h3>
      <p>
        While Analytics is on, when you open a tool your browser tells our server which tool it was, at
        most once a day per tool. The
        server adds one to a single site-wide counter for that tool, which we use to show the most popular tools
        first. Nothing that identifies you is stored with these counts.
      </p>

      <h3>Licence keys</h3>
      <p>
        If you buy a licence and enter your key, your browser sends the key and a short device label, such as
        “Chrome on Windows”, to our server to activate it. Your browser then stores the key and activation
        details, and checks them with our server again on later visits. Removing a key from the Pricing page
        releases that device. Our server keeps, for each key, a one-way hash of the key, what it unlocks, its
        status and the device labels and dates of its activations, and the Stripe IDs of the purchase it came
        from - not your name or email address.
      </p>

      <h3>Purchases</h3>
      <p>
        Purchases are made on Stripe’s checkout, which collects the details needed to take payment, such as your
        email address, billing country and card or PayPal details. We don’t receive or store your card details. As
        the seller, we can see order information that Stripe makes available to us, such as your name, email
        address and what you bought. Your licence key is shown after you pay and printed on the receipt Stripe
        emails you, which is why the key is stored with your purchase on Stripe. For a Shop basket, we also keep what was
        in the order and its Stripe reference, without your name or email address, for up to 6 years, so you can download it again. Read
        ${ext('https://stripe.com/privacy', 'Stripe’s privacy policy')}.
      </p>

      <h3>Email updates</h3>
      <p>
        If you choose to leave your email address when downloading a free model, we store that address, where you
        signed up and when, on our Cloudflare storage, and use it only to email you about new free models and tool
        updates. Giving it is optional: the download works without it. To unsubscribe, reply to any of our emails
        or contact us, and we'll delete your address.
      </p>

      <h3>Indie Games Showcase (developers &amp; players)</h3>
      <p>
        Developers who submit a game on <a href="/games">/games</a> provide a studio name, contact email (used for
        Stripe receipts and single-use passwordless magic-link sign-in via Resend), showcase cover/screenshot images
        (stored in Cloudflare R2), and external HTTPS build links (stored AES-256-GCM encrypted in Cloudflare KV and
        never exposed in public HTML or JSON). Signing into the Developer Portal sets one strictly necessary
        <code>HttpOnly; Secure; SameSite=Lax</code> session cookie (<code>__ab_games_dev</code>) for 2 hours.
      </p>
      <p>
        Players downloading games do not need an account. Our <code>/dl/</code> download gateway uses a salted one-way
        hash of the visitor’s IP address solely to enforce hourly anti-abuse download limits and sends
        <code>Referrer-Policy: no-referrer</code>. Optional game-update alert emails or safety reports are used only
        for that purpose and deleted on request.
      </p>

      <h3>Donations</h3>
      <p>
        The Donate and “Support the tools” links take you to PayPal, which processes the payment on its own
        systems. We don’t receive your card or bank details. PayPal may share with us the details it normally gives
        a payment recipient, such as your name, email address and the amount.
        Read ${ext('https://www.paypal.com/uk/legalhub/privacy-full', 'PayPal’s privacy statement')}.
      </p>

      <h3>Hosting and security</h3>
      <p>
        ${APP_NAME} is hosted on Cloudflare. Like any web host, Cloudflare processes standard connection
        information, such as your IP address, browser type and the pages requested, to deliver the site and protect
        it from abuse. Our own server code does not keep request logs.
        Read ${ext('https://www.cloudflare.com/privacypolicy/', 'Cloudflare’s privacy policy')}.
      </p>

      <h3>Visitor statistics</h3>
      <p>
        We use Cloudflare Web Analytics to see how many people visit, which pages they view and how quickly pages
        load. It collects information such as the page address, the referring site, your browser and device type,
        your approximate country and page-load timings. Cloudflare states that Web Analytics does not use cookies
        or local storage and does not fingerprint visitors. We only see totals in Cloudflare’s dashboard, not
        individual visitors or IP addresses. Statistics are on by default to help us improve the site; use
        “Privacy choices” in the footer to switch them off. Read
        ${ext('https://www.cloudflare.com/web-analytics/', 'how Cloudflare Web Analytics works')}.
      </p>

      <p>
        While Analytics is on, we also count how many new visitors arrive each day. The first time you visit, our server
        adds one to that day’s total, and your browser remembers that it has been counted. We keep only the daily totals,
        for about 400 days, and nothing about you.
      </p>

      <h3>Code libraries and fonts</h3>
      <p>
        Some tools, including Convert Files, Model Splitter, Mobile Ready Checker, KTX2 Texture Encoder and Line
        Studio, load code libraries from the jsDelivr CDN when you open them. Some of these also load fonts from
        Google Fonts. Your browser connects to those services directly, so they receive your IP address and browser
        details in order to send the files. Your own files are not sent to them. Read
        ${ext('https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net', 'jsDelivr’s privacy policy')} and
        ${ext('https://developers.google.com/fonts/faq/privacy', 'Google Fonts’ privacy information')}.
      </p>

      <h2 id="storage">Browser storage</h2>
      <p>
        ${APP_NAME}’s own code sets two cookies, listed under <a href="#cookies">Cookies</a>. It also keeps some information in your browser’s local storage,
        session storage and IndexedDB, all of which stay on your device. These are not cookies, but UK privacy law
        covers any technology that stores or reads information on your device, so we list everything here.
      </p>
      ${storageTable()}
      <p>
        The trial, licence and privacy-choice entries are needed for the site to work as you’d expect. The two
        usage entries are used for aggregate tool popularity counts while Analytics is on. The others remember your settings or make
        the site faster. None of them are used for advertising or to track you on other sites.
        You can delete all of them at any time by clearing this site’s data in your browser settings. If you do,
        your free downloads are not reset, because our server still holds its count of them.
      </p>

      <h2 id="extension">Browser extension</h2>
      <p>
        Our browser extension (Reduce Polys, for Chrome and Microsoft Edge) processes your 3D models on your own computer. Models are never
        uploaded to us or anyone else. The extension keeps your licence key and its last settings in Chrome’s
        extension storage on your device. When you enter a key, it is sent to our server to check it is valid, and a one-way hash of it is stored on our server so an individual-tool key stays linked to the
        tool it was bought for. The extension does not use analytics, advertising or cookies, and collects nothing
        else. Removing the extension deletes everything it stored.
      </p>

      <h2 id="cookies">Cookies and similar technologies</h2>
      <ul>
        <li><strong>Necessary:</strong> the free-download, licence and privacy-choice storage above; the <code>__ab_uses</code> cookie, which holds your free-download counts for a year after they last changed; and the 2-hour <code>__ab_games_dev</code> session cookie if you sign into the Indie Games Developer Portal. Cloudflare may also use strictly necessary security cookies to protect the site from abuse, as described in its ${ext('https://www.cloudflare.com/cookie-policy/', 'cookie policy')}.</li>
        <li><strong>Preferences:</strong> the other browser storage above, which remembers your settings and saved models on your device.</li>
        <li><strong>Analytics (on by default, with opt-out):</strong> Cloudflare Web Analytics, which Cloudflare says works without cookies, and aggregate tool-usage counts. Switch it off at any time using “Privacy choices” in the footer.</li>
        <li><strong>Advertising (your choice):</strong> none at the moment. If Google ads are added, Google and its partners may place or read cookies and similar technologies, as described under <a href="#advertising">Advertising</a>.</li>
        <li><strong>Third-party services:</strong> Stripe’s checkout and PayPal set their own cookies on their own sites, under their own policies.</li>
      </ul>

      ${advertisingSection()}

      <h2 id="consent">Your choices</h2>
      <p>
        On your first visit, a small “Privacy choices” notice explains that visitor statistics are on by default
        and gives you a direct way to switch them off. You can also choose categories under Privacy settings:
      </p>
      <ul>
        <li><strong>Necessary</strong> is always active, because the site can’t work without it.</li>
        <li><strong>Analytics</strong> covers Cloudflare Web Analytics and aggregate tool-usage counts. It is on by default; switch it off from the notice, footer, or this page.</li>
        <li><strong>Advertising</strong> is off unless you allow it. ${APP_NAME} doesn’t show ads yet, so it has no effect at the moment.</li>
      </ul>
      <p>
        If you switch Analytics off, that choice is saved in this browser. You can change it at any time with
        “Privacy choices” at the bottom of every page, or here:
      </p>
      <p><button type="button" class="btn btn--secondary" data-open-choices>Change privacy choices</button></p>
      <p>
        You can also clear the site’s browser storage, or block it in your browser settings, although the free downloads
        and licence won’t work without it. If advertising is switched on, visitors in the UK, the European Economic
        Area and Switzerland will also be asked through Google’s consent message.
      </p>

      <h2 id="third-parties">Sub-processors and who else is involved</h2>
      <ul>
        <li><strong>Cloudflare (Workers, KV, R2, Workers AI, Web Analytics):</strong> hosts the site, runs server endpoints, stores hashed trial/usage/licence records and private packs, provides free AI inference, and collects privacy-focused visitor statistics (${ext('https://www.cloudflare.com/privacypolicy/', 'privacy policy')}).</li>
        <li><strong>Stripe:</strong> takes payment for one-time licences, subscriptions, Shop orders and packs, and issues receipts (${ext('https://stripe.com/privacy', 'privacy policy')}).</li>
        <li><strong>OpenAI:</strong> processes image and prompt inputs only when you explicitly run an OpenAI-powered AI feature (such as Pro AI colouring or Robot Lair Sunburst) (${ext('https://openai.com/policies/privacy-policy', 'privacy policy')}).</li>
        <li><strong>Anthropic:</strong> processes image and prompt inputs only when you explicitly run a Claude-powered AI feature (${ext('https://www.anthropic.com/legal/privacy', 'privacy policy')}).</li>
        <li><strong>Meshy:</strong> remakes, rigs and animates a model only when you press “Send to Meshy” in the AI Game-Ready Optimiser (${ext('https://www.meshy.ai/privacy-policy', 'privacy policy')}).</li>
        <li><strong>Resend:</strong> delivers order and licence-key emails when you buy, and sign-in links for game developers (${ext('https://resend.com/legal/privacy-policy', 'privacy policy')}).</li>
        <li><strong>PayPal:</strong> processes optional donations (${ext('https://www.paypal.com/uk/legalhub/privacy-full', 'privacy statement')}).</li>
        <li><strong>jsDelivr</strong> and <strong>Google Fonts</strong>: deliver code libraries and fonts used by some tools.</li>
        <li><strong>Google AdSense</strong>: not used at the moment (see <a href="#advertising">Advertising</a>).</li>
      </ul>
      <p>
        These providers may process information outside the UK. Where they do, they are responsible for doing so
        under their own privacy commitments, which are linked above.
      </p>

      <h2 id="legal-bases">Why we’re allowed to use this information</h2>
      <p>
        Under UK data protection law, we rely on our <strong>legitimate interests</strong> in running the free downloads
        fairly and keeping the site secure and working. For UK visitors, we use the PECR statistical-purposes
        exception for analytics to produce aggregate statistics that help us improve the site; the notice explains
        this use and provides a simple opt-out. You can switch Analytics off at any time. We rely on
        <strong>performing our contract with you</strong> to provide and check a licence you’ve bought. Where the law
        requires your <strong>consent</strong>, for example for advertising cookies, we will ask for it first, and
        you can withdraw it at any time.
      </p>

      <h2 id="retention">How long information is kept</h2>
      <ul>
        <li><strong>Free-download records</strong> on our server have no expiry date, so the free downloads can’t be restarted. They hold only the hashed value and the counts.</li>
        <li><strong>Older first-visit records</strong> hold only the hashed value and a time. Nothing is added to them any more.</li>
        <li><strong>Daily visitor totals</strong> are kept for about 400 days.</li>
        <li><strong>Tool usage counts</strong> are running totals with no personal information, kept for as long as the site uses them.</li>
        <li><strong>Browser storage</strong> stays until it expires as shown in the table above, or until you clear it.</li>
        <li><strong>Order, payment and donation records</strong> are kept by Stripe and PayPal under their own retention policies. Licence key records stay while the key exists.</li>
        <li><strong>Hosting and analytics data</strong> is kept by Cloudflare under its own retention policies.</li>
      </ul>

      <h2 id="security">Security</h2>
      <p>
        The site is served over HTTPS, so information sent between your browser and the site is encrypted. We keep
        as little as we can: a one-way hash instead of your IP address, and nothing about your files. Payments are
        handled entirely by Stripe and PayPal. No way of sending or storing information online is completely
        secure, but we work to protect the information we handle.
      </p>

      <h2 id="rights">Your rights</h2>
      <p>Depending on your circumstances and the law that applies, you can ask us to:</p>
      <ul>
        <li>give you a copy of the personal information we hold about you</li>
        <li>correct information that is wrong</li>
        <li>delete your information</li>
        <li>restrict how we use it, or object to how we use it</li>
        <li>withdraw consent, where we rely on consent</li>
      </ul>
      <p>
        Because our server only stores a hashed value, not your name, email or IP address, we may not be able to
        link a trial record to you. You can remove everything we keep in your browser yourself by clearing this
        site’s data. For order details, contact us or use <a href="${MY_ORDERS_URL}">Your keys and orders</a>.
      </p>

      ${contactSection()}

      <h2 id="complaints">Complaints</h2>
      <p>
        If you’re unhappy with how we handle your information, please contact us first so we can try to put it
        right. You also have the right to complain to the UK’s data protection regulator, the Information
        Commissioner’s Office (ICO), at ${ext('https://ico.org.uk/make-a-complaint/', 'ico.org.uk/make-a-complaint')}
        or on 0303 123 1113.
      </p>

      <h2 id="changes">Changes to this policy</h2>
      <p>
        We’ll update this page whenever ${APP_NAME} changes how it handles information, for example before any
        advertising is switched on. The date at the top shows when it last changed.
      </p>
    </article>
  `;

  section.querySelector('[data-open-choices]')?.addEventListener('click', openPrivacyChoices);

  // Reopens Google's consent message (AdSense → Privacy & messaging) so visitors
  // can change or withdraw consent. Only rendered once ADSENSE_ENABLED is true.
  section.querySelector('[data-privacy-choices]')?.addEventListener('click', () => {
    window.googlefc = window.googlefc || {};
    window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
    window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage?.());
  });

  container.appendChild(section);
}
