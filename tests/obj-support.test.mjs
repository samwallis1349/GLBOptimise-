import test from 'node:test';
import assert from 'node:assert/strict';

import { isFbx, isObj, isMtl, matchesBridgeFormat, needsConversion } from '../src/shared/fbx/fbxToGlb.js';
import { TOOLS, getToolById } from '../src/shared/config/tools.js';
import { THUMBNAIL_MAKER_CONFIG } from '../src/tools/thumbnail-maker/config.js';
import { validateBatch } from '../src/tools/thumbnail-maker/batchQueue.js';
import { ARRANGER_CONFIG } from '../src/tools/glb-builder/config.js';

test('fbxToGlb helpers detect .obj, .mtl, and .fbx files cleanly', async () => {
  const objFile = new File(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'], 'crate.obj');
  const mtlFile = new File(['newmtl wood\nKd 0.5 0.3 0.1\n'], 'crate.mtl');
  const fbxFile = new File([new Uint8Array([1, 2, 3])], 'hero.fbx');
  const glbFile = new File([new Uint8Array([1, 2, 3])], 'hero.glb');

  assert.equal(isObj(objFile), true);
  assert.equal(isMtl(mtlFile), true);
  assert.equal(isFbx(fbxFile), true);
  assert.equal(matchesBridgeFormat(objFile, { fbx: true, obj: false }), false);
  assert.equal(matchesBridgeFormat(objFile, { fbx: true, obj: true }), true);
  assert.equal(await needsConversion([objFile, mtlFile], { fbx: true, obj: true }), true);
  assert.equal(await needsConversion([glbFile], { fbx: true, obj: true }), false);
});

test('GLB Builder and Thumbnail Maker configs natively include OBJ', () => {
  assert.ok(ARRANGER_CONFIG.modelExtensions.includes('obj'));
  assert.match(ARRANGER_CONFIG.accept, /\.obj/);
  assert.match(ARRANGER_CONFIG.accept, /\.mtl/);

  assert.ok(THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes('obj'));
  assert.doesNotThrow(() => validateBatch([
    new File(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'], 'prop.obj'),
    new File([new Uint8Array([1, 2, 3])], 'hero.glb'),
  ]));
});

test('all target 3D tools register acceptedFormats and OBJ flags in tools.js', () => {
  const objBridgeTools = ['optimise-glb', 'asset-pipeline', 'reduce-polys', 'compress-textures', 'generate-lods', 'inspect-glb', 'asset-compare', 'asset-report'];
  for (const id of objBridgeTools) {
    const t = getToolById(id);
    assert.ok(t, `missing tool ${id}`);
    assert.equal(t.objInput, true, `${id} must set objInput: true`);
    assert.ok(t.acceptedFormats?.includes('OBJ'), `${id} acceptedFormats must include OBJ`);
  }
  for (const id of ['optimise-glb', 'reduce-polys', 'generate-lods']) {
    assert.equal(getToolById(id).objOutput, true, `${id} must set objOutput: true`);
  }
  const nativeObjTools = ['glb-builder', 'thumbnail-maker', 'motion-forge', 'mobile-ready-checker', 'model-to-iso-sprites', 'convert-files', 'variant-forge', 'texture-rewrapper', 'model-splitter', 'character-workshop', 'palm-bake'];
  for (const id of nativeObjTools) {
    const t = getToolById(id);
    assert.ok(t?.acceptedFormats?.includes('OBJ'), `${id} acceptedFormats must include OBJ`);
  }
  // Ensure animation/rig tools explicitly list their formats without OBJ
  for (const id of ['strip-animations', 'animation-optimiser', 'rig-inspector', 'animation-inspector']) {
    const t = getToolById(id);
    assert.ok(t?.acceptedFormats?.length >= 2, `${id} must list acceptedFormats`);
    assert.ok(!t.acceptedFormats.includes('OBJ'), `${id} should not claim OBJ`);
  }
  assert.ok(TOOLS.length > 20);
});
