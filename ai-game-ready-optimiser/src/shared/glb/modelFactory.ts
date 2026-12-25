import * as THREE from 'three';

export type SampleModelId = 'robot' | 'knight' | 'drone';

export interface SampleModelDescriptor {
  id: SampleModelId;
  name: string;
  fileName: string;
  tagline: string;
}

export const SAMPLE_MODELS: SampleModelDescriptor[] = [
  {
    id: 'robot',
    name: 'AssetBench Robot',
    fileName: 'assetbench_robot.glb',
    tagline: 'Rigged studio bot · 3 animations · high-res PBR maps',
  },
  {
    id: 'knight',
    name: 'Knight Hero',
    fileName: 'knight_hero.glb',
    tagline: 'Dense armoured hero · 6 animations · 4K/2K textures',
  },
  {
    id: 'drone',
    name: 'Scout Drone',
    fileName: 'scout_drone.glb',
    tagline: 'Untextured dense mechanical mesh · 138k tris',
  },
];

function createProceduralTexture(
  size: number,
  kind: 'ceramic' | 'armor' | 'normal-panel' | 'roughness-brush' | 'emissive-core' | 'cloth',
  primaryHex: string,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'normal-panel') {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#6262ff';
    ctx.lineWidth = Math.max(2, size / 128);
    const step = size / 8;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }
    ctx.strokeStyle = '#9e9eff';
    for (let y = step * 0.5; y < size; y += step) {
      for (let x = step * 0.5; x < size; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, step * 0.08, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (kind === 'roughness-brush') {
    ctx.fillStyle = '#787878';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i++) {
      const y = ((i * 73) % size);
      const shade = 95 + ((i * 29) % 55);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, Math.max(1, size / 256));
    }
  } else if (kind === 'emissive-core') {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0, primaryHex);
    grad.addColorStop(0.5, accentHex);
    grad.addColorStop(1, '#1c1824');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle tonal panel variation & craftsmanship seams
    const grid = size / 6;
    ctx.strokeStyle = 'rgba(35, 31, 43, 0.14)';
    ctx.lineWidth = Math.max(2, size / 220);
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * grid, 0);
      ctx.lineTo(i * grid, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * grid);
      ctx.lineTo(size, i * grid);
      ctx.stroke();
    }

    // Accent stripes / rivets
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, size * 0.18, size, size * 0.07);
    ctx.fillRect(0, size * 0.75, size, size * 0.04);

    if (kind === 'armor' || kind === 'cloth') {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let i = 0; i < 180; i++) {
        const x = (i * 197) % size;
        const y = (i * 313) % size;
        ctx.fillRect(x, y, size * 0.03, size * 0.012);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (kind !== 'normal-panel' && kind !== 'roughness-brush') {
    texture.colorSpace = THREE.SRGBColorSpace;
  } else {
    texture.colorSpace = THREE.NoColorSpace;
  }
  texture.name = `${kind}_${size}`;
  texture.needsUpdate = true;
  return texture;
}

function buildDenseKeyframeTrack(
  targetPath: string,
  duration: number,
  fps: number,
  fn: (t: number) => [number, number, number],
): THREE.VectorKeyframeTrack {
  const steps = Math.max(12, Math.round(duration * fps));
  const times: number[] = [];
  const values: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration;
    times.push(t);
    const [x, y, z] = fn(t / duration);
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(targetPath, times, values);
}

function groundGroupToOrigin(group: THREE.Group): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= box.min.y;
  group.updateMatrixWorld(true);
}

export function createSampleModel(id: SampleModelId): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  fileName: string;
} {
  if (id === 'knight') return createKnightHero();
  if (id === 'drone') return createScoutDrone();
  return createAssetBenchRobot();
}

function createAssetBenchRobot(): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  fileName: string;
} {
  const root = new THREE.Group();
  root.name = 'AssetBench_Robot';

  // High-res procedural PBR maps (2048px so optimisation demonstrably resizes & compresses them!)
  const shellAlbedo = createProceduralTexture(2048, 'ceramic', '#F6E8DE', '#F2B58D');
  const shellNormal = createProceduralTexture(2048, 'normal-panel', '#8080ff', '#8080ff');
  const metalRough = createProceduralTexture(1024, 'roughness-brush', '#787878', '#999999');
  const coreEmissive = createProceduralTexture(1024, 'emissive-core', '#A8E6CF', '#78C7A8');

  const ceramicMat = new THREE.MeshStandardMaterial({
    name: 'Ceramic_Shell',
    map: shellAlbedo,
    normalMap: shellNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.32,
    metalness: 0.12,
  });

  // Intentional duplicate material so Clean-up step merges it cleanly!
  const ceramicMatDuplicate = ceramicMat.clone();
  ceramicMatDuplicate.name = 'Ceramic_Shell_Dup';

  const titaniumMat = new THREE.MeshStandardMaterial({
    name: 'Brushed_Titanium',
    color: new THREE.Color('#8E8A9E'),
    roughnessMap: metalRough,
    roughness: 0.42,
    metalness: 0.82,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    name: 'Visor_Glass',
    color: new THREE.Color('#2D2A3B'),
    emissive: new THREE.Color('#8CC5FF'),
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.85,
  });

  const coreMat = new THREE.MeshStandardMaterial({
    name: 'Power_Core',
    color: new THREE.Color('#C8F0DF'),
    emissiveMap: coreEmissive,
    emissive: new THREE.Color('#8ADBB8'),
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.2,
  });

  // 1. Torso group (high segment count so robot starts around ~118k tris!)
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'Torso';
  torsoGroup.position.set(0, 1.38, 0);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.48, 36, 72), ceramicMat);
  chest.name = 'Chest_Shell';
  chest.scale.set(1.12, 1.0, 0.85);
  torsoGroup.add(chest);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.28, 64, 16), titaniumMat);
  waist.name = 'Waist_Joint';
  waist.position.set(0, -0.42, 0);
  torsoGroup.add(waist);

  const chestRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 32, 72), titaniumMat);
  chestRing.name = 'Core_Bezel';
  chestRing.position.set(0, 0.08, 0.34);
  torsoGroup.add(chestRing);

  const coreLens = new THREE.Mesh(new THREE.SphereGeometry(0.145, 48, 32), coreMat);
  coreLens.name = 'Core_Lens';
  coreLens.position.set(0, 0.08, 0.32);
  coreLens.scale.set(1, 1, 0.45);
  torsoGroup.add(coreLens);

  const backpack = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.38, 28, 56), ceramicMatDuplicate);
  backpack.name = 'Thruster_Pack';
  backpack.position.set(0, 0.08, -0.34);
  backpack.scale.set(1.15, 0.95, 0.65);
  torsoGroup.add(backpack);

  // 2. Head group
  const headGroup = new THREE.Group();
  headGroup.name = 'Head';
  headGroup.position.set(0, 0.72, 0);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.2, 48, 12), titaniumMat);
  neck.position.set(0, -0.18, 0);
  headGroup.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.32, 64, 48), ceramicMat);
  cranium.name = 'Head_Shell';
  cranium.scale.set(1.06, 0.94, 0.98);
  headGroup.add(cranium);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.285, 56, 40, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.3, Math.PI * 0.38), visorMat);
  visor.name = 'Face_Visor';
  visor.position.set(0, 0.02, 0.075);
  headGroup.add(visor);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 40, 8), titaniumMat);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(side * 0.34, 0.0, 0);
    headGroup.add(ear);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.26, 24, 8), titaniumMat);
    antenna.position.set(side * 0.22, 0.34, -0.04);
    antenna.rotation.z = -side * 0.2;
    headGroup.add(antenna);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.036, 28, 24), coreMat);
    tip.position.set(side * 0.245, 0.47, -0.04);
    headGroup.add(tip);
  }
  torsoGroup.add(headGroup);

  // 3. Arms
  const makeArm = (side: -1 | 1, name: string) => {
    const arm = new THREE.Group();
    arm.name = name;
    arm.position.set(side * 0.58, 0.3, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 48, 36), ceramicMat);
    arm.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.34, 24, 48), titaniumMat);
    upper.position.set(side * 0.05, -0.26, 0);
    arm.add(upper);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.34, 28, 52), ceramicMatDuplicate);
    forearm.position.set(side * 0.06, -0.66, 0.05);
    arm.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 36, 28), titaniumMat);
    hand.position.set(side * 0.06, -0.94, 0.07);
    arm.add(hand);

    return arm;
  };

  const leftArm = makeArm(-1, 'LeftArm');
  const rightArm = makeArm(1, 'RightArm');
  torsoGroup.add(leftArm, rightArm);

  // 4. Pelvis & Legs
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.28, 28, 56), ceramicMat);
  pelvis.name = 'Pelvis';
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.set(0, 0.84, 0);
  root.add(pelvis);

  const makeLeg = (side: -1 | 1, name: string) => {
    const leg = new THREE.Group();
    leg.name = name;
    leg.position.set(side * 0.24, 0.82, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.34, 28, 52), ceramicMat);
    thigh.position.set(0, -0.22, 0);
    leg.add(thigh);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.12, 36, 28), titaniumMat);
    knee.position.set(0, -0.45, 0.02);
    leg.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.34, 28, 52), ceramicMat);
    shin.position.set(0, -0.68, 0);
    leg.add(shin);

    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 24, 48), titaniumMat);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.05, 1.0, 0.65);
    foot.position.set(0, -0.88, 0.08);
    leg.add(foot);

    return leg;
  };

  const leftLeg = makeLeg(-1, 'LeftLeg');
  const rightLeg = makeLeg(1, 'RightLeg');
  root.add(torsoGroup, leftLeg, rightLeg);

  // Add an intentional empty helper node so Clean-up step prunes it!
  const emptyNode = new THREE.Group();
  emptyNode.name = 'Unused_Export_Null';
  root.add(emptyNode);

  groundGroupToOrigin(root);

  // Dense 60fps animations (so animation resampler demonstrably simplifies keyframes)
  const idleClip = new THREE.AnimationClip('Idle', 2.4, [
    buildDenseKeyframeTrack('Torso.position', 2.4, 60, (u) => [0, 1.38 + Math.sin(u * Math.PI * 2) * 0.035, 0]),
    buildDenseKeyframeTrack('Head.rotation', 2.4, 60, (u) => [
      Math.sin(u * Math.PI * 2) * 0.06,
      Math.sin(u * Math.PI * 4) * 0.14,
      0,
    ]),
  ]);

  const walkClip = new THREE.AnimationClip('Walk', 1.2, [
    buildDenseKeyframeTrack('LeftLeg.rotation', 1.2, 60, (u) => [Math.sin(u * Math.PI * 2) * 0.42, 0, 0]),
    buildDenseKeyframeTrack('RightLeg.rotation', 1.2, 60, (u) => [-Math.sin(u * Math.PI * 2) * 0.42, 0, 0]),
    buildDenseKeyframeTrack('LeftArm.rotation', 1.2, 60, (u) => [-Math.sin(u * Math.PI * 2) * 0.35, 0, 0]),
    buildDenseKeyframeTrack('RightArm.rotation', 1.2, 60, (u) => [Math.sin(u * Math.PI * 2) * 0.35, 0, 0]),
  ]);

  const waveClip = new THREE.AnimationClip('Wave', 1.8, [
    buildDenseKeyframeTrack('RightArm.rotation', 1.8, 60, (u) => [
      -0.3,
      0,
      2.35 + Math.sin(u * Math.PI * 6) * 0.28,
    ]),
    buildDenseKeyframeTrack('Head.rotation', 1.8, 60, (u) => [0.05, -0.18, Math.sin(u * Math.PI * 2) * 0.08]),
  ]);

  return {
    scene: root,
    animations: [idleClip, walkClip, waveClip],
    fileName: 'assetbench_robot.glb',
  };
}

function createKnightHero(): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  fileName: string;
} {
  const root = new THREE.Group();
  root.name = 'Knight_Hero';

  const steelAlbedo = createProceduralTexture(2048, 'armor', '#DDD7E6', '#F4B896');
  const steelNormal = createProceduralTexture(2048, 'normal-panel', '#8080ff', '#8080ff');
  const capeAlbedo = createProceduralTexture(2048, 'cloth', '#D9A7B8', '#F6D7C3');
  const metalRough = createProceduralTexture(2048, 'roughness-brush', '#787878', '#909090');
  const shieldAlbedo = createProceduralTexture(2048, 'armor', '#C8DDF4', '#F3BA8E');
  const crestEmissive = createProceduralTexture(1024, 'emissive-core', '#FCE3B4', '#F4B888');

  const armorMat = new THREE.MeshStandardMaterial({
    name: 'Knight_Plate',
    map: steelAlbedo,
    normalMap: steelNormal,
    roughnessMap: metalRough,
    roughness: 0.32,
    metalness: 0.78,
  });

  const armorMatDup = armorMat.clone();
  armorMatDup.name = 'Knight_Plate_Trim';

  const goldTrimMat = new THREE.MeshStandardMaterial({
    name: 'Champagne_Brass',
    color: new THREE.Color('#E8C39E'),
    emissiveMap: crestEmissive,
    emissive: new THREE.Color('#E8B584'),
    emissiveIntensity: 0.16,
    roughness: 0.25,
    metalness: 0.88,
  });

  const capeMat = new THREE.MeshStandardMaterial({
    name: 'Tabard_Cloth',
    map: capeAlbedo,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const shieldMat = new THREE.MeshStandardMaterial({
    name: 'Crest_Shield',
    map: shieldAlbedo,
    normalMap: steelNormal,
    roughness: 0.35,
    metalness: 0.68,
  });

  const torso = new THREE.Group();
  torso.name = 'Knight_Torso';
  torso.position.set(0, 1.45, 0);

  const cuirass = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.5, 42, 84), armorMat);
  cuirass.scale.set(1.18, 1.0, 0.82);
  torso.add(cuirass);

  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.065, 32, 72), goldTrimMat);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.set(0, 0.42, 0);
  torso.add(gorget);

  // Helm & plume
  const head = new THREE.Group();
  head.name = 'Knight_Head';
  head.position.set(0, 0.72, 0);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.29, 64, 48), armorMat);
  helm.scale.set(0.95, 1.12, 1.02);
  head.add(helm);

  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.025, 24, 64), goldTrimMat);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.position.set(0, 0.08, 0);
  head.add(crownBand);

  const plume = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 28, 64, Math.PI * 0.9), capeMat);
  plume.rotation.y = Math.PI / 2;
  plume.position.set(0, 0.22, -0.06);
  head.add(plume);
  torso.add(head);

  // Pauldrons + Arms + Shield + Sword
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? 'Knight_LeftArm' : 'Knight_RightArm';
    arm.position.set(side * 0.56, 0.32, 0);

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.23, 52, 40), armorMat);
    pauldron.scale.set(1.12, 0.82, 1.05);
    arm.add(pauldron);

    const vambrace = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.58, 32, 56), armorMatDup);
    vambrace.position.set(side * 0.04, -0.45, 0.03);
    arm.add(vambrace);

    if (side < 0) {
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.06, 64, 12), shieldMat);
      shield.rotation.x = Math.PI / 2;
      shield.scale.set(0.88, 1.0, 1.25);
      shield.position.set(-0.22, -0.62, 0.22);
      arm.add(shield);
    } else {
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 24, 6), goldTrimMat);
      hilt.rotation.x = Math.PI / 2;
      hilt.position.set(0.06, -0.82, 0.14);
      arm.add(hilt);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 1.05, 12, 6, 36), armorMat);
      blade.position.set(0.06, -0.82, 0.72);
      arm.add(blade);
    }
    torso.add(arm);
  }

  // Cape
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.38, 40, 48), capeMat);
  cape.position.set(0, -0.18, -0.34);
  cape.rotation.x = 0.12;
  torso.add(cape);

  // Legs
  for (const side of [-1, 1] as const) {
    const leg = new THREE.Group();
    leg.name = side < 0 ? 'Knight_LeftLeg' : 'Knight_RightLeg';
    leg.position.set(side * 0.23, 0.88, 0);

    const cuisse = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.4, 32, 56), armorMat);
    cuisse.position.set(0, -0.25, 0);
    leg.add(cuisse);

    const greave = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.42, 32, 56), armorMatDup);
    greave.position.set(0, -0.72, 0);
    leg.add(greave);

    const sabaton = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.2, 24, 48), goldTrimMat);
    sabaton.rotation.x = Math.PI / 2;
    sabaton.position.set(0, -0.94, 0.08);
    leg.add(sabaton);

    root.add(leg);
  }

  root.add(torso);
  groundGroupToOrigin(root);

  const clipNames = ['Idle', 'Walk', 'Run', 'Slash', 'Guard', 'Victory'];
  const animations = clipNames.map((name, idx) =>
    new THREE.AnimationClip(name, 1.6 + idx * 0.15, [
      buildDenseKeyframeTrack('Knight_Torso.position', 1.6 + idx * 0.15, 60, (u) => [
        0,
        1.45 + Math.sin(u * Math.PI * 2) * (0.03 + idx * 0.008),
        0,
      ]),
      buildDenseKeyframeTrack('Knight_RightArm.rotation', 1.6 + idx * 0.15, 60, (u) => [
        Math.sin(u * Math.PI * 2) * (0.25 + idx * 0.1),
        0,
        0.12,
      ]),
      buildDenseKeyframeTrack('Knight_LeftArm.rotation', 1.6 + idx * 0.15, 60, (u) => [
        -Math.sin(u * Math.PI * 2) * 0.2,
        0,
        -0.1,
      ]),
    ]),
  );

  return {
    scene: root,
    animations,
    fileName: 'knight_hero.glb',
  };
}

function createScoutDrone(): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  fileName: string;
} {
  const root = new THREE.Group();
  root.name = 'Scout_Drone';

  const bodyMat = new THREE.MeshStandardMaterial({
    name: 'Matte_Ceramic_Mint',
    color: new THREE.Color('#D4E8DC'),
    roughness: 0.45,
    metalness: 0.15,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    name: 'Anodised_Slate',
    color: new THREE.Color('#6F6B7E'),
    roughness: 0.28,
    metalness: 0.85,
  });

  const lensMat = new THREE.MeshStandardMaterial({
    name: 'Optics_Amber',
    color: new THREE.Color('#2B2638'),
    emissive: new THREE.Color('#F2B183'),
    emissiveIntensity: 0.55,
    roughness: 0.12,
    metalness: 0.9,
  });

  const hull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 84, 64), bodyMat);
  hull.scale.set(1.25, 0.58, 1.35);
  hull.position.set(0, 0.85, 0);
  root.add(hull);

  const gimbalRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 32, 72), frameMat);
  gimbalRing.position.set(0, 0.72, 0.68);
  root.add(gimbalRing);

  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.18, 48, 36), lensMat);
  lens.position.set(0, 0.72, 0.66);
  root.add(lens);

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const armGroup = new THREE.Group();
    armGroup.rotation.y = angle;
    armGroup.position.set(0, 0.85, 0);

    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.82, 36, 12), frameMat);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(0.68, 0.04, 0);
    armGroup.add(boom);

    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 32, 84), bodyMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(1.1, 0.08, 0);
    armGroup.add(shroud);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 36, 8), frameMat);
    hub.position.set(1.1, 0.08, 0);
    armGroup.add(hub);

    root.add(armGroup);
  }

  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.9, 24, 48), frameMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side * 0.42, 0.18, 0);
    root.add(skid);
  }

  groundGroupToOrigin(root);

  const hoverClip = new THREE.AnimationClip('Hover', 2.0, [
    buildDenseKeyframeTrack('Scout_Drone.position', 2.0, 48, (u) => [
      0,
      Math.sin(u * Math.PI * 2) * 0.08,
      0,
    ]),
  ]);

  return {
    scene: root,
    animations: [hoverClip],
    fileName: 'scout_drone.glb',
  };
}
