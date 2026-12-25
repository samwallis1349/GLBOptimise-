import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type {
  CharacterPalette,
  CharacterProject,
  CharacterStyle,
  StandardModelCategory,
} from '../types';

export interface CharacterBones {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  scarfTail: THREE.Group;
  leftShoulder: THREE.Group;
  leftUpperArm: THREE.Group;
  leftForearm: THREE.Group;
  leftHand: THREE.Group;
  rightShoulder: THREE.Group;
  rightUpperArm: THREE.Group;
  rightForearm: THREE.Group;
  rightHand: THREE.Group;
  leftThigh: THREE.Group;
  leftShin: THREE.Group;
  leftFoot: THREE.Group;
  rightThigh: THREE.Group;
  rightShin: THREE.Group;
  rightFoot: THREE.Group;
}

export interface MappedExternalBone {
  bone: THREE.Object3D;
  restRot: THREE.Euler;
  restPos: THREE.Vector3;
}

export type MappedExternalBones = Partial<
  Record<
    | 'hips'
    | 'spine'
    | 'chest'
    | 'head'
    | 'leftUpperArm'
    | 'rightUpperArm'
    | 'leftForearm'
    | 'rightForearm'
    | 'leftThigh'
    | 'rightThigh'
    | 'leftShin'
    | 'rightShin',
    MappedExternalBone
  >
>;

export interface RiggedCharacterHandle {
  root: THREE.Group;
  bones: CharacterBones;
  mixer?: THREE.AnimationMixer;
  externalClips?: THREE.AnimationClip[];
  externalPivot?: THREE.Group;
  mappedBones?: MappedExternalBones;
  activeClipName?: string;
  isExternalGlb: boolean;
  skeletonHelper: THREE.Group;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createCanvasFabricTexture(baseHex: string, accentHex: string, roughNoise = 14): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle woven fabric/leather grain
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = accentHex;
    for (let y = 0; y < 256; y += 6) {
      ctx.fillRect(0, y, 256, 1);
    }
    for (let x = 0; x < 256; x += 6) {
      ctx.fillRect(x, 0, 1, 256);
    }
    ctx.globalAlpha = 0.06;
    for (let i = 0; i < 650; i++) {
      const rx = (i * 73) % 256;
      const ry = (i * 137) % 256;
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#000000';
      ctx.fillRect(rx, ry, roughNoise > 10 ? 2 : 1, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function derivePaletteFromPrompt(prompt: string, style: CharacterStyle): CharacterPalette {
  const p = prompt.toLowerCase();
  const base: CharacterPalette = {
    skin: '#E8B594',
    hair: '#6B3E26',
    primaryOutfit: '#34363C',
    secondaryOutfit: '#7D4E2D',
    accent: '#C9322B',
    metal: '#9AA3AE',
    boots: '#5C3721',
  };

  if (p.includes('sci-fi') || style === 'Sci-fi' || p.includes('cyber') || p.includes('mech')) {
    base.primaryOutfit = '#27303D';
    base.secondaryOutfit = '#414C5C';
    base.accent = '#F59E0B';
    base.metal = '#C5D1DF';
    base.boots = '#1E242E';
  }
  if (p.includes('emerald') || p.includes('forest') || p.includes('ranger') || p.includes('elf')) {
    base.primaryOutfit = '#2B4236';
    base.accent = '#3DA36D';
    base.secondaryOutfit = '#6D492C';
  }
  if (p.includes('frost') || p.includes('ice') || p.includes('cobalt') || p.includes('blue')) {
    base.primaryOutfit = '#24344D';
    base.accent = '#3B82F6';
    base.hair = '#D8E3F2';
  }
  if (p.includes('gold') || p.includes('paladin') || p.includes('royal') || p.includes('knight')) {
    base.primaryOutfit = '#383B45';
    base.metal = '#D9A441';
    base.accent = '#B8292F';
  }
  if (p.includes('shadow') || p.includes('assassin') || p.includes('dark') || p.includes('rogue')) {
    base.primaryOutfit = '#1F2026';
    base.secondaryOutfit = '#3B2F2F';
    base.accent = '#A8263C';
    base.hair = '#222126';
  }
  if (p.includes('blonde') || p.includes('golden hair')) {
    base.hair = '#D9A94E';
  } else if (p.includes('silver hair') || p.includes('white hair')) {
    base.hair = '#DCE1E8';
  } else if (p.includes('red hair') || p.includes('ginger')) {
    base.hair = '#A83F24';
  }
  if (p.includes('violet') || p.includes('mage') || p.includes('arcane')) {
    base.primaryOutfit = '#352B4A';
    base.accent = '#E8A838';
  }

  return base;
}

export async function extractPaletteFromImage(dataUrl: string): Promise<CharacterPalette> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(derivePaletteFromPrompt('', 'Stylised 3D'));
        return;
      }
      ctx.drawImage(img, 0, 0, 48, 48);
      const sampleHex = (x: number, y: number, fallback: string): string => {
        const d = ctx.getImageData(x, y, 1, 1).data;
        if (d[3] < 40) return fallback;
        const toHex = (n: number) => n.toString(16).padStart(2, '0');
        return `#${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`;
      };
      resolve({
        skin: '#E6B392',
        hair: sampleHex(24, 9, '#6B3E26'),
        primaryOutfit: sampleHex(24, 24, '#34363C'),
        secondaryOutfit: sampleHex(18, 30, '#7D4E2D'),
        accent: sampleHex(24, 17, '#C9322B'),
        metal: '#A6B0BD',
        boots: sampleHex(20, 41, '#5C3721'),
      });
    };
    img.onerror = () => resolve(derivePaletteFromPrompt('', 'Stylised 3D'));
    img.src = dataUrl;
  });
}

function buildSkeletonVisual(bones: CharacterBones): THREE.Group {
  const helper = new THREE.Group();
  helper.name = 'RigSkeletonOverlay';
  helper.visible = false;

  const jointMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false });
  const boneMat = new THREE.LineBasicMaterial({ color: 0xfde68a, depthTest: false });

  const bonePairs: Array<[THREE.Object3D, THREE.Object3D]> = [
    [bones.hips, bones.spine],
    [bones.spine, bones.chest],
    [bones.chest, bones.neck],
    [bones.neck, bones.head],
    [bones.chest, bones.leftShoulder],
    [bones.leftShoulder, bones.leftUpperArm],
    [bones.leftUpperArm, bones.leftForearm],
    [bones.leftForearm, bones.leftHand],
    [bones.chest, bones.rightShoulder],
    [bones.rightShoulder, bones.rightUpperArm],
    [bones.rightUpperArm, bones.rightForearm],
    [bones.rightForearm, bones.rightHand],
    [bones.hips, bones.leftThigh],
    [bones.leftThigh, bones.leftShin],
    [bones.leftShin, bones.leftFoot],
    [bones.hips, bones.rightThigh],
    [bones.rightThigh, bones.rightShin],
    [bones.rightShin, bones.rightFoot],
  ];

  const jointGeo = new THREE.SphereGeometry(0.028, 10, 10);
  const allJoints = new Set<THREE.Object3D>();
  bonePairs.forEach(([a, b]) => {
    allJoints.add(a);
    allJoints.add(b);
  });

  allJoints.forEach((joint) => {
    const marker = new THREE.Mesh(jointGeo, jointMat);
    marker.renderOrder = 999;
    joint.add(marker);
    marker.userData.isSkeletonMarker = true;
    marker.visible = false;
  });

  // Attach connecting lines inside each parent pointing to child local position
  bonePairs.forEach(([parent, child]) => {
    const pts = [new THREE.Vector3(0, 0, 0), child.position.clone()];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, boneMat);
    line.renderOrder = 998;
    line.userData.isSkeletonMarker = true;
    line.visible = false;
    parent.add(line);
  });

  return helper;
}

export function buildProceduralCharacter(project: Pick<CharacterProject, 'style' | 'palette' | 'seed' | 'name'>): RiggedCharacterHandle {
  const rand = seededRandom(project.seed || 1349);
  const style = project.style;
  const pal = project.palette;

  const isLowPoly = style === 'Low-poly';
  const isCartoon = style === 'Cartoon';
  const isRealistic = style === 'Realistic';
  const isSciFi = style === 'Sci-fi';
  const isFantasy = style === 'Fantasy';

  const seg = isLowPoly ? 6 : 18;
  const flatShading = isLowPoly;

  const fabricTex = createCanvasFabricTexture(pal.primaryOutfit, pal.secondaryOutfit);
  const leatherTex = createCanvasFabricTexture(pal.secondaryOutfit, '#1e140c', 18);
  const disposables: Array<{ dispose: () => void }> = [fabricTex, leatherTex];

  const skinMat = new THREE.MeshStandardMaterial({
    color: pal.skin,
    roughness: isCartoon ? 0.58 : 0.48,
    metalness: 0.02,
    flatShading,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: pal.hair,
    roughness: 0.55,
    metalness: 0.05,
    flatShading,
  });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: isLowPoly ? pal.primaryOutfit : '#ffffff',
    map: isLowPoly ? null : fabricTex,
    roughness: 0.72,
    metalness: isSciFi ? 0.28 : 0.06,
    flatShading,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: isLowPoly ? pal.secondaryOutfit : '#ffffff',
    map: isLowPoly ? null : leatherTex,
    roughness: 0.62,
    metalness: 0.08,
    flatShading,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.78,
    metalness: 0.04,
    flatShading,
  });
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: pal.metal,
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: isSciFi ? 0.6 : 0.2,
    flatShading,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: '#D9A441',
    roughness: 0.22,
    metalness: 0.92,
    clearcoat: 0.3,
    flatShading,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: pal.boots,
    roughness: 0.68,
    metalness: 0.06,
    flatShading,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#F7F7F5', roughness: 0.2 });
  const eyePupilMat = new THREE.MeshStandardMaterial({ color: '#2B1B12', roughness: 0.15 });
  const emissiveMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    emissive: '#F59E0B',
    emissiveIntensity: isSciFi ? 1.6 : 0.8,
    roughness: 0.2,
  });

  disposables.push(
    skinMat, hairMat, tunicMat, leatherMat, scarfMat, metalMat, brassMat, bootMat, eyeWhiteMat, eyePupilMat, emissiveMat,
  );

  // Proportion multipliers by style
  const headScale = isCartoon ? 1.18 : isRealistic ? 0.82 : 1.02;
  const shoulderWidth = isRealistic ? 0.24 : isSciFi ? 0.26 : 0.22;
  const legLength = isRealistic ? 0.86 : 0.76;

  const root = new THREE.Group();
  root.name = project.name || 'CharacterRoot';

  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, legLength + 0.06, 0);
  root.add(hips);

  const addMesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos?: [number, number, number], rot?: [number, number, number], name?: string) => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (name) mesh.name = name;
    if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  };

  // Pelvis & belt
  addMesh(hips, new THREE.CylinderGeometry(0.165, 0.175, 0.16, seg), tunicMat, [0, 0.02, 0], undefined, 'Pelvis');
  addMesh(hips, new THREE.CylinderGeometry(0.18, 0.185, 0.075, seg), leatherMat, [0, 0.08, 0], undefined, 'WaistBelt');
  // Brass belt buckle
  addMesh(hips, new THREE.BoxGeometry(0.095, 0.078, 0.045), brassMat, [0, 0.08, 0.165], undefined, 'BeltBuckle');
  addMesh(hips, new THREE.BoxGeometry(0.055, 0.042, 0.052), leatherMat, [0, 0.08, 0.168], undefined, 'BeltBuckleInner');

  // Waist leather tasset flaps (front/sides/back)
  const flapGeo = new THREE.BoxGeometry(0.11, 0.24, 0.032);
  addMesh(hips, flapGeo, leatherMat, [-0.11, -0.09, 0.135], [0.1, 0.22, -0.08], 'TassetLeft');
  addMesh(hips, flapGeo.clone(), leatherMat, [0.11, -0.09, 0.135], [0.1, -0.22, 0.08], 'TassetRight');
  addMesh(hips, new THREE.BoxGeometry(0.24, 0.26, 0.035), tunicMat, [0, -0.1, -0.155], [-0.14, 0, 0], 'BackCoatTail');
  // Side leather pouch
  addMesh(hips, new THREE.BoxGeometry(0.065, 0.095, 0.075), leatherMat, [0.19, 0.01, 0.02], [0, 0, -0.12], 'BeltPouch');

  // Spine & Chest
  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.12, 0);
  hips.add(spine);

  addMesh(spine, new THREE.CylinderGeometry(0.175, 0.155, 0.19, seg), tunicMat, [0, 0.09, 0], undefined, 'Abdomen');

  const chest = new THREE.Group();
  chest.name = 'Chest';
  chest.position.set(0, 0.18, 0);
  spine.add(chest);

  addMesh(chest, new THREE.CylinderGeometry(0.205, 0.172, 0.27, seg), tunicMat, [0, 0.13, 0], undefined, 'TorsoUpper');

  // Leather chest cross-strap & metal clasp
  addMesh(chest, new THREE.BoxGeometry(0.055, 0.36, 0.36), leatherMat, [0, 0.12, 0.005], [0, 0, 0.58], 'ChestStrap');
  if (isSciFi) {
    addMesh(chest, new THREE.OctahedronGeometry(0.055, 1), emissiveMat, [0, 0.15, 0.185], undefined, 'ChestCore');
  } else {
    addMesh(chest, new THREE.CylinderGeometry(0.03, 0.03, 0.025, 12), brassMat, [0.05, 0.17, 0.18], [Math.PI / 2, 0, 0], 'StrapClasp');
  }

  // Wrapped crimson neck scarf
  addMesh(chest, new THREE.TorusGeometry(0.155, 0.055, 12, seg + 6), scarfMat, [0, 0.275, 0.01], [Math.PI / 2 + 0.12, 0, 0], 'ScarfCollar');
  addMesh(chest, new THREE.TorusGeometry(0.145, 0.042, 10, seg + 4), scarfMat, [0, 0.245, 0.025], [Math.PI / 2 - 0.15, 0.1, 0], 'ScarfFold');

  const scarfTail = new THREE.Group();
  scarfTail.name = 'ScarfTail';
  scarfTail.position.set(0.06, 0.24, -0.15);
  chest.add(scarfTail);
  addMesh(scarfTail, new THREE.BoxGeometry(0.13, 0.38, 0.025), scarfMat, [0.03, -0.17, -0.04], [0.22, 0.15, -0.18], 'ScarfTailMain');
  addMesh(scarfTail, new THREE.BoxGeometry(0.085, 0.28, 0.022), scarfMat, [-0.04, -0.13, -0.02], [0.16, -0.18, 0.14], 'ScarfTailSub');

  // Neck & Head
  const neck = new THREE.Group();
  neck.name = 'Neck';
  neck.position.set(0, 0.29, 0);
  chest.add(neck);
  addMesh(neck, new THREE.CylinderGeometry(0.068, 0.08, 0.1, seg), skinMat, [0, 0.04, 0], undefined, 'NeckMesh');

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.1, 0);
  head.scale.setScalar(headScale);
  neck.add(head);

  // Sculpted stylized cranium + jaw
  const cranium = addMesh(head, new THREE.SphereGeometry(0.175, seg + 6, seg + 4), skinMat, [0, 0.15, 0.01], undefined, 'Cranium');
  cranium.scale.set(1.0, 1.04, 0.98);
  addMesh(head, new THREE.SphereGeometry(0.125, seg, seg), skinMat, [0, 0.075, 0.055], undefined, 'Jaw');
  // Ears
  addMesh(head, new THREE.SphereGeometry(0.036, 10, 10), skinMat, [-0.175, 0.135, -0.005], undefined, 'EarLeft');
  addMesh(head, new THREE.SphereGeometry(0.036, 10, 10), skinMat, [0.175, 0.135, -0.005], undefined, 'EarRight');
  // Nose
  addMesh(head, new THREE.ConeGeometry(0.02, 0.042, 8), skinMat, [0, 0.12, 0.178], [Math.PI / 2 - 0.2, 0, 0], 'Nose');

  // Expressive Eyes & Brows (or Sci-fi Visor)
  if (isSciFi) {
    addMesh(head, new THREE.BoxGeometry(0.24, 0.065, 0.12), emissiveMat, [0, 0.155, 0.13], undefined, 'SciFiVisor');
  } else {
    [-0.065, 0.065].forEach((ex, i) => {
      const side = i === 0 ? 'Left' : 'Right';
      const sclera = addMesh(head, new THREE.SphereGeometry(0.034, 12, 12), eyeWhiteMat, [ex, 0.15, 0.148], undefined, `EyeWhite${side}`);
      sclera.scale.set(1.05, 1.15, 0.65);
      addMesh(head, new THREE.SphereGeometry(0.021, 10, 10), eyePupilMat, [ex, 0.15, 0.166], undefined, `EyePupil${side}`);
      addMesh(
        head,
        new THREE.BoxGeometry(0.075, 0.018, 0.025),
        hairMat,
        [ex, 0.198, 0.158],
        [0, 0, i === 0 ? -0.14 : 0.14],
        `Eyebrow${side}`,
      );
    });
  }

  // Layered spiky stylized hair cap + dynamic sculpted tufts
  const hairCap = addMesh(head, new THREE.SphereGeometry(0.186, seg + 4, seg + 2, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat, [0, 0.165, -0.01], [-0.18, 0, 0], 'HairCap');
  hairCap.scale.set(1.04, 1.02, 1.06);

  const tuftSpecs: Array<{ pos: [number, number, number]; rot: [number, number, number]; r: number; h: number }> = [
    { pos: [0, 0.34, 0.05], rot: [0.35, 0, 0.08], r: 0.065, h: 0.17 },
    { pos: [-0.09, 0.32, 0.03], rot: [0.22, 0, 0.55], r: 0.06, h: 0.16 },
    { pos: [0.1, 0.31, 0.04], rot: [0.28, 0, -0.52], r: 0.058, h: 0.16 },
    { pos: [-0.15, 0.25, -0.02], rot: [-0.1, 0, 0.92], r: 0.055, h: 0.15 },
    { pos: [0.15, 0.25, -0.02], rot: [-0.1, 0, -0.92], r: 0.055, h: 0.15 },
    { pos: [-0.06, 0.24, 0.15], rot: [1.15, 0, 0.38], r: 0.042, h: 0.13 },
    { pos: [0.05, 0.24, 0.155], rot: [1.12, 0, -0.25], r: 0.044, h: 0.14 },
    { pos: [0, 0.28, -0.14], rot: [-0.75, 0, 0], r: 0.072, h: 0.16 },
    { pos: [-0.09, 0.21, -0.14], rot: [-0.9, 0, 0.4], r: 0.055, h: 0.14 },
    { pos: [0.09, 0.21, -0.14], rot: [-0.9, 0, -0.4], r: 0.055, h: 0.14 },
  ];
  tuftSpecs.forEach((t, idx) => {
    const jitter = (rand() - 0.5) * 0.08;
    addMesh(
      head,
      new THREE.ConeGeometry(t.r, t.h, isLowPoly ? 5 : 8),
      hairMat,
      t.pos,
      [t.rot[0] + jitter, t.rot[1], t.rot[2] + jitter],
      `HairTuft_${idx}`,
    );
  });

  if (isFantasy) {
    // Subtle circlet crest for Fantasy preset
    addMesh(head, new THREE.TorusGeometry(0.178, 0.014, 8, 24), brassMat, [0, 0.23, 0.015], [Math.PI / 2 - 0.15, 0, 0], 'Circlet');
  }

  // Arms builder (symmetric humanoid)
  const buildArm = (side: -1 | 1) => {
    const label = side < 0 ? 'Left' : 'Right';
    const shoulder = new THREE.Group();
    shoulder.name = `${label}Shoulder`;
    shoulder.position.set(side * shoulderWidth, 0.23, 0);
    chest.add(shoulder);

    // Metallic shoulder pauldron
    const pauldron = addMesh(
      shoulder,
      new THREE.SphereGeometry(0.095, seg, seg, 0, Math.PI * 2, 0, Math.PI * 0.62),
      metalMat,
      [side * 0.025, 0.03, 0],
      [0, 0, -side * 0.42],
      `${label}Pauldron`,
    );
    pauldron.scale.set(1.15, 0.85, 1.05);
    addMesh(shoulder, new THREE.TorusGeometry(0.082, 0.012, 8, 18), brassMat, [side * 0.025, 0.01, 0], [Math.PI / 2, -side * 0.42, 0], `${label}PauldronTrim`);

    const upperArm = new THREE.Group();
    upperArm.name = `${label}UpperArm`;
    upperArm.position.set(side * 0.04, -0.02, 0);
    shoulder.add(upperArm);

    addMesh(upperArm, new THREE.CylinderGeometry(0.062, 0.054, 0.24, seg), tunicMat, [0, -0.11, 0], undefined, `${label}UpperArmMesh`);

    const forearm = new THREE.Group();
    forearm.name = `${label}Forearm`;
    forearm.position.set(0, -0.23, 0);
    upperArm.add(forearm);

    addMesh(forearm, new THREE.CylinderGeometry(0.056, 0.05, 0.21, seg), leatherMat, [0, -0.1, 0], undefined, `${label}Bracer`);
    addMesh(forearm, new THREE.CylinderGeometry(0.061, 0.06, 0.038, seg), metalMat, [0, -0.04, 0], undefined, `${label}BracerCuff`);

    const hand = new THREE.Group();
    hand.name = `${label}Hand`;
    hand.position.set(0, -0.22, 0);
    forearm.add(hand);

    addMesh(hand, new THREE.BoxGeometry(0.072, 0.088, 0.058), skinMat, [0, -0.038, 0], undefined, `${label}HandMesh`);
    addMesh(hand, new THREE.SphereGeometry(0.034, 8, 8), skinMat, [-side * 0.038, -0.028, 0.022], undefined, `${label}Thumb`);

    return { shoulder, upperArm, forearm, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Legs builder
  const buildLeg = (side: -1 | 1) => {
    const label = side < 0 ? 'Left' : 'Right';
    const thighLen = legLength * 0.48;
    const shinLen = legLength * 0.52;

    const thigh = new THREE.Group();
    thigh.name = `${label}Thigh`;
    thigh.position.set(side * 0.105, -0.05, 0);
    hips.add(thigh);

    addMesh(thigh, new THREE.CylinderGeometry(0.082, 0.068, thighLen, seg), tunicMat, [0, -thighLen * 0.5, 0], undefined, `${label}ThighMesh`);

    const shin = new THREE.Group();
    shin.name = `${label}Shin`;
    shin.position.set(0, -thighLen, 0);
    thigh.add(shin);

    // Sturdy cuffed leather combat boots
    addMesh(shin, new THREE.CylinderGeometry(0.072, 0.064, shinLen * 0.85, seg), bootMat, [0, -shinLen * 0.44, 0], undefined, `${label}BootShaft`);
    addMesh(shin, new THREE.CylinderGeometry(0.084, 0.078, 0.075, seg), leatherMat, [0, -0.07, 0], undefined, `${label}BootCuff`);
    addMesh(shin, new THREE.BoxGeometry(0.05, 0.04, 0.035), brassMat, [0, -0.06, 0.075], undefined, `${label}KneeGuard`);

    const foot = new THREE.Group();
    foot.name = `${label}Foot`;
    foot.position.set(0, -shinLen + 0.05, 0.02);
    shin.add(foot);

    addMesh(foot, new THREE.BoxGeometry(0.115, 0.085, 0.215), bootMat, [0, -0.02, 0.042], undefined, `${label}BootFoot`);
    addMesh(foot, new THREE.BoxGeometry(0.122, 0.028, 0.225), leatherMat, [0, -0.055, 0.042], undefined, `${label}BootSole`);

    return { thigh, shin, foot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const bones: CharacterBones = {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    scarfTail,
    leftShoulder: leftArm.shoulder,
    leftUpperArm: leftArm.upperArm,
    leftForearm: leftArm.forearm,
    leftHand: leftArm.hand,
    rightShoulder: rightArm.shoulder,
    rightUpperArm: rightArm.upperArm,
    rightForearm: rightArm.forearm,
    rightHand: rightArm.hand,
    leftThigh: leftLeg.thigh,
    leftShin: leftLeg.shin,
    leftFoot: leftLeg.foot,
    rightThigh: rightLeg.thigh,
    rightShin: rightLeg.shin,
    rightFoot: rightLeg.foot,
  };

  // Ground precisely so min Y = 0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (isFinite(box.min.y)) {
    root.position.y -= box.min.y;
  }

  const skeletonHelper = buildSkeletonVisual(bones);
  root.add(skeletonHelper);

  return {
    root,
    bones,
    isExternalGlb: false,
    skeletonHelper,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export async function loadExternalGlbCharacter(glbUrl: string): Promise<RiggedCharacterHandle> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder); // the Asset Bench robot GLB is meshopt-compressed
  const proxyUrl = glbUrl.startsWith('http')
    ? `/api/proxy/asset?url=${encodeURIComponent(glbUrl)}`
    : glbUrl;

  const gltf = await new Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
    loader.load(proxyUrl, resolve, undefined, reject);
  });

  const root = new THREE.Group();
  root.name = 'MeshyCharacterRoot';

  // Dedicated pivot at ground origin (0,0,0) so procedural whole-body motion never fights scene placement
  const externalPivot = new THREE.Group();
  externalPivot.name = 'ExternalAnimationPivot';
  root.add(externalPivot);

  const model = gltf.scene;
  const mappedBones: MappedExternalBones = {};

  const matchBoneKey = (rawName: string): keyof MappedExternalBones | null => {
    const n = rawName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!n) return null;
    if (n.includes('hips') || n === 'pelvis' || n === 'rootbone') return 'hips';
    if (n.includes('chest') || n.includes('spine2') || n.includes('upperchest')) return 'chest';
    if (n.includes('spine')) return 'spine';
    if (n.includes('head') && !n.includes('end') && !n.includes('top')) return 'head';
    const isLeft = n.includes('left') || n.endsWith('l') || n.startsWith('l');
    const isRight = n.includes('right') || n.endsWith('r') || n.startsWith('r');
    if (isLeft && (n.includes('forearm') || n.includes('lowerarm'))) return 'leftForearm';
    if (isRight && (n.includes('forearm') || n.includes('lowerarm'))) return 'rightForearm';
    if (isLeft && (n.includes('upperarm') || n.includes('arm'))) return 'leftUpperArm';
    if (isRight && (n.includes('upperarm') || n.includes('arm'))) return 'rightUpperArm';
    if (isLeft && (n.includes('upleg') || n.includes('thigh'))) return 'leftThigh';
    if (isRight && (n.includes('upleg') || n.includes('thigh'))) return 'rightThigh';
    if (isLeft && (n.includes('shin') || n.includes('calf') || (n.includes('leg') && !n.includes('upleg')))) return 'leftShin';
    if (isRight && (n.includes('shin') || n.includes('calf') || (n.includes('leg') && !n.includes('upleg')))) return 'rightShin';
    return null;
  };

  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    if ((obj as THREE.Bone).isBone) {
      const key = matchBoneKey(obj.name);
      if (key && !mappedBones[key]) {
        mappedBones[key] = {
          bone: obj,
          restRot: obj.rotation.clone(),
          restPos: obj.position.clone(),
        };
      }
    }
  });

  // Normalize height to 1.76m and ground at y = 0 inside externalPivot
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = size.y > 0.001 ? 1.76 / size.y : 1;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  externalPivot.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const dummyGroup = new THREE.Group();
  const skeletonHelper = new THREE.Group();
  const skel = new THREE.SkeletonHelper(model);
  skel.visible = false;
  skeletonHelper.add(skel);
  externalPivot.add(skeletonHelper);

  return {
    root,
    bones: {
      root,
      hips: dummyGroup,
      spine: dummyGroup,
      chest: dummyGroup,
      neck: dummyGroup,
      head: dummyGroup,
      scarfTail: dummyGroup,
      leftShoulder: dummyGroup,
      leftUpperArm: dummyGroup,
      leftForearm: dummyGroup,
      leftHand: dummyGroup,
      rightShoulder: dummyGroup,
      rightUpperArm: dummyGroup,
      rightForearm: dummyGroup,
      rightHand: dummyGroup,
      leftThigh: dummyGroup,
      leftShin: dummyGroup,
      leftFoot: dummyGroup,
      rightThigh: dummyGroup,
      rightShin: dummyGroup,
      rightFoot: dummyGroup,
    },
    mixer,
    externalClips: gltf.animations,
    externalPivot,
    mappedBones,
    isExternalGlb: true,
    skeletonHelper,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material?.dispose();
        }
      });
    },
  };
}

export function buildProceduralStandardModel(category: StandardModelCategory, seed: number, polyReduced: boolean): {
  root: THREE.Group;
  dispose: () => void;
} {
  const root = new THREE.Group();
  root.name = `StandardModel_${category}`;
  const disposables: Array<{ dispose: () => void }> = [];
  const seg = polyReduced ? 10 : 22;

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#585652', roughness: 0.85, metalness: 0.08 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#6E472B', roughness: 0.72, metalness: 0.04 });
  const ironMat = new THREE.MeshPhysicalMaterial({ color: '#2F343B', roughness: 0.34, metalness: 0.88 });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: '#D9A441', roughness: 0.22, metalness: 0.92 });
  const glowMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', emissive: '#F59E0B', emissiveIntensity: 1.5, roughness: 0.15 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#3E6B3B', roughness: 0.78, metalness: 0.02 });
  disposables.push(stoneMat, woodMat, ironMat, brassMat, glowMat, leafMat);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot?: [number, number, number]) => {
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  if (category === 'Building') {
    add(new THREE.BoxGeometry(1.4, 0.18, 1.4), stoneMat, [0, 0.09, 0]);
    add(new THREE.BoxGeometry(1.15, 0.92, 1.15), stoneMat, [0, 0.64, 0]);
    add(new THREE.ConeGeometry(0.98, 0.68, 4), woodMat, [0, 1.44, 0], [0, Math.PI / 4, 0]);
    add(new THREE.BoxGeometry(0.28, 0.46, 0.08), woodMat, [0, 0.41, 0.58]);
    add(new THREE.BoxGeometry(0.24, 0.24, 0.06), glowMat, [-0.34, 0.72, 0.58]);
    add(new THREE.BoxGeometry(0.24, 0.24, 0.06), glowMat, [0.34, 0.72, 0.58]);
    add(new THREE.BoxGeometry(0.18, 0.42, 0.18), stoneMat, [0.32, 1.52, -0.2]);
  } else if (category === 'Weapon') {
    add(new THREE.CylinderGeometry(0.032, 0.036, 0.34, seg), woodMat, [0, 0.32, 0]);
    add(new THREE.SphereGeometry(0.06, seg, seg), brassMat, [0, 0.13, 0]);
    add(new THREE.BoxGeometry(0.42, 0.065, 0.085), brassMat, [0, 0.52, 0]);
    add(new THREE.BoxGeometry(0.11, 0.96, 0.028), ironMat, [0, 1.03, 0]);
    add(new THREE.ConeGeometry(0.078, 0.24, 4), ironMat, [0, 1.63, 0], [0, Math.PI / 4, 0]);
    add(new THREE.OctahedronGeometry(0.055, 0), glowMat, [0, 0.52, 0.045]);
  } else if (category === 'Tree') {
    add(new THREE.CylinderGeometry(0.12, 0.2, 0.85, seg), woodMat, [0, 0.42, 0]);
    add(new THREE.DodecahedronGeometry(0.52, polyReduced ? 0 : 1), leafMat, [0, 1.08, 0]);
    add(new THREE.DodecahedronGeometry(0.38, polyReduced ? 0 : 1), leafMat, [-0.32, 0.96, 0.15]);
    add(new THREE.DodecahedronGeometry(0.36, polyReduced ? 0 : 1), leafMat, [0.3, 1.02, -0.14]);
    add(new THREE.DodecahedronGeometry(0.32, polyReduced ? 0 : 1), leafMat, [0.05, 1.45, 0.05]);
  } else if (category === 'Vehicle') {
    add(new THREE.BoxGeometry(1.35, 0.34, 0.72), ironMat, [0, 0.42, 0]);
    add(new THREE.BoxGeometry(0.7, 0.28, 0.64), brassMat, [-0.08, 0.72, 0]);
    [[-0.45, 0.22, 0.38], [0.45, 0.22, 0.38], [-0.45, 0.22, -0.38], [0.45, 0.22, -0.38]].forEach((p) => {
      add(new THREE.CylinderGeometry(0.22, 0.22, 0.12, seg), stoneMat, p as [number, number, number], [Math.PI / 2, 0, 0]);
    });
    add(new THREE.BoxGeometry(0.08, 0.1, 0.16), glowMat, [0.68, 0.44, 0.2]);
    add(new THREE.BoxGeometry(0.08, 0.1, 0.16), glowMat, [0.68, 0.44, -0.2]);
  } else if (category === 'Furniture') {
    add(new THREE.BoxGeometry(1.1, 0.09, 0.68), woodMat, [0, 0.76, 0]);
    [[-0.46, 0.38, -0.26], [0.46, 0.38, -0.26], [-0.46, 0.38, 0.26], [0.46, 0.38, 0.26]].forEach((p) => {
      add(new THREE.BoxGeometry(0.08, 0.74, 0.08), woodMat, p as [number, number, number]);
    });
    add(new THREE.CylinderGeometry(0.09, 0.11, 0.22, seg), brassMat, [-0.22, 0.91, 0]);
    add(new THREE.BoxGeometry(0.28, 0.05, 0.22), ironMat, [0.24, 0.83, 0.04], [0, 0.25, 0]);
  } else if (category === 'Rock' || category === 'Scenery') {
    const r = seededRandom(seed);
    add(new THREE.DodecahedronGeometry(0.55, polyReduced ? 0 : 1), stoneMat, [0, 0.42, 0], [r(), r(), 0]);
    add(new THREE.DodecahedronGeometry(0.36, 0), stoneMat, [0.42, 0.24, 0.18], [0.4, r(), 0.2]);
    add(new THREE.DodecahedronGeometry(0.28, 0), stoneMat, [-0.38, 0.2, -0.14], [0.1, r(), 0.5]);
    add(new THREE.OctahedronGeometry(0.18, 0), glowMat, [0.12, 0.72, 0.24], [0.2, 0.4, -0.3]);
  } else {
    // Ornate Guild Waystone Lantern (Prop default)
    add(new THREE.CylinderGeometry(0.34, 0.42, 0.22, 8), stoneMat, [0, 0.11, 0]);
    add(new THREE.CylinderGeometry(0.12, 0.18, 0.56, 8), stoneMat, [0, 0.48, 0]);
    add(new THREE.CylinderGeometry(0.24, 0.2, 0.1, 8), ironMat, [0, 0.8, 0]);
    add(new THREE.OctahedronGeometry(0.2, 1), glowMat, [0, 1.08, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      add(new THREE.CylinderGeometry(0.022, 0.022, 0.48, 8), ironMat, [Math.cos(a) * 0.2, 1.08, Math.sin(a) * 0.2]);
    }
    add(new THREE.ConeGeometry(0.32, 0.28, 8), ironMat, [0, 1.44, 0]);
    add(new THREE.TorusGeometry(0.08, 0.018, 8, 16), brassMat, [0, 1.64, 0]);
  }

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (isFinite(box.min.y)) {
    root.position.y -= box.min.y;
  }

  return {
    root,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
