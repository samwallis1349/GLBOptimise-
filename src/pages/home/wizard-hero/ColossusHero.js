import './colossus-hero.css';
import {
  registerActiveViewer,
  unregisterActiveViewer,
  disposeObject3D,
} from '../../../shared/utils/webglRegistry.js';

/**
 * Homepage free rigged model showcase: The Director.
 *
 * Performance rules:
 *  - Shows a static WebP poster (loading="lazy", below the fold) + "View in 3D" button.
 *  - NEVER loads Three.js or GLB on page load; loads dynamically on click.
 *  - Registers with webglRegistry so at most ONE WebGL viewer is active site-wide.
 *  - Animations do NOT autoplay: starts paused on frame 0, animates on click or hover,
 *    pauses when off-screen or tab is hidden, and stays stopped for prefers-reduced-motion.
 */
const MODEL_URL = '/hero/director-walker.glb?v=20261211';
const DOWNLOAD_URL = '/hero/director-walker.glb';
const DOWNLOAD_NAME = 'assetbench-director.glb';
const DOWNLOAD_NOTE = 'Download is the full rigged character: 1.1 MB · 15k triangles · Rigged + 10 Mixamo animations · Mobile-ready · Free to use';
const SPIN_SPEED = 0.32;
const CYCLE_INTERVAL_SEC = 4.2;

const ANIM_LABELS = {
  Walking: 'Walk',
  Running: 'Run',
  RunFast: 'Sprint',
  Run_02: 'Dash',
  Roundhouse_Kick: 'Kick',
  Walk_Turn_Left: 'Turn L',
  Walk_Turn_Right: 'Turn R',
  Sit_and_Drink: 'Drink',
  Sit_Cross_Legged: 'Sit',
  Walk_to_Sit: 'Sit Down',
};

function applyGoldCoat(THREE, model, { coat = [0.88, 0.66, 0.24], neck = 0.855 } = {}) {
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry.computeBoundingBox();
    const { min, max } = obj.geometry.boundingBox;
    const neckY = min.y + (max.y - min.y) * neck;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const coated = mats.map((m) => {
      const mat = m.clone();
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.coatColour = { value: new THREE.Color(...coat) };
        sh.uniforms.neckY = { value: neckY };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vBindY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindY = position.y;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 coatColour;\nuniform float neckY;\nvarying float vBindY;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float coatLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float coatSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float coatK = (1.0 - smoothstep(0.16, 0.30, coatLum)) * (1.0 - smoothstep(0.10, 0.22, coatSat)) * (1.0 - smoothstep(neckY - 0.02, neckY + 0.02, vBindY));
            diffuseColor.rgb = mix(diffuseColor.rgb, coatColour * (0.45 + coatLum * 3.2), coatK);`,
          );
      };
      mat.customProgramCacheKey = () => 'gold-coat';
      mat.roughness = Math.min(mat.roughness ?? 1, 0.55);
      mat.needsUpdate = true;
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? coated : coated[0];
  });
}

function pinHips(clip) {
  const t = clip.tracks.find((k) => /Hips\.position$/.test(k.name));
  if (!t) return;
  for (let i = 0; i < t.values.length; i += 3) {
    t.values[i] = 0;
    t.values[i + 2] = 0;
  }
}

function formatClipLabel(name) {
  return ANIM_LABELS[name] || String(name || 'Clip').replace(/_/g, ' ');
}

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    const opts = { failIfMajorPerformanceCaveat: false };
    return Boolean(canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts));
  } catch {
    return false;
  }
}

export function ColossusHero() {
  const section = document.createElement('section');
  section.className = 'colossus-hero';
  section.dataset.layoutEditable = '';
  section.dataset.layoutId = 'home-hero-visual';
  section.dataset.layoutName = 'Neon Cube Companion';
  section.innerHTML = `
    <div class="colossus-hero__eyebrow">Free rigged &amp; animated model</div>
    <div class="colossus-hero__stage" data-el="stage">
      <picture class="colossus-hero__poster" data-el="poster">
        <img src="/hero/poster.webp?v=20261211" width="927" height="800" loading="lazy" decoding="async"
          alt="The Director, a free rigged and animated 3D character from Asset Bench">
      </picture>
      <div class="colossus-hero__anims" data-el="anims" hidden aria-label="Character animations"></div>
      <button type="button" class="colossus-hero__play" data-el="play"><span aria-hidden="true">▶</span> View in 3D</button>
    </div>
    <p class="colossus-hero__caption">The Director <span>·</span> 10 animations (<b data-el="clip-name">Walk</b>) <span>·</span> click View in 3D to inspect</p>
    <p class="colossus-hero__proof">Shrunk for web &amp; mobile with our own tools: <b>36.5 MB → 1.1 MB</b>, <b>309k → 15k triangles</b>, <b>10 animations</b> kept. <a href="/optimise-glb">Try it on yours →</a></p>
    <form class="colossus-hero__download" id="free-model" data-el="download">
      <input type="email" name="email" placeholder="Email for more free models (optional)" autocomplete="email" aria-label="Email address, optional">
      <button type="submit" class="btn btn--secondary">Download free GLB ↓</button>
      <span class="colossus-hero__download-note">${DOWNLOAD_NOTE}</span>
    </form>
  `;

  const form = section.querySelector('[data-el="download"]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = form.email.value.trim();
    if (email) {
      fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, source: 'neon-cube-download' }),
        keepalive: true,
      }).catch(() => {});
      form.email.value = '';
      form.email.placeholder = "Thanks, you're on the list";
    }
    const link = document.createElement('a');
    link.href = DOWNLOAD_URL;
    link.download = DOWNLOAD_NAME;
    document.body.append(link);
    link.click();
    link.remove();
  });

  const stage = section.querySelector('[data-el="stage"]');
  const poster = section.querySelector('[data-el="poster"]');
  const play = section.querySelector('[data-el="play"]');
  const animsBar = section.querySelector('[data-el="anims"]');
  const clipNameEl = section.querySelector('[data-el="clip-name"]');

  function mount() {
    let unmounted = false;
    let teardownLive = null;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    const showStill = () => {
      stage.classList.remove('is-live');
      stage.dataset.mode = 'poster';
      poster.hidden = false;
      animsBar.hidden = true;
      if (webglAvailable()) {
        play.disabled = false;
        play.lastChild.textContent = ' View in 3D';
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
        if (frameId) {
          cancelAnimationFrame(frameId);
          frameId = 0;
        }
        resizeObserver?.disconnect();
        visibilityObserver?.disconnect();
        if (onVisChange) document.removeEventListener('visibilitychange', onVisChange);
        if (onEnter) stage.removeEventListener('pointerenter', onEnter);
        if (onLeave) stage.removeEventListener('pointerleave', onLeave);
        dracoLoader?.dispose();
        if (scene) {
          disposeObject3D(scene);
          scene = null;
        }
        if (renderer) {
          try {
            renderer.renderLists?.dispose?.();
            renderer.dispose();
          } catch { /* ignore */ }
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
        camera.position.set(0, 0.12, 4.9);
        camera.lookAt(0, 0, 0);
        scene.add(new THREE.HemisphereLight(0xf3eadc, 0x283246, 1.35));
        const key = new THREE.DirectionalLight(0xffe0aa, 2.0);
        key.position.set(-3, 4, 5);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0x66b8ff, 1.5);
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

        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.98;
        renderer.domElement.className = 'colossus-hero__canvas';
        renderer.domElement.setAttribute('aria-hidden', 'true');
        renderer.domElement.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          teardown();
        });
        stage.append(renderer.domElement);

        applyGoldCoat(THREE, gltf.scene);
        gltf.scene.traverse((node) => {
          if (node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => { if (m.metalness !== undefined) m.metalness = Math.min(m.metalness, 0.3); });
          }
          if (node.isSkinnedMesh) node.frustumCulled = false;
        });

        const model = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = 2.25 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -center.y * scale + 0.28, -center.z * scale);
        const turntable = new THREE.Group();
        turntable.add(model);
        scene.add(turntable);

        const clips = Array.isArray(gltf.animations) ? [...gltf.animations] : [];
        clips.forEach(pinHips);
        const preferredOrder = ['Walking', 'Running', 'Roundhouse_Kick', 'Walk_Turn_Left', 'Walk_Turn_Right', 'RunFast', 'Run_02', 'Sit_and_Drink', 'Sit_Cross_Legged', 'Walk_to_Sit'];
        clips.sort((a, b) => {
          const ia = preferredOrder.indexOf(a.name);
          const ib = preferredOrder.indexOf(b.name);
          return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });

        let mixer = null;
        let currentClipIndex = 0;
        let currentAction = null;
        let cycleElapsed = 0;
        let autoCycle = false;
        // Animations start paused on frame 0 (no autoplay); hover or click starts them.
        let animating = false;
        let animPinned = false;
        let inViewport = true;
        let previousTime = 0;

        const canRun = () => !thisDisposed && inViewport && !document.hidden && animating;

        const tick = (time) => {
          if (!canRun()) {
            frameId = 0;
            previousTime = 0;
            return;
          }
          frameId = requestAnimationFrame(tick);
          const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
          previousTime = time;
          if (mixer) {
            mixer.update(delta);
            if (autoCycle && clips.length > 1) {
              cycleElapsed += delta;
              if (cycleElapsed >= CYCLE_INTERVAL_SEC) {
                playClipAt((currentClipIndex + 1) % clips.length, 0.4);
              }
            }
          }
          if (dragX === null) turntable.rotation.y += delta * SPIN_SPEED;
          renderer.render(scene, camera);
        };

        const syncLoop = () => {
          if (canRun()) {
            if (!frameId) {
              previousTime = 0;
              frameId = requestAnimationFrame(tick);
            }
          } else if (frameId) {
            cancelAnimationFrame(frameId);
            frameId = 0;
            previousTime = 0;
          }
        };

        const playClipAt = (index, crossfadeSec = 0.35) => {
          if (!mixer || !clips.length) return;
          currentClipIndex = ((index % clips.length) + clips.length) % clips.length;
          const clip = clips[currentClipIndex];
          const nextAction = mixer.clipAction(clip);
          nextAction.reset();
          nextAction.setLoop(THREE.LoopRepeat, Infinity);
          nextAction.play();
          if (currentAction && currentAction !== nextAction) {
            currentAction.crossFadeTo(nextAction, crossfadeSec, false);
          }
          currentAction = nextAction;
          cycleElapsed = 0;
          mixer.update(0);

          const label = formatClipLabel(clip.name);
          if (clipNameEl) clipNameEl.textContent = label;
          if (animsBar) {
            animsBar.querySelectorAll('[data-clip-idx]').forEach((btn) => {
              btn.setAttribute('aria-pressed', String(Number(btn.dataset.clipIdx) === currentClipIndex));
            });
            const cycleBtn = animsBar.querySelector('[data-cycle-toggle]');
            if (cycleBtn) {
              cycleBtn.setAttribute('aria-pressed', String(animating));
              cycleBtn.textContent = animating ? '⏸ Pause' : '▶ Play';
            }
          }
          renderer.render(scene, camera);
        };

        if (clips.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          if (animsBar) {
            animsBar.innerHTML = `
              <button type="button" class="colossus-hero__anim-btn colossus-hero__anim-btn--cycle" data-cycle-toggle aria-pressed="false">▶ Play</button>
              ${clips.map((clip, idx) => `<button type="button" class="colossus-hero__anim-btn" data-clip-idx="${idx}" aria-pressed="${idx === 0}">${formatClipLabel(clip.name)}</button>`).join('')}
            `;
            animsBar.hidden = false;
            animsBar.querySelectorAll('[data-clip-idx]').forEach((btn) => {
              btn.addEventListener('click', () => {
                autoCycle = false;
                animating = !reduceMotion;
                animPinned = animating;
                playClipAt(Number(btn.dataset.clipIdx), 0.3);
                syncLoop();
              });
            });
            animsBar.querySelector('[data-cycle-toggle]')?.addEventListener('click', () => {
              animating = !animating;
              animPinned = animating;
              autoCycle = animating;
              playClipAt(currentClipIndex, 0.1);
              syncLoop();
            });
          }
          playClipAt(0, 0);
        }

        let dragX = null;
        const canvas = renderer.domElement;
        canvas.style.touchAction = 'none';
        canvas.addEventListener('pointerdown', (event) => {
          dragX = event.clientX;
          canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener('pointermove', (event) => {
          if (dragX === null) return;
          turntable.rotation.y += (event.clientX - dragX) * 0.01;
          dragX = event.clientX;
          if (!frameId) renderer.render(scene, camera);
        });
        const release = () => { dragX = null; };
        canvas.addEventListener('pointerup', release);
        canvas.addEventListener('pointercancel', release);

        onEnter = () => {
          if (reduceMotion || animPinned) return;
          animating = true;
          const cycleBtn = animsBar?.querySelector('[data-cycle-toggle]');
          if (cycleBtn) { cycleBtn.setAttribute('aria-pressed', 'true'); cycleBtn.textContent = '⏸ Pause'; }
          syncLoop();
        };
        onLeave = () => {
          if (animPinned) return;
          animating = false;
          const cycleBtn = animsBar?.querySelector('[data-cycle-toggle]');
          if (cycleBtn) { cycleBtn.setAttribute('aria-pressed', 'false'); cycleBtn.textContent = '▶ Play'; }
          syncLoop();
        };
        stage.addEventListener('pointerenter', onEnter);
        stage.addEventListener('pointerleave', onLeave);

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

        play.hidden = true;
        stage.classList.add('is-live');
        stage.dataset.mode = 'live';
        poster.hidden = true;
        renderer.render(scene, camera);
      } catch (error) {
        if (!thisDisposed) {
          console.warn('Hero character stays still:', error);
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
