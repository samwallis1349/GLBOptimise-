import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { ASSETBENCH_APP_ICON, buildStripeCheckoutUrl } from '../data/catalog';
import { ColorSwatch, DesignAsset, ProductId, ProductSpec } from '../types';

interface CheckoutOverlayProps {
  product: ProductSpec;
  design: DesignAsset;
  swatch: ColorSwatch;
  size: string;
  quantity: number;
  addons: ProductSpec[];
  subtotal: number;
  discountAmount: number;
  totalPrice: number;
  onClose: () => void;
}

interface ShippingRateRow {
  service: string;
  region: string;
  eta: string;
  rate: string;
}

const LIVE_STRIPE_SHIPPING_RATES: ShippingRateRow[] = [
  {
    service: 'UK Standard Tracked',
    region: 'United Kingdom',
    eta: '3–5 business days',
    rate: '£3.99',
  },
  {
    service: 'International Tracked',
    region: 'Europe & Worldwide',
    eta: '5–10 business days',
    rate: '£8.99',
  },
];

const PACKAGING_BY_PRODUCT: Record<ProductId, string> = {
  tshirt: 'Recyclable poly mailer · UK local fulfillment',
  hoodie: 'Heavyweight tracked parcel · UK local fulfillment',
  cap: 'Crush-proof structured box · UK local fulfillment',
  tote: 'Flat-pack eco mailer · UK local fulfillment',
  mug: 'Smash-proof foam-lined box · UK local fulfillment',
  phonecase: 'Padded protective letterbox pack · UK local fulfillment',
  poster: 'Reinforced corner-guarded gallery box · UK lab dispatch',
};

export const CheckoutOverlay: React.FC<CheckoutOverlayProps> = ({
  product,
  design,
  swatch,
  size,
  quantity,
  addons,
  discountAmount,
  totalPrice,
  onClose,
}) => {
  const [email, setEmail] = useState('');
  const [copiedSpec, setCopiedSpec] = useState(false);

  const primaryStripeUrl = useMemo(
    () =>
      buildStripeCheckoutUrl(
        product,
        design,
        swatch,
        size,
        quantity,
        email || undefined
      ),
    [product, design, swatch, size, quantity, email]
  );

  const addonLinks = useMemo(
    () =>
      addons.map((addon) => ({
        addon,
        url: buildStripeCheckoutUrl(
          addon,
          design,
          swatch,
          addon.defaultSize,
          1,
          email || undefined
        ),
      })),
    [addons, design, swatch, email]
  );

  const shippingPackaging = PACKAGING_BY_PRODUCT[product.id];
  const specSummary = `${quantity}x ${product.displayName} (${size}, ${swatch.name}) — Artwork: ${design.name}`;

  const handleCopySpec = async () => {
    try {
      await navigator.clipboard.writeText(specSummary);
      setCopiedSpec(true);
      window.setTimeout(() => setCopiedSpec(false), 1800);
    } catch {
      // Clipboard may be restricted in some iframes
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Stripe Checkout"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/90 p-4"
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto studio-scroll rounded-2xl border border-amber-400/40 bg-[#0B101C] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.88)]">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <img
              src={ASSETBENCH_APP_ICON}
              alt="AssetBench"
              referrerPolicy="no-referrer"
              className="h-6 w-6 rounded-md shrink-0"
            />
            <Lock className="h-3.5 w-3.5 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">
              Live Stripe Checkout
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3.5">
          {/* Configured Order Summary */}
          <div className="rounded-xl bg-[#060A13] border border-slate-800/90 p-3 text-xs space-y-2">
            <div className="flex items-center gap-2.5">
              <img
                src={design.src}
                alt={design.name}
                referrerPolicy="no-referrer"
                className={`h-10 w-10 rounded-lg object-contain p-1 shrink-0 border border-slate-800 ${
                  design.thumbBg === 'light' ? 'bg-slate-200' : 'bg-[#0B101C]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-white truncate">
                  {quantity} × {product.displayName}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {product.sizeLabel}: <span className="text-amber-300">{size}</span> ·{' '}
                  {swatch.name} · {design.name}
                </p>
              </div>
              <span className="font-mono font-bold tabular-nums text-amber-400 shrink-0">
                £{(product.price * quantity).toFixed(2)}
              </span>
            </div>

            {addons.length > 0 && (
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Selected Add-On Links (Live Stripe)
                </p>
                {addonLinks.map(({ addon, url }) => (
                  <div
                    key={addon.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="text-slate-300 truncate">
                      + {addon.displayName} ({addon.defaultSize})
                    </span>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0"
                    >
                      £{addon.price.toFixed(2)}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}

            {discountAmount > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70 text-emerald-300">
                <span>Estimated 5+ bulk savings (15%)</span>
                <span className="font-mono tabular-nums shrink-0">
                  −£{discountAmount.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-sm font-semibold text-white">
              <span>Item Total (incl. VAT)</span>
              <span className="font-mono tabular-nums text-amber-400">
                £{totalPrice.toFixed(2)}
                <span className="ml-1 text-[10px] font-normal text-slate-400">
                  + postage
                </span>
              </span>
            </div>
          </div>

          {/* Shipping Policy & Dynamic Stripe Postage Table */}
          <section
            aria-label="Shipping Policy"
            className="rounded-xl bg-[#060A13] border border-slate-800/90 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <h4 className="text-[11px] font-bold uppercase tracking-[0.12em] text-white">
                  Shipping Policy
                </h4>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-300/90">
                <Globe className="h-3 w-3" />
                Live Stripe Rates
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-300">
              Postage rates for <span className="text-white font-medium">{product.displayName}</span>{' '}
              are configured directly in our linked Stripe dashboard and applied automatically at
              checkout when you enter your delivery address.
            </p>

            <div className="overflow-hidden rounded-lg border border-slate-800/90 bg-[#080D16]">
              <table className="w-full text-left border-collapse text-[10px]">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider font-mono">
                    <th className="py-1.5 px-2.5 font-semibold">Service</th>
                    <th className="py-1.5 px-2 font-semibold">Delivery</th>
                    <th className="py-1.5 px-2.5 font-semibold text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {LIVE_STRIPE_SHIPPING_RATES.map((row) => (
                    <tr key={row.service} className="text-slate-200">
                      <td className="py-1.5 px-2.5">
                        <div className="font-medium text-white">{row.service}</div>
                        <div className="text-[9px] text-slate-400">{row.region}</div>
                      </td>
                      <td className="py-1.5 px-2 font-mono text-slate-300 whitespace-nowrap">
                        {row.eta}
                      </td>
                      <td className="py-1.5 px-2.5 font-mono font-bold text-amber-300 text-right whitespace-nowrap tabular-nums">
                        {row.rate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-slate-400 pt-0.5">
              <span>{shippingPackaging}</span>
              <span className="font-mono text-slate-300">VAT included · All countries</span>
            </div>
          </section>

          {/* Optional Email Prefill for Stripe */}
          <label className="flex flex-col gap-1 text-[11px] text-slate-300">
            Prefill Receipt Email (optional)
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.co.uk"
              className="rounded-lg border border-slate-700/80 bg-[#060A13] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </label>

          {/* Checkout Spec Reminder */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#060A13] px-2.5 py-2 text-[10px] text-slate-400">
            <span className="truncate">
              Select <strong className="text-slate-200">{size}</strong> &amp; qty{' '}
              <strong className="text-slate-200">{quantity}</strong> at Stripe checkout.
            </span>
            <button
              type="button"
              onClick={handleCopySpec}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B101C] px-1.5 py-0.5 text-[10px] font-medium text-amber-300 hover:border-amber-400/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedSpec ? (
                <>
                  <Check className="h-2.5 w-2.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-2.5 w-2.5" />
                  Copy spec
                </>
              )}
            </button>
          </div>

          {/* Live Primary Stripe Payment Link */}
          <a
            href={primaryStripeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ab-orange-btn mt-0.5 flex w-full items-center justify-center gap-2 rounded-full py-3 text-xs font-extrabold tracking-wide text-white transition-all cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              CONTINUE TO STRIPE CHECKOUT — £{(product.price * quantity).toFixed(2)}
            </span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-90" />
          </a>

          <p className="text-center text-[10px] text-slate-400">
            Exact postage &amp; shipping options confirmed on Stripe · One-off GBP payment incl. VAT
          </p>
        </div>
      </div>
    </div>
  );
};
