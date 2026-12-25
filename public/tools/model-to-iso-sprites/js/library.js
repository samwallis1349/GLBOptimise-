/**
 * 25-Slot Animation Library + Mixamo FBX Retargeting (18 Dec 2026, user: "Assign, batch-import, preview, replace,
 * or remove Mixamo FBX/GLB clips across 25 character slots with per-slot speed, loop mode, and in-place root lock").
 *
 * A slot is a clip on the loaded character: its own clips first, then imported ones. Imported clips are retargeted
 * with the Retarget Baker's engine (retarget.bundle.js, the same one as /fbx-retarget-animation), so a Mixamo clip
 * on a Mixamo rig is a lossless copy and on any other humanoid it is mapped joint by joint.
 */
import { retargetClip, cleanClipName } from './retarget.bundle.js';
import { loadAnimationFile } from '../../character-workshop/js/formats.js';
import { disposeObject } from '../../character-workshop/js/dispose.js';
import { humanoidOf } from './rig.js';

export const MAX_SLOTS = 25;
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const LOOP_LABELS = { loop: 'Loop', once: 'Once', pingpong: 'Ping-pong' };

/** Per-slot settings, keyed by clip. rootLock null = follow the tool's "Play in place". */
export class SlotLibrary {
  constructor() { this.cfg = new Map(); this.targetDetection = null; }

  reset() { this.cfg.clear(); this.targetDetection = null; }

  add(clip, extra = {}) {
    if (!this.cfg.has(clip)) this.cfg.set(clip, { speed: 1, loop: 'loop', rootLock: null, origin: 'model', fileName: '', file: null, report: null, ...extra });
    return this.cfg.get(clip);
  }

  of(clip) { return this.cfg.get(clip) ?? this.add(clip); }

  /** The settings planFrames reads (frames.js settingsFor). */
  settingsFor(clip, inPlace) {
    const c = this.of(clip);
    return { mode: c.loop, speed: c.speed, inPlace: c.rootLock ?? inPlace };
  }

  /** Moves a slot's settings to a new clip (replace keeps speed, loop and root lock). */
  move(from, to, extra = {}) {
    const old = this.cfg.get(from) ?? {};
    this.cfg.delete(from);
    this.cfg.set(to, { speed: old.speed ?? 1, loop: old.loop ?? 'loop', rootLock: old.rootLock ?? null, origin: 'model', fileName: '', file: null, report: null, ...extra });
  }

  remove(clip) { this.cfg.delete(clip); }

  /** Imported source files (the Mixamo FBX/GLB as uploaded), for the Character Pack. */
  sourceFiles() {
    const seen = new Map();
    for (const c of this.cfg.values()) if (c.file && !seen.has(c.file)) seen.set(c.file, c.file);
    return [...seen.values()];
  }
}

/**
 * Loads each file and retargets every clip in it onto the stage's character. Returns
 * [{ clip, report, fileName, file }] and a list of { fileName, error } for files that failed.
 * The stage's wrapper groups are put to identity while it works, so the engine sees the model as authored.
 */
export async function importClips(files, { stage, library, onStep = () => {} }) {
  const out = [];
  const failed = [];
  if (!stage.model) throw new Error('Load a character first, then add animations to it.');
  const keep = { turn: stage.turn.rotation.y, scale: stage.units.scale.x, facing: stage.units.rotation.y, center: stage.center.position.clone() };
  stage.turn.rotation.y = 0; stage.units.scale.setScalar(1); stage.units.rotation.y = 0; stage.center.position.set(0, 0, 0);
  stage.pose(null);
  stage.scene.updateMatrixWorld(true);
  try {
    library.targetDetection ??= humanoidOf(stage.model);
    let n = 0;
    for (const file of files) {
      n++;
      onStep(`Retargeting ${file.name} (${n} of ${files.length})`);
      let anim = null;
      try {
        anim = await loadAnimationFile(file);
        const clips = (anim.clips || []).filter((c) => c.duration > 0 && c.tracks.length);
        if (!clips.length) throw new Error('No animation in this file.');
        clips.forEach((clip, i) => {
          const name = cleanClipName(clip.name, file.name, i);
          stage.pose(null);
          const res = retargetClip(anim.root, stage.model, clip, {
            targetDetection: library.targetDetection,
            clipName: name,
            fileName: file.name,
            alignRestPose: true,
            rootMotion: 'keep', // root lock happens per slot when the sprites are drawn
            snapToFloor: true,
          });
          if (!res?.clip?.tracks?.length) throw new Error('Nothing matched between the two skeletons.');
          out.push({ clip: res.clip, report: res.report, mapping: res.mapping?.targetToSource ?? null, fileName: file.name, file });
        });
      } catch (error) {
        console.error(error);
        failed.push({ fileName: file.name, error: error?.message || String(error) });
      } finally {
        if (anim?.root) { disposeObject(anim.root); anim.dispose?.(); }
      }
    }
  } finally {
    stage.turn.rotation.y = keep.turn; stage.units.scale.setScalar(keep.scale); stage.units.rotation.y = keep.facing; stage.center.position.copy(keep.center);
    stage.pose(null);
    stage.scene.updateMatrixWorld(true);
  }
  return { added: out, failed };
}
