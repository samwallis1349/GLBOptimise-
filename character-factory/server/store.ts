import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  CharacterProject,
  CustomerAccount,
  GenerationTask,
  PipelineStageId,
  ProductTier,
  PurchaseRecord,
  StageState,
  StandardModelProject,
} from '../src/factory/types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

export interface PersistedStore {
  customer: CustomerAccount;
  characters: CharacterProject[];
  standardModels: StandardModelProject[];
  purchases: PurchaseRecord[];
  tasks: GenerationTask[];
}

export function isValidSafeId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{4,64}$/.test(id);
}

export function createDefaultStages(now: string, preCompletedStarter = false): Record<PipelineStageId, StageState> {
  if (preCompletedStarter) {
    return {
      generate: { status: 'completed', progress: 100, message: 'Character mesh generated', updatedAt: now },
      validate: { status: 'completed', progress: 100, message: 'Geometry & rig checks passed', updatedAt: now },
      remesh: { status: 'pending', progress: 0, message: 'Unlocks with Game Ready (+£9)', updatedAt: now },
      rig: { status: 'completed', progress: 100, message: '18-bone humanoid rig bound', updatedAt: now },
      animate: { status: 'completed', progress: 100, message: 'Idle, Walk & Run active', updatedAt: now },
      render_sprites: { status: 'pending', progress: 0, message: 'Unlocks with Game Ready (+£9)', updatedAt: now },
      package: { status: 'completed', progress: 100, message: 'Starter GLB pack ready', updatedAt: now },
    };
  }
  return {
    generate: { status: 'pending', progress: 0, message: 'Ready to generate', updatedAt: now },
    validate: { status: 'pending', progress: 0, message: 'Awaiting model', updatedAt: now },
    remesh: { status: 'pending', progress: 0, message: 'Game Ready optimisation', updatedAt: now },
    rig: { status: 'pending', progress: 0, message: 'Humanoid skeleton bind', updatedAt: now },
    animate: { status: 'pending', progress: 0, message: 'Idle, Walk, Run + Combat', updatedAt: now },
    render_sprites: { status: 'pending', progress: 0, message: 'Pixel & Isometric render', updatedAt: now },
    package: { status: 'pending', progress: 0, message: 'ZIP archive assembly', updatedAt: now },
  };
}

/** The Asset Bench robot is the character loaded first (its GLB is served from public/models). */
export const BENCHBOT_ID = 'char_benchbot';

function createInitialStore(): PersistedStore {
  const now = new Date().toISOString();
  const demoCharId = BENCHBOT_ID;

  const demoCharacter: CharacterProject = {
    id: demoCharId,
    customerId: 'cust_studio_01',
    name: 'BenchBot',
    inputMethod: 'text',
    prompt: 'Stylised 3D fantasy adventurer hero with spiky brown hair, crimson neck scarf, charcoal leather tunic with brass belt buckle, steel shoulder pauldrons, gauntlets, and sturdy leather boots in neutral T-pose',
    appearance: 'Athletic stylised proportions, expressive eyes, tousled chestnut hair',
    clothingDetails: 'Red woollen scarf, dark slate tunic, twin leather cross-straps, silver pauldrons, brown combat boots',
    referenceNotes: 'Optimised for isometric ARPG & third-person adventure games',
    style: 'Stylised 3D',
    characterType: 'Humanoid',
    palette: {
      skin: '#E8B594',
      hair: '#6B3E26',
      primaryOutfit: '#34363C',
      secondaryOutfit: '#7D4E2D',
      accent: '#C9322B',
      metal: '#9AA3AE',
      boots: '#5C3721',
    },
    seed: 1349,
    engineMode: process.env.MESHY_API_KEY ? 'meshy_v2' : 'studio_local',
    purchasedTier: 'none',
    totalSpentGbp: 0,
    directionMode: '4-direction',
    spriteResolution: 64,
    physics: { enabled: false, engines: ['physx'] },
    meshyRefs: { glbUrl: '/models/benchbot.glb' },
    stages: {
      generate: { status: 'completed', progress: 100, message: 'Studio preview mesh ready', updatedAt: now },
      validate: { status: 'completed', progress: 100, message: 'Watertight humanoid proportions', updatedAt: now },
      remesh: { status: 'pending', progress: 0, message: 'Game Ready remesh available', updatedAt: now },
      rig: { status: 'completed', progress: 100, message: '18-bone humanoid skeleton bound', updatedAt: now },
      animate: { status: 'completed', progress: 100, message: '3 Starter clips ready to preview', updatedAt: now },
      render_sprites: { status: 'pending', progress: 0, message: 'Game Ready sprites available', updatedAt: now },
      package: { status: 'pending', progress: 0, message: 'Purchase Starter (£3) to unlock export', updatedAt: now },
    },
    unlockedAnimations: ['idle', 'walk', 'run'],
    validationReport: {
      passed: true,
      meshCount: 24,
      vertexCount: 4820,
      triangleCount: 8940,
      dimensions: { width: 0.92, height: 1.76, depth: 0.44 },
      normalsValid: true,
      orientationValid: true,
      uvsPresent: true,
      rigSuitable: true,
      issues: [],
      checkedAt: now,
    },
    rigReport: {
      passed: true,
      boneCount: 18,
      boneNames: [
        'Hips', 'Spine', 'Chest', 'Neck', 'Head',
        'LeftShoulder', 'LeftUpperArm', 'LeftForearm', 'LeftHand',
        'RightShoulder', 'RightUpperArm', 'RightForearm', 'RightHand',
        'LeftThigh', 'LeftShin', 'LeftFoot',
        'RightThigh', 'RightShin', 'RightFoot',
      ].slice(0, 18),
      poseType: 'T-Pose',
      skinWeightsValid: true,
      deformationValidated: true,
      rigPreservedFromStarter: true,
      toolUsed: 'AssetBench Rig Engine + Animation Inspector',
      completedAt: now,
    },
    createdAt: now,
    updatedAt: now,
  };

  const demoProp: StandardModelProject = {
    id: 'prop_guild_lantern',
    customerId: 'cust_studio_01',
    name: 'Guild_Waystone_Lantern',
    category: 'Prop',
    inputMethod: 'text',
    prompt: 'Ornate forged iron fantasy tavern waystone lantern with glowing amber glass core and stone pedestal',
    seed: 4021,
    engineMode: process.env.MESHY_API_KEY ? 'meshy_v2' : 'studio_local',
    options: {
      remesh: true,
      polygonReduction: true,
      textureOptimisation: true,
      targetPolyCount: 4000,
    },
    stats: {
      triangles: 3240,
      vertices: 1712,
      textureRes: '1024x1024',
    },
    status: 'ready',
    createdAt: now,
    updatedAt: now,
  };

  return {
    customer: {
      id: 'cust_studio_01',
      name: 'Studio Creator',
      email: 'creator@assetbench.studio',
      credits: 24,
      planLabel: 'Studio Pay-As-You-Go',
    },
    characters: [demoCharacter],
    standardModels: [demoProp],
    purchases: [],
    tasks: [],
  };
}

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

let memoryStore: PersistedStore | null = null;

export function loadStore(): PersistedStore {
  if (memoryStore) return memoryStore;
  ensureDirs();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStore;
      if (parsed && parsed.customer && Array.isArray(parsed.characters)) {
        // Normalize any legacy 'ultimate' tier characters to 'game_ready' and ensure physics config exists
        parsed.characters = parsed.characters.map((ch) => {
          const rawTier = ch.purchasedTier as string;
          const normalizedTier: ProductTier =
            rawTier === 'ultimate' || rawTier === 'game_ready'
              ? 'game_ready'
              : rawTier === 'starter'
                ? 'starter'
                : 'none';
          return {
            ...ch,
            purchasedTier: normalizedTier,
            physics: ch.physics ?? { enabled: false, engines: ['physx'] },
          };
        });
        if (!parsed.characters.some((c) => c.id === BENCHBOT_ID)) {
          parsed.characters.unshift(createInitialStore().characters[0]);
        }
        memoryStore = parsed;
        return memoryStore;
      }
    } catch {
      // Fall through to re-seed clean store if corrupted
    }
  }
  memoryStore = createInitialStore();
  saveStore(memoryStore);
  return memoryStore;
}

export function saveStore(store: PersistedStore): void {
  ensureDirs();
  memoryStore = store;
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export const TIER_ORDER: ProductTier[] = ['none', 'starter', 'game_ready'];

export function computeUpgradeQuote(currentTier: ProductTier, targetTier: Exclude<ProductTier, 'none'>): {
  allowed: boolean;
  reason?: string;
  incrementalGbp: number;
  totalGbp: number;
} {
  if (currentTier === targetTier || TIER_ORDER.indexOf(currentTier) > TIER_ORDER.indexOf(targetTier)) {
    return {
      allowed: false,
      reason: `Tier "${targetTier}" is already unlocked for this character. Duplicate charges are blocked.`,
      incrementalGbp: 0,
      totalGbp: currentTier === 'game_ready' ? 12 : 3,
    };
  }

  if (targetTier === 'starter') {
    if (currentTier !== 'none') {
      return { allowed: false, reason: 'Starter is already purchased.', incrementalGbp: 0, totalGbp: 3 };
    }
    return { allowed: true, incrementalGbp: 3, totalGbp: 3 };
  }

  if (targetTier === 'game_ready') {
    if (currentTier !== 'starter') {
      return {
        allowed: false,
        reason: 'Customers must purchase Starter (£3) before upgrading to Game Ready (+£9).',
        incrementalGbp: 9,
        totalGbp: 12,
      };
    }
    return { allowed: true, incrementalGbp: 9, totalGbp: 12 };
  }

  return { allowed: false, reason: 'Invalid target tier.', incrementalGbp: 0, totalGbp: 0 };
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}
