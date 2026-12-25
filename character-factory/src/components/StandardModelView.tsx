import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Box,
  ClipboardPaste,
  Download,
  FileArchive,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type { StandardModelCategory, StandardModelProject } from '../factory/types';
import { buildProceduralStandardModel } from '../factory/generation/characterBuilder';
import {
  buildStandardModelZip,
  exportObjectToFbxAscii,
  exportObjectToGlb,
  triggerBlobDownload,
} from '../factory/export/zipPackager';
import { GenerateButton } from './GenerateButton';

interface StandardModelViewProps {
  models: StandardModelProject[];
  onModelCreated: (model: StandardModelProject) => void;
  onModelUpdated: (model: StandardModelProject) => void;
  onModelDeleted: (id: string) => void;
}

const CATEGORIES: StandardModelCategory[] = [
  'Prop',
  'Building',
  'Furniture',
  'Weapon',
  'Rock',
  'Tree',
  'Vehicle',
  'Scenery',
];

const isSoftwareWebGL = (() => {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

export const StandardModelView: React.FC<StandardModelViewProps> = ({
  models,
  onModelCreated,
  onModelUpdated,
  onModelDeleted,
}) => {
  const [selectedId, setSelectedId] = useState<string>(models[0]?.id || '');
  const activeModel = models.find((m) => m.id === selectedId) || models[0];

  const [inputMethod, setInputMethod] = useState<'text' | 'image'>('text');
  const [category, setCategory] = useState<StandardModelCategory>('Prop');
  const [prompt, setPrompt] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [remesh, setRemesh] = useState(true);
  const [polyReduce, setPolyReduce] = useState(true);
  const [texOpt, setTexOpt] = useState(true);
  const [targetPoly, setTargetPoly] = useState(4000);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const propGroupRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  // Mount Three.js prop viewport
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#11100e');
    sceneRef.current = scene;

    const w = el.clientWidth || 600;
    const h = el.clientHeight || 460;
    const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 50);
    camera.position.set(2.2, 1.8, 2.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareWebGL });
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareWebGL ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight('#f6efe3', '#1c1914', 0.95));
    const key = new THREE.DirectionalLight('#fff2db', 2.0);
    key.position.set(3, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#f5b834', 1.4);
    rim.position.set(-3, 2.5, -3);
    scene.add(rim);

    // Subtle golden ring stage
    const ringGeo = new THREE.TorusGeometry(1.1, 0.014, 10, 64);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#f5b834' });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.72, 0);
    controls.enableDamping = !isSoftwareWebGL;
    controls.update();
    controlsRef.current = controls;

    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        const nw = Math.max(100, e.contentRect.width);
        const nh = Math.max(100, e.contentRect.height);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    ro.observe(el);

    let frameId = 0;
    let disposed = false;

    const renderLoop = () => {
      if (disposed) return;
      if (propGroupRef.current && !isSoftwareWebGL) {
        propGroupRef.current.rotation.y += 0.004;
      }
      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareWebGL) {
        frameId = window.setTimeout(renderLoop, 140);
      } else {
        frameId = requestAnimationFrame(renderLoop);
      }
    };
    renderLoop();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, []);

  // Swap prop model on selection or option change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !activeModel) return;

    const built = buildProceduralStandardModel(
      activeModel.category,
      activeModel.seed,
      activeModel.options.polygonReduction,
    );
    scene.add(built.root);
    propGroupRef.current = built.root;

    return () => {
      scene.remove(built.root);
      built.dispose();
      if (propGroupRef.current === built.root) propGroupRef.current = null;
    };
  }, [activeModel?.id, activeModel?.category, activeModel?.seed, activeModel?.options.polygonReduction]);

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImagePreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handlePasteClipboard = async () => {
    setError(null);
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      setError('Press Ctrl+V (or ⌘V) anywhere to paste an image from your clipboard.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => ['image/png', 'image/jpeg', 'image/webp'].includes(t));
        if (imgType) {
          const blob = await item.getType(imgType);
          const file = new File([blob], 'pasted-prop.png', { type: imgType });
          setInputMethod('image');
          handleImagePick(file);
          return;
        }
      }
      setError('No image found in clipboard. Copy an image first or press Ctrl+V.');
    } catch {
      setError('Press Ctrl+V (or ⌘V) anywhere here to paste your copied image.');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setInputMethod('image');
            handleImagePick(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleGenerate = async () => {
    setError(null);
    if (inputMethod === 'text' && prompt.trim().length < 3) {
      setError('Enter a brief description of the 3D asset (e.g., medieval oak barrel, fantasy watchtower).');
      return;
    }
    if (inputMethod === 'image' && !imagePreview) {
      setError('Upload a reference image first.');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/standard-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          inputMethod,
          prompt: prompt.trim() || `${category} studio game prop`,
          sourceImageDataUrl: imagePreview || undefined,
          options: {
            remesh,
            polygonReduction: polyReduce,
            textureOptimisation: texOpt,
            targetPolyCount: targetPoly,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      onModelCreated(data.model);
      setSelectedId(data.model.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to generate model.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleOption = async (key: 'remesh' | 'polygonReduction' | 'textureOptimisation', value: boolean) => {
    if (!activeModel) return;
    const nextOptions = { ...activeModel.options, [key]: value };
    const nextStats = {
      triangles: nextOptions.polygonReduction ? Math.min(nextOptions.targetPolyCount, 3620) : 9620,
      vertices: nextOptions.polygonReduction ? 1940 : 5110,
      textureRes: nextOptions.textureOptimisation ? '1024x1024' : '2048x2048',
    };
    const res = await fetch(`/api/standard-models/${encodeURIComponent(activeModel.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ options: nextOptions, stats: nextStats }),
    });
    if (res.ok) {
      const data = await res.json();
      onModelUpdated(data.model);
    }
  };

  const handleExportGlb = async () => {
    if (!activeModel || !propGroupRef.current) return;
    const buf = await exportObjectToGlb(propGroupRef.current);
    triggerBlobDownload(new Blob([buf], { type: 'model/gltf-binary' }), `${activeModel.name}.glb`);
  };

  const handleExportFbx = () => {
    if (!activeModel || !propGroupRef.current) return;
    const fbx = exportObjectToFbxAscii(propGroupRef.current, activeModel.name, []);
    triggerBlobDownload(new Blob([fbx], { type: 'text/plain' }), `${activeModel.name}.fbx`);
  };

  const handleExportZip = async () => {
    if (!activeModel || !propGroupRef.current) return;
    const { blob, filename } = await buildStandardModelZip(activeModel, propGroupRef.current);
    triggerBlobDownload(blob, filename);
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/standard-models/${encodeURIComponent(id)}`, { method: 'DELETE' });
    onModelDeleted(id);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Panel: Standard Model Generator */}
      <div className="lg:col-span-3 ab-panel rounded-[22px] p-4 flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <Box className="w-4 h-4 text-amber-400" /> Standard 3D Asset
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Props, buildings, furniture, weapons, trees, vehicles &amp; scenery — no rigging required.
          </p>
        </div>

        {/* Input selector */}
        <div className="grid grid-cols-2 p-1 rounded-full bg-[#11100e] border border-white/10">
          <button
            type="button"
            onClick={() => setInputMethod('text')}
            className={`py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              inputMethod === 'text' ? 'ab-amber-btn' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Type className="w-3.5 h-3.5" /> Text
          </button>
          <button
            type="button"
            onClick={() => setInputMethod('image')}
            className={`py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              inputMethod === 'image' ? 'ab-amber-btn' : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" /> Image
          </button>
        </div>

        {/* Category pills */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-stone-300">Asset Category</label>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-amber-400/20 border border-amber-400/70 text-amber-200'
                    : 'bg-[#12110f] border border-white/10 text-stone-400 hover:text-stone-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {inputMethod === 'text' ? (
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder="Describe your 3D prop, building, weapon, or environment asset…"
            className="w-full rounded-2xl bg-[#11100e] border border-white/12 px-3.5 py-2.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70 resize-none"
          />
        ) : (
          <div className="space-y-2">
            <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-[#11100e] p-4 text-center cursor-pointer hover:border-amber-400/50 transition-colors">
              {imagePreview ? (
                <img src={imagePreview} alt="Reference upload" className="max-h-28 rounded-lg object-contain" />
              ) : (
                <>
                  <Upload className="w-6 h-6 text-stone-400 mb-1.5" />
                  <span className="text-xs text-stone-300">Drop, browse, or paste (Ctrl+V)</span>
                  <span className="text-[11px] text-stone-500 mt-0.5">PNG, JPG, or WEBP</span>
                </>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleImagePick(e.target.files?.[0])}
              />
            </label>
            <button
              type="button"
              onClick={handlePasteClipboard}
              className="w-full py-1.5 rounded-full bg-amber-400/14 border border-amber-400/45 hover:bg-amber-400/24 text-xs font-semibold text-amber-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Image from Clipboard</span>
            </button>
          </div>
        )}

        {/* Default generation optimisation switches */}
        <div className="space-y-2 text-xs text-stone-300">
          <label className="flex items-center justify-between cursor-pointer">
            <span>Auto Remesh</span>
            <input type="checkbox" checked={remesh} onChange={(e) => setRemesh(e.target.checked)} className="accent-amber-400" />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Polygon Reduction</span>
            <input type="checkbox" checked={polyReduce} onChange={(e) => setPolyReduce(e.target.checked)} className="accent-amber-400" />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Texture Optimisation</span>
            <input type="checkbox" checked={texOpt} onChange={(e) => setTexOpt(e.target.checked)} className="accent-amber-400" />
          </label>
          <div className="pt-1">
            <div className="flex justify-between text-[11px] text-stone-400 mb-1">
              <span>Target Triangles</span>
              <span className="font-mono-tabular text-amber-300">{targetPoly.toLocaleString()}</span>
            </div>
            <input
              type="range"
              min={1500}
              max={15000}
              step={500}
              value={targetPoly}
              onChange={(e) => setTargetPoly(Number(e.target.value))}
              className="ab-slider w-full"
            />
          </div>
        </div>

        {error && <p className="text-xs text-red-300">{error}</p>}

        <div className="mt-auto pt-1">
          <GenerateButton
            title="GENERATE"
            subtitle={`STANDARD ${category.toUpperCase()} MODEL`}
            isLoading={isGenerating}
            disabled={isGenerating}
            onClick={handleGenerate}
          />
        </div>
      </div>

      {/* Centre Panel: 3D Prop Viewport */}
      <div className="lg:col-span-6 relative rounded-[22px] overflow-hidden border border-amber-300/20 bg-[#11100e] min-h-[460px] flex flex-col">
        <div className="absolute top-3.5 left-3.5 right-3.5 z-10 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto px-3 py-1.5 rounded-full bg-[#191815]/90 border border-amber-300/25 text-xs font-medium text-amber-100">
            {activeModel ? `${activeModel.name} · ${activeModel.category}` : 'Standard 3D Viewport'}
          </div>
          <button
            type="button"
            onClick={() => {
              cameraRef.current?.position.set(2.2, 1.8, 2.8);
              controlsRef.current?.target.set(0, 0.72, 0);
              controlsRef.current?.update();
            }}
            className="pointer-events-auto w-8 h-8 rounded-full bg-[#191815]/90 border border-white/15 flex items-center justify-center text-stone-200 hover:border-amber-400/60 cursor-pointer"
            aria-label="Reset prop camera"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div ref={canvasRef} className="w-full flex-1 cursor-grab active:cursor-grabbing" />

        {activeModel && (
          <div className="px-4 py-2.5 bg-[#151412]/95 border-t border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
            <span className="truncate max-w-[340px]">{activeModel.prompt}</span>
            <span className="font-mono-tabular text-stone-200">
              {activeModel.stats.triangles.toLocaleString()} tris · {activeModel.stats.textureRes}
            </span>
          </div>
        )}
      </div>

      {/* Right Panel: Optimiser & Exports + Saved Models */}
      <div className="lg:col-span-3 ab-panel rounded-[22px] p-4 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-400" /> Optimisation &amp; Export
        </h3>

        {activeModel && (
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/8 cursor-pointer">
              <span className="text-stone-200">Remesh Topology</span>
              <input
                type="checkbox"
                checked={activeModel.options.remesh}
                onChange={(e) => handleToggleOption('remesh', e.target.checked)}
                className="accent-amber-400"
              />
            </label>
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/8 cursor-pointer">
              <span className="text-stone-200">Polygon Reduction</span>
              <input
                type="checkbox"
                checked={activeModel.options.polygonReduction}
                onChange={(e) => handleToggleOption('polygonReduction', e.target.checked)}
                className="accent-amber-400"
              />
            </label>
            <label className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/8 cursor-pointer">
              <span className="text-stone-200">Texture Optimisation</span>
              <input
                type="checkbox"
                checked={activeModel.options.textureOptimisation}
                onChange={(e) => handleToggleOption('textureOptimisation', e.target.checked)}
                className="accent-amber-400"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={handleExportGlb}
                className="py-2.5 rounded-full bg-[#22201c] border border-amber-300/30 text-xs font-medium text-amber-100 hover:border-amber-400 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> GLB
              </button>
              <button
                type="button"
                onClick={handleExportFbx}
                className="py-2.5 rounded-full bg-[#22201c] border border-amber-300/30 text-xs font-medium text-amber-100 hover:border-amber-400 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> FBX
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportZip}
              className="ab-amber-btn w-full py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" /> Download Package ZIP
            </button>
          </div>
        )}

        <div className="pt-2 border-t border-white/10 flex-1 flex flex-col min-h-0">
          <div className="text-xs font-medium text-stone-300 mb-2 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" /> Saved Models ({models.length})
          </div>
          <div className="space-y-1.5 overflow-y-auto max-h-48">
            {models.map((m) => (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors ${
                  m.id === activeModel?.id
                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-100'
                    : 'bg-black/25 border-white/8 text-stone-300 hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className="text-left truncate flex-1 cursor-pointer"
                >
                  <div className="font-medium truncate">{m.name}</div>
                  <div className="text-[11px] text-stone-400">{m.category}</div>
                </button>
                {models.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="text-stone-500 hover:text-red-400 p-1 cursor-pointer"
                    aria-label={`Delete ${m.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
