import * as THREE from 'three';

/**
 * Procedural robotic assembly station for 6-axis workshop arms.
 * Two distinct sci-fi builds so both arms on the workbench construct different cool devices:
 *   - variant 0 ('core'):  AssetBench Quantum Core (dark titanium base, glowing amber core,
 *                          4 bevelled gold-trimmed containment fins, spinning cyan halo ring, top beacon)
 *   - variant 1 ('drone'): Micro Hover-Drone (sleek fuselage, cyan reactor dome, twin angled
 *                          thruster pods, gold sensor turret, quad-ring stabilizer shroud)
 *
 * Each part physically sits on the supply tray, attaches to the arm's TCP claw during carry,
 * locks onto the glowing assembly pedestal with a burst of welding sparks, powers up & hovers
 * proudly when finished, then cleanly cycles to build the next unit.
 */

function makeMaterials() {
  return {
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.35, metalness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.82 }),
    amberGlow: new THREE.MeshStandardMaterial({
      color: 0xffb020,
      emissive: 0xff8c00,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.1,
    }),
    cyanGlow: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.7,
      roughness: 0.18,
      metalness: 0.1,
    }),
    purpleGlow: new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xc026d3,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.1,
    }),
    trayMat: new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.55, metalness: 0.65 }),
    padMat: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.72 }),
    ringMat: new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75 }),
    ringAmber: new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.8 }),
  };
}

/** Build the 6 modular parts for Variant 0: AssetBench Quantum Core. */
function createCoreParts(u, mats) {
  const parts = [];

  // 1. Hexagonal precision base chassis
  const p1 = new THREE.Group();
  const baseCyl = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.42, u * 0.48, u * 0.14, 6), mats.darkMetal);
  baseCyl.position.y = u * 0.07;
  const trimRing = new THREE.Mesh(new THREE.TorusGeometry(u * 0.38, u * 0.025, 8, 6), mats.gold);
  trimRing.rotation.x = Math.PI / 2;
  trimRing.position.y = u * 0.14;
  p1.add(baseCyl, trimRing);
  parts.push({ mesh: p1, targetLocal: new THREE.Vector3(0, 0, 0), gripOffsetY: u * 0.08 });

  // 2. Glowing amber quantum reactor sphere inside central cradle
  const p2 = new THREE.Group();
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(u * 0.23, 1), mats.amberGlow);
  orb.position.y = u * 0.22;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.22, u * 0.26, u * 0.08, 12), mats.steel);
  collar.position.y = u * 0.04;
  p2.add(collar, orb);
  parts.push({ mesh: p2, targetLocal: new THREE.Vector3(0, u * 0.14, 0), gripOffsetY: u * 0.22 });

  // 3. Left & right containment pylons (pair 1)
  const p3 = new THREE.Group();
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(u * 0.10, u * 0.36, u * 0.16), mats.darkMetal);
    fin.position.set(s * u * 0.31, u * 0.18, 0);
    fin.rotation.z = s * 0.16;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(u * 0.03, u * 0.26, u * 0.05), mats.gold);
    strip.position.set(s * u * 0.36, u * 0.18, 0);
    strip.rotation.z = s * 0.16;
    p3.add(fin, strip);
  }
  parts.push({ mesh: p3, targetLocal: new THREE.Vector3(0, u * 0.13, 0), gripOffsetY: u * 0.24 });

  // 4. Front & back containment pylons (pair 2)
  const p4 = new THREE.Group();
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(u * 0.16, u * 0.36, u * 0.10), mats.darkMetal);
    fin.position.set(0, u * 0.18, s * u * 0.31);
    fin.rotation.x = -s * 0.16;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(u * 0.05, u * 0.26, u * 0.03), mats.cyanGlow);
    strip.position.set(0, u * 0.18, s * u * 0.36);
    strip.rotation.x = -s * 0.16;
    p4.add(fin, strip);
  }
  parts.push({ mesh: p4, targetLocal: new THREE.Vector3(0, u * 0.13, 0), gripOffsetY: u * 0.24 });

  // 5. Gyroscopic glowing cyan energy ring
  const p5 = new THREE.Group();
  const gyro = new THREE.Mesh(new THREE.TorusGeometry(u * 0.40, u * 0.032, 10, 24), mats.cyanGlow);
  gyro.rotation.x = Math.PI / 2;
  gyro.position.y = u * 0.04;
  p5.add(gyro);
  parts.push({ mesh: p5, targetLocal: new THREE.Vector3(0, u * 0.38, 0), gripOffsetY: u * 0.06, spin: true });

  // 6. Top crowned emitter cap & amber beacon
  const p6 = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.16, u * 0.30, u * 0.12, 6), mats.gold);
  cap.position.y = u * 0.06;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(u * 0.10, u * 0.18, 6), mats.amberGlow);
  tip.position.y = u * 0.20;
  p6.add(cap, tip);
  parts.push({ mesh: p6, targetLocal: new THREE.Vector3(0, u * 0.49, 0), gripOffsetY: u * 0.14 });

  return parts;
}

/** Build the 6 modular parts for Variant 1: Miniature Sci-Fi Hover-Drone. */
function createDroneParts(u, mats) {
  const parts = [];

  // 1. Central armored drone fuselage
  const p1 = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(u * 0.44, u * 0.16, u * 0.52), mats.darkMetal);
  hull.position.y = u * 0.10;
  const skidL = new THREE.Mesh(new THREE.BoxGeometry(u * 0.05, u * 0.05, u * 0.48), mats.steel);
  skidL.position.set(-u * 0.18, u * 0.025, 0);
  const skidR = skidL.clone();
  skidR.position.x = u * 0.18;
  p1.add(hull, skidL, skidR);
  parts.push({ mesh: p1, targetLocal: new THREE.Vector3(0, 0, 0), gripOffsetY: u * 0.10 });

  // 2. Glowing cyan core reactor & visor eye
  const p2 = new THREE.Group();
  const reactor = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.15, u * 0.18, u * 0.10, 14), mats.cyanGlow);
  reactor.position.y = u * 0.05;
  const eye = new THREE.Mesh(new THREE.SphereGeometry(u * 0.08, 12, 10), mats.amberGlow);
  eye.position.set(0, u * 0.04, u * 0.24);
  p2.add(reactor, eye);
  parts.push({ mesh: p2, targetLocal: new THREE.Vector3(0, u * 0.16, 0), gripOffsetY: u * 0.08 });

  // 3. Left swept thruster wing & engine pod
  const p3 = new THREE.Group();
  const wingL = new THREE.Mesh(new THREE.BoxGeometry(u * 0.34, u * 0.05, u * 0.24), mats.steel);
  wingL.position.set(-u * 0.34, u * 0.04, 0);
  const podL = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.10, u * 0.10, u * 0.14, 12), mats.darkMetal);
  podL.position.set(-u * 0.48, u * 0.04, 0);
  const glowL = new THREE.Mesh(new THREE.TorusGeometry(u * 0.085, u * 0.022, 8, 16), mats.cyanGlow);
  glowL.rotation.x = Math.PI / 2;
  glowL.position.set(-u * 0.48, u * 0.11, 0);
  p3.add(wingL, podL, glowL);
  parts.push({ mesh: p3, targetLocal: new THREE.Vector3(0, u * 0.12, 0), gripOffsetY: u * 0.08 });

  // 4. Right swept thruster wing & engine pod
  const p4 = new THREE.Group();
  const wingR = new THREE.Mesh(new THREE.BoxGeometry(u * 0.34, u * 0.05, u * 0.24), mats.steel);
  wingR.position.set(u * 0.34, u * 0.04, 0);
  const podR = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.10, u * 0.10, u * 0.14, 12), mats.darkMetal);
  podR.position.set(u * 0.48, u * 0.04, 0);
  const glowR = new THREE.Mesh(new THREE.TorusGeometry(u * 0.085, u * 0.022, 8, 16), mats.cyanGlow);
  glowR.rotation.x = Math.PI / 2;
  glowR.position.set(u * 0.48, u * 0.11, 0);
  p4.add(wingR, podR, glowR);
  parts.push({ mesh: p4, targetLocal: new THREE.Vector3(0, u * 0.12, 0), gripOffsetY: u * 0.08 });

  // 5. Gold dorsal armor canopy & antenna array
  const p5 = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(u * 0.30, u * 0.09, u * 0.34), mats.gold);
  canopy.position.y = u * 0.045;
  const fin = new THREE.Mesh(new THREE.BoxGeometry(u * 0.04, u * 0.14, u * 0.16), mats.darkMetal);
  fin.position.set(0, u * 0.12, -u * 0.10);
  p5.add(canopy, fin);
  parts.push({ mesh: p5, targetLocal: new THREE.Vector3(0, u * 0.24, 0), gripOffsetY: u * 0.10 });

  // 6. Spinning holographic radar halo
  const p6 = new THREE.Group();
  const halo = new THREE.Mesh(new THREE.TorusGeometry(u * 0.24, u * 0.026, 8, 20), mats.purpleGlow);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = u * 0.04;
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(u * 0.075, 0), mats.amberGlow);
  beacon.position.y = u * 0.07;
  p6.add(halo, beacon);
  parts.push({ mesh: p6, targetLocal: new THREE.Vector3(0, u * 0.35, 0), gripOffsetY: u * 0.06, spin: true });

  return parts;
}

/**
 * Create a lightweight burst of golden-cyan welding sparks + flash light on part lock-in.
 */
function createSparkSystem(scale) {
  const group = new THREE.Group();
  group.name = 'weldSparks';
  const count = 18;
  const sparkGeo = new THREE.BoxGeometry(scale * 0.025, scale * 0.025, scale * 0.07);
  const sparkMatGold = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 1 });
  const sparkMatCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 1 });

  const particles = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(sparkGeo, i % 3 === 0 ? sparkMatCyan : sparkMatGold);
    mesh.visible = false;
    group.add(mesh);
    particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
  }

  const flash = new THREE.PointLight(0xffb830, 0, scale * 3.5);
  group.add(flash);

  let active = false;
  let flashLife = 0;

  return {
    group,
    burst(worldPos) {
      group.position.copy(worldPos);
      active = true;
      flashLife = 0.24;
      flash.intensity = 2.4;
      for (const p of particles) {
        const ang = Math.random() * Math.PI * 2;
        const spd = scale * (0.9 + Math.random() * 1.8);
        p.vx = Math.cos(ang) * spd;
        p.vy = scale * (0.8 + Math.random() * 1.6);
        p.vz = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.32 + Math.random() * 0.25;
        p.mesh.position.set(0, 0, 0);
        p.mesh.visible = true;
        p.mesh.scale.setScalar(1);
      }
    },
    update(dt) {
      if (!active) return;
      if (flashLife > 0) {
        flashLife = Math.max(0, flashLife - dt);
        flash.intensity = (flashLife / 0.24) * 2.4;
      } else {
        flash.intensity = 0;
      }
      let any = flashLife > 0;
      for (const p of particles) {
        if (!p.mesh.visible) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.mesh.visible = false;
          continue;
        }
        any = true;
        p.vy -= scale * 5.5 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const s = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(Math.max(0.05, s));
        p.mesh.lookAt(
          p.mesh.position.x + p.vx,
          p.mesh.position.y + p.vy,
          p.mesh.position.z + p.vz,
        );
      }
      if (!any) active = false;
    },
  };
}

/**
 * Build a complete tabletop robotic assembly station (pedestal + parts tray + 6-piece build + sparks)
 * placed strictly within the arm's IK reach and clamped safely inside the workbench tabletop.
 */
export function createArmAssemblyStation(scene, { base, table, reach, variant = 0 }) {
  const mats = makeMaterials();
  const topY = table.max.y;
  const mid = table.getCenter(new THREE.Vector3());
  const toMid = Math.atan2(mid.x - base.x, mid.z - base.z);

  // Clamp candidate tabletop spots strictly inside the workbench bounds so nothing overhangs the table
  const margin = Math.max(0.028, reach * 0.22);
  const clampTable = (x, z) => new THREE.Vector3(
    Math.min(table.max.x - margin, Math.max(table.min.x + margin, x)),
    topY,
    Math.min(table.max.z - margin, Math.max(table.min.z + margin, z)),
  );

  // Place each arm's pedestal & supply tray cleanly on its own side of the workbench (even when 2 arms share one bench)
  const buildAngle = variant % 2 === 0 ? toMid + 0.14 : toMid - 0.14;
  const buildSpot = clampTable(
    base.x + Math.sin(buildAngle) * reach * 0.72,
    base.z + Math.cos(buildAngle) * reach * 0.72,
  );
  const traySide = variant % 2 === 0 ? -0.96 : 0.96;
  const traySpot = clampTable(
    base.x + Math.sin(toMid + traySide) * reach * 0.76,
    base.z + Math.cos(toMid + traySide) * reach * 0.76,
  );

  const u = Math.max(0.038, reach * 0.46);
  const root = new THREE.Group();
  root.name = `armAssemblyStation-${variant}`;

  // 1. Precision Assembly Pedestal (dark metallic octagonal pad + glowing alignment ring)
  const pedestal = new THREE.Group();
  pedestal.position.set(buildSpot.x, topY, buildSpot.z);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(u * 0.52, u * 0.57, u * 0.05, 8), mats.padMat);
  pad.position.y = u * 0.025;
  pad.receiveShadow = true;
  pad.castShadow = true;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(u * 0.43, u * 0.49, 24),
    variant % 2 === 0 ? mats.ringAmber : mats.ringMat,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = u * 0.052;
  pedestal.add(pad, ring);

  // Build assembly container sits atop the pedestal (lifts & spins when completed!)
  const buildRoot = new THREE.Group();
  buildRoot.position.y = u * 0.05;
  pedestal.add(buildRoot);
  root.add(pedestal);

  // 2. Modular Parts Supply Tray beside the pedestal
  const tray = new THREE.Group();
  tray.position.set(traySpot.x, topY, traySpot.z);
  tray.rotation.y = toMid + traySide;
  const trayBase = new THREE.Mesh(new THREE.BoxGeometry(u * 0.62, u * 0.035, u * 0.46), mats.trayMat);
  trayBase.position.y = u * 0.0175;
  trayBase.receiveShadow = true;
  trayBase.castShadow = true;
  const trayLip = new THREE.Mesh(new THREE.BoxGeometry(u * 0.66, u * 0.016, u * 0.50), mats.gold);
  trayLip.position.y = u * 0.008;
  tray.add(trayBase, trayLip);
  root.add(tray);

  // 3. Create the 6 modular parts for this variant
  const parts = (variant % 2 === 0 ? createCoreParts : createDroneParts)(u, mats);
  for (const p of parts) {
    p.mesh.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  // 4. Welding sparks system
  const sparks = createSparkSystem(u);
  root.add(sparks.group);
  scene.add(root);

  let builtCount = 0;
  let activePartIdx = -1;
  let showcaseActive = false;
  let showcaseT = 0;

  // Place all remaining parts cleanly in mini-slots on the supply tray
  const traySlotOffsets = [
    [-0.18, -0.12], [0, -0.12], [0.18, -0.12],
    [-0.18, 0.12], [0, 0.12], [0.18, 0.12],
  ];

  const resetPartsToTray = () => {
    builtCount = 0;
    activePartIdx = -1;
    showcaseActive = false;
    showcaseT = 0;
    buildRoot.position.y = u * 0.05;
    buildRoot.rotation.y = 0;
    buildRoot.scale.setScalar(1);
    parts.forEach((p, idx) => {
      if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
      const [ox, oz] = traySlotOffsets[idx % traySlotOffsets.length];
      p.mesh.position.set(ox * u, u * 0.038, oz * u);
      p.mesh.rotation.set(0, 0, 0);
      p.mesh.scale.setScalar(0.55); // compactly nestled on the parts tray until picked up
      tray.add(p.mesh);
    });
  };
  resetPartsToTray();

  return {
    root,
    pedestal,
    tray,
    buildSpot,
    traySpot,
    unit: u,
    partCount: parts.length,
    getBuiltCount: () => builtCount,
    getBuildTargetPos(partIdx) {
      const p = parts[partIdx % parts.length];
      pedestal.updateMatrixWorld(true);
      return new THREE.Vector3(
        pedestal.position.x + p.targetLocal.x,
        pedestal.position.y + u * 0.05 + p.targetLocal.y + p.gripOffsetY,
        pedestal.position.z + p.targetLocal.z,
      );
    },
    getTrayPickPos(partIdx) {
      const [ox, oz] = traySlotOffsets[partIdx % traySlotOffsets.length];
      tray.updateMatrixWorld(true);
      const worldP = new THREE.Vector3(ox * u, u * 0.06, oz * u).applyMatrix4(tray.matrixWorld);
      return worldP;
    },
    grabPart(partIdx, clawWorldPos) {
      const p = parts[partIdx];
      if (!p) return;
      activePartIdx = partIdx;
      if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
      p.mesh.scale.setScalar(1);
      p.mesh.position.copy(clawWorldPos);
      p.mesh.position.y -= p.gripOffsetY;
      root.add(p.mesh);
    },
    followClaw(clawWorldPos, rollRad = 0) {
      if (activePartIdx < 0) return;
      const p = parts[activePartIdx];
      if (!p) return;
      p.mesh.position.set(clawWorldPos.x, clawWorldPos.y - p.gripOffsetY, clawWorldPos.z);
      p.mesh.rotation.y = rollRad;
    },
    placePart(partIdx) {
      const p = parts[partIdx];
      if (!p) return;
      activePartIdx = -1;
      if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
      p.mesh.scale.setScalar(1);
      p.mesh.position.copy(p.targetLocal);
      p.mesh.rotation.set(0, 0, 0);
      buildRoot.add(p.mesh);
      builtCount = Math.max(builtCount, partIdx + 1);
      const sparkPos = new THREE.Vector3(
        pedestal.position.x + p.targetLocal.x,
        pedestal.position.y + u * 0.05 + p.targetLocal.y + u * 0.10,
        pedestal.position.z + p.targetLocal.z,
      );
      sparks.burst(sparkPos);
      if (builtCount >= parts.length) {
        showcaseActive = true;
        showcaseT = 0;
      }
    },
    resetBuild() {
      sparks.burst(new THREE.Vector3(pedestal.position.x, pedestal.position.y + u * 0.25, pedestal.position.z));
      resetPartsToTray();
    },
    update(dt) {
      sparks.update(dt);
      // Spin gyro/halo sub-parts gently once installed
      for (let idx = 0; idx < builtCount; idx++) {
        if (parts[idx]?.spin) parts[idx].mesh.rotation.y += dt * 1.8;
      }
      // Subtle alignment ring pulse
      ring.rotation.z += dt * (showcaseActive ? 1.4 : 0.35);
      // Powered-up levitation & proud spin showcase once all 6 pieces are assembled!
      if (showcaseActive) {
        showcaseT += dt;
        const lift = Math.min(1, showcaseT / 0.8);
        const bob = Math.sin(showcaseT * 2.8) * u * 0.04;
        buildRoot.position.y = u * 0.05 + lift * u * 0.16 + bob;
        buildRoot.rotation.y += dt * 1.15;
      }
    },
    getDebugState() {
      return {
        variant: variant % 2 === 0 ? 'quantum-core' : 'hover-drone',
        builtCount,
        totalParts: parts.length,
        carryingPart: activePartIdx,
        showcaseActive,
      };
    },
  };
}
