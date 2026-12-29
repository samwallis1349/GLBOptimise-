/**
 * Secondary Motion: straps, belts and harnesses that hang and swing off a moving character.
 *
 * Shared by the Character Equipment Animator and Simple Physics. An "owner" is one loaded model the straps belong to:
 * { id, container, carrier, prefix, equipment }. The model's file, its skeleton and its clips are never changed; a strap
 * swaps the mesh it is on for a copy with extra bones, and removing the strap puts the original back.
 */
import * as THREE from 'three';
import { StrapSolver } from './solver.js';
import { BagHang, HANG_DEFAULTS, HANG_FROM } from './hang.js';
import { STRAP_NAMES, bindSpace, blendAt, carrierBone, findStrap, islands, listChains, makeBones, resample, skinToStrap } from './rig.js';
import { QUALITY, STRAP_TYPES, defaultsFor, presetParams } from './presets.js';
import { getCapsuleWorldEndpoints } from '../../../tools/character-equipment-animator/collisions.js';

const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _back = new THREE.Matrix4();
const _there = new THREE.Matrix4();
const helper = (o) => o.userData?.isViewportHelper || o.userData?.isHelper;

/** Body or pack capsules in the form the solver reads: two world points and a radius. */
export function capsuleReader(cap) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  return {
    label: cap.label,
    cap,
    read() {
      getCapsuleWorldEndpoints(cap, a, b);
      let { radius } = cap;
      if (cap.localRadius) radius = cap.localRadius * cap.boneA.getWorldScale(_s).x;
      return { a, b, radius };
    },
  };
}

function meshesOf(container) {
  const list = [];
  const walk = (o) => {
    // A host's own helpers and stage props aren't part of the model, nor is anything on them
    if (helper(o) || o.userData?.isEquipment) return;
    if (o.isMesh && o.geometry?.attributes?.position) list.push(o);
    o.children.forEach(walk);
  };
  if (container) walk(container);
  return list;
}

export class StrapSystem {
  constructor({ onChange = () => {} } = {}) {
    this.straps = [];
    this.owners = new Map();
    this.onChange = onChange;
    this.quality = 'standard';
    this.enabled = true;
    this.paused = false;
    this.body = [];
    this.floor = 0;
    this.unit = 1;
    this.selectedId = null;
    this.seq = 0;
    /** Runs a function with the models in the pose they were made in; the host fills this in. */
    this.atRest = (fn) => fn();
    this.swaps = new Map(); // owner id -> [{ original, copy }]
  }

  get selected() {
    return this.straps.find((s) => s.id === this.selectedId) ?? null;
  }

  get active() {
    return this.enabled ? this.straps.filter((s) => s.solver && s.enabled && !s.rigid) : [];
  }

  /** Bags swinging from the body. */
  get hangers() {
    return this.enabled ? [...this.owners.values()].map((o) => o.hanger).filter(Boolean) : [];
  }

  /** True when there is anything to simulate or bake. */
  get moving() {
    return this.active.length + this.hangers.length > 0;
  }

  /** Body capsules, floor and scale; call whenever the character changes. */
  setBody({ capsules = [], floorY = 0, characterHeight = 1.8 } = {}, root = null, parts = {}) {
    this.root = root; // bones an end can be tied to
    this.parts = parts; // body part -> bone, for bags to hang from
    this.body = capsules.map(capsuleReader);
    this.floor = floorY;
    this.unit = characterHeight / 1.8;
    for (const s of this.straps) if (s.solver) s.solver.unit = this.unit;
    for (const owner of this.owners.values()) if (owner.equipment) this.atRest(() => this._makeHang(owner));
    this.reset();
  }

  /** A model was loaded, or its rig rebuilt. Straps already set up for it are put back on. */
  setOwner(owner) {
    const old = this.owners.get(owner.id);
    if (old && old.container !== owner.container) this.swaps.delete(owner.id); // the old meshes went with the old rig
    owner.hang ??= old?.hang ?? null;
    this.owners.set(owner.id, owner);
    this.rebuild(owner.id);
  }

  /** Puts a model's own meshes back, ready for it to be disposed of. Its straps are remembered. */
  detach(id) {
    const owner = this.owners.get(id);
    owner?.hanger?.relax();
    if (owner) {
      owner.hanger = null;
      this._restore(id);
    }
  }

  removeOwner(id) {
    this.detach(id);
    this.owners.delete(id);
    this.swaps.delete(id);
    const gone = this.straps.filter((s) => s.ownerId === id);
    this.straps = this.straps.filter((s) => s.ownerId !== id);
    this._pickSelection();
    if (gone.length) this.onChange('straps');
  }

  ownerOf(object) {
    // The innermost one: equipment sits inside the character it is worn by
    for (let o = object; o; o = o.parent) for (const owner of this.owners.values()) if (owner.container === o) return owner;
    return null;
  }

  _original(mesh, ownerId) {
    return this.swaps.get(ownerId)?.find((s) => s.copy === mesh)?.original ?? mesh;
  }

  _meshes(owner) {
    return meshesOf(owner.container).filter((m) => this.ownerOf(m) === owner);
  }

  // ---------------------------------------------------------------- adding and removing

  /** A click on a model. `face` is the raycast's face; a second click gives the other end. */
  addFromPick(picks, { skipTrim = false } = {}) {
    const { object, face } = picks[0];
    const owner = this.ownerOf(object);
    if (!owner) return { reason: 'Click a strap on the loaded model.' };
    if (picks[1] && picks[1].object !== object) return { reason: 'Click both ends on the same part.' };
    const original = this._original(object, owner.id);
    const source = {
      kind: 'mesh',
      mesh: this._meshes(owner).map((m) => this._original(m, owner.id)).indexOf(original),
      seeds: picks.map((p) => p.face.a),
      reach: 0.18,
      flip: false,
    };
    return this.atRest(() => this._addMesh(owner, source, original, picks, skipTrim));
  }

  _addMesh(owner, source, original, picks, skipTrim) {
    const found = this._find(owner, source);
    if (found.reason) return found;
    if (this.straps.some((s) => s.ownerId === owner.id && s.source.kind === 'mesh' && s.source.mesh === source.mesh && picks.length === 1 && s.source.seeds.length === 1 && found.along[s.source.seeds[0]] >= 0)) {
      return { reason: 'That strap is already set up.' };
    }
    const ends = this._touching(owner, source, found);
    if (skipTrim && ends.flush > 0.8) return { reason: 'That piece lies flat on the equipment.' };
    source.flip = ends.flip;
    const name = (original.name && !/^AB_Equip/i.test(original.name) ? original.name : 'Strap').replace(/_/g, ' ');
    return this._add(owner, source, ends.type, name, Math.max(0.004, (found.thickness / 2 / this.unit) * this._scaleOf(owner, source)));
  }

  /** Loose pieces that look like straps, for picking by name and for auto-rigging: some can't be reached with a click. */
  suggestions() {
    const out = [];
    for (const owner of this.owners.values()) {
      const originals = this._meshes(owner).map((m) => this._original(m, owner.id));
      if (owner.seen?.join() !== originals.map((m) => m.uuid).join()) {
        owner.seen = originals.map((m) => m.uuid);
        const all = new THREE.Box3();
        owner.strapLike = this.atRest(() => originals.map((mesh) => {
          if (mesh.geometry.getAttribute('position').count > 60000) return [];
          const { matrix } = this._space(owner, mesh);
          const { list, ofVertex } = islands(mesh.geometry, matrix);
          mesh.geometry.computeBoundingBox();
          all.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
          // Hundreds of loose bits is a scan or a pile of rivets, not equipment made of parts
          if (list.length > 400) return [];
          return list.flatMap(({ seed }, id) => {
            const found = findStrap(mesh.geometry, matrix, [seed]);
            return found.reason ? [] : [{ seed, id, ofVertex, slender: found.length / found.width, length: found.length, alone: list.length === 1 }];
          });
        }));
        const size = all.getSize(new THREE.Vector3());
        owner.gearSize = Math.max(size.x, size.y, size.z);
      }
      originals.forEach((mesh, i) => {
        const taken = this.straps.filter((s) => s.ownerId === owner.id && s.source.kind === 'mesh' && s.source.mesh === i);
        const label = mesh.name.replace(/^AB_Equip_(Mesh_|Skinned_)?/i, '').replace(/_/g, ' ') || 'Strap';
        owner.strapLike[i].forEach((piece, n) => {
          if (taken.some((s) => s.source.seeds.some((v) => piece.ofVertex[v] === piece.id))) return;
          out.push({
            owner,
            object: this._current(owner, mesh),
            seed: piece.seed,
            slender: piece.slender,
            share: piece.length / owner.gearSize,
            name: piece.alone ? label : `${label} part ${n + 1}`,
          });
        });
      });
    }
    return out;
  }

  /**
   * Rigs every strap it can find on the equipment in one go. Anything on the character itself has to be named like a
   * strap, as an arm or a sword is long and thin too. Trim that lies flat on the equipment stays part of it.
   */
  autoRig() {
    const named = (n) => STRAP_NAMES.test(n.replace(/^AB_Equip_(G\d+_|P\d+_)?/i, ''));
    const before = this.straps.length;
    const LIMIT = 32;
    const chains = this.chains().filter((run) => named(run[0].name));
    const inUse = new Set();
    this._batch = true;
    try {
      for (const run of chains) {
        if (this.straps.length - before >= LIMIT) break;
        this.addFromBones(run);
        for (const b of run) inUse.add(b);
      }
      for (const s of this.suggestions()) {
        if (this.straps.length - before >= LIMIT) break;
        if (!named(s.name) && (!s.owner.equipment || s.slender < 4)) continue;
        // Buckle prongs and zip pulls
        if (s.owner.equipment && s.share < 0.2) continue;
        // Already moved by bones the file came with
        if (s.object.isSkinnedMesh && inUse.size && s.object.skeleton.bones.some((b) => inUse.has(b)) && named(s.object.name)) continue;
        this.addFromPick([{ object: s.object, face: { a: s.seed } }], { skipTrim: true });
      }
    } finally {
      this._batch = false;
    }
    const added = this.straps.slice(before);
    for (const id of new Set(added.map((s) => s.ownerId))) this.rebuild(id);
    const failed = added.filter((s) => !s.solver);
    if (failed.length) {
      for (const s of failed) this._strip(s);
      this.straps = this.straps.filter((s) => !failed.includes(s));
      for (const id of new Set(failed.map((s) => s.ownerId))) this.rebuild(id);
    }
    for (const owner of this.owners.values()) {
      if (!owner.equipment || owner.hang) continue;
      const from = this._wornOn(owner);
      if (from) this.setHang(owner.id, { from });
    }
    const made = added.filter((s) => s.solver);
    if (made.length) {
      this.selectedId = made[0].id;
      this.onChange('straps');
    }
    return made;
  }

  // ---------------------------------------------------------------- hanging a bag from the body

  /** Something carried on the back hangs from the shoulders; belts, hats and weapons stay where they were put. */
  _wornOn(owner) {
    const { spine, chest, leftShoulder, rightShoulder } = this.parts ?? {};
    let bone = owner.container.parent;
    while (bone && !bone.isBone) bone = bone.parent;
    return bone && leftShoulder && rightShoulder && (bone === spine || bone === chest) ? 'shoulders' : null;
  }

  /** The places this character has for a bag to hang from. */
  hangPlaces() {
    return Object.entries(HANG_FROM).filter(([, h]) => h.parts.every((p) => this.parts?.[p])).map(([id, h]) => [id, h.label]);
  }

  /** from: a key of HANG_FROM or null to stop; swing, bounce and damping: 0 to 100. */
  setHang(ownerId, patch) {
    const owner = this.owners.get(ownerId);
    if (!owner) return;
    const placed = 'from' in patch;
    owner.hang = { ...HANG_DEFAULTS, from: null, ...owner.hang, ...patch };
    if (placed) {
      this.atRest(() => this._makeHang(owner));
      this.reset();
    } else if (owner.hanger) owner.hanger.params = owner.hang;
    this.onChange(placed ? 'straps' : 'params');
  }

  _makeHang(owner) {
    owner.hanger?.relax();
    owner.hanger = null;
    const place = HANG_FROM[owner.hang?.from];
    const at = place?.parts.map((p) => this.parts?.[p]);
    if (place && at.every(Boolean) && owner.carrier.parent) {
      owner.hanger = new BagHang({
        target: owner.carrier, at, lean: Boolean(place.lean), centre: owner.centre ?? new THREE.Vector3(),
        turn: place.parts[0].endsWith('Shoulder') ? (this.parts.chest ?? at[0].parent ?? at[0]) : at[0],
        params: owner.hang, quality: this.quality, unit: this.unit,
      });
    }
    for (const s of this.straps) if (s.ownerId === owner.id && s.solver) s.solver.hang = this._liesOnBody(owner, s) ? owner.hanger : null;
  }

  /** Shoulder straps reach round the body; a loose end or a handle belongs to the bag alone. */
  _liesOnBody(owner, strap) {
    if (!owner.hanger?.lean || !strap.solver.end || strap.rootNode || strap.endNode !== 'carrier') return false;
    const world = strap.solver.shape.map((p) => p.clone().applyMatrix4(strap.carrier.matrixWorld).applyMatrix4(_back.copy(owner.hanger.offset).multiply(_there.copy(owner.carrier.matrixWorld).invert())));
    const along = world.map((p) => p.dot(owner.hanger.away));
    const front = Math.min(...along);
    return front < 0.02 * this.unit && Math.max(along[0], along[along.length - 1]) - front > 0.06 * this.unit;
  }

  removeAll() {
    for (const s of this.straps) this._strip(s);
    const ids = new Set(this.straps.map((s) => s.ownerId));
    this.straps = [];
    this.selectedId = null;
    for (const owner of this.owners.values()) {
      if (!owner.hang) continue;
      owner.hanger?.relax();
      owner.hanger = null;
      owner.hang = null;
    }
    for (const id of ids) this.rebuild(id);
    this.onChange('straps');
  }

  /** Bones that are already in the file. */
  addFromBones(bones) {
    const owner = this.ownerOf(bones[0]);
    if (!owner) return { reason: 'Those bones aren’t part of a loaded model.' };
    if (this.straps.some((s) => s.bones?.some((b) => bones.includes(b)))) return { reason: 'Those bones already belong to a strap.' };
    return this._add(owner, { kind: 'bones', names: bones.map((b) => b.name) }, bones.length > 7 ? 'flexible' : 'hanging', bones[0].name.replace(/[_.\-]?0*1?$/, '') || 'Strap', 0.012);
  }

  _add(owner, source, type, name, radius) {
    this.seq += 1;
    const taken = new Set(this.straps.map((s) => s.name));
    let label = name;
    for (let i = 2; taken.has(label); i++) label = `${name} ${i}`;
    const strap = {
      id: `strap${this.seq}`,
      seq: this.seq,
      ownerId: owner.id,
      name: label,
      source,
      type,
      preset: { fixed: 'harness', hanging: 'webbing', flexible: 'fabric' }[type],
      params: { ...defaultsFor(type), radius: Math.min(0.06, radius) },
      boneCount: STRAP_TYPES[type].bones,
      rigid: false,
      enabled: true,
      rootNode: null, // null = the part the strap is sewn to
      endNode: type === 'hanging' ? null : 'carrier',
      bones: null,
      solver: null,
    };
    this.straps.push(strap);
    if (this._batch) return { strap };
    this.rebuild(owner.id);
    if (!strap.solver) {
      this.straps.pop();
      this.rebuild(owner.id);
      return { reason: strap.problem ?? 'That strap could not be set up.' };
    }
    this.selectedId = strap.id;
    this.onChange('straps');
    return { strap };
  }

  remove(id) {
    const strap = this.straps.find((s) => s.id === id);
    if (!strap) return;
    this._strip(strap);
    this.straps = this.straps.filter((s) => s !== strap);
    // Anything tied to the strap that went falls back to where it was sewn
    for (const s of this.straps) {
      if (strap.bones?.some((b) => b.name === s.rootNode)) s.rootNode = null;
      if (strap.bones?.some((b) => b.name === s.endNode)) s.endNode = null;
    }
    this._pickSelection();
    this.rebuild(strap.ownerId);
    this.onChange('straps');
  }

  _pickSelection() {
    if (!this.straps.some((s) => s.id === this.selectedId)) this.selectedId = this.straps[this.straps.length - 1]?.id ?? null;
  }

  select(id) {
    this.selectedId = id;
    this.onChange('selection');
  }

  // ---------------------------------------------------------------- changing a strap

  setParams(id, patch) {
    const strap = this.straps.find((s) => s.id === id);
    Object.assign(strap.params, patch);
    this.onChange('params');
  }

  setPreset(id, preset) {
    const strap = this.straps.find((s) => s.id === id);
    strap.preset = preset;
    Object.assign(strap.params, presetParams(preset));
    this.onChange('params');
  }

  setType(id, type) {
    const strap = this.straps.find((s) => s.id === id);
    if (strap.type === type) return;
    strap.type = type;
    strap.endNode = type === 'hanging' ? null : (strap.endNode ?? 'carrier');
    strap.preset = { fixed: 'harness', hanging: 'webbing', flexible: 'fabric' }[type];
    Object.assign(strap.params, defaultsFor(type));
    strap.boneCount = STRAP_TYPES[type].bones;
    this.rebuild(strap.ownerId);
    this.onChange('straps');
  }

  /** Bone count, ends, reach, rigid: anything that needs the strap set up again. */
  update(id, patch) {
    const strap = this.straps.find((s) => s.id === id);
    const { flip, reach, ...rest } = patch;
    const before = { ...strap, source: { ...strap.source } };
    if (flip) strap.source.flip = !strap.source.flip;
    if (reach !== undefined) strap.source.reach = reach;
    Object.assign(strap, rest);
    this.rebuild(strap.ownerId);
    let reason = null;
    if (!strap.solver) {
      reason = strap.problem;
      Object.assign(strap, before);
      this.rebuild(strap.ownerId);
    }
    this.onChange('straps');
    return { reason };
  }

  setQuality(quality) {
    this.quality = quality;
    for (const s of this.straps) if (s.solver) s.solver.quality = quality;
    this.reset();
    this.onChange('params');
  }

  // ---------------------------------------------------------------- rigging

  /** Bind space of an original, read off the copy standing in for it: the original itself is out of the scene by then. */
  _space(owner, original) {
    return bindSpace(this._current(owner, original), owner.carrier);
  }

  _find(owner, source) {
    const mesh = this._meshes(owner).map((m) => this._original(m, owner.id))[source.mesh];
    if (!mesh) return { reason: 'The part this strap was on is no longer there.' };
    return findStrap(mesh.geometry, this._space(owner, mesh).matrix, source.seeds, source.reach);
  }

  /** World units per bind-space unit, for turning measured widths into metres. */
  _scaleOf(owner, source) {
    const mesh = this._meshes(owner).map((m) => this._original(m, owner.id))[source.mesh];
    const space = this._space(owner, mesh);
    const world = space.bones[0].matrixWorld.clone().multiply(space.inverses[0]);
    return _s.setFromMatrixScale(world).x;
  }

  /** Which ends are sewn to something decides which way round the strap goes and how it behaves. */
  _touching(owner, source, found) {
    const originals = this._meshes(owner).map((m) => this._original(m, owner.id));
    const mesh = originals[source.mesh];
    const triangle = new THREE.Triangle();
    const near = new THREE.Vector3();
    const ends = [found.line[0], found.line[found.line.length - 1]];
    const SPOTS = 25;
    const spots = resample(found.line, SPOTS);
    const best = new Array(SPOTS).fill(Infinity);
    const around = new THREE.Box3().setFromPoints(spots).expandByScalar(found.width * 2.5);
    const box = new THREE.Box3();
    const here = this._space(owner, mesh);
    const toHere = here.bones[0].matrixWorld.clone().multiply(here.inverses[0]).invert();
    for (const m of originals) {
      const space = this._space(owner, m);
      const to = toHere.clone().multiply(space.bones[0].matrixWorld).multiply(space.inverses[0]).multiply(space.matrix);
      const pos = m.geometry.getAttribute('position');
      const index = m.geometry.index;
      const total = index ? index.count : pos.count;
      for (let t = 0; t + 2 < total; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
        if (m === mesh && (found.along[a] >= 0 || found.along[b] >= 0 || found.along[c] >= 0)) continue;
        triangle.a.fromBufferAttribute(pos, a).applyMatrix4(to);
        triangle.b.fromBufferAttribute(pos, b).applyMatrix4(to);
        triangle.c.fromBufferAttribute(pos, c).applyMatrix4(to);
        if (!box.setFromPoints([triangle.a, triangle.b, triangle.c]).intersectsBox(around)) continue;
        spots.forEach((p, i) => {
          triangle.closestPointToPoint(p, near);
          // Downloaded models often hold triangles of no size, which have no nearest point
          const d = near.distanceTo(p);
          if (d < best[i]) best[i] = d;
        });
      }
    }
    const close = best.map((d) => d < found.width * 0.6);
    // A sewn end often runs on inside the bag, so look along the last stretch rather than at the very tip
    const held = (reach) => [best.slice(0, 4), best.slice(-4)].map((part, i) => found.sewn[i] || Math.min(...part) < found.width * reach);
    let [a, b] = held(0.6);
    // Modelled with a small gap at both ends: it still has to be worn by something
    if (!a && !b) [a, b] = held(2.5);
    const flush = close.filter(Boolean).length / SPOTS;
    const world = here.bones[0].matrixWorld.clone().multiply(here.inverses[0]);
    const lower = _v.copy(ends[0]).applyMatrix4(world).y < _s.copy(ends[1]).applyMatrix4(world).y;
    return { type: a && b ? 'fixed' : 'hanging', flip: a === b ? lower : b, flush };
  }

  /** Takes the strap's movement off, and with it any bones that were made for it. `strap.bones` stays for looking up ties. */
  _strip(strap) {
    strap.solver?.relax();
    if (strap.source.kind === 'mesh') strap.bones?.[0]?.removeFromParent();
  }

  _restore(ownerId) {
    for (const { original, copy } of [...(this.swaps.get(ownerId) ?? [])].reverse()) {
      if (!copy.parent) continue;
      copy.parent.children[copy.parent.children.indexOf(copy)] = original;
      original.parent = copy.parent;
      copy.parent = null;
      copy.geometry.dispose();
      copy.skeleton.dispose();
    }
    this.swaps.set(ownerId, []);
    for (const s of this.straps) {
      if (s.ownerId !== ownerId) continue;
      if (s.source.kind === 'mesh') s.bones?.[0]?.removeFromParent();
      else s.solver?.relax();
      s.bones = null;
      s.solver = null;
    }
  }

  rebuild(ownerId) {
    const owner = this.owners.get(ownerId);
    if (!owner) return;
    this.atRest(() => this._rebuild(owner));
    this.reset();
  }

  _rebuild(owner) {
    const ownerId = owner.id;
    owner.hanger?.relax();
    this._restore(ownerId);
    const mine = this.straps.filter((s) => s.ownerId === ownerId);
    const originals = this._meshes(owner);
    const spare = [];
    for (const strap of mine) {
      strap.problem = null;
      try {
        if (strap.source.kind === 'mesh') this._rigMesh(owner, strap, originals, spare);
        else this._rigBones(owner, strap);
      } catch (err) {
        console.warn('[secondary-motion]', err);
        strap.problem = 'That strap could not be set up.';
      }
    }
    owner.colliders = owner.equipment ? this._packCapsules(owner, originals, spare).map(capsuleReader) : [];
    for (const s of mine) if (s.bones) this._makeSolver(owner, s);
    if (owner.equipment) this._makeHang(owner);
    // Straps on other models may be tied to bones that were just replaced
    for (const s of this.straps) {
      if (s.ownerId !== ownerId && s.bones && (s.rootNode || (s.endNode && s.endNode !== 'carrier'))) this._makeSolver(this.owners.get(s.ownerId), s);
    }
  }

  /** The model was moved or scaled where it is worn. */
  moved(ownerId) {
    const tied = this.straps.some((s) => s.ownerId === ownerId && (s.rootNode || (s.endNode && s.endNode !== 'carrier')));
    const owner = this.owners.get(ownerId);
    if (tied) this.rebuild(ownerId);
    else {
      if (owner?.hang?.from) this.atRest(() => this._makeHang(owner));
      this.reset();
    }
  }

  _current(owner, original) {
    return this.swaps.get(owner.id)?.find((s) => s.original === original)?.copy ?? original;
  }

  _swap(owner, original, copy) {
    const list = this.swaps.get(owner.id);
    const now = this._current(owner, original);
    const kids = now.parent.children;
    kids[kids.indexOf(now)] = copy;
    copy.parent = now.parent;
    now.parent = null;
    const entry = list.find((s) => s.original === original);
    if (entry) {
      entry.copy.geometry.dispose();
      entry.copy = copy;
    } else list.push({ original, copy });
    copy.updateMatrixWorld(true);
  }

  _rigMesh(owner, strap, originals, spare) {
    const { source } = strap;
    const original = originals[source.mesh];
    const found = this._find(owner, source);
    if (found.reason) {
      strap.problem = found.reason;
      return;
    }
    const now = this._current(owner, original);
    const space = bindSpace(now, owner.carrier);
    const line = source.flip ? [...found.line].reverse() : found.line;
    // Which bone it hangs from is read off the original weights near the sewn end
    const along = source.flip ? found.along.map((t) => (t < 0 ? -1 : 1 - t)) : found.along;
    const carrier = carrierBone(original, { along }, space.bones[0]);
    const carrierBind = space.inverses[space.bones.indexOf(carrier)].clone().invert();
    const n = strap.boneCount;
    const made = makeBones({
      joints: resample(line, n + 1),
      carrierBind,
      names: Array.from({ length: n }, (_, i) => `AB_Equip_${owner.prefix ?? ''}Strap${strap.seq}_${String(i + 1).padStart(2, '0')}`),
    });
    carrier.add(made.bones[0]);
    carrier.updateMatrixWorld(true);
    const samples = resample(line, 41);
    const nearest = (centre) => {
      let at = 0;
      samples.forEach((p, i) => { if (p.distanceTo(centre) < samples[at].distanceTo(centre)) at = i; });
      return samples[at].distanceTo(centre) > found.width * 0.75 ? -1 : Math.min(n - 1, Math.floor((at / 40) * n));
    };
    // Buckles modelled into the same mesh as the strap ride along with it
    let riders = null;
    if (source.seeds.length === 1) {
      const { list, ofVertex } = islands(original.geometry, space.matrix);
      if (list.length > 1) {
        const straps = new Set(this.straps.filter((s) => s.ownerId === owner.id && s.source.kind === 'mesh' && s.source.mesh === source.mesh).flatMap((s) => s.source.seeds.map((v) => ofVertex[v])));
        const bones = list.map((piece, id) => (straps.has(id) || piece.size > found.length * 0.4 ? -1 : nearest(piece.centre)));
        riders = (i) => bones[ofVertex[i]];
      }
    }
    this._swap(owner, original, skinToStrap(now, space, made.bones, made.inverses, (i) => {
      if (along[i] >= 0) return blendAt(along[i], n);
      const bone = riders ? riders(i) : -1;
      return bone < 0 ? null : [[bone, 1]];
    }));
    spare.push({ mesh: original, along });

    // So do buckles and clips that are parts of their own
    for (const other of originals) {
      if (other === original || spare.some((s) => s.mesh === other)) continue;
      const cur = this._current(owner, other);
      const os = bindSpace(cur, owner.carrier);
      const k = os.bones.indexOf(carrier);
      if (k < 0) continue;
      other.geometry.boundingBox ?? other.geometry.computeBoundingBox();
      const box = other.geometry.boundingBox.clone().applyMatrix4(carrierBind.clone().multiply(os.inverses[k]).multiply(os.matrix));
      if (box.getSize(_v).length() > found.length * 0.4) continue;
      const bone = nearest(box.getCenter(new THREE.Vector3()));
      if (bone < 0) continue;
      const inverses = made.inverses.map((m) => m.clone().multiply(carrierBind).multiply(os.inverses[k]));
      this._swap(owner, other, skinToStrap(cur, os, made.bones, inverses, () => [[bone, 1]]));
      spare.push({ mesh: other, along: null });
    }
    // The far end may be sewn to a part that moves with another bone
    const endCarrier = carrierBone(original, { along: along.map((t) => (t < 0 ? -1 : 1 - t)) }, space.bones[0]);
    Object.assign(strap, { carrier, endCarrier, bones: made.bones, rest: made.rest, tip: made.tip, length: found.length, width: found.width });
  }

  _rigBones(owner, strap) {
    const { names } = strap.source;
    const all = [];
    owner.container.traverse((o) => { if (o.isBone && names.includes(o.name)) all.push(o); });
    const bones = names.map((n) => all.find((b) => b.name === n));
    if (bones.some((b) => !b)) {
      strap.problem = 'Some of its bones are no longer there.';
      return;
    }
    strap.rest ??= bones.map((b) => ({ position: b.position.clone(), quaternion: b.quaternion.clone(), scale: b.scale.clone() }));
    const last = strap.rest[strap.rest.length - 1].position;
    Object.assign(strap, {
      carrier: bones[0].parent,
      bones,
      // The file has no end point for the last bone: carry on the way it was going
      tip: last.clone().applyQuaternion(strap.rest[strap.rest.length - 1].quaternion.clone().invert()),
      boneCount: bones.length,
    });
  }

  /** Where a strap end can be tied: named bones of the character, the equipment and the other straps. */
  _node(owner, name) {
    for (const o of [owner.container, this.root, ...[...this.owners.values()].map((x) => x.container)]) {
      const hit = o?.getObjectByName(name);
      if (hit) return hit;
    }
    return null;
  }

  _makeSolver(owner, strap) {
    const solver = new StrapSolver({
      bones: strap.bones, carrier: strap.carrier, rest: strap.rest, tip: strap.tip,
      params: strap.params, quality: this.quality, unit: this.unit,
    });
    solver.relax();
    // An end is tied where it is in the modelled pose, so nothing jumps when it is attached
    const tie = (name, at) => {
      if (!name) return null;
      const node = name === 'carrier' ? (strap.endCarrier ?? strap.carrier) : this._node(owner, name);
      if (!node) return null;
      strap.carrier.updateWorldMatrix(true, false);
      node.updateWorldMatrix(true, false);
      const world = solver.shape[at].clone().applyMatrix4(strap.carrier.matrixWorld);
      return { node, offset: node.worldToLocal(world) };
    };
    solver.root = tie(strap.rootNode, 0);
    solver.end = tie(strap.endNode, solver.count - 1);
    strap.solver = solver;
  }

  /** The pack or belt itself, as a few capsules along its longest side. */
  _packCapsules(owner, originals, spare) {
    const box = new THREE.Box3();
    owner.carrier.updateWorldMatrix(true, false);
    const inverse = owner.carrier.matrixWorld.clone().invert();
    for (const mesh of originals) {
      const skip = spare.filter((s) => s.mesh === mesh);
      if (skip.some((s) => !s.along)) continue;
      const cur = this._current(owner, mesh);
      cur.updateWorldMatrix(true, false);
      const pos = mesh.geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += step) {
        if (skip.some((s) => s.along[i] >= 0)) continue;
        if (cur.isSkinnedMesh) cur.getVertexPosition(i, _v);
        else _v.fromBufferAttribute(pos, i);
        box.expandByPoint(_v.applyMatrix4(cur.matrixWorld).applyMatrix4(inverse));
      }
    }
    if (box.isEmpty()) return [];
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    owner.centre = mid.clone();
    const [thin, wide, long] = ['x', 'y', 'z'].sort((a, b) => size[a] - size[b]);
    const r = (size[thin] / 2) * 0.95;
    if (r < 1e-5) return [];
    const across = Math.max(0, size[wide] / 2 - r);
    const n = Math.min(4, Math.ceil((across * 2) / (r * 1.3)) + 1);
    return Array.from({ length: n }, (_, i) => {
      const at = mid.clone();
      at[wide] += n === 1 ? 0 : THREE.MathUtils.lerp(-across, across, i / (n - 1));
      const half = Math.max(0, size[long] / 2 - r);
      const a = at.clone();
      const b = at.clone();
      a[long] -= half;
      b[long] += half;
      return { id: `pack${i}`, label: 'Equipment', boneA: owner.carrier, boneB: null, offsetA: a, offsetB: b, localRadius: r, radius: r };
    });
  }

  /** Bones in the file that could be used as they are. `limb` filters out the character's own body. */
  chains(limb = () => false) {
    const out = [];
    const used = new Set(this.straps.flatMap((s) => s.bones ?? []));
    for (const owner of this.owners.values()) {
      for (const run of listChains(owner.container, (b) => this.ownerOf(b) === owner && !used.has(b) && !limb(b))) out.push(run);
    }
    return out;
  }

  // ---------------------------------------------------------------- running

  collidersFor(strap) {
    return [...this.body, ...(this.owners.get(strap.ownerId)?.colliders ?? [])];
  }

  reset() {
    for (const { hanger } of this.owners.values()) {
      if (!hanger) continue;
      hanger.relax();
      hanger.quality = this.quality;
      hanger.reset();
    }
    for (const s of this.straps) {
      if (!s.solver) continue;
      s.solver.relax();
      s.solver.quality = this.quality;
      s.solver.reset(this.collidersFor(s));
    }
  }

  step(dt) {
    if (this.paused) return;
    if (!this.enabled) {
      for (const { hanger } of this.owners.values()) hanger?.relax();
      for (const s of this.straps) s.solver?.relax();
      return;
    }
    for (const hanger of this.hangers) {
      hanger.step(dt);
      hanger.write();
    }
    for (const s of this.straps) {
      if (!s.solver) continue;
      if (s.rigid || !s.enabled) {
        s.solver.relax();
        continue;
      }
      s.solver.step(dt, this.collidersFor(s), this.floor);
      s.solver.write();
    }
  }

  get contacts() {
    return this.active.reduce((n, s) => n + s.solver.contacts, 0);
  }

  /** The same straps on a copy of the scene, for baking without touching what is on screen. `map` is original node -> copy. */
  fork(map) {
    const at = (node) => map.get(node) ?? node;
    const tie = (t) => (t ? { node: at(t.node), offset: t.offset.clone() } : null);
    const cap = (c) => capsuleReader({ ...c.cap, boneA: at(c.cap.boneA), boneB: c.cap.boneB ? at(c.cap.boneB) : null });
    const bags = new Map(this.hangers.map((h) => [h, h.fork(at, this.quality)]));
    const hung = [...bags.values()];
    const items = this.active.map((s) => ({
      colliders: this.collidersFor(s).map(cap),
      solver: new StrapSolver({
        bones: s.bones.map(at), carrier: at(s.carrier), rest: s.rest, tip: s.tip, root: tie(s.solver.root), end: tie(s.solver.end), hang: bags.get(s.solver.hang) ?? null,
        params: { ...s.params }, quality: this.quality, unit: this.unit,
      }),
    }));
    const { floor } = this;
    return {
      solvers: [...hung, ...items.map((i) => i.solver)],
      reset() {
        for (const h of hung) {
          h.relax();
          h.reset();
        }
        for (const i of items) {
          i.solver.relax();
          i.solver.reset(i.colliders);
        }
      },
      sync() {
        for (const h of hung) h.sync();
        for (const i of items) i.solver.sync();
      },
      step(dt) {
        for (const h of hung) {
          h.step(dt);
          h.write();
        }
        for (const i of items) {
          i.solver.step(dt, i.colliders, floor);
          i.solver.write();
        }
      },
    };
  }

  /** Everything an engine needs to run the same straps live. GLB has no standard place for this, so it is its own file. */
  describe() {
    const vec = (v) => v.toArray().map((n) => +n.toFixed(5));
    const { hz, iterations } = QUALITY[this.quality];
    return {
      format: 'assetbench-secondary-motion',
      version: 1,
      about: 'Settings for running these straps live in an engine. The GLB holds the baked motion only: glTF has no portable format for this kind of physics.',
      units: { length: 'metres at 1.8 m character height', worldUnitsPerMetre: +this.unit.toFixed(5), angle: 'degrees', mass: 'kilograms' },
      solver: { method: 'position-based dynamics', timestep: 1 / hz, iterations },
      gravity: [0, -9.81, 0],
      floor: this.floor,
      hanging: [...this.owners.values()].filter((o) => o.hanger).map((o) => ({
        bone: o.carrier.name,
        from: o.hanger.at.map((n) => n.name),
        swing: o.hang.swing / 100,
        bounce: o.hang.bounce / 100,
        damping: o.hang.damping / 100,
      })),
      straps: this.straps.filter((s) => s.solver).map((s) => ({
        name: s.name,
        type: s.type,
        deform: s.rigid ? 'rigid' : 'flexible',
        bones: s.bones.map((b) => b.name),
        restLengths: s.solver.lengths.map((l) => +(l / this.unit).toFixed(5)),
        root: { node: s.solver.root?.node.name ?? s.carrier.name, offset: vec(s.solver.root?.offset ?? s.rest[0].position) },
        end: s.solver.end ? { node: s.solver.end.node.name, offset: vec(s.solver.end.offset) } : null,
        gravityScale: s.params.gravity,
        mass: s.params.mass,
        stiffness: s.params.stiffness / 100,
        spring: s.params.spring / 100,
        damping: s.params.damping / 100,
        drag: s.params.drag / 100,
        maxBend: s.params.bend,
        collisionRadius: +s.params.radius.toFixed(4),
      })),
      colliders: [...this.body, ...[...this.owners.values()].flatMap((o) => o.colliders ?? [])].map(({ cap }) => ({
        shape: 'capsule',
        name: cap.label,
        a: { node: cap.boneA.name, offset: vec(cap.offsetA) },
        b: { node: (cap.boneB ?? cap.boneA).name, offset: vec(cap.offsetB) },
        radius: +((cap.localRadius ? cap.localRadius * cap.boneA.getWorldScale(_s).x : cap.radius) / this.unit).toFixed(4),
      })),
    };
  }
}
