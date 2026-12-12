import cssUrl from './viewer.css?url';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';
import { mountFileViewer } from '../../pages/vault/fileViewer.js';

/**
 * 3D Model Viewer (1 Dec 2026, user: "put in the top row a viewer clearly labelled GLB, OBJ, FBX rig animation and
 * other formats viewer while keeping it premium and simple"). The shop's free viewer (pages/vault/fileViewer.js) as a
 * listed tool: drop a GLB / glTF / FBX / OBJ / STL / ZIP, orbit it, play its animations, show its rig. Nothing uploads.
 * "glb viewer" is the 5th most-searched phrase across our tools (Google Trends, Dec 2026), hence the route.
 */
const CAN = ['Rigs & bones', 'Animations', 'Textures', 'Wireframe', 'Model stats', 'No upload'];

export function mount(container) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssUrl;
  document.head.append(link);

  const page = document.createElement('div');
  page.className = 'container mv-page';
  page.append(toolStrip('3d-model-viewer'));
  const body = document.createElement('div');
  body.innerHTML = `
    <ul class="mv-formats" aria-label="Supported formats and features">
      ${CAN.map((f) => `<li class="mv-chip">${f}</li>`).join('')}
    </ul>
    <div class="mv-stage" data-viewer></div>
    <section class="mv-about">
      <h2>View GLB, FBX, OBJ and STL files online</h2>
      <p>A free online 3D model viewer that opens in your browser. Drop a <strong>GLB</strong> or <strong>glTF</strong>, an <strong>FBX</strong>,
        an <strong>OBJ</strong> with its .mtl and textures, an <strong>STL</strong>, or a ZIP of the lot, and turn it round in 3D straight away.
        Nothing is uploaded: the file never leaves your device.</p>
      <div class="mv-about__grid">
        <div><h3>Rigs and bones</h3><p>Rigged characters show their skeleton with one click, and the bone count sits under the model.</p></div>
        <div><h3>Animations</h3><p>Every clip plays in the viewer. Pick one from the list to preview walk cycles, idles and attacks.</p></div>
        <div><h3>Model stats</h3><p>Triangles, meshes, materials, real-world size, bones and clips, read straight from the file.</p></div>
      </div>
    </section>`;
  page.append(body);
  container.append(page);
  const stopViewer = mountFileViewer(body.querySelector('[data-viewer]'), {
    title: 'Drag & drop your own model, or click to choose',
    initialModel: {
      url: '/vault/models/opt/benchbot-viewer.glb?v=20261211',
      poster: '/vault/benchbot-mascot-sm.webp?v=20261211',
      name: 'AssetBench Bot · rigged',
      clip: 'Samba Dance',
    },
    spin: false,
  });
  return () => {
    stopViewer?.();
    link.remove();
  };
}
