import './sunny-gecko-hero.css';
import {
  registerActiveViewer,
  unregisterActiveViewer,
  disposeObject3D,
} from '../../../shared/utils/webglRegistry.js';

/**
 * Sunny the Gecko preview (poster-first, lazy Three.js, single active WebGL viewer,
 * no animation autoplay, pauses when off-screen or hidden, stopped for reduced motion).
 */
const MODEL_URL = '/hero/sunny-gecko-web.glb?v=20261211';

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function SunnyGeckoHero() {
  const section = document.createElement('section');
  section.className = 'sunny-hero';
  section.dataset.layoutEditable = '';
  section.dataset.layoutId = 'home-hero-visual';
  section.dataset.layoutName = 'Sunny the Gecko';
  section.innerHTML = `
    <div class="sunny-hero__eyebrow">Meet Sunny</div>
    <div class="sunny-hero__stage" data-el="stage">
      <div class="sunny-hero__glow" aria-hidden="true"></div>
      <picture class="sunny-hero__poster" data-el="poster">
        <source srcset="/hero/sunny-poster.webp?v=20261211" type="image/webp">
        <img src="/hero/sunny-poster.webp?v=20261211" width="1240" height="1069" loading="lazy" decoding="async"
          alt="Sunny the gecko, a cartoon lizard in sunglasses, a Hawaiian shirt and red trainers">
      </picture>
      <button type="button" class="sunny-hero__play" data-el="play"><span aria-hidden="true">▶</span> View Sunny in 3D</button>
    </div>
    <p class="sunny-hero__caption">Sunny the Gecko <span>·</span> hover or click to animate</p>
  `;

  const stage = section.querySelector('[data-el="stage"]');
  const poster = section.querySelector('[data-el="poster"]');
  const play = section.querySelector('[data-el="play"]');

  function mount() {
    let unmounted = false;
    let teardownLive = null;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    const showStill = () => {
      stage.classList.remove('is-live');
      stage.dataset.mode = 'poster';
      poster.hidden = false;
      if (webglAvailable()) {
        play.disabled = false;
        play.lastChild.textContent = ' View Sunny in 3D';
        play.hidden = false;
      } else {
        play.hidden = true;
      }
    };
    showStill();

    play.onclick = () => {
      play.disabled = true;
      play.lastChild.textContent = ' Loading 3D…';
      start();
    };

    async function start() {
      let thisDisposed = false;
      let renderer = null;
      let scene = null;
      let dracoLoader = null;
      let frameId = 0;
      let resizeObserver = null;
      let visibilityObserver = null;
      let onVisChange = null;
      let onEnter = null;
      let onLeave = null;

      const teardown = () => {
        if (thisDisposed) return;
        thisDisposed = true;
        unregisterActiveViewer(teardown);
        if (frameId) { cancelAnimationFrame(frameId); frameId = 0; }
        resizeObserver?.disconnect();
        visibilityObserver?.disconnect();
        if (onVisChange) document.removeEventListener('visibilitychange', onVisChange);
        if (onEnter) stage.removeEventListener('pointerenter', onEnter);
        if (onLeave) stage.removeEventListener('pointerleave', onLeave);
        dracoLoader?.dispose();
        if (scene) { disposeObject3D(scene); scene = null; }
        if (renderer) {
          try { renderer.renderLists?.dispose?.(); renderer.dispose(); } catch {}
          renderer.domElement?.remove();
          renderer = null;
        }
        if (teardownLive === teardown) teardownLive = null;
        if (!unmounted) showStill();
      };

      teardownLive = teardown;
      registerActiveViewer(teardown);

      try {
        const [THREE, { GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
          import('three'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/loaders/DRACOLoader.js'),
          import('three/examples/jsm/libs/meshopt_decoder.module.js'),
        ]);
        if (thisDisposed || unmounted) { teardown(); return; }
        if (MeshoptDecoder?.ready) await MeshoptDecoder.ready;
        if (thisDisposed || unmounted) { teardown(); return; }

        scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
        camera.position.set(0, 0.15, 5.3);
        camera.lookAt(0, 0, 0);
        scene.add(new THREE.HemisphereLight(0xe0f4ff, 0x50402a, 2.3));
        const key = new THREE.DirectionalLight(0xffe0aa, 3.2);
        key.position.set(-3, 4, 5);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0x9bd7ce, 2.1);
        rim.position.set(3, 2, -3);
        scene.add(rim);

        const loader = new GLTFLoader();
        dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/');
        loader.setDRACOLoader(dracoLoader);
        loader.setMeshoptDecoder(MeshoptDecoder);

        const gltf = await loader.loadAsync(MODEL_URL);
        if (thisDisposed || unmounted) {
          disposeObject3D(gltf?.scene);
          teardown();
          return;
        }

        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        renderer.domElement.className = 'sunny-hero__canvas';
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); teardown(); });
        stage.append(renderer.domElement);

        const model = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = 2.9 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
        scene.add(model);

        let mixer = null;
        const walk = gltf.animations.find((clip) => /walk/i.test(clip.name)) ?? gltf.animations[0];
        if (walk) {
          mixer = new THREE.AnimationMixer(model);
          mixer.clipAction(walk).play();
          mixer.update(0);
        }

        let inViewport = true;
        let animating = false;
        let previousTime = 0;

        const canRun = () => !thisDisposed && inViewport && !document.hidden && animating && !reduceMotion;
        const tick = (time) => {
          if (!canRun()) { frameId = 0; previousTime = 0; return; }
          frameId = requestAnimationFrame(tick);
          const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
          previousTime = time;
          mixer?.update(delta);
          renderer.render(scene, camera);
        };
        const syncLoop = () => {
          if (canRun()) {
            if (!frameId) { previousTime = 0; frameId = requestAnimationFrame(tick); }
          } else if (frameId) {
            cancelAnimationFrame(frameId);
            frameId = 0;
            previousTime = 0;
          }
        };

        const resize = () => {
          if (thisDisposed || !renderer) return;
          const { width, height } = stage.getBoundingClientRect();
          if (!width || !height) return;
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.render(scene, camera);
        };
        if ('ResizeObserver' in window) {
          resizeObserver = new ResizeObserver(resize);
          resizeObserver.observe(stage);
        }
        resize();

        if ('IntersectionObserver' in window) {
          visibilityObserver = new IntersectionObserver(([entry]) => {
            inViewport = Boolean(entry?.isIntersecting);
            syncLoop();
          }, { threshold: 0.01 });
          visibilityObserver.observe(stage);
        }

        onVisChange = () => syncLoop();
        document.addEventListener('visibilitychange', onVisChange);

        onEnter = () => { if (!reduceMotion) { animating = true; syncLoop(); } };
        onLeave = () => { animating = false; syncLoop(); };
        stage.addEventListener('pointerenter', onEnter);
        stage.addEventListener('pointerleave', onLeave);

        play.hidden = true;
        stage.classList.add('is-live');
        stage.dataset.mode = 'live';
        poster.hidden = true;
        renderer.render(scene, camera);
      } catch (error) {
        if (!thisDisposed) {
          console.warn('Sunny stays still:', error);
          teardown();
        }
      }
    }

    return () => {
      unmounted = true;
      teardownLive?.();
    };
  }

  return { element: section, mount };
}
