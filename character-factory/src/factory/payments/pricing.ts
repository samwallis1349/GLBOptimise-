import type {
  CharacterProject,
  CustomerAccount,
  PhysicsEngineId,
  ProductTier,
  PurchaseRecord,
} from '../types';

export interface ProductTierSpec {
  id: Exclude<ProductTier, 'none'>;
  name: string;
  priceGbp: number;
  incrementalGbp: number;
  subtitle: string;
  badgeText: string;
  deliverables: string[];
}

export interface PhysicsEngineSpec {
  id: PhysicsEngineId;
  name: string;
  engineHint: string;
}

export const PHYSICS_ENGINES: PhysicsEngineSpec[] = [
  { id: 'physx', name: 'PhysX', engineHint: 'Unity / Unreal' },
  { id: 'chaos', name: 'Chaos', engineHint: 'Unreal 5' },
  { id: 'jolt', name: 'Jolt', engineHint: 'Godot 4' },
  { id: 'havok', name: 'Havok', engineHint: 'Unity DOTS' },
  { id: 'bullet', name: 'Bullet', engineHint: 'C++ / Blender' },
  { id: 'rapier', name: 'Rapier', engineHint: 'Web / Three.js' },
];

// Two clear customer-facing packages: Starter (£3) and Game Ready (+£9 / £12 total).
export const PRODUCT_TIERS: ProductTierSpec[] = [
  {
    id: 'starter',
    name: 'Starter',
    priceGbp: 3,
    incrementalGbp: 3,
    subtitle: '1 character · 3 animations · GLB',
    badgeText: '£3',
    deliverables: [
      '1 AI-generated 3D character mesh',
      'Basic geometry validation & humanoid rig',
      '3 animations: Idle, Walk, Run',
      'GLB export & character portrait preview',
      'Free physics engine rig configs (opt-in)',
    ],
  },
  {
    id: 'game_ready',
    name: 'Game Ready',
    priceGbp: 12,
    incrementalGbp: 9,
    subtitle: '+£9 · Full 8 clips · Sprites & FBX',
    badgeText: '£12',
    deliverables: [
      'Everything in Starter (reuses saved character & rig)',
      'Game-ready remesh, multi-LOD & optimised PBR textures',
      'GLB & FBX export + Weapon Baker hand-socket metadata',
      'Full 8-clip pack: Idle, Walk, Run, Attack, Hit, Jump, Victory, Dodge',
      '4-dir & 8-dir isometric sheets (128px & 256px) + pixel-art packs (32–96px)',
      'Engine sprite atlas JSON, individual frames, HUD portraits, turnaround, GIFs & ZIP',
      'Free physics colliders & ragdoll presets for selected engines',
    ],
  },
];

export function isTierPurchased(current: ProductTier, tier: Exclude<ProductTier, 'none'>): boolean {
  const rank: Record<ProductTier, number> = { none: 0, starter: 1, game_ready: 2 };
  return rank[current] >= rank[tier];
}

export function canPurchaseTier(current: ProductTier, target: Exclude<ProductTier, 'none'>): {
  canBuy: boolean;
  reason?: string;
  chargeGbp: number;
  newTotalGbp: number;
} {
  if (isTierPurchased(current, target)) {
    return {
      canBuy: false,
      reason: 'Already owned',
      chargeGbp: 0,
      newTotalGbp: current === 'game_ready' ? 12 : 3,
    };
  }
  if (target === 'starter') {
    return { canBuy: true, chargeGbp: 3, newTotalGbp: 3 };
  }
  if (target === 'game_ready') {
    if (current !== 'starter') {
      return { canBuy: false, reason: 'Purchase Starter (£3) first', chargeGbp: 9, newTotalGbp: 12 };
    }
    return { canBuy: true, chargeGbp: 9, newTotalGbp: 12 };
  }
  return { canBuy: false, reason: 'Unavailable', chargeGbp: 0, newTotalGbp: 0 };
}

export async function confirmTierCheckout(params: {
  characterId: string;
  targetTier: Exclude<ProductTier, 'none'>;
  paymentMethod?: 'card_verified';
}): Promise<{
  verified: boolean;
  purchase: PurchaseRecord;
  character: CharacterProject;
  customer: CustomerAccount;
}> {
  const res = await fetch('/api/payments/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data;
}

export async function verifyServerDownloadEntitlement(characterId: string): Promise<{
  entitled: boolean;
  purchasedTier: ProductTier;
  totalSpentGbp: number;
  entitlementToken: string;
  verifiedReceipts: string[];
}> {
  const res = await fetch('/api/downloads/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ characterId }),
  });
  const data = await res.json();
  if (!res.ok || !data.entitled) {
    throw new Error(data.error || 'Download entitlement check failed.');
  }
  return data;
}
