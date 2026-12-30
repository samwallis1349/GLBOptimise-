import '../bench-hero/bench-hero.css';
import './home-hero.css';
import { TOOLS } from '../../../shared/config/tools.js';
import { iconSvg } from '../../../shared/utils/icons.js';
import { registerActiveViewer, unregisterActiveViewer } from '../../../shared/utils/webglRegistry.js';
import { baseMarkup, wireBase } from '../bench-hero/BenchHero.js';
import { getToolById } from '../../../shared/config/tools.js';
import { STAGE } from './pipeline.js';

const LIVE_STATUSES = new Set(['available', 'beta']);
const V = '?v=20261229d';
const MODEL = `/hero/cinematic/benchbot-hero.glb${V}`;
const RETOPO = `/hero/cinematic/benchbot-retopo.glb${V}`;
const REST = 6000; // out of sight this long (ms) and the 3D gives its memory back; it returns with the hero
const WIDE = '(min-width: 901px)'; // bench-hero.css puts the copy beside the stage above this

const number = new Intl.NumberFormat('en-GB');
/**
 * The production order of a game character, and the tools here that do each job. best: the second that shows the
 * stage at its clearest; note: what is happening, with figures counted from the models on screen.
 */
const STAGES = [
  { name: 'Model', best: 3.2, note: (f) => `<b>${f.parts}</b> parts, each its own mesh`, tools: ['model-splitter', 'glb-builder'] },
  { name: 'Retopo', best: 3.2, note: (f) => `<b>${f.before}</b> triangles down to <b>${f.after}</b>`, tools: ['retopolab', 'reduce-polys'] },
  { name: 'Texture', best: 3.0, note: () => 'PBR materials on every part', tools: ['texture-rewrapper', 'pack-pbr'] },
  { name: 'Rig', best: 3.0, note: () => 'Check the bones and weights', tools: ['rig-inspector', 'character-workshop'] },
  { name: 'Animate', best: 3.0, note: () => 'Put any move on your rig', tools: ['fbx-retarget-animation', 'animation-inspector'] },
  { name: 'Export', best: 2.4, note: () => 'Compressed, ready for the engine', tools: ['optimise-glb', 'convert-files'] },
];
const END = STAGES.length * STAGE;
const PAUSE = '<path d="M8 5v14M16 5v14"/>';
const PLAY = '<path d="m8 5 11 7-11 7Z"/>';

/**
 * The home page hero: BenchBot taken through the real production order, on the bench hero's own grid so it takes
 * exactly the same room. The film plays by itself; scrolling moves it on or back, and the rail or a stage button holds it.
 * @param {{ onAbout: (liveCount: number) => void }} options
 * @returns {{ element: HTMLElement, mount: () => () => void }}
 */
export function HomeHero({ onAbout }) {
  const liveCount = TOOLS.filter((t) => LIVE_STATUSES.has(t.status)).length;
  const shortcut = navigator.platform?.includes('Mac') ? '⌘K' : 'Ctrl K';
  const hero = document.createElement('section');
  hero.className = 'bench-hero cine-home';
  hero.dataset.layoutEditable = '';
  hero.dataset.layoutId = 'home-hero';
  hero.dataset.layoutName = 'Hero';
  hero.setAttribute('data-layout-lock-children', '');
  hero.innerHTML = `
    <div class="container bench-hero__grid">
      <div class="bench-hero__head">
        <h1 class="bench-hero__title"><span>Build bigger</span> <span class="bench-hero__title-hi">worlds.</span><span class="visually-hidden"> Asset Bench: browser tools and isometric art for game-ready assets</span></h1>
        <p class="bench-hero__lede">${liveCount} browser tools that take a model from raw mesh to game engine: retopo, texture, rig, animate and export.</p>
      </div>

      <div class="bench-hero__stage cine-home__stage" data-el="stage">
        <picture><source media="(max-width: 900px)" srcset="/hero/cinematic/benchbot-poster-small.webp${V}" /><img class="cine-home__poster" src="/hero/cinematic/benchbot-poster.webp${V}" width="1100" height="1100" alt="BenchBot, the Asset Bench robot" fetchpriority="high" decoding="async" /></picture>
        <div class="cine-home__view" data-el="view"></div>
        <div class="cine-home__shade" aria-hidden="true"></div>
      </div>

      <div class="bench-hero__actions">
        <a class="btn btn--primary bench-hero__cta" href="/tools">Explore tools <span aria-hidden="true">→</span></a>
        <button type="button" class="bench-hero__search" aria-label="Search Asset Bench tools">
          ${iconSvg('search')}<span>What do you need to do?</span><kbd>${shortcut}</kbd>
        </button>
      </div>

      <div class="bench-hero__console" data-el="console" hidden>
        <div class="cine-home__transport">
          <label class="bench-hero__rail">
            <span class="visually-hidden">Move through the pipeline</span>
            <input type="range" min="0" max="1000" value="0" step="1" data-el="rail" />
          </label>
          <button type="button" class="cine-home__play" data-el="play" aria-label="Pause"><svg viewBox="0 0 24 24" aria-hidden="true">${PAUSE}</svg></button>
        </div>
        <div class="bench-hero__specimens" role="group" aria-label="Pipeline stages">
          ${STAGES.map((v, i) => `<button type="button" data-view="${i}" aria-pressed="${i === 0}">${v.name}</button>`).join('')}
        </div>
        <p class="bench-hero__stats" data-el="stats"></p>
      </div>
    </div>

    ${baseMarkup(liveCount)}`;
  wireBase(hero, { liveCount, onAbout });

  const el = Object.fromEntries([...hero.querySelectorAll('[data-el]')].map((n) => [n.dataset.el, n]));
  const buttons = [...hero.querySelectorAll('[data-view]')];

  function mount() {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saving = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType ?? '');
    const abort = new AbortController();
    const { signal } = abort;
    let film = null;
    let timeline = null;
    let gone = false;
    let starting = false;
    let visible = false;
    let seen = false;
    let frame = 0;
    let idle = 0;
    let last = 0;
    let at = 0; // where the film is, in timeline seconds
    let goal = 0; // where it is heading
    let playing = true;
    let wait = 0; // seconds to hold the finished robot before the film starts, or starts again
    let stage = -1;
    let facts = {};
    let rest = 0;

    const stopFrames = () => { cancelAnimationFrame(frame); frame = 0; };
    const startFrames = () => { if (!frame && film && visible && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } };

    /** Hand the stage back to the picture: another viewer opened, the context was lost, or the model would not load. */
    const stop = () => {
      stopFrames();
      unregisterActiveViewer(stop);
      timeline?.kill(); film?.dispose();
      timeline = film = null;
      el.stage.classList.remove('is-live', 'is-loading');
      el.console.hidden = true;
    };

    function tick(now) {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now;
      if (playing) {
        if (wait > 0) wait -= dt;
        else if (goal < END) { goal = Math.min(END, goal + dt); if (goal === END) wait = 1.6; }
        else if (at === END) at = goal = 0; // the first and last frames are the same
      }
      if (at !== goal) {
        const most = dt * Math.max(5, Math.abs(goal - at) * 2.5); // a jump to another stage still plays the steps between
        const step = (goal - at) * (1 - Math.exp(-dt * 12));
        at += Math.max(-most, Math.min(most, step));
        if (Math.abs(goal - at) < 0.002) at = goal;
        timeline.time(at);
        paint();
      }
      film.draw(dt);
    }

    function paint() {
      const part = at / END;
      if (!el.rail.matches(':active')) el.rail.value = String(Math.round(part * 1000));
      el.rail.style.setProperty('--at', `${part * 100}%`);
      const now = Math.min(STAGES.length - 1, Math.floor(at / STAGE));
      if (now === stage) return;
      stage = now;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === now)));
      el.rail.setAttribute('aria-valuetext', STAGES[now].name);
      el.stats.innerHTML = `<span>${STAGES[now].note(facts)}</span>${STAGES[now].tools.map(getToolById).filter(Boolean).map((t) => `<a href="${t.route}">${t.name}</a>`).join('')}`;
    }

    const play = (on) => {
      playing = on;
      el.play.setAttribute('aria-label', on ? 'Pause' : 'Play');
      el.play.firstElementChild.innerHTML = on ? PAUSE : PLAY;
    };

    /** Fit the film to the stage. Beside the copy the robot stands over the rail; stacked, it has the stage to itself. */
    function direct() {
      const box = el.stage.getBoundingClientRect();
      const rail = el.console.getBoundingClientRect();
      const wide = matchMedia(WIDE).matches;
      const room = wide ? (rail.top - box.top) / box.height : 1; // the part of the stage above the rail
      const width = wide ? Math.min(box.width, box.height * 1.16) : box.width;
      const left = wide ? rail.left + rail.width / 2 - box.left - width / 2 : 0;
      Object.assign(el.view.style, { left: `${left}px`, width: `${width}px` });
      film.resize(width, box.height);
      Object.assign(film.frame, { y: (1 - room) * 0.5, dist: 0.97 / room });
    }

    const toGoal = (t) => { goal = Math.max(0, Math.min(END, t)); };
    /** While it plays, scrolling down moves the film on and scrolling up runs it back. */
    let scrolled = scrollY;
    const onScroll = () => {
      const by = scrollY - scrolled;
      scrolled = scrollY;
      if (!film || !visible || !playing || !by) return;
      if (by > 0) wait = 0;
      toGoal(goal + by * 0.006);
    };

    const start = async () => {
      if (gone || film || starting) return;
      starting = true;
      el.stage.classList.add('is-loading');
      try {
        const { createBenchBotScene } = await import('./benchbotScene.js');
        if (gone) return;
        const phone = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
        const made = await createBenchBotScene(el.view, { url: MODEL, retopoUrl: RETOPO, phone, onLost: stop });
        if (gone) { made.dispose(); return; }
        film = made;
        registerActiveViewer(stop); // one WebGL viewer at a time across the site
        direct();
        timeline = film.buildPipelineTimeline();
        facts = { ...film.facts, before: number.format(film.facts.before), after: number.format(film.facts.after) };
        timeline.time(0.001).time(at);
        wait = at === 0 ? 1.8 : 0;
        stage = -1;
        paint();
        el.console.hidden = false;
        film.draw(0.016);
        el.stage.classList.add('is-live');
        startFrames();
        if (!visible) doze(); // scrolled past while it was loading
      } catch (error) {
        console.warn('Home hero: showing the still picture instead.', error);
        stop();
      } finally {
        starting = false;
        el.stage.classList.remove('is-loading');
      }
    };

    el.rail.addEventListener('input', () => { play(false); toGoal((Number(el.rail.value) / 1000) * END); }, { signal });
    buttons.forEach((b, i) => b.addEventListener('click', () => { play(false); toGoal(i * STAGE + STAGES[i].best); }, { signal }));
    el.play.addEventListener('click', () => { play(!playing); wait = 0; }, { signal });
    addEventListener('scroll', onScroll, { passive: true, signal });
    const doze = () => { clearTimeout(rest); rest = setTimeout(stop, REST); };
    const wake = () => {
      clearTimeout(rest);
      if (seen && !film && !still && !saving) start(); // it rested, or another viewer took over
      else startFrames();
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopFrames(); doze(); } else if (visible) wake(); }, { signal });

    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) { wake(); seen = true; } else { stopFrames(); doze(); }
    });
    watch.observe(el.stage);
    let sized = 0;
    const resized = new ResizeObserver(() => { cancelAnimationFrame(sized); sized = requestAnimationFrame(() => { if (film) direct(); }); });
    resized.observe(el.stage);

    // a mouse moves the camera a touch; touch keeps its gestures for scrolling
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      hero.addEventListener('pointermove', (event) => {
        if (!film) return;
        const box = el.stage.getBoundingClientRect();
        film.pointer.x = ((event.clientX - box.left) / box.width) * 2 - 1;
        film.pointer.y = Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1);
      }, { signal, passive: true });
      hero.addEventListener('pointerleave', () => { if (film) film.pointer.x = film.pointer.y = 0; }, { signal });
    }

    // Picture first. The 3D follows once the page is idle, or on the first touch for people saving data.
    if (!still) {
      const queue = () => { idle = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 900); };
      if (saving) el.stage.addEventListener('pointerdown', start, { once: true, signal });
      else if (document.readyState === 'complete') queue();
      else addEventListener('load', queue, { once: true, signal });
    }
    if (import.meta.env.DEV) window.__homeHero = { get film() { return film; }, get at() { return at; }, seek(t) { play(false); at = goal = t; timeline.time(t); paint(); } }; // for scripts/cinematic-hero

    return () => {
      gone = true;
      clearTimeout(rest);
      abort.abort(); watch.disconnect(); resized.disconnect(); cancelAnimationFrame(sized);
      if (window.cancelIdleCallback) cancelIdleCallback(idle); else clearTimeout(idle);
      stop();
    };
  }

  return { element: hero, mount };
}
