import './bench-hero.css';
import { TOOLS } from '../../../shared/config/tools.js';
import { COFFEE_CHECKOUT_URL, COFFEE_PRICE_LABEL, isUnlocked } from '../../../shared/config/billing.js';
import { FREE_ALLOWANCES, SALE, PRO_ON_SALE } from '../../../shared/config/pricing.js';
import { iconSvg } from '../../../shared/utils/icons.js';
import { openCommandPalette } from '../../../shared/effects/CommandPalette.js';
import { openExtensionsModal, EXTENSION_ICON } from '../../../shared/components/ExtensionsModal.js';
import { openPopoutPreviewModal } from '../../../shared/components/ToolWidget.js';
import { registerActiveViewer, unregisterActiveViewer } from '../../../shared/utils/webglRegistry.js';

const LIVE_STATUSES = new Set(['available', 'beta']);

/** Our own shop and mascot models. Their figures are read from the file once it has loaded, never typed in here. */
const SPECIMENS = [
  { id: 'benchbot', name: 'BenchBot', url: '/vault/models/opt/benchbot-optimised.glb?v=20261213', clip: 'Idle', turn: -0.35 },
  { id: 'knight', name: 'Brass Knight', url: '/vault/models/opt/brass-knight.glb', turn: -0.3 },
  { id: 'drone', name: 'Drone', url: '/vault/models/opt/futuristic-drone.glb', turn: 0.5 },
  { id: 'shield', name: 'Shield', url: '/vault/models/opt/gilded-guardian-shield.glb', turn: 0.2 },
];

const number = new Intl.NumberFormat('en-GB');

/** The strip along the foot of the hero: what it costs, and the side doors. Shared with the cinematic hero. */
export const baseMarkup = (liveCount) => `
    <div class="bench-hero__base">
      <div class="container bench-hero__facts">
        <p><b>${FREE_ALLOWANCES.exportsPerMonth} free exports</b><span>a month from any tool, no card</span></p>
        <p><b>${SALE.pass} for 7 days</b><span>unlimited exports, doesn’t renew</span></p>
        ${isUnlocked()
          ? `<p><b>All ${liveCount} tools</b><span>unlocked on this device</span></p>`
          : !PRO_ON_SALE ? '<a href="/pricing"><b>See plans</b><span>free, or the 7-day pass <i aria-hidden="true">→</i></span></a>' : `<a href="/pricing"><b>Pro, ${SALE.month} a month</b><span>unlimited, renews until you cancel <i aria-hidden="true">→</i></span></a>`}
        <nav class="bench-hero__links" aria-label="More from Asset Bench">
          <button type="button" data-what-is>${iconSvg('info')}What is Asset Bench?</button>
          <button type="button" data-free-model>${iconSvg('package-open')}Free 3D model</button>
          <button type="button" data-popout-preview>${iconSvg('popout')}Desktop widgets</button>
          <button type="button" data-extensions>${EXTENSION_ICON}Browser extensions</button>
          <a href="${COFFEE_CHECKOUT_URL}" target="_blank" rel="noopener" title="Support Asset Bench with a ${COFFEE_PRICE_LABEL} coffee">${iconSvg('heart')}Buy dev a coffee, ${COFFEE_PRICE_LABEL}</a>
        </nav>
      </div>
    </div>`;

/** The search box and the strip's buttons. */
export function wireBase(hero, { liveCount, onAbout }) {
  hero.querySelector('.bench-hero__search').addEventListener('click', () => openCommandPalette());
  hero.querySelector('[data-what-is]').addEventListener('click', () => onAbout(liveCount));
  hero.querySelector('[data-popout-preview]').addEventListener('click', () => openPopoutPreviewModal());
  hero.querySelector('[data-extensions]').addEventListener('click', () => openExtensionsModal());
  hero.querySelector('[data-free-model]').addEventListener('click', () => {
    const form = document.getElementById('free-model');
    form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form?.querySelector('input')?.focus({ preventScroll: true });
  });
}

/**
 * The top of the home page: what Asset Bench does, shown rather than told. The model on the right is live; the rail
 * under it moves the line between raw wireframe and finished surface.
 * @param {{ onAbout: (liveCount: number) => void }} options
 * @returns {{ element: HTMLElement, mount: () => () => void }}
 */
export function BenchHero({ onAbout }) {
  const liveCount = TOOLS.filter((t) => LIVE_STATUSES.has(t.status)).length;
  const shortcut = navigator.platform?.includes('Mac') ? '⌘K' : 'Ctrl K';
  const hero = document.createElement('section');
  hero.className = 'bench-hero';
  hero.dataset.layoutEditable = '';
  hero.dataset.layoutId = 'home-hero';
  hero.dataset.layoutName = 'Hero';
  hero.setAttribute('data-layout-lock-children', '');
  hero.innerHTML = `
    <div class="bench-hero__light" aria-hidden="true"></div>
    <div class="container bench-hero__grid">
      <div class="bench-hero__head">
        <h1 class="bench-hero__title"><span>Raw mesh in.</span> <span class="bench-hero__title-hi">Game-ready out.</span><span class="visually-hidden"> Asset Bench: browser tools and isometric art for game-ready assets</span></h1>
        <p class="bench-hero__lede">${liveCount} browser tools that optimise, rig, convert and finish 3D and 2D game assets. They run on your device.</p>
      </div>

      <div class="bench-hero__stage" data-el="stage">
        <img class="bench-hero__poster" src="/hero/bench-poster.webp?v=20261222" width="900" height="900" alt="BenchBot, the Asset Bench robot, half wireframe and half finished model" fetchpriority="high" decoding="async" />
        <span class="bench-hero__tag bench-hero__tag--raw" aria-hidden="true">Wireframe</span>
        <span class="bench-hero__tag bench-hero__tag--done" aria-hidden="true">Finished</span>
      </div>

      <div class="bench-hero__actions">
        <a class="btn btn--primary bench-hero__cta" href="/optimise-glb">Optimise a model <span aria-hidden="true">→</span></a>
        <button type="button" class="bench-hero__search" aria-label="Search Asset Bench tools">
          ${iconSvg('search')}<span>What do you need to do?</span><kbd>${shortcut}</kbd>
        </button>
      </div>

      <div class="bench-hero__console" data-el="console" hidden>
        <label class="bench-hero__rail">
          <span class="visually-hidden">Slide between wireframe and finished model</span>
          <input type="range" min="0" max="100" value="50" step="1" data-el="split" />
        </label>
        <div class="bench-hero__specimens" role="group" aria-label="Choose a model">
          ${SPECIMENS.map((s, i) => `<button type="button" data-specimen="${i}" aria-pressed="${i === 0}">${s.name}</button>`).join('')}
        </div>
        <p class="bench-hero__stats" data-el="stats" aria-live="polite"></p>
      </div>
    </div>

    ${baseMarkup(liveCount)}`;

  wireBase(hero, { liveCount, onAbout });

  const stage = hero.querySelector('[data-el="stage"]');
  const panel = hero.querySelector('[data-el="console"]');
  const rail = hero.querySelector('[data-el="split"]');
  const stats = hero.querySelector('[data-el="stats"]');
  const buttons = [...hero.querySelectorAll('[data-specimen]')];

  const paintRail = (value) => {
    rail.style.setProperty('--at', `${value}%`);
    stage.style.setProperty('--cut', String(value / 100));
  };

  function mount() {
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let bench = null;
    let gone = false;
    let starting = false;
    let current = 0;

    const stop = () => {
      const running = bench;
      bench = null;
      unregisterActiveViewer(stop);
      running?.dispose();
      stage.classList.remove('is-live');
      panel.hidden = true;
    };

    const pick = async (index) => {
      if (!bench) return;
      stage.classList.add('is-loading');
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
      try {
        const info = await bench.show(SPECIMENS[index]);
        if (!info || gone) return;
        current = index;
        const size = `${(info.bytes / 1048576).toFixed(2)} MB`;
        stats.innerHTML = [[number.format(info.triangles), 'triangles'], [number.format(info.vertices), 'vertices'], [size, 'GLB'], ...(info.animations ? [[info.animations, 'animations']] : [])]
          .map(([value, label]) => `<span><b>${value}</b> ${label}</span>`).join('');
      } catch {
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === current)));
        stats.textContent = "That model didn't load. Try another one.";
      } finally {
        stage.classList.remove('is-loading');
      }
    };

    const start = async () => {
      if (gone || bench || starting) return;
      starting = true;
      try {
        const { createBenchScene } = await import('./benchScene.js');
        if (gone) return;
        bench = await createBenchScene(stage, {
          reduceMotion,
          onLost: stop,
          onSplit: (v) => { const pc = Math.round(v * 1000) / 10; rail.value = String(Math.round(pc)); paintRail(pc); },
        });
        if (gone) { stop(); return; }
        // one WebGL viewer at a time across the site: opening another one hands this stage back to its poster
        registerActiveViewer(stop);
        await pick(current);
        if (!bench) return;
        panel.hidden = false;
        stage.classList.add('is-live');
      } catch {
        stop(); // no WebGL: the poster is the hero
      } finally {
        starting = false;
      }
    };

    rail.oninput = () => { const v = Number(rail.value); paintRail(v); bench?.setSplit(v / 100); };
    buttons.forEach((b, i) => { b.onclick = () => pick(i); });
    paintRail(50);

    // Poster first. The 3D follows once the page is idle, or on the first touch for people saving data.
    const saving = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType ?? '');
    let idle = 0;
    const queue = () => { idle = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 900); };
    if (saving) stage.addEventListener('pointerdown', start, { once: true });
    else if (document.readyState === 'complete') queue();
    else addEventListener('load', queue, { once: true });

    // Back in view after another viewer took over: pick the bench up again.
    const back = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !bench && !saving && stage.dataset.seen) start(); stage.dataset.seen = '1'; }, { threshold: 0.4 });
    back.observe(stage);

    return () => {
      gone = true;
      removeEventListener('load', queue);
      if (window.cancelIdleCallback) cancelIdleCallback(idle); else clearTimeout(idle);
      back.disconnect();
      stop();
    };
  }

  return { element: hero, mount };
}
