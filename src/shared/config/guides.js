/**
 * Technical guides for Asset Bench (/guides and /guides/<slug>).
 * Every figure, workflow and tool link here reflects what Asset Bench's
 * browser tools and Cloud API actually do — no invented benchmarks or claims.
 */

export const GUIDES = [
  {
    slug: 'auto-optimise-3d-models-for-web-mobile-vr',
    title: 'How to auto-optimise any 3D model for Web, Mobile, VR & AR in one click',
    description:
      'Use AI Model Optimiser in your browser to inspect what makes a GLB, FBX, OBJ or STL heavy, run goal-seeking geometry/texture/animation passes with 6-angle quality rollback, and export LOD0–LOD2 packs.',
    category: 'Optimisation · New',
    readTime: '6 min read',
    updated: '14 December 2026',
    image: '/thumbnails/ai-game-ready-optimiser.webp',
    imageAlt: 'AI Model Optimiser transforming a dense wireframe BenchBot into a clean game-ready PBR model',
    gallery: [
      { src: '/thumbnails/optimise-glb.webp', caption: 'Pair one-click auto-optimisation with fine-grained GLB compression and KTX2 texture encoding.' },
      { src: '/thumbnails/mobile-ready-checker.webp', caption: 'Verify final triangle, VRAM and draw-call budgets across mobile, Quest VR and web targets.' },
    ],
    summary:
      'Instead of guessing polygon ratios and texture sizes across four separate tools, AI Model Optimiser analyses your file-size breakdown, runs each optimisation pass in cheapest-quality-loss order, checks the silhouette from 6 angles after every step, and rolls back any pass that hurts quality.',
    tools: ['ai-game-ready-optimiser', 'optimise-glb', 'mobile-ready-checker', 'generate-lods', 'ktx2-texture-encoder'],
    sections: [
      {
        heading: 'Pick a target budget before touching geometry',
        paragraphs: [
          'Every real-time platform has different bottlenecks. A 48 MB character with nine 4K textures stalls mobile Safari before the GPU even renders a single frame, whereas a desktop Steam prop can afford higher triangle counts as long as materials and draw calls stay tidy.',
          'Open AI Model Optimiser (/ai-game-ready-optimiser) and drop any GLB, glTF (+ZIP), FBX, OBJ or STL directly onto the viewport. Everything runs 100% locally in your browser — your 3D files never leave your device.',
        ],
        table: {
          headers: ['Target Preset', 'File Size', 'Triangles', 'Max Texture', 'Best For'],
          rows: [
            ['Web', '≤ 10 MB', '≤ 100k', '2K (2048 px)', 'Three.js, Babylon.js, PlayCanvas & web configurators'],
            ['Mobile Game', '≤ 5 MB', '≤ 50k', '1K (1024 px)', 'iOS & Android Unity / Godot games'],
            ['VR / Quest', '≤ 8 MB', '≤ 75k', '1K–2K + LODs', 'Meta Quest standalone VR & WebXR'],
            ['Desktop / Steam', '≤ 50 MB', '≤ 300k', '4K (4096 px)', 'PC & console hero assets with clean LOD chains'],
            ['AR (iOS / Android)', '≤ 8 MB', '≤ 100k', '2K (2048 px)', 'Android Scene Viewer & USDZ conversion for Quick Look'],
          ],
        },
      },
      {
        heading: 'Cheapest-quality-loss pipeline with automatic rollback',
        paragraphs: [
          'The optimiser never starts by aggressively decimating your mesh. It inspects the "What makes it big" breakdown first and executes passes in order of lowest visual impact: cleaning duplicate materials and unused nodes, pruning redundant animation keyframes, scaling oversized textures, compacting vertex buffers, and only reducing polygons when the triangle or file-size budget is still exceeded.',
          'After each step, the built-in 6-angle visual guard renders the candidate offscreen from six directions and compares silhouette and surface fidelity against the original. If the quality score drops below your threshold (default 92 / 100) or bounding-box drift exceeds 1%, that pass is automatically rolled back and retried gently.',
        ],
        bullets: [
          'Keep rig & animations ticked to preserve skeletons, skin weights and clips while trimming bloated keyframes.',
          'Need untouched hero topology on a specific pass? Click "Lock off" on any step in the timeline and hit Re-run.',
          'Click "Undo last step" at any time to step back through the optimisation history.',
        ],
      },
      {
        heading: 'Compare side by side and export GLB, LOD0–LOD2 & audit reports',
        paragraphs: [
          'Once the pipeline completes, orbit the synced Before/After 3D comparison (in Textured or Wireframe mode) and check every Pass/Over row in the metrics table — file size, triangles, textures, VRAM, draw calls, animations, UV bounds and skin weights.',
          'Download the finished optimised GLB, grab a ready-to-import LOD0–LOD2 ZIP pack, or export the HTML + JSON quality report for your studio pipeline. With the 7-day pass, you can also batch-optimise an entire folder of models in one go.',
        ],
      },
    ],
  },
  {
    slug: 'quad-retopology-for-ai-and-sculpted-3d-models',
    title: 'Automatic quad retopology for AI & sculpted 3D models',
    description:
      'Turn dense triangulated Tripo, Meshy and ZBrush meshes into clean quad-dominant topology with Auto Retopology in your browser, ready for clean shading, UV unwrapping and rigging.',
    category: 'Retopology · New',
    readTime: '6 min read',
    updated: '6 December 2026',
    image: '/thumbnails/retopolab.webp',
    imageAlt: 'Auto Retopology automatic quad retopology turning a dense mesh into clean quads',
    gallery: [
      { src: '/thumbnails/reduce-polys.webp', caption: 'Pair quad retopology with controlled polygon budgets for mobile, web and desktop games.' },
      { src: '/thumbnails/3d-model-viewer.webp', caption: 'Inspect edge flow, shading and triangle counts right in the browser before exporting.' },
    ],
    summary:
      'AI generators and digital sculpts produce messy, uneven triangle soups that pinch when deformed and waste polygons on flat areas. Auto Retopology rebuilds clean quad flow directly in the browser.',
    tools: ['retopolab', 'reduce-polys', 'optimise-glb', '3d-model-viewer', 'mobile-ready-checker'],
    sections: [
      {
        heading: 'Why raw AI & sculpted meshes need quad retopology',
        paragraphs: [
          'Models exported from Tripo, Meshy, photogrammetry scans or sculpting packages typically arrive as irregular triangle soups — 100,000 to 500,000 tiny slivers packed unevenly across the surface. Even after simple decimation, long thin triangles cause shading artefacts under specular PBR lighting and crease awkwardly when a character bends its elbows, knees or shoulders.',
          'Quad-dominant retopology redistributes polygons into clean edge loops that follow surface curvature and silhouette lines. The result shades cleanly, unwraps into tidy UV islands, subdivides predictably, and deforms smoothly when skinned to a skeleton.',
        ],
        table: {
          headers: ['Asset Type', 'Recommended Quad Target', 'Why It Works'],
          rows: [
            ['Web & Mobile Prop', '1,500 – 4,000 quads', 'Clean silhouettes with tiny download size and fast GPU skinning'],
            ['Hero Weapon / Vehicle', '4,000 – 12,000 quads', 'Holds bevels and curved highlights cleanly at close-up distances'],
            ['Game Character Body', '8,000 – 20,000 quads', 'Enough joint loops for shoulders, knees and hips without blowing VR budgets'],
            ['Desktop / Cutscene Asset', '20,000 – 45,000 quads', 'Crisp close-up curvature ready for normal baking and LOD generation'],
          ],
        },
      },
      {
        heading: 'Step 1: Drop your GLB, FBX or OBJ into Auto Retopology',
        paragraphs: [
          'Open Auto Retopology (/retopolab) and drop in your dense GLB, glTF, FBX or OBJ file. Everything runs locally on your device — no cloud queue and no uploads. Switch on the wireframe overlay to see where the source mesh is wasting triangles.',
          'Choose a target quad budget that matches your game platform rather than keeping arbitrary detail. Most AI-generated props look virtually identical at 4,000–8,000 clean quads compared to 150,000 raw triangles once textures are applied.',
        ],
      },
      {
        heading: 'Step 2: Check curvature flow and preserve sharp creases',
        paragraphs: [
          'Preview the retopologised quad mesh with smooth shading and wireframe toggled on. Check silhouette-critical areas — faces, hands, armour rims, blades and mechanical chamfers — to confirm edge loops follow the natural form without collapsing narrow details.',
        ],
        bullets: [
          'Hard-surface props & armour: keep crease preservation high so flat panels stay crisp.',
          'Organic creatures & characters: aim for even quad density around limbs and torso so rigging weights blend smoothly.',
          'Need multiple distance tiers? Run the clean output through Generate LODs (/generate-lods) afterwards.',
        ],
      },
      {
        heading: 'Step 3: Optimise and verify in 3D Model Viewer',
        paragraphs: [
          'Export your retopologised GLB from Auto Retopology, then run a final pass through GLB Compressor (/optimise-glb) to downscale textures and apply Meshopt or Draco compression. Drop the finished file into 3D Model Viewer (/glb-viewer) or Mobile Poly Budget Checker (/mobile-ready-checker) to confirm triangle count, draw calls and decoded texture VRAM before dropping it into Unity, Unreal, Godot or Three.js.',
        ],
      },
    ],
  },
  {
    slug: 'merge-arrange-animate-multiple-glb-models',
    title: 'How to merge, arrange & animate multiple 3D models into one GLB',
    description:
      'Combine separate GLB, glTF, FBX and OBJ assets onto a single scene, snap pivots and scales, layer animations and export one clean game-ready GLB with 3D Model Merger.',
    category: 'Scene Building · Popular',
    readTime: '6 min read',
    updated: '6 December 2026',
    image: '/thumbnails/glb-builder.webp',
    imageAlt: '3D Model Merger arranging and merging multiple 3D assets into one GLB',
    gallery: [
      { src: '/thumbnails/3d-model-viewer.webp', caption: 'Inspect the combined scene hierarchy, triangles and clips in 3D Model Viewer.' },
      { src: '/thumbnails/optimise-glb.webp', caption: 'Compress the merged GLB with Meshopt/Draco and WebP textures for instant web loading.' },
    ],
    summary:
      'Instead of round-tripping through Blender just to combine props, kitbash modular buildings or package multiple meshes with animations into one file, 3D Model Merger lets you stage and export directly in the browser.',
    tools: ['glb-builder', 'convert-files', 'optimise-glb', '3d-model-viewer', 'model-splitter'],
    sections: [
      {
        heading: 'When merging multiple 3D assets into one GLB saves hours',
        paragraphs: [
          'Game scenes, web configurators and marketplace packs often start as separate downloads: a base tower, a separate lantern, a hero character, shields, foliage and ground tiles. Loading ten separate GLBs in Three.js or placing them individually across engine scenes adds extra HTTP requests, draw calls and alignment headaches.',
          '3D Model Merger (/glb-builder) gives you a live 3D ground plane where you can drop multiple GLB, glTF, FBX and OBJ models together, position and scale them accurately, attach or preview animations, and export a single unified GLB ready for any engine.',
        ],
      },
      {
        heading: 'Step 1: Drop your assets and normalise scale & floor alignment',
        paragraphs: [
          'Drag two or more GLB, FBX or OBJ files onto the canvas in 3D Model Merger (/glb-builder). Because FBX exports from Maya or Mixamo often arrive in centimetres (100× larger than glTF metres), check each piece against the ground grid and scale or snap its feet to Y = 0.',
          'Use the transform gizmos to translate, rotate and scale each piece relative to the scene origin (0, 0, 0) so your finished diorama, kitbashed prop or character-plus-pedestal drops cleanly onto floors in Unity, Unreal and Godot.',
        ],
        bullets: [
          'Keep the main focal pivot centred on X = 0, Z = 0 with the base resting cleanly at Y = 0.',
          'Check mixed formats: if an older OBJ or FBX needs separate pre-conversion, 3D Model Converter (/convert-files) handles it locally.',
          'Need to extract just one part out of a combined pack first? Use Model Splitter (/model-splitter).',
        ],
      },
      {
        heading: 'Step 2: Combine animations and export one clean GLB',
        paragraphs: [
          'When you include animated or rigged assets alongside static scenery or props, preview the motion right inside the builder viewport before exporting. Once your layout and timing look right, export the unified GLB.',
          'For web or mobile delivery, pass the merged GLB through GLB Compressor (/optimise-glb) to deduplicate shared materials, shrink textures and compress geometry into a single fast-loading file.',
        ],
      },
    ],
  },
  {
    slug: 'turn-photos-and-3d-models-into-colouring-pages',
    title: 'Turning photos, art & 3D models into print-ready colouring pages',
    description:
      'Use Colouring Page Maker to convert photos, game illustrations and 3D GLB/FBX renders into crisp, clean black-and-white colouring pages with both high-res PNG and scalable SVG output.',
    category: '2D & Print · Popular',
    readTime: '5 min read',
    updated: '6 December 2026',
    image: '/thumbnails/line-studio.webp',
    imageAlt: 'Colouring Page Maker turning colourful character art into crisp black-and-white colouring lines',
    gallery: [
      { src: '/thumbnails/image-to-vector.webp', caption: 'Export clean SVG line art that prints razor-sharp at A4, Letter or poster size.' },
      { src: '/thumbnails/thumbnail-maker.webp', caption: 'Render clean front-on stills of 3D models first, then trace them into printable pages.' },
    ],
    summary:
      'Simple edge-detection filters leave noisy grey speckles and broken lines that look terrible when printed. Colouring Page Maker traces smooth, closed black-on-white contours ready for markers, pencils and commercial colouring books.',
    tools: ['line-studio', 'image-to-vector', 'thumbnail-maker', 'alpha-cutout'],
    sections: [
      {
        heading: 'What makes a great printable colouring page',
        paragraphs: [
          'A good colouring page needs three things: bold, unbroken black outlines; pure white fillable regions with zero muddy grey shading; and sensible shape sizes so there are no giant empty black blobs or microscopic speckled clutter.',
          'Colouring Page Maker (/colouring-studio) is built specifically for this. Instead of dumping raw Sobel edge noise onto your image, it simplifies colour regions and traces smooth, balanced line weights that print cleanly on home inkjet printers or KDP/Etsy colouring books.',
        ],
      },
      {
        heading: 'Step 1: Prepare a clean photo, illustration or 3D model render',
        paragraphs: [
          'Drop any PNG, JPG or WebP directly into Colouring Page Maker (/colouring-studio). High-contrast subjects with clear silhouettes — characters, mascots, pets, vehicles, fantasy props and game art — trace most cleanly.',
          'Working from a 3D GLB or FBX character? Either capture a crisp orthographic/front render in 3D Thumbnail Generator (/thumbnail-maker) first, or drop your 3D model straight into the Robot Lair on the Shop page (/shop#vlt-colouring) to generate both a vibrant action-scene poster and a matched print-ready colouring page ZIP.',
        ],
      },
      {
        heading: 'Step 2: Tune line weight & edge smoothness and export PNG + SVG',
        paragraphs: [
          'Adjust line weight and edge accuracy in real time until outer silhouettes feel bold and inner details stay crisp without turning noisy. Thicker lines (1.2–1.6) suit younger kids and felt-tip markers; finer lines (0.8–1.1) suit detailed gaming posters and coloured pencils.',
          'Download both the print-ready white-background PNG (for instant sharing and printing) and the scalable SVG vector (so you can resize to A4, A3 or US Letter with zero pixelation).',
        ],
        bullets: [
          'Always export SVG if you plan to lay out multi-page print books in Affinity, Illustrator or Canva.',
          'Want flat coloured vector layers as well as black-and-white lines? Open the same artwork in Image to SVG Converter (/image-to-vector).',
        ],
      },
    ],
  },
  {
    slug: 'convert-png-and-game-art-to-clean-svg-vectors',
    title: 'Converting PNGs, logos & game art into clean layered SVGs',
    description:
      'Trace raster PNG, JPG and WebP artwork, game UI badges, merch prints and icons into crisp, resolution-independent SVGs locally in the browser with Image to SVG Converter.',
    category: '2D & Vector · New',
    readTime: '5 min read',
    updated: '6 December 2026',
    image: '/thumbnails/image-to-vector.webp',
    imageAlt: 'Image to SVG Converter converting raster PNG art into sharp scalable SVG vector paths',
    gallery: [
      { src: '/thumbnails/alpha-cutout.webp', caption: 'Remove messy backgrounds first with Sprite Sheet Splitter for crisp transparent cutouts.' },
      { src: '/thumbnails/app-icon-generator.webp', caption: 'Feed clean vectors into App Icon Generator for Xcode, Android and game UI packs.' },
    ],
    summary:
      'Raster PNGs blur the moment you scale them onto 4K UIs, store banners or T-shirts. Image to SVG Converter traces clean Bezier paths with controlled colour palettes directly on your device.',
    tools: ['image-to-vector', 'alpha-cutout', 'app-icon-generator', 'line-studio'],
    sections: [
      {
        heading: 'When to convert raster artwork into SVG',
        paragraphs: [
          'AI-generated logos, game icons, faction emblems, stickers and T-shirt graphics almost always arrive as flat PNGs or JPEGs. Scaling them up for high-DPI Retina displays, Steam capsule art or print-on-demand merch reveals jagged edges and compression artefacts.',
          'Image to SVG Converter (/image-to-vector) converts raster art into clean mathematical SVG curves right inside your browser — keeping file sizes tiny and edges razor-sharp at any resolution from a 16 px favicon to a 4-metre banner.',
        ],
      },
      {
        heading: 'Step 1: Clean up backgrounds and choose the right colour count',
        paragraphs: [
          'If your source image has a cluttered or solid box background, strip it cleanly first in Sprite Sheet Splitter (/alpha-cutout) so the tracer focuses only on your subject.',
          'Drop the image into Image to SVG Converter (/image-to-vector) and dial in the palette count to match the style: 2 colours for bold monochrome stamps and icons, 4–8 colours for crisp screen-print posters and emblems, or 12–16 colours for detailed game illustrations.',
        ],
        table: {
          headers: ['Artwork Type', 'Suggested Palette', 'Best Export Use'],
          rows: [
            ['Logos & UI Icons', '2 – 4 colours', 'Web SVG, Xcode XCAssets, crisp game HUDs'],
            ['Screen-Print / Merch Art', '4 – 8 colours', 'T-shirts, stickers, posters, Merch Mockup Generator'],
            ['Stylised Game Badges', '8 – 16 colours', 'High-DPI store graphics & scalable decals'],
          ],
        },
      },
      {
        heading: 'Step 2: Smooth curves and ship across web, apps & merch',
        paragraphs: [
          'Preview the traced SVG side-by-side against the original raster image, zooming in to confirm corners stay sharp without stair-stepping. Export your clean SVG to drop directly into React/HTML, Figma, Illustrator, XCAssets Generator (/xcassets-generator) or Merch Mockup Generator (/merch-studio).',
        ],
      },
    ],
  },
  {
    slug: 'swap-pbr-textures-and-build-3d-variants-in-browser',
    title: 'Swapping PBR texture packs & creating 3D variants in the browser',
    description:
      'Wrap new seamless PBR material sets onto any 3D GLB/FBX model with Texture Rewrapper and pack ORM maps cleanly with Pack PBR.',
    category: 'Materials & PBR · New',
    readTime: '6 min read',
    updated: '6 December 2026',
    image: '/thumbnails/texture-rewrapper.webp',
    imageAlt: 'Texture Rewrapper wrapping seamless PBR materials onto a 3D helmet model',
    gallery: [
      { src: '/thumbnails/variant-forge.webp', caption: 'Generate faction skins, elemental recolours and material variants in minutes.' },
      { src: '/thumbnails/pack-pbr.webp', caption: 'Combine AO, Roughness and Metallic maps into a single GPU-friendly ORM texture.' },
    ],
    summary:
      'One good 3D mesh can power ten different props, enemy tiers or biome variations when you swap its PBR materials cleanly — without ever opening Blender or Substance.',
    tools: ['texture-rewrapper', 'pack-pbr', 'compress-textures', 'optimise-glb'],
    sections: [
      {
        heading: 'Why material swapping beats re-modelling every prop',
        paragraphs: [
          'In real game production, reusing a clean low-poly mesh across multiple factions, rarity tiers or biomes saves both art hours and memory. A single knight helmet or sci-fi crate can become bronze, weathered iron, mossy stone or neon cyber-chrome simply by swapping or tinting its PBR maps.',
          'Asset Bench’s browser material tools — Texture Rewrapper (/texture-rewrapper) and Pack PBR (/pack-pbr) — let you re-skin GLB and FBX models live in 3D and export engine-ready files in seconds.',
        ],
      },
      {
        heading: 'Step 1: Wrap new seamless PBR sets onto a model',
        paragraphs: [
          'Open Texture Rewrapper (/texture-rewrapper) and drop your GLB or FBX model alongside a PBR texture folder or .zip (albedo/base colour, normal, roughness, metallic and AO maps). The tool automatically matches map slots by filename, lets you adjust UV tiling and rotation live in the 3D viewport, and bakes the new materials cleanly into an exported GLB.',
        ],
      },
      {
        heading: 'Step 2: Generate faction skins & material variants',
        paragraphs: [
          'Need five colourways or rarity tiers (common iron, rare gold, epic obsidian, ice, toxic) from one hero asset? Swap PBR material sets in Texture Rewrapper (/texture-rewrapper), previewing each look under realtime PBR lighting before exporting.',
        ],
        bullets: [
          'Use Pack PBR (/pack-pbr) whenever separate AO, Roughness and Metallic PNGs need to be channel-packed into one glTF/Unity/Unreal ORM texture.',
          'Finish with GLB Texture Compressor (/compress-textures) or GLB Compressor (/optimise-glb) so every variant stays lean in VRAM.',
        ],
      },
    ],
  },
  {
    slug: 'preview-3d-rigs-and-render-turntable-videos',
    title: 'Inspecting 3D rigs & rendering 360° turntable videos and thumbnails',
    description:
      'Preview GLB, FBX, OBJ and STL models with live animations and bone skeletons in 3D Model Viewer, then capture studio thumbnails and 360° spin videos with GLB Spin and 3D Thumbnail Generator.',
    category: 'Preview & Showcase · Popular',
    readTime: '5 min read',
    updated: '6 December 2026',
    image: '/thumbnails/3d-model-viewer.webp',
    imageAlt: '3D Model Viewer displaying a rigged 3D character with animation controls and model stats',
    gallery: [
      { src: '/thumbnails/motion-forge.webp', caption: 'GLB Spin renders smooth 360° turntable MP4/WebM clips for store listings and socials.' },
      { src: '/thumbnails/thumbnail-maker.webp', caption: 'Batch-render crisp transparent PNG thumbnails for asset catalogues and inventory icons.' },
    ],
    summary:
      'Before uploading a 3D asset to a game engine, store page or client review, inspect its skeleton and animations privately in 3D Model Viewer, then generate matching turntable videos and thumbnails in one workflow.',
    tools: ['3d-model-viewer', 'motion-forge', 'thumbnail-maker', 'rig-inspector', 'animation-inspector'],
    sections: [
      {
        heading: 'Step 1: Instant private checks in 3D Model Viewer',
        paragraphs: [
          'Drop any GLB, glTF, FBX, OBJ, STL or textured ZIP straight into 3D Model Viewer (/glb-viewer) — or right into the live viewer card on the Asset Bench homepage. Nothing leaves your computer.',
          'Orbit 360°, toggle wireframe, inspect the live triangle/mesh/material/bone counts, switch through every embedded animation clip, and toggle skeleton bones to verify skinning and scale before importing into Unity, Unreal or Godot.',
        ],
      },
      {
        heading: 'Step 2: Render 360° turntable videos with GLB Spin',
        paragraphs: [
          'When you need a polished showcase clip for itch.io, Sketchfab, Fab, Discord, YouTube Shorts or social posts, open GLB Spin (/motion-forge). Choose lighting, camera elevation, background and spin speed, play an animation clip while rotating, and export a crisp turntable video directly from the browser.',
        ],
      },
      {
        heading: 'Step 3: Batch transparent thumbnails with 3D Thumbnail Generator',
        paragraphs: [
          'For inventory icons, shop cards or multi-model asset packs, open 3D Thumbnail Generator (/thumbnail-maker). Frame one consistent camera angle and studio lighting rig, then batch-render matching transparent PNG or WebP thumbnails across dozens of GLB/FBX models at once.',
        ],
        bullets: [
          'Match camera elevation across every item in a pack so shop grids and in-game inventories feel cohesive.',
          'Need deeper bone-hierarchy or keyframe diagnostics? Jump straight into 3D Rig Checker (/rig-inspector) or GLB & FBX Animation Viewer (/animation-inspector).',
        ],
      },
    ],
  },
  {
    slug: 'glb-under-10mb',
    title: 'How to get a GLB under 10 MB for the web',
    description:
      'A step-by-step workflow for shrinking heavy 3D GLB files below 10 MB for Three.js, Shopify, WebXR and mobile browsers without ruining silhouettes or materials.',
    category: 'Web 3D & Size',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/optimise-glb.webp',
    imageAlt: 'GLB Compressor dark studio preview showing 3D model compression for the web',
    gallery: [
      { src: '/thumbnails/compress-textures.webp', caption: 'Texture downscaling & WebP/KTX2 re-encoding usually removes 70–85% of GLB weight.' },
      { src: '/thumbnails/reduce-polys.webp', caption: 'Controlled polygon reduction preserves silhouettes while keeping UV seams locked.' },
    ],
    summary:
      'Most oversized GLBs are 70–90% uncompressed textures and 10–30% geometry. Measure what is actually heavy first, then downscale textures, encode WebP or KTX2, and apply Meshopt or Draco.',
    tools: ['inspect-glb', 'compress-textures', 'reduce-polys', 'optimise-glb', 'mobile-ready-checker'],
    sections: [
      {
        heading: 'Why GLB files blow past 10 MB',
        paragraphs: [
          'When a 3D asset leaves Blender, Substance Painter, Meshy or Tripo as a binary glTF (.glb), it is usually exported for archival fidelity rather than browser delivery. Four 4096 × 4096 PNG textures — base colour, normal, roughness and metallic — easily consume 35 to 60 MB on disk before a single triangle is counted. On a mobile connection or inside an embedded web viewer, a 45 MB model stalls page load and can trigger tab reloads on iOS Safari due to decoded GPU texture memory.',
          'Getting a GLB under 10 MB (and ideally under 3–5 MB for hero props or product viewers) is rarely about blindly crushing polygons. The fastest wins come from measuring where the bytes actually live and shrinking the largest contributor first.',
        ],
      },
      {
        heading: 'Step 1: Inspect where the bytes actually are',
        paragraphs: [
          'Before touching any slider, open the file in GLB Inspector (/inspect-glb). The inspector breaks down total file size into geometry buffers, embedded textures, animation keyframes and JSON metadata. You will usually see one of two patterns immediately.',
          'Pattern A is texture-heavy: a 15,000-triangle prop carrying 28 MB of 4K PNGs. Reducing triangles here will save almost nothing, whereas resizing textures to 1024 px and re-encoding to WebP or KTX2 can cut 85% of the file size in seconds. Pattern B is geometry-heavy: an un-decimated sculpt or AI-generated mesh with 250,000+ triangles and flat or small textures. Here, polygon reduction plus Meshopt or Draco compression does the heavy lifting.',
        ],
      },
      {
        heading: 'Step 2: Resize and re-encode textures first',
        paragraphs: [
          'Textures almost always give the best size-to-quality trade-off. Dropping a texture from 4096 × 4096 to 1024 × 1024 reduces pixel count by 16× — both on disk and in GPU VRAM. For small props, environment pieces or mobile scenes, 512 × 512 is often indistinguishable at normal viewing distances.',
          'Open GLB Texture Compressor (/compress-textures) and choose a target resolution that matches how large the object appears on screen. Keep colour maps (base colour, emissive) as WebP or JPEG for standard web viewers, or use KTX2 (Basis Universal) when GPU memory matters on phones and VR headsets. Be careful with normal maps: aggressive lossy JPEG introduces blocky shading artefacts, so use lossless WebP, PNG or KTX2 UASTC for tangent-space normals.',
        ],
        bullets: [
          'Hero character or product viewer close-up: 1024–2048 px max texture size',
          'Standard prop or mid-ground furniture: 512–1024 px max texture size',
          'Background clutter, icons or distant foliage: 256–512 px max texture size',
          'Pack ambient occlusion, roughness and metallic into one ORM map with Pack PBR (/pack-pbr) to cut texture count and draw overhead',
        ],
      },
      {
        heading: 'Step 3: Cut redundant triangles without breaking UVs',
        paragraphs: [
          'Once textures are under control, check the triangle count. If your mesh has more than 50,000 triangles for a web prop or 30,000 for a mobile asset, run it through Polygon Reducer (/reduce-polys). Start at 50% retention and inspect the wireframe and silhouette. Most high-poly exports can drop to 20–35% of their original triangle count with no visible change once normal maps are applied.',
          'Keep UV border locking enabled so seams do not tear across texture islands. If your model is rigged with a skeleton and skin weights, check joint bending in 3D Rig Checker (/rig-inspector) or GLB & FBX Animation Viewer (/animation-inspector) afterwards to confirm elbows, knees and shoulders still deform smoothly.',
        ],
      },
      {
        heading: 'Step 4: Strip unused animations and apply Meshopt or Draco',
        paragraphs: [
          'Imported character or mechanical models sometimes carry duplicate or unused animation tracks that add megabytes of keyframe data. Use Remove Animations (/strip-animations) to drop clips you never play, or Animation Compressor (/animation-optimiser) to remove redundant keyframes from clips you keep.',
          'Finally, run the model through GLB Compressor (/optimise-glb) with Meshopt or Draco geometry compression enabled. Meshopt is fast to decode on mobile CPUs and preserves skinning and morph targets cleanly; Draco achieves slightly smaller static geometry payloads when transfer size is the top priority. Both require the corresponding decoder in Three.js (MeshoptDecoder or DRACOLoader) or glTFast in Unity.',
        ],
      },
      {
        heading: 'Step 5: Verify against real device budgets',
        paragraphs: [
          'Drop your finished GLB into Mobile Poly Budget Checker (/mobile-ready-checker) and test it against Web, Mid-range Phone and Quest budgets. Checking decoded texture memory, draw calls and triangle count before you ship catches surprises — such as a 4 MB JPEG that still expands to 64 MB of uncompressed RGBA pixels in GPU RAM.',
        ],
      },
    ],
  },
  {
    slug: 'shrinking-a-rigged-character',
    title: 'How we shrank a rigged character from 36.5 MB to 7.3 MB',
    description:
      'A real breakdown of how we optimised the free Director character on the Asset Bench homepage from 36.5 MB and 309k triangles down to 7.3 MB and 102k triangles while keeping all 10 animations intact.',
    category: 'Case Study',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/character-workshop.webp',
    imageAlt: 'Rigged 3D character inspection and animation preview in 3D Character Previewer',
    gallery: [
      { src: '/thumbnails/reduce-polys.webp', caption: 'Stepping geometry from 309k down to 102k triangles kept limb silhouettes and joint loops clean.' },
      { src: '/vault/brass-knight.webp', caption: 'Game-ready rigged humanoid characters keep all skeletal animation clips intact after optimisation.' },
    ],
    summary:
      'The free rigged Director model on our homepage started at 36.5 MB with 309,000 triangles and 10 skeletal clips. Here is the exact multi-pass workflow that cut it by 80% to 7.3 MB without breaking the rig.',
    tools: ['inspect-glb', 'reduce-polys', 'compress-textures', 'animation-optimiser', 'optimise-glb', 'asset-compare'],
    sections: [
      {
        heading: 'Starting point: a 36.5 MB rigged character',
        paragraphs: [
          'The free "Director" character featured on the Asset Bench homepage is a rigged, animated humanoid with 10 skeletal animation clips. Out of the box, the raw export weighed 36.5 MB and contained roughly 309,000 triangles. That is workable inside a desktop DCC package like Blender, but far too heavy to stream smoothly inside a browser hero canvas or drop into a mobile game scene.',
          'Our goal was strict: keep the character looking clean at close-up inspection distance, preserve the full humanoid skeleton and skin weights, keep every single one of the 10 animation clips playing cleanly, and bring the file well under 10 MB so it loads fast over normal broadband and mobile data.',
        ],
        table: {
          headers: ['Metric', 'Before (Raw GLB)', 'After (Optimised GLB)', 'Change'],
          rows: [
            ['File size', '36.5 MB', '7.3 MB', '−80% smaller'],
            ['Triangles', '309,000', '102,000', '−67% fewer'],
            ['Animation clips', '10 clips', '10 clips kept', '100% preserved'],
            ['Skeleton & skinning', 'Humanoid rig', 'Intact, zero drift', 'Verified in viewer'],
          ],
        },
      },
      {
        heading: 'Why rigged characters need a different workflow than static props',
        paragraphs: [
          'With a static crate or building, you can aggressively weld vertices, merge meshes and decimate down to a few hundred triangles. A rigged character is less forgiving: every vertex carries JOINTS_0 and WEIGHTS_0 attributes that tell the GPU how much each bone pulls that vertex during animation. Aggressive decimation without respecting skinning boundaries can cause elbows to pinch, hems to tear or faces to collapse during expressive clips.',
          'Similarly, animation keyframes are stored as dense floating-point arrays (translation, rotation quaternions and scale per bone per frame). A character with 10 clips sampled at 30–60 fps can easily hold several megabytes of animation curves alone, even if half of those frames are flat linear holds.',
        ],
      },
      {
        heading: 'Pass 1: Audit geometry, textures and clips',
        paragraphs: [
          'We started in GLB Inspector (/inspect-glb) to separate the 36.5 MB total into mesh buffers, texture images and animation accessors. Both geometry density (309k triangles) and high-resolution embedded textures were major contributors, with animation tracks making up a smaller but still meaningful share.',
          'We also opened the raw model in GLB & FBX Animation Viewer (/animation-inspector) to verify all 10 clips looped or ended cleanly before making any edits. Having a baseline makes it obvious if a later step introduces a visual glitch.',
        ],
      },
      {
        heading: 'Pass 2: Controlled polygon reduction (309k → 102k triangles)',
        paragraphs: [
          'Using Polygon Reducer (/reduce-polys), we stepped the triangle budget down carefully rather than jumping straight to an extreme ratio. Bringing 309,000 triangles down to 102,000 (roughly one-third of the original count) removed dense micro-subdivision across the torso, limbs and accessories while preserving silhouette curves and joint loops around shoulders, knees and hips.',
          'Keeping UV border locking enabled prevented seams from splitting along material boundaries. After reduction, we checked the mesh side by side against the original in Compare 3D Models (/asset-compare) with wireframe overlay toggled on and off.',
        ],
      },
      {
        heading: 'Pass 3: Texture downscaling and PBR re-encoding',
        paragraphs: [
          'Next, we processed the embedded PBR maps in GLB Texture Compressor (/compress-textures). Downscaling oversized maps to practical realtime resolutions and converting colour textures to efficient WebP shaved off the single largest chunk of file weight while keeping surface shading crisp under PBR lighting.',
          'Normal maps were handled carefully to avoid shading banding across curved armour and fabric folds.',
        ],
      },
      {
        heading: 'Pass 4: Keyframe optimisation and final GLB packaging',
        paragraphs: [
          'All 10 animation clips were run through Animation Compressor (/animation-optimiser) to drop redundant keyframes where bone transforms barely changed between adjacent samples. Because static and near-linear spans are removed without altering the motion curve shape, all 10 clips kept their exact timing and feel.',
          'Finally, GLB Compressor (/optimise-glb) deduplicated accessors, pruned unused nodes and applied geometry compression, landing at 7.3 MB — an 80% reduction from 36.5 MB with all 10 animations intact. You can inspect the before-and-after difference directly using Compare 3D Models (/asset-compare) or test the optimised model right on the homepage.',
        ],
      },
    ],
  },
  {
    slug: 'polygon-budgets',
    title: 'Polygon budgets for mobile, desktop and Quest',
    description:
      'Practical triangle, draw-call and texture-memory budgets for low-end phones, mid-range mobile, standalone VR (Meta Quest), web 3D viewers and desktop games.',
    category: 'Performance Budgets',
    readTime: '7 min read',
    updated: '21 November 2026',
    image: '/thumbnails/mobile-ready-checker.webp',
    imageAlt: 'Mobile Poly Budget Checker scoring 3D model budgets for phones and VR headsets',
    gallery: [
      { src: '/thumbnails/generate-lods.webp', caption: 'Multi-level LOD chains drop distant meshes to 50%, 25% and 10% triangles automatically.' },
      { src: '/thumbnails/asset-pipeline.webp', caption: 'Batch-check and optimise an entire folder against mobile and Quest budgets in one pass.' },
    ],
    summary:
      'Good polygon budgets are set per role (prop, character, hero, environment) and per device class. Use these reference ceilings alongside draw-call and texture-memory limits to keep frame rates steady.',
    tools: ['mobile-ready-checker', 'reduce-polys', 'generate-lods', 'asset-report', 'asset-pipeline'],
    sections: [
      {
        heading: 'Why triangle count alone is not the whole budget',
        paragraphs: [
          'Teams often ask for a single magic triangle number for a character or prop. In practice, modern GPUs process triangles much faster than developers expect — until draw calls, alpha overdraw, skinning bones or uncompressed texture memory bottleneck the frame first. A 4,000-triangle prop split across 14 separate materials can hurt mobile frame time more than a 15,000-triangle hero rendered in 1 draw call.',
          'Even so, sensible triangle ceilings per asset role keep scenes predictable, prevent memory spikes and make LOD chains easy to plan. The table below reflects practical realtime targets aligned with the device profiles used in Mobile Poly Budget Checker (/mobile-ready-checker).',
        ],
        table: {
          headers: ['Asset Role', 'Low-End Phone', 'Mid-Range Phone / Quest VR', 'Web 3D / Desktop'],
          rows: [
            ['Small prop', '500 – 1,500 tris', '1,500 – 5,000 tris', '5,000 – 15,000 tris'],
            ['Vehicle / large prop', '3,000 – 6,000 tris', '6,000 – 20,000 tris', '20,000 – 60,000 tris'],
            ['NPC / standard character', '3,000 – 8,000 tris', '8,000 – 20,000 tris', '20,000 – 50,000 tris'],
            ['Hero character (close-up)', '8,000 – 15,000 tris', '15,000 – 35,000 tris', '35,000 – 100,000 tris'],
            ['Environment module', '1,000 – 4,000 tris', '4,000 – 15,000 tris', '15,000 – 40,000 tris'],
          ],
        },
      },
      {
        heading: 'Mobile (iOS and Android): thermal throttling and VRAM',
        paragraphs: [
          'Phones do not have active cooling fans. A scene that runs at 60 fps for the first two minutes can drop to 30 fps once the SoC heats up and throttles clocks. Keep total visible scene triangles on mid-range phones roughly between 100k and 300k, draw calls under 80–120 per frame, and per-asset texture memory modest by capping maps at 512–1024 px and using KTX2 compression.',
          'For skinned characters on mobile, keep bone counts lean (20–60 bones rather than 150+ facial/cloth bones) and limit influences to 4 weights per vertex so vertex shaders stay fast.',
        ],
      },
      {
        heading: 'Standalone VR (Meta Quest): stereo rendering doubles the work',
        paragraphs: [
          'Standalone VR headsets use mobile-class chips while rendering two high-resolution eye buffers at 72–90 Hz (or 120 Hz). That leaves roughly 11 ms per frame — half the budget of a 30 fps mobile game. Draw calls and texture bandwidth are usually the first walls you hit on Quest.',
          'Keep individual props under 5,000 triangles, characters around 10,000–25,000 triangles, and bake multiple materials into shared texture atlases whenever possible. Always ship LODs using Generate LODs (/generate-lods) so distant objects drop to 25% and 10% geometry automatically.',
        ],
      },
      {
        heading: 'Web 3D (Three.js, Babylon.js, WebGL / WebGPU)',
        paragraphs: [
          'On the web, download size and startup decode time matter just as much as GPU rendering speed. A desktop GPU can draw 500,000 triangles effortlessly, but a visitor on 4G will leave if a 40 MB GLB takes 15 seconds to appear. Aim for under 5–10 MB per hero model, under 2 MB for secondary props, and check both decoded texture RAM and file size.',
        ],
      },
      {
        heading: 'Auditing a whole folder against your target budget',
        paragraphs: [
          'Checking one file at a time works during prototyping, but real projects accumulate dozens of assets quickly. Use Mobile Poly Budget Checker (/mobile-ready-checker) to score individual GLBs against low-end phone, mid-range phone, high-end phone and Quest targets, or drop an entire asset folder into 3D Model Audit Report (/asset-report) to audit every model at once and export a CSV/JSON budget sheet for your team.',
          'When multiple files exceed budget, batch-process them together in Batch 3D Optimiser (/asset-pipeline) to apply consistent polygon reduction, texture caps and LOD generation in one pass.',
        ],
      },
    ],
  },
  {
    slug: 'draco-vs-meshopt-vs-ktx2',
    title: 'Draco vs Meshopt vs KTX2: which compression to use',
    description:
      'A clear comparison of Draco, Meshopt and KTX2 (Basis Universal) for glTF and GLB files: what each one compresses, how they affect GPU VRAM, and when to combine them.',
    category: 'Compression',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/ktx2-texture-encoder.webp',
    imageAlt: 'KTX2 Basis Universal GPU texture encoding preview',
    gallery: [
      { src: '/thumbnails/optimise-glb.webp', caption: 'Pair Meshopt or Draco geometry compression with modern texture encoding in GLB Compressor.' },
      { src: '/thumbnails/compress-textures.webp', caption: 'KTX2 stays compressed in GPU VRAM instead of expanding to full RGBA bitmaps.' },
    ],
    summary:
      'Draco and Meshopt compress geometry (vertices and indices); KTX2 compresses textures in GPU memory. In many production GLBs, the best combination is Meshopt + KTX2.',
    tools: ['optimise-glb', 'ktx2-texture-encoder', 'compress-textures', 'inspect-glb'],
    sections: [
      {
        heading: 'Geometry compression vs texture compression',
        paragraphs: [
          'A common point of confusion in glTF optimisation is treating Draco, Meshopt and KTX2 as competing alternatives. In reality, Draco and Meshopt compress 3D geometry (positions, normals, UVs, indices, and in Meshopt’s case animation and morph buffers), while KTX2 compresses image textures so they stay compressed inside GPU VRAM.',
          'Because they target different parts of the GLB file, you do not have to pick only one. A game-ready or web-ready GLB frequently pairs Meshopt (for mesh and animation buffers) with KTX2 (for base colour, normal and ORM textures).',
        ],
        table: {
          headers: ['Technology', 'Compresses', 'Shrinks Download?', 'Shrinks GPU VRAM?', 'Best For'],
          rows: [
            ['Draco (KHR_draco_mesh_compression)', 'Static mesh geometry', 'Yes (very high ratio)', 'No (decompressed on CPU)', 'Static product viewers & bandwidth-critical web'],
            ['Meshopt (EXT_meshopt_compression)', 'Meshes, skins, morphs, animations', 'Yes (high with gzip/brotli)', 'Partial (quantized attributes)', 'Rigged characters, animated scenes & fast mobile decode'],
            ['KTX2 / Basis Universal (KHR_texture_basisu)', '2D textures & mipmaps', 'Yes (ETC1S) / Moderate (UASTC)', 'Yes (4×–8× less VRAM)', 'Mobile games, Quest VR & texture-heavy WebGL'],
          ],
        },
      },
      {
        heading: 'When to use Draco',
        paragraphs: [
          'Google’s Draco (KHR_draco_mesh_compression) quantises and entropy-codes vertex attributes, often shrinking raw static mesh buffers by 80–95%. If you are delivering a static architectural scan, sculpture or e-commerce product model over slow connections and transfer size is your #1 metric, Draco is hard to beat.',
          'The trade-offs: Draco decoding runs on the CPU (usually inside a WebAssembly worker in Three.js), which can add noticeable decode latency on low-end phones, and Draco does not compress animation tracks. It can also be trickier with certain morph-target or vertex-order-sensitive pipelines.',
        ],
      },
      {
        heading: 'When to use Meshopt',
        paragraphs: [
          'Meshopt (EXT_meshopt_compression + KHR_mesh_quantization) is built specifically for fast realtime loading. It compresses vertex buffers, index buffers, skinning weights, morph targets and animation keyframes, and decodes several times faster than Draco on mobile CPUs.',
          'When served over HTTP with gzip or Brotli (which Cloudflare, Netlify, Vercel and modern CDNs apply automatically), Meshopt file sizes are very close to Draco while decoding almost instantaneously. For rigged characters, animated props and game engines (Unity glTFast, Godot 4, Three.js), Meshopt is usually the safest default.',
        ],
      },
      {
        heading: 'When to use KTX2 (ETC1S vs UASTC)',
        paragraphs: [
          'Standard PNG, JPEG and WebP textures shrink download size, but the moment the browser or game engine uploads them to the GPU they decompress into full 32-bit RGBA bitmaps. A single 2048 × 2048 JPEG that is only 400 KB on disk expands to 16 MB in VRAM (over 21 MB with mipmaps). Four such maps on one character consume 85 MB of GPU memory.',
          'KTX2 with Basis Universal solves this by transcoding directly into native hardware GPU formats (ASTC on modern mobile, BC7 on desktop, ETC2 on older Android) without ever expanding to raw RGBA. Use ETC1S mode in PNG to KTX2 Converter (/ktx2-texture-encoder) for smallest downloads on base colour maps, and UASTC mode for normal maps, sharp UI/logos or high-detail surfaces where block artefacts would stand out.',
        ],
      },
      {
        heading: 'Recommended combinations by platform',
        bullets: [
          'Web product viewer (static model): Draco + WebP textures (or KTX2 if there are many 2K maps)',
          'Web 3D character or animated scene: Meshopt + WebP/KTX2 via GLB Compressor (/optimise-glb)',
          'Mobile games & Meta Quest VR: Meshopt + KTX2 (ETC1S for albedo, UASTC for normals) via PNG to KTX2 Converter (/ktx2-texture-encoder)',
          'Maximum compatibility (raw import into Blender/legacy tools): plain uncompressed GLB with resized PNG/WebP textures',
        ],
      },
    ],
  },
  {
    slug: 'ai-models-game-ready',
    title: 'Making AI-generated (Tripo/Meshy) models game-ready',
    description:
      'How to turn raw Tripo or Meshy AI 3D exports into clean, lightweight, game-ready assets with proper triangle counts, PBR textures, LODs and engine checks.',
    category: 'AI 3D Workflow',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/asset-pipeline.webp',
    imageAlt: 'Batch 3D Optimiser batch optimising AI-generated 3D models into game-ready packs',
    gallery: [
      { src: '/thumbnails/palm-bake.webp', caption: 'Attach weapons and props to rigged character hand sockets and bake into one GLB with Weapon Attach & Bake.' },
      { src: '/thumbnails/mobile-ready-checker.webp', caption: 'Audit raw Tripo or Meshy exports against phone, Quest and web budgets before importing.' },
    ],
    summary:
      'AI 3D generators produce impressive silhouettes in minutes, but their raw GLB/FBX exports are usually too dense and heavy for realtime engines. Follow this five-step browser pipeline to ship them cleanly.',
    tools: ['mobile-ready-checker', 'reduce-polys', 'compress-textures', 'generate-lods', 'asset-pipeline', 'palm-bake'],
    sections: [
      {
        heading: 'What is usually wrong with raw AI 3D exports',
        paragraphs: [
          'Generators like Tripo and Meshy have dramatically sped up 3D prototyping, letting solo developers generate props, buildings and characters from text or concept art in minutes. However, the raw .glb or .fbx files they output are almost never ready to drop straight into Unity, Unreal, Godot or Roblox.',
          'Common issues include overly dense triangulated topology (50,000 to 250,000+ triangles for a simple prop), 2K or 4K uncompressed PNG textures baked with noisy detail, awkward scale or off-centre pivots, missing LOD chains, and — for characters — rigs or animation packs that need verification before import.',
        ],
      },
      {
        heading: 'Step 1: Score the raw export against your target device',
        paragraphs: [
          'Start by dropping the raw Tripo or Meshy GLB (or FBX) into Mobile Poly Budget Checker (/mobile-ready-checker). Pick your asset role (prop, character, hero or environment) and target device (low-end phone, mid-range phone, Quest VR or web). You immediately get a pass/warn/fail score across triangles, draw calls and decoded texture memory, plus direct links to the exact tools needed to fix each warning.',
          'If you use Tripo regularly, our dedicated Tripo to Game-Ready guide (/tripo-to-game-ready) walks through the exact export settings to pick before you even download the file.',
        ],
      },
      {
        heading: 'Step 2: Reduce polygons while preserving UV seams',
        paragraphs: [
          'AI-generated meshes tend to distribute triangles evenly across flat surfaces where they add zero visual detail. Open Polygon Reducer (/reduce-polys) and target a sensible budget for the asset’s role — for instance, 2,000–5,000 triangles for a mobile prop or 15,000–30,000 for a hero character.',
          'Toggle wireframe view to verify that the silhouette holds up and that UV borders stay locked. Because AI models rely heavily on their baked colour and normal maps for fine surface detail, cutting 60–80% of the triangles rarely hurts visual quality at game camera distances.',
        ],
      },
      {
        heading: 'Step 3: Resize and compress the baked textures',
        paragraphs: [
          'Next, run the reduced model through GLB Texture Compressor (/compress-textures) or PNG to KTX2 Converter (/ktx2-texture-encoder). Dropping 2K or 4K AI textures down to 1024 px (for heroes) or 512 px (for props) immediately cuts VRAM usage by 4× to 16×. If your engine supports Basis Universal KTX2 (Unity glTFast, Godot 4, Three.js), encoding to KTX2 keeps GPU memory tiny on phones and Quest headsets.',
        ],
      },
      {
        heading: 'Step 4: Generate LODs and attach props if needed',
        paragraphs: [
          'For open environments or games with lots of instanced props, create a 3- or 4-step LOD chain in Generate LODs (/generate-lods) — for example LOD0 (100%), LOD1 (50%), LOD2 (25%) and LOD3 (10%) — exported together as a clean ZIP.',
          'If you generated a rigged humanoid character and a separate weapon or shield prop, you can align and bake the prop directly onto the character’s hand bone socket using Weapon Attach & Bake (/palm-bake), preview the baked rig in motion, and export one unified GLB.',
        ],
      },
      {
        heading: 'Step 5: Batch an entire folder or automate with the Cloud API',
        paragraphs: [
          'When you have 10 or 50 AI-generated props to clean up, doing them one by one is slow. Drop the whole folder into Batch 3D Optimiser (/asset-pipeline) to run reduction, texture compression, LODs and validation in one browser batch — or call POST /api/v1/game-ready from the Cloud API (/docs/) to process models straight from your project folder.',
        ],
      },
    ],
  },
  {
    slug: '3d-model-to-isometric-sprites',
    title: 'Turning a 3D model into isometric sprites',
    description:
      'How to render consistent 2:1 isometric sprite sheets from GLB and FBX models with fixed camera angles, 8 directions, loop-safe animation frames and atlas JSON for Godot, Unity and Phaser.',
    category: '2D & Isometric',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/model-to-iso-sprites.webp',
    imageAlt: '3D model rendered as 2:1 isometric 8-direction sprite sheets',
    gallery: [
      { src: '/thumbnails/iso-scene-builder.webp', caption: 'Snap rendered isometric PNGs onto a 2:1 grid to verify depth sorting and scale.' },
      { src: '/thumbnails/alpha-cutout.webp', caption: 'Clean transparent edges and slice sprite sheets with Sprite Sheet Splitter.' },
    ],
    summary:
      'Rendering 3D models into 2D isometric sprites gives you consistent lighting, proportions and 8-direction walk cycles without hand-drawing hundreds of frames. Here is how to lock camera angle, scale and pivot points cleanly.',
    tools: ['model-to-iso-sprites', 'alpha-cutout', 'iso-scene-builder', 'line-studio'],
    sections: [
      {
        heading: 'Why 2:1 isometric needs exact camera math',
        paragraphs: [
          'Classic isometric games (strategy builders, tactics RPGs, colony sims) use a 2:1 pixel ratio where every diamond tile is twice as wide as it is tall. That does not match a 30° mathematical isometric angle — it requires an orthographic camera pitched at arctan(1/2) ≈ 26.565° and rotated 45° around the vertical axis.',
          'If you render one building at 30° and a character at 25° with slightly different zoom levels, they will never sit convincingly on the same ground grid. Locking camera projection, elevation angle and pixels-per-metre scale across every asset in your game is what makes a mixed library look cohesive.',
        ],
      },
      {
        heading: 'Step 1: Prepare your 3D model (GLB or FBX)',
        paragraphs: [
          'Any textured GLB, glTF or FBX model works — static buildings, props or rigged animated characters. Make sure the model stands upright (+Y up) and faces forward (+Z) so the 8 compass directions (S, SW, W, NW, N, NE, E, SE) map cleanly to your game’s facing enum. If your character has extra animation clips you do not need to render, you can preview or trim them first in 3D Character Previewer (/character-workshop) or Remove Animations (/strip-animations).',
        ],
      },
      {
        heading: 'Step 2: Render fixed-scale 8-direction frames in Model to Iso Sprites',
        paragraphs: [
          'Open Model to Iso Sprites (/model-to-iso-sprites) and drop in your GLB or FBX. Set your projection to 2:1 isometric, pick 8, 4 or 1 directions, and keep the same pixels-per-metre scale across every asset in your project so a 1.8 m character and a 4 m watchtower always match in size.',
          'The tool automatically places a consistent base pivot point at the character’s feet (low and centred), which makes Y-sorting in Godot, Unity 2D or Phaser straightforward: every sprite anchors on the exact tile coordinate where its feet touch the ground.',
        ],
      },
      {
        heading: 'Step 3: Loop-safe animation sampling and style passes',
        paragraphs: [
          'When rendering looping clips like Idle, Walk or Run, sampling both t = 0 and t = duration produces a duplicate frame that causes a visible stutter on every loop. Model to Iso Sprites uses loop-safe sampling (omitting the duplicate end frame) so cycles play smoothly out of the box.',
          'You can also enable crisp outlines or pixel-art styling directly during the render pass so 3D models blend naturally into stylized or retro 2D worlds. For a single still render, switch to the Single Image tab: one clean isometric PNG at up to 4096 px, with your choice of lighting and background.',
        ],
      },
      {
        heading: 'Step 4: Export sprite sheet + JSON atlas and test on a 2:1 grid',
        paragraphs: [
          'Export the finished sprite sheet PNG alongside its JSON atlas metadata. The JSON records every frame’s x, y, width, height, animation clip name, direction and pivot point, ready to load in Phaser, PixiJS, Godot AnimatedSprite2D or Unity’s Sprite Editor.',
          'Before importing into your engine, drop your rendered PNG objects into Isometric Map Builder (/iso-scene-builder) to snap them onto a real 2:1 grid, check depth sorting and scale against buildings and tiles, and verify that your whole scene reads cleanly at gameplay zoom. If you have hand-drawn or AI-generated sheets with solid backgrounds to mix in, clean their transparency first in Sprite Sheet Splitter (/alpha-cutout).',
        ],
      },
    ],
  },
  {
    slug: 'fixing-fbx-glb-scale-rotation-pivots',
    title: 'Fixing Blender, FBX & GLB scale, rotation and pivot issues',
    description:
      'Why 3D models arrive 100× too small, lying on their side, or spinning around the wrong origin in Unity, Godot and Unreal — and how to fix them cleanly.',
    category: 'Engine Import',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/convert-files.webp',
    imageAlt: '3D Model Converter converting FBX and OBJ models to clean Y-up GLB',
    gallery: [
      { src: '/thumbnails/model-splitter.webp', caption: 'Split combined marketplace scenes into individual props with centred or ground-level pivots.' },
      { src: '/thumbnails/character-workshop.webp', caption: 'Verify character height, +Y up orientation and skeletal clips before exporting to your engine.' },
    ],
    summary:
      'Most engine import headaches come from mismatched units (centimetres vs metres), Z-up vs Y-up axes, and off-centre origins. Standardise every asset to 1 unit = 1 metre, +Y up, and a clean base pivot before importing.',
    tools: ['convert-files', 'model-splitter', 'character-workshop', 'inspect-glb'],
    sections: [
      {
        heading: 'Why models arrive 100× too big, tiny, or rotated 90°',
        paragraphs: [
          'Every 3D package has its own default coordinate system. Blender uses Z-up in metres, Unreal Engine uses Z-up in centimetres, and glTF/GLB, Unity, Godot and Three.js use Y-up in metres. When an FBX exported in centimetres is dropped into a metre-based scene without unit conversion, a 1.8 m character suddenly appears either 180 m tall or 1.8 cm high.',
          'Similarly, unapplied object transforms in Blender or Maya bake a 90° X-axis rotation into the root node, causing props to lie flat on the floor or face sideways when spawned in code.',
        ],
        table: {
          headers: ['Format / Engine', 'Up Axis', 'Scale Units', 'Common Import Symptom'],
          rows: [
            ['glTF / GLB', '+Y Up', '1 unit = 1 metre', 'Cleanest web & Godot 4 interchange'],
            ['Unity', '+Y Up', '1 unit = 1 metre', 'FBX imports at 0.01× if exported in cm'],
            ['Godot 4', '+Y Up', '1 unit = 1 metre', 'Prefers GLB; Z-up FBX may tilt 90°'],
            ['Unreal Engine 5', '+Z Up', '1 unit = 1 centimetre', 'Metre-scale GLB/FBX can look tiny without scale'],
          ],
        },
      },
      {
        heading: 'Step 1: Convert FBX and OBJ to clean Y-up GLB',
        paragraphs: [
          'If you are working with FBX, OBJ or DAE files from a marketplace or DCC tool, run them through 3D Model Converter (/convert-files) to produce a standard +Y-up binary GLB. Packing textures into the GLB at the same time prevents missing-material pink shaders when moving files between folders.',
          'For rigged characters, open the file in 3D Character Previewer (/character-workshop) to check its bounding height in metres, confirm it stands upright on Y = 0, and adjust scale or orientation before exporting a clean GLB.',
        ],
      },
      {
        heading: 'Step 2: Fix off-centre pivots on multi-part packs',
        paragraphs: [
          'Marketplace environment packs often place dozens of props in one file, meaning a crate or barrel sits 15 metres away from the world origin (0, 0, 0). When you spawn that prop in Unity or Godot, rotating it makes it orbit around the room instead of spinning in place.',
          'Drop the combined file into Model Splitter (/model-splitter), split by loose parts, material or object, and set each part’s pivot to its own centre or bottom-centre before exporting standalone GLBs.',
        ],
      },
      {
        heading: 'Step 3: Check node transforms before shipping',
        paragraphs: [
          'Finally, open your exported GLB in GLB Inspector (/inspect-glb) to verify the root node hierarchy, bounding dimensions and material assignments. Catching a 0.01× scale or stray root rotation in the browser takes ten seconds and saves hours of prefab debugging inside your engine.',
        ],
      },
    ],
  },
  {
    slug: 'draw-calls-and-texture-memory',
    title: 'Draw calls & texture memory: why low-poly scenes still lag',
    description:
      'Why a 1,000-triangle prop can still tank frame rates on mobile, Quest and Steam Deck — and how ORM packing and KTX2 cut draw calls and GPU VRAM.',
    category: 'Performance',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/pack-pbr.webp',
    imageAlt: 'Pack PBR combining AO, Roughness and Metallic maps into one ORM texture',
    gallery: [
      { src: '/thumbnails/ktx2-texture-encoder.webp', caption: 'KTX2 stays compressed inside GPU VRAM instead of expanding to full 32-bit RGBA bitmaps.' },
      { src: '/thumbnails/mobile-ready-checker.webp', caption: 'Spot excessive draw calls and decoded texture memory before testing on hardware.' },
    ],
    summary:
      'Triangle count is rarely the first bottleneck on mobile, Quest or Steam Deck. Multiple material slots (draw calls) and uncompressed RGBA texture memory stall frames long before vertex shaders do.',
    tools: ['pack-pbr', 'compress-textures', 'ktx2-texture-encoder', 'mobile-ready-checker'],
    sections: [
      {
        heading: 'The hidden cost of extra materials and draw calls',
        paragraphs: [
          'Every separate material slot on a mesh forces the CPU and GPU to issue another draw call — binding shaders, textures and render state all over again. A 1,200-triangle treasure chest with 8 separate materials costs 8 draw calls; twenty of those chests in view cost 160 draw calls before you even render the terrain or UI.',
          'On mobile phones, Meta Quest and handhelds like Steam Deck, keeping total scene draw calls low (often under 100–150 for mobile, 150–300 for handhelds) matters far more than shaving 500 triangles off a prop.',
        ],
      },
      {
        heading: 'Pack AO, Roughness and Metallic into one ORM texture',
        paragraphs: [
          'Standard PBR workflows output separate grayscale images for Ambient Occlusion, Roughness and Metallic. Loading three separate textures wastes memory and sampler slots. Instead, pack them into the Red, Green and Blue channels of a single ORM texture (or Unity HDRP mask map) using Pack PBR (/pack-pbr).',
          'You immediately cut grayscale texture count by 3× while keeping identical PBR shading in glTF, Three.js, Godot, Unreal and Unity.',
        ],
      },
      {
        heading: 'Why JPEG and PNG still blow up GPU VRAM',
        paragraphs: [
          'A 2048 × 2048 JPEG might look tiny on disk (around 400 KB), but GPUs cannot sample JPEG or PNG directly. The moment the engine uploads it, it decompresses into a raw 32-bit RGBA bitmap — consuming 16 MB of VRAM, or ~21 MB with mipmaps. Four 2K maps on one character consume over 80 MB of GPU memory.',
          'Use GLB Texture Compressor (/compress-textures) to cap resolutions to 512 px or 1024 px for props, and encode to Basis Universal KTX2 in PNG to KTX2 Converter (/ktx2-texture-encoder) so textures transcode directly into native GPU formats (ASTC, BC7, ETC2) at 4×–8× less VRAM.',
        ],
      },
      {
        heading: 'Check VRAM and draw calls before building',
        paragraphs: [
          'Drop any suspect model into Mobile Poly Budget Checker (/mobile-ready-checker) to see its exact draw-call count and decoded texture memory against phone, Quest and web budgets.',
        ],
      },
    ],
  },
  {
    slug: 'attaching-weapons-to-character-hand-bones',
    title: 'Attaching weapons & props to character hand bones',
    description:
      'How to bind swords, staffs, torches and shields directly to a rigged character’s palm bone socket, preview animations as one unified rig, and export a single GLB.',
    category: 'Characters & Rigs',
    readTime: '5 min read',
    updated: '21 November 2026',
    image: '/thumbnails/palm-bake.webp',
    imageAlt: 'Weapon Attach & Bake attaching a weapon prop to a rigged character hand bone socket',
    gallery: [
      { src: '/thumbnails/rig-inspector.webp', caption: 'Inspect humanoid bone names and skin weights before binding sockets.' },
      { src: '/thumbnails/animation-inspector.webp', caption: 'Verify Idle, Walk, Run and Attack clips play cleanly with the prop attached.' },
    ],
    summary:
      'Parenting a weapon to a character’s hand bone inside a glTF node hierarchy lets every animation clip drive the prop automatically — no manual keyframing or Blender re-export required.',
    tools: ['palm-bake', 'rig-inspector', 'animation-inspector', 'character-workshop'],
    sections: [
      {
        heading: 'Why bone sockets beat separate prop objects',
        paragraphs: [
          'In many indie prototypes, developers spawn a sword as a separate scene object and try to sync its position to the character’s hand every frame in code, or manually re-import both meshes into Blender just to parent them. Both approaches waste time and frequently introduce 1-frame lag or scale drift during fast attack animations.',
          'By parenting the prop directly under the character’s RightHand / RightPalm bone node inside the GLB hierarchy, the skeleton drives the prop natively in Unity, Unreal, Godot and Three.js.',
        ],
      },
      {
        heading: 'Step 1: Auto-detect the right palm or hand bone',
        paragraphs: [
          'Open Weapon Attach & Bake (/palm-bake) and load your rigged GLB or FBX character. Weapon Attach & Bake scans the skeleton and scores hand, wrist and palm bones automatically (supporting Mixamo, Rigify, Meshy and standard humanoid rigs), binding a named socket node such as Socket_RightPalm.',
          'If you want to verify your rig’s bone names or check for duplicate joints first, open the character in 3D Rig Checker (/rig-inspector).',
        ],
      },
      {
        heading: 'Step 2: Align with grip presets and the 3D gizmo',
        paragraphs: [
          'Attach one of the built-in starter props or drop your own weapon/shield GLB. Use the one-click grip presets (Sword Grip, Staff Grip, Tool Grip, Shield Mount) and Auto-Fit Size to match your character’s height, then fine-tune position, rotation and scale with the W/E/R gizmo.',
        ],
      },
      {
        heading: 'Step 3: Temp Bake Preview & Export',
        paragraphs: [
          'Click Temp Bake in Weapon Attach & Bake to bake the character and attached prop into an in-memory unified GLB and preview your animations as one locked rig with zero gizmo interference. When it looks right, click Export GLB (or Export .zip with the socket manifest) and verify every clip in GLB & FBX Animation Viewer (/animation-inspector).',
        ],
      },
    ],
  },
  {
    slug: 'optimising-3d-games-for-steam-deck-quest-mobile',
    title: 'Optimising 3D games for Steam Deck, Meta Quest & mobile',
    description:
      'A practical cross-platform optimisation checklist for indie teams targeting handhelds, standalone VR and phones: LOD chains, texture caps and batch folder audits.',
    category: 'Cross-Platform',
    readTime: '6 min read',
    updated: '21 November 2026',
    image: '/thumbnails/generate-lods.webp',
    imageAlt: 'Generate LODs creating multi-level detail chains for cross-platform 3D games',
    gallery: [
      { src: '/thumbnails/asset-report.webp', caption: 'Audit an entire asset folder and export a CSV/PDF budget report before milestone builds.' },
      { src: '/thumbnails/asset-pipeline.webp', caption: 'Batch-optimise folders of GLB and FBX assets with consistent triangle and texture caps.' },
    ],
    summary:
      'Relying solely on desktop GPU power locks out Steam Deck, Switch, Quest and mobile players. A simple LOD + texture cap + folder audit workflow keeps your game smooth across every tier.',
    tools: ['generate-lods', 'reduce-polys', 'asset-pipeline', 'asset-report', 'mobile-ready-checker'],
    sections: [
      {
        heading: 'Why handhelds and standalone VR expose unoptimised assets',
        paragraphs: [
          'A desktop RTX card can brute-force 200k-triangle props and uncompressed 4K maps at 1440p. A Steam Deck running at 15 W TDP, a Meta Quest rendering stereo 90 Hz, or a mid-range Android phone cannot. Thermal throttling and memory bandwidth limits punish unoptimised scenes immediately.',
          'The good news is that you do not need separate art teams for each platform — a disciplined LOD and texture-budget pipeline lets the same source assets scale cleanly from desktop down to handhelds.',
        ],
      },
      {
        heading: 'Step 1: Audit your existing asset folder first',
        paragraphs: [
          'Before optimising blindly, drop your project’s GLB/FBX folder into 3D Model Audit Report (/asset-report). It scores every model against platform budgets, captures a thumbnail, and exports a CSV/JSON/PDF report sorted by worst offenders so you fix the 10% of assets causing 80% of your frame-time cost.',
        ],
      },
      {
        heading: 'Step 2: Build LOD0–LOD3 chains for environment and props',
        paragraphs: [
          'Props and buildings rarely stay 2 metres from the camera. Run key assets through Generate LODs (/generate-lods) to create a Standard (100% / 50% / 25% / 10%) or Aggressive LOD chain in one ZIP, then wire them into Unity’s LOD Group, Unreal’s Static Mesh LODs or THREE.LOD.',
        ],
      },
      {
        heading: 'Step 3: Batch-process folders with consistent budgets',
        paragraphs: [
          'When you have dozens of props to ship, drop the whole folder into Batch 3D Optimiser (/asset-pipeline). Set your triangle cap, max texture resolution (512–1024 px), KTX2/WebP compression and LOD generation once, and export one validated ZIP ready for your engine.',
        ],
      },
    ],
  },
  {
    slug: 'retarget-animations-onto-any-character',
    title: 'How to retarget animations onto any rigged 3D character',
    description:
      'A practical guide to retargeting Mixamo, BVH, VRM and AccuRig animations onto Character Creator, Unreal, Meshy, Tripo and custom rigs in the browser without bone-name clashes, T-pose/A-pose crossover or foot sliding.',
    category: 'Animation & Rigging',
    readTime: '7 min read',
    updated: '21 November 2026',
    image: '/thumbnails/fbx-retarget-animation.webp',
    imageAlt: 'Retargeting animations across different humanoid skeletons in FBX Retarget Animation',
    gallery: [
      { src: '/thumbnails/rig-inspector.webp', caption: 'Inspect joint hierarchy, bind pose matrices and bone weights before baking.' },
      { src: '/thumbnails/animation-optimiser.webp', caption: 'Losslessly prune redundant keyframes and verify loop continuity after retargeting.' },
    ],
    summary:
      'Different 3D tools name, orient and scale bones differently. Retargeting in world space by skeleton topology — lining up rest poses, scaling hip travel by touchdown foot height, and locking planted feet with two-bone IK — lets any humanoid play any animation cleanly.',
    tools: ['fbx-retarget-animation', 'rig-inspector', 'animation-inspector', 'animation-optimiser', 'strip-animations'],
    sections: [
      {
        heading: 'Why animations from one rig break on another',
        paragraphs: [
          'In glTF and FBX files, an animation track is stored as local bone rotations and positions keyed by bone name (for example, mixamorigRightArm.quaternion). If you drop a Mixamo clip straight onto a Character Creator (CC_Base_R_Upperarm), Unreal (upperarm_r), VRM or AI-rigged (Meshy / Tripo) character, three things go wrong immediately.',
          'First, the track names do not match the character’s bones, so nothing moves. Second, even if you rename the bones, every rigging tool orients local bone axes differently (+Y along the bone in Blender, +X in Unreal, varied roll angles in FBX), so copying local quaternions twists limbs inside out. Third, if the animation was recorded from a horizontal T-pose and your character was rigged in a 45° A-pose, applying raw rotation deltas leaves the arms 45° too low, crossing straight through the torso.',
        ],
        table: {
          headers: ['Rig Family', 'Typical Hips / Root', 'Rest Pose', 'Common Quirks & Clashes'],
          rows: [
            ['Mixamo', 'mixamorigHips', 'T-Pose', 'Armature often carries -90° X rotation and 0.01 cm scale; clips named mixamo.com'],
            ['Character Creator / AccuRig', 'CC_Base_Hip', 'A-Pose', 'Has both CC_Base_Hip and a child CC_Base_Pelvis; pelvis must not be mistaken for hips'],
            ['Unreal Mannequin', 'pelvis', 'A-Pose', 'Extra spine_01..03 and twist bones (upperarm_twist_01_l) that should be skipped on main limbs'],
            ['Meshy / Tripo AI Rigs', 'Hips or Bone.001', 'A-Pose or T-Pose', '0.01 Armature scale or generic numbered bones requiring shape-based topology detection'],
            ['BVH Motion Capture', 'Hips /hip', 'Varied', 'Rest pose often floats at Y=0 while animation frames touch down on a different floor height'],
            ['VRM / VRMA', 'J_Bip_C_Hips', 'T-Pose', 'Carries explicit VRMC_vrm humanoid labels; VRM 0.x faces -Z while VRM 1.0 faces +Z'],
          ],
        },
      },
      {
        heading: 'Step 1: Map bones by skeleton shape, confirmed by names',
        paragraphs: [
          'Open FBX Retarget Animation (/fbx-retarget-animation) and drop your rigged character into Step 1. Instead of relying solely on string matching, the solver analyses the 3D skeleton topology at rest: it finds the Hips where the two leg chains and the spine meet (correctly picking CC_Base_Hip over CC_Base_Pelvis), locates the feet at the lowest opposite leaves, finds the hands where three or more finger chains split, and determines forward and left/right from the direction the toes point.',
          'If the model is a VRM or VRMA file, its embedded humanoid bone dictionary is used directly. For standard rigs, bone names confirm the shape detection — and a bone name can only override a slot if that bone actually sits in the matching anatomical region. Any clips already on your character stay listed and ticked so you can keep them alongside the newly baked clips.',
        ],
      },
      {
        heading: 'Step 2: Drop animations and line up rest poses',
        paragraphs: [
          'Drop one or many animation files into Step 2 — FBX, GLB, BVH, VRMA, Collada (.dae) or an entire .zip pack. Generic take names like Armature|mixamo.com|Layer0 are automatically cleaned up from the clip or file name, and when both skeletons share identical bone names and rest rotations (such as Mixamo to Mixamo), Retarget Baker takes a lossless fast path that copies tracks key for key.',
          'When the skeletons differ, "Line up rest poses" (enabled by default) first rotates each target bone at rest to point along the same character-frame direction as the source bone at rest, then applies the source bone’s world-space rotation change and recovers local quaternions top-down. That makes T-pose clips play naturally on A-pose characters even when one model faces +Z and the other faces -Z.',
        ],
        bullets: [
          'Spine chains of different lengths (for example, a 2-bone Mixamo spine onto a 3-bone Unreal spine) are mapped automatically by normalized position along the chain.',
          'Partial clips (such as an upper-body wave or facial emote) only emit tracks for bones that actually move, so you can layer them cleanly in Unity, Unreal, Godot or Three.js.',
          'Facial morph-target tracks are retargeted by normalised ARKit 52 blendshape name (so eyeBlink_L automatically drives EyeBlinkLeft).',
        ],
      },
      {
        heading: 'Step 3: Fix foot sliding, lock hands and bake to GLB or FBX',
        paragraphs: [
          'Hips translation is scaled by the ratio of standing hip heights, measured from where the animation’s feet actually touch down on the floor (solving the classic BVH floating-hip problem) and transformed through the full inverse world matrix of the hips parent so a 0.01-scaled Armature never drifts.',
          'After baking, each clip shows a short quality report checking for loop pops, one-frame rotation spikes and horizontal foot sliding during stance frames. If foot sliding is detected, click "Fix with foot locking" right in the report to run two-bone leg IK across planted frames. Then download a single combined GLB or FBX with every clip (Idle sorted first), or save lightweight motion-only GLBs per clip.',
        ],
      },
    ],
  },
];

export function getGuideBySlug(slug) {
  return GUIDES.find((g) => g.slug === slug) ?? null;
}

/** Plain semantic HTML for a single guide (used both in SPA render and build-time SEO pre-rendering). */
export function guideArticleMarkup(guide, esc = (v) => String(v)) {
  const sectionsHtml = guide.sections
    .map((sec) => {
      const paras = (sec.paragraphs ?? []).map((p) => `<p>${esc(p)}</p>`).join('');
      const bullets = sec.bullets?.length
        ? `<ul>${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
        : '';
      const table = sec.table
        ? `<div class="guide-table-wrap"><table class="guide-table"><thead><tr>${sec.table.headers
            .map((h) => `<th scope="col">${esc(h)}</th>`)
            .join('')}</tr></thead><tbody>${sec.table.rows
            .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table></div>`
        : '';
      return `<section class="guide-section"><h2>${esc(sec.heading)}</h2>${paras}${bullets}${table}</section>`;
    })
    .join('');

  return sectionsHtml;
}
