import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, TOOLS, PINNED_ORDER, getOrderedTools, getBentoTools } from '../src/shared/config/tools.js';
import { groupByCategory } from '../src/shared/config/homeLayout.js';
import { rankByUsage } from '../src/services/UsageService.js';
import { computeMediaFit } from '../src/shared/components/AdvertCard.js';
import worker from '../worker/index.js';

function memoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      const hit = store.get(key);
      if (!hit) return null;
      return type === 'json' ? JSON.parse(hit.value) : hit.value;
    },
    async put(key, value, opts = {}) {
      store.set(key, { value, metadata: opts.metadata });
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '' } = {}) {
      const keys = [...store.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([name, entry]) => ({ name, metadata: entry.metadata }));
      return { keys, list_complete: true };
    },
  };
}

test('Retarget Baker and GLB Builder & Merger lead the top grid by runs, and VectorForge sits in the 3rd grid', () => {
  const runs = { 'retarget-baker': 51, 'glb-builder': 44, 'line-studio': 22, 'rig-inspector': 22, 'reduce-polys': 17, 'optimise-glb': 8, 'image-to-vector': 8, 'pack-pbr': 7 };
  const groups = groupByCategory(rankByUsage(getOrderedTools(), runs, PINNED_ORDER));

  assert.equal(CATEGORIES[0].id, 'build', 'Build & Convert is the top grid');
  assert.equal(groups[0].tools[0].id, '3d-model-viewer', '3D Model Viewer keeps the wide live slot 0');
  assert.equal(groups[0].tools[1].id, 'retarget-baker', 'Retarget Baker leads the top grid beside the viewer');
  assert.equal(groups[0].tools[2].id, 'glb-builder', 'GLB Builder & Merger sits in the top grid right behind Retarget Baker');

  assert.equal(groups[2].category.id, 'optimise', 'Optimise is the 3rd grid');
  assert.equal(groups[2].tools[4].id, 'image-to-vector', 'VectorForge sits in the 3rd grid, shifted down 2 slots');

  const buildBento = getBentoTools('build').filter((t) => !t.hideFromToolsPage);
  assert.equal(buildBento[0].id, 'retarget-baker', 'Retarget Baker leads /tools Build & Convert');
  assert.equal(buildBento[1].id, 'glb-builder', 'GLB Builder & Merger is 2nd in /tools Build & Convert');

  const tr = TOOLS.find((t) => t.id === 'texture-rewrapper');
  assert.ok(tr && tr.status === 'available', 'texture-rewrapper stays available');
  const ls = TOOLS.find((t) => t.id === 'line-studio');
  assert.ok(ls && ls.status === 'available' && getOrderedTools().some((t) => t.id === 'line-studio'), 'line-studio stays listed');
});

test('computeMediaFit keeps mismatched creatives inside boundaries via contain', () => {
  // 16:9 image in 16:9 box -> edge-to-edge cover
  assert.deepEqual(
    computeMediaFit({ natW: 1280, natH: 720, boxW: 391, boxH: 220, style: 'jumbo-left' }),
    { fit: 'cover', orientation: 'landscape', align: '' },
  );

  // 4:5 portrait creative (Showrunner Instagram export) in 16:9 box -> contain (zero cropping)
  assert.deepEqual(
    computeMediaFit({ natW: 1024, natH: 1280, boxW: 391, boxH: 220, style: 'jumbo-left' }),
    { fit: 'contain', orientation: 'portrait', align: '' },
  );

  // 1:1 square creative in 16:9 box -> contain (zero cropping)
  assert.deepEqual(
    computeMediaFit({ natW: 720, natH: 720, boxW: 355, boxH: 200, style: 'classic' }),
    { fit: 'contain', orientation: 'square', align: '' },
  );

  // 16:9 creative in 9:1 full-card-plus tool banner -> contain aligned left of copy card
  assert.deepEqual(
    computeMediaFit({ natW: 1920, natH: 1080, boxW: 1248, boxH: 139, style: 'full-card-plus' }),
    { fit: 'contain', orientation: 'landscape', align: 'left' },
  );

  // True 5.9:1 panoramic banner in 5.9:1 full-card slot -> edge-to-edge cover
  assert.deepEqual(
    computeMediaFit({ natW: 2360, natH: 400, boxW: 1180, boxH: 200, style: 'full-card' }),
    { fit: 'cover', orientation: 'landscape', align: '' },
  );
});

test('GET /api/banner/slots exposes boundary specs and POST /api/banner guards non-panoramic full-card', async () => {
  const env = { TRIALS: memoryKv() };

  const slotsRes = await worker.fetch(new Request('https://x.test/api/banner/slots'), env);
  assert.equal(slotsRes.status, 200);
  const slots = await slotsRes.json();
  assert.equal(slots.home[0].spec.card.width, 1180);
  assert.equal(slots.home[0].spec.card.height, 200);
  assert.equal(slots.home[0].spec.media.aspect, '16:9');
  const toolSlot = slots.tools.find((s) => s.name === 'ad-line-studio');
  assert.ok(toolSlot, 'ad-line-studio slot exists');
  assert.equal(toolSlot.spec.card.height, 126);

  // Posting a 16:9 creative as full-card auto-upgrades to full-card-fit
  const postRes = await worker.fetch(
    new Request('https://x.test/api/banner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'ad-line-studio',
        active: false,
        style: 'full-card',
        title: 'Test Banner',
        text: 'Checking boundary guard.',
        mediaUrl: '/api/banner/media?name=ad-line-studio&v=1',
        mediaWidth: 1920,
        mediaHeight: 1080,
      }),
    }),
    env,
  );
  assert.equal(postRes.status, 200);
  const saved = await postRes.json();
  assert.equal(saved.banner.style, 'full-card-fit');
});
