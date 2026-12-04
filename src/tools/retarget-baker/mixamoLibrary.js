/**
 * Built-in Mixamo & humanoid motion-only GLB library for Retarget Baker.
 * Every clip lives under /animations/mixamo/ as a lightweight skeleton + animation GLB
 * (no mesh or textures), ready for 1-click retargeting onto any rigged humanoid character.
 */

export const MIXAMO_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'locomotion', label: 'Locomotion' },
  { id: 'combat', label: 'Combat' },
  { id: 'parkour', label: 'Parkour' },
  { id: 'emotes', label: 'Emotes' },
];

export const MIXAMO_LIBRARY = [
  // Locomotion
  { id: 'idle', name: 'Idle', category: 'locomotion', file: 'mixamo-idle.glb', rig: 'Mixamo 67' },
  { id: 'walk', name: 'Walk', category: 'locomotion', file: 'mixamo-walk.glb', rig: 'Mixamo 67' },
  { id: 'run', name: 'Run', category: 'locomotion', file: 'mixamo-run.glb', rig: 'Mixamo 67' },
  { id: 'tactical-walk', name: 'Tactical Walk', category: 'locomotion', file: 'mixamo-tactical-walk.glb', rig: 'Mixamo 49' },
  { id: 'tactical-run', name: 'Tactical Run', category: 'locomotion', file: 'mixamo-tactical-run.glb', rig: 'Mixamo 49' },
  { id: 'sneak-pose', name: 'Sneak Pose', category: 'locomotion', file: 'mixamo-sneak-pose.glb', rig: 'Mixamo 67' },
  { id: 'stair-climb', name: 'Fast Stair Climb', category: 'locomotion', file: 'mixamo-stair-climb.glb', rig: 'Mixamo 28' },

  // Combat & Action
  { id: 'attack', name: 'Melee Attack', category: 'combat', file: 'mixamo-attack.glb', rig: 'Humanoid' },
  { id: 'special-ability', name: 'Special Ability', category: 'combat', file: 'mixamo-special-ability.glb', rig: 'Humanoid' },
  { id: 'jump', name: 'Jump', category: 'combat', file: 'mixamo-jump.glb', rig: 'Humanoid' },
  { id: '360-spin-jump', name: '360 Spin Jump', category: 'combat', file: 'mixamo-360-spin-jump.glb', rig: 'Mixamo 28' },
  { id: 'hit-reaction', name: 'Hit Reaction', category: 'combat', file: 'mixamo-hit-reaction.glb', rig: 'Humanoid' },
  { id: 'death', name: 'Death', category: 'combat', file: 'mixamo-death.glb', rig: 'Humanoid' },
  { id: 'air-squat', name: 'Air Squat', category: 'combat', file: 'mixamo-air-squat.glb', rig: 'Mixamo 28' },

  // Parkour & Traversal
  { id: 'rope-swing', name: 'Rope Swing Land', category: 'parkour', file: 'mixamo-rope-swing.glb', rig: 'Mixamo 28' },
  { id: 'rope-backflip', name: 'Rope Backflip', category: 'parkour', file: 'mixamo-rope-backflip.glb', rig: 'Mixamo 28' },
  { id: 'rope-hang', name: 'Rope Hang Idle', category: 'parkour', file: 'mixamo-rope-hang.glb', rig: 'Mixamo 28' },
  { id: 'climb-fall', name: 'Climb & Fall', category: 'parkour', file: 'mixamo-climb-fall.glb', rig: 'Mixamo 28' },

  // Emotes & Dance
  { id: 'samba-dance', name: 'Samba Dance', category: 'emotes', file: 'mixamo-samba-dance.glb', rig: 'Mixamo 65' },
  { id: 'victory', name: 'Victory', category: 'emotes', file: 'mixamo-victory.glb', rig: 'Humanoid' },
  { id: 'agree', name: 'Agree', category: 'emotes', file: 'mixamo-agree.glb', rig: 'Mixamo 67' },
  { id: 'head-shake', name: 'Head Shake', category: 'emotes', file: 'mixamo-head-shake.glb', rig: 'Mixamo 67' },
  { id: 'sad-pose', name: 'Sad Pose', category: 'emotes', file: 'mixamo-sad-pose.glb', rig: 'Mixamo 67' },
  { id: 'talking', name: 'Talking', category: 'emotes', file: 'mixamo-talking.glb', rig: 'Humanoid' },
  { id: 'open-door', name: 'Open Door', category: 'emotes', file: 'mixamo-open-door.glb', rig: 'Mixamo 28' },
];

export const MIXAMO_PACKS = {
  starter: { label: '+ Starter Pack', ids: ['idle', 'walk', 'run', 'jump'] },
  combat: { label: '+ Combat Pack', ids: ['attack', 'special-ability', 'hit-reaction', 'death', 'victory'] },
  emotes: { label: '+ Emotes Pack', ids: ['samba-dance', 'agree', 'head-shake', 'talking'] },
};

const bufferCache = new Map();

export function getLibraryClipById(id) {
  return MIXAMO_LIBRARY.find((c) => c.id === id) || null;
}

export async function fetchLibraryClipFile(clip) {
  const url = `/animations/mixamo/${clip.file}`;
  let bytes = bufferCache.get(url);
  if (!bytes) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${clip.name} (HTTP ${res.status})`);
    bytes = await res.arrayBuffer();
    bufferCache.set(url, bytes);
  }
  return new File([bytes], clip.file, { type: 'model/gltf-binary' });
}
