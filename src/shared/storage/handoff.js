import { putModel, getModel, removeModel } from './ModelSessionStore.js';

/**
 * Passing a model from one tool to the next without a re-upload
 * (e.g. Optimise GLB's Model Check -> "Compress Textures →").
 *
 * The sending tool stores the File in IndexedDB and opens the next tool's
 * route with `?model=<id>`; the receiving tool calls takeHandoff() once it
 * has mounted. Only the id is in the URL - the model never leaves the browser.
 */

/** Stores the file and returns the URL that opens `route` with it loaded. */
export async function handOff(file, route, { sourceToolId = null, analysis = null } = {}) {
  const id = await putModel({ file, sourceToolId, analysis });
  return `${route}?model=${encodeURIComponent(id)}`;
}

/**
 * The model handed to this page, if any. Removes it from storage and from
 * the address bar, so a reload or a shared link doesn't load it again.
 * @returns {Promise<{ file: File, sourceToolId: string|null } | null>}
 */
export async function takeHandoff() {
  const params = new URLSearchParams(location.search);
  const id = params.get('model');
  if (!id) return null;

  params.delete('model');
  const query = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);

  try {
    const entry = await getModel(id);
    if (!entry?.file) return null;
    await removeModel(id).catch(() => {});
    return { file: entry.file, sourceToolId: entry.sourceToolId ?? null };
  } catch {
    return null;
  }
}

/**
 * The same for a tool that runs in a frame: once the frame says it's ready (`readyType`), the handed-over model is
 * posted to it as `loadType`. Returns a function that stops listening.
 */
export function handOffToFrame(iframe, { readyType, loadType }) {
  const pending = takeHandoff();
  let done = false;
  const onReady = async (e) => {
    if (done || e.source !== iframe.contentWindow || e.data?.type !== readyType) return;
    done = true;
    const handoff = await pending;
    if (!handoff) return;
    const glbBytes = await handoff.file.arrayBuffer();
    iframe.contentWindow?.postMessage(
      { type: loadType, fileName: handoff.file.name, glbBytes, autoFitPhysics: true },
      location.origin,
      [glbBytes],
    );
  };
  window.addEventListener('message', onReady);
  return () => window.removeEventListener('message', onReady);
}
