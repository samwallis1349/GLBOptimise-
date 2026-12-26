/**
 * The path from opening a tool to paying, as daily totals (25 Dec 2026). Only the name of the step is ever sent or
 * kept: no file names, file contents, tool, account or visitor. Counted by worker/steps.js, shown to the owner in the
 * Backroom. The first two were counted already (UsageService.js: open and run).
 */
export const STEPS = [
  ['tool_opened', 'Tool opened'],
  ['file_loaded', 'File loaded'],
  ['export_clicked', 'Export clicked'],
  ['signin_shown', 'Sign-in prompt shown'],
  ['signed_in', 'Signed in'],
  ['signin_closed', 'Sign-in prompt closed'],
  ['export_completed', 'Export completed'],
  ['limit_reached', 'Limit reached'],
  ['checkout_started', 'Checkout started'],
  ['payment_completed', 'Payment completed'],
];
/** What a browser may report. Payments are counted by the server, from Stripe. */
export const BROWSER_STEPS = new Set(['export_clicked', 'signin_shown', 'signin_closed', 'signed_in', 'export_completed', 'limit_reached', 'checkout_started']);
