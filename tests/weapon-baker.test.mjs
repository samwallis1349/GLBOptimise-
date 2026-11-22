import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  findSocketBones,
  computeAutoWeaponScale,
  computePalmOffset,
  defaultSocketTransform,
  applySocketTransform,
} from '../src/tools/weapon-baker/sockets.js';

test('findSocketBones detects humanoid right/left hand and back bones', () => {
  const root = new THREE.Group();
  const spine2 = new THREE.Bone(); spine2.name = 'mixamorigSpine2';
  const rHand = new THREE.Bone(); rHand.name = 'mixamorigRightHand';
  const rThumb = new THREE.Bone(); rThumb.name = 'mixamorigRightHandThumb1';
  const lHand = new THREE.Bone(); lHand.name = 'LeftHand';
  root.add(spine2, rHand, rThumb, lHand);

  const found = findSocketBones(root);
  assert.equal(found.rightHand, rHand);
  assert.equal(found.leftHand, lHand);
  assert.equal(found.back, spine2);
  assert.equal(found.allBones.length, 4);
});

test('computeAutoWeaponScale and applySocketTransform work as expected', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), new THREE.MeshBasicMaterial());
  const scale = computeAutoWeaponScale(mesh, 1.8, 'right');
  assert.ok(scale > 0.5 && scale < 1.2);

  const holder = new THREE.Group();
  const t = { ...defaultSocketTransform('right'), posX: 0.1, rotY: 45, scale: 1.25, flip: true };
  applySocketTransform(holder, t, 0.01);
  assert.ok(Math.abs(holder.position.x - 10) < 1e-4);
  assert.ok(Math.abs(holder.scale.x - 1.25) < 1e-6);
});

test('computePalmOffset shifts wrist anchor into palm along forearm-to-wrist direction', () => {
  const forearm = new THREE.Bone(); forearm.position.set(0, 0, 0);
  const hand = new THREE.Bone(); hand.position.set(0, 0.3, 0);
  forearm.add(hand);
  const palm = computePalmOffset(hand, 1.8, 'right');
  assert.ok(palm.posY > 0.04 && palm.posY < 0.08);
});
