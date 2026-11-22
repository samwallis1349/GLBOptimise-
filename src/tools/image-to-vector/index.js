import './vectorforge.css';
import { mountVectorForge } from './vectorforge.js';
import '../../shared/components/toolIdentity.css';
import { toolStrip } from '../../shared/components/ToolIdentity.js';

/**
 * AssetBench tool entry point for VectorForge (/image-to-vector).
 */
export function mount(container) {
  const dispose = mountVectorForge(container);
  // 22 Nov: the standard name strip first, then the app, in the content column.
  const app = container.querySelector('.vf-app');
  app?.classList.add('tool-column');
  app?.prepend(toolStrip('image-to-vector'));
  return dispose;
}

