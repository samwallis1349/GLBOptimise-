import { APP_NAME, CONTACT_EMAIL } from '../../shared/config/app.js';
import { ADSENSE_ENABLED } from '../../shared/config/ads.js';
import { MY_ORDERS_URL } from '../../shared/config/billing.js';
import { SELLER } from '../../shared/config/seller.js';
import { FREE_ALLOWANCES, PRO_ON_SALE } from '../../shared/config/pricing.js';
import { SESSION_EXPIRY_MS } from '../../shared/config/limits.js';
import { openPrivacyChoices } from '../../shared/components/ConsentBanner.js';

/**
 * Privacy Policy. Every statement here is tied to the code it describes, so
 * keep them in step when the code changes:
 *
 *   New visitors ......... services/VisitService.js + worker/index.js (/api/visit)
 *   Accounts, sign-in .... worker/auth.js, account.js, retention.js
 *   Exports .............. services/DownloadGate.js + worker/exports.js
 *   Plans, emails ........ worker/accountPlans.js, planMail.js, consent.js, orderMail.js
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

const UPDATED = '26 December 2026'; // Accounts, exports, plans, emails, Shop orders, retention and the full storage list
const SITE = 'www.assetbench.co.uk';

const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const sessionHours = Math.round(SESSION_EXPIRY_MS / 3_600_000);

/** Everything Asset Bench's own code keeps in your browser, listed from the code on 26 Dec 2026. [name, kind, purpose, how long] */
const L = 'Local storage';
const S = 'Session storage';
const CLEAR = 'Until you clear it';
const TAB = 'Until you close the tab';
const STORAGE = [
  ['assetbench_consent_v1', L, 'Your privacy choices (Analytics and Advertising on or off), the version of this notice and the date you chose.', 'Until you change it or clear it'],
  ['assetbench_license_v1, assetbench_tool_licenses_v1, assetbench_site_pack_v1', L, 'Licence keys you activate, with their activation ID and whether they were valid when last checked.', 'Until you remove the key or clear it'],
  ['ab_api_key', L, 'Your Cloud API key, if you make or enter one on a tool page.', CLEAR],
  ['assetbench_uses_v1', L, 'How many free downloads each tool had used before the monthly allowance, and how many of the Cloud API sandbox’s you’ve used.', CLEAR],
  ['ab_shop_basket_v1, ab_basket_email_v1', L, 'What’s in your Shop basket, and the email address you typed there.', CLEAR],
  ['assetbench_shop_orders_v1', L, 'Shop orders you made in this browser, so you can check on them.', CLEAR],
  ['assetbench_pipeline_pass_v1, assetbench_pipeline_job_v1', L, 'A premium pipeline run you’ve paid for, and one in progress, so you can come back to it.', 'Until it’s used or you clear it'],
  ['assetbench_visited_v1', L, 'While Analytics is on: that this browser has been counted as a visitor, so it is only counted once.', 'Until you switch Analytics off or clear it'],
  ['assetbench_usage_v1, assetbench_runs_local_v1, assetbench_downloads_local_v1, assetbench_usage_sent_v2', L, 'While Analytics is on: how often this browser has opened, run and downloaded from each tool, and when each was last counted, so nothing is counted twice.', CLEAR],
  ['assetbench_usage_cache_v1, assetbench_runs_cache_v1, assetbench_downloads_cache_v1, assetbench_row_turn_v1', L, 'The last site-wide popularity figures and which tools were shown first, so lists appear straight away.', CLEAR],
  ['ab-scheme', L, 'Light or dark colours.', CLEAR],
  ['assetbench.commandPalette.recents', L, 'Tools you recently opened from the search box (Ctrl/Cmd + K).', CLEAR],
  ['ab_splash_v1, ab_what_is_seen, assetbench_api_launch_v3, assetbench_ext_launch_v1, assetbench_low_uses_nudge_v1, assetbench_popout_promo_v2, assetbench_visits_v1, ab_all_tools_popup_dismissed_at', L, 'Which introductions and messages you’ve already seen or closed, and how many separate visits you’ve made, so they don’t keep appearing.', CLEAR],
  ['ab-lair-gallery-v1, ab-lair-shelf-v1, ab-lair-collapsed-v2, ab-swg-collapsed-v1, habitat:live3d:…', L, 'Pictures you made in the Robot Lair, kept on your device only, and which Shop panels you’ve closed or moved.', CLEAR],
  ['ab:tool:…, aa_ai_tidy, ab_cea_physics_presets_v1, ab_retarget_map_…, assetbench.thumbnail-presets.v1, assetbench.pipeline.profiles, assetbench.pipeline.current, mis-card-layout-v1, palmbake.tutorial.v1, ab-tour-…, ab-icon-generator-tour-v1, vlt-tool, vlt-mock, assetbench_ai_optimiser_…, assetbench_pbr_…, assetbench_studio_…', L, 'Settings, presets, saved bone matches, materials, logos and designs, and finished tutorials in the tools you use.', 'Until you delete them or clear it'],
  ['assetbench:layout-editor:v1, assetbench_backroom_pulse_v1', L, 'Used only by the site’s own page editor and private statistics page.', CLEAR],
  ['ab-chunk-reload, ab_floating_promo_shown, ab_promo_modal_shown, assetbench.promoBot.nudged, assetbench_api_launch_v3, assetbench_popout_launch_v1, assetbench_tc_last_group, assetbench_trial_banner_dismissed, assetbench_visits_v1', S, 'Messages already shown on this visit, the tool group you last chose, and that a page was reloaded to fetch an update.', TAB],
  ['ab_games_admin_key, assetbench_backroom_stats_key, assetbench_owner_unlocked', S, 'Used only by the site’s owner.', TAB],
  ['asset-bench', 'IndexedDB', 'Models passed from one tool to another (for example from GLB Compressor to GLB Texture Compressor), so you don’t have to choose the file again.', `Removed the next time you open ${APP_NAME} once it is ${sessionHours} hours old`],
  ['assetbench-iso-scene', 'IndexedDB', 'Pieces you save in Isometric Map Builder, on your device only.', 'Until you delete them or clear it'],
  ['assetbench-thumbnails-…', 'IndexedDB', 'Images made during a 3D Thumbnail Generator batch, held while you download them.', 'Deleted when the batch is closed'],
];

/** Cookies set by our own server code (worker/auth.js, games.js, index.js). */
const COOKIES = [
  ['__Host-ab_session', 'Cookie', 'Keeps you signed in.', '30 days, restarted while you keep visiting'],
  ['ab_signed_in', 'Cookie', 'Tells the page that you’re signed in.', '30 days, restarted while you keep visiting'],
  ['__Host-ab_oauth', 'Cookie', 'Protects Google sign-in while it’s happening.', '10 minutes'],
  ['__ab_games_dev', 'Cookie', 'Signs in game developers to the Developer Portal.', '2 hours'],
];

function storageTable(items = STORAGE, label = 'Browser storage') {
  const rows = items.map(
    ([name, kind, purpose, kept]) =>
      `<tr><th scope="row">${name.split(', ').map((n) => `<code>${n}</code>`).join(' ')}</th><td data-label="Type">${kind}</td><td data-label="What it’s for">${purpose}</td><td data-label="How long">${kept}</td></tr>`,
  ).join('');
  return `
    <div class="privacy-page__table-wrap" role="region" aria-label="${label} used by ${APP_NAME}" tabindex="0">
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
  const who = `${SELLER.line}, and is responsible for the information described here (the “data controller”). Our <a href="/contact#seller">business address</a> is on the contact page.`;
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
          <li>Most tools work on your device and don’t upload your files. AI features, the Cloud API, Meshy, Shop orders and game listings do.</li>
          <li>If you make an account, we keep your email address, your plan and a count of your exports.</li>
          <li>We never record the names or contents of files you export.</li>
          <li>We use a few cookies, mainly to keep you signed in.</li>
          <li>You can delete your account yourself.</li>
          <li>Payments go through Stripe, and donations through PayPal.</li>
          <li>Statistics are on by default and only count totals. Switch them off at any time with “Privacy choices” at the bottom of every page.</li>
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
        <strong>AI features:</strong> when you use one, we send what it needs (such as a picture, a description or a summary of
        your model) to our server on Cloudflare and to the AI service that makes the result: Cloudflare Workers AI, OpenAI or
        Anthropic. We don’t keep the files. We keep some written answers for up to 7 days, and suggested names for 3D parts for
        up to 30 days, stored under a code made from the request. Longer phrases typed into the site’s search box are also sent
        to Cloudflare’s AI to find matching tools. The suggested tools are kept for up to 7 days, but not your words.
      </p>
      <p>
        <strong>Cloud API:</strong> files you send are processed on our server and returned. We don’t keep them. We keep a hashed
        copy of your API key and how many operations it used each month. For a free key we also keep a one-way hash of your
        network address, so there’s one free key per network.
      </p>
      <p>
        <strong>Meshy:</strong> if you press “Send to Meshy”, your model, or pictures of it, goes to Meshy to be rigged and
        animated. We keep the run’s progress for up to 3 days and the payment pass for up to 30 days, but not your model. Meshy
        handles it under its own policy.
      </p>
      <p>
        <strong>AI 3D Character Generator:</strong> your description or picture goes to our server and to Meshy, which makes the model.
        We keep what you asked for and the finished files with your account until you delete them or your account. Anything
        started but not paid for is deleted after about two days.
      </p>
      <p>
        Your browser still talks to servers to load the site itself, to sign in and check exports and licences, and, for some
        tools, to download code libraries and fonts. Those are described below.
      </p>

      <h2 id="information">Information we handle</h2>

      <h3 id="accounts">Accounts</h3>
      <p>You only need an account to export files or buy a plan. We keep:</p>
      <ul>
        <li>your email address, and your name if Google gives it</li>
        <li>when you joined and last signed in</li>
        <li>your plan, its dates and your Stripe customer number</li>
        <li>licence keys you add, as a one-way hash and the last 4 characters</li>
      </ul>
      <p>We don’t use passwords.</p>
      <p>
        You don’t have to give us any of this. Without an email address, though, we can’t make an account, so you can use the
        tools but not save files or buy a plan.
      </p>
      <p>
        <strong>Google:</strong> if you choose “Continue with Google”, Google tells us your email address, your name and an
        account number so we can recognise you. We don’t get your password, contacts or files, and we don’t post anything.
      </p>
      <p>
        <strong>Email link:</strong> if you ask for a link, we email it using Resend. It works once and expires after 15 minutes.
        We remove our record of it within about a day.
      </p>
      <p>
        <strong>Checks against abuse:</strong> when you ask for an email link, Cloudflare Turnstile checks that you’re a person.
        It receives your IP address and information about your browser. We also count sign-in tries for each network and email
        address for up to an hour. We keep these as scrambled codes, not the address itself, and remove them within about a day.
      </p>

      <h3 id="exports">Exports</h3>
      <p>
        When you export while signed in, we record the tool’s name, a random export number, the time, whether it used your free
        allowance and whether it worked. We don’t record the file’s name or contents, or your IP address. We delete each record
        after 100 days.
      </p>
      <p>
        Before accounts, we counted free downloads using a one-way hash of your network address. We don’t add to those records
        any more, and will delete them. The sandbox on our Cloud API page still counts its ${FREE_ALLOWANCES.sandboxDownloads} free downloads this way, for up to 90 days.
      </p>

      <h3>Tool counts</h3>
      <p>
        While Analytics is on, we add to a total when a tool is opened, run or downloaded from, and at each step from opening a
        tool to paying, including when the sign-in prompt is shown, completed or closed. We keep the tool or step name and the
        total, not who did it. To avoid counting twice, the server remembers a scrambled code made from your IP address and
        browser for up to 30 minutes. It isn’t saved. A finished payment is always counted, as a number only.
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
        emails you, which is why the key is stored with your purchase on Stripe. We keep your Stripe customer and payment numbers so your plan works. For a Shop basket, we also keep what was
        in the order and its Stripe reference, without your name or email address, for up to 6 years, so you can download it again. Read
        ${ext('https://stripe.com/privacy', 'Stripe’s privacy policy')}.
      </p>

      <p>
        When you ask for something to start straight away, we record what you bought, the words you agreed to, when, and the
        Stripe payment. We email you about your order, renewals and cancellation using Resend.
      </p>

      <h3>Shop orders and enquiries</h3>
      <p>
        <strong>Made-to-order Shop items:</strong> we keep your email address, name if given, instructions, pictures you upload
        and the finished files. We use them to make and deliver your order.
      </p>
      <p>
        <strong>Project enquiries:</strong> we keep your name, email address, project type, budget and message, with a one-way
        hash of your network address.
      </p>

      <h3>Email updates</h3>
      <p>
        If you choose to leave your email address when downloading a free model, we store that address, where you
        signed up and when, on our Cloudflare storage, and use it only to email you about new free models and tool
        updates. Giving it is optional: the download works without it. You can also turn these
        emails on in your account; they’re off unless you choose them. To stop them, turn them off in your account’s Settings,
        reply to any of our emails or contact us, and we'll delete your address.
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
        Some tools, including 3D Model Converter, Model Splitter, Mobile Poly Budget Checker, PNG to KTX2 Converter and Line
        Studio, load code libraries from the jsDelivr CDN when you open them. Some of these also load fonts from
        Google Fonts. Your browser connects to those services directly, so they receive your IP address and browser
        details in order to send the files. Your own files are not sent to them. Read
        ${ext('https://www.jsdelivr.com/terms/privacy-policy-jsdelivr-net', 'jsDelivr’s privacy policy')} and
        ${ext('https://developers.google.com/fonts/faq/privacy', 'Google Fonts’ privacy information')}.
      </p>

      <h2 id="storage">Browser storage</h2>
      <p>
        ${APP_NAME} keeps some information in your browser’s local storage, session storage and IndexedDB, all of which stay on
        your device. These are not cookies, but UK privacy law covers any technology that stores or reads information on your
        device, so we list everything here. Most entries exist only if you use the feature they belong to.
      </p>
      ${storageTable()}
      <p>
        None of them are used for advertising or to track you on other sites. You can delete all of them at any time by clearing
        this site’s data in your browser settings. If you do, your free exports are not reset, because they’re counted on your account.
      </p>

      <h2 id="extension">Browser extensions</h2>
      <p>
        Our browser extensions work on your own computer. They don’t upload your files. They keep your licence key, your settings
        and how many free runs you’ve used in the browser’s extension storage, which your browser may sync to your other
        computers. When you enter a key, it is sent to our server to check it is valid, and a one-way hash of it is stored there
        so it stays linked to the tool it was bought for. The extensions don’t use analytics, advertising or cookies. Removing an
        extension deletes what it stored on that computer.
      </p>

      <h2 id="cookies">Cookies and similar technologies</h2>
      <p>These are the cookies our own code sets. They’re all needed for the thing they do, and are only set if you use it.</p>
      ${storageTable(COOKIES, 'Cookies')}
      <ul>
        <li><strong>Necessary:</strong> the cookies in this table, and the sign-in, licence, basket and privacy-choice storage above. Cloudflare may also use strictly necessary security cookies to protect the site from abuse, as described in its ${ext('https://www.cloudflare.com/cookie-policy/', 'cookie policy')}.</li>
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
        <li><strong>Advertising</strong> is off unless you allow it. ${APP_NAME} doesn’t show ads, so it has no effect at the moment.</li>
      </ul>
      <p>
        If you switch Analytics off, that choice is saved in this browser. You can change it at any time with
        “Privacy choices” at the bottom of every page, or here:
      </p>
      <p><button type="button" class="btn btn--secondary" data-open-choices>Change privacy choices</button></p>
      <p>
        You can also clear the site’s browser storage, or block it in your browser settings, although signing in
        and licences won’t work without it. If advertising is switched on, visitors in the UK, the European Economic
        Area and Switzerland will also be asked through Google’s consent message.
      </p>

      <h2 id="third-parties">Sub-processors and who else is involved</h2>
      <ul>
        <li><strong>Cloudflare (Workers, KV, D1, R2, Workers AI, Turnstile, Web Analytics):</strong> hosts the site, runs our server code, stores accounts, orders, licence records and packs, checks that you’re a person when you ask for a sign-in link, provides free AI inference, and collects privacy-focused visitor statistics (${ext('https://www.cloudflare.com/privacypolicy/', 'privacy policy')}).</li>
        <li><strong>Google:</strong> tells us your name and email address, if you choose to sign in with Google (${ext('https://policies.google.com/privacy', 'privacy policy')}).</li>
        <li><strong>Stripe:</strong> takes payment for one-time licences, subscriptions, Shop orders and packs, and issues receipts (${ext('https://stripe.com/privacy', 'privacy policy')}).</li>
        <li><strong>OpenAI:</strong> processes image and prompt inputs only when you explicitly run an OpenAI-powered AI feature (such as Pro AI colouring or Robot Lair Sunburst) (${ext('https://openai.com/policies/privacy-policy', 'privacy policy')}).</li>
        <li><strong>Anthropic:</strong> processes image and prompt inputs only when you explicitly run a Claude-powered AI feature (${ext('https://www.anthropic.com/legal/privacy', 'privacy policy')}).</li>
        <li><strong>Meshy:</strong> remakes, rigs and animates a model only when you press “Send to Meshy” in the AI Model Optimiser, or pay to make something in the AI 3D Character Generator (${ext('https://www.meshy.ai/privacy-policy', 'privacy policy')}).</li>
        <li><strong>Resend:</strong> delivers sign-in links, and emails about orders, licence keys and plans (${ext('https://resend.com/legal/privacy-policy', 'privacy policy')}).</li>
        <li><strong>PayPal:</strong> processes optional donations (${ext('https://www.paypal.com/uk/legalhub/privacy-full', 'privacy statement')}).</li>
        <li><strong>jsDelivr</strong> and <strong>Google Fonts</strong>: deliver code libraries and fonts used by some tools.</li>
        <li><strong>Google AdSense</strong>: not used at the moment (see <a href="#advertising">Advertising</a>).</li>
      </ul>
      <p>
        We don’t sell your information. We only share it with these companies, or where the law requires it.
      </p>

      <h2 id="abroad">Information sent outside the UK</h2>
      <p>
        Most of these companies are based in the United States, and may use suppliers in other countries. When we send them your
        information, it’s protected in one of these ways:
      </p>
      <ul>
        <li><strong>The UK Extension to the EU–US Data Privacy Framework</strong>, which the UK government has approved for companies that sign up to it: Cloudflare, Stripe, Resend and Google.</li>
        <li><strong>Standard contract terms approved for the UK</strong> (the EU’s standard contractual clauses with the UK Addendum): OpenAI and Anthropic. Cloudflare and Resend use these too.</li>
        <li><strong>Meshy</strong> gets only the model or pictures you choose to send, never your name, email address or IP address. It may store them in any country, so don’t send it anything personal.</li>
      </ul>
      <p>
        If you pay or donate on Stripe or PayPal, or a tool loads a library or font from jsDelivr or Google Fonts, your browser
        connects to that company directly, and its own privacy policy covers what it does.
      </p>
      <p>For a copy of the protections above, email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>

      <h2 id="legal-bases">Why we’re allowed to use this information</h2>
      <ul>
        <li><strong>Our contract with you:</strong> your account, exports, plans, licences and orders.</li>
        <li><strong>Legal duty:</strong> notices we must send, and tax and refund records.</li>
        <li><strong>Legitimate interests:</strong> preventing abuse, keeping the site secure, answering enquiries, and totals that help us improve it. UK cookie law allows simple statistics like ours if you’re told and can easily switch them off.</li>
        <li><strong>Consent:</strong> email updates, and advertising if we ever show it. You can withdraw it at any time.</li>
      </ul>

      <h2 id="retention">How long information is kept</h2>
      <ul>
        <li><strong>Account, plan and added keys:</strong> until you delete your account. If a free account isn’t used for 24 months, we delete it, after an email warning at least 30 days before. We never do that to an account with a purchase, an active plan or a licence key.</li>
        <li><strong>Sign-in session:</strong> 30 days after it was last extended.</li>
        <li><strong>Email links and sign-in limits:</strong> removed within about a day.</li>
        <li><strong>Export records:</strong> 100 days.</li>
        <li><strong>What you agreed to when you paid, and Shop orders:</strong> 6 years.</li>
        <li><strong>Project enquiries:</strong> 12 months.</li>
        <li><strong>Licence key records:</strong> while the key exists. The same goes for Cloud API keys, including the hashed network address for free ones.</li>
        <li><strong>Email updates list and game listings:</strong> until you ask us to remove them.</li>
        <li><strong>Backups:</strong> up to 30 days.</li>
        <li><strong>Older free-download and first-visit records:</strong> a hashed value with counts or a time. Nothing is added to them any more, and we’ll delete them.</li>
        <li><strong>Daily visitor totals</strong> are kept for about 400 days.</li>
        <li><strong>Tool usage counts</strong> are running totals with no personal information, kept for as long as the site uses them.</li>
        <li><strong>Browser storage</strong> stays until it expires as shown in the table above, or until you clear it.</li>
        <li><strong>Order, payment and donation records</strong> are kept by Stripe and PayPal under their own retention policies.</li>
        <li><strong>Hosting and analytics data</strong> is kept by Cloudflare under its own retention policies.</li>
      </ul>

      <h2 id="deleting">Deleting your account</h2>
      <p>
        You can delete your account on the <a href="/account">Account</a> page. ${PRO_ON_SALE ? 'If Pro will renew, cancel it first. ' : ''}We then delete
        your account, sign-ins, plan, added keys, export records and place on the email list straight away. These stay:
      </p>
      <ul>
        <li>this month’s export count, under a scrambled code of your email address, until the month ends, so free exports can’t be reset</li>
        ${PRO_ON_SALE ? '<li>a used founder place, under a random number</li>' : ''}
        <li>licence keys, which keep working</li>
        <li>records of what you agreed to when you paid, and Shop orders</li>
        <li>payment records at Stripe</li>
        <li>backups, until they expire</li>
      </ul>

      <h2 id="security">Security</h2>
      <p>
        The site is served over HTTPS, so information sent between your browser and the site is encrypted. We keep
        as little as we can, and nothing about the files you export. Payments are
        handled entirely by Stripe and PayPal. No way of sending or storing information online is completely
        secure, but we work to protect the information we handle.
      </p>

      <h2 id="rights">Your rights</h2>
      <p>Depending on your circumstances and the law that applies, you can ask us to:</p>
      <ul>
        <li>give you a copy of the personal information we hold about you</li>
        <li>correct information that is wrong</li>
        <li>delete your information</li>
        <li>limit how we use it</li>
        <li>give you the information you gave us in a file you can take elsewhere: use “Download my data” in your account’s Settings</li>
        <li>withdraw consent, where we rely on consent</li>
      </ul>
      <h3 id="object">Your right to object</h3>
      <p>
        <strong>You can object at any time to anything we do because of our legitimate interests</strong>, such as preventing abuse
        or counting visits. Email us and say what you object to. We’ll stop unless we have a strong legal reason not to. If you
        object to marketing emails, we’ll always stop.
      </p>
      <p>We’ll answer any of these within one month, free of charge.</p>
      <p>
        You can remove everything we keep in your browser yourself by clearing this site’s data. For order details, contact us or
        use <a href="${MY_ORDERS_URL}">Your keys and orders</a>.
      </p>

      ${contactSection()}

      <h2 id="complaints">Complaints</h2>
      <p>
        To complain about how we handle your information, email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> with
        “Privacy complaint” in the subject. We’ll confirm we’ve received it within 30 days, look into it and tell you the result.
        You can also complain to the UK’s data protection regulator, the Information Commissioner’s Office (ICO), at
        ${ext('https://ico.org.uk/make-a-complaint/', 'ico.org.uk/make-a-complaint')} or on 0303 123 1113.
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
