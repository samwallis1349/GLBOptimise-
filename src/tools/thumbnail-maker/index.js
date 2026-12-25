import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import thumbnailMakerCssUrl from './thumbnail-maker.css?url';
import { ThumbnailMakerPage } from './ThumbnailMakerPage.js';
import { mountBatch } from './batch.js';
import { modelFacts, mountListingWriter } from './listingWriter.js';
import { THUMBNAIL_MAKER_CONFIG } from './config.js';
import { mountPresets } from './presets.js';
import { readSettings } from './settings.js';

export function mount(container) {
  const stylesheets = [studioWorkbenchCssUrl, thumbnailMakerCssUrl].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
    return link;
  });

  container.innerHTML = '';
  const page = ThumbnailMakerPage();
  container.appendChild(page);
  const byId = (id) => page.querySelector(`#${id}`);
  const el = {
    file: byId('tm-file'),
    choose: byId('tm-choose'),
    drop: byId('tm-drop'),
    workspace: byId('tm-workspace'),
    viewer: byId('tm-viewer'),
    loading: byId('tm-loading'),
    notice: byId('tm-notice'),
    name: byId('tm-file-name'),
    fileSub: byId('tm-file-sub'),
    fileCheck: byId('tm-file-check'),
    size: byId('tm-size'),
    mode: byId('tm-background-mode'),
    colour: byId('tm-background'),
    colourField: byId('tm-colour-field'),
    colourValue: byId('tm-background-value'),
    lighting: byId('tm-lighting'),
    exposure: byId('tm-exposure'),
    exposureValue: byId('tm-exposure-value'),
    angle: byId('tm-angle'),
    grid: byId('tm-grid'),
    shadow: byId('tm-shadow'),
    shadowStrength: byId('tm-shadow-strength'),
    shadowStrengthValue: byId('tm-shadow-strength-value'),
    reset: byId('tm-reset'),
    replace: byId('tm-replace'),
    download: byId('tm-download'),
    headerDownload: byId('tm-header-download'),
    bottomDownload: byId('tm-bottom-download'),
    bottomReady: byId('tm-bottom-ready'),
    bottomMeta: byId('tm-bottom-meta'),
    vfootRes: byId('tm-vfoot-res'),
    exportRes: byId('tm-export-res'),
    exportBg: byId('tm-export-bg'),
    exportLight: byId('tm-export-light'),
    vbarGrid: byId('tm-vbar-grid'),
    vbarReset: byId('tm-vbar-reset'),
    batchJump: byId('tm-batch-jump'),
  };

  let viewer = null;
  let viewerModsPromise = null;
  const loadViewerMods = () =>
    (viewerModsPromise ??= Promise.all([import('./ThumbnailViewer.js'), import('./loadModel.js')]).then(([v, l]) => ({
      ...v,
      ...l,
    })));
  const ensureViewer = async () => {
    const mods = await loadViewerMods();
    viewer ||= new mods.ThumbnailViewer(el.viewer);
    return { viewer, ...mods };
  };

  let baseName = 'model';
  let loading = false;
  let dead = false;
  let exporting = false;
  let extension = '';
  const listing = mountListingWriter(page, {
    capture: () => viewer.capture(768),
    facts: () => modelFacts(viewer.model, extension),
    baseName: () => baseName,
  });

  function setStep(step) {
    page.querySelectorAll('[data-tm-step]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tmStep === step);
    });
  }

  function setDownloadAvailability(enabled, busyLabel = null) {
    el.download.disabled = !enabled;
    if (el.headerDownload) el.headerDownload.disabled = !enabled;
    if (el.bottomDownload) el.bottomDownload.disabled = !enabled;
    if (busyLabel) {
      el.download.textContent = busyLabel;
      if (el.headerDownload) el.headerDownload.textContent = busyLabel;
      if (el.bottomDownload) el.bottomDownload.textContent = busyLabel;
    } else {
      el.download.textContent = 'Download PNG';
      if (el.headerDownload) el.headerDownload.textContent = 'Download PNG';
      if (el.bottomDownload) el.bottomDownload.textContent = 'Download PNG';
    }
    if (el.bottomReady) {
      el.bottomReady.textContent = busyLabel
        ? 'Rendering PNG…'
        : enabled
          ? '✓ Ready to export PNG'
          : 'Load a model to render';
    }
  }

  function syncChromeReadouts() {
    const size = el.size.value;
    const mode = el.mode.value;
    const colour = el.colour.value.toUpperCase();
    const light = el.lighting.value;
    const lightLabel = light.charAt(0).toUpperCase() + light.slice(1);
    const exp = Number(el.exposure.value).toFixed(1);
    const angle = el.angle.value;
    const shadowPct = `${Math.round(Number(el.shadowStrength.value) * 100)}%`;

    if (el.shadowStrengthValue) el.shadowStrengthValue.value = shadowPct;
    if (el.vfootRes) el.vfootRes.textContent = `${size} × ${size} PNG`;
    if (el.exportRes) el.exportRes.textContent = `${size} × ${size} px`;
    if (el.exportBg) {
      el.exportBg.textContent =
        mode === 'transparent' ? 'Transparent alpha' : mode === 'image' ? 'Imported image' : `Solid ${colour}`;
    }
    if (el.exportLight) el.exportLight.textContent = `${lightLabel} · ${exp} EV`;
    if (el.bottomMeta) el.bottomMeta.textContent = `${size} × ${size} · ${lightLabel}`;

    el.viewer.classList.toggle('is-transparent', mode === 'transparent');

    page.querySelectorAll('[data-tm-angle]').forEach((b) => b.classList.toggle('is-active', b.dataset.tmAngle === angle));
    page.querySelectorAll('[data-tm-vbar-angle]').forEach((b) => b.classList.toggle('is-active', b.dataset.tmVbarAngle === angle));
    page.querySelectorAll('[data-tm-strip-angle]').forEach((b) => b.classList.toggle('is-active', b.dataset.tmStripAngle === angle));
    page.querySelectorAll('[data-tm-vbar-light]').forEach((b) => b.classList.toggle('is-active', b.dataset.tmVbarLight === light));
    if (el.vbarGrid) el.vbarGrid.setAttribute('aria-pressed', String(el.grid.checked));

    const presetSel = page.querySelector('.tm-presets [data-preset]');
    const currentPreset = presetSel?.value || '';
    page.querySelectorAll('[data-tm-strip-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.tmStripPreset === currentPreset);
    });
  }

  const batch = mountBatch(
    page,
    async () => (await ensureViewer()).viewer,
    showNotice,
    () => {
      el.drop.hidden = true;
      el.workspace.hidden = false;
      setDownloadAvailability(false);
      listing.setModel(false);
      el.loading.textContent = 'Choose settings, then generate the batch';
      el.loading.hidden = false;
      setStep('batch');
    },
    () => loading || exporting
  );

  function applySettings(reframe = false) {
    const s = readSettings(page);
    syncBackground();
    el.colourValue.value = s.colour.toUpperCase();
    el.exposureValue.value = s.exposure.toFixed(1);
    if (viewer) {
      viewer.setLighting(s.lighting);
      viewer.renderer.toneMappingExposure = s.exposure;
      viewer.setShadow(s.shadow, s.shadowStrength);
      if (reframe) viewer.frame(s.angle);
    }
    syncChromeReadouts();
  }

  mountPresets(page, applySettings, showNotice, () => loading || exporting || batch.isBusy());

  el.angle.addEventListener('change', () => {
    viewer?.frame(el.angle.value);
    setStep('compose');
    syncChromeReadouts();
  });
  el.shadow.addEventListener('change', () => applySettings());
  el.shadowStrength.addEventListener('input', () => {
    viewer?.setShadow(el.shadow.checked, Number(el.shadowStrength.value));
    syncChromeReadouts();
  });

  const openPicker = () => el.file.click();
  el.choose.addEventListener('click', (event) => {
    event.stopPropagation();
    openPicker();
  });
  el.replace.addEventListener('click', openPicker);
  el.drop.addEventListener('click', openPicker);
  el.drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  });
  ['dragenter', 'dragover'].forEach((name) =>
    el.drop.addEventListener(name, (event) => {
      event.preventDefault();
      el.drop.classList.add('is-dragover', 'drag-active');
    })
  );
  ['dragleave', 'drop'].forEach((name) =>
    el.drop.addEventListener(name, (event) => {
      event.preventDefault();
      el.drop.classList.remove('is-dragover', 'drag-active');
    })
  );

  const selectFiles = (fileList) => {
    const arr = [...fileList];
    const models = arr.filter((f) => THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(f.name.split('.').pop()?.toLowerCase()));
    if (models.length > 1) return batch.select(models);
    return loadFile(arr.length > 1 && models.length === 1 ? arr : arr[0]);
  };
  el.drop.addEventListener('drop', (event) => selectFiles(event.dataTransfer?.files || []));
  el.workspace.addEventListener('dragover', (event) => event.preventDefault());
  el.workspace.addEventListener('drop', (event) => {
    event.preventDefault();
    if (event.dataTransfer?.files?.length) selectFiles(event.dataTransfer.files);
  });
  el.file.addEventListener('change', () => {
    selectFiles(el.file.files);
    el.file.value = '';
  });

  async function loadFile(fileOrFiles) {
    if (!fileOrFiles) return;
    const files = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
    const file =
      files.find((f) => THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(f.name.split('.').pop()?.toLowerCase())) ||
      files[0];
    if (!file) return;
    if (loading || exporting || batch.isBusy()) return showNotice('Wait for the current operation to finish.', true);
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!THUMBNAIL_MAKER_CONFIG.acceptedExtensions.includes(ext))
      return showNotice('Choose a GLB, glTF, FBX or OBJ file.', true);
    if (file.size > THUMBNAIL_MAKER_CONFIG.maxFileSize)
      return showNotice('That model is larger than the 200 MB limit.', true);
    page.querySelector('.tm-viewport-results')?.remove();
    loading = true;
    el.drop.hidden = true;
    el.workspace.hidden = false;
    el.loading.hidden = false;
    el.loading.textContent = 'Loading model…';
    setDownloadAvailability(false);
    el.name.textContent = file.name;
    if (el.fileSub) {
      const kb = file.size / 1024;
      const sizeStr = kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(kb))} KB`;
      el.fileSub.textContent = `${ext.toUpperCase()} · ${sizeStr}`;
    }
    baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-');
    try {
      const { viewer: v, loadThumbnailModel, disposeThumbnailModel } = await ensureViewer();
      const model = await loadThumbnailModel(files.length > 1 ? files : file);
      if (dead) {
        disposeThumbnailModel(model);
        return;
      }
      v.setModel(model);
      extension = ext;
      listing.setModel(true);
      applySettings(true);
      el.loading.hidden = true;
      if (el.fileCheck) el.fileCheck.hidden = false;
      setDownloadAvailability(true);
      setStep('export');
      showNotice('Model ready. Adjust the view, then download your PNG.');
    } catch (error) {
      console.error(error);
      showNotice(`Could not load this model: ${error.message || 'unsupported or damaged file'}`, true);
      el.loading.textContent = 'Preview unavailable';
    } finally {
      loading = false;
    }
  }

  function syncBackground() {
    const transparent = el.mode.value === 'transparent';
    el.colourField.hidden = el.mode.value !== 'colour';
    byId('tm-image-fields').hidden = el.mode.value !== 'image';
    byId('tm-background-opacity-value').value = `${Math.round(Number(byId('tm-background-opacity').value) * 100)}%`;
    viewer?.setBackground(el.colour.value, transparent, el.mode.value === 'image', Number(byId('tm-background-opacity').value));
    syncChromeReadouts();
  }

  byId('tm-background-opacity').addEventListener('input', syncBackground);
  byId('tm-background-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || loading || exporting || batch.isBusy()) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024)
      return showNotice('Choose a PNG, JPG or WebP image under 20 MB.', true);
    loading = true;
    try {
      const image = await createImageBitmap(file, { imageOrientation: 'flipY' });
      if (dead) {
        image.close();
        return;
      }
      if (image.width > 8192 || image.height > 8192) {
        image.close();
        throw Error('Use an image no larger than 8192 pixels on either side.');
      }
      const { viewer: v } = await ensureViewer();
      v.setBackgroundImage(image);
      byId('tm-background-name').textContent =
        file.name + ' - fills the canvas. Image stays in this session; re-import it when using saved looks later.';
      syncBackground();
    } catch (error) {
      showNotice(`Could not load background: ${error.message}`, true);
    } finally {
      loading = false;
    }
  });
  byId('tm-background-remove').addEventListener('click', () => {
    if (loading || exporting || batch.isBusy()) return;
    viewer?.setBackgroundImage(null);
    el.mode.value = 'transparent';
    byId('tm-background-name').textContent = 'Choose a PNG, JPG or WebP image, up to 20 MB.';
    syncBackground();
  });

  el.size.addEventListener('change', syncChromeReadouts);
  el.mode.addEventListener('change', () => {
    setStep('lighting');
    syncBackground();
  });
  el.colour.addEventListener('input', () => {
    el.colourValue.value = el.colour.value.toUpperCase();
    syncBackground();
  });
  el.lighting.addEventListener('change', () => {
    viewer?.setLighting(el.lighting.value);
    setStep('lighting');
    syncChromeReadouts();
  });
  el.exposure.addEventListener('input', () => {
    el.exposureValue.value = Number(el.exposure.value).toFixed(1);
    if (viewer) viewer.renderer.toneMappingExposure = Number(el.exposure.value);
    syncChromeReadouts();
  });
  el.grid.addEventListener('change', () => {
    viewer?.setGridVisible(el.grid.checked);
    syncChromeReadouts();
  });
  el.reset.addEventListener('click', () => viewer?.frame(el.angle.value));

  const runDownload = async () => {
    if (!viewer?.model) return;
    if (batch.isBusy() || exporting || loading) return;
    exporting = true;
    setDownloadAvailability(false, 'Rendering…');
    try {
      const blob = await viewer.capture(Number(el.size.value));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${(el.name.textContent || baseName).replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-')}-thumbnail-${el.size.value}.png`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStep('export');
    } catch (error) {
      showNotice(`Export failed: ${error.message}`, true);
    } finally {
      exporting = false;
      setDownloadAvailability(Boolean(viewer?.model));
    }
  };

  el.download.addEventListener('click', runDownload);
  el.headerDownload?.addEventListener('click', runDownload);
  el.bottomDownload?.addEventListener('click', runDownload);

  // Studio Workbench quick controls -> synced with native inputs
  const setAngle = (val) => {
    el.angle.value = val;
    el.angle.dispatchEvent(new Event('change'));
  };
  page.querySelectorAll('[data-tm-angle]').forEach((btn) =>
    btn.addEventListener('click', () => setAngle(btn.dataset.tmAngle))
  );
  page.querySelectorAll('[data-tm-vbar-angle]').forEach((btn) =>
    btn.addEventListener('click', () => setAngle(btn.dataset.tmVbarAngle))
  );
  page.querySelectorAll('[data-tm-strip-angle]').forEach((btn) =>
    btn.addEventListener('click', () => setAngle(btn.dataset.tmStripAngle))
  );
  page.querySelectorAll('[data-tm-vbar-light]').forEach((btn) =>
    btn.addEventListener('click', () => {
      el.lighting.value = btn.dataset.tmVbarLight;
      el.lighting.dispatchEvent(new Event('change'));
    })
  );
  el.vbarGrid?.addEventListener('click', () => {
    el.grid.checked = !el.grid.checked;
    el.grid.dispatchEvent(new Event('change'));
  });
  el.vbarReset?.addEventListener('click', () => el.reset.click());

  page.querySelectorAll('[data-tm-strip-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sel = page.querySelector('.tm-presets [data-preset]');
      if (!sel) return;
      sel.value = btn.dataset.tmStripPreset;
      sel.dispatchEvent(new Event('change'));
      syncChromeReadouts();
    });
  });

  const scrollToBatch = () => {
    const batchSection = page.querySelector('.tm-batch');
    batchSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setStep('batch');
  };
  el.batchJump?.addEventListener('click', scrollToBatch);

  page.querySelectorAll('[data-tm-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.tmStep;
      if (s === 'load') openPicker();
      else if (s === 'compose') {
        setStep('compose');
        el.angle.focus();
      } else if (s === 'lighting') {
        setStep('lighting');
        el.lighting.focus();
      } else if (s === 'export') {
        if (!el.download.disabled) runDownload();
        else el.download.focus();
      } else if (s === 'batch') {
        scrollToBatch();
      }
    });
  });

  syncChromeReadouts();

  function showNotice(message, error = false) {
    el.notice.hidden = false;
    el.notice.textContent = message;
    el.notice.classList.toggle('is-error', error);
  }

  return () => {
    dead = true;
    batch.dispose();
    listing.dispose();
    viewer?.dispose();
    stylesheets.forEach((l) => l.remove());
  };
}
