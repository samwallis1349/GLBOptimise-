/**
 * The Vault's free Iso Prompt Builder: the same house style the Vault Artist uses
 * (Habitat server/vaultArtist.js wrap()), so prompts people take to any image
 * generator come back looking like Vault art. Keep the two in step.
 */

export const PROMPT_ANGLES = {
  30: 'true isometric game art, tile edges at 30 degrees, view rotated 45 degrees, orthographic projection, no perspective distortion, parallel edges',
  26.6: '2:1 pixel-art isometric projection (26.6 degree tile edges), view rotated 45 degrees, orthographic projection, parallel edges',
  25: 'isometric game art, tile edges at 25 degrees, view rotated 45 degrees, orthographic projection, parallel edges',
  0: 'straight-on front view, camera level with the subject, orthographic, centred',
  90: 'top-down view, camera straight overhead, orthographic',
};

export const PROMPT_STYLES = {
  painted: { label: 'Hand-painted', words: 'hand-painted game art, soft painterly shading, rich saturated colour' },
  pixel: { label: 'Pixel art', words: 'clean pixel art, crisp hard pixels, limited palette' },
  'low-poly': { label: 'Low-poly 3D', words: 'stylised low-poly 3D render, flat-shaded facets, soft ambient occlusion' },
  cartoon: { label: 'Cartoon', words: 'bold cartoon game art, clean dark outlines, cel shading' },
};

const HOUSE = 'consistent soft key light from the top left, crisp clean edges, high detail, game-ready asset, no text, no letters, no numbers, no logos, no watermark, no signature, no UI, no border, no frame';
const ARCH = 'every doorway, door opening and window is solid flat black with no interior visible, every sign, banner and billboard is blank with no writing on it';
const ISOLATE = 'one single subject, centred, isolated on a plain flat pure white background, no floor, no ground plane, no cast shadow, no scenery, nothing touching the edges, generous empty margin all round';

export const PROMPT_KINDS = {
  building: { label: 'Building', angle: 30, arch: true, isolate: true, say: (p) => `game building: ${p}, the whole building visible including its base`, eg: ['stone watchtower with a lantern', 'sci-fi drone hangar', 'thatched farmhouse'] },
  prop: { label: 'Prop', angle: 30, arch: true, isolate: true, say: (p) => `game prop: ${p}`, eg: ['wooden market stall', 'stack of cargo crates', 'potted basil plant'] },
  vehicle: { label: 'Vehicle', angle: 30, arch: true, isolate: true, say: (p) => `game vehicle: ${p}, the whole vehicle visible`, eg: ['cargo ship with a drone pad', 'hay cart', 'hover bike'] },
  character: { label: 'Character', angle: 30, isolate: true, say: (p) => `full-body game character: ${p}, standing in a neutral pose, the whole figure visible from head to feet`, eg: ['farmer with a straw hat', 'drone mechanic', 'village guard'] },
  creature: { label: 'Creature / pet', angle: 30, isolate: true, say: (p) => `game creature: ${p}, the whole body visible`, eg: ['tiny green dragon', 'fluffy sheep', 'slime blob'] },
  nature: { label: 'Nature', angle: 30, isolate: true, say: (p) => `game nature piece: ${p}`, eg: ['round oak tree', 'mossy boulder', 'row of wheat'] },
  tile: { label: 'Ground tile', angle: 26.6, tile: true, say: (p) => `a single seamless ground tile: ${p}, exactly one diamond-shaped tile filling the frame edge to edge`, eg: ['grass with small flowers', 'cracked stone path', 'shallow beach sand'] },
  map: { label: 'Map / scene', angle: 30, scene: true, say: (p) => `a complete game map scene: ${p}, seen whole, edges fading softly`, eg: ['small tropical island town with a harbour', 'forest clearing with a river', 'desert outpost'] },
  icon: { label: 'Icon', angle: 0, isolate: true, say: (p) => `a single game UI icon: ${p}, bold readable silhouette`, eg: ['gold coin with a leaf emblem', 'heart potion', 'wooden key'] },
};

export const NEGATIVE = 'text, letters, words, watermark, signature, logo, perspective, vanishing point, fisheye, tilted horizon, blurry, cropped, cut off, frame, border, multiple subjects';

/** The full prompt for one set of choices. */
export function buildPrompt({ kind = 'building', subject = '', angle, style = 'painted', arch, isolate }) {
  const k = PROMPT_KINDS[kind] ?? PROMPT_KINDS.building;
  const a = PROMPT_ANGLES[angle] ? angle : k.angle;
  const s = subject.trim() || k.eg[0];
  return [k.say(s), PROMPT_ANGLES[a], PROMPT_STYLES[style]?.words ?? PROMPT_STYLES.painted.words, arch ? ARCH : '', HOUSE, isolate && !k.scene && !k.tile ? ISOLATE : '']
    .filter(Boolean).join(', ');
}
