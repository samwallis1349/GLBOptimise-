import '../shared/components/signIn.css';
import { Header } from '../shared/components/Header.js';
import { ShareBanner } from '../shared/components/ShareBanner.js';
import { Footer } from '../shared/components/Footer.js';
import { TrialBanner } from '../shared/components/TrialBanner.js';
import { SITE_NOTICE } from '../shared/config/siteNotice.js';
import { registerRoutes, setRouteContainer, startRouter } from './router.js';
import { routes, notFound } from './routes.js';
import { cleanupStaleSessions } from '../shared/storage/sessionCleanup.js';
import { revalidateStoredLicense } from '../services/LicenseService.js';
import { initTrial } from '../services/TrialService.js';
import { initLayoutEditor } from '../editor/LayoutEditor.js';
import { initCommandPalette } from '../shared/effects/CommandPalette.js';
import { initPromoBot } from '../shared/effects/PromoBot.js';
import { initConsentBanner } from '../shared/components/ConsentBanner.js';
import { initTripoLinks } from '../services/TripoLinks.js';
import { initUpdateNotice } from '../shared/components/UpdateNotice.js';
import { initAllToolsPopup } from '../shared/components/AllToolsPopup.js';
import { initSiteInfoPopup } from '../shared/components/SiteInfoPopup.js';
import { initToolWidgetListener, isWidgetWindowMode } from '../shared/components/ToolWidget.js';
import { initAnalytics } from '../services/AnalyticsService.js';
import { initUses } from '../services/UsesService.js';
import { installDownloadGate } from '../services/DownloadGate.js';
import { initSplashVideo } from '../services/SplashVideo.js';
import { initCardLight } from '../shared/effects/CardLight.js';
import { initSitePulse } from '../services/SitePulseBus.js';
// LowUsesNudge.js kept for now; see installDownloadGate below.

/** Mounts the whole Asset Bench app (header, routed page content, footer) into rootEl. */
export function App(rootEl) {
  rootEl.innerHTML = '';
  const widgetWindow = isWidgetWindowMode();
  if (!widgetWindow) {
    rootEl.appendChild(Header());
  }

  const main = document.createElement('main');
  main.id = 'page-root';
  rootEl.appendChild(main);

  if (!widgetWindow) {
    // 16 Nov review: the share prompt sits just above the footer, not as a third bar under the menu.
    rootEl.appendChild(ShareBanner());
    rootEl.appendChild(Footer());
  }

  setRouteContainer(main);
  registerRoutes(routes, { notFound });
  startRouter();

  if (widgetWindow) {
    initTripoLinks();
    // Enforce license revalidation & download gating in Desktop Widget windows too (closes ?widget=1 bypass).
    revalidateStoredLicense().catch(() => {});
    installDownloadGate();
    initUses();
    return;
  }

  // 18 Dec 2026: HQ arrival splash video, once per visitor, closable (services/SplashVideo.js)
  initSplashVideo();

  // Live website activity bus feeding the Backroom Orb Data Model (cross-tab via BroadcastChannel).
  initSitePulse();

  // The light that follows the pointer along a card's edge (styles/forge.css)
  initCardLight();

  // Privacy choices: the notice explains default-on analytics and the simple
  // opt-out; AnalyticsService respects any saved opt-out.
  initConsentBanner();
  initAnalytics();

  // Tells open tabs when a newer build is live, without reloading them.
  initUpdateNotice();

  cleanupStaleSessions().catch(() => {
    /* best-effort cleanup — never block app startup on it */
  });

  revalidateStoredLicense().catch(() => {
    /* best-effort — never block app startup on it */
  });

  // F8 visual layout editor — lives outside the router's DOM so it
  // survives navigation; invisible until the user presses F8.
  initLayoutEditor();

  // Ctrl/Cmd+K tool finder — same pattern: mounted once, outside the
  // router's DOM, reachable from any page.
  initCommandPalette();

  // Tripo buttons: still reach Tripo when an ad blocker stops the affiliate link (services/TripoLinks.js).
  initTripoLinks();

  // Desktop widget popout controller — attaches compact tool widget to browser and closes popup when homepage closes.
  initToolWidgetListener();

  // Permanent right-side scroll-following overview popup (thumbnail + concise summary of what Asset Bench does).
  initSiteInfoPopup();

  // The banner and Bench Bot quote the free downloads, so they wait for the counts. initUses() never rejects.
  if (SITE_NOTICE) {
    const notice = document.createElement('div');
    notice.className = 'trial-banner site-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = SITE_NOTICE;
    rootEl.prepend(notice);
  }

  // The visitor record /api/trial keeps is still what /api/stats counts new visitors by (no longer a time limit).
  initTrial();
  // Free downloads per tool (3 since 20 Nov; was 10) (14 Nov 2026, replacing the 4-day trial): each download spends one, and a tool with
  // none left shows the pricing block (services/UsesService.js, services/DownloadGate.js).
  installDownloadGate();
  // Seasonal Black Friday / Christmas 2-sided popup removed 21 Dec 2026 per owner request.
  // installLowUsesNudge() retired 20 Nov: with 3 free downloads the "Saved!" toast (services/DownloadGate.js) says how many are left after every one.
  initUses().then(() => {
    const notice = rootEl.querySelector('.site-notice');
    if (notice) notice.after(TrialBanner());
    else rootEl.prepend(TrialBanner());
    // Bench Bot tool-finder / promo helper — floating, same mount-once pattern.
    initPromoBot();
    // Small bottom-left All Access nudge pop-up (hidden for unlocked users & on /pricing).
    initAllToolsPopup();
  });
}
