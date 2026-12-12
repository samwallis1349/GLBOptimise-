import { ThumbnailMakerPage } from './ThumbnailMakerPage.js';
import { mountBatch } from './batch.js';
import { THUMBNAIL_MAKER_CONFIG } from './config.js';
import {mountPresets} from './presets.js';
import {readSettings} from './settings.js';

export function mount(container) {
  container.innerHTML = '';
  const page = ThumbnailMakerPage();
  container.appendChild(page);
  const byId = (id) => page.querySelector(`#${id}`);
  const el = {
    file: byId('tm-file'), choose: byId('tm-choose'), drop: byId('tm-drop'), workspace: byId('tm-workspace'), viewer: byId('tm-viewer'),
    loading: byId('tm-loading'), notice: byId('tm-notice'), name: byId('tm-file-name'), size: byId('tm-size'), mode: byId('tm-background-mode'),
    colour: byId('tm-background'), colourField: byId('tm-colour-field'), colourValue: byId('tm-background-value'), lighting: byId('tm-lighting'),
    exposure: byId('tm-exposure'), exposureValue: byId('tm-exposure-value'), grid: byId('tm-grid'), reset: byId('tm-reset'),
    replace: byId('tm-replace'), download: byId('tm-download'),
  };
  let viewer = null;
  let viewerModsPromise = null;
  const loadViewerMods = () => (viewerModsPromise ??= Promise.all([
    import('./ThumbnailViewer.js'),
    import('./loadModel.js'),
  ]).then(([v, l]) => ({ ...v, ...l })));
  const ensureViewer = async () => {
    const mods = await loadViewerMods();
    viewer ||= new mods.ThumbnailViewer(el.viewer);
    return { viewer, ...mods };
  };
  let baseName = 'model';
  let loading=false,dead=false,exporting=false;
  const batch=mountBatch(page,async ()=>(await ensureViewer()).viewer,showNotice,()=>{el.drop.hidden=true;el.workspace.hidden=false;el.download.disabled=true;el.loading.textContent='Choose settings, then generate the batch';el.loading.hidden=false;},()=>loading||exporting);
  function applySettings(reframe=false){const s=readSettings(page);syncBackground();el.colourValue.value=s.colour.toUpperCase();el.exposureValue.value=s.exposure.toFixed(1);if(viewer){viewer.setLighting(s.lighting);viewer.renderer.toneMappingExposure=s.exposure;viewer.setShadow(s.shadow,s.shadowStrength);if(reframe)viewer.frame(s.angle);}}
  mountPresets(page,applySettings,showNotice,()=>loading||exporting||batch.isBusy());
  byId('tm-angle').addEventListener('change',()=>viewer?.frame(byId('tm-angle').value));
  byId('tm-shadow').addEventListener('change',()=>applySettings());byId('tm-shadow-strength').addEventListener('input',()=>viewer?.setShadow(byId('tm-shadow').checked,Number(byId('tm-shadow-strength').value)));
  const openPicker = () => el.file.click();
  el.choose.addEventListener('click', (event) => { event.stopPropagation(); openPicker(); });
  el.replace.addEventListener('click', openPicker);
  el.drop.addEventListener('click', openPicker);
  el.drop.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPicker(); } });
  ['dragenter', 'dragover'].forEach((name) => el.drop.addEventListener(name, (event) => { event.preventDefault(); el.drop.classList.add('is-dragover'); }));
  ['dragleave', 'drop'].forEach((name) => el.drop.addEventListener(name, (event) => { event.preventDefault(); el.drop.classList.remove('is-dragover'); }));
  const selectFiles = (fileList) => {
    const arr = [...fileList];
    const models = arr.filter((f) => THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(f.name.split('.').pop()?.toLowerCase()));
    if (models.length > 1) return batch.select(models);
    return loadFile(arr.length > 1 && models.length === 1 ? arr : arr[0]);
  };
  el.drop.addEventListener('drop', (event) => selectFiles(event.dataTransfer?.files||[]));
  el.file.addEventListener('change', () => { selectFiles(el.file.files); el.file.value = ''; });

  async function loadFile(fileOrFiles) {
    if (!fileOrFiles) return;
    const files = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
    const file = files.find((f) => THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(f.name.split('.').pop()?.toLowerCase())) || files[0];
    if (!file) return;
    if(loading||exporting||batch.isBusy())return showNotice('Wait for the current operation to finish.',true);
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(extension)) return showNotice('Choose a GLB, glTF, FBX or OBJ file.', true);
    if (file.size > THUMBNAIL_MAKER_CONFIG.maxFileSize) return showNotice('That model is larger than the 200 MB limit.', true);
    page.querySelector('.tm-viewport-results')?.remove();loading=true;
    el.drop.hidden = true; el.workspace.hidden = false; el.loading.hidden = false; el.loading.textContent = 'Loading model…'; el.download.disabled = true;
    el.name.textContent = file.name;
    baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-');
    try {
      const { viewer: v, loadThumbnailModel, disposeThumbnailModel } = await ensureViewer();
      const model=await loadThumbnailModel(files.length > 1 ? files : file);
      if(dead){disposeThumbnailModel(model);return;}
      v.setModel(model);applySettings(true);
      el.loading.hidden = true; el.download.disabled = false;
      showNotice('Model ready. Adjust the view, then download your PNG.');
    } catch (error) {
      console.error(error); showNotice(`Could not load this model: ${error.message || 'unsupported or damaged file'}`, true);
      el.loading.textContent = 'Preview unavailable';
    } finally {loading=false;}
  }

  function syncBackground() {
    const transparent = el.mode.value === 'transparent';
    el.colourField.hidden = el.mode.value !== 'colour';
    byId('tm-image-fields').hidden = el.mode.value !== 'image';
    byId('tm-background-opacity-value').value = `${Math.round(Number(byId('tm-background-opacity').value)*100)}%`;
    viewer?.setBackground(el.colour.value, transparent, el.mode.value === 'image', Number(byId('tm-background-opacity').value));
  }
  byId('tm-background-opacity').addEventListener('input', syncBackground);
  byId('tm-background-file').addEventListener('change', async (event) => {
    const file = event.target.files[0]; event.target.value = '';
    if (!file || loading || exporting || batch.isBusy()) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 20*1024*1024) return showNotice('Choose a PNG, JPG or WebP image under 20 MB.', true);
    loading = true;
    try {
      const image = await createImageBitmap(file, {imageOrientation:'flipY'});
      if (dead) { image.close(); return; }
      if (image.width > 8192 || image.height > 8192) { image.close(); throw Error('Use an image no larger than 8192 pixels on either side.'); }
      const { viewer: v } = await ensureViewer();
      v.setBackgroundImage(image);
      byId('tm-background-name').textContent = file.name + ' - fills the canvas. Image stays in this session; re-import it when using saved looks later.';
      syncBackground();
    } catch (error) { showNotice(`Could not load background: ${error.message}`, true); }
    finally { loading = false; }
  });
  byId('tm-background-remove').addEventListener('click', () => {
    if (loading || exporting || batch.isBusy()) return;
    viewer?.setBackgroundImage(null);
    el.mode.value = 'transparent';
    byId('tm-background-name').textContent = 'Choose a PNG, JPG or WebP image, up to 20 MB.';
    syncBackground();
  });
  el.mode.addEventListener('change', syncBackground);
  el.colour.addEventListener('input', () => { el.colourValue.value = el.colour.value.toUpperCase(); syncBackground(); });
  el.lighting.addEventListener('change', () => viewer?.setLighting(el.lighting.value));
  el.exposure.addEventListener('input', () => { el.exposureValue.value = Number(el.exposure.value).toFixed(1); if (viewer) viewer.renderer.toneMappingExposure = Number(el.exposure.value); });
  el.grid.addEventListener('change', () => viewer?.setGridVisible(el.grid.checked));
  el.reset.addEventListener('click', () => viewer?.frame(byId('tm-angle').value));
  el.download.addEventListener('click', async () => {
    if (!viewer?.model) return;
    if(batch.isBusy()||exporting||loading)return;
    exporting=true;
    el.download.disabled = true; el.download.textContent = 'Rendering…';
    try {
      const blob = await viewer.capture(Number(el.size.value));
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `${(el.name.textContent || baseName).replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-')}-thumbnail-${el.size.value}.png`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { showNotice(`Export failed: ${error.message}`, true); }
    finally { exporting=false;el.download.disabled = false; el.download.textContent = 'Download PNG'; }
  });

  function showNotice(message, error = false) {
    el.notice.hidden = false; el.notice.textContent = message; el.notice.classList.toggle('is-error', error);
  }
  return () => {dead=true;batch.dispose();viewer?.dispose();};
}

