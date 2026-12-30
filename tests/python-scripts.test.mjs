import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const lib = JSON.parse(await readFile(new URL('../src/pages/assets/pythonScripts.json', import.meta.url), 'utf8'));
const files = new URL('../public/python-scripts/', import.meta.url);

test('every listed Python script has its file, topic, heading, description, source and licence', async () => {
  const topics = new Set(lib.topics.map(([id]) => id));
  const onDisk = new Set();
  for (const id of topics) for (const f of await readdir(new URL(`${id}/`, files))) onDisk.add(`${id}/${f}`);
  assert.equal(new Set(lib.scripts.map((s) => s.n)).size, lib.scripts.length, 'names are unique');
  for (const s of lib.scripts) {
    assert.ok(topics.has(s.g) && lib.uses[s.u] && s.t && s.d && s.o && lib.sources[s.s], s.n);
    assert.ok(onDisk.delete(`${s.g}/${s.n}.py`), `${s.n}.py is on disk`);
  }
  assert.deepEqual([...onDisk], [], 'no unlisted files');
  for (const [who, src] of Object.entries(lib.sources)) {
    const text = await readFile(new URL(`licences/${who}.txt`, files), 'utf8');
    assert.match(text, src.licence === 'MIT' ? /MIT License/ : /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  }
});

test('the weather script ships without the original author’s API key', async () => {
  const weather = await readFile(new URL('web_and_data/weather.py', files), 'utf8');
  assert.match(weather, /appid=YOUR_API_KEY/);
  assert.doesNotMatch(weather, /appid=[0-9a-f]{32}/);
});
