/**
 * The shop's BenchBot has the lower edge of his helmet weighted to the chest and neck, so his chin stays behind and
 * stretches when the head moves. The helmet is rigid: every loose piece that is mostly Head goes to Head alone. The
 * neck, a separate piece shared about evenly, keeps its blend.
 */
export function lockHelmet(doc) {
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const head = doc.getRoot().listSkins()[0].listJoints().findIndex((j) => j.getName() === 'Head');
  const P = prim.getAttribute('POSITION'); const J = prim.getAttribute('JOINTS_0'); const W = prim.getAttribute('WEIGHTS_0');
  const index = prim.getIndices().getArray();
  const spots = new Map();
  const id = Array.from({ length: P.getCount() }, (_, i) => { const k = P.getElement(i, []).map((v) => Math.round(v * 1e4)).join(); if (!spots.has(k)) spots.set(k, spots.size); return spots.get(k); });
  const parent = Array.from({ length: spots.size }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let t = 0; t < index.length; t += 3) for (const k of [1, 2]) parent[find(id[index[t]])] = find(id[index[t + k]]);
  const pieces = new Map();
  id.forEach((s, v) => { const r = find(s); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(v); });
  const share = (v) => J.getElement(v, []).reduce((sum, j, k) => sum + (j === head ? W.getElement(v, [])[k] : 0), 0);
  let moved = 0;
  for (const piece of pieces.values()) {
    if (piece.reduce((sum, v) => sum + share(v), 0) / piece.length < 0.75) continue;
    for (const v of piece) { if (share(v) < 0.999) moved += 1; J.setElement(v, [head, 0, 0, 0]); W.setElement(v, [1, 0, 0, 0]); }
  }
  return moved;
}
