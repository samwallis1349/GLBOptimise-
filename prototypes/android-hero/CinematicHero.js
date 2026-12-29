import './cinematic-hero.css';
import { STOPS, TIME } from './choreography.js';

const MODEL = '/prototypes/android-hero/bench-android.glb?v=20261229';
const MODEL_LITE = '/prototypes/android-hero/bench-android-lite.glb?v=20261229'; // the same parts with fewer triangles, for phones
const POSTER = '/prototypes/android-hero/poster.webp?v=20261229';
const POSTER_TALL = '/prototypes/android-hero/poster-tall.webp?v=20261229';

/** Hover tags for parts whose node name is not what you would call them. */
const partTitle = (name) => name.replace(/_[rl]$/, '').replace(/_\d+$/, '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/**
 * The cinematic hero: a robot that comes apart as you scroll and goes back together as you carry on, or scroll back.
 * The section is tall and its stage is position: sticky, so the page keeps its own scrolling throughout.
 * Same contract as BenchHero: { element, mount() -> dispose }.
 */
export function CinematicHero({ toolsHref = '/tools', aboutHref = '/about' } = {}) {
  const hero = document.createElement('section');
  hero.className = 'cine';
  hero.setAttribute('aria-label', 'Asset Bench');
  hero.innerHTML = `
    <div class="cine__stage" data-el="stage">
      <div class="cine__backdrop" aria-hidden="true"></div>
      <p class="cine__name" data-el="name" aria-hidden="true">AssetBench</p>
      <picture><source media="(max-aspect-ratio: 86/100)" srcset="${POSTER_TALL}" /><img class="cine__poster" src="${POSTER}" alt="A graphite and gold humanoid robot standing in a dark studio" fetchpriority="high" decoding="async" /></picture>
      <div class="cine__view" data-el="view"></div>
      <div class="cine__shade" aria-hidden="true" data-el="shade"></div>

      <div class="cine__copy" data-el="copy">
        <h1 class="cine__title"><span>Build</span> <span>bigger</span> <span class="cine__title-hi">worlds.</span></h1>
        <p class="cine__lede">Powerful creative tools for 3D artists, game developers and independent creators.</p>
        <div class="cine__actions">
          <a class="cine__cta" href="${toolsHref}">Explore tools</a>
          <a class="cine__cta cine__cta--quiet" href="${aboutHref}">Discover AssetBench</a>
        </div>
      </div>

      <div class="cine__labels" aria-hidden="true">
        <svg class="cine__leaders">${STOPS.map(() => '<g><path /><circle r="3.5" /></g>').join('')}</svg>
        ${STOPS.map((s) => `<div class="cine__label ${s.side > 0 ? 'is-right' : 'is-left'}"><b>${s.label}</b><span>${s.note}</span></div>`).join('')}
      </div>
      <div class="cine__tag" data-el="tag" aria-hidden="true"></div>

      <div class="cine__end" data-el="end">
        <p>Every tool on one bench.</p>
        <a class="cine__cta" href="${toolsHref}">Explore tools</a>
      </div>
      <p class="cine__hint" data-el="hint"><span>Scroll to disassemble</span><i aria-hidden="true"></i></p>
      <div class="cine__load" data-el="load" aria-hidden="true"><i></i></div>
    </div>`;
  const el = Object.fromEntries([...hero.querySelectorAll('[data-el]')].map((n) => [n.dataset.el, n]));
  const labels = [...hero.querySelectorAll('.cine__label')];
  const leaders = [...hero.querySelectorAll('.cine__leaders g')];

  function mount() {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saving = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType ?? '');
    const abort = new AbortController();
    const { signal } = abort;
    let film = null;
    let trigger = null;
    let timeline = null;
    let gone = false;
    let frame = 0;
    let visible = false;
    let portrait = null;
    let hovered = null;
    let idle = 0;
    let libs = null;

    /** The picture alone, one screen tall: reduced motion, data saver, no WebGL, or a model that would not load. */
    const settle = () => {
      stopFrames();
      trigger?.kill(); timeline?.kill(); film?.dispose();
      trigger = timeline = film = null;
      hero.classList.remove('is-live', 'is-loading');
      hero.classList.add('is-still');
      libs?.ScrollTrigger.refresh();
    };

    /* ---- frames: only while the hero is on screen and the tab is in front ---- */
    let last = 0;
    const point = { x: 0, y: 0 };
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now;
      film.draw(dt);
      placeLabels();
    };
    const startFrames = () => { if (!frame && film && visible && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const stopFrames = () => { cancelAnimationFrame(frame); frame = 0; };

    function placeLabels() {
      const w = el.stage.clientWidth;
      const h = el.stage.clientHeight;
      STOPS.forEach((stop, i) => {
        const { on } = film.state.stops[i];
        const label = labels[i];
        label.style.opacity = on;
        label.style.visibility = leaders[i].style.visibility = on > 0.005 ? 'visible' : 'hidden';
        if (on <= 0.005 || !film.project(stop.part, point)) return;
        const lx = portrait ? w * 0.5 : w * (stop.side > 0 ? 0.68 : 0.32);
        const ly = portrait ? h * 0.76 : h * 0.4;
        label.style.transform = portrait ? `translate(-50%, ${(1 - on) * 14}px)` : `translate(${stop.side > 0 ? '0' : '-100%'}, -50%) translateX(${(1 - on) * 24 * stop.side}px)`;
        label.style.left = `${lx}px`; label.style.top = `${ly}px`;
        const ex = portrait ? lx : lx - stop.side * 14;
        const ey = portrait ? ly - 14 : ly;
        const [path, dot] = leaders[i].children;
        path.setAttribute('d', portrait ? `M${point.x} ${point.y} L${point.x} ${ey - 24} L${ex} ${ey}` : `M${point.x} ${point.y} L${ex - stop.side * 60} ${ey} L${ex} ${ey}`);
        const length = path.getTotalLength();
        path.style.strokeDasharray = length; path.style.strokeDashoffset = length * (1 - on);
        dot.setAttribute('cx', point.x); dot.setAttribute('cy', point.y);
        leaders[i].style.opacity = on;
      });
    }

    function direct() {
      const { gsap, ScrollTrigger } = libs;
      const w = el.stage.clientWidth;
      const h = el.stage.clientHeight;
      film.resize(w, h);
      const tall = w / h < 0.86;
      if (tall === portrait && timeline) return;
      portrait = tall;
      hero.classList.toggle('is-portrait', portrait);
      trigger?.kill(); timeline?.kill();
      gsap.set([el.copy, el.hint, el.shade, el.name, el.end], { clearProps: 'all' });
      timeline = film.buildTimeline(portrait);
      timeline
        .fromTo(el.hint, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.4 }, 0.15)
        .fromTo(el.copy, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -46, duration: 0.8, ease: 'sine.in' }, 0.7)
        .fromTo(el.shade, { opacity: 1 }, { opacity: 0, duration: 0.8 }, 0.8)
        .fromTo(el.name, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1, duration: 0.95, ease: 'sine.out' }, TIME.reveal - 0.25)
        .fromTo(el.end, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'sine.out' }, TIME.reveal + 0.35);
      trigger = ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom bottom', animation: timeline, scrub: 0.9 });
    }

    const start = async () => {
      if (gone || film) return;
      hero.classList.add('is-loading');
      try {
        const [scene, { gsap }, { ScrollTrigger }] = await Promise.all([import('./heroScene.js'), import('gsap'), import('gsap/ScrollTrigger')]);
        if (gone) return;
        gsap.registerPlugin(ScrollTrigger);
        libs = { gsap, ScrollTrigger };
        const phone = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
        const made = await scene.createHeroScene(el.view, { url: phone ? MODEL_LITE : MODEL, phone, onLost: settle, onProgress: (p) => el.load.style.setProperty('--at', p) });
        if (gone) { made.dispose(); return; }
        film = made;
        direct();
        film.draw(0.016);
        hero.classList.remove('is-loading');
        hero.classList.add('is-live');
        api.film = film; api.timeline = () => timeline;
        startFrames();
      } catch (error) {
        console.warn('Cinematic hero: showing the still picture instead.', error);
        if (!gone) settle();
      }
    };

    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) startFrames(); else stopFrames();
    });
    watch.observe(el.stage);
    document.addEventListener('visibilitychange', () => (document.hidden ? stopFrames() : startFrames()), { signal });

    let sized = 0;
    const resized = new ResizeObserver(() => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { if (film) direct(); }); });
    resized.observe(el.stage);

    // a mouse moves the camera a touch and lights the part under it; touch keeps its gestures for scrolling
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      let pending = 0;
      const unhover = () => { if (hovered) libs.gsap.to(hovered, { hover: 0, duration: 0.5, overwrite: 'auto' }); hovered = null; el.tag.classList.remove('is-on'); };
      hero.addEventListener('pointermove', (event) => {
        if (!film) return;
        const box = el.stage.getBoundingClientRect();
        const x = event.clientX - box.left;
        const y = event.clientY - box.top;
        film.pointer.x = (x / box.width) * 2 - 1; film.pointer.y = (y / box.height) * 2 - 1;
        el.tag.style.transform = `translate(${x + 18}px, ${y + 14}px)`;
        if (pending) return;
        pending = setTimeout(() => {
          pending = 0;
          if (!film) return;
          const apart = film.parts.some((p) => p.b > 0.6);
          const part = apart && !event.target.closest('a') ? film.pick(x, y) : null;
          if (part === hovered) return;
          unhover();
          if (!part) return;
          hovered = part;
          el.tag.textContent = partTitle(part.name);
          el.tag.classList.add('is-on');
          libs.gsap.to(part, { hover: 0.8, duration: 0.25, overwrite: 'auto' });
        }, 60);
      }, { signal, passive: true });
      hero.addEventListener('pointerleave', () => { if (film) { film.pointer.x = film.pointer.y = 0; if (hovered) unhover(); } }, { signal });
    }

    if (still || saving) settle();
    else {
      const queue = () => { idle = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 400); };
      if (document.readyState === 'complete') queue(); else addEventListener('load', queue, { once: true, signal });
    }

    return () => {
      gone = true;
      abort.abort(); watch.disconnect(); resized.disconnect(); stopFrames();
      if (window.cancelIdleCallback) cancelIdleCallback(idle); else clearTimeout(idle);
      trigger?.kill(); timeline?.kill(); film?.dispose(); film = null;
    };
  }

  const api = { element: hero, mount };
  return api;
}
