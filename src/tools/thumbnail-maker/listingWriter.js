import { askAi, smallJpeg } from '../../shared/utils/askAi.js';
import { downloadBlob } from '../../shared/utils/download.js';

/**
 * Shop listing writer (23 Dec 2026): the AI looks at one picture (the preview as framed, or one the visitor picks) and
 * drafts the words; the facts (triangles, clips, textures, file type) are counted from the loaded model here, so they
 * are never guessed. Every field can be edited before copying. Server: worker/api/assetWriter.js.
 */
const FIELDS = [
  ['title', 'Title', 1], ['summary', 'One-line summary', 2], ['description', 'Description', 8],
  ['features', 'Features (one per line)', 5], ['details', 'Details, from your file', 5], ['tags', 'Tags', 3],
];
const PICTURES = ['image/png', 'image/jpeg', 'image/webp'];
const num = (n) => n.toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** What can be counted in a loaded three.js model, one fact per line. */
export function modelFacts(model, extension = '') {
  let triangles = 0, bones = 0, texture = 0;
  const materials = new Set(), textures = new Set();
  model.traverse((o) => {
    if (o.isBone) bones++;
    if (!o.isMesh || !o.geometry) return;
    triangles += Math.floor((o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3);
    for (const m of [o.material].flat().filter(Boolean)) {
      materials.add(m);
      for (const v of Object.values(m)) if (v?.isTexture && v.image?.width) { textures.add(v.source ?? v); texture = Math.max(texture, v.image.width, v.image.height); }
    }
  });
  const clips = (model.animations ?? []).map((c) => c.name).filter(Boolean);
  return [
    extension && `File: ${extension.toUpperCase()}`,
    triangles && plural(triangles, 'triangle'),
    materials.size && plural(materials.size, 'material'),
    textures.size && `${plural(textures.size, 'texture')}, up to ${num(texture)} px`,
    bones && `Skeleton with ${plural(bones, 'bone')}`,
    model.animations?.length && `${plural(model.animations.length, 'animation')}${clips.length ? `: ${clips.slice(0, 12).join(', ')}${clips.length > 12 ? ' and more' : ''}` : ''}`,
  ].filter(Boolean).join('\n');
}

export function mountListingWriter(page, { capture, facts, baseName }) {
  const $ = (id) => page.querySelector(`#tm-listing-${id}`);
  const box = { write: $('write'), pick: $('pick'), file: $('file'), hint: $('hint'), msg: $('msg'), out: $('out'), copy: $('copy'), save: $('save') };
  let busy = false, dead = false, hasModel = false;
  const say = (text, error = false) => { box.msg.textContent = text; box.msg.classList.toggle('is-error', error); };

  box.out.innerHTML = FIELDS.map(([id, label, rows]) => `<label class="tm-field tm-listing__field"><span>${label}</span><textarea id="tm-listing-${id}" rows="${rows}"></textarea></label>`).join('');
  const field = (id) => box.out.querySelector(`#tm-listing-${id}`);

  function sync() {
    box.write.disabled = busy || !hasModel;
    box.pick.disabled = busy;
    box.write.textContent = busy ? 'Writing…' : 'Write from this view';
  }

  async function write(getPicture, details) {
    if (busy) return;
    busy = true;
    sync();
    say('Looking at the picture. This takes about 5 seconds.');
    try {
      const image = await smallJpeg(await getPicture());
      const { listing } = await askAi('/api/ai/listing', { image, hint: box.hint.value.trim() });
      if (dead) return;
      field('title').value = listing.title;
      field('summary').value = listing.summary;
      field('description').value = listing.description;
      field('features').value = listing.features.join('\n');
      field('details').value = details;
      field('tags').value = listing.tags.join(', ');
      field('details').closest('label').hidden = !details;
      $('result').hidden = false;
      say('Draft ready. Check it matches your asset before you publish it.');
    } catch (e) {
      if (!dead) say(e.message, true);
    } finally {
      busy = false;
      if (!dead) sync();
    }
  }

  const text = () => {
    const v = (id) => field(id).value.trim();
    const bullets = (id) => v(id).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => `- ${l}`).join('\n');
    return [v('title'), v('summary'), v('description'), v('features') && `Features\n${bullets('features')}`, v('details') && `Details\n${bullets('details')}`, v('tags') && `Tags: ${v('tags')}`].filter(Boolean).join('\n\n');
  };

  box.write.addEventListener('click', () => write(capture, facts()));
  box.pick.addEventListener('click', () => box.file.click());
  box.file.addEventListener('change', () => {
    const file = box.file.files[0];
    box.file.value = '';
    if (!file) return;
    if (!PICTURES.includes(file.type) || file.size > 20 * 1024 * 1024) return say('Choose a PNG, JPG or WebP picture under 20 MB.', true);
    write(async () => file, '');
  });
  box.copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text()); say('Copied.'); } catch { say('Your browser blocked copying. Use Save as text instead.', true); }
  });
  box.save.addEventListener('click', () => downloadBlob(new Blob([text()], { type: 'text/plain' }), `${field('title').value.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || baseName()}-listing.txt`));
  sync();
  return {
    setModel(ready) { hasModel = ready; if (!busy) sync(); },
    dispose() { dead = true; },
  };
}
