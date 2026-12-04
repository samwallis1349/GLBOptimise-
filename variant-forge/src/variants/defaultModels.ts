import * as THREE from 'three';

function makeFabricCanvasTexture(baseHex: string, weaveHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = weaveHex;
  ctx.globalAlpha = 0.22;
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }
  for (let x = 0; x < 256; x += 8) {
    ctx.fillRect(x, 0, 2, 256);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeWoodCanvasTexture(baseHex: string, grainHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = grainHex;
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 42; i += 1) {
    const y = (i / 42) * 256;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 5, 170, y - Math.cos(i) * 5, 256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createRoundedBoxGeometry(
  w: number,
  h: number,
  d: number,
  radius: number,
  smoothness = 4
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const eps = 0.0001;
  const r = Math.min(radius, w / 2 - eps, h / 2 - eps);
  const hw = w / 2;
  const hh = h / 2;

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - r * 2),
    bevelEnabled: true,
    bevelSegments: smoothness,
    steps: 1,
    bevelSize: r,
    bevelThickness: r,
    curveSegments: smoothness,
  });
  geom.center();
  return geom;
}

/**
 * Composite 10-part PBR Studio Bed matching the user's exact example:
 * "export e.g. 10 beds, 1 green pillow, 1 red pillow"
 * Bottom-center grounded at y = 0.
 */
export function buildDefaultBedModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Studio_Bed';

  const woodTex = makeWoodCanvasTexture('#A6754B', '#5E3A1E');
  const linenTex = makeFabricCanvasTexture('#E5E7EB', '#94A3B8');
  const duvetTex = makeFabricCanvasTexture('#3B5B8A', '#1E3A5F');
  const knitTex = makeFabricCanvasTexture('#C25A3C', '#7C2D12');

  // 1. Bed Frame (Timber base surround)
  const frameMat = new THREE.MeshStandardMaterial({
    name: 'Oak_Bed_Frame',
    color: new THREE.Color('#B5835A'),
    map: woodTex,
    roughness: 0.62,
    metalness: 0.04,
  });
  const frameMesh = new THREE.Mesh(createRoundedBoxGeometry(2.18, 0.24, 2.52, 0.04), frameMat);
  frameMesh.name = 'Bed_Frame';
  frameMesh.position.set(0, 0.34, 0);
  group.add(frameMesh);

  // 2. Tapered Legs (4 legs combined as one dedicated mesh object)
  const legMat = new THREE.MeshStandardMaterial({
    name: 'Brushed_Legs',
    color: new THREE.Color('#3F3F46'),
    roughness: 0.32,
    metalness: 0.78,
  });
  const legOffsets: [number, number][] = [
    [-0.94, -1.1],
    [0.94, -1.1],
    [-0.94, 1.1],
    [0.94, 1.1],
  ];
  legOffsets.forEach(([lx, lz], idx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.24, 16), legMat);
    leg.name = idx === 0 ? 'Bed_Legs' : `Bed_Leg_${idx + 1}`;
    leg.position.set(lx, 0.12, lz);
    group.add(leg);
  });

  // 3. Upholstered Headboard
  const headboardMat = new THREE.MeshStandardMaterial({
    name: 'Headboard_Upholstery',
    color: new THREE.Color('#475569'),
    map: linenTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const headboard = new THREE.Mesh(
    createRoundedBoxGeometry(2.22, 1.06, 0.16, 0.05),
    headboardMat
  );
  headboard.name = 'Headboard';
  headboard.position.set(0, 0.84, -1.18);
  group.add(headboard);

  // 4. Headboard Brass Accent Rail
  const trimMat = new THREE.MeshStandardMaterial({
    name: 'Headboard_Brass_Trim',
    color: new THREE.Color('#D4A359'),
    roughness: 0.24,
    metalness: 0.86,
  });
  const trimBar = new THREE.Mesh(createRoundedBoxGeometry(2.26, 0.055, 0.19, 0.015), trimMat);
  trimBar.name = 'Headboard_Trim';
  trimBar.position.set(0, 1.36, -1.18);
  group.add(trimBar);

  // 5. Quilted Mattress
  const mattressMat = new THREE.MeshStandardMaterial({
    name: 'Mattress_Linen',
    color: new THREE.Color('#F1EFEA'),
    map: linenTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const mattress = new THREE.Mesh(
    createRoundedBoxGeometry(2.02, 0.28, 2.32, 0.07),
    mattressMat
  );
  mattress.name = 'Mattress';
  mattress.position.set(0, 0.56, 0.03);
  group.add(mattress);

  // 6. Draped Duvet Blanket
  const duvetMat = new THREE.MeshStandardMaterial({
    name: 'Duvet_Blanket_Fabric',
    color: new THREE.Color('#3B6EA5'),
    map: duvetTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  const duvet = new THREE.Mesh(
    createRoundedBoxGeometry(2.08, 0.18, 1.66, 0.07),
    duvetMat
  );
  duvet.name = 'Duvet_Blanket';
  duvet.position.set(0, 0.68, 0.36);
  group.add(duvet);

  // 7. Folded Throw Runner across Foot of Bed
  const runnerMat = new THREE.MeshStandardMaterial({
    name: 'Throw_Runner_Knit',
    color: new THREE.Color('#D97742'),
    map: knitTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const runner = new THREE.Mesh(
    createRoundedBoxGeometry(2.12, 0.09, 0.46, 0.035),
    runnerMat
  );
  runner.name = 'Throw_Runner';
  runner.position.set(0, 0.77, 0.9);
  group.add(runner);

  // 8. Left Pillow (Sculpted plump cushion — Green by default!)
  const pillowGeo = createRoundedBoxGeometry(0.74, 0.2, 0.48, 0.085, 5);
  const pillowLeftMat = new THREE.MeshStandardMaterial({
    name: 'Pillow_Left_Fabric',
    color: new THREE.Color('#2F855A'),
    map: linenTex,
    roughness: 0.9,
    metalness: 0.0,
  });
  const pillowLeft = new THREE.Mesh(pillowGeo, pillowLeftMat);
  pillowLeft.name = 'Pillow_Left';
  pillowLeft.position.set(-0.46, 0.77, -0.78);
  pillowLeft.rotation.x = 0.24;
  group.add(pillowLeft);

  // 9. Right Pillow (Red by default!)
  const pillowRightMat = new THREE.MeshStandardMaterial({
    name: 'Pillow_Right_Fabric',
    color: new THREE.Color('#C83E3B'),
    map: linenTex,
    roughness: 0.9,
    metalness: 0.0,
  });
  const pillowRight = new THREE.Mesh(pillowGeo.clone(), pillowRightMat);
  pillowRight.name = 'Pillow_Right';
  pillowRight.position.set(0.46, 0.77, -0.78);
  pillowRight.rotation.x = 0.24;
  group.add(pillowRight);

  // 10. Center Accent Cushion (Warm Ochre)
  const cushionMat = new THREE.MeshStandardMaterial({
    name: 'Accent_Cushion_Fabric',
    color: new THREE.Color('#E5A93B'),
    map: knitTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const cushion = new THREE.Mesh(
    createRoundedBoxGeometry(0.46, 0.34, 0.16, 0.065, 5),
    cushionMat
  );
  cushion.name = 'Accent_Cushion';
  cushion.position.set(0, 0.86, -0.52);
  cushion.rotation.x = -0.18;
  group.add(cushion);

  return group;
}

/**
 * Second built-in multi-part sample: 7-part Modular Lounge Chair + Ottoman
 */
export function buildDefaultChairModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Lounge_Chair_Set';

  const fabricTex = makeFabricCanvasTexture('#E2E8F0', '#94A3B8');
  const woodTex = makeWoodCanvasTexture('#9A6B42', '#5B391E');

  const shell = new THREE.Mesh(
    createRoundedBoxGeometry(1.18, 0.18, 1.08, 0.05),
    new THREE.MeshStandardMaterial({
      name: 'Wood_Shell',
      color: new THREE.Color('#9A6B42'),
      map: woodTex,
      roughness: 0.56,
      metalness: 0.05,
    })
  );
  shell.name = 'Chair_Shell';
  shell.position.set(0, 0.44, 0);
  group.add(shell);

  const seatCushion = new THREE.Mesh(
    createRoundedBoxGeometry(1.06, 0.22, 0.96, 0.07),
    new THREE.MeshStandardMaterial({
      name: 'Seat_Cushion_Fabric',
      color: new THREE.Color('#2B6CB0'),
      map: fabricTex,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  seatCushion.name = 'Seat_Cushion';
  seatCushion.position.set(0, 0.62, 0.02);
  group.add(seatCushion);

  const backrest = new THREE.Mesh(
    createRoundedBoxGeometry(1.06, 0.78, 0.22, 0.07),
    new THREE.MeshStandardMaterial({
      name: 'Backrest_Fabric',
      color: new THREE.Color('#2F855A'),
      map: fabricTex,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  backrest.name = 'Backrest_Cushion';
  backrest.position.set(0, 1.02, -0.44);
  backrest.rotation.x = -0.14;
  group.add(backrest);

  const lumbar = new THREE.Mesh(
    createRoundedBoxGeometry(0.58, 0.26, 0.16, 0.06),
    new THREE.MeshStandardMaterial({
      name: 'Lumbar_Pillow_Fabric',
      color: new THREE.Color('#D97742'),
      map: fabricTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );
  lumbar.name = 'Lumbar_Pillow';
  lumbar.position.set(0, 0.84, -0.24);
  lumbar.rotation.x = -0.12;
  group.add(lumbar);

  const armMat = new THREE.MeshStandardMaterial({
    name: 'Armrest_Leather',
    color: new THREE.Color('#C83E3B'),
    roughness: 0.55,
    metalness: 0.04,
  });
  const armLeft = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.42, 0.92, 0.04), armMat);
  armLeft.name = 'Armrest_Left';
  armLeft.position.set(-0.58, 0.68, -0.02);
  group.add(armLeft);

  const armRight = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.42, 0.92, 0.04), armMat.clone());
  armRight.name = 'Armrest_Right';
  armRight.position.set(0.58, 0.68, -0.02);
  group.add(armRight);

  const baseMat = new THREE.MeshStandardMaterial({
    name: 'Metal_Swivel_Base',
    color: new THREE.Color('#27272A'),
    roughness: 0.26,
    metalness: 0.85,
  });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.36, 20), baseMat);
  pedestal.name = 'Swivel_Base';
  pedestal.position.set(0, 0.18, 0);
  group.add(pedestal);

  return group;
}
