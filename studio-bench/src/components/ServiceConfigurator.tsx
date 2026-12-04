import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Mail,
  Maximize2,
  Minus,
  MoveHorizontal,
  Paperclip,
  Plus,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  AttachedFile,
  STUDIO_SERVICES,
  ServiceConfigState,
  StudioService,
  calculatePriceBreakdown,
  formatBytes,
  formatCurrency,
} from '../data/services';
import { CONTACT_EMAIL } from './ContactModal';
import { ServiceImage } from './ServiceImage';

interface ServiceConfiguratorProps {
  activeService: StudioService;
  config: ServiceConfigState;
  onSelectService: (serviceId: string) => void;
  onUpdateConfig: (updater: (prev: ServiceConfigState) => ServiceConfigState) => void;
  onAddToQueue: () => void;
  onOpenContact: () => void;
}

export function ServiceConfigurator({
  activeService,
  config,
  onSelectService,
  onUpdateConfig,
  onAddToQueue,
  onOpenContact,
}: ServiceConfiguratorProps) {
  const [activeMode, setActiveMode] = useState<string>(
    activeService.previewModes[0]?.id ?? 'default'
  );
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [activeSwatchId, setActiveSwatchId] = useState<string>(
    activeService.colorSwatches?.[0]?.id ?? ''
  );
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [isInspectOpen, setIsInspectOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveMode(activeService.previewModes[0]?.id ?? 'default');
    setActiveSwatchId(activeService.colorSwatches?.[0]?.id ?? '');
    setSplitPercent(50);
  }, [activeService.id]);

  const breakdown = calculatePriceBreakdown(activeService, config);
  const activeTier =
    activeService.tiers.find((t) => t.id === config.tierId) ?? activeService.tiers[0];
  const activeSpec =
    activeService.specs.find((s) => s.id === config.specId) ?? activeService.specs[0];
  const activeSwatch = activeService.colorSwatches?.find((sw) => sw.id === activeSwatchId);
  const nextDiscountBracket = activeService.volumeDiscounts.find(
    (b) => config.quantity < b.minQty
  );

  const toggleAddon = (addonId: string) => {
    onUpdateConfig((prev) => ({
      ...prev,
      addonIds: prev.addonIds.includes(addonId)
        ? prev.addonIds.filter((id) => id !== addonId)
        : [...prev.addonIds, addonId],
    }));
  };

  const handleIncomingFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const next: AttachedFile[] = Array.from(fileList)
      .slice(0, 8)
      .map((file) => ({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        sizeLabel: formatBytes(file.size),
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      }));
    onUpdateConfig((prev) => ({
      ...prev,
      attachedFiles: [...prev.attachedFiles, ...next].slice(0, 12),
    }));
  };

  const handleLoadSamples = () => {
    const existing = new Set(config.attachedFiles.map((f) => f.name));
    const samples: AttachedFile[] = activeService.sampleFiles
      .filter((sf) => !existing.has(sf.name))
      .map((sf) => ({
        id: `sample-${sf.name}-${Date.now()}`,
        name: sf.name,
        sizeLabel: sf.sizeLabel,
      }));
    if (samples.length > 0) {
      onUpdateConfig((prev) => ({
        ...prev,
        attachedFiles: [...prev.attachedFiles, ...samples].slice(0, 12),
      }));
    }
  };

  const handleRemoveFile = (fileId: string) => {
    onUpdateConfig((prev) => ({
      ...prev,
      attachedFiles: prev.attachedFiles.filter((f) => f.id !== fileId),
    }));
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
    } catch {
      const el = document.createElement('textarea');
      el.value = CONTACT_EMAIL;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1800);
  };

  const getVisualFilter = (): string => {
    const parts: string[] = [];
    if (activeSwatch && activeSwatch.filterCss !== 'none') {
      parts.push(activeSwatch.filterCss);
    }
    if (activeMode === 'warm') {
      parts.push('sepia(0.14) contrast(1.03) brightness(1.02)');
    } else if (activeMode === 'high-contrast') {
      parts.push('contrast(1.16) saturate(0.95)');
    } else if (activeMode === 'dark') {
      parts.push('brightness(0.86) contrast(1.18)');
    } else if (activeMode === 'mono') {
      parts.push('grayscale(1) contrast(1.35)');
    } else if (activeMode === 'light') {
      parts.push('brightness(1.14) contrast(1.04)');
    } else if (activeMode === 'wireframe') {
      parts.push('saturate(0.35) contrast(1.12) brightness(0.92)');
    }
    return parts.length > 0 ? parts.join(' ') : 'none';
  };

  const isSplitMode = activeMode === 'split';
  const showAlphaBackdrop = activeMode === 'alpha';
  const showDarkBackdrop = activeMode === 'dark';

  const getShortModeLabel = (modeLabel: string) => {
    if (modeLabel.startsWith('Before')) return 'Compare';
    if (modeLabel.startsWith('Alpha')) return 'Alpha';
    if (modeLabel.startsWith('Dark Surface')) return 'Dark BG';
    if (modeLabel.startsWith('Concrete')) return 'Studio';
    if (modeLabel.startsWith('Editorial')) return 'Daylight';
    if (modeLabel.startsWith('Drop')) return 'Contrast';
    if (modeLabel.startsWith('PBR')) return 'PBR';
    if (modeLabel.startsWith('Topology')) return 'Wireframe';
    if (modeLabel.startsWith('UV')) return 'UV Grid';
    return modeLabel.split(' ')[0];
  };

  const renderPreviewCanvas = (large = false) => (
    <div
      className={`relative w-full overflow-hidden select-none border border-white/12 ${
        large ? 'aspect-[4/3] rounded-xl' : 'h-full min-h-[186px] rounded-xl'
      } ${
        showAlphaBackdrop
          ? 'bg-alpha-checker'
          : showDarkBackdrop
          ? 'bg-[#06080E]'
          : 'bg-[#0D1322]'
      }`}
    >
      <ServiceImage
        src={activeService.imageUrl}
        alt={activeService.imageAlt}
        title={activeService.name}
        className="w-full h-full object-cover transition-[filter,transform] duration-200"
        style={{
          filter: isSplitMode ? 'none' : getVisualFilter(),
        }}
      />

      {isSplitMode && (
        <>
          <div
            className="absolute inset-0 overflow-hidden pointer-events-none"
            style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
          >
            <ServiceImage
              src={activeService.imageUrl}
              alt={`${activeService.imageAlt} raw upload`}
              title={activeService.name}
              className="w-full h-full object-cover"
              style={{
                filter:
                  activeService.id === 'bg-removal'
                    ? 'sepia(0.18) brightness(0.84) contrast(0.9) saturate(0.8)'
                    : 'brightness(0.82) contrast(0.85) saturate(0.75)',
              }}
            />
            <span className="absolute bottom-2 left-2 bg-[#06080E]/85 border border-white/15 text-[#F1F5F9] text-[11px] font-medium px-2 py-0.5 rounded-md">
              Before
            </span>
          </div>

          <span className="absolute bottom-2 right-2 bg-[#F59E0B] text-[#06080E] text-[11px] font-bold px-2 py-0.5 rounded-md shadow-xs pointer-events-none">
            After
          </span>

          <div
            className="absolute inset-y-0 w-0.5 bg-[#F59E0B] shadow-[0_0_12px_rgba(245,158,11,0.8)] pointer-events-none"
            style={{ left: `${splitPercent}%` }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[#0B101B] text-[#FBBF24] shadow-md border border-[#F59E0B]/70 flex items-center justify-center">
              <MoveHorizontal className="w-4 h-4" strokeWidth={1.8} />
            </div>
          </div>

          <input
            type="range"
            min={10}
            max={90}
            value={splitPercent}
            onChange={(e) => setSplitPercent(Number(e.target.value))}
            aria-label="Drag to compare before and after"
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
          />
        </>
      )}

      {activeMode === 'wireframe' && (
        <div className="absolute inset-0 overlay-wireframe pointer-events-none" />
      )}
      {activeMode === 'uv' && (
        <div className="absolute inset-0 overlay-uv-grid pointer-events-none" />
      )}
      {activeMode === 'halftone' && (
        <div className="absolute inset-0 overlay-halftone pointer-events-none" />
      )}
      {activeMode === 'grid' && (
        <div className="absolute inset-0 overlay-pixel-grid pointer-events-none" />
      )}

      {!large && (
        <button
          type="button"
          onClick={() => setIsInspectOpen(true)}
          title="View larger preview"
          aria-label="View larger preview"
          className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-lg bg-[#06080E]/80 hover:bg-[#F59E0B] hover:text-[#06080E] text-[#F1F5F9] border border-white/15 flex items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <>
      <section
        id="configurator"
        aria-label="Asset Bench Studio services configurator"
        className="bg-[#0B101B]"
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6">
          {/* Row 1: Service Picker Tabs + Direct Human Contact */}
          <div className="flex items-center justify-between gap-4 py-2.5 border-b border-white/10">
            <div
              className="flex items-center gap-1.5 overflow-x-auto"
              role="tablist"
              aria-label="Choose a service"
            >
              {STUDIO_SERVICES.map((svc) => {
                const isSelected = svc.id === activeService.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectService(svc.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                      isSelected
                        ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/60 shadow-[0_0_12px_rgba(245,158,11,0.16)]'
                        : 'text-[#94A3B8] border-transparent hover:text-[#F8FAFC] hover:bg-white/5'
                    }`}
                  >
                    {svc.shortName}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenContact}
              className="hidden lg:inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#FBBF24] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Need help?</span>
              <span className="font-mono font-medium text-[#F1F5F9] hover:text-[#FBBF24] underline underline-offset-4">
                {CONTACT_EMAIL}
              </span>
            </button>
          </div>

          {/* Row 2: 3-Column Asset Bench Dark Studio Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 py-4 items-stretch">
            {/* Column 1 (3 cols): Visual Sample + Mode Switcher */}
            <div className="lg:col-span-3 flex flex-col gap-2">
              <div className="flex-1 min-h-[186px]">{renderPreviewCanvas(false)}</div>

              <div className="flex items-center justify-between gap-2">
                <div
                  className="inline-flex items-center gap-0.5 p-0.5 bg-[#06080E] border border-white/10 rounded-lg overflow-x-auto max-w-full"
                  role="tablist"
                  aria-label="Preview view"
                >
                  {activeService.previewModes.map((mode) => {
                    const active = activeMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveMode(mode.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#161F33] text-[#FBBF24] border border-[#F59E0B]/40'
                            : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        {getShortModeLabel(mode.label)}
                      </button>
                    );
                  })}
                </div>

                {activeService.colorSwatches && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeService.colorSwatches.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() => setActiveSwatchId(sw.id)}
                        title={sw.label}
                        aria-label={`Color ${sw.label}`}
                        className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                          sw.id === activeSwatchId
                            ? 'border-[#FBBF24] scale-110 ring-2 ring-[#F59E0B]/40'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Column 2 (6 cols): Guided Service Options, Extras & File Upload */}
            <div className="lg:col-span-6 flex flex-col justify-between gap-3 lg:px-1">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-xl sm:text-[22px] font-bold tracking-tight text-[#F8FAFC] leading-tight">
                    {activeService.name}
                  </h2>
                  <span className="text-xs font-mono text-[#94A3B8] whitespace-nowrap">
                    {activeService.specialistRole} · {activeService.deliveredFormats}
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-[#94A3B8] line-clamp-1">
                  {activeService.summary}
                </p>
              </div>

              {/* Step 1 & Step 2 Options Side by Side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <span className="block text-[11px] font-mono uppercase tracking-wider font-semibold text-[#CBD5E1] mb-1.5">
                    1. {activeService.tierLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {activeService.tiers.map((tier) => {
                      const selected = config.tierId === tier.id;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() =>
                            onUpdateConfig((prev) => ({ ...prev, tierId: tier.id }))
                          }
                          title={tier.detail}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? 'border-[#F59E0B]/70 bg-[#F59E0B]/12 text-[#F8FAFC]'
                              : 'border-white/10 bg-[#0F1626] text-[#CBD5E1] hover:border-white/25 hover:bg-[#141D31]'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">
                            {tier.label.split(' (')[0]}
                          </div>
                          <div
                            className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                              selected ? 'text-[#FBBF24]' : 'text-[#64748B]'
                            }`}
                          >
                            {tier.priceDelta === 0
                              ? 'Included'
                              : `+${formatCurrency(tier.priceDelta)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] font-mono uppercase tracking-wider font-semibold text-[#CBD5E1] mb-1.5">
                    2. {activeService.specLabel}
                  </span>
                  <div
                    className={`grid gap-1.5 ${
                      activeService.specs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {activeService.specs.map((spec) => {
                      const selected = config.specId === spec.id;
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onClick={() =>
                            onUpdateConfig((prev) => ({ ...prev, specId: spec.id }))
                          }
                          title={spec.detail}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            selected
                              ? 'border-[#EF4444]/70 bg-[#EF4444]/15 text-[#F8FAFC]'
                              : 'border-white/10 bg-[#0F1626] text-[#CBD5E1] hover:border-white/25 hover:bg-[#141D31]'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{spec.label}</div>
                          <div
                            className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                              selected ? 'text-[#FCA5A5]' : 'text-[#64748B]'
                            }`}
                          >
                            {spec.priceDelta === 0
                              ? 'Standard'
                              : `+${formatCurrency(spec.priceDelta)}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Step 3: Optional Extras */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-[#CBD5E1]">
                  Extras:
                </span>
                {activeService.addons.map((addon) => {
                  const checked = config.addonIds.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] hover:text-white cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAddon(addon.id)}
                        className="h-4 w-4 rounded border-white/20 bg-[#06080E] accent-[#F59E0B] cursor-pointer"
                      />
                      <span className="truncate max-w-[200px]">{addon.label.split(' (')[0]}</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#FBBF24]">
                        +{formatCurrency(addon.price)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {/* File Upload + Notes Strip */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  handleIncomingFiles(e.dataTransfer.files);
                }}
                className={`flex flex-wrap sm:flex-nowrap items-center gap-2 pt-2.5 border-t ${
                  isDraggingOver
                    ? 'border-[#F59E0B] bg-[#F59E0B]/10 rounded-lg px-2'
                    : 'border-white/10'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={activeService.acceptedFiles}
                  onChange={(e) => {
                    handleIncomingFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-3 rounded-lg border border-white/15 bg-[#0F1626] hover:border-[#F59E0B]/60 text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#F59E0B]" />
                  {config.attachedFiles.length > 0
                    ? `${config.attachedFiles.length} ${config.attachedFiles.length === 1 ? 'file' : 'files'}`
                    : 'Upload Files'}
                </button>

                {config.attachedFiles.length === 0 ? (
                  <button
                    type="button"
                    onClick={handleLoadSamples}
                    className="text-xs font-medium text-[#FBBF24] hover:text-[#FDE68A] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Try sample
                  </button>
                ) : (
                  <div className="flex items-center gap-2 overflow-x-auto max-w-[180px] shrink-0">
                    {config.attachedFiles.slice(0, 2).map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 text-xs font-mono text-[#CBD5E1] whitespace-nowrap"
                      >
                        <Paperclip className="w-3 h-3 text-[#F59E0B] shrink-0" />
                        <span className="truncate max-w-[90px]">{f.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(f.id)}
                          aria-label={`Remove ${f.name}`}
                          className="text-[#64748B] hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <input
                  type="text"
                  value={config.notes}
                  onChange={(e) => onUpdateConfig((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Add notes for Sam (e.g. target poly count, Pantone, crop size)..."
                  aria-label="Production notes for Sam"
                  className="flex-1 min-w-[150px] h-9 px-3 text-xs text-[#F1F5F9] placeholder:text-[#64748B] bg-[#06080E] border border-white/10 rounded-lg focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            </div>

            {/* Column 3 (3 cols): Price, Speed, Primary Asset Bench CTA & Talk to Sam */}
            <div className="lg:col-span-3 lg:border-l border-white/10 lg:pl-5 flex flex-col justify-between gap-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="font-mono tabular-nums text-2xl font-bold text-[#F8FAFC]">
                    {formatCurrency(breakdown.total)}
                  </span>
                  <span className="text-xs text-[#94A3B8] ml-1.5 font-mono tabular-nums">
                    {formatCurrency(breakdown.unitFinal)} {activeService.unitLabel}
                  </span>
                </div>
                {breakdown.discountPercent > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-emerald-400 whitespace-nowrap">
                    -{breakdown.discountPercent}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#CBD5E1]">Qty</span>
                    {nextDiscountBracket && breakdown.discountPercent === 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-[#FBBF24]">
                        {nextDiscountBracket.minQty}+ -{nextDiscountBracket.percentOff}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between border border-white/12 rounded-xl bg-[#06080E] h-10 px-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          quantity: Math.max(1, prev.quantity - 1),
                        }))
                      }
                      aria-label="Decrease quantity"
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={config.quantity}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        onUpdateConfig((prev) => ({
                          ...prev,
                          quantity: Number.isNaN(val) ? 1 : Math.min(500, Math.max(1, val)),
                        }));
                      }}
                      aria-label="Quantity"
                      className="w-10 text-center font-mono tabular-nums text-xs font-semibold text-[#F8FAFC] focus:outline-none bg-transparent"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({
                          ...prev,
                          quantity: Math.min(500, prev.quantity + 1),
                        }))
                      }
                      aria-label="Increase quantity"
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#CBD5E1]">Speed</span>
                    <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                      {breakdown.estimatedHours}h
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#06080E] border border-white/10 rounded-xl h-10">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({ ...prev, turnaround: 'standard' }))
                      }
                      className={`rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        config.turnaround === 'standard'
                          ? 'bg-[#161F33] text-[#F8FAFC]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      Std
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateConfig((prev) => ({ ...prev, turnaround: 'rush' }))}
                      className={`rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        config.turnaround === 'rush'
                          ? 'bg-[#F59E0B]/20 text-[#FBBF24] border border-[#F59E0B]/40'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                      Rush
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onAddToQueue}
                  className="w-full h-10 px-4 bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 active:translate-y-[1px] text-white text-sm font-semibold rounded-xl shadow-[0_6px_20px_rgba(239,68,68,0.28)] transition-all whitespace-nowrap cursor-pointer"
                >
                  Add to Queue · {formatCurrency(breakdown.total)}
                </button>

                <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                  <button
                    type="button"
                    onClick={onOpenContact}
                    className="inline-flex items-center gap-1.5 text-[#94A3B8] hover:text-[#FBBF24] transition-colors truncate cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    <span className="truncate">
                      Talk to Sam · <span className="font-mono text-[#E2E8F0]">{CONTACT_EMAIL}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    title={`Copy ${CONTACT_EMAIL}`}
                    aria-label={`Copy ${CONTACT_EMAIL}`}
                    className="p-1 text-[#64748B] hover:text-white rounded transition-colors shrink-0 cursor-pointer"
                  >
                    {copiedEmail ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Expandable Inspection Modal */}
      {isInspectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${activeService.name}`}
        >
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
            onClick={() => setIsInspectOpen(false)}
          />
          <div className="relative z-10 w-full max-w-3xl bg-[#0D1322] rounded-2xl border border-white/15 shadow-2xl overflow-hidden text-[#F1F5F9]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#080C16]">
              <div>
                <h2 className="font-display text-base font-bold text-[#F8FAFC]">
                  {activeService.name} — Sample Preview
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {activeTier.label} · {activeSpec.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsInspectOpen(false)}
                aria-label="Close preview"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {renderPreviewCanvas(true)}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-[#06080E] border border-white/10 rounded-lg">
                  {activeService.previewModes.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setActiveMode(mode.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        activeMode === mode.id
                          ? 'bg-[#161F33] text-[#FBBF24] border border-[#F59E0B]/40'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs font-mono text-[#94A3B8]">
                  {activeService.deliveredFormats}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
