import './vectorforge.css';
import studioWorkbenchCssUrl from '../../styles/studio-workbench.css?url';
import { mountVectorForge } from './vectorforge.js';

function injectStylesheet(href) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
  return link;
}

/**
 * AssetBench tool entry point for VectorForge (/image-to-vector).
 */
export function mount(container) {
  const workbenchLink = injectStylesheet(studioWorkbenchCssUrl);
  const dispose = mountVectorForge(container);
  return () => {
    dispose?.();
    workbenchLink.remove();
  };
}
