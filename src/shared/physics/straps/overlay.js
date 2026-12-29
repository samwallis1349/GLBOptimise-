import * as THREE from 'three';

const GOLD = 0xf0a63a;
const PALE = 0xffe2ab;
const STEEL = 0x9aa3b2;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Draws the straps' bones, attachment points, colliders and gravity over the model. */
export class StrapOverlay {
  constructor(system) {
    this.system = system;
    this.show = { bones: true, anchors: true, colliders: false, gravity: true };
    this.group = new THREE.Group();
    this.group.name = 'AB_Strap_Overlay';
    this.group.userData = { isViewportHelper: true, isHelper: true };
    const flat = (opts) => ({ depthTest: false, depthWrite: false, transparent: true, toneMapped: false, ...opts });
    const lines = (color, opacity, max) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial(flat({ color, opacity })));
      l.frustumCulled = false;
      l.renderOrder = 30;
      this.group.add(l);
      return l;
    };
    this.bones = lines(STEEL, 0.75, 400);
    this.lit = lines(GOLD, 1, 100);
    this.caps = lines(GOLD, 0.28, 4000);
    this.arrow = lines(PALE, 0.9, 8);
    const joint = new THREE.SphereGeometry(1, 10, 8);
    const marker = new THREE.OctahedronGeometry(1);
    const many = (geometry, max) => {
      const m = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial(flat({ opacity: 1 })), max);
      m.setColorAt(0, new THREE.Color());
      m.frustumCulled = false;
      m.renderOrder = 31;
      this.group.add(m);
      return m;
    };
    this.joints = many(joint, 400);
    this.anchors = many(marker, 80);
    this.owner = [];
    this.group.visible = false;
  }

  _line(target, segments) {
    const attr = target.geometry.attributes.position;
    const n = Math.min(segments.length / 6, attr.count / 2);
    for (let i = 0; i < n * 6; i++) attr.array[i] = segments[i];
    attr.needsUpdate = true;
    target.geometry.setDrawRange(0, n * 2);
  }

  update(camera) {
    const { system, show } = this;
    this.group.visible = system.straps.length > 0;
    if (!this.group.visible) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const plain = [];
    const lit = [];
    let j = 0;
    let k = 0;
    this.owner = [];
    // Markers stay the same size on screen, whatever the zoom
    const size = (p, px) => camera.position.distanceTo(p) * px * 0.0011;
    for (const s of system.straps) {
      if (!s.solver) continue;
      const on = s === system.selected;
      s.bones.forEach((bone, i) => {
        _a.setFromMatrixPosition(bone.matrixWorld);
        if (i + 1 < s.bones.length) _b.setFromMatrixPosition(s.bones[i + 1].matrixWorld);
        else _b.copy(s.tip).applyMatrix4(bone.matrixWorld);
        if (show.bones) {
          (on ? lit : plain).push(..._a.toArray(), ..._b.toArray());
          if (j < 400) {
            const r = size(_a, on ? 5 : 3.5);
            this.joints.setMatrixAt(j, m.makeScale(r, r, r).setPosition(_a));
            this.joints.setColorAt(j, c.set(on ? PALE : STEEL));
            this.owner[j] = s.id;
            j += 1;
          }
        }
        if (!show.anchors) return;
        const mark = (p, held) => {
          if (k >= 80) return;
          const r = size(p, held ? 9 : 5);
          this.anchors.setMatrixAt(k, m.makeScale(r, r, r).setPosition(p));
          this.anchors.setColorAt(k, c.set(held ? GOLD : STEEL));
          k += 1;
        };
        if (i === 0) mark(_a, true);
        if (i === s.bones.length - 1) mark(_b, Boolean(s.solver.end));
      });
    }
    this.joints.count = j;
    this.anchors.count = k;
    for (const mesh of [this.joints, this.anchors]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    this._line(this.bones, plain);
    this._line(this.lit, lit);

    this.caps.visible = show.colliders;
    if (show.colliders) {
      const out = [];
      const seen = [...system.body, ...[...system.owners.values()].flatMap((o) => o.colliders ?? [])];
      for (const reader of seen) {
        const { a, b, radius: r } = reader.read();
        _d.subVectors(b, a);
        if (_d.lengthSq() < 1e-10) _d.set(0, 1, 0);
        _d.normalize();
        _u.set(Math.abs(_d.y) > 0.9 ? 1 : 0, Math.abs(_d.y) > 0.9 ? 0 : 1, 0).cross(_d).normalize();
        _w.crossVectors(_d, _u);
        const ring = (centre, x, y, from, to, n) => {
          for (let i = 0; i < n; i++) {
            for (const t of [i, i + 1]) {
              const at = from + ((to - from) * t) / n;
              out.push(...centre.clone().addScaledVector(x, Math.cos(at) * r).addScaledVector(y, Math.sin(at) * r).toArray());
            }
          }
        };
        ring(a, _u, _w, 0, Math.PI * 2, 20);
        ring(b, _u, _w, 0, Math.PI * 2, 20);
        for (const side of [_u, _w]) {
          ring(b, side, _d, 0, Math.PI, 10);
          ring(a, side, _d.clone().negate(), 0, Math.PI, 10);
          for (const sign of [1, -1]) out.push(...a.clone().addScaledVector(side, r * sign).toArray(), ...b.clone().addScaledVector(side, r * sign).toArray());
        }
      }
      this._line(this.caps, out);
    }

    const s = system.selected;
    this.arrow.visible = show.gravity && Boolean(s?.solver) && s.params.gravity > 0;
    if (this.arrow.visible) {
      // Off to the camera's side of the strap, as long as the pull is strong
      const side = _u.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const from = _a.setFromMatrixPosition(s.bones[0].matrixWorld).addScaledVector(side, 0.16 * system.unit);
      const to = _b.copy(from);
      to.y -= 0.22 * system.unit * Math.min(2, s.params.gravity);
      const head = 0.035 * system.unit;
      const l = to.clone().addScaledVector(side, -head * 0.6);
      const r = to.clone().addScaledVector(side, head * 0.6);
      l.y += head;
      r.y += head;
      this._line(this.arrow, [from, to, l, to, r, to].flatMap((p) => p.toArray()));
    }
  }

  /** The strap whose joint is under the pointer. */
  pick(raycaster) {
    if (!this.group.visible || !this.show.bones || !this.joints.count) return null;
    this.joints.computeBoundingSphere();
    const hit = raycaster.intersectObject(this.joints, false)[0];
    return hit ? this.owner[hit.instanceId] ?? null : null;
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}
