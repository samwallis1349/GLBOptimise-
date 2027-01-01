import { computeSkin, type SkinInput } from './skinning';

self.onmessage = (e: MessageEvent<SkinInput>) => {
  try {
    let last = 0;
    const result = computeSkin(e.data, (f) => {
      if (f - last > 0.02 || f === 1) self.postMessage({ progress: (last = f) });
    });
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
