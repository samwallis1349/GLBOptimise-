/**
 * Naming the things inside a GLB / glTF (used by GLB Inspector's Names tab).
 *
 * Only the file's JSON is changed: geometry, textures and animation data are copied byte for byte. glTF animations,
 * skins and materials point at things by number, so renaming never breaks the file itself. What it can break is
 * something outside the file that looks a name up, which is why good names are left alone, bones are off by default,
 * and names an engine reads (UCX_ colliders, -col suffixes, _LOD0) are never offered.
 */

const GENERIC = 'object|obj|mesh|node|cube|sphere|icosphere|cylinder|cone|plane|torus|circle|box|curve|text|suzanne|group|empty|null|geometry|geo|geom|model|part|piece|element|shape|surface|poly|polysurface|psphere|pcube|pcylinder|pplane|root|scene|sketchfab_model|default|defaultmaterial|material|mat|texture|tex|image|img|untitled|unnamed|none|new|lambert|blinn|phong|standard|standardsurface|initialshadinggroup|principled|baked|output|result|tripo|meshy|char|bone|joint|jnt|animation|anim|action|take|clip|track|layer|mixamo\\.com|armature';
const JUNK = new RegExp(`^(?:(?:${GENERIC})(?=$|[\\s_.:|-]|\\d)[\\s_.:|-]*)+(?:\\d+[\\s_.-]*)*$`, 'i');
const RANDOM = /^(?:[0-9a-f]{8,}(?:-[0-9a-f]+)*|[\d\s_.-]+)$/i;
/** Names game engines act on. */
const ENGINE = /^(?:UCX|UBX|USP|UCP|MCDCX)_|[-_](?:col|convcol|colonly|convcolonly|noimp|navmesh|occ|occonly|rigid|vehicle|wheel)$|[_-]LOD\d+$|^LOD_?\d+$/i;

export const isEngineName = (name) => ENGINE.test(String(name ?? ''));
export function isJunkName(name) {
  const n = String(name ?? '').trim();
  return !n || (!isEngineName(n) && (JUNK.test(n) || RANDOM.test(n)));
}

export const pascal = (v) => {
  const words = String(v ?? '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 40);
};
/** What a visitor types, made safe: engines dislike slashes, dots, colons and stray spaces in names. */
export const tidy = (v) => String(v ?? '').replace(/[/\\.:|"'<>*?[\]]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 63);

/** "Armature|Walk|Layer0" -> "Walk"; '' when nothing in it says what the clip is. */
export function cleanClipName(name) {
  const bits = String(name ?? '').split('|').map((s) => s.trim()).filter((s) => s && !isJunkName(s));
  return bits.length ? tidy(bits.at(-1)) : '';
}

// ───────────────────────────── the GLB container ─────────────────────────────

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a;

export function readGlbJson(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || v.getUint32(0, true) !== MAGIC || v.getUint32(16, true) !== JSON_CHUNK) throw new Error('Not a GLB file.');
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + v.getUint32(12, true))));
}

/** The same GLB with new JSON: every byte after the JSON chunk is kept as it was. */
export function replaceGlbJson(bytes, gltf) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rest = bytes.subarray(20 + v.getUint32(12, true));
  const text = new TextEncoder().encode(JSON.stringify(gltf));
  const length = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(20 + length + rest.length);
  const w = new DataView(out.buffer);
  w.setUint32(0, MAGIC, true); w.setUint32(4, 2, true); w.setUint32(8, out.length, true);
  w.setUint32(12, length, true); w.setUint32(16, JSON_CHUNK, true);
  out.fill(0x20, 20, 20 + length); // glTF pads JSON with spaces
  out.set(text, 20);
  out.set(rest, 20 + length);
  return out;
}

// ───────────────────────────── what needs a name ─────────────────────────────

const SLOTS = [
  ['BaseColor', (m) => m.pbrMetallicRoughness?.baseColorTexture],
  ['MetallicRoughness', (m) => m.pbrMetallicRoughness?.metallicRoughnessTexture],
  ['Normal', (m) => m.normalTexture],
  ['Occlusion', (m) => m.occlusionTexture],
  ['Emissive', (m) => m.emissiveTexture],
];
const imageOf = (t) => t?.source ?? t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.KHR_texture_basisu?.source ?? t?.extensions?.EXT_texture_avif?.source;

/** Every thing in the file with its current name: { parts, materials, textures, clips, bones }. */
export function listNames(g) {
  const nodes = g.nodes ?? [];
  const joints = new Set((g.skins ?? []).flatMap((s) => s.joints ?? []));
  const colliders = new Set(nodes.flatMap((n) => { const m = /^(?:UCX|UBX|USP|UCP|MCDCX)_(.+?)(?:_\d+)?$/i.exec(n.name ?? ''); return m ? [m[1]] : []; }));
  const parts = (g.meshes ?? []).map((m, index) => {
    const users = nodes.flatMap((n, i) => (n.mesh === index ? [i] : []));
    const named = users.map((i) => nodes[i].name).find((n) => n && !isJunkName(n));
    const name = named ?? m.name ?? nodes[users[0]]?.name ?? '';
    const locked = users.some((i) => isEngineName(nodes[i].name) || colliders.has(nodes[i].name)) || isEngineName(m.name) || users.some((i) => joints.has(i));
    return { kind: 'part', index, name, users, junk: !locked && isJunkName(name), locked, materials: [...new Set(m.primitives.map((p) => p.material).filter((x) => x != null))] };
  }).filter((p) => p.users.length);
  const materials = (g.materials ?? []).map((m, index) => ({ kind: 'material', index, name: m.name ?? '', junk: isJunkName(m.name) }));
  const textures = (g.images ?? []).map((img, index) => {
    let slot = null, material = null;
    (g.materials ?? []).forEach((m, mi) => SLOTS.forEach(([label, get]) => {
      const t = get(m)?.index;
      if (material == null && t != null && imageOf(g.textures?.[t]) === index) { slot = label; material = mi; }
    }));
    const name = img.name ?? img.uri?.startsWith('data:') === false ? img.name ?? img.uri : g.textures?.find((t) => imageOf(t) === index)?.name ?? '';
    return { kind: 'texture', index, name: name ?? '', slot, material, junk: isJunkName(String(name ?? '').replace(/\.(png|jpe?g|webp|ktx2)$/i, '')) };
  });
  const clips = (g.animations ?? []).map((a, index) => {
    const clean = cleanClipName(a.name);
    return { kind: 'clip', index, name: a.name ?? '', clean, junk: clean !== (a.name ?? '') || !clean };
  });
  const bones = [...joints].map((index) => ({ kind: 'bone', index, name: nodes[index]?.name ?? '', junk: isJunkName(nodes[index]?.name) }));
  return { parts, materials, textures, clips, bones };
}

const HUES = [[15, 'Red'], [40, 'Orange'], [68, 'Yellow'], [165, 'Green'], [200, 'Cyan'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [361, 'Red']];
/** A material's look from its own numbers: "DarkGreyMetal". */
export function describeMaterial(m = {}) {
  const pbr = m.pbrMetallicRoughness ?? {};
  const metal = pbr.metallicRoughnessTexture ? false : (pbr.metallicFactor ?? 1) > 0.5;
  if ((m.alphaMode === 'BLEND' && (pbr.baseColorFactor?.[3] ?? 1) < 0.9) || m.extensions?.KHR_materials_transmission) return 'Glass';
  if (pbr.baseColorTexture) return metal ? 'TexturedMetal' : 'Textured';
  const [r, g, b] = (pbr.baseColorFactor ?? [1, 1, 1]).slice(0, 3).map((c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, light = (max + min) / 2;
  let colour;
  if (d < 0.08) colour = light > 0.85 ? 'White' : light > 0.55 ? 'LightGrey' : light > 0.25 ? 'Grey' : light > 0.1 ? 'DarkGrey' : 'Black';
  else {
    const h = ((max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360;
    colour = HUES.find(([to]) => h < to)[1];
    if (['Red', 'Orange', 'Yellow'].includes(colour) && light < 0.35) colour = 'Brown';
    else if (light < 0.25) colour = `Dark${colour}`;
  }
  return `${colour}${metal ? 'Metal' : ''}`;
}

/** Names worked out from the file alone, for when the AI is off: { 'part:0': 'Lantern_Part01', … } */
export function ruleNames(g, list, fileName = '') {
  const file = pascal(String(fileName).replace(/\.[^.]+$/, ''));
  const base = file && !isJunkName(file) ? file : 'Model';
  const out = {};
  const parts = list.parts.filter((p) => p.junk);
  parts.forEach((p, i) => { out[`part:${p.index}`] = list.parts.length === 1 ? base : `${base}_Part${String(i + 1).padStart(2, '0')}`; });
  list.materials.filter((m) => m.junk).forEach((m) => {
    const look = describeMaterial(g.materials[m.index]);
    out[`material:${m.index}`] = look.startsWith('Textured') ? `${base}_Material` : look;
  });
  list.clips.filter((c) => c.junk && c.clean).forEach((c) => { out[`clip:${c.index}`] = c.clean; });
  const bones = nameHumanoidBones(g);
  if (bones) for (const b of list.bones) if (b.junk && bones.get(b.index)) out[`bone:${b.index}`] = bones.get(b.index);
  return out;
}

/** Textures take their material's new name: "BrushedSteel_Normal". */
export function textureName(g, texture, names) {
  if (texture.material == null) return '';
  const own = g.materials[texture.material].name;
  const m = names[`material:${texture.material}`] || (isJunkName(own) ? '' : tidy(own));
  return m ? `${m}_${texture.slot}` : '';
}

/**
 * Applies { 'part:0': name, … } to a copy of the glTF JSON. Names are made unique within their kind (a second Wheel
 * becomes Wheel_02), and a part used in several places numbers each copy. `tags` go in asset.extras.
 */
export function applyNames(g, names, { tags = [], title = '' } = {}) {
  const out = structuredClone(g);
  const list = listNames(g);
  const chosen = Object.entries(names).map(([key, v]) => [key, tidy(v)]).filter(([, v]) => v);
  const set = new Map(chosen);
  const pool = (keep) => { const used = new Set(keep.filter(Boolean).map((n) => n.toLowerCase())); return (want) => {
    let name = want;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${want.replace(/_\d{2,}$/, '')}_${String(i).padStart(2, '0')}`;
    used.add(name.toLowerCase());
    return name;
  }; };
  const renamed = new Set();
  for (const p of list.parts) if (set.has(`part:${p.index}`)) p.users.forEach((i) => renamed.add(i));
  for (const b of list.bones) if (set.has(`bone:${b.index}`)) renamed.add(b.index);
  const node = pool((g.nodes ?? []).map((n, i) => (renamed.has(i) ? null : n.name)));
  const mesh = pool((g.meshes ?? []).map((m, i) => (set.has(`part:${i}`) ? null : m.name)));
  let count = 0;
  for (const p of list.parts) {
    const want = set.get(`part:${p.index}`);
    if (!want || p.locked) continue;
    p.users.forEach((i) => { out.nodes[i].name = node(want); });
    out.meshes[p.index].name = mesh(want);
    count++;
  }
  for (const b of list.bones) {
    const want = set.get(`bone:${b.index}`);
    if (want) { out.nodes[b.index].name = node(want); count++; }
  }
  for (const [kind, items, target] of [['material', list.materials, out.materials], ['clip', list.clips, out.animations], ['texture', list.textures, out.images]]) {
    const next = pool(items.map((x) => (set.has(`${kind}:${x.index}`) ? null : x.name)));
    for (const x of items) {
      const want = set.get(`${kind}:${x.index}`);
      if (!want) continue;
      target[x.index].name = next(want);
      if (kind === 'texture') (out.textures ?? []).forEach((t) => { if (imageOf(t) === x.index) t.name = target[x.index].name; });
      count++;
    }
  }
  if (tags.length || title) {
    const extras = out.asset?.extras && typeof out.asset.extras === 'object' ? out.asset.extras : {};
    out.asset = { ...out.asset, extras: { ...extras, ...(title && !extras.title ? { title } : {}), ...(tags.length ? { tags } : {}) } };
  }
  return { gltf: out, count };
}

// ───────────────────────────── bones, from the shape of the skeleton ─────────────────────────────

const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

/**
 * Names a standing two-legged skeleton's main bones from where they are (hips with two chains down and one up, arms
 * leaving the top of the spine), whatever they are called now. Fingers and extras are left out. Returns
 * Map(node index -> name), or null when the skeleton isn't clearly a person's.
 */
export function nameHumanoidBones(g) {
  const nodes = g.nodes ?? [];
  const joints = new Set((g.skins ?? []).flatMap((s) => s.joints ?? []));
  if (joints.size < 12) return null;
  const pos = new Map(), kids = new Map(), parent = new Map();
  const seen = new Set();
  const walk = (i, m) => {
    if (seen.has(i)) return;
    seen.add(i);
    const w = mul(m, local(nodes[i]));
    if (joints.has(i)) { pos.set(i, [w[12], w[13], w[14]]); kids.set(i, (nodes[i].children ?? []).filter((c) => joints.has(c))); kids.get(i).forEach((c) => parent.set(c, i)); }
    (nodes[i].children ?? []).forEach((c) => walk(c, w));
  };
  const children = new Set(nodes.flatMap((n) => n.children ?? []));
  nodes.forEach((_, i) => { if (!children.has(i)) walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
  const under = (i) => [i, ...kids.get(i).flatMap(under)];
  const ys = [...pos.values()].map((p) => p[1]), low = Math.min(...ys), H = Math.max(...ys) - low;
  if (!(H > 0)) return null;
  const Y = (i) => pos.get(i)[1];
  const minY = (i) => Math.min(...under(i).map(Y)), maxY = (i) => Math.max(...under(i).map(Y));
  const isLeg = (c, hip) => minY(c) < low + H * 0.15 && maxY(c) < Y(hip) + H * 0.12;
  const hips = [...pos.keys()].find((i) => kids.get(i).filter((c) => isLeg(c, i)).length === 2 && kids.get(i).some((c) => maxY(c) > Y(i) + H * 0.25));
  if (hips == null) return null;
  const legs = kids.get(hips).filter((c) => isLeg(c, hips));
  const up = kids.get(hips).filter((c) => maxY(c) > Y(hips) + H * 0.25);
  if (up.length !== 1) return null;
  const longest = (i) => { const k = kids.get(i); return k.length ? [i, ...k.map(longest).sort((a, b) => b.length - a.length)[0]] : [i]; };
  const legChains = legs.map(longest);
  if (legChains.some((c) => c.length < 3)) return null;
  // facing: toes point forward; left is +X when facing +Z
  let toes = 0;
  for (const c of legChains) if (c.length >= 4) toes += pos.get(c[3])[2] - pos.get(c[2])[2];
  const facing = toes < -H * 0.01 ? -1 : 1;
  const side = (i) => ((pos.get(i)[0] - pos.get(hips)[0]) * facing > 0 ? 'Left' : 'Right');
  if (side(legs[0]) === side(legs[1])) return null;
  const out = new Map([[hips, 'Hips']]);
  for (const c of legChains) ['UpLeg', 'Leg', 'Foot', 'ToeBase'].forEach((n, k) => { if (c[k] != null) out.set(c[k], side(c[0]) + n); });

  const reach = (i) => Math.max(...under(i).map((k) => Math.abs(pos.get(k)[0] - pos.get(hips)[0])));
  const isArm = (c) => under(c).length >= 3 && reach(c) > H * 0.14;
  const spine = [];
  let at = up[0];
  while (at != null && kids.get(at).filter(isArm).length !== 2) { spine.push(at); const k = kids.get(at); at = k.length ? k.sort((a, b) => maxY(b) - maxY(a))[0] : null; }
  if (at == null || spine.length > 6) return null;
  spine.push(at);
  spine.forEach((i, k) => out.set(i, k ? `Spine${k}` : 'Spine'));
  const arms = kids.get(at).filter(isArm);
  if (side(arms[0]) === side(arms[1])) return null;
  for (const a of arms) {
    const chain = [];
    let i = a;
    while (i != null) { chain.push(i); const k = kids.get(i); if (k.length >= 3) break; i = k.length ? longest(i)[1] : null; }
    const labels = chain.length >= 4 ? ['Shoulder', 'Arm', 'ForeArm', 'Hand'] : ['Arm', 'ForeArm', 'Hand'];
    labels.forEach((n, k) => { if (chain[k] != null) out.set(chain[k], side(a) + n); });
  }
  const neck = kids.get(at).filter((c) => !arms.includes(c)).sort((a, b) => maxY(b) - maxY(a))[0];
  if (neck != null) { const c = longest(neck); if (c.length > 1) { out.set(c[0], 'Neck'); out.set(c[1], 'Head'); } else out.set(neck, 'Head'); }
  return out;
}
