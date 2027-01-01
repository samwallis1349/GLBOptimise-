import './merch-studio.css';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';
import { SAMPLE_2D_IMAGE_LABEL, SAMPLE_2D_IMAGE_URL } from '../../shared/config/sampleImage.js';

/**
 * 👕 Merch Studio (21 Nov, user: "other places to put the merch tool" -> its own page): the merch mockup app built
 * from ../mockup-studio/ into public/tools/mockup-studio/, framed full width. A design can come in on the address:
 *   ?design=<id>              one the Vault Artist sent (worker/merch.js)
 *   ?art=/vault/<file>&name=  a picture from the Vault (a character's art, a Vault sprite)
 * Both are passed straight through to the frame, which checks them itself.
 */
export function mount(container) {
  const q = new URLSearchParams(location.search);
  const pass = new URLSearchParams({ embed: '1', mode: 'tool' });
  for (const k of ['design', 'art', 'name', 'import']) if (q.get(k)) pass.set(k, q.get(k).slice(0, 200));
  if (!pass.has('design') && !pass.has('art') && !pass.has('import')) {
    pass.set('art', SAMPLE_2D_IMAGE_URL);
    pass.set('name', SAMPLE_2D_IMAGE_LABEL);
  }
  container.innerHTML = `
    <section class="tool-column merch-studio-page">
      <iframe class="merch-studio-frame" src="/tools/mockup-studio/index.html?${pass}"
        title="Asset Bench Merch Mockup Generator - put your art on tees, hoodies, mugs and more"
        allow="fullscreen" loading="eager"></iframe>
    </section>`;
  container.querySelector('.merch-studio-page').prepend(toolStrip('merch-studio')); // 22 Nov: name strip
  return () => { container.innerHTML = ''; };
}
