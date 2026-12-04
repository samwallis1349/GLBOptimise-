import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Mail, Send, X } from 'lucide-react';
import { STUDIO_SERVICES } from '../data/services';
import { AssetBenchLogo } from './AssetBenchLogo';

export const CONTACT_EMAIL = 'sam@assetbench.co.uk';

interface ContactModalProps {
  isOpen: boolean;
  defaultServiceName: string;
  onClose: () => void;
}

export function ContactModal({ isOpen, defaultServiceName, onClose }: ContactModalProps) {
  const [senderEmail, setSenderEmail] = useState('');
  const [topic, setTopic] = useState(defaultServiceName);
  const [message, setMessage] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTopic(defaultServiceName);
      setSubmitted(false);
    }
  }, [isOpen, defaultServiceName]);

  if (!isOpen) return null;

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

  const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    `Asset Bench Studio Inquiry: ${topic}`
  )}&body=${encodeURIComponent(
    message.trim()
      ? `${message.trim()}\n\nReply to: ${senderEmail || '(your email)'}`
      : `Hi Sam,\n\nI'd like to talk about ${topic} on Asset Bench Studio.\n`
  )}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderEmail.trim() || !message.trim()) return;
    setSubmitted(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Contact Sam at Asset Bench"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-md bg-[#0D1322] rounded-2xl border border-white/15 shadow-2xl overflow-hidden text-[#F1F5F9]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-[#090D18]">
          <AssetBenchLogo showStudioTag={false} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          {/* Direct Email Box */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#090D18] border border-white/10 mb-5">
            <div className="min-w-0">
              <div className="text-xs text-[#94A3B8]">Direct to Sam · Asset Bench Production Lead</div>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-mono text-sm font-semibold text-[#FBBF24] hover:underline truncate block mt-0.5"
              >
                {CONTACT_EMAIL}
              </a>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyEmail}
                className="h-9 px-3 rounded-lg bg-[#131B2E] border border-white/12 hover:border-[#F59E0B]/50 text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
              <a
                href={mailtoHref}
                className="h-9 px-3 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-xs font-semibold text-[#06080E] inline-flex items-center gap-1.5 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>
            </div>
          </div>

          {submitted ? (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                    Note queued for Sam ({CONTACT_EMAIL})
                  </h3>
                  <p className="mt-1 text-xs text-[#CBD5E1] leading-relaxed">
                    We saved your message about <span className="font-medium text-white">{topic}</span> and will reply to{' '}
                    <span className="font-medium text-white">{senderEmail}</span>. Need to attach files right away? Open it directly in your mail app below.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={mailtoHref}
                  className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Open in Mail App
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-xl border border-white/15 hover:bg-white/5 text-xs font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                  Have a custom batch or quick question?
                </h3>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Send Sam a quick note and we will get back to you with a clear turnaround and quote.
                </p>
              </div>

              <div>
                <label htmlFor="contact-email" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Your Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="w-full h-10 px-3 text-sm bg-[#090D18] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20"
                />
              </div>

              <div>
                <label htmlFor="contact-topic" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  Service
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#090D18] text-[#F1F5F9] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20"
                >
                  {STUDIO_SERVICES.map((svc) => (
                    <option key={svc.id} value={svc.name}>
                      {svc.name}
                    </option>
                  ))}
                  <option value="Custom Multi-Service Package">Custom Multi-Service Package</option>
                </select>
              </div>

              <div>
                <label htmlFor="contact-msg" className="block text-xs font-medium text-[#CBD5E1] mb-1">
                  What are you working on?
                </label>
                <textarea
                  id="contact-msg"
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="e.g. 40 apparel shots needing hand-cut BG removal before Friday, or 6 Unreal props..."
                  className="w-full px-3 py-2 text-sm bg-[#090D18] text-[#F1F5F9] placeholder:text-[#64748B] border border-white/12 rounded-xl focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[#EF4444] to-[#F97316] hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send Message to Sam
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
