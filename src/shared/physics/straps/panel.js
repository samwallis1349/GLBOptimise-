/** The Secondary Motion section. Plain DOM, so both tools can use it; colours come from custom properties set by each. */
import { QUALITY, STRAP_PRESETS, STRAP_TYPES } from './presets.js';

const pct = (v) => `${Math.round(v)}%`;
const SLIDERS = [
  ['gravity', 'Gravity', 0, 3, 0.05, (v) => `${v.toFixed(2)} g`],
  ['mass', 'Mass', 0.05, 3, 0.05, (v) => `${v.toFixed(2)} kg`],
  ['stiffness', 'Stiffness', 0, 100, 1, pct, 'How hard the strap resists bending'],
  ['damping', 'Damping', 0, 100, 1, pct, 'How fast the swing dies down'],
  ['drag', 'Air drag', 0, 100, 1, pct, 'Light straps with high drag trail behind'],
  ['radius', 'Collision', 0.002, 0.06, 0.001, (v) => `${Math.round(v * 1000)} mm`, 'Collision radius: how far the strap stays off the body'],
];
const MORE = [
  ['spring', 'Spring back', 0, 100, 1, pct, 'Pull towards the shape the strap was modelled in'],
  ['bend', 'Max bend', 5, 150, 1, (v) => `${v}°`, 'The most each joint can bend'],
];

const make = (tag, props = {}, ...kids) => {
  const { data, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (tag === 'button') node.type = 'button';
  Object.assign(node.dataset, data);
  node.append(...kids.filter(Boolean));
  return node;
};

export function createStrapPanel({ system, picker, overlay, looksLoose = () => true, onExportSettings, onEdit = () => {} }) {
  const root = make('section', { className: 'sm' });
  root.setAttribute('aria-label', 'Secondary Motion');
  const status = make('p', { className: 'sm-status' });
  status.setAttribute('role', 'status');
  let selectedShown = null;
  let refs = {};

  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle('is-bad', bad);
    status.hidden = !text;
    syncPick();
  };
  picker.onStatus = say;

  // ---------------------------------------------------------------- fixed parts
  const on = make('input', { type: 'checkbox', checked: true });
  on.addEventListener('change', () => {
    system.enabled = on.checked;
    system.reset();
    onEdit('params');
  });
  const head = make('div', { className: 'sm-head' }, make('span', { className: 'sm-title', textContent: 'Secondary Motion' }), make('label', { className: 'sm-check', title: 'Turn strap movement on or off to compare' }, on, make('span', { textContent: 'Live' })));

  const auto = make('button', { className: 'sm-btn is-auto', textContent: 'Auto-rig equipment', title: 'Finds every strap on the equipment and gives each one its own bones' });
  auto.addEventListener('click', () => {
    picker.cancel();
    const worn = [...system.owners.values()].some((o) => o.equipment);
    const made = system.autoRig();
    if (made.length) {
      const loose = made.filter((s) => !s.solver.end).length;
      say(`Rigged ${made.length} strap${made.length === 1 ? '' : 's'} with ${made.reduce((n, s) => n + s.bones.length, 0)} bones: ${made.length - loose} held at both ends, ${loose} hanging.${[...system.owners.values()].some((o) => o.hang?.from) ? ' The bag hangs from the shoulders.' : ''} Remove any you don’t want below.`);
    } else if (system.moving && !system.straps.length) say('No separate straps found, but the bag now hangs from the shoulders.');
    else if (system.straps.length) say('No more straps found. Use Pick two ends for one that is part of a bigger piece.');
    else say(worn ? 'No separate straps found. Use Pick two ends on a strap that is part of a bigger piece.' : 'Add some equipment first.', true);
  });
  const clear = make('button', { className: 'sm-btn', textContent: 'Remove all straps' });
  clear.addEventListener('click', () => {
    system.removeAll();
    say('Removed. The equipment is back as it was.');
  });

  const one = make('button', { className: 'sm-btn', textContent: 'Pick strap', title: 'Click a separate strap piece; its bones are made for you' });
  const two = make('button', { className: 'sm-btn', textContent: 'Pick two ends', title: 'For straps that are part of a bigger mesh: click one end, then the other' });
  one.addEventListener('click', () => picker.start('one'));
  two.addEventListener('click', () => picker.start('two'));
  const syncPick = () => {
    one.classList.toggle('is-on', picker.mode === 'one');
    two.classList.toggle('is-on', picker.mode === 'two');
    one.setAttribute('aria-pressed', String(picker.mode === 'one'));
    two.setAttribute('aria-pressed', String(picker.mode === 'two'));
    root.dispatchEvent(new CustomEvent('pickmode', { detail: picker.mode }));
  };
  const chains = make('select', { className: 'sm-select', title: 'Pieces that look like straps, and bone chains already in the file' });
  chains.setAttribute('aria-label', 'Straps found on the model');
  chains.addEventListener('change', () => {
    const pick = chains.picks?.[Number(chains.value)];
    if (!pick) return;
    const { strap, reason } = pick.run ? system.addFromBones(pick.run) : system.addFromPick([{ object: pick.object, face: { a: pick.seed } }]);
    say(reason ?? `${strap.name}: ${pick.run ? 'using its' : 'made'} ${strap.bones.length} bones.`, Boolean(reason));
    fill();
  });

  const hangs = make('div', { className: 'sm-editor' });
  const list = make('div', { className: 'sm-list' });
  const editor = make('div', { className: 'sm-editor' });

  const quality = make('div', { className: 'sm-seg' });
  for (const [id, q] of Object.entries(QUALITY)) {
    const b = make('button', { textContent: q.label, title: `${q.hz} steps a second`, data: { id } });
    b.addEventListener('click', () => {
      system.setQuality(id);
      syncFoot();
    });
    quality.append(b);
  }
  const shows = make('div', { className: 'sm-shows' });
  for (const [id, label] of [['bones', 'Bones'], ['anchors', 'Anchors'], ['colliders', 'Colliders'], ['gravity', 'Gravity']]) {
    const box = make('input', { type: 'checkbox', checked: overlay.show[id] });
    box.addEventListener('change', () => { overlay.show[id] = box.checked; });
    shows.append(make('label', { className: 'sm-check' }, box, make('span', { textContent: label })));
  }
  const pause = make('button', { className: 'sm-btn', textContent: 'Pause straps' });
  pause.addEventListener('click', () => {
    system.paused = !system.paused;
    syncFoot();
  });
  const reset = make('button', { className: 'sm-btn', textContent: 'Reset straps' });
  reset.addEventListener('click', () => {
    system.paused = false;
    system.reset();
    syncFoot();
  });
  const save = make('button', { className: 'sm-btn', textContent: 'Save physics settings (JSON)', title: 'For running the same straps live in an engine. The GLB carries the baked movement.' });
  save.addEventListener('click', () => onExportSettings?.(system.describe()));
  const foot = make('div', { className: 'sm-foot' },
    make('div', { className: 'sm-row' }, make('span', { className: 'sm-label', textContent: 'Quality' }), quality),
    shows,
    make('div', { className: 'sm-pair' }, pause, reset),
    save);
  const syncFoot = () => {
    quality.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.id === system.quality));
    pause.textContent = system.paused ? 'Resume straps' : 'Pause straps';
  };

  root.append(head, auto, make('div', { className: 'sm-pair' }, one, two), chains, status, hangs, list, clear, editor, foot);

  // ---------------------------------------------------------------- the selected strap
  const slider = ([key, label, min, max, step, format, title], strap) => {
    const value = make('span', { className: 'sm-value' });
    const input = make('input', { type: 'range', min, max, step, title: title ?? '' });
    input.setAttribute('aria-label', label);
    const show = () => {
      input.value = strap.params[key];
      value.textContent = format(strap.params[key]);
      input.style.setProperty('--pct', `${((strap.params[key] - min) / (max - min)) * 100}%`);
    };
    input.addEventListener('input', () => {
      system.setParams(strap.id, { [key]: Number(input.value) });
      show();
    });
    refs[key] = show;
    show();
    return make('label', { className: 'sm-slider', title: title ?? '' }, make('span', { className: 'sm-label' }, label, value), input);
  };

  const change = (strap, patch) => {
    const { reason } = system.update(strap.id, patch);
    say(reason ?? '', Boolean(reason));
  };

  const nodeOptions = (strap) => {
    const names = [];
    const seen = new Set(strap.bones.map((b) => b.name));
    for (const o of [system.owners.get(strap.ownerId)?.container, system.root]) {
      o?.traverse((n) => {
        if (!n.isBone || !n.name || seen.has(n.name)) return;
        seen.add(n.name);
        names.push(n.name);
      });
    }
    return names.map((n) => [n, n.replace(/^(AB_Equip_|mixamorig:?)/, '').replace(/_/g, ' ')]);
  };
  const ends = (label, strap, key, fixed) => {
    const select = make('select', { className: 'sm-select' });
    for (const [value, text] of [...fixed, ...nodeOptions(strap)]) select.append(make('option', { value, textContent: text }));
    select.value = strap[key] ?? '';
    select.addEventListener('change', () => change(strap, { [key]: select.value || null }));
    return make('label', { className: 'sm-field' }, make('span', { className: 'sm-label', textContent: label }), select);
  };

  function build(strap) {
    refs = {};
    editor.replaceChildren();
    if (!strap) return;
    const types = make('div', { className: 'sm-seg is-wide' });
    for (const [id, t] of Object.entries(STRAP_TYPES)) {
      const b = make('button', { textContent: t.label, title: t.hint, className: strap.type === id ? 'is-on' : '' });
      b.addEventListener('click', () => system.setType(strap.id, id));
      types.append(b);
    }
    const preset = make('select', { className: 'sm-select' });
    preset.setAttribute('aria-label', 'Material preset');
    for (const [id, p] of Object.entries(STRAP_PRESETS)) preset.append(make('option', { value: id, textContent: p.label }));
    preset.value = strap.preset;
    preset.addEventListener('change', () => {
      system.setPreset(strap.id, preset.value);
      Object.values(refs).forEach((show) => show());
    });
    editor.append(types, preset);
    editor.append(make('div', { className: 'sm-pair' },
      ends('Start held by', strap, 'rootNode', [['', 'As sewn']]),
      ends('End held by', strap, 'endNode', [['', 'Loose'], ['carrier', 'As sewn']])));

    if (strap.source.kind === 'mesh') {
      const count = make('input', { type: 'range', min: 2, max: 16, step: 1, value: strap.boneCount });
      const n = make('span', { className: 'sm-value', textContent: strap.boneCount });
      const pc = () => count.style.setProperty('--pct', `${((count.value - 2) / 14) * 100}%`);
      pc();
      count.setAttribute('aria-label', 'Bones');
      count.addEventListener('input', () => { n.textContent = count.value; pc(); });
      count.addEventListener('change', () => change(strap, { boneCount: Number(count.value) }));
      const flip = make('button', { className: 'sm-btn', textContent: 'Swap ends' });
      flip.addEventListener('click', () => change(strap, { flip: true }));
      const rigid = make('button', { className: `sm-btn${strap.rigid ? ' is-on' : ''}`, textContent: 'Keep rigid', title: 'Rigid straps keep their bones but don’t move on their own' });
      rigid.addEventListener('click', () => change(strap, { rigid: !strap.rigid }));
      editor.append(make('label', { className: 'sm-slider' }, make('span', { className: 'sm-label' }, 'Bones', n), count), make('div', { className: 'sm-pair' }, flip, rigid));
      if (strap.source.seeds.length > 1) {
        const reach = make('input', { type: 'range', min: 0.02, max: 0.8, step: 0.02, value: strap.source.reach });
        reach.style.setProperty('--pct', `${(strap.source.reach / 0.8) * 100}%`);
        reach.addEventListener('change', () => change(strap, { reach: Number(reach.value) }));
        editor.append(make('label', { className: 'sm-slider', title: 'How far out from the line between your two clicks still counts as strap' }, make('span', { className: 'sm-label', textContent: 'Width picked up' }), reach));
      }
    }
    editor.append(make('div', { className: 'sm-grid' }, ...SLIDERS.map((s) => slider(s, strap))));
    editor.append(make('details', { className: 'sm-more' }, make('summary', { textContent: 'More' }), make('div', { className: 'sm-grid' }, ...MORE.map((s) => slider(s, strap)))));
  }

  /** What each bag hangs from. */
  function fillHangs() {
    const worn = [...system.owners.values()].filter((o) => o.equipment);
    const places = system.hangPlaces();
    hangs.hidden = !worn.length || !places.length;
    if (hangs.hidden) return;
    hangs.replaceChildren(...worn.flatMap((owner, i) => {
      const select = make('select', { className: 'sm-select' });
      for (const [value, text] of [['', 'Nothing (fixed in place)'], ...places]) select.append(make('option', { value, textContent: text }));
      select.value = owner.hang?.from ?? '';
      select.addEventListener('change', () => {
        system.setHang(owner.id, { from: select.value || null });
        say(select.value ? 'The bag now swings and bounces from there.' : 'The bag stays fixed in place.');
      });
      const field = make('label', { className: 'sm-field' }, make('span', { className: 'sm-label', textContent: worn.length > 1 ? `Bag ${i + 1} hangs from` : 'Bag hangs from' }), select);
      if (!owner.hang?.from) return [field];
      const grid = make('div', { className: 'sm-grid' }, ...[['swing', 'Swing', 'Loose straps let the bag swing further and slower'], ['bounce', 'Bounce', 'How far it lifts and drops with each step'], ['damping', 'Settle', 'How fast it comes to rest']].map(([key, label, title]) => {
        const value = make('span', { className: 'sm-value' });
        const input = make('input', { type: 'range', min: 0, max: 100, step: 1, value: owner.hang[key] });
        input.setAttribute('aria-label', label);
        const show = () => {
          value.textContent = pct(Number(input.value));
          input.style.setProperty('--pct', `${input.value}%`);
        };
        input.addEventListener('input', () => {
          system.setHang(owner.id, { [key]: Number(input.value) });
          show();
        });
        show();
        return make('label', { className: 'sm-slider', title }, make('span', { className: 'sm-label' }, label, value), input);
      }));
      return [field, grid];
    }));
  }

  function fill() {
    const has = system.straps.length > 0;
    const runs = system.chains((b) => !looksLoose(b));
    const pieces = system.suggestions();
    chains.picks = [...pieces, ...runs.map((run) => ({ run, name: `${run[0].name.replace(/^AB_Equip_/, '')} (${run.length} bones)` }))];
    const group = (label, from, to) => (to > from ? [make('optgroup', { label }, ...chains.picks.slice(from, to).map((p, i) => make('option', { value: from + i, textContent: p.name })))] : []);
    chains.replaceChildren(make('option', { value: '', textContent: 'Or choose from the model…' }), ...group('Looks like a strap', 0, pieces.length), ...group('Bones already in the file', pieces.length, chains.picks.length));
    chains.hidden = !chains.picks.length;
    list.replaceChildren(...system.straps.map((s) => {
      const pick = make('button', { className: 'sm-strap__name', textContent: s.name });
      pick.addEventListener('click', () => system.select(s.id));
      const kill = make('button', { className: 'sm-strap__x', textContent: '×', title: `Remove ${s.name}` });
      kill.setAttribute('aria-label', `Remove ${s.name}`);
      kill.addEventListener('click', () => {
        system.remove(s.id);
        say('');
      });
      return make('div', { className: `sm-strap${s === system.selected ? ' is-on' : ''}${s.solver ? '' : ' is-bad'}`, title: s.problem ?? '' }, pick, make('span', { className: 'sm-strap__info', textContent: s.solver ? `${STRAP_TYPES[s.type].label} · ${s.bones.length}` : 'Needs attention' }), kill);
    }));
    list.hidden = !has;
    clear.hidden = system.straps.length < 2;
    fillHangs();
    editor.hidden = !has || !system.selected?.solver;
    foot.hidden = !has && !system.moving;
    const scroll = editor.querySelector('details')?.open;
    build(system.selected?.solver ? system.selected : null);
    if (scroll && editor.querySelector('details')) editor.querySelector('details').open = true;
    if (!has && !status.textContent) say('Give straps, belts and harnesses their own bones so they hang and swing as the character moves.');
    if (has && /^Give straps/.test(status.textContent)) say('');
    selectedShown = system.selectedId;
    syncFoot();
  }

  const before = system.onChange;
  system.onChange = (kind) => {
    before(kind);
    if (kind === 'straps' || (kind === 'selection' && selectedShown !== system.selectedId)) fill();
    if (kind !== 'selection') onEdit(kind);
  };
  fill();
  return { root, refresh: fill, say };
}
