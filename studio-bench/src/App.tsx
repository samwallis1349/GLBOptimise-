import React, { useEffect, useRef, useState } from 'react';
import { Check, Layers } from 'lucide-react';
import {
  QueuedServiceItem,
  STUDIO_SERVICES,
  ServiceConfigState,
  StudioService,
  calculatePriceBreakdown,
  formatCurrency,
  getDefaultConfig,
} from './data/services';
import { AssetBenchLogo } from './components/AssetBenchLogo';
import { ContactModal } from './components/ContactModal';
import { ServiceConfigurator } from './components/ServiceConfigurator';
import { OrderDrawer } from './components/OrderDrawer';

const QUEUE_STORAGE_KEY = 'assetbench_studio_queue_v1';

function getInitialServiceId(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('service');
    if (requested && STUDIO_SERVICES.some((s) => s.id === requested)) {
      return requested;
    }
  }
  return STUDIO_SERVICES[0].id;
}

function loadSavedQueue(): QueuedServiceItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeServiceId, setActiveServiceId] = useState<string>(getInitialServiceId);
  const [configsByService, setConfigsByService] = useState<Record<string, ServiceConfigState>>(
    () => {
      const initial: Record<string, ServiceConfigState> = {};
      for (const svc of STUDIO_SERVICES) {
        initial[svc.id] = getDefaultConfig(svc);
      }
      return initial;
    }
  );
  const [queue, setQueue] = useState<QueuedServiceItem[]>(loadSavedQueue);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [isContactOpen, setIsContactOpen] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Sync exact height to parent /shop page when embedded in an iframe
  useEffect(() => {
    if (typeof window === 'undefined' || window.parent === window) return;
    const postHeight = () => {
      const baseH = rootRef.current?.scrollHeight ?? document.body.scrollHeight;
      const modalMin = isDrawerOpen || isContactOpen ? 680 : 0;
      const height = Math.max(baseH, modalMin);
      window.parent.postMessage({ type: 'assetbench-studio-height', height }, '*');
    };
    postHeight();
    const ro = new ResizeObserver(postHeight);
    if (rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', postHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', postHeight);
    };
  }, [isDrawerOpen, isContactOpen, activeServiceId, queue.length]);

  useEffect(() => {
    try {
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    } catch {
      // Ignore storage quota issues in restricted frames
    }
  }, [queue]);

  const activeService =
    STUDIO_SERVICES.find((s) => s.id === activeServiceId) ?? STUDIO_SERVICES[0];
  const activeConfig = configsByService[activeService.id] ?? getDefaultConfig(activeService);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleUpdateConfig = (updater: (prev: ServiceConfigState) => ServiceConfigState) => {
    setConfigsByService((prev) => ({
      ...prev,
      [activeService.id]: updater(prev[activeService.id] ?? getDefaultConfig(activeService)),
    }));
  };

  const enqueueService = (service: StudioService, config: ServiceConfigState) => {
    const breakdown = calculatePriceBreakdown(service, config);
    const tier = service.tiers.find((t) => t.id === config.tierId) ?? service.tiers[0];
    const spec = service.specs.find((s) => s.id === config.specId) ?? service.specs[0];
    const addonLabels = service.addons
      .filter((a) => config.addonIds.includes(a.id))
      .map((a) => a.label);

    const newItem: QueuedServiceItem = {
      queueId: `${service.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      serviceId: service.id,
      serviceName: service.name,
      categoryLabel: service.categoryLabel,
      imageUrl: service.imageUrl,
      tierLabel: tier.label,
      specLabel: spec.label,
      addonLabels,
      turnaround: config.turnaround,
      turnaroundLabel:
        config.turnaround === 'rush'
          ? `${service.rushHours}h Rush`
          : `${service.standardHours}h Standard`,
      quantity: config.quantity,
      unitPrice: breakdown.unitFinal,
      discountPercent: breakdown.discountPercent,
      lineTotal: breakdown.total,
      notes: config.notes.trim(),
      fileNames: config.attachedFiles.map((f) => f.name),
    };

    setQueue((prev) => [newItem, ...prev]);
    setToastMessage(`Added ${service.shortName} (${formatCurrency(breakdown.total)}) to queue`);
  };

  const handleUpdateQueueQuantity = (queueId: string, delta: number) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.queueId !== queueId) return item;
        const nextQty = Math.max(1, Math.min(500, item.quantity + delta));
        const svc = STUDIO_SERVICES.find((s) => s.id === item.serviceId);
        let nextDiscount = 0;
        if (svc) {
          for (const b of svc.volumeDiscounts) {
            if (nextQty >= b.minQty && b.percentOff > nextDiscount) {
              nextDiscount = b.percentOff;
            }
          }
        }
        const subtotal = item.unitPrice * nextQty;
        const nextTotal = subtotal - Math.round((subtotal * nextDiscount) / 100);
        return {
          ...item,
          quantity: nextQty,
          discountPercent: nextDiscount,
          lineTotal: nextTotal,
        };
      })
    );
  };

  const handleRemoveQueueItem = (queueId: string) => {
    setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  };

  const handleClearQueue = () => {
    setQueue([]);
  };

  return (
    <div ref={rootRef} className="bg-[#06080E] text-[#F1F5F9]">
      {/* Asset Bench Web-Tool Header Bar */}
      <header className="bg-[#0B101B]/95 border-b border-white/10">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AssetBenchLogo />
            <span className="hidden xl:inline-block text-[11px] font-mono uppercase tracking-[0.12em] text-[#94A3B8] border-l border-white/10 pl-3">
              ASSETBENCH.CO.UK · CUSTOM PRODUCTION DESK
            </span>
          </div>

          <nav
            aria-label="Quick services"
            className="hidden md:flex items-center gap-5 text-xs font-medium text-[#94A3B8]"
          >
            <button
              type="button"
              onClick={() => setActiveServiceId('bg-removal')}
              className={`hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeServiceId === 'bg-removal' ? 'text-[#FBBF24] font-semibold' : ''
              }`}
            >
              BG Removal
            </button>
            <button
              type="button"
              onClick={() => setActiveServiceId('merch-shots')}
              className={`hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeServiceId === 'merch-shots' ? 'text-[#FBBF24] font-semibold' : ''
              }`}
            >
              Merch Shots
            </button>
            <button
              type="button"
              onClick={() => setActiveServiceId('game-ready')}
              className={`hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeServiceId === 'game-ready' ? 'text-[#FBBF24] font-semibold' : ''
              }`}
            >
              Game-Ready
            </button>
            <button
              type="button"
              onClick={() => setIsContactOpen(true)}
              className="text-[#FBBF24] hover:text-[#FDE68A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Contact Sam
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 rounded-lg shadow-[0_0_16px_rgba(239,68,68,0.28)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              Order Queue{queue.length > 0 ? ` (${queue.length})` : ''}
            </button>
          </div>
        </div>
      </header>

      {/* Main Asset Bench Studio Services Workbench */}
      <main>
        <ServiceConfigurator
          activeService={activeService}
          config={activeConfig}
          onSelectService={(id) => setActiveServiceId(id)}
          onUpdateConfig={handleUpdateConfig}
          onAddToQueue={() => enqueueService(activeService, activeConfig)}
          onOpenContact={() => setIsContactOpen(true)}
        />
      </main>

      {/* Queue Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-40 max-w-sm bg-[#0F1626] border border-[#F59E0B]/40 text-[#F1F5F9] px-4 py-3 rounded-xl shadow-2xl flex items-center justify-between gap-4 text-xs font-medium"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setToastMessage(null);
              setIsDrawerOpen(true);
            }}
            className="text-[#FBBF24] hover:text-[#FDE68A] underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Queue
          </button>
        </div>
      )}

      {/* Contact Sam Modal */}
      <ContactModal
        isOpen={isContactOpen}
        defaultServiceName={activeService.name}
        onClose={() => setIsContactOpen(false)}
      />

      {/* Slide-Over Order Queue & Checkout Drawer */}
      <OrderDrawer
        isOpen={isDrawerOpen}
        items={queue}
        onClose={() => setIsDrawerOpen(false)}
        onUpdateQuantity={handleUpdateQueueQuantity}
        onRemoveItem={handleRemoveQueueItem}
        onClearQueue={handleClearQueue}
      />
    </div>
  );
}
