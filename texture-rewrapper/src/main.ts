import './index.css';
import { initTextureRewrapper } from './tools/texture-rewrapper/main.ts';

const mountNode = document.getElementById('app');
if (mountNode) {
  initTextureRewrapper(mountNode);
}
