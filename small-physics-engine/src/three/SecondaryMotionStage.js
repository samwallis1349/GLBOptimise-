/**
 * Secondary Motion for step 6: straps on the loaded character, or on equipment added to it.
 * The strap engine and panel are the ones the Character Equipment Animator uses. Loaded only when the mode is opened,
 * and everything it adds to the model comes off again when the mode is left.
 */
import * as THREE from 'three';
import '../../../src/shared/physics/straps/straps.css';
import { StrapSystem } from '../../../src/shared/physics/straps/StrapSystem.js';
import { StrapOverlay } from '../../../src/shared/physics/straps/overlay.js';
import { StrapPicker } from '../../../src/shared/physics/straps/picker.js';
import { createStrapPanel } from '../../../src/shared/physics/straps/panel.js';
import { LOOSE_BONES } from '../../../src/shared/physics/straps/rig.js';
import { buildCharacterBodyColliders } from '../../../src/tools/character-equipment-animator/collisions.js';
import { buildEquipmentRig } from '../../../src/tools/character-equipment-animator/rigger.js';
import { bakeEquipmentClips } from '../../../src/tools/character-equipment-animator/exporter.js';
import {
  ATTACHMENT_SLOTS,
  defaultAttachmentTransform,
  getBoneWorldScale,
  inspectCharacter,
  bringStrayHome, inspectEquipment, samplePackFit,
  loadModelFromFile,
} from '../../../src/tools/character-equipment-animator/loaders.js';

const SAMPLE = '/tools/character-equipment-animator/sample-soviet-pack.glb';

const make = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  if (tag === 'button') node.type = 'button';
  node.append(...kids.filter(Boolean));
  return node;
};

export class SecondaryMotionStage {
  /** host: { scene, camera, playClip(index), onModelChanged(), onBake(stats) } */
  constructor(host) {
    this.host = host;
    this.character = null;
    this.pieces = [];
    this.active = false;
    this.baked = new Map();
    this.preview = false;
    this.fps = 30;
    this.stats = { bakedFrames: 0, prunedKeyframes: 0, compressionPct: 0 };

    this.system = new StrapSystem();
    this.system.atRest = (fn) => this._atRest(fn);
    this.overlay = new StrapOverlay(this.system);
    this.picker = new StrapPicker(this.system, this.overlay);
    this.overlay.group.visible = false;
    host.scene.add(this.overlay.group);

    this.panel = createStrapPanel({
      system: this.system,
      picker: this.picker,
      overlay: this.overlay,
      looksLoose: (b) => this.system.ownerOf(b)?.equipment || LOOSE_BONES.test(b.name),
      onEdit: () => this._dropBake(),
      onExportSettings: (settings) => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' }));
        make('a', { href: url, download: `${this.character?.name ?? 'straps'}-secondary-motion.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    });
    this.root = make('div', { className: 'sm-stack' }, this._equipmentBox(), this.panel.root, this._bakeBox());
    this.panel.root.addEventListener('pickmode', (e) => host.setCursor(e.detail ? 'crosshair' : ''));
  }

  // ---------------------------------------------------------------- the character

  /** model, rest (bone -> local pose), clips, name; null when it was removed */
  setCharacter(character) {
    this._forgetCharacter();
    this.character = character;
    if (character) {
      character.info = inspectCharacter(character.model, character.clips);
      character.colliders = this._atRest(() => buildCharacterBodyColliders(character.model));
    }
    if (this.active) this._mount();
    this._syncClips();
    this._syncEquipment();
    this.panel.refresh();
  }

  _forgetCharacter() {
    if (!this.character) return;
    this._clearBake();
    this._unmount();
    this.system.removeOwner('character');
    this.character = null;
  }

  _atRest(fn) {
    if (!this.character) return fn();
    const { model, rest } = this.character;
    const live = [...rest].map(([bone, r]) => {
      const was = [bone, bone.position.clone(), bone.quaternion.clone()];
      bone.position.copy(r.position);
      bone.quaternion.copy(r.quaternion);
      return was;
    });
    model.updateMatrixWorld(true);
    try {
      return fn();
    } finally {
      for (const [bone, p, q] of live) {
        bone.position.copy(p);
        bone.quaternion.copy(q);
      }
      model.updateMatrixWorld(true);
    }
  }

  /** Entering or leaving the mode. */
  setActive(on) {
    if (on === this.active) return;
    this.active = on;
    this.picker.cancel();
    if (on) this._mount();
    else {
      this._setPreview(false);
      this._unmount();
    }
    this.panel.refresh();
  }

  _mount() {
    if (!this.character) return;
    const { model, info, colliders } = this.character;
    for (const piece of this.pieces) this._attach(piece);
    this.system.setBody(colliders, model, info.slotBones);
    this.system.setOwner({ id: 'character', container: model, carrier: info.bones?.[0] ?? model, prefix: 'Body_' });
    for (const piece of this.pieces) this._own(piece);
    this.host.onModelChanged();
  }

  _unmount() {
    this.overlay.group.visible = false;
    for (const id of [...this.system.owners.keys()]) this.system.detach(id);
    for (const piece of this.pieces) piece.socket.removeFromParent();
    this.host.onModelChanged();
  }

  // ---------------------------------------------------------------- equipment

  async addEquipment(file, { sample = false } = {}) {
    if (!this.character) {
      this.panel.say('Load a character first, then add equipment to it.', true);
      return;
    }
    let loaded;
    try {
      loaded = await loadModelFromFile(file);
    } catch (err) {
      this.panel.say(`Could not open ${file.name}: ${err.message}`, true);
      return;
    }
    const seq = (this.seq = (this.seq ?? 0) + 1);
    bringStrayHome(loaded.scene);
    const info = inspectEquipment(loaded.scene);
    const rig = buildEquipmentRig(loaded.scene, [], { hasExistingSkeleton: info.hasExistingSkeleton, rigMode: 'rigid' });
    rig.container.name = `AB_Equipment_Rig_${seq}`;
    for (const b of rig.bones) b.name = b.name.replace(/^(AB_Equip_)?/, `AB_Equip_G${seq}_`);
    const socket = new THREE.Group();
    socket.name = `AB_Equipment_Socket_${seq}`;
    socket.add(rig.container);
    const slot = /belt|holster|waist/i.test(file.name) ? 'hips' : /helmet|hat|hood/i.test(file.name) ? 'head' : 'spine';
    const piece = { id: `gear${seq}`, seq, name: file.name.replace(/\.[^.]+$/, ''), info, rig, socket, slot };
    this.pieces.push(piece);
    this.piece = piece;
    this._place(piece);
    if (sample && this.character.name === 'BenchBot') piece.at = samplePackFit(this.character.info.height);
    if (this.active) {
      this._attach(piece);
      this._own(piece);
      this.host.onModelChanged();
    }
    this._dropBake();
    this._syncEquipment();
    this.panel.refresh();
    if (sample) {
      this.system.autoRig();
      this.panel.say('Sample added with its straps rigged. The bag hangs from the shoulders: pick a walk or run to see it move.');
    } else this.panel.say(`${piece.name} added. Press Auto-rig equipment, or pick its straps yourself.`);
  }

  _bone(piece) {
    const { slotBones, bones } = this.character.info;
    return slotBones[piece.slot] ?? bones?.[0] ?? this.character.model;
  }

  _place(piece) {
    const { info } = this.character;
    piece.at = this._atRest(() => defaultAttachmentTransform(piece.slot, 1.82, piece.info, this._bone(piece), {
      z: info.size.z * (1.82 / Math.max(0.01, info.height)),
    }));
  }

  _attach(piece) {
    const bone = this._bone(piece);
    bone.add(piece.socket);
    this._pose(piece);
  }

  _pose(piece) {
    const { at, socket } = piece;
    const k = 1 / (getBoneWorldScale(this._bone(piece)) || 1);
    socket.position.set(at.posX * k, at.posY * k, at.posZ * k);
    socket.rotation.set(...[at.rotX, at.rotY, at.rotZ].map(THREE.MathUtils.degToRad));
    socket.scale.setScalar(at.scale * k);
    socket.updateMatrixWorld(true);
  }

  _own(piece) {
    this.system.setOwner({ id: piece.id, container: piece.rig.container, carrier: piece.rig.bones[0], prefix: `G${piece.seq}_`, equipment: true });
  }

  removeEquipment(piece) {
    this.system.removeOwner(piece.id);
    piece.socket.removeFromParent();
    piece.socket.traverse((o) => o.geometry?.dispose());
    this.pieces = this.pieces.filter((p) => p !== piece);
    this.piece = this.pieces[this.pieces.length - 1] ?? null;
    this._dropBake();
    this._syncEquipment();
    this.panel.refresh();
    this.host.onModelChanged();
  }

  _equipmentBox() {
    const input = make('input', { type: 'file', accept: '.glb,.gltf', hidden: true });
    input.addEventListener('change', () => {
      if (input.files[0]) this.addEquipment(input.files[0]);
      input.value = '';
    });
    const add = make('button', { className: 'sm-btn is-main', textContent: 'Add equipment' });
    add.addEventListener('click', () => input.click());
    const sample = make('button', { className: 'sm-btn', textContent: 'Sample backpack' });
    sample.addEventListener('click', async () => {
      sample.disabled = true;
      try {
        const res = await fetch(SAMPLE);
        if (!res.ok) throw new Error('the sample is missing');
        await this.addEquipment(new File([await res.blob()], 'Backpack.glb'), { sample: true });
      } catch (err) {
        this.panel.say(`Could not load the sample: ${err.message}`, true);
      }
      sample.disabled = false;
    });
    this.gearHost = make('div', { className: 'sm-editor' });
    const link = (href, textContent) => make('a', { href, textContent, target: '_blank', rel: 'noopener nofollow' });
    const credit = make('p', { className: 'sm-credit' }, 'Sample: ', link('https://sketchfab.com/3d-models/old-soviet-backpack-bb89dfa7ec13478e85645497dfeafdcd', 'Old Soviet Backpack'), ' by TwilightFox, ', link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ', modified');
    return make('section', { className: 'sm' }, make('div', { className: 'sm-head' }, make('span', { className: 'sm-title', textContent: 'Equipment' })), make('div', { className: 'sm-pair' }, add, sample), credit, input, this.gearHost);
  }

  _syncEquipment() {
    const list = this.pieces.map((p) => {
      const pick = make('button', { className: 'sm-strap__name', textContent: p.name });
      pick.addEventListener('click', () => {
        this.piece = p;
        this._syncEquipment();
      });
      const kill = make('button', { className: 'sm-strap__x', textContent: '×', title: `Remove ${p.name}` });
      kill.setAttribute('aria-label', `Remove ${p.name}`);
      kill.addEventListener('click', () => this.removeEquipment(p));
      return make('div', { className: `sm-strap${p === this.piece ? ' is-on' : ''}` }, pick, kill);
    });
    this.gearHost.replaceChildren(...list);
    const p = this.piece;
    this.gearHost.hidden = !p;
    if (!p) return;
    const slot = make('select', { className: 'sm-select' });
    slot.setAttribute('aria-label', 'Worn on');
    for (const s of ATTACHMENT_SLOTS) slot.append(make('option', { value: s.id, textContent: s.label }));
    slot.value = p.slot;
    slot.addEventListener('change', () => {
      p.slot = slot.value;
      if (!this.character) return;
      this._place(p);
      this._attach(p);
      this.system.rebuild(p.id);
      this._dropBake();
      this._syncEquipment();
    });
    const grid = make('div', { className: 'sm-grid' });
    for (const [key, label, min, max, step, unit] of [
      ['posX', 'Side', -0.6, 0.6, 0.005, ' m'], ['posY', 'Up', -0.6, 0.6, 0.005, ' m'], ['posZ', 'Front', -0.6, 0.6, 0.005, ' m'],
      ['scale', 'Size', 0.05, 5, 0.01, '×'], ['rotX', 'Tilt', -180, 180, 1, '°'], ['rotY', 'Turn', -180, 180, 1, '°'],
    ]) {
      const value = make('span', { className: 'sm-value' });
      const range = make('input', { type: 'range', min, max, step, value: p.at[key] });
      range.setAttribute('aria-label', label);
      const show = () => {
        value.textContent = `${Number(range.value).toFixed(unit === '°' ? 0 : 2)}${unit}`;
        range.style.setProperty('--pct', `${((range.value - min) / (max - min)) * 100}%`);
      };
      range.addEventListener('input', () => {
        p.at[key] = Number(range.value);
        show();
        if (!this.character) return;
        this._pose(p);
        this.system.moved(p.id);
        this._dropBake();
      });
      show();
      grid.append(make('label', { className: 'sm-slider' }, make('span', { className: 'sm-label' }, label, value), range));
    }
    const open = this.gearHost.dataset.open === '1';
    const more = make('details', { className: 'sm-more', open }, make('summary', { textContent: 'Position' }), grid);
    more.addEventListener('toggle', () => { this.gearHost.dataset.open = more.open ? '1' : ''; });
    this.gearHost.append(make('label', { className: 'sm-field' }, make('span', { className: 'sm-label', textContent: 'Worn on' }), slot), more);
  }

  // ---------------------------------------------------------------- baking

  _bakeBox() {
    this.clipSelect = make('select', { className: 'sm-select' });
    this.clipSelect.setAttribute('aria-label', 'Animation');
    this.clipSelect.addEventListener('change', () => this.host.playClip(Number(this.clipSelect.value)));
    const fps = make('select', { className: 'sm-select' }, make('option', { value: 30, textContent: '30 fps' }), make('option', { value: 60, textContent: '60 fps' }));
    fps.setAttribute('aria-label', 'Bake frame rate');
    fps.addEventListener('change', () => {
      this.fps = Number(fps.value);
      this._dropBake();
    });
    this.bakeButton = make('button', { className: 'sm-btn is-main', textContent: 'Bake all clips' });
    this.bakeButton.addEventListener('click', () => this.bake());
    this.previewButton = make('button', { className: 'sm-btn', textContent: 'Play baked', title: 'Play the recorded keyframes instead of the live simulation' });
    this.previewButton.addEventListener('click', () => this._setPreview(!this.preview));
    const clear = make('button', { className: 'sm-btn', textContent: 'Clear bake' });
    clear.addEventListener('click', () => this._dropBake());
    this.clearButton = clear;
    this.bakeText = make('p', { className: 'sm-status' });
    this.bakeText.setAttribute('role', 'status');
    const box = make('section', { className: 'sm' },
      make('div', { className: 'sm-head' }, make('span', { className: 'sm-title', textContent: 'Animation & baking' })),
      make('label', { className: 'sm-field' }, make('span', { className: 'sm-label', textContent: 'Animation' }), this.clipSelect),
      make('div', { className: 'sm-pair' }, this.bakeButton, fps), make('div', { className: 'sm-pair' }, this.previewButton, clear), this.bakeText);
    this._syncBake();
    return box;
  }

  _syncClips() {
    const clips = this.character?.clips ?? [];
    this.clipSelect.replaceChildren(...clips.map((c, i) => make('option', { value: i, textContent: c.name || `Clip ${i + 1}` })));
    if (!clips.length) this.clipSelect.append(make('option', { textContent: 'No animations in this file' }));
    this.clipSelect.disabled = !clips.length;
  }

  showClip(index) {
    this.clipSelect.value = String(index);
  }

  _syncBake(text) {
    const done = this.baked.size > 0;
    this.previewButton.disabled = this.clearButton.disabled = !done;
    this.previewButton.classList.toggle('is-on', this.preview);
    this.previewButton.textContent = this.preview ? 'Playing baked' : 'Play baked';
    this.bakeText.textContent = text ?? (done ? `${this.baked.size} clip${this.baked.size === 1 ? '' : 's'} baked, ${this.stats.prunedKeyframes} strap keys.` : 'Export GLB bakes the straps into every clip for you.');
  }

  async bake() {
    if (this.baking || !this.character) return;
    if (!this.system.moving) {
      this._syncBake('Set up a strap first.');
      return;
    }
    this.baking = true;
    this.bakeButton.disabled = true;
    this._setPreview(false);
    try {
      const { bakedClipsMap } = await bakeEquipmentClips({
        characterRoot: this.character.model,
        characterBindSnapshot: this.character.rest,
        clips: this.character.clips,
        fps: this.fps,
        straps: this.system,
        onProgress: (text) => this._syncBake(text),
      });
      this.baked = bakedClipsMap;
      const names = new Set(this.system.active.flatMap((s) => s.bones.map((b) => b.name)));
      let kept = 0;
      let raw = 0;
      let frames = 0;
      for (const { clip } of bakedClipsMap.values()) {
        const n = Math.round(clip.duration * this.fps) + 1;
        frames += n;
        raw += n * 2 * names.size;
        for (const t of clip.tracks) if (names.has(t.name.split('.')[0])) kept += t.times.length;
      }
      this.stats = { bakedFrames: frames, prunedKeyframes: kept, compressionPct: Math.round((1 - kept / raw) * 1000) / 10 };
      this._setPreview(true);
    } catch (err) {
      console.error('[secondary-motion] bake failed', err);
      this._syncBake(`Baking failed: ${err.message}`);
    } finally {
      this.baking = false;
      this.bakeButton.disabled = false;
    }
  }

  _setPreview(on) {
    const next = Boolean(on) && this.baked.size > 0;
    const changed = next !== this.preview;
    this.preview = next;
    if (changed) {
      this.host.replay();
      this.system.reset();
    }
    this._syncBake();
  }

  _clearBake() {
    const old = [...this.baked.values()].map((b) => b.clip);
    this.preview = false;
    this.baked = new Map();
    this.stats = { bakedFrames: 0, prunedKeyframes: 0, compressionPct: 0 };
    return old;
  }

  _dropBake() {
    if (!this.baked?.size) return;
    const was = this.preview;
    const old = this._clearBake();
    if (was) this.host.replay();
    this.host.forgetClips(old);
    this.system.reset();
    this._syncBake();
  }

  /** The recorded version of a clip while baked playback is on. */
  clipFor(clip) {
    return (this.preview && this.baked.get(clip.name)?.clip) || clip;
  }

  /** Clips for Export GLB, baked now if they aren't yet. Leaves the straps in their modelled pose for copying. */
  async exportClips() {
    if (this.system.moving && !this.baked.size) await this.bake();
    this._setPreview(false);
    for (const { hanger } of this.system.owners.values()) hanger?.relax();
    for (const s of this.system.straps) s.solver?.relax();
    return this.baked.size ? [...this.baked.values()].map((b) => b.clip) : this.character.clips;
  }

  // ---------------------------------------------------------------- each frame

  step(dt) {
    if (!this.active || this.preview || !this.character) return;
    this.character.model.updateMatrixWorld(true);
    this.system.step(dt);
  }

  frame(camera) {
    if (this.active) this.overlay.update(camera);
  }

  click(raycaster) {
    return this.active && this.picker.click(raycaster);
  }

  get telemetry() {
    return {
      chainBones: this.system.active.reduce((n, s) => n + s.bones.length, 0),
      maxTipVelocityMs: this.preview ? 0 : this.system.active.reduce((m, s) => Math.max(m, s.solver.v[s.solver.count - 1].length() / this.system.unit), 0),
      activeCollisions: this.preview ? 0 : this.system.contacts,
      ...this.stats,
    };
  }

  dispose() {
    this.overlay.dispose();
    this.root.remove();
  }
}
