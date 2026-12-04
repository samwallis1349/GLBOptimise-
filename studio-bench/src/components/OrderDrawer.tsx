import React, { useState } from 'react';
import { X, Trash2, Minus, Plus, CheckCircle2, Download, ArrowRight } from 'lucide-react';
import { QueuedServiceItem, formatCurrency } from '../data/services';
import { CONTACT_EMAIL } from './ContactModal';
import { ServiceImage } from './ServiceImage';

interface OrderDrawerProps {
  isOpen: boolean;
  items: QueuedServiceItem[];
  onClose: () => void;
  onUpdateQuantity: (queueId: string, delta: number) => void;
  onRemoveItem: (queueId: string) => void;
  onClearQueue: () => void;
}

interface ConfirmedReceipt {
  jobNumber: string;
  submittedAt: string;
  clientName: string;
  clientEmail: string;
  assetLink: string;
  projectNotes: string;
  items: QueuedServiceItem[];
  total: number;
}

export function OrderDrawer({
  isOpen,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearQueue,
}: OrderDrawerProps) {
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [assetLink, setAssetLink] = useState('');
  const [projectNotes, setProjectNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<ConfirmedReceipt | null>(null);

  if (!isOpen) return null;

  const grandTotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const totalAssetCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientEmail.trim()) {
      setFormError('Please provide your name and email so our desk can deliver finished files.');
      return;
    }
    setFormError('');

    const jobNum = `AB-${Math.floor(4100 + Math.random() * 5800)}`;
    const nextReceipt: ConfirmedReceipt = {
      jobNumber: jobNum,
      submittedAt: new Date().toLocaleString('en-GB', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      clientName: clientName.trim(),
      clientEmail: clientEmail.trim(),
      assetLink: assetLink.trim(),
      projectNotes: projectNotes.trim(),
      items: [...items],
      total: grandTotal,
    };

    setReceipt(nextReceipt);
    onClearQueue();
  };

  const handleDownloadBrief = () => {
    if (!receipt) return;
    const lines = [
      `ASSET BENCH STUDIO PRODUCTION BRIEF — ${receipt.jobNumber}`,
      `Contact: ${CONTACT_EMAIL}`,
      `Submitted: ${receipt.submittedAt}`,
      `Client: ${receipt.clientName} (${receipt.clientEmail})`,
      receipt.assetLink ? `Source Asset Link: ${receipt.assetLink}` : '',
      receipt.projectNotes ? `Project Notes: ${receipt.projectNotes}` : '',
      '',
      'QUEUED SERVICES:',
      ...receipt.items.map(
        (item, idx) =>
          `${idx + 1}. ${item.serviceName} — ${item.tierLabel} / ${item.specLabel} × ${item.quantity} (${item.turnaroundLabel}) = ${formatCurrency(item.lineTotal)}${
            item.addonLabels.length ? `\n   Add-ons: ${item.addonLabels.join(', ')}` : ''
          }${item.fileNames.length ? `\n   Attached files: ${item.fileNames.join(', ')}` : ''}${
            item.notes ? `\n   Notes: ${item.notes}` : ''
          }`
      ),
      '',
      `ESTIMATED TOTAL: ${formatCurrency(receipt.total)}`,
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${receipt.jobNumber.toLowerCase()}-production-brief.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStartNew = () => {
    setReceipt(null);
    setClientName('');
    setClientEmail('');
    setAssetLink('');
    setProjectNotes('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Production order queue"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-lg bg-[#0B101B] text-[#F1F5F9] h-full shadow-2xl border-l border-white/12 flex flex-col">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#080C16]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
              {receipt ? `Job ${receipt.jobNumber} Queued` : 'Asset Bench Order Queue'}
            </h2>
            {!receipt && (
              <p className="text-xs text-[#94A3B8] mt-0.5 font-mono tabular-nums">
                {items.length} {items.length === 1 ? 'service' : 'services'} · {totalAssetCount}{' '}
                {totalAssetCount === 1 ? 'unit' : 'units'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order queue"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {receipt ? (
            <div className="space-y-6">
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-400/30">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-base font-bold text-[#F8FAFC]">
                      Order {receipt.jobNumber} Confirmed — Sent to Asset Bench
                    </h3>
                    <p className="mt-1 text-sm text-[#CBD5E1] leading-relaxed">
                      We prepared your brief for{' '}
                      <span className="font-medium text-white">{receipt.clientEmail}</span>. Sam and the team will verify your files shortly — questions anytime at{' '}
                      <a href={`mailto:${CONTACT_EMAIL}`} className="font-mono text-[#FBBF24] hover:underline">
                        {CONTACT_EMAIL}
                      </a>.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#94A3B8] uppercase tracking-wider mb-3">
                  Queued Deliverables
                </h4>
                <div className="divide-y divide-white/10 border border-white/10 rounded-xl overflow-hidden">
                  {receipt.items.map((item) => (
                    <div key={item.queueId} className="p-3.5 bg-[#0F1626] flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#F8FAFC]">{item.serviceName}</div>
                        <div className="text-xs text-[#94A3B8] mt-0.5">
                          {item.tierLabel} · {item.specLabel} · {item.turnaroundLabel}
                        </div>
                        <div className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                          Qty {item.quantity}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#FBBF24] shrink-0">
                        {formatCurrency(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-baseline justify-between px-1">
                  <span className="text-sm font-semibold text-[#E2E8F0]">Total Quoted</span>
                  <span className="font-mono tabular-nums text-xl font-bold text-[#FBBF24]">
                    {formatCurrency(receipt.total)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadBrief}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-white/15 hover:bg-white/5 text-sm font-semibold text-[#E2E8F0] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Brief (.txt)
                </button>
                <button
                  type="button"
                  onClick={handleStartNew}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  Start New Order
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <p className="font-display text-base font-semibold text-[#F8FAFC]">
                Your production queue is empty
              </p>
              <p className="mt-1.5 text-sm text-[#94A3B8] max-w-xs">
                Configure hand-cut background removal, merch shots, or game-ready assets in Asset Bench Studio to start a job.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-xs font-semibold text-[#06080E] transition-colors cursor-pointer"
              >
                Return to Configurator
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <ul className="divide-y divide-white/10">
                {items.map((item) => (
                  <li key={item.queueId} className="py-4 first:pt-0">
                    <div className="flex gap-3.5">
                      <div className="w-16 h-12 rounded-lg overflow-hidden bg-[#0F1626] shrink-0 border border-white/10">
                        <ServiceImage
                          src={item.imageUrl}
                          alt={item.serviceName}
                          title={item.serviceName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#F8FAFC] truncate">
                            {item.serviceName}
                          </h3>
                          <span className="font-mono tabular-nums text-sm font-semibold text-[#FBBF24] shrink-0">
                            {formatCurrency(item.lineTotal)}
                          </span>
                        </div>
                        <p className="text-xs text-[#94A3B8] mt-0.5">
                          {item.tierLabel} · {item.specLabel} · {item.turnaroundLabel}
                        </p>
                        {item.addonLabels.length > 0 && (
                          <p className="text-xs text-[#94A3B8] mt-0.5">
                            Add-ons: {item.addonLabels.join(', ')}
                          </p>
                        )}
                        {item.fileNames.length > 0 && (
                          <p className="text-xs font-mono text-[#64748B] mt-1 truncate">
                            Files: {item.fileNames.join(', ')}
                          </p>
                        )}
                        {item.notes && (
                          <p className="text-xs text-[#CBD5E1] mt-1 italic">“{item.notes}”</p>
                        )}

                        <div className="mt-3 flex items-center justify-between">
                          <div className="inline-flex items-center border border-white/12 bg-[#0F1626] rounded-lg h-8 px-1">
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.queueId, -1)}
                              aria-label={`Decrease quantity for ${item.serviceName}`}
                              className="w-6 h-6 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center font-mono tabular-nums text-xs font-semibold text-[#F8FAFC]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.queueId, 1)}
                              aria-label={`Increase quantity for ${item.serviceName}`}
                              className="w-6 h-6 flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="flex items-center gap-3">
                            {item.discountPercent > 0 && (
                              <span className="text-xs font-mono tabular-nums text-emerald-400">
                                -{item.discountPercent}% bulk
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.queueId)}
                              aria-label={`Remove ${item.serviceName}`}
                              className="text-xs text-[#64748B] hover:text-red-400 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Client Brief & Handoff Form */}
              <form id="submit-order-form" onSubmit={handleSubmitOrder} className="pt-5 border-t border-white/10 space-y-3.5">
                <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                  Delivery &amp; Asset Handoff Details
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="client-name" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Full Name
                    </label>
                    <input
                      id="client-name"
                      type="text"
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full px-3 py-2 text-sm bg-[#0F1626] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="client-email" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                      Work Email
                    </label>
                    <input
                      id="client-email"
                      type="email"
                      required
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="alex@studio.com"
                      className="w-full px-3 py-2 text-sm bg-[#0F1626] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="asset-link" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Shared Folder Link (Drive, Dropbox, Frame.io — optional)
                  </label>
                  <input
                    id="asset-link"
                    type="url"
                    value={assetLink}
                    onChange={(e) => setAssetLink(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="w-full px-3 py-2 text-sm bg-[#0F1626] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20"
                  />
                </div>

                <div>
                  <label htmlFor="project-notes" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                    Overall Deadline or Style Guide Notes
                  </label>
                  <textarea
                    id="project-notes"
                    rows={2}
                    value={projectNotes}
                    onChange={(e) => setProjectNotes(e.target.value)}
                    placeholder="Any store launch date, engine version, or print shop specs..."
                    className="w-full px-3 py-2 text-sm bg-[#0F1626] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 resize-none"
                  />
                </div>

                {formError && (
                  <p className="text-xs font-medium text-red-400" role="alert">
                    {formError}
                  </p>
                )}
              </form>
            </div>
          )}
        </div>

        {/* Sticky Drawer Footer */}
        {!receipt && items.length > 0 && (
          <div className="px-6 py-4 border-t border-white/10 bg-[#080C16]">
            <div className="flex items-baseline justify-between mb-3">
              <div>
                <div className="text-sm font-semibold text-[#F8FAFC]">Estimated Total</div>
                <div className="text-xs text-[#94A3B8]">Invoice issued upon asset verification</div>
              </div>
              <span className="font-mono tabular-nums text-2xl font-bold text-[#FBBF24]">
                {formatCurrency(grandTotal)}
              </span>
            </div>
            <button
              type="submit"
              form="submit-order-form"
              className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 text-white text-sm font-semibold transition-all cursor-pointer"
            >
              Submit Production Order
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
