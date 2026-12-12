import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import { analysePhysics, isColliderName, matchColliderName } from '../src/shared/physics/diagnostics.js';
import {
  addCollidersToDocument,
  computeColliderFromPoints,
  formatColliderName,
} from '../src/shared/physics/colliders.js';

function makeCubeDocument(meshName = 'Crate') {
  const doc = new Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene('Scene');

  // Unit cube from (-0.5, 0, -0.5) to (0.5, 1, 0.5)
  const positions = new Float32Array([
    -0.5, 0, -0.5,
     0.5, 0, -0.5,
     0.5, 1, -0.5,
    -0.5, 1, -0.5,
    -0.5, 0,  0.5,
     0.5, 0,  0.5,
     0.5, 1,  0.5,
    -0.5, 1,  0.5,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
  ]);

  const pos = doc.createAccessor('pos').setType('VEC3').setArray(positions).setBuffer(buf);
  const idx = doc.createAccessor('idx').setType('SCALAR').setArray(indices).setBuffer(buf);
  const prim = doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx);
  const mesh = doc.createMesh(meshName).addPrimitive(prim);
  const node = doc.createNode(meshName).setMesh(mesh);
  scene.addChild(node);
  return doc;
}

describe('Physics Diagnostics (GLB Inspector #1)', () => {
  it('recognises Unreal, Generic, and Godot collider naming conventions', () => {
    assert.equal(matchColliderName('UCX_Crate_01')?.shape, 'convex');
    assert.equal(matchColliderName('UBX_Crate')?.shape, 'box');
    assert.equal(matchColliderName('USP_Ball')?.shape, 'sphere');
    assert.equal(matchColliderName('UCP_Pillar')?.shape, 'capsule');
    assert.equal(matchColliderName('COL_Wall')?.convention, 'Generic (COL_)');
    assert.equal(matchColliderName('Table-colonly')?.convention, 'Godot (Collider only)');
    assert.equal(isColliderName('HeroMesh'), false);
  });

  it('flags missing colliders, negative/non-uniform scales, dense meshes, and bounds issues', () => {
    const mockAnalysis = {
      rawJson: {
        extensionsUsed: ['KHR_physics_rigid_bodies'],
        nodes: [
          { name: 'Body', mesh: 0 },
          { name: 'MirroredArm', mesh: 1 },
          { name: 'StretchedProp', mesh: 2 },
        ],
      },
      extensions: { raw: ['KHR_physics_rigid_bodies'], used: [] },
      bounds: { min: [2, 0.5, 0], max: [3, 2.5, 1], size: [1, 2, 1] },
      meshes: [
        { index: 0, name: 'BodyMesh', triangleCount: 25000, vertexCount: 15000 },
        { index: 1, name: 'ArmMesh', triangleCount: 800, vertexCount: 500 },
        { index: 2, name: 'PropMesh', triangleCount: 400, vertexCount: 250 },
      ],
      scenes: [
        {
          name: 'Scene',
          nodes: [
            { index: 0, name: 'Body', mesh: 0, skin: null, joint: false, scale: [1, 1, 1], children: [] },
            { index: 1, name: 'MirroredArm', mesh: 1, skin: null, joint: false, scale: [-1, 1, 1], children: [] },
            { index: 2, name: 'StretchedProp', mesh: 2, skin: null, joint: false, scale: [1, 2.5, 1], children: [] },
          ],
        },
      ],
    };

    const diag = analysePhysics(mockAnalysis);
    assert.equal(diag.status, 'fail');
    assert.deepEqual(diag.physicsExtensions, ['KHR_physics_rigid_bodies']);
    assert.equal(diag.counts.colliders, 0);
    assert.equal(diag.counts.missingColliders, 3);
    assert.equal(diag.counts.scaleIssues, 2);
    assert.equal(diag.counts.denseMeshes, 1);
    assert.equal(diag.denseMeshes[0].severity, 'error');
    assert.ok(diag.scaleIssues.some((s) => s.nodeName === 'MirroredArm' && s.hasNegative));
    assert.ok(diag.scaleIssues.some((s) => s.nodeName === 'StretchedProp' && s.nonUniform));
    assert.ok(diag.bounds.volume === 2);
    assert.ok(diag.bounds.pivotWarning, 'Expected pivot offset warning for off-centre bounds');
  });

  it('passes cleanly when matching UCX_ colliders and unit scales are present', () => {
    const cleanAnalysis = {
      rawJson: { nodes: [] },
      extensions: { raw: [], used: [] },
      bounds: { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5], size: [1, 1, 1] },
      meshes: [
        { index: 0, name: 'Crate', triangleCount: 120, vertexCount: 80 },
        { index: 1, name: 'UCX_Crate', triangleCount: 12, vertexCount: 8 },
      ],
      scenes: [
        {
          name: 'Scene',
          nodes: [
            { index: 0, name: 'Crate', mesh: 0, skin: null, joint: false, scale: [1, 1, 1], children: [] },
            { index: 1, name: 'UCX_Crate', mesh: 1, skin: null, joint: false, scale: [1, 1, 1], children: [] },
          ],
        },
      ],
    };

    const diag = analysePhysics(cleanAnalysis);
    assert.equal(diag.status, 'ready');
    assert.equal(diag.counts.colliders, 1);
    assert.equal(diag.counts.missingColliders, 0);
    assert.equal(diag.counts.scaleIssues, 0);
  });
});

describe('Collider Simplification (GLB Optimiser #2)', () => {
  const samplePoints = new Float32Array([
    -0.5, 0, -0.5,
     0.5, 0, -0.5,
     0.5, 2, -0.5,
    -0.5, 2, -0.5,
    -0.5, 0,  0.5,
     0.5, 0,  0.5,
     0.5, 2,  0.5,
    -0.5, 2,  0.5,
     0.0, 2.2, 0.0,
  ]);

  it('builds Box, Sphere, Capsule, Convex Hull, and Auto descriptors', () => {
    const box = computeColliderFromPoints(samplePoints, 'box');
    assert.equal(box.shape, 'box');
    assert.equal(box.triangleCount, 12);

    const sphere = computeColliderFromPoints(samplePoints, 'sphere');
    assert.equal(sphere.shape, 'sphere');
    assert.ok(sphere.radius > 1.0);

    const capsule = computeColliderFromPoints(samplePoints, 'capsule');
    assert.equal(capsule.shape, 'capsule');
    assert.equal(capsule.axis, 'y');
    assert.ok(capsule.radius > 0.5);

    const convex = computeColliderFromPoints(samplePoints, 'convex');
    assert.equal(convex.shape, 'convex');
    assert.ok(convex.triangleCount >= 12);
    assert.ok(convex.hullPoints.length >= 24);

    const auto = computeColliderFromPoints(samplePoints, 'auto');
    assert.ok(['box', 'sphere', 'capsule', 'convex'].includes(auto.shape));
  });

  it('injects named collider nodes into a GLB Document and survives binary round-trip', async () => {
    const doc = makeCubeDocument('WoodenCrate');
    const report = addCollidersToDocument(doc, { shape: 'convex', scope: 'per-mesh', naming: 'unreal' });

    assert.equal(report.created, 1);
    assert.equal(report.colliders[0].name, 'UCX_WoodenCrate');
    assert.ok(report.totalTriangles >= 12);

    const io = new NodeIO();
    const glbBytes = await io.writeBinary(doc);
    const reloaded = await io.readBinary(glbBytes);
    const nodeNames = reloaded.getRoot().listNodes().map((n) => n.getName());
    assert.ok(nodeNames.includes('WoodenCrate'));
    assert.ok(nodeNames.includes('UCX_WoodenCrate'));

    // Re-running should skip existing collider nodes and not create UCX_UCX_WoodenCrate
    const secondRun = addCollidersToDocument(reloaded, { shape: 'box', scope: 'per-mesh', naming: 'generic' });
    assert.equal(secondRun.created, 1);
    assert.equal(secondRun.colliders[0].name, 'COL_WoodenCrate');
    assert.equal(formatColliderName('Crate', 'box', 'godot'), 'Crate-colonly');
  });
});

describe('Rapier WASM Drop Simulation (Asset Arranger #3)', () => {
  it('initialises Rapier WASM, drops a convex hull body, and collides with the ground at Y = 0', async () => {
    const mod = await import('@dimforge/rapier3d-compat');
    const RAPIER = mod.default || mod;
    await RAPIER.init();

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20), groundBody);

    const pts = new Float32Array([
      -0.5, -0.5, -0.5,  0.5, -0.5, -0.5,  0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
      -0.5, -0.5,  0.5,  0.5, -0.5,  0.5,  0.5, 0.5,  0.5, -0.5, 0.5,  0.5,
    ]);
    const desc = computeColliderFromPoints(pts, 'convex');
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 3.0, 0));
    const colDesc = RAPIER.ColliderDesc.convexHull(desc.hullPoints);
    assert.ok(colDesc, 'Rapier convexHull should accept our generated hullPoints');
    world.createCollider(colDesc.setRestitution(0.2), body);

    const startY = body.translation().y;
    for (let i = 0; i < 120; i += 1) {
      world.timestep = 1 / 60;
      world.step();
    }
    const endY = body.translation().y;
    world.free();

    assert.ok(endY < startY - 1.5, `Expected body to fall under gravity (start=${startY}, end=${endY})`);
    assert.ok(endY >= 0.4 && endY <= 0.7, `Expected unit cube centre to rest on Y=0 ground (~0.5, got ${endY})`);
  });
});
