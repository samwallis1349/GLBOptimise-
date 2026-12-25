import { useState } from 'react';
import {
  LogOut,
  Mail,
  Send,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';

export type EmailZipTarget = 'split-bundle' | 'app-source';

interface SendEmailModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  hasToken: boolean;
  isSigningIn: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  defaultRecipient: string;
  bundleFilename: string;
  onSendConfirmed: (opts: {
    to: string;
    subject: string;
    target: EmailZipTarget;
  }) => Promise<void>;
}

export function SendEmailModal({
  open,
  onClose,
  user,
  hasToken,
  isSigningIn,
  onGoogleSignIn,
  onGoogleSignOut,
  defaultRecipient,
  bundleFilename,
  onSendConfirmed,
}: SendEmailModalProps) {
  const [target, setTarget] = useState<EmailZipTarget>('split-bundle');
  const [recipient, setRecipient] = useState<string>(defaultRecipient);
  const [subject, setSubject] = useState<string>(
    'Model Splitter — 3D Split Assembly & Push-Fit Package',
  );
  const [confirmStep, setConfirmStep] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const attachmentName =
    target === 'app-source'
      ? 'splitfit-app.zip'
      : bundleFilename.endsWith('.zip')
        ? bundleFilename
        : `${bundleFilename.replace(/\.(stl|obj|zip)$/i, '') || 'split_assembly'}.zip`;

  const handleReviewClick = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!recipient.trim() || !recipient.includes('@')) {
      setErrorMsg('Please enter a valid recipient email address.');
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmSend = async () => {
    setErrorMsg(null);
    setIsSending(true);
    try {
      await onSendConfirmed({
        to: recipient.trim(),
        subject: subject.trim() || 'Model Splitter ZIP Package',
        target,
      });
      setConfirmStep(false);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080a10]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-email-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#1f283d] bg-[#111622] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-[#1c2334] pb-3">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 id="send-email-title" className="font-display text-base font-semibold text-[#f1f5f9]">
              Send ZIP via Gmail
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmStep(false);
              onClose();
            }}
            aria-label="Close email dialog"
            className="rounded p-1 text-[#94a3b8] hover:bg-[#151b29] hover:text-[#f1f5f9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!hasToken || !user ? (
          <div className="space-y-4 py-2">
            <p className="text-xs text-slate-300 leading-relaxed">
              Sign in with your Google account to send{' '}
              <span className="font-mono-tabular text-amber-300">{attachmentName}</span> directly
              to your inbox via Gmail.
            </p>

            {/* Official Google Sign-In button markup */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-3 rounded-md border border-[#747775] bg-white px-4 py-2.5 text-sm font-medium text-[#1F1F1F] shadow-sm hover:bg-[#F8F9FA] disabled:opacity-60 cursor-pointer"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 48 48"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          </div>
        ) : confirmStep ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-amber-200">
                Confirm sending email via your Gmail account?
              </p>
              <div className="space-y-1 text-slate-300">
                <div>
                  <span className="text-slate-400">From:</span>{' '}
                  <span className="font-mono-tabular text-white">{user.email}</span>
                </div>
                <div>
                  <span className="text-slate-400">To:</span>{' '}
                  <span className="font-mono-tabular text-white">{recipient}</span>
                </div>
                <div>
                  <span className="text-slate-400">Subject:</span>{' '}
                  <span className="text-white">{subject}</span>
                </div>
                <div>
                  <span className="text-slate-400">Attachment:</span>{' '}
                  <span className="font-mono-tabular text-amber-300">{attachmentName}</span>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSending}
                onClick={() => setConfirmStep(false)}
                className="rounded-md border border-[#222c42] bg-[#151b29] px-3.5 py-2 text-xs font-medium text-[#f1f5f9] hover:bg-[#1c2436] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSending}
                onClick={handleConfirmSend}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-[#0b0e15] hover:bg-[#fbbf24] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{isSending ? 'Sending...' : 'Confirm & Send'}</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReviewClick} className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Signed in as <strong className="text-slate-200">{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Sign out</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-400">ZIP Package to Attach</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTarget('split-bundle')}
                  className={`rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    target === 'split-bundle'
                      ? 'border-amber-500/70 bg-amber-500/15 text-amber-200 font-medium'
                      : 'border-[#1f283d] bg-[#151b29] text-slate-300 hover:text-white'
                  }`}
                >
                  <div>Split Parts Assembly ZIP</div>
                  <div className="text-[11px] text-[#94a3b8] font-mono-tabular truncate mt-0.5">
                    {bundleFilename}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setTarget('app-source')}
                  className={`rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    target === 'app-source'
                      ? 'border-amber-500/70 bg-amber-500/15 text-amber-200 font-medium'
                      : 'border-[#1f283d] bg-[#151b29] text-slate-300 hover:text-white'
                  }`}
                >
                  <div>App Source ZIP</div>
                  <div className="text-[11px] text-[#94a3b8] font-mono-tabular mt-0.5">
                    splitfit-app.zip
                  </div>
                </button>
              </div>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#94a3b8]">Recipient Email</span>
              <input
                type="email"
                required
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md border border-[#222c42] bg-[#151b29] px-3 py-2 text-xs text-[#f1f5f9] focus:border-amber-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#94a3b8]">Subject</span>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-md border border-[#222c42] bg-[#151b29] px-3 py-2 text-xs text-[#f1f5f9] focus:border-amber-500 focus:outline-none"
              />
            </label>

            {errorMsg && (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#222c42] bg-[#151b29] px-3.5 py-2 text-xs font-medium text-[#f1f5f9] hover:bg-[#1c2436] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#f59e0b] px-4 py-2 text-xs font-semibold text-[#0b0e15] hover:bg-[#fbbf24] cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Review & Send</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
