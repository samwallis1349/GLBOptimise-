import * as THREE from 'three';

let _blueprintTex = null;
let _rollTex = null;
let _ticketTex = null;

/**
 * Draw a crisp architect-blue blueprint texture with white drafting grid,
 * technical elevation/plan lines, dimension ticks, and a classic title block.
 */
function buildBlueprintCanvas(w = 1024, h = 768, { detailed = true } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');

  // Rich cyanotype / architect blueprint blue base
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1352a8');
  grad.addColorStop(0.5, '#104694');
  grad.addColorStop(1, '#0c397d');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Minor white drafting grid
  const minor = Math.max(16, Math.round(w / 32));
  const major = minor * 4;
  g.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x <= w; x += minor) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
  for (let y = 0; y <= h; y += minor) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
  g.stroke();

  // Major white architectural grid lines
  g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  g.lineWidth = 2;
  g.beginPath();
  for (let x = 0; x <= w; x += major) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
  for (let y = 0; y <= h; y += major) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
  g.stroke();

  if (!detailed) return cv;

  // Double white architectural perimeter border
  g.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  g.lineWidth = 4;
  g.strokeRect(22, 22, w - 44, h - 44);
  g.lineWidth = 1.5;
  g.strokeRect(32, 32, w - 64, h - 64);

  // Technical plan & assembly drawing on the left/centre
  g.save();
  g.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  g.lineWidth = 3;
  // Main module floorplan box
  g.strokeRect(96, 112, 420, 320);
  // Interior partition walls
  g.beginPath();
  g.moveTo(96, 260); g.lineTo(310, 260);
  g.moveTo(310, 112); g.lineTo(310, 432);
  g.moveTo(310, 300); g.lineTo(516, 300);
  g.stroke();

  // Architectural door swing arc
  g.lineWidth = 2;
  g.beginPath();
  g.arc(310, 260, 56, 0, Math.PI * 0.5);
  g.stroke();

  // Circular turbine / assembly detail on upper-right
  const cx = 736, cy = 256;
  g.lineWidth = 3;
  g.beginPath(); g.arc(cx, cy, 118, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, 78, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.stroke();
  // Crosshair dashed axes
  g.setLineDash([12, 8]);
  g.strokeStyle = 'rgba(230, 245, 255, 0.78)';
  g.beginPath();
  g.moveTo(cx - 150, cy); g.lineTo(cx + 150, cy);
  g.moveTo(cx, cy - 150); g.lineTo(cx, cy + 150);
  g.stroke();
  g.setLineDash([]);

  // Lower-left elevation bars / schematic blocks
  g.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  g.lineWidth = 2.5;
  g.strokeRect(96, 496, 260, 150);
  g.strokeRect(126, 526, 84, 90);
  g.strokeRect(236, 526, 92, 90);
  // Diagonal hatching lines in section box
  g.lineWidth = 1.25;
  g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  g.beginPath();
  for (let d = 0; d < 90; d += 14) {
    g.moveTo(126, 526 + d); g.lineTo(126 + Math.min(84, d), 526);
    g.moveTo(126 + d, 616); g.lineTo(210, 526 + d);
  }
  g.stroke();

  // Dimension leader line above main plan
  g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(96, 78); g.lineTo(516, 78);
  g.moveTo(96, 66); g.lineTo(96, 94);
  g.moveTo(516, 66); g.lineTo(516, 94);
  g.stroke();

  // Crisp blueprint title block bottom-right
  g.fillStyle = 'rgba(10, 44, 98, 0.72)';
  g.fillRect(620, 560, 356, 162);
  g.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  g.lineWidth = 2.5;
  g.strokeRect(620, 560, 356, 162);
  g.beginPath();
  g.moveTo(620, 618); g.lineTo(976, 618);
  g.moveTo(620, 672); g.lineTo(976, 672);
  g.moveTo(798, 618); g.lineTo(798, 722);
  g.stroke();

  g.fillStyle = '#ffffff';
  g.font = 'bold 26px ui-monospace, monospace';
  g.fillText('PIPELINE BLUEPRINT', 642, 598);
  g.font = '600 18px ui-monospace, monospace';
  g.fillText('SCALE 1:25', 642, 652);
  g.fillText('REV 04', 822, 652);
  g.fillText('WORKSHOP SPEC', 642, 704);
  g.fillText('A-102', 822, 704);
  g.font = '600 20px ui-monospace, monospace';
  g.fillText('4200 mm', 268, 70);
  g.restore();

  return cv;
}

export function getBlueprintSheetTexture() {
  if (_blueprintTex) return _blueprintTex;
  const tex = new THREE.CanvasTexture(buildBlueprintCanvas(1024, 768, { detailed: true }));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  _blueprintTex = tex;
  return tex;
}

export function getBlueprintRollTexture() {
  if (_rollTex) return _rollTex;
  const tex = new THREE.CanvasTexture(buildBlueprintCanvas(512, 512, { detailed: false }));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  _rollTex = tex;
  return tex;
}

export function getBlueprintTicketTexture() {
  if (_ticketTex) return _ticketTex;
  const tex = new THREE.CanvasTexture(buildBlueprintCanvas(256, 512, { detailed: false }));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _ticketTex = tex;
  return tex;
}

/**
 * Build a rolled architect-blue blueprint scroll with crisp white drafting grid,
 * spiral paper ends, and a clean white/cyan drafting band around the middle.
 */
export function createBlueprintScrollMesh(radius, length) {
  const group = new THREE.Group();
  const paperMat = new THREE.MeshStandardMaterial({
    map: getBlueprintRollTexture(),
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.04,
  });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x0b2a5b, roughness: 0.85, metalness: 0 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6f1ff, roughness: 0.72, metalness: 0.02 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf0f7ff, roughness: 0.42, metalness: 0.15 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), paperMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Crisp white drafting sleeve band around the middle of the architect blue roll
  const band = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.07, radius * 1.07, length * 0.14, 16), bandMat);
  band.castShadow = true;
  group.add(band);

  // Paper edge rim + hollow blue core on both ends
  const rimGeo = new THREE.CircleGeometry(radius * 0.94, 14);
  const coreGeo = new THREE.CircleGeometry(radius * 0.48, 12);
  const topRim = new THREE.Mesh(rimGeo, rimMat);
  topRim.rotation.x = -Math.PI / 2;
  topRim.position.y = length / 2 + 0.0004;
  const topCore = new THREE.Mesh(coreGeo, coreMat);
  topCore.rotation.x = -Math.PI / 2;
  topCore.position.y = length / 2 + 0.0008;

  const botRim = new THREE.Mesh(rimGeo, rimMat);
  botRim.rotation.x = Math.PI / 2;
  botRim.position.y = -length / 2 - 0.0004;
  const botCore = new THREE.Mesh(coreGeo, coreMat);
  botCore.rotation.x = Math.PI / 2;
  botCore.position.y = -length / 2 - 0.0008;

  group.add(topRim, topCore, botRim, botCore);
  return group;
}

/**
 * Create an unfolding architect-blue blueprint sheet for the front desk.
 * Call `setProgress(p)` with p in [0..1] to smoothly unroll from a closed scroll (0)
 * into a crisp flat drafting sheet with small edge curls (1).
 */
export function createUnfoldingBlueprint(width, depth) {
  const group = new THREE.Group();
  group.name = 'deskBlueprint';

  const sheetTex = getBlueprintSheetTexture().clone();
  sheetTex.needsUpdate = true;
  sheetTex.colorSpace = THREE.SRGBColorSpace;
  sheetTex.wrapS = THREE.ClampToEdgeWrapping;
  sheetTex.wrapT = THREE.ClampToEdgeWrapping;

  const sheetMat = new THREE.MeshStandardMaterial({
    map: sheetTex,
    roughness: 0.64,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const sheetGeo = new THREE.PlaneGeometry(width, depth);
  const sheet = new THREE.Mesh(sheetGeo, sheetMat);
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.0022;
  sheet.receiveShadow = true;
  sheet.castShadow = false;
  group.add(sheet);

  const curlRadius = Math.max(0.006, depth * 0.09);
  const curlMat = new THREE.MeshStandardMaterial({
    map: getBlueprintRollTexture(),
    roughness: 0.6,
    metalness: 0.05,
  });
  const curlGeo = new THREE.CylinderGeometry(curlRadius, curlRadius, depth * 1.01, 14);
  curlGeo.rotateX(Math.PI / 2);

  const leftCurl = new THREE.Mesh(curlGeo, curlMat);
  leftCurl.castShadow = true;
  leftCurl.receiveShadow = true;

  const rightCurl = new THREE.Mesh(curlGeo, curlMat);
  rightCurl.castShadow = true;
  rightCurl.receiveShadow = true;

  group.add(leftCurl, rightCurl);

  const setProgress = (rawP) => {
    const p = Math.max(0, Math.min(1, rawP));
    // Reveal sheet width smoothly from centre outward without stretching the grid
    const openFrac = Math.max(0.02, p);
    sheet.scale.x = openFrac;
    sheet.visible = p > 0.03;
    sheetTex.repeat.set(openFrac, 1);
    sheetTex.offset.set((1 - openFrac) * 0.5, 0);

    // Rolled edge cylinders travel outward and shrink into realistic slight paper curls
    const halfSpan = (width * openFrac) * 0.5;
    const radScale = 1.0 - p * 0.74; // shrinks to 26% radius when flat on desk
    const curR = curlRadius * radScale;
    leftCurl.scale.set(radScale, radScale, 1);
    rightCurl.scale.set(radScale, radScale, 1);
    leftCurl.position.set(-halfSpan, curR + 0.001, 0);
    rightCurl.position.set(halfSpan, curR + 0.001, 0);
    leftCurl.rotation.z = p * Math.PI * 2.2;
    rightCurl.rotation.z = -p * Math.PI * 2.2;
  };

  setProgress(0);
  return { group, setProgress, dispose: () => { sheetTex.dispose(); sheetMat.dispose(); sheetGeo.dispose(); curlMat.dispose(); curlGeo.dispose(); } };
}
