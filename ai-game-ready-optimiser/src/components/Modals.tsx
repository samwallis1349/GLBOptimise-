import { useState } from 'react';
import { Check, CheckCircle2, ShieldCheck, Wrench, X, XCircle } from 'lucide-react';
import type { DownloadGateState, PlanTier } from '../shared/services/downloadGate';
import { TARGET_PRESETS, TOOL_REGISTRY } from '../shared/config/presets';
import { runPipelineUnitTests, type UnitTestCaseResult } from '../tools/ai-optimiser/pipeline';

interface PricingModalProps {
  open: boolean;
  onClose: () => void;
  gate: DownloadGateState;
  onUpgrade: (tier: PlanTier) => void;
}

export function PricingModal({ open, onClose, gate, onUpgrade }: PricingModalProps) {
  if (!open) return null;

  const plans: Array<{
    tier: PlanTier;
    title: string;
    audience: string;
    price: string;
    cadence: string;
    features: string[];
    accent: boolean;
  }> = [
    {
      tier: 'individual',
      title: 'Individual Tool',
      audience: 'For solo creators optimising web & indie assets',
      price: '£4.99',
      cadence: 'one-time unlock',
      features: [
        'Unlimited GLB & LOD pack downloads',
        'All 6 platform presets + Custom budgets',
        'HTML & JSON quality audit reports',
      ],
      accent: false,
    },
    {
      tier: 'full-access',
      title: 'Full Access',
      audience: 'For studios shipping game & 3D pipelines',
      price: '£7.99',
      cadence: 'per month',
      features: [
        'Unlimited downloads across every browser tool',
        'Batch-optimise entire folders (ZIP + CSV)',
        '1,000 Cloud API ops/month + 50 AI credits/mo',
      ],
      accent: true,
    },
    {
      tier: 'lifetime',
      title: 'Lifetime',
      audience: 'For teams wanting permanent local browser tooling',
      price: '£39.99',
      cadence: 'one-time payment',
      features: [
        'Every current and future Asset Bench tool forever',
        'Unlimited batch processing & report exports',
        '1,000 Cloud API ops/month + all extensions',
      ],
      accent: false,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ab-backdrop)] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-modal-title"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--ab-border)]">
          <div>
            <h2 id="pricing-modal-title" className="text-lg font-bold text-[var(--ab-ink)]">
              Asset Bench Plans
            </h2>
            <p className="text-xs text-[var(--ab-ink-2)] mt-0.5">
              {gate.tier === 'free'
                ? `Free tier includes 3 downloads (${Math.max(0, gate.freeLimit - gate.downloadsUsed)} remaining).`
                : `Active plan: ${gate.tier.replace('-', ' ')}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 flex items-center justify-center rounded-lg text-[var(--ab-ink-2)] hover:bg-[var(--ab-surface-subtle)]"
            aria-label="Close pricing dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4 max-h-[75vh] overflow-y-auto">
          {plans.map((plan) => {
            const active = gate.tier === plan.tier;
            return (
              <div
                key={plan.tier}
                className={`rounded-xl p-5 border flex flex-col justify-between ${
                  plan.accent
                    ? 'bg-[var(--ab-accent-soft)] border-[var(--ab-accent-border)]'
                    : 'bg-[var(--ab-surface-subtle)] border-[var(--ab-border)]'
                }`}
              >
                <div>
                  <h3 className="text-base font-bold text-[var(--ab-ink)]">{plan.title}</h3>
                  <p className="text-xs text-[var(--ab-ink-2)] mt-1">{plan.audience}</p>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-2xl font-bold font-mono tabular-nums text-[var(--ab-ink)]">
                      {plan.price}
                    </span>
                    <span className="text-xs text-[var(--ab-ink-2)]">{plan.cadence}</span>
                  </div>
                  <ul className="mt-4 space-y-2 text-xs text-[var(--ab-ink)]">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-[var(--ab-ok-ink)] mt-0.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onUpgrade(plan.tier);
                    onClose();
                  }}
                  className={`mt-5 w-full min-h-[44px] rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--ab-ok-bg)] text-[var(--ab-ok-ink)] border border-[var(--ab-ok-border)]'
                      : plan.accent
                        ? 'bg-[var(--ab-accent)] hover:bg-[var(--ab-accent-hover)] text-[var(--ab-accent-ink)]'
                        : 'bg-[var(--ab-surface)] hover:bg-[var(--ab-surface-hover)] text-[var(--ab-ink)] border border-[var(--ab-border-strong)]'
                  }`}
                >
                  {active ? 'Current plan' : `Choose ${plan.title}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface InfoModalProps {
  mode: 'privacy' | 'tools' | 'guides' | 'tests' | null;
  onClose: () => void;
}

export function InfoModal({ mode, onClose }: InfoModalProps) {
  const [testResults, setTestResults] = useState<UnitTestCaseResult[] | null>(null);

  if (!mode) return null;

  const runTests = () => {
    setTestResults(runPipelineUnitTests(TARGET_PRESETS.web));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ab-backdrop)] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--ab-surface)] border border-[var(--ab-border-strong)] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--ab-border)]">
          <h2 className="text-lg font-bold text-[var(--ab-ink)]">
            {mode === 'privacy' && 'Privacy & AI Sub-processors'}
            {mode === 'tools' && 'Asset Bench 3D Tool Registry'}
            {mode === 'guides' && 'Optimisation Target Guide'}
            {mode === 'tests' && 'Pipeline Decision Unit Tests'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 flex items-center justify-center rounded-lg text-[var(--ab-ink-2)] hover:bg-[var(--ab-surface-subtle)]"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-sm text-[var(--ab-ink)]">
          {mode === 'privacy' && (
            <>
              <div className="flex items-start gap-3 rounded-xl bg-[var(--ab-ok-bg)] border border-[var(--ab-ok-border)] p-4 text-[var(--ab-ok-ink)]">
                <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">3D model files stay in your browser unless you press “Send to Meshy”</p>
                  <p className="text-xs mt-1 leading-relaxed text-[var(--ab-ok-body)]">
                    All geometry parsing, texture resizing, WebP encoding, polygon simplification,
                    6-angle visual quality checks, and GLB/ZIP exports execute locally on your device.
                  </p>
                </div>
              </div>
              <div className="space-y-2 text-xs text-[var(--ab-ink-2)] leading-relaxed">
                <p>
                  <strong className="text-[var(--ab-ink)]">AI Explain & Plan:</strong> Sends only compact
                  numerical statistics JSON (triangle count, byte breakdown, texture dimensions,
                  preset limits — capped at 32 KB, cached for 24 hours). Never sends meshes or files.
                </p>
                <p>
                  <strong className="text-[var(--ab-ink)]">Optional AI Texture Check:</strong> Off by
                  default. When explicitly ticked by you, sends 256 px WebP texture thumbnails to
                  classify maps (colour / normal / roughness / AO / emissive) so normal maps keep
                  higher fidelity compression.
                </p>
                <p>
                  <strong className="text-[var(--ab-ink)]">Listed AI Processor:</strong> Cloudflare
                  Workers AI (production Asset Bench binding). If AI is disabled, offline, or slower
                  than 4 s, the optimiser falls back cleanly to local deterministic rule-based
                  planning with identical file output.
                </p>
              </div>
            </>
          )}

          {mode === 'tools' && (
            <div className="divide-y divide-[var(--ab-divider)]">
              {TOOL_REGISTRY.map((tool) => (
                <div key={tool.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--ab-ink)]">{tool.name}</span>
                      <span className="text-xs text-[var(--ab-ink-muted)] font-mono">{tool.route}</span>
                    </div>
                    <p className="text-xs text-[var(--ab-ink-2)] mt-0.5">{tool.description}</p>
                  </div>
                  <span className="text-xs text-[var(--ab-ink-2)] whitespace-nowrap shrink-0">
                    {tool.category} {tool.featured ? '· Active' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {mode === 'guides' && (
            <div className="space-y-3 text-xs text-[var(--ab-ink-2)] leading-relaxed">
              <p>
                <strong className="text-[var(--ab-ink)]">Cheapest-quality-loss order:</strong> The
                auto-optimiser always cleans duplicate materials and unused nodes first, then
                simplifies redundant animation keyframes, scales oversized textures, compacts vertex
                buffers, and only reduces polygons when the triangle or file-size budget is still
                exceeded.
              </p>
              <p>
                <strong className="text-[var(--ab-ink)]">6-angle silhouette & SSIM guard:</strong> Every
                candidate is rendered offscreen from 6 angles at 256 px and compared against the
                original. Any step that drops below the preset quality threshold (default 92/100) or
                shifts the bounding box by more than 1% is automatically rolled back.
              </p>
              <p>
                <strong className="text-[var(--ab-ink)]">AR (iOS / Android):</strong> Exported GLB files
                work directly in Android Scene Viewer and WebXR. For Apple iOS Quick Look, convert
                the exported GLB to USDZ using Apple Reality Converter or <code>usd_from_gltf</code>.
              </p>
            </div>
          )}

          {mode === 'tests' && (
            <div className="space-y-4">
              <p className="text-xs text-[var(--ab-ink-2)]">
                Verify core decision logic in <code className="font-mono text-[var(--ab-ink)]">pipeline.ts</code>:
                budget overage detection, step ordering, quality rollback protection, and offline
                deterministic parity.
              </p>
              <button
                type="button"
                onClick={runTests}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[var(--ab-accent)] hover:bg-[var(--ab-accent-hover)] text-[var(--ab-accent-ink)] text-xs font-semibold transition-colors"
              >
                <Wrench className="w-4 h-4" />
                Run pipeline unit tests
              </button>
              {testResults && (
                <div className="space-y-2">
                  {testResults.map((t) => (
                    <div
                      key={t.name}
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                        t.passed
                          ? 'bg-[var(--ab-ok-bg)] border-[var(--ab-ok-border)] text-[var(--ab-ok-ink)]'
                          : 'bg-[var(--ab-err-bg)] border-[var(--ab-err-border)] text-[var(--ab-err-ink)]'
                      }`}
                    >
                      {t.passed ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{t.name}</p>
                        <p className="font-mono opacity-85 mt-0.5">{t.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
