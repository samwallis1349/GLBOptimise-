import * as THREE from 'three';

const PRESET_STORAGE_KEY = 'ab_cea_physics_presets_v1';

const FLEX_BONE_RE = /strap|rope|belt|pouch|cloth|cape|tail|ribbon|sling|chain|tassel|dangle|pend|cord|lace|flap|skirt|scarf|hair|lower|tip|mid|end|flex|soft/i;

/**
 * Curated, sensible default physics presets for standard equipment archetypes.
 * All values live within standard bounded ranges and map directly to DEFAULT_MOTION_PARAMS.
 */
export const EQUIPMENT_PHYSICS_PRESETS = [
  {
    id: 'backpack',
    label: 'Rigid Backpack',
    description: 'Snug vertical bounce & subtle torso sway with body collision',
    params: {
      enabled: true,
      mode: 'rigid',
      preset: 'gravity',
      strength: 58,
      bounce: 52,
      sway: 34,
      gravity: 60,
      stiffness: 18,
      damping: 0.44,
      maxAngleDeg: 14,
      maxDisplacement: 0.055,
      chainFlex: 0.4,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 0,
    },
  },
  {
    id: 'backpack-straps',
    label: 'Backpack + Straps',
    description: 'Firm pack body with flexible secondary-bone straps & buckles',
    params: {
      enabled: true,
      mode: 'flexible',
      preset: 'gravity',
      strength: 66,
      bounce: 50,
      sway: 46,
      gravity: 78,
      stiffness: 14,
      damping: 0.36,
      maxAngleDeg: 26,
      maxDisplacement: 0.065,
      chainFlex: 1.35,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 8,
    },
  },
  {
    id: 'weapon-sling',
    label: 'Weapon Sling',
    description: 'Pendulum hang & forward/back momentum lag on shoulder or hip',
    params: {
      enabled: true,
      mode: 'flexible',
      preset: 'gravity',
      strength: 72,
      bounce: 42,
      sway: 68,
      gravity: 88,
      stiffness: 11,
      damping: 0.30,
      maxAngleDeg: 32,
      maxDisplacement: 0.085,
      chainFlex: 1.15,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 0,
    },
  },
  {
    id: 'belt-pouches',
    label: 'Belt & Pouches',
    description: 'Lively hip-mounted bounce with independent dangling pouches',
    params: {
      enabled: true,
      mode: 'flexible',
      preset: 'bounce',
      strength: 74,
      bounce: 72,
      sway: 58,
      gravity: 75,
      stiffness: 15,
      damping: 0.32,
      maxAngleDeg: 28,
      maxDisplacement: 0.075,
      chainFlex: 1.3,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 5,
    },
  },
  {
    id: 'shield',
    label: 'Arm Shield',
    description: 'Tight rigid damping with crisp arm-swing inertia and torso clearance',
    params: {
      enabled: true,
      mode: 'rigid',
      preset: 'sway',
      strength: 52,
      bounce: 26,
      sway: 48,
      gravity: 30,
      stiffness: 18,
      damping: 0.45,
      maxAngleDeg: 12,
      maxDisplacement: 0.036,
      chainFlex: 0.2,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 0,
    },
  },
  {
    id: 'armour',
    label: 'Armour Plate',
    description: 'Heavy pauldrons or plates with crisp micro-jolt return',
    params: {
      enabled: true,
      mode: 'rigid',
      preset: 'bounce',
      strength: 34,
      bounce: 28,
      sway: 20,
      gravity: 30,
      stiffness: 26,
      damping: 0.62,
      maxAngleDeg: 8,
      maxDisplacement: 0.025,
      chainFlex: 0.2,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 0,
    },
  },
  {
    id: 'hanging',
    label: 'Straps / Fabric',
    description: 'Soft multi-bone chain for ropes, loose cloth, capes & ribbons',
    params: {
      enabled: true,
      mode: 'flexible',
      preset: 'gravity',
      strength: 82,
      bounce: 48,
      sway: 76,
      gravity: 92,
      stiffness: 9,
      damping: 0.26,
      maxAngleDeg: 38,
      maxDisplacement: 0.10,
      chainFlex: 1.65,
      bodyCollision: true,
      floorCollision: true,
      equipCollision: true,
      windStrength: 22,
    },
  },
];

export function getEquipmentPresetById(id) {
  return EQUIPMENT_PHYSICS_PRESETS.find((p) => p.id === id) || null;
}

/**
 * Loads user-saved physics presets from localStorage (returns [] safely in non-DOM envs).
 */
export function loadSavedPhysicsPresets() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PRESET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p.name === 'string' && p.params) : [];
  } catch {
    return [];
  }
}

export function saveCustomPhysicsPreset(name, params) {
  const cleanName = String(name || '').trim().slice(0, 40);
  if (!cleanName) return null;
  const id = `custom:${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
  const entry = {
    id,
    name: cleanName,
    savedAt: Date.now(),
    params: { ...params },
  };
  try {
    if (typeof localStorage !== 'undefined') {
      const list = loadSavedPhysicsPresets().filter((p) => p.id !== id);
      list.unshift(entry);
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(list.slice(0, 24)));
    }
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export function deleteCustomPhysicsPreset(id) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const next = loadSavedPhysicsPresets().filter((p) => p.id !== id);
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

/**
 * Analyzes an equipment rig's bone hierarchy and automatically identifies
 * secondary bone chains (straps, ropes, hanging belts, pouches, tails, etc.)
 * plus parent-index links for progressive parent-to-child secondary motion.
 *
 * @param {object} rig - buildEquipmentRig() output
 * @returns {{
 *   chains: Array<{
 *     id: string,
 *     name: string,
 *     boneIndices: number[],
 *     boneNames: string[],
 *     autoFlexible: boolean,
 *     length: number,
 *   }>,
 *   parentIndices: number[],
 *   boneToChainId: Map<number, string>,
 *   defaultConstraints: Record<string, { enabled: boolean, maxAngleDeg: number | null, stiffnessScale: number, flexibility: number }>,
 * }}
 */
export function detectBoneChains(rig) {
  const bones = rig?.bones || [];
  if (!bones.length) {
    return {
      chains: [],
      parentIndices: [],
      boneToChainId: new Map(),
      defaultConstraints: {},
    };
  }

  const indexByBone = new Map();
  bones.forEach((b, i) => indexByBone.set(b, i));

  // Resolve each bone's direct parent index inside rig.bones (-1 for root)
  const parentIndices = bones.map((b, i) => {
    if (i === 0) return -1;
    let cur = b.parent;
    while (cur) {
      if (indexByBone.has(cur)) return indexByBone.get(cur);
      cur = cur.parent;
    }
    return 0;
  });

  // Build children adjacency list
  const childrenOf = bones.map(() => []);
  for (let i = 1; i < bones.length; i++) {
    const pIdx = parentIndices[i];
    if (pIdx >= 0 && pIdx < bones.length) {
      childrenOf[pIdx].push(i);
    }
  }

  const chains = [];
  const boneToChainId = new Map();
  const visited = new Set([0]);

  const makeChainLabel = (indices, seq) => {
    const first = bones[indices[0]]?.name || `Chain ${seq}`;
    const cleaned = first
      .replace(/^AB_Equip_/i, '')
      .replace(/[_\-.]+0?\d+$/i, '')
      .replace(/[_\-.]+/g, ' ')
      .trim();
    const base = cleaned || `Chain ${seq}`;
    return indices.length > 1 ? `${base} (${indices.length} bones)` : base;
  };

  // Start a chain from each direct child of root (index 0) and follow linear segments;
  // when a node branches into multiple children, each branch starts its own sub-chain.
  const queue = [...childrenOf[0]];
  let chainSeq = 1;

  while (queue.length) {
    const startIdx = queue.shift();
    if (visited.has(startIdx)) continue;

    const boneIndices = [];
    let cur = startIdx;
    while (cur !== undefined && !visited.has(cur)) {
      visited.add(cur);
      boneIndices.push(cur);
      const kids = childrenOf[cur];
      if (kids.length === 1) {
        cur = kids[0];
      } else {
        for (const k of kids) queue.push(k);
        break;
      }
    }

    if (boneIndices.length > 0) {
      const boneNames = boneIndices.map((idx) => bones[idx].name || `Bone_${idx}`);
      const nameMatchesFlex = boneNames.some((n) => FLEX_BONE_RE.test(n));
      const autoFlexible = nameMatchesFlex || boneIndices.length >= 2 || bones.length >= 3;
      const id = `chain_${chainSeq}`;
      chains.push({
        id,
        name: makeChainLabel(boneIndices, chainSeq),
        boneIndices,
        boneNames,
        autoFlexible,
        length: boneIndices.length,
      });
      for (const idx of boneIndices) boneToChainId.set(idx, id);
      chainSeq += 1;
    }
  }

  const defaultConstraints = {};
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    const name = b.name || `Bone_${i}`;
    defaultConstraints[name] = {
      enabled: true,
      maxAngleDeg: null, // null = inherit global swing limit
      stiffnessScale: 1.0,
      flexibility: 1.0,
    };
  }

  return { chains, parentIndices, boneToChainId, defaultConstraints };
}

/**
 * Lightweight procedural character-root preview driver for live physics testing.
 * Drives realistic motion for Idle, Walk, Run, Jump, Turn, and Stop actions,
 * and cleanly restores the exact original character root transform when cleared.
 */
export class PreviewMotionDriver {
  constructor() {
    this.activeAction = null; // null | 'idle' | 'walk' | 'run' | 'jump' | 'turn' | 'stop'
    this.time = 0;
    this.hasBase = false;
    this._basePos = new THREE.Vector3();
    this._baseQuat = new THREE.Quaternion();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  start(actionType, characterRoot, { proceduralFallback = true } = {}) {
    if (!characterRoot) return;
    if (!this.hasBase) {
      this._basePos.copy(characterRoot.position);
      this._baseQuat.copy(characterRoot.quaternion);
      this.hasBase = true;
    } else {
      characterRoot.position.copy(this._basePos);
      characterRoot.quaternion.copy(this._baseQuat);
    }
    this.activeAction = proceduralFallback ? actionType : null;
    this.time = 0;
    characterRoot.updateMatrixWorld(true);
  }

  /**
   * Restores the character root to its exact original rest transform.
   */
  clear(characterRoot) {
    if (characterRoot && this.hasBase) {
      characterRoot.position.copy(this._basePos);
      characterRoot.quaternion.copy(this._baseQuat);
      characterRoot.updateMatrixWorld(true);
    }
    this.activeAction = null;
    this.time = 0;
    this.hasBase = false;
  }

  /**
   * Updates procedural root motion on `characterRoot` for actions like Turn, Stop,
   * or fallback Idle/Walk/Run/Jump when a character GLB lacks that clip.
   */
  step(dt, characterRoot) {
    if (!this.activeAction || !characterRoot || !this.hasBase) return;
    const h = Math.min(Math.max(dt || 0, 0), 0.1);
    this.time += h;
    const t = this.time;

    let dx = 0;
    let dy = 0;
    let dz = 0;
    let pitch = 0;
    let yaw = 0;
    let roll = 0;

    switch (this.activeAction) {
      case 'idle': {
        dy = Math.sin(t * 2.4) * 0.012;
        roll = Math.sin(t * 1.2) * 0.025;
        break;
      }
      case 'walk': {
        const w = t * 5.8;
        dy = Math.abs(Math.sin(w)) * 0.045;
        dx = Math.sin(w) * 0.028;
        yaw = Math.sin(w) * 0.12;
        roll = Math.sin(w) * 0.05;
        pitch = 0.04 + Math.cos(w * 2) * 0.025;
        break;
      }
      case 'run': {
        const w = t * 9.5;
        dy = Math.abs(Math.sin(w)) * 0.11;
        dx = Math.sin(w) * 0.045;
        dz = Math.cos(w * 2) * 0.035;
        pitch = 0.12 + Math.sin(w * 2) * 0.055;
        yaw = Math.sin(w) * 0.22;
        roll = Math.sin(w) * 0.08;
        break;
      }
      case 'jump': {
        const cycle = t % 1.35;
        if (cycle < 0.2) {
          // Crouch anticipation
          const p = cycle / 0.2;
          dy = -0.10 * Math.sin(p * Math.PI);
          pitch = 0.14 * Math.sin(p * Math.PI);
        } else if (cycle < 0.85) {
          // Parabolic jump arc
          const p = (cycle - 0.2) / 0.65;
          dy = 4 * 0.42 * p * (1 - p);
          pitch = -0.10 * Math.sin(p * Math.PI);
        } else if (cycle < 1.05) {
          // Landing shock compression
          const p = (cycle - 0.85) / 0.2;
          dy = -0.09 * Math.sin(p * Math.PI);
          pitch = 0.16 * Math.sin(p * Math.PI);
        }
        break;
      }
      case 'turn': {
        // Snappy 180° left-right pivot turns to showcase swing inertia & straps whipping
        const w = t * 2.6;
        yaw = Math.sin(w) * 1.65; // ~±95°
        roll = -Math.cos(w) * 0.09;
        dx = Math.sin(w) * 0.04;
        dy = Math.abs(Math.sin(w * 2)) * 0.025;
        break;
      }
      case 'stop': {
        // 0.0–0.85s brisk forward stride, then sudden dead stop to inspect overshoot & clean settling
        const cycle = t % 2.4;
        if (cycle < 0.85) {
          const p = cycle / 0.85;
          const speedEnv = Math.sin(p * Math.PI * 0.5);
          dz = p * 0.48;
          dy = Math.abs(Math.sin(cycle * 10.5)) * 0.075 * speedEnv;
          pitch = 0.11 * speedEnv;
          roll = Math.sin(cycle * 10.5) * 0.06 * speedEnv;
        } else if (cycle < 1.02) {
          // Sharp braking lean
          const p = (cycle - 0.85) / 0.17;
          dz = 0.48 + 0.03 * Math.sin(p * Math.PI * 0.5);
          dy = -0.04 * Math.sin(p * Math.PI);
          pitch = -0.09 * Math.sin(p * Math.PI);
        } else if (cycle < 2.15) {
          // Completely stationary so user watches equipment settle cleanly to rest
          dz = 0.51;
        } else {
          // Smooth return to origin for next stop test
          const p = (cycle - 2.15) / 0.25;
          dz = THREE.MathUtils.lerp(0.51, 0, p * p * (3 - 2 * p));
        }
        break;
      }
      default:
        break;
    }

    characterRoot.position.set(
      this._basePos.x + dx,
      this._basePos.y + dy,
      this._basePos.z + dz,
    );
    this._tmpEuler.set(pitch, yaw, roll, 'YXZ');
    this._tmpQuat.setFromEuler(this._tmpEuler);
    characterRoot.quaternion.copy(this._baseQuat).multiply(this._tmpQuat);
    characterRoot.updateMatrixWorld(true);
  }
}
