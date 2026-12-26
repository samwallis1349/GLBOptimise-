import { CONSENT } from '../../../shared/config/buyWords.js';
import { consentBoxHtml } from '../../../shared/components/consentBox.js';
import * as THREE from 'three';
import { worldBox } from './bounds.js';
import { icon } from './icons.js';
import { assessCharacterReadiness } from '../../../shared/glb/characterReadiness.ts';
import {
  PipelineError,
  buildMixamoPack,
  fetchPipelineInfo,
  getSavedPass,
  passStatus,
  runMeshyPipeline,
  runMode,
  savePass,
  tokenForRun,
  canRefund,
  refundRun,
} from '../../../shared/services/meshyPipeline.js';

/**
 * AI help for the Asset Arranger (23 Dec 2026, user picked "4 and 6"):
 *
 *  4. identifyAssets(): on import, AI looks at each library thumbnail and says what it is and how tall that kind of
 *     thing is in real life (worker/api/asset-identify). suggestScale() says how much to scale a model that's far off
 *     (a 40 m chair, a 2 cm house); index.js applies it to the library model and every copy in the scene, with Undo
 *     on the card.
 *  6. checkCharacter() runs the Character readiness check (shared with the AI Game-Ready Optimiser) on each model;
 *     openReadinessDialog() offers the fix: a free T-/A-pose for rigged characters in the wrong pose, and for
 *     unrigged ones "Send to Meshy" (the £2 premium pipeline, or included runs), or the free Mixamo route.
 */

// ---------------------------------------------------------------- 4. name & real-world size

/** Asks the Worker about up to 8 models at a time; returns Map(asset.id -> answer). Never throws. */
export async function identifyAssets(assets) {
  const out = new Map();
  const items = assets
    .filter((a) => a.thumbnail)
    .map((a) => {
      const size = worldBox(a.template, true).getSize(new THREE.Vector3());
      return { id: String(a.id), image: a.thumbnail, filename: a.filename, size: [size.x, size.y, size.z] };
    });
  for (let i = 0; i < items.length; i += 8) {
    try {
      const r = await fetch('/api/ai/asset-identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.slice(i, i + 8) }),
      });
      if (!r.ok) continue;
      const j = await r.json();
      for (const item of j.items || []) out.set(Number(item.id), item);
    } catch {
      /* offline or not set up: models keep their file names and sizes */
    }
  }
  return out;
}

/**
 * The factor that brings a model to its real-world height, or 1 to leave it. Only acts when the AI is fairly sure and
 * the model is well off (under 40% or over 250% of real size); ground, terrain and very flat things are left alone.
 */
export function suggestScale(asset, answer) {
  if (!answer || !(answer.heightM > 0) || answer.category === 'terrain' || answer.confidence < 0.5) return 1;
  const size = worldBox(asset.template, true).getSize(new THREE.Vector3());
  if (!(size.y > 1e-6)) return 1;
  const ratio = answer.heightM / size.y;
  if (ratio > 0.4 && ratio < 2.5) return 1;
  return ratio;
}

export const formatMetres = (m) => (m >= 10 ? `${Math.round(m)} m` : m >= 1 ? `${m.toFixed(1)} m` : m >= 0.1 ? `${Math.round(m * 100)} cm` : `${(m * 100).toFixed(1)} cm`);

// ---------------------------------------------------------------- 6. character readiness

/** Runs the readiness check; `humanoid` (from the AI) counts an unrigged figure as a character. */
export function checkCharacter(asset, humanoid = false) {
  try {
    return assessCharacterReadiness(asset.template, { forceCharacter: humanoid });
  } catch (error) {
    console.warn('[Arranger] readiness', error);
    return null;
  }
}

/** The card badge for a character that isn't ready, or '' (props and ready characters get none). */
export function readinessBadge(asset) {
  const r = asset.readiness;
  if (!r || r.kind !== 'character' || r.gameReady) return '';
  const label = r.rigged && r.humanoidRig ? 'Fix pose' : 'Needs rig';
  return `<button class="aa-ready-badge" type="button" data-ready title="${r.verdict.replace(/"/g, '&quot;')}">${icon('walk')}${label}</button>`;
}

const STATE_CLASS = { ok: 'is-ok', warn: 'is-warn', bad: 'is-bad' };
const T_POSE_PROMPT =
  'full body, T-pose, arms straight out to the sides at shoulder height, palms down, legs straight and slightly apart, facing the camera, standing upright, neutral expression, no props in the hands';

/**
 * The readiness dialog. ctx: { container, escape, toast, onRepose(target) -> Promise, onRigged(rigged, anims) -> Promise }
 * Returns a close function.
 */
export function openReadinessDialog(asset, ctx) {
  const r = asset.readiness;
  const esc = ctx.escape;
  const riggedHumanoid = r.rigged && r.humanoidRig;
  const needsRig = !riggedHumanoid;
  const overlay = document.createElement('div');
  overlay.className = 'aa-ready-overlay';
  overlay.innerHTML = `
    <div class="aa-ready-dialog" role="dialog" aria-modal="true" aria-labelledby="aa-ready-title">
      <header class="aa-ready-head">
        <div>
          <h2 id="aa-ready-title">Character readiness</h2>
          <p>${esc(asset.name)}</p>
        </div>
        <button class="aa-icon-btn" type="button" data-close aria-label="Close">${icon('x')}</button>
      </header>
      <p class="aa-ready-verdict">${esc(r.verdict)}</p>
      <dl class="aa-ready-checks">
        ${r.checks.map((c) => `<dt>${esc(c.label)}</dt><dd><span class="aa-ready-pill ${STATE_CLASS[c.state]}">${esc(c.value)}</span>${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</dd>`).join('')}
      </dl>
      ${riggedHumanoid ? `
        <section class="aa-ready-section">
          <p>Free, in your browser: turns the arms and makes that the rest pose. Every copy in the scene updates; its clips keep working.</p>
          <div class="aa-ready-row">
            <button class="aa-ready-btn aa-ready-btn--main" type="button" data-repose="T">${icon('walk')}<span>Fix to T-pose</span></button>
            ${r.pose !== 'A' ? '<button class="aa-ready-btn" type="button" data-repose="A"><span>A-pose instead</span></button>' : ''}
          </div>
        </section>` : ''}
      ${needsRig ? `
        ${r.route === 'regenerate' ? `
          <section class="aa-ready-section">
            <p><b>Arms down by the sides:</b> auto-riggers fuse them to the body. Best: tick "Remake in T-pose" below, or make it again with this in your prompt:</p>
            <code class="aa-ready-prompt">${esc(T_POSE_PROMPT)}</code>
          </section>` : ''}
        <section class="aa-ready-section aa-ready-meshy" data-meshy>
          <p class="aa-ready-muted">Checking the premium pipeline…</p>
        </section>
        <section class="aa-ready-section">
          <p><b>Free route, Mixamo:</b> download the pack, upload it at mixamo.com (free Adobe account), place the chin, wrist, elbow, knee and groin markers, then download as FBX (With Skin, T-pose) and drop it back here.</p>
          <div class="aa-ready-row">
            <button class="aa-ready-btn" type="button" data-mixamo>${icon('download')}<span>Mixamo pack (.zip)</span></button>
            <a class="aa-ready-btn" href="https://www.mixamo.com/" target="_blank" rel="noopener noreferrer"><span>Open Mixamo</span></a>
          </div>
        </section>` : ''}
      <p class="aa-ready-status" data-status hidden></p>
    </div>`;
  ctx.container.appendChild(overlay);
  const q = (sel) => overlay.querySelector(sel);
  const status = q('[data-status]');
  const say = (text, kind = '') => {
    status.hidden = !text;
    status.textContent = text || '';
    status.className = `aa-ready-status ${kind}`;
  };
  let busy = false;
  let abort = null;
  const close = () => {
    abort?.abort();
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && !busy) close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && !busy) close();
  });
  q('[data-close]').addEventListener('click', () => (busy ? abort?.abort() : close()));

  overlay.querySelectorAll('[data-repose]').forEach((button) =>
    button.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      say('Posing…');
      try {
        await ctx.onRepose(button.dataset.repose);
        close();
      } catch (error) {
        say(error.message || String(error), 'is-error');
      } finally {
        busy = false;
      }
    }),
  );

  q('[data-mixamo]')?.addEventListener('click', async () => {
    try {
      const base = asset.filename.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_') || 'character';
      const blob = await buildMixamoPack(asset.template, base);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}_for_mixamo.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (error) {
      say(`Could not make the pack: ${error.message || error}`, 'is-error');
    }
  });

  // premium pipeline: Send to Meshy
  const meshy = q('[data-meshy]');
  if (meshy) {
    (async () => {
      const info = await fetchPipelineInfo();
      let savedPaid = false;
      const saved = getSavedPass();
      if (saved) {
        const st = await passStatus(saved).catch(() => 'paid');
        savedPaid = st === 'paid';
        if (!savedPaid && st !== 'pending') savePass(null);
      }
      if (!overlay.isConnected) return;
      if (!info || !info.configured) {
        meshy.innerHTML = '<p class="aa-ready-muted">Premium pipeline (Meshy) isn’t available right now. The free route below still works.</p>';
        return;
      }
      const price = `£${(info.price / 100).toFixed(info.price % 100 ? 2 : 0)}`;
      const remake = !r.rigged && (r.route === 'regenerate' || r.pose === 'other');
      const slots = Object.entries(info.slots);
      meshy.innerHTML = `
        <p><b>Premium pipeline</b> <span class="aa-ready-muted">· ${price} a run, powered by Meshy</span></p>
        <label class="aa-ready-check"><input type="checkbox" data-remake ${remake ? 'checked' : ''}> Remake in T-pose <small>Meshy rebuilds it from 3 pictures, arms out</small></label>
        <p class="aa-ready-muted">Rig + walk & run included. Animations (up to ${info.maxAnims}):</p>
        <div class="aa-ready-chips">${slots.map(([k, label]) => `<button type="button" class="aa-ready-chip${k === 'idle' ? ' is-on' : ''}" data-slot="${k}" aria-pressed="${k === 'idle'}">${esc(label)}</button>`).join('')}</div>
        <label class="aa-ready-height">Character height <input type="number" step="0.05" min="0.3" max="3" value="${(r.heightM >= 0.3 && r.heightM <= 3 ? r.heightM : 1.8).toFixed(2)}" data-height> m</label>
        <div data-send-consent hidden>${consentBoxHtml(`${price} in total, once. It doesn’t renew. ${CONSENT.run}`)}</div>
        <button class="aa-ready-send" type="button" data-send>${icon('cloud')}<span data-send-label></span></button>
        <p class="aa-ready-muted" data-send-note></p>
        <button class="aa-ready-btn" type="button" data-run-refund hidden><span>Refund my ${price} instead</span></button>
        <ul class="aa-ready-steps" data-steps hidden></ul>`;
      const label = meshy.querySelector('[data-send-label]');
      const note = meshy.querySelector('[data-send-note]');
      const sendConsent = meshy.querySelector('[data-send-consent]');
      const refundBtn = meshy.querySelector('[data-run-refund]');
      const refreshLabel = () => {
        const mode = runMode(info, savedPaid);
        sendConsent.hidden = mode !== 'pay';
        refundBtn.hidden = true;
        if (mode === 'paid') canRefund(getSavedPass()).then((yes) => { refundBtn.hidden = !yes; });
        label.textContent = {
          owner: 'Send to Meshy · free (owner)',
          included: `Send to Meshy · included (${info.included?.left} of ${info.included?.perMonth} left)`,
          paid: 'Send to Meshy · paid run ready',
          pay: `Send to Meshy · ${price}`,
        }[mode];
        note.textContent = mode === 'pay'
          ? `One payment of ${price} covers everything ticked. Payment opens in a new tab; if Meshy can't rig it, use the run again or have your ${price} back.`
          : mode === 'included' ? "Included with your licence. If Meshy can't rig it, the run isn't counted." : '';
      };
      refreshLabel();
      meshy.querySelectorAll('[data-slot]').forEach((chip) =>
        chip.addEventListener('click', () => {
          const on = !chip.classList.contains('is-on');
          if (on && meshy.querySelectorAll('[data-slot].is-on').length >= info.maxAnims) return;
          chip.classList.toggle('is-on', on);
          chip.setAttribute('aria-pressed', String(on));
        }),
      );
      const stepsList = meshy.querySelector('[data-steps]');
      const showSteps = (steps) => {
        stepsList.hidden = !steps.length;
        stepsList.innerHTML = steps
          .map((st) => `<li class="is-${st.status}"><span></span>${esc(st.label)}${st.status === 'running' && st.progress ? ` · ${st.progress}%` : ''}${st.note ? `<small>${esc(st.note)}</small>` : ''}</li>`)
          .join('');
      };
      const send = meshy.querySelector('[data-send]');
      refundBtn.addEventListener('click', async () => {
        if (busy) return;
        refundBtn.disabled = true;
        try {
          await refundRun(getSavedPass());
          savedPaid = false;
          refreshLabel();
          say(`Your ${price} is on its way back to your card. It usually takes 5 to 10 days.`);
        } catch (error) { say(error.message || String(error), 'is-error'); }
        refundBtn.disabled = false;
      });
      send.addEventListener('click', async () => {
        if (busy) return;
        const consent = sendConsent.querySelector('[data-consent]').checked;
        if (runMode(info, savedPaid) === 'pay' && !consent) { say('Please tick the box first, so your run can start straight away.', 'is-error'); return; }
        busy = true;
        abort = new AbortController();
        send.disabled = true;
        say('');
        try {
          const token = await tokenForRun(info, {
            savedPassPaid: savedPaid,
            consent,
            signal: abort.signal,
            onCheckout: (url) => {
              label.textContent = 'Waiting for payment…';
              say('');
              status.hidden = false;
              status.className = 'aa-ready-status';
              status.innerHTML = `Finish paying in the Stripe tab; this starts by itself. <a href="${url}" target="_blank" rel="noopener noreferrer">Open the payment page</a>`;
            },
          });
          label.textContent = 'Sending to Meshy…';
          say('Rigging takes 1 to 3 minutes; a remake 3 to 5 more. You can keep arranging meanwhile, but leave this open.');
          const height = Number(meshy.querySelector('[data-height]').value) || 1.8;
          const anims = [...meshy.querySelectorAll('[data-slot].is-on')].map((c) => c.dataset.slot);
          let triangles = 0;
          asset.template.traverse((o) => {
            if (o.isMesh) triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
          });
          const res = await runMeshyPipeline(asset.template, {
            token,
            heightM: Math.min(3, Math.max(0.3, height)),
            triangles,
            remake: meshy.querySelector('[data-remake]').checked,
            remesh: 0,
            anims,
            signal: abort.signal,
            onProgress: showSteps,
          });
          label.textContent = 'Loading the rigged model…';
          await ctx.onRigged(res.rigged, res.animations);
          busy = false;
          close();
        } catch (error) {
          if (error instanceof PipelineError && error.steps) showSteps(error.steps);
          if (!(error instanceof PipelineError && error.code === 'cancelled')) say(error.message || String(error), 'is-error');
          savedPaid = Boolean(getSavedPass());
          if (savedPaid) {
            const st = await passStatus(getSavedPass()).catch(() => 'paid');
            savedPaid = st === 'paid';
          }
          const fresh = await fetchPipelineInfo();
          if (fresh) Object.assign(info, fresh);
          refreshLabel();
        } finally {
          busy = false;
          abort = null;
          send.disabled = false;
        }
      });
    })();
  }
  return close;
}
