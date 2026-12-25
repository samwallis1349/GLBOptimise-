import React from 'react';
import { Check, CreditCard, ShieldCheck, X } from 'lucide-react';
import type { CharacterProject, CustomerAccount, ProductTier } from '../factory/types';
import { PRODUCT_TIERS, canPurchaseTier } from '../factory/payments/pricing';
import { AssetBenchLogo } from './AssetBenchLogo';

interface CheckoutModalProps {
  open: boolean;
  character: CharacterProject;
  targetTier: Exclude<ProductTier, 'none'> | null;
  customer: CustomerAccount;
  isProcessing: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  open,
  character,
  targetTier,
  customer,
  isProcessing,
  error,
  onClose,
  onConfirm,
}) => {
  if (!open || !targetTier) return null;

  const spec = PRODUCT_TIERS.find((t) => t.id === targetTier)!;
  const quote = canPurchaseTier(character.purchasedTier, targetTier);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-[24px] ab-outer-frame overflow-hidden">
        {/* Branded Upgrade Screen Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-amber-300/18">
          <div className="flex items-center gap-3 min-w-0">
            <AssetBenchLogo logoUrl={customer.brandLogoUrl} size="sm" showWordmark={false} />
            <div className="min-w-0">
              <h2 className="font-upgrade text-lg font-bold tracking-wide text-amber-100 truncate">
                {targetTier === 'starter' ? 'Unlock Starter Pack' : `Upgrade to ${spec.name}`}
              </h2>
              <p className="font-upgrade text-xs text-stone-400 truncate mt-0.5">
                {character.name} · AssetBench Studio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-stone-300 shrink-0 cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Transparent incremental pricing breakdown */}
          <div className="ab-panel rounded-2xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-stone-400">
              <span className="font-upgrade">Previous Spend on Character</span>
              <span className="font-mono-tabular text-stone-200">£{character.totalSpentGbp}</span>
            </div>
            <div className="flex items-center justify-between text-stone-100 font-medium">
              <span className="font-upgrade text-[13px]">
                {targetTier === 'starter'
                  ? 'Starter Character Pack'
                  : `${spec.name} Incremental Upgrade`}
              </span>
              <span className="font-upgrade font-mono-tabular text-amber-300 text-base font-bold">
                +£{quote.chargeGbp}
              </span>
            </div>
            <div className="pt-2.5 mt-1 border-t border-white/10 flex items-center justify-between">
              <span className="font-upgrade text-stone-200 font-semibold text-[13px]">
                Total Character Expenditure
              </span>
              <span className="font-upgrade font-mono-tabular text-stone-100 text-lg font-bold">
                £{quote.newTotalGbp}
              </span>
            </div>
            {targetTier !== 'starter' && (
              <p className="text-[11px] text-emerald-400/95 pt-1">
                Reuses your saved character &amp; rig — never billed or regenerated twice.
              </p>
            )}
          </div>

          {/* Deliverables list */}
          <div className="space-y-2">
            <div className="font-upgrade text-xs font-semibold uppercase tracking-wider text-amber-300/90">
              Included in {spec.name}
            </div>
            <ul className="space-y-2 text-xs text-stone-200">
              {spec.deliverables.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span className="font-upgrade text-[13px] leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Direct pay-as-you-go payment info */}
          <div className="p-3.5 rounded-2xl border border-amber-400/45 bg-amber-400/8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <div className="font-upgrade text-xs font-semibold text-stone-100">
                  Direct Card Payment
                </div>
                <div className="text-[11px] text-stone-400">
                  One-time pay-as-you-go charge · No credits required
                </div>
              </div>
            </div>
            <span className="font-upgrade font-mono-tabular text-sm font-bold text-amber-300 shrink-0">
              £{quote.chargeGbp}.00
            </span>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={isProcessing || !quote.canBuy}
            onClick={onConfirm}
            className="ab-amber-btn font-upgrade w-full py-3 rounded-full text-sm font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            {isProcessing
              ? 'Verifying Payment & Unlocking…'
              : `Confirm & Pay £${quote.chargeGbp} · Total £${quote.newTotalGbp}`}
          </button>
        </div>
      </div>
    </div>
  );
};
