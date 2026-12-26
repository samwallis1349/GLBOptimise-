import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ArrowRight, Check, Copy, Download, ExternalLink, Loader2, PersonStanding, RotateCcw, Upload, Wand2, X } from 'lucide-react';
import type { CharacterReadiness, CheckState } from '../shared/glb/characterReadiness';
import {
  AutoRigError,
  buildMixamoPack,
  canRefund,
  collectRun,
  fetchAutoRigInfo,
  getSavedJob,
  getSavedPass,
  getStoredLicenceKey,
  passStatus,
  pipelineCost,
  pipelinePayload,
  refundRun,
  runMeshyPipeline,
  saveJob,
  savePass,
  startCheckout,
  waitForPayment,
  type AutoRigInfo,
  type AutoRigProgress,
  type PipelineResult,
  type PipelineStep,
} from '../shared/services/autoRigClient';
import type { LoadedAsset } from '../types/optimiser';
import { CONSENT } from '../../../src/shared/config/buyWords.js';

/**
 * "Character readiness" (user, 23 Dec 2026): a model isn't game-ready unless it's rigged and in a T-pose.
 * Shows what the check found and the next step for this model:
 *   rigged, wrong pose      -> free T-pose / A-pose fix in the browser (re-binds the skin)
 *   unrigged, arms out      -> auto-rig through the site's Worker (Pro AI credits), else the free Mixamo route
 *   unrigged, arms down     -> regenerate in a T-pose (prompt to copy), or try anyway
 * plus face-forward, real-world height and stand-on-the-ground fixes.
 */

export type ReadinessFix =
  | { kind: 'repose'; target: 'T' | 'A'; straightenLegs: boolean }
  | { kind: 'face-forward' }
  | { kind: 'height'; metres: number }
  | { kind: 'ground' };

interface Props {
  asset: LoadedAsset;
  readiness: CharacterReadiness;
  forceCharacter: boolean;
  onForceCharacter: (v: boolean) => void;
  /** runs a fix on a copy of the model and swaps it in; resolves with a short note for the toast */
  onFix: (fix: ReadinessFix) => Promise<void>;
  canUndo: boolean;
  onUndo: () => void;
  /** a rigged GLB (and any animation GLBs) from the auto-rigger */
  onAutoRigged: (rigged: ArrayBuffer, animations: { label: string; bytes: ArrayBuffer }[]) => Promise<void>;
  /** files dropped back in after Mixamo: the optimiser's normal loader */
  onLoadFiles: (files: File[]) => void;
  onChainToTool: (toolId: string) => void;
  showToast: (msg: string) => void;
}

const PILL: Record<CheckState, string> = {
  ok: 'bg-[var(--ab-ok-bg)] border-[var(--ab-ok-border)] text-[var(--ab-ok-ink)]',
  warn: 'bg-[var(--ab-warn-bg)] border-[var(--ab-warn-border)] text-[var(--ab-warn-ink)]',
  bad: 'bg-[var(--ab-err-bg)] border-[var(--ab-err-border)] text-[var(--ab-err-ink)]',
};

const T_POSE_PROMPT =
  'full body, T-pose, arms straight out to the sides at shoulder height, palms down, legs straight and slightly apart, facing the camera, standing upright, neutral expression, no props in the hands';

const PHASE_LABEL: Record<AutoRigProgress['phase'], string> = {
  starting: 'Sending to Meshy',
  working: 'Working on Meshy',
  downloading: 'Downloading the results',
  done: 'Done',
};
/** Rough pounds per Meshy credit (about $20 for 1,000 on Meshy's Pro plan); only to show a ballpark next to credits */
const PENCE_PER_CREDIT = 1.6;
const pence = (credits: number) => {
  const p = credits * PENCE_PER_CREDIT;
  return p >= 100 ? `≈ £${(p / 100).toFixed(2)}` : `≈ ${Math.round(p)}p`;
};
const REMESH_CHOICES = [0, 10000, 30000, 50000];

function StepRow({ step, showCost }: { step: PipelineStep; showCost: boolean }) {
  const icon =
    step.status === 'done' ? (
      <Check className="w-3 h-3 text-[var(--ab-ok-ink)]" />
    ) : step.status === 'running' ? (
      <Loader2 className="w-3 h-3 animate-spin text-[var(--ab-hi)]" />
    ) : step.status === 'failed' || step.status === 'skipped' ? (
      <X className="w-3 h-3 text-[var(--ab-err-ink)]" />
    ) : (
      <span className="w-3 h-3 inline-block rounded-full border border-[var(--ab-border-strong)]" />
    );
  return (
    <li className="flex items-start gap-2 text-[11px]">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="flex-1 min-w-0 text-[var(--ab-ink-2)]">
        {step.label}
        {step.status === 'running' && step.progress > 0 ? ` · ${step.progress}%` : ''}
        {step.note ? <span className="block text-[var(--ab-ink-muted)]">{step.note}</span> : null}
      </span>
      <span className="font-mono tabular-nums text-[var(--ab-ink-muted)]">
        {step.status === 'skipped' || step.status === 'failed' ? 'not done' : showCost ? step.cost : ''}
      </span>
    </li>
  );
}

export function CharacterReadinessCard(props: Props) {
  const { asset, readiness: r } = props;
  const [busy, setBusy] = useState<string | null>(null);
  const [straightenLegs, setStraightenLegs] = useState(false);
  const [heightInput, setHeightInput] = useState('1.80');
  const [rigInfo, setRigInfo] = useState<AutoRigInfo | null | undefined>(undefined);
  const [licence, setLicence] = useState<string | null>(null);
  const [rigProgress, setRigProgress] = useState<AutoRigProgress | null>(null);
  const [pipeRemake, setPipeRemake] = useState(false);
  const [pipeRemesh, setPipeRemesh] = useState(0);
  const [pipeAnims, setPipeAnims] = useState<string[]>(['idle']);
  const [showPipeline, setShowPipeline] = useState(false);
  const [lastRun, setLastRun] = useState<{ steps: PipelineStep[]; spent: number | null } | null>(null);
  const [paidPass, setPaidPass] = useState<string | null>(null); // a paid run not used yet
  const [waitingRun, setWaitingRun] = useState(() => !!getSavedJob()); // a run started earlier whose result isn't loaded yet
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null); // waiting for payment in this Stripe tab
  const [rigError, setRigError] = useState<string | null>(null);
  const [showMixamo, setShowMixamo] = useState(false);
  const [agreed, setAgreed] = useState(false); // the "start straight away" tick a £2 payment needs
  const [refundable, setRefundable] = useState(false); // the last paid run failed
  const abortRef = useRef<AbortController | null>(null);
  const keepRunRef = useRef(false); // the next model is the pipeline's own result: keep its run summary showing
  const fileRef = useRef<HTMLInputElement>(null);

  const needsRig = r.kind === 'character' && (!r.rigged || !r.humanoidRig);
  const pipelineOpen = needsRig || showPipeline || !!lastRun || waitingRun;

  useEffect(() => {
    if (!pipelineOpen) return;
    const ac = new AbortController();
    fetchAutoRigInfo(licence, ac.signal).then(setRigInfo);
    return () => ac.abort();
  }, [pipelineOpen, licence]);

  useEffect(() => {
    // the licence can be entered on the site (or in another tab) at any time: read it again for each model and on focus
    const read = () => setLicence(getStoredLicenceKey());
    read();
    window.addEventListener('focus', read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener('focus', read);
      window.removeEventListener('storage', read);
    };
  }, [asset.id]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // a run paid for earlier (before a reload, or given back after a failed run) is still there to use
  useEffect(() => {
    if (!pipelineOpen) return;
    const saved = getSavedPass();
    if (!saved) return;
    passStatus(saved)
      .then((st) => {
        if (st === 'paid') setPaidPass(saved);
        else if (st === 'missing' || st === 'refunded') savePass(null);
        if (st === 'paid') canRefund(saved).then(setRefundable);
        setWaitingRun(!!getSavedJob());
      })
      .catch(() => {});
  }, [pipelineOpen]);

  useEffect(() => {
    // a height suggestion that fits the model: its own height when that is realistic, else a typical adult
    setHeightInput(r.heightM >= 0.3 && r.heightM <= 3.2 ? r.heightM.toFixed(2) : '1.80');
    setRigError(null);
    setRigProgress(null);
    if (!keepRunRef.current) setLastRun(null);
    keepRunRef.current = false;
    // remake in a T-pose is ticked for the models auto-riggers can't separate the arms of
    setPipeRemake(!r.rigged && (r.route === 'regenerate' || r.pose === 'other'));
    setPipeRemesh(0);
  }, [asset.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      props.showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const heightM = () => {
    const v = Number(heightInput);
    return Number.isFinite(v) && v >= 0.3 && v <= 3 ? v : 1.8;
  };

  /** Runs the pipeline with a paid pass or the owner's key. */
  const runWith = async (token: string, body: Blob, ac: AbortController) => {
    const res = await runMeshyPipeline(body, {
      token,
      heightM: heightM(),
      triangles: asset.stats.triangles,
      remake: pipeRemake,
      remesh: pipeRemesh,
      anims: pipeAnims,
      signal: ac.signal,
      onProgress: setRigProgress,
    });
    await useResult(res, token);
  };

  const useResult = async (res: PipelineResult, token: string) => {
    if (!rigInfo?.owner && token === licence) fetchAutoRigInfo(licence).then((info) => info && setRigInfo(info)); // one included run fewer
    setLastRun({ steps: res.steps, spent: res.spent });
    keepRunRef.current = true;
    await props.onAutoRigged(res.rigged, res.animations);
    // only now is it safe to forget the run: the model is on screen
    saveJob(null);
    setWaitingRun(false);
    if (token.startsWith('pp_')) {
      savePass(null);
      setPaidPass(null);
    }
    props.showToast(
      `Rigged by Meshy${res.animations.length ? ` with ${res.animations.map((a) => a.label).join(', ')}` : ''}${res.spent != null && rigInfo?.owner ? ` · ${res.spent} Meshy credits` : ''}`,
    );
    setRigProgress(null);
    if (rigInfo?.owner) fetchAutoRigInfo(licence).then((info) => info && setRigInfo(info)); // the balance has changed
  };

  /** After a run that stopped short: is the payment still there to use, or the run still going? */
  const recheck = async () => {
    const saved = getSavedPass();
    if (saved) {
      const st = await passStatus(saved).catch(() => null);
      if (st === 'missing' || st === 'refunded') savePass(null);
      setPaidPass(st === 'paid' ? saved : null);
      setRefundable(st === 'paid' && (await canRefund(saved)));
    }
    setWaitingRun(!!getSavedJob());
  };

  /** The £2 back after a failed run, instead of another go. */
  const refund = () =>
    run('refund', async () => {
      if (!paidPass) return;
      await refundRun(paidPass);
      setPaidPass(null);
      setRefundable(false);
      setRigError(null);
      props.showToast(`Your ${priceLabel} is on its way back to your card`);
    });

  /** Fetches the result of a run started before a reload or a lost connection. */
  const resumeRun = async () => {
    const job = getSavedJob();
    const token = job?.by === 'pass' ? getSavedPass() : licence;
    if (!job) return setWaitingRun(false);
    if (!token) return setRigError('Enter the licence key this run was started with, then try again.');
    setRigError(null);
    setLastRun(null);
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy('autorig');
    try {
      await useResult(await collectRun(job.id, { token, signal: ac.signal, onProgress: setRigProgress }), token);
    } catch (err) {
      setRigProgress(null);
      if (err instanceof AutoRigError && err.steps) setLastRun({ steps: err.steps, spent: null });
      await recheck();
      if (!(err instanceof AutoRigError && err.code === 'cancelled')) setRigError(err instanceof Error ? err.message : String(err));
    } finally {
      abortRef.current = null;
      setBusy(null);
    }
  };

  const startAutoRig = async () => {
    if (!rigInfo) return;
    setRigError(null);
    setLastRun(null);
    const ac = new AbortController();
    abortRef.current = ac;
    setBusy('autorig');
    // the owner runs free; then a run included with the licence; then one already paid for; else pay now
    const included = !rigInfo.owner && !!licence && (rigInfo.included?.left ?? 0) > 0;
    const needsPayment = !rigInfo.owner && !included && !paidPass;
    // open the payment tab straight from the click, or the browser blocks it
    const tab = needsPayment ? window.open('', '_blank') : null;
    let token = (rigInfo.owner || included) && licence ? licence : paidPass;
    let opened = false;
    setRefundable(false);
    try {
      const body = await pipelinePayload(asset.scene, pipeRemake, rigInfo.maxBytes);
      if (needsPayment) {
        const { pass, url } = await startCheckout(agreed);
        savePass(pass); // before paying, so closing this page mid-payment doesn't lose it
        if (tab && !tab.closed) {
          tab.location.href = url;
          opened = true;
        }
        setCheckoutUrl(url);
        await waitForPayment(pass, ac.signal);
        setCheckoutUrl(null);
        setPaidPass(pass);
        token = pass;
      }
      if (!token) return;
      await runWith(token, body, ac);
    } catch (err) {
      if (tab && !opened && !tab.closed) tab.close(); // the blank tab, when the payment page never came
      setCheckoutUrl(null);
      setRigProgress(null);
      if (err instanceof AutoRigError && err.steps) setLastRun({ steps: err.steps, spent: null });
      // a run that didn't happen keeps its payment: check what the pass says now
      await recheck();
      if (licence && !rigInfo.owner) fetchAutoRigInfo(licence).then((info) => info && setRigInfo(info)); // a failed included run is given back
      if (err instanceof AutoRigError && err.code === 'cancelled') return;
      setRigError(err instanceof Error ? err.message : String(err));
      if (err instanceof AutoRigError && ['busy', 'not_configured', 'stripe'].includes(err.code)) setShowMixamo(true);
    } finally {
      abortRef.current = null;
      setBusy(null);
    }
  };

  const downloadMixamoPack = () =>
    run('mixamo', async () => {
      const base = asset.fileName.replace(/\.[^/.]+$/, '').replace(/[^\w-]+/g, '_') || 'character';
      const blob = await buildMixamoPack(asset.scene, base);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}_for_mixamo.zip`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });

  const onPickRigged = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length) props.onLoadFiles(files);
  };

  const badge = r.kind === 'prop' ? { text: 'Prop', cls: PILL.ok } : r.gameReady ? { text: 'Game-ready', cls: PILL.ok } : { text: 'Needs work', cls: PILL.bad };
  const facing = r.checks.find((c) => c.id === 'facing');
  const height = r.checks.find((c) => c.id === 'height');
  const ground = r.checks.find((c) => c.id === 'ground');
  const riggedHumanoid = r.rigged && r.humanoidRig;
  const autoRigReady = rigInfo?.configured === true;
  const plan = rigInfo ? pipelineCost(rigInfo, { remake: pipeRemake, remesh: pipeRemesh, anims: pipeAnims }, asset.stats.triangles) : null;
  const owner = rigInfo?.owner === true;
  const incl = rigInfo?.included;
  const includedLeft = incl?.left ?? 0;
  const priceLabel = rigInfo ? `£${(rigInfo.price / 100).toFixed(rigInfo.price % 100 ? 2 : 0)}` : '';
  const mustPay = !owner && includedLeft < 1 && !paidPass;
  const credits = (n: number) => (owner ? <span className="font-mono tabular-nums">{n}</span> : null);
  const forcedRemesh = !!rigInfo && !pipeRemake && !pipeRemesh && asset.stats.triangles > rigInfo.triLimit;

  return (
    <div className="ab-wb__card" aria-label="Character readiness">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <PersonStanding className="w-4 h-4 text-[var(--ab-hi)] shrink-0" />
          <h2 className="ab-wb__card-title">Character readiness</h2>
          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${badge.cls}`}>{badge.text}</span>
        </div>
        {props.canUndo && (
          <button
            type="button"
            onClick={props.onUndo}
            disabled={!!busy}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ab-hi)] hover:underline underline-offset-2"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Undo fix</span>
          </button>
        )}
      </div>

      <p className="text-xs text-[var(--ab-ink-2)] leading-relaxed">{r.verdict}</p>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
        {r.checks.map((c) => (
          <div key={c.id} className="contents">
            <dt className="text-[var(--ab-ink-muted)] py-0.5">{c.label}</dt>
            <dd className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className={`px-1.5 py-0.5 rounded border font-medium ${PILL[c.state]}`}>{c.value}</span>
              {c.hint && <span className="text-[var(--ab-ink-muted)]">{c.hint}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {/* a prop that might be a character: let the person say so */}
      {!riggedHumanoid && (r.kind === 'prop' || r.kindSource === 'override') && (
        <label className="flex items-center gap-2 text-[11px] text-[var(--ab-ink-2)] cursor-pointer">
          <input type="checkbox" checked={props.forceCharacter} onChange={(e) => props.onForceCharacter(e.target.checked)} />
          <span>It's a character (check it for rigging and pose)</span>
        </label>
      )}

      {/* rigged: free re-pose */}
      {riggedHumanoid && (r.pose !== 'T' || r.route === 'repose') && (
        <div className="space-y-2 pt-1 border-t border-[var(--ab-divider)]">
          <p className="text-[11px] text-[var(--ab-ink-2)]">
            Free, in your browser: turns the arms{straightenLegs ? ' and legs' : ''} and makes that the rest pose. Clips it already has keep working.
          </p>
          <div className="ab-wb__btn-row flex flex-wrap gap-2">
            <button
              type="button"
              className="ab-wb__btn ab-wb__btn--amber"
              disabled={!!busy}
              onClick={() => run('repose', () => props.onFix({ kind: 'repose', target: 'T', straightenLegs }))}
            >
              <Wand2 />
              <span>{busy === 'repose' ? 'Posing…' : 'Fix to T-pose'}</span>
            </button>
            {r.pose !== 'A' && (
              <button
                type="button"
                className="ab-wb__btn"
                disabled={!!busy}
                onClick={() => run('repose', () => props.onFix({ kind: 'repose', target: 'A', straightenLegs }))}
              >
                <span>A-pose instead</span>
              </button>
            )}
          </div>
          <label className="flex items-center gap-2 text-[11px] text-[var(--ab-ink-2)] cursor-pointer">
            <input type="checkbox" checked={straightenLegs} onChange={(e) => setStraightenLegs(e.target.checked)} />
            <span>Straighten the legs too</span>
          </label>
        </div>
      )}

      {/* placement fixes */}
      {r.kind === 'character' && (facing?.state === 'bad' || height?.state === 'bad' || ground?.state !== 'ok') && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--ab-divider)]">
          {facing?.state === 'bad' && (
            <button type="button" className="ab-wb__btn" disabled={!!busy} onClick={() => run('face', () => props.onFix({ kind: 'face-forward' }))}>
              <span>Face forward (+Z)</span>
            </button>
          )}
          {ground && ground.state !== 'ok' && (
            <button type="button" className="ab-wb__btn" disabled={!!busy} onClick={() => run('ground', () => props.onFix({ kind: 'ground' }))}>
              <span>Stand on the ground</span>
            </button>
          )}
          {height?.state === 'bad' && (
            <span className="inline-flex items-center gap-1.5">
              <button type="button" className="ab-wb__btn" disabled={!!busy} onClick={() => run('height', () => props.onFix({ kind: 'height', metres: heightM() }))}>
                <span>Set height</span>
              </button>
              <input
                aria-label="Height in metres"
                className="w-16 px-1.5 py-1 rounded border border-[var(--ab-border)] bg-[var(--ab-surface)] text-[11px] font-mono"
                value={heightInput}
                onChange={(e) => setHeightInput(e.target.value)}
                inputMode="decimal"
              />
              <span className="text-[11px] text-[var(--ab-ink-muted)]">m</span>
            </span>
          )}
        </div>
      )}

      {/* unrigged (or not a humanoid rig), or asked for: the Meshy pipeline first, Mixamo free route, or regenerate */}
      {pipelineOpen && r.kind === 'character' && (
        <div className="space-y-2 pt-1 border-t border-[var(--ab-divider)]">
          {r.route === 'regenerate' && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-[var(--ab-ink-2)]">
                Best fix: make it again in a T-pose. Add this to your image or 3D prompt:
              </p>
              <div className="flex items-start gap-2">
                <code className="flex-1 text-[11px] leading-snug p-2 rounded bg-[var(--ab-surface-subtle)] border border-[var(--ab-border)] text-[var(--ab-ink-2)]">
                  {T_POSE_PROMPT}
                </code>
                <button
                  type="button"
                  className="ab-wb__btn"
                  aria-label="Copy prompt"
                  onClick={() => {
                    navigator.clipboard?.writeText(T_POSE_PROMPT).then(
                      () => props.showToast('Prompt copied'),
                      () => props.showToast('Could not copy: select the text instead'),
                    );
                  }}
                >
                  <Copy />
                </button>
              </div>
              <p className="text-[11px] text-[var(--ab-ink-muted)]">Or try rigging it as it is below: arms may come out fused to the body.</p>
            </div>
          )}

          {/* API first: the Meshy pipeline */}
          {rigInfo === undefined && <p className="text-[11px] text-[var(--ab-ink-muted)]">Checking the Meshy pipeline…</p>}
          {(rigInfo === null || rigInfo?.configured === false) && (
            <p className="text-[11px] text-[var(--ab-ink-muted)]">
              Premium pipeline (Meshy) isn't available right now{rigInfo === null ? ': the server didn’t answer' : ''}. The free routes below still work.
            </p>
          )}
          {autoRigReady && rigInfo && plan && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-[var(--ab-ink)]">
                  Premium pipeline <span className="font-normal text-[var(--ab-ink-muted)]">· {priceLabel} a run, powered by Meshy</span>
                </p>
                {owner && rigInfo.balance != null && (
                  <span className="text-[11px] font-mono text-[var(--ab-ink-muted)]" title="What's left on the site's Meshy account (owner only)">
                    Meshy balance {rigInfo.balance}
                  </span>
                )}
              </div>
              <ul className="space-y-1 text-[11px] text-[var(--ab-ink-2)]">
                <li className="flex items-center gap-2">
                  <input id="pipe-remake" type="checkbox" checked={pipeRemake} disabled={!!busy} onChange={(e) => setPipeRemake(e.target.checked)} />
                  <label htmlFor="pipe-remake" className="flex-1 cursor-pointer">
                    {rigInfo.labels.remake}
                    <span className="block text-[var(--ab-ink-muted)]">Meshy rebuilds it from 3 pictures, arms out. New mesh and textures.</span>
                  </label>
                  {credits(rigInfo.costs.remake)}
                </li>
                <li className="flex items-center gap-2">
                  <select
                    aria-label="Remesh"
                    className="shrink-0 px-1 py-0.5 rounded border border-[var(--ab-border)] bg-[var(--ab-surface)]"
                    style={{ width: 104, minWidth: 0, flex: '0 0 104px' }}
                    value={pipeRemesh}
                    disabled={!!busy}
                    onChange={(e) => setPipeRemesh(Number(e.target.value))}
                  >
                    {REMESH_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n ? `${n / 1000}k quads` : forcedRemesh ? '50k (needed)' : 'Keep mesh'}
                      </option>
                    ))}
                  </select>
                  <span className="flex-1">{rigInfo.labels.remesh}</span>
                  {credits(pipeRemesh || forcedRemesh ? rigInfo.costs.remesh : 0)}
                </li>
                <li className="flex items-center gap-2">
                  <input type="checkbox" checked disabled aria-label="Auto-rig (always)" />
                  <span className="flex-1">{rigInfo.labels.rig}</span>
                  {credits(rigInfo.costs.rig)}
                </li>
                <li className="space-y-1">
                  <span>
                    Animations (up to {rigInfo.maxAnims}){owner ? `, ${rigInfo.costs.anim} credits each` : ''}:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(rigInfo.slots).map(([slot, label]) => {
                      const on = pipeAnims.includes(slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={!!busy || (!on && pipeAnims.length >= rigInfo.maxAnims)}
                          aria-pressed={on}
                          onClick={() => setPipeAnims((prev) => (on ? prev.filter((x) => x !== slot) : [...prev, slot]))}
                          className={`px-2 py-0.5 rounded border text-[11px] ${on ? PILL.ok : 'border-[var(--ab-border)] text-[var(--ab-ink-muted)]'}`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </li>
              </ul>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ab-ink-2)]">
                Character height
                <input
                  aria-label="Character height in metres"
                  className="w-14 px-1.5 py-1 rounded border border-[var(--ab-border)] bg-[var(--ab-surface)] font-mono"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  inputMode="decimal"
                  disabled={!!busy}
                />
                m
              </span>
              {waitingRun && !busy && (
                <div className="space-y-1">
                  <button type="button" className="ab-wb__btn ab-wb__btn--block" onClick={resumeRun}>
                    <Download />
                    <span>Get my last run</span>
                  </button>
                  <p className="text-[11px] text-[var(--ab-ink-muted)]">You have a run that hasn't been loaded yet. It opens in place of this model and isn't charged again.</p>
                </div>
              )}
              {mustPay && !busy && (
                <label className="flex items-start gap-1.5 text-[11px] text-[var(--ab-ink-2)]">
                  <input type="checkbox" className="mt-0.5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} data-consent />
                  <span>
                    {CONSENT.run}{' '}
                    <a href="/refunds" target="_blank" rel="noopener" className="font-semibold text-[var(--ab-hi)] hover:underline">
                      Refund policy
                    </a>
                  </span>
                </label>
              )}
              {/* the one button that matters here (user, 23 Dec 2026: "make the send to meshy button stand out") */}
              <button
                type="button"
                className="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block ab-wb__btn--lg agro-meshy-send"
                disabled={!!busy || (mustPay && !agreed)}
                onClick={startAutoRig}
              >
                {busy === 'autorig' ? <Loader2 className="animate-spin" /> : <Wand2 />}
                <span>
                  {busy === 'autorig'
                    ? checkoutUrl
                      ? 'Waiting for payment…'
                      : 'Sending to Meshy…'
                    : owner
                      ? `Send to Meshy · free (${plan.total} credits)`
                      : includedLeft > 0
                        ? `Send to Meshy · included (${includedLeft} of ${incl?.perMonth} left)`
                        : paidPass
                          ? 'Send to Meshy · paid run ready'
                          : `Send to Meshy · ${priceLabel}`}
                </span>
              </button>
              {!owner && !busy && (
                <p className="text-[11px] text-[var(--ab-ink-muted)]">
                  {includedLeft > 0
                    ? `Your licence includes ${incl?.perMonth} runs a month. If Meshy can't rig it, the run isn't counted.`
                    : paidPass
                      ? 'You have a paid run ready. Tick what you want, then run it.'
                      : `${incl?.perMonth ? `You've used this month's ${incl.perMonth} included runs. ` : ''}One payment of ${priceLabel} covers everything ticked. Payment opens in a new tab (Stripe); if Meshy can't rig it, you can use the run again or have your ${priceLabel} back.`}
                </p>
              )}
              {paidPass && refundable && !busy && (
                <button type="button" className="ab-wb__btn ab-wb__btn--block" onClick={refund}>
                  <RotateCcw />
                  <span>Have my {priceLabel} back instead</span>
                </button>
              )}
              {checkoutUrl && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--ab-ink-2)]">
                  <span>Finish paying in the Stripe tab; this starts by itself.</span>
                  <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--ab-hi)] hover:underline">
                    Open the payment page
                  </a>
                  <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => abortRef.current?.abort()}>
                    <X className="w-3 h-3" />
                    Cancel
                  </button>
                </div>
              )}
              {rigProgress && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[var(--ab-ink-2)]">
                    <span>{PHASE_LABEL[rigProgress.phase]}…</span>
                    <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => abortRef.current?.abort()}>
                      <X className="w-3 h-3" />
                      Stop watching
                    </button>
                  </div>
                  {rigProgress.steps.length > 0 && (
                    <ul className="space-y-0.5">
                      {rigProgress.steps.map((st) => (
                        <StepRow key={st.id} step={st} showCost={owner} />
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-[var(--ab-ink-muted)]">
                    Rigging takes 1 to 3 minutes; a remake 3 to 5 more. Your model is sent to Meshy.
                  </p>
                </div>
              )}
              {!rigProgress && lastRun && (
                <div className="space-y-0.5">
                  <ul className="space-y-0.5">
                    {lastRun.steps.map((st) => (
                      <StepRow key={st.id} step={st} showCost={owner} />
                    ))}
                  </ul>
                  {owner && lastRun.spent != null && (
                    <p className="text-[11px] text-[var(--ab-ink-muted)]">Meshy balance went down by {lastRun.spent} credits on this run.</p>
                  )}
                </div>
              )}
              {rigError && <p className="text-[11px] text-[var(--ab-err-ink)]">{rigError}</p>}
            </div>
          )}

          {/* free route */}
          {needsRig && rigInfo !== undefined && (
            <div className="space-y-1.5">
              {autoRigReady && !showMixamo ? (
                <button
                  type="button"
                  className="text-[11px] font-semibold text-[var(--ab-hi)] hover:underline underline-offset-2"
                  onClick={() => setShowMixamo(true)}
                >
                  Or rig it free with Mixamo
                </button>
              ) : (
                <>
                  <p className="text-[11px] font-semibold text-[var(--ab-ink)]">Rig it free with Mixamo</p>
                  <ol className="list-decimal pl-4 space-y-0.5 text-[11px] text-[var(--ab-ink-2)]">
                    <li>Download the Mixamo pack (model + textures).</li>
                    <li>At mixamo.com (free Adobe account), Upload Character and choose the zip.</li>
                    <li>Place the markers: chin, wrists, elbows, knees and groin. Keep Standard Skeleton.</li>
                    <li>Download it as FBX Binary, With Skin, T-pose.</li>
                    <li>Bring the FBX back here: it's checked again and ready to optimise.</li>
                  </ol>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="ab-wb__btn" disabled={!!busy} onClick={downloadMixamoPack}>
                      <Download />
                      <span>{busy === 'mixamo' ? 'Packing…' : 'Mixamo pack (.zip)'}</span>
                    </button>
                    <a className="ab-wb__btn" href="https://www.mixamo.com/" target="_blank" rel="noopener noreferrer">
                      <ExternalLink />
                      <span>Open Mixamo</span>
                    </a>
                    <button type="button" className="ab-wb__btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>
                      <Upload />
                      <span>I've rigged it: load FBX</span>
                    </button>
                    <input ref={fileRef} type="file" accept=".fbx,.glb,.gltf,.zip" className="hidden" onChange={onPickRigged} />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {riggedHumanoid && !showPipeline && (
        <button
          type="button"
          onClick={() => setShowPipeline(true)}
          className="ab-wb__btn ab-wb__btn--amber ab-wb__btn--block agro-meshy-send agro-meshy-send--wrap"
        >
          <Wand2 />
          <span>Send to Meshy · re-rig + animate</span>
        </button>
      )}

      {/* ready: next step */}
      {riggedHumanoid && (r.pose === 'T' || r.pose === 'A') && (
        <button
          type="button"
          onClick={() => props.onChainToTool('retarget-baker')}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ab-hi)] hover:underline underline-offset-2"
        >
          <span>Add idle, walk and run in Retarget Baker</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
