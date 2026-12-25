export type PlanTier = 'free' | 'individual' | 'full-access' | 'lifetime';

export interface DownloadGateState {
  freeLimit: number;
  downloadsUsed: number;
  tier: PlanTier;
}

const STORAGE_KEY = 'assetbench_download_gate_v1';
const FREE_LIMIT = 10;

export function getDownloadGateState(): DownloadGateState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { freeLimit: FREE_LIMIT, downloadsUsed: 0, tier: 'free' };
    }
    const parsed = JSON.parse(raw) as Partial<DownloadGateState>;
    const tier: PlanTier =
      parsed.tier === 'individual' || parsed.tier === 'full-access' || parsed.tier === 'lifetime'
        ? parsed.tier
        : 'free';
    const downloadsUsed = Math.max(0, Math.min(999, Number(parsed.downloadsUsed) || 0));
    return { freeLimit: FREE_LIMIT, downloadsUsed, tier };
  } catch {
    return { freeLimit: FREE_LIMIT, downloadsUsed: 0, tier: 'free' };
  }
}

export function saveDownloadGateState(state: DownloadGateState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function getFreeDownloadsRemaining(state: DownloadGateState): number {
  if (state.tier !== 'free') return Infinity;
  return Math.max(0, state.freeLimit - state.downloadsUsed);
}

export function canDownload(state: DownloadGateState): boolean {
  return state.tier !== 'free' || state.downloadsUsed < state.freeLimit;
}

export function hasFullAccess(state: DownloadGateState): boolean {
  return state.tier === 'full-access' || state.tier === 'lifetime';
}

export function consumeDownload(state: DownloadGateState): DownloadGateState {
  if (state.tier !== 'free') return state;
  const next: DownloadGateState = {
    ...state,
    downloadsUsed: state.downloadsUsed + 1,
  };
  saveDownloadGateState(next);
  return next;
}

export function upgradeTier(tier: PlanTier): DownloadGateState {
  const current = getDownloadGateState();
  const next: DownloadGateState = {
    ...current,
    tier,
  };
  saveDownloadGateState(next);
  return next;
}
