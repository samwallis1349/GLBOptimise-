import React from 'react';
import {
  ExternalLink,
  FolderOpen,
  Receipt,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type { CharacterProject, CustomerAccount, PurchaseRecord } from '../factory/types';
import { AssetBenchLogo } from './AssetBenchLogo';

export type DrawerKind = 'saved' | 'purchases' | 'weapon_baker' | null;

interface StudioDrawersProps {
  activeDrawer: DrawerKind;
  customer: CustomerAccount;
  characters: CharacterProject[];
  activeCharacterId: string;
  purchases: PurchaseRecord[];
  weaponBakerUrl: string;
  meshyConfigured: boolean;
  onClose: () => void;
  onSelectCharacter: (id: string) => void;
  onDeleteCharacter: (id: string) => void;
  onBrandLogoUpload: (file: File | undefined) => void;
  onBrandLogoReset: () => void;
}

export const StudioDrawers: React.FC<StudioDrawersProps> = ({
  activeDrawer,
  customer,
  characters,
  activeCharacterId,
  purchases,
  weaponBakerUrl,
  meshyConfigured,
  onClose,
  onSelectCharacter,
  onDeleteCharacter,
  onBrandLogoUpload,
  onBrandLogoReset,
}) => {
  if (!activeDrawer) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-2xl max-h-[84vh] flex flex-col rounded-[24px] ab-outer-frame overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <AssetBenchLogo logoUrl={customer.brandLogoUrl} size="sm" showWordmark={false} />
            <div className="flex items-center gap-2">
              {activeDrawer === 'saved' && <FolderOpen className="w-4 h-4 text-amber-400" />}
              {activeDrawer === 'purchases' && <Receipt className="w-4 h-4 text-amber-400" />}
              {activeDrawer === 'weapon_baker' && <Wrench className="w-4 h-4 text-amber-400" />}
              <h2 className="font-upgrade text-base font-bold text-stone-100">
                {activeDrawer === 'saved' && 'Saved Characters & Studio Brand'}
                {activeDrawer === 'purchases' && 'Purchase History'}
                {activeDrawer === 'weapon_baker' && 'AssetBench Weapon Baker'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-stone-300 cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeDrawer === 'saved' && (
            <>
              <div className="ab-panel rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AssetBenchLogo logoUrl={customer.brandLogoUrl} size="md" showTagline={false} />
                    <div className="h-7 w-px bg-white/10" />
                    <div>
                      <div className="text-sm font-semibold text-stone-100">{customer.name}</div>
                      <div className="text-xs text-stone-400">
                        {customer.email} · {customer.planLabel}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-stone-400">3D Backend Engine</div>
                    <div className="text-xs font-medium text-amber-300 mt-0.5">
                      {meshyConfigured ? 'Meshy API v2 Connected' : 'Local Studio Engine (Add MESHY_API_KEY)'}
                    </div>
                  </div>
                </div>

                {/* Business Logo Uploader */}
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-stone-200">Business Logo Branding</div>
                    <div className="text-[11px] text-stone-400">
                      Upload your PNG, JPG, or WEBP logo to brand the header, upgrade screens &amp; studio modals.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="px-3.5 py-1.5 rounded-full bg-amber-400/18 border border-amber-400/60 text-xs font-semibold text-amber-200 hover:bg-amber-400/28 inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Logo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => onBrandLogoUpload(e.target.files?.[0])}
                      />
                    </label>
                    {customer.brandLogoUrl && (
                      <button
                        type="button"
                        onClick={onBrandLogoReset}
                        className="px-3 py-1.5 rounded-full bg-white/6 border border-white/12 text-xs text-stone-300 hover:text-stone-100 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-stone-300">
                  Saved Characters ({characters.length})
                </div>
                {characters.map((ch) => (
                  <div
                    key={ch.id}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors ${
                      ch.id === activeCharacterId
                        ? 'ab-tier-active'
                        : 'bg-[#171614] border-white/10 hover:border-amber-400/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCharacter(ch.id);
                        onClose();
                      }}
                      className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-black/40 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                        {ch.thumbnailDataUrl ? (
                          <img src={ch.thumbnailDataUrl} alt={ch.name} className="w-full h-full object-contain" />
                        ) : (
                          <User className="w-5 h-5 text-amber-400/60" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-100 truncate">{ch.name}</div>
                        <div className="text-xs text-stone-400 truncate">
                          {ch.style} · {ch.characterType} · Tier:{' '}
                          <span className="text-amber-300 uppercase">
                            {ch.purchasedTier === 'none' ? 'Preview' : ch.purchasedTier.replace('_', ' ')}
                          </span>{' '}
                          (£{ch.totalSpentGbp})
                        </div>
                      </div>
                    </button>
                    {characters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCharacter(ch.id)}
                        className="p-2 rounded-full text-stone-500 hover:text-red-400 hover:bg-white/5 cursor-pointer"
                        aria-label={`Delete ${ch.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {activeDrawer === 'purchases' && (
            <>
              <div className="ab-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-upgrade text-xs text-stone-400">Pay-As-You-Go Studio Billing</div>
                  <div className="font-upgrade text-2xl font-bold text-amber-300 font-mono-tabular mt-0.5">
                    £{purchases.reduce((sum, p) => sum + p.amountGbp, 0)}.00 GBP
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    Direct per-character pricing: Starter (£3) · Game Ready (+£9 / £12 total) · Physics Free
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-stone-400">Verified Orders</div>
                  <div className="font-upgrade font-mono-tabular text-lg font-bold text-stone-100 mt-0.5">
                    {purchases.length}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-stone-300">
                  Server-Verified Purchase History ({purchases.length})
                </div>
                {purchases.length === 0 ? (
                  <div className="ab-panel rounded-2xl p-6 text-center text-xs text-stone-400">
                    No completed purchases yet. Generate a character and unlock Starter (£3) to begin.
                  </div>
                ) : (
                  purchases.map((p) => (
                    <div
                      key={p.id}
                      className="ab-panel rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-stone-100 flex items-center gap-2">
                          <span>{p.characterName}</span>
                          <span className="text-amber-300 uppercase">{p.toTier.replace('_', ' ')}</span>
                        </div>
                        <div className="text-stone-400 mt-0.5 font-mono-tabular">
                          Ref: {p.paymentReference} · {new Date(p.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-tabular text-sm font-semibold text-emerald-400">
                          £{p.amountGbp}.00
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Character Total: £{p.totalCharacterSpendGbp}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeDrawer === 'weapon_baker' && (
            <div className="space-y-4">
              <div className="ab-panel rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-amber-200">
                  Dedicated Equipment &amp; Hand-Attachment Studio
                </h3>
                <p className="text-xs text-stone-300 leading-relaxed">
                  Character Factory stays 100% focused on clean, rig-ready humanoid character production.
                  Never risk distorted hands or broken rigs by baking weapons directly into base character
                  generation. Export your rigged GLB/FBX here and open AssetBench Weapon Baker for:
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs text-stone-200 pt-1">
                  {[
                    'Precision Weapon Fitting',
                    'Left & Right Hand Positioning',
                    'Skeleton Bone Attachment',
                    'Custom Grip Orientation',
                    'Shield & Off-Hand Rigging',
                    'Synchronised Equipment Animation',
                  ].map((feat) => (
                    <div key={feat} className="flex items-center gap-2 bg-black/30 rounded-xl px-3 py-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-stone-400 truncate">{weaponBakerUrl}</span>
                <a
                  href={weaponBakerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ab-amber-btn px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 shrink-0"
                >
                  Open AssetBench Weapon Baker <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
