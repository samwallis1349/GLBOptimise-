/** POSTs JSON to one of the site's AI endpoints; throws an Error with a message fit to show. */
export async function askAi(path, body, { timeoutMs = 45000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) throw new Error((typeof j?.error === 'string' && j.error) || 'The AI is not available right now. Try again in a minute.');
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The AI took too long. Try again.');
    if (e instanceof TypeError) throw new Error('The AI could not be reached. Check your connection.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Any picture (Blob or canvas) as a small JPEG data URL, which is all the AI needs. */
export async function smallJpeg(source, max = 768) {
  const img = source instanceof Blob ? await createImageBitmap(source) : source;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#26262b'; // see-through pictures would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close?.();
  return canvas.toDataURL('image/jpeg', 0.85);
}
