import * as THREE from 'three';
import {
  ArrangerPropKind,
  PropAssetId,
  ShieldType,
  WeaponType,
} from '../types/workbench';

export interface MaterialPalette {
  brushedSteel: THREE.MeshPhysicalMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  burnishedBronze: THREE.MeshPhysicalMaterial;
  oiledLeather: THREE.MeshStandardMaterial;
  crimsonCloth: THREE.MeshStandardMaterial;
  weatheredOak: THREE.MeshStandardMaterial;
  carvedStone: THREE.MeshStandardMaterial;
  visorAccent: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9aa3b2';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = 140 + Math.floor((Math.sin(y * 0.8) * 0.5 + Math.random() * 0.5) * 32);
    ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWoodGrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#6d4c33';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.14) * 14 + (Math.random() - 0.5) * 10;
    const r = THREE.MathUtils.clamp(108 + wave, 70, 145);
    const g = THREE.MathUtils.clamp(74 + wave * 0.7, 45, 108);
    const b = THREE.MathUtils.clamp(48 + wave * 0.5, 30, 76);
    ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
    ctx.fillRect(0, y, 256, 2);
  }
  // Plank grooves
  ctx.fillStyle = 'rgba(26, 16, 10, 0.55)';
  ctx.fillRect(0, 62, 256, 3);
  ctx.fillRect(0, 126, 256, 3);
  ctx.fillRect(0, 190, 256, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createStoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b8d91';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 1 + Math.random() * 3;
    const v = 115 + Math.floor(Math.random() * 50);
    ctx.fillStyle = `rgba(${v},${v},${v - 2},0.35)`;
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMaterialPalette(maxAnisotropy: number): MaterialPalette {
  const metalTex = createBrushedMetalTexture(maxAnisotropy);
  const woodTex = createWoodGrainTexture(maxAnisotropy);
  const stoneTex = createStoneTexture(maxAnisotropy);

  const brushedSteel = new THREE.MeshPhysicalMaterial({
    color: 0xc2cbd6,
    map: metalTex,
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
  });

  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    metalness: 0.82,
    roughness: 0.42,
  });

  const burnishedBronze = new THREE.MeshPhysicalMaterial({
    color: 0xc9964c,
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.3,
  });

  const oiledLeather = new THREE.MeshStandardMaterial({
    color: 0x3b2a20,
    metalness: 0.06,
    roughness: 0.78,
  });

  const crimsonCloth = new THREE.MeshStandardMaterial({
    color: 0x8f242c,
    metalness: 0.04,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });

  const weatheredOak = new THREE.MeshStandardMaterial({
    color: 0xb68b62,
    map: woodTex,
    metalness: 0.05,
    roughness: 0.76,
  });

  const carvedStone = new THREE.MeshStandardMaterial({
    color: 0xa2a4a8,
    map: stoneTex,
    metalness: 0.04,
    roughness: 0.88,
  });

  const visorAccent = new THREE.MeshStandardMaterial({
    color: 0x11161f,
    metalness: 0.65,
    roughness: 0.18,
  });

  return {
    brushedSteel,
    darkSteel,
    burnishedBronze,
    oiledLeather,
    crimsonCloth,
    weatheredOak,
    carvedStone,
    visorAccent,
    dispose: () => {
      metalTex.dispose();
      woodTex.dispose();
      stoneTex.dispose();
      brushedSteel.dispose();
      darkSteel.dispose();
      burnishedBronze.dispose();
      oiledLeather.dispose();
      crimsonCloth.dispose();
      weatheredOak.dispose();
      carvedStone.dispose();
      visorAccent.dispose();
    },
  };
}

function enableShadows(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData.isHelper) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

// ---------------------------------------------------------------------------
// COMPOSITE VANGUARD KNIGHT CHARACTER (14 Articulated Bone Groups + Secondary)
// ---------------------------------------------------------------------------
export interface VanguardRig {
  root: THREE.Group;
  bones: Record<string, THREE.Group>;
  rightHandSocket: THREE.Group;
  leftHandSocket: THREE.Group;
  capeAnchor: THREE.Object3D;
  plumeAnchor: THREE.Object3D;
  tasselAnchor: THREE.Object3D;
  capeSegments: THREE.Mesh[];
  plumeSegments: THREE.Mesh[];
  tasselSegments: THREE.Mesh[];
  colliderMeshes: Map<string, THREE.Object3D>;
  hitboxMeshes: Map<string, THREE.Mesh>;
}

function createBreastplateGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.19, -0.14);
  shape.lineTo(0.19, -0.14);
  shape.quadraticCurveTo(0.24, 0.02, 0.21, 0.16);
  shape.lineTo(0.11, 0.2);
  shape.quadraticCurveTo(0, 0.16, -0.11, 0.2);
  shape.lineTo(-0.21, 0.16);
  shape.quadraticCurveTo(-0.24, 0.02, -0.19, -0.14);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.028,
    bevelThickness: 0.032,
  });
  geo.center();
  return geo;
}

function createHelmetLatheGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.12),
    new THREE.Vector2(0.105, -0.11),
    new THREE.Vector2(0.125, -0.02),
    new THREE.Vector2(0.12, 0.08),
    new THREE.Vector2(0.085, 0.145),
    new THREE.Vector2(0.02, 0.17),
    new THREE.Vector2(0.0, 0.175),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

export function createVanguardCharacter(palette: MaterialPalette): VanguardRig {
  const root = new THREE.Group();
  root.name = 'AssetBench-Robot';

  // Dedicated AssetBench-Robot PBR materials (high-contrast glossy white ceramic shell + matte titanium joints + obsidian visor)
  const robotShell = new THREE.MeshPhysicalMaterial({
    color: 0xeaf0f8,
    metalness: 0.14,
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });

  const robotJoint = new THREE.MeshStandardMaterial({
    color: 0x222834,
    metalness: 0.72,
    roughness: 0.48,
  });

  const robotVisor = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f18,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const robotEyeGlow = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.1,
  });

  const robotSole = new THREE.MeshStandardMaterial({
    color: 0x1b202b,
    metalness: 0.12,
    roughness: 0.84,
  });

  const robotTrim = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.65,
    roughness: 0.36,
  });

  const bones: Record<string, THREE.Group> = {};
  const colliderMeshes = new Map<string, THREE.Object3D>();
  const hitboxMeshes = new Map<string, THREE.Mesh>();

  const makeBone = (id: string, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Group => {
    const g = new THREE.Group();
    g.name = `Bone_${id}`;
    g.position.set(x, y, z);
    parent.add(g);
    bones[id] = g;
    return g;
  };

  // Pelvis (grounded so chunky robot boots sit flush at y = 0.00)
  const pelvis = makeBone('pelvis', 0, 0.96, 0, root);
  const pelvisCore = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.13, 0.14, 18), robotJoint);
  pelvis.add(pelvisCore);
  const pelvisShell = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.22), robotShell);
  pelvisShell.position.set(0, -0.01, 0.01);
  pelvis.add(pelvisShell);
  for (const side of [-1, 1]) {
    const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 12), robotJoint);
    hipBall.position.set(side * 0.125, -0.05, 0);
    pelvis.add(hipBall);
  }

  // Spine (mechanical ribbed dark waist)
  const spine = makeBone('spine', 0, 0.16, 0, pelvis);
  const waistCore = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.22, 16), robotJoint);
  waistCore.position.y = 0.05;
  spine.add(waistCore);
  for (const ry of [0.0, 0.07]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 8, 20), robotTrim);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ry;
    spine.add(rib);
  }

  // Chest (sculpted glossy white armored robot torso)
  const chest = makeBone('chest', 0, 0.26, 0, spine);
  const cuirass = new THREE.Mesh(createBreastplateGeometry(), robotShell);
  cuirass.position.set(0, 0.05, 0.01);
  chest.add(cuirass);

  const chestBadgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 10, 20), robotJoint);
  chestBadgeRing.position.set(0, 0.08, 0.145);
  chest.add(chestBadgeRing);
  const chestCoreGlow = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), robotEyeGlow);
  chestCoreGlow.position.set(0, 0.08, 0.148);
  chest.add(chestCoreGlow);

  const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.08, 16), robotJoint);
  neckCollar.position.set(0, 0.22, 0);
  chest.add(neckCollar);

  // Head (smooth rounded glossy white dome + wide obsidian face visor + glowing eyes + ear pods)
  const head = makeBone('head', 0, 0.35, 0, chest);
  const headShell = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 18), robotShell);
  headShell.scale.set(1.04, 0.96, 1.06);
  headShell.position.y = 0.02;
  head.add(headShell);

  const visorScreen = new THREE.Mesh(
    new THREE.SphereGeometry(0.136, 20, 14, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.28, Math.PI * 0.44),
    robotVisor
  );
  visorScreen.rotation.y = Math.PI / 2;
  visorScreen.position.set(0, 0.02, 0.026);
  head.add(visorScreen);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.018, 4, 8), robotEyeGlow);
    eye.position.set(side * 0.044, 0.032, 0.148);
    head.add(eye);

    const earPod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.042, 14), robotJoint);
    earPod.rotation.z = Math.PI / 2;
    earPod.position.set(side * 0.15, 0.02, 0);
    head.add(earPod);

    const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 16), palette.burnishedBronze);
    earRing.rotation.y = Math.PI / 2;
    earRing.position.set(side * 0.172, 0.02, 0);
    head.add(earRing);
  }

  // Arms (white rounded pauldrons + dark joint balls + white forearm gauntlets)
  const buildArm = (side: -1 | 1, prefix: 'l' | 'r') => {
    const upper = makeBone(`${prefix}_upper_arm`, side * 0.27, 0.14, 0, chest);
    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), robotJoint);
    upper.add(shoulderJoint);

    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.112, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      robotShell
    );
    pauldron.position.set(side * 0.02, 0.015, 0);
    pauldron.rotation.z = -side * 0.35;
    upper.add(pauldron);

    const upperShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.14, 6, 12), robotShell);
    upperShell.position.y = -0.14;
    upper.add(upperShell);

    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), robotJoint);
    elbowBall.position.y = -0.28;
    upper.add(elbowBall);

    const forearm = makeBone(`${prefix}_forearm`, 0, -0.28, 0, upper);
    const forearmShell = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.22, 14), robotShell);
    forearmShell.position.y = -0.12;
    forearm.add(forearmShell);

    const wristRing = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.04, 12), robotJoint);
    wristRing.position.y = -0.24;
    forearm.add(wristRing);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.088, 0.085), robotJoint);
    hand.position.y = -0.28;
    forearm.add(hand);

    const socket = new THREE.Group();
    socket.name = `${prefix}_hand_socket`;
    socket.position.set(0, -0.29, 0.04);
    forearm.add(socket);
    return socket;
  };

  const leftHandSocket = buildArm(-1, 'l');
  const rightHandSocket = buildArm(1, 'r');

  // Legs (white rounded thigh/shin armor + mechanical knee + wide sneaker-style robot boot with ribbed sole)
  const buildLeg = (side: -1 | 1, prefix: 'l' | 'r') => {
    const thigh = makeBone(`${prefix}_thigh`, side * 0.128, -0.06, 0, pelvis);
    const thighShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.22, 6, 14), robotShell);
    thighShell.position.y = -0.2;
    thigh.add(thighShell);

    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(0.074, 14, 12), robotJoint);
    kneeBall.position.set(0, -0.4, 0.01);
    thigh.add(kneeBall);

    const shin = makeBone(`${prefix}_shin`, 0, -0.42, 0, thigh);
    const shinShell = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.068, 0.34, 14), robotShell);
    shinShell.position.y = -0.19;
    shin.add(shinShell);

    const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), robotJoint);
    ankleJoint.position.y = -0.37;
    shin.add(ankleJoint);

    // Chunky robot boot upper + dark ribbed sole flush at world y = 0.00
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.082, 0.25), robotShell);
    bootUpper.position.set(0, -0.415, 0.045);
    shin.add(bootUpper);

    const bootToe = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.082, 14), robotShell);
    bootToe.position.set(0, -0.415, 0.155);
    shin.add(bootToe);

    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.036, 0.29), robotSole);
    bootSole.position.set(0, -0.462, 0.06);
    shin.add(bootSole);
  };

  buildLeg(-1, 'l');
  buildLeg(1, 'r');

  // Secondary Motion Anchors + Visual Segments (Cape, Antenna Plume, Hip Cable/Tassel)
  const capeAnchor = new THREE.Object3D();
  capeAnchor.position.set(0, 0.19, -0.14);
  chest.add(capeAnchor);

  const plumeAnchor = new THREE.Object3D();
  plumeAnchor.position.set(0, 0.16, -0.05);
  head.add(plumeAnchor);

  const tasselAnchor = new THREE.Object3D();
  tasselAnchor.position.set(-0.18, -0.04, 0.02);
  pelvis.add(tasselAnchor);

  const capeSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const w = 0.34 + i * 0.05;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, 0.022), palette.crimsonCloth);
    seg.name = `Cape_Segment_${i}`;
    seg.castShadow = true;
    capeSegments.push(seg);
  }

  const plumeSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(
      new THREE.ConeGeometry(0.036 - i * 0.008, 0.15, 8),
      palette.burnishedBronze
    );
    seg.name = `Plume_Segment_${i}`;
    seg.castShadow = true;
    plumeSegments.push(seg);
  }

  const tasselSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024 - i * 0.003, 0.028 - i * 0.003, 0.16, 8),
      i === 2 ? palette.burnishedBronze : robotJoint
    );
    seg.name = `Tassel_Segment_${i}`;
    seg.castShadow = true;
    tasselSegments.push(seg);
  }

  // Bone Colliders & Hitbox Overlay Meshes (attached to bones, toggled by tool state)
  const colliderSpecs: { id: string; radius: number; len: number; offsetY: number; zone: 'head' | 'torso' | 'limbs' }[] = [
    { id: 'pelvis', radius: 0.16, len: 0.14, offsetY: 0, zone: 'torso' },
    { id: 'spine', radius: 0.16, len: 0.18, offsetY: 0.06, zone: 'torso' },
    { id: 'chest', radius: 0.2, len: 0.2, offsetY: 0.06, zone: 'torso' },
    { id: 'head', radius: 0.135, len: 0.12, offsetY: 0.03, zone: 'head' },
    { id: 'l_upper_arm', radius: 0.085, len: 0.2, offsetY: -0.14, zone: 'limbs' },
    { id: 'l_forearm', radius: 0.072, len: 0.2, offsetY: -0.14, zone: 'limbs' },
    { id: 'r_upper_arm', radius: 0.085, len: 0.2, offsetY: -0.14, zone: 'limbs' },
    { id: 'r_forearm', radius: 0.072, len: 0.2, offsetY: -0.14, zone: 'limbs' },
    { id: 'l_thigh', radius: 0.105, len: 0.28, offsetY: -0.2, zone: 'limbs' },
    { id: 'l_shin', radius: 0.088, len: 0.3, offsetY: -0.22, zone: 'limbs' },
    { id: 'r_thigh', radius: 0.105, len: 0.28, offsetY: -0.2, zone: 'limbs' },
    { id: 'r_shin', radius: 0.088, len: 0.3, offsetY: -0.22, zone: 'limbs' },
  ];

  const zoneColors = {
    head: 0xf43f5e, // Rose (2.0x Crit)
    torso: 0xf59e0b, // Amber (1.0x Core)
    limbs: 0x38bdf8, // Sky (0.75x Limb)
  };

  for (const spec of colliderSpecs) {
    const bone = bones[spec.id];
    if (!bone) continue;

    // Capsule collider wireframe
    const colGeo = new THREE.CapsuleGeometry(spec.radius, spec.len, 6, 12);
    const colMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      depthTest: true,
    });
    const colMesh = new THREE.Mesh(colGeo, colMat);
    colMesh.position.y = spec.offsetY;
    colMesh.name = `COL_${spec.id}`;
    colMesh.userData = { isHelper: true, boneId: spec.id };
    bone.add(colMesh);
    colliderMeshes.set(spec.id, colMesh);

    // Hitbox translucent volume (selectable via raycasting!)
    const hitGeo = new THREE.CapsuleGeometry(spec.radius * 1.08, spec.len * 1.04, 6, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      color: zoneColors[spec.zone],
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.y = spec.offsetY;
    hitMesh.name = `HITBOX_${spec.id}`;
    hitMesh.userData = { isHelper: true, boneId: spec.id, hitboxZone: spec.zone };
    hitMesh.layers.enable(1); // Raycast layer 1
    bone.add(hitMesh);
    hitboxMeshes.set(spec.id, hitMesh);
  }

  enableShadows(root);

  return {
    root,
    bones,
    rightHandSocket,
    leftHandSocket,
    capeAnchor,
    plumeAnchor,
    tasselAnchor,
    capeSegments,
    plumeSegments,
    tasselSegments,
    colliderMeshes,
    hitboxMeshes,
  };
}

// ---------------------------------------------------------------------------
// COMPOSITE EQUIPMENT: Weapons & Shields with Embedded Collision Volumes
// ---------------------------------------------------------------------------
export interface EquipmentAssembly {
  group: THREE.Group;
  colliderMesh: THREE.Mesh;
  capsuleLocalStart: THREE.Vector3;
  capsuleLocalEnd: THREE.Vector3;
  capsuleRadius: number;
}

export function createWeaponAsset(type: WeaponType, palette: MaterialPalette): EquipmentAssembly {
  const group = new THREE.Group();
  group.name = `Equipment_${type}`;

  let start = new THREE.Vector3(0, 0, 0.1);
  let end = new THREE.Vector3(0, 0, 1.15);
  let radius = 0.065;

  if (type === 'longsword') {
    // Pommel, wrapped grip, beveled crossguard, fullered blade
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), palette.burnishedBronze);
    pommel.position.z = -0.18;
    group.add(pommel);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.24, 10), palette.oiledLeather);
    grip.rotation.x = Math.PI / 2;
    grip.position.z = -0.05;
    group.add(grip);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.036), palette.burnishedBronze);
    guard.position.z = 0.08;
    group.add(guard);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.034, 0);
    bladeShape.lineTo(0.034, 0);
    bladeShape.lineTo(0.022, 0.86);
    bladeShape.lineTo(0, 1.02);
    bladeShape.lineTo(-0.022, 0.86);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    bladeGeo.rotateX(Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, palette.brushedSteel);
    blade.position.set(0, 0.005, 0.1);
    group.add(blade);

    start.set(0, 0, 0.12);
    end.set(0, 0, 1.12);
    radius = 0.055;
  } else if (type === 'warhammer') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 1.05, 10), palette.weatheredOak);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.36;
    group.add(shaft);

    const gripWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 10), palette.oiledLeather);
    gripWrap.rotation.x = Math.PI / 2;
    gripWrap.position.z = 0.0;
    group.add(gripWrap);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.032, 0.16, 10), palette.burnishedBronze);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.82;
    group.add(collar);

    const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.14), palette.darkSteel);
    headBlock.position.z = 0.85;
    group.add(headBlock);

    const strikeFace = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.15), palette.brushedSteel);
    strikeFace.position.set(0.15, 0, 0.85);
    group.add(strikeFace);

    const beakSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), palette.brushedSteel);
    beakSpike.rotation.z = Math.PI / 2;
    beakSpike.position.set(-0.21, 0, 0.85);
    group.add(beakSpike);

    start.set(0, 0, 0.72);
    end.set(0, 0, 0.98);
    radius = 0.16;
  } else {
    // Halberd
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 1.5, 10), palette.weatheredOak);
    pole.rotation.x = Math.PI / 2;
    pole.position.z = 0.52;
    group.add(pole);

    const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.28, 6), palette.brushedSteel);
    spearTip.rotation.x = Math.PI / 2;
    spearTip.position.z = 1.38;
    group.add(spearTip);

    const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.32), palette.brushedSteel);
    axeBlade.position.set(0.11, 0, 1.12);
    group.add(axeBlade);

    const backHook = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.16, 6), palette.darkSteel);
    backHook.rotation.z = Math.PI / 2;
    backHook.position.set(-0.1, 0, 1.12);
    group.add(backHook);

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.12, 10), palette.burnishedBronze);
    ferrule.rotation.x = Math.PI / 2;
    ferrule.position.z = 0.94;
    group.add(ferrule);

    start.set(0, 0, 0.95);
    end.set(0, 0, 1.48);
    radius = 0.14;
  }

  const len = start.distanceTo(end);
  const colGeo = new THREE.CapsuleGeometry(radius, Math.max(0.05, len - radius * 2), 6, 12);
  colGeo.rotateX(Math.PI / 2);
  const colMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
  });
  const colliderMesh = new THREE.Mesh(colGeo, colMat);
  colliderMesh.position.copy(start).lerp(end, 0.5);
  colliderMesh.name = `COL_Weapon_${type}`;
  colliderMesh.userData = { isHelper: true };
  group.add(colliderMesh);

  enableShadows(group);
  return { group, colliderMesh, capsuleLocalStart: start, capsuleLocalEnd: end, capsuleRadius: radius };
}

export function createShieldAsset(type: ShieldType, palette: MaterialPalette): EquipmentAssembly {
  const group = new THREE.Group();
  group.name = `Equipment_Shield_${type}`;

  let w = 0.44;
  let h = 0.62;
  let d = 0.06;

  if (type === 'heater') {
    const shape = new THREE.Shape();
    shape.moveTo(-0.21, 0.28);
    shape.lineTo(0.21, 0.28);
    shape.lineTo(0.21, 0.02);
    shape.quadraticCurveTo(0.18, -0.22, 0, -0.34);
    shape.quadraticCurveTo(-0.18, -0.22, -0.21, 0.02);
    shape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, palette.crimsonCloth);
    group.add(body);

    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.056), palette.burnishedBronze);
    rim.position.y = 0.28;
    group.add(rim);

    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), palette.brushedSteel);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 0.022;
    group.add(boss);

    w = 0.46;
    h = 0.66;
    d = 0.09;
  } else if (type === 'tower') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.92, 0.042), palette.weatheredOak);
    group.add(body);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.06), palette.darkSteel);
    frameTop.position.y = 0.46;
    group.add(frameTop);

    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.06), palette.darkSteel);
    frameBot.position.y = -0.46;
    group.add(frameBot);

    const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.055), palette.burnishedBronze);
    group.add(emblem);

    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.055), palette.burnishedBronze);
    crossBar.position.y = 0.1;
    group.add(crossBar);

    w = 0.56;
    h = 0.96;
    d = 0.09;
  } else {
    // Buckler
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.032, 24), palette.brushedSteel);
    disc.rotation.x = Math.PI / 2;
    group.add(disc);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.018, 10, 24), palette.burnishedBronze);
    group.add(ring);

    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10), palette.darkSteel);
    boss.position.z = 0.02;
    group.add(boss);

    w = 0.44;
    h = 0.44;
    d = 0.09;
  }

  const colGeo = new THREE.BoxGeometry(w, h, d);
  const colMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
  });
  const colliderMesh = new THREE.Mesh(colGeo, colMat);
  colliderMesh.name = `COL_Shield_${type}`;
  colliderMesh.userData = { isHelper: true };
  group.add(colliderMesh);

  enableShadows(group);
  return {
    group,
    colliderMesh,
    capsuleLocalStart: new THREE.Vector3(0, -h * 0.4, 0),
    capsuleLocalEnd: new THREE.Vector3(0, h * 0.4, 0),
    capsuleRadius: Math.max(w, d) * 0.45,
  };
}

// ---------------------------------------------------------------------------
// TRAINING STRIKE DUMMY (Spring-mounted target for Equipment Animator)
// ---------------------------------------------------------------------------
export function createTrainingDummy(palette: MaterialPalette): {
  root: THREE.Group;
  pivot: THREE.Group;
} {
  const root = new THREE.Group();
  root.name = 'Training_Strike_Dummy';

  // Heavy iron base plate flush at y = 0
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 16), palette.darkSteel);
  basePlate.position.y = 0.04;
  root.add(basePlate);

  const pivot = new THREE.Group();
  pivot.position.y = 0.08;
  root.add(pivot);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 1.55, 12), palette.weatheredOak);
  post.position.y = 0.78;
  pivot.add(post);

  const torsoBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.62, 16), palette.oiledLeather);
  torsoBarrel.position.y = 1.15;
  pivot.add(torsoBarrel);

  for (const yOff of [0.92, 1.15, 1.38]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.016, 8, 20), palette.burnishedBronze);
    band.rotation.x = Math.PI / 2;
    band.position.y = yOff;
    pivot.add(band);
  }

  const headBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.13, 0.24, 16), palette.brushedSteel);
  headBlock.position.y = 1.62;
  pivot.add(headBlock);

  const crossArm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.78, 10), palette.weatheredOak);
  crossArm.rotation.z = Math.PI / 2;
  crossArm.position.y = 1.32;
  pivot.add(crossArm);

  enableShadows(root);
  return { root, pivot };
}

// ---------------------------------------------------------------------------
// HIGH-DETAIL PROP ASSETS (Optimiser / Inspector / Retopology)
// ---------------------------------------------------------------------------
export function createDetailedPropAsset(id: PropAssetId, palette: MaterialPalette): THREE.Group {
  const group = new THREE.Group();
  group.name = `Prop_${id}`;

  if (id === 'ornate_helm') {
    const dome = new THREE.Mesh(createHelmetLatheGeometry(), palette.brushedSteel);
    dome.scale.setScalar(2.6);
    dome.position.y = 0.56;
    group.add(dome);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.045, 12, 28), palette.burnishedBronze);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.24;
    group.add(collar);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.24), palette.visorAccent);
    visor.position.set(0, 0.58, 0.24);
    group.add(visor);

    const crestShape = new THREE.Shape();
    crestShape.moveTo(-0.04, 0);
    crestShape.lineTo(0.04, 0);
    crestShape.quadraticCurveTo(0.18, 0.24, 0.02, 0.42);
    crestShape.lineTo(-0.02, 0.42);
    crestShape.quadraticCurveTo(-0.18, 0.24, -0.04, 0);
    const crestGeo = new THREE.ExtrudeGeometry(crestShape, {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015,
      bevelSegments: 3,
    });
    crestGeo.center();
    const crest = new THREE.Mesh(crestGeo, palette.burnishedBronze);
    crest.position.set(0, 1.02, -0.02);
    group.add(crest);

    // Sculpted cheek wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.24), palette.burnishedBronze);
      wing.position.set(side * 0.36, 0.72, -0.04);
      wing.rotation.set(0.2, side * 0.28, -side * 0.38);
      group.add(wing);
    }

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.2, 20), palette.darkSteel);
    plinth.position.y = 0.1;
    group.add(plinth);
  } else if (id === 'treasure_chest') {
    const baseBox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.52, 0.68), palette.weatheredOak);
    baseBox.position.y = 0.26;
    group.add(baseBox);

    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 1.1, 18, 1, false, 0, Math.PI),
      palette.weatheredOak
    );
    lid.rotation.z = Math.PI / 2;
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = 0.52;
    group.add(lid);

    for (const xOff of [-0.46, 0, 0.46]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.54, 0.71), palette.darkSteel);
      strap.position.set(xOff, 0.27, 0);
      group.add(strap);

      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.026, 8, 20, Math.PI), palette.darkSteel);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(xOff, 0.52, 0);
      group.add(arch);
    }

    const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.05), palette.burnishedBronze);
    lockPlate.position.set(0, 0.44, 0.35);
    group.add(lockPlate);

    for (const side of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 16), palette.burnishedBronze);
      handle.rotation.y = Math.PI / 2;
      handle.position.set(side * 0.56, 0.32, 0);
      group.add(handle);
    }
  } else if (id === 'battle_axe') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 1.48, 16), palette.weatheredOak);
    haft.position.y = 0.74;
    group.add(haft);

    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 12), palette.burnishedBronze);
    pommel.position.y = 0.06;
    group.add(pommel);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.4, 14), palette.oiledLeather);
    grip.position.y = 0.3;
    group.add(grip);

    const headHub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 14), palette.darkSteel);
    headHub.position.y = 1.24;
    group.add(headHub);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, -0.09);
    bladeShape.quadraticCurveTo(0.24, -0.18, 0.38, -0.26);
    bladeShape.quadraticCurveTo(0.45, 0, 0.38, 0.26);
    bladeShape.quadraticCurveTo(0.24, 0.18, 0, 0.09);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    bladeGeo.center();

    const bladeR = new THREE.Mesh(bladeGeo, palette.brushedSteel);
    bladeR.position.set(0.22, 1.24, 0);
    group.add(bladeR);

    const bladeL = new THREE.Mesh(bladeGeo, palette.brushedSteel);
    bladeL.rotation.y = Math.PI;
    bladeL.position.set(-0.22, 1.24, 0);
    group.add(bladeL);

    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 8), palette.burnishedBronze);
    spike.position.y = 1.54;
    group.add(spike);
  } else {
    // Gothic Pillar
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.16, 0.74), palette.carvedStone);
    plinth.position.y = 0.08;
    group.add(plinth);

    const baseTorus = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 12, 24), palette.carvedStone);
    baseTorus.rotation.x = Math.PI / 2;
    baseTorus.position.y = 0.21;
    group.add(baseTorus);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.26, 1.15, 24), palette.carvedStone);
    shaft.position.y = 0.82;
    group.add(shaft);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 1.12, 8), palette.carvedStone);
      rib.position.set(Math.cos(a) * 0.23, 0.82, Math.sin(a) * 0.23);
      group.add(rib);
    }

    const capNeck = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 10, 20), palette.burnishedBronze);
    capNeck.rotation.x = Math.PI / 2;
    capNeck.position.y = 1.4;
    group.add(capNeck);

    const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.18, 8), palette.carvedStone);
    capital.position.y = 1.52;
    group.add(capital);

    const abacus = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.76), palette.carvedStone);
    abacus.position.y = 1.66;
    group.add(abacus);
  }

  // Ensure grounded bottom-center pivot
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  group.children.forEach((c) => {
    c.position.x -= center.x;
    c.position.z -= center.z;
    c.position.y -= box.min.y;
  });

  enableShadows(group);
  return group;
}

// ---------------------------------------------------------------------------
// ARRANGER RIGID-BODY PROPS (Centered at geometric origin for physics bodies)
// ---------------------------------------------------------------------------
export function createArrangerPropMesh(
  kind: ArrangerPropKind,
  palette: MaterialPalette
): { mesh: THREE.Group; halfExtents: THREE.Vector3; mass: number } {
  const g = new THREE.Group();
  g.name = `Arranger_${kind}`;

  if (kind === 'crate') {
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), palette.weatheredOak);
    g.add(core);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.6), palette.darkSteel);
        rail.position.set(sx * 0.26, sy * 0.26, 0);
        g.add(rail);
      }
    }
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.58), palette.weatheredOak);
    diag.rotation.z = Math.PI / 4;
    g.add(diag);
    enableShadows(g);
    return { mesh: g, halfExtents: new THREE.Vector3(0.3, 0.3, 0.3), mass: 12 };
  }

  if (kind === 'barrel') {
    const pts = [
      new THREE.Vector2(0, -0.34),
      new THREE.Vector2(0.22, -0.34),
      new THREE.Vector2(0.27, 0),
      new THREE.Vector2(0.22, 0.34),
      new THREE.Vector2(0, 0.34),
    ];
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), palette.weatheredOak);
    g.add(body);
    for (const yOff of [-0.22, 0.22]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.248, 0.018, 8, 20), palette.darkSteel);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = yOff;
      g.add(hoop);
    }
    enableShadows(g);
    return { mesh: g, halfExtents: new THREE.Vector3(0.27, 0.34, 0.27), mass: 16 };
  }

  if (kind === 'stone') {
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.38, 0.46), palette.carvedStone);
    block.position.y = -0.0175;
    g.add(block);
    const bevelTop = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.4), palette.carvedStone);
    bevelTop.position.y = 0.1825;
    g.add(bevelTop);
    const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.1), palette.burnishedBronze);
    inlay.position.y = -0.0175;
    g.add(inlay);
    enableShadows(g);
    return { mesh: g, halfExtents: new THREE.Vector3(0.37, 0.2075, 0.24), mass: 34 };
  }

  if (kind === 'anvil') {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.34), palette.darkSteel);
    foot.position.y = -0.17;
    g.add(foot);
    const waist = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.24), palette.darkSteel);
    waist.position.y = -0.02;
    g.add(waist);
    const topFace = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.3), palette.brushedSteel);
    topFace.position.y = 0.14;
    g.add(topFace);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 10), palette.brushedSteel);
    horn.rotation.z = -Math.PI / 2;
    horn.position.set(0.42, 0.14, 0);
    g.add(horn);
    enableShadows(g);
    return { mesh: g, halfExtents: new THREE.Vector3(0.38, 0.24, 0.18), mass: 55 };
  }

  if (kind === 'sphere') {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 22, 16), palette.brushedSteel);
    g.add(core);
    const bandA = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.018, 8, 24), palette.burnishedBronze);
    g.add(bandA);
    const bandB = new THREE.Mesh(new THREE.TorusGeometry(0.278, 0.018, 8, 24), palette.darkSteel);
    bandB.rotation.y = Math.PI / 2;
    g.add(bandB);
    enableShadows(g);
    return { mesh: g, halfExtents: new THREE.Vector3(0.28, 0.28, 0.28), mass: 36 };
  }

  // Shield prop
  const shield = createShieldAsset('heater', palette);
  shield.colliderMesh.visible = false;
  shield.group.rotation.x = Math.PI / 2;
  g.add(shield.group);
  enableShadows(g);
  return { mesh: g, halfExtents: new THREE.Vector3(0.24, 0.06, 0.33), mass: 8 };
}
