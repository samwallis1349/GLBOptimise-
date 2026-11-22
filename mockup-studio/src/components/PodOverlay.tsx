import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { ASSETBENCH_APP_ICON, COLOR_SWATCHES, POD_PROVIDERS } from '../data/catalog';
import {
  AiPodListing,
  ColorSwatch,
  DesignAsset,
  PlacementConfig,
  ProductSpec,
} from '../types';
import { exportArtworkForPod } from '../utils/mockupCompositor';

interface PodOverlayProps {
  product: ProductSpec;
  design: DesignAsset;
  swatch: ColorSwatch;
  size: string;
  placement: PlacementConfig;
  onApplySwatch: (swatchId: string) => void;
  onClose: () => void;
}

export const PodOverlay: React.FC<PodOverlayProps> = ({
  product,
  design,
  swatch,
  size,
  placement,
  onApplySwatch,
  onClose,
}) => {
  const [selectedProviderId, setSelectedProviderId] = useState(POD_PROVIDERS[0].id);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiListing, setAiListing] = useState<AiPodListing | null>(null);
  const [editableTitle, setEditableTitle] = useState('');
  const [editableDescription, setEditableDescription] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<'listing' | 'json' | null>(null);
  const [dispatchedId, setDispatchedId] = useState<string | null>(null);

  const selectedProvider =
    POD_PROVIDERS.find((p) => p.id === selectedProviderId) ?? POD_PROVIDERS[0];

  const providerBlankSku =
    product.providerSkuMap[selectedProvider.id] ?? `${product.skuPrefix}-STD`;
  const generatedSku = `${product.skuPrefix}-${swatch.id.slice(0, 3).toUpperCase()}-${size.toUpperCase()}`;
  const effectiveRetail = aiListing?.suggestedRetailGbp ?? product.price;
  const estimatedMargin = Math.max(
    1,
    effectiveRetail - selectedProvider.wholesaleUnitCost
  );

  const generateListing = async () => {
    setLoadingAi(true);
    setAiError(null);
    try {
      const { base64, mimeType } = await exportArtworkForPod(
        design,
        placement.cutout
      );

      const res = await fetch('/api/pod/generate-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          designName: design.name,
          productName: product.displayName,
          productId: product.id,
          materialSpec: product.materialSpec,
          printAreaSpec: product.printAreaSpec,
          swatchName: swatch.name,
          swatchHex: swatch.hex,
          size,
          retailPrice: product.price,
          providerName: selectedProvider.name,
          wholesaleUnitCost: selectedProvider.wholesaleUnitCost,
          availableSwatches: COLOR_SWATCHES.map((s) => ({
            id: s.id,
            name: s.name,
            hex: s.hex,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status})`);
      }

      const listing: AiPodListing = data.listing;
      setAiListing(listing);
      setEditableTitle(listing.title);
      setEditableDescription(listing.description);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Could not generate AI POD listing. Check server connection.'
      );
    } finally {
      setLoadingAi(false);
    }
  };

  // Auto-generate when modal opens for the current artwork + product + swatch
  useEffect(() => {
    generateListing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id, product.id, swatch.id]);

  const podApiPayload = useMemo(
    () =>
      JSON.stringify(
        {
          merchant: 'assetbench.co.uk',
          provider: selectedProvider.id,
          hub: selectedProvider.hub,
          blankSku: providerBlankSku,
          internalSku: generatedSku,
          variant: {
            product: product.displayName,
            sizeOrModel: size,
            color: swatch.name,
            hex: swatch.hex,
          },
          printSpec: {
            area: product.printAreaSpec,
            scale: Number(placement.scale.toFixed(2)),
            offsetX: Number(placement.offsetX.toFixed(3)),
            offsetY: Number(placement.offsetY.toFixed(3)),
            transparentCutout: placement.cutout,
            dpi: 300,
          },
          storeListing: aiListing
            ? {
                title: editableTitle,
                description: editableDescription,
                bulletPoints: aiListing.bulletPoints,
                seoTags: aiListing.seoTags,
                retailGbp: aiListing.suggestedRetailGbp,
              }
            : {
                title: `${design.name} — ${product.displayName}`,
                retailGbp: product.price,
              },
        },
        null,
        2
      ),
    [
      selectedProvider,
      providerBlankSku,
      generatedSku,
      product,
      size,
      swatch,
      placement,
      aiListing,
      editableTitle,
      editableDescription,
      design.name,
    ]
  );

  const handleCopy = async (kind: 'listing' | 'json') => {
    const text =
      kind === 'json'
        ? podApiPayload
        : [
            editableTitle,
            '',
            editableDescription,
            '',
            ...(aiListing?.bulletPoints.map((b) => `• ${b}`) ?? []),
            '',
            `Tags: ${aiListing?.seoTags.join(', ') ?? ''}`,
            `Suggested UK Retail: £${effectiveRetail.toFixed(2)}`,
          ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(kind);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  const handleDownloadPrintPng = async () => {
    const { dataUrl } = await exportArtworkForPod(design, placement.cutout);
    const link = document.createElement('a');
    link.download = `assetbench-printfile-${design.id}-${product.id}.png`;
    link.href = dataUrl;
    link.click();
  };

  const recommendedSwatchObj = aiListing?.printReadiness.recommendedSwatchId
    ? COLOR_SWATCHES.find(
        (s) => s.id === aiListing.printReadiness.recommendedSwatchId
      )
    : undefined;

  const showSwatchSwitch =
    aiListing?.printReadiness.status === 'caution' &&
    recommendedSwatchObj &&
    recommendedSwatchObj.id !== swatch.id;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Send to POD Service with AI Listing Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/90 p-3 sm:p-5"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto studio-scroll rounded-2xl border border-amber-400/40 bg-[#0B101C] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.88)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ASSETBENCH_APP_ICON}
              alt="AssetBench"
              className="h-6 w-6 rounded-md shrink-0"
            />
            <Package className="h-4 w-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-white truncate">
              {dispatchedId
                ? `Synced to ${selectedProvider.name}`
                : 'AssetBench POD Export & Free AI Listing Studio'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!dispatchedId && (
              <button
                type="button"
                onClick={generateListing}
                disabled={loadingAi}
                className="flex h-7 items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/12 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/22 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loadingAi ? 'animate-spin' : ''}`} />
                Regenerate AI
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close POD panel"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {dispatchedId ? (
          <div className="py-6 flex flex-col items-center text-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-300">
              <Check className="h-6 w-6" />
            </div>
            <div>
              <p className="text-base font-bold text-white">
                POD Job Queued ({dispatchedId})
              </p>
              <p className="mt-1 text-xs text-slate-300 max-w-md">
                Print-ready artwork <span className="text-amber-200">{design.name}</span> +
                AI storefront listing prepared for{' '}
                <span className="text-white font-semibold">{selectedProvider.name}</span>.
              </p>
            </div>
            <div className="w-full max-w-md rounded-xl bg-[#060A13] border border-slate-800 p-3.5 text-left text-xs space-y-1.5">
              <div className="flex justify-between text-slate-400">
                <span>Provider Blank SKU</span>
                <span className="font-mono text-amber-300">{providerBlankSku}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Listing Title</span>
                <span className="text-slate-100 truncate max-w-[230px]">
                  {editableTitle || `${design.name} ${product.displayName}`}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Estimated UK Margin</span>
                <span className="font-mono tabular-nums text-emerald-300">
                  +£{estimatedMargin.toFixed(2)} / unit
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPrintPng}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Print PNG
              </button>
              <button
                type="button"
                onClick={onClose}
                className="ab-orange-btn rounded-xl px-5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Back to Studio
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {/* Partner Selector Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {POD_PROVIDERS.map((provider) => {
                const active = provider.id === selectedProviderId;
                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => setSelectedProviderId(provider.id)}
                    className={`rounded-xl p-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'ab-teal-active'
                        : 'bg-[#060A13] border border-slate-800 hover:border-amber-500/45'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white truncate">
                      {provider.name}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {provider.hub}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="text-slate-400">{provider.turnaround.split(' ')[0]}d</span>
                      <span className="text-amber-300">
                        £{provider.wholesaleUnitCost.toFixed(2)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Gemini Vision AI Print-Readiness & Listing Section */}
            <div className="rounded-xl border border-amber-500/30 bg-[#070C16] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-xs font-semibold text-white">
                    Free AI Vision Print Check &amp; Storefront Listing
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  {product.displayName} · {swatch.name} · {size}
                </span>
              </div>

              {loadingAi ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                  <Loader2 className="h-5 w-5 text-amber-400 animate-spin" />
                  <p className="text-xs text-slate-200">
                    Inspecting artwork contrast on {swatch.name} {product.shortName} &amp; drafting UK listing...
                  </p>
                </div>
              ) : aiError ? (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">AI generation error</p>
                      <p className="text-[11px] text-red-200/85 mt-0.5">{aiError}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={generateListing}
                    className="rounded-lg border border-red-400/50 px-2.5 py-1 text-[11px] font-medium text-red-100 hover:bg-red-500/20 shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : aiListing ? (
                <>
                  {/* Print-Readiness & Contrast Inspection */}
                  <div
                    className={`rounded-lg border p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      aiListing.printReadiness.status === 'optimal'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                        : 'border-amber-500/45 bg-amber-500/10 text-amber-100'
                    }`}
                  >
                    <div className="flex items-start gap-2 flex-1 min-w-[200px]">
                      {aiListing.printReadiness.status === 'optimal' ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold leading-tight">
                          Print Readiness: {aiListing.printReadiness.contrastLevel} Contrast
                        </p>
                        <p className="text-[11px] opacity-90 mt-0.5">
                          {aiListing.printReadiness.note}
                        </p>
                      </div>
                    </div>
                    {showSwatchSwitch && recommendedSwatchObj && (
                      <button
                        type="button"
                        onClick={() => onApplySwatch(recommendedSwatchObj.id)}
                        className="ab-orange-btn flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-white/60"
                          style={{ backgroundColor: recommendedSwatchObj.hex }}
                        />
                        Switch to {recommendedSwatchObj.name}
                      </button>
                    )}
                  </div>

                  {/* Editable Title + Description */}
                  <div className="grid grid-cols-1 gap-2">
                    <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                      Storefront Listing Title
                      <input
                        type="text"
                        value={editableTitle}
                        onChange={(e) => setEditableTitle(e.target.value)}
                        className="rounded-lg border border-slate-700/80 bg-[#0A101B] px-3 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                      Product Description
                      <textarea
                        rows={2}
                        value={editableDescription}
                        onChange={(e) => setEditableDescription(e.target.value)}
                        className="rounded-lg border border-slate-700/80 bg-[#0A101B] px-3 py-1.5 text-xs text-slate-200 focus:border-amber-400 focus:outline-none resize-none"
                      />
                    </label>
                  </div>

                  {/* Bullet Highlights & SEO Tags */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-300">Feature Bullets</p>
                      <ul className="space-y-1 text-slate-300/90">
                        {aiListing.bulletPoints.map((bullet, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Check className="h-3 w-3 text-amber-400 shrink-0 mt-0.5" />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-slate-300">Etsy / Shopify SEO Tags</p>
                        <span className="font-mono text-amber-300 tabular-nums">
                          Suggested £{aiListing.suggestedRetailGbp.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-slate-300/85 leading-relaxed">
                        {aiListing.seoTags.join(' · ')}
                      </p>
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            {/* Utility Bar: Copy Listing | Download Print PNG | Inspect API JSON */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy('listing')}
                  disabled={!aiListing}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1019] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-400/60 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {copiedTarget === 'listing' ? (
                    <Check className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  {copiedTarget === 'listing' ? 'Copied Listing' : 'Copy Listing'}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPrintPng}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1019] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-400/60 transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#EE3E38]" />
                  Print PNG
                </button>

                <button
                  type="button"
                  onClick={() => setShowJson((v) => !v)}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0A1019] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-400/60 transition-colors cursor-pointer"
                >
                  <Code2 className="h-3.5 w-3.5 text-amber-400" />
                  {showJson ? 'Hide API JSON' : 'POD API JSON'}
                </button>
              </div>

              <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                Est. Profit +£{estimatedMargin.toFixed(2)}/unit
              </span>
            </div>

            {showJson && (
              <div className="relative rounded-xl border border-slate-800 bg-[#060A13] p-3">
                <button
                  type="button"
                  onClick={() => handleCopy('json')}
                  className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-md border border-slate-700 bg-[#0C121D] px-2 py-1 text-[10px] text-amber-200 hover:border-amber-400 cursor-pointer"
                >
                  {copiedTarget === 'json' ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedTarget === 'json' ? 'Copied' : 'Copy JSON'}
                </button>
                <pre className="max-h-36 overflow-y-auto studio-scroll text-[10px] font-mono text-amber-200/90 leading-relaxed">
                  {podApiPayload}
                </pre>
              </div>
            )}

            {/* Primary Dispatch Action */}
            <button
              type="button"
              onClick={() =>
                setDispatchedId(`POD-${Math.floor(10000 + Math.random() * 89999)}`)
              }
              className="ab-teal-btn flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold tracking-wide text-[#140B02] transition-all cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              PUSH PRINT SPEC &amp; LISTING TO {selectedProvider.name.toUpperCase()}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
