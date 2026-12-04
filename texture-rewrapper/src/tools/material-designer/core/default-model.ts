import * as THREE from 'three';
import type { SampleModelId } from '../types.ts';

export const SAMPLE_MODELS: { id: SampleModelId; label: string }[] = [
  { id: 'calibration-orb', label: 'Calibration Orb' },
  { id: 'torus-knot', label: 'Torus Knot' },
  { id: 'machined-visor', label: 'Machined Helmet' },
  { id: 'studio-cube', label: 'Beveled Block' },
];

function prepGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (geo.attributes.uv && !geo.attributes.uv2) {
    geo.setAttribute('uv2', geo.attributes.uv);
  }
  if (geo.index && geo.attributes.uv && geo.attributes.normal) {
    try {
      geo.computeTangents();
    } catch {
      // Non-indexed or degenerate UV fallback is fine
    }
  }
  return geo;
}

/**
 * Builds composite studio shader calibration models (3-8 distinct parts, grounded flush at y = 0).
 */
export function buildSampleModel(sampleId: SampleModelId = 'calibration-orb'): THREE.Group {
  const root = new THREE.Group();
  root.name = `Sample_${sampleId}`;

  if (sampleId === 'calibration-orb') {
    // 7-part Shader Calibration Orb (primary core, outer shell, equatorial ring, twin gimbal bands, emissive accent torus, crown cap, beveled base)
    const basePoints = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.92, 0),
      new THREE.Vector2(0.96, 0.08),
      new THREE.Vector2(0.84, 0.18),
      new THREE.Vector2(0.68, 0.22),
      new THREE.Vector2(0.56, 0.34),
      new THREE.Vector2(0.001, 0.34),
    ];
    const pedestalGeo = prepGeometry(new THREE.LatheGeometry(basePoints, 64));
    const pedestal = new THREE.Mesh(pedestalGeo, new THREE.MeshStandardMaterial({ color: 0x303238 }));
    pedestal.name = 'Base Pedestal';
    pedestal.userData.groupName = 'Chassis';
    root.add(pedestal);

    // Main outer calibration shell (cutaway hollow profile via Lathe)
    const shellGeo = prepGeometry(new THREE.SphereGeometry(0.88, 72, 48));
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0x7b828e }));
    shell.name = 'Primary Shader Core';
    shell.position.y = 1.18;
    shell.userData.groupName = 'Core';
    root.add(shell);

    // Equatorial machined precision flange
    const flangeGeo = prepGeometry(new THREE.TorusGeometry(0.93, 0.085, 32, 96));
    const flange = new THREE.Mesh(flangeGeo, new THREE.MeshStandardMaterial({ color: 0x525761 }));
    flange.name = 'Equatorial Armor Ring';
    flange.rotation.x = Math.PI / 2;
    flange.position.y = 1.18;
    flange.userData.groupName = 'Armor';
    root.add(flange);

    // Tilted meridian gimbal band
    const gimbalGeo = prepGeometry(new THREE.TorusGeometry(0.98, 0.048, 24, 96));
    const gimbal = new THREE.Mesh(gimbalGeo, new THREE.MeshStandardMaterial({ color: 0x434852 }));
    gimbal.name = 'Meridian Gimbal Band';
    gimbal.position.y = 1.18;
    gimbal.rotation.set(0.55, 0.35, 0.25);
    gimbal.userData.groupName = 'Armor';
    root.add(gimbal);

    // Recessed accent collar ring
    const accentRingGeo = prepGeometry(new THREE.TorusGeometry(0.76, 0.036, 20, 72));
    const accentRing = new THREE.Mesh(accentRingGeo, new THREE.MeshStandardMaterial({ color: 0xe6a23a }));
    accentRing.name = 'Emitter Accent Ring';
    accentRing.rotation.x = Math.PI / 2;
    accentRing.position.y = 0.56;
    accentRing.userData.groupName = 'Accents';
    root.add(accentRing);

    // Crown machined finial cap
    const crownPoints = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.36, 0),
      new THREE.Vector2(0.32, 0.09),
      new THREE.Vector2(0.2, 0.14),
      new THREE.Vector2(0.14, 0.22),
      new THREE.Vector2(0.001, 0.22),
    ];
    const crownGeo = prepGeometry(new THREE.LatheGeometry(crownPoints, 48));
    const crown = new THREE.Mesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x5b6069 }));
    crown.name = 'Crown Finial Cap';
    crown.position.y = 1.98;
    crown.userData.groupName = 'Chassis';
    root.add(crown);

    // Front optical calibration bevel medallion
    const lensBezelGeo = prepGeometry(new THREE.CylinderGeometry(0.32, 0.37, 0.16, 48));
    const lensBezel = new THREE.Mesh(lensBezelGeo, new THREE.MeshStandardMaterial({ color: 0x3b3f47 }));
    lensBezel.name = 'Optic Lens Housing';
    lensBezel.rotation.x = Math.PI / 2;
    lensBezel.position.set(0, 1.18, 0.82);
    lensBezel.userData.groupName = 'Accents';
    root.add(lensBezel);
  } else if (sampleId === 'torus-knot') {
    const knotGeo = prepGeometry(new THREE.TorusKnotGeometry(0.66, 0.22, 180, 36));
    const knot = new THREE.Mesh(knotGeo, new THREE.MeshStandardMaterial({ color: 0x808590 }));
    knot.name = 'Sculpted Torus Knot';
    knot.position.y = 1.15;
    knot.userData.groupName = 'Core';
    root.add(knot);

    const baseGeo = prepGeometry(new THREE.CylinderGeometry(0.75, 0.85, 0.16, 48));
    const base = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ color: 0x2c2e34 }));
    base.name = 'Display Plinth';
    base.position.y = 0.08;
    base.userData.groupName = 'Chassis';
    root.add(base);

    const stemGeo = prepGeometry(new THREE.CylinderGeometry(0.09, 0.14, 0.34, 24));
    const stem = new THREE.Mesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x454952 }));
    stem.name = 'Plinth Mount';
    stem.position.y = 0.28;
    stem.userData.groupName = 'Chassis';
    root.add(stem);
  } else if (sampleId === 'machined-visor') {
    // Stylized sculpted helmet / industrial pod assembly
    const shellGeo = prepGeometry(new THREE.SphereGeometry(0.84, 64, 48));
    shellGeo.scale(0.95, 1.08, 1.1);
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0x626873 }));
    shell.name = 'Outer Helmet Shell';
    shell.position.y = 1.18;
    shell.userData.groupName = 'Armor';
    root.add(shell);

    const visorGeo = prepGeometry(new THREE.SphereGeometry(0.79, 48, 32, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.28, Math.PI * 0.34));
    visorGeo.scale(1.0, 1.06, 1.14);
    const visor = new THREE.Mesh(visorGeo, new THREE.MeshStandardMaterial({ color: 0x1a1e26 }));
    visor.name = 'Front Visor Plate';
    visor.position.set(0, 1.18, 0.08);
    visor.rotation.y = -Math.PI / 2;
    visor.userData.groupName = 'Optics';
    root.add(visor);

    const earL = new THREE.Mesh(
      prepGeometry(new THREE.CylinderGeometry(0.24, 0.28, 0.2, 32)),
      new THREE.MeshStandardMaterial({ color: 0x434852 })
    );
    earL.name = 'Left Sensor Pod';
    earL.rotation.z = Math.PI / 2;
    earL.position.set(-0.82, 1.14, -0.05);
    earL.userData.groupName = 'Accents';
    root.add(earL);

    const earR = earL.clone();
    earR.name = 'Right Sensor Pod';
    earR.position.x = 0.82;
    root.add(earR);

    const collar = new THREE.Mesh(
      prepGeometry(new THREE.TorusGeometry(0.62, 0.12, 24, 64)),
      new THREE.MeshStandardMaterial({ color: 0x33373e })
    );
    collar.name = 'Neck Collar';
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.24;
    collar.userData.groupName = 'Chassis';
    root.add(collar);
  } else {
    // Architectural beveled studio showcase block with machined inset rings
    const shape = new THREE.Shape();
    const s = 0.68;
    const r = 0.14;
    shape.moveTo(-s + r, -s);
    shape.lineTo(s - r, -s);
    shape.quadraticCurveTo(s, -s, s, -s + r);
    shape.lineTo(s, s - r);
    shape.quadraticCurveTo(s, s, s - r, s);
    shape.lineTo(-s + r, s);
    shape.quadraticCurveTo(-s, s, -s, s - r);
    shape.lineTo(-s, -s + r);
    shape.quadraticCurveTo(-s, -s, -s + r, -s);

    const extrudeGeo = prepGeometry(
      new THREE.ExtrudeGeometry(shape, {
        depth: 1.1,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.12,
        bevelSegments: 8,
      })
    );
    extrudeGeo.center();
    const block = new THREE.Mesh(extrudeGeo, new THREE.MeshStandardMaterial({ color: 0x707580 }));
    block.name = 'Beveled Core Block';
    block.position.y = 0.96;
    block.userData.groupName = 'Core';
    root.add(block);

    const insetRing = new THREE.Mesh(
      prepGeometry(new THREE.TorusGeometry(0.42, 0.075, 24, 64)),
      new THREE.MeshStandardMaterial({ color: 0x3b3f47 })
    );
    insetRing.name = 'Front Relief Ring';
    insetRing.position.set(0, 0.96, 0.68);
    insetRing.userData.groupName = 'Accents';
    root.add(insetRing);

    const plinth = new THREE.Mesh(
      prepGeometry(new THREE.BoxGeometry(1.75, 0.14, 1.75)),
      new THREE.MeshStandardMaterial({ color: 0x292b30 })
    );
    plinth.name = 'Base Slab';
    plinth.position.y = 0.07;
    plinth.userData.groupName = 'Chassis';
    root.add(plinth);
  }

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Ground flush on y = 0
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    root.position.y -= box.min.y;
  }

  return root;
}
