import * as THREE from 'three';

/**
 * ARKit 52 & VRM / FACS canonical blendshape alias map.
 * Maps normalized alphanumeric tokens (e.g. "eyeblinkl" -> "eyeblinkleft").
 */
const BLENDSHAPE_ALIASES = {
  // Eye blink / look / squint / wide
  blinkl: 'eyeblinkleft',
  blinkleft: 'eyeblinkleft',
  eyeblinkl: 'eyeblinkleft',
  blinkr: 'eyeblinkright',
  blinkright: 'eyeblinkright',
  eyeblinkr: 'eyeblinkright',
  blink: 'eyeblink',

  eyelookdownl: 'eyelookdownleft',
  eyelookdownr: 'eyelookdownright',
  eyelookinl: 'eyelookinleft',
  eyelookinr: 'eyelookinright',
  eyelookoutl: 'eyelookoutleft',
  eyelookoutr: 'eyelookoutright',
  eyelookupl: 'eyelookupleft',
  eyelookupr: 'eyelookupright',
  eyesquintl: 'eyesquintleft',
  eyesquintr: 'eyesquintright',
  eyewidel: 'eyewideleft',
  eyewider: 'eyewideright',

  // Jaw
  jawopen: 'jawopen',
  mouthopen: 'jawopen',
  a: 'jawopen',
  aa: 'jawopen',
  jawleft: 'jawleft',
  jawl: 'jawleft',
  jawright: 'jawright',
  jawr: 'jawright',
  jawforward: 'jawforward',

  // Mouth
  mouthclose: 'mouthclose',
  mouthfunnel: 'mouthfunnel',
  mouthpucker: 'mouthpucker',
  mouthleft: 'mouthleft',
  mouthl: 'mouthleft',
  mouthright: 'mouthright',
  mouthr: 'mouthright',
  mouthsmilel: 'mouthsmileleft',
  smilel: 'mouthsmileleft',
  smileleft: 'mouthsmileleft',
  mouthsmiler: 'mouthsmileright',
  smiler: 'mouthsmileright',
  smileright: 'mouthsmileright',
  mouthfrownl: 'mouthfrownleft',
  frownl: 'mouthfrownleft',
  mouthfrownr: 'mouthfrownright',
  frownr: 'mouthfrownright',
  mouthdimplel: 'mouthdimpleleft',
  mouthdimpler: 'mouthdimpleright',
  mouthstretchl: 'mouthstretchleft',
  mouthstretchr: 'mouthstretchright',
  mouthrolllower: 'mouthrolllower',
  mouthrollupper: 'mouthrollupper',
  mouthshruglower: 'mouthshruglower',
  mouthshrugupper: 'mouthshrugupper',
  mouthpressl: 'mouthpressleft',
  mouthpressr: 'mouthpressright',
  mouthlowerdownl: 'mouthlowerdownleft',
  mouthlowerdownr: 'mouthlowerdownright',
  mouthupperupl: 'mouthupperupleft',
  mouthupperupr: 'mouthupperupright',

  // Brow
  browdownl: 'browdownleft',
  browdownr: 'browdownright',
  browinnerup: 'browinnerup',
  browouterupl: 'browouterupleft',
  browouterupr: 'browouterupright',

  // Cheek & Nose & Tongue
  cheekpuff: 'cheekpuff',
  cheeksquintl: 'cheeksquintleft',
  cheeksquintr: 'cheeksquintright',
  nosesneerl: 'nosesneerleft',
  nosesneerr: 'nosesneerright',
  tongueout: 'tongueout',
};

/**
 * Normalizes a blendshape / morph target name so e.g. "eyeBlink_L", "EyeBlinkLeft",
 * "Fcl_EYE_Close_L", "blendShape1.eye_blink_l" all map to "eyeblinkleft".
 */
export function normalizeBlendshapeName(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  // Strip Maya / Blender / CC prefixes like "blendShape1.", "Fcl_ALL_", "bs_", "morph_"
  s = s.replace(/^.*\./, '').replace(/^(fcl_all_|fcl_eye_|fcl_mth_|fcl_brw_|bs_|morph_|face_|vrm_)/i, '');

  // Expand trailing _L / _R / .L / .R / -L / -R before stripping punctuation
  s = s.replace(/([a-z0-9])[_\s.-]+l$/i, '$1Left');
  s = s.replace(/([a-z0-9])[_\s.-]+r$/i, '$1Right');

  const key = s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return BLENDSHAPE_ALIASES[key] || key;
}

/**
 * Collects all meshes under `root` that have `morphTargetDictionary` or `userData.targetNames`.
 */
export function collectMorphMeshes(root) {
  const meshes = [];
  root.traverse((obj) => {
    if ((obj.isMesh || obj.isSkinnedMesh) && obj.morphTargetDictionary && Object.keys(obj.morphTargetDictionary).length > 0) {
      meshes.push(obj);
    }
  });
  return meshes;
}

/**
 * Retargets morphTargetInfluences tracks from `sourceClip` (using `sourceRoot` to resolve
 * numeric morph indices if needed) onto matching morph targets on `targetRoot`.
 *
 * @returns {{ tracks: THREE.KeyframeTrack[], matchedShapes: string[] }}
 */
export function retargetBlendshapeTracks(sourceClip, sourceRoot, targetRoot, timeTransform = null) {
  const targetMeshes = collectMorphMeshes(targetRoot);
  if (!targetMeshes.length) return { tracks: [], matchedShapes: [] };

  // Build reverse index -> shapeName map on source meshes
  const sourceMeshByName = new Map();
  if (sourceRoot) {
    sourceRoot.traverse((obj) => {
      if (obj.morphTargetDictionary) {
        const rev = new Map();
        for (const [k, idx] of Object.entries(obj.morphTargetDictionary)) {
          rev.set(String(idx), k);
          rev.set(k, k);
        }
        sourceMeshByName.set(obj.name, rev);
      }
    });
  }

  // Build normalized lookup on target meshes: normName -> [{ meshName, rawShapeName, index }]
  const targetLookup = new Map();
  for (const mesh of targetMeshes) {
    for (const [shapeName, index] of Object.entries(mesh.morphTargetDictionary)) {
      const norm = normalizeBlendshapeName(shapeName);
      if (!norm) continue;
      if (!targetLookup.has(norm)) targetLookup.set(norm, []);
      targetLookup.get(norm).push({ meshName: mesh.name || 'Mesh', rawShapeName: shapeName, index });
    }
  }

  const outTracks = [];
  const matchedShapes = new Set();

  for (const track of sourceClip.tracks || []) {
    const match = track.name.match(/^([^.]+)\.morphTargetInfluences\[([^\]]+)\]$/);
    if (!match) continue;
    const [, srcMeshName, keyOrIdx] = match;

    let shapeName = keyOrIdx;
    if (/^\d+$/.test(keyOrIdx)) {
      const rev = sourceMeshByName.get(srcMeshName) || [...sourceMeshByName.values()][0];
      if (rev && rev.has(keyOrIdx)) shapeName = rev.get(keyOrIdx);
    }

    const norm = normalizeBlendshapeName(shapeName);
    const targets = targetLookup.get(norm);
    if (!targets || !targets.length) continue;

    // Check if track actually moves (partial clip awareness)
    const vals = track.values;
    let maxVal = 0;
    for (let i = 0; i < vals.length; i++) {
      if (Math.abs(vals[i]) > maxVal) maxVal = Math.abs(vals[i]);
    }
    if (maxVal < 1e-5) continue;

    let times = Float32Array.from(track.times);
    let values = Float32Array.from(track.values);
    if (timeTransform) {
      ({ times, values } = timeTransform(times, values, 1));
    }
    if (!times.length) continue;

    for (const t of targets) {
      matchedShapes.add(t.rawShapeName);
      outTracks.push(
        new THREE.NumberKeyframeTrack(
          `${t.meshName}.morphTargetInfluences[${t.rawShapeName}]`,
          times,
          values
        )
      );
    }
  }

  return { tracks: outTracks, matchedShapes: [...matchedShapes] };
}
