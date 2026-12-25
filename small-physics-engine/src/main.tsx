import {createRoot} from 'react-dom/client';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import App from './App.tsx';
import './index.css';

// The collision-mesh step uses the simplifier synchronously
MeshoptSimplifier.ready.finally(() => createRoot(document.getElementById('root')!).render(<App />));
