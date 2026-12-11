/**
 * Generates a realistic, detailed, unrigged Adventure Backpack GLB
 * at public/tools/character-equipment-animator/sample-backpack.glb
 * using @gltf-transform/core + Three.js geometries (no skeleton, pure PBR meshes).
 */
import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

function createRoundedBoxGeometry(w, h, d, r = 0.04, segs = 3) {
  const geo = new THREE.BoxGeometry(w, h, d, segs * 2, segs * 2, segs * 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  const hz = d / 2 - r;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const cx = THREE.MathUtils.clamp(v.x, -hx, hx);
    const cy = THREE.MathUtils.clamp(v.y, -hy, hy);
    const cz = THREE.MathUtils.clamp(v.z, -hz, hz);
    const dx = v.x - cx;
    const dy = v.y - cy;
    const dz = v.z - cz;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-5) {
      v.set(cx + (dx / len) * r, cy + (dy / len) * r, cz + (dz / len) * r);
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function addPart(doc, scene, buffer, name, geo, mat, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  nonIndexed.computeVertexNormals();
  const posAttr = nonIndexed.getAttribute('position');
  const normAttr = nonIndexed.getAttribute('normal');
  const uvAttr = nonIndexed.getAttribute('uv');

  const posAcc = doc.createAccessor(`${name}_pos`).setType('VEC3').setArray(new Float32Array(posAttr.array)).setBuffer(buffer);
  const normAcc = doc.createAccessor(`${name}_norm`).setType('VEC3').setArray(new Float32Array(normAttr.array)).setBuffer(buffer);

  const prim = doc.createPrimitive()
    .setAttribute('POSITION', posAcc)
    .setAttribute('NORMAL', normAcc)
    .setMaterial(mat);

  if (uvAttr) {
    const uvAcc = doc.createAccessor(`${name}_uv`).setType('VEC2').setArray(new Float32Array(uvAttr.array)).setBuffer(buffer);
    prim.setAttribute('TEXCOORD_0', uvAcc);
  }

  const mesh = doc.createMesh(name).addPrimitive(prim);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
  const node = doc.createNode(name)
    .setMesh(mesh)
    .setTranslation(position)
    .setRotation([q.x, q.y, q.z, q.w])
    .setScale(scale);
  scene.addChild(node);
}

async function main() {
  const doc = new Document();
  const buffer = doc.createBuffer('backpack_buffer');
  const scene = doc.createScene('AdventureBackpack');

  // Materials inspired by the stylized amber-orange & dark charcoal adventure pack
  const matOrange = doc.createMaterial('PackCanvasOrange')
    .setBaseColorFactor([0.88, 0.44, 0.10, 1.0])
    .setRoughnessFactor(0.68)
    .setMetallicFactor(0.05);

  const matAmberTrim = doc.createMaterial('PackTrimAmber')
    .setBaseColorFactor([0.96, 0.68, 0.18, 1.0])
    .setRoughnessFactor(0.55)
    .setMetallicFactor(0.12);

  const matCharcoal = doc.createMaterial('PackStrapCharcoal')
    .setBaseColorFactor([0.14, 0.16, 0.20, 1.0])
    .setRoughnessFactor(0.75)
    .setMetallicFactor(0.08);

  const matSteel = doc.createMaterial('PackBuckleSteel')
    .setBaseColorFactor([0.74, 0.77, 0.82, 1.0])
    .setRoughnessFactor(0.32)
    .setMetallicFactor(0.85);

  const matLeather = doc.createMaterial('PackLeatherDark')
    .setBaseColorFactor([0.24, 0.15, 0.10, 1.0])
    .setRoughnessFactor(0.62)
    .setMetallicFactor(0.05);

  // Main backpack body (centered around X=0, Y=0, Z=0; back plate faces +Z toward character spine)
  addPart(doc, scene, buffer, 'MainBody', createRoundedBoxGeometry(0.34, 0.44, 0.18, 0.055, 3), matOrange, [0, 0, -0.09]);
  // Upper hood / flap
  addPart(doc, scene, buffer, 'TopFlap', createRoundedBoxGeometry(0.32, 0.14, 0.19, 0.045, 2), matAmberTrim, [0, 0.17, -0.095], [0.12, 0, 0]);
  // Back ergonomic cushion pad
  addPart(doc, scene, buffer, 'BackPad', createRoundedBoxGeometry(0.30, 0.39, 0.04, 0.015, 2), matCharcoal, [0, -0.01, -0.005]);
  // Front lower utility pocket
  addPart(doc, scene, buffer, 'FrontPocket', createRoundedBoxGeometry(0.26, 0.19, 0.08, 0.03, 2), matCharcoal, [0, -0.08, -0.20]);
  // Front pocket amber accent stripe
  addPart(doc, scene, buffer, 'FrontPocketTrim', createRoundedBoxGeometry(0.24, 0.035, 0.084, 0.01, 2), matAmberTrim, [0, 0.005, -0.202]);
  // Side pouches (left & right)
  addPart(doc, scene, buffer, 'SidePouchLeft', createRoundedBoxGeometry(0.075, 0.21, 0.12, 0.025, 2), matCharcoal, [-0.19, -0.06, -0.10]);
  addPart(doc, scene, buffer, 'SidePouchRight', createRoundedBoxGeometry(0.075, 0.21, 0.12, 0.025, 2), matCharcoal, [0.19, -0.06, -0.10]);
  // Side pouch amber caps
  addPart(doc, scene, buffer, 'SideCapLeft', createRoundedBoxGeometry(0.08, 0.04, 0.125, 0.012, 2), matOrange, [-0.19, 0.05, -0.10]);
  addPart(doc, scene, buffer, 'SideCapRight', createRoundedBoxGeometry(0.08, 0.04, 0.125, 0.012, 2), matOrange, [0.19, 0.05, -0.10]);
  // Vertical compression straps + metal buckles
  for (const sx of [-0.095, 0.095]) {
    addPart(doc, scene, buffer, `Strap_${sx > 0 ? 'R' : 'L'}`, createRoundedBoxGeometry(0.032, 0.42, 0.02, 0.006, 2), matLeather, [sx, 0.02, -0.185]);
    addPart(doc, scene, buffer, `Buckle_${sx > 0 ? 'R' : 'L'}`, createRoundedBoxGeometry(0.044, 0.05, 0.028, 0.006, 2), matSteel, [sx, 0.06, -0.192]);
  }
  // Top rolled sleeping pad / bedroll
  addPart(doc, scene, buffer, 'TopBedroll', new THREE.CylinderGeometry(0.052, 0.052, 0.30, 18, 4), matCharcoal, [0, 0.255, -0.09], [0, 0, Math.PI / 2]);
  addPart(doc, scene, buffer, 'BedrollBandL', new THREE.CylinderGeometry(0.056, 0.056, 0.024, 18, 1), matAmberTrim, [-0.09, 0.255, -0.09], [0, 0, Math.PI / 2]);
  addPart(doc, scene, buffer, 'BedrollBandR', new THREE.CylinderGeometry(0.056, 0.056, 0.024, 18, 1), matAmberTrim, [0.09, 0.255, -0.09], [0, 0, Math.PI / 2]);
  // Top carry handle
  addPart(doc, scene, buffer, 'CarryHandle', new THREE.TorusGeometry(0.045, 0.012, 10, 18, Math.PI), matLeather, [0, 0.22, -0.02], [0.35, 0, 0]);
  // Shoulder strap stubs wrapping slightly toward +Z
  for (const sx of [-0.11, 0.11]) {
    addPart(doc, scene, buffer, `ShoulderStrap_${sx > 0 ? 'R' : 'L'}`, createRoundedBoxGeometry(0.046, 0.36, 0.025, 0.008, 3), matCharcoal, [sx, 0.01, 0.012]);
  }
  // Bottom hanging charm / pouch (great for demonstrating flexible multi-bone bounce & sway!)
  addPart(doc, scene, buffer, 'BottomRoll', new THREE.CylinderGeometry(0.045, 0.045, 0.26, 16, 4), matLeather, [0, -0.245, -0.11], [0, 0, Math.PI / 2]);
  addPart(doc, scene, buffer, 'ZipperPull', new THREE.SphereGeometry(0.018, 10, 10), matSteel, [0, -0.02, -0.25]);

  const outPath = 'public/tools/character-equipment-animator/sample-backpack.glb';
  mkdirSync(dirname(outPath), { recursive: true });
  const io = new NodeIO();
  await io.write(outPath, doc);
  console.log('Generated', outPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
