/** Turns clicks in a viewport into straps. The host passes a ray for every click; true means the click was used. */
export class StrapPicker {
  constructor(system, overlay, { onStatus = () => {} } = {}) {
    Object.assign(this, { system, overlay, onStatus });
    this.mode = null; // 'one': the whole piece under the click · 'two': the band between two clicks
    this.first = null;
  }

  start(mode) {
    this.mode = this.mode === mode ? null : mode;
    this.first = null;
    this.onStatus({ one: 'Click a strap in the viewport.', two: 'Click the end of the strap that is sewn on.' }[this.mode] ?? '');
  }

  cancel() {
    if (!this.mode) return false;
    this.start(this.mode);
    return true;
  }

  click(raycaster) {
    if (!this.mode) {
      const id = this.overlay.pick(raycaster);
      if (id) this.system.select(id);
      return Boolean(id);
    }
    const meshes = [];
    for (const owner of this.system.owners.values()) {
      owner.container.traverseVisible((o) => {
        if (!o.isMesh || o.userData.isViewportHelper || o.userData.isHelper) return;
        if (o.isSkinnedMesh) o.boundingSphere = null; // three keeps the one from the first pose it saw
        meshes.push(o);
      });
    }
    // Straps often lie between the pack and the body, so the body doesn't block a click on equipment
    const hits = raycaster.intersectObjects([...new Set(meshes)], false);
    const hit = hits.find((h) => this.system.ownerOf(h.object)?.equipment) ?? hits[0];
    if (!hit?.face) {
      this.onStatus('Nothing there. Click on the strap itself.', true);
      return true;
    }
    if (this.mode === 'two' && !this.first) {
      this.first = hit;
      this.onStatus('Now click the other end.');
      return true;
    }
    const { strap, reason } = this.system.addFromPick(this.first ? [this.first, hit] : [hit]);
    this.first = null;
    if (reason) this.onStatus(reason, true);
    else {
      this.mode = null;
      this.onStatus(`${strap.name}: ${strap.bones.length} bones, ${strap.type === 'hanging' ? 'one end loose' : 'held at both ends'}.`);
    }
    return true;
  }
}
