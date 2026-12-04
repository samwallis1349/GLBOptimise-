import { LoadedAsset, SamplePresetMeta } from '../types/cutout';

export const SAMPLE_PRESETS: SamplePresetMeta[] = [
  {
    id: 'merch-patches',
    name: 'Merch Patch Pack',
    subtitle: '4 apparel badges · Warm paper backdrop',
    isPixelArt: false,
    recommendedSliceMode: 'auto-islands',
    recommendedMergeGap: 14,
  },
  {
    id: 'knight-run',
    name: 'Pixel Runner Sheet',
    subtitle: '6-frame run cycle · Chroma green backdrop',
    isPixelArt: true,
    recommendedSliceMode: 'grid',
    recommendedCols: 6,
    recommendedRows: 1,
    recommendedMergeGap: 4,
  },
  {
    id: 'drone-hover',
    name: 'Mecha Drone Cycle',
    subtitle: '4-frame hover loop · Dark slate backdrop',
    isPixelArt: false,
    recommendedSliceMode: 'grid',
    recommendedCols: 4,
    recommendedRows: 1,
    recommendedMergeGap: 8,
  },
  {
    id: 'varsity-crest',
    name: 'Studio Crest Graphic',
    subtitle: 'Single merch print · Solid studio backdrop',
    isPixelArt: false,
    recommendedSliceMode: 'single',
    recommendedMergeGap: 24,
  },
];

/**
 * Sample 1: 2x2 Merch Patch Pack (4 apparel graphics on a solid warm paper background)
 */
function buildMerchPatchesCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;

  // Solid off-white studio paper background
  ctx.fillStyle = '#F0EDE6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Badge 1 (Top-Left): Alpine Club Circular Patch
  ctx.save();
  ctx.translate(196, 196);
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.fillStyle = '#18222F';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#E06D3B';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 110, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#F7F4EC';
  ctx.stroke();

  // Sun disc
  ctx.beginPath();
  ctx.arc(34, -36, 26, 0, Math.PI * 2);
  ctx.fillStyle = '#F0A848';
  ctx.fill();

  // Mountains
  ctx.beginPath();
  ctx.moveTo(-88, 36);
  ctx.lineTo(-26, -42);
  ctx.lineTo(18, 12);
  ctx.lineTo(50, -24);
  ctx.lineTo(90, 36);
  ctx.closePath();
  ctx.fillStyle = '#F7F4EC';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-26, -42);
  ctx.lineTo(-4, -14);
  ctx.lineTo(-24, -4);
  ctx.lineTo(-40, -18);
  ctx.closePath();
  ctx.fillStyle = '#36587A';
  ctx.fill();

  // Banner bar
  ctx.fillStyle = '#E06D3B';
  ctx.fillRect(-76, 36, 152, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NORTH RIDGE', 0, 50);
  ctx.restore();

  // Badge 2 (Top-Right): Vinyl Sound Lab Emblem
  ctx.save();
  ctx.translate(572, 196);
  ctx.beginPath();
  ctx.arc(0, 0, 124, 0, Math.PI * 2);
  ctx.fillStyle = '#14161A';
  ctx.fill();

  // Vinyl grooves
  for (let r = 98; r >= 54; r -= 11) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Highlight arc
  ctx.beginPath();
  ctx.arc(0, 0, 86, -0.7, 0.3);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Center label
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fillStyle = '#2563EB';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#F7F4EC';
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HI-FI 45', 0, -20);
  ctx.fillText('STEREO', 0, 29);
  ctx.restore();

  // Badge 3 (Bottom-Left): Botanical Roastery Shield
  ctx.save();
  ctx.translate(196, 572);
  ctx.beginPath();
  ctx.moveTo(-104, -104);
  ctx.lineTo(104, -104);
  ctx.lineTo(104, 18);
  ctx.quadraticCurveTo(104, 102, 0, 130);
  ctx.quadraticCurveTo(-104, 102, -104, 18);
  ctx.closePath();
  ctx.fillStyle = '#1F3A2E';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#D9B66B';
  ctx.stroke();

  // Leaf icon inside shield
  ctx.fillStyle = '#D9B66B';
  ctx.beginPath();
  ctx.ellipse(-18, -14, 24, 48, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#53A87E';
  ctx.beginPath();
  ctx.ellipse(22, -8, 22, 44, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1F3A2E';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 42);
  ctx.lineTo(0, -48);
  ctx.stroke();

  ctx.fillStyle = '#F8F6EE';
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BOTANICA', 0, 74);
  ctx.restore();

  // Badge 4 (Bottom-Right): Varsity Lightning Pennant
  ctx.save();
  ctx.translate(572, 572);
  ctx.beginPath();
  ctx.roundRect(-122, -88, 244, 176, 26);
  ctx.fillStyle = '#C8372D';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#16181D';
  ctx.stroke();

  // Inner cream border
  ctx.beginPath();
  ctx.roundRect(-104, -70, 208, 140, 16);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#FBF7EC';
  ctx.stroke();

  // Bold bolt emblem
  ctx.beginPath();
  ctx.moveTo(12, -52);
  ctx.lineTo(-34, 8);
  ctx.lineTo(-4, 8);
  ctx.lineTo(-16, 52);
  ctx.lineTo(36, -10);
  ctx.lineTo(4, -10);
  ctx.closePath();
  ctx.fillStyle = '#F7C948';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#16181D';
  ctx.stroke();
  ctx.restore();

  return canvas;
}

/**
 * Sample 2: 6-frame Pixel Art Runner Sprite Sheet on chroma green background
 */
function buildPixelRunnerCanvas(): HTMLCanvasElement {
  const frameW = 96;
  const frameH = 96;
  const frames = 6;
  const canvas = document.createElement('canvas');
  canvas.width = frameW * frames;
  canvas.height = frameH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Chroma green backdrop
  ctx.fillStyle = '#00D26A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const px = 4; // 4x4 logical pixels inside each 96x96 frame (24x24 sprite grid)
  const rect = (fx: number, gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(fx * frameW + gx * px, gy * px, gw * px, gh * px);
  };

  // Run cycle pose parameters
  const poses = [
    { bob: 0, legA: -3, legB: 3, armA: 3, armB: -3, cape: 0 },
    { bob: -1, legA: -1, legB: 1, armA: 1, armB: -1, cape: 1 },
    { bob: -2, legA: 2, legB: -2, armA: -2, armB: 2, cape: 2 },
    { bob: 0, legA: 3, legB: -3, armA: -3, armB: 3, cape: 1 },
    { bob: -1, legA: 1, legB: -1, armA: -1, armB: 1, cape: 0 },
    { bob: -2, legA: -2, legB: 2, armA: 2, armB: -2, cape: -1 },
  ];

  poses.forEach((p, f) => {
    const oy = 3 + p.bob;

    // Flowing red scarf / cape behind character
    rect(f, 4, oy + 7 + Math.max(0, p.cape), 5, 3, '#D63838');
    rect(f, 2, oy + 8 + p.cape, 3, 2, '#A82323');

    // Back arm
    rect(f, 11 + p.armB, oy + 8, 2, 4, '#4B5563');

    // Back leg
    rect(f, 11 + p.legB, oy + 14, 2, 4, '#2D3748');
    rect(f, 11 + p.legB, oy + 17, 3, 2, '#1A202C');

    // Helmet & visor
    rect(f, 8, oy + 1, 8, 6, '#334155');
    rect(f, 9, oy, 6, 1, '#475569');
    rect(f, 12, oy + 2, 4, 3, '#38BDF8'); // glowing blue visor
    rect(f, 14, oy + 2, 1, 1, '#E0F2FE'); // visor specular

    // Plume crest
    rect(f, 9, oy - 2, 4, 2, '#E04848');

    // Torso armor
    rect(f, 8, oy + 7, 7, 7, '#64748B');
    rect(f, 9, oy + 8, 5, 5, '#94A3B8');
    rect(f, 11, oy + 9, 2, 2, '#F59E0B'); // chest emblem
    rect(f, 8, oy + 12, 7, 2, '#1E293B'); // belt

    // Front leg
    rect(f, 10 + p.legA, oy + 14, 3, 4, '#475569');
    rect(f, 10 + p.legA, oy + 17, 4, 2, '#1E293B');

    // Front arm + shield edge
    rect(f, 10 + p.armA, oy + 8, 3, 4, '#CBD5E1');
    rect(f, 12 + p.armA, oy + 9, 2, 3, '#E04848');
  });

  return canvas;
}

/**
 * Sample 3: 4-frame Mecha Drone Hover Cycle on dark charcoal backdrop
 */
function buildDroneHoverCanvas(): HTMLCanvasElement {
  const frameW = 160;
  const frameH = 160;
  const frames = 4;
  const canvas = document.createElement('canvas');
  canvas.width = frameW * frames;
  canvas.height = frameH;
  const ctx = canvas.getContext('2d')!;

  // Dark studio backdrop
  ctx.fillStyle = '#1A1F2C';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const offsets = [0, -8, -12, -6];
  const flameH = [18, 28, 22, 14];

  for (let i = 0; i < frames; i++) {
    const cx = i * frameW + frameW / 2;
    const cy = frameH / 2 + offsets[i];

    ctx.save();
    ctx.translate(cx, cy);

    // Thruster flame
    const fh = flameH[i];
    ctx.beginPath();
    ctx.moveTo(-14, 32);
    ctx.lineTo(0, 32 + fh);
    ctx.lineTo(14, 32);
    ctx.closePath();
    ctx.fillStyle = '#F97316';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-7, 32);
    ctx.lineTo(0, 32 + fh * 0.6);
    ctx.lineTo(7, 32);
    ctx.closePath();
    ctx.fillStyle = '#FEF08A';
    ctx.fill();

    // Side stabilizers
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.roundRect(-52, -8, 16, 28, 6);
    ctx.roundRect(36, -8, 16, 28, 6);
    ctx.fill();

    // Antenna
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, -52);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -54, 5, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#38BDF8' : '#7DD3FC';
    ctx.fill();

    // Main spherical chassis
    ctx.beginPath();
    ctx.roundRect(-38, -34, 76, 66, 28);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#64748B';
    ctx.stroke();

    // Visor screen
    ctx.beginPath();
    ctx.roundRect(-26, -16, 52, 24, 12);
    ctx.fillStyle = '#0F172A';
    ctx.fill();

    // Glowing optical eyes
    ctx.fillStyle = '#38BDF8';
    const eyeShift = i === 1 ? 2 : i === 3 ? -2 : 0;
    ctx.beginPath();
    ctx.arc(-10 + eyeShift, -4, 6, 0, Math.PI * 2);
    ctx.arc(10 + eyeShift, -4, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-12 + eyeShift, -6, 2, 0, Math.PI * 2);
    ctx.arc(8 + eyeShift, -6, 2, 0, Math.PI * 2);
    ctx.fill();

    // Lower thruster nozzle
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.roundRect(-18, 24, 36, 10, 4);
    ctx.fill();

    ctx.restore();
  }

  return canvas;
}

/**
 * Sample 4: Single high-res Studio Crest Graphic for single cutout merch print prep
 */
function buildVarsityCrestCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Clean pastel studio blue-gray backdrop
  ctx.fillStyle = '#E6ECF2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(320, 320);

  // Outer crest shape
  ctx.beginPath();
  ctx.arc(0, 0, 224, 0, Math.PI * 2);
  ctx.fillStyle = '#141820';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 206, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#E5B85B';
  ctx.stroke();

  // Inner circle
  ctx.beginPath();
  ctx.arc(0, 0, 146, 0, Math.PI * 2);
  ctx.fillStyle = '#2563EB';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Geometric monogram "AC"
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 112px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AC', 0, 6);

  // Top & Bottom typographic labels
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('MERCH STUDIO', 0, -172);
  ctx.fillStyle = '#E5B85B';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('EST. 2026', 0, 174);

  // Left & right star marks
  const drawStar = (sx: number, sy: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const px = sx + Math.cos(a) * rad;
      const py = sy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#E5B85B';
    ctx.fill();
  };
  drawStar(-175, 0, 12);
  drawStar(175, 0, 12);

  ctx.restore();
  return canvas;
}

export function loadSamplePreset(presetId: string): LoadedAsset {
  const meta = SAMPLE_PRESETS.find((p) => p.id === presetId) ?? SAMPLE_PRESETS[0];
  let canvas: HTMLCanvasElement;

  switch (meta.id) {
    case 'knight-run':
      canvas = buildPixelRunnerCanvas();
      break;
    case 'drone-hover':
      canvas = buildDroneHoverCanvas();
      break;
    case 'varsity-crest':
      canvas = buildVarsityCrestCanvas();
      break;
    case 'merch-patches':
    default:
      canvas = buildMerchPatchesCanvas();
      break;
  }

  const ctx = canvas.getContext('2d')!;
  const sourceImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  return {
    id: `${meta.id}-${Date.now()}`,
    name: `${meta.name.toLowerCase().replace(/\s+/g, '_')}.png`,
    width: canvas.width,
    height: canvas.height,
    sourceCanvas: canvas,
    sourceImageData,
    isPixelArt: meta.isPixelArt,
  };
}

export function loadImageFileToAsset(file: File): Promise<LoadedAsset> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        // Clamp extremely huge images (> 4096px) to keep local browser memory fast & responsive
        const maxDim = 4096;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const sourceImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        resolve({
          id: `upload-${Date.now()}`,
          name: file.name || 'uploaded_sheet.png',
          width: canvas.width,
          height: canvas.height,
          sourceCanvas: canvas,
          sourceImageData,
          isPixelArt: w <= 512 && h <= 512,
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}
