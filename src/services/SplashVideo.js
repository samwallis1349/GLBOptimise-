/**
 * Arrival splash video (18 Dec 2026, user: "put as a splash video on site entry, make HQ. can be exited popup style").
 * Shown once per visitor, on their first page of the site: a muted HQ advert in a popup. Close with ✕, Skip, Esc or a
 * click outside; it closes itself when the video ends. Never in embedded/standalone tool views, never with Save-Data.
 */
/* Off since 22 Dec 2026: the footage shows the old design. With new footage, set this to true and bump SEEN_KEY to v2. */
const SPLASH_ENABLED = false;
const SEEN_KEY = 'ab_splash_v1';
const SRC_HD = '/media/splash/asset-bench-splash-1080p.mp4';
const SRC_SD = '/media/splash/asset-bench-splash-720p.mp4';
const POSTER = '/media/splash/asset-bench-splash-poster.jpg';

export function initSplashVideo() {
  if (!SPLASH_ENABLED || typeof window === 'undefined') return;
  const q = new URLSearchParams(location.search);
  if (q.get('embedded') === '1' || q.has('standalone') || q.get('nosplash') === '1') return;
  if (/^\/(checkout|basket|thanks|admin|api)\b/.test(location.pathname)) return;
  if (navigator.connection?.saveData) return;
  try { if (localStorage.getItem(SEEN_KEY)) return; } catch { return; }
  const open = () => openSplash();
  if (document.readyState === 'complete') setTimeout(open, 600);
  else window.addEventListener('load', () => setTimeout(open, 600), { once: true });
}

export function openSplash() {
  if (document.querySelector('.ab-splash')) return;
  try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* ignore */ }
  const hd = Math.min(window.innerWidth, window.innerHeight * 16 / 9) * (window.devicePixelRatio || 1) > 1400;
  const box = document.createElement('div');
  box.className = 'ab-splash';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Asset Bench introduction video');
  box.innerHTML = `
    <div class="ab-splash__frame">
      <button type="button" class="ab-splash__close" aria-label="Close the video">✕</button>
      <video class="ab-splash__video" src="${hd ? SRC_HD : SRC_SD}" poster="${POSTER}" muted autoplay playsinline preload="auto"></video>
      <div class="ab-splash__bar">
        <i class="ab-splash__progress"></i>
        <button type="button" class="ab-splash__skip">Skip intro ›</button>
      </div>
    </div>`;
  const style = document.createElement('style');
  style.textContent = `
.ab-splash{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:20px;background:rgba(6,6,7,.82);backdrop-filter:blur(6px);animation:abSplashIn .35s ease both}
.ab-splash.is-out{animation:abSplashOut .3s ease both}
.ab-splash__frame{position:relative;width:min(1100px,100%,calc((100vh - 60px) * 16 / 9));aspect-ratio:16/9;border-radius:18px;overflow:hidden;background:#0a0a0b;
 box-shadow:0 0 0 1px rgba(212,166,64,.55),0 30px 90px rgba(0,0,0,.7),0 0 60px rgba(212,166,64,.18)}
.ab-splash__video{display:block;width:100%;height:100%;object-fit:cover}
.ab-splash__close{position:absolute;top:10px;right:10px;z-index:2;width:38px;height:38px;border-radius:50%;border:1px solid rgba(212,166,64,.6);background:rgba(10,10,11,.8);color:#f2ede1;font-size:17px;cursor:pointer}
.ab-splash__close:hover,.ab-splash__skip:hover{background:#d4a640;color:#14110a}
.ab-splash__bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:flex-end;padding:10px 12px;background:linear-gradient(transparent,rgba(0,0,0,.55))}
.ab-splash__progress{position:absolute;left:0;bottom:0;height:3px;width:0;background:linear-gradient(90deg,#f3d58b,#c9962f)}
.ab-splash__skip{border:1px solid rgba(212,166,64,.6);background:rgba(10,10,11,.8);color:#f2ede1;border-radius:999px;padding:6px 14px;font:600 13px/1 inherit;cursor:pointer}
@keyframes abSplashIn{from{opacity:0}to{opacity:1}}@keyframes abSplashOut{to{opacity:0}}
@media (prefers-reduced-motion:reduce){.ab-splash,.ab-splash.is-out{animation:none}}`;
  box.prepend(style);
  document.body.append(box);
  const video = box.querySelector('video');
  const prevFocus = document.activeElement;
  const close = () => {
    if (box.classList.contains('is-out')) return;
    box.classList.add('is-out');
    document.removeEventListener('keydown', onKey);
    try { video.pause(); } catch { /* ignore */ }
    setTimeout(() => { box.remove(); prevFocus?.focus?.(); }, 300);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.querySelector('.ab-splash__close').addEventListener('click', close);
  box.querySelector('.ab-splash__skip').addEventListener('click', close);
  video.addEventListener('ended', () => setTimeout(close, 400));
  video.addEventListener('timeupdate', () => { box.querySelector('.ab-splash__progress').style.width = `${(video.currentTime / (video.duration || 1)) * 100}%`; });
  video.addEventListener('error', close); // a video that can't play never blocks the site
  video.play?.().catch(() => { video.controls = true; }); // autoplay refused: show the controls instead
  box.querySelector('.ab-splash__close').focus({ preventScroll: true });
}
